const fs = require('fs');
const path = require('path');
const express = require('express');
const { initializeApp, getApps, getApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { GoogleGenAI } = require('@google/genai');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const ROOT = __dirname;

const BLOCKED_PREFIXES = [
  '/server.js',
  '/package.json',
  '/package-lock.json',
  '/bun.lock',
  '/metadata.json',
  '/.env',
  '/.env.example',
  '/eslint.config.mjs',
  '/security_spec.md',
  '/firebase-blueprint.json',
  '/firestore.rules',
  '/firebase.json',
  '/node_modules',
  '/functions',
  '/tests',
  '/.git',
];

function loadFirebaseProjectId() {
  try {
    const cfgPath = path.join(ROOT, 'firebase-applet-config.json');
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    if (parsed && typeof parsed.projectId === 'string' && parsed.projectId.trim()) {
      return parsed.projectId.trim();
    }
  } catch {
    // Fallback below
  }
  return 'onecorp-de24a';
}

const FIREBASE_PROJECT_ID = loadFirebaseProjectId();
const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: FIREBASE_PROJECT_ID });
const adminAuth = getAuth(adminApp);

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !String(apiKey).trim()) return null;
  return new GoogleGenAI({
    apiKey: String(apiKey).trim(),
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const ALLOWED_OWNER_EMAILS = new Set([
  'alexlamchei@gmail.com',
  'alex35.lch@gmail.com',
]);

async function requireFirebaseAuth(req, res, next) {
  const header = String(req.headers.authorization || '');
  if (!header.startsWith('Bearer ')) {
    return res.status(401).json({
      error: '請先去「工具 → 更多」登入帳號先可使用後端服務（未登入唔可以呼叫）。',
    });
  }
  const token = header.slice(7).trim();
  if (!token || token.length > 8192) {
    return res.status(401).json({
      error: '登入憑證無效，請重新登入。',
    });
  }
  try {
    // verifyIdToken without checkRevoked uses Google's public certs (zero IAM required)
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded || !decoded.uid) {
      return res.status(401).json({ error: '登入憑證無效，請重新登入。' });
    }
    const email = String(decoded.email || '').trim().toLowerCase();
    if (!ALLOWED_OWNER_EMAILS.has(email)) {
      return res.status(403).json({
        error: '此網站只限授權擁有人帳號使用。',
      });
    }
    if (decoded.email_verified !== true) {
      return res.status(403).json({
        error: '請先去你嘅 Email 收件箱撳驗證連結，完成後再重新登入即可使用後端服務。',
      });
    }
    req.user = { uid: decoded.uid, email };
    return next();
  } catch {
    return res.status(401).json({
      error: '登入憑證無效或已過期，請重新登入後再試。',
    });
  }
}

function sanitizeMemory(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return {
    avoid: String(raw.avoid ?? '').slice(0, 500),
    budget: String(raw.budget ?? '').slice(0, 200),
    style: String(raw.style ?? '').slice(0, 500),
  };
}

app.use((req, res, next) => {
  const reqPath = req.path.toLowerCase();
  if (
    BLOCKED_PREFIXES.some(
      (prefix) => reqPath === prefix || reqPath.startsWith(prefix + '/')
    )
  ) {
    return res.status(404).end();
  }
  next();
});

app.use('/api', express.json({ limit: '64kb' }));

app.post('/api/gemini', requireFirebaseAuth, async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
  const role = typeof body.role === 'string' && body.role.trim()
    ? body.role.trim().slice(0, 80)
    : '同事';
  const colleague = typeof body.colleague === 'string'
    ? body.colleague.trim().slice(0, 40)
    : '';
  const memory = sanitizeMemory(body.memory);

  if (!prompt) {
    return res.status(400).json({ error: '請輸入吩咐內容。' });
  }
  if (prompt.length > 4000) {
    return res.status(400).json({ error: '吩咐內容過長（上限 4000 字）。' });
  }

  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      error: '後端未設定 GEMINI_API_KEY，請喺 Google AI Studio 的 Settings > Secrets 檢查或附上 API key。',
    });
  }

  const systemInstruction =
    `你係 OneCorp 嘅${role}${colleague ? `（${colleague}）` : ''}，用自然香港繁體中文（廣東話書面／口語適中）回覆老闆 Lam。` +
    '格式：第一行一定係「結論先行：…」，其後精簡分點、卡片式匯報，唔好長篇大論。' +
    '紅線：唔好虛構即時股價、空位或新聞；涉及郁錢、股票買賣、餐廳訂位，只能建議並標明「等你批准先執行」。';

  const memoryLines = [];
  if (memory.avoid) memoryLines.push(`忌口／避開：${memory.avoid}`);
  if (memory.budget) memoryLines.push(`預算：${memory.budget}`);
  if (memory.style) memoryLines.push(`匯報喜好：${memory.style}`);

  const inputText =
    (memoryLines.length ? `公司記憶：\n${memoryLines.join('\n')}\n\n` : '') +
    `老闆吩咐：${prompt}`;

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      system_instruction: systemInstruction,
      input: inputText,
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const text = (interaction?.output_text || '').trim();
    if (!text) {
      return res.status(502).json({ error: 'Gemini 未有回傳文字內容，請稍後再試。' });
    }
    return res.json({ text });
  } catch (err) {
    const status = Number(err?.status || err?.statusCode) || 502;
    const msg = String(err?.message || '');
    if (status === 403 || status === 400 && msg.includes('API_KEY')) {
      return res.status(502).json({
        error: 'Gemini API key 無效或權限不足，請喺 Google AI Studio 的 Settings > Secrets 檢查。',
      });
    }
    if (status === 429) {
      return res.status(429).json({
        error: 'Gemini API 暫時達到配額上限，請稍後再試。',
      });
    }
    console.error('Gemini backend error:', status, msg);
    return res.status(502).json({ error: '呼叫 Gemini 後端失敗，請稍後再試。' });
  }
});

