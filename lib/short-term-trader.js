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
  trailingActivatePct: 2.4,// Activate trailing stop once up >= +2.4% (covers fees+slippage buffer)
  trailingStopPct: 1.2,    // Trail peak by 1.2%
  maxHoldHours: 36,        // Time-stop for stagnant short-term positions
  dailyLossLimitPct: 3.0,  // Circuit breaker: halt new buys if day PnL <= -3% of equity
  riskPerTradePct: 1.5,    // Max 1.5% account risk per position
  maxSingleRatio: 0.30,    // Max 30% equity per short-term position
  scanCooldownMin: 8,      // Scan every ~8-10 mins during active sessions
};

const STYLE_PROFILES = {
  短線: {
    style: '短線',
    label: '短炒',
    stopMinPct: 1.4,
    stopMaxPct: 3.2,
    defaultStopPct: 2.2,
    tpMinPct: 4.0,
    defaultTpPct: 4.5,
    rrMult: 1.9,
    trailingActivatePct: 2.4,
    trailingStopPct: 1.2,
    useTimeStop: true,
    defaultMaxHoldHours: 24,
    scoreDelta: 0,
    sizeMult: 1.0,
    riskMult: 1.0,
    winCooldownMin: 10,
    lossCooldownMin: 20,
  },
  穩健: {
    style: '穩健',
    label: '穩健',
    stopMinPct: 2.5,
    stopMaxPct: 4.0,
    defaultStopPct: 3.2,
    tpMinPct: 6.5,
    defaultTpPct: 7.5,
    rrMult: 2.0,
    trailingActivatePct: 3.5,
    trailingStopPct: 1.8,
    useTimeStop: false,
    defaultMaxHoldHours: 0,
    scoreDelta: 4,
    sizeMult: 0.7,
    riskMult: 0.75,
    winCooldownMin: 30,
    lossCooldownMin: 60,
  },
  平衡: {
    style: '平衡',
    label: '平衡',
    stopMinPct: 3.0,
    stopMaxPct: 4.5,
    defaultStopPct: 4.0,
    tpMinPct: 9.0,
    defaultTpPct: 9.0,
    rrMult: 2.2,
    trailingActivatePct: 4.5,
    trailingStopPct: 2.5,
    useTimeStop: false,
    defaultMaxHoldHours: 0,
    scoreDelta: 0,
    sizeMult: 0.88,
    riskMult: 0.9,
    winCooldownMin: 20,
    lossCooldownMin: 45,
  },
  進取: {
    style: '進取',
    label: '進取',
    stopMinPct: 3.5,
    stopMaxPct: 5.5,
    defaultStopPct: 5.0,
    tpMinPct: 12.0,
    defaultTpPct: 12.0,
    rrMult: 2.3,
    trailingActivatePct: 5.0,
    trailingStopPct: 2.8,
    useTimeStop: false,
    defaultMaxHoldHours: 0,
    scoreDelta: -2,
    sizeMult: 1.0,
    riskMult: 1.0,
    winCooldownMin: 15,
    lossCooldownMin: 30,
  },
};

function getStyleProfile(style) {
  return STYLE_PROFILES[String(style || '')] || STYLE_PROFILES['短線'];
}

function extractTradeTimestampMs(trade) {
  if (!trade || typeof trade !== 'object') return 0;
  const direct = Number(trade.atMs);
  if (Number.isFinite(direct) && direct > 0) return direct;
  const m = String(trade.id || '').match(/(?:risk|buy)-(\d{13})-/);
  return m ? Number(m[1]) : 0;
}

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
  const sp = getStyleProfile(style);
  const isShort = sp.style === '短線';
  const entry = Number(position.avgCost) || Number(position.lastPrice) || 1;
  const defaultStopPct = sp.defaultStopPct;
  const defaultTpPct = sp.defaultTpPct;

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
      : sp.trailingStopPct,
    peakPrice: round2(Math.max(Number(position.peakPrice) || 0, Number(position.lastPrice) || entry, entry)),
    openedAtMs: Number(position.openedAtMs) || nowMs,
    maxHoldHours: sp.useTimeStop
      ? (Number(position.maxHoldHours) > 0 ? Number(position.maxHoldHours) : SHORT_TERM_DEFAULTS.maxHoldHours)
      : 0,
    strategyTag: position.strategyTag || sp.style,
  };
}

const MAX_CONCURRENT_POSITIONS = 3;
const DAILY_CIRCUIT_BREAKER_PCT = 3.0;

const SESSION_PROFILES = {
  REGULAR: {
    session: 'REGULAR',
    label: '正常盤',
    maxPosPct: 0.15,
    maxRiskPct: 0.010,
    minScore: 72,
    minPrice: 5,
    minAvgVol: 500000,
    minDollarVol: 5000000,
    maxSpreadPct: 0.25,
    maxQuoteAgeSec: 180,
    slippageBps: 4,
    feeBps: 4,
    maxHoldHours: 24,
    extendedWarning: '',
  },
  PRE: {
    session: 'PRE',
    label: '盤前',
    maxPosPct: 0.08,
    maxRiskPct: 0.006,
    minScore: 78,
    minPrice: 8,
    minAvgVol: 1000000,
    minDollarVol: 10000000,
    maxSpreadPct: 0.50,
    maxQuoteAgeSec: 120,
    slippageBps: 15,
    feeBps: 5,
    maxHoldHours: 16,
    extendedWarning: '盤前流動性偏低、買賣差價較闊，只作虛擬參考，唔好盲跟。',
  },
  AFTER: {
    session: 'AFTER',
    label: '盤後',
    maxPosPct: 0.08,
    maxRiskPct: 0.006,
    minScore: 78,
    minPrice: 8,
    minAvgVol: 1000000,
    minDollarVol: 10000000,
    maxSpreadPct: 0.50,
    maxQuoteAgeSec: 120,
    slippageBps: 15,
    feeBps: 5,
    maxHoldHours: 16,
    extendedWarning: '盤後流動性偏低、波動及跳空風險較高，唔好照跟。',
  },
  OVERNIGHT: {
    session: 'OVERNIGHT',
    label: '夜盤',
    maxPosPct: 0.05,
    maxRiskPct: 0.004,
    minScore: 82,
    minPrice: 10,
    minAvgVol: 2000000,
    minDollarVol: 20000000,
    maxSpreadPct: 0.60,
    maxQuoteAgeSec: 180,
    slippageBps: 25,
    feeBps: 5,
    maxHoldHours: 12,
    extendedWarning: '夜盤流動性極薄、買賣差價闊，止蝕有機會跳空成交，唔好照跟。',
  },
};

function getSessionProfile(session) {
  return SESSION_PROFILES[String(session || '').toUpperCase()] || SESSION_PROFILES.REGULAR;
}

function getRecommendedScanIntervalMin(session, alpacaEnabled = false) {
  const s = String(session || '').toUpperCase();
  if (s === 'REGULAR') return alpacaEnabled ? 1 : 5;
  if (s === 'PRE' || s === 'AFTER') return alpacaEnabled ? 5 : 15;
  return 15;
}

