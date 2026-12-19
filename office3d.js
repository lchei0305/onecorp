"use strict";
/* OneCorp 3D office — Three.js. 3D colleagues, wide desk spacing, dim warm evening light.
   11 colleagues seated working, occasional aisle walk, tap -> presentation scene. */
(function(){
const LOOK={
 claire:{skin:0xf5d4b4,hair:0xe8c474,style:"waves",top:0x203558,bottom:0x1b2c4a,female:1,lips:0xc66d66,eye:0x5a402c},
 marcus:{skin:0xefc59d,hair:0x3a281d,style:"short",top:0x44505e,bottom:0x37414e,lips:0xa66b5c,eye:0x2b2019},
 evelyn:{skin:0xf4d2b2,hair:0x16181d,style:"bob",top:0x166341,bottom:0x1f242b,skirt:1,glasses:"cat",female:1,lips:0xb84244,eye:0x241a15},
 alan:{skin:0xe6b58a,hair:0x3e2a1c,style:"short",top:0x4f715d,bottom:0x2d3238,glasses:"round",lips:0x9b6254,eye:0x3a2a1e},
 vance:{skin:0xefd0b0,hair:0xd8dde3,style:"grey",top:0x5c222e,bottom:0x363d46,beard:1,mandarin:1,lips:0xa66c5e,eye:0x3b4d5a},
 nathan:{skin:0xf2caaa,hair:0x181a1f,style:"short",top:0x1c5966,bottom:0x1e2c44,lips:0xa86b5c,eye:0x201915},
 lucas:{skin:0xf2c8a4,hair:0x5d3922,style:"messy",top:0x6b2f28,bottom:0x23272e,casual:1,lips:0xae6e5e,eye:0x4d311d},
 victoria:{skin:0xd89d72,hair:0x2c1e16,style:"pony",top:0x763455,skirt:1,bottom:0x2a2e35,freckle:1,female:1,lips:0xb85e54,eye:0x593920},
 harrison:{skin:0xedc7aa,hair:0xd6dce2,style:"grey",top:0x1f4938,bottom:0x363b42,glasses:"rect",lips:0x9e675a,eye:0x2d3640},
 sophie:{skin:0xf9e0c8,hair:0xc67c3b,style:"olsen",top:0xb85c48,skirt:1,bottom:0x242830,scarf:0xf2a788,female:1,lips:0xc9646b,eye:0x5c7c48},
 ryan:{skin:0xdca172,hair:0x1a1c20,style:"sport",top:0x24569e,bottom:0x2d3138,sport:1,lips:0x9d6253,eye:0x241912}};
const SEATS=[ // desks farther apart: Claire centre back, columns/rows pushed out
 ["claire",0,-4.35],
 ["marcus",-2.82,-2.75],["nathan",2.82,-2.75],
 ["evelyn",-2.82,-0.55],["lucas",2.82,-0.55],
 ["alan",-2.82,1.65],["victoria",2.82,1.65],
 ["vance",-2.82,3.85],["harrison",2.82,3.85],
 ["sophie",-2.82,6.0],["ryan",2.82,6.0]];
const mat=(c,r=.58,flat=false)=>new THREE.MeshStandardMaterial({color:c,roughness:r,metalness:0,flatShading:flat});
function box(w,h,d,c,x=0,y=0,z=0,r){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat(c,r));m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;return m}
function cyl(rt,rb,h,c,x=0,y=0,z=0,seg=18,flat=false){const m=new THREE.Mesh(new THREE.CylinderGeometry(rt,rb,h,seg),mat(c,.56,flat));m.position.set(x,y,z);m.castShadow=true;return m}
function sph(r,c,x=0,y=0,z=0,sx=1,sy=1,sz=1,flat=false){const m=new THREE.Mesh(new THREE.SphereGeometry(r,flat?12:28,flat?10:22),mat(c,.52,flat));m.position.set(x,y,z);m.scale.set(sx,sy,sz);m.castShadow=true;return m}
/* capsule-like low-poly limb hanging from group origin: crisp stylized facets + smooth joints */
function limb(r,len,c,flat=true){
 const g=new THREE.Group();
 const shaft=cyl(r*.86,r*.70,len,c,0,-len/2,0,flat?8:16,flat);g.add(shaft);
 g.add(sph(r*.96,c,0,0,0,1,.88,1,flat));
 g.add(sph(r*.72,c,0,-len,0,1,.88,1,flat));
 return g}
/* lathe profile helper: pts = [[radius,y],...] bottom->top */
function lathe(pts,c,seg=14,tex,flat=true){
 const v=pts.map(p=>new THREE.Vector2(Math.max(p[0],.001),p[1]));
 const m=new THREE.Mesh(new THREE.LatheGeometry(v,seg,Math.PI,Math.PI*2),
   tex?new THREE.MeshStandardMaterial({map:tex,roughness:.58,flatShading:flat}):mat(c,.58,flat));
 m.castShadow=true;return m}
const hexC=c=>"#"+c.toString(16).padStart(6,"0");
function shade(c,f){const r=Math.min(255,((c>>16)&255)*f),g=Math.min(255,((c>>8)&255)*f),
 b=Math.min(255,(c&255)*f);return `rgb(${r|0},${g|0},${b|0})`}
function canvasTex(w,h,draw){const cv=document.createElement("canvas");cv.width=w;cv.height=h;
 draw(cv.getContext("2d"),w,h);const t=new THREE.CanvasTexture(cv);
 t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t}
/* 11 distinct celebrity-inspired facial archetypes: big luminous eyes, high refined nose, small delicate lips */
const FACE={
 claire:  {fw:.81,fh:1.13,jawW:.64,chinY:-.214,eyeW:1.06,eyeH:1.12,tilt:.09,browArch:1.14,browThick:.72,browTilt:.05,lipW:1.00,lipFull:1.08,smile:1.10,blush:.48,noseW:.80,noseL:1.02,wing:1.0,aegyo:.8},
 evelyn:  {fw:.79,fh:1.15,jawW:.60,chinY:-.218,eyeW:1.10,eyeH:1.00,tilt:.17,browArch:1.24,browThick:.78,browTilt:.11,lipW:.94,lipFull:.96,smile:.45,blush:.34,noseW:.76,noseL:1.08,wing:1.35,aegyo:.5},
 victoria:{fw:.84,fh:1.11,jawW:.68,chinY:-.208,eyeW:1.04,eyeH:1.22,tilt:.04,browArch:.92,browThick:.84,browTilt:.02,lipW:1.04,lipFull:1.14,smile:1.30,blush:.54,noseW:.82,noseL:.94,freckle:1,wing:.85,aegyo:.9},
 sophie:  {fw:.84,fh:1.11,jawW:.63,chinY:-.208,eyeW:1.08,eyeH:1.20,tilt:.04,browArch:1.06,browThick:.82,browTilt:.04,lipW:1.04,lipFull:1.20,smile:1.38,blush:.56,noseW:.74,noseL:.94,wing:.65,aegyo:.85,hazelRing:1},
 marcus:  {fw:.90,fh:1.14,jawW:.80,chinY:-.218,eyeW:1.02,eyeH:.96,tilt:.06,browArch:.55,browThick:1.20,browTilt:.07,lipW:.96,lipFull:.82,smile:.55,blush:.14,noseW:.92,noseL:1.08},
 alan:    {fw:.86,fh:1.16,jawW:.73,chinY:-.220,eyeW:.98,eyeH:1.02,tilt:-.03,browArch:.88,browThick:1.02,browTilt:-.02,lipW:.92,lipFull:.84,smile:.90,blush:.15,noseW:.88,noseL:1.06},
 vance:   {fw:.89,fh:1.15,jawW:.79,chinY:-.216,eyeW:.96,eyeH:.92,tilt:-.02,browArch:.78,browThick:1.26,browTilt:.04,lipW:.90,lipFull:.80,smile:.60,blush:.14,noseW:.96,noseL:1.10,age:1},
 nathan:  {fw:.84,fh:1.14,jawW:.70,chinY:-.216,eyeW:1.06,eyeH:1.04,tilt:.10,browArch:.82,browThick:1.08,browTilt:.10,lipW:.94,lipFull:.86,smile:.95,blush:.18,noseW:.84,noseL:1.06},
 lucas:   {fw:.87,fh:1.12,jawW:.73,chinY:-.210,eyeW:1.08,eyeH:1.12,tilt:.03,browArch:1.02,browThick:1.00,browTilt:.04,lipW:1.00,lipFull:.92,smile:1.20,blush:.22,noseW:.88,noseL:1.02},
 harrison:{fw:.91,fh:1.15,jawW:.80,chinY:-.218,eyeW:.96,eyeH:.94,tilt:.01,browArch:.64,browThick:1.14,browTilt:.02,lipW:.92,lipFull:.80,smile:.55,blush:.14,noseW:.94,noseL:1.08,age:1},
 ryan:    {fw:.92,fh:1.13,jawW:.83,chinY:-.214,eyeW:1.02,eyeH:1.02,tilt:.06,browArch:.52,browThick:1.28,browTilt:.09,lipW:1.04,lipFull:.88,smile:1.32,blush:.18,noseW:.96,noseL:1.05,teeth:1}};
function faceTexture(id,L){const F=FACE[id]||{};return canvasTex(768,768,g=>{
 g.clearRect(0,0,768,768);
 const CX=384;
 const soft=(x,y,rx,ry,col)=>{const gr=g.createRadialGradient(x,y,2,x,y,rx);
   gr.addColorStop(0,col);gr.addColorStop(1,"rgba(0,0,0,0)");g.fillStyle=gr;
   g.save();g.translate(x,y);g.scale(1,ry/rx);g.translate(-x,-y);
   g.beginPath();g.arc(x,y,rx,0,7);g.fill();g.restore()};
 /* studio portrait lighting: luminous T-zone, sculpted cheekbones, soft V-jaw contour */
 soft(CX,215,190,108,"rgba(255,248,238,.22)");
 [-1,1].forEach(sd=>{
   soft(CX+sd*182,532,96,68,`rgba(236,132,116,${.22*(F.blush||.16)})`);
   soft(CX+sd*158,496,64,34,"rgba(255,246,236,.16)");
   soft(CX+sd*142,438,76,44,"rgba(135,84,64,.12)");
   soft(CX+sd*235,638,78,105,"rgba(128,76,54,.14)");
 });
 soft(CX,738,130,36,"rgba(132,78,56,.16)");
 /* bilateral mirrored brows & large luminous eyes */
 const browColor=shade((L.style==="hat"||L.style==="grey")?0x948c7e:L.hair,L.style==="waves"?.68:.84);
 [-1,1].forEach(sd=>{
   const cx=CX+sd*142,cy=436;
   const ew=(L.female?69:60)*(F.eyeW||1),eh=(L.female?45:33)*(F.eyeH||1);
   const tiltY=-(F.tilt||0)*30;
   const innerX=cx-sd*ew,outerX=cx+sd*ew;
   const innerY=cy-tiltY*.32,outerY=cy+tiltY;
   /* eyebrow: clean arched celebrity brow with airy spacing above large eyes */
   const by=cy-(L.female?82:74),bThick=(L.female?8.8:12.8)*(F.browThick||1);
   const bInX=cx-sd*(ew*.96),bOutX=cx+sd*(ew*1.08);
   const bArchX=cx+sd*(ew*0.28);
   const bInY=by+5*(F.browTilt||0)*4,bArchY=by-16*(F.browArch||1),bOutY=by-4-(F.browTilt||0)*16;
   g.fillStyle=browColor;
   g.beginPath();
   g.moveTo(bInX,bInY+bThick*.38);
   g.quadraticCurveTo(bArchX,bArchY-bThick*.55,bOutX,bOutY);
   g.quadraticCurveTo(bArchX,bArchY+bThick*.55,bInX,bInY+bThick*.92);
   g.quadraticCurveTo(bInX-sd*4,bInY+bThick*.62,bInX,bInY+bThick*.38);
   g.closePath();g.fill();
   if(L.female){
     soft(cx+sd*ew*.12,cy-eh*.85,ew*1.05,eh*.82,"rgba(165,98,86,.16)");
   }
   /* large bright eye: crisp sclera, layered glowing iris, dark limbal ring, twin catchlights */
   g.save();g.beginPath();
   g.moveTo(innerX,innerY);
   g.bezierCurveTo(cx-sd*ew*.36,cy-eh*1.32,cx+sd*ew*.44,cy-eh*1.28+tiltY*.55,outerX,outerY);
   g.bezierCurveTo(cx+sd*ew*.38,cy+eh*.94+tiltY*.35,cx-sd*ew*.36,cy+eh*.96,innerX,innerY);
   g.closePath();g.clip();
   g.fillStyle="#fcf9f5";g.fillRect(cx-ew-10,cy-eh*1.7,ew*2+20,eh*3.4);
   soft(innerX+sd*6,innerY+2,11,8,"rgba(220,145,135,.32)");
   const topSh=g.createLinearGradient(cx,cy-eh*1.2,cx,cy-eh*.05);
   topSh.addColorStop(0,"rgba(62,42,38,.26)");topSh.addColorStop(1,"rgba(62,42,38,0)");
   g.fillStyle=topSh;g.fillRect(cx-ew-10,cy-eh*1.4,ew*2+20,eh*1.4);
   const irR=eh*(L.female?1.02:1.06),irY=cy-1;
   const eyeCol=L.eye||0x2b1e16;
   const ig=g.createRadialGradient(cx,irY+irR*.16,irR*.10,cx,irY,irR);
   ig.addColorStop(0,shade(eyeCol,2.05));
   ig.addColorStop(.52,hexC(eyeCol));
   ig.addColorStop(.82,shade(eyeCol,.52));
   ig.addColorStop(1,"#100a08");
   g.fillStyle=ig;g.beginPath();g.arc(cx,irY,irR,0,7);g.fill();
   soft(cx,irY+irR*.44,irR*.54,irR*.32,shade(eyeCol,2.35).replace("rgb","rgba").replace(")",",.45)"));
   if(F.hazelRing){soft(cx,irY,irR*.64,irR*.64,"rgba(218,168,84,.46)")}
   g.fillStyle="#0b0706";g.beginPath();g.arc(cx,irY,irR*.45,0,7);g.fill();
   g.fillStyle="rgba(255,255,255,.97)";
   g.beginPath();g.arc(cx-irR*.30,irY-irR*.30,irR*.24,0,7);g.fill();
   g.fillStyle="rgba(255,255,255,.72)";
   g.beginPath();g.arc(cx+irR*.28,irY+irR*.28,irR*.12,0,7);g.fill();
   g.restore();
   /* refined upper lash line + graceful outward flick */
   g.strokeStyle="#160f0b";g.lineWidth=L.female?8.0:5.6;g.lineCap="round";
   g.beginPath();
   g.moveTo(innerX,innerY);
   g.bezierCurveTo(cx-sd*ew*.36,cy-eh*1.32,cx+sd*ew*.44,cy-eh*1.28+tiltY*.55,outerX,outerY);
   if(L.female&&F.wing){g.quadraticCurveTo(outerX+sd*(8*F.wing),outerY-4*F.wing,outerX+sd*(14*F.wing),outerY-9*F.wing)}
   g.stroke();
   if(L.female){
     g.lineWidth=2.8;
     for(let i=0;i<3;i++){
       const lx=outerX-sd*(4+i*11),ly=outerY-2-i*4;
       g.beginPath();g.moveTo(lx,ly);g.lineTo(lx+sd*(8-i),ly-9);g.stroke();
     }
   }
   if(F.aegyo){
     soft(cx,cy+eh*1.12,ew*.62,eh*.30,`rgba(255,244,234,${.24*F.aegyo})`);
     g.strokeStyle=`rgba(145,95,78,${.20*F.aegyo})`;g.lineWidth=2.0;
     g.beginPath();g.moveTo(innerX+sd*ew*.25,cy+eh*1.22);
     g.quadraticCurveTo(cx,cy+eh*1.42,outerX-sd*ew*.20,outerY+eh*1.10);g.stroke();
   }
   g.strokeStyle="rgba(88,58,46,.32)";g.lineWidth=2.4;
   g.beginPath();
   g.moveTo(innerX+sd*ew*.20,innerY+eh*.54);
   g.quadraticCurveTo(cx,cy+eh*.98,outerX-sd*ew*.08,outerY+eh*.22);g.stroke();
   g.strokeStyle="rgba(105,66,48,.42)";g.lineWidth=2.4;
   g.beginPath();
   g.moveTo(innerX+sd*ew*.12,cy-eh*1.15);
   g.quadraticCurveTo(cx,cy-eh*1.72,outerX-sd*ew*.06,outerY-eh*.94);g.stroke();
   if(F.age){
     g.strokeStyle="rgba(118,74,54,.26)";g.lineWidth=2.0;
     g.beginPath();g.moveTo(outerX+sd*7,outerY+2);g.lineTo(outerX+sd*22,outerY-3);g.stroke();
     g.beginPath();g.moveTo(outerX+sd*9,outerY+11);g.lineTo(outerX+sd*21,outerY+13);g.stroke();
   }
 });
 /* high-nose portrait contour + bright center bridge & tip highlight */
 const nw=14*(F.noseW||1);
 [-1,1].forEach(sd=>{
   soft(CX+sd*(nw*1.15),488,16,74,"rgba(128,76,52,.22)");
   g.fillStyle="rgba(105,60,42,.34)";
   g.beginPath();g.ellipse(CX+sd*(nw*.75),582,6.2,3.1,sd*.22,0,7);g.fill();
 });
 soft(CX,496,11,68,"rgba(255,250,242,.38)");
 soft(CX,562,18,15,"rgba(255,250,242,.44)");
 soft(CX,582,nw*1.5,12,"rgba(122,72,50,.22)");
 soft(CX,632,16,14,"rgba(135,84,58,.11)");
 /* small delicate sculpted lips (細嘴): refined cupid's bow, soft gradient tint, glossy sheen */
 const lw=(L.female?44:45)*(F.lipW||1),ly=686;
 const full=(L.female?1.08:.72)*(F.lipFull||1);
 const lift=(F.smile||.8)*10;
 const lipBase=L.lips||(L.female?0xc66462:0xa2685a);
 g.fillStyle=shade(lipBase,.86);g.beginPath();
 g.moveTo(CX-lw,ly-lift*.65);
 g.quadraticCurveTo(CX-lw*.44,ly-17*full,CX-8,ly-10*full);
 g.quadraticCurveTo(CX,ly-6*full,CX+8,ly-10*full);
 g.quadraticCurveTo(CX+lw*.44,ly-17*full,CX+lw,ly-lift*.65);
 g.quadraticCurveTo(CX,ly+5,CX-lw,ly-lift*.65);g.closePath();g.fill();
 if(F.teeth){
   g.fillStyle="rgba(252,249,244,.90)";g.beginPath();
   g.moveTo(CX-lw*.66,ly-lift*.32);
   g.quadraticCurveTo(CX,ly+7,CX+lw*.66,ly-lift*.32);
   g.quadraticCurveTo(CX,ly+14,CX-lw*.66,ly-lift*.32);g.closePath();g.fill();
 }
 g.fillStyle=hexC(lipBase);g.beginPath();
 g.moveTo(CX-lw*.94,ly-lift*.60);
 g.quadraticCurveTo(CX,ly+(L.female?28:20)*full+(F.teeth?6:0),CX+lw*.94,ly-lift*.60);
 g.quadraticCurveTo(CX,ly+(F.teeth?9:4),CX-lw*.94,ly-lift*.60);g.closePath();g.fill();
 if(L.female){
   soft(CX,ly+4,lw*.58,8,shade(lipBase,.68).replace("rgb","rgba").replace(")",",.45)"));
   soft(CX,ly+11*full,lw*.38,6,"rgba(255,238,232,.48)");
 }else{
   soft(CX,ly+8*full,lw*.36,5,"rgba(255,232,222,.26)");
 }
 g.strokeStyle="rgba(84,40,36,.46)";g.lineWidth=2.3;g.lineCap="round";
 g.beginPath();g.moveTo(CX-lw*.95,ly-lift*.62);
 g.quadraticCurveTo(CX,ly+(F.teeth?3:4),CX+lw*.95,ly-lift*.62);g.stroke();
 soft(CX,ly+26*full,lw*.55,9,"rgba(128,76,54,.18)");
 if(F.freckle){
   g.fillStyle="rgba(128,74,44,.42)";
   const pts=[[-154,522],[-130,528],[-106,518],[-82,532],[-54,524],[-24,530],
              [24,530],[54,524],[82,532],[106,518],[130,528],[154,522],
              [-140,546],[-98,548],[-66,542],[66,542],[98,548],[140,546]];
   pts.forEach(([dx,y],i)=>{g.beginPath();g.arc(CX+dx,y,2.3+(i%2)*.8,0,7);g.fill()});
 }
 if(F.mole){g.fillStyle="rgba(72,44,30,.72)";g.beginPath();g.arc(CX+114,616,3.8,0,7);g.fill()}
})}
function hairTexture(L){return canvasTex(256,256,g=>{
 g.fillStyle=hexC(L.hair);g.fillRect(0,0,256,256);
 for(let i=0;i<130;i++){const x=(i*47)%256;
  g.strokeStyle=shade(L.hair,i%3? .6:1.28);g.globalAlpha=.24;g.lineWidth=1.6+(i%3);
  g.beginPath();g.moveTo(x,-6);
  g.bezierCurveTo(x+14,70,x-14,160,x+8,262);g.stroke()}
 g.globalAlpha=1})}
function clothTexture(id,L){return canvasTex(512,512,g=>{
 g.fillStyle=hexC(L.top);g.fillRect(0,0,512,512);
 for(let i=0;i<90;i++){const x=(i*61)%512;g.strokeStyle=shade(L.top,i%2?.8:1.18);
  g.globalAlpha=.12;g.lineWidth=3;g.beginPath();g.moveTo(x,0);
  g.bezierCurveTo(x+10,170,x-10,340,x+6,512);g.stroke()}
 g.globalAlpha=1;
 const cx=256; /* front centre (lathe seam rotated to back) */
 if(L.female){g.fillStyle=id==="evelyn"?"#171a20":"#f8f6f2";
  g.beginPath();g.moveTo(cx-72,16);g.lineTo(cx+72,16);g.lineTo(cx,246);g.closePath();g.fill();
  g.strokeStyle=shade(L.top,.62);g.lineWidth=13;
  g.beginPath();g.moveTo(cx-72,12);g.lineTo(cx,246);g.lineTo(cx+72,12);g.stroke();
  if(id==="claire"){
   for(let p=0;p<9;p++){const a=.45+p*(Math.PI-.9)/8;
    g.fillStyle="#faf7f0";g.beginPath();g.arc(cx+Math.cos(a)*34,62+Math.sin(a)*28,5.5,0,7);g.fill()}}}
 else if(L.mandarin){
  g.strokeStyle="#d9b45f";g.lineWidth=10;
  g.beginPath();g.moveTo(cx,14);g.lineTo(cx,512);g.stroke();
  g.strokeRect(cx-64,12,128,28);
  g.fillStyle="#d9b45f";g.fillRect(cx+58,158,54,10);
 }
 else if(L.sport){
  g.fillStyle="#f4f6f9";g.beginPath();g.moveTo(cx-52,14);g.lineTo(cx+52,14);g.lineTo(cx,198);g.closePath();g.fill();
  g.strokeStyle="#162a4a";g.lineWidth=9;
  g.beginPath();g.moveTo(cx,194);g.lineTo(cx,512);g.stroke();
 }
 else if(L.casual){
  g.fillStyle="#2b3038";g.beginPath();g.moveTo(cx-58,14);g.lineTo(cx+58,14);g.lineTo(cx,225);g.closePath();g.fill();
  g.strokeStyle=shade(L.top,.58);g.lineWidth=13;
  g.beginPath();g.moveTo(cx-58,12);g.lineTo(cx,225);g.lineTo(cx+58,12);g.stroke();
 }
 else{g.fillStyle="#f4f6f9";g.beginPath();g.moveTo(cx-52,14);g.lineTo(cx+52,14);
  g.lineTo(cx,190);g.closePath();g.fill();
  const tie={marcus:"#6f2131",alan:"#6c7a3e",nathan:"#145360",
   harrison:"#5a738a"}[id]||"#455264";
  g.fillStyle=tie;g.beginPath();g.moveTo(cx-13,34);g.lineTo(cx+13,34);
  g.lineTo(cx+17,190);g.lineTo(cx,224);g.lineTo(cx-17,190);g.closePath();g.fill();
  g.strokeStyle=shade(L.top,.56);g.lineWidth=14;
  g.beginPath();g.moveTo(cx-54,12);g.lineTo(cx-16,150);g.stroke();
  g.beginPath();g.moveTo(cx+54,12);g.lineTo(cx+16,150);g.stroke()}
 if(!L.mandarin&&!L.sport){
  g.fillStyle=shade(L.top,.48);
  [250,315,380,445].forEach(y=>{g.beginPath();g.arc(cx,y,7,0,7);g.fill()});
  g.strokeStyle="rgba(0,0,0,.22)";g.lineWidth=3;
  g.beginPath();g.moveTo(cx,215);g.lineTo(cx,512);g.stroke();
  g.strokeRect(cx+78,300,58,44)}
 })}
function skirtTexture(L){return canvasTex(256,256,g=>{
 g.fillStyle="#22262e";g.fillRect(0,0,256,256);
 for(let i=0;i<16;i++){g.strokeStyle=i%2?"rgba(255,255,255,.065)":"rgba(0,0,0,.42)";
  g.lineWidth=5;g.beginPath();g.moveTo(i*16+8,0);g.lineTo(i*16+2,256);g.stroke()}})}
function strand(pts,r,c){const curve=new THREE.CatmullRomCurve3(
 pts.map(p=>new THREE.Vector3(...p)));
 const m=new THREE.Mesh(new THREE.TubeGeometry(curve,16,r,6),mat(c,.58,true));
 m.castShadow=true;return m}
function signTexture(){
 const cv=document.createElement("canvas");cv.width=1024;cv.height=192;const g=cv.getContext("2d");
 g.fillStyle="#120d07";g.fillRect(0,0,1024,192);
 g.font="900 118px sans-serif";g.textAlign="center";
 g.strokeStyle="#7ee83a";g.lineWidth=7;g.strokeRect(14,14,996,164);
 g.shadowColor="#7ee83a";g.shadowBlur=26;g.fillStyle="#eaffd8";g.fillText("OneCorp",512,132);
 const t=new THREE.CanvasTexture(cv);t.colorSpace=THREE.SRGBColorSpace;return t}

/* ---- 3D colleagues: low-poly stylized outfits + smooth clean sculpted faces, realistic proportions ---- */
function buildPerson(id){
 const L=LOOK[id],root=new THREE.Group(),hips=new THREE.Group();root.add(hips);
 /* torso: tailored faceted low-poly blazer silhouette */
 const prof=L.female?[[.001,-.06],[.158,-.05],[.142,.12],[.114,.30],[.158,.47],[.180,.58],[.140,.66],[.062,.70]]
                    :[[.001,-.06],[.188,-.05],[.182,.14],[.172,.33],[.208,.49],[.226,.59],[.166,.67],[.072,.70]];
 const torso=lathe(prof,L.top,14,clothTexture(id,L),true);torso.scale.z=.72;hips.add(torso);
 hips.add(sph(.180,L.top,0,.61,0,1.04,.48,.70,true));
 if(L.skirt){const sk=lathe([[.255,-.44],[.232,-.28],[.192,-.10],[.158,.02]],L.bottom||0x22262e,14,skirtTexture(L),true);
   sk.scale.z=.78;hips.add(sk)}
 if(L.scarf){const sc=new THREE.Mesh(new THREE.TorusGeometry(.125,.032,8,18),mat(L.scarf,.62,true));
   sc.position.y=.66;sc.rotation.x=Math.PI/2.25;sc.castShadow=true;hips.add(sc);
   const tail=box(.082,.26,.028,L.scarf,.09,.44,.16);tail.rotation.z=.08;hips.add(tail)}
 /* head: smooth clean sculpted face, realistic proportion scale */
 const F=FACE[id]||{fw:.88,fh:1.14,jawW:.78,chinY:-.215,noseW:1,noseL:1};
 const head=new THREE.Group();head.position.y=.865;head.scale.setScalar(L.female?.548:.528);hips.add(head);
 hips.add(cyl(.040,.050,.18,L.skin,0,.745,0));
 head.add(cyl(.046,.058,.14,L.skin,0,-.195,0));
 head.add(sph(.225,L.skin,0,0,0,F.fw,F.fh,.98));                      // cranium/face silhouette
 head.add(sph(.142,L.skin,0,-.138,.018,F.jawW,.88,.84));              // sculpted jawline
 head.add(sph(.054,L.skin,0,F.chinY,.058,F.jawW*.95,.54,.72));        // clean chin
 [-1,1].forEach(sd=>{head.add(sph(.030,L.skin,sd*(.224*F.fw),-.005,-.012,.38,.78,.52))}); // aligned ears
 /* curved face shell carrying crisp 768x768 painted features, exact UV-to-3D match */
 const face=new THREE.Mesh(
   new THREE.SphereGeometry(.229,44,32,Math.PI/2-.84,1.68,.56,1.56),
   new THREE.MeshStandardMaterial({map:faceTexture(id,L),transparent:true,
     roughness:.52,polygonOffset:true,polygonOffsetFactor:-2,depthWrite:false}));
 face.scale.set(F.fw,F.fh,.98);face.renderOrder=3;head.add(face);
 /* high, sculpted 3D nose bridge + refined tip + delicate narrow wings (高鼻) */
 const nw=F.noseW||1,nl=F.noseL||1;
 const bridge=cyl(.0085*nw,.0135*nw,.084*nl,L.skin,0,-.006,.228,16);
 bridge.rotation.x=-.24;bridge.scale.z=1.18;head.add(bridge);          // sleek high straight bridge
 head.add(sph(.0165,L.skin,0,-.042,.242,.80*nw,.74,.88));             // refined sculpted tip
 [-1,1].forEach(sd=>{
   head.add(sph(.0105,L.skin,sd*.0145*nw,-.046,.227,.72,.62,.68));    // delicate narrow nasal wings
 });
 /* glasses aligned precisely to larger eye centres, clearing the high nose bridge */
 if(L.glasses){
   const gCol=L.glasses==="cat"?0x241e22:(L.glasses==="round"?0x4a3b2c:0x22262e);
   const gMat=mat(gCol,.32);
   const ey=.034,ez=.244,ex=.062*(F.fw/.82);
   [-1,1].forEach(sd=>{
     const rad=L.glasses==="round"?.050:.052;
     const ring=new THREE.Mesh(new THREE.TorusGeometry(rad,.0038,8,28),gMat);
     ring.position.set(sd*ex,ey,ez);
     ring.scale.set(L.glasses==="rect"?1.10:1.04,L.glasses==="rect"?.76:(L.glasses==="cat"?.84:.96),1);
     if(L.glasses==="cat")ring.rotation.z=sd*.10;
     head.add(ring);
     const arm=box(.0055,.0055,.20,gCol,sd*(ex+.050),ey+.010,.148);head.add(arm);
   });
   head.add(box(.022,.0055,.0065,gCol,0,ey+.010,ez));
 }
 /* dignified trimmed silver-grey beard + neat mustache for Vance */
 if(L.beard){
   const b=sph(.132,0xcbc2b0,0,-.176,.066,.88,.92,.72);head.add(b);
   const jawB=sph(.088,0xc5bba8,0,-.206,.098,.78,.68,.64);head.add(jawB);
   const mo=new THREE.Mesh(new THREE.TorusGeometry(.036,.011,8,22,Math.PI),mat(0xd8d0be,.78));
   mo.position.set(0,-.072,.218);mo.rotation.z=Math.PI;mo.scale.set(1.10,.50,.78);head.add(mo);
 }
 /* hair: partial-sphere cap swept back + style pieces, face stays clear */
 const hairTex=hairTexture(L);
 const hairMat=new THREE.MeshStandardMaterial({map:hairTex,color:0xd8d2cc,roughness:.66});
 const capGeo=new THREE.SphereGeometry(.24,32,24,0,Math.PI*2,0,Math.PI*.58);
 const cap=new THREE.Mesh(capGeo,hairMat);
 cap.scale.set(.97,1.1,1.03);cap.position.set(0,.038,-.03);cap.rotation.x=-.34;
 cap.castShadow=true;head.add(cap);
 const backHair=(len,rad)=>{const b=new THREE.Mesh(
   new THREE.CylinderGeometry(rad,rad*1.2,len,22),hairMat);
   b.position.set(0,-len/2+.08,-.145);b.scale.z=.62;b.castShadow=true;head.add(b)};
 const fringe=(sd,y=.2)=>{const f=sph(.095,L.hair,sd*.11,y,.13,1.2,.5,.68);
   f.material=hairMat;f.rotation.z=sd*-.28;f.rotation.y=sd*.3;head.add(f)};
 if(L.style==="waves"){backHair(.68,.19);
   [-1,1].forEach(sd=>{for(let i=0;i<4;i++){const x0=sd*(.17+i*.028),ph=i*1.5;
     head.add(strand([[x0,.16,.1-i*.03],[sd*(.265+Math.sin(ph)*.04),-.02,.1],
       [sd*(.2+Math.cos(ph)*.045),-.26,.14],[sd*(.27+Math.sin(ph+1)*.035),-.48,.1],
       [sd*.22,-.66,.07 ]],.033-i*.003,i%2?0xb98d4e:0xd9b36c))}})}
 if(L.style==="bob"){backHair(.52,.21);fringe(-1,.17);fringe(1,.17);
   [-1,1].forEach(sd=>{const side=new THREE.Mesh(
     new THREE.CylinderGeometry(.066,.088,.54,16),hairMat);
     side.position.set(sd*.19,-.16,-.01);side.scale.z=.8;side.scale.y=.95;side.castShadow=true;head.add(side);
     head.add(sph(.07,L.hair,sd*.19,-.42,-.01,.95,.6,.82));
     for(let i=0;i<3;i++)head.add(strand(
       [[sd*(.15+i*.045),.2,.1-i*.06],[sd*(.215+i*.02),-.08,.09-i*.05],
        [sd*(.195+i*.02),-.36,.05-i*.04]],.026,i%2?0x2c2019:0x17100c))})}
 if(L.style==="bun"){backHair(.2,.19);fringe(-1,.19);fringe(1,.19);
   const bun=sph(.11,L.hair,0,.345,-.07,1,.92,1);bun.material=hairMat;head.add(bun);
   head.add(strand([[0,.26,-.14],[.075,.36,-.1],[0,.43,-.05],[-.075,.36,-.09]],.032,L.hair));
   [-1,1].forEach(sd=>head.add(strand(
     [[sd*.18,.14,.08],[sd*.225,-.06,.07],[sd*.2,-.24,.05]],.03,L.hair)))}
 if(L.style==="olsen"){backHair(.56,.205);
   /* soft center-parted honey-auburn curtain bangs + romantic shoulder-length waves */
   [-1,1].forEach(sd=>{
     const bang=sph(.092,L.hair,sd*.115,.185,.125,1.15,.52,.70);
     bang.material=hairMat;bang.rotation.z=sd*-.34;bang.rotation.y=sd*.32;head.add(bang);
     /* face-framing curtain sweep */
     head.add(strand([[sd*.06,.22,.16],[sd*.175,.12,.165],[sd*.225,-.06,.13],[sd*.21,-.26,.10]],.026,0xb57242));
     /* cascading layered auburn-honey waves */
     for(let i=0;i<3;i++){const x0=sd*(.175+i*.026),ph=i*1.3;
       head.add(strand([[x0,.16,.08-i*.035],[sd*(.25+Math.sin(ph)*.03),-.04,.09-i*.02],
         [sd*(.21+Math.cos(ph)*.035),-.24,.11-i*.02],[sd*(.245+Math.sin(ph+1)*.03),-.44,.07]],
         .031-i*.003,i%2?0x8c4c2a:0xb06c3c))}
   })}
 if(L.style==="pony"){fringe(-1,.19);fringe(1,.19);
   for(let i=0;i<6;i++)head.add(sph(.062-i*.006,L.hair,
     .17+Math.sin(i*.9)*.03,.14-i*.125,-.1+i*.035,1,1.25,1));
   head.add(sph(.05,0xc94f7c,.15,.2,-.13));
   [-1,1].forEach(sd=>head.add(strand(
     [[sd*.17,.15,.07],[sd*.215,-.05,.05],[sd*.19,-.2,.03]],.028,L.hair)))}
 if(L.style==="hat"){[-1,1].forEach(sd=>head.add(strand(
     [[sd*.19,.12,-.02],[sd*.22,-.12,0],[sd*.2,-.3,.03]],.04,0xd8d2c2)));
   head.add(cyl(.31,.33,.035,0x3a2c4e,0,.185,0,26));
   head.add(cyl(.135,.195,.3,0x46365c,0,.345,0,20));
   head.add(cyl(.2,.205,.06,0xc9a15e,0,.225,0,20))}
 if(L.style==="messy"){for(let i=0;i<7;i++){const cone=new THREE.Mesh(
     new THREE.ConeGeometry(.052,.17,10),hairMat);
     cone.position.set(-.16+i*.053,.245,-.05+((i%2)*.07));
     cone.rotation.z=(i-3)*-.16;cone.rotation.x=-.15;cone.castShadow=true;head.add(cone)}
   [-1,1].forEach(sd=>head.add(box(.035,.13,.07,L.hair,sd*.205,.02,.05)))}
 if(L.style==="grey"){[-1,1].forEach(sd=>{
   head.add(strand([[sd*.18,.16,-.04],[sd*.225,-.02,-.02],[sd*.21,-.18,0]],.045,L.hair))});
   const top=sph(.19,L.hair,0,.13,-.07,1,.62,1);top.material=hairMat;head.add(top)}
 if(L.style==="short"||L.style==="sport"){
   const sweep=sph(.17,L.hair,id==="marcus"?.035:-.02,.155,.045,1.08,.55,.95);
   sweep.material=hairMat;sweep.rotation.z=id==="marcus"?.14:-.08;head.add(sweep);
   [-1,1].forEach(sd=>head.add(box(.034,L.style==="sport"?.1:.15,.075,L.hair,sd*.205,.015,.05)));
   if(id==="alan")[-1,1].forEach(sd=>head.add(sph(.045,0x9a8a76,sd*.2,.09,.03,.6,1,.8)))}
 /* arms + legs: sleek low-poly limbs, crisp joints */
 const arms={},legs={};
 const shoeCol=L.sport?0x263a5c:0x1b1e24;
 [-1,1].forEach(sd=>{
   const sh=new THREE.Group();sh.position.set(sd*(L.female?.225:.255),.57,0);hips.add(sh);
   sh.add(limb(L.female?.056:.066,.30,L.top,true));
   const el=new THREE.Group();el.position.y=-.30;sh.add(el);
   el.add(limb(L.female?.044:.052,.26,L.top,true));el.add(sph(.046,L.skin,0,-.28,0,.8,1.02,.82,false));
   for(let f=0;f<4;f++){const fg=cyl(.010,.008,.066,L.skin,-.028+f*.019,-.35,.012,6);
     fg.rotation.x=.25;el.add(fg)}
   arms[sd<0?"L":"R"]={sh,el};
   const hip=new THREE.Group();hip.position.set(sd*.115,-.04,0);hips.add(hip);
   hip.add(limb(L.skirt?.070:.088,.45,L.skirt?L.skin:L.bottom,!L.skirt));
   const knee=new THREE.Group();knee.position.y=-.45;hip.add(knee);
   knee.add(sph(.068,L.skirt?L.skin:L.bottom,0,0,.015,1,.88,1,!L.skirt));
   knee.add(limb(L.skirt?.054:.064,.43,L.skirt?L.skin:L.bottom,!L.skirt));
   const shoe=box(.105,.062,.24,shoeCol,0,-.455,.052);knee.add(shoe);
   if(L.sport)knee.add(box(.112,.024,.25,0xf2f4f7,0,-.478,.055));
   knee.add(sph(.052,shoeCol,0,-.458,.165,1,.60,1.12,true));
   legs[sd<0?"L":"R"]={hip,knee}});
 root.userData={id,hips,head,arms,legs,phase:Math.random()*9};
 setPose(root,1,0);
 return root}
function setPose(p,seat,t){ /* seat 1=sitting typing, 0=standing/walking */
 const u=p.userData,s=seat;
 u.hips.position.y=.94-.44*s;
 u.legs.L.hip.rotation.x=u.legs.R.hip.rotation.x=-1.45*s;
 u.legs.L.knee.rotation.x=u.legs.R.knee.rotation.x=1.42*s;
 const type=s>0.5?Math.sin(t*7+u.phase)*.07:0;
 const swing=(1-s)*Math.sin(t*5+u.phase)*.42;
 u.arms.L.sh.rotation.x=-.95*s+swing;
 u.arms.R.sh.rotation.x=-.95*s-swing;
 u.arms.L.sh.rotation.z=-.2;u.arms.R.sh.rotation.z=.2;
 u.arms.L.el.rotation.x=-.55*s+type-(1-s)*.18;
 u.arms.R.el.rotation.x=-.55*s-type-(1-s)*.18;
 u.head.rotation.x=.04*s+Math.sin(t*.8+u.phase)*.03;
 u.head.rotation.y=Math.sin(t*.5+u.phase)*.12*s;
 if(s<0.5){const sw=Math.sin(t*5+u.phase)*.52;
   u.legs.L.hip.rotation.x=sw;u.legs.R.hip.rotation.x=-sw;
   u.legs.L.knee.rotation.x=Math.max(0,-sw)*.7;
   u.legs.R.knee.rotation.x=Math.max(0,sw)*.7}}
let _deskWood=null,_paperTex=null;
function getDeskWood(){
 if(_deskWood)return _deskWood;
 _deskWood=canvasTex(512,256,g=>{g.fillStyle="#96652f";g.fillRect(0,0,512,256);
  for(let j=0;j<5;j++){g.fillStyle=j%2?"#a06c38":"#8a5a2c";g.fillRect(0,j*52,512,52);
   g.fillStyle="rgba(80,48,20,.45)";g.fillRect(0,j*52,512,2)}
  for(let i=0;i<110;i++){g.strokeStyle=`rgba(120,76,36,${.15+(i%5)*.05})`;g.lineWidth=1.6;
   const y=(i*37)%256;g.beginPath();g.moveTo(0,y);
   g.bezierCurveTo(150,y+5,340,y-5,512,y+3);g.stroke()}});
 return _deskWood;
}
function getPaperTex(){
 if(_paperTex)return _paperTex;
 _paperTex=canvasTex(128,176,g=>{g.fillStyle="#e9e0ca";g.fillRect(0,0,128,176);
  g.fillStyle="#8a7a5c";for(let i=0;i<9;i++)g.fillRect(14,22+i*16,100-(i%3)*22,4)});
 return _paperTex;
}
function screenTex(id){return canvasTex(256,160,g=>{
 g.fillStyle="#0d2422";g.fillRect(0,0,256,160);g.fillStyle="#123a36";g.fillRect(0,0,256,26);
 g.fillStyle="#7ff0d4";g.font="bold 15px sans-serif";g.fillText("OneCorp",12,18);
 const cols=["#2dd4bf","#f5b64c","#7dd3fc","#f0abfc"];
 for(let i=0;i<7;i++){g.fillStyle=cols[i%4];const h=26+((i*41+id.length*17)%74);
  g.fillRect(22+i*32,140-h,19,h)}
 g.strokeStyle="#eaffd8";g.lineWidth=3;g.beginPath();g.moveTo(16,112);
 for(let i=1;i<8;i++)g.lineTo(16+i*32,112-((i*29+id.length*11)%62));g.stroke()})}
function deskUnit(c){
 const g=new THREE.Group();
 const dw=getDeskWood();
 const top=new THREE.Mesh(new THREE.BoxGeometry(1.8,.09,.78),
   new THREE.MeshStandardMaterial({map:dw,roughness:.55}));
 top.position.y=.74;top.castShadow=top.receiveShadow=true;g.add(top);
 const body=new THREE.Mesh(new THREE.BoxGeometry(1.52,.62,.58),
   new THREE.MeshStandardMaterial({map:dw,roughness:.68}));
 body.position.y=.37;body.castShadow=body.receiveShadow=true;g.add(body);
 [-.42,.42].forEach(x=>{g.add(box(.72,.5,.025,0x8a5c2e,x,.38,.3,.6));
   g.add(box(.3,.028,.03,0xd8b878,x,.52,.325,.4));
   g.add(box(.66,.02,.028,0x6e4822,x,.38,.315,.6))});
 g.add(box(1.86,.035,.05,0xc9a15e,0,.685,.41,.4));
 const mx=["marcus","evelyn","alan","vance","sophie"].includes(c.id)?-.6:.6;
 const mon=box(.42,.27,.035,0x11151b,mx,.95,-.14);mon.rotation.y=mx<0?.16:-.16;g.add(mon);
 const scr=new THREE.Mesh(new THREE.PlaneGeometry(.39,.24),
   new THREE.MeshBasicMaterial({map:screenTex(c.id||"x")}));
 scr.position.set(mx,.95,-.162);scr.rotation.y=Math.PI+(mx<0?.16:-.16);g.add(scr);
 g.add(box(.07,.16,.05,0x1e2229,mx,.79,-.14));
 g.add(box(.38,.025,.15,0x1e2229,-.02,.795,.13));
 for(let r=0;r<3;r++)for(let k=0;k<9;k++)
   g.add(box(.032,.008,.03,0x3c434e,-.16+k*.04,.81,.085+r*.045));
 const paper=new THREE.Mesh(new THREE.BoxGeometry(.3,.012,.42),
   new THREE.MeshStandardMaterial({map:getPaperTex(),roughness:.9}));
 paper.position.set(mx<0?.58:-.58,.79,.04);paper.rotation.y=.12;g.add(paper);
 g.add(cyl(.045,.04,.1,0x2dd4bf,mx<0?.78:-.78,.83,.2));
 g.add(box(.11,.018,.2,0x14161a,mx<0?.3:-.3,.79,.22));
 const chair=new THREE.Group();chair.position.set(0,0,-1.02);
 chair.add(box(.52,.07,.46,0x26262e,0,.5,0));chair.add(box(.52,.52,.07,0x2c2c34,0,.82,-.22));
 chair.add(cyl(.035,.035,.46,0x454a52,0,.25,0));
 [-1,1].forEach(sd=>chair.add(box(.05,.2,.3,0x26262e,sd*.3,.62,-.05)));g.add(chair);
 g.traverse(o=>o.userData.colleagueId=c.id);
 return g}
function eveningLights(scene,present){
 scene.add(new THREE.AmbientLight(0xffe2bc,present?.42:.36));
 const key=new THREE.DirectionalLight(0xffe4ba,present?.5:.46);
 key.position.set(4,9,7);key.castShadow=true;
 key.shadow.mapSize.set(1024,1024);scene.add(key);
 const warm=new THREE.PointLight(0xffc98a,present?.4:.36,24);
 warm.position.set(0,4.2,1.5);scene.add(warm);
 const teal=new THREE.PointLight(0x52f0da,present?.14:.34,20);
 teal.position.set(-7.6,2.8,2.2);scene.add(teal);
 if(present){const face=new THREE.PointLight(0xffe8cc,.3,9);
  face.position.set(0,2.1,2.6);scene.add(face)}}
function room(scene){
 const fc=document.createElement("canvas");fc.width=512;fc.height=512;const fg=fc.getContext("2d");
 fg.fillStyle="#a87439";fg.fillRect(0,0,512,512);
 for(let j=0;j<8;j++){fg.fillStyle=j%2?"#b47e42":"#9b6932";fg.fillRect(0,j*64,512,64);
   fg.fillStyle="rgba(76,46,18,.30)";fg.fillRect(0,j*64,512,2);
   fg.fillRect((j*173)%512,j*64,2,64);
   for(let k=0;k<28;k++){fg.fillStyle=`rgba(165,112,56,${.09+Math.random()*.12})`;
     fg.fillRect(Math.random()*512,j*64+6+Math.random()*52,32+Math.random()*90,1.4)}}
 const ftex=new THREE.CanvasTexture(fc);ftex.colorSpace=THREE.SRGBColorSpace;
 ftex.wrapS=ftex.wrapT=THREE.RepeatWrapping;ftex.repeat.set(2.4,1.9);
 const floor=new THREE.Mesh(new THREE.PlaneGeometry(13.8,17.6),
   new THREE.MeshStandardMaterial({map:ftex,roughness:.76}));
 floor.rotation.x=-Math.PI/2;floor.position.set(0,0,1.0);floor.receiveShadow=true;scene.add(floor);
 /* Thick dark navy-slate floating architectural platform slab matching nocturnal hologram look */
 scene.add(box(13.86,.40,17.66,0x6e4a24,0,-.20,1.0,.82));
 scene.add(box(13.86,1.08,17.66,0x0f1a28,0,-.94,1.0,.88));
 /* Continuous soft mint-teal holographic sheen kissing the beam-facing left edge */
 const edgeGlowTex=canvasTex(256,64,g=>{
   const gr=g.createLinearGradient(0,0,0,64);
   gr.addColorStop(0,"rgba(78,245,222,.56)");
   gr.addColorStop(0.32,"rgba(45,212,191,.18)");
   gr.addColorStop(1,"rgba(45,212,191,0)");
   g.fillStyle=gr;g.fillRect(0,0,256,64);
 });
 const edgeStripL=new THREE.Mesh(new THREE.PlaneGeometry(17.6,2.2),
   new THREE.MeshBasicMaterial({map:edgeGlowTex,transparent:true,depthWrite:false}));
 edgeStripL.rotation.x=-Math.PI/2;edgeStripL.rotation.z=-Math.PI/2;
 edgeStripL.position.set(-5.82,.022,1.0);scene.add(edgeStripL);
 /* Complete continuous glowing holographic rim wrapping ALL 4 edges (no abrupt half-line cutoff!) */
 const holoRimL=new THREE.MeshBasicMaterial({color:0x58f5df,transparent:true,opacity:.72});
 const holoRimAll=new THREE.MeshBasicMaterial({color:0x34e0c8,transparent:true,opacity:.32});
 const rimL=new THREE.Mesh(new THREE.BoxGeometry(.07,.06,17.74),holoRimL);rimL.position.set(-6.93,-.015,1.0);scene.add(rimL);
 const rimR=new THREE.Mesh(new THREE.BoxGeometry(.055,.045,17.74),holoRimAll);rimR.position.set(6.93,-.015,1.0);scene.add(rimR);
 const rimF=new THREE.Mesh(new THREE.BoxGeometry(13.92,.05,0.06),holoRimAll);rimF.position.set(0,-.015,9.84);scene.add(rimF);
 const rimB=new THREE.Mesh(new THREE.BoxGeometry(13.92,.045,0.055),holoRimAll);rimB.position.set(0,-.015,-7.84);scene.add(rimB);
 /* Lower floating base halo so the office hovers seamlessly in projected light instead of looking pasted on */
 const underGlowTex=canvasTex(256,256,g=>{
   const rg=g.createRadialGradient(128,128,18,128,128,124);
   rg.addColorStop(0,"rgba(52,224,200,.24)");
   rg.addColorStop(0.55,"rgba(28,184,166,.08)");
   rg.addColorStop(1,"rgba(0,0,0,0)");
   g.fillStyle=rg;g.fillRect(0,0,256,256);
 });
 const underGlow=new THREE.Mesh(new THREE.PlaneGeometry(17.8,21.6),
   new THREE.MeshBasicMaterial({map:underGlowTex,transparent:true,depthWrite:false,side:THREE.DoubleSide}));
 underGlow.rotation.x=-Math.PI/2;
 underGlow.position.set(0,-1.55,1.0);scene.add(underGlow);
 const baseRimF=new THREE.Mesh(new THREE.BoxGeometry(13.90,.035,0.04),
   new THREE.MeshBasicMaterial({color:0x34e0c8,transparent:true,opacity:.26}));
 baseRimF.position.set(0,-1.47,9.83);scene.add(baseRimF);
 /* Classic gold-trimmed red aisle carpets down the center */
 for(let i=0;i<3;i++){scene.add(box(1.55,.035,3.35,0x6e1e18,0,.02,-2.35+i*3.45,.95));
   scene.add(box(1.69,.02,3.49,0xa37f40,0,.005,-2.35+i*3.45,.8))}
 /* Open-air floating diorama (no tall enclosing walls blocking the beam/starry sky) — keep side cabinets */
 [-5.35,5.35].forEach(x=>{scene.add(box(.75,1.15,2.1,x<0?0x66747e:0x4f555d,x,.58,.2,.7));
   for(let i=0;i<3;i++)scene.add(box(.06,.05,.55,0x2c323a,x-Math.sign(x)*.4,.36+i*.36,-.2))});
 /* front rest area: olive sofa on left, coffee machine on right */
 const sofa=new THREE.Group();sofa.position.set(-2.15,0,8.15);sofa.rotation.y=Math.PI;scene.add(sofa);
 sofa.add(box(2.05,.36,.82,0x3d4c30,0,.28,0,.9));
 sofa.add(box(2.05,.62,.22,0x35452a,0,.72,.32,.9));
 [-1.08,1.08].forEach(x=>sofa.add(box(.24,.54,.86,0x35452a,x,.5,0,.9)));
 [-.47,.47].forEach((x,i)=>{sofa.add(box(.86,.14,.66,i?0x435434:0x4a5a38,x,.5,-.03,.92));
   const cush=box(.44,.44,.13,i?0x2b6a62:0xb46a45,x,.76,.2,.92);cush.rotation.x=-.16;sofa.add(cush)});
 [-.9,.9].forEach(x=>[-.3,.3].forEach(z=>sofa.add(cyl(.032,.032,.12,0x2a1c10,x,.06,z))));
 const coffee=new THREE.Group();coffee.name="coffeeMachine";coffee.position.set(2.3,0,8.15);scene.add(coffee);
 coffee.add(box(1.0,1.28,.62,0x34373f,0,.68,0,.45));
 coffee.add(box(1.06,.08,.68,0x22242a,0,1.36,0,.4));
 coffee.add(box(1.02,.035,.03,0xc9a15e,0,1.3,.33,.35));
 coffee.add(cyl(.2,.24,.24,0x3a2c1e,0,1.52,-.05));
 coffee.add(box(.86,.34,.04,0x2e3138,0,1.08,.32,.35));
 coffee.add(box(.4,.16,.02,0x0d2422,-.16,1.12,.345,.3));
 coffee.add(box(.3,.035,.012,0x2dd4bf,-.16,1.15,.36,.3));
 [.18,.32].forEach(x=>coffee.add(cyl(.035,.035,.03,0xc9a15e,x,1.12,.345)));
 coffee.add(box(.5,.2,.3,0x1b1c20,0,.82,.22,.4));
 [-.09,.09].forEach(x=>coffee.add(cyl(.022,.028,.12,0x9aa0a8,x,.68,.3)));
 coffee.add(cyl(.085,.065,.13,0xe8e2d4,0,.5,.3));
 coffee.add(cyl(.1,.1,.018,0x6e4a26,0,.565,.3));
 coffee.add(box(.78,.05,.5,0x33373d,0,.42,.16,.35));
 for(let i=0;i<5;i++)coffee.add(box(.68,.012,.035,0x14161a,0,.45,.0+i*.09,.35));
 const wand=cyl(.016,.016,.5,0x9aa0a8,.56,.72,.24);wand.rotation.z=.35;coffee.add(wand);
 coffee.add(box(.9,.1,.56,0x17181c,0,.05,0,.5));
 const coffeeHit=new THREE.Mesh(
   new THREE.BoxGeometry(1.5,1.85,1.15),
   new THREE.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false}));
 coffeeHit.position.set(0,.88,.08);coffee.add(coffeeHit);
 const coffeeGlowLight=new THREE.PointLight(0xffb85c,0,2.6,2);
 coffeeGlowLight.position.set(0,.92,.58);coffee.add(coffeeGlowLight);
 const coffeeGlowHalo=new THREE.Mesh(
   new THREE.SphereGeometry(.42,18,14),
   new THREE.MeshBasicMaterial({color:0xffc26e,transparent:true,opacity:0,depthWrite:false}));
 coffeeGlowHalo.position.set(0,.88,.22);coffeeGlowHalo.scale.set(1.25,1.15,.85);coffee.add(coffeeGlowHalo);
 const coffeeSteam=[];
 for(let i=0;i<3;i++){
   const p=new THREE.Mesh(
     new THREE.SphereGeometry(.055+i*.012,10,8),
     new THREE.MeshBasicMaterial({color:0xf3eadc,transparent:true,opacity:0,depthWrite:false}));
   p.position.set((i-1)*.04,.64+i*.11,.31);coffee.add(p);coffeeSteam.push(p);
 }
 coffee.traverse(o=>{o.userData.coffeeMachine=true});
 coffee.userData.glowLight=coffeeGlowLight;
 coffee.userData.glowHalo=coffeeGlowHalo;
 coffee.userData.steam=coffeeSteam;
 eveningLights(scene,false)}

