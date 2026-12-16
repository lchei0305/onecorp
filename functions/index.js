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
