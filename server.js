const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const webpush = require('web-push');
const { initializeApp, getApps, getApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { GoogleGenAI } = require('@google/genai');
const { runGeminiUnified, isRateLimitError } = require('./lib/gemini-adapter');
const {
  scoreBusDirection,
  pickDirectionCandidates,
  nearestStopInDirection,
  extractBusRouteFromText: extractBusRouteRaw,
  parseClockMinutes,
  formatClock,
  splitArrivalsByDeparture,
  parseCantoneseTransportIntent,
  shouldLearnMemory,
} = require('./lib/bus-direction');
const { parseCantoneseIntent, CANTONESE_GUIDE } = require('./lib/cantonese-intent');
const { requestedStopKeyword, applyResolvedStop, isStopConsistent } = require('./lib/bus-alert-sync');
const { lookupUrlsInText, sanitizeFakeFollowup, buildFallbackAnswer, isCounterQuestionOnly } = require('./lib/web-lookup');
const { guardCompletionClaims } = require('./lib/evidence-guard');
const { parseWeatherIntent, parseMapIntent, fetchWeatherReport, fetchMapReport } = require('./lib/weather-map');
const {
  SHORT_TERM_DEFAULTS,
  fetchShortTermIndicatorsMap,
  attachRiskBounds,
  evaluateHardRiskExits,
  computeTradingStats,
  generateFollowSignals,
  formatIndicatorsForPrompt,
} = require('./lib/short-term-trader');
const {
  AGENT_SPECS,
  evaluateProactiveTriggers,
  runMultiAgentHandoff,
  runAutonomousColleagueJob,
  runBoardroomMeeting,
} = require('./lib/autonomous-agents');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const ROOT = __dirname;
const RUNTIME_DIR = path.join(ROOT, '.onecorp-runtime');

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
  '/lib',
  '/tests',
  '/.git',
  '/.onecorp-runtime',
  '/.gmp_cache',
];

function ensureRuntimeDir() {
  if (!fs.existsSync(RUNTIME_DIR)) {
    fs.mkdirSync(RUNTIME_DIR, { recursive: true, mode: 0o700 });
  }
}

function runtimeFilePath(name) {
  if (!/^[a-z0-9_-]+\.json$/.test(name)) {
    throw new Error('Invalid runtime store filename');
  }
  const resolved = path.resolve(RUNTIME_DIR, name);
  if (!resolved.startsWith(RUNTIME_DIR + path.sep)) {
    throw new Error('Path traversal blocked');
  }
  return resolved;
}

