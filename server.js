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
const { lookupUrlsInText, searchWeb, sanitizeFakeFollowup, buildFallbackAnswer, isCounterQuestionOnly } = require('./lib/web-lookup');
const { guardCompletionClaims, stripEmojis } = require('./lib/evidence-guard');
const { generateSimpleDiagram } = require('./lib/diagram-svg');
const { parseWeatherIntent, parseMapIntent, fetchWeatherReport, fetchMapReport } = require('./lib/weather-map');
const { getUsMarketSession } = require('./lib/us-market-calendar');
const {
  isAlpacaConfigured,
  getMarketDataDiagnostics,
  fetchFinnhubQuoteCached,
  fetchFinnhubNewsCached,
  syncFinnhubHolidaysOnce,
  fetchSessionCandles,
  screenUsMarket,
  fetchVerifiedQuotesBatch,
} = require('./lib/market-data');
const {
  isFirestorePersistenceReady,
  getPersistenceStatus,
  hydrateEvelynState,
  persistEvelynState,
  hydratePendingDrafts,
  persistPendingDrafts,
  hydrateRuntimeSchedule,
  persistRuntimeSchedule,
  hydrateAutonomousQueue,
  persistAutonomousQueue,
  claimTickIdempotency,
  hasSignalBeenProcessed,
  markSignalProcessed,
  getLastDeepScanMs,
  markDeepScanNow,
} = require('./lib/evelyn-store');
const {
  SHORT_TERM_DEFAULTS,
  MAX_CONCURRENT_POSITIONS,
  SESSION_PROFILES,
  getSessionProfile,
  getRecommendedScanIntervalMin,
  EVELYN_SCAN_UNIVERSE,
  pickRotatingScanBatch,
  buildLastScanReport,
  computeSessionIndicators,
  runDeterministicShortTermCycle,
  fetchShortTermIndicatorsMap,
  attachRiskBounds,
  evaluateHardRiskExits,
  computeTradingStats,
  generateFollowSignals,
  formatIndicatorsForPrompt,
} = require('./lib/short-term-trader');
const { lookupNearbyBuses } = require('./lib/nearby-bus');
const { createToolRegistry } = require('./lib/tool-registry');
const { runMultiAgentCollaboration } = require('./lib/multi-agent-orchestrator');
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

let cloudRuntimeHydratedOnce = false;
let cloudRuntimeHydratingPromise = null;

async function ensureCloudRuntimeHydrated() {
  if (cloudRuntimeHydratedOnce) return;
  if (cloudRuntimeHydratingPromise) return cloudRuntimeHydratingPromise;
  cloudRuntimeHydratingPromise = (async () => {
    await Promise.all([
      hydrateEvelynState(readRuntimeJson, writeRuntimeJson).catch(() => null),
      hydratePendingDrafts(readRuntimeJson, writeRuntimeJson).catch(() => null),
      hydrateRuntimeSchedule(readRuntimeJson, writeRuntimeJson).catch(() => null),
      hydrateAutonomousQueue(readRuntimeJson, writeRuntimeJson).catch(() => null),
    ]);
    cloudRuntimeHydratedOnce = true;
    evelynHydratedOnce = true;
    pendingDraftsHydratedOnce = true;
  })().finally(() => {
    cloudRuntimeHydratingPromise = null;
  });
  return cloudRuntimeHydratingPromise;
}

