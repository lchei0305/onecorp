// OneCorp 設定 — Firebase Web 設定由 /firebase-applet-config.json 載入；Gemini API key 只放後端 Secret，絕唔放前端！
window.ONECORP_CONFIG = {
  firebase: {
    projectId: "onecorp-de24a"
  },
  // Gemini 只經後端 Express /api/gemini 呼叫（帶 Firebase Auth Bearer token），前端絕唔接觸 API key。
  geminiEndpoint: "/api/gemini",
  // 廣東話 podcast TTS 後端（未接就只出文字稿，唔用普通話扮）。
  cantoneseTtsEndpoint: "",
  // Finnhub 行情經後端 /api/finnhub proxy（FINNHUB_API_KEY 只放後端 Secret，絕唔入前端）。
  finnhubEndpoint: "/api/finnhub",
  finnhubIntelEndpoint: "/api/finnhub/intel",
  demoMode: false
};
