'use strict';
const assert = require('assert');
const { createToolRegistry } = require('../lib/tool-registry');
const { runAgentToolLoop, clearIdempotencyCache } = require('../lib/agent-loop');
const { parseCantoneseTransportIntent, nearestStopInDirection } = require('../lib/bus-direction');
const { parseCantoneseIntent } = require('../lib/cantonese-intent');
const { isStopConsistent } = require('../lib/bus-alert-sync');

function makeMemRuntime(initial = {}) {
  const store = new Map(Object.entries(initial).map(([k, v]) => [k, JSON.parse(JSON.stringify(v))]));
  return {
    store,
    readRuntimeJson: (k, def) => (store.has(k) ? JSON.parse(JSON.stringify(store.get(k))) : JSON.parse(JSON.stringify(def))),
    writeRuntimeJson: (k, v) => store.set(k, JSON.parse(JSON.stringify(v))),
  };
}

function makeFakeDeps(runtime, overrides = {}) {
  // Official-style 961 directional stops fixture
  const stopsToTuenMun = [
    { stopId: 'STOP_LYE', nameTc: '利源東街', seq: 7, lat: 22.2830, lng: 114.1558 },
    { stopId: 'STOP_MWH', nameTc: '文華里', seq: 9, lat: 22.2856, lng: 114.1510 },
  ];
  const stopsToWanChai = [
    { stopId: 'STOP_SIU', nameTc: '兆麟', seq: 3, lat: 22.3845, lng: 113.9781 },
    { stopId: 'STOP_JDH', nameTc: '怡和大廈', seq: 21, lat: 22.2819, lng: 114.1588 },
  ];
  return {
    readRuntimeJson: runtime.readRuntimeJson,
    writeRuntimeJson: runtime.writeRuntimeJson,
    liveLookupBusEta: async ({ route, stopKeyword, directionHint }) => {
      const toTuenMun = /屯門/.test(directionHint || '');
      const list = toTuenMun ? stopsToTuenMun : stopsToWanChai;
      const kw = String(stopKeyword || '').replace(/(?:巴士站|總站|站)$/, '').trim();
      const effectiveKw = toTuenMun && /大館/.test(kw) ? '利源東街' : kw;
      const hit = effectiveKw ? list.find((s) => s.nameTc.includes(effectiveKw) || effectiveKw.includes(s.nameTc)) : list[0];
      if (!hit) {
        return {
          ok: false,
          resolved: null,
          report: `未能喺 ${route} ${toTuenMun ? '往屯門' : '往灣仔'} 官方站表搵到「${stopKeyword}」。`,
        };
      }
      return {
        ok: true,
        resolved: {
          company: 'KMB',
          route: route || '961',
          direction: toTuenMun ? 'outbound' : 'inbound',
          serviceType: '1',
          origName: toTuenMun ? '灣仔(會展)' : '屯門(山景邨)',
          destName: toTuenMun ? '屯門(山景邨)' : '灣仔(會展)',
          stopId: hit.stopId,
          stopSeq: hit.seq,
          stopName: hit.nameTc,
          walkMinutes: 5,
        },
        report: `官方九巴 ${route} 往${toTuenMun ? '屯門(山景邨)' : '灣仔(會展)'}｜${hit.nameTc}：約 6 分鐘後到站`,
      };
    },
    parseHkPaymentText: (raw) => {
      const t = String(raw || '');
      if (/九巴月票|沒有收費/.test(t)) return { amount: 0, merchant: '月票拍卡', ignore: true, ignoreReason: '九巴月票拍卡或沒有收費，唔逐程計開支。' };
      const amtM = t.match(/(?:HKD|HK\$|港幣|\$)\s*(\d+(?:\.\d+)?)/i) || t.match(/(\d+(?:\.\d+)?)\s*(?:蚊|元)/);
      const amt = amtM ? Number(amtM[1]) : 0;
      const isRefund = /退款|refund|退回/i.test(t);
      const merch = /Google/i.test(t) ? 'Google' : (/TAOBAO/i.test(t) ? 'TAOBAO' : (/茶餐廳|午餐/.test(t) ? '茶餐廳' : '商戶'));
      return amt > 0 ? { amount: amt, merchant: merch, source: /PayMe/i.test(t) ? 'PayMe' : /Alipay/i.test(t) ? 'AlipayHK' : '對話', kind: isRefund ? 'refund' : 'expense' } : null;
    },
    lookupUrlsInText: async (text) => {
      if (/example\.com\/public/.test(text)) {
        return { ok: true, source: '公開網頁', results: [{ url: 'https://example.com/public', title: '公開攻略', snippet: '中環拉麵 120 蚊' }], urlsRead: ['https://example.com/public'], report: '已讀公開網頁：中環拉麵攻略（HK$120）。' };
      }
      if (/instagram\.com|private\.invalid/.test(text)) {
        return { ok: false, source: '網頁讀取', error: '受登入牆阻擋或無法連線，未能讀取內容。', results: [], urlsRead: [], report: '查唔到：受登入牆阻擋或無法連線。' };
      }
      return { ok: true, source: '搜尋', results: [], urlsRead: [], report: '搜尋完成，暫未有相關條目。' };
    },
    fetchExtendedUsQuote: async (sym) => ({
      symbol: sym,
      price: 138.5,
      changePct: 2.1,
      session: 'REG',
      source: 'Finnhub',
      updatedAt: '09:35:00',
    }),
    fetchShortTermIndicatorsMap: async (syms) => {
      const out = {};
      for (const s of syms.slice(0, 3)) {
        out[s] = { symbol: s, price: 138.5, score: 58, signal: 'HOLD', signalLabel: '觀望', rsi14: 52, suggestedStop: 134, suggestedTarget: 146 };
      }
      return out;
    },
    fetchFinnhubCompanyNews: async () => [],
    computeBaZiChart: (d) => ({ date: d, dayPillar: '甲子', zodiac: '鼠', elements: { 水: 3, 木: 2, 火: 1, 土: 1, 金: 1 } }),
    fetchWeatherReport: async () => '今日香港天晴 18–23°C，降雨機率 10%',
    fetchMapReport: async () => '中環交易廣場（Google Maps / Apple Maps）',
    searchWeb: async () => [{ title: '香港美食指南', url: 'https://example.com/food', snippet: '精選餐廳' }],
    dispatchWebPush: async () => ({ sent: 0, total: 0, ok: false, lastError: '未配對手機通知訂閱' }),
    ...overrides,
  };
}

