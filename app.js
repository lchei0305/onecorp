"use strict";
const COLLEAGUES=[
{id:"claire",name:"Claire",role:"幕僚長 COS",bg:"#e8c39a",duty:"每日簡報、餐廳搜尋",keys:["餐廳","簡報","總結","安排","計劃","排名"]},
{id:"marcus",name:"Marcus",role:"財務長 CFO",bg:"#b8c7d9",duty:"記帳、預算、風險",keys:["記帳","錢","預算","開支","付款","風險","對數"]},
{id:"evelyn",name:"Evelyn",role:"投資長 CIO",bg:"#d9b8c7",duty:"股票盯盤、投資建議",keys:["股票","投資","股價","買入","賣出","盯盤"]},
{id:"alan",name:"Dr. Alan",role:"私人導師",bg:"#c7d9b8",duty:"教學、教材庫",keys:["教","學","解釋","功課","ppt","podcast"]},
{id:"vance",name:"Master Vance",role:"風水師",bg:"#d9cfa8",duty:"風水、擇日",keys:["風水","擇日","運程"]},
{id:"nathan",name:"Nathan",role:"營運長 COO",bg:"#a8d0d9",duty:"交通、行程、營運",keys:["交通","巴士","地鐵","行程","去邊","營運"]},
{id:"lucas",name:"Lucas",role:"編劇導演",bg:"#d9a8a8",duty:"AI 短劇工作室",keys:["短劇","劇本","拍片","故事","短片"]},
{id:"victoria",name:"Victoria",role:"Career Coach",bg:"#e6d3a3",duty:"事業、面試",keys:["工作","事業","面試","履歷","cv"]},
{id:"harrison",name:"Dr. Harrison",role:"心理醫生",bg:"#b8b8d9",duty:"心理、情緒",keys:["心情","壓力","唔開心","焦慮","情緒"]},
{id:"sophie",name:"Sophie",role:"秘書",bg:"#f0c8a8",duty:"自動分派、跟進匯報",keys:[]},
{id:"ryan",name:"Coach Ryan",role:"健身教練",bg:"#a8d9b0",duty:"運動、健康習慣",keys:["運動","健身","跑步","健康","減肥","訓練"]}];
const RESTAURANTS=[
["Pica Pica","西營盤","西班牙","約 HK$425–443（未計飲品）","官方餐牌已核實；份量要留意"],
["Flames","黃埔","西餐","約 HK$403","餐湯要確認非海鮮；除夕每人 HK$100 信用卡保證"],
["Wow Pasta","土瓜灣","意粉","約 HK$515","前菜要確認換非海鮮"],
["Yappari Steak","尖沙咀","石燒牛扒","約 HK$418","全肉路線；氣氛較 casual"],
["鳥貴族","尖沙咀","燒鳥","約 HK$471","避明太子同海鮮串；可能排隊"],
["Samsen 泰館","上環","泰國菜","約 HK$561","兩個人大機會 walk-in；調味先問"],
["Fugazzi Pizzeria Napoletana","啟德","薄餅意粉","約 HK$520","單點控制預算"],
["天澗壽喜屋","尖沙咀","壽喜燒","約 HK$566","刺身要確認換非海鮮"],
["Comfy by Chef's Stage","觀塘","西餐","約 HK$466–491","蜆湯／明太子要確認換走"],
["Corner 90","觀塘","西餐","約 HK$466–491","估計價，條款未核實"],
["BÀRBAR","灣仔","西班牙","約 HK$590","控制點餐先入預算"],
["Outdark","尖沙咀","韓國菜","約 HK$596","部分舊價，要再核實"]];
const SLIDES=[["OneCorp 點用","11 位同事坐喺辦公室，撳邊位就吩咐邊位。"],["同事分工","Claire 簡報、Marcus 記帳、Evelyn 盯盤、Sophie 分派、Ryan 教練。"],["點吩咐","撳底部 ＋ 搵 Sophie，或者直接撳同事打字。"],["自動工作","每日 08:30 開工，可開關、改時間、即刻做。"],["Marcus 記帳","貼通知、截圖或捷徑連結，先出草稿，你確認先入帳。"],["Evelyn + Marcus","盯盤建議交 Marcus 查風險，Claire 再總結。"],["報告批准","結論先行、精簡卡片；下面俾老闆意見叫同事改。"],["定時工作","排程會即刻確認，可暫停、改頻率、取消。"],["紅線","郁錢、買賣、訂位停低等你批准；唔虛構資料。"],["開工","有咩想做，撳 ＋ 交俾 Sophie。"]];
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const store={get(k,d){try{return JSON.parse(localStorage.getItem("onecorp:"+k))??d}catch{return d}},
 set(k,v){localStorage.setItem("onecorp:"+k,JSON.stringify(v));if(window.__onecorpFirestoreSync)window.__onecorpFirestoreSync(k,v).catch(()=>{})}};
let tasks=store.get("tasks",[]),drafts=store.get("drafts",[]),expenses=store.get("expenses",[]),
 watch=store.get("watch",[{code:"NVDA",buy:"待分析",target:"—",stop:"—",position:"—",worst:"—",risk:"待 Marcus 評估"}]),
 duties=store.get("duties",null),fitness=store.get("fitness",{}),episodes=store.get("episodes",[]),
 memorySeed=store.get("memory",null),toolTab="money",taskFilter="全部",taskColleague="全部",reportTab="簡報",tablePage=0,slideIdx=0;
if(!duties){duties=COLLEAGUES.map(c=>({id:c.id,on:true,schedule:c.id==="claire"?"每日 08:30":c.id==="evelyn"?"交易時段":c.id==="marcus"?"每晚 21:00 對數":c.id==="ryan"?"朝早訓練／20:00 check":c.id==="sophie"?"全日跟進":"每日"}));store.set("duties",duties)}
if(!memorySeed){memorySeed={avoid:"生蠔、海鮮為主",budget:"二人約 HK$600",style:"電話優先、精簡卡片、結論先行"};store.set("memory",memorySeed)}
if(!tasks.length){tasks=[
 {id:3,colleague:"evelyn",text:"股票觀察重點匯報",at:Date.now()-3600e3,status:"等你批准",relay:["marcus","claire"],feedback:[],
  report:"你觀察緊嘅股票，重點喺晒呢度。\n未接行情 API：價格未能核實，唔虛構股價新聞。\n建議買入區／目標／止蝕要等真行情接好先定，唔自動買賣。"},
 {id:2,colleague:"claire",text:"12月31日晚餐排名",at:Date.now()-7200e3,status:"等你批准",relay:[],feedback:[],
  report:"結論先行：47 間入面 Pica Pica 排第一，約 HK$425–443 未計飲品。\n空位同節日條款未核實，未訂位。"},
 {id:1,colleague:"claire",text:"每日簡報",at:Date.now()-10800e3,status:"等你批准",relay:[],feedback:[],
  report:"結論先行：今日 3 件等你批准。\n自動工作每日 08:30 開工。"}];
 store.set("tasks",tasks)}
