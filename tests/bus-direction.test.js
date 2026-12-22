'use strict';
const assert = require('assert');
const {
  scoreBusDirection,
  pickDirectionCandidates,
  nearestStopInDirection,
  extractBusRouteFromText,
  parseClockMinutes,
  splitArrivalsByDeparture,
  extractDestinationPlaces,
  shouldRequestGpsForTransport,
  parseCantoneseTransportIntent,
  shouldLearnMemory,
  isUnverifiedTransportFactClaim,
} = require('../lib/bus-direction');

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

// 961: outbound 山景邨 -> 灣仔（會展）, inbound 灣仔（會展） -> 山景邨（屯門）
const toWanChai = { origName: '屯門（山景邨）', destName: '灣仔（會展）', direction: 'outbound' };
const toTuenMun = { origName: '灣仔（會展）', destName: '屯門（山景邨）', direction: 'inbound' };

check('961 交易廣場返屯門：目的地係屯門，唔係出發地中環', () => {
  const prompt = '今日 15:30 喺中環交易廣場搭961返屯門提我班次，謝謝。';
  assert.deepStrictEqual(extractDestinationPlaces('返屯門', prompt), ['屯門']);
  const sWan = scoreBusDirection(toWanChai.origName, toWanChai.destName, '返屯門', prompt);
  const sTuen = scoreBusDirection(toTuenMun.origName, toTuenMun.destName, '返屯門', prompt);
  assert(sTuen > sWan, `往屯門 (${sTuen}) 必須高過往灣仔 (${sWan})`);
  assert(sWan < 0, '往灣仔方向應該被扣分');
});

check('961 最近站只喺往屯門站表搵，唔可推怡和大廈', () => {
  const prompt = '今日 15:30 喺中環交易廣場搭961返屯門提我班次，謝謝。';
  // Exchange Square approx 22.2845, 114.1574
  const candidates = [
    {
      ...toWanChai,
      dirScore: scoreBusDirection(toWanChai.origName, toWanChai.destName, '返屯門', prompt),
      resolvedStops: [
        { nameTc: '怡和大廈', lat: 22.28307, lng: 114.15923, seq: 13 },
        { nameTc: '力寶中心', lat: 22.2795, lng: 114.164, seq: 14 },
      ],
    },
    {
      ...toTuenMun,
      dirScore: scoreBusDirection(toTuenMun.origName, toTuenMun.destName, '返屯門', prompt),
      resolvedStops: [
        { nameTc: '中銀大廈', lat: 22.2792, lng: 114.1615, seq: 10 },
        { nameTc: '利源東街', lat: 22.2836, lng: 114.1558, seq: 11 },
        { nameTc: '永吉街', lat: 22.2849, lng: 114.1543, seq: 12 },
        { nameTc: '文華里', lat: 22.2856, lng: 114.1526, seq: 13 },
        { nameTc: '皇后街', lat: 22.2868, lng: 114.1498, seq: 14 },
      ],
    },
  ];
  const pick = pickDirectionCandidates(candidates);
  assert.strictEqual(pick.ambiguous, false);
  assert.deepStrictEqual(pick.picked.map((c) => c.direction), ['inbound']);
  const nearest = nearestStopInDirection(candidates, 22.2845, 114.1574);
  assert(nearest, '應搵到往屯門最近站');
  assert.notStrictEqual(nearest.stop.nameTc, '怡和大廈');
  assert(
    ['中銀大廈', '利源東街', '永吉街', '文華里', '皇后街'].includes(nearest.stop.nameTc),
    `最近站必須係往屯門站，實際 ${nearest.stop.nameTc}`
  );
  assert(nearest.walkMinutes >= 1 && nearest.bearing, '要有步行分鐘同方向');
});

check('961 屯門去灣仔：方向調轉正確', () => {
  const prompt = '喺屯門搭961去灣仔，幾時有車？';
  const sWan = scoreBusDirection(toWanChai.origName, toWanChai.destName, '去灣仔', prompt);
  const sTuen = scoreBusDirection(toTuenMun.origName, toTuenMun.destName, '去灣仔', prompt);
  assert(sWan > sTuen);
});