function recordAutonomousOutput({ task = null, activity = null, lastDailyBazi = null } = {}) {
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

    if (task || activity || lastDailyBazi) {
      const pending = readRuntimeJson('pending.json', { drafts: [], health: {} });
      if (task && task.id) {
        const prevTasks = Array.isArray(pending.autonomousTasks) ? pending.autonomousTasks : [];
        pending.autonomousTasks = [task, ...prevTasks.filter((t) => t && String(t.id) !== String(task.id))].slice(0, 30);
      }
      if (activity && activity.id) {
        const prevActs = Array.isArray(pending.activityFeed) ? pending.activityFeed : [];
        pending.activityFeed = [activity, ...prevActs.filter((a) => a && a.id !== activity.id)].slice(0, 50);
      }
      if (lastDailyBazi && typeof lastDailyBazi === 'object' && lastDailyBazi.targetDate) {
        pending.lastDailyBazi = lastDailyBazi;
      }
      writeRuntimeJson('pending.json', pending);
      persistAutonomousQueue(readRuntimeJson).catch(() => null);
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

function recordPushLog({ title, body, url, sent, total, ok, error }) {
  const now = Date.now();
  const hkTime = new Date(now).toLocaleString('zh-HK', { timeZone: 'Asia/Hong_Kong', hour12: false });
  const entry = {
    id: `pl-${now}-${Math.random().toString(36).slice(2, 6)}`,
    at: now,
    hkTime,
    title: stripEmojis(title).slice(0, 80),
    sent: Number(sent) || 0,
    total: Number(total) || 0,
    ok: Boolean(ok),
    error: String(error || '').slice(0, 160),
  };
  try {
    const logs = readRuntimeJson('push_logs.json', { items: [] });
    const items = Array.isArray(logs.items) ? logs.items : [];
    items.unshift(entry);
    writeRuntimeJson('push_logs.json', { items: items.slice(0, 60), updatedAt: new Date().toISOString() });
  } catch {
    // Non-fatal
  }
  if (!ok) {
    try {
      const pending = readRuntimeJson('pending.json', { drafts: [], health: {} });
      const missed = Array.isArray(pending.missedPushes) ? pending.missedPushes : [];
      missed.unshift({
        id: entry.id,
        at: now,
        hkTime,
        title: entry.title,
        body: stripEmojis(body).slice(0, 220),
        url: String(url || '/'),
        reason: entry.error || '未配對手機通知訂閱或推送失敗',
      });
      pending.missedPushes = missed.slice(0, 20);
      writeRuntimeJson('pending.json', pending);
    } catch {
      // Non-fatal
    }
  }
}

async function dispatchWebPush(payloadObj) {
  configureWebPush();
  const cleanPayload = {
    ...payloadObj,
    title: stripEmojis(payloadObj?.title || 'OneCorp 提醒').trim().slice(0, 80),
    body: stripEmojis(payloadObj?.body || '').trim().slice(0, 260),
    url: String(payloadObj?.url || '/'),
  };
  const data = readRuntimeJson('push.json', { subscriptions: [] });
  const subs = Array.isArray(data.subscriptions) ? data.subscriptions : [];
  if (!subs.length) {
    recordPushLog({ ...cleanPayload, sent: 0, total: 0, ok: false, error: '未配對手機通知訂閱（0 部裝置）' });
    return { sent: 0, total: 0, ok: false, lastError: '未配對手機通知訂閱（0 部裝置）', fallbackSaved: true };
  }

  const body = JSON.stringify(cleanPayload);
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
  const ok = sent > 0;
  recordPushLog({ ...cleanPayload, sent, total: kept.length, ok, error: ok ? '' : (lastError || '推送失敗') });
  return { sent, total: kept.length, ok, lastError, fallbackSaved: !ok };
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
      error: '請先撳右上角「設定」登入帳號先可使用後端服務（未登入唔可以呼叫）。',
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
  if (!s || /^(?:HKD|HK\$|USD|US\$|RMB|CNY|港幣|港元|\$)?\s*[\d,.\-\s*xX]+$/i.test(s)) return fallback || '未識別商戶';
  return s.slice(0, 60);
}

function extractHkAmount(t, opts) {
  const allowLooseDollar = Boolean(opts && opts.allowLooseDollar);
  // 1) Explicit labeled transaction amount (highest priority)
  const labeled = t.match(/(?:轉賬金額|轉帳金額|交易金額|付款金額|扣款金額|扣賬金額|入帳金額|收款金額|消費金額|實付金額|存款金額|轉入金額|轉出金額|總金額|金額|Payment\s*amount|Credit\s*amount|Debit\s*amount|Transfer\s*amount|Amount|Total\s*Amount|Total|Transferred|Debited|Paid(?:\s+amount)?)(?:[：:\s]|為){0,6}(?:HKD|HK\$|港幣|港元|\$)\s*([\d,]+\.?\d*)/i);
  if (labeled) {
    const val = Number(labeled[1].replace(/,/g, ''));
    if (Number.isFinite(val) && val > 0) return { amount: Math.round(val * 100) / 100, explicit: true };
  }
  // 2) Transaction verb right before currency amount (e.g. "轉賬 HKD60.00 至...", "支付 48.00元", "-HK$15.50")
  const verbAmt = t.match(/(?:已轉賬|轉賬|轉帳|已過數|過數|已付款|付款|支付|扣除|扣賬|簽帳|消費|存入|收到)[\s\-—–:：]{0,4}(?:HKD|HK\$|港幣|港元|\$)\s*([\d,]+\.?\d*)/i)
    || t.match(/(?:已轉賬|轉賬|轉帳|已過數|過數|已付款|付款|支付|扣除|扣賬|簽帳|消費|存入|收到)[\s\-—–:：]{0,4}([\d,]+\.?\d*)\s*(?:元|港元|港幣)/i)
    || t.match(/-\s*(?:HKD|HK\$|港幣|港元|\$)\s*([\d,]+\.?\d*)/i)
    || t.match(/(?:HKD|HK\$|港幣|港元|\$)\s*([\d,]+\.?\d*)\s*(?:至|予|給)/i);
  if (verbAmt) {
    const val = Number(verbAmt[1].replace(/,/g, ''));
    if (Number.isFinite(val) && val > 0) return { amount: Math.round(val * 100) / 100, explicit: true };
  }
  // 3) First currency match on a non-promo line (stripping remaining-balance clauses so Octopus balance never looks like spend)
  const promoLineRe = /優惠|推薦|回贈|禮券|賺取|現金券|最高|高達|可獲|送您|迎新|獎賞|權益|保額|保障|信用額|新增.{0,6}權益|升級.{0,6}權益|promo|reward|cashback|rebate|referral|up\s*to|credit\s*limit|coverage/i;
  const currencyRe = allowLooseDollar
    ? /(?:HKD|HK\$|港幣|港元|\$)\s*([\d,]+\.?\d*)/i
    : /(?:HKD|HK\$|港幣|港元)\s*([\d,]+\.?\d*)/i;
  const lines = t.split('\n');
  for (const line of lines) {
    if (!line.trim() || promoLineRe.test(line)) continue;
    const noBal = line
      .replace(/(?:現時|最新|可用|剩餘|新)?餘額(?:為|係|[:：\s])*(?:HKD|HK\$|港幣|港元|\$)?\s*[\d,.]+/gi, '')
      .replace(/(?:remaining|new|current)\s+balance[:\s]*(?:HKD|HK\$|\$)?\s*[\d,.]+/gi, '');
    if (!noBal.trim()) continue;
    const m = noBal.match(currencyRe) || (!allowLooseDollar && noBal.match(/\$\s*([\d,]+\.\d{2})/));
    if (m) {
      const val = Number(m[1].replace(/,/g, ''));
      if (Number.isFinite(val) && val > 0) return { amount: Math.round(val * 100) / 100, explicit: false };
    }
  }
  return null;
}

function extractBilingualField(text, labelRe) {
  const lines = String(text || '').split('\n').map((l) => l.trim());
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const m = line.match(labelRe);
    if (!m) continue;
    const inlineVal = String(m[1] || '').trim();
    if (inlineVal && !/[：:]$/.test(inlineVal)) return inlineVal;
    for (let j = i + 1; j <= i + 2 && j < lines.length; j++) {
      const next = lines[j];
      if (!next) continue;
      if (/[：:]$/.test(next)) continue;
      if (/^(?:payer|payee|beneficiary|payment|account|reference|transaction|message|fps|date|amount|bank|付款人|受款人|收款人|匯款人|付款日期|付款金額|存款戶口|參考編號|交易編號|給受款人的訊息)[^：:]{0,24}[：:]/i.test(next)) {
        continue;
      }
      return next;
    }
  }
  return '';
}

function parseHkPaymentText(rawText, explicitSource) {
  const t = normalizePaymentText(rawText);
  if (!t) return null;
  const srcHint = String(explicitSource || '').trim().slice(0, 40);

  if (/驗證碼|一次性密碼|登入密碼|verification\s*code|\bOTP\b/i.test(t) && !/已支付|已付款|已過數|已轉賬|已轉帳|you\s+paid/i.test(t)) {
    return { amount: 0, merchant: '驗證碼短訊', source: srcHint || '系統短訊', raw: t.slice(0, 600), ignore: true, ignoreReason: '驗證碼／一次性密碼短訊，唔計開支。' };
  }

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

  if ((/八達通|Octopus/i.test(t) && /沒有收費|no\s*charge/i.test(t)) || (/九巴月票|kmb\s*monthly\s*pass|月票拍卡|月票乘搭/i.test(t) && !/購買月票|續期月票|買月票/.test(t))) {
    return { amount: 0, merchant: '月票／零收費拍卡', source: srcHint || '八達通', raw: t.slice(0, 600), ignore: true, ignoreReason: '九巴月票拍卡或沒有收費，唔逐程計開支。' };
  }

  // Internal wallet top-ups (左手交右手 — ignore ONLY when not also a real PayMe spending/transfer email)
  const isPayMeSpend = /你已向.{1,45}過數|你已(?:透過\s*PayMe\s*)?付款給|you(?:'ve| have)?\s+paid/i.test(t);
  if (/\bPayMe\b/i.test(t) && !isPayMeSpend && /增值|top[\s-]*up|已從.*戶口轉入|從.*銀行轉入|自動增值/i.test(t)) {
    return { amount: 0, merchant: 'PayMe 增值（內部轉帳）', source: 'PayMe 增值', raw: t.slice(0, 600), ignore: true, ignoreReason: 'PayMe 增值屬內部轉帳，唔當開支。' };
  }
  if (/AlipayHK|支付寶香港/i.test(t) && !/向.{1,40}(?:支付|付款)|通過.{1,40}授權/.test(t) && /增值|top[\s-]*up|充值/i.test(t)) {
    return { amount: 0, merchant: 'AlipayHK 增值（內部轉帳）', source: 'AlipayHK 增值', raw: t.slice(0, 600), ignore: true, ignoreReason: 'AlipayHK 增值屬內部轉帳，唔當開支。' };
  }
  if (/八達通|Octopus/i.test(t) && /自動增值|auto[\s-]*add|top[\s-]*up|增值/i.test(t)) {
    return { amount: 0, merchant: '八達通增值（內部轉帳）', source: '八達通增值', raw: t.slice(0, 600), ignore: true, ignoreReason: '八達通增值屬內部轉帳，待拍卡消費時再計。' };
  }

  // Incoming money / reimbursements / salary -> record as kind: 'income'
  const isIncoming = /你已收到|收到.*(?:款項|轉賬|轉帳|轉數快|過數)|已存入|已收款|已向你過數|向你過數|已過數給你|paid you|sent you|credit\s*advice|credited\s+(?:to\s+)?your(?:\s+account)?|account(?:\s+no\.?)?\s+credited|轉[賬帳]存款|存入(?:您|你)的?戶口|incoming\s*fps|轉數快收款|出糧|薪金|月薪|salary|payroll/i.test(t)
    && !/你已付款|你已向.{1,40}過數|付款給|已支付|已轉賬|已轉帳|直接付款授權|you paid|you have paid|debited|debit\s*advice|從(?:您|你)的?戶口(?:轉[賬帳]|扣除|扣[賬帳])/i.test(t);
  if (isIncoming) {
    const amt = extractHkAmount(t, { allowLooseDollar: true });
    if (amt) {
      const isSalary = /出糧|薪金|月薪|salary|payroll/i.test(t);
      const isPayMe = /\bPayMe\b|過數/i.test(t);
      const isFps = /轉數快|\bFPS\b|Faster Payment/i.test(t);
      let sender = '';
      if (isSalary) {
        sender = '出糧／薪金';
      } else {
        sender =
          extractBilingualField(t, /^(?:Payer|付款人|匯款人)\s*[：:][ \t]*(.*)$/i)
          || (t.match(/(?:^|\n|交易\s+)([^\n。\-:：]{1,40}?)\s*(?:已向你過數|向你過數|已過數給你)/)
            || t.match(/收到\s*([^\n,，。()]{1,40}?)\s*(?:過數|轉賬|轉帳|轉數快|付款)/)
            || t.match(/([A-Za-z0-9\u4e00-\u9fff &.'\-]{2,40}?)\s+(?:paid|sent)\s+you/i)
            || t.match(/(?:付款人|匯款人|from)[：: \t]+([^\n,，。()]{1,40})/i)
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
        (t.match(/(?:於|在|商戶[：:\s]*|\bat\s+)\s*([^\n,，。()$￥]{2,36}?)(?=\s*(?:付款|消費|扣除|支付|HKD|HK\$|港幣|港元|\$|-\s*(?:HKD|HK\$|港幣|港元|\$)|，|,|。|$))/i)
          || t.match(/(?:於|在|商戶[：:\s]*|\bat\s+)([^\n,，。()]{2,40})/i)
          || [])[1] || '八達通消費';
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
      const rawMerch =
        (t.match(/通過\s*([^\n,，。()]{2,40}?)\s*授權/)
          || t.match(/向\s*([^\n,，。()]{2,40}?)\s*(?:成功)?(?:支付|付款)/)
          || t.match(/(?:於|在)(?!\s*(?:\d{1,2}月|\d{4}[-/年]))\s*([^\n,，。()]{2,40}?)\s*(?:成功)?(?:消費|付款|支付)/)
          || t.match(/商戶[名稱]*[：:\s]+([^\n,，。()]{2,40})/)
          || t.match(/\b(?:at|to)\s+([A-Za-z0-9\u4e00-\u9fff &.'\-*/]{2,40})/i)
          || [])[1] || 'AlipayHK 消費';
      const merch = String(rawMerch).replace(/\s*(?:成功|完成)\s*$/, '').trim();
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
  if (/\bPayMe\b/i.test(t) || /你已付款給|你已向.{1,40}過數/.test(t)) {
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
        extractBilingualField(t, /^(?:Payee(?:\s*name)?|Beneficiary(?:\s*name)?|受款人(?:名稱)?|收款人(?:名稱)?)\s*[：:][ \t]*(.*)$/i)
        || (t.match(/(?:受款人|收款人)[名稱戶口]*[：: \t]+([^\n。()]{1,45})/)
          || t.match(/(?:HKD|HK\$|港幣|\$)\s*[\d,.]+\s*至\s*([^\n。()]{1,45})/i)
          || t.match(/(?:轉賬|轉帳|付款)(?:予|給|至)\s*([^\n,，。()]{1,40})/)
          || t.match(/(?:payee|beneficiary)(?:\s*name)?[: \t]+([A-Za-z0-9\u4e00-\u9fff &.,'*\-/]{2,45})/i)
          || t.match(/\bto\s+(?!(?:HKD|HK\$|USD|US\$|RMB|CNY|\$|your\b|the\b|this\b|view\b|check\b|confirm\b|log\s*in\b|details\b|continue\b|learn\b|manage\b|update\b|receive\b|protect\b|prevent\b|recipient\b|hsbc\b|online\b|mobile\b|credit\b|debit\b))([A-Za-z0-9\u4e00-\u9fff &.,'*\-/]{2,45})/i)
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
  const hasTxnSignal = /你已付款|你已向|已過數|已轉賬|已轉帳|成功通過|已扣賬|已扣款|扣賬|扣款|已支付|已簽帳|已簽賬|簽帳|簽賬|消費|轉賬金額|轉帳金額|交易金額|付款金額|交易成功|交易通知|付款通知|直接付款授權|you paid|you have paid|debited|payment confirmation|transaction alert|direct debit|transfer/i.test(t);
  const bankMatch = t.match(/(HSBC|滙豐|恒生|Hang Seng|中銀|BOCHK|渣打|SCB|Standard Chartered|Mox|ZA Bank|Citibank|花旗|DBS|星展|東亞|BEA|AE|Amex)/i);
  const amt = hasTxnSignal ? extractHkAmount(t, { allowLooseDollar: false }) : null;
  if (amt) {
    const isTransfer = /直接付款授權|轉賬|轉帳|transfer|direct debit/i.test(t);
    const merch =
      extractBilingualField(t, /^(?:Payee(?:\s*name)?|Beneficiary(?:\s*name)?|受款人(?:名稱)?|收款人(?:名稱)?)\s*[：:][ \t]*(.*)$/i)
      || (t.match(/(?:受款人|收款人)[名稱戶口]*[：: \t]+([^\n。()]{1,45})/)
        || t.match(/(?:HKD|HK\$|港幣|\$)\s*[\d,.]+\s*至\s*([^\n。()]{1,45})/i)
        || t.match(/(?:商戶[名稱]*|payee|merchant)[：: \t]+([^\n。()]{1,45})/i)
        || t.match(/(?:\bat\s+|\bto\s+)(?!(?:HKD|HK\$|USD|US\$|RMB|CNY|\$|your\b|the\b|this\b|view\b|check\b|confirm\b|log\s*in\b|details\b|continue\b|learn\b|manage\b|update\b|receive\b|protect\b|prevent\b|recipient\b|hsbc\b|online\b|mobile\b|credit\b|debit\b))([A-Za-z0-9\u4e00-\u9fff &.'\-*/]{2,42})/i)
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

async function liveLookupNearbyBuses(opts = {}) {
  return lookupNearbyBuses({
    ...opts,
    getKmbStopMap,
    fetchStopEta: (stopId) => fetchJsonSafe(`${KMB_BASE}/stop-eta/${encodeURIComponent(stopId)}`, 7000),
  });
}

function buildOneCorpToolRegistry() {
  return createToolRegistry({
    readRuntimeJson,
    writeRuntimeJson,
    liveLookupBusEta,
    liveLookupNearbyBuses,
    fetchExtendedUsQuote,
    fetchFinnhubCompanyNews,
    fetchShortTermIndicatorsMap,
    liveLookupPlaces,
    computeBaZiChart,
    dispatchWebPush,
    scheduleOneShotPush,
    parseHkPaymentText,
    lookupUrlsInText,
    fetchWeatherReport,
    fetchMapReport,
    searchWeb,
    getUsMarketSession,
    generateSimpleDiagram: (opts) => generateSimpleDiagram({ ...opts, ai: getGeminiClient(), runGeminiUnified }),
    fetchImpl: fetch,
  });
}

app.post('/api/gemini', requireFirebaseAuth, async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
  const reqColleague = typeof body.colleague === 'string'
    ? body.colleague.trim().toLowerCase().slice(0, 40)
    : 'claire';
  const memory = sanitizeMemory(body.memory);
  const rawAgentMem = Array.isArray(body.agentMemories) ? body.agentMemories : [];
  const contextText =
    typeof body.context === 'string' && body.context.trim()
      ? body.context.trim().slice(0, 2600)
      : '';
  const clientRequestId = typeof body.clientRequestId === 'string' ? body.clientRequestId.trim().slice(0, 80) : '';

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

  const hkNow = new Date(Date.now() + 8 * 3600 * 1000);
  const todayIso = typeof body.todayIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.todayIso.trim())
    ? body.todayIso.trim()
    : hkNow.toISOString().slice(0, 10);

  // Merge authoritative server state (reminders.json) with client tool snapshot
  const remSnap = readRuntimeJson('reminders.json', { events: [], duties: [], commuteAlerts: [], sent: {} });
  const cState = body.clientState && typeof body.clientState === 'object' ? body.clientState : {};
  const serverAlerts = Array.isArray(remSnap.commuteAlerts) && remSnap.commuteAlerts.length
    ? remSnap.commuteAlerts
    : (Array.isArray(body.commuteAlerts) ? body.commuteAlerts : []);
  const serverEvents = Array.isArray(remSnap.events) && remSnap.events.length
    ? remSnap.events
    : (Array.isArray(body.calendarEvents) ? body.calendarEvents : []);
  const mergedPaper = remSnap.paperPortfolio && typeof remSnap.paperPortfolio === 'object'
    ? mergePaperPortfoliosSafe(sanitizePaperPortfolio(remSnap.paperPortfolio), cState.paperPortfolio ? sanitizePaperPortfolio(cState.paperPortfolio) : null, false).merged
    : (cState.paperPortfolio ? sanitizePaperPortfolio(cState.paperPortfolio) : null);

  const latestFbMatch = effectivePrompt.match(/老闆最新意見或要記住嘅習慣：「([\s\S]*?)」/);
  const latestTurnText = latestFbMatch ? latestFbMatch[1].trim() : effectivePrompt;
  const origOrderMatch = latestFbMatch ? effectivePrompt.match(/原本吩咐：「([\s\S]*?)」/) : null;
  const prevReportMatch = latestFbMatch ? effectivePrompt.match(/上次匯報：「([\s\S]*?)」/) : null;
  const followUpBits = [];
  if (origOrderMatch && origOrderMatch[1].trim()) followUpBits.push(`原本話題：${origOrderMatch[1].trim().slice(0, 200)}`);
  if (prevReportMatch && prevReportMatch[1].trim()) followUpBits.push(`上次討論重點：${prevReportMatch[1].trim().slice(0, 400)}`);
  const enrichedContextText = followUpBits.length
    ? `${followUpBits.join('\n')}${contextText ? `\n${contextText}` : ''}`.slice(0, 2800)
    : contextText;
  const rawLat = body.userLat !== undefined && body.userLat !== null && body.userLat !== '' ? Number(body.userLat) : NaN;
  const rawLng = body.userLng !== undefined && body.userLng !== null && body.userLng !== '' ? Number(body.userLng) : NaN;

  const stateCtx = {
    todayIso,
    userPrompt: latestTurnText,
    contextText: enrichedContextText,
    userLat: Number.isFinite(rawLat) ? rawLat : null,
    userLng: Number.isFinite(rawLng) ? rawLng : null,
    state: {
      drafts: Array.isArray(cState.drafts) ? cState.drafts.slice(0, 200) : [],
      expenses: Array.isArray(cState.expenses) ? cState.expenses.slice(0, 500) : [],
      watch: Array.isArray(cState.watch) ? cState.watch.slice(0, 100) : [],
      holdings: Array.isArray(cState.holdings) ? cState.holdings.slice(0, 100) : [],
      paperPortfolio: mergedPaper,
      budgetLimit: Number(cState.budgetLimit || remSnap.budgetStats?.budget || 0) || 0,
      commuteAlerts: serverAlerts.slice(0, 20),
      calendarEvents: serverEvents.slice(-200),
      healthLogs: cState.healthLogs && typeof cState.healthLogs === 'object' ? { ...cState.healthLogs } : {},
      fitness: cState.fitness && typeof cState.fitness === 'object' ? { ...cState.fitness } : {},
      baziProfile: cState.baziProfile && typeof cState.baziProfile === 'object'
        ? { ...cState.baziProfile }
        : {
            birthDate: typeof body.baziBirthDate === 'string' ? body.baziBirthDate : '',
            birthHour: Number.isInteger(Number(body.baziBirthHour)) ? String(body.baziBirthHour) : '',
          },
      episodes: Array.isArray(cState.episodes) ? cState.episodes.slice(0, 40) : [],
      memory,
      agentMemories: rawAgentMem.filter((m) => m && typeof m.text === 'string').slice(0, 50),
      pushPrefs: cState.pushPrefs && typeof cState.pushPrefs === 'object'
        ? { ...cState.pushPrefs }
        : { morningBriefing: remSnap.morningBriefing || { enabled: true, time: '08:00' } },
    },
    statePatch: {},
    receipts: [],
    actions: [],
  };

  const ai = getGeminiClient();
  const toolRegistry = buildOneCorpToolRegistry();
  const viaSophie = Boolean(body.viaSophie);
  const explicitRelays = Array.isArray(body.relayColleagues) ? body.relayColleagues : [];
  const primaryColleagueId = COLLEAGUE_PROFILES[reqColleague] ? reqColleague : 'claire';

  try {
    const result = await runMultiAgentCollaboration({
      ai,
      prompt: latestTurnText,
      primaryColleagueId,
      viaSophie,
      explicitRelays: body.enableHandoff === false ? [] : explicitRelays,
      colleagueProfiles: COLLEAGUE_PROFILES,
      toolRegistry,
      stateCtx,
      imageAttachment: attachedImage,
      contextText: enrichedContextText,
      clientRequestId,
      budgetMs: 28000,
    });

    // Record cross-colleague collaboration activity when multi-step relay actually ran
    let handoffActivity = null;
    if (Array.isArray(result.collaborationTrace) && result.collaborationTrace.length > 1) {
      const firstStep = result.collaborationTrace[0];
      const names = result.collaborationTrace.map((t) => t.colleagueName);
      handoffActivity = {
        id: `ho-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        colleague: firstStep.colleagueId,
        colleagueName: firstStep.colleagueName,
        role: names.join(' → '),
        kind: 'handoff',
        title: `跨部門工具協作：${latestTurnText.slice(0, 36)}`,
        summary: stripEmojis(result.text.split('\n').find(Boolean) || '').slice(0, 120),
        handoffChain: names,
        at: Date.now(),
        hkDate: todayIso,
        hkTime: new Date().toLocaleTimeString('zh-HK', { timeZone: 'Asia/Hong_Kong', hour: '2-digit', minute: '2-digit', hour12: false }),
      };
      recordAutonomousOutput({ activity: handoffActivity });
    }

    // Extract any newly learned safe memories added through the tool registry
    const learnedMemories = (result.receipts || [])
      .filter((r) => r && r.tool === 'memory_and_prefs_manage' && r.ok && r.changed && /^已記住/.test(r.after || ''))
      .map((r) => ({ category: '習慣', text: r.after.replace(/^已記住\s*(\[[^\]]+\]\s*)?/, '') }));

    return res.json({
      text: stripEmojis(result.text),
      receipts: result.receipts || [],
      diagrams: result.diagrams || [],
      statePatch: stateCtx.statePatch || {},
      collaborationTrace: result.collaborationTrace || [],
      taskState: result.taskState || 'done',
      learnedMemories,
      routedColleague: result.routedColleague,
      needsApproval: Boolean(result.needsApproval),
      actions: stateCtx.actions || [],
      handoffLog: result.handoffLog || [],
      ...(handoffActivity ? { handoffActivity } : {}),
    });
  } catch (err) {
    const status = Number(err?.status || err?.statusCode) || 502;
    const msg = String(err?.message || '');
    console.error('Gemini backend error:', status, msg);
    if (status === 429) {
      return res.status(429).json({ error: 'Gemini API 暫時達到配額上限，請稍後再試。' });
    }
    if (!ai) {
      return res.status(503).json({ error: '後端未設定 GEMINI_API_KEY，未能執行 AI 對話。' });
    }
    return res.status(502).json({ error: '呼叫後端 AI 失敗，未有改動資料庫，請稍後再試。' });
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
    if (/八達通|octopus/i.test(`${source} ${merchantInput}`) && /增值|top[\s-]*up|auto[\s-]*add|沒有收費|no\s*charge|月票拍卡|月票乘搭/i.test(merchantInput)) {
      parsed = {
        amount: 0,
        merchant: '八達通增值／月票拍卡',
        source: source || '八達通',
        raw: text || `${merchantInput} HK$${roundedRaw}`,
        ignore: true,
        ignoreReason: '八達通增值或月票零收費拍卡，唔逐程當開支。',
      };
    } else if (textParsed && !textParsed.ignore && textParsed.amountExplicit && textParsed.amount > 0 && Math.abs(textParsed.amount - roundedRaw) >= 0.01) {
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
  if (Boolean(body.dryRun)) {
    return res.json({
      ok: true,
      dryRun: true,
      parsed: {
        amount: parsed.amount,
        merchant: parsed.merchant,
        source: parsed.source,
        kind: parsed.kind || (parsed.refund ? 'refund' : 'expense'),
      },
      firestoreQueueReady: isFirestorePersistenceReady(),
    });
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
      persistPendingDrafts(pending.drafts, pending.recentFingerprints).catch(() => null);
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
  persistPendingDrafts(pending.drafts, pending.recentFingerprints).catch(() => null);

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

let pendingDraftsHydratedOnce = false;

app.get('/api/shortcut/pending', requireFirebaseAuth, async (req, res) => {
  await ensureCloudRuntimeHydrated().catch(() => null);
  const pending = readRuntimeJson('pending.json', { drafts: [], health: {} });
  const actStore = readRuntimeJson('agent_activity.json', { items: [], lastHeartbeatAt: null });
  return res.json({
    drafts: Array.isArray(pending.drafts) ? pending.drafts : [],
    health: pending.health && typeof pending.health === 'object' ? pending.health : {},
    paperPortfolio: pending.paperPortfolio && typeof pending.paperPortfolio === 'object' ? pending.paperPortfolio : null,
    autonomousTasks: Array.isArray(pending.autonomousTasks) ? pending.autonomousTasks : [],
    activityFeed: Array.isArray(pending.activityFeed) ? pending.activityFeed : [],
    lastDailyBazi: pending.lastDailyBazi && typeof pending.lastDailyBazi === 'object' ? pending.lastDailyBazi : null,
    recentActivity: Array.isArray(actStore.items) ? actStore.items.slice(0, 25) : [],
    lastHeartbeatAt: actStore.lastHeartbeatAt || null,
  });
});

app.post('/api/shortcut/ack', requireFirebaseAuth, async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const draftIds = new Set(Array.isArray(body.draftIds) ? body.draftIds.map(String) : []);
  const healthDates = new Set(Array.isArray(body.healthDates) ? body.healthDates.map(String) : []);
  const taskIds = new Set(Array.isArray(body.taskIds) ? body.taskIds.map(String) : []);
  const activityIds = new Set(Array.isArray(body.activityIds) ? body.activityIds.map(String) : []);
  const ackDailyBaziDate = String(body.ackDailyBaziDate || '').trim();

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
  if (ackDailyBaziDate && pending.lastDailyBazi?.targetDate === ackDailyBaziDate) {
    delete pending.lastDailyBazi;
  }
  writeRuntimeJson('pending.json', pending);
  if (draftIds.size) {
    await persistPendingDrafts(pending.drafts || [], pending.recentFingerprints || []).catch(() => null);
  }
  if (taskIds.size || activityIds.size || ackDailyBaziDate) {
    await persistAutonomousQueue(readRuntimeJson).catch(() => null);
  }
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

/* ---- Standalone Decoupled Gmail Read-Only OAuth Handoff (Strictly In-Memory RAM) ---- */
const gmailOauthSessions = new Map();
const GMAIL_OAUTH_STATE_RE = /^[a-f0-9]{24,96}$/i;

function pruneGmailOauthSessions() {
  const now = Date.now();
  for (const [k, s] of gmailOauthSessions.entries()) {
    if (!s) {
      gmailOauthSessions.delete(k);
      continue;
    }
    if (s.status === 'pending' && now - (s.createdAt || 0) > 10 * 60 * 1000) {
      gmailOauthSessions.delete(k);
    } else if (s.status !== 'pending' && now - (s.completedAt || s.createdAt || 0) > 3 * 60 * 1000) {
      gmailOauthSessions.delete(k);
    }
  }
  if (gmailOauthSessions.size > 30) {
    const oldest = Array.from(gmailOauthSessions.entries())
      .sort((a, b) => (a[1]?.createdAt || 0) - (b[1]?.createdAt || 0))
      .slice(0, gmailOauthSessions.size - 20);
    for (const [k] of oldest) gmailOauthSessions.delete(k);
  }
}

app.post('/api/gmail/oauth/start', requireFirebaseAuth, (req, res) => {
  pruneGmailOauthSessions();
  const state = String(req.body?.state || '').trim();
  if (!GMAIL_OAUTH_STATE_RE.test(state)) {
    return res.status(400).json({ ok: false, error: '無效授權驗證碼（state）。' });
  }
  gmailOauthSessions.set(state, {
    uid: req.firebaseUser.uid,
    status: 'pending',
    createdAt: Date.now(),
    completedAt: 0,
    accessToken: '',
    expiresIn: 0,
    email: '',
    error: '',
  });
  return res.json({ ok: true });
});

app.post('/api/gmail/oauth/complete', async (req, res) => {
  pruneGmailOauthSessions();
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const state = String(body.state || '').trim();
  if (!GMAIL_OAUTH_STATE_RE.test(state)) {
    return res.status(400).json({ ok: false, error: '授權驗證碼無效，請返 OneCorp 重新撳連接 Gmail。' });
  }
  const existing = gmailOauthSessions.get(state);
  if (existing && existing.status !== 'pending') {
    return res.status(400).json({ ok: false, error: '呢次授權已經處理過，請返 OneCorp 重新發起。' });
  }

  const saveSession = (patch) => {
    const now = Date.now();
    gmailOauthSessions.set(state, {
      uid: existing?.uid || '',
      createdAt: existing?.createdAt || now,
      completedAt: now,
      accessToken: '',
      expiresIn: 0,
      email: '',
      error: '',
      ...patch,
    });
  };

  const rawErr = String(body.error || '').trim();
  if (rawErr) {
    const msg = rawErr === 'access_denied'
      ? '已取消授權，或呢個 Gmail 尚未加入 Google Cloud 測試用戶（Test users）。'
      : `Google 授權失敗（${rawErr.slice(0, 60)}）。`;
    saveSession({ status: 'error', error: msg });
    return res.status(400).json({ ok: false, error: msg });
  }

  const accessToken = String(body.accessToken || '').trim();
  if (!accessToken || accessToken.length > 4096) {
    const msg = '未收到有效嘅 Gmail 存取權杖，請重新授權並勾選唯讀檢視 Gmail 權限。';
    saveSession({ status: 'error', error: msg });
    return res.status(400).json({ ok: false, error: msg });
  }

  const expiresIn = Math.max(300, Math.min(3600, Math.round(Number(body.expiresIn) || 3600)));
  try {
    const profRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!profRes.ok) {
      const errTxt = await profRes.text().catch(() => '');
      let msg = '未能驗證 Gmail 唯讀權限，請重新授權並勾選檢視電郵權限。';
      if (profRes.status === 403 && /Gmail API has not been used|SERVICE_DISABLED|accessNotConfigured/i.test(errTxt)) {
        msg = '專案 onecorp-de24a 尚未啟用 Gmail API，請先喺 Google Cloud 啟用 Gmail API。';
      }
      saveSession({ status: 'error', error: msg });
      return res.status(400).json({ ok: false, error: msg });
    }
    const profData = await profRes.json().catch(() => ({}));
    const email = String(profData?.emailAddress || '').trim().slice(0, 120);
    saveSession({
      status: 'done',
      accessToken,
      expiresIn,
      email,
    });
    return res.json({ ok: true, email });
  } catch {
    const msg = '連線 Google 驗證 Gmail 權限逾時，請稍後再試。';
    saveSession({ status: 'error', error: msg });
    return res.status(502).json({ ok: false, error: msg });
  }
});

app.get('/api/gmail/oauth/poll', requireFirebaseAuth, (req, res) => {
  pruneGmailOauthSessions();
  const state = String(req.query.state || '').trim();
  if (!GMAIL_OAUTH_STATE_RE.test(state)) {
    return res.status(400).json({ ok: false, status: 'invalid', error: '無效授權驗證碼。' });
  }
  if (!gmailOauthSessions.has(state)) {
    return res.json({ ok: true, status: 'pending' });
  }
  const session = gmailOauthSessions.get(state);
  if (session.uid && session.uid !== req.firebaseUser.uid) {
    return res.status(403).json({ ok: false, status: 'forbidden', error: '無權讀取此授權狀態。' });
  }
  if (session.status === 'pending') {
    return res.json({ ok: true, status: 'pending' });
  }
  // One-time retrieval: immediately wipe token from server RAM
  gmailOauthSessions.delete(state);
  if (session.status === 'done') {
    return res.json({
      ok: true,
      status: 'done',
      accessToken: session.accessToken,
      expiresIn: session.expiresIn,
      email: session.email,
    });
  }
  return res.json({ ok: true, status: 'error', error: session.error || '授權未能完成。' });
});

function isNonTransactionEmail(subject, bodyText) {
  const subj = String(subject || '');
  const body = String(bodyText || '');
  const nonTxnRe = /權益|升級|優惠|獎賞|回贈|現金券|迎新|推廣|尊享|條款及細則|重要通知|服務調整|月結單|電子結單|eStatement|statement\s+is\s+ready|驗證碼|一次性密碼|\bOTP\b|登入通知|安全提示|保額|保障計劃|開戶/i;
  if (!nonTxnRe.test(subj)) return false;
  const strongTxnRe = /你已付款|你已向|已過數|已轉賬|已轉帳|成功通過|已扣賬|已扣款|已支付|交易金額|付款金額|簽帳金額|You paid|You have paid|Transaction amount|Payment confirmation/i;
  return !strongTxnRe.test(subj) && !strongTxnRe.test(body);
}

function extractGmailPaymentDetails({ from, subject, bodyText, snippet }) {
  const emailFrom = String(from || '')
    .replace(/<[^>]*>/g, '')
    .replace(/["']/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
  const emailSubject = String(subject || '').replace(/\s+/g, ' ').trim().slice(0, 90);
  const body = String(bodyText || snippet || '').replace(/\r/g, '');
  const boilerplateValRe = /^(?:詳情請登入|請登入|請查閱|不適用|無|沒有|N\/A|none|-+)$/i;
  const headerValRe = /^(?:日期|時間|金額|參考編號|交易編號|受款人|收款人|轉出戶口|轉入戶口|Date|Time|Amount|Reference|Status|From|To)[：:\s]*$/i;
  const isUsefulNote = (rawVal) => {
    const val = String(rawVal || '').replace(/\s+/g, ' ').trim();
    if (!val || val.length < 2) return '';
    if (boilerplateValRe.test(val) || /詳情請登入|請登入.*查閱/.test(val)) return '';
    if (headerValRe.test(val)) return '';
    return val.slice(0, 100);
  };

  let note = '';
  const sameLineRe = /(?:給受款人的訊息|致受款人訊息|受款人訊息|轉賬備註|轉帳備註|交易備註|付款備註|付款說明|付款用途|購買項目|商品名稱|交易詳情|交易內容|訊息|備註|附言|用途|商品|項目|Message\s+to\s+(?:payee|recipient)|Payment\s+(?:purpose|details|description|note|reference)|Transaction\s+details|Item\s+name|Description|Remark|Memo|Note|Message)[：:\t ]+([^\n]{2,90})/gi;
  let m;
  while ((m = sameLineRe.exec(body)) !== null) {
    const ok = isUsefulNote(m[1]);
    if (ok) {
      note = ok;
      break;
    }
  }
  if (!note) {
    const nextLineRe = /(?:給受款人的訊息|致受款人訊息|受款人訊息|轉賬備註|轉帳備註|付款備註|付款用途|商品名稱|交易詳情|交易內容|Message\s+to\s+(?:payee|recipient)|Payment\s+purpose)[：:\t ]*\n\s*([^\n]{2,90})/gi;
    while ((m = nextLineRe.exec(body)) !== null) {
      const ok = isUsefulNote(m[1]);
      if (ok) {
        note = ok;
        break;
      }
    }
  }

  const txnTypeMatch = body.match(/(?:交易類別|交易類型|賬單類別|賬單商戶|商戶類別|付款方式|Transaction\s+Type|Bill\s+Type|Merchant\s+Category)[：:\t ]+([^\n]{2,50})/i);
  const txnType = txnTypeMatch ? String(txnTypeMatch[1] || '').replace(/\s+/g, ' ').trim() : '';
  let emailSummary = '';
  if (note) {
    emailSummary = note;
  } else {
    const base = [emailFrom, txnType, emailSubject && emailSubject !== txnType ? emailSubject : '']
      .filter(Boolean)
      .join('｜')
      .slice(0, 95);
    emailSummary = base ? `${base}（電郵未寫用途，可按「編輯」記低）` : '';
  }

  const lineNoiseRe = /view\s+in\s+browser|do\s+not\s+reply|請勿回覆|如未能正常顯示|繁體中文\s*[\|｜\/]\s*english|^english$|^繁體中文$|confidential|免責聲明|unsubscribe|取消訂閱|privacy\s+policy|copyright\s*\u00a9/i;
  const txnSignalRe = /金額|HKD|HK\$|港幣|商戶|受款人|收款人|訊息|備註|用途|類別|交易|付款|轉賬|轉帳|過數|消費|簽帳|卡號|戶口|Amount|Merchant|Payee|Message|Purpose|Remark|Transaction|Paid|Transfer/i;
  const cleanLines = body
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line && !lineNoiseRe.test(line));
  const txnLines = [];
  const otherLines = [];
  for (const line of cleanLines) {
    if (txnSignalRe.test(line)) txnLines.push(line);
    else otherLines.push(line);
  }
  const excerpt = [...txnLines, ...otherLines].join('\n').slice(0, 380);
  const rawParts = [];
  if (emailFrom) rawParts.push(`發件人：${emailFrom}`);
  if (emailSubject) rawParts.push(`主旨：${emailSubject}`);
  if (excerpt) rawParts.push(`內容：${excerpt}`);
  const raw = rawParts.join('\n').slice(0, 500);
  return { emailFrom, emailSubject, note, emailSummary, raw };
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
  const refreshDraftIds = Array.isArray(body.refreshDraftIds)
    ? Array.from(new Set(body.refreshDraftIds.map((x) => String(x || '').trim()).filter(Boolean))).slice(0, 12)
    : [];
  const refreshSet = new Set(refreshDraftIds);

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
    if (!msgRefs.length && !refreshDraftIds.length) {
      return res.json({
        ok: true,
        scanned: 0,
        skippedKnown: 0,
        skippedTopups: 0,
        skippedNonPayment: 0,
        items: [],
        refreshedItems: [],
        invalidDraftIds: [],
      });
    }

    const toFetch = [...refreshDraftIds];
    let skippedKnown = 0;
    for (const m of msgRefs) {
      const mid = String(m?.id || '');
      if (!mid || refreshSet.has(mid)) continue;
      if (knownIds.has(mid)) {
        skippedKnown++;
        continue;
      }
      toFetch.push(mid);
    }

    const items = [];
    const refreshedItems = [];
    const invalidDraftIds = [];
    let skippedTopups = 0;
    let skippedNonPayment = 0;

    // Fetch up to 20 payment-candidate emails (including active unconfirmed drafts to refresh)
    const batchSize = 6;
    const limited = toFetch.slice(0, 20);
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
        const msgId = String(msg.id || '');
        const isRefresh = refreshSet.has(msgId);
        const headers = Array.isArray(msg?.payload?.headers) ? msg.payload.headers : [];
        const getHdr = (name) => {
          const hit = headers.find((h) => String(h?.name || '').toLowerCase() === name.toLowerCase());
          return String(hit?.value || '').trim();
        };
        const subject = getHdr('Subject');
        const from = getHdr('From');
        const snippet = String(msg.snippet || '').trim();
        const bodyText = extractGmailPlainBody(msg.payload);
        if (isNonTransactionEmail(subject, bodyText || snippet)) {
          skippedNonPayment++;
          if (isRefresh && msgId) invalidDraftIds.push(msgId);
          continue;
        }
        const combined = [from, subject, bodyText || snippet].filter(Boolean).join('\n').slice(0, 3200);
        if (!combined) {
          skippedNonPayment++;
          if (isRefresh && msgId) invalidDraftIds.push(msgId);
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
          if (isRefresh && msgId) invalidDraftIds.push(msgId);
          continue;
        }
        if (parsed.ignore) {
          skippedTopups++;
          if (isRefresh && msgId) invalidDraftIds.push(msgId);
          continue;
        }
        if (!(parsed.amount > 0)) {
          skippedNonPayment++;
          if (isRefresh && msgId) invalidDraftIds.push(msgId);
          continue;
        }

        const atMs = Number(msg.internalDate) || Date.now();
        const kind = parsed.refund ? 'refund' : (parsed.kind === 'income' ? 'income' : 'expense');
        const details = extractGmailPaymentDetails({ from, subject, bodyText, snippet });
        const itemObj = {
          id: `gm-${msgId}`,
          gmailMsgId: msgId,
          amount: Math.round(Number(parsed.amount) * 100) / 100,
          merchant: String(parsed.merchant || 'Gmail 付款').slice(0, 60),
          source: String(parsed.source || srcHint).slice(0, 36),
          kind,
          refund: Boolean(parsed.refund),
          at: atMs,
          status: parsed.refund ? '退款待確認' : kind === 'income' ? '收入待確認' : 'Gmail 待確認',
          note: details.note,
          emailFrom: details.emailFrom,
          emailSubject: details.emailSubject,
          emailSummary: details.emailSummary,
          raw: details.raw,
        };
        if (isRefresh) refreshedItems.push(itemObj);
        else items.push(itemObj);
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
      refreshedItems,
      invalidDraftIds,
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

app.post('/api/push/subscribe', requireFirebaseAuth, async (req, res) => {
  await ensureCloudRuntimeHydrated().catch(() => null);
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
  await persistRuntimeSchedule(readRuntimeJson).catch(() => null);
  return res.json({ ok: true, count: Math.min(filtered.length, 10) });
});

app.delete('/api/push/subscribe', requireFirebaseAuth, async (req, res) => {
  await ensureCloudRuntimeHydrated().catch(() => null);
  const endpoint = String(req.body?.endpoint || '');
  const data = readRuntimeJson('push.json', { subscriptions: [] });
  const list = Array.isArray(data.subscriptions) ? data.subscriptions : [];
  const next = endpoint ? list.filter((s) => s && s.endpoint !== endpoint) : [];
  writeRuntimeJson('push.json', { subscriptions: next });
  await persistRuntimeSchedule(readRuntimeJson).catch(() => null);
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

app.get('/api/bus/nearby', requireFirebaseAuth, async (req, res) => {
  const rawLat = req.query.lat !== undefined && req.query.lat !== null && String(req.query.lat).trim() !== '' ? Number(req.query.lat) : NaN;
  const rawLng = req.query.lng !== undefined && req.query.lng !== null && String(req.query.lng).trim() !== '' ? Number(req.query.lng) : NaN;
  if (!Number.isFinite(rawLat) || !Number.isFinite(rawLng)) {
    return res.status(400).json({ ok: false, error: '請先提供有效手機 GPS 座標（lat/lng）。' });
  }
  const radiusRaw = Number(req.query.radius);
  const radiusMeters = Number.isFinite(radiusRaw) ? Math.max(150, Math.min(1200, Math.round(radiusRaw))) : 450;
  try {
    const data = await liveLookupNearbyBuses({
      lat: rawLat,
      lng: rawLng,
      radiusMeters,
      routeFilter: sanitizeBusRoute(req.query.route),
      destHint: String(req.query.dest || '').trim().slice(0, 30),
    });
    if (!data || data.ok === false) {
      return res.status(400).json(data || { ok: false, error: '暫時查唔到附近巴士班次。' });
    }
    return res.json(data);
  } catch (err) {
    console.error('Nearby bus lookup error:', err?.message || err);
    return res.status(502).json({ ok: false, error: '連線九巴／龍運官方 API 失敗，請稍後再試。' });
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
  await ensureCloudRuntimeHydrated().catch(() => null);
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

  const rawBazi = body.baziProfile && typeof body.baziProfile === 'object' ? body.baziProfile : null;
  const baziProfile = rawBazi && /^\d{4}-\d{2}-\d{2}$/.test(String(rawBazi.birthDate || '').trim())
    ? {
        birthDate: String(rawBazi.birthDate).trim().slice(0, 10),
        birthHour: rawBazi.birthHour === null || rawBazi.birthHour === undefined ? '' : String(rawBazi.birthHour).slice(0, 4),
        gender: rawBazi.gender === '女' ? '女' : '男',
        question: String(rawBazi.question || '').slice(0, 200),
        lastDailyDate: /^\d{4}-\d{2}-\d{2}$/.test(String(rawBazi.lastDailyDate || '')) ? String(rawBazi.lastDailyDate) : (existing.baziProfile?.lastDailyDate || ''),
      }
    : (existing.baziProfile && typeof existing.baziProfile === 'object' ? existing.baziProfile : null);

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
    ...(baziProfile ? { baziProfile } : {}),
    agentSnapshot,
    sent: existing.sent && typeof existing.sent === 'object' ? existing.sent : {},
    lastExternalCronAt: existing.lastExternalCronAt || null,
    lastInternalTickAt: existing.lastInternalTickAt || null,
    updatedAt: new Date().toISOString(),
  });
  await persistRuntimeSchedule(readRuntimeJson).catch(() => null);
  if (Boolean(body.forceResetPaper) && paperPortfolio) {
    const pending = readRuntimeJson('pending.json', { drafts: [], health: {} });
    if (pending && pending.paperPortfolio) {
      delete pending.paperPortfolio;
      writeRuntimeJson('pending.json', pending);
    }
    await persistEvelynState(paperPortfolio, readRuntimeJson, writeRuntimeJson, { forceCloud: true }).catch(() => null);
  }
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

app.get('/api/push/status', requireFirebaseAuth, async (req, res) => {
  await ensureCloudRuntimeHydrated().catch(() => null);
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

app.get('/api/push/logs', requireFirebaseAuth, (req, res) => {
  const logs = readRuntimeJson('push_logs.json', { items: [] });
  const pending = readRuntimeJson('pending.json', { missedPushes: [] });
  return res.json({
    ok: true,
    items: Array.isArray(logs.items) ? logs.items.slice(0, 40) : [],
    missedPushes: Array.isArray(pending.missedPushes) ? pending.missedPushes.slice(0, 20) : [],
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
    baziProfile: overrides.baziProfile || state.baziProfile || null,
    pendingTasks: Array.isArray(overrides.pendingTasks) ? overrides.pendingTasks : (Array.isArray(snap.pendingTasks) ? snap.pendingTasks : []),
    agentMemories: Array.isArray(overrides.agentMemories) ? overrides.agentMemories : (Array.isArray(snap.agentMemories) ? snap.agentMemories : []),
    contextText: String(overrides.contextText || '').slice(0, 1800),
  };
}

app.get('/api/agent/activity', requireFirebaseAuth, async (req, res) => {
  await ensureCloudRuntimeHydrated().catch(() => null);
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
  await ensureCloudRuntimeHydrated().catch(() => null);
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
    const bp = snapshot.baziProfile;
    let out;
    let lastDailyBazi = null;
    if (colleagueId === 'vance' && bp && /^\d{4}-\d{2}-\d{2}$/.test(String(bp.birthDate || ''))) {
      const vRes = await computeVanceDailyFortune({
        ai,
        birthDate: bp.birthDate,
        birthHour: bp.birthHour,
        gender: bp.gender || '男',
        targetDate: hkDate,
        question: bp.question || '',
      });
      if (vRes.ok && vRes.daily) {
        lastDailyBazi = { targetDate: hkDate, todayPillar: vRes.todayPillar, chart: vRes.chart, daily: vRes.daily };
        const nowTs = Date.now();
        const hkTime = new Date(nowTs).toLocaleTimeString('zh-HK', { timeZone: 'Asia/Hong_Kong', hour: '2-digit', minute: '2-digit', hour12: false });
        const summaryLine = `${hkDate} 綜合運勢 ${vRes.daily.score} 分｜幸運色 ${vRes.daily.luckColor}｜吉方 ${vRes.daily.luckDir}`;
        const report =
          `${summaryLine}\n` +
          `【四柱八字】年 ${vRes.chart.yearPillar}｜月 ${vRes.chart.monthPillar}｜日 ${vRes.chart.dayPillar}｜時 ${vRes.chart.hourPillar}（日主 ${vRes.chart.dayMaster}）\n` +
          `【流日干支】${vRes.todayPillar}\n` +
          `【今日宜忌】宜：${vRes.daily.suitable}｜忌：${vRes.daily.avoid}\n` +
          `${vRes.daily.report}`;
        out = {
          task: {
            id: `auto-vance-${hkDate}-${nowTs}`,
            colleague: 'vance',
            text: `Master Vance 每日運程（${hkDate}）`,
            status: '已完成',
            taskState: 'done',
            at: nowTs,
            relay: [],
            feedback: [],
            report,
          },
          activity: {
            id: `act-vance-${hkDate}-${nowTs}`,
            colleague: 'vance',
            colleagueName: 'Master Vance',
            role: '風水師',
            kind: 'manual_autonomous',
            title: `Master Vance 每日運程（${hkDate}）`,
            summary: summaryLine.slice(0, 120),
            taskId: `auto-vance-${hkDate}-${nowTs}`,
            at: nowTs,
            hkDate,
            hkTime,
          },
        };
      }
    }
    if (!out) {
      out = await runAutonomousColleagueJob({
        ai,
        colleagueId,
        customPrompt: typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 1200) : '',
        triggerKind: 'manual_autonomous',
        handoffTo,
        snapshot,
        hkDate,
      });
    }
    recordAutonomousOutput({ ...out, lastDailyBazi });
    if (body.pushNotify && out.activity) {
      dispatchWebPush({
        title: `${spec.name} 自動工作完成`,
        body: out.activity.summary,
        url: '/?view=tasks',
      }).catch(() => {});
    }
    return res.json({ ok: true, ...out, ...(lastDailyBazi ? { lastDailyBazi } : {}) });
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
  const sessionInfo = getUsMarketSession(Date.now());
  const prof = getSessionProfile(sessionInfo.session);
  const fhKey = String(process.env.FINNHUB_API_KEY || '').trim();
  const watchSymbols = Array.isArray(body.symbols) ? body.symbols : (Array.isArray(state.watchSymbols) ? state.watchSymbols : []);
  try {
    await syncFinnhubHolidaysOnce(fhKey).catch(() => null);
    const screener = await screenUsMarket({
      sessionInfo,
      positions: portfolio?.positions || [],
      watchSymbols,
      maxFinalists: 12,
      profile: prof,
    });
    const symbols = screener.finalists.length
      ? screener.finalists
      : pickRotatingScanBatch({ positions: portfolio?.positions || [], watchSymbols, batchSize: 10, seedNum: portfolio?.scanCursor || 0 });
    const [quotes, barResults] = await Promise.all([
      fetchVerifiedQuotesBatch(symbols, sessionInfo, { fhKey, screenerMeta: screener.metaBySym, maxFinnhubQuotes: 8 }),
      Promise.allSettled(symbols.map((s) => fetchSessionCandles(s, sessionInfo))),
    ]);
    const indicators = {};
    barResults.forEach((r, idx) => {
      if (r.status !== 'fulfilled' || !r.value) return;
      const sym = symbols[idx];
      const ind = computeSessionIndicators(r.value, sym, sessionInfo, null);
      if (ind) indicators[sym] = ind;
    });
    const signals = generateFollowSignals(indicators, 6);
    const stats = computeTradingStats(portfolio);
    const sources = Array.from(new Set(Object.values(quotes).map((q) => q?.source).filter(Boolean))).join(' / ');
    const delays = Array.from(new Set(Object.values(quotes).map((q) => q?.delayLabel).filter(Boolean))).join(' / ');
    const scanReport = buildLastScanReport({
      indicatorsMap: indicators,
      symbolsScanned: symbols,
      executedTrades: [],
      circuitBreakerActive: Boolean(portfolio?.circuitBreakerDate && portfolio.circuitBreakerDate === sessionInfo.tradingDate),
      session: sessionInfo.session,
      sessionLabel: sessionInfo.label,
      dataSource: sources || screener.screenerSource,
      delayLabel: delays,
      universeCount: screener.universeCount,
      shortlistedCount: screener.passedFilterCount,
      minScore: prof.minScore,
      nextScanAtMs: Date.now() + (sessionInfo.session === 'REGULAR' ? 5 : 15) * 60 * 1000,
    });
    return res.json({
      ok: true,
      scannedAt: scanReport.scannedAt,
      session: sessionInfo,
      symbols,
      indicators,
      quotes,
      scanReport,
      signals,
      stats,
      diagnostics: { ...getMarketDataDiagnostics(), ...getPersistenceStatus() },
    });
  } catch (err) {
    console.error('Evelyn short-term scan error:', err?.message || err);
    return res.status(502).json({ error: err?.message || '短線技術指標掃描失敗。' });
  }
});

function buildMorningBriefingPayload(state, hkDate, extra = {}) {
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

  if (extra.weatherLine) {
    parts.push(`天氣：${extra.weatherLine}`);
  }

  const bs = state?.budgetStats;
  const curMonth = hkDate.slice(0, 7);
  const pendingDrafts = Number(extra.pendingDrafts ?? state?.agentSnapshot?.draftsCount ?? 0);
  if (bs && (!bs.month || bs.month === curMonth) && (bs.spend > 0 || bs.budget > 0)) {
    if (bs.budget > 0) {
      const pct = Math.round((bs.spend / bs.budget) * 100);
      parts.push(`開支：HK$${Math.round(bs.spend).toLocaleString()}（${pct}%${pendingDrafts > 0 ? `・待審${pendingDrafts}筆` : ''}）`);
    } else {
      parts.push(`開支：HK$${Math.round(bs.spend).toLocaleString()}${pendingDrafts > 0 ? `（待審${pendingDrafts}筆）` : ''}`);
    }
  } else if (pendingDrafts > 0) {
    parts.push(`待確認草稿：${pendingDrafts}筆`);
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
    const bigMover = (pp.positions || [])
      .filter((x) => Math.abs(Number(x.dayChangePct) || 0) >= 2.5)
      .sort((a, b) => Math.abs(Number(b.dayChangePct) || 0) - Math.abs(Number(a.dayChangePct) || 0))[0];
    parts.push(
      `模擬倉：${Number(pct) >= 0 ? '+' : ''}${pct}%（US$${eq.toFixed(0)}）` +
      (bigMover ? `｜異動 ${bigMover.symbol} ${Number(bigMover.dayChangePct) >= 0 ? '+' : ''}${Number(bigMover.dayChangePct).toFixed(1)}%` : '')
    );
  }

  const chart = computeBaZiChart(hkDate, 8);
  if (chart && chart.dayPillar) {
    const elemCounts = Object.entries(chart.elements || {}).sort((a, b) => b[1] - a[1]);
    const topElem = elemCounts[0]?.[0] || '';
    parts.push(`運程：${chart.dayPillar}日${topElem ? `（${topElem}旺・娛樂參考）` : ''}`);
  }

  const mmdd = `${Number(hkDate.slice(5, 7))}/${Number(hkDate.slice(8, 10))}`;
  return {
    title: stripEmojis(`早晨 Alex・Claire 晨早簡報（${mmdd}）`),
    body: stripEmojis(parts.join('｜')).slice(0, 260),
    url: '/?view=office',
    sections: parts,
  };
}

async function buildMorningBriefingPayloadAsync(state, hkDate, weatherFetcher = fetch) {
  let weatherLine = '';
  try {
    const rawW = await fetchWeatherReport({ isWeather: true, place: '香港', dayOffset: 0 }, weatherFetcher, {});
    const todayLn = String(rawW || '').split('\n').find((l) => l.startsWith('今日'));
    if (todayLn) {
      const mCond = todayLn.match(/：\s*([^，,]+)/);
      const mTemp = todayLn.match(/([\d.]+–[\d.]+°C)/);
      const mRain = todayLn.match(/降雨機率最高\s*(\d+%)/);
      const rainPct = mRain ? parseInt(mRain[1], 10) : 0;
      weatherLine = `${mCond?.[1] || ''}${mTemp ? ` ${mTemp[1]}` : ''}${rainPct >= 40 ? ` 降雨${rainPct}%記住帶遮` : (rainPct ? ` 降雨${rainPct}%` : '')}`.trim();
    }
  } catch {
    weatherLine = '暫時查唔到天氣';
  }
  const pending = readRuntimeJson('pending.json', { drafts: [] });
  const pendingDrafts = Math.max(Array.isArray(pending.drafts) ? pending.drafts.length : 0, Number(state?.agentSnapshot?.draftsCount || 0));
  return buildMorningBriefingPayload(state, hkDate, { weatherLine, pendingDrafts });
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
  const briefing = await buildMorningBriefingPayloadAsync(mergedState, hkDate);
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
let evelynHydratedOnce = false;

async function runCronChecks({ source = 'external' } = {}) {
  if (cronChecksRunning) {
    return { ok: true, skipped: true, reason: 'already_running' };
  }
  cronChecksRunning = true;
  try {
    await ensureCloudRuntimeHydrated().catch(() => null);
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
          const briefing = await buildMorningBriefingPayloadAsync(state, hkDate);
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

    // 2a) Marcus daily pending-drafts backlog check (deduped once/day, zero LLM cost)
    const pendingStoreChk = readRuntimeJson('pending.json', { drafts: [] });
    const totalPendingDrafts = Math.max(
      Array.isArray(pendingStoreChk.drafts) ? pendingStoreChk.drafts.length : 0,
      Number(state?.agentSnapshot?.draftsCount || 0)
    );
    const draftAlertKey = `marcus:drafts:${hkDate}`;
    if (totalPendingDrafts >= 3 && hkMinOfDay >= 20 * 60 && hkMinOfDay <= 22 * 60 && !sentMap[draftAlertKey]) {
      const r = await dispatchWebPush({
        title: `Marcus 記帳提醒：有 ${totalPendingDrafts} 筆草稿待確認`,
        body: '開返「工具 → 記帳」確認或忽略，先會正式計入本月開支。',
        url: '/?view=tools&tool=money',
      });
      if (r.sent > 0) {
        sentCount += r.sent;
        sentMap[draftAlertKey] = nowUtcMs;
      }
    }

    // 2b) True Autonomous Scheduled Duties for ALL 11 colleagues (real AI analysis + Task Card + Activity Feed + Push)
    // Cap AI jobs & enforce a soft time budget so external cron-job.org (30s timeout) never times out; remaining due jobs catch up next tick (240-min window).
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
      if (diffMin >= 0 && diffMin <= 240 && !sentMap[dedupeKey]) {
        if (!hasAiBudget()) {
          deferredAiJobs++;
          continue;
        }
        try {
          const spec = AGENT_SPECS[d.id];
          let out = null;
          let pushTitle = `${spec.name} 自動完成：${spec.mission}（${targetHHMM}）`;
          let pushUrl = '/?view=tasks';
          let lastDailyBazi = null;

          if (d.id === 'vance' && state.baziProfile?.birthDate && /^\d{4}-\d{2}-\d{2}$/.test(String(state.baziProfile.birthDate))) {
            const vRes = await computeVanceDailyFortune({
              ai: aiClient,
              birthDate: state.baziProfile.birthDate,
              birthHour: state.baziProfile.birthHour,
              gender: state.baziProfile.gender || '男',
              targetDate: hkDate,
              question: state.baziProfile.question || '',
            });
            if (vRes.ok && vRes.daily) {
              lastDailyBazi = { targetDate: hkDate, todayPillar: vRes.todayPillar, chart: vRes.chart, daily: vRes.daily };
              const summaryLine = `${hkDate} 綜合運勢 ${vRes.daily.score} 分｜幸運色 ${vRes.daily.luckColor}｜吉方 ${vRes.daily.luckDir}｜宜 ${vRes.daily.suitable}`;
              const report =
                `${hkDate} 綜合運勢 ${vRes.daily.score} 分（幸運色：${vRes.daily.luckColor}｜吉方：${vRes.daily.luckDir}｜幸運數字：${vRes.daily.luckNumber}）。\n` +
                `【四柱八字】年 ${vRes.chart.yearPillar}｜月 ${vRes.chart.monthPillar}｜日 ${vRes.chart.dayPillar}｜時 ${vRes.chart.hourPillar}（日主 ${vRes.chart.dayMaster}）\n` +
                `【流日干支】${vRes.todayPillar}\n` +
                `【今日宜忌】宜：${vRes.daily.suitable}｜忌：${vRes.daily.avoid}\n` +
                `${vRes.daily.report}`;
              out = {
                task: {
                  id: `auto-vance-${hkDate}`,
                  colleague: 'vance',
                  text: `Master Vance 每日運程（${hkDate}）`,
                  status: '已完成',
                  taskState: 'done',
                  at: nowUtcMs,
                  relay: [],
                  feedback: [],
                  report,
                },
                activity: {
                  id: `act-vance-${hkDate}`,
                  colleague: 'vance',
                  colleagueName: 'Master Vance',
                  role: '風水師',
                  kind: 'scheduled',
                  title: `Master Vance 每日運程（${hkDate}）`,
                  summary: summaryLine.slice(0, 120),
                  taskId: `auto-vance-${hkDate}`,
                  at: nowUtcMs,
                  hkDate,
                  hkTime: hkTimeStr.slice(11, 16),
                },
              };
              pushTitle = `Master Vance 今日運程（${vRes.daily.score} 分・${targetHHMM}）`;
              pushUrl = '/?view=tools&tool=vance';
              state.baziProfile = { ...state.baziProfile, lastDailyDate: hkDate };
            }
          }

          if (!out) {
            out = await runAutonomousColleagueJob({
              ai: aiClient,
              colleagueId: d.id,
              triggerKind: 'scheduled',
              handoffTo: [],
              snapshot: companySnapshot,
              hkDate,
            });
          }
          recordAutonomousOutput({ ...out, lastDailyBazi });
          sentMap[dedupeKey] = nowUtcMs;
          autonomousRan++;
          const r = await dispatchWebPush({
            title: pushTitle,
            body: out.activity?.summary || `${spec.name} 已提交最新匯報。`,
            url: pushUrl,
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

    // 5) Evelyn 23/5 deterministic short-term virtual trading (ZERO LLM per scan; 1m REGULAR / 5m PRE-AFTER with Alpaca; Firestore persistence + Trio push)
    let paperRan = false;
    let tradesExecutedCount = 0;
    let updatedPaper = paperState;
    const usSession = getUsMarketSession(nowUtcMs);
    if (fhKey && usSession.isTradeable) {
      syncFinnhubHolidaysOnce(fhKey).catch(() => null);
    }
    const alpacaOn = isAlpacaConfigured();
    const scanIntervalMin = getRecommendedScanIntervalMin(usSession.session, alpacaOn);
    const tickBucket = Math.floor(nowUtcMs / (scanIntervalMin * 60 * 1000));
    const tickTtlMs = Math.max(40000, Math.round(scanIntervalMin * 60 * 1000 * 0.8));
    const tickKey = `evelyn:${usSession.tradingDate}:${usSession.session}:${tickBucket}`;
    const tickClaimed = claimTickIdempotency(tickKey, tickTtlMs, nowUtcMs);

    // Check open positions & risk exits every tradeable tick (never on PAUSE / WEEKEND / HOLIDAY / HOLIDAY_EVE)
    if (tickClaimed && usSession.isTradeable && updatedPaper && updatedPaper.initialCash > 0 && updatedPaper.positions.length) {
      try {
        const liveMark = await markPortfolioLiveQuotes(updatedPaper, [], usSession, {
          maxFinnhubQuotes: source === 'internal' && alpacaOn ? 0 : 8,
        });
        if (liveMark && liveMark.portfolio) {
          const riskRes = evaluateHardRiskExits(
            liveMark.portfolio,
            liveMark.quotes,
            { ...usSession, applyFriction: true },
            nowUtcMs
          );
          updatedPaper = riskRes.portfolio;
          if (riskRes.executedTrades.length) {
            paperRan = true;
            tradesExecutedCount += riskRes.executedTrades.length;
            const pending = readRuntimeJson('pending.json', { drafts: [], health: {} });
            pending.paperPortfolio = updatedPaper;
            writeRuntimeJson('pending.json', pending);

            for (const tr of riskRes.executedTrades) {
              const pushKey = `trdpush:${tr.id}`;
              if (sentMap[pushKey]) continue;
              const notice = buildTrioTradeNoticeSafe(tr, updatedPaper, usSession, null);
              recordAutonomousOutput({
                activity: {
                  id: `risk-${nowUtcMs}-${tr.symbol}`,
                  colleague: 'evelyn',
                  colleagueName: 'Evelyn',
                  role: '投資長·短線風控',
                  kind: 'trade',
                  title: notice.title,
                  summary: `${tr.symbol} @ $${tr.price.toFixed(2)}（${tr.pnl >= 0 ? '+' : ''}$${tr.pnl.toFixed(2)}${tr.gapThroughStop ? '・跳空' : ''}｜${tr.exitType}）`.slice(0, 120),
                  at: nowUtcMs,
                  hkDate,
                  hkTime: hkTimeStr.slice(11, 16),
                },
              });
              const r = await dispatchWebPush({
                title: notice.title,
                body: notice.body,
                url: '/?view=tools&tool=watch',
              });
              if (r.sent > 0) sentCount += r.sent;
              sentMap[pushKey] = nowUtcMs;
            }
          }
          // Deduplicated push for significant open-position intraday swings (|chg| >= 3.5%)
          for (const pos of (updatedPaper.positions || [])) {
            const chg = Number(pos?.dayChangePct) || 0;
            if (Math.abs(chg) < 3.5) continue;
            const swingKey = `swing:${pos.symbol}:${hkDate}:${chg >= 0 ? 'up' : 'dn'}`;
            if (sentMap[swingKey]) continue;
            const upnl = Math.round(((Number(pos.lastPrice) || 0) - (Number(pos.avgCost) || 0)) * (Number(pos.shares) || 0) * 100) / 100;
            const r = await dispatchWebPush({
              title: `Evelyn 持倉異動：${pos.symbol} ${chg >= 0 ? '+' : ''}${chg.toFixed(1)}%（${usSession.label}）`,
              body: `現價 US$${Number(pos.lastPrice).toFixed(2)}（${pos.priceSource || '實價'}）｜未實現盈虧 ${upnl >= 0 ? '+' : ''}US$${upnl.toFixed(2)}`,
              url: '/?view=tools&tool=watch',
            });
            if (r.sent > 0) {
              sentCount += r.sent;
              sentMap[swingKey] = nowUtcMs;
            }
          }
        }
      } catch (err) {
        console.warn('Cron Evelyn mark-to-market warning:', err?.message || err);
      }
    }

    const hasUrgentMover = Boolean(
      updatedPaper?.positions?.some((pos) => Math.abs(Number(pos?.dayChangePct) || 0) >= 3.0)
    );
    const sessKey = `${usSession.tradingDate}:${usSession.session}`;
    const lastDeepMs = getLastDeepScanMs(sessKey);
    const deepIntervalMin = Math.max(0.8, scanIntervalMin - 0.15);
    const isDeepScanDue = (usSession.session === 'REGULAR' && !alpacaOn) || hasUrgentMover || (nowUtcMs - lastDeepMs >= deepIntervalMin * 60 * 1000);
    const allowExt = updatedPaper?.extendedHours !== false;
    const shouldRunScan = Boolean(
      tickClaimed &&
      updatedPaper &&
      updatedPaper.enabled &&
      updatedPaper.initialCash > 0 &&
      usSession.isTradeable &&
      (allowExt || usSession.session === 'REGULAR') &&
      isDeepScanDue &&
      !evelynPaperRunning
    );

    if (shouldRunScan && nowUtcMs >= evelynErrorBackoffUntilMs) {
      evelynPaperRunning = true;
      try {
        markDeepScanNow(sessKey, nowUtcMs);
        const cycle = await runEvelynPaperCycle({
          portfolio: updatedPaper,
          watchSymbols,
          hkDate,
          sessionInfo: usSession,
          nowMs: nowUtcMs,
          fastMode: source === 'internal' && alpacaOn,
          nextScanMinutes: scanIntervalMin,
        });
        if (cycle && cycle.portfolio) {
          evelynErrorBackoffUntilMs = 0;
          paperRan = true;
          updatedPaper = cycle.portfolio;
          tradesExecutedCount += Array.isArray(cycle.executedTrades) ? cycle.executedTrades.length : 0;
          const pending = readRuntimeJson('pending.json', { drafts: [], health: {} });
          pending.paperPortfolio = updatedPaper;
          writeRuntimeJson('pending.json', pending);

          for (const tr of (cycle.executedTrades || [])) {
            const pushKey = `trdpush:${tr.id}`;
            if (sentMap[pushKey]) continue;
            const notice = buildTrioTradeNoticeSafe(tr, updatedPaper, usSession, null);
            recordAutonomousOutput({
              activity: {
                id: `trd-${nowUtcMs}-${tr.symbol}-${tr.side}`,
                colleague: 'evelyn',
                colleagueName: 'Evelyn',
                role: `投資長·${usSession.label}短炒`,
                kind: 'trade',
                title: notice.title,
                summary: `${tr.side === 'BUY' ? '買入' : '平倉'} ${tr.symbol}×${tr.shares}@$${tr.price.toFixed(2)}｜淨值 US$${cycle.totalEquity.toFixed(2)}`.slice(0, 120),
                at: nowUtcMs,
                hkDate,
                hkTime: hkTimeStr.slice(11, 16),
              },
            });
            const r = await dispatchWebPush({
              title: notice.title,
              body: notice.body,
              url: '/?view=tools&tool=watch',
            });
            if (r.sent > 0) sentCount += r.sent;
            sentMap[pushKey] = nowUtcMs;
          }
        }
      } catch (err) {
        const is429 = isRateLimitError(err);
        const backoffMin = is429 ? 15 : 5;
        evelynErrorBackoffUntilMs = Date.now() + backoffMin * 60 * 1000;
        console.error(`Cron Evelyn deterministic scan error (backing off ${backoffMin}m):`, err?.message || err);
      } finally {
        evelynPaperRunning = false;
      }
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
      ...(state.baziProfile?.lastDailyDate && state.baziProfile.lastDailyDate > String(latestState.baziProfile?.lastDailyDate || '')
        ? { baziProfile: { ...(latestState.baziProfile || state.baziProfile), lastDailyDate: state.baziProfile.lastDailyDate } }
        : {}),
      paperPortfolio: finalPaper,
      sent: mergedSent,
      ...(source === 'external' ? { lastExternalCronAt: nowUtcMs } : { lastInternalTickAt: nowUtcMs }),
    };
    writeRuntimeJson('reminders.json', nextState);
    if (tradesExecutedCount > 0 || source === 'external' || (paperRan && nowUtcMs - lastEvelynCloudPersistMs >= 4.5 * 60 * 1000)) {
      const persisted = await persistEvelynState(finalPaper, readRuntimeJson, writeRuntimeJson).catch(() => null);
      if (persisted !== null) lastEvelynCloudPersistMs = nowUtcMs;
    }
    await persistRuntimeSchedule(readRuntimeJson).catch(() => null);
    return {
      ok: true,
      source,
      hkTime: hkTimeStr,
      session: usSession.session,
      sessionLabel: usSession.label,
      etTime: usSession.etTime,
      tickClaimed,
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

function buildTrioTradeNoticeSafe(trade, portfolio, sessionInfo, marcusCheck) {
  const isBuy = trade.side === 'BUY';
  const sessLabel = sessionInfo?.label || trade.sessionLabel || '正常盤';
  const holdingsVal = (portfolio?.positions || []).reduce((s, x) => s + (Number(x.shares) || 0) * (Number(x.lastPrice) || Number(x.avgCost) || 0), 0);
  const equity = Math.round(((Number(portfolio?.cash) || 0) + holdingsVal) * 100) / 100;
  const evelynLine = isBuy
    ? `Evelyn(${sessLabel})：買入 ${trade.symbol} ${trade.shares}股 @ $${trade.price.toFixed(2)}，止蝕$${Number(trade.stopLoss || 0).toFixed(2)}／目標$${Number(trade.takeProfit || 0).toFixed(2)}`
    : `Evelyn(${sessLabel})：平倉 ${trade.symbol} @ $${trade.price.toFixed(2)}（${trade.pnl >= 0 ? '+' : '-'}$${Math.abs(Number(trade.pnl || 0)).toFixed(2)}${trade.gapThroughStop ? '・跳空穿止蝕' : ''}）`;
  const marcusLine = isBuy
    ? `Marcus：${trade.marcusNote || marcusCheck?.note || `注碼$${(trade.shares * trade.price).toFixed(0)}`}，費$${Number(trade.feeUsd || 0).toFixed(2)}。`
    : `Marcus：費$${Number(trade.feeUsd || 0).toFixed(2)}滑價$${Number(trade.slippageUsd || 0).toFixed(2)}，淨值$${equity.toFixed(2)}。`;
  const prof = getSessionProfile(trade.session || sessionInfo?.session || 'REGULAR');
  const claireLine = trade.claireSummary || `Claire：虛擬倉，真錢由你自己決定。${prof.extendedWarning || ''}`.trim();
  return {
    title: stripEmojis(`Evelyn ${sessLabel}${isBuy ? '虛擬開倉' : '虛擬平倉'}：${trade.symbol}`),
    body: stripEmojis(`${evelynLine}\n${marcusLine}\n${claireLine}`).slice(0, 320),
  };
}

function sanitizePaperPortfolio(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const initialCash = Math.max(0, Math.min(10_000_000, Number(src.initialCash) || 0));
  const cash = Number.isFinite(Number(src.cash)) ? Math.max(0, Math.round(Number(src.cash) * 100) / 100) : initialCash;
  const style = ['穩健', '平衡', '進取', '短線'].includes(String(src.style || '')) ? String(src.style) : '短線';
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
          priceSource: String(p.priceSource || '').slice(0, 40),
          updatedAt: String(p.updatedAt || '').slice(0, 40),
          ...(Number(p.stopLoss) > 0 ? { stopLoss: Math.round(Number(p.stopLoss) * 100) / 100 } : {}),
          ...(Number(p.takeProfit) > 0 ? { takeProfit: Math.round(Number(p.takeProfit) * 100) / 100 } : {}),
          ...(Number(p.trailingStopPct) > 0 ? { trailingStopPct: Math.round(Number(p.trailingStopPct) * 100) / 100 } : {}),
          ...(Number(p.peakPrice) > 0 ? { peakPrice: Math.round(Number(p.peakPrice) * 100) / 100 } : {}),
          ...(Number(p.openedAtMs) > 0 ? { openedAtMs: Number(p.openedAtMs) } : {}),
          ...(Number(p.maxHoldHours) > 0 ? { maxHoldHours: Number(p.maxHoldHours) } : {}),
          ...(p.strategyTag ? { strategyTag: String(p.strategyTag).slice(0, 24) } : {}),
          ...(p.tradingDate ? { tradingDate: String(p.tradingDate).slice(0, 10) } : {}),
          ...(p.entrySession ? { entrySession: String(p.entrySession).slice(0, 16) } : {}),
          ...(Number(p.entryFeeUsd) > 0 ? { entryFeeUsd: Math.round(Number(p.entryFeeUsd) * 100) / 100 } : {}),
          ...(Number(p.entrySlippageUsd) > 0 ? { entrySlippageUsd: Math.round(Number(p.entrySlippageUsd) * 100) / 100 } : {}),
          ...(Number(p.score) > 0 ? { score: Math.round(Number(p.score)) } : {}),
        }))
    : [];
  const trades = Array.isArray(src.trades)
    ? src.trades
        .filter((t) => t && t.symbol && (t.side === 'BUY' || t.side === 'SELL'))
        .slice(0, 120)
        .map((t) => ({
          id: String(t.id || Date.now()),
          date: String(t.date || '').slice(0, 20),
          ...(t.tradingDate ? { tradingDate: String(t.tradingDate).slice(0, 10) } : {}),
          ...(Number(t.atMs) > 0 ? { atMs: Math.round(Number(t.atMs)) } : {}),
          side: t.side === 'SELL' ? 'SELL' : 'BUY',
          symbol: String(t.symbol).toUpperCase().slice(0, 12),
          shares: Math.round((Number(t.shares) || 0) * 10000) / 10000,
          price: Math.round((Number(t.price) || 0) * 100) / 100,
          ...(Number(t.rawPrice) > 0 ? { rawPrice: Math.round(Number(t.rawPrice) * 100) / 100 } : {}),
          ...(Number(t.feeUsd) > 0 ? { feeUsd: Math.round(Number(t.feeUsd) * 100) / 100 } : {}),
          ...(Number(t.slippageUsd) > 0 ? { slippageUsd: Math.round(Number(t.slippageUsd) * 100) / 100 } : {}),
          ...(t.gapThroughStop ? { gapThroughStop: true } : {}),
          ...(Number(t.stopLoss) > 0 ? { stopLoss: Math.round(Number(t.stopLoss) * 100) / 100 } : {}),
          ...(Number(t.takeProfit) > 0 ? { takeProfit: Math.round(Number(t.takeProfit) * 100) / 100 } : {}),
          ...(Number(t.score) > 0 ? { score: Math.round(Number(t.score)) } : {}),
          reason: String(t.reason || '').slice(0, 220),
          pnl: t.side === 'SELL' && t.pnl !== null && t.pnl !== undefined && t.pnl !== '' && Number.isFinite(Number(t.pnl))
            ? Math.round(Number(t.pnl) * 100) / 100
            : null,
          ...(Number.isFinite(Number(t.pnlPct)) ? { pnlPct: Math.round(Number(t.pnlPct) * 100) / 100 } : {}),
          ...(t.exitType ? { exitType: String(t.exitType).slice(0, 24) } : {}),
          ...(Number(t.holdHours) > 0 ? { holdHours: Math.round(Number(t.holdHours) * 100) / 100 } : {}),
          session: String(t.session || '').slice(0, 16),
          sessionLabel: String(t.sessionLabel || '').slice(0, 28),
          ...(t.dataSource ? { dataSource: String(t.dataSource).slice(0, 40) } : {}),
          ...(t.quoteTimeIso ? { quoteTimeIso: String(t.quoteTimeIso).slice(0, 32) } : {}),
          ...(t.marcusNote ? { marcusNote: String(t.marcusNote).slice(0, 160) } : {}),
          ...(t.claireSummary ? { claireSummary: String(t.claireSummary).slice(0, 180) } : {}),
        }))
    : [];
  const dailyHistory = Array.isArray(src.dailyHistory)
    ? src.dailyHistory
        .filter((d) => d && /^\d{4}-\d{2}-\d{2}$/.test(String(d.date || '')) && Number.isFinite(Number(d.equity)))
        .slice(-90)
        .map((d) => ({ date: String(d.date), equity: Math.round(Number(d.equity) * 100) / 100 }))
    : [];
  // Strictly 25 top-level keys (well under firestore.rules <= 40 keys limit)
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
    lastSession: String(src.lastSession || '').slice(0, 28),
    lastSessionKey: String(src.lastSessionKey || '').slice(0, 32),
    lastSummary: String(src.lastSummary || '').slice(0, 600),
    quotesUpdatedAt: String(src.quotesUpdatedAt || '').slice(0, 40),
    quotesUpdatedMs: Number(src.quotesUpdatedMs) || 0,
    circuitBreakerDate: String(src.circuitBreakerDate || '').slice(0, 10),
    dayDrawdownPct: Number.isFinite(Number(src.dayDrawdownPct)) ? Math.round(Number(src.dayDrawdownPct) * 100) / 100 : 0,
    dayPnlUsd: Number.isFinite(Number(src.dayPnlUsd)) ? Math.round(Number(src.dayPnlUsd) * 100) / 100 : 0,
    consecutiveLossesToday: Math.max(0, Math.floor(Number(src.consecutiveLossesToday) || 0)),
    lastSignals: Array.isArray(src.lastSignals) ? src.lastSignals.slice(0, 6) : [],
    scanCursor: Math.max(0, Math.floor(Number(src.scanCursor) || 0)),
    lastScanReport: src.lastScanReport && typeof src.lastScanReport === 'object' ? src.lastScanReport : null,
  };
}

let evelynPaperRunning = false;
let evelynFastGuardRunning = false;
let lastEvelynCloudPersistMs = 0;

async function runEvelynFastRiskGuard() {
  if (evelynFastGuardRunning || evelynPaperRunning || cronChecksRunning || !isAlpacaConfigured()) {
    return { skipped: 'busy_or_unconfigured' };
  }
  const nowUtcMs = Date.now();
  const usSession = getUsMarketSession(nowUtcMs);
  if (!usSession.isTradeable) return { skipped: 'closed' };

  const state = readRuntimeJson('reminders.json', { events: [], duties: [], commuteAlerts: [], sent: {} });
  const paperState = state.paperPortfolio && typeof state.paperPortfolio === 'object'
    ? sanitizePaperPortfolio(state.paperPortfolio)
    : null;
  if (!paperState || !(paperState.initialCash > 0) || !paperState.positions.length) {
    return { skipped: 'no_positions' };
  }

  evelynFastGuardRunning = true;
  try {
    const liveMark = await markPortfolioLiveQuotes(paperState, [], usSession, { maxFinnhubQuotes: 0 });
    if (!liveMark || !liveMark.portfolio) return { skipped: 'no_quotes' };

    const riskRes = evaluateHardRiskExits(
      liveMark.portfolio,
      liveMark.quotes,
      { ...usSession, applyFriction: true },
      nowUtcMs
    );
    const updatedPaper = riskRes.portfolio;
    const latestState = readRuntimeJson('reminders.json', state);
    const latestPaper = latestState.paperPortfolio && typeof latestState.paperPortfolio === 'object'
      ? sanitizePaperPortfolio(latestState.paperPortfolio)
      : null;
    const mergedPaper = mergePaperPortfoliosSafe(updatedPaper, latestPaper, false).merged;
    const sentMap = latestState.sent && typeof latestState.sent === 'object' ? { ...latestState.sent } : {};
    const hkTimeStr = new Date(nowUtcMs + 8 * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 19);
    const hkDate = hkTimeStr.slice(0, 10);

    if (riskRes.executedTrades.length) {
      const pending = readRuntimeJson('pending.json', { drafts: [], health: {} });
      pending.paperPortfolio = mergedPaper;
      writeRuntimeJson('pending.json', pending);

      for (const tr of riskRes.executedTrades) {
        const pushKey = `trdpush:${tr.id}`;
        if (sentMap[pushKey]) continue;
        const notice = buildTrioTradeNoticeSafe(tr, mergedPaper, usSession, null);
        recordAutonomousOutput({
          activity: {
            id: `fast-risk-${nowUtcMs}-${tr.symbol}`,
            colleague: 'evelyn',
            colleagueName: 'Evelyn',
            role: '投資長·30秒風控',
            kind: 'trade',
            title: notice.title,
            summary: `${tr.symbol} @ $${tr.price.toFixed(2)}（${tr.pnl >= 0 ? '+' : ''}$${tr.pnl.toFixed(2)}${tr.gapThroughStop ? '・跳空' : ''}｜${tr.exitType}）`.slice(0, 120),
            at: nowUtcMs,
            hkDate,
            hkTime: hkTimeStr.slice(11, 16),
          },
        });
        await dispatchWebPush({
          title: notice.title,
          body: notice.body,
          url: '/?view=tools&tool=watch',
        }).catch(() => null);
        sentMap[pushKey] = nowUtcMs;
      }

      writeRuntimeJson('reminders.json', { ...latestState, paperPortfolio: mergedPaper, sent: sentMap });
      const persisted = await persistEvelynState(mergedPaper, readRuntimeJson, writeRuntimeJson).catch(() => null);
      if (persisted !== null) lastEvelynCloudPersistMs = nowUtcMs;
    } else {
      const pending = readRuntimeJson('pending.json', { drafts: [], health: {} });
      pending.paperPortfolio = mergedPaper;
      writeRuntimeJson('pending.json', pending);
      writeRuntimeJson('reminders.json', { ...latestState, paperPortfolio: mergedPaper });
    }
    return { ok: true, trades: riskRes.executedTrades.length };
  } finally {
    evelynFastGuardRunning = false;
  }
}

function mergePaperPortfoliosSafe(serverPaper, clientPaper, forceReset = false) {
  if (forceReset && clientPaper) {
    return {
      merged: { ...clientPaper, lastRunMs: Math.max(Number(clientPaper.lastRunMs) || 0, Date.now()) },
      serverNewer: false,
    };
  }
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

async function markPortfolioLiveQuotes(portfolio, extraSymbols = [], sessionInfo = null, opts = {}) {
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
  const maxFh = Number.isFinite(Number(opts?.maxFinnhubQuotes)) ? Number(opts.maxFinnhubQuotes) : 8;
  const quotes = symbols.length
    ? await fetchVerifiedQuotesBatch(symbols, activeSession, { fhKey, maxFinnhubQuotes: maxFh })
    : {};
  const nowMs = Date.now();
  const nowHk = new Date(nowMs).toLocaleTimeString('zh-HK', { timeZone: 'Asia/Hong_Kong', hour12: false });
  const activeDate = activeSession?.tradingDate && /^\d{4}-\d{2}-\d{2}$/.test(activeSession.tradingDate)
    ? activeSession.tradingDate
    : new Date(nowMs + 8 * 3600 * 1000).toISOString().slice(0, 10);
  let holdingsValue = 0;
  let dayPnl = 0;
  let prevHoldingsValue = 0;
  for (const pos of p.positions) {
    const q = quotes[pos.symbol];
    if (q && q.price > 0 && !q.stale) {
      pos.lastPrice = q.price;
      pos.prevClose = q.prevClose > 0 ? q.prevClose : (pos.prevClose || q.price);
      pos.dayChangePct = Number.isFinite(Number(q.changePct)) ? Math.round(Number(q.changePct) * 100) / 100 : 0;
      pos.priceSource = String(q.source || '實時報價').slice(0, 40);
      pos.updatedAt = nowHk;
    } else if (q?.source && !pos.priceSource) {
      pos.priceSource = String(q.source).slice(0, 40);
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
    const histIdx = p.dailyHistory.findIndex((h) => h.date === activeDate);
    if (histIdx >= 0) p.dailyHistory[histIdx].equity = totalEquity;
    else p.dailyHistory.push({ date: activeDate, equity: totalEquity });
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
  return fetchFinnhubQuoteCached(symbol, apiKey, { session: getUsMarketSession(Date.now()).session });
}

async function fetchExtendedUsQuote(symbol, fhKey, sessionInfo) {
  const sess = sessionInfo || getUsMarketSession(Date.now());
  const map = await fetchVerifiedQuotesBatch([symbol], sess, { fhKey, maxFinnhubQuotes: 1 });
  return map[String(symbol || '').trim().toUpperCase()] || null;
}

async function fetchFinnhubCompanyNews(symbol, apiKey, daysBack = 5) {
  return fetchFinnhubNewsCached(symbol, apiKey, daysBack);
}

async function runEvelynPaperCycle({ portfolio, watchSymbols, sessionInfo, nowMs = Date.now(), fastMode = false, nextScanMinutes = 0 }) {
  const fhKey = String(process.env.FINNHUB_API_KEY || '').trim();
  const activeSession = sessionInfo || getUsMarketSession(nowMs);
  const prof = getSessionProfile(activeSession.session);
  const p = sanitizePaperPortfolio(portfolio);
  if (!(p.initialCash > 0)) throw new Error('請先設定虛擬起動資金（例如 US$10,000）。');

  // 1) Full-US Screener (NYSE / NASDAQ / AMEX large, mid & small caps — never hardcoded 28 tickers)
  const screener = await screenUsMarket({
    sessionInfo: activeSession,
    positions: p.positions,
    watchSymbols,
    maxFinalists: fastMode
      ? (activeSession.session === 'REGULAR' ? 10 : 8)
      : (activeSession.session === 'REGULAR' ? 14 : 10),
    profile: prof,
  });
  const symbols = screener.finalists.length
    ? screener.finalists
    : pickRotatingScanBatch({ positions: p.positions, watchSymbols, batchSize: 10, seedNum: p.scanCursor || 0 });
  p.scanCursor = ((p.scanCursor || 0) + 6) % EVELYN_SCAN_UNIVERSE.length;

  // 2) Verified session-aware quotes + session-separated candles (1m Alpaca in fast REGULAR mode) + cached news (external ticks)
  const preferOneMin = Boolean(fastMode && activeSession.session === 'REGULAR');
  const [quotes, barResults] = await Promise.all([
    fetchVerifiedQuotesBatch(symbols, activeSession, {
      fhKey,
      screenerMeta: screener.metaBySym,
      maxFinnhubQuotes: !fastMode && activeSession.session === 'REGULAR' ? 8 : 0,
      nowMs,
    }),
    Promise.allSettled(symbols.map((s) => fetchSessionCandles(s, activeSession, { preferOneMin }))),
  ]);

  const newsBySym = {};
  if (fhKey && !fastMode) {
    const newsTargets = symbols.slice(0, 4);
    const newsRes = await Promise.allSettled(newsTargets.map((s) => fetchFinnhubNewsCached(s, fhKey, 3)));
    newsRes.forEach((r, i) => {
      if (r.status === 'fulfilled' && Array.isArray(r.value) && r.value.length) {
        newsBySym[newsTargets[i]] = r.value[0];
      }
    });
  }

  const indicatorsMap = {};
  barResults.forEach((r, idx) => {
    if (r.status !== 'fulfilled' || !r.value) return;
    const sym = symbols[idx];
    const ind = computeSessionIndicators(r.value, sym, activeSession, newsBySym[sym] || null);
    if (ind) indicatorsMap[sym] = ind;
  });

  // 3) Pure deterministic rule-based trading cycle (ZERO LLM calls for scanning/scoring/decision)
  const cycle = runDeterministicShortTermCycle({
    portfolio: p,
    quotes,
    indicatorsMap,
    screenerReport: screener,
    sessionInfo: activeSession,
    hasSignalFn: (k, ttlMs = 12 * 3600 * 1000) => hasSignalBeenProcessed(k, ttlMs, nowMs),
    markSignalFn: (k, ts) => markSignalProcessed(k, ts),
    nextScanMinutes,
    nowMs,
  });

  // 4) Optional 1-sentence LLM explanation ONLY when a real virtual trade executed (never on no-trade scans!)
  const ai = getGeminiClient();
  if (cycle.executedTrades.length > 0 && ai) {
    try {
      const trSummary = cycle.executedTrades
        .map((t) => `${t.side === 'BUY' ? '買入' : '平倉'} ${t.symbol} @ $${t.price.toFixed(2)}（${t.reason}）`)
        .join('；');
      const inter = await runGeminiInteraction(ai, {
        model: 'gemini-helium',
        preferLite: true,
        system_instruction: '你係 OneCorp 投資長 Evelyn。用自然香港廣東話寫 1 句簡短解釋（30–50字內，零 Emoji，唔保證賺錢），淨係根據以下已執行嘅真實虛擬交易數據，唔准加任何未提供嘅價格或新聞。',
        input: `時段：${activeSession.label}｜已執行：${trSummary}`,
        generation_config: { thinking_level: 'minimal', max_output_tokens: 120 },
        store: false,
      }, 8000);
      const txt = stripEmojis(String(inter?.output_text || '').trim());
      if (txt) cycle.portfolio.lastSummary = txt.slice(0, 400);
    } catch {
      // Deterministic summary already populated — silently ignore optional LLM timeout/429
    }
  }

  return {
    ...cycle,
    diagnostics: { ...getMarketDataDiagnostics(), ...getPersistenceStatus(), maxPositions: MAX_CONCURRENT_POSITIONS },
  };
}

app.post('/api/evelyn/paper-live', requireFirebaseAuth, async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const watchSymbols = Array.isArray(body.watchSymbols) ? body.watchSymbols : [];
  const nowMs = Date.now();
  const sessionInfo = getUsMarketSession(nowMs);
  try {
    if (!evelynHydratedOnce) {
      await hydrateEvelynState(readRuntimeJson, writeRuntimeJson).catch(() => null);
      evelynHydratedOnce = true;
    }
    const state = readRuntimeJson('reminders.json', { events: [], duties: [], commuteAlerts: [], sent: {} });
    const existingPaper = state.paperPortfolio && typeof state.paperPortfolio === 'object'
      ? sanitizePaperPortfolio(state.paperPortfolio)
      : null;
    const incomingPaper = body.portfolio && typeof body.portfolio === 'object'
      ? sanitizePaperPortfolio(body.portfolio)
      : null;
    const { merged, serverNewer } = mergePaperPortfoliosSafe(existingPaper, incomingPaper, Boolean(body.forceResetPaper));
    if (!merged) {
      return res.json({
        ok: true,
        portfolio: null,
        quotes: {},
        session: sessionInfo,
        autoTradeStarted: false,
        diagnostics: { ...getMarketDataDiagnostics(), ...getPersistenceStatus(), maxPositions: MAX_CONCURRENT_POSITIONS },
      });
    }
    const live = await markPortfolioLiveQuotes(merged, watchSymbols, sessionInfo);
    const riskCheck = evaluateHardRiskExits(
      live.portfolio,
      live.quotes,
      { ...sessionInfo, applyFriction: true },
      nowMs
    );
    live.portfolio = riskCheck.portfolio;
    if (riskCheck.executedTrades.length || Boolean(body.forceResetPaper)) {
      if (Boolean(body.forceResetPaper)) {
        const pending = readRuntimeJson('pending.json', { drafts: [], health: {} });
        if (pending && pending.paperPortfolio) {
          delete pending.paperPortfolio;
          writeRuntimeJson('pending.json', pending);
        }
      }
      await persistEvelynState(live.portfolio, readRuntimeJson, writeRuntimeJson, {
        forceCloud: Boolean(body.forceResetPaper),
      }).catch(() => null);
    } else {
      const freshState = readRuntimeJson('reminders.json', state);
      writeRuntimeJson('reminders.json', { ...freshState, paperPortfolio: live.portfolio });
    }
    if (riskCheck.executedTrades.length) {
      const pending = readRuntimeJson('pending.json', { drafts: [], health: {} });
      pending.paperPortfolio = live.portfolio;
      writeRuntimeJson('pending.json', pending);
      const hkRiskDate = new Date(nowMs + 8 * 3600 * 1000).toISOString().slice(0, 10);
      const hkRiskTime = new Date(nowMs).toLocaleTimeString('zh-HK', { timeZone: 'Asia/Hong_Kong', hour: '2-digit', minute: '2-digit', hour12: false });
      for (const tr of riskCheck.executedTrades) {
        const notice = buildTrioTradeNoticeSafe(tr, live.portfolio, sessionInfo, null);
        recordAutonomousOutput({
          activity: {
            id: `risk-${nowMs}-${tr.symbol}`,
            colleague: 'evelyn',
            colleagueName: 'Evelyn',
            role: '投資長·短線風控',
            kind: 'trade',
            title: notice.title,
            summary: `${tr.symbol}@$${tr.price.toFixed(2)}(${tr.exitType}${tr.gapThroughStop ? '・跳空' : ''})｜淨值 US$${riskCheck.totalEquity.toFixed(2)}`.slice(0, 120),
            at: nowMs,
            hkDate: hkRiskDate,
            hkTime: hkRiskTime,
          },
        });
      }
    }

    let autoTradeStarted = false;
    let autoTradeReason = '';
    const autoTradeIfDue = body.autoTradeIfDue !== false;
    const forceRunNow = Boolean(body.forceRunNow) && Number(live.portfolio.initialCash || 0) > 0;
    const allowExt = live.portfolio.extendedHours !== false;
    const sessKey = `${sessionInfo.tradingDate}:${sessionInfo.session}`;
    const lastDeepMs = getLastDeepScanMs(sessKey);
    const intervalMin = sessionInfo.session === 'REGULAR' ? 4.5 : 14.5;
    const dueByClock = sessionInfo.isTradeable && (allowExt || sessionInfo.session === 'REGULAR') && (nowMs - lastDeepMs >= intervalMin * 60 * 1000);
    const autoStatus = !live.portfolio.enabled
      ? '自動交易已暫停'
      : !sessionInfo.isTradeable
        ? sessionInfo.label
        : (!allowExt && sessionInfo.session !== 'REGULAR')
          ? '已設定只限正常盤自動交易'
          : dueByClock
            ? '等待執行本輪全美股規則掃描'
            : sessionInfo.nextScanHint || '規則引擎守護中';

    if ((forceRunNow || (autoTradeIfDue && live.portfolio.enabled && dueByClock)) && !evelynPaperRunning) {
      autoTradeStarted = true;
      autoTradeReason = forceRunNow ? '手動即時評估' : `${sessionInfo.label}規則掃描`;
      evelynPaperRunning = true;
      markDeepScanNow(sessKey, nowMs);
      const hkDate = new Date(nowMs + 8 * 3600 * 1000).toISOString().slice(0, 10);
      runEvelynPaperCycle({
        portfolio: live.portfolio,
        watchSymbols,
        hkDate,
        sessionInfo,
        nowMs,
      })
        .then(async (cycle) => {
          if (!cycle || !cycle.portfolio) return;
          await persistEvelynState(cycle.portfolio, readRuntimeJson, writeRuntimeJson).catch(() => null);
          const pending = readRuntimeJson('pending.json', { drafts: [], health: {} });
          pending.paperPortfolio = cycle.portfolio;
          writeRuntimeJson('pending.json', pending);
          for (const tr of (cycle.executedTrades || [])) {
            const notice = buildTrioTradeNoticeSafe(tr, cycle.portfolio, sessionInfo, null);
            const bgMs = Date.now();
            recordAutonomousOutput({
              activity: {
                id: `trd-${bgMs}-${tr.symbol}-${tr.side}`,
                colleague: 'evelyn',
                colleagueName: 'Evelyn',
                role: `投資長·${sessionInfo.label}短炒`,
                kind: 'trade',
                title: notice.title,
                summary: `${tr.side === 'BUY' ? '買入' : '平倉'} ${tr.symbol}×${tr.shares}@$${tr.price.toFixed(2)}｜淨值 US$${cycle.totalEquity.toFixed(2)}`.slice(0, 120),
                at: bgMs,
                hkDate,
                hkTime: new Date(bgMs).toLocaleTimeString('zh-HK', { timeZone: 'Asia/Hong_Kong', hour: '2-digit', minute: '2-digit', hour12: false }),
              },
            });
            dispatchWebPush({
              title: notice.title,
              body: notice.body,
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
      autoStatus,
      diagnostics: { ...getMarketDataDiagnostics(), ...getPersistenceStatus(), maxPositions: MAX_CONCURRENT_POSITIONS },
    });
  } catch (err) {
    console.error('Evelyn paper-live error:', err?.message || err);
    return res.status(502).json({ error: err?.message || '即時更新報價失敗，請稍後再試。' });
  }
});

app.post('/api/evelyn/paper-trade', requireFirebaseAuth, async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const nowMs = Date.now();
  const hkDate = new Date(nowMs + 8 * 3600 * 1000).toISOString().slice(0, 10);
  const watchSymbols = Array.isArray(body.watchSymbols) ? body.watchSymbols : [];
  const sessionInfo = getUsMarketSession(nowMs);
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
      nowMs,
    });
    await persistEvelynState(result.portfolio, readRuntimeJson, writeRuntimeJson).catch(() => null);
    for (const tr of (result.executedTrades || [])) {
      const notice = buildTrioTradeNoticeSafe(tr, result.portfolio, sessionInfo, null);
      recordAutonomousOutput({
        activity: {
          id: `trd-${nowMs}-${tr.symbol}-${tr.side}`,
          colleague: 'evelyn',
          colleagueName: 'Evelyn',
          role: `投資長·${sessionInfo.label}短炒`,
          kind: 'trade',
          title: notice.title,
          summary: `${tr.side === 'BUY' ? '買入' : '平倉'} ${tr.symbol}×${tr.shares}@$${tr.price.toFixed(2)}｜淨值 US$${result.totalEquity.toFixed(2)}`.slice(0, 120),
          at: nowMs,
          hkDate,
          hkTime: new Date(nowMs).toLocaleTimeString('zh-HK', { timeZone: 'Asia/Hong_Kong', hour: '2-digit', minute: '2-digit', hour12: false }),
        },
      });
      if (body.pushNotify) {
        dispatchWebPush({
          title: notice.title,
          body: notice.body,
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

function buildDeterministicDailyFortune(chart, todayChart, targetDate, gender = '男', question = '') {
  const elemOfStem = { '甲': '木', '乙': '木', '丙': '火', '丁': '火', '戊': '土', '己': '土', '庚': '金', '辛': '金', '壬': '水', '癸': '水' };
  const genMap = { '木': '火', '火': '土', '土': '金', '金': '水', '水': '木' };
  const dayStem = String(chart?.dayPillar || '甲')[0] || '甲';
  const flowStem = String(todayChart?.dayPillar || '甲')[0] || '甲';
  const natalEl = elemOfStem[dayStem] || '木';
  const flowEl = elemOfStem[flowStem] || '水';

  let hash = 0;
  const seed = `${targetDate}|${chart?.birthDate || ''}|${chart?.dayPillar || ''}|${todayChart?.dayPillar || ''}`;
  for (let i = 0; i < seed.length; i++) {
    hash = ((hash * 31) + seed.charCodeAt(i)) >>> 0;
  }

  let baseScore = 74;
  let relationNote = '流日同原局節奏平穩，適合按部就班推進計劃。';
  if (genMap[flowEl] === natalEl) {
    baseScore = 84;
    relationNote = `今日流日屬${flowEl}生扶你日主${natalEl}，貴人同精神能量較順。`;
  } else if (flowEl === natalEl) {
    baseScore = 79;
    relationNote = `今日流日屬${flowEl}同你日主比和，自信心穩，適合自己拍板處理難題。`;
  } else if (genMap[natalEl] === flowEl) {
    baseScore = 76;
    relationNote = `今日流日屬${flowEl}為你日主所生，創意與表達力活躍，但記得控制消耗。`;
  } else {
    baseScore = 69;
    relationNote = `今日流日屬${flowEl}同原局有拉扯，大事宜先核對細節唔好心急。`;
  }
  const score = Math.max(64, Math.min(92, baseScore + ((hash % 9) - 4)));

  const colorByEl = {
    '木': ['墨綠色', '青色', '橄欖綠'],
    '火': ['酒紅色', '暖橙色', '啡紅'],
    '土': ['卡其色', '米黃色', '淺啡'],
    '金': ['銀色', '白色', '灰白'],
    '水': ['深藍色', '黑色', '湖水藍'],
  };
  const dirByEl = { '木': '正東', '火': '正南', '土': '西南', '金': '正西', '水': '正北' };
  const numByEl = { '木': '3、8', '火': '2、7', '土': '5、10', '金': '4、9', '水': '1、6' };
  const suitablePool = ['整理重點清單', '專注深造或覆盤', '同重要人選簡短對齊', '規劃未來一週預算', '提早做輕量伸展', '核對合約或細則'];
  const avoidPool = ['衝動消費', '熬夜睇手機', '一時意氣爭拗', '唔核實就落決定', '過量飲咖啡因', '拖延收尾步驟'];

  const luckColors = colorByEl[flowEl] || colorByEl['水'];
  const luckColor = luckColors[hash % luckColors.length];
  const luckDir = dirByEl[flowEl] || '東南';
  const luckNumber = numByEl[flowEl] || '1、6';
  const suitable = `${suitablePool[hash % suitablePool.length]}、${suitablePool[(hash + 2) % suitablePool.length]}`;
  const avoid = `${avoidPool[(hash + 1) % avoidPool.length]}、${avoidPool[(hash + 4) % avoidPool.length]}`;
  const focusLine = question ? `針對你想問嘅「${question.slice(0, 30)}」，今日適合先蒐集真資料再做決定。` : '先做好最關鍵一兩件大事，效率會比樣樣同時開更快。';

  const report =
    `${targetDate} 係 ${todayChart?.dayPillar || ''}流日（${flowEl}氣主導），整體節奏${score >= 82 ? '偏順' : score >= 75 ? '平穩' : '宜穩守'}。${relationNote}\n` +
    `【事業與財運】${focusLine} 涉及金錢支出或交易前先計風險，唔好憑直覺加碼。\n` +
    `【人緣與感情】講話保持直接溫和，有誤會當日講清，避免擺喺心入面猜度。\n` +
    `【健康與心境】記得補水同留返二十分鐘靜心放鬆，早啲瞓幫明日叉電。\n` +
    `【Master Vance 提點】方位${luckDir}、配搭${luckColor}做小提示，純屬傳統文化與娛樂參考，並不構成保證。`;

  return {
    score,
    luckColor,
    luckDir,
    luckNumber,
    suitable,
    avoid,
    report,
  };
}

async function computeVanceDailyFortune({ ai = null, birthDate, birthHour = null, gender = '男', targetDate = '', question = '' } = {}) {
  const safeTarget = /^\d{4}-\d{2}-\d{2}$/.test(String(targetDate || '').trim())
    ? String(targetDate).trim()
    : new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);

  let hourNum = null;
  if (birthHour !== undefined && birthHour !== null && birthHour !== '') {
    const parsedH = Number(birthHour);
    if (Number.isInteger(parsedH) && parsedH >= 0 && parsedH <= 23) hourNum = parsedH;
  }

  const chart = computeBaZiChart(birthDate, hourNum);
  if (!chart) return { ok: false, error: '請輸入正確嘅西曆出生日期（YYYY-MM-DD）。' };
  const todayChart = computeBaZiChart(safeTarget, 12);
  const todayPillar = `${todayChart.yearPillar}年 ${todayChart.monthPillar}月 ${todayChart.dayPillar}日`;
  const baseline = buildDeterministicDailyFortune(chart, todayChart, safeTarget, gender, question);

  if (!ai) {
    return { ok: true, mode: 'daily', targetDate: safeTarget, todayPillar, chart, daily: baseline, usedFallback: true };
  }

  const elStr = Object.entries(chart.elements).map(([k, v]) => `${k}${v}`).join('、');
  try {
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
        '你係 OneCorp 風水命理師 Master Vance，精通傳統子平八字同流日干支生剋。用自然優雅嘅香港廣東話（繁體中文）回覆 Alex，理性務實、唔迷信恐嚇、唔用 Emoji、唔寫「結論先行：」模板，輸出嚴格 JSON。',
      input:
        `命主資料：Alex（${gender}），西曆出生 ${chart.birthDate}，生肖屬${chart.zodiac}\n` +
        `四柱八字：年柱【${chart.yearPillar}】、月柱【${chart.monthPillar}】、日柱【${chart.dayPillar}】、時柱【${chart.hourPillar}】\n` +
        `日主：${chart.dayMaster}｜五行分佈：${elStr}\n` +
        `測算日期：${safeTarget}（流日干支：${todayPillar}）\n` +
        (question ? `Alex 特別想問：${question}\n` : '') +
        '請根據原局八字與今日流日干支作用，計算今日運程：\n' +
        '- score：綜合運勢分數（55–98 整數）\n' +
        '- luckColor：今日幸運顏色（簡短 2–6 字）\n' +
        '- luckDir：今日吉方（例：東南／正北）\n' +
        '- luckNumber：今日幸運數字（例：3、8）\n' +
        '- suitable：今日宜（精簡 2–3 項）\n' +
        '- avoid：今日忌（精簡 2–3 項）\n' +
        '- report：嚴格用換行分隔！第一行直接用自然一句話概括今日氣場（唔好寫「結論先行：」）。\n之後逐行用\n【事業與財運】1–2句精簡重點\n【人緣與感情】1–2句精簡重點\n【健康與心境】1–2句精簡重點\n【Master Vance 提點】1句具體貼士並標明純屬娛樂參考。',
      response_format: { type: 'text', mime_type: 'application/json', schema: dailySchema },
      generation_config: { thinking_level: 'minimal', max_output_tokens: 750 },
      store: false,
    }, 22000);
    const parsed = parseGeminiJson(interaction?.output_text || '{}');
    const cleanReport = stripEmojis(String(parsed.report || baseline.report).replace(/^結論先行[：:\s]*/gm, '').trim());
    return {
      ok: true,
      mode: 'daily',
      targetDate: safeTarget,
      todayPillar,
      chart,
      daily: {
        score: Math.max(1, Math.min(100, Math.round(Number(parsed.score) || baseline.score))),
        luckColor: stripEmojis(String(parsed.luckColor || baseline.luckColor).slice(0, 20)),
        luckDir: stripEmojis(String(parsed.luckDir || baseline.luckDir).slice(0, 20)),
        luckNumber: stripEmojis(String(parsed.luckNumber || baseline.luckNumber).slice(0, 20)),
        suitable: stripEmojis(String(parsed.suitable || baseline.suitable).slice(0, 80)),
        avoid: stripEmojis(String(parsed.avoid || baseline.avoid).slice(0, 80)),
        report: cleanReport || baseline.report,
      },
      usedFallback: false,
    };
  } catch (err) {
    console.warn('Vance daily Gemini fallback:', err?.message || err);
    return { ok: true, mode: 'daily', targetDate: safeTarget, todayPillar, chart, daily: baseline, usedFallback: true };
  }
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

  if (mode === 'daily') {
    const dailyRes = await computeVanceDailyFortune({
      ai,
      birthDate,
      birthHour: hourNum,
      gender,
      targetDate,
      question,
    });
    if (!dailyRes.ok) return res.status(400).json({ error: dailyRes.error || '計算失敗。' });
    return res.json(dailyRes);
  }

  if (!ai) {
    return res.status(503).json({ error: '後端未設定 GEMINI_API_KEY，暫時未能由 Master Vance 解盤。' });
  }

  const elStr = Object.entries(chart.elements).map(([k, v]) => `${k}${v}`).join('、');
  try {
    const interaction = await runGeminiInteraction(ai, {
      model: 'gemini-helium',
      system_instruction:
        '你係 OneCorp 風水命理師 Master Vance，精通子平八字與傳統命理。用簡潔優雅嘅香港廣東話（繁體中文）為 Alex 解盤（務實正面、每段只寫 2 句精簡重點、唔用 Emoji、唔寫「結論先行：」模板）。\n' +
        '第一行直接用一句自然說話概括核心格局與最大優勢。\n' +
        '之後每段單獨換行：\n【命局與日主性格】\n【五行喜忌與開運方向】\n【事業與財運格局】\n【感情人緣與健康養生】\n【2026 丙午流年重點與行動建議】\n（註明純屬傳統文化與娛樂參考）',
      input:
        `命主資料：Alex（${gender}），西曆出生 ${chart.birthDate}，生肖屬${chart.zodiac}\n` +
        `四柱八字：年柱【${chart.yearPillar}】、月柱【${chart.monthPillar}】、日柱【${chart.dayPillar}】、時柱【${chart.hourPillar}】\n` +
        `日主：${chart.dayMaster}｜五行分佈：${elStr}\n` +
        (question ? `Alex 特別想了解：${question}` : '請幫 Alex 詳批一生八字格局與今年流年運勢。'),
      generation_config: { thinking_level: 'minimal', max_output_tokens: 900 },
      store: false,
    }, 25000);
    const report = stripEmojis((interaction?.output_text || '').replace(/^結論先行[：:\s]*/gm, '').trim());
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
  // Immediately restore schedules, push subscriptions, Evelyn state, pending drafts & autonomous queue from free Firebase Spark Firestore
  ensureCloudRuntimeHydrated().catch((e) => console.warn('Startup cloud hydrate warning:', e?.message || e));
  // Built-in 60-second background scheduler: checks live bus ETA alerts, calendar reminders, morning briefing & scheduled pushes automatically while server is running
  setTimeout(() => {
    runCronChecks({ source: 'internal' }).catch((e) => console.warn('Initial cron tick error:', e?.message || e));
  }, 15000).unref?.();
  setInterval(() => {
    runCronChecks({ source: 'internal' }).catch((e) => console.warn('Internal cron tick error:', e?.message || e));
  }, 60000).unref?.();
  // Fast 30-second live open-position risk guard (free Alpaca batch snapshot, zero Finnhub calls, zero Firestore writes unless a trade exits)
  setInterval(() => {
    runEvelynFastRiskGuard().catch((e) => console.warn('Fast risk guard error:', e?.message || e));
  }, 30000).unref?.();
});
