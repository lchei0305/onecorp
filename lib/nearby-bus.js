'use strict';

// Official HK KMB/LWB nearby bus stop finder & stop-ETA grouper (zero API key, zero emoji).

function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function isWithinHongKong(lat, lng) {
  const la = Number(lat);
  const ln = Number(lng);
  return Number.isFinite(la) && Number.isFinite(ln) && la >= 22.12 && la <= 22.58 && ln >= 113.80 && ln <= 114.45;
}

function findNearestStops(stopMap, lat, lng, options = {}) {
  const radiusMeters = Math.max(100, Number(options.radiusMeters) || 450);
  const maxStops = Math.max(1, Math.min(12, Number(options.maxStops) || 6));
  const fallbackRadiusMeters = Number(options.fallbackRadiusMeters) >= 0 ? Number(options.fallbackRadiusMeters) : 850;
  const entries = stopMap instanceof Map ? stopMap.entries() : Object.entries(stopMap || {});
  const all = [];

  for (const [stopId, info] of entries) {
    if (!info) continue;
    const sLat = Number(info.lat);
    const sLng = Number(info.lng);
    if (!Number.isFinite(sLat) || !Number.isFinite(sLng)) continue;
    const distMeters = Math.round(haversineMeters(lat, lng, sLat, sLng));
    all.push({
      stopId: String(stopId),
      nameTc: String(info.nameTc || info.name_tc || stopId),
      nameEn: String(info.nameEn || info.name_en || ''),
      lat: sLat,
      lng: sLng,
      distMeters,
      walkMinutes: Math.max(1, Math.round(distMeters / 75)),
    });
  }

  let expandedRadius = false;
  let hits = all.filter((s) => s.distMeters <= radiusMeters);
  if (!hits.length && fallbackRadiusMeters > radiusMeters) {
    hits = all.filter((s) => s.distMeters <= fallbackRadiusMeters);
    if (hits.length) expandedRadius = true;
  }

  hits.sort((a, b) => a.distMeters - b.distMeters || a.nameTc.localeCompare(b.nameTc, 'zh-HK'));
  const stops = hits.slice(0, maxStops).map((s) => ({
    ...s,
    ...(expandedRadius ? { expandedRadius: true } : {}),
  }));
  return { stops, expandedRadius };
}

