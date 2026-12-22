'use strict';
/* Live weather (Open-Meteo, free, no key) + map (OpenStreetMap/Nominatim,
   free, no key) for OneCorp employees. Deterministic Cantonese intent
   parsing; real data only, source + time stated, never fabricated. */

const HK_PLACES = {
  '香港': [22.3193, 114.1694], '中環': [22.2819, 114.1588], '灣仔': [22.2770, 114.1730],
  '銅鑼灣': [22.2800, 114.1830], '尖沙咀': [22.2988, 114.1722], '旺角': [22.3193, 114.1694],
  '深水埗': [22.3307, 114.1622], '九龍灣': [22.3230, 114.2140], '觀塘': [22.3120, 114.2260],
  '沙田': [22.3817, 114.1889], '大埔': [22.4500, 114.1640], '元朗': [22.4445, 114.0222],
  '屯門': [22.3915, 113.9765], '荃灣': [22.3707, 114.1089], '葵涌': [22.3570, 114.1290],
  '將軍澳': [22.3078, 114.2600], '西貢': [22.3817, 114.2730], '赤鱲角': [22.3080, 113.9185],
  '機場': [22.3080, 113.9185], '大嶼山': [22.2600, 113.9500], '長洲': [22.2080, 114.0280],
  '上水': [22.5010, 114.1280], '粉嶺': [22.4920, 114.1390], '天水圍': [22.4570, 114.0020],
  '黃大仙': [22.3420, 114.1940], '土瓜灣': [22.3170, 114.1880], '紅磡': [22.3040, 114.1820],
  '北角': [22.2910, 114.2000], '筲箕灣': [22.2790, 114.2280], '柴灣': [22.2640, 114.2370],
  '香港仔': [22.2480, 114.1550], '赤柱': [22.2180, 114.2110], '大圍': [22.3730, 114.1790],
  '馬鞍山': [22.4240, 114.2320], '青衣': [22.3580, 114.1020], '東涌': [22.2890, 113.9400],
};

const WMO = {
  0: '天晴', 1: '大致天晴', 2: '部分時間有陽光', 3: '多雲', 45: '有霧', 48: '有霧',
  51: '微毛毛雨', 53: '毛毛雨', 55: '毛毛雨', 56: '凍毛毛雨', 57: '凍毛毛雨',
  61: '微雨', 63: '有雨', 65: '大雨', 66: '凍雨', 67: '凍雨',
  71: '微雪', 73: '有雪', 75: '大雪', 77: '雪粒',
  80: '微驟雨', 81: '驟雨', 82: '大驟雨', 85: '雪驟雨', 86: '雪驟雨',
  95: '雷暴', 96: '雷暴加冰雹', 99: '雷暴加冰雹',
};

function parseWeatherIntent(text) {
  const t = String(text || '');
  const isWeather = /天氣|落唔落雨|會唔會落雨|有冇雨|落雨|幾多度|凍唔凍|熱唔熱|帶唔帶遮|要唔要帶遮|氣溫|濕度|打風|颱風|雷暴|weather/i.test(t);
  if (!isWeather) return { isWeather: false };
  let place = '';
  for (const name of Object.keys(HK_PLACES)) {
    if (name !== '香港' && t.includes(name)) { place = name; break; }
  }
  const dayOffset = /後日|後天/.test(t) ? 2 : /聽日|聽朝|明天|明早/.test(t) ? 1 : 0;
  return { isWeather: true, place, dayOffset, asksRain: /雨|遮/.test(t) };
}

function parseMapIntent(text) {
  const t = String(text || '');
  if (/巴士|班次|下一班|搭\s*[A-Za-z]?\d{1,3}/.test(t)) return { isMap: false };
  const m =
    t.match(/(?:點去|點樣去|點行去|去)\s*([^\s，。,.？?！!]{2,20}?)(?:呀|啊|呢|好|？|\?|$)/) ||
    t.match(/([^\s，。,.？?！!]{2,20}?)(?:喺邊|係邊|地址|位置|點去)/) ||
    t.match(/(?:查|搵)\s*([^\s，。,.？?！!]{2,20}?)(?:地址|位置|喺邊)/);
  const isMap = /點去|點樣去|喺邊|地址|導航|地圖|幾遠|行幾耐|步行/.test(t);
  if (!isMap) return { isMap: false };
  let dest = m ? m[1].replace(/^(去|到|喺|在)/, '').trim() : '';
  dest = dest.replace(/(地址|位置|喺邊|係邊|點去|點樣去|點行).*$/, '').trim();
  const fromM = t.match(/由\s*([^\s，。,.？?！!]{2,16}?)(?:去|到|行去)/);
  return { isMap: true, destination: dest, origin: fromM ? fromM[1].trim() : '' };
}

async function fetchJson(url, fetchImpl, headers) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetchImpl(url, { signal: ctrl.signal, headers: headers || {} });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally { clearTimeout(timer); }
}