function readRuntimeJson(name, fallback) {
  try {
    const file = runtimeFilePath(name);
    if (!fs.existsSync(file)) return fallback;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeRuntimeJson(name, data) {
  ensureRuntimeDir();
  const file = runtimeFilePath(name);
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

function recordAutonomousOutput({ task = null, activity = null } = {}) {
  try {
    const store = readRuntimeJson('agent_activity.json', { items: [], lastHeartbeatAt: null });
    const items = Array.isArray(store.items) ? store.items : [];
    if (activity && activity.id) {
      const deduped = items.filter((x) => x && x.id !== activity.id);
      deduped.unshift(activity);
      store.items = deduped.slice(0, 80);
    }
    store.updatedAt = new Date().toISOString();
    writeRuntimeJson('agent_activity.json', store);

    if (task || activity) {
      const pending = readRuntimeJson('pending.json', { drafts: [], health: {} });
      if (task && task.id) {
        const prevTasks = Array.isArray(pending.autonomousTasks) ? pending.autonomousTasks : [];
        pending.autonomousTasks = [task, ...prevTasks.filter((t) => t && String(t.id) !== String(task.id))].slice(0, 30);
      }
      if (activity && activity.id) {
        const prevActs = Array.isArray(pending.activityFeed) ? pending.activityFeed : [];
        pending.activityFeed = [activity, ...prevActs.filter((a) => a && a.id !== activity.id)].slice(0, 50);
      }
      writeRuntimeJson('pending.json', pending);
    }
  } catch (err) {
    console.warn('recordAutonomousOutput warning:', err?.message || err);
  }
}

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
  const opts = { apiKey: String(apiKey).trim() };
  if (process.env.GEMINI_USE_INTERACTIONS === '1') {
    opts.httpOptions = { headers: { 'User-Agent': 'aistudio-build' } };
  }
  return new GoogleGenAI(opts);
}

async function runGeminiInteraction(ai, params, timeoutMs = 35000) {
  return runGeminiUnified(ai, params, timeoutMs);
}

function parseGeminiJson(rawText) {
  const s = String(rawText || '').trim();
  if (!s) return {};
  const cleaned = s
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error('AI 回傳格式異常，請再試一次。');
  }
}

function getMapsApiKey() {
  const raw = process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '';
  return String(raw).trim();
}

/* ---- Personal Shortcut / Cron Token Management ---- */
function getOrCreateTokens() {
  const envShortcut = String(process.env.SHORTCUT_TOKEN || '').trim();
  const envCron = String(process.env.CRON_SECRET || '').trim();
  let stored = readRuntimeJson('tokens.json', null);
  if (!stored || typeof stored !== 'object' || !stored.shortcutToken || !stored.cronToken) {
    stored = {
      shortcutToken: crypto.randomBytes(24).toString('hex'),
      cronToken: crypto.randomBytes(24).toString('hex'),
      updatedAt: new Date().toISOString(),
    };
    try {
      writeRuntimeJson('tokens.json', stored);
    } catch {
      // Non-fatal if filesystem is read-only
    }
  }
  return {
    shortcutToken: envShortcut || stored.shortcutToken,
    cronToken: envCron || stored.cronToken,
    envLockedShortcut: Boolean(envShortcut),
    envLockedCron: Boolean(envCron),
  };
}

function safeTokenEqual(provided, expected) {
  const a = String(provided || '').trim();
  const b = String(expected || '').trim();
  if (!a || !b || a.length < 16 || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return false;
  }
}

function extractRequestToken(req) {
  const hdr = req.headers['x-onecorp-token'] || req.headers['x-cron-secret'] || '';
  if (typeof hdr === 'string' && hdr.trim()) return hdr.trim();
  const authHdr = String(req.headers.authorization || '');
  if (authHdr.startsWith('Token ')) return authHdr.slice(6).trim();
  if (typeof req.query.token === 'string' && req.query.token.trim()) return req.query.token.trim();
  return '';
}

function requireShortcutToken(req, res, next) {
  const provided = extractRequestToken(req);
  const { shortcutToken } = getOrCreateTokens();
  if (!safeTokenEqual(provided, shortcutToken)) {
    return res.status(401).json({ error: '捷徑 Token 無效或未提供（請喺 OneCorp → Marcus 記帳 複製最新 Token）。' });
  }
  return next();
}

function requireCronToken(req, res, next) {
  const provided = extractRequestToken(req);
  const { cronToken, shortcutToken } = getOrCreateTokens();
  if (!safeTokenEqual(provided, cronToken) && !safeTokenEqual(provided, shortcutToken)) {
    return res.status(401).json({ error: 'Cron Token 無效或未提供。' });
  }
  return next();
}

/* ---- Web Push VAPID Management ---- */
function getVapidKeys() {
  const envPub = String(process.env.VAPID_PUBLIC_KEY || '').trim();
  const envPriv = String(process.env.VAPID_PRIVATE_KEY || '').trim();
  if (envPub && envPriv) {
    return { publicKey: envPub, privateKey: envPriv, envLocked: true };
  }
  let stored = readRuntimeJson('vapid.json', null);
  if (!stored || !stored.publicKey || !stored.privateKey) {
    const generated = webpush.generateVAPIDKeys();
    stored = {
      publicKey: generated.publicKey,
      privateKey: generated.privateKey,
      createdAt: new Date().toISOString(),
    };
    try {
      writeRuntimeJson('vapid.json', stored);
    } catch {
      // Continue in memory if read-only
    }
  }
  return { publicKey: stored.publicKey, privateKey: stored.privateKey, envLocked: false };
}

function configureWebPush() {
  const { publicKey, privateKey } = getVapidKeys();
  const subject = String(process.env.VAPID_SUBJECT || 'mailto:alexlamchei@gmail.com').trim();
  webpush.setVapidDetails(subject, publicKey, privateKey);
  return publicKey;
}

async function dispatchWebPush(payloadObj) {
  configureWebPush();
  const data = readRuntimeJson('push.json', { subscriptions: [] });
  const subs = Array.isArray(data.subscriptions) ? data.subscriptions : [];
  if (!subs.length) return { sent: 0, total: 0, lastError: '' };

  const body = JSON.stringify(payloadObj);
  const kept = [];
  let sent = 0;
  let lastError = '';

  for (const sub of subs) {
    if (!sub || typeof sub.endpoint !== 'string' || !sub.endpoint.startsWith('https://')) continue;
    try {
      await webpush.sendNotification(sub, body, { TTL: 3600, urgency: 'high' });
      sent++;
      kept.push(sub);
    } catch (err) {
      const code = Number(err?.statusCode || 0);
      const detail = String(err?.body || err?.message || '').replace(/\s+/g, ' ').trim().slice(0, 140);
      lastError = code ? `HTTP ${code}${detail ? `: ${detail}` : ''}` : (detail || '推送失敗');
      console.error('WebPush send error:', lastError);
      if (code !== 404 && code !== 410) {
        kept.push(sub);
      }
    }
  }

  if (kept.length !== subs.length) {
    writeRuntimeJson('push.json', { subscriptions: kept });
  }
  return { sent, total: kept.length, lastError };
}

async function flushDueScheduledPushes() {
  const store = readRuntimeJson('scheduled_pushes.json', { items: [] });
  const items = Array.isArray(store.items) ? store.items : [];
  if (!items.length) return 0;
  const now = Date.now();
  const remaining = [];
  let sentCount = 0;
  for (const item of items) {
    if (!item || !item.id || !item.dueAt) continue;
    if (now >= Number(item.dueAt)) {
      const r = await dispatchWebPush({
        title: String(item.title || 'OneCorp 提醒').slice(0, 80),
        body: String(item.body || '同事提醒時間到！').slice(0, 220),
        url: String(item.url || '/'),
      }).catch(() => ({ sent: 0 }));
      if (r.sent > 0) sentCount += r.sent;
    } else {
      remaining.push(item);
    }
  }
  if (remaining.length !== items.length) {
    writeRuntimeJson('scheduled_pushes.json', { items: remaining.slice(-40) });
  }
  return sentCount;
}

function scheduleOneShotPush({ title, body, url = '/', delayMinutes = 1 }) {
  const mins = Math.max(1, Math.min(720, Math.round(Number(delayMinutes) || 1)));
  const dueAt = Date.now() + mins * 60 * 1000;
  const id = 'sp-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
  const entry = {
    id,
    title: String(title || 'OneCorp 提醒').slice(0, 80),
    body: String(body || '同事提醒時間到！').slice(0, 220),
    url: String(url || '/'),
    dueAt,
    createdAt: Date.now(),
  };
  const store = readRuntimeJson('scheduled_pushes.json', { items: [] });
  const items = Array.isArray(store.items) ? store.items.filter((x) => x && Number(x.dueAt) > Date.now() - 60000) : [];
  items.push(entry);
  writeRuntimeJson('scheduled_pushes.json', { items: items.slice(-40) });
  if (mins <= 60) {
    setTimeout(() => {
      flushDueScheduledPushes().catch(() => {});
    }, mins * 60 * 1000 + 250).unref?.();
  }
  const hkDueStr = new Date(dueAt).toLocaleTimeString('zh-HK', {
    timeZone: 'Asia/Hong_Kong',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return { id, dueAt, mins, hkDueStr };
}

/* ---- Firebase Auth Middleware ---- */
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

/* ---- HK Payment Parser (Server-side for Shortcuts Background Intake) ---- */
function normalizePaymentText(rawText) {
  let s = String(rawText || '');
  if (/<[a-z][\s\S]*>/i.test(s)) {
    s = s
      .replace(/<head[\s\S]*?<\/head>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(?:br|\/p|\/div|\/tr|\/li|\/h[1-6])\b[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'");
  }
  return s
    .replace(/\r\n?/g, '\n')
    .replace(/[\u2028\u2029]/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function cleanHkMerchant(raw, fallback) {
  let s = String(raw || '')
    .replace(/\r\n?|\n|[\u2028\u2029]/g, ' ')
    .replace(/\s*(?:詳情請登入|按此前往|請登入|如有任何查詢|如需查詢|For details|Please log ?in|Please visit).*$/i, '')
    .replace(/\s*[—–]\s*$/, '')
    .replace(/[。.,;:\s]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return fallback || '未識別商戶';
  return s.slice(0, 60);
}

function extractHkAmount(t, opts) {
  const allowLooseDollar = Boolean(opts && opts.allowLooseDollar);
  // 1) Explicit labeled transaction amount (highest priority)
  const labeled = t.match(/(?:轉賬金額|轉帳金額|交易金額|付款金額|扣款金額|扣賬金額|入帳金額|收款金額|消費金額|實付金額|總金額|金額|Amount|Total\s*Amount|Total|Transferred|Debited|Paid(?:\s+amount)?)(?:[：:\s]|為){0,6}(?:HKD|HK\$|港幣|\$)\s*([\d,]+\.?\d*)/i);
  if (labeled) {
    const val = Number(labeled[1].replace(/,/g, ''));
    if (Number.isFinite(val) && val > 0) return { amount: Math.round(val * 100) / 100, explicit: true };
  }
  // 2) Transaction verb right before currency amount (e.g. "轉賬 HKD60.00 至..." or "過數 - 港幣 76.00")
  const verbAmt = t.match(/(?:已轉賬|轉賬|轉帳|已過數|過數|已付款|付款|支付|扣除|扣賬|簽帳|消費|存入|收到)[\s\-—–:：]{0,4}(?:HKD|HK\$|港幣|\$)\s*([\d,]+\.?\d*)/i)
    || t.match(/(?:HKD|HK\$|港幣|\$)\s*([\d,]+\.?\d*)\s*(?:至|予|給)/i);
  if (verbAmt) {
    const val = Number(verbAmt[1].replace(/,/g, ''));
    if (Number.isFinite(val) && val > 0) return { amount: Math.round(val * 100) / 100, explicit: true };
  }
  // 3) First currency match on a non-promo line (skipping rewards/cashback/referral banners)
  const promoLineRe = /優惠|推薦|回贈|禮券|賺取|現金券|最高|高達|可獲|送您|迎新|獎賞|promo|reward|cashback|rebate|referral|up\s*to/i;
  const currencyRe = allowLooseDollar
    ? /(?:HKD|HK\$|港幣|\$)\s*([\d,]+\.?\d*)/i
    : /(?:HKD|HK\$|港幣)\s*([\d,]+\.?\d*)/i;
  const lines = t.split('\n');
  for (const line of lines) {
    if (!line.trim() || promoLineRe.test(line)) continue;
    const m = line.match(currencyRe) || (!allowLooseDollar && line.match(/\$\s*([\d,]+\.\d{2})/));
    if (m) {
      const val = Number(m[1].replace(/,/g, ''));
      if (Number.isFinite(val) && val > 0) return { amount: Math.round(val * 100) / 100, explicit: false };
    }
  }
  // 4) Final fallback across entire text
  const fallback = t.match(currencyRe) || (!allowLooseDollar && t.match(/\$\s*([\d,]+\.\d{2})/));
  if (fallback) {
    const val = Number(fallback[1].replace(/,/g, ''));
    if (Number.isFinite(val) && val > 0) return { amount: Math.round(val * 100) / 100, explicit: false };
  }
  return null;
}

function parseHkPaymentText(rawText, explicitSource) {
  const t = normalizePaymentText(rawText);
  if (!t) return null;
  const srcHint = String(explicitSource || '').trim().slice(0, 40);

  if (/退款|退回|refund/i.test(t)) {
    const amt = extractHkAmount(t, { allowLooseDollar: true });
    if (amt) {
      return {
        amount: amt.amount,
        amountExplicit: amt.explicit,
        merchant: '退款（唔當開支）',
        source: srcHint || '退款通知',
        kind: 'refund',
        raw: t.slice(0, 600),
        refund: true,
      };
    }
  }

  if (/八達通|Octopus/i.test(t) && /沒有收費|no\s*charge/i.test(t)) {
    return { amount: 0, merchant: '八達通（沒有收費）', source: '八達通', raw: t.slice(0, 600), ignore: true, ignoreReason: '沒有收費，已略過。' };
  }

  // Internal wallet top-ups (左手交右手 — ignore ONLY when not also a real PayMe spending/transfer email)
  const isPayMeSpend = /你已向.{1,45}過數|你已(?:透過\s*PayMe\s*)?付款給|you(?:'ve| have)?\s+paid/i.test(t);
  if (/PayMe/i.test(t) && !isPayMeSpend && /增值|top[\s-]*up|已從.*戶口轉入|從.*銀行轉入|自動增值/i.test(t)) {
    return { amount: 0, merchant: 'PayMe 增值（內部轉帳）', source: 'PayMe 增值', raw: t.slice(0, 600), ignore: true, ignoreReason: 'PayMe 增值屬內部轉帳，唔當開支。' };
  }
  if (/AlipayHK|支付寶香港/i.test(t) && !/向.{1,40}(?:支付|付款)|通過.{1,40}授權/.test(t) && /增值|top[\s-]*up|充值/i.test(t)) {
    return { amount: 0, merchant: 'AlipayHK 增值（內部轉帳）', source: 'AlipayHK 增值', raw: t.slice(0, 600), ignore: true, ignoreReason: 'AlipayHK 增值屬內部轉帳，唔當開支。' };
  }
  if (/八達通|Octopus/i.test(t) && /自動增值|auto[\s-]*add|top[\s-]*up|增值/i.test(t)) {
    return { amount: 0, merchant: '八達通增值（內部轉帳）', source: '八達通增值', raw: t.slice(0, 600), ignore: true, ignoreReason: '八達通增值屬內部轉帳，待拍卡消費時再計。' };
  }

  // Incoming money / reimbursements / salary -> record as kind: 'income'
  const isIncoming = /你已收到|收到.*(?:款項|轉賬|轉帳|轉數快|過數)|已存入|已收款|已向你過數|向你過數|已過數給你|paid you|sent you|credited to your|incoming\s*fps|轉數快收款|出糧|薪金|月薪|salary|payroll/i.test(t)
    && !/你已付款|你已向.{1,40}過數|付款給|已支付|已轉賬|已轉帳|直接付款授權|you paid|you have paid|debited/i.test(t);
  if (isIncoming) {
    const amt = extractHkAmount(t, { allowLooseDollar: true });
    if (amt) {
      const isSalary = /出糧|薪金|月薪|salary|payroll/i.test(t);
      const isPayMe = /PayMe|過數/i.test(t);
      const isFps = /轉數快|\bFPS\b|Faster Payment/i.test(t);
      let sender = '';
      if (isSalary) {
        sender = '出糧／薪金';
      } else {
        sender =
          (t.match(/(?:^|\n|交易\s+)([^\n。\-:：]{1,40}?)\s*(?:已向你過數|向你過數|已過數給你)/)
            || t.match(/收到\s*([^\n,，。()]{1,40}?)\s*(?:過數|轉賬|轉帳|轉數快|付款)/)
            || t.match(/([A-Za-z0-9\u4e00-\u9fff &.'\-]{2,40}?)\s+(?:paid|sent)\s+you/i)
            || t.match(/(?:付款人|匯款人|from)[：:\s]+([^\n,，。()]{1,40})/i)
            || [])[1] || '';
        sender = sender.replace(/^(?:PayMe\s*by\s*HSBC|交易|通知)\s*/i, '').trim();
      }
      const label = cleanHkMerchant(sender, isPayMe ? 'PayMe 收款' : isFps ? '轉數快收款' : '銀行入帳');
      return {
        amount: amt.amount,
        amountExplicit: amt.explicit,
        merchant: isSalary ? label : `${label}${isPayMe && !/PayMe/i.test(label) ? '（PayMe 回水／收款）' : ''}`.slice(0, 60),
        source: srcHint || (isSalary ? '出糧入帳' : isPayMe ? 'PayMe 收款' : isFps ? '轉數快收款' : '銀行入帳'),
        kind: 'income',
        raw: t.slice(0, 600),
      };
    }
    return { amount: 0, merchant: '收款通知', source: srcHint || '收款通知', raw: t.slice(0, 600), ignore: true, ignoreReason: '認唔到收款金額，已略過。' };
  }

  // Octopus spending
  if (/八達通|Octopus/i.test(t)) {
    const amt = extractHkAmount(t, { allowLooseDollar: true });
    if (amt) {
      const merch =
        (t.match(/(?:於|在|商戶[：:\s]*|at\s+)([^\n,，。()]{2,40})/i) || [])[1] ||
        '八達通消費';
      return {
        amount: amt.amount,
        amountExplicit: amt.explicit,
        merchant: cleanHkMerchant(merch, '八達通消費'),
        source: srcHint || '八達通',
        kind: 'expense',
        raw: t.slice(0, 600),
      };
    }
  }

  // AlipayHK (SMS & Gmail, Chinese & English)
  if (/AlipayHK|支付寶香港/i.test(t)) {
    const amt = extractHkAmount(t, { allowLooseDollar: true });
    if (amt) {
      const merch =
        (t.match(/通過\s*([^\n,，。()]{2,40}?)\s*授權/)
          || t.match(/向\s*([^\n,，。()]{2,40}?)\s*(?:支付|付款)/)
          || t.match(/(?:於|在)\s*([^\n,，。()]{2,40}?)\s*(?:消費|付款|支付)/)
          || t.match(/商戶[名稱]*[：:\s]+([^\n,，。()]{2,40})/)
          || t.match(/(?:at|to)\s+([A-Za-z0-9\u4e00-\u9fff &.'\-*/]{2,40})/i)
          || [])[1] || 'AlipayHK 消費';
      return {
        amount: amt.amount,
        amountExplicit: amt.explicit,
        merchant: cleanHkMerchant(merch, 'AlipayHK 消費'),
        source: srcHint || 'AlipayHK',
        kind: 'expense',
        raw: t.slice(0, 600),
      };
    }
  }

  // PayMe (SMS & Gmail, Merchant + P2P "你已向 XXX 過數", Chinese & English)
  if (/PayMe/i.test(t) || /你已付款給|你已向.{1,40}過數/.test(t)) {
    const amt = extractHkAmount(t, { allowLooseDollar: true });
    if (amt) {
      const merch =
        (t.match(/你已向\s*([^\n。\-]{1,45}?)\s*過數/)
          || t.match(/你已(?:透過\s*PayMe\s*)?付款給\s*([^\n。\-]{1,50}?)(?:\s+via\s+PayMe|\s*[-。]|\n|$)/i)
          || t.match(/(?:付款給|付款予)\s*([^\n,，。()\-]{1,45}?)(?:\s+via\s+PayMe|$|。|,|，|-)/i)
          || t.match(/paid\s+(?:HKD|HK\$|\$)?\s*[\d,.]+\s+to\s+([^\n.,;()]{1,45})/i)
          || t.match(/(?:you(?:'ve| have)?\s+)?paid\s+([^\n.,;()]{1,45}?)\s+(?:HKD|HK\$|\$)/i)
          || t.match(/(?:商戶|收款人)[：:\s]+([^\n,，。()]{1,40})/)
          || [])[1] || 'PayMe 消費';
      return {
        amount: amt.amount,
        amountExplicit: amt.explicit,
        merchant: cleanHkMerchant(String(merch).replace(/\s*via\s*PayMe$/i, ''), 'PayMe 消費'),
        source: srcHint || 'PayMe',
        kind: 'expense',
        raw: t.slice(0, 600),
      };
    }
  }

  // FPS / 轉數快 (SMS & Gmail, Chinese & English)
  if (/轉數快|\bFPS\b|Faster Payment/i.test(t)) {
    const amt = extractHkAmount(t, { allowLooseDollar: true });
    if (amt) {
      const merch =
        (t.match(/(?:受款人|收款人)[名稱戶口]*[：:\s]+([^\n。()]{1,45})/)
          || t.match(/(?:HKD|HK\$|港幣|\$)\s*[\d,.]+\s*至\s*([^\n。()]{1,45})/i)
          || t.match(/(?:轉賬|轉帳|付款)(?:予|給|至)\s*([^\n,，。()]{1,40})/)
          || t.match(/(?:to|payee|beneficiary)[:\s]+([A-Za-z0-9\u4e00-\u9fff &.,'*\-/]{2,45})/i)
          || [])[1] || '轉數快付款';
      return {
        amount: amt.amount,
        amountExplicit: amt.explicit,
        merchant: cleanHkMerchant(merch, '轉數快付款'),
        source: srcHint || '轉數快 (FPS)',
        kind: 'expense',
        raw: t.slice(0, 600),
      };
    }
  }

  // HK Banks (HSBC / Hang Seng / BOC / SCB / Mox / ZA / Citi / DBS / BEA / AE)
  const bankMatch = t.match(/(HSBC|滙豐|恒生|Hang Seng|中銀|BOCHK|渣打|SCB|Standard Chartered|Mox|ZA Bank|Citibank|花旗|DBS|星展|東亞|BEA|AE|Amex)/i);
  const amt = extractHkAmount(t, { allowLooseDollar: false });
  if (amt) {
    const isTransfer = /直接付款授權|轉賬|轉帳|transfer|direct debit/i.test(t);
    const merch =
      (t.match(/(?:受款人|收款人)[名稱戶口]*[：:\s]+([^\n。()]{1,45})/)
        || t.match(/(?:HKD|HK\$|港幣|\$)\s*[\d,.]+\s*至\s*([^\n。()]{1,45})/i)
        || t.match(/(?:商戶[名稱]*|payee|merchant)[：:\s]+([^\n。()]{1,45})/i)
        || t.match(/(?:at|to\s+)([A-Za-z0-9\u4e00-\u9fff &.'\-*/]{2,42})/i)
        || t.match(/(?:於|在)\s*(?!\d{4}[-/年])([A-Za-z0-9\u4e00-\u9fff &.'\-*/]{2,42})/i)
        || [])[1] ||
      (bankMatch ? `${bankMatch[1]} ${isTransfer ? '轉賬' : '簽帳'}` : isTransfer ? '銀行轉賬' : '未識別商戶');
    return {
      amount: amt.amount,
      amountExplicit: amt.explicit,
      merchant: cleanHkMerchant(merch, bankMatch ? `${bankMatch[1]} ${isTransfer ? '轉賬' : '簽帳'}` : '銀行轉賬'),
      source: srcHint || (bankMatch ? `${bankMatch[1]} ${isTransfer ? '轉賬通知' : '通知'}` : '捷徑背景通知'),
      kind: 'expense',
      raw: t.slice(0, 600),
    };
  }
  return null;
}

/* ---- Block Sensitive Files ---- */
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

// Larger JSON body limit for multimodal Gemini chat photos, shortcut intake (receipt OCR), Dr. Alan PDF/book summaries and agent snapshots
app.use('/api/gemini', express.json({ limit: '8mb' }));
app.use('/api/shortcut/intake', express.json({ limit: '4mb' }));
app.use('/api/alan/read-book', express.json({ limit: '16mb' }));
app.use('/api/push/sync-reminders', express.json({ limit: '512kb' }));
app.use('/api/agent', express.json({ limit: '512kb' }));
app.use('/api', express.json({ limit: '128kb' }));

/* ---- 1. Gemini Smart Natural-Language Colleague Orchestrator + Live Tools ---- */
const COLLEAGUE_PROFILES = {
  claire: { name: 'Claire', role: '幕僚長', duty: '每日簡報、餐廳搜尋、行程日程安排、一般行政總結' },
  marcus: { name: 'Marcus', role: '財務長', duty: '記帳、收支入帳、過數回水、出糧、開支預算與財務分析' },
  evelyn: { name: 'Evelyn', role: '投資長', duty: '股票報價與新聞、盯盤、解套追蹤、模擬投資策略' },
  nathan: { name: 'Nathan', role: '營運長', duty: '香港九巴／城巴實時班次、幾時有車、地鐵交通與出行路線' },
  ryan: { name: 'Coach Ryan', role: '健身教練', duty: '運動打卡、跑步健身計劃、步數、體重與睡眠健康管理' },
  lucas: { name: 'Lucas', role: '編劇導演', duty: '短劇劇本、分鏡設計、Google Flow 影片提示詞' },
  alan: { name: 'Dr. Alan', role: '私人導師', duty: '睇書列重點、PDF／電子書摘要、知識講解與學習輔導' },
  vance: { name: 'Master Vance', role: '風水師', duty: '八字命盤、每日運程、擇日、風水與流日參考' },
  victoria: { name: 'Victoria', role: 'Career Coach', duty: '事業發展、轉工策略、面試模擬、履歷優化與談薪' },
  harrison: { name: 'Dr. Harrison', role: '心理醫生', duty: '情緒傾訴、減壓疏導、睡眠焦慮與心理支援' },
  sophie: { name: 'Sophie', role: '秘書', duty: '總務接待、理解老闆口語指令並分派最合適同事即時跟進' },
};

const STOCK_NAME_MAP = {
  輝達: 'NVDA', 英偉達: 'NVDA', nvidia: 'NVDA', nvda: 'NVDA',
  蘋果: 'AAPL', apple: 'AAPL', aapl: 'AAPL',
  特斯拉: 'TSLA', tesla: 'TSLA', tsla: 'TSLA',
  微軟: 'MSFT', microsoft: 'MSFT', msft: 'MSFT',
  谷歌: 'GOOGL', google: 'GOOGL', alphabet: 'GOOGL', googl: 'GOOGL', goog: 'GOOG',
  亞馬遜: 'AMZN', amazon: 'AMZN', amzn: 'AMZN',
  meta: 'META', facebook: 'META', fb: 'META',
  台積電: 'TSM', tsmc: 'TSM', tsm: 'TSM',
  netflix: 'NFLX', nflx: 'NFLX',
  amd: 'AMD', intel: 'INTC', intc: 'INTC',
  palantir: 'PLTR', pltr: 'PLTR',
  coinbase: 'COIN', coin: 'COIN',
  標普: 'SPY', spy: 'SPY', voo: 'VOO',
  納指: 'QQQ', qqq: 'QQQ',
  比特幣: 'IBIT', btc: 'IBIT',
};

function hkDateShifted(baseIso, deltaDays) {
  const m = String(baseIso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const baseMs = m
    ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    : Date.now() + 8 * 3600 * 1000;
  return new Date(baseMs + deltaDays * 86400000).toISOString().slice(0, 10);
}

function normalizeStopQuery(raw) {
  return String(raw || '')
    .trim()
    .replace(/(?:巴士總站|巴士站|總站|車站|站)$/g, '')
    .replace(/[\s()（）【】「」'".,，。]/g, '')
    .toLowerCase();
}

function scoreStopNameMatch(stopNameTc, stopNameEn, keyword) {
  const cleanKey = normalizeStopQuery(keyword);
  if (!cleanKey) return 0;
  const tcClean = String(stopNameTc || '').replace(/[\s()（）【】「」'".,，。]/g, '').toLowerCase();
  const enClean = String(stopNameEn || '').toLowerCase();
  if (tcClean === cleanKey) return 120;
  if (tcClean.startsWith(cleanKey)) return 100;
  if (tcClean.includes(cleanKey)) return 85;
  if (enClean.includes(cleanKey)) return 80;
  // Character-overlap score for partial HK colloquial names (e.g., 兆麟 vs 兆麟苑)
  let hit = 0;
  for (const ch of cleanKey) {
    if (tcClean.includes(ch)) hit += 1;
  }
  const ratio = hit / cleanKey.length;
  if (cleanKey.length >= 2 && ratio >= 0.65) return Math.round(50 + ratio * 25);
  return 0;
}

// Direction scoring lives in lib/bus-direction.js (unit-tested).
// Origin landmarks (喺中環交易廣場) must never score as destinations —
// that bug sent Lam to Jardine House for a Tuen Mun-bound 961.
function extractBusRouteFromText(text) {
  return extractBusRouteRaw(text, sanitizeBusRoute);
}

const hkGeocodeCache = new Map();
async function geocodeHkLocation(query) {
  const q = String(query || '').trim().slice(0, 60);
  if (q.length < 2) return null;
  const key = q.toLowerCase();
  const cached = hkGeocodeCache.get(key);
  if (cached && Date.now() - cached.ts < 24 * 3600 * 1000) return cached.val;

  const mapsKey = getMapsApiKey();
  if (mapsKey) {
    try {
      const r = await fetch('https://places.googleapis.com/v1/places:searchText', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': mapsKey,
          'X-Goog-FieldMask': 'places.displayName,places.location',
        },
        body: JSON.stringify({
          textQuery: /香港|Hong Kong/i.test(q) ? q : `${q} 香港`,
          languageCode: 'zh-HK',
          regionCode: 'HK',
          maxResultCount: 1,
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (r.ok) {
        const j = await r.json().catch(() => null);
        const loc = j?.places?.[0]?.location;
        if (loc && Number.isFinite(Number(loc.latitude)) && Number.isFinite(Number(loc.longitude))) {
          const val = {
            lat: Number(loc.latitude),
            lng: Number(loc.longitude),
            label: String(j.places[0]?.displayName?.text || q),
          };
          hkGeocodeCache.set(key, { ts: Date.now(), val });
          return val;
        }
      }
    } catch {
      // Fall through to free Nominatim
    }
  }

  try {
    const url =
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=hk&accept-language=zh-HK&q=` +
      encodeURIComponent(q);
    const r = await fetch(url, {
      headers: { 'User-Agent': 'OneCorpHKBot/2.0 (personal-assistant)' },
      signal: AbortSignal.timeout(5000),
    });
    if (r.ok) {
      const arr = await r.json().catch(() => null);
      const first = Array.isArray(arr) ? arr[0] : null;
      const lat = Number(first?.lat);
      const lng = Number(first?.lon);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        const val = { lat, lng, label: q };
        hkGeocodeCache.set(key, { ts: Date.now(), val });
        return val;
      }
    }
  } catch {
    // Non-fatal
  }

  hkGeocodeCache.set(key, { ts: Date.now(), val: null });
  return null;
}

async function liveLookupBusEta({
  route,
  stopKeyword,
  directionHint,
  windowMinutes = 30,
  fullPrompt = '',
  userLat = null,
  userLng = null,
}) {
  const cleanRoute = sanitizeBusRoute(route);
  if (!cleanRoute) return null;
  const winMins = Math.max(10, Math.min(90, Number(windowMinutes) || 30));

  const candidates = [];
  const searchTasks = [];

  for (const dir of ['outbound', 'inbound']) {
    searchTasks.push(
      fetchJsonSafe(`${KMB_BASE}/route/${encodeURIComponent(cleanRoute)}/${dir}/1`, 7000)
        .then((j) => {
          const d = j?.data;
          if (d && d.route && (d.dest_tc || d.dest_en)) {
            candidates.push({
              company: 'KMB',
              companyLabel: '九巴／龍運',
              route: String(d.route),
              direction: dir,
              serviceType: String(d.service_type || '1'),
              origName: String(d.orig_tc || d.orig_en || ''),
              destName: String(d.dest_tc || d.dest_en || ''),
            });
          }
        })
        .catch(() => {})
    );
  }

  searchTasks.push(
    fetchJsonSafe(`${CTB_BASE}/route/CTB/${encodeURIComponent(cleanRoute)}`, 7000)
      .then(async (j) => {
        const d = j?.data;
        if (!d || !d.route) return;
        const [outStops, inStops] = await Promise.all([
          fetchJsonSafe(`${CTB_BASE}/route-stop/CTB/${encodeURIComponent(cleanRoute)}/outbound`, 6500).catch(() => null),
          fetchJsonSafe(`${CTB_BASE}/route-stop/CTB/${encodeURIComponent(cleanRoute)}/inbound`, 6500).catch(() => null),
        ]);
        if (Array.isArray(outStops?.data) && outStops.data.length > 0) {
          candidates.push({
            company: 'CTB',
            companyLabel: '城巴',
            route: String(d.route),
            direction: 'outbound',
            serviceType: '1',
            origName: String(d.orig_tc || d.orig_en || ''),
            destName: String(d.dest_tc || d.dest_en || ''),
            prefetchedStops: outStops.data,
          });
        }
        if (Array.isArray(inStops?.data) && inStops.data.length > 0) {
          candidates.push({
            company: 'CTB',
            companyLabel: '城巴',
            route: String(d.route),
            direction: 'inbound',
            serviceType: '1',
            origName: String(d.dest_tc || d.dest_en || ''),
            destName: String(d.orig_tc || d.orig_en || ''),
            prefetchedStops: inStops.data,
          });
        }
      })
      .catch(() => {})
  );

  await Promise.all(searchTasks);
  if (candidates.length === 0) {
    return {
      ok: false,
      route: cleanRoute,
      stopKeyword: stopKeyword || '',
      summary: `官方九巴及城巴實時 API 搵唔到路線 ${cleanRoute}（可能係小巴／港鐵巴士／路線號碼有誤）。`,
    };
  }

  candidates.forEach((c) => {
    c.dirScore = scoreBusDirection(c.origName, c.destName, directionHint, fullPrompt);
  });
  candidates.sort((a, b) => b.dirScore - a.dirScore);

  const hasKmb = candidates.some((c) => c.company === 'KMB');
  const kmbMap = hasKmb ? await getKmbStopMap().catch(() => new Map()) : new Map();

  // Direction-aware: when the destination is clear, only that direction's
  // stop list may be searched. A nearest stop from the opposite direction
  // (e.g. Jardine House for a Tuen Mun-bound 961) must never be offered.
  const directionPick = pickDirectionCandidates(candidates);
  const toCheck = (directionPick.ambiguous ? candidates : directionPick.picked).slice(0, 4);
  const stopMatches = [];

  for (const cand of toCheck) {
    let rawStops = [];
    if (cand.company === 'KMB') {
      const rs = await fetchJsonSafe(
        `${KMB_BASE}/route-stop/${encodeURIComponent(cand.route)}/${cand.direction}/${encodeURIComponent(cand.serviceType)}`,
        7000
      ).catch(() => null);
      rawStops = Array.isArray(rs?.data) ? rs.data : [];
    } else if (cand.company === 'CTB') {
      rawStops = Array.isArray(cand.prefetchedStops) ? cand.prefetchedStops : [];
    }
    if (!rawStops.length) continue;

    let resolvedStops = [];
    if (cand.company === 'KMB') {
      resolvedStops = rawStops.map((s) => {
        const info = kmbMap.get(String(s.stop)) || { nameTc: String(s.stop), nameEn: '', lat: null, lng: null };
        return {
          seq: Number(s.seq) || 0,
          stopId: String(s.stop),
          nameTc: info.nameTc,
          nameEn: info.nameEn,
          lat: info.lat ?? null,
          lng: info.lng ?? null,
        };
      });
    } else {
      const batch = rawStops.slice(0, 45);
      resolvedStops = await Promise.all(
        batch.map(async (s) => {
          const info = await getCtbStopName(String(s.stop)).catch(() => ({ nameTc: String(s.stop), nameEn: '', lat: null, lng: null }));
          return {
            seq: Number(s.seq) || 0,
            stopId: String(s.stop),
            nameTc: info.nameTc,
            nameEn: info.nameEn,
            lat: info.lat ?? null,
            lng: info.lng ?? null,
          };
        })
      );
    }

    cand.resolvedStops = resolvedStops;
    if (stopKeyword) {
      let bestStop = null;
      let bestScore = 0;
      for (const st of resolvedStops) {
        const sc = scoreStopNameMatch(st.nameTc, st.nameEn, stopKeyword);
        if (sc > bestScore) {
          bestScore = sc;
          bestStop = st;
        }
      }
      if (bestStop && bestScore >= 50) {
        stopMatches.push({
          cand,
          stop: bestStop,
          stopScore: bestScore,
          totalScore: bestScore + cand.dirScore,
          geoNote: '',
          walkMinutes: 5,
        });
      }
    }
  }

  // Geographic nearest-stop fallback: if literal stop name didn't match (e.g. "中環環貿中心", "中環大館")
  // or user asked by GPS ("根據定位查咩站最近"), geocode landmark or use phone GPS and match nearest REAL stop!
  if (stopMatches.length === 0) {
    let refGeo = null;
    let refLabel = '';
    // GPS first (browser geolocation from the standalone web app; never
    // read from Google Maps). Coordinates are used in-memory only for this
    // nearest-stop lookup: not stored, logged, or sent to third parties.
    const gpsLat = Number(userLat);
    const gpsLng = Number(userLng);
    if (Number.isFinite(gpsLat) && Number.isFinite(gpsLng) && gpsLat >= 22.1 && gpsLat <= 22.6 && gpsLng >= 113.8 && gpsLng <= 114.5) {
      refGeo = { lat: gpsLat, lng: gpsLng };
      refLabel = '你目前 GPS 定位';
    }
    // No GPS / permission denied: fall back to the landmark the boss named.
    if (!refGeo && stopKeyword) {
      const g = await geocodeHkLocation(stopKeyword);
      if (g) {
        refGeo = g;
        refLabel = g.label || stopKeyword;
      }
    }
    if (refGeo) {
      const nearest = nearestStopInDirection(toCheck, refGeo.lat, refGeo.lng, 2500);
      if (nearest) {
        stopMatches.push({
          cand: nearest.cand,
          stop: nearest.stop,
          stopScore: 80,
          totalScore: 80 + nearest.cand.dirScore,
          geoNote:
            `由「${refLabel}」向${nearest.bearing}行約 ${nearest.walkMinutes} 分鐘` +
            `（直線距離約 ${Math.round(nearest.distM)} 米）` +
            (nearest.ambiguous ? '；注意：目的地方向未能核實，請向老闆確認往邊度先好上車' : ''),
          walkMinutes: nearest.walkMinutes,
        });
      }
    }
  }

  // If stopKeyword or geo matched a real stop, pick highest totalScore and fetch live ETA!
  if (stopMatches.length > 0) {
    stopMatches.sort((a, b) => b.totalScore - a.totalScore);
    const winner = stopMatches[0];
    const eta = await fetchLiveBusEta({
      company: winner.cand.company,
      route: winner.cand.route,
      direction: winner.cand.direction,
      stopId: winner.stop.stopId,
      serviceType: winner.cand.serviceType,
      stopSeq: winner.stop.seq,
    }).catch(() => null);

    if (eta) {
      // If Lam stated a future departure time (e.g. 15:30), buses before
      // then (+ walk) are not catchable options and must not be sold as such.
      const departureMinutes = parseClockMinutes(fullPrompt);
      const nowHkMinutes = parseClockMinutes(eta.checkedAt);
      const futureDeparture =
        departureMinutes !== null &&
        nowHkMinutes !== null &&
        departureMinutes > nowHkMinutes &&
        departureMinutes - nowHkMinutes <= 180
          ? departureMinutes
          : null;
      const split = splitArrivalsByDeparture(eta.arrivals, futureDeparture, winner.walkMinutes || 0);
      const inWin = split.catchable.filter((a) => a.mins <= winMins + (futureDeparture ? futureDeparture - nowHkMinutes : 0));
      const fmtOne = (a) =>
        `${a.mins <= 0 ? '即將到站' : `${a.mins} 分鐘後`}（預計 ${a.hkTime}${a.remark ? `，${a.remark}` : ''}）`;
      const lines = [
        `【官方實時巴士到站數據（查詢時間 ${eta.checkedAt} 香港時間）】`,
        `路線：${winner.cand.companyLabel} ${winner.cand.route}`,
        `方向：${winner.cand.origName} → ${winner.cand.destName}`,
        `最近官方上車站：${winner.stop.nameTc}（第 ${winner.stop.seq} 站${winner.geoNote ? `；${winner.geoNote}` : ''}）`,
      ];
      if (futureDeparture !== null) {
        lines.push(
          `老闆講明 ${formatClock(futureDeparture)} 先出發：請提早出門，預 ${formatClock(futureDeparture - (winner.walkMinutes || 0))} 前離開、步行約 ${winner.walkMinutes || 0} 分鐘到站等車。` +
            (split.tooEarly.length
              ? ` ${split.tooEarly.map((a) => a.hkTime).join('、')} 嘅班次喺出發前已開出，唔好推介俾老闆搭。`
              : '')
        );
      }
      if (inWin.length > 0) {
        lines.push(futureDeparture !== null ? `出發時間之後嘅班次（共 ${inWin.length} 班）：` : `未來 ${winMins} 分鐘內班次（共 ${inWin.length} 班）：`);
        inWin.forEach((a, idx) => lines.push(`  第 ${idx + 1} 班：${fmtOne(a)}`));
      } else if (futureDeparture !== null) {
        lines.push(`官方實時 API 而家未顯示 ${formatClock(futureDeparture)} 之後嘅班次，未能核實嗰陣嘅確實開車時間；唔好作時間，到時再即時查。`);
      } else {
        lines.push(`未來 ${winMins} 分鐘內暫未有到站班次。`);
        if (eta.arrivals.length > 0) {
          lines.push(`之後最近班次：${eta.arrivals.slice(0, 2).map(fmtOne).join('；')}`);
        } else if (eta.remark) {
          lines.push(`官方備註：${eta.remark}`);
        } else {
          lines.push('官方 API 暫無實時班次（可能已過尾班車或暫停服務）。');
        }
      }
      const resolvedAlert = {
        company: winner.cand.company,
        companyLabel: winner.cand.companyLabel,
        route: winner.cand.route,
        direction: winner.cand.direction,
        serviceType: winner.cand.serviceType || '1',
        origName: winner.cand.origName || '',
        destName: winner.cand.destName || '',
        stopId: winner.stop.stopId,
        stopSeq: winner.stop.seq,
        stopName: winner.stop.nameTc,
        walkMinutes: winner.walkMinutes || 5,
      };
      const pushPreview = buildBusPushMessage(resolvedAlert, eta);
      return {
        ok: true,
        route: winner.cand.route,
        stopKeyword: winner.stop.nameTc,
        resolved: resolvedAlert,
        eta,
        pushPreview,
        summary: lines.join('\n'),
      };
    }
  }

  // Fallback: no stopKeyword or stop not found -> list real official stops so AI never hallucinates fake stops.
  // If direction intent was unclear, say so plainly instead of guessing a direction.
  const top = toCheck[0] || candidates[0];
  const realStops = (top.resolvedStops || []).slice(0, 25).map((s) => `${s.seq}.${s.nameTc}`).join('、');
  const dirList = candidates.slice(0, 2).map((c) => `${c.companyLabel} ${c.route}（${c.origName} → ${c.destName}）`).join('；');
  return {
    ok: true,
    route: top.route,
    stopKeyword: stopKeyword || '',
    summary:
      `【官方巴士路線資料】搵到路線：${dirList}。` +
      (directionPick.ambiguous
        ? '目的地方向未能核實，唔好估方向或亂指車站，請先向老闆確認往邊度。'
        : stopKeyword
          ? `喺「${top.origName} → ${top.destName}」沿線未精準對到「${stopKeyword}」，未能核實最近上車站，唔好亂指。`
          : '未能取得你嘅定位（可能未允許定位權限，或唔係喺獨立 web app 開），請講你附近地標／建築物名，我再幫你搵最近啱方向嘅站；唔好估你喺邊。') +
      (realStops ? `\n官方真實沿線車站（嚴禁虛構表外站名）：${realStops}。` : ''),
  };
}

async function liveLookupStocks(rawSymbols) {
  const fhKey = String(process.env.FINNHUB_API_KEY || '').trim();
  if (!fhKey) return null;
  const cleaned = [];
  for (const item of Array.isArray(rawSymbols) ? rawSymbols : []) {
    const s = String(item || '').trim();
    if (!s) continue;
    const mapped = STOCK_NAME_MAP[s.toLowerCase()] || STOCK_NAME_MAP[s] || s.toUpperCase().replace(/[^A-Z0-9.]/g, '');
    if (mapped && !cleaned.includes(mapped) && cleaned.length < 3) cleaned.push(mapped);
  }
  if (!cleaned.length) return null;

  const blocks = await Promise.all(
    cleaned.map(async (sym) => {
      const [q, news] = await Promise.all([
        fetchFinnhubQuoteRaw(sym, fhKey).catch(() => null),
        fetchFinnhubCompanyNews(sym, fhKey, 4).catch(() => []),
      ]);
      if (!q && !news.length) return `${sym}：暫未能從 Finnhub 取得實時報價。`;
      const parts = [];
      if (q) {
        const sign = q.changePct >= 0 ? '+' : '';
        parts.push(`${sym} 現價 US$${q.price}（${sign}${q.changePct}%｜日內高 US$${q.high}／低 US$${q.low}｜昨收 US$${q.prevClose}）`);
      }
      if (news.length) {
        parts.push('最新新聞：' + news.slice(0, 3).map((n) => `「${n.headline}」（${n.source}）`).join('；'));
      }
      return parts.join('\n');
    })
  );
  return `【Finnhub 實時美股報價與最新新聞】\n${blocks.join('\n\n')}`;
}

async function liveLookupPlaces(placeQuery) {
  const apiKey = getMapsApiKey();
  const q = String(placeQuery || '').trim();
  if (!apiKey || !q) return null;
  try {
    const r = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask':
          'places.displayName,places.formattedAddress,places.rating,places.userRatingCount,places.currentOpeningHours.openNow,places.googleMapsUri',
      },
      body: JSON.stringify({
        textQuery: q.includes('香港') || q.includes('Hong Kong') ? q : `${q} 香港`,
        languageCode: 'zh-HK',
        regionCode: 'HK',
        maxResultCount: 5,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return null;
    const data = await r.json().catch(() => null);
    const list = Array.isArray(data?.places) ? data.places : [];
    if (!list.length) return null;
    const lines = list.slice(0, 5).map((p, idx) => {
      const name = p?.displayName?.text || '未知地點';
      const rating = p?.rating ? `${p.rating}★（${p.userRatingCount || 0} 評價）` : '未有評分';
      const open = p?.currentOpeningHours?.openNow === true ? '營業中' : p?.currentOpeningHours?.openNow === false ? '休息中' : '';
      const addr = p?.formattedAddress || '';
      return `${idx + 1}. ${name}｜${rating}${open ? `｜${open}` : ''}｜${addr}`;
    });
    return `【Google Maps 實時地點搜尋結果（「${q}」）】\n${lines.join('\n')}`;
  } catch {
    return null;
  }
}

app.post('/api/gemini', requireFirebaseAuth, async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
  const reqRole = typeof body.role === 'string' && body.role.trim()
    ? body.role.trim().slice(0, 80)
    : '同事';
  const reqColleague = typeof body.colleague === 'string'
    ? body.colleague.trim().toLowerCase().slice(0, 40)
    : '';
  const memory = sanitizeMemory(body.memory);
  const rawAgentMem = Array.isArray(body.agentMemories) ? body.agentMemories : [];
  const agentMemories = rawAgentMem
    .filter((m) => m && typeof m.text === 'string' && m.text.trim())
    .slice(0, 40)
    .map((m) => {
      const cat = String(m.category || '習慣').trim().slice(0, 12);
      const txt = m.text.trim().slice(0, 140);
      return `[${cat}] ${txt}`;
    });
  const contextText =
    typeof body.context === 'string' && body.context.trim()
      ? body.context.trim().slice(0, 2400)
      : '';

  // Optional multimodal photo/screenshot attachment (base64 JPEG/PNG/WebP)
  let attachedImage = null;
  if (body.image && typeof body.image === 'object') {
    const rawMime = String(body.image.mimeType || body.image.mime_type || 'image/jpeg').trim().toLowerCase();
    const rawData = String(body.image.data || '').replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '').trim();
    const allowedMimes = new Set(['image/jpeg', 'image/png', 'image/webp']);
    if (allowedMimes.has(rawMime) && rawData && rawData.length <= 6_500_000) {
      attachedImage = { mimeType: rawMime, data: rawData };
    }
  }
  const effectivePrompt = prompt || (attachedImage ? '請幫我睇清楚呢張相／截圖，辨識重點同按需要幫我處理。' : '');

  if (!effectivePrompt) {
    return res.status(400).json({ error: '請輸入吩咐內容或附上相片。' });
  }
  if (effectivePrompt.length > 4000) {
    return res.status(400).json({ error: '吩咐內容過長（上限 4000 字）。' });
  }

  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      error: '後端未設定 GEMINI_API_KEY，請喺 Google AI Studio 的 Settings > Secrets 檢查或附上 API key。',
    });
  }

  const viaSophie = Boolean(body.viaSophie);
  const hkNow = new Date(Date.now() + 8 * 3600 * 1000);
  const todayIso = typeof body.todayIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.todayIso.trim())
    ? body.todayIso.trim()
    : hkNow.toISOString().slice(0, 10);
  const yesterdayIso = hkDateShifted(todayIso, -1);
  const tomorrowIso = hkDateShifted(todayIso, 1);
  const hkTimeStr = new Date().toLocaleTimeString('zh-HK', {
    timeZone: 'Asia/Hong_Kong',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const hkHour = hkNow.getUTCHours();

  const allowedCats = new Set(['習慣', '通勤', '喜好', '日程', '財務', '健康', '重要事項']);
  const allowedColleagues = new Set(Object.keys(COLLEAGUE_PROFILES));

  const colleagueDirectory = Object.entries(COLLEAGUE_PROFILES)
    .map(([id, info]) => `- ${id}（${info.name}・${info.role}）：${info.duty}`)
    .join('\n');

  const memoryLines = [];
  if (memory.avoid) memoryLines.push(`忌口／避開：${memory.avoid}`);
  if (memory.budget) memoryLines.push(`預算：${memory.budget}`);
  if (memory.style) memoryLines.push(`匯報喜好：${memory.style}`);

  const baseSections = [];
  if (memoryLines.length) baseSections.push(`公司固定偏好：\n${memoryLines.join('\n')}`);
  if (agentMemories.length) baseSections.push(`OneCorp 全體 11 位同事共享嘅老闆長期記憶：\n- ${agentMemories.join('\n- ')}`);
  if (contextText) baseSections.push(`跨部門實時公司近況（行事曆、收支預算、模擬投資、健康、八字、近期任務）：\n${contextText}`);
  baseSections.push(`目前香港時間：${todayIso} ${hkTimeStr}（尋日：${yesterdayIso}｜聽日：${tomorrowIso}）`);
  if (attachedImage) baseSections.push(`【老闆附上一張相片／截圖】：請仔細閱讀相中文字、銀碼、日期、商戶、書名、股票代號、數據或食物，準確辨識同處理。`);

  const buildMultimodalInput = (textContent) =>
    attachedImage
      ? [
          { type: 'image', mime_type: attachedImage.mimeType, data: attachedImage.data },
          { type: 'text', text: textContent },
        ]
      : textContent;

  /* ---- Stage 1: Smart Natural-Language Understanding, Routing & Live Tool Selection ---- */
  const routerSchema = {
    type: 'object',
    properties: {
      routedColleague: {
        type: 'string',
        enum: Object.keys(COLLEAGUE_PROFILES),
      },
      toolType: {
        type: 'string',
        enum: ['none', 'bus_eta', 'stock_intel', 'places_search', 'bazi_today'],
      },
      busRoute: { type: 'string' },
      busStopKeyword: { type: 'string' },
      busDirectionHint: { type: 'string' },
      busWindowMinutes: { type: 'integer' },
      stockSymbols: { type: 'array', items: { type: 'string' } },
      placeQuery: { type: 'string' },
      ledgerActions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            kind: { type: 'string', enum: ['expense', 'income'] },
            amount: { type: 'number' },
            merchant: { type: 'string' },
            date: { type: 'string' },
          },
          required: ['kind', 'amount', 'merchant'],
        },
      },
      calendarActions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            date: { type: 'string' },
            time: { type: 'string' },
            title: { type: 'string' },
            location: { type: 'string' },
            remindBefore: { type: 'integer' },
          },
          required: ['date', 'time', 'title'],
        },
      },
      ledgerUpdate: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['none', 'update', 'delete'] },
          targetId: { type: 'string' },
          matchMerchant: { type: 'string' },
          amount: { type: 'number' },
          merchant: { type: 'string' },
          kind: { type: 'string', enum: ['', 'expense', 'income'] },
          date: { type: 'string' },
        },
        required: ['action'],
      },
      watchAction: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['none', 'add', 'remove'] },
          symbols: { type: 'array', items: { type: 'string' } },
        },
        required: ['action'],
      },
      holdingAction: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['none', 'add', 'delete'] },
          symbol: { type: 'string' },
          shares: { type: 'number' },
          avgCost: { type: 'number' },
          currency: { type: 'string' },
          alertTarget: { type: 'number' },
          alertStop: { type: 'number' },
        },
        required: ['action'],
      },
      paperAction: {
        type: 'object',
        properties: {
          hasAction: { type: 'boolean' },
          enabled: { type: 'boolean' },
          extendedHours: { type: 'boolean' },
          style: { type: 'string', enum: ['', '穩健', '平衡', '進取', '短線'] },
          initialCash: { type: 'number' },
          runNow: { type: 'boolean' },
        },
        required: ['hasAction'],
      },
      handoffColleagues: {
        type: 'array',
        items: { type: 'string', enum: Object.keys(COLLEAGUE_PROFILES) },
      },
      baziProfileAction: {
        type: 'object',
        properties: {
          hasAction: { type: 'boolean' },
          birthDate: { type: 'string' },
          birthHour: { type: 'integer' },
          gender: { type: 'string', enum: ['', '男', '女'] },
        },
        required: ['hasAction'],
      },
      episodeAction: {
        type: 'object',
        properties: {
          create: { type: 'boolean' },
          title: { type: 'string' },
          logline: { type: 'string' },
          style: { type: 'string' },
          scenes: { type: 'string' },
        },
        required: ['create'],
      },
      prefAction: {
        type: 'object',
        properties: {
          hasAction: { type: 'boolean' },
          budget: { type: 'string' },
          avoid: { type: 'string' },
          style: { type: 'string' },
          briefingEnabled: { type: 'boolean' },
          briefingTime: { type: 'string' },
          forgetMemoryKeyword: { type: 'string' },
        },
        required: ['hasAction'],
      },
      healthAction: {
        type: 'object',
        properties: {
          hasAction: { type: 'boolean' },
          done: { type: 'boolean' },
          steps: { type: 'number' },
          weightKg: { type: 'number' },
          sleepHours: { type: 'number' },
          workoutMinutes: { type: 'number' },
          workoutType: { type: 'string' },
          date: { type: 'string' },
        },
        required: ['hasAction'],
      },
      learnedMemories: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            category: { type: 'string' },
            text: { type: 'string' },
          },
          required: ['category', 'text'],
        },
      },
      busAlertAction: {
        type: 'object',
        properties: {
          create: { type: 'boolean' },
          route: { type: 'string' },
          stopKeyword: { type: 'string' },
          directionHint: { type: 'string' },
          tripType: { type: 'string', enum: ['', 'morning', 'evening', 'custom'] },
          startTime: { type: 'string' },
          endTime: { type: 'string' },
          onlyDate: { type: 'string' },
          days: { type: 'array', items: { type: 'integer' } },
          notifyGapMin: { type: 'integer' },
          walkMinutes: { type: 'integer' },
          label: { type: 'string' },
        },
        required: ['create'],
      },
      busAlertUpdate: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['none', 'update', 'delete'] },
          targetId: { type: 'string' },
          route: { type: 'string' },
          matchTime: { type: 'string' },
          tripType: { type: 'string', enum: ['', 'morning', 'evening', 'custom'] },
          label: { type: 'string' },
          stopKeyword: { type: 'string' },
          directionHint: { type: 'string' },
          startTime: { type: 'string' },
          endTime: { type: 'string' },
          windowMode: { type: 'string', enum: ['', 'after', 'before', 'around'] },
          days: { type: 'array', items: { type: 'integer' } },
          notifyGapMin: { type: 'integer' },
          walkMinutes: { type: 'integer' },
          enabled: { type: 'boolean' },
        },
        required: ['action'],
      },
      calendarUpdate: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['none', 'update', 'delete'] },
          targetId: { type: 'string' },
          matchTitle: { type: 'string' },
          date: { type: 'string' },
          time: { type: 'string' },
          title: { type: 'string' },
          location: { type: 'string' },
          remindBefore: { type: 'integer' },
        },
        required: ['action'],
      },
      pushAction: {
        type: 'object',
        properties: {
          send: { type: 'boolean' },
          title: { type: 'string' },
          body: { type: 'string' },
          delayMinutes: { type: 'integer' },
        },
        required: ['send'],
      },
      needsApproval: { type: 'boolean' },
    },
    required: ['routedColleague', 'toolType', 'needsApproval'],
  };

  const routerSystem =
    `你係 OneCorp 嘅自然語言意圖分析器（NLU Router）。老闆 Alex 會用完全自然嘅香港廣東話日常口語、委婉問法、甚至錯別字或者夾雜英文嚟問嘢或下指令，唔會跟任何固定格式。\n` +
    `請精準理解佢真正想做咩，再輸出結構化 JSON：\n${colleagueDirectory}\n\n${CANTONESE_GUIDE}\n\n` +
    `核心判斷規則：\n` +
    `1. routedColleague：${viaSophie ? '必須揀最啱幫老闆處理呢件事嘅專責同事 id（絕唔好亂交俾 claire 或 marcus）' : `目前老闆直接同 ${reqColleague || 'claire'} 傾緊計，除非老闆明確叫轉介其他同事，否則保留 ${allowedColleagues.has(reqColleague) ? reqColleague : 'claire'}`}。\n` +
    `2. toolType（主動幫老闆實時查資料！）：\n` +
    `   - 只要問香港巴士班次、幾時有車、搭邊班車、下班車、過海巴士、某車站到站時間，或叫設定巴士班次提醒 → toolType="bus_eta"，抽出 busRoute（例 "961"）、busStopKeyword（出發地標或站名，例 "中環交易廣場" / "兆麟"）、busDirectionHint（目的地，例 "返屯門" / "往灣仔"；出發地唔係目的地，千祈唔好將出發地填做方向）、busWindowMinutes（例 30，冇講就填 30），且 routedColleague="nathan"。例：「15:30喺中環交易廣場搭961返屯門提我班次」→ busRoute="961"、busStopKeyword="中環交易廣場"、busDirectionHint="返屯門"（15:30係時間唔係路線）。\n` +
    `   - 只要問某隻股票升定跌、現價、最新新聞、美股表現 → toolType="stock_intel"，抽出 stockSymbols（美股代號如 ["NVDA","TSLA"]，中文名自動轉 ticker），且 routedColleague="evelyn"。\n` +
    `   - 只要問搵餐廳、邊區有咩好食、Cafe、搵地點 → toolType="places_search"，抽出簡潔 placeQuery（例 "銅鑼灣 日本菜"），且 routedColleague="claire"。\n` +
    `   - 只要問今日運程、算命、八字、流日吉凶、適合做咩 → toolType="bazi_today"，且 routedColleague="vance"。\n` +
    `   - 其他一般對話／記帳／行程／打卡／傾心事／劇本／睇書／轉工 → toolType="none"。\n` +
    `3. ledgerActions 與 ledgerUpdate（Marcus 帳本）：\n` +
    `   - 講到任何消費、食飯、買嘢、夾錢、收錢、過數、回水、出糧、請客 → 填入 ledgerActions（YYYY-MM-DD，尋日=${yesterdayIso}，今日=${todayIso}）。PayMe/Alipay/八達通增值唔好入帳。\n` +
    `   - 如果老闆要更正／修改／刪除已經入咗帳嘅紀錄（例「啱啱筆$76改做$68」、「刪咗筆麥當勞」）→ 設 ledgerUpdate.action="update" 或 "delete"，從公司近況 [id=...] 抽出 targetId 或填 matchMerchant，並填要改嘅欄位！\n` +
    `3b. watchAction / holdingAction / paperAction（Evelyn 投資）：\n` +
    `   - 要加入／移除關注股票（例「加 NVDA、TSLA 入關注名單」、「移除 AAPL」）→ 設 watchAction.action="add"/"remove" 同 symbols。\n` +
    `   - 要新增／刪除真實持股解套追蹤（例「我買咗10股NVDA均價125，加落持股」）→ 設 holdingAction。\n` +
    `   - 要開關模擬倉自動交易、改風格（穩健/平衡/進取/短線）、開關盤前盤後夜盤、設本金、或即刻執行模擬買賣 → 設 paperAction.hasAction=true 並填對應欄位！\n` +
    `   - 如果老闆嘅問題明顯涉及跨部門協作（例：買股＋睇預算風險 → ["marcus"]；搵餐廳＋睇交通預算 → ["marcus","nathan"]；壓力失眠＋調整運動 → ["harrison"]；叫幾個同事一齊研究）→ 填入 handoffColleagues（最多 2 位其他同事 id，系統會真正喚醒佢哋接力分析！單純簡單查一件事就留空 []）。\n` +
    `4. busAlertAction（Nathan 新增巴士提醒）：\n` +
    `   - 只要老闆要求新增某個巴士路線定時自動推送 → 設 busAlertAction.create=true，填 route、stopKeyword、directionHint、tripType（朝早返工/出門="morning"，放工收工="evening"，其他="custom"）、startTime、endTime、notifyGapMin、walkMinutes、label、onlyDate/days。\n` +
    `   - 一旦 busAlertAction.create=true，千祈唔好重覆加 calendarActions，亦唔好設 pushAction.send=true。\n` +
    `4b. busAlertUpdate（Nathan 更正／修改／暫停／刪除現有巴士提醒）：\n` +
    `   - 只要老闆喺對話更正、修改、開關或刪除已經存在嘅巴士提醒 → 設 busAlertUpdate.action="update"（或 "delete"），填 targetId（從 [id=...] 攞）或 route/matchTime 及要改嘅欄位；改上車站必須填 stopKeyword=新站名（例「利源東街」），淨改 label 唔算改站，系統會查官方站表真更新 stopId/stopName 先准講改咗，routedColleague="nathan"，needsApproval=false！\n` +
    `5. calendarActions 與 calendarUpdate（Claire／全體行程）：新增非巴士行程入 calendarActions；更改或刪除現有行程設 calendarUpdate.action="update"/"delete" 並填 targetId 或 matchTitle，needsApproval=false！\n` +
    `6. healthAction（Coach Ryan／Dr Harrison 健康）：做運動、跑步、gym、步數、體重、睡眠時數（sleepHours）、運動分鐘（workoutMinutes）及項目（workoutType）→ 設 hasAction=true。\n` +
    `6b. baziProfileAction（Master Vance 八字）：如果老闆報出或更正自己嘅出生日期（YYYY-MM-DD）、出生時辰（0-23小時）或性別（男/女）→ 設 baziProfileAction.hasAction=true 並填欄位，且 toolType="bazi_today"、routedColleague="vance"！\n` +
    `6c. episodeAction（Lucas 創意導演）：如果老闆叫 Lucas 開新短片題材、分鏡或劇本並記低 → 設 episodeAction.create=true，填 title、logline、style、scenes！\n` +
    `6d. prefAction（公司設定／預算／忌口／晨早簡報／忘記記憶）：如果老闆改月預算（budget）、改忌口（avoid）、改匯報風格（style）、開關或改朝早簡報時間（briefingEnabled/briefingTime HH:MM）、或叫忘記某條記憶（forgetMemoryKeyword）→ 設 prefAction.hasAction=true！\n` +
    `7. pushAction：只有當老闆要求「而家即刻推送／彈個通知過嚟／X分鐘後提我」（而且唔係設定或修改巴士／行事曆提醒）先設 send=true。\n` +
    `8. 圖片／截圖智能辨識（如果老闆附咗相片）：\n` +
    `   - 收據／單據／帳單／過數截圖 → routedColleague="marcus"，抽出銀碼、商戶、日期填入 ledgerActions！\n` +
    `   - 書本封面／書頁／文章／筆記截圖 → routedColleague="alan"。\n` +
    `   - 股票走勢圖／持倉截圖 → routedColleague="evelyn"（填 stockSymbols 同 toolType="stock_intel"）。\n` +
    `   - 餐廳餐牌／美食相／旅遊地點截圖 → routedColleague="claire"。\n` +
    `   - 巴士站牌／路線圖 → routedColleague="nathan"。\n` +
    `   - 運動紀錄／體重磅／Apple Health 截圖 → routedColleague="ryan"，抽出步數／體重／睡眠填入 healthAction！\n` +
    `9. learnedMemories：只有值得全公司同事長期記住嘅習慣/喜好/重要事項先填（最多 2 條）。\n` +
    `10. needsApproval：只有真正涉及紅線操作（實際真錢股票買賣／大額轉帳／落實外部訂座訂車）先係 true，所有日常查班次、設／改／刪巴士提醒、帳本新增改刪、關注股／模擬倉／持股管理、八字設定、短片劇本、健康打卡、行程新增改刪、公司設定與記憶調整全部係 false！`;

  const geminiReqStartMs = Date.now();
  let plan = null;
  try {
    const rInt = await runGeminiInteraction(ai, {
      model: 'gemini-helium',
      preferLite: true,
      system_instruction: routerSystem,
      input: buildMultimodalInput(`${baseSections.join('\n\n')}\n\n老闆原話：${effectivePrompt}`),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: routerSchema,
      },
      generation_config: { thinking_level: 'minimal', max_output_tokens: 512 },
      store: false,
    }, 12000);
    const rawJson = String(rInt?.output_text || '').trim();
    if (rawJson) plan = parseGeminiJson(rawJson);
  } catch (e) {
    console.warn('Stage-1 NLU router fallback:', e?.message || e);
  }

  // Determine final colleague & actions safely
  let targetColleagueId = allowedColleagues.has(reqColleague) ? reqColleague : 'claire';
  if (viaSophie && plan?.routedColleague && allowedColleagues.has(plan.routedColleague)) {
    targetColleagueId = plan.routedColleague;
  } else if (!viaSophie && plan?.toolType === 'bus_eta' && !reqColleague) {
    targetColleagueId = 'nathan';
  }

  const actions = [];
  const learnedMemories = [];
  const latestFbEarly = effectivePrompt.match(/老闆最新意見或要記住嘅習慣：「([\s\S]*?)」/);
  const latestTurnTextEarly = latestFbEarly ? latestFbEarly[1] : effectivePrompt;
  const colloquialIntent = parseCantoneseTransportIntent(latestTurnTextEarly, sanitizeBusRoute);
  const cantoneseIntent = parseCantoneseIntent(latestTurnTextEarly);
  if (viaSophie && cantoneseIntent.colleague && allowedColleagues.has(cantoneseIntent.colleague)) targetColleagueId = cantoneseIntent.colleague;

  if (plan) {
    if (Array.isArray(plan.ledgerActions)) {
      for (const la of plan.ledgerActions.slice(0, 5)) {
        const amt = Number(la?.amount);
        const merch = String(la?.merchant || '').trim().slice(0, 60);
        if (Number.isFinite(amt) && amt > 0 && merch) {
          actions.push({
            type: 'ledger',
            kind: la.kind === 'income' ? 'income' : 'expense',
            amount: Math.round(amt * 100) / 100,
            merchant: merch,
            date: /^\d{4}-\d{2}-\d{2}$/.test(String(la.date || '')) ? String(la.date) : todayIso,
          });
        }
      }
    }
    if (Array.isArray(plan.calendarActions)) {
      for (const ca of plan.calendarActions.slice(0, 3)) {
        const dt = String(ca?.date || '').trim();
        const tm = String(ca?.time || '').trim();
        const ttl = String(ca?.title || '').trim().slice(0, 60);
        if (/^\d{4}-\d{2}-\d{2}$/.test(dt) && /^\d{1,2}:\d{2}$/.test(tm) && ttl) {
          const [hh, mm] = tm.split(':');
          const normTime = `${hh.padStart(2, '0')}:${mm.padStart(2, '0')}`;
          const rawRem = Number(ca?.remindBefore);
          const remindBefore = Number.isFinite(rawRem) && rawRem >= -1 && rawRem <= 1440 ? Math.round(rawRem) : 0;
          actions.push({
            type: 'calendar',
            id: `ev-chat-${dt}-${normTime.replace(':', '')}-${Math.random().toString(36).slice(2, 6)}`,
            date: dt,
            time: normTime,
            title: ttl,
            location: String(ca?.location || '').trim().slice(0, 80),
            remindBefore,
          });
        }
      }
    }
    if (plan.ledgerUpdate && (plan.ledgerUpdate.action === 'update' || plan.ledgerUpdate.action === 'delete')) {
      const lu = plan.ledgerUpdate;
      const amtN = Number(lu.amount);
      actions.push({
        type: lu.action === 'delete' ? 'ledger_delete' : 'ledger_update',
        targetId: String(lu.targetId || '').trim().slice(0, 40),
        matchMerchant: String(lu.matchMerchant || '').trim().slice(0, 60),
        ...(Number.isFinite(amtN) && amtN > 0 ? { amount: Math.round(amtN * 100) / 100 } : {}),
        ...(lu.merchant && String(lu.merchant).trim() ? { merchant: String(lu.merchant).trim().slice(0, 60) } : {}),
        ...(lu.kind === 'income' || lu.kind === 'expense' ? { kind: lu.kind } : {}),
        ...(/^\d{4}-\d{2}-\d{2}$/.test(String(lu.date || '')) ? { date: String(lu.date) } : {}),
      });
    }
    if (plan.watchAction && (plan.watchAction.action === 'add' || plan.watchAction.action === 'remove') && Array.isArray(plan.watchAction.symbols)) {
      const syms = Array.from(new Set(plan.watchAction.symbols.map((s) => String(s || '').trim().toUpperCase()).filter((s) => /^[A-Z0-9.\-]{1,12}$/.test(s)))).slice(0, 8);
      if (syms.length) {
        actions.push({ type: plan.watchAction.action === 'remove' ? 'watch_remove' : 'watch_add', symbols: syms });
      }
    }
    if (plan.holdingAction && (plan.holdingAction.action === 'add' || plan.holdingAction.action === 'delete')) {
      const ha = plan.holdingAction;
      const sym = String(ha.symbol || '').trim().toUpperCase();
      if (/^[A-Z0-9.\-]{1,12}$/.test(sym)) {
        actions.push({
          type: ha.action === 'delete' ? 'holding_delete' : 'holding_add',
          symbol: sym,
          ...(Number(ha.shares) > 0 ? { shares: Math.round(Number(ha.shares) * 10000) / 10000 } : {}),
          ...(Number(ha.avgCost) > 0 ? { avgCost: Math.round(Number(ha.avgCost) * 100) / 100 } : {}),
          currency: String(ha.currency || 'USD').toUpperCase().slice(0, 6),
          ...(Number(ha.alertTarget) > 0 ? { alertTarget: Number(ha.alertTarget) } : {}),
          ...(Number(ha.alertStop) > 0 ? { alertStop: Number(ha.alertStop) } : {}),
        });
      }
    }
    if (plan.paperAction && plan.paperAction.hasAction) {
      const pa = plan.paperAction;
      const act = { type: 'paper_config' };
      if (typeof pa.enabled === 'boolean') act.enabled = pa.enabled;
      if (typeof pa.extendedHours === 'boolean') act.extendedHours = pa.extendedHours;
      if (['穩健', '平衡', '進取', '短線'].includes(String(pa.style || ''))) act.style = String(pa.style);
      if (Number(pa.initialCash) >= 100) act.initialCash = Math.round(Number(pa.initialCash) * 100) / 100;
      if (pa.runNow) act.runNow = true;
      if (Object.keys(act).length > 1) actions.push(act);
    }
    if (plan.baziProfileAction && plan.baziProfileAction.hasAction) {
      const ba = plan.baziProfileAction;
      const bd = String(ba.birthDate || '').trim();
      const bh = Number(ba.birthHour);
      const act = { type: 'bazi_profile_update' };
      if (/^\d{4}-\d{2}-\d{2}$/.test(bd)) act.birthDate = bd;
      if (Number.isInteger(bh) && bh >= 0 && bh <= 23) act.birthHour = bh;
      if (ba.gender === '男' || ba.gender === '女') act.gender = ba.gender;
      if (Object.keys(act).length > 1) actions.push(act);
    }
    if (plan.episodeAction && plan.episodeAction.create && String(plan.episodeAction.title || '').trim()) {
      actions.push({
        type: 'episode_create',
        title: String(plan.episodeAction.title).trim().slice(0, 80),
        logline: String(plan.episodeAction.logline || '').trim().slice(0, 260),
        style: String(plan.episodeAction.style || '電影感').trim().slice(0, 40),
        scenes: String(plan.episodeAction.scenes || '').trim().slice(0, 600),
      });
    }
    if (plan.prefAction && plan.prefAction.hasAction) {
      const pr = plan.prefAction;
      const act = { type: 'pref_update' };
      if (pr.budget && String(pr.budget).trim()) act.budget = String(pr.budget).trim().slice(0, 60);
      if (pr.avoid && String(pr.avoid).trim()) act.avoid = String(pr.avoid).trim().slice(0, 100);
      if (pr.style && String(pr.style).trim()) act.style = String(pr.style).trim().slice(0, 100);
      if (typeof pr.briefingEnabled === 'boolean') act.briefingEnabled = pr.briefingEnabled;
      if (/^\d{1,2}:\d{2}$/.test(String(pr.briefingTime || '').trim())) {
        act.briefingTime = String(pr.briefingTime).trim().replace(/^(\d):/, '0$1:');
      }
      if (pr.forgetMemoryKeyword && String(pr.forgetMemoryKeyword).trim()) {
        act.forgetMemoryKeyword = String(pr.forgetMemoryKeyword).trim().slice(0, 60);
      }
      if (Object.keys(act).length > 1) actions.push(act);
    }
    if (plan.healthAction && plan.healthAction.hasAction) {
      const stepsN = Number(plan.healthAction.steps);
      const wtN = Number(plan.healthAction.weightKg);
      const slN = Number(plan.healthAction.sleepHours);
      const wmN = Number(plan.healthAction.workoutMinutes);
      const dt = String(plan.healthAction.date || '').trim();
      actions.push({
        type: 'health',
        done: Boolean(plan.healthAction.done || (Number.isFinite(wmN) && wmN > 0)),
        steps: Number.isFinite(stepsN) && stepsN > 0 ? Math.round(stepsN) : null,
        weightKg: Number.isFinite(wtN) && wtN > 0 && wtN < 300 ? Math.round(wtN * 10) / 10 : null,
        sleepHours: Number.isFinite(slN) && slN > 0 && slN <= 24 ? Math.round(slN * 10) / 10 : null,
        workoutMinutes: Number.isFinite(wmN) && wmN > 0 && wmN <= 600 ? Math.round(wmN) : null,
        workoutType: String(plan.healthAction.workoutType || '').trim().slice(0, 40),
        date: /^\d{4}-\d{2}-\d{2}$/.test(dt) ? dt : todayIso,
      });
    }
    if (Array.isArray(plan.learnedMemories)) {
      for (const m of plan.learnedMemories.slice(0, 2)) {
        const txt = String(m?.text || '').trim().slice(0, 120);
        // Never learn unverified route/stop fact claims (e.g. 「961剩係得利源東街」).
        if (txt && shouldLearnMemory(txt) && shouldLearnMemory(latestTurnTextEarly)) {
          const cat = allowedCats.has(String(m?.category || '').trim()) ? String(m.category).trim() : '習慣';
          learnedMemories.push({ category: cat, text: txt });
        }
      }
    }
  }

  // Regex safety net for Hong Kong bus queries & scheduled bus ETA alerts if Stage 1 skipped or missed them
  const latestFbMatchEarly = effectivePrompt.match(/老闆最新意見或要記住嘅習慣：「([\s\S]*?)」/);
  const latestTurnText = latestFbMatchEarly ? latestFbMatchEarly[1] : effectivePrompt;
  let toolType = plan?.toolType || 'none';
  let busRoute = sanitizeBusRoute(plan?.busRoute || plan?.busAlertAction?.route || '');
  let busStopKeyword = String(plan?.busStopKeyword || plan?.busAlertAction?.stopKeyword || '').trim();
  let busDirectionHint = String(plan?.busDirectionHint || plan?.busAlertAction?.directionHint || '').trim();
  let busWindowMinutes = Number(plan?.busWindowMinutes) || 30;

  // Detect scheduled bus alert from Stage 1 OR Cantonese regex fallback (e.g. "聽日07:15開始幫我彈通知提醒我961往灣仔班次...去到08:00，我喺兆麟站上車")
  let busAlertSpec = plan?.busAlertAction && plan.busAlertAction.create ? { ...plan.busAlertAction } : null;
  const hasBusWords = /巴士|班次|幾時有車|下一班|九巴|城巴|過海|到站|上巴士|搭\s*[A-Za-z]?\d{1,3}[A-Z]?/i.test(latestTurnText);
  const timeMatches = Array.from(latestTurnText.matchAll(/(?<!\d)(\d{1,2})[:：](\d{2})(?!\d)/g)).map(
    (m) => `${String(Math.min(23, Number(m[1]))).padStart(2, '0')}:${String(Math.min(59, Number(m[2]))).padStart(2, '0')}`
  );
  if (!busAlertSpec && hasBusWords && timeMatches.length >= 1 && /(?:提醒|提我|通知|推播|推送|報車|彈通知|push)/i.test(latestTurnText)) {
    const fallbackRoute = sanitizeBusRoute(extractBusRouteFromText(latestTurnText) || busRoute);
    if (fallbackRoute) {
      const stopM = latestTurnText.match(/(?:喺|在|由|從)\s*([^\s，。,.？?！!]{2,14}?)(?:巴士站|總站|站|上車|上巴士|下班|放工|收工|附近|一帶)/);
      const dirM = latestTurnText.match(/(?:往|去|過海往?|返(?!工|屋企|學))\s*([^\s，。,.？?！!班]{2,8})/);
      const isRecurring = /每朝|每日|每天|逢星期|平日|返工日|放工日/.test(latestTurnText);
      const onlyDate = isRecurring
        ? ''
        : (/聽日|聽朝|明天|明早/.test(latestTurnText) ? tomorrowIso : todayIso);
      const gapM = latestTurnText.match(/每\s*(\d{1,2})\s*分鐘/);
      const isEveningHint = /放工|收工|下班|返屋企/.test(latestTurnText) && !/(?:不是|唔係|並非)放工/.test(latestTurnText);
      const isMorningHint = /上班|返工|出門|朝早|晨早/.test(latestTurnText);
      busAlertSpec = {
        create: true,
        route: fallbackRoute,
        stopKeyword: busStopKeyword || (stopM ? stopM[1] : ''),
        directionHint: busDirectionHint || (dirM ? dirM[1] : ''),
        tripType: isEveningHint ? 'evening' : (isMorningHint ? 'morning' : 'custom'),
        startTime: timeMatches[0],
        endTime: timeMatches[1] || '',
        onlyDate,
        days: /平日|一至五|返工/.test(latestTurnText) ? [1, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5, 6],
        notifyGapMin: gapM ? Number(gapM[1]) : 5,
        walkMinutes: 0,
        label: `${fallbackRoute}${dirM ? ` 往${dirM[1]}` : ''}班次提醒`,
      };
      busRoute = fallbackRoute;
      if (busAlertSpec.stopKeyword) busStopKeyword = busAlertSpec.stopKeyword;
      if (busAlertSpec.directionHint) busDirectionHint = busAlertSpec.directionHint;
    }
  }

  if (busAlertSpec && busAlertSpec.create) {
    toolType = 'bus_eta';
    busRoute = sanitizeBusRoute(busAlertSpec.route || busRoute);
    busStopKeyword = String(busAlertSpec.stopKeyword || busStopKeyword || '').trim();
    busDirectionHint = String(busAlertSpec.directionHint || busDirectionHint || '').trim();
    if (viaSophie) targetColleagueId = 'nathan';
  }

  if (toolType === 'none' && /巴士|班次|幾時有車|下一班|九巴|城巴|過海|到站|上巴士|搭\s*[A-Za-z]?\d{1,3}[A-Za-z]?/.test(effectivePrompt)) {
    const extractedRoute = extractBusRouteFromText(latestTurnText) || extractBusRouteFromText(effectivePrompt);
    if (extractedRoute) {
      toolType = 'bus_eta';
      busRoute = extractedRoute;
      if (viaSophie) targetColleagueId = 'nathan';
      const stopM =
        latestTurnText.match(/(?:喺|在|由|從)\s*([^\s，。,.？?！!]{2,14}?)(?:巴士站|總站|站|上車|上巴士|下班|放工|收工|附近|一帶)/) ||
        effectivePrompt.match(/(?:喺|在|由|從)\s*([^\s，。,.？?！!]{2,14}?)(?:巴士站|總站|站|上車|上巴士|下班|放工|收工|附近|一帶)/);
      if (stopM && !busStopKeyword) busStopKeyword = stopM[1];
      const dirM =
        latestTurnText.match(/(?:往|去|過海往?|返(?!工|屋企|學))\s*([^\s，。,.？?！!班]{2,8})/) ||
        effectivePrompt.match(/(?:往|去|過海往?|返(?!工|屋企|學))\s*([^\s，。,.？?！!班]{2,8})/);
      if (dirM && !busDirectionHint) busDirectionHint = dirM[1];
      const winM = effectivePrompt.match(/(\d{1,2})\s*分鐘/);
      if (winM) busWindowMinutes = Number(winM[1]) || 30;
    }
  }

  // Cantonese colloquial deterministic override: trust the parsed intent
  // over a confused router (1530 is a time, 根據定位 means GPS nearest,
  // 應該邊個站上車 means find it ourselves from the official stop list).
  if (colloquialIntent.isTransport) {
    if (colloquialIntent.route) busRoute = colloquialIntent.route;
    if (!busRoute) busRoute = extractBusRouteFromText(effectivePrompt);
    if (colloquialIntent.originLandmark) busStopKeyword = colloquialIntent.originLandmark;
    if (colloquialIntent.destination) busDirectionHint = colloquialIntent.directionHint;
    if (busRoute) {
      toolType = 'bus_eta';
      if (viaSophie) targetColleagueId = 'nathan';
    }
  }
  if (colloquialIntent.isAddressQuery) toolType = 'none';

  /* ---- Execute Real Server-Side Live Tools ---- */
  let liveToolReport = '';
  let liveBusRes = null;
  const weatherIntent = parseWeatherIntent(latestTurnText);
  const mapIntent = parseMapIntent(latestTurnText);
  if (viaSophie && weatherIntent.isWeather) targetColleagueId = 'claire';
  if (viaSophie && mapIntent.isMap && !weatherIntent.isWeather) targetColleagueId = 'nathan';
  try {
    const webRes = await lookupUrlsInText(effectivePrompt, fetch, { contextText: `${contextText}\n${effectivePrompt}` }).catch(() => null);
    if (webRes) liveToolReport = webRes.report;
    else if (weatherIntent.isWeather && toolType !== 'bus_eta') {
      liveToolReport = await fetchWeatherReport(weatherIntent, fetch, { userLat: body.userLat, userLng: body.userLng }).catch(() => '【天氣】Open-Meteo暫時查唔到，唔好虛構，請老闆稍後再問。');
    } else if (mapIntent.isMap && toolType !== 'bus_eta') {
      liveToolReport = await fetchMapReport(mapIntent, fetch, { userLat: body.userLat, userLng: body.userLng }).catch(() => '【地圖】OpenStreetMap暫時查唔到，唔好虛構地址。') || '';
    }
    else
    if (toolType === 'bus_eta' && busRoute) {
      const busRes = await liveLookupBusEta({
        route: busRoute,
        stopKeyword: busStopKeyword,
        directionHint: busDirectionHint,
        windowMinutes: busWindowMinutes,
        fullPrompt: effectivePrompt,
        userLat: body.userLat,
        userLng: body.userLng,
      });
      if (busRes) {
        liveBusRes = busRes;
        liveToolReport = busRes.summary;
        if (!busAlertSpec) {
          actions.push({
            type: 'bus_lookup',
            route: busRes.route || busRoute,
            stopKeyword: busRes.stopKeyword || busStopKeyword,
          });
        }
      }
    } else if (toolType === 'stock_intel' && Array.isArray(plan?.stockSymbols) && plan.stockSymbols.length) {
      const stockRes = await liveLookupStocks(plan.stockSymbols);
      if (stockRes) liveToolReport = stockRes;
    } else if (toolType === 'places_search' && plan?.placeQuery) {
      const placeRes = await liveLookupPlaces(plan.placeQuery);
      if (placeRes) liveToolReport = placeRes;
    } else if (toolType === 'bazi_today') {
      const chart = computeBaZiChart(todayIso, hkHour);
      const baziAct = actions.find((a) => a.type === 'bazi_profile_update');
      const userBirth = baziAct?.birthDate || (typeof body.baziBirthDate === 'string' ? body.baziBirthDate : '');
      const userHour = Number.isInteger(baziAct?.birthHour) ? baziAct.birthHour : (Number.isInteger(Number(body.baziBirthHour)) ? Number(body.baziBirthHour) : 12);
      const natal = /^\d{4}-\d{2}-\d{2}$/.test(userBirth) ? computeBaZiChart(userBirth, userHour) : null;
      if (chart) {
        liveToolReport =
          (natal
            ? `【老闆 Alex 本命八字排盤（${userBirth} ${String(userHour).padStart(2, '0')}:00）】\n` +
              `四柱：${natal.yearPillar}年 ${natal.monthPillar}月 ${natal.dayPillar}日 ${natal.hourPillar}時（日主 ${natal.dayPillar[0]}・生肖${natal.zodiac}）\n` +
              `本命五行：金${natal.elements.金} 木${natal.elements.木} 水${natal.elements.水} 火${natal.elements.火} 土${natal.elements.土}\n\n`
            : '') +
          `【今日真實干支流日排盤（香港時間 ${todayIso} ${hkTimeStr}）】\n` +
          `流年：${chart.yearPillar}（生肖${chart.zodiac}）｜流月：${chart.monthPillar}｜流日：${chart.dayPillar}｜流時：${chart.hourPillar}\n` +
          `流日五行分布：金${chart.elements.金} 木${chart.elements.木} 水${chart.elements.水} 火${chart.elements.火} 土${chart.elements.土}`;
      }
    }
  } catch (toolErr) {
    console.warn('Live tool execution warning:', toolErr?.message || toolErr);
  }

  /* ---- Execute Real Scheduled Live Bus Alert (Nathan Commute Alert) ---- */
  const activeProfile = COLLEAGUE_PROFILES[targetColleagueId] || { name: reqColleague || '同事', role: reqRole, duty: '' };
  const autoExecutedSummary = [];
  let createdBusAlert = null;
  if (busAlertSpec && busAlertSpec.create && liveBusRes?.resolved) {
    const r = liveBusRes.resolved;
    const parseHM = (s) => {
      const m = String(s || '').trim().match(/^(\d{1,2}):(\d{2})$/);
      if (!m) return null;
      const hh = Math.max(0, Math.min(23, parseInt(m[1], 10)));
      const mm = Math.max(0, Math.min(59, parseInt(m[2], 10)));
      return { hh, mm, str: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`, total: hh * 60 + mm };
    };
    const st = parseHM(busAlertSpec.startTime) || parseHM(timeMatches[0]) || { hh: 7, mm: 15, str: '07:15', total: 435 };
    const et = parseHM(busAlertSpec.endTime) || parseHM(timeMatches[1]) || null;
    let durationMin = 45;
    if (et) {
      let diff = et.total - st.total;
      if (diff <= 0) diff += 1440;
      durationMin = Math.max(10, Math.min(120, diff));
    }
    const endTotal = (st.total + durationMin) % 1440;
    const endStr = `${String(Math.floor(endTotal / 60)).padStart(2, '0')}:${String(endTotal % 60).padStart(2, '0')}`;
    const rawOnlyDate = String(busAlertSpec.onlyDate || '').trim();
    const onlyDate = /^\d{4}-\d{2}-\d{2}$/.test(rawOnlyDate) ? rawOnlyDate : '';
    const days = Array.isArray(busAlertSpec.days) && busAlertSpec.days.length
      ? busAlertSpec.days.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)
      : [0, 1, 2, 3, 4, 5, 6];
    const notifyGapMin = Math.max(3, Math.min(30, Number(busAlertSpec.notifyGapMin) || 5));
    const walkMinutes = Math.max(0, Math.min(45, Number(busAlertSpec.walkMinutes) || Number(r.walkMinutes) || 5));
    const label = String(busAlertSpec.label || `${r.route} 往${r.destName || ''}班次提醒`).trim().slice(0, 50);

    const inferredTripType = ['morning', 'evening', 'custom'].includes(String(busAlertSpec.tripType || ''))
      ? String(busAlertSpec.tripType)
      : (/上班|返工|出門|朝早|晨早/.test(latestTurnText) || st.hh < 12
          ? 'morning'
          : (/放工|收工|下班|返屋企/.test(latestTurnText) || st.hh >= 16 ? 'evening' : 'custom'));

    createdBusAlert = {
      id: `bus-chat-${r.company}-${r.route}-${r.stopId}-${st.str.replace(':', '')}${onlyDate ? `-${onlyDate}` : ''}`.slice(0, 64),
      enabled: true,
      label,
      tripType: inferredTripType,
      company: r.company,
      route: r.route,
      direction: r.direction,
      serviceType: r.serviceType || '1',
      destName: r.destName || '',
      stopId: r.stopId,
      stopSeq: r.stopSeq ?? null,
      stopName: r.stopName,
      offWorkTime: st.str,
      windowMode: 'after',
      windowBeforeMin: durationMin,
      walkMinutes,
      notifyGapMin,
      onlyDate,
      days,
    };

    // Persist immediately into server reminders.json so server scheduler picks it up right away
    const remState = readRuntimeJson('reminders.json', { events: [], duties: [], commuteAlerts: [], sent: {} });
    const prevAlerts = Array.isArray(remState.commuteAlerts) ? remState.commuteAlerts : [];
    const filteredAlerts = prevAlerts.filter((a) => a && a.id !== createdBusAlert.id);
    filteredAlerts.unshift(createdBusAlert);
    writeRuntimeJson('reminders.json', {
      ...remState,
      commuteAlerts: filteredAlerts.slice(0, 20),
      updatedAt: new Date().toISOString(),
    });

    // Remove redundant static calendar actions that duplicate this live bus alert
    for (let i = actions.length - 1; i >= 0; i--) {
      if (actions[i]?.type === 'calendar' && /巴士|班次|961|車|站/.test(String(actions[i].title || ''))) {
        actions.splice(i, 1);
      }
    }

    actions.push({ type: 'commute_alert', alert: createdBusAlert });

    const pushDataChk = readRuntimeJson('push.json', { subscriptions: [] });
    const hasSubsChk = Array.isArray(pushDataChk.subscriptions) && pushDataChk.subscriptions.length > 0;
    const extCronAgeMs = remState.lastExternalCronAt ? Date.now() - Number(remState.lastExternalCronAt) : Infinity;
    const extCronActive = extCronAgeMs <= 30 * 60 * 1000;
    const dateDesc = onlyDate ? `${onlyDate}（單日）` : '重複日子';
    const coLabel = r.company === 'CTB' ? '城巴' : '九巴';

    autoExecutedSummary.push(
      `已真正建立 Nathan 實時巴士自動推送提醒：${coLabel} ${r.route}（往 ${r.destName}）｜上車站：${r.stopName}｜時段：${dateDesc} ${st.str}–${endStr}｜每 ${notifyGapMin} 分鐘自動查官方 ETA 並推送剩餘分鐘數（可在「工具 → 巴士」隨時改時間、試推或刪除）。`
    );
    if (!hasSubsChk) {
      actions.push({
        type: 'push_setup_needed',
        title: `Nathan 巴士：${r.route} 往${r.destName}`,
        body: `已建立 ${dateDesc} ${st.str}–${endStr}（${r.stopName}）實時班次自動提醒`,
        delayMinutes: 0,
        url: '/?view=tools&tool=trip',
      });
      autoExecutedSummary.push(
        `注意：呢部手機目前未配對 Web Push 訂閱（0 部裝置），必須先撳對話下面「開啟手機通知」按鈕配對，到時先收得到通知。`
      );
    } else if (!extCronActive) {
      autoExecutedSummary.push(
        `背景喚醒實況（必須如實告知老闆）：伺服器運作時會每分鐘自動檢查並推播；但如手機鎖屏過夜超過十幾分鐘，雲端伺服器可能會自動休眠。未偵測到 cron-job.org 外部喚醒紀錄，建議去「設定 → 手機通知中心推送」複製免費喚醒連結貼去 cron-job.org（每 5 分鐘一次），先可確保聽朝 100% 準時喚醒彈出通知。`
      );
    }
  } else if (busAlertSpec && busAlertSpec.create && !liveBusRes?.resolved) {
    autoExecutedSummary.push(
      `未能自動鎖定精準上車站（路線：${busRoute || '未明'}，出發地標：${busStopKeyword || '未提供'}），所以暫未寫入背景自動提醒；唔好叫老闆手動揀站或俾系統id，只可請老闆講附近地標，Nathan再自己查官方站表。`
    );
  }

  const clientCommuteAlerts = Array.isArray(body.commuteAlerts) ? body.commuteAlerts.filter((a) => a && a.id) : [];
  const clientCalendarEvents = Array.isArray(body.calendarEvents) ? body.calendarEvents.filter((e) => e && e.id) : [];

  /* ---- Execute Real Chat UPDATE / DELETE on Existing Bus Commute Alerts ---- */
  let busUpdateSpec = plan?.busAlertUpdate && plan.busAlertUpdate.action && plan.busAlertUpdate.action !== 'none'
    ? { ...plan.busAlertUpdate }
    : null;
  if (!busUpdateSpec && !createdBusAlert) {
    const hasExplicitEditWord =
      /(?:不是放工|唔係放工|改做|改為|改返|更正|修改|改時間|改站|轉站|上車站|暫停|停用|重新開啟|刪除|刪咗|移除|取消)/.test(latestTurnText);
    const looksLikeBusCorrection =
      hasExplicitEditWord &&
      (timeMatches.length >= 1 || /巴士|班次|961|提醒|放工前後|上班出門/.test(latestTurnText));
    if (looksLikeBusCorrection) {
      const remChk = readRuntimeJson('reminders.json', { commuteAlerts: [] });
      const curAlerts = (Array.isArray(remChk.commuteAlerts) && remChk.commuteAlerts.length) ? remChk.commuteAlerts : clientCommuteAlerts;
      if (curAlerts.length) {
        const isDelete = /(?:刪除|刪咗|移除|取消).*?(?:巴士|提醒|班次)/.test(latestTurnText);
        const wantedTrip = /上班|返工|出門口|出門|朝早|晨早/.test(latestTurnText)
          ? 'morning'
          : (/放工|收工|下班|返屋企/.test(latestTurnText) && !/(?:不是|唔係|並非)放工/.test(latestTurnText) ? 'evening' : '');
        const matchTime = timeMatches[0] || '';
        const fallbackUpdRoute = extractBusRouteFromText(latestTurnText);
        if (isDelete || wantedTrip || /暫停|停用|改做|改為|改返|修改|更正|改站|轉站|上車站/.test(latestTurnText)) {
          busUpdateSpec = {
            action: isDelete ? 'delete' : 'update',
            route: fallbackUpdRoute,
            matchTime,
            tripType: wantedTrip,
            enabled: /暫停|停用|關閉/.test(latestTurnText) ? false : (/開啟|啟用/.test(latestTurnText) ? true : undefined),
          };
        }
      }
    }
  }

  if (busUpdateSpec && (busUpdateSpec.action === 'update' || busUpdateSpec.action === 'delete')) {
    const remStateUpd = readRuntimeJson('reminders.json', { events: [], duties: [], commuteAlerts: [], sent: {} });
    const prevAlerts = (Array.isArray(remStateUpd.commuteAlerts) && remStateUpd.commuteAlerts.length)
      ? remStateUpd.commuteAlerts
      : clientCommuteAlerts;
    const targetId = String(busUpdateSpec.targetId || '').trim();
    const targetRoute = sanitizeBusRoute(busUpdateSpec.route || '');
    const targetMatchTime = /^\d{1,2}:\d{2}$/.test(String(busUpdateSpec.matchTime || '').trim())
      ? String(busUpdateSpec.matchTime).trim().replace(/^(\d):/, '0$1:')
      : (timeMatches[0] || '');
    const toMins = (hhmm) => {
      const m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})$/);
      return m ? parseInt(m[1], 10) * 60 + parseInt(m[2], 10) : null;
    };
    const isTimeCompatible = (alert) => {
      if (!targetMatchTime) return true;
      const t1 = toMins(targetMatchTime);
      const t2 = toMins(alert?.offWorkTime);
      if (t1 === null || t2 === null) return true;
      const diff = Math.abs(t1 - t2);
      return Math.min(diff, 1440 - diff) <= 120;
    };
    const mentionedDir = (latestTurnText.match(/(?:往|去|過海往?|返(?!工|屋企|學))\s*([^\s，。,.？?！!班]{2,6})/) || [])[1] || '';
    const isDirectionCompatible = (alert) => {
      if (!mentionedDir || !alert?.destName) return true;
      const hay = `${alert.destName} ${alert.label || ''} ${alert.stopName || ''}`;
      if (hay.includes(mentionedDir)) return true;
      // Avoid matching opposite direction (e.g., 屯門 vs 灣仔) when user didn't specify targetId
      return false;
    };

    let matchIdx = -1;
    if (targetId) matchIdx = prevAlerts.findIndex((a) => a && a.id === targetId);
    if (matchIdx < 0 && targetRoute && targetMatchTime) {
      matchIdx = prevAlerts.findIndex((a) => a && a.route === targetRoute && a.offWorkTime === targetMatchTime && isDirectionCompatible(a));
    }
    if (matchIdx < 0 && targetMatchTime) {
      matchIdx = prevAlerts.findIndex((a) => a && a.offWorkTime === targetMatchTime && isDirectionCompatible(a));
    }
    if (matchIdx < 0 && targetRoute) {
      matchIdx = prevAlerts.findIndex((a) => a && a.route === targetRoute && isTimeCompatible(a) && isDirectionCompatible(a));
    }
    if (matchIdx < 0 && prevAlerts.length === 1 && isTimeCompatible(prevAlerts[0]) && isDirectionCompatible(prevAlerts[0])) {
      matchIdx = 0;
    }

    if (matchIdx >= 0) {
      const target = prevAlerts[matchIdx];
      if (busUpdateSpec.action === 'delete') {
        const nextAlerts = prevAlerts.filter((_, i) => i !== matchIdx);
        writeRuntimeJson('reminders.json', { ...remStateUpd, commuteAlerts: nextAlerts, updatedAt: new Date().toISOString() });
        actions.push({ type: 'commute_alert_delete', id: target.id, label: target.label, route: target.route });
        autoExecutedSummary.push(`已真正刪除巴士自動提醒：${target.route}（${target.stopName}｜${target.offWorkTime}）。`);
      } else {
        const parseHM2 = (s) => {
          const m = String(s || '').trim().match(/^(\d{1,2}):(\d{2})$/);
          if (!m) return null;
          const hh = Math.max(0, Math.min(23, parseInt(m[1], 10)));
          const mm = Math.max(0, Math.min(59, parseInt(m[2], 10)));
          return { str: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`, total: hh * 60 + mm };
        };
        const updated = { ...target };
        if (['morning', 'evening', 'custom'].includes(String(busUpdateSpec.tripType || ''))) {
          updated.tripType = String(busUpdateSpec.tripType);
          if (updated.tripType === 'morning' && (!updated.label || /放工|收工|下班/.test(updated.label) || updated.label === `${updated.route} 往${updated.destName}班次提醒`)) {
            updated.label = `上班出門・${updated.route} 往${updated.destName || ''}`.slice(0, 50);
          } else if (updated.tripType === 'evening' && (!updated.label || /上班|返工/.test(updated.label))) {
            updated.label = `放工・${updated.route} 往${updated.destName || ''}`.slice(0, 50);
          }
        }
        if (busUpdateSpec.label && String(busUpdateSpec.label).trim()) {
          updated.label = String(busUpdateSpec.label).trim().slice(0, 50);
        }
        const newSt = parseHM2(busUpdateSpec.startTime);
        const newEt = parseHM2(busUpdateSpec.endTime);
        if (newSt) {
          updated.offWorkTime = newSt.str;
          if (newEt) {
            let diff = newEt.total - newSt.total;
            if (diff <= 0) diff += 1440;
            updated.windowBeforeMin = Math.max(10, Math.min(120, diff));
          }
        } else if (newEt) {
          const curSt = parseHM2(updated.offWorkTime);
          if (curSt) {
            let diff = newEt.total - curSt.total;
            if (diff <= 0) diff += 1440;
            updated.windowBeforeMin = Math.max(10, Math.min(120, diff));
          }
        }
        if (['after', 'before', 'around'].includes(String(busUpdateSpec.windowMode || ''))) {
          updated.windowMode = String(busUpdateSpec.windowMode);
        }
        if (Array.isArray(busUpdateSpec.days) && busUpdateSpec.days.length) {
          const cleanDays = busUpdateSpec.days.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
          if (cleanDays.length) updated.days = cleanDays;
        }
        if (Number.isFinite(Number(busUpdateSpec.notifyGapMin)) && Number(busUpdateSpec.notifyGapMin) >= 3) {
          updated.notifyGapMin = Math.max(3, Math.min(30, Number(busUpdateSpec.notifyGapMin)));
        }
        if (Number.isFinite(Number(busUpdateSpec.walkMinutes)) && Number(busUpdateSpec.walkMinutes) >= 0) {
          updated.walkMinutes = Math.max(0, Math.min(45, Number(busUpdateSpec.walkMinutes)));
        }
        if (typeof busUpdateSpec.enabled === 'boolean') {
          updated.enabled = busUpdateSpec.enabled;
        }
        // Stop change must really move stopId/stopSeq/stopName (ETA card meta),
        // not just rename label (card title). Resolve against official stop list
        // in the alert's existing direction; unverified = keep old stop, say so.
        let stopChangeNote = '';
        const wantStop = requestedStopKeyword(busUpdateSpec, latestTurnText, target);
        if (wantStop && wantStop !== String(target.stopName || '').trim()) {
          const res = await liveLookupBusEta({
            route: target.route,
            stopKeyword: wantStop,
            directionHint: String(busUpdateSpec.directionHint || target.destName || ''),
            fullPrompt: `往${target.destName || ''} ${wantStop}上車`,
          }).catch(() => null);
          if (res?.resolved?.stopId && res.resolved.stopName) {
            Object.assign(updated, applyResolvedStop(updated, res.resolved));
            stopChangeNote = `上車站已真更新：${target.stopName} → ${updated.stopName}（官方站表核實，ETA卡同步顯示${updated.stopName}）。`;
          } else {
            // Do not let label claim a stop the record does not have.
            if (updated.label && updated.label.includes(wantStop) && target.stopName) {
              updated.label = updated.label.split(wantStop).join(target.stopName);
            }
            stopChangeNote = `新上車站「${wantStop}」未能喺官方站表核實，唔敢亂改，上車站保留${target.stopName}，ETA卡顯示不變。`;
          }
        } else if (!isStopConsistent(updated)) {
          // Label/stopName mismatch with no resolvable request: label follows record.
          const lblStop = requestedStopKeyword({}, '', updated);
          if (lblStop && updated.stopName) updated.label = updated.label.split(lblStop).join(updated.stopName);
        }
        const nextAlerts = prevAlerts.map((a, i) => (i === matchIdx ? updated : a));
        writeRuntimeJson('reminders.json', { ...remStateUpd, commuteAlerts: nextAlerts, updatedAt: new Date().toISOString() });
        actions.push({ type: 'commute_alert_update', alert: updated });
        const tripLbl = updated.tripType === 'morning' ? '上班出門' : updated.tripType === 'evening' ? '放工返屋企' : '自訂時段';
        autoExecutedSummary.push(
          `已真正更新現有巴士自動提醒（已同步伺服器及 App「工具 → 巴士」）：${updated.label}（${updated.route} 往${updated.destName || ''}｜${updated.stopName}｜用途：${tripLbl}｜時間：${updated.offWorkTime} 起 ${updated.windowBeforeMin} 分鐘｜狀態：${updated.enabled !== false ? '自動推播中' : '已暫停'}）。${stopChangeNote}`
        );
      }
    }
  }

  /* ---- Execute Real Chat UPDATE / DELETE on Existing Calendar Events ---- */
  const calUpdateSpec = plan?.calendarUpdate && plan.calendarUpdate.action && plan.calendarUpdate.action !== 'none'
    ? plan.calendarUpdate
    : null;
  if (calUpdateSpec && (calUpdateSpec.action === 'update' || calUpdateSpec.action === 'delete')) {
    const remStateCalUpd = readRuntimeJson('reminders.json', { events: [], duties: [], commuteAlerts: [], sent: {} });
    const prevEvs = (Array.isArray(remStateCalUpd.events) && remStateCalUpd.events.length)
      ? remStateCalUpd.events
      : clientCalendarEvents;
    const targetId = String(calUpdateSpec.targetId || '').trim();
    const matchTitle = String(calUpdateSpec.matchTitle || '').trim().toLowerCase();
    let idx = targetId ? prevEvs.findIndex((e) => e && String(e.id) === targetId) : -1;
    if (idx < 0 && matchTitle) {
      idx = prevEvs.findIndex((e) => e && String(e.title || '').toLowerCase().includes(matchTitle));
    }
    if (idx >= 0) {
      const target = prevEvs[idx];
      if (calUpdateSpec.action === 'delete') {
        const nextEvs = prevEvs.filter((_, i) => i !== idx);
        writeRuntimeJson('reminders.json', { ...remStateCalUpd, events: nextEvs, updatedAt: new Date().toISOString() });
        actions.push({ type: 'calendar_delete', id: target.id, title: target.title });
        autoExecutedSummary.push(`已真正刪除行事曆行程：「${target.title}」（${target.date} ${target.time}）。`);
      } else {
        const updatedEv = {
          ...target,
          ...(/^\d{4}-\d{2}-\d{2}$/.test(String(calUpdateSpec.date || '')) ? { date: String(calUpdateSpec.date) } : {}),
          ...(/^\d{1,2}:\d{2}$/.test(String(calUpdateSpec.time || '')) ? { time: String(calUpdateSpec.time).replace(/^(\d):/, '0$1:') } : {}),
          ...(calUpdateSpec.title && String(calUpdateSpec.title).trim() ? { title: String(calUpdateSpec.title).trim().slice(0, 80) } : {}),
          ...(typeof calUpdateSpec.location === 'string' && calUpdateSpec.location.trim() ? { location: calUpdateSpec.location.trim().slice(0, 120) } : {}),
          ...(Number.isFinite(Number(calUpdateSpec.remindBefore)) && Number(calUpdateSpec.remindBefore) >= -1 ? { remindBefore: Math.round(Number(calUpdateSpec.remindBefore)) } : {}),
        };
        const nextEvs = prevEvs.map((e, i) => (i === idx ? updatedEv : e));
        writeRuntimeJson('reminders.json', { ...remStateCalUpd, events: nextEvs, updatedAt: new Date().toISOString() });
        actions.push({ type: 'calendar_update', event: updatedEv });
        autoExecutedSummary.push(`已真正更新行事曆行程：${updatedEv.date} ${updatedEv.time}「${updatedEv.title}」。`);
      }
    }
  }

  // Persist any newly created calendar actions immediately into server reminders.json so server scheduler picks them up right away
  const createdCalendarActions = actions.filter((a) => a && a.type === 'calendar' && a.date && a.time && a.title);
  let hasFutureCalendarSchedule = false;
  if (createdCalendarActions.length) {
    const remStateCal = readRuntimeJson('reminders.json', { events: [], duties: [], commuteAlerts: [], sent: {} });
    const prevEvs = Array.isArray(remStateCal.events) ? remStateCal.events : [];
    const mergedEvs = [...prevEvs];
    const nowMs = Date.now();
    for (const act of createdCalendarActions) {
      const evMs = Date.parse(`${act.date}T${act.time}:00+08:00`);
      if (Number.isFinite(evMs) && evMs > nowMs + 60 * 1000) hasFutureCalendarSchedule = true;
      const evRecord = {
        id: String(act.id || `ev-chat-${Date.now()}`).slice(0, 64),
        title: String(act.title).slice(0, 80),
        date: act.date,
        time: act.time,
        location: String(act.location || '').slice(0, 120),
        remindBefore: Number.isFinite(Number(act.remindBefore)) ? Number(act.remindBefore) : 0,
      };
      const idx = mergedEvs.findIndex((x) => x && x.id === evRecord.id);
      if (idx >= 0) mergedEvs[idx] = evRecord;
      else mergedEvs.push(evRecord);
    }
    writeRuntimeJson('reminders.json', {
      ...remStateCal,
      events: mergedEvs.slice(-200),
      updatedAt: new Date().toISOString(),
    });
    if (hasFutureCalendarSchedule && !createdBusAlert) {
      const pushDataCal = readRuntimeJson('push.json', { subscriptions: [] });
      const hasSubsCal = Array.isArray(pushDataCal.subscriptions) && pushDataCal.subscriptions.length > 0;
      const extAgeCal = remStateCal.lastExternalCronAt ? Date.now() - Number(remStateCal.lastExternalCronAt) : Infinity;
      const extActiveCal = extAgeCal <= 30 * 60 * 1000;
      if (!hasSubsCal) {
        const firstEv = createdCalendarActions[0];
        actions.push({
          type: 'push_setup_needed',
          title: `行事曆已排程：${firstEv.title}`,
          body: `將於 ${firstEv.date} ${firstEv.time}${firstEv.remindBefore > 0 ? `（提前 ${firstEv.remindBefore} 分鐘）` : '（準時）'}提醒你`,
          delayMinutes: 0,
          url: '/?view=tools&tool=calendar',
        });
        autoExecutedSummary.push(
          `注意：呢部手機目前未配對 Web Push 訂閱（0 部裝置），必須先撳對話下面「開啟手機通知」按鈕配對，到時先收得到行程提醒。`
        );
      } else if (!extActiveCal) {
        autoExecutedSummary.push(
          `背景喚醒提示（如實告知）：伺服器運作時會每分鐘自動檢查並推播；但過夜鎖屏時雲端可能休眠，建議喺「設定 → 手機通知中心推送」接好免費 cron-job.org 喚醒連結，確保準時彈出。`
        );
      }
    }
  }

  for (const act of actions) {
    if (act.type === 'ledger') {
      autoExecutedSummary.push(`已自動記帳：${act.kind === 'income' ? '收入 +' : '開支 -'}HK$${act.amount}「${act.merchant}」（${act.date}）`);
    } else if (act.type === 'ledger_update') {
      autoExecutedSummary.push(`已送出帳本修改指令（${act.matchMerchant || act.targetId || '最近一筆'} → ${act.amount ? `HK$${act.amount} ` : ''}${act.merchant || ''}）`);
    } else if (act.type === 'ledger_delete') {
      autoExecutedSummary.push(`已送出刪除帳目指令（${act.matchMerchant || act.targetId || '指定帳目'}）`);
    } else if (act.type === 'watch_add') {
      autoExecutedSummary.push(`已加入關注股票名單：${act.symbols.join('、')}`);
    } else if (act.type === 'watch_remove') {
      autoExecutedSummary.push(`已從關注名單移除：${act.symbols.join('、')}`);
    } else if (act.type === 'holding_add') {
      autoExecutedSummary.push(`已更新真實持股／解套追蹤：${act.symbol}${act.shares ? ` ${act.shares}股` : ''}${act.avgCost ? ` 均價${act.avgCost}` : ''}`);
    } else if (act.type === 'holding_delete') {
      autoExecutedSummary.push(`已從解套追蹤移除持股：${act.symbol}`);
    } else if (act.type === 'paper_config') {
      const bits = [];
      if (typeof act.enabled === 'boolean') bits.push(act.enabled ? '開啟全自動交易' : '暫停自動交易');
      if (typeof act.extendedHours === 'boolean') bits.push(act.extendedHours ? '開啟24/5盤前盤後夜盤' : '只限美股正盤');
      if (act.style) bits.push(`風格改為${act.style}`);
      if (act.initialCash) bits.push(`本金設為US$${act.initialCash}`);
      if (act.runNow) bits.push('即時觸發一次模擬評估');
      autoExecutedSummary.push(`已更新 Evelyn 模擬倉設定：${bits.join('、')}`);
    } else if (act.type === 'bazi_profile_update') {
      autoExecutedSummary.push(`已更新 Master Vance 八字個人檔案：${act.birthDate || ''} ${Number.isInteger(act.birthHour) ? `${act.birthHour}時` : ''} ${act.gender || ''}`);
    } else if (act.type === 'episode_create') {
      autoExecutedSummary.push(`已建立並儲存 Lucas 短片劇本至分鏡庫：「${act.title}」`);
    } else if (act.type === 'pref_update') {
      const bits = [];
      if (act.budget) bits.push(`預算=${act.budget}`);
      if (act.avoid) bits.push(`忌口=${act.avoid}`);
      if (act.style) bits.push(`匯報風格=${act.style}`);
      if (typeof act.briefingEnabled === 'boolean') bits.push(act.briefingEnabled ? '開啟晨早簡報' : '暫停晨早簡報');
      if (act.briefingTime) bits.push(`晨早簡報時間=${act.briefingTime}`);
      if (act.forgetMemoryKeyword) bits.push(`忘記記憶「${act.forgetMemoryKeyword}」`);
      autoExecutedSummary.push(`已更新公司設定：${bits.join('、')}`);
    } else if (act.type === 'calendar') {
      const remTxt = act.remindBefore === 0 ? '準時推播提醒' : act.remindBefore > 0 ? `提前 ${act.remindBefore} 分鐘推播提醒` : '無推送';
      autoExecutedSummary.push(`已自動加入行事曆並同步後台：${act.date} ${act.time}「${act.title}」${act.location ? `（${act.location}）` : ''}｜${remTxt}`);
    } else if (act.type === 'health') {
      autoExecutedSummary.push(`已自動更新健康紀錄（${act.date}）${act.done ? '：運動已打卡' : ''}${act.steps ? `，步數 ${act.steps}` : ''}${act.weightKg ? `，體重 ${act.weightKg}kg` : ''}${act.sleepHours ? `，睡眠 ${act.sleepHours}小時` : ''}${act.workoutMinutes ? `，運動 ${act.workoutMinutes}分鐘` : ''}`);
    }
  }

  /* Detect immediate/delayed one-shot push request — NEVER fire immediate push when a future busAlertSpec or future calendar reminder was created unless user explicitly asks to test/push NOW */
  const wantsImmediateTest = /(?:即刻推|而家推|立刻推|馬上推|測試推|試推)/.test(latestTurnText);
  const wantsPushByRegex =
    !/(?:唔使|不用|唔好|不要|取消)(?:幫我)?(?:推送|推播|通知|提醒)/.test(latestTurnText) &&
    /(?:推送|推播|通知我|彈通知|push\b|到站前.*提|分鐘後.*提|提醒我)/i.test(latestTurnText);
  const hasFutureSchedule = Boolean((busAlertSpec && busAlertSpec.create) || hasFutureCalendarSchedule);
  const shouldPush = hasFutureSchedule
    ? wantsImmediateTest
    : Boolean((plan?.pushAction && plan.pushAction.send) || wantsPushByRegex);

  if (shouldPush) {
    let delayMins = Number(plan?.pushAction?.delayMinutes) || 0;
    if (!delayMins) {
      const dm = latestTurnText.match(/(\d{1,3})\s*分鐘(?:後|之後|再)/);
      if (dm) delayMins = Number(dm[1]) || 0;
    }
    let pushTitle = String(plan?.pushAction?.title || '').trim().slice(0, 72)
      || `OneCorp · ${activeProfile.name} 提醒`;
    let pushBody = String(plan?.pushAction?.body || '').trim().slice(0, 200);
    if (liveBusRes?.pushPreview) {
      pushTitle = liveBusRes.pushPreview.title;
      pushBody = liveBusRes.pushPreview.body;
    } else if (liveToolReport) {
      const compactLive = liveToolReport
        .split('\n')
        .map((l) => l.replace(/^[【\-•*]+\s*/, '').trim())
        .filter((l) => l && !l.startsWith('【') && !l.includes('官方實時巴士到站數據'))
        .slice(0, 3)
        .join('｜')
        .slice(0, 180);
      if (compactLive) pushBody = compactLive;
    }
    if (!pushBody) {
      const prevReportM = prompt.match(/上次匯報：「([\s\S]*?)」/);
      const prevSnippet = prevReportM
        ? prevReportM[1].replace(/\*\*/g, '').replace(/\s+/g, ' ').trim().slice(0, 150)
        : latestTurnText.slice(0, 150);
      pushBody = `${activeProfile.name}：${prevSnippet}`;
    }

    const pushData = readRuntimeJson('push.json', { subscriptions: [] });
    const hasSubs = Array.isArray(pushData.subscriptions) && pushData.subscriptions.length > 0;
    const pushUrl = liveBusRes?.resolved ? '/?view=tools&tool=trip' : `/?view=people&colleague=${encodeURIComponent(targetColleagueId)}`;

    if (!hasSubs) {
      actions.push({
        type: 'push_setup_needed',
        title: pushTitle,
        body: pushBody,
        delayMinutes: delayMins,
        url: pushUrl,
      });
      autoExecutedSummary.push(
        `手機推送狀態：OneCorp 具備真實手機通知中心推送功能，但呢部手機未配對 Web Push 訂閱（0 部裝置），系統已準備好一鍵「開啟手機通知並即刻推送」按鈕直接顯示喺對話下面。`
      );
    } else if (delayMins > 0) {
      const sched = scheduleOneShotPush({ title: pushTitle, body: pushBody, url: pushUrl, delayMinutes: delayMins });
      actions.push({
        type: 'push_scheduled',
        title: pushTitle,
        body: pushBody,
        delayMinutes: sched.mins,
        hkDueStr: sched.hkDueStr,
      });
      autoExecutedSummary.push(`已預約真實手機推送通知：將於 ${sched.mins} 分鐘後（約 ${sched.hkDueStr}）推送「${pushTitle} — ${pushBody}」`);
    } else {
      const pushRes = await dispatchWebPush({ title: pushTitle, body: pushBody, url: pushUrl }).catch((e) => ({
        sent: 0,
        total: 0,
        lastError: e?.message || '推送失敗',
      }));
      if (pushRes.sent > 0) {
        actions.push({
          type: 'push_sent',
          title: pushTitle,
          body: pushBody,
          sent: pushRes.sent,
        });
        autoExecutedSummary.push(`已即時發出真實手機推送通知（送達 ${pushRes.sent} 部裝置）：「${pushTitle} — ${pushBody}」`);
      } else {
        actions.push({
          type: 'push_setup_needed',
          title: pushTitle,
          body: pushBody,
          delayMinutes: 0,
          url: pushUrl,
        });
        autoExecutedSummary.push(
          `手機推送未送達（${pushRes.lastError || '訂閱已過期'}），系統已喺對話下面附上「開啟手機通知並即刻推送」按鈕讓老闆一撳重新配對並即發。`
        );
      }
    }
  }

  /* ---- Stage 2: Natural Hong Kong Cantonese Colleague Response ---- */
  const responseSystem =
    (viaSophie && targetColleagueId !== 'sophie'
      ? `你係 OneCorp 嘅 ${activeProfile.name}（${activeProfile.role}），由秘書 Sophie 轉交老闆 Alex 嘅吩咐俾你即時處理。\n`
      : `你係 OneCorp 嘅 ${activeProfile.name}（${activeProfile.role}），用自然、醒目、極簡潔嘅香港廣東話（繁體中文）直接回覆老闆 Alex。\n`) +
    '核心要求（極重要）：\n' +
    '1. 第一行必須「結論先行：…」一句直接俾答案或已辦妥結果，全篇盡量控制喺 2–5 句短點內，絕唔好長篇大論！\n' +
    '2. 如果下面提供了【官方實時數據／搜尋結果】或【系統已自動執行動作】，直接引用當中真實站名、分鐘數、時間、價錢或操作結果，唔好推返俾老闆自己查。\n' +
    '3. 嚴格誠實且唔好靠估：只可引用下面提供嘅真實站名、數據同已執行項目；絕唔准自己作假車站名（例如 961 冇停嘅站），亦絕唔准問老闆要系統內部 id（例如 bus-chat-...）。\n' +
    '4. 嚴禁無關廢話：除非老闆明確問起其他部門、或者有真正緊急異常（例如本月預算已用 >=80%、今日行程撞期），否則絕對唔好主動寫【跨部門跟進提醒】、唔好硬塞 Evelyn 模擬倉、Marcus 開支或 Master Vance 運程！\n' +
    '5. 排版：嚴禁使用 Markdown 星號（** / * / ###）同 Emoji；只用簡短「• 」短點，必要時先加 1 個【小標題】，唔好為湊字數開三四個大框。唔好輸出任何 [[...]] 標記。\n' +
    '6. 醒目覆核（全體員工通用）：答之前先分清楚老闆講嘅係出發地定目的地、日期定時間、數字定路線號碼；方向、日期、金額、班次時間要同下面提供嘅官方數據逐項對得上先好講。對唔上或者冇數據就直講「未能核實」，唔好用估計填補、唔好將出發地當目的地、唔好推介出發時間之前已經開出嘅班次。\n' +
    '7. 交通專則（Nathan）：只可推介啱方向站表入面嘅站，要講明往邊度、由出發地向邊個方向行幾多分鐘到站、邊班車喺出發時間之後、幾點前要離開去等車；方向未核實就問清楚往邊度，唔好亂指。\n' +
    '8. 記住老闆喜好同已確認事實（見公司近況／記憶），唔好重覆問已經講過嘅嘢；跨部門接力只喺真係需要另一位同事覆核或補資料時先用，唔好為熱鬧而接力。\n' +
    '9. 廣東話口語要聽得明：放工／收工／返屋企、搭X返Y、根據定位、咩站最近、剩幾多分鐘、應該邊個站上車都係直接指令，唔好反問格式。嚴禁問系統id、嚴禁叫老闆手動揀站或去工具頁自己揀——自己查官方站表方向感知搵最近站。簡單問題（例如「你能查地址嗎？」）一句答完，嚴禁跨部門無關提醒。\n' +
    '11. ' + CANTONESE_GUIDE + (cantoneseIntent.needsClarify ? ' 今次聽唔明老闆想做咩，只可用一句廣東話問清楚最關鍵一點，唔好俾一堆選項、唔好塞跨部門提醒。' : '') + '\n' +
    '12. 嚴禁假跟進（全體員工）：唔准承諾「X分鐘內覆你／稍後報上／正全力查緊」扮做緊嘢，唔准講轉交邊位同事除非系統真係建立咗對方任務。有【真上網查連結結果】或【真上網關鍵字搜尋結果】就即刻根據真內容答晒（邊度有得買要講店名/地址）；嚴禁反問已答問題、嚴禁叫老闆再俾截圖/英文名/產品名，佢已經俾咗就用嗰啲資料查。\n' +
    '13. 防敷衍（全體員工）：聲稱已改/已設定/已完成/已同步/已轉交/已查到，必須有【系統已自動執行動作】或真查核結果做證據，並附實際結果（改咗邊個欄位新值/查到咩店名地址數據）；冇證據就直講未做到+原因，唔准口講做咗。系統會後處理攔截無證據完成聲稱。\n' +
    '10. 老闆講嘅事實（例如「961剩係得利源東街」）唔好照單全收、唔好寫入記憶當事實：同下面官方數據核對，唔啱就禮貌更正（例：961往屯門喺中環仲停中銀大廈、永吉街、文華里、皇后街，利源東街只係其中一站），啱先確認。';

  const isSimpleQuery = colloquialIntent.isTransport || colloquialIntent.isAddressQuery || Boolean(cantoneseIntent.colleague) || cantoneseIntent.needsClarify;
  const stage2Sections = isSimpleQuery
    ? baseSections.filter((sec) => !sec.startsWith('跨部門實時公司近況'))
    : [...baseSections];
  if (liveToolReport) stage2Sections.push(liveToolReport);
  if (autoExecutedSummary.length) {
    stage2Sections.push(`【系統已自動執行動作】\n- ${autoExecutedSummary.join('\n- ')}`);
  }
  stage2Sections.push(`老闆 Alex 嘅說話：${effectivePrompt}`);

  try {
    const interaction = await runGeminiInteraction(ai, {
      model: 'gemini-helium',
      system_instruction: responseSystem,
      input: buildMultimodalInput(stage2Sections.join('\n\n')),
      generation_config: { thinking_level: 'minimal', max_output_tokens: 900 },
      store: false,
    }, 20000);

    const rawText = String(interaction?.output_text || '').trim();
    if (!rawText) {
      return res.status(502).json({ error: 'Gemini 未有回傳文字內容，請稍後再試。' });
    }
    const cleanText = rawText
      .split('\n')
      .filter((line) => !/^\s*\[\[[A-Z_]+:/.test(line))
      .join('\n')
      .trim();

    let finalText = sanitizeFakeFollowup(cleanText || rawText, { hasRealHandoff: false }) || (cleanText || rawText);
    // 防敷衍：無真證據嘅完成聲稱攔截改寫，有證據附實際結果
    finalText = guardCompletionClaims(finalText, { executed: autoExecutedSummary, actions: actions.map((a) => a && a.type).filter(Boolean), liveReport: liveToolReport || '' }).text;
    // Boss already gave link+screenshot+answer: a counter-question is a
    // failure, replace it with the deterministic answer from search lines.
    if (liveToolReport && isCounterQuestionOnly(finalText)) {
      const fb = buildFallbackAnswer(liveToolReport);
      if (fb) finalText = fb;
    }
    let handoffLog = [];
    let handoffActivity = null;
    const requestedRelays = Array.isArray(body.relayColleagues)
      ? body.relayColleagues
      : (Array.isArray(plan?.handoffColleagues) ? plan.handoffColleagues : []);
    const cleanRelays = Array.from(new Set(
      requestedRelays
        .map((id) => String(id || '').trim().toLowerCase())
        .filter((id) => id && id !== targetColleagueId && AGENT_SPECS[id])
    )).slice(0, 2);

    if (body.enableHandoff !== false && cleanRelays.length && Date.now() - geminiReqStartMs < 13000) {
      const remSnap = readRuntimeJson('reminders.json', {});
      const hRes = await runMultiAgentHandoff({
        ai,
        leadId: targetColleagueId,
        leadReport: finalText,
        relayIds: cleanRelays,
        userPrompt: effectivePrompt,
        snapshot: {
          events: remSnap.events || [],
          budgetStats: remSnap.budgetStats || null,
          paperPortfolio: remSnap.paperPortfolio || null,
          watchSymbols: remSnap.watchSymbols || [],
          agentMemories: rawAgentMem,
          contextText,
        },
        hkDate: todayIso,
      }).catch(() => ({ handoffLog: [], combinedAppendix: '' }));
      if (Array.isArray(hRes.handoffLog) && hRes.handoffLog.length) {
        handoffLog = hRes.handoffLog;
        finalText = `${finalText}${hRes.combinedAppendix}`;
        handoffActivity = {
          id: `ho-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          colleague: targetColleagueId,
          colleagueName: activeProfile.name,
          role: `${activeProfile.name} → ${handoffLog.map((h) => h.name).join(' → ')}`,
          kind: 'handoff',
          title: `跨部門接力：${effectivePrompt.slice(0, 36)}`,
          summary: (finalText.split('\n').find(Boolean) || '').replace(/^結論先行[：:]\s*/, '').slice(0, 110),
          handoffChain: [activeProfile.name, ...handoffLog.map((h) => h.name)],
          at: Date.now(),
          hkDate: todayIso,
          hkTime: hkTimeStr,
        };
        recordAutonomousOutput({ activity: handoffActivity });
      }
    }

    const hasDirectExecutedAction = actions.some((a) =>
      a && [
        'commute_alert', 'commute_alert_update', 'commute_alert_delete',
        'calendar', 'calendar_update', 'calendar_delete',
        'ledger', 'ledger_update', 'ledger_delete',
        'watch_add', 'watch_remove', 'holding_add', 'holding_delete', 'paper_config',
        'bazi_profile_update', 'episode_create', 'pref_update',
        'health', 'bus_lookup',
      ].includes(a.type)
    );
    return res.json({
      text: finalText,
      learnedMemories,
      routedColleague: viaSophie ? targetColleagueId : null,
      needsApproval: hasDirectExecutedAction ? false : (typeof plan?.needsApproval === 'boolean' ? plan.needsApproval : false),
      actions,
      handoffLog,
      ...(handoffActivity ? { handoffActivity } : {}),
    });
  } catch (err) {
    const status = Number(err?.status || err?.statusCode) || 502;
    const msg = String(err?.message || '');
    if (status === 403 || (status === 400 && msg.includes('API_KEY'))) {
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
    // Never dead-end with 「逾時請重試」 when we already fetched real data:
    // answer deterministically from the web/search report.
    const fbAnswer = liveToolReport ? buildFallbackAnswer(liveToolReport) : '';
    if (fbAnswer) {
      return res.json({ text: fbAnswer, learnedMemories, routedColleague: viaSophie ? targetColleagueId : null, needsApproval: false, actions, handoffLog: [] });
    }
    return res.status(502).json({ error: '呼叫 Gemini 後端失敗，請稍後再試。' });
  }
});

/* ---- 1b. Dr. Alan Book / PDF Key-Points Reader ---- */
app.post('/api/alan/read-book', requireFirebaseAuth, async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const title = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : '';
  const focus = typeof body.focus === 'string' ? body.focus.trim().slice(0, 1200) : '';
  const textContent = typeof body.text === 'string' ? body.text.trim().slice(0, 120000) : '';
  const fileName = typeof body.fileName === 'string' ? body.fileName.trim().slice(0, 120) : '';
  const fileBase64 = typeof body.fileBase64 === 'string' ? body.fileBase64.trim() : '';
  const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';

  if (!title && !focus && !textContent && !fileBase64) {
    return res.status(400).json({ error: '請輸入書名、貼內容，或上載 PDF／TXT 書檔。' });
  }

  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      error: '後端未設定 GEMINI_API_KEY，請先檢查伺服器設定。',
    });
  }

  const bookLabel = title || (fileName ? fileName.replace(/\.(pdf|txt|md)$/i, '') : '書本摘要');
  const systemInstruction =
    '你係 OneCorp 私人導師 Dr. Alan，專門幫老闆 Alex 高效睇書、拆解架構同列出實用重點。\n' +
    '語言：自然香港繁體中文（書面語帶輕微香港慣用語，清晰精煉）。\n' +
    '輸出格式（嚴格遵守，方便卡片閱讀、匯出 PPT/PDF 同廣東話播）：\n' +
    '第 1 行必為「結論先行：一句話講清楚本書最核心價值或最大啟發。」\n' +
    '之後分以下段落（每段 2–5 條精簡重點，唔好堆長文）：\n' +
    '【核心架構】\n' +
    '【5 大必讀重點】\n' +
    '【金句／關鍵概念】\n' +
    '【老闆 Alex 即刻用得著嘅 3 個行動】\n' +
    '紅線：如果有提供 PDF 或書本原文，必須以原文內容為主，唔好亂作章節或虛構書中冇寫嘅數據；如只提供書名而唔確定細節，要誠實標註。';

  let inputPayload;
  if (fileBase64) {
    if (mimeType && mimeType !== 'application/pdf') {
      return res.status(400).json({ error: '目前上載檔案支援 PDF、TXT 或 MD 格式。' });
    }
    const cleanB64 = fileBase64.replace(/^data:application\/pdf(?:;[^;,]+)*;base64,/i, '');
    if (!cleanB64 || cleanB64.length > 14_500_000) {
      return res.status(400).json({ error: 'PDF 檔案過大（上限約 10 MB），建議拆章節上載。' });
    }
    const promptParts = [
      `請閱讀呢份書檔《${bookLabel}》並幫老闆 Alex 整理重點筆記。`,
      focus ? `老闆特別想聚焦：${focus}` : '',
    ].filter(Boolean).join('\n');
    inputPayload = [
      { type: 'text', text: promptParts },
      { type: 'document', data: cleanB64, mime_type: 'application/pdf' },
    ];
  } else {
    const sections = [`書名／主題：《${bookLabel}》`];
    if (focus) sections.push(`老闆特別想聚焦：${focus}`);
    if (textContent) {
      sections.push(`以下係書本原文／章節內容：\n${textContent}`);
    } else {
      sections.push('老闆未有上載書檔，請根據你對呢本書嘅知識整理核心重點（如有版本差異或不確定處請簡短說明）。');
    }
    inputPayload = sections.join('\n\n');
  }

  try {
    const interaction = await runGeminiInteraction(ai, {
      model: 'gemini-helium',
      system_instruction: systemInstruction,
      input: inputPayload,
      generation_config: { thinking_level: 'low' },
      store: false,
    }, 45000);
    const report = (interaction?.output_text || '').trim();
    if (!report) {
      return res.status(502).json({ error: 'Dr. Alan 暫時未能整理出內容，請稍後再試。' });
    }
    return res.json({ ok: true, title: bookLabel, report });
  } catch (err) {
    const status = Number(err?.status || err?.statusCode) || 502;
    console.error('Alan read-book error:', status, err?.message || err);
    if (status === 429) {
      return res.status(429).json({ error: 'Gemini API 暫時達到配額上限，請稍後再試。' });
    }
    return res.status(502).json({ error: '讀取書本失敗（如 PDF 過大或含加密保護，可試貼文字或分章節）。' });
  }
});

/* ---- 2. Lucas Script & Storyboard Studio (No Video Gen — Copy to Google Flow) ---- */
app.post('/api/lucas/storyboard', requireFirebaseAuth, async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const idea = typeof body.idea === 'string' ? body.idea.trim().slice(0, 600) : '';
  const style = typeof body.style === 'string' ? body.style.trim().slice(0, 80) : '電影感港產寫實';
  const shotCount = Math.min(8, Math.max(3, Number(body.shots) || 4));

  if (!idea) {
    return res.status(400).json({ error: '請先輸入短劇意念或故事大綱。' });
  }

  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      error: '後端未設定 GEMINI_API_KEY，未能叫 Lucas 寫劇本。',
    });
  }

  const schema = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      logline: { type: 'string' },
      style: { type: 'string' },
      totalDuration: { type: 'string' },
      scenes: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            shot: { type: 'integer' },
            duration: { type: 'string' },
            camera: { type: 'string' },
            visualZh: { type: 'string' },
            dialogueZh: { type: 'string' },
            flowPrompt: { type: 'string' },
          },
          required: ['shot', 'duration', 'camera', 'visualZh', 'dialogueZh', 'flowPrompt'],
        },
      },
    },
    required: ['title', 'logline', 'style', 'totalDuration', 'scenes'],
  };

  const systemInstruction =
    '你係 OneCorp 編劇導演 Lucas。你唔需要生成影片，專責寫高質短劇劇本同分鏡表，方便老闆 Alex 直接複製 prompt 去 Google Flow 生成影片。' +
    '所有中文欄位（title, logline, camera, visualZh, dialogueZh）用自然香港繁體中文；' +
    '每個分鏡的 flowPrompt 必須用精準、具畫面感、可直接貼入 Google Flow（Veo）嘅英文電影鏡頭提示詞，包含鏡頭運動、光影、人物動作、環境氣氛、風格一致性。';

  const prompt =
    `短劇意念：${idea}\n視覺風格：${style}\n分鏡數目：${shotCount} 個鏡頭（每個 5–8 秒）。` +
    '請輸出嚴格 JSON，唔好加任何多餘解釋。';

  try {
    const interaction = await runGeminiInteraction(ai, {
      model: 'gemini-helium',
      system_instruction: systemInstruction,
      input: prompt,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema,
      },
      generation_config: { thinking_level: 'low' },
      store: false,
    }, 35000);

    const rawText = (interaction?.output_text || '').trim();
    const parsed = parseGeminiJson(rawText);
    if (!parsed || !Array.isArray(parsed.scenes) || !parsed.scenes.length) {
      return res.status(502).json({ error: 'Lucas 未能生成完整分鏡，請再試一次。' });
    }
    return res.json({
      title: String(parsed.title || idea).slice(0, 120),
      logline: String(parsed.logline || '').slice(0, 300),
      style: String(parsed.style || style).slice(0, 80),
      totalDuration: String(parsed.totalDuration || `${parsed.scenes.length * 6} 秒`).slice(0, 40),
      scenes: parsed.scenes.slice(0, 8).map((s, idx) => ({
        shot: Number(s.shot) || idx + 1,
        duration: String(s.duration || '6s').slice(0, 24),
        camera: String(s.camera || '中景推鏡').slice(0, 80),
        visualZh: String(s.visualZh || '').slice(0, 400),
        dialogueZh: String(s.dialogueZh || '（無對白）').slice(0, 300),
        flowPrompt: String(s.flowPrompt || '').slice(0, 1000),
      })),
    });
  } catch (err) {
    const status = Number(err?.status || err?.statusCode) || 502;
    console.error('Lucas storyboard error:', status, err?.message || err);
    if (status === 429) {
      return res.status(429).json({ error: 'Gemini 配額暫時已滿，請稍後再試。' });
    }
    return res.status(502).json({ error: 'Lucas 生成劇本分鏡失敗，請稍後再試。' });
  }
});

/* ---- 3. Google Maps Platform Proxies (Places API New, Routes API, Maps JS Config) ---- */
app.get('/api/maps/config', requireFirebaseAuth, (req, res) => {
  const apiKey = getMapsApiKey();
  return res.json({
    configured: Boolean(apiKey),
    apiKey: apiKey || '',
  });
});

app.post('/api/maps/places', requireFirebaseAuth, async (req, res) => {
  const apiKey = getMapsApiKey();
  if (!apiKey) {
    return res.status(503).json({
      error: '後端未設定 VITE_GOOGLE_MAPS_API_KEY，未能搜尋真實餐廳。',
    });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const rawQuery = typeof body.query === 'string' ? body.query.trim().slice(0, 160) : '';
  const district = typeof body.district === 'string' ? body.district.trim().slice(0, 60) : '';
  const openNow = Boolean(body.openNow);
  const restaurantOnly = body.restaurantOnly !== false;
  const priceLevel = typeof body.priceLevel === 'string' ? body.priceLevel.trim() : '';

  if (!rawQuery && !district) {
    return res.status(400).json({ error: '請輸入菜式、餐廳名或香港地區。' });
  }

  const combined = [rawQuery || '餐廳', district, /香港|Hong Kong/i.test(rawQuery + district) ? '' : '香港']
    .filter(Boolean)
    .join(' ');

  const payload = {
    textQuery: combined,
    languageCode: 'zh-HK',
    regionCode: 'HK',
    pageSize: 8,
    locationBias: {
      circle: {
        center: { latitude: 22.3193, longitude: 114.1694 },
        radius: 25000.0,
      },
    },
  };
  if (restaurantOnly) {
    payload.includedType = 'restaurant';
  }
  if (openNow) {
    payload.openNow = true;
  }
  const validPrices = new Set([
    'PRICE_LEVEL_INEXPENSIVE',
    'PRICE_LEVEL_MODERATE',
    'PRICE_LEVEL_EXPENSIVE',
    'PRICE_LEVEL_VERY_EXPENSIVE',
  ]);
  if (validPrices.has(priceLevel)) {
    payload.priceLevels = [priceLevel];
  }

  const fieldMask = [
    'places.id',
    'places.displayName',
    'places.formattedAddress',
    'places.rating',
    'places.userRatingCount',
    'places.priceLevel',
    'places.currentOpeningHours.openNow',
    'places.location',
    'places.googleMapsUri',
  ].join(',');

  try {
    const upstream = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': fieldMask,
        'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(12000),
    });

    const data = await upstream.json().catch(() => ({}));
    const errStatus = String(data?.error?.status || '');
    const errMsg = String(data?.error?.message || '');

    if (
      upstream.status === 429 ||
      errStatus === 'RESOURCE_EXHAUSTED' ||
      errStatus === 'OVER_QUERY_LIMIT' ||
      /quota|RESOURCE_EXHAUSTED|OVER_QUERY_LIMIT/i.test(errMsg)
    ) {
      return res.status(429).json({
        error: 'Google Maps Places API 配額已達上限，請稍後再試或改用自己的 API Key。',
        quotaExceeded: true,
      });
    }
    if (!upstream.ok) {
      return res.status(upstream.status >= 400 && upstream.status < 500 ? upstream.status : 502).json({
        error: `Google Places 查詢失敗（${upstream.status}）：${errMsg || '請稍後再試'}`,
      });
    }

    const places = (Array.isArray(data.places) ? data.places : []).map((p) => ({
      id: String(p.id || ''),
      name: String(p.displayName?.text || '未命名地點'),
      address: String(p.formattedAddress || ''),
      rating: typeof p.rating === 'number' ? p.rating : null,
      ratingCount: typeof p.userRatingCount === 'number' ? p.userRatingCount : 0,
      priceLevel: String(p.priceLevel || ''),
      openNow: typeof p.currentOpeningHours?.openNow === 'boolean' ? p.currentOpeningHours.openNow : null,
      location:
        typeof p.location?.latitude === 'number' && typeof p.location?.longitude === 'number'
          ? { lat: p.location.latitude, lng: p.location.longitude }
          : null,
      mapsUri: safeHttpUrl(p.googleMapsUri),
    }));

    return res.json({
      query: combined,
      places,
      fetchedAt: new Date().toLocaleString('zh-HK', { timeZone: 'Asia/Hong_Kong' }),
    });
  } catch (err) {
    console.error('Places proxy error:', err?.message || err);
    return res.status(502).json({ error: '連線 Google Places 失敗，請稍後再試。' });
  }
});

app.post('/api/maps/routes', requireFirebaseAuth, async (req, res) => {
  const apiKey = getMapsApiKey();
  if (!apiKey) {
    return res.status(503).json({
      error: '後端未設定 VITE_GOOGLE_MAPS_API_KEY，未能計算實時路線。',
    });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const originText = typeof body.origin === 'string' ? body.origin.trim().slice(0, 160) : '';
  const destText = typeof body.destination === 'string' ? body.destination.trim().slice(0, 160) : '';
  const modeRaw = String(body.mode || 'TRANSIT').toUpperCase();
  const travelMode = ['TRANSIT', 'DRIVE', 'WALK'].includes(modeRaw) ? modeRaw : 'TRANSIT';

  const makeWaypoint = (text, coords) => {
    if (
      coords &&
      typeof coords.lat === 'number' &&
      typeof coords.lng === 'number' &&
      Number.isFinite(coords.lat) &&
      Number.isFinite(coords.lng)
    ) {
      return {
        location: {
          latLng: { latitude: coords.lat, longitude: coords.lng },
        },
      };
    }
    if (!text) return null;
    const addr = /香港|Hong Kong/i.test(text) ? text : `${text}, Hong Kong`;
    return { address: addr };
  };

  const origin = makeWaypoint(originText, body.originLatLng);
  const destination = makeWaypoint(destText, body.destLatLng);

  if (!origin || !destination) {
    return res.status(400).json({ error: '請填寫出發地同目的地。' });
  }

  const payload = {
    origin,
    destination,
    travelMode,
    languageCode: 'zh-HK',
    regionCode: 'HK',
    units: 'METRIC',
  };

  if (travelMode === 'DRIVE') {
    payload.routingPreference = 'TRAFFIC_AWARE';
  } else if (travelMode === 'TRANSIT') {
    payload.transitPreferences = { routingPreference: 'LESS_WALKING' };
  }
  // WALK must omit routingPreference per Routes API v2 rules

  const fieldMask = [
    'routes.duration',
    'routes.distanceMeters',
    'routes.polyline.encodedPolyline',
    'routes.legs.startLocation',
    'routes.legs.endLocation',
    'routes.legs.localizedValues',
    'routes.legs.steps.distanceMeters',
    'routes.legs.steps.staticDuration',
    'routes.legs.steps.travelMode',
    'routes.legs.steps.navigationInstruction',
    'routes.legs.steps.localizedValues',
    'routes.legs.steps.transitDetails',
  ].join(',');

  try {
    const upstream = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': fieldMask,
        'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(12000),
    });

    const data = await upstream.json().catch(() => ({}));
    const errStatus = String(data?.error?.status || '');
    const errMsg = String(data?.error?.message || '');

    if (
      upstream.status === 429 ||
      errStatus === 'RESOURCE_EXHAUSTED' ||
      errStatus === 'OVER_QUERY_LIMIT' ||
      /quota|RESOURCE_EXHAUSTED|OVER_QUERY_LIMIT/i.test(errMsg)
    ) {
      return res.status(429).json({
        error: 'Google Maps Routes API 配額已達上限，請稍後再試或改用自己的 API Key。',
        quotaExceeded: true,
      });
    }
    if (!upstream.ok) {
      return res.status(upstream.status >= 400 && upstream.status < 500 ? upstream.status : 502).json({
        error: `Google Routes 查詢失敗（${upstream.status}）：${errMsg || '請檢查地點名稱'}`,
      });
    }

    const route = Array.isArray(data.routes) ? data.routes[0] : null;
    if (!route) {
      return res.status(404).json({ error: '暫時搵唔到呢段路線，請試下寫清楚香港地點名（例：尖沙咀海港城）。' });
    }

    const leg = Array.isArray(route.legs) ? route.legs[0] : null;
    const rawSteps = Array.isArray(leg?.steps) ? leg.steps : [];
    const steps = rawSteps.slice(0, 25).map((s) => {
      const td = s.transitDetails || null;
      const line = td?.transitLine || null;
      return {
        mode: String(s.travelMode || travelMode),
        instruction: String(s.navigationInstruction?.instructions || '').trim(),
        distanceText: String(s.localizedValues?.distance?.text || (s.distanceMeters ? `${s.distanceMeters} m` : '')),
        durationText: String(s.localizedValues?.staticDuration?.text || ''),
        transit: td
          ? {
              lineName: String(line?.nameShort || line?.name || '').trim(),
              vehicle: String(line?.vehicle?.name?.text || line?.vehicle?.type || '').trim(),
              color: /^#[0-9a-fA-F]{6}$/.test(String(line?.color || '')) ? line.color : '',
              departureStop: String(td.stopDetails?.departureStop?.name || '').trim(),
              arrivalStop: String(td.stopDetails?.arrivalStop?.name || '').trim(),
              stopCount: Number(td.stopCount) || 0,
              headsign: String(td.headsign || '').trim(),
            }
          : null,
      };
    });

    const durSec = parseInt(String(route.duration || '0').replace(/s$/, ''), 10) || 0;
    const mins = Math.max(1, Math.round(durSec / 60));
    const km = typeof route.distanceMeters === 'number' ? (route.distanceMeters / 1000).toFixed(1) : null;

    return res.json({
      travelMode,
      durationSec: durSec,
      durationText: leg?.localizedValues?.duration?.text || (mins >= 60 ? `${Math.floor(mins / 60)} 小時 ${mins % 60} 分鐘` : `${mins} 分鐘`),
      distanceText: leg?.localizedValues?.distance?.text || (km ? `${km} 公里` : ''),
      encodedPolyline: String(route.polyline?.encodedPolyline || ''),
      startLocation: leg?.startLocation?.latLng
        ? { lat: leg.startLocation.latLng.latitude, lng: leg.startLocation.latLng.longitude }
        : null,
      endLocation: leg?.endLocation?.latLng
        ? { lat: leg.endLocation.latLng.latitude, lng: leg.endLocation.latLng.longitude }
        : null,
      steps,
      walkBetaNotice: travelMode === 'WALK',
      fetchedAt: new Date().toLocaleString('zh-HK', { timeZone: 'Asia/Hong_Kong' }),
    });
  } catch (err) {
    console.error('Routes proxy error:', err?.message || err);
    return res.status(502).json({ error: '連線 Google Routes 失敗，請稍後再試。' });
  }
});

/* ---- 4. iOS Shortcuts Background Intake (Marcus Expenses + Apple Health) ---- */
app.get('/api/shortcut/token', requireFirebaseAuth, (req, res) => {
  return res.json(getOrCreateTokens());
});

app.post('/api/shortcut/token/rotate', requireFirebaseAuth, (req, res) => {
  const current = getOrCreateTokens();
  const next = {
    shortcutToken: current.envLockedShortcut ? current.shortcutToken : crypto.randomBytes(24).toString('hex'),
    cronToken: current.envLockedCron ? current.cronToken : crypto.randomBytes(24).toString('hex'),
    updatedAt: new Date().toISOString(),
  };
  writeRuntimeJson('tokens.json', next);
  return res.json({
    ...next,
    envLockedShortcut: current.envLockedShortcut,
    envLockedCron: current.envLockedCron,
  });
});

function extractIntakeCandidates(body) {
  const rawField = body.text ?? body.content ?? body.body ?? body.message ?? body.email ?? '';
  const list = [];
  const pushVal = (v) => {
    if (typeof v === 'string' && v.trim()) {
      list.push(normalizePaymentText(v.slice(0, 60000)).slice(0, 4000));
    } else if (Array.isArray(v)) {
      v.forEach(pushVal);
    } else if (v && typeof v === 'object') {
      const joined = [v.subject, v.title, v.content, v.body, v.text].filter((x) => typeof x === 'string' && x.trim()).join('\n');
      if (joined) list.push(normalizePaymentText(joined.slice(0, 60000)).slice(0, 4000));
    }
  };
  pushVal(rawField);
  if (!list.length && typeof body.subject === 'string' && body.subject.trim()) {
    list.push(normalizePaymentText(body.subject.slice(0, 4000)));
  }
  return list.filter(Boolean);
}

app.post('/api/shortcut/intake', requireShortcutToken, async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const textCandidates = extractIntakeCandidates(body);
  const text = textCandidates.join('\n\n').slice(0, 4000);
  const source = typeof body.source === 'string' ? body.source.trim().slice(0, 50) : '';
  const merchantInput = typeof body.merchant === 'string' ? body.merchant.trim().slice(0, 80) : '';
  const amountRaw = body.amount !== undefined && body.amount !== null && body.amount !== ''
    ? Number(String(body.amount).replace(/[^\d.-]/g, ''))
    : NaN;
  const amountAbs = Number.isFinite(amountRaw) ? Math.abs(amountRaw) : NaN;
  const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
  const mimeType = typeof body.mimeType === 'string' && /^image\/(png|jpeg|jpg|webp|heic)$/i.test(body.mimeType)
    ? body.mimeType
    : 'image/jpeg';

  if (Number.isFinite(amountRaw) && amountAbs === 0 && !text && !imageBase64) {
    return res.json({ ok: true, ignored: true, reason: '零元入閘／無收費交易，已自動略過。' });
  }

  let parsed = null;
  let textParsed = null;
  // When Shortcuts sends multiple emails at once (e.g. PayMe top-up + PayMe payment), prefer the real payment over ignored top-up
  for (const cand of textCandidates) {
    const p = parseHkPaymentText(cand, source);
    if (p && !p.ignore) {
      textParsed = p;
      break;
    }
    if (p && !textParsed) textParsed = p;
  }
  if (!textParsed && textCandidates.length > 1 && text) {
    textParsed = parseHkPaymentText(text, source);
  }
  const hasAmountRaw = Number.isFinite(amountAbs) && amountAbs > 0;
  let overrideReason = '';

  // Priority 1: Direct structured Apple Pay / Octopus fields — unless text contains an explicit contradicting amount
  if (hasAmountRaw) {
    const roundedRaw = Math.round(amountAbs * 100) / 100;
    if (textParsed && !textParsed.ignore && textParsed.amountExplicit && textParsed.amount > 0 && Math.abs(textParsed.amount - roundedRaw) >= 0.01) {
      parsed = textParsed;
      overrideReason = `text_explicit_overrode_amount(${roundedRaw}->${textParsed.amount})`;
    } else {
      parsed = {
        amount: roundedRaw,
        merchant: cleanHkMerchant(merchantInput, 'Apple Pay / 八達通消費'),
        source: source || 'iOS 捷徑（Apple Pay／八達通）',
        raw: text || `${merchantInput || '消費'} HK$${roundedRaw}`,
        refund: false,
      };
    }
  }

  // Priority 2: Text parsing (Bank SMS / Apple Mail / Octopus / AlipayHK / PayMe)
  if (!parsed && textParsed) {
    parsed = textParsed;
  }

  if (parsed && !parsed.ignore) {
    console.log('[shortcut/intake]', {
      source: parsed.source,
      amount: parsed.amount,
      hasAmountRaw,
      amountExplicit: Boolean(parsed.amountExplicit),
      overrideReason: overrideReason || 'none',
    });
  } else if (!parsed && text) {
    console.warn('[shortcut/intake] unparsed text preview:', text.slice(0, 160));
  }

  // Priority 3: Optional receipt/notification screenshot OCR via Gemini
  if (!parsed && imageBase64 && imageBase64.length < 3_500_000) {
    const ai = getGeminiClient();
    if (ai) {
      try {
        const cleanB64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
        const ocrSchema = {
          type: 'object',
          properties: {
            amount: { type: 'number' },
            merchant: { type: 'string' },
            source: { type: 'string' },
            refund: { type: 'boolean' },
          },
          required: ['amount', 'merchant', 'source', 'refund'],
        };
        const interaction = await runGeminiInteraction(ai, {
          model: 'gemini-helium',
          input: [
            { type: 'text', text: '從呢張香港付款通知或收據截圖提取港幣金額（數字）、商戶名稱、付款來源（如八達通／AlipayHK／PayMe／銀行卡）同是否退款。輸出嚴格 JSON。' },
            { type: 'image', data: cleanB64, mime_type: mimeType },
          ],
          response_format: { type: 'text', mime_type: 'application/json', schema: ocrSchema },
          generation_config: { thinking_level: 'low' },
          store: false,
        }, 25000);
        const j = parseGeminiJson(interaction?.output_text || '{}');
        if (typeof j?.amount === 'number' && Number.isFinite(j.amount) && j.amount > 0) {
          parsed = {
            amount: Math.round(j.amount * 100) / 100,
            merchant: String(j.merchant || '截圖商戶').slice(0, 60),
            source: source || String(j.source || '截圖 OCR').slice(0, 40),
            raw: text || 'iOS 捷徑截圖自動識別',
            refund: Boolean(j.refund),
          };
        }
      } catch (err) {
        console.error('Shortcut OCR error:', err?.message || err);
      }
    }
  }

  if (!parsed) {
    return res.status(400).json({ error: '認唔到金額，請檢查捷徑傳入嘅金額或通知文字。' });
  }
  if (parsed.ignore) {
    return res.json({ ok: true, ignored: true, message: parsed.ignoreReason || '內部轉帳或沒有收費，已略過。' });
  }

  const pending = readRuntimeJson('pending.json', { drafts: [], health: {}, recentFingerprints: [] });
  if (!Array.isArray(pending.drafts)) pending.drafts = [];
  if (!Array.isArray(pending.recentFingerprints)) pending.recentFingerprints = [];

  const detectProvider = (src, rawTxt) => {
    const s = `${src || ''} ${rawTxt || ''}`;
    if (/PayMe/i.test(s)) return 'payme';
    if (/AlipayHK|支付寶香港/i.test(s)) return 'alipayhk';
    if (/轉數快|\bFPS\b|Faster Payment/i.test(s)) return 'fps';
    if (/八達通|Octopus/i.test(s)) return 'octopus';
    return 'other';
  };
  const isGenericMerchant = (m) =>
    !m || /^(PayMe 消費|PayMe 收款|AlipayHK 消費|轉數快付款|轉數快收款|八達通消費|Apple Pay \/ 八達通消費|未識別商戶|.+簽帳|.+轉賬)$/.test(String(m).trim());

  const now = Date.now();
  const DEDUP_WINDOW_MS = 20 * 60 * 1000;
  const incomingProvider = detectProvider(parsed.source, parsed.raw);
  const incomingRefund = Boolean(parsed.refund);
  const incomingKind = parsed.kind || (incomingRefund ? 'refund' : 'expense');

  const isSameTxn = (x) => {
    if (!x || x.amount !== parsed.amount) return false;
    if (Boolean(x.refund) !== incomingRefund) return false;
    if ((x.kind || (x.refund ? 'refund' : 'expense')) !== incomingKind) return false;
    if (Math.abs(now - (x.at || 0)) >= DEDUP_WINDOW_MS) return false;
    const prevProvider = x.provider || detectProvider(x.source, x.raw);
    if (incomingProvider !== 'other' && prevProvider === incomingProvider) return true;
    return String(x.merchant || '').trim().toLowerCase() === String(parsed.merchant || '').trim().toLowerCase();
  };

  // 1) Check currently queued drafts first (and enrich merchant if Gmail arrives with fuller merchant name)
  const existingDraft = pending.drafts.find(isSameTxn);
  if (existingDraft) {
    if (isGenericMerchant(existingDraft.merchant) && !isGenericMerchant(parsed.merchant)) {
      existingDraft.merchant = parsed.merchant;
      writeRuntimeJson('pending.json', pending);
    }
    return res.json({
      ok: true,
      deduplicated: true,
      draft: existingDraft,
      queuedCount: pending.drafts.length,
      message: '同筆交易已有記錄（SMS／Gmail 自動防重複合併）。',
    });
  }

  // 2) Check recently pulled fingerprints (covers case where SMS was already opened in app before Gmail arrives)
  pending.recentFingerprints = pending.recentFingerprints.filter(
    (fp) => fp && now - (fp.at || 0) < 24 * 60 * 60 * 1000
  );
  if (pending.recentFingerprints.some(isSameTxn)) {
    return res.json({
      ok: true,
      deduplicated: true,
      queuedCount: pending.drafts.length,
      message: '同筆交易剛剛已匯入 OneCorp，已自動略過重複通知。',
    });
  }

  const draft = {
    id: now + Math.floor(Math.random() * 1000),
    amount: parsed.amount,
    merchant: parsed.merchant,
    source: parsed.source,
    kind: incomingKind,
    raw: parsed.raw,
    refund: incomingRefund,
    at: now,
    status: incomingRefund ? '退款待確認' : incomingKind === 'income' ? '收入待確認' : '待確認',
  };

  pending.drafts.unshift(draft);
  pending.drafts = pending.drafts.slice(0, 100);
  pending.recentFingerprints.unshift({
    amount: parsed.amount,
    provider: incomingProvider,
    merchant: parsed.merchant,
    kind: incomingKind,
    refund: incomingRefund,
    at: now,
  });
  pending.recentFingerprints = pending.recentFingerprints.slice(0, 100);
  writeRuntimeJson('pending.json', pending);

  // Best-effort notification to iPhone Notification Center
  dispatchWebPush({
    title: incomingKind === 'income' ? 'Marcus 新收入／回水草稿（等你確認）' : 'Marcus 新記帳草稿（等你確認）',
    body: `${incomingKind === 'income' ? '+' : '-'}HK$${draft.amount.toFixed(2)}｜${draft.merchant}（${draft.source}）`,
    url: '/?view=tools&tool=money',
  }).catch(() => {});

  return res.json({ ok: true, draft, queuedCount: pending.drafts.length });
});

app.post('/api/health/sync', requireShortcutToken, (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const hkNow = new Date(Date.now() + 8 * 3600 * 1000);
  const defaultDate = hkNow.toISOString().slice(0, 10);
  const dateStr = typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date.trim())
    ? body.date.trim()
    : defaultDate;

  const parseHealthNums = (v) => {
    if (v === null || v === undefined || v === '') return [];
    const rawList = Array.isArray(v)
      ? v
      : String(v).split(/[\r\n,;，；|]+/);
    const nums = [];
    for (const part of rawList) {
      const cleaned = String(part ?? '').replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
      if (!cleaned) continue;
      const n = Number(cleaned[0]);
      if (Number.isFinite(n) && n >= 0) nums.push(n);
    }
    return nums;
  };
  const sumField = (v, max) => {
    const nums = parseHealthNums(v);
    if (!nums.length) return null;
    const total = nums.reduce((a, b) => a + b, 0);
    return Number.isFinite(total) && total >= 0 && total <= max ? Math.round(total * 10) / 10 : null;
  };
  const latestField = (v, max) => {
    const nums = parseHealthNums(v);
    if (!nums.length) return null;
    const val = nums[nums.length - 1];
    return Number.isFinite(val) && val >= 0 && val <= max ? Math.round(val * 10) / 10 : null;
  };

  const entry = {
    date: dateStr,
    steps: sumField(body.steps, 200000),
    activeKcal: sumField(body.activeKcal ?? body.kcal, 20000),
    weightKg: latestField(body.weightKg ?? body.weight, 300),
    sleepHours: latestField(body.sleepHours ?? body.sleep, 24),
    workoutMinutes: sumField(body.workoutMinutes ?? body.workout, 1440),
    workoutType: typeof body.workoutType === 'string' ? body.workoutType.trim().slice(0, 40) : '',
    syncedAt: new Date().toLocaleString('zh-HK', { timeZone: 'Asia/Hong_Kong' }),
  };

  const hasAnyMetric =
    entry.steps !== null ||
    entry.activeKcal !== null ||
    entry.weightKg !== null ||
    entry.sleepHours !== null ||
    entry.workoutMinutes !== null ||
    Boolean(entry.workoutType);
  if (!hasAnyMetric) {
    return res.json({
      ok: true,
      ignored: true,
      date: dateStr,
      message: '未收到有效健康數值（如 iPhone 當時鎖咗機，Apple Health 會受私隱保護而讀唔到數）。',
    });
  }

  const pending = readRuntimeJson('pending.json', { drafts: [], health: {} });
  if (!pending.health || typeof pending.health !== 'object') pending.health = {};
  const prev = pending.health[dateStr] || {};
  pending.health[dateStr] = {
    date: dateStr,
    steps: entry.steps ?? prev.steps ?? null,
    activeKcal: entry.activeKcal ?? prev.activeKcal ?? null,
    weightKg: entry.weightKg ?? prev.weightKg ?? null,
    sleepHours: entry.sleepHours ?? prev.sleepHours ?? null,
    workoutMinutes: entry.workoutMinutes ?? prev.workoutMinutes ?? null,
    workoutType: entry.workoutType || prev.workoutType || '',
    syncedAt: entry.syncedAt,
  };

  const keys = Object.keys(pending.health).sort().slice(-90);
  const trimmed = {};
  for (const k of keys) trimmed[k] = pending.health[k];
  pending.health = trimmed;
  writeRuntimeJson('pending.json', pending);

  return res.json({ ok: true, date: dateStr, entry: pending.health[dateStr] });
});

app.get('/api/shortcut/pending', requireFirebaseAuth, (req, res) => {
  const pending = readRuntimeJson('pending.json', { drafts: [], health: {} });
  const actStore = readRuntimeJson('agent_activity.json', { items: [], lastHeartbeatAt: null });
  return res.json({
    drafts: Array.isArray(pending.drafts) ? pending.drafts : [],
    health: pending.health && typeof pending.health === 'object' ? pending.health : {},
    paperPortfolio: pending.paperPortfolio && typeof pending.paperPortfolio === 'object' ? pending.paperPortfolio : null,
    autonomousTasks: Array.isArray(pending.autonomousTasks) ? pending.autonomousTasks : [],
    activityFeed: Array.isArray(pending.activityFeed) ? pending.activityFeed : [],
    recentActivity: Array.isArray(actStore.items) ? actStore.items.slice(0, 25) : [],
    lastHeartbeatAt: actStore.lastHeartbeatAt || null,
  });
});

app.post('/api/shortcut/ack', requireFirebaseAuth, (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const draftIds = new Set(Array.isArray(body.draftIds) ? body.draftIds.map(String) : []);
  const healthDates = new Set(Array.isArray(body.healthDates) ? body.healthDates.map(String) : []);
  const taskIds = new Set(Array.isArray(body.taskIds) ? body.taskIds.map(String) : []);
  const activityIds = new Set(Array.isArray(body.activityIds) ? body.activityIds.map(String) : []);

  const pending = readRuntimeJson('pending.json', { drafts: [], health: {} });
  if (Array.isArray(pending.drafts) && draftIds.size) {
    pending.drafts = pending.drafts.filter((d) => !draftIds.has(String(d.id)));
  }
  if (pending.health && typeof pending.health === 'object' && healthDates.size) {
    for (const dt of healthDates) {
      delete pending.health[dt];
    }
  }
  if (body.ackPaper && pending.paperPortfolio) {
    delete pending.paperPortfolio;
  }
  if (Array.isArray(pending.autonomousTasks) && taskIds.size) {
    pending.autonomousTasks = pending.autonomousTasks.filter((t) => !taskIds.has(String(t.id)));
  }
  if (Array.isArray(pending.activityFeed) && activityIds.size) {
    pending.activityFeed = pending.activityFeed.filter((a) => !activityIds.has(String(a.id)));
  }
  writeRuntimeJson('pending.json', pending);
  return res.json({ ok: true });
});

/* ---- 4b. Gmail Read-Only Payment Receipt Scanner (Client-Side OAuth Token, Never Stored) ---- */
function decodeGmailBase64Url(str) {
  const s = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  if (!s) return '';
  try {
    return Buffer.from(s, 'base64').toString('utf8');
  } catch {
    return '';
  }
}

function stripEmailHtml(html) {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|tr|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractGmailPlainBody(payload) {
  if (!payload || typeof payload !== 'object') return '';
  let plain = '';
  let html = '';
  const walk = (part) => {
    if (!part || typeof part !== 'object') return;
    const mime = String(part.mimeType || '').toLowerCase();
    if (part.body && part.body.data) {
      if (mime === 'text/plain' && !plain) {
        plain = decodeGmailBase64Url(part.body.data);
      } else if (mime === 'text/html' && !html) {
        html = decodeGmailBase64Url(part.body.data);
      }
    }
    if (Array.isArray(part.parts)) {
      for (const child of part.parts) walk(child);
    }
  };
  walk(payload);
  const chosen = plain.trim() || stripEmailHtml(html);
  return chosen.slice(0, 3500);
}

app.post('/api/gmail/sync-payments', requireFirebaseAuth, async (req, res) => {
  const gmailToken = String(req.headers['x-gmail-access-token'] || '').trim();
  if (!gmailToken) {
    return res.status(401).json({
      ok: false,
      reauth: true,
      error: '未連接 Gmail 唯讀授權，請先撳「連接 Gmail」。',
    });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const days = Math.max(1, Math.min(30, Number(body.days) || 14));
  const maxMessages = Math.max(5, Math.min(30, Number(body.maxResults) || 25));
  const knownIds = new Set(Array.isArray(body.knownGmailIds) ? body.knownGmailIds.map(String) : []);

  // Strictly scoped read-only search query targeting Hong Kong payment / banking alerts only
  const query = [
    `newer_than:${days}d`,
    '(from:payme OR from:hsbc OR from:hangseng OR from:bochk OR from:alipay OR from:octopus OR from:sc.com OR from:citibank OR from:mox OR from:za.group OR from:dbs OR subject:("你已付款" OR "你已向" OR "過數" OR "付款通知" OR "交易通知" OR "PayMe" OR "AlipayHK" OR "轉數快" OR "FPS" OR "Octopus"))',
    '-category:promotions',
    '-category:social',
  ].join(' ');

  try {
    const listUrl = `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${maxMessages}&q=${encodeURIComponent(query)}`;
    const listRes = await fetch(listUrl, {
      headers: { Authorization: `Bearer ${gmailToken}` },
      signal: AbortSignal.timeout(12000),
    });

    if (listRes.status === 401 || listRes.status === 403) {
      return res.status(401).json({
        ok: false,
        reauth: true,
        error: 'Gmail 授權已過期或未授權唯讀權限，請重新撳「連接 Gmail」。',
      });
    }
    if (!listRes.ok) {
      const errTxt = await listRes.text().catch(() => '');
      return res.status(502).json({
        ok: false,
        error: `讀取 Gmail 失敗（${listRes.status}）${errTxt ? '：' + errTxt.slice(0, 120) : ''}`,
      });
    }

    const listData = await listRes.json().catch(() => ({}));
    const msgRefs = Array.isArray(listData.messages) ? listData.messages : [];
    if (!msgRefs.length) {
      return res.json({
        ok: true,
        scanned: 0,
        skippedKnown: 0,
        skippedTopups: 0,
        skippedNonPayment: 0,
        items: [],
      });
    }

    const toFetch = [];
    let skippedKnown = 0;
    for (const m of msgRefs) {
      const mid = String(m?.id || '');
      if (!mid) continue;
      if (knownIds.has(mid)) {
        skippedKnown++;
        continue;
      }
      toFetch.push(mid);
    }

    const items = [];
    let skippedTopups = 0;
    let skippedNonPayment = 0;

    // Fetch up to 18 new payment-candidate emails in small concurrent batches
    const batchSize = 6;
    const limited = toFetch.slice(0, 18);
    for (let i = 0; i < limited.length; i += batchSize) {
      const chunk = limited.slice(i, i + batchSize);
      const fetched = await Promise.allSettled(
        chunk.map(async (mid) => {
          const msgRes = await fetch(
            `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(mid)}?format=full`,
            {
              headers: { Authorization: `Bearer ${gmailToken}` },
              signal: AbortSignal.timeout(10000),
            }
          );
          if (!msgRes.ok) return null;
          return msgRes.json().catch(() => null);
        })
      );

      for (const r of fetched) {
        if (r.status !== 'fulfilled' || !r.value) continue;
        const msg = r.value;
        const headers = Array.isArray(msg?.payload?.headers) ? msg.payload.headers : [];
        const getHdr = (name) => {
          const hit = headers.find((h) => String(h?.name || '').toLowerCase() === name.toLowerCase());
          return String(hit?.value || '').trim();
        };
        const subject = getHdr('Subject');
        const from = getHdr('From');
        const snippet = String(msg.snippet || '').trim();
        const bodyText = extractGmailPlainBody(msg.payload);
        const combined = [from, subject, bodyText || snippet].filter(Boolean).join('\n').slice(0, 3200);
        if (!combined) {
          skippedNonPayment++;
          continue;
        }

        const isPayMeSender = /payme/i.test(from) || /payme/i.test(subject);
        const isAlipaySender = /alipay/i.test(from) || /alipayhk/i.test(subject);
        const isOctopusSender = /octopus|八達通/i.test(from) || /octopus|八達通/i.test(subject);
        const srcHint = isPayMeSender
          ? 'PayMe (Gmail)'
          : isAlipaySender
            ? 'AlipayHK (Gmail)'
            : isOctopusSender
              ? '八達通 (Gmail)'
              : 'Gmail 付款';

        const parsed = parseHkPaymentText(combined, srcHint);
        if (!parsed) {
          skippedNonPayment++;
          continue;
        }
        if (parsed.ignore) {
          skippedTopups++;
          continue;
        }
        if (!(parsed.amount > 0)) {
          skippedNonPayment++;
          continue;
        }

        const atMs = Number(msg.internalDate) || Date.now();
        const kind = parsed.refund ? 'refund' : (parsed.kind === 'income' ? 'income' : 'expense');
        items.push({
          id: `gm-${msg.id}`,
          gmailMsgId: String(msg.id),
          amount: Math.round(Number(parsed.amount) * 100) / 100,
          merchant: String(parsed.merchant || 'Gmail 付款').slice(0, 60),
          source: String(parsed.source || srcHint).slice(0, 36),
          kind,
          refund: Boolean(parsed.refund),
          at: atMs,
          status: parsed.refund ? '退款待確認' : kind === 'income' ? '收入待確認' : 'Gmail 待確認',
          raw: `${subject}${snippet ? '｜' + snippet : ''}`.slice(0, 260),
        });
      }
    }

    items.sort((a, b) => (b.at || 0) - (a.at || 0));
    return res.json({
      ok: true,
      scanned: limited.length,
      skippedKnown,
      skippedTopups,
      skippedNonPayment,
      items,
    });
  } catch (err) {
    console.error('Gmail sync-payments error:', err?.message || err);
    return res.status(500).json({
      ok: false,
      error: `掃描 Gmail 失敗：${err?.message || '請稍後再試'}`,
    });
  }
});

/* ---- 5. Web Push Notifications + Free Cron Wake Endpoint ---- */
app.get('/api/push/vapid-public-key', requireFirebaseAuth, (req, res) => {
  const publicKey = configureWebPush();
  return res.json({ publicKey });
});

app.post('/api/push/subscribe', requireFirebaseAuth, (req, res) => {
  const sub = req.body?.subscription;
  if (
    !sub ||
    typeof sub.endpoint !== 'string' ||
    !sub.endpoint.startsWith('https://') ||
    typeof sub.keys?.p256dh !== 'string' ||
    typeof sub.keys?.auth !== 'string'
  ) {
    return res.status(400).json({ error: '推送訂閱資料無效。' });
  }

  const data = readRuntimeJson('push.json', { subscriptions: [] });
  const list = Array.isArray(data.subscriptions) ? data.subscriptions : [];
  const filtered = list.filter((s) => s && s.endpoint !== sub.endpoint);
  filtered.unshift({
    endpoint: sub.endpoint.slice(0, 1000),
    expirationTime: sub.expirationTime ?? null,
    keys: {
      p256dh: sub.keys.p256dh.slice(0, 300),
      auth: sub.keys.auth.slice(0, 200),
    },
    addedAt: new Date().toISOString(),
  });
  writeRuntimeJson('push.json', { subscriptions: filtered.slice(0, 10) });
  return res.json({ ok: true, count: Math.min(filtered.length, 10) });
});

app.delete('/api/push/subscribe', requireFirebaseAuth, (req, res) => {
  const endpoint = String(req.body?.endpoint || '');
  const data = readRuntimeJson('push.json', { subscriptions: [] });
  const list = Array.isArray(data.subscriptions) ? data.subscriptions : [];
  const next = endpoint ? list.filter((s) => s && s.endpoint !== endpoint) : [];
  writeRuntimeJson('push.json', { subscriptions: next });
  return res.json({ ok: true, count: next.length });
});

app.post('/api/push/test', requireFirebaseAuth, async (req, res) => {
  const result = await dispatchWebPush({
    title: 'OneCorp 通知中心測試',
    body: 'Claire：老闆，手機通知中心已經連好！行事曆同每日工作提醒會直接彈喺度。',
    url: '/?view=tools&tool=calendar',
  });
  if (result.total === 0) {
    return res.status(400).json({ error: '呢部裝置仲未開啟通知訂閱，請先撳「開啟通知中心提醒」。' });
  }
  if (result.sent === 0) {
    return res.status(502).json({
      error: `手機推送未送達（${result.lastError || '推送伺服器拒絕'}）。請再撳一次「開啟通知中心提醒」重新配對。`,
    });
  }
  return res.json({ ok: true, ...result });
});

app.post('/api/push/send', requireFirebaseAuth, async (req, res) => {
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const title = String(b.title || 'OneCorp 同事提醒').trim().slice(0, 80);
  const body = String(b.body || '老闆，同事推送咗最新提醒俾你！').trim().slice(0, 220);
  const url = typeof b.url === 'string' && b.url.startsWith('/') ? b.url.slice(0, 120) : '/';
  const delayMinutes = Math.max(0, Math.min(720, Math.round(Number(b.delayMinutes) || 0)));
  if (delayMinutes > 0) {
    const sched = scheduleOneShotPush({ title, body, url, delayMinutes });
    return res.json({ ok: true, scheduled: true, ...sched });
  }
  const result = await dispatchWebPush({ title, body, url });
  if (result.total === 0) {
    return res.status(400).json({ error: '呢部裝置仲未開啟通知訂閱，請先開啟通知中心提醒。' });
  }
  if (result.sent === 0) {
    return res.status(502).json({
      error: `手機推送未送達（${result.lastError || '推送伺服器拒絕'}）。`,
    });
  }
  return res.json({ ok: true, ...result });
});

/* ---- 5b. Hong Kong Real-Time Bus ETA (KMB/LWB & Citybus Official Open Data, Zero API Key) ---- */
const KMB_BASE = 'https://data.etabus.gov.hk/v1/transport/kmb';
const CTB_BASE = 'https://rt.data.gov.hk/v2/transport/citybus';
let kmbStopMapCache = { map: null, fetchedAt: 0 };
const ctbStopNameCache = new Map();

function sanitizeBusRoute(raw) {
  const r = String(raw || '').trim().toUpperCase();
  return /^[A-Z0-9]{1,8}$/.test(r) ? r : '';
}

function sanitizeStopId(raw) {
  const s = String(raw || '').trim();
  return /^[A-Za-z0-9]{4,32}$/.test(s) ? s : '';
}

function sanitizeBusDir(raw) {
  const d = String(raw || '').trim().toLowerCase();
  if (d === 'inbound' || d === 'i') return 'inbound';
  if (d === 'outbound' || d === 'o') return 'outbound';
  return '';
}

async function fetchJsonSafe(url, timeoutMs = 8000) {
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) return null;
  return res.json().catch(() => null);
}

async function getKmbStopMap() {
  const now = Date.now();
  if (kmbStopMapCache.map && now - kmbStopMapCache.fetchedAt < 12 * 3600 * 1000) {
    return kmbStopMapCache.map;
  }
  const data = await fetchJsonSafe(`${KMB_BASE}/stop`, 10000);
  if (Array.isArray(data?.data) && data.data.length > 0) {
    const map = new Map();
    for (const s of data.data) {
      if (s?.stop) {
        const lat = Number(s.lat);
        const lng = Number(s.long);
        map.set(String(s.stop), {
          nameTc: String(s.name_tc || s.name_en || s.stop),
          nameEn: String(s.name_en || ''),
          lat: Number.isFinite(lat) ? lat : null,
          lng: Number.isFinite(lng) ? lng : null,
        });
      }
    }
    kmbStopMapCache = { map, fetchedAt: now };
    return map;
  }
  return kmbStopMapCache.map || new Map();
}

async function getCtbStopName(stopId) {
  const cached = ctbStopNameCache.get(stopId);
  if (cached && Date.now() - cached.at < 24 * 3600 * 1000) return cached.info;
  const data = await fetchJsonSafe(`${CTB_BASE}/stop/${encodeURIComponent(stopId)}`, 7000);
  const lat = Number(data?.data?.lat);
  const lng = Number(data?.data?.long);
  const info = {
    nameTc: String(data?.data?.name_tc || data?.data?.name_en || stopId),
    nameEn: String(data?.data?.name_en || ''),
    lat: Number.isFinite(lat) ? lat : null,
    lng: Number.isFinite(lng) ? lng : null,
  };
  ctbStopNameCache.set(stopId, { info, at: Date.now() });
  return info;
}

async function fetchLiveBusEta({ company, route, direction, stopId, serviceType = '1', stopSeq = null }) {
  const co = String(company || '').toUpperCase();
  const cleanRoute = sanitizeBusRoute(route);
  const cleanStop = sanitizeStopId(stopId);
  const cleanDir = sanitizeBusDir(direction);
  const cleanSvc = /^[0-9]{1,3}$/.test(String(serviceType || '1')) ? String(serviceType || '1') : '1';
  if (!cleanRoute || !cleanStop || !cleanDir) {
    throw new Error('巴士路線、方向或車站資料無效。');
  }

  const targetDirChar = cleanDir === 'outbound' ? 'O' : 'I';
  let rawList = [];

  if (co === 'KMB') {
    const json = await fetchJsonSafe(
      `${KMB_BASE}/eta/${encodeURIComponent(cleanStop)}/${encodeURIComponent(cleanRoute)}/${encodeURIComponent(cleanSvc)}`,
      8000
    );
    rawList = Array.isArray(json?.data) ? json.data : [];
  } else if (co === 'CTB') {
    const json = await fetchJsonSafe(
      `${CTB_BASE}/eta/CTB/${encodeURIComponent(cleanStop)}/${encodeURIComponent(cleanRoute)}`,
      8000
    );
    rawList = Array.isArray(json?.data) ? json.data : [];
  } else {
    throw new Error('暫時只支援九巴／龍運（KMB）同城巴（CTB）。');
  }

  const nowMs = Date.now();
  let matched = rawList.filter((item) => {
    const dir = String(item?.dir || '').toUpperCase();
    return !dir || dir === targetDirChar;
  });
  if (stopSeq !== null && Number.isFinite(Number(stopSeq))) {
    const seqFiltered = matched.filter((item) => Number(item?.seq) === Number(stopSeq));
    if (seqFiltered.length > 0) matched = seqFiltered;
  }

  const arrivals = matched
    .filter((item) => item && typeof item.eta === 'string' && item.eta.trim())
    .map((item) => {
      const etaMs = Date.parse(item.eta);
      const mins = Number.isFinite(etaMs) ? Math.round((etaMs - nowMs) / 60000) : null;
      const hkTime = Number.isFinite(etaMs)
        ? new Date(etaMs).toLocaleTimeString('zh-HK', {
            timeZone: 'Asia/Hong_Kong',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          })
        : '';
      return {
        etaIso: item.eta,
        hkTime,
        mins,
        remark: String(item.rmk_tc || item.rmk_en || '').trim(),
        destName: String(item.dest_tc || item.dest_en || '').trim(),
      };
    })
    .filter((a) => a.mins !== null && a.mins >= -1 && a.mins <= 120)
    .sort((a, b) => a.mins - b.mins)
    .slice(0, 4);

  const remarks = matched
    .map((i) => String(i?.rmk_tc || '').trim())
    .filter(Boolean);

  return {
    company: co,
    route: cleanRoute,
    direction: cleanDir,
    stopId: cleanStop,
    arrivals,
    within30: arrivals.filter((a) => a.mins <= 30),
    remark: remarks[0] || '',
    checkedAt: new Date().toLocaleTimeString('zh-HK', {
      timeZone: 'Asia/Hong_Kong',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }),
  };
}

function buildBusPushMessage(alert, etaRes) {
  const walkMin = Math.max(0, Math.min(45, Number(alert.walkMinutes) || 5));
  const list30 = Array.isArray(etaRes?.within30) ? etaRes.within30 : [];
  const coLabel = alert.company === 'CTB' ? '城巴' : '九巴';
  const headerDest = alert.destName ? `往${alert.destName}` : '';

  if (list30.length === 0) {
    const nextAny = etaRes?.arrivals?.[0];
    const extra = nextAny
      ? `下一班約 ${nextAny.mins} 分鐘後（${nextAny.hkTime}）`
      : (etaRes?.remark || '未來 30 分鐘暫未有實時班次');
    return {
      hasBusWithin30: false,
      title: `Nathan 巴士提醒：${coLabel} ${alert.route} ${headerDest}`.trim(),
      body: `${alert.stopName}｜${extra}`,
      url: '/?view=tools&tool=trip',
    };
  }

  const fmtMin = (m) => (m <= 0 ? '即將到站' : `${m} 分鐘`);
  const minsSummary = list30.map((a) => `${fmtMin(a.mins)}(${a.hkTime})`).join('、');

  const catchable = list30.find((a) => a.mins >= walkMin);
  let advice = '';
  if (catchable) {
    const leaveIn = catchable.mins - walkMin;
    if (leaveIn <= 2) {
      advice = `行過去 ${walkMin} 分鐘，建議而家出發剛剛好！`;
    } else {
      advice = `行過去 ${walkMin} 分鐘，約 ${leaveIn} 分鐘後出發（趕 ${catchable.hkTime} 班車）`;
    }
  } else {
    advice = `最近班次得返 ${fmtMin(list30[0].mins)}，步行 ${walkMin} 分鐘可能較趕`;
  }

  return {
    hasBusWithin30: true,
    title: `Nathan 巴士：${alert.route} ${headerDest}（${fmtMin(list30[0].mins)}）`.trim(),
    body: `${alert.stopName}｜30分鐘內：${minsSummary}｜${advice}`,
    url: '/?view=tools&tool=trip',
  };
}

app.get('/api/bus/route-search', requireFirebaseAuth, async (req, res) => {
  const route = sanitizeBusRoute(req.query.route);
  const coFilter = String(req.query.company || 'ALL').toUpperCase();
  if (!route) {
    return res.status(400).json({ error: '請輸入有效香港巴士路線號碼（例：968、268X、101、A21）。' });
  }

  const results = [];
  const tasks = [];

  if (coFilter === 'ALL' || coFilter === 'KMB') {
    for (const dir of ['outbound', 'inbound']) {
      tasks.push(
        fetchJsonSafe(`${KMB_BASE}/route/${encodeURIComponent(route)}/${dir}/1`, 7000).then((j) => {
          const d = j?.data;
          if (d && d.route && (d.dest_tc || d.dest_en)) {
            results.push({
              company: 'KMB',
              companyLabel: '九巴／龍運',
              route: String(d.route),
              direction: dir,
              serviceType: String(d.service_type || '1'),
              origName: String(d.orig_tc || d.orig_en || ''),
              destName: String(d.dest_tc || d.dest_en || ''),
            });
          }
        }).catch(() => {})
      );
    }
  }

  if (coFilter === 'ALL' || coFilter === 'CTB') {
    tasks.push(
      fetchJsonSafe(`${CTB_BASE}/route/CTB/${encodeURIComponent(route)}`, 7000).then(async (j) => {
        const d = j?.data;
        if (!d || !d.route) return;
        const [outStops, inStops] = await Promise.all([
          fetchJsonSafe(`${CTB_BASE}/route-stop/CTB/${encodeURIComponent(route)}/outbound`, 7000).catch(() => null),
          fetchJsonSafe(`${CTB_BASE}/route-stop/CTB/${encodeURIComponent(route)}/inbound`, 7000).catch(() => null),
        ]);
        if (Array.isArray(outStops?.data) && outStops.data.length > 0) {
          results.push({
            company: 'CTB',
            companyLabel: '城巴',
            route: String(d.route),
            direction: 'outbound',
            serviceType: '1',
            origName: String(d.orig_tc || d.orig_en || ''),
            destName: String(d.dest_tc || d.dest_en || ''),
          });
        }
        if (Array.isArray(inStops?.data) && inStops.data.length > 0) {
          results.push({
            company: 'CTB',
            companyLabel: '城巴',
            route: String(d.route),
            direction: 'inbound',
            serviceType: '1',
            origName: String(d.dest_tc || d.dest_en || ''),
            destName: String(d.orig_tc || d.orig_en || ''),
          });
        }
      }).catch(() => {})
    );
  }

  await Promise.all(tasks);
  if (results.length === 0) {
    return res.status(404).json({ error: `搵唔到路線 ${route}（九巴／龍運／城巴），請檢查號碼再試。` });
  }
  return res.json({ route, directions: results });
});

app.get('/api/bus/stops', requireFirebaseAuth, async (req, res) => {
  const company = String(req.query.company || '').toUpperCase();
  const route = sanitizeBusRoute(req.query.route);
  const direction = sanitizeBusDir(req.query.direction);
  const serviceType = /^[0-9]{1,3}$/.test(String(req.query.serviceType || '1')) ? String(req.query.serviceType || '1') : '1';

  if (!route || !direction || (company !== 'KMB' && company !== 'CTB')) {
    return res.status(400).json({ error: '查詢車站參數不正確。' });
  }

  try {
    if (company === 'KMB') {
      const [rsJson, stopMap] = await Promise.all([
        fetchJsonSafe(`${KMB_BASE}/route-stop/${encodeURIComponent(route)}/${direction}/${encodeURIComponent(serviceType)}`, 8000),
        getKmbStopMap(),
      ]);
      const raw = Array.isArray(rsJson?.data) ? rsJson.data : [];
      const stops = raw.map((item) => {
        const id = String(item.stop || '');
        const info = stopMap.get(id);
        return {
          seq: Number(item.seq) || 0,
          stopId: id,
          nameTc: info?.nameTc || id,
          nameEn: info?.nameEn || '',
        };
      });
      return res.json({ company, route, direction, stops });
    }

    const rsJson = await fetchJsonSafe(`${CTB_BASE}/route-stop/CTB/${encodeURIComponent(route)}/${direction}`, 8000);
    const raw = Array.isArray(rsJson?.data) ? rsJson.data : [];
    const stops = [];
    const chunkSize = 8;
    for (let i = 0; i < raw.length; i += chunkSize) {
      const chunk = raw.slice(i, i + chunkSize);
      const resolved = await Promise.all(
        chunk.map(async (item) => {
          const id = String(item.stop || '');
          const info = await getCtbStopName(id).catch(() => ({ nameTc: id, nameEn: '' }));
          return {
            seq: Number(item.seq) || 0,
            stopId: id,
            nameTc: info.nameTc,
            nameEn: info.nameEn,
          };
        })
      );
      stops.push(...resolved);
    }
    return res.json({ company, route, direction, stops });
  } catch (err) {
    console.error('Bus stops lookup error:', err?.message || err);
    return res.status(502).json({ error: '讀取巴士站列表失敗，請稍後再試。' });
  }
});

app.get('/api/bus/eta', requireFirebaseAuth, async (req, res) => {
  try {
    const data = await fetchLiveBusEta({
      company: req.query.company,
      route: req.query.route,
      direction: req.query.direction,
      stopId: req.query.stopId,
      serviceType: req.query.serviceType || '1',
      stopSeq: req.query.stopSeq !== undefined && req.query.stopSeq !== '' ? Number(req.query.stopSeq) : null,
    });
    return res.json(data);
  } catch (err) {
    return res.status(400).json({ error: err instanceof Error ? err.message : '查詢實時到站失敗。' });
  }
});

app.post('/api/bus/test-push', requireFirebaseAuth, async (req, res) => {
  const alert = req.body && typeof req.body === 'object' ? req.body : {};
  try {
    const etaRes = await fetchLiveBusEta({
      company: alert.company,
      route: alert.route,
      direction: alert.direction,
      stopId: alert.stopId,
      serviceType: alert.serviceType || '1',
      stopSeq: alert.stopSeq ?? null,
    });
    const msg = buildBusPushMessage(alert, etaRes);
    const pushResult = await dispatchWebPush({
      title: msg.title,
      body: msg.body,
      url: msg.url,
    });
    if (pushResult.total === 0) {
      return res.status(400).json({
        error: '呢部裝置仲未開啟通知訂閱，請先去「行事曆」撳「開啟通知中心提醒」。',
        preview: msg,
        eta: etaRes,
      });
    }
    if (pushResult.sent === 0) {
      return res.status(502).json({
        error: `巴士推送未送達（${pushResult.lastError || '推送伺服器拒絕'}），請去「行事曆」重新撳一次「開啟通知中心提醒」。`,
        preview: msg,
        eta: etaRes,
      });
    }
    return res.json({ ok: true, preview: msg, eta: etaRes, push: pushResult });
  } catch (err) {
    return res.status(400).json({ error: err instanceof Error ? err.message : '測試巴士推送失敗。' });
  }
});

app.post('/api/push/sync-reminders', requireFirebaseAuth, async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const rawEvents = Array.isArray(body.calendar) ? body.calendar : null;
  const rawDuties = Array.isArray(body.duties) ? body.duties : null;
  const rawCommute = Array.isArray(body.commuteAlerts) ? body.commuteAlerts : null;

  const existing = readRuntimeJson('reminders.json', { events: [], duties: [], commuteAlerts: [], sent: {} });

  const events = rawEvents
    ? rawEvents
        .filter((e) => e && typeof e.title === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(String(e.date || '')))
        .slice(0, 300)
        .map((e) => ({
          id: String(e.id || `${e.date}-${e.time || '09:00'}`).slice(0, 64),
          title: e.title.trim().slice(0, 120),
          date: String(e.date).slice(0, 10),
          time: /^\d{2}:\d{2}$/.test(String(e.time || '')) ? String(e.time) : '09:00',
          location: String(e.location || '').trim().slice(0, 120),
          remindBefore: Number.isFinite(Number(e.remindBefore)) ? Math.max(-1, Math.min(1440, Number(e.remindBefore))) : 15,
        }))
    : (Array.isArray(existing.events) ? existing.events : []);

  const duties = rawDuties
    ? rawDuties
        .filter((d) => d && typeof d.id === 'string')
        .slice(0, 20)
        .map((d) => ({
          id: d.id.slice(0, 30),
          on: Boolean(d.on),
          schedule: String(d.schedule || '').slice(0, 60),
        }))
    : (Array.isArray(existing.duties) ? existing.duties : []);

  const commuteAlerts = rawCommute
    ? rawCommute
        .filter((a) => a && sanitizeBusRoute(a.route) && sanitizeStopId(a.stopId) && sanitizeBusDir(a.direction))
        .slice(0, 20)
        .map((a) => ({
          id: String(a.id || `${a.company}-${a.route}-${a.stopId}`).slice(0, 64),
          enabled: a.enabled !== false,
          label: String(a.label || '常搭巴士').trim().slice(0, 50),
          tripType: ['morning', 'evening', 'custom'].includes(String(a.tripType || ''))
            ? String(a.tripType)
            : (/上班|返工|出門|朝早|晨早/.test(String(a.label || '')) || (Number(String(a.offWorkTime || '17:30').slice(0, 2)) < 12)
                ? 'morning'
                : (/放工|收工|下班|返屋企/.test(String(a.label || '')) || (Number(String(a.offWorkTime || '17:30').slice(0, 2)) >= 16) ? 'evening' : 'custom')),
          company: String(a.company || 'KMB').toUpperCase() === 'CTB' ? 'CTB' : 'KMB',
          route: sanitizeBusRoute(a.route),
          direction: sanitizeBusDir(a.direction),
          serviceType: /^[0-9]{1,3}$/.test(String(a.serviceType || '1')) ? String(a.serviceType || '1') : '1',
          destName: String(a.destName || '').trim().slice(0, 80),
          stopId: sanitizeStopId(a.stopId),
          stopSeq: Number.isFinite(Number(a.stopSeq)) ? Number(a.stopSeq) : null,
          stopName: String(a.stopName || '').trim().slice(0, 80),
          offWorkTime: /^\d{2}:\d{2}$/.test(String(a.offWorkTime || '')) ? String(a.offWorkTime) : '17:30',
          windowMode: ['before', 'after', 'around'].includes(String(a.windowMode || '')) ? String(a.windowMode) : 'before',
          windowBeforeMin: Number.isFinite(Number(a.windowBeforeMin)) ? Math.max(10, Math.min(120, Number(a.windowBeforeMin))) : 30,
          walkMinutes: Number.isFinite(Number(a.walkMinutes)) ? Math.max(0, Math.min(45, Number(a.walkMinutes))) : 6,
          notifyGapMin: Number.isFinite(Number(a.notifyGapMin)) ? Math.max(3, Math.min(30, Number(a.notifyGapMin))) : 10,
          onlyDate: /^\d{4}-\d{2}-\d{2}$/.test(String(a.onlyDate || '')) ? String(a.onlyDate) : '',
          days: Array.isArray(a.days)
            ? a.days.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)
            : [1, 2, 3, 4, 5],
        }))
    : (Array.isArray(existing.commuteAlerts) ? existing.commuteAlerts : []);

  // Repair already-inconsistent records (label names a different stop than
  // stopName, e.g. label 利源東街 / stopName 文華里): resolve label stop
  // against the official list and move stopId/stopSeq/stopName together.
  for (let i = 0; i < commuteAlerts.length; i++) {
    const a = commuteAlerts[i];
    if (isStopConsistent(a)) continue;
    const want = requestedStopKeyword({}, '', a);
    if (!want) continue;
    const r = await liveLookupBusEta({
      route: a.route, stopKeyword: want, directionHint: a.destName || '',
      fullPrompt: `往${a.destName || ''} ${want}上車`,
    }).catch(() => null);
    if (r?.resolved?.stopId && r.resolved.stopName) {
      commuteAlerts[i] = applyResolvedStop(a, r.resolved);
    } else if (a.stopName) {
      commuteAlerts[i] = { ...a, label: String(a.label || '').split(want).join(a.stopName) };
    }
  }

  const rawWatchSyms = Array.isArray(body.watchSymbols) ? body.watchSymbols : null;
  const watchSymbols = rawWatchSyms
    ? Array.from(
        new Set(
          rawWatchSyms
            .map((s) => String(s || '').trim().toUpperCase())
            .filter((s) => /^[A-Z0-9.\-]{1,12}$/.test(s))
        )
      ).slice(0, 20)
    : (Array.isArray(existing.watchSymbols) ? existing.watchSymbols : []);

  const existingPaper = existing.paperPortfolio && typeof existing.paperPortfolio === 'object'
    ? sanitizePaperPortfolio(existing.paperPortfolio)
    : null;
  const incomingPaper = body.paperPortfolio && typeof body.paperPortfolio === 'object'
    ? sanitizePaperPortfolio(body.paperPortfolio)
    : null;
  const { merged: paperPortfolio, serverNewer: serverPaperNewer } = mergePaperPortfoliosSafe(
    existingPaper,
    incomingPaper,
    Boolean(body.forceResetPaper)
  );

  const rawMb = body.morningBriefing && typeof body.morningBriefing === 'object' ? body.morningBriefing : null;
  const morningBriefing = rawMb
    ? {
        enabled: rawMb.enabled !== false,
        time: /^\d{2}:\d{2}$/.test(String(rawMb.time || '')) ? String(rawMb.time) : '08:00',
      }
    : (existing.morningBriefing && typeof existing.morningBriefing === 'object'
        ? existing.morningBriefing
        : { enabled: true, time: '08:00' });

  const rawBudget = body.budgetStats && typeof body.budgetStats === 'object' ? body.budgetStats : null;
  const budgetStats = rawBudget
    ? {
        month: String(rawBudget.month || '').slice(0, 10),
        spend: Math.max(0, Math.round((Number(rawBudget.spend) || 0) * 100) / 100),
        income: Math.max(0, Math.round((Number(rawBudget.income) || 0) * 100) / 100),
        budget: Math.max(0, Math.round((Number(rawBudget.budget) || 0) * 100) / 100),
      }
    : (existing.budgetStats && typeof existing.budgetStats === 'object' ? existing.budgetStats : null);

  const rawPriceAlerts = Array.isArray(body.priceAlerts) ? body.priceAlerts : null;
  const numPos = (v) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? Math.round(n * 10000) / 10000 : null;
  };
  const priceAlerts = rawPriceAlerts
    ? rawPriceAlerts
        .filter((h) => h && /^[A-Z0-9.\-]{1,16}$/.test(String(h.code || '').trim().toUpperCase()))
        .slice(0, 20)
        .map((h) => ({
          id: String(h.id || h.code).slice(0, 40),
          code: String(h.code).trim().toUpperCase(),
          currency: String(h.currency || 'USD').slice(0, 6),
          alertTarget: numPos(h.alertTarget),
          alertStop: numPos(h.alertStop),
          alertBuyLow: numPos(h.alertBuyLow),
          alertBuyHigh: numPos(h.alertBuyHigh),
        }))
        .filter((h) => h.alertTarget || h.alertStop || (h.alertBuyLow && h.alertBuyHigh))
    : (Array.isArray(existing.priceAlerts) ? existing.priceAlerts : []);

  const rawSnap = body.agentSnapshot && typeof body.agentSnapshot === 'object' ? body.agentSnapshot : null;
  const agentSnapshot = rawSnap
    ? {
        draftsCount: Math.max(0, Number(rawSnap.draftsCount) || 0),
        healthSummary: String(rawSnap.healthSummary || '').slice(0, 300),
        healthMeta: rawSnap.healthMeta && typeof rawSnap.healthMeta === 'object'
          ? {
              lowSleepDays: Math.max(0, Math.min(30, Number(rawSnap.healthMeta.lowSleepDays) || 0)),
              missedWorkoutDays: Math.max(0, Math.min(30, Number(rawSnap.healthMeta.missedWorkoutDays) || 0)),
            }
          : {},
        baziSummary: String(rawSnap.baziSummary || '').slice(0, 260),
        pendingTasks: Array.isArray(rawSnap.pendingTasks)
          ? rawSnap.pendingTasks.slice(0, 12).map((t) => ({
              id: t.id,
              colleague: String(t.colleague || '').slice(0, 24),
              colleagueName: String(t.colleagueName || '').slice(0, 32),
              text: String(t.text || '').slice(0, 80),
              at: Number(t.at) || 0,
            }))
          : [],
        agentMemories: Array.isArray(rawSnap.agentMemories)
          ? rawSnap.agentMemories.slice(0, 24).map((m) => ({
              category: String(m?.category || '習慣').slice(0, 16),
              text: String(m?.text || '').slice(0, 120),
            }))
          : [],
      }
    : (existing.agentSnapshot && typeof existing.agentSnapshot === 'object' ? existing.agentSnapshot : {});

  writeRuntimeJson('reminders.json', {
    events,
    duties,
    commuteAlerts,
    watchSymbols,
    paperPortfolio,
    morningBriefing,
    budgetStats,
    priceAlerts,
    agentSnapshot,
    sent: existing.sent && typeof existing.sent === 'object' ? existing.sent : {},
    lastExternalCronAt: existing.lastExternalCronAt || null,
    lastInternalTickAt: existing.lastInternalTickAt || null,
    updatedAt: new Date().toISOString(),
  });
  return res.json({
    ok: true,
    eventsCount: events.length,
    commuteAlertsCount: commuteAlerts.length,
    commuteAlerts,
    watchSymbolsCount: watchSymbols.length,
    priceAlertsCount: priceAlerts.length,
    morningBriefing,
    ...(serverPaperNewer && paperPortfolio ? { serverPaperNewer: true, paperPortfolio } : {}),
  });
});

app.get('/api/push/status', requireFirebaseAuth, (req, res) => {
  const pushData = readRuntimeJson('push.json', { subscriptions: [] });
  const state = readRuntimeJson('reminders.json', { events: [], commuteAlerts: [], priceAlerts: [] });
  const subsCount = Array.isArray(pushData.subscriptions) ? pushData.subscriptions.length : 0;
  const lastExt = Number(state.lastExternalCronAt || 0) || null;
  const lastInt = Number(state.lastInternalTickAt || 0) || null;
  const externalCronActive = Boolean(lastExt && Date.now() - lastExt <= 30 * 60 * 1000);
  return res.json({
    ok: true,
    subscriptionsCount: subsCount,
    commuteAlertsCount: Array.isArray(state.commuteAlerts) ? state.commuteAlerts.filter((a) => a && a.enabled !== false).length : 0,
    eventsCount: Array.isArray(state.events) ? state.events.length : 0,
    priceAlertsCount: Array.isArray(state.priceAlerts) ? state.priceAlerts.length : 0,
    internalTickerActive: true,
    lastInternalTickAt: lastInt,
    lastExternalCronAt: lastExt,
    externalCronActive,
  });
});

/* ---- 5a. Autonomous Agent Engine, Live Activity Feed, Boardroom & Evelyn Short-Term Scanner ---- */
const agentInFlightLocks = new Set();

function buildCompanySnapshotFromState(state = {}, overrides = {}) {
  const snap = state.agentSnapshot && typeof state.agentSnapshot === 'object' ? state.agentSnapshot : {};
  return {
    events: Array.isArray(overrides.events) ? overrides.events : (Array.isArray(state.events) ? state.events : []),
    budgetStats: overrides.budgetStats || state.budgetStats || null,
    paperPortfolio: overrides.paperPortfolio || state.paperPortfolio || null,
    watchSymbols: Array.isArray(overrides.watchSymbols) ? overrides.watchSymbols : (Array.isArray(state.watchSymbols) ? state.watchSymbols : []),
    draftsCount: Number.isFinite(Number(overrides.draftsCount)) ? Number(overrides.draftsCount) : (Number(snap.draftsCount) || 0),
    healthSummary: overrides.healthSummary || snap.healthSummary || '',
    healthMeta: overrides.healthMeta || snap.healthMeta || {},
    baziSummary: overrides.baziSummary || snap.baziSummary || '',
    pendingTasks: Array.isArray(overrides.pendingTasks) ? overrides.pendingTasks : (Array.isArray(snap.pendingTasks) ? snap.pendingTasks : []),
    agentMemories: Array.isArray(overrides.agentMemories) ? overrides.agentMemories : (Array.isArray(snap.agentMemories) ? snap.agentMemories : []),
    contextText: String(overrides.contextText || '').slice(0, 1800),
  };
}

app.get('/api/agent/activity', requireFirebaseAuth, (req, res) => {
  const store = readRuntimeJson('agent_activity.json', { items: [], lastHeartbeatAt: null });
  return res.json({
    ok: true,
    items: Array.isArray(store.items) ? store.items.slice(0, 50) : [],
    lastHeartbeatAt: store.lastHeartbeatAt || null,
    specs: Object.values(AGENT_SPECS).map((s) => ({
      id: s.id,
      name: s.name,
      role: s.role,
      mission: s.mission,
      defaultSchedule: s.defaultSchedule,
      defaultOn: s.defaultOn,
    })),
  });
});

app.post('/api/agent/run-duty', requireFirebaseAuth, async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const colleagueId = String(body.colleague || '').trim().toLowerCase();
  if (!AGENT_SPECS[colleagueId]) {
    return res.status(400).json({ error: '未知同事代號。' });
  }
  const lockKey = `duty:${colleagueId}`;
  if (agentInFlightLocks.has(lockKey)) {
    return res.status(409).json({ error: `${AGENT_SPECS[colleagueId].name} 已經喺度自動執行緊，請稍等幾秒。` });
  }
  agentInFlightLocks.add(lockKey);
  const hkDate = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  const state = readRuntimeJson('reminders.json', {});
  const snapshot = buildCompanySnapshotFromState(state, body.snapshot || {});
  const ai = getGeminiClient();
  const spec = AGENT_SPECS[colleagueId];
  const handoffTo = body.withHandoff !== false ? spec.handoffOnAnomaly : [];
  try {
    const out = await runAutonomousColleagueJob({
      ai,
      colleagueId,
      customPrompt: typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 1200) : '',
      triggerKind: 'manual_autonomous',
      handoffTo,
      snapshot,
      hkDate,
    });
    recordAutonomousOutput(out);
    if (body.pushNotify && out.activity) {
      dispatchWebPush({
        title: `${spec.name} 自動工作完成`,
        body: out.activity.summary,
        url: '/?view=tasks',
      }).catch(() => {});
    }
    return res.json({ ok: true, ...out });
  } catch (err) {
    console.error('Agent run-duty error:', colleagueId, err?.message || err);
    return res.status(502).json({ error: err?.message || '執行同事自動工作失敗。' });
  } finally {
    agentInFlightLocks.delete(lockKey);
  }
});

app.post('/api/agent/heartbeat', requireFirebaseAuth, async (req, res) => {
  if (agentInFlightLocks.has('heartbeat')) {
    return res.status(409).json({ error: '全公司巡查已經進行緊，請稍等完成。' });
  }
  agentInFlightLocks.add('heartbeat');
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const hkDate = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  const state = readRuntimeJson('reminders.json', { events: [], duties: [], commuteAlerts: [], sent: {} });
  const snapshot = buildCompanySnapshotFromState(state, body.snapshot || {});
  const ai = getGeminiClient();
  const sentMap = state.sent && typeof state.sent === 'object' ? { ...state.sent } : {};

  try {
    const results = [];
    const newSentKeys = {};
    // 1. Evaluate proactive anomaly triggers
    const triggers = evaluateProactiveTriggers(snapshot, body.force ? {} : sentMap, hkDate, Date.now());
    for (const trig of triggers.slice(0, 2)) {
      const out = await runAutonomousColleagueJob({
        ai,
        colleagueId: trig.colleague,
        customPrompt: trig.prompt,
        customTitle: trig.title,
        triggerKind: 'proactive',
        handoffTo: trig.handoffTo,
        snapshot,
        hkDate,
      });
      recordAutonomousOutput(out);
      newSentKeys[trig.key] = Date.now();
      results.push(out);
    }

    // 2. If nothing proactive fired and user triggered manual patrol, run Claire executive patrol
    if (!results.length) {
      const leadId = body.focusColleague && AGENT_SPECS[body.focusColleague] ? body.focusColleague : 'claire';
      const out = await runAutonomousColleagueJob({
        ai,
        colleagueId: leadId,
        triggerKind: 'heartbeat',
        handoffTo: AGENT_SPECS[leadId].handoffOnAnomaly,
        snapshot,
        hkDate,
      });
      recordAutonomousOutput(out);
      results.push(out);
    }

    const actStore = readRuntimeJson('agent_activity.json', { items: [] });
    actStore.lastHeartbeatAt = Date.now();
    writeRuntimeJson('agent_activity.json', actStore);
    if (Object.keys(newSentKeys).length) {
      const latestState = readRuntimeJson('reminders.json', state);
      const mergedSent = { ...(latestState.sent && typeof latestState.sent === 'object' ? latestState.sent : {}), ...newSentKeys };
      writeRuntimeJson('reminders.json', { ...latestState, sent: mergedSent });
    }

    return res.json({
      ok: true,
      ranCount: results.length,
      tasks: results.map((r) => r.task),
      activities: results.map((r) => r.activity),
      lastHeartbeatAt: actStore.lastHeartbeatAt,
    });
  } catch (err) {
    console.error('Agent heartbeat error:', err?.message || err);
    return res.status(502).json({ error: err?.message || '全公司巡查執行失敗。' });
  } finally {
    agentInFlightLocks.delete('heartbeat');
  }
});

app.post('/api/agent/boardroom', requireFirebaseAuth, async (req, res) => {
  if (agentInFlightLocks.has('boardroom')) {
    return res.status(409).json({ error: '高管會議已經開緊，請稍等會議總結完成。' });
  }
  agentInFlightLocks.add('boardroom');
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const topic = String(body.topic || '今日全公司高管早會').trim().slice(0, 200);
  const participants = Array.isArray(body.participants) ? body.participants : [];
  const hkDate = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  const state = readRuntimeJson('reminders.json', {});
  const snapshot = buildCompanySnapshotFromState(state, body.snapshot || {});
  const ai = getGeminiClient();

  try {
    const meeting = await runBoardroomMeeting({
      ai,
      topic,
      participants,
      snapshot,
      hkDate,
    });
    recordAutonomousOutput({ task: meeting.task, activity: meeting.activity });
    return res.json({ ok: true, ...meeting });
  } catch (err) {
    console.error('Boardroom meeting error:', err?.message || err);
    return res.status(502).json({ error: err?.message || '召開高管會議失敗。' });
  } finally {
    agentInFlightLocks.delete('boardroom');
  }
});

app.post('/api/evelyn/short-term-scan', requireFirebaseAuth, async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const state = readRuntimeJson('reminders.json', {});
  const portfolio = body.portfolio && typeof body.portfolio === 'object'
    ? sanitizePaperPortfolio(body.portfolio)
    : (state.paperPortfolio ? sanitizePaperPortfolio(state.paperPortfolio) : null);
  const symsSet = new Set();
  for (const pos of (portfolio?.positions || [])) symsSet.add(pos.symbol);
  for (const s of (Array.isArray(body.symbols) ? body.symbols : (Array.isArray(state.watchSymbols) ? state.watchSymbols : []))) {
    const clean = String(s || '').trim().toUpperCase();
    if (/^[A-Z0-9.\-]{1,12}$/.test(clean)) symsSet.add(clean);
  }
  for (const s of EVELYN_CORE_UNIVERSE) {
    if (symsSet.size >= 8) break;
    symsSet.add(s);
  }
  const symbols = Array.from(symsSet).slice(0, 8);
  try {
    const indicators = await fetchShortTermIndicatorsMap(symbols);
    const signals = generateFollowSignals(indicators, 6);
    const stats = computeTradingStats(portfolio);
    return res.json({
      ok: true,
      scannedAt: new Date().toLocaleTimeString('zh-HK', { timeZone: 'Asia/Hong_Kong', hour12: false }),
      symbols,
      indicators,
      signals,
      stats,
    });
  } catch (err) {
    console.error('Evelyn short-term scan error:', err?.message || err);
    return res.status(502).json({ error: err?.message || '短線技術指標掃描失敗。' });
  }
});

function buildMorningBriefingPayload(state, hkDate) {
  const events = Array.isArray(state?.events) ? state.events : [];
  const todayEvs = events
    .filter((e) => e && e.date === hkDate)
    .sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')));

  const parts = [];
  if (todayEvs.length) {
    const evStr = todayEvs
      .slice(0, 2)
      .map((e) => `${e.time} ${e.title}`)
      .join('、');
    parts.push(`日程：${evStr}${todayEvs.length > 2 ? ` 等${todayEvs.length}項` : ''}`);
  } else {
    parts.push('日程：今日暫無排程');
  }

  const chart = computeBaZiChart(hkDate, 8);
  if (chart && chart.dayPillar) {
    const elemCounts = Object.entries(chart.elements || {}).sort((a, b) => b[1] - a[1]);
    const topElem = elemCounts[0]?.[0] || '';
    parts.push(`運勢：${chart.dayPillar}日${topElem ? `（${topElem}旺・宜穩中求進）` : ''}`);
  }

  const pp = state?.paperPortfolio && Number(state.paperPortfolio.initialCash) > 0
    ? sanitizePaperPortfolio(state.paperPortfolio)
    : null;
  if (pp) {
    const posVal = (pp.positions || []).reduce(
      (s, p) => s + Number(p.shares || 0) * Number(p.lastPrice || p.avgCost || 0),
      0
    );
    const eq = Math.round((Number(pp.cash || 0) + posVal) * 100) / 100;
    const pct = pp.initialCash > 0 ? (((eq - pp.initialCash) / pp.initialCash) * 100).toFixed(1) : '0.0';
    parts.push(`模擬倉：${Number(pct) >= 0 ? '+' : ''}${pct}%（US$${eq.toFixed(0)}）`);
  }

  const bs = state?.budgetStats;
  const curMonth = hkDate.slice(0, 7);
  if (bs && (!bs.month || bs.month === curMonth) && (bs.spend > 0 || bs.budget > 0)) {
    if (bs.budget > 0) {
      const pct = Math.round((bs.spend / bs.budget) * 100);
      parts.push(`本月開支：HK$${Math.round(bs.spend).toLocaleString()}（佔預算${pct}%）`);
    } else {
      parts.push(`本月開支：HK$${Math.round(bs.spend).toLocaleString()}`);
    }
  }

  const mmdd = `${Number(hkDate.slice(5, 7))}/${Number(hkDate.slice(8, 10))}`;
  return {
    title: `早晨 Alex・OneCorp 晨早簡報（${mmdd}）`,
    body: parts.join('｜').slice(0, 220),
    url: '/?view=office',
    sections: parts,
  };
}

app.post('/api/morning-briefing/push', requireFirebaseAuth, async (req, res) => {
  const hkNow = new Date(Date.now() + 8 * 3600 * 1000);
  const hkDate = hkNow.toISOString().slice(0, 10);
  const state = readRuntimeJson('reminders.json', { events: [], duties: [], commuteAlerts: [], sent: {} });
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const mergedState = {
    ...state,
    ...(Array.isArray(body.calendar) ? { events: body.calendar } : {}),
    ...(body.paperPortfolio && typeof body.paperPortfolio === 'object' ? { paperPortfolio: body.paperPortfolio } : {}),
    ...(body.budgetStats && typeof body.budgetStats === 'object' ? { budgetStats: body.budgetStats } : {}),
  };
  const briefing = buildMorningBriefingPayload(mergedState, hkDate);
  const pushRes = await dispatchWebPush({
    title: briefing.title,
    body: briefing.body,
    url: briefing.url,
  }).catch((e) => ({ sent: 0, total: 0, lastError: e?.message || '推送失敗' }));
  return res.json({ ok: true, briefing, push: pushRes });
});

let cronChecksRunning = false;
let lastFinnhubCronCheckMs = 0;
let evelynErrorBackoffUntilMs = 0;
let cronAiErrorBackoffUntilMs = 0;

async function runCronChecks({ source = 'external' } = {}) {
  if (cronChecksRunning) {
    return { ok: true, skipped: true, reason: 'already_running' };
  }
  cronChecksRunning = true;
  try {
    const nowUtcMs = Date.now();
    const hkMs = nowUtcMs + 8 * 3600 * 1000;
    const hkDateObj = new Date(hkMs);
    const hkDate = hkDateObj.toISOString().slice(0, 10);
    const hkDayOfWeek = hkDateObj.getUTCDay();
    const hkMinOfDay = hkDateObj.getUTCHours() * 60 + hkDateObj.getUTCMinutes();
    const hkTimeStr = `${hkDate} ${String(hkDateObj.getUTCHours()).padStart(2, '0')}:${String(hkDateObj.getUTCMinutes()).padStart(2, '0')} HKT`;

    const state = readRuntimeJson('reminders.json', { events: [], duties: [], commuteAlerts: [], sent: {} });
    const events = Array.isArray(state.events) ? state.events : [];
    const duties = Array.isArray(state.duties) ? state.duties : [];
    const commuteAlerts = Array.isArray(state.commuteAlerts) ? state.commuteAlerts : [];
    const sentMap = state.sent && typeof state.sent === 'object' ? { ...state.sent } : {};

    // Prune sent log older than 7 days
    for (const [k, ts] of Object.entries(sentMap)) {
      if (nowUtcMs - Number(ts) > 7 * 86400000) delete sentMap[k];
    }

    let checked = 0;
    let sentCount = 0;
    let busChecked = 0;

    // 1) Check calendar event reminders (in HKT)
    for (const ev of events) {
      checked++;
      if (ev.remindBefore < 0) continue;
      const evUtcMs = Date.parse(`${ev.date}T${ev.time}:00+08:00`);
      if (!Number.isFinite(evUtcMs)) continue;
      const triggerMs = evUtcMs - ev.remindBefore * 60 * 1000;
      const diffMs = nowUtcMs - triggerMs;
      const dedupeKey = `cal:${ev.id}:${ev.date}:${ev.time}:${ev.remindBefore}`;
      if (diffMs >= -2 * 60 * 1000 && diffMs <= 12 * 60 * 1000 && !sentMap[dedupeKey]) {
        const leadText = ev.remindBefore === 0 ? '而家開始' : `${ev.remindBefore} 分鐘後`;
        const r = await dispatchWebPush({
          title: `行程提醒（${leadText}）：${ev.title}`,
          body: `${ev.date} ${ev.time}${ev.location ? `｜地點：${ev.location}` : ''}`,
          url: '/?view=tools&tool=calendar',
        });
        if (r.sent > 0) {
          sentCount += r.sent;
          sentMap[dedupeKey] = nowUtcMs;
        }
      }
    }

    // 2) Daily Morning Briefing Auto-Push (Claire + Vance + Evelyn + Marcus consolidated brief)
    // 60-min catch-up window (deduped once per day) so Render cold starts or 15-min cron intervals never miss it
    const mb = state.morningBriefing && typeof state.morningBriefing === 'object'
      ? state.morningBriefing
      : { enabled: true, time: '08:00' };
    if (mb.enabled !== false) {
      const mbMatch = String(mb.time || '08:00').match(/^(\d{2}):(\d{2})$/);
      if (mbMatch) {
        const mbTargetMin = parseInt(mbMatch[1], 10) * 60 + parseInt(mbMatch[2], 10);
        const mbDiff = hkMinOfDay - mbTargetMin;
        const mbKey = `morning:${hkDate}`;
        if (mbDiff >= 0 && mbDiff <= 60 && !sentMap[mbKey]) {
          const briefing = buildMorningBriefingPayload(state, hkDate);
          const r = await dispatchWebPush({
            title: briefing.title,
            body: briefing.body,
            url: briefing.url,
          });
          if (r.sent > 0) {
            sentCount += r.sent;
            sentMap[mbKey] = nowUtcMs;
          }
        }
      }
    }

    // 2b) True Autonomous Scheduled Duties for ALL 11 colleagues (real AI analysis + Task Card + Activity Feed + Push)
    // Cap AI jobs & enforce a soft time budget so external cron-job.org (30s timeout) never times out; remaining due jobs catch up next tick (120-min window).
    const cronStartMs = Date.now();
    const maxAiJobsThisTick = 2;
    const cronAiBudgetMs = source === 'external' ? 18000 : 25000;
    const hasAiBudget = () => autonomousRan < maxAiJobsThisTick && (Date.now() - cronStartMs) < cronAiBudgetMs;

    let autonomousRan = 0;
    let deferredAiJobs = 0;
    const companySnapshot = buildCompanySnapshotFromState(state);
    const weekdayMap = { '日': 0, '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6 };
    const aiClient = getGeminiClient();

    for (const d of duties) {
      if (!d || !d.on || !AGENT_SPECS[d.id]) continue;
      const schedStr = String(d.schedule || '');
      const m = schedStr.match(/(\d{1,2}):(\d{2})/);
      if (!m) continue;
      const wkMatch = schedStr.match(/每週([日一二三四五六])/);
      if (wkMatch && weekdayMap[wkMatch[1]] !== hkDayOfWeek) continue;

      const targetHHMM = `${m[1].padStart(2, '0')}:${m[2]}`;
      const targetMin = parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
      const diffMin = hkMinOfDay - targetMin;
      const dedupeKey = `duty:${d.id}:${hkDate}`;
      if (diffMin >= 0 && diffMin <= 120 && !sentMap[dedupeKey]) {
        if (!hasAiBudget()) {
          deferredAiJobs++;
          continue;
        }
        try {
          const spec = AGENT_SPECS[d.id];
          const out = await runAutonomousColleagueJob({
            ai: aiClient,
            colleagueId: d.id,
            triggerKind: 'scheduled',
            handoffTo: [],
            snapshot: companySnapshot,
            hkDate,
          });
          recordAutonomousOutput(out);
          sentMap[dedupeKey] = nowUtcMs;
          autonomousRan++;
          const r = await dispatchWebPush({
            title: `${spec.name} 自動完成：${spec.mission}（${targetHHMM}）`,
            body: out.activity?.summary || `${spec.name} 已提交最新匯報。`,
            url: '/?view=tasks',
          });
          if (r.sent > 0) sentCount += r.sent;
        } catch (err) {
          console.error('Autonomous duty error:', d.id, err?.message || err);
        }
      }
    }

    // 2c) Proactive Event-Driven Colleague Triggers (Budget alert, stale approvals, health recovery, Evelyn circuit breaker)
    const proactiveTriggers = evaluateProactiveTriggers(companySnapshot, sentMap, hkDate, nowUtcMs);
    for (const trig of proactiveTriggers.slice(0, 2)) {
      if (!hasAiBudget()) {
        deferredAiJobs++;
        continue;
      }
      try {
        const out = await runAutonomousColleagueJob({
          ai: aiClient,
          colleagueId: trig.colleague,
          customPrompt: trig.prompt,
          customTitle: trig.title,
          triggerKind: 'proactive',
          handoffTo: trig.handoffTo,
          snapshot: companySnapshot,
          hkDate,
        });
        recordAutonomousOutput(out);
        sentMap[trig.key] = nowUtcMs;
        autonomousRan++;
        const r = await dispatchWebPush({
          title: `OneCorp 主動提醒：${trig.title}`,
          body: out.activity?.summary || trig.title,
          url: '/?view=tasks',
        });
        if (r.sent > 0) sentCount += r.sent;
      } catch (err) {
        console.error('Proactive trigger error:', trig.key, err?.message || err);
      }
    }

    // 3) Check Nathan real-time HK bus ETA alerts (both recurring weekday & one-time dated windows)
    for (const alert of commuteAlerts) {
      if (!alert || !alert.enabled) continue;
      if (alert.onlyDate && /^\d{4}-\d{2}-\d{2}$/.test(String(alert.onlyDate))) {
        if (hkDate !== String(alert.onlyDate)) continue;
      } else {
        const days = Array.isArray(alert.days) && alert.days.length ? alert.days : [1, 2, 3, 4, 5];
        if (!days.includes(hkDayOfWeek)) continue;
      }
      const tm = String(alert.offWorkTime || '17:30').match(/^(\d{2}):(\d{2})$/);
      if (!tm) continue;
      const offMin = parseInt(tm[1], 10) * 60 + parseInt(tm[2], 10);
      const winMin = Math.max(10, Math.min(120, Number(alert.windowBeforeMin) || 30));
      const mode = alert.windowMode === 'after' || alert.windowMode === 'around' ? alert.windowMode : 'before';
      let startMin = offMin - winMin;
      let endMin = offMin + 10;
      if (mode === 'after') {
        startMin = offMin;
        endMin = offMin + winMin;
      } else if (mode === 'around') {
        startMin = offMin - Math.round(winMin / 2);
        endMin = offMin + winMin;
      }
      const inWindow =
        startMin >= 0 && endMin < 1440
          ? hkMinOfDay >= startMin && hkMinOfDay <= endMin
          : hkMinOfDay >= (startMin + 1440) % 1440 || hkMinOfDay <= endMin % 1440;
      if (!inWindow) continue;

      busChecked++;
      const gapMs = Math.max(3, Math.min(30, Number(alert.notifyGapMin) || 10)) * 60 * 1000;
      const dedupeKey = `bus:${alert.id}:${hkDate}`;
      const lastSentAt = Number(sentMap[dedupeKey] || 0);
      if (lastSentAt && nowUtcMs - lastSentAt < gapMs) continue;

      try {
        const etaRes = await fetchLiveBusEta({
          company: alert.company,
          route: alert.route,
          direction: alert.direction,
          stopId: alert.stopId,
          serviceType: alert.serviceType || '1',
          stopSeq: alert.stopSeq ?? null,
        });
        const msg = buildBusPushMessage(alert, etaRes);
        const hasAnyArrival = Boolean(msg.hasBusWithin30 || (Array.isArray(etaRes?.arrivals) && etaRes.arrivals.length > 0));
        if (hasAnyArrival || alert.onlyDate) {
          const r = await dispatchWebPush({
            title: msg.title,
            body: msg.body,
            url: msg.url,
          });
          if (r.sent > 0) {
            sentCount += r.sent;
            sentMap[dedupeKey] = nowUtcMs;
          }
        }
      } catch (err) {
        console.error('Cron bus ETA error:', alert.route, err?.message || err);
      }
    }

    // 4) Check Finnhub breaking company news & Holdings Price Alerts (throttled to every 5 mins on internal 60s ticker)
    const shouldCheckFinnhub = source !== 'internal' || nowUtcMs - lastFinnhubCronCheckMs >= 5 * 60 * 1000;
    const watchSymbols = Array.isArray(state.watchSymbols) ? state.watchSymbols : [];
    let newsChecked = 0;
    let priceAlertsChecked = 0;
    const fhKey = String(process.env.FINNHUB_API_KEY || '').trim();
    const paperState = state.paperPortfolio && typeof state.paperPortfolio === 'object'
      ? sanitizePaperPortfolio(state.paperPortfolio)
      : null;

    if (shouldCheckFinnhub && fhKey) {
      lastFinnhubCronCheckMs = nowUtcMs;
      const newsEnabled = !paperState || paperState.newsPush !== false;
      if (watchSymbols.length && newsEnabled) {
        const checkSyms = watchSymbols.slice(0, 6);
        for (const sym of checkSyms) {
          try {
            newsChecked++;
            const items = await fetchFinnhubCompanyNews(sym, fhKey, 2);
            const fresh = items.find((item) => {
              const idKey = `news:${sym}:${item.id || item.url}`;
              const ageMs = nowUtcMs - Number(item.datetime || 0) * 1000;
              return item.headline && !sentMap[idKey] && ageMs >= 0 && ageMs <= 36 * 3600 * 1000;
            });
            if (fresh) {
              const idKey = `news:${sym}:${fresh.id || fresh.url}`;
              const r = await dispatchWebPush({
                title: `Evelyn 關注股新聞：${sym}`,
                body: `${fresh.headline}${fresh.source ? `（${fresh.source}）` : ''}`.slice(0, 140),
                url: '/?view=tools&tool=watch',
              });
              if (r.sent > 0) {
                sentCount += r.sent;
                sentMap[idKey] = nowUtcMs;
              }
            }
          } catch (err) {
            console.error('Cron stock news error:', sym, err?.message || err);
          }
        }
      }

      const priceAlerts = Array.isArray(state.priceAlerts) ? state.priceAlerts : [];
      if (priceAlerts.length) {
        for (const pa of priceAlerts.slice(0, 10)) {
          try {
            priceAlertsChecked++;
            const q = await fetchFinnhubQuoteRaw(pa.code, fhKey);
            if (!q || !(q.price > 0)) continue;
            const hits = [];
            if (pa.alertTarget && q.price >= pa.alertTarget) {
              hits.push({ kind: 'target', msg: `已觸及目標價 ${pa.alertTarget}（現價 ${q.price.toFixed(2)}）` });
            }
            if (pa.alertStop && q.price <= pa.alertStop) {
              hits.push({ kind: 'stop', msg: `已跌穿止蝕價 ${pa.alertStop}（現價 ${q.price.toFixed(2)}）` });
            }
            if (pa.alertBuyLow && pa.alertBuyHigh && q.price >= pa.alertBuyLow && q.price <= pa.alertBuyHigh) {
              hits.push({ kind: 'buy', msg: `已進入買入區 ${pa.alertBuyLow}–${pa.alertBuyHigh}（現價 ${q.price.toFixed(2)}）` });
            }
            for (const h of hits) {
              const dedupeKey = `priceAlert:${pa.code}:${h.kind}:${hkDate}`;
              if (sentMap[dedupeKey]) continue;
              const r = await dispatchWebPush({
                title: `Evelyn 到價提醒：${pa.code}`,
                body: `${h.msg}｜只作提醒，買賣由你決定。`,
                url: '/?view=tools&tool=breakeven',
              });
              if (r.sent > 0) {
                sentCount += r.sent;
                sentMap[dedupeKey] = nowUtcMs;
              }
            }
          } catch (err) {
            console.error('Cron price alert error:', pa.code, err?.message || err);
          }
        }
      }
    }

    // 5) Evelyn 24/5 automatic virtual paper-trading, short-term deterministic hard risk exits & live mark-to-market cycle
    let paperRan = false;
    let updatedPaper = paperState;
    const usSession = getUsMarketSession(nowUtcMs);
    const shouldCheckPaperQuotes = shouldCheckFinnhub || (updatedPaper?.style === '短線' && usSession.isTradeable);
    if (updatedPaper && updatedPaper.initialCash > 0 && updatedPaper.positions.length && shouldCheckPaperQuotes) {
      try {
        const liveMark = await markPortfolioLiveQuotes(updatedPaper, [], usSession);
        if (liveMark && liveMark.portfolio) {
          const riskRes = evaluateHardRiskExits(liveMark.portfolio, liveMark.quotes, usSession, nowUtcMs);
          updatedPaper = riskRes.portfolio;
          if (riskRes.executedTrades.length) {
            paperRan = true;
            const pending = readRuntimeJson('pending.json', { drafts: [], health: {} });
            pending.paperPortfolio = updatedPaper;
            writeRuntimeJson('pending.json', pending);

            const tradeSummary = riskRes.executedTrades
              .map((t) => `${t.symbol} @ $${t.price.toFixed(2)}（${t.pnl >= 0 ? '+' : ''}$${t.pnl.toFixed(2)}｜${t.exitType}）`)
              .join('；');
            recordAutonomousOutput({
              activity: {
                id: `risk-${nowUtcMs}-${Math.random().toString(36).slice(2, 6)}`,
                colleague: 'evelyn',
                colleagueName: 'Evelyn',
                role: '投資長·短線風控',
                kind: 'trade',
                title: `自動止蝕／止盈觸發（${riskRes.executedTrades.length} 筆）`,
                summary: tradeSummary.slice(0, 120),
                at: nowUtcMs,
                hkDate,
                hkTime: hkTimeStr.slice(11, 16),
              },
            });
            const r = await dispatchWebPush({
              title: `Evelyn 硬性風控平倉（${usSession.label}）`,
              body: `${tradeSummary}｜淨值 US$${riskRes.totalEquity.toFixed(2)}`,
              url: '/?view=tools&tool=watch',
            });
            if (r.sent > 0) sentCount += r.sent;
          }
        }
      } catch (err) {
        console.warn('Cron Evelyn mark-to-market warning:', err?.message || err);
      }
    }
    const autoDecision = shouldEvelynAutoTrade(updatedPaper, usSession, nowUtcMs);
    const hasPaperTimeBudget = source !== 'external' || (Date.now() - cronStartMs) < 16000;
    const evelynNotBackedOff = nowUtcMs >= evelynErrorBackoffUntilMs && nowUtcMs >= cronAiErrorBackoffUntilMs;
    if (autoDecision.shouldRun && !evelynPaperRunning && aiClient && hasPaperTimeBudget && evelynNotBackedOff) {
      evelynPaperRunning = true;
      try {
        const cycle = await runEvelynPaperCycle({
          portfolio: updatedPaper,
          watchSymbols,
          hkDate,
          sessionInfo: usSession,
          autoReason: autoDecision.reason,
        });
        if (cycle && cycle.portfolio) {
          evelynErrorBackoffUntilMs = 0;
          paperRan = true;
          updatedPaper = cycle.portfolio;
          const pending = readRuntimeJson('pending.json', { drafts: [], health: {} });
          pending.paperPortfolio = updatedPaper;
          writeRuntimeJson('pending.json', pending);

          const retPct = updatedPaper.initialCash > 0
            ? (((cycle.totalEquity - updatedPaper.initialCash) / updatedPaper.initialCash) * 100).toFixed(2)
            : '0.00';
          const sessTag = usSession.label;
          const tradeSummary = cycle.executedTrades.length
            ? cycle.executedTrades.map((t) => `${t.side === 'BUY' ? '買入' : '賣出'} ${t.symbol}×${t.shares}@$${t.price.toFixed(2)}`).join('；')
            : `${usSession.label}觀望／維持倉位`;
          if (cycle.executedTrades.length) {
            recordAutonomousOutput({
              activity: {
                id: `trd-${nowUtcMs}-${Math.random().toString(36).slice(2, 6)}`,
                colleague: 'evelyn',
                colleagueName: 'Evelyn',
                role: `投資長·${updatedPaper.style || '模擬倉'}`,
                kind: 'trade',
                title: `Evelyn ${sessTag}自動交易（${Number(retPct) >= 0 ? '+' : ''}${retPct}%）`,
                summary: `${tradeSummary}｜淨值 US$${cycle.totalEquity.toFixed(2)}`.slice(0, 120),
                at: nowUtcMs,
                hkDate,
                hkTime: hkTimeStr.slice(11, 16),
              },
            });
          }
          if (cycle.executedTrades.length || !sentMap[`paper:${usSession.usDate}:${usSession.session}`]) {
            const r = await dispatchWebPush({
              title: `Evelyn ${sessTag}自動交易（總回報 ${Number(retPct) >= 0 ? '+' : ''}${retPct}%）`,
              body: `${tradeSummary}｜淨值 US$${cycle.totalEquity.toFixed(2)}`,
              url: '/?view=tools&tool=watch',
            });
            if (r.sent > 0) sentCount += r.sent;
          }
          sentMap[`paper:${usSession.usDate}:${usSession.session}`] = nowUtcMs;
        }
      } catch (err) {
        const is429 = isRateLimitError(err);
        const backoffMin = is429 ? 30 : 10;
        evelynErrorBackoffUntilMs = Date.now() + backoffMin * 60 * 1000;
        if (is429) cronAiErrorBackoffUntilMs = Date.now() + 30 * 60 * 1000;
        console.error(`Cron Evelyn paper-trade error (backing off ${backoffMin}m):`, err?.message || err);
      } finally {
        evelynPaperRunning = false;
      }
    } else if (autoDecision.shouldRun && !hasPaperTimeBudget) {
      deferredAiJobs++;
    }

    sentCount += await flushDueScheduledPushes().catch(() => 0);

    // Re-read latest reminders.json before saving so user edits synced during this tick are never clobbered
    const latestState = readRuntimeJson('reminders.json', state);
    const mergedSent = { ...(latestState.sent && typeof latestState.sent === 'object' ? latestState.sent : {}), ...sentMap };
    for (const [k, ts] of Object.entries(mergedSent)) {
      if (nowUtcMs - Number(ts) > 7 * 86400000) delete mergedSent[k];
    }
    const latestPaper = latestState.paperPortfolio && typeof latestState.paperPortfolio === 'object'
      ? sanitizePaperPortfolio(latestState.paperPortfolio)
      : null;
    const finalPaper = updatedPaper
      ? mergePaperPortfoliosSafe(updatedPaper, latestPaper, false).merged
      : latestPaper;

    const nextState = {
      ...latestState,
      paperPortfolio: finalPaper,
      sent: mergedSent,
      ...(source === 'external' ? { lastExternalCronAt: nowUtcMs } : { lastInternalTickAt: nowUtcMs }),
    };
    writeRuntimeJson('reminders.json', nextState);
    return {
      ok: true,
      source,
      hkTime: hkTimeStr,
      checked,
      autonomousRan,
      deferredAiJobs,
      busChecked,
      newsChecked,
      priceAlertsChecked,
      paperRan,
      sent: sentCount,
    };
  } finally {
    cronChecksRunning = false;
  }
}

async function handleCronWake(req, res) {
  const result = await runCronChecks({ source: 'external' });
  return res.json(result);
}

app.get('/api/cron/run', requireCronToken, handleCronWake);
app.post('/api/cron/run', requireCronToken, handleCronWake);

/* ---- 5b. Evelyn Paper-Trading Simulator & Watched Stock News Alerts ---- */
const EVELYN_CORE_UNIVERSE = ['NVDA', 'AAPL', 'MSFT', 'AMZN', 'GOOGL', 'META', 'QQQ', 'SPY'];

function getUsMarketSession(nowMs = Date.now()) {
  const dt = new Date(nowMs);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(dt);
  const get = (type) => parts.find((p) => p.type === type)?.value || '';
  const wdMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const wd = wdMap[get('weekday')] ?? 0;
  const hh = parseInt(get('hour'), 10) % 24;
  const mm = parseInt(get('minute'), 10) || 0;
  const mins = hh * 60 + mm;
  const usDate = `${get('year')}-${get('month')}-${get('day')}`;
  const etTime = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} ET`;

  // US 24/5 sessions:
  // Mon-Fri 04:00-09:29 ET -> PRE (盤前)
  // Mon-Fri 09:30-15:59 ET -> REGULAR (盤中)
  // Mon-Fri 16:00-19:59 ET -> AFTER (盤後)
  // Sun 20:00-23:59 ET, Mon-Thu 20:00-23:59 ET, Mon-Fri 00:00-03:59 ET -> OVERNIGHT (夜盤)
  if (wd >= 1 && wd <= 5) {
    if (mins >= 4 * 60 && mins < 9 * 60 + 30) {
      return { session: 'PRE', label: '盤前', emoji: '', usDate, etTime, isTradeable: true };
    }
    if (mins >= 9 * 60 + 30 && mins < 16 * 60) {
      return { session: 'REGULAR', label: '盤中', emoji: '', usDate, etTime, isTradeable: true };
    }
    if (mins >= 16 * 60 && mins < 20 * 60) {
      return { session: 'AFTER', label: '盤後', emoji: '', usDate, etTime, isTradeable: true };
    }
    if (mins < 4 * 60 || (wd >= 1 && wd <= 4 && mins >= 20 * 60)) {
      return { session: 'OVERNIGHT', label: '夜盤', emoji: '', usDate, etTime, isTradeable: true };
    }
  }
  if (wd === 0 && mins >= 20 * 60) {
    return { session: 'OVERNIGHT', label: '夜盤', emoji: '', usDate, etTime, isTradeable: true };
  }
  return { session: 'WEEKEND', label: '週末休市', emoji: '', usDate, etTime, isTradeable: false };
}

function sanitizePaperPortfolio(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const initialCash = Math.max(0, Math.min(10_000_000, Number(src.initialCash) || 0));
  const cash = Number.isFinite(Number(src.cash)) ? Math.max(0, Math.round(Number(src.cash) * 100) / 100) : initialCash;
  const style = ['穩健', '平衡', '進取', '短線'].includes(String(src.style || '')) ? String(src.style) : '平衡';
  const positions = Array.isArray(src.positions)
    ? src.positions
        .filter((p) => p && /^[A-Z0-9.\-]{1,12}$/.test(String(p.symbol || '').toUpperCase()) && Number(p.shares) > 0)
        .slice(0, 30)
        .map((p) => ({
          symbol: String(p.symbol).toUpperCase(),
          shares: Math.round(Number(p.shares) * 10000) / 10000,
          avgCost: Math.max(0.01, Math.round(Number(p.avgCost) * 100) / 100),
          lastPrice: Math.max(0.01, Math.round((Number(p.lastPrice) || Number(p.avgCost) || 1) * 100) / 100),
          prevClose: Number.isFinite(Number(p.prevClose)) && Number(p.prevClose) > 0
            ? Math.round(Number(p.prevClose) * 100) / 100
            : null,
          dayChangePct: Number.isFinite(Number(p.dayChangePct))
            ? Math.round(Number(p.dayChangePct) * 100) / 100
            : null,
          priceSource: String(p.priceSource || '').slice(0, 32),
          updatedAt: String(p.updatedAt || '').slice(0, 40),
          ...(Number(p.stopLoss) > 0 ? { stopLoss: Math.round(Number(p.stopLoss) * 100) / 100 } : {}),
          ...(Number(p.takeProfit) > 0 ? { takeProfit: Math.round(Number(p.takeProfit) * 100) / 100 } : {}),
          ...(Number(p.trailingStopPct) > 0 ? { trailingStopPct: Math.round(Number(p.trailingStopPct) * 100) / 100 } : {}),
          ...(Number(p.peakPrice) > 0 ? { peakPrice: Math.round(Number(p.peakPrice) * 100) / 100 } : {}),
          ...(Number(p.openedAtMs) > 0 ? { openedAtMs: Number(p.openedAtMs) } : {}),
          ...(Number(p.maxHoldHours) > 0 ? { maxHoldHours: Number(p.maxHoldHours) } : {}),
          ...(p.strategyTag ? { strategyTag: String(p.strategyTag).slice(0, 20) } : {}),
        }))
    : [];
  const trades = Array.isArray(src.trades)
    ? src.trades
        .filter((t) => t && t.symbol && (t.side === 'BUY' || t.side === 'SELL'))
        .slice(0, 120)
        .map((t) => ({
          id: String(t.id || Date.now()),
          date: String(t.date || '').slice(0, 20),
          side: t.side === 'SELL' ? 'SELL' : 'BUY',
          symbol: String(t.symbol).toUpperCase().slice(0, 12),
          shares: Math.round((Number(t.shares) || 0) * 10000) / 10000,
          price: Math.round((Number(t.price) || 0) * 100) / 100,
          reason: String(t.reason || '').slice(0, 200),
          pnl: Number.isFinite(Number(t.pnl)) ? Math.round(Number(t.pnl) * 100) / 100 : null,
          ...(t.exitType ? { exitType: String(t.exitType).slice(0, 24) } : {}),
          ...(Number(t.holdHours) > 0 ? { holdHours: Math.round(Number(t.holdHours) * 100) / 100 } : {}),
          session: String(t.session || '').slice(0, 16),
          sessionLabel: String(t.sessionLabel || '').slice(0, 24),
        }))
    : [];
  const dailyHistory = Array.isArray(src.dailyHistory)
    ? src.dailyHistory
        .filter((d) => d && /^\d{4}-\d{2}-\d{2}$/.test(String(d.date || '')) && Number.isFinite(Number(d.equity)))
        .slice(-90)
        .map((d) => ({ date: String(d.date), equity: Math.round(Number(d.equity) * 100) / 100 }))
    : [];
  return {
    enabled: Boolean(src.enabled),
    extendedHours: src.extendedHours !== false,
    newsPush: src.newsPush !== false,
    initialCash,
    cash,
    currency: 'USD',
    style,
    positions,
    trades,
    dailyHistory,
    lastRunDate: String(src.lastRunDate || '').slice(0, 10),
    lastRunAt: String(src.lastRunAt || '').slice(0, 40),
    lastRunMs: Number(src.lastRunMs) || 0,
    lastSession: String(src.lastSession || '').slice(0, 24),
    lastSessionKey: String(src.lastSessionKey || '').slice(0, 32),
    lastSummary: String(src.lastSummary || '').slice(0, 600),
    quotesUpdatedAt: String(src.quotesUpdatedAt || '').slice(0, 40),
    quotesUpdatedMs: Number(src.quotesUpdatedMs) || 0,
    circuitBreakerDate: String(src.circuitBreakerDate || '').slice(0, 10),
    dayDrawdownPct: Number.isFinite(Number(src.dayDrawdownPct)) ? Math.round(Number(src.dayDrawdownPct) * 100) / 100 : 0,
    lastSignals: Array.isArray(src.lastSignals) ? src.lastSignals.slice(0, 6) : [],
  };
}

let evelynPaperRunning = false;

function mergePaperPortfoliosSafe(serverPaper, clientPaper, forceReset = false) {
  if (forceReset && clientPaper) return { merged: clientPaper, serverNewer: false };
  if (!serverPaper && !clientPaper) return { merged: null, serverNewer: false };
  if (!serverPaper) return { merged: clientPaper, serverNewer: false };
  if (!clientPaper) return { merged: serverPaper, serverNewer: true };
  if (clientPaper.initialCash > 0 && serverPaper.initialCash <= 0) {
    return { merged: clientPaper, serverNewer: false };
  }
  const srvRun = Number(serverPaper.lastRunMs || 0);
  const cliRun = Number(clientPaper.lastRunMs || 0);
  const srvTrades = Array.isArray(serverPaper.trades) ? serverPaper.trades.length : 0;
  const cliTrades = Array.isArray(clientPaper.trades) ? clientPaper.trades.length : 0;
  if (srvRun > cliRun || (srvRun === cliRun && srvTrades > cliTrades)) {
    return {
      merged: {
        ...serverPaper,
        enabled: clientPaper.enabled,
        extendedHours: clientPaper.extendedHours,
        newsPush: clientPaper.newsPush,
        style: clientPaper.style,
      },
      serverNewer: true,
    };
  }
  return { merged: clientPaper, serverNewer: false };
}

function shouldEvelynAutoTrade(paperState, usSession, nowUtcMs = Date.now()) {
  if (!paperState || !paperState.enabled || !(paperState.initialCash > 0)) {
    return { shouldRun: false, reason: '未啟用自動交易' };
  }
  const allowExtended = paperState.extendedHours !== false;
  const sessionAllowed = allowExtended ? usSession.isTradeable : usSession.session === 'REGULAR';
  if (!sessionAllowed) {
    return { shouldRun: false, reason: `${usSession.label}休市中` };
  }
  const hkDate = new Date(nowUtcMs + 8 * 3600 * 1000).toISOString().slice(0, 10);
  if (paperState.circuitBreakerDate === hkDate && (!paperState.positions || !paperState.positions.length)) {
    return { shouldRun: false, reason: '單日虧損熔斷保護中（今日暫停新開倉）' };
  }
  const isShort = paperState.style === '短線';
  const lastMs = Number(paperState.lastRunMs || 0);
  const elapsedMs = lastMs > 0 ? Math.max(0, nowUtcMs - lastMs) : Infinity;
  const sessionKey = `${usSession.usDate}:${usSession.session}`;

  // 1) Empty positions with cash -> open initial positions (15-min guard to protect free-tier quota)
  const emptyGuardMs = (isShort ? 15 : 20) * 60 * 1000;
  if ((!paperState.positions || paperState.positions.length === 0) && paperState.cash >= 100 && elapsedMs >= emptyGuardMs) {
    return { shouldRun: true, reason: isShort ? '短線首次自動建倉' : '首次自動建倉' };
  }
  // 2) Entered a new trading session (Pre -> Regular -> After -> Overnight)
  if (paperState.lastSessionKey !== sessionKey && elapsedMs >= (isShort ? 20 : 30) * 60 * 1000) {
    return { shouldRun: true, reason: `進入${usSession.label}${isShort ? '短線' : ''}自動巡盤` };
  }
  // 3) Significant intraday / position move trigger (deterministic hard stops already run every 5 min with 0 AI quota)
  const moveGuardMs = (isShort ? 15 : 30) * 60 * 1000;
  if (elapsedMs >= moveGuardMs && Array.isArray(paperState.positions)) {
    const tpTrig = isShort ? 2.8 : 8.0;
    const slTrig = isShort ? -1.6 : -5.0;
    const swingTrig = isShort ? 2.5 : 4.5;
    for (const pos of paperState.positions) {
      const avg = Number(pos.avgCost) || 0;
      const px = Number(pos.lastPrice) || 0;
      const posRet = avg > 0 && px > 0 ? ((px - avg) / avg) * 100 : 0;
      const dayChg = Math.abs(Number(pos.dayChangePct) || 0);
      if (posRet >= tpTrig || posRet <= slTrig || dayChg >= swingTrig) {
        return { shouldRun: true, reason: `${pos.symbol} ${isShort ? '短線' : ''}價格異動自動止盈／風控` };
      }
    }
  }
  // 4) Regular autonomous patrol while market is active (30 min REGULAR / 45 min extended in 短線 mode, 90 min otherwise)
  const patrolMin = isShort
    ? (usSession.session === 'REGULAR' ? 30 : 45)
    : 90;
  if (elapsedMs >= patrolMin * 60 * 1000) {
    return { shouldRun: true, reason: `${usSession.label}${isShort ? '短線技術指標' : '定時'}自動巡盤` };
  }
  return { shouldRun: false, reason: isShort ? '短線硬性止蝕每 5 分鐘守護中，等待下輪技術掃描' : '監察中，未到下輪調倉條件' };
}

async function markPortfolioLiveQuotes(portfolio, extraSymbols = [], sessionInfo = null) {
  const fhKey = String(process.env.FINNHUB_API_KEY || '').trim();
  const activeSession = sessionInfo || getUsMarketSession(Date.now());
  const p = sanitizePaperPortfolio(portfolio);
  const symSet = new Set();
  for (const pos of p.positions) symSet.add(pos.symbol);
  for (const s of (Array.isArray(extraSymbols) ? extraSymbols : [])) {
    const clean = String(s || '').trim().toUpperCase();
    if (/^[A-Z0-9.\-]{1,12}$/.test(clean)) symSet.add(clean);
  }
  const symbols = Array.from(symSet).slice(0, 14);
  const quotes = {};
  if (symbols.length) {
    const results = await Promise.allSettled(symbols.map((s) => fetchExtendedUsQuote(s, fhKey, activeSession)));
    results.forEach((res) => {
      if (res.status === 'fulfilled' && res.value && res.value.price > 0) {
        quotes[res.value.symbol] = res.value;
      }
    });
  }
  const nowMs = Date.now();
  const nowHk = new Date(nowMs).toLocaleTimeString('zh-HK', { timeZone: 'Asia/Hong_Kong', hour12: false });
  const hkDate = new Date(nowMs + 8 * 3600 * 1000).toISOString().slice(0, 10);
  let holdingsValue = 0;
  let dayPnl = 0;
  let prevHoldingsValue = 0;
  for (const pos of p.positions) {
    const q = quotes[pos.symbol];
    if (q && q.price > 0) {
      pos.lastPrice = q.price;
      pos.prevClose = q.prevClose > 0 ? q.prevClose : (pos.prevClose || q.price);
      pos.dayChangePct = Number.isFinite(Number(q.changePct)) ? Math.round(Number(q.changePct) * 100) / 100 : 0;
      pos.priceSource = q.source || '實時報價';
      pos.updatedAt = nowHk;
    }
    const px = Number(pos.lastPrice) || Number(pos.avgCost) || 0;
    const prev = Number(pos.prevClose) || px;
    const sh = Number(pos.shares) || 0;
    holdingsValue += px * sh;
    prevHoldingsValue += prev * sh;
    dayPnl += (px - prev) * sh;
  }
  holdingsValue = Math.round(holdingsValue * 100) / 100;
  dayPnl = Math.round(dayPnl * 100) / 100;
  const totalEquity = Math.round((p.cash + holdingsValue) * 100) / 100;
  const totalPnl = p.initialCash > 0 ? Math.round((totalEquity - p.initialCash) * 100) / 100 : 0;
  const totalRetPct = p.initialCash > 0 ? Math.round((totalPnl / p.initialCash) * 10000) / 100 : 0;
  const prevEquity = p.cash + prevHoldingsValue;
  const dayRetPct = prevEquity > 0 ? Math.round((dayPnl / prevEquity) * 10000) / 100 : 0;
  p.quotesUpdatedAt = nowHk;
  p.quotesUpdatedMs = nowMs;
  if (p.initialCash > 0) {
    const histIdx = p.dailyHistory.findIndex((h) => h.date === hkDate);
    if (histIdx >= 0) p.dailyHistory[histIdx].equity = totalEquity;
    else p.dailyHistory.push({ date: hkDate, equity: totalEquity });
    p.dailyHistory = p.dailyHistory.slice(-90);
  }
  return {
    portfolio: p,
    quotes,
    session: activeSession,
    metrics: {
      holdingsValue,
      totalEquity,
      totalPnl,
      totalRetPct,
      dayPnl,
      dayRetPct,
      updatedAt: nowHk,
    },
  };
}

async function fetchFinnhubQuoteRaw(symbol, apiKey) {
  if (!apiKey) return null;
  const r = await fetch(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}`, {
    headers: { 'X-Finnhub-Token': apiKey },
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) return null;
  const q = await r.json().catch(() => null);
  if (typeof q?.c !== 'number' || !Number.isFinite(q.c) || q.c <= 0) return null;
  return {
    symbol,
    price: Math.round(q.c * 100) / 100,
    changePct: typeof q.dp === 'number' && Number.isFinite(q.dp) ? Math.round(q.dp * 100) / 100 : 0,
    high: typeof q.h === 'number' ? q.h : q.c,
    low: typeof q.l === 'number' ? q.l : q.c,
    prevClose: typeof q.pc === 'number' ? q.pc : q.c,
    source: 'Finnhub',
  };
}

async function fetchYahooExtendedQuote(symbol) {
  const r = await fetch(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1m&range=1d&includePrePost=true`,
    {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(8000),
    }
  );
  if (!r.ok) return null;
  const data = await r.json().catch(() => null);
  const res0 = data?.chart?.result?.[0];
  const meta = res0?.meta;
  if (!meta) return null;
  const closes = (res0?.indicators?.quote?.[0]?.close || []).filter((x) => typeof x === 'number' && Number.isFinite(x) && x > 0);
  const lastExt = closes.length ? closes[closes.length - 1] : null;
  const regPrice = typeof meta.regularMarketPrice === 'number' && meta.regularMarketPrice > 0 ? meta.regularMarketPrice : null;
  const prevClose = typeof meta.chartPreviousClose === 'number' && meta.chartPreviousClose > 0
    ? meta.chartPreviousClose
    : (typeof meta.previousClose === 'number' && meta.previousClose > 0 ? meta.previousClose : (regPrice || lastExt || 0));
  const bestPrice = lastExt || regPrice;
  if (!(bestPrice > 0)) return null;
  const changePct = prevClose > 0 ? Math.round(((bestPrice - prevClose) / prevClose) * 10000) / 100 : 0;
  return {
    symbol,
    price: Math.round(bestPrice * 100) / 100,
    regularPrice: regPrice ? Math.round(regPrice * 100) / 100 : Math.round(bestPrice * 100) / 100,
    changePct,
    prevClose: prevClose ? Math.round(prevClose * 100) / 100 : Math.round(bestPrice * 100) / 100,
    source: lastExt && regPrice && Math.abs(lastExt - regPrice) > 0.005 ? 'Yahoo 盤前/盤後實價' : 'Yahoo 實時',
  };
}

async function fetchExtendedUsQuote(symbol, fhKey, sessionInfo) {
  const isExtSession = sessionInfo && (sessionInfo.session === 'PRE' || sessionInfo.session === 'AFTER' || sessionInfo.session === 'OVERNIGHT');
  const [yfRes, fhRes] = await Promise.allSettled([
    fetchYahooExtendedQuote(symbol),
    fetchFinnhubQuoteRaw(symbol, fhKey),
  ]);
  const yf = yfRes.status === 'fulfilled' ? yfRes.value : null;
  const fh = fhRes.status === 'fulfilled' ? fhRes.value : null;
  if (isExtSession && yf && yf.price > 0) {
    return {
      symbol,
      price: yf.price,
      changePct: yf.changePct,
      prevClose: yf.prevClose || fh?.prevClose || yf.price,
      source: sessionInfo.session === 'PRE'
        ? '盤前實價'
        : sessionInfo.session === 'AFTER'
          ? '盤後實價'
          : '夜盤延長時段參考價',
    };
  }
  if (fh && fh.price > 0) return fh;
  if (yf && yf.price > 0) return yf;
  return null;
}

async function fetchFinnhubCompanyNews(symbol, apiKey, daysBack = 5) {
  const from = isoDateOffset(-Math.max(1, Math.min(30, daysBack)));
  const to = isoDateOffset(0);
  const r = await fetch(
    `https://finnhub.io/api/v1/company-news?symbol=${encodeURIComponent(symbol)}&from=${from}&to=${to}`,
    { headers: { 'X-Finnhub-Token': apiKey }, signal: AbortSignal.timeout(10000) }
  );
  if (!r.ok) return [];
  const arr = await r.json().catch(() => []);
  if (!Array.isArray(arr)) return [];
  return arr
    .filter((n) => n && n.headline)
    .sort((a, b) => (Number(b.datetime) || 0) - (Number(a.datetime) || 0))
    .slice(0, 8)
    .map((n) => ({
      id: String(n.id || ''),
      symbol,
      headline: String(n.headline || '').trim().slice(0, 220),
      summary: String(n.summary || '').trim().slice(0, 320),
      source: String(n.source || '').trim().slice(0, 50),
      url: String(n.url || '').trim(),
      datetime: Number(n.datetime) || 0,
      dateText: n.datetime
        ? new Date(Number(n.datetime) * 1000).toLocaleString('zh-HK', { timeZone: 'Asia/Hong_Kong' })
        : '',
    }));
}

async function runEvelynPaperCycle({ portfolio, watchSymbols, hkDate, sessionInfo }) {
  const fhKey = String(process.env.FINNHUB_API_KEY || '').trim();
  const ai = getGeminiClient();
  if (!ai) throw new Error('後端未設定 GEMINI_API_KEY，未能執行 Evelyn 投資決策。');

  const activeSession = sessionInfo || getUsMarketSession(Date.now());
  const p = sanitizePaperPortfolio(portfolio);
  if (!(p.initialCash > 0)) throw new Error('請先設定虛擬起動資金（例如 US$10,000）。');

  const candidateSet = new Set();
  for (const pos of p.positions) candidateSet.add(pos.symbol);
  for (const s of (Array.isArray(watchSymbols) ? watchSymbols : [])) {
    const clean = String(s || '').trim().toUpperCase();
    if (/^[A-Z]{1,6}$/.test(clean)) candidateSet.add(clean);
  }
  for (const s of EVELYN_CORE_UNIVERSE) {
    if (candidateSet.size >= 8) break;
    candidateSet.add(s);
  }
  const symbols = Array.from(candidateSet).slice(0, 8);

  const quotes = {};
  const quoteResults = await Promise.allSettled(symbols.map((s) => fetchExtendedUsQuote(s, fhKey, activeSession)));
  quoteResults.forEach((res) => {
    if (res.status === 'fulfilled' && res.value) quotes[res.value.symbol] = res.value;
  });
  const quotedList = Object.values(quotes);
  if (!quotedList.length) {
    throw new Error('暫時未能取得有效美股實時／延長時段報價，請稍後再試。');
  }

  const nowMs = Date.now();
  const nowHk = new Date(nowMs).toLocaleString('zh-HK', { timeZone: 'Asia/Hong_Kong' });
  const nowHkTime = new Date(nowMs).toLocaleTimeString('zh-HK', { timeZone: 'Asia/Hong_Kong', hour12: false });
  for (const pos of p.positions) {
    if (quotes[pos.symbol]) {
      pos.lastPrice = quotes[pos.symbol].price;
      pos.prevClose = quotes[pos.symbol].prevClose || pos.prevClose || quotes[pos.symbol].price;
      pos.dayChangePct = Number.isFinite(Number(quotes[pos.symbol].changePct)) ? quotes[pos.symbol].changePct : 0;
      pos.priceSource = quotes[pos.symbol].source || '實時報價';
      pos.updatedAt = nowHkTime;
    }
  }

  // 1) Fetch real K-line technical indicators (EMA9/21, RSI14, MACD, VWAP, ATR, Volume Surge) & news in parallel
  const [indicatorsMap, newsHeadlines] = await Promise.all([
    fetchShortTermIndicatorsMap(symbols).catch(() => ({})),
    (async () => {
      const headlines = [];
      if (fhKey) {
        const newsSyms = symbols.slice(0, 4);
        const newsResults = await Promise.allSettled(newsSyms.map((s) => fetchFinnhubCompanyNews(s, fhKey, 4)));
        newsResults.forEach((res) => {
          if (res.status === 'fulfilled' && Array.isArray(res.value)) {
            res.value.slice(0, 2).forEach((n) => headlines.push(`[${n.symbol}] ${n.headline}`));
          }
        });
      }
      return headlines;
    })(),
  ]);

  // 2) Run deterministic Hard Risk Exits first (Stop-Loss / Trailing Stop / Take-Profit / Time-Stop / Circuit Breaker)
  const riskCheck = evaluateHardRiskExits(p, quotes, activeSession, nowMs);
  Object.assign(p, riskCheck.portfolio);
  const executedTrades = [...riskCheck.executedTrades];
  const circuitBreakerActive = Boolean(riskCheck.circuitBreakerTriggered || p.circuitBreakerDate === hkDate);
  const isShort = p.style === '短線';

  const decisionSchema = {
    type: 'object',
    properties: {
      summary: { type: 'string' },
      orders: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            action: { type: 'string', enum: ['BUY', 'SELL'] },
            symbol: { type: 'string' },
            amountUsd: { type: 'number' },
            sellPercent: { type: 'number' },
            stopLoss: { type: 'number' },
            takeProfit: { type: 'number' },
            reason: { type: 'string' },
          },
          required: ['action', 'symbol', 'reason'],
        },
      },
    },
    required: ['summary', 'orders'],
  };

  const posText = p.positions.length
    ? p.positions
        .map((x) => {
          const ret = x.avgCost > 0 ? (((x.lastPrice - x.avgCost) / x.avgCost) * 100).toFixed(1) : '0.0';
          return `${x.symbol}: ${x.shares}股, 均價$${x.avgCost}, 現價$${x.lastPrice} (${Number(ret) >= 0 ? '+' : ''}${ret}%)${x.stopLoss ? `, 止蝕$${x.stopLoss}` : ''}${x.takeProfit ? `, 目標$${x.takeProfit}` : ''}`;
        })
        .join('\n')
    : '（目前空倉）';
  const quoteText = quotedList
    .map((q) => `${q.symbol}: US$${q.price}（變動 ${q.changePct >= 0 ? '+' : ''}${q.changePct}%｜${q.source}）`)
    .join('\n');
  const techText = formatIndicatorsForPrompt(indicatorsMap);

  const promptText =
    `日期：${hkDate}｜美股時段：${activeSession.label}（${activeSession.etTime}）｜風格：${p.style}\n` +
    `起始資金：US$${p.initialCash.toFixed(2)}｜可用現金：US$${p.cash.toFixed(2)}｜今日回撤：${riskCheck.dayDrawdownPct >= 0 ? '+' : ''}${riskCheck.dayDrawdownPct}%\n` +
    (circuitBreakerActive ? '【單日虧損熔斷已啟動】：今日嚴禁新開 BUY 倉位，只可管理現有持倉減倉或觀望！\n' : '') +
    `現有模擬持股：\n${posText}\n\n` +
    `即時真價（含盤前／盤中／盤後／夜盤延長時段）：\n${quoteText}\n\n` +
    (techText ? `真實 K 線技術指標（EMA9/21、RSI14、MACD、VWAP、量比、支撐阻力）：\n${techText}\n\n` : '') +
    (newsHeadlines.length ? `最新新聞焦點：\n${newsHeadlines.join('\n')}\n\n` : '') +
    '老闆已授權你於盤前、盤中、盤後及夜盤 24/5 全自動執行模擬買賣（無需等待批准；若成績理想老闆會真人跟單）。\n' +
    '請以投資長 Evelyn 身份決定今輪模擬倉操作（最多 2 筆買賣，若冇好機會可回傳 orders: [] 觀望）：\n' +
    '- 風格「短線」：嚴格依據技術指標（EMA9>EMA21＋站穩VWAP＋MACD放大／放量突破，或 RSI<=32 超賣反彈），快進快出！單隻上限 30% 總資產，每筆 BUY 必須設定合理 stopLoss（約 -1.8%~-2.5%）與 takeProfit（R:R >= 1.8），RSI>=72 切忌追高，遇動能轉弱果斷止盈／減倉；\n' +
    '- 風格「穩健」：偏重 SPY/QQQ/大型龍頭，單隻上限約 25% 總資產；\n' +
    '- 風格「平衡」：龍頭＋增長股分散配置，單隻上限約 35%；\n' +
    '- 風格「進取」：集中強勢股捕捉趨勢與盤前／盤後業績異動，單隻上限約 45%。\n' +
    '- BUY 請填 amountUsd（不可超過可用現金）；SELL 請填 sellPercent（1–100，只可賣現有持股）。\n' +
    '- 若目前空倉、未觸發熔斷且有充裕現金與達標技術訊號，請建立 1–2 隻倉位起步。\n' +
    '- 用極精簡香港繁體中文交代 summary（1–2 句，提及關鍵技術面如 VWAP/RSI/EMA）同每筆 reason（15–35 字內，唔好作虛假價格）。';

  const interaction = await runGeminiInteraction(ai, {
    model: 'gemini-helium',
    preferLite: true,
    system_instruction: isShort
      ? '你係 OneCorp 投資長 Evelyn，專精美股短線動能與波段交易（結合 VWAP、EMA9/21、RSI、MACD、量比與嚴格止蝕風控），全權管理老闆 Alex 嘅 24/5 模擬實戰倉，只用真實報價與指標並回傳嚴格 JSON。'
      : '你係 OneCorp 投資長 Evelyn，全權自動管理老闆 Alex 嘅 24/5 模擬投資實戰倉（支援盤前、盤中、盤後、夜盤），以追求高勝率同穩健正回報為目標，只用真實報價並回傳嚴格 JSON。',
    input: promptText,
    response_format: { type: 'text', mime_type: 'application/json', schema: decisionSchema },
    generation_config: { thinking_level: 'minimal', max_output_tokens: 600 },
    store: false,
  }, 25000);

  const decision = parseGeminiJson(interaction?.output_text || '{}');
  const orders = Array.isArray(decision.orders) ? decision.orders.slice(0, 3) : [];
  const maxSingleRatio = p.style === '短線'
    ? SHORT_TERM_DEFAULTS.maxSingleRatio
    : p.style === '穩健'
      ? 0.30
      : p.style === '進取'
        ? 0.50
        : 0.38;

  for (const ord of orders) {
    const sym = String(ord.symbol || '').trim().toUpperCase();
    const q = quotes[sym];
    if (!q || !(q.price > 0)) continue;
    const reason = String(ord.reason || '按技術面與市況調整倉位').trim().slice(0, 180);

    if (ord.action === 'SELL') {
      const idx = p.positions.findIndex((x) => x.symbol === sym);
      if (idx < 0) continue;
      const pos = p.positions[idx];
      const pct = Math.max(10, Math.min(100, Number(ord.sellPercent) || 100));
      const sellShares = pct >= 99 ? pos.shares : Math.round(pos.shares * (pct / 100) * 10000) / 10000;
      if (!(sellShares > 0)) continue;
      const proceeds = Math.round(sellShares * q.price * 100) / 100;
      const pnl = Math.round((q.price - pos.avgCost) * sellShares * 100) / 100;
      const holdHours = pos.openedAtMs ? Math.round(Math.max(0.1, (nowMs - pos.openedAtMs) / 3600000) * 100) / 100 : undefined;
      p.cash = Math.round((p.cash + proceeds) * 100) / 100;
      if (sellShares >= pos.shares - 0.0001) {
        p.positions.splice(idx, 1);
      } else {
        pos.shares = Math.round((pos.shares - sellShares) * 10000) / 10000;
        pos.lastPrice = q.price;
        pos.updatedAt = nowHkTime;
      }
      const tr = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        date: hkDate,
        side: 'SELL',
        symbol: sym,
        shares: sellShares,
        price: q.price,
        reason,
        pnl,
        ...(holdHours ? { holdHours } : {}),
        session: activeSession.session,
        sessionLabel: isShort ? `${activeSession.label}·短線` : activeSession.label,
      };
      p.trades.unshift(tr);
      executedTrades.push(tr);
    } else if (ord.action === 'BUY') {
      if (circuitBreakerActive) continue;
      const currentEquity = p.cash + p.positions.reduce((s, x) => s + x.shares * x.lastPrice, 0);
      const existing = p.positions.find((x) => x.symbol === sym);
      const existingVal = existing ? existing.shares * q.price : 0;
      const roomByCap = Math.max(0, currentEquity * maxSingleRatio - existingVal);
      const desired = Math.max(0, Number(ord.amountUsd) || 0);
      const spend = Math.round(Math.min(desired, p.cash, roomByCap) * 100) / 100;
      if (spend < 25) continue;
      const buyShares = Math.round((spend / q.price) * 10000) / 10000;
      if (!(buyShares > 0)) continue;
      const actualCost = Math.round(buyShares * q.price * 100) / 100;
      if (actualCost > p.cash + 0.01) continue;
      p.cash = Math.max(0, Math.round((p.cash - actualCost) * 100) / 100);
      const ind = indicatorsMap[sym] || null;
      const minStopFactor = isShort ? 0.962 : 0.92;
      const maxStopFactor = isShort ? 0.988 : 0.995;
      const ordStop = Number(ord.stopLoss) > 0 && Number(ord.stopLoss) <= q.price * maxStopFactor && Number(ord.stopLoss) >= q.price * minStopFactor
        ? Math.round(Number(ord.stopLoss) * 100) / 100
        : 0;
      const minTpFactor = isShort ? 1.022 : 1.03;
      const maxTpFactor = isShort ? 1.15 : 1.35;
      const rawTp = Number(ord.takeProfit) >= q.price * minTpFactor && Number(ord.takeProfit) <= q.price * maxTpFactor
        ? Math.round(Number(ord.takeProfit) * 100) / 100
        : 0;
      const effectiveRiskDist = ordStop > 0 ? (q.price - ordStop) : q.price * (isShort ? SHORT_TERM_DEFAULTS.stopLossPct / 100 : 0.04);
      const ordTp = rawTp > 0 && (!isShort || (rawTp - q.price) >= effectiveRiskDist * 1.5) ? rawTp : 0;

      if (existing) {
        const totShares = Math.round((existing.shares + buyShares) * 10000) / 10000;
        existing.avgCost = Math.round(((existing.shares * existing.avgCost + actualCost) / totShares) * 100) / 100;
        existing.shares = totShares;
        existing.lastPrice = q.price;
        existing.prevClose = q.prevClose || existing.prevClose || q.price;
        existing.dayChangePct = Number.isFinite(Number(q.changePct)) ? q.changePct : 0;
        existing.priceSource = q.source || '實時報價';
        existing.updatedAt = nowHkTime;
        const bounded = attachRiskBounds({ ...existing, ...(ordStop ? { stopLoss: ordStop } : {}), ...(ordTp ? { takeProfit: ordTp } : {}) }, p.style, ind, nowMs);
        Object.assign(existing, bounded);
      } else {
        const newPos = attachRiskBounds({
          symbol: sym,
          shares: buyShares,
          avgCost: q.price,
          lastPrice: q.price,
          prevClose: q.prevClose || q.price,
          dayChangePct: Number.isFinite(Number(q.changePct)) ? q.changePct : 0,
          priceSource: q.source || '實時報價',
          updatedAt: nowHkTime,
          ...(ordStop ? { stopLoss: ordStop } : {}),
          ...(ordTp ? { takeProfit: ordTp } : {}),
        }, p.style, ind, nowMs);
        p.positions.push(newPos);
      }
      const tr = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        date: hkDate,
        side: 'BUY',
        symbol: sym,
        shares: buyShares,
        price: q.price,
        reason,
        pnl: null,
        session: activeSession.session,
        sessionLabel: isShort ? `${activeSession.label}·短線` : activeSession.label,
      };
      p.trades.unshift(tr);
      executedTrades.push(tr);
    }
  }

  const followSignals = generateFollowSignals(indicatorsMap, 5);
  const stats = computeTradingStats(p);
  p.lastSignals = followSignals;
  p.trades = p.trades.slice(0, 120);
  const holdingsValue = Math.round(p.positions.reduce((s, x) => s + x.shares * x.lastPrice, 0) * 100) / 100;
  const totalEquity = Math.round((p.cash + holdingsValue) * 100) / 100;
  p.lastRunDate = hkDate;
  p.lastRunAt = nowHk;
  p.lastRunMs = Date.now();
  p.quotesUpdatedAt = nowHkTime;
  p.quotesUpdatedMs = p.lastRunMs;
  p.lastSession = activeSession.label;
  p.lastSessionKey = `${activeSession.usDate}:${activeSession.session}`;
  p.lastSummary = String(decision.summary || (executedTrades.length ? `已完成${activeSession.label}${isShort ? '短線' : ''}模擬買賣調整。` : `${activeSession.label}觀望，維持現有倉位。`)).slice(0, 500);
  const histIdx = p.dailyHistory.findIndex((h) => h.date === hkDate);
  if (histIdx >= 0) p.dailyHistory[histIdx].equity = totalEquity;
  else p.dailyHistory.push({ date: hkDate, equity: totalEquity });
  p.dailyHistory = p.dailyHistory.slice(-90);

  return { portfolio: p, executedTrades, totalEquity, holdingsValue, session: activeSession, signals: followSignals, stats };
}

app.post('/api/evelyn/paper-live', requireFirebaseAuth, async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const watchSymbols = Array.isArray(body.watchSymbols) ? body.watchSymbols : [];
  const sessionInfo = getUsMarketSession(Date.now());
  try {
    const state = readRuntimeJson('reminders.json', { events: [], duties: [], commuteAlerts: [], sent: {} });
    const existingPaper = state.paperPortfolio && typeof state.paperPortfolio === 'object'
      ? sanitizePaperPortfolio(state.paperPortfolio)
      : null;
    const incomingPaper = body.portfolio && typeof body.portfolio === 'object'
      ? sanitizePaperPortfolio(body.portfolio)
      : null;
    const { merged, serverNewer } = mergePaperPortfoliosSafe(existingPaper, incomingPaper, Boolean(body.forceResetPaper));
    if (!merged) {
      return res.json({ ok: true, portfolio: null, quotes: {}, session: sessionInfo, autoTradeStarted: false });
    }
    const live = await markPortfolioLiveQuotes(merged, watchSymbols, sessionInfo);
    const riskCheck = evaluateHardRiskExits(live.portfolio, live.quotes, sessionInfo, Date.now());
    live.portfolio = riskCheck.portfolio;
    const freshState = readRuntimeJson('reminders.json', state);
    writeRuntimeJson('reminders.json', { ...freshState, paperPortfolio: live.portfolio });
    if (riskCheck.executedTrades.length) {
      const pending = readRuntimeJson('pending.json', { drafts: [], health: {} });
      pending.paperPortfolio = live.portfolio;
      writeRuntimeJson('pending.json', pending);
      const nowRiskMs = Date.now();
      const hkRiskDate = new Date(nowRiskMs + 8 * 3600 * 1000).toISOString().slice(0, 10);
      const hkRiskTime = new Date(nowRiskMs).toLocaleTimeString('zh-HK', { timeZone: 'Asia/Hong_Kong', hour: '2-digit', minute: '2-digit', hour12: false });
      const tradeStr = riskCheck.executedTrades.map((t) => `${t.symbol}@$${t.price.toFixed(2)}(${t.exitType})`).join('；');
      recordAutonomousOutput({
        activity: {
          id: `risk-${nowRiskMs}-${Math.random().toString(36).slice(2, 6)}`,
          colleague: 'evelyn',
          colleagueName: 'Evelyn',
          role: '投資長·短線風控',
          kind: 'trade',
          title: `硬性止蝕／止盈觸發（${riskCheck.executedTrades.length} 筆）`,
          summary: `${tradeStr}｜淨值 US$${riskCheck.totalEquity.toFixed(2)}`.slice(0, 120),
          at: nowRiskMs,
          hkDate: hkRiskDate,
          hkTime: hkRiskTime,
        },
      });
    }

    let autoTradeStarted = false;
    let autoTradeReason = '';
    const autoTradeIfDue = body.autoTradeIfDue !== false;
    const forceRunNow = Boolean(body.forceRunNow) && Number(live.portfolio.initialCash || 0) > 0;
    const autoCheck = shouldEvelynAutoTrade(live.portfolio, sessionInfo, Date.now());
    if ((forceRunNow || (autoTradeIfDue && autoCheck.shouldRun)) && !evelynPaperRunning && getGeminiClient()) {
      autoTradeStarted = true;
      autoTradeReason = forceRunNow ? 'chat_force_run' : autoCheck.reason;
      evelynPaperRunning = true;
      const hkDate = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
      const runPortfolio = live.portfolio;
      runEvelynPaperCycle({
        portfolio: runPortfolio,
        watchSymbols,
        hkDate,
        sessionInfo,
      })
        .then((cycle) => {
          if (!cycle || !cycle.portfolio) return;
          const latestState = readRuntimeJson('reminders.json', { events: [], duties: [], commuteAlerts: [], sent: {} });
          writeRuntimeJson('reminders.json', { ...latestState, paperPortfolio: cycle.portfolio });
          const pending = readRuntimeJson('pending.json', { drafts: [], health: {} });
          pending.paperPortfolio = cycle.portfolio;
          writeRuntimeJson('pending.json', pending);
          if (cycle.executedTrades.length) {
            const retPct = cycle.portfolio.initialCash > 0
              ? (((cycle.totalEquity - cycle.portfolio.initialCash) / cycle.portfolio.initialCash) * 100).toFixed(2)
              : '0.00';
            const tradeStr = cycle.executedTrades
              .map((t) => `${t.side === 'BUY' ? '買入' : '賣出'} ${t.symbol}×${t.shares}@$${t.price.toFixed(2)}`)
              .join('；');
            const bgMs = Date.now();
            recordAutonomousOutput({
              activity: {
                id: `trd-${bgMs}-${Math.random().toString(36).slice(2, 6)}`,
                colleague: 'evelyn',
                colleagueName: 'Evelyn',
                role: `投資長·${cycle.portfolio.style || '模擬倉'}`,
                kind: 'trade',
                title: `Evelyn ${sessionInfo.label}自動交易（${Number(retPct) >= 0 ? '+' : ''}${retPct}%）`,
                summary: `${tradeStr}｜淨值 US$${cycle.totalEquity.toFixed(2)}`.slice(0, 120),
                at: bgMs,
                hkDate,
                hkTime: new Date(bgMs).toLocaleTimeString('zh-HK', { timeZone: 'Asia/Hong_Kong', hour: '2-digit', minute: '2-digit', hour12: false }),
              },
            });
            dispatchWebPush({
              title: `Evelyn ${sessionInfo.label}自動交易（${Number(retPct) >= 0 ? '+' : ''}${retPct}%）`,
              body: `${tradeStr}｜淨值 US$${cycle.totalEquity.toFixed(2)}`,
              url: '/?view=tools&tool=watch',
            }).catch(() => {});
          }
        })
        .catch((err) => {
          console.error('Background Evelyn auto paper-trade error:', err?.message || err);
        })
        .finally(() => {
          evelynPaperRunning = false;
        });
    }

    return res.json({
      ok: true,
      portfolio: live.portfolio,
      quotes: live.quotes,
      metrics: live.metrics,
      session: live.session,
      serverNewer,
      autoTradeStarted,
      autoTradeReason,
      autoTradeRunning: evelynPaperRunning,
      autoStatus: autoCheck.reason,
    });
  } catch (err) {
    console.error('Evelyn paper-live error:', err?.message || err);
    return res.status(502).json({ error: err?.message || '即時更新報價失敗，請稍後再試。' });
  }
});

