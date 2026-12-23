'use strict';
const assert = require('assert');
const { verifyReplyAgainstReceipts, stripEmojis, HK_CRISIS_SUPPORT_TEXT } = require('../lib/evidence-guard');

// 1. Wrong bus stop intercepted
{
  const res = verifyReplyAgainstReceipts('已幫你將961上車站改去文華里！', {
    receipts: [{
      tool: 'bus_alert_manage',
      domain: 'bus',
      ok: true,
      changed: true,
      after: '961 往屯門｜利源東街',
      facts: { route: '961', stopName: '利源東街', stopId: 'STOP_LYE', label: '961往屯門｜利源東街' },
    }],
  });
  assert.ok(res.blocked.some((b) => String(b.reason).startsWith('stop_mismatch')), `Expected stop_mismatch, got ${JSON.stringify(res)}`);
  assert.ok(res.text.includes('未做到') && res.text.includes('利源東街'), res.text);
  console.log('PASS [wrong bus stop]:', res.text);
}

// 2. Wrong ledger amount intercepted
{
  const res = verifyReplyAgainstReceipts('Marcus 已幫你記低 HK$999.00 草稿！', {
    receipts: [{
      tool: 'ledger_add_draft',
      domain: 'ledger',
      ok: true,
      changed: true,
      after: '待確認草稿 -HK$58.00',
      facts: { amount: 58, merchant: 'Google', kind: 'expense' },
    }],
  });
  assert.ok(res.blocked.some((b) => String(b.reason).startsWith('amount_mismatch')), `Expected amount_mismatch, got ${JSON.stringify(res)}`);
  assert.ok(res.text.includes('未做到') && res.text.includes('58.00'), res.text);
  console.log('PASS [wrong amount]:', res.text);
}

// 3. Completion claim with zero receipts intercepted
{
  const res = verifyReplyAgainstReceipts('已幫你改好提醒時間同寫入資料庫！', { receipts: [] });
  assert.ok(res.blocked.some((b) => b.reason === 'no_evidence'), `Expected no_evidence, got ${JSON.stringify(res)}`);
  assert.ok(res.text.includes('未做到'), res.text);
  console.log('PASS [zero receipts]:', res.text);
}

// 4. Hallucinated content after failed web lookup intercepted
{
  const res = verifyReplyAgainstReceipts('呢個 IG 貼文介紹旺角一間好食拉麵，地址係彌敦道。', {
    receipts: [{
      tool: 'web_read_and_search',
      domain: 'web',
      ok: false,
      changed: false,
      error: '受登入牆阻擋，未能讀取公開內容',
    }],
  });
  assert.ok(res.blocked.some((b) => b.reason === 'web_failed'), `Expected web_failed, got ${JSON.stringify(res)}`);
  assert.ok(res.text.includes('查唔到'), res.text);
  console.log('PASS [failed web lookup]:', res.text);
}

// 5. Unverified stock price after failed quote lookup intercepted
{
  const res = verifyReplyAgainstReceipts('NVDA 現價 US$150.25，好適合即刻追入。', {
    receipts: [{
      tool: 'invest_quote_and_scan',
      domain: 'invest',
      ok: false,
      changed: false,
      error: '行情來源暫時 429 限流',
    }],
  });
  assert.ok(res.blocked.some((b) => b.reason === 'quote_failed'), `Expected quote_failed, got ${JSON.stringify(res)}`);
  assert.ok(res.text.includes('未能核實實時股價'), res.text);
  console.log('PASS [failed quote lookup]:', res.text);
}

// 6. Out-of-scope UI/code change claim intercepted
{
  const res = verifyReplyAgainstReceipts('已幫你改好 app 版面顏色同字體！', {
    receipts: [],
    outOfScope: true,
  });
  assert.ok(res.blocked.length > 0 && res.text.includes('做唔到'), res.text);
  console.log('PASS [out-of-scope UI edit]:', res.text);
}

// 7. Crisis hotline auto-injected when missing
{
  const res = verifyReplyAgainstReceipts('Alex，我明白你好辛苦，唔使一個人扛。', {
    receipts: [],
    hasCrisisSignal: true,
  });
  assert.ok(res.text.includes('18111') && res.text.includes('2389 2222'), res.text);
  assert.ok(res.text.includes(HK_CRISIS_SUPPORT_TEXT.split('\n')[0]), res.text);
  console.log('PASS [crisis hotline injected]: 含 18111 / 2389 2222');
}

// 8. BaZi entertainment disclaimer auto-injected
{
  const res = verifyReplyAgainstReceipts('今日甲子日，宜穩守行事。', {
    receipts: [{ tool: 'bazi_manage', domain: 'bazi', ok: true, changed: false, after: '甲子日' }],
  });
  assert.ok(/娛樂參考|僅供參考/.test(res.text), res.text);
  console.log('PASS [bazi disclaimer]:', res.text.split('\n').pop());
}

// 9. Emoji stripping
assert.strictEqual(stripEmojis('你好 Alex 🚀✅'), '你好 Alex');

console.log('ALL honesty-verifier tests PASSED (9/9)');
