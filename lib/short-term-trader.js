'use strict';

/**
 * Evelyn Short-Term Trading & Technical Indicator Engine
 * - Free Yahoo Finance intraday (5m/15m) & daily OHLCV candles
 * - Pure-JS EMA9/21, RSI(14), MACD(12,26,9), VWAP, ATR(14), Volume Surge, Support/Resistance
 * - Deterministic Hard Risk Engine (Stop-Loss, Take-Profit, Dynamic Trailing Stop, Time-Stop, Daily Loss Circuit Breaker)
 * - Trading Performance Analytics (Win Rate, Profit Factor, Expectancy, Max Drawdown)
 * - Non-automated Real-Money Follow Signals (respecting Alex's red line)
 */

const SHORT_TERM_DEFAULTS = {
  stopLossPct: 2.2,        // Hard stop-loss -2.2% (or 1.5x ATR)
  takeProfitPct: 4.5,      // Initial take-profit +4.5% (or 2.6x ATR)
  trailingActivatePct: 1.8,// Activate trailing stop once up >= +1.8%
  trailingStopPct: 1.3,    // Trail peak by 1.3%
  maxHoldHours: 36,        // Time-stop for stagnant short-term positions
  dailyLossLimitPct: 3.0,  // Circuit breaker: halt new buys if day PnL <= -3% of equity
  riskPerTradePct: 1.5,    // Max 1.5% account risk per position
  maxSingleRatio: 0.30,    // Max 30% equity per short-term position
  scanCooldownMin: 8,      // Scan every ~8-10 mins during active sessions
};

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function round4(n) {
  return Math.round((Number(n) || 0) * 10000) / 10000;
}

/* ---- Pure-JS Technical Indicator Math ---- */

function calcEmaSeries(values, period) {
  if (!Array.isArray(values) || values.length < period) return [];
  const k = 2 / (period + 1);
  let ema = values.slice(0, period).reduce((s, v) => s + v, 0) / period;
  const out = new Array(period - 1).fill(null);
  out.push(ema);
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    out.push(ema);
  }
  return out;
}

function calcRsi(closes, period = 14) {
  if (!Array.isArray(closes) || closes.length <= period) return null;
  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum -= diff;
  }
  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const g = diff > 0 ? diff : 0;
    const l = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + g) / period;
    avgLoss = (avgLoss * (period - 1) + l) / period;
  }
  if (avgGain === 0 && avgLoss === 0) return 50;
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return round2(100 - 100 / (1 + rs));
}

function calcMacd(closes) {
  if (!Array.isArray(closes) || closes.length < 30) return null;
  const ema12 = calcEmaSeries(closes, 12);
  const ema26 = calcEmaSeries(closes, 26);
  const macdLine = [];
  for (let i = 0; i < closes.length; i++) {
    if (ema12[i] !== null && ema26[i] !== null) {
      macdLine.push(ema12[i] - ema26[i]);
    }
  }
  if (macdLine.length < 10) return null;
  const sigSeries = calcEmaSeries(macdLine, 9);
  const lastIdx = macdLine.length - 1;
  const macdVal = macdLine[lastIdx];
  const sigVal = sigSeries[lastIdx];
  if (sigVal === null || sigVal === undefined) return null;
  const hist = macdVal - sigVal;
  const prevHist =
    lastIdx >= 1 && sigSeries[lastIdx - 1] !== null
      ? macdLine[lastIdx - 1] - sigSeries[lastIdx - 1]
      : hist;
  return {
    macd: round4(macdVal),
    signal: round4(sigVal),
    histogram: round4(hist),
    expanding: hist > prevHist,
    bullishCross: prevHist <= 0 && hist > 0,
    bearishCross: prevHist >= 0 && hist < 0,
  };
}

function calcAtr(candles, period = 14) {
  if (!Array.isArray(candles) || candles.length <= period) return null;
  const trs = [];
  for (let i = 1; i < candles.length; i++) {
    const cur = candles[i];
    const prevClose = candles[i - 1].close;
    const tr = Math.max(
      cur.high - cur.low,
      Math.abs(cur.high - prevClose),
      Math.abs(cur.low - prevClose)
    );
    trs.push(tr);
  }
  if (trs.length < period) return null;
  let atr = trs.slice(0, period).reduce((s, v) => s + v, 0) / period;
  for (let i = period; i < trs.length; i++) {
    atr = (atr * (period - 1) + trs[i]) / period;
  }
  return round4(atr);
}

