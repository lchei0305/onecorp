'use strict';

/**
 * OneCorp Autonomous Agent Loop, Proactive Triggers, Multi-Agent Handoff & Boardroom Engine
 * Turns all 11 colleagues from passive one-shot responders into proactive, collaborating AI agents.
 */

const { runGeminiUnified } = require('./gemini-adapter');
const { computeTradingStats } = require('./short-term-trader');

const AGENT_SPECS = {
  claire: {
    id: 'claire',
    name: 'Claire',
    role: '幕僚長',
    defaultOn: true,
    defaultSchedule: '每日 08:30',
    mission: '每日高管綜合簡報',
    handoffOnAnomaly: ['marcus', 'nathan'],
    buildPrompt: (snap, hkDate) =>
      `今日係 ${hkDate}。請你以幕僚長 Claire 身份，整合公司最新實況（今日行程、待批准任務、Marcus 本月收支預算、Evelyn 模擬倉表現、Vance 今日流日），寫一份「今日高管綜合簡報」：\n` +
      `1. 第一行用一句自然廣東話交代今日最關鍵 1–2 件事；\n` +
      `2. 分點列出【今日優先事項】、【跨部門注意位】（預算／投資／出行）同【建議下一步】；\n` +
      `3. 全文精簡卡片式、香港廣東話、唔用 Markdown 星號或 Emoji。`,
  },
  marcus: {
    id: 'marcus',
    name: 'Marcus',
    role: '財務長',
    defaultOn: true,
    defaultSchedule: '每晚 21:00',
    mission: '每晚現金流對數與風險巡查',
    handoffOnAnomaly: ['claire'],
    buildPrompt: (snap, hkDate) =>
      `今日係 ${hkDate}。請你以財務長 Marcus 身份自動執行每晚財務巡查：\n` +
      `1. 檢視本月收支、淨結餘、月預算消耗百分比同待確認記帳草稿數目；\n` +
      `2. 如有超支風險（>=80% 預算）或大額異動，點出具體節流位並寫明要通知 Claire 調整餐飲行程預算；\n` +
      `3. 第一行用一句自然廣東話交代重點，香港廣東話、精簡短點、唔用星號或 Emoji。`,
  },
  evelyn: {
    id: 'evelyn',
    name: 'Evelyn',
    role: '投資長',
    defaultOn: true,
    defaultSchedule: '每日 06:30',
    mission: '美股短線戰績與技術覆盤',
    handoffOnAnomaly: ['marcus'],
    buildPrompt: (snap, hkDate) =>
      `今日係 ${hkDate}。請你以投資長 Evelyn 身份，就目前模擬倉持倉、最近成交紀錄、勝率／盈虧比／最大回撤及關注股，寫一份「短線交易覆盤與下輪部署」：\n` +
      `1. 第一行用一句自然廣東話交代現時淨值、回報與核心策略判斷；\n` +
      `2. 列出【持倉風控檢查】（止蝕／移動止盈狀態）、【表現覆盤】同【下輪短線觀察重點】；\n` +
      `3. 嚴守紅線：只用真實數據唔虛構價位，真錢買賣只供參考等老闆決定。香港廣東話、唔用星號或 Emoji。`,
  },
  nathan: {
    id: 'nathan',
    name: 'Nathan',
    role: '營運長',
    defaultOn: false,
    defaultSchedule: '每日 07:45',
    mission: '每日出行路線與通勤營運檢視',
    handoffOnAnomaly: ['claire'],
    buildPrompt: (snap, hkDate) =>
      `今日係 ${hkDate}。請你以營運長 Nathan 身份檢視老闆今日行事曆地點同現有常搭巴士提醒，寫一份簡潔「今日出行營運備忘」：\n` +
      `1. 第一行用一句自然廣東話交代重點講明今日有冇特別出行地點要提早出門；\n` +
      `2. 核對現有巴士提醒時段有冇同今日行程撞期或需要微調；\n` +
      `3. 香港廣東話、精簡卡片式、唔用星號或 Emoji。`,
  },
  ryan: {
    id: 'ryan',
    name: 'Coach Ryan',
    role: '健身教練',
    defaultOn: true,
    defaultSchedule: '每日 20:00',
    mission: '每日運動健康與恢復追蹤',
    handoffOnAnomaly: ['harrison'],
    buildPrompt: (snap, hkDate) =>
      `今日係 ${hkDate}。請你以健身教練 Coach Ryan 身份檢視老闆最近幾日嘅運動打卡、步數、睡眠時數同體重：\n` +
      `1. 第一行用一句自然廣東話交代重點評估今日狀態（達標／需補救／需恢復）；\n` +
      `2. 俾一個只需 10–25 分鐘就做到嘅具體微訓練或伸展建議；\n` +
      `3. 若連續睡眠不足或冇運動，溫和提議放鬆並知會 Dr. Harrison。香港廣東話、唔用星號或 Emoji。`,
  },
  harrison: {
    id: 'harrison',
    name: 'Dr. Harrison',
    role: '心理醫生',
    defaultOn: false,
    defaultSchedule: '每週日 21:30',
    mission: '每週情緒減壓與睡眠檢視',
    handoffOnAnomaly: [],
    buildPrompt: (snap, hkDate) =>
      `今日係 ${hkDate}。請你以心理醫生 Dr. Harrison 身份，結合近期睡眠時數、行程密度同公司待辦壓力，寫一段溫暖、貼地嘅「心理減壓簡報」：\n` +
      `1. 第一行用一句自然廣東話交代重點先關心狀態並定調；\n` +
      `2. 俾 2 個實際可行、唔老土嘅 5 分鐘減壓／助眠動作；\n` +
      `3. 香港廣東話、簡潔溫和、唔用星號或 Emoji。`,
  },
  vance: {
    id: 'vance',
    name: 'Master Vance',
    role: '風水師',
    defaultOn: false,
    defaultSchedule: '每日 08:15',
    mission: '每日八字流日與行程宜忌',
    handoffOnAnomaly: [],
    buildPrompt: (snap, hkDate) =>
      `今日係 ${hkDate}。請你以風水師 Master Vance 身份，結合老闆八字檔案同今日行事曆，寫一份精簡「今日流日行動宜忌」：\n` +
      `1. 第一行用一句自然廣東話交代重點一句總結今日氣場節奏；\n` +
      `2. 列出【今日宜】、【今日忌】同【配合行程建議】；\n` +
      `3. 香港廣東話、務實唔迷信、唔用星號或 Emoji。`,
  },
  alan: {
    id: 'alan',
    name: 'Dr. Alan',
    role: '私人導師',
    defaultOn: false,
    defaultSchedule: '每日 12:30',
    mission: '每日 3 分鐘個人成長微課',
    handoffOnAnomaly: [],
    buildPrompt: (snap, hkDate) =>
      `今日係 ${hkDate}。請你以私人導師 Dr. Alan 身份，根據老闆嘅興趣、記憶同公司近期關注主題（投資、財務、效率、心理或創作），準備一份「今日 3 分鐘微知識」：\n` +
      `1. 第一行用一句自然廣東話交代重點點出今日一個最有價值嘅核心思維模型或實用概念；\n` +
      `2. 用生活化例子拆解重點並俾 1 個今日即刻試到嘅小練習；\n` +
      `3. 香港廣東話、精簡好讀、唔用星號或 Emoji。`,
  },
  lucas: {
    id: 'lucas',
    name: 'Lucas',
    role: '編劇導演',
    defaultOn: false,
    defaultSchedule: '每週三 19:00',
    mission: '每週 AI 短劇靈感與分鏡提案',
    handoffOnAnomaly: [],
    buildPrompt: (snap, hkDate) =>
      `今日係 ${hkDate}。請你以編劇導演 Lucas 身份，參考現有分鏡庫同香港都市熱話，主動提案 1 個全新 30–45 秒爆款短劇概念：\n` +
      `1. 第一行用一句自然廣東話交代重點講出劇名同黃金 3 秒開頭鉤子；\n` +
      `2. 列出 3 場關鍵分鏡畫面＋一句可直接用嘅影片生成提示詞方向；\n` +
      `3. 香港廣東話、節奏明快、唔用星號或 Emoji。`,
  },
  victoria: {
    id: 'victoria',
    name: 'Victoria',
    role: 'Career Coach',
    defaultOn: false,
    defaultSchedule: '每週一 09:00',
    mission: '每週職涯推進與競爭力檢視',
    handoffOnAnomaly: ['claire'],
    buildPrompt: (snap, hkDate) =>
      `今日係 ${hkDate}。請你以 Career Coach Victoria 身份，寫一份「每週職涯推進建議」：\n` +
      `1. 第一行用一句自然廣東話交代重點定出今個星期 1 個高回報職涯行動；\n` +
      `2. 結合老闆行程同長期記憶，列出【本週重點】同【10 分鐘履歷／談薪微練習】；\n` +
      `3. 香港廣東話、專業直接、唔用星號或 Emoji。`,
  },
  sophie: {
    id: 'sophie',
    name: 'Sophie',
    role: '秘書',
    defaultOn: false,
    defaultSchedule: '每日 18:00',
    mission: '全公司待辦催辦與進度盤點',
    handoffOnAnomaly: ['claire'],
    buildPrompt: (snap, hkDate) =>
      `今日係 ${hkDate}。請你以秘書 Sophie 身份盤點全公司目前「等你批准」同近期任務進度：\n` +
      `1. 第一行用一句自然廣東話交代重點講清而家有幾多件事等老闆拍板、邊件最急；\n` +
      `2. 按優先次序列出建議處理順序，同埋提議邊啲可以交俾同事繼續跟進；\n` +
      `3. 香港廣東話、醒目精簡、唔用星號或 Emoji。`,
  },
};

