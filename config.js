// OneCorp 設定 — Google AI Studio 接 Firebase 時填呢度。唔好將 Gemini API key 放前端！
window.ONECORP_CONFIG = {
  firebase: {
    apiKey: "", authDomain: "", projectId: "onecorp-de24a",
    storageBucket: "", messagingSenderId: "", appId: ""
  },
  // Gemini 只經 Firebase Cloud Functions / 後端呼叫，前端只知 endpoint。
  geminiEndpoint: "", // e.g. https://asia-east2-onecorp-de24a.cloudfunctions.net/askGemini
  // 廣東話 podcast TTS 後端（只准廣東話聲，key 放 Secret）；未填就只出文字稿，唔用普通話扮。
  cantoneseTtsEndpoint: "", // e.g. https://asia-east2-onecorp-de24a.cloudfunctions.net/cantoneseTts
  // Finnhub 行情經後端 proxy（FINNHUB_API_KEY 放 Firebase Secret，唔入前端）。
  finnhubEndpoint: "", // e.g. https://asia-east2-onecorp-de24a.cloudfunctions.net/finnhubQuote
  demoMode: true
};
