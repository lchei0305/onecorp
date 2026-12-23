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
  sliceFn("function extractBilingualField("),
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

// 4. English word boundary: "Notification: Transfer HKD 1,000.00 to HKD 1,000.00" must NOT parse "ion" or "HKD 1"
const notifTxn = "HSBC Notification: Transfer HKD 1,000.00 to HKD 1,000.00";
const parsedNotif = parseHkPaymentText(notifTxn, "Gmail 付款");
assert.ok(parsedNotif && parsedNotif.amount === 1000, "Expected 1000 from Notification transfer");
assert.ok(!/^ion$/i.test(parsedNotif.merchant) && !/^HKD\s*1$/i.test(parsedNotif.merchant), `Bad merchant: ${parsedNotif.merchant}`);
console.log("PASS [English word boundary]:", parsedNotif.merchant);

// 5. Masked account numbers rejected while masked recipient names preserved
assert.strictEqual(cleanHkMerchant("HKD ***-***-833", "HSBC 轉賬"), "HSBC 轉賬");
assert.strictEqual(cleanHkMerchant("LAM, C*** H**", "轉數快付款"), "LAM, C*** H**");
console.log("PASS [masked account vs name]: HKD ***-***-833 rejected, LAM, C*** H** preserved");

// 6. Multi-line HTML table remark label extracts next-line value
const htmlTableBody = "轉數快通知\n給受款人的訊息\n晚飯夾錢\n金額：HKD 88.00";
const multiDetails = extractGmailPaymentDetails({ from: '"HSBC" <alert@hsbc.com.hk>', subject: "轉數快通知", bodyText: htmlTableBody, snippet: "" });
assert.strictEqual(multiDetails.note, "晚飯夾錢", `Expected 晚飯夾錢, got ${multiDetails.note}`);
assert.strictEqual(multiDetails.emailSummary, "晚飯夾錢");
console.log("PASS [multi-line remark]:", multiDetails.note);

// 7. Plain FPS email with boilerplate header and NO remark leaves note empty, gives honest summary, prioritizes txn lines in raw
const plainNoRemark = "View in browser\n請勿回覆此電郵\n你已向 LAM, C*** H** 過數 HK$88.00\n交易金額：HKD 88.00";
const noRemDetails = extractGmailPaymentDetails({ from: '"HSBC" <alert@hsbc.com.hk>', subject: "轉數快通知", bodyText: plainNoRemark, snippet: "" });
assert.strictEqual(noRemDetails.note, "", `Expected empty note when no remark, got ${noRemDetails.note}`);
assert.ok(noRemDetails.emailSummary.includes("電郵未寫用途"), `Expected honest summary, got ${noRemDetails.emailSummary}`);
assert.ok(!noRemDetails.raw.toLowerCase().includes("view in browser"), `Boilerplate should be stripped from raw: ${noRemDetails.raw}`);
assert.ok(noRemDetails.raw.indexOf("你已向") >= 0 && noRemDetails.raw.indexOf("內容：") < noRemDetails.raw.indexOf("你已向"), noRemDetails.raw);
console.log("PASS [no-remark summary & clean raw]:", noRemDetails.emailSummary);

// 8. Frontend deriveSummaryFromRaw handles old "subject｜snippet" drafts cleanly
const dsStart = src.indexOf("function deriveSummaryFromRaw(");
const dsEnd = src.indexOf("let gmailSyncBusy=", dsStart);
assert.ok(dsStart > 0 && dsEnd > dsStart, "deriveSummaryFromRaw missing in app.js");
eval(src.slice(dsStart, dsEnd));
const oldSum = deriveSummaryFromRaw("轉數快通知｜你已向 LAM, C*** H** 過數 HK$88.00", "LAM, C*** H**");
assert.ok(oldSum && oldSum.includes("轉數快通知"), `Expected non-empty readable summary, got ${oldSum}`);
console.log("PASS [deriveSummaryFromRaw]:", oldSum);

// 9. AlipayHK SMS & Octopus remaining-balance safety
const ali1 = parseHkPaymentText("【AlipayHK】您已於 7-Eleven 成功支付 HK$32.50。");
assert.strictEqual(ali1.amount, 32.5, `Expected 32.5, got ${ali1?.amount}`);
assert.strictEqual(ali1.merchant, "7-Eleven", `Expected 7-Eleven, got ${ali1?.merchant}`);
assert.strictEqual(ali1.source, "AlipayHK");
console.log("PASS [AlipayHK SMS]:", ali1.merchant, ali1.amount);

const ali2 = parseHkPaymentText("[AlipayHK] 於 12月23日 19:00 在 大家樂 成功支付 48.00元");
assert.strictEqual(ali2.amount, 48, `Expected 48, got ${ali2?.amount}`);
assert.strictEqual(ali2.merchant, "大家樂", `Expected 大家樂, got ${ali2?.merchant}`);
console.log("PASS [AlipayHK SMS date+元]:", ali2.merchant, ali2.amount);

