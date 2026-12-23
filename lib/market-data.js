'use strict';

/**
 * Unified Free Multi-Source US Market Data Layer (Option B)
 * - Finnhub (free tier: 60/min -> sliding limiter capped at 45/min, 429 cooldown 65s, TTL caches)
 * - Yahoo Finance (free screener + v8/chart OHLCV with includePrePost=true)
 * - Optional Alpaca Market Data Basic (free, read-only data host https://data.alpaca.markets,
 *   provides live IEX bid/ask + real Pre/After volume + Overnight feed timestamps)
 *
 * Strictly honest: never fabricates bid/ask, volume, or overnight timestamps when absent.
 */

const { getUsMarketSession, mergeFinnhubHolidays } = require('./us-market-calendar');

const US_EXCHANGES = new Set([
  'NMS', 'NYQ', 'NGM', 'NCM', 'ASE', 'PCX', 'BTS', 'BATS', 'ARCX', 'XNAS', 'XNYS', 'NASDAQ', 'NYSE', 'AMEX',
]);

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function round4(n) {
  return Math.round((Number(n) || 0) * 10000) / 10000;
}

function isoDateOffset(days) {
  const d = new Date(Date.now() + Number(days || 0) * 86400000);
  return d.toISOString().slice(0, 10);
}

/* ---- Finnhub Sliding-Window Rate Limiter & Cache ---- */

function createFinnhubLimiter({ maxPerMinute = 45, windowMs = 60000 } = {}) {
  const timestamps = [];
  let cooldownUntilMs = 0;

  const prune = (nowMs) => {
    while (timestamps.length && nowMs - timestamps[0] >= windowMs) {
      timestamps.shift();
    }
  };

  return {
    canCall(nowMs = Date.now()) {
      if (nowMs < cooldownUntilMs) return false;
      prune(nowMs);
      return timestamps.length < maxPerMinute;
    },
    consume(nowMs = Date.now()) {
      if (nowMs < cooldownUntilMs) return false;
      prune(nowMs);
      if (timestamps.length >= maxPerMinute) return false;
      timestamps.push(nowMs);
      return true;
    },
    markRateLimited(nowMs = Date.now(), cooldownMs = 65000) {
      cooldownUntilMs = Math.max(cooldownUntilMs, nowMs + cooldownMs);
    },
    stats(nowMs = Date.now()) {
      prune(nowMs);
      return {
        usedLastMin: timestamps.length,
        maxPerMinute,
        coolingDown: nowMs < cooldownUntilMs,
        cooldownSec: nowMs < cooldownUntilMs ? Math.ceil((cooldownUntilMs - nowMs) / 1000) : 0,
      };
    },
    reset() {
      timestamps.length = 0;
      cooldownUntilMs = 0;
    },
  };
}

const defaultFinnhubLimiter = createFinnhubLimiter({ maxPerMinute: 45 });
const quoteCache = new Map();
const newsCache = new Map();
const earningsCache = new Map();
const screenerCache = { ts: 0, data: null };
const yahooBarCache = new Map();
const alpacaBarCache = new Map();
let lastHolidaySyncMs = 0;
let yahooCooldownUntilMs = 0;
let alpacaLastStatus = '';

function clearMarketDataCaches() {
  quoteCache.clear();
  newsCache.clear();
  earningsCache.clear();
  yahooBarCache.clear();
  alpacaBarCache.clear();
  screenerCache.ts = 0;
  screenerCache.data = null;
  lastHolidaySyncMs = 0;
  yahooCooldownUntilMs = 0;
  alpacaLastStatus = '';
  defaultFinnhubLimiter.reset();
}

function getAlpacaCreds() {
  const key = String(process.env.ALPACA_API_KEY || process.env.APCA_API_KEY_ID || '').trim();
  const secret = String(process.env.ALPACA_SECRET_KEY || process.env.APCA_API_SECRET_KEY || '').trim();
  return key && secret ? { key, secret } : null;
}

function isAlpacaConfigured() {
  return Boolean(getAlpacaCreds());
}

function getMarketDataDiagnostics() {
  const fhKey = String(process.env.FINNHUB_API_KEY || '').trim();
  return {
    finnhubConfigured: Boolean(fhKey),
    finnhub: defaultFinnhubLimiter.stats(),
    alpacaEnabled: isAlpacaConfigured(),
    alpacaLastStatus,
    yahooCoolingDown: Date.now() < yahooCooldownUntilMs,
    holidaySynced: lastHolidaySyncMs > 0,
  };
}