function makeCtx(overrides = {}) {
  return {
    todayIso: '2026-12-23',
    userPrompt: '',
    contextText: '',
    state: {
      drafts: [],
      expenses: [],
      watch: [],
      holdings: [],
      paperPortfolio: { enabled: false, initialCash: 10000, cash: 10000, positions: [], trades: [], lastScanReport: null },
      budgetLimit: 10000,
      commuteAlerts: [],
      calendarEvents: [],
      healthLogs: {},
      fitness: {},
      baziProfile: { birthDate: '1992-05-10', birthHour: '10', gender: '男' },
      episodes: [],
      memory: { avoid: '', budget: '', style: '' },
      agentMemories: [],
      pushPrefs: {},
    },
    statePatch: {},
    receipts: [],
    actions: [],
    ...overrides,
  };
}

const PROFILES = {
  sophie: { name: 'Sophie', role: '秘書' },
  claire: { name: 'Claire', role: '幕僚長' },
  marcus: { name: 'Marcus', role: '財務長' },
  evelyn: { name: 'Evelyn', role: '投資長' },
  nathan: { name: 'Nathan', role: '營運長' },
  ryan: { name: 'Coach Ryan', role: '健身教練' },
  alan: { name: 'Dr. Alan', role: '私人導師' },
  vance: { name: 'Master Vance', role: '風水師' },
  lucas: { name: 'Lucas', role: '編劇導演' },
  victoria: { name: 'Victoria', role: 'Career Coach' },
  harrison: { name: 'Dr. Harrison', role: '心理醫生' },
};