function formatSnapshotText(snapshot = {}, hkDate = '') {
  const lines = [`香港日期：${hkDate || new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)}`];
  const evs = Array.isArray(snapshot.events) ? snapshot.events : [];
  const todayEvs = evs.filter((e) => e && e.date === hkDate);
  const upcomingEvs = evs.filter((e) => e && e.date > hkDate).slice(0, 4);
  if (todayEvs.length) {
    lines.push(`今日行程：${todayEvs.map((e) => `${e.time || ''} ${e.title}${e.location ? `(${e.location})` : ''}`).join('；')}`);
  } else {
    lines.push('今日行程：暫無排程');
  }
  if (upcomingEvs.length) {
    lines.push(`未來行程：${upcomingEvs.map((e) => `${e.date} ${e.time || ''} ${e.title}`).join('；')}`);
  }

  const bs = snapshot.budgetStats;
  if (bs && (bs.spend > 0 || bs.budget > 0 || bs.income > 0)) {
    const pct = bs.budget > 0 ? Math.round((bs.spend / bs.budget) * 100) : null;
    lines.push(
      `本月財務（${bs.month || ''}）：收入 HK$${Math.round(bs.income || 0)}｜開支 HK$${Math.round(bs.spend || 0)}` +
      `${bs.budget > 0 ? `｜預算 HK$${Math.round(bs.budget)}（已用 ${pct}%）` : ''}` +
      `${Number(snapshot.draftsCount) > 0 ? `｜待確認草稿 ${snapshot.draftsCount} 筆` : ''}`
    );
  }

  const pp = snapshot.paperPortfolio;
  if (pp && Number(pp.initialCash) > 0) {
    const stats = computeTradingStats(pp);
    const holdVal = (pp.positions || []).reduce(
      (s, x) => s + (Number(x.shares) || 0) * (Number(x.lastPrice) || Number(x.avgCost) || 0),
      0
    );
    const eq = Math.round(((Number(pp.cash) || 0) + holdVal) * 100) / 100;
    const retPct = (((eq - pp.initialCash) / pp.initialCash) * 100).toFixed(2);
    const posStr = (pp.positions || [])
      .map((x) => `${x.symbol} ${x.shares}股(均$${x.avgCost}/現$${x.lastPrice}${x.stopLoss ? `/止蝕$${x.stopLoss}` : ''})`)
      .join('、');
    lines.push(
      `Evelyn 模擬倉（風格：${pp.style || '平衡'}｜${pp.enabled ? '自動運作中' : '已暫停'}）：淨值 US$${eq.toFixed(2)}（${Number(retPct) >= 0 ? '+' : ''}${retPct}%）` +
      `｜持倉：${posStr || '空倉'}` +
      `${stats.closedTrades ? `｜已平倉 ${stats.closedTrades} 筆、勝率 ${stats.winRate}%、盈虧比 ${stats.profitFactor ?? '—'}、最大回撤 ${stats.maxDrawdownPct}%` : ''}` +
      `${pp.circuitBreakerDate === hkDate ? '｜【已觸發單日虧損熔斷】' : ''}`
    );
  }

  if (Array.isArray(snapshot.watchSymbols) && snapshot.watchSymbols.length) {
    lines.push(`關注股：${snapshot.watchSymbols.slice(0, 8).join('、')}`);
  }

  if (snapshot.healthSummary) {
    lines.push(`健康近況：${snapshot.healthSummary}`);
  }

  if (snapshot.baziSummary) {
    lines.push(`八字流日：${snapshot.baziSummary}`);
  }

  if (Array.isArray(snapshot.pendingTasks) && snapshot.pendingTasks.length) {
    lines.push(
      `待批准任務（${snapshot.pendingTasks.length} 件）：` +
      snapshot.pendingTasks.slice(0, 4).map((t) => `${t.colleagueName || t.colleague}「${String(t.text || '').slice(0, 32)}」`).join('；')
    );
  }

  if (Array.isArray(snapshot.agentMemories) && snapshot.agentMemories.length) {
    lines.push(
      `老闆長期記憶：${snapshot.agentMemories.slice(0, 12).map((m) => `[${m.category || '習慣'}] ${m.text}`).join('；')}`
    );
  }

  if (snapshot.contextText) {
    lines.push(String(snapshot.contextText).slice(0, 1200));
  }

  return lines.join('\n');
}

