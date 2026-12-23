'use strict';
const assert = require('assert');
const { planCollaborationSteps, runMultiAgentCollaboration } = require('../lib/multi-agent-orchestrator');
const { createToolRegistry } = require('../lib/tool-registry');

const PROFILES = {
  sophie: { name: 'Sophie', role: '秘書' },
  claire: { name: 'Claire', role: '幕僚長' },
  marcus: { name: 'Marcus', role: '財務長' },
  evelyn: { name: 'Evelyn', role: '投資長' },
  nathan: { name: 'Nathan', role: '營運長' },
  ryan: { name: 'Coach Ryan', role: '健身教練' },
  harrison: { name: 'Dr. Harrison', role: '心理醫生' },
};

(async () => {
  // 1. Planner detects compound chains accurately
  const p1 = planCollaborationSteps('約咗朋友聽晚中環食日本菜，睇下今個月預算夠唔夠，同查961返屯門班次', 'sophie', true);
  assert.deepStrictEqual(p1, ['claire', 'marcus', 'nathan']);
  const p2 = planCollaborationSteps('幫我評估下 NVDA 值唔值得買', 'evelyn', false);
  assert.deepStrictEqual(p2, ['evelyn', 'marcus', 'claire']);
  const p3 = planCollaborationSteps('好大壓力瞓唔著，但又想做運動', 'ryan', false);
  assert.deepStrictEqual(p3, ['ryan', 'harrison']);
  const p4 = planCollaborationSteps('我今日好唔開心唔想活落去', 'claire', true);
  assert.deepStrictEqual(p4, ['harrison']);
  console.log('PASS [planner]:', JSON.stringify({ p1, p2, p3, p4 }));

  // 2. End-to-end sequential relay: Claire -> Marcus -> Nathan
  const reg = createToolRegistry({
    readRuntimeJson: (k, def) => def,
    writeRuntimeJson: () => {},
    searchWeb: async () => [{ title: '中環日本菜', url: 'https://example.com/jp', snippet: '每人約 HK$400' }],
    fetchWeatherReport: async () => '今日天晴 20°C',
    liveLookupBusEta: async ({ route, directionHint }) => ({
      ok: true,
      resolved: { company: 'KMB', route: route || '961', direction: 'outbound', destName: '屯門(山景邨)', stopId: 'STOP_LYE', stopName: '利源東街' },
      report: `九巴 961 ${directionHint}｜利源東街約 8 分鐘到站`,
    }),
    fetchExtendedUsQuote: async (sym) => ({ symbol: sym, price: 140.2, changePct: 1.5, source: 'Finnhub', updatedAt: '10:00:00' }),
    fetchShortTermIndicatorsMap: async () => ({ NVDA: { symbol: 'NVDA', price: 140.2, score: 66, signalLabel: '觀望', rsi14: 58 } }),
    fetchFinnhubCompanyNews: async () => [],
  });

  const ctx1 = {
    todayIso: '2026-12-23',
    userPrompt: '',
    contextText: '',
    state: {
      drafts: [],
      expenses: [{ id: 'e1', amount: 6500, merchant: '日常', kind: 'expense', at: Date.parse('2026-12-10T10:00:00+08:00') }],
      budgetLimit: 10000,
      commuteAlerts: [],
      calendarEvents: [],
      paperPortfolio: { initialCash: 10000, cash: 10000, positions: [] },
    },
    statePatch: {},
    receipts: [],
    actions: [],
  };

  const res1 = await runMultiAgentCollaboration({
    ai: null,
    prompt: '約咗朋友聽晚中環食日本菜，睇下今個月預算夠唔夠，同查961返屯門班次',
    primaryColleagueId: 'sophie',
    viaSophie: true,
    colleagueProfiles: PROFILES,
    toolRegistry: reg,
    stateCtx: ctx1,
  });

  assert.deepStrictEqual(res1.steps, ['claire', 'marcus', 'nathan']);
  assert.strictEqual(res1.collaborationTrace.length, 3);
  assert.strictEqual(res1.handoffLog.length, 3);
  assert.ok(res1.receipts.some((r) => r.tool === 'ledger_budget_summary'), 'Marcus must run budget check');
  assert.ok(res1.receipts.some((r) => r.tool === 'bus_lookup_eta'), 'Nathan must run bus ETA lookup');
  assert.ok(res1.text.includes('Claire：') && res1.text.includes('Marcus：') && res1.text.includes('Nathan：'));
  console.log('PASS [claire -> marcus -> nathan relay]: steps=', res1.collaborationTrace.map((t) => `${t.colleagueName}:${t.toolsUsed.join(',')}`).join(' -> '));

  // 3. Compound stock relay: Evelyn -> Marcus -> Claire
  const ctx2 = {
    todayIso: '2026-12-23',
    state: { drafts: [], expenses: [], budgetLimit: 10000, commuteAlerts: [], calendarEvents: [], paperPortfolio: { initialCash: 10000, cash: 10000, positions: [] } },
    statePatch: {},
    receipts: [],
    actions: [],
  };
  const res2 = await runMultiAgentCollaboration({
    ai: null,
    prompt: '幫我評估下 NVDA 值唔值得買',
    primaryColleagueId: 'evelyn',
    viaSophie: false,
    colleagueProfiles: PROFILES,
    toolRegistry: reg,
    stateCtx: ctx2,
  });
  assert.deepStrictEqual(res2.steps, ['evelyn', 'marcus', 'claire']);
  assert.strictEqual(res2.collaborationTrace.length, 3);
  assert.ok(res2.receipts.some((r) => r.tool === 'invest_quote_and_scan'), 'Evelyn must fetch quote');
  console.log('PASS [evelyn -> marcus -> claire relay]: tools=', res2.receipts.map((r) => r.tool).join(', '));

  // 4. Tight budgetMs marks skipped downstream step as failed honestly
  const ctx3 = {
    todayIso: '2026-12-23',
    state: { drafts: [], expenses: [], budgetLimit: 10000, commuteAlerts: [], calendarEvents: [], paperPortfolio: {} },
    statePatch: {},
    receipts: [],
    actions: [],
  };
  const res3 = await runMultiAgentCollaboration({
    ai: null,
    prompt: '約咗朋友聽晚中環食日本菜，睇下今個月預算夠唔夠，同查961返屯門班次',
    primaryColleagueId: 'sophie',
    viaSophie: true,
    colleagueProfiles: PROFILES,
    toolRegistry: reg,
    stateCtx: ctx3,
    budgetMs: 100, // force downstream timeout
  });
  const failedTrace = res3.collaborationTrace.find((t) => t.status === 'failed');
  assert.ok(failedTrace, 'Skipped step must be marked failed');
  assert.ok(failedTrace.summary.includes('未執行'), failedTrace.summary);
  assert.ok(res3.text.includes('未完成'), res3.text);
  console.log('PASS [failed step honesty]:', failedTrace.colleagueName, '->', failedTrace.summary);

  console.log('ALL multi-agent-collab tests PASSED (4/4)');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