let office=null,presenter=null,cinemaCtrl=null,officePaused=false;
function isSoftGl(renderer){
 try{
   const gl=renderer.getContext();
   const dbg=gl.getExtension("WEBGL_debug_renderer_info");
   const info=dbg?gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER);
   return /SwiftShader|llvmpipe|Software/i.test(String(info||""));
 }catch{return false}
}
function makeRenderer(el,transparent){
 const renderer=new THREE.WebGLRenderer({antialias:true,alpha:Boolean(transparent)});
 const soft=isSoftGl(renderer);
 renderer.outputColorSpace=THREE.SRGBColorSpace;
 renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
 renderer.setPixelRatio(soft?1:Math.min(devicePixelRatio,2));
 renderer.shadowMap.enabled=!soft;
 renderer.shadowMap.type=THREE.PCFSoftShadowMap;
 if(transparent)renderer.setClearColor(0x000000,0);
 el.appendChild(renderer.domElement);return renderer}

/* Single Stationary Full-Viewport Canvas:
   Starry Sky + Low-Poly Clouds + OneCorp Tower Seated Inside Dense Miniature City + Feathered Teal Beam */
let hqSkyStarted=false;
function initHqSkyline(cv){
 if(!cv||hqSkyStarted)return;
 const ctx=cv.getContext("2d");if(!ctx)return;
 hqSkyStarted=true;
 const reduceMotion=window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;
 let W=1,H=1,dpr=1;
 const stars=[],motes=[],cityRows=[],clouds=[],lowClouds=[],meteors=[];
 let nextMeteor=performance.now()+2800;
 const winColors=["#ffd782","#f6b856","#ffe9b8","#e69847","#7ff0de","#9ed8ff","#fff0cc"];

 function makeLowPolyCloud(x,y,scale,tone){
   const shade=tone==="light"?["#546275","#404c5d","#6a788b"]:["#1f2937","#171f2b","#2b3647"];
   return {x,y,scale,speed:(Math.random()>.5?1:-1)*(3.5+Math.random()*5.0),alpha:tone==="light"?.52:.62,shade};
 }

 function drawLowPolyCloud(targetCtx,cl,sec){
   const w=cl.scale;
   const span=W+w*2.6;
   const cx=((cl.x+sec*cl.speed)%span+span)%span-w*1.3;
   const cy=cl.y+Math.sin(sec*.38+cl.x*.05)*2.0;
   targetCtx.save();
   targetCtx.translate(cx,cy);
   targetCtx.globalAlpha=cl.alpha;
   const tris=[
     [[-.85,.28],[-.48,-.12],[-.12,.30],cl.shade[1]],
     [[-.48,-.12],[0,-.46],[.26,.04],cl.shade[2]],
     [[-.48,-.12],[-.12,.30],[.26,.04],cl.shade[0]],
     [[0,-.46],[.46,-.16],[.26,.04],cl.shade[0]],
     [[.46,-.16],[.88,.24],[.26,.04],cl.shade[1]],
     [[-.12,.30],[.26,.04],[.56,.30],cl.shade[1]],
     [[.26,.04],[.88,.24],[.56,.30],cl.shade[0]]
   ];
   for(let i=0;i<tris.length;i++){
     const [p1,p2,p3,col]=tris[i];
     targetCtx.fillStyle=col;
     targetCtx.beginPath();
     targetCtx.moveTo(p1[0]*w,p1[1]*w*.58);
     targetCtx.lineTo(p2[0]*w,p2[1]*w*.58);
     targetCtx.lineTo(p3[0]*w,p3[1]*w*.58);
     targetCtx.closePath();targetCtx.fill();
   }
   targetCtx.restore();
 }

 function makeCityLayer(width,yBase,sp,towerZone){
   const items=[];
   let x=-14;
   /* Always generate well past right edge so zero black strip can ever appear */
   const fillRight=Math.max(width,window.innerWidth||width)+48;
   while(x<fillRight){
     const isHigh=Math.random()<sp.towerProb;
     const bw=isHigh?(sp.minW*1.32+Math.random()*(sp.maxW*1.32-sp.minW)):(sp.minW+Math.random()*(sp.maxW-sp.minW));
     let bh=isHigh?(sp.minH*1.42+Math.random()*(sp.maxH*1.38-sp.minH)):(sp.minH+Math.random()*(sp.maxH-sp.minH));
     /* Keep buildings strictly in front of the ONECORP lettering low enough that ALL letters stay 100% visible */
     if(towerZone&&x+bw>towerZone.x0&&x<towerZone.x1){
       const maxAllowedH=yBase-towerZone.clearY;
       if(maxAllowedH<12){x+=bw-(sp.overlap+Math.random()*sp.overlap*.8);continue}
       if(bh>maxAllowedH)bh=Math.max(12,maxAllowedH-Math.random()*4);
     }
     const sideW=Math.max(4,bw*.42);
     const pitch=!isHigh&&Math.random()>.32?(3.5+Math.random()*5.5):0;
     if(towerZone&&x+bw>towerZone.x0&&x<towerZone.x1&&yBase-bh-pitch<towerZone.clearY){
       bh=Math.max(10,bh-(pitch+2));
     }
     const hasTree=!isHigh&&Math.random()<.22;
     const wins=[];
     const cols=Math.max(1,Math.floor((bw-3)/4.2));
     const rows=Math.max(1,Math.floor((bh-5)/5.2));
     for(let r=0;r<rows;r++){
       for(let c=0;c<cols;c++){
         if(Math.random()>sp.litChance)continue;
         wins.push({
           ox:2+c*4.1,oy:4+r*5.1,w:2.2,h:2.7,
           color:winColors[Math.floor(Math.random()*winColors.length)],
           phase:Math.random()*Math.PI*2,
           speed:.32+Math.random()*1.3,
           steady:Math.random()>.22
         });
       }
     }
     const sWins=[];
     const sCols=Math.max(1,Math.floor((sideW-2)/4.0));
     for(let r=0;r<rows;r++){
       for(let c=0;c<sCols;c++){
         if(Math.random()>sp.litChance*.8)continue;
         sWins.push({
           ox:1.4+c*3.8,oy:4+r*5.1,w:1.8,h:2.6,
           color:winColors[Math.floor(Math.random()*winColors.length)],
           phase:Math.random()*Math.PI*2,
           speed:.32+Math.random()*1.3,
           steady:Math.random()>.22
         });
       }
     }
     items.push({x,yBase,bw,bh,sideW,pitch,hasTree,wins,sWins,sp});
     x+=bw-(sp.overlap+Math.random()*sp.overlap*.8);
   }
   return items;
 }

 function drawCityBlock(targetCtx,b,sec){
   const {sp}=b;
   const topY=b.yBase-b.bh;
   targetCtx.fillStyle=sp.front;
   targetCtx.fillRect(b.x,topY,b.bw,b.bh+44);
   targetCtx.fillStyle=sp.side;
   targetCtx.fillRect(b.x+b.bw-1,topY+2,b.sideW,b.bh+42);
   if(b.pitch>0){
     targetCtx.fillStyle=sp.roof;
     targetCtx.beginPath();
     targetCtx.moveTo(b.x-1,topY+.5);
     targetCtx.lineTo(b.x+b.bw*.5,topY-b.pitch);
     targetCtx.lineTo(b.x+b.bw+1,topY+.5);
     targetCtx.closePath();targetCtx.fill();
   }else{
     targetCtx.fillStyle=sp.roof;
     targetCtx.beginPath();
     targetCtx.moveTo(b.x,topY);
     targetCtx.lineTo(b.x+b.sideW*.65,topY-3.2);
     targetCtx.lineTo(b.x+b.bw+b.sideW,topY-1.2);
     targetCtx.lineTo(b.x+b.bw+b.sideW-1,topY+2.4);
     targetCtx.lineTo(b.x+b.bw,topY+.5);
     targetCtx.closePath();targetCtx.fill();
   }
   for(let i=0;i<b.wins.length;i++){
     const w=b.wins[i];
     const f=w.steady?(.74+.26*Math.sin(sec*w.speed+w.phase)):(Math.sin(sec*w.speed+w.phase)>-.25?.9:.12);
     targetCtx.globalAlpha=sp.winAlpha*f;
     targetCtx.fillStyle=w.color;
     targetCtx.fillRect(b.x+w.ox,topY+w.oy,w.w,w.h);
   }
   for(let i=0;i<b.sWins.length;i++){
     const w=b.sWins[i];
     const f=w.steady?(.70+.30*Math.sin(sec*w.speed+w.phase)):(Math.sin(sec*w.speed+w.phase)>-.2?.82:.1);
     targetCtx.globalAlpha=sp.winAlpha*.78*f;
     targetCtx.fillStyle=w.color;
     targetCtx.fillRect(b.x+b.bw+w.ox,topY+w.oy+1.5,w.w,w.h);
   }
   targetCtx.globalAlpha=1;
   if(b.hasTree){
     const tx=b.x+b.bw+2,ty=topY+b.bh-2;
     targetCtx.fillStyle="#182e24";
     targetCtx.beginPath();targetCtx.moveTo(tx-4,ty);targetCtx.lineTo(tx,ty-11);targetCtx.lineTo(tx+4,ty);targetCtx.closePath();targetCtx.fill();
     targetCtx.fillStyle="#224032";
     targetCtx.beginPath();targetCtx.moveTo(tx-3,ty-4);targetCtx.lineTo(tx,ty-13);targetCtx.lineTo(tx+3,ty-4);targetCtx.closePath();targetCtx.fill();
   }
 }

 function getTowerGeom(){
   const cRect=cv.getBoundingClientRect();
   const officeEl=document.getElementById("office3d");
   const oRect=officeEl?officeEl.getBoundingClientRect():null;
   const headerEl=document.getElementById("appHeader");
   const hBottom=headerEl?headerEl.getBoundingClientRect().bottom-cRect.top:54;
   const sceneEl=document.querySelector(".hq-scene");
   const sceneBottom=sceneEl?sceneEl.getBoundingClientRect().bottom-cRect.top:460;
   const officeLeft=oRect&&oRect.width>80?oRect.left-cRect.left:W*.27;
   const officeTop=oRect&&oRect.width>80?oRect.top-cRect.top:hBottom+36;
   const officeH=oRect&&oRect.width>80?oRect.height:336;
   const officeW=oRect&&oRect.width>80?oRect.width:W*.72;

   /* Move tower inward from the left edge so city buildings frame BOTH its left and right flanks */
   const tx=Math.max(22,Math.min(40,Math.round(W*.072)));
   const maxFitTw=Math.max(66,officeLeft-tx-8);
   const tw=Math.max(66,Math.min(90,maxFitTw,W*.205));
   const halfW=tw*.5,roofH=tw*.21;
   const topY=Math.max(58,hBottom+10);
   const centerTopY=topY+roofH*2;

   /* Keep ALL letters of ONECORP (O/N/E & C/O/R/P) cleanly readable above foreground rooftops */
   const lettersEndY=Math.max(centerTopY+236,Math.min(sceneBottom-30,topY+356));
   const faceH=lettersEndY-centerTopY;
   return {tx,topY,tw,faceH,halfW,roofH,lettersEndY,sceneBottom,officeLeft,officeTop,officeW,officeH};
 }

 function syncTowerHitbox(g){
   const btn=document.getElementById("brandMarkBtn");
   const sc=btn?btn.parentElement:null;
   if(!btn||!sc)return;
   const cRect=cv.getBoundingClientRect();
   const sr=sc.getBoundingClientRect();
   const offX=cRect.left-sr.left,offY=cRect.top-sr.top;
   btn.style.left=Math.round(g.tx+offX)+"px";
   btn.style.top=Math.round(g.topY+offY)+"px";
   btn.style.width=Math.round(g.tw)+"px";
   btn.style.height=Math.round(g.lettersEndY-g.topY)+"px";
 }

 /* Draw ONE iconic tall OneCorp Tower rising out of the middle of the urban skyline:
    - ALL letters of O/N/E & C/O/R/P stay 100% readable above the foreground rooftops
    - NO floating V-collar or flat horizontal step bar
    - Lower shaft matches surrounding city palette & sinks seamlessly behind foreground houses */
 function drawOneCorpTower(targetCtx,g,sec){
   const {tx,topY,tw,faceH,halfW,roofH,lettersEndY}=g;
   const cx=tx+halfW;
   const sideTopY=topY+roofH;
   const centerTopY=topY+roofH*2;
   const skew=roofH/halfW;
   const deepY=H+80;
   const pulse=.5+.5*Math.sin(sec*1.85);
   const aperturePulse=.5+.5*Math.sin(sec*2.35);

   /* Continuous skyscraper body descending deep into the ground behind the foreground city */
   targetCtx.fillStyle="#070c15";
   targetCtx.beginPath();
   targetCtx.moveTo(cx,topY);
   targetCtx.lineTo(tx+tw,sideTopY);
   targetCtx.lineTo(tx+tw,deepY);
   targetCtx.lineTo(tx,deepY);
   targetCtx.lineTo(tx,sideTopY);
   targetCtx.closePath();
   targetCtx.fill();

   /* Shaded architectural right flank descending smoothly into the city */
   targetCtx.fillStyle="#0c1522";
   targetCtx.fillRect(cx,lettersEndY-roofH,halfW,deepY-(lettersEndY-roofH));
   /* Subtle lighter left flank matching surrounding isometric house lighting */
   targetCtx.fillStyle="#09111c";
   targetCtx.fillRect(tx,lettersEndY-roofH,halfW,deepY-(lettersEndY-roofH));

   /* Tiny scattered night windows directly below the lettering so the shaft melts naturally into the city */
   const cols=4;
   const cw=(halfW-8)/cols;
   for(let r=0;r<16;r++){
     const wy=lettersEndY+4+r*8.5;
     if(wy>H)break;
     const fade=Math.max(.08,1-r*.055);
     for(let c=0;c<cols;c++){
       if(((r*11+c*7)%4)===0)continue;
       const warm=((r+c*2)%3)!==0;
       targetCtx.fillStyle=warm?`rgba(255,212,130,${.44*fade})`:`rgba(127,245,227,${.40*fade})`;
       targetCtx.fillRect(tx+4+c*cw,wy,Math.max(2.2,cw-2.6),2.8);
       if(((r*5+c*3)%3)!==0){
         targetCtx.fillRect(cx+4+c*cw,wy+1,Math.max(2.0,cw-2.8),2.6);
       }
     }
   }

   /* Isometric Roof Rim + Dark Courtyard + Glowing Mint-Teal Nested Square Crown */
   const roofGrad=targetCtx.createLinearGradient(tx,topY,tx+tw,centerTopY);
   roofGrad.addColorStop(0,"#f4f8fd");
   roofGrad.addColorStop(1,"#a5b2c4");
   targetCtx.fillStyle=roofGrad;
   targetCtx.beginPath();
   targetCtx.moveTo(cx,topY);
   targetCtx.lineTo(tx+tw,sideTopY);
   targetCtx.lineTo(cx,centerTopY);
   targetCtx.lineTo(tx,sideTopY);
   targetCtx.closePath();
   targetCtx.fill();

   const inset=(p)=>{
     const k=1-p;
     targetCtx.beginPath();
     targetCtx.moveTo(cx,sideTopY-roofH*k);
     targetCtx.lineTo(cx+halfW*k,sideTopY);
     targetCtx.lineTo(cx,sideTopY+roofH*k);
     targetCtx.lineTo(cx-halfW*k,sideTopY);
     targetCtx.closePath();
   };
   inset(.22);
   targetCtx.fillStyle="#06090f";
   targetCtx.fill();

   targetCtx.save();
   targetCtx.shadowColor="#34e0c8";
   targetCtx.shadowBlur=10+pulse*9;
   inset(.42);
   targetCtx.fillStyle="#091517";
   targetCtx.fill();
   targetCtx.strokeStyle=`rgba(62,235,212,${.80+.20*pulse})`;
   targetCtx.lineWidth=Math.max(2.0,tw*.028);
   targetCtx.stroke();
   targetCtx.restore();

   /* Left Facade: ONE single tall elongated O / N / E wrapping the full visible height */
   const lw=halfW;
   const gap=faceH*.022;
   const lh=(faceH-gap*2)/3;
   const px=lw*.07;
   const py=lh*.04;
   const bar=Math.max(lw*.25,1);

   targetCtx.save();
   targetCtx.transform(1,skew,0,1,tx,sideTopY);
   const lg=targetCtx.createLinearGradient(0,0,lw,faceH);
   lg.addColorStop(0,"#f9fcff");
   lg.addColorStop(.56,"#e1e9f4");
   lg.addColorStop(1,"#b5c3d6");
   targetCtx.fillStyle=lg;

   // O
   const o0=py,oH=lh-py*2;
   targetCtx.beginPath();
   targetCtx.rect(px,o0,lw-px*2,oH);
   targetCtx.rect(px+bar,o0+bar*.82,lw-px*2-bar*2,oH-bar*1.64);
   targetCtx.fill("evenodd");

   // N
   const n0=lh+gap+py,nH=lh-py*2;
   targetCtx.fillRect(px,n0,bar*.92,nH);
   targetCtx.fillRect(lw-px-bar*.92,n0,bar*.92,nH);
   targetCtx.beginPath();
   targetCtx.moveTo(px+bar*.42,n0);
   targetCtx.lineTo(px+bar*1.28,n0);
   targetCtx.lineTo(lw-px-bar*.42,n0+nH);
   targetCtx.lineTo(lw-px-bar*1.28,n0+nH);
   targetCtx.closePath();
   targetCtx.fill();

   // E
   const e0=(lh+gap)*2+py,eH=lh-py*2;
   const eBar=Math.max(eH*.20,8);
   targetCtx.fillRect(px,e0,bar*.96,eH);
   targetCtx.fillRect(px,e0,lw-px*2,eBar);
   targetCtx.fillRect(px,e0+(eH-eBar)*.5,lw-px*2-bar*.3,eBar);
   targetCtx.fillRect(px,e0+eH-eBar,lw-px*2,eBar);
   targetCtx.restore();

   /* Right Facade: ONE single tall elongated C / O / R / P wrapping the full visible height */
   const rgGap=faceH*.020;
   const rh=(faceH-rgGap*3)/4;
   const rpy=rh*.05;
   const rbar=Math.max(lw*.25,1);

   let oWorldX=cx+lw*.52,oWorldY=centerTopY+rh*1.5;

   targetCtx.save();
   targetCtx.transform(1,-skew,0,1,cx,centerTopY);
   const rg=targetCtx.createLinearGradient(0,0,lw,faceH);
   rg.addColorStop(0,"#c0cbd9");
   rg.addColorStop(.55,"#94a3b7");
   rg.addColorStop(1,"#6e7f96");
   targetCtx.fillStyle=rg;

   // C
   const c0=rpy,cH=rh-rpy*2,cBar=Math.max(cH*.24,8);
   targetCtx.fillRect(px,c0,lw-px*2,cBar);
   targetCtx.fillRect(px,c0,rbar*.96,cH);
   targetCtx.fillRect(px,c0+cH-cBar,lw-px*2,cBar);

   // O (illuminated mint-teal projection aperture!)
   const ro0=rh+rgGap+rpy,roH=rh-rpy*2;
   const apX=px+rbar,apY=ro0+cBar*.9,apW=lw-px*2-rbar*2,apH=roH-cBar*1.8;
   targetCtx.beginPath();
   targetCtx.rect(px,ro0,lw-px*2,roH);
   targetCtx.rect(apX,apY,apW,apH);
   targetCtx.fill("evenodd");

   /* Glowing teal projector core inside the O aperture */
   targetCtx.save();
   targetCtx.shadowColor="#34e0c8";
   targetCtx.shadowBlur=12+aperturePulse*10;
   const apGrad=targetCtx.createLinearGradient(apX,apY,apX+apW,apY+apH);
   apGrad.addColorStop(0,`rgba(195,255,246,${.78+.22*aperturePulse})`);
   apGrad.addColorStop(1,`rgba(45,212,191,${.48+.30*aperturePulse})`);
   targetCtx.fillStyle=apGrad;
   targetCtx.fillRect(apX,apY,apW,apH);
   targetCtx.strokeStyle="#a9fff3";
   targetCtx.lineWidth=1.2;
   targetCtx.strokeRect(apX,apY,apW,apH);
   targetCtx.restore();

   /* Exact canvas-local coordinates of the O aperture center */
   const apLocalX=apX+apW*.5,apLocalY=apY+apH*.5;
   oWorldX=cx+apLocalX;
   oWorldY=centerTopY+apLocalY-skew*apLocalX;

   // R
   targetCtx.fillStyle=rg;
   const r0=(rh+rgGap)*2+rpy,rH=rh-rpy*2,rHalf=rH*.56,rBar=Math.max(rH*.20,7);
   targetCtx.beginPath();
   targetCtx.rect(px,r0,lw-px*2,rHalf);
   targetCtx.rect(px+rbar*.9,r0+rBar*.8,lw-px*2-rbar*1.8,rHalf-rBar*1.6);
   targetCtx.fill("evenodd");
   targetCtx.fillRect(px,r0+rHalf-1,rbar*.96,rH-rHalf+1);
   targetCtx.beginPath();
   targetCtx.moveTo(px+rbar*1.15,r0+rHalf-1);
   targetCtx.lineTo(lw-px-rbar*.92,r0+rHalf-1);
   targetCtx.lineTo(lw-px,r0+rH);
   targetCtx.lineTo(lw-px-rbar*1.18,r0+rH);
   targetCtx.closePath();
   targetCtx.fill();

   // P
   const p0=(rh+rgGap)*3+rpy,pH=rh-rpy*2,pHalf=pH*.58,pBar=Math.max(pH*.20,7);
   targetCtx.beginPath();
   targetCtx.rect(px,p0,lw-px*2,pHalf);
   targetCtx.rect(px+rbar*.9,p0+pBar*.8,lw-px*2-rbar*1.8,pHalf-pBar*1.6);
   targetCtx.fill("evenodd");
   targetCtx.fillRect(px,p0+pHalf-1,rbar*.96,pH-pHalf+1);
   targetCtx.restore();

   /* Crisp central architectural spine dividing O/N/E and C/O/R/P */
   targetCtx.strokeStyle="#04060a";
   targetCtx.lineWidth=1.8;
   targetCtx.beginPath();
   targetCtx.moveTo(cx,centerTopY);
   targetCtx.lineTo(cx,deepY);
   targetCtx.stroke();

   targetCtx.strokeStyle="rgba(255,255,255,.08)";
   targetCtx.lineWidth=.8;
   targetCtx.beginPath();
   targetCtx.moveTo(tx,sideTopY);
   targetCtx.lineTo(cx,topY);
   targetCtx.lineTo(tx+tw,sideTopY);
   targetCtx.stroke();

   return {ox:oWorldX,oy:oWorldY};
 }

 /* Soft volumetric teal projection beam + atmospheric ambient haze behind the floating 3D office
    so the office blends naturally into the hologram instead of looking pasted onto pure black. */
 function drawProjectionBeam(targetCtx,origin,g,sec){
   const {ox,oy}=origin;
   const endX=Math.min(W-8,g.officeLeft+g.officeW*.24);
   const endTopY=Math.max(oy-18,g.officeTop+g.officeH*.14);
   const endBotY=Math.max(endTopY+40,g.officeTop+g.officeH*.82);
   const breath=.82+.18*Math.sin(sec*1.65);

   targetCtx.save();
   /* Atmospheric ambient hologram halo enveloping the whole floating 3D office */
   const haloCx=g.officeLeft+g.officeW*.50;
   const haloCy=g.officeTop+g.officeH*.52;
   const haloR=Math.max(g.officeW,g.officeH)*.72;
   const officeAura=targetCtx.createRadialGradient(haloCx,haloCy,12,haloCx,haloCy,haloR);
   officeAura.addColorStop(0,`rgba(52,224,200,${.14*breath})`);
   officeAura.addColorStop(.48,`rgba(26,160,152,${.06*breath})`);
   officeAura.addColorStop(1,"rgba(0,0,0,0)");
   targetCtx.fillStyle=officeAura;
   targetCtx.fillRect(Math.max(0,haloCx-haloR),Math.max(0,haloCy-haloR),haloR*2,haloR*2);

   const coneGrad=targetCtx.createLinearGradient(ox,oy,endX+76,(endTopY+endBotY)*.5);
   coneGrad.addColorStop(0,`rgba(92,250,228,${.42*breath})`);
   coneGrad.addColorStop(.28,`rgba(45,212,191,${.22*breath})`);
   coneGrad.addColorStop(.68,`rgba(26,184,166,${.08*breath})`);
   coneGrad.addColorStop(1,"rgba(20,184,166,0)");
   targetCtx.fillStyle=coneGrad;
   targetCtx.beginPath();
   targetCtx.moveTo(ox,oy-5);
   targetCtx.quadraticCurveTo((ox+endX)*.46,oy-8,endX+44,endTopY);
   targetCtx.lineTo(endX+44,endBotY);
   targetCtx.quadraticCurveTo((ox+endX)*.38,(oy+endBotY)*.56,ox,oy+6);
   targetCtx.closePath();
   targetCtx.fill();

   const coreGrad=targetCtx.createLinearGradient(ox,oy,endX+16,(endTopY+endBotY)*.48);
   coreGrad.addColorStop(0,`rgba(218,255,249,${.56*breath})`);
   coreGrad.addColorStop(.34,`rgba(52,224,200,${.20*breath})`);
   coreGrad.addColorStop(1,"rgba(45,212,191,0)");
   targetCtx.fillStyle=coreGrad;
   targetCtx.beginPath();
   targetCtx.moveTo(ox,oy-2);
   targetCtx.lineTo(endX+12,endTopY+(endBotY-endTopY)*.18);
   targetCtx.lineTo(endX+12,endBotY-(endBotY-endTopY)*.26);
   targetCtx.lineTo(ox,oy+3);
   targetCtx.closePath();
   targetCtx.fill();

   const topRay=targetCtx.createLinearGradient(ox,oy-4,endX+18,endTopY);
   topRay.addColorStop(0,`rgba(210,255,248,${.74*breath})`);
   topRay.addColorStop(.52,`rgba(52,224,200,${.30*breath})`);
   topRay.addColorStop(1,"rgba(52,224,200,0)");
   targetCtx.strokeStyle=topRay;
   targetCtx.lineWidth=1.2;
   targetCtx.beginPath();
   targetCtx.moveTo(ox,oy-4);
   targetCtx.quadraticCurveTo((ox+endX)*.5,oy-6,endX+18,endTopY);
   targetCtx.stroke();

   const botRay=targetCtx.createLinearGradient(ox,oy+5,endX+2,endBotY);
   botRay.addColorStop(0,`rgba(210,255,248,${.62*breath})`);
   botRay.addColorStop(.48,`rgba(52,224,200,${.24*breath})`);
   botRay.addColorStop(1,"rgba(52,224,200,0)");
   targetCtx.strokeStyle=botRay;
   targetCtx.lineWidth=1.05;
   targetCtx.beginPath();
   targetCtx.moveTo(ox,oy+5);
   targetCtx.quadraticCurveTo((ox+endX)*.4,(oy+endBotY)*.55,endX+2,endBotY);
   targetCtx.stroke();

   for(let k=0;k<2;k++){
     const p=(.24+.32*k+sec*.09)%1;
     const ax=ox+(endX-ox)*p;
     const aTop=oy-4+(endTopY-(oy-4))*p;
     const aBot=oy+5+(endBotY-(oy+5))*p;
     const fade=Math.sin(p*Math.PI)*.32*breath;
     if(fade>0.01){
       targetCtx.strokeStyle=`rgba(165,255,242,${fade})`;
       targetCtx.lineWidth=.95;
       targetCtx.beginPath();
       targetCtx.moveTo(ax,aTop+8*p);
       targetCtx.quadraticCurveTo(ax+16*p,(aTop+aBot)*.5,ax,aBot-10*p);
       targetCtx.stroke();
     }
   }

   for(let i=0;i<motes.length;i++){
     const m=motes[i];
     const prog=(m.t+sec*m.speed)%1;
     const mx=ox+(endX+26-ox)*prog;
     const yTop=oy-4+(endTopY-(oy-4))*prog;
     const yBot=oy+5+(endBotY-(oy+5))*prog;
     const my=yTop+(yBot-yTop)*m.lane;
     const fade=Math.sin(prog*Math.PI)*.65*breath;
     targetCtx.fillStyle=`rgba(150,255,240,${fade})`;
     targetCtx.beginPath();targetCtx.arc(mx,my,m.size,0,Math.PI*2);targetCtx.fill();
   }

   const flare=targetCtx.createRadialGradient(ox,oy,1,ox,oy,18);
   flare.addColorStop(0,`rgba(240,255,253,${.95*breath})`);
   flare.addColorStop(.32,`rgba(52,224,200,${.54*breath})`);
   flare.addColorStop(1,"rgba(52,224,200,0)");
   targetCtx.fillStyle=flare;
   targetCtx.beginPath();targetCtx.arc(ox,oy,18,0,Math.PI*2);targetCtx.fill();
   targetCtx.restore();
 }

 function seedScene(){
   stars.length=0;motes.length=0;cityRows.length=0;clouds.length=0;lowClouds.length=0;
   const g=getTowerGeom();
   const skyH=Math.max(460,g.lettersEndY+80);
   const starCount=Math.max(150,Math.min(260,Math.floor((W*skyH)/1900)));
   for(let i=0;i<starCount;i++){
     const r=Math.random();
     stars.push({
       x:Math.random()*W,
       y:Math.random()*skyH,
       size:r>.92?1.85:(r>.68?1.2:.72),
       base:.26+Math.random()*.68,
       phase:Math.random()*Math.PI*2,
       speed:.65+Math.random()*2.2,
       drift:(Math.random()-.5)*1.2,
       tint:r>.86?"#9ef7ea":(r>.72?"#ffe6b5":"#f3f7ff")
     });
   }
   clouds.push(makeLowPolyCloud(W*.52,g.topY+66,44,"dark"));
   clouds.push(makeLowPolyCloud(W*.86,g.topY+148,38,"dark"));
   clouds.push(makeLowPolyCloud(W*.14,g.topY+245,36,"dark"));
   clouds.push(makeLowPolyCloud(W*.44,g.topY+192,28,"light"));
   /* Subtle lower mist clouds wrapping gently across the seam where tower meets rooftops */
   lowClouds.push(makeLowPolyCloud(g.tx+g.halfW-6,g.lettersEndY+18,28,"light"));
   lowClouds.push(makeLowPolyCloud(W*.78,g.lettersEndY+36,34,"light"));
   for(let i=0;i<24;i++){
     motes.push({
       t:Math.random(),
       lane:.12+Math.random()*.76,
       speed:.065+Math.random()*.075,
       size:.75+Math.random()*1.25
     });
   }
   /* Back skyline rising behind the LEFT & RIGHT flanks of the OneCorp Tower so it sits INSIDE the district */
   const backHorizon=g.lettersEndY-24;
   const bgSp={
     front:"#060b13",side:"#0a1220",roof:"#0e1829",
     minW:12,maxW:22,minH:48,maxH:92,
     towerProb:.45,litChance:.26,winAlpha:.38,overlap:4
   };
   cityRows.push(makeCityLayer(W,backHorizon+52,bgSp,null));

   /* Dense urban district wrapping tightly around the OneCorp Tower shaft all the way to the bottom edge.
      Only the central face directly over E/P stays clear; buildings immediately beside & below interlock naturally! */
   const startY=g.lettersEndY+10;
   const rowCount=Math.max(8,Math.min(22,Math.ceil((H-startY+44)/38)));
   const stepY=(H-startY+44)/rowCount;
   const towerZone={x0:g.tx+3,x1:g.tx+g.tw-3,clearY:g.lettersEndY-2};
   for(let r=0;r<rowCount;r++){
     const depth=Math.min(1,r/Math.max(1,rowCount-1));
     const yBase=startY+r*stepY;
     const sp={
       front:depth>.55?"#0e1522":(depth>.28?"#0a101b":"#070c14"),
       side:depth>.55?"#172235":(depth>.28?"#111928":"#0b121d"),
       roof:depth>.55?"#1c273a":(depth>.28?"#141e2e":"#0e1623"),
       minW:9+depth*10,
       maxW:17+depth*16,
       minH:26+depth*22,
       maxH:54+depth*34,
       towerProb:.24+depth*.24,
       litChance:.38+depth*.22,
       winAlpha:.48+depth*.50,
       overlap:3+depth*3
     };
     cityRows.push(makeCityLayer(W,yBase,sp,towerZone));
   }
 }

 function resize(){
   const r=cv.getBoundingClientRect();
   const nextW=Math.max(1,Math.ceil(r.width||window.innerWidth));
   const nextH=Math.max(1,Math.ceil(r.height||window.innerHeight));
   W=nextW;H=nextH;
   dpr=Math.min(window.devicePixelRatio||1,2);
   cv.width=Math.round(W*dpr);
   cv.height=Math.round(H*dpr);
   ctx.setTransform(dpr,0,0,dpr,0,0);
   seedScene();
   syncTowerHitbox(getTowerGeom());
   if(reduceMotion)draw(0,performance.now());
 }

 function spawnMeteor(now){
   const startX=W*(.35+Math.random()*.6);
   const startY=Math.max(12,Math.random()*130);
   meteors.push({x:startX,y:startY,vx:-210-Math.random()*130,vy:70+Math.random()*60,born:now,life:680+Math.random()*340});
   nextMeteor=now+4500+Math.random()*5200;
 }

 function draw(sec,now){
   /* Self-heal if viewport/canvas expanded after initial layout so no right-side black strip can ever appear */
   const cr=cv.getBoundingClientRect();
   if(Math.abs(Math.ceil(cr.width)-W)>1||Math.abs(Math.ceil(cr.height)-H)>1){resize()}
   const g=getTowerGeom();

   /* 1. Pure black starry night sky fading smoothly into nocturnal city horizon */
   const bg=ctx.createLinearGradient(0,0,0,H);
   bg.addColorStop(0,"#000000");
   bg.addColorStop(Math.min(.60,(g.lettersEndY-20)/Math.max(1,H)),"#010307");
   bg.addColorStop(Math.min(.82,(g.lettersEndY+110)/Math.max(1,H)),"#070f1d");
   bg.addColorStop(1,"#091322");
   ctx.fillStyle=bg;
   ctx.fillRect(0,0,W,H);

   /* Subtle city-horizon ambient glow anchoring the OneCorp Tower inside the urban district */
   const cityGlow=ctx.createLinearGradient(0,g.lettersEndY-56,0,g.lettersEndY+88);
   cityGlow.addColorStop(0,"rgba(0,0,0,0)");
   cityGlow.addColorStop(.52,"rgba(28,48,74,.28)");
   cityGlow.addColorStop(1,"rgba(12,24,38,0)");
   ctx.fillStyle=cityGlow;
   ctx.fillRect(0,g.lettersEndY-56,W,144);

   /* Subtle mint-teal halo behind upper-left OneCorp Tower */
   const haloCx=g.tx+g.halfW,haloCy=g.topY+g.tw*.4;
   const towerHalo=ctx.createRadialGradient(haloCx,haloCy,8,haloCx,haloCy,W*.42);
   towerHalo.addColorStop(0,"rgba(52,224,200,.11)");
   towerHalo.addColorStop(0.5,"rgba(20,184,166,.028)");
   towerHalo.addColorStop(1,"rgba(0,0,0,0)");
   ctx.fillStyle=towerHalo;
   ctx.fillRect(0,0,W,g.lettersEndY+60);

   /* 2. Twinkling starfield + occasional shooting stars */
   for(let i=0;i<stars.length;i++){
     const s=stars[i];
     const tw=.52+.48*Math.sin(sec*s.speed+s.phase);
     const alpha=Math.min(1,s.base*tw);
     const sx=(s.x+sec*s.drift+W)%W;
     ctx.globalAlpha=alpha;
     ctx.fillStyle=s.tint;
     ctx.beginPath();ctx.arc(sx,s.y,s.size,0,Math.PI*2);ctx.fill();
     if(s.size>1.6&&tw>.82){
       ctx.globalAlpha=alpha*.30;
       ctx.fillRect(sx-s.size*2.2,s.y-.35,s.size*4.4,.7);
       ctx.fillRect(sx-.35,s.y-s.size*2.2,.7,s.size*4.4);
     }
   }
   ctx.globalAlpha=1;

   if(!reduceMotion&&now>=nextMeteor)spawnMeteor(now);
   for(let i=meteors.length-1;i>=0;i--){
     const m=meteors[i];
     const p=(now-m.born)/m.life;
     if(p>=1){meteors.splice(i,1);continue}
     const dt=(now-m.born)/1000;
     const mx=m.x+m.vx*dt,my=m.y+m.vy*dt;
     const tx=mx-m.vx*.14,ty=my-m.vy*.14;
     const fade=Math.sin(p*Math.PI);
     const mg=ctx.createLinearGradient(mx,my,tx,ty);
     mg.addColorStop(0,`rgba(216,255,248,${.85*fade})`);
     mg.addColorStop(1,"rgba(52,224,200,0)");
     ctx.strokeStyle=mg;ctx.lineWidth=1.3;
     ctx.beginPath();ctx.moveTo(mx,my);ctx.lineTo(tx,ty);ctx.stroke();
   }

   /* 3. Upper drifting low-poly clouds */
   for(let i=0;i<clouds.length;i++)drawLowPolyCloud(ctx,clouds[i],sec);

   /* 4. Back skyline rows (behind OneCorp Tower, rising closely along its left & right flanks!) */
   const splitRow=2;
   for(let r=0;r<splitRow&&r<cityRows.length;r++){
     const row=cityRows[r];
     for(let i=0;i<row.length;i++)drawCityBlock(ctx,row[i],sec);
   }

   /* 5. Tall OneCorp Tower — inset cleanly from left edge, ALL letters readable, shaft embedded inside city */
   const origin=drawOneCorpTower(ctx,g,sec);

   /* 6. Soft mist & dense foreground city rows overlapping directly across the tower's lower shaft */
   for(let i=0;i<lowClouds.length;i++)drawLowPolyCloud(ctx,lowClouds[i],sec);
   for(let r=splitRow;r<cityRows.length;r++){
     const row=cityRows[r];
     for(let i=0;i<row.length;i++)drawCityBlock(ctx,row[i],sec);
   }

   /* 7. Soft feathered teal holographic beam + ambient office aura radiating from the exact O aperture */
   drawProjectionBeam(ctx,origin,g,sec);
 }

 const officeView=document.getElementById("view-office");
 new ResizeObserver(resize).observe(cv);
 if(officeView)new ResizeObserver(resize).observe(officeView);
 window.addEventListener("resize",resize);
 resize();
 if(reduceMotion)return;
 const t0=performance.now();
 (function skyLoop(now){
   requestAnimationFrame(skyLoop);
   if(officePaused||(officeView&&!officeView.classList.contains("active")))return;
   draw((now-t0)/1000,now);
 })(t0);
}

