"use strict";
const COLLEAGUES=[
{id:"claire",name:"Claire",role:"幕僚長 COS",bg:"#e8c39a",duty:"每日簡報、餐廳搜尋",keys:["餐廳","簡報","總結","安排","計劃","排名","食飯","訂位","行事曆","提醒","提我","日程","約咗"]},
{id:"marcus",name:"Marcus",role:"財務長 CFO",bg:"#b8c7d9",duty:"記帳、預算、風險",keys:["記帳","錢","預算","開支","付款","風險","對數","過數","蚊","回水","收咗","洗咗","使咗","買咗","食咗","畀咗","比咗","出糧","人工","轉帳","轉賬","payme","alipay","八達通","夾錢","fps","收入","帳本","數"]},
{id:"evelyn",name:"Evelyn",role:"投資長 CIO",bg:"#d9b8c7",duty:"股票盯盤、解套追蹤、投資建議",keys:["股票","投資","股價","買入","賣出","盯盤","解套","持股","港股","美股","溝貨","止蝕","大市"]},
{id:"alan",name:"Dr. Alan",role:"私人導師",bg:"#c7d9b8",duty:"睇書列重點、教學、教材庫",keys:["睇書","書","重點","摘要","筆記","pdf","閱讀","讀書","教","學","解釋","功課","ppt","podcast","點解","原理"]},
{id:"vance",name:"Master Vance",role:"風水師",bg:"#d9cfa8",duty:"風水、擇日、時辰八字、每日運程",keys:["風水","擇日","運程","吉日","流年","八字","算命","命理","每日運程","五行","時辰八字"]},
{id:"nathan",name:"Nathan",role:"營運長 COO",bg:"#a8d0d9",duty:"交通、行程、營運",keys:["交通","巴士","班次","下一班","到站","幾時有車","九巴","城巴","小巴","查車","地鐵","行程","去邊","營運","路線","點去","搭車","收工","塞車","港鐵"]},
{id:"lucas",name:"Lucas",role:"編劇導演",bg:"#d9a8a8",duty:"AI 短劇工作室",keys:["短劇","劇本","拍片","故事","短片","分鏡","flow"]},
{id:"victoria",name:"Victoria",role:"Career Coach",bg:"#e6d3a3",duty:"事業、面試",keys:["工作","事業","面試","履歷","cv","轉工","升職","加人工"]},
{id:"harrison",name:"Dr. Harrison",role:"心理醫生",bg:"#b8b8d9",duty:"心理、情緒",keys:["心情","壓力","唔開心","焦慮","情緒","攰","失眠","煩"]},
{id:"sophie",name:"Sophie",role:"秘書",bg:"#f0c8a8",duty:"自動分派、跟進匯報",keys:[]},
{id:"ryan",name:"Coach Ryan",role:"健身教練",bg:"#a8d9b0",duty:"運動、健康習慣",keys:["運動","健身","跑步","健康","減肥","訓練","gym","跑咗","打卡","步數","體重","深蹲","重訓"]}];
const RESTAURANTS=[];
const SLIDES=[["OneCorp 點用","11 位同事坐喺辦公室，撳邊位就吩咐邊位。"],["同事分工","Claire 簡報、Marcus 記帳、Evelyn 盯盤、Nathan 巴士、Ryan 健身、Sophie 分派。"],["點吩咐","撳底部 ＋ 搵 Sophie，講廣東話、打字或者傳相都得。"],["後台推播","晨早簡報、巴士實時班次、行程同到價提醒全部喺後台自動推播。"],["Marcus 記帳","對話、截圖或 iPhone 捷徑記帳，草稿等你確認先入帳。"],["Evelyn + Marcus","美股實時報價、自動模擬倉同到價提醒，紅線買賣由你決定。"],["報告批准","結論先行、精簡卡片；下面俾老闆意見叫同事即時改。"],["定時提醒","講低邊日幾點提你搭巴士或開會，即刻寫入後台提醒並同步雲端。"],["紅線","郁錢、買賣、訂位停低等你批准；唔虛構資料。"],["開工","有咩想做，撳 ＋ 交俾 Sophie。"]];
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const store={get(k,d){try{return JSON.parse(localStorage.getItem("onecorp:"+k))??d}catch{return d}},
 set(k,v){localStorage.setItem("onecorp:"+k,JSON.stringify(v));if(window.__onecorpFirestoreSync)window.__onecorpFirestoreSync(k,v).catch(()=>{})}};
const defaultPaperPortfolio=()=>({enabled:false,extendedHours:true,newsPush:true,initialCash:0,cash:0,currency:"USD",style:"短線",positions:[],trades:[],dailyHistory:[],lastRunDate:"",lastRunAt:"",lastRunMs:0,lastSession:"",lastSessionKey:"",lastSummary:"",quotesUpdatedAt:"",quotesUpdatedMs:0,circuitBreakerDate:"",dayDrawdownPct:0,lastSignals:[]});
const defaultBaziProfile=()=>({birthDate:"",birthHour:"",gender:"男",question:"",lastChart:null,lastDaily:null,lastDailyDate:"",lastTodayPillar:""});
const DEFAULT_DUTY_SCHEDULES={
  claire:{on:true,schedule:"每日 08:30"},
  marcus:{on:true,schedule:"每晚 21:00"},
  evelyn:{on:true,schedule:"每日 06:30"},
  nathan:{on:false,schedule:"每日 07:45"},
  ryan:{on:true,schedule:"每日 20:00"},
  harrison:{on:false,schedule:"每週日 21:30"},
  vance:{on:false,schedule:"每日 08:15"},
  alan:{on:false,schedule:"每日 12:30"},
  lucas:{on:false,schedule:"每週三 19:00"},
  victoria:{on:false,schedule:"每週一 09:00"},
  sophie:{on:false,schedule:"每日 18:00"},
};
let tasks=store.get("tasks",[]),drafts=store.get("drafts",[]),expenses=store.get("expenses",[]),
 watch=store.get("watch",[]),
 holdings=store.get("holdings",[]),expandedHoldingId=null,
 paperPortfolio=Object.assign(defaultPaperPortfolio(),store.get("paperPortfolio",{})||{}),
 baziProfile=Object.assign(defaultBaziProfile(),store.get("baziProfile",{})||{}),
 evelynNewsCache={news:[],digest:"",fetchedAt:""},
 evShortTermScan={scannedAt:"",signals:[],indicators:{},stats:null},
 activityFeed=store.get("activityFeed",[]),
 calendarEvents=store.get("calendar",[]),commuteAlerts=store.get("commuteAlerts",[]),healthLogs=store.get("healthLogs",{}),pushPrefs=store.get("pushPrefs",{}),agentMemories=store.get("agentMemories",[]),
 duties=store.get("duties",null),fitness=store.get("fitness",{}),episodes=store.get("episodes",[]),
 memorySeed=store.get("memory",null),toolTab="calendar",taskFilter="全部",taskColleague="全部",reportTab="簡報",tablePage=0,slideIdx=0,moneyFilter="本月",manualTxnKind="expense",manualTxnDate="",editingDraftId=null,editingExpId=null,editKindBuf="expense",lastNonSettingsView="office";
function normalizeDutiesList(list){
  const existingMap=new Map((Array.isArray(list)?list:[]).filter(d=>d&&d.id).map(d=>[d.id,d]));
  return COLLEAGUES.map(c=>{
    const def=DEFAULT_DUTY_SCHEDULES[c.id]||{on:false,schedule:"每日 09:00"};
    const prev=existingMap.get(c.id);
    if(!prev)return{id:c.id,on:def.on,schedule:def.schedule};
    let sched=String(prev.schedule||"").trim();
    if(!sched||sched==="即時應召")sched=def.schedule;
    if(c.id==="ryan"&&/朝早訓練|check/i.test(sched))sched="每日 20:00";
    if(c.id==="marcus"&&sched==="每晚 21:00 對數")sched="每晚 21:00";
    return{...prev,id:c.id,on:Boolean(prev.on),schedule:sched};
  });
}
if(!duties){duties=normalizeDutiesList(null);store.set("duties",duties)}else{duties=normalizeDutiesList(duties)}
if(!memorySeed){memorySeed={avoid:"",budget:"",style:""}}
function stripLegacyDemoData(syncCloud){
  const legacyTaskKeys=new Set(["1:每日簡報","2:12月31日晚餐排名","3:股票觀察重點匯報"]);
  const nextTasks=tasks.filter(t=>!legacyTaskKeys.has(`${t?.id}:${t?.text}`));
  if(nextTasks.length!==tasks.length){
    tasks=nextTasks;
    if(syncCloud)store.set("tasks",tasks);else try{localStorage.setItem("onecorp:tasks",JSON.stringify(tasks))}catch{}
  }
  if(watch.length===1&&watch[0]?.code==="NVDA"&&watch[0]?.buy==="待分析"&&watch[0]?.risk==="待 Marcus 評估"&&!watch[0]?.price){
    watch=[];
    if(syncCloud)store.set("watch",watch);else try{localStorage.setItem("onecorp:watch",JSON.stringify(watch))}catch{}
  }
  if(memorySeed&&memorySeed.avoid==="生蠔、海鮮為主"&&memorySeed.budget==="二人約 HK$600"&&memorySeed.style==="電話優先、精簡卡片、結論先行"){
    memorySeed={avoid:"",budget:"",style:""};
    if(syncCloud)store.set("memory",memorySeed);else try{localStorage.setItem("onecorp:memory",JSON.stringify(memorySeed))}catch{}
  }
}
if(!localStorage.getItem("onecorp:cleanDemoV1")){stripLegacyDemoData(false);try{localStorage.setItem("onecorp:cleanDemoV1","1")}catch{}}
const esc=s=>String(s??"").replace(/[&<>\"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[m]));
const money=n=>"HK$"+Number(n).toFixed(2), byId=id=>COLLEAGUES.find(c=>c.id===id);
const colleaguePortraitUrl=id=>`/assets/colleagues/${encodeURIComponent(id||"sophie")}.jpg?v=2`;
const todayKey=()=>new Date(Date.now()+8*3600*1000).toISOString().slice(0,10);

/* ---- Marcus 付款解析（支援 AlipayHK、PayMe、八達通、香港各大銀行 SMS／電郵） ---- */
function txnKind(x){
  if(!x)return "expense";
  if(x.kind==="income"||x.kind==="refund"||x.kind==="expense")return x.kind;
  return x.refund?"refund":"expense";
}
function hkDateIso(ts){
  const d=new Date((ts||Date.now())+8*3600*1000);
  return d.toISOString().slice(0,10);
}
function hkDateToTs(iso,fallbackTs){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(iso||"")))return fallbackTs||Date.now();
  const base=new Date((fallbackTs||Date.now())+8*3600*1000);
  const hh=String(base.getUTCHours()).padStart(2,"0");
  const mm=String(base.getUTCMinutes()).padStart(2,"0");
  const parsed=Date.parse(`${iso}T${hh}:${mm}:00+08:00`);
  return Number.isFinite(parsed)?parsed:(fallbackTs||Date.now());
}
function hkMonthKey(ts){
  const d=new Date((ts||Date.now())+8*3600*1000);
  return d.toISOString().slice(0,7);
}
function hkDayOfMonth(){
  const d=new Date(Date.now()+8*3600*1000);
  return d.getUTCDate();
}
function calcCashflow(list,monthKey){
  let income=0,expense=0;
  for(const e of (list||[])){
    if(monthKey&&hkMonthKey(e.at)!==monthKey)continue;
    const k=txnKind(e);
    const amt=Number(e.amount)||0;
    if(k==="income")income+=amt;
    else if(k==="expense")expense+=amt;
  }
  return {income,expense,net:income-expense};
}
function maybeQueueMonthlySalaryDraft(){
  const sal=pushPrefs&&pushPrefs.salary;
  if(!sal||!(Number(sal.amount)>0))return false;
  const day=Math.min(31,Math.max(1,Number(sal.day)||1));
  const curMonth=hkMonthKey(Date.now());
  if(sal.lastPromptMonth===curMonth)return false;
  if(hkDayOfMonth()<day)return false;
  const already=drafts.some(d=>d.salaryMonth===curMonth)||expenses.some(e=>e.salaryMonth===curMonth);
  pushPrefs={...(pushPrefs||{}),salary:{...sal,lastPromptMonth:curMonth}};
  store.set("pushPrefs",pushPrefs);
  if(already)return false;
  const now=Date.now();
  drafts.unshift({
    id:now,
    amount:Math.round(Number(sal.amount)*100)/100,
    merchant:`出糧／薪金（${curMonth}）`,
    source:"每月固定出糧",
    kind:"income",
    salaryMonth:curMonth,
    raw:`每月 ${day} 號固定出糧提醒`,
    at:now,
    status:"收入待確認",
  });
  store.set("drafts",drafts);
  return true;
}
function normalizePayText(raw){
  return String(raw||"").replace(/\r\n?/g,"\n").replace(/[\u2028\u2029]/g,"\n").trim();
}
function cleanPayMerchant(raw,fallback){
  const s=String(raw||"").replace(/\r\n?|\n|[\u2028\u2029]/g," ").replace(/\s*(?:詳情請登入|按此前往|請登入|如有任何查詢|如需查詢|For details|Please log ?in|Please visit).*$/i,"").replace(/\s*[—–]\s*$/,"").replace(/[。.,;:\s]+$/,"").replace(/\s+/g," ").trim();
  return s?s.slice(0,60):(fallback||"日常開支");
}
function extractPayAmount(t,allowLoose){
  const labeled=t.match(/(?:轉賬金額|轉帳金額|交易金額|付款金額|扣款金額|扣賬金額|入帳金額|收款金額|消費金額|實付金額|總金額|金額|Amount|Total\s*Amount|Total|Transferred|Debited|Paid(?:\s+amount)?)(?:[：:\s]|為){0,6}(?:HKD|HK\$|港幣|\$)\s*([\d,]+\.?\d*)/i);
  if(labeled){const v=+labeled[1].replace(/,/g,"");if(v>0)return v;}
  const verb=t.match(/(?:已轉賬|轉賬|轉帳|已過數|過數|已付款|付款|支付|扣除|扣賬|簽帳|消費|存入|收到)[\s\-—–:：]{0,4}(?:HKD|HK\$|港幣|\$)\s*([\d,]+\.?\d*)/i)
    ||t.match(/(?:HKD|HK\$|港幣|\$)\s*([\d,]+\.?\d*)\s*(?:至|予|給)/i);
  if(verb){const v=+verb[1].replace(/,/g,"");if(v>0)return v;}
  const promoRe=/優惠|推薦|回贈|禮券|賺取|現金券|最高|高達|可獲|送您|迎新|獎賞|promo|reward|cashback|rebate|referral|up\s*to/i;
  const curRe=allowLoose?(/(?:HKD|HK\$|港幣|\$)\s*([\d,]+\.?\d*)/i):(/(?:HKD|HK\$|港幣)\s*([\d,]+\.?\d*)/i);
  for(const line of t.split("\n")){
    if(!line.trim()||promoRe.test(line))continue;
    const m=line.match(curRe)||(!allowLoose&&line.match(/\$\s*([\d,]+\.\d{2})/))||(allowLoose&&line.match(/([\d,]+\.?\d*)\s*(?:蚊|元|蚊雞|港幣|HKD)/i));
    if(m){const v=+m[1].replace(/,/g,"");if(v>0)return v;}
  }
  const fb=t.match(curRe)||t.match(/\$\s*([\d,]+\.?\d*)/)||t.match(/([\d,]+\.?\d*)\s*(?:蚊|元|蚊雞)/);
  if(fb){const v=+fb[1].replace(/,/g,"");if(v>0)return v;}
  return null;
}
function parsePayment(text){
  const t=normalizePayText(text);if(!t)return null;
  if(/退款|退回|refund/i.test(t)){const v=extractPayAmount(t,true);
    if(v)return{amount:v,merchant:"退款（唔當開支）",source:"退款通知",kind:"refund",raw:t,refund:true}}
  if((/八達通|Octopus/i.test(t)&&/沒有收費|no\s*charge/i.test(t))||(/九巴月票|kmb\s*monthly\s*pass|月票拍卡|月票乘搭/i.test(t)&&!/購買月票|續期月票|買月票/.test(t)))return{amount:0,merchant:"月票／零收費拍卡",source:"八達通",raw:t,ignore:true,ignoreReason:"九巴月票拍卡或沒有收費，唔逐程計開支。"};
  const isPayMeSpend=/你已向.{1,45}過數|你已(?:透過\s*PayMe\s*)?付款給|you(?:'ve| have)?\s+paid/i.test(t);
  if(/PayMe/i.test(t)&&!isPayMeSpend&&/增值|top[\s-]*up|已從.*戶口轉入|從.*銀行轉入|自動增值/i.test(t))return{amount:0,merchant:"PayMe 增值",source:"PayMe",raw:t,ignore:true,ignoreReason:"PayMe 增值屬內部轉帳（左手交右手），唔計重複開支。"};
  if(/AlipayHK|支付寶香港/i.test(t)&&/增值|top[\s-]*up|充值/i.test(t))return{amount:0,merchant:"AlipayHK 增值",source:"AlipayHK",raw:t,ignore:true,ignoreReason:"AlipayHK 增值屬內部轉帳，唔計重複開支。"};
  if(/八達通|Octopus/i.test(t)&&/自動增值|auto[\s-]*add|top[\s-]*up|增值/i.test(t))return{amount:0,merchant:"八達通增值",source:"八達通",raw:t,ignore:true,ignoreReason:"八達通增值屬內部轉帳，待拍卡消費時再計。"};
  const isIncoming=/你已收到|收到.*(?:款項|轉賬|轉帳|轉數快|過數|錢|回水|薪金|人工)|收咗|回水|已存入|已收款|已向你過數|向你過數|已過數給你|paid you|sent you|credited to your|incoming\s*fps|轉數快收款|出糧|薪金|月薪|salary|payroll/i.test(t)
    &&!/你已付款|你已向.{1,40}過數|過數[畀比給]|轉帳[畀比給]|轉賬[畀比給]|付款給|已支付|已轉賬|已轉帳|直接付款授權|you paid|you have paid|debited/i.test(t);
  if(isIncoming){
    const v=extractPayAmount(t,true);
    if(v){
      const isSalary=/出糧|薪金|月薪|人工|salary|payroll/i.test(t);
      const isPayMe=/PayMe|過數/i.test(t);
      const isFps=/轉數快|\bFPS\b|Faster Payment/i.test(t);
      let sender=isSalary?"出糧／薪金":((t.match(/(?:^|\n|交易\s+)([^\n。\-:：]{1,40}?)\s*(?:已向你過數|向你過數|已過數給你)/)||t.match(/收到\s*([^\n,，。()]{1,30}?)\s*(?:過數|轉賬|轉帳|轉數快|回水|付款)/)||t.match(/([A-Za-z0-9\u4e00-\u9fff &.'\-]{2,40}?)\s+(?:paid|sent)\s+you/i)||[])[1]||"").replace(/^(?:PayMe\s*by\s*HSBC|交易|通知|啱啱|剛剛|頭先)\s*/i,"").trim();
      const label=cleanPayMerchant(sender,isPayMe?"朋友過數":isFps?"轉數快收款":"收入／回水");
      return{amount:v,merchant:label,source:isSalary?"出糧入帳":isPayMe?"收款／回水":isFps?"轉數快收款":"收入入帳",kind:"income",raw:t};
    }
  }
  if(/AlipayHK|支付寶香港/i.test(t)){
    const v=extractPayAmount(t,true);
    if(v)return{amount:v,merchant:cleanPayMerchant((t.match(/通過\s*([^\n,，。()]{2,40}?)\s*授權/)||t.match(/向\s*([^\n,，。()]{2,40}?)\s*(?:支付|付款)/)||t.match(/商戶[名稱]*[：:\s]+([^\n,，。()]{2,40})/)||[])[1],"AlipayHK 消費"),source:"AlipayHK",kind:"expense",raw:t};
  }
  if(/PayMe/i.test(t)||/你已付款給|你已向.{1,40}過數/.test(t)){
    const v=extractPayAmount(t,true);
    if(v){
      const merch=((t.match(/你已向\s*([^\n。\-]{1,45}?)\s*過數/)||t.match(/你已(?:透過\s*PayMe\s*)?付款給\s*([^\n。\-]{1,50}?)(?:\s+via\s+PayMe|\s*[-。]|\n|$)/i)||[])[1]||"PayMe 消費").trim().replace(/\s*via\s*PayMe$/i,"");
      return{amount:v,merchant:cleanPayMerchant(merch,"PayMe 消費"),source:"PayMe",kind:"expense",raw:t};
    }
  }
  if(/八達通|Octopus/i.test(t)){
    const v=extractPayAmount(t,true);
    if(v)return{amount:v,merchant:cleanPayMerchant((t.match(/(?:於|在|商戶[：:\s]*|at\s+)([^\n,，。()]{2,40})/i)||[])[1],"八達通消費"),source:"八達通",kind:"expense",raw:t};
  }
  const bank=t.match(/(HSBC|滙豐|恒生|Hang Seng|中銀|BOCHK|渣打|SCB|Standard Chartered|Mox|ZA Bank|Citibank|花旗|DBS|星展|東亞|BEA|AE|Amex|FPS|轉數快)/i);
  const v=extractPayAmount(t,true);
  if(v){
    const isTransfer=/直接付款授權|轉賬|轉帳|過數|transfer|direct debit/i.test(t);
    const cleanedDesc=t.replace(/(?:啱啱|剛剛|頭先|今日|尋日|幫我|記低|記帳|入帳|洗咗|使咗|用咗|畀咗|比咗|買咗|食咗|飲咗|過數[畀比給]?|HKD|HK\$|港幣|\$|\d+(?:,\d+)*(?:\.\d+)?\s*(?:蚊|元|蚊雞)?)/gi," ").replace(/\s+/g," ").trim().slice(0,30);
    const merch=(t.match(/(?:受款人|收款人)[名稱戶口]*[：:\s]+([^\n。()]{1,45})/)||t.match(/(?:HKD|HK\$|港幣|\$)\s*[\d,.]+\s*至\s*([^\n。()]{1,45})/i)||t.match(/(?:商戶[名稱]*|payee|merchant)[：:\s]+([^\n。()]{1,45})/i)||t.match(/(?:at|to\s+)([A-Za-z0-9\u4e00-\u9fff &.'\-*/]{2,42})/i)||t.match(/(?:於|在)\s*(?!\d{4}[-/年])([A-Za-z0-9\u4e00-\u9fff &.'\-*/]{2,42})/i)||[])[1]||cleanedDesc||(bank?bank[1]+(isTransfer?" 轉賬":" 簽帳"):isTransfer?"過數／轉賬":"日常開支");
    return{amount:v,merchant:cleanPayMerchant(merch,"日常開支"),source:bank?bank[1]+(isTransfer?" 轉賬通知":" 通知"):"口語記帳",kind:"expense",raw:t};
  }
  return null}
function addDraft(text,silent){
  const p=parsePayment(text);
  if(!p){if(!silent)alert("認唔到金額，請貼完整付款通知。");return false}
  if(p.ignore){if(!silent)alert(p.ignoreReason||"呢筆屬內部轉帳或沒有收費，唔使記帳。");return false}
  const now=Date.now();
  const k=txnKind(p);
  const dup=[...drafts,...expenses].some(x=>x.amount===p.amount&&txnKind(x)===k&&x.merchant===p.merchant&&Math.abs(now-(x.at||0))<10*60*1000);
  drafts.unshift({...p,kind:k,id:now,at:now,status:p.refund?"退款待確認":dup?"疑似重複":k==="income"?"收入待確認":"待確認"});
  store.set("drafts",drafts);renderAll();
  if(dup&&!silent)alert("疑似重複：同一金額商戶短時間出現兩次，請確認先入帳。");
  return true}

/* ---- AI 同事長期記憶 ＋ 實時近況上下文 ---- */
function addAgentMemories(items,sourceName){
  if(!Array.isArray(items)||!items.length)return [];
  const added=[];
  const norm=s=>String(s||"").trim().toLowerCase().replace(/\s+/g,"");
  for(const raw of items){
    const txt=String(raw?.text||"").trim().slice(0,140);
    if(!txt)continue;
    const cat=String(raw?.category||"習慣").trim().slice(0,12)||"習慣";
    const key=norm(txt);
    const dupIdx=agentMemories.findIndex(m=>norm(m?.text)===key||(cat==="通勤"&&m?.category==="通勤"&&m?.source==="Nathan"&&sourceName==="Nathan"&&txt.slice(0,12)===String(m.text||"").slice(0,12)));
    const entry={id:`mem-${Date.now()}-${Math.random().toString(36).slice(2,6)}`,category:cat,text:txt,source:String(sourceName||"AI 同事").slice(0,24),updatedAt:todayKey()};
    if(dupIdx>=0){agentMemories.splice(dupIdx,1)}
    agentMemories.unshift(entry);
    added.push(entry);
  }
  if(added.length){
    agentMemories=agentMemories.slice(0,60);
    store.set("agentMemories",agentMemories);
  }
  return added;
}
function parseMonthlyBudget(){
  const direct=Number(String(pushPrefs?.monthlyBudget??memorySeed?.monthlyBudget??"").replace(/[^\d.]/g,""));
  if(Number.isFinite(direct)&&direct>=100)return Math.round(direct);
  // Legacy fallback: only parse memorySeed.budget if explicitly monthly (>= 3000) so "二人約 HK$500" never mis-triggers
  const raw=String(memorySeed?.budget||"").replace(/,/g,"");
  if(/月|每月|monthly/i.test(raw)){
    const matches=raw.match(/\d+(?:\.\d+)?/g)||[];
    for(const m of matches){
      const n=Number(m);
      if(Number.isFinite(n)&&n>=3000)return Math.round(n);
    }
  }
  return 0;
}
function getMonthlyBudgetStats(){
  const curMonth=hkMonthKey(Date.now());
  const cf=calcCashflow(expenses,curMonth);
  const budget=parseMonthlyBudget();
  return {month:curMonth,spend:Math.round((cf.expense||0)*100)/100,income:Math.round((cf.income||0)*100)/100,budget};
}
function buildAgentContext(){
  const parts=[];
  const today=todayKey();
  if(Array.isArray(commuteAlerts)&&commuteAlerts.length){
    parts.push("現有巴士自動提醒（可透過 id 直接修改或刪除）："+commuteAlerts.slice(0,6).map(a=>{
      const tt=a.tripType==="morning"?"上班出門":a.tripType==="evening"?"放工返屋企":a.tripType==="custom"?"自訂時段":(Number(String(a.offWorkTime||"17:30").slice(0,2))<12?"上班出門":"放工返屋企");
      const stM=String(a.offWorkTime||"17:30").split(":").map(Number);
      const tot=((stM[0]||0)*60+(stM[1]||0)+(Number(a.windowBeforeMin)||30))%1440;
      const endStr=`${String(Math.floor(tot/60)).padStart(2,"0")}:${String(tot%60).padStart(2,"0")}`;
      return `[id=${a.id}] ${a.label||"常搭巴士"}（${a.route} 往${a.destName||""}｜${a.stopName}｜用途：${tt}｜時段：${a.offWorkTime||"17:30"}–${endStr}｜每${a.notifyGapMin||10}分推｜步行${a.walkMinutes??6}分｜${a.enabled!==false?"啟用中":"已暫停"}）`;
    }).join("；"));
  }
  if(Array.isArray(calendarEvents)&&calendarEvents.length){
    const upcoming=calendarEvents.filter(e=>e?.date>=today).sort((a,b)=>`${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`)).slice(0,6);
    if(upcoming.length)parts.push("嚟緊日程（可透過 id 修改或刪除）："+upcoming.map(e=>`[id=${e.id}] ${e.date} ${e.time||""} ${e.title}${e.location?`（${e.location}）`:""}`).join("；"));
  }
  if(Array.isArray(holdings)&&holdings.length){
    parts.push("持股清單："+holdings.slice(0,8).map(h=>`${h.code||h.symbol||""}${h.name?`(${h.name})`:""}`).join("、"));
  }
  if(Array.isArray(watch)&&watch.length){
    parts.push("觀察名單："+watch.slice(0,8).map(w=>w.code).filter(Boolean).join("、"));
  }
  if(paperPortfolio&&Number(paperPortfolio.initialCash)>0){
    const pm=calcPaperMetrics(paperPortfolio);
    parts.push(`Evelyn 模擬倉：淨值 US$${pm.equity.toFixed(0)}（總回報 ${pm.retPct>=0?"+":""}${pm.retPct.toFixed(1)}%｜持倉 ${(paperPortfolio.positions||[]).length} 隻｜風格：${paperPortfolio.style||"平衡"}）`);
  }
  if(baziProfile&&baziProfile.birthDate){
    const ch=baziProfile.lastChart;
    parts.push(`Master Vance 八字檔案：出生 ${baziProfile.birthDate}${ch?.dayPillar?`（日柱 ${ch.dayPillar}・生肖${ch.zodiac||""}）`:""}`);
  }
  const hToday=healthLogs&&healthLogs[today];
  if(hToday&&(hToday.steps||hToday.weight||hToday.weightKg||fitness[today])){
    const wt=hToday.weightKg||hToday.weight;
    parts.push(`今日健康：${fitness[today]?"已運動打卡":"未打卡"}${hToday.steps?`，${hToday.steps}步`:""}${wt?`，體重${wt}kg`:""}`);
  }
  const hDays=[];
  for(let i=0;i<7;i++){
    const dIso=new Date(Date.now()+8*3600*1000-i*86400000).toISOString().slice(0,10);
    const hl=healthLogs&&healthLogs[dIso];
    if(hl&&(hl.steps||hl.sleepHours||hl.workoutMinutes||hl.weightKg||hl.weight||fitness[dIso])){
      hDays.push(`${dIso.slice(5)}(${fitness[dIso]?"已操":"未操"}${hl.steps?`,${hl.steps}步`:""}${hl.sleepHours?`,睡${hl.sleepHours}h`:""}${hl.workoutMinutes?`,${hl.workoutMinutes}分`:""})`);
    }
  }
  if(hDays.length)parts.push("近 7 日健康記錄："+hDays.join("；"));
  if(Array.isArray(episodes)&&episodes.length){
    parts.push("近期短劇／分鏡前文（Lucas 避免重複）："+episodes.slice(0,5).map(ep=>`「${String(ep?.title||"").slice(0,30)}」`).filter(Boolean).join("、"));
  }
  const bs=getMonthlyBudgetStats();
  if(bs.income||bs.expense||bs.spend||bs.budget){
    const net=bs.income-bs.spend;
    const budgetStr=bs.budget>0?`｜月預算 ${money(bs.budget)}（已用 ${Math.round((bs.spend/bs.budget)*100)}%）`:"";
    parts.push(`本月（${bs.month}）收支：收入 ${money(bs.income)}、開支 ${money(bs.spend)}、淨結餘 ${net>=0?"+":"-"}${money(Math.abs(net))}${budgetStr}`);
  }
  if(Array.isArray(expenses)&&expenses.length){
    parts.push("最近帳目（可透過 id 修改或刪除）："+expenses.slice(0,6).map(e=>`[id=${e.id}] ${hkDateIso(e.at)} ${txnKind(e)==="income"?"+":"-"}${money(e.amount)} ${e.merchant||""}`).join("；"));
  }
  const recent=tasks.slice(0,4).map(t=>`${byId(t.colleague)?.name||t.colleague}：「${String(t.text||"").slice(0,36)}」(${t.status})`);
  if(recent.length)parts.push("最近跨部門任務："+recent.join("；"));
  return parts.join("\n").slice(0,2800);
}

/* ---- 廣東話語音落 Order & 相片壓縮附件共用工具 ---- */
let _activeSpeechRec=null;
function bindVoiceDictation(btn,textarea,hintEl){
  if(!btn||!textarea)return;
  const SpeechRec=window.SpeechRecognition||window.webkitSpeechRecognition;
  let rec=null;
  let listening=false;
  let baseText="";
  const setHint=msg=>{if(hintEl)hintEl.textContent=msg||""};
  const stopRec=()=>{
    listening=false;
    btn.classList.remove("listening");
    btn.setAttribute("aria-pressed","false");
    try{rec?.stop()}catch{}
    if(_activeSpeechRec===rec)_activeSpeechRec=null;
  };
  btn.onclick=()=>{
    if(!SpeechRec){
      setHint("呢個瀏覽器暫未支援語音轉文字，可直接用鍵盤咪高峰語音輸入。");
      return;
    }
    if(listening){
      stopRec();
      setHint("");
      return;
    }
    try{_activeSpeechRec?.stop?.()}catch{}
    rec=new SpeechRec();
    rec.lang="zh-HK";
    rec.interimResults=true;
    rec.continuous=false;
    rec.maxAlternatives=1;
    baseText=(textarea.value||"").trim();
    listening=true;
    _activeSpeechRec=rec;
    btn.classList.add("listening");
    btn.setAttribute("aria-pressed","true");
    setHint("聽緊你講廣東話…講完自動停，或者再撳咪高峰停止");
    rec.onresult=e=>{
      let transcript="";
      for(let i=0;i<e.results.length;i++){
        transcript+=e.results[i][0]?.transcript||"";
      }
      const clean=transcript.trim();
      if(clean){
        textarea.value=baseText?(baseText+" "+clean):clean;
      }
    };
    rec.onerror=e=>{
      const code=e?.error||"";
      if(code==="not-allowed"||code==="service-not-allowed"){
        setHint("未獲咪高峰權限，請喺瀏覽器／系統設定允許 OneCorp 使用咪高峰。");
      }else if(code!=="aborted"&&code!=="no-speech"){
        setHint("語音辨識未能完成，請再撳咪高峰試一次。");
      }
      stopRec();
    };
    rec.onend=()=>{
      listening=false;
      btn.classList.remove("listening");
      btn.setAttribute("aria-pressed","false");
      if(_activeSpeechRec===rec)_activeSpeechRec=null;
      if(hintEl&&hintEl.textContent.startsWith("聽緊你講廣東話"))setHint("");
      textarea.focus();
    };
    try{
      rec.start();
    }catch{
      stopRec();
      setHint("無法啟動咪高峰，請再試一次。");
    }
  };
}
function compressChatImage(file){
  return new Promise((resolve,reject)=>{
    if(!file||!file.type||!file.type.startsWith("image/")){
      reject(new Error("請揀圖片檔案（JPG／PNG／WebP）"));
      return;
    }
    const reader=new FileReader();
    reader.onerror=()=>reject(new Error("讀取相片失敗"));
    reader.onload=()=>{
      const img=new Image();
      img.onerror=()=>reject(new Error("無法解析呢張相片"));
      img.onload=()=>{
        const maxDim=1280;
        let w=img.naturalWidth||img.width;
        let h=img.naturalHeight||img.height;
        if(w>maxDim||h>maxDim){
          const scale=maxDim/Math.max(w,h);
          w=Math.max(1,Math.round(w*scale));
          h=Math.max(1,Math.round(h*scale));
        }
        const cv=document.createElement("canvas");
        cv.width=w;cv.height=h;
        const ctx=cv.getContext("2d");
        ctx.drawImage(img,0,0,w,h);
        const fullDataUrl=cv.toDataURL("image/jpeg",0.82);
        const base64=fullDataUrl.replace(/^data:image\/jpeg;base64,/,"");

        // Compact 240px thumbnail for chatLog persistence (keeps localStorage & Firestore tiny)
        const tMax=240;
        let tw=w,th=h;
        if(tw>tMax||th>tMax){
          const ts=tMax/Math.max(tw,th);
          tw=Math.max(1,Math.round(tw*ts));
          th=Math.max(1,Math.round(th*ts));
        }
        const tcv=document.createElement("canvas");
        tcv.width=tw;tcv.height=th;
        tcv.getContext("2d").drawImage(img,0,0,tw,th);
        const thumbUrl=tcv.toDataURL("image/jpeg",0.72);

        resolve({
          mimeType:"image/jpeg",
          data:base64,
          thumbUrl,
          name:String(file.name||"相片.jpg").slice(0,40),
        });
      };
      img.src=String(reader.result||"");
    };
    reader.readAsDataURL(file);
  });
}
function bindImageAttach(btn,fileInput,previewEl,onChange){
  if(!btn||!fileInput||!previewEl)return{get:()=>null,clear:()=>{}};
  let current=null;
  const renderPrev=()=>{
    if(!current){
      previewEl.classList.remove("show");
      previewEl.innerHTML="";
      btn.classList.remove("has-file");
      return;
    }
    btn.classList.add("has-file");
    previewEl.classList.add("show");
    previewEl.innerHTML=`<img src="${esc(current.thumbUrl)}" alt="已附相片"><span class="composer-attach-meta">已附相片：${esc(current.name)}</span><button type="button" class="composer-attach-clear" aria-label="移除相片">✕</button>`;
    const clr=previewEl.querySelector(".composer-attach-clear");
    if(clr)clr.onclick=()=>{current=null;fileInput.value="";renderPrev();if(onChange)onChange(null)};
  };
  btn.onclick=()=>fileInput.click();
  fileInput.onchange=async()=>{
    const f=fileInput.files&&fileInput.files[0];
    if(!f)return;
    try{
      current=await compressChatImage(f);
      renderPrev();
      if(onChange)onChange(current);
    }catch(err){
      current=null;
      fileInput.value="";
      renderPrev();
      previewEl.classList.add("show");
      previewEl.innerHTML=`<span class="composer-attach-meta" style="color:#fca5a5">${esc(err?.message||"處理相片失敗")}</span>`;
    }
  };
  return{
    get:()=>current,
    clear:()=>{current=null;fileInput.value="";renderPrev();if(onChange)onChange(null)},
  };
}

/* ---- 後端喚醒（減低 Render 休眠導致 iOS Safari Load failed）---- */
let _lastWarmAt=0;
function warmBackend(force){
  const now=Date.now();
  if(!force&&now-_lastWarmAt<60000)return Promise.resolve();
  _lastWarmAt=now;
  return fetch("/healthz",{cache:"no-store"}).catch(()=>{});
}
warmBackend(true);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)warmBackend(false)});

/* ---- 共用：已發出提示、發送回執、防無限掛起 fetch ---- */
let _sentToastTimer=null;
function showSentToast(msg){
  if(!msg)return;
  let el=document.getElementById("onecorpSentToast");
  if(!el){
    el=document.createElement("div");
    el.id="onecorpSentToast";
    el.className="sent-toast";
    el.setAttribute("role","status");
    el.setAttribute("aria-live","polite");
    document.body.appendChild(el);
  }
  el.textContent=msg;
  el.classList.remove("show");
  void el.offsetWidth;
  el.classList.add("show");
  if(_sentToastTimer)clearTimeout(_sentToastTimer);
  _sentToastTimer=setTimeout(()=>{if(el.isConnected)el.classList.remove("show")},3200);
}
window.__onecorpToast=showSentToast;
function renderSentReceipt(container,targetName,text,hasImg,statusLabel){
  if(!container)return;
  const tStr=new Date().toLocaleTimeString("zh-HK",{hour:"2-digit",minute:"2-digit",hour12:false});
  const preview=String(text||"").trim()||(hasImg?"（已附上相片／截圖）":"");
  const st=statusLabel||`${targetName} 處理緊…`;
  container.innerHTML=`<div class="sent-receipt-box">
    <div class="sent-receipt-head">
      <span>✓ 已發出給 ${esc(targetName)} · ${esc(tStr)}</span>
      <span class="sent-receipt-status"><i class="sent-receipt-dot"></i>${esc(st)}</span>
    </div>
    <div class="sent-receipt-text">${esc(preview.slice(0,180))}${preview.length>180?"…":""}</div>
  </div>`;
}
async function fetchWithTimeout(url,opts,timeoutMs=45000){
  const ctrl=typeof AbortController==="function"?new AbortController():null;
  const timer=ctrl?setTimeout(()=>ctrl.abort(),timeoutMs):null;
  try{
    return await fetch(url,Object.assign({},opts||{},{signal:ctrl?ctrl.signal:undefined}));
  }catch(e){
    if(e?.name==="AbortError")throw new Error("請求逾時，後端處理較耐或連線不穩，請稍後再試。");
    throw e;
  }finally{
    if(timer)clearTimeout(timer);
  }
}

/* ---- Gemini 後端（只經 endpoint，key 唔入前端）---- */
/* GPS flow (logic only, no UI/layout change): for a transport query with
   no explicit origin landmark, first ask the browser for location
   (navigator.geolocation; only works in the standalone web app over HTTPS,
   not inside an embedded frame). Coordinates are used once to find the
   nearest correct-direction official stop, are never cached/stored here,
   and are not sent anywhere except OneCorp's own backend for that lookup.
   If permission is denied/unavailable, return null and Nathan asks for a
   landmark instead. This is NOT reading location from Google Maps. */
async function getOptionalUserCoords(promptText){
  const text=String(promptText||"");
  const isTransport=/定位|附近|最近|邊個站|邊度上車|行去邊|巴士|班次|車站|幾時有車|到站|搭\s*[A-Za-z]{0,2}\d{1,3}/.test(text);
  if(!isTransport)return null;
  // Explicit origin landmark already given (e.g. 喺中環交易廣場搭961):
  // use that landmark, do not override it with current GPS.
  if(/(?:喺|在|由|從)\s*[^\s，。,.？?！!]{2,14}?(?:搭|上車|出發|附近|一帶)/.test(text)&&!/定位|附近|最近/.test(text))return null;
  if(!navigator?.geolocation?.getCurrentPosition)return null;
  return new Promise(resolve=>{
    let done=false;
    const finish=val=>{if(!done){done=true;resolve(val)}};
    const t=setTimeout(()=>finish(null),3500);
    try{
      navigator.geolocation.getCurrentPosition(
        pos=>{
          clearTimeout(t);
          if(pos?.coords&&Number.isFinite(pos.coords.latitude)&&Number.isFinite(pos.coords.longitude)){
            finish({lat:pos.coords.latitude,lng:pos.coords.longitude});
          }else finish(null);
        },
        ()=>{clearTimeout(t);finish(null)},
        {enableHighAccuracy:false,timeout:3200,maximumAge:0}
      );
    }catch{clearTimeout(t);finish(null)}
  });
}
async function askGemini(colleague,prompt,viaSophie,imageAttachment,opts){
  const ep=window.ONECORP_CONFIG?.geminiEndpoint;if(!ep)return null;
  const userCoords=await getOptionalUserCoords(prompt);
  const clientRequestId=(opts&&opts.clientRequestId)||(`req-${Date.now()}-${Math.random().toString(36).slice(2,7)}`);
  const clientState={
    drafts:(drafts||[]).slice(0,120),
    expenses:(expenses||[]).slice(0,250),
    watch:(watch||[]).slice(0,60),
    holdings:(holdings||[]).slice(0,60),
    paperPortfolio:paperPortfolio||null,
    budgetLimit:getMonthlyBudgetStats()?.budget||0,
    commuteAlerts:(commuteAlerts||[]).slice(0,20),
    calendarEvents:(calendarEvents||[]).slice(-100),
    healthLogs:healthLogs||{},
    fitness:fitness||{},
    baziProfile:baziProfile||{},
    episodes:(episodes||[]).slice(0,30),
    pushPrefs:pushPrefs||{},
  };
  const bodyObj={colleague:colleague.id,role:colleague.role,prompt,viaSophie:Boolean(viaSophie),todayIso:todayKey(),memory:memorySeed,agentMemories:agentMemories.slice(0,40),context:buildAgentContext(),commuteAlerts:(commuteAlerts||[]).slice(0,20),calendarEvents:(calendarEvents||[]).slice(-60),baziBirthDate:baziProfile?.birthDate||"",baziBirthHour:baziProfile?.birthHour!==""&&baziProfile?.birthHour!==undefined?Number(baziProfile.birthHour):null,clientState,clientRequestId};
  if(userCoords&&Number.isFinite(userCoords.lat)&&Number.isFinite(userCoords.lng)){
    bodyObj.userLat=userCoords.lat;
    bodyObj.userLng=userCoords.lng;
  }
  if(opts&&Array.isArray(opts.relayColleagues)&&opts.relayColleagues.length){
    bodyObj.relayColleagues=opts.relayColleagues;
  }
  if(opts&&opts.enableHandoff===false){
    bodyObj.enableHandoff=false;
  }
  if(imageAttachment&&imageAttachment.data){
    bodyObj.image={mimeType:imageAttachment.mimeType||"image/jpeg",data:imageAttachment.data};
  }
  const payload=JSON.stringify(bodyObj);
  let lastErr=null;
  for(let attempt=0;attempt<2;attempt++){
    const headers={"Content-Type":"application/json"};
    if(typeof window.__onecorpIdToken!=="function"){
      const waitEnd=Date.now()+2400;
      while(typeof window.__onecorpIdToken!=="function"&&Date.now()<waitEnd){
        await new Promise(res=>setTimeout(res,150));
      }
    }
    if(window.__onecorpIdToken){
      try{
        const tok=await window.__onecorpIdToken(attempt>0);
        if(tok)headers.Authorization="Bearer "+tok;
      }catch{}
    }
    const ctrl=typeof AbortController==="function"?new AbortController():null;
    const timer=ctrl?setTimeout(()=>ctrl.abort(),35000):null;
    try{
      const r=await fetch(ep,{method:"POST",headers,body:payload,signal:ctrl?ctrl.signal:undefined});
      if(timer)clearTimeout(timer);
      const data=await r.json().catch(()=>({}));
      if(!r.ok){
        if((r.status===502||r.status===503||r.status===401)&&attempt===0){
          lastErr=new Error(data.error||("HTTP "+r.status));
          await warmBackend(true);
          await new Promise(res=>setTimeout(res,900));
          continue;
        }
        const err=new Error(data.error||("Gemini endpoint "+r.status));err.status=r.status;throw err;
      }
      return {
        text:data.text||"",
        learnedMemories:Array.isArray(data.learnedMemories)?data.learnedMemories:[],
        routedColleague:data.routedColleague||null,
        needsApproval:typeof data.needsApproval==="boolean"?data.needsApproval:null,
        actions:Array.isArray(data.actions)?data.actions:[],
        receipts:Array.isArray(data.receipts)?data.receipts:[],
        diagrams:Array.isArray(data.diagrams)?data.diagrams:[],
        statePatch:data.statePatch&&typeof data.statePatch==="object"?data.statePatch:null,
        collaborationTrace:Array.isArray(data.collaborationTrace)?data.collaborationTrace:[],
        taskState:data.taskState||"done",
        handoffLog:Array.isArray(data.handoffLog)?data.handoffLog:[],
        handoffActivity:data.handoffActivity||null,
      };
    }catch(e){
      if(timer)clearTimeout(timer);
      const msg=String(e?.message||"");
      const isAbort=e?.name==="AbortError";
      const isNetFail=/load failed|failed to fetch|networkerror|network request failed/i.test(msg);
      if(isNetFail&&attempt===0){
        lastErr=e;
        await warmBackend(true);
        await new Promise(res=>setTimeout(res,1200));
        continue;
      }
      if(isAbort||isNetFail){
        const friendly=new Error("連線逾時或後端剛喚醒中，請確認 4G／Wi-Fi 後等幾秒再試。");
        friendly.cause=e;
        throw friendly;
      }
      throw e;
    }
  }
  throw lastErr||new Error("連線失敗，請稍後再試。");
}
function assign(text){
  const low=String(text||"").toLowerCase();
  if(/(\d+(?:\.\d+)?\s*(?:蚊|元|港幣|hkd)|\$\s*\d)/i.test(low)&&/收|過數|回水|洗咗|使咗|買咗|食咗|飲咗|畀咗|比咗|付|出糧|記帳|入帳|開支|收入|夾錢|夾返|payme|alipay|八達通|轉帳|轉賬|fps/i.test(low))return byId("marcus");
  if(/巴士|班次|幾時有車|下一班|九巴|城巴|小巴|查車|港鐵|地鐵|搭車|過海|上巴士|上車|到站|兆麟/.test(low))return byId("nathan");
  if(/運程|算命|八字|風水|吉時|流日|生肖/.test(low))return byId("vance");
  if(/股票|買賣|投資|盯盤|解套|大市|美股|新聞|輝達|蘋果|特斯拉|nvda|tsla|aapl|msft|googl|qqq|spy/i.test(low))return byId("evelyn");
  if(/壓力|唔開心|失眠|焦慮|好煩|傾心事|情緒|瞓唔著/.test(low))return byId("harrison");
  if(/轉工|面試|履歷|\bcv\b|人工|升職|見工/i.test(low))return byId("victoria");
  if(/跑步|健身|做gym|減肥|體重|步數|打卡|運動|上磅/i.test(low))return byId("ryan");
  if(/劇本|分鏡|拍片|短劇|flow/i.test(low))return byId("lucas");
  if(/睇書|摘要|pdf|解釋|學習|讀書/i.test(low))return byId("alan");
  let best=null,score=0;
  for(const c of COLLEAGUES){const s=c.keys.filter(k=>low.includes(k)).length;if(s>score){score=s;best=c}}
  return best||byId("claire")}
function relayFor(c,text){
  const t=String(text||"");
  if(c.id==="evelyn")return["marcus","claire"];
  if(c.id==="marcus")return/股|解套|投資|倉位/.test(t)?["evelyn","claire"]:[];
  if(c.id==="claire")return/餐廳|行程|交通|去/.test(t)?["marcus","nathan"]:[];
  if(c.id==="nathan")return["claire"];
  if(c.id==="alan")return[];
  if(c.id==="vance")return[];
  if(c.id==="lucas")return[];
  if(c.id==="victoria")return["claire"];
  if(c.id==="harrison")return[];
  if(c.id==="ryan")return[];
  if(c.id==="sophie")return["claire"];
  return[]}
function isRedLineTask(c,text){
  const t=String(text||"");
  if(/模擬|paper|虛擬倉|自動交易|盤前|盤後|夜盤/i.test(t))return false;
  if(c?.id==="evelyn"&&/買入|賣出|加注|溝貨|止蝕|清倉|買|賣|落盤|買咩股/.test(t))return true;
  if(/訂位|訂座|book\s*位|幫我訂|訂車|落單|買入|賣出|加注|轉出大額|匯款/.test(t))return true;
  return false;
}
const UI_SVG_PATHS={
  target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/>',
  compass:'<circle cx="12" cy="12" r="9"/><polygon points="16 8 14 14 8 16 10 10 16 8"/>',
  spark:'<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/><path d="M19 3v3M20.5 4.5h-3"/>',
  briefcase:'<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M3 12h18"/>',
  wallet:'<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M16 12h5v3h-5a1.5 1.5 0 0 1 0-3z"/><path d="M3 9h15"/>',
  heart:'<path d="M12 20.5C7 16.5 3.5 13.3 3.5 9.6 3.5 6.8 5.6 5 8 5c1.7 0 3.2.9 4 2.3C12.8 5.9 14.3 5 16 5c2.4 0 4.5 1.8 4.5 4.6 0 3.7-3.5 6.9-8.5 10.9z"/>',
  heartFill:'<path d="M12 20.5C7 16.5 3.5 13.3 3.5 9.6 3.5 6.8 5.6 5 8 5c1.7 0 3.2.9 4 2.3C12.8 5.9 14.3 5 16 5c2.4 0 4.5 1.8 4.5 4.6 0 3.7-3.5 6.9-8.5 10.9z" fill="currentColor"/>',
  play:'<polygon points="7 5 19 12 7 19 7 5" fill="currentColor" stroke="none"/>',
  activity:'<polyline points="22 12 18 12 15 20 9 4 6 12 2 12"/>',
  bulb:'<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.7.5 1 1.2 1 2.1h5c0-.9.3-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
  trend:'<polyline points="3 17 9 11 13 15 21 7"/><polyline points="15 7 21 7 21 13"/>',
  alert:'<path d="M10.3 3.9L2.5 18a2 2 0 0 0 1.7 3h15.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><line x1="12" y1="9" x2="12" y2="13"/><circle cx="12" cy="17" r=".8" fill="currentColor" stroke="none"/>',
  news:'<rect x="3" y="4" width="18" height="16" rx="2"/><line x1="7" y1="9" x2="17" y2="9"/><line x1="7" y1="13" x2="13" y2="13"/><line x1="7" y1="17" x2="11" y2="17"/>',
  bus:'<rect x="4" y="4" width="16" height="13" rx="3"/><line x1="4" y1="11" x2="20" y2="11"/><circle cx="8" cy="14" r="1" fill="currentColor" stroke="none"/><circle cx="16" cy="14" r="1" fill="currentColor" stroke="none"/><path d="M6 17v2M18 17v2"/>',
  utensils:'<path d="M6 3v8M9 3v8M7.5 11v10M15 3v7a2 2 0 0 0 2 2h1v9M18 3v9"/>',
  book:'<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22V5.5z"/><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>',
  film:'<rect x="3" y="5" width="18" height="14" rx="2"/><line x1="7" y1="5" x2="7" y2="19"/><line x1="17" y1="5" x2="17" y2="19"/><line x1="3" y1="12" x2="21" y2="12"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><line x1="16" y1="3" x2="16" y2="7"/><line x1="8" y1="3" x2="8" y2="7"/><line x1="3" y1="10" x2="21" y2="10"/>',
  check:'<circle cx="12" cy="12" r="9"/><polyline points="8.5 12.5 11 15 16 9.5"/>',
  ban:'<circle cx="12" cy="12" r="9"/><line x1="5.6" y1="5.6" x2="18.4" y2="18.4"/>',
  clock:'<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/>',
  bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M10.3 21a2 2 0 0 0 3.4 0"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  sunset:'<path d="M17 16a5 5 0 0 0-10 0"/><line x1="12" y1="7" x2="12" y2="4"/><line x1="4.2" y1="10.2" x2="5.6" y2="11.6"/><line x1="19.8" y1="10.2" x2="18.4" y2="11.6"/><line x1="3" y1="16" x2="21" y2="16"/><line x1="6" y1="20" x2="18" y2="20"/>',
  moon:'<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  pause:'<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>',
  palette:'<path d="M12 3a9 9 0 1 0 0 18h1.5a2.5 2.5 0 0 0 0-5H13a1.5 1.5 0 0 1 0-3h4a4 4 0 0 0 4-4c0-3.3-4-6-9-6z"/><circle cx="7.5" cy="10.5" r=".9" fill="currentColor" stroke="none"/><circle cx="10.5" cy="7.5" r=".9" fill="currentColor" stroke="none"/><circle cx="15" cy="7.5" r=".9" fill="currentColor" stroke="none"/>',
  hash:'<line x1="4" y1="9" x2="20" y2="9"/><line x1="4" y1="15" x2="20" y2="15"/><line x1="10" y1="3" x2="8" y2="21"/><line x1="16" y1="3" x2="14" y2="21"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  users:'<circle cx="9" cy="8" r="3.5"/><path d="M3 19a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14a4.5 4.5 0 0 1 4 4.5"/>',
  sliders:'<line x1="4" y1="6" x2="20" y2="6"/><circle cx="9" cy="6" r="2"/><line x1="4" y1="12" x2="20" y2="12"/><circle cx="15" cy="12" r="2"/><line x1="4" y1="18" x2="20" y2="18"/><circle cx="11" cy="18" r="2"/>',
  zap:'<polygon points="13 2 4 14 11 14 10 22 20 10 13 10 13 2"/>',
  refresh:'<path d="M20 11a8 8 0 1 0-2.3 5.7"/><polyline points="20 4 20 11 13 11"/>',
  trophy:'<path d="M8 21h8M12 17v4"/><path d="M7 4h10v6a5 5 0 0 1-10 0V4z"/><path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3"/>',
  search:'<circle cx="11" cy="11" r="7"/><line x1="20" y1="20" x2="16.2" y2="16.2"/>',
  radio:'<circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/><path d="M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.5 5.5a9.2 9.2 0 0 0 0 13M18.5 5.5a9.2 9.2 0 0 1 0 13"/>',
  mic:'<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><line x1="12" y1="18" x2="12" y2="21"/><line x1="9" y1="21" x2="15" y2="21"/>',
  camera:'<path d="M4 8h3l1.5-2h7L17 8h3a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 20 20H4a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 4 8z"/><circle cx="12" cy="14" r="3.2"/>',
  chat:'<path d="M4 5h16a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 20 17H9l-5 4v-4H4a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 4 5z"/>',
  list:'<line x1="8" y1="6" x2="20" y2="6"/><line x1="8" y1="12" x2="20" y2="12"/><line x1="8" y1="18" x2="20" y2="18"/><circle cx="4.5" cy="6" r="1" fill="currentColor" stroke="none"/><circle cx="4.5" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="4.5" cy="18" r="1" fill="currentColor" stroke="none"/>',
  share:'<path d="M12 3v12"/><polyline points="8 7 12 3 16 7"/><path d="M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/>',
  trash:'<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
  link:'<path d="M10 13a5 5 0 0 0 7.1 0l2.1-2.1a5 5 0 0 0-7.1-7.1L10.5 5.4"/><path d="M14 11a5 5 0 0 0-7.1 0L4.8 13.1a5 5 0 0 0 7.1 7.1l1.6-1.6"/>',
  shuffle:'<polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/>',
  layers:'<polygon points="12 3 2 8.5 12 14 22 8.5 12 3"/><polyline points="2 13.5 12 19 22 13.5"/>',
  cpu:'<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9.5" y="9.5" width="5" height="5" rx=".5"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
  tag:'<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="8" cy="8" r="1.2" fill="currentColor" stroke="none"/>',
  pin:'<circle cx="12" cy="10" r="3"/><path d="M12 2a8 8 0 0 0-8 8c0 5.5 8 12 8 12s8-6.5 8-12a8 8 0 0 0-8-8z"/>',
  bar:'<line x1="6" y1="20" x2="6" y2="12"/><line x1="12" y1="20" x2="12" y2="6"/><line x1="18" y1="20" x2="18" y2="9"/>',
  mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><polyline points="3 7 12 13 21 7"/>',
};
function uiIcon(name,cls=""){
  const p=UI_SVG_PATHS[name]||UI_SVG_PATHS.pin;
  return`<svg class="ui-ic${cls?" "+cls:""}" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
}
function topicVisualMeta(raw){
  const s=String(raw||"");
  if(/結論|總結|摘要|核心/.test(s))return{icon:"target",tone:"teal"};
  if(/八字|命盤|四柱|命局|日主|五行|干支/.test(s))return{icon:"compass",tone:"gold"};
  if(/宜忌|今日宜|吉時|開運|幸運/.test(s))return{icon:"spark",tone:"gold"};
  if(/事業|工作|職場|面試|履歷|策略|規劃|進度/.test(s))return{icon:"briefcase",tone:"sky"};
  if(/財運|財務|開支|帳目|入帳|預算|金額|收支/.test(s))return{icon:"wallet",tone:"gold"};
  if(/人緣|感情|桃花|溝通|團隊|社交/.test(s))return{icon:"heart",tone:"rose"};
  if(/健康|心境|養生|睡眠|運動|健身|打卡|減壓|情緒/.test(s))return{icon:"activity",tone:"teal"};
  if(/提點|貼士|建議|行動|下一步|流年/.test(s))return{icon:"bulb",tone:"gold"};
  if(/股票|股市|投資|模擬|持股|報價|策略|買賣|倉位|盤前|盤後|夜盤/.test(s))return{icon:"trend",tone:"teal"};
  if(/風險|止蝕|注意|紅線|警告|忌/.test(s))return{icon:"alert",tone:"rose"};
  if(/新聞|頭條|資訊|快訊/.test(s))return{icon:"news",tone:"sky"};
  if(/巴士|交通|班次|路線|港鐵|上車/.test(s))return{icon:"bus",tone:"sky"};
  if(/餐廳|美食|晚餐|午飯|訂位/.test(s))return{icon:"utensils",tone:"gold"};
  if(/書|閱讀|學習|金句|章節/.test(s))return{icon:"book",tone:"sky"};
  if(/劇本|分鏡|鏡頭|短劇|flow/i.test(s))return{icon:"film",tone:"rose"};
  if(/行事曆|行程|提醒|排程|時間/.test(s))return{icon:"calendar",tone:"teal"};
  return{icon:"pin",tone:"teal"};
}
function splitInlineSections(raw){
  return String(raw||"")
    .replace(/\r\n?/g,"\n")
    .replace(/([^\n])(【[^】]{1,28}】)/g,"$1\n$2")
    .replace(/([^\n])(結論先行[：:])/g,"$1\n$2")
    .replace(/\n{3,}/g,"\n\n")
    .trim();
}
function renderYiJiPairHtml(text){
  const m=String(text||"").match(/宜[：:]\s*([^｜|\n]+)[｜|\n]+\s*忌[：:]\s*([^\n]+)/);
  if(!m)return"";
  return`<div class="vis-yiji-grid">
    <div class="vis-yiji-pill good"><small>${uiIcon("check")}今日宜</small><b>${esc(m[1].trim())}</b></div>
    <div class="vis-yiji-pill bad"><small>${uiIcon("ban")}今日忌</small><b>${esc(m[2].trim())}</b></div>
  </div>`;
}
function fmtRichText(raw){
  const safe=esc(splitInlineSections(raw));
  return safe
    .replace(/\*\*([^*\n]+?)\*\*/g,"<strong>$1</strong>")
    .replace(/(^|\n)[ \t]*#{1,4}[ \t]+([^\n]+)/g,"$1<strong>$2</strong>")
    .replace(/(^|\n)[ \t]*[*\-•][ \t]+/g,"$1• ")
    .replace(/\*\*/g,"")
    .replace(/\n/g,"<br>");
}
function fmtVisualBlocks(raw){
  const norm=splitInlineSections(raw);
  if(!norm)return"";
  const lines=norm.split("\n").map(s=>s.trim()).filter(Boolean);
  const hasSec=lines.some(l=>/^【[^】]{1,28}】/.test(l))||lines.length>=4;
  if(!hasSec)return fmtRichText(norm);
  const blocks=[];
  let cur=null;
  const flush=()=>{if(cur&&(cur.title||cur.lines.length))blocks.push(cur);cur=null};
  for(const ln of lines){
    const secM=ln.match(/^【([^】]{1,28})】\s*(.*)$/);
    if(secM){
      flush();
      cur={title:secM[1].trim(),lines:secM[2].trim()?[secM[2].trim()]:[]};
    }else if(/^結論先行[：:]/.test(ln)){
      flush();
      cur={title:"結論先行",lines:[ln.replace(/^結論先行[：:\s]*/,"").trim()]};
    }else if(cur){
      cur.lines.push(ln);
    }else{
      cur={title:"重點摘要",lines:[ln]};
    }
  }
  flush();
  return`<div class="vis-sec-list">${blocks.map(b=>{
    const meta=topicVisualMeta(b.title+" "+(b.lines[0]||""));
    const joined=b.lines.join("\n");
    const yiji=renderYiJiPairHtml(joined);
    const bodyHtml=yiji||fmtRichText(joined);
    return`<div class="vis-sec-card ${meta.tone}">
      <div class="vis-sec-head"><span class="vis-icon-badge">${uiIcon(meta.icon)}</span><span>${esc(b.title)}</span></div>
      <div class="vis-sec-body">${bodyHtml}</div>
    </div>`;
  }).join("")}</div>`;
}
function executeAgentActions(actions,rawText,colleagueId,viaSophie){
  const notes=[];
  let actionType=null;
  let busLookup=null;
  let pushSetup=null;
  let hasLedger=false;
  let addedExpense=false;
  for(const act of (actions||[])){
    if(!act||typeof act!=="object")continue;
    if(act.type==="ledger"&&Number(act.amount)>0){
      hasLedger=true;
      actionType="ledger";
      const k=act.kind==="income"?"income":"expense";
      if(k==="expense")addedExpense=true;
      const ts=act.date&&act.date!==todayKey()?hkDateToTs(act.date,Date.now()):Date.now();
      const item={
        id:Date.now()+Math.floor(Math.random()*999),
        amount:Math.round(Number(act.amount)*100)/100,
        merchant:String(act.merchant||"對話記帳").slice(0,60),
        source:viaSophie?"Sophie → Marcus 對話記帳":"Marcus 對話記帳",
        kind:k,
        at:ts,
        status:"已入帳",
      };
      expenses.unshift(item);
      expenses.sort((a,b)=>(b.at||0)-(a.at||0));
      store.set("expenses",expenses);
      notes.push(`已入帳：${k==="income"?"+":"-"}${money(item.amount)}「${item.merchant}」（可隨時去 Marcus 帳本改／刪）`);
    }else if(act.type==="ledger_update"){
      hasLedger=true;
      actionType=actionType||"ledger";
      const tid=String(act.targetId||"").trim();
      const mMerch=String(act.matchMerchant||"").trim().toLowerCase();
      let idx=tid?expenses.findIndex(e=>e&&String(e.id)===tid):-1;
      if(idx<0&&mMerch)idx=expenses.findIndex(e=>e&&String(e.merchant||"").toLowerCase().includes(mMerch));
      if(idx<0&&expenses.length)idx=0;
      if(idx>=0){
        const cur=expenses[idx];
        const upd={
          ...cur,
          ...(Number(act.amount)>0?{amount:Math.round(Number(act.amount)*100)/100}:{}),
          ...(act.merchant?{merchant:String(act.merchant).slice(0,60)}:{}),
          ...(act.kind==="income"||act.kind==="expense"?{kind:act.kind}:{}),
          ...(act.date&&/^\d{4}-\d{2}-\d{2}$/.test(act.date)?{at:hkDateToTs(act.date,cur.at)}:{}),
        };
        expenses[idx]=upd;
        expenses.sort((a,b)=>(b.at||0)-(a.at||0));
        store.set("expenses",expenses);
        window.OneCorpFeatures?.syncRemindersToServer?.().catch(()=>{});
        notes.push(`Marcus 已更正帳目：${txnKind(upd)==="income"?"+":"-"}${money(upd.amount)}「${upd.merchant}」✓`);
      }
    }else if(act.type==="ledger_delete"){
      hasLedger=true;
      actionType=actionType||"ledger";
      const tid=String(act.targetId||"").trim();
      const mMerch=String(act.matchMerchant||"").trim().toLowerCase();
      let idx=tid?expenses.findIndex(e=>e&&String(e.id)===tid):-1;
      if(idx<0&&mMerch)idx=expenses.findIndex(e=>e&&String(e.merchant||"").toLowerCase().includes(mMerch));
      if(idx>=0){
        const removed=expenses.splice(idx,1)[0];
        store.set("expenses",expenses);
        window.OneCorpFeatures?.syncRemindersToServer?.().catch(()=>{});
        notes.push(`Marcus 已刪除帳目：${money(removed.amount)}「${removed.merchant}」✓`);
      }
    }else if(act.type==="watch_add"&&Array.isArray(act.symbols)){
      actionType=actionType||"watch";
      const added=[];
      for(const sym of act.symbols){
        const code=String(sym||"").trim().toUpperCase();
        if(!code||watch.some(w=>String(w.code||"").toUpperCase()===code))continue;
        watch.unshift({code,price:"",at:""});
        added.push(code);
      }
      if(added.length){
        store.set("watch",watch);
        window.OneCorpFeatures?.syncRemindersToServer?.().catch(()=>{});
        syncEvelynLive({autoTradeIfDue:false,silent:true}).catch(()=>{});
        notes.push(`Evelyn 已加入關注名單：${added.join("、")} ✓`);
      }
    }else if(act.type==="watch_remove"&&Array.isArray(act.symbols)){
      actionType=actionType||"watch";
      const remSet=new Set(act.symbols.map(s=>String(s||"").trim().toUpperCase()));
      const before=watch.length;
      watch=watch.filter(w=>!remSet.has(String(w.code||"").trim().toUpperCase()));
      if(watch.length!==before){
        store.set("watch",watch);
        window.OneCorpFeatures?.syncRemindersToServer?.().catch(()=>{});
        notes.push(`Evelyn 已從關注名單移除：${Array.from(remSet).join("、")} ✓`);
      }
    }else if(act.type==="holding_add"&&act.symbol){
      actionType=actionType||"watch";
      const code=String(act.symbol).trim().toUpperCase();
      const idx=holdings.findIndex(h=>String(h.code||h.symbol||"").toUpperCase()===code);
      if(idx>=0){
        const cur=holdings[idx];
        holdings[idx]={
          ...cur,
          ...(Number(act.shares)>0?{shares:Number(act.shares)}:{}),
          ...(Number(act.avgCost)>0?{avgCost:Number(act.avgCost)}:{}),
          ...(Number(act.alertTarget)>0?{alertTarget:Number(act.alertTarget)}:{}),
          ...(Number(act.alertStop)>0?{alertStop:Number(act.alertStop)}:{}),
        };
      }else{
        holdings.unshift({
          id:"h-"+Date.now(),
          code,
          symbol:code,
          name:code,
          currency:act.currency||"USD",
          shares:Number(act.shares)||1,
          avgCost:Number(act.avgCost)||0,
          alertTarget:Number(act.alertTarget)||null,
          alertStop:Number(act.alertStop)||null,
        });
      }
      store.set("holdings",holdings);
      window.OneCorpFeatures?.syncRemindersToServer?.().catch(()=>{});
      notes.push(`Evelyn 已更新真實持股追蹤：${code}${act.shares?` × ${act.shares} 股`:""}${act.avgCost?`（均價 $${act.avgCost}）`:""} ✓`);
    }else if(act.type==="holding_delete"&&act.symbol){
      actionType=actionType||"watch";
      const code=String(act.symbol).trim().toUpperCase();
      const before=holdings.length;
      holdings=holdings.filter(h=>String(h.code||h.symbol||"").toUpperCase()!==code);
      if(holdings.length!==before){
        store.set("holdings",holdings);
        window.OneCorpFeatures?.syncRemindersToServer?.().catch(()=>{});
        notes.push(`Evelyn 已從解套追蹤移除：${code} ✓`);
      }
    }else if(act.type==="paper_config"){
      actionType=actionType||"watch";
      const prev=paperPortfolio||defaultPaperPortfolio();
      let forceReset=false;
      const resetNow=Date.now();
      if(Number(act.initialCash)>=100&&!(Number(prev.initialCash)>0)){
        paperPortfolio={...defaultPaperPortfolio(),enabled:act.enabled!==false,extendedHours:act.extendedHours!==false,style:act.style||prev.style||"短線",initialCash:act.initialCash,cash:act.initialCash,dailyHistory:[{date:todayKey(),equity:act.initialCash}],lastRunDate:todayKey(),lastRunAt:new Date(resetNow).toLocaleString("zh-HK"),lastRunMs:resetNow};
        forceReset=true;
      }else{
        const isCashReset=Number(act.initialCash)>=100&&act.initialCash!==prev.initialCash;
        paperPortfolio={
          ...prev,
          ...(typeof act.enabled==="boolean"?{enabled:act.enabled}:{}),
          ...(typeof act.extendedHours==="boolean"?{extendedHours:act.extendedHours}:{}),
          ...(act.style?{style:act.style}:{}),
          ...(isCashReset?{initialCash:act.initialCash,cash:act.initialCash,positions:[],trades:[],dailyHistory:[{date:todayKey(),equity:act.initialCash}],lastRunDate:todayKey(),lastRunAt:new Date(resetNow).toLocaleString("zh-HK"),lastRunMs:resetNow}:{}),
        };
        if(isCashReset)forceReset=true;
      }
      if(forceReset)evResetEpoch++;
      store.set("paperPortfolio",paperPortfolio);
      window.OneCorpFeatures?.syncRemindersToServer?.({forceResetPaper:forceReset}).catch(()=>{});
      syncEvelynLive({autoTradeIfDue:Boolean(paperPortfolio.enabled||act.runNow),forceRunNow:Boolean(act.runNow),forceResetPaper:forceReset,silent:!act.runNow}).catch(()=>{});
      const bits=[];
      if(typeof act.enabled==="boolean")bits.push(act.enabled?"已開啟全自動交易":"已暫停自動交易");
      if(typeof act.extendedHours==="boolean")bits.push(act.extendedHours?"已開24/5延長時段":"只限正盤");
      if(act.style)bits.push(`風格：${act.style}`);
      if(act.initialCash)bits.push(`本金 US$${fmtNum(act.initialCash,0)}`);
      if(act.runNow)bits.push("已觸發即時評估");
      notes.push(`Evelyn 已更新模擬倉設定：${bits.join(" · ")} ✓`);
    }else if(act.type==="bazi_profile_update"){
      actionType=actionType||"bazi";
      baziProfile={
        ...(baziProfile||defaultBaziProfile()),
        ...(act.birthDate?{birthDate:act.birthDate}:{}),
        ...(Number.isInteger(act.birthHour)?{birthHour:String(act.birthHour)}:{}),
        ...(act.gender?{gender:act.gender}:{}),
      };
      store.set("baziProfile",baziProfile);
      notes.push(`Master Vance 已儲存你的八字檔案（${baziProfile.birthDate||""} ${baziProfile.gender||""}命）✓`);
    }else if(act.type==="episode_create"&&act.title){
      actionType=actionType||"drama";
      const ep={
        id:Date.now(),
        title:String(act.title).slice(0,80),
        logline:String(act.logline||"").slice(0,260),
        style:String(act.style||"電影感").slice(0,40),
        totalDuration:"60s",
        scenes:String(act.scenes||"").slice(0,600),
      };
      episodes=[ep,...(Array.isArray(episodes)?episodes:[])].slice(0,40);
      store.set("episodes",episodes);
      notes.push(`Lucas 已將新劇本「${ep.title}」存入短片分鏡庫 ✓`);
    }else if(act.type==="pref_update"){
      actionType=actionType||"pref";
      if(act.budget||act.avoid||act.style){
        memorySeed={
          ...(memorySeed||{}),
          ...(act.budget?{budget:act.budget}:{}),
          ...(act.avoid?{avoid:act.avoid}:{}),
          ...(act.style?{style:act.style}:{}),
        };
        store.set("memory",memorySeed);
      }
      if(typeof act.briefingEnabled==="boolean"||act.briefingTime){
        const curMb=(pushPrefs&&pushPrefs.morningBriefing)||{enabled:true,time:"08:00"};
        pushPrefs={
          ...(pushPrefs||{}),
          morningBriefing:{
            enabled:typeof act.briefingEnabled==="boolean"?act.briefingEnabled:curMb.enabled!==false,
            time:act.briefingTime||curMb.time||"08:00",
          },
        };
        store.set("pushPrefs",pushPrefs);
      }
      if(act.forgetMemoryKeyword){
        const kw=String(act.forgetMemoryKeyword).toLowerCase();
        const before=agentMemories.length;
        agentMemories=agentMemories.filter(m=>!String(m?.text||"").toLowerCase().includes(kw));
        if(agentMemories.length!==before)store.set("agentMemories",agentMemories);
      }
      window.OneCorpFeatures?.syncRemindersToServer?.().catch(()=>{});
      notes.push(`已即時更新公司設定並同步後台 ✓`);
    }else if(act.type==="calendar"&&act.date&&act.title){
      actionType=actionType||"calendar";
      const remVal=Number.isFinite(Number(act.remindBefore))?Number(act.remindBefore):0;
      const ev={
        id:String(act.id||("ev-"+Date.now()+"-"+Math.random().toString(36).slice(2,6))),
        date:act.date,
        time:act.time||"09:00",
        title:String(act.title).slice(0,60),
        location:String(act.location||"").slice(0,80),
        notes:viaSophie?"經 Sophie 自動加入":"AI 同事自動加入",
        remindBefore:remVal,
      };
      calendarEvents=[ev,...calendarEvents.filter(x=>x&&String(x.id)!==String(ev.id))];
      calendarEvents.sort((a,b)=>`${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
      store.set("calendar",calendarEvents);
      window.OneCorpFeatures?.syncRemindersToServer?.().catch(()=>{});
      const remLabel=remVal===0?"準時提醒":remVal>0?`提前 ${remVal} 分鐘提醒`:"無推送";
      notes.push(`已加入行事曆並同步後台：${ev.date} ${ev.time}「${ev.title}」（${remLabel}）`);
    }else if(act.type==="health"){
      actionType=actionType||"fitness";
      const tk=/^\d{4}-\d{2}-\d{2}$/.test(String(act.date||""))?String(act.date):todayKey();
      if(act.done){fitness[tk]=true;store.set("fitness",fitness)}
      if(act.steps||act.weightKg||act.sleepHours||act.workoutMinutes||act.workoutType){
        healthLogs[tk]=Object.assign({date:tk},healthLogs[tk]||{},{
          ...(act.steps?{steps:act.steps}:{}),
          ...(act.weightKg?{weightKg:act.weightKg}:{}),
          ...(act.sleepHours?{sleepHours:act.sleepHours}:{}),
          ...(act.workoutMinutes?{workoutMinutes:act.workoutMinutes}:{}),
          ...(act.workoutType?{workoutType:act.workoutType}:{}),
          syncedAt:new Date().toLocaleString("zh-HK"),
        });
        store.set("healthLogs",healthLogs);
      }
      notes.push(`Ryan 已記錄 ${tk===todayKey()?"今日":tk} 健康${act.done?"（已打卡 ✓）":""}${act.steps?`・${act.steps} 步`:""}${act.weightKg?`・${act.weightKg} kg`:""}${act.sleepHours?`・睡眠 ${act.sleepHours}h`:""}${act.workoutMinutes?`・運動 ${act.workoutMinutes}分`:""}`);
    }else if(act.type==="commute_alert"&&act.alert&&act.alert.route&&act.alert.stopId){
      actionType=actionType||"bus";
      const a=act.alert;
      commuteAlerts=[a,...commuteAlerts.filter(x=>x&&x.id!==a.id)].slice(0,20);
      store.set("commuteAlerts",commuteAlerts);
      window.OneCorpFeatures?.syncRemindersToServer?.().catch(()=>{});
      const coLbl=a.company==="CTB"?"城巴":"九巴";
      const tripLbl=a.tripType==="morning"?"上班出門":a.tripType==="evening"?"放工返屋企":"自訂時段";
      const stM=String(a.offWorkTime||"07:15").split(":").map(Number);
      const tot=(stM[0]*60+(stM[1]||0)+(Number(a.windowBeforeMin)||45))%1440;
      const endStr=`${String(Math.floor(tot/60)).padStart(2,"0")}:${String(tot%60).padStart(2,"0")}`;
      notes.push(`已建立 Nathan 實時巴士自動提醒（${tripLbl}）：${coLbl} ${a.route}${a.destName?` 往${a.destName}`:""}｜${a.stopName}｜${a.onlyDate?`${a.onlyDate}（單日）`:"重複日子"} ${a.offWorkTime}–${endStr}（每 ${a.notifyGapMin||5} 分鐘推剩餘分鐘，已同步去「工具 → 巴士」）`);
    }else if(act.type==="commute_alert_update"&&act.alert&&act.alert.id){
      actionType=actionType||"bus";
      const a=act.alert;
      const exists=commuteAlerts.some(x=>x&&x.id===a.id);
      commuteAlerts=exists
        ? commuteAlerts.map(x=>x&&x.id===a.id?{...x,...a}:x)
        : [a,...commuteAlerts].slice(0,20);
      store.set("commuteAlerts",commuteAlerts);
      window.OneCorpFeatures?.syncRemindersToServer?.().catch(()=>{});
      const tripLbl=a.tripType==="morning"?"上班出門":a.tripType==="evening"?"放工返屋企":"自訂時段";
      notes.push(`已即時更新巴士提醒：${a.label||a.route}（用途：${tripLbl}｜基準時間 ${a.offWorkTime}｜${a.enabled!==false?"自動推播中":"已暫停"}）✓`);
    }else if(act.type==="commute_alert_delete"&&act.id){
      actionType=actionType||"bus";
      commuteAlerts=commuteAlerts.filter(x=>x&&x.id!==act.id);
      store.set("commuteAlerts",commuteAlerts);
      window.OneCorpFeatures?.syncRemindersToServer?.().catch(()=>{});
      notes.push(`已刪除巴士自動提醒：${act.label||act.route||act.id} ✓`);
    }else if(act.type==="calendar_update"&&act.event&&act.event.id){
      actionType=actionType||"calendar";
      const ev=act.event;
      const exists=calendarEvents.some(x=>x&&String(x.id)===String(ev.id));
      calendarEvents=exists
        ? calendarEvents.map(x=>x&&String(x.id)===String(ev.id)?{...x,...ev}:x)
        : [ev,...calendarEvents];
      calendarEvents.sort((a,b)=>`${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
      store.set("calendar",calendarEvents);
      window.OneCorpFeatures?.syncRemindersToServer?.().catch(()=>{});
      notes.push(`已即時更新行事曆：${ev.date} ${ev.time}「${ev.title}」✓`);
    }else if(act.type==="calendar_delete"&&act.id){
      actionType=actionType||"calendar";
      calendarEvents=calendarEvents.filter(x=>x&&String(x.id)!==String(act.id));
      store.set("calendar",calendarEvents);
      window.OneCorpFeatures?.syncRemindersToServer?.().catch(()=>{});
      notes.push(`已刪除行事曆行程：${act.title||act.id} ✓`);
    }else if(act.type==="bus_lookup"){
      actionType=actionType||"bus";
      busLookup={route:String(act.route||"").toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,8),stopKeyword:String(act.stopKeyword||"").trim().slice(0,30)};
      notes.push(`Nathan 已準備好一次性即查${busLookup.route?` ${busLookup.route} `:"巴士"}實時班次（唔會自動記線）。`);
    }else if(act.type==="push_sent"){
      notes.push(`已發送手機推送通知（送達 ${act.sent||1} 部裝置）✓`);
    }else if(act.type==="push_scheduled"){
      notes.push(`已預約 ${act.delayMinutes||1} 分鐘後（約 ${act.hkDueStr||""}）手機推送通知 ✓`);
    }else if(act.type==="push_setup_needed"){
      pushSetup={
        title:String(act.title||"OneCorp 提醒"),
        body:String(act.body||""),
        delayMinutes:Number(act.delayMinutes)||0,
        url:String(act.url||"/"),
      };
      if(typeof Notification==="function"&&Notification.permission==="granted"&&!pushSetup.delayMinutes){
        try{new Notification(pushSetup.title,{body:pushSetup.body})}catch{}
      }
    }
  }
  /* Local Cantonese fallback: if directed to Marcus (or clearly a bookkeeping phrase) and Gemini didn't emit a LEDGER tag */
  if(!hasLedger&&colleagueId==="marcus"){
    const parsed=parsePayment(rawText);
    if(parsed&&!parsed.ignore&&Number(parsed.amount)>0){
      actionType="ledger";
      const k=txnKind(parsed);
      const item={
        id:Date.now()+Math.floor(Math.random()*999),
        amount:Math.round(Number(parsed.amount)*100)/100,
        merchant:parsed.merchant||"對話記帳",
        source:viaSophie?"Sophie → Marcus 對話記帳":"Marcus 對話記帳",
        kind:k,
        at:Date.now(),
        status:k==="income"?"收入待確認":k==="refund"?"退款待確認":"待確認",
      };
      drafts.unshift(item);
      drafts.sort((a,b)=>(b.at||0)-(a.at||0));
      store.set("drafts",drafts);
      notes.push(`Marcus 已建立待確認草稿（未正式入帳）：${k==="income"?"+":"-"}${money(item.amount)}「${item.merchant}」（請去 Marcus 草稿確認先入帳）`);
    }
  }
  /* Cross-department guardrail: Marcus → Claire automatic budget alert at >=80% / >=100% */
  if(addedExpense){
    const bs=getMonthlyBudgetStats();
    if(bs.budget>0){
      const pct=Math.round((bs.spend/bs.budget)*100);
      if(pct>=100){
        notes.push(`【預算警示】跨部門聯動（Marcus → Claire）：本月開支已達 ${money(bs.spend)}，超出預算 ${money(bs.budget)}（${pct}%），Claire 建議嚟緊餐廳同行程優先揀高性價比選項。`);
      }else if(pct>=80){
        notes.push(`【預算提醒】跨部門聯動（Marcus → Claire）：本月開支已達預算 ${pct}%（${money(bs.spend)} / ${money(bs.budget)}），餘下日子幫你睇緊啲預算。`);
      }
    }
    window.OneCorpFeatures?.syncRemindersToServer?.().catch(()=>{});
  }
  return {notes,actionType,busLookup,pushSetup};
}
function buildClientAgentSnapshot(){
  const tDay=todayKey();
  const hToday=healthLogs&&healthLogs[tDay]||{};
  const hasFitnessHistory=Boolean(fitness&&Object.keys(fitness).some(k=>fitness[k]));
  let lowSleepDays=0,missedWorkoutDays=0;
  let sleepStreakOpen=true,fitStreakOpen=hasFitnessHistory;
  for(let i=0;i<5;i++){
    const dIso=new Date(Date.now()+8*3600*1000-i*86400000).toISOString().slice(0,10);
    const hl=healthLogs&&healthLogs[dIso];
    if(sleepStreakOpen){
      if(hl&&Number(hl.sleepHours)>0&&Number(hl.sleepHours)<6)lowSleepDays++;
      else if(i>0)sleepStreakOpen=false;
    }
    if(fitStreakOpen){
      if(!fitness[dIso])missedWorkoutDays++;
      else fitStreakOpen=false;
    }
  }
  const healthSummary=`今日${fitness[tDay]?"已運動打卡":"未打卡"}${hToday.steps?`，${hToday.steps}步`:""}${hToday.sleepHours?`，睡眠${hToday.sleepHours}小時`:""}${hToday.weightKg?`，體重${hToday.weightKg}kg`:""}`;
  const baziSummary=baziProfile?.birthDate?`出生 ${baziProfile.birthDate}${baziProfile.lastChart?.dayPillar?`（日柱${baziProfile.lastChart.dayPillar}）`:""}`:"";
  const pendingTasks=tasks.filter(t=>t&&t.status==="等你批准").slice(0,10).map(t=>({
    id:t.id,colleague:t.colleague,colleagueName:byId(t.colleague)?.name||t.colleague,text:t.text,at:t.at
  }));
  return {
    events:(calendarEvents||[]).slice(-60),
    budgetStats:getMonthlyBudgetStats(),
    paperPortfolio,
    watchSymbols:getAllTrackedSymbols(),
    draftsCount:(drafts||[]).length,
    healthSummary,
    healthMeta:{lowSleepDays,missedWorkoutDays},
    baziSummary,
    pendingTasks,
    agentMemories:(agentMemories||[]).slice(0,24),
    contextText:buildAgentContext(),
  };
}
function mergeAutonomousData(newTasks,newActivities){
  let added=0;
  if(Array.isArray(newTasks)&&newTasks.length){
    for(const t of newTasks){
      if(!t||!t.id)continue;
      if(!tasks.some(x=>String(x.id)===String(t.id))){
        tasks.unshift(t);
        added++;
      }
    }
    if(added>0){
      tasks=tasks.slice(0,180);
      store.set("tasks",tasks);
    }
  }
  if(Array.isArray(newActivities)&&newActivities.length){
    let actAdded=0;
    for(const a of newActivities){
      if(!a||!a.id)continue;
      if(!activityFeed.some(x=>x&&x.id===a.id)){
        activityFeed.unshift(a);
        actAdded++;
      }
    }
    if(actAdded>0){
      activityFeed.sort((a,b)=>(b.at||0)-(a.at||0));
      activityFeed=activityFeed.slice(0,80);
      store.set("activityFeed",activityFeed);
      added+=actAdded;
    }
  }
  return added;
}
async function authedPostJson(url,body,timeoutMs=48000){
  const headers={"Content-Type":"application/json"};
  if(window.__onecorpIdToken){
    const tok=await window.__onecorpIdToken(false).catch(()=>null);
    if(tok)headers.Authorization="Bearer "+tok;
  }
  const r=await fetchWithTimeout(url,{method:"POST",headers,body:JSON.stringify(body||{})},timeoutMs);
  const data=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(data.error||("HTTP "+r.status));
  return data;
}
function recoverStuckTasks(){
  if(!Array.isArray(tasks)||!tasks.length)return false;
  const now=Date.now();
  let changed=false;
  for(const t of tasks){
    const startedAt=Number(t?.busySince)||Number(t?.at)||0;
    if(t&&t.status==="進行中"&&now-startedAt>75000){
      t.status="未完成";
      t.taskState="failed";
      delete t.busySince;
      if(!String(t.report||"").trim()){
        t.report="未完成：上次請求連線逾時或於背景中斷，未有收到回覆。\n可直接喺下面「對話」輸入框再發出，或重新吩咐同事。";
      }
      if(!Array.isArray(t.chatLog)||!t.chatLog.length){
        t.chatLog=[
          ...(t.text?[{role:"boss",text:t.text,at:t.at||now}]:[]),
          {role:"agent",text:t.report,at:now,isError:true},
        ];
      }else if(t.chatLog[t.chatLog.length-1]?.role==="boss"){
        t.chatLog.push({role:"agent",text:"上次連線逾時或中斷，請直接再撳下面發送重試。",at:now,isError:true});
      }
      changed=true;
    }
  }
  if(changed)store.set("tasks",tasks);
  return changed;
}
recoverStuckTasks();
function actionTypeFromReceipts(receipts){
  const list=Array.isArray(receipts)?receipts:[];
  for(const r of list){
    if(!r||!r.ok||!r.changed)continue;
    if(r.domain==="ledger")return"ledger";
    if(r.domain==="bus")return"bus";
    if(r.domain==="calendar")return"calendar";
    if(r.domain==="invest")return"watch";
    if(r.domain==="health")return"fitness";
    if(r.domain==="bazi")return"bazi";
    if(r.domain==="drama")return"drama";
    if(r.domain==="memory")return"pref";
  }
  return"";
}
function renderReceiptListHtml(receipts){
  const list=Array.isArray(receipts)?receipts.filter(r=>r&&r.tool):[];
  if(!list.length)return"";
  const rows=list.map(r=>{
    const cls=!r.ok?"fail":(r.changed?"ok":"read");
    const ic=!r.ok?"alert":(r.changed?"check":"search");
    const tag=!r.ok?"未做到":(r.changed?"已寫入並核對":"已查詢");
    const body=!r.ok?(r.error||"工具執行失敗"):(r.after||r.source||"已完成");
    const meta=[r.source?`來源：${r.source}`:"",r.checkedAt?`${r.checkedAt}`:""].filter(Boolean).join(" · ");
    return`<div class="receipt-pill ${cls}">${uiIcon(ic)}<div><b>${esc(tag)}（${esc(r.tool)}）</b>${esc(body)}${meta?`<div style="opacity:.78;font-size:11px;margin-top:1px">${esc(meta)}</div>`:""}</div></div>`;
  }).join("");
  return`<div class="receipt-list">${rows}</div>`;
}
function renderDiagramListHtml(diagrams){
  const list=(Array.isArray(diagrams)?diagrams:[]).filter(d=>{
    const svg=typeof d?.svg==="string"?d.svg.trim():"";
    if(!svg||svg.length>12000)return false;
    if(!/^<svg\b[\s\S]*<\/svg>$/i.test(svg))return false;
    if(/<(?:script|foreignObject|iframe|object|embed|image|use)\b|\bon[a-z]+\s*=|javascript:|vbscript:|data\s*:/i.test(svg))return false;
    return true;
  });
  if(!list.length)return"";
  const cards=list.slice(0,3).map(d=>`<div class="chat-diagram-card">
    <div class="chat-diagram-head"><b>${esc(d.title||"示意圖")}</b>${d.source?`<span class="chat-diagram-src">${esc(d.source)}</span>`:""}</div>
    <div class="chat-diagram-svg">${d.svg.trim()}</div>
    ${d.caption?`<div class="chat-diagram-cap">${esc(d.caption)}</div>`:""}
  </div>`).join("");
  return`<div class="chat-diagram-list">${cards}</div>`;
}
function renderCollabTraceHtml(trace){
  const list=Array.isArray(trace)?trace.filter(t=>t&&t.colleagueName):[];
  if(list.length<2)return"";
  const chain=list.map(t=>t.colleagueName).join(" → ");
  const steps=list.map(t=>{
    const st=t.status==="failed"?"未完成":t.status==="waiting_approval"?"等批准":"已完成";
    const tools=Array.isArray(t.toolsUsed)&&t.toolsUsed.length?` · 工具：${t.toolsUsed.join(", ")}`:"";
    return`<div class="collab-trace-step"><b>${esc(t.step)}. ${esc(t.colleagueName)}</b>（${esc(st)}${esc(tools)}）</div>`;
  }).join("");
  return`<div class="collab-trace-box"><div class="collab-trace-head">${uiIcon("users","ui-ic-inline")}<span>跨同事接力：${esc(chain)}</span></div>${steps}</div>`;
}
async function applyStatePatch(statePatch){
  if(!statePatch||typeof statePatch!=="object")return{appliedKeys:[],syncErrors:[]};
  const appliedKeys=[];
  const syncErrors=[];
  let needServerSync=false;
  const entries=[
    ["drafts",v=>{if(Array.isArray(v)){drafts=v;return drafts}return null},true],
    ["expenses",v=>{if(Array.isArray(v)){expenses=v;return expenses}return null},true],
    ["watch",v=>{if(Array.isArray(v)){watch=v;return watch}return null},true],
    ["holdings",v=>{if(Array.isArray(v)){holdings=v;return holdings}return null},true],
    ["paperPortfolio",v=>{if(v&&typeof v==="object"){paperPortfolio=Object.assign(defaultPaperPortfolio(),v);return paperPortfolio}return null},true],
    ["commuteAlerts",v=>{if(Array.isArray(v)){commuteAlerts=v;return commuteAlerts}return null},true],
    ["calendar",v=>{if(Array.isArray(v)){calendarEvents=v;return calendarEvents}return null},true],
    ["healthLogs",v=>{if(v&&typeof v==="object"){healthLogs=v;return healthLogs}return null},false],
    ["fitness",v=>{if(v&&typeof v==="object"){fitness=v;return fitness}return null},false],
    ["baziProfile",v=>{if(v&&typeof v==="object"){baziProfile=Object.assign(defaultBaziProfile(),v);return baziProfile}return null},false],
    ["episodes",v=>{if(Array.isArray(v)){episodes=v;return episodes}return null},false],
    ["agentMemories",v=>{if(Array.isArray(v)){agentMemories=v;return agentMemories}return null},false],
    ["memory",v=>{if(v&&typeof v==="object"){memorySeed=Object.assign({avoid:"",budget:"",style:""},v);return memorySeed}return null},true],
    ["pushPrefs",v=>{if(v&&typeof v==="object"){pushPrefs=v;return pushPrefs}return null},true],
  ];
  for(const [key,setter,syncSrv] of entries){
    if(!Object.prototype.hasOwnProperty.call(statePatch,key))continue;
    const val=setter(statePatch[key]);
    if(val===null)continue;
    try{localStorage.setItem("onecorp:"+key,JSON.stringify(val))}catch{}
    appliedKeys.push(key);
    if(syncSrv)needServerSync=true;
    let syncRes={ok:true};
    try{
      if(typeof window.__onecorpFlushFirestoreSync==="function"){
        syncRes=await window.__onecorpFlushFirestoreSync(key,val);
      }else if(typeof window.__onecorpFirestoreSync==="function"){
        await window.__onecorpFirestoreSync(key,val);
        syncRes={ok:true};
      }
    }catch(err){
      syncRes={ok:false,error:err?.message||"雲端同步失敗"};
    }
    if(syncRes&&syncRes.ok===false){
      syncErrors.push(`${key}: ${syncRes.error||"未同步"}`);
    }
  }
  if(needServerSync){
    window.OneCorpFeatures?.syncRemindersToServer?.().catch(()=>{});
  }
  if(syncErrors.length){
    showSentToast(`注意：${syncErrors.length} 項資料已存本機但未同步雲端`);
    console.warn("Firestore flush errors:",syncErrors);
  }
  if(appliedKeys.length)renderAll();
  return{appliedKeys,syncErrors};
}
const UI_ONLY_ACTION_TYPES=new Set(["push_setup_needed","bus_lookup","push_sent","push_scheduled"]);
async function createTask(colleague,text,viaSophie,imageAttachment,opts){
  const displayText=String(text||"").trim()||(imageAttachment?"（附上相片／截圖）":"");
  const nowMs=Date.now();
  const task={
    id:nowMs,
    colleague:colleague.id,
    text:displayText,
    at:nowMs,
    busySince:nowMs,
    status:"進行中",
    taskState:"running",
    report:"",
    feedback:[],
    chatLog:[{role:"boss",text:displayText,at:nowMs,...(imageAttachment?.thumbUrl?{imgPreview:imageAttachment.thumbUrl}:{})}],
    relay:[],
    handoffLog:[],
    receipts:[],
    collaborationTrace:[],
    viaSophie:Boolean(viaSophie),
  };
  tasks.unshift(task);store.set("tasks",tasks);renderAll();
  const reqId=`req-${task.id}-0`;
  let aiRes=null,geminiErr=null;
  try{aiRes=await askGemini(colleague,String(text||"").trim(),viaSophie,imageAttachment,{...(opts||{}),clientRequestId:reqId})}catch(e){geminiErr=e;console.warn(e)}
  if(viaSophie&&aiRes?.routedColleague){
    const target=byId(aiRes.routedColleague);
    if(target){
      colleague=target;
      task.colleague=target.id;
    }
  }
  const hasServerEngine=Boolean(aiRes&&(aiRes.statePatch||Array.isArray(aiRes.receipts)));
  const realHandoffs=Array.isArray(aiRes?.handoffLog)?aiRes.handoffLog:[];
  const realTrace=Array.isArray(aiRes?.collaborationTrace)?aiRes.collaborationTrace:[];
  const realReceipts=Array.isArray(aiRes?.receipts)?aiRes.receipts:[];
  task.handoffLog=realHandoffs;
  task.collaborationTrace=realTrace;
  task.receipts=realReceipts;
  task.relay=realTrace.length>1?realTrace.map(t=>t.colleagueId):(realHandoffs.length?realHandoffs.map(h=>h.colleague):[]);
  const isAuthErr=Boolean(geminiErr&&(geminiErr.status===401||geminiErr.status===403));
  let exec={notes:[],actionType:"",busLookup:null,pushSetup:null};
  if(hasServerEngine){
    await applyStatePatch(aiRes.statePatch);
    const uiActions=(aiRes.actions||[]).filter(a=>a&&UI_ONLY_ACTION_TYPES.has(a.type));
    if(uiActions.length){
      exec=executeAgentActions(uiActions,displayText,"__ui_only__",viaSophie);
    }
    const inferred=actionTypeFromReceipts(realReceipts);
    if(inferred)exec.actionType=inferred;
    else if(!exec.actionType&&realReceipts.some(r=>r&&r.domain==="bus"))exec.actionType="bus";
  }else if(!isAuthErr){
    exec=executeAgentActions(aiRes?.actions||[],displayText,colleague.id,viaSophie);
  }
  if(exec.actionType)task.actionType=exec.actionType;
  if(exec.busLookup)task.busLookup=exec.busLookup;
  const execNote=exec.notes.length?"\n"+exec.notes.join("\n"):"";
  if(aiRes&&aiRes.text){
    let memNote="";
    if(!aiRes.statePatch?.agentMemories){
      const learned=addAgentMemories(aiRes.learnedMemories,colleague.name);
      if(learned.length)memNote=`\n已自動記住：${learned.map(m=>`[${m.category}] ${m.text}`).join("；")}`;
    }
    task.report=aiRes.text+execNote+memNote;
    if(realHandoffs.length){
      const hoAct=aiRes.handoffActivity&&aiRes.handoffActivity.id
        ? {...aiRes.handoffActivity,taskId:task.id}
        : {
            id:`ho-${task.id}`,
            colleague:colleague.id,
            colleagueName:colleague.name,
            role:`${colleague.name} → ${realHandoffs.map(h=>h.name).join(" → ")}`,
            kind:"handoff",
            title:`跨部門工具協作：${displayText.slice(0,32)}`,
            summary:(aiRes.text.split("\n")[0]||"").replace(/^結論先行[：:]\s*/,"").slice(0,110),
            taskId:task.id,
            handoffChain:realHandoffs.map(h=>h.name),
            at:Date.now(),
            hkDate:todayKey(),
            hkTime:new Date().toLocaleTimeString("zh-HK",{hour:"2-digit",minute:"2-digit",hour12:false}),
          };
      mergeAutonomousData([],[hoAct]);
    }
  }else if(geminiErr){
    task.report=exec.notes.length
      ? `${execNote.trim()}\n（未能連線後端 AI，已暫存本機待確認草稿：${geminiErr.message}）`
      : `未完成：${geminiErr.message}`;
  }else{
    task.report=`未收到後端有效回覆，未有確認完成。${execNote}`;
  }
  const serverState=aiRes?.taskState||"";
  const isFailed=Boolean(geminiErr)||serverState==="failed"||(!aiRes?.text&&!exec.notes.length);
  const needApproval=!isFailed&&(serverState==="waiting_approval"
    ? true
    : (exec.actionType?false:(typeof aiRes?.needsApproval==="boolean"?aiRes.needsApproval:isRedLineTask(colleague,displayText))));
  task.taskState=needApproval?"waiting_approval":(isFailed?"failed":"done");
  task.status=needApproval?"等你批准":(isFailed?"未完成":"已完成");
  const realDiagrams=Array.isArray(aiRes?.diagrams)?aiRes.diagrams:[];
  if(realDiagrams.length)task.diagrams=realDiagrams.slice(-4);
  task.chatLog=[
    {role:"boss",text:displayText,at:task.at,...(imageAttachment?.thumbUrl?{imgPreview:imageAttachment.thumbUrl}:{})},
    {role:"agent",text:task.report,at:Date.now(),isError:isFailed,receipts:realReceipts,collaborationTrace:realTrace,taskState:task.taskState,...(realDiagrams.length?{diagrams:realDiagrams}:{}),...(exec.pushSetup?{pushSetup:exec.pushSetup}:{})}
  ];
  delete task.busySince;
  const hasChangedReceipt=realReceipts.some(r=>r&&r.ok&&r.changed);
  const openInChat=Boolean(isFailed||hasChangedReceipt||realDiagrams.length>0||realTrace.length>1||exec.actionType||exec.pushSetup||imageAttachment||(aiRes?.actions||[]).some(a=>a?.type==="push_sent"||a?.type==="push_scheduled"));
  store.set("tasks",tasks);renderAll();openReport(task,openInChat?"對話":"簡報");
  return task}
async function reviseTaskWithFeedback(task,fbText,afterRender,imageAttachment,opts){
  const c=byId(task.colleague)||COLLEAGUES[0];
  const cleanFb=String(fbText||"").trim()||(imageAttachment?"（附上相片／截圖）":"");
  if(!Array.isArray(task.chatLog)||!task.chatLog.length){
    task.chatLog=[
      {role:"boss",text:task.text||"",at:task.at||Date.now()},
      ...(task.report?[{role:"agent",text:task.report,at:task.at||Date.now()}]:[]),
      ...(task.feedback||[]).map(f=>({role:"boss",text:f,at:Date.now()}))
    ];
  }
  task.feedback.push(cleanFb);
  const reqId=`req-${task.id}-${task.feedback.length}`;
  task.chatLog.push({role:"boss",text:cleanFb,at:Date.now(),...(imageAttachment?.thumbUrl?{imgPreview:imageAttachment.thumbUrl}:{})});
  task.status="進行中";
  task.taskState="running";
  task.busySince=Date.now();
  showSentToast(`✓ 已發出給 ${c.name}`);
  store.set("tasks",tasks);renderAll();if(afterRender)afterRender();
  let needApproval=opts?.forceStatus?false:isRedLineTask(c,task.text+" "+cleanFb);
  let replyText="";
  let pushSetup=null;
  let failed=false;
  let turnReceipts=[];
  let turnDiagrams=[];
  let turnTrace=[];
  let turnState="done";
  try{
    const aiRes=await askGemini(c,`原本吩咐：「${task.text}」\n上次匯報：「${String(task.report||"").slice(0,800)}」\n老闆最新意見或要記住嘅習慣：「${cleanFb}」\n請按老闆意見修訂匯報；如果老闆已經批准叫你繼續、要求推送通知、附上相片，或提出記帳／行程／打卡／長期習慣，請即時執行並直接俾下一步行動結果。`,false,imageAttachment,{clientRequestId:reqId});
    if(aiRes&&aiRes.text){
      const hasServerEngine=Boolean(aiRes.statePatch||Array.isArray(aiRes.receipts));
      turnReceipts=Array.isArray(aiRes.receipts)?aiRes.receipts:[];
      turnDiagrams=Array.isArray(aiRes.diagrams)?aiRes.diagrams:[];
      turnTrace=Array.isArray(aiRes.collaborationTrace)?aiRes.collaborationTrace:[];
      let exec={notes:[],actionType:"",busLookup:null,pushSetup:null};
      if(hasServerEngine){
        await applyStatePatch(aiRes.statePatch);
        const uiActions=(aiRes.actions||[]).filter(a=>a&&UI_ONLY_ACTION_TYPES.has(a.type));
        if(uiActions.length)exec=executeAgentActions(uiActions,cleanFb,"__ui_only__",false);
        const inferred=actionTypeFromReceipts(turnReceipts);
        if(inferred)exec.actionType=inferred;
      }else{
        exec=executeAgentActions(aiRes.actions||[],cleanFb,c.id,false);
      }
      if(exec.actionType)task.actionType=exec.actionType;
      if(exec.pushSetup)pushSetup=exec.pushSetup;
      const execNote=exec.notes.length?"\n"+exec.notes.join("\n"):"";
      let memNote="";
      if(!aiRes.statePatch?.agentMemories){
        const learned=addAgentMemories(aiRes.learnedMemories,c.name);
        if(learned.length)memNote=`\n已自動記住：${learned.map(m=>`[${m.category}] ${m.text}`).join("；")}`;
      }
      replyText=aiRes.text+execNote+memNote;
      task.report=replyText;
      if(turnReceipts.length)task.receipts=[...(task.receipts||[]),...turnReceipts].slice(-20);
      if(turnDiagrams.length)task.diagrams=[...(task.diagrams||[]),...turnDiagrams].slice(-4);
      if(turnTrace.length)task.collaborationTrace=turnTrace;
      if(Array.isArray(aiRes.handoffLog)&&aiRes.handoffLog.length){
        task.handoffLog=[...(task.handoffLog||[]),...aiRes.handoffLog];
      }
      if(aiRes.taskState==="failed"){
        failed=true;
        turnState="failed";
      }else if(aiRes.taskState==="waiting_approval"){
        needApproval=true;
        turnState="waiting_approval";
      }else if(exec.actionType){
        needApproval=false;
      }else if(!opts?.forceStatus&&typeof aiRes.needsApproval==="boolean"){
        needApproval=aiRes.needsApproval;
      }
      if(!failed&&needApproval)turnState="waiting_approval";
    }else{
      failed=true;
      turnState="failed";
      replyText="暫時未收到後端回覆，原報告未有改動，請稍後再試一次。";
    }
  }catch(err){
    failed=true;
    turnState="failed";
    replyText=`未能連線後端（${err?.message||"請檢查連線"}），原報告未有改動，請稍後再試一次。`;
  }
  task.chatLog.push({role:"agent",text:replyText,at:Date.now(),revised:!failed,isError:failed,receipts:turnReceipts,collaborationTrace:turnTrace,taskState:turnState,...(turnDiagrams.length?{diagrams:turnDiagrams}:{}),...(pushSetup?{pushSetup}:{})});
  task.taskState=turnState;
  task.status=failed?"未完成":(opts?.forceStatus||(needApproval?"等你批准":"已完成"));
  delete task.busySince;
  store.set("tasks",tasks);renderAll();if(afterRender)afterRender();
}
async function approveTaskAndContinue(task,afterRender){
  if(!task)return;
  task.status="已批准";
  store.set("tasks",tasks);
  renderAll();
  openReport(task,"對話");
  await reviseTaskWithFeedback(
    task,
    "老闆已批准！請即時按呢個方案推進下一步，列出具體行動同幫我跟進。",
    ()=>{if(afterRender)afterRender();openReport(task,"對話")},
    null,
    {forceStatus:"已批准"}
  );
}
async function runDuty(c){
  if(!c)return;
  if(typeof window.__onecorpIsVerifiedOwner==="function"&&window.__onecorpIsVerifiedOwner()){
    showSentToast(`✓ ${c.name} 正在自動巡檢並分析數據…`);
    try{
      const res=await authedPostJson("/api/agent/run-duty",{
        colleague:c.id,
        withHandoff:true,
        snapshot:buildClientAgentSnapshot(),
      },50000);
      if(res&&res.task){
        if(res.lastDailyBazi)mergeDailyBaziPayload(res.lastDailyBazi);
        mergeAutonomousData([res.task],res.activity?[res.activity]:[]);
        renderAll();
        reportPage=0;
        openReport(res.task,"簡報");
        return res.task;
      }
    }catch(e){
      console.warn("Autonomous run-duty fallback:",e?.message||e);
    }
  }
  const map={claire:"每日簡報：今日待批准、記帳草稿同自動工作狀態一次過總結。",
    marcus:"每晚對數：檢查待確認草稿同疑似重複，退款唔當開支。",
    evelyn:"短線交易與盯盤覆盤：查持倉風險、勝率與關注股技術面，交 Marcus 查風險。",
    ryan:"今日運動訓練計劃同健康習慣 check。",sophie:"跟進未完成任務，提醒等批准事項。"};
  return createTask(c,map[c.id]||`${c.name} 自動工作：${c.duty}`,false,null,{relayColleagues:relayFor(c,c.duty)});
}
let companyHeartbeatBusy=false;
async function runCompanyHeartbeat(){
  if(companyHeartbeatBusy)return;
  if(typeof window.__onecorpIsVerifiedOwner==="function"&&!window.__onecorpIsVerifiedOwner()){
    showSentToast("請先喺「設定」登入雲端帳號先可以啟動全公司自主巡查");
    return;
  }
  companyHeartbeatBusy=true;
  renderAll();
  showSentToast("✓ 全公司巡查啟動！同事檢查緊異常同最新數據…");
  try{
    const res=await authedPostJson("/api/agent/heartbeat",{
      force:false,
      snapshot:buildClientAgentSnapshot(),
    },55000);
    mergeAutonomousData(res.tasks||[],res.activities||[]);
    showSentToast(`✓ 巡查完成！${res.ranCount||0} 位同事已提交最新主動匯報`);
    renderAll();
    if(Array.isArray(res.tasks)&&res.tasks[0]){
      reportPage=0;
      openReport(res.tasks[0],"簡報");
    }
  }catch(err){
    showSentToast("巡查未能完成："+(err?.message||"請檢查連線"));
  }finally{
    companyHeartbeatBusy=false;
    renderAll();
  }
}
function openBoardroomModal(){
  const selected=new Set(["claire","marcus","evelyn"]);
  const presets=[
    {label:"今日高管早會",topic:"今日全公司高管早會：對齊今日行程、預算、模擬倉同健康重點",members:["claire","marcus","evelyn","ryan"]},
    {label:"短線投資 × 風險",topic:"Evelyn 短線策略同本月現金流風險聯合檢討",members:["evelyn","marcus","claire"]},
    {label:"健康睡眠與減壓",topic:"近期睡眠、運動狀態同壓力管理方案",members:["ryan","harrison","claire"]},
    {label:"事業與個人成長",topic:"今個星期職涯推進、學習重點同行程配合",members:["victoria","alan","claire"]},
  ];
  const renderModal=()=>{
    openSheet(`
      <h2 class="task-title">召開 OneCorp 高管會議</h2>
      <p class="hint">揀 2–4 位同事真正輪流發言、互相回應，最後由 Claire 整合做一份決策簡報。</p>
      <div class="chip-row" style="margin-bottom:8px">
        ${presets.map((pr,idx)=>`<button type="button" class="chip" data-brd-preset="${idx}">${esc(pr.label)}</button>`).join("")}
      </div>
      <label><small>會議議題</small><textarea id="brdTopic" rows="2" placeholder="輸入你想佢哋一齊討論嘅問題…">今日全公司高管早會：對齊今日行程、預算、模擬倉同健康重點</textarea></label>
      <small id="brdCount" style="display:block;margin-top:8px;color:var(--muted)">出席同事（已揀 ${selected.size} 位，最多 4 位）</small>
      <div class="boardroom-member-grid">
        ${COLLEAGUES.filter(c=>c.id!=="sophie").map(c=>`<button type="button" class="boardroom-member-btn ${selected.has(c.id)?"on":""}" data-brd-mem="${c.id}">${esc(c.name)}·${esc(c.role.split(" ")[0])}</button>`).join("")}
      </div>
      <p class="hint" id="brdStatus"></p>
      <button type="button" class="primary" id="brdStartBtn" style="width:100%">立即開會（真・多代理討論）</button>
    `);
    const updateCount=()=>{const el=$("#brdCount");if(el)el.textContent=`出席同事（已揀 ${selected.size} 位，最多 4 位）`};
    $$("[data-brd-preset]").forEach(b=>b.onclick=()=>{
      const pr=presets[Number(b.dataset.brdPreset)];
      if(!pr)return;
      const inp=$("#brdTopic");if(inp)inp.value=pr.topic;
      selected.clear();pr.members.forEach(id=>selected.add(id));
      $$("[data-brd-mem]").forEach(mb=>mb.classList.toggle("on",selected.has(mb.dataset.brdMem)));
      updateCount();
    });
    $$("[data-brd-mem]").forEach(b=>b.onclick=()=>{
      const id=b.dataset.brdMem;
      if(selected.has(id)){if(selected.size>2)selected.delete(id)}
      else if(selected.size<4){selected.add(id)}
      b.classList.toggle("on",selected.has(id));
      updateCount();
    });
    const go=$("#brdStartBtn");
    if(go)go.onclick=async()=>{
      const topic=($("#brdTopic")?.value||"").trim()||"今日全公司高管早會";
      const st=$("#brdStatus");
      if(typeof window.__onecorpIsVerifiedOwner==="function"&&!window.__onecorpIsVerifiedOwner()){
        if(st)st.textContent="請先去「設定」登入雲端帳號，先可以召開多代理高管會議。";
        return;
      }
      go.disabled=true;
      go.textContent="同事開會討論中（需約 15–25 秒）…";
      if(st)st.textContent=`${Array.from(selected).map(id=>byId(id)?.name||id).join("、")} 正圍埋檢視最新公司數據並輪流發言…`;
      try{
        const res=await authedPostJson("/api/agent/boardroom",{
          topic,
          participants:Array.from(selected),
          snapshot:buildClientAgentSnapshot(),
        },65000);
        if(res&&res.task){
          mergeAutonomousData([res.task],res.activity?[res.activity]:[]);
          renderAll();
          reportPage=0;
          openReport(res.task,"簡報");
        }
      }catch(err){
        if(st)st.textContent="召開會議失敗："+(err?.message||"請稍後再試");
        go.disabled=false;
        go.textContent="立即開會（真・多代理討論）";
      }
    };
  };
  renderModal();
}

/* ---- 匯報場景 + 分頁 ---- */
function openSheet(html,isReportFs){
  const card=$("#sheet .sheet-card");
  if(card)card.classList.toggle("report-fs",Boolean(isReportFs));
  $("#sheetBody").innerHTML=html;
  $("#sheet").classList.remove("hidden");
  if(card)card.scrollTop=0;
}
let selectedId="evelyn",peopleTab="簡報",workToolsOpen=false;
function pendingBy(id){return tasks.filter(t=>t.colleague===id&&t.status==="等你批准").length}
function colleagueSheet(c,tab){
  selectedId=c.id;if(tab)peopleTab=["簡報","表格","對話","更多"].includes(tab)?(tab==="簡報"?"簡報":"工作"):tab;
  document.querySelector('[data-view="people"]')?.click();
  renderPeople()}

/* ---- 圖像主導簡報系統（視覺圖表 + 寬闊白底對話框 + 逐頁重點卡片 + 視覺表格卡片）---- */
let reportPage=0;
function reportPages(c,task){
  const lines=task?task.report.split("\n").filter(Boolean):["未有報告"];
  const pages=[{title:c.name+" "+c.role+" 簡報",lines:[lines[0]||"", "狀態："+(task?task.status:"待命"),"職責："+c.duty,"紅線：郁錢／買賣／訂位等老闆批准"]}];
  for(let i=1;i<lines.length;i+=4)pages.push({title:"詳細報告",lines:lines.slice(i,i+4)});
  if(c.id==="claire"&&RESTAURANTS.length)pages.push({title:"餐廳表格（排名前列）",lines:RESTAURANTS.slice(0,6).map(r=>`${r[0]}｜${r[1]}｜${r[3]}`)});
  if(c.id==="evelyn"){
    pages.push({title:"盯盤表格",lines:watch.map(w=>`${w.code}｜買入區 ${w.buy}｜目標 ${w.target}｜止蝕 ${w.stop}｜${w.price?w.price:"價格未能核實"}`)});
    if(holdings.length)pages.push({title:"解套追蹤（Evelyn 盯盤）",lines:holdings.map(h=>{const m=calcHolding(h);return`${h.code}｜現價 ${m.hasPrice?fmtCur(m.curPrice,h.currency):"未能核實"}｜距解套 ${m.gapPct===null?"—":m.gapPct<=0?"已解套":fmtSignedPct(m.gapPct)}｜進度 ${m.progressPct===null?"—":fmtPct(m.progressPct)}`})});
  }
  if(c.id==="marcus"){
    pages.push({title:"記帳表格",lines:[...drafts,...expenses].slice(0,8).map(x=>`${x.merchant}｜${money(x.amount)}｜${x.status||"已入帳"}`)});
    if(holdings.length)pages.push({title:"持股成本與真回本（Marcus 風控）",lines:holdings.map(h=>{const m=calcHolding(h);return`${h.code}｜成本 ${fmtCur(h.avgCost,h.currency)}｜真回本 ${fmtCur(m.trueBreakeven,h.currency)}｜股息 ${fmtCur(h.dividends||0,h.currency)}`})});
  }
  return pages}
function extractMetricSnippet(text){
  const s=String(text||"");
  const m=s.match(/([+\-]?\d+(?:\.\d+)?%\s*(?:→|->|至|vs|VS)\s*[+\-]?\d+(?:\.\d+)?%|(?:HK\$|US\$|CN¥|\$)\s*[\d,]+(?:\.\d+)?|[+\-]?\d+(?:\.\d+)?%|\d+\s*(?:分鐘|小時|日|步|分|隻|筆|港元|蚊))/);
  return m?m[1].trim():"";
}
function extractUrlFromText(text){
  const m=String(text||"").match(/https?:\/\/[^\s)）\]】]+/i);
  return m?safeExternalUrl(m[0]):"";
}
function colleagueMotto(c){
  const map={
    claire:"今日大事已經幫你排好先後次序。",
    marcus:"帳目同現金流已經對清，每筆有數得計。",
    evelyn:"盯緊關注股走勢同模擬倉戰績，有異動即刻報。",
    alan:"重點拆解好晒，用最易記嘅方式幫你吸收。",
    vance:"四柱流日已排好，順勢而行最穩妥。",
    nathan:"路線同班次已經查清，收工即刻出發。",
    lucas:"分鏡同場次已就位，準備開拍下一集。",
    victoria:"事業下一步，沿住呢條路行。",
    harrison:"放慢少少呼吸，我陪你一步一步整理。",
    sophie:"有咩想交低，直接講，我即刻分派同事做。",
    ryan:"一步一步累積，狀態越嚟越好。"
  };
  return map[c?.id]||`${c?.name||"同事"} 隨時準備好為你匯報。`;
}
function renderColleagueVisualSvg(c,task){
  const cid=c?.id||"claire";
  if(cid==="victoria"){
    return`<div class="vis-box"><div class="vis-head"><b>事業路徑</b><span>一步步進</span></div>
      <svg class="vis-svg" viewBox="0 0 360 128" role="img" aria-label="事業路徑階梯圖">
        <defs><linearGradient id="vgStep" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#34e0c8"/><stop offset="100%" stop-color="#14b8a6" stop-opacity="0.35"/></linearGradient></defs>
        <line x1="12" y1="118" x2="348" y2="118" stroke="#2c3035" stroke-width="1"/>
        <rect x="18" y="96" width="68" height="22" rx="7" fill="url(#vgStep)" fill-opacity="0.42"/>
        <rect x="102" y="76" width="68" height="42" rx="7" fill="url(#vgStep)" fill-opacity="0.62"/>
        <rect x="186" y="54" width="68" height="64" rx="7" fill="url(#vgStep)" fill-opacity="0.80"/>
        <rect x="270" y="30" width="72" height="88" rx="7" fill="url(#vgStep)"/>
        <text x="52" y="88" text-anchor="middle" fill="#e5e7eb" font-size="11.5" font-weight="700">履歷強化</text>
        <text x="136" y="68" text-anchor="middle" fill="#e5e7eb" font-size="11.5" font-weight="700">面試準備</text>
        <text x="220" y="46" text-anchor="middle" fill="#e5e7eb" font-size="11.5" font-weight="700">職涯規劃</text>
        <text x="306" y="22" text-anchor="middle" fill="#7ff0d4" font-size="11.5" font-weight="800">溝通拓展</text>
      </svg></div>`;
  }
  if(cid==="marcus"){
    const curMonth=hkMonthKey(Date.now()),cf=calcCashflow(expenses,curMonth);
    const maxV=Math.max(100,cf.income,cf.expense,Math.abs(cf.net));
    const hIn=Math.max(16,Math.round((cf.income/maxV)*76));
    const hOut=Math.max(16,Math.round((cf.expense/maxV)*76));
    const hNet=Math.max(16,Math.round((Math.abs(cf.net)/maxV)*76));
    return`<div class="vis-box"><div class="vis-head"><b>${Number(curMonth.slice(5))} 月收支視覺圖</b><span>草稿 ${drafts.length} 筆</span></div>
      <svg class="vis-svg" viewBox="0 0 360 128" role="img" aria-label="本月收支對比圖">
        <line x1="16" y1="108" x2="344" y2="108" stroke="#2c3035" stroke-width="1"/>
        <rect x="34" y="${108-hIn}" width="72" height="${hIn}" rx="8" fill="#34e0c8"/>
        <rect x="144" y="${108-hOut}" width="72" height="${hOut}" rx="8" fill="#ff8a7a" fill-opacity="0.85"/>
        <rect x="254" y="${108-hNet}" width="72" height="${hNet}" rx="8" fill="${cf.net>=0?"#e3b45c":"#f87171"}"/>
        <text x="70" y="${102-hIn}" text-anchor="middle" fill="#7ff0d4" font-size="11" font-weight="800">+$${Math.round(cf.income).toLocaleString()}</text>
        <text x="180" y="${102-hOut}" text-anchor="middle" fill="#fca5a5" font-size="11" font-weight="800">-$${Math.round(cf.expense).toLocaleString()}</text>
        <text x="290" y="${102-hNet}" text-anchor="middle" fill="#f5c66b" font-size="11" font-weight="800">${cf.net>=0?"+":"-"}$${Math.round(Math.abs(cf.net)).toLocaleString()}</text>
        <text x="70" y="123" text-anchor="middle" fill="#aeaeb2" font-size="11">本月收入</text>
        <text x="180" y="123" text-anchor="middle" fill="#aeaeb2" font-size="11">本月開支</text>
        <text x="290" y="123" text-anchor="middle" fill="#aeaeb2" font-size="11">淨結餘</text>
      </svg></div>`;
  }
  if(cid==="evelyn"){
    const pm=calcPaperMetrics(paperPortfolio);
    const hist=(paperPortfolio?.dailyHistory||[]).slice(-8);
    const pts=hist.length>=2?hist.map(h=>h.equity):[100,104,102,108,111,115];
    const minP=Math.min(...pts),maxP=Math.max(...pts),span=Math.max(1,maxP-minP);
    const poly=pts.map((v,i)=>{
      const x=20+Math.round((i/(pts.length-1))*320);
      const y=98-Math.round(((v-minP)/span)*64);
      return`${x},${y}`;
    }).join(" ");
    const area=`20,108 ${poly} 340,108`;
    return`<div class="vis-box"><div class="vis-head"><b>${pm.init>0?`虛擬倉淨值 US$${fmtNum(pm.equity,0)}`:"投資盯盤走勢"}</b><span class="${numCls(pm.pnl)}">${pm.init>0?(pm.retPct>=0?"+":"")+pm.retPct.toFixed(1)+"%":`關注 ${getAllTrackedSymbols().length} 隻`}</span></div>
      <svg class="vis-svg" viewBox="0 0 360 124" role="img" aria-label="投資走勢圖">
        <defs><linearGradient id="evArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#34e0c8" stop-opacity="0.38"/><stop offset="100%" stop-color="#34e0c8" stop-opacity="0"/></linearGradient></defs>
        <line x1="16" y1="108" x2="344" y2="108" stroke="#2c3035" stroke-width="1"/>
        <polygon points="${area}" fill="url(#evArea)"/>
        <polyline points="${poly}" fill="none" stroke="#34e0c8" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        <text x="20" y="20" fill="#aeaeb2" font-size="11">關注：${esc(getAllTrackedSymbols().slice(0,4).join(" · ")||"未加入")}</text>
      </svg></div>`;
  }
  if(cid==="vance"){
    const els=baziProfile?.lastChart?.elements||{金:2,木:2,水:1,火:2,土:1};
    const score=baziProfile?.lastDaily?.score;
    const keys=["金","木","水","火","土"],cols=["#f5c66b","#34e0c8","#60a5fa","#ff8a7a","#d6a26e"];
    const maxE=Math.max(3,...keys.map(k=>Number(els[k])||0));
    return`<div class="vis-box"><div class="vis-head"><b>五行能量分佈</b><span>${score?`今日運勢 ${score} 分`:"排盤即睇"}</span></div>
      <svg class="vis-svg" viewBox="0 0 360 124" role="img" aria-label="五行分佈圖">
        <line x1="16" y1="102" x2="344" y2="102" stroke="#2c3035" stroke-width="1"/>
        ${keys.map((k,i)=>{
          const v=Number(els[k])||0,h=Math.max(12,Math.round((v/maxE)*68)),x=28+i*64;
          return`<rect x="${x}" y="${102-h}" width="42" height="${h}" rx="7" fill="${cols[i]}" fill-opacity="0.86"/>
            <text x="${x+21}" y="${96-h}" text-anchor="middle" fill="#fff" font-size="11.5" font-weight="800">${v}</text>
            <text x="${x+21}" y="118" text-anchor="middle" fill="#aeaeb2" font-size="12" font-weight="700">${k}</text>`;
        }).join("")}
      </svg></div>`;
  }
  if(cid==="ryan"){
    const days=[6,5,4,3,2,1,0].map(off=>{
      const dt=hkDateIso(Date.now()-off*86400*1000);
      const st=Number(healthLogs?.[dt]?.steps)||0;
      const done=Boolean(fitness?.[dt]);
      return{lbl:dt.slice(8),st,done};
    });
    const maxS=Math.max(6000,...days.map(d=>d.st));
    return`<div class="vis-box"><div class="vis-head"><b>最近 7 日步數與打卡</b><span>${fitness[todayKey()]?"今日已打卡 ✓":"今日待打卡"}</span></div>
      <svg class="vis-svg" viewBox="0 0 360 124" role="img" aria-label="七日運動趨勢圖">
        <line x1="16" y1="102" x2="344" y2="102" stroke="#2c3035" stroke-width="1"/>
        ${days.map((d,i)=>{
          const h=Math.max(d.done?22:10,Math.round((d.st/maxS)*74)),x=22+i*46;
          return`<rect x="${x}" y="${102-h}" width="32" height="${h}" rx="6" fill="${d.done?"#34e0c8":"#3a3f47"}"/>
            <text x="${x+16}" y="118" text-anchor="middle" fill="#aeaeb2" font-size="11">${d.lbl}日</text>`;
        }).join("")}
      </svg></div>`;
  }
  const stepsByRole={
    claire:["晨間簡報","行程排序","團隊協調","老闆拍板"],
    alan:["讀書拆解","核心重點","金句筆記","即學即用"],
    nathan:["實時班次","步行預算","出門提醒","準時到站"],
    lucas:["故事靈感","分鏡設計","場景對白","成片剪輯"],
    harrison:["覺察情緒","釋放壓力","重整節奏","身心平衡"],
    sophie:["收齊指令","秒速分派","進度追蹤","結果匯報"]
  }[cid]||["資料整理","重點分析","行動方案","老闆確認"];
  return`<div class="vis-box"><div class="vis-head"><b>${esc(c?.role||"工作流程")}</b><span>4 步推進</span></div>
    <svg class="vis-svg" viewBox="0 0 360 124" role="img" aria-label="工作進度圖">
      <defs><linearGradient id="cgStep" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#34e0c8"/><stop offset="100%" stop-color="#14b8a6" stop-opacity="0.32"/></linearGradient></defs>
      <line x1="12" y1="114" x2="348" y2="114" stroke="#2c3035" stroke-width="1"/>
      ${stepsByRole.map((lbl,i)=>{
        const h=22+i*20,x=18+i*84;
        return`<rect x="${x}" y="${114-h}" width="68" height="${h}" rx="7" fill="url(#cgStep)" fill-opacity="${(0.42+i*0.19).toFixed(2)}"/>
          <text x="${x+34}" y="${106-h}" text-anchor="middle" fill="${i===3?"#7ff0d4":"#e5e7eb"}" font-size="11.5" font-weight="${i===3?"800":"700"}">${esc(lbl)}</text>`;
      }).join("")}
    </svg></div>`;
}
function buildVisualDeck(c,task){
  if(!task){
    const duty=duties.find(d=>d.id===c.id)||{on:true,schedule:"每日"};
    return[
      {kind:"overview",icon:"spark",tone:"teal",kicker:`${c.role}簡報`,title:colleagueMotto(c),speech:colleagueMotto(c),sub:`自動工作：${duty.on?"開":"關"} · ${duty.schedule}`,showVisual:true},
      {kind:"point",icon:"briefcase",tone:"sky",kicker:"核心職責",title:c.duty,metric:duty.schedule,body:`• 日常任務直接完成並入帳／寫入行事曆\n• 涉及真實金錢或訂位會先等你確認`,speech:`我嘅主要職責係：${c.duty}。`,barPct:85},
      {kind:"point",icon:"zap",tone:"teal",kicker:"即刻開工",title:`隨時吩咐 ${c.name}`,metric:"24/7 待命",body:`• 撳「吩咐 ${c.name}」或底部 ＋ 搵 Sophie\n• 支援廣東話語音、文字同影相`,speech:`Alex，隨時有嘢想交低就同我講！`,barPct:100}
    ];
  }
  const normalized=splitInlineSections(task.report||"");
  const rawLines=normalized.split("\n").map(s=>s.trim()).filter(Boolean);
  const firstRaw=rawLines[0]||task.text||"已完成整理";
  const headline=firstRaw.replace(/^結論先行[：:\s]*/,"").trim()||firstRaw;
  const points=[];
  let cur=null;
  const pushCur=()=>{if(cur&&(cur.title||cur.body))points.push(cur);cur=null};
  for(let i=1;i<rawLines.length;i++){
    const ln=rawLines[i];
    const secM=ln.match(/^【([^】]{1,28})】\s*(.*)$/);
    const numM=ln.match(/^(?:[-•*]|\d+[.、)])\s*(.+)$/);
    if(secM){
      pushCur();
      cur={title:secM[1].trim(),body:secM[2].trim()};
    }else if(/^結論先行[：:]/.test(ln)){
      pushCur();
      cur={title:"重點解讀",body:ln.replace(/^結論先行[：:\s]*/,"").trim()};
    }else if(numM){
      const content=numM[1].trim();
      const splitIdx=content.search(/[：:｜|]/);
      if(splitIdx>1&&splitIdx<20){
        pushCur();
        cur={title:content.slice(0,splitIdx).trim(),body:content.slice(splitIdx+1).trim()};
      }else if(!cur||cur.body.length>65){
        pushCur();
        cur={title:content.slice(0,18),body:content};
      }else{
        cur.body=(cur.body?cur.body+"\n":"")+content;
      }
    }else if(!cur){
      const splitIdx=ln.search(/[：:｜|]/);
      if(splitIdx>1&&splitIdx<20)cur={title:ln.slice(0,splitIdx).trim(),body:ln.slice(splitIdx+1).trim()};
      else cur={title:`重點 ${points.length+1}`,body:ln};
    }else if(cur.body.length<75&&!/^宜[：:]/.test(cur.body)){
      cur.body=(cur.body?cur.body+"\n":"")+ln;
    }else{
      pushCur();
      cur={title:`重點 ${points.length+1}`,body:ln};
    }
  }
  pushCur();
  const slides=[{
    kind:"summary",
    icon:"target",
    tone:"teal",
    kicker:"結論先行",
    title:headline,
    sub:points.length?`共 ${points.length} 張重點卡，撳「下一頁」逐張睇 →`:"已整理核心結論",
    dateText:new Date(task.at||Date.now()).toLocaleDateString("zh-HK")+" 交報告",
    speech:`Alex，呢件工作嘅結論係咁嘅：`,
    showVisual:true
  }];
  points.slice(0,10).forEach((pt,idx)=>{
    const combined=`${pt.title} ${pt.body}`;
    const meta=topicVisualMeta(combined);
    const metric=extractMetricSnippet(combined);
    const link=extractUrlFromText(combined);
    const cleanBody=pt.body.replace(/https?:\/\/[^\s)）\]】]+/gi,"").trim()||pt.title;
    const spoken=cleanBody.split(/[。！？\n]/)[0].trim().slice(0,64)||pt.title;
    const pctM=combined.match(/(\d{1,3}(?:\.\d+)?)%/);
    const barPct=pctM?Math.max(12,Math.min(100,Math.round(Number(pctM[1])))):Math.max(24,Math.min(96,88-idx*8));
    slides.push({
      kind:"point",
      icon:meta.icon,
      tone:meta.tone,
      kicker:`重點 ${idx+1}`,
      title:pt.title||`重點 ${idx+1}`,
      metric,
      body:cleanBody,
      link,
      linkLabel:"打開來源",
      barPct,
      speech:spoken
    });
  });
  return slides;
}
function extractTableItems(c,task){
  const items=[];
  if(task&&task.report){
    const slides=buildVisualDeck(c,task).slice(1);
    slides.forEach((s)=>{
      items.push({badgeIcon:s.icon||"pin",title:s.title,metric:s.metric||s.kicker,desc:s.body,link:s.link||"",linkLabel:s.link?"打開來源連結":""});
    });
  }
  if(!items.length){
    if(c.id==="evelyn"){
      (watch||[]).slice(0,6).forEach(w=>items.push({badgeIcon:"trend",title:w.code,metric:w.price?`${w.price}（${w.source||"Finnhub"}）`:"待更新報價",desc:`買入區 ${w.buy}｜目標 ${w.target}｜風險 ${w.risk}`,link:"",linkLabel:""}));
    }else if(c.id==="marcus"){
      [...drafts,...expenses].slice(0,8).forEach(x=>items.push({badgeIcon:"wallet",title:x.merchant||"收支項目",metric:`${txnKind(x)==="income"?"+":"-"}${money(x.amount)}`,desc:`${x.source||"記錄"}｜${x.status||"已入帳"}｜${hkDateIso(x.at)}`,link:"",linkLabel:""}));
    }else if(c.id==="vance"&&baziProfile?.lastChart){
      const ch=baziProfile.lastChart;
      [["compass","年柱",ch.yearPillar,"祖業與早年格局"],["briefcase","月柱",ch.monthPillar,"事業與人際宮位"],["spark","日柱",ch.dayPillar,`日主 ${ch.dayMaster}`],["moon","時柱",ch.hourPillar,"晚運與願景"]].forEach(([ic,k,v,d])=>items.push({badgeIcon:ic,title:`${k}：${v}`,metric:v,desc:d,link:"",linkLabel:""}));
    }
  }
  return items;
}
function downloadTableCsv(title,rows){
  const escCsv=v=>`"${String(v??"").replace(/"/g,'""')}"`;
  const lines=[["項目","關鍵數據","摘要","連結"].map(escCsv).join(",")];
  (rows||[]).forEach(r=>lines.push([r.title,r.metric,r.desc,r.link].map(escCsv).join(",")));
  const blob=new Blob(["\uFEFF"+lines.join("\n")],{type:"text/csv;charset=utf-8"});
  const url=URL.createObjectURL(blob);
  const a=document.createElement("a");
  a.href=url;a.download=`${String(title||"onecorp-table").replace(/[^\w\u4e00-\u9fff\-]+/g,"_")}.csv`;
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1200);
}
function renderSlideBodyVisual(sl){
  const raw=String(sl.body||"").trim();
  const yiji=renderYiJiPairHtml(raw);
  if(yiji){
    const rest=raw.replace(/宜[：:]\s*[^｜|\n]+[｜|\n]+\s*忌[：:]\s*[^\n]+/,"").trim();
    return yiji+(rest?`<div class="deck-bullets"><div class="deck-bullet-row"><span class="deck-bullet-ic">${uiIcon("bulb")}</span><span>${esc(rest)}</span></div></div>`:"");
  }
  const chunks=raw
    .split(/\n+/)
    .flatMap(ln=>ln.length>58?ln.split(/(?<=[。！？；])\s*/):[ln])
    .map(s=>s.replace(/^[•\-*]\s*/,"").trim())
    .filter(Boolean)
    .slice(0,4);
  if(chunks.length>=2){
    const rowIcons=[sl.icon||"pin","zap","check","bulb"];
    return`<div class="deck-bullets">${chunks.map((ch,i)=>`<div class="deck-bullet-row"><span class="deck-bullet-ic">${uiIcon(rowIcons[i%rowIcons.length])}</span><span>${esc(ch)}</span></div>`).join("")}</div>`;
  }
  return`<div class="deck-bullets"><div class="deck-bullet-row"><span class="deck-bullet-ic">${uiIcon(sl.icon||"pin")}</span><span>${esc(raw)}</span></div></div>`;
}
function renderDeckCardHtml(c,slides,pageIdx,showOverviewChart){
  const idx=Math.max(0,Math.min(slides.length-1,pageIdx));
  const sl=slides[idx];
  const dots=slides.map((_,i)=>`<button type="button" class="deck-dot ${i===idx?"on":""}" data-deck-dot="${i}" aria-label="第 ${i+1} 頁"></button>`).join("");
  let inner="";
  if(sl.kind==="overview"||sl.kind==="summary"){
    inner=`<div class="deck-kicker-row"><span class="deck-kicker">${uiIcon(sl.icon||"target","ui-ic-inline")}${esc(sl.kicker)}</span><span class="deck-count">${idx+1} / ${slides.length}</span></div>
      <div class="deck-headline">${esc(sl.title)}</div>
      ${sl.sub?`<p class="deck-sub">${esc(sl.sub)}</p>`:""}
      ${sl.dateText?`<p class="deck-date">${uiIcon("clock","ui-ic-inline")}${esc(sl.dateText)}</p>`:""}
      ${showOverviewChart?renderColleagueVisualSvg(c,null):""}`;
  }else{
    inner=`<div class="deck-kicker-row"><span class="deck-kicker">${uiIcon(sl.icon||"pin","ui-ic-inline")}${esc(sl.kicker)}</span><span class="deck-count">${idx+1} / ${slides.length}</span></div>
      <div class="deck-pt-head">
        <div class="deck-pt-title-wrap">
          <span class="deck-pt-icon ${sl.tone||"teal"}">${uiIcon(sl.icon||"pin")}</span>
          <b>${esc(sl.title)}</b>
        </div>
        ${sl.metric?`<span class="deck-metric">${esc(sl.metric)}</span>`:""}
      </div>
      ${renderSlideBodyVisual(sl)}
      ${sl.link?`<a class="deck-link-btn" href="${esc(sl.link)}" target="_blank" rel="noopener">${uiIcon("link","ui-ic-inline")}${esc(sl.linkLabel||"打開來源")} →</a>`:""}
      <div class="deck-meter"><i style="width:${sl.barPct||55}%"></i></div>`;
  }
  return`<div class="deck-card">${inner}
    <div class="deck-pager">
      <button type="button" id="rpPrev" class="deck-nav-btn" ${idx<=0?"disabled":""}>← 上一頁</button>
      <div class="deck-dots">${dots}</div>
      <button type="button" id="rpNext" class="deck-nav-btn next" ${idx>=slides.length-1?"disabled":""}>下一頁 →</button>
    </div>
  </div>`;
}
function exportRowHtml(){return`<div class="export-row">
  <button data-export="ppt">下載 PPT</button><button data-export="pdf">下載 PDF</button>
  <button data-export="script">Podcast 稿</button><button data-export="speak">廣東話播</button></div>
  <p class="hint" data-tts-status></p>`}
function bindExport(c,pages,title){
  $$("[data-export]").forEach(b=>b.onclick=()=>{
    const X=window.OneCorpExport;if(!X)return;
    if(b.dataset.export==="ppt")X.downloadPPT(pages,"onecorp-"+c.id+".pptx");
    if(b.dataset.export==="pdf")X.downloadPDF(pages,"onecorp-"+c.id+".pdf");
    if(b.dataset.export==="script")X.downloadScript(title,pages);
    if(b.dataset.export==="speak")X.speakCantonese(X.podcastScript(title,pages),
      document.querySelector("[data-tts-status]"))})}
let peopleListBuilt=false;
function renderPeopleRoster(){
  const list=$("#peopleList");
  if(!list)return;
  if(!peopleListBuilt){
    list.innerHTML=COLLEAGUES.map(x=>{const n=pendingBy(x.id);
      return`<button data-id="${x.id}" class="roster-pill-btn ${x.id===selectedId?"on":""}"><span class="roster-name">${esc(x.name)}</span>${n?`<span class="cnt">${n}</span>`:""}</button>`}).join("");
    $$("#peopleList [data-id]").forEach(b=>b.onclick=()=>{selectedId=b.dataset.id;peopleTab="簡報";reportPage=0;workToolsOpen=false;renderPeople();window.scrollTo(0,0)});
    peopleListBuilt=true;
    const initActive=list.querySelector(".roster-pill-btn.on");
    if(initActive&&initActive.scrollIntoView)requestAnimationFrame(()=>initActive.scrollIntoView({behavior:"auto",inline:"center",block:"nearest"}));
    return;
  }
  let activeBtn=null;
  $$("#peopleList [data-id]").forEach(b=>{
    const id=b.dataset.id,n=pendingBy(id);
    const isOn=id===selectedId;
    b.classList.toggle("on",isOn);
    if(isOn)activeBtn=b;
    let badge=b.querySelector(".cnt");
    if(n){
      if(!badge){badge=document.createElement("span");badge.className="cnt";b.appendChild(badge)}
      if(badge.textContent!==String(n))badge.textContent=String(n);
    }else if(badge){
      badge.remove();
    }
  });
  if(activeBtn&&activeBtn.scrollIntoView){
    activeBtn.scrollIntoView({behavior:"smooth",inline:"center",block:"nearest"});
  }
}
function alanBookReaderHtml(){
  return`<div class="card"><h3>Dr. Alan 幫你睇書列重點</h3>
    <p class="hint">輸入書名、貼章節內容，或者直接上載 PDF／TXT／MD 電子書（上限 10 MB），我幫你讀完整理成核心重點、金句同可執行行動，仲可以一撳匯出 PPT／PDF 或廣東話播。</p>
    <input id="alanBookTitle" placeholder="書名或主題（例：原子習慣 / 納瓦爾寶典）">
    <label class="file-btn" style="display:flex;align-items:center;justify-content:center;min-height:44px;margin:6px 0;padding:10px 12px;text-align:center">
      <span id="alanBookFileLabel">＋ 上載 PDF / TXT / MD 書檔（可選）</span>
      <input id="alanBookFile" type="file" accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown" hidden>
    </label>
    <textarea id="alanBookNotes" rows="3" placeholder="想特別聚焦邊方面？或者直接貼書中章節／筆記（可留空）"></textarea>
    <button class="primary" id="alanBookBtn" style="width:100%">交俾 Dr. Alan 睇書列重點</button>
    <p class="hint" id="alanBookStatus" style="margin:8px 0 0"></p>
  </div>`;
}
function bindAlanBookReader(){
  const btn=$("#alanBookBtn"),fileInp=$("#alanBookFile"),fileLbl=$("#alanBookFileLabel"),st=$("#alanBookStatus");
  if(!btn)return;
  let pickedFile=null;
  if(fileInp){
    fileInp.onchange=()=>{
      const f=fileInp.files&&fileInp.files[0];
      if(!f){pickedFile=null;if(fileLbl)fileLbl.textContent="＋ 上載 PDF / TXT / MD 書檔（可選）";return}
      if(f.size>10*1024*1024){
        pickedFile=null;fileInp.value="";
        if(st)st.textContent="檔案超過 10 MB，建議分章節上載或直接貼文字。";
        return;
      }
      pickedFile=f;
      if(fileLbl)fileLbl.textContent=`已揀：${f.name}（${(f.size/1024/1024).toFixed(2)} MB）`;
      if($("#alanBookTitle")&&!$("#alanBookTitle").value.trim()){
        $("#alanBookTitle").value=f.name.replace(/\.(pdf|txt|md)$/i,"");
      }
      if(st)st.textContent="";
    };
  }
  btn.onclick=async()=>{
    const title=($("#alanBookTitle")?.value||"").trim();
    const notes=($("#alanBookNotes")?.value||"").trim();
    if(!title&&!notes&&!pickedFile){
      if(st)st.textContent="請輸入書名、貼內容，或者上載書檔。";
      return;
    }
    btn.disabled=true;
    btn.textContent="Dr. Alan 閱讀整理中…";
    if(st)st.textContent=pickedFile?"正在上載並閱讀全書重點，請稍候…":"正在整理書本核心重點…";
    try{
      const payload={title,focus:notes,text:""};
      if(pickedFile){
        const isPdf=/\.pdf$/i.test(pickedFile.name)||pickedFile.type==="application/pdf";
        if(isPdf){
          const dataUrl=await new Promise((res,rej)=>{
            const r=new FileReader();
            r.onload=()=>res(String(r.result||""));
            r.onerror=()=>rej(new Error("讀取檔案失敗"));
            r.readAsDataURL(pickedFile);
          });
          payload.fileBase64=dataUrl;
          payload.mimeType="application/pdf";
          payload.fileName=pickedFile.name;
        }else{
          const txt=await pickedFile.text();
          payload.text=txt.slice(0,120000);
          payload.fileName=pickedFile.name;
        }
      }else if(notes.length>180){
        payload.text=notes.slice(0,120000);
        payload.focus="";
      }
      const headers={"Content-Type":"application/json"};
      if(window.__onecorpIdToken){
        try{const tok=await window.__onecorpIdToken(false);if(tok)headers.Authorization="Bearer "+tok}catch{}
      }
      showSentToast("✓ 已發出給 Dr. Alan 睇書整理");
      if(st)st.textContent="✓ 已發出請求，Dr. Alan 閱讀並整理緊重點…";
      const resp=await fetchWithTimeout("/api/alan/read-book",{method:"POST",headers,body:JSON.stringify(payload)},55000);
      const data=await resp.json().catch(()=>({}));
      if(!resp.ok||!data.report)throw new Error(data.error||("HTTP "+resp.status));
      const label=data.title||title||(pickedFile?pickedFile.name:"書本重點");
      const task={
        id:Date.now(),
        colleague:"alan",
        text:`睇書列重點：${label}`,
        status:"已完成",
        at:Date.now(),
        relay:[],
        report:data.report,
        feedback:[],
      };
      tasks.unshift(task);
      store.set("tasks",tasks);
      if($("#alanBookTitle"))$("#alanBookTitle").value="";
      if($("#alanBookNotes"))$("#alanBookNotes").value="";
      pickedFile=null;
      if(fileInp)fileInp.value="";
      if(fileLbl)fileLbl.textContent="＋ 上載 PDF / TXT / MD 書檔（可選）";
      if(st)st.textContent="已完成！重點筆記已存入 Dr. Alan 報告。";
      renderAll();
      reportPage=0;
      openReport(task,"簡報");
    }catch(e){
      if(st)st.textContent="整理失敗："+(e?.message||"請確認已登入雲端帳號後再試。");
    }finally{
      btn.disabled=false;
      btn.textContent="交俾 Dr. Alan 睇書列重點";
    }
  };
}
function renderPeople(){
  const c=byId(selectedId),mine=tasks.filter(t=>t.colleague===c.id),last=mine[0],duty=duties.find(d=>d.id===c.id);
  const workN=mine.length;
  renderPeopleRoster();
  const tabs=`<div class="person-tabs">${["簡報","吩咐 "+c.name,"工作 ("+workN+")"].map(t=>{
    const key=t.startsWith("吩咐")?"吩咐":t.startsWith("工作")?"工作":"簡報";
    return`<button data-ptab="${key}" class="${peopleTab===key?"on":""}">${t}</button>`}).join("")}</div>`;
  let body="";
  if(peopleTab==="簡報"){
    const slides=buildVisualDeck(c,last);
    const curIdx=Math.max(0,Math.min(slides.length-1,reportPage));
    const curSlide=slides[curIdx];
    const speechLine=curIdx===0?(last?curSlide.title:colleagueMotto(c)):curSlide.speech;
    body=`<div class="present-wrap"><div class="present-stage" id="presentStage"></div>
      <div class="present-name">${esc(c.name)}<span>${esc(c.role)}</span></div></div>
    <div class="speech-box" id="peopleSpeech">${esc(speechLine)}</div>
    ${renderDeckCardHtml(c,slides,curIdx,true)}
    ${last?`<div class="work-quick-bar">
      ${last.status==="等你批准"?`<button type="button" class="primary" id="approveBtn">✓ 批准，叫佢繼續</button>`:""}
      <button type="button" id="openFullReportBtn" class="${last.status==="等你批准"?"":"primary"}">打開完整報告（表格／對話） →</button>
    </div>`:""}`;
  }
  else if(peopleTab==="吩咐"){
    const quickMap={
      claire:["今日公司簡報","搵銅鑼灣晚餐餐廳","整理今日行程"],
      marcus:["幫我對今日數","食午飯洗咗75蚊","收到朋友過數120蚊"],
      evelyn:["分析關注股走勢","檢查模擬倉表現","今日有咩關注股新聞"],
      alan:["整理一本書核心重點","用廣東話講解投資概念"],
      vance:["算今日運程","睇吓下星期邊日好日","分析八字事業財運"],
      nathan:["查收工巴士班次","規劃聽日行程路線"],
      lucas:["寫一集一分鐘短劇分鏡","構思新短片題材"],
      victoria:["優化履歷重點","準備面試問答","規劃今年職涯目標"],
      harrison:["今日好攰想傾吓","教我點減壓放鬆"],
      sophie:["自動整理待辦事項","幫我分派今日任務"],
      ryan:["今日運動打卡","設計30分鐘居家訓練"]
    }[c.id]||["幫我整理重點","今日有咩建議"];
    body=`<div class="present-wrap"><div class="present-stage" id="presentStage"></div>
      <div class="present-name">${esc(c.name)}<span>${esc(c.role)}</span></div></div>
    <div class="speech-box">Alex，有咩想交俾我跟進？直接打字或者撳下面快捷項目，我即刻幫你做。</div>
    ${c.id==="alan"?alanBookReaderHtml():""}
    ${c.id==="vance"?vanceBaziHtml():""}
    <div class="wide-chat-card">
      <div id="orderSentBox"></div>
      <div class="chip-row">${quickMap.map(x=>`<button type="button" class="chip order-chip">${esc(x)}</button>`).join("")}</div>
      <div class="composer-voice-hint" id="orderVoiceHint"></div>
      <div class="composer-attach-preview" id="orderAttachPrev"></div>
      <input type="file" id="orderImgInput" accept="image/*" hidden>
      <div class="chat-composer">
        <div class="composer-tools">
          <button type="button" class="composer-icon-btn" id="orderMicBtn" aria-label="廣東話語音輸入" title="廣東話語音輸入">${uiIcon("mic")}</button>
          <button type="button" class="composer-icon-btn" id="orderImgBtn" aria-label="附上相片或截圖" title="附上相片或截圖">${uiIcon("camera")}</button>
        </div>
        <textarea id="orderText" rows="2" placeholder="吩咐 ${esc(c.name)}…講廣東話或傳相都得"></textarea>
        <button type="button" class="chat-send-btn" id="orderBtn">➤ 發送</button>
      </div>
    </div>`;
  }
  else{
    const cardsHtml=mine.length?mine.map(t=>{
      const isWait=t.status==="等你批准";
      const rowsN=extractTableItems(c,t).length;
      const msgN=(t.feedback?.length||0)+1;
      const dStr=new Date(t.at||Date.now()).toLocaleDateString("zh-HK",{month:"numeric",day:"numeric"});
      const preview=String(t.report||"").split("\n").slice(0,2).join(" ").replace(/^結論先行[：:\s]*/,"").slice(0,95);
      return`<div class="work-card ${isWait?"is-wait":""}">
        <div class="work-tags">
          <span class="wk-st ${isWait?"wait":"done"}">${esc(t.status||"已完成")}</span>
          <span class="wk-meta">${esc(dStr)} · ${t.relay?.length?"團隊協作":"即時匯報"}</span>
        </div>
        <h3 class="work-title">${esc(t.text)}</h3>
        <p class="work-prev">${esc(preview)}</p>
        <div class="work-foot">
          <span class="wk-counts">表格 ${rowsN} 行 · 對話 ${msgN} 句</span>
          <button type="button" class="wk-open-link" data-wk-open="${t.id}">睇報告 →</button>
        </div>
        ${isWait?`<div class="work-actions">
          <button type="button" class="primary wk-approve" data-wk-approve="${t.id}">✓ 批准，叫佢繼續</button>
          <button type="button" class="wk-sec" data-wk-open="${t.id}">先睇報告</button>
        </div>`:""}
      </div>`;
    }).join("")
    :`<div class="card empty"><p>暫時未有 ${esc(c.name)} 嘅工作報告。</p><button type="button" class="primary" id="wkGoOrder">去吩咐 ${esc(c.name)} 開工</button></div>`;
    body=`<div class="wk-toolbar">
      <button type="button" class="wk-tool-toggle ${workToolsOpen?"on":""}" id="wkToolsToggle">${workToolsOpen?"收起":"打開"} ${esc(c.name)} 專屬工具與自動工作</button>
    </div>
    ${workToolsOpen?`<div id="workToolsArea">${moreHtml(c,duty)}</div>`:""}
    <div id="workCardsArea">${cardsHtml}</div>`;
  }
  $("#colleagueBody").innerHTML=tabs+body;
  $$("[data-ptab]").forEach(b=>b.onclick=()=>{peopleTab=b.dataset.ptab;reportPage=0;renderPeople()});
  const sheetOpen=!$("#sheet")?.classList.contains("hidden");
  if(peopleTab==="簡報"||peopleTab==="吩咐"){
    if(!sheetOpen&&window.OneCorp3D){
      requestAnimationFrame(()=>{
        if(!$("#sheet")?.classList.contains("hidden"))return;
        const st=$("#presentStage");
        const spText=($("#colleagueBody .speech-box")?.textContent||"").trim();
        if(st&&window.OneCorp3D)OneCorp3D.present(st,c,{speechText:spText});
      });
    }
    if(peopleTab==="吩咐"&&c.id==="alan")bindAlanBookReader();
    if(peopleTab==="吩咐"&&c.id==="vance")bindVanceBazi(()=>renderPeople());
    if(peopleTab==="簡報"){
      const slides=buildVisualDeck(c,last);
      const rp=$("#rpPrev"),rn=$("#rpNext");
      if(rp)rp.onclick=()=>{reportPage=Math.max(0,reportPage-1);renderPeople()};
      if(rn)rn.onclick=()=>{reportPage=Math.min(slides.length-1,reportPage+1);renderPeople()};
      $$("[data-deck-dot]").forEach(d=>d.onclick=()=>{reportPage=Number(d.dataset.deckDot)||0;renderPeople()});
      const ab=$("#approveBtn");if(ab)ab.onclick=()=>{if(last)approveTaskAndContinue(last,()=>renderPeople())};
      const ofr=$("#openFullReportBtn");if(ofr&&last)ofr.onclick=()=>{reportPage=0;openReport(last,"簡報")};
    }
    if(peopleTab==="吩咐"){
      $$(".order-chip").forEach(b=>b.onclick=()=>{const inp=$("#orderText");if(inp){inp.value=b.textContent;inp.focus()}});
      const ob=$("#orderBtn");
      const oi=$("#orderText");
      bindVoiceDictation($("#orderMicBtn"),oi,$("#orderVoiceHint"));
      const orderAttach=bindImageAttach($("#orderImgBtn"),$("#orderImgInput"),$("#orderAttachPrev"));
      const sendOrder=async()=>{
        if(!ob||ob.disabled)return;
        const v=(oi?.value||"").trim();
        const img=orderAttach.get();
        if(!v&&!img){oi?.focus();return}
        const origLabel=ob.textContent;
        ob.disabled=true;
        ob.textContent="已發出…";
        showSentToast(`✓ 已發出給 ${c.name}`);
        renderSentReceipt($("#orderSentBox"),c.name,v,Boolean(img),`${c.name} 處理緊…`);
        const sp=$("#colleagueBody .speech-box");
        const ack=`✓ 已收到！${c.name} 正在理解你嘅意思${img?"同睇緊你張相":""}並即時處理，請等幾秒…`;
        if(sp)sp.textContent=ack;
        if(window.OneCorp3D?.speak)window.OneCorp3D.speak(ack);
        try{
          if(oi)oi.value="";
          orderAttach.clear();
          await createTask(c,v,false,img);
        }catch(err){
          if(sp)sp.textContent=`未能發送：${err?.message||"請檢查連線後再試"}`;
          if(oi&&!oi.value)oi.value=v;
        }finally{
          if(document.body.contains(ob)){ob.disabled=false;ob.textContent=origLabel}
        }
      };
      if(ob)ob.onclick=sendOrder;
      if(oi)oi.onkeydown=e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();sendOrder()}};
    }
  }
  if(peopleTab==="工作"){
    if(!sheetOpen&&window.OneCorp3D?.stopPresent)window.OneCorp3D.stopPresent();
    const tt=$("#wkToolsToggle");
    if(tt)tt.onclick=()=>{workToolsOpen=!workToolsOpen;renderPeople()};
    if(workToolsOpen)bindMore(c);
    const go=$("#wkGoOrder");if(go)go.onclick=()=>{peopleTab="吩咐";renderPeople()};
    $$("[data-wk-open]").forEach(b=>b.onclick=()=>{
      const t=tasks.find(x=>String(x.id)===String(b.dataset.wkOpen));
      if(t){reportPage=0;openReport(t,"簡報")}
    });
    $$("[data-wk-approve]").forEach(b=>b.onclick=()=>{
      const t=tasks.find(x=>String(x.id)===String(b.dataset.wkApprove));
      if(t)approveTaskAndContinue(t,()=>renderPeople());
    });
  }
}
let workSub="表格";
function tableHtml(c){
  if(c.id==="claire"){
    const liveSearch=window.OneCorpFeatures?window.OneCorpFeatures.clairePlacesHtml():"";
    return`${liveSearch || '<p class="hint">撳下面同 Claire 傾計，話佢知想搵邊區餐廳或幫你整理簡報。</p>'}`}
  if(c.id==="marcus")return`<table><tr><th>項目</th><th>金額</th><th>狀態</th></tr>
    ${[...drafts,...expenses].slice(0,12).map(x=>`<tr><td>${esc(x.merchant)}</td><td>${money(x.amount)}</td><td>${esc(x.status||"已入帳")}</td></tr>`).join("")||'<tr><td colspan="3">未有記錄</td></tr>'}</table>`;
  if(c.id==="evelyn")return watchHtml();
  if(c.id==="vance")return vanceBaziHtml();
  if(c.id==="nathan"&&window.OneCorpFeatures)return window.OneCorpFeatures.nathanRouteHtml(tasks.filter(t=>t.colleague==="nathan").slice(0,5));
  if(c.id==="lucas"&&window.OneCorpFeatures)return window.OneCorpFeatures.lucasStudioHtml(episodes);
  return`<table><tr><th>項目</th><th>內容</th></tr><tr><td>職責</td><td>${c.duty}</td></tr>
  <tr><td>自動工作</td><td>${esc(duties.find(d=>d.id===c.id).schedule)}</td></tr>
  <tr><td>紅線</td><td>郁錢／買賣／訂位等老闆批准</td></tr></table>`}
function bindTable(c,refresh){refresh=refresh||renderPeople;
  if(c.id==="evelyn"){bindWatch(refresh);return}
  if(c.id==="vance"){bindVanceBazi(refresh);return}
  if(c.id==="nathan"&&window.OneCorpFeatures){window.OneCorpFeatures.bindNathanRoute(refresh,txt=>createTask(byId("nathan"),txt));return}
  if(c.id==="lucas"&&window.OneCorpFeatures){window.OneCorpFeatures.bindLucasStudio(episodes,v=>store.set("episodes",v),refresh);return}
  if(c.id!=="claire")return;
  if(window.OneCorpFeatures)window.OneCorpFeatures.bindClairePlaces(refresh)}

/* ---- Master Vance 時辰八字排盤 ＋ 每日運程 ＋ 算命詳批 ---- */
const SHICHEN_OPTIONS=[
  ["","不清楚時辰（三柱排盤）"],
  ["0","子時（23:00–00:59）"],["2","丑時（01:00–02:59）"],["4","寅時（03:00–04:59）"],
  ["6","卯時（05:00–06:59）"],["8","辰時（07:00–08:59）"],["10","巳時（09:00–10:59）"],
  ["12","午時（11:00–12:59）"],["14","未時（13:00–14:59）"],["16","申時（15:00–16:59）"],
  ["18","酉時（17:00–18:59）"],["20","戌時（19:00–20:59）"],["22","亥時（21:00–22:59）"]
];
let vanceTargetDateState={day:todayKey(),date:todayKey()};
let autoVanceTriedDate="";
let autoVanceRunning=false;

function mergeDailyBaziPayload(payload){
  if(!payload||typeof payload!=="object"||!payload.daily)return false;
  const targetDate=String(payload.targetDate||todayKey()).slice(0,10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(targetDate))return false;
  const prevDate=String(baziProfile?.lastDailyDate||"");
  if(prevDate&&prevDate>targetDate)return false;
  baziProfile={
    ...(baziProfile||defaultBaziProfile()),
    ...(payload.chart?{lastChart:payload.chart}:{}),
    lastDaily:payload.daily,
    lastDailyDate:targetDate,
    lastTodayPillar:payload.todayPillar||baziProfile?.lastTodayPillar||"",
  };
  vanceTargetDateState={day:todayKey(),date:todayKey()};
  store.set("baziProfile",baziProfile);
  return true;
}

async function autoRefreshVanceToday(){
  if(autoVanceRunning)return false;
  if(typeof window.__onecorpIsVerifiedOwner!=="function"||!window.__onecorpIsVerifiedOwner())return false;
  const curToday=todayKey();
  const bp=baziProfile||defaultBaziProfile();
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(bp.birthDate||"")))return false;
  if(bp.lastDailyDate===curToday||autoVanceTriedDate===curToday)return false;
  autoVanceTriedDate=curToday;
  autoVanceRunning=true;
  try{
    const headers={"Content-Type":"application/json"};
    if(window.__onecorpIdToken){const tok=await window.__onecorpIdToken(false);if(tok)headers.Authorization="Bearer "+tok}
    const r=await fetchWithTimeout("/api/vance/bazi",{
      method:"POST",
      headers,
      body:JSON.stringify({
        mode:"daily",
        birthDate:bp.birthDate,
        birthHour:bp.birthHour===""||bp.birthHour===null||bp.birthHour===undefined?null:Number(bp.birthHour),
        gender:bp.gender==="女"?"女":"男",
        targetDate:curToday,
        question:bp.question||"",
      }),
    },32000);
    const j=await r.json().catch(()=>({}));
    if(r.ok&&j.ok&&j.daily){
      mergeDailyBaziPayload(j);
      renderAll();
      if($("#view-tools")?.classList.contains("active")&&toolTab==="extra"&&extraToolSub==="vance")renderTools();
      window.OneCorpFeatures?.syncRemindersToServer?.().catch(()=>{});
      return true;
    }
    autoVanceTriedDate="";
    return false;
  }catch{
    autoVanceTriedDate="";
    return false;
  }finally{
    autoVanceRunning=false;
  }
}

function vanceBaziHtml(){
  const bp=baziProfile||defaultBaziProfile();
  const ch=bp.lastChart;
  const dy=bp.lastDaily;
  const curToday=todayKey();
  if(vanceTargetDateState.day!==curToday)vanceTargetDateState={day:curToday,date:curToday};
  const tDate=vanceTargetDateState.date||curToday;
  const isStaleDaily=Boolean(dy&&bp.lastDailyDate&&bp.lastDailyDate!==curToday);
  const chartBlock=ch?`
    <div class="subcard" style="margin-top:10px">
      <div class="gmp-sec-head" style="margin-bottom:8px">
        <h4 style="margin:0">四柱八字命盤（生肖屬${esc(ch.zodiac||"")}）</h4>
        <span class="ledger-tag">日主：${esc(ch.dayMaster||"—")}</span>
      </div>
      <div class="bazi-grid">
        <div class="bazi-pillar"><small>年柱</small><b>${esc(ch.yearPillar||"—")}</b></div>
        <div class="bazi-pillar"><small>月柱</small><b>${esc(ch.monthPillar||"—")}</b></div>
        <div class="bazi-pillar active"><small>日柱（命主）</small><b>${esc(ch.dayPillar||"—")}</b></div>
        <div class="bazi-pillar"><small>時柱</small><b>${esc(ch.hourPillar||"未知")}</b></div>
      </div>
      ${ch.elements?`<div class="bazi-els">${["金","木","水","火","土"].map(k=>`<span>${k} <b>${ch.elements[k]??0}</b></span>`).join("")}</div>`:""}
    </div>`:"";
  const dailyBlock=dy?`
    <div class="subcard" style="margin-top:10px;border-color:rgba(227,180,92,.45)">
      <div class="gmp-sec-head" style="margin-bottom:6px">
        <h4 style="margin:0;color:var(--gold-soft)">${uiIcon("spark","ui-ic-inline")}${esc(bp.lastDailyDate||curToday)} ${isStaleDaily?`運程紀錄（今日 ${curToday} 待更新）`:"每日運程"}</h4>
        <span class="bazi-score">${Number(dy.score)||78} 分</span>
      </div>
      ${bp.lastTodayPillar?`<p class="compact-hint-row">${uiIcon("calendar")}<span>流日：${esc(bp.lastTodayPillar)}</span></p>`:""}
      <div class="vis-luck-grid">
        <div class="vis-luck-tile"><div class="luck-ic">${uiIcon("palette")}</div><small>幸運色</small><b>${esc(dy.luckColor||"—")}</b></div>
        <div class="vis-luck-tile"><div class="luck-ic">${uiIcon("compass")}</div><small>今日吉方</small><b>${esc(dy.luckDir||"—")}</b></div>
        <div class="vis-luck-tile"><div class="luck-ic">${uiIcon("hash")}</div><small>幸運數字</small><b>${esc(dy.luckNumber||"—")}</b></div>
      </div>
      <div class="vis-yiji-grid">
        <div class="vis-yiji-pill good"><small>${uiIcon("check")}今日宜</small><b>${esc(dy.suitable||"—")}</b></div>
        <div class="vis-yiji-pill bad"><small>${uiIcon("ban")}今日忌</small><b>${esc(dy.avoid||"—")}</b></div>
      </div>
      ${dy.report?`<div style="margin-top:8px">${fmtVisualBlocks(dy.report)}</div>`:""}
    </div>`:"";
  return`<div class="card">
    <h3>${uiIcon("compass","ui-ic-inline")}Master Vance｜八字 & 運程</h3>
    <p class="compact-hint-row">${uiIcon("spark")}<span>揀出生日期與時辰，自動跳去今日並推算四柱八字與運程卡。</span></p>
    <div class="form-grid-2" style="margin-bottom:8px">
      <label><small>${uiIcon("calendar","ui-ic-inline")}西曆出生日期 *</small><input id="vanceBirthDate" type="date" value="${esc(bp.birthDate||"")}"></label>
      <label><small>${uiIcon("user","ui-ic-inline")}性別</small><select id="vanceGender">
        <option value="男" ${bp.gender!=="女"?"selected":""}>男命（乾造）</option>
        <option value="女" ${bp.gender==="女"?"selected":""}>女命（坤造）</option>
      </select></label>
    </div>
    <div class="form-grid-2" style="margin-bottom:8px">
      <label><small>${uiIcon("clock","ui-ic-inline")}出生時辰</small><select id="vanceBirthHour">
        ${SHICHEN_OPTIONS.map(([val,lbl])=>`<option value="${val}" ${String(bp.birthHour??"")===val?"selected":""}>${lbl}</option>`).join("")}
      </select></label>
      <label><small>${uiIcon("calendar","ui-ic-inline")}測算日期</small><input id="vanceTargetDate" type="date" value="${esc(tDate)}"></label>
    </div>
    <input id="vanceQuestion" placeholder="想問咩？（選填：事業／財運／投資／感情）" value="${esc(bp.question||"")}">
    <div class="btn-grid-2" style="margin-top:6px">
      <button type="button" class="primary" id="vanceDailyBtn">${uiIcon("spark","ui-ic-inline")}算每日運程</button>
      <button type="button" id="vanceChartBtn">${uiIcon("compass","ui-ic-inline")}八字詳批</button>
    </div>
    <p class="hint" id="vanceBaziStatus" style="margin:8px 0 0">${autoVanceRunning?`Master Vance 自動推算緊今日（${curToday}）運程…`:""}</p>
    ${chartBlock}
    ${dailyBlock}
  </div>`;
}
function bindVanceBazi(refresh){
  const tDateInput=$("#vanceTargetDate");
  if(tDateInput)tDateInput.onchange=e=>{vanceTargetDateState={day:todayKey(),date:(e.target.value||todayKey()).trim()}};
  const runBazi=async(mode)=>{
    const birthDate=($("#vanceBirthDate")?.value||"").trim();
    const birthHour=$("#vanceBirthHour")?.value??"";
    const gender=$("#vanceGender")?.value==="女"?"女":"男";
    const targetDate=($("#vanceTargetDate")?.value||todayKey()).trim();
    const question=($("#vanceQuestion")?.value||"").trim();
    const st=$("#vanceBaziStatus");
    if(!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)){
      if(st)st.textContent="請先揀你嘅西曆出生日期。";
      return;
    }
    baziProfile={...(baziProfile||defaultBaziProfile()),birthDate,birthHour,gender,question};
    store.set("baziProfile",baziProfile);
    const dBtn=$("#vanceDailyBtn"),cBtn=$("#vanceChartBtn");
    if(dBtn)dBtn.disabled=true;
    if(cBtn)cBtn.disabled=true;
    showSentToast(mode==="daily"?"已發出給 Master Vance 算運程":"已發出給 Master Vance 排八字");
    if(st)st.textContent=mode==="daily"?"已發出請求，Master Vance 推算緊流日干支與今日運程…":"已發出請求，Master Vance 排緊四柱八字並撰寫命理詳批…";
    try{
      let data=null,lastErr=null;
      for(let attempt=0;attempt<2;attempt++){
        try{
          const headers={"Content-Type":"application/json"};
          if(window.__onecorpIdToken){const tok=await window.__onecorpIdToken(attempt>0);if(tok)headers.Authorization="Bearer "+tok}
          const r=await fetchWithTimeout("/api/vance/bazi",{method:"POST",headers,body:JSON.stringify({mode,birthDate,birthHour:birthHour===""?null:Number(birthHour),gender,targetDate,question})},35000);
          const j=await r.json().catch(()=>({}));
          if(!r.ok||!j.ok){
            if((r.status===502||r.status===503||r.status===401)&&attempt===0){
              lastErr=new Error(j.error||("HTTP "+r.status));
              await warmBackend(true);
              await new Promise(res=>setTimeout(res,900));
              continue;
            }
            throw new Error(j.error||("HTTP "+r.status));
          }
          data=j;
          break;
        }catch(err){
          lastErr=err;
          const isNet=/load failed|failed to fetch|networkerror|network request failed/i.test(String(err?.message||""));
          if(isNet&&attempt===0){
            await warmBackend(true);
            await new Promise(res=>setTimeout(res,1200));
            continue;
          }
          throw err;
        }
      }
      if(!data)throw lastErr||new Error("未能取得 Master Vance 推算結果");
      if(data.chart)baziProfile.lastChart=data.chart;
      if(mode==="daily"&&data.daily){
        baziProfile.lastDaily=data.daily;
        baziProfile.lastDailyDate=data.targetDate||targetDate;
        baziProfile.lastTodayPillar=data.todayPillar||"";
        vanceTargetDateState={day:todayKey(),date:data.targetDate||targetDate};
      }
      store.set("baziProfile",baziProfile);
      window.OneCorpFeatures?.syncRemindersToServer?.().catch(()=>{});
      const reportText=mode==="daily"
        ?`${data.targetDate} 綜合運勢 ${data.daily?.score||78} 分（幸運色：${data.daily?.luckColor||"—"}｜吉方：${data.daily?.luckDir||"—"}｜幸運數字：${data.daily?.luckNumber||"—"}）。\n`+
          `【四柱八字】年 ${data.chart?.yearPillar}｜月 ${data.chart?.monthPillar}｜日 ${data.chart?.dayPillar}｜時 ${data.chart?.hourPillar}（日主 ${data.chart?.dayMaster}）\n`+
          `【今日宜忌】宜：${data.daily?.suitable||"—"}｜忌：${data.daily?.avoid||"—"}\n`+
          (data.daily?.report||"")
        :`【四柱八字】年 ${data.chart?.yearPillar}｜月 ${data.chart?.monthPillar}｜日 ${data.chart?.dayPillar}｜時 ${data.chart?.hourPillar}（日主 ${data.chart?.dayMaster}｜生肖屬${data.chart?.zodiac}）\n`+
          (data.report||"");
      const task={
        id:Date.now(),
        colleague:"vance",
        text:mode==="daily"?`Master Vance 每日運程（${data.targetDate||targetDate}）`:`Master Vance 時辰八字算命詳批`,
        status:"已完成",
        at:Date.now(),
        relay:[],
        feedback:[],
        report:reportText,
      };
      tasks.unshift(task);
      store.set("tasks",tasks);
      renderAll();
      if(refresh)refresh();
      if(mode==="chart"){reportPage=0;openReport(task,"簡報")}
      else{const st2=$("#vanceBaziStatus");if(st2)st2.textContent=`已完成 ${data.targetDate||targetDate} 運程計算，同時已存入 Master Vance 報告。`}
    }catch(e){
      if(st)st.textContent="推算失敗："+(e?.message||"請確認已登入雲端帳號後再試。");
    }finally{
      if(dBtn)dBtn.disabled=false;
      if(cBtn)cBtn.disabled=false;
    }
  };
  const dBtn=$("#vanceDailyBtn"),cBtn=$("#vanceChartBtn");
  if(dBtn)dBtn.onclick=()=>runBazi("daily");
  if(cBtn)cBtn.onclick=()=>runBazi("chart");
}

function getAllTrackedSymbols(){
  const set=new Set();
  (watch||[]).forEach(w=>{const s=String(w?.code||"").trim().toUpperCase();if(/^[A-Z0-9.\-]{1,12}$/.test(s))set.add(s)});
  (holdings||[]).forEach(h=>{const s=String(h?.code||h?.symbol||"").trim().toUpperCase();if(/^[A-Z0-9.\-]{1,12}$/.test(s))set.add(s)});
  (paperPortfolio?.positions||[]).forEach(p=>{const s=String(p?.symbol||"").trim().toUpperCase();if(/^[A-Z0-9.\-]{1,12}$/.test(s))set.add(s)});
  return Array.from(set).slice(0,12);
}
function calcPaperMetrics(p){
  const init=Number(p?.initialCash)||0;
  const cash=Number(p?.cash)||0;
  const pos=Array.isArray(p?.positions)?p.positions:[];
  let holdVal=0,dayPnl=0,prevHoldVal=0,hasPrev=false;
  pos.forEach(x=>{
    const sh=Number(x.shares)||0;
    const px=Number(x.lastPrice)||Number(x.avgCost)||0;
    const prev=Number(x.prevClose)>0?Number(x.prevClose):px;
    if(Number(x.prevClose)>0)hasPrev=true;
    holdVal+=sh*px;
    prevHoldVal+=sh*prev;
    dayPnl+=sh*(px-prev);
  });
  const equity=Math.round((cash+holdVal)*100)/100;
  const pnl=init>0?Math.round((equity-init)*100)/100:0;
  const retPct=init>0?Math.round((pnl/init)*10000)/100:0;
  dayPnl=Math.round(dayPnl*100)/100;
  const prevEq=cash+prevHoldVal;
  const dayRetPct=prevEq>0?Math.round((dayPnl/prevEq)*10000)/100:0;
  return{init,cash,holdVal:Math.round(holdVal*100)/100,equity,pnl,retPct,dayPnl,dayRetPct,hasPrev};
}
let evLiveTimer=null,evLiveBusy=false,evSkipNextPollSync=false,evResetEpoch=0,evAutoTradeBanner="",evLiveFollowTimer=null,evWatchRefreshFn=null,evPanelSub="positions",evDiagnostics=null,moneyShowAll=false;
const CLIENT_US_HOLIDAYS=new Set(["2026-01-01","2026-01-19","2026-02-16","2026-04-03","2026-05-25","2026-06-19","2026-07-03","2026-09-07","2026-11-26","2026-12-25","2027-01-01","2027-01-18","2027-02-15","2027-03-26","2027-05-31","2027-06-18","2027-07-05","2027-09-06","2027-11-25","2027-12-24"]);
const CLIENT_US_EARLY_CLOSES=new Set(["2026-11-27","2026-12-24","2027-07-02","2027-11-26"]);
function addIsoDaysClient(iso,delta){
  const m=String(iso||"").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(!m)return String(iso||"");
  return new Date(Date.UTC(+m[1],+m[2]-1,+m[3]+delta)).toISOString().slice(0,10);
}
function isUsTradingDayClient(iso){
  const m=String(iso||"").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(!m)return true;
  const wd=new Date(Date.UTC(+m[1],+m[2]-1,+m[3])).getUTCDay();
  return wd!==0&&wd!==6&&!CLIENT_US_HOLIDAYS.has(iso);
}
function getClientUsSession(){
  try{
    const parts=new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",weekday:"short",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",timeZoneName:"short",hour12:false}).formatToParts(new Date());
    const get=t=>parts.find(x=>x.type===t)?.value||"";
    const wd={Sun:0,Mon:1,Tue:2,Wed:3,Thu:4,Fri:5,Sat:6}[get("weekday")]??0;
    const hh=parseInt(get("hour"),10)%24,mm=parseInt(get("minute"),10)||0,mins=hh*60+mm;
    const etDate=`${get("year")}-${get("month")}-${get("day")}`;
    const et=`${String(hh).padStart(2,"0")}:${String(mm).padStart(2,"0")} ${get("timeZoneName")||"ET"}`;
    const nextDate=addIsoDaysClient(etDate,1);
    const nextOpen=isUsTradingDayClient(nextDate);
    if(wd===6)return{session:"WEEKEND",cls:"weekend",icon:"pause",label:"週末休市",et,tradingDate:etDate,isTradeable:false};
    if(wd===0){
      if(mins>=1260&&nextOpen)return{session:"OVERNIGHT",cls:"overnight",icon:"moon",label:"夜盤",et,tradingDate:nextDate,isTradeable:true};
      return{session:mins>=1260?"HOLIDAY_EVE":"WEEKEND",cls:"weekend",icon:"pause",label:mins>=1260?"假期前休市":"週末休市",et,tradingDate:etDate,isTradeable:false};
    }
    if(CLIENT_US_HOLIDAYS.has(etDate)){
      if(mins>=1260&&wd<=4&&nextOpen)return{session:"OVERNIGHT",cls:"overnight",icon:"moon",label:"夜盤",et,tradingDate:nextDate,isTradeable:true};
      return{session:"HOLIDAY",cls:"weekend",icon:"pause",label:"美股假期休市",et,tradingDate:etDate,isTradeable:false};
    }
    const early=CLIENT_US_EARLY_CLOSES.has(etDate);
    const regEnd=early?780:960,afterEnd=early?1020:1200;
    if(mins<240)return{session:"OVERNIGHT",cls:"overnight",icon:"moon",label:"夜盤",et,tradingDate:etDate,isTradeable:true};
    if(mins<570)return{session:"PRE",cls:"pre",icon:"sun",label:"盤前",et,tradingDate:etDate,isTradeable:true};
    if(mins<regEnd)return{session:"REGULAR",cls:"reg",icon:"bell",label:early?"正常盤(早收)":"正常盤",et,tradingDate:etDate,isTradeable:true};
    if(mins<afterEnd)return{session:"AFTER",cls:"after",icon:"sunset",label:early?"盤後(早收)":"盤後",et,tradingDate:etDate,isTradeable:true};
    if(mins<1260)return{session:"PAUSE",cls:"weekend",icon:"pause",label:"維護暫停",et,tradingDate:etDate,isTradeable:false};
    if(wd<=4&&nextOpen)return{session:"OVERNIGHT",cls:"overnight",icon:"moon",label:"夜盤",et,tradingDate:nextDate,isTradeable:true};
    return{session:wd===5?"WEEKEND":"HOLIDAY_EVE",cls:"weekend",icon:"pause",label:wd===5?"週末休市":"假期前休市",et,tradingDate:etDate,isTradeable:false};
  }catch{return{session:"REGULAR",cls:"reg",icon:"trend",label:"正常盤",et:"",isTradeable:true}}
}
function stripSessionEmoji(lbl){
  return String(lbl||"").replace(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF\uFE0F]/gu,"").trim();
}
function calcClientSessionBucket(list){
  const wins=list.filter(t=>t.pnl>0),losses=list.filter(t=>t.pnl<0);
  const gW=wins.reduce((s,t)=>s+t.pnl,0),gL=Math.abs(losses.reduce((s,t)=>s+t.pnl,0));
  return{
    closed:list.length,
    winRate:list.length?Math.round((wins.length/list.length)*100):null,
    pf:gL>0?Math.round((gW/gL)*100)/100:(gW>0?9.99:null),
    pnl:Math.round(list.reduce((s,t)=>s+t.pnl,0)*100)/100,
  };
}
function calcClientTradingStats(p){
  const trades=Array.isArray(p?.trades)?p.trades:[];
  const closed=trades.filter(t=>t&&t.side==="SELL"&&typeof t.pnl==="number");
  const base=calcClientSessionBucket(closed);
  let peak=Number(p?.initialCash)||0,maxDd=0;
  for(const h of (p?.dailyHistory||[])){
    const eq=Number(h?.equity)||0;
    if(eq>peak)peak=eq;
    if(peak>0&&eq>0){const dd=((peak-eq)/peak)*100;if(dd>maxDd)maxDd=dd}
  }
  return{
    closed:base.closed,
    winRate:base.winRate,
    profitFactor:base.pf,
    realizedPnl:base.pnl,
    maxDd:Math.round(maxDd*10)/10,
    bySession:{
      OVERNIGHT:calcClientSessionBucket(closed.filter(t=>t.session==="OVERNIGHT")),
      PRE:calcClientSessionBucket(closed.filter(t=>t.session==="PRE")),
      REGULAR:calcClientSessionBucket(closed.filter(t=>!t.session||t.session==="REGULAR")),
      AFTER:calcClientSessionBucket(closed.filter(t=>t.session==="AFTER")),
    },
    sampleWarning:base.closed<20?`樣本不足（${base.closed} 筆平倉，建議滿 20 筆先評估），唔好照跟真錢。`:"",
  };
}
function paperWatchTabHtml(trackedSyms,newsItems){
  return`<div class="subcard" style="margin-bottom:10px">
    <div class="gmp-sec-head" style="margin-bottom:6px">
      <h4 style="margin:0">${uiIcon("news","ui-ic-inline")}關注股新聞提醒</h4>
      <span class="ledger-tag">${trackedSyms.length} 隻</span>
    </div>
    <div class="duty" style="padding:4px 0 8px">
      <div><b>${uiIcon("bell","ui-ic-inline")}新聞自動推播</b><br><small>Finnhub 頭條（已設快取防爆額度）</small></div>
      <button type="button" class="switch ${(paperPortfolio?.newsPush!==false)?"on":""}" id="evNewsPushToggle"><i></i></button>
    </div>
    <div class="btn-grid-2" style="margin-bottom:6px">
      <button type="button" class="primary" id="evNewsCheckBtn">${uiIcon("search","ui-ic-inline")}即查新聞</button>
      <button type="button" id="evNewsPushBtn">${uiIcon("bell","ui-ic-inline")}查並推播</button>
    </div>
    <p class="hint" id="evNewsStatus" style="margin:4px 0">${evelynNewsCache.fetchedAt?`${uiIcon("clock","ui-ic-inline")}${esc(evelynNewsCache.fetchedAt)}`:""}</p>
    ${evelynNewsCache.digest?`<div style="margin:8px 0">${fmtVisualBlocks(evelynNewsCache.digest)}</div>`:""}
    ${newsItems.length?newsItems.slice(0,6).map(n=>{
      const href=safeExternalUrl(n.url);
      return`<div class="be-news-item"><span class="be-role-tag evelyn" style="margin-right:6px;margin-bottom:2px">${esc(n.symbol)}</span>${href?`<a href="${esc(href)}" target="_blank" rel="noopener">${esc(n.headline)}</a>`:esc(n.headline)}<small>${esc(n.source||"Finnhub")}｜${esc(n.dateText||"")}</small></div>`;
    }).join(""):""}
  </div>
  ${watch.length?`<button class="primary" id="finnhubBtn" style="width:100%;margin-bottom:6px">${uiIcon("refresh","ui-ic-inline")}更新關注股即時報價</button>`:""}
  <p class="hint" id="finnhubStatus" style="margin:2px 0 6px"></p>
  ${watch.length?watch.map((w,i)=>{
    const hasNum=typeof w.rawPrice==="number"&&Number.isFinite(w.rawPrice)&&w.rawPrice>0;
    const hasRange=hasNum&&typeof w.high==="number"&&typeof w.low==="number"&&w.high>w.low;
    const pctPos=hasRange?Math.max(4,Math.min(96,Math.round(((w.rawPrice-w.low)/(w.high-w.low))*100))):50;
    const chgCls=typeof w.changePct==="number"?numCls(w.changePct):"";
    return`<div class="card watch-real-card" style="padding:10px 12px;margin-bottom:8px">
      <div class="ledger-head" style="margin-bottom:4px">
        <b style="font-size:15.5px">${esc(w.code)}</b>
        ${w.price?`<span class="${chgCls}" style="font-weight:800;font-size:14px">${esc(w.price)}</span>`:'<span class="warn">未更新</span>'}
      </div>
      ${hasRange?`<div class="watch-range-wrap">
        <div class="watch-range-labels"><small>低 $${fmtNum(w.low,2)}</small><small>高 $${fmtNum(w.high,2)}</small></div>
        <div class="watch-range-track"><span class="watch-range-dot" style="left:${pctPos}%"></span></div>
      </div>`:""}
      <small class="hint">${w.at?`${esc(w.source||"Finnhub")} · ${esc(w.at)}`:"按上面更新報價"}</small>
      <div class="btn-grid-2" style="margin-top:6px">
        <button type="button" data-watch-addhold="${esc(w.code)}">轉入解套</button>
        <button type="button" class="danger-ghost" data-delstock="${i}">移除</button>
      </div>
    </div>`;
  }).join(""):`<p class="hint">未有關注股票，喺下面輸入代號（例 NVDA、AAPL）。</p>`}
  <div class="row"><input id="stockCode" placeholder="股票代號 例 NVDA、AAPL"><button class="primary" id="addStock">加入關注</button></div>`;
}
function shortPriceSource(src){
  const s=String(src||"").trim();
  if(!s)return"實價";
  if(s.includes("Yahoo 盤前"))return"Yahoo 盤前";
  if(s.includes("Yahoo 盤後"))return"Yahoo 盤後";
  if(s.includes("Yahoo 夜盤"))return"Yahoo 夜盤";
  if(s.includes("Alpaca")&&s.includes("Finnhub"))return"Alpaca+FH";
  if(s.includes("Alpaca Overnight"))return"Alpaca 夜盤";
  if(s.includes("Alpaca"))return"Alpaca IEX";
  if(s.includes("Yahoo"))return"Yahoo 5m";
  if(s.includes("Finnhub"))return"Finnhub";
  return s.replace(/（.*?）/g,"").trim().slice(0,10)||"實價";
}
function paperLiveStatsHtml(p,sess){
  const pm=calcPaperMetrics(p);
  const ts=calcClientTradingStats(p);
  const sr=p.lastScanReport&&typeof p.lastScanReport==="object"?p.lastScanReport:null;
  const posList=Array.isArray(p.positions)?p.positions:[];
  const cbActive=Boolean(p.circuitBreakerDate&&p.circuitBreakerDate===(sess.tradingDate||todayKey()));
  const signals=(evShortTermScan.signals&&evShortTermScan.signals.length)?evShortTermScan.signals:(Array.isArray(p.lastSignals)?p.lastSignals:[]);
  const trackedSyms=getAllTrackedSymbols();
  const newsItems=Array.isArray(evelynNewsCache?.news)?evelynNewsCache.news:[];
  if(!(pm.init>0)){
    return`<p class="compact-hint-row" id="evPaperStatus">${uiIcon("zap")}<span>展開下方「模擬倉設定」輸入虛擬本金並按「啟動模擬倉」，Evelyn 即刻按全美股規則自動短炒＋硬性風控。</span></p>`;
  }
  const isRunning=Boolean(evAutoTradeBanner);
  const dotCls=isRunning?"running":(p.enabled?"on":"");
  const nextScanText=sr?.nextScanAtMs>Date.now()
    ? new Date(sr.nextScanAtMs).toLocaleTimeString("zh-HK",{hour:"2-digit",minute:"2-digit",hour12:false})
    : evDiagnostics?.alpacaEnabled
      ? (sess.session==="REGULAR"?"每 1 分鐘":sess.session==="OVERNIGHT"?"每 15 分鐘":"每 5 分鐘")
      : (sess.session==="REGULAR"?"每 5 分鐘":"每 15 分鐘");
  const liveLabel=isRunning
    ? `掃描中（${esc(evAutoTradeBanner)}）`
    : p.enabled
      ? `上次 ${sr?.scannedAt?esc(sr.scannedAt):(p.quotesUpdatedAt?esc(p.quotesUpdatedAt):"—")} · 下次 ${esc(nextScanText)}`
      : `已暫停 · ${p.quotesUpdatedAt?`報價 ${esc(p.quotesUpdatedAt)}`:"可手動刷新"}`;
  const diagBits=[];
  if(evDiagnostics){
    diagBits.push(evDiagnostics.alpacaEnabled?"Alpaca 已接（正盤 1 分鐘掃 · 30 秒風控）":"未接 Alpaca（夜盤只監察）");
    if(evDiagnostics.alpacaLastStatus&&String(evDiagnostics.alpacaLastStatus).startsWith("http_4")){
      diagBits.push(`Alpaca 認證異常(${evDiagnostics.alpacaLastStatus})`);
    }
    diagBits.push(evDiagnostics.firestoreConnected?"Firestore 持久同步":"只存本機快取");
  }
  const top3=Array.isArray(sr?.topCandidates)&&sr.topCandidates.length?sr.topCandidates:(sr?.topCandidate?[sr.topCandidate]:[]);
  const dayPnlVal=Number.isFinite(Number(p.dayPnlUsd))&&Number(p.dayPnlUsd)!==0?Number(p.dayPnlUsd):pm.dayPnl;
  const dayPctVal=pm.equity>0?(dayPnlVal/pm.equity)*100:pm.dayRetPct;

  const positionsView=`
    ${posList.length?`
      <table class="ev-pos-table"><tr><th>代號</th><th>現價</th><th>均價</th><th>盈虧</th></tr>
      ${posList.map(pos=>{
        const px=Number(pos.lastPrice)||Number(pos.avgCost)||0;
        const avg=Number(pos.avgCost)||0,sh=Number(pos.shares)||0;
        const upnl=(px-avg)*sh,upct=avg>0?((px-avg)/avg)*100:0;
        return`<tr><td><div class="ev-cell-sym"><b>${esc(pos.symbol)}</b><small>${fmtNum(sh,2)}股</small></div>${pos.stopLoss?`<span class="ev-risk-line">止 $${fmtNum(pos.stopLoss,2)}</span>`:""}${pos.takeProfit?`<span class="ev-risk-line">標 $${fmtNum(pos.takeProfit,2)}</span>`:""}</td><td><b class="ev-num">$${fmtNum(px,2)}</b><span class="ev-sub-chg">${esc(shortPriceSource(pos.priceSource||"實價"))}</span></td><td><span class="ev-num">$${fmtNum(avg,2)}</span></td><td class="${numCls(upnl)}"><b class="ev-num">${upnl>=0?"+":"-"}$${fmtNum(Math.abs(upnl),1)}</b><small class="ev-sub-chg">${upct>=0?"+":""}${upct.toFixed(1)}%</small></td></tr>`;
      }).join("")}</table>`
      :`<p class="compact-hint-row" style="margin:6px 0">${uiIcon("clock")}<span>目前空倉（現金 $${fmtNum(pm.cash,0)}）。${sess.isTradeable?"達標先自動開倉，唔會亂買。":"休市／維護暫停中。"}</span></p>`}
    ${sr?`<div class="vis-sec-card teal" style="margin:8px 0">
      <div class="vis-sec-head"><span class="vis-icon-badge">${uiIcon("search")}</span><span>上次掃描（${esc(sr.sessionLabel||sess.label)} · ${esc(sr.scannedAt||"")}）</span></div>
      <div class="vis-sec-body">
        初篩 ${sr.universeCount||sr.scannedCount||0} 隻 → 入圍 ${sr.scannedCount||0} 隻｜來源：${esc(sr.dataSource||"—")}
        ${top3.length?`<br>頭三：${top3.map(c=>`${esc(c.symbol)}(${c.score}分)`).join("、")}`:""}
        ${!sr.opened&&sr.noTradeReason?`<br><b>未開倉原因：</b>${esc(sr.noTradeReason)}`:""}
      </div>
    </div>`:""}
    <div class="btn-grid-2" style="margin-top:8px">
      <button type="button" class="ev-manual-btn" style="margin-top:0" id="evShortScanBtn">${uiIcon("search","ui-ic-inline")}即掃全美股</button>
      <button type="button" class="ev-manual-btn" style="margin-top:0" id="evPaperRunBtn">${uiIcon("zap","ui-ic-inline")}即跑評估</button>
    </div>
    <p class="hint" id="evScanStatus" style="margin:4px 0 0"></p>
    ${signals.length?`<details class="conv" style="margin-top:6px"><summary>短線訊號參考（${signals.length} 隻 · 真錢由你決定）</summary>
      ${signals.slice(0,4).map(sg=>`<div class="ev-signal-card"><div class="ev-signal-head"><b>${esc(sg.symbol)} · $${fmtNum(sg.price,2)}</b><span class="be-role-tag ${sg.score>=72?"evelyn":"claire"}" style="margin:0">${esc(sg.signalLabel)} (${sg.score})</span></div><div class="ev-signal-meta">${sg.rsi14!=null?`RSI ${sg.rsi14} · `:""}${sg.vwap?`VWAP $${fmtNum(sg.vwap,2)} · `:""}止蝕 $${fmtNum(sg.suggestedStop,2)} / 目標 $${fmtNum(sg.suggestedTarget,2)}</div></div>`).join("")}
    </details>`:""}`;

  const historyView=`
    <div class="ev-metrics-strip" style="margin-bottom:6px">
      <div class="ev-metric-mini"><b>${ts.winRate!==null?`${ts.winRate}%`:"—"}</b><small>勝率 (${ts.closed}平倉)</small></div>
      <div class="ev-metric-mini"><b>${ts.profitFactor!==null?ts.profitFactor.toFixed(2):"—"}</b><small>盈虧比 PF</small></div>
      <div class="ev-metric-mini"><b>${ts.maxDd>0?`-${ts.maxDd}%`:"0.0%"}</b><small>最大回撤</small></div>
    </div>
    ${ts.sampleWarning?`<p class="hint" style="color:#fbbf24;margin:4px 0 8px">${esc(ts.sampleWarning)}</p>`:""}
    <table class="ev-session-table" style="margin-bottom:8px"><tr><th>時段</th><th>平倉</th><th>勝率</th><th>盈虧</th></tr>
      ${[["OVERNIGHT","夜盤"],["PRE","盤前"],["REGULAR","正常盤"],["AFTER","盤後"]].map(([k,lbl])=>{
        const b=ts.bySession[k]||{closed:0,winRate:null,pnl:0};
        return`<tr><td>${lbl}</td><td>${b.closed}</td><td>${b.winRate!==null?`${b.winRate}%`:"—"}</td><td class="${numCls(b.pnl)}">${b.pnl>=0?"+":"-"}$${fmtNum(Math.abs(b.pnl),1)}</td></tr>`;
      }).join("")}
    </table>
    <h4 style="margin:8px 0 4px">最近買賣記錄（總盈虧 ${pm.pnl>=0?"+":"-"}$${fmtNum(Math.abs(pm.pnl),1)}）</h4>
    ${(p.trades||[]).length?p.trades.slice(0,15).map(tr=>{
      const slbl=stripSessionEmoji(tr.sessionLabel);
      return`<div class="be-news-item">
        ${slbl?`<span class="ev-session-tag">${esc(slbl)}</span>`:""}
        <span class="be-role-tag ${tr.side==="BUY"?"evelyn":"claire"}" style="margin-right:4px">${tr.side==="BUY"?"買入":"平倉"}</span>
        <b>${esc(tr.symbol)}</b> ${fmtNum(tr.shares,2)}股 @ $${fmtNum(tr.price,2)}
        ${tr.side==="SELL"&&typeof tr.pnl==="number"?`<span class="${numCls(tr.pnl)}" style="margin-left:4px;font-weight:700">${tr.pnl>=0?"+":"-"}$${fmtNum(Math.abs(tr.pnl),2)}</span>`:""}
        ${tr.gapThroughStop?` <span class="warn">跳空穿止蝕</span>`:""}
        <small>${esc(tr.tradingDate||tr.date||"")}${tr.feeUsd?`｜費$${fmtNum(tr.feeUsd,2)}`:""}${tr.slippageUsd?`滑價$${fmtNum(tr.slippageUsd,2)}`:""}｜${esc(tr.reason||"")}</small>
        ${tr.marcusNote?`<small style="display:block;color:#99f6e4">Marcus：${esc(tr.marcusNote)}</small>`:""}
      </div>`;
    }).join(""):`<p class="hint">暫無虛擬成交記錄。</p>`}`;

  return`
    <div class="ev-live-strip ${isRunning?"running":""}">
      <div class="ev-live-left"><span class="ev-live-dot ${dotCls}"></span><span>${liveLabel}</span></div>
      <button type="button" class="ev-live-refresh" id="evLiveRefreshBtn" ${evLiveBusy?"disabled":""}>${uiIcon("refresh")}<span>${evLiveBusy?"更新中":"即時價"}</span></button>
    </div>
    ${diagBits.length?`<p class="hint" style="margin:3px 0 6px;font-size:11.5px">${esc(diagBits.join(" · "))}</p>`:""}
    ${cbActive?`<div class="ev-cb-banner">單日 -3% 熔斷生效中（回撤 ${Number(p.dayDrawdownPct||0).toFixed(1)}%）：今日四個時段暫停新開倉。</div>`:""}
    <div class="stat-row" style="margin:6px 0 8px">
      <div class="stat"><b>$${fmtNum(pm.equity,0)}</b><span>虛擬資產</span></div>
      <div class="stat"><b class="${numCls(dayPnlVal)}">${dayPnlVal>=0?"+":""}${dayPctVal.toFixed(2)}%</b><span>今日 (${dayPnlVal>=0?"+":"-"}$${fmtNum(Math.abs(dayPnlVal),1)})</span></div>
      <div class="stat"><b>${posList.length}/3</b><span>持倉數</span></div>
    </div>
    <div class="person-tabs" style="margin:6px 0 10px">
      <button type="button" data-evpanel="positions" class="${evPanelSub==="positions"?"on":""}">持倉與掃描</button>
      <button type="button" data-evpanel="history" class="${evPanelSub==="history"?"on":""}">戰績與紀錄</button>
      <button type="button" data-evpanel="watch" class="${evPanelSub==="watch"?"on":""}">關注股(${watch.length})</button>
    </div>
    ${evPanelSub==="history"?historyView:(evPanelSub==="watch"?paperWatchTabHtml(trackedSyms,newsItems):positionsView)}
    <p class="hint" id="evPaperStatus" style="margin:6px 0 0;font-size:11.5px">全自動規則引擎（0 LLM 掃描）· 虛擬倉，真錢由你自己決定。</p>`;
}
function watchHtml(){
  const p=paperPortfolio||defaultPaperPortfolio();
  const pm=calcPaperMetrics(p);
  const sess=getClientUsSession();
  const paperStats=`<div id="evPaperLiveWrap">${paperLiveStatsHtml(p,sess)}</div>`;
  return`<div class="subcard" style="margin-bottom:8px">
    <div class="ev-session-bar" style="margin-bottom:6px">
      <span class="ev-session-badge ${sess.cls}">${uiIcon(sess.icon)}${esc(sess.label)}</span>
      <span style="color:#94a3b8">${esc(sess.et)} · ${p.style==="短線"?"短炒規則引擎":esc(p.style||"短線")}</span>
    </div>
    ${paperStats}
    <details class="conv" style="margin-top:8px" ${pm.init>0?"":"open"}>
      <summary>模擬倉設定（本金／風格／開關）</summary>
      <div class="form-grid-2" style="margin:8px 0">
        <label><small>${uiIcon("wallet","ui-ic-inline")}虛擬本金（US$）</small><input id="evPaperInit" type="number" step="100" min="100" placeholder="例：10000" value="${pm.init>0?esc(pm.init):""}"></label>
        <label><small>${uiIcon("sliders","ui-ic-inline")}投資風格</small><select id="evPaperStyle">
          ${[["短線","短線（規則引擎＋硬止蝕）"],["穩健","穩健"],["平衡","平衡"],["進取","進取"]].map(([val,lbl])=>`<option value="${val}" ${(p.style||"短線")===val?"selected":""}>${lbl}</option>`).join("")}
        </select></label>
      </div>
      <div class="btn-grid-2" style="margin-bottom:6px">
        <button type="button" id="evPaperResetBtn">${pm.init>0?"重設本金":"啟動模擬倉"}</button>
        <button type="button" id="evPaperStyleBtn">✓ 套用風格</button>
      </div>
      <div class="duty" style="padding:6px 0">
        <div><b>全自動虛擬交易（免批准）</b><br><small>Evelyn 自行決定注碼與開平倉，真錢永不自動</small></div>
        <button type="button" class="switch ${p.enabled?"on":""}" id="evPaperToggle"><i></i></button>
      </div>
      <div class="duty" style="padding:6px 0">
        <div><b>四個時段 23/5 自動巡盤</b><br><small>夜盤・盤前・正常盤・盤後（20–21 ET 暫停）</small></div>
        <button type="button" class="switch ${p.extendedHours!==false?"on":""}" id="evPaperExtToggle"><i></i></button>
      </div>
    </details>
  </div>`;}
async function refreshFinnhub(){
  const st=$("#finnhubStatus"),ep=window.ONECORP_CONFIG?.finnhubEndpoint;
  if(!ep){if(st)st.textContent="未接 Finnhub 後端，暫未能更新報價。";return}
  showSentToast("✓ 已發出給 Evelyn 更新即時報價");
  if(st)st.textContent="✓ 已發出請求！Finnhub 即時更新緊…";
  try{const headers={};
    if(window.__onecorpIdToken){const tok=await window.__onecorpIdToken();if(tok)headers.Authorization="Bearer "+tok}
    for(const w of watch){
      const r=await fetchWithTimeout(ep+"?symbol="+encodeURIComponent(w.code),{headers},20000);
      const q=await r.json().catch(()=>({}));
      if(!r.ok)throw new Error(q.error||("Finnhub endpoint "+r.status));
      w.price=q.price;w.rawPrice=q.rawPrice??null;w.changePct=q.changePct??null;w.prevClose=q.prevClose??null;w.high=q.high??null;w.low=q.low??null;w.source=q.source||"Finnhub";w.at=q.at||new Date().toLocaleString("zh-HK")}
    store.set("watch",watch);renderAll();
    const st2=$("#finnhubStatus");if(st2)st2.textContent="已更新真實報價（Finnhub · "+new Date().toLocaleString("zh-HK")+"）";
  }catch(e){if(st)st.textContent="Finnhub 更新失敗："+e.message}}

/* ---- 解套追蹤（Evelyn 盯盤 × Marcus 風控 × Claire 總結）---- */
function curPrefix(c){return({USD:"US$",HKD:"HK$",CNY:"CN¥"})[c]||(String(c||"USD")+" ")}
function fmtNum(n,d=2){const v=Number(n);if(!Number.isFinite(v))return"—";return v.toLocaleString("en-US",{minimumFractionDigits:d,maximumFractionDigits:d})}
function fmtCur(n,c){const v=Number(n);if(!Number.isFinite(v))return"—";return curPrefix(c)+fmtNum(v,2)}
function fmtSignedCur(n,c){const v=Number(n);if(!Number.isFinite(v))return"—";return(v>0?"+":v<0?"-":"")+curPrefix(c)+fmtNum(Math.abs(v),2)}
function fmtPct(p){const v=Number(p);if(!Number.isFinite(v))return"—";return v.toFixed(1)+"%"}
function fmtSignedPct(p){const v=Number(p);if(!Number.isFinite(v))return"—";return(v>0?"+":"")+v.toFixed(1)+"%"}
function numCls(n){const v=Number(n);if(!Number.isFinite(v)||v===0)return"num-flat";return v>0?"num-up":"num-down"}
function safeExternalUrl(raw){try{const u=new URL(String(raw||""));return(u.protocol==="https:"||u.protocol==="http:")?u.toString():""}catch{return""}}
function calcHolding(h){
  const shares=Number(h.shares)||0,avgCost=Number(h.avgCost)||0,buyFee=Number(h.buyFee)||0,dividends=Number(h.dividends)||0;
  const costBasis=shares*avgCost,netCost=costBasis+buyFee-dividends;
  const trueBreakeven=shares>0?Math.max(0,netCost/shares):0;
  const hasPrice=typeof h.price==="number"&&Number.isFinite(h.price)&&h.price>0;
  const curPrice=hasPrice?h.price:null;
  const marketValue=hasPrice?shares*curPrice:null;
  const pnl=hasPrice?marketValue-costBasis:null;
  const pnlPct=hasPrice&&avgCost>0?((curPrice-avgCost)/avgCost)*100:null;
  const netPnl=hasPrice?marketValue-netCost:null;
  const gapPct=hasPrice?(avgCost/curPrice-1)*100:null;
  const trueGapPct=hasPrice?(trueBreakeven/curPrice-1)*100:null;
  const progressPct=hasPrice&&avgCost>0?(curPrice/avgCost)*100:null;
  const alerts=[];
  if(hasPrice){
    if(Number(h.alertTarget)>0&&curPrice>=Number(h.alertTarget))alerts.push("已觸及目標價 "+fmtCur(h.alertTarget,h.currency));
    if(Number(h.alertStop)>0&&curPrice<=Number(h.alertStop))alerts.push("已觸及止蝕價 "+fmtCur(h.alertStop,h.currency));
    if(Number(h.alertBuyLow)>0&&Number(h.alertBuyHigh)>0&&curPrice>=Number(h.alertBuyLow)&&curPrice<=Number(h.alertBuyHigh)){
      alerts.push("已進入買入區 "+fmtCur(h.alertBuyLow,h.currency)+" – "+fmtCur(h.alertBuyHigh,h.currency));
    }
  }
  return{shares,avgCost,buyFee,dividends,costBasis,netCost,trueBreakeven,hasPrice,curPrice,marketValue,pnl,pnlPct,netPnl,gapPct,trueGapPct,progressPct,alerts};
}
function calcPortfolioWeight(h,addCapital=0){
  const same=holdings.filter(x=>x.currency===h.currency);
  let total=0,mine=0;
  same.forEach(x=>{
    const m=calcHolding(x);
    const val=m.marketValue!==null?m.marketValue:m.costBasis;
    total+=val;
    if(x.id===h.id)mine=val;
  });
  const denom=total+addCapital;
  const weightPct=denom>0?((mine+addCapital)/denom)*100:0;
  const multiCur=new Set(holdings.map(x=>x.currency)).size>1;
  return{weightPct,multiCur,sameCurCount:same.length};
}
function claireOverallSummary(){
  if(!holdings.length)return"未有持股記錄；請先新增持股，Evelyn 會接力更新報價同解套進度，Marcus 再查真回本同風險。";
  let underwater=0,maxGap=0,maxCode="",alertCount=0,unpriced=0,concentrated=[];
  holdings.forEach(h=>{
    const m=calcHolding(h),w=calcPortfolioWeight(h,0);
    if(!m.hasPrice)unpriced++;
    if(m.gapPct!==null&&m.gapPct>0){underwater++;if(m.gapPct>maxGap){maxGap=m.gapPct;maxCode=h.code}}
    alertCount+=m.alerts.length;
    if(w.sameCurCount>1&&w.weightPct>=30)concentrated.push(h.code);
  });
  const parts=[`追蹤緊 ${holdings.length} 隻持股`];
  if(unpriced===holdings.length)parts.push("暫未更新即時報價（請先撳更新報價）");
  else if(underwater>0)parts.push(`${underwater} 隻未解套（${maxCode} 距解套 ${fmtPct(maxGap)} 最遠）`);
  else parts.push("已核實報價嘅持股全部高於平均成本");
  if(alertCount>0)parts.push(`${alertCount} 項到價提示觸發`);
  if(concentrated.length)parts.push(`Marcus 標記 ${concentrated.join("、")} 單股佔比偏高`);
  return parts.join("，")+"；任何買賣決定停低等你批准。";
}
function claireStockSummary(h,m,w){
  const evPart=!m.hasPrice?"Evelyn 未能核實即時價，請先更新報價"
    :m.gapPct>0?`Evelyn 報距平均成本仲要升 ${fmtPct(m.gapPct)}（進度 ${fmtPct(m.progressPct)}）`
    :`Evelyn 報已高於平均成本 ${fmtSignedPct(m.pnlPct)}`;
  const mkPart=m.trueBreakeven<=0?"Marcus 計埋股息已完全回本"
    :`Marcus 計真回本價 ${fmtCur(m.trueBreakeven,h.currency)}${w.sameCurCount>1&&w.weightPct>=30?`（佔比 ${fmtPct(w.weightPct)} 偏集中）`:""}`;
  return`${evPart}；${mkPart}，所有買賣等你批准。`;
}
function openBreakevenTab(){
  toolTab="breakeven";
  document.querySelector('[data-view="tools"]')?.click();
  renderTools();
}
function buildBreakevenReportTask(singleHolding){
  const list=singleHolding?[singleHolding]:holdings;
  if(!list.length)return;
  const evLines=list.map(h=>{
    const m=calcHolding(h);
    const px=m.hasPrice?`${fmtCur(m.curPrice,h.currency)}（${h.priceSource||"Finnhub"}・${h.priceAt||""}）`:"價格未能核實";
    const gap=m.gapPct===null?"—":m.gapPct<=0?"已解套":`要升 ${fmtPct(m.gapPct)}`;
    const al=m.alerts.length?`｜提醒：${m.alerts.join("；")}`:"";
    const newsCnt=Array.isArray(h.news)&&h.news.length?`${h.news.length} 則已核實新聞`:"新聞未能核實";
    return`- ${h.code}${h.name?" "+h.name:""}：現價 ${px}｜距解套 ${gap}｜進度 ${m.progressPct===null?"—":fmtPct(m.progressPct)}｜${newsCnt}${al}`;
  });
  const mkLines=list.map(h=>{
    const m=calcHolding(h),w=calcPortfolioWeight(h,0);
    const basePx=m.hasPrice?m.curPrice:m.avgCost;
    const worst30=m.shares*(basePx*0.7)-m.netCost;
    const warn=w.sameCurCount>1&&w.weightPct>=30?"（超 30% 集中警告）":"";
    return`- ${h.code}：成本 ${fmtCur(h.avgCost,h.currency)}｜手續費 ${fmtCur(m.buyFee,h.currency)}｜股息 ${fmtCur(m.dividends,h.currency)}｜真回本價 ${fmtCur(m.trueBreakeven,h.currency)}｜佔比 ${fmtPct(w.weightPct)}${warn}｜再跌 30% 淨損益 ${fmtSignedCur(worst30,h.currency)}`;
  });
  const claireSum=singleHolding?claireStockSummary(singleHolding,calcHolding(singleHolding),calcPortfolioWeight(singleHolding,0)):claireOverallSummary();
  const title=singleHolding?`解套聯合匯報：${singleHolding.code}`:`解套追蹤聯合匯報（${list.length} 隻持股）`;
  const reportText=
    `結論先行（Claire 幕僚長）：${claireSum}\n`+
    `【Evelyn 投資長｜盯盤與解套】\n${evLines.join("\n")}\n（預測同價位建議唔係投資保證，查唔到嘅價錢與新聞唔虛構）\n`+
    `【Marcus 財務長｜真回本與風控】\n${mkLines.join("\n")}\n`+
    `【接力流程】Evelyn 盯盤 → Marcus 查資金同風險 → Claire 總結；任何買賣停低等你批准，絕不自動落盤。`;
  const task={id:Date.now(),colleague:"evelyn",text:title,at:Date.now(),status:"等你批准",relay:["marcus","claire"],feedback:[],report:reportText};
  tasks.unshift(task);store.set("tasks",tasks);renderAll();openReport(task,"簡報");
}
async function refreshHoldingIntel(targetId){
  const st=$("#beStatus"),ep=window.ONECORP_CONFIG?.finnhubIntelEndpoint;
  if(!ep){if(st)st.textContent="未設定 Finnhub 後端接口，價格同新聞未能核實。";return}
  const targets=targetId?holdings.filter(h=>h.id===targetId):holdings;
  if(!targets.length){if(st)st.textContent="未有持股可以更新。";return}
  showSentToast("✓ 已發出給 Evelyn 更新持股報價");
  if(st)st.textContent="✓ 已發出請求！Evelyn 更新緊 Finnhub 報價、持股新聞同事件日曆…";
  const headers={};
  if(window.__onecorpIdToken){const tok=await window.__onecorpIdToken();if(tok)headers.Authorization="Bearer "+tok}
  let okCount=0,failMsgs=[];
  for(const h of targets){
    try{
      const r=await fetchWithTimeout(ep+"?symbol="+encodeURIComponent(h.code),{headers},20000);
      const data=await r.json().catch(()=>({}));
      if(!r.ok){failMsgs.push(`${h.code}：${data.error||("錯誤 "+r.status)}`);continue}
      if(data.quote&&typeof data.quote.rawPrice==="number"&&data.quote.rawPrice>0){
        h.price=data.quote.rawPrice;
        h.changePct=data.quote.changePct;
        h.prevClose=data.quote.prevClose;
        h.priceSource=data.quote.source||"Finnhub";
        h.priceAt=data.quote.at||data.checkedAt||new Date().toLocaleString("zh-HK");
        h.priceStale=false;
        okCount++;
      }else{
        h.priceStale=Boolean(h.price);
        failMsgs.push(`${h.code}：未能取得最新即時價${h.priceAt?"（保留最後更新 "+h.priceAt+"）":"（價格未能核實）"}`);
      }
      if(Array.isArray(data.news)){h.news=data.news;h.newsAt=data.checkedAt||new Date().toLocaleString("zh-HK")}
      if(Array.isArray(data.events)){h.events=data.events;h.eventsAt=data.checkedAt||new Date().toLocaleString("zh-HK")}
    }catch(e){
      h.priceStale=Boolean(h.price);
      failMsgs.push(`${h.code}：連線失敗（${e.message}）`);
    }
  }
  store.set("holdings",holdings);
  renderTools();
  const st2=$("#beStatus");
  if(st2){
    if(okCount>0&&!failMsgs.length)st2.textContent=`已更新 ${okCount} 隻持股（來源 Finnhub，時間 ${new Date().toLocaleString("zh-HK")}）`;
    else if(okCount>0)st2.textContent=`已更新 ${okCount} 隻；其餘：${failMsgs.join("；")}`;
    else st2.textContent=failMsgs[0]||"未能更新報價（保留最後更新時間，唔會扮即時）。";
  }
}
function openHoldingForm(existing){
  const h=existing||{code:"",name:"",shares:"",avgCost:"",currency:"USD",buyFee:"0",dividends:"0",alertTarget:"",alertStop:"",alertBuyLow:"",alertBuyHigh:""};
  openSheet(`
    <h2 class="task-title">${existing?"編輯持股":"新增持股"}</h2>
    <p class="hint">資料會存入你個人帳戶（已登入同步 Firestore users/{uid}/data/holdings；未登入先存本機）。</p>
    <div class="row">
      <label><small>股票代號 *</small><input id="hfCode" placeholder="例：NVDA" value="${esc(h.code)}"></label>
      <label><small>貨幣 *</small><select id="hfCur">${["USD","HKD","CNY"].map(c=>`<option value="${c}" ${h.currency===c?"selected":""}>${c}</option>`).join("")}</select></label>
    </div>
    <label><small>股票名稱</small><input id="hfName" placeholder="例：NVIDIA" value="${esc(h.name||"")}"></label>
    <div class="row">
      <label><small>股數 *</small><input id="hfShares" type="number" step="any" min="0" placeholder="例：50" value="${esc(h.shares)}"></label>
      <label><small>平均成本價 *</small><input id="hfCost" type="number" step="any" min="0" placeholder="例：135.50" value="${esc(h.avgCost)}"></label>
    </div>
    <div class="row">
      <label><small>買入手續費</small><input id="hfFee" type="number" step="any" min="0" placeholder="0" value="${esc(h.buyFee??0)}"></label>
      <label><small>累計已收股息</small><input id="hfDiv" type="number" step="any" min="0" placeholder="0" value="${esc(h.dividends??0)}"></label>
    </div>
    <h4>價位提醒設定（選填・僅限 App 內提示）</h4>
    <div class="row">
      <label><small>目標價</small><input id="hfTarget" type="number" step="any" min="0" placeholder="選填" value="${esc(h.alertTarget??"")}"></label>
      <label><small>止蝕價</small><input id="hfStop" type="number" step="any" min="0" placeholder="選填" value="${esc(h.alertStop??"")}"></label>
    </div>
    <div class="row">
      <label><small>買入區下限</small><input id="hfBuyLow" type="number" step="any" min="0" placeholder="選填" value="${esc(h.alertBuyLow??"")}"></label>
      <label><small>買入區上限</small><input id="hfBuyHigh" type="number" step="any" min="0" placeholder="選填" value="${esc(h.alertBuyHigh??"")}"></label>
    </div>
    <p id="hfErr" class="bad"></p>
    <button class="primary" id="hfSave" style="width:100%">${existing?"儲存更改":"加入解套追蹤"}</button>
  `);
  $("#hfSave").onclick=()=>{
    const code=$("#hfCode").value.trim().toUpperCase();
    const name=$("#hfName").value.trim();
    const currency=$("#hfCur").value||"USD";
    const shares=Number($("#hfShares").value);
    const avgCost=Number($("#hfCost").value);
    const buyFee=Math.max(0,Number($("#hfFee").value)||0);
    const dividends=Math.max(0,Number($("#hfDiv").value)||0);
    const numOrNull=id=>{const v=Number($(id).value);return Number.isFinite(v)&&v>0?v:null};
    const errEl=$("#hfErr");
    if(!/^[A-Z0-9.\-]{1,16}$/.test(code)){errEl.textContent="請輸入有效股票代號（例：NVDA、AAPL、0700.HK）。";return}
    if(!Number.isFinite(shares)||shares<=0){errEl.textContent="股數必須大於 0。";return}
    if(!Number.isFinite(avgCost)||avgCost<=0){errEl.textContent="平均成本價必須大於 0。";return}
    const alertTarget=numOrNull("#hfTarget"),alertStop=numOrNull("#hfStop"),alertBuyLow=numOrNull("#hfBuyLow"),alertBuyHigh=numOrNull("#hfBuyHigh");
    if(existing){
      Object.assign(existing,{code,name,currency,shares,avgCost,buyFee,dividends,alertTarget,alertStop,alertBuyLow,alertBuyHigh});
      expandedHoldingId=existing.id;
    }else{
      const item={id:Date.now(),code,name,currency,shares,avgCost,buyFee,dividends,price:null,changePct:null,prevClose:null,priceSource:"",priceAt:"",priceStale:false,alertTarget,alertStop,alertBuyLow,alertBuyHigh,news:[],events:[],newsAt:"",eventsAt:""};
      holdings.unshift(item);
      expandedHoldingId=item.id;
    }
    store.set("holdings",holdings);
    window.OneCorpFeatures?.syncRemindersToServer?.().catch(()=>{});
    $("#sheet").classList.add("hidden");
    renderTools();
  };
}
function renderSimOutput(h,m,addSharesVal,addBudgetVal,customPriceVal){
  const cur=h.currency;
  const simPrice=m.hasPrice?m.curPrice:(Number(customPriceVal)>0?Number(customPriceVal):0);
  if(!(simPrice>0))return`<p class="hint" style="margin:4px 0 0">未有現價：請先更新 Finnhub 報價，或喺上面輸入試算假設價。</p>`;
  let addShares=Number(addSharesVal)>0?Number(addSharesVal):0;
  let addCapital=Number(addBudgetVal)>0?Number(addBudgetVal):0;
  if(addShares>0){addCapital=addShares*simPrice}
  else if(addCapital>0){addShares=addCapital/simPrice}
  else return`<p class="hint" style="margin:4px 0 0">輸入「想加幾多股」或「想用幾多錢加注」即時試算。只係試算，唔會自動落盤。</p>`;
  const newShares=m.shares+addShares;
  const newAvg=(m.costBasis+addCapital)/newShares;
  const newTrue=Math.max(0,(m.netCost+addCapital)/newShares);
  const newGap=(newAvg/simPrice-1)*100;
  const wAfter=calcPortfolioWeight(h,addCapital);
  const weightLabel=wAfter.multiCur?`加注後佔同幣別（${cur}）組合比例`:"加注後佔組合比例";
  let warnHtml="";
  if(wAfter.sameCurCount>1&&wAfter.weightPct>=30){
    warnHtml=`<div class="attention-box"><b>Marcus 集中度警告</b><br><small>加注後 ${esc(h.code)} 佔${wAfter.multiCur?"同幣別":""}組合 <b>${fmtPct(wAfter.weightPct)}</b>（超過 30.0% 單一持股上限），風險過於集中，建議分批或減注。只係試算，唔會自動落盤。</small></div>`;
  }else if(wAfter.sameCurCount===1){
    warnHtml=`<div class="attention-box"><b>Marcus 倉位提醒</b><br><small>現時組合得一隻 ${esc(cur)} 持股（佔比 100.0%），加注會令風險進一步集中於單一股票。只係試算，唔會自動落盤。</small></div>`;
  }
  return`<div class="be-sim-out">
    <div class="kv"><span>試算參考價${m.hasPrice?"（現價）":"（假設價，非即時）"}</span><b>${fmtCur(simPrice,cur)}</b></div>
    <div class="kv"><span>預計加注股數／需要資金</span><b>${fmtNum(addShares,2)} 股｜${fmtCur(addCapital,cur)}</b></div>
    <div class="kv"><span>加注後新平均成本</span><b>${fmtCur(newAvg,cur)}</b></div>
    <div class="kv"><span>加注後新真回本價（連息費）</span><b>${fmtCur(newTrue,cur)}</b></div>
    <div class="kv"><span>新距解套 %</span><b class="${newGap<=0?"num-up":"num-warn"}">${newGap<=0?"已解套（"+fmtSignedPct(((simPrice-newAvg)/newAvg)*100)+"）":fmtSignedPct(newGap)}</b></div>
    <div class="kv"><span>${weightLabel}</span><b class="${wAfter.weightPct>=30?"num-warn":"num-flat"}">${fmtPct(wAfter.weightPct)}</b></div>
    ${warnHtml}
    <p class="be-disclaimer">以上只係 Marcus 資金試算，絕唔會自動落盤或動用你嘅證券戶口。</p>
  </div>`;
}
function breakevenHtml(){
  const allAlerts=[];
  holdings.forEach(h=>{const m=calcHolding(h);m.alerts.forEach(a=>allAlerts.push(`${h.code}：${a}`))});
  const alertBanner=allAlerts.length?`<div class="attention-box" style="margin:0 0 12px"><b>到價提醒（App 內提示）</b><br><small>${allAlerts.map(esc).join("<br>")}</small><br><small>提示只喺開啟 App 或更新報價時檢查，未接後端定時推送。</small></div>`:"";
  const cards=holdings.length?holdings.map(h=>{
    const m=calcHolding(h),w=calcPortfolioWeight(h,0),open=expandedHoldingId===h.id,cur=h.currency;
    const priceMain=m.hasPrice?fmtCur(m.curPrice,cur):"價格未能核實";
    const priceMeta=m.hasPrice
      ?`${h.priceStale?"最後更新：":""}${esc(h.priceSource||"Finnhub")}・${esc(h.priceAt||"")}`
      :"未取得報價（唔會虛構）";
    const pnlText=m.pnl!==null?`${fmtSignedCur(m.pnl,cur)} (${fmtSignedPct(m.pnlPct)})`:"—";
    const gapText=m.gapPct===null?"—":m.gapPct<=0?"已解套":`+${fmtPct(m.gapPct)}`;
    const gapCls=m.gapPct===null?"num-flat":m.gapPct<=0?"num-up":"num-warn";
    const progText=m.progressPct===null?"—":fmtPct(m.progressPct);
    const barW=m.progressPct===null?0:Math.max(0,Math.min(100,m.progressPct));
    const barCls=m.progressPct!==null&&m.progressPct>=100?"":"pending";
    let detailHtml="";
    if(open){
      const baseStressPx=m.hasPrice?m.curPrice:m.avgCost;
      const stressRows=[0.1,0.2,0.3].map(drop=>{
        const sp=baseStressPx*(1-drop);
        const sVal=m.shares*sp;
        const sPnl=sVal-m.costBasis;
        const sPnlPct=m.avgCost>0?((sp-m.avgCost)/m.avgCost)*100:0;
        const sNet=sVal-m.netCost;
        return`<tr><td>再跌 ${(drop*100).toFixed(0)}%</td><td>${fmtCur(sp,cur)}</td><td class="${numCls(sPnl)}">${fmtSignedCur(sPnl,cur)}<br><small>${fmtSignedPct(sPnlPct)}</small></td><td class="${numCls(sNet)}">${fmtSignedCur(sNet,cur)}</td></tr>`;
      }).join("");
      const newsBlock=Array.isArray(h.news)&&h.news.length
        ?h.news.map(n=>{const href=safeExternalUrl(n.url);return`<div class="be-news-item">${href?`<a href="${esc(href)}" target="_blank" rel="noopener">${esc(n.headline)}</a>`:esc(n.headline)}<small>來源：${esc(n.source||"Finnhub")}｜時間：${esc(n.at||"未能核實")}</small></div>`}).join("")
        :`<p class="hint" style="margin:4px 0">未能核實（按「更新報價與新聞」拉取 Finnhub 持股新聞；查唔到唔會虛構）。</p>`;
      const eventsBlock=Array.isArray(h.events)&&h.events.length
        ?h.events.map(ev=>`<div class="be-news-item"><b>${esc(ev.type||"事件")}</b>・${esc(ev.label)}<small>日期：${esc(ev.date)}｜來源：${esc(ev.source||"Finnhub")}｜更新：${esc(ev.at||"")}</small></div>`).join("")
        :`<p class="hint" style="margin:4px 0">未能核實（目前只接 Finnhub 業績日曆，派息／法說會若查唔到一律標「未能核實」，唔會虛構日期）。</p>`;
      const harrisonNote=m.pnlPct!==null&&m.pnlPct<=-20?`<p class="hint" style="margin:8px 0 0"><b>Dr. Harrison（心理醫生協作提醒）：</b>帳面跌幅已超過 20.0%，請按 Marcus 倉位上限分批評估，避免情緒化溝貨。</p>`:"";
      detailHtml=`<div class="be-detail">
        <div class="be-sec">
          <span class="be-role-tag evelyn">Evelyn・投資長｜盯盤、解套與持股消息</span>
          <div class="kv"><span>市值（股數 × 現價）</span><b>${m.marketValue!==null?fmtCur(m.marketValue,cur):"價格未能核實"}</b></div>
          <div class="kv"><span>現價與漲跌</span><b class="${numCls(h.changePct)}">${m.hasPrice?`${fmtCur(m.curPrice,cur)}${typeof h.changePct==="number"?" ("+fmtSignedPct(h.changePct)+")":""}`:"價格未能核實"}</b></div>
          <div class="kv"><span>距解套（成本 ÷ 現價 － 1）</span><b class="${gapCls}">${gapText}</b></div>
          <div class="kv"><span>解套進度（現價 ÷ 成本）</span><b>${progText}</b></div>
          <button class="primary" data-be-refresh="${h.id}" style="width:100%;margin-top:8px">更新 ${esc(h.code)} 報價、新聞與事件</button>
          <h4>價位提醒設定（目標／止蝕／買入區）</h4>
          <div class="be-sim-grid">
            <label><small>目標價（${esc(cur)}）</small><input data-al-target="${h.id}" type="number" step="any" min="0" placeholder="未設" value="${esc(h.alertTarget??"")}"></label>
            <label><small>止蝕價（${esc(cur)}）</small><input data-al-stop="${h.id}" type="number" step="any" min="0" placeholder="未設" value="${esc(h.alertStop??"")}"></label>
            <label><small>買入區下限</small><input data-al-low="${h.id}" type="number" step="any" min="0" placeholder="未設" value="${esc(h.alertBuyLow??"")}"></label>
            <label><small>買入區上限</small><input data-al-high="${h.id}" type="number" step="any" min="0" placeholder="未設" value="${esc(h.alertBuyHigh??"")}"></label>
          </div>
          <button data-al-save="${h.id}" style="width:100%">儲存並同步到價推播提醒</button>
          <p class="be-disclaimer">已接通後台定時檢查（配合手機通知中心＋背景喚醒，到價即自動彈 iPhone 通知；只作提醒，絕唔自動買賣）。</p>
          <h4>持股相關新聞${h.newsAt?`（更新：${esc(h.newsAt)}）`:""}</h4>
          ${newsBlock}
          <h4>事件日曆（業績／派息／法說會）</h4>
          ${eventsBlock}
        </div>

        <div class="be-sec">
          <span class="be-role-tag marcus">Marcus・財務長｜真回本、加注試算與風控</span>
          <div class="kv"><span>持股數／平均成本</span><b>${fmtNum(m.shares,2)} 股｜${fmtCur(m.avgCost,cur)}</b></div>
          <div class="kv"><span>買入手續費／累計已收股息</span><b>${fmtCur(m.buyFee,cur)}｜${fmtCur(m.dividends,cur)}</b></div>
          <div class="kv"><span>現時佔${w.multiCur?"同幣別":""}組合比例</span><b class="${w.sameCurCount>1&&w.weightPct>=30?"num-warn":"num-flat"}">${fmtPct(w.weightPct)}</b></div>
          <div class="be-true-box">${m.trueBreakeven<=0?"累計已收股息已覆蓋全部成本同手續費，已真正回本。":`計埋股息同手續費，升到 <b>${fmtCur(m.trueBreakeven,cur)}</b> 先真正回本${m.trueGapPct!==null?(m.trueGapPct<=0?"（現價已高於真回本價）":`（距真回本仲要升 ${fmtPct(m.trueGapPct)}）`):""}。`}</div>
          <h4>加注試算（只係試算，唔會自動買賣）</h4>
          ${m.hasPrice?"":`<label><small>試算假設價（${esc(cur)}・非即時報價）</small><input data-sim-px="${h.id}" type="number" step="any" min="0" placeholder="例：${esc(m.avgCost)}"></label>`}
          <div class="be-sim-grid">
            <label><small>想加幾多股</small><input data-sim-shares="${h.id}" type="number" step="any" min="0" placeholder="輸入股數"></label>
            <label><small>或想用幾多錢加注（${esc(cur)}）</small><input data-sim-budget="${h.id}" type="number" step="any" min="0" placeholder="輸入金額"></label>
          </div>
          <div id="beSimOut-${h.id}">${renderSimOutput(h,m,0,0,0)}</div>
          <h4>情景試算（以${m.hasPrice?"現價":"成本價（未有現價）"}再跌）</h4>
          <table class="be-stress">
            <tr><th>情境</th><th>假設價</th><th>帳面損益</th><th>連息費淨損益</th></tr>
            ${stressRows}
          </table>
          ${harrisonNote}
        </div>

        <div class="be-sec">
          <span class="be-role-tag claire">Claire・幕僚長｜一句總結與批准把關</span>
          <p style="margin:4px 0 10px;font-weight:700">${esc(claireStockSummary(h,m,w))}</p>
          <div class="row">
            <button class="approve" data-be-report="${h.id}">生成匯報等批准</button>
            <button data-be-edit="${h.id}">編輯持股</button>
          </div>
          <button class="danger" data-be-del="${h.id}" style="width:100%;margin-top:8px">刪除持股</button>
        </div>
      </div>`;
    }
    return`<div class="be-card ${m.alerts.length?"has-alert":""}">
      <div class="be-head" data-be-toggle="${h.id}">
        <div class="be-title-wrap"><span class="be-code">${esc(h.code)}</span>${h.name?`<span class="be-name">${esc(h.name)}</span>`:""}</div>
        <div class="be-price-wrap"><span class="be-price">${priceMain}</span><span class="be-meta">${priceMeta}</span></div>
      </div>
      ${m.alerts.length?`<div class="be-alert-strip">到價提醒：${esc(m.alerts.join("｜"))}</div>`:""}
      <div class="be-metrics" data-be-toggle="${h.id}">
        <div class="be-metric"><span>損益</span><b class="${numCls(m.pnl)}">${pnlText}</b></div>
        <div class="be-metric"><span>距解套</span><b class="${gapCls}">${gapText}</b></div>
        <div class="be-metric"><span>解套進度</span><b>${progText}</b></div>
      </div>
      <div class="be-prog-row" data-be-toggle="${h.id}">
        <div class="progress"><i class="${barCls}" style="width:${barW}%"></i></div>
        <span class="be-prog-toggle">${open?"收起詳情":"展開試算與新聞"}</span>
      </div>
      ${detailHtml}
    </div>`;
  }).join(""):`<div class="card empty"><p>未有持股記錄，系統唔會寫死示範持股。</p><p class="hint">按下面「新增持股」輸入代號、股數同平均成本價，Evelyn、Marcus 同 Claire 就會分工幫你追蹤解套進度同風控。</p><button class="primary" id="beAddEmpty" style="width:100%">新增第一隻持股</button></div>`;

  return`
    <div class="be-claire">
      <span class="be-role-tag claire">Claire・幕僚長｜總結</span>
      <p style="margin:2px 0 0;font-weight:700">${esc(claireOverallSummary())}</p>
    </div>
    <div class="row" style="margin-bottom:8px">
      <button class="primary" id="beRefreshAll">更新報價與新聞</button>
      <button id="beAddBtn">新增持股</button>
    </div>
    ${holdings.length?`<button class="approve" id="beJointReport" style="width:100%;margin-bottom:8px">生成三人聯合匯報等批准（Evelyn → Marcus → Claire）</button>`:""}
    <p class="hint" id="beStatus" style="margin:4px 0 8px">資料來源：Finnhub（經後端 Secret）；唔虛構股價新聞、唔自動買賣。</p>
    ${alertBanner}
    ${cards}`;
}
function bindBreakeven(){
  const add=$("#beAddBtn"),addE=$("#beAddEmpty");
  if(add)add.onclick=()=>openHoldingForm(null);
  if(addE)addE.onclick=()=>openHoldingForm(null);
  const refAll=$("#beRefreshAll");
  if(refAll)refAll.onclick=()=>refreshHoldingIntel(null);
  const jr=$("#beJointReport");
  if(jr)jr.onclick=()=>buildBreakevenReportTask(null);
  $$("[data-be-toggle]").forEach(el=>el.onclick=()=>{
    const id=Number(el.dataset.beToggle);
    expandedHoldingId=expandedHoldingId===id?null:id;
    renderTools();
  });
  $$("[data-be-refresh]").forEach(b=>b.onclick=()=>refreshHoldingIntel(Number(b.dataset.beRefresh)));
  $$("[data-al-save]").forEach(b=>b.onclick=()=>{
    const id=Number(b.dataset.alSave),h=holdings.find(x=>x.id===id);if(!h)return;
    const readPos=sel=>{const el=document.querySelector(sel);const v=Number(el?.value);return Number.isFinite(v)&&v>0?v:null};
    h.alertTarget=readPos(`[data-al-target="${id}"]`);
    h.alertStop=readPos(`[data-al-stop="${id}"]`);
    h.alertBuyLow=readPos(`[data-al-low="${id}"]`);
    h.alertBuyHigh=readPos(`[data-al-high="${id}"]`);
    store.set("holdings",holdings);
    window.OneCorpFeatures?.syncRemindersToServer?.().catch(()=>{});
    renderTools();
    const st=$("#beStatus");if(st)st.textContent=`已儲存 ${h.code} 到價提醒並同步去後台推播引擎！`;
  });
  $$("[data-sim-shares],[data-sim-budget],[data-sim-px]").forEach(inp=>{
    const id=Number(inp.dataset.simShares||inp.dataset.simBudget||inp.dataset.simPx);
    inp.oninput=()=>{
      const h=holdings.find(x=>x.id===id);if(!h)return;
      const shEl=document.querySelector(`[data-sim-shares="${id}"]`);
      const bgEl=document.querySelector(`[data-sim-budget="${id}"]`);
      const pxEl=document.querySelector(`[data-sim-px="${id}"]`);
      if(inp===shEl&&shEl.value&&bgEl)bgEl.value="";
      if(inp===bgEl&&bgEl.value&&shEl)shEl.value="";
      const out=document.querySelector(`#beSimOut-${id}`);
      if(out)out.innerHTML=renderSimOutput(h,calcHolding(h),shEl?.value,bgEl?.value,pxEl?.value);
    };
  });
  $$("[data-be-report]").forEach(b=>b.onclick=()=>{
    const h=holdings.find(x=>x.id===Number(b.dataset.beReport));
    if(h)buildBreakevenReportTask(h);
  });
  $$("[data-be-edit]").forEach(b=>b.onclick=()=>{
    const h=holdings.find(x=>x.id===Number(b.dataset.beEdit));
    if(h)openHoldingForm(h);
  });
  $$("[data-be-del]").forEach(b=>b.onclick=()=>{
    const id=Number(b.dataset.beDel),h=holdings.find(x=>x.id===id);if(!h)return;
    if(b.dataset.armed!=="1"){b.dataset.armed="1";b.textContent=`再撳一次確認刪除 ${h.code}`;return}
    holdings=holdings.filter(x=>x.id!==id);
    if(expandedHoldingId===id)expandedHoldingId=null;
    store.set("holdings",holdings);
    window.OneCorpFeatures?.syncRemindersToServer?.().catch(()=>{});
    renderTools();
  });
}
const SERVER_DUTY_IDS=new Set(["claire","marcus","evelyn","nathan","ryan","harrison","vance","alan","lucas","victoria","sophie"]);
function moreHtml(c,duty){
  let extra="";
  if(c.id==="alan")extra=alanBookReaderHtml();
  if(c.id==="lucas")extra=window.OneCorpFeatures?window.OneCorpFeatures.lucasStudioHtml(episodes):"";
  if(c.id==="ryan")extra=window.OneCorpFeatures?window.OneCorpFeatures.ryanHealthHtml(healthLogs,fitness,todayKey()):"";
  if(c.id==="marcus")extra=moneyHtml();
  if(c.id==="evelyn")extra=watchHtml();
  if(c.id==="vance")extra=vanceBaziHtml();
  if(SERVER_DUTY_IDS.has(c.id)){
    const schedOpts=["每日 08:00","每日 08:30","每日 12:30","每日 20:00","每晚 21:00 對數","每日 22:00"];
    if(duty.schedule&&!schedOpts.includes(duty.schedule))schedOpts.unshift(duty.schedule);
    return`<div class="card"><h3>後台定時自動提醒</h3>
     <div class="duty"><div><b>${c.duty}</b><br><small>${esc(duty.schedule)} 後台自動推播</small></div>
     <button class="switch ${duty.on?"on":""}" id="dutyToggle"><i></i></button></div>
     <label><small>每日推播時間（香港時間）</small><select id="dutySchedule">
     ${schedOpts.map(s=>`<option ${s===duty.schedule?"selected":""}>${s}</option>`).join("")}
     </select></label>
     <button class="primary" id="dutyRun" style="width:100%">立即執行一次</button></div>${extra}`;
  }
  const bgHint=c.id==="evelyn"
    ? "Evelyn 嘅背景自動推播由下面「自動模擬倉」同「關注股新聞／到價提醒」控制。"
    : c.id==="nathan"
      ? "Nathan 嘅背景實時巴士推播由「工具 → 巴士」收工提醒控制。"
      : `${c.name} 屬於即時應召專員，有需要隨時撳下面即刻開工。`;
  return`<div class="card"><h3>即時開工</h3>
    <p class="hint" style="margin:0 0 10px">${bgHint}</p>
    <button class="primary" id="dutyRun" style="width:100%">即刻叫 ${esc(c.name)} 開工</button></div>${extra}`;
}
function bindMore(c){
  const duty=duties.find(d=>d.id===c.id);
  const dt=$("#dutyToggle");
  if(dt&&duty)dt.onclick=()=>{duty.on=!duty.on;store.set("duties",duties);window.OneCorpFeatures?.syncRemindersToServer?.().catch(()=>{});renderPeople();renderAll()};
  const ds=$("#dutySchedule");
  if(ds&&duty)ds.onchange=e=>{duty.schedule=e.target.value;store.set("duties",duties);window.OneCorpFeatures?.syncRemindersToServer?.().catch(()=>{});renderAll()};
  const dr=$("#dutyRun");
  if(dr)dr.onclick=()=>runDuty(c);
  if(c.id==="alan"){bindAlanBookReader()}
  if(c.id==="lucas"&&window.OneCorpFeatures)window.OneCorpFeatures.bindLucasStudio(episodes,v=>store.set("episodes",v),renderPeople);
  if(c.id==="ryan"&&window.OneCorpFeatures)window.OneCorpFeatures.bindRyanHealth(healthLogs,v=>store.set("healthLogs",v),()=>{fitness[todayKey()]=!fitness[todayKey()];store.set("fitness",fitness)},todayKey(),()=>{renderPeople();renderAll()},(dt,done)=>{if(done)fitness[dt]=true;else delete fitness[dt];store.set("fitness",fitness)});
  if(c.id==="marcus")bindMoney(()=>renderPeople());
  if(c.id==="evelyn")bindWatch(()=>renderPeople());
  if(c.id==="vance")bindVanceBazi(()=>renderPeople())}
function calcRealAssets(prefs,exps){
  const ra=prefs&&prefs.realAssets&&typeof prefs.realAssets==="object"?prefs.realAssets:null;
  if(!ra||!(Number(ra.asOfTs)>0)){
    return{configured:false,bankCash:0,eWallet:0,savingsOther:0,baseTotal:0,delta:0,incomeAfter:0,expenseAfter:0,countAfter:0,current:0,asOfTs:0,updatedAt:""};
  }
  const r2=n=>Math.round((Number(n)||0)*100)/100;
  const bankCash=Math.max(0,r2(ra.bankCash));
  const eWallet=Math.max(0,r2(ra.eWallet));
  const savingsOther=Math.max(0,r2(ra.savingsOther));
  const baseTotal=r2(bankCash+eWallet+savingsOther);
  const asOfTs=Number(ra.asOfTs);
  let incomeAfter=0,expenseAfter=0,countAfter=0;
  for(const e of (Array.isArray(exps)?exps:[])){
    if(!e||Number(e.at)<asOfTs)continue;
    const k=txnKind(e);
    const amt=Math.max(0,Number(e.amount)||0);
    if(k==="income"||k==="refund"){incomeAfter+=amt;countAfter++}
    else if(k==="expense"){expenseAfter+=amt;countAfter++}
  }
  const delta=r2(incomeAfter-expenseAfter);
  return{configured:true,bankCash,eWallet,savingsOther,baseTotal,delta,incomeAfter:r2(incomeAfter),expenseAfter:r2(expenseAfter),countAfter,current:r2(baseTotal+delta),asOfTs,updatedAt:String(ra.updatedAt||"")};
}
function moneyHtml(){
  maybeQueueMonthlySalaryDraft();
  const curMonth=hkMonthKey(Date.now());
  const curMonthShort=`${Number(curMonth.slice(5,7))}月`;
  const mFlow=calcCashflow(expenses,curMonth);
  const allFlow=calcCashflow(expenses,null);
  const ra=calcRealAssets(pushPrefs,expenses);
  const sal=(pushPrefs&&pushPrefs.salary)||{};
  const filtered=expenses.filter(e=>{
    const k=txnKind(e);
    if(moneyFilter==="本月")return hkMonthKey(e.at)===curMonth;
    if(moneyFilter==="開支")return k==="expense";
    if(moneyFilter==="收入")return k==="income";
    return true;
  });
  const fmtSigned=(amt,k)=>k==="income"?`<span class="amt-in">+${money(amt)}</span>`:k==="refund"?`<span class="amt-ref">${money(amt)}（退款）</span>`:`<span class="amt-out">-${money(amt)}</span>`;
  const fmtStatAmt=n=>{
    const v=Math.abs(Number(n)||0);
    return "$"+v.toLocaleString("en-US",{minimumFractionDigits:v%1?2:0,maximumFractionDigits:2});
  };
  const renderEditForm=(prefix,item)=>{
    const k=editKindBuf==="income"?"income":"expense";
    const dtVal=hkDateIso(item.at);
    return`<div class="money-edit-box">
      <div class="btn-grid-2" style="margin-bottom:8px">
        <button type="button" class="${k==="expense"?"primary":""}" data-${prefix}-kind="expense">− 開支</button>
        <button type="button" class="${k==="income"?"primary":""}" data-${prefix}-kind="income">＋ 收入</button>
      </div>
      <input id="${prefix}EditMerch" placeholder="項目／商戶名稱" value="${esc(item.merchant||"")}">
      <input id="${prefix}EditNote" placeholder="付款了甚麼？（例：午餐、搭車、過數俾朋友）" value="${esc(item.note||"")}" style="margin:6px 0 0">
      <div class="form-grid-2" style="margin:6px 0 8px">
        <input id="${prefix}EditAmt" type="number" step="0.01" inputmode="decimal" placeholder="金額 HK$" value="${esc(item.amount??"")}">
        <input id="${prefix}EditDate" type="date" value="${esc(dtVal)}">
      </div>
      <div class="btn-grid-2">
        <button type="button" class="primary" data-${prefix}-save="${item.id}">儲存修改</button>
        <button type="button" data-${prefix}-cancel="1">取消</button>
      </div>
    </div>`;
  };
  return`<div class="card">
   <div class="gmp-sec-head">
     <h3>Marcus 收支帳本</h3>
     <button type="button" id="pullPendingBtn" class="compact-btn">同步背景草稿</button>
   </div>
   <div class="stat-row" style="margin:10px 0 12px">
     <div class="stat"><b class="amt-in">+${fmtStatAmt(mFlow.income)}</b><span>${curMonthShort}收入</span></div>
     <div class="stat"><b class="amt-out">-${fmtStatAmt(mFlow.expense)}</b><span>${curMonthShort}開支</span></div>
     <div class="stat"><b style="color:${mFlow.net>=0?"#5eead4":"#fca5a5"}">${mFlow.net>=0?"+":"-"}${fmtStatAmt(mFlow.net)}</b><span>本月淨額</span></div>
   </div>
   <div class="subcard" style="margin:10px 0">
     <div class="gmp-sec-head" style="margin-bottom:4px">
       <h4 style="margin:0">真實資產（剩餘追蹤）</h4>
       <span class="ledger-tag">隨記帳自動加減</span>
     </div>
     ${ra.configured
       ? `<div style="font-size:24px;font-weight:800;margin:4px 0" class="${ra.current>=0?"amt-in":"amt-out"}">${ra.current<0?"-":""}${money(Math.abs(ra.current))}</div>
          <p class="hint" style="margin:2px 0 4px">基準 ${money(ra.baseTotal)}（銀行現金 ${money(ra.bankCash)}・電子錢包 ${money(ra.eWallet)}${ra.savingsOther>0?`・儲蓄其他 ${money(ra.savingsOther)}`:""}）｜校準後變動 ${ra.delta>=0?"+":"-"}${money(Math.abs(ra.delta))}（${ra.countAfter} 筆已入帳）</p>
          <p class="hint" style="margin:0">自 ${esc(ra.updatedAt)} 校準起自動加減之後確認入帳嘅收支${drafts.length?`；現有 ${drafts.length} 筆待確認草稿（未扣數）`:""}。</p>`
       : `<p class="hint" style="margin:2px 0 0">未設定起始真實資產；輸入現有銀行／現金／八達通總額後，每次記帳入帳會自動扣減或加返，隨時睇清仲剩幾多。</p>`}
     <details class="conv" style="margin-top:8px" ${ra.configured?"":"open"}>
       <summary>${ra.configured?"校準／修改真實資產基準":"設定起始真實資產"}</summary>
       <div style="margin-top:8px">
         <label><small>銀行／現金（HK$）</small><input id="raBankInput" type="number" step="0.01" min="0" inputmode="decimal" placeholder="例：50000" value="${ra.configured?esc(ra.bankCash):""}"></label>
         <label><small>八達通／PayMe／AlipayHK（HK$）</small><input id="raWalletInput" type="number" step="0.01" min="0" inputmode="decimal" placeholder="例：800" value="${ra.configured?esc(ra.eWallet):""}"></label>
         <label><small>儲蓄／其他真實資產（HK$，選填）</small><input id="raOtherInput" type="number" step="0.01" min="0" inputmode="decimal" placeholder="例：0" value="${ra.configured&&ra.savingsOther?esc(ra.savingsOther):""}"></label>
         <div class="btn-grid-2" style="margin-top:6px">
           <button type="button" class="primary" id="saveRealAssetsBtn">${ra.configured?"重新校準（由而家計）":"儲存並開始追蹤"}</button>
           ${ra.configured?`<button type="button" class="danger-ghost" id="clearRealAssetsBtn">重設清空</button>`:`<button type="button" id="raUseZeroBtn">清零重填</button>`}
         </div>
         <p class="hint" id="raMsg" style="margin:6px 0 0"></p>
       </div>
     </details>
   </div>
   <p class="hint">自動接收 Gmail（PayMe／AlipayHK／銀行）、八達通同捷徑草稿；同時支援隨時手動記帳同修改每筆金額、項目及收支類型。</p>

   ${gmailLedgerCardHtml()}

   <details class="conv" style="margin:10px 0">
     <summary>自動記帳設定與通道實測（AlipayHK SMS／八達通／捷徑）</summary>
     <div style="margin-top:8px">${window.OneCorpFeatures?window.OneCorpFeatures.marcusShortcutsGuideHtml():""}</div>
   </details>

   <details class="conv" style="margin:10px 0">
     <summary>手動記帳 ／ 補記其他日子</summary>
     <div style="margin-top:8px">
       <div class="btn-grid-2" style="margin-bottom:8px">
         <button type="button" class="${manualTxnKind==="expense"?"primary":""}" id="mkExpBtn">− 記開支</button>
         <button type="button" class="${manualTxnKind==="income"?"primary":""}" id="mkIncBtn">＋ 記收入</button>
       </div>
       <div class="chip-row" style="margin-bottom:6px">
         ${[0,-1,-2].map((off,idx)=>{
           const dt=hkDateIso(Date.now()+off*86400*1000);
           const lbl=["今日","尋日","前日"][idx];
           const cur=manualTxnDate||todayKey();
           return`<button type="button" class="chip ${cur===dt?"on":""}" data-mdate="${dt}">${lbl}</button>`;
         }).join("")}
       </div>
       <input id="manualMerch" placeholder="${manualTxnKind==="income"?"項目（例：出糧、朋友夾飯回水）":"項目（例：午餐、買日用品）"}" style="margin:0 0 8px">
       <input id="manualNote" placeholder="備註：付款了甚麼？（選填，例：拉麵、日用品）" style="margin:0 0 8px">
       <div class="form-grid-2" style="margin-bottom:8px">
         <input id="manualAmt" type="number" step="0.01" inputmode="decimal" placeholder="金額 HK$">
         <input id="manualDate" type="date" value="${esc(manualTxnDate||todayKey())}">
       </div>
       <button type="button" class="primary" id="manualAddBtn" style="width:100%">${manualTxnKind==="income"?"＋ 立即記收入入帳":"− 立即記開支入帳"}</button>
     </div>
   </details>

   <details class="conv" style="margin:10px 0">
     <summary>每月固定出糧設定${sal.amount?`（每月 ${sal.day||1} 號｜+${money(sal.amount)}）`:"（未設定）"}</summary>
     <p class="hint" style="margin:6px 0 8px">設好後，每月到出糧日 Marcus 會自動起一張「出糧／薪金」草稿等你一撳確認。</p>
     <div class="form-grid-2" style="margin-bottom:8px">
       <input id="salAmt" type="number" step="1" inputmode="decimal" placeholder="每月薪金 HK$" value="${esc(sal.amount||"")}">
       <input id="salDay" type="number" min="1" max="31" inputmode="numeric" placeholder="出糧日 (1-31)" value="${esc(sal.day||"")}">
     </div>
     <div class="btn-grid-2">
       <button type="button" class="primary" id="saveSalBtn">儲存設定</button>
       <button type="button" id="nowSalBtn">今月起草稿</button>
     </div>
     <p class="hint" id="salMsg" style="margin-top:6px"></p>
   </details>

   <details class="conv" style="margin:10px 0">
     <summary>貼通知文字 ／ AI 識別收據截圖</summary>
     <textarea id="importText" rows="3" placeholder="例：[AlipayHK]於…支付 HKD58.00 / Auster Lau 已向你過數 - 港幣 120 / HSBC 轉賬 HKD538" style="margin-top:8px"></textarea>
     <div class="btn-grid-2" style="margin-bottom:8px">
       <button class="primary" id="importBtn">整草稿</button>
       <label class="file-btn"><span>揀收據截圖</span><input id="shotFile" type="file" accept="image/*" hidden></label>
     </div>
     <div id="shotPreview"></div>
     <div class="chip-row">${[20,50,100,200].map(n=>`<button class="chip amt-chip" data-amt="${n}">HK$${n}</button>`).join("")}</div>
   </details>

   <div class="gmp-sec-head" style="margin:12px 0 6px">
     <h4 style="margin:0">待確認草稿（${drafts.length}）</h4>
     ${drafts.filter(d=>d.status!=="疑似重複").length>=2?`<button type="button" class="primary compact-btn" id="confirmAllDraftsBtn">✓ 一鍵全部確認（${drafts.filter(d=>d.status!=="疑似重複").length}）</button>`:""}
   </div><div id="draftList">
   ${drafts.map(d=>{
     const k=txnKind(d);
     const isEditing=String(editingDraftId)===String(d.id);
     const purposeLine=String(d.note||d.emailSummary||d.emailSubject||deriveSummaryFromRaw(d.raw,d.merchant)||"").trim();
     return`<div class="card ${d.status==="疑似重複"?"attention":""}">
       <div class="ledger-head">
         <div class="ledger-main">${fmtSigned(d.amount,k)} <b>${esc(d.merchant)}</b></div>
         <span class="ledger-tag">${esc(d.source||"草稿")}</span>
       </div>
       <small class="ledger-sub">${esc(d.status)}・${hkDateIso(d.at)}</small>
       ${purposeLine?`<div class="ledger-note"><b>付款了甚麼：</b>${esc(purposeLine)}</div>`:""}
       ${d.raw?`<details class="ledger-raw"><summary>展開原電郵／通知內容</summary><div>${esc(d.raw)}</div></details>`:""}
       ${isEditing
         ? renderEditForm("dr",d)
         : `<div class="btn-grid-2" style="margin-top:10px">
              <button class="primary" data-confirm="${d.id}">${k==="income"?"確認收入 ＋":k==="refund"?"確認退款":"確認開支 −"}</button>
              ${k!=="refund"?`<button data-flip-kind="${d.id}">${k==="income"?"轉為開支":"轉為收入"}</button>`:`<button data-edit-draft="${d.id}">編輯</button>`}
              ${k!=="refund"?`<button data-edit-draft="${d.id}">編輯</button>`:""}
              <button data-drop="${d.id}">掉棄</button>
            </div>`}
     </div>`;}).join("")||'<p class="hint">未有待確認草稿。</p>'}</div>

   <h4>已入帳明細（累計淨額 ${allFlow.net>=0?"+":"-"}${money(Math.abs(allFlow.net))}）</h4>
   <div class="chip-row">${["本月","全部","開支","收入"].map(f=>`<button type="button" class="chip ${moneyFilter===f?"on":""}" data-mfilter="${f}">${f}</button>`).join("")}</div>
   ${filtered.slice(0,moneyShowAll?60:10).map(e=>{
     const k=txnKind(e);
     const isEditing=String(editingExpId)===String(e.id);
     if(isEditing){
       return`<div class="ledger-item editing">
         <div class="ledger-sub" style="margin-bottom:6px">編輯已入帳項目（${esc(e.source||"記錄")}）</div>
         ${renderEditForm("ex",e)}
       </div>`;
     }
     const expNote=String(e.note||e.emailSummary||e.emailSubject||deriveSummaryFromRaw(e.raw,e.merchant)||"").trim();
     return`<div class="ledger-row">
       <div class="ledger-info">
         <div class="ledger-line">${fmtSigned(e.amount,k)} <b class="ledger-merch">${esc(e.merchant)}</b></div>
         <small class="ledger-sub">${esc(e.source||"")}・${new Date(e.at).toLocaleString("zh-HK",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"})}</small>
         ${expNote?`<div class="ledger-note">付款了甚麼：${esc(expNote)}</div>`:""}
         ${e.raw?`<details class="ledger-raw"><summary>展開原電郵／通知</summary><div>${esc(e.raw)}</div></details>`:""}
       </div>
       <div class="ledger-actions">
         <button type="button" class="mini-btn" data-edit-exp="${e.id}">改</button>
         <button type="button" class="mini-btn danger-ghost" data-del-exp="${e.id}">刪</button>
       </div>
     </div>`;}).join("")||'<p class="hint">呢個篩選暫未有入帳記錄。</p>'}
   ${filtered.length>10?`<button type="button" class="compact-btn" id="moneyShowAllBtn" style="width:100%;margin-top:6px">${moneyShowAll?"收起明細":`展開全部（共 ${filtered.length} 筆）`}</button>`:""}

   <div class="attention-box"><b>每晚對數提醒 21:00</b><br><small>未確認草稿 ${drafts.length} 筆；疑似重複 ${drafts.filter(d=>d.status==="疑似重複").length} 筆。</small></div></div>`}
function googleSignInButtonHtml(label,id){
  return`<button type="button" class="gsi-material-button" id="${id}">
    <span class="gsi-material-button-icon" aria-hidden="true">
      <svg viewBox="0 0 48 48" width="18" height="18" style="display:block">
        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
      </svg>
    </span>
    <span class="gsi-material-button-contents">${esc(label)}</span>
  </button>`;
}
function deriveSummaryFromRaw(raw,merchant){
  const s=String(raw||"").replace(/\r/g,"").trim();
  if(!s)return"";
  const lines=s.split("\n").map(l=>l.trim()).filter(Boolean);
  let from="",subj="",body="";
  if(lines.some(l=>/^(?:發件人|主旨|內容)：/.test(l))){
    for(const l of lines){
      if(l.startsWith("發件人："))from=l.slice(4).trim();
      else if(l.startsWith("主旨："))subj=l.slice(3).trim();
      else if(l.startsWith("內容："))body+=(body?" ":"")+l.slice(3).trim();
      else body+=(body?" ":"")+l;
    }
  }else{
    const parts=s.split("｜").map(x=>x.trim()).filter(Boolean);
    subj=parts[0]||"";
    body=parts.slice(1).join("｜");
  }
  const clean=txt=>String(txt||"")
    .replace(/view\s+in\s+browser|do\s+not\s+reply|請勿回覆.*?電郵|如未能正常顯示.*?(?:按此|瀏覽器)|繁體中文\s*[\|｜\/]\s*english/gi,"")
    .replace(/\s+/g," ").trim();
  const cSubj=clean(subj),cBody=clean(body),cFrom=clean(from);
  const out=[];
  if(cFrom&&!cSubj.includes(cFrom))out.push(cFrom);
  if(cSubj)out.push(cSubj);
  else if(cBody)out.push(cBody);
  let res=out.join("｜").trim();
  if(res&&merchant&&res===String(merchant).trim()&&cBody&&cBody!==res)res=cBody;
  if(!res)res=cBody;
  return res.slice(0,120);
}
let gmailSyncBusy=false;
let gmailSyncNote="";
function getKnownGmailIds(excludeSet){
  const set=new Set();
  for(const d of drafts){
    if(!d?.gmailMsgId)continue;
    const mid=String(d.gmailMsgId);
    if(excludeSet&&excludeSet.has(mid))continue;
    set.add(mid);
  }
  for(const e of expenses)if(e?.gmailMsgId)set.add(String(e.gmailMsgId));
  const seen=Array.isArray(pushPrefs?.gmailSeenIds)?pushPrefs.gmailSeenIds:[];
  for(const id of seen){
    if(!id)continue;
    const mid=String(id);
    if(excludeSet&&excludeSet.has(mid))continue;
    set.add(mid);
  }
  return Array.from(set).slice(-160);
}
function rememberGmailSeenId(mid){
  if(!mid)return;
  const prev=Array.isArray(pushPrefs?.gmailSeenIds)?pushPrefs.gmailSeenIds:[];
  if(prev.includes(String(mid)))return;
  pushPrefs={...(pushPrefs&&typeof pushPrefs==="object"?pushPrefs:{}),gmailSeenIds:[...prev,String(mid)].slice(-140)};
  store.set("pushPrefs",pushPrefs);
}
function gmailLedgerCardHtml(){
  const connected=Boolean(window.__onecorpGmailConnected&&window.__onecorpGmailConnected());
  const gEmail=connected&&window.__onecorpGmailEmail?window.__onecorpGmailEmail():"";
  const pendingUrl=gmailSyncBusy&&window.__onecorpPendingGmailAuthUrl?window.__onecorpPendingGmailAuthUrl:"";
  return`<div class="subcard gmail-sync-card">
    <div class="gmp-sec-head" style="margin-bottom:6px">
      <h4 style="margin:0;display:flex;align-items:center;gap:6px">${uiIcon("mail","ui-ic-inline")}Gmail 自動記帳</h4>
      <span class="gmail-state-pill ${connected?"on":""}">${connected?"已連接（唯讀）":"未連接"}</span>
    </div>
    ${connected
      ?`<p class="hint" style="margin:0 0 8px">${gEmail?`目前連接記帳信箱：${esc(gEmail)}（獨立於 OneCorp 登入帳號）。`:"只定向掃描 PayMe、AlipayHK 及銀行付款電郵，"}自動略過錢包增值及重複紀錄；憑證僅暫存本機記憶體。</p>
        <div class="btn-grid-2">
          <button type="button" class="primary" id="gmailSyncNowBtn" ${gmailSyncBusy?"disabled":""}>${gmailSyncBusy?"掃描緊 Gmail…":"掃描近 14 日付款"}</button>
          <button type="button" id="gmailDisconnectBtn" ${gmailSyncBusy?"disabled":""}>斷開連接</button>
        </div>`
      :`<p class="hint" style="margin:0 0 8px">獨立連接記帳用嘅 Gmail（純唯讀，可揀同 OneCorp 登入唔同嘅信箱），唔會改動原本登入狀態；只撈取付款電郵並略過增值。</p>
        ${googleSignInButtonHtml(gmailSyncBusy?"等待 Google 授權中…":"使用 Google 連接 Gmail 自動記帳","gmailConnectBtn")}`}
    ${gmailSyncNote?`<p class="hint gmail-sync-note" style="margin:8px 0 0">${esc(gmailSyncNote)}${pendingUrl?`<br><a href="${esc(pendingUrl)}" target="_blank" rel="noopener noreferrer" style="color:#5eead4;text-decoration:underline">如果未自動彈出 Google 頁面，可撳此打開授權頁 →</a>`:""}</p>`:""}
  </div>`;
}
async function syncGmailPayments(opts={}){
  if(gmailSyncBusy)return;
  const gToken=window.__onecorpGmailToken?window.__onecorpGmailToken():"";
  if(!gToken){
    gmailSyncNote="未連接 Gmail 唯讀授權，請先撳上方 Google 按鈕連接。";
    if(typeof opts.onDone==="function")opts.onDone();
    return;
  }
  gmailSyncBusy=true;
  gmailSyncNote="正在向 Gmail 掃描最新付款通知（只查付款電郵）…";
  if(typeof opts.onDone==="function")opts.onDone();
  try{
    const headers={"Content-Type":"application/json","x-gmail-access-token":gToken};
    if(window.__onecorpIdToken){
      const idTok=await window.__onecorpIdToken(false);
      if(idTok)headers.Authorization="Bearer "+idTok;
    }
    const refreshDraftIds=drafts.filter(d=>d?.gmailMsgId).map(d=>String(d.gmailMsgId)).slice(0,12);
    const refreshSet=new Set(refreshDraftIds);
    const r=await fetchWithTimeout("/api/gmail/sync-payments",{
      method:"POST",
      headers,
      body:JSON.stringify({
        days:Number(opts.days)||14,
        maxResults:25,
        knownGmailIds:getKnownGmailIds(refreshSet),
        refreshDraftIds,
      }),
    },25000);
    const data=await r.json().catch(()=>({}));
    if(r.status===401||data.reauth){
      window.__onecorpDisconnectGmail?.();
      gmailSyncNote=data.error||"Gmail 授權已過期，請重新撳 Google 按鈕連接。";
      return;
    }
    if(!r.ok||!data.ok){
      gmailSyncNote=data.error||"掃描 Gmail 失敗，請稍後再試。";
      return;
    }
    const seenIds=new Set(Array.isArray(pushPrefs?.gmailSeenIds)?pushPrefs.gmailSeenIds:[]);
    let added=0,updated=0,removedInvalid=0,dups=0,seenChanged=false;

    const invalidList=Array.isArray(data.invalidDraftIds)?data.invalidDraftIds.map(String):[];
    if(invalidList.length){
      const invalidSet=new Set(invalidList);
      const beforeLen=drafts.length;
      drafts=drafts.filter(d=>{
        const mid=d?.gmailMsgId?String(d.gmailMsgId):"";
        if(mid&&invalidSet.has(mid)){
          if(editingDraftId&&String(editingDraftId)===String(d.id))editingDraftId=null;
          seenIds.add(mid);
          seenChanged=true;
          return false;
        }
        return true;
      });
      removedInvalid=beforeLen-drafts.length;
    }

    const refreshed=Array.isArray(data.refreshedItems)?data.refreshedItems:[];
    for(const ref of refreshed){
      const mid=String(ref?.gmailMsgId||"");
      if(!mid)continue;
      const d=drafts.find(x=>x?.gmailMsgId&&String(x.gmailMsgId)===mid);
      if(!d)continue;
      if(!d.merchantEdited&&ref.merchant)d.merchant=ref.merchant;
      if(!d.noteEdited&&ref.note)d.note=ref.note;
      if(ref.emailFrom!==undefined)d.emailFrom=ref.emailFrom;
      if(ref.emailSubject!==undefined)d.emailSubject=ref.emailSubject;
      if(ref.emailSummary!==undefined)d.emailSummary=ref.emailSummary;
      if(ref.raw)d.raw=ref.raw;
      if(ref.source)d.source=ref.source;
      updated++;
    }

    const incoming=Array.isArray(data.items)?data.items:[];
    for(const item of incoming){
      const mid=String(item.gmailMsgId||"");
      const k=txnKind(item);
      const expDup=expenses.some(x=>
        (mid&&x.gmailMsgId&&String(x.gmailMsgId)===mid)||
        (Math.abs(Number(x.amount)-Number(item.amount))<0.01&&txnKind(x)===k&&Math.abs((x.at||0)-(item.at||0))<15*60*1000)
      );
      const draftDup=drafts.some(x=>
        (mid&&x.gmailMsgId&&String(x.gmailMsgId)===mid)||
        (Math.abs(Number(x.amount)-Number(item.amount))<0.01&&txnKind(x)===k&&Math.abs((x.at||0)-(item.at||0))<15*60*1000)
      );
      if(expDup){
        if(mid&&!seenIds.has(mid)){seenIds.add(mid);seenChanged=true;}
        dups++;
        continue;
      }
      if(draftDup){
        dups++;
        continue;
      }
      drafts.unshift(item);
      added++;
    }
    if(added>0||updated>0||removedInvalid>0){
      drafts.sort((a,b)=>(b.at||0)-(a.at||0));
      store.set("drafts",drafts);
    }
    if(seenChanged&&seenIds.size){
      pushPrefs={...(pushPrefs&&typeof pushPrefs==="object"?pushPrefs:{}),gmailSeenIds:Array.from(seenIds).slice(-140)};
      store.set("pushPrefs",pushPrefs);
    }
    const notes=[];
    if(added>0)notes.push(`新增 ${added} 筆付款草稿`);
    if(updated>0)notes.push(`更新 ${updated} 筆草稿付款詳情`);
    if(removedInvalid>0)notes.push(`自動清除 ${removedInvalid} 筆非交易推廣誤判`);
    if(!added&&!updated&&!removedInvalid)notes.push("未發現未記嘅新付款");
    if(data.skippedTopups>0)notes.push(`已自動略過 ${data.skippedTopups} 筆錢包增值`);
    if((data.skippedKnown||0)+dups>0)notes.push(`略過 ${(data.skippedKnown||0)+dups} 筆已記過項目`);
    gmailSyncNote=`掃描完成（檢查 ${data.scanned||0} 封付款電郵）：${notes.join("，")}。`;
    renderAll();
  }catch(e){
    gmailSyncNote=`掃描 Gmail 時發生錯誤：${e?.message||"連線逾時，請稍後再試"}`;
  }finally{
    gmailSyncBusy=false;
    if(typeof opts.onDone==="function")opts.onDone();
  }
}
function bindMoney(refresh){
  if(window.OneCorpFeatures?.bindPullPendingButton)window.OneCorpFeatures.bindPullPendingButton("pullPendingBtn");
  if(!window.__onecorpGmailConnected?.()&&window.__onecorpPrepareGmailOauth){
    window.__onecorpPrepareGmailOauth().catch(()=>{});
  }
  const gcBtn=$("#gmailConnectBtn");
  if(gcBtn)gcBtn.onclick=async()=>{
    if(!window.__onecorpConnectGmail){gmailSyncNote="認證模組尚未就緒，請稍後再試。";refresh();return}
    // Call synchronously inside click handler before DOM replacement so iOS Safari allows opening the auth tab
    const connectPromise=window.__onecorpConnectGmail();
    gmailSyncBusy=true;gmailSyncNote="已開啟 Google 帳號選擇頁，請揀你想連記帳嘅 Gmail 並允許唯讀，完成後返嚟呢頁會自動接通…";refresh();
    try{
      await connectPromise;
      gmailSyncBusy=false;
      await syncGmailPayments({days:14,onDone:refresh});
    }catch(e){
      gmailSyncBusy=false;
      gmailSyncNote=e?.message||"無法連接 Gmail，請再試一次。";
      refresh();
    }
  };
  const gsBtn=$("#gmailSyncNowBtn");
  if(gsBtn)gsBtn.onclick=()=>syncGmailPayments({days:14,onDone:refresh});
  const gdBtn=$("#gmailDisconnectBtn");
  if(gdBtn)gdBtn.onclick=()=>{
    window.__onecorpDisconnectGmail?.();
    gmailSyncNote="已中斷 Gmail 連線並清除記憶體中的臨時憑證。";
    refresh();
  };
  const mkE=$("#mkExpBtn"),mkI=$("#mkIncBtn");
  if(mkE)mkE.onclick=()=>{manualTxnKind="expense";refresh()};
  if(mkI)mkI.onclick=()=>{manualTxnKind="income";refresh()};
  const md=$("#manualDate");
  if(md)md.onchange=()=>{manualTxnDate=md.value||""};
  $$("[data-mdate]").forEach(b=>b.onclick=()=>{manualTxnDate=b.dataset.mdate;refresh()});
  const ma=$("#manualAddBtn");
  if(ma)ma.onclick=()=>{
    const amt=Number(String($("#manualAmt")?.value||"").replace(/[^\d.]/g,""));
    const merch=String($("#manualMerch")?.value||"").trim()||(manualTxnKind==="income"?"手動收入／回水":"手動開支");
    const note=String($("#manualNote")?.value||"").trim().slice(0,120);
    const chosenDate=$("#manualDate")?.value||todayKey();
    if(!Number.isFinite(amt)||amt<=0)return;
    const ts=chosenDate===todayKey()?Date.now():hkDateToTs(chosenDate,Date.now());
    expenses.unshift({id:Date.now(),amount:Math.round(amt*100)/100,merchant:merch.slice(0,60),...(note?{note}:{}),source:manualTxnKind==="income"?"手動收入":"手動開支",kind:manualTxnKind,at:ts,status:"已入帳"});
    expenses.sort((a,b)=>(b.at||0)-(a.at||0));
    manualTxnDate="";
    if($("#manualNote"))$("#manualNote").value="";
    store.set("expenses",expenses);renderAll();refresh();
  };
  const svSal=$("#saveSalBtn");
  if(svSal)svSal.onclick=()=>{
    const amt=Number(String($("#salAmt")?.value||"").replace(/[^\d.]/g,""));
    const day=Math.min(31,Math.max(1,Math.round(Number($("#salDay")?.value)||1)));
    if(!Number.isFinite(amt)||amt<=0){const sm=$("#salMsg");if(sm)sm.textContent="請輸入有效月薪金額。";return}
    const prev=(pushPrefs&&pushPrefs.salary)||{};
    pushPrefs={...(pushPrefs||{}),salary:{amount:Math.round(amt*100)/100,day,lastPromptMonth:prev.lastPromptMonth||""}};
    store.set("pushPrefs",pushPrefs);
    if(typeof window.__onecorpRememberFact==="function"){
      window.__onecorpRememberFact("財務",`每月 ${day} 號出糧，固定月薪 HK$${Math.round(amt)}`,"Marcus");
    }
    maybeQueueMonthlySalaryDraft();
    renderAll();refresh();
  };
  const nwSal=$("#nowSalBtn");
  if(nwSal)nwSal.onclick=()=>{
    const amt=Number(String($("#salAmt")?.value||"").replace(/[^\d.]/g,""))||Number(pushPrefs?.salary?.amount||0);
    if(!Number.isFinite(amt)||amt<=0){const sm=$("#salMsg");if(sm)sm.textContent="請先輸入月薪金額。";return}
    const curMonth=hkMonthKey(Date.now());
    drafts.unshift({id:Date.now(),amount:Math.round(amt*100)/100,merchant:`出糧／薪金（${curMonth}）`,source:"每月固定出糧",kind:"income",salaryMonth:curMonth,at:Date.now(),status:"收入待確認"});
    store.set("drafts",drafts);
    if(pushPrefs?.salary){pushPrefs={...pushPrefs,salary:{...pushPrefs.salary,lastPromptMonth:curMonth}};store.set("pushPrefs",pushPrefs)}
    renderAll();refresh();
  };
  const ib=$("#importBtn");
  if(ib)ib.onclick=()=>{if(addDraft($("#importText").value))refresh()};
  $$(".amt-chip").forEach(b=>b.onclick=()=>{addDraft("HK$"+b.dataset.amt+" 手動記帳");refresh()});
  const f=$("#shotFile");if(f)f.onchange=()=>{const file=f.files[0];if(!file)return;
    $("#shotPreview").innerHTML=`<img src="${URL.createObjectURL(file)}" style="width:100%;border-radius:14px;margin-top:6px" alt="付款截圖">
    <button type="button" class="primary" id="ocrShotBtn" style="width:100%;margin-top:8px">AI 識別截圖金額（出草稿）</button>
    <p class="hint" id="ocrShotStatus">只會產生 Marcus 草稿，等你確認先入帳。</p>`;
    const ob=$("#ocrShotBtn");
    if(ob&&window.OneCorpFeatures){
      ob.onclick=async()=>{
        ob.disabled=true;ob.textContent="識別緊截圖…";
        try{
          await window.OneCorpFeatures.ocrReceiptFile(file);
          refresh();
        }catch(err){
          const st=$("#ocrShotStatus");if(st)st.textContent="識別失敗："+err.message;
          ob.disabled=false;ob.textContent="重試 AI 識別";
        }
      };
    }};
  $$("[data-flip-kind]").forEach(b=>b.onclick=()=>{
    const d=drafts.find(x=>x.id==b.dataset.flipKind);if(!d)return;
    const next=txnKind(d)==="income"?"expense":"income";
    d.kind=next;d.status=next==="income"?"收入待確認":"待確認";
    store.set("drafts",drafts);renderAll();refresh();
  });
  $$("[data-edit-draft]").forEach(b=>b.onclick=()=>{
    const d=drafts.find(x=>String(x.id)===String(b.dataset.editDraft));if(!d)return;
    editingDraftId=d.id;editingExpId=null;
    editKindBuf=txnKind(d)==="income"?"income":"expense";
    refresh();
  });
  $$("[data-dr-kind]").forEach(b=>b.onclick=()=>{editKindBuf=b.dataset.drKind;refresh()});
  $$("[data-dr-cancel]").forEach(b=>b.onclick=()=>{editingDraftId=null;refresh()});
  $$("[data-dr-save]").forEach(b=>b.onclick=()=>{
    const d=drafts.find(x=>String(x.id)===String(b.dataset.drSave));if(!d)return;
    const amt=Number(String($("#drEditAmt")?.value||"").replace(/[^\d.]/g,""));
    const merch=String($("#drEditMerch")?.value||"").trim();
    const noteEl=$("#drEditNote");
    const dt=$("#drEditDate")?.value||"";
    if(!Number.isFinite(amt)||amt<=0)return;
    d.amount=Math.round(amt*100)/100;
    if(merch){
      const cleanMerch=merch.slice(0,60);
      if(cleanMerch!==d.merchant)d.merchantEdited=true;
      d.merchant=cleanMerch;
    }
    if(noteEl){
      d.note=String(noteEl.value||"").trim().slice(0,120);
      d.noteEdited=Boolean(d.note);
    }
    d.kind=editKindBuf==="income"?"income":"expense";
    d.status=d.kind==="income"?"收入待確認":"待確認";
    if(dt)d.at=hkDateToTs(dt,d.at);
    editingDraftId=null;
    store.set("drafts",drafts);renderAll();refresh();
  });
  const caBtn=$("#confirmAllDraftsBtn");
  if(caBtn)caBtn.onclick=()=>{
    const ok=[],keep=[];
    for(const d of drafts){
      if(d.status==="疑似重複")keep.push(d);
      else{d.kind=txnKind(d);d.status="已入帳";ok.push(d)}
    }
    if(!ok.length)return;
    drafts=keep;
    expenses=[...ok,...expenses].sort((a,b)=>(b.at||0)-(a.at||0));
    editingDraftId=null;
    store.set("drafts",drafts);store.set("expenses",expenses);
    window.OneCorpFeatures?.syncRemindersToServer?.().catch(()=>{});
    renderAll();refresh();
  };
  $$("[data-confirm]").forEach(b=>b.onclick=()=>{const i=drafts.findIndex(d=>d.id==b.dataset.confirm);
    if(i<0)return;
    const item=drafts.splice(i,1)[0];item.kind=txnKind(item);item.status="已入帳";
    if(String(editingDraftId)===String(item.id))editingDraftId=null;
    expenses.unshift(item);expenses.sort((a,b)=>(b.at||0)-(a.at||0));
    store.set("drafts",drafts);store.set("expenses",expenses);window.OneCorpFeatures?.syncRemindersToServer?.().catch(()=>{});renderAll();refresh()});
  $$("[data-drop]").forEach(b=>b.onclick=()=>{
    if(String(editingDraftId)===String(b.dataset.drop))editingDraftId=null;
    const dropped=drafts.find(d=>d.id==b.dataset.drop);
    if(dropped?.gmailMsgId)rememberGmailSeenId(dropped.gmailMsgId);
    drafts=drafts.filter(d=>d.id!=b.dataset.drop);store.set("drafts",drafts);renderAll();refresh()});
  $$("[data-mfilter]").forEach(b=>b.onclick=()=>{moneyFilter=b.dataset.mfilter;editingExpId=null;refresh()});
  $$("[data-edit-exp]").forEach(b=>b.onclick=()=>{
    const e=expenses.find(x=>String(x.id)===String(b.dataset.editExp));if(!e)return;
    editingExpId=e.id;editingDraftId=null;
    editKindBuf=txnKind(e)==="income"?"income":"expense";
    refresh();
  });
  $$("[data-ex-kind]").forEach(b=>b.onclick=()=>{editKindBuf=b.dataset.exKind;refresh()});
  $$("[data-ex-cancel]").forEach(b=>b.onclick=()=>{editingExpId=null;refresh()});
  $$("[data-ex-save]").forEach(b=>b.onclick=()=>{
    const e=expenses.find(x=>String(x.id)===String(b.dataset.exSave));if(!e)return;
    const amt=Number(String($("#exEditAmt")?.value||"").replace(/[^\d.]/g,""));
    const merch=String($("#exEditMerch")?.value||"").trim();
    const noteEl=$("#exEditNote");
    const dt=$("#exEditDate")?.value||"";
    if(!Number.isFinite(amt)||amt<=0)return;
    e.amount=Math.round(amt*100)/100;
    if(merch)e.merchant=merch.slice(0,60);
    if(noteEl)e.note=String(noteEl.value||"").trim().slice(0,120);
    e.kind=editKindBuf==="income"?"income":"expense";
    if(dt)e.at=hkDateToTs(dt,e.at);
    expenses.sort((a,b)=>(b.at||0)-(a.at||0));
    editingExpId=null;
    store.set("expenses",expenses);window.OneCorpFeatures?.syncRemindersToServer?.().catch(()=>{});renderAll();refresh();
  });
  $$("[data-del-exp]").forEach(b=>b.onclick=()=>{
    if(String(editingExpId)===String(b.dataset.delExp))editingExpId=null;
    expenses=expenses.filter(e=>e.id!=b.dataset.delExp);store.set("expenses",expenses);window.OneCorpFeatures?.syncRemindersToServer?.().catch(()=>{});renderAll();refresh()});
  const ms=$("#moneyShowAllBtn");if(ms)ms.onclick=()=>{moneyShowAll=!moneyShowAll;refresh()};
  if(window.OneCorpFeatures?.bindMarcusShortcuts)window.OneCorpFeatures.bindMarcusShortcuts(refresh);
  const svRa=$("#saveRealAssetsBtn");
  if(svRa)svRa.onclick=()=>{
    const msg=$("#raMsg");
    const rawB=String($("#raBankInput")?.value??"").trim();
    const rawW=String($("#raWalletInput")?.value??"").trim();
    const rawO=String($("#raOtherInput")?.value??"").trim();
    if(!rawB&&!rawW&&!rawO){if(msg)msg.textContent="請至少輸入一項真實資產金額（可填 0）。";return}
    const pNum=v=>{if(!v)return 0;const n=Number(v.replace(/[^\d.]/g,""));return Number.isFinite(n)&&n>=0?Math.round(n*100)/100:NaN};
    const bankCash=pNum(rawB),eWallet=pNum(rawW),savingsOther=pNum(rawO);
    if(!Number.isFinite(bankCash)||!Number.isFinite(eWallet)||!Number.isFinite(savingsOther)){
      if(msg)msg.textContent="金額必須為 0 或以上嘅有效數字。";return;
    }
    const baseTotal=Math.round((bankCash+eWallet+savingsOther)*100)/100;
    const now=Date.now();
    const updatedAt=new Date(now).toLocaleString("zh-HK",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit",hour12:false});
    pushPrefs={...(pushPrefs&&typeof pushPrefs==="object"?pushPrefs:{}),realAssets:{bankCash,eWallet,savingsOther,baseTotal,asOfTs:now,updatedAt}};
    store.set("pushPrefs",pushPrefs);
    renderAll();refresh();
  };
  const clRa=$("#clearRealAssetsBtn");
  if(clRa)clRa.onclick=()=>{
    if(clRa.dataset.armed!=="1"){clRa.dataset.armed="1";clRa.textContent="再撳確認清空";return}
    const next={...(pushPrefs&&typeof pushPrefs==="object"?pushPrefs:{})};
    delete next.realAssets;
    pushPrefs=next;
    store.set("pushPrefs",pushPrefs);
    renderAll();refresh();
  };
  const zRa=$("#raUseZeroBtn");
  if(zRa)zRa.onclick=()=>{
    ["#raBankInput","#raWalletInput","#raOtherInput"].forEach(sel=>{const el=$(sel);if(el)el.value=""});
  };
}
function updatePaperLiveDom(){
  const wrap=document.getElementById("evPaperLiveWrap");
  if(!wrap)return;
  wrap.innerHTML=paperLiveStatsHtml(paperPortfolio||defaultPaperPortfolio(),getClientUsSession());
  bindPaperLiveInnerButtons();
}
function bindPaperLiveInnerButtons(){
  const doRefresh=()=>{if(evWatchRefreshFn)evWatchRefreshFn();else updatePaperLiveDom()};
  const syncServer=o=>window.OneCorpFeatures?.syncRemindersToServer?.(o).catch(()=>{});
  $$("[data-evpanel]").forEach(b=>b.onclick=()=>{evPanelSub=b.dataset.evpanel;updatePaperLiveDom()});
  const refBtn=$("#evLiveRefreshBtn");
  if(refBtn)refBtn.onclick=()=>syncEvelynLive({autoTradeIfDue:true,silent:false});
  const scanBtn=$("#evShortScanBtn");
  if(scanBtn)scanBtn.onclick=async()=>{
    const st=$("#evScanStatus");
    scanBtn.disabled=true;
    scanBtn.textContent="掃描全美股中…";
    showSentToast("✓ Evelyn 正在掃描全美股 5m K 線技術指標…");
    if(st)st.textContent="正執行全美股初篩並計 VWAP / EMA / RSI / MACD / 量比…";
    try{
      const data=await authedPostJson("/api/evelyn/short-term-scan",{
        portfolio:paperPortfolio,
        symbols:getAllTrackedSymbols(),
      },35000);
      if(data.diagnostics)evDiagnostics=data.diagnostics;
      evShortTermScan={
        scannedAt:data.scannedAt||new Date().toLocaleTimeString("zh-HK",{hour12:false}),
        signals:Array.isArray(data.signals)?data.signals:[],
        indicators:data.indicators||{},
        stats:data.stats||null,
      };
      if(data.scanReport||evShortTermScan.signals.length){
        paperPortfolio={
          ...paperPortfolio,
          ...(data.scanReport?{lastScanReport:data.scanReport}:{}),
          ...(evShortTermScan.signals.length?{lastSignals:evShortTermScan.signals}:{}),
        };
        store.set("paperPortfolio",paperPortfolio);
      }
      updatePaperLiveDom();
      const st2=$("#evScanStatus");
      if(st2)st2.textContent=`已完成全美股初篩 ${data.scanReport?.universeCount||0} 隻／入圍 ${data.scanReport?.scannedCount||Object.keys(evShortTermScan.indicators).length} 隻（${evShortTermScan.scannedAt}）${data.scanReport?.noTradeReason?`｜${data.scanReport.noTradeReason}`:""}`;
    }catch(e){
      if(st)st.textContent="掃描失敗："+(e?.message||"請確認已登入雲端帳號後再試。");
    }finally{
      if(scanBtn.isConnected){scanBtn.disabled=false;scanBtn.innerHTML=`${uiIcon("search","ui-ic-inline")}即掃全美股`}
    }
  };
  const paperRun=$("#evPaperRunBtn");
  if(paperRun)paperRun.onclick=async()=>{
    const st=$("#evPaperStatus");
    paperRun.disabled=true;
    paperRun.textContent="✓ Evelyn 評估交易中…";
    showSentToast("✓ 已發出給 Evelyn 立即評估買賣");
    if(st)st.textContent="✓ 已發出請求！正讀取實時報價、K 線技術指標同新聞，由規則引擎評估落單…";
    try{
      const headers={"Content-Type":"application/json"};
      if(window.__onecorpIdToken){const tok=await window.__onecorpIdToken(false);if(tok)headers.Authorization="Bearer "+tok}
      const r=await fetchWithTimeout("/api/evelyn/paper-trade",{method:"POST",headers,body:JSON.stringify({portfolio:paperPortfolio,watchSymbols:getAllTrackedSymbols(),pushNotify:true})},50000);
      const data=await r.json().catch(()=>({}));
      if(!r.ok||!data.ok)throw new Error(data.error||("HTTP "+r.status));
      if(data.diagnostics)evDiagnostics=data.diagnostics;
      paperPortfolio=Object.assign(defaultPaperPortfolio(),data.portfolio||{});
      if(Array.isArray(data.signals)&&data.signals.length){
        evShortTermScan.signals=data.signals;
        evShortTermScan.scannedAt=new Date().toLocaleTimeString("zh-HK",{hour12:false});
      }
      evAutoTradeBanner="";
      store.set("paperPortfolio",paperPortfolio);
      syncServer();
      renderAll();
      updatePaperLiveDom();
      const st2=$("#evPaperStatus");
      if(st2)st2.textContent=data.executedTrades?.length?`Evelyn 已執行 ${data.executedTrades.length} 筆模擬買賣（淨值 US$${fmtNum(data.totalEquity,2)}）！`:"Evelyn 今次決定按兵不動，繼續自動監察市況。";
    }catch(e){
      if(st)st.textContent="執行失敗："+(e?.message||"請確認已登入雲端帳號後再試。");
    }finally{
      if(paperRun.isConnected){paperRun.disabled=false;paperRun.innerHTML=`${uiIcon("zap","ui-ic-inline")}即跑評估`}
    }
  };
  // Watch & news controls live inside paperWatchTabHtml() when evPanelSub === "watch"
  const fb=$("#finnhubBtn");if(fb)fb.onclick=refreshFinnhub;
  const newsToggle=$("#evNewsPushToggle");
  if(newsToggle)newsToggle.onclick=()=>{
    paperPortfolio={...paperPortfolio,newsPush:!(paperPortfolio.newsPush!==false)};
    store.set("paperPortfolio",paperPortfolio);
    syncServer();
    updatePaperLiveDom();
  };
  const runNewsCheck=async(pushNew)=>{
    const syms=getAllTrackedSymbols();
    const st=$("#evNewsStatus");
    if(!syms.length){if(st)st.textContent="請先喺下面加入至少一隻關注股票代號（例：NVDA、AAPL）。";return}
    const b1=$("#evNewsCheckBtn"),b2=$("#evNewsPushBtn");
    if(b1)b1.disabled=true;if(b2)b2.disabled=true;
    showSentToast("✓ 已發出給 Evelyn 查股票新聞");
    if(st)st.textContent=`✓ 已發出請求！Evelyn 查緊 ${syms.slice(0,6).join("、")} 最新公司新聞…`;
    try{
      const headers={"Content-Type":"application/json"};
      if(window.__onecorpIdToken){const tok=await window.__onecorpIdToken(false);if(tok)headers.Authorization="Bearer "+tok}
      const r=await fetchWithTimeout("/api/evelyn/news",{method:"POST",headers,body:JSON.stringify({symbols:syms,pushNew})},45000);
      const data=await r.json().catch(()=>({}));
      if(!r.ok||!data.ok)throw new Error(data.error||("HTTP "+r.status));
      evelynNewsCache={news:data.news||[],digest:data.digest||"",fetchedAt:data.fetchedAt||new Date().toLocaleString("zh-HK")};
      if(pushNew&&data.news?.length&&typeof Notification==="function"&&Notification.permission==="granted"&&!data.pushed){
        const top=data.news[0];
        try{new Notification(`Evelyn 關注股新聞：${top.symbol}`,{body:top.headline})}catch{}
      }
      updatePaperLiveDom();
      const st2=$("#evNewsStatus");
      if(st2)st2.textContent=`已更新 ${evelynNewsCache.news.length} 則新聞${pushNew?(data.pushed?`並已推播 ${data.pushed} 部裝置 ✓`:"（未訂閱手機 Web Push，可去設定開啟通知）"):""}｜${evelynNewsCache.fetchedAt}`;
    }catch(e){
      if(st)st.textContent="查新聞失敗："+(e?.message||"請確認已登入雲端帳號後再試。");
    }finally{
      if(b1&&b1.isConnected)b1.disabled=false;
      if(b2&&b2.isConnected)b2.disabled=false;
    }
  };
  const nc=$("#evNewsCheckBtn"),np=$("#evNewsPushBtn");
  if(nc)nc.onclick=()=>runNewsCheck(false);
  if(np)np.onclick=()=>runNewsCheck(true);
  const add=$("#addStock");if(add)add.onclick=()=>{const code=$("#stockCode").value.trim().toUpperCase();if(!code)return;
    if(!watch.some(x=>x.code===code))watch.unshift({code,price:"",rawPrice:null,changePct:null,prevClose:null,high:null,low:null,source:"",at:""});
    store.set("watch",watch);syncServer();renderAll();doRefresh()};
  $$("[data-watch-addhold]").forEach(b=>b.onclick=()=>{
    const code=String(b.dataset.watchAddhold||"").toUpperCase();
    openHoldingForm({id:null,code,name:"",currency:"USD",shares:"",avgCost:"",buyFee:0,dividends:0});
  });
  $$("[data-delstock]").forEach(b=>b.onclick=()=>{watch.splice(+b.dataset.delstock,1);store.set("watch",watch);syncServer();doRefresh()});
}
async function syncEvelynLive(opts={}){
  if(evLiveBusy&&!opts.forceResetPaper)return;
  if(!paperPortfolio||!(Number(paperPortfolio.initialCash)>0))return;
  if(typeof window.__onecorpIsVerifiedOwner==="function"&&!window.__onecorpIsVerifiedOwner())return;
  evLiveBusy=true;
  const reqEpoch=evResetEpoch;
  const refBtn=$("#evLiveRefreshBtn");
  if(refBtn)refBtn.disabled=true;
  try{
    const headers={"Content-Type":"application/json"};
    if(window.__onecorpIdToken){const tok=await window.__onecorpIdToken(false);if(tok)headers.Authorization="Bearer "+tok}
    const prevRunMs=Number(paperPortfolio.lastRunMs||0);
    const prevTradesLen=(paperPortfolio.trades||[]).length;
    const r=await fetchWithTimeout("/api/evelyn/paper-live",{
      method:"POST",
      headers,
      body:JSON.stringify({
        portfolio:paperPortfolio,
        watchSymbols:getAllTrackedSymbols(),
        autoTradeIfDue:opts.autoTradeIfDue!==false,
        forceRunNow:Boolean(opts.forceRunNow),
        forceResetPaper:Boolean(opts.forceResetPaper),
      }),
    },20000);
    const data=await r.json().catch(()=>({}));
    if(!r.ok||!data.ok)return;
    if(reqEpoch!==evResetEpoch&&!opts.forceResetPaper)return;
    if(data.diagnostics)evDiagnostics=data.diagnostics;
    if(data.portfolio&&typeof data.portfolio==="object"){
      const nextP=Object.assign(defaultPaperPortfolio(),data.portfolio);
      const tradesChanged=Number(nextP.lastRunMs||0)>prevRunMs||(nextP.trades||[]).length!==prevTradesLen||Boolean(data.serverNewer);
      paperPortfolio=nextP;
      if(tradesChanged){
        store.set("paperPortfolio",paperPortfolio);
        if(!opts.silent&&(nextP.trades||[]).length>prevTradesLen){
          const newest=nextP.trades[0];
          if(newest)showSentToast(`Evelyn 自動${newest.side==="BUY"?"買入":"賣出"} ${newest.symbol} @ $${fmtNum(newest.price,2)}`);
        }
      }else{
        try{localStorage.setItem("onecorp:paperPortfolio",JSON.stringify(paperPortfolio))}catch{}
      }
    }
    if(data.quotes&&typeof data.quotes==="object"&&watch.length){
      let watchChanged=false;
      for(const w of watch){
        const q=data.quotes[String(w.code||"").trim().toUpperCase()];
        if(q&&q.price>0){
          w.rawPrice=q.price;
          w.price=`US$${fmtNum(q.price,2)} (${q.changePct>=0?"+":""}${Number(q.changePct||0).toFixed(2)}%)`;
          w.changePct=q.changePct;
          if(q.prevClose>0)w.prevClose=q.prevClose;
          w.source=q.source||w.source||"實時";
          w.at=data.metrics?.updatedAt||new Date().toLocaleTimeString("zh-HK",{hour12:false});
          watchChanged=true;
        }
      }
      if(watchChanged){try{localStorage.setItem("onecorp:watch",JSON.stringify(watch))}catch{}}
    }
    if(data.autoTradeStarted||data.autoTradeRunning){
      evAutoTradeBanner=data.autoTradeReason||evAutoTradeBanner||"自動分析落單中";
      if(evLiveFollowTimer)clearTimeout(evLiveFollowTimer);
      evLiveFollowTimer=setTimeout(()=>{
        syncEvelynLive({autoTradeIfDue:false,silent:false}).catch(()=>{});
      },8500);
    }else{
      evAutoTradeBanner="";
    }
    updatePaperLiveDom();
    if(typeof renderAll==="function"){
      const gEl=$("#todayGlanceBar");
      if(gEl&&paperPortfolio&&Number(paperPortfolio.initialCash)>0){
        const pm=calcPaperMetrics(paperPortfolio);
        const gv=gEl.querySelector("#glancePaperBtn .glance-v");
        const gs=gEl.querySelector("#glancePaperBtn .glance-sub");
        if(gv){gv.textContent=`${pm.retPct>=0?"+":""}${pm.retPct.toFixed(1)}%`;gv.className=`glance-v ${pm.retPct>=0?"pos":"neg"}`}
        if(gs)gs.textContent=`US$${pm.equity.toFixed(0)} · ${getClientUsSession().label} · ${(paperPortfolio.positions||[]).length}/3`;
      }
    }
    if(!opts.silent&&!data.autoTradeStarted)showSentToast("✓ 已更新實時報價與盈虧");
  }catch{
  }finally{
    evLiveBusy=false;
    const rb=$("#evLiveRefreshBtn");
    if(rb)rb.disabled=false;
  }
}
function startEvelynLivePolling(){
  if(evLiveTimer){clearInterval(evLiveTimer);evLiveTimer=null}
  if(evSkipNextPollSync){
    evSkipNextPollSync=false;
  }else if(paperPortfolio&&Number(paperPortfolio.initialCash)>0){
    syncEvelynLive({autoTradeIfDue:true,silent:true}).catch(()=>{});
  }
  evLiveTimer=setInterval(()=>{
    if(!document.getElementById("evPaperLiveWrap")){
      clearInterval(evLiveTimer);evLiveTimer=null;return;
    }
    if(document.visibilityState!=="visible")return;
    syncEvelynLive({autoTradeIfDue:true,silent:true}).catch(()=>{});
  },30000);
}
function bindWatch(refresh){
  evWatchRefreshFn=refresh;
  $$("[data-goto-be]").forEach(b=>b.onclick=openBreakevenTab);
  const syncServer=o=>window.OneCorpFeatures?.syncRemindersToServer?.(o).catch(()=>{});
  const resetBtn=$("#evPaperResetBtn");
  if(resetBtn)resetBtn.onclick=()=>{
    const amt=Number(String($("#evPaperInit")?.value||"").replace(/[^\d.]/g,""));
    const style=$("#evPaperStyle")?.value||"短線";
    const st=$("#evPaperStatus");
    if(!Number.isFinite(amt)||amt<100){if(st)st.textContent="請輸入最少 US$100 虛擬起動資金。";return}
    if(paperPortfolio.initialCash>0&&resetBtn.dataset.armed!=="1"){
      resetBtn.dataset.armed="1";
      resetBtn.textContent=`確認重設 US$${fmtNum(amt,0)}`;
      return;
    }
    const resetNow=Date.now();
    evResetEpoch++;
    evSkipNextPollSync=true;
    paperPortfolio={
      ...defaultPaperPortfolio(),
      enabled:true,
      newsPush:paperPortfolio.newsPush!==false,
      initialCash:Math.round(amt*100)/100,
      cash:Math.round(amt*100)/100,
      style,
      dailyHistory:[{date:todayKey(),equity:Math.round(amt*100)/100}],
      lastRunDate:todayKey(),
      lastRunAt:new Date(resetNow).toLocaleString("zh-HK"),
      lastRunMs:resetNow,
      lastSummary:`已重設虛擬本金 US$${fmtNum(amt,0)}（${style}），空倉待機。`,
    };
    store.set("paperPortfolio",paperPortfolio);
    renderAll();refresh();
    Promise.resolve(syncServer({forceResetPaper:true})).finally(()=>{
      syncEvelynLive({autoTradeIfDue:true,forceResetPaper:true,silent:false}).catch(()=>{});
    });
  };
  const styleBtn=$("#evPaperStyleBtn");
  if(styleBtn)styleBtn.onclick=()=>{
    paperPortfolio={...paperPortfolio,style:$("#evPaperStyle")?.value||"短線"};
    store.set("paperPortfolio",paperPortfolio);
    syncServer();
    const st=$("#evPaperStatus");if(st)st.textContent=`已切換 Evelyn 風格為「${paperPortfolio.style}」。`;
  };
  const paperToggle=$("#evPaperToggle");
  if(paperToggle)paperToggle.onclick=()=>{
    const next=!paperPortfolio.enabled;
    if(next&&!(Number(paperPortfolio.initialCash)>0)){
      const st=$("#evPaperStatus");if(st)st.textContent="請先設定虛擬本金（例：US$10,000）先開自動交易。";
      return;
    }
    paperPortfolio={...paperPortfolio,enabled:next};
    store.set("paperPortfolio",paperPortfolio);
    syncServer();
    showSentToast(next?"✓ 已開啟 Evelyn 全自動交易（無需手動撳）":"已暫停 Evelyn 自動交易");
    refresh();
    if(next)syncEvelynLive({autoTradeIfDue:true,silent:true}).catch(()=>{});
  };
  const paperExtToggle=$("#evPaperExtToggle");
  if(paperExtToggle)paperExtToggle.onclick=()=>{
    const next=!(paperPortfolio.extendedHours!==false);
    paperPortfolio={...paperPortfolio,extendedHours:next};
    store.set("paperPortfolio",paperPortfolio);
    syncServer();
    showSentToast(next?"✓ 已開啟盤前・盤中・盤後・夜盤 24/5 自動交易":"已切換為只限美股正盤自動交易");
    refresh();
    if(paperPortfolio.enabled)syncEvelynLive({autoTradeIfDue:true,silent:true}).catch(()=>{});
  };
  bindPaperLiveInnerButtons();
  startEvelynLivePolling();
}
let _armedDelId=null,_armedDelTimer=null;
function bindDeleteTaskBtn(btn,taskId,onDeleted){
  if(!btn)return;
  const tid=String(taskId);
  if(_armedDelId===tid){btn.classList.add("armed");btn.textContent="再撳確認刪除";}
  btn.onclick=()=>{
    if(_armedDelId!==tid){
      if(_armedDelTimer)clearTimeout(_armedDelTimer);
      document.querySelectorAll(".armed[data-pend-del],.armed[data-task-del],#delTask.armed,#rpDelBtn.armed").forEach(el=>{
        el.classList.remove("armed");
        el.textContent=el.dataset.origLabel||"刪除";
      });
      _armedDelId=tid;
      btn.dataset.origLabel=btn.dataset.origLabel||btn.textContent;
      btn.classList.add("armed");
      btn.textContent="再撳確認刪除";
      _armedDelTimer=setTimeout(()=>{
        _armedDelId=null;
        if(btn.isConnected){btn.classList.remove("armed");btn.textContent=btn.dataset.origLabel||"刪除";}
      },3500);
      return;
    }
    if(_armedDelTimer)clearTimeout(_armedDelTimer);
    _armedDelId=null;
    tasks=tasks.filter(t=>String(t.id)!==tid);
    store.set("tasks",tasks);
    if(onDeleted)onDeleted();
    renderAll();
  };
}

/* Chat scroll preservation: new reply only auto-scrolls if boss already near bottom */
function chatNearBottom(el,threshold=120){if(!el)return true;return el.scrollHeight-el.scrollTop-el.clientHeight<=threshold}
function chatRestoreScroll(el,prev){if(!el||!prev)return;if(prev.nearBottom){el.scrollTop=el.scrollHeight}else{el.scrollTop=prev.top}}
let __chatScrollPrev=null;
document.addEventListener("gesturestart",e=>e.preventDefault(),{passive:false});
function openReport(task,tab){
  if(!task)return;
  if(tab)reportTab=tab;
  const c=byId(task.colleague)||COLLEAGUES[0];
  const slides=buildVisualDeck(c,task);
  const tblRows=extractTableItems(c,task);
  const msgCount=(task.feedback?.length||0)+1;
  const firstLine=String(task.report||"").split("\n")[0].replace(/^結論先行[：:\s]*/,"").trim();
  const isWait=task.status==="等你批准";
  const tabs=`<div class="person-tabs task-tabs">${[
    ["簡報","簡報"],
    ["表格",`表格 (${tblRows.length})`],
    ["對話",`對話 (${msgCount})`],
    ["更多","更多"]
  ].map(([k,lbl])=>`<button type="button" data-rtab="${k}" class="${reportTab===k?"on":""}">${lbl}</button>`).join("")}</div>`;

  let body="";
  if(reportTab==="簡報"){
    const curIdx=Math.max(0,Math.min(slides.length-1,reportPage));
    const curSlide=slides[curIdx];
    const hLog=Array.isArray(task.handoffLog)&&task.handoffLog.length?task.handoffLog:[];
    const hBox=hLog.length?`<div class="handoff-box">
      <div style="font-size:12.5px;font-weight:800;color:#5eead4;margin-bottom:4px">${uiIcon("users","ui-ic-inline")}${task.triggerKind==="boardroom"?"高管會議各部門實錄":"跨部門真接力紀錄"}（${hLog.length} 位同事參與）</div>
      ${hLog.map(h=>`<div class="handoff-step"><b>${esc(h.name)}（${esc(h.role||"")}）</b>${h.hkTime?` <small style="color:#94a3b8">${esc(h.hkTime)}</small>`:""}<br>${esc(h.contribution)}</div>`).join("")}
    </div>`:"";
    const recBox=!hBox&&Array.isArray(task.receipts)&&task.receipts.length?renderReceiptListHtml(task.receipts):"";
    const diagBox=renderDiagramListHtml(task.diagrams);
    body=`<div class="rf-scroll-cue">掃落去睇結論同下面內容 ↓</div>
      <div class="present-wrap"><div class="present-stage" id="sheetPresentStage"></div>
        <div class="present-name">${esc(c.name)}<span>${esc(c.role)}</span></div></div>
      <div class="speech-box" id="reportSpeech">${esc(curSlide.speech||firstLine)}</div>
      ${renderDeckCardHtml(c,slides,curIdx,curIdx===0)}
      ${diagBox}${hBox}${recBox}`;
  }else if(reportTab==="表格"){
    const cards=tblRows.length?tblRows.map(r=>`<div class="tbl-card">
      <div class="tbl-badge">${r.badgeIcon?uiIcon(r.badgeIcon):esc(r.badge||"•")}</div>
      <div class="tbl-card-main">
        <b class="tbl-card-title">${esc(r.title)}</b>
        ${r.metric?`<div class="tbl-card-metric">${esc(r.metric)}</div>`:""}
        <p class="tbl-card-desc">${esc(r.desc)}</p>
        ${r.link?`<a class="tbl-link-btn" href="${esc(r.link)}" target="_blank" rel="noopener">${esc(r.linkLabel||"查看來源")} →</a>`:""}
      </div>
    </div>`).join("")
    :`<div class="card"><p class="hint" style="margin:0">呢份報告暫未有獨立表格項目，可去「簡報」逐頁瀏覽。</p></div>`;
    const extraTool=(c.id==="evelyn"||c.id==="vance"||c.id==="claire"||c.id==="nathan"||c.id==="lucas")
      ?`<details class="conv" style="margin-top:12px"><summary>打開 ${esc(c.name)} 互動工作表</summary><div id="sheetTable" style="margin-top:8px">${tableHtml(c)}</div></details>`:"";
    body=`<div class="rf-scroll-cue">掃落去睇表格附件內容 ↓</div>
      <div class="tbl-att-head">
        <div class="tbl-att-info">
          <b>表格附件 · ${esc(task.text)}</b>
          <small>共 ${tblRows.length} 行 · 撳「下載表格」即時匯出 CSV</small>
        </div>
        <div class="tbl-att-btns">
          <button type="button" id="tblDlCsv" class="btn-ic-row">${uiIcon("file","ui-ic-inline")}<span>下載表格</span></button>
          <button type="button" class="primary btn-ic-row" id="tblShareBtn">${uiIcon("link","ui-ic-inline")}<span>分享</span></button>
        </div>
      </div>
      ${cards}
      ${extraTool}`;
  }else if(reportTab==="對話"){
    recoverStuckTasks();
    const turns=((Array.isArray(task.chatLog)&&task.chatLog.length)
      ? task.chatLog
      : [
          ...(firstLine||task.report?[{role:"agent",text:firstLine||task.report}]:[]),
          ...(task.feedback||[]).map(f=>({role:"boss",text:f})),
          ...((task.feedback||[]).length>0&&task.report?[{role:"agent",text:String(task.report||""),revised:true}]:[])
        ]).filter(turn=>turn&&(String(turn.text||"").trim()||turn.imgPreview));
    const chatBubbles=turns.map((turn,idx)=>{
      if(turn.role==="boss"){
        const imgTag=turn.imgPreview?`<img class="chat-img-thumb" src="${esc(turn.imgPreview)}" alt="附上相片">`:"";
        return`<div class="chat-msg boss"><div class="chat-sender">Alex（老闆）<span class="chat-sent-tag">已發出 ✓</span></div>${imgTag}<div class="chat-text">${fmtRichText(turn.text)}</div></div>`;
      }
      const pushBtn=turn.pushSetup
        ? `<div style="margin-top:10px"><button type="button" class="primary chat-push-enable-btn" data-push-turn="${idx}" style="width:100%;min-height:42px;font-size:14px">${uiIcon("bell","ui-ic-inline")}開啟手機通知並即刻推送</button><div class="hint" data-push-turn-msg="${idx}" style="margin:6px 0 0"></div></div>`
        : "";
      const diagHtml=renderDiagramListHtml(turn.diagrams);
      const traceHtml=renderCollabTraceHtml(turn.collaborationTrace);
      const recHtml=renderReceiptListHtml(turn.receipts);
      const failTag=turn.taskState==="failed"||turn.isError?"（未完成）":(turn.taskState==="waiting_approval"?"（等你批准）":(turn.revised?"（已修訂 ✓）":""));
      return`<div class="chat-msg agent"><div class="chat-sender">${esc(c.name)}${failTag}</div><div class="chat-text">${fmtVisualBlocks(turn.text)}</div>${diagHtml}${traceHtml}${recHtml}${pushBtn}</div>`;
    });
    if(task.status==="進行中"){
      chatBubbles.push(`<div class="chat-msg agent thinking"><div class="chat-sender">${esc(c.name)}</div><div class="chat-thinking-row"><i class="sent-receipt-dot"></i><span>已收到你嘅訊息，${esc(c.name)} 處理緊…</span></div></div>`);
    }
    const turnCount=turns.length;
    body=`<div class="chat-workspace">
      <div class="chat-count-head">${uiIcon("chat","ui-ic-inline")}同 ${esc(c.name)} 對話（${turnCount} 句）</div>
      <div class="chat-thread">${chatBubbles.join("")}</div><button type="button" class="chat-scroll-bottom-btn" id="chatScrollBottomBtn" aria-label="碌到最新訊息" hidden>↓</button>
      <div class="chat-bottom-dock">
        <div class="chip-row chat-chips">${["幫我推送通知","5分鐘後提我","精簡啲重點","再搵多啲選擇","做得好，繼續"].map(x=>`<button type="button" class="chip fb-chip">${x}</button>`).join("")}</div>
        <div class="composer-voice-hint" id="fbVoiceHint"></div>
        <div class="composer-attach-preview" id="fbAttachPrev"></div>
        <input type="file" id="fbImgInput" accept="image/*" hidden>
        <div class="chat-composer">
          <div class="composer-tools">
            <button type="button" class="composer-icon-btn" id="fbMicBtn" aria-label="廣東話語音輸入" title="廣東話語音輸入">${uiIcon("mic")}</button>
            <button type="button" class="composer-icon-btn" id="fbImgBtn" aria-label="附上相片或截圖" title="附上相片或截圖">${uiIcon("camera")}</button>
          </div>
          <textarea id="fbText" rows="2" placeholder="畀意見／叫 ${esc(c.name)} 改…講廣東話或傳相都得"></textarea>
          <button type="button" class="chat-send-btn" id="fbBtn">➤ 叫佢改</button>
        </div>
      </div>
    </div>`;
  }else{
    body=`<div class="card"><h3>${uiIcon("list","ui-ic-inline")}工作資料</h3>
      <div class="kv"><span>${uiIcon("user")}同事</span><b>${esc(c.name)} · ${esc(c.role)}</b></div>
      <div class="kv"><span>${uiIcon("tag")}狀態</span><b>${esc(task.status)}</b></div>
      <div class="kv"><span>${uiIcon("clock")}時間</span><b>${new Date(task.at).toLocaleString("zh-HK")}</b></div>
      ${task.relay?.length?`<div class="kv"><span>${uiIcon("users")}協作</span><b>${task.relay.map(id=>byId(id)?.name||id).join(" → ")}</b></div>`:""}
      <h4>${uiIcon("share","ui-ic-inline")}匯出簡報與語音</h4>
      ${exportRowHtml()}
      <h4>${uiIcon("layers","ui-ic-inline")}完整重點卡片</h4>
      <div style="margin-top:6px">${fmtVisualBlocks(task.report)}</div>
      <button type="button" class="danger" id="delTask" style="width:100%;margin-top:12px">${uiIcon("trash","ui-ic-inline")}刪除呢件工作</button>
      <p class="hint">連撳兩次確認刪除，唔會誤刪。</p>
    </div>`;
  }

  const actionShortcut=task.actionType==="ledger"?"睇 Marcus 帳本":task.actionType==="calendar"?"睇行事曆":task.actionType==="fitness"?"睇 Ryan 健身":task.actionType==="bus"?"打開即時班次":"";
  const bottomRightBtn=isWait
    ?`<button type="button" class="primary rf-primary-btn" id="approveBtn">✓ 批准，叫佢繼續</button>`
    :(actionShortcut?`<button type="button" class="primary rf-primary-btn" id="goActionTool">${actionShortcut}</button>`
      :`<button type="button" class="rf-reopen-btn" id="reopenTaskBtn">重新開啟</button>`);

  const html=`<div class="rf-shell">
    <div class="rf-topbar">
      <button type="button" class="rf-back-btn" id="rfBackBtn">← 返回</button>
      <div class="rf-who"><b>${esc(c.name)}</b><span> · ${esc(c.role)}</span></div>
      <span class="wk-st ${isWait?"wait":"done"}">${esc(task.status||"完成")}</span>
    </div>
    <h2 class="rf-title">${esc(task.text)}</h2>
    <p class="rf-subtitle">${esc(firstLine)}</p>
    ${tabs}
    <div class="rf-content">${body}</div>
    <div id="rfCoopPicker" class="rf-coop-picker hidden">
      <div class="rf-coop-head"><span>揀一位同事接力協作：</span><button type="button" id="rfCoopClose" class="rf-coop-close">✕</button></div>
      <div class="rf-coop-grid">
        ${COLLEAGUES.filter(x=>x.id!==c.id).map(x=>`<button type="button" class="rf-coop-item" data-coop-to="${x.id}"><b>${esc(x.name)}</b><small>${esc(x.role)}</small></button>`).join("")}
      </div>
    </div>
    <div class="rf-bottom-bar">
      <button type="button" class="rf-coop-btn" id="rfCoopBtn">⇄ 合作</button>
      ${bottomRightBtn}
    </div>
  </div>`;

  {const __rc=$(".rf-content");__chatScrollPrev=(reportTab==="對話"&&__rc)?{top:__rc.scrollTop,nearBottom:chatNearBottom(__rc)}:null}
  openSheet(html,true);
  $("#rfBackBtn").onclick=closeSheetModal;
  $$("[data-rtab]").forEach(b=>b.onclick=()=>openReport(task,b.dataset.rtab));
  bindExport(c,reportPages(c,task),c.name+" 匯報");
  const ab=$("#approveBtn");if(ab)ab.onclick=()=>approveTaskAndContinue(task);
  const roBtn=$("#reopenTaskBtn");if(roBtn)roBtn.onclick=()=>{task.status="等你批准";store.set("tasks",tasks);renderAll();openReport(task)};
  const ga=$("#goActionTool");if(ga)ga.onclick=()=>{closeSheetModal();if(task.actionType==="bus"&&window.OneCorpFeatures?.openQuickBusLookup){window.OneCorpFeatures.openQuickBusLookup(task.busLookup?.route||"",task.busLookup?.stopKeyword||"");return}window.__onecorpOpenToolTab(task.actionType==="ledger"?"money":task.actionType==="calendar"?"calendar":task.actionType==="bus"?"trip":"fitness")};
  const coop=$("#rfCoopBtn"),coopBox=$("#rfCoopPicker"),coopClose=$("#rfCoopClose");
  if(coop&&coopBox)coop.onclick=()=>coopBox.classList.toggle("hidden");
  if(coopClose&&coopBox)coopClose.onclick=()=>coopBox.classList.add("hidden");
  $$("[data-coop-to]").forEach(btn=>btn.onclick=()=>{
    const nextCol=byId(btn.dataset.coopTo);
    if(!nextCol)return;
    if(coopBox)coopBox.classList.add("hidden");
    createTask(nextCol,`接力合作（來自 ${c.name}）：請基於「${task.text}」嘅結論「${firstLine.slice(0,110)}」，從你（${nextCol.role}）嘅專業角度補充分析同下一步建議。`);
  });
  if(reportTab==="簡報"){
    requestAnimationFrame(()=>{
      const st=$("#sheetPresentStage");
      const spText=($("#reportSpeech")?.textContent||"").trim();
      if(st&&window.OneCorp3D)OneCorp3D.present(st,c,{speechText:spText});
    });
    const rp=$("#rpPrev"),rn=$("#rpNext");
    if(rp)rp.onclick=()=>{reportPage=Math.max(0,reportPage-1);openReport(task,"簡報")};
    if(rn)rn.onclick=()=>{reportPage=Math.min(slides.length-1,reportPage+1);openReport(task,"簡報")};
    $$("[data-deck-dot]").forEach(d=>d.onclick=()=>{reportPage=Number(d.dataset.deckDot)||0;openReport(task,"簡報")});
  }
  if(reportTab==="表格"){
    if(window.OneCorp3D?.stopPresent)window.OneCorp3D.stopPresent();
    const dl=$("#tblDlCsv");if(dl)dl.onclick=()=>downloadTableCsv(task.text,tblRows);
    const sh=$("#tblShareBtn");
    if(sh)sh.onclick=async()=>{
      const txt=`${task.text}\n${tblRows.map((r,i)=>`${i+1}. ${r.title}${r.metric?`（${r.metric}）`:""}：${r.desc}`).join("\n")}`;
      try{
        if(navigator.share)await navigator.share({title:task.text,text:txt});
        else{await navigator.clipboard.writeText(txt);sh.textContent="已複製 ✓"}
      }catch{}
    };
    if($("#sheetTable"))bindTable(c,()=>openReport(task,"表格"));
  }
  if(reportTab==="對話"){
    if(window.OneCorp3D?.stopPresent)window.OneCorp3D.stopPresent();
    requestAnimationFrame(()=>{const rc=$(".rf-content");const btn=$("#chatScrollBottomBtn");const upd=()=>{if(btn&&rc)btn.hidden=chatNearBottom(rc,80)};if(rc){if(__chatScrollPrev)chatRestoreScroll(rc,__chatScrollPrev);else rc.scrollTop=rc.scrollHeight;__chatScrollPrev=null;rc.addEventListener("scroll",upd,{passive:true})}if(btn&&rc)btn.onclick=()=>rc.scrollTo({top:rc.scrollHeight,behavior:"smooth"});upd()});
    $$(".fb-chip").forEach(b=>b.onclick=()=>{const inp=$("#fbText");if(inp){inp.value=b.textContent;inp.focus()}});
    $$(".chat-push-enable-btn").forEach(btn=>{
      btn.onclick=async()=>{
        const idx=Number(btn.dataset.pushTurn);
        const turn=Array.isArray(task.chatLog)?task.chatLog[idx]:null;
        const msgEl=document.querySelector(`[data-push-turn-msg="${idx}"]`);
        if(!turn?.pushSetup||!window.OneCorpFeatures?.enablePushAndSend)return;
        btn.disabled=true;btn.textContent="設定並推送緊…";
        const r=await window.OneCorpFeatures.enablePushAndSend(turn.pushSetup);
        if(msgEl)msgEl.textContent=r.message||"";
        if(r.ok){
          delete turn.pushSetup;
          store.set("tasks",tasks);
          btn.textContent="已送出手機推送 ✓";
        }else{
          btn.disabled=false;btn.textContent="再試開啟並推送";
        }
      };
    });
    const fb=$("#fbBtn");
    const fi=$("#fbText");
    bindVoiceDictation($("#fbMicBtn"),fi,$("#fbVoiceHint"));
    const fbAttach=bindImageAttach($("#fbImgBtn"),$("#fbImgInput"),$("#fbAttachPrev"));
    const sendFb=async()=>{
      if(!fb||fb.disabled)return;
      const v=(fi?.value||"").trim();
      const img=fbAttach.get();
      if(!v&&!img){fi?.focus();return}
      fb.disabled=true;fb.textContent="處理緊…";
      if(fi)fi.value="";
      fbAttach.clear();
      try{await reviseTaskWithFeedback(task,v,()=>openReport(task,"對話"),img)}
      finally{if(document.body.contains(fb)){fb.disabled=false;fb.textContent="➤ 叫佢改"}}
    };
    if(fb)fb.onclick=sendFb;
    if(fi)fi.onkeydown=e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();sendFb()}};
  }
  if(reportTab==="更多"){
    if(window.OneCorp3D?.stopPresent)window.OneCorp3D.stopPresent();
    bindDeleteTaskBtn($("#delTask"),task.id,closeSheetModal);
  }
}

/* ---- 主畫面渲染 ---- */
let officeStarted=false;
function renderAll(){
  const pending=tasks.filter(t=>t.status==="等你批准").length;
  window.__pendingById={};COLLEAGUES.forEach(c=>window.__pendingById[c.id]=pendingBy(c.id));
  const pill=$("#approvePill");pill.innerHTML=`<span class="ap-num">${pending}</span><span>件待批准</span><span class="ap-arrow" aria-hidden="true">›</span>`;pill.style.display=pending?"inline-flex":"none";
  const tb=$("#taskBadge");tb.textContent=pending;tb.style.display=pending?"grid":"none";
  $("#statRow").innerHTML=`
   <div class="stat"><b>11</b><span>同事在座</span></div>
   <div class="stat"><b>${pending}</b><span>等你批准</span></div>
   <div class="stat"><b>${drafts.length}</b><span>記帳草稿</span></div>`;
  {const gEl=$("#todayGlanceBar");
   if(gEl){
     const collapsed=localStorage.getItem("onecorp_glance_collapsed")==="1";
     const bs=getMonthlyBudgetStats();
     const pct=bs.budget>0?Math.round((bs.spend/bs.budget)*100):0;
     const spendCls=bs.budget>0?(pct>=100?"neg":pct>=80?"warn":""):"";
     const spendSub=bs.budget>0?`預算 ${pct}%`:(drafts.length?`${drafts.length} 筆待確認`:"Marcus 帳本");
     const hasPaper=paperPortfolio&&Number(paperPortfolio.initialCash)>0;
     const pm=hasPaper?calcPaperMetrics(paperPortfolio):null;
     const paperVal=hasPaper?`${pm.retPct>=0?"+":""}${pm.retPct.toFixed(1)}%`:"未啟用";
     const paperCls=hasPaper?(pm.retPct>=0?"pos":"neg"):"";
     const paperSub=hasPaper?`US$${pm.equity.toFixed(0)} · ${getClientUsSession().label} · ${(paperPortfolio.positions||[]).length}/3`:`${watch.length} 隻關注股`;
     const todayIso=todayKey();
     const nextEv=(calendarEvents||[]).filter(e=>e&&e.date>=todayIso).sort((a,b)=>`${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))[0];
     const evVal=nextEv?`${nextEv.date===todayIso?"今日":nextEv.date.slice(5)} ${nextEv.time||""}`:"今日空檔";
     const evSub=nextEv?nextEv.title:"撳入睇行事曆";
     gEl.innerHTML=`<div class="hq-glance-card ${collapsed?"is-collapsed":""}">
       <div class="hq-glance-head">
         <span class="hq-glance-label">今日速覽</span>
         <button type="button" class="hq-glance-toggle" id="glanceToggleBtn">${collapsed?"展開 ＋":"收起 −"}</button>
       </div>
       ${collapsed?"":`<div class="hq-glance-grid">
         <button type="button" class="glance-tile" id="glanceSpendBtn">
           <span class="glance-k">本月開支</span>
           <span class="glance-v ${spendCls}">${money(bs.spend)}</span>
           <span class="glance-sub">${esc(spendSub)}</span>
         </button>
         <button type="button" class="glance-tile" id="glancePaperBtn">
           <span class="glance-k">模擬倉回報</span>
           <span class="glance-v ${paperCls}">${esc(paperVal)}</span>
           <span class="glance-sub">${esc(paperSub)}</span>
         </button>
         <button type="button" class="glance-tile" id="glanceCalBtn">
           <span class="glance-k">下個行程</span>
           <span class="glance-v">${esc(evVal)}</span>
           <span class="glance-sub">${esc(evSub)}</span>
         </button>
       </div>`}
     </div>`;
     const tg=$("#glanceToggleBtn");
     if(tg)tg.onclick=()=>{localStorage.setItem("onecorp_glance_collapsed",collapsed?"0":"1");renderAll()};
     const sb=$("#glanceSpendBtn");
     if(sb)sb.onclick=()=>colleagueSheet(byId("marcus"),"簡報");
     const pb=$("#glancePaperBtn");
     if(pb)pb.onclick=()=>{investSub="watch";window.__onecorpOpenToolTab("invest")};
     const cb=$("#glanceCalBtn");
     if(cb)cb.onclick=()=>window.__onecorpOpenToolTab("calendar");
   }}
  {const pend=tasks.filter(t=>t.status==="等你批准").slice(0,3);
  $("#pendingBox").innerHTML=pend.length?`<h3 style="margin-top:16px">等你批准</h3>`+pend.map(t=>{const c=byId(t.colleague);
   return`<div class="task attention"><div class="task-who">${c?`<img class="mini-avatar" src="${colleaguePortraitUrl(c.id)}" alt="${esc(c.name)}" referrerpolicy="no-referrer" loading="lazy">`:""}<b>${c?esc(c.name)+"・"+esc(c.role):""}</b></div>${esc(t.text)}
   <br><small>${esc(t.report.split("\n")[0])}</small>
   <div class="row task-actions" style="margin-top:10px"><button class="approve" data-pend-approve="${t.id}">批准・叫佢繼續</button>
   <button data-pend-view="${t.id}">先睇報告</button>
   <button class="danger-ghost task-del-btn" data-pend-del="${t.id}">刪除</button></div></div>`}).join(""):"";
  $$("[data-pend-view]").forEach(b=>b.onclick=()=>{reportPage=0;openReport(tasks.find(t=>t.id==b.dataset.pendView),"簡報")});
  $$("[data-pend-approve]").forEach(b=>b.onclick=()=>{const t=tasks.find(t=>t.id==b.dataset.pendApprove);
    if(t)approveTaskAndContinue(t)});
  $$("[data-pend-del]").forEach(b=>bindDeleteTaskBtn(b,b.dataset.pendDel))}
  {const tDay=todayKey(),todayEvs=calendarEvents.filter(e=>e.date===tDay),hToday=healthLogs[tDay]||{};
   const mb=pushPrefs?.morningBriefing||{enabled:true,time:"08:00"};
   const mbLabel=mb.enabled!==false?`每日 ${mb.time||"08:00"} 自動推播`:"已暫停（撳此設定）";
   const mkDuty=duties.find(d=>d.id==="marcus");
   const actCount=Array.isArray(activityFeed)?activityFeed.length:0;
   $("#todayBox").innerHTML=`
    <button type="button" class="kv kv-btn" data-today-go="calendar"><span>${uiIcon("calendar")}今日行事曆</span><b>${todayEvs.length?esc(todayEvs.map(e=>`${e.time} ${e.title}`).slice(0,2).join("、")):"暫無行程"} ›</b></button>
    <button type="button" class="kv kv-btn" data-today-go="settings"><span>${uiIcon("sun")}晨早簡報（Claire）</span><b>${esc(mbLabel)} ›</b></button>
    <button type="button" class="kv kv-btn" data-today-go="invest"><span>${uiIcon("trend")}Evelyn 關注股／持股</span><b>${getAllTrackedSymbols().length} 隻 ›</b></button>
    <button type="button" class="kv kv-btn" data-today-go="money"><span>${uiIcon("wallet")}Marcus 對數</span><b>${mkDuty?.on?esc(mkDuty.schedule):"手動"}（草稿 ${drafts.length}） ›</b></button>
    <button type="button" class="kv kv-btn" data-today-go="fitness"><span>${uiIcon("activity")}Ryan 健身與健康</span><b>${fitness[tDay]?"已打卡 ✓":"未打卡"}${hToday.steps?`｜${Number(hToday.steps).toLocaleString()} 步`:""} ›</b></button>
    <button type="button" class="kv kv-btn" data-today-go="duties"><span>${uiIcon("cpu")}自主動態／高管開會</span><b>${actCount?`${actCount} 條紀錄`:"一鍵巡公司"} ›</b></button>`;
   $$("[data-today-go]").forEach(b=>b.onclick=()=>{
     const dest=b.dataset.todayGo;
     if(dest==="settings")showView("settings");
     else window.__onecorpOpenToolTab(dest);
   });}
  if(!officeStarted&&window.OneCorp3D){officeStarted=true;
    OneCorp3D.initOffice($("#office3d"),COLLEAGUES,id=>colleagueSheet(byId(id)),()=>openPrivateCinema())}
  if($("#view-people")?.classList.contains("active"))renderPeople();
  $("#taskFilter").innerHTML=["全部","等你批准","已完成","已批准","進行中"].map(f=>
    `<button class="chip ${f===taskFilter?"on":""}" data-filter="${f}">${f}</button>`).join("");
  $$("[data-filter]").forEach(b=>b.onclick=()=>{taskFilter=b.dataset.filter;renderAll()});
  $("#taskColleague").innerHTML=["全部同事",...COLLEAGUES.map(c=>c.name)].map(f=>
    `<button class="chip ${f===taskColleague||(f==="全部同事"&&taskColleague==="全部")?"on":""}" data-tcol="${f}">${f}</button>`).join("");
  $$("[data-tcol]").forEach(b=>b.onclick=()=>{taskColleague=b.dataset.tcol==="全部同事"?"全部":b.dataset.tcol;renderAll()});
  const shown=tasks.filter(t=>(taskFilter==="全部"||t.status===taskFilter)&&
    (taskColleague==="全部"||byId(t.colleague)?.name===taskColleague));
  $("#taskList").innerHTML=shown.length?shown.map(t=>{const c=byId(t.colleague);
    return`<div class="task ${t.status==="等你批准"?"attention":""}"><div class="task-who">${c?`<img class="mini-avatar" src="${colleaguePortraitUrl(c.id)}" alt="${esc(c.name)}" referrerpolicy="no-referrer" loading="lazy">`:""}<b>${c?esc(c.name):""}</b><span class="task-st-sep">｜</span><span>${esc(t.status)}</span>${t.autonomous?`<span class="live-kind-tag ${t.triggerKind==="boardroom"?"boardroom":t.triggerKind==="proactive"?"proactive":""}">自動</span>`:""}</div>
    <b class="task-name">${esc(t.text)}</b><br><small>${esc(t.report.split("\n")[0])}</small>
    <br><small>${new Date(t.at).toLocaleString("zh-HK")}</small>
    <div class="row task-actions" style="margin-top:10px">${t.status==="等你批准"?`<button class="approve" data-task-approve="${t.id}">批准・叫佢繼續</button>`:""}
    <button data-task="${t.id}">先睇報告</button>
    <button class="danger-ghost task-del-btn" data-task-del="${t.id}">刪除</button></div></div>`}).join("")
    :`<div class="card empty"><p>呢個篩選之下未有工作。</p><button class="primary" id="emptyGo">去吩咐同事做新工作</button></div>`;
  const eg=$("#emptyGo");if(eg)eg.onclick=()=>$("#sophieBtn").click();
  $$("[data-task-approve]").forEach(b=>b.onclick=()=>{const t=tasks.find(t=>t.id==b.dataset.taskApprove);
    if(t)approveTaskAndContinue(t)});
  $$("[data-task]").forEach(b=>b.onclick=()=>{reportPage=0;openReport(tasks.find(t=>t.id==b.dataset.task),"簡報")});
  $$("[data-task-del]").forEach(b=>bindDeleteTaskBtn(b,b.dataset.taskDel));
  renderTools();
  if($("#view-settings")?.classList.contains("active"))renderSettings()}
let investSub="watch",extraToolSub="vance";
function renderTools(){
  // Normalize deep-link aliases into 6 clean top-level tool tabs
  if(toolTab==="breakeven"){toolTab="invest";investSub="breakeven"}
  else if(toolTab==="watch"){toolTab="invest";investSub="watch"}
  else if(toolTab==="lucas"||toolTab==="vance"||toolTab==="duties"){extraToolSub=toolTab;toolTab="extra"}
  const tabs=[["calendar","行程"],["money","記帳"],["trip","巴士"],["invest","投資"],["fitness","健身"],["extra","更多工具"]];
  if(!tabs.some(([k])=>k===toolTab))toolTab="calendar";
  $("#toolTabs").innerHTML=tabs.map(([k,v])=>`<button class="chip ${k===toolTab?"on":""}" data-tool="${k}">${v}</button>`).join("");
  $$("[data-tool]").forEach(b=>b.onclick=()=>{toolTab=b.dataset.tool;renderTools()});
  const body=$("#toolBody");
  if(toolTab==="calendar"&&window.OneCorpFeatures){body.innerHTML=window.OneCorpFeatures.calendarHtml();window.OneCorpFeatures.bindCalendar(renderTools)}
  else if(toolTab==="money"){body.innerHTML=moneyHtml();bindMoney(renderTools)}
  else if(toolTab==="trip"&&window.OneCorpFeatures){
    body.innerHTML=window.OneCorpFeatures.nathanRouteHtml(tasks.filter(t=>t.colleague==="nathan").slice(0,5));
    window.OneCorpFeatures.bindNathanRoute(renderTools,txt=>createTask(byId("nathan"),txt));
  }
  else if(toolTab==="invest"){
    const subBar=`<div class="person-tabs" style="margin-bottom:12px">
      <button type="button" data-invsub="watch" class="${investSub==="watch"?"on":""}">Evelyn 模擬倉</button>
      <button type="button" data-invsub="breakeven" class="${investSub==="breakeven"?"on":""}">持股解套提醒</button>
    </div>`;
    if(investSub==="breakeven"){
      body.innerHTML=subBar+breakevenHtml();
      bindBreakeven();
    }else{
      body.innerHTML=subBar+`<div class="card"><h3>Evelyn 盯盤 & 短線模擬倉</h3>${watchHtml()}</div>`;
      bindWatch(renderTools);
    }
    $$("[data-invsub]").forEach(b=>b.onclick=()=>{investSub=b.dataset.invsub;renderTools()});
  }
  else if(toolTab==="fitness"&&window.OneCorpFeatures){
    body.innerHTML=window.OneCorpFeatures.ryanHealthHtml(healthLogs,fitness,todayKey());
    window.OneCorpFeatures.bindRyanHealth(healthLogs,v=>store.set("healthLogs",v),()=>{fitness[todayKey()]=!fitness[todayKey()];store.set("fitness",fitness)},todayKey(),()=>{renderTools();renderAll()},(dt,done)=>{if(done)fitness[dt]=true;else delete fitness[dt];store.set("fitness",fitness)});
  }
  else if(toolTab==="extra"){
    const subBar=`<div class="person-tabs" style="margin-bottom:12px">
      <button type="button" data-exsub="vance" class="${extraToolSub==="vance"?"on":""}">Vance 八字</button>
      <button type="button" data-exsub="lucas" class="${extraToolSub==="lucas"?"on":""}">Lucas 分鏡</button>
      <button type="button" data-exsub="duties" class="${extraToolSub==="duties"?"on":""}">全員自動工作</button>
    </div>`;
    if(extraToolSub==="lucas"&&window.OneCorpFeatures){
      body.innerHTML=subBar+window.OneCorpFeatures.lucasStudioHtml(episodes);
      window.OneCorpFeatures.bindLucasStudio(episodes,v=>store.set("episodes",v),renderTools);
    }else if(extraToolSub==="duties"){
      const realDuties=duties.map((d,i)=>({d,i})).filter(({d})=>SERVER_DUTY_IDS.has(d.id));
      const feedItems=Array.isArray(activityFeed)?activityFeed.slice(0,8):[];
      const tDay=todayKey();
      const ranTodaySet=new Set([
        ...(Array.isArray(activityFeed)?activityFeed.filter(x=>x&&x.hkDate===tDay).map(x=>x.colleague):[]),
        ...(Array.isArray(tasks)?tasks.filter(t=>t&&t.at&&new Date(t.at+8*3600*1000).toISOString().slice(0,10)===tDay&&String(t.id||"").startsWith("auto-")).map(t=>t.colleague):[]),
      ]);
      const kindMap={proactive:["主動發現","proactive"],boardroom:["高管會議","boardroom"],trade:["短線交易","trade"],handoff:["跨部門接力",""],scheduled:["定時自動",""],heartbeat:["全公司巡查",""],manual_autonomous:["自動工作",""]};
      body.innerHTML=subBar+`<div class="card"><h3>全公司 11 位 AI 同事自動工作排程</h3>
        <p class="hint">全部排程開關、推播訂閱、八字檔案同背景報告已同步至 Firebase Spark 免費雲端（重啟部署唔會清空）；到時間後端會自動執行、建任務卡同推播。撳「即刻做」會即時執行。</p>
        <div class="btn-grid-2" style="margin-bottom:10px">
          <button type="button" class="primary" id="dutyHeartbeatBtn" ${companyHeartbeatBusy?"disabled":""}>${companyHeartbeatBusy?"巡查中…":"一鍵巡公司（檢查異常）"}</button>
          <button type="button" id="dutyBoardroomBtn">召開高管會議</button>
        </div>
        ${realDuties.map(({d,i})=>{const c=byId(d.id);const doneToday=ranTodaySet.has(d.id);return`<div class="duty"><div><b>${c.name}</b><br><small>${c.duty}｜${esc(d.schedule)}${doneToday?"｜今日已自動執行":""}</small></div>
        <div class="row" style="flex:0 0 auto;align-items:center"><button class="compact-btn" data-run="${i}">即刻做</button>
        <button class="switch ${d.on?"on":""}" data-duty="${i}"><i></i></button></div></div>`}).join("")}
        ${feedItems.length?`<h4 style="margin:14px 0 8px">最近公司實況動態</h4><div class="live-feed-list">
          ${feedItems.map(item=>{
            const [kLbl,kCls]=kindMap[item.kind]||["自動工作",""];
            const cObj=byId(item.colleague);
            return`<button type="button" class="live-feed-item" data-feed-task="${esc(item.taskId||"")}" data-feed-col="${esc(item.colleague||"claire")}">
              ${cObj?`<img class="mini-avatar" src="${colleaguePortraitUrl(cObj.id)}" alt="${esc(cObj.name)}" referrerpolicy="no-referrer" loading="lazy">`:""}
              <div class="live-feed-body">
                <div class="live-feed-top">
                  <span><b>${esc(item.colleagueName||cObj?.name||"同事")}</b><span class="live-kind-tag ${kCls}">${esc(kLbl)}</span></span>
                  <span class="live-feed-time">${esc(item.hkTime||"")}</span>
                </div>
                <div class="live-feed-sum">${esc(item.summary||item.title||"")}</div>
              </div>
            </button>`;
          }).join("")}
        </div>`:""}</div>`;
      const dh=$("#dutyHeartbeatBtn");if(dh)dh.onclick=runCompanyHeartbeat;
      const db=$("#dutyBoardroomBtn");if(db)db.onclick=openBoardroomModal;
      $$("[data-feed-task]").forEach(b=>b.onclick=()=>{
        const tid=b.dataset.feedTask;
        const t=tid?tasks.find(x=>String(x.id)===String(tid)):null;
        if(t){reportPage=0;openReport(t,"簡報")}
        else{const c=byId(b.dataset.feedCol);if(c)colleagueSheet(c,"簡報")}
      });
      $$("[data-duty]").forEach(b=>b.onclick=()=>{const d=duties[+b.dataset.duty];d.on=!d.on;store.set("duties",duties);window.OneCorpFeatures?.syncRemindersToServer?.().catch(()=>{});renderTools()});
      $$("[data-run]").forEach(b=>b.onclick=()=>runDuty(byId(duties[+b.dataset.run].id)));
    }else{
      body.innerHTML=subBar+vanceBaziHtml();
      bindVanceBazi(renderTools);
      if(baziProfile?.birthDate&&baziProfile.lastDailyDate!==todayKey())autoRefreshVanceToday().catch(()=>{});
    }
    $$("[data-exsub]").forEach(b=>b.onclick=()=>{extraToolSub=b.dataset.exsub;renderTools()});
  }
}
function renderSettings(){
  const body=$("#settingsBody");if(!body)return;
  const isStandalone=window.matchMedia("(display-mode: standalone)").matches||window.navigator.standalone===true;
  const isIOS=/iphone|ipad|ipod/i.test(navigator.userAgent);
  const installCard=isStandalone?"":`<div class="card"><h3>安裝到主畫面</h3>
    <div class="install-row"><img class="install-icon" src="/pwa-192x192.png?v=13" alt="OneCorp App Icon" width="52" height="52" referrerpolicy="no-referrer">
     <div><b>OneCorp</b><br><small>將 OneCorp 圖示加入手機主畫面，當原生 App 打開（亦係 iPhone 通知中心推送嘅必要步驟）。</small></div></div>
    ${window.__deferredInstallPrompt?`<button class="primary" id="pwaInstallBtn" style="width:100%">立即安裝 OneCorp</button>`:
      isIOS?`<p class="hint" style="margin-bottom:0">iPhone／iPad：喺 Safari 底部撳「分享」圖示，再揀「加入主畫面」。</p>`:
      `<p class="hint" style="margin-bottom:0">喺瀏覽器選單揀「安裝應用程式」或「加入主畫面」即可使用。</p>`}</div>`;
  const pushCard=window.OneCorpFeatures?window.OneCorpFeatures.pushAndCronCardHtml():"";
  const scGuide=window.OneCorpFeatures?window.OneCorpFeatures.marcusShortcutsGuideHtml():"";
  const hlGuide=window.OneCorpFeatures?window.OneCorpFeatures.ryanHealthGuideHtml():"";
  body.innerHTML=`
   <div class="card"><h3>帳號與雲端同步</h3><p id="authState" class="hint">${window.__onecorpUser?(window.__onecorpUser.verified?`已登入：${esc(window.__onecorpUser.email||window.__onecorpUser.uid)}，資料同步 Firestore。`:`已登入 ${esc(window.__onecorpUser.email||"")}，請先去收件箱撳驗證連結，再撳「登入」完成啟用。`):window.__onecorpAuth?"已鎖定只限擁有人帳號登入：未登入時資料存本機，驗證登入後同步 Firestore 並啟用後端服務。":"未接 Firebase：本機模式，資料存呢部裝置。接好 Auth／Firestore 後雲端同步。"}</p>
    <input id="email" type="email" placeholder="Email" autocomplete="email" value="${esc(window.__onecorpUser?.email||"")}">
    <input id="password" type="password" placeholder="密碼" autocomplete="current-password">
    <div class="btn-grid-3"><button id="loginBtn" class="primary">登入</button><button id="registerBtn">註冊</button><button id="logoutBtn">登出</button></div>
    <div style="margin-top:10px">${googleSignInButtonHtml(window.__onecorpGmailConnected?.()?"重新授權 Google 並連接 Gmail":"使用 Google 登入並連接 Gmail","googleLoginSettingsBtn")}</div></div>

   ${pushCard}

   <div class="card"><h3>自動化捷徑與教學指令</h3>
    <p class="hint">所有 iPhone 捷徑連結、Token、安裝步驟同 App 使用教學都收埋喺度，唔會佔用「工具」頁面空間。</p>
    <details class="conv settings-acc">
      <summary>記帳自動捷徑（八達通／SMS／PayMe／銀行）</summary>
      ${scGuide}
      <div class="settings-subblock">
        <p><small>備用：傳統 ?import= 開啟連結</small><br><code id="importUrl"></code></p>
        <button type="button" id="copyImport" style="width:100%">複製 ?import= 連結</button>
      </div>
    </details>
    <details class="conv settings-acc">
      <summary>Apple Health 健康自動同步捷徑</summary>
      ${hlGuide}
    </details>
    <details class="conv settings-acc">
      <summary>OneCorp 使用教學（第 ${slideIdx+1}／${SLIDES.length} 頁）</summary>
      <div class="slide" style="margin-top:8px"><small>第 ${slideIdx+1}／${SLIDES.length} 頁</small><b>${SLIDES[slideIdx][0]}</b><p>${SLIDES[slideIdx][1]}</p></div>
      <div class="btn-grid-2" style="margin-top:10px"><button type="button" id="setSlidePrev">← 上一頁</button><button type="button" id="setSlideNext">下一頁 →</button></div>
    </details>
   </div>

   <div class="card"><h3>公司記憶（AI 同事長期記憶）</h3>
    <p class="hint">你同任何同事傾計、俾意見，或者喺 Nathan 儲存下班巴士時，AI 同事都會自動記住你嘅習慣同重要事項，下次對話自動應用並同步去 Firestore。</p>
    <label><small>唔食咩／忌口</small><input id="memAvoid" placeholder="自己填，例：唔食辣／唔食海鮮" value="${esc(memorySeed.avoid)}"></label>
    <label><small>每月總開支預算（HK$，純數字・用於 Marcus 預警同首頁速覽）</small><input id="memMonthlyBudget" type="number" step="500" min="0" inputmode="numeric" placeholder="例：15000（留空則唔設上限）" value="${esc(pushPrefs?.monthlyBudget??memorySeed?.monthlyBudget??"")}"></label>
    <label><small>日常餐飲／消費偏好</small><input id="memBudget" placeholder="自己填，例：二人約 HK$500" value="${esc(memorySeed.budget)}"></label>
    <label><small>回覆風格／喜好</small><input id="memStyle" placeholder="自己填，例：精簡卡片、結論先行" value="${esc(memorySeed.style)}"></label>
    <button class="primary" id="memSave" style="width:100%">儲存固定偏好</button>
    <p class="hint" id="memSavedNote"></p>
    <div style="margin-top:12px;padding-top:12px;border-top:1px solid var(--border)">
      <h4 style="margin:0 0 6px">已自動記住嘅習慣同事項（${agentMemories.length} 條）</h4>
      ${agentMemories.length
        ? agentMemories.map((m,i)=>`<div class="ledger-row"><div class="ledger-info"><span class="be-role-tag claire" style="margin-right:6px;margin-bottom:0">${esc(m.category||"習慣")}</span>${esc(m.text)}<br><small class="ledger-sub">來源：${esc(m.source||"AI 同事")}｜${esc(m.updatedAt||"")}</small></div><button type="button" class="mini-btn" data-mem-del="${i}">忘記</button></div>`).join("")
        : `<p class="hint">未有自動記憶。直接同 Sophie 或任何同事講你嘅習慣（例：「我平日 17:30 放工」、「下星期五要買禮物」），佢哋就會自動記低！</p>`}
      <div class="row" style="margin-top:8px;align-items:center">
        <input id="memQuickIn" placeholder="手動記低一件事（例：平日 17:30 放工）" style="flex:1;margin:0">
        <button type="button" id="memQuickAdd" style="flex:0 0 auto">記低</button>
      </div>
    </div></div>

   ${installCard}

   <div class="card"><h3>清空個人資料（PIN 碼保護）</h3>
    <p class="hint">清空全部任務、盯盤、持股、記帳同草稿前，必須先驗證你設定嘅 4–8 位數字 PIN 碼（唔會影響通知設定同收工巴士提醒）。</p>
    ${pushPrefs?.wipePinHash
      ? `<div id="wipeVerifyBox">
          <input id="wipePinInput" type="password" inputmode="numeric" maxlength="8" autocomplete="off" placeholder="輸入 4–8 位數字 PIN 碼確認清空">
          <div class="btn-grid-2">
            <button id="wipeDataBtn" class="primary">驗證並清空</button>
            <button id="wipeChangePinToggle">更改 PIN 碼</button>
          </div>
          <div id="wipeChangeBox" style="display:none;margin-top:10px;padding-top:10px;border-top:1px solid var(--border)">
            <input id="wipeOldPin" type="password" inputmode="numeric" maxlength="8" autocomplete="off" placeholder="輸入現有 PIN 碼">
            <input id="wipeNewPin1" type="password" inputmode="numeric" maxlength="8" autocomplete="off" placeholder="新 PIN 碼（4–8 位數字）">
            <input id="wipeNewPin2" type="password" inputmode="numeric" maxlength="8" autocomplete="off" placeholder="再輸入一次新 PIN 碼">
            <button id="wipeSaveNewPin" style="width:100%">確認更新 PIN 碼</button>
          </div>
        </div>`
      : `<div id="wipeSetupBox">
          <p class="hint" style="color:var(--gold-soft)">請先設定一組 4–8 位數字安全 PIN 碼，設定完成後先可以執行清空資料。</p>
          <input id="wipeSetPin1" type="password" inputmode="numeric" maxlength="8" autocomplete="off" placeholder="設定 4–8 位數字 PIN 碼">
          <input id="wipeSetPin2" type="password" inputmode="numeric" maxlength="8" autocomplete="off" placeholder="再輸入一次確認 PIN 碼">
          <button id="wipeSetPinBtn" class="primary" style="width:100%">設定安全 PIN 碼</button>
        </div>`}
    <p class="hint" id="wipeDataMsg"></p></div>

   <div class="card"><h3>紅線守則</h3><p class="hint" style="margin-bottom:0">郁錢、股票買賣、訂位：同事只建議，等你批准。股價新聞與地點路線未核實標明，唔虛構。API key 只放後端 Secret，唔入前端。</p></div>`;

  if(window.OneCorpFeatures){
    window.OneCorpFeatures.bindPushAndCronCard(renderSettings);
    window.OneCorpFeatures.bindMarcusShortcuts(renderSettings);
    window.OneCorpFeatures.bindRyanHealthGuide(renderSettings);
  }
  const iu=$("#importUrl");
  if(iu)iu.textContent=location.origin+location.pathname+"?import=";
  const ci=$("#copyImport");
  if(ci)ci.onclick=async()=>{try{await navigator.clipboard.writeText(iu.textContent);ci.textContent="已複製 ✓";setTimeout(()=>{if(ci.isConnected)ci.textContent="複製 ?import= 連結"},1800)}
    catch{const r=document.createRange();r.selectNodeContents(iu);const s=window.getSelection();s.removeAllRanges();s.addRange(r);ci.textContent="已選取連結，請長按複製"}};
  const sp=$("#setSlidePrev"),sn=$("#setSlideNext");
  if(sp)sp.onclick=()=>{slideIdx=(slideIdx+SLIDES.length-1)%SLIDES.length;renderSettings();const d=document.querySelectorAll(".settings-acc")[2];if(d)d.open=true};
  if(sn)sn.onclick=()=>{slideIdx=(slideIdx+1)%SLIDES.length;renderSettings();const d=document.querySelectorAll(".settings-acc")[2];if(d)d.open=true};
  if($("#pwaInstallBtn"))$("#pwaInstallBtn").onclick=async()=>{const p=window.__deferredInstallPrompt;if(!p)return;await p.prompt();await p.userChoice;window.__deferredInstallPrompt=null;renderSettings()};
  $("#memSave").onclick=()=>{
    const mbNum=Number(String($("#memMonthlyBudget")?.value||"").replace(/[^\d.]/g,""));
    memorySeed={
      avoid:$("#memAvoid").value,
      budget:$("#memBudget").value,
      style:$("#memStyle").value
    };
    store.set("memory",memorySeed);
    pushPrefs={...(pushPrefs&&typeof pushPrefs==="object"?pushPrefs:{}),monthlyBudget:Number.isFinite(mbNum)&&mbNum>0?Math.round(mbNum):""};
    store.set("pushPrefs",pushPrefs);
    window.OneCorpFeatures?.syncRemindersToServer?.().catch(()=>{});
    renderAll();
    const n=$("#memSavedNote");if(n)n.textContent="固定偏好與每月預算已儲存並同步！";
  };
  $$("[data-mem-del]").forEach(b=>b.onclick=()=>{const i=Number(b.dataset.memDel);if(!Number.isInteger(i))return;agentMemories.splice(i,1);store.set("agentMemories",agentMemories);renderSettings()});
  const mqAdd=$("#memQuickAdd");
  if(mqAdd)mqAdd.onclick=()=>{const v=($("#memQuickIn")?.value||"").trim();if(!v)return;addAgentMemories([{category:"重要事項",text:v}],"老闆手動");renderSettings()};
  const hashWipePin=async(pin,salt)=>{
    const data=new TextEncoder().encode(`onecorp-pin:${salt}:${pin}`);
    const buf=await crypto.subtle.digest("SHA-256",data);
    return Array.from(new Uint8Array(buf)).map(b=>b.toString(16).padStart(2,"0")).join("");
  };
  const makeSalt=()=>Array.from(crypto.getRandomValues(new Uint8Array(12))).map(b=>b.toString(16).padStart(2,"0")).join("");
  const setPinBtn=$("#wipeSetPinBtn");
  if(setPinBtn)setPinBtn.onclick=async()=>{
    const p1=($("#wipeSetPin1")?.value||"").trim(),p2=($("#wipeSetPin2")?.value||"").trim(),msg=$("#wipeDataMsg");
    if(!/^\d{4,8}$/.test(p1)){if(msg)msg.textContent="PIN 碼必須係 4 至 8 位數字。";return}
    if(p1!==p2){if(msg)msg.textContent="兩次輸入嘅 PIN 碼唔一致，請再檢查。";return}
    const salt=makeSalt(),hash=await hashWipePin(p1,salt);
    pushPrefs=Object.assign({},pushPrefs,{wipePinSalt:salt,wipePinHash:hash,wipePinSetAt:new Date().toISOString()});
    store.set("pushPrefs",pushPrefs);
    renderSettings();
    const m2=$("#wipeDataMsg");if(m2)m2.textContent="安全 PIN 碼已設定並同步至雲端！";
  };
  const chgToggle=$("#wipeChangePinToggle");
  if(chgToggle)chgToggle.onclick=()=>{const b=$("#wipeChangeBox");if(b)b.style.display=b.style.display==="none"?"block":"none"};
  const saveNewPin=$("#wipeSaveNewPin");
  if(saveNewPin)saveNewPin.onclick=async()=>{
    const oldP=($("#wipeOldPin")?.value||"").trim(),n1=($("#wipeNewPin1")?.value||"").trim(),n2=($("#wipeNewPin2")?.value||"").trim(),msg=$("#wipeDataMsg");
    if(!pushPrefs?.wipePinHash||!pushPrefs?.wipePinSalt)return;
    const oldHash=await hashWipePin(oldP,pushPrefs.wipePinSalt);
    if(oldHash!==pushPrefs.wipePinHash){if(msg)msg.textContent="現有 PIN 碼唔正確，未能更改。";return}
    if(!/^\d{4,8}$/.test(n1)){if(msg)msg.textContent="新 PIN 碼必須係 4 至 8 位數字。";return}
    if(n1!==n2){if(msg)msg.textContent="兩次輸入嘅新 PIN 碼唔一致。";return}
    const salt=makeSalt(),hash=await hashWipePin(n1,salt);
    pushPrefs=Object.assign({},pushPrefs,{wipePinSalt:salt,wipePinHash:hash,wipePinSetAt:new Date().toISOString()});
    store.set("pushPrefs",pushPrefs);
    renderSettings();
    const m2=$("#wipeDataMsg");if(m2)m2.textContent="安全 PIN 碼已更新並同步至雲端！";
  };
  const wipeBtn=$("#wipeDataBtn");
  if(wipeBtn)wipeBtn.onclick=async()=>{
    const pin=($("#wipePinInput")?.value||"").trim(),msg=$("#wipeDataMsg");
    if(!/^\d{4,8}$/.test(pin)){if(msg)msg.textContent="請輸入你設定嘅 4–8 位數字 PIN 碼。";return}
    const checkHash=await hashWipePin(pin,pushPrefs.wipePinSalt||"");
    if(checkHash!==pushPrefs.wipePinHash){
      if(msg)msg.textContent="PIN 碼唔正確，已取消清空。";
      if($("#wipePinInput"))$("#wipePinInput").value="";
      return;
    }
    tasks=[];drafts=[];expenses=[];watch=[];holdings=[];
    store.set("tasks",tasks);store.set("drafts",drafts);store.set("expenses",expenses);store.set("watch",watch);store.set("holdings",holdings);
    renderAll();renderSettings();
    const m2=$("#wipeDataMsg");
    if(m2)m2.textContent="PIN 碼驗證通過！已清空任務、資產同記帳並同步至 Firestore。";
  };
  const auth=async kind=>{
    if(window.__onecorpAuth){
      const st=$("#authState");
      if(st)st.textContent=kind==="logout"?"登出緊…":kind==="register"?"註冊緊…":"登入緊…";
      try{
        const res=await window.__onecorpAuth(kind,$("#email").value,$("#password").value);
        if(kind==="logout"){
          if(st)st.textContent="已登出，目前為本機模式。登入後會同步 Firestore 同啟用後端服務。";
          $("#modeBadge").textContent="本機模式";
        }else if(res?.needsVerify){
          if(st)st.textContent=`驗證電郵已寄到 ${res.email||$("#email").value}，請去收件箱撳驗證連結，完成後再撳「登入」即可同步 Firestore 同用後端服務。`;
          $("#modeBadge").textContent="本機模式";
          $("#password").value="";
        }else{
          if(st)st.textContent=`已登入：${res?.email||$("#email").value}，資料同步 Firestore。`;
          $("#modeBadge").textContent="雲端模式";
          $("#password").value="";
        }
        return}
      catch(e){if(st)st.textContent="登入／註冊錯誤："+e.message;return}}
    if($("#authState"))$("#authState").textContent="未接 Firebase Auth，而家係本機模式。"};
  $("#loginBtn").onclick=()=>auth("login");$("#registerBtn").onclick=()=>auth("register");$("#logoutBtn").onclick=()=>auth("logout");
  const gSetBtn=$("#googleLoginSettingsBtn");
  if(gSetBtn)gSetBtn.onclick=async()=>{
    const st=$("#authState");
    if(!window.__onecorpConnectGmail){if(st)st.textContent="認證模組尚未就緒，請稍後再試。";return}
    const connectPromise=window.__onecorpConnectGmail();
    gSetBtn.disabled=true;
    if(st)st.textContent="已開啟 Google 帳號選擇頁，請揀你想連記帳嘅 Gmail（唔會改動原本登入帳號）…";
    try{
      const res=await connectPromise;
      if(st)st.textContent=`已獨立連接記帳 Gmail（唯讀）：${res?.email||""}（唔會改動原本 OneCorp 登入帳號），可去 Marcus 帳本一鍵掃描付款電郵。`;
      renderSettings();
    }catch(e){
      if(st)st.textContent="Gmail 連接錯誤："+(e?.message||"請再試一次");
      gSetBtn.disabled=false;
    }
  };
}

function showView(viewName){
  if(typeof closePrivateCinema==="function")closePrivateCinema(true);
  if(viewName==="settings"){
    $$("nav [data-view]").forEach(x=>x.classList.remove("active"));
    $$(".view").forEach(v=>v.classList.toggle("active",v.id==="view-settings"));
    $("#appHeader").style.display="none";
    renderSettings();
    window.scrollTo(0,0);
    return;
  }
  lastNonSettingsView=viewName;
  $$("nav [data-view]").forEach(x=>x.classList.toggle("active",x.dataset.view===viewName));
  $$(".view").forEach(v=>v.classList.toggle("active",v.id==="view-"+viewName));
  $("#appHeader").style.display=viewName==="office"?"flex":"none";
  if(viewName==="people")renderPeople();
  else if(window.OneCorp3D?.stopPresent)window.OneCorp3D.stopPresent();
  window.scrollTo(0,0);
}

/* ---- 導覽 / Sophie / 啟動 ---- */
$$("nav [data-view]").forEach(b=>b.onclick=()=>showView(b.dataset.view));
$$("[data-open-settings]").forEach(b=>b.onclick=()=>showView("settings"));
$("#settingsBackBtn")?.addEventListener("click",()=>showView(lastNonSettingsView||"office"));
$("#approvePill").onclick=()=>showView("tasks");
$("#sophieBtn").onclick=()=>{
  if(typeof closePrivateCinema==="function")closePrivateCinema(true);
  openSheet(`<div class="present-wrap"><div class="present-stage" id="sheetPresentStage"></div>
  <div class="present-name">Sophie<span>秘書</span></div></div>
  <div class="speech-box" id="sophieSpeech">Alex，直接講廣東話、打字或者影張相俾我，我會即時分派俾最啱嘅同事查資料同處理！</div>
  <div class="wide-chat-card">
    <div id="sophieSentBox"></div>
    <div class="chip-row">${["961過海兆麟站未來30分鐘班次","收到朋友過數38蚊","食午飯洗咗65蚊","銅鑼灣搵高分日本菜","NVDA今日咩表現","算今日運程"].map(x=>`<button type="button" class="chip sophie-chip">${x}</button>`).join("")}</div>
    <div class="composer-voice-hint" id="sophieVoiceHint"></div>
    <div class="composer-attach-preview" id="sophieAttachPrev"></div>
    <input type="file" id="sophieImgInput" accept="image/*" hidden>
    <div class="chat-composer">
      <div class="composer-tools">
        <button type="button" class="composer-icon-btn" id="sophieMicBtn" aria-label="廣東話語音輸入" title="廣東話語音輸入">${uiIcon("mic")}</button>
        <button type="button" class="composer-icon-btn" id="sophieImgBtn" aria-label="附上單據／書封／股票圖" title="附上相片或截圖">${uiIcon("camera")}</button>
      </div>
      <textarea id="sophieText" rows="2" placeholder="講廣東話、打字或傳相（單據／書封／股票圖／餐牌）"></textarea>
      <button type="button" class="chat-send-btn" id="sophieGo">➤ 交低</button>
    </div>
  </div>`);
  requestAnimationFrame(()=>{
    const st=$("#sheetPresentStage");
    const spText=($("#sophieSpeech")?.textContent||"").trim();
    if(st&&window.OneCorp3D)OneCorp3D.present(st,byId("sophie"),{speechText:spText});
  });
  $$(".sophie-chip").forEach(b=>b.onclick=()=>{const inp=$("#sophieText");if(inp){inp.value=b.textContent;inp.focus()}});
  const btn=$("#sophieGo");
  const inp=$("#sophieText");
  bindVoiceDictation($("#sophieMicBtn"),inp,$("#sophieVoiceHint"));
  const sophieAttach=bindImageAttach($("#sophieImgBtn"),$("#sophieImgInput"),$("#sophieAttachPrev"));
  const sendSophie=async()=>{
    if(!btn||btn.disabled)return;
    const v=(inp?.value||"").trim();
    const img=sophieAttach.get();
    if(!v&&!img){inp?.focus();return}
    const origLabel=btn.textContent;
    btn.disabled=true;
    btn.textContent="已發出…";
    const sp=$("#sophieSpeech");
    const guess=v?assign(v):byId("claire");
    showSentToast(`✓ 已發出給 Sophie（轉交 ${guess?.name||"專責同事"}）`);
    renderSentReceipt($("#sophieSentBox"),`Sophie → ${guess?.name||"專責同事"}`,v,Boolean(img),"分派並處理緊…");
    const ack=img
      ? "✓ 已收到你張相！我即刻幫你辨識內容並分派俾最啱嘅專責同事處理，請等幾秒…"
      : `✓ 已收到！我即刻幫你分派俾 ${guess?.name||"專責同事"} 即時查實時資料同處理，請等幾秒…`;
    if(sp)sp.textContent=ack;
    if(window.OneCorp3D?.speak)window.OneCorp3D.speak(ack);
    try{
      if(inp)inp.value="";
      sophieAttach.clear();
      await createTask(guess,v,true,img);
    }catch(err){
      if(sp)sp.textContent=`暫時未能發送（${err?.message||"請檢查連線"}），請再試一次。`;
      if(inp&&!inp.value)inp.value=v;
    }finally{
      if(document.body.contains(btn)){btn.disabled=false;btn.textContent=origLabel}
    }
  };
  if(btn)btn.onclick=sendSophie;
  if(inp)inp.onkeydown=e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();sendSophie()}};
};
const closeSheetModal=()=>{
  const card=$("#sheet .sheet-card");
  if(card)card.classList.remove("report-fs");
  $("#sheet").classList.add("hidden");
  if(!$("#view-people")?.classList.contains("active")&&window.OneCorp3D?.stopPresent)window.OneCorp3D.stopPresent();
  else if($("#view-people")?.classList.contains("active")&&(peopleTab==="簡報"||peopleTab==="吩咐")){
    const c=byId(selectedId);
    const spText=($("#colleagueBody .speech-box")?.textContent||"").trim();
    if(c&&window.OneCorp3D)OneCorp3D.present($("#presentStage"),c,{speechText:spText});
  }
};
$("#sheetClose").onclick=closeSheetModal;
$("#sheet").addEventListener("click",e=>{if(e.target.id==="sheet")closeSheetModal()});
const hour=new Date().getHours();
$("#greet").textContent=(hour<12?"早晨":hour<18?"午安":"晚安")+"，Alex";
{const d=new Date(),wk="日一二三四五六"[d.getDay()];
 $("#dateLine").textContent=`${d.getMonth()+1}月${d.getDate()}日（${wk}）`}
$("#brandMarkBtn")?.addEventListener("click",()=>{
  document.querySelector('.office-seg [data-seg="全景"]')?.click();
  window.scrollTo({top:0,behavior:"smooth"});
});
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();window.__deferredInstallPrompt=e;if($("#view-settings")?.classList.contains("active"))renderSettings()});
window.addEventListener("appinstalled",()=>{window.__deferredInstallPrompt=null;if($("#view-settings")?.classList.contains("active"))renderSettings()});
/* 名牌顯示／隱藏開關（記住選擇） */
{const btn=$("#plateToggle"),box=$("#nameplates");
 const apply=on=>{box.classList.toggle("plates-off",!on);
   btn.setAttribute("aria-pressed",String(on))};
 apply(store.get("showPlates",true));
 btn.onclick=()=>{const on=box.classList.contains("plates-off");
   apply(on);store.set("showPlates",on)}}
/* Bridges for features.js (registered before first renderAll) */
window.__onecorpGetCalendar=()=>calendarEvents;
window.__onecorpSetCalendar=v=>{calendarEvents=Array.isArray(v)?v:[];store.set("calendar",calendarEvents)};
window.__onecorpGetCommuteAlerts=()=>commuteAlerts;
window.__onecorpSetCommuteAlerts=v=>{commuteAlerts=Array.isArray(v)?v:[];store.set("commuteAlerts",commuteAlerts)};
window.__onecorpGetDuties=()=>duties;
window.__onecorpGetMemory=()=>memorySeed;
window.__onecorpRememberFact=(category,text,source)=>addAgentMemories([{category,text}],source);
window.__onecorpGetPushPrefs=()=>pushPrefs;
window.__onecorpSavePushPrefs=v=>{pushPrefs=v||{};store.set("pushPrefs",pushPrefs)};
window.__onecorpGetBudgetStats=()=>getMonthlyBudgetStats();
window.__onecorpGetPriceAlerts=()=>(holdings||[]).map(h=>({
  id:h.id,
  code:h.code,
  currency:h.currency||"USD",
  alertTarget:h.alertTarget||null,
  alertStop:h.alertStop||null,
  alertBuyLow:h.alertBuyLow||null,
  alertBuyHigh:h.alertBuyHigh||null,
})).filter(h=>h.alertTarget||h.alertStop||(h.alertBuyLow&&h.alertBuyHigh));
window.__onecorpOpenSheet=openSheet;
window.__onecorpRenderAll=renderAll;
window.__onecorpOpenToolTab=tab=>{
  if(tab==="more"||tab==="settings"){showView("settings");return}
  toolTab=tab;showView("tools");renderTools();
};
window.__onecorpMergePendingDrafts=incoming=>{
  let added=0;
  for(const item of (incoming||[])){
    if(!item||!(Number(item.amount)>0))continue;
    const exists=[...drafts,...expenses].some(x=>String(x.id)===String(item.id)||(x.amount===item.amount&&x.merchant===item.merchant&&Math.abs((item.at||0)-(x.at||0))<10*60*1000));
    if(!exists){drafts.unshift(item);added++}
  }
  if(added>0)store.set("drafts",drafts);
  return added;
};
window.__onecorpGetWatchSymbols=()=>getAllTrackedSymbols();
window.__onecorpGetPaperPortfolio=()=>paperPortfolio;
window.__onecorpGetAgentSnapshot=()=>buildClientAgentSnapshot();
window.__onecorpGetBaziProfile=()=>baziProfile;
window.__onecorpMergeDailyBazi=payload=>mergeDailyBaziPayload(payload);
window.__onecorpAutoRefreshVanceToday=()=>autoRefreshVanceToday();
window.__onecorpMergeAutonomous=(newTasks,newActivities)=>mergeAutonomousData(newTasks,newActivities);
window.__onecorpSyncEvelynLive=()=>syncEvelynLive({autoTradeIfDue:true,silent:true});
window.__onecorpMergePendingPaper=incoming=>{
  if(!incoming||typeof incoming!=="object")return false;
  if(!(Number(incoming.initialCash)>0))return false;
  const curMs=Number(paperPortfolio?.lastRunMs||0);
  const incMs=Number(incoming.lastRunMs||0);
  const curTrades=(paperPortfolio?.trades||[]).length;
  const incTrades=Array.isArray(incoming.trades)?incoming.trades.length:0;
  const curDate=String(paperPortfolio?.lastRunDate||"");
  const incDate=String(incoming.lastRunDate||"");
  if(incMs>curMs||(incMs===curMs&&incTrades>curTrades)||(!curMs&&(!curDate||incDate>=curDate))){
    paperPortfolio=Object.assign(defaultPaperPortfolio(),incoming);
    store.set("paperPortfolio",paperPortfolio);
    updatePaperLiveDom();
    return true;
  }
  return false;
};
window.__onecorpMergePendingHealth=incomingMap=>{
  if(!incomingMap||typeof incomingMap!=="object")return;
  let changed=false;
  for(const [dt,entry] of Object.entries(incomingMap)){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(dt)||!entry||typeof entry!=="object")continue;
    const prev=healthLogs[dt]||{};
    const merged={...prev,date:dt};
    for(const k of ["steps","activeKcal","weightKg","sleepHours","workoutMinutes"]){
      if(entry[k]!==null&&entry[k]!==undefined&&entry[k]!=="")merged[k]=entry[k];
    }
    if(entry.workoutType)merged.workoutType=entry.workoutType;
    if(entry.syncedAt)merged.syncedAt=entry.syncedAt;
    healthLogs[dt]=merged;
    changed=true;
  }
  if(changed)store.set("healthLogs",healthLogs);
};
renderAll();
const qs=new URLSearchParams(location.search),imp=qs.get("import");
if(imp){toolTab="money";showView("tools");addDraft(imp,true);renderAll()}
const splash=$("#splash");
let splashHidden=false;
const hide=()=>{
  if(splashHidden||!splash||!splash.isConnected)return;
  splashHidden=true;
  splash.style.opacity="0";
  setTimeout(()=>{if(splash.isConnected)splash.remove()},580);
};
const prefersReducedMotion=Boolean(window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches);
const splashSeen=sessionStorage.getItem("onecorp_splash_seen")==="1";
if(qs.has("preview")||imp||qs.get("view")||qs.get("tool")||splashSeen||prefersReducedMotion){
  if(splash&&splash.isConnected)splash.remove();
  const pc=byId(qs.get("present"));if(pc)colleagueSheet(pc,qs.get("tab")||"簡報");
  if(qs.get("view"))showView(qs.get("view"));
  if(qs.get("tool")){
    const t=qs.get("tool");
    if(t==="more"||t==="settings")showView("settings");
    else{toolTab=t;renderTools()}
  }
  if(qs.get("task")){const t=tasks.find(x=>x.id==qs.get("task"));if(t)openReport(t,qs.get("rtab")||"簡報")}
  if(qs.get("wsub")){workSub=qs.get("wsub");renderPeople()}
}else if(splash){
  sessionStorage.setItem("onecorp_splash_seen","1");
  /* 等首屏繪製同 Three.js 初始載入完成先正式由第 0 幀播放 4 盞燈 → 開門 → OneCorp 動畫 */
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if(!splash.isConnected)return;
    const startedAt=performance.now();
    let doorDone=false,nameDone=false;
    const maybeFinish=()=>{
      if(!doorDone||!nameDone)return;
      const elapsed=performance.now()-startedAt;
      const extraWait=Math.max(0,2700-elapsed)+750;
      setTimeout(hide,extraWait);
    };
    const doorEl=splash.querySelector(".door i");
    const nameEl=splash.querySelector(".splash-name");
    if(doorEl)doorEl.addEventListener("animationend",()=>{doorDone=true;maybeFinish()},{once:true});
    else doorDone=true;
    if(nameEl)nameEl.addEventListener("animationend",()=>{nameDone=true;maybeFinish()},{once:true});
    else nameDone=true;
    splash.classList.add("splash-play");
    /* 5.2 秒安全保底，確保絕唔會中途截斷動畫 */
    setTimeout(hide,5200);
  }));
}
if("serviceWorker" in navigator&&location.protocol.startsWith("http"))navigator.serviceWorker.register("sw.js").catch(()=>{});
/* 定時推播一律由後台 server.js 執行（包括每日晨早簡報、Claire/Marcus/Ryan 定時提醒、Nathan 實時巴士提醒、行事曆提醒、Evelyn 模擬倉與到價提醒），前端唔再重複偷跑假任務。 */
window.__onecorpHydrateFromCloud=function(cloudData){
  if(!cloudData||typeof cloudData!=="object")return;
  const saveLocal=(k,v)=>{try{localStorage.setItem("onecorp:"+k,JSON.stringify(v))}catch{}};
  if(Array.isArray(cloudData.tasks)){tasks=cloudData.tasks;recoverStuckTasks();saveLocal("tasks",tasks)}
  if(Array.isArray(cloudData.drafts)){drafts=cloudData.drafts;saveLocal("drafts",drafts)}
  if(Array.isArray(cloudData.expenses)){expenses=cloudData.expenses;saveLocal("expenses",expenses)}
  if(Array.isArray(cloudData.watch)){watch=cloudData.watch;saveLocal("watch",watch)}
  if(Array.isArray(cloudData.holdings)){holdings=cloudData.holdings;saveLocal("holdings",holdings)}
  if(cloudData.paperPortfolio&&typeof cloudData.paperPortfolio==="object"&&!Array.isArray(cloudData.paperPortfolio)){paperPortfolio=Object.assign(defaultPaperPortfolio(),cloudData.paperPortfolio);saveLocal("paperPortfolio",paperPortfolio)}
  if(cloudData.baziProfile&&typeof cloudData.baziProfile==="object"&&!Array.isArray(cloudData.baziProfile)){baziProfile=Object.assign(defaultBaziProfile(),cloudData.baziProfile);saveLocal("baziProfile",baziProfile)}
  if(Array.isArray(cloudData.calendar)){calendarEvents=cloudData.calendar;saveLocal("calendar",calendarEvents)}
  if(Array.isArray(cloudData.commuteAlerts)){commuteAlerts=cloudData.commuteAlerts;saveLocal("commuteAlerts",commuteAlerts)}
  if(cloudData.healthLogs&&typeof cloudData.healthLogs==="object"&&!Array.isArray(cloudData.healthLogs)){healthLogs=cloudData.healthLogs;saveLocal("healthLogs",healthLogs)}
  if(cloudData.pushPrefs&&typeof cloudData.pushPrefs==="object"&&!Array.isArray(cloudData.pushPrefs)){pushPrefs=cloudData.pushPrefs;saveLocal("pushPrefs",pushPrefs)}
  if(Array.isArray(cloudData.duties)&&cloudData.duties.length){duties=normalizeDutiesList(cloudData.duties);saveLocal("duties",duties)}
  if(cloudData.fitness&&typeof cloudData.fitness==="object"&&!Array.isArray(cloudData.fitness)){fitness=cloudData.fitness;saveLocal("fitness",fitness)}
  if(Array.isArray(cloudData.episodes)){episodes=cloudData.episodes;saveLocal("episodes",episodes)}
  if(cloudData.memory&&typeof cloudData.memory==="object"&&!Array.isArray(cloudData.memory)){memorySeed=cloudData.memory;saveLocal("memory",memorySeed)}
  if(Array.isArray(cloudData.agentMemories)){agentMemories=cloudData.agentMemories;saveLocal("agentMemories",agentMemories)}
  if(Array.isArray(cloudData.activityFeed)){activityFeed=cloudData.activityFeed;saveLocal("activityFeed",activityFeed)}
  if(typeof cloudData.showPlates==="boolean"){
    saveLocal("showPlates",cloudData.showPlates);
    const box=$("#nameplates"),btn=$("#plateToggle");
    if(box)box.classList.toggle("plates-off",!cloudData.showPlates);
    if(btn)btn.setAttribute("aria-pressed",String(cloudData.showPlates));
  }
  if(cloudData.dutyRan&&typeof cloudData.dutyRan==="object"&&!Array.isArray(cloudData.dutyRan)){saveLocal("dutyRan",cloudData.dutyRan)}
  if(!localStorage.getItem("onecorp:cleanDemoCloudV1")){stripLegacyDemoData(true);try{localStorage.setItem("onecorp:cleanDemoCloudV1","1")}catch{}}
  maybeQueueMonthlySalaryDraft();
  renderAll();
};

/* ---- 私人影院（片目讀取、篩選、中段 1 分鐘 VK 播放、自動跳過、localStorage 記憶） ---- */
const CINEMA_PREVIEW_EXEMPT_AUTH=false; // 已恢復擁有人已驗證帳號鎖定
window.__onecorpCanOpenCinema=()=>CINEMA_PREVIEW_EXEMPT_AUTH||(typeof window.__onecorpIsVerifiedOwner==="function"&&window.__onecorpIsVerifiedOwner());
const CINEMA_FEED_URL="https://lchei0305.github.io/soleplay/data.json";
const CINEMA_OK_KEY="onecorp:cinema:ok",CINEMA_BAD_KEY="onecorp:cinema:bad",CINEMA_BOSS_FAV_KEY="onecorp:cinema:bossfavs";
const VK_ORIGIN_RE=/^https:\/\/([a-z0-9-]+\.)?vk(video)?\.(com|ru)$/i;
let cinCatalog=null,cinOpen=false,cinClosing=false,cinMuted=true,cinMode="staff";
let cinOverlay=null,cin3d=null,cinIframe=null,cinVkOrigin="*",cinScaleObs=null;
let cinClip=null,cinSeg=null,cinStarted=false,cinInited=false,cinAdExtended=false;
let cinPlayStartedAt=0,cinElapsedSec=0,cinSelectedColleague=null,cinSelectedReaction="";
let cinSkipped=0,cinConsecFails=0,cinBatchFails=0;
let cinHandshakeTimer=0,cinWaitTimer=0,cinTickTimer=0,cinSkipTimer=0;
const cinSeenSession=new Set(),cinCreatorFails=new Map(),cinCreatorCooldown=new Map();
let cinBossView="home",cinBossSort="new",cinBossHeroId=null,cinBossSection=null,cinBossHomeScroll=0;
let cinBossQ="",cinBossCatQ="",cinBossTopic="",cinBossRegion="",cinBossCreator="",cinBossPick=null;
let cinBossPager=null,cinBossClip=null,cinBossPlaying=false,cinBossIframe=null,cinBossVkOrigin="*",cinBossHsTimer=0;

function cinLoadSet(key){
  try{const a=JSON.parse(localStorage.getItem(key)||"[]");return new Set(Array.isArray(a)?a.map(String):[])}
  catch{return new Set()}
}
function cinSaveSet(key,set,limit){
  try{localStorage.setItem(key,JSON.stringify(Array.from(set).slice(-limit)))}catch{}
}
const cinOkSet=cinLoadSet(CINEMA_OK_KEY);
const cinBadSet=cinLoadSet(CINEMA_BAD_KEY);
const cinBossFavs=cinLoadSet(CINEMA_BOSS_FAV_KEY);

function cinIsPaidFlag(v){
  if(v===true||v===1)return true;
  if(typeof v==="string"){const s=v.trim().toLowerCase();return s!==""&&s!=="0"&&s!=="false"}
  return Boolean(v);
}
function cinCalcSegment(durationSec){
  const dur=Math.max(0,Math.floor(Number(durationSec)||0));
  if(dur>0&&dur<60)return{start:0,playLen:dur,isMid:false,durationSec:dur};
  const start=Math.max(0,Math.floor(dur/2-30));
  return{start,playLen:60,isMid:true,durationSec:dur};
}
function cinFilterRows(rows){
  if(!Array.isArray(rows))return[];
  const out=[];
  for(const r of rows){
    if(!Array.isArray(r)||r.length<12)continue;
    if(r[8]!=="VKVideo")continue;
    if(r[9]!=="available")continue;
    const oidVid=String(r[10]||"").trim();
    if(!/^-?\d+_\d+$/.test(oidVid))continue;
    if(r[14]==="subscription_required")continue;
    if(cinIsPaidFlag(r[11]))continue;
    const [oid,vid]=oidVid.split("_");
    const dur=Math.max(0,Math.floor(Number(r[5])||0));
    const durLabel=String(r[6]||"")||(dur?`${Math.floor(dur/60)}:${String(dur%60).padStart(2,"0")}`:"未知");
    const coverUrl=String(r[13]||"").trim();
    out.push({
      id:String(r[0]),
      numId:Number(r[0])||0,
      title:String(r[1]||"未命名影片").trim(),
      creator:String(r[2]||"").trim(),
      region:String(r[3]||"").trim(),
      topics:Array.isArray(r[4])?r[4].map(String):[],
      durationSec:dur,
      durationLabel:durLabel,
      date:String(r[12]||""),
      coverUrl:/^https?:\/\//i.test(coverUrl)?coverUrl:"",
      oid,vid
    });
  }
  return out;
}
function cinFmtClock(sec){
  const s=Math.max(0,Math.floor(sec||0));
  return `${String(Math.floor(s/60)).padStart(2,"0")}:${String(s%60).padStart(2,"0")}`;
}
function cinPickNext(catalog){
  if(!catalog||!catalog.length)return null;
  const now=Date.now();
  const isCooled=c=>Boolean(c.creator&&(cinCreatorCooldown.get(c.creator)||0)>now);
  const avail=catalog.filter(c=>!cinBadSet.has(c.id));
  if(!avail.length)return null;
  let pool=avail.filter(c=>!cinSeenSession.has(c.id)&&!isCooled(c));
  if(!pool.length)pool=avail.filter(c=>!cinSeenSession.has(c.id));
  if(!pool.length){cinSeenSession.clear();pool=avail.filter(c=>!isCooled(c))}
  if(!pool.length)pool=avail;

  const pickRand=arr=>arr[Math.floor(Math.random()*arr.length)];
  const okLong=pool.filter(c=>cinOkSet.has(c.id)&&c.durationSec>=600);
  if(okLong.length)return pickRand(okLong);
  const okShort=pool.filter(c=>cinOkSet.has(c.id));
  if(okShort.length)return pickRand(okShort);
  const newLong=pool.filter(c=>c.durationSec>=600);
  if(newLong.length)return pickRand(newLong);
  return pickRand(pool);
}
function cinClearTimers(){
  clearInterval(cinHandshakeTimer);cinHandshakeTimer=0;
  clearTimeout(cinWaitTimer);cinWaitTimer=0;
  clearInterval(cinTickTimer);cinTickTimer=0;
  clearTimeout(cinSkipTimer);cinSkipTimer=0;
}
function cinPostVk(payload){
  if(!cinIframe||!cinIframe.contentWindow)return;
  try{cinIframe.contentWindow.postMessage(payload,cinVkOrigin||"*")}catch{}
}
function cinSetScreenMsg(text,retryLabel,onRetry){
  if(!cinOverlay)return;
  const box=cinOverlay.querySelector("#cinScreenMsg");
  if(!box)return;
  if(!text){box.classList.add("hidden");box.innerHTML="";return}
  box.classList.remove("hidden");
  box.innerHTML=`<span>${esc(text)}</span>${retryLabel?`<button type="button" id="cinRetryBtn">${esc(retryLabel)}</button>`:""}`;
  if(retryLabel&&onRetry){
    const b=box.querySelector("#cinRetryBtn");
    if(b)b.onclick=onRetry;
  }
}
let cinStatusNote="";
function cinSetStatusNote(text){
  cinStatusNote=text||"";
  cinUpdateMeta();
}
function cinUpdateMeta(){
  if(!cinOverlay)return;
  const tEl=cinOverlay.querySelector("#cinMetaTitle");
  const sEl=cinOverlay.querySelector("#cinMetaSub");
  const nEl=cinOverlay.querySelector("#cinMetaNote");
  const dot=cinOverlay.querySelector("#cinLiveDot");
  if(dot)dot.classList.toggle("off",!cinStarted);
  if(!cinClip||!cinSeg){
    if(tEl)tEl.textContent="私人影院準備緊…";
    if(sEl)sEl.textContent="等緊員工入場坐低";
    if(nEl){nEl.textContent=cinStatusNote;nEl.classList.toggle("hidden",!cinStatusNote)}
    return;
  }
  if(tEl)tEl.textContent=cinClip.title;
  const segTag=cinSeg.isMid?`中段精華（1 分鐘）`:"足本播放";
  const prog=cinStarted?` · ${cinFmtClock(cinElapsedSec)} / ${cinFmtClock(cinSeg.playLen)}`:"";
  if(sEl)sEl.textContent=`${segTag} · 原片 ${cinClip.durationLabel}${prog}`;
  if(nEl){nEl.textContent=cinStatusNote;nEl.classList.toggle("hidden",!cinStatusNote)}
  cinUpdateWhoCard();
}
function cinUpdateWhoCard(){
  if(!cinOverlay)return;
  const card=cinOverlay.querySelector("#cinWhoCard");
  if(!card)return;
  if(!cinSelectedColleague){card.classList.add("hidden");return}
  const c=byId(cinSelectedColleague);
  if(!c){card.classList.add("hidden");return}
  const react=cin3d?.getReactionLabel?.(cinSelectedColleague)||cinSelectedReaction||"專心睇緊";
  card.classList.remove("hidden");
  card.querySelector("#cinWhoName").innerHTML=`${esc(c.name)}<span>${esc(c.role)} · ${esc(react)}</span>`;
  card.querySelector("#cinWhoClip").textContent=cinClip?`睇緊：${cinClip.title}`:"等緊開畫…";
  card.querySelector("#cinWhoTime").textContent=cinStarted
    ?`已睇 ${cinFmtClock(cinElapsedSec)}（${cinSeg?.isMid?"中段精華":"足本"}・原片 ${cinClip?.durationLabel||"--"}）`
    :"揀緊可播放片段…";
}
function cinUpdateMuteBtn(){
  if(!cinOverlay)return;
  const b=cinOverlay.querySelector("#cinMuteBtn");
  if(!b)return;
  b.textContent=cinMuted?"開聲":"靜音";
  b.classList.toggle("on",!cinMuted);
}
function cinMarkStarted(){
  if(cinStarted||!cinOpen||cinClosing||cinMode!=="staff")return;
  cinStarted=true;
  cinPlayStartedAt=Date.now();
  cinElapsedSec=0;
  clearTimeout(cinWaitTimer);cinWaitTimer=0;
  cinConsecFails=0;cinBatchFails=0;cinSkipped=0;
  if(cinClip){
    cinOkSet.add(cinClip.id);
    cinSaveSet(CINEMA_OK_KEY,cinOkSet,300);
    if(cinClip.creator)cinCreatorFails.set(cinClip.creator,0);
  }
  cinSetScreenMsg("");
  cinSetStatusNote("");
  cin3d?.setPlaying?.(true);
  cinUpdateMeta();
  clearInterval(cinTickTimer);
  cinTickTimer=setInterval(()=>{
    if(!cinOpen||cinClosing||cinMode!=="staff"||!cinStarted||!cinSeg)return;
    cinElapsedSec=Math.floor((Date.now()-cinPlayStartedAt)/1000);
    cinUpdateMeta();
    if(cinElapsedSec>=cinSeg.playLen){
      cinPlayNext(false);
    }
  },1000);
}
function cinHandleFailure(reason){
  if(!cinOpen||cinClosing||cinMode!=="staff")return;
  cinClearTimers();
  cin3d?.setPlaying?.(false);
  if(cinClip){
    cinBadSet.add(cinClip.id);
    cinSaveSet(CINEMA_BAD_KEY,cinBadSet,800);
    if(cinClip.creator){
      const n=(cinCreatorFails.get(cinClip.creator)||0)+1;
      cinCreatorFails.set(cinClip.creator,n);
      if(n>=2){
        cinCreatorCooldown.set(cinClip.creator,Date.now()+10*60*1000);
        cinCreatorFails.set(cinClip.creator,0);
      }
    }
  }
  cinSkipped++;cinConsecFails++;cinBatchFails++;
  if(cinBatchFails>=12){
    cinSetStatusNote("");
    cinSetScreenMsg(`暫時連續 ${cinBatchFails} 套未能播放（可能網絡或來源限制）`,"再試下一套",()=>{
      cinBatchFails=0;cinPlayNext(false);
    });
    return;
  }
  cinSetStatusNote(`揀緊播得到嘅片…已自動跳過 ${cinSkipped} 套`);
  cinSkipTimer=setTimeout(()=>{if(cinOpen&&!cinClosing&&cinMode==="staff")cinPlayNext(false)},380);
}
function cinOnVkMessage(e){
  if(!cinOpen||cinClosing)return;
  if(!VK_ORIGIN_RE.test(String(e.origin||"")))return;
  if(cinMode==="boss"&&cinBossIframe&&e.source===cinBossIframe.contentWindow){
    cinBossVkOrigin=e.origin;
    let d=e.data;
    if(typeof d==="string"){try{d=JSON.parse(d)}catch{return}}
    if(!d||typeof d!=="object")return;
    const send=p=>{try{cinBossIframe?.contentWindow?.postMessage(p,cinBossVkOrigin||"*")}catch{}};
    if(d.event==="inited"){
      clearInterval(cinBossHsTimer);cinBossHsTimer=0;
      send({method:"unmute"});send({method:"set_volume",volume:1});send({method:"play"});
    }else if(d.event==="autoplaySoundProhibited"){
      send({method:"mute"});send({method:"play"});
    }
    return;
  }
  if(cinMode!=="staff"||!cinIframe||e.source!==cinIframe.contentWindow)return;
  cinVkOrigin=e.origin;
  let data=e.data;
  if(typeof data==="string"){try{data=JSON.parse(data)}catch{return}}
  if(!data||typeof data!=="object")return;
  const ev=data.event;
  if(ev==="inited"){
    cinInited=true;
    clearInterval(cinHandshakeTimer);cinHandshakeTimer=0;
    if(cinSeg&&cinSeg.start>0)cinPostVk({method:"seek",time:cinSeg.start});
    cinPostVk({method:cinMuted?"mute":"unmute"});
    if(!cinMuted)cinPostVk({method:"set_volume",volume:1});
    cinPostVk({method:"play"});
    return;
  }
  if(ev==="started"||ev==="resumed"){
    cinMarkStarted();return;
  }
  if(ev==="timeupdate"){
    const cur=Number(data.time)||0;
    if(!cinStarted&&cur>0.2)cinMarkStarted();
    if(cinStarted&&cinSeg){
      const rel=Math.max(0,cur-cinSeg.start);
      if(rel>cinElapsedSec&&rel<=cinSeg.playLen+2)cinElapsedSec=Math.floor(rel);
      if(cur>=cinSeg.start+cinSeg.playLen-0.35){cinPlayNext(false);return}
      cinUpdateMeta();
    }
    return;
  }
  if(ev==="adStarted"){
    if(!cinAdExtended&&!cinStarted){
      cinAdExtended=true;
      clearTimeout(cinWaitTimer);
      cinWaitTimer=setTimeout(()=>{if(!cinStarted)cinHandleFailure("ad_timeout")},15000);
    }
    return;
  }
  if(ev==="autoplaySoundProhibited"){
    cinMuted=true;
    cinUpdateMuteBtn();
    cinPostVk({method:"mute"});
    cinPostVk({method:"play"});
    return;
  }
  if(ev==="ended"){cinPlayNext(false);return}
  if(ev==="error"){cinHandleFailure("vk_error")}
}
function cinSyncScreenScale(){
  if(!cinOverlay)return;
  const wrap=cinOverlay.querySelector(".cin-screen-wrap");
  const host=cinOverlay.querySelector("#cinFrameHost");
  if(!wrap||!host)return;
  const w=wrap.clientWidth;
  if(w>0)host.style.transform=`scale(${Math.max(0.2,w/480)})`;
}
const CIN_T2S={};
"產产麼么撓挠癢痒腳脚絲丝襪袜創创視视頻频國国愛爱歡欢樂乐長长雙双邊边這这裡里們们個个為为與与學学體体驗验觀观覽览點点擊击開开關关閉闭選选擇择篩筛類类別别區区歐欧亞亚臺台灣湾廣广東东話话語语讀读寫写聽听說说講讲誰谁時时間间還还過过進进遠远運运動动靜静熱热涼凉溫温濕湿乾干淨净髒脏亂乱齊齐滿满實实虛虚強强輕轻舊旧後后內内頭头臉脸齒齿頸颈膚肤髮发鬚须淚泪腦脑臟脏腸肠腎肾綁绑縛缚壓压擠挤親亲顫颤掙挣褲裤圍围領领帶带鈕钮鏈链紅红綠绿藍蓝黃黄顏颜沒没會会認认識识記记覺觉討讨厭厌讓让給给幫帮請请謝谢問问尋寻錄录製制眾众訂订閱阅員员費费錢钱買买賣卖場场門门燈灯聲声韓韩慶庆漢汉蘇苏繩绳藝艺庫库麗丽純纯軟软緊紧鬆松彈弹極极級级絕绝對对裝装攝摄師师現现號号鐘钟兩两幾几萊莱葉叶難难".replace(/../g,p=>{CIN_T2S[p[0]]=p[1]});
function cinNormSearch(s){return String(s||"").toLowerCase().replace(/./g,c=>CIN_T2S[c]||c)}
function cinBossIsShort(v){return v.durationSec>0&&v.durationSec<180}
function cinBossShuffle(a){for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function cinBossSortList(list){
  const a=[...list];
  if(cinBossSort==="random")return cinBossShuffle(a);
  const dt=v=>Date.parse(v.date||"")||0;
  if(cinBossSort==="new")a.sort((x,y)=>dt(y)-dt(x)||y.numId-x.numId);
  else if(cinBossSort==="old")a.sort((x,y)=>dt(x)-dt(y)||x.numId-y.numId);
  else if(cinBossSort==="long")a.sort((x,y)=>y.durationSec-x.durationSec);
  else if(cinBossSort==="short")a.sort((x,y)=>x.durationSec-y.durationSec);
  return a;
}
function cinBossSortRowHtml(){
  const opts=[["new","最新 → 最舊"],["old","最舊 → 最新"],["long","最長 → 最短"],["short","最短 → 最長"],["random","隨機"]];
  return `<div class="sp-sortrow"><label>排序</label><select id="cinBossSortSel">${opts.map(o=>`<option value="${o[0]}"${cinBossSort===o[0]?" selected":""}>${o[1]}</option>`).join("")}</select><button type="button" id="cinBossShuffleBtn" class="sp-shufflebtn" aria-label="隨機排序">${uiIcon("shuffle")}</button></div>`;
}
function cinBossCardHtml(v){
  return `<article class="sp-card" data-vid="${esc(v.id)}"><div class="sp-cover">${v.coverUrl?`<img src="${esc(v.coverUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`:uiIcon("film")}<i>${esc(v.durationLabel)}</i></div><p>${esc(v.title)}</p><small>${v.creator?`<button type="button" class="sp-creatorlink" data-c="${esc(v.creator)}">${esc(v.creator)}</button> · `:""}${esc(v.region||"VKVideo")}</small></article>`;
}
function cinBossRowHtml(title,list,more){
  if(!list.length)return "";
  const items=[...list].sort((a,b)=>b.numId-a.numId).slice(0,30);
  return `<div class="sp-rowhead"><h2>${esc(title)}</h2><button type="button" class="sp-morebtn" aria-label="查看更多 ${esc(title)}" data-stitle="${esc(title)}" data-stopic="${esc(more[0]||"")}" data-sregion="${esc(more[1]||"")}">›</button></div><div class="sp-row">${items.map(cinBossCardHtml).join("")}</div>`;
}
function cinUnloadBossFrame(){
  clearInterval(cinBossHsTimer);cinBossHsTimer=0;
  if(cinBossIframe){
    try{cinBossIframe.contentWindow?.postMessage({method:"pause"},cinBossVkOrigin||"*");cinBossIframe.src="about:blank"}catch{}
    cinBossIframe.remove();cinBossIframe=null;
  }
  cinBossPlaying=false;
}
function cinBossCloseDetail(){
  cinUnloadBossFrame();
  cinBossClip=null;
  const d=cinOverlay?.querySelector("#cinBossDetail");
  if(d){d.classList.add("hidden");d.innerHTML=""}
}
function cinBossStartPlay(clip){
  const stage=cinOverlay?.querySelector("#cinBossStage");
  if(!stage||!clip)return;
  cinUnloadBossFrame();
  cinBossPlaying=true;cinBossVkOrigin="*";
  stage.innerHTML="";
  const f=document.createElement("iframe");
  f.setAttribute("allow","autoplay; encrypted-media; fullscreen; picture-in-picture");
  f.setAttribute("allowfullscreen","");
  f.title="老闆影院播放器";
  cinBossIframe=f;
  let retries=0;
  f.onload=()=>{
    if(f!==cinBossIframe||!cinOpen||cinClosing||cinMode!=="boss")return;
    try{f.contentWindow?.postMessage({method:"init"},"*")}catch{}
    clearInterval(cinBossHsTimer);
    cinBossHsTimer=setInterval(()=>{
      if(f!==cinBossIframe||!cinOpen||cinClosing||cinMode!=="boss"||retries>=3){
        clearInterval(cinBossHsTimer);cinBossHsTimer=0;return;
      }
      retries++;
      try{f.contentWindow?.postMessage({method:"init"},"*")}catch{}
    },1200);
  };
  f.src=`https://vk.com/video_ext.php?oid=${encodeURIComponent(clip.oid)}&id=${encodeURIComponent(clip.vid)}&hd=2&autoplay=1&mute=0&js_api=1`;
  stage.appendChild(f);
  const actBtn=cinOverlay?.querySelector("#cinBossActPlay");
  if(actBtn)actBtn.textContent="↻ 重新載入播放";
}
function cinBossOpenDetail(id){
  const v=(cinCatalog||[]).find(x=>x.id===String(id));
  const d=cinOverlay?.querySelector("#cinBossDetail");
  if(!v||!d)return;
  cinUnloadBossFrame();
  cinBossClip=v;
  d.classList.remove("hidden");
  d.scrollTop=0;
  const isFav=cinBossFavs.has(v.id);
  d.innerHTML=`
    <div class="sp-detailbar">
      <button type="button" id="cinBossDetBack" class="sp-backbtn">← 返回</button>
      <b>老闆影院</b>
    </div>
    <div class="sp-stage" id="cinBossStage">
      ${v.coverUrl?`<img class="poster" src="${esc(v.coverUrl)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">`:""}
      <button type="button" id="cinBossStagePlay" class="sp-btn" style="position:relative;z-index:2">${uiIcon("play","ui-ic-inline")}播放</button>
    </div>
    <h1>${esc(v.title)}</h1>
    <p class="sp-meta">${v.creator?`<button type="button" class="sp-creatorlink" data-c="${esc(v.creator)}">${esc(v.creator)}</button> · `:""}${esc(v.region||"未分類")} · ${esc(v.durationLabel)} · VKVideo</p>
    <div class="sp-chips">${v.topics.map(t=>`<span class="sp-chip">${esc(t)}</span>`).join("")}</div>
    <div class="sp-actions">
      <button type="button" id="cinBossActPlay" class="sp-btn">${uiIcon("play","ui-ic-inline")}播放</button>
      <button type="button" id="cinBossFavBtn" class="sp-btn2">${isFav?`${uiIcon("heartFill","ui-ic-inline")}已收藏`:`${uiIcon("heart","ui-ic-inline")}收藏`}</button>
      ${v.creator?`<button type="button" id="cinBossAllCBtn" class="sp-btn2">睇晒 ${esc(v.creator)} 嘅片 ›</button>`:""}
    </div>
    <p class="sp-note">全程喺影院內直接播放，唔會跳出外部網站或留低瀏覽器紀錄。</p>`;
  d.querySelector("#cinBossDetBack").onclick=()=>cinBossCloseDetail();
  d.querySelector("#cinBossStagePlay").onclick=()=>cinBossStartPlay(v);
  d.querySelector("#cinBossActPlay").onclick=()=>cinBossStartPlay(v);
  d.querySelector("#cinBossFavBtn").onclick=()=>{
    if(cinBossFavs.has(v.id))cinBossFavs.delete(v.id);else cinBossFavs.add(v.id);
    cinSaveSet(CINEMA_BOSS_FAV_KEY,cinBossFavs,500);
    const b=d.querySelector("#cinBossFavBtn");
    if(b)b.innerHTML=cinBossFavs.has(v.id)?`${uiIcon("heartFill","ui-ic-inline")}已收藏`:`${uiIcon("heart","ui-ic-inline")}收藏`;
    if(cinBossView==="fav")cinRenderBoss(true);
  };
  const goCreator=name=>{
    cinBossCloseDetail();
    cinBossPick=name;cinBossSection=null;cinBossView="cats";cinBossCreator="";
    cinRenderBoss(false);
  };
  d.querySelectorAll(".sp-creatorlink").forEach(b=>b.onclick=()=>goCreator(b.dataset.c));
  const ac=d.querySelector("#cinBossAllCBtn");
  if(ac)ac.onclick=()=>goCreator(v.creator);
}
function cinBossBindCards(container){
  if(!container)return;
  container.querySelectorAll(".sp-card").forEach(el=>{
    el.onclick=()=>cinBossOpenDetail(el.dataset.vid);
  });
  container.querySelectorAll(".sp-creatorlink").forEach(btn=>{
    btn.onclick=e=>{
      e.stopPropagation();
      cinBossPick=btn.dataset.c;cinBossSection=null;cinBossView="cats";cinBossCreator="";
      cinRenderBoss(false);
    };
  });
}
function cinBossRenderList(list,prefix){
  const res=cinOverlay?.querySelector("#cinBossRes");
  if(!res)return;
  cinBossPager={list,prefix:prefix||"",shown:Math.min(120,list.length)};
  if(!list.length){
    res.innerHTML=`<p class="sp-note" style="padding:28px 0;text-align:center">冇符合嘅影片。試下改片名關鍵字，或者清除搜尋／篩選。</p>`;
    return;
  }
  const updateNote=()=>{
    const n=res.querySelector("#cinBossListNote"),b=res.querySelector("#cinBossMoreBtn");
    if(!n||!cinBossPager)return;
    const total=cinBossPager.list.length;
    n.textContent=(cinBossPager.prefix?cinBossPager.prefix+" · ":"")+total+" 條"+(cinBossPager.shown<total?`（已顯示 ${cinBossPager.shown} 條）`:"");
    if(b)b.style.display=cinBossPager.shown<total?"block":"none";
  };
  res.innerHTML=`<p class="sp-note" id="cinBossListNote"></p><div class="sp-grid" id="cinBossGrid">${list.slice(0,cinBossPager.shown).map(cinBossCardHtml).join("")}</div><button type="button" class="sp-loadmore" id="cinBossMoreBtn">載入更多</button>`;
  cinBossBindCards(res.querySelector("#cinBossGrid"));
  updateNote();
  const moreBtn=res.querySelector("#cinBossMoreBtn");
  if(moreBtn)moreBtn.onclick=()=>{
    if(!cinBossPager||cinBossPager.shown>=cinBossPager.list.length)return;
    const g=res.querySelector("#cinBossGrid");
    const next=cinBossPager.list.slice(cinBossPager.shown,cinBossPager.shown+120);
    cinBossPager.shown+=next.length;
    const tmp=document.createElement("div");
    tmp.innerHTML=next.map(cinBossCardHtml).join("");
    while(tmp.firstChild)g.appendChild(tmp.firstChild);
    cinBossBindCards(g);
    updateNote();
  };
}
function cinBossBindSort(onChange){
  const sel=cinOverlay?.querySelector("#cinBossSortSel");
  const sh=cinOverlay?.querySelector("#cinBossShuffleBtn");
  if(sel)sel.onchange=()=>{cinBossSort=sel.value;onChange()};
  if(sh)sh.onclick=()=>{cinBossSort="random";if(sel)sel.value="random";onChange()};
}
function cinBossDoSearch(){
  const inp=cinOverlay?.querySelector("#cinBossQ");
  cinBossQ=inp?inp.value:cinBossQ;
  const rawq=cinBossQ.trim(),q=cinNormSearch(rawq);
  const V=cinCatalog||[];
  const list=q?V.filter(v=>cinNormSearch(`${v.title} ${v.creator} ${v.region} ${v.topics.join(" ")}`).includes(q)):V.slice();
  cinBossRenderList(cinBossSortList(list),rawq?`搜尋「${rawq}」`:"");
}
function cinBossDoFilter(){
  const tEl=cinOverlay?.querySelector("#cinBossFTopic");
  const rEl=cinOverlay?.querySelector("#cinBossFRegion");
  const cEl=cinOverlay?.querySelector("#cinBossFCreator");
  const qEl=cinOverlay?.querySelector("#cinBossCatQ");
  if(tEl)cinBossTopic=tEl.value;
  if(rEl)cinBossRegion=rEl.value;
  if(cEl)cinBossCreator=cEl.value;
  if(qEl)cinBossCatQ=qEl.value;
  const rawq=cinBossCatQ.trim(),q=cinNormSearch(rawq);
  const clr=cinOverlay?.querySelector("#cinBossCatClr");
  if(clr)clr.style.display=q?"block":"none";
  const V=cinCatalog||[];
  const list=V.filter(v=>
    (!cinBossPick||v.creator===cinBossPick)&&
    (!cinBossTopic||(cinBossTopic==="__short"?cinBossIsShort(v):v.topics.includes(cinBossTopic)))&&
    (!cinBossRegion||v.region===cinBossRegion)&&
    (!cinBossCreator||v.creator===cinBossCreator)&&
    (!q||cinNormSearch(`${v.title} ${v.creator}`).includes(q))
  );
  const pb=cinOverlay?.querySelector("#cinBossPickBar");
  if(pb){
    pb.innerHTML=cinBossPick?`<div class="sp-pickbar"><span>創作者：<b>${esc(cinBossPick)}</b></span><button type="button" id="cinBossClearPick">✕ 清除</button></div>`:"";
    const cp=pb.querySelector("#cinBossClearPick");
    if(cp)cp.onclick=()=>{cinBossPick=null;cinBossDoFilter()};
  }
  cinBossRenderList(cinBossSortList(list),rawq?`搜尋「${rawq}」`:"");
}
function cinRenderBoss(keepScroll){
  const body=cinOverlay?.querySelector("#cinBossBody");
  if(!body)return;
  cinOverlay.querySelectorAll(".cin-boss-nav button").forEach(b=>{
    b.classList.toggle("on",b.dataset.bv===(cinBossView==="section"?"home":cinBossView));
  });
  const V=cinCatalog||[];
  if(!V.length){
    body.innerHTML=`<p class="sp-note" style="text-align:center;padding:38px 16px">讀取緊片目…</p>`;
    return;
  }
  if(cinBossView==="home"){
    const heroPool=V.filter(v=>v.coverUrl);
    const hero=V.find(v=>v.id===cinBossHeroId)||heroPool[Math.floor(Math.random()*heroPool.length)]||V[0];
    cinBossHeroId=hero.id;
    body.innerHTML=`
      <section class="sp-hero">
        ${hero.coverUrl?`<img class="bg" src="${esc(hero.coverUrl)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()"><div class="shade"></div>`:""}
        <span class="sp-tag">推介</span>
        <h1>${esc(hero.title)}</h1>
        <p class="sp-note">${esc(hero.creator||"精選")} · ${esc(hero.durationLabel)}</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px">
          <button type="button" id="cinBossHeroOpen" class="sp-btn">${uiIcon("play","ui-ic-inline")}詳情／播放</button>
          <button type="button" id="cinBossHeroShuf" class="sp-btn2">${uiIcon("shuffle","ui-ic-inline")}換一條</button>
        </div>
      </section>
      ${cinBossRowHtml("最新加入",V,["__latest",""])}
      ${cinBossRowHtml("短片專區（3分鐘內）",V.filter(cinBossIsShort),["__short",""])}
      ${cinBossRowHtml("Tickling Feet",V.filter(v=>v.topics.includes("Tickling Feet")),["Tickling Feet",""])}
      ${cinBossRowHtml("Tickle Feet",V.filter(v=>v.topics.includes("Tickle Feet")),["Tickle Feet",""])}
      ${cinBossRowHtml("Tickle Audition",V.filter(v=>v.topics.includes("Tickle Audition")),["Tickle Audition",""])}
      ${cinBossRowHtml("Tickle Interview",V.filter(v=>v.topics.includes("Tickle Interview")),["Tickle Interview",""])}
      ${cinBossRowHtml("Tickle Orgasm",V.filter(v=>v.topics.includes("Tickle Orgasm")),["Tickle Orgasm",""])}
      ${cinBossRowHtml("Nipple Tickle",V.filter(v=>v.topics.includes("Nipple Tickle")),["Nipple Tickle",""])}
      ${cinBossRowHtml("中國",V.filter(v=>v.region==="中國"),["","中國"])}
      ${cinBossRowHtml("日本",V.filter(v=>v.region==="日本"),["","日本"])}
      ${cinBossRowHtml("歐美",V.filter(v=>v.region==="歐美"),["","歐美"])}
      <p class="sp-note sp-pad" style="margin-top:18px">全部片目已篩選為可內嵌公開預覽／免費影片；全程影院內播放，唔會跳去外部網站或留低瀏覽紀錄。</p>`;
    body.querySelector("#cinBossHeroOpen").onclick=()=>cinBossOpenDetail(hero.id);
    body.querySelector("#cinBossHeroShuf").onclick=()=>{
      const pool=V.filter(v=>v.coverUrl&&v.id!==cinBossHeroId);
      if(pool.length)cinBossHeroId=pool[Math.floor(Math.random()*pool.length)].id;
      cinRenderBoss(true);
    };
    body.querySelectorAll(".sp-morebtn").forEach(btn=>btn.onclick=()=>{
      cinBossHomeScroll=body.scrollTop;
      cinBossSection={title:btn.dataset.stitle,topic:btn.dataset.stopic||"",region:btn.dataset.sregion||""};
      cinBossView="section";
      cinRenderBoss(false);
    });
    cinBossBindCards(body);
  }else if(cinBossView==="section"&&cinBossSection){
    body.innerHTML=`
      <div class="sp-sectionbar">
        <button type="button" id="cinBossSecBack" class="sp-backbtn">← 返回</button>
        <b>${esc(cinBossSection.title)}</b>
      </div>
      <div class="sp-pad">${cinBossSortRowHtml()}<div id="cinBossRes"></div></div>`;
    body.querySelector("#cinBossSecBack").onclick=()=>{
      cinBossSection=null;cinBossView="home";cinRenderBoss(true);
      requestAnimationFrame(()=>{body.scrollTop=cinBossHomeScroll});
    };
    const renderSec=()=>{
      const t=cinBossSection.topic,r=cinBossSection.region;
      let list;
      if(t==="__latest"){
        list=[...V];
        if(cinBossSort==="new")list.sort((x,y)=>y.numId-x.numId);
        else if(cinBossSort==="old")list.sort((x,y)=>x.numId-y.numId);
        else if(cinBossSort==="long")list.sort((x,y)=>y.durationSec-x.durationSec);
        else if(cinBossSort==="short")list.sort((x,y)=>x.durationSec-y.durationSec);
        else cinBossShuffle(list);
      }else{
        list=cinBossSortList(V.filter(v=>(!t||(t==="__short"?cinBossIsShort(v):v.topics.includes(t)))&&(!r||v.region===r)));
      }
      cinBossRenderList(list,"");
    };
    cinBossBindSort(renderSec);
    renderSec();
  }else if(cinBossView==="search"){
    body.innerHTML=`
      <div class="sp-pad">
        <h2 class="sp-h2" style="margin-left:0">搜尋</h2>
        <div class="sp-searchbar"><span class="mag">${uiIcon("search")}</span><input id="cinBossQ" type="search" value="${esc(cinBossQ)}" placeholder="片名、創作者、分類…"></div>
        ${cinBossSortRowHtml()}
        <div id="cinBossRes" style="margin-top:14px"></div>
      </div>`;
    body.querySelector("#cinBossQ").oninput=cinBossDoSearch;
    cinBossBindSort(cinBossDoSearch);
    cinBossDoSearch();
  }else if(cinBossView==="cats"){
    const creators=[...new Set(V.map(v=>v.creator).filter(Boolean))].sort();
    const topics=["Tickle","Tickling","Tickling Feet","Tickle Feet","Tickle Audition","Tickle Interview","Tickle Orgasm","Nipple Tickle"];
    const regions=["歐美","日本","中國","其他","未分類"];
    body.innerHTML=`
      <div class="sp-pad">
        <h2 class="sp-h2" style="margin-left:0">分類</h2>
        <div class="sp-searchbar">
          <span class="mag">${uiIcon("search")}</span>
          <input id="cinBossCatQ" type="search" value="${esc(cinBossCatQ)}" placeholder="喺目前分類入面搜尋片名…">
          <button type="button" class="clr" id="cinBossCatClr" aria-label="清除搜尋">✕</button>
        </div>
        <div class="sp-filters">
          <select id="cinBossFTopic"><option value="">全部主題</option>${topics.map(t=>`<option value="${esc(t)}"${cinBossTopic===t?" selected":""}>${esc(t)}</option>`).join("")}<option value="__short"${cinBossTopic==="__short"?" selected":""}>短片（3分鐘內）</option></select>
          <select id="cinBossFRegion"><option value="">全部地區</option>${regions.map(r=>`<option value="${esc(r)}"${cinBossRegion===r?" selected":""}>${esc(r)}</option>`).join("")}</select>
          <select id="cinBossFCreator" style="grid-column:1/-1"><option value="">全部創作者</option>${creators.map(c=>`<option value="${esc(c)}"${cinBossCreator===c?" selected":""}>${esc(c)}</option>`).join("")}</select>
        </div>
        ${cinBossSortRowHtml()}
        <div id="cinBossPickBar"></div>
        <div id="cinBossRes"></div>
      </div>`;
    body.querySelector("#cinBossCatQ").oninput=cinBossDoFilter;
    body.querySelector("#cinBossCatClr").onclick=()=>{const i=body.querySelector("#cinBossCatQ");if(i){i.value="";cinBossDoFilter();i.focus()}};
    body.querySelector("#cinBossFTopic").onchange=cinBossDoFilter;
    body.querySelector("#cinBossFRegion").onchange=cinBossDoFilter;
    body.querySelector("#cinBossFCreator").onchange=()=>{cinBossPick=null;cinBossDoFilter()};
    cinBossBindSort(cinBossDoFilter);
    cinBossDoFilter();
  }else{
    body.innerHTML=`<h2 class="sp-h2">我的收藏</h2><div class="sp-pad">${cinBossSortRowHtml()}<div id="cinBossRes"></div></div>`;
    const renderFav=()=>{
      const list=cinBossSortList(V.filter(v=>cinBossFavs.has(v.id)));
      if(list.length)cinBossRenderList(list,"");
      else{const r=body.querySelector("#cinBossRes");if(r)r.innerHTML=`<p class="sp-note" style="padding:18px 0">未有收藏。收藏只存喺呢部裝置。</p>`}
    };
    cinBossBindSort(renderFav);
    renderFav();
  }
  if(!keepScroll)body.scrollTop=0;
}
async function cinEnsureBossCatalog(){
  if(cinCatalog&&cinCatalog.length){cinRenderBoss(false);return}
  cinRenderBoss(false);
  try{
    const res=await fetch(CINEMA_FEED_URL,{cache:"no-store"});
    if(!res.ok)throw new Error(`HTTP ${res.status}`);
    const raw=await res.json();
    const rows=Array.isArray(raw)?raw:(raw?.rows||raw?.items||[]);
    const list=cinFilterRows(rows);
    if(!list.length)throw new Error("暫時冇可播片目");
    cinCatalog=list;
    if(cinOpen&&!cinClosing&&cinMode==="boss")cinRenderBoss(false);
  }catch(err){
    const body=cinOverlay?.querySelector("#cinBossBody");
    if(body&&cinMode==="boss"){
      body.innerHTML=`<div style="text-align:center;padding:38px 16px"><p class="sp-note">片目載入失敗（${esc(err.message||"網絡錯誤")}）</p><button type="button" id="cinBossRetry" class="sp-backbtn" style="margin-top:12px">重試</button></div>`;
      const rb=body.querySelector("#cinBossRetry");
      if(rb)rb.onclick=()=>cinEnsureBossCatalog();
    }
  }
}
function cinSwitchMode(mode){
  if(!cinOpen||cinClosing||cinMode===mode)return;
  cinMode=mode;
  const bossView=cinOverlay?.querySelector("#cinBossView");
  if(mode==="boss"){
    cinStopVideoImmediately();
    if(bossView)bossView.classList.remove("hidden");
    cinEnsureBossCatalog();
  }else{
    cinUnloadBossFrame();
    if(bossView)bossView.classList.add("hidden");
    cinOverlay?.querySelector(".cin-screen-wrap")?.classList.remove("blackout");
    cinSyncScreenScale();
    cinLoadCatalogAndPlay(false);
  }
}
function cinPlayNext(manualReset){
  if(!cinOpen||cinClosing||cinMode!=="staff")return;
  cinClearTimers();
  if(manualReset){cinSkipped=0;cinConsecFails=0;cinBatchFails=0}
  const clip=cinPickNext(cinCatalog);
  if(!clip){
    cinClip=null;cinSeg=null;cinStarted=false;
    cin3d?.setPlaying?.(false);
    cinUpdateMeta();
    cinSetScreenMsg("暫時冇剩餘可播放片段。","重新載入片目",()=>cinLoadCatalogAndPlay(true));
    return;
  }
  cinSeenSession.add(clip.id);
  cinClip=clip;
  cinSeg=cinCalcSegment(clip.durationSec);
  cinStarted=false;cinInited=false;cinAdExtended=false;cinElapsedSec=0;cinVkOrigin="*";
  cin3d?.setPlaying?.(false);
  cinSetScreenMsg("");
  cinSetStatusNote(cinSkipped>0?`揀緊播得到嘅片…已自動跳過 ${cinSkipped} 套`:"載入緊影片…");

  const host=cinOverlay?.querySelector("#cinFrameHost");
  if(!host)return;
  cinSyncScreenScale();
  host.innerHTML="";
  const f=document.createElement("iframe");
  f.className="cin-frame";
  f.style.opacity="0";
  f.style.transition="opacity .25s ease";
  f.setAttribute("allow","autoplay; encrypted-media; picture-in-picture");
  f.title="私人影院銀幕";
  cinIframe=f;
  let retries=0;
  f.onload=()=>{
    if(f!==cinIframe||!cinOpen||cinClosing||cinMode!=="staff")return;
    f.style.opacity="1";
    cinSetScreenMsg("");
    cin3d?.setPlaying?.(true);
    cinPostVk({method:"init"});
    clearInterval(cinHandshakeTimer);
    cinHandshakeTimer=setInterval(()=>{
      if(f!==cinIframe||!cinOpen||cinClosing||cinMode!=="staff"||cinInited||retries>=3){
        clearInterval(cinHandshakeTimer);cinHandshakeTimer=0;return;
      }
      retries++;
      cinPostVk({method:"init"});
    },1200);
  };
  f.src=`https://vk.com/video_ext.php?oid=${encodeURIComponent(clip.oid)}&id=${encodeURIComponent(clip.vid)}&hd=2&autoplay=1&mute=${cinMuted?1:0}&js_api=1&t=${cinSeg.start}`;
  host.appendChild(f);

  const waitMs=cinConsecFails===0?7500:(cinConsecFails===1?6200:4800);
  cinWaitTimer=setTimeout(()=>{
    if(f===cinIframe&&!cinStarted&&cinOpen&&!cinClosing&&cinMode==="staff")cinHandleFailure("start_timeout");
  },waitMs);
}
async function cinLoadCatalogAndPlay(forceReload){
  if(!cinOpen||cinClosing||cinMode!=="staff")return;
  if(cinCatalog&&cinCatalog.length&&!forceReload){cinPlayNext(true);return}
  cinSetScreenMsg("讀取緊片目…");
  try{
    const res=await fetch(CINEMA_FEED_URL,{cache:"no-store"});
    if(!res.ok)throw new Error(`HTTP ${res.status}`);
    const raw=await res.json();
    const rows=Array.isArray(raw)?raw:(raw?.rows||raw?.items||[]);
    const list=cinFilterRows(rows);
    if(!list.length)throw new Error("片目入面暫時冇符合條件嘅可嵌入片段");
    cinCatalog=list;
    if(cinOpen&&!cinClosing&&cinMode==="staff")cinPlayNext(true);
  }catch(err){
    if(!cinOpen||cinClosing||cinMode!=="staff")return;
    cinSetScreenMsg(`片目載入失敗（${err.message||"網絡錯誤"}）`,"重試",()=>cinLoadCatalogAndPlay(true));
  }
}
function cinStopVideoImmediately(){
  cinClearTimers();
  cinStarted=false;cinInited=false;
  if(cinIframe){
    try{cinPostVk({method:"pause"});cinIframe.src="about:blank"}catch{}
    cinIframe.remove();cinIframe=null;
  }
  const host=cinOverlay?.querySelector("#cinFrameHost");
  if(host)host.innerHTML="";
  cinOverlay?.querySelector(".cin-screen-wrap")?.classList.add("blackout");
  cinSetScreenMsg("");
  cinSetStatusNote("");
  cin3d?.setPlaying?.(false);
}
function closePrivateCinema(immediate){
  if(!cinOpen)return;
  cinClosing=true;
  cinUnloadBossFrame();
  cinOverlay?.querySelector("#cinBossView")?.classList.add("hidden");
  cinStopVideoImmediately();
  if(cinScaleObs){try{cinScaleObs.disconnect()}catch{}cinScaleObs=null}
  window.removeEventListener("resize",cinSyncScreenScale);
  window.removeEventListener("message",cinOnVkMessage);
  const cleanup=()=>{
    if(cinOverlay){cinOverlay.remove();cinOverlay=null}
    cin3d=null;cinOpen=false;cinClosing=false;cinMode="staff";cinBossClip=null;cinBossView="home";cinBossSection=null;cinBossPick=null;cinBossQ="";cinBossCatQ="";cinBossTopic="";cinBossRegion="";cinBossCreator="";cinSelectedColleague=null;cinClip=null;cinSeg=null;
  };
  if(immediate||!window.OneCorp3D){
    if(window.OneCorp3D)OneCorp3D.closeCinema(true);
    cleanup();
  }else{
    cinSetScreenMsg("散場，員工行緊返辦公室…");
    OneCorp3D.closeCinema(false,cleanup);
  }
}
function openPrivateCinema(opts){
  if(cinOpen||cinClosing)return;
  if(typeof window.__onecorpCanOpenCinema!=="function"||!window.__onecorpCanOpenCinema())return;
  if(!window.OneCorp3D||typeof OneCorp3D.openCinema!=="function")return;
  cinOpen=true;cinClosing=false;cinMuted=true;cinMode="staff";cinBossClip=null;
  cinSkipped=0;cinConsecFails=0;cinBatchFails=0;cinSelectedColleague=null;

  const ov=document.createElement("div");
  ov.id="cinemaOverlay";ov.className="cin-overlay";
  ov.innerHTML=`
    <div id="cinStage" class="cin-stage" aria-label="私人影院 3D 影廳"></div>
    <div class="cin-top">
      <div class="cin-bar-head">
        <span class="cin-title-pill"><i id="cinLiveDot" class="cin-dot off"></i>私人影院</span>
        <div class="cin-seg" role="tablist" aria-label="影廳切換">
          <button type="button" id="cinTabStaff" class="on" role="tab" aria-selected="true">員工影廳</button>
          <button type="button" id="cinTabBoss" class="boss" role="tab" aria-selected="false">老闆影院</button>
        </div>
      </div>
      <div class="cin-screen-wrap">
        <div id="cinFrameHost" class="cin-scale-host"></div>
        <div id="cinScreenMsg" class="cin-screen-msg">讀取緊片目…</div>
      </div>
      <div class="cin-meta">
        <span id="cinMetaTitle" class="cin-meta-title">私人影院準備緊…</span>
        <span id="cinMetaSub" class="cin-meta-sub">員工入場坐低緊，同步試播中</span>
        <span id="cinMetaNote" class="cin-meta-note hidden"></span>
      </div>
    </div>
    <div class="cin-spacer"></div>
    <div class="cin-bottom">
      <div id="cinWhoCard" class="cin-who hidden">
        <div class="cin-who-main">
          <div id="cinWhoName" class="cin-who-name"></div>
          <div id="cinWhoClip" class="cin-who-clip"></div>
          <div id="cinWhoTime" class="cin-who-time"></div>
        </div>
        <button type="button" id="cinWhoClose" class="cin-who-close" aria-label="關閉">✕</button>
      </div>
      <div class="cin-controls">
        <button type="button" id="cinNextBtn">下一套</button>
        <button type="button" id="cinMuteBtn" class="cin-sound">開聲</button>
        <button type="button" id="cinExitBtn" class="cin-exit">散場</button>
      </div>
    </div>
    <div id="cinBossView" class="cin-boss hidden">
      <div class="cin-boss-bar">
        <div class="cin-seg" role="tablist" aria-label="影廳切換">
          <button type="button" id="cinBossBack" role="tab" aria-selected="false">員工影廳</button>
          <button type="button" class="boss on" role="tab" aria-selected="true">老闆影院</button>
        </div>
        <div class="cin-boss-actions">
          <button type="button" id="cinBossQuickSearch" class="cin-boss-mag" aria-label="搜尋">${uiIcon("search")}</button>
          <button type="button" id="cinBossExit" class="cin-boss-exit">散場</button>
        </div>
      </div>
      <div id="cinBossBody" class="cin-boss-body"></div>
      <nav class="cin-boss-nav" aria-label="老闆影院導覽">
        <button type="button" data-bv="home" class="on"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/></svg><span>主頁</span></button>
        <button type="button" data-bv="search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg><span>搜尋</span></button>
        <button type="button" data-bv="cats"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/></svg><span>分類</span></button>
        <button type="button" data-bv="fav"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5C7 16.5 3.5 13.3 3.5 9.6 3.5 6.8 5.6 5 8 5c1.7 0 3.2.9 4 2.3C12.8 5.9 14.3 5 16 5c2.4 0 4.5 1.8 4.5 4.6 0 3.7-3.5 6.9-8.5 10.9z"/></svg><span>收藏</span></button>
      </nav>
      <div id="cinBossDetail" class="cin-boss-detail hidden"></div>
    </div>`;
  document.body.appendChild(ov);
  cinOverlay=ov;
  cinUpdateMuteBtn();
  cinSyncScreenScale();
  const wrap=ov.querySelector(".cin-screen-wrap");
  if(wrap&&typeof ResizeObserver==="function"){
    cinScaleObs=new ResizeObserver(cinSyncScreenScale);
    cinScaleObs.observe(wrap);
  }
  window.addEventListener("resize",cinSyncScreenScale);

  ov.querySelector("#cinTabStaff").onclick=()=>cinSwitchMode("staff");
  ov.querySelector("#cinTabBoss").onclick=()=>cinSwitchMode("boss");
  ov.querySelector("#cinBossBack").onclick=()=>{cinBossCloseDetail();cinSwitchMode("staff")};
  ov.querySelector("#cinBossExit").onclick=()=>closePrivateCinema(false);
  ov.querySelector("#cinBossQuickSearch").onclick=()=>{
    cinBossCloseDetail();cinBossSection=null;cinBossView="search";cinRenderBoss(false);
    ov.querySelector("#cinBossQ")?.focus();
  };
  ov.querySelectorAll(".cin-boss-nav button").forEach(b=>b.onclick=()=>{
    cinBossCloseDetail();cinBossSection=null;cinBossPick=null;cinBossView=b.dataset.bv;cinRenderBoss(false);
  });
  ov.querySelector("#cinNextBtn").onclick=()=>cinPlayNext(true);
  ov.querySelector("#cinMuteBtn").onclick=()=>{
    cinMuted=!cinMuted;
    cinUpdateMuteBtn();
    if(cinInited){
      cinPostVk({method:cinMuted?"mute":"unmute"});
      if(!cinMuted)cinPostVk({method:"set_volume",volume:1});
      cinPostVk({method:"play"});
    }
  };
  ov.querySelector("#cinExitBtn").onclick=()=>closePrivateCinema(false);
  ov.querySelector("#cinWhoClose").onclick=()=>{cinSelectedColleague=null;cinUpdateWhoCard()};

  window.addEventListener("message",cinOnVkMessage);
  cin3d=OneCorp3D.openCinema(ov.querySelector("#cinStage"),COLLEAGUES,{
    instantSeat:Boolean(opts&&opts.instantSeat),
    onSelectColleague:(id,react)=>{
      cinSelectedColleague=id;cinSelectedReaction=react||"";
      cinUpdateWhoCard();
    }
  });
  /* Start catalog load & video probing immediately while colleagues walk to their seats */
  cinLoadCatalogAndPlay(false);
}
document.addEventListener("visibilitychange",()=>{
  if(document.hidden&&cinOpen&&!cinClosing)closePrivateCinema(true);
});
window.addEventListener("pagehide",()=>{
  if(cinOpen)closePrivateCinema(true);
});

window.OneCorp={parsePayment,assign,COLLEAGUES,RESTAURANTS,reportPages,cinCalcSegment,cinFilterRows};