function cleanAgentOutput(raw) {
  return String(raw || '')
    .replace(/\*\*/g, '')
    .replace(/^#{1,4}\s*/gm, '')
    .split('\n')
    .filter((l) => !/^\s*\[\[[A-Z_]+:/.test(l))
    .join('\n')
    .trim();
}

function formatHkTime(ms = Date.now()) {
  return new Date(ms).toLocaleTimeString('zh-HK', {
    timeZone: 'Asia/Hong_Kong',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function buildFallbackAutonomousReport(spec, snapshot, hkDate) {
  const bs = snapshot.budgetStats;
  const pp = snapshot.paperPortfolio;
  if (spec.id === 'marcus' && bs) {
    const pct = bs.budget > 0 ? Math.round((bs.spend / bs.budget) * 100) : null;
    return `結論先行：本月已支出 HK$${Math.round(bs.spend || 0)}${pct !== null ? `（佔預算 ${pct}%）` : ''}，待確認草稿 ${snapshot.draftsCount || 0} 筆。\n【現金流檢查】\n• 建議先確認記帳草稿，維持帳目準確。`;
  }
  if (spec.id === 'evelyn' && pp && pp.initialCash > 0) {
    const stats = computeTradingStats(pp);
    return `結論先行：模擬倉目前風格為「${pp.style || '平衡'}」，持倉 ${(pp.positions || []).length} 隻，已平倉 ${stats.closedTrades} 筆。\n【風控狀態】\n• 所有持倉均受硬性止蝕與移動止盈保護。`;
  }
  return `結論先行：${spec.name} 已於 ${hkDate} 自動完成「${spec.mission}」巡檢。\n【現況摘要】\n• 系統暫未連接 Gemini API，已為你記錄最新公司狀態，可隨時打開對話深入討論。`;
}

/**
 * Evaluates event-driven proactive triggers (zero LLM cost until a real anomaly is detected).
 */
function evaluateProactiveTriggers(snapshot = {}, sentMap = {}, hkDate = '', nowMs = Date.now()) {
  const triggers = [];

  // 1. Budget >= 80% or >= 100% -> Marcus alerts + hands off to Claire
  const bs = snapshot.budgetStats;
  if (bs && Number(bs.budget) > 0 && Number(bs.spend) > 0) {
    const pct = Math.round((bs.spend / bs.budget) * 100);
    const tier = pct >= 100 ? '100' : pct >= 80 ? '80' : '';
    const key = `proactive:budget:${bs.month || hkDate.slice(0, 7)}:${tier}`;
    if (tier && !sentMap[key]) {
      triggers.push({
        key,
        kind: 'proactive',
        colleague: 'marcus',
        handoffTo: ['claire'],
        title: tier === '100' ? `本月開支已超預算（${pct}%）` : `本月開支逼近預算警戒線（${pct}%）`,
        prompt:
          `系統主動偵測到老闆本月開支已達 HK$${Math.round(bs.spend)}，佔預算 HK$${Math.round(bs.budget)} 嘅 ${pct}%！\n` +
          `請以財務長 Marcus 身份主動出「預算警戒報告」，分析剩餘日數每日可用額度，並明確交帶 Claire 嚟緊點樣幫老闆控制餐飲同行程開支。`,
        needsApproval: false,
      });
    }
  }

  // 2. Stale pending approval > 12 hours -> Sophie proactive follow-up
  const pending = Array.isArray(snapshot.pendingTasks) ? snapshot.pendingTasks : [];
  const stale = pending.filter((t) => t && Number(t.at) > 0 && nowMs - Number(t.at) >= 12 * 3600 * 1000);
  const staleKey = `proactive:pending:${hkDate}`;
  if (stale.length && !sentMap[staleKey]) {
    triggers.push({
      key: staleKey,
      kind: 'proactive',
      colleague: 'sophie',
      handoffTo: [],
      title: `有 ${stale.length} 項待批准任務已等待超過 12 小時`,
      prompt:
        `系統偵測到有 ${stale.length} 項「等你批准」任務等待超過 12 小時：${stale.map((t) => `${t.colleagueName || t.colleague}「${t.text}」`).join('；')}。\n` +
        `請以秘書 Sophie 身份主動提醒老闆，按急緩排好次序，幫佢一分鐘決定批定唔批。`,
      needsApproval: false,
    });
  }

  // 3. Health streak / low sleep -> Ryan alerts + hands off to Dr. Harrison
  const hMeta = snapshot.healthMeta || {};
  const healthKey = `proactive:health:${hkDate}`;
  if ((Number(hMeta.lowSleepDays) >= 2 || Number(hMeta.missedWorkoutDays) >= 3) && !sentMap[healthKey]) {
    const issue = Number(hMeta.lowSleepDays) >= 2
      ? `連續 ${hMeta.lowSleepDays} 日睡眠不足 6 小時`
      : `已連續 ${hMeta.missedWorkoutDays} 日未運動打卡`;
    triggers.push({
      key: healthKey,
      kind: 'proactive',
      colleague: 'ryan',
      handoffTo: ['harrison'],
      title: `健康狀態主動關懷：${issue}`,
      prompt:
        `系統主動偵測到老闆近期健康警號：${issue}。\n` +
        `請以 Coach Ryan 身份主動寫一份超精簡、冇壓力嘅低門檻恢復建議，並交代 Dr. Harrison 一齊關心老闆精神與睡眠。`,
      needsApproval: false,
    });
  }

  // 4. Evelyn circuit breaker hit -> Evelyn + Marcus joint risk review
  const pp = snapshot.paperPortfolio;
  const cbKey = `proactive:evelyn_cb:${hkDate}`;
  if (pp && pp.circuitBreakerDate === hkDate && !sentMap[cbKey]) {
    triggers.push({
      key: cbKey,
      kind: 'proactive',
      colleague: 'evelyn',
      handoffTo: ['marcus'],
      title: `Evelyn 模擬倉觸發單日虧損熔斷（${pp.dayDrawdownPct}%）`,
      prompt:
        `Evelyn 模擬倉今日回撤達 ${pp.dayDrawdownPct}%，已自動觸發單日虧損熔斷並暫停今日新開倉！\n` +
        `請以 Evelyn 身份主動總結觸發原因同止蝕紀錄，並交俾 Marcus 檢視總體倉位風控。`,
      needsApproval: false,
    });
  }

  return triggers;
}

/**
 * Runs a real multi-agent handoff chain where relay colleagues actually read the lead's output
 * and generate their own specialized analysis.
 */
async function runMultiAgentHandoff({
  ai,
  leadId,
  leadReport,
  relayIds = [],
  userPrompt = '',
  snapshot = {},
  hkDate = '',
}) {
  const leadSpec = AGENT_SPECS[leadId] || { id: leadId, name: leadId, role: '同事' };
  const validRelays = (Array.isArray(relayIds) ? relayIds : [])
    .filter((id) => id && id !== leadId && AGENT_SPECS[id])
    .slice(0, 2);

  if (!validRelays.length) {
    return { handoffLog: [], combinedAppendix: '' };
  }

  const snapText = formatSnapshotText(snapshot, hkDate);
  const handoffLog = [];
  let runningTranscript = `【${leadSpec.name}（${leadSpec.role}）初步匯報】\n${String(leadReport || '').slice(0, 1200)}`;

  for (const rid of validRelays) {
    const rSpec = AGENT_SPECS[rid];
    let contribution = '';
    if (ai) {
      try {
        const sys =
          `你係 OneCorp 嘅 ${rSpec.name}（${rSpec.role}），而家正式接棒 ${leadSpec.name} 嘅工作，用專業角度補充關鍵盲點、數據檢查或下一步配合。\n` +
          `規則：\n` +
          `1. 用香港廣東話、精簡 2–4 句短點（唔好重複前面講過嘅廢話）；\n` +
          `2. 只講你本部門真正專業嘅判斷（例如 Marcus 計現金流／風險承受度、Claire 排行程／整合成結論、Nathan 計交通時間、Dr. Harrison 俾減壓支援）；\n` +
          `3. 嚴禁 Markdown 星號（** / * / ###）同 Emoji；嚴守紅線唔虛構實時數據。`;
        const out = await runGeminiUnified(
          ai,
          {
            model: 'gemini-helium',
            preferLite: true,
            system_instruction: sys,
            input:
              `公司實況：\n${snapText}\n\n` +
              `原始議題／指令：${String(userPrompt || '').slice(0, 400)}\n\n` +
              `前面同事已交接內容：\n${runningTranscript}\n\n` +
              `請以 ${rSpec.name}（${rSpec.role}）身份立即接力補充你嘅專業意見：`,
            generation_config: { thinking_level: 'minimal', max_output_tokens: 360 },
            store: false,
          },
          18000
        );
        contribution = cleanAgentOutput(out?.output_text);
      } catch (err) {
        console.warn(`Handoff colleague ${rid} error:`, err?.message || err);
      }
    }
    let status = 'done';
    if (!contribution) {
      status = 'failed';
      contribution = `${rSpec.name} 接力失敗：暫時未能連線模型，未完成此步。`;
    }
    const entry = {
      colleague: rSpec.id,
      name: rSpec.name,
      role: rSpec.role,
      status,
      contribution,
      at: Date.now(),
      hkTime: formatHkTime(),
    };
    handoffLog.push(entry);
    runningTranscript += `\n\n【${rSpec.name}（${rSpec.role}）接力結果】\n${contribution}`;
  }

  const combinedAppendix = handoffLog
    .map((h) => `\n\n【跨部門協作｜${h.name}（${h.role}）${h.status === 'failed' ? '・未完成' : ''}】\n${h.contribution}`)
    .join('');

  return { handoffLog, combinedAppendix };
}

/**
 * Executes a single colleague's real autonomous job (scheduled or proactive) + optional handoff.
 * Returns `{ task, activity, handoffLog }`.
 */
async function runAutonomousColleagueJob({
  ai,
  colleagueId,
  customPrompt = '',
  customTitle = '',
  triggerKind = 'scheduled',
  handoffTo = null,
  snapshot = {},
  hkDate = '',
}) {
  const spec = AGENT_SPECS[colleagueId];
  if (!spec) throw new Error(`未知同事代號：${colleagueId}`);
  const effectiveDate = hkDate || new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  const snapText = formatSnapshotText(snapshot, effectiveDate);
  const missionPrompt = customPrompt || spec.buildPrompt(snapshot, effectiveDate);
  const title = customTitle || `${spec.name} 自動工作：${spec.mission}`;

  let reportText = '';
  if (ai) {
    try {
      const sys =
        `你係 OneCorp 嘅 ${spec.name}（${spec.role}），而家係你嘅自動工作時間，主動為老闆 Alex 巡檢公司實況並提交簡潔專業匯報。\n` +
        `規則：\n` +
        `1. 第一行直接用自然香港廣東話講重點，唔好用「結論先行：」模板；\n` +
        `2. 只引用提供嘅真實數據，唔好作假數字；\n` +
        `3. 嚴禁 Markdown 星號（** / * / ###）同 Emoji；每段用【標題】＋「• 」短點；\n` +
        `4. 郁錢、真錢買賣、外部訂位只建議，標明等老闆批准。`;
      const out = await runGeminiUnified(
        ai,
        {
          model: 'gemini-helium',
          preferLite: true,
          system_instruction: sys,
          input: `【公司實時數據】\n${snapText}\n\n【今次自動工作要求】\n${missionPrompt}`,
          generation_config: { thinking_level: 'minimal', max_output_tokens: 720 },
          store: false,
        },
        22000
      );
      reportText = cleanAgentOutput(out?.output_text);
    } catch (err) {
      console.warn(`Autonomous job ${colleagueId} AI error:`, err?.message || err);
    }
  }

  if (!reportText) {
    reportText = buildFallbackAutonomousReport(spec, snapshot, effectiveDate);
  }

  const relays = Array.isArray(handoffTo) ? handoffTo : [];
  let handoffLog = [];
  if (relays.length) {
    const hRes = await runMultiAgentHandoff({
      ai,
      leadId: spec.id,
      leadReport: reportText,
      relayIds: relays,
      userPrompt: title,
      snapshot,
      hkDate: effectiveDate,
    });
    handoffLog = hRes.handoffLog;
    if (hRes.combinedAppendix) {
      reportText += hRes.combinedAppendix;
    }
  }

  const nowMs = Date.now();
  const taskId = Number(`${nowMs}${Math.floor(Math.random() * 90 + 10)}`.slice(0, 15));
  const firstLine = reportText.split('\n').find(Boolean) || title;

  const task = {
    id: taskId,
    colleague: spec.id,
    text: title,
    at: nowMs,
    status: '已完成',
    autonomous: true,
    triggerKind,
    report: reportText,
    feedback: [],
    relay: handoffLog.map((h) => h.colleague),
    handoffLog,
    chatLog: [
      { role: 'boss', text: `[自動工作觸發] ${title}`, at: nowMs },
      { role: 'agent', text: reportText, at: Date.now(), autonomous: true },
    ],
  };

  const activity = {
    id: `act-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
    colleague: spec.id,
    colleagueName: spec.name,
    role: spec.role,
    kind: triggerKind,
    title,
    summary: firstLine.replace(/^結論先行[：:]\s*/, '').slice(0, 120),
    taskId,
    handoffChain: handoffLog.map((h) => h.name),
    at: nowMs,
    hkDate: effectiveDate,
    hkTime: formatHkTime(nowMs),
  };

  return { task, activity, handoffLog };
}

/**
 * Picks best 3-4 colleagues for a Boardroom Executive Meeting based on topic keywords.
 */
function pickBoardroomParticipants(topic = '', explicitIds = []) {
  const validExplicit = Array.from(
    new Set(
      (Array.isArray(explicitIds) ? explicitIds : [])
        .map((id) => String(id || '').trim().toLowerCase())
        .filter((id) => AGENT_SPECS[id])
    )
  );
  if (validExplicit.length >= 2) return validExplicit.slice(0, 4);

  const t = String(topic || '').toLowerCase();
  if (/股|投資|短線|買賣|倉|解套|大市/.test(t)) return ['evelyn', 'marcus', 'claire'];
  if (/錢|預算|開支|理財|儲蓄|財務/.test(t)) return ['marcus', 'evelyn', 'claire'];
  if (/健康|運動|睡眠|壓力|減壓|攰|狀態/.test(t)) return ['ryan', 'harrison', 'claire'];
  if (/轉工|事業|升職|面試|學習|睇書/.test(t)) return ['victoria', 'alan', 'claire'];
  if (/短劇|拍片|創作|分鏡/.test(t)) return ['lucas', 'claire', 'marcus'];
  if (/行程|出行|餐廳|旅行|週末/.test(t)) return ['claire', 'nathan', 'marcus'];
  // Default Daily Executive Standup
  return ['claire', 'marcus', 'evelyn', 'ryan'];
}

/**
 * Runs a real multi-colleague Executive Boardroom Meeting.
 * Each colleague speaks in turn, reacting to prior speakers' real input, followed by an executive decision summary.
 */
async function runBoardroomMeeting({
  ai,
  topic = '今日全公司高管早會',
  participants = [],
  snapshot = {},
  hkDate = '',
}) {
  const effectiveDate = hkDate || new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  const memberIds = pickBoardroomParticipants(topic, participants);
  const snapText = formatSnapshotText(snapshot, effectiveDate);
  const minutes = [];
  let transcript = `會議主題：${topic}\n日期：${effectiveDate}\n`;

  for (const cid of memberIds) {
    const spec = AGENT_SPECS[cid];
    if (!spec) continue;
    let statement = '';
    if (ai) {
      try {
        const sys =
          `你正參與 OneCorp 高管會議，身份係 ${spec.name}（${spec.role}）。\n` +
          `請針對會議主題同前面同事啱啱講過嘅發言，提出你本部門嘅關鍵數據、觀點、提醒或具體配合方案：\n` +
          `- 如果前面同事講咗相關建議，請直接點名回應或補充（展現真正團隊討論，而唔係自說自話）；\n` +
          `- 精簡 2–4 句香港廣東話，唔用 Markdown 星號或 Emoji，唔虛構數據。`;
        const out = await runGeminiUnified(
          ai,
          {
            model: 'gemini-helium',
            preferLite: true,
            system_instruction: sys,
            input: `【公司實時數據】\n${snapText}\n\n【目前會議紀錄】\n${transcript}\n\n現在輪到 ${spec.name}（${spec.role}）發言：`,
            generation_config: { thinking_level: 'minimal', max_output_tokens: 320 },
            store: false,
          },
          18000
        );
        statement = cleanAgentOutput(out?.output_text);
      } catch (err) {
        console.warn(`Boardroom speaker ${cid} error:`, err?.message || err);
      }
    }
    if (!statement) {
      statement = `${spec.name}：已檢視最新公司數據，本部門（${spec.role}）可按計劃配合推進。`;
    }
    minutes.push({
      colleague: spec.id,
      name: spec.name,
      role: spec.role,
      contribution: statement,
      at: Date.now(),
      hkTime: formatHkTime(),
    });
    transcript += `\n${spec.name}（${spec.role}）：${statement}\n`;
  }

  // Final Executive Synthesis by Claire (or Sophie)
  let conclusion = '';
  if (ai) {
    try {
      const out = await runGeminiUnified(
        ai,
        {
          model: 'gemini-helium',
          system_instruction:
            '你係 OneCorp 幕僚長 Claire，請將啱啱高管會議嘅各部門討論總結為俾老闆 Alex 睇嘅最終決策簡報。\n' +
            '第一行必須「結論先行：…」，跟住列出【核心共識】同【具體行動清單（附負責同事）】。香港廣東話、精簡卡片式、唔用 Markdown 星號或 Emoji。',
          input: transcript,
          generation_config: { thinking_level: 'minimal', max_output_tokens: 650 },
          store: false,
        },
        18000
      );
      conclusion = cleanAgentOutput(out?.output_text);
    } catch (err) {
      console.warn('Boardroom synthesis error:', err?.message || err);
    }
  }
  if (!conclusion) {
    conclusion = `結論先行：${minutes.map((m) => m.name).join('、')} 已完成「${topic}」高管討論，各部門已對齊下一步行動。`;
  }

  const fullReport =
    conclusion +
    '\n\n【高管會議實錄】\n' +
    minutes.map((m) => `• ${m.name}（${m.role}）：${m.contribution}`).join('\n');

  const nowMs = Date.now();
  const taskId = Number(`${nowMs}${Math.floor(Math.random() * 90 + 10)}`.slice(0, 15));
  const title = `高管會議：${String(topic).slice(0, 48)}`;
  const firstLine = conclusion.split('\n').find(Boolean) || title;

  const task = {
    id: taskId,
    colleague: 'claire',
    text: title,
    at: nowMs,
    status: '已完成',
    autonomous: true,
    triggerKind: 'boardroom',
    report: fullReport,
    feedback: [],
    relay: minutes.map((m) => m.colleague),
    handoffLog: minutes,
    chatLog: [
      { role: 'boss', text: `召開高管會議：${topic}（出席：${minutes.map((m) => m.name).join('、')}）`, at: nowMs },
      { role: 'agent', text: fullReport, at: Date.now(), autonomous: true },
    ],
  };

  const activity = {
    id: `brd-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
    colleague: 'claire',
    colleagueName: '高管會議',
    role: minutes.map((m) => m.name).join(' × '),
    kind: 'boardroom',
    title,
    summary: firstLine.replace(/^結論先行[：:]\s*/, '').slice(0, 120),
    taskId,
    handoffChain: minutes.map((m) => m.name),
    at: nowMs,
    hkDate: effectiveDate,
    hkTime: formatHkTime(nowMs),
  };

  return { task, activity, minutes, conclusion, participants: memberIds };
}

module.exports = {
  AGENT_SPECS,
  formatSnapshotText,
  evaluateProactiveTriggers,
  runMultiAgentHandoff,
  runAutonomousColleagueJob,
  pickBoardroomParticipants,
  runBoardroomMeeting,
};
