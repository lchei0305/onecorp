"use strict";
/* Hidden staff room. Entry: long-press (3s) the potted plant standing on the office floor
   at the front-left corner of the office scene (the plant element itself is the hotspot). No label, short tap does nothing. Self-contained:
   injects its own overlay only when opened, existing layout untouched. */
(function () {
  /* Appearance mirrors office3d.js LOOK: same hair/skin/outfit per colleague. */
  var EMPLOYEES = [
    { id:"claire", name:"Claire", skin:"#f3cda6", hair:"#d9b36c", style:"waves", top:"#2b3a63", bottom:"#232a3d", female:1, lips:"#b96a5e", faceRx:21 },
    { id:"marcus", name:"Marcus", skin:"#e9ba8e", hair:"#2b2118", style:"short", top:"#36455a", bottom:"#262a32", faceRx:23 },
    { id:"evelyn", name:"Evelyn", skin:"#f2c9a0", hair:"#1c1410", style:"bob", top:"#14532d", bottom:"#191919", female:1, glasses:1, lips:"#b84a42", faceRx:20 },
    { id:"alan", name:"Dr. Alan", skin:"#daa26e", hair:"#3a2c1e", style:"short", top:"#435f4e", bottom:"#30362e", glasses:1, faceRx:22 },
    { id:"vance", name:"Master Vance", skin:"#ecc49c", hair:"#d8d2c2", style:"hat", top:"#7e2f2f", bottom:"#322a3e", beard:1, faceRx:22 },
    { id:"nathan", name:"Nathan", skin:"#eebd94", hair:"#201914", style:"short", top:"#21505f", bottom:"#26333d", faceRx:23 },
    { id:"lucas", name:"Lucas", skin:"#f0c298", hair:"#4a2f1a", style:"messy", top:"#743434", bottom:"#322e34", faceRx:22 },
    { id:"victoria", name:"Victoria", skin:"#cb8d60", hair:"#2c1e13", style:"pony", top:"#a03e72", bottom:"#3d332b", female:1, freckle:1, lips:"#a85a52", faceRx:22 },
    { id:"harrison", name:"Dr. Harrison", skin:"#e9c0a0", hair:"#d8d2c2", style:"grey", top:"#315c4b", bottom:"#2e2e38", glasses:1, faceRx:22 },
    { id:"sophie", name:"Sophie", skin:"#f7d4b2", hair:"#3d2619", style:"bun", top:"#8f4038", bottom:"#372a30", female:1, lips:"#b96a5e", faceRx:21 },
    { id:"ryan", name:"Coach Ryan", skin:"#da9c6a", hair:"#201812", style:"sport", top:"#21506e", bottom:"#1e2e26", faceRx:23 }
  ];
  var STOCKS = [
    { id: "wood", name: "木枷", color: "#8a5a33" },
    { id: "metal", name: "金屬枷", color: "#9aa3ad" },
    { id: "padded", name: "軟墊枷", color: "#7a4a6b" },
    { id: "cross", name: "十字枷", color: "#5a4632" }
  ];
  var TOOLS = ["羽毛","軟毛刷","電動牙刷","指套","絲帶","小風扇"];
  var PARTS = ["腳心","腳趾","腋下","腰側","頸側"];
  var LEVELS = ["輕","中","強"];
  var HOLD_MS = 3000;

  function isHotspot(x, y, w, h) {
    return x >= 0 && y >= h * 0.55 && x <= w * 0.24 && y <= h * 0.78;
  }
  function defaultState() {
    return { employee: EMPLOYEES[0].id, stock: STOCKS[0].id, tool: TOOLS[0], part: PARTS[0], level: LEVELS[0], running: false, seconds: 0 };
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { EMPLOYEES: EMPLOYEES, STOCKS: STOCKS, TOOLS: TOOLS, PARTS: PARTS, LEVELS: LEVELS, HOLD_MS: HOLD_MS, isHotspot: isHotspot, defaultState: defaultState };
    return;
  }

  var state = defaultState();
  var timer = null, holdTimer = null, overlay = null;

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function stock() { return STOCKS.filter(function (s) { return s.id === state.stock; })[0] || STOCKS[0]; }
  function emp() { return EMPLOYEES.filter(function (e) { return e.id === state.employee; })[0] || EMPLOYEES[0]; }

  function hairBack(e) {
    var h=e.hair;
    if(e.style==="waves") return '<path d="M148 62 q-6-34 32-36 q38 2 32 36 q10 42-4 66 q-6-34-10-50 l-36 0 q-4 16-10 50 q-14-24-4-66z" fill="'+h+'"/><path d="M152 44 q10-12 28-12 M156 118 q-4-28 2-48 M204 118 q4-28-2-48" stroke="#ffffff55" stroke-width="3" fill="none" stroke-linecap="round"/>';
    if(e.style==="bob") return '<path d="M146 96 q-8-68 34-68 q42 0 34 68 q-10 6-18 0 q4-34-4-48 l-24 0 q-8 14-4 48 q-8 6-18 0z" fill="'+h+'"/>';
    if(e.style==="pony") return '<path d="M150 66 q0-38 30-38 q30 0 30 38 l-12 0 q0-24-18-24 q-18 0-18 24z" fill="'+h+'"/><path d="M206 40 q26 44 12 92 l-14-5 q10-44-6-78z" fill="'+h+'"/>';
    if(e.style==="bun") return '<circle cx="180" cy="24" r="13" fill="'+h+'"/><path d="M150 68 q0-40 30-40 q30 0 30 40 l-12 0 q0-26-18-26 q-18 0-18 26z" fill="'+h+'"/>';
    if(e.style==="hat") return '<rect x="140" y="42" width="80" height="11" rx="5" fill="#4a3421"/><rect x="156" y="14" width="48" height="32" rx="7" fill="#5d422a"/>';
    if(e.style==="messy") return '<path d="M150 62 l7-24 12 12 9-19 12 14 12-12 7 21 7 10-14-3 q-3-17-22-17 q-19 0-22 17 l-14 3z" fill="'+h+'"/>';
    if(e.style==="sport") return '<path d="M151 60 q3-32 29-32 q26 0 29 32 l-14-5 q-5-14-15-14 q-10 0-15 14z" fill="'+h+'"/><rect x="149" y="50" width="62" height="8" rx="4" fill="#14b8a6"/>';
    if(e.style==="grey") return '<path d="M151 60 q3-32 29-32 q26 0 29 32 l-14-5 q-5-14-15-14 q-10 0-15 14z" fill="'+h+'"/>';
    return '<path d="M151 60 q3-32 29-32 q26 0 29 32 l-14-5 q-5-14-15-14 q-10 0-15 14z" fill="'+h+'"/>';
  }
  function faceSVG(e, run) {
    var mouth = run
      ? '<path d="M166 84 q14 16 28 0 q-3 16-14 16 q-11 0-14-16z" fill="#7c2d2d"/><path d="M168 85 q12 7 24 0 l-2 6 q-10 5-20 0z" fill="#fff"/>'
      : '<path d="M167 86 q13 10 26 0" stroke="'+(e.lips||"#9a5a4a")+'" stroke-width="3.5" fill="none" stroke-linecap="round"/>';
    return '<ellipse cx="180" cy="66" rx="27" ry="31" fill="url(#srSkin)"/>'
      + '<ellipse cx="153" cy="68" rx="5" ry="8" fill="'+e.skin+'"/><ellipse cx="207" cy="68" rx="5" ry="8" fill="'+e.skin+'"/>'
      + '<path d="M158 56 q8-5 15-1 M187 55 q7-4 15 1" stroke="'+e.hair+'" stroke-width="3" fill="none" stroke-linecap="round"/>'
      + (run
        ? '<path d="M158 66 q7-6 14 0 M188 66 q7-6 14 0" stroke="#2b1c14" stroke-width="3" fill="none" stroke-linecap="round"/>'
        : '<ellipse cx="165" cy="66" rx="4.6" ry="5.6" fill="#fff"/><ellipse cx="195" cy="66" rx="4.6" ry="5.6" fill="#fff"/><circle cx="165" cy="67" r="2.7" fill="#2b1c14"/><circle cx="195" cy="67" r="2.7" fill="#2b1c14"/><circle cx="166" cy="65.6" r="0.9" fill="#fff"/><circle cx="196" cy="65.6" r="0.9" fill="#fff"/>')
      + '<path d="M180 68 q-3 8 2 11" stroke="#c98d64" stroke-width="2" fill="none" stroke-linecap="round"/>'
      + mouth
      + '<ellipse cx="158" cy="80" rx="7" ry="4" fill="#f2a18e" opacity="0.55"/><ellipse cx="202" cy="80" rx="7" ry="4" fill="#f2a18e" opacity="0.55"/>'
      + (e.freckle ? '<g fill="#8a5a3b"><circle cx="162" cy="76" r="1.3"/><circle cx="170" cy="78" r="1.3"/><circle cx="190" cy="78" r="1.3"/><circle cx="198" cy="76" r="1.3"/></g>' : "")
      + (e.beard ? '<path d="M158 78 q4 26 22 28 q18-2 22-28 q-8 10-22 10 q-14 0-22-10z" fill="'+e.hair+'" opacity="0.92"/>' : "")
      + (e.glasses ? '<g fill="none" stroke="#222" stroke-width="2.4"><rect x="154" y="57" width="23" height="17" rx="5"/><rect x="183" y="57" width="23" height="17" rx="5"/><path d="M177 63 h6"/></g>' : "");
  }
  function soleSVG(cx, run) {
    var toes=[[-17,7.5],[-9,6.8],[-1,6],[7,5.2],[14,4.4]].map(function(t){
      return '<circle cx="'+(cx+t[0])+'" cy="252" r="'+t[1]+'" fill="url(#srSkin)" stroke="#c98d64" stroke-width="1"/>'
        +'<ellipse cx="'+(cx+t[0])+'" cy="249" rx="'+(t[1]*0.45)+'" ry="'+(t[1]*0.32)+'" fill="#f9e7d7"/>';
    }).join("");
    return '<g class="'+(run?"sr-toes":"")+'">'
      + '<path d="M'+(cx-21)+' 258 q-4 30 7 42 q13 11 28 0 q11-12 7-42 q-21-9-42 0z" fill="url(#srSkin)" stroke="#c98d64" stroke-width="1.4"/>'
      + toes
      + '<ellipse cx="'+cx+'" cy="272" rx="12" ry="11" fill="#e8a87c" opacity="0.45"/>'
      + '<path d="M'+(cx-13)+' 284 q13 7 26 0 M'+(cx-10)+' 293 q10 5 20 0" stroke="#d99a6c" stroke-width="1.5" fill="none" stroke-linecap="round"/>'
      + '</g>';
  }
  function sceneSVG() {
    var e=emp(), c=stock().color, run=state.running;
    var speed=state.level==="強"?"0.16s":state.level==="中"?"0.3s":"0.52s";
    var torso = e.female
      ? '<path d="M146 112 q34-14 68 0 q6 34-4 58 q-30 10-60 0 q-10-24-4-58z" fill="url(#srSkin)"/>'
        + '<path d="M147 118 q17-8 33 8 q-16 14-34 10 q-3-10 1-18z M213 118 q-17-8-33 8 q16 14 34 10 q3-10-1-18z" fill="'+e.top+'"/>'
        + '<path d="M147 118 q17-8 33 8 q-16 14-34 10 q-3-10 1-18z M213 118 q-17-8-33 8 q16 14 34 10 q3-10-1-18z" fill="url(#srShade)"/>'
        + '<path d="M154 106 L176 124 M206 106 L184 124" stroke="'+e.top+'" stroke-width="5" stroke-linecap="round"/>'
        + '<path d="M148 166 q32 12 64 0 l4 22 q-36 12-72 0z" fill="'+e.top+'"/><path d="M148 166 q32 12 64 0 l4 22 q-36 12-72 0z" fill="url(#srShade)"/>'
      : '<path d="M144 110 q36-14 72 0 q7 38-3 66 q-33 11-66 0 q-10-28-3-66z" fill="'+e.top+'"/>'
        + '<path d="M144 110 q36-14 72 0 q7 38-3 66 q-33 11-66 0 q-10-28-3-66z" fill="url(#srShade)"/>'
        + '<path d="M166 104 L180 130 L194 104 L186 102 L180 114 L174 102z" fill="#e8e4da"/>'
        + '<path d="M146 172 q34 12 68 0 l3 18 q-37 11-74 0z" fill="'+e.bottom+'"/>';
    var toolX = state.part==="腳趾"?138:state.part==="腳心"?222:180;
    var toolY = state.part==="腋下"?128:state.part==="頸側"?92:state.part==="腰側"?162:282;
    return '<svg viewBox="0 0 360 330" style="width:100%;max-width:430px;display:block;margin:0 auto" role="img" aria-label="同事坐枷赤腳，腳板底向鏡頭">'
      + '<defs><radialGradient id="srSkin" cx="42%" cy="32%"><stop offset="0%" stop-color="#ffe6c9"/><stop offset="68%" stop-color="'+e.skin+'"/><stop offset="100%" stop-color="#cf9066"/></radialGradient>'
      + '<linearGradient id="srShade" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fff" stop-opacity="0.20"/><stop offset="100%" stop-color="#000" stop-opacity="0.26"/></linearGradient>'
      + '<linearGradient id="srWood" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="'+c+'"/><stop offset="100%" stop-color="#00000066"/></linearGradient></defs>'
      + '<style>.sr-wiggle{animation:srwig '+speed+' ease-in-out infinite alternate;transform-origin:180px 190px}@keyframes srwig{from{transform:rotate(-1.8deg)}to{transform:rotate(1.8deg)}}'
      + '.sr-tool{animation:srtool '+speed+' ease-in-out infinite alternate}@keyframes srtool{from{transform:translate(-7px,2px) rotate(-8deg)}to{transform:translate(7px,-2px) rotate(8deg)}}'
      + '.sr-toes{animation:srtoes '+speed+' ease-in-out infinite alternate}@keyframes srtoes{from{transform:translateY(0)}to{transform:translateY(-3px)}}</style>'
      + '<rect width="360" height="330" rx="16" fill="#241a2e"/><rect y="238" width="360" height="92" fill="#33241f"/>'
      + '<ellipse cx="180" cy="292" rx="132" ry="26" fill="#4a2f3d"/><ellipse cx="180" cy="288" rx="118" ry="21" fill="#5a3a4a"/>'
      + '<g class="'+(run?"sr-wiggle":"")+'">'
      // arms braced behind, connected at shoulders
      + '<path d="M150 122 q-24 32-28 70" stroke="url(#srSkin)" stroke-width="16" stroke-linecap="round" fill="none"/>'
      + '<path d="M210 122 q24 32 28 70" stroke="url(#srSkin)" stroke-width="16" stroke-linecap="round" fill="none"/>'
      + '<ellipse cx="120" cy="198" rx="12" ry="7" fill="'+e.skin+'"/><ellipse cx="240" cy="198" rx="12" ry="7" fill="'+e.skin+'"/>'
      // legs: hips -> knees -> ankles behind stocks (one continuous body)
      + '<path d="M158 184 q-16 34-18 66" stroke="url(#srSkin)" stroke-width="23" stroke-linecap="round" fill="none"/>'
      + '<path d="M202 184 q16 34 18 66" stroke="url(#srSkin)" stroke-width="23" stroke-linecap="round" fill="none"/>'
      + torso
      + '<rect x="169" y="90" width="22" height="24" rx="8" fill="'+e.skin+'"/>'
      + hairBack(e) + faceSVG(e, run)
      + (e.style==="waves" ? '<path d="M152 54 q-7 42 2 72 M208 54 q7 42-2 72" stroke="'+e.hair+'" stroke-width="10" fill="none" stroke-linecap="round"/>' : "")
      + '</g>'
      // stocks board in foreground, ankles through holes, soles in front at natural size
      + '<rect x="82" y="240" width="196" height="58" rx="10" fill="'+c+'"/><rect x="82" y="240" width="196" height="58" rx="10" fill="url(#srShade)"/>'
      + '<path d="M82 259 h196 M82 279 h196" stroke="#00000033" stroke-width="2"/>'
      + '<circle cx="140" cy="254" r="14" fill="#1a120e"/><circle cx="220" cy="254" r="14" fill="#1a120e"/>'
      + '<circle cx="140" cy="254" r="9" fill="'+e.skin+'"/><circle cx="220" cy="254" r="9" fill="'+e.skin+'"/>'
      + soleSVG(140,run) + soleSVG(220,run)
      + '<g><rect x="170" y="258" width="20" height="16" rx="3" fill="#c9a227"/><path d="M174 258 v-5 a6 6 0 0 1 12 0 v5" fill="none" stroke="#c9a227" stroke-width="3.5"/><circle cx="180" cy="266" r="3" fill="#241a2e"/></g>'
      + (state.stock==="cross" ? '<rect x="104" y="120" width="9" height="124" fill="'+c+'"/><rect x="247" y="120" width="9" height="124" fill="'+c+'"/>' : "")
      + (run ? '<g class="sr-tool" style="transform-origin:'+toolX+'px '+toolY+'px"><text x="'+toolX+'" y="'+toolY+'" font-size="15" font-weight="700" fill="#f5c66b" text-anchor="middle">'+esc(state.tool)+'</text></g>'
        + '<text x="180" y="18" font-size="14" fill="#fff" text-anchor="middle">哈哈哈！好痕呀老闆！</text>' : "")
      + '</svg>';
  }

  function chips(label, items, key, valueOf) {
    return '<div style="margin:10px 0 4px;color:#cbb8dd;font-size:13px">' + label + '</div><div style="display:flex;flex-wrap:wrap;gap:6px">'
      + items.map(function (it) {
          var v = valueOf ? valueOf(it) : it;
          var on = state[key] === v;
          return '<button data-sr-key="' + key + '" data-sr-val="' + esc(v) + '" style="border:1px solid ' + (on ? "#14b8a6" : "#4a3a5c") + ';background:' + (on ? "#14b8a6" : "#2c2138") + ';color:#fff;border-radius:999px;padding:7px 12px;font-size:14px">' + esc(valueOf ? it.name : it) + "</button>";
        }).join("") + "</div>";
  }

  function render() {
    if (!overlay) return;
    overlay.innerHTML =
      '<div style="max-width:520px;margin:0 auto;padding:calc(14px + env(safe-area-inset-top)) 16px 28px;color:#fff;font-family:inherit">'
      + '<div style="display:flex;justify-content:space-between;align-items:center"><strong style="font-size:18px">懲罰房</strong>'
      + '<button id="srClose" aria-label="關閉" style="background:#2c2138;color:#fff;border:1px solid #4a3a5c;border-radius:999px;width:38px;height:38px;font-size:17px">✕</button></div>'
      + '<p style="color:#cbb8dd;font-size:13px;margin:6px 0 10px">揀邊位同事受罰：坐枷、赤腳（除鞋襪）。</p>'
      + sceneSVG()
      + '<div style="text-align:center;font-size:15px;margin-top:6px">' + esc(emp().name) + "・" + esc(stock().name) + "・" + esc(state.tool) + "撓" + esc(state.part) + "・強度" + esc(state.level)
      + (state.running ? "・已撓 " + state.seconds + " 秒" : "") + "</div>"
      + chips("員工", EMPLOYEES, "employee", function (e) { return e.id; })
      + chips("枷款", STOCKS, "stock", function (s) { return s.id; })
      + chips("用具（用具牆）", TOOLS, "tool")
      + chips("部位", PARTS, "part")
      + chips("強度", LEVELS, "level")
      + '<button id="srToggle" style="width:100%;margin-top:16px;background:' + (state.running ? "#b45309" : "#14b8a6") + ';color:#fff;border:0;border-radius:14px;padding:15px;font-size:17px;font-weight:700">'
      + (state.running ? "停手放人" : "開始懲罰") + "</button></div>";
    overlay.querySelector("#srClose").addEventListener("click", close);
    overlay.querySelector("#srToggle").addEventListener("click", function () {
      state.running = !state.running;
      if (state.running) { state.seconds = 0; timer = setInterval(function () { state.seconds++; render(); }, 1000); }
      else if (timer) { clearInterval(timer); timer = null; }
      render();
    });
    Array.prototype.forEach.call(overlay.querySelectorAll("[data-sr-key]"), function (b) {
      b.addEventListener("click", function () { state[b.getAttribute("data-sr-key")] = b.getAttribute("data-sr-val"); render(); });
    });
  }

  function open() {
    if (overlay) return;
    overlay = document.createElement("div");
    overlay.id = "secretRoom";
    overlay.style.cssText = "position:fixed;inset:0;z-index:9999;background:#17101f;overflow-y:auto;-webkit-overflow-scrolling:touch";
    document.body.appendChild(overlay);
    render();
  }
  function close() {
    state.running = false;
    if (timer) { clearInterval(timer); timer = null; }
    if (overlay) { overlay.remove(); overlay = null; }
  }

  var PLANT_SVG = '<svg viewBox="0 0 80 96" width="100%" height="100%" aria-hidden="true">'
    + '<polygon points="40,52 14,18 30,14" fill="#2f7a4d"/><polygon points="40,52 30,6 44,16" fill="#3f9e63"/>'
    + '<polygon points="40,52 52,4 58,24" fill="#2f7a4d"/><polygon points="40,52 68,20 56,34" fill="#57b877"/>'
    + '<polygon points="40,52 8,34 24,40" fill="#57b877"/><polygon points="40,52 44,16 52,38" fill="#7cc793"/>'
    + '<polygon points="18,54 62,54 56,90 24,90" fill="#8a5a3b"/><polygon points="18,54 40,54 38,90 24,90" fill="#a06a42"/>'
    + '<rect x="15" y="48" width="50" height="9" rx="2" fill="#6e452a"/></svg>';
  function bind() {
    var office = document.getElementById("office3d");
    if (!office || document.getElementById("srPlant")) return;
    if (getComputedStyle(office).position === "static") office.style.position = "relative";
    var plant = document.createElement("div");
    plant.id = "srPlant";
    plant.innerHTML = PLANT_SVG;
    plant.style.cssText = "position:absolute;left:7%;top:60%;width:38px;height:46px;z-index:5;cursor:pointer;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;filter:drop-shadow(0 6px 3px rgba(0,0,0,.55))";
    office.appendChild(plant);
    function cancel() { if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; } }
    plant.addEventListener("pointerdown", function (e) {
      e.preventDefault(); e.stopPropagation(); cancel();
      holdTimer = setTimeout(open, HOLD_MS);
    });
    ["pointerup", "pointercancel", "pointerleave"].forEach(function (ev) { plant.addEventListener(ev, cancel); });
    plant.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
  else bind();
  setInterval(bind, 1500); /* re-add plant if office re-render wipes it */
})();
