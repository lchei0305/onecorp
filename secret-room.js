"use strict";
/* Hidden staff room. Entry: long-press (3s) the potted plant injected at the top-left of
   the office scene (the plant element itself is the hotspot). No label, short tap does nothing. Self-contained:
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
    return x >= 0 && y >= 0 && x <= w * 0.24 && y <= h * 0.30;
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

  function hairSVG(e) {
    var h = e.hair;
    if (e.style === "waves") return '<path d="M128 96 q-10-44 32-46 q42 2 32 46 q8 34-6 52 q-4-30-8-44 l-36 0 q-4 14-8 44 q-14-18-6-52z" fill="' + h + '"/>';
    if (e.style === "bob") return '<path d="M130 108 q-8-58 30-58 q38 0 30 58 l-14 0 q2-30-4-40 l-24 0 q-6 10-4 40z" fill="' + h + '"/>';
    if (e.style === "pony") return '<path d="M132 78 q0-30 28-30 q28 0 28 30 l-10 0 q0-18-18-18 q-18 0-18 18z" fill="' + h + '"/><path d="M186 58 q20 34 8 74 l-12-4 q8-36-4-62z" fill="' + h + '"/>';
    if (e.style === "bun") return '<circle cx="160" cy="42" r="12" fill="' + h + '"/><path d="M132 80 q0-32 28-32 q28 0 28 32 l-10 0 q0-20-18-20 q-18 0-18 20z" fill="' + h + '"/>';
    if (e.style === "hat") return '<rect x="126" y="52" width="68" height="10" rx="5" fill="#4a3421"/><rect x="140" y="28" width="40" height="28" rx="6" fill="#5d422a"/>';
    if (e.style === "messy") return '<path d="M132 76 l6-20 10 10 8-16 10 12 10-10 6 18 6 8-12-2 q-2-14-16-14 q-14 0-16 14 l-12 2z" fill="' + h + '"/>';
    if (e.style === "sport") return '<path d="M133 74 q2-26 27-26 q25 0 27 26 l-12-4 q-4-12-15-12 q-11 0-15 12z" fill="' + h + '"/><rect x="132" y="66" width="56" height="7" fill="#14b8a6"/>';
    return '<path d="M133 76 q2-28 27-28 q25 0 27 28 l-11-3 q-3-13-16-13 q-13 0-16 13z" fill="' + h + '"/>';
  }

  function sceneSVG() {
    var e = emp(), c = stock().color;
    var speed = state.level === "強" ? "0.16s" : state.level === "中" ? "0.3s" : "0.52s";
    var run = state.running;
    var sole = function (cx) {
      var toes = [0,1,2,3,4].map(function (i) {
        var r = 8 - i * 1.0, tx = cx - 22 + i * 11;
        return '<circle cx="' + tx + '" cy="200" r="' + r + '" fill="url(#srSkin)" stroke="#c98d64" stroke-width="1"/>'
          + '<ellipse cx="' + tx + '" cy="' + (196 - r * 0.3) + '" rx="' + (r * 0.45) + '" ry="' + (r * 0.32) + '" fill="#f7e3d3"/>';
      }).join("");
      return '<g class="' + (run ? "sr-toes" : "") + '">' + toes
        + '<path d="M' + (cx-26) + ' 208 q-5 36 9 50 q15 13 34 0 q14-14 9-50 q-26-11-52 0z" fill="url(#srSkin)" stroke="#c98d64" stroke-width="1.5"/>'
        + '<ellipse cx="' + cx + '" cy="224" rx="15" ry="13" fill="#e8a87c" opacity="0.5"/>'
        + '<path d="M' + (cx-16) + ' 238 q16 8 32 0 M' + (cx-13) + ' 248 q13 6 26 0" stroke="#d99a6c" stroke-width="1.6" fill="none" stroke-linecap="round"/>'
        + '<ellipse cx="' + cx + '" cy="254" rx="12" ry="7" fill="#e8a87c" opacity="0.45"/></g>';
    };
    var torso = e.female
      ? '<path d="M128 118 q32-12 64 0 l-4 44 q-28 10-56 0z" fill="url(#srSkin)"/>'
        + '<path d="M130 122 L158 140 L130 154z M190 122 L162 140 L190 154z" fill="' + e.top + '"/>'
        + '<path d="M130 122 L158 140 L130 154z M190 122 L162 140 L190 154z" fill="url(#srShade)"/>'
        + '<path d="M138 114 L156 132 M182 114 L164 132" stroke="' + e.top + '" stroke-width="4.5" stroke-linecap="round"/>'
        + '<path d="M128 162 q32 10 64 0 l-2 14 q-30 8-60 0z" fill="' + e.top + '"/>'
      : '<path d="M126 116 q34-12 68 0 l-4 60 q-30 10-60 0z" fill="' + e.top + '"/>'
        + '<path d="M126 116 q34-12 68 0 l-4 60 q-30 10-60 0z" fill="url(#srShade)"/>'
        + '<path d="M148 112 L160 136 L172 112 L165 110 L160 120 L155 110z" fill="#e8e4da"/>';
    return '<svg viewBox="0 0 320 300" style="width:100%;max-width:420px;display:block;margin:0 auto" role="img" aria-label="同事坐枷赤腳，腳板底向鏡頭">'
      + '<defs><radialGradient id="srSkin" cx="42%" cy="35%"><stop offset="0%" stop-color="#ffe3c4"/><stop offset="70%" stop-color="' + e.skin + '"/><stop offset="100%" stop-color="#d99a6c"/></radialGradient>'
      + '<linearGradient id="srShade" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#ffffff" stop-opacity="0.22"/><stop offset="100%" stop-color="#000000" stop-opacity="0.28"/></linearGradient>'
      + '<clipPath id="srHead"><circle cx="160" cy="82" r="34"/></clipPath></defs>'
      + '<style>.sr-wiggle{animation:srwig ' + speed + ' ease-in-out infinite alternate;transform-origin:160px 160px}@keyframes srwig{from{transform:rotate(-2.2deg)}to{transform:rotate(2.2deg)}}'
      + '.sr-tool{animation:srtool ' + speed + ' ease-in-out infinite alternate}@keyframes srtool{from{transform:translate(-8px,3px)}to{transform:translate(8px,-3px)}}'
      + '.sr-toes{animation:srtoes ' + speed + ' ease-in-out infinite alternate}@keyframes srtoes{from{transform:translateY(0)}to{transform:translateY(-3.5px)}}</style>'
      + '<rect x="0" y="0" width="320" height="300" rx="16" fill="#241a2e"/><rect x="0" y="262" width="320" height="38" fill="#33241f"/>'
      + TOOLS.map(function (t, i) { return '<g><rect x="' + (12 + i * 50) + '" y="10" width="42" height="28" rx="6" fill="' + (t === state.tool ? "#14b8a6" : "#3a2d47") + '"/><text x="' + (33 + i * 50) + '" y="28" font-size="11" fill="#fff" text-anchor="middle">' + esc(t) + "</text></g>"; }).join("")
      + '<g class="' + (run ? "sr-wiggle" : "") + '">'
      // realistic illustrated portrait, same image as colleague page
      + '<image href="/assets/colleagues/' + e.id + '.jpg?v=2" x="122" y="44" width="76" height="76" preserveAspectRatio="xMidYMid slice" clip-path="url(#srHead)"/>'
      + '<circle cx="160" cy="82" r="34" fill="none" stroke="' + e.hair + '" stroke-width="2.5"/>'
      + torso
      + '<path d="M132 126 L102 104 M188 126 L218 104" stroke="url(#srSkin)" stroke-width="13" stroke-linecap="round" fill="none"/>'
      + '<path d="M140 188 L120 208 M180 188 L200 208" stroke="url(#srSkin)" stroke-width="15" stroke-linecap="round" fill="none"/>'
      + "</g>"
      + '<rect x="70" y="202" width="180" height="66" rx="10" fill="' + c + '"/><rect x="70" y="202" width="180" height="66" rx="10" fill="url(#srShade)"/>'
      + '<circle cx="118" cy="216" r="15" fill="#1a120e"/><circle cx="202" cy="216" r="15" fill="#1a120e"/>'
      // ankles locked through the stock holes, soles facing outward to camera
      + '<circle cx="118" cy="216" r="10" fill="url(#srSkin)"/><circle cx="202" cy="216" r="10" fill="url(#srSkin)"/>'
      + '<circle cx="118" cy="216" r="15" fill="none" stroke="#00000055" stroke-width="4"/><circle cx="202" cy="216" r="15" fill="none" stroke="#00000055" stroke-width="4"/>'
      + sole(118) + sole(202)
      + '<g><rect x="150" y="214" width="20" height="16" rx="3" fill="#c9a227"/><path d="M154 214 v-5 a6 6 0 0 1 12 0 v5" fill="none" stroke="#c9a227" stroke-width="3.5"/><circle cx="160" cy="222" r="3" fill="#241a2e"/></g>'
      + '<rect x="60" y="266" width="200" height="9" rx="4" fill="' + c + '"/>'
      + (state.stock === "cross" ? '<rect x="94" y="96" width="9" height="72" fill="' + c + '"/><rect x="217" y="96" width="9" height="72" fill="' + c + '"/>' : "")
      + (run ? '<g class="sr-tool"><text x="' + (state.part === "腳趾" ? 118 : state.part === "腳心" ? 202 : 160) + '" y="' + (state.part === "腋下" ? 122 : state.part === "頸側" ? 92 : state.part === "腰側" ? 160 : 240) + '" font-size="15" font-weight="700" fill="#f5c66b" text-anchor="middle">' + esc(state.tool) + "</text></g>"
        + '<text x="160" y="58" font-size="14" fill="#fff" text-anchor="middle">哈哈哈！好痕呀老闆！</text>' : "")
      + "</svg>";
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
    plant.style.cssText = "position:absolute;left:3%;top:3%;width:56px;height:67px;z-index:5;cursor:pointer;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;filter:drop-shadow(0 4px 4px rgba(0,0,0,.45))";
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
