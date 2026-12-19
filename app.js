"use strict";
const COLLEAGUES=[
{id:"claire",name:"Claire",role:"幕僚長 COS",bg:"#e8c39a",duty:"每日簡報、餐廳搜尋",keys:["餐廳","簡報","總結","安排","計劃","排名","食飯","訂位","行事曆","提醒","提我","日程","約咗"]},
{id:"marcus",name:"Marcus",role:"財務長 CFO",bg:"#b8c7d9",duty:"記帳、預算、風險",keys:["記帳","錢","預算","開支","付款","風險","對數","過數","蚊","回水","收咗","洗咗","使咗","買咗","食咗","畀咗","比咗","出糧","人工","轉帳","轉賬","payme","alipay","八達通","夾錢","fps","收入","帳本","數"]},
{id:"evelyn",name:"Evelyn",role:"投資長 CIO",bg:"#d9b8c7",duty:"股票盯盤、解套追蹤、投資建議",keys:["股票","投資","股價","買入","賣出","盯盤","解套","持股","港股","美股","溝貨","止蝕","大市"]},
{id:"alan",name:"Dr. Alan",role:"私人導師",bg:"#c7d9b8",duty:"睇書列重點、教學、教材庫",keys:["睇書","書","重點","摘要","筆記","pdf","閱讀","讀書","教","學","解釋","功課","ppt","podcast","點解","原理"]},
{id:"vance",name:"Master Vance",role:"風水師",bg:"#d9cfa8",duty:"風水、擇日",keys:["風水","擇日","運程","吉日","流年"]},
{id:"nathan",name:"Nathan",role:"營運長 COO",bg:"#a8d0d9",duty:"交通、行程、營運",keys:["交通","巴士","班次","下一班","到站","幾時有車","九巴","城巴","小巴","查車","地鐵","行程","去邊","營運","路線","點去","搭車","收工","塞車","港鐵"]},
{id:"lucas",name:"Lucas",role:"編劇導演",bg:"#d9a8a8",duty:"AI 短劇工作室",keys:["短劇","劇本","拍片","故事","短片","分鏡","flow"]},
{id:"victoria",name:"Victoria",role:"Career Coach",bg:"#e6d3a3",duty:"事業、面試",keys:["工作","事業","面試","履歷","cv","轉工","升職","加人工"]},
{id:"harrison",name:"Dr. Harrison",role:"心理醫生",bg:"#b8b8d9",duty:"心理、情緒",keys:["心情","壓力","唔開心","焦慮","情緒","攰","失眠","煩"]},
{id:"sophie",name:"Sophie",role:"秘書",bg:"#f0c8a8",duty:"自動分派、跟進匯報",keys:[]},
{id:"ryan",name:"Coach Ryan",role:"健身教練",bg:"#a8d9b0",duty:"運動、健康習慣",keys:["運動","健身","跑步","健康","減肥","訓練","gym","跑咗","打卡","步數","體重","深蹲","重訓"]}];
const RESTAURANTS=[];
const SLIDES=[["OneCorp 點用","11 位同事坐喺辦公室，撳邊位就吩咐邊位。"],["同事分工","Claire 簡報、Marcus 記帳、Evelyn 盯盤、Sophie 分派、Ryan 教練。"],["點吩咐","撳底部 ＋ 搵 Sophie，或者直接撳同事打字。"],["自動工作","每日 08:30 開工，可開關、改時間、即刻做。"],["Marcus 記帳","貼通知、截圖或捷徑連結，先出草稿，你確認先入帳。"],["Evelyn + Marcus","盯盤建議交 Marcus 查風險，Claire 再總結。"],["報告批准","結論先行、精簡卡片；下面俾老闆意見叫同事改。"],["定時工作","排程會即刻確認，可暫停、改頻率、取消。"],["紅線","郁錢、買賣、訂位停低等你批准；唔虛構資料。"],["開工","有咩想做，撳 ＋ 交俾 Sophie。"]];
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const store={get(k,d){try{return JSON.parse(localStorage.getItem("onecorp:"+k))??d}catch{return d}},
 set(k,v){localStorage.setItem("onecorp:"+k,JSON.stringify(v));if(window.__onecorpFirestoreSync)window.__onecorpFirestoreSync(k,v).catch(()=>{})}};
let tasks=store.get("tasks",[]),drafts=store.get("drafts",[]),expenses=store.get("expenses",[]),
 watch=store.get("watch",[]),
 holdings=store.get("holdings",[]),expandedHoldingId=null,
 calendarEvents=store.get("calendar",[]),commuteAlerts=store.get("commuteAlerts",[]),healthLogs=store.get("healthLogs",{}),pushPrefs=store.get("pushPrefs",{}),agentMemories=store.get("agentMemories",[]),
 duties=store.get("duties",null),fitness=store.get("fitness",{}),episodes=store.get("episodes",[]),
 memorySeed=store.get("memory",null),toolTab="calendar",taskFilter="全部",taskColleague="全部",reportTab="簡報",tablePage=0,slideIdx=0,moneyFilter="本月",manualTxnKind="expense",manualTxnDate="",editingDraftId=null,editingExpId=null,editKindBuf="expense",lastNonSettingsView="office";
if(!duties){duties=COLLEAGUES.map(c=>({id:c.id,on:true,schedule:c.id==="claire"?"每日 08:30":c.id==="evelyn"?"交易時段":c.id==="marcus"?"每晚 21:00 對數":c.id==="ryan"?"朝早訓練／20:00 check":c.id==="sophie"?"全日跟進":"每日"}));store.set("duties",duties)}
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
  if(/八達通|Octopus/i.test(t)&&/沒有收費|no\s*charge/i.test(t))return{amount:0,merchant:"八達通（沒有收費）",source:"八達通",raw:t,ignore:true,ignoreReason:"呢筆沒有收費，唔使記帳。"};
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
function buildAgentContext(){
  const parts=[];
  const today=todayKey();
  if(Array.isArray(commuteAlerts)&&commuteAlerts.length){
    parts.push("常用巴士同下班時間："+commuteAlerts.slice(0,4).map(a=>`${a.label||"收工"}（${a.route} 往${a.destName||""}｜${a.stopName}｜${a.offWorkTime||"17:30"} ${a.windowMode==="after"?"放工後查":a.windowMode==="around"?"前後都查":"放工前查"}｜步行${a.walkMinutes??6}分）`).join("；"));
  }
  if(Array.isArray(calendarEvents)&&calendarEvents.length){
    const upcoming=calendarEvents.filter(e=>e?.date>=today).sort((a,b)=>`${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`)).slice(0,5);
    if(upcoming.length)parts.push("嚟緊日程："+upcoming.map(e=>`${e.date} ${e.time||""} ${e.title}${e.location?`（${e.location}）`:""}`).join("；"));
  }
  if(Array.isArray(holdings)&&holdings.length){
    parts.push("持股清單："+holdings.slice(0,8).map(h=>`${h.code||h.symbol||""}${h.name?`(${h.name})`:""}`).join("、"));
  }
  if(Array.isArray(watch)&&watch.length){
    parts.push("觀察名單："+watch.slice(0,8).map(w=>w.code).filter(Boolean).join("、"));
  }
  const hToday=healthLogs&&healthLogs[today];
  if(hToday&&(hToday.steps||hToday.weight||fitness[today])){
    parts.push(`今日健康：${fitness[today]?"已運動打卡":"未打卡"}${hToday.steps?`，${hToday.steps}步`:""}${hToday.weight?`，體重${hToday.weight}kg`:""}`);
  }
  const curMonth=hkMonthKey(Date.now());
  const cf=calcCashflow(expenses,curMonth);
  if(cf.income||cf.expense){
    parts.push(`本月（${curMonth}）收支：收入 ${money(cf.income)}、開支 ${money(cf.expense)}、淨結餘 ${cf.net>=0?"+":"-"}${money(Math.abs(cf.net))}`);
  }
  const recent=tasks.slice(0,4).map(t=>`${byId(t.colleague)?.name||t.colleague}：「${String(t.text||"").slice(0,36)}」(${t.status})`);
  if(recent.length)parts.push("最近任務："+recent.join("；"));
  return parts.join("\n").slice(0,1500);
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