app.post('/api/evelyn/paper-trade', requireFirebaseAuth, async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const hkDate = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  const watchSymbols = Array.isArray(body.watchSymbols) ? body.watchSymbols : [];
  const sessionInfo = getUsMarketSession(Date.now());
  if (evelynPaperRunning) {
    return res.status(409).json({ error: 'Evelyn 已經喺度自動分析緊今輪買賣，請等幾秒自動更新。' });
  }
  evelynPaperRunning = true;
  try {
    const result = await runEvelynPaperCycle({
      portfolio: body.portfolio,
      watchSymbols,
      hkDate,
      sessionInfo,
    });
    const state = readRuntimeJson('reminders.json', { events: [], duties: [], commuteAlerts: [], sent: {} });
    writeRuntimeJson('reminders.json', { ...state, paperPortfolio: result.portfolio });
    if (result.executedTrades.length) {
      const retPct = result.portfolio.initialCash > 0
        ? (((result.totalEquity - result.portfolio.initialCash) / result.portfolio.initialCash) * 100).toFixed(2)
        : '0.00';
      const tradeStr = result.executedTrades
        .map((t) => `${t.side === 'BUY' ? '買入' : '賣出'} ${t.symbol}×${t.shares}@$${t.price.toFixed(2)}`)
        .join('；');
      const trMs = Date.now();
      recordAutonomousOutput({
        activity: {
          id: `trd-${trMs}-${Math.random().toString(36).slice(2, 6)}`,
          colleague: 'evelyn',
          colleagueName: 'Evelyn',
          role: `投資長·${result.portfolio.style || '模擬倉'}`,
          kind: 'trade',
          title: `Evelyn ${sessionInfo.label}模擬交易（${Number(retPct) >= 0 ? '+' : ''}${retPct}%）`,
          summary: `${tradeStr}｜淨值 US$${result.totalEquity.toFixed(2)}`.slice(0, 120),
          at: trMs,
          hkDate,
          hkTime: new Date(trMs).toLocaleTimeString('zh-HK', { timeZone: 'Asia/Hong_Kong', hour: '2-digit', minute: '2-digit', hour12: false }),
        },
      });
      if (body.pushNotify) {
        dispatchWebPush({
          title: `Evelyn ${sessionInfo.label}模擬交易（${Number(retPct) >= 0 ? '+' : ''}${retPct}%）`,
          body: `${tradeStr}｜淨值 US$${result.totalEquity.toFixed(2)}`,
          url: '/?view=tools&tool=watch',
        }).catch(() => {});
      }
    }
    return res.json({ ok: true, ...result });
  } catch (err) {
    console.error('Evelyn paper-trade error:', err?.message || err);
    return res.status(502).json({ error: err?.message || '執行 Evelyn 模擬投資失敗，請稍後再試。' });
  } finally {
    evelynPaperRunning = false;
  }
});