function calcVwap(candles) {
  if (!Array.isArray(candles) || !candles.length) return null;
  // Use most recent session bars (up to last 78 bars for 5m candles ≈ 1 US trading day)
  const slice = candles.slice(-78);
  let pvSum = 0;
  let vSum = 0;
  for (const c of slice) {
    const vol = Number(c.volume) || 0;
    if (vol <= 0) continue;
    const typical = (c.high + c.low + c.close) / 3;
    pvSum += typical * vol;
    vSum += vol;
  }
  if (vSum <= 0) return null;
  return round2(pvSum / vSum);
}

function computeIndicators(candles, symbol = '') {
  const valid = (Array.isArray(candles) ? candles : []).filter(
    (c) =>
      c &&
      Number.isFinite(c.close) &&
      c.close > 0 &&
      Number.isFinite(c.high) &&
      Number.isFinite(c.low)
  );
  if (valid.length < 15) return null;

  const closes = valid.map((c) => c.close);
  const last = valid[valid.length - 1];
  const price = last.close;

  const ema9Arr = calcEmaSeries(closes, 9);
  const ema21Arr = calcEmaSeries(closes, 21);
  const ema9 = ema9Arr.length ? round2(ema9Arr[ema9Arr.length - 1]) : null;
  const ema21 = ema21Arr.length ? round2(ema21Arr[ema21Arr.length - 1]) : null;
  const prevEma9 = ema9Arr.length >= 2 ? ema9Arr[ema9Arr.length - 2] : null;
  const prevEma21 = ema21Arr.length >= 2 ? ema21Arr[ema21Arr.length - 2] : null;

  const rsi14 = calcRsi(closes, 14);
  const macd = calcMacd(closes);
  const atr14 = calcAtr(valid, 14);
  const atrPct = atr14 && price > 0 ? round2((atr14 / price) * 100) : null;
  const vwap = calcVwap(valid);
  const vwapDiffPct = vwap && vwap > 0 ? round2(((price - vwap) / vwap) * 100) : null;

  // Volume surge vs last 20 bars
  const volSlice = valid.slice(-21, -1).map((c) => Number(c.volume) || 0).filter((v) => v > 0);
  const avgVol = volSlice.length ? volSlice.reduce((s, v) => s + v, 0) / volSlice.length : 0;
  const volRatio = avgVol > 0 && last.volume > 0 ? round2(last.volume / avgVol) : 1.0;

  // Recent 24-bar support & resistance
  const recent = valid.slice(-24);
  const support = round2(Math.min(...recent.map((c) => c.low)));
  const resistance = round2(Math.max(...recent.map((c) => c.high)));
  const rangePosPct =
    resistance > support ? Math.round(((price - support) / (resistance - support)) * 100) : 50;

  // Short-term scoring (0-100) & signal classification
  let score = 50;
  const tags = [];

  if (ema9 && ema21) {
    if (ema9 > ema21) {
      score += 12;
      if (prevEma9 && prevEma21 && prevEma9 <= prevEma21) {
        score += 10;
        tags.push('EMA9上穿EMA21金叉');
      } else {
        tags.push('多頭排列(EMA9>21)');
      }
    } else {
      score -= 12;
      if (prevEma9 && prevEma21 && prevEma9 >= prevEma21) {
        score -= 10;
        tags.push('EMA9跌穿EMA21死叉');
      } else {
        tags.push('空頭排列(EMA9<21)');
      }
    }
  }

  if (vwap && vwap > 0) {
    if (price > vwap) {
      score += 8;
      tags.push(`企穩VWAP上(+${vwapDiffPct}%)`);
    } else {
      score -= 6;
      tags.push(`低於VWAP(${vwapDiffPct}%)`);
    }
  }

  if (rsi14 !== null) {
    if (rsi14 >= 72) {
      score -= 12;
      tags.push(`RSI超買(${rsi14})`);
    } else if (rsi14 <= 30) {
      score += 10;
      tags.push(`RSI超賣反彈區(${rsi14})`);
    } else if (rsi14 >= 45 && rsi14 <= 64) {
      score += 8;
      tags.push(`RSI健康動能(${rsi14})`);
    }
  }

  if (macd) {
    if (macd.bullishCross) {
      score += 12;
      tags.push('MACD轉正突破');
    } else if (macd.bearishCross) {
      score -= 12;
      tags.push('MACD轉負走弱');
    } else if (macd.histogram > 0 && macd.expanding) {
      score += 7;
      tags.push('MACD紅柱放大');
    } else if (macd.histogram < 0 && !macd.expanding) {
      score -= 7;
    }
  }

  if (volRatio >= 1.6) {
    if (ema9 && ema21 && ema9 > ema21 && price >= (vwap || price)) {
      score += 10;
      tags.push(`放量${volRatio}x突破`);
    } else {
      score -= 5;
      tags.push(`放量${volRatio}x波動`);
    }
  }

  score = Math.max(0, Math.min(100, Math.round(score)));

  let signal = 'NEUTRAL';
  let signalLabel = '觀望整理';
  if (score >= 70 && rsi14 !== null && rsi14 < 72) {
    signal = volRatio >= 1.4 || rangePosPct >= 75 ? 'BREAKOUT_LONG' : 'PULLBACK_LONG';
    signalLabel = signal === 'BREAKOUT_LONG' ? '動能突破偏多' : '趨勢回調低吸';
  } else if (rsi14 !== null && rsi14 <= 32 && macd?.expanding) {
    signal = 'OVERSOLD_BOUNCE';
    signalLabel = '超賣反彈機會';
  } else if (rsi14 !== null && rsi14 >= 74) {
    signal = 'OVERBOUGHT_TRIM';
    signalLabel = '超買宜分批止盈';
  } else if (score <= 32) {
    signal = 'MOMENTUM_FADE';
    signalLabel = '動能轉弱避險';
  }

  // ATR-based dynamic stop-loss & take-profit reference
  const stopDist = atr14
    ? Math.max(price * 0.014, Math.min(price * 0.035, atr14 * 1.5))
    : price * (SHORT_TERM_DEFAULTS.stopLossPct / 100);
  const tpDist = Math.max(stopDist * 1.9, price * (SHORT_TERM_DEFAULTS.takeProfitPct / 100));

  const suggestedStop = round2(Math.max(0.01, price - stopDist));
  const suggestedTarget = round2(price + tpDist);
  const rrRatio = stopDist > 0 ? round2(tpDist / stopDist) : 2.0;

  return {
    symbol: String(symbol || '').toUpperCase(),
    price: round2(price),
    barCount: valid.length,
    ema9,
    ema21,
    rsi14,
    macd,
    vwap,
    vwapDiffPct,
    atr14,
    atrPct,
    volRatio,
    support,
    resistance,
    rangePosPct,
    score,
    signal,
    signalLabel,
    tags: tags.slice(0, 4),
    suggestedStop,
    suggestedTarget,
    rrRatio,
  };
}

