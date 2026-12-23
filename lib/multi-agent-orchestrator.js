'use strict';
/**
 * OneCorp True Multi-Agent Cross-Colleague Tool Orchestrator
 * Breaks compound user requests into real sequential colleague steps where EACH colleague
 * executes their own REAL tools via runAgentToolLoop, and prior steps' verified receipts/data
 * flow verbatim into the next colleague's input. No fake handoffs, no silent skips.
 */

const { runAgentToolLoop } = require('./agent-loop');
const { parseCantoneseIntent } = require('./cantonese-intent');
const { stripEmojis } = require('./evidence-guard');

const NAME_PATTERNS = [
  ['claire', /\bclaire\b|幕僚長/i],
  ['marcus', /\bmarcus\b|財務長/i],
  ['evelyn', /\bevelyn\b|投資長/i],
  ['nathan', /\bnathan\b|營運長/i],
  ['ryan', /\bryan\b|教練/i],
  ['alan', /\balan\b|導師/i],
  ['vance', /\bvance\b|風水/i],
  ['lucas', /\blucas\b|導演|編劇/i],
  ['victoria', /\bvictoria\b|career/i],
  ['harrison', /\bharrison\b|心理醫生/i],
  ['sophie', /\bsophie\b|秘書/i],
];

function hkTimeShort() {
  return new Date().toLocaleTimeString('zh-HK', { timeZone: 'Asia/Hong_Kong', hour: '2-digit', minute: '2-digit', hour12: false });
}

function detectExplicitMentions(prompt) {
  const hits = [];
  const t = String(prompt || '');
  for (const [id, re] of NAME_PATTERNS) {
    const m = t.match(re);
    if (m && typeof m.index === 'number') hits.push({ id, index: m.index });
  }
  return hits.sort((a, b) => a.index - b.index).map((h) => h.id);
}

/**
 * Determines the ordered colleague execution chain for a prompt.
 * Single-domain requests return a 1-element chain to stay fast.
 * Compound requests return 2–3 ordered specialists.
 */
function planCollaborationSteps(prompt, primaryColleagueId = 'claire', viaSophie = false, explicitRelays = []) {
  const t = String(prompt || '');
  const intent = parseCantoneseIntent(t);

  // Crisis or out-of-scope always single step
  if (intent.hasCrisisSignal) return ['harrison'];
  if (intent.outOfScopeCodeUi) return [primaryColleagueId || 'sophie'];

  // Explicit relayColleagues passed by caller
  if (Array.isArray(explicitRelays) && explicitRelays.length) {
    const lead = viaSophie && intent.colleague ? intent.colleague : (primaryColleagueId || 'claire');
    return Array.from(new Set([lead, ...explicitRelays.filter((id) => id && id !== lead)])).slice(0, 3);
  }

  // User explicitly names 2+ colleagues in one request (e.g. "叫 Claire 同 Nathan 一齊...")
  const mentioned = detectExplicitMentions(t).filter((id) => id !== 'sophie');
  if (mentioned.length >= 2) {
    return Array.from(new Set(mentioned)).slice(0, 3);
  }

  const hasPlaceOrEvent = /餐廳|食飯|日本菜|好食|邊度食|訂位|約朋友|約咗|行程|日程|https?:\/\//i.test(t);
  const hasBudgetOrLedger = /預算|超支|超預算|使咗|洗咗|幾錢|記帳|開支|計數|風險/i.test(t);
  const hasTransport = /巴士|班次|搭\s*[A-Za-z]?\d{1,3}|返屯門|去灣仔|邊個站|點去|路線|幾時有車|上車/i.test(t);
  const hasStockAnalysis = /分析|評估|買唔買得過|入唔入得過|投資建議|值唔值得/i.test(t) && /股|NVDA|TSLA|AAPL|MSFT|AMZN|GOOGL|META|QQQ|SPY/i.test(t);
  const hasHealthStress = /(?:瞓唔著|失眠|壓力|好攰)/.test(t) && /(?:運動|步數|健身|睡眠|減肥|跑步)/.test(t);

  // Compound 1: Place/Event -> Budget -> Transport (Claire -> Marcus -> Nathan)
  if (hasPlaceOrEvent && hasBudgetOrLedger && hasTransport) {
    return ['claire', 'marcus', 'nathan'];
  }
  // Compound 2: Stock analysis -> Evelyn -> Marcus (risk/cashflow) -> Claire (summary)
  if (hasStockAnalysis && (viaSophie || primaryColleagueId === 'evelyn' || primaryColleagueId === 'sophie')) {
    return ['evelyn', 'marcus', 'claire'];
  }
  // Compound 3: Place/Event + Transport -> Claire -> Nathan
  if (hasPlaceOrEvent && hasTransport) {
    return ['claire', 'nathan'];
  }
  // Compound 4: Place/Event + Budget -> Claire -> Marcus
  if (hasPlaceOrEvent && hasBudgetOrLedger) {
    return ['claire', 'marcus'];
  }
  // Compound 5: Health + emotional stress -> Ryan -> Harrison
  if (hasHealthStress) {
    return ['ryan', 'harrison'];
  }

  // Single-domain fast path
  if (viaSophie && intent.colleague) return [intent.colleague];
  return [primaryColleagueId || intent.colleague || 'claire'];
}

