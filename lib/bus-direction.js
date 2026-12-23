'use strict';
/*
 * Direction-aware HK bus helpers (pure, unit-testable).
 *
 * Root cause of the 2026-12-22 Nathan bug: the origin landmark in
 * "15:30 喺中環交易廣場搭961返屯門" was treated as a Hong-Kong-Island
 * *destination*, so the Wan Chai direction outscored the Tuen Mun
 * direction and the nearest stop came from the wrong direction's stop
 * list (Jardine House, which 961 only serves towards Wan Chai).
 *
 * Rule: only destination language (往/去/返/入/到 + place, or an explicit
 * direction hint) scores a direction. Origin language (喺/在/由/從 + place)
 * never does.
 */

const REGION_PATTERNS = {
  hkIsland: /灣仔|會展|銅鑼灣|中環|金鐘|北角|太古|柴灣|西環|上環|跑馬地|天后|炮台山|鰂魚涌|港澳碼頭|堅尼地城|小西灣|赤柱|香港仔|鴨脷洲|西灣河|筲箕灣|摩頓臺|交易廣場|中環碼頭|勵德邨/,
  ntWest: /屯門|山景|友愛|安定|良景|田景|大興|蝴蝶|三聖|寶田|元朗|天水圍|洪水橋|朗屏|兆康|富泰|欣田|菁田/,
  kowloon: /旺角|尖沙咀|油麻地|佐敦|紅磡|觀塘|九龍|深水埗|長沙灣|荔枝角|美孚|黃大仙|鑽石山|九龍灣|牛頭角|藍田|啟德|土瓜灣|何文田|將軍澳|調景嶺|康城|坑口|寶琳/,
  ntEast: /沙田|大圍|馬鞍山|大埔|粉嶺|上水|火炭|荃灣|葵涌|葵芳|青衣|東涌|機場|博覽館|港珠澳/,
};

// Place names we can recognise after a destination verb.
const PLACE_RE =
  /屯門|山景|元朗|天水圍|灣仔|會展|銅鑼灣|中環|金鐘|北角|太古|柴灣|上環|西環|堅尼地城|旺角|尖沙咀|油麻地|佐敦|紅磡|觀塘|九龍灣|將軍澳|沙田|大圍|馬鞍山|大埔|粉嶺|上水|荃灣|葵涌|葵芳|青衣|東涌|機場|博覽館|港珠澳|香港仔|赤柱|小西灣|筲箕灣|西灣河|鰂魚涌|炮台山|天后|跑馬地|勵德邨|摩頓臺/;

/** Strip leading destination verbs from a hint: "返屯門" -> "屯門". */
function cleanDirectionHint(raw) {
  return String(raw || '')
    .trim()
    .replace(/^(?:過海往?|往|去|返|入|到|向)\s*/, '')
    .replace(/(?:方向|嗰邊|那邊)$/, '')
    .trim();
}

/**
 * Destination places explicitly stated in the prompt/hint.
 * Origin phrases (喺中環交易廣場) are deliberately NOT destinations.
 */
function extractDestinationPlaces(directionHint, fullPrompt) {
  const places = [];
  const hint = cleanDirectionHint(directionHint);
  if (hint && PLACE_RE.test(hint)) {
    const m = hint.match(PLACE_RE);
    if (m) places.push(m[0]);
  }
  const text = String(fullPrompt || '');
  // 往/去/返/入/到 + place, but not 返工/返屋企/返學/去邊/去到站 etc.
  const re = new RegExp(
    `(?:往|去|返(?!工|屋企|學|嚟|黎)|入|到|過海往?)\\s*(${PLACE_RE.source})`,
    'g'
  );
  let m;
  while ((m = re.exec(text)) !== null) {
    if (!places.includes(m[1])) places.push(m[1]);
  }
  return places;
}

/** Explicit "cross the harbour to HK Island" intent, only when no named destination overrides it. */
function wantsCrossHarbourToIsland(directionHint, fullPrompt, destinationPlaces) {
  if (destinationPlaces.length > 0) return false;
  const hint = String(directionHint || '').trim();
  if (/^(?:過海|港島|香港島|出港島)$/.test(hint)) return true;
  return /(?:過海去|過海往|去港島|出港島|過香港島)/.test(String(fullPrompt || ''));
}

