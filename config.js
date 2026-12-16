// OneCorp 設定 — Google AI Studio 接 Firebase 時填呢度。唔好將 Gemini API key 放前端！
window.ONECORP_CONFIG = {
  firebase: {
    apiKey: "", authDomain: "", projectId: "onecorp-de24a",
    storageBucket: "", messagingSenderId: "", appId: ""
  },
  // Gemini 只經 Firebase Cloud Functions / 後端呼叫，前端只知 endpoint。
  geminiEndpoint: "", // e.g. https://asia-east2-onecorp-de24a.cloudfunctions.net/askGemini
  demoMode: true
};