async function fetchWeatherReport(intent, fetchImpl, opts = {}) {
  let lat = 22.3193, lng = 114.1694, label = '香港';
  if (intent.place && HK_PLACES[intent.place]) {
    [lat, lng] = HK_PLACES[intent.place]; label = intent.place;
  } else if (Number.isFinite(opts.userLat) && Number.isFinite(opts.userLng)) {
    lat = opts.userLat; lng = opts.userLng; label = '你附近';
  }
  const url = 'https://api.open-meteo.com/v1/forecast' +
    `?latitude=${lat}&longitude=${lng}` +
    '&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m' +
    '&hourly=precipitation_probability,precipitation' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum' +
    '&timezone=Asia%2FHong_Kong&forecast_days=4';
  const d = await fetchJson(url, fetchImpl);
  const cur = d.current || {};
  const daily = d.daily || {};
  const lines = [`【即時天氣真實數據（Open-Meteo，${cur.time || ''} 香港時間）】`];
  lines.push(`${label}而家 ${WMO[cur.weather_code] || '—'}，${cur.temperature_2m}°C（體感 ${cur.apparent_temperature}°C），濕度 ${cur.relative_humidity_2m}%，風速 ${cur.wind_speed_10m} km/h，而家降雨量 ${cur.precipitation} mm${Number(cur.precipitation) > 0 ? '，落緊雨' : '，冇落雨'}。`);
  const dayNames = ['今日', '聽日', '後日', '大後日'];
  for (let i = 0; i < Math.min(4, (daily.time || []).length); i++) {
    lines.push(`${dayNames[i]}（${daily.time[i]}）：${WMO[daily.weather_code?.[i]] || '—'}，${daily.temperature_2m_min?.[i]}–${daily.temperature_2m_max?.[i]}°C，降雨機率最高 ${daily.precipitation_probability_max?.[i]}%，預計雨量 ${daily.precipitation_sum?.[i]} mm。`);
  }
  lines.push('回覆要精簡口語，講明邊日、帶唔帶遮建議（降雨機率≥40%建議帶），標來源 Open-Meteo 同時間，唔好虛構。');
  return lines.join('\n');
}

async function geocode(query, fetchImpl) {
  const q = /香港|Hong Kong/i.test(query) ? query : `${query} 香港`;
  const url = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&accept-language=zh-HK&q=' + encodeURIComponent(q);
  const arr = await fetchJson(url, fetchImpl, { 'User-Agent': 'OneCorp/1.0 (personal assistant)' });
  if (!Array.isArray(arr) || !arr.length) return null;
  return { name: arr[0].name || query, display: arr[0].display_name, lat: Number(arr[0].lat), lng: Number(arr[0].lon) };
}

function haversineKm(a, b) {
  const R = 6371, rad = (x) => x * Math.PI / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

async function fetchMapReport(intent, fetchImpl, opts = {}) {
  if (!intent.destination) return null;
  const dest = await geocode(intent.destination, fetchImpl);
  if (!dest) {
    return `【地圖查詢（OpenStreetMap）】查唔到「${intent.destination}」確實位置，唔好虛構地址；請老闆俾多啲資料（區份／街名）或者俾連結。`;
  }
  const lines = [`【地圖真實數據（OpenStreetMap/Nominatim）】`,
    `${dest.name}：${dest.display}（座標 ${dest.lat.toFixed(5)}, ${dest.lng.toFixed(5)}）`];
  let origin = null, originLabel = '';
  if (intent.origin) { origin = await geocode(intent.origin, fetchImpl); originLabel = intent.origin; }
  else if (Number.isFinite(opts.userLat) && Number.isFinite(opts.userLng)) {
    origin = { lat: opts.userLat, lng: opts.userLng }; originLabel = '你而家位置（GPS）';
  }
  if (origin) {
    const km = haversineKm(origin, dest);
    const walkMin = Math.round(km * 1.3 / 5 * 60); // 路程約直線1.3倍，步速5km/h
    lines.push(`由${originLabel}去：直線約 ${km.toFixed(1)} km，步行估算約 ${walkMin} 分鐘（估算，實際跟路線）。`);
  }
  const g = `https://www.google.com/maps/dir/?api=1&destination=${dest.lat},${dest.lng}&travelmode=walking`;
  const a = `https://maps.apple.com/?daddr=${dest.lat},${dest.lng}&dirflg=w`;
  lines.push(`導航連結（要原封不動俾老闆撳）：Google Maps ${g} ｜ Apple Maps ${a}`);
  lines.push('回覆精簡口語，地址距離用上面真數據，唔好虛構路線細節。');
  return lines.join('\n');
}

module.exports = { parseWeatherIntent, parseMapIntent, fetchWeatherReport, fetchMapReport, geocode, haversineKm, HK_PLACES };
