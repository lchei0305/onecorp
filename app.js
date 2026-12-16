"use strict";
const COLLEAGUES=[
{id:"claire",name:"Claire",role:"幕僚長 COS",bg:"#e8c39a",duty:"每日簡報、餐廳搜尋",keys:["餐廳","簡報","總結","安排","計劃"]},
{id:"marcus",name:"Marcus",role:"財務長 CFO",bg:"#b8c7d9",duty:"記帳、預算、風險",keys:["記帳","錢","預算","開支","付款","風險"]},
{id:"evelyn",name:"Evelyn",role:"投資長 CIO",bg:"#d9b8c7",duty:"股票盯盤、投資建議",keys:["股票","投資","股價","買入","賣出"]},
{id:"alan",name:"Dr. Alan",role:"私人導師",bg:"#c7d9b8",duty:"教學、教材",keys:["教","學","解釋","功課"]},
{id:"vance",name:"Master Vance",role:"風水師",bg:"#d9cfa8",duty:"風水、擇日",keys:["風水","擇日","運程"]},
{id:"nathan",name:"Nathan",role:"營運長 COO",bg:"#a8d0d9",duty:"交通、行程、營運",keys:["交通","巴士","地鐵","行程","去邊"]},
{id:"lucas",name:"Lucas",role:"編劇導演",bg:"#d9a8a8",duty:"短劇、劇本",keys:["短劇","劇本","拍片","故事"]},
{id:"victoria",name:"Victoria",role:"Career Coach",bg:"#e6d3a3",duty:"事業、面試",keys:["工作","事業","面試","履歷","CV"]},
{id:"harrison",name:"Dr. Harrison",role:"心理醫生",bg:"#b8b8d9",duty:"心理、情緒",keys:["心情","壓力","唔開心","焦慮"]},
{id:"sophie",name:"Sophie",role:"秘書",bg:"#f0c8a8",duty:"自動分派、跟進",keys:[]},
{id:"ryan",name:"Coach Ryan",role:"健身教練",bg:"#a8d9b0",duty:"運動、健康習慣",keys:["運動","健身","跑步","健康","減肥"]}];
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const store={get(k,d){try{return JSON.parse(localStorage.getItem("onecorp:"+k))??d}catch{return d}},
 set(k,v){localStorage.setItem("onecorp:"+k,JSON.stringify(v)); syncToFirestore(k,v)}};
// Firestore 預留：AI Studio 接 Firebase 後，喺呢度用 doc(db,"users",uid,"data",k) 寫入；未接就本機 fallback。
async function syncToFirestore(k,v){ if(window.__onecorpFirestoreSync) try{await window.__onecorpFirestoreSync(k,v)}catch(e){console.warn(e)} }
let tasks=store.get("tasks",[]), drafts=store.get("drafts",[]), expenses=store.get("expenses",[]),
 watch=store.get("watch",[]), duties=store.get("duties",null);
if(!duties){duties=COLLEAGUES.map(c=>({id:c.id,on:true,schedule:c.id==="claire"?"每日 08:30":c.id==="evelyn"?"交易時段":c.id==="marcus"?"每晚 21:00":c.id==="ryan"?"朝早訓練／20:00 check":"每日"}));store.set("duties",duties)}
const esc=s=>String(s??"").replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[m]));
const money=n=>"HK$"+Number(n).toFixed(2);

