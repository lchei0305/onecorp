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

/** First explicit clock time in text as minutes-from-midnight, or null. */
function parseClockMinutes(text) {
  const m = String(text || '').match(/(?<!\d)([01]?\d|2[0-3])[:：]([0-5]\d)(?!\d)/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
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
  const isTransport = /定位|附近|最近|邊個站|邊度上車|行去邊|巴士|班次|車站|幾時有車|到站|搭\s*[A-Za-z]{0,2}\d{1,3}/.test(t);
  if (!isTransport) return false;
  if (/(?:喺|在|由|從)\s*[^\s，。,.？?！!]{2,14}?(?:搭|上車|出發|附近|一帶)/.test(t) && !/定位|附近|最近/.test(t)) return false;
  return true;
}

module.exports = {
  shouldRequestGpsForTransport,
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
  formatClock,
  splitArrivalsByDeparture,
};
