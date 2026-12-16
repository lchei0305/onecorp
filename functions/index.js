// Gemini 後端接入點。API key 只放 Firebase Secret，唔好寫入 code / GitHub。
// 設定：firebase functions:secrets:set GEMINI_API_KEY
const {onRequest} = require("firebase-functions/v2/https");
const {onSchedule} = require("firebase-functions/v2/scheduler");
const {defineSecret} = require("firebase-functions/params");
const admin = require("firebase-admin");
admin.initializeApp();
const GEMINI_API_KEY = defineSecret("GEMINI_API_KEY");

exports.askGemini = onRequest(
  {region: "asia-east2", cors: true, secrets: [GEMINI_API_KEY]},
  async (req, res) => {
    // 必須驗證 Firebase Auth ID token，未登入唔可以用 Gemini endpoint。
    const auth = req.headers.authorization || "";
    if (!auth.startsWith("Bearer ")) return res.status(401).json({error: "login required"});
    try { await admin.auth().verifyIdToken(auth.slice(7)); }
    catch (e) { return res.status(401).json({error: "invalid token"}); }
    const {role = "同事", prompt = "", memory = {}} = req.body || {};
    if (!prompt) return res.status(400).json({error: "missing prompt"});
    const {GoogleGenerativeAI} = require("@google/generative-ai");
    const model = new GoogleGenerativeAI(GEMINI_API_KEY.value())
      .getGenerativeModel({model: "gemini-2.0-flash"});
    const system = `你係 OneCorp 嘅${role}，用香港繁體中文，結論先行、精簡卡片式匯報。` +
      "唔虛構股價新聞；郁錢、買賣、訂位要停低等老闆批准。";
    const out = await model.generateContent(system + "\n公司記憶：" + JSON.stringify(memory) + "\n\n老闆吩咐：" + prompt);
    res.json({text: out.response.text()});
  });

// 自動工作範例：每日 08:30 Claire 簡報（接 Firestore 讀用戶資料後再擴充）
exports.dailyBrief = onSchedule(
  {schedule: "30 8 * * *", timeZone: "Asia/Hong_Kong", region: "asia-east2"},
  async () => { console.log("OneCorp daily brief tick"); });

// 廣東話 podcast TTS 接口（placeholder）：接廣東話 TTS 服務先啟用。
// 設定：firebase functions:secrets:set CANTONESE_TTS_API_KEY
// 紅線：只准廣東話（yue-HK）聲，唔可以用普通話扮廣東話。
const CANTONESE_TTS_API_KEY = defineSecret("CANTONESE_TTS_API_KEY");
exports.cantoneseTts = onRequest(
  {region: "asia-east2", cors: true, secrets: [CANTONESE_TTS_API_KEY]},
  async (req, res) => {
    const auth = req.headers.authorization || "";
    if (!auth.startsWith("Bearer ")) return res.status(401).json({error: "login required"});
    try { await admin.auth().verifyIdToken(auth.slice(7)); }
    catch (e) { return res.status(401).json({error: "invalid token"}); }
    const {text = "", lang = ""} = req.body || {};
    if (lang !== "yue-HK") return res.status(400).json({error: "only yue-HK Cantonese"});
    if (!text) return res.status(400).json({error: "missing text"});
    // TODO: 呼叫廣東話 TTS 供應商（key 用 CANTONESE_TTS_API_KEY.value()），回傳 audio/mpeg。
    return res.status(501).json({error: "Cantonese TTS provider not wired yet"});
  });

// Finnhub 行情 proxy（placeholder）：key 只放 Secret，前端經呢度拎真價。
// 設定：firebase functions:secrets:set FINNHUB_API_KEY
const FINNHUB_API_KEY = defineSecret("FINNHUB_API_KEY");
exports.finnhubQuote = onRequest(
  {region: "asia-east2", cors: true, secrets: [FINNHUB_API_KEY]},
  async (req, res) => {
    const auth = req.headers.authorization || "";
    if (!auth.startsWith("Bearer ")) return res.status(401).json({error: "login required"});
    try { await admin.auth().verifyIdToken(auth.slice(7)); }
    catch (e) { return res.status(401).json({error: "invalid token"}); }
    const symbol = String(req.query.symbol || "").toUpperCase().replace(/[^A-Z0-9.\-]/g, "");
    if (!symbol) return res.status(400).json({error: "missing symbol"});
    const r = await fetch(
      "https://finnhub.io/api/v1/quote?symbol=" + encodeURIComponent(symbol),
      {headers: {"X-Finnhub-Token": FINNHUB_API_KEY.value()}});
    if (!r.ok) return res.status(502).json({error: "Finnhub " + r.status});
    const q = await r.json();
    res.json({symbol, price: q.c, source: "Finnhub", at: new Date().toISOString()});
  });
