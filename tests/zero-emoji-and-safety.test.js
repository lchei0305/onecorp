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

// 4. Preserve owner lock, Gmail in-memory token, iPhone shortcut intake & Gmail sync route
const fbClient = fs.readFileSync(path.join(ROOT, 'firebase-client.js'), 'utf8');
assert.ok(fbClient.includes('ALLOWED_OWNER_EMAILS'), 'ALLOWED_OWNER_EMAILS preserved');
assert.ok(fbClient.includes('let cachedGmailAccessToken = null;'), 'cachedGmailAccessToken in-memory preserved');
assert.ok(!/localStorage\.setItem\([^)]*gmail/i.test(fbClient), 'Gmail token must never enter localStorage');
assert.ok(fbClient.includes('__onecorpFlushFirestoreSync'), 'immediate Firestore flush helper exposed');

const server = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
assert.ok(server.includes("'/api/shortcut/intake'"), '/api/shortcut/intake preserved');
assert.ok(server.includes("'/api/gmail/sync-payments'"), '/api/gmail/sync-payments preserved');
assert.ok(server.includes("'/api/cron/run'"), '/api/cron/run preserved');
assert.ok(server.includes("'/api/push/logs'"), '/api/push/logs exposed');

// 5. No hardcoded API keys / secrets in frontend files
const SECRET_LEAK_RE = /AIzaSy[0-9A-Za-z_\-]{25,}|sk-[0-9A-Za-z_\-]{20,}|ghp_[0-9A-Za-z]{20,}/;
for (const rel of ['app.js', 'features.js', 'office3d.js', 'sw.js', 'index.html']) {
  const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  assert.ok(!SECRET_LEAK_RE.test(txt), `Potential secret leak in ${rel}`);
}
console.log('PASS [auth/gmail/shortcut/secrets guards]');

console.log('ALL zero-emoji-and-safety tests PASSED (5/5)');
