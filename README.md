# OneCorp Web App

Lam 嘅個人 AI 公司：11 位同事真 3D 木色辦公室（黑底 app、Three.js 本地打包 three.min.js）、秘書 Sophie 自動分派、
Marcus 記帳、Evelyn 盯盤、自動工作、匯報＋老闆意見。手機優先 PWA。

## 而家用到（本機模式）
直接開 `index.html` 或部署到任何靜態 hosting：
- 辦公室撳同事吩咐、底部 ＋ 搵 Sophie 自動分派
- 任務中心睇匯報、俾意見、批准
- Marcus 貼付款通知整草稿（AlipayHK 短訊／PayMe Gmail／八達通增值），
  疑似重複會標示，確認先入帳；捷徑連結：`你的網址/?import=<通知文字>`
- Evelyn 盯盤清單（未接行情，價格標「未能核實」，唔自動買賣）
- 自動工作開關；資料存 localStorage

## Google AI Studio 接 Firebase 步驟
1. AI Studio 連 GitHub repo `lchei0305/onecorp`，拎呢包 code。
2. Firebase project：`onecorp-de24a`（已開）。開 Authentication → Email/密碼；
   Firestore Database（asia-east2 香港）；Hosting。
3. 專案設定 → 加 Web app，複製 firebaseConfig 填入 `config.js`
   （apiKey 係公開識別碼，唔係秘密；真正保安靠 `firestore.rules`）。
4. 用 Firebase JS SDK 接 Auth，設定 `window.__onecorpAuth(kind,email,password)`
   同 `window.__onecorpFirestoreSync(key,value)`（寫去 `users/{uid}/data/{key}`），
   app.js 已預留呢兩個接入點，未接就自動本機 fallback。
5. Gemini：**唔好將 API key 放前端**。部署 `functions/`，
   `firebase functions:secrets:set GEMINI_API_KEY`，
   之後將 function 網址填入 `config.js` 嘅 `geminiEndpoint`。
   用戶吩咐同事時前端會 POST 去後端，Gemini 做腦寫報告。
6. 自動工作：`functions/index.js` 有每日 08:30 排程範例，
   按需要加 Evelyn 盯盤、Marcus 每晚對數等排程。
7. 部署：`firebase deploy`。之後 iPhone Safari 開網址 →
   分享 → 加至主畫面，就有 app icon；捷徑自動記帳連結亦即刻用到。

## 檔案
- `index.html` / `styles.css` / `app.js` — PWA 本體（無框架，AI Studio 易改）
- `office3d.js` + `three.min.js` — 3D 辦公室同匯報場景（唔好刪，刪咗會變平面）
- `preview/` — 手機／桌面預覽截圖
- `config.js` — Firebase / Gemini endpoint 設定（無秘密）
- `firebase.json` / `firestore.rules` — Hosting + 資料保安規則
- `functions/` — Gemini 後端 + 定時自動工作範例
- `tests/parser.test.js` — 付款通知解析測試：`node tests/parser.test.js`

## 紅線
郁錢、股票買賣、訂位：同事只會建議同等老闆批准，唔會自動執行。
股價新聞未核實會標明，唔虛構。