/* 付款通知解析 */
function parsePayment(text){
  const t=String(text||"").trim(); if(!t) return null;
  let m=t.match(/\[AlipayHK\][\s\S]*?(?:支付|付款|扣款)\s*HKD\s*([\d,]+\.?\d*)/i)
      ||t.match(/AlipayHK[\s\S]*?HKD\s*([\d,]+\.?\d*)/i);
  if(m) return {amount:+m[1].replace(/,/g,""),merchant:(t.match(/通過\s*(.+?)\s*授權/)||[])[1]||"AlipayHK",source:"AlipayHK 短訊",raw:t};
  m=t.match(/你已付款給\s*(.+?)(?:\s|。|\n)[\s\S]*?港幣\s*([\d,]+\.?\d*)/);
  if(m) return {amount:+m[2].replace(/,/g,""),merchant:m[1].trim(),source:"PayMe Gmail",raw:t};
  m=t.match(/增值[：:]\s*\+?HK\$\s*([\d,]+\.?\d*)/);
  if(m) return {amount:+m[1].replace(/,/g,""),merchant:"八達通增值",source:"八達通",raw:t};
  if(/八達通/.test(t)&&/沒有收費/.test(t)) return {amount:0,merchant:"八達通（沒有收費）",source:"八達通",raw:t,ignore:true};
  m=t.match(/(?:HKD|HK\$|港幣)\s*([\d,]+\.?\d*)/i);
  if(m) return {amount:+m[1].replace(/,/g,""),merchant:"未識別商戶",source:"通知",raw:t};
  return null;
}
function addDraft(text){
  const p=parsePayment(text);
  if(!p){alert("認唔到金額，請貼完整付款通知。");return}
  if(p.ignore){alert("呢筆沒有收費，唔使記帳。");return}
  const now=Date.now();
  const dup=[...drafts,...expenses].some(x=>x.amount===p.amount&&x.merchant===p.merchant&&Math.abs(now-(x.at||0))<10*60*1000);
  drafts.unshift({...p,id:now,at:now,status:dup?"疑似重複":"待確認"});
  store.set("drafts",drafts); renderMoney();
  if(dup) alert("疑似重複：同一金額商戶短時間出現兩次，請確認先入帳。");
}

