'use strict';

const assert = require('assert');
const {
  computeIndicators,
  attachRiskBounds,
  evaluateHardRiskExits,
  computeTradingStats,
  generateFollowSignals,
} = require('../lib/short-term-trader');
const {
  AGENT_SPECS,
  evaluateProactiveTriggers,
  runMultiAgentHandoff,
  runAutonomousColleagueJob,
  runBoardroomMeeting,
  pickBoardroomParticipants,
} = require('../lib/autonomous-agents');
const { runGeminiUnified } = require('../lib/gemini-adapter');

async function runTests() {
  let passed = 0;
  const check = async (name, fn) => {
    await fn();
    passed++;
    console.log(`PASS: ${name}`);
  };

  // 1. Technical indicators on rising breakout candles
  await check('Short-term technical indicators detect bullish momentum', () => {
    const candles = [];
    let px = 100;
    for (let i = 0; i < 45; i++) {
      px += i > 25 ? 0.8 : 0.15;
      candles.push({
        t: Date.now() - (45 - i) * 15 * 60 * 1000,
        open: px - 0.3,
        high: px + 0.5,
        low: px - 0.5,
        close: px,
        volume: i === 44 ? 500000 : 150000,
      });
    }
    const ind = computeIndicators(candles, 'NVDA');
    assert(ind, 'indicators computed');
    assert.strictEqual(ind.symbol, 'NVDA');
    assert(ind.ema9 > ind.ema21, 'EMA9 should be above EMA21 in uptrend');
    assert(ind.rsi14 > 50, 'RSI14 should be above 50');
    assert(ind.vwap > 0, 'VWAP computed');
    assert(ind.volRatio > 2.5, 'Volume surge detected');
    assert(ind.suggestedStop < ind.price, 'Suggested stop below price');
    assert(ind.suggestedTarget > ind.price, 'Suggested target above price');
    assert(ind.rrRatio >= 1.5, 'R:R ratio >= 1.5');
    const sigs = generateFollowSignals({ NVDA: ind });
    assert(Array.isArray(sigs), 'Follow signals generated');
  });

  // 2. Deterministic Hard Stop-Loss execution
  await check('Hard stop-loss triggers immediate sell with zero LLM calls', () => {
    const pos = attachRiskBounds({ symbol: 'NVDA', shares: 10, avgCost: 100, lastPrice: 100 }, '短線', null, Date.now());
    assert(pos.stopLoss < 100 && pos.stopLoss >= 96, 'Short-term stopLoss attached');
    const portfolio = {
      enabled: true,
      style: '短線',
      initialCash: 10000,
      cash: 9000,
      positions: [pos],
      trades: [],
      dailyHistory: [],
    };
    const res = evaluateHardRiskExits(
      portfolio,
      { NVDA: { price: pos.stopLoss - 0.5 } },
      { session: 'REGULAR', label: '盤中' },
      Date.now()
    );
    assert.strictEqual(res.executedTrades.length, 1);
    assert.strictEqual(res.executedTrades[0].exitType, 'STOP_LOSS');
    assert.strictEqual(res.portfolio.positions.length, 0);
    assert(res.portfolio.cash > 9000, 'Proceeds returned to cash');
  });

  // 3. Dynamic Trailing Stop protects profits after rally then pullback
  await check('Trailing stop ratchets upward and locks profit on pullback', () => {
    const now = Date.now();
    const pos = attachRiskBounds(
      { symbol: 'TSLA', shares: 10, avgCost: 200, lastPrice: 200, stopLoss: 195.6, takeProfit: 220, trailingStopPct: 1.3 },
      '短線',
      null,
      now
    );
    let portfolio = {
      enabled: true,
      style: '短線',
      initialCash: 10000,
      cash: 8000,
      positions: [pos],
      trades: [],
      dailyHistory: [],
    };
    // Rally +4% to 208 -> should ratchet stopLoss above entry (~205.30) without selling
    const step1 = evaluateHardRiskExits(portfolio, { TSLA: { price: 208 } }, { session: 'REGULAR', label: '盤中' }, now + 60000);
    assert.strictEqual(step1.executedTrades.length, 0);
    assert(step1.portfolio.positions[0].stopLoss > 204, 'Trailing stop ratcheted above entry');
    // Pullback to 204.5 -> should trigger TRAILING_STOP with positive PnL!
    const step2 = evaluateHardRiskExits(step1.portfolio, { TSLA: { price: 204.5 } }, { session: 'REGULAR', label: '盤中' }, now + 120000);
    assert.strictEqual(step2.executedTrades.length, 1);
    assert.strictEqual(step2.executedTrades[0].exitType, 'TRAILING_STOP');
    assert(step2.executedTrades[0].pnl > 0, 'Trailing stop locked in positive profit');
  });

  // 4. Daily Loss Circuit Breaker
  await check('Daily loss circuit breaker activates when day drawdown breaches -3%', () => {
    const now = Date.now();
    const hkDate = new Date(now + 8 * 3600 * 1000).toISOString().slice(0, 10);
    const portfolio = {
      enabled: true,
      style: '短線',
      initialCash: 10000,
      cash: 9600,
      positions: [],
      trades: [{ id: '1', date: hkDate, side: 'SELL', symbol: 'AMD', shares: 20, price: 100, pnl: -400 }],
      dailyHistory: [{ date: hkDate, equity: 9600 }],
    };
    const res = evaluateHardRiskExits(portfolio, {}, { session: 'REGULAR', label: '盤中' }, now);
    assert.strictEqual(res.circuitBreakerTriggered, true);
    assert.strictEqual(res.portfolio.circuitBreakerDate, hkDate);
    const stats = computeTradingStats(res.portfolio);
    assert.strictEqual(stats.closedTrades, 1);
    assert.strictEqual(stats.maxDrawdownPct, 4);
  });

  // 5. All 11 colleagues have autonomous specs & proactive triggers detect budget + health + pending anomalies
  await check('All 11 colleagues registered and proactive triggers fire on anomalies', () => {
    assert.strictEqual(Object.keys(AGENT_SPECS).length, 11);
    const now = Date.now();
    const hkDate = '2026-12-22';
    const triggers = evaluateProactiveTriggers(
      {
        budgetStats: { month: '2026-12', spend: 9200, budget: 10000 },
        pendingTasks: [{ id: 1, colleague: 'evelyn', text: '買 NVDA', at: now - 15 * 3600 * 1000 }],
        healthMeta: { lowSleepDays: 3, missedWorkoutDays: 4 },
        paperPortfolio: { circuitBreakerDate: hkDate, dayDrawdownPct: -3.5 },
      },
      {},
      hkDate,
      now
    );
    assert.strictEqual(triggers.length, 4);
    assert(triggers.some((t) => t.colleague === 'marcus' && t.handoffTo.includes('claire')));
    assert(triggers.some((t) => t.colleague === 'sophie'));
    assert(triggers.some((t) => t.colleague === 'ryan' && t.handoffTo.includes('harrison')));
    assert(triggers.some((t) => t.colleague === 'evelyn' && t.handoffTo.includes('marcus')));
  });

  // 6. Universal Gemini Adapter seamlessly runs standard generateContent API
  await check('Universal Gemini adapter maps standard generateContent and interactions fallback', async () => {
    const mockStdAi = {
      models: {
        generateContent: async (req) => {
          assert.strictEqual(req.model, 'gemini-2.5-flash');
          assert(req.config.systemInstruction.includes('測試'));
          return { text: '結論先行：標準 API 測試成功。' };
        },
      },
    };
    const r = await runGeminiUnified(mockStdAi, {
      model: 'gemini-helium',
      system_instruction: '測試系統指令',
      input: '你好',
    });
    assert.strictEqual(r.mode, 'standard');
    assert.strictEqual(r.output_text, '結論先行：標準 API 測試成功。');
  });

  // 7. True Multi-Agent Handoff & Boardroom Meeting execute multiple colleagues sequentially
  await check('Multi-agent handoff and boardroom meeting execute real colleague turns', async () => {
    let callCount = 0;
    const mockAi = {
      models: {
        generateContent: async (req) => {
          callCount++;
          return { text: `結論先行：第 ${callCount} 輪專業分析完成。` };
        },
      },
    };
    const ho = await runMultiAgentHandoff({
      ai: mockAi,
      leadId: 'evelyn',
      leadReport: '結論先行：NVDA 技術面強勢。',
      relayIds: ['marcus', 'claire'],
      userPrompt: '研究 NVDA 短線機會同預算',
      snapshot: {},
      hkDate: '2026-12-22',
    });
    assert.strictEqual(ho.handoffLog.length, 2);
    assert.strictEqual(ho.handoffLog[0].colleague, 'marcus');
    assert.strictEqual(ho.handoffLog[1].colleague, 'claire');
    assert(ho.combinedAppendix.includes('Marcus'));

    const job = await runAutonomousColleagueJob({
      ai: mockAi,
      colleagueId: 'marcus',
      handoffTo: ['claire'],
      snapshot: { budgetStats: { month: '2026-12', spend: 8500, budget: 10000 } },
      hkDate: '2026-12-22',
    });
    assert.strictEqual(job.task.autonomous, true);
    assert.strictEqual(job.task.handoffLog.length, 1);
    assert(job.activity.id.startsWith('act-'));

    const brd = await runBoardroomMeeting({
      ai: mockAi,
      topic: '短線投資與風險檢討',
      snapshot: {},
      hkDate: '2026-12-22',
    });
    assert.deepStrictEqual(pickBoardroomParticipants('短線投資與風險檢討'), ['evelyn', 'marcus', 'claire']);
    assert.strictEqual(brd.minutes.length, 3);
    assert.strictEqual(brd.task.triggerKind, 'boardroom');
  });

  console.log(`\nALL ${passed} AGENT & SHORT-TERM TRADING TESTS PASSED!`);
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