/* ---- Free Yahoo Finance OHLCV Candle Fetcher (with Failover, 429 Backoff & 3-min TTL Cache) ---- */

const INDICATOR_CACHE_TTL_MS = 3 * 60 * 1000;
const indicatorCache = new Map();
let yahooCooldownUntilMs = 0;

function clearIndicatorCache() {
  indicatorCache.clear();
  yahooCooldownUntilMs = 0;
}

async function fetchYahooCandles(symbol, interval = '15m', range = '5d') {
  const clean = String(symbol || '').trim().toUpperCase();
  if (!/^[A-Z0-9.\-]{1,12}$/.test(clean)) return null;
  if (Date.now() < yahooCooldownUntilMs) return null;

  const hosts = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];
  let rateLimitedCount = 0;

  for (const host of hosts) {
    try {
      const url =
        `https://${host}/v8/finance/chart/${encodeURIComponent(clean)}` +
        `?interval=${encodeURIComponent(interval)}&range=${encodeURIComponent(range)}&includePrePost=true`;
      const r = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OneCorpBot/2.0)' },
        signal: AbortSignal.timeout(8000),
      });
      if (r.status === 429) {
        rateLimitedCount++;
        continue;
      }
      if (!r.ok) continue;
      const j = await r.json().catch(() => null);
      const res = j?.chart?.result?.[0];
      if (!res) return null;
      const ts = Array.isArray(res.timestamp) ? res.timestamp : [];
      const q = res.indicators?.quote?.[0];
      if (!q || !ts.length) return null;
      const candles = [];
      for (let i = 0; i < ts.length; i++) {
        const close = Number(q.close?.[i]);
        const high = Number(q.high?.[i]);
        const low = Number(q.low?.[i]);
        const open = Number(q.open?.[i]);
        const volume = Number(q.volume?.[i]) || 0;
        if (!Number.isFinite(close) || close <= 0) continue;
        candles.push({
          t: ts[i] * 1000,
          open: Number.isFinite(open) && open > 0 ? open : close,
          high: Number.isFinite(high) && high > 0 ? high : close,
          low: Number.isFinite(low) && low > 0 ? low : close,
          close,
          volume,
        });
      }
      return candles.length >= 15 ? candles : null;
    } catch {
      // Try failover host
    }
  }

  if (rateLimitedCount >= hosts.length) {
    yahooCooldownUntilMs = Date.now() + 60 * 1000;
  }
  return null;
}

