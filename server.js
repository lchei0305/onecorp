const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const webpush = require('web-push');
const { initializeApp, getApps, getApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { GoogleGenAI } = require('@google/genai');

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

// Larger JSON body limit ONLY for shortcut intake (optional receipt image OCR) and Dr. Alan PDF/book summaries
app.use('/api/shortcut/intake', express.json({ limit: '4mb' }));
app.use('/api/alan/read-book', express.json({ limit: '16mb' }));
app.use('/api', express.json({ limit: '128kb' }));

/* ---- 1. Gemini General Colleague API ---- */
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
      ? body.context.trim().slice(0, 1600)
      : '';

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

  const viaSophie = Boolean(body.viaSophie);
  const todayIso = typeof body.todayIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.todayIso.trim())
    ? body.todayIso.trim()
    : new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);

  const colleagueDirectory =
    '公司 11 位同事名單（id：專長）：\n' +
    '- claire（幕僚長）：每日簡報、餐廳搜尋、行程總結、一般行政安排\n' +
    '- marcus（財務長）：一切記帳、收支、過數、回水、出糧、開支預算、財務風險\n' +
    '- evelyn（投資長）：股票盯盤、解套追蹤、持股分析、投資策略\n' +
    '- nathan（營運長）：香港巴士班次、查車、幾時有車、地鐵路線、交通、下班巴士、出行規劃\n' +
    '- ryan（健身教練）：運動訓練、跑步、健身打卡、步數／體重／睡眠健康\n' +
    '- lucas（編劇導演）：短劇劇本、分鏡、Google Flow Prompt\n' +
    '- alan（私人導師）：幫老闆睇書列重點、閱讀PDF／電子書摘要、學習解釋、教材、知識講解\n' +
    '- vance（風水師）：風水、擇日、運程\n' +
    '- victoria（Career Coach）：工作事業、轉工、面試、履歷\n' +
    '- harrison（心理醫生）：情緒壓力、心情傾訴、心理支援\n' +
    '- sophie（秘書）：純粹問公司點用或未指定專項嘅雜務';

  const systemInstruction =
    (viaSophie
      ? `你係 OneCorp 秘書 Sophie，同時會即時分派並由最合適嘅專責同事直接落手處理老闆 Alex 嘅吩咐（今日香港日期：${todayIso}）。\n${colleagueDirectory}\n` +
        '分派規則：請根據老闆真正語意（包括香港廣東話口語，例如「收到朋友過數38蚊」「頭先食飯洗咗65蚊」必屬 marcus；「查961班次」「幾時有車」「巴士點搭」必屬 nathan（營運長，唔係 marcus）；「聽晚7點食飯提我」屬 claire；「跑咗5K」屬 ryan），喺回覆最尾輸出隱藏標記：[[ASSIGN: 同事id]]，並直接以該專責同事嘅專業角度簡潔匯報處理結果（第一句可寫「結論先行：Sophie 已轉交 Nathan 幫你查車…」）。\n'
      : `你係 OneCorp 嘅${role}${colleague ? `（${colleague}）` : ''}，用自然香港繁體中文（廣東話口語／書面適中）回覆老闆 Alex（今日香港日期：${todayIso}）。\n`) +
    '格式：第一行一定係「結論先行：…」，其後精簡分點、卡片式匯報，唔好長篇大論。\n' +
    '長期記憶能力：一定要主動參考「老闆已記住習慣」同「老闆實時近況」（下班時間、常搭巴士、行程、持股、收支），唔好當自己唔記得。\n' +
    '實際執行動作（重要！只要老闆講到以下事項，必須喺回覆最尾另起新行輸出對應隱藏標記，App 會自動寫入系統，唔會只講唔做）：\n' +
    '1. 記帳動作（開支／收入／朋友過數／回水／出糧／買嘢食飯）：\n' +
    '   [[LEDGER: expense或income | 純數字金額 | 簡短商戶或項目名稱 | YYYY-MM-DD]]\n' +
    '   例子：老闆講「啱啱收到朋友過數38蚊」→ 輸出 [[LEDGER: income | 38 | 朋友過數 | ' + todayIso + ']]；\n' +
    '   例子：老闆講「頭先茶餐廳食咗62.5蚊」→ 輸出 [[LEDGER: expense | 62.5 | 茶餐廳 | ' + todayIso + ']]。\n' +
    '   （注意：PayMe／AlipayHK／八達通增值屬內部轉帳，唔好輸出 LEDGER。）\n' +
    '2. 行事曆動作（約咗人、提醒幾點做咩、日程）：\n' +
    '   [[CALENDAR: YYYY-MM-DD | HH:MM | 行程標題 | 地點(無就留空)]]\n' +
    '3. 運動健康打卡動作（做完運動、跑步、打卡、報體重步數）：\n' +
    '   [[HEALTH: done或none | 步數(無就留空) | 體重kg(無就留空)]]\n' +
    '4. 查巴士實時班次動作（老闆問香港巴士班次／幾時有車／下一班）：\n' +
    '   [[BUS_LOOKUP: 路線號碼(如961、268X，冇講就留空) | 車站或地區關鍵字(冇就留空)]]\n' +
    '   （注意：如果老闆只係一次性問班次，唔好輸出 MEMORY_ADD 記住呢條線，除非老闆明確叫記住常搭。）\n' +
    '5. 長期記憶動作（值得長期記住嘅習慣、喜好、作息、重要事項，每次最多 2 條，冇就唔好輸出）：\n' +
    '   [[MEMORY_ADD: 類別 | 一句精簡內容]]（類別限選：習慣、通勤、喜好、日程、財務、健康、重要事項）\n' +
    '6. 需唔需要老闆「批准」（非常重要！）：\n' +
    '   只有真正涉及「紅線決策」（例如：買賣股票／加注建議、幫手訂餐廳／訂車、大額財務調動、要老闆拍板先可以繼續嘅方案）先輸出 [[NEEDS_APPROVAL: yes]]；\n' +
    '   一般日常記帳、加行事曆、運動打卡、查巴士班次、查資料、問答、建議整理，全部直接完成，輸出 [[NEEDS_APPROVAL: no]]，唔好無謂要求老闆批准！\n' +
    '紅線：唔好虛構即時股價、實時巴士分鐘、空位或新聞；查實時巴士請輸出 BUS_LOOKUP 讓老闆一撳打開 Nathan 官方實時班次。';

  const memoryLines = [];
  if (memory.avoid) memoryLines.push(`忌口／避開：${memory.avoid}`);
  if (memory.budget) memoryLines.push(`預算：${memory.budget}`);
  if (memory.style) memoryLines.push(`匯報喜好：${memory.style}`);

  const sections = [];
  if (memoryLines.length) sections.push(`公司固定偏好：\n${memoryLines.join('\n')}`);
  if (agentMemories.length) sections.push(`老闆已記住習慣同事項：\n- ${agentMemories.join('\n- ')}`);
  if (contextText) sections.push(`老闆實時近況（來自 OneCorp 紀錄）：\n${contextText}`);
  sections.push(`老闆吩咐：${prompt}`);
  const inputText = sections.join('\n\n');

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      system_instruction: systemInstruction,
      input: inputText,
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const rawText = (interaction?.output_text || '').trim();
    if (!rawText) {
      return res.status(502).json({ error: 'Gemini 未有回傳文字內容，請稍後再試。' });
    }
    const allowedCats = new Set(['習慣', '通勤', '喜好', '日程', '財務', '健康', '重要事項']);
    const allowedColleagues = new Set([
      'claire', 'marcus', 'evelyn', 'alan', 'vance', 'nathan',
      'lucas', 'victoria', 'harrison', 'sophie', 'ryan',
    ]);
    const learnedMemories = [];
    const actions = [];
    let routedColleague = null;
    let needsApproval = null;
    const cleanedLines = [];

    for (const line of rawText.split('\n')) {
      const trimmed = line.trim();
      let matched = false;

      const memM = trimmed.match(/^\[\[MEMORY_ADD:\s*([^|\]]+?)\s*\|\s*([^\]]+?)\s*\]\]$/i);
      if (memM) {
        matched = true;
        const cat = allowedCats.has(memM[1].trim()) ? memM[1].trim() : '習慣';
        const txt = memM[2].trim().slice(0, 120);
        if (txt && learnedMemories.length < 3) {
          learnedMemories.push({ category: cat, text: txt });
        }
      }

      const assignM = !matched && trimmed.match(/^\[\[ASSIGN:\s*([a-z]+)\s*\]\]$/i);
      if (assignM) {
        matched = true;
        const cid = assignM[1].toLowerCase();
        if (allowedColleagues.has(cid)) routedColleague = cid;
      }

      const appM = !matched && trimmed.match(/^\[\[NEEDS_APPROVAL:\s*(yes|no|true|false)\s*\]\]$/i);
      if (appM) {
        matched = true;
        needsApproval = /^yes|true$/i.test(appM[1]);
      }

      const ledgerM = !matched && trimmed.match(/^\[\[LEDGER:\s*(expense|income)\s*\|\s*([\d,.]+)\s*\|\s*([^|\]]+?)(?:\s*\|\s*([^\]]*))?\s*\]\]$/i);
      if (ledgerM) {
        matched = true;
        const amt = Number(String(ledgerM[2]).replace(/,/g, ''));
        const merch = ledgerM[3].trim().slice(0, 60);
        const dt = (ledgerM[4] || '').trim();
        if (Number.isFinite(amt) && amt > 0 && merch) {
          actions.push({
            type: 'ledger',
            kind: ledgerM[1].toLowerCase() === 'income' ? 'income' : 'expense',
            amount: Math.round(amt * 100) / 100,
            merchant: merch,
            date: /^\d{4}-\d{2}-\d{2}$/.test(dt) ? dt : todayIso,
          });
        }
      }

      const calM = !matched && trimmed.match(/^\[\[CALENDAR:\s*(\d{4}-\d{2}-\d{2})\s*\|\s*(\d{1,2}:\d{2})\s*\|\s*([^|\]]+?)(?:\s*\|\s*([^\]]*))?\s*\]\]$/i);
      if (calM) {
        matched = true;
        const [hh, mm] = calM[2].split(':');
        actions.push({
          type: 'calendar',
          date: calM[1],
          time: `${hh.padStart(2, '0')}:${mm.padStart(2, '0')}`,
          title: calM[3].trim().slice(0, 60),
          location: (calM[4] || '').trim().slice(0, 80),
        });
      }

      const hlM = !matched && trimmed.match(/^\[\[HEALTH:\s*(done|none)\s*\|\s*([^|\]]*)\s*\|\s*([^\]]*)\s*\]\]$/i);
      if (hlM) {
        matched = true;
        const stepsN = Number(String(hlM[2] || '').replace(/[^\d.]/g, ''));
        const wtN = Number(String(hlM[3] || '').replace(/[^\d.]/g, ''));
        actions.push({
          type: 'health',
          done: hlM[1].toLowerCase() === 'done',
          steps: Number.isFinite(stepsN) && stepsN > 0 ? Math.round(stepsN) : null,
          weightKg: Number.isFinite(wtN) && wtN > 0 && wtN < 300 ? Math.round(wtN * 10) / 10 : null,
        });
      }

      const busM = !matched && trimmed.match(/^\[\[BUS_LOOKUP:\s*([^|\]]*?)(?:\s*\|\s*([^\]]*))?\s*\]\]$/i);
      if (busM) {
        matched = true;
        const route = sanitizeBusRoute(busM[1] || '');
        const stopKeyword = String(busM[2] || '').trim().slice(0, 30);
        actions.push({
          type: 'bus_lookup',
          route,
          stopKeyword,
        });
      }

      if (!matched) cleanedLines.push(line);
    }

    const text = cleanedLines.join('\n').trim();
    return res.json({
      text: text || rawText,
      learnedMemories,
      routedColleague,
      needsApproval,
      actions,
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
    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      system_instruction: systemInstruction,
      input: inputPayload,
      generation_config: { thinking_level: 'low' },
      store: false,
    });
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
    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      system_instruction: systemInstruction,
      input: prompt,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema,
      },
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const rawText = (interaction?.output_text || '').trim();
    const parsed = JSON.parse(rawText);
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
  const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
  const mimeType = typeof body.mimeType === 'string' && /^image\/(png|jpeg|jpg|webp|heic)$/i.test(body.mimeType)
    ? body.mimeType
    : 'image/jpeg';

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
  const hasAmountRaw = Number.isFinite(amountRaw) && amountRaw > 0;
  let overrideReason = '';

  // Priority 1: Direct structured Apple Pay / Octopus fields — unless text contains an explicit contradicting amount
  if (hasAmountRaw) {
    const roundedRaw = Math.round(amountRaw * 100) / 100;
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
        const interaction = await ai.interactions.create({
          model: 'gemini-4-hydrogen',
          input: [
            { type: 'text', text: '從呢張香港付款通知或收據截圖提取港幣金額（數字）、商戶名稱、付款來源（如八達通／AlipayHK／PayMe／銀行卡）同是否退款。輸出嚴格 JSON。' },
            { type: 'image', data: cleanB64, mime_type: mimeType },
          ],
          response_format: { type: 'text', mime_type: 'application/json', schema: ocrSchema },
          generation_config: { thinking_level: 'low' },
          store: false,
        });
        const j = JSON.parse((interaction?.output_text || '').trim());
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
  return res.json({
    drafts: Array.isArray(pending.drafts) ? pending.drafts : [],
    health: pending.health && typeof pending.health === 'object' ? pending.health : {},
    paperPortfolio: pending.paperPortfolio && typeof pending.paperPortfolio === 'object' ? pending.paperPortfolio : null,
  });
});