app.get('/api/finnhub', requireFirebaseAuth, async (req, res) => {
  const rawSymbol = String(req.query.symbol || '').trim().toUpperCase();
  if (!/^[A-Z0-9.\-]{1,16}$/.test(rawSymbol)) {
    return res.status(400).json({ error: '股票代號格式不正確（例：NVDA、AAPL）。' });
  }

  const apiKey = process.env.FINNHUB_API_KEY;
  if (!apiKey || !String(apiKey).trim()) {
    return res.status(503).json({
      error: '後端未設定 FINNHUB_API_KEY，請喺 Google AI Studio 的 Settings > Secrets 新增 FINNHUB_API_KEY。',
    });
  }

  try {
    const upstream = await fetch(
      `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(rawSymbol)}`,
      {
        headers: { 'X-Finnhub-Token': String(apiKey).trim() },
      }
    );
    if (upstream.status === 401 || upstream.status === 403) {
      return res.status(502).json({ error: 'Finnhub API key 無效，請檢查 Secrets 內的 FINNHUB_API_KEY。' });
    }
    if (upstream.status === 429) {
      return res.status(429).json({ error: 'Finnhub 請求過於頻密，請稍後再試。' });
    }
    if (!upstream.ok) {
      return res.status(502).json({ error: `Finnhub 上游錯誤（${upstream.status}）` });
    }
    const q = await upstream.json();
    if (typeof q?.c !== 'number' || !Number.isFinite(q.c) || q.c <= 0) {
      return res.status(404).json({
        error: `查唔到 ${rawSymbol} 報價（Finnhub 免費版主要支援美股代號，例如 NVDA、AAPL）。`,
      });
    }
    const pct = typeof q.dp === 'number' && Number.isFinite(q.dp)
      ? ` (${q.dp >= 0 ? '+' : ''}${q.dp.toFixed(2)}%)`
      : '';
    return res.json({
      symbol: rawSymbol,
      price: `US$${q.c.toFixed(2)}${pct}`,
      rawPrice: q.c,
      changePct: typeof q.dp === 'number' && Number.isFinite(q.dp) ? q.dp : null,
      prevClose: typeof q.pc === 'number' && Number.isFinite(q.pc) ? q.pc : null,
      source: 'Finnhub',
      at: new Date().toLocaleString('zh-HK'),
    });
  } catch (err) {
    console.error('Finnhub proxy error:', err?.message || err);
    return res.status(502).json({ error: '連線 Finnhub 失敗，請稍後再試。' });
  }
});

function safeHttpUrl(raw) {
  try {
    const u = new URL(String(raw || ''));
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : '';
  } catch {
    return '';
  }
}

function isoDateOffset(daysOffset) {
  const d = new Date(Date.now() + daysOffset * 86400000);
  return d.toISOString().slice(0, 10);
}

