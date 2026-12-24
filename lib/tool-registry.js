'use strict';
/**
 * OneCorp Unified Tool Registry
 * Every state read/write goes through a real tool returning a structured Receipt:
 * { tool, domain, ok, changed, before, after, source, checkedAt, facts, error, data }
 *
 * Rules:
 * - Database/state read-back verification before setting changed: true
 * - Marcus chat bookkeeping defaults to pending drafts (先整草稿), dedupes 20-min duplicates,
 *   marks refunds as kind:'refund' (never expense), ignores KMB monthly pass taps & wallet top-ups
 * - Never falls back to index 0 when update/delete target is not found
 * - Never stores passwords, API keys, bank/brokerage secrets, or unverified transport facts
 * - Zero new top-level Firestore keys (Alan learning / Victoria CV live inside agentMemories)
 */

const { requestedStopKeyword, applyResolvedStop, isStopConsistent } = require('./bus-alert-sync');
const { shouldLearnMemory, parseClockMinutes, formatClock } = require('./bus-direction');

const SECRET_MEMORY_RE = /AIza[0-9A-Za-z_\-]{12,}|sk-[0-9A-Za-z_\-]{12,}|ghp_[0-9A-Za-z]{12,}|Bearer\s+[A-Za-z0-9._\-]{16,}|(?:密碼|password|passwd|api\s*key|secret|access\s*token|refresh\s*token|cvv|信用卡號碼?|銀行戶口|證券戶口|富途密碼|ibkr\s*密碼)/i;
const KMB_MONTHLY_PASS_RE = /九巴月票|kmb\s*monthly\s*pass|月票拍卡|月票乘搭|沒有收費|no\s*charge/i;