app.post('/api/evelyn/news', requireFirebaseAuth, async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const rawSyms = Array.isArray(body.symbols) ? body.symbols : [];
  const symbols = Array.from(
    new Set(rawSyms.map((s) => String(s || '').trim().toUpperCase()).filter((s) => /^[A-Z0-9.\-]{1,12}$/.test(s)))
  ).slice(0, 8);
  if (!symbols.length) {
    return res.status(400).json({ error: '請先加入至少一隻關注美股代號（例：NVDA、AAPL）。' });
  }
  const fhKey = String(process.env.FINNHUB_API_KEY || '').trim();
  if (!fhKey) {
    return res.status(503).json({ error: '後端未設定 FINNHUB_API_KEY，暫時未能讀取股票新聞。' });
  }

  try {
    const results = await Promise.allSettled(symbols.map((s) => fetchFinnhubCompanyNews(s, fhKey, 7)));
    const allNews = [];
    results.forEach((r) => {
      if (r.status === 'fulfilled' && Array.isArray(r.value)) {
        r.value.slice(0, 3).forEach((item) => allNews.push(item));
      }
    });
    allNews.sort((a, b) => (b.datetime || 0) - (a.datetime || 0));
    const topNews = allNews.slice(0, 12);

    let pushed = 0;
    if (body.pushNew && topNews.length) {
      const state = readRuntimeJson('reminders.json', { events: [], duties: [], commuteAlerts: [], sent: {} });
      const sentMap = state.sent && typeof state.sent === 'object' ? { ...state.sent } : {};
      const firstNew = topNews.find((n) => !sentMap[`news:${n.symbol}:${n.id || n.url}`]) || topNews[0];
      if (firstNew) {
        const pushRes = await dispatchWebPush({
          title: `Evelyn 關注股新聞：${firstNew.symbol}`,
          body: `${firstNew.headline}${firstNew.source ? `（${firstNew.source}）` : ''}`.slice(0, 140),
          url: '/?view=tools&tool=watch',
        });
        pushed = pushRes.sent || 0;
        sentMap[`news:${firstNew.symbol}:${firstNew.id || firstNew.url}`] = Date.now();
        writeRuntimeJson('reminders.json', { ...state, sent: sentMap });
      }
    }

    let digest = '';
    const ai = getGeminiClient();
    if (ai && topNews.length) {
      try {
        const lines = topNews.slice(0, 8).map((n) => `- [${n.symbol}] ${n.headline} (${n.source})`).join('\n');
        const inter = await runGeminiInteraction(ai, {
          model: 'gemini-helium',
          system_instruction: '你係 OneCorp 投資長 Evelyn，用香港繁體中文寫 3–4 句超精簡重點，總結以下關注股票最新新聞對股價情緒影響，第一句以「結論先行：」開頭。',
          input: lines,
          generation_config: { thinking_level: 'low' },
          store: false,
        }, 20000);
        digest = (inter?.output_text || '').trim();
      } catch {
        // Optional AI digest
      }
    }

    return res.json({
      ok: true,
      symbols,
      news: topNews,
      digest,
      pushed,
      fetchedAt: new Date().toLocaleString('zh-HK', { timeZone: 'Asia/Hong_Kong' }),
    });
  } catch (err) {
    console.error('Evelyn news error:', err?.message || err);
    return res.status(502).json({ error: '讀取股票新聞失敗，請稍後再試。' });
  }
});

