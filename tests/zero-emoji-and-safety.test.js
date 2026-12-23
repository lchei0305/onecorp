'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const EMOJI_RE = /\p{Extended_Pictographic}/gu;

// 1. Zero-emoji scan across all core code, styles, sw, and lib modules
const targets = [
  'server.js',
  'app.js',
  'features.js',
  'firebase-client.js',
  'index.html',
  'styles.css',
  'sw.js',
  'office3d.js',
  'gmail-oauth-callback.html',
  ...fs.readdirSync(path.join(ROOT, 'lib')).filter((f) => f.endsWith('.js')).map((f) => path.join('lib', f)),
];

const hits = [];
for (const rel of targets) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) continue;
  const content = fs.readFileSync(full, 'utf8');
  const lines = content.split('\n');
  lines.forEach((line, idx) => {
    const m = line.match(EMOJI_RE);
    if (m) hits.push(`${rel}:${idx + 1} -> ${m.join(' ')}`);
  });
}
assert.strictEqual(hits.length, 0, `Found pictographic/emoji chars:\n${hits.join('\n')}`);
console.log(`PASS [zero emoji]: scanned ${targets.length} files, 0 matches`);

// 2. Preserve firebase-applet-config.json firestoreDatabaseId
const fbCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'firebase-applet-config.json'), 'utf8'));
assert.strictEqual(fbCfg.firestoreDatabaseId, 'ai-studio-onecorp-6d908292-f6dd-4daa-aa1f-9cf57ded1923');
console.log('PASS [firestoreDatabaseId intact]:', fbCfg.firestoreDatabaseId);

// 3. Layout & security files untouched vs origin/main
const changedFiles = execSync('git diff --name-only origin/main', { cwd: ROOT, encoding: 'utf8' })
  .split('\n')
  .map((s) => s.trim())
  .filter(Boolean);
for (const locked of ['index.html', 'office3d.js', 'firestore.rules', 'firebase-applet-config.json']) {
  assert.ok(!changedFiles.includes(locked), `Locked file must not be modified: ${locked}`);
}
console.log('PASS [locked files untouched]: index.html, office3d.js, firestore.rules, firebase-applet-config.json');

// 4. Preserve owner lock, decoupled Gmail in-memory OAuth, iPhone shortcut intake & Gmail sync route
const fbClient = fs.readFileSync(path.join(ROOT, 'firebase-client.js'), 'utf8');
assert.ok(fbClient.includes('ALLOWED_OWNER_EMAILS'), 'ALLOWED_OWNER_EMAILS preserved');
assert.ok(fbClient.includes('let cachedGmailAccessToken = null;'), 'cachedGmailAccessToken in-memory preserved');
assert.ok(fbClient.includes('select_account consent'), 'Gmail OAuth must force account picker so second Gmail works');
assert.ok(fbClient.includes('/api/gmail/oauth/start'), 'Gmail OAuth must use decoupled backend handoff');
assert.ok(!/signInWithPopup|reauthenticateWithPopup/.test(fbClient), 'Gmail OAuth must not call Firebase popup sign-in');
assert.ok(!/localStorage\.setItem\([^)]*gmail/i.test(fbClient), 'Gmail token must never enter localStorage');
assert.ok(fbClient.includes('__onecorpFlushFirestoreSync'), 'immediate Firestore flush helper exposed');

const server = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
assert.ok(server.includes("'/api/shortcut/intake'"), '/api/shortcut/intake preserved');
assert.ok(server.includes("'/api/gmail/sync-payments'"), '/api/gmail/sync-payments preserved');
assert.ok(server.includes("'/api/gmail/oauth/start'"), '/api/gmail/oauth/start exposed');
assert.ok(server.includes("'/api/gmail/oauth/complete'"), '/api/gmail/oauth/complete exposed');
assert.ok(server.includes("'/api/gmail/oauth/poll'"), '/api/gmail/oauth/poll exposed');
assert.ok(server.includes("'/api/cron/run'"), '/api/cron/run preserved');
assert.ok(server.includes("'/api/push/logs'"), '/api/push/logs exposed');