function scoreBusDirection(origName, destName, directionHint, fullPrompt) {
  const orig = String(origName || '');
  const dest = String(destName || '');
  const places = extractDestinationPlaces(directionHint, fullPrompt);
  let score = 0;

  for (const place of places) {
    if (dest.includes(place)) score += 100;
    else if (orig.includes(place)) score -= 100; // destination is this direction's origin => wrong way
    // Region-level match (e.g. destination 屯門, terminus 山景邨 is also NT-west)
    for (const pattern of Object.values(REGION_PATTERNS)) {
      if (pattern.test(place) && pattern.test(dest)) score += 40;
      if (pattern.test(place) && pattern.test(orig) && !pattern.test(dest)) score -= 40;
    }
  }

  if (wantsCrossHarbourToIsland(directionHint, fullPrompt, places)) {
    if (REGION_PATTERNS.hkIsland.test(dest)) score += 60;
    if (REGION_PATTERNS.hkIsland.test(orig) && !REGION_PATTERNS.hkIsland.test(dest)) score -= 60;
  }

  // A bare hint that exactly names the terminus (e.g. "山景") still counts.
  const hint = cleanDirectionHint(directionHint);
  if (hint && places.length === 0) {
    if (dest.includes(hint)) score += 75;
    else if (orig.includes(hint)) score -= 75;
  }
  return score;
}

/**
 * Keep only candidates travelling the intended direction.
 * If direction intent is clear (best score > 0), wrong-direction
 * candidates are excluded entirely — their stops must never be offered.
 * If intent is unclear, returns all with ambiguous=true so callers can
 * say 未能核實方向 instead of guessing.
 */
function pickDirectionCandidates(candidates) {
  const list = Array.isArray(candidates) ? candidates : [];
  if (!list.length) return { picked: [], ambiguous: true, bestScore: 0 };
  const bestScore = Math.max(...list.map((c) => Number(c.dirScore) || 0));
  if (bestScore <= 0) return { picked: list.slice(), ambiguous: true, bestScore };
  return {
    picked: list.filter((c) => (Number(c.dirScore) || 0) === bestScore),
    ambiguous: false,
    bestScore,
  };
}