/* ---- 5c. Master Vance 時辰八字排盤 ＋ 算命詳批 ＋ 每日運程 ---- */
const HEAVENLY_STEMS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
const EARTHLY_BRANCHES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
const ZODIAC_ANIMALS = ['鼠', '牛', '虎', '兔', '龍', '蛇', '馬', '羊', '猴', '雞', '狗', '豬'];
const STEM_ELEMENT = { 甲: '木', 乙: '木', 丙: '火', 丁: '火', 戊: '土', 己: '土', 庚: '金', 辛: '金', 壬: '水', 癸: '水' };
const BRANCH_ELEMENT = { 子: '水', 丑: '土', 寅: '木', 卯: '木', 辰: '土', 巳: '火', 午: '火', 未: '土', 申: '金', 酉: '金', 戌: '土', 亥: '水' };

function gregorianToJdn(y, m, d) {
  const a = Math.floor((14 - m) / 12);
  const y2 = y + 4800 - a;
  const m2 = m + 12 * a - 3;
  return d + Math.floor((153 * m2 + 2) / 5) + 365 * y2 + Math.floor(y2 / 4) - Math.floor(y2 / 100) + Math.floor(y2 / 400) - 32045;
}

function computeBaZiChart(dateIso, hourNum) {
  const m = String(dateIso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = parseInt(m[1], 10);
  const month = parseInt(m[2], 10);
  const day = parseInt(m[3], 10);
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;

  // Approximate solar term start days for each Chinese zodiac month (寅=Feb 4, 卯=Mar 6, ...)
  const mmdd = month * 100 + day;
  const baziYear = mmdd < 204 ? year - 1 : year;
  const yearStemIdx = ((baziYear - 4) % 10 + 10) % 10;
  const yearBranchIdx = ((baziYear - 4) % 12 + 12) % 12;

  // Month branch (0=寅 .. 11=丑)
  let mOffset = 11; // 丑 (Jan 6 – Feb 3)
  if (mmdd >= 204 && mmdd < 306) mOffset = 0; // 寅
  else if (mmdd >= 306 && mmdd < 405) mOffset = 1; // 卯
  else if (mmdd >= 405 && mmdd < 506) mOffset = 2; // 辰
  else if (mmdd >= 506 && mmdd < 606) mOffset = 3; // 巳
  else if (mmdd >= 606 && mmdd < 707) mOffset = 4; // 午
  else if (mmdd >= 707 && mmdd < 808) mOffset = 5; // 未
  else if (mmdd >= 808 && mmdd < 908) mOffset = 6; // 申
  else if (mmdd >= 908 && mmdd < 1008) mOffset = 7; // 酉
  else if (mmdd >= 1008 && mmdd < 1107) mOffset = 8; // 戌
  else if (mmdd >= 1107 && mmdd < 1207) mOffset = 9; // 亥
  else if (mmdd >= 1207 || mmdd < 106) mOffset = 10; // 子
  const monthBranchIdx = (mOffset + 2) % 12;
  // 五虎遁月干：甲己丙作首(2), 乙庚戊為頭(4), 丙辛尋庚起(6), 丁壬壬位流(8), 戊癸甲上求(0)
  const monthStemStart = [2, 4, 6, 8, 0][yearStemIdx % 5];
  const monthStemIdx = (monthStemStart + mOffset) % 10;

  // Day pillar via exact Julian Day Number (2000-01-01 JDN=2451545 -> 戊午 idx=54)
  const jdn = gregorianToJdn(year, month, day);
  const dayCycle = ((jdn + 49) % 60 + 60) % 60;
  const dayStemIdx = dayCycle % 10;
  const dayBranchIdx = dayCycle % 12;

  // Hour pillar (12 時辰 + 五鼠遁時干)
  let hourPillar = '未知時辰';
  let hourStem = '';
  let hourBranch = '';
  const hasHour = Number.isInteger(hourNum) && hourNum >= 0 && hourNum <= 23;
  if (hasHour) {
    const hBranchIdx = Math.floor(((hourNum + 1) % 24) / 2); // 23-00 => 0(子)
    const hourStemStart = [0, 2, 4, 6, 8][dayStemIdx % 5];
    const hourStemIdx = (hourStemStart + hBranchIdx) % 10;
    hourStem = HEAVENLY_STEMS[hourStemIdx];
    hourBranch = EARTHLY_BRANCHES[hBranchIdx];
    hourPillar = hourStem + hourBranch;
  }

  const yearPillar = HEAVENLY_STEMS[yearStemIdx] + EARTHLY_BRANCHES[yearBranchIdx];
  const monthPillar = HEAVENLY_STEMS[monthStemIdx] + EARTHLY_BRANCHES[monthBranchIdx];
  const dayPillar = HEAVENLY_STEMS[dayStemIdx] + EARTHLY_BRANCHES[dayBranchIdx];
  const dayMaster = HEAVENLY_STEMS[dayStemIdx];
  const dayMasterElement = STEM_ELEMENT[dayMaster];

  const elements = { 金: 0, 木: 0, 水: 0, 火: 0, 土: 0 };
  const chars = [
    HEAVENLY_STEMS[yearStemIdx], EARTHLY_BRANCHES[yearBranchIdx],
    HEAVENLY_STEMS[monthStemIdx], EARTHLY_BRANCHES[monthBranchIdx],
    HEAVENLY_STEMS[dayStemIdx], EARTHLY_BRANCHES[dayBranchIdx],
  ];
  if (hasHour) chars.push(hourStem, hourBranch);
  for (const ch of chars) {
    const el = STEM_ELEMENT[ch] || BRANCH_ELEMENT[ch];
    if (el) elements[el] += 1;
  }

  return {
    birthDate: dateIso,
    zodiac: ZODIAC_ANIMALS[yearBranchIdx],
    yearPillar,
    monthPillar,
    dayPillar,
    hourPillar,
    dayMaster: `${dayMaster}（${dayMasterElement}）`,
    elements,
  };
}

app.post('/api/vance/bazi', requireFirebaseAuth, async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const mode = body.mode === 'daily' ? 'daily' : 'chart';
  const birthDate = String(body.birthDate || '').trim();
  const gender = body.gender === '女' ? '女' : '男';
  const question = String(body.question || '').trim().slice(0, 300);
  const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(String(body.targetDate || '').trim())
    ? String(body.targetDate).trim()
    : new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);

  let hourNum = null;
  if (body.birthHour !== undefined && body.birthHour !== null && body.birthHour !== '') {
    const parsedH = Number(body.birthHour);
    if (Number.isInteger(parsedH) && parsedH >= 0 && parsedH <= 23) hourNum = parsedH;
  } else if (typeof body.birthTime === 'string' && /^\d{1,2}:\d{2}$/.test(body.birthTime.trim())) {
    hourNum = parseInt(body.birthTime.split(':')[0], 10);
  }

  const chart = computeBaZiChart(birthDate, hourNum);
  if (!chart) {
    return res.status(400).json({ error: '請輸入正確嘅西曆出生日期（YYYY-MM-DD）。' });
  }

  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({ error: '後端未設定 GEMINI_API_KEY，暫時未能由 Master Vance 解盤。' });
  }

  const elStr = Object.entries(chart.elements).map(([k, v]) => `${k}${v}`).join('、');
  const todayChart = computeBaZiChart(targetDate, 12);

  try {
    if (mode === 'daily') {
      const dailySchema = {
        type: 'object',
        properties: {
          score: { type: 'number' },
          luckColor: { type: 'string' },
          luckDir: { type: 'string' },
          luckNumber: { type: 'string' },
          suitable: { type: 'string' },
          avoid: { type: 'string' },
          report: { type: 'string' },
        },
        required: ['score', 'luckColor', 'luckDir', 'suitable', 'avoid', 'report'],
      };
      const interaction = await runGeminiInteraction(ai, {
        model: 'gemini-helium',
        system_instruction:
          '你係 OneCorp 風水命理師 Master Vance，精通傳統子平八字同流日干支生剋。用優雅自然嘅香港繁體中文回覆老闆 Alex，理性務實、唔迷信恐嚇，輸出嚴格 JSON。',
        input:
          `命主資料：Alex（${gender}），西曆出生 ${chart.birthDate}，生肖屬${chart.zodiac}\n` +
          `四柱八字：年柱【${chart.yearPillar}】、月柱【${chart.monthPillar}】、日柱【${chart.dayPillar}】、時柱【${chart.hourPillar}】\n` +
          `日主：${chart.dayMaster}｜五行分佈：${elStr}\n` +
          `測算日期：${targetDate}（流日干支：${todayChart.yearPillar}年 ${todayChart.monthPillar}月 ${todayChart.dayPillar}日）\n` +
          (question ? `老闆特別想問：${question}\n` : '') +
          '請根據原局八字與今日流日干支作用，計算今日運程：\n' +
          '- score：綜合運勢分數（55–98 整數）\n' +
          '- luckColor：今日幸運顏色（簡短 2–6 字）\n' +
          '- luckDir：今日吉方（例：東南／正北）\n' +
          '- luckNumber：今日幸運數字（例：3、8）\n' +
          '- suitable：今日宜（精簡 2–3 項）\n' +
          '- avoid：今日忌（精簡 2–3 項）\n' +
          '- report：嚴格用換行分隔！第一行必為「結論先行：一句話總結。」\\n之後逐行用\\n【事業與財運】1–2句精簡重點\\n【人緣與感情】1–2句精簡重點\\n【健康與心境】1–2句精簡重點\\n【Master Vance 溫馨提點】1句具體貼士（絕唔好寫成大段長文）。',
        response_format: { type: 'text', mime_type: 'application/json', schema: dailySchema },
        generation_config: { thinking_level: 'minimal', max_output_tokens: 750 },
        store: false,
      }, 25000);
      const parsed = parseGeminiJson(interaction?.output_text || '{}');
      return res.json({
        ok: true,
        mode: 'daily',
        targetDate,
        todayPillar: `${todayChart.yearPillar}年 ${todayChart.monthPillar}月 ${todayChart.dayPillar}日`,
        chart,
        daily: {
          score: Math.max(1, Math.min(100, Math.round(Number(parsed.score) || 78))),
          luckColor: String(parsed.luckColor || '翠綠色').slice(0, 20),
          luckDir: String(parsed.luckDir || '東南方').slice(0, 20),
          luckNumber: String(parsed.luckNumber || '3、8').slice(0, 20),
          suitable: String(parsed.suitable || '專注規劃、洽談合作').slice(0, 80),
          avoid: String(parsed.avoid || '衝動消費、熬夜').slice(0, 80),
          report: String(parsed.report || '').trim(),
        },
      });
    }

    const interaction = await runGeminiInteraction(ai, {
      model: 'gemini-helium',
      system_instruction:
        '你係 OneCorp 風水命理師 Master Vance，精通子平八字與傳統命理。用簡潔優雅嘅香港繁體中文為老闆 Alex 解盤（務實正面、每段只寫 2 句精簡重點，唔好寫長篇大論）。\n' +
        '格式：第一行必為「結論先行：一句話概括核心格局與最大優勢。」\n' +
        '之後每段單獨換行：\n【命局與日主性格】\n【五行喜忌與開運方向】\n【事業與財運格局】\n【感情人緣與健康養生】\n【2026 丙午流年重點與行動建議】',
      input:
        `命主資料：Alex（${gender}），西曆出生 ${chart.birthDate}，生肖屬${chart.zodiac}\n` +
        `四柱八字：年柱【${chart.yearPillar}】、月柱【${chart.monthPillar}】、日柱【${chart.dayPillar}】、時柱【${chart.hourPillar}】\n` +
        `日主：${chart.dayMaster}｜五行分佈：${elStr}\n` +
        (question ? `老闆特別想了解：${question}` : '請幫老闆詳批一生八字格局與今年流年運勢。'),
      generation_config: { thinking_level: 'minimal', max_output_tokens: 900 },
      store: false,
    }, 25000);
    const report = (interaction?.output_text || '').trim();
    if (!report) return res.status(502).json({ error: 'Master Vance 暫時未能完成解盤，請稍後再試。' });
    return res.json({ ok: true, mode: 'chart', chart, report });
  } catch (err) {
    console.error('Vance BaZi error:', err?.message || err);
    if (isRateLimitError(err)) {
      return res.status(429).json({ error: 'Gemini 免費配額暫時已達上限，系統會自動切換備用模型，請稍候片刻再試。' });
    }
    return res.status(Number(err?.status) === 504 ? 504 : 502).json({ error: err?.message || 'Master Vance 排盤計算失敗，請稍後再試。' });
  }
});

