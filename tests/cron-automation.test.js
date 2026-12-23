'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const {
  EVELYN_SCAN_UNIVERSE,
  pickRotatingScanBatch,
  buildLastScanReport,
} = require('../lib/short-term-trader');
const { fetchWeatherReport } = require('../lib/weather-map');
const { stripEmojis } = require('../lib/evidence-guard');

function extractFunc(src, marker) {
  const start = src.indexOf(marker);
  assert.ok(start >= 0, `Could not find ${marker}`);
  const parenStart = src.indexOf('(', start);
  let pDepth = 0;
  let bodySearchFrom = start;
  for (let i = parenStart; i < src.length; i++) {
    if (src[i] === '(') pDepth++;
    else if (src[i] === ')') {
      pDepth--;
      if (pDepth === 0) {
        bodySearchFrom = i + 1;
        break;
      }
    }
  }
  const braceStart = src.indexOf('{', bodySearchFrom);
  let depth = 0;
  for (let i = braceStart; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error(`Unclosed function ${marker}`);
}

(async () => {
  const serverSrc = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');

  // 1. Evelyn 28-stock rotating scan batch & lastScanReport
  assert.ok(EVELYN_SCAN_UNIVERSE.length >= 28, `Expected >=28 stocks, got ${EVELYN_SCAN_UNIVERSE.length}`);
  const b0 = pickRotatingScanBatch({ positions: ['NVDA'], watchSymbols: ['TSLA'], batchSize: 12, seedNum: 0 });
  const b1 = pickRotatingScanBatch({ positions: ['NVDA'], watchSymbols: ['TSLA'], batchSize: 12, seedNum: 12 });
  const b2 = pickRotatingScanBatch({ positions: ['NVDA'], watchSymbols: ['TSLA'], batchSize: 12, seedNum: 24 });
  assert.strictEqual(b0.length, 12);
  assert.strictEqual(b1.length, 12);
  assert.notDeepStrictEqual(b0.slice(2), b1.slice(2), 'Rotating batch must advance cursor');
  const uniqueScanned = new Set([...b0, ...b1, ...b2]);
  assert.ok(uniqueScanned.size >= 24, `Expected broad universe coverage, got ${uniqueScanned.size}`);

  const noTradeRep = buildLastScanReport({
    indicatorsMap: {
      AMD: { symbol: 'AMD', score: 62, price: 142.5, signal: 'HOLD', signalLabel: '觀望', rsi14: 55, suggestedStop: 138, suggestedTarget: 152 },
      PLTR: { symbol: 'PLTR', score: 54, price: 78.1, signal: 'HOLD', signalLabel: '觀望', rsi14: 61, suggestedStop: 75, suggestedTarget: 84 },
    },
    symbolsScanned: b0,
    executedTrades: [],
    circuitBreakerActive: false,
    checkedAt: '09:30:00',
  });
  assert.strictEqual(noTradeRep.opened, false);
  assert.strictEqual(noTradeRep.scannedCount, 12);
  assert.strictEqual(noTradeRep.topCandidate.symbol, 'AMD');
  assert.ok(noTradeRep.noTradeReason.includes('AMD') && noTradeRep.noTradeReason.includes('62'), noTradeRep.noTradeReason);
  console.log(`PASS [Evelyn rotating scan]: universe=${EVELYN_SCAN_UNIVERSE.length}, coverage=${uniqueScanned.size}, reason="${noTradeRep.noTradeReason}"`);

  // 2. Nathan buildBusPushMessage (zero emoji, official minutes, no hardcoded wrong shift wording)
  const buildBusPushSrc = extractFunc(serverSrc, 'function buildBusPushMessage(');
  const ctxBus = { Math, Number, String, Array };
  vm.runInNewContext(buildBusPushSrc, ctxBus);
  const busMsg = ctxBus.buildBusPushMessage(
    { company: 'KMB', route: '961', destName: '屯門(山景邨)', stopName: '利源東街', walkMinutes: 6 },
    { within30: [{ mins: 9, hkTime: '17:39' }, { mins: 21, hkTime: '17:51' }], arrivals: [] }
  );
  assert.strictEqual(busMsg.hasBusWithin30, true);
  assert.ok(busMsg.title.includes('961') && busMsg.title.includes('9 分鐘'), busMsg.title);
  assert.ok(busMsg.body.includes('利源東街') && busMsg.body.includes('17:39'), busMsg.body);
  assert.ok(!/\p{Extended_Pictographic}/gu.test(busMsg.title + busMsg.body), 'Bus push must have zero emoji');
  console.log('PASS [Nathan bus push]:', busMsg.title, '|', busMsg.body);

  // 3. Push failure logging + missedPushes fallback (isolated in-memory runtime files)
  const memFiles = new Map([
    ['push.json', { subscriptions: [] }],
    ['push_logs.json', { items: [] }],
    ['pending.json', { drafts: [], health: {}, missedPushes: [] }],
  ]);
  const ctxPush = {
    stripEmojis,
    console: { error() {}, log() {} },
    Date, Math, Number, String, Boolean, Array, JSON,
    configureWebPush: () => {},
    webpush: { sendNotification: async () => { throw Object.assign(new Error('Gone'), { statusCode: 410 }); } },
    readRuntimeJson: (k, def) => JSON.parse(JSON.stringify(memFiles.get(k) ?? def)),
    writeRuntimeJson: (k, v) => memFiles.set(k, JSON.parse(JSON.stringify(v))),
  };
  vm.runInNewContext(extractFunc(serverSrc, 'function recordPushLog(') + '\n' + extractFunc(serverSrc, 'async function dispatchWebPush('), ctxPush);

  // 3a. 0 devices -> logs failure & saves missedPushes
  const r0 = await ctxPush.dispatchWebPush({ title: '961 測試推送 🚀', body: '利源東街 9 分鐘到站', url: '/?view=tools&tool=trip' });
  assert.strictEqual(r0.ok, false);
  assert.strictEqual(r0.sent, 0);
  assert.strictEqual(r0.fallbackSaved, true);
  assert.strictEqual(memFiles.get('push_logs.json').items.length, 1);
  assert.strictEqual(memFiles.get('push_logs.json').items[0].ok, false);
  assert.ok(!/\p{Extended_Pictographic}/gu.test(memFiles.get('push_logs.json').items[0].title), 'Push log stripped emoji');
  assert.strictEqual(memFiles.get('pending.json').missedPushes.length, 1);

  // 3b. 410 expired subscription -> pruned & fallback saved
  memFiles.set('push.json', { subscriptions: [{ endpoint: 'https://push.example/expired' }] });
  const r1 = await ctxPush.dispatchWebPush({ title: '測試過期訂閱', body: '內容', url: '/' });
  assert.strictEqual(r1.ok, false);
  assert.strictEqual(memFiles.get('push.json').subscriptions.length, 0, '410 subscription must be pruned');
  assert.strictEqual(memFiles.get('push_logs.json').items.length, 2);
  console.log('PASS [push logs & fallback]: 0-device fallback + 410 prune logged');

  // 4. Claire async morning briefing combining Open-Meteo weather (mocked), events, Marcus spend/drafts, Evelyn return/mover, Vance BaZi
  const ctxBrief = {
    stripEmojis,
    fetchWeatherReport,
    computeBaZiChart: () => ({ dayPillar: '甲子', elements: { 水: 3, 木: 2 } }),
    sanitizePaperPortfolio: (p) => p,
    readRuntimeJson: (k, def) => (k === 'pending.json' ? { drafts: [{ id: 1 }, { id: 2 }, { id: 3 }] } : def),
    Math, Number, String, Array, Object,
  };
  vm.runInNewContext(
    extractFunc(serverSrc, 'function buildMorningBriefingPayload(') + '\n' + extractFunc(serverSrc, 'async function buildMorningBriefingPayloadAsync('),
    ctxBrief
  );
  const mockWeatherFetch = async () => ({
    ok: true,
    json: async () => ({
      current: { time: '2026-12-23T08:00', temperature_2m: 20, apparent_temperature: 19, relative_humidity_2m: 80, weather_code: 61, precipitation: 1.2, wind_speed_10m: 15 },
      daily: { time: ['2026-12-23'], weather_code: [61], temperature_2m_max: [22], temperature_2m_min: [17], precipitation_probability_max: [70], precipitation_sum: [5.4] },
    }),
  });
  const brief = await ctxBrief.buildMorningBriefingPayloadAsync({
    events: [{ date: '2026-12-23', time: '10:00', title: '團隊會議' }],
    budgetStats: { month: '2026-12', spend: 8200, budget: 10000 },
    paperPortfolio: { initialCash: 10000, cash: 5000, positions: [{ symbol: 'NVDA', shares: 40, lastPrice: 140, avgCost: 130, dayChangePct: 4.2 }] },
  }, '2026-12-23', mockWeatherFetch);
  assert.ok(brief.title.includes('Claire 晨早簡報'), brief.title);
  assert.ok(brief.body.includes('團隊會議'), brief.body);
  assert.ok(brief.body.includes('記住帶遮'), brief.body);
  assert.ok(brief.body.includes('待審3筆'), brief.body);
  assert.ok(brief.body.includes('NVDA +4.2%'), brief.body);
  assert.ok(brief.body.includes('娛樂參考'), brief.body);
  assert.ok(!/\p{Extended_Pictographic}/gu.test(brief.title + brief.body), 'Briefing must have zero emoji');
  console.log('PASS [Claire morning briefing]:', brief.body);

  // 5. Cron wiring guards in server.js (Marcus draft backlog alert + Evelyn swing alert dedupe keys)
  assert.ok(serverSrc.includes('marcus:drafts:${hkDate}'), 'Marcus daily draft backlog dedupe key present');
  assert.ok(serverSrc.includes('swing:${pos.symbol}:${hkDate}:'), 'Evelyn swing alert dedupe key present');
  assert.ok(serverSrc.includes('buildMorningBriefingPayloadAsync(state, hkDate)'), 'Cron uses async briefing');
  console.log('PASS [cron dedupe wiring]: marcus:drafts & evelyn swing keys verified');

  console.log('ALL cron-automation tests PASSED (5/5)');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