app.get('/api/finnhub/intel', requireFirebaseAuth, async (req, res) => {
  const rawSymbol = String(req.query.symbol || '').trim().toUpperCase();
  if (!/^[A-Z0-9.\-]{1,16}$/.test(rawSymbol)) {
    return res.status(400).json({ error: '股票代號格式不正確（例：NVDA、AAPL）。' });
  }

  const apiKey = process.env.FINNHUB_API_KEY;
  if (!apiKey || !String(apiKey).trim()) {
    return res.status(503).json({
      error: '後端未設定 FINNHUB_API_KEY，請喺 Google AI Studio 的 Settings > Secrets 新增 FINNHUB_API_KEY。',
    });
  }

  const headers = { 'X-Finnhub-Token': String(apiKey).trim() };
  const symEnc = encodeURIComponent(rawSymbol);
  const nowStr = new Date().toLocaleString('zh-HK');
  const fromNews = isoDateOffset(-14);
  const toNews = isoDateOffset(0);
  const fromEarn = isoDateOffset(-7);
  const toEarn = isoDateOffset(90);

  const [quoteRes, newsRes, earnRes] = await Promise.allSettled([
    fetch(`https://finnhub.io/api/v1/quote?symbol=${symEnc}`, { headers }),
    fetch(`https://finnhub.io/api/v1/company-news?symbol=${symEnc}&from=${fromNews}&to=${toNews}`, { headers }),
    fetch(`https://finnhub.io/api/v1/calendar/earnings?symbol=${symEnc}&from=${fromEarn}&to=${toEarn}`, { headers }),
  ]);

  let authError = false;
  let rateLimited = false;
  let quote = null;
  let news = [];
  let events = [];

  if (quoteRes.status === 'fulfilled') {
    const r = quoteRes.value;
    if (r.status === 401 || r.status === 403) authError = true;
    else if (r.status === 429) rateLimited = true;
    else if (r.ok) {
      const q = await r.json().catch(() => null);
      if (typeof q?.c === 'number' && Number.isFinite(q.c) && q.c > 0) {
        quote = {
          rawPrice: q.c,
          changePct: typeof q.dp === 'number' && Number.isFinite(q.dp) ? q.dp : null,
          prevClose: typeof q.pc === 'number' && Number.isFinite(q.pc) ? q.pc : null,
          source: 'Finnhub',
          at: nowStr,
        };
      }
    }
  }

  if (authError) {
    return res.status(502).json({ error: 'Finnhub API key 無效，請檢查 Secrets 內的 FINNHUB_API_KEY。' });
  }
  if (rateLimited && !quote) {
    return res.status(429).json({ error: 'Finnhub 請求過於頻密，請稍後再試。' });
  }

  if (newsRes.status === 'fulfilled' && newsRes.value.ok) {
    const arr = await newsRes.value.json().catch(() => []);
    if (Array.isArray(arr)) {
      news = arr
        .filter((item) => item && typeof item.headline === 'string' && item.headline.trim())
        .slice(0, 5)
        .map((item) => ({
          headline: item.headline.trim().slice(0, 200),
          source: String(item.source || 'Finnhub').trim().slice(0, 60),
          at:
            typeof item.datetime === 'number' && item.datetime > 0
              ? new Date(item.datetime * 1000).toLocaleString('zh-HK')
              : nowStr,
          url: safeHttpUrl(item.url),
        }));
    }
  }

  if (earnRes.status === 'fulfilled' && earnRes.value.ok) {
    const payload = await earnRes.value.json().catch(() => null);
    const list = Array.isArray(payload?.earningsCalendar) ? payload.earningsCalendar : [];
    events = list
      .filter((item) => item && typeof item.date === 'string' && item.date.trim())
      .slice(0, 5)
      .map((item) => {
        const qtr = item.quarter && item.year ? `Q${item.quarter} ${item.year}` : '';
        const hr = item.hour === 'bmo' ? '盤前' : item.hour === 'amc' ? '盤後' : '';
        const eps = typeof item.epsEstimate === 'number' ? `｜EPS 預期 ${item.epsEstimate.toFixed(2)}` : '';
        return {
          type: '業績',
          label: `${rawSymbol} 業績公布${qtr ? `（${qtr}${hr ? ' ' + hr : ''}）` : ''}${eps}`.slice(0, 140),
          date: item.date.trim().slice(0, 20),
          source: 'Finnhub',
          at: nowStr,
        };
      });
  }

  return res.json({
    symbol: rawSymbol,
    quote,
    quoteVerified: Boolean(quote),
    news,
    newsVerified: news.length > 0,
    events,
    eventsVerified: events.length > 0,
    checkedAt: nowStr,
  });
});

app.use(
  express.static(ROOT, {
    index: 'index.html',
    dotfiles: 'ignore',
    etag: false,
    setHeaders(res) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    },
  })
);

app.get('/', (req, res) => {
  res.sendFile(path.join(ROOT, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`OneCorp server running at http://${HOST}:${PORT}`);
});