async function finnhubFetchJson(urlPath, apiKey, { limiter = defaultFinnhubLimiter, fetchImpl = fetch, timeoutMs = 8000 } = {}) {
  const key = String(apiKey || '').trim();
  if (!key) return { ok: false, error: 'missing_key', data: null };
  if (!limiter.consume()) {
    return { ok: false, error: 'rate_limited_local', data: null };
  }
  const url = urlPath.startsWith('http') ? urlPath : `https://finnhub.io/api/v1${urlPath}`;
  try {
    const r = await fetchImpl(url, {
      headers: { 'X-Finnhub-Token': key },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (r.status === 429) {
      limiter.markRateLimited();
      return { ok: false, status: 429, error: 'finnhub_429', data: null };
    }
    if (!r.ok) {
      return { ok: false, status: r.status, error: `finnhub_${r.status}`, data: null };
    }
    const data = await r.json().catch(() => null);
    return { ok: true, status: r.status, data };
  } catch (err) {
    return { ok: false, error: err?.name === 'TimeoutError' ? 'timeout' : 'network_error', data: null };
  }
}

async function fetchFinnhubQuoteCached(symbol, apiKey, { session = 'REGULAR', ttlMs = null, force = false, limiter = defaultFinnhubLimiter, fetchImpl = fetch } = {}) {
  const sym = String(symbol || '').trim().toUpperCase();
  if (!sym || !apiKey) return null;
  const effTtl = ttlMs ?? (session === 'REGULAR' ? 45000 : 90000);
  const cached = !force ? quoteCache.get(sym) : null;
  if (cached && Date.now() - cached.ts < effTtl) return cached.data;

  const res = await finnhubFetchJson(`/quote?symbol=${encodeURIComponent(sym)}`, apiKey, { limiter, fetchImpl });
  if (!res.ok || !res.data) return cached?.data || null;
  const q = res.data;
  if (typeof q.c !== 'number' || !Number.isFinite(q.c) || q.c <= 0) return null;
  const quoteTimeMs = typeof q.t === 'number' && q.t > 0 ? q.t * 1000 : 0;
  const out = {
    symbol: sym,
    price: round2(q.c),
    changePct: typeof q.dp === 'number' && Number.isFinite(q.dp) ? round2(q.dp) : 0,
    high: typeof q.h === 'number' && q.h > 0 ? round2(q.h) : round2(q.c),
    low: typeof q.l === 'number' && q.l > 0 ? round2(q.l) : round2(q.c),
    prevClose: typeof q.pc === 'number' && q.pc > 0 ? round2(q.pc) : round2(q.c),
    quoteTimeMs,
    source: 'Finnhub',
  };
  quoteCache.set(sym, { ts: Date.now(), data: out });
  return out;
}

async function fetchFinnhubNewsCached(symbol, apiKey, daysBack = 5, { ttlMs = 20 * 60 * 1000, force = false, limiter = defaultFinnhubLimiter, fetchImpl = fetch } = {}) {
  const sym = String(symbol || '').trim().toUpperCase();
  if (!sym || !apiKey) return [];
  const cached = !force ? newsCache.get(sym) : null;
  if (cached && Date.now() - cached.ts < ttlMs) return cached.data;

  const from = isoDateOffset(-Math.max(1, Math.min(30, daysBack)));
  const to = isoDateOffset(0);
  const res = await finnhubFetchJson(`/company-news?symbol=${encodeURIComponent(sym)}&from=${from}&to=${to}`, apiKey, { limiter, fetchImpl, timeoutMs: 10000 });
  if (!res.ok || !Array.isArray(res.data)) return cached?.data || [];
  const items = res.data
    .filter((n) => n && n.headline)
    .sort((a, b) => (Number(b.datetime) || 0) - (Number(a.datetime) || 0))
    .slice(0, 8)
    .map((n) => ({
      id: String(n.id || ''),
      symbol: sym,
      headline: String(n.headline || '').trim().slice(0, 220),
      summary: String(n.summary || '').trim().slice(0, 320),
      source: String(n.source || '').trim().slice(0, 50),
      url: String(n.url || '').trim(),
      datetime: Number(n.datetime) || 0,
      dateText: n.datetime
        ? new Date(Number(n.datetime) * 1000).toLocaleString('zh-HK', { timeZone: 'Asia/Hong_Kong' })
        : '',
    }));
  newsCache.set(sym, { ts: Date.now(), data: items });
  return items;
}

async function fetchFinnhubEarningsCached(symbol, apiKey, { ttlMs = 6 * 3600 * 1000, force = false, limiter = defaultFinnhubLimiter, fetchImpl = fetch } = {}) {
  const sym = String(symbol || '').trim().toUpperCase();
  if (!sym || !apiKey) return [];
  const cached = !force ? earningsCache.get(sym) : null;
  if (cached && Date.now() - cached.ts < ttlMs) return cached.data;
  const from = isoDateOffset(-3);
  const to = isoDateOffset(14);
  const res = await finnhubFetchJson(`/calendar/earnings?symbol=${encodeURIComponent(sym)}&from=${from}&to=${to}`, apiKey, { limiter, fetchImpl });
  if (!res.ok || !Array.isArray(res.data?.earningsCalendar)) return cached?.data || [];
  const out = res.data.earningsCalendar.slice(0, 4).map((e) => ({
    date: String(e?.date || ''),
    hour: String(e?.hour || ''),
    epsEstimate: typeof e?.epsEstimate === 'number' ? e.epsEstimate : null,
    epsActual: typeof e?.epsActual === 'number' ? e.epsActual : null,
  }));
  earningsCache.set(sym, { ts: Date.now(), data: out });
  return out;
}

async function syncFinnhubHolidaysOnce(apiKey, { limiter = defaultFinnhubLimiter, fetchImpl = fetch } = {}) {
  if (!apiKey) return { synced: false, count: 0 };
  if (Date.now() - lastHolidaySyncMs < 24 * 3600 * 1000) return { synced: true, cached: true, count: 0 };
  const res = await finnhubFetchJson('/stock/market-holiday?exchange=US', apiKey, { limiter, fetchImpl });
  if (res.ok && Array.isArray(res.data?.data)) {
    const count = mergeFinnhubHolidays(res.data.data);
    lastHolidaySyncMs = Date.now();
    return { synced: true, count };
  }
  return { synced: false, count: 0, error: res.error || 'holiday_sync_failed' };
}

/* ---- Alpaca Market Data Basic (Read-Only Data Host Only) ---- */

function alpacaHeaders(creds) {
  return {
    'APCA-API-KEY-ID': creds.key,
    'APCA-API-SECRET-KEY': creds.secret,
    Accept: 'application/json',
  };
}

async function fetchAlpacaSnapshots(symbols, session = 'REGULAR', { fetchImpl = fetch, timeoutMs = 8000 } = {}) {
  const creds = getAlpacaCreds();
  const list = Array.from(new Set((Array.isArray(symbols) ? symbols : []).map((s) => String(s || '').trim().toUpperCase()).filter(Boolean))).slice(0, 50);
  if (!creds || !list.length) return {};

  const feed = session === 'OVERNIGHT' ? 'overnight' : 'iex';
  const mapSnap = (sym, snap, feedLabel) => {
    const trade = snap?.latestTrade || snap?.trade || null;
    const quote = snap?.latestQuote || snap?.quote || null;
    const price = Number(trade?.p) || 0;
    const bid = Number(quote?.bp) || 0;
    const ask = Number(quote?.ap) || 0;
    const tMs = trade?.t ? Date.parse(trade.t) : (quote?.t ? Date.parse(quote.t) : 0);
    const prevClose = Number(snap?.prevDailyBar?.c) || Number(snap?.dailyBar?.o) || price || 0;
    const mid = bid > 0 && ask >= bid ? (bid + ask) / 2 : 0;
    const spreadPct = mid > 0 ? round4(((ask - bid) / mid) * 100) : null;
    const dayVol = Number(snap?.dailyBar?.v) || 0;
    if (!(price > 0) && !(mid > 0)) return null;
    const chosenPx = price > 0 ? round2(price) : round2(mid);
    return {
      symbol: sym,
      price: chosenPx,
      bid: bid > 0 ? round2(bid) : null,
      ask: ask > 0 ? round2(ask) : null,
      spreadPct,
      hasBidAsk: bid > 0 && ask >= bid,
      hasLiveTrade: price > 0,
      hasSessionVolume: dayVol > 0 || (Number(trade?.s) || 0) > 0,
      quoteTimeMs: Number.isFinite(tMs) && tMs > 0 ? tMs : 0,
      volume: dayVol,
      tradeSize: Number(trade?.s) || 0,
      prevClose: prevClose > 0 ? round2(prevClose) : chosenPx,
      changePct: prevClose > 0 ? round2(((chosenPx - prevClose) / prevClose) * 100) : 0,
      source: feedLabel,
      indicativeOnly: !(price > 0),
    };
  };

  try {
    const symParam = encodeURIComponent(list.join(','));
    const snapUrl = `https://data.alpaca.markets/v2/stocks/snapshots?symbols=${symParam}&feed=${feed}`;
    const r = await fetchImpl(snapUrl, {
      headers: alpacaHeaders(creds),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const out = {};
    if (r.ok) {
      const json = await r.json().catch(() => ({}));
      const feedLabel = feed === 'overnight' ? 'Alpaca Overnight' : 'Alpaca IEX';
      for (const sym of list) {
        const mapped = mapSnap(sym, json?.[sym], feedLabel);
        if (mapped) out[sym] = mapped;
      }
      if (Object.keys(out).length) {
        alpacaLastStatus = 'ok';
        return out;
      }
      alpacaLastStatus = 'empty';
    } else {
      alpacaLastStatus = `http_${r.status}`;
    }

    // Fallback for overnight if snapshots endpoint does not support feed=overnight on free tier
    if (feed === 'overnight') {
      const [tRes, qRes] = await Promise.allSettled([
        fetchImpl(`https://data.alpaca.markets/v2/stocks/trades/latest?symbols=${symParam}&feed=overnight`, {
          headers: alpacaHeaders(creds),
          signal: AbortSignal.timeout(timeoutMs),
        }),
        fetchImpl(`https://data.alpaca.markets/v2/stocks/quotes/latest?symbols=${symParam}&feed=overnight`, {
          headers: alpacaHeaders(creds),
          signal: AbortSignal.timeout(timeoutMs),
        }),
      ]);
      const trades = tRes.status === 'fulfilled' && tRes.value.ok ? (await tRes.value.json().catch(() => ({}))).trades || {} : {};
      const quotes = qRes.status === 'fulfilled' && qRes.value.ok ? (await qRes.value.json().catch(() => ({}))).quotes || {} : {};
      for (const sym of list) {
        const mapped = mapSnap(sym, { latestTrade: trades[sym], latestQuote: quotes[sym] }, 'Alpaca Overnight');
        if (mapped) out[sym] = mapped;
      }
      if (Object.keys(out).length) alpacaLastStatus = 'ok';
      return out;
    }
    return out;
  } catch {
    return {};
  }
}

async function fetchAlpacaBars(symbol, timeframe = '5Min', limit = 120, { fetchImpl = fetch, timeoutMs = 8000 } = {}) {
  const creds = getAlpacaCreds();
  const sym = String(symbol || '').trim().toUpperCase();
  if (!creds || !/^[A-Z0-9.\-]{1,12}$/.test(sym)) return null;
  const cacheKey = `${sym}:${timeframe}:${limit}`;
  const cached = alpacaBarCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < 45 * 1000) return cached.data;
  try {
    const startIso = new Date(Date.now() - (timeframe === '1Min' ? 2 : 4) * 86400000).toISOString();
    const url = `https://data.alpaca.markets/v2/stocks/bars?symbols=${encodeURIComponent(sym)}&timeframe=${encodeURIComponent(timeframe)}&limit=${limit}&start=${encodeURIComponent(startIso)}&feed=iex`;
    const r = await fetchImpl(url, {
      headers: alpacaHeaders(creds),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!r.ok) return null;
    const j = await r.json().catch(() => ({}));
    const rawBars = Array.isArray(j?.bars?.[sym]) ? j.bars[sym] : [];
    const candles = rawBars
      .map((b) => {
        const t = Date.parse(b.t);
        const close = Number(b.c);
        if (!Number.isFinite(t) || !Number.isFinite(close) || close <= 0) return null;
        return {
          t,
          open: Number(b.o) > 0 ? Number(b.o) : close,
          high: Number(b.h) > 0 ? Number(b.h) : close,
          low: Number(b.l) > 0 ? Number(b.l) : close,
          close,
          volume: Number(b.v) || 0,
          barSession: getUsMarketSession(t).session,
          source: timeframe === '1Min' ? 'Alpaca IEX 1m' : 'Alpaca IEX',
        };
      })
      .filter(Boolean);
    if (candles.length >= 10) {
      alpacaBarCache.set(cacheKey, { ts: Date.now(), data: candles });
      return candles;
    }
    return null;
  } catch {
    return null;
  }
}

/* ---- Yahoo Finance Chart Loader (Annotated by Session) ---- */

async function fetchYahooChartRaw(symbol, interval = '5m', range = '5d', { fetchImpl = fetch, timeoutMs = 8000 } = {}) {
  const clean = String(symbol || '').trim().toUpperCase();
  if (!/^[A-Z0-9.\-]{1,12}$/.test(clean)) return null;
  if (Date.now() < yahooCooldownUntilMs) return null;

  const cacheKey = `${clean}:${interval}:${range}`;
  const cached = yahooBarCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < 2.5 * 60 * 1000) return cached.data;

  const hosts = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];
  let rateLimited = 0;
  for (const host of hosts) {
    try {
      const url = `https://${host}/v8/finance/chart/${encodeURIComponent(clean)}?interval=${encodeURIComponent(interval)}&range=${encodeURIComponent(range)}&includePrePost=true`;
      const r = await fetchImpl(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OneCorpBot/2.0)' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (r.status === 429) {
        rateLimited++;
        continue;
      }
      if (!r.ok) continue;
      const j = await r.json().catch(() => null);
      const res = j?.chart?.result?.[0];
      if (!res || !res.meta) return null;
      const ts = Array.isArray(res.timestamp) ? res.timestamp : [];
      const q = res.indicators?.quote?.[0] || {};
      const candles = [];
      for (let i = 0; i < ts.length; i++) {
        const close = Number(q.close?.[i]);
        if (!Number.isFinite(close) || close <= 0) continue;
        const t = ts[i] * 1000;
        candles.push({
          t,
          open: Number(q.open?.[i]) > 0 ? Number(q.open[i]) : close,
          high: Number(q.high?.[i]) > 0 ? Number(q.high[i]) : close,
          low: Number(q.low?.[i]) > 0 ? Number(q.low[i]) : close,
          close,
          volume: Number(q.volume?.[i]) || 0,
          barSession: getUsMarketSession(t).session,
          source: 'Yahoo',
        });
      }
      const payload = { meta: res.meta, candles };
      yahooBarCache.set(cacheKey, { ts: Date.now(), data: payload });
      if (yahooBarCache.size > 120) {
        const oldest = Array.from(yahooBarCache.entries()).sort((a, b) => a[1].ts - b[1].ts).slice(0, 40);
        for (const [k] of oldest) yahooBarCache.delete(k);
      }
      return payload;
    } catch {
      // Try secondary host
    }
  }
  if (rateLimited >= hosts.length) yahooCooldownUntilMs = Date.now() + 60000;
  return null;
}

async function fetchSessionCandles(symbol, sessionInfo, { fetchImpl = fetch, preferOneMin = false } = {}) {
  const isExt = sessionInfo && (sessionInfo.session === 'PRE' || sessionInfo.session === 'AFTER');
  // In fast REGULAR scalping mode, prefer Alpaca IEX 1m bars when configured
  if (preferOneMin && isAlpacaConfigured()) {
    const a1m = await fetchAlpacaBars(symbol, '1Min', 120, { fetchImpl });
    if (a1m && a1m.length >= 15) return a1m;
  }
  // In Pre/After sessions prefer Alpaca IEX 5m bars when configured (real extended volume!)
  if (isExt && isAlpacaConfigured()) {
    const aBars = await fetchAlpacaBars(symbol, '5Min', 120, { fetchImpl });
    if (aBars && aBars.length >= 15) return aBars;
  }
  const yData = await fetchYahooChartRaw(symbol, '5m', '5d', { fetchImpl });
  if (yData && yData.candles.length >= 15) return yData.candles;
  if (isAlpacaConfigured()) {
    const aBars = await fetchAlpacaBars(symbol, '5Min', 120, { fetchImpl });
    if (aBars && aBars.length >= 10) return aBars;
  }
  const yDaily = await fetchYahooChartRaw(symbol, '1d', '3mo', { fetchImpl });
  return yDaily?.candles || null;
}

/* ---- Full-US Screener (NYSE / NASDAQ / AMEX Large, Mid & Small Caps) ---- */

async function screenUsMarket({ sessionInfo, positions = [], watchSymbols = [], maxFinalists = 14, profile = {}, fetchImpl = fetch } = {}) {
  const minPrice = Number(profile.minPrice) || 5;
  const minAvgVol = Number(profile.minAvgVol) || 500000;
  const minDollarVol = Number(profile.minDollarVol) || 5000000;

  let rawCandidates = [];
  let screenerSource = 'Yahoo Screener';
  let screenerError = '';

  const nowMs = Date.now();
  if (screenerCache.data && nowMs - screenerCache.ts < 4 * 60 * 1000) {
    rawCandidates = screenerCache.data.items;
    screenerSource = screenerCache.data.source;
  } else {
    const scrIds = ['most_actives', 'day_gainers', 'day_losers', 'small_cap_gainers', 'aggressive_small_caps'];
    const results = await Promise.allSettled(
      scrIds.map(async (id) => {
        const url = `https://query1.finance.yahoo.com/v1/finance/screener/predefined/saved?formatted=false&scrIds=${id}&count=40`;
        const r = await fetchImpl(url, {
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OneCorpBot/2.0)' },
          signal: AbortSignal.timeout(8000),
        });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const j = await r.json().catch(() => null);
        return j?.finance?.result?.[0]?.quotes || [];
      })
    );
    const seen = new Map();
    for (const res of results) {
      if (res.status !== 'fulfilled' || !Array.isArray(res.value)) continue;
      for (const q of res.value) {
        const sym = String(q?.symbol || '').trim().toUpperCase();
        if (!/^[A-Z0-9.\-]{1,10}$/.test(sym) || seen.has(sym)) continue;
        seen.set(sym, q);
      }
    }
    rawCandidates = Array.from(seen.values());

    // Fallback to Nasdaq public screener if Yahoo screeners fail completely
    if (!rawCandidates.length) {
      try {
        const nr = await fetchImpl('https://api.nasdaq.com/api/screener/stocks?tableonly=true&limit=150&offset=0&download=false', {
          headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json', Origin: 'https://www.nasdaq.com', Referer: 'https://www.nasdaq.com/' },
          signal: AbortSignal.timeout(8000),
        });
        if (nr.ok) {
          const nj = await nr.json().catch(() => null);
          const rows = Array.isArray(nj?.data?.table?.rows) ? nj.data.table.rows : [];
          rawCandidates = rows.map((row) => ({
            symbol: String(row.symbol || '').trim().toUpperCase(),
            exchange: 'NASDAQ',
            regularMarketPrice: Number(String(row.lastsale || '').replace(/[^\d.]/g, '')) || 0,
            regularMarketChangePercent: Number(String(row.pctchange || '').replace(/[^\d.\-]/g, '')) || 0,
            regularMarketVolume: 0,
            averageDailyVolume3Month: 0,
            marketCap: Number(String(row.marketCap || '').replace(/[^\d]/g, '')) || 0,
            isNasdaqFallback: true,
          })).filter((x) => /^[A-Z0-9.\-]{1,10}$/.test(x.symbol));
          screenerSource = 'Nasdaq Screener (備用)';
        } else {
          screenerError = `Yahoo 與 Nasdaq Screener 暫不可用（HTTP ${nr.status}）`;
        }
      } catch (err) {
        screenerError = `全市場初篩失敗：${err?.message || '網絡錯誤'}`;
      }
    }
    if (rawCandidates.length) {
      screenerCache.ts = nowMs;
      screenerCache.data = { items: rawCandidates, source: screenerSource };
    }
  }

  const passed = [];
  for (const q of rawCandidates) {
    const sym = String(q?.symbol || '').trim().toUpperCase();
    const ex = String(q?.exchange || '').toUpperCase();
    if (!/^[A-Z0-9.\-]{1,8}$/.test(sym)) continue;
    if (ex && !US_EXCHANGES.has(ex)) continue;
    // Skip warrants/units/rights/preferred suffixes common in screener noise
    if (/[.\-](W|WS|U|R|P|PR)$/.test(sym)) continue;
    const price = Number(q.regularMarketPrice) || Number(q.postMarketPrice) || Number(q.preMarketPrice) || 0;
    const vol = Number(q.regularMarketVolume) || 0;
    const avgVol = Number(q.averageDailyVolume3Month) || Number(q.averageDailyVolume10Day) || 0;
    const dollarVol = price * Math.max(vol, avgVol);
    if (price < minPrice) continue;
    if (!q.isNasdaqFallback && avgVol < minAvgVol && dollarVol < minDollarVol) continue;
    const chgAbs = Math.abs(Number(q.regularMarketChangePercent) || 0);
    const relVol = avgVol > 0 && vol > 0 ? vol / avgVol : 1;
    const rankScore = Math.min(40, chgAbs * 4) + Math.min(35, relVol * 15) + (dollarVol >= 50000000 ? 25 : dollarVol >= 15000000 ? 15 : 8);
    // Validate Yahoo bid/ask sanity only in regular hours (overnight Yahoo bid/ask is often wildly stale)
    const bid = Number(q.bid) || 0;
    const ask = Number(q.ask) || 0;
    const saneBidAsk = sessionInfo?.session === 'REGULAR' && bid > 0 && ask >= bid && Math.abs((bid + ask) / 2 - price) / price <= 0.03;
    passed.push({
      symbol: sym,
      exchange: ex || 'US',
      price: round2(price),
      changePct: round2(Number(q.regularMarketChangePercent) || 0),
      volume: vol,
      avgVol,
      relVol: round2(relVol),
      dollarVol: Math.round(dollarVol),
      rankScore: round2(rankScore),
      marketCap: Number(q.marketCap) || 0,
      bid: saneBidAsk ? round2(bid) : null,
      ask: saneBidAsk ? round2(ask) : null,
    });
  }

  passed.sort((a, b) => b.rankScore - a.rankScore);

  const finalists = [];
  const metaBySym = {};
  const addSym = (s) => {
    const clean = String(s || '').trim().toUpperCase();
    if (/^[A-Z0-9.\-]{1,10}$/.test(clean) && !finalists.includes(clean)) finalists.push(clean);
  };
  for (const pos of (Array.isArray(positions) ? positions : [])) addSym(pos?.symbol);
  for (const sym of (Array.isArray(watchSymbols) ? watchSymbols : []).slice(0, 6)) addSym(sym);
  for (const item of passed) {
    metaBySym[item.symbol] = item;
    if (finalists.length < maxFinalists) addSym(item.symbol);
  }

  return {
    universeCount: rawCandidates.length,
    passedFilterCount: passed.length,
    finalists,
    metaBySym,
    screenerSource,
    screenerError,
  };
}