const aliOtp = parseHkPaymentText("【AlipayHK】驗證碼 123456，切勿洩露給他人");
assert.strictEqual(aliOtp.ignore, true, "OTP SMS must be ignored");
console.log("PASS [AlipayHK OTP ignored]:", aliOtp.ignoreReason);

const octSpend = parseHkPaymentText("八達通：於 7-Eleven -HK$15.50，現時餘額 HK$128.00");
assert.strictEqual(octSpend.amount, 15.5, `Expected 15.5 (not balance 128), got ${octSpend?.amount}`);
assert.strictEqual(octSpend.merchant, "7-Eleven", `Expected 7-Eleven, got ${octSpend?.merchant}`);
console.log("PASS [Octopus spend vs balance]:", octSpend.merchant, octSpend.amount);

const octBalOnly = parseHkPaymentText("八達通現時餘額 HK$128.00");
assert.strictEqual(octBalOnly, null, `Balance-only Octopus notice must not parse as expense, got ${JSON.stringify(octBalOnly)}`);
console.log("PASS [Octopus balance-only ignored]: null");

// 10. HSBC bilingual FPS credit & debit advice (horizontal & stacked layouts)
const hsbcCreditHoriz = [
  "Fund transfer credit advice 轉賬存款通知書",
  "We've credited your account with a fund transfer. Please see the details below:",
  "我們已將一筆轉賬存款存入您的戶口，詳情如下：",
  "FPS transaction no.: HC000000000000",
  "「轉數快」交易編號：",
  "Payment date: 2026-12-23",
  "付款日期：",
  "Payer: LAM C*** H**",
  "付款人：",
  "Payer bank/payment service provider: ZA Bank Limited",
  "付款銀行 / 付款服務供應商：",
  "Payment amount: HKD2.00",
  "付款金額：",
  "Account no. credited: XXX-XXXXXX-XXX",
  "存款戶口號碼：",
  "Message to recipient:",
  "給受款人的訊息：",
].join("\n");
const hc1 = parseHkPaymentText(hsbcCreditHoriz);
assert.ok(hc1 && hc1.amount === 2 && hc1.kind === "income" && hc1.merchant === "LAM C*** H**" && hc1.source === "轉數快收款", `Unexpected hc1: ${JSON.stringify(hc1)}`);
console.log("PASS [HSBC credit advice horizontal]:", hc1.kind, hc1.merchant, hc1.amount, hc1.source);

const hsbcCreditStacked = [
  "Fund transfer credit advice 轉賬存款通知書",
  "We've credited your account with a fund transfer.",
  "FPS transaction no.:",
  "「轉數快」交易編號：",
  "HC000000000000",
  "Payer:",
  "付款人：",
  "LAM C*** H**",
  "Payment amount:",
  "付款金額：",
  "HKD2.00",
  "Message to recipient:",
  "給受款人的訊息：",
].join("\n");
const hc2 = parseHkPaymentText(hsbcCreditStacked);
assert.ok(hc2 && hc2.amount === 2 && hc2.kind === "income" && hc2.merchant === "LAM C*** H**" && hc2.source === "轉數快收款", `Unexpected hc2: ${JSON.stringify(hc2)}`);
console.log("PASS [HSBC credit advice stacked]:", hc2.kind, hc2.merchant, hc2.amount, hc2.source);

const hsbcDebitHoriz = [
  "Fund transfer debit advice 轉賬付款通知書",
  "FPS transaction no.: HC000000000001",
  "「轉數快」交易編號：",
  "Payee: CHAN TAI MAN",
  "受款人：",
  "Payment amount: HKD50.00",
  "付款金額：",
  "Message to recipient:",
  "給受款人的訊息：",
].join("\n");
const hd1 = parseHkPaymentText(hsbcDebitHoriz);
assert.ok(hd1 && hd1.amount === 50 && hd1.kind === "expense" && hd1.merchant === "CHAN TAI MAN" && hd1.source === "轉數快 (FPS)", `Unexpected hd1: ${JSON.stringify(hd1)}`);
console.log("PASS [HSBC debit advice horizontal]:", hd1.kind, hd1.merchant, hd1.amount, hd1.source);

const hsbcDebitStacked = [
  "Fund transfer debit advice 轉賬付款通知書",
  "FPS transaction no.:",
  "「轉數快」交易編號：",
  "HC000000000001",
  "Payee:",
  "受款人：",
  "CHAN TAI MAN",
  "Payment amount:",
  "付款金額：",
  "HKD50.00",
  "Message to recipient:",
  "給受款人的訊息：",
].join("\n");
const hd2 = parseHkPaymentText(hsbcDebitStacked);
assert.ok(hd2 && hd2.amount === 50 && hd2.kind === "expense" && hd2.merchant === "CHAN TAI MAN" && hd2.source === "轉數快 (FPS)", `Unexpected hd2: ${JSON.stringify(hd2)}`);
console.log("PASS [HSBC debit advice stacked]:", hd2.kind, hd2.merchant, hd2.amount, hd2.source);

console.log("ALL parser tests PASSED (21/21)");
process.exit(0);