async function fetchShortTermIndicatorsMap(symbols, { forceRefresh = false } = {}) {
  const list = Array.from(
    new Set((Array.isArray(symbols) ? symbols : []).map((s) => String(s || '').trim().toUpperCase()).filter(Boolean))
  ).slice(0, 8);
  const nowMs = Date.now();
  const out = {};
  const toFetch = [];

  for (const sym of list) {
    const cached = !forceRefresh ? indicatorCache.get(sym) : null;
    if (cached && nowMs - cached.ts < INDICATOR_CACHE_TTL_MS && cached.data) {
      out[sym] = cached.data;
    } else {
      toFetch.push(sym);
    }
  }

  if (toFetch.length) {
    const results = await Promise.allSettled(
      toFetch.map(async (sym) => {
        let candles = await fetchYahooCandles(sym, '15m', '5d');
        let timeframe = '15m';
        if (!candles || candles.length < 20) {
          candles = await fetchYahooCandles(sym, '1d', '3mo');
          timeframe = '1d';
        }
        if (!candles) return null;
        const ind = computeIndicators(candles, sym);
        if (ind) ind.timeframe = timeframe;
        return ind;
      })
    );
    for (const r of results) {
      if (r.status === 'fulfilled' && r.value && r.value.symbol) {
        out[r.value.symbol] = r.value;
        indicatorCache.set(r.value.symbol, { ts: nowMs, data: r.value });
      }
    }
    if (indicatorCache.size > 60) {
      const oldestKeys = Array.from(indicatorCache.entries())
        .sort((a, b) => a[1].ts - b[1].ts)
        .slice(0, indicatorCache.size - 50);
      for (const [k] of oldestKeys) indicatorCache.delete(k);
    }
  }

  return out;
}

/**
 * Counts weekday (Mon–Fri UTC) hours between two timestamps so weekend closures
 * do not falsely trigger short-term TIME_STOP on Monday pre-market.
 */
function calcWeekdayHours(startMs, endMs) {
  if (!(endMs > startMs)) return 0;
  const stepMs = 3600 * 1000;
  // Fast path if <= 24h and neither end is weekend
  const totalHours = (endMs - startMs) / stepMs;
  if (totalHours > 24 * 60) return totalHours; // Cap loop cost for very old positions
  let cursor = startMs;
  let activeMs = 0;
  while (cursor < endMs) {
    const next = Math.min(endMs, cursor + stepMs);
    const day = new Date(cursor).getUTCDay();
    if (day !== 0 && day !== 6) {
      activeMs += next - cursor;
    }
    cursor = next;
  }
  return activeMs / stepMs;
}

/* ---- Deterministic Hard Risk Engine (Zero LLM Cost, Instant Stop/Trailing Execution) ---- */

function attachRiskBounds(position, style, indicator, nowMs = Date.now()) {
  const isShort = style === '短線';
  const entry = Number(position.avgCost) || Number(position.lastPrice) || 1;
  const defaultStopPct = isShort ? SHORT_TERM_DEFAULTS.stopLossPct : style === '進取' ? 5.0 : 4.0;
  const defaultTpPct = isShort ? SHORT_TERM_DEFAULTS.takeProfitPct : style === '進取' ? 12.0 : 9.0;

  let stopLoss = Number(position.stopLoss) || 0;
  let takeProfit = Number(position.takeProfit) || 0;

  if (!(stopLoss > 0)) {
    if (isShort && indicator?.suggestedStop && indicator.suggestedStop < entry && indicator.suggestedStop >= entry * 0.955) {
      stopLoss = indicator.suggestedStop;
    } else {
      stopLoss = round2(entry * (1 - defaultStopPct / 100));
    }
  }
  if (!(takeProfit > 0)) {
    if (isShort && indicator?.suggestedTarget && indicator.suggestedTarget > entry) {
      takeProfit = indicator.suggestedTarget;
    } else {
      takeProfit = round2(entry * (1 + defaultTpPct / 100));
    }
  }

  return {
    ...position,
    stopLoss: round2(stopLoss),
    takeProfit: round2(takeProfit),
    trailingStopPct: Number(position.trailingStopPct) > 0
      ? round2(position.trailingStopPct)
      : (isShort ? SHORT_TERM_DEFAULTS.trailingStopPct : 2.8),
    peakPrice: round2(Math.max(Number(position.peakPrice) || 0, Number(position.lastPrice) || entry, entry)),
    openedAtMs: Number(position.openedAtMs) || nowMs,
    maxHoldHours: Number(position.maxHoldHours) > 0
      ? Number(position.maxHoldHours)
      : (isShort ? SHORT_TERM_DEFAULTS.maxHoldHours : 0),
    strategyTag: position.strategyTag || (isShort ? '短線' : style || '平衡'),
  };
}