/* ---- Session-Aware Verified Quotes (Anti-Stale, Anti-Cross-Source-Mismatch) ---- */

async function fetchVerifiedQuotesBatch(symbols, sessionInfo, { fhKey = '', screenerMeta = {}, maxFinnhubQuotes = 8, fetchImpl = fetch, nowMs = Date.now() } = {}) {
  const list = Array.from(new Set((Array.isArray(symbols) ? symbols : []).map((s) => String(s || '').trim().toUpperCase()).filter(Boolean))).slice(0, 20);
  const quotes = {};
  if (!list.length) return quotes;

  const session = sessionInfo?.session || 'REGULAR';
  const alpacaReady = isAlpacaConfigured();

  const [alpacaSnaps, yahooResults] = await Promise.all([
    alpacaReady ? fetchAlpacaSnapshots(list, session, { fetchImpl }) : Promise.resolve({}),
    Promise.allSettled(list.map((s) => fetchYahooChartRaw(s, '5m', '1d', { fetchImpl }))),
  ]);
  const yahooMap = {};
  yahooResults.forEach((r, idx) => {
    if (r.status === 'fulfilled' && r.value) yahooMap[list[idx]] = r.value;
  });

  // Only call Finnhub /quote during REGULAR hours (Finnhub free /quote does NOT update extended/overnight)
  const fhMap = {};
  if (session === 'REGULAR' && fhKey) {
    const fhTargets = list.slice(0, maxFinnhubQuotes);
    const fhResults = await Promise.allSettled(fhTargets.map((s) => fetchFinnhubQuoteCached(s, fhKey, { session, fetchImpl })));
    fhResults.forEach((r) => {
      if (r.status === 'fulfilled' && r.value && r.value.price > 0) fhMap[r.value.symbol] = r.value;
    });
  }

  for (const sym of list) {
    const ap = alpacaSnaps[sym] || null;
    const yf = yahooMap[sym] || null;
    const fh = fhMap[sym] || null;
    const sm = screenerMeta[sym] || null;

    if (session === 'OVERNIGHT') {
      if (ap && ap.price > 0 && ap.quoteTimeMs > 0) {
        const ageSec = Math.max(0, Math.round((nowMs - ap.quoteTimeMs) / 1000));
        quotes[sym] = {
          ...ap,
          ageSec,
          stale: ageSec > 180,
          anomaly: false,
          delayLabel: 'Alpaca Overnight 實時/衍生',
        };
      } else {
        // Strictly refuse using 19:59 ET after-hours close as overnight price!
        const refPx = Number(yf?.meta?.fulldayPrice) || null;
        quotes[sym] = {
          symbol: sym,
          price: refPx ? round2(refPx) : null,
          prevClose: Number(yf?.meta?.regularMarketPrice) || Number(yf?.meta?.previousClose) || null,
          changePct: 0,
          bid: null,
          ask: null,
          spreadPct: null,
          hasBidAsk: false,
          hasLiveTrade: false,
          hasSessionVolume: false,
          indicativeOnly: true,
          stale: true,
          ageSec: null,
          quoteTimeMs: 0,
          source: 'Yahoo 夜盤參考（無時間戳／無量，不作開倉）',
          delayLabel: '無夜盤即時成交源',
          rejectReason: alpacaReady
            ? 'Alpaca 夜盤暫無呢隻股票嘅有效成交報價。'
            : '未設定免費 Alpaca Market Data Key，現有數據源無夜盤時間戳／成交量／買賣差價，夜盤只監察唔開新倉。',
        };
      }
      continue;
    }

    if (session === 'PRE' || session === 'AFTER') {
      const apAgeSec = ap && ap.quoteTimeMs > 0 ? Math.max(0, Math.round((nowMs - ap.quoteTimeMs) / 1000)) : Infinity;
      if (ap && ap.price > 0 && ap.quoteTimeMs > 0 && apAgeSec <= 180) {
        quotes[sym] = {
          ...ap,
          ageSec: apAgeSec,
          stale: apAgeSec > 120,
          anomaly: false,
          delayLabel: 'Alpaca IEX 即時（單一交易所）',
        };
      } else {
        if (ap && apAgeSec > 180) alpacaLastStatus = 'stale_prev_day';
        if (yf && yf.candles.length) {
          // Only accept Yahoo bar if its timestamp is ACTUALLY inside the current PRE/AFTER session window
          const lastBar = yf.candles[yf.candles.length - 1];
          const barSess = getUsMarketSession(lastBar.t);
          const inCurrentWindow = barSess.session === session && barSess.usDate === sessionInfo.usDate;
          const ageSec = lastBar.t > 0 ? Math.max(0, Math.round((nowMs - lastBar.t) / 1000)) : null;
          const prevClose = Number(yf.meta?.previousClose) || Number(yf.meta?.chartPreviousClose) || lastBar.close;
          quotes[sym] = {
            symbol: sym,
            price: round2(lastBar.close),
            prevClose: round2(prevClose),
            changePct: prevClose > 0 ? round2(((lastBar.close - prevClose) / prevClose) * 100) : 0,
            bid: null,
            ask: null,
            spreadPct: null,
            hasBidAsk: false,
            hasLiveTrade: inCurrentWindow,
            hasSessionVolume: false,
            indicativeOnly: true, // Yahoo extended bars have volume=0 and no bid/ask
            stale: !inCurrentWindow || (ageSec !== null && ageSec > 360),
            ageSec,
            quoteTimeMs: lastBar.t,
            source: session === 'PRE' ? 'Yahoo 盤前價（無成交量／差價）' : 'Yahoo 盤後價（無成交量／差價）',
            delayLabel: '約數秒至十幾秒延遲（缺量與差價）',
            rejectReason: inCurrentWindow
              ? '盤前／盤後未接 Alpaca 即時買賣價與成交量，只監察持倉唔開新倉。'
              : '最新報價唔屬於當前延長時段，拒絕用舊價。',
          };
        }
      }
      continue;
    }

    // REGULAR session
    const yfLastBar = yf?.candles?.length ? yf.candles[yf.candles.length - 1] : null;
    const yfRegPx = Number(yf?.meta?.regularMarketPrice) || yfLastBar?.close || 0;
    const yfTimeMs = Number(yf?.meta?.regularMarketTime) > 0 ? Number(yf.meta.regularMarketTime) * 1000 : (yfLastBar?.t || 0);
    const primaryPx = ap?.price || fh?.price || yfRegPx;
    if (!(primaryPx > 0)) continue;

    // Cross-source discrepancy check (>2.5% divergence -> anomaly halt new entry)
    let anomaly = false;
    let rejectReason = '';
    if (fh?.price > 0 && yfRegPx > 0 && Math.abs(fh.price - yfRegPx) / yfRegPx > 0.025) {
      anomaly = true;
      rejectReason = `報價差異異常：Finnhub $${fh.price} vs Yahoo $${round2(yfRegPx)}（>${2.5}%）`;
    }

    const qTimeMs = ap?.quoteTimeMs || fh?.quoteTimeMs || yfTimeMs || 0;
    const ageSec = qTimeMs > 0 ? Math.max(0, Math.round((nowMs - qTimeMs) / 1000)) : null;
    const bid = ap?.bid || sm?.bid || null;
    const ask = ap?.ask || sm?.ask || null;
    const hasBidAsk = Boolean(bid > 0 && ask >= bid);
    const spreadPct = hasBidAsk ? round4(((ask - bid) / ((bid + ask) / 2)) * 100) : null;
    const prevClose = ap?.prevClose || fh?.prevClose || Number(yf?.meta?.previousClose) || primaryPx;
    const srcParts = [];
    if (ap?.price) srcParts.push('Alpaca IEX');
    if (fh?.price) srcParts.push('Finnhub');
    if (!srcParts.length && yfRegPx) srcParts.push('Yahoo 5m');

    quotes[sym] = {
      symbol: sym,
      price: round2(primaryPx),
      prevClose: round2(prevClose),
      changePct: prevClose > 0 ? round2(((primaryPx - prevClose) / prevClose) * 100) : 0,
      bid,
      ask,
      spreadPct,
      hasBidAsk,
      hasLiveTrade: true,
      hasSessionVolume: true,
      indicativeOnly: false,
      stale: ageSec !== null ? ageSec > 360 : false, // Allow 5m bar latency up to 6m if only Yahoo
      ageSec,
      quoteTimeMs: qTimeMs,
      source: srcParts.join('+'),
      delayLabel: ap?.price ? 'Alpaca IEX 即時' : fh?.price ? 'Finnhub 近實時' : 'Yahoo 約數秒延遲',
      anomaly,
      rejectReason,
    };
  }

  return quotes;
}

module.exports = {
  US_EXCHANGES,
  createFinnhubLimiter,
  defaultFinnhubLimiter,
  clearMarketDataCaches,
  isAlpacaConfigured,
  getMarketDataDiagnostics,
  finnhubFetchJson,
  fetchFinnhubQuoteCached,
  fetchFinnhubNewsCached,
  fetchFinnhubEarningsCached,
  syncFinnhubHolidaysOnce,
  fetchAlpacaSnapshots,
  fetchAlpacaBars,
  fetchYahooChartRaw,
  fetchSessionCandles,
  screenUsMarket,
  fetchVerifiedQuotesBatch,
};