const esc=s=>String(s??"").replace(/[&<>\"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[m]));
const money=n=>"HK$"+Number(n).toFixed(2), byId=id=>COLLEAGUES.find(c=>c.id===id);
const todayKey=()=>new Date().toISOString().slice(0,10);

/* ---- Marcus 付款解析 ---- */
function parsePayment(text){
  const t=String(text||"").trim();if(!t)return null;
  if(/退款|退回|refund/i.test(t)){const m=t.match(/(?:HKD|HK\$|港幣)\s*([\d,]+\.?\d*)/i);
    if(m)return{amount:+m[1].replace(/,/g,""),merchant:"退款（唔當開支）",source:"退款通知",raw:t,refund:true}}
  let m=t.match(/\[AlipayHK\][\s\S]*?(?:支付|付款|扣款)\s*HKD\s*([\d,]+\.?\d*)/i)||t.match(/AlipayHK[\s\S]*?HKD\s*([\d,]+\.?\d*)/i);
  if(m)return{amount:+m[1].replace(/,/g,""),merchant:(t.match(/通過\s*(.+?)\s*授權/)||[])[1]||"AlipayHK",source:"AlipayHK 短訊",raw:t};
  m=t.match(/你已付款給\s*(.+?)(?:\s|。|\n)[\s\S]*?港幣\s*([\d,]+\.?\d*)/);
  if(m)return{amount:+m[2].replace(/,/g,""),merchant:m[1].trim(),source:"PayMe Gmail",raw:t};
  m=t.match(/增值[：:]\s*\+?HK\$\s*([\d,]+\.?\d*)/);
  if(m)return{amount:+m[1].replace(/,/g,""),merchant:"八達通增值",source:"八達通",raw:t};
  if(/八達通/.test(t)&&/沒有收費/.test(t))return{amount:0,merchant:"八達通（沒有收費）",source:"八達通",raw:t,ignore:true};
  m=t.match(/(?:HKD|HK\$|港幣)\s*([\d,]+\.?\d*)/i);
  if(m)return{amount:+m[1].replace(/,/g,""),merchant:"未識別商戶",source:"通知",raw:t};
  return null}
function addDraft(text,silent){
  const p=parsePayment(text);
  if(!p){if(!silent)alert("認唔到金額，請貼完整付款通知。");return false}
  if(p.ignore){if(!silent)alert("呢筆沒有收費，唔使記帳。");return false}
  const now=Date.now();
  const dup=[...drafts,...expenses].some(x=>x.amount===p.amount&&x.merchant===p.merchant&&Math.abs(now-(x.at||0))<10*60*1000);
  drafts.unshift({...p,id:now,at:now,status:p.refund?"退款待確認":dup?"疑似重複":"待確認"});
  store.set("drafts",drafts);renderAll();
  if(dup&&!silent)alert("疑似重複：同一金額商戶短時間出現兩次，請確認先入帳。");
  return true}

/* ---- Gemini 後端（只經 endpoint，key 唔入前端）---- */
async function askGemini(colleague,prompt){
  const ep=window.ONECORP_CONFIG?.geminiEndpoint;if(!ep)return null;
  const headers={"Content-Type":"application/json"};
  if(window.__onecorpIdToken)headers.Authorization="Bearer "+await window.__onecorpIdToken();
  const r=await fetch(ep,{method:"POST",headers,body:JSON.stringify({colleague:colleague.id,role:colleague.role,prompt,memory:memorySeed})});
  if(!r.ok)throw new Error("Gemini endpoint "+r.status);
  return(await r.json()).text}
function assign(text){let best=null,score=0;
  for(const c of COLLEAGUES){const s=c.keys.filter(k=>text.toLowerCase().includes(k)).length;if(s>score){score=s;best=c}}
  return best||byId("claire")}
function relayFor(c,text){
  if(c.id==="evelyn")return["marcus","claire"];
  if(c.id==="claire"&&/餐廳/.test(text))return["marcus"];
  if(c.id==="marcus")return["claire"];
  if(c.id==="ryan")return["harrison"];
  return[]}
async function createTask(colleague,text,viaSophie){
  const task={id:Date.now(),colleague:colleague.id,text,at:Date.now(),status:"進行中",report:"",feedback:[],relay:relayFor(colleague,text)};
  tasks.unshift(task);store.set("tasks",tasks);renderAll();
  let report=null;try{report=await askGemini(colleague,text)}catch(e){console.warn(e)}
  const relayTxt=task.relay.length?`\n接力：${task.relay.map(id=>byId(id).name).join(" → ")} 會跟進查核同總結。`:"";
  task.report=report||`結論先行：已收到「${text}」，${colleague.name} 開工跟進。\n狀態：${viaSophie?"Sophie 已分派俾 "+colleague.name+"，":""}未接 Gemini 後端之前係本機示範報告，唔會虛構資料。${relayTxt}\n紅線：郁錢、買賣、訂位停低等你批准。`;
  task.status="等你批准";store.set("tasks",tasks);renderAll();openReport(task);
  return task}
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
  if(c.id==="claire")pages.push({title:"餐廳表格（排名前列）",lines:RESTAURANTS.slice(0,6).map(r=>`${r[0]}｜${r[1]}｜${r[3]}`)});
  if(c.id==="evelyn")pages.push({title:"盯盤表格",lines:watch.map(w=>`${w.code}｜買入區 ${w.buy}｜目標 ${w.target}｜止蝕 ${w.stop}｜價格未能核實（待接 Finnhub）`)});
  if(c.id==="marcus")pages.push({title:"記帳表格",lines:[...drafts,...expenses].slice(0,8).map(x=>`${x.merchant}｜${money(x.amount)}｜${x.status||"已入帳"}`)});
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
function renderPeople(){
  const c=byId(selectedId),last=tasks.find(t=>t.colleague===c.id),duty=duties.find(d=>d.id===c.id);
  const workN=tasks.filter(t=>t.colleague===c.id).length;
  $("#peopleList").innerHTML=COLLEAGUES.map(x=>{const n=pendingBy(x.id);
    return`<button data-id="${x.id}" class="${x.id===selectedId?"on":""}">${x.name}${n?`<span class="cnt">${n}</span>`:""}</button>`}).join("");
  $$("#peopleList [data-id]").forEach(b=>b.onclick=()=>{selectedId=b.dataset.id;peopleTab="簡報";reportPage=0;renderPeople();window.scrollTo(0,0)});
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
      <div class="row"><button class="approve" id="approveBtn">批准</button><button id="fbBtn">叫 ${c.name} 改</button></div>
    </div>`}
  else if(peopleTab==="吩咐")body=`<div class="present-wrap"><div class="present-stage" id="presentStage"></div>
      <div class="present-name">${c.name}<span>${c.role}</span></div></div>
    <div class="card"><h3>吩咐 ${c.name}</h3><p class="hint">${c.duty}。做完寫報告等你批准。</p>
    <textarea id="orderText" rows="3" placeholder="吩咐 ${c.name} 做咩？"></textarea>
    <button class="primary" id="orderBtn" style="width:100%">交俾 ${c.name}</button></div>`;
  else body=`<div class="chip-row">${["表格","對話","更多"].map(t=>`<button class="chip ${workSub===t?"on":""}" data-wsub="${t}">${t}</button>`).join("")}</div>
    <div id="workBody"></div>`;
  $("#colleagueBody").innerHTML=tabs+body;
  $$("[data-ptab]").forEach(b=>b.onclick=()=>{peopleTab=b.dataset.ptab;renderPeople()});
  if(peopleTab==="簡報"||peopleTab==="吩咐"){
    if(window.OneCorp3D)OneCorp3D.present($("#presentStage"),c);
    $$(".fb-chip").forEach(b=>b.onclick=()=>{$("#fbText").value=b.textContent});
    const rp=$("#rpPrev"),rn=$("#rpNext"),nPages=reportPages(c,last).length;
    if(rp)rp.onclick=()=>{reportPage=Math.max(0,reportPage-1);renderPeople()};
    if(rn)rn.onclick=()=>{reportPage=Math.min(nPages-1,reportPage+1);renderPeople()};
    bindExport(c,reportPages(c,last),c.name+" 匯報");
    const ab=$("#approveBtn");if(ab)ab.onclick=()=>{if(last){last.status="已批准";store.set("tasks",tasks);renderAll();renderPeople()}};
    const fb=$("#fbBtn");if(fb)fb.onclick=()=>{const v=$("#fbText").value.trim();if(!v||!last)return;
      last.feedback.push(v);last.report+="\\n已按老闆意見修訂："+v;last.status="等你批准";store.set("tasks",tasks);renderAll();renderPeople()};
    const ob=$("#orderBtn");if(ob)ob.onclick=()=>{const v=$("#orderText").value.trim();if(v)createTask(c,v)}}
  if(peopleTab==="工作"){
    $$("[data-wsub]").forEach(b=>b.onclick=()=>{workSub=b.dataset.wsub;renderPeople()});
    const wb=$("#workBody");
    if(workSub==="表格"){wb.innerHTML=`<h3>${c.name} 表格</h3>`+tableHtml(c);bindTable(c)}
    else if(workSub==="對話"){const mine=tasks.filter(t=>t.colleague===c.id);
      wb.innerHTML=mine.length?mine.map(t=>`<div class="card conv"><b>老闆：</b>${esc(t.text)}<br><small>${new Date(t.at).toLocaleString("zh-HK")}｜${esc(t.status)}</small><details><summary>展開 ${c.name} 回覆</summary><div class="board">${esc(t.report).replace(/\n/g,"<br>")}</div></details>${t.feedback.map(f=>`<p class="fb-line">老闆意見：${esc(f)}</p>`).join("")}</div>`).join("")+`<div class="card"><h3>俾意見</h3><div class="chip-row">${["太貴，平衡啲","唔啱口味，換過","再俾多啲選擇","做得好"].map(x=>`<button class="chip conv-chip">${x}</button>`).join("")}</div><textarea id="convFb" rows="2" placeholder="意見／叫 ${c.name} 點改？"></textarea><button class="primary" id="convFbBtn" style="width:100%">叫佢改</button></div>`:'<p class="hint">未有對話，撳「吩咐」開工。</p>';
      $$(".conv-chip").forEach(b=>b.onclick=()=>{$("#convFb").value=b.textContent});
      const cfb=$("#convFbBtn");if(cfb)cfb.onclick=()=>{const v=$("#convFb").value.trim(),t=mine[0];if(!v||!t)return;t.feedback.push(v);t.report+="\n已按老闆意見修訂："+v;t.status="等你批准";store.set("tasks",tasks);renderAll();renderPeople()}}
    else{wb.innerHTML=moreHtml(c,duty);bindMore(c)}}}
let workSub="表格";
function tableHtml(c){
  if(c.id==="claire"){
    const per=4,pages=Math.ceil(RESTAURANTS.length/per),rows=RESTAURANTS.slice(tablePage*per,tablePage*per+per);
    return`<p class="hint">12月31日晚餐候選（清單共 47 間，呢度顯示排名前 ${RESTAURANTS.length} 間）。二人約 HK$600、唔食生蠔海鮮；空位同節日條款未核實，未訂位。</p>
    ${rows.map((r,i)=>`<div class="card rest-row" style="margin:10px 0"><span class="rank">${tablePage*per+i+1}</span><div class="rest-main"><b>${esc(r[0])}</b><br><small>${esc(r[1])}・${esc(r[2])}</small>
    <div class="kv"><span>估計二人</span><b>${esc(r[3])}</b></div>
    <p class="hint">${esc(r[4])}</p>
    <div class="row"><a class="btn" target="_blank" rel="noopener" href="https://www.openrice.com/zh/hongkong/restaurants?what=${encodeURIComponent(r[0])}">OpenRice ↗</a>
    <a class="btn" target="_blank" rel="noopener" href="https://www.instagram.com/explore/search/keyword/?q=${encodeURIComponent(r[0]+" Hong Kong")}">IG ↗</a></div></div></div>`).join("")}
    <div class="row" style="margin-top:10px"><button id="pgPrev" ${tablePage===0?"disabled":""}>上一頁</button>
    <button disabled>第 ${tablePage+1}／${pages} 頁</button>
    <button id="pgNext" ${tablePage>=pages-1?"disabled":""}>下一頁</button></div>
    <button class="primary" id="csvBtn" style="width:100%;margin-top:10px">下載 CSV</button>`}
  if(c.id==="marcus")return`<table><tr><th>項目</th><th>金額</th><th>狀態</th></tr>
    ${[...drafts,...expenses].slice(0,12).map(x=>`<tr><td>${esc(x.merchant)}</td><td>${money(x.amount)}</td><td>${esc(x.status||"已入帳")}</td></tr>`).join("")||'<tr><td colspan="3">未有記錄</td></tr>'}</table>`;
  if(c.id==="evelyn")return watchHtml();
  return`<table><tr><th>項目</th><th>內容</th></tr><tr><td>職責</td><td>${c.duty}</td></tr>
  <tr><td>自動工作</td><td>${esc(duties.find(d=>d.id===c.id).schedule)}</td></tr>
  <tr><td>紅線</td><td>郁錢／買賣／訂位等老闆批准</td></tr></table>`}
function bindTable(c,refresh){refresh=refresh||renderPeople;
  if(c.id!=="claire")return;
  const prev=$("#pgPrev"),next=$("#pgNext");
  if(prev)prev.onclick=()=>{tablePage--;refresh()};
  if(next)next.onclick=()=>{tablePage++;refresh()};
  $("#csvBtn").onclick=()=>{
    const csv="餐廳,地區,菜式,估計二人,備註\n"+RESTAURANTS.map(r=>r.map(x=>'"'+x.replace(/"/g,'""')+'"').join(",")).join("\n");
    const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["\ufeff"+csv],{type:"text/csv"}));
    a.download="onecorp-restaurants.csv";a.click();URL.revokeObjectURL(a.href)}}
function watchHtml(){
  return`<p class="warn">未接 Finnhub 行情，價格未能核實。唔虛構、唔自動買賣。接好後端就會顯示真價、來源同時間。</p>
  <button class="primary" id="finnhubBtn" style="width:100%">更新行情（Finnhub）</button>
  <p class="hint" id="finnhubStatus"></p>
  ${watch.map((w,i)=>`<div class="card"><b>${esc(w.code)}</b> ${w.price?`<span>${esc(w.price)}（${esc(w.source||"Finnhub")}・${esc(w.at||"")}）</span>`:'<span class="warn">價格未能核實</span>'}
   <div class="kv"><span>建議買入區</span><b>${esc(w.buy)}</b></div>
   <div class="kv"><span>目標賣出價</span><b>${esc(w.target)}</b></div>
   <div class="kv"><span>止蝕</span><b>${esc(w.stop)}</b></div>
   <div class="kv"><span>注碼</span><b>${esc(w.position)}</b></div>
   <div class="kv"><span>最壞虧損</span><b>${esc(w.worst)}</b></div>
   <div class="kv"><span>風險</span><b>${esc(w.risk)}</b></div>
   <canvas class="spark" width="640" height="220" style="width:100%"></canvas>
   <small>實線：歷史趨勢（示意，未接 Finnhub）；虛線：預測趨勢同範圍，<b>預測唔係保證</b>。</small>
   <br><button data-delstock="${i}">移除</button></div>`).join("")}
  <div class="row"><input id="stockCode" placeholder="股票代號 例 NVDA"><button class="primary" id="addStock">加入盯盤</button></div>`}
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
  if(!ep){if(st)st.textContent="未接 Finnhub 後端：價格未能核實，唔虛構。填 config.js finnhubEndpoint（key 放 Firebase Secret）後再試。";return}
  if(st)st.textContent="Finnhub 更新緊…";
  try{const headers={};
    if(window.__onecorpIdToken)headers.Authorization="Bearer "+await window.__onecorpIdToken();
    for(const w of watch){
      const r=await fetch(ep+"?symbol="+encodeURIComponent(w.code),{headers});
      if(!r.ok)throw new Error("Finnhub endpoint "+r.status);
      const q=await r.json();
      w.price=q.price;w.source=q.source||"Finnhub";w.at=q.at||new Date().toISOString()}
    store.set("watch",watch);renderAll();
    const st2=$("#finnhubStatus");if(st2)st2.textContent="已更新：來源 Finnhub，時間 "+new Date().toLocaleString("zh-HK");
  }catch(e){if(st)st.textContent="Finnhub 更新失敗："+e.message+"（價格未能核實）"}}
function moreHtml(c,duty){
  let extra="";
  if(c.id==="alan")extra=`<div class="card"><h3>教材庫</h3>
    <div class="slide"><small>第 ${slideIdx+1}／${SLIDES.length} 頁</small><b>${SLIDES[slideIdx][0]}</b><p>${SLIDES[slideIdx][1]}</p></div>
    <div class="row" style="margin-top:10px"><button id="slidePrev">上一頁</button><button id="slideNext">下一頁</button></div>
    <h4>Podcast（廣東話）</h4><p class="hint">有廣東話文字稿；錄音只經廣東話 TTS 接口生成，冇廣東話聲就唔出聲，唔用普通話扮廣東話。</p>${exportRowHtml()}</div>`;
  if(c.id==="lucas")extra=`<div class="card"><h3>短劇工作室</h3>
    <textarea id="dramaIdea" rows="2" placeholder="俾個短劇意念 Lucas"></textarea>
    <button class="primary" id="dramaBtn" style="width:100%">生成劇本＋分鏡</button>
    <div id="episodeList">${episodes.map(e=>`<p><b>${esc(e.title)}</b><br><small>${esc(e.scenes)}</small><br><span class="warn">AI 短片生成要接後端，未接之前唔扮有片播。</span></p>`).join("")}</div></div>`;
  if(c.id==="ryan"){const done=fitness[todayKey()];
    extra=`<div class="card"><h3>今日訓練</h3><p>朝早：快走 20 分鐘＋深蹲 3 組。夜晚 20:00 習慣 check。</p>
    <button class="${done?"approve":"primary"}" id="fitBtn" style="width:100%">${done?"今日已打卡 ✓":"完成打卡"}</button>
    <p class="hint">連續記錄：${Object.keys(fitness).length} 日</p></div>`}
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
  $("#dutyToggle").onclick=()=>{duty.on=!duty.on;store.set("duties",duties);renderPeople();renderAll()};
  $("#dutySchedule").onchange=e=>{duty.schedule=e.target.value;store.set("duties",duties);renderAll()};
  $("#dutyRun").onclick=()=>runDuty(c);
  if(c.id==="alan"){const slidePages=SLIDES.map(s=>({title:s[0],lines:[s[1]]}));bindExport(byId("alan"),slidePages,"Dr. Alan 教學");$("#slidePrev").onclick=()=>{slideIdx=(slideIdx+SLIDES.length-1)%SLIDES.length;renderPeople()};
    $("#slideNext").onclick=()=>{slideIdx=(slideIdx+1)%SLIDES.length;renderPeople()}}
  if(c.id==="lucas")$("#dramaBtn").onclick=()=>{const v=$("#dramaIdea").value.trim();if(!v)return;
    episodes.unshift({title:v,scenes:"第1幕開場 → 第2幕衝突 → 第3幕反轉 → 第4幕結尾（分鏡待生成短片）"});
    store.set("episodes",episodes);renderPeople()};
  if(c.id==="ryan")$("#fitBtn").onclick=()=>{fitness[todayKey()]=!fitness[todayKey()];store.set("fitness",fitness);renderPeople()};
  if(c.id==="marcus")bindMoney(()=>renderPeople());
  if(c.id==="evelyn")bindWatch(()=>renderPeople())}
function moneyHtml(){
  const total=expenses.filter(e=>!e.refund).reduce((s,e)=>s+e.amount,0);
  return`<div class="card"><h3>Marcus 快速記帳</h3>
   <p class="hint">貼通知、揀截圖或用捷徑連結，先出草稿。你確認，先入帳。退款唔當開支。</p>
   <textarea id="importText" rows="3" placeholder="例：[AlipayHK]於…支付 HKD58.00"></textarea>
   <div class="row"><button class="primary" id="importBtn">整草稿</button>
   <label style="flex:1"><span class="chip" style="display:block;text-align:center;padding:11px">揀截圖</span>
   <input id="shotFile" type="file" accept="image/*" hidden></label></div>
   <div id="shotPreview"></div>
   <div class="chip-row">${[20,50,100,200].map(n=>`<button class="chip amt-chip" data-amt="${n}">HK$${n}</button>`).join("")}</div>
   <h4>待確認草稿（${drafts.length}）</h4><div id="draftList">
   ${drafts.map(d=>`<div class="card ${d.status==="疑似重複"?"attention":""}"><b>${money(d.amount)}</b> ${esc(d.merchant)}
     <br><small>${esc(d.source)}｜${esc(d.status)}</small>
     <div class="row"><button class="primary" data-confirm="${d.id}">確認入帳</button><button data-drop="${d.id}">掉棄</button></div></div>`).join("")||'<p class="hint">未有草稿。</p>'}</div>
   <h4>已入帳・合共 ${money(total)}</h4>
   ${expenses.map(e=>`<p>${money(e.amount)}｜${esc(e.merchant)} <small>${new Date(e.at).toLocaleString("zh-HK")}</small></p>`).join("")||'<p class="hint">未有入帳。</p>'}

   <div class="guide"><h3>iPhone 捷徑自動記帳（Ching 式）</h3>
   <p>付款通知一到，捷徑自動開連結，Marcus 即刻整草稿。重複會標「疑似重複」，你確認先入帳。</p>
   <p><code id="importUrl"></code></p>
   <button class="primary" id="copyImport" style="width:100%">複製 ?import= 連結</button>
   <ol>
   <li>開「捷徑」app →「自動化」→「＋」→ 建立個人自動化</li>
   <li>觸發揀「通知」，逐個來源分開整一條，過濾條件填：訊息標題包含 <b>ALIPAYHK</b>；Gmail 標題包含 <b>你已付款給</b>（PayMe）；八達通標題包含 <b>八達通</b></li>
   <li>揀「立即執行」，唔好揀執行前詢問</li>
   <li>加入動作「開啟 URL」，貼上面連結，再喺尾加通知文字變數（捷徑輸入／通知內容）</li>
   <li>AlipayHK 本身冇電話通知，靠訊息嗰條；同一筆兩個通知都到，草稿會查重</li>
   </ol></div>
   <div class="attention-box"><b>每晚對數提醒 21:00</b><br><small>未確認草稿 ${drafts.length} 筆；疑似重複 ${drafts.filter(d=>d.status==="疑似重複").length} 筆。</small></div></div>`}
function bindMoney(refresh){
  const iu=$("#importUrl");
  if(iu)iu.textContent=location.origin+location.pathname+"?import=";
  const ci=$("#copyImport");
  if(ci)ci.onclick=async()=>{try{await navigator.clipboard.writeText(iu.textContent);ci.textContent="已複製 ✓"}
    catch{prompt("複製呢條連結：",iu.textContent)}};
  $("#importBtn").onclick=()=>{if(addDraft($("#importText").value))refresh()};
  $$(".amt-chip").forEach(b=>b.onclick=()=>{addDraft("HK$"+b.dataset.amt+" 手動記帳");refresh()});
  const f=$("#shotFile");if(f)f.onchange=()=>{const file=f.files[0];if(!file)return;
    $("#shotPreview").innerHTML=`<img src="${URL.createObjectURL(file)}" style="width:100%;border-radius:14px" alt="付款截圖">
    <p class="hint">截圖已載入；未接 OCR，請喺上面貼通知文字或撳金額 chip，Marcus 先出草稿俾你確認。</p>`};
  $$("[data-confirm]").forEach(b=>b.onclick=()=>{const i=drafts.findIndex(d=>d.id==b.dataset.confirm);
    expenses.unshift(drafts.splice(i,1)[0]);store.set("drafts",drafts);store.set("expenses",expenses);renderAll();refresh()});
  $$("[data-drop]").forEach(b=>b.onclick=()=>{drafts=drafts.filter(d=>d.id!=b.dataset.drop);store.set("drafts",drafts);renderAll();refresh()})}
function bindWatch(refresh){
  drawSparks();
  const fb=$("#finnhubBtn");if(fb)fb.onclick=refreshFinnhub;
  const add=$("#addStock");if(add)add.onclick=()=>{const code=$("#stockCode").value.trim().toUpperCase();if(!code)return;
    watch.unshift({code,buy:"待分析",target:"—",stop:"—",position:"—",worst:"—",risk:"待 Marcus 評估"});
    store.set("watch",watch);renderAll();refresh()};
  $$("[data-delstock]").forEach(b=>b.onclick=()=>{watch.splice(+b.dataset.delstock,1);store.set("watch",watch);refresh()})}
function openReport(task,tab){
  if(tab)reportTab=tab;
  const c=byId(task.colleague)||COLLEAGUES[0];
  const tabs=`<div class="person-tabs task-tabs">${["簡報","表格","對話","更多"].map(t=>{
    const n=t==="表格"&&c.id==="claire"?"表格 ("+RESTAURANTS.length+")":t==="對話"?"對話 ("+(task.feedback.length+1)+")":t;
    return`<button data-rtab="${t}" class="${reportTab===t?"on":""}">${n}</button>`}).join("")}</div>`;
  let body="";
  if(reportTab==="簡報"){
    const pages=reportPages(c,task),pg=pages[Math.min(reportPage,pages.length-1)];
    body=`<div class="present-wrap"><div class="present-stage" id="presentStage"></div>
    <div class="present-name">${c.name}<span>${c.role}</span></div></div>
    <div class="conclusion">${esc(task.report.split("\n")[0])}</div>
    <div class="report-card"><div class="rc-head"><b>${esc(pg.title)}</b><span>${Math.min(reportPage,pages.length-1)+1} / ${pages.length}</span></div>
    <div class="board">${pg.lines.map(esc).join("<br>")}</div>
    <div class="pager"><button id="rpPrev">← 上一頁</button><span class="pager-n">${Math.min(reportPage,pages.length-1)+1}／${pages.length}</span><button class="primary" id="rpNext">下一頁 →</button></div>
    ${exportRowHtml()}</div>
    <div class="row sticky-actions"><button class="approve" id="approveBtn">批准・叫佢繼續</button><button id="toChat">俾意見</button></div>`}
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
    <p class="hint">刪除前會再問你確認，唔會誤刪。</p></div>`;
  openSheet(`<p class="hint" style="margin:0 34px 6px 0">← ${c.name}・${c.role}｜${esc(task.status)}</p>
  <h2 class="task-title">${esc(task.text)}</h2>${tabs}${body}`);
  $$("[data-rtab]").forEach(b=>b.onclick=()=>openReport(task,b.dataset.rtab));
  bindExport(c,reportPages(c,task),c.name+" 匯報");
  if(reportTab==="簡報"){
    if(window.OneCorp3D)OneCorp3D.present($("#presentStage"),c);
    const n=reportPages(c,task).length;
    $("#rpPrev").onclick=()=>{reportPage=Math.max(0,reportPage-1);openReport(task)};
    $("#rpNext").onclick=()=>{reportPage=Math.min(n-1,reportPage+1);openReport(task)};
    $("#approveBtn").onclick=()=>{task.status="已批准";store.set("tasks",tasks);renderAll();openReport(task)};
    $("#toChat").onclick=()=>openReport(task,"對話")}
  if(reportTab==="表格"){bindTable(c,()=>openReport(task,"表格"));
    if(c.id==="evelyn")bindWatch(()=>openReport(task,"表格"))}
  if(reportTab==="對話"){
    $$(".fb-chip").forEach(b=>b.onclick=()=>{$("#fbText").value=b.textContent});
    $("#fbBtn").onclick=()=>{const v=$("#fbText").value.trim();if(!v)return;task.feedback.push(v);
      task.report+="\n已按老闆意見修訂："+v;task.status="等你批准";store.set("tasks",tasks);renderAll();openReport(task,"對話")}}
  if(reportTab==="更多"){$("#delTask").onclick=()=>{
    if(!confirm("真係刪除「"+task.text+"」？刪咗冇得復原。"))return;
    tasks=tasks.filter(t=>t.id!==task.id);store.set("tasks",tasks);
    $("#sheet").classList.add("hidden");renderAll()}}}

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
   return`<div class="task attention"><b>${c.name}・${c.role}</b><br>${esc(t.text)}
   <br><small>${esc(t.report.split("\n")[0])}</small>
   <div class="row" style="margin-top:10px"><button class="approve" data-pend-approve="${t.id}">批准・叫佢繼續</button>
   <button data-pend-view="${t.id}">先睇報告</button></div></div>`}).join(""):"";
  $$("[data-pend-view]").forEach(b=>b.onclick=()=>{reportPage=0;openReport(tasks.find(t=>t.id==b.dataset.pendView),"簡報")});
  $$("[data-pend-approve]").forEach(b=>b.onclick=()=>{const t=tasks.find(t=>t.id==b.dataset.pendApprove);
   t.status="已批准";store.set("tasks",tasks);renderAll()})}
  $("#todayBox").innerHTML=`
   <div class="kv"><span>Claire 每日簡報</span><b>08:30 自動</b></div>
   <div class="kv"><span>Evelyn 盯盤</span><b>${watch.length} 隻・未接行情</b></div>
   <div class="kv"><span>Marcus 對數</span><b>每晚 21:00</b></div>
   <div class="kv"><span>Ryan 今日訓練</span><b>${fitness[todayKey()]?"已打卡 ✓":"未打卡"}</b></div>`;
  if(!officeStarted&&window.OneCorp3D){officeStarted=true;
    OneCorp3D.initOffice($("#office3d"),COLLEAGUES,id=>colleagueSheet(byId(id)))}
  renderPeople();
  $("#taskFilter").innerHTML=["全部","等你批准","已批准","進行中"].map(f=>
    `<button class="chip ${f===taskFilter?"on":""}" data-filter="${f}">${f}</button>`).join("");
  $$("[data-filter]").forEach(b=>b.onclick=()=>{taskFilter=b.dataset.filter;renderAll()});
  $("#taskColleague").innerHTML=["全部同事",...COLLEAGUES.map(c=>c.name)].map(f=>
    `<button class="chip ${f===taskColleague||(f==="全部同事"&&taskColleague==="全部")?"on":""}" data-tcol="${f}">${f}</button>`).join("");
  $$("[data-tcol]").forEach(b=>b.onclick=()=>{taskColleague=b.dataset.tcol==="全部同事"?"全部":b.dataset.tcol;renderAll()});
  const shown=tasks.filter(t=>(taskFilter==="全部"||t.status===taskFilter)&&
    (taskColleague==="全部"||byId(t.colleague)?.name===taskColleague));
  $("#taskList").innerHTML=shown.length?shown.map(t=>{const c=byId(t.colleague);
    return`<div class="task ${t.status==="等你批准"?"attention":""}"><b>${c?c.name:""}</b>｜${esc(t.status)}
    <br><b class="task-name">${esc(t.text)}</b><br><small>${esc(t.report.split("\n")[0])}</small>
    <br><small>${new Date(t.at).toLocaleString("zh-HK")}</small>
    <div class="row" style="margin-top:10px">${t.status==="等你批准"?`<button class="approve" data-task-approve="${t.id}">批准・叫佢繼續</button>`:""}
    <button data-task="${t.id}">先睇報告</button></div></div>`}).join("")
    :`<div class="card empty"><p>呢個篩選之下未有工作。</p><button class="primary" id="emptyGo">去吩咐同事做新工作</button></div>`;
  const eg=$("#emptyGo");if(eg)eg.onclick=()=>$("#sophieBtn").click();
  $$("[data-task-approve]").forEach(b=>b.onclick=()=>{const t=tasks.find(t=>t.id==b.dataset.taskApprove);
    t.status="已批准";store.set("tasks",tasks);renderAll()});
  $$("[data-task]").forEach(b=>b.onclick=()=>{reportPage=0;openReport(tasks.find(t=>t.id==b.dataset.task),"簡報")});
  renderTools()}