/* ---- 6. Existing Finnhub Endpoints ---- */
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
        signal: AbortSignal.timeout(10000),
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
      high: typeof q.h === 'number' && Number.isFinite(q.h) ? q.h : null,
      low: typeof q.l === 'number' && Number.isFinite(q.l) ? q.l : null,
      open: typeof q.o === 'number' && Number.isFinite(q.o) ? q.o : null,
      source: 'Finnhub',
      at: new Date().toLocaleString('zh-HK'),
    });
  } catch (err) {
    console.error('Finnhub proxy error:', err?.message || err);
    return res.status(502).json({ error: '連線 Finnhub 失敗，請稍後再試。' });
  }
});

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

function loadPublicFirebaseConfig() {
  try {
    const cfgPath = path.join(ROOT, 'firebase-applet-config.json');
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || !parsed.projectId || !parsed.apiKey) {
      return null;
    }
    return {
      projectId: String(parsed.projectId || ''),
      appId: String(parsed.appId || ''),
      apiKey: String(parsed.apiKey || ''),
      authDomain: String(parsed.authDomain || ''),
      firestoreDatabaseId: String(parsed.firestoreDatabaseId || ''),
      storageBucket: String(parsed.storageBucket || ''),
      messagingSenderId: String(parsed.messagingSenderId || ''),
      measurementId: String(parsed.measurementId || ''),
      oAuthClientId: String(parsed.oAuthClientId || ''),
    };
  } catch {
    return null;
  }
}