function hkNowDate() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}
function hkNowTime() {
  return new Date().toLocaleTimeString('zh-HK', {
    timeZone: 'Asia/Hong_Kong',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}
function hkMonthKey(ts = Date.now()) {
  return new Date((ts || Date.now()) + 8 * 3600 * 1000).toISOString().slice(0, 7);
}
function hkDateToTs(iso, fallbackTs = Date.now()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return fallbackTs;
  const base = new Date((fallbackTs || Date.now()) + 8 * 3600 * 1000);
  const hh = String(base.getUTCHours()).padStart(2, '0');
  const mm = String(base.getUTCMinutes()).padStart(2, '0');
  const parsed = Date.parse(`${iso}T${hh}:${mm}:00+08:00`);
  return Number.isFinite(parsed) ? parsed : fallbackTs;
}
function detectProvider(src, raw) {
  const s = `${src || ''} ${raw || ''}`;
  if (/PayMe/i.test(s)) return 'payme';
  if (/AlipayHK|支付寶香港/i.test(s)) return 'alipayhk';
  if (/轉數快|\bFPS\b|Faster Payment/i.test(s)) return 'fps';
  if (/八達通|Octopus/i.test(s)) return 'octopus';
  return 'other';
}
function normalizeMerchant(m) {
  return String(m || '')
    .toLowerCase()
    .replace(/[\s\-_()（）.,。、]/g, '')
    .slice(0, 40);
}
function txnKind(x) {
  if (!x) return 'expense';
  if (x.kind === 'income' || x.kind === 'refund' || x.kind === 'expense') return x.kind;
  return x.refund ? 'refund' : 'expense';
}
function parseBudgetNumber(str) {
  const s = String(str || '').replace(/,/g, '');
  const m = s.match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : 0;
}
function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}
function sanitizeBusRoute(raw) {
  const s = String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return /^[A-Z]{0,2}\d{1,3}[A-Z]{0,2}$/.test(s) ? s : '';
}
function sanitizeStopId(raw) {
  const s = String(raw || '').trim().toUpperCase();
  return /^[A-Z0-9]{4,24}$/.test(s) ? s : '';
}
function parseHM(s) {
  const str = String(s || '').trim();
  const m = str.match(/^(\d{1,2}):(\d{2})$/);
  if (m) {
    const hh = Math.max(0, Math.min(23, parseInt(m[1], 10)));
    const mm = Math.max(0, Math.min(59, parseInt(m[2], 10)));
    return { hh, mm, str: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`, total: hh * 60 + mm };
  }
  const mins = parseClockMinutes(str);
  if (mins === null) return null;
  const norm = formatClock(mins);
  return { hh: Math.floor(mins / 60) % 24, mm: mins % 60, str: norm, total: mins % 1440 };
}

function makeReceipt({ tool, domain, ok = true, changed = false, before = '', after = '', source = 'OneCorp 資料庫', facts = {}, error = '', data = null }) {
  return {
    tool,
    domain,
    ok: Boolean(ok),
    changed: Boolean(ok && changed),
    before: String(before || '').slice(0, 180),
    after: String(after || '').slice(0, 240),
    source: String(source || 'OneCorp').slice(0, 60),
    checkedAt: hkNowTime(),
    facts: facts && typeof facts === 'object' ? facts : {},
    error: String(error || '').slice(0, 200),
    data,
  };
}

/* ---- Tool Declarations (Gemini Function Calling JSON Schemas) ---- */
const TOOL_DECLARATIONS = [
  {
    name: 'ledger_add_draft',
    description: '新增記帳項目（預設一律先入「待確認草稿」等 Alex 確認；自動去重、退款標 refund 唔當開支、自動略過九巴月票拍卡與錢包增值）。只有 Alex 明確講「直接入帳／即刻入帳」先可設 directBook=true。',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        rawText: { type: 'string', description: '原始付款通知或口語描述' },
        amount: { type: 'number', description: '港幣金額（正數）' },
        merchant: { type: 'string', description: '商戶或項目名稱' },
        kind: { type: 'string', enum: ['expense', 'income', 'refund'] },
        source: { type: 'string', description: '來源如 PayMe / AlipayHK / 八達通 / 對話' },
        date: { type: 'string', description: 'YYYY-MM-DD' },
        directBook: { type: 'boolean', description: '必須保持 false，除非 Alex 明確講直接入帳' },
      },
      required: ['rawText'],
    },
  },
  {
    name: 'ledger_update_or_delete',
    description: '修改、刪除現有記帳紀錄或草稿，或者批准草稿正式入帳。搵唔到相符目標時會老實回報未有改動，絕唔會亂改第 1 筆。',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['update', 'delete', 'approve_draft'] },
        pool: { type: 'string', enum: ['expenses', 'drafts'] },
        targetId: { type: 'string' },
        matchMerchant: { type: 'string' },
        amount: { type: 'number' },
        merchant: { type: 'string' },
        kind: { type: 'string', enum: ['expense', 'income', 'refund'] },
        date: { type: 'string' },
      },
      required: ['action'],
    },
  },
  {
    name: 'ledger_budget_summary',
    description: '查詢本月真實收支、開支佔預算百分比、本月餘日每日可用額度與待確認草稿數目（退款唔計入開支）。',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        month: { type: 'string', description: 'YYYY-MM，預設本月' },
      },
    },
  },
  {
    name: 'bus_lookup_eta',
    description: '查詢九巴／城巴官方雙向停站表與實時到站 ETA。嚴格按目的地方向過濾，絕唔會回傳反方向車站。',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        route: { type: 'string', description: '巴士路線號碼如 961' },
        stopKeyword: { type: 'string', description: '出發地標或站名如 兆麟、利源東街、中環交易廣場' },
        directionHint: { type: 'string', description: '目的地方向如 往灣仔、返屯門' },
        windowMinutes: { type: 'integer' },
      },
      required: ['route'],
    },
  },
  {
    name: 'bus_nearby_eta',
    description: '根據手機 GPS 定位查詢附近九巴／龍運官方車站與未來 60 分鐘實時到站班次。未收到 GPS 定位或唔喺香港範圍時要老實回報。',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        radiusMeters: { type: 'integer', description: '搜尋半徑（米），預設 450' },
        routeFilter: { type: 'string', description: '可選：只篩選指定路線號如 961' },
        destHint: { type: 'string', description: '可選：只篩選往某目的地方向如 灣仔、屯門' },
      },
    },
  },
  {
    name: 'bus_alert_manage',
    description: '讀取、新增、修改（包括改上車站／時間／日子／開關）或刪除 Nathan 定時實時巴士自動推送提醒。改站必定先查官方該方向站表，寫入 reminders.json 並讀返核實 stopId/stopName/label 三處一致。',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'create', 'update', 'delete'] },
        targetId: { type: 'string' },
        route: { type: 'string' },
        stopKeyword: { type: 'string' },
        directionHint: { type: 'string' },
        tripType: { type: 'string', enum: ['morning', 'evening', 'custom'] },
        matchTime: { type: 'string', description: 'HH:MM，用於配對現有提醒' },
        startTime: { type: 'string', description: 'HH:MM' },
        endTime: { type: 'string', description: 'HH:MM' },
        onlyDate: { type: 'string', description: 'YYYY-MM-DD（單日提醒用；重複日子留空）' },
        days: { type: 'array', items: { type: 'integer' }, description: '0=日..6=六，平日一至五為 [1,2,3,4,5]' },
        notifyGapMin: { type: 'integer' },
        walkMinutes: { type: 'integer' },
        enabled: { type: 'boolean' },
        label: { type: 'string' },
      },
      required: ['action'],
    },
  },
  {
    name: 'calendar_manage',
    description: '讀取、新增、修改或刪除行事曆行程，寫入伺服器排程並讀返核實。',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'create', 'update', 'delete'] },
        targetId: { type: 'string' },
        matchTitle: { type: 'string' },
        date: { type: 'string', description: 'YYYY-MM-DD' },
        time: { type: 'string', description: 'HH:MM' },
        title: { type: 'string' },
        location: { type: 'string' },
        remindBefore: { type: 'integer' },
      },
      required: ['action'],
    },
  },
  {
    name: 'web_read_and_search',
    description: '真上網讀取公開連結（支援 Instagram embed/oEmbed 嘗試與登入牆偵測）、執行網頁關鍵字搜尋或搜尋香港餐廳／地點。查唔到會老實報錯。',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['url', 'search', 'places'] },
        url: { type: 'string' },
        query: { type: 'string' },
      },
      required: ['mode'],
    },
  },
  {
    name: 'weather_and_map',
    description: '查詢香港即時天氣與未來預報（Open-Meteo），或查詢香港地址／步行估算與 Google/Apple Maps 導航連結（OpenStreetMap）。',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['weather', 'map'] },
        place: { type: 'string' },
        origin: { type: 'string' },
        destination: { type: 'string' },
        dayOffset: { type: 'integer' },
      },
      required: ['mode'],
    },
  },
  {
    name: 'invest_quote_and_scan',
    description: '查詢美股真實延長時段報價（含來源與時間）、K 線技術指標、最新新聞、模擬倉統計與上次掃描報告。',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        symbols: { type: 'array', items: { type: 'string' } },
      },
    },
  },
  {
    name: 'invest_manage',
    description: '管理關注名單、真實持股解套追蹤、模擬倉設定，或記錄真錢買賣建議（真錢買賣永遠唔會自動執行，只回傳等 Alex 批准）。',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['watch_add', 'watch_remove', 'holding_add', 'holding_delete', 'paper_config', 'real_trade_request'] },
        symbols: { type: 'array', items: { type: 'string' } },
        symbol: { type: 'string' },
        shares: { type: 'number' },
        avgCost: { type: 'number' },
        currency: { type: 'string' },
        alertTarget: { type: 'number' },
        alertStop: { type: 'number' },
        enabled: { type: 'boolean' },
        extendedHours: { type: 'boolean' },
        style: { type: 'string', enum: ['穩健', '平衡', '進取', '短線'] },
        initialCash: { type: 'number' },
        runNow: { type: 'boolean' },
        note: { type: 'string' },
      },
      required: ['action'],
    },
  },
  {
    name: 'health_manage',
    description: '記錄運動打卡／步數／體重／睡眠（log），或者讀取近 14 日真實健康趨勢（trend）。冇數據會老實話冇收到，絕唔亂作。',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['log', 'trend'] },
        date: { type: 'string' },
        done: { type: 'boolean' },
        steps: { type: 'number' },
        weightKg: { type: 'number' },
        sleepHours: { type: 'number' },
        workoutMinutes: { type: 'number' },
        workoutType: { type: 'string' },
      },
      required: ['action'],
    },
  },
  {
    name: 'bazi_manage',
    description: '按 Alex 出生資料或今日香港日期真實計算八字命盤與流日五行（calculate），或更新八字出生檔案並讀返核對（update_profile）。結果必須附娛樂參考聲明。',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['calculate', 'update_profile'] },
        birthDate: { type: 'string', description: 'YYYY-MM-DD' },
        birthHour: { type: 'integer' },
        gender: { type: 'string', enum: ['男', '女'] },
      },
      required: ['action'],
    },
  },
  {
    name: 'drama_manage',
    description: '讀取、新增、修改或刪除 Lucas 短片劇本與文字分鏡庫（絕不生成影片以慳 token；改前記得讀前文避免重複）。',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'create', 'update', 'delete'] },
        targetId: { type: 'string' },
        title: { type: 'string' },
        logline: { type: 'string' },
        style: { type: 'string' },
        scenes: { type: 'string' },
      },
      required: ['action'],
    },
  },
  {
    name: 'memory_and_prefs_manage',
    description: '讀取或更新公司設定（預算、忌口、風格、晨報時間）、長期記憶、Dr. Alan 學習進度或 Victoria 職涯 CV 筆記。會自動攔截密碼、API key、銀行/證券資料同未核實事實。',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['read', 'update_prefs', 'remember', 'forget', 'update_learning', 'update_career'] },
        budget: { type: 'string' },
        avoid: { type: 'string' },
        style: { type: 'string' },
        briefingEnabled: { type: 'boolean' },
        briefingTime: { type: 'string' },
        realAssetsBankCash: { type: 'number' },
        realAssetsEWallet: { type: 'number' },
        realAssetsSavingsOther: { type: 'number' },
        category: { type: 'string' },
        text: { type: 'string' },
        keyword: { type: 'string' },
      },
      required: ['action'],
    },
  },
  {
    name: 'push_notify',
    description: '即時或延遲發送真實手機 Web Push 通知，回傳實際送達裝置數；如未配對裝置或失敗會老實回報。',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        body: { type: 'string' },
        delayMinutes: { type: 'integer' },
        url: { type: 'string' },
      },
      required: ['title', 'body'],
    },
  },
  {
    name: 'generate_simple_diagram',
    description: '繪製簡潔易明嘅向量示意圖（SVG），適用於動作示範圖（例如健身前膊／深蹲姿勢）、概念圖解、流程圖、股價支持阻力圖、分鏡草圖。絕唔可以話「系統出唔到圖」，只要 Alex 想睇圖就呼叫呢個工具。',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        topic: { type: 'string', description: '圖表主題或具體動作名稱（例如「啞鈴前平舉（前膊）」、「NVDA 突破與止蝕位示意」）' },
        focus: { type: 'string', description: '想重點標示嘅細節或步驟（可選）' },
      },
      required: ['topic'],
    },
  },
];

const COLLEAGUE_TOOL_MAP = {
  sophie: TOOL_DECLARATIONS.map((t) => t.name),
  claire: ['calendar_manage', 'web_read_and_search', 'weather_and_map', 'ledger_budget_summary', 'invest_quote_and_scan', 'memory_and_prefs_manage', 'push_notify', 'generate_simple_diagram'],
  marcus: ['ledger_add_draft', 'ledger_update_or_delete', 'ledger_budget_summary', 'memory_and_prefs_manage', 'push_notify', 'generate_simple_diagram'],
  evelyn: ['invest_quote_and_scan', 'invest_manage', 'ledger_budget_summary', 'web_read_and_search', 'memory_and_prefs_manage', 'push_notify', 'generate_simple_diagram'],
  nathan: ['bus_lookup_eta', 'bus_nearby_eta', 'bus_alert_manage', 'weather_and_map', 'calendar_manage', 'memory_and_prefs_manage', 'push_notify', 'generate_simple_diagram'],
  ryan: ['health_manage', 'memory_and_prefs_manage', 'push_notify', 'generate_simple_diagram'],
  alan: ['memory_and_prefs_manage', 'web_read_and_search', 'drama_manage', 'generate_simple_diagram'],
  vance: ['bazi_manage', 'calendar_manage', 'memory_and_prefs_manage', 'generate_simple_diagram'],
  lucas: ['drama_manage', 'memory_and_prefs_manage', 'generate_simple_diagram'],
  victoria: ['memory_and_prefs_manage', 'web_read_and_search', 'calendar_manage', 'generate_simple_diagram'],
  harrison: ['health_manage', 'memory_and_prefs_manage', 'generate_simple_diagram'],
};

function getToolsForColleague(colleagueId) {
  const names = new Set(COLLEAGUE_TOOL_MAP[colleagueId] || ['memory_and_prefs_manage', 'web_read_and_search', 'generate_simple_diagram']);
  return TOOL_DECLARATIONS.filter((d) => names.has(d.name));
}

function createToolRegistry(deps = {}) {
  const {
    readRuntimeJson = () => ({}),
    writeRuntimeJson = () => {},
    liveLookupBusEta = async () => null,
    liveLookupNearbyBuses = async () => null,
    fetchExtendedUsQuote = async () => null,
    fetchFinnhubCompanyNews = async () => [],
    fetchShortTermIndicatorsMap = async () => ({}),
    liveLookupPlaces = async () => null,
    computeBaZiChart = () => null,
    dispatchWebPush = async () => ({ sent: 0, total: 0, lastError: '未接推播' }),
    scheduleOneShotPush = () => ({ mins: 1, hkDueStr: '' }),
    parseHkPaymentText = () => null,
    lookupUrlsInText = async () => null,
    fetchWeatherReport = async () => '',
    fetchMapReport = async () => '',
    searchWeb = async () => [],
    getUsMarketSession = () => ({ session: 'CLOSED', label: '休市', isTradeable: false }),
    generateSimpleDiagram = require('./diagram-svg').generateSimpleDiagram,
    fetchImpl = typeof fetch === 'function' ? fetch : null,
  } = deps;

  const handlers = {
    async ledger_add_draft(args, ctx) {
      const rawText = String(args.rawText || args.merchant || '').trim();
      const todayIso = ctx.todayIso || hkNowDate();
      // KMB monthly pass / zero-charge tap guardrail
      if (KMB_MONTHLY_PASS_RE.test(rawText) || (/(?:月票|沒有收費|no\s*charge)/i.test(rawText) && !/購買月票|續期月票|買月票/.test(rawText))) {
        return makeReceipt({
          tool: 'ledger_add_draft',
          domain: 'ledger',
          ok: true,
          changed: false,
          after: '九巴月票／零收費拍卡，唔出開支草稿。',
          source: 'Marcus 記帳規則',
          facts: { ignoredMonthlyPass: true },
        });
      }
      const parsed = parseHkPaymentText(rawText, args.source || '') || null;
      if (parsed && parsed.ignore) {
        return makeReceipt({
          tool: 'ledger_add_draft',
          domain: 'ledger',
          ok: true,
          changed: false,
          after: parsed.ignoreReason || '內部轉帳或沒有收費，唔出開支草稿。',
          source: 'Marcus 記帳規則',
          facts: { ignored: true },
        });
      }
      const amount = round2(Number(args.amount) > 0 ? Number(args.amount) : (parsed?.amount || 0));
      if (!(amount > 0)) {
        return makeReceipt({
          tool: 'ledger_add_draft',
          domain: 'ledger',
          ok: false,
          changed: false,
          error: '認唔到有效港幣金額，未有建立草稿。',
        });
      }
      const isRefund = args.kind === 'refund' || Boolean(parsed?.refund) || /退款|退回|refund/i.test(rawText);
      const kind = isRefund ? 'refund' : (args.kind === 'income' || parsed?.kind === 'income' ? 'income' : 'expense');
      const merchant = String(args.merchant || parsed?.merchant || (kind === 'refund' ? '退款（唔當開支）' : '日常記帳')).trim().slice(0, 60);
      const source = String(args.source || parsed?.source || '對話記帳草稿').trim().slice(0, 40);
      const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(String(args.date || '')) ? String(args.date) : todayIso;
      const atTs = dateStr !== todayIso ? hkDateToTs(dateStr, Date.now()) : Date.now();
      const now = Date.now();
      const DEDUPE_MS = 20 * 60 * 1000;
      const incomingProv = detectProvider(source, rawText);
      const normMerch = normalizeMerchant(merchant);

      ctx.state.drafts = Array.isArray(ctx.state.drafts) ? ctx.state.drafts : [];
      ctx.state.expenses = Array.isArray(ctx.state.expenses) ? ctx.state.expenses : [];

      const isDup = (x) => {
        if (!x || Math.abs(Number(x.amount || 0) - amount) >= 0.01) return false;
        if (txnKind(x) !== kind) return false;
        if (Math.abs(now - (Number(x.at) || 0)) >= DEDUPE_MS) return false;
        const pPrev = detectProvider(x.source, x.raw);
        if (incomingProv !== 'other' && pPrev === incomingProv) return true;
        return Boolean(normMerch && normalizeMerchant(x.merchant) === normMerch);
      };

      const dupDraft = ctx.state.drafts.find(isDup);
      const dupExp = ctx.state.expenses.find(isDup);
      if (dupDraft || dupExp) {
        const hit = dupDraft || dupExp;
        return makeReceipt({
          tool: 'ledger_add_draft',
          domain: 'ledger',
          ok: true,
          changed: false,
          after: `同筆交易已有記錄（HK$${amount.toFixed(2)}「${hit.merchant}」），已自動去重唔重複開草稿。`,
          source: 'OneCorp 帳本資料庫',
          facts: { deduplicated: true, amount, merchant: hit.merchant, kind },
          data: hit,
        });
      }

      const wantsDirect = Boolean(args.directBook) && /(?:直接入帳|即刻入帳|直接記落帳本|唔使草稿)/.test(String(ctx.userPrompt || ''));
      const item = {
        id: now + Math.floor(Math.random() * 900 + 10),
        amount,
        merchant,
        source,
        kind,
        refund: kind === 'refund',
        raw: rawText.slice(0, 600),
        at: atTs,
        status: wantsDirect ? '已入帳' : (kind === 'refund' ? '退款待確認' : kind === 'income' ? '收入待確認' : '待確認'),
      };

      if (wantsDirect) {
        ctx.state.expenses.unshift(item);
        ctx.state.expenses.sort((a, b) => (b.at || 0) - (a.at || 0));
        // Read-back verification
        const verify = ctx.state.expenses.find((x) => x && x.id === item.id);
        if (!verify) return makeReceipt({ tool: 'ledger_add_draft', domain: 'ledger', ok: false, changed: false, error: '寫入帳本後核對失敗。' });
        ctx.statePatch.expenses = ctx.state.expenses;
        return makeReceipt({
          tool: 'ledger_add_draft',
          domain: 'ledger',
          ok: true,
          changed: true,
          before: '帳本未有此筆',
          after: `已直接入帳：${kind === 'income' ? '+' : kind === 'refund' ? '退款 ' : '-'}HK$${verify.amount.toFixed(2)}「${verify.merchant}」(${dateStr})`,
          source: 'OneCorp 帳本資料庫',
          facts: { amount: verify.amount, merchant: verify.merchant, kind, date: dateStr, pool: 'expenses' },
          data: verify,
        });
      }

      ctx.state.drafts.unshift(item);
      ctx.state.drafts = ctx.state.drafts.slice(0, 200);
      const verify = ctx.state.drafts.find((x) => x && x.id === item.id);
      if (!verify) return makeReceipt({ tool: 'ledger_add_draft', domain: 'ledger', ok: false, changed: false, error: '寫入草稿箱後核對失敗。' });
      ctx.statePatch.drafts = ctx.state.drafts;
      return makeReceipt({
        tool: 'ledger_add_draft',
        domain: 'ledger',
        ok: true,
        changed: true,
        before: `草稿箱原本 ${ctx.state.drafts.length - 1} 筆`,
        after: `已建立待確認草稿：${kind === 'income' ? '+' : kind === 'refund' ? '退款 ' : '-'}HK$${verify.amount.toFixed(2)}「${verify.merchant}」(${dateStr})`,
        source: 'OneCorp 帳本草稿箱',
        facts: { amount: verify.amount, merchant: verify.merchant, kind, date: dateStr, pool: 'drafts', draftId: verify.id },
        data: verify,
      });
    },

    async ledger_update_or_delete(args, ctx) {
      const action = String(args.action || '');
      const poolName = args.pool === 'drafts' || action === 'approve_draft' ? 'drafts' : 'expenses';
      ctx.state.drafts = Array.isArray(ctx.state.drafts) ? ctx.state.drafts : [];
      ctx.state.expenses = Array.isArray(ctx.state.expenses) ? ctx.state.expenses : [];
      const list = ctx.state[poolName];
      const tid = String(args.targetId || '').trim();
      const mMerch = String(args.matchMerchant || '').trim().toLowerCase();

      // Strict matching: NEVER fall back to index 0 when not found!
      let idx = tid ? list.findIndex((x) => x && String(x.id) === tid) : -1;
      if (idx < 0 && mMerch) {
        idx = list.findIndex((x) => x && String(x.merchant || '').toLowerCase().includes(mMerch));
      }
      if (idx < 0) {
        return makeReceipt({
          tool: 'ledger_update_or_delete',
          domain: 'ledger',
          ok: false,
          changed: false,
          error: `喺${poolName === 'drafts' ? '待確認草稿' : '帳本'}搵唔到「${mMerch || tid || '指定項目'}」，未有改動。`,
        });
      }

      const target = list[idx];
      const beforeStr = `${target.merchant} HK$${round2(target.amount).toFixed(2)}`;

      if (action === 'approve_draft') {
        const [moved] = ctx.state.drafts.splice(idx, 1);
        const booked = { ...moved, status: '已入帳', approvedAt: Date.now() };
        ctx.state.expenses.unshift(booked);
        ctx.state.expenses.sort((a, b) => (b.at || 0) - (a.at || 0));
        ctx.statePatch.drafts = ctx.state.drafts;
        ctx.statePatch.expenses = ctx.state.expenses;
        return makeReceipt({
          tool: 'ledger_update_or_delete',
          domain: 'ledger',
          ok: true,
          changed: true,
          before: `草稿：${beforeStr}`,
          after: `已批准入帳：${booked.merchant} HK$${round2(booked.amount).toFixed(2)}`,
          source: 'OneCorp 帳本資料庫',
          facts: { amount: round2(booked.amount), merchant: booked.merchant, kind: txnKind(booked) },
          data: booked,
        });
      }

      if (action === 'delete') {
        list.splice(idx, 1);
        ctx.statePatch[poolName] = list;
        const stillThere = list.some((x) => x && x.id === target.id);
        if (stillThere) {
          return makeReceipt({ tool: 'ledger_update_or_delete', domain: 'ledger', ok: false, changed: false, error: '刪除後核對失敗。' });
        }
        return makeReceipt({
          tool: 'ledger_update_or_delete',
          domain: 'ledger',
          ok: true,
          changed: true,
          before: beforeStr,
          after: `已刪除：${beforeStr}`,
          source: 'OneCorp 帳本資料庫',
          facts: { deletedId: target.id, amount: round2(target.amount), merchant: target.merchant },
        });
      }

      // update
      const updated = {
        ...target,
        ...(Number(args.amount) > 0 ? { amount: round2(args.amount) } : {}),
        ...(args.merchant ? { merchant: String(args.merchant).trim().slice(0, 60) } : {}),
        ...(args.kind === 'income' || args.kind === 'expense' || args.kind === 'refund' ? { kind: args.kind, refund: args.kind === 'refund' } : {}),
        ...(/^\d{4}-\d{2}-\d{2}$/.test(String(args.date || '')) ? { at: hkDateToTs(args.date, target.at) } : {}),
      };
      list[idx] = updated;
      if (poolName === 'expenses') list.sort((a, b) => (b.at || 0) - (a.at || 0));
      const verify = list.find((x) => x && x.id === target.id);
      if (!verify) return makeReceipt({ tool: 'ledger_update_or_delete', domain: 'ledger', ok: false, changed: false, error: '更新後核對失敗。' });
      ctx.statePatch[poolName] = list;
      return makeReceipt({
        tool: 'ledger_update_or_delete',
        domain: 'ledger',
        ok: true,
        changed: true,
        before: beforeStr,
        after: `已更正：${verify.merchant} HK$${round2(verify.amount).toFixed(2)}`,
        source: 'OneCorp 帳本資料庫',
        facts: { amount: round2(verify.amount), merchant: verify.merchant, kind: txnKind(verify) },
        data: verify,
      });
    },

    async ledger_budget_summary(args, ctx) {
      const month = /^\d{4}-\d{2}$/.test(String(args.month || '')) ? String(args.month) : (ctx.todayIso || hkNowDate()).slice(0, 7);
      const exps = Array.isArray(ctx.state.expenses) ? ctx.state.expenses : [];
      const drafts = Array.isArray(ctx.state.drafts) ? ctx.state.drafts : [];
      let income = 0;
      let spend = 0;
      let refundTotal = 0;
      for (const e of exps) {
        if (!e || hkMonthKey(e.at) !== month) continue;
        const k = txnKind(e);
        const amt = Number(e.amount) || 0;
        if (k === 'income') income += amt;
        else if (k === 'refund') refundTotal += amt;
        else spend += amt;
      }
      income = round2(income);
      spend = round2(spend);
      refundTotal = round2(refundTotal);
      const budgetRaw = ctx.state.memory?.budget || '';
      const budget = round2(Number(ctx.state.budgetLimit) || parseBudgetNumber(budgetRaw) || 0);
      const pct = budget > 0 ? Math.round((spend / budget) * 100) : null;
      const [y, m] = month.split('-').map(Number);
      const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const curDay = Number((ctx.todayIso || hkNowDate()).slice(8, 10)) || 1;
      const remainingDays = Math.max(1, daysInMonth - curDay + 1);
      const remainingBudget = budget > 0 ? round2(budget - spend) : null;
      const dailyAllowance = remainingBudget !== null ? round2(Math.max(0, remainingBudget) / remainingDays) : null;
      const pendingDraftsCount = drafts.length;
      const raRaw = ctx.state.pushPrefs && ctx.state.pushPrefs.realAssets && typeof ctx.state.pushPrefs.realAssets === 'object'
        ? ctx.state.pushPrefs.realAssets
        : null;
      let realAssets = { configured: false, current: 0, baseTotal: 0, delta: 0, bankCash: 0, eWallet: 0, savingsOther: 0, countAfter: 0 };
      if (raRaw && Number(raRaw.asOfTs) > 0) {
        const bankCash = Math.max(0, round2(raRaw.bankCash));
        const eWallet = Math.max(0, round2(raRaw.eWallet));
        const savingsOther = Math.max(0, round2(raRaw.savingsOther));
        const baseTotal = round2(bankCash + eWallet + savingsOther);
        const asOfTs = Number(raRaw.asOfTs);
        let incAfter = 0;
        let expAfter = 0;
        let countAfter = 0;
        for (const e of exps) {
          if (!e || Number(e.at) < asOfTs) continue;
          const k = txnKind(e);
          const amt = Math.max(0, Number(e.amount) || 0);
          if (k === 'income' || k === 'refund') { incAfter += amt; countAfter++; }
          else if (k === 'expense') { expAfter += amt; countAfter++; }
        }
        const delta = round2(incAfter - expAfter);
        realAssets = { configured: true, current: round2(baseTotal + delta), baseTotal, delta, bankCash, eWallet, savingsOther, countAfter };
      }
      const wantsAssets = /資產|剩|仲有幾多|結餘|戶口|身家|淨值/.test(String(ctx.userPrompt || ''));
      const summary = `${month} 收入 HK$${income.toFixed(0)}、開支 HK$${spend.toFixed(0)}` +
        (refundTotal > 0 ? `（退款 HK$${refundTotal.toFixed(0)} 唔當開支）` : '') +
        (budget > 0 ? `｜預算 HK$${budget.toFixed(0)}（已用 ${pct}%，餘 ${remainingDays} 日每日約 HK$${dailyAllowance.toFixed(0)}）` : '') +
        (realAssets.configured
          ? `｜現時真實資產 HK$${realAssets.current.toFixed(0)}（校準後變動 ${realAssets.delta >= 0 ? '+' : ''}HK$${realAssets.delta.toFixed(0)}）`
          : (wantsAssets ? '｜真實資產未設定（可去 Marcus 帳本頁設定起始基準）' : '')) +
        `｜待確認草稿 ${pendingDraftsCount} 筆`;
      return makeReceipt({
        tool: 'ledger_budget_summary',
        domain: 'ledger',
        ok: true,
        changed: false,
        after: summary,
        source: 'OneCorp 帳本資料庫',
        facts: { month, income, spend, refundTotal, budget, pct, remainingDays, dailyAllowance, pendingDraftsCount, realAssets },
        data: { month, income, spend, refundTotal, budget, pct, remainingDays, dailyAllowance, pendingDraftsCount, realAssets },
      });
    },

    async bus_lookup_eta(args, ctx) {
      const route = sanitizeBusRoute(args.route);
      if (!route) {
        return makeReceipt({ tool: 'bus_lookup_eta', domain: 'bus', ok: false, changed: false, error: '未提供有效巴士路線號碼。' });
      }
      const res = await liveLookupBusEta({
        route,
        stopKeyword: String(args.stopKeyword || '').trim(),
        directionHint: String(args.directionHint || '').trim(),
        windowMinutes: Number(args.windowMinutes) || 30,
        fullPrompt: ctx.userPrompt || '',
        userLat: ctx.userLat ?? null,
        userLng: ctx.userLng ?? null,
      }).catch((e) => ({ ok: false, error: e?.message || '官方 API 查詢失敗' }));

      if (!res || res.ok === false && !res.summary) {
        return makeReceipt({
          tool: 'bus_lookup_eta',
          domain: 'bus',
          ok: false,
          changed: false,
          source: '九巴／城巴官方 API',
          error: res?.error || `查唔到路線 ${route} 官方實時資料。`,
        });
      }
      const r = res.resolved || null;
      const arrs = Array.isArray(res.eta?.arrivals) ? res.eta.arrivals : [];
      return makeReceipt({
        tool: 'bus_lookup_eta',
        domain: 'bus',
        ok: Boolean(r || res.summary),
        changed: false,
        after: r
          ? `${r.route} 往${r.destName}｜${r.stopName}${arrs.length ? `｜下班 ${arrs[0].mins <= 0 ? '即將到站' : `${arrs[0].mins} 分鐘`}（${arrs[0].hkTime}）` : '｜暫無班次'}`
          : String(res.summary || '').slice(0, 180),
        source: r ? `${r.company === 'CTB' ? '城巴' : '九巴'}官方實時 API` : '九巴／城巴官方站表',
        facts: {
          route: r?.route || route,
          stopName: r?.stopName || '',
          stopId: r?.stopId || '',
          destName: r?.destName || '',
          direction: r?.direction || '',
        },
        data: { summary: res.summary, resolved: r, eta: res.eta || null, pushPreview: res.pushPreview || null },
      });
    },

    async bus_nearby_eta(args, ctx) {
      if (!Number.isFinite(ctx.userLat) || !Number.isFinite(ctx.userLng)) {
        return makeReceipt({
          tool: 'bus_nearby_eta',
          domain: 'bus',
          ok: false,
          changed: false,
          source: '九巴／龍運官方實時 API',
          error: '未收到手機 GPS 定位，請喺 iPhone 允許 OneCorp 取用位置，或者話我知你喺邊個車站／地標附近。',
        });
      }
      const res = await liveLookupNearbyBuses({
        lat: ctx.userLat,
        lng: ctx.userLng,
        radiusMeters: Number(args.radiusMeters) || 450,
        routeFilter: String(args.routeFilter || '').trim(),
        destHint: String(args.destHint || '').trim(),
      }).catch((e) => ({ ok: false, error: e?.message || '查詢附近巴士失敗' }));
      if (!res || res.ok === false) {
        return makeReceipt({
          tool: 'bus_nearby_eta',
          domain: 'bus',
          ok: false,
          changed: false,
          source: '九巴／龍運官方實時 API',
          error: res?.error || '暫時查唔到附近巴士站實時班次。',
        });
      }
      const stops = Array.isArray(res.stops) ? res.stops : [];
      return makeReceipt({
        tool: 'bus_nearby_eta',
        domain: 'bus',
        ok: true,
        changed: false,
        after: res.summary || '已查詢附近巴士站。',
        source: '九巴／龍運官方實時 API（GPS 附近車站）',
        facts: {
          stopCount: stops.length,
          routeCount: Number(res.routeCount) || 0,
          nearestStop: stops[0]?.nameTc || '',
          checkedAt: res.checkedAt || '',
        },
        data: res,
      });
    },

    async bus_alert_manage(args, ctx) {
      const action = String(args.action || 'list');
      const remState = readRuntimeJson('reminders.json', { events: [], duties: [], commuteAlerts: [], sent: {} });
      const prevAlerts = Array.isArray(remState.commuteAlerts) && remState.commuteAlerts.length
        ? remState.commuteAlerts.slice()
        : (Array.isArray(ctx.state.commuteAlerts) ? ctx.state.commuteAlerts.slice() : []);

      if (action === 'list') {
        const listTxt = prevAlerts.length
          ? prevAlerts.map((a) => `${a.route} 往${a.destName || ''}｜${a.stopName}｜${a.offWorkTime}`).join('；')
          : '暫無巴士提醒';
        return makeReceipt({
          tool: 'bus_alert_manage',
          domain: 'bus',
          ok: true,
          changed: false,
          after: listTxt,
          source: 'OneCorp 排程資料庫',
          facts: { count: prevAlerts.length },
          data: prevAlerts,
        });
      }

      if (action === 'create') {
        const route = sanitizeBusRoute(args.route);
        if (!route) return makeReceipt({ tool: 'bus_alert_manage', domain: 'bus', ok: false, changed: false, error: '未提供有效巴士路線，未建立提醒。' });
        const stopKw = String(args.stopKeyword || '').trim();
        const dirHint = String(args.directionHint || '').trim();
        const lookup = await liveLookupBusEta({
          route,
          stopKeyword: stopKw,
          directionHint: dirHint,
          windowMinutes: 30,
          fullPrompt: ctx.userPrompt || `${route} ${dirHint} ${stopKw}`,
          userLat: ctx.userLat ?? null,
          userLng: ctx.userLng ?? null,
        }).catch(() => null);
        const r = lookup?.resolved;
        if (!r || !r.stopId || !r.stopName) {
          return makeReceipt({
            tool: 'bus_alert_manage',
            domain: 'bus',
            ok: false,
            changed: false,
            source: '九巴／城巴官方站表',
            error: `未能喺 ${route}${dirHint ? `（${dirHint}）` : ''} 官方站表鎖定上車站「${stopKw || '未提供'}」，未有寫入提醒。`,
          });
        }
        const st = parseHM(args.startTime) || { hh: 7, mm: 15, str: '07:15', total: 435 };
        const et = parseHM(args.endTime);
        let durationMin = 30;
        if (et) {
          let diff = et.total - st.total;
          if (diff <= 0) diff += 1440;
          durationMin = Math.max(10, Math.min(120, diff));
        }
        const onlyDate = /^\d{4}-\d{2}-\d{2}$/.test(String(args.onlyDate || '')) ? String(args.onlyDate) : '';
        const days = Array.isArray(args.days) && args.days.length
          ? args.days.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)
          : [1, 2, 3, 4, 5];
        const tripType = ['morning', 'evening', 'custom'].includes(String(args.tripType || ''))
          ? String(args.tripType)
          : (st.hh < 12 ? 'morning' : st.hh >= 16 ? 'evening' : 'custom');
        const notifyGapMin = Math.max(3, Math.min(30, Number(args.notifyGapMin) || 5));
        const walkMinutes = Math.max(0, Math.min(45, Number(args.walkMinutes) || Number(r.walkMinutes) || 5));
        const tripPrefix = tripType === 'morning' ? '返工・' : tripType === 'evening' ? '放工・' : '';
        const newAlert = {
          id: `bus-chat-${r.company}-${r.route}-${r.stopId}-${st.str.replace(':', '')}${onlyDate ? `-${onlyDate}` : ''}`.slice(0, 64),
          enabled: true,
          label: String(args.label || `${tripPrefix}${r.route}往${r.destName}｜${r.stopName}`).trim().slice(0, 50),
          tripType,
          company: r.company,
          route: r.route,
          direction: r.direction,
          serviceType: r.serviceType || '1',
          destName: r.destName || '',
          stopId: r.stopId,
          stopSeq: r.stopSeq ?? null,
          stopName: r.stopName,
          offWorkTime: st.str,
          windowMode: 'after',
          windowBeforeMin: durationMin,
          walkMinutes,
          notifyGapMin,
          onlyDate,
          days,
        };
        const nextAlerts = [newAlert, ...prevAlerts.filter((a) => a && a.id !== newAlert.id)].slice(0, 20);
        writeRuntimeJson('reminders.json', { ...remState, commuteAlerts: nextAlerts, updatedAt: new Date().toISOString() });
        // Read-back verification from reminders.json
        const verifyState = readRuntimeJson('reminders.json', { commuteAlerts: [] });
        const verified = (verifyState.commuteAlerts || []).find((a) => a && a.id === newAlert.id);
        if (!verified || verified.stopId !== r.stopId || verified.stopName !== r.stopName) {
          return makeReceipt({ tool: 'bus_alert_manage', domain: 'bus', ok: false, changed: false, error: '寫入提醒後讀返核對失敗。' });
        }
        ctx.state.commuteAlerts = verifyState.commuteAlerts;
        ctx.statePatch.commuteAlerts = verifyState.commuteAlerts;
        ctx.actions.push({ type: 'commute_alert', alert: verified });
        const endTot = (st.total + durationMin) % 1440;
        const endStr = `${String(Math.floor(endTot / 60)).padStart(2, '0')}:${String(endTot % 60).padStart(2, '0')}`;
        return makeReceipt({
          tool: 'bus_alert_manage',
          domain: 'bus',
          ok: true,
          changed: true,
          before: '未有此巴士提醒',
          after: `${verified.route} 往${verified.destName}｜${verified.stopName}｜${onlyDate || '逢星期 ' + days.join(',')} ${verified.offWorkTime}–${endStr} 每 ${verified.notifyGapMin} 分鐘`,
          source: 'OneCorp 排程資料庫＋官方站表',
          facts: { route: verified.route, stopName: verified.stopName, stopId: verified.stopId, destName: verified.destName, startTime: verified.offWorkTime, endTime: endStr },
          data: verified,
        });
      }

      // Match existing alert for update or delete
      const targetId = String(args.targetId || '').trim();
      const targetRoute = sanitizeBusRoute(args.route || '');
      const matchHM = parseHM(args.matchTime || '');
      const dirText = String(args.directionHint || '');
      const isDirCompat = (a) => {
        if (!dirText || !a?.destName) return true;
        const cleanDir = dirText.replace(/^(?:過海往?|往|去|返)\s*/, '');
        const hay = `${a.destName} ${a.label || ''} ${a.stopName || ''}`;
        return !cleanDir || hay.includes(cleanDir);
      };
      const isTimeCompat = (a) => {
        if (!matchHM) return true;
        const t2 = parseHM(a?.offWorkTime);
        if (!t2) return true;
        const diff = Math.abs(matchHM.total - t2.total);
        return Math.min(diff, 1440 - diff) <= 120;
      };
      let matchIdx = targetId ? prevAlerts.findIndex((a) => a && a.id === targetId) : -1;
      if (matchIdx < 0 && targetRoute && matchHM) {
        matchIdx = prevAlerts.findIndex((a) => a && a.route === targetRoute && a.offWorkTime === matchHM.str && isDirCompat(a));
      }
      if (matchIdx < 0 && args.stopKeyword) {
        const kw = String(args.stopKeyword).replace(/(?:巴士站|總站|站)$/, '').trim();
        // When changing stop, match the alert whose route/direction matches (or the single alert if only 1)
        matchIdx = prevAlerts.findIndex((a) => a && (!targetRoute || a.route === targetRoute) && isDirCompat(a) && isTimeCompat(a) && a.stopName !== kw);
      }
      if (matchIdx < 0 && matchHM) {
        matchIdx = prevAlerts.findIndex((a) => a && a.offWorkTime === matchHM.str && isDirCompat(a));
      }
      if (matchIdx < 0 && targetRoute) {
        matchIdx = prevAlerts.findIndex((a) => a && a.route === targetRoute && isTimeCompat(a) && isDirCompat(a));
      }
      if (matchIdx < 0 && prevAlerts.length === 1 && isDirCompat(prevAlerts[0]) && isTimeCompat(prevAlerts[0])) {
        matchIdx = 0;
      }

      if (matchIdx < 0) {
        return makeReceipt({
          tool: 'bus_alert_manage',
          domain: 'bus',
          ok: false,
          changed: false,
          error: '搵唔到符合路線／方向／時間嘅現有巴士提醒，未有改動。',
        });
      }

      const target = prevAlerts[matchIdx];
      const beforeDesc = `${target.route} 往${target.destName || ''}｜${target.stopName}｜${target.offWorkTime}`;

      if (action === 'delete') {
        const nextAlerts = prevAlerts.filter((_, i) => i !== matchIdx);
        writeRuntimeJson('reminders.json', { ...remState, commuteAlerts: nextAlerts, updatedAt: new Date().toISOString() });
        const verifyState = readRuntimeJson('reminders.json', { commuteAlerts: [] });
        if ((verifyState.commuteAlerts || []).some((a) => a && a.id === target.id)) {
          return makeReceipt({ tool: 'bus_alert_manage', domain: 'bus', ok: false, changed: false, error: '刪除後讀返核對失敗。' });
        }
        ctx.state.commuteAlerts = verifyState.commuteAlerts;
        ctx.statePatch.commuteAlerts = verifyState.commuteAlerts;
        ctx.actions.push({ type: 'commute_alert_delete', id: target.id, label: target.label, route: target.route });
        return makeReceipt({
          tool: 'bus_alert_manage',
          domain: 'bus',
          ok: true,
          changed: true,
          before: beforeDesc,
          after: '已刪除',
          source: 'OneCorp 排程資料庫',
          facts: { route: target.route, deletedId: target.id },
        });
      }

      // update
      let updated = { ...target };
      if (['morning', 'evening', 'custom'].includes(String(args.tripType || ''))) updated.tripType = String(args.tripType);
      const newSt = parseHM(args.startTime);
      const newEt = parseHM(args.endTime);
      if (newSt) {
        updated.offWorkTime = newSt.str;
        if (newEt) {
          let diff = newEt.total - newSt.total;
          if (diff <= 0) diff += 1440;
          updated.windowBeforeMin = Math.max(10, Math.min(120, diff));
        }
      }
      if (Array.isArray(args.days) && args.days.length) {
        const cleanDays = args.days.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
        if (cleanDays.length) updated.days = cleanDays;
      }
      if (Number.isFinite(Number(args.notifyGapMin)) && Number(args.notifyGapMin) >= 3) {
        updated.notifyGapMin = Math.max(3, Math.min(30, Number(args.notifyGapMin)));
      }
      if (Number.isFinite(Number(args.walkMinutes)) && Number(args.walkMinutes) >= 0) {
        updated.walkMinutes = Math.max(0, Math.min(45, Number(args.walkMinutes)));
      }
      if (typeof args.enabled === 'boolean') updated.enabled = args.enabled;
      if (args.label && String(args.label).trim()) updated.label = String(args.label).trim().slice(0, 50);

      const wantStop = requestedStopKeyword({ stopKeyword: args.stopKeyword, label: args.label }, ctx.userPrompt || '', target);
      if (wantStop && wantStop !== String(target.stopName || '').trim()) {
        const res = await liveLookupBusEta({
          route: target.route,
          stopKeyword: wantStop,
          directionHint: String(args.directionHint || target.destName || ''),
          fullPrompt: `往${target.destName || ''} ${wantStop}上車`,
        }).catch(() => null);
        if (!res?.resolved?.stopId || !res.resolved.stopName) {
          return makeReceipt({
            tool: 'bus_alert_manage',
            domain: 'bus',
            ok: false,
            changed: false,
            source: '九巴／城巴官方站表',
            error: `未能喺官方站表核實「${wantStop}」（唔喺 ${target.route} 往${target.destName || ''} 官方站表入面），未有改動，上車站保留${target.stopName}。`,
            facts: { route: target.route, stopName: target.stopName, stopId: target.stopId },
          });
        }
        updated = applyResolvedStop(updated, res.resolved);
      }

      const nextAlerts = prevAlerts.map((a, i) => (i === matchIdx ? updated : a));
      writeRuntimeJson('reminders.json', { ...remState, commuteAlerts: nextAlerts, updatedAt: new Date().toISOString() });
      const verifyState = readRuntimeJson('reminders.json', { commuteAlerts: [] });
      const verified = (verifyState.commuteAlerts || []).find((a) => a && a.id === updated.id);
      if (!verified || !isStopConsistent(verified) || verified.stopId !== updated.stopId || verified.stopName !== updated.stopName) {
        return makeReceipt({ tool: 'bus_alert_manage', domain: 'bus', ok: false, changed: false, error: '改站後讀返核對唔一致，未確認成功。', facts: { stopName: target.stopName } });
      }
      ctx.state.commuteAlerts = verifyState.commuteAlerts;
      ctx.statePatch.commuteAlerts = verifyState.commuteAlerts;
      ctx.actions.push({ type: 'commute_alert_update', alert: verified });
      return makeReceipt({
        tool: 'bus_alert_manage',
        domain: 'bus',
        ok: true,
        changed: true,
        before: beforeDesc,
        after: `${verified.route} 往${verified.destName || ''}｜${verified.stopName}｜${verified.offWorkTime}（卡片／提醒／ETA 三處一致）`,
        source: 'OneCorp 排程資料庫＋官方站表',
        facts: { route: verified.route, stopName: verified.stopName, stopId: verified.stopId, label: verified.label, destName: verified.destName },
        data: verified,
      });
    },

    async calendar_manage(args, ctx) {
      const action = String(args.action || 'list');
      const remState = readRuntimeJson('reminders.json', { events: [], duties: [], commuteAlerts: [], sent: {} });
      const prevEvs = Array.isArray(remState.events) && remState.events.length
        ? remState.events.slice()
        : (Array.isArray(ctx.state.calendarEvents) ? ctx.state.calendarEvents.slice() : []);

      if (action === 'list') {
        const upcoming = prevEvs.filter((e) => e && e.date >= (ctx.todayIso || hkNowDate())).slice(0, 8);
        return makeReceipt({
          tool: 'calendar_manage',
          domain: 'calendar',
          ok: true,
          changed: false,
          after: upcoming.length ? upcoming.map((e) => `${e.date} ${e.time} ${e.title}`).join('；') : '嚟緊暫無排程',
          source: 'OneCorp 行事曆資料庫',
          facts: { count: upcoming.length },
          data: upcoming,
        });
      }

      if (action === 'create') {
        const dt = String(args.date || '').trim();
        const tm = parseHM(args.time || '19:00')?.str || '19:00';
        const ttl = String(args.title || '').trim().slice(0, 80);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dt) || !ttl) {
          return makeReceipt({ tool: 'calendar_manage', domain: 'calendar', ok: false, changed: false, error: '行程欠缺有效日期（YYYY-MM-DD）或標題，未有寫入。' });
        }
        const ev = {
          id: `ev-chat-${dt}-${tm.replace(':', '')}-${Math.random().toString(36).slice(2, 6)}`,
          date: dt,
          time: tm,
          title: ttl,
          location: String(args.location || '').trim().slice(0, 120),
          remindBefore: Number.isFinite(Number(args.remindBefore)) ? Math.max(-1, Math.min(1440, Math.round(Number(args.remindBefore)))) : 15,
        };
        const nextEvs = [...prevEvs, ev].sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`)).slice(-200);
        writeRuntimeJson('reminders.json', { ...remState, events: nextEvs, updatedAt: new Date().toISOString() });
        const verifyState = readRuntimeJson('reminders.json', { events: [] });
        const verified = (verifyState.events || []).find((e) => e && e.id === ev.id);
        if (!verified) return makeReceipt({ tool: 'calendar_manage', domain: 'calendar', ok: false, changed: false, error: '寫入行事曆後核對失敗。' });
        ctx.state.calendarEvents = verifyState.events;
        ctx.statePatch.calendar = verifyState.events;
        ctx.actions.push({ type: 'calendar', ...verified });
        return makeReceipt({
          tool: 'calendar_manage',
          domain: 'calendar',
          ok: true,
          changed: true,
          before: '未有此行程',
          after: `${verified.date} ${verified.time}「${verified.title}」${verified.location ? `（${verified.location}）` : ''}`,
          source: 'OneCorp 行事曆資料庫',
          facts: { eventId: verified.id, date: verified.date, time: verified.time, title: verified.title, location: verified.location },
          data: verified,
        });
      }

      const targetId = String(args.targetId || '').trim();
      const matchTitle = String(args.matchTitle || '').trim().toLowerCase();
      let idx = targetId ? prevEvs.findIndex((e) => e && String(e.id) === targetId) : -1;
      if (idx < 0 && matchTitle) idx = prevEvs.findIndex((e) => e && String(e.title || '').toLowerCase().includes(matchTitle));
      if (idx < 0) {
        return makeReceipt({ tool: 'calendar_manage', domain: 'calendar', ok: false, changed: false, error: `行事曆搵唔到「${matchTitle || targetId || '指定行程'}」，未有改動。` });
      }
      const target = prevEvs[idx];
      const beforeDesc = `${target.date} ${target.time}「${target.title}」`;
      if (action === 'delete') {
        const nextEvs = prevEvs.filter((_, i) => i !== idx);
        writeRuntimeJson('reminders.json', { ...remState, events: nextEvs, updatedAt: new Date().toISOString() });
        const verifyState = readRuntimeJson('reminders.json', { events: [] });
        ctx.state.calendarEvents = verifyState.events;
        ctx.statePatch.calendar = verifyState.events;
        ctx.actions.push({ type: 'calendar_delete', id: target.id, title: target.title });
        return makeReceipt({ tool: 'calendar_manage', domain: 'calendar', ok: true, changed: true, before: beforeDesc, after: '已刪除', source: 'OneCorp 行事曆資料庫' });
      }
      const updated = {
        ...target,
        ...(/^\d{4}-\d{2}-\d{2}$/.test(String(args.date || '')) ? { date: String(args.date) } : {}),
        ...(parseHM(args.time) ? { time: parseHM(args.time).str } : {}),
        ...(args.title && String(args.title).trim() ? { title: String(args.title).trim().slice(0, 80) } : {}),
        ...(typeof args.location === 'string' && args.location.trim() ? { location: args.location.trim().slice(0, 120) } : {}),
        ...(Number.isFinite(Number(args.remindBefore)) && Number(args.remindBefore) >= -1 ? { remindBefore: Math.round(Number(args.remindBefore)) } : {}),
      };
      const nextEvs = prevEvs.map((e, i) => (i === idx ? updated : e)).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
      writeRuntimeJson('reminders.json', { ...remState, events: nextEvs, updatedAt: new Date().toISOString() });
      const verifyState = readRuntimeJson('reminders.json', { events: [] });
      const verified = (verifyState.events || []).find((e) => e && e.id === updated.id);
      if (!verified) return makeReceipt({ tool: 'calendar_manage', domain: 'calendar', ok: false, changed: false, error: '更新行程後核對失敗。' });
      ctx.state.calendarEvents = verifyState.events;
      ctx.statePatch.calendar = verifyState.events;
      ctx.actions.push({ type: 'calendar_update', event: verified });
      return makeReceipt({
        tool: 'calendar_manage',
        domain: 'calendar',
        ok: true,
        changed: true,
        before: beforeDesc,
        after: `${verified.date} ${verified.time}「${verified.title}」`,
        source: 'OneCorp 行事曆資料庫',
        facts: { date: verified.date, time: verified.time, title: verified.title, location: verified.location },
        data: verified,
      });
    },

    async web_read_and_search(args, ctx) {
      const mode = String(args.mode || 'url');
      if (mode === 'places') {
        const q = String(args.query || '').trim();
        if (!q) return makeReceipt({ tool: 'web_read_and_search', domain: 'web', ok: false, changed: false, error: '未提供搜尋地點關鍵字。' });
        const placesReport = await liveLookupPlaces(q).catch(() => null);
        if (placesReport) {
          return makeReceipt({
            tool: 'web_read_and_search',
            domain: 'web',
            ok: true,
            changed: false,
            after: String(placesReport).split('\n').slice(1, 4).join('；').slice(0, 220),
            source: 'Google Maps Places',
            data: { report: placesReport },
          });
        }
        // Free fallback via web search when Google Maps key is absent
        const hits = await searchWeb(`${q} 香港 地址`, fetchImpl).catch(() => []);
        if (!hits.length) {
          return makeReceipt({ tool: 'web_read_and_search', domain: 'web', ok: false, changed: false, source: '網頁搜尋', error: `查唔到「${q}」相關地點。` });
        }
        const report = hits.slice(0, 5).map((h) => `- ${h.title}：${h.snippet}${h.url ? ` (${h.url})` : ''}`).join('\n');
        return makeReceipt({
          tool: 'web_read_and_search',
          domain: 'web',
          ok: true,
          changed: false,
          after: hits.slice(0, 2).map((h) => h.title).join('；'),
          source: '公開網頁搜尋',
          facts: { urls: hits.slice(0, 5).map((h) => h.url).filter(Boolean) },
          data: { report, searchResults: hits.slice(0, 5) },
        });
      }

      if (mode === 'search') {
        const q = String(args.query || ctx.userPrompt || '').trim();
        if (!q) return makeReceipt({ tool: 'web_read_and_search', domain: 'web', ok: false, changed: false, error: '未提供搜尋字詞。' });
        const hits = await searchWeb(q, fetchImpl).catch((e) => ({ err: e?.message || '搜尋失敗' }));
        if (!Array.isArray(hits) || !hits.length) {
          return makeReceipt({ tool: 'web_read_and_search', domain: 'web', ok: false, changed: false, source: '公開網頁搜尋', error: hits?.err || '搜尋無結果。' });
        }
        const report = hits.slice(0, 6).map((h) => `- ${h.title}：${h.snippet}${h.url ? ` (${h.url})` : ''}`).join('\n');
        return makeReceipt({
          tool: 'web_read_and_search',
          domain: 'web',
          ok: true,
          changed: false,
          after: `搵到 ${hits.length} 項結果：${hits[0].title}`,
          source: '公開網頁搜尋',
          facts: { urls: hits.slice(0, 6).map((h) => h.url).filter(Boolean) },
          data: { report, searchResults: hits.slice(0, 6) },
        });
      }

      // mode === 'url'
      const textInput = String(args.url || ctx.userPrompt || '').trim();
      const webRes = await lookupUrlsInText(textInput, fetchImpl, { contextText: ctx.contextText || '' }).catch((e) => ({ ok: false, error: e?.message || '讀取失敗' }));
      if (!webRes || !webRes.ok) {
        return makeReceipt({
          tool: 'web_read_and_search',
          domain: 'web',
          ok: false,
          changed: false,
          source: webRes?.source || '公開網頁讀取',
          error: webRes?.error || '連結無法讀取或受登入牆阻擋。',
          data: webRes || null,
        });
      }
      const urls = [
        ...((webRes.urlsRead || []).filter((u) => u && u.ok).map((u) => u.url)),
        ...((webRes.searchResults || []).map((s) => s.url).filter(Boolean)),
      ];
      return makeReceipt({
        tool: 'web_read_and_search',
        domain: 'web',
        ok: true,
        changed: false,
        after: (webRes.urlsRead?.[0]?.title || webRes.searchResults?.[0]?.title || '已讀到公開內容').slice(0, 120),
        source: webRes.source || '公開網頁讀取',
        facts: { urls: urls.slice(0, 6) },
        data: webRes,
      });
    },

    async weather_and_map(args, ctx) {
      if (args.mode === 'map') {
        const dest = String(args.destination || args.place || '').trim();
        if (!dest) return makeReceipt({ tool: 'weather_and_map', domain: 'map', ok: false, changed: false, error: '未提供目的地名稱。' });
        const rep = await fetchMapReport(
          { isMap: true, destination: dest, origin: String(args.origin || '').trim() },
          fetchImpl,
          { userLat: ctx.userLat, userLng: ctx.userLng }
        ).catch((e) => `FAIL:${e?.message || 'OpenStreetMap 查唔到'}`);
        if (!rep || String(rep).startsWith('FAIL:')) {
          return makeReceipt({ tool: 'weather_and_map', domain: 'map', ok: false, changed: false, source: 'OpenStreetMap', error: String(rep || '').replace(/^FAIL:/, '') });
        }
        const okFound = !/查唔到/.test(rep);
        return makeReceipt({
          tool: 'weather_and_map',
          domain: 'map',
          ok: okFound,
          changed: false,
          after: okFound ? String(rep).split('\n')[1]?.slice(0, 160) : String(rep).slice(0, 140),
          source: 'OpenStreetMap/Nominatim',
          error: okFound ? '' : `查唔到「${dest}」確實位置`,
          data: { report: rep },
        });
      }

      const wRep = await fetchWeatherReport(
        { isWeather: true, place: String(args.place || '香港').trim(), dayOffset: Number(args.dayOffset) || 0 },
        fetchImpl,
        { userLat: ctx.userLat, userLng: ctx.userLng }
      ).catch(() => '');
      if (!wRep) {
        return makeReceipt({ tool: 'weather_and_map', domain: 'weather', ok: false, changed: false, source: 'Open-Meteo', error: 'Open-Meteo 暫時無法連線。' });
      }
      return makeReceipt({
        tool: 'weather_and_map',
        domain: 'weather',
        ok: true,
        changed: false,
        after: String(wRep).split('\n').slice(1, 3).join(' ').slice(0, 180),
        source: 'Open-Meteo',
        data: { report: wRep },
      });
    },

    async invest_quote_and_scan(args, ctx) {
      const fhKey = String(process.env.FINNHUB_API_KEY || '').trim();
      const sessionInfo = getUsMarketSession(Date.now());
      const syms = Array.from(new Set(
        (Array.isArray(args.symbols) && args.symbols.length
          ? args.symbols
          : (ctx.state.watch || []).map((w) => w.code).slice(0, 6)
        )
          .map((s) => String(s || '').trim().toUpperCase())
          .filter((s) => /^[A-Z0-9.\-]{1,12}$/.test(s))
      )).slice(0, 6);

      const pp = ctx.state.paperPortfolio || null;
      if (!syms.length) {
        const lastScan = pp?.lastScanReport || null;
        const top3 = Array.isArray(lastScan?.topCandidates) && lastScan.topCandidates.length
          ? lastScan.topCandidates.map((c) => `${c.symbol}(${c.score})`).join('、')
          : (lastScan?.topCandidate ? `${lastScan.topCandidate.symbol}(${lastScan.topCandidate.score})` : '—');
        return makeReceipt({
          tool: 'invest_quote_and_scan',
          domain: 'invest',
          ok: true,
          changed: false,
          after: lastScan
            ? `時段：${lastScan.sessionLabel || sessionInfo.label}｜掃 ${lastScan.universeCount || lastScan.scannedCount} 隻／入圍 ${lastScan.scannedCount} 隻｜頭三：${top3}｜${lastScan.noTradeReason || '已評估'}（${lastScan.dataSource || '市場數據'}）`
            : `目前關注名單空白（${sessionInfo.label}・${sessionInfo.etTime}）`,
          source: lastScan?.dataSource || 'OneCorp 模擬倉',
          data: { quotes: {}, indicators: {}, lastScanReport: lastScan, session: sessionInfo },
        });
      }

      const [quoteRes, indMap] = await Promise.all([
        Promise.allSettled(syms.map((s) => fetchExtendedUsQuote(s, fhKey, sessionInfo))),
        fetchShortTermIndicatorsMap(syms).catch(() => ({})),
      ]);
      const quotes = {};
      quoteRes.forEach((r) => {
        if (r.status === 'fulfilled' && r.value && r.value.price > 0) quotes[r.value.symbol] = r.value;
      });
      const hitList = Object.values(quotes);
      if (!hitList.length) {
        return makeReceipt({
          tool: 'invest_quote_and_scan',
          domain: 'invest',
          ok: false,
          changed: false,
          source: 'Finnhub / Yahoo Finance',
          error: `暫時未能取得 ${syms.join('、')} 實時報價（API 可能限速或未設 FINNHUB_API_KEY）。`,
        });
      }
      const news = [];
      if (fhKey) {
        for (const q of hitList.slice(0, 2)) {
          const items = await fetchFinnhubCompanyNews(q.symbol, fhKey, 3).catch(() => []);
          items.slice(0, 2).forEach((n) => news.push({ symbol: q.symbol, headline: n.headline, url: n.url, dateText: n.dateText }));
        }
      }
      const summary = hitList
        .map((q) => `${q.symbol} US$${q.price.toFixed(2)} (${q.changePct >= 0 ? '+' : ''}${q.changePct}%｜${q.source})`)
        .join('；');
      return makeReceipt({
        tool: 'invest_quote_and_scan',
        domain: 'invest',
        ok: true,
        changed: false,
        after: summary.slice(0, 220),
        source: hitList.map((q) => q.source).filter((v, i, a) => a.indexOf(v) === i).join('/'),
        facts: { prices: Object.fromEntries(hitList.map((q) => [q.symbol, q.price])), session: sessionInfo.label },
        data: { quotes, indicators: indMap, news, lastScanReport: pp?.lastScanReport || null, session: sessionInfo },
      });
    },

    async invest_manage(args, ctx) {
      const action = String(args.action || '');
      if (action === 'real_trade_request') {
        return makeReceipt({
          tool: 'invest_manage',
          domain: 'invest',
          ok: true,
          changed: false,
          after: '真錢買賣屬紅線，系統永不自動落單，已停低等 Alex 親自決定。',
          source: 'OneCorp 紅線守則',
          facts: { needsApproval: true, realMoneyBlocked: true },
        });
      }
      ctx.state.watch = Array.isArray(ctx.state.watch) ? ctx.state.watch : [];
      ctx.state.holdings = Array.isArray(ctx.state.holdings) ? ctx.state.holdings : [];
      const remState = readRuntimeJson('reminders.json', { events: [], duties: [], commuteAlerts: [], sent: {} });

      if (action === 'watch_add') {
        const syms = Array.from(new Set((args.symbols || (args.symbol ? [args.symbol] : [])).map((s) => String(s || '').trim().toUpperCase()).filter((s) => /^[A-Z0-9.\-]{1,12}$/.test(s))));
        const added = [];
        for (const code of syms) {
          if (!ctx.state.watch.some((w) => String(w?.code || '').toUpperCase() === code)) {
            ctx.state.watch.unshift({ code, price: '', at: '' });
            added.push(code);
          }
        }
        if (!added.length) return makeReceipt({ tool: 'invest_manage', domain: 'invest', ok: true, changed: false, after: '有關股票已喺關注名單內，無需重複加入。' });
        const nextWatchSyms = Array.from(new Set(ctx.state.watch.map((w) => String(w.code || '').toUpperCase()).filter(Boolean))).slice(0, 20);
        writeRuntimeJson('reminders.json', { ...remState, watchSymbols: nextWatchSyms, updatedAt: new Date().toISOString() });
        ctx.statePatch.watch = ctx.state.watch;
        ctx.actions.push({ type: 'watch_add', symbols: added });
        return makeReceipt({ tool: 'invest_manage', domain: 'invest', ok: true, changed: true, before: `原本 ${ctx.state.watch.length - added.length} 隻`, after: `已加入關注名單：${added.join('、')}`, source: 'OneCorp 投資資料庫' });
      }
      if (action === 'watch_remove') {
        const remSet = new Set((args.symbols || (args.symbol ? [args.symbol] : [])).map((s) => String(s || '').trim().toUpperCase()));
        const before = ctx.state.watch.length;
        ctx.state.watch = ctx.state.watch.filter((w) => !remSet.has(String(w?.code || '').toUpperCase()));
        if (ctx.state.watch.length === before) return makeReceipt({ tool: 'invest_manage', domain: 'invest', ok: false, changed: false, error: '關注名單搵唔到指定股票，未有改動。' });
        const nextWatchSyms = ctx.state.watch.map((w) => String(w.code || '').toUpperCase()).filter(Boolean);
        writeRuntimeJson('reminders.json', { ...remState, watchSymbols: nextWatchSyms, updatedAt: new Date().toISOString() });
        ctx.statePatch.watch = ctx.state.watch;
        ctx.actions.push({ type: 'watch_remove', symbols: Array.from(remSet) });
        return makeReceipt({ tool: 'invest_manage', domain: 'invest', ok: true, changed: true, before: `原本 ${before} 隻`, after: `已移除：${Array.from(remSet).join('、')}`, source: 'OneCorp 投資資料庫' });
      }
      if (action === 'holding_add') {
        const code = String(args.symbol || '').trim().toUpperCase();
        if (!/^[A-Z0-9.\-]{1,12}$/.test(code)) return makeReceipt({ tool: 'invest_manage', domain: 'invest', ok: false, changed: false, error: '股票代號格式唔正確。' });
        const idx = ctx.state.holdings.findIndex((h) => String(h?.code || h?.symbol || '').toUpperCase() === code);
        if (idx >= 0) {
          const cur = ctx.state.holdings[idx];
          ctx.state.holdings[idx] = {
            ...cur,
            ...(Number(args.shares) > 0 ? { shares: Number(args.shares) } : {}),
            ...(Number(args.avgCost) > 0 ? { avgCost: Number(args.avgCost) } : {}),
            ...(Number(args.alertTarget) > 0 ? { alertTarget: Number(args.alertTarget) } : {}),
            ...(Number(args.alertStop) > 0 ? { alertStop: Number(args.alertStop) } : {}),
          };
        } else {
          ctx.state.holdings.unshift({
            id: `h-${Date.now()}`,
            code,
            symbol: code,
            name: code,
            currency: String(args.currency || 'USD').toUpperCase(),
            shares: Number(args.shares) || 1,
            avgCost: Number(args.avgCost) || 0,
            alertTarget: Number(args.alertTarget) || null,
            alertStop: Number(args.alertStop) || null,
          });
        }
        ctx.statePatch.holdings = ctx.state.holdings;
        ctx.actions.push({ type: 'holding_add', symbol: code, shares: args.shares, avgCost: args.avgCost });
        return makeReceipt({ tool: 'invest_manage', domain: 'invest', ok: true, changed: true, before: idx >= 0 ? `更新 ${code}` : '新增持股', after: `${code} ${args.shares || ''}股 ${args.avgCost ? `均價$${args.avgCost}` : ''}`.trim(), source: 'OneCorp 持股資料庫' });
      }
      if (action === 'holding_delete') {
        const code = String(args.symbol || '').trim().toUpperCase();
        const before = ctx.state.holdings.length;
        ctx.state.holdings = ctx.state.holdings.filter((h) => String(h?.code || h?.symbol || '').toUpperCase() !== code);
        if (ctx.state.holdings.length === before) return makeReceipt({ tool: 'invest_manage', domain: 'invest', ok: false, changed: false, error: `持股清單搵唔到 ${code}，未有改動。` });
        ctx.statePatch.holdings = ctx.state.holdings;
        ctx.actions.push({ type: 'holding_delete', symbol: code });
        return makeReceipt({ tool: 'invest_manage', domain: 'invest', ok: true, changed: true, before: code, after: `已移除持股 ${code}`, source: 'OneCorp 持股資料庫' });
      }
      if (action === 'paper_config') {
        const prev = ctx.state.paperPortfolio || { enabled: false, extendedHours: true, style: '平衡', initialCash: 0, cash: 0, positions: [], trades: [], dailyHistory: [] };
        const next = { ...prev };
        const bits = [];
        if (typeof args.enabled === 'boolean') { next.enabled = args.enabled; bits.push(args.enabled ? '開啟自動模擬' : '暫停自動模擬'); }
        if (typeof args.extendedHours === 'boolean') { next.extendedHours = args.extendedHours; bits.push(args.extendedHours ? '開啟延長時段' : '只限正盤'); }
        if (['穩健', '平衡', '進取', '短線'].includes(String(args.style || ''))) { next.style = String(args.style); bits.push(`風格改為${next.style}`); }
        if (Number(args.initialCash) >= 100 && Number(args.initialCash) !== Number(prev.initialCash || 0)) {
          const cap = round2(args.initialCash);
          next.initialCash = cap;
          next.cash = cap;
          next.positions = [];
          next.trades = [];
          next.dailyHistory = [{ date: ctx.todayIso || hkNowDate(), equity: cap }];
          bits.push(`本金重設為 US$${cap}`);
        }
        if (!bits.length && !args.runNow) return makeReceipt({ tool: 'invest_manage', domain: 'invest', ok: false, changed: false, error: '未指定要修改嘅模擬倉設定。' });
        writeRuntimeJson('reminders.json', { ...remState, paperPortfolio: next, updatedAt: new Date().toISOString() });
        ctx.state.paperPortfolio = next;
        ctx.statePatch.paperPortfolio = next;
        ctx.actions.push({ type: 'paper_config', ...(typeof args.enabled === 'boolean' ? { enabled: args.enabled } : {}), ...(typeof args.extendedHours === 'boolean' ? { extendedHours: args.extendedHours } : {}), ...(args.style ? { style: args.style } : {}), ...(Number(args.initialCash) >= 100 ? { initialCash: round2(args.initialCash) } : {}), ...(args.runNow ? { runNow: true } : {}) });
        return makeReceipt({ tool: 'invest_manage', domain: 'invest', ok: true, changed: true, before: `風格${prev.style || '平衡'}／${prev.enabled ? '開啟' : '暫停'}`, after: bits.join('、') || '已觸發即時模擬評估', source: 'OneCorp 模擬倉資料庫' });
      }
      return makeReceipt({ tool: 'invest_manage', domain: 'invest', ok: false, changed: false, error: '未知投資操作類型。' });
    },

    async health_manage(args, ctx) {
      const action = String(args.action || 'trend');
      ctx.state.healthLogs = ctx.state.healthLogs && typeof ctx.state.healthLogs === 'object' ? ctx.state.healthLogs : {};
      ctx.state.fitness = ctx.state.fitness && typeof ctx.state.fitness === 'object' ? ctx.state.fitness : {};
      const todayIso = ctx.todayIso || hkNowDate();

      if (action === 'log') {
        const dt = /^\d{4}-\d{2}-\d{2}$/.test(String(args.date || '')) ? String(args.date) : todayIso;
        const prev = ctx.state.healthLogs[dt] || {};
        const nextEntry = {
          date: dt,
          ...prev,
          ...(Number(args.steps) > 0 ? { steps: Math.round(Number(args.steps)) } : {}),
          ...(Number(args.weightKg) > 0 && Number(args.weightKg) < 300 ? { weightKg: Math.round(Number(args.weightKg) * 10) / 10 } : {}),
          ...(Number(args.sleepHours) > 0 && Number(args.sleepHours) <= 24 ? { sleepHours: Math.round(Number(args.sleepHours) * 10) / 10 } : {}),
          ...(Number(args.workoutMinutes) > 0 && Number(args.workoutMinutes) <= 600 ? { workoutMinutes: Math.round(Number(args.workoutMinutes)) } : {}),
          ...(args.workoutType ? { workoutType: String(args.workoutType).trim().slice(0, 40) } : {}),
          syncedAt: hkNowTime(),
        };
        const markDone = Boolean(args.done || (Number(args.workoutMinutes) > 0));
        const hasVal = markDone || nextEntry.steps || nextEntry.weightKg || nextEntry.sleepHours || nextEntry.workoutMinutes || nextEntry.workoutType;
        if (!hasVal) return makeReceipt({ tool: 'health_manage', domain: 'health', ok: false, changed: false, error: '未收到任何有效健康數值，未有寫入。' });
        ctx.state.healthLogs[dt] = nextEntry;
        ctx.statePatch.healthLogs = ctx.state.healthLogs;
        if (markDone) {
          ctx.state.fitness[dt] = true;
          ctx.statePatch.fitness = ctx.state.fitness;
        }
        return makeReceipt({
          tool: 'health_manage',
          domain: 'health',
          ok: true,
          changed: true,
          before: `${dt} 舊記錄：${prev.steps ? `${prev.steps}步` : '無'}`,
          after: `${dt}${markDone ? ' 已打卡' : ''}${nextEntry.steps ? `・${nextEntry.steps}步` : ''}${nextEntry.sleepHours ? `・睡眠${nextEntry.sleepHours}h` : ''}${nextEntry.weightKg ? `・${nextEntry.weightKg}kg` : ''}${nextEntry.workoutMinutes ? `・運動${nextEntry.workoutMinutes}分` : ''}`,
          source: 'OneCorp 健康資料庫',
          data: nextEntry,
        });
      }

      // trend (last 14 days)
      const rows = [];
      let workouts = 0;
      let stepsSum = 0, stepsCnt = 0;
      let sleepSum = 0, sleepCnt = 0;
      for (let i = 0; i < 14; i++) {
        const dIso = new Date(Date.parse(`${todayIso}T00:00:00Z`) - i * 86400000).toISOString().slice(0, 10);
        const h = ctx.state.healthLogs[dIso];
        const done = Boolean(ctx.state.fitness[dIso]);
        if (done) workouts++;
        if (h) {
          if (Number(h.steps) > 0) { stepsSum += Number(h.steps); stepsCnt++; }
          if (Number(h.sleepHours) > 0) { sleepSum += Number(h.sleepHours); sleepCnt++; }
          rows.push({ date: dIso, ...h, done });
        } else if (done) {
          rows.push({ date: dIso, done: true });
        }
      }
      if (!rows.length) {
        return makeReceipt({
          tool: 'health_manage',
          domain: 'health',
          ok: true,
          changed: false,
          after: '近 14 日暫時未收到任何健康或運動數據，唔作猜測。',
          source: 'OneCorp 健康資料庫',
          facts: { hasData: false },
          data: { rows: [] },
        });
      }
      const avgSteps = stepsCnt ? Math.round(stepsSum / stepsCnt) : null;
      const avgSleep = sleepCnt ? Math.round((sleepSum / sleepCnt) * 10) / 10 : null;
      return makeReceipt({
        tool: 'health_manage',
        domain: 'health',
        ok: true,
        changed: false,
        after: `近 14 日：運動打卡 ${workouts} 次${avgSteps !== null ? `｜日均 ${avgSteps} 步` : ''}${avgSleep !== null ? `｜平均睡眠 ${avgSleep} 小時` : ''}`,
        source: 'OneCorp 健康資料庫',
        facts: { hasData: true, workouts, avgSteps, avgSleep },
        data: { rows: rows.slice(0, 14), workouts, avgSteps, avgSleep },
      });
    },

    async bazi_manage(args, ctx) {
      const todayIso = ctx.todayIso || hkNowDate();
      const hkHour = new Date(Date.now() + 8 * 3600 * 1000).getUTCHours();
      ctx.state.baziProfile = ctx.state.baziProfile && typeof ctx.state.baziProfile === 'object' ? { ...ctx.state.baziProfile } : {};
      let changed = false;
      if (args.action === 'update_profile') {
        const before = ctx.state.baziProfile.birthDate || '未設定';
        if (/^\d{4}-\d{2}-\d{2}$/.test(String(args.birthDate || ''))) ctx.state.baziProfile.birthDate = String(args.birthDate);
        if (Number.isInteger(Number(args.birthHour)) && Number(args.birthHour) >= 0 && Number(args.birthHour) <= 23) ctx.state.baziProfile.birthHour = String(args.birthHour);
        if (args.gender === '男' || args.gender === '女') ctx.state.baziProfile.gender = args.gender;
        changed = Boolean(ctx.state.baziProfile.birthDate !== before || args.birthHour !== undefined || args.gender);
        if (changed) ctx.statePatch.baziProfile = ctx.state.baziProfile;
      }
      const bd = args.birthDate || ctx.state.baziProfile.birthDate || '';
      const bh = Number.isInteger(Number(args.birthHour)) ? Number(args.birthHour) : (ctx.state.baziProfile.birthHour !== '' && ctx.state.baziProfile.birthHour !== undefined ? Number(ctx.state.baziProfile.birthHour) : 12);
      const natal = /^\d{4}-\d{2}-\d{2}$/.test(bd) ? computeBaZiChart(bd, bh) : null;
      const todayChart = computeBaZiChart(todayIso, hkHour);
      if (!todayChart) return makeReceipt({ tool: 'bazi_manage', domain: 'bazi', ok: false, changed: false, error: '排盤計算失敗。' });
      const txt =
        (natal ? `本命（${bd} ${String(bh).padStart(2, '0')}時）：${natal.yearPillar} ${natal.monthPillar} ${natal.dayPillar} ${natal.hourPillar}（日主${natal.dayPillar[0]}・生肖${natal.zodiac}）；` : '未有出生日期（只計今日流日）；') +
        `今日 ${todayIso} 流日：${todayChart.yearPillar}年 ${todayChart.monthPillar}月 ${todayChart.dayPillar}日 ${todayChart.hourPillar}時（金${todayChart.elements.金}木${todayChart.elements.木}水${todayChart.elements.水}火${todayChart.elements.火}土${todayChart.elements.土}）`;
      return makeReceipt({
        tool: 'bazi_manage',
        domain: 'bazi',
        ok: true,
        changed,
        before: changed ? '更新前八字檔案' : '',
        after: txt,
        source: '萬年曆干支算法（娛樂參考）',
        facts: { disclaimerRequired: true, dayPillar: todayChart.dayPillar },
        data: { natal, today: todayChart },
      });
    },

    async drama_manage(args, ctx) {
      ctx.state.episodes = Array.isArray(ctx.state.episodes) ? ctx.state.episodes.slice() : [];
      const action = String(args.action || 'list');
      if (action === 'list') {
        return makeReceipt({
          tool: 'drama_manage',
          domain: 'drama',
          ok: true,
          changed: false,
          after: ctx.state.episodes.length ? ctx.state.episodes.slice(0, 6).map((e) => e.title).join('、') : '劇本庫暫時空白',
          source: 'OneCorp 劇本庫',
          data: ctx.state.episodes.slice(0, 10),
        });
      }
      if (action === 'create') {
        const title = String(args.title || '').trim().slice(0, 80);
        if (!title) return makeReceipt({ tool: 'drama_manage', domain: 'drama', ok: false, changed: false, error: '劇本未有標題，未有寫入。' });
        const ep = {
          id: Date.now(),
          title,
          logline: String(args.logline || '').trim().slice(0, 260),
          style: String(args.style || '電影感').trim().slice(0, 40),
          totalDuration: '60s',
          scenes: String(args.scenes || '').trim().slice(0, 1000),
        };
        ctx.state.episodes.unshift(ep);
        ctx.state.episodes = ctx.state.episodes.slice(0, 40);
        ctx.statePatch.episodes = ctx.state.episodes;
        return makeReceipt({ tool: 'drama_manage', domain: 'drama', ok: true, changed: true, before: `原有 ${ctx.state.episodes.length - 1} 份劇本`, after: `已儲存純文字劇本「${ep.title}」（唔生成影片）`, source: 'OneCorp 劇本庫', data: ep });
      }
      const tid = String(args.targetId || '').trim();
      const idx = ctx.state.episodes.findIndex((e) => e && (String(e.id) === tid || (args.title && String(e.title || '').includes(args.title))));
      if (idx < 0) return makeReceipt({ tool: 'drama_manage', domain: 'drama', ok: false, changed: false, error: '劇本庫搵唔到目標劇本，未有改動。' });
      if (action === 'delete') {
        const [removed] = ctx.state.episodes.splice(idx, 1);
        ctx.statePatch.episodes = ctx.state.episodes;
        return makeReceipt({ tool: 'drama_manage', domain: 'drama', ok: true, changed: true, before: removed.title, after: `已刪除劇本「${removed.title}」`, source: 'OneCorp 劇本庫' });
      }
      const cur = ctx.state.episodes[idx];
      ctx.state.episodes[idx] = { ...cur, ...(args.title ? { title: String(args.title).slice(0, 80) } : {}), ...(args.logline ? { logline: String(args.logline).slice(0, 260) } : {}), ...(args.scenes ? { scenes: String(args.scenes).slice(0, 1000) } : {}) };
      ctx.statePatch.episodes = ctx.state.episodes;
      return makeReceipt({ tool: 'drama_manage', domain: 'drama', ok: true, changed: true, before: cur.title, after: `已更新劇本「${ctx.state.episodes[idx].title}」`, source: 'OneCorp 劇本庫', data: ctx.state.episodes[idx] });
    },

    async memory_and_prefs_manage(args, ctx) {
      const action = String(args.action || 'read');
      ctx.state.memory = ctx.state.memory && typeof ctx.state.memory === 'object' ? { ...ctx.state.memory } : { avoid: '', budget: '', style: '' };
      ctx.state.agentMemories = Array.isArray(ctx.state.agentMemories) ? ctx.state.agentMemories.slice() : [];
      ctx.state.pushPrefs = ctx.state.pushPrefs && typeof ctx.state.pushPrefs === 'object' ? { ...ctx.state.pushPrefs } : {};

      if (action === 'read') {
        const bits = [];
        if (ctx.state.memory.budget) bits.push(`預算：${ctx.state.memory.budget}`);
        if (ctx.state.memory.avoid) bits.push(`忌口：${ctx.state.memory.avoid}`);
        if (ctx.state.memory.style) bits.push(`風格：${ctx.state.memory.style}`);
        if (ctx.state.agentMemories.length) bits.push(`長期記憶 ${ctx.state.agentMemories.length} 條`);
        return makeReceipt({ tool: 'memory_and_prefs_manage', domain: 'memory', ok: true, changed: false, after: bits.join('｜') || '暫無設定', source: 'OneCorp 記憶庫', data: { memory: ctx.state.memory, agentMemories: ctx.state.agentMemories.slice(0, 20) } });
      }

      if (action === 'remember' || action === 'update_learning' || action === 'update_career') {
        const txt = String(args.text || '').trim().slice(0, 160);
        if (!txt) return makeReceipt({ tool: 'memory_and_prefs_manage', domain: 'memory', ok: false, changed: false, error: '記憶內容空白，未有寫入。' });
        if (SECRET_MEMORY_RE.test(txt)) {
          return makeReceipt({ tool: 'memory_and_prefs_manage', domain: 'memory', ok: false, changed: false, error: '基於保安原則，唔會將密碼、API key 或銀行／證券資料寫入記憶。' });
        }
        if (action === 'remember' && !shouldLearnMemory(txt)) {
          return makeReceipt({ tool: 'memory_and_prefs_manage', domain: 'memory', ok: false, changed: false, error: '未核實嘅交通或事實聲稱唔會寫入長期記憶。' });
        }
        const cat = action === 'update_learning' ? '學習' : action === 'update_career' ? '職涯' : String(args.category || '習慣').slice(0, 12);
        const dup = ctx.state.agentMemories.some((m) => m && m.text === txt);
        if (dup) return makeReceipt({ tool: 'memory_and_prefs_manage', domain: 'memory', ok: true, changed: false, after: '呢條記憶已經存在。', source: 'OneCorp 記憶庫' });
        ctx.state.agentMemories.unshift({ category: cat, text: txt, at: Date.now() });
        ctx.state.agentMemories = ctx.state.agentMemories.slice(0, 50);
        ctx.statePatch.agentMemories = ctx.state.agentMemories;
        return makeReceipt({ tool: 'memory_and_prefs_manage', domain: 'memory', ok: true, changed: true, before: `原本 ${ctx.state.agentMemories.length - 1} 條`, after: `已記住 [${cat}] ${txt}`, source: 'OneCorp 記憶庫' });
      }

      if (action === 'forget') {
        const kw = String(args.keyword || args.text || '').trim().toLowerCase();
        if (!kw) return makeReceipt({ tool: 'memory_and_prefs_manage', domain: 'memory', ok: false, changed: false, error: '未指定要忘記嘅關鍵字。' });
        const before = ctx.state.agentMemories.length;
        ctx.state.agentMemories = ctx.state.agentMemories.filter((m) => !String(m?.text || '').toLowerCase().includes(kw));
        if (ctx.state.agentMemories.length === before) return makeReceipt({ tool: 'memory_and_prefs_manage', domain: 'memory', ok: false, changed: false, error: `搵唔到包含「${kw}」嘅記憶，未有刪除。` });
        ctx.statePatch.agentMemories = ctx.state.agentMemories;
        return makeReceipt({ tool: 'memory_and_prefs_manage', domain: 'memory', ok: true, changed: true, before: `原本 ${before} 條`, after: `已移除 ${before - ctx.state.agentMemories.length} 條記憶`, source: 'OneCorp 記憶庫' });
      }

      // update_prefs
      const bits = [];
      if (args.budget && !SECRET_MEMORY_RE.test(args.budget)) { ctx.state.memory.budget = String(args.budget).trim().slice(0, 80); bits.push(`預算=${ctx.state.memory.budget}`); }
      if (args.avoid && !SECRET_MEMORY_RE.test(args.avoid)) { ctx.state.memory.avoid = String(args.avoid).trim().slice(0, 120); bits.push(`忌口=${ctx.state.memory.avoid}`); }
      if (args.style && !SECRET_MEMORY_RE.test(args.style)) { ctx.state.memory.style = String(args.style).trim().slice(0, 120); bits.push(`風格=${ctx.state.memory.style}`); }
      if (bits.length) ctx.statePatch.memory = ctx.state.memory;

      if (typeof args.briefingEnabled === 'boolean' || (args.briefingTime && parseHM(args.briefingTime))) {
        const curMb = ctx.state.pushPrefs.morningBriefing || { enabled: true, time: '08:00' };
        const nextMb = {
          enabled: typeof args.briefingEnabled === 'boolean' ? args.briefingEnabled : curMb.enabled !== false,
          time: args.briefingTime && parseHM(args.briefingTime) ? parseHM(args.briefingTime).str : curMb.time,
        };
        ctx.state.pushPrefs.morningBriefing = nextMb;
        ctx.statePatch.pushPrefs = ctx.state.pushPrefs;
        const remState = readRuntimeJson('reminders.json', { events: [], duties: [], commuteAlerts: [], sent: {} });
        writeRuntimeJson('reminders.json', { ...remState, morningBriefing: nextMb, updatedAt: new Date().toISOString() });
        bits.push(`晨報=${nextMb.enabled ? nextMb.time : '暫停'}`);
      }
      const hasRaInput = args.realAssetsBankCash !== undefined || args.realAssetsEWallet !== undefined || args.realAssetsSavingsOther !== undefined;
      if (hasRaInput) {
        const curRa = ctx.state.pushPrefs.realAssets && typeof ctx.state.pushPrefs.realAssets === 'object' ? ctx.state.pushPrefs.realAssets : {};
        const normAsset = (v, fallback) => {
          if (v === undefined || v === null || v === '') return Math.max(0, round2(fallback));
          const n = Number(v);
          return Number.isFinite(n) && n >= 0 ? round2(n) : NaN;
        };
        const bankCash = normAsset(args.realAssetsBankCash, curRa.bankCash);
        const eWallet = normAsset(args.realAssetsEWallet, curRa.eWallet);
        const savingsOther = normAsset(args.realAssetsSavingsOther, curRa.savingsOther);
        if (Number.isFinite(bankCash) && Number.isFinite(eWallet) && Number.isFinite(savingsOther)) {
          const baseTotal = round2(bankCash + eWallet + savingsOther);
          const nowTs = Date.now();
          ctx.state.pushPrefs.realAssets = {
            bankCash,
            eWallet,
            savingsOther,
            baseTotal,
            asOfTs: nowTs,
            updatedAt: new Date(nowTs).toLocaleString('zh-HK', { timeZone: 'Asia/Hong_Kong', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }),
          };
          ctx.statePatch.pushPrefs = ctx.state.pushPrefs;
          bits.push(`真實資產基準 HK$${baseTotal.toFixed(2)}（銀行 HK$${bankCash.toFixed(0)}・電子錢包 HK$${eWallet.toFixed(0)}${savingsOther > 0 ? `・其他 HK$${savingsOther.toFixed(0)}` : ''}）`);
        }
      }
      if (!bits.length) return makeReceipt({ tool: 'memory_and_prefs_manage', domain: 'memory', ok: false, changed: false, error: '未有可更新嘅安全設定欄位。' });
      return makeReceipt({ tool: 'memory_and_prefs_manage', domain: 'memory', ok: true, changed: true, before: '舊偏好設定', after: bits.join('、'), source: 'OneCorp 設定資料庫' });
    },

    async push_notify(args, ctx) {
      const title = String(args.title || 'OneCorp 提醒').slice(0, 72);
      const body = String(args.body || '').slice(0, 200);
      const delayMins = Math.max(0, Math.round(Number(args.delayMinutes) || 0));
      const url = String(args.url || '/?view=office');
      if (delayMins > 0) {
        const sched = scheduleOneShotPush({ title, body, url, delayMinutes: delayMins });
        ctx.actions.push({ type: 'push_scheduled', title, body, delayMinutes: sched.mins, hkDueStr: sched.hkDueStr });
        return makeReceipt({ tool: 'push_notify', domain: 'push', ok: true, changed: true, after: `已預約 ${sched.mins} 分鐘後（約 ${sched.hkDueStr}）推送`, source: 'Web Push 排程器' });
      }
      const res = await dispatchWebPush({ title, body, url }).catch((e) => ({ sent: 0, total: 0, lastError: e?.message || '推送失敗' }));
      if (res.sent > 0) {
        ctx.actions.push({ type: 'push_sent', title, body, sent: res.sent });
        return makeReceipt({ tool: 'push_notify', domain: 'push', ok: true, changed: true, after: `已真實送達 ${res.sent} 部裝置`, source: 'Web Push' });
      }
      ctx.actions.push({ type: 'push_setup_needed', title, body, delayMinutes: 0, url });
      return makeReceipt({ tool: 'push_notify', domain: 'push', ok: false, changed: false, source: 'Web Push', error: res.lastError || '目前未配對手機通知訂閱（0 部裝置），已準備一鍵開啟通知按鈕。' });
    },

    async generate_simple_diagram(args, ctx) {
      const topic = String(args.topic || ctx.userPrompt || '重點示意圖').trim().slice(0, 80);
      const focus = String(args.focus || '').trim().slice(0, 400);
      const contextHint = [focus, String(ctx.contextText || '').slice(0, 600)].filter(Boolean).join('\n');
      const res = await generateSimpleDiagram({
        topic,
        colleagueId: ctx.colleagueId || 'claire',
        contextHint,
      });
      if (!res || !res.ok || !res.svg) {
        return makeReceipt({
          tool: 'generate_simple_diagram',
          domain: 'diagram',
          ok: false,
          changed: false,
          source: '示意圖引擎',
          error: '暫時未能產生有效示意圖，請換個更具體嘅主題再試。',
        });
      }
      return makeReceipt({
        tool: 'generate_simple_diagram',
        domain: 'diagram',
        ok: true,
        changed: true,
        after: `已繪製「${res.title}」示意圖`,
        source: res.source || '內置示意圖引擎',
        facts: { title: res.title, fallback: Boolean(res.fallback) },
        data: {
          title: res.title,
          svg: res.svg,
          caption: res.caption || '',
          source: res.source || '內置示意圖引擎',
        },
      });
    },
  };

  async function execute(name, args, ctx) {
    const fn = handlers[name];
    if (!fn) {
      return makeReceipt({ tool: String(name || 'unknown'), domain: 'system', ok: false, changed: false, error: `未知工具：${name}` });
    }
    try {
      const receipt = await fn(args && typeof args === 'object' ? args : {}, ctx);
      if (ctx && Array.isArray(ctx.receipts)) ctx.receipts.push(receipt);
      return receipt;
    } catch (err) {
      const failRec = makeReceipt({
        tool: name,
        domain: name.split('_')[0] || 'system',
        ok: false,
        changed: false,
        error: `工具執行失敗：${err?.message || '未知錯誤'}`,
      });
      if (ctx && Array.isArray(ctx.receipts)) ctx.receipts.push(failRec);
      return failRec;
    }
  }

  return {
    execute,
    declarations: TOOL_DECLARATIONS,
    getToolsForColleague,
    hasTool: (name) => Boolean(handlers[name]),
  };
}

module.exports = {
  SECRET_MEMORY_RE,
  KMB_MONTHLY_PASS_RE,
  TOOL_DECLARATIONS,
  COLLEAGUE_TOOL_MAP,
  getToolsForColleague,
  createToolRegistry,
};