/* ---- Gemini 後端（只經 endpoint，key 唔入前端）---- */
async function askGemini(colleague,prompt,viaSophie){
  const ep=window.ONECORP_CONFIG?.geminiEndpoint;if(!ep)return null;
  const payload=JSON.stringify({colleague:colleague.id,role:colleague.role,prompt,viaSophie:Boolean(viaSophie),todayIso:todayKey(),memory:memorySeed,agentMemories:agentMemories.slice(0,40),context:buildAgentContext()});
  let lastErr=null;
  for(let attempt=0;attempt<2;attempt++){
    const headers={"Content-Type":"application/json"};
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
        if((r.status===502||r.status===503||r.status===504||r.status===401)&&attempt===0){
          lastErr=new Error(data.error||("HTTP "+r.status));
          await warmBackend(true);
          await new Promise(res=>setTimeout(res,1200));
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
      };
    }catch(e){
      if(timer)clearTimeout(timer);
      const msg=String(e?.message||"");
      const isNetFail=e?.name==="AbortError"||/load failed|failed to fetch|networkerror|network request failed/i.test(msg);
      if(isNetFail&&attempt===0){
        lastErr=e;
        await warmBackend(true);
        await new Promise(res=>setTimeout(res,1500));
        continue;
      }
      if(isNetFail){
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
  if(/(\d+(?:\.\d+)?\s*(?:蚊|元|港幣|hkd)|\$\s*\d)/i.test(low)&&/收|過數|回水|洗咗|使咗|買咗|食咗|飲咗|畀咗|比咗|付|出糧|記帳|入帳|開支|收入|夾錢|payme|alipay|八達通|轉帳|轉賬|fps/i.test(low))return byId("marcus");
  if(/巴士|班次|幾時有車|下一班|九巴|城巴|小巴|查車|港鐵|地鐵|搭車/.test(low))return byId("nathan");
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
  if(c?.id==="evelyn"&&/買入|賣出|加注|溝貨|止蝕|清倉|買|賣|落盤|買咩股/.test(t))return true;
  if(/訂位|訂座|book\s*位|幫我訂|訂車|落單|買入|賣出|加注|轉出大額|匯款/.test(t))return true;
  return false;
}
function executeAgentActions(actions,rawText,colleagueId,viaSophie){
  const notes=[];
  let actionType=null;
  let busLookup=null;
  let hasLedger=false;
  for(const act of (actions||[])){
    if(!act||typeof act!=="object")continue;
    if(act.type==="ledger"&&Number(act.amount)>0){
      hasLedger=true;
      actionType="ledger";
      const k=act.kind==="income"?"income":"expense";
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
      notes.push(`✅ Marcus 已入帳：${k==="income"?"+":"-"}${money(item.amount)}「${item.merchant}」（可隨時去 Marcus 帳本改／刪）`);
    }else if(act.type==="calendar"&&act.date&&act.title){
      actionType=actionType||"calendar";
      const ev={
        id:"ev-"+Date.now()+"-"+Math.random().toString(36).slice(2,6),
        date:act.date,
        time:act.time||"09:00",
        title:String(act.title).slice(0,60),
        location:String(act.location||"").slice(0,80),
        notes:viaSophie?"經 Sophie 自動加入":"AI 同事自動加入",
        remindBefore:30,
      };
      calendarEvents.push(ev);
      calendarEvents.sort((a,b)=>`${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
      store.set("calendar",calendarEvents);
      window.OneCorpFeatures?.syncRemindersToServer?.().catch(()=>{});
      notes.push(`✅ 已加入行事曆：${ev.date} ${ev.time}「${ev.title}」`);
    }else if(act.type==="health"){
      actionType=actionType||"fitness";
      const tk=todayKey();
      if(act.done){fitness[tk]=true;store.set("fitness",fitness)}
      if(act.steps||act.weightKg){
        healthLogs[tk]=Object.assign({date:tk},healthLogs[tk]||{},{
          ...(act.steps?{steps:act.steps}:{}),
          ...(act.weightKg?{weightKg:act.weightKg}:{}),
          syncedAt:new Date().toLocaleString("zh-HK"),
        });
        store.set("healthLogs",healthLogs);
      }
      notes.push(`✅ Ryan 已記錄今日健康${act.done?"（已打卡 ✓）":""}${act.steps?`・${act.steps} 步`:""}${act.weightKg?`・${act.weightKg} kg`:""}`);
    }else if(act.type==="bus_lookup"){
      actionType=actionType||"bus";
      busLookup={route:String(act.route||"").toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,8),stopKeyword:String(act.stopKeyword||"").trim().slice(0,30)};
      notes.push(`🚌 Nathan 已準備好一次性即查${busLookup.route?` ${busLookup.route} `:"巴士"}實時班次（唔會自動記線）。`);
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
        status:"已入帳",
      };
      expenses.unshift(item);
      expenses.sort((a,b)=>(b.at||0)-(a.at||0));
      store.set("expenses",expenses);
      notes.push(`✅ Marcus 已入帳：${k==="income"?"+":"-"}${money(item.amount)}「${item.merchant}」（可隨時去 Marcus 帳本改／刪）`);
    }
  }
  /* Local Cantonese fallback: if directed to Nathan for bus schedules and Gemini didn't emit BUS_LOOKUP */
  if(!busLookup&&colleagueId==="nathan"&&/巴士|班次|幾時有車|下一班|九巴|城巴|查車|到站/.test(String(rawText||""))){
    const rm=String(rawText||"").toUpperCase().match(/\b([A-Z]{0,2}\d{1,3}[A-Z]{0,2})\b/);
    actionType=actionType||"bus";
    busLookup={route:rm?rm[1]:"",stopKeyword:""};
    notes.push(`🚌 Nathan 已準備好一次性即查${busLookup.route?` ${busLookup.route} `:"巴士"}實時班次（唔會自動記線）。`);
  }
  return {notes,actionType,busLookup};
}
async function createTask(colleague,text,viaSophie){
  const task={id:Date.now(),colleague:colleague.id,text,at:Date.now(),status:"進行中",report:"",feedback:[],relay:relayFor(colleague,text),viaSophie:Boolean(viaSophie)};
  tasks.unshift(task);store.set("tasks",tasks);renderAll();
  let aiRes=null,geminiErr=null;
  try{aiRes=await askGemini(colleague,text,viaSophie)}catch(e){geminiErr=e;console.warn(e)}
  if(viaSophie&&aiRes?.routedColleague){
    const target=byId(aiRes.routedColleague);
    if(target){
      colleague=target;
      task.colleague=target.id;
      task.relay=relayFor(target,text);
    }
  }
  const exec=executeAgentActions(aiRes?.actions||[],text,colleague.id,viaSophie);
  if(exec.actionType)task.actionType=exec.actionType;
  if(exec.busLookup)task.busLookup=exec.busLookup;
  const execNote=exec.notes.length?"\n"+exec.notes.join("\n"):"";
  const relayTxt=task.relay.length?`\n接力：${task.relay.map(id=>byId(id).name).join(" → ")} 會按需要協助。`:"";
  if(aiRes&&aiRes.text){
    const learned=addAgentMemories(aiRes.learnedMemories,colleague.name);
    const memNote=learned.length?`\n已自動記住：${learned.map(m=>`[${m.category}] ${m.text}`).join("；")}`:"";
    task.report=aiRes.text+execNote+memNote+(relayTxt||"");
  }else if(geminiErr){
    task.report=(exec.notes.length
      ? `結論先行：${viaSophie?"Sophie 已轉交 "+colleague.name+" 處理並完成！":colleague.name+" 已即時幫你記低！"}${execNote}\n（備註：未能連線後端 Gemini：${geminiErr.message}）`
      : `結論先行：未能呼叫後端 Gemini（${geminiErr.message}）。\n吩咐內容：「${text}」已交俾 ${colleague.name}${viaSophie?"（經 Sophie 分派）":""}。${relayTxt}`);
  }else{
    task.report=`結論先行：已收到「${text}」，${colleague.name} 跟進完成。${execNote}${relayTxt}`;
  }
  const needApproval=exec.actionType
    ? false
    : (typeof aiRes?.needsApproval==="boolean" ? aiRes.needsApproval : isRedLineTask(colleague,text));
  task.status=needApproval?"等你批准":"已完成";
  store.set("tasks",tasks);renderAll();openReport(task);
  return task}
async function reviseTaskWithFeedback(task,fbText,afterRender){
  const c=byId(task.colleague)||COLLEAGUES[0];
  task.feedback.push(fbText);
  task.status="進行中";
  store.set("tasks",tasks);renderAll();if(afterRender)afterRender();
  let needApproval=isRedLineTask(c,task.text+" "+fbText);
  try{
    const aiRes=await askGemini(c,`原本吩咐：「${task.text}」\n上次匯報：「${String(task.report||"").slice(0,800)}」\n老闆最新意見或要記住嘅習慣：「${fbText}」\n請按老闆意見修訂匯報；如果老闆提出咗要執行的記帳／行程／打卡或長期習慣，記得輸出對應隱藏標記。`,false);
    if(aiRes&&aiRes.text){
      const exec=executeAgentActions(aiRes.actions||[],fbText,c.id,false);
      if(exec.actionType)task.actionType=exec.actionType;
      const execNote=exec.notes.length?"\n"+exec.notes.join("\n"):"";
      const learned=addAgentMemories(aiRes.learnedMemories,c.name);
      const memNote=learned.length?`\n已自動記住：${learned.map(m=>`[${m.category}] ${m.text}`).join("；")}`:"";
      task.report=aiRes.text+execNote+memNote;
      if(typeof aiRes.needsApproval==="boolean")needApproval=aiRes.needsApproval;
    }else{
      task.report+="\n已按老闆意見修訂："+fbText;
    }
  }catch{
    task.report+="\n已按老闆意見修訂："+fbText;
  }
  task.status=needApproval?"等你批准":"已完成";store.set("tasks",tasks);renderAll();if(afterRender)afterRender();
}
function runDuty(c){
  const map={claire:"每日簡報：今日待批准、記帳草稿同自動工作狀態一次過總結。",
    marcus:"每晚對數：檢查待確認草稿同疑似重複，退款唔當開支。",
    evelyn:"盯盤掃描：查 watchlist，未接行情標未能核實，交 Marcus 查風險。",
    ryan:"朝早訓練計劃同 20:00 習慣 check。",sophie:"跟進未完成任務，提醒等批准事項。"};
  createTask(c,map[c.id]||`${c.name} 自動工作：${c.duty}`)}

/* ---- 匯報場景 + 分頁 ---- */
function openSheet(html){$("#sheetBody").innerHTML=html;$("#sheet").classList.remove("hidden");$("#sheetCardScroll")?.scrollTo(0,0)}
let selectedId="evelyn",peopleTab="簡報";
function pendingBy(id){return tasks.filter(t=>t.colleague===id&&t.status==="等你批准").length}
function colleagueSheet(c,tab){
  selectedId=c.id;if(tab)peopleTab=["簡報","表格","對話","更多"].includes(tab)?(tab==="簡報"?"簡報":"工作"):tab;
  document.querySelector('[data-view="people"]')?.click();
  renderPeople()}

/* ---- 研究報告分頁（簡報/表格）+ PPT/PDF/podcast 匯出 ---- */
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
      return`<button data-id="${x.id}" class="${x.id===selectedId?"on":""}"><span class="roster-pic"><img src="${colleaguePortraitUrl(x.id)}" alt="${esc(x.name)}" referrerpolicy="no-referrer" decoding="async"></span><span class="roster-name">${esc(x.name)}</span>${n?`<span class="cnt">${n}</span>`:""}</button>`}).join("");
    $$("#peopleList [data-id]").forEach(b=>b.onclick=()=>{selectedId=b.dataset.id;peopleTab="簡報";reportPage=0;renderPeople();window.scrollTo(0,0)});
    peopleListBuilt=true;
    return;
  }
  $$("#peopleList [data-id]").forEach(b=>{
    const id=b.dataset.id,n=pendingBy(id);
    b.classList.toggle("on",id===selectedId);
    let badge=b.querySelector(".cnt");
    if(n){
      if(!badge){badge=document.createElement("span");badge.className="cnt";b.appendChild(badge)}
      if(badge.textContent!==String(n))badge.textContent=String(n);
    }else if(badge){
      badge.remove();
    }
  });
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
      const resp=await fetch("/api/alan/read-book",{method:"POST",headers,body:JSON.stringify(payload)});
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
  const c=byId(selectedId),last=tasks.find(t=>t.colleague===c.id),duty=duties.find(d=>d.id===c.id);
  const workN=tasks.filter(t=>t.colleague===c.id).length;
  renderPeopleRoster();
  const tabs=`<div class="person-tabs">${["簡報","吩咐 "+c.name,"工作 ("+workN+")"].map(t=>{
    const key=t.startsWith("吩咐")?"吩咐":t.startsWith("工作")?"工作":"簡報";
    return`<button data-ptab="${key}" class="${peopleTab===key?"on":""}">${t}</button>`}).join("")}</div>`;
  let body="";
  if(peopleTab==="簡報"){
    const concl=last?last.report.split("\n")[0]:"未有報告，吩咐我開工啦。";
    body=`<div class="present-wrap"><div class="present-stage" id="presentStage"></div>
      <div class="present-name">${c.name}<span>${c.role}</span></div></div>
    <div class="conclusion">${esc(concl)}</div>
    <div class="report-card"><div class="rc-head"><b>${c.role.split(" ").slice(-1)[0]==="COS"?"幕僚長 COS":c.role}簡報</b><span>${reportPage+1} / ${reportPages(c,last).length}</span></div>
      <div class="report-cards">
        <div class="rc"><b>狀態</b>${last?esc(last.status):"待命"}</div>
        <div class="rc"><b>自動工作</b>${duty.on?"開":"關"}｜${esc(duty.schedule)}</div>
        <div class="rc"><b>職責</b>${c.duty}</div>
        <div class="rc"><b>紅線</b>郁錢／買賣／訂位等你批准</div>
      </div>
      <div class="board"><b>${esc(reportPages(c,last)[Math.min(reportPage,reportPages(c,last).length-1)].title)}</b><br>${reportPages(c,last)[Math.min(reportPage,reportPages(c,last).length-1)].lines.map(esc).join("<br>")}</div>
      <div class="pager"><button id="rpPrev">← 上一頁</button><span class="pager-n">${reportPage+1}／${reportPages(c,last).length}</span><button class="primary" id="rpNext">下一頁 →</button></div>
      ${exportRowHtml()}
      <div class="chip-row">${["做得好，繼續","太長，精簡啲","加多啲數據","改方向"].map(x=>`<button class="chip fb-chip">${x}</button>`).join("")}</div>
      <textarea id="fbText" rows="2" placeholder="老闆意見：對報告有咩要改？"></textarea>
      <div class="btn-grid-2">${last&&last.status==="等你批准"?`<button class="approve" id="approveBtn">批准</button>`:""}<button id="fbBtn" ${last&&last.status==="等你批准"?"":'style="grid-column:1/-1"'}>叫 ${c.name} 改</button></div>
    </div>`}
  else if(peopleTab==="吩咐")body=`<div class="present-wrap"><div class="present-stage" id="presentStage"></div>
      <div class="present-name">${c.name}<span>${c.role}</span></div></div>
    ${c.id==="alan"?alanBookReaderHtml():""}
    <div class="card"><h3>吩咐 ${c.name}</h3><p class="hint">${c.duty}。日常事務會直接完成；只係涉及買賣、訂位或大額決策先會停低等你批准。</p>
    <textarea id="orderText" rows="3" placeholder="用平時講嘢方式吩咐 ${c.name} 即可…"></textarea>
    <button class="primary" id="orderBtn" style="width:100%">交俾 ${c.name}</button></div>`;
  else body=`<div class="chip-row">${["表格","對話","更多"].map(t=>`<button class="chip ${workSub===t?"on":""}" data-wsub="${t}">${t}</button>`).join("")}</div>
    <div id="workBody"></div>`;
  $("#colleagueBody").innerHTML=tabs+body;
  $$("[data-ptab]").forEach(b=>b.onclick=()=>{peopleTab=b.dataset.ptab;renderPeople()});
  if(peopleTab==="簡報"||peopleTab==="吩咐"){
    if(window.OneCorp3D)OneCorp3D.present($("#presentStage"),c);
    if(peopleTab==="吩咐"&&c.id==="alan")bindAlanBookReader();
    $$(".fb-chip").forEach(b=>b.onclick=()=>{$("#fbText").value=b.textContent});
    const rp=$("#rpPrev"),rn=$("#rpNext"),nPages=reportPages(c,last).length;
    if(rp)rp.onclick=()=>{reportPage=Math.max(0,reportPage-1);renderPeople()};
    if(rn)rn.onclick=()=>{reportPage=Math.min(nPages-1,reportPage+1);renderPeople()};
    bindExport(c,reportPages(c,last),c.name+" 匯報");
    const ab=$("#approveBtn");if(ab)ab.onclick=()=>{if(last){last.status="已批准";store.set("tasks",tasks);renderAll();renderPeople()}};
    const fb=$("#fbBtn");if(fb)fb.onclick=()=>{const v=$("#fbText").value.trim();if(!v||!last)return;$("#fbText").value="";reviseTaskWithFeedback(last,v,()=>renderPeople())};
    const ob=$("#orderBtn");if(ob)ob.onclick=()=>{const v=$("#orderText").value.trim();if(v)createTask(c,v)}}
  if(peopleTab==="工作"){
    $$("[data-wsub]").forEach(b=>b.onclick=()=>{workSub=b.dataset.wsub;renderPeople()});
    const wb=$("#workBody");
    if(workSub==="表格"){wb.innerHTML=`<h3>${c.name} 表格</h3>`+tableHtml(c);bindTable(c)}
    else if(workSub==="對話"){const mine=tasks.filter(t=>t.colleague===c.id);
      wb.innerHTML=mine.length?mine.map(t=>`<div class="card conv"><b>老闆：</b>${esc(t.text)}<br><small>${new Date(t.at).toLocaleString("zh-HK")}｜${esc(t.status)}</small><details><summary>展開 ${c.name} 回覆</summary><div class="board">${esc(t.report).replace(/\n/g,"<br>")}</div></details>${t.feedback.map(f=>`<p class="fb-line">老闆意見：${esc(f)}</p>`).join("")}</div>`).join("")+`<div class="card"><h3>俾意見</h3><div class="chip-row">${["太貴，平衡啲","唔啱口味，換過","再俾多啲選擇","做得好"].map(x=>`<button class="chip conv-chip">${x}</button>`).join("")}</div><textarea id="convFb" rows="2" placeholder="意見／叫 ${c.name} 點改？"></textarea><button class="primary" id="convFbBtn" style="width:100%">叫佢改</button></div>`:'<p class="hint">未有對話，撳「吩咐」開工。</p>';
      $$(".conv-chip").forEach(b=>b.onclick=()=>{$("#convFb").value=b.textContent});
      const cfb=$("#convFbBtn");if(cfb)cfb.onclick=()=>{const v=$("#convFb").value.trim(),t=mine[0];if(!v||!t)return;$("#convFb").value="";reviseTaskWithFeedback(t,v,()=>renderPeople())}}
    else{wb.innerHTML=moreHtml(c,duty);bindMore(c)}}}
let workSub="表格";
function tableHtml(c){
  if(c.id==="claire"){
    const liveSearch=window.OneCorpFeatures?window.OneCorpFeatures.clairePlacesHtml():"";
    return`${liveSearch || '<p class="hint">撳下面同 Claire 傾計，話佢知想搵邊區餐廳或幫你整理簡報。</p>'}`}
  if(c.id==="marcus")return`<table><tr><th>項目</th><th>金額</th><th>狀態</th></tr>
    ${[...drafts,...expenses].slice(0,12).map(x=>`<tr><td>${esc(x.merchant)}</td><td>${money(x.amount)}</td><td>${esc(x.status||"已入帳")}</td></tr>`).join("")||'<tr><td colspan="3">未有記錄</td></tr>'}</table>`;
  if(c.id==="evelyn")return watchHtml();
  if(c.id==="nathan"&&window.OneCorpFeatures)return window.OneCorpFeatures.nathanRouteHtml(tasks.filter(t=>t.colleague==="nathan").slice(0,5));
  if(c.id==="lucas"&&window.OneCorpFeatures)return window.OneCorpFeatures.lucasStudioHtml(episodes);
  return`<table><tr><th>項目</th><th>內容</th></tr><tr><td>職責</td><td>${c.duty}</td></tr>
  <tr><td>自動工作</td><td>${esc(duties.find(d=>d.id===c.id).schedule)}</td></tr>
  <tr><td>紅線</td><td>郁錢／買賣／訂位等老闆批准</td></tr></table>`}
function bindTable(c,refresh){refresh=refresh||renderPeople;
  if(c.id==="nathan"&&window.OneCorpFeatures){window.OneCorpFeatures.bindNathanRoute(refresh,txt=>createTask(byId("nathan"),txt));return}
  if(c.id==="lucas"&&window.OneCorpFeatures){window.OneCorpFeatures.bindLucasStudio(episodes,v=>store.set("episodes",v),refresh);return}
  if(c.id!=="claire")return;
  if(window.OneCorpFeatures)window.OneCorpFeatures.bindClairePlaces(refresh)}
function watchHtml(){
  return`<button class="primary" data-goto-be="1" style="width:100%;margin-bottom:10px">打開解套追蹤（Evelyn × Marcus × Claire）</button>
  <p class="warn">唔虛構股價、唔自動買賣。登入並設定 Finnhub Secret 後會顯示真價、來源同時間。</p>
  ${watch.length?`<button class="primary" id="finnhubBtn" style="width:100%">更新行情（Finnhub）</button>`:""}
  <p class="hint" id="finnhubStatus"></p>
  ${watch.length?watch.map((w,i)=>`<div class="card"><b>${esc(w.code)}</b> ${w.price?`<span>${esc(w.price)}（${esc(w.source||"Finnhub")}・${esc(w.at||"")}）</span>`:'<span class="warn">價格未能核實</span>'}
   <div class="kv"><span>建議買入區</span><b>${esc(w.buy)}</b></div>
   <div class="kv"><span>目標賣出價</span><b>${esc(w.target)}</b></div>
   <div class="kv"><span>止蝕</span><b>${esc(w.stop)}</b></div>
   <div class="kv"><span>注碼</span><b>${esc(w.position)}</b></div>
   <div class="kv"><span>最壞虧損</span><b>${esc(w.worst)}</b></div>
   <div class="kv"><span>風險</span><b>${esc(w.risk)}</b></div>
   <canvas class="spark" width="640" height="220" style="width:100%"></canvas>
   <small>實線：歷史趨勢（示意，未接 Finnhub）；虛線：預測趨勢同範圍，<b>預測唔係保證</b>。</small>
   <br><button data-delstock="${i}">移除</button></div>`).join(""):`<p class="hint">未有盯盤股票，喺下面輸入代號自己加入。</p>`}
  <div class="row"><input id="stockCode" placeholder="股票代號 例 NVDA、AAPL"><button class="primary" id="addStock">加入盯盤</button></div>`}
function drawSparks(){$$(".spark").forEach(cv=>{const g=cv.getContext("2d");g.clearRect(0,0,640,220);
  g.strokeStyle="#3a3a3c";g.lineWidth=1;
  [40,90,140,190].forEach(y=>{g.beginPath();g.moveTo(50,y);g.lineTo(620,y);g.stroke()});
  g.fillStyle="#aeaeb2";g.font="20px sans-serif";
  g.fillText("歷史",60,30);g.fillStyle="#e3b45c";g.fillText("預測（唔係保證）",430,30);
  g.fillStyle="#aeaeb2";g.fillText("今日",345,214);
  const hist=[160,148,154,128,136,112,118,96];
  g.strokeStyle="#14b8a6";g.lineWidth=4;g.setLineDash([]);g.beginPath();
  hist.forEach((y,i)=>i?g.lineTo(60+i*42,y):g.moveTo(60,y));g.stroke();
  g.fillStyle="rgba(227,180,92,.14)";g.beginPath();
  g.moveTo(354,96);g.lineTo(610,44);g.lineTo(610,150);g.closePath();g.fill();
  g.strokeStyle="#e3b45c";g.setLineDash([9,8]);g.lineWidth=3;
  [[354,96,610,44],[354,96,610,96],[354,96,610,150]].forEach(l=>{
    g.beginPath();g.moveTo(l[0],l[1]);g.lineTo(l[2],l[3]);g.stroke()});
  g.setLineDash([])})}
async function refreshFinnhub(){
  const st=$("#finnhubStatus"),ep=window.ONECORP_CONFIG?.finnhubEndpoint;
  if(!ep){if(st)st.textContent="未接 Finnhub 後端：價格未能核實，唔虛構。填 config.js finnhubEndpoint（key 放後端 Secret）後再試。";return}
  if(st)st.textContent="Finnhub 更新緊…";
  try{const headers={};
    if(window.__onecorpIdToken){const tok=await window.__onecorpIdToken();if(tok)headers.Authorization="Bearer "+tok}
    for(const w of watch){
      const r=await fetch(ep+"?symbol="+encodeURIComponent(w.code),{headers});
      const q=await r.json().catch(()=>({}));
      if(!r.ok)throw new Error(q.error||("Finnhub endpoint "+r.status));
      w.price=q.price;w.source=q.source||"Finnhub";w.at=q.at||new Date().toLocaleString("zh-HK")}
    store.set("watch",watch);renderAll();
    const st2=$("#finnhubStatus");if(st2)st2.textContent="已更新：來源 Finnhub，時間 "+new Date().toLocaleString("zh-HK");
  }catch(e){if(st)st.textContent="Finnhub 更新失敗："+e.message+"（價格未能核實）"}}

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
  if(st)st.textContent="Evelyn 更新緊 Finnhub 報價、持股新聞同事件日曆…";
  const headers={};
  if(window.__onecorpIdToken){const tok=await window.__onecorpIdToken();if(tok)headers.Authorization="Bearer "+tok}
  let okCount=0,failMsgs=[];
  for(const h of targets){
    try{
      const r=await fetch(ep+"?symbol="+encodeURIComponent(h.code),{headers});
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
          <button data-al-save="${h.id}" style="width:100%">儲存價位提醒</button>
          <p class="be-disclaimer">價位建議同預測唔係投資保證；到價只喺 App 內提示，目前未接後端即時推送。</p>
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
    renderTools();
    const st=$("#beStatus");if(st)st.textContent=`已儲存 ${h.code} 價位提醒（只限 App 內提示）。`;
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
    renderTools();
  });
}
function moreHtml(c,duty){
  let extra="";
  if(c.id==="alan")extra=alanBookReaderHtml()+`<div class="card"><h3>教材庫</h3>
    <div class="slide"><small>第 ${slideIdx+1}／${SLIDES.length} 頁</small><b>${SLIDES[slideIdx][0]}</b><p>${SLIDES[slideIdx][1]}</p></div>
    <div class="row" style="margin-top:10px"><button id="slidePrev">上一頁</button><button id="slideNext">下一頁</button></div>
    <h4>Podcast（廣東話）</h4><p class="hint">有廣東話文字稿；錄音只經廣東話 TTS 接口生成，冇廣東話聲就唔出聲，唔用普通話扮廣東話。</p>${exportRowHtml()}</div>`;
  if(c.id==="lucas")extra=window.OneCorpFeatures?window.OneCorpFeatures.lucasStudioHtml(episodes):"";
  if(c.id==="ryan")extra=window.OneCorpFeatures?window.OneCorpFeatures.ryanHealthHtml(healthLogs,fitness,todayKey()):"";
  if(c.id==="marcus")extra=moneyHtml();
  if(c.id==="evelyn")extra=watchHtml();
  return`<div class="card"><h3>自動工作</h3>
   <div class="duty"><div><b>${c.duty}</b><br><small>${esc(duty.schedule)}</small></div>
   <button class="switch ${duty.on?"on":""}" id="dutyToggle"><i></i></button></div>
   <label><small>時間表</small><select id="dutySchedule">
   ${["每日 08:30","每日","交易時段","每晚 21:00 對數","朝早訓練／20:00 check","全日跟進","每星期一 08:30"].map(s=>`<option ${s===duty.schedule?"selected":""}>${s}</option>`).join("")}
   </select></label>
   <button class="primary" id="dutyRun" style="width:100%">即刻做</button></div>${extra}`}
function bindMore(c){
  const duty=duties.find(d=>d.id===c.id);
  $("#dutyToggle").onclick=()=>{duty.on=!duty.on;store.set("duties",duties);window.OneCorpFeatures?.syncRemindersToServer?.().catch(()=>{});renderPeople();renderAll()};
  $("#dutySchedule").onchange=e=>{duty.schedule=e.target.value;store.set("duties",duties);window.OneCorpFeatures?.syncRemindersToServer?.().catch(()=>{});renderAll()};
  $("#dutyRun").onclick=()=>runDuty(c);
  if(c.id==="alan"){bindAlanBookReader();const slidePages=SLIDES.map(s=>({title:s[0],lines:[s[1]]}));bindExport(byId("alan"),slidePages,"Dr. Alan 教學");$("#slidePrev").onclick=()=>{slideIdx=(slideIdx+SLIDES.length-1)%SLIDES.length;renderPeople()};
    $("#slideNext").onclick=()=>{slideIdx=(slideIdx+1)%SLIDES.length;renderPeople()}}
  if(c.id==="lucas"&&window.OneCorpFeatures)window.OneCorpFeatures.bindLucasStudio(episodes,v=>store.set("episodes",v),renderPeople);
  if(c.id==="ryan"&&window.OneCorpFeatures)window.OneCorpFeatures.bindRyanHealth(healthLogs,v=>store.set("healthLogs",v),()=>{fitness[todayKey()]=!fitness[todayKey()];store.set("fitness",fitness)},todayKey(),()=>{renderPeople();renderAll()});
  if(c.id==="marcus")bindMoney(()=>renderPeople());
  if(c.id==="evelyn")bindWatch(()=>renderPeople())}
function moneyHtml(){
  maybeQueueMonthlySalaryDraft();
  const curMonth=hkMonthKey(Date.now());
  const curMonthShort=`${Number(curMonth.slice(5,7))}月`;
  const mFlow=calcCashflow(expenses,curMonth);
  const allFlow=calcCashflow(expenses,null);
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
   <p class="hint">自動接收八達通、AlipayHK、PayMe 同銀行轉賬草稿；同時支援隨時手動記帳同修改每筆金額、項目及收支類型。</p>

   <div class="subcard">
     <h4 style="margin:0 0 10px">手動快速記一筆</h4>
     <div class="btn-grid-2" style="margin-bottom:8px">
       <button type="button" class="${manualTxnKind==="expense"?"primary":""}" id="mkExpBtn">− 記開支</button>
       <button type="button" class="${manualTxnKind==="income"?"primary":""}" id="mkIncBtn">＋ 記收入</button>
     </div>
     <input id="manualMerch" placeholder="${manualTxnKind==="income"?"項目（例：出糧、朋友夾飯回水）":"項目（例：午餐、買日用品）"}" style="margin:0 0 8px">
     <div class="form-grid-2" style="margin-bottom:8px">
       <input id="manualAmt" type="number" step="0.01" inputmode="decimal" placeholder="金額 HK$">
       <input id="manualDate" type="date" value="${esc(manualTxnDate||todayKey())}">
     </div>
     <button type="button" class="primary" id="manualAddBtn" style="width:100%">${manualTxnKind==="income"?"＋ 立即記收入入帳":"− 立即記開支入帳"}</button>
   </div>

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

   <h4>待確認草稿（${drafts.length}）</h4><div id="draftList">
   ${drafts.map(d=>{
     const k=txnKind(d);
     const isEditing=String(editingDraftId)===String(d.id);
     return`<div class="card ${d.status==="疑似重複"?"attention":""}">
       <div class="ledger-head">
         <div class="ledger-main">${fmtSigned(d.amount,k)} <b>${esc(d.merchant)}</b></div>
         <span class="ledger-tag">${esc(d.source||"草稿")}</span>
       </div>
       <small class="ledger-sub">${esc(d.status)}・${hkDateIso(d.at)}</small>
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
   ${filtered.slice(0,60).map(e=>{
     const k=txnKind(e);
     const isEditing=String(editingExpId)===String(e.id);
     if(isEditing){
       return`<div class="ledger-item editing">
         <div class="ledger-sub" style="margin-bottom:6px">編輯已入帳項目（${esc(e.source||"記錄")}）</div>
         ${renderEditForm("ex",e)}
       </div>`;
     }
     return`<div class="ledger-row">
       <div class="ledger-info">
         <div class="ledger-line">${fmtSigned(e.amount,k)} <b class="ledger-merch">${esc(e.merchant)}</b></div>
         <small class="ledger-sub">${esc(e.source||"")}・${new Date(e.at).toLocaleString("zh-HK",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"})}</small>
       </div>
       <div class="ledger-actions">
         <button type="button" class="mini-btn" data-edit-exp="${e.id}">改</button>
         <button type="button" class="mini-btn danger-ghost" data-del-exp="${e.id}">刪</button>
       </div>
     </div>`;}).join("")||'<p class="hint">呢個篩選暫未有入帳記錄。</p>'}

   <div class="attention-box"><b>每晚對數提醒 21:00</b><br><small>未確認草稿 ${drafts.length} 筆；疑似重複 ${drafts.filter(d=>d.status==="疑似重複").length} 筆。</small></div></div>`}
function bindMoney(refresh){
  if(window.OneCorpFeatures?.bindPullPendingButton)window.OneCorpFeatures.bindPullPendingButton("pullPendingBtn");
  const mkE=$("#mkExpBtn"),mkI=$("#mkIncBtn");
  if(mkE)mkE.onclick=()=>{manualTxnKind="expense";refresh()};
  if(mkI)mkI.onclick=()=>{manualTxnKind="income";refresh()};
  const md=$("#manualDate");
  if(md)md.onchange=()=>{manualTxnDate=md.value||""};
  const ma=$("#manualAddBtn");
  if(ma)ma.onclick=()=>{
    const amt=Number(String($("#manualAmt")?.value||"").replace(/[^\d.]/g,""));
    const merch=String($("#manualMerch")?.value||"").trim()||(manualTxnKind==="income"?"手動收入／回水":"手動開支");
    const chosenDate=$("#manualDate")?.value||todayKey();
    if(!Number.isFinite(amt)||amt<=0)return;
    const ts=chosenDate===todayKey()?Date.now():hkDateToTs(chosenDate,Date.now());
    expenses.unshift({id:Date.now(),amount:Math.round(amt*100)/100,merchant:merch.slice(0,60),source:manualTxnKind==="income"?"手動收入":"手動開支",kind:manualTxnKind,at:ts,status:"已入帳"});
    expenses.sort((a,b)=>(b.at||0)-(a.at||0));
    manualTxnDate="";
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
    const dt=$("#drEditDate")?.value||"";
    if(!Number.isFinite(amt)||amt<=0)return;
    d.amount=Math.round(amt*100)/100;
    if(merch)d.merchant=merch.slice(0,60);
    d.kind=editKindBuf==="income"?"income":"expense";
    d.status=d.kind==="income"?"收入待確認":"待確認";
    if(dt)d.at=hkDateToTs(dt,d.at);
    editingDraftId=null;
    store.set("drafts",drafts);renderAll();refresh();
  });
  $$("[data-confirm]").forEach(b=>b.onclick=()=>{const i=drafts.findIndex(d=>d.id==b.dataset.confirm);
    if(i<0)return;
    const item=drafts.splice(i,1)[0];item.kind=txnKind(item);item.status="已入帳";
    if(String(editingDraftId)===String(item.id))editingDraftId=null;
    expenses.unshift(item);expenses.sort((a,b)=>(b.at||0)-(a.at||0));
    store.set("drafts",drafts);store.set("expenses",expenses);renderAll();refresh()});
  $$("[data-drop]").forEach(b=>b.onclick=()=>{
    if(String(editingDraftId)===String(b.dataset.drop))editingDraftId=null;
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
    const dt=$("#exEditDate")?.value||"";
    if(!Number.isFinite(amt)||amt<=0)return;
    e.amount=Math.round(amt*100)/100;
    if(merch)e.merchant=merch.slice(0,60);
    e.kind=editKindBuf==="income"?"income":"expense";
    if(dt)e.at=hkDateToTs(dt,e.at);
    expenses.sort((a,b)=>(b.at||0)-(a.at||0));
    editingExpId=null;
    store.set("expenses",expenses);renderAll();refresh();
  });
  $$("[data-del-exp]").forEach(b=>b.onclick=()=>{
    if(String(editingExpId)===String(b.dataset.delExp))editingExpId=null;
    expenses=expenses.filter(e=>e.id!=b.dataset.delExp);store.set("expenses",expenses);renderAll();refresh()});
}
function bindWatch(refresh){
  drawSparks();
  $$("[data-goto-be]").forEach(b=>b.onclick=openBreakevenTab);
  const fb=$("#finnhubBtn");if(fb)fb.onclick=refreshFinnhub;
  const add=$("#addStock");if(add)add.onclick=()=>{const code=$("#stockCode").value.trim().toUpperCase();if(!code)return;
    watch.unshift({code,buy:"待分析",target:"—",stop:"—",position:"—",worst:"—",risk:"待 Marcus 評估"});
    store.set("watch",watch);renderAll();refresh()};
  $$("[data-delstock]").forEach(b=>b.onclick=()=>{watch.splice(+b.dataset.delstock,1);store.set("watch",watch);refresh()})}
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
function openReport(task,tab){
  if(tab)reportTab=tab;
  const c=byId(task.colleague)||COLLEAGUES[0];
  const tabs=`<div class="person-tabs task-tabs">${["簡報","表格","對話","更多"].map(t=>{
    const n=t==="表格"&&c.id==="claire"&&RESTAURANTS.length?"表格 ("+RESTAURANTS.length+")":t==="對話"?"對話 ("+(task.feedback.length+1)+")":t;
    return`<button data-rtab="${t}" class="${reportTab===t?"on":""}">${n}</button>`}).join("")}</div>`;
  let body="";
  if(reportTab==="簡報"){
    const pages=reportPages(c,task),pg=pages[Math.min(reportPage,pages.length-1)];
    const actionShortcut=task.actionType==="ledger"?`<button class="primary" id="goActionTool">睇 Marcus 帳本</button>`:task.actionType==="calendar"?`<button class="primary" id="goActionTool">睇行事曆</button>`:task.actionType==="fitness"?`<button class="primary" id="goActionTool">睇 Ryan 健身</button>`:task.actionType==="bus"?`<button class="primary" id="goActionTool">打開 Nathan 即查${task.busLookup?.route?` ${esc(task.busLookup.route)} `:"巴士"}班次</button>`:"";
    const primarySticky=task.status==="等你批准"?`<button class="approve" id="approveBtn">批准・叫佢繼續</button>`:(actionShortcut||`<button class="primary" id="doneCloseBtn">明白・關閉</button>`);
    const pendDelRow=task.status==="等你批准"?`<button class="danger-ghost task-del-full" id="rpDelBtn">刪除呢項待批准事項</button>`:"";
    body=`<div class="present-wrap"><div class="present-stage" id="sheetPresentStage"></div>
    <div class="present-name">${c.name}<span>${c.role}</span></div></div>
    <div class="conclusion">${esc(task.report.split("\n")[0])}</div>
    <div class="report-card"><div class="rc-head"><b>${esc(pg.title)}</b><span>${Math.min(reportPage,pages.length-1)+1} / ${pages.length}</span></div>
    <div class="board">${pg.lines.map(esc).join("<br>")}</div>
    <div class="pager"><button id="rpPrev">← 上一頁</button><span class="pager-n">${Math.min(reportPage,pages.length-1)+1}／${pages.length}</span><button class="primary" id="rpNext">下一頁 →</button></div>
    ${exportRowHtml()}</div>
    <div class="sticky-actions"><div class="btn-grid-2">${primarySticky}<button id="toChat">俾意見</button></div>${pendDelRow}</div>`}
  else if(reportTab==="表格")body=`<h3>${c.name} 表格</h3><div id="sheetTable">${tableHtml(c)}</div>${exportRowHtml()}`;
  else if(reportTab==="對話")body=`
    <div class="card conv"><b>老闆：</b>${esc(task.text)}<br><small>${new Date(task.at).toLocaleString("zh-HK")}</small></div>
    <div class="card conv"><b>${c.name}：</b><details open><summary>收起回覆</summary><div class="board">${esc(task.report).replace(/\n/g,"<br>")}</div></details></div>
    ${task.feedback.map(f=>`<div class="card conv"><b>老闆意見：</b>${esc(f)}</div>`).join("")}
    <div class="chip-row">${["太貴，平衡啲","唔啱口味，換過","再俾多啲選擇","做得好"].map(x=>`<button class="chip fb-chip">${x}</button>`).join("")}</div>
    <textarea id="fbText" rows="2" placeholder="意見／叫 ${c.name} 點改？"></textarea>
    <button class="primary" id="fbBtn" style="width:100%">叫佢改</button>`;
  else body=`<div class="card"><h3>工作資料</h3>
    <div class="kv"><span>同事</span><b>${c.name}・${c.role}</b></div>
    <div class="kv"><span>狀態</span><b>${esc(task.status)}</b></div>
    <div class="kv"><span>時間</span><b>${new Date(task.at).toLocaleString("zh-HK")}</b></div>
    ${task.relay?.length?`<div class="kv"><span>接力</span><b>${task.relay.map(id=>byId(id).name).join(" → ")}</b></div>`:""}
    <h4>完整報告</h4><div class="board long-text">${esc(task.report).replace(/\n/g,"<br>")}</div>
    ${exportRowHtml()}
    <button class="danger" id="delTask" style="width:100%">刪除呢件工作</button>
    <p class="hint">連撳兩次確認刪除，唔會誤刪。</p></div>`;
  openSheet(`<p class="hint" style="margin:0 34px 6px 0">← ${c.name}・${c.role}｜${esc(task.status)}</p>
  <h2 class="task-title">${esc(task.text)}</h2>${tabs}${body}`);
  $$("[data-rtab]").forEach(b=>b.onclick=()=>openReport(task,b.dataset.rtab));
  bindExport(c,reportPages(c,task),c.name+" 匯報");
  if(reportTab==="簡報"){
    if(window.OneCorp3D)OneCorp3D.present($("#sheetPresentStage"),c);
    const n=reportPages(c,task).length;
    $("#rpPrev").onclick=()=>{reportPage=Math.max(0,reportPage-1);openReport(task)};
    $("#rpNext").onclick=()=>{reportPage=Math.min(n-1,reportPage+1);openReport(task)};
    const ab=$("#approveBtn");if(ab)ab.onclick=()=>{task.status="已批准";store.set("tasks",tasks);renderAll();openReport(task)};
    const dc=$("#doneCloseBtn");if(dc)dc.onclick=()=>$("#sheet").classList.add("hidden");
    const ga=$("#goActionTool");if(ga)ga.onclick=()=>{$("#sheet").classList.add("hidden");if(task.actionType==="bus"&&window.OneCorpFeatures?.openQuickBusLookup){window.OneCorpFeatures.openQuickBusLookup(task.busLookup?.route||"",task.busLookup?.stopKeyword||"");return}window.__onecorpOpenToolTab(task.actionType==="ledger"?"money":task.actionType==="calendar"?"calendar":task.actionType==="bus"?"trip":"fitness")};
    $("#toChat").onclick=()=>openReport(task,"對話");
    bindDeleteTaskBtn($("#rpDelBtn"),task.id,()=>$("#sheet").classList.add("hidden"));}
  if(reportTab==="表格"){bindTable(c,()=>openReport(task,"表格"));
    if(c.id==="evelyn")bindWatch(()=>openReport(task,"表格"))}
  if(reportTab==="對話"){
    $$(".fb-chip").forEach(b=>b.onclick=()=>{$("#fbText").value=b.textContent});
    $("#fbBtn").onclick=()=>{const v=$("#fbText").value.trim();if(!v)return;$("#fbText").value="";reviseTaskWithFeedback(task,v,()=>openReport(task,"對話"))}}
  if(reportTab==="更多"){
    bindDeleteTaskBtn($("#delTask"),task.id,()=>$("#sheet").classList.add("hidden"));}}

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
  {const pend=tasks.filter(t=>t.status==="等你批准").slice(0,3);
  $("#pendingBox").innerHTML=pend.length?`<h3 style="margin-top:16px">等你批准</h3>`+pend.map(t=>{const c=byId(t.colleague);
   return`<div class="task attention"><div class="task-who">${c?`<img class="mini-avatar" src="${colleaguePortraitUrl(c.id)}" alt="${esc(c.name)}" referrerpolicy="no-referrer" loading="lazy">`:""}<b>${c?esc(c.name)+"・"+esc(c.role):""}</b></div>${esc(t.text)}
   <br><small>${esc(t.report.split("\n")[0])}</small>
   <div class="row task-actions" style="margin-top:10px"><button class="approve" data-pend-approve="${t.id}">批准・叫佢繼續</button>
   <button data-pend-view="${t.id}">先睇報告</button>
   <button class="danger-ghost task-del-btn" data-pend-del="${t.id}">刪除</button></div></div>`}).join(""):"";
  $$("[data-pend-view]").forEach(b=>b.onclick=()=>{reportPage=0;openReport(tasks.find(t=>t.id==b.dataset.pendView),"簡報")});
  $$("[data-pend-approve]").forEach(b=>b.onclick=()=>{const t=tasks.find(t=>t.id==b.dataset.pendApprove);
   t.status="已批准";store.set("tasks",tasks);renderAll()});
  $$("[data-pend-del]").forEach(b=>bindDeleteTaskBtn(b,b.dataset.pendDel))}
  {const tDay=todayKey(),todayEvs=calendarEvents.filter(e=>e.date===tDay),hToday=healthLogs[tDay]||{};
  $("#todayBox").innerHTML=`
   <div class="kv"><span>今日行事曆</span><b>${todayEvs.length?esc(todayEvs.map(e=>`${e.time} ${e.title}`).slice(0,2).join("、")):"暫無行程"}</b></div>
   <div class="kv"><span>Claire 每日簡報</span><b>08:30 自動</b></div>
   <div class="kv"><span>Evelyn 盯盤</span><b>${watch.length} 隻</b></div>
   <div class="kv"><span>Marcus 對數</span><b>每晚 21:00（草稿 ${drafts.length}）</b></div>
   <div class="kv"><span>Ryan 健身與健康</span><b>${fitness[tDay]?"已打卡 ✓":"未打卡"}${hToday.steps?`｜${Number(hToday.steps).toLocaleString()} 步`:""}</b></div>`;}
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
    return`<div class="task ${t.status==="等你批准"?"attention":""}"><div class="task-who">${c?`<img class="mini-avatar" src="${colleaguePortraitUrl(c.id)}" alt="${esc(c.name)}" referrerpolicy="no-referrer" loading="lazy">`:""}<b>${c?esc(c.name):""}</b><span class="task-st-sep">｜</span><span>${esc(t.status)}</span></div>
    <b class="task-name">${esc(t.text)}</b><br><small>${esc(t.report.split("\n")[0])}</small>
    <br><small>${new Date(t.at).toLocaleString("zh-HK")}</small>
    <div class="row task-actions" style="margin-top:10px">${t.status==="等你批准"?`<button class="approve" data-task-approve="${t.id}">批准・叫佢繼續</button>`:""}
    <button data-task="${t.id}">先睇報告</button>
    <button class="danger-ghost task-del-btn" data-task-del="${t.id}">刪除</button></div></div>`}).join("")
    :`<div class="card empty"><p>呢個篩選之下未有工作。</p><button class="primary" id="emptyGo">去吩咐同事做新工作</button></div>`;
  const eg=$("#emptyGo");if(eg)eg.onclick=()=>$("#sophieBtn").click();
  $$("[data-task-approve]").forEach(b=>b.onclick=()=>{const t=tasks.find(t=>t.id==b.dataset.taskApprove);
    t.status="已批准";store.set("tasks",tasks);renderAll()});
  $$("[data-task]").forEach(b=>b.onclick=()=>{reportPage=0;openReport(tasks.find(t=>t.id==b.dataset.task),"簡報")});
  $$("[data-task-del]").forEach(b=>bindDeleteTaskBtn(b,b.dataset.taskDel));
  renderTools();
  if($("#view-settings")?.classList.contains("active"))renderSettings()}
function renderTools(){
  const tabs=[["calendar","行事曆"],["money","Marcus 記帳"],["trip","Nathan 路線"],["lucas","Lucas 分鏡"],["breakeven","解套追蹤"],["watch","Evelyn 盯盤"],["fitness","Ryan 健身"],["duties","自動工作"]];
  if(!tabs.some(([k])=>k===toolTab))toolTab="calendar";
  $("#toolTabs").innerHTML=tabs.map(([k,v])=>`<button class="chip ${k===toolTab?"on":""}" data-tool="${k}">${v}</button>`).join("");
  $$("[data-tool]").forEach(b=>b.onclick=()=>{toolTab=b.dataset.tool;renderTools()});
  const body=$("#toolBody");
  if(toolTab==="calendar"&&window.OneCorpFeatures){body.innerHTML=window.OneCorpFeatures.calendarHtml();window.OneCorpFeatures.bindCalendar(renderTools)}
  else if(toolTab==="money"){body.innerHTML=moneyHtml();bindMoney(renderTools)}
  else if(toolTab==="breakeven"){body.innerHTML=breakevenHtml();bindBreakeven()}
  else if(toolTab==="trip"&&window.OneCorpFeatures){
    body.innerHTML=window.OneCorpFeatures.nathanRouteHtml(tasks.filter(t=>t.colleague==="nathan").slice(0,5));
    window.OneCorpFeatures.bindNathanRoute(renderTools,txt=>createTask(byId("nathan"),txt));
  }
  else if(toolTab==="lucas"&&window.OneCorpFeatures){
    body.innerHTML=window.OneCorpFeatures.lucasStudioHtml(episodes);
    window.OneCorpFeatures.bindLucasStudio(episodes,v=>store.set("episodes",v),renderTools);
  }
  else if(toolTab==="fitness"&&window.OneCorpFeatures){
    body.innerHTML=window.OneCorpFeatures.ryanHealthHtml(healthLogs,fitness,todayKey());
    window.OneCorpFeatures.bindRyanHealth(healthLogs,v=>store.set("healthLogs",v),()=>{fitness[todayKey()]=!fitness[todayKey()];store.set("fitness",fitness)},todayKey(),()=>{renderTools();renderAll()});
  }
  else if(toolTab==="watch"){body.innerHTML=`<div class="card"><h3>Evelyn 盯盤</h3>${watchHtml()}</div>`;bindWatch(renderTools)}
  else if(toolTab==="duties"){body.innerHTML=`<div class="card"><h3>自動工作</h3>
    <p class="hint">有指令即刻做，冇指令都自己開工。每日 08:30 全公司自動工作；可開關、改時間、即刻做。</p>
    ${duties.map((d,i)=>{const c=byId(d.id);return`<div class="duty"><div><b>${c.name}</b><br><small>${c.duty}｜${esc(d.schedule)}</small></div>
    <div class="row" style="flex:0 0 auto;align-items:center"><button class="compact-btn" data-run="${i}">即刻做</button>
    <button class="switch ${d.on?"on":""}" data-duty="${i}"><i></i></button></div></div>`}).join("")}</div>`;
    $$("[data-duty]").forEach(b=>b.onclick=()=>{const d=duties[+b.dataset.duty];d.on=!d.on;store.set("duties",duties);window.OneCorpFeatures?.syncRemindersToServer?.().catch(()=>{});renderTools()});
    $$("[data-run]").forEach(b=>b.onclick=()=>runDuty(byId(duties[+b.dataset.run].id)))}}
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
    <div class="btn-grid-3"><button id="loginBtn" class="primary">登入</button><button id="registerBtn">註冊</button><button id="logoutBtn">登出</button></div></div>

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
    <label><small>預算偏好</small><input id="memBudget" placeholder="自己填，例：二人約 HK$500" value="${esc(memorySeed.budget)}"></label>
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
  if(ci)ci.onclick=async()=>{try{await navigator.clipboard.writeText(iu.textContent);ci.textContent="已複製 ✓"}
    catch{prompt("複製呢條連結：",iu.textContent)}};
  const sp=$("#setSlidePrev"),sn=$("#setSlideNext");
  if(sp)sp.onclick=()=>{slideIdx=(slideIdx+SLIDES.length-1)%SLIDES.length;renderSettings();const d=document.querySelectorAll(".settings-acc")[2];if(d)d.open=true};
  if(sn)sn.onclick=()=>{slideIdx=(slideIdx+1)%SLIDES.length;renderSettings();const d=document.querySelectorAll(".settings-acc")[2];if(d)d.open=true};
  if($("#pwaInstallBtn"))$("#pwaInstallBtn").onclick=async()=>{const p=window.__deferredInstallPrompt;if(!p)return;await p.prompt();await p.userChoice;window.__deferredInstallPrompt=null;renderSettings()};
  $("#memSave").onclick=()=>{memorySeed={avoid:$("#memAvoid").value,budget:$("#memBudget").value,style:$("#memStyle").value};
    store.set("memory",memorySeed);const n=$("#memSavedNote");if(n)n.textContent="固定偏好已儲存並同步！"};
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
  <p class="hint" style="text-align:center;margin-top:10px">用平時廣東話講想做咩，我自動分派俾啱嘅同事即刻做（記帳、行程、打卡直接完成，唔使逐件批准）。</p>
  <div class="chip-row">${["收到朋友過數38蚊","食午飯洗咗65蚊","搵餐廳","睇股票","今日運動打卡"].map(x=>`<button class="chip sophie-chip">${x}</button>`).join("")}</div>
  <textarea id="sophieText" rows="3" placeholder="例：啱啱收到朋友過數38蚊 ／ 聽晚7點提我銅鑼灣食飯"></textarea>
  <button class="primary" id="sophieGo" style="width:100%">交低俾 Sophie</button>`);
  if(window.OneCorp3D)OneCorp3D.present($("#sheetPresentStage"),byId("sophie"));
  $$(".sophie-chip").forEach(b=>b.onclick=()=>{$("#sophieText").value=b.textContent});
  $("#sophieGo").onclick=()=>{const v=$("#sophieText").value.trim();if(!v)return;
    createTask(assign(v),v,true)}};
$("#sheetClose").onclick=()=>$("#sheet").classList.add("hidden");
$("#sheet").addEventListener("click",e=>{if(e.target.id==="sheet")$("#sheet").classList.add("hidden")});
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
window.__onecorpSavePushPrefs=v=>{pushPrefs=v||{};store.set("pushPrefs",pushPrefs)};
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
const splash=$("#splash"),hide=()=>{if(!splash.isConnected)return;splash.style.opacity=0;setTimeout(()=>splash.remove(),480)};
splash.onclick=hide;
if(qs.has("preview")||imp||qs.get("view")||qs.get("tool")){splash.remove();
  const pc=byId(qs.get("present"));if(pc)colleagueSheet(pc,qs.get("tab")||"簡報");
  if(qs.get("view"))showView(qs.get("view"));
  if(qs.get("tool")){
    const t=qs.get("tool");
    if(t==="more"||t==="settings")showView("settings");
    else{toolTab=t;renderTools()}
  }
  if(qs.get("task")){const t=tasks.find(x=>x.id==qs.get("task"));if(t)openReport(t,qs.get("rtab")||"簡報")}
  if(qs.get("wsub")){workSub=qs.get("wsub");renderPeople()}}
else setTimeout(hide,2900);
if("serviceWorker" in navigator&&location.protocol.startsWith("http"))navigator.serviceWorker.register("sw.js").catch(()=>{});
/* 自動工作排程：app 開住時每分鐘檢查，到鐘自動開工（冇指令都做） */
setInterval(()=>{
  const now=new Date(),hhmm=String(now.getHours()).padStart(2,"0")+":"+String(now.getMinutes()).padStart(2,"0");
  const ran=store.get("dutyRan",{});
  duties.filter(d=>d.on).forEach(d=>{
    const m=d.schedule.match(/(\d{2}:\d{2})/);
    const due=m?m[1]===hhmm:(d.schedule.includes("交易時段")&&hhmm==="09:30");
    const key=d.id+":"+todayKey()+":"+hhmm;
    if(due&&!ran[key]){ran[key]=1;store.set("dutyRan",ran);runDuty(byId(d.id))}});
},60000);
window.__onecorpHydrateFromCloud=function(cloudData){
  if(!cloudData||typeof cloudData!=="object")return;
  const saveLocal=(k,v)=>{try{localStorage.setItem("onecorp:"+k,JSON.stringify(v))}catch{}};
  if(Array.isArray(cloudData.tasks)){tasks=cloudData.tasks;saveLocal("tasks",tasks)}
  if(Array.isArray(cloudData.drafts)){drafts=cloudData.drafts;saveLocal("drafts",drafts)}
  if(Array.isArray(cloudData.expenses)){expenses=cloudData.expenses;saveLocal("expenses",expenses)}
  if(Array.isArray(cloudData.watch)){watch=cloudData.watch;saveLocal("watch",watch)}
  if(Array.isArray(cloudData.holdings)){holdings=cloudData.holdings;saveLocal("holdings",holdings)}
  if(Array.isArray(cloudData.calendar)){calendarEvents=cloudData.calendar;saveLocal("calendar",calendarEvents)}
  if(Array.isArray(cloudData.commuteAlerts)){commuteAlerts=cloudData.commuteAlerts;saveLocal("commuteAlerts",commuteAlerts)}
  if(cloudData.healthLogs&&typeof cloudData.healthLogs==="object"&&!Array.isArray(cloudData.healthLogs)){healthLogs=cloudData.healthLogs;saveLocal("healthLogs",healthLogs)}
  if(cloudData.pushPrefs&&typeof cloudData.pushPrefs==="object"&&!Array.isArray(cloudData.pushPrefs)){pushPrefs=cloudData.pushPrefs;saveLocal("pushPrefs",pushPrefs)}
  if(Array.isArray(cloudData.duties)&&cloudData.duties.length){duties=cloudData.duties;saveLocal("duties",duties)}
  if(cloudData.fitness&&typeof cloudData.fitness==="object"&&!Array.isArray(cloudData.fitness)){fitness=cloudData.fitness;saveLocal("fitness",fitness)}
  if(Array.isArray(cloudData.episodes)){episodes=cloudData.episodes;saveLocal("episodes",episodes)}
  if(cloudData.memory&&typeof cloudData.memory==="object"&&!Array.isArray(cloudData.memory)){memorySeed=cloudData.memory;saveLocal("memory",memorySeed)}
  if(Array.isArray(cloudData.agentMemories)){agentMemories=cloudData.agentMemories;saveLocal("agentMemories",agentMemories)}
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
  const opts=[["new","最新 → 最舊"],["old","最舊 → 最新"],["long","最長 → 最短"],["short","最短 → 最長"],["random","🔀 隨機"]];
  return `<div class="sp-sortrow"><label>排序</label><select id="cinBossSortSel">${opts.map(o=>`<option value="${o[0]}"${cinBossSort===o[0]?" selected":""}>${o[1]}</option>`).join("")}</select><button type="button" id="cinBossShuffleBtn" class="sp-shufflebtn" aria-label="隨機排序">🔀</button></div>`;
}
function cinBossCardHtml(v){
  return `<article class="sp-card" data-vid="${esc(v.id)}"><div class="sp-cover">${v.coverUrl?`<img src="${esc(v.coverUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`:"🎬"}<i>${esc(v.durationLabel)}</i></div><p>${esc(v.title)}</p><small>${v.creator?`<button type="button" class="sp-creatorlink" data-c="${esc(v.creator)}">${esc(v.creator)}</button> · `:""}${esc(v.region||"VKVideo")}</small></article>`;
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
      <button type="button" id="cinBossStagePlay" class="sp-btn" style="position:relative;z-index:2">▶ 播放</button>
    </div>
    <h1>${esc(v.title)}</h1>
    <p class="sp-meta">${v.creator?`<button type="button" class="sp-creatorlink" data-c="${esc(v.creator)}">${esc(v.creator)}</button> · `:""}${esc(v.region||"未分類")} · ${esc(v.durationLabel)} · VKVideo</p>
    <div class="sp-chips">${v.topics.map(t=>`<span class="sp-chip">${esc(t)}</span>`).join("")}</div>
    <div class="sp-actions">
      <button type="button" id="cinBossActPlay" class="sp-btn">▶ 播放</button>
      <button type="button" id="cinBossFavBtn" class="sp-btn2">${isFav?"♥ 已收藏":"♡ 收藏"}</button>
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
    if(b)b.textContent=cinBossFavs.has(v.id)?"♥ 已收藏":"♡ 收藏";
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
          <button type="button" id="cinBossHeroOpen" class="sp-btn">▶ 詳情／播放</button>
          <button type="button" id="cinBossHeroShuf" class="sp-btn2">🔀 換一條</button>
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
        <div class="sp-searchbar"><span class="mag">🔍</span><input id="cinBossQ" type="search" value="${esc(cinBossQ)}" placeholder="片名、創作者、分類…"></div>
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
          <span class="mag">🔍</span>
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
          <button type="button" id="cinBossQuickSearch" class="cin-boss-mag" aria-label="搜尋">🔍</button>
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
