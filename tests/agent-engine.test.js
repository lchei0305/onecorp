'use strict';

const assert = require('assert');
const {
  calcRsi,
  calcWeekdayHours,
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
const {
  runGeminiUnified,
  buildStandardGenerateParams,
  buildInteractionsParams,
  resetDetectedMode,
} = require('../lib/gemini-adapter');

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
    // Flat closes should return RSI 50 (not false overbought 100)
    assert.strictEqual(calcRsi(new Array(20).fill(100), 14), 50);
  });

  // 2. Deterministic Hard Stop-Loss execution & sync metadata update
  await check('Hard stop-loss triggers immediate sell with zero LLM calls and bumps sync metadata', () => {
    const now = Date.now();
    const pos = attachRiskBounds({ symbol: 'NVDA', shares: 10, avgCost: 100, lastPrice: 100 }, '短線', null, now);
    assert(pos.stopLoss < 100 && pos.stopLoss >= 96, 'Short-term stopLoss attached');
    const portfolio = {
      enabled: true,
      style: '短線',
      initialCash: 10000,
      cash: 9000,
      positions: [pos],
      trades: [],
      dailyHistory: [],
      lastRunMs: now - 60000,
    };
    const res = evaluateHardRiskExits(
      portfolio,
      { NVDA: { price: pos.stopLoss - 0.5 } },
      { session: 'REGULAR', label: '盤中', isTradeable: true },
      now
    );
    assert.strictEqual(res.executedTrades.length, 1);
    assert.strictEqual(res.executedTrades[0].exitType, 'STOP_LOSS');
    assert.strictEqual(res.portfolio.positions.length, 0);
    assert(res.portfolio.cash > 9000, 'Proceeds returned to cash');
    assert.strictEqual(res.portfolio.lastRunMs, now, 'lastRunMs bumped on hard risk exit');
    assert.strictEqual(res.portfolio.dailyHistory.length, 1, 'dailyHistory updated on hard risk exit');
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
    const step1 = evaluateHardRiskExits(portfolio, { TSLA: { price: 208 } }, { session: 'REGULAR', label: '盤中', isTradeable: true }, now + 60000);
    assert.strictEqual(step1.executedTrades.length, 0);
    assert(step1.portfolio.positions[0].stopLoss > 204, 'Trailing stop ratcheted above entry');
    // Pullback to 204.5 -> should trigger TRAILING_STOP with positive PnL!
    const step2 = evaluateHardRiskExits(step1.portfolio, { TSLA: { price: 204.5 } }, { session: 'REGULAR', label: '盤中', isTradeable: true }, now + 120000);
    assert.strictEqual(step2.executedTrades.length, 1);
    assert.strictEqual(step2.executedTrades[0].exitType, 'TRAILING_STOP');
    assert(step2.executedTrades[0].pnl > 0, 'Trailing stop locked in positive profit');
  });

  // 4. Daily Loss Circuit Breaker & same-day entry baseline guard
  await check('Daily loss circuit breaker activates at -3% and ignores pre-entry gap on same-day buys', () => {
    const now = Date.now();
    const hkDate = new Date(now + 8 * 3600 * 1000).toISOString().slice(0, 10);
    // 4a. Buying a stock today at $140 when yesterday prevClose was $155 should NOT trip circuit breaker
    const sameDayPort = {
      enabled: true,
      style: '短線',
      initialCash: 10000,
      cash: 7200,
      positions: [
        attachRiskBounds(
          { symbol: 'NVDA', shares: 20, avgCost: 140, lastPrice: 140, prevClose: 155, openedAtMs: now - 300000 },
          '短線',
          null,
          now
        ),
      ],
      trades: [],
      dailyHistory: [],
    };
    const sameDayRes = evaluateHardRiskExits(sameDayPort, { NVDA: { price: 140 } }, { session: 'REGULAR', label: '盤中', isTradeable: true }, now);
    assert.strictEqual(sameDayRes.circuitBreakerTriggered, false, 'Same-day entry at flat price must not trigger CB');
    assert.strictEqual(sameDayRes.dayDrawdownPct, 0);

    // 4b. Realized -4% loss today triggers circuit breaker
    const portfolio = {
      enabled: true,
      style: '短線',
      initialCash: 10000,
      cash: 9600,
      positions: [],
      trades: [{ id: '1', date: hkDate, side: 'SELL', symbol: 'AMD', shares: 20, price: 100, pnl: -400 }],
      dailyHistory: [{ date: hkDate, equity: 9600 }],
    };
    const res = evaluateHardRiskExits(portfolio, {}, { session: 'REGULAR', label: '盤中', isTradeable: true }, now);
    assert.strictEqual(res.circuitBreakerTriggered, true);
    assert.strictEqual(res.portfolio.circuitBreakerDate, hkDate);
    const stats = computeTradingStats(res.portfolio);
    assert.strictEqual(stats.closedTrades, 1);
    assert.strictEqual(stats.maxDrawdownPct, 4);
  });

  // 5. Weekend hours excluded from short-term TIME_STOP
  await check('Short-term TIME_STOP excludes weekend hours so Friday positions survive to Monday', () => {
    const friMs = Date.parse('2026-12-18T20:00:00Z'); // Friday 20:00 UTC
    const monMs = Date.parse('2026-12-21T14:00:00Z'); // Monday 14:00 UTC (66h wall-clock, only 18h weekday!)
    const wkHrs = calcWeekdayHours(friMs, monMs);
    assert(wkHrs >= 17 && wkHrs <= 19, `Expected ~18 weekday hours, got ${wkHrs}`);
    const pos = attachRiskBounds(
      { symbol: 'MSFT', shares: 10, avgCost: 400, lastPrice: 401, openedAtMs: friMs, maxHoldHours: 36 },
      '短線',
      null,
      friMs
    );
    const res = evaluateHardRiskExits(
      { enabled: true, style: '短線', initialCash: 10000, cash: 6000, positions: [pos], trades: [], dailyHistory: [] },
      { MSFT: { price: 401 } },
      { session: 'PRE', label: '盤前', isTradeable: true },
      monMs
    );
    assert.strictEqual(res.executedTrades.length, 0, 'Friday position must not time-stop on Monday pre-market');
  });

  // 6. All 11 colleagues have autonomous specs & proactive triggers detect budget + health + pending anomalies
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

  // 7. Universal Gemini Adapter uses responseJsonSchema, strips empty enum strings, strips preferLite, and fails over on 429
  await check('Universal Gemini adapter maps responseJsonSchema, fast 3.5-flash-lite & 429 failover', async () => {
    resetDetectedMode();
    const stdParams = buildStandardGenerateParams({
      model: 'gemini-helium',
      system_instruction: '測試',
      input: '你好',
      response_format: {
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            tripType: { type: 'string', enum: ['', 'morning', 'evening'] },
          },
        },
      },
      generation_config: { thinking_level: 'minimal', max_output_tokens: 320 },
    });
    assert.strictEqual(stdParams.model, 'gemini-3.5-flash-lite');
    assert.strictEqual(stdParams.config.maxOutputTokens, 320);
    assert.deepStrictEqual(stdParams.config.thinkingConfig, { thinkingLevel: 'MINIMAL' });
    assert.strictEqual(stdParams.config.responseSchema, undefined, 'Must use responseJsonSchema instead of legacy responseSchema');
    assert.deepStrictEqual(stdParams.config.responseJsonSchema.properties.tripType.enum, ['morning', 'evening']);

    const intParams = buildInteractionsParams({
      model: 'gemini-helium',
      preferLite: true,
      input: '你好',
      generation_config: { thinking_level: 'minimal', max_output_tokens: 320 },
      store: false,
    });
    assert.strictEqual('preferLite' in intParams, false, 'preferLite must be stripped for interactions API');
    assert.deepStrictEqual(intParams.generation_config, { thinking_level: 'minimal' });

    let attempts = 0;
    let interactionsCalled = 0;
    const mockStdAi = {
      models: {
        generateContent: async (req) => {
          attempts++;
          if (attempts === 1 && (req.config.thinkingConfig || req.config.responseJsonSchema)) {
            const e = new Error('schema or thinkingConfig rejected');
            e.status = 400;
            throw e;
          }
          assert.strictEqual(req.config.thinkingConfig, undefined);
          assert.strictEqual(req.config.responseJsonSchema, undefined);
          return { text: '結論先行：標準 API 測試成功。' };
        },
      },
      interactions: {
        create: async () => {
          interactionsCalled++;
          return { output_text: 'should not be called on Render' };
        },
      },
    };
    const r = await runGeminiUnified(mockStdAi, {
      model: 'gemini-helium',
      system_instruction: '測試系統指令',
      input: '你好',
      response_format: { mime_type: 'application/json', schema: { type: 'object', properties: {} } },
      generation_config: { thinking_level: 'minimal', max_output_tokens: 320 },
    });
    assert.strictEqual(interactionsCalled, 0, 'Must not waste an interactions call when standard API is available');
    assert.strictEqual(attempts, 2);
    assert.strictEqual(r.mode, 'standard');
    assert.strictEqual(r.output_text, '結論先行：標準 API 測試成功。');

    // 7b. Verify automatic 429 failover from gemini-3.5-flash-lite -> gemini-2.5-flash-lite with cached cooldown
    resetDetectedMode();
    const seenModels = [];
    const mockQuotaAi = {
      models: {
        generateContent: async (req) => {
          seenModels.push(req.model);
          if (req.model === 'gemini-3.5-flash-lite') {
            const e = new Error('429 Rate limit exceeded for model gemini-3.5-flash-lite. Please retry in 2h10m5s.');
            e.status = 429;
            throw e;
          }
          return { text: `結論先行：由 ${req.model} 自動接棒成功。` };
        },
      },
    };
    const r1 = await runGeminiUnified(mockQuotaAi, { model: 'gemini-helium', input: '測算今日運程' });
    assert.strictEqual(r1.modelUsed, 'gemini-2.5-flash-lite');
    assert.deepStrictEqual(seenModels, ['gemini-3.5-flash-lite', 'gemini-2.5-flash-lite']);
    seenModels.length = 0;
    const r2 = await runGeminiUnified(mockQuotaAi, { model: 'gemini-helium', input: '再測一次' });
    assert.strictEqual(r2.modelUsed, 'gemini-2.5-flash-lite');
    assert.deepStrictEqual(seenModels, ['gemini-2.5-flash-lite']);
  });

  // 8. True Multi-Agent Handoff & Boardroom Meeting execute multiple colleagues sequentially with participant deduplication
  await check('Multi-agent handoff and boardroom meeting execute real colleague turns', async () => {
    resetDetectedMode();
    let callCount = 0;
    const mockAi = {
      models: {
        generateContent: async () => {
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

    // Duplicate & mixed-case explicit participants should be deduplicated
    assert.deepStrictEqual(pickBoardroomParticipants('test', ['EVELYN', 'evelyn', 'marcus', 'invalid']), ['evelyn', 'marcus']);
    assert.deepStrictEqual(pickBoardroomParticipants('短線投資與風險檢討'), ['evelyn', 'marcus', 'claire']);

    const brd = await runBoardroomMeeting({
      ai: mockAi,
      topic: '短線投資與風險檢討',
      snapshot: {},
      hkDate: '2026-12-22',
    });
    assert.strictEqual(brd.minutes.length, 3);
    assert.strictEqual(brd.task.triggerKind, 'boardroom');
  });

  console.log(`\nALL ${passed} AGENT & SHORT-TERM TRADING TESTS PASSED!`);
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
