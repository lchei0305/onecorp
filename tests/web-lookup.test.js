'use strict';
const assert = require('assert');
const {
  extractUrls, lookupUrlsInText, sanitizeFakeFollowup, isLoginWall,
  buildFallbackAnswer, isCounterQuestionOnly, buildSearchQueries,
} = require('../lib/web-lookup');

const LOGIN_HTML = '<html><head><title>Login • Instagram</title></head><body>Log in to Instagram 請登入</body></html>';
const DDG_HTML = `<html><body>
<div class="result results_links"><div class="result__body">
<a class="result__a" href="https://example.com/fansgoal">Fansgoal MP Funko專門店</a>
<a class="result__snippet">門市地點: 1)旺角新之城2樓202店 2)旺角皆旺商場2樓230店 WhatsApp 61684986 我的英雄學院 Funko Pop</a>
</div></div></body></html>`;

(async () => {
  assert.deepStrictEqual(
    extractUrls('https://www.instagram.com/p/Df9k7ftndBa/ 幫我搵下邊度有得買'),
    ['https://www.instagram.com/p/Df9k7ftndBa/']);
  assert.strictEqual(isLoginWall(LOGIN_HTML, 'https://www.instagram.com/accounts/login/'), true);

  // Lam scenario: IG link + screenshot context (Claire already recognised
  // 轟焦凍 Funko), production IG serves login wall on EVERY route.
  // Must fall back to keyword search and surface purchase locations.
  const prodFetch = async (url) => {
    const u = String(url);
    if (u.includes('duckduckgo.com') || u.includes('bing.com')) {
      return { ok: true, url: u, text: async () => DDG_HTML };
    }
    return { ok: true, url: 'https://www.instagram.com/accounts/login/', text: async () => LOGIN_HTML };
  };
  const prompt = 'https://www.instagram.com/p/Df9k7ftndBa/?fqnt=enB6MTM2aGI4OGY0 幫我搵邊啲地方有得買';
  const context = '老闆附上截圖；Claire已辨識：圖中係《我的英雄學院》轟焦凍嘅 Funko Pop 模型。老闆答：想搵邊度有得買';
  const r = await lookupUrlsInText(prompt, prodFetch, { contextText: context });
  assert.strictEqual(r.ok, true, 'login-wall IG must still produce an answer via search');
  assert.strictEqual(r.searchFallback, true);
  assert.ok(r.report.includes('旺角新之城2樓202店'), r.report);
  assert.ok(r.report.includes('皆旺商場2樓230店'), r.report);
  assert.ok(r.report.includes('嚴禁反問'), 'must forbid counter-questions');
  assert.ok(!r.report.includes('請老闆貼截圖'), 'must not ask boss to re-supply screenshot');

  // Deterministic fallback answer (Gemini timeout / counter-question case)
  const fb = buildFallbackAnswer(r.report);
  assert.ok(fb.includes('新之城') && fb.includes('皆旺'), fb);
  assert.ok(!/請問|重試/.test(fb), fb);
  assert.strictEqual(isCounterQuestionOnly('結論先行：請問你想搵邊度有得買定想點樣安排？'), true);
  assert.strictEqual(isCounterQuestionOnly('結論先行：請直接把模型英文名稱傳上嚟。'), true);
  assert.strictEqual(isCounterQuestionOnly(fb), false);

  // Embed route works when IG allows it: caption carries shop info.
  const embedFetch = async (url) => {
    if (String(url).includes('/embed/captioned/')) {
      return { ok: true, url: String(url), text: async () =>
        '<meta property="og:description" content="Fansgoal MP 我的英雄學院 Funko 門市:旺角新之城2樓202店 WhatsApp 61684986">' };
    }
    return { ok: true, url: 'https://www.instagram.com/accounts/login/', text: async () => LOGIN_HTML };
  };
  const r2 = await lookupUrlsInText(prompt, embedFetch, { contextText: context });
  assert.strictEqual(r2.ok, true); assert.ok(r2.report.includes('新之城'));

  // Queries use already-given clues, no need to ask boss again.
  const qs = buildSearchQueries(prompt, context);
  assert.ok(qs.some((q) => q.includes('轟焦凍')), qs.join('|'));

  const clean = sanitizeFakeFollowup('我會喺5分鐘內覆你。已經轉交Marcus跟進。旺角有得買。');
  assert.ok(!clean.includes('5分鐘')); assert.ok(!clean.includes('轉交')); assert.ok(clean.includes('旺角有得買'));
  console.log('web-lookup tests pass');
})().catch((e) => { console.error(e); process.exit(1); });
