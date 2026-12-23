'use strict';

/**
 * Free Firebase Spark Firestore Persistence + Local Mirror + Tick/Signal Idempotency
 * - Reads optional FIREBASE_SERVICE_ACCOUNT_JSON (raw JSON or base64) from server env ONLY.
 * - Never prints, logs, or returns credentials.
 * - Connects to the existing named Firestore database from firebase-applet-config.json
 *   (no Blaze plan, no credit card, stays far under Spark 50k reads / 20k writes daily quota).
 * - Document path: serverState/evelynPaper
 */

const fs = require('fs');
const path = require('path');
const { initializeApp, getApps, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const ROOT = path.resolve(__dirname, '..');
const SA_APP_NAME = 'onecorp-evelyn-firestore';
const STATE_COLLECTION = 'serverState';
const STATE_DOC_ID = 'evelynPaper';

let cachedDb = null;
let initAttempted = false;
let hydratedFromCloud = false;
const ramTickMeta = {
  processedTicks: {},
  processedSignals: {},
  lastDeepScanMsBySession: {},
};
let lastPersistedJson = '';

function loadFirebaseCfg() {
  try {
    const raw = fs.readFileSync(path.join(ROOT, 'firebase-applet-config.json'), 'utf8');
    const parsed = JSON.parse(raw);
    return {
      projectId: String(parsed?.projectId || 'onecorp-de24a').trim(),
      firestoreDatabaseId: String(parsed?.firestoreDatabaseId || '(default)').trim(),
    };
  } catch {
    return { projectId: 'onecorp-de24a', firestoreDatabaseId: '(default)' };
  }
}

function parseServiceAccountEnv() {
  const raw = String(process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (!raw) return null;
  try {
    const text = raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
    const obj = JSON.parse(text);
    if (!obj || typeof obj !== 'object' || !obj.client_email || !obj.private_key) return null;
    return obj;
  } catch {
    return null;
  }
}

function getEvelynFirestore() {
  if (initAttempted) return cachedDb;
  initAttempted = true;
  const sa = parseServiceAccountEnv();
  if (!sa) return null;
  try {
    const cfg = loadFirebaseCfg();
    const existing = getApps().find((a) => a.name === SA_APP_NAME);
    const app = existing || initializeApp({
      credential: cert(sa),
      projectId: sa.project_id || cfg.projectId,
    }, SA_APP_NAME);
    cachedDb = getFirestore(app, cfg.firestoreDatabaseId);
    return cachedDb;
  } catch (err) {
    console.warn('Firestore Spark persistence init failed:', err?.message || 'unknown_error');
    cachedDb = null;
    return null;
  }
}

function isFirestorePersistenceReady() {
  return Boolean(getEvelynFirestore());
}

function pruneTickMeta(nowMs = Date.now()) {
  const cutoff = nowMs - 48 * 3600 * 1000;
  for (const bucket of ['processedTicks', 'processedSignals']) {
    const map = ramTickMeta[bucket] || {};
    for (const [k, ts] of Object.entries(map)) {
      if (!(Number(ts) >= cutoff)) delete map[k];
    }
  }
}

function mergeTickMeta(incoming) {
  if (!incoming || typeof incoming !== 'object') return;
  for (const bucket of ['processedTicks', 'processedSignals', 'lastDeepScanMsBySession']) {
    const src = incoming[bucket];
    if (src && typeof src === 'object') {
      ramTickMeta[bucket] = { ...(ramTickMeta[bucket] || {}), ...src };
    }
  }
  pruneTickMeta();
}

async function hydrateEvelynState(readRuntimeJson, writeRuntimeJson) {
  const local = readRuntimeJson('reminders.json', { events: [], duties: [], commuteAlerts: [], sent: {} });
  if (local.evelynTickMeta) mergeTickMeta(local.evelynTickMeta);

  const db = getEvelynFirestore();
  if (!db) {
    return { hydrated: false, source: 'local_only', paperPortfolio: local.paperPortfolio || null };
  }
  try {
    const snap = await db.collection(STATE_COLLECTION).doc(STATE_DOC_ID).get();
    if (!snap.exists) {
      hydratedFromCloud = true;
      return { hydrated: true, source: 'firestore_empty', paperPortfolio: local.paperPortfolio || null };
    }
    const cloud = snap.data() || {};
    if (cloud.tickMeta) mergeTickMeta(cloud.tickMeta);
    const cloudPaper = cloud.paperPortfolio && typeof cloud.paperPortfolio === 'object' ? cloud.paperPortfolio : null;
    const localPaper = local.paperPortfolio && typeof local.paperPortfolio === 'object' ? local.paperPortfolio : null;
    const cloudMs = Number(cloudPaper?.lastRunMs || 0);
    const localMs = Number(localPaper?.lastRunMs || 0);
    const chosen = cloudPaper && cloudMs >= localMs ? cloudPaper : (localPaper || cloudPaper);
    if (chosen && typeof writeRuntimeJson === 'function') {
      writeRuntimeJson('reminders.json', { ...local, paperPortfolio: chosen, evelynTickMeta: ramTickMeta });
    }
    hydratedFromCloud = true;
    return { hydrated: true, source: cloudMs >= localMs ? 'firestore' : 'local_newer', paperPortfolio: chosen };
  } catch (err) {
    console.warn('Firestore hydrate warning:', err?.message || 'read_failed');
    return { hydrated: false, source: 'local_fallback', paperPortfolio: local.paperPortfolio || null };
  }
}

async function persistEvelynState(paperPortfolio, readRuntimeJson, writeRuntimeJson, { forceCloud = false } = {}) {
  pruneTickMeta();
  const local = readRuntimeJson('reminders.json', { events: [], duties: [], commuteAlerts: [], sent: {} });
  const nextLocal = {
    ...local,
    ...(paperPortfolio !== undefined ? { paperPortfolio } : {}),
    evelynTickMeta: ramTickMeta,
  };
  writeRuntimeJson('reminders.json', nextLocal);

  const db = getEvelynFirestore();
  if (!db) return { persistedCloud: false, reason: 'no_service_account' };

  const payload = {
    paperPortfolio: paperPortfolio !== undefined ? paperPortfolio : (local.paperPortfolio || null),
    tickMeta: ramTickMeta,
    updatedAt: new Date().toISOString(),
  };
  const serialized = JSON.stringify({ p: payload.paperPortfolio, t: payload.tickMeta });
  if (!forceCloud && serialized === lastPersistedJson) {
    return { persistedCloud: true, skippedUnchanged: true };
  }
  try {
    await db.collection(STATE_COLLECTION).doc(STATE_DOC_ID).set(payload, { merge: true });
    lastPersistedJson = serialized;
    return { persistedCloud: true, skippedUnchanged: false };
  } catch (err) {
    console.warn('Firestore persist warning:', err?.message || 'write_failed');
    return { persistedCloud: false, error: err?.message || 'write_failed' };
  }
}

function claimTickIdempotency(tickKey, ttlMs = 4 * 60 * 1000, nowMs = Date.now()) {
  if (!tickKey) return true;
  pruneTickMeta(nowMs);
  const prev = Number(ramTickMeta.processedTicks[tickKey] || 0);
  if (prev && nowMs - prev < ttlMs) return false;
  ramTickMeta.processedTicks[tickKey] = nowMs;
  return true;
}

function hasSignalBeenProcessed(signalKey, ttlMs = 12 * 3600 * 1000, nowMs = Date.now()) {
  if (!signalKey) return false;
  const prev = Number(ramTickMeta.processedSignals[signalKey] || 0);
  return Boolean(prev && nowMs - prev < ttlMs);
}

function markSignalProcessed(signalKey, nowMs = Date.now()) {
  if (!signalKey) return;
  pruneTickMeta(nowMs);
  ramTickMeta.processedSignals[signalKey] = nowMs;
}

function getLastDeepScanMs(sessionKey) {
  return Number(ramTickMeta.lastDeepScanMsBySession[sessionKey] || 0);
}

function markDeepScanNow(sessionKey, nowMs = Date.now()) {
  if (!sessionKey) return;
  ramTickMeta.lastDeepScanMsBySession[sessionKey] = nowMs;
}

function getPersistenceStatus() {
  return {
    firestoreConfigured: Boolean(parseServiceAccountEnv()),
    firestoreConnected: isFirestorePersistenceReady(),
    hydratedFromCloud,
  };
}

function resetStoreStateForTests() {
  ramTickMeta.processedTicks = {};
  ramTickMeta.processedSignals = {};
  ramTickMeta.lastDeepScanMsBySession = {};
  lastPersistedJson = '';
  hydratedFromCloud = false;
}

module.exports = {
  isFirestorePersistenceReady,
  getPersistenceStatus,
  hydrateEvelynState,
  persistEvelynState,
  claimTickIdempotency,
  hasSignalBeenProcessed,
  markSignalProcessed,
  getLastDeepScanMs,
  markDeepScanNow,
  resetStoreStateForTests,
};