function renderTools(){
  const tabs=[["money","Marcus 記帳"],["trip","Nathan 行程"],["watch","Evelyn 盯盤"],["materials","Alan 教材庫"],["fitness","Ryan 健身打卡"],["duties","自動工作"],["more","更多"]];
  $("#toolTabs").innerHTML=tabs.map(([k,v])=>`<button class="chip ${k===toolTab?"on":""}" data-tool="${k}">${v}</button>`).join("");
  $$("[data-tool]").forEach(b=>b.onclick=()=>{toolTab=b.dataset.tool;renderTools()});
  const body=$("#toolBody");
  if(toolTab==="money"){body.innerHTML=moneyHtml();bindMoney(renderTools)}
  else if(toolTab==="trip"){body.innerHTML=`<div class="card"><h3>Nathan 行程</h3>
    <p class="hint">話 Nathan 知去邊、幾時出發，佢查路線同時間寫報告；訂車訂位要你批准先。</p>
    <label><small>由邊度出發</small><input id="tripFrom" placeholder="例：屋企／尖沙咀"></label>
    <label><small>去邊度</small><input id="tripTo" placeholder="例：西營盤德輔道西321號"></label>
    <div class="row"><label><small>日期</small><input id="tripDate" type="date"></label>
    <label><small>時間</small><input id="tripTime" type="time"></label></div>
    <button class="primary" id="tripBtn" style="width:100%">交俾 Nathan 安排</button>
    <h4>最近行程工作</h4>${tasks.filter(t=>t.colleague==="nathan").slice(0,5).map(t=>`<p>${esc(t.text)}<br><small>${esc(t.status)}｜${new Date(t.at).toLocaleString("zh-HK")}</small></p>`).join("")||'<p class="hint">未有行程工作。</p>'}</div>`;
    $("#tripBtn").onclick=()=>{const f=$("#tripFrom").value.trim(),to=$("#tripTo").value.trim();
      if(!to){alert("填咗去邊度先。");return}
      createTask(byId("nathan"),`安排行程：${f||"出發地待定"} → ${to} ${$("#tripDate").value} ${$("#tripTime").value}`.trim())}}
  else if(toolTab==="fitness"){const done=fitness[todayKey()];
    body.innerHTML=`<div class="card"><h3>Ryan 健身打卡</h3>
    <p>今日：快走 20 分鐘＋深蹲 3 組。夜晚 20:00 習慣 check。</p>
    <button class="${done?"approve":"primary"}" id="fitBtn2" style="width:100%">${done?"今日已打卡 ✓":"完成打卡"}</button>
    <p class="hint">累計打卡：${Object.keys(fitness).filter(k=>fitness[k]).length} 日。唔舒服就休息，唔好死撐。</p></div>`;
    $("#fitBtn2").onclick=()=>{fitness[todayKey()]=!fitness[todayKey()];store.set("fitness",fitness);renderTools();renderAll()}}
  else if(toolTab==="watch"){body.innerHTML=`<div class="card"><h3>Evelyn 盯盤</h3>${watchHtml()}</div>`;bindWatch(renderTools)}
  else if(toolTab==="duties"){body.innerHTML=`<div class="card"><h3>自動工作</h3>
    <p class="hint">有指令即刻做，冇指令都自己開工。每日 08:30 全公司自動工作；可開關、改時間、即刻做。</p>
    ${duties.map((d,i)=>{const c=byId(d.id);return`<div class="duty"><div><b>${c.name}</b><br><small>${c.duty}｜${esc(d.schedule)}</small></div>
    <div class="row" style="flex:0 0 auto"><button data-run="${i}">即刻做</button>
    <button class="switch ${d.on?"on":""}" data-duty="${i}"><i></i></button></div></div>`}).join("")}</div>`;
    $$("[data-duty]").forEach(b=>b.onclick=()=>{const d=duties[+b.dataset.duty];d.on=!d.on;store.set("duties",duties);renderTools()});
    $$("[data-run]").forEach(b=>b.onclick=()=>runDuty(byId(duties[+b.dataset.run].id)))}
  else if(toolTab==="materials"){body.innerHTML=`<div class="card"><h3>Dr. Alan 教材庫</h3>
    <div class="slide"><small>第 ${slideIdx+1}／${SLIDES.length} 頁</small><b>${SLIDES[slideIdx][0]}</b><p>${SLIDES[slideIdx][1]}</p></div>
    <div class="row" style="margin-top:10px"><button id="slidePrev">上一頁</button><button id="slideNext">下一頁</button></div>
    <h4>Podcast（廣東話）</h4><p class="hint">有廣東話文字稿；錄音只經廣東話 TTS 接口生成，冇廣東話聲就唔出聲，唔用普通話扮廣東話。</p>${exportRowHtml()}</div>`;
    const slidePages=SLIDES.map(s=>({title:s[0],lines:[s[1]]}));bindExport(byId("alan"),slidePages,"Dr. Alan 教學");$("#slidePrev").onclick=()=>{slideIdx=(slideIdx+SLIDES.length-1)%SLIDES.length;renderTools()};
    $("#slideNext").onclick=()=>{slideIdx=(slideIdx+1)%SLIDES.length;renderTools()}}
  else{const isStandalone=window.matchMedia("(display-mode: standalone)").matches||window.navigator.standalone===true;
   const isIOS=/iphone|ipad|ipod/i.test(navigator.userAgent);
   const installCard=isStandalone?"":`<div class="card"><h3>安裝到主畫面</h3>
    <div class="install-row"><img class="install-icon" src="/pwa-192x192.png?v=2" alt="OneCorp App Icon" width="52" height="52" referrerpolicy="no-referrer">
     <div><b>OneCorp</b><br><small>將 OneCorp 圖示加入手機主畫面，當原生 App 打開。</small></div></div>
    ${window.__deferredInstallPrompt?`<button class="primary" id="pwaInstallBtn" style="width:100%">立即安裝 OneCorp</button>`:
      isIOS?`<p class="hint" style="margin-bottom:0">iPhone／iPad：喺 Safari 底部撳「分享」圖示，再揀「加入主畫面」。</p>`:
      `<p class="hint" style="margin-bottom:0">喺瀏覽器選單揀「安裝應用程式」或「加入主畫面」即可使用新圖示。</p>`}</div>`;
   body.innerHTML=`${installCard}
   <div class="card"><h3>公司記憶</h3>
    <label><small>唔食咩</small><input id="memAvoid" value="${esc(memorySeed.avoid)}"></label>
    <label><small>預算</small><input id="memBudget" value="${esc(memorySeed.budget)}"></label>
    <label><small>喜好</small><input id="memStyle" value="${esc(memorySeed.style)}"></label>
    <button class="primary" id="memSave" style="width:100%">儲存記憶</button>
    <p class="hint">完整種子檔：memory-seed.json，Gemini 做嘢時會餵返俾佢。</p></div>
   <div class="card"><h3>登入</h3><p id="authState" class="hint">未接 Firebase：本機模式，資料存呢部裝置。接好 Auth／Firestore 後雲端同步。</p>
    <input id="email" type="email" placeholder="Email" autocomplete="email">
    <input id="password" type="password" placeholder="密碼" autocomplete="current-password">
    <div class="row"><button id="loginBtn" class="primary">登入</button><button id="registerBtn">註冊</button><button id="logoutBtn">登出</button></div></div>
   <div class="card"><h3>紅線</h3><p class="hint">郁錢、股票買賣、訂位：同事只建議，等你批准。股價新聞未核實標明，唔虛構。Gemini key 只放後端 Secret，唔入前端。</p></div>`;
    if($("#pwaInstallBtn"))$("#pwaInstallBtn").onclick=async()=>{const p=window.__deferredInstallPrompt;if(!p)return;await p.prompt();await p.userChoice;window.__deferredInstallPrompt=null;renderTools()};
    $("#memSave").onclick=()=>{memorySeed={avoid:$("#memAvoid").value,budget:$("#memBudget").value,style:$("#memStyle").value};
      store.set("memory",memorySeed);alert("記憶已儲存")};
    const auth=async kind=>{
      if(window.__onecorpAuth){try{await window.__onecorpAuth(kind,$("#email").value,$("#password").value);
        $("#authState").textContent="已登入，資料同步 Firestore。";$("#modeBadge").textContent="雲端模式";return}
        catch(e){alert(e.message);return}}
      alert("未接 Firebase Auth，而家係本機模式。填好 config.js 並接 Auth 後就用到 email 登入。")};
    $("#loginBtn").onclick=()=>auth("login");$("#registerBtn").onclick=()=>auth("register");$("#logoutBtn").onclick=()=>auth("logout")}}