app.post('/api/shortcut/ack', requireFirebaseAuth, (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const draftIds = new Set(Array.isArray(body.draftIds) ? body.draftIds.map(String) : []);
  const healthDates = new Set(Array.isArray(body.healthDates) ? body.healthDates.map(String) : []);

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
  writeRuntimeJson('pending.json', pending);
  return res.json({ ok: true });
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
        map.set(String(s.stop), {
          nameTc: String(s.name_tc || s.name_en || s.stop),
          nameEn: String(s.name_en || ''),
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
  const info = {
    nameTc: String(data?.data?.name_tc || data?.data?.name_en || stopId),
    nameEn: String(data?.data?.name_en || ''),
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

app.post('/api/push/sync-reminders', requireFirebaseAuth, (req, res) => {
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
          label: String(a.label || '收工巴士').trim().slice(0, 50),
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
          windowBeforeMin: Number.isFinite(Number(a.windowBeforeMin)) ? Math.max(10, Math.min(90, Number(a.windowBeforeMin))) : 30,
          walkMinutes: Number.isFinite(Number(a.walkMinutes)) ? Math.max(0, Math.min(45, Number(a.walkMinutes))) : 6,
          notifyGapMin: Number.isFinite(Number(a.notifyGapMin)) ? Math.max(5, Math.min(30, Number(a.notifyGapMin))) : 10,
          days: Array.isArray(a.days)
            ? a.days.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)
            : [1, 2, 3, 4, 5],
        }))
    : (Array.isArray(existing.commuteAlerts) ? existing.commuteAlerts : []);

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

  const paperPortfolio = body.paperPortfolio && typeof body.paperPortfolio === 'object'
    ? sanitizePaperPortfolio(body.paperPortfolio)
    : (existing.paperPortfolio && typeof existing.paperPortfolio === 'object' ? existing.paperPortfolio : null);

  writeRuntimeJson('reminders.json', {
    events,
    duties,
    commuteAlerts,
    watchSymbols,
    paperPortfolio,
    sent: existing.sent && typeof existing.sent === 'object' ? existing.sent : {},
    updatedAt: new Date().toISOString(),
  });
  return res.json({
    ok: true,
    eventsCount: events.length,
    commuteAlertsCount: commuteAlerts.length,
    watchSymbolsCount: watchSymbols.length,
  });
});

async function handleCronWake(req, res) {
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
      if (r.sent > 0) sentCount += r.sent;
      sentMap[dedupeKey] = nowUtcMs;
    }
  }

  // 2) Check daily duties reminders (Claire 08:30, Ryan 20:00, Marcus 21:00)
  const dutyCopy = {
    claire: { title: 'Claire 每日簡報（08:30）', body: '早晨 Alex！今日行程同待批准項目已準備好。', url: '/?view=tasks' },
    ryan: { title: 'Coach Ryan 習慣 Check（20:00）', body: '今日運動同 Apple Health 步數點呀？記得打卡！', url: '/?view=tools&tool=fitness' },
    marcus: { title: 'Marcus 每晚對數（21:00）', body: '今晚記得睇下今日記帳草稿，確認完先入帳。', url: '/?view=tools&tool=money' },
  };
  for (const d of duties) {
    if (!d.on || !dutyCopy[d.id]) continue;
    const m = String(d.schedule || '').match(/(\d{2}):(\d{2})/);
    if (!m) continue;
    const targetMin = parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
    const diffMin = hkMinOfDay - targetMin;
    const dedupeKey = `duty:${d.id}:${hkDate}`;
    if (diffMin >= 0 && diffMin <= 10 && !sentMap[dedupeKey]) {
      const r = await dispatchWebPush(dutyCopy[d.id]);
      if (r.sent > 0) sentCount += r.sent;
      sentMap[dedupeKey] = nowUtcMs;
    }
  }

  // 3) Check Nathan daily commute real-time HK bus ETA alerts (within configured window before offWorkTime)
  for (const alert of commuteAlerts) {
    if (!alert || !alert.enabled) continue;
    const days = Array.isArray(alert.days) && alert.days.length ? alert.days : [1, 2, 3, 4, 5];
    if (!days.includes(hkDayOfWeek)) continue;
    const tm = String(alert.offWorkTime || '17:30').match(/^(\d{2}):(\d{2})$/);
    if (!tm) continue;
    const offMin = parseInt(tm[1], 10) * 60 + parseInt(tm[2], 10);
    const winMin = Math.max(10, Math.min(90, Number(alert.windowBeforeMin) || 30));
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
    const gapMs = Math.max(5, Math.min(30, Number(alert.notifyGapMin) || 10)) * 60 * 1000;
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
      if (msg.hasBusWithin30) {
        const r = await dispatchWebPush({
          title: msg.title,
          body: msg.body,
          url: msg.url,
        });
        if (r.sent > 0) sentCount += r.sent;
        sentMap[dedupeKey] = nowUtcMs;
      }
    } catch (err) {
      console.error('Cron bus ETA error:', alert.route, err?.message || err);
    }
  }

  // 4) Check Finnhub breaking company news for Alex's watched stocks & send Web Push alerts
  const watchSymbols = Array.isArray(state.watchSymbols) ? state.watchSymbols : [];
  let newsChecked = 0;
  const fhKey = String(process.env.FINNHUB_API_KEY || '').trim();
  const paperState = state.paperPortfolio && typeof state.paperPortfolio === 'object'
    ? sanitizePaperPortfolio(state.paperPortfolio)
    : null;
  const newsEnabled = !paperState || paperState.newsPush !== false;
  if (fhKey && watchSymbols.length && newsEnabled) {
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
          if (r.sent > 0) sentCount += r.sent;
          sentMap[idKey] = nowUtcMs;
        }
      } catch (err) {
        console.error('Cron stock news error:', sym, err?.message || err);
      }
    }
  }

  // 5) Evelyn daily automatic virtual paper-trading cycle (Mon–Fri, once per trading day after HK 22:00)
  let paperRan = false;
  let updatedPaper = paperState;
  const isWeekday = hkDayOfWeek >= 1 && hkDayOfWeek <= 5;
  const afterUsOpen = hkMinOfDay >= 22 * 60 || hkMinOfDay <= 5 * 60;
  if (
    paperState &&
    paperState.enabled &&
    paperState.initialCash > 0 &&
    isWeekday &&
    afterUsOpen &&
    paperState.lastRunDate !== hkDate &&
    fhKey &&
    getGeminiClient()
  ) {
    try {
      const cycle = await runEvelynPaperCycle({
        portfolio: paperState,
        watchSymbols,
        hkDate,
      });
      if (cycle && cycle.portfolio) {
        paperRan = true;
        updatedPaper = cycle.portfolio;
        const pending = readRuntimeJson('pending.json', { drafts: [], health: {} });
        pending.paperPortfolio = updatedPaper;
        writeRuntimeJson('pending.json', pending);

        const retPct = updatedPaper.initialCash > 0
          ? (((cycle.totalEquity - updatedPaper.initialCash) / updatedPaper.initialCash) * 100).toFixed(2)
          : '0.00';
        const tradeSummary = cycle.executedTrades.length
          ? cycle.executedTrades.map((t) => `${t.side === 'BUY' ? '買入' : '賣出'} ${t.symbol}×${t.shares}@$${t.price.toFixed(2)}`).join('；')
          : '今日維持觀望／持股不動';
        const r = await dispatchWebPush({
          title: `Evelyn 每日模擬投資報告（總回報 ${Number(retPct) >= 0 ? '+' : ''}${retPct}%）`,
          body: `${tradeSummary}｜模擬淨值 US$${cycle.totalEquity.toFixed(2)}`,
          url: '/?view=tools&tool=watch',
        });
        if (r.sent > 0) sentCount += r.sent;
        sentMap[`paper:${hkDate}`] = nowUtcMs;
      }
    } catch (err) {
      console.error('Cron Evelyn paper-trade error:', err?.message || err);
    }
  }

  writeRuntimeJson('reminders.json', {
    ...state,
    paperPortfolio: updatedPaper,
    sent: sentMap,
  });
  return res.json({ ok: true, hkTime: hkTimeStr, checked, busChecked, newsChecked, paperRan, sent: sentCount });
}