function calcExecutionFill({ side, price, bid, ask, session = 'REGULAR', profile = null } = {}) {
  const prof = profile || getSessionProfile(session);
  const rawPx = Number(price) || 0;
  if (!(rawPx > 0)) return { rawPrice: 0, effectivePrice: 0, slippageBps: 0, slippagePerShare: 0, feeRate: 0 };
  const hasBA = Number(bid) > 0 && Number(ask) >= Number(bid);
  const slipFrac = (Number(prof.slippageBps) || 0) / 10000;
  const feeRate = (Number(prof.feeBps) || 0) / 10000;
  let basePx = rawPx;
  if (hasBA) {
    // Buy conservatively near ask, sell conservatively near bid
    basePx = side === 'BUY' ? Math.max(rawPx, Number(ask)) : Math.min(rawPx, Number(bid));
  }
  const effectivePrice = side === 'BUY'
    ? round4(basePx * (1 + slipFrac))
    : round4(Math.max(0.01, basePx * (1 - slipFrac)));
  return {
    rawPrice: round2(rawPx),
    effectivePrice: round2(effectivePrice),
    slippageBps: Number(prof.slippageBps) || 0,
    slippagePerShare: round4(Math.abs(effectivePrice - rawPx)),
    feeRate,
  };
}

/**
 * Evaluates hard Stop-Loss, Take-Profit, Trailing Stop, and Time-Stop rules deterministically.
 * Mutates a cloned portfolio and returns `{ portfolio, executedTrades, circuitBreakerTriggered, dayDrawdownPct, totalEquity }`.
 */