let threeRetryStarted=false;
function initOffice(el,colleagues,onTap,onSecretCinema){
 initHqSkyline(document.getElementById("hqSkyCanvas"));
 if(!window.THREE){
   if(!threeRetryStarted){
     threeRetryStarted=true;
     el.innerHTML='<p class="hint">載入 3D 辦公室中…</p>';
     const sc=document.createElement("script");
     sc.src="/three.min.js?retry="+Date.now();
     sc.onload=()=>{if(window.THREE){el.innerHTML="";initOffice(el,colleagues,onTap,onSecretCinema)}else{el.innerHTML='<p class="hint">3D 載入失敗，請檢查網絡後重新整理。</p>'}};
     sc.onerror=()=>{el.innerHTML='<p class="hint">3D 載入失敗，請檢查網絡後重新整理。</p>'};
     document.head.appendChild(sc);
     return;
   }
   el.innerHTML='<p class="hint">3D 載入失敗，請檢查網絡後重新整理。</p>';
   return;
 }
 const renderer=makeRenderer(el,true);
 renderer.domElement.addEventListener("webglcontextlost",e=>{e.preventDefault()});
 const scene=new THREE.Scene();
 const camera=new THREE.PerspectiveCamera(46,1,.1,110);
 /* Straight-on front-facing symmetrical view with exact corner-fit distance so NO slab edge is ever clipped */
 const HOME={pos:new THREE.Vector3(0,11.8,22.8),look:new THREE.Vector3(0,-.25,1.0)};
 camera.position.copy(HOME.pos);camera.lookAt(HOME.look);
 room(scene);
 const coffeeObj=scene.getObjectByName("coffeeMachine");
 const people={};
 SEATS.forEach(([id,x,z])=>{
   const c=colleagues.find(k=>k.id===id),desk=deskUnit(c);
   desk.scale.setScalar(.82);desk.position.set(x,0,z);scene.add(desk); // smaller desks
   const p=buildPerson(id);p.scale.setScalar(.90);p.position.set(x,0,z-.43); // smaller employees
   p.traverse(o=>o.userData.colleagueId=id);
   scene.add(p);people[id]={p,home:new THREE.Vector3(x,0,z-.43),seat:1,walk:null}});
 const plateBox=document.getElementById("nameplates");const plates={};
 if(plateBox){plateBox.innerHTML="";SEATS.forEach(([id,x,z])=>{const c=colleagues.find(k=>k.id===id);
   const d=document.createElement("div");
   const side=x===0?"top":(x<0?"right":"left");
   d.className="nameplate plate-"+side;
   const wait=(window.__pendingById||{})[id]||0;
   d.innerHTML=`<i class="st ${wait?"wait":""}">${wait?"等你批准・"+wait:"待命"}</i><b>${c.name}</b><span>${c.role}</span>`;
   d.onclick=()=>onTap(id);plateBox.appendChild(d);
   plates[id]={id,el:d,side,homeSide:side,pos:new THREE.Vector3()}})}
 function fitHomeCamera(){
   const asp=Math.max(0.55,camera.aspect||1);
   /* Exact horizontal FOV fit guaranteeing even the front-most bottom corners (±6.93, -1.5, 9.8) stay fully visible */
   const tanHalfV=Math.tan(THREE.MathUtils.degToRad(camera.fov*.5));
   const d=Math.max(24.8,7.0+7.55/(tanHalfV*asp));
   camera.position.set(0,d*.48,1.0+d*.875);
   camera.lookAt(HOME.look);
 }
 document.querySelectorAll(".office-seg button").forEach(b=>b.onclick=()=>{
   document.querySelectorAll(".office-seg button").forEach(x=>x.classList.toggle("on",x===b));
   if(b.dataset.seg==="團隊")document.querySelector('[data-view="people"]')?.click();
   else if(b.dataset.seg==="休息區"){camera.position.set(0,4.9,14.4);camera.lookAt(0,.35,8.15)}
   else{fitHomeCamera()}});
 const ray=new THREE.Raycaster(),ptr=new THREE.Vector2();
 let downAt=0,downX=0,downY=0,coffeeHold=null,coffeeHoldTimer=0,coffeeGlow=0,coffeeSteamUntil=0;
 function setPtrXY(cx,cy){
   const r=renderer.domElement.getBoundingClientRect();
   ptr.set(((cx-r.left)/r.width)*2-1,-((cy-r.top)/r.height)*2+1);
 }
 function setPtr(e){setPtrXY(e.clientX,e.clientY)}
 function clearCoffeeHold(){
   if(coffeeHoldTimer){clearTimeout(coffeeHoldTimer);coffeeHoldTimer=0}
   coffeeHold=null;
 }
 function fireSecretCinema(){
   if(!coffeeHold||coffeeHold.fired)return;
   coffeeHold.fired=true;
   clearCoffeeHold();
   coffeeGlow=0;
   if(coffeeObj){
     if(coffeeObj.userData.glowLight)coffeeObj.userData.glowLight.intensity=0;
     if(coffeeObj.userData.glowHalo)coffeeObj.userData.glowHalo.material.opacity=0;
   }
   if(typeof onSecretCinema==="function")onSecretCinema();
 }
 function startCoffeeHold(cx,cy){
   clearCoffeeHold();
   coffeeHold={start:performance.now(),x:cx,y:cy,fired:false};
   coffeeHoldTimer=setTimeout(fireSecretCinema,3000);
 }
 function canOpenCinema(){
   if(typeof window.__onecorpCanOpenCinema==="function")return window.__onecorpCanOpenCinema();
   return typeof window.__onecorpIsVerifiedOwner==="function"&&window.__onecorpIsVerifiedOwner();
 }
 renderer.domElement.addEventListener("contextmenu",e=>{if(coffeeHold)e.preventDefault()});
 renderer.domElement.addEventListener("touchstart",e=>{
   if(!coffeeObj||!onSecretCinema||e.touches.length!==1)return;
   if(!canOpenCinema())return;
   const t=e.touches[0];
   setPtrXY(t.clientX,t.clientY);ray.setFromCamera(ptr,camera);
   if(ray.intersectObject(coffeeObj,true).length>0){
     e.preventDefault();
     downAt=Date.now();downX=t.clientX;downY=t.clientY;
     startCoffeeHold(t.clientX,t.clientY);
   }
 },{passive:false});
 renderer.domElement.addEventListener("touchmove",e=>{
   if(!coffeeHold||!e.touches.length)return;
   const t=e.touches[0];
   if(Math.hypot(t.clientX-coffeeHold.x,t.clientY-coffeeHold.y)>28)clearCoffeeHold();
 },{passive:true});
 renderer.domElement.addEventListener("touchend",()=>{
   const wasHolding=Boolean(coffeeHold&&!coffeeHold.fired);
   const elapsed=Date.now()-downAt;
   clearCoffeeHold();
   if(wasHolding&&elapsed<=350)coffeeSteamUntil=performance.now()+2000;
 });
 renderer.domElement.addEventListener("touchcancel",clearCoffeeHold);
 renderer.domElement.addEventListener("pointerdown",e=>{
   downAt=Date.now();downX=e.clientX;downY=e.clientY;
   if(e.pointerType==="touch")return;
   clearCoffeeHold();
   if(!coffeeObj||!onSecretCinema)return;
   setPtr(e);ray.setFromCamera(ptr,camera);
   const hitCoffee=ray.intersectObject(coffeeObj,true).length>0;
   if(hitCoffee&&canOpenCinema()){
     startCoffeeHold(e.clientX,e.clientY);
   }
 });
 renderer.domElement.addEventListener("pointermove",e=>{
   if(e.pointerType==="touch"||!coffeeHold)return;
   if(Math.hypot(e.clientX-coffeeHold.x,e.clientY-coffeeHold.y)>16)clearCoffeeHold();
 });
 renderer.domElement.addEventListener("pointercancel",clearCoffeeHold);
 renderer.domElement.addEventListener("pointerleave",clearCoffeeHold);
 renderer.domElement.addEventListener("pointerup",e=>{
   const fired=Boolean(coffeeHold&&coffeeHold.fired);
   if(e.pointerType!=="touch")clearCoffeeHold();
   if(fired)return;
   if(Date.now()-downAt>350||Math.hypot(e.clientX-downX,e.clientY-downY)>16)return;
   setPtr(e);ray.setFromCamera(ptr,camera);
   const hits=ray.intersectObjects(scene.children,true);
   const colHit=hits.find(h=>h.object.userData.colleagueId);
   if(colHit){onTap(colHit.object.userData.colleagueId);return}
   if(hits.find(h=>h.object.userData.coffeeMachine)){
     coffeeSteamUntil=performance.now()+2000;
   }
 });
 function resize(){const w=el.clientWidth,h=el.clientHeight;
   renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();
   if(!document.querySelector('.office-seg [data-seg="休息區"].on'))fitHomeCamera()}
 new ResizeObserver(resize).observe(el);resize();
 let bubbleBox=document.getElementById("chatBubbles");
 if(!bubbleBox&&el.parentElement){
   bubbleBox=document.createElement("div");bubbleBox.id="chatBubbles";
   el.parentElement.appendChild(bubbleBox);
 }
 const bubbles={};
 if(bubbleBox){bubbleBox.innerHTML="";SEATS.forEach(([id])=>{
   const b=document.createElement("div");b.className="chat-bubble";b.style.display="none";
   bubbleBox.appendChild(b);bubbles[id]={el:b,text:"",until:0,pos:new THREE.Vector3()};
 })}
 const PAIR_CHATS={
   "evelyn+marcus":["今個月投資預算仲有幾多空間？","留好咗，記得睇緊止蝕位先報老闆。"],
   "claire+sophie":["老闆今晚想搵間靜靜哋嘅餐廳。","收到！我執緊 OpenRice 同評分表。"],
   "lucas+victoria":["新短劇條分鏡出咗，幫手望下？","好！我順手配埋宣傳標題同文案。"],
   "nathan+sophie":["聽日朝早九點有冇撞期？","冇撞，已經留咗 08:30 俾老闆睇日報。"],
   "alan+ryan":["十頁教材整好啦，陣間去唔去操下？","好呀 Dr. Alan，記得飲夠水先！"],
   "harrison+vance":["新功能權限規則核對咗未？","核對好，只准用戶讀寫自己資料。"],
   "claire+nathan":["下星期餐廳訂位時間夾好未？","夾好咗，等 Alex 批准我就落實。"],
   "evelyn+harrison":["行情數據接口延遲正唔正常？","正常，未核實嘅位都會自動標明。"],
   "marcus+vance":["呢筆退款記帳分類有冇問題？","冇問題，唔計開支最穩陣。"],
   "evelyn+sophie":["今日大市重點準備好未？","整理好結論啦，一陣可以匯報。"],
   "claire+marcus":["今次聚餐人均預算大約幾多？","我按老闆習慣排好高中低三檔。"],
   "sophie+victoria":["份簡報開場白夠唔夠精準？","幾順呀，結論放頭夠清晰！"]
 };
 const GEN_CHATS=[
   ["你嗰邊進度點呀？","差不多啦，執好結論就交俾老闆批。"],
   ["份報告表格數據核對咗未？","核對晒，隨時可以匯出 PPT 同 PDF。"],
   ["呢單任務使唔使一齊接力跟？","好呀，你整理完我即刻接手下一步！"],
   ["老闆交代嘅嘢清楚晒未？","清楚，郁錢同落單都會先等 Alex 批。"],
   ["陣間日報要唔要加多句重點？","好提議，我補多條建議落去。"]
 ];
 const SOFA_CHATS=[
   ["唞陣飲杯咖啡先～","係呀，充完電再幫 Alex 跟進工作。"],
   ["今日公司運作幾順喎。","係呀，各部門接力快咗好多！"],
   ["杯咖啡幾香，一陣繼續衝。","好！有咩新任務即刻叫我幫手。"]
 ];
 function pickDialogue(a,b){
   const k=[a,b].sort().join("+");
   if(PAIR_CHATS[k])return PAIR_CHATS[k];
   return GEN_CHATS[Math.floor(Math.random()*GEN_CHATS.length)];
 }
 function say(id,text,ms,now){
   const b=bubbles[id];if(!b)return;
   b.text=text;b.until=now+ms;b.el.textContent=text;
 }
 let nextWalk=performance.now()+14000,walkCount=0,nextSofaChat=0;
 const REST_SEATS=[-2.62,-1.68]; // two distinct cushions on the left sofa
 const SOFA_FRONT_Z=8.68,SOFA_SEAT_Z=8.26,SOFA_SEAT_Y=0.21;
 function startWalk(now){
   const moving=Object.values(people).filter(p=>p.walk&&!p.walk.resting).length;
   const away=Object.values(people).filter(p=>p.walk).length;
   if(moving>=1||away>=2){nextWalk=now+18000;return}
   const busyTargets=new Set();
   Object.values(people).forEach(p=>{if(p.walk&&p.walk.targetId)busyTargets.add(p.walk.targetId)});
   const ids=Object.keys(people).filter(id=>!people[id].walk&&!busyTargets.has(id));
   if(!ids.length){nextWalk=now+18000;return}
   const id=ids[Math.floor(Math.random()*ids.length)],w=people[id],h=w.home;
   const sideX=h.x===0?1.18:Math.sign(h.x)*.68;
   const usedSeats=new Set();
   Object.values(people).forEach(p=>{if(p.walk&&p.walk.rest&&p.walk.seatX!=null)usedSeats.add(p.walk.seatX)});
   const freeSeats=REST_SEATS.filter(sx=>!usedSeats.has(sx));
   const chatTargets=ids.filter(tid=>tid!==id);
   walkCount++;
   const wantChat=(walkCount%2===1||freeSeats.length===0)&&chatTargets.length>0;
   if(wantChat){
     const targetId=chatTargets[Math.floor(Math.random()*chatTargets.length)];
     const th=people[targetId].home;
     const visitX=th.x===0?1.12:(th.x<0?-1.38:1.38);
     const visitZ=th.x===0?-3.55:th.z+.15;
     const lines=pickDialogue(id,targetId);
     w.walk={chat:true,targetId,chatting:false,chatUntil:0,replied:false,chatIdx:2,
       faceAngle:Math.atan2(th.x-visitX,th.z-visitZ),lines,pts:[
         new THREE.Vector3(sideX,0,h.z),
         new THREE.Vector3(sideX,0,visitZ),
         new THREE.Vector3(visitX,0,visitZ),
         new THREE.Vector3(sideX,0,visitZ),
         new THREE.Vector3(sideX,0,h.z),
         h.clone()],i:0};
   }else if(freeSeats.length>0){
     const seatX=freeSeats[Math.floor(Math.random()*freeSeats.length)];
     w.walk={rest:true,seatX,resting:false,standingUp:false,restUntil:0,restIdx:3,pts:[
       new THREE.Vector3(sideX,0,h.z),new THREE.Vector3(sideX,0,8.95),
       new THREE.Vector3(seatX,0,8.95),new THREE.Vector3(seatX,0,SOFA_FRONT_Z),
       new THREE.Vector3(seatX,0,8.95),new THREE.Vector3(sideX,0,8.95),
       new THREE.Vector3(sideX,0,h.z),h.clone()],i:0};
   }else{
     const aisleZ=-4.2+Math.random()*5.8;
     w.walk={pts:[new THREE.Vector3(sideX,0,h.z),new THREE.Vector3(sideX,0,aisleZ),
       new THREE.Vector3(0,0,aisleZ),new THREE.Vector3(sideX,0,aisleZ),
       new THREE.Vector3(sideX,0,h.z),h.clone()],i:0};
   }
   nextWalk=now+30000+Math.random()*20000}
 const clock=new THREE.Clock();
 (function loop(){
   requestAnimationFrame(loop);
   if(officePaused||!el.offsetParent)return;
   const t=clock.getElapsedTime(),now=performance.now();
   if(coffeeObj){
     let targetGlow=0;
     if(coffeeHold&&!coffeeHold.fired){
       const prog=Math.min(1,(now-coffeeHold.start)/3000);
       targetGlow=prog;
       if(prog>=1){
         coffeeHold.fired=true;coffeeHold=null;coffeeGlow=0;targetGlow=0;
         if(coffeeObj.userData.glowLight)coffeeObj.userData.glowLight.intensity=0;
         if(coffeeObj.userData.glowHalo)coffeeObj.userData.glowHalo.material.opacity=0;
         if(typeof onSecretCinema==="function")onSecretCinema();
       }
     }
     coffeeGlow+=(targetGlow-coffeeGlow)*(targetGlow>coffeeGlow?.18:.22);
     if(coffeeGlow<.002)coffeeGlow=0;
     if(coffeeObj.userData.glowLight)coffeeObj.userData.glowLight.intensity=coffeeGlow*.85;
     if(coffeeObj.userData.glowHalo)coffeeObj.userData.glowHalo.material.opacity=coffeeGlow*.26;
     const steam=coffeeObj.userData.steam;
     if(steam){
       const rem=coffeeSteamUntil-now;
       steam.forEach((p,i)=>{
         if(rem>0){
           const frac=1-rem/2000;
           const ph=(frac*1.6+i*.28)%1;
           p.position.y=.62+ph*.44;
           p.position.x=(i-1)*.045+Math.sin(t*3+i)*.025;
           p.material.opacity=Math.sin(ph*Math.PI)*.34*Math.min(1,rem/500);
         }else{p.material.opacity=0}
       });
     }
   }
   if(now>nextWalk)startWalk(now);
   const seatedRestIds=[];
   const lookAtMap={};
   Object.entries(people).forEach(([id,w])=>{
     if(w.walk&&w.walk.resting&&w.seat>0.85)seatedRestIds.push(id);
     if(w.walk&&w.walk.chatting&&w.walk.targetId)lookAtMap[w.walk.targetId]=w.p.position;
   });
   if(seatedRestIds.length===2&&now>nextSofaChat){
     const [a,b]=seatedRestIds;
     const lines=SOFA_CHATS[Math.floor(Math.random()*SOFA_CHATS.length)];
     say(a,lines[0],3400,now);
     setTimeout(()=>{if(people[b]?.walk?.resting)say(b,lines[1],3600,performance.now())},3200);
     nextSofaChat=now+14000;
   }
   Object.entries(people).forEach(([id,w])=>{
     if(w.walk&&w.walk.resting){
       w.seat=Math.min(1,w.seat+.05);
       w.p.position.x=w.walk.seatX;
       w.p.position.y=SOFA_SEAT_Y*w.seat;
       w.p.position.z=SOFA_FRONT_Z-(SOFA_FRONT_Z-SOFA_SEAT_Z)*w.seat;
       w.p.rotation.y=0;setPose(w.p,w.seat,t);
       const u=w.p.userData; /* relaxed on sofa, not typing */
       u.arms.L.sh.rotation.x=-.22;u.arms.R.sh.rotation.x=-.22;
       u.arms.L.el.rotation.x=-.35;u.arms.R.el.rotation.x=-.35;
       u.head.rotation.x=-.05+Math.sin(t*.7+u.phase)*.025;
       if(seatedRestIds.length===2){
         u.head.rotation.y=(w.walk.seatX<-2.15?.32:-.32)+Math.sin(t*1.6+u.phase)*.05;
       }
       if(now>w.walk.restUntil){w.walk.resting=false;w.walk.standingUp=true}
     }else if(w.walk&&w.walk.standingUp){
       w.seat=Math.max(0,w.seat-.05);
       w.p.position.x=w.walk.seatX;
       w.p.position.y=SOFA_SEAT_Y*w.seat;
       w.p.position.z=SOFA_FRONT_Z-(SOFA_FRONT_Z-SOFA_SEAT_Z)*w.seat;
       w.p.rotation.y=0;setPose(w.p,w.seat,t);
       if(w.seat<=0){w.p.position.y=0;w.p.position.z=SOFA_FRONT_Z;w.walk.standingUp=false;w.walk.i++}
     }else if(w.walk&&w.walk.chatting){
       w.seat=0;w.p.position.y=0;
       w.p.rotation.y=w.walk.faceAngle;
       setPose(w.p,0,0);
       const u=w.p.userData;
       u.legs.L.hip.rotation.x=u.legs.R.hip.rotation.x=0;
       u.legs.L.knee.rotation.x=u.legs.R.knee.rotation.x=0;
       u.arms.L.sh.rotation.x=-.35+Math.sin(t*3.2+u.phase)*.12;
       u.arms.R.sh.rotation.x=-.45-Math.sin(t*3.2+u.phase)*.14;
       u.arms.L.el.rotation.x=-.55;u.arms.R.el.rotation.x=-.65;
       u.head.rotation.x=Math.sin(t*2.6+u.phase)*.06;
       u.head.rotation.y=Math.sin(t*1.2+u.phase)*.08;
       if(!w.walk.replied&&now>w.walk.chatUntil-3900){
         w.walk.replied=true;
         say(w.walk.targetId,w.walk.lines[1],3800,now);
       }
       if(now>w.walk.chatUntil){w.walk.chatting=false;w.walk.targetId=null;w.walk.i++}
     }else if(w.walk){
       w.seat=Math.max(0,w.seat-.04);w.p.position.y=0;
       const target=w.walk.pts[w.walk.i],d=target.clone().sub(w.p.position);d.y=0;
       if(w.seat<=0){
         if(d.length()<.08){
           if(w.walk.rest&&w.walk.i===w.walk.restIdx){
             w.walk.resting=true;w.walk.restUntil=now+9000+Math.random()*5000;
             w.p.rotation.y=0;
           }else if(w.walk.chat&&w.walk.i===w.walk.chatIdx){
             w.walk.chatting=true;w.walk.chatUntil=now+7600;
             w.p.rotation.y=w.walk.faceAngle;
             say(id,w.walk.lines[0],3700,now);
           }else if(++w.walk.i>=w.walk.pts.length){w.walk=null;w.p.position.y=0;w.p.rotation.y=0}
         }
         else{const dir=d.normalize();w.p.position.add(dir.multiplyScalar(.022));
           w.p.rotation.y=Math.atan2(dir.x,dir.z)}}
       setPose(w.p,w.seat,t);
     }else{
       w.p.position.y=0;w.seat=Math.min(1,w.seat+.04);setPose(w.p,w.seat,t);
       const visitorPos=lookAtMap[id];
       if(visitorPos){
         const u=w.p.userData;
         const dx=visitorPos.x-w.p.position.x;
         u.head.rotation.y=Math.max(-.65,Math.min(.65,Math.sign(dx)*.48))+Math.sin(t*2+u.phase)*.05;
         u.head.rotation.x=Math.sin(t*3.2+u.phase)*.05;
         u.arms.L.el.rotation.x=-.45;u.arms.R.el.rotation.x=-.45;
       }
     }});
   const w=el.clientWidth,h=el.clientHeight;
   camera.updateMatrixWorld();
   Object.values(plates).forEach(pl=>{
     const per=people[pl.id];if(!per)return;
     const pos=per.p.position;
     const walking=!!per.walk;
     const side=walking?"top":pl.homeSide;
     if(pl.side!==side){pl.el.className="nameplate plate-"+side;pl.side=side}
     if(walking){
       pl.pos.set(pos.x,pos.y+(per.walk.resting?1.46:1.88),pos.z);
     }else if(pl.homeSide==="top"){
       pl.pos.set(pos.x,1.62,pos.z);
     }else{
       pl.pos.set(pos.x+(pl.homeSide==="right"?0.56:-0.56),1.04,pos.z+0.05);
     }
     const v=pl.pos.clone().project(camera);
     const sx=(v.x*.5+.5)*w,sy=(-v.y*.5+.5)*h;
     const visible=v.z<1&&sx>-40&&sx<w+40&&sy>-20&&sy<h+20;
     pl.el.style.display=visible?"block":"none";
     if(!visible)return;
     const cx=side==="right"?Math.max(4,Math.min(w-54,sx)):
              side==="left"?Math.max(54,Math.min(w-4,sx)):
              Math.max(28,Math.min(w-28,sx));
     const cy=side==="top"?Math.max(24,Math.min(h-4,sy)):
              Math.max(14,Math.min(h-14,sy));
     pl.el.style.left=cx+"px";
     pl.el.style.top=cy+"px";
   });
   Object.entries(bubbles).forEach(([id,b])=>{
     if(now>b.until||!b.text){b.el.style.display="none";return}
     const per=people[id];if(!per){b.el.style.display="none";return}
     const pos=per.p.position;
     const isStand=per.walk&&!per.walk.resting;
     const yOff=isStand?2.22:(per.home.x===0&&!per.walk?2.05:1.72);
     b.pos.set(pos.x,pos.y+yOff,pos.z);
     const v=b.pos.clone().project(camera);
     const sx=(v.x*.5+.5)*w,sy=(-v.y*.5+.5)*h;
     const visible=v.z<1&&sx>-40&&sx<w+40&&sy>-20&&sy<h+20;
     b.el.style.display=visible?"block":"none";
     if(!visible)return;
     b.el.style.left=Math.max(76,Math.min(w-76,sx))+"px";
     b.el.style.top=Math.max(36,Math.min(h-12,sy))+"px";
   });
   renderer.render(scene,camera)})();
 office={renderer,scene,camera};
}
function present(el,c){
 if(presenter){presenter.stop();presenter=null}
 if(!el||!c)return;
 el.innerHTML="";
 const img=document.createElement("img");
 img.className="portrait-stage-img";
 img.src=`/assets/colleagues/${encodeURIComponent(c.id||"sophie")}.jpg?v=2`;
 img.alt=c.name||"Colleague";
 img.referrerPolicy="no-referrer";
 img.decoding="async";
 img.onerror=()=>{
   img.remove();
   const fb=document.createElement("div");
   fb.style.cssText="display:grid;place-items:center;width:100%;height:100%;color:#f5d9a0;font-weight:800;font-size:20px;";
   fb.textContent=c.name||"OneCorp";
   el.appendChild(fb);
 };
 el.appendChild(img);
 presenter={stop(){}};
}