// 4b. Unit check decoupled Gmail OAuth RAM handoff lifecycle (one-time poll wipes token & checks uid/state)
const vm = require('vm');
const routes = new Map();
const mockApp = {
  post: (p, ...fns) => routes.set(`POST ${p}`, fns[fns.length - 1]),
  get: (p, ...fns) => routes.set(`GET ${p}`, fns[fns.length - 1]),
};
const oauthBlockMatch = server.match(/\/\* ---- Standalone Decoupled Gmail Read-Only OAuth Handoff[\s\S]*?(?=app\.post\('\/api\/gmail\/sync-payments')/);
assert.ok(oauthBlockMatch, 'Gmail OAuth block present in server.js');
const sandbox = {
  app: mockApp,
  requireFirebaseAuth: (_req, _res, next) => next(),
  fetch: async () => ({ ok: true, json: async () => ({ emailAddress: 'bookkeeping@gmail.com' }), text: async () => '' }),
  AbortSignal,
  Map, Array, Date, Math, Number, String,
};
vm.runInNewContext(oauthBlockMatch[0], sandbox);
const mkRes = () => {
  const out = { statusCode: 200, body: null };
  out.status = (c) => { out.statusCode = c; return out; };
  out.json = (b) => { out.body = b; return out; };
  return out;
};
const testState = 'a'.repeat(48);
(async () => {
  // Unknown state rejected
  const rBad = mkRes();
  await routes.get('POST /api/gmail/oauth/complete')({ body: { state: 'b'.repeat(48), accessToken: 'tok123' } }, rBad);
  assert.strictEqual(rBad.statusCode, 400);
  // Start -> complete -> wrong uid denied -> right uid gets token once -> second poll 404
  const rStart = mkRes();
  routes.get('POST /api/gmail/oauth/start')({ body: { state: testState }, firebaseUser: { uid: 'uid-owner' } }, rStart);
  assert.strictEqual(rStart.body.ok, true);
  const rDone = mkRes();
  await routes.get('POST /api/gmail/oauth/complete')({ body: { state: testState, accessToken: 'tok-xyz', expiresIn: 3600 } }, rDone);
  assert.strictEqual(rDone.body.ok, true);
  assert.strictEqual(rDone.body.email, 'bookkeeping@gmail.com');
  const rWrongUid = mkRes();
  routes.get('GET /api/gmail/oauth/poll')({ query: { state: testState }, firebaseUser: { uid: 'uid-other' } }, rWrongUid);
  assert.strictEqual(rWrongUid.statusCode, 403);
  const rPoll1 = mkRes();
  routes.get('GET /api/gmail/oauth/poll')({ query: { state: testState }, firebaseUser: { uid: 'uid-owner' } }, rPoll1);
  assert.strictEqual(rPoll1.body.status, 'done');
  assert.strictEqual(rPoll1.body.accessToken, 'tok-xyz');
  const rPoll2 = mkRes();
  routes.get('GET /api/gmail/oauth/poll')({ query: { state: testState }, firebaseUser: { uid: 'uid-owner' } }, rPoll2);
  assert.strictEqual(rPoll2.statusCode, 404, 'Token must be wiped from RAM after one-time poll');
  console.log('PASS [Gmail OAuth RAM handoff]: start -> complete -> uid check -> one-time poll wipe');
})().then(() => {
  // 5. No hardcoded API keys / secrets in frontend files
  const SECRET_LEAK_RE = /AIzaSy[0-9A-Za-z_\-]{25,}|sk-[0-9A-Za-z_\-]{20,}|ghp_[0-9A-Za-z]{20,}/;
  for (const rel of ['app.js', 'features.js', 'office3d.js', 'sw.js', 'index.html', 'gmail-oauth-callback.html']) {
    const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(!SECRET_LEAK_RE.test(txt), `Potential secret leak in ${rel}`);
  }
  console.log('PASS [auth/gmail/shortcut/secrets guards]');
  console.log('ALL zero-emoji-and-safety tests PASSED (6/6)');
}).catch((e) => { console.error(e); process.exit(1); });
