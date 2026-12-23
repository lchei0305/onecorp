'use strict';
const assert = require('assert');
const { stopFromLabel, requestedStopKeyword, applyResolvedStop, isStopConsistent } = require('../lib/bus-alert-sync');

// Lam's exact inconsistent record: title 利源東街, ETA meta 文華里
const lam = {
  id: 'x1', route: '961', company: 'KMB', direction: 'outbound', destName: '屯門(山景邨)',
  label: '961往屯門｜利源東街', stopName: '文華里', stopId: 'OLD', stopSeq: 9,
  offWorkTime: '17:30', walkMinutes: 7, enabled: true,
};
assert.strictEqual(stopFromLabel(lam.label), '利源東街');
assert.strictEqual(isStopConsistent(lam), false);
assert.strictEqual(requestedStopKeyword({}, '', lam), '利源東街', 'inconsistent record repairs to label stop');
assert.strictEqual(requestedStopKeyword({ label: '961往屯門｜利源東街' }, '', { stopName: '文華里' }), '利源東街');
assert.strictEqual(requestedStopKeyword({ stopKeyword: '利源東街' }, '', lam), '利源東街');
assert.strictEqual(requestedStopKeyword({}, '上車站改做利源東街', { stopName: '文華里', label: '961往屯門' }), '利源東街');
assert.strictEqual(requestedStopKeyword({}, '改時間做18:00', { stopName: '文華里', label: '961往屯門｜文華里' }), '');

// Officially resolved stop moves every field together
const fixed = applyResolvedStop(lam, {
  company: 'KMB', route: '961', direction: 'outbound', serviceType: '1',
  origName: '灣仔(會展)', destName: '屯門(山景邨)',
  stopId: 'NEWID', stopSeq: 7, stopName: '利源東街', walkMinutes: 5,
});
assert.strictEqual(fixed.stopName, '利源東街');
assert.strictEqual(fixed.stopId, 'NEWID');
assert.strictEqual(fixed.label, '961往屯門｜利源東街');
assert.strictEqual(isStopConsistent(fixed), true);
// ETA card renders title=label, meta=上車站：stopName — both must say 利源東街
assert.ok(fixed.label.includes('利源東街') && fixed.stopName === '利源東街');
assert.ok(!JSON.stringify(fixed).includes('文華里'), 'no stale 文華里 anywhere');

// Server wiring guards: schema has stop field, handler resolves + repairs
const fs = require('fs');
const server = fs.readFileSync(__dirname + '/../server.js', 'utf8');
const backend = server + '\n' + fs.readFileSync(__dirname + '/../lib/tool-registry.js', 'utf8');
assert.ok((backend.match(/stopKeyword:\s*\{\s*type:\s*'string'[,}\s]/g) || []).length >= 2, 'busAlertUpdate schema stopKeyword');
assert.ok(backend.includes('applyResolvedStop(updated, res.resolved)'));
assert.ok(backend.includes('未能喺官方站表核實'), 'unverified stop must not be claimed');
assert.ok(server.includes('commuteAlerts,\n    watchSymbolsCount') || server.includes('commuteAlertsCount: commuteAlerts.length,\n    commuteAlerts,'));
const features = fs.readFileSync(__dirname + '/../features.js', 'utf8');
assert.ok(features.includes('__onecorpSetCommuteAlerts(resp.commuteAlerts)'), 'frontend applies repaired alerts');

console.log('bus-alert-sync.test.js PASS');