/* ---- 導覽 / Sophie / 啟動 ---- */
$$("nav [data-view]").forEach(b=>b.onclick=()=>{
  $$("nav [data-view]").forEach(x=>x.classList.toggle("active",x===b));
  $$(".view").forEach(v=>v.classList.toggle("active",v.id==="view-"+b.dataset.view));
  $("#appHeader").style.display=b.dataset.view==="office"?"flex":"none";
  if(b.dataset.view==="people")renderPeople();
  window.scrollTo(0,0)});
$("#approvePill").onclick=()=>document.querySelector('[data-view="tasks"]').click();
$("#sophieBtn").onclick=()=>{
  openSheet(`<div class="present-stage" id="presentStage"></div>
  <h2 style="text-align:center;margin:12px 0 4px">Sophie 秘書</h2>
  <p class="hint" style="text-align:center">話我知想做咩，我自動分派俾合適同事，跟進到匯報。</p>
  <div class="chip-row">${["搵餐廳","幫我記帳","睇股票","安排訓練","教我用 OneCorp"].map(x=>`<button class="chip sophie-chip">${x}</button>`).join("")}</div>
  <textarea id="sophieText" rows="3" placeholder="例：幫我搵12月31號餐廳"></textarea>
  <button class="primary" id="sophieGo" style="width:100%">交低俾 Sophie</button>`);
  if(window.OneCorp3D)OneCorp3D.present($("#presentStage"),byId("sophie"));
  $$(".sophie-chip").forEach(b=>b.onclick=()=>{$("#sophieText").value=b.textContent});
  $("#sophieGo").onclick=()=>{const v=$("#sophieText").value.trim();if(!v)return;
    createTask(assign(v),v,true)}};