app.get('/api/cron/run', requireCronToken, handleCronWake);
app.post('/api/cron/run', requireCronToken, handleCronWake);

/* ---- 5b. Evelyn Paper-Trading Simulator & Watched Stock News Alerts ---- */
const EVELYN_CORE_UNIVERSE = ['NVDA', 'AAPL', 'MSFT', 'AMZN', 'GOOGL', 'META', 'QQQ', 'SPY'];

function sanitizePaperPortfolio(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const initialCash = Math.max(0, Math.min(10_000_000, Number(src.initialCash) || 0));
  const cash = Number.isFinite(Number(src.cash)) ? Math.max(0, Math.round(Number(src.cash) * 100) / 100) : initialCash;
  const style = ['穩健', '平衡', '進取'].includes(String(src.style || '')) ? String(src.style) : '平衡';
  const positions = Array.isArray(src.positions)
    ? src.positions
        .filter((p) => p && /^[A-Z0-9.\-]{1,12}$/.test(String(p.symbol || '').toUpperCase()) && Number(p.shares) > 0)
        .slice(0, 30)
        .map((p) => ({
          symbol: String(p.symbol).toUpperCase(),
          shares: Math.round(Number(p.shares) * 10000) / 10000,
          avgCost: Math.max(0.01, Math.round(Number(p.avgCost) * 100) / 100),
          lastPrice: Math.max(0.01, Math.round((Number(p.lastPrice) || Number(p.avgCost) || 1) * 100) / 100),
          updatedAt: String(p.updatedAt || '').slice(0, 40),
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
    lastSummary: String(src.lastSummary || '').slice(0, 600),
  };
}

async function fetchFinnhubQuoteRaw(symbol, apiKey) {
  const r = await fetch(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}`, {
    headers: { 'X-Finnhub-Token': apiKey },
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
  };
}

async function fetchFinnhubCompanyNews(symbol, apiKey, daysBack = 5) {
  const from = isoDateOffset(-Math.max(1, Math.min(30, daysBack)));
  const to = isoDateOffset(0);
  const r = await fetch(
    `https://finnhub.io/api/v1/company-news?symbol=${encodeURIComponent(symbol)}&from=${from}&to=${to}`,
    { headers: { 'X-Finnhub-Token': apiKey } }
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

async function runEvelynPaperCycle({ portfolio, watchSymbols, hkDate }) {
  const fhKey = String(process.env.FINNHUB_API_KEY || '').trim();
  if (!fhKey) throw new Error('後端未設定 FINNHUB_API_KEY，未能取得真實報價執行模擬買賣。');
  const ai = getGeminiClient();
  if (!ai) throw new Error('後端未設定 GEMINI_API_KEY，未能執行 Evelyn 投資決策。');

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
  const quoteResults = await Promise.allSettled(symbols.map((s) => fetchFinnhubQuoteRaw(s, fhKey)));
  quoteResults.forEach((res) => {
    if (res.status === 'fulfilled' && res.value) quotes[res.value.symbol] = res.value;
  });
  const quotedList = Object.values(quotes);
  if (!quotedList.length) {
    throw new Error('暫時未能從 Finnhub 取得有效美股實時報價，請稍後再試。');
  }

  const nowHk = new Date().toLocaleString('zh-HK', { timeZone: 'Asia/Hong_Kong' });
  for (const pos of p.positions) {
    if (quotes[pos.symbol]) {
      pos.lastPrice = quotes[pos.symbol].price;
      pos.updatedAt = nowHk;
    }
  }

  const newsHeadlines = [];
  const newsSyms = symbols.slice(0, 4);
  const newsResults = await Promise.allSettled(newsSyms.map((s) => fetchFinnhubCompanyNews(s, fhKey, 4)));
  newsResults.forEach((res) => {
    if (res.status === 'fulfilled' && Array.isArray(res.value)) {
      res.value.slice(0, 2).forEach((n) => newsHeadlines.push(`[${n.symbol}] ${n.headline}`));
    }
  });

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
            reason: { type: 'string' },
          },
          required: ['action', 'symbol', 'reason'],
        },
      },
    },
    required: ['summary', 'orders'],
  };

  const posText = p.positions.length
    ? p.positions.map((x) => `${x.symbol}: ${x.shares}股, 均價$${x.avgCost}, 現價$${x.lastPrice}`).join('\n')
    : '（目前空倉）';
  const quoteText = quotedList
    .map((q) => `${q.symbol}: US$${q.price}（日變動 ${q.changePct >= 0 ? '+' : ''}${q.changePct}%）`)
    .join('\n');

  const promptText =
    `今日日期：${hkDate}｜投資風格：${p.style}\n` +
    `起始資金：US$${p.initialCash.toFixed(2)}｜可用現金：US$${p.cash.toFixed(2)}\n` +
    `現有模擬持股：\n${posText}\n\n` +
    `可交易美股實時真價（Finnhub）：\n${quoteText}\n\n` +
    (newsHeadlines.length ? `最新新聞焦點：\n${newsHeadlines.join('\n')}\n\n` : '') +
    '請以投資長 Evelyn 身份決定今日模擬倉操作（最多 2 筆買賣，若冇好機會可回傳空陣列 orders: [] 表示觀望）：\n' +
    '- 風格「穩健」：偏重 SPY/QQQ/大型龍頭，單隻上限約 25% 總資產；\n' +
    '- 風格「平衡」：龍頭＋增長股分散配置，單隻上限約 35%；\n' +
    '- 風格「進取」：集中強勢股捕捉趨勢，單隻上限約 45%。\n' +
    '- BUY 請填 amountUsd（不可超過可用現金）；SELL 請填 sellPercent（1–100，只可賣現有持股）。\n' +
    '- 若目前接近空倉且有充裕現金，請建立 1–2 隻核心倉位起步。\n' +
    '- 用香港繁體中文精簡交代 summary 同每筆 reason（唔好作虛假價格）。';

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    system_instruction: '你係 OneCorp 投資長 Evelyn，管理老闆 Alex 嘅純模擬投資實驗倉（Paper Trading），只基於真實市價做理性倉位控制並回傳嚴格 JSON。',
    input: promptText,
    response_format: { type: 'text', mime_type: 'application/json', schema: decisionSchema },
    generation_config: { thinking_level: 'low' },
    store: false,
  });

  const decision = JSON.parse((interaction?.output_text || '{}').trim());
  const orders = Array.isArray(decision.orders) ? decision.orders.slice(0, 3) : [];
  const executedTrades = [];
  const maxSingleRatio = p.style === '穩健' ? 0.30 : p.style === '進取' ? 0.50 : 0.38;

  for (const ord of orders) {
    const sym = String(ord.symbol || '').trim().toUpperCase();
    const q = quotes[sym];
    if (!q || !(q.price > 0)) continue;
    const reason = String(ord.reason || '按市況調整倉位').trim().slice(0, 180);

    if (ord.action === 'SELL') {
      const idx = p.positions.findIndex((x) => x.symbol === sym);
      if (idx < 0) continue;
      const pos = p.positions[idx];
      const pct = Math.max(10, Math.min(100, Number(ord.sellPercent) || 100));
      const sellShares = pct >= 99 ? pos.shares : Math.round(pos.shares * (pct / 100) * 10000) / 10000;
      if (!(sellShares > 0)) continue;
      const proceeds = Math.round(sellShares * q.price * 100) / 100;
      const pnl = Math.round((q.price - pos.avgCost) * sellShares * 100) / 100;
      p.cash = Math.round((p.cash + proceeds) * 100) / 100;
      if (sellShares >= pos.shares - 0.0001) {
        p.positions.splice(idx, 1);
      } else {
        pos.shares = Math.round((pos.shares - sellShares) * 10000) / 10000;
        pos.lastPrice = q.price;
        pos.updatedAt = nowHk;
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
      };
      p.trades.unshift(tr);
      executedTrades.push(tr);
    } else if (ord.action === 'BUY') {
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
      if (existing) {
        const totShares = Math.round((existing.shares + buyShares) * 10000) / 10000;
        existing.avgCost = Math.round(((existing.shares * existing.avgCost + actualCost) / totShares) * 100) / 100;
        existing.shares = totShares;
        existing.lastPrice = q.price;
        existing.updatedAt = nowHk;
      } else {
        p.positions.push({
          symbol: sym,
          shares: buyShares,
          avgCost: q.price,
          lastPrice: q.price,
          updatedAt: nowHk,
        });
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
      };
      p.trades.unshift(tr);
      executedTrades.push(tr);
    }
  }

  p.trades = p.trades.slice(0, 120);
  const holdingsValue = Math.round(p.positions.reduce((s, x) => s + x.shares * x.lastPrice, 0) * 100) / 100;
  const totalEquity = Math.round((p.cash + holdingsValue) * 100) / 100;
  p.lastRunDate = hkDate;
  p.lastRunAt = nowHk;
  p.lastSummary = String(decision.summary || (executedTrades.length ? '已完成模擬倉買賣調整。' : '今日觀望，維持現有倉位。')).slice(0, 500);
  const histIdx = p.dailyHistory.findIndex((h) => h.date === hkDate);
  if (histIdx >= 0) p.dailyHistory[histIdx].equity = totalEquity;
  else p.dailyHistory.push({ date: hkDate, equity: totalEquity });
  p.dailyHistory = p.dailyHistory.slice(-90);

  return { portfolio: p, executedTrades, totalEquity, holdingsValue };
}

