# OneCorp Web App

Lam 嘅個人 AI 公司，照 Muse Space 版規格重做：黑底 app、木色 3D 辦公室、
深灰卡、白字、青綠主按鈕、金色批准提示。手機優先 PWA。

## 版面
- 細置中封面：四盞天花燈近至遠逐盞開、遠處門打開、粗體 OneCorp 貼門口，撳一下跳過
- 木色辦公室：11 位同事各有樣（Claire 金色波浪髮、Evelyn 黑 bob 眼鏡、Victoria 馬尾雀斑、
  Sophie 髻加珊瑚頸巾等），大部分坐枱打字／睇文件，偶然行走廊唔穿枱，名牌細唔遮樣
- 底部中間 ＋ 快捷搵秘書 Sophie，上面冇重複秘書橫額
- 撳同事：匯報場景企喺板旁、置中全身連鞋、頭頂留空；分頁 簡報／表格／對話／更多
- 報告結論先行、精簡卡片、詳細先展開；下面老闆意見輸入欄＋快捷 chips

## 功能（本機模式即用）
- Sophie 自動分派＋跟進；同事接力（Evelyn→Marcus→Claire 等）
- Claire 餐廳可點擊表格（OpenRice／IG 連結、分頁、CSV 下載）
- Marcus 記帳：貼通知／截圖／金額 chip／`?import=` 捷徑連結，先出待確認草稿，
  疑似重複標示、退款唔當開支、每晚 21:00 對數提醒，確認先入帳
- Evelyn 盯盤：買入區／目標賣出／止蝕／注碼／最壞虧損／風險，
  未接行情標「價格未能核實」連來源時間欄，虛線預測標明唔係保證，唔自動買賣
- 自動工作：開關／時間表／即刻做，每日 08:30 全公司開工
- Dr. Alan 教材庫 10 頁投影片；podcast 未放入，語音只支援普通話冇廣東話聲線
- Lucas 短劇工作室（意念→劇本分鏡，AI 短片要接後端）、Coach Ryan 打卡、
  Vance／Nathan／Victoria／Harrison 各自職責同自動工作
- 公司記憶：`memory-seed.json`＋工具頁可改，Gemini 做嘢時餵返

## 接 Firebase + Gemini（唔使 Google AI Studio 都得）
1. Firebase project `onecorp-de24a`：開 Authentication（Email/密碼）、
   Firestore（asia-east2）、Hosting。
2. 加 Web app，firebaseConfig 填入 `config.js`（apiKey 係公開識別碼；
   保安靠 `firestore.rules`，用戶只讀寫自己 `users/{uid}/data/{key}`）。
3. 接 Auth 後設定 `window.__onecorpAuth`、`window.__onecorpFirestoreSync`、
   `window.__onecorpIdToken`（app.js 已預留，未接自動本機 fallback）。
4. Gemini 只經後端：部署 `functions/`，
   `firebase functions:secrets:set GEMINI_API_KEY`，key 只放 Firebase Secret，
   唔入前端／GitHub。`askGemini` 已驗證 Firebase Auth ID token，
   未登入唔可以用。endpoint 填入 `config.js` 嘅 `geminiEndpoint`。
5. `firebase deploy` 後 iPhone Safari 開網址 → 分享 → 加至主畫面；
   捷徑自動記帳連結即刻用到。
6. 如要升級 Blaze 或任何收費，先停低確認費用。

## 紅線
郁錢、股票買賣、訂位：同事只建議，等 Lam 批准。股價新聞未核實標明，唔虛構。
## 新增功能
- 3D 同事（平滑面形、各有髮型衫色；辦公室坐枱打字、偶然行走廊，匯報企紅地氈），座位拉闊、暖暗晚間燈光。
- 研究報告喺「簡報」分頁逐頁睇，表格喺「工作 → 表格」；報告同 Alan 教材可下載真 .pptx / .pdf（本機生成）。
- 廣東話 podcast：下載廣東話文字稿；錄音只經廣東話 TTS（config.js `cantoneseTtsEndpoint` 或裝置 yue/zh-HK 聲），冇廣東話聲唔出聲，唔用普通話扮。後端範例 functions `cantoneseTts`（501 placeholder，接供應商先啟用，key 放 Secret）。
- Ching 式 iPhone 捷徑自動記帳：Marcus 記帳頁有完整指南同可複製 `?import=` 連結，過濾 ALIPAYHK／你已付款給／八達通，草稿查重、確認先入帳。
- 股票圖：歷史實線＋預測虛線範圍，標明「預測唔係保證」；未接行情係示意。
- 長期盯盤 Finnhub：config.js `finnhubEndpoint` 經後端 proxy（functions `finnhubQuote`，`FINNHUB_API_KEY` 放 Firebase Secret），未接顯示價格未能核實，唔虛構、唔自動買賣。
- 自動工作：有指令即刻做；冇指令按時間表自己開工（app 開住每分鐘檢查觸發，背景經 Firebase 定時 `dailyBrief` 每日 08:30）。
