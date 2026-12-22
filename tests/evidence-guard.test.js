'use strict';
const assert = require('assert');
const { guardCompletionClaims } = require('../lib/evidence-guard');
// Nathan假改站：冇證據 -> 攔截
let r = guardCompletionClaims('結論先行：系統已徹底修正 961 往屯門嘅上車站設定為利源東街。', { executed: [], actions: [] });
assert(r.blocked.length === 1 && /未做到/.test(r.text) && !/已徹底修正/.test(r.text), 'fake change blocked');
// Claire假轉交
r = guardCompletionClaims('已經轉交咗畀 Marcus 跟進緊。', {});
assert(r.blocked.length === 1, 'fake handoff blocked');
// 假查到
r = guardCompletionClaims('我已經查到邊度有得買。', {});
assert(r.blocked.length === 1, 'fake lookup blocked');
// 真做：有執行證據 -> 通過+附實際結果
r = guardCompletionClaims('結論先行：已更新上車站。', { executed: ['961往屯門上車站由文華里改為利源東街，ETA卡同步顯示利源東街'], actions: ['commute_alert_update'] });
assert(r.verified.length === 1 && /實際結果/.test(r.text) && /利源東街/.test(r.text), 'real change passes with result');
// 真查：有liveReport
r = guardCompletionClaims('已查到 Fansgoal MP 旺角新之城2樓202店。', { liveReport: '真上網查核結果...' });
assert(r.verified.length === 1, 'real lookup passes');
// 普通答覆無聲稱 -> 原樣
r = guardCompletionClaims('結論先行：聽日多雲18度。', {});
assert(r.blocked.length === 0 && /18度/.test(r.text), 'plain answer untouched');
console.log('evidence-guard PASS');

const { guardCompletionClaims: gcc, shortenReply } = require('../lib/evidence-guard');
// Claim 文華里 but record still 利源東街 -> blocked even though executed exists
r = gcc('結論先行：961往屯門嘅上車地點已按你指示更新為文華里。',
  { executed:['已真正更新提醒'], actions:['commute_alert_update'], facts:{ stopName:'利源東街' } });
assert.ok(r.text.includes('未做到') && r.text.includes('仍係利源東街'), r.text);
assert.strictEqual(r.blocked.length, 1);
// Matching record -> passes
r = gcc('上車站已更新為文華里。', { executed:['x'], facts:{ stopName:'文華里' } });
assert.strictEqual(r.blocked.length, 0);
// Short reply strips template/filler
const short = shortenReply('結論先行：下一班3分鐘後到。\n即時班次工具：已隨時候命。\nNathan 已準備好一次性即查 961 實時班次（唔會自動記錄）。');
assert.strictEqual(short, '下一班3分鐘後到。');
console.log('evidence correspondence + short reply PASS');
