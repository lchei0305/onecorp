'use strict';
const assert = require('assert');
const { parseWeatherIntent, parseMapIntent, fetchWeatherReport, fetchMapReport } = require('../lib/weather-map');

(async () => {
  assert.strictEqual(parseWeatherIntent('聽日天氣點呀').isWeather, true);
  assert.strictEqual(parseWeatherIntent('聽日天氣點呀').dayOffset, 1);
  assert.strictEqual(parseWeatherIntent('而家屯門落唔落雨').place, '屯門');
  assert.strictEqual(parseWeatherIntent('幫我記帳').isWeather, false);
  assert.strictEqual(parseMapIntent('點去中環交易廣場').destination, '中環交易廣場');
  assert.strictEqual(parseMapIntent('961班次').isMap, false);

  // Live real checks (Hong Kong)
  const w = await fetchWeatherReport(parseWeatherIntent('聽日天氣點呀，要唔要帶遮'), fetch, {});
  assert.match(w, /Open-Meteo/); assert.match(w, /°C/); assert.match(w, /聽日/); assert.match(w, /降雨機率/);
  console.log(w.split('\n').slice(0, 3).join('\n'));

  const m = await fetchMapReport(parseMapIntent('由旺角去中環交易廣場點去'), fetch, {});
  assert.match(m, /OpenStreetMap/); assert.match(m, /google\.com\/maps/); assert.match(m, /maps\.apple\.com/);
  console.log(m);
  console.log('weather-map.test PASS');
})().catch((e) => { console.error(e); process.exit(1); });
