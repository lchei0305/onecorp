"use strict";
const assert = require("assert");
const r = require("../secret-room.js");
// entry: 3s hold, plant on office floor front-left corner only
assert.strictEqual(r.HOLD_MS, 3000);
assert.strictEqual(r.isHotspot(40, 200, 400, 300), true, "floor plant opens after hold");
assert.strictEqual(r.isHotspot(10, 10, 400, 300), false, "sky corner does not open");
assert.strictEqual(r.isHotspot(200, 150, 400, 300), false, "centre tap does not open");
assert.strictEqual(r.isHotspot(390, 290, 400, 300), false, "bottom-right does not open");
// content
assert.strictEqual(r.STOCKS.length, 4, "four stocks");
assert.strictEqual(r.EMPLOYEES.length, 11, "11 colleagues");
assert.ok(r.TOOLS.length >= 4 && r.PARTS.includes("腳心") && r.LEVELS.length === 3);
// appearance follows office look
const claire = r.EMPLOYEES.find(e => e.id === "claire");
assert.strictEqual(claire.hair, "#d9b36c", "Claire blonde");
assert.strictEqual(claire.top, "#2b3a63", "Claire blue suit/bikini colour");
assert.strictEqual(claire.style, "waves");
const evelyn = r.EMPLOYEES.find(e => e.id === "evelyn");
assert.ok(evelyn.glasses && evelyn.style === "bob");
assert.strictEqual(r.EMPLOYEES.filter(e => e.female).length, 4, "Claire/Evelyn/Victoria/Sophie");
const st = r.defaultState();
assert.strictEqual(st.employee, "claire");
assert.strictEqual(st.running, false);
const src = require("fs").readFileSync(require("path").join(__dirname, "..", "secret-room.js"), "utf8");
assert.ok(!src.includes("srPlant") && !src.includes("PLANT_SVG"), "no DOM plant overlay");
assert.ok(src.includes('window.addEventListener("onecorp-plant-hold", open)'), "entry from in-scene 3D plant hold");
const office = require("fs").readFileSync(require("path").join(__dirname, "..", "office3d.js"), "utf8");
assert.ok(office.includes('plant.name="secretPlant"') && office.includes("plant.position.set(-4.25,0,8.15)"), "3D plant on office floor beside sofa");
assert.ok(office.includes('new CustomEvent("onecorp-plant-hold")'), "raycast hold fires entry event");
console.log("secret-room tests PASS");

assert.ok(!src.includes("/assets/colleagues/"), "no circular photo collage");
assert.ok(!src.includes("top:60%"), "no page-percentage plant positioning");