function evaluateHardRiskExits(portfolio, quotes = {}, sessionInfo = {}, nowMs = Date.now()) {
  const p = JSON.parse(JSON.stringify(portfolio || {}));
  p.positions = Array.isArray(p.positions) ? p.positions : [];
  p.trades = Array.isArray(p.trades) ? p.trades : [];
  p.dailyHistory = Array.isArray(p.dailyHistory) ? p.dailyHistory : [];
  const styleProf = getStyleProfile(p.style || '短線');
  const hkDate = new Date(nowMs + 8 * 3600 * 1000).toISOString().slice(0, 10);
  // Use US tradingDate when supplied so overnight 21:00-23:59 ET belongs to the next trading day and never resets mid-session
  const activeDate = sessionInfo?.tradingDate && /^\d{4}-\d{2}-\d{2}$/.test(String(sessionInfo.tradingDate))
    ? String(sessionInfo.tradingDate)
    : hkDate;
  const prof = getSessionProfile(sessionInfo?.session || 'REGULAR');
  const maxAgeMs = (Number(prof.maxQuoteAgeSec) || 180) * 1000;
  const canTimeStop = sessionInfo?.isTradeable !== false;
  const applyFriction = Boolean(sessionInfo?.applyFriction);
  const executedTrades = [];
  const remaining = [];

  for (const rawPos of p.positions) {
    const pos = attachRiskBounds(rawPos, styleProf.style, null, nowMs);
    const q = quotes[pos.symbol];
    const quoteStale = Boolean(
      q && (q.stale === true || (Number(q.quoteTimeMs) > 0 && nowMs - Number(q.quoteTimeMs) > maxAgeMs))
    );
    const livePx = q && !quoteStale && Number(q.price) > 0 ? Number(q.price) : 0;
    const px = livePx || Number(pos.lastPrice) || Number(pos.avgCost) || 0;
    if (!(px > 0) || !(Number(pos.shares) > 0)) {
      remaining.push(pos);
      continue;
    }
    // If quote is missing, stale, or cross-source anomalous, keep position safe without triggering false stop on old/fake price
    if (!q || !(Number(q.price) > 0) || quoteStale || q.anomaly) {
      remaining.push(pos);
      continue;
    }
    pos.lastPrice = round2(px);
    if (q?.source) pos.priceSource = String(q.source).slice(0, 36);
    if (px > (Number(pos.peakPrice) || 0)) {
      pos.peakPrice = round2(px);
    }

    const avg = Number(pos.avgCost) || px;
    const retPct = avg > 0 ? ((px - avg) / avg) * 100 : 0;
    const peakRetPct = avg > 0 ? ((pos.peakPrice - avg) / avg) * 100 : 0;
    const trailActivate = styleProf.trailingActivatePct;
    const trailPct = Number(pos.trailingStopPct) || styleProf.trailingStopPct;
    // Floor trailing stop at >= avg * 1.006 once activated so "鎖利" covers fees+slippage and locks real net profit
    const rawTrailFloor = peakRetPct >= trailActivate ? round2(pos.peakPrice * (1 - trailPct / 100)) : 0;
    const dynamicTrailFloor = rawTrailFloor > 0 ? Math.max(rawTrailFloor, round2(avg * 1.006)) : 0;

    // Ratchet stop-loss upward when trailing stop activates (protect profit)
    if (dynamicTrailFloor > pos.stopLoss) {
      pos.stopLoss = dynamicTrailFloor;
    }

    let exitReason = '';
    let exitType = '';
    let gapThroughStop = false;

    // 1. Hard Stop-Loss or Trailing Stop hit
    if (pos.stopLoss > 0 && px <= pos.stopLoss) {
      const isTrailing = dynamicTrailFloor > 0 && pos.stopLoss >= avg;
      gapThroughStop = px < pos.stopLoss * 0.999;
      exitType = isTrailing ? 'TRAILING_STOP' : 'STOP_LOSS';
      exitReason = isTrailing
        ? (px < avg
          ? `移動止盈觸發（高點$${pos.peakPrice.toFixed(2)}跳空穿過止盈位$${pos.stopLoss.toFixed(2)}，按真報價$${px.toFixed(2)}平倉）`
          : `移動止盈鎖利觸發（高點$${pos.peakPrice.toFixed(2)}回落至$${px.toFixed(2)}${gapThroughStop ? '，跳空穿止盈位' : ''}）`)
        : `硬性止蝕觸發（跌穿止蝕位$${pos.stopLoss.toFixed(2)}${gapThroughStop ? `，跳空穿止蝕按真報價$${px.toFixed(2)}計` : ''}）`;
    }
    // 2. Hard Take-Profit hit
    else if (pos.takeProfit > 0 && px >= pos.takeProfit) {
      exitType = 'TAKE_PROFIT';
      exitReason = `目標止盈達成（觸及$${pos.takeProfit.toFixed(2)}，獲利+${retPct.toFixed(1)}%）`;
    }
    // 3. Short-term Time-Stop (stale flat trade, weekday hours only, tradeable sessions only)
    else if (
      styleProf.useTimeStop &&
      canTimeStop &&
      pos.maxHoldHours > 0 &&
      pos.openedAtMs > 0 &&
      calcWeekdayHours(pos.openedAtMs, nowMs) >= pos.maxHoldHours &&
      retPct < 1.2
    ) {
      exitType = 'TIME_STOP';
      exitReason = `短線時間止蝕（交易日持倉逾${pos.maxHoldHours}小時未突破，釋放資金）`;
    }

    if (exitReason && p.enabled) {
      const shares = round4(pos.shares);
      const useFriction = applyFriction || Boolean(q?.hasLiveTrade);
      const fill = useFriction
        ? calcExecutionFill({ side: 'SELL', price: px, bid: q?.bid, ask: q?.ask, session: sessionInfo?.session || 'REGULAR', profile: prof })
        : { rawPrice: round2(px), effectivePrice: round2(px), slippagePerShare: 0, feeRate: 0 };
      const grossProceeds = shares * fill.effectivePrice;
      const feeUsd = useFriction ? round2(grossProceeds * fill.feeRate) : 0;
      const slippageUsd = useFriction ? round2(Math.abs(fill.rawPrice - fill.effectivePrice) * shares) : 0;
      const proceeds = round2(Math.max(0, grossProceeds - feeUsd));
      const entryFees = Number(pos.entryFeeUsd) || 0;
      const pnl = round2(proceeds - avg * shares - entryFees);
      p.cash = round2((Number(p.cash) || 0) + proceeds);
      const holdHrs = pos.openedAtMs ? round2(Math.max(0.1, (nowMs - pos.openedAtMs) / 3600000)) : null;
      const tr = {
        id: `risk-${nowMs}-${pos.symbol}-${exitType}`,
        date: activeDate,
        tradingDate: activeDate,
        atMs: nowMs,
        side: 'SELL',
        symbol: pos.symbol,
        shares,
        price: fill.effectivePrice,
        rawPrice: fill.rawPrice,
        feeUsd,
        slippageUsd,
        gapThroughStop,
        reason: useFriction
          ? `${exitReason}｜扣費$${feeUsd.toFixed(2)}滑價$${slippageUsd.toFixed(2)}`
          : exitReason,
        pnl,
        pnlPct: avg * shares > 0 ? round2((pnl / (avg * shares)) * 100) : 0,
        exitType,
        holdHours: holdHrs,
        session: sessionInfo.session || 'REGULAR',
        sessionLabel: sessionInfo.label ? `${sessionInfo.label}·風控` : '自動風控',
        dataSource: String(q?.source || pos.priceSource || '').slice(0, 40),
        quoteTimeIso: Number(q?.quoteTimeMs) > 0 ? new Date(Number(q.quoteTimeMs)).toISOString() : '',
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
  const todayClosed = p.trades.filter((t) => (t.tradingDate || t.date) === activeDate && t.side === 'SELL' && typeof t.pnl === 'number');
  const todayRealized = todayClosed.reduce((s, t) => s + t.pnl, 0);
  const openDayPnl = p.positions.reduce((s, x) => {
    const openedDate = x.tradingDate || (Number(x.openedAtMs) > 0
      ? new Date(Number(x.openedAtMs) + 8 * 3600 * 1000).toISOString().slice(0, 10)
      : '');
    const baseline = openedDate === activeDate
      ? (Number(x.avgCost) || Number(x.lastPrice))
      : (Number(x.prevClose) > 0 ? Number(x.prevClose) : Number(x.avgCost) || Number(x.lastPrice));
    return s + ((Number(x.lastPrice) || baseline) - baseline) * (Number(x.shares) || 0);
  }, 0);
  const dayTotalPnl = round2(todayRealized + openDayPnl);
  const baseEq = totalEquity > 0 ? totalEquity : Number(p.initialCash) || 1;
  const dayDrawdownPct = round2((dayTotalPnl / baseEq) * 100);
  const limitPct = DAILY_CIRCUIT_BREAKER_PCT;
  const circuitBreakerTriggered = dayDrawdownPct <= -limitPct;

  let consecutiveLossesToday = 0;
  for (const t of todayClosed) {
    if (t.pnl < 0) consecutiveLossesToday++;
    else break;
  }

  p.circuitBreakerDate = circuitBreakerTriggered ? activeDate : (p.circuitBreakerDate === activeDate ? activeDate : '');
  p.dayDrawdownPct = dayDrawdownPct;
  p.dayPnlUsd = dayTotalPnl;
  p.consecutiveLossesToday = consecutiveLossesToday;

  if (executedTrades.length) {
    p.lastRunMs = Math.max(Number(p.lastRunMs) || 0, nowMs);
    p.lastRunDate = activeDate;
    p.lastSummary = `硬性風控自動平倉 ${executedTrades.map((t) => `${t.symbol}(${t.pnl >= 0 ? '+' : '-'}$${Math.abs(Number(t.pnl || 0)).toFixed(2)}${t.gapThroughStop ? ' 跳空' : ''})`).join('、')}。`.slice(0, 500);
    if (Number(p.initialCash) > 0) {
      const histIdx = p.dailyHistory.findIndex((h) => h && h.date === activeDate);
      if (histIdx >= 0) p.dailyHistory[histIdx].equity = totalEquity;
      else p.dailyHistory.push({ date: activeDate, equity: totalEquity });
      p.dailyHistory = p.dailyHistory.slice(-90);
    }
  }

  return {
    portfolio: p,
    executedTrades,
    circuitBreakerTriggered: p.circuitBreakerDate === activeDate,
    dayDrawdownPct,
    dayTotalPnl,
    consecutiveLossesToday,
    totalEquity,
    activeDate,
  };
}

/* ---- Performance Analytics (Overall + Per-Session Breakdown + Sample Warning) ---- */

function summarizeClosedTrades(closedList) {
  const closed = Array.isArray(closedList) ? closedList : [];
  const wins = closed.filter((t) => t.pnl > 0);
  const losses = closed.filter((t) => t.pnl < 0);
  const grossWin = round2(wins.reduce((s, t) => s + t.pnl, 0));
  const grossLoss = round2(Math.abs(losses.reduce((s, t) => s + t.pnl, 0)));
  const winRate = closed.length ? Math.round((wins.length / closed.length) * 100) : null;
  const profitFactor = grossLoss > 0 ? round2(grossWin / grossLoss) : (grossWin > 0 ? 9.99 : null);
  const realizedPnl = round2(closed.reduce((s, t) => s + t.pnl, 0));
  const totalFees = round2(closed.reduce((s, t) => s + (Number(t.feeUsd) || 0), 0));
  return {
    closedTrades: closed.length,
    wins: wins.length,
    losses: losses.length,
    winRate,
    profitFactor,
    avgWin: wins.length ? round2(grossWin / wins.length) : 0,
    avgLoss: losses.length ? round2(grossLoss / losses.length) : 0,
    realizedPnl,
    totalFees,
  };
}

function computeTradingStats(portfolio) {
  const trades = Array.isArray(portfolio?.trades) ? portfolio.trades : [];
  const closed = trades.filter((t) => t && t.side === 'SELL' && typeof t.pnl === 'number');
  const overall = summarizeClosedTrades(closed);
  const holdList = closed.map((t) => Number(t.holdHours)).filter((h) => Number.isFinite(h) && h > 0);
  const avgHoldHours = holdList.length ? round2(holdList.reduce((s, h) => s + h, 0) / holdList.length) : null;

  const bySession = {
    OVERNIGHT: summarizeClosedTrades(closed.filter((t) => t.session === 'OVERNIGHT')),
    PRE: summarizeClosedTrades(closed.filter((t) => t.session === 'PRE')),
    REGULAR: summarizeClosedTrades(closed.filter((t) => !t.session || t.session === 'REGULAR')),
    AFTER: summarizeClosedTrades(closed.filter((t) => t.session === 'AFTER')),
  };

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
    ...overall,
    avgHoldHours,
    maxDrawdownPct: round2(maxDdPct),
    bySession,
    sampleWarning: overall.closedTrades < 20
      ? `樣本不足（現有 ${overall.closedTrades} 筆平倉，建議至少 20–30 筆先評估表現），唔建議照跟真錢。`
      : '',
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

function buildLastScanReport({
  indicatorsMap = {},
  symbolsScanned = [],
  executedTrades = [],
  circuitBreakerActive = false,
  noTradeReason = '',
  checkedAt = '',
  session = '',
  sessionLabel = '',
  dataSource = '',
  delayLabel = '',
  universeCount = 0,
  shortlistedCount = 0,
  minScore = 70,
  nextScanAtMs = 0,
} = {}) {
  const ranked = Object.values(indicatorsMap || {})
    .filter((ind) => ind && ind.symbol)
    .sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0));
  const mapTop = (x) => ({
    symbol: x.symbol,
    score: x.score,
    price: x.price,
    signal: x.signal,
    signalLabel: x.signalLabel,
    rsi14: x.rsi14,
    vwap: x.vwap ?? null,
    volRatio: x.volRatio ?? null,
    suggestedStop: x.suggestedStop,
    suggestedTarget: x.suggestedTarget,
  });
  const top = ranked[0] || null;
  const topCandidates = ranked.slice(0, 3).map(mapTop);
  const opened = Array.isArray(executedTrades) && executedTrades.some((t) => t && t.side === 'BUY');
  let reason = String(noTradeReason || '').trim();
  if (!reason && !opened) {
    if (circuitBreakerActive) reason = '已觸發單日 -3% 虧損熔斷，今日四個時段暫停新開倉。';
    else if (!ranked.length) reason = '未能取得有效 K 線技術數據，今輪唔強行開倉。';
    else if (top && top.score < minScore) reason = `最高分 ${top.symbol} 只有 ${top.score}/100（低過 ${minScore} 分突破門檻），繼續觀望。`;
    else if (top && top.rsi14 !== null && top.rsi14 >= 72) reason = `最高分 ${top.symbol} RSI 達 ${top.rsi14}（超買），唔追高。`;
    else reason = '綜合風險回報與倉位上限評估後維持觀望。';
  }
  return {
    scannedAt: checkedAt || new Date().toLocaleTimeString('zh-HK', { timeZone: 'Asia/Hong_Kong', hour12: false }),
    session: String(session || ''),
    sessionLabel: String(sessionLabel || ''),
    dataSource: String(dataSource || ''),
    delayLabel: String(delayLabel || ''),
    universeCount: Math.max(Number(universeCount) || 0, Array.isArray(symbolsScanned) ? symbolsScanned.length : 0, ranked.length),
    shortlistedCount: Number(shortlistedCount) || (Array.isArray(symbolsScanned) ? symbolsScanned.length : ranked.length),
    scannedCount: Math.max(Array.isArray(symbolsScanned) ? symbolsScanned.length : 0, ranked.length),
    symbolsScanned: Array.isArray(symbolsScanned) ? symbolsScanned.slice(0, 16) : ranked.map((x) => x.symbol).slice(0, 16),
    topCandidate: top ? mapTop(top) : null,
    topCandidates,
    opened,
    noTradeReason: opened ? '' : reason,
    nextScanAtMs: Number(nextScanAtMs) || 0,
  };
}

/* ---- Session-Separated Technical Scoring (Zero LLM, Transparent Breakdown) ---- */

function computeSessionIndicators(candles, symbol = '', sessionInfo = null, newsMeta = null) {
  const valid = (Array.isArray(candles) ? candles : []).filter(
    (c) => c && Number.isFinite(c.close) && c.close > 0 && Number.isFinite(c.high) && Number.isFinite(c.low)
  );
  if (valid.length < 15) return null;

  const targetSess = String(sessionInfo?.session || 'REGULAR').toUpperCase();
  const hasSessionTags = valid.some((c) => Boolean(c.barSession));
  const sessBars = hasSessionTags ? valid.filter((c) => c.barSession === targetSess) : valid;
  const sessVolBars = sessBars.filter((c) => (Number(c.volume) || 0) > 0);
  const sessionVolVerified = !hasSessionTags || sessVolBars.length >= 5;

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

  // Calculate VWAP & Volume Ratio ONLY from bars of the same trading session so extended volume never distorts regular volume
  const vwap = sessionVolVerified ? calcVwap(sessVolBars.slice(-78)) : null;
  const vwapDiffPct = vwap && vwap > 0 ? round2(((price - vwap) / vwap) * 100) : null;

  let volRatio = null;
  if (sessionVolVerified && sessVolBars.length >= 6) {
    const lastSessVol = Number(sessVolBars[sessVolBars.length - 1].volume) || 0;
    const prevVols = sessVolBars.slice(-21, -1).map((c) => Number(c.volume) || 0).filter((v) => v > 0);
    const avgVol = prevVols.length ? prevVols.reduce((s, v) => s + v, 0) / prevVols.length : 0;
    if (avgVol > 0 && lastSessVol > 0) volRatio = round2(lastSessVol / avgVol);
  }

  const refBars = sessBars.length >= 12 ? sessBars.slice(-24) : valid.slice(-24);
  const support = round2(Math.min(...refBars.map((c) => c.low)));
  const resistance = round2(Math.max(...refBars.map((c) => c.high)));
  const rangePosPct = resistance > support ? Math.round(((price - support) / (resistance - support)) * 100) : 50;

  // Transparent rule-based scoring (0-100)
  let score = 50;
  const tags = [];
  const scoreBreakdown = [];
  const addPts = (pts, label) => {
    score += pts;
    scoreBreakdown.push({ label, delta: pts });
    if (pts >= 6 || pts <= -6) tags.push(`${label}(${pts >= 0 ? '+' : ''}${pts})`);
  };

  if (ema9 && ema21) {
    if (ema9 > ema21) {
      if (prevEma9 && prevEma21 && prevEma9 <= prevEma21) addPts(20, 'EMA9金叉EMA21');
      else addPts(12, '多頭排列EMA9>21');
    } else if (prevEma9 && prevEma21 && prevEma9 >= prevEma21) {
      addPts(-20, 'EMA9死叉EMA21');
    } else {
      addPts(-12, '空頭排列EMA9<21');
    }
  }

  if (vwap && vwap > 0) {
    if (vwapDiffPct >= 0.15) addPts(10, `企穩分時VWAP(+${vwapDiffPct}%)`);
    else if (vwapDiffPct <= -0.15) addPts(-8, `低於分時VWAP(${vwapDiffPct}%)`);
    else if (price >= vwap) addPts(2, `貼近分時VWAP(+${vwapDiffPct}%)`);
  }

  if (rsi14 !== null) {
    if (rsi14 >= 72) addPts(-15, `RSI超買(${rsi14})`);
    else if (rsi14 <= 30) addPts(10, `RSI超賣(${rsi14})`);
    else if (rsi14 >= 53 && rsi14 <= 66) addPts(10, `RSI健康動能(${rsi14})`);
  }

  if (macd) {
    if (macd.bullishCross) {
      if ((ema9 && ema21 && ema9 > ema21) || Math.abs(macd.histogram) >= price * 0.0005) addPts(12, 'MACD轉正突破');
      else addPts(2, 'MACD輕微翻紅');
    }
    else if (macd.bearishCross) addPts(-12, 'MACD轉負');
    else if (macd.histogram > 0 && macd.expanding) addPts(7, 'MACD動能放大');
    else if (macd.histogram < 0 && !macd.expanding) addPts(-7, 'MACD空方擴大');
  }

  if (sessionVolVerified && volRatio !== null) {
    if (volRatio >= 1.5 && ema9 && ema21 && ema9 > ema21 && price >= (vwap || price)) {
      addPts(10, `放量${volRatio}x突破`);
    } else if (volRatio >= 1.8) {
      addPts(-4, `放量震盪${volRatio}x`);
    }
  }

  // Breakout or healthy pullback near support
  if (rangePosPct >= 82 && ema9 && ema21 && ema9 > ema21) addPts(8, '逼近阻力突破區');
  else if (rangePosPct >= 20 && rangePosPct <= 48 && ema9 && ema21 && ema9 > ema21) addPts(6, '強勢回踩支持區');

  // ATR sanity (avoid dead stocks and wild illiquid spikes)
  if (atrPct !== null) {
    if (atrPct >= 0.3 && atrPct <= 4.5) addPts(4, '波幅ATR適中');
    else if (atrPct > 8.0) addPts(-8, `波幅過大ATR(${atrPct}%)`);
  }

  // Verified catalyst news only (no fabricated reasons)
  let catalystNote = '異動原因未核實';
  if (newsMeta && newsMeta.headline && newsMeta.source) {
    const isMaterial = /earn|guidance|fda|merger|acqui|deal|contract|upgrade|beat|raise|outlook|業績|財報|併購|獲批|指引/i.test(newsMeta.headline);
    catalystNote = `${newsMeta.headline.slice(0, 60)}（${newsMeta.source}）`;
    if (isMaterial) addPts(6, '已核實催化新聞');
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const prof = getSessionProfile(targetSess);
  let signal = 'NEUTRAL';
  let signalLabel = '觀望整理';
  if (score >= prof.minScore && (rsi14 === null || rsi14 < 72)) {
    signal = (volRatio && volRatio >= 1.4) || rangePosPct >= 75 ? 'BREAKOUT_LONG' : 'PULLBACK_LONG';
    signalLabel = signal === 'BREAKOUT_LONG' ? '動能突破偏多' : '趨勢回調低吸';
  } else if (rsi14 !== null && rsi14 <= 32 && macd?.expanding) {
    signal = 'OVERSOLD_BOUNCE';
    signalLabel = '超賣反彈機會';
  } else if (rsi14 !== null && rsi14 >= 74) {
    signal = 'OVERBOUGHT_TRIM';
    signalLabel = '超買宜避險';
  } else if (score <= 32) {
    signal = 'MOMENTUM_FADE';
    signalLabel = '動能轉弱避險';
  }

  const stopDist = atr14
    ? Math.max(price * 0.014, Math.min(price * 0.032, atr14 * 1.5))
    : price * (SHORT_TERM_DEFAULTS.stopLossPct / 100);
  const tpDist = Math.max(stopDist * 1.9, price * (SHORT_TERM_DEFAULTS.takeProfitPct / 100));

  return {
    symbol: String(symbol || '').toUpperCase(),
    session: targetSess,
    price: round2(price),
    barCount: valid.length,
    sessionBarCount: sessBars.length,
    sessionVolVerified,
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
    scoreBreakdown,
    catalystNote,
    signal,
    signalLabel,
    tags: tags.slice(0, 4),
    suggestedStop: round2(Math.max(0.01, price - stopDist)),
    suggestedTarget: round2(price + tpDist),
    rrRatio: stopDist > 0 ? round2(tpDist / stopDist) : 2.0,
    timeframe: '5m',
  };
}

/* ---- Evelyn Dynamic Operator Sizing + Marcus Risk Audit ---- */

function computeOperatorSizing({ equity, cash, price, stopLoss, score, profile } = {}) {
  const eq = Math.max(0, Number(equity) || 0);
  const availCash = Math.max(0, Number(cash) || 0);
  const px = Number(price) || 0;
  const sl = Number(stopLoss) || 0;
  const prof = profile || SESSION_PROFILES.REGULAR;
  if (!(eq > 0) || !(px > 0) || !(sl > 0) || sl >= px) {
    return { shares: 0, notionalUsd: 0, worstCaseLossUsd: 0, convictionFactor: 0 };
  }
  const minScore = Number(prof.minScore) || 72;
  const sc = Number(score) || minScore;
  // Evelyn dynamically scales conviction between 0.55x and 1.0x of the session risk/position cap
  const convictionFactor = Math.max(0.55, Math.min(1.0, 0.55 + ((sc - minScore) / 20) * 0.45));
  const riskPerShare = px - sl;
  const riskBudgetUsd = eq * (Number(prof.maxRiskPct) || 0.01) * convictionFactor;
  const maxNotionalUsd = Math.min(availCash * 0.98, eq * (Number(prof.maxPosPct) || 0.15) * convictionFactor);
  const sharesByRisk = riskPerShare > 0 ? riskBudgetUsd / riskPerShare : 0;
  const sharesByCap = maxNotionalUsd / px;
  const rawShares = Math.min(sharesByRisk, sharesByCap);
  const shares = Math.floor(rawShares * 100) / 100;
  const notionalUsd = round2(shares * px);
  const worstCaseLossUsd = round2(shares * riskPerShare);
  return {
    shares,
    notionalUsd,
    worstCaseLossUsd,
    convictionFactor: round2(convictionFactor),
    riskBudgetUsd: round2(riskBudgetUsd),
    maxNotionalUsd: round2(maxNotionalUsd),
  };
}

function evaluateMarcusRiskApproval({ portfolio, candidate, quote, sizing, sessionInfo, profile, circuitBreakerActive }) {
  const prof = profile || getSessionProfile(sessionInfo?.session || 'REGULAR');
  const reasons = [];
  const positions = Array.isArray(portfolio?.positions) ? portfolio.positions : [];
  const holdingsVal = positions.reduce((s, x) => s + (Number(x.shares) || 0) * (Number(x.lastPrice) || Number(x.avgCost) || 0), 0);
  const equity = (Number(portfolio?.cash) || 0) + holdingsVal;

  if (circuitBreakerActive) reasons.push('單日 -3% 熔斷生效中，禁止開新倉');
  if (positions.length >= MAX_CONCURRENT_POSITIONS) reasons.push(`已滿上限 ${MAX_CONCURRENT_POSITIONS} 隻持倉`);
  if (positions.some((x) => x.symbol === candidate.symbol)) reasons.push(`已持有 ${candidate.symbol}，避免重複開倉`);
  if (Number(portfolio?.consecutiveLossesToday) >= 3) reasons.push('當日連蝕 3 筆，觸發連敗冷卻保護');
  if (!quote || !(Number(quote.price) > 0)) reasons.push('缺少有效報價');
  if (quote?.stale) reasons.push(quote.rejectReason || '報價過期');
  if (quote?.anomaly) reasons.push(quote.rejectReason || '跨數據源價差異常');
  if (quote?.indicativeOnly) reasons.push(quote.rejectReason || '只有參考價（缺即時成交／買賣價），延長時段唔開新倉');
  if (sessionInfo?.session !== 'REGULAR' && !quote?.hasLiveTrade) reasons.push('延長時段無即時成交確認');
  if (Number(quote?.price) < prof.minPrice) reasons.push(`股價低於 ${prof.label} 最低門檻 US$${prof.minPrice}`);
  if (quote?.hasBidAsk && Number(quote.spreadPct) > prof.maxSpreadPct) {
    reasons.push(`買賣差價 ${quote.spreadPct}% 超過 ${prof.label} 上限 ${prof.maxSpreadPct}%`);
  }
  if ((Number(sizing?.notionalUsd) || 0) < 25 || (Number(sizing?.shares) || 0) <= 0) {
    reasons.push('可用現金或風控注碼不足（少於 US$25）');
  }
  const maxRiskUsd = equity * (Number(prof.maxRiskPct) || 0.01) * 1.02;
  if ((Number(sizing?.worstCaseLossUsd) || 0) > maxRiskUsd + 0.05) {
    reasons.push(`最壞虧損 US$${sizing.worstCaseLossUsd} 超過 ${prof.label} 上限 US$${round2(maxRiskUsd)}`);
  }

  return {
    approved: reasons.length === 0,
    reasons,
    note: reasons.length === 0
      ? `注碼 US$${sizing.notionalUsd}（${equity > 0 ? round2((sizing.notionalUsd / equity) * 100) : 0}% 資產），最壞虧損約 US$${sizing.worstCaseLossUsd}`
      : `攔截：${reasons.slice(0, 2).join('；')}`,
  };
}

function buildTrioTradeNotice(trade, portfolio, sessionInfo, marcusCheck) {
  const prof = getSessionProfile(trade.session || sessionInfo?.session || 'REGULAR');
  const isBuy = trade.side === 'BUY';
  const sessName = prof.label;
  const holdingsVal = (portfolio?.positions || []).reduce((s, x) => s + (Number(x.shares) || 0) * (Number(x.lastPrice) || Number(x.avgCost) || 0), 0);
  const equity = round2((Number(portfolio?.cash) || 0) + holdingsVal);
  const evelynLine = isBuy
    ? `Evelyn（${sessName}）：虛擬買入 ${trade.symbol} ${trade.shares}股 @ US$${trade.price.toFixed(2)}（評分${trade.score || '—'}），止蝕 $${Number(trade.stopLoss || 0).toFixed(2)}／目標 $${Number(trade.takeProfit || 0).toFixed(2)}｜${trade.reason}`
    : `Evelyn（${sessName}）：虛擬平倉 ${trade.symbol} ${trade.shares}股 @ US$${trade.price.toFixed(2)}（${trade.pnl >= 0 ? '+' : '-'}US$${Math.abs(Number(trade.pnl || 0)).toFixed(2)}${trade.gapThroughStop ? '・跳空穿止蝕' : ''}）｜${trade.exitType || '風控'}`;
  const marcusLine = isBuy
    ? `Marcus：${marcusCheck?.note || `注碼 US$${round2(trade.shares * trade.price)}`}，估計手續費 US$${Number(trade.feeUsd || 0).toFixed(2)}／滑價 US$${Number(trade.slippageUsd || 0).toFixed(2)}。`
    : `Marcus：扣費 US$${Number(trade.feeUsd || 0).toFixed(2)}／滑價 US$${Number(trade.slippageUsd || 0).toFixed(2)}，現時淨值 US$${equity.toFixed(2)}。`;
  const extWarn = prof.extendedWarning ? ` ${prof.extendedWarning}` : '';
  const claireLine = `Claire：${sessName}${trade.symbol}${isBuy ? '虛擬建倉' : '虛擬平倉'}完成，虛擬倉，真錢由你自己決定。${extWarn}`;
  return {
    title: `Evelyn ${sessName}${isBuy ? '虛擬開倉' : '虛擬平倉'}：${trade.symbol}`,
    body: `${evelynLine}\n${marcusLine}\n${claireLine}`.slice(0, 320),
    evelynLine,
    marcusLine,
    claireLine,
  };
}

/* ---- Fully Deterministic Zero-LLM Short-Term Trading Cycle ---- */

function runDeterministicShortTermCycle({
  portfolio,
  quotes = {},
  indicatorsMap = {},
  screenerReport = null,
  sessionInfo = {},
  hasSignalFn = null,
  markSignalFn = null,
  nextScanMinutes = 0,
  nowMs = Date.now(),
} = {}) {
  const activeSess = sessionInfo?.session || 'REGULAR';
  const prof = getSessionProfile(activeSess);
  const activeDate = sessionInfo?.tradingDate && /^\d{4}-\d{2}-\d{2}$/.test(String(sessionInfo.tradingDate))
    ? String(sessionInfo.tradingDate)
    : new Date(nowMs + 8 * 3600 * 1000).toISOString().slice(0, 10);
  const checkedAt = new Date(nowMs).toLocaleTimeString('zh-HK', { timeZone: 'Asia/Hong_Kong', hour12: false });

  // 1) Hard Risk Exits first (zero LLM, respects stale quote guard & gap-through-stop)
  const riskCheck = evaluateHardRiskExits(
    portfolio,
    quotes,
    { ...sessionInfo, tradingDate: activeDate, applyFriction: true },
    nowMs
  );
  const p = riskCheck.portfolio;
  const styleProf = getStyleProfile(p.style || '短線');
  const effMinScore = Math.max(60, Math.min(90, prof.minScore + styleProf.scoreDelta));
  const effProf = {
    ...prof,
    minScore: effMinScore,
    maxPosPct: round4(Math.min(prof.maxPosPct, prof.maxPosPct * styleProf.sizeMult)),
    maxRiskPct: round4(Math.min(prof.maxRiskPct, prof.maxRiskPct * styleProf.riskMult)),
  };
  const executedTrades = [...riskCheck.executedTrades];
  const trioNotices = [];
  for (const tr of riskCheck.executedTrades) {
    trioNotices.push(buildTrioTradeNotice(tr, p, sessionInfo, null));
  }

  const circuitBreakerActive = Boolean(riskCheck.circuitBreakerTriggered || p.circuitBreakerDate === activeDate);
  const ranked = Object.values(indicatorsMap || {})
    .filter((ind) => ind && ind.symbol)
    .sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0));

  const rejectedReasons = [];
  let openedCount = 0;

  // 2) Evaluate entries deterministically (no LLM!) if enabled, tradeable, and under position cap
  const canConsiderNew = p.enabled && sessionInfo?.isTradeable !== false && !circuitBreakerActive;
  if (canConsiderNew && p.positions.length < MAX_CONCURRENT_POSITIONS) {
    for (const ind of ranked) {
      if (p.positions.length >= MAX_CONCURRENT_POSITIONS || openedCount >= 2) break;
      if (ind.score < effMinScore) {
        rejectedReasons.push(`${ind.symbol} 評分 ${ind.score} < ${effMinScore}`);
        continue;
      }
      if (ind.rsi14 !== null && ind.rsi14 >= 72) {
        rejectedReasons.push(`${ind.symbol} RSI ${ind.rsi14} 超買`);
        continue;
      }

      // Persisted post-exit cooldown: lets real multi-wave scalping re-enter winners quickly while curbing instant whipsaw losses
      const lastSell = (p.trades || []).find((t) => t && t.side === 'SELL' && t.symbol === ind.symbol);
      const lastSellMs = extractTradeTimestampMs(lastSell);
      let cooledDownAfterSell = false;
      if (lastSell && lastSellMs > 0 && nowMs >= lastSellMs) {
        const wasLoss = (typeof lastSell.pnl === 'number' && lastSell.pnl < 0) || lastSell.exitType === 'STOP_LOSS';
        const cooldownMin = wasLoss ? styleProf.lossCooldownMin : styleProf.winCooldownMin;
        const elapsedMs = nowMs - lastSellMs;
        if (elapsedMs < cooldownMin * 60 * 1000) {
          const remMin = Math.max(1, Math.ceil((cooldownMin * 60 * 1000 - elapsedMs) / 60000));
          rejectedReasons.push(`${ind.symbol} ${wasLoss ? '剛止蝕防震盪冷卻中' : '剛平倉短暫冷卻中'}（剩餘 ${remMin} 分鐘）`);
          continue;
        }
        cooledDownAfterSell = true;
      }

      const sigKey = `sig:${activeDate}:${activeSess}:${ind.symbol}:${ind.signal}`;
      const crossSigKey = `sigx:${activeDate}:${ind.symbol}:${ind.signal}`;
      if (
        !cooledDownAfterSell &&
        typeof hasSignalFn === 'function' &&
        (hasSignalFn(sigKey, styleProf.winCooldownMin * 60 * 1000) || hasSignalFn(crossSigKey, 30 * 60 * 1000))
      ) {
        rejectedReasons.push(`${ind.symbol} 本時段或跨時段剛處理過同訊號`);
        continue;
      }
      const q = quotes[ind.symbol];
      if (!q || !(Number(q.price) > 0)) {
        rejectedReasons.push(`${ind.symbol} 無有效報價`);
        continue;
      }
      const entryRaw = Number(q.price);
      const stopDist = Math.max(
        entryRaw * (styleProf.stopMinPct / 100),
        Math.min(entryRaw * (styleProf.stopMaxPct / 100), (ind.atr14 || entryRaw * (styleProf.defaultStopPct / 100)) * 1.5)
      );
      const stopLoss = round2(Math.max(0.01, entryRaw - stopDist));
      const takeProfit = round2(entryRaw + Math.max(stopDist * styleProf.rrMult, entryRaw * (styleProf.tpMinPct / 100)));

      const holdingsVal = p.positions.reduce((s, x) => s + (Number(x.shares) || 0) * (Number(x.lastPrice) || Number(x.avgCost) || 0), 0);
      const equity = p.cash + holdingsVal;
      const sizing = computeOperatorSizing({
        equity,
        cash: p.cash,
        price: entryRaw,
        stopLoss,
        score: ind.score,
        profile: effProf,
      });
      const marcusCheck = evaluateMarcusRiskApproval({
        portfolio: p,
        candidate: ind,
        quote: q,
        sizing,
        sessionInfo,
        profile: effProf,
        circuitBreakerActive,
      });
      if (!marcusCheck.approved) {
        rejectedReasons.push(`${ind.symbol} ${marcusCheck.reasons[0]}`);
        continue;
      }

      // Apply conservative buy fill (spread + slippage + commission)
      const fill = calcExecutionFill({ side: 'BUY', price: entryRaw, bid: q.bid, ask: q.ask, session: activeSess, profile: prof });
      const feeUsd = round2(sizing.shares * fill.effectivePrice * fill.feeRate);
      const slippageUsd = round2(Math.abs(fill.effectivePrice - fill.rawPrice) * sizing.shares);
      const totalDebit = round2(sizing.shares * fill.effectivePrice + feeUsd);
      if (totalDebit > p.cash + 0.01) {
        rejectedReasons.push(`${ind.symbol} 扣費後現金不足`);
        continue;
      }
      p.cash = Math.max(0, round2(p.cash - totalDebit));

      const newPos = attachRiskBounds({
        symbol: ind.symbol,
        shares: sizing.shares,
        avgCost: fill.effectivePrice,
        lastPrice: entryRaw,
        prevClose: Number(q.prevClose) || entryRaw,
        dayChangePct: Number(q.changePct) || 0,
        priceSource: String(q.source || '').slice(0, 36),
        updatedAt: checkedAt,
        stopLoss,
        takeProfit,
        trailingStopPct: styleProf.trailingStopPct,
        maxHoldHours: styleProf.useTimeStop ? prof.maxHoldHours : 0,
        openedAtMs: nowMs,
        tradingDate: activeDate,
        entryFeeUsd: feeUsd,
        entrySlippageUsd: slippageUsd,
        entrySession: activeSess,
        score: ind.score,
        strategyTag: `${prof.label}${styleProf.label}`,
      }, styleProf.style, ind, nowMs);
      p.positions.push(newPos);

      const reasonShort = (ind.tags && ind.tags.length ? ind.tags.slice(0, 3).join('、') : ind.signalLabel).slice(0, 140);
      const tr = {
        id: `buy-${nowMs}-${ind.symbol}-${activeSess}`,
        date: activeDate,
        tradingDate: activeDate,
        atMs: nowMs,
        side: 'BUY',
        symbol: ind.symbol,
        shares: sizing.shares,
        price: fill.effectivePrice,
        rawPrice: fill.rawPrice,
        notionalUsd: round2(sizing.shares * fill.effectivePrice),
        feeUsd,
        slippageUsd,
        stopLoss,
        takeProfit,
        score: ind.score,
        reason: `${reasonShort}（${ind.catalystNote || '異動原因未核實'}）`,
        pnl: null,
        session: activeSess,
        sessionLabel: `${prof.label}·${styleProf.label}`,
        dataSource: String(q.source || '').slice(0, 40),
        quoteTimeIso: Number(q.quoteTimeMs) > 0 ? new Date(Number(q.quoteTimeMs)).toISOString() : '',
        marcusNote: marcusCheck.note.slice(0, 140),
      };
      const notice = buildTrioTradeNotice(tr, p, sessionInfo, marcusCheck);
      tr.claireSummary = notice.claireLine.slice(0, 160);
      p.trades.unshift(tr);
      executedTrades.push(tr);
      trioNotices.push(notice);
      openedCount++;
      if (typeof markSignalFn === 'function') {
        markSignalFn(sigKey, nowMs);
        markSignalFn(crossSigKey, nowMs);
      }
    }
  }

  p.trades = p.trades.slice(0, 120);
  const holdingsValue = round2(p.positions.reduce((s, x) => s + (Number(x.shares) || 0) * (Number(x.lastPrice) || Number(x.avgCost) || 0), 0));
  const totalEquity = round2((Number(p.cash) || 0) + holdingsValue);
  const sources = Array.from(new Set(Object.values(quotes).map((q) => q?.source).filter(Boolean))).join(' / ');
  const delays = Array.from(new Set(Object.values(quotes).map((q) => q?.delayLabel).filter(Boolean))).join(' / ');
  const noTradeReason = openedCount === 0
    ? (sessionInfo?.isTradeable === false
      ? `現時為${sessionInfo?.label || '非交易時段'}，只保存狀態唔開新倉。`
      : (rejectedReasons.length
        ? rejectedReasons.slice(0, 2).join('；')
        : (!p.enabled ? '自動交易已暫停。' : (p.positions.length >= MAX_CONCURRENT_POSITIONS ? `已滿倉 ${MAX_CONCURRENT_POSITIONS}/${MAX_CONCURRENT_POSITIONS} 隻，專注管理現有持倉。` : ''))))
    : '';

  const scanReport = buildLastScanReport({
    indicatorsMap,
    symbolsScanned: screenerReport?.finalists || Object.keys(indicatorsMap),
    executedTrades,
    circuitBreakerActive,
    noTradeReason,
    checkedAt,
    session: activeSess,
    sessionLabel: sessionInfo?.label || prof.label,
    dataSource: sources || screenerReport?.screenerSource || '無有效數據源',
    delayLabel: delays || '',
    universeCount: screenerReport?.universeCount || 0,
    shortlistedCount: screenerReport?.passedFilterCount || Object.keys(indicatorsMap).length,
    minScore: effMinScore,
    nextScanAtMs: nowMs + (Number(nextScanMinutes) > 0 ? Number(nextScanMinutes) : (activeSess === 'REGULAR' ? 5 : 15)) * 60 * 1000,
  });

  const followSignals = generateFollowSignals(indicatorsMap, 5);
  p.lastScanReport = scanReport;
  p.lastSignals = followSignals;
  p.lastRunDate = activeDate;
  p.lastRunAt = new Date(nowMs).toLocaleString('zh-HK', { timeZone: 'Asia/Hong_Kong' });
  p.lastRunMs = nowMs;
  p.quotesUpdatedAt = checkedAt;
  p.quotesUpdatedMs = nowMs;
  p.lastSession = sessionInfo?.label || prof.label;
  p.lastSessionKey = `${activeDate}:${activeSess}`;
  p.lastSummary = executedTrades.length
    ? `${prof.label}規則執行 ${executedTrades.length} 筆（${executedTrades.map((t) => `${t.side === 'BUY' ? '買入' : '平倉'}${t.symbol}`).join('、')}）。`
    : `${prof.label}掃描 ${scanReport.universeCount} 隻／入圍 ${scanReport.scannedCount} 隻，未開新倉：${scanReport.noTradeReason}`.slice(0, 480);

  const histIdx = p.dailyHistory.findIndex((h) => h && h.date === activeDate);
  if (histIdx >= 0) p.dailyHistory[histIdx].equity = totalEquity;
  else p.dailyHistory.push({ date: activeDate, equity: totalEquity });
  p.dailyHistory = p.dailyHistory.slice(-90);

  return {
    portfolio: p,
    executedTrades,
    trioNotices,
    totalEquity,
    holdingsValue,
    session: sessionInfo,
    signals: followSignals,
    stats: computeTradingStats(p),
    scanReport,
  };
}

/* ---- Look-Ahead-Free Historical Backtester (Explicitly Tagged BACKTEST) ---- */

function runBacktestNoLookAhead(candles, symbol = 'TEST', { initialCash = 10000, session = 'REGULAR' } = {}) {
  const valid = (Array.isArray(candles) ? candles : []).filter((c) => c && Number(c.close) > 0 && Number(c.open) > 0);
  const prof = getSessionProfile(session);
  let cash = initialCash;
  let pos = null;
  const trades = [];
  const curve = [];

  for (let i = 25; i < valid.length - 1; i++) {
    // STRICT NO LOOK-AHEAD: compute indicators ONLY from candles[0..i]
    const historySlice = valid.slice(0, i + 1);
    const ind = computeSessionIndicators(historySlice, symbol, { session });
    // Execute at NEXT bar's open (i + 1) to eliminate same-bar look-ahead bias
    const nextBar = valid[i + 1];
    const nextOpen = Number(nextBar.open);

    if (pos) {
      if (nextBar.low <= pos.stopLoss || nextBar.high >= pos.takeProfit) {
        const isGapDown = nextOpen < pos.stopLoss;
        const rawExit = isGapDown ? nextOpen : (nextBar.low <= pos.stopLoss ? pos.stopLoss : pos.takeProfit);
        const fill = calcExecutionFill({ side: 'SELL', price: rawExit, session, profile: prof });
        const feeUsd = round2(pos.shares * fill.effectivePrice * fill.feeRate);
        const proceeds = pos.shares * fill.effectivePrice - feeUsd;
        const pnl = round2(proceeds - pos.shares * pos.avgCost - pos.entryFeeUsd);
        cash = round2(cash + proceeds);
        trades.push({
          symbol,
          side: 'SELL',
          entryTime: pos.entryTime,
          exitTime: nextBar.t,
          entryPrice: pos.avgCost,
          exitPrice: fill.effectivePrice,
          gapThroughStop: isGapDown,
          pnl,
          feeUsd: round2(feeUsd + pos.entryFeeUsd),
        });
        pos = null;
      }
    } else if (ind && ind.score >= prof.minScore && (ind.rsi14 === null || ind.rsi14 < 72)) {
      const sizing = computeOperatorSizing({
        equity: cash,
        cash,
        price: nextOpen,
        stopLoss: ind.suggestedStop,
        score: ind.score,
        profile: prof,
      });
      if (sizing.shares > 0 && sizing.notionalUsd >= 25) {
        const fill = calcExecutionFill({ side: 'BUY', price: nextOpen, session, profile: prof });
        const feeUsd = round2(sizing.shares * fill.effectivePrice * fill.feeRate);
        const debit = sizing.shares * fill.effectivePrice + feeUsd;
        if (debit <= cash) {
          cash = round2(cash - debit);
          pos = {
            shares: sizing.shares,
            avgCost: fill.effectivePrice,
            stopLoss: ind.suggestedStop,
            takeProfit: ind.suggestedTarget,
            entryFeeUsd: feeUsd,
            entryTime: nextBar.t,
          };
        }
      }
    }
    const eq = cash + (pos ? pos.shares * nextBar.close : 0);
    curve.push({ t: nextBar.t, equity: round2(eq) });
  }

  return {
    mode: 'BACKTEST',
    label: '歷史回測（無未來數據偏差，與即市虛擬倉分開計算）',
    symbol,
    barsTested: Math.max(0, valid.length - 26),
    finalEquity: round2(cash + (pos ? pos.shares * valid[valid.length - 1].close : 0)),
    trades,
    closedTrades: trades.length,
    curve,
  };
}

module.exports = {
  SHORT_TERM_DEFAULTS,
  STYLE_PROFILES,
  getStyleProfile,
  extractTradeTimestampMs,
  MAX_CONCURRENT_POSITIONS,
  DAILY_CIRCUIT_BREAKER_PCT,
  SESSION_PROFILES,
  getSessionProfile,
  getRecommendedScanIntervalMin,
  EVELYN_SCAN_UNIVERSE,
  pickRotatingScanBatch,
  buildLastScanReport,
  calcEmaSeries,
  calcRsi,
  calcMacd,
  calcAtr,
  calcVwap,
  calcWeekdayHours,
  calcExecutionFill,
  computeIndicators,
  computeSessionIndicators,
  computeOperatorSizing,
  evaluateMarcusRiskApproval,
  buildTrioTradeNotice,
  runDeterministicShortTermCycle,
  runBacktestNoLookAhead,
  clearIndicatorCache,
  fetchYahooCandles,
  fetchShortTermIndicatorsMap,
  attachRiskBounds,
  evaluateHardRiskExits,
  computeTradingStats,
  generateFollowSignals,
  formatIndicatorsForPrompt,
};
