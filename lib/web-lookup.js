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
function extractContextKeywords(text, contextText) {
  const ctx = String(contextText || '').trim();
  const terms = [];
  // Extract quoted / book-title / explicit product phrases generically from context
  for (const m of ctx.matchAll(/[《「『"“]([^》」』"”]{2,20})[》」』"”]/g)) {
    const clean = m[1].trim();
    if (clean && !/截圖|連結|老闆|圖中/.test(clean)) terms.push(clean);
  }
  const prodLine = ctx.match(/(?:辨識|圖中係|產品|商品|書名|型號|店名)[：:\s]*([^\n。！？；;]{3,42})/);
  if (prodLine) {
    const cleaned = prodLine[1]
      .replace(/《[^》]*》/g, ' ')
      .replace(/^(?:圖中係|係|呢個係|呢款係)\s*/, '')
      .replace(/[嘅的是模型]?$/g, '')
      .replace(/[^\u4e00-\u9fffA-Za-z0-9 ]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleaned.length >= 2) terms.push(cleaned);
  }
  const tClean = String(text || '')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/幫我|搵下|查下|邊啲地方|邊度|邊間|有得買|買唔買到|有冇|請問|謝謝|唔該|\?|？|！|!/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (tClean.length >= 2) terms.push(tClean);
  return [...new Set(terms)];
}

function buildSearchQueries(text, contextText) {
  const all = `${contextText || ''}\n${text || ''}`;
  const queries = [];
  const terms = extractContextKeywords(text, contextText);
  const wantShop = isShoppingQuery(text, contextText);
  if (terms.length) {
    const top = terms.slice(0, 2).join(' ').slice(0, 60).trim();
    if (top.length >= 2) queries.push(wantShop ? `${top} 香港 門市 購買` : top);
    if (terms.length >= 2 && terms[0].length >= 2 && terms[0] !== top) {
      queries.push(wantShop ? `${terms[0]} 香港` : terms[0]);
    }
  }
  const code = igShortcode(all);
  if (code) queries.push(`instagram ${code}${terms[0] ? ` ${terms[0].slice(0, 24)}` : ''}`);
  return [...new Set(queries.filter((q) => q.trim().length >= 3))].slice(0, 3);
}

function isShoppingQuery(text, contextText) {
  return /邊度有得買|邊啲地方有得買|邊間有得買|邊度買|購買渠道|邊度有售/.test(`${text || ''} ${contextText || ''}`);
}

function hkNowLabel() {
  return new Date().toLocaleString('zh-HK', { timeZone: 'Asia/Hong_Kong', hour12: false });
}

async function lookupUrlsInText(text, fetchImpl = fetch, opts = {}) {
  const urls = extractUrls(text);
  const contextText = opts.contextText || '';
  const checkedAt = hkNowLabel();
  const results = [];
  for (const url of urls) {
    try {
      const r = /instagram\.com/i.test(url)
        ? await fetchInstagramPublic(url, fetchImpl)
        : await fetchPublicUrl(url, fetchImpl);
      results.push({ ok: true, ...r, checkedAt });
    } catch (e) {
      results.push({ ok: false, url, error: String(e.message || e), checkedAt });
    }
  }
  const ok = results.filter((r) => r.ok);
  const needSearch =
    Boolean(opts.forceSearch) ||
    (!ok.length && urls.length > 0) ||
    (!urls.length && isShoppingQuery(text, contextText));

  const searchResults = [];
  let searchReport = '';
  let searchOk = false;
  if (needSearch) {
    const queries = opts.query ? [String(opts.query).trim()] : buildSearchQueries(text, contextText);
    const seen = new Set();
    const lines = [];
    for (const query of queries) {
      try {
        const hits = await searchWeb(query, fetchImpl);
        for (const h of hits) {
          const line = `${h.title}：${h.snippet}`.trim();
          if (line.length > 15 && !seen.has(line)) {
            seen.add(line);
            searchResults.push({ title: h.title, snippet: h.snippet, url: h.url || '' });
            lines.push(`- ${line}${h.url ? ` (${h.url})` : ''}`);
          }
        }
        if (lines.length >= 4) break;
      } catch { /* try next query */ }
    }
    if (lines.length) {
      searchOk = true;
      searchReport = `【真上網關鍵字搜尋結果（後端即時搜尋，查詢時間 ${checkedAt}）】\n${lines.slice(0, 8).join('\n')}`;
    }
  }
  if (!ok.length && !searchOk && !urls.length) return null;
  const instruction = '必須直接根據上述真實內容回答，列出實際標題／重點／店名／地址／連結與來源時間（未核實價格或現貨要講明）。嚴禁反問已答問題、嚴禁承諾稍後覆、嚴禁假轉交其他同事。';
  if (ok.length) {
    return {
      ok: true,
      source: '公開網頁直接讀取',
      checkedAt,
      results,
      urlsRead: results,
      searchResults,
      report:
        `【真上網查連結結果（後端即時讀公開頁面，查詢時間 ${checkedAt}）】\n` +
        ok.map((r) => `連結：${r.url}\n標題：${r.title}\n內容：\n${r.content}`).join('\n---\n') +
        (searchReport ? `\n${searchReport}` : '') +
        `\n${instruction}`,
    };
  }
  if (searchOk) {
    return {
      ok: true,
      source: urls.length ? '連結受登入牆阻擋，改用搜尋結果' : '公開網頁關鍵字搜尋',
      checkedAt,
      results,
      urlsRead: results,
      searchResults,
      searchFallback: true,
      report:
        `【連結俾登入牆或限制擋住，已自動改用關鍵字搜尋（${checkedAt}）】\n${searchReport}\n${instruction}`,
    };
  }
  const errSummary = results.map((r) => r.error).filter(Boolean).join('；') || '網頁無法讀取且搜尋無結果';
  return {
    ok: false,
    source: '公開網頁／搜尋',
    checkedAt,
    error: errSummary,
    results,
    urlsRead: results,
    searchResults: [],
    report: `【真上網查連結結果】查唔到（${errSummary}）。必須老實講查唔到同原因，唔准承諾幾分鐘後覆、唔准假轉交其他同事、唔准虛構網頁內容。`,
  };
}

function buildFallbackAnswer(report) {
  const lines = String(report || '').split('\n')
    .map((l) => l.replace(/^[-•]\s*/, '').trim())
    .filter((l) => l && !l.startsWith('【') && !/嚴禁|必須|連結：|標題：/.test(l));
  const useful = lines.filter((l) => /https?:\/\/|店|樓|商場|地址|WhatsApp|門市|價格|時間/i.test(l));
  const picked = (useful.length ? useful : lines).slice(0, 5);
  if (!picked.length) return '';
  return `查到以下公開資料（細節或現貨請以原連結為準）：\n${picked.map((l) => `• ${l.slice(0, 220)}`).join('\n')}`;
}

function isCounterQuestionOnly(text) {
  const t = String(text || '');
  if (!t.trim()) return true;
  const asksBack = /請問你|想搵邊|定係想|請直接.*(?:傳上|俾|提供)|英文名稱|再查邊個|邊間門市資料|上次連線逾時|請.*重試/.test(t);
  const hasAnswer = /https?:\/\/|門市|地址|WhatsApp|\d+\s*樓|標題/i.test(t);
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
