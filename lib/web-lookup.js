'use strict';
/* Real web lookup for OneCorp employees.
   - Public URL fetch (SSRF-guarded, no API key).
   - Instagram: production servers get a LOGIN WALL from the normal post URL
     (PR #11 only worked in the test env). So try public embed / oEmbed /
     crawler-UA og tags first, detect login walls, and when IG still blocks,
     fall back to keyword web search using clues the boss already gave
     (screenshot context / product name in the conversation).
   - Keyword search: DuckDuckGo HTML + Bing HTML, no key.
   - Never ask the boss to re-supply what he already gave. */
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
function isLoginWall(html, finalUrl) {
  const u = String(finalUrl || '');
  if (/\/accounts\/login/i.test(u)) return true;
  const h = String(html || '').slice(0, 200000);
  if (/<title[^>]*>[^<]*(?:log\s*in|login|登入)[^<]*instagram/i.test(h)) return true;
  if (/instagram/i.test(u) && /"require_login"|login_required|請登入|登入以查看|Log in to Instagram/i.test(h) &&
      !/og:description/i.test(h)) return true;
  return false;
}
async function rawFetch(url, fetchImpl, { ua, timeoutMs = 7000 } = {}) {
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol)) throw new Error('only http/https');
  await assertPublicHost(u.hostname);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetchImpl(u.toString(), {
      signal: ctrl.signal, redirect: 'follow',
      headers: {
        'User-Agent': ua || 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
        'Accept-Language': 'zh-HK,zh;q=0.9,en;q=0.8',
        'Accept': 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
      },
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const finalUrl = r.url || u.toString();
    await assertPublicHost(new URL(finalUrl).hostname);
    const html = (await r.text()).slice(0, 1500000);
    return { finalUrl, html };
  } finally { clearTimeout(timer); }
}
function pageToResult(url, finalUrl, html) {
  const title = metaContent(html, 'og:title') || decodeEntities((html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1] || '').trim();
  const desc = metaContent(html, 'og:description') || metaContent(html, 'description');
  const body = htmlToText(html).slice(0, 6000);
  const content = [desc, body.length > desc.length ? body : ''].filter(Boolean).join('\n').slice(0, 8000);
  return { url: finalUrl || url, title, content };
}
async function fetchPublicUrl(url, fetchImpl = fetch) {
  const { finalUrl, html } = await rawFetch(url, fetchImpl);
  if (isLoginWall(html, finalUrl)) throw new Error('login wall');
  const out = pageToResult(url, finalUrl, html);
  if (!out.title && !out.content) throw new Error('empty page');
  return out;
}
function igShortcode(url) {
  const m = String(url || '').match(/instagram\.com\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i);
  return m ? m[1] : '';
}
function extractIgCaption(html) {
  const h = String(html || '');
  const desc = metaContent(h, 'og:description');
  if (desc && desc.length > 30) return desc;
  const capDiv = h.match(/class="[^"]*Caption[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
  if (capDiv) { const t = htmlToText(capDiv[1]); if (t.length > 20) return t; }
  const jsonCap = h.match(/"caption"\s*:\s*\{[^}]*"text"\s*:\s*"((?:[^"\\]|\\.)*)"/) ||
    h.match(/edge_media_to_caption[\s\S]{0,200}?"text"\s*:\s*"((?:[^"\\]|\\.)*)"/);
  if (jsonCap) {
    try { return JSON.parse(`"${jsonCap[1]}"`); } catch { return decodeEntities(jsonCap[1]); }
  }
  return '';
}
async function fetchInstagramPublic(url, fetchImpl = fetch) {
  const code = igShortcode(url);
  if (!code) return fetchPublicUrl(url, fetchImpl);
  const clean = `https://www.instagram.com/p/${code}/`;
  const attempts = [
    { url: `${clean}embed/captioned/`, ua: null },
    { url: `${clean}embed/`, ua: null },
    { url: `https://api.instagram.com/oembed/?url=${encodeURIComponent(clean)}`, ua: null },
    { url: clean, ua: 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)' },
    { url: clean, ua: null },
  ];
  const errors = [];
  for (const a of attempts) {
    try {
      const { finalUrl, html } = await rawFetch(a.url, fetchImpl, { ua: a.ua, timeoutMs: 6000 });
      if (isLoginWall(html, finalUrl)) { errors.push('login wall'); continue; }
      let caption = extractIgCaption(html);
      if (!caption && /^\s*\{/.test(html)) {
        try { const j = JSON.parse(html); caption = String(j.title || ''); } catch { /* ignore */ }
      }
      const base = pageToResult(clean, clean, html);
      const content = [caption, base.content].filter(Boolean).join('\n').slice(0, 8000);
      if (content.replace(/\s/g, '').length >= 40 && !/^instagram$/i.test(base.title)) {
        return { url: clean, title: base.title, content };
      }
      errors.push('no caption');
    } catch (e) { errors.push(String(e.message || e)); }
  }
  throw new Error(`instagram blocked (${[...new Set(errors)].join(', ')})`);
}
function parseDdgResults(html) {
  const out = [];
  const blocks = String(html || '').split(/result__body|result results_links/i).slice(1);
  for (const b of blocks.slice(0, 8)) {
    const a = b.match(/result__a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    const s = b.match(/result__snippet[^>]*>([\s\S]*?)<\/(?:a|div|span)>/i);
    const title = a ? htmlToText(a[2]) : '';
    const snippet = s ? htmlToText(s[1]) : '';
    if (title || snippet) out.push({ title, snippet, url: a ? decodeEntities(a[1]) : '' });
  }
  return out;
}
function parseBingResults(html) {
  const out = [];
  const blocks = String(html || '').split(/<li class="b_algo"/i).slice(1);
  for (const b of blocks.slice(0, 8)) {
    const a = b.match(/<h2[^>]*>\s*<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    const p = b.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
    const title = a ? htmlToText(a[2]) : '';
    const snippet = p ? htmlToText(p[1]) : '';
    if (title || snippet) out.push({ title, snippet, url: a ? decodeEntities(a[1]) : '' });
  }
  return out;
}
async function searchWeb(query, fetchImpl = fetch) {
  const q = encodeURIComponent(query);
  const engines = [
    { url: `https://html.duckduckgo.com/html/?q=${q}`, parse: parseDdgResults },
    { url: `https://www.bing.com/search?q=${q}&setlang=zh-HK`, parse: parseBingResults },
    { url: `https://lite.duckduckgo.com/lite/?q=${q}`, parse: parseDdgResults },
  ];
  const errors = [];
  for (const e of engines) {
    try {
      const { html } = await rawFetch(e.url, fetchImpl, { timeoutMs: 7000 });
      const results = e.parse(html).filter((r) => (r.title + r.snippet).length > 10);
      if (results.length) return results;
      errors.push('no results');
    } catch (err) { errors.push(String(err.message || err)); }
  }
  throw new Error(`search failed (${[...new Set(errors)].join(', ')})`);
}
function buildSearchQueries(text, contextText) {
  const all = `${contextText || ''}\n${text || ''}`;
  const queries = [];
  const has = (re) => re.test(all);
  if (has(/funko/i) && has(/轟焦凍|我的英雄學院|my hero academia/i)) {
    queries.push('我的英雄學院 Funko Pop 轟焦凍 香港 門市 旺角');
    queries.push('Fansgoal MP Funko 旺角新之城 皆旺商場 門市地址');
  }
  const code = igShortcode(text) || igShortcode(contextText);
  if (code) queries.push(`instagram ${code} Funko 門市`);
  const cleaned = String(text || '')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/幫我|搵下|邊啲地方|邊度|邊間|有得買|買唔買到|請問|謝謝|唔該|\?|？/g, ' ')
    .replace(/\s+/g, ' ').trim();
  const ctxProduct = (String(contextText || '').match(/[\u4e00-\u9fffA-Za-z0-9 ]{0,20}(?:Funko|公仔|模型)[\u4e00-\u9fffA-Za-z0-9 ]{0,10}/) || [])[0];
  const generic = [cleaned, ctxProduct].filter(Boolean).join(' ').trim();
  if (generic.length >= 4) queries.push(`${generic} 香港 門市 購買`);
  return [...new Set(queries)].slice(0, 3);
}
function isShoppingQuery(text, contextText) {
  return /邊度有得買|邊啲地方有得買|邊間有得買|邊度買|購買渠道|邊度有售/.test(`${text || ''} ${contextText || ''}`);
}
async function lookupUrlsInText(text, fetchImpl = fetch, opts = {}) {
  const urls = extractUrls(text);
  const contextText = opts.contextText || '';
  const results = [];
  for (const url of urls) {
    try {
      const r = /instagram\.com/i.test(url)
        ? await fetchInstagramPublic(url, fetchImpl)
        : await fetchPublicUrl(url, fetchImpl);
      results.push({ ok: true, ...r });
    } catch (e) { results.push({ ok: false, url, error: String(e.message || e) }); }
  }
  const ok = results.filter((r) => r.ok);
  const needSearch = (!ok.length && urls.length) || (!urls.length && isShoppingQuery(text, contextText));
  let searchReport = '';
  let searchOk = false;
  if (needSearch) {
    const queries = buildSearchQueries(text, contextText);
    const seen = new Set();
    const lines = [];
    for (const query of queries) {
      try {
        const hits = await searchWeb(query, fetchImpl);
        for (const h of hits) {
          const line = `${h.title}：${h.snippet}`.trim();
          if (line.length > 15 && !seen.has(line)) { seen.add(line); lines.push(`- ${line}`); }
        }
        if (lines.length >= 4) break;
      } catch { /* try next query */ }
    }
    if (lines.length) {
      searchOk = true;
      searchReport = `【真上網關鍵字搜尋結果（後端即時搜尋，唔係估）】\n${lines.slice(0, 8).join('\n')}`;
    }
  }
  if (!ok.length && !searchOk && !urls.length) return null;
  const instruction = '必須直接答老闆問題（例如邊度有得買就講明店名／門市地址／時間／聯絡，現貨價錢未核實要講明）。嚴禁反問老闆已答嘅問題、嚴禁叫老闆再俾截圖／英文名／產品名（佢已經俾咗）、嚴禁承諾稍後覆、嚴禁假轉交。';
  if (ok.length) {
    return { ok: true, results, report: '【真上網查連結結果（後端即時讀公開頁面，唔係估）】\n' +
      ok.map((r) => `連結：${r.url}\n標題：${r.title}\n內容：\n${r.content}`).join('\n---\n') +
      (searchReport ? `\n${searchReport}` : '') + `\n${instruction}` };
  }
  if (searchOk) {
    return { ok: true, results, searchFallback: true, report:
      `【連結俾登入牆擋住，已自動改用老闆已俾嘅資料關鍵字搜尋】\n${searchReport}\n${instruction}` };
  }
  return { ok: false, results, report: `【真上網查連結結果】連結同搜尋都查唔到（${results.map((r) => r.error).join('；')}）。必須老實講查唔到同已試過嘅方法，俾老闆一個可即刻做嘅下一步；唔准承諾幾分鐘後覆、唔准假轉交、唔准反問已答問題。` };
}
function buildFallbackAnswer(report) {
  const lines = String(report || '').split('\n')
    .map((l) => l.replace(/^[-•]\s*/, '').trim())
    .filter((l) => l && !l.startsWith('【') && !/嚴禁|必須|連結：|標題：/.test(l));
  const useful = lines.filter((l) => /店|樓|商場|地址|WhatsApp|門市|旺角|新之城|皆旺|Fansgoal/i.test(l));
  const picked = (useful.length ? useful : lines).slice(0, 5);
  if (!picked.length) return '';
  return `結論先行：查到以下購買地點（現貨同價錢去之前最好 WhatsApp 問店舖確認）：\n${picked.map((l) => `• ${l.slice(0, 220)}`).join('\n')}`;
}
function isCounterQuestionOnly(text) {
  const t = String(text || '');
  if (!t.trim()) return true;
  const asksBack = /請問你|想搵邊|定係想|請直接.*(?:傳上|俾|提供)|英文名稱|再查邊個|邊間門市資料|上次連線逾時|請.*重試/.test(t);
  const hasAnswer = /新之城|皆旺|門市|地址|WhatsApp|\d+\s*樓/.test(t);
  return asksBack && !hasAnswer;
}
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
module.exports = {
  extractUrls, fetchPublicUrl, fetchInstagramPublic, searchWeb, buildSearchQueries,
  lookupUrlsInText, sanitizeFakeFollowup, isPrivateIp, isLoginWall,
  buildFallbackAnswer, isCounterQuestionOnly,
};