/* Gemini 接入點：只經後端 endpoint，唔喺前端放 key */
async function askGemini(colleague,prompt){
  const ep=window.ONECORP_CONFIG?.geminiEndpoint;
  if(!ep) return null;
  const r=await fetch(ep,{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({colleague:colleague.id,role:colleague.role,prompt})});
  if(!r.ok) throw new Error("Gemini endpoint "+r.status);
  return (await r.json()).text;
}
function assign(text){
  let best=null,score=0;
  for(const c of COLLEAGUES){const s=c.keys.filter(k=>text.toLowerCase().includes(k.toLowerCase())).length;
    if(s>score){score=s;best=c}}
  return best||COLLEAGUES[0];
}
async function createTask(colleague,text){
  const task={id:Date.now(),colleague:colleague.id,text,at:Date.now(),status:"進行中",report:"",feedback:[]};
  tasks.unshift(task);store.set("tasks",tasks);renderTasks();
  let report=null;
  try{report=await askGemini(colleague,text)}catch(e){console.warn(e)}
  task.report=report||`結論先行：已收到「${text}」。\n${colleague.name}（${colleague.role}）會跟進；未接 Gemini 後端之前，呢度係本機示範報告，唔會虛構資料。涉及郁錢、買賣、訂位會停低等你批准。`;
  task.status="等你批准";store.set("tasks",tasks);renderTasks();openReport(task);
}
function openSheet(html){$("#sheetBody").innerHTML=html;$("#sheet").classList.remove("hidden")}
function colleagueSheet(c){
  const last=tasks.find(t=>t.colleague===c.id);
  openSheet(`<div class="present-stage" id="presentStage"></div>
  <h2 style="text-align:center;margin:12px 0 2px">${c.name}</h2>
  <p style="text-align:center;margin:0" class="hint">${c.role}｜${c.duty}</p>
  <div class="report-cards">
    <div class="rc"><b>結論先行</b>${last?esc(last.report.split("\n")[0]):"未有報告，吩咐我開工啦。"}</div>
    <div class="rc"><b>狀態</b>${last?esc(last.status):"待命・自動工作已排程"}</div>
    <div class="rc"><b>紅線</b>郁錢／買賣／訂位等你批准</div>
    <div class="rc"><b>匯報方式</b>精簡卡片，詳細先展開</div>
  </div>
  <textarea id="fbText" rows="2" placeholder="老闆意見：對報告有咩要改？"></textarea>
  <textarea id="orderText" rows="3" placeholder="吩咐 ${c.name} 做咩？"></textarea>
  <button class="primary" id="orderBtn" style="width:100%">交俾 ${c.name}</button>`);
  if(window.OneCorp3D)OneCorp3D.present($("#presentStage"),c);
  $("#orderBtn").onclick=()=>{const v=$("#orderText").value.trim();if(v)createTask(c,v)};
}
function openReport(task){
  const c=COLLEAGUES.find(x=>x.id===task.colleague)||COLLEAGUES[0];
  openSheet(`<div class="present-stage" id="presentStage"></div>
  <h2 style="text-align:center;margin:12px 0 8px">${c.name} 匯報</h2>
  <div class="board">${esc(task.report).replace(/\n/g,"<br>")}</div>
  <p>狀態：${esc(task.status)}</p>
  <textarea id="fbText" rows="2" placeholder="老闆意見：叫佢點改？"></textarea>
  <div class="row"><button class="approve" id="approveBtn">批准</button><button id="fbBtn">俾意見改</button></div>
  ${task.feedback.map(f=>`<p>老闆：${esc(f)}</p>`).join("")}`);
  if(window.OneCorp3D)OneCorp3D.present($("#presentStage"),c);
  $("#approveBtn").onclick=()=>{task.status="已批准";store.set("tasks",tasks);renderTasks();openReport(task)};
  $("#fbBtn").onclick=()=>{const v=$("#fbText").value.trim();if(!v)return;task.feedback.push(v);
    task.report+="\n已按老闆意見修訂："+v;task.status="等你批准";store.set("tasks",tasks);renderTasks();openReport(task)};
}
let officeStarted=false;
function renderOffice(){
  if(!officeStarted&&window.OneCorp3D){officeStarted=true;
    OneCorp3D.initOffice($("#office3d"),COLLEAGUES,id=>colleagueSheet(COLLEAGUES.find(c=>c.id===id)))}
  $("#peopleList").innerHTML=COLLEAGUES.map(c=>`<button class="person" data-id="${c.id}">
    <div class="avatar" style="background:${c.bg}">${c.name.replace("Dr. ","").replace("Master ","").replace("Coach ","")[0]}</div>
    <b>${c.name}</b><br>${c.role}<br><small>${c.duty}</small></button>`).join("");
  $$("[data-id]").forEach(b=>b.onclick=()=>colleagueSheet(COLLEAGUES.find(c=>c.id===b.dataset.id)));
  const pending=tasks.filter(t=>t.status==="等你批准").length;
  $("#pendingBox").innerHTML=pending?`<div class="card attention">有 ${pending} 件等你批准，入任務中心睇。</div>`:"";
}
function renderTasks(){
  $("#taskList").innerHTML=tasks.length?tasks.map(t=>{const c=COLLEAGUES.find(x=>x.id===t.colleague);
    return `<div class="task"><b>${c?c.name:""}</b>｜${esc(t.status)}<br>${esc(t.text)}
    <br><button data-task="${t.id}">睇匯報</button></div>`}).join(""):"<p class='hint'>未有任務，撳 ＋ 搵 Sophie。</p>";
  $$("[data-task]").forEach(b=>b.onclick=()=>openReport(tasks.find(t=>t.id==b.dataset.task)));
  renderOffice();
}
function renderMoney(){
  $("#draftList").innerHTML=drafts.map(d=>`<div class="card"><b>${money(d.amount)}</b> ${esc(d.merchant)}
    <br><small>${esc(d.source)}｜${esc(d.status)}</small>
    <div class="row"><button class="primary" data-confirm="${d.id}">確認入帳</button><button data-drop="${d.id}">掉棄</button></div></div>`).join("");
  $("#expenseList").innerHTML=expenses.map(e=>`<p>${money(e.amount)}｜${esc(e.merchant)} <small>${new Date(e.at).toLocaleString("zh-HK")}</small></p>`).join("")||"<p class='hint'>未有入帳。</p>";
  $$("[data-confirm]").forEach(b=>b.onclick=()=>{const i=drafts.findIndex(d=>d.id==b.dataset.confirm);
    expenses.unshift(drafts.splice(i,1)[0]);store.set("drafts",drafts);store.set("expenses",expenses);renderMoney()});
  $$("[data-drop]").forEach(b=>b.onclick=()=>{drafts=drafts.filter(d=>d.id!=b.dataset.drop);store.set("drafts",drafts);renderMoney()});
}
function renderWatch(){
  $("#watchList").innerHTML=watch.map((w,i)=>`<div class="card"><b>${esc(w.code)}</b> <span class="warn">價格未能核實</span>
   <br>建議買入區：${esc(w.buy||"待 Evelyn 分析")}｜目標賣出：${esc(w.target||"—")}｜止蝕：${esc(w.stop||"—")}
   <br>注碼／最壞虧損／風險：${esc(w.risk||"待 Marcus 評估")}｜唔自動買賣，要你批准
   <br><button data-delstock="${i}">移除</button></div>`).join("");
  $$("[data-delstock]").forEach(b=>b.onclick=()=>{watch.splice(+b.dataset.delstock,1);store.set("watch",watch);renderWatch()});
}
function renderDuties(){
  $("#dutyList").innerHTML=duties.map((d,i)=>{const c=COLLEAGUES.find(x=>x.id===d.id);
   return `<div class="duty"><div><b>${c.name}</b><br><small>${c.duty}｜${d.schedule}</small></div>
   <button class="switch ${d.on?"on":""}" data-duty="${i}" aria-label="開關"><i></i></button></div>`}).join("");
  $$("[data-duty]").forEach(b=>b.onclick=()=>{const d=duties[+b.dataset.duty];d.on=!d.on;store.set("duties",duties);renderDuties()});
}
/* 導覽 + Sophie */
$$("nav [data-view]").forEach(b=>b.onclick=()=>{
  $$("nav [data-view]").forEach(x=>x.classList.toggle("active",x===b));
  $$(".view").forEach(v=>v.classList.toggle("active",v.id==="view-"+b.dataset.view))});
