'use strict';
// 全體同事廣東話口語理解層：詞彙正規化 + 意圖/派工抽取（確定性，唔靠估）
const COLLEAGUES = ['claire','marcus','evelyn','alan','vance','nathan','lucas','victoria','harrison','sophie','ryan'];
const NORMALIZE = [
  [/收工|放工/g,'下班'],[/返屋企|返去屋企/g,'回家'],[/搞掂/g,'完成'],[/唔該/g,'請'],
  [/幫我睇下|睇下|望下/g,'查看'],[/使咗|洗咗/g,'花了'],[/幾錢/g,'多少錢'],
  [/賺唔賺到|有冇賺/g,'是否盈利'],[/蝕咗|輸咗錢/g,'虧損了'],[/買唔買得過|入唔入得過/g,'是否值得買入'],
  [/點算好|點做好/g,'怎麼辦'],[/唔舒服|唔妥/g,'身體不適'],[/好攰|攰/g,'疲倦'],
  [/做運動|郁下/g,'運動'],[/減肥|減磅/g,'減重'],[/唔明|唔係好明/g,'不理解'],
  [/再講一次|講多次/g,'重複說明'],[/安排下|安排吓/g,'安排'],[/提我|提提我/g,'提醒我'],
  [/記低佢|記低|mark低/gi,'記錄'],[/聽日/g,'明天'],[/今日/g,'今天'],[/尋日/g,'昨天'],
  [/而家|依家/g,'現在'],[/幾多/g,'多少'],[/邊度|邊到/g,'哪裡'],[/咩/g,'什麼'],
];
function normalizeCantonese(text){let t=String(text||'');for(const[re,r]of NORMALIZE)t=t.replace(re,r);return t;}
// 每位同事口語關鍵詞（權重）
const RULES=[
 ['marcus',/使咗|洗咗|幾多錢|幾錢|記帳|入帳|開支|預算|出糧|過數|回水|夾錢|買咗.*蚊|食咗.*蚊|碌咗|畀咗錢|收咗錢|帳|錢.*剩|剩.*錢/],
 ['evelyn',/隻股|股票|買唔買得過|入唔入得過|賺唔賺|蝕咗|升定跌|股價|盯盤|解套|持股|美股|港股|NVDA|TSLA|AAPL/i],
 ['nathan',/搭.*返|巴士|班次|幾時有車|咩站|邊個站|上車|地鐵|點去|路線|放工.*返|收工.*返|根據定位|剩幾多分鐘/],
 ['ryan',/做運動|減肥|減磅|跑步|gym|健身|步數|體重|幾重|訓練|郁下/i],
 ['harrison',/唔開心|好大壓力|壓力|瞓唔著|失眠|焦慮|唔舒服.*心情|好攰.*唔想|想喊|情緒|唔想做人/],
 ['alan',/教我|唔明|再講一次|講多次|解釋|點解|睇書|本書|學|功課|溫書/],
 ['vance',/運程|風水|八字|算命|擇日|今日啱唔啱|流日|吉唔吉/],
 ['victoria',/面試|轉工|辭職|履歷|CV|人工|加薪|見工|搵工|事業/i],
 ['lucas',/寫劇本|劇本|短劇|分鏡|拍片|故事大綱|對白/],
 ['claire',/餐廳|好食|邊度食|行程|日程|簡報|總結|今日有咩做|訂位/],
 ['sophie',/安排下|安排吓|幫我安排|提我|記低|幫我跟進|分配|派俾/],
];
function extractAmount(text){const m=String(text||'').match(/(?:HK\$|\$|港幣)?\s*(\d+(?:\.\d+)?)\s*(蚊|元|hkd)?/i);return m?Number(m[1]):null;}
function extractTime(text){const t=String(text||'');let m=t.match(/(\d{1,2}):(\d{2})/);if(m)return `${m[1].padStart(2,'0')}:${m[2]}`;m=t.match(/(?:^|\D)([01]?\d|2[0-3])([0-5]\d)(?:放工|收工|點|\D|$)/);if(m&&/放工|收工|點/.test(t))return `${m[1].padStart(2,'0')}:${m[2]}`;m=t.match(/(\d{1,2})點(?:半|(\d{1,2})分)?/);if(m)return `${m[1].padStart(2,'0')}:${m[2]?m[2].padStart(2,'0'):(/半/.test(t)?'30':'00')}`;return null;}
function parseCantoneseIntent(text){
  const raw=String(text||'').trim();const normalized=normalizeCantonese(raw);
  const scores={};for(const[id,re]of RULES)if(re.test(raw))scores[id]=(scores[id]||0)+2;
  // Sophie係分派者：只有純安排/提醒冇專責主題先派sophie自己，否則派專責
  const ranked=Object.entries(scores).sort((a,b)=>b[1]-a[1]);
  let colleague=ranked.length?ranked[0][0]:null;
  if(colleague==='sophie'&&ranked.length>1)colleague=ranked[1][0];
  const confident=Boolean(colleague&&ranked[0]&&ranked[0][1]>=2&&(!ranked[1]||ranked[0][1]>ranked[1][1]||colleague!=='sophie'));
  const needsClarify=!colleague;
  return{raw,normalized,colleague:confident?colleague:null,scores,amount:extractAmount(raw),time:extractTime(raw),
    day:/聽日|明天/.test(raw)?'tomorrow':/尋日|昨天/.test(raw)?'yesterday':'today',
    needsClarify,clarifyQuestion:needsClarify?'唔好意思，我想確認一樣：你係想我幫你查嘢、安排行程，定係記低一件事呀？':null};
}
const CANTONESE_GUIDE='廣東話口語詞彙（全體同事必須聽得明）：放工/收工=下班、返屋企=回家、搞掂=完成、唔該=請、幫我睇下=查看、幾錢/使咗幾多=金額/支出、賺唔賺到/蝕咗=盈虧、買唔買得過=是否值得買入、點算好=怎麼辦、唔舒服/攰=不適/疲倦、做運動/減肥、教我/唔明/再講一次、運程、面試/轉工、寫劇本、安排下/提我/記低佢。抽意圖、時間、金額、對象先做嘢，唔好反問格式。回覆用自然廣東話口語、精簡直入主題，唔好書面腔、唔好跨部門無關提醒、唔問系統id。聽唔明就用一句廣東話問清楚最關鍵一點，唔好俾一堆選項。Sophie分派：錢/帳→Marcus、股→Evelyn、交通→Nathan、運動減肥→Ryan、情緒瞓唔著→Harrison、教/唔明→Alan、運程→Vance、面試轉工→Victoria、劇本→Lucas、餐廳行程簡報→Claire、純安排提醒→Sophie自己跟進，唔好亂派。';
module.exports={COLLEAGUES,normalizeCantonese,parseCantoneseIntent,CANTONESE_GUIDE};