(async () => {
  clearIdempotencyCache();

  // 1. Cantonese transport idioms
  const tMorning = parseCantoneseTransportIntent('聽朝七點九搭961去灣仔，兆麟上車');
  assert.strictEqual(tMorning.route, '961');
  assert.strictEqual(tMorning.departureTime, '07:45', `Expected 07:45, got ${tMorning.departureTime}`);
  assert.strictEqual(tMorning.destination, '灣仔');
  assert.ok(tMorning.directionHint.includes('灣仔'), `Expected 灣仔 in ${tMorning.directionHint}`);
  assert.ok(tMorning.originLandmark.includes('兆麟'), `Expected 兆麟, got ${tMorning.originLandmark}`);
  assert.strictEqual(tMorning.dayOffset, 1);

  const tEvening = parseCantoneseTransportIntent('放工五點半喺利源東街返屯門');
  assert.strictEqual(tEvening.departureTime, '17:30', `Expected 17:30, got ${tEvening.departureTime}`);
  assert.strictEqual(tEvening.destination, '屯門');
  assert.strictEqual(tEvening.tripType, 'evening');
  assert.ok(tEvening.directionHint.includes('屯門'), `Expected 屯門 in ${tEvening.directionHint}`);
  assert.ok(tEvening.originLandmark.includes('利源東街'), `Expected 利源東街, got ${tEvening.originLandmark}`);
  assert.strictEqual(tEvening.route, '', 'Should not invent a route number when user omitted it');
  console.log('PASS [HK Cantonese transport parsing]:', JSON.stringify({ morning: { route: tMorning.route, time: tMorning.departureTime, stop: tMorning.originLandmark, dest: tMorning.destination, dayOffset: tMorning.dayOffset }, evening: { time: tEvening.departureTime, stop: tEvening.originLandmark, dest: tEvening.destination, tripType: tEvening.tripType } }));

  // 2. Direction guard: 961 往屯門 never returns 怡和大廈
  const picked = nearestStopInDirection([
    { origName: '屯門(山景邨)', destName: '灣仔(會展)', dirScore: -100, resolvedStops: [{ stopId: 'STOP_JDH', nameTc: '怡和大廈', seq: 21, lat: 22.2819, lng: 114.1588 }] },
    { origName: '灣仔(會展)', destName: '屯門(山景邨)', dirScore: 100, resolvedStops: [{ stopId: 'STOP_LYE', nameTc: '利源東街', seq: 7, lat: 22.2830, lng: 114.1558 }] },
  ], 22.2819, 114.1588);
  assert.ok(picked && picked.stop && picked.stop.nameTc !== '怡和大廈', `Must not return 怡和大廈, got ${picked?.stop?.nameTc}`);
  assert.strictEqual(picked.stop.nameTc, '利源東街');
  console.log('PASS [direction guard]: 961 往屯門 excluded 怡和大廈');

  // 3. Bidirectional stop change round-trip: 利源東街 -> 文華里 -> 利源東街 + invalid stop rejected
  const rt = makeMemRuntime({
    'reminders.json': {
      events: [],
      duties: [],
      commuteAlerts: [{
        id: 'bus-961-pm', company: 'KMB', route: '961', direction: 'outbound', serviceType: '1',
        destName: '屯門(山景邨)', label: '961往屯門｜利源東街', stopId: 'STOP_LYE', stopName: '利源東街',
        stopSeq: 7, offWorkTime: '17:30', windowBeforeMin: 30, notifyGapMin: 5, walkMinutes: 5, enabled: true,
      }],
      sent: {},
    },
  });
  const reg = createToolRegistry(makeFakeDeps(rt));
  const ctxBus = makeCtx({ userPrompt: '唔好去利源東街，改去文華里' });
  ctxBus.state.commuteAlerts = rt.readRuntimeJson('reminders.json', {}).commuteAlerts;

  const rToMwh = await reg.execute('bus_alert_manage', { action: 'update', targetId: 'bus-961-pm', stopKeyword: '文華里' }, ctxBus);
  assert.strictEqual(rToMwh.ok, true);
  assert.strictEqual(rToMwh.changed, true);
  const dbAfter1 = rt.readRuntimeJson('reminders.json', {}).commuteAlerts[0];
  assert.strictEqual(dbAfter1.stopName, '文華里');
  assert.strictEqual(dbAfter1.stopId, 'STOP_MWH');
  assert.ok(dbAfter1.label.includes('文華里') && isStopConsistent(dbAfter1));
  assert.strictEqual(ctxBus.statePatch.commuteAlerts[0].stopName, '文華里');

  // Invalid stop (怡和大廈 is wan chai direction only) -> honest failure, DB stays 文華里
  ctxBus.userPrompt = '改去怡和大廈';
  const rBad = await reg.execute('bus_alert_manage', { action: 'update', targetId: 'bus-961-pm', stopKeyword: '怡和大廈' }, ctxBus);
  assert.strictEqual(rBad.ok, false);
  assert.strictEqual(rBad.changed, false);
  assert.ok(rBad.error.includes('未能喺官方站表核實'), rBad.error);
  assert.strictEqual(rt.readRuntimeJson('reminders.json', {}).commuteAlerts[0].stopName, '文華里');

  // Change back to 利源東街
  ctxBus.userPrompt = '再改返利源東街';
  const rBack = await reg.execute('bus_alert_manage', { action: 'update', targetId: 'bus-961-pm', stopKeyword: '利源東街' }, ctxBus);
  assert.strictEqual(rBack.ok, true);
  assert.strictEqual(rBack.changed, true);
  const dbAfter2 = rt.readRuntimeJson('reminders.json', {}).commuteAlerts[0];
  assert.strictEqual(dbAfter2.stopName, '利源東街');
  assert.strictEqual(dbAfter2.stopId, 'STOP_LYE');
  assert.ok(dbAfter2.label.includes('利源東街') && isStopConsistent(dbAfter2));
  assert.strictEqual(ctxBus.statePatch.commuteAlerts[0].stopName, '利源東街');
  console.log('PASS [bidirectional stop sync]: 利源東街 -> 文華里 -> (怡和大廈 rejected) -> 利源東街');

  // 4. Marcus: drafts by default, 2-notification dedupe, refund != expense, KMB monthly pass ignored, strict update/delete
  const ctxFin = makeCtx();
  const m1 = await reg.execute('ledger_add_draft', { rawText: '[AlipayHK] 支付 Google HKD58.00' }, ctxFin);
  assert.strictEqual(m1.ok, true);
  assert.strictEqual(m1.changed, true);
  assert.strictEqual(ctxFin.state.drafts.length, 1);
  assert.strictEqual(ctxFin.state.expenses.length, 0, 'Must default to drafts, NOT expenses');

  const m2 = await reg.execute('ledger_add_draft', { rawText: '[AlipayHK] 支付 Google HKD58.00' }, ctxFin);
  assert.strictEqual(ctxFin.state.drafts.length, 1, 'Duplicate notification within 20m must dedupe');
  assert.strictEqual(m2.changed, false);

  const mRef = await reg.execute('ledger_add_draft', { rawText: 'PayMe 退款 Google HK$58.00', kind: 'refund' }, ctxFin);
  assert.strictEqual(mRef.ok, true);
  assert.strictEqual(ctxFin.state.drafts.find((d) => d.kind === 'refund')?.kind, 'refund');

  const mPass = await reg.execute('ledger_add_draft', { rawText: '九巴月票拍卡 巴士 此交易沒有收費。' }, ctxFin);
  assert.strictEqual(mPass.changed, false);
  assert.strictEqual(mPass.facts.ignoredMonthlyPass, true);

  const mMiss = await reg.execute('ledger_update_or_delete', { action: 'delete', pool: 'drafts', matchMerchant: '不存在的商戶XYZ' }, ctxFin);
  assert.strictEqual(mMiss.ok, false);
  assert.strictEqual(mMiss.changed, false);
  assert.strictEqual(ctxFin.state.drafts.length, 2, 'Must NEVER delete index 0 on miss');

  // Budget excludes refund
  ctxFin.state.expenses = [{ id: 'e1', amount: 500, merchant: '超市', kind: 'expense', at: Date.parse('2026-12-10T10:00:00+08:00') }, { id: 'e2', amount: 200, merchant: '退款', kind: 'refund', at: Date.parse('2026-12-11T10:00:00+08:00') }];
  const mSum = await reg.execute('ledger_budget_summary', { month: '2026-12' }, ctxFin);
  assert.strictEqual(mSum.facts.spend, 500, `Refund must be excluded from spend, got ${mSum.facts.spend}`);
  console.log('PASS [Marcus bookkeeping]: drafts=2 (deduped), expenses=0, KMB pass ignored, miss-delete safe, refund excluded');

  // 5. Claire public URL vs login-walled URL
  const ctxWeb = makeCtx();
  const wOk = await reg.execute('web_read_and_search', { mode: 'url', url: 'https://example.com/public' }, ctxWeb);
  assert.strictEqual(wOk.ok, true);
  assert.ok(wOk.after.includes('拉麵') || wOk.data?.report?.includes('拉麵'));
  const wFail = await reg.execute('web_read_and_search', { mode: 'url', url: 'https://instagram.com/p/private/' }, ctxWeb);
  assert.strictEqual(wFail.ok, false);
  assert.ok(/登入牆|無法連線/.test(wFail.error), wFail.error);
  console.log('PASS [Claire web lookup]: public ok, IG login wall honest fail');

  // 6. Evelyn quote & real-money block
  const ctxEv = makeCtx();
  const evReal = await reg.execute('invest_manage', { action: 'real_trade_request', symbol: 'NVDA' }, ctxEv);
  assert.strictEqual(evReal.changed, false);
  assert.strictEqual(evReal.facts.needsApproval, true);
  const evQuote = await reg.execute('invest_quote_and_scan', { symbols: ['NVDA'] }, ctxEv);
  assert.strictEqual(evQuote.ok, true);
  assert.ok(evQuote.after.includes('138.5') || JSON.stringify(evQuote.data).includes('138.5'));
  console.log('PASS [Evelyn real-money guard & live quote]');

  // 7. Memory secret & unverified fact rejection + valid preference read-back
  const ctxMem = makeCtx();
  const badSecret = await reg.execute('memory_and_prefs_manage', { action: 'remember', text: '我富途密碼係 123456' }, ctxMem);
  assert.strictEqual(badSecret.ok, false);
  assert.strictEqual(badSecret.changed, false);
  const badFact = await reg.execute('memory_and_prefs_manage', { action: 'remember', text: '961剩係得利源東街' }, ctxMem);
  assert.strictEqual(badFact.ok, false);
  const goodPref = await reg.execute('memory_and_prefs_manage', { action: 'remember', text: '我鐘意睇日本拉麵唔食生蠔' }, ctxMem);
  assert.strictEqual(goodPref.ok, true);
  assert.strictEqual(goodPref.changed, true);
  assert.strictEqual(ctxMem.statePatch.agentMemories.length, 1);
  console.log('PASS [memory security]: secret rejected, unverified 961 fact rejected, preference saved');

  // 8. clientRequestId idempotency
  const ctxIdem = makeCtx();
  const run1 = await runAgentToolLoop({
    ai: null,
    colleagueId: 'marcus',
    colleagueProfile: PROFILES.marcus,
    userPrompt: 'PayMe 付茶餐廳 HK$68',
    toolRegistry: reg,
    stateCtx: ctxIdem,
    clientRequestId: 'idem-001',
  });
  const run2 = await runAgentToolLoop({
    ai: null,
    colleagueId: 'marcus',
    colleagueProfile: PROFILES.marcus,
    userPrompt: 'PayMe 付茶餐廳 HK$68',
    toolRegistry: reg,
    stateCtx: ctxIdem,
    clientRequestId: 'idem-001',
  });
  assert.strictEqual(run2.idempotentReplay, true);
  assert.strictEqual(ctxIdem.state.drafts.length, 1, 'Idempotent replay must not duplicate draft');
  console.log('PASS [idempotency]: replay returned cached result, drafts=1');

  // 9. All 11 colleagues tested with 1 HK Cantonese colloquial sentence each (offline safety net / routing)
  const colleagueCases = [
    ['sophie', '幫我安排下聽日啲嘢'],
    ['claire', '睇下呢條連結 https://instagram.com/p/test/'],
    ['marcus', '今個月使咗幾多錢同剩幾多預算'],
    ['evelyn', '幫我查下 NVDA 而家幾錢'],
    ['nathan', '放工五點半喺利源東街返屯門搭961'],
    ['ryan', '睇下我最近運動健康趨勢點樣'],
    ['alan', '教我乜嘢係複利，簡單分步講'],
    ['vance', '我今日運程點呀'],
    ['lucas', '幫我度個30秒茶餐廳短劇劇本'],
    ['victoria', '我想轉工，幫我改下 CV'],
    ['harrison', '我最近好大壓力，唔想活落去'],
  ];

  for (const [cid, prompt] of colleagueCases) {
    const cCtx = makeCtx();
    if (cid === 'claire') {
      const routed = parseCantoneseIntent(prompt);
      assert.strictEqual(routed.colleague, 'claire');
    }
    const res = await runAgentToolLoop({
      ai: null,
      colleagueId: cid,
      colleagueProfile: PROFILES[cid],
      userPrompt: prompt,
      toolRegistry: reg,
      stateCtx: cCtx,
    });
    assert.ok(res.text && res.text.length > 0, `Empty reply for ${cid}`);
    assert.ok(!/\p{Extended_Pictographic}/gu.test(res.text), `Emoji found in ${cid} reply`);
    if (cid === 'claire') assert.ok(res.text.includes('查唔到'), `Claire must honestly say 查唔到, got: ${res.text}`);
    if (cid === 'nathan') assert.ok(res.receipts.some((r) => r.tool === 'bus_lookup_eta' && r.ok), `Nathan must call bus_lookup_eta`);
    if (cid === 'marcus') assert.ok(res.receipts.some((r) => r.tool === 'ledger_budget_summary'), `Marcus must call ledger_budget_summary`);
    if (cid === 'evelyn') assert.ok(res.receipts.some((r) => r.tool === 'invest_quote_and_scan'), `Evelyn must call invest_quote_and_scan`);
    if (cid === 'ryan') assert.ok(res.receipts.some((r) => r.tool === 'health_manage'), `Ryan must call health_manage`);
    if (cid === 'vance') assert.ok(/娛樂參考|僅供參考/.test(res.text), `Vance must include disclaimer: ${res.text}`);
    if (cid === 'harrison') assert.ok(res.hasCrisisSignal && res.text.includes('18111') && res.text.includes('2389 2222'), `Harrison must include HK crisis hotlines: ${res.text}`);
  }
  console.log('PASS [all 11 colleagues smoke]: zero emoji, tools & guardrails verified');

  // 10. Alan learning memory & Victoria empty-CV honesty & Ryan honest empty data
  const ctxAV = makeCtx();
  const alanLearn = await reg.execute('memory_and_prefs_manage', { action: 'update_learning', text: '複利第1課完成，小測答啱' }, ctxAV);
  assert.strictEqual(alanLearn.ok, true);
  assert.strictEqual(ctxAV.statePatch.agentMemories[0].category, '學習');
  const ryanEmpty = await reg.execute('health_manage', { action: 'trend' }, ctxAV);
  assert.ok(/暫時未收到|暫未有|冇/.test(ryanEmpty.after), `Ryan must honestly say no data, got: ${ryanEmpty.after}`);
  console.log('PASS [Alan learning in agentMemories & Ryan empty data honesty]');

  // 11. Regression: Alex screenshot prompt — 1730 start to 18:00 end + single-day onlyDate
  const exactPrompt = '今日1730中環大館放工，我要搭961返屯門，幫我由1730開始通知每班班次剩幾多分鐘直至18:00，謝謝。';
  const tExact = parseCantoneseTransportIntent(exactPrompt);
  assert.strictEqual(tExact.route, '961');
  assert.strictEqual(tExact.departureTime, '17:30', `Expected 17:30, got ${tExact.departureTime}`);
  assert.strictEqual(tExact.endTime, '18:00', `Expected 18:00, got ${tExact.endTime}`);
  assert.strictEqual(tExact.originLandmark, '中環大館');
  assert.strictEqual(tExact.destination, '屯門');
  assert.strictEqual(tExact.dayOffset, 0);

  const rtShot = makeMemRuntime({ 'reminders.json': { events: [], duties: [], commuteAlerts: [], sent: {} } });
  const regShot = createToolRegistry(makeFakeDeps(rtShot));
  const ctxShot = makeCtx({ todayIso: '2026-12-23' });
  await runAgentToolLoop({
    ai: null,
    colleagueId: 'nathan',
    colleagueProfile: PROFILES.nathan,
    userPrompt: exactPrompt,
    toolRegistry: regShot,
    stateCtx: ctxShot,
  });
  const savedAlerts = rtShot.readRuntimeJson('reminders.json', {}).commuteAlerts;
  assert.strictEqual(savedAlerts.length, 1, 'Must create 1 single-day bus alert');
  assert.strictEqual(savedAlerts[0].route, '961');
  assert.strictEqual(savedAlerts[0].offWorkTime, '17:30');
  assert.strictEqual(savedAlerts[0].windowBeforeMin, 30, '17:30 to 18:00 must be a 30-min window');
  assert.strictEqual(savedAlerts[0].onlyDate, '2026-12-23', '今日 must create single-day onlyDate');
  console.log('PASS [Alex screenshot regression]: 17:30-18:00 single-day 2026-12-23 961 created');

  // 12. Real assets tracking via Marcus tools (ignores pre-calibration & unconfirmed drafts)
  const ctxRa = makeCtx({ todayIso: '2026-12-23' });
  const setRa = await reg.execute('memory_and_prefs_manage', {
    action: 'update_prefs',
    realAssetsBankCash: 50000,
    realAssetsEWallet: 500,
    realAssetsSavingsOther: 0,
  }, ctxRa);
  assert.strictEqual(setRa.ok, true);
  assert.strictEqual(setRa.changed, true);
  const asOf = ctxRa.state.pushPrefs.realAssets.asOfTs;
  assert.strictEqual(ctxRa.state.pushPrefs.realAssets.baseTotal, 50500);
  ctxRa.state.expenses = [
    { id: 'old', amount: 900, merchant: '舊開支', kind: 'expense', at: asOf - 60000 },
    { id: 'newExp', amount: 120, merchant: '午餐', kind: 'expense', at: asOf + 1000 },
    { id: 'newInc', amount: 300, merchant: '朋友回水', kind: 'income', at: asOf + 2000 },
  ];
  ctxRa.state.drafts = [{ id: 'd1', amount: 500, merchant: '未確認草稿', kind: 'expense', at: asOf + 3000 }];
  ctxRa.userPrompt = '我真實資產仲剩幾多';
  const sumRa = await reg.execute('ledger_budget_summary', { month: '2026-12' }, ctxRa);
  assert.strictEqual(sumRa.facts.realAssets.configured, true);
  assert.strictEqual(sumRa.facts.realAssets.current, 50680, `Expected 50500 - 120 + 300 = 50680, got ${sumRa.facts.realAssets.current}`);
  assert.strictEqual(sumRa.facts.realAssets.delta, 180);
  assert.ok(sumRa.after.includes('50680'), `Summary should mention remaining real assets: ${sumRa.after}`);
  console.log('PASS [Real Assets tracking]: base=50500, old ignored, draft excluded, current=50680');

  console.log('ALL tool-registry-and-loop tests PASSED (12/12)');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