app.get('/healthz', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  return res.json({ ok: true });
});

app.get(['/firebase-applet-config.json', '/api/firebase-config'], (req, res) => {
  const cfg = loadPublicFirebaseConfig();
  if (!cfg) {
    return res.status(503).json({ error: 'Firebase 設定檔尚未就緒。' });
  }
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  return res.json(cfg);
});

app.get(['/', '/index.html'], (req, res) => {
  try {
    let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const cfg = loadPublicFirebaseConfig();
    if (cfg) {
      const safeJson = JSON.stringify(cfg).replace(/</g, '\\u003c');
      const inject = `<script>window.__ONECORP_FIREBASE_CONFIG__=${safeJson};</script>\n`;
      if (html.includes('<script type="module" src="firebase-client.js"></script>')) {
        html = html.replace(
          '<script type="module" src="firebase-client.js"></script>',
          `${inject}<script type="module" src="firebase-client.js"></script>`
        );
      } else {
        html = html.replace('</body>', `${inject}</body>`);
      }
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    return res.send(html);
  } catch {
    return res.sendFile(path.join(ROOT, 'index.html'));
  }
});

app.use(
  express.static(ROOT, {
    index: false,
    dotfiles: 'ignore',
    etag: false,
    setHeaders(res) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    },
  })
);

app.listen(PORT, HOST, () => {
  console.log(`OneCorp server running at http://${HOST}:${PORT}`);
  // Built-in 60-second background scheduler: checks live bus ETA alerts, calendar reminders, morning briefing & scheduled pushes automatically while server is running
  setTimeout(() => {
    runCronChecks({ source: 'internal' }).catch((e) => console.warn('Initial cron tick error:', e?.message || e));
  }, 15000).unref?.();
  setInterval(() => {
    runCronChecks({ source: 'internal' }).catch((e) => console.warn('Internal cron tick error:', e?.message || e));
  }, 60000).unref?.();
});