/**
 * Evaluates hard Stop-Loss, Take-Profit, Trailing Stop, and Time-Stop rules deterministically.
 * Mutates a cloned portfolio and returns `{ portfolio, executedTrades, circuitBreakerTriggered, dayDrawdownPct }`.
 */
function evaluateHardRiskExits(portfolio, quotes = {}, sessionInfo = {}, nowMs = Date.now()) {
  const p = JSON.parse(JSON.stringify(portfolio || {}));
  p.positions = Array.isArray(p.positions) ? p.positions : [];
  p.trades = Array.isArray(p.trades) ? p.trades : [];
  p.dailyHistory = Array.isArray(p.dailyHistory) ? p.dailyHistory : [];
  const isShort = p.style === '短線';
  const hkDate = new Date(nowMs + 8 * 3600 * 1000).toISOString().slice(0, 10);
  const canTimeStop = sessionInfo?.isTradeable !== false;
  const executedTrades = [];
  const remaining = [];

  for (const rawPos of p.positions) {
    const pos = attachRiskBounds(rawPos, p.style, null, nowMs);
    const q = quotes[pos.symbol];
    const px = Number(q?.price) || Number(pos.lastPrice) || Number(pos.avgCost) || 0;
    if (!(px > 0) || !(Number(pos.shares) > 0)) {
      remaining.push(pos);
      continue;
    }
    pos.lastPrice = round2(px);
    if (px > (Number(pos.peakPrice) || 0)) {
      pos.peakPrice = round2(px);
    }

    const avg = Number(pos.avgCost) || px;
    const retPct = avg > 0 ? ((px - avg) / avg) * 100 : 0;
    const peakRetPct = avg > 0 ? ((pos.peakPrice - avg) / avg) * 100 : 0;
    const trailActivate = isShort ? SHORT_TERM_DEFAULTS.trailingActivatePct : 4.5;
    const trailPct = Number(pos.trailingStopPct) || (isShort ? SHORT_TERM_DEFAULTS.trailingStopPct : 2.8);
    const dynamicTrailFloor = peakRetPct >= trailActivate
      ? round2(pos.peakPrice * (1 - trailPct / 100))
      : 0;

    // Ratchet stop-loss upward when trailing stop activates (protect profit)
    if (dynamicTrailFloor > pos.stopLoss) {
      pos.stopLoss = dynamicTrailFloor;
    }

    let exitReason = '';
    let exitType = '';

    // 1. Hard Stop-Loss or Trailing Stop hit
    if (pos.stopLoss > 0 && px <= pos.stopLoss) {
      const isTrailing = dynamicTrailFloor > 0 && pos.stopLoss >= avg;
      exitType = isTrailing ? 'TRAILING_STOP' : 'STOP_LOSS';
      exitReason = isTrailing
        ? `移動止盈鎖利觸發（高點$${pos.peakPrice.toFixed(2)}回落至$${px.toFixed(2)}，鎖定${retPct >= 0 ? '+' : ''}${retPct.toFixed(1)}%）`
        : `硬性止蝕觸發（跌穿止蝕位$${pos.stopLoss.toFixed(2)}，嚴控虧損${retPct.toFixed(1)}%）`;
    }
    // 2. Hard Take-Profit hit
    else if (pos.takeProfit > 0 && px >= pos.takeProfit) {
      exitType = 'TAKE_PROFIT';
      exitReason = `目標止盈達成（觸及$${pos.takeProfit.toFixed(2)}，獲利+${retPct.toFixed(1)}%）`;
    }
    // 3. Short-term Time-Stop (stale flat trade, weekday hours only, tradeable sessions only)
    else if (
      isShort &&
      canTimeStop &&
      pos.maxHoldHours > 0 &&
      pos.openedAtMs > 0 &&
      calcWeekdayHours(pos.openedAtMs, nowMs) >= pos.maxHoldHours &&
      retPct < 1.2
    ) {
      exitType = 'TIME_STOP';
      exitReason = `短線時間止蝕（交易日持倉逾${pos.maxHoldHours}小時未突破，釋放資金轉戰強勢股）`;
    }

    if (exitReason && p.enabled) {
      const shares = round4(pos.shares);
      const proceeds = round2(shares * px);
      const pnl = round2((px - avg) * shares);
      p.cash = round2((Number(p.cash) || 0) + proceeds);
      const holdHrs = pos.openedAtMs ? round2(Math.max(0.1, (nowMs - pos.openedAtMs) / 3600000)) : null;
      const tr = {
        id: `risk-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
        date: hkDate,
        side: 'SELL',
        symbol: pos.symbol,
        shares,
        price: round2(px),
        reason: exitReason,
        pnl,
        exitType,
        holdHours: holdHrs,
        session: sessionInfo.session || '',
        sessionLabel: sessionInfo.label ? `${sessionInfo.label}·風控` : '自動風控',
      };
      p.trades.unshift(tr);
      executedTrades.push(tr);
    } else {
      remaining.push(pos);
    }
  }

  p.positions = remaining;
  p.trades = p.trades.slice(0, 120);

  // Daily Loss Circuit Breaker check (today realized PnL + open unrealized PnL vs equity)
  const holdingsVal = p.positions.reduce((s, x) => s + (Number(x.shares) || 0) * (Number(x.lastPrice) || Number(x.avgCost) || 0), 0);
  const totalEquity = round2((Number(p.cash) || 0) + holdingsVal);
  const todayRealized = p.trades
    .filter((t) => t.date === hkDate && t.side === 'SELL' && typeof t.pnl === 'number')
    .reduce((s, t) => s + t.pnl, 0);
  const openDayPnl = p.positions.reduce((s, x) => {
    const openedHkDate = Number(x.openedAtMs) > 0
      ? new Date(Number(x.openedAtMs) + 8 * 3600 * 1000).toISOString().slice(0, 10)
      : '';
    // Positions opened today measure intraday PnL from actual entry (avgCost), not yesterday's prevClose
    const baseline = openedHkDate === hkDate
      ? (Number(x.avgCost) || Number(x.lastPrice))
      : (Number(x.prevClose) > 0 ? Number(x.prevClose) : Number(x.avgCost) || Number(x.lastPrice));
    return s + ((Number(x.lastPrice) || baseline) - baseline) * (Number(x.shares) || 0);
  }, 0);
  const dayTotalPnl = round2(todayRealized + openDayPnl);
  const baseEq = totalEquity > 0 ? totalEquity : Number(p.initialCash) || 1;
  const dayDrawdownPct = round2((dayTotalPnl / baseEq) * 100);
  const limitPct = isShort ? SHORT_TERM_DEFAULTS.dailyLossLimitPct : 5.0;
  const circuitBreakerTriggered = dayDrawdownPct <= -limitPct;

  p.circuitBreakerDate = circuitBreakerTriggered ? hkDate : (p.circuitBreakerDate === hkDate ? hkDate : '');
  p.dayDrawdownPct = dayDrawdownPct;

  if (executedTrades.length) {
    p.lastRunMs = Math.max(Number(p.lastRunMs) || 0, nowMs);
    p.lastRunDate = hkDate;
    p.lastSummary = `硬性風控自動平倉 ${executedTrades.map((t) => `${t.symbol}(${t.pnl >= 0 ? '+' : ''}$${t.pnl})`).join('、')}。`.slice(0, 500);
    if (Number(p.initialCash) > 0) {
      const histIdx = p.dailyHistory.findIndex((h) => h && h.date === hkDate);
      if (histIdx >= 0) p.dailyHistory[histIdx].equity = totalEquity;
      else p.dailyHistory.push({ date: hkDate, equity: totalEquity });
      p.dailyHistory = p.dailyHistory.slice(-90);
    }
  }

  return {
    portfolio: p,
    executedTrades,
    circuitBreakerTriggered: p.circuitBreakerDate === hkDate,
    dayDrawdownPct,
    totalEquity,
  };
}

/* ---- Performance Analytics (Win Rate, Profit Factor, Max Drawdown) ---- */

function computeTradingStats(portfolio) {
  const trades = Array.isArray(portfolio?.trades) ? portfolio.trades : [];
  const closed = trades.filter((t) => t && t.side === 'SELL' && typeof t.pnl === 'number');
  const wins = closed.filter((t) => t.pnl > 0);
  const losses = closed.filter((t) => t.pnl < 0);
  const grossWin = round2(wins.reduce((s, t) => s + t.pnl, 0));
  const grossLoss = round2(Math.abs(losses.reduce((s, t) => s + t.pnl, 0)));
  const winRate = closed.length ? Math.round((wins.length / closed.length) * 100) : null;
  const profitFactor = grossLoss > 0 ? round2(grossWin / grossLoss) : (grossWin > 0 ? 9.99 : null);
  const avgWin = wins.length ? round2(grossWin / wins.length) : 0;
  const avgLoss = losses.length ? round2(grossLoss / losses.length) : 0;
  const realizedPnl = round2(closed.reduce((s, t) => s + t.pnl, 0));
  const holdList = closed.map((t) => Number(t.holdHours)).filter((h) => Number.isFinite(h) && h > 0);
  const avgHoldHours = holdList.length ? round2(holdList.reduce((s, h) => s + h, 0) / holdList.length) : null;

  // Max drawdown from dailyHistory
  const hist = Array.isArray(portfolio?.dailyHistory) ? portfolio.dailyHistory : [];
  let peak = Number(portfolio?.initialCash) || 0;
  let maxDdPct = 0;
  for (const h of hist) {
    const eq = Number(h?.equity) || 0;
    if (eq > peak) peak = eq;
    if (peak > 0 && eq > 0) {
      const dd = ((peak - eq) / peak) * 100;
      if (dd > maxDdPct) maxDdPct = dd;
    }
  }

  return {
    totalTrades: trades.length,
    closedTrades: closed.length,
    wins: wins.length,
    losses: losses.length,
    winRate,
    profitFactor,
    avgWin,
    avgLoss,
    realizedPnl,
    avgHoldHours,
    maxDrawdownPct: round2(maxDdPct),
  };
}

/* ---- Non-Automated Follow Signals for Alex (Red-line compliant) ---- */

function generateFollowSignals(indicatorsMap, maxItems = 4) {
  const list = Object.values(indicatorsMap || {})
    .filter((ind) => ind && ind.signal && ind.signal !== 'NEUTRAL')
    .sort((a, b) => Math.abs(b.score - 50) - Math.abs(a.score - 50))
    .slice(0, maxItems);

  return list.map((ind) => ({
    symbol: ind.symbol,
    signal: ind.signal,
    signalLabel: ind.signalLabel,
    score: ind.score,
    price: ind.price,
    suggestedStop: ind.suggestedStop,
    suggestedTarget: ind.suggestedTarget,
    rrRatio: ind.rrRatio,
    rsi14: ind.rsi14,
    vwap: ind.vwap,
    ema9: ind.ema9,
    ema21: ind.ema21,
    volRatio: ind.volRatio,
    tags: ind.tags,
    timeframe: ind.timeframe || '15m',
    note: '只供跟單參考，真錢買賣由老闆親自決定。',
  }));
}

function formatIndicatorsForPrompt(indicatorsMap) {
  const entries = Object.values(indicatorsMap || {});
  if (!entries.length) return '';
  return entries
    .map((ind) => {
      const bits = [
        `${ind.symbol}(${ind.timeframe || '15m'}) 現價$${ind.price}`,
        `評分${ind.score}/100[${ind.signalLabel}]`,
        ind.ema9 && ind.ema21 ? `EMA9=${ind.ema9}/EMA21=${ind.ema21}` : '',
        ind.rsi14 !== null ? `RSI=${ind.rsi14}` : '',
        ind.vwap ? `VWAP=$${ind.vwap}(${ind.vwapDiffPct >= 0 ? '+' : ''}${ind.vwapDiffPct}%)` : '',
        ind.macd ? `MACD柱=${ind.macd.histogram}${ind.macd.expanding ? '↑' : '↓'}` : '',
        `量比=${ind.volRatio}x`,
        `支撐$${ind.support}/阻力$${ind.resistance}`,
        `建議止蝕$${ind.suggestedStop}/目標$${ind.suggestedTarget}(R:R=${ind.rrRatio})`,
      ].filter(Boolean);
      return '- ' + bits.join('｜');
    })
    .join('\n');
}

const EVELYN_SCAN_UNIVERSE = [
  'NVDA', 'AAPL', 'MSFT', 'AMZN', 'GOOGL', 'META', 'TSLA', 'AMD',
  'AVGO', 'MRVL', 'PLTR', 'CRWD', 'NET', 'COIN', 'HOOD', 'SOFI',
  'HIMS', 'APP', 'DUOL', 'RKLB', 'SMCI', 'MU', 'NFLX', 'CRM',
  'UBER', 'QQQ', 'SPY', 'IWM',
];

function pickRotatingScanBatch({ positions = [], watchSymbols = [], batchSize = 12, seedNum = 0 } = {}) {
  const chosen = [];
  const pushUnique = (s) => {
    const clean = String(s || '').trim().toUpperCase();
    if (/^[A-Z0-9.\-]{1,12}$/.test(clean) && !chosen.includes(clean)) chosen.push(clean);
  };
  for (const pos of (Array.isArray(positions) ? positions : [])) pushUnique(pos?.symbol);
  for (const sym of (Array.isArray(watchSymbols) ? watchSymbols : [])) pushUnique(sym);
  const offset = Math.abs(Math.floor(Number(seedNum) || 0)) % EVELYN_SCAN_UNIVERSE.length;
  for (let i = 0; i < EVELYN_SCAN_UNIVERSE.length && chosen.length < batchSize; i++) {
    pushUnique(EVELYN_SCAN_UNIVERSE[(offset + i) % EVELYN_SCAN_UNIVERSE.length]);
  }
  return chosen.slice(0, batchSize);
}

function buildLastScanReport({ indicatorsMap = {}, symbolsScanned = [], executedTrades = [], circuitBreakerActive = false, noTradeReason = '', checkedAt = '' } = {}) {
  const ranked = Object.values(indicatorsMap || {})
    .filter((ind) => ind && ind.symbol)
    .sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0));
  const top = ranked[0] || null;
  const opened = Array.isArray(executedTrades) && executedTrades.some((t) => t && t.side === 'BUY');
  let reason = String(noTradeReason || '').trim();
  if (!reason && !opened) {
    if (circuitBreakerActive) reason = '已觸發單日虧損熔斷，今日暫停新開倉。';
    else if (!ranked.length) reason = '未能取得有效 K 線技術數據，今輪唔強行開倉。';
    else if (top && top.score < 70) reason = `最高分 ${top.symbol} 只有 ${top.score}/100（低過 70 分突破門檻），繼續觀望。`;
    else if (top && top.rsi14 !== null && top.rsi14 >= 72) reason = `最高分 ${top.symbol} RSI 達 ${top.rsi14}（超買），唔追高。`;
    else reason = '綜合風險回報與倉位上限評估後維持觀望。';
  }
  return {
    scannedAt: checkedAt || new Date().toLocaleTimeString('zh-HK', { timeZone: 'Asia/Hong_Kong', hour12: false }),
    scannedCount: Math.max(Array.isArray(symbolsScanned) ? symbolsScanned.length : 0, ranked.length),
    symbolsScanned: Array.isArray(symbolsScanned) ? symbolsScanned.slice(0, 16) : ranked.map((x) => x.symbol).slice(0, 16),
    topCandidate: top ? {
      symbol: top.symbol,
      score: top.score,
      price: top.price,
      signal: top.signal,
      signalLabel: top.signalLabel,
      rsi14: top.rsi14,
      suggestedStop: top.suggestedStop,
      suggestedTarget: top.suggestedTarget,
    } : null,
    opened,
    noTradeReason: opened ? '' : reason,
  };
}

module.exports = {
  SHORT_TERM_DEFAULTS,
  EVELYN_SCAN_UNIVERSE,
  pickRotatingScanBatch,
  buildLastScanReport,
  calcEmaSeries,
  calcRsi,
  calcMacd,
  calcAtr,
  calcVwap,
  calcWeekdayHours,
  computeIndicators,
  clearIndicatorCache,
  fetchYahooCandles,
  fetchShortTermIndicatorsMap,
  attachRiskBounds,
  evaluateHardRiskExits,
  computeTradingStats,
  generateFollowSignals,
  formatIndicatorsForPrompt,
};
