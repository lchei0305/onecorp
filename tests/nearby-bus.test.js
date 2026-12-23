'use strict';
const assert = require('assert');
const {
  haversineMeters,
  isWithinHongKong,
  findNearestStops,
  groupStopEtaRows,
  lookupNearbyBuses,
  COVERAGE_NOTE,
} = require('../lib/nearby-bus');
const { parseCantoneseIntent } = require('../lib/cantonese-intent');
const { createToolRegistry } = require('../lib/tool-registry');

const EMOJI_RE = /\p{Extended_Pictographic}/gu;

async function runTests() {
  let passed = 0;
  async function test(name, fn) {
    const info = await fn();
    passed++;
    console.log(`PASS [${name}]${info ? `: ${info}` : ''}`);
  }

  await test('haversineMeters & isWithinHongKong', async () => {
    const d = haversineMeters(22.3854, 113.9781, 22.3875, 113.9781);
    assert.ok(d > 200 && d < 260, `Expected ~233m, got ${d}`);
    assert.strictEqual(isWithinHongKong(22.3854, 113.9781), true);
    assert.strictEqual(isWithinHongKong(0, 0), false);
    assert.strictEqual(isWithinHongKong(35.68, 139.76), false);
    assert.strictEqual(isWithinHongKong(NaN, 114.1), false);
    return `dist=${Math.round(d)}m, (0,0)=false`;
  });

  await test('findNearestStops sorting, walkMinutes & 450m->850m fallback', async () => {
    const stopMap = new Map([
      ['S1', { nameTc: '兆麟政府大樓', nameEn: 'Siu Lun', lat: 22.3865, lng: 113.9781 }],
      ['S2', { nameTc: '青善遊樂場', nameEn: 'Tsing Sin', lat: 22.3880, lng: 113.9781 }],
      ['S_FAR', { nameTc: '遠站', nameEn: 'Far Stop', lat: 22.3910, lng: 113.9781 }],
    ]);
    const res1 = findNearestStops(stopMap, 22.3854, 113.9781, { radiusMeters: 450, maxStops: 4 });
    assert.strictEqual(res1.expandedRadius, false);
    assert.strictEqual(res1.stops.length, 2);
    assert.strictEqual(res1.stops[0].stopId, 'S1');
    assert.ok(res1.stops[0].walkMinutes >= 1);

    const res2 = findNearestStops(stopMap, 22.3854, 113.9781, { radiusMeters: 50, maxStops: 4, fallbackRadiusMeters: 850 });
    assert.strictEqual(res2.expandedRadius, true);
    assert.strictEqual(res2.stops.length, 3);
    return `near=${res1.stops.map((s) => `${s.stopId}:${s.distMeters}m`).join(',')}, fallback=${res2.stops.length}`;
  });

  await test('groupStopEtaRows filters null/past, dedupes service_type, sorts & filters', async () => {
    const nowMs = Date.parse('2026-12-23T14:00:00Z');
    const rows = [
      { co: 'KMB', route: '252S', dir: 'I', dest_tc: '置樂', eta: null },
      { co: 'KMB', route: '52X', dir: 'I', dest_tc: '屯門市中心', eta: '2026-12-23T13:57:00Z' }, // past >60s
      { co: 'KMB', route: '961', dir: 'O', service_type: 1, dest_tc: '灣仔', eta: '2026-12-23T14:05:00Z' },
      { co: 'KMB', route: '961', dir: 'O', service_type: 2, dest_tc: '灣仔', eta: '2026-12-23T14:05:25Z' }, // dup within 45s
      { co: 'KMB', route: '961', dir: 'O', service_type: 1, dest_tc: '灣仔', eta: '2026-12-23T14:15:00Z' },
      { co: 'LWB', route: 'A33X', dir: 'O', dest_tc: '機場', eta: '2026-12-23T14:02:00Z' },
      { co: 'KMB', route: '260X', dir: 'O', dest_tc: '紅磡站', eta: '2026-12-23T15:30:00Z' }, // >60m
    ];
    const all = groupStopEtaRows(rows, { nowMs, maxWindowMin: 60 });
    assert.strictEqual(all.length, 2);
    assert.strictEqual(all[0].route, 'A33X');
    assert.strictEqual(all[0].companyLabel, '龍運');
    assert.strictEqual(all[1].route, '961');
    assert.strictEqual(all[1].arrivals.length, 2, 'Duplicate service_type arrival must be merged');

    const byRoute = groupStopEtaRows(rows, { nowMs, routeFilter: '961' });
    assert.strictEqual(byRoute.length, 1);
    assert.strictEqual(byRoute[0].route, '961');

    const byDest = groupStopEtaRows(rows, { nowMs, destHint: '機場' });
    assert.strictEqual(byDest.length, 1);
    assert.strictEqual(byDest[0].route, 'A33X');
    return `all=${all.map((r) => `${r.route}:${r.soonestMin}m`).join(',')}`;
  });

  await test('lookupNearbyBuses happy path, missing GPS, out-of-HK & midnight empty', async () => {
    const nowMs = Date.parse('2026-12-23T14:00:00Z');
    const stopMap = new Map([
      ['S1', { nameTc: '兆麟政府大樓', nameEn: 'Siu Lun', lat: 22.3865, lng: 113.9781 }],
    ]);
    const noGps = await lookupNearbyBuses({ lat: null, lng: null, getKmbStopMap: async () => stopMap, fetchStopEta: async () => ({}) });
    assert.strictEqual(noGps.ok, false);
    assert.ok(noGps.error.includes('GPS'));

    const outHk = await lookupNearbyBuses({ lat: 0, lng: 0, getKmbStopMap: async () => stopMap, fetchStopEta: async () => ({}) });
    assert.strictEqual(outHk.ok, false);
    assert.ok(outHk.error.includes('香港'));

    const happy = await lookupNearbyBuses({
      lat: 22.3854,
      lng: 113.9781,
      getKmbStopMap: async () => stopMap,
      fetchStopEta: async () => ({
        data: [
          { co: 'KMB', route: '961', dir: 'O', dest_tc: '灣仔', eta: '2026-12-23T14:04:00Z' },
          { co: 'KMB', route: '52X', dir: 'I', dest_tc: '屯門市中心', eta: '2026-12-23T14:01:00Z' },
        ],
      }),
      nowMs,
    });
    assert.strictEqual(happy.ok, true);
    assert.strictEqual(happy.routeCount, 2);
    assert.strictEqual(happy.coverageNote, COVERAGE_NOTE);
    assert.ok(happy.summary.includes('兆麟政府大樓') && happy.summary.includes('52X'));
    assert.ok(!EMOJI_RE.test(happy.summary), 'Summary must contain zero emojis');

    const empty = await lookupNearbyBuses({
      lat: 22.3854,
      lng: 113.9781,
      getKmbStopMap: async () => stopMap,
      fetchStopEta: async () => ({ data: [{ co: 'KMB', route: '961', dir: 'O', dest_tc: '灣仔', eta: null }] }),
      nowMs,
    });
    assert.strictEqual(empty.ok, true);
    assert.strictEqual(empty.routeCount, 0);
    assert.ok(empty.emptyNote && empty.emptyNote.includes('尾班車'));
    return `happy=${happy.routeCount} routes, empty honest`;
  });

  await test('parseCantoneseIntent routes nearby bus query to nathan', async () => {
    const intent = parseCantoneseIntent('我附近有咩巴士即到');
    assert.strictEqual(intent.colleague, 'nathan');
    assert.strictEqual(intent.intentType, 'query');
    return `colleague=${intent.colleague}, intentType=${intent.intentType}`;
  });

  await test('tool registry bus_nearby_eta with and without GPS', async () => {
    const reg = createToolRegistry({
      liveLookupNearbyBuses: async ({ lat, lng }) => ({
        ok: true,
        stops: [{ stopId: 'S1', nameTc: '兆麟政府大樓', distMeters: 120, walkMinutes: 2, routes: [{ route: '961' }] }],
        routeCount: 1,
        checkedAt: '22:00:00',
        summary: `兆麟政府大樓(120米)：961 往灣仔(4分) [${lat.toFixed(2)},${lng.toFixed(2)}]`,
      }),
    });
    const noGps = await reg.execute('bus_nearby_eta', {}, { userLat: null, userLng: null, state: {} });
    assert.strictEqual(noGps.ok, false);
    assert.ok(noGps.error.includes('GPS'));

    const withGps = await reg.execute('bus_nearby_eta', {}, { userLat: 22.3854, userLng: 113.9781, state: {} });
    assert.strictEqual(withGps.ok, true);
    assert.strictEqual(withGps.facts.stopCount, 1);
    assert.strictEqual(withGps.facts.routeCount, 1);
    assert.ok(withGps.after.includes('兆麟政府大樓'));
    return `noGps=ok:false, withGps=${withGps.facts.nearestStop}`;
  });

  console.log(`\nALL nearby-bus tests PASSED (${passed}/6)`);
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
