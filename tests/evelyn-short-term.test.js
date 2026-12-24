'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const {
  getUsMarketSession,
  mergeFinnhubHolidays,
  clearDynamicHolidays,
} = require('../lib/us-market-calendar');
const {
  createFinnhubLimiter,
  clearMarketDataCaches,
  fetchVerifiedQuotesBatch,
  fetchSessionCandles,
  getMarketDataDiagnostics,
} = require('../lib/market-data');
const {
  hydrateEvelynState,
  persistEvelynState,
  claimTickIdempotency,
  hasSignalBeenProcessed,
  markSignalProcessed,
  resetStoreStateForTests,
} = require('../lib/evelyn-store');
const {
  MAX_CONCURRENT_POSITIONS,
  SESSION_PROFILES,
  getSessionProfile,
  getRecommendedScanIntervalMin,
  attachRiskBounds,
  evaluateHardRiskExits,
  computeSessionIndicators,
  computeOperatorSizing,
  evaluateMarcusRiskApproval,
  computeTradingStats,
  runDeterministicShortTermCycle,
  runBacktestNoLookAhead,
} = require('../lib/short-term-trader');

function makeRisingCandles(count = 45, { startPrice = 100, step = 0.7, session = 'REGULAR', baseMs = Date.parse('2026-12-22T15:00:00Z'), volBase = 150000, volLast = 500000 } = {}) {
  const out = [];
  let px = startPrice;
  for (let i = 0; i < count; i++) {
    px += i > 20 ? step : step * 0.2;
    out.push({
      t: baseMs + i * 5 * 60 * 1000,
      open: px - 0.25,
      high: px + 0.45,
      low: px - 0.45,
      close: px,
      volume: i === count - 1 ? volLast : volBase,
      barSession: session,
    });
  }
  return out;
}

function makeFlatCandles(count = 45, price = 100, session = 'REGULAR', baseMs = Date.parse('2026-12-22T15:00:00Z')) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const jitter = i % 2 === 0 ? 0.12 : -0.12;
    const c = price + jitter;
    out.push({
      t: baseMs + i * 5 * 60 * 1000,
      open: price - jitter,
      high: price + 0.25,
      low: price - 0.25,
      close: c,
      volume: 100000,
      barSession: session,
    });
  }
  return out;
}

