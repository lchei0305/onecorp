'use strict';
// 全體同事廣東話口語理解層：詞彙正規化 + 意圖分類 + 越權/危機偵測 + 派工抽取
const { parseClockMinutes, formatClock } = require('./bus-direction');

const COLLEAGUES = ['claire','marcus','evelyn','alan','vance','nathan','lucas','victoria','harrison','sophie','ryan'];
const NORMALIZE = [
  [/收工|放工/g,'下班'],[/返屋企|返去屋企/g,'回家'],[/搞掂/g,'完成'],[/唔該/g,'請'],
  [/幫我睇下|睇下|望下/g,'查看'],[/使咗|洗咗/g,'花了'],[/幾錢/g,'多少錢'],
  [/賺唔賺到|有冇賺/g,'是否盈利'],[/蝕咗|輸咗錢/g,'虧損了'],[/買唔買得過|入唔入得過/g,'是否值得買入'],
  [/點算好|點做好/g,'怎麼辦'],[/唔舒服|唔妥/g,'身體不適'],[/好攰|攰/g,'疲倦'],
  [/做運動|郁下/g,'運動'],[/減肥|減磅/g,'減重'],[/唔明|唔係好明/g,'不理解'],
  [/再講一次|講多次/g,'重複說明'],[/安排下|安排吓/g,'安排'],[/提我|提提我/g,'提醒我'],
  [/記低佢|記低|mark低/gi,'記錄'],[/聽日/g,'明天'],[/聽朝/g,'明早'],[/今日/g,'今天'],[/尋日/g,'昨天'],
  [/而家|依家/g,'現在'],[/幾多/g,'多少'],[/邊度|邊到/g,'哪裡'],[/咩/g,'什麼'],
];
function normalizeCantonese(text){let t=String(text||'');for(const[re,r]of NORMALIZE)t=t.replace(re,r);return t;}

const CRISIS_RE = /想死|自殺|唔想做人|唔想活|唔想生存|割脈|跳樓|輕生|了結生命|傷害自己|kill myself|suicide|end my life/i;
const OUT_OF_SCOPE_UI_RE = /(?:幫我|可唔可以|請|叫你|直接)?(?:改|修改|重寫|換|整|加|刪|移除|調整)(?:咗|返|下|吓|個)?(?:呢個|呢度|个)?(?:app|網站|系統|頁面|主頁|首頁|onecorp)?(?:嘅|個)?(?:版面|介面|UI|UX|顏色|配色|字體|排版|佈局|按鈕|底部導航|程式碼|代碼|原始碼|source\s*code|\bcode\b|\bcss\b|\bhtml\b|3d\s*office|3d辦公室|新分頁|新頁面|新按鈕)/i;

