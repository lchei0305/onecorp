'use strict';
const assert = require('assert');
const { extractUrls, lookupUrlsInText, sanitizeFakeFollowup } = require('../lib/web-lookup');
(async () => {
  assert.deepStrictEqual(extractUrls('https://www.instagram.com/p/Df9k7ftndBa/ 幫我搵下邊度有得買'), ['https://www.instagram.com/p/Df9k7ftndBa/']);
  const fakeFetch = async () => ({ ok: true, url: 'https://www.instagram.com/p/Df9k7ftndBa/', text: async () => '<meta property="og:title" content="Fansgoal MP"><meta property="og:description" content="門市:旺角新之城2樓202店 WhatsApp 61684986">' });
  const r = await lookupUrlsInText('https://www.instagram.com/p/Df9k7ftndBa/ 幫我搵下邊度有得買', fakeFetch);
  assert.strictEqual(r.ok, true); assert.ok(r.report.includes('旺角新之城')); assert.ok(r.report.includes('唔准承諾'));
  const bad = await lookupUrlsInText('https://example.invalid/x 邊度有得買', async () => { throw new Error('fetch failed'); });
  assert.strictEqual(bad.ok, false); assert.ok(bad.report.includes('貼截圖'));
  const clean = sanitizeFakeFollowup('我會喺5分鐘內覆你。已經轉交Marcus跟進。旺角有得買。');
  assert.ok(!clean.includes('5分鐘')); assert.ok(!clean.includes('轉交')); assert.ok(clean.includes('旺角有得買'));
  console.log('web-lookup tests pass');
})();
