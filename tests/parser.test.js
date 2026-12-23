// node tests/parser.test.js — 抽 app.js 入面 parsePayment 連同其 helper 嚟測
const fs = require("fs");
const src = fs.readFileSync(__dirname + "/../app.js", "utf8");
const fn = src.slice(src.indexOf("function normalizePayText"), src.indexOf("function addDraft"));
eval(fn);

const cases = [
  ["[AlipayHK]於 10月19日 11:27 成功通過 Google 授權自動付款支付 HKD58.00", 58],
  ["你已付款給 TAOBAO 交易 你已透過 PayMe 付款給 TAOBAO via PayMe. - 港幣 8.14", 8.14],
  ["八達通 增值：+HK$135.30 你的新餘額為 HK$128.00。", 0], // internal top-up ignored
  ["八達通 巴士 此交易沒有收費。現時餘額為 HK$128.00。", 0],
];

let ok = 0;
for (const [t, want] of cases) {
  const p = parsePayment(t);
  const pass = Boolean(p && p.amount === want);
  console.log(pass ? "PASS" : "FAIL", p);
  if (pass) ok++;
}
console.log(ok + "/" + cases.length);
if (ok !== cases.length) process.exit(1);

// Server-side Gmail payment filtering & "付款了甚麼" detail extraction tests
const srv = fs.readFileSync(__dirname + "/../server.js", "utf8");
function sliceFn(marker) {
  const s = srv.indexOf(marker);
  if (s < 0) throw new Error("Missing " + marker);
  const open = srv.indexOf("{", srv.indexOf(")", s));
  let depth = 0;
  for (let i = open; i < srv.length; i++) {
    if (srv[i] === "{") depth++;
    else if (srv[i] === "}") {
      depth--;
      if (depth === 0) return srv.slice(s, i + 1);
    }
  }
  throw new Error("Unclosed " + marker);
}
const assert = require("assert");
const srvCode = [
  sliceFn("function normalizePaymentText("),
  sliceFn("function cleanHkMerchant("),
  sliceFn("function extractHkAmount("),
  sliceFn("function parseHkPaymentText("),
  sliceFn("function isNonTransactionEmail("),
  sliceFn("function extractGmailPaymentDetails("),
].join("\n");
eval(srvCode);

// 1. Benefits-upgrade promo email must be filtered out (never -HK$1000000.00)
const promoSubj = "2027年1月1日起新增 3 項權益以及升級 2 項權益";
const promoBody = "尊享保障額高達 HK$1,000,000 旅遊保險權益";
assert.strictEqual(isNonTransactionEmail(promoSubj, promoBody), true, "Benefits upgrade must be flagged non-transaction");
assert.strictEqual(parseHkPaymentText(promoSubj + "\n" + promoBody, "Gmail 付款"), null, "Benefits upgrade must not parse as expense");
console.log("PASS [promo filtered]: benefits upgrade HK$1,000,000 excluded");

// 2. Bank transfer with HKD account prefix must NOT set merchant to "HKD 1"
const bankTxn = "HSBC 轉賬通知\n你已轉賬 HKD 1,000.00 至 HKD 123-456\n備註：交租";
const parsedBank = parseHkPaymentText(bankTxn, "Gmail 付款");
assert.ok(parsedBank && parsedBank.amount === 1000, "Bank transfer amount must be 1000");
assert.ok(!/^HKD\s*1$/i.test(parsedBank.merchant), `Merchant must not be HKD 1, got ${parsedBank.merchant}`);
const bankDetails = extractGmailPaymentDetails({ from: '"HSBC" <alert@hsbc.com.hk>', subject: "HSBC 轉賬通知", bodyText: bankTxn, snippet: "" });
assert.ok(bankDetails.note.includes("交租"), `Expected note to include 交租, got ${bankDetails.note}`);
console.log("PASS [bank merchant & note]:", parsedBank.merchant, "| note:", bankDetails.note);

// 3. PayMe / FPS email with remark extracts "付款了甚麼" + raw details
const paymeBody = "你已向 LAM, C*** H** 過數 HK$88.00\n訊息：晚飯夾錢";
const parsedPay = parseHkPaymentText(paymeBody, "PayMe (Gmail)");
assert.ok(parsedPay && parsedPay.amount === 88);
const payDetails = extractGmailPaymentDetails({ from: '"PayMe" <payme@hsbc.com.hk>', subject: "你已向 LAM, C*** H** 過數", bodyText: paymeBody, snippet: "" });
assert.ok(payDetails.note.includes("晚飯夾錢"), `Expected 晚飯夾錢 in note, got ${payDetails.note}`);
assert.ok(payDetails.raw.includes("發件人：PayMe") && payDetails.raw.includes("晚飯夾錢"), payDetails.raw);
console.log("PASS [PayMe remark & raw]:", payDetails.note);

console.log("ALL parser tests PASSED (7/7)");
process.exit(0);