$("#sophieBtn").onclick=()=>{
  openSheet(`<div class="present-stage" id="presentStage"></div><h2 style="text-align:center">Sophie 秘書</h2>
  <p>話我知想做咩，我自動分派俾合適同事跟進。</p></div>
  <textarea id="sophieText" rows="3" placeholder="例：幫我搵餐廳／記帳／睇股票"></textarea>
  <button class="primary" id="sophieGo" style="width:100%">交低俾 Sophie</button>`);
  if(window.OneCorp3D)OneCorp3D.present($("#presentStage"),COLLEAGUES.find(c=>c.id==="sophie"));
  $("#sophieGo").onclick=()=>{const v=$("#sophieText").value.trim();if(!v)return;
    const c=assign(v);createTask(c,v+"（Sophie 分派俾 "+c.name+"）")}};
$("#sheetClose").onclick=()=>$("#sheet").classList.add("hidden");
$("#importBtn").onclick=()=>addDraft($("#importText").value);
$("#addStock").onclick=()=>{const code=$("#stockCode").value.trim().toUpperCase();if(!code)return;
  watch.unshift({code});store.set("watch",watch);$("#stockCode").value="";renderWatch()};
/* 登入預留：AI Studio 接 Firebase Auth 後填 window.__onecorpAuth */
async function authAction(kind){
  if(window.__onecorpAuth){try{await window.__onecorpAuth(kind,$("#email").value,$("#password").value);
    $("#authState").textContent="已登入，資料同步 Firestore。";$("#modeBadge").textContent="雲端模式";return}
    catch(e){alert(e.message);return}}
  alert("未接 Firebase Auth，而家係本機模式。AI Studio 接好 config.js 後就用到 email 登入。");
}
$("#loginBtn").onclick=()=>authAction("login");
$("#registerBtn").onclick=()=>authAction("register");
$("#logoutBtn").onclick=()=>authAction("logout");
/* 啟動 */
$("#dateLine").textContent=new Date().toLocaleDateString("zh-HK",{month:"long",day:"numeric",weekday:"short"})+"・OneCorp";
renderOffice();renderTasks();renderMoney();renderWatch();renderDuties();
const imp=new URLSearchParams(location.search).get("import");
if(imp){document.querySelector('[data-view="tools"]').click();addDraft(imp)}
const splash=$("#splash"),hide=()=>{splash.style.opacity=0;setTimeout(()=>splash.remove(),480)};
splash.onclick=hide;
const qs=new URLSearchParams(location.search);
if(qs.has("preview")){splash.remove();
  const pc=COLLEAGUES.find(c=>c.id===qs.get("present"));if(pc)colleagueSheet(pc)}
else setTimeout(hide,2900);
if("serviceWorker" in navigator&&location.protocol.startsWith("http"))navigator.serviceWorker.register("sw.js").catch(()=>{});
window.OneCorp={parsePayment,assign,COLLEAGUES};