$("#sheetClose").onclick=()=>$("#sheet").classList.add("hidden");
$("#sheet").addEventListener("click",e=>{if(e.target.id==="sheet")$("#sheet").classList.add("hidden")});
const hour=new Date().getHours();
$("#greet").textContent=(hour<12?"早晨":hour<18?"午安":"晚安")+"，Lam";
{const d=new Date(),wk="日一二三四五六"[d.getDay()];
 $("#dateLine").textContent=`${d.getMonth()+1}月${d.getDate()}日（${wk}）`}
$("#brandMarkBtn")?.addEventListener("click",()=>{
  document.querySelector('.office-seg [data-seg="全景"]')?.click();
  window.scrollTo({top:0,behavior:"smooth"});
});
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();window.__deferredInstallPrompt=e;if(toolTab==="more")renderTools()});
window.addEventListener("appinstalled",()=>{window.__deferredInstallPrompt=null;if(toolTab==="more")renderTools()});
/* 名牌顯示／隱藏開關（記住選擇） */
{const btn=$("#plateToggle"),box=$("#nameplates");
 const apply=on=>{box.classList.toggle("plates-off",!on);
   btn.setAttribute("aria-pressed",String(on))};
 apply(store.get("showPlates",true));
 btn.onclick=()=>{const on=box.classList.contains("plates-off");
   apply(on);store.set("showPlates",on)}}
renderAll();
const qs=new URLSearchParams(location.search),imp=qs.get("import");
if(imp){toolTab="money";document.querySelector('[data-view="tools"]').click();addDraft(imp,true);renderAll()}
const splash=$("#splash"),hide=()=>{if(!splash.isConnected)return;splash.style.opacity=0;setTimeout(()=>splash.remove(),480)};
splash.onclick=hide;
if(qs.has("preview")||imp){splash.remove();
  const pc=byId(qs.get("present"));if(pc)colleagueSheet(pc,qs.get("tab")||"簡報");
  if(qs.get("view"))document.querySelector(`[data-view="${qs.get("view")}"]`)?.click();
  if(qs.get("tool")){toolTab=qs.get("tool");renderTools()}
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
window.OneCorp={parsePayment,assign,COLLEAGUES,RESTAURANTS,reportPages};