function haversineMeters(lat1, lng1, lat2, lng2) {
  if (![lat1, lng1, lat2, lng2].every((v) => Number.isFinite(Number(v)))) return Infinity;
  const toRad = (d) => (Number(d) * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const COMPASS = ['北', '東北', '東', '東南', '南', '西南', '西', '西北'];
function bearingLabel(fromLat, fromLng, toLat, toLng) {
  const toRad = (d) => (Number(d) * Math.PI) / 180;
  const y = Math.sin(toRad(toLng - fromLng)) * Math.cos(toRad(toLat));
  const x =
    Math.cos(toRad(fromLat)) * Math.sin(toRad(toLat)) -
    Math.sin(toRad(fromLat)) * Math.cos(toRad(toLat)) * Math.cos(toRad(toLng - fromLng));
  const deg = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  return COMPASS[Math.round(deg / 45) % 8];
}

/**
 * Nearest stop, searching ONLY the picked direction's stop lists.
 * candidates: [{dirScore, resolvedStops:[{nameTc,lat,lng,...}], ...}]
 */
function nearestStopInDirection(candidates, refLat, refLng, maxMeters = 2500) {
  const { picked, ambiguous } = pickDirectionCandidates(candidates);
  let nearest = null;
  for (const cand of picked) {
    for (const stop of cand.resolvedStops || []) {
      if (!Number.isFinite(stop.lat) || !Number.isFinite(stop.lng)) continue;
      const distM = haversineMeters(refLat, refLng, stop.lat, stop.lng);
      if (!nearest || distM < nearest.distM) nearest = { cand, stop, distM };
    }
  }
  if (!nearest || nearest.distM > maxMeters) return null;
  const walkMinutes = Math.max(1, Math.min(25, Math.round((nearest.distM * 1.25) / 75)));
  return {
    ...nearest,
    ambiguous,
    walkMinutes,
    bearing: bearingLabel(refLat, refLng, nearest.stop.lat, nearest.stop.lng),
  };
}

/** Route number from text; clock times are never routes ("15:30" ≠ route 15). */
function extractBusRouteFromText(text, sanitize) {
  const cleaned = String(text || '')
    .replace(/\d{1,2}[:：]\d{2}/g, ' ')
    .replace(/(?<!\d)(?:[01]\d|2[0-3])[0-5]\d(?!\d)/g, ' ')
    .replace(/\d{1,3}\s*(?:分鐘|小時|點|號線?外)/g, ' ')
    .toUpperCase();
  const m = cleaned.match(/(?:^|[^0-9A-Z])([A-Z]{0,2}\d{1,3}[A-Z]{0,2})(?:$|[^0-9A-Z])/);
  if (!m) return '';
  return typeof sanitize === 'function' ? sanitize(m[1]) : m[1];
}

const CN_NUM_MAP = { '零': 0, '〇': 0, '一': 1, '二': 2, '兩': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
function parseCnOrInt(raw) {
  const s = String(raw || '').trim();
  if (!s) return NaN;
  if (/^\d+$/.test(s)) return Number(s);
  if (s === '十') return 10;
  if (s.includes('十')) {
    const [left, right] = s.split('十');
    const tens = left === '' ? 1 : (CN_NUM_MAP[left] ?? NaN);
    const ones = right === '' ? 0 : (CN_NUM_MAP[right] ?? NaN);
    return tens * 10 + ones;
  }
  if (s.length === 1 && s in CN_NUM_MAP) return CN_NUM_MAP[s];
  return NaN;
}

function applyMeridiem(hour, contextText) {
  if (!Number.isFinite(hour)) return hour;
  const t = String(contextText || '');
  const isAm = /朝早|聽朝|明早|今朝|晨早|上午|早上|\bam\b/i.test(t);
  const isPm = /放工|收工|下班|下晝|下午|傍晚|黃昏|今晚|夜晚|晚上|\bpm\b/i.test(t);
  if (hour >= 1 && hour <= 11 && isPm && !isAm) return hour + 12;
  if (hour === 12 && isAm) return 0;
  return hour;
}

function collectClockCandidates(text) {
  const t = String(text || '');
  const hits = [];
  const pushHit = (index, minutes) => {
    if (Number.isFinite(index) && Number.isFinite(minutes) && minutes >= 0 && minutes < 1440) {
      hits.push({ index, minutes });
    }
  };

  // Explicit HH:MM
  for (const m of t.matchAll(/(?<!\d)([01]?\d|2[0-3])[:：]([0-5]\d)(?!\d)/g)) {
    pushHit(m.index, Number(m[1]) * 60 + Number(m[2]));
  }

  // Colloquial bare HHMM: 「今日1530放工」「由1730開始」 — never match 3-digit routes like 961 or prices like HK$1730
  for (const m of t.matchAll(/(?<![\d$])([01]\d|2[0-3])([0-5]\d)(?!\d)/g)) {
    const before = t.slice(Math.max(0, m.index - 6), m.index);
    const after = t.slice(m.index + 4, m.index + 10);
    const hasPricePrefix = /(?:HKD|HK\$|USD|US\$|港幣|蚊|元)\s*$/i.test(before);
    const hasTimeCtx = /(?:由|從|至|直到|直至|到|今日|聽日|聽朝|今晚|放工|收工|下班|返工|上班|開始|喺|在)\s*$/.test(before)
      || /^(?:放工|收工|下班|出發|出門|返工|上班|搭|提我|提醒|開始|左右|前|後|中環|灣仔|屯門|九龍|旺角|尖沙咀|喺|在|至|直到|直至|到)/.test(after);
    if (!hasPricePrefix && hasTimeCtx) {
      pushHit(m.index, Number(m[1]) * 60 + Number(m[2]));
    }
  }

  // Cantonese explicit minutes BEFORE 個字: 「七點十五分」「17點30分」
  for (const m of t.matchAll(/(\d{1,2}|[零一二兩三四五六七八九十]{1,2})\s*點\s*(\d{1,2}|[零一二兩三四五六七八九十]{1,3})\s*分/g)) {
    const h = applyMeridiem(parseCnOrInt(m[1]), t);
    const min = parseCnOrInt(m[2]);
    if (Number.isFinite(h) && h >= 0 && h <= 23 && Number.isFinite(min) && min >= 0 && min <= 59) {
      pushHit(m.index, h * 60 + min);
    }
  }

  // Cantonese half hour: 「五點半」「17點半」
  for (const m of t.matchAll(/(\d{1,2}|[零一二兩三四五六七八九十]{1,2})\s*點\s*半/g)) {
    const h = applyMeridiem(parseCnOrInt(m[1]), t);
    if (Number.isFinite(h) && h >= 0 && h <= 23) pushHit(m.index, h * 60 + 30);
  }

  // Cantonese clock-face 個字: 「七點九」= 07:45, 「七點三」= 07:15
  for (const m of t.matchAll(/(\d{1,2}|[零一二兩三四五六七八九十]{1,2})\s*點\s*(1[01]|[1-9]|十一|十|[一二三四五六七八九])(?:個字)?(?!\s*分)/g)) {
    const h = applyMeridiem(parseCnOrInt(m[1]), t);
    const unit = parseCnOrInt(m[2]);
    if (Number.isFinite(h) && h >= 0 && h <= 23 && Number.isFinite(unit) && unit >= 1 && unit <= 11) {
      pushHit(m.index, h * 60 + unit * 5);
    }
  }

  // Bare hour: 「聽朝七點搭961」「放工六點」
  for (const m of t.matchAll(/(\d{1,2}|[零一二兩三四五六七八九十]{1,2})\s*點(?!\s*(?:半|去|樣|做|解|算|好|知|睇|揀|改|寫|講|用|俾|計|跟|\d|[一二三四五六七八九十]))/g)) {
    const h = applyMeridiem(parseCnOrInt(m[1]), t);
    if (Number.isFinite(h) && h >= 0 && h <= 23) pushHit(m.index, h * 60);
  }

  hits.sort((a, b) => a.index - b.index);
  // Dedupe exact same index (prefer earliest inserted)
  const unique = [];
  for (const h of hits) {
    if (!unique.some((u) => u.index === h.index)) unique.push(h);
  }
  return unique;
}

/** First explicit clock time in text as minutes-from-midnight, or null. */
function parseClockMinutes(text) {
  const hits = collectClockCandidates(text);
  return hits.length ? hits[0].minutes : null;
}

/** Extract start/end clock range when text contains 至/直至/直到/到/–/-/~ between two times. */
function parseClockRange(text) {
  const t = String(text || '');
  const hits = collectClockCandidates(t);
  if (!hits.length) {
    return { startMinutes: null, startTime: '', endMinutes: null, endTime: '' };
  }
  const start = hits[0];
  let end = null;
  for (let i = 1; i < hits.length; i++) {
    const cand = hits[i];
    if (cand.minutes === start.minutes) continue;
    const between = t.slice(start.index, cand.index);
    if (/(?:至|直至|直到|到|–|-|~)/.test(between)) {
      end = cand;
      break;
    }
  }
  return {
    startMinutes: start.minutes,
    startTime: formatClock(start.minutes),
    endMinutes: end ? end.minutes : null,
    endTime: end ? formatClock(end.minutes) : '',
  };
}

function formatClock(minutes) {
  const t = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

/**
 * Split arrivals around a stated departure time. Buses leaving before
 * the user even sets off (plus walk time) must not be presented as
 * catchable options.
 * arrivals: [{hkTime:'HH:MM', mins}] ; departureMinutes: number|null
 */
function splitArrivalsByDeparture(arrivals, departureMinutes, walkMinutes = 0) {
  const list = Array.isArray(arrivals) ? arrivals : [];
  if (!Number.isFinite(departureMinutes)) {
    return { catchable: list.slice(), tooEarly: [], leaveByMinutes: null };
  }
  const earliestBoarding = departureMinutes + Math.max(0, Number(walkMinutes) || 0);
  const catchable = [];
  const tooEarly = [];
  for (const a of list) {
    const t = parseClockMinutes(a?.hkTime);
    if (t === null || t >= earliestBoarding) catchable.push(a);
    else tooEarly.push(a);
  }
  return { catchable, tooEarly, leaveByMinutes: departureMinutes };
}


/**
 * GPS-first flow decision (mirrored in app.js getOptionalUserCoords):
 * transport query + no explicit origin landmark => ask browser geolocation
 * first; denied/unavailable => ask for a landmark. An explicit origin
 * landmark (喺中環交易廣場搭961) is used as-is, never overridden by GPS.
 */
function shouldRequestGpsForTransport(text) {
  const t = String(text || '');
  const isTransport = /定位|附近|最近|邊個站|邊度上車|行去邊|巴士|班次|車站|幾時有車|到站|剩幾多分鐘|搭\s*[A-Za-z]{0,2}\d{1,3}/.test(t);
  if (!isTransport) return false;
  if (/(?:喺|在|由|從)\s*[^\s，。,.？?！!]{2,14}?(?:搭|上車|出發|附近|一帶|返|去)/.test(t) && !/定位|附近|最近/.test(t)) return false;
  return true;
}

/**
 * Cantonese colloquial transport intent (pure, unit-tested with Alex's
 * exact sentences). Understands 放工/收工/返屋企/搭X返Y/聽朝七點九/
 * 兆麟上車/根據定位/咩站最近/剩幾多分鐘/應該邊個站上車/剩係得X without fixed formats.
 */
const LANDMARK_ALIASES = [
  [/中環環貿中心|環貿中心/, '中環交易廣場'],
  [/中環大館|大館/, '中環大館'],
  [/交易廣場/, '中環交易廣場'],
];
function parseCantoneseTransportIntent(text, sanitize) {
  const t = String(text || '').trim();
  const route = extractBusRouteFromText(t, sanitize);
  const range = parseClockRange(t);
  const departureMinutes = range.startMinutes;
  const destinations = extractDestinationPlaces('', t);
  const destination = destinations[0] || '';
  const wantsGps = /根據定位|跟定位|用定位|定位查|我喺邊|附近|最近/.test(t);
  const wantsNearest = /咩站最近|邊個站最近|最近.*站|邊個站上車|邊度上車|應該.*上車|邊個站/.test(t);
  const wantsEta = /剩幾多分鐘|仲剩|幾多分鐘|幾時有車|班次|下一班|到站|報班次|提我|提醒/.test(t);
  const isAddressQuery = /查地址|地址嗎|地址嘛|邊度嚟|喺邊度/.test(t) && !route && !wantsNearest;
  const tripType = /放工|收工|下班|返屋企|回程/.test(t)
    ? 'evening'
    : /返工|上班|出門|朝早|聽朝|晨早/.test(t) ? 'morning' : '';
  const dayOffset = /後日|後天/.test(t) ? 2 : /聽日|聽朝|明天|明早/.test(t) ? 1 : 0;

  // Origin landmark: 喺/在/由/從 + place, stopping before action or destination words,
  // OR bare "<stop>上車" (e.g. 「兆麟上車」「兆麟站上車」).
  let originLandmark = '';
  const om = t.match(/(?:喺|在|由|從)\s*([^\s，。,.？?！!]{2,16}?)(?=(?:放工|收工|下班|搭|上車|出發|附近|一帶|應該|返(?!工|屋企)|往|去|，|,|。|？|\?|$))/);
  if (om) originLandmark = om[1].replace(/^(?:今日|聽日|聽朝|而家|依家)/, '').replace(/(?:巴士站|總站|站)$/, '');
  if (!originLandmark) {
    const bareBoard = t.match(/(?:^|[，,。、\s])([^\s，,。、？?！!喺在由從往去返]{2,12}?)(?:巴士站|總站|站)?上車/);
    if (bareBoard) originLandmark = bareBoard[1].replace(/^(?:今日|聽日|聽朝|而家|依家|就喺|係)/, '').replace(/(?:巴士站|總站|站)$/, '');
  }
  for (const [re, alias] of LANDMARK_ALIASES) {
    if (re.test(t)) { originLandmark = alias; break; }
  }
  if (originLandmark && destination && originLandmark.includes(destination) && !/大館|交易廣場/.test(originLandmark)) {
    if (originLandmark === destination) originLandmark = '';
  }

  // Factual assertion by boss, e.g. 「961剩係得利源東街」: must verify
  // against official stop list, never swallow into memory as fact.
  const assertion = t.match(/(?:剩係得|淨係得|只停|只係停|只有|得返)\s*([^\s，。,.？?！!]{2,10})/);
  const claimedOnlyStop = assertion ? assertion[1] : '';
  const isTransport = Boolean(route || wantsNearest || (wantsEta && /搭|巴士|站|車/.test(t)) || claimedOnlyStop);
  return {
    isTransport,
    isAddressQuery,
    route,
    departureMinutes,
    departureTime: departureMinutes === null ? '' : formatClock(departureMinutes),
    endMinutes: range.endMinutes,
    endTime: range.endTime,
    dayOffset,
    destination,
    directionHint: destination ? `返${destination}` : (/返屋企/.test(t) ? '返屋企' : ''),
    originLandmark,
    wantsGps,
    wantsNearest,
    wantsEta,
    tripType,
    claimedOnlyStop,
    needsFactCheck: Boolean(claimedOnlyStop),
  };
}

/** Boss factual claims about routes/stops must be verified, not learned. */
function isUnverifiedTransportFactClaim(text) {
  const t = String(text || '');
  return /(?:剩係得|淨係得|只停|只係停|只有一[個站]|中環只|唔停|冇停|係.*方向.*站|只經)/.test(t)
    && /(?:\d{1,3}|巴士|站|路線)/.test(t);
}
function shouldLearnMemory(text) {
  return !isUnverifiedTransportFactClaim(text);
}


module.exports = {
  shouldRequestGpsForTransport,
  parseCantoneseTransportIntent,
  isUnverifiedTransportFactClaim,
  shouldLearnMemory,
  REGION_PATTERNS,
  cleanDirectionHint,
  extractDestinationPlaces,
  scoreBusDirection,
  pickDirectionCandidates,
  haversineMeters,
  bearingLabel,
  nearestStopInDirection,
  extractBusRouteFromText,
  parseClockMinutes,
  parseClockRange,
  formatClock,
  splitArrivalsByDeparture,
};