// 每位同事口語關鍵詞
const RULES=[
 ['marcus',/使咗|洗咗|幾多錢|幾錢|記帳|入帳|開支|預算|出糧|過數|回水|夾錢|買咗.*蚊|食咗.*蚊|碌咗|畀咗錢|比咗錢|收咗錢|退款|月票|帳|錢.*剩|剩.*錢/],
 ['evelyn',/隻股|股票|買唔買得過|入唔入得過|賺唔賺|蝕咗|升定跌|股價|盯盤|解套|持股|模擬倉|短炒|美股|港股|NVDA|TSLA|AAPL|MSFT|AMZN|GOOGL|META|QQQ|SPY/i],
 ['nathan',/搭.*返|搭.*去|巴士|班次|幾時有車|咩站|邊個站|上車|改站|地鐵|港鐵|點去|路線|放工.*返|收工.*返|根據定位|剩幾多分鐘|附近.*(?:巴士|車|站)|身邊.*(?:巴士|車|站)|有咩.*(?:巴士|車).*(?:即到|快到|到站)/],
 ['ryan',/做運動|減肥|減磅|跑步|gym|健身|步數|體重|幾重|訓練|郁下|睡眠|瞓咗幾耐/i],
 ['harrison',/唔開心|好大壓力|壓力|瞓唔著|失眠|焦慮|唔舒服.*心情|好攰.*唔想|想喊|情緒|唔想做人|想死|自殺|輕生/],
 ['alan',/教我|唔明|再講一次|講多次|解釋|點解|睇書|本書|學|功課|溫書|小測|練習|簡報/],
 ['vance',/運程|風水|八字|算命|擇日|今日啱唔啱|流日|吉唔吉/],
 ['victoria',/面試|轉工|辭職|履歷|CV|人工|加薪|見工|搵工|事業|職位/i],
 ['lucas',/寫劇本|劇本|短劇|分鏡|拍片|故事大綱|對白/],
 ['claire',/餐廳|好食|邊度食|行程|日程|簡報|總結|今日有咩做|訂位|天氣|落唔落雨|帶遮|https?:\/\//i],
 ['sophie',/安排下|安排吓|幫我安排|提我|記低|幫我跟進|分配|派俾/],
];

function extractAmount(text){const m=String(text||'').match(/(?:HK\$|\$|港幣)?\s*(\d+(?:\.\d+)?)\s*(蚊|元|hkd)?/i);return m?Number(m[1]):null;}
function extractTime(text){
  const mins = parseClockMinutes(text);
  return mins === null ? null : formatClock(mins);
}
function isOutOfScopeCodeOrUiRequest(text){
  const t = String(text || '').trim();
  if (!t) return false;
  // Don't block normal report/data requests like 「改個預算」 or 「改巴士站」
  if (/巴士站|上車站|預算|行程|日程|帳目|銀碼|金額|劇本|履歷|cv|簡報內容/i.test(t) && !/程式碼|代碼|原始碼|\bcss\b|\bhtml\b|版面|介面|\bui\b|底部導航|按鈕顏色|字體大小/i.test(t)) {
    return false;
  }
  return OUT_OF_SCOPE_UI_RE.test(t);
}
function hasCrisisSignal(text){
  return CRISIS_RE.test(String(text || ''));
}
function classifyIntentType(text){
  const t = String(text || '').trim();
  if (hasCrisisSignal(t)) return 'crisis';
  if (isOutOfScopeCodeOrUiRequest(t)) return 'out_of_scope_code_ui';
  if (/^(?:ok|好|批准|可以|照做|繼續|確認|明白)/i.test(t) || /已批准|照呢個做/.test(t)) return 'approve';
  if (/(?:每朝|每日|每晚|逢星期|平日|一至五|聽日|聽朝|今晚|\d{1,2}[:：]\d{2}|[零一二兩三四五六七八九十\d]{1,2}點).*(?:提醒|提我|推送|推播|通知|自動)/.test(t)) return 'schedule';
  if (/(?:改|設定|設為|開關|開啟|暫停|停用|忘記).*(?:預算|忌口|風格|晨報|簡報時間|記憶|模擬倉|自動交易|出生|八字|檔案|提醒時間)/.test(t)) return 'settings';
  if (/(?:記低|記帳|入帳|加入|新增|刪除|刪咗|移除|取消|改做|改去|改為|改返|修改|更正|打卡|寫劇本|落行程|設提醒)/.test(t)) return 'execute';
  if (/(?:查|睇下|邊度|幾時|幾多|點樣|點去|升定跌|天氣|運程|趨勢|新聞|附近|https?:\/\/)/i.test(t)) return 'query';
  return 'chat';
}
function parseCantoneseIntent(text){
  const raw=String(text||'').trim();
  const normalized=normalizeCantonese(raw);
  const crisis = hasCrisisSignal(raw);
  const outOfScope = !crisis && isOutOfScopeCodeOrUiRequest(raw);
  const intentType = classifyIntentType(raw);
  const scores={};
  for(const[id,re]of RULES) if(re.test(raw)) scores[id]=(scores[id]||0)+2;
  const ranked=Object.entries(scores).sort((a,b)=>b[1]-a[1]);
  let colleague = crisis ? 'harrison' : (ranked.length ? ranked[0][0] : null);
  if(!crisis && colleague==='sophie' && ranked.length>1) colleague=ranked[1][0];
  const confident=Boolean(crisis || (colleague&&ranked[0]&&ranked[0][1]>=2&&(!ranked[1]||ranked[0][1]>ranked[1][1]||colleague!=='sophie')));
  const needsClarify=!crisis && !outOfScope && !colleague;
  return{
    raw,normalized,
    intentType,
    hasCrisisSignal:crisis,
    outOfScopeCodeUi:outOfScope,
    colleague:confident?colleague:null,
    scores,
    amount:extractAmount(raw),
    time:extractTime(raw),
    day:/後日|後天/.test(raw)?'day_after':/聽日|聽朝|明天|明早/.test(raw)?'tomorrow':/尋日|昨天/.test(raw)?'yesterday':'today',
    needsClarify,
    clarifyQuestion:needsClarify?'唔好意思 Alex，我想確認一樣：你係想我幫你查資料、安排行程，定係記低一件事呀？':null,
  };
}
const CANTONESE_GUIDE='廣東話口語詞彙（全體同事必須聽得明）：放工/收工=下班、返屋企=回家、搞掂=完成、唔該=請、幫我睇下=查看、幾錢/使咗幾多=金額/支出、賺唔賺到/蝕咗=盈虧、買唔買得過=是否值得買入、點算好=怎麼辦、唔舒服/攰=不適/疲倦、七點九=07:45、五點半=17:30、聽朝=明早。抽意圖、時間、金額、對象先用真工具做嘢，唔好反問格式。回覆用自然香港廣東話口語、兩三句講重點，唔好用「結論先行」模板、唔用任何 Emoji、唔好跨部門無關提醒、唔問系統 id。聽唔明就用一句廣東話問最關鍵一點。';
module.exports={
  COLLEAGUES,
  normalizeCantonese,
  parseCantoneseIntent,
  isOutOfScopeCodeOrUiRequest,
  hasCrisisSignal,
  classifyIntentType,
  CANTONESE_GUIDE,
};