async function runTests() {
  let passed = 0;
  const check = async (name, fn) => {
    resetStoreStateForTests();
    clearDynamicHolidays();
    const detail = await fn();
    passed++;
    console.log(`PASS [${name}]${detail ? ': ' + detail : ''}`);
  };

  // 1. 4 US sessions in EST (winter) and EDT (summer)
  await check('4 US sessions EST & EDT DST', () => {
    // Winter EST (UTC-5): 2026-12-22 Tue
    const estOvernight = getUsMarketSession(Date.parse('2026-12-22T07:30:00Z')); // 02:30 EST
    const estPre = getUsMarketSession(Date.parse('2026-12-22T12:00:00Z'));       // 07:00 EST
    const estReg = getUsMarketSession(Date.parse('2026-12-22T16:00:00Z'));       // 11:00 EST
    const estAfter = getUsMarketSession(Date.parse('2026-12-22T22:00:00Z'));     // 17:00 EST
    assert.strictEqual(estOvernight.session, 'OVERNIGHT');
    assert.strictEqual(estPre.session, 'PRE');
    assert.strictEqual(estReg.session, 'REGULAR');
    assert.strictEqual(estAfter.session, 'AFTER');
    assert.strictEqual(estReg.tzName, 'EST');

    // Summer EDT (UTC-4): 2026-07-15 Wed
    const edtOvernight = getUsMarketSession(Date.parse('2026-07-15T06:30:00Z')); // 02:30 EDT
    const edtPre = getUsMarketSession(Date.parse('2026-07-15T11:00:00Z'));       // 07:00 EDT
    const edtReg = getUsMarketSession(Date.parse('2026-07-15T15:00:00Z'));       // 11:00 EDT
    const edtAfter = getUsMarketSession(Date.parse('2026-07-15T21:00:00Z'));     // 17:00 EDT
    assert.strictEqual(edtOvernight.session, 'OVERNIGHT');
    assert.strictEqual(edtPre.session, 'PRE');
    assert.strictEqual(edtReg.session, 'REGULAR');
    assert.strictEqual(edtAfter.session, 'AFTER');
    assert.strictEqual(edtReg.tzName, 'EDT');
    return `EST(${estOvernight.etTime}/${estReg.etTime}) EDT(${edtPre.etTime}/${edtAfter.etTime})`;
  });

  // 2. 20:00-21:00 ET maintenance pause
  await check('20:00-21:00 ET PAUSE', () => {
    const pause = getUsMarketSession(Date.parse('2026-12-23T01:30:00Z')); // Tue 20:30 EST
    assert.strictEqual(pause.session, 'PAUSE');
    assert.strictEqual(pause.isTradeable, false);
    assert.strictEqual(pause.isPause, true);
    const res = runDeterministicShortTermCycle({
      portfolio: { enabled: true, style: '短線', initialCash: 10000, cash: 10000, positions: [], trades: [], dailyHistory: [] },
      quotes: {},
      indicatorsMap: {},
      sessionInfo: pause,
      nowMs: Date.parse('2026-12-23T01:30:00Z'),
    });
    assert.strictEqual(res.executedTrades.length, 0);
    assert(res.scanReport.noTradeReason.includes('暫停'), `Unexpected reason: ${res.scanReport.noTradeReason}`);
    return `${pause.etTime} -> ${pause.session}, isTradeable=${pause.isTradeable}, reason="${res.scanReport.noTradeReason}"`;
  });

  // 3. US Holidays, Early Close, and Holiday Eve no overnight
  await check('Holidays, early close & holiday-eve no overnight', () => {
    const xmas = getUsMarketSession(Date.parse('2026-12-25T16:00:00Z')); // Fri 11:00 EST
    const ny27 = getUsMarketSession(Date.parse('2027-01-01T16:00:00Z')); // Fri 11:00 EST
    assert.strictEqual(xmas.session, 'HOLIDAY');
    assert.strictEqual(xmas.isTradeable, false);
    assert.strictEqual(ny27.session, 'HOLIDAY');
    assert.strictEqual(ny27.isTradeable, false);

    // 2026-12-24 Christmas Eve early close: Regular ends 13:00 EST (18:00Z), After ends 17:00 EST (22:00Z)
    const eveReg = getUsMarketSession(Date.parse('2026-12-24T17:30:00Z'));   // 12:30 EST -> REGULAR
    const eveAfter = getUsMarketSession(Date.parse('2026-12-24T18:30:00Z')); // 13:30 EST -> AFTER
    const evePause = getUsMarketSession(Date.parse('2026-12-24T22:30:00Z')); // 17:30 EST -> PAUSE
    const eveNight = getUsMarketSession(Date.parse('2026-12-25T02:30:00Z')); // Thu 21:30 EST -> HOLIDAY_EVE (no overnight)
    assert.strictEqual(eveReg.session, 'REGULAR');
    assert.strictEqual(eveReg.isEarlyClose, true);
    assert.strictEqual(eveAfter.session, 'AFTER');
    assert.strictEqual(evePause.session, 'PAUSE');
    assert.strictEqual(eveNight.session, 'HOLIDAY_EVE');
    assert.strictEqual(eveNight.isTradeable, false);

    // Dynamic Finnhub holiday overlay
    const merged = mergeFinnhubHolidays([{ atDate: '2026-12-29', eventName: 'Test Special Closure', tradingHour: '' }]);
    assert.strictEqual(merged, 1);
    const dyn = getUsMarketSession(Date.parse('2026-12-29T16:00:00Z'));
    assert.strictEqual(dyn.session, 'HOLIDAY');
    return `12-24(12:30=${eveReg.session},13:30=${eveAfter.session},21:30=${eveNight.session}) 12-25=${xmas.session} 01-01=${ny27.session}`;
  });

  // 4. Overnight tradingDate rollover across midnight
  await check('Overnight tradingDate rollover', () => {
    const sunNight = getUsMarketSession(Date.parse('2026-12-21T02:30:00Z')); // Sun 2026-12-20 21:30 EST
    const monEarly = getUsMarketSession(Date.parse('2026-12-21T07:30:00Z')); // Mon 2026-12-21 02:30 EST
    const friNight = getUsMarketSession(Date.parse('2026-12-19T02:30:00Z')); // Fri 2026-12-18 21:30 EST
    assert.strictEqual(sunNight.session, 'OVERNIGHT');
    assert.strictEqual(sunNight.tradingDate, '2026-12-21');
    assert.strictEqual(monEarly.session, 'OVERNIGHT');
    assert.strictEqual(monEarly.tradingDate, '2026-12-21');
    assert.strictEqual(friNight.session, 'WEEKEND');
    assert.strictEqual(friNight.isTradeable, false);
    return `Sun21:30->${sunNight.tradingDate}, Mon02:30->${monEarly.tradingDate}, Fri21:30->${friNight.session}`;
  });

  // 5. Below-threshold score does not open position & reports topCandidates + reason
  await check('Below-threshold score stays flat', () => {
    const nowMs = Date.parse('2026-12-22T16:00:00Z');
    const sess = getUsMarketSession(nowMs);
    const flatInd = computeSessionIndicators(makeFlatCandles(45, 100, 'REGULAR'), 'AMD', sess);
    assert(flatInd && flatInd.score < getSessionProfile('REGULAR').minScore, `Expected score < 72, got ${flatInd?.score}`);
    const res = runDeterministicShortTermCycle({
      portfolio: { enabled: true, style: '短線', initialCash: 10000, cash: 10000, positions: [], trades: [], dailyHistory: [] },
      quotes: { AMD: { symbol: 'AMD', price: 100.1, bid: 100.05, ask: 100.12, spreadPct: 0.07, hasBidAsk: true, hasLiveTrade: true, stale: false, quoteTimeMs: nowMs, source: 'Finnhub' } },
      indicatorsMap: { AMD: flatInd },
      screenerReport: { universeCount: 150, passedFilterCount: 12, finalists: ['AMD'], screenerSource: 'Yahoo Screener' },
      sessionInfo: sess,
      nowMs,
    });
    assert.strictEqual(res.executedTrades.length, 0);
    assert.strictEqual(res.scanReport.opened, false);
    assert.strictEqual(res.scanReport.topCandidates.length, 1);
    assert(res.scanReport.noTradeReason.length > 0);
    return `AMD score=${flatInd.score}, opened=false, reason="${res.scanReport.noTradeReason}"`;
  });

  // 6. Qualifying score opens once with dynamic sizing + Marcus + Claire + fee/slippage
  await check('Qualifying score opens once with Trio notice & friction', () => {
    const nowMs = Date.parse('2026-12-22T16:00:00Z');
    const sess = getUsMarketSession(nowMs);
    const bullInd = computeSessionIndicators(
      makeRisingCandles(45, { startPrice: 100, step: 0.55, session: 'REGULAR', volBase: 150000, volLast: 450000 }),
      'NVDA',
      sess,
      { headline: 'NVDA raises quarterly guidance on strong demand', source: 'Reuters' }
    );
    assert(bullInd && bullInd.score >= 72, `Expected bullish score >= 72, got ${bullInd?.score}`);
    // Ensure RSI is not overbought for entry test
    const testInd = { ...bullInd, rsi14: 60, score: Math.max(bullInd.score, 80) };
    const px = testInd.price;
    const res = runDeterministicShortTermCycle({
      portfolio: { enabled: true, style: '短線', initialCash: 10000, cash: 10000, positions: [], trades: [], dailyHistory: [] },
      quotes: {
        NVDA: {
          symbol: 'NVDA',
          price: px,
          bid: Math.round((px - 0.02) * 100) / 100,
          ask: Math.round((px + 0.02) * 100) / 100,
          spreadPct: 0.04,
          hasBidAsk: true,
          hasLiveTrade: true,
          stale: false,
          quoteTimeMs: nowMs,
          source: 'Alpaca IEX+Finnhub',
        },
      },
      indicatorsMap: { NVDA: testInd },
      screenerReport: { universeCount: 220, passedFilterCount: 14, finalists: ['NVDA'], screenerSource: 'Yahoo Screener' },
      sessionInfo: sess,
      hasSignalFn: (k, ttl) => hasSignalBeenProcessed(k, ttl, nowMs),
      markSignalFn: (k, ts) => markSignalProcessed(k, ts),
      nowMs,
    });
    assert.strictEqual(res.executedTrades.length, 1);
    const tr = res.executedTrades[0];
    assert.strictEqual(tr.side, 'BUY');
    assert.strictEqual(tr.symbol, 'NVDA');
    assert(tr.feeUsd > 0, 'Commission fee charged');
    assert(tr.slippageUsd >= 0 && tr.price >= px, 'Conservative buy slippage applied');
    assert(tr.notionalUsd <= 10000 * SESSION_PROFILES.REGULAR.maxPosPct * 1.05, 'Within 15% Regular cap');
    assert(tr.marcusNote && tr.marcusNote.includes('最壞虧損'), 'Marcus note attached');
    assert(tr.claireSummary && tr.claireSummary.includes('虛擬倉，真錢由你自己決定'), 'Claire disclaimer attached');
    return `BUY NVDA ${tr.shares}@$${tr.price} (raw $${tr.rawPrice}, fee $${tr.feeUsd}, slip $${tr.slippageUsd}, score=${testInd.score})`;
  });

  // 7. Tick idempotency, per-session dedupe & cross-session dedupe (PRE -> REGULAR)
  await check('Tick & cross-session signal idempotency', () => {
    const nowMs = Date.parse('2026-12-22T14:29:00Z'); // Tue 09:29 EST (PRE)
    const preSess = getUsMarketSession(nowMs);
    const regMs = Date.parse('2026-12-22T14:31:00Z'); // Tue 09:31 EST (REGULAR, 2 min later)
    const regSess = getUsMarketSession(regMs);
    assert.strictEqual(preSess.session, 'PRE');
    assert.strictEqual(regSess.session, 'REGULAR');

    assert.strictEqual(claimTickIdempotency('tick:2026-12-22:PRE:100', 240000, nowMs), true);
    assert.strictEqual(claimTickIdempotency('tick:2026-12-22:PRE:100', 240000, nowMs + 5000), false);

    const ind = { symbol: 'AAPL', score: 85, rsi14: 58, signal: 'BREAKOUT_LONG', signalLabel: '動能突破偏多', atr14: 1.5, tags: ['EMA9金叉'] };
    const mkQ = (t) => ({ AAPL: { symbol: 'AAPL', price: 200, bid: 199.95, ask: 200.05, spreadPct: 0.05, hasBidAsk: true, hasLiveTrade: true, stale: false, quoteTimeMs: t, source: 'Alpaca IEX' } });
    const port = { enabled: true, style: '短線', initialCash: 10000, cash: 10000, positions: [], trades: [], dailyHistory: [] };

    const first = runDeterministicShortTermCycle({
      portfolio: port,
      quotes: mkQ(nowMs),
      indicatorsMap: { AAPL: ind },
      sessionInfo: preSess,
      hasSignalFn: (k, ttl) => hasSignalBeenProcessed(k, ttl, nowMs),
      markSignalFn: (k, ts) => markSignalProcessed(k, ts),
      nowMs,
    });
    assert.strictEqual(first.executedTrades.length, 1);

    // Same signal 2 min later across PRE->REGULAR boundary (even with position cleared) must be blocked by crossSigKey
    const second = runDeterministicShortTermCycle({
      portfolio: port,
      quotes: mkQ(regMs),
      indicatorsMap: { AAPL: ind },
      sessionInfo: regSess,
      hasSignalFn: (k, ttl) => hasSignalBeenProcessed(k, ttl, regMs),
      markSignalFn: (k, ts) => markSignalProcessed(k, ts),
      nowMs: regMs,
    });
    assert.strictEqual(second.executedTrades.length, 0);
    assert(second.scanReport.noTradeReason.includes('跨時段'), `Expected cross-session block, got "${second.scanReport.noTradeReason}"`);
    return `first=1 BUY(PRE), second=0 BUY(REGULAR), reason="${second.scanReport.noTradeReason}"`;
  });

  // 8. Wide bid/ask spread rejected in PRE / AFTER / OVERNIGHT
  await check('Wide spread rejected by Marcus in extended sessions', () => {
    for (const [sessCode, spreadPct] of [['PRE', 0.85], ['AFTER', 0.75], ['OVERNIGHT', 1.1]]) {
      const prof = getSessionProfile(sessCode);
      const sizing = computeOperatorSizing({ equity: 10000, cash: 10000, price: 100, stopLoss: 98, score: 85, profile: prof });
      const checkRes = evaluateMarcusRiskApproval({
        portfolio: { cash: 10000, positions: [] },
        candidate: { symbol: 'PLTR' },
        quote: { price: 100, bid: 99.5, ask: 100.35, spreadPct, hasBidAsk: true, hasLiveTrade: true, stale: false, indicativeOnly: false },
        sizing,
        sessionInfo: { session: sessCode, label: prof.label },
        profile: prof,
        circuitBreakerActive: false,
      });
      assert.strictEqual(checkRes.approved, false);
      assert(checkRes.reasons.some((r) => r.includes('買賣差價')), `Expected spread rejection for ${sessCode}`);
    }
    return 'PRE(0.85%>0.5%), AFTER(0.75%>0.5%), OVERNIGHT(1.1%>0.6%) all rejected';
  });

  // 9. Stale & indicativeOnly quotes rejected for entries and skip false exits
  await check('Stale & indicativeOnly quote protection', () => {
    const nowMs = Date.parse('2026-12-22T07:30:00Z'); // Overnight
    const sess = getUsMarketSession(nowMs);
    const pos = attachRiskBounds({ symbol: 'NVDA', shares: 5, avgCost: 140, lastPrice: 140, stopLoss: 136 }, '短線', null, nowMs);
    const port = { enabled: true, style: '短線', initialCash: 10000, cash: 9300, positions: [pos], trades: [], dailyHistory: [] };

    // Stale crash quote ($100) must NOT falsely trigger stop-loss
    const staleExit = evaluateHardRiskExits(
      port,
      { NVDA: { price: 100, stale: true, quoteTimeMs: nowMs - 600000, source: 'Yahoo' } },
      sess,
      nowMs
    );
    assert.strictEqual(staleExit.executedTrades.length, 0);
    assert.strictEqual(staleExit.portfolio.positions.length, 1);

    // indicativeOnly quote must be rejected for new entry
    const indCheck = evaluateMarcusRiskApproval({
      portfolio: { cash: 10000, positions: [] },
      candidate: { symbol: 'NVDA' },
      quote: { price: 140, indicativeOnly: true, hasLiveTrade: false, stale: false, rejectReason: '未接 Alpaca 夜盤' },
      sizing: { shares: 3, notionalUsd: 420, worstCaseLossUsd: 12 },
      sessionInfo: sess,
      profile: getSessionProfile('OVERNIGHT'),
      circuitBreakerActive: false,
    });
    assert.strictEqual(indCheck.approved, false);
    return `staleExit=0, indicativeEntryApproved=${indCheck.approved}`;
  });

  // 10. Hard stop-loss, trailing stop, take-profit, and time-stop (zero LLM)
  await check('Hard stop, trailing stop, take-profit & time-stop', () => {
    const t0 = Date.parse('2026-12-21T15:00:00Z');
    const sess = getUsMarketSession(t0);
    const mkPort = (pos) => ({ enabled: true, style: '短線', initialCash: 10000, cash: 8000, positions: [pos], trades: [], dailyHistory: [] });

    const sl = evaluateHardRiskExits(
      mkPort(attachRiskBounds({ symbol: 'A', shares: 10, avgCost: 100, lastPrice: 100, stopLoss: 97, takeProfit: 106 }, '短線', null, t0)),
      { A: { price: 96.95, quoteTimeMs: t0 } },
      sess,
      t0
    );
    assert.strictEqual(sl.executedTrades[0]?.exitType, 'STOP_LOSS');

    const tr1 = evaluateHardRiskExits(
      mkPort(attachRiskBounds({ symbol: 'B', shares: 10, avgCost: 100, lastPrice: 100, stopLoss: 97, takeProfit: 112, trailingStopPct: 1.3 }, '短線', null, t0)),
      { B: { price: 104, quoteTimeMs: t0 } },
      sess,
      t0 + 60000
    );
    const tr2 = evaluateHardRiskExits(tr1.portfolio, { B: { price: 102.5, quoteTimeMs: t0 + 120000 } }, sess, t0 + 120000);
    assert.strictEqual(tr2.executedTrades[0]?.exitType, 'TRAILING_STOP');

    const tp = evaluateHardRiskExits(
      mkPort(attachRiskBounds({ symbol: 'C', shares: 10, avgCost: 100, lastPrice: 100, stopLoss: 97, takeProfit: 105 }, '短線', null, t0)),
      { C: { price: 105.2, quoteTimeMs: t0 } },
      sess,
      t0
    );
    assert.strictEqual(tp.executedTrades[0]?.exitType, 'TAKE_PROFIT');

    const tLate = t0 + 30 * 3600 * 1000;
    const ts = evaluateHardRiskExits(
      mkPort(attachRiskBounds({ symbol: 'D', shares: 10, avgCost: 100, lastPrice: 100.3, stopLoss: 97, takeProfit: 106, maxHoldHours: 24 }, '短線', null, t0)),
      { D: { price: 100.3, quoteTimeMs: tLate } },
      getUsMarketSession(tLate),
      tLate
    );
    assert.strictEqual(ts.executedTrades[0]?.exitType, 'TIME_STOP');
    return 'STOP_LOSS, TRAILING_STOP, TAKE_PROFIT, TIME_STOP all fired';
  });

  // 11. Gap-through-stop fills at lower live price + slippage (never ideal stop)
  await check('Gap-through-stop slippage & flag', () => {
    const nowMs = Date.parse('2026-12-22T22:00:00Z'); // After-hours
    const sess = getUsMarketSession(nowMs);
    const pos = attachRiskBounds({ symbol: 'META', shares: 5, avgCost: 500, lastPrice: 500, stopLoss: 490 }, '短線', null, nowMs);
    const res = evaluateHardRiskExits(
      { enabled: true, style: '短線', initialCash: 10000, cash: 7500, positions: [pos], trades: [], dailyHistory: [] },
      { META: { price: 472, hasLiveTrade: true, quoteTimeMs: nowMs, source: 'Alpaca IEX' } },
      { ...sess, applyFriction: true },
      nowMs
    );
    assert.strictEqual(res.executedTrades.length, 1);
    const tr = res.executedTrades[0];
    assert.strictEqual(tr.gapThroughStop, true);
    assert(tr.price < 472, `Expected fill below gap price $472 after after-hours slippage, got $${tr.price}`);
    assert(tr.feeUsd > 0 && tr.slippageUsd > 0);
    return `stop=$490, gapQuote=$472 -> fill=$${tr.price} (fee $${tr.feeUsd}, slip $${tr.slippageUsd}, gapThroughStop=true)`;
  });

  // 12. -3% US-trading-day circuit breaker holds across overnight midnight
  await check('-3% CB holds across overnight midnight', () => {
    const sunMs = Date.parse('2026-12-21T02:30:00Z'); // Sun 21:30 EST -> tradingDate 2026-12-21
    const monMs = Date.parse('2026-12-21T07:30:00Z'); // Mon 02:30 EST -> tradingDate 2026-12-21
    const sunSess = getUsMarketSession(sunMs);
    const monSess = getUsMarketSession(monMs);
    assert.strictEqual(sunSess.tradingDate, monSess.tradingDate);

    // Even legacy style='平衡' must enforce -3% CB consistently
    const port = {
      enabled: true,
      style: '平衡',
      initialCash: 10000,
      cash: 9650,
      positions: [],
      trades: [{ id: 't1', date: '2026-12-21', tradingDate: '2026-12-21', side: 'SELL', symbol: 'TSLA', shares: 10, price: 200, pnl: -350, session: 'OVERNIGHT' }],
      dailyHistory: [{ date: '2026-12-21', equity: 9650 }],
    };
    const res1 = evaluateHardRiskExits(port, {}, sunSess, sunMs);
    assert.strictEqual(res1.circuitBreakerTriggered, true);
    assert.strictEqual(res1.portfolio.circuitBreakerDate, '2026-12-21');

    const res2 = runDeterministicShortTermCycle({
      portfolio: res1.portfolio,
      quotes: { NVDA: { symbol: 'NVDA', price: 140, bid: 139.9, ask: 140.1, spreadPct: 0.14, hasBidAsk: true, hasLiveTrade: true, stale: false, quoteTimeMs: monMs } },
      indicatorsMap: { NVDA: { symbol: 'NVDA', score: 90, rsi14: 58, signal: 'BREAKOUT_LONG', signalLabel: '突破', atr14: 1.5 } },
      sessionInfo: monSess,
      nowMs: monMs,
    });
    assert.strictEqual(res2.executedTrades.length, 0);
    assert(res2.scanReport.noTradeReason.includes('熔斷'));
    return `tradingDate=${monSess.tradingDate}, drawdown=${res1.dayDrawdownPct}%, CB blocked Monday 02:30 entry`;
  });

  // 13. API failure / empty quotes fails closed
  await check('API failure / empty quotes fails closed', () => {
    const nowMs = Date.parse('2026-12-22T16:00:00Z');
    const sess = getUsMarketSession(nowMs);
    const pos = attachRiskBounds({ symbol: 'MSFT', shares: 5, avgCost: 420, lastPrice: 420, stopLoss: 410 }, '短線', null, nowMs);
    const res = runDeterministicShortTermCycle({
      portfolio: { enabled: true, style: '短線', initialCash: 10000, cash: 7900, positions: [pos], trades: [], dailyHistory: [] },
      quotes: {},
      indicatorsMap: {},
      sessionInfo: sess,
      nowMs,
    });
    assert.strictEqual(res.executedTrades.length, 0);
    assert.strictEqual(res.portfolio.positions.length, 1);
    assert.strictEqual(res.portfolio.positions[0].lastPrice, 420);
    return `positions preserved (MSFT@$420), trades=0, reason="${res.scanReport.noTradeReason}"`;
  });

  // 14. Persistence round-trip & sanitizePaperPortfolio top-level key count === 25 (<= 40)
  await check('Persistence round-trip & Firestore key limit', async () => {
    const mem = { 'reminders.json': { events: [], duties: [], commuteAlerts: [], sent: {} } };
    const readJson = (k, d) => (mem[k] ? JSON.parse(JSON.stringify(mem[k])) : d);
    const writeJson = (k, v) => { mem[k] = JSON.parse(JSON.stringify(v)); };

    const samplePaper = { enabled: true, style: '短線', initialCash: 10000, cash: 8600, positions: [{ symbol: 'NVDA', shares: 10, avgCost: 140, lastPrice: 142 }], trades: [], dailyHistory: [], lastRunMs: Date.now() };
    await persistEvelynState(samplePaper, readJson, writeJson);
    resetStoreStateForTests();
    const hyd = await hydrateEvelynState(readJson, writeJson);
    assert.strictEqual(hyd.paperPortfolio?.positions?.[0]?.symbol, 'NVDA');

    // Extract sanitizePaperPortfolio from server.js without starting Express
    const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
    const start = srv.indexOf('function sanitizePaperPortfolio(raw) {');
    const end = srv.indexOf('let evelynPaperRunning = false;');
    assert(start > 0 && end > start, 'sanitizePaperPortfolio block located');
    const sandbox = { SHORT_TERM_DEFAULTS: { stopLossPct: 2.2, takeProfitPct: 4.5, trailingStopPct: 1.3, maxHoldHours: 24 } };
    vm.runInNewContext(srv.slice(start, end), sandbox);
    const sanitized = sandbox.sanitizePaperPortfolio(samplePaper);
    const keyCount = Object.keys(sanitized).length;
    assert(keyCount <= 40, `Expected <= 40 keys, got ${keyCount}`);
    assert.strictEqual(keyCount, 25, `Expected 25 keys, got ${keyCount}`);
    return `local hydrate kept NVDA; sanitizePaperPortfolio keys=${keyCount}/40`;
  });

  // 15. Look-ahead-free historical backtest (tagged BACKTEST) & per-session stats warning
  await check('Look-ahead-free backtest & session stats', () => {
    const candles = makeRisingCandles(60, { startPrice: 100, step: 0.4, session: 'REGULAR' });
    const bt = runBacktestNoLookAhead(candles, 'SPY', { initialCash: 10000, session: 'REGULAR' });
    assert.strictEqual(bt.mode, 'BACKTEST');
    assert(bt.label.includes('無未來數據偏差'));
    assert.strictEqual(bt.barsTested, 60 - 26);

    const stats = computeTradingStats({
      initialCash: 10000,
      trades: [
        { side: 'SELL', pnl: 120, session: 'REGULAR', holdHours: 4 },
        { side: 'SELL', pnl: -50, session: 'PRE', holdHours: 2 },
      ],
      dailyHistory: [{ date: '2026-12-21', equity: 10120 }, { date: '2026-12-22', equity: 10070 }],
    });
    assert.strictEqual(stats.bySession.REGULAR.closedTrades, 1);
    assert.strictEqual(stats.bySession.PRE.closedTrades, 1);
    assert(stats.sampleWarning.includes('樣本不足'));
    return `mode=${bt.mode}, bars=${bt.barsTested}, finalEq=$${bt.finalEquity}, sampleWarning="${stats.sampleWarning.slice(0, 18)}..."`;
  });

  // 16. Finnhub 45/min sliding limiter + 429 cooldown + session-separated indicators
  await check('Finnhub 45/min limiter & session VWAP isolation', () => {
    const lim = createFinnhubLimiter({ maxPerMinute: 45, windowMs: 60000 });
    const t0 = 1000000;
    for (let i = 0; i < 45; i++) assert.strictEqual(lim.consume(t0 + i * 100), true);
    assert.strictEqual(lim.consume(t0 + 5000), false, '46th call within 60s must be blocked');
    assert.strictEqual(lim.consume(t0 + 60100), true, 'Allowed after window slides');
    lim.markRateLimited(t0 + 61000, 65000);
    assert.strictEqual(lim.consume(t0 + 90000), false, 'Blocked during 429 cooldown');
    assert.strictEqual(lim.consume(t0 + 127000), true, 'Allowed after 429 cooldown');

    // Extended session bars with 0 volume must NOT compute fake VWAP from REGULAR bars
    const regBars = makeRisingCandles(20, { startPrice: 100, step: 0.2, session: 'REGULAR', volBase: 200000, volLast: 200000 });
    const preBars = makeRisingCandles(10, { startPrice: 105, step: 0.1, session: 'PRE', volBase: 0, volLast: 0 });
    const indPre = computeSessionIndicators([...regBars, ...preBars], 'NVDA', { session: 'PRE' });
    assert.strictEqual(indPre.sessionVolVerified, false);
    assert.strictEqual(indPre.vwap, null);
    assert.strictEqual(indPre.volRatio, null);
    return `limiter blocked #46 + cooled 65s on 429; PRE 0-vol VWAP=null, maxPos=${MAX_CONCURRENT_POSITIONS}`;
  });

  // 17. Reset clears old 6/3 positions & stale PRE Alpaca falls back honestly to Yahoo
  await check('Reset clears old 6/3 positions & stale PRE Alpaca fallback', async () => {
    const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
    const start = srv.indexOf('function mergePaperPortfoliosSafe(');
    const end = srv.indexOf('function shouldEvelynAutoTrade(');
    assert(start > 0 && end > start, 'mergePaperPortfoliosSafe block located');
    const sandbox = {};
    vm.runInNewContext(srv.slice(start, end), sandbox);

    const oldRunMs = Date.now() - 60000;
    const old6PosServer = {
      enabled: true,
      style: '平衡',
      initialCash: 30000,
      cash: 5000,
      positions: ['QQQ', 'GOOGL', 'MSFT', 'NVDA', 'AAPL', 'META'].map((sym) => ({ symbol: sym, shares: 5, avgCost: 100, lastPrice: 100 })),
      trades: [{ id: 'old1', side: 'BUY', symbol: 'QQQ' }],
      lastRunMs: oldRunMs,
    };
    const reset0PosClient = {
      enabled: true,
      style: '短線',
      initialCash: 10000,
      cash: 10000,
      positions: [],
      trades: [],
      lastRunMs: oldRunMs - 1000, // Even if client clock lagged, forceReset must win and stamp >= Date.now()
    };
    const resetRes = sandbox.mergePaperPortfoliosSafe(old6PosServer, reset0PosClient, true);
    assert.strictEqual(resetRes.serverNewer, false);
    assert.strictEqual(resetRes.merged.positions.length, 0);
    assert(resetRes.merged.lastRunMs > oldRunMs, 'lastRunMs bumped strictly newer than old server snapshot');

    // Follow-up non-reset sync must NOT resurrect old 6 positions
    const followUp = sandbox.mergePaperPortfoliosSafe(resetRes.merged, resetRes.merged, false);
    assert.strictEqual(followUp.merged.positions.length, 0);

    // Stale yesterday Alpaca trade in PRE (06:25 EST) falls back to fresh Yahoo pre-market bar
    const prevKey = process.env.ALPACA_API_KEY;
    const prevSecret = process.env.ALPACA_SECRET_KEY;
    clearMarketDataCaches();
    try {
      process.env.ALPACA_API_KEY = 'PK_TEST_KEY';
      process.env.ALPACA_SECRET_KEY = 'TEST_SECRET';
      const nowMs = Date.parse('2026-12-23T11:25:00Z'); // 06:25 EST (PRE)
      const preSess = getUsMarketSession(nowMs);
      assert.strictEqual(preSess.session, 'PRE');
      const staleTradeIso = new Date(nowMs - 14 * 3600 * 1000).toISOString();
      const freshBarSec = Math.floor((nowMs - 60 * 1000) / 1000);
      const mockFetch = async (url) => {
        if (String(url).includes('data.alpaca.markets')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              QQQ: {
                latestTrade: { p: 681.34, t: staleTradeIso, s: 10 },
                latestQuote: { bp: 681.0, ap: 681.8, t: staleTradeIso },
                prevDailyBar: { c: 681.34 },
              },
            }),
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            chart: {
              result: [{
                meta: { previousClose: 681.34, chartPreviousClose: 681.34 },
                timestamp: [freshBarSec],
                indicators: { quote: [{ open: [669.5], high: [669.8], low: [669.4], close: [669.64], volume: [0] }] },
              }],
            },
          }),
        };
      };
      const quotes = await fetchVerifiedQuotesBatch(['QQQ'], preSess, { fetchImpl: mockFetch, nowMs });
      assert.strictEqual(quotes.QQQ.price, 669.64);
      assert.strictEqual(quotes.QQQ.indicativeOnly, true);
      assert.strictEqual(quotes.QQQ.stale, false);
      assert.strictEqual(getMarketDataDiagnostics().alpacaLastStatus, 'stale_prev_day');
      return `reset 6->0 (lastRunMs>${oldRunMs}), PRE QQQ=$${quotes.QQQ.price} indicativeOnly=true alpacaLastStatus=stale_prev_day`;
    } finally {
      if (prevKey === undefined) delete process.env.ALPACA_API_KEY;
      else process.env.ALPACA_API_KEY = prevKey;
      if (prevSecret === undefined) delete process.env.ALPACA_SECRET_KEY;
      else process.env.ALPACA_SECRET_KEY = prevSecret;
      clearMarketDataCaches();
    }
  });

  // 18. Fast short-term scan intervals, nextScanMinutes, Alpaca 1Min bars & intra-minute stop exit
  await check('Fast 1m REGULAR / 5m PRE-AFTER intervals, 1Min bars & 30s stop exit', async () => {
    assert.strictEqual(getRecommendedScanIntervalMin('REGULAR', true), 1);
    assert.strictEqual(getRecommendedScanIntervalMin('PRE', true), 5);
    assert.strictEqual(getRecommendedScanIntervalMin('AFTER', true), 5);
    assert.strictEqual(getRecommendedScanIntervalMin('OVERNIGHT', true), 15);
    assert.strictEqual(getRecommendedScanIntervalMin('REGULAR', false), 5);
    assert.strictEqual(getRecommendedScanIntervalMin('PRE', false), 15);

    const nowMs = Date.parse('2026-12-22T15:00:00Z');
    const regSess = getUsMarketSession(nowMs);
    const cyc = runDeterministicShortTermCycle({
      portfolio: { cash: 10000, initialCash: 10000, positions: [], trades: [], dailyHistory: [], style: '短線' },
      quotes: {},
      indicatorsMap: {},
      screenerReport: { universeCount: 0, passedFilterCount: 0, finalists: [], screenerSource: 'test' },
      sessionInfo: regSess,
      nextScanMinutes: 1,
      nowMs,
    });
    assert.strictEqual(cyc.portfolio.lastScanReport.nextScanAtMs, nowMs + 60000);

    const prevKey = process.env.ALPACA_API_KEY;
    const prevSecret = process.env.ALPACA_SECRET_KEY;
    try {
      process.env.ALPACA_API_KEY = 'test-key';
      process.env.ALPACA_SECRET_KEY = 'test-secret';
      clearMarketDataCaches();
      const requestedUrls = [];
      const mock1mFetch = async (url) => {
        requestedUrls.push(String(url));
        const bars = Array.from({ length: 18 }, (_, i) => ({
          t: new Date(nowMs - (18 - i) * 60000).toISOString(),
          o: 100 + i * 0.1,
          h: 100.2 + i * 0.1,
          l: 99.9 + i * 0.1,
          c: 100.1 + i * 0.1,
          v: 5000 + i * 100,
        }));
        return { ok: true, status: 200, json: async () => ({ bars: { AAPL: bars } }) };
      };
      const c1m = await fetchSessionCandles('AAPL', regSess, { fetchImpl: mock1mFetch, preferOneMin: true });
      assert.ok(requestedUrls[0].includes('timeframe=1Min'), `Expected timeframe=1Min, got ${requestedUrls[0]}`);
      assert.strictEqual(c1m[0].source, 'Alpaca IEX 1m');

      // Fallback when Alpaca 1Min returns fewer than 15 bars
      clearMarketDataCaches();
      const fallbackUrls = [];
      const mockFallbackFetch = async (url) => {
        const u = String(url);
        fallbackUrls.push(u);
        if (u.includes('timeframe=1Min')) {
          return { ok: true, status: 200, json: async () => ({ bars: { MSFT: [{ t: new Date(nowMs).toISOString(), o: 1, h: 1, l: 1, c: 1, v: 1 }] } }) };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            chart: {
              result: [{
                meta: { previousClose: 400 },
                timestamp: Array.from({ length: 20 }, (_, i) => Math.floor((nowMs - (20 - i) * 300000) / 1000)),
                indicators: { quote: [{ open: Array(20).fill(400), high: Array(20).fill(401), low: Array(20).fill(399), close: Array(20).fill(400.5), volume: Array(20).fill(10000) }] },
              }],
            },
          }),
        };
      };
      const fbBars = await fetchSessionCandles('MSFT', regSess, { fetchImpl: mockFallbackFetch, preferOneMin: true });
      assert.ok(fallbackUrls.some((u) => u.includes('timeframe=1Min')) && fallbackUrls.some((u) => u.includes('finance.yahoo.com')));
      assert.strictEqual(fbBars.length, 20);
    } finally {
      if (prevKey === undefined) delete process.env.ALPACA_API_KEY;
      else process.env.ALPACA_API_KEY = prevKey;
      if (prevSecret === undefined) delete process.env.ALPACA_SECRET_KEY;
      else process.env.ALPACA_SECRET_KEY = prevSecret;
      clearMarketDataCaches();
    }

    // Intra-minute fast stop-loss exit fires immediately on a fresh 30s quote
    const fastExit = evaluateHardRiskExits(
      {
        enabled: true,
        cash: 8500,
        initialCash: 10000,
        style: '短線',
        positions: [{ symbol: 'NVDA', shares: 10, avgCost: 150, stopLoss: 147, takeProfit: 158, lastPrice: 150, openedAtMs: nowMs - 30000 }],
        trades: [],
        dailyHistory: [],
      },
      { NVDA: { price: 146.5, bid: 146.4, ask: 146.6, quoteTimeMs: nowMs - 2000, stale: false, source: 'Alpaca IEX' } },
      { ...regSess, applyFriction: true },
      nowMs
    );
    assert.strictEqual(fastExit.executedTrades.length, 1);
    assert.strictEqual(fastExit.executedTrades[0].exitType, 'STOP_LOSS');
    return 'REG+Alpaca=1m, PRE/AFTER=5m, 1Min->Yahoo fallback ok, 30s STOP_LOSS fired';
  });

  // 19. All 4 styles (短線/穩健/平衡/進取) have distinct parameters, no TIME_STOP outside 短線, and trailing floor >= +0.6%
  await check('All 4 trading styles differentiated & trailing profit lock >= +0.6%', () => {
    const nowMs = Date.parse('2026-12-22T16:00:00Z');
    const sess = getUsMarketSession(nowMs);
    const ind = { symbol: 'AMD', score: 85, rsi14: 58, signal: 'BREAKOUT_LONG', signalLabel: '動能突破偏多', atr14: 0, tags: ['EMA9金叉'] };
    const q = { AMD: { symbol: 'AMD', price: 100, bid: 99.98, ask: 100.02, spreadPct: 0.04, hasBidAsk: true, hasLiveTrade: true, stale: false, quoteTimeMs: nowMs, source: 'Alpaca IEX' } };
    const opened = {};
    for (const style of ['短線', '穩健', '平衡', '進取']) {
      const res = runDeterministicShortTermCycle({
        portfolio: { enabled: true, style, initialCash: 10000, cash: 10000, positions: [], trades: [], dailyHistory: [] },
        quotes: q,
        indicatorsMap: { AMD: ind },
        sessionInfo: sess,
        nowMs,
      });
      assert.strictEqual(res.executedTrades.length, 1, `${style} should open`);
      opened[style] = { pos: res.portfolio.positions[0], tr: res.executedTrades[0] };
    }
    assert(opened['短線'].pos.stopLoss > opened['穩健'].pos.stopLoss, '短線 tighter stop than 穩健');
    assert(opened['穩健'].pos.stopLoss > opened['平衡'].pos.stopLoss, '穩健 tighter stop than 平衡');
    assert(opened['平衡'].pos.stopLoss > opened['進取'].pos.stopLoss, '平衡 tighter stop than 進取');
    assert(opened['短線'].pos.takeProfit < opened['穩健'].pos.takeProfit, '短線 smaller TP than 穩健');
    assert(opened['穩健'].pos.takeProfit < opened['平衡'].pos.takeProfit, '穩健 smaller TP than 平衡');
    assert(opened['平衡'].pos.takeProfit < opened['進取'].pos.takeProfit, '平衡 smaller TP than 進取');
    assert(opened['短線'].pos.trailingStopPct < opened['穩健'].pos.trailingStopPct);
    assert(opened['穩健'].pos.trailingStopPct < opened['平衡'].pos.trailingStopPct);
    assert(opened['平衡'].pos.trailingStopPct < opened['進取'].pos.trailingStopPct);
    assert(opened['短線'].tr.sessionLabel.includes('短炒') && opened['穩健'].tr.sessionLabel.includes('穩健'));
    assert(opened['平衡'].tr.sessionLabel.includes('平衡') && opened['進取'].tr.sessionLabel.includes('進取'));
    assert(opened['穩健'].tr.notionalUsd < opened['短線'].tr.notionalUsd, '穩健 uses smaller sizing than 短線');
    assert.strictEqual(opened['穩健'].pos.maxHoldHours, 0);
    assert.strictEqual(opened['平衡'].pos.maxHoldHours, 0);
    assert.strictEqual(opened['進取'].pos.maxHoldHours, 0);
    assert(opened['短線'].pos.maxHoldHours > 0);

    // Non-short styles must NOT trigger TIME_STOP even after 48 weekday hours
    const tLate = nowMs + 72 * 3600 * 1000;
    for (const style of ['穩健', '平衡', '進取']) {
      const checkTime = evaluateHardRiskExits(
        { enabled: true, style, initialCash: 10000, cash: 8500, positions: [{ symbol: 'AMD', shares: 10, avgCost: 100, lastPrice: 100.2, stopLoss: 94, takeProfit: 115, openedAtMs: nowMs, maxHoldHours: 24 }], trades: [], dailyHistory: [] },
        { AMD: { price: 100.2, quoteTimeMs: tLate } },
        getUsMarketSession(tLate),
        tLate
      );
      assert.strictEqual(checkTime.executedTrades.length, 0, `${style} must ignore TIME_STOP`);
    }

    // Trailing stop profit floor >= avg * 1.006 once peak hits +2.4% (prevents net-loss trailing lock)
    const trStep = evaluateHardRiskExits(
      { enabled: true, style: '短線', initialCash: 10000, cash: 8500, positions: [{ symbol: 'METC', shares: 100, avgCost: 7.22, lastPrice: 7.22, stopLoss: 7.05, takeProfit: 7.8, trailingStopPct: 1.8, openedAtMs: nowMs, entryFeeUsd: 0.29 }], trades: [], dailyHistory: [] },
      { METC: { price: 7.40, bid: 7.39, ask: 7.41, hasLiveTrade: true, quoteTimeMs: nowMs, source: 'Alpaca IEX' } },
      { ...sess, applyFriction: true },
      nowMs + 60000
    );
    const ratchetedStop = trStep.portfolio.positions[0].stopLoss;
    assert(ratchetedStop >= Math.round(7.22 * 1.006 * 100) / 100, `Expected floor >= 7.26, got ${ratchetedStop}`);
    const trExit = evaluateHardRiskExits(
      trStep.portfolio,
      { METC: { price: ratchetedStop, bid: ratchetedStop, ask: ratchetedStop + 0.01, hasLiveTrade: true, quoteTimeMs: nowMs + 120000, source: 'Alpaca IEX' } },
      { ...sess, applyFriction: true },
      nowMs + 120000
    );
    assert.strictEqual(trExit.executedTrades[0]?.exitType, 'TRAILING_STOP');
    assert(trExit.executedTrades[0].pnl > 0, `Expected positive net PnL after friction, got ${trExit.executedTrades[0].pnl}`);
    return `4 styles distinct, trailFloor=$${ratchetedStop} -> netPnL=+$${trExit.executedTrades[0].pnl}`;
  });

  // 20. Real multi-wave scalping cooldown (win 10m vs loss 20m) & BUY pnl:null
  await check('Multi-wave win re-entry vs anti-whipsaw loss cooldown & BUY pnl:null', () => {
    const t0 = Date.parse('2026-12-22T15:00:00Z');
    const sess = getUsMarketSession(t0);
    const indA = { symbol: 'NVDA', score: 84, rsi14: 58, signal: 'BREAKOUT_LONG', signalLabel: '動能突破偏多', atr14: 2.0, tags: ['突破'] };
    const indB = { symbol: 'NVDA', score: 84, rsi14: 58, signal: 'PULLBACK_LONG', signalLabel: '回調低吸', atr14: 2.0, tags: ['回踩'] };
    const mkQ = (ms) => ({ NVDA: { symbol: 'NVDA', price: 140, bid: 139.98, ask: 140.02, spreadPct: 0.03, hasBidAsk: true, hasLiveTrade: true, stale: false, quoteTimeMs: ms, source: 'Alpaca IEX' } });

    // After winning exit: blocked at +5m, ALLOWED at +11m (even with same signal)
    const winPort = {
      enabled: true, style: '短線', initialCash: 10000, cash: 10000, positions: [], dailyHistory: [],
      trades: [{ id: `risk-${t0}-NVDA-TAKE_PROFIT`, atMs: t0, date: '2026-12-22', tradingDate: '2026-12-22', side: 'SELL', symbol: 'NVDA', shares: 10, price: 140, pnl: 25, exitType: 'TAKE_PROFIT' }],
    };
    const winBlocked = runDeterministicShortTermCycle({ portfolio: winPort, quotes: mkQ(t0 + 5 * 60000), indicatorsMap: { NVDA: indA }, sessionInfo: sess, hasSignalFn: () => true, nowMs: t0 + 5 * 60000 });
    assert.strictEqual(winBlocked.executedTrades.length, 0);
    assert(winBlocked.scanReport.noTradeReason.includes('剛平倉短暫冷卻中'));
    const winAllowed = runDeterministicShortTermCycle({ portfolio: winPort, quotes: mkQ(t0 + 11 * 60000), indicatorsMap: { NVDA: indA }, sessionInfo: sess, hasSignalFn: () => true, nowMs: t0 + 11 * 60000 });
    assert.strictEqual(winAllowed.executedTrades.length, 1);
    assert.strictEqual(winAllowed.executedTrades[0].pnl, null);
    assert.strictEqual(winAllowed.executedTrades[0].atMs, t0 + 11 * 60000);

    // After losing stop-out: blocked at +15m even if signal changed, ALLOWED at +21m
    const lossPort = {
      enabled: true, style: '短線', initialCash: 10000, cash: 10000, positions: [], dailyHistory: [],
      trades: [{ id: `risk-${t0}-NVDA-STOP_LOSS`, atMs: t0, date: '2026-12-22', tradingDate: '2026-12-22', side: 'SELL', symbol: 'NVDA', shares: 10, price: 136, pnl: -8.08, exitType: 'STOP_LOSS' }],
    };
    const lossBlocked = runDeterministicShortTermCycle({ portfolio: lossPort, quotes: mkQ(t0 + 15 * 60000), indicatorsMap: { NVDA: indB }, sessionInfo: sess, nowMs: t0 + 15 * 60000 });
    assert.strictEqual(lossBlocked.executedTrades.length, 0);
    assert(lossBlocked.scanReport.noTradeReason.includes('剛止蝕防震盪冷卻中'));
    const lossAllowed = runDeterministicShortTermCycle({ portfolio: lossPort, quotes: mkQ(t0 + 21 * 60000), indicatorsMap: { NVDA: indB }, sessionInfo: sess, nowMs: t0 + 21 * 60000 });
    assert.strictEqual(lossAllowed.executedTrades.length, 1);

    // Verify sanitizePaperPortfolio preserves null pnl for BUY and numeric pnl for SELL
    const serverSrc = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
    const sanMatch = serverSrc.match(/function sanitizePaperPortfolio\(raw\)\s*\{[\s\S]*?\n\}/);
    assert(sanMatch, 'Found sanitizePaperPortfolio in server.js');
    const sanCtx = vm.createContext({ Math, Number, String, Array, Boolean, Object, Date });
    vm.runInContext(sanMatch[0], sanCtx);
    const sanitized = sanCtx.sanitizePaperPortfolio({
      initialCash: 10000,
      cash: 8500,
      style: '短線',
      positions: [],
      trades: [
        { id: `buy-${t0}-NVDA-REGULAR`, atMs: t0, date: '2026-12-22', side: 'BUY', symbol: 'NVDA', shares: 5, price: 140, pnl: null },
        { id: `risk-${t0}-NVDA-STOP_LOSS`, atMs: t0, date: '2026-12-22', side: 'SELL', symbol: 'NVDA', shares: 5, price: 138, pnl: -8.08 },
      ],
    });
    assert.strictEqual(sanitized.trades[0].pnl, null, 'BUY pnl must stay null (not coerce to 0)');
    assert.strictEqual(sanitized.trades[0].atMs, t0, 'atMs preserved');
    assert.strictEqual(sanitized.trades[1].pnl, -8.08, 'SELL pnl preserved');
    return 'win(+11m re-enter ok), loss(+15m blocked/+21m ok), BUY pnl=null';
  });

  console.log(`\nALL evelyn-short-term tests PASSED (${passed}/20)`);
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