check('冇目的地就唔估方向（ambiguous）', () => {
  const prompt = '961 幾時有車？';
  const candidates = [
    { ...toWanChai, dirScore: scoreBusDirection(toWanChai.origName, toWanChai.destName, '', prompt) },
    { ...toTuenMun, dirScore: scoreBusDirection(toTuenMun.origName, toTuenMun.destName, '', prompt) },
  ];
  assert.strictEqual(pickDirectionCandidates(candidates).ambiguous, true);
});

check('時間唔係路線：15:30 搭961 只抽 961', () => {
  assert.strictEqual(extractBusRouteFromText('今日 15:30 喺中環交易廣場搭961返屯門'), '961');
  assert.strictEqual(extractBusRouteFromText('15:30 提我'), '');
  assert.strictEqual(parseClockMinutes('15:30 出發'), 15 * 60 + 30);
});

check('出發時間之前嘅班次唔可推介', () => {
  const arrivals = [
    { hkTime: '14:58', mins: 8 },
    { hkTime: '15:19', mins: 29 },
    { hkTime: '15:41', mins: 51 },
  ];
  const split = splitArrivalsByDeparture(arrivals, 15 * 60 + 30, 5);
  assert.deepStrictEqual(split.tooEarly.map((a) => a.hkTime), ['14:58', '15:19']);
  assert.deepStrictEqual(split.catchable.map((a) => a.hkTime), ['15:41']);
});


check('GPS流程：冇出發地標嘅交通查詢先問定位，有地標唔覆蓋，非交通唔問', () => {
  assert.strictEqual(shouldRequestGpsForTransport('搭961返屯門，幾時有車？'), true);
  assert.strictEqual(shouldRequestGpsForTransport('附近邊個站上車？'), true);
  assert.strictEqual(shouldRequestGpsForTransport('今日 15:30 喺中環交易廣場搭961返屯門'), false);
  assert.strictEqual(shouldRequestGpsForTransport('幫我睇吓今日股票'), false);
});


check('口語原句1：1530放工搭961返屯門根據定位查最近站剩幾多分鐘', () => {
  const i = parseCantoneseTransportIntent('我今日1530放工，搭961返屯門，幫我根據定位查咩站最近之後報班次仲剩幾多分鐘');
  assert.strictEqual(i.route, '961'); // 1530 唔係15號巴士
  assert.strictEqual(i.departureTime, '15:30');
  assert.strictEqual(i.destination, '屯門');
  assert.strictEqual(i.wantsGps, true);
  assert.strictEqual(i.wantsNearest, true);
  assert.strictEqual(i.wantsEta, true);
  assert.strictEqual(i.tripType, 'evening');
  assert.strictEqual(shouldRequestGpsForTransport('我今日1530放工，搭961返屯門，幫我根據定位查咩站最近之後報班次仲剩幾多分鐘'), true);
});

check('口語原句2：你能查地址嗎／中環大館應該邊個站上車', () => {
  const a = parseCantoneseTransportIntent('你能查地址嗎？');
  assert.strictEqual(a.isAddressQuery, true);
  assert.strictEqual(a.isTransport, false);
  const b = parseCantoneseTransportIntent('我喺中環大館放工，應該邊個站上車？');
  assert.strictEqual(b.originLandmark, '中環大館');
  assert.strictEqual(b.wantsNearest, true);
  assert.strictEqual(b.tripType, 'evening');
});

check('口語原句3：961剩係得利源東街要核實，唔可寫入記憶', () => {
  const i = parseCantoneseTransportIntent('961剩係得利源東街');
  assert.strictEqual(i.route, '961');
  assert.strictEqual(i.claimedOnlyStop, '利源東街');
  assert.strictEqual(i.needsFactCheck, true);
  assert.strictEqual(isUnverifiedTransportFactClaim('961剩係得利源東街'), true);
  assert.strictEqual(shouldLearnMemory('961往屯門中環只停利源東街'), false);
  assert.strictEqual(shouldLearnMemory('老闆鍾意放工搭961返屯門'), true);
});

check('口語：返屋企／環貿中心別名', () => {
  const i = parseCantoneseTransportIntent('放工搭961返屋企，剩幾多分鐘？');
  assert.strictEqual(i.tripType, 'evening');
  assert.strictEqual(i.route, '961');
  const j = parseCantoneseTransportIntent('我喺中環環貿中心搭961返屯門');
  assert.strictEqual(j.originLandmark, '中環交易廣場');
  assert.strictEqual(j.destination, '屯門');
});

console.log(`\n${passed}/11 bus-direction tests passed`);