/* ---- 私人影院（3D 階梯影廳：11 位同事行入坐低、5 種反應動畫、後上方視角） ---- */
const CINEMA_REACTIONS={
 laugh:"笑到震膊",
 cover:"掩嘴偷笑",
 chat:"同隔籬細聲講嘢",
 nod:"猛點頭",
 sleep:"恰眼瞓",
 watch:"專心睇緊"
};
function cinemaChair(){
 const g=new THREE.Group();
 const vel=mat(0x5a1a26,.80),velDark=mat(0x3f121b,.86),trim=mat(0x231d21,.62);
 const base=new THREE.Mesh(new THREE.BoxGeometry(.62,.14,.56),trim);base.position.set(0,.20,0);g.add(base);
 const seat=new THREE.Mesh(new THREE.BoxGeometry(.60,.14,.52),vel);seat.position.set(0,.33,0);g.add(seat);
 /* backrest sits at +z (behind seated person facing -z), trimmed so shoulders/head/reactions read clearly */
 const back=new THREE.Mesh(new THREE.BoxGeometry(.60,.52,.12),velDark);back.position.set(0,.58,.23);back.rotation.x=.08;g.add(back);
 const topRoll=new THREE.Mesh(new THREE.BoxGeometry(.56,.10,.13),vel);topRoll.position.set(0,.84,.25);g.add(topRoll);
 [-.33,.33].forEach(x=>{
   const arm=new THREE.Mesh(new THREE.BoxGeometry(.08,.28,.54),trim);arm.position.set(x,.44,.02);g.add(arm);
   const pad=new THREE.Mesh(new THREE.BoxGeometry(.09,.045,.44),velDark);pad.position.set(x,.60,.02);g.add(pad);
 });
 g.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true}});
 return g;
}
function openCinema(el,colleagues,opts){
 if(cinemaCtrl){cinemaCtrl.destroy();cinemaCtrl=null}
 el.innerHTML="";
 if(!window.THREE)return null;
 officePaused=true;
 const renderer=makeRenderer(el);
 const scene=new THREE.Scene();
 scene.background=new THREE.Color(0x090b10);
 scene.fog=new THREE.Fog(0x090b10,16,32);
 const camera=new THREE.PerspectiveCamera(54,1,.1,45);
 camera.position.set(0,5.25,6.15);
 camera.lookAt(0,1.15,-1.25);

 /* Cinema room shell: acoustic dark wood-slate walls, stepped stadium carpet */
 const carpetMat=mat(0x1b1520,.94),riserMat=mat(0x110e16,.92),wallMat=mat(0x161922,.86);
 const floorMain=new THREE.Mesh(new THREE.BoxGeometry(9.6,.2,12.5),carpetMat);
 floorMain.position.set(0,-.1,-1.2);floorMain.receiveShadow=true;scene.add(floorMain);

 /* 3 stepped stadium tiers rising toward rear (+z) */
 const TIERS=[
   {row:0,y:0.00,z:-2.25,xs:[-1.56,-.52,.52,1.56]},
   {row:1,y:0.32,z:-0.60,xs:[-1.48,-.49,.49,1.48]},
   {row:2,y:0.64,z: 1.05,xs:[-1.06, 0.0,1.06]}
 ];
 [
   {y:.16,h:.32,z: .10,d:3.1},
   {y:.48,h:.32,z: 1.55,d:3.2},
   {y:.80,h:.32,z: 2.85,d:1.8}
 ].forEach(st=>{
   const m=new THREE.Mesh(new THREE.BoxGeometry(8.6,st.h,st.d),carpetMat);
   m.position.set(0,st.y,st.z);m.receiveShadow=true;scene.add(m);
   const strip=new THREE.Mesh(
     new THREE.BoxGeometry(5.6,.022,.04),
     new THREE.MeshBasicMaterial({color:0xd89f4e}));
   strip.position.set(0,st.y+st.h/2+.01,st.z-st.d/2+.02);scene.add(strip);
 });
 /* Side stairs LED step guides */
 [-2.24,2.24].forEach(x=>{
   for(let i=0;i<6;i++){
     const led=new THREE.Mesh(
       new THREE.BoxGeometry(.40,.02,.03),
       new THREE.MeshBasicMaterial({color:0xc99242}));
     led.position.set(x,.03+i*.15,-2.1+i*.95);scene.add(led);
   }
 });

 /* Walls, acoustic slats & subtle velvet front curtains */
 const frontWall=new THREE.Mesh(new THREE.BoxGeometry(10.5,6.4,.3),riserMat);
 frontWall.position.set(0,3.0,-5.45);scene.add(frontWall);
 [-3.85,3.85].forEach(x=>{
   const w=new THREE.Mesh(new THREE.BoxGeometry(.3,6.4,13.0),wallMat);
   w.position.set(x,3.0,-1.0);scene.add(w);
   for(let i=0;i<7;i++){
     const slat=new THREE.Mesh(new THREE.BoxGeometry(.08,4.6,.22),mat(0x28211b,.78));
     slat.position.set(x-Math.sign(x)*.16,2.5,-4.2+i*1.3);scene.add(slat);
   }
   const sconce=new THREE.Mesh(
     new THREE.BoxGeometry(.08,.36,.16),
     new THREE.MeshBasicMaterial({color:0xf2bc6a}));
   sconce.position.set(x-Math.sign(x)*.2,2.75,-.4);scene.add(sconce);
 });
 /* Dark stage platform below front wall */
 const stage=new THREE.Mesh(new THREE.BoxGeometry(7.6,.26,1.4),mat(0x1f171c,.86));
 stage.position.set(0,.13,-4.65);scene.add(stage);

 /* Lighting: clear silhouette readability + warm theatre sconces + dynamic screen bounce */
 scene.add(new THREE.HemisphereLight(0x9cb8df,0x33201c,1.35));
 const rimBack=new THREE.DirectionalLight(0xffe0b5,.88);
 rimBack.position.set(0,6.2,6.8);scene.add(rimBack);
 [-3.1,3.1].forEach(x=>{
   const p=new THREE.PointLight(0xffb45a,1.05,10,1.7);
   p.position.set(x,2.95,-.2);scene.add(p);
 });
 const screenLight=new THREE.PointLight(0xa8d4ff,1.65,15,1.35);
 screenLight.position.set(0,3.25,-4.2);scene.add(screenLight);

 /* Assign all 11 colleagues to the 11 tiered cinema seats */
 const order=SEATS.map(s=>s[0]);
 const seatSpecs=[];
 let idx=0;
 TIERS.forEach(tier=>{
   tier.xs.forEach((sx,colIdx)=>{
     const chair=cinemaChair();
     chair.position.set(sx,tier.y,tier.z);
     scene.add(chair);
     const id=order[idx++];
     if(!id)return;
     const side=sx<=0?-1:1;
     const neighborDir=colIdx===0?-1:(colIdx===tier.xs.length-1?1:(colIdx%2===0?-1:1));
     seatSpecs.push({id,row:tier.row,colIdx,tierY:tier.y,sx,sz:tier.z,side,neighborDir});
   });
 });

 const reactionPool=["laugh","cover","chat","nod","sleep","watch"];
 const actors={};
 const clickable=[];
 const skipWalk=Boolean(opts&&opts.instantSeat);
 const startAt=performance.now();

 seatSpecs.forEach((sp,i)=>{
   const p=buildPerson(sp.id);
   p.scale.setScalar(1.02);
   p.traverse(o=>{o.userData.cinemaColleagueId=sp.id});
   scene.add(p);
   clickable.push(p);
   const aisleX=sp.side*2.14;
   const rowWalkZ=sp.sz-.46;
   const seatY=sp.tierY+.08;
   const seatZ=sp.sz+.08;
   const enterPts=[
     new THREE.Vector3(aisleX, .78, 2.05),
     new THREE.Vector3(aisleX, sp.tierY, rowWalkZ),
     new THREE.Vector3(sp.sx, sp.tierY, rowWalkZ),
     new THREE.Vector3(sp.sx, seatY, seatZ)
   ];
   const initReact=reactionPool[i%reactionPool.length];
   if(skipWalk){
     p.position.set(sp.sx,seatY,seatZ);
     p.rotation.y=Math.PI;
     setPose(p,1,0);
   }else{
     p.position.copy(enterPts[0]);
     p.rotation.y=Math.PI;
     setPose(p,0,0);
   }
   actors[sp.id]={
     id:sp.id,p,sp,seatY,seatZ,
     state:skipWalk?"seated":"entering",
     delay:skipWalk?0:(i*90),
     pts:enterPts,ptIdx:1,
     seat:skipWalk?1:0,
     reaction:initReact,
     nextReactAt:startAt+4500+i*900+Math.random()*3500
   };
 });

 /* Subtle highlight ring for tapped colleague */
 const selRing=new THREE.Mesh(
   new THREE.RingGeometry(.30,.40,24),
   new THREE.MeshBasicMaterial({color:0x34e0c8,side:THREE.DoubleSide,transparent:true,opacity:0}));
 selRing.rotation.x=-Math.PI/2;
 scene.add(selRing);
 let selectedId=null,playingFlag=true,exiting=false,exitDoneCb=null,seatedNotified=skipWalk,alive=true;

 const ray=new THREE.Raycaster(),ptr=new THREE.Vector2();
 let tapDownAt=0,tapX=0,tapY=0;
 renderer.domElement.addEventListener("pointerdown",e=>{
   tapDownAt=Date.now();tapX=e.clientX;tapY=e.clientY;
 });
 renderer.domElement.addEventListener("pointerup",e=>{
   if(exiting||Date.now()-tapDownAt>360||Math.hypot(e.clientX-tapX,e.clientY-tapY)>14)return;
   const r=renderer.domElement.getBoundingClientRect();
   ptr.set(((e.clientX-r.left)/r.width)*2-1,-((e.clientY-r.top)/r.height)*2+1);
   ray.setFromCamera(ptr,camera);
   const hit=ray.intersectObjects(clickable,true).find(h=>h.object.userData.cinemaColleagueId);
   if(hit){
     const cid=hit.object.userData.cinemaColleagueId;
     selectedId=cid;
     const a=actors[cid];
     if(opts&&typeof opts.onSelectColleague==="function"){
       opts.onSelectColleague(cid,CINEMA_REACTIONS[a?.reaction]||"專心睇緊");
     }
   }else{
     selectedId=null;
     if(opts&&typeof opts.onSelectColleague==="function")opts.onSelectColleague(null,"");
   }
 });

 function resize(){
   const w=el.clientWidth||390,h=el.clientHeight||640;
   renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();
 }
 const ro=new ResizeObserver(resize);ro.observe(el);resize();
 const clock=new THREE.Clock();

 function applyCinemaPose(a,t){
   const p=a.p,u=p.userData,ph=u.phase;
   setPose(p,a.seat,t);
   /* Relaxed theatre seating baseline: elbows neatly on armrests, facing -z */
   u.hips.position.y=.94-.44*a.seat;
   u.hips.rotation.set(0,0,0);
   u.head.rotation.set(-.12,0,0);
   u.arms.L.sh.rotation.set(-.26,0,-.05);
   u.arms.R.sh.rotation.set(-.26,0,.05);
   u.arms.L.el.rotation.set(-.96,0,0);
   u.arms.R.el.rotation.set(-.96,0,0);
   if(a.seat<.85)return;

   const r=a.reaction;
   if(r==="laugh"){
     /* 笑到震膊: elbows tucked in, shoulders & torso heave rapidly with laughter */
     const shake=Math.sin(t*15+ph);
     u.hips.position.y+=Math.abs(shake)*.052;
     u.hips.rotation.x=-.06+shake*.05;
     u.hips.rotation.z=Math.sin(t*7.5+ph)*.055;
     u.arms.L.sh.rotation.set(-.45-Math.abs(shake)*.12,0,-.08);
     u.arms.R.sh.rotation.set(-.45-Math.abs(shake)*.12,0,.08);
     u.arms.L.el.rotation.set(-1.22,0,0);
     u.arms.R.el.rotation.set(-1.22,0,0);
     u.head.rotation.x=-.22+shake*.09;
     u.head.rotation.y=Math.sin(t*5+ph)*.08;
   }else if(r==="cover"){
     /* 掩嘴: right hand brought cleanly up in front of mouth without shooting overhead */
     const bob=Math.sin(t*7+ph)*.035;
     u.arms.R.sh.rotation.set(-.98+bob,-.42,.12);
     u.arms.R.el.rotation.set(-1.12,0,0);
     u.arms.L.sh.rotation.set(-.34,0,-.06);
     u.arms.L.el.rotation.set(-1.02,0,0);
     u.head.rotation.x=-.06+bob*.5;
     u.head.rotation.z=-.08;
     u.hips.position.y+=Math.abs(bob)*.25;
   }else if(r==="chat"){
     /* 擰轉頭同隔籬講嘢: turns head & leans gently toward adjacent colleague */
     const dir=a.sp.neighborDir;
     u.head.rotation.y=dir*.78+Math.sin(t*3.8+ph)*.10;
     u.head.rotation.x=-.03+Math.sin(t*5.2+ph)*.07;
     u.hips.rotation.z=-dir*.10;
     u.arms.L.sh.rotation.set(-.38+Math.sin(t*4+ph)*.08,0,-.06);
     u.arms.R.sh.rotation.set(-.38-Math.sin(t*4+ph)*.08,0,.06);
     u.arms.L.el.rotation.set(-1.05,0,0);
     u.arms.R.el.rotation.set(-1.05,0,0);
   }else if(r==="nod"){
     /* 點頭: deliberate approving head nods */
     u.head.rotation.x=-.10+Math.sin(t*4.6+ph)*.20;
     u.head.rotation.y=Math.sin(t*.9+ph)*.06;
   }else if(r==="sleep"){
     /* 瞓着: head droops & tilts to one side, slow sway with tiny startle */
     const droop=Math.sin(t*1.1+ph);
     const startle=Math.pow(Math.max(0,Math.sin(t*.55+ph)),18)*-.24;
     u.hips.rotation.x=.14;
     u.hips.rotation.z=.10;
     u.head.rotation.x=.46+droop*.07+startle;
     u.head.rotation.z=.32+Math.cos(t*.9+ph)*.04;
     u.arms.L.sh.rotation.set(-.18,0,-.04);u.arms.R.sh.rotation.set(-.18,0,.04);
     u.arms.L.el.rotation.set(-.72,0,0);u.arms.R.el.rotation.set(-.72,0,0);
   }else{
     /* 專心睇緊: subtle attentive sway */
     u.head.rotation.y=Math.sin(t*.7+ph)*.09;
     u.head.rotation.x=-.13+Math.sin(t*1.3+ph)*.03;
   }
 }

 function stepActorWalk(a,dt,speed){
   let rem=speed*dt;
   while(rem>0&&a.ptIdx<a.pts.length){
     const tgt=a.pts[a.ptIdx];
     const dx=tgt.x-a.p.position.x,dy=tgt.y-a.p.position.y,dz=tgt.z-a.p.position.z;
     const dist=Math.hypot(dx,dy,dz);
     if(dist<=rem+.02){
       a.p.position.copy(tgt);
       rem-=dist;
       a.ptIdx++;
     }else{
       a.p.position.x+=(dx/dist)*rem;
       a.p.position.y+=(dy/dist)*rem;
       a.p.position.z+=(dz/dist)*rem;
       if(Math.hypot(dx,dz)>.02)a.p.rotation.y=Math.atan2(dx,dz);
       rem=0;
     }
   }
   return a.ptIdx>=a.pts.length;
 }

 let rafId=0;
 (function loop(){
   if(!alive)return;
   rafId=requestAnimationFrame(loop);
   const dt=Math.min(.35,clock.getDelta());
   const t=clock.getElapsedTime(),now=performance.now();

   /* Dynamic screen bounce glow */
   screenLight.intensity=playingFlag&&!exiting?(1.55+Math.sin(t*2.7)*.20+Math.sin(t*6.3)*.08):.10;

   let seatedCount=0,exitedCount=0;
   Object.values(actors).forEach(a=>{
     if(a.state==="entering"){
       if(now-startAt<a.delay){setPose(a.p,0,0);return}
       a.seat=0;
       const arrived=stepActorWalk(a,dt,3.4);
       setPose(a.p,0,t*1.45);
       if(arrived){a.state="sitting"}
     }else if(a.state==="sitting"){
       let diff=Math.PI-a.p.rotation.y;
       while(diff>Math.PI)diff-=Math.PI*2;
       while(diff<-Math.PI)diff+=Math.PI*2;
       a.p.rotation.y+=diff*Math.min(1,dt*12);
       a.seat=Math.min(1,a.seat+dt*3.2);
       applyCinemaPose(a,t);
       if(a.seat>=1){a.p.rotation.y=Math.PI;a.p.position.y=a.seatY;a.state="seated"}
     }else if(a.state==="seated"){
       seatedCount++;
       if(now>a.nextReactAt){
         const pool=reactionPool.filter(r=>r!==a.reaction);
         a.reaction=pool[Math.floor(Math.random()*pool.length)];
         a.nextReactAt=now+5500+Math.random()*6500;
       }
       applyCinemaPose(a,t);
     }else if(a.state==="standing"){
       a.seat=Math.max(0,a.seat-dt*4.2);
       applyCinemaPose(a,t);
       if(a.seat<=0){
         const aisleX=a.sp.side*2.14;
         const rowWalkZ=a.sp.sz-.46;
         a.pts=[
           new THREE.Vector3(a.sp.sx,a.sp.tierY,rowWalkZ),
           new THREE.Vector3(aisleX,a.sp.tierY,rowWalkZ),
           new THREE.Vector3(aisleX,.78,2.6)
         ];
         a.ptIdx=0;a.state="exiting";
       }
     }else if(a.state==="exiting"){
       const done=stepActorWalk(a,dt,3.8);
       setPose(a.p,0,t*1.6);
       if(done){a.state="exited";a.p.visible=false}
     }else if(a.state==="exited"){
       exitedCount++;
     }
   });

   if(!seatedNotified&&seatedCount===seatSpecs.length){
     seatedNotified=true;
     if(opts&&typeof opts.onSeated==="function")opts.onSeated();
   }
   if(exiting&&exitedCount===seatSpecs.length){
     const cb=exitDoneCb;exitDoneCb=null;
     if(cinemaCtrl)cinemaCtrl.destroy();
     if(cb)cb();
     return;
   }

   if(selectedId&&actors[selectedId]&&!exiting){
     const p=actors[selectedId].p;
     selRing.position.set(p.position.x,p.position.y+.04,p.position.z);
     selRing.material.opacity=.85;
   }else{selRing.material.opacity=0}

   renderer.render(scene,camera);
 })();

 const ctrl={
   setPlaying(on){playingFlag=Boolean(on)},
   getReactionLabel(id){return CINEMA_REACTIONS[actors[id]?.reaction]||"專心睇緊"},
   walkOut(onDone){
     if(exiting){if(onDone)onDone();return}
     exiting=true;playingFlag=false;exitDoneCb=onDone||null;
     Object.values(actors).forEach(a=>{
       if(a.state==="exited")return;
       a.state="standing";
     });
     /* Hard safety fallback so exit never hangs */
     setTimeout(()=>{
       if(alive&&exiting){
         const cb=exitDoneCb;exitDoneCb=null;
         ctrl.destroy();
         if(cb)cb();
       }
     },1650);
   },
   destroy(){
     if(!alive)return;
     alive=false;
     cancelAnimationFrame(rafId);
     ro.disconnect();
     scene.traverse(o=>{
       if(o.geometry)o.geometry.dispose();
       if(o.material){
         if(Array.isArray(o.material))o.material.forEach(m=>{if(m.map)m.map.dispose();m.dispose()});
         else{if(o.material.map)o.material.map.dispose();o.material.dispose()}
       }
     });
     renderer.dispose();
     if(renderer.domElement&&renderer.domElement.parentNode)renderer.domElement.remove();
     if(cinemaCtrl===ctrl)cinemaCtrl=null;
     officePaused=false;
   }
 };
 cinemaCtrl=ctrl;
 return ctrl;
}
function closeCinema(immediate,onDone){
 if(!cinemaCtrl){officePaused=false;if(onDone)onDone();return}
 if(immediate){cinemaCtrl.destroy();if(onDone)onDone()}
 else cinemaCtrl.walkOut(onDone);
}

window.OneCorp3D={initOffice,present,openCinema,closeCinema,LOOK};
})();
