'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const {
  hydrateRuntimeSchedule,
  persistRuntimeSchedule,
  hydrateAutonomousQueue,
  persistAutonomousQueue,
  resetStoreStateForTests,
} = require('../lib/evelyn-store');

const EMOJI_RE = /\p{Extended_Pictographic}/gu;

async function runTests() {
  let passed = 0;
  const check = async (name, fn) => {
    resetStoreStateForTests();
    const detail = await fn();
    passed++;
    console.log(`PASS [${name}]${detail ? ': ' + detail : ''}`);
  };

  await check('evelyn-store exports runtimeSchedule and autonomousQueue helpers and handles local-only mode', async () => {
    const files = {
      'reminders.json': { events: [], duties: [{ id: 'vance', on: true, schedule: '每日 08:15' }], commuteAlerts: [], sent: {} },
      'push.json': { subscriptions: [{ endpoint: 'https://push.example/1' }] },
      'pending.json': { drafts: [], health: {}, autonomousTasks: [{ id: 'auto-1', colleague: 'vance' }] },
      'agent_activity.json': { items: [{ id: 'act-1' }], lastHeartbeatAt: null },
    };
    const read = (k, fb) => files[k] ?? fb;
    const write = (k, v) => { files[k] = v; };

    const hs = await hydrateRuntimeSchedule(read, write);
    assert.strictEqual(hs.dutiesCount, 1);
    assert.strictEqual(hs.subsCount, 1);
    const hq = await hydrateAutonomousQueue(read, write);
    assert.strictEqual(hq.tasksCount, 1);
    const ps = await persistRuntimeSchedule(read);
    const pq = await persistAutonomousQueue(read);
    assert.strictEqual(typeof ps.persistedCloud, 'boolean');
    assert.strictEqual(typeof pq.persistedCloud, 'boolean');
    return `local-only graceful: duties=${hs.dutiesCount}, subs=${hs.subsCount}, tasks=${hq.tasksCount}`;
  });

  await check('buildDeterministicDailyFortune varies by day, has zero emoji & zero old prefix', () => {
    const serverSrc = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
    const startIdx = serverSrc.indexOf('const HEAVENLY_STEMS =');
    const endIdx = serverSrc.indexOf('async function computeVanceDailyFortune(');
    assert(startIdx > 0 && endIdx > startIdx, 'Found BaZi section in server.js');
    const ctx = vm.createContext({ Math, Number, String, Array, Boolean, Object, Date, RegExp, parseInt, isNaN });
    vm.runInContext(serverSrc.slice(startIdx, endIdx), ctx);

    const chart = ctx.computeBaZiChart('2004-03-05', 2);
    const day23 = ctx.computeBaZiChart('2026-12-23', 12);
    const day24 = ctx.computeBaZiChart('2026-12-24', 12);
    const f23 = ctx.buildDeterministicDailyFortune(chart, day23, '2026-12-23', '男', '');
    const f24 = ctx.buildDeterministicDailyFortune(chart, day24, '2026-12-24', '男', '事業');

    assert(f23.score >= 64 && f23.score <= 92);
    assert(f24.score >= 64 && f24.score <= 92);
    assert.notStrictEqual(f23.report, f24.report, 'Different dates must yield distinct daily reports');
    assert(!f23.report.includes('結論先行') && !f24.report.includes('結論先行'));
    assert(f24.report.includes('娛樂參考'));
    assert(!EMOJI_RE.test(f23.report) && !EMOJI_RE.test(f24.report));
    assert(f24.report.includes('事業'));
    return `12-23(${f23.score}/${f23.luckColor}/${f23.luckDir}) vs 12-24(${f24.score}/${f24.luckColor}/${f24.luckDir})`;
  });

  await check('app.js Master Vance date picker auto-rolls to todayKey() instead of stale lastDailyDate', () => {
    const appSrc = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
    assert(!appSrc.includes('const tDate=bp.lastDailyDate||todayKey();'), 'Must not pin target date to stale lastDailyDate');
    assert(appSrc.includes('if(vanceTargetDateState.day!==curToday)vanceTargetDateState={day:curToday,date:curToday};'));
    assert(appSrc.includes('運程紀錄（今日 ${curToday} 待更新）'));
    assert(appSrc.includes('window.__onecorpGetBaziProfile=()=>baziProfile;'));
    assert(appSrc.includes('window.__onecorpMergeDailyBazi=payload=>mergeDailyBaziPayload(payload);'));
    assert(appSrc.includes('window.__onecorpAutoRefreshVanceToday=()=>autoRefreshVanceToday();'));
    assert(!appSrc.includes('`結論先行：${data.targetDate}'));
    assert(appSrc.includes('今日已自動執行'));
    return 'auto-today date roll, stale label, hooks & no old template verified';
  });

  console.log(`\nALL ${passed} CLOUD PERSISTENCE & VANCE TESTS PASSED`);
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