app.post('/api/evelyn/paper-trade', requireFirebaseAuth, async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const hkDate = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  const watchSymbols = Array.isArray(body.watchSymbols) ? body.watchSymbols : [];
  try {
    const result = await runEvelynPaperCycle({
      portfolio: body.portfolio,
      watchSymbols,
      hkDate,
    });
    const state = readRuntimeJson('reminders.json', { events: [], duties: [], commuteAlerts: [], sent: {} });
    writeRuntimeJson('reminders.json', { ...state, paperPortfolio: result.portfolio });
    if (body.pushNotify && result.executedTrades.length) {
      const retPct = result.portfolio.initialCash > 0
        ? (((result.totalEquity - result.portfolio.initialCash) / result.portfolio.initialCash) * 100).toFixed(2)
        : '0.00';
      const tradeStr = result.executedTrades
        .map((t) => `${t.side === 'BUY' ? '買入' : '賣出'} ${t.symbol}×${t.shares}@$${t.price.toFixed(2)}`)
        .join('；');
      dispatchWebPush({
        title: `Evelyn 模擬交易更新（總回報 ${Number(retPct) >= 0 ? '+' : ''}${retPct}%）`,
        body: `${tradeStr}｜淨值 US$${result.totalEquity.toFixed(2)}`,
        url: '/?view=tools&tool=watch',
      }).catch(() => {});
    }
    return res.json({ ok: true, ...result });
  } catch (err) {
    console.error('Evelyn paper-trade error:', err?.message || err);
    return res.status(502).json({ error: err?.message || '執行 Evelyn 模擬投資失敗，請稍後再試。' });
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
        const inter = await ai.interactions.create({
          model: 'gemini-4-hydrogen',
          system_instruction: '你係 OneCorp 投資長 Evelyn，用香港繁體中文寫 3–4 句超精簡重點，總結以下關注股票最新新聞對股價情緒影響，第一句以「結論先行：」開頭。',
          input: lines,
          generation_config: { thinking_level: 'low' },
          store: false,
        });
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
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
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
          '- report：第一行必為「結論先行：…」，其後分【事業與財運】【人緣與感情】【健康與心境】【Master Vance 溫馨提點】，精簡清晰。',
        response_format: { type: 'text', mime_type: 'application/json', schema: dailySchema },
        generation_config: { thinking_level: 'low' },
        store: false,
      });
      const parsed = JSON.parse((interaction?.output_text || '{}').trim());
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

    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      system_instruction:
        '你係 OneCorp 風水命理師 Master Vance，精通子平八字與傳統命理。用自然香港繁體中文為老闆 Alex 進行專業八字詳批，語氣沉穩具啟發性、務實正面（唔恐嚇、只作文化與自我規劃參考）。\n' +
        '格式：第一行必為「結論先行：一句話概括此命造核心格局與最大優勢。」\n' +
        '之後分段落：\n【命局與日主性格】\n【五行喜忌與開運方向】\n【事業與財運格局】\n【感情人緣與健康養生】\n【2026 丙午流年重點與行動建議】',
      input:
        `命主資料：Alex（${gender}），西曆出生 ${chart.birthDate}，生肖屬${chart.zodiac}\n` +
        `四柱八字：年柱【${chart.yearPillar}】、月柱【${chart.monthPillar}】、日柱【${chart.dayPillar}】、時柱【${chart.hourPillar}】\n` +
        `日主：${chart.dayMaster}｜五行分佈：${elStr}\n` +
        (question ? `老闆特別想了解：${question}` : '請幫老闆詳批一生八字格局與今年流年運勢。'),
      generation_config: { thinking_level: 'low' },
      store: false,
    });
    const report = (interaction?.output_text || '').trim();
    if (!report) return res.status(502).json({ error: 'Master Vance 暫時未能完成解盤，請稍後再試。' });
    return res.json({ ok: true, mode: 'chart', chart, report });
  } catch (err) {
    console.error('Vance BaZi error:', err?.message || err);
    return res.status(502).json({ error: 'Master Vance 排盤計算失敗，請稍後再試。' });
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
});
