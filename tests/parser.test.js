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
process.exit(ok === cases.length ? 0 : 1);