function buildStepFocusPrompt(colleagueId, originalPrompt, stepIndex, totalSteps) {
  if (totalSteps <= 1) return originalPrompt;
  const focus = {
    claire: stepIndex === totalSteps - 1
      ? `請整合前面所有同事嘅真實工具結果，用簡潔香港廣東話寫出最終跨部門總結俾 Alex。原要求：${originalPrompt}`
      : `（多步協作第 ${stepIndex + 1}/${totalSteps} 步）請先負責你嘅部分：查地點／公開連結／天氣／落行事曆行程。完成後交俾下一位同事接力。原要求：${originalPrompt}`,
    marcus: `（多步協作第 ${stepIndex + 1}/${totalSteps} 步）請基於原要求同前面同事嘅真實結果，負責查預算／開支進度／財務風險或開待確認記帳草稿。原要求：${originalPrompt}`,
    nathan: `（多步協作第 ${stepIndex + 1}/${totalSteps} 步）請基於原要求同前面同事查到嘅地點／時間，負責查正確方向嘅官方巴士站同實時 ETA（有要求就設提醒）。原要求：${originalPrompt}`,
    evelyn: `（多步協作第 ${stepIndex + 1}/${totalSteps} 步）請先查真實股票報價、技術指標與新聞（唔虛構價位，真錢買賣唔自動），結果交俾 Marcus 同 Claire。原要求：${originalPrompt}`,
    ryan: `（多步協作第 ${stepIndex + 1}/${totalSteps} 步）請先查近 14 日真實健康趨勢或記低數據，再交俾下一位同事接力。原要求：${originalPrompt}`,
    harrison: `（多步協作第 ${stepIndex + 1}/${totalSteps} 步）請基於前面同事嘅真實狀態，提供溫暖情緒支援同可做到嘅減壓建議。原要求：${originalPrompt}`,
  };
  return focus[colleagueId] || `（多步協作第 ${stepIndex + 1}/${totalSteps} 步）請負責你本部門嘅部分。原要求：${originalPrompt}`;
}

function formatTraceEntryForNextStep(entry) {
  const recLines = (entry.receipts || []).map((r) => {
    if (!r.ok) return `  - [${r.tool} 失敗] ${r.error}`;
    return `  - [${r.tool}${r.changed ? ' 已更新' : ' 已查詢'}] ${r.after}${r.source ? `（來源：${r.source}）` : ''}`;
  });
  return (
    `步驟 ${entry.step}｜${entry.colleagueName}（${entry.role}）［狀態：${entry.status}］\n` +
    `摘要：${entry.summary}\n` +
    (recLines.length ? `真實工具回執：\n${recLines.join('\n')}` : '（無工具呼叫）')
  );
}