function formatHkHHMM(ms) {
  return new Date(ms).toLocaleTimeString('zh-HK', {
    timeZone: 'Asia/Hong_Kong',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function formatHkHHMMSS(ms) {
  return new Date(ms).toLocaleTimeString('zh-HK', {
    timeZone: 'Asia/Hong_Kong',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function groupStopEtaRows(rawRows, options = {}) {
  const nowMs = Number.isFinite(Number(options.nowMs)) ? Number(options.nowMs) : Date.now();
  const maxWindowMin = Math.max(5, Number(options.maxWindowMin) || 60);
  const routeFilter = String(options.routeFilter || '').trim().toUpperCase();
  const destHint = String(options.destHint || '').trim().toLowerCase();
  const rows = Array.isArray(rawRows) ? rawRows : [];
  const groups = new Map();

  for (const row of rows) {
    if (!row || !row.eta) continue;
    const etaMs = Date.parse(row.eta);
    if (!Number.isFinite(etaMs)) continue;
    const diffSec = (etaMs - nowMs) / 1000;
    if (diffSec < -60) continue;
    const mins = Math.max(0, Math.round((etaMs - nowMs) / 60000));
    if (mins > maxWindowMin) continue;

    const co = String(row.co || 'KMB').trim().toUpperCase();
    const route = String(row.route || '').trim().toUpperCase();
    const dir = String(row.dir || '').trim().toUpperCase();
    const destTc = String(row.dest_tc || row.dest_en || '').trim();
    const destEn = String(row.dest_en || '').trim();
    if (!route) continue;
    if (routeFilter && route !== routeFilter) continue;
    if (destHint) {
      const hay = `${destTc} ${destEn}`.toLowerCase();
      if (!hay.includes(destHint)) continue;
    }

    const key = `${co}|${route}|${dir}|${destTc}`;
    let g = groups.get(key);
    if (!g) {
      g = {
        company: co,
        companyLabel: co === 'LWB' ? '龍運' : '九巴',
        route,
        dir,
        destTc,
        destEn,
        arrivalsRaw: [],
      };
      groups.set(key, g);
    }

    const dup = g.arrivalsRaw.some((a) => Math.abs(a.etaMs - etaMs) <= 45000);
    if (dup) continue;

    g.arrivalsRaw.push({
      etaMs,
      mins,
      hkTime: formatHkHHMM(etaMs),
      rmk: String(row.rmk_tc || row.rmk_en || '').trim(),
    });
  }

  const out = [];
  for (const g of groups.values()) {
    g.arrivalsRaw.sort((a, b) => a.etaMs - b.etaMs);
    const arrivals = g.arrivalsRaw.slice(0, 3).map(({ mins, hkTime, rmk }) => ({ mins, hkTime, rmk }));
    if (!arrivals.length) continue;
    out.push({
      company: g.company,
      companyLabel: g.companyLabel,
      route: g.route,
      dir: g.dir,
      destTc: g.destTc,
      destEn: g.destEn,
      soonestMin: arrivals[0].mins,
      arrivals,
    });
  }

  out.sort((a, b) => a.soonestMin - b.soonestMin || a.route.localeCompare(b.route, 'en', { numeric: true }));
  return out;
}

const COVERAGE_NOTE = '覆蓋全港九巴及龍運官方實時到站（城巴官方無全港站座標總表，城巴路線請直接搜尋路線號）。';

async function lookupNearbyBuses({
  lat,
  lng,
  radiusMeters = 450,
  maxStops = 6,
  routeFilter = '',
  destHint = '',
  getKmbStopMap,
  fetchStopEta,
  nowMs = Date.now(),
} = {}) {
  const numLat = lat === undefined || lat === null || lat === '' ? NaN : Number(lat);
  const numLng = lng === undefined || lng === null || lng === '' ? NaN : Number(lng);
  if (!Number.isFinite(numLat) || !Number.isFinite(numLng)) {
    return {
      ok: false,
      error: '未收到手機 GPS 定位，請喺 iPhone 允許 OneCorp 取用位置，或者話我知你喺邊個車站／地標附近。',
    };
  }
  if (!isWithinHongKong(numLat, numLng)) {
    return {
      ok: false,
      error: '你現時嘅定位唔喺香港九巴／龍運覆蓋範圍內。',
    };
  }
  if (typeof getKmbStopMap !== 'function' || typeof fetchStopEta !== 'function') {
    return {
      ok: false,
      error: '附近巴士查詢服務暫未就緒，請稍後再試。',
    };
  }

  const stopMap = await getKmbStopMap();
  if (!stopMap || (stopMap instanceof Map ? stopMap.size === 0 : Object.keys(stopMap).length === 0)) {
    return {
      ok: false,
      error: '暫時讀取唔到九巴／龍運官方車站總表，請稍後再試。',
    };
  }

  const cleanRadius = Math.max(150, Math.min(1200, Number(radiusMeters) || 450));
  const { stops: nearest, expandedRadius } = findNearestStops(stopMap, numLat, numLng, {
    radiusMeters: cleanRadius,
    maxStops,
    fallbackRadiusMeters: Math.max(cleanRadius, 850),
  });
  const checkedAt = formatHkHHMMSS(nowMs);

  if (!nearest.length) {
    return {
      ok: true,
      stops: [],
      expandedRadius: false,
      radiusMeters: cleanRadius,
      checkedAt,
      emptyNote: `方圓 ${Math.max(cleanRadius, 850)} 米內搵唔到九巴／龍運巴士站。`,
      summary: `方圓 ${Math.max(cleanRadius, 850)} 米內暫時搵唔到九巴／龍運巴士站（更新：${checkedAt}）。`,
      coverageNote: COVERAGE_NOTE,
    };
  }

  const etaResults = await Promise.all(
    nearest.map(async (s) => {
      try {
        const j = await fetchStopEta(s.stopId);
        const raw = Array.isArray(j?.data) ? j.data : Array.isArray(j) ? j : [];
        return {
          ...s,
          routes: groupStopEtaRows(raw, { nowMs, maxWindowMin: 60, routeFilter, destHint }),
        };
      } catch {
        return { ...s, routes: [], fetchFailed: true };
      }
    })
  );

  const activeStops = etaResults.filter((s) => s.routes.length > 0);
  const finalStops = activeStops.length ? activeStops : etaResults;
  const routeCount = activeStops.reduce((sum, s) => sum + s.routes.length, 0);
  const emptyNote = activeStops.length
    ? ''
    : '附近巴士站未來 60 分鐘暫未有實時班次（可能已過尾班車）。';

  let summary = '';
  if (!activeStops.length) {
    const names = nearest.slice(0, 3).map((s) => `${s.nameTc}(${s.distMeters}米)`).join('、');
    summary = `最近站：${names}。${emptyNote}（更新：${checkedAt}）`;
  } else {
    const parts = activeStops.slice(0, 3).map((s) => {
      const rTxt = s.routes
        .slice(0, 4)
        .map((r) => {
          const mTxt = r.arrivals.map((a) => (a.mins <= 0 ? '即到' : `${a.mins}分`)).join('/');
          return `${r.route} 往${r.destTc}(${mTxt})`;
        })
        .join('、');
      return `${s.nameTc}(${s.distMeters}米・行約${s.walkMinutes}分)：${rTxt}`;
    });
    summary = `${parts.join('｜')}${expandedRadius ? '（附近 450 米無站，已擴至 850 米）' : ''}（更新：${checkedAt}）`;
  }

  return {
    ok: true,
    stops: finalStops,
    expandedRadius,
    radiusMeters: expandedRadius ? Math.max(cleanRadius, 850) : cleanRadius,
    routeCount,
    checkedAt,
    ...(emptyNote ? { emptyNote } : {}),
    summary,
    coverageNote: COVERAGE_NOTE,
  };
}

module.exports = {
  haversineMeters,
  isWithinHongKong,
  findNearestStops,
  groupStopEtaRows,
  lookupNearbyBuses,
  COVERAGE_NOTE,
};
