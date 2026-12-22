'use strict';
/* Real web lookup for OneCorp employees: fetch PUBLIC urls server-side.
   No API key needed. SSRF-guarded: http/https only, no private/local hosts. */
const dns = require('dns').promises;
const net = require('net');

function extractUrls(text) {
  const m = String(text || '').match(/https?:\/\/[^\s，。、）)\]】」』"']+/gi) || [];
  return [...new Set(m.map((u) => u.replace(/[.,;!?]+$/, '')))].slice(0, 3);
}
function isPrivateIp(ip) {
  if (!net.isIP(ip)) return true;
  if (ip.includes(':')) return /^(::1|fe80:|fc|fd)/i.test(ip);
  const p = ip.split('.').map(Number);
  return p[0] === 10 || p[0] === 127 || p[0] === 0 ||
    (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
    (p[0] === 192 && p[1] === 168) || (p[0] === 169 && p[1] === 254);
}
async function assertPublicHost(hostname) {
  if (/^(localhost|.*\.local|.*\.internal)$/i.test(hostname)) throw new Error('private host blocked');
  if (net.isIP(hostname)) { if (isPrivateIp(hostname)) throw new Error('private ip blocked'); return; }
  const addrs = await dns.lookup(hostname, { all: true });
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) throw new Error('private ip blocked');
}
function decodeEntities(s) {
  return String(s || '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
}
function metaContent(html, prop) {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']*)["']`, 'i');
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${prop}["']`, 'i');
  const m = html.match(re) || html.match(re2);
  return m ? decodeEntities(m[1]).trim() : '';
}
function htmlToText(html) {
  return decodeEntities(String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, ' '))
    .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
}
async function fetchPublicUrl(url, fetchImpl = fetch) {
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol)) throw new Error('only http/https');
  await assertPublicHost(u.hostname);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const r = await fetchImpl(u.toString(), {
      signal: ctrl.signal, redirect: 'follow',
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OneCorp/1.0)', 'Accept-Language': 'zh-HK,zh;q=0.9,en;q=0.8' },
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const finalUrl = r.url || u.toString();
    await assertPublicHost(new URL(finalUrl).hostname);
    const html = (await r.text()).slice(0, 1500000);
    const title = metaContent(html, 'og:title') || decodeEntities((html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1] || '').trim();
    const desc = metaContent(html, 'og:description') || metaContent(html, 'description');
    const body = htmlToText(html).slice(0, 6000);
    const content = [desc, body.length > desc.length ? body : ''].filter(Boolean).join('\n').slice(0, 8000);
    if (!title && !content) throw new Error('empty page');
    return { url: finalUrl, title, content };
  } finally { clearTimeout(timer); }
}
async function lookupUrlsInText(text, fetchImpl) {
  const urls = extractUrls(text);
  if (!urls.length) return null;
  const results = [];
  for (const url of urls) {
    try { results.push({ ok: true, ...(await fetchPublicUrl(url, fetchImpl)) }); }
    catch (e) { results.push({ ok: false, url, error: String(e.message || e) }); }
  }
  const ok = results.filter((r) => r.ok);
  if (!ok.length) {
    return { ok: false, results, report: `【真上網查連結結果】查唔到：${results.map((r) => `${r.url}（${r.error}）`).join('；')}。必須老實同老闆講查唔到同原因，唔准承諾幾分鐘後覆、唔准假轉交；請老闆貼截圖或產品名俾你再查。` };
  }
  return { ok: true, results, report: '【真上網查連結結果（後端即時讀公開頁面，唔係估）】\n' + ok.map((r) => `連結：${r.url}\n標題：${r.title}\n內容：\n${r.content}`).join('\n---\n') + '\n必須根據上面真內容直接答老闆（例如邊度有得買就講明門市地址/時間/聯絡），唔准承諾稍後覆、唔准假轉交同事。' };
}
/* Strip fake follow-up promises. Real handoff = system actually ran relay. */
function sanitizeFakeFollowup(text, { hasRealHandoff = false } = {}) {
  let t = String(text || '');
  const fakePatterns = [
    /[^。\n]*(?:\d+\s*分鐘內|稍後|稍候|等陣|一陣間)[^。\n]*(?:覆|回覆|報上|跟進|查)[^。\n]*[。]?/g,
    /[^。\n]*(?:正全力|全速|即刻再跟進|親自接手|深入跟進|目標已鎖定)[^。\n]*[。]?/g,
  ];
  if (!hasRealHandoff) {
    fakePatterns.push(/[^。\n]*(?:轉交|交俾|交畀|取消轉交)[^。\n]*[。]?/g);
  }
  for (const re of fakePatterns) t = t.replace(re, '');
  return t.replace(/\n{3,}/g, '\n\n').trim();
}
module.exports = { extractUrls, fetchPublicUrl, lookupUrlsInText, sanitizeFakeFollowup, isPrivateIp };