async function runMultiAgentCollaboration({
  ai,
  prompt,
  primaryColleagueId = 'claire',
  viaSophie = false,
  explicitRelays = [],
  colleagueProfiles = {},
  toolRegistry,
  stateCtx,
  imageAttachment = null,
  contextText = '',
  clientRequestId = '',
  budgetMs = 28000,
}) {
  const steps = planCollaborationSteps(prompt, primaryColleagueId, viaSophie, explicitRelays);
  const totalSteps = steps.length;
  const startMs = Date.now();
  const collaborationTrace = [];
  const stepTexts = [];
  let combinedReceipts = [];
  let combinedDiagrams = [];
  let anyNeedsApproval = false;
  let overallFailed = false;
  let outOfScope = false;
  let hasCrisisSignal = false;

  for (let i = 0; i < totalSteps; i++) {
    const cid = steps[i];
    const profile = colleagueProfiles[cid] || { name: cid, role: '同事', duty: '' };
    const remaining = budgetMs - (Date.now() - startMs);
    if (i > 0 && remaining < 3000) {
      collaborationTrace.push({
        step: i + 1,
        colleagueId: cid,
        colleagueName: profile.name,
        role: profile.role,
        status: 'failed',
        toolsUsed: [],
        receipts: [],
        summary: '未執行：今次請求剩餘時間預算不足，請分開再問呢一步。',
        hkTime: hkTimeShort(),
      });
      overallFailed = true;
      break;
    }

    const priorTraceText = collaborationTrace.map(formatTraceEntryForNextStep).join('\n\n');
    const stepPrompt = buildStepFocusPrompt(cid, prompt, i, totalSteps);
    const stepReqId = clientRequestId ? `${clientRequestId}:step${i}` : '';
    const stepRes = await runAgentToolLoop({
      ai,
      colleagueId: cid,
      colleagueProfile: profile,
      userPrompt: stepPrompt,
      contextText,
      imageAttachment: i === 0 ? imageAttachment : null,
      toolRegistry,
      stateCtx,
      maxSteps: totalSteps > 1 ? 3 : 4,
      budgetMs: totalSteps > 1 ? Math.min(remaining, Math.max(8000, Math.floor(budgetMs / totalSteps))) : Math.min(remaining, 22000),
      priorTraceText,
      clientRequestId: stepReqId,
    });

    if (stepRes.needsApproval) anyNeedsApproval = true;
    if (stepRes.outOfScope) outOfScope = true;
    if (stepRes.hasCrisisSignal) hasCrisisSignal = true;
    if (stepRes.taskState === 'failed' && totalSteps === 1) overallFailed = true;

    const entry = {
      step: i + 1,
      colleagueId: cid,
      colleagueName: profile.name,
      role: profile.role,
      status: stepRes.taskState || 'done',
      toolsUsed: (stepRes.receipts || []).map((r) => r.tool),
      receipts: stepRes.receipts || [],
      summary: stripEmojis(stepRes.text || '').slice(0, 500),
      hkTime: hkTimeShort(),
    };
    collaborationTrace.push(entry);
    combinedReceipts = combinedReceipts.concat(stepRes.receipts || []);
    if (Array.isArray(stepRes.diagrams) && stepRes.diagrams.length) {
      combinedDiagrams = combinedDiagrams.concat(stepRes.diagrams);
    }
    stepTexts.push({ cid, name: profile.name, role: profile.role, text: stepRes.text, status: entry.status });
  }

  const failedSteps = collaborationTrace.filter((e) => e.status === 'failed');
  let finalText = '';
  if (stepTexts.length === 1) {
    finalText = stepTexts[0].text;
  } else {
    finalText = stepTexts
      .map((s) => `${s.name}：${s.text}`)
      .join('\n\n');
  }
  if (failedSteps.length && collaborationTrace.length > 1) {
    finalText += `\n（注意：${failedSteps.map((f) => `${f.colleagueName} 呢步未完成`).join('、')}）`;
  }

  const handoffLog = collaborationTrace.length > 1
    ? collaborationTrace.map((e) => ({
        colleague: e.colleagueId,
        name: e.colleagueName,
        role: e.role,
        status: e.status,
        contribution: e.summary,
        toolsUsed: e.toolsUsed,
        hkTime: e.hkTime,
        at: Date.now(),
      }))
    : [];

  const taskState = anyNeedsApproval ? 'waiting_approval' : (overallFailed ? 'failed' : 'done');

  return {
    text: stripEmojis(finalText).trim(),
    routedColleague: viaSophie ? steps[0] : null,
    primaryStepColleague: steps[0],
    steps,
    receipts: combinedReceipts,
    diagrams: combinedDiagrams.slice(0, 3),
    collaborationTrace,
    handoffLog,
    needsApproval: anyNeedsApproval,
    outOfScope,
    hasCrisisSignal,
    taskState,
  };
}

module.exports = {
  planCollaborationSteps,
  runMultiAgentCollaboration,
};
