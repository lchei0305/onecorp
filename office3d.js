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
 t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;return t}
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
 g.add(box(.34,.012,.11,0x363d47,-.02,.812,.13));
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
 scene.add(new THREE.AmbientLight(0xd2dff2,present?.44:.14));
 const key=new THREE.DirectionalLight(0xffd6a0,present?.54:.28);
 key.position.set(3.5,11.5,8.2);key.castShadow=true;
 key.shadow.mapSize.set(512,512);
 key.shadow.camera.left=-10.5;key.shadow.camera.right=10.5;
 key.shadow.camera.top=11;key.shadow.camera.bottom=-11;
 key.shadow.camera.near=1;key.shadow.camera.far=28;
 key.shadow.bias=-.0005;key.shadow.normalBias=.02;
 scene.add(key);
 const warm=new THREE.PointLight(0xffb86b,present?.40:.20,18);
 warm.position.set(0,4.2,1.6);scene.add(warm);
 if(!present){
   /* Subtle cool nocturnal moonlight sculpting the 3D tower, fluted pedestal, low-poly clouds & 3D night city */
   scene.add(new THREE.HemisphereLight(0x5274a8,0x080d18,.22));
   const moon=new THREE.DirectionalLight(0x7ca2dc,.30);
   moon.position.set(-14,30,22);scene.add(moon);
   /* Focused mint-teal holographic backlight from the 3D tower O aperture */
   const tealBack=new THREE.PointLight(0x4bf5dc,.52,22);
   tealBack.position.set(2.5,5.8,-10.2);scene.add(tealBack);
 }else{
   const teal=new THREE.PointLight(0x52f0da,.16,20);
   teal.position.set(0,4.2,-7.6);scene.add(teal);
   const face=new THREE.PointLight(0xffe8cc,.3,9);
   face.position.set(0,2.1,2.6);scene.add(face);
 }}
function room(scene){
 const fc=document.createElement("canvas");fc.width=512;fc.height=512;const fg=fc.getContext("2d");
 fg.fillStyle="#8a5b28";fg.fillRect(0,0,512,512);
 for(let j=0;j<8;j++){fg.fillStyle=j%2?"#966430":"#7e5224";fg.fillRect(0,j*64,512,64);
   fg.fillStyle="rgba(58,34,12,.34)";fg.fillRect(0,j*64,512,2);
   fg.fillRect((j*173)%512,j*64,2,64);
   for(let k=0;k<28;k++){fg.fillStyle=`rgba(148,98,46,${.08+Math.random()*.11})`;
     fg.fillRect(Math.random()*512,j*64+6+Math.random()*52,32+Math.random()*90,1.4)}}
 const ftex=new THREE.CanvasTexture(fc);ftex.colorSpace=THREE.SRGBColorSpace;
 ftex.wrapS=ftex.wrapT=THREE.RepeatWrapping;ftex.repeat.set(2.4,1.9);
 const floor=new THREE.Mesh(new THREE.PlaneGeometry(13.8,17.6),
   new THREE.MeshStandardMaterial({map:ftex,roughness:.80}));
 floor.rotation.x=-Math.PI/2;floor.position.set(0,0,1.0);floor.receiveShadow=true;scene.add(floor);
 /* Thick golden-oak trim + dark navy-slate floating architectural slab */
 scene.add(box(13.86,.44,17.66,0x7d5327,0,-.22,1.0,.78));
 scene.add(box(13.86,1.12,17.66,0x101a2a,0,-.98,1.0,.86));
 /* Symmetrical soft mint-teal holographic sheen along back, left, and right edges */
 const edgeGlowTex=canvasTex(256,64,g=>{
   const gr=g.createLinearGradient(0,0,0,64);
   gr.addColorStop(0,"rgba(78,245,222,.36)");
   gr.addColorStop(0.38,"rgba(45,212,191,.12)");
   gr.addColorStop(1,"rgba(45,212,191,0)");
   g.fillStyle=gr;g.fillRect(0,0,256,64);
 });
 const edgeStripB=new THREE.Mesh(new THREE.PlaneGeometry(13.8,2.8),
   new THREE.MeshBasicMaterial({map:edgeGlowTex,transparent:true,depthWrite:false}));
 edgeStripB.rotation.x=-Math.PI/2;
 edgeStripB.position.set(0,.022,-6.40);scene.add(edgeStripB);
 const edgeStripL=new THREE.Mesh(new THREE.PlaneGeometry(17.6,1.7),
   new THREE.MeshBasicMaterial({map:edgeGlowTex,transparent:true,depthWrite:false}));
 edgeStripL.rotation.x=-Math.PI/2;edgeStripL.rotation.z=-Math.PI/2;
 edgeStripL.position.set(-6.05,.020,1.0);scene.add(edgeStripL);
 const edgeStripR=new THREE.Mesh(new THREE.PlaneGeometry(17.6,1.7),
   new THREE.MeshBasicMaterial({map:edgeGlowTex,transparent:true,depthWrite:false}));
 edgeStripR.rotation.x=-Math.PI/2;edgeStripR.rotation.z=Math.PI/2;
 edgeStripR.position.set(6.05,.020,1.0);scene.add(edgeStripR);
 /* Subtle symmetrical glowing holographic rim wrapping all 4 edges */
 const holoRimSide=new THREE.MeshBasicMaterial({color:0x4bf0da,transparent:true,opacity:.48});
 const holoRimFront=new THREE.MeshBasicMaterial({color:0x34e0c8,transparent:true,opacity:.22});
 const rimL=new THREE.Mesh(new THREE.BoxGeometry(.055,.05,17.72),holoRimSide);rimL.position.set(-6.93,-.015,1.0);scene.add(rimL);
 const rimR=new THREE.Mesh(new THREE.BoxGeometry(.055,.05,17.72),holoRimSide);rimR.position.set(6.93,-.015,1.0);scene.add(rimR);
 const rimB=new THREE.Mesh(new THREE.BoxGeometry(13.92,.055,0.06),holoRimSide);rimB.position.set(0,-.015,-7.84);scene.add(rimB);
 const rimF=new THREE.Mesh(new THREE.BoxGeometry(13.92,.045,0.055),holoRimFront);rimF.position.set(0,-.015,9.84);scene.add(rimF);
 const baseRimF=new THREE.Mesh(new THREE.BoxGeometry(13.90,.035,0.04),
   new THREE.MeshBasicMaterial({color:0x2c3e58,transparent:true,opacity:.48}));
 baseRimF.position.set(0,-1.52,9.83);scene.add(baseRimF);
 /* Classic gold-trimmed red aisle carpets down the center */
 for(let i=0;i<3;i++){scene.add(box(1.55,.035,3.35,0x6e1e18,0,.02,-2.35+i*3.45,.95));
   scene.add(box(1.69,.02,3.49,0xa37f40,0,.005,-2.35+i*3.45,.8))}
 /* Translucent cool-teal glass side cabinets illuminated by the holographic projection cone */
 const cabGlassMat=new THREE.MeshStandardMaterial({
   color:0x66a4a8,emissive:0x143c40,emissiveIntensity:.24,
   roughness:.28,metalness:.1,transparent:true,opacity:.74
 });
 [-5.35,5.35].forEach(x=>{
   const cab=new THREE.Mesh(new THREE.BoxGeometry(.82,1.32,2.25),cabGlassMat);
   cab.position.set(x,.66,-2.2);cab.castShadow=cab.receiveShadow=true;scene.add(cab);
   for(let i=0;i<3;i++)scene.add(box(.05,.045,.55,0x27474b,x-Math.sign(x)*.42,.38+i*.38,-2.2));
 });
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
 const renderer=new THREE.WebGLRenderer({antialias:true,alpha:Boolean(transparent),powerPreference:"high-performance"});
 const soft=isSoftGl(renderer);
 renderer.outputColorSpace=THREE.SRGBColorSpace;
 renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=.92;
 renderer.setPixelRatio(soft?1:Math.min(devicePixelRatio,1.5));
 renderer.shadowMap.enabled=!soft;
 renderer.shadowMap.type=THREE.PCFSoftShadowMap;
 renderer.userData={soft};
 if(transparent)renderer.setClearColor(0x000000,0);
 el.appendChild(renderer.domElement);return renderer}

/* Lightweight full-page cosmic starfield + delicate constellations behind the unified 3D Three.js world */
let hqSkyStarted=false;
function initHqSkyline(cv){
 if(!cv||hqSkyStarted)return;
 const ctx=cv.getContext("2d");if(!ctx)return;
 hqSkyStarted=true;
 const reduceMotion=window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;
 let W=1,H=1,dpr=1;
 const stars=[],constellations=[],meteors=[];
 let nextMeteor=performance.now()+3600;
 let _rng=42069;
 function seedRng(s){_rng=(s>>>0)||1}
 function rand(){_rng=(_rng+0x6D2B79F5)>>>0;let t=Math.imul(_rng^(_rng>>>15),1|_rng);t^=t+Math.imul(t^t>>>7,61|t);return((t^(t>>>14))>>>0)/4294967296}

 function seedSky(){
   seedRng(42069);
   stars.length=0;constellations.length=0;
   const skyH=Math.max(460,Math.min(H,620));
   const count=Math.max(190,Math.min(280,Math.floor((W*skyH)/1550)));
   for(let i=0;i<count;i++){
     const r=rand();
     stars.push({
       x:rand()*W,y:rand()*skyH,
       size:r>.93?1.8:(r>.68?1.15:.68),
       base:.26+rand()*.66,
       phase:rand()*Math.PI*2,
       speed:.28+rand()*.62,
       drift:(rand()-.5)*.35,
       tint:r>.86?"#a8f8ec":(r>.72?"#ffe6b8":"#f4f8ff")
     });
   }
   const topOff=Math.max(76,Math.min(118,H*.11));
   constellations.push([
     [W*.06,topOff+10],[W*.13,topOff+34],[W*.21,topOff+20],[W*.28,topOff+10],[W*.34,topOff+4]
   ]);
   constellations.push([
     [W*.13,topOff+34],[W*.11,topOff+56],[W*.22,topOff+48],[W*.21,topOff+20]
   ]);
   constellations.push([
     [W*.66,topOff+6],[W*.72,topOff+22],[W*.79,topOff+14],[W*.85,topOff+32],[W*.92,topOff+16]
   ]);
 }

 const officeView=document.getElementById("view-office");
 const bgCache=document.createElement("canvas");
 const bgCtx=bgCache.getContext("2d");
 const t0=performance.now();
 let resizeTimer=0,lastSkyDraw=0;
 function bakeStaticSky(){
   bgCache.width=Math.max(1,Math.round(W*dpr));
   bgCache.height=Math.max(1,Math.round(H*dpr));
   if(!bgCtx)return;
   bgCtx.setTransform(dpr,0,0,dpr,0,0);
   const bg=bgCtx.createLinearGradient(0,0,0,H);
   bg.addColorStop(0,"#000000");
   bg.addColorStop(.52,"#010307");
   bg.addColorStop(.82,"#050a14");
   bg.addColorStop(1,"#070e1b");
   bgCtx.fillStyle=bg;
   bgCtx.fillRect(0,0,W,H);

   const nebL=bgCtx.createRadialGradient(W*.22,130,8,W*.22,130,W*.36);
   nebL.addColorStop(0,"rgba(116,144,188,.075)");
   nebL.addColorStop(1,"rgba(0,0,0,0)");
   bgCtx.fillStyle=nebL;bgCtx.fillRect(0,0,W,420);

   const nebR=bgCtx.createRadialGradient(W*.84,150,8,W*.84,150,W*.34);
   nebR.addColorStop(0,"rgba(98,142,192,.085)");
   nebR.addColorStop(1,"rgba(0,0,0,0)");
   bgCtx.fillStyle=nebR;bgCtx.fillRect(0,0,W,420);

   bgCtx.strokeStyle="rgba(182,212,245,.15)";
   bgCtx.lineWidth=.75;
   for(let c=0;c<constellations.length;c++){
     const pts=constellations[c];
     bgCtx.beginPath();
     for(let i=0;i<pts.length;i++){
       if(i===0)bgCtx.moveTo(pts[i][0],pts[i][1]);
       else bgCtx.lineTo(pts[i][0],pts[i][1]);
     }
     bgCtx.stroke();
     bgCtx.fillStyle="rgba(224,240,255,.48)";
     for(let i=0;i<pts.length;i++){
       bgCtx.beginPath();bgCtx.arc(pts[i][0],pts[i][1],1.15,0,Math.PI*2);bgCtx.fill();
     }
   }
 }
 function resize(force){
   const r=cv.getBoundingClientRect();
   const viewH=officeView?officeView.scrollHeight+174:0;
   const nextW=Math.max(1,Math.ceil(r.width||window.innerWidth));
   const nextH=Math.max(1,Math.ceil(Math.max(r.height,viewH,window.innerHeight||640)));
   const nextDpr=Math.min(window.devicePixelRatio||1,1.5);
   if(!force&&Math.abs(nextW-W)<=2&&Math.abs(nextH-H)<=3&&nextDpr===dpr)return;
   const needBuf=force||nextW!==W||Math.abs(nextH-H)>6||nextDpr!==dpr;
   W=nextW;H=nextH;dpr=nextDpr;
   if(needBuf){
     cv.width=Math.round(W*dpr);
     cv.height=Math.round(H*dpr);
     ctx.setTransform(dpr,0,0,dpr,0,0);
   }
   seedSky();
   bakeStaticSky();
   const now=performance.now();
   draw((now-t0)/1000,now);
 }
 function scheduleResize(){
   if(resizeTimer)clearTimeout(resizeTimer);
   resizeTimer=setTimeout(()=>resize(false),80);
 }
 function spawnMeteor(now){
   const startX=W*(.35+Math.random()*.6);
   const startY=Math.max(14,Math.random()*140);
   meteors.push({x:startX,y:startY,vx:-210-Math.random()*130,vy:70+Math.random()*60,born:now,life:680+Math.random()*340});
   nextMeteor=now+5000+Math.random()*5400;
 }
 function draw(sec,now){
   ctx.drawImage(bgCache,0,0,W,H);

   for(let i=0;i<stars.length;i++){
     const s=stars[i];
     const tw=.64+.36*Math.sin(sec*s.speed+s.phase);
     const alpha=Math.min(1,s.base*tw);
     const sx=(s.x+sec*s.drift+W)%W;
     ctx.globalAlpha=alpha;
     ctx.fillStyle=s.tint;
     ctx.fillRect(sx-s.size*.6,s.y-s.size*.6,s.size*1.2,s.size*1.2);
     if(s.size>1.55&&tw>.78){
       const flareFade=(tw-.78)/.22;
       ctx.globalAlpha=alpha*.28*flareFade;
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
     mg.addColorStop(0,`rgba(216,255,248,${.82*fade})`);
     mg.addColorStop(1,"rgba(52,224,200,0)");
     ctx.strokeStyle=mg;ctx.lineWidth=1.25;
     ctx.beginPath();ctx.moveTo(mx,my);ctx.lineTo(tx,ty);ctx.stroke();
   }
 }

 new ResizeObserver(scheduleResize).observe(cv);
 if(officeView)new ResizeObserver(scheduleResize).observe(officeView);
 window.addEventListener("resize",scheduleResize);
 resize(true);
 if(reduceMotion)return;
 (function skyLoop(now){
   requestAnimationFrame(skyLoop);
   if(officePaused||(officeView&&!officeView.classList.contains("active")))return;
   if(now-lastSkyDraw<48)return;
   lastSkyDraw=now;
   draw((now-t0)/1000,now);
 })(t0);
}

/* ============================================================================
   TRUE UNIFIED 3D WORLD IN THREE.JS:
   - Monumental 3D Isometric OneCorp Skyscraper (real 3D recessed crown + glowing O portal)
   - Volumetric 3D Holographic Mint-Teal Projection Pyramid + Edge Curtains + Floating Motes
   - 3D Architectural Stepped Pedestal & Fluted Column descending below the floating office
   - Dense 3D Miniature Night Cityscape (streets, crosswalks, tall apartments, pitched-roof townhouses,
     emissive glowing windows, streetlamps, trees)
   - Sculpted 3D Faceted Low-Poly Clouds floating in true 3D depth around tower & above city
   ============================================================================ */
function buildOneCorpWorld(scene){
 const reduceMotion=window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;
 let _seed=7331;
 function rng(){_seed=(_seed+0x6D2B79F5)>>>0;let t=Math.imul(_seed^(_seed>>>15),1|_seed);t^=t+Math.imul(t^t>>>7,61|t);return((t^(t>>>14))>>>0)/4294967296}

 scene.fog=new THREE.FogExp2(0x03060d,.0065);

 /* ---------- 1. MONUMENTAL 3D ONECORP SKYSCRAPER ---------- */
 const towerW=5.7,towerH=12.4,towerBaseY=-2.4;
 const towerTopY=towerBaseY+towerH;
 const towerCenterY=towerBaseY+towerH*.5;
 const towerZ=-13.0;

 /* Sharp geometric O / N / E facade texture (Left-Front -X face) */
 const oneTex=canvasTex(512,1024,(g,w,h)=>{
   g.fillStyle="#04070e";g.fillRect(0,0,w,h);
   const padX=22,padY=20,gap=20;
   const lh=(h-padY*2-gap*2)/3;
   const lw=w-padX*2;
   const bar=lw*.28;
   const grad=g.createLinearGradient(0,0,0,h);
   grad.addColorStop(0,"#ffffff");
   grad.addColorStop(.55,"#ebf2fa");
   grad.addColorStop(1,"#cfdbe8");
   g.fillStyle=grad;

   const o0=padY;
   g.beginPath();
   g.rect(padX,o0,lw,lh);
   g.rect(padX+bar,o0+bar*.82,lw-bar*2,lh-bar*1.64);
   g.fill("evenodd");

   const n0=padY+lh+gap;
   g.fillRect(padX,n0,bar*.92,lh);
   g.fillRect(padX+lw-bar*.92,n0,bar*.92,lh);
   g.beginPath();
   g.moveTo(padX+bar*.42,n0);
   g.lineTo(padX+bar*1.32,n0);
   g.lineTo(padX+lw-bar*.42,n0+lh);
   g.lineTo(padX+lw-bar*1.32,n0+lh);
   g.closePath();g.fill();

   const e0=padY+(lh+gap)*2;
   const eBar=lh*.22;
   g.fillRect(padX,e0,bar*.96,lh);
   g.fillRect(padX,e0,lw,eBar);
   g.fillRect(padX,e0+(lh-eBar)*.5,lw-bar*.25,eBar);
   g.fillRect(padX,e0+lh-eBar,lw,eBar);
 });

 /* Sharp geometric C / O / R / P facade texture + dedicated glowing O emissive map (Right-Front +Z face) */
 const drawCorpFace=(g,w,h,emissiveOnly)=>{
   g.fillStyle=emissiveOnly?"#000000":"#04070e";
   g.fillRect(0,0,w,h);
   const padX=22,padY=20,gap=18;
   const rh=(h-padY*2-gap*3)/4;
   const lw=w-padX*2;
   const bar=lw*.28;

   if(emissiveOnly){
     g.fillStyle="#455264";
   }else{
     const grad=g.createLinearGradient(0,0,0,h);
     grad.addColorStop(0,"#cad6e4");
     grad.addColorStop(.52,"#a2b2c5");
     grad.addColorStop(1,"#7e90a8");
     g.fillStyle=grad;
   }

   const c0=padY,cBar=rh*.25;
   g.fillRect(padX,c0,lw,cBar);
   g.fillRect(padX,c0,bar*.96,rh);
   g.fillRect(padX,c0+rh-cBar,lw,cBar);

   const ro0=padY+rh+gap;
   const apX=padX+bar*.94,apY=ro0+cBar*.88,apW=lw-bar*1.88,apH=rh-cBar*1.76;
   g.beginPath();
   g.rect(padX,ro0,lw,rh);
   g.rect(apX,apY,apW,apH);
   g.fill("evenodd");

   const rg=g.createRadialGradient(apX+apW*.5,apY+apH*.5,6,apX+apW*.5,apY+apH*.5,Math.max(apW,apH)*.85);
   rg.addColorStop(0,"#ffffff");
   rg.addColorStop(.28,"#72ffee");
   rg.addColorStop(.68,"#18b8a8");
   rg.addColorStop(1,"#083b3a");
   g.fillStyle=rg;
   g.fillRect(apX,apY,apW,apH);
   g.strokeStyle="#68ffee";
   g.lineWidth=10;
   g.strokeRect(apX+5,apY+5,apW-10,apH-10);

   g.fillStyle=emissiveOnly?"#46586b":"#99acc2";
   const r0=padY+(rh+gap)*2,rHalf=rh*.56,rBar=rh*.22;
   g.beginPath();
   g.rect(padX,r0,lw,rHalf);
   g.rect(padX+bar*.9,r0+rBar*.8,lw-bar*1.8,rHalf-rBar*1.6);
   g.fill("evenodd");
   g.fillRect(padX,r0+rHalf-2,bar*.96,rh-rHalf+2);
   g.beginPath();
   g.moveTo(padX+bar*1.12,r0+rHalf-2);
   g.lineTo(padX+lw-bar*.9,r0+rHalf-2);
   g.lineTo(padX+lw,r0+rh);
   g.lineTo(padX+lw-bar*1.16,r0+rh);
   g.closePath();g.fill();

   const spill=g.createRadialGradient(apX+apW*.5,apY+apH*.5,14,apX+apW*.5,r0+rh*.55,lw*.95);
   spill.addColorStop(0,"rgba(76,248,225,.42)");
   spill.addColorStop(.55,"rgba(45,212,191,.18)");
   spill.addColorStop(1,"rgba(0,0,0,0)");
   g.fillStyle=spill;
   g.fillRect(0,ro0-20,w,rh*2.6);

   g.fillStyle=emissiveOnly?"#344252":"#7e91a8";
   const p0=padY+(rh+gap)*3,pHalf=rh*.58,pBar=rh*.22;
   g.beginPath();
   g.rect(padX,p0,lw,pHalf);
   g.rect(padX+bar*.9,p0+pBar*.8,lw-bar*1.8,pHalf-pBar*1.6);
   g.fill("evenodd");
   g.fillRect(padX,p0+pHalf-2,bar*.96,rh-pHalf+2);
 };
 const corpTex=canvasTex(512,1024,(g,w,h)=>drawCorpFace(g,w,h,false));
 const corpEmissiveTex=canvasTex(512,1024,(g,w,h)=>drawCorpFace(g,w,h,true));

 const darkWallMat=new THREE.MeshStandardMaterial({color:0x060a12,roughness:.85,fog:false});
 const oneFaceMat=new THREE.MeshStandardMaterial({
   map:oneTex,emissiveMap:oneTex,emissive:new THREE.Color(0xd6e4f4),emissiveIntensity:.52,roughness:.34,fog:false
 });
 const corpFaceMat=new THREE.MeshStandardMaterial({
   map:corpTex,emissiveMap:corpEmissiveTex,emissive:new THREE.Color(0xffffff),emissiveIntensity:.72,roughness:.36,fog:false
 });

 const towerGroup=new THREE.Group();
 towerGroup.position.set(0,0,towerZ);
 towerGroup.rotation.y=Math.PI/4;
 scene.add(towerGroup);

 /* BoxGeometry face order: 0:+X, 1:-X (ONE), 2:+Y, 3:-Y, 4:+Z (CORP), 5:-Z */
 const towerBody=new THREE.Mesh(
   new THREE.BoxGeometry(towerW,towerH,towerW),
   [darkWallMat,oneFaceMat,darkWallMat,darkWallMat,corpFaceMat,darkWallMat]
 );
 towerBody.position.y=towerCenterY;
 towerGroup.add(towerBody);

 /* Real 3D sculpted recessed rooftop parapet + glowing mint-teal nested square crown */
 const crownRimMat=new THREE.MeshStandardMaterial({
   color:0xf2f7fc,emissive:0xcad9ea,emissiveIntensity:.42,roughness:.32,fog:false
 });
 const rimH=.44,rimT=.58,rimY=towerTopY+rimH*.5-.02;
 const rimLen=towerW+.04;
 towerGroup.add(new THREE.Mesh(new THREE.BoxGeometry(rimLen,rimH,rimT),crownRimMat).translateY(rimY).translateZ(towerW*.5-rimT*.5));
 towerGroup.add(new THREE.Mesh(new THREE.BoxGeometry(rimLen,rimH,rimT),crownRimMat).translateY(rimY).translateZ(-(towerW*.5-rimT*.5)));
 towerGroup.add(new THREE.Mesh(new THREE.BoxGeometry(rimT,rimH,towerW-rimT*2),crownRimMat).translateY(rimY).translateX(towerW*.5-rimT*.5));
 towerGroup.add(new THREE.Mesh(new THREE.BoxGeometry(rimT,rimH,towerW-rimT*2),crownRimMat).translateY(rimY).translateX(-(towerW*.5-rimT*.5)));

 const pitFloor=new THREE.Mesh(new THREE.BoxGeometry(towerW-rimT*2+.06,.12,towerW-rimT*2+.06),
   new THREE.MeshBasicMaterial({color:0x050910,fog:false}));
 pitFloor.position.y=towerTopY+.06;
 towerGroup.add(pitFloor);

 const tealCrownMat=new THREE.MeshBasicMaterial({color:0x4bf7df,fog:false});
 const innerSpan=3.35,innerT=.36,innerH=.24,innerY=towerTopY+.20;
 towerGroup.add(new THREE.Mesh(new THREE.BoxGeometry(innerSpan,innerH,innerT),tealCrownMat).translateY(innerY).translateZ(innerSpan*.5-innerT*.5));
 towerGroup.add(new THREE.Mesh(new THREE.BoxGeometry(innerSpan,innerH,innerT),tealCrownMat).translateY(innerY).translateZ(-(innerSpan*.5-innerT*.5)));
 towerGroup.add(new THREE.Mesh(new THREE.BoxGeometry(innerT,innerH,innerSpan-innerT*2),tealCrownMat).translateY(innerY).translateX(innerSpan*.5-innerT*.5));
 towerGroup.add(new THREE.Mesh(new THREE.BoxGeometry(innerT,innerH,innerSpan-innerT*2),tealCrownMat).translateY(innerY).translateX(-(innerSpan*.5-innerT*.5)));

 /* Glowing 3D projector star core mounted right inside the O aperture on the +Z face */
 const oLocalY=towerBaseY+towerH*.625;
 const starGlowTex=canvasTex(128,128,g=>{
   const rg=g.createRadialGradient(64,64,2,64,64,62);
   rg.addColorStop(0,"rgba(255,255,255,1)");
   rg.addColorStop(.22,"rgba(155,255,244,.92)");
   rg.addColorStop(.52,"rgba(45,224,200,.38)");
   rg.addColorStop(1,"rgba(0,0,0,0)");
   g.fillStyle=rg;g.fillRect(0,0,128,128);
 });
 const oCoreSprite=new THREE.Sprite(new THREE.SpriteMaterial({
   map:starGlowTex,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,fog:false
 }));
 oCoreSprite.position.set(0,oLocalY,towerW*.5+.16);
 oCoreSprite.scale.set(2.9,2.9,1);
 towerGroup.add(oCoreSprite);

 towerGroup.traverse(o=>{o.userData.oneCorpTower=true});

 const oWorld=new THREE.Vector3(0,oLocalY,towerW*.5+.08).applyAxisAngle(new THREE.Vector3(0,1,0),Math.PI/4).add(new THREE.Vector3(0,0,towerZ));

 /* ---------- 2. VOLUMETRIC 3D HOLOGRAPHIC PROJECTION BEAM + EDGE CURTAINS ---------- */
 const beamTex=canvasTex(512,512,(g,w,h)=>{
   const gr=g.createLinearGradient(0,0,0,h);
   gr.addColorStop(0,"rgba(170,255,245,.92)");
   gr.addColorStop(.24,"rgba(62,238,216,.52)");
   gr.addColorStop(.64,"rgba(32,196,180,.22)");
   gr.addColorStop(1,"rgba(24,180,168,0)");
   g.fillStyle=gr;g.fillRect(0,0,w,h);
   g.globalCompositeOperation="destination-in";
   const sideMask=g.createLinearGradient(0,0,w,0);
   sideMask.addColorStop(0,"rgba(255,255,255,.15)");
   sideMask.addColorStop(.16,"rgba(255,255,255,1)");
   sideMask.addColorStop(.84,"rgba(255,255,255,1)");
   sideMask.addColorStop(1,"rgba(255,255,255,.15)");
   g.fillStyle=sideMask;g.fillRect(0,0,w,h);
   g.globalCompositeOperation="source-over";
   g.strokeStyle="rgba(160,255,244,.11)";
   g.lineWidth=1.5;
   for(let y=32;y<h;y+=36){g.beginPath();g.moveTo(0,y);g.lineTo(w,y);g.stroke()}
   for(let x=24;x<w;x+=42){g.beginPath();g.moveTo(w*.5,0);g.lineTo(x,h);g.stroke()}
 });
 function makeBeamPyramid(apex,corners,opacity){
   const pos=[],uv=[];
   const [c0,c1,c2,c3]=corners;
   const tris=[[apex,c0,c1],[apex,c1,c2],[apex,c2,c3],[apex,c3,c0]];
   for(const [a,b,c] of tris){
     pos.push(a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z);
     uv.push(.5,1,0,0,1,0);
   }
   const geo=new THREE.BufferGeometry();
   geo.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
   geo.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
   const matB=new THREE.MeshBasicMaterial({
     map:beamTex,transparent:true,opacity,
     blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide,fog:false
   });
   return new THREE.Mesh(geo,matB);
 }
 const outerBeam=makeBeamPyramid(oWorld,[
   new THREE.Vector3(-6.94,.06,-7.84),
   new THREE.Vector3(6.94,.06,-7.84),
   new THREE.Vector3(6.94,.06,9.84),
   new THREE.Vector3(-6.94,.06,9.84)
 ],.40);
 scene.add(outerBeam);

 const innerBeam=makeBeamPyramid(oWorld,[
   new THREE.Vector3(-4.4,.08,-6.2),
   new THREE.Vector3(4.4,.08,-6.2),
   new THREE.Vector3(5.2,.08,3.6),
   new THREE.Vector3(-5.2,.08,3.6)
 ],.34);
 scene.add(innerBeam);

 /* Soft translucent 3D cyan light curtains hugging BOTH left & right flanks of the wooden slab */
 const curtainTex=canvasTex(256,256,(g,w,h)=>{
   const gr=g.createLinearGradient(0,h,0,0);
   gr.addColorStop(0,"rgba(66,242,220,.46)");
   gr.addColorStop(.32,"rgba(45,212,191,.20)");
   gr.addColorStop(.72,"rgba(28,175,165,.05)");
   gr.addColorStop(1,"rgba(0,0,0,0)");
   g.fillStyle=gr;g.fillRect(0,0,w,h);
 });
 const curtainMat=new THREE.MeshBasicMaterial({
   map:curtainTex,transparent:true,opacity:.85,
   blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide,fog:false
 });
 [-6.96,6.96].forEach(x=>{
   const cMesh=new THREE.Mesh(new THREE.PlaneGeometry(17.6,3.8),curtainMat);
   cMesh.position.set(x,1.9,1.0);cMesh.rotation.y=Math.PI/2;
   scene.add(cMesh);
 });

 /* 3D holographic light motes descending inside the beam cone */
 const moteCount=56;
 const moteSeeds=[];
 const motePos=new Float32Array(moteCount*3);
 for(let i=0;i<moteCount;i++){
   moteSeeds.push({t:rng(),u:(rng()-.5)*12.6,v:-7.4+rng()*16.4,spd:.07+rng()*.09});
 }
 const moteGeo=new THREE.BufferGeometry();
 moteGeo.setAttribute("position",new THREE.BufferAttribute(motePos,3));
 const motePoints=new THREE.Points(moteGeo,new THREE.PointsMaterial({
   map:starGlowTex,color:0x8efff0,size:.55,transparent:true,opacity:.75,
   blending:THREE.AdditiveBlending,depthWrite:false
 }));
 scene.add(motePoints);

 /* ---------- 3. 3D ARCHITECTURAL STEPPED PEDESTAL & FLUTED COLUMN BELOW OFFICE ---------- */
 const pedGroup=new THREE.Group();
 pedGroup.position.set(0,0,-.2);
 pedGroup.rotation.y=Math.PI/4;
 scene.add(pedGroup);

 const pedDark=new THREE.MeshStandardMaterial({color:0x0f1728,roughness:.74,metalness:.08});
 const pedMid=new THREE.MeshStandardMaterial({color:0x152036,roughness:.70,metalness:.10});
 const pedRib=new THREE.MeshStandardMaterial({color:0x1c2b46,roughness:.66,metalness:.12});

 const cap1=new THREE.Mesh(new THREE.BoxGeometry(8.6,1.15,8.6),pedMid);
 cap1.position.y=-2.08;pedGroup.add(cap1);
 const cap2=new THREE.Mesh(new THREE.BoxGeometry(6.6,1.55,6.6),pedDark);
 cap2.position.y=-3.42;pedGroup.add(cap2);
 const collar=new THREE.Mesh(new THREE.BoxGeometry(5.3,.42,5.3),pedRib);
 collar.position.y=-4.36;pedGroup.add(collar);

 const shaftH=12.6,shaftW=4.4;
 const shaft=new THREE.Mesh(new THREE.BoxGeometry(shaftW,shaftH,shaftW),pedDark);
 shaft.position.y=-4.55-shaftH*.5;
 pedGroup.add(shaft);
 [-1.40,0,1.40].forEach(o=>{
   const rZ=new THREE.Mesh(new THREE.BoxGeometry(.40,shaftH,shaftW+.28),pedRib);
   rZ.position.set(o,-4.55-shaftH*.5,0);pedGroup.add(rZ);
   const rX=new THREE.Mesh(new THREE.BoxGeometry(shaftW+.28,shaftH,.40),pedRib);
   rX.position.set(0,-4.55-shaftH*.5,o);pedGroup.add(rX);
 });

 /* ---------- 4. DENSE 3D MINIATURE NIGHT CITYSCAPE ---------- */
 const cityY=-15.5;
 const cityGroup=new THREE.Group();
 scene.add(cityGroup);

 const roadTex=canvasTex(512,512,(g,w,h)=>{
   g.fillStyle="#090e18";g.fillRect(0,0,w,h);
   g.fillStyle="#111928";
   g.fillRect(42,42,w-84,h-84);
   g.strokeStyle="rgba(82,108,145,.24)";
   g.lineWidth=3;
   g.strokeRect(42,42,w-84,h-84);
   g.strokeStyle="rgba(128,150,182,.18)";
   g.lineWidth=2;
   g.setLineDash([14,14]);
   g.beginPath();g.moveTo(0,21);g.lineTo(w,21);g.moveTo(21,0);g.lineTo(21,h);g.stroke();
   g.setLineDash([]);
   g.fillStyle="rgba(168,188,215,.26)";
   for(let i=0;i<5;i++){
     g.fillRect(50+i*10,8,5,24);
     g.fillRect(w-95+i*10,8,5,24);
     g.fillRect(8,50+i*10,24,5);
     g.fillRect(8,h-95+i*10,24,5);
   }
   [[44,44],[w-44,44],[44,h-44],[w-44,h-44]].forEach(([px,py])=>{
     const sg=g.createRadialGradient(px,py,2,px,py,34);
     sg.addColorStop(0,"rgba(255,214,132,.22)");
     sg.addColorStop(1,"rgba(0,0,0,0)");
     g.fillStyle=sg;g.fillRect(px-34,py-34,68,68);
   });
 });
 roadTex.wrapS=roadTex.wrapT=THREE.RepeatWrapping;
 roadTex.repeat.set(16,14);
 const ground=new THREE.Mesh(
   new THREE.PlaneGeometry(144,126),
   new THREE.MeshStandardMaterial({map:roadTex,roughness:.92,metalness:.05})
 );
 ground.rotation.x=-Math.PI/2;
 ground.position.set(0,cityY,-4);
 cityGroup.add(ground);

 const winPalette=["#ffdf8e","#f8c264","#fff2ce","#ffd27a","#9aece2","#b5e0ff"];
 function makeBuildingMat(wallHex,ledgeHex,cols,rows,litProb,roofTint){
   const mc=document.createElement("canvas");mc.width=256;mc.height=512;const mg=mc.getContext("2d");
   const ec=document.createElement("canvas");ec.width=256;ec.height=512;const eg=ec.getContext("2d");
   mg.fillStyle=wallHex;mg.fillRect(0,0,256,512);
   eg.fillStyle="#000000";eg.fillRect(0,0,256,512);
   const rh=(512-28)/rows,cw=(256-24)/cols;
   for(let r=0;r<rows;r++){
     const y=14+r*rh;
     mg.fillStyle=ledgeHex;mg.fillRect(0,y-3,256,2);
     for(let c=0;c<cols;c++){
       const x=14+c*cw;
       const lit=rng()<litProb;
       if(lit){
         const col=winPalette[Math.floor(rng()*winPalette.length)];
         mg.fillStyle=col;mg.fillRect(x,y+2,cw*.58,rh*.54);
         eg.fillStyle=col;eg.fillRect(x,y+2,cw*.58,rh*.54);
       }else{
         mg.fillStyle="#0a111f";mg.fillRect(x,y+2,cw*.58,rh*.54);
       }
     }
   }
   const map=new THREE.CanvasTexture(mc);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
   const em=new THREE.CanvasTexture(ec);em.colorSpace=THREE.SRGBColorSpace;em.anisotropy=4;
   const wall=new THREE.MeshStandardMaterial({
     map,emissiveMap:em,emissive:new THREE.Color(0xffffff),emissiveIntensity:.82,roughness:.76
   });
   const roof=new THREE.MeshStandardMaterial({color:roofTint,roughness:.82,flatShading:true});
   return {wall,roof};
 }
 const bStyles=[
   makeBuildingMat("#142036","#1d2d4a",5,12,.42,0x1d2c46),
   makeBuildingMat("#17233a","#223250",4,10,.46,0x21314d),
   makeBuildingMat("#1b2538","#26344d",4,8,.52,0x26344e),
   makeBuildingMat("#101a2c","#182640",6,14,.36,0x17243b)
 ];
 const pitchRoofMat1=new THREE.MeshStandardMaterial({color:0x24334d,roughness:.84,flatShading:true});
 const pitchRoofMat2=new THREE.MeshStandardMaterial({color:0x2b364a,roughness:.86,flatShading:true});
 const pentMat=new THREE.MeshStandardMaterial({color:0x1b2a44,roughness:.84});
 const treeMat=new THREE.MeshStandardMaterial({color:0x1b3d2d,roughness:.9,flatShading:true});
 const trunkMat=new THREE.MeshStandardMaterial({color:0x2a1f16,roughness:.9});
 const lampMat=new THREE.MeshBasicMaterial({color:0xffdf94});
 const poleMat=new THREE.MeshStandardMaterial({color:0x202c3f,roughness:.7});
 const carRedMat=new THREE.MeshBasicMaterial({color:0xe53b3b});
 const carWarmMat=new THREE.MeshBasicMaterial({color:0xfff1c9});

 /* Collect transforms and render the entire 3D night city using GPU InstancedMesh (~13 draw calls instead of ~500!) */
 const bBuckets=[[],[],[],[]];
 const roof1List=[],roof2List=[],pentList=[];
 const treeList=[],trunkList=[],poleList=[],bulbList=[],carRList=[],carWList=[];

 const cell=7.4;
 for(let gx=-5;gx<=5;gx++){
   for(let gz=-5;gz<=4;gz++){
     const bx=gx*cell,bz=gz*cell;
     if(Math.hypot(bx,bz+.2)<5.8)continue;
     if(bz<-15&&Math.abs(bx)<7.2)continue;

     const distFromCenter=Math.hypot(bx,bz);
     const isFore=bz>4;
     const subCount=isFore?(rng()>.35?2:1):(rng()>.5?2:1);
     for(let s=0;s<subCount;s++){
       const si=Math.floor(rng()*bStyles.length);
       const isTall=!isFore?(rng()<.55):(rng()<.32);
       const w=isTall?(2.6+rng()*1.7):(2.0+rng()*1.4);
       const d=isTall?(2.5+rng()*1.6):(1.9+rng()*1.3);
       const h=isTall?(6.4+rng()*7.2):(3.2+rng()*3.8);
       const ox=(subCount===2?(s===0?-1.35:1.35):0)+(rng()-.5)*.9;
       const oz=(rng()-.5)*1.6;
       const px=bx+ox,pz=bz+oz;
       if(Math.hypot(px,pz+.2)<5.2)continue;

       bBuckets[si].push([px,cityY+h*.5,pz,w,h,d]);

       if(!isTall&&rng()<.68){
         const rh=1.0+rng()*.75;
         (rng()>.5?roof1List:roof2List).push([px,cityY+h+rh*.5,pz,w,rh,d]);
       }else if(isTall&&rng()<.55){
         pentList.push([px+(rng()-.5)*.4,cityY+h+.38,pz+(rng()-.5)*.4,w*.48,.75,d*.48]);
       }
     }

     if(distFromCenter<34&&rng()<.58){
       const tx=bx+cell*.38,tz=bz+cell*.36;
       if(Math.hypot(tx,tz+.2)>5.4){
         treeList.push([tx,cityY+.95,tz]);
         trunkList.push([tx,cityY+.19,tz]);
       }
     }
     if(bz>-12&&Math.abs(bx)<26&&rng()<.55){
       const lx=bx-cell*.44,lz=bz-cell*.44;
       poleList.push([lx,cityY+.62,lz]);
       bulbList.push([lx,cityY+1.30,lz]);
     }
     if(bz>2&&Math.abs(bx)<22&&rng()<.28){
       const cx=bx+cell*.48,cz=bz+(rng()-.5)*2.4;
       (rng()>.5?carRList:carWList).push([cx,cityY+.14,cz]);
     }
   }
 }

 const _dObj=new THREE.Object3D();
 function addInstanced(geo,mat,list,setFn){
   if(!list.length)return null;
   const im=new THREE.InstancedMesh(geo,mat,list.length);
   for(let i=0;i<list.length;i++){
     _dObj.position.set(0,0,0);_dObj.rotation.set(0,0,0);_dObj.scale.set(1,1,1);
     setFn(_dObj,list[i]);
     _dObj.updateMatrix();
     im.setMatrixAt(i,_dObj.matrix);
   }
   im.instanceMatrix.needsUpdate=true;
   if(typeof im.computeBoundingSphere==="function")im.computeBoundingSphere();
   else im.frustumCulled=false;
   cityGroup.add(im);
   return im;
 }

 const unitBoxGeo=new THREE.BoxGeometry(1,1,1);
 for(let i=0;i<bStyles.length;i++){
   const st=bStyles[i];
   addInstanced(unitBoxGeo,[st.wall,st.wall,st.roof,st.roof,st.wall,st.wall],bBuckets[i],(o,[x,y,z,w,h,d])=>{
     o.position.set(x,y,z);o.scale.set(w,h,d);
   });
 }
 const unitRoofGeo=new THREE.CylinderGeometry(0,.72,1,4,1);
 unitRoofGeo.rotateY(Math.PI/4);
 addInstanced(unitRoofGeo,pitchRoofMat1,roof1List,(o,[x,y,z,w,rh,d])=>{o.position.set(x,y,z);o.scale.set(w,rh,d)});
 addInstanced(unitRoofGeo,pitchRoofMat2,roof2List,(o,[x,y,z,w,rh,d])=>{o.position.set(x,y,z);o.scale.set(w,rh,d)});
 addInstanced(unitBoxGeo,pentMat,pentList,(o,[x,y,z,w,h,d])=>{o.position.set(x,y,z);o.scale.set(w,h,d)});
 addInstanced(new THREE.ConeGeometry(.48,1.55,6),treeMat,treeList,(o,[x,y,z])=>{o.position.set(x,y,z)});
 addInstanced(new THREE.CylinderGeometry(.09,.12,.38,5),trunkMat,trunkList,(o,[x,y,z])=>{o.position.set(x,y,z)});
 addInstanced(new THREE.CylinderGeometry(.04,.05,1.25,5),poleMat,poleList,(o,[x,y,z])=>{o.position.set(x,y,z)});
 addInstanced(new THREE.SphereGeometry(.13,6,6),lampMat,bulbList,(o,[x,y,z])=>{o.position.set(x,y,z)});
 const carGeo=new THREE.BoxGeometry(.42,.24,.88);
 addInstanced(carGeo,carRedMat,carRList,(o,[x,y,z])=>{o.position.set(x,y,z)});
 addInstanced(carGeo,carWarmMat,carWList,(o,[x,y,z])=>{o.position.set(x,y,z)});

 /* ---------- 5. SCULPTED 3D FACETED LOW-POLY CLOUDS (InstancedMesh: 2 draw calls for 70 puffs!) ---------- */
 const cloudSilverMat=new THREE.MeshStandardMaterial({
   color:0xc8d4e4,emissive:0x1b2638,emissiveIntensity:.42,
   roughness:.92,metalness:.02,flatShading:true
 });
 const cloudSlateMat=new THREE.MeshStandardMaterial({
   color:0x6d7d92,emissive:0x0f1726,emissiveIntensity:.36,
   roughness:.94,metalness:.02,flatShading:true
 });
 const cloudPuffLayout=[
   [0,.18,0,1.08,.74,.92],
   [-.95,-.05,.12,.82,.62,.76],
   [.96,-.04,-.08,.86,.64,.78],
   [-.48,.28,-.18,.78,.68,.72],
   [.46,.24,.18,.76,.62,.74],
   [-1.55,-.18,-.05,.56,.46,.56],
   [1.58,-.16,.08,.58,.48,.58]
 ];
 const cloudDefs=[
   [-6.6,1.3,-7.6,1.18,"slate",.16],
   [6.8,1.7,-8.0,1.28,"slate",-.14],
   [11.4,3.5,-10.2,1.38,"slate",-.18],
   [-11.8,.2,1.8,1.25,"slate",.15],
   [12.0,-.2,4.2,1.32,"silver",-.16],
   [-10.4,-6.2,6.2,1.45,"silver",.20],
   [-5.0,-7.8,9.2,1.62,"silver",.14],
   [5.4,-8.2,10.6,1.92,"silver",-.16],
   [-7.2,-9.6,13.6,2.02,"silver",.18],
   [10.2,-7.4,12.2,1.45,"silver",-.14]
 ];
 const silverPuffs=[],slatePuffs=[];
 cloudDefs.forEach(([x,y,z,scale,tone,speed])=>{
   const phase=rng()*Math.PI*2;
   const target=tone==="silver"?silverPuffs:slatePuffs;
   cloudPuffLayout.forEach(([px,py,pz,rx,ry,rz])=>{
     target.push({
       bx:x+px*scale,by:y+py*scale,bz:z+pz*scale,
       sx:rx*scale,sy:ry*scale,sz:rz*scale,
       rotX:rng()*3,rotY:rng()*3,rotZ:rng()*3,
       speed,phase
     });
   });
 });
 const puffGeo=new THREE.IcosahedronGeometry(1,0);
 const silverCloudIM=new THREE.InstancedMesh(puffGeo,cloudSilverMat,silverPuffs.length);
 const slateCloudIM=new THREE.InstancedMesh(puffGeo,cloudSlateMat,slatePuffs.length);
 silverCloudIM.frustumCulled=false;
 slateCloudIM.frustumCulled=false;
 scene.add(silverCloudIM,slateCloudIM);

 function updateCloudIM(im,list,t){
   for(let i=0;i<list.length;i++){
     const p=list[i];
     const dx=Math.sin(t*.12*Math.sign(p.speed)+p.phase)*2.2;
     const dy=Math.sin(t*.42+p.phase)*.22;
     _dObj.position.set(p.bx+dx,p.by+dy,p.bz);
     _dObj.rotation.set(p.rotX,p.rotY,p.rotZ);
     _dObj.scale.set(p.sx,p.sy,p.sz);
     _dObj.updateMatrix();
     im.setMatrixAt(i,_dObj.matrix);
   }
   im.instanceMatrix.needsUpdate=true;
 }
 updateCloudIM(silverCloudIM,silverPuffs,0);
 updateCloudIM(slateCloudIM,slatePuffs,0);

 let lastCloudStep=-1;
 return function animateWorld(t){
   const pulse=.5+.5*Math.sin(t*1.9);
   tealCrownMat.color.setRGB(.22+.12*pulse,.88+.10*pulse,.80+.10*pulse);
   oCoreSprite.scale.setScalar(2.85+.40*pulse);
   outerBeam.material.opacity=.34+.06*Math.sin(t*1.65);
   innerBeam.material.opacity=.28+.06*Math.sin(t*1.65+.5);
   curtainMat.opacity=.72+.12*Math.sin(t*1.65);

   if(!reduceMotion){
     const arr=moteGeo.attributes.position.array;
     for(let i=0;i<moteCount;i++){
       const m=moteSeeds[i];
       const p=(m.t+t*m.spd)%1;
       arr[i*3]=oWorld.x+(m.u-oWorld.x)*p;
       arr[i*3+1]=oWorld.y+(.12-oWorld.y)*p;
       arr[i*3+2]=oWorld.z+(m.v-oWorld.z)*p;
     }
     moteGeo.attributes.position.needsUpdate=true;

     /* Clouds drift gently — updating at ~30fps saves matrix uploads with identical smoothness */
     if(t-lastCloudStep>=.033){
       lastCloudStep=t;
       updateCloudIM(silverCloudIM,silverPuffs,t);
       updateCloudIM(slateCloudIM,slatePuffs,t);
     }
   }
 };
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
 const camera=new THREE.PerspectiveCamera(40,1,.2,260);
 const HOME={pos:new THREE.Vector3(0,19.2,42.0),look:new THREE.Vector3(0,-.6,.5)};
 camera.position.copy(HOME.pos);camera.lookAt(HOME.look);
 room(scene);
 const animateWorld=buildOneCorpWorld(scene);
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
   const asp=Math.max(0.46,camera.aspect||1);
   /* Symmetrical monumental framing: 3D OneCorp Tower top-center, floating 3D office ~88% wide in middle,
      fluted pedestal + 3D miniature night city + low-poly clouds filling the lower scene */
   const tanHalfV=Math.tan(THREE.MathUtils.degToRad(camera.fov*.5));
   const d=Math.max(32.5,8.2+7.80/(tanHalfV*asp));
   const lookY=asp<.65?.15:.25;
   HOME.look.set(0,lookY,.5);
   camera.position.set(0,lookY+d*.435,.5+d*.900);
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
     return;
   }
   if(hits.find(h=>h.object.userData.oneCorpTower)){
     document.getElementById("brandMarkBtn")?.click();
   }
 });
 let lastOW=0,lastOH=0;
 function resize(){const w=el.clientWidth,h=el.clientHeight;
   if(w<1||h<1||(w===lastOW&&h===lastOH))return;
   lastOW=w;lastOH=h;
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
 const _walkDiff=new THREE.Vector3(),_projV=new THREE.Vector3();
 const peopleList=Object.entries(people);
 const plateList=Object.values(plates);
 const bubbleList=Object.entries(bubbles);
 if(!renderer.userData?.soft){try{renderer.compile(scene,camera)}catch{}}
 (function loop(){
   requestAnimationFrame(loop);
   if(officePaused||!el.offsetParent)return;
   const t=clock.getElapsedTime(),now=performance.now();
   if(animateWorld)animateWorld(t);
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
   for(let i=0;i<peopleList.length;i++){
     const [id,w]=peopleList[i];
     if(w.walk&&w.walk.resting&&w.seat>0.85)seatedRestIds.push(id);
     if(w.walk&&w.walk.chatting&&w.walk.targetId)lookAtMap[w.walk.targetId]=w.p.position;
   }
   if(seatedRestIds.length===2&&now>nextSofaChat){
     const [a,b]=seatedRestIds;
     const lines=SOFA_CHATS[Math.floor(Math.random()*SOFA_CHATS.length)];
     say(a,lines[0],3400,now);
     setTimeout(()=>{if(people[b]?.walk?.resting)say(b,lines[1],3600,performance.now())},3200);
     nextSofaChat=now+14000;
   }
   for(let i=0;i<peopleList.length;i++){
     const [id,w]=peopleList[i];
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
       const target=w.walk.pts[w.walk.i];
       _walkDiff.copy(target).sub(w.p.position);_walkDiff.y=0;
       if(w.seat<=0){
         if(_walkDiff.length()<.08){
           if(w.walk.rest&&w.walk.i===w.walk.restIdx){
             w.walk.resting=true;w.walk.restUntil=now+9000+Math.random()*5000;
             w.p.rotation.y=0;
           }else if(w.walk.chat&&w.walk.i===w.walk.chatIdx){
             w.walk.chatting=true;w.walk.chatUntil=now+7600;
             w.p.rotation.y=w.walk.faceAngle;
             say(id,w.walk.lines[0],3700,now);
           }else if(++w.walk.i>=w.walk.pts.length){w.walk=null;w.p.position.y=0;w.p.rotation.y=0}
         }
         else{_walkDiff.normalize();w.p.position.addScaledVector(_walkDiff,.022);
           w.p.rotation.y=Math.atan2(_walkDiff.x,_walkDiff.z)}}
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
     }
   }
   const w=lastOW||el.clientWidth,h=lastOH||el.clientHeight;
   camera.updateMatrixWorld();
   for(let i=0;i<plateList.length;i++){
     const pl=plateList[i];
     const per=people[pl.id];if(!per)continue;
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
     _projV.copy(pl.pos).project(camera);
     const sx=(_projV.x*.5+.5)*w,sy=(-_projV.y*.5+.5)*h;
     const visible=_projV.z<1&&sx>-40&&sx<w+40&&sy>-20&&sy<h+20;
     if(pl.lastVis!==visible){pl.el.style.display=visible?"block":"none";pl.lastVis=visible}
     if(!visible)continue;
     const cx=Math.round((side==="right"?Math.max(4,Math.min(w-54,sx)):
              side==="left"?Math.max(54,Math.min(w-4,sx)):
              Math.max(28,Math.min(w-28,sx)))*2)*.5;
     const cy=Math.round((side==="top"?Math.max(24,Math.min(h-4,sy)):
              Math.max(14,Math.min(h-14,sy)))*2)*.5;
     if(pl.lastX!==cx){pl.el.style.left=cx+"px";pl.lastX=cx}
     if(pl.lastY!==cy){pl.el.style.top=cy+"px";pl.lastY=cy}
   }
   for(let i=0;i<bubbleList.length;i++){
     const [id,b]=bubbleList[i];
     if(now>b.until||!b.text){
       if(b.lastVis!==false){b.el.style.display="none";b.lastVis=false}
       continue;
     }
     const per=people[id];
     if(!per){
       if(b.lastVis!==false){b.el.style.display="none";b.lastVis=false}
       continue;
     }
     const pos=per.p.position;
     const isStand=per.walk&&!per.walk.resting;
     const yOff=isStand?2.22:(per.home.x===0&&!per.walk?2.05:1.72);
     b.pos.set(pos.x,pos.y+yOff,pos.z);
     _projV.copy(b.pos).project(camera);
     const sx=(_projV.x*.5+.5)*w,sy=(-_projV.y*.5+.5)*h;
     const visible=_projV.z<1&&sx>-40&&sx<w+40&&sy>-20&&sy<h+20;
     if(b.lastVis!==visible){b.el.style.display=visible?"block":"none";b.lastVis=visible}
     if(!visible)continue;
     const bx=Math.round(Math.max(76,Math.min(w-76,sx)));
     const by=Math.round(Math.max(36,Math.min(h-12,sy)));
     if(b.lastX!==bx){b.el.style.left=bx+"px";b.lastX=bx}
     if(b.lastY!==by){b.el.style.top=by+"px";b.lastY=by}
   }
   renderer.render(scene,camera)})();
 office={renderer,scene,camera};
}
function stopPresent(){
 if(presenter){presenter.stop();presenter=null}
}
function present(el,c){
 stopPresent();
 if(!el||!c)return;
 el.innerHTML="";
 if(!window.THREE||!LOOK[c.id]){
  const img=document.createElement("img");
  img.className="portrait-stage-img";
  img.src=`/assets/colleagues/${encodeURIComponent(c.id||"sophie")}.jpg?v=2`;
  img.alt=c.name||"Colleague";
  img.referrerPolicy="no-referrer";
  el.appendChild(img);
  presenter={stop(){}};
  return;
 }

 const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:"high-performance"});
 const soft=isSoftGl(renderer);
 renderer.outputColorSpace=THREE.SRGBColorSpace;
 renderer.toneMapping=THREE.ACESFilmicToneMapping;
 renderer.toneMappingExposure=1.06;
 renderer.setPixelRatio(soft?1:Math.min(window.devicePixelRatio||2,2.5));
 renderer.shadowMap.enabled=!soft;
 renderer.shadowMap.type=THREE.PCFSoftShadowMap;
 renderer.domElement.style.cssText="display:block;width:100%;height:100%;touch-action:pan-y;cursor:grab;";
 el.appendChild(renderer.domElement);

 const scene=new THREE.Scene();
 scene.background=new THREE.Color(0x140d07);
 scene.fog=new THREE.Fog(0x160e08,7.5,16);

 /* Full-body executive aisle framing showing OneCorp neon sign, skyline window, desks & red carpet */
 const camera=new THREE.PerspectiveCamera(39,1,0.1,26);
 camera.position.set(0,1.42,3.15);
 camera.lookAt(0,1.02,-0.25);

 /* Warm evening executive office lighting + crisp face fill */
 scene.add(new THREE.HemisphereLight(0xffe9cc,0x2a1a0e,0.92));
 const keyLight=new THREE.DirectionalLight(0xffe4bc,1.35);
 keyLight.position.set(2.2,4.2,3.4);
 if(!soft){
  keyLight.castShadow=true;
  keyLight.shadow.mapSize.set(1024,1024);
  keyLight.shadow.camera.near=0.5;keyLight.shadow.camera.far=12;
  keyLight.shadow.camera.left=-3.2;keyLight.shadow.camera.right=3.2;
  keyLight.shadow.camera.top=3.2;keyLight.shadow.camera.bottom=-1.2;
  keyLight.shadow.bias=-0.0007;
 }
 scene.add(keyLight);
 const warmCeiling=new THREE.PointLight(0xffb868,1.15,11);
 warmCeiling.position.set(0,3.1,0.5);
 scene.add(warmCeiling);
 const faceFill=new THREE.PointLight(0xfff1dc,0.72,6);
 faceFill.position.set(-0.9,1.65,2.2);
 scene.add(faceFill);
 const signGlow=new THREE.PointLight(0x7ee83a,0.45,5.5);
 signGlow.position.set(0,2.45,-2.35);
 scene.add(signGlow);

 /* 1. Warm oak wood plank floor + gold-trimmed red aisle carpet */
 const floorTex=canvasTex(512,512,g=>{
  g.fillStyle="#7e5224";g.fillRect(0,0,512,512);
  for(let j=0;j<10;j++){
   g.fillStyle=j%2?"#8a5a29":"#73491e";
   g.fillRect(0,j*52,512,52);
   g.fillStyle="rgba(45,24,8,.38)";
   g.fillRect(0,j*52,512,2);
  }
 });
 floorTex.wrapS=floorTex.wrapT=THREE.RepeatWrapping;
 floorTex.repeat.set(3,3);
 const floor=new THREE.Mesh(
  new THREE.PlaneGeometry(11,9),
  new THREE.MeshStandardMaterial({map:floorTex,roughness:.74})
 );
 floor.rotation.x=-Math.PI/2;
 floor.position.set(0,0,-0.4);
 floor.receiveShadow=true;
 scene.add(floor);

 /* Gold-trimmed deep crimson aisle carpet running down center */
 const carpetBorder=new THREE.Mesh(
  new THREE.BoxGeometry(1.52,0.014,6.4),
  new THREE.MeshStandardMaterial({color:0xb58b42,roughness:.62,metalness:.14})
 );
 carpetBorder.position.set(0,0.007,-0.2);
 carpetBorder.receiveShadow=true;
 scene.add(carpetBorder);
 const carpetCore=new THREE.Mesh(
  new THREE.BoxGeometry(1.36,0.02,6.25),
  new THREE.MeshStandardMaterial({color:0x681c17,roughness:.92})
 );
 carpetCore.position.set(0,0.012,-0.2);
 carpetCore.receiveShadow=true;
 scene.add(carpetCore);

 /* 2. Warm dark walnut back wall + panoramic night city skyline window */
 const woodWallMat=new THREE.MeshStandardMaterial({color:0x4a2f18,roughness:.76});
 const backWallL=new THREE.Mesh(new THREE.BoxGeometry(2.6,4.2,0.18),woodWallMat);
 backWallL.position.set(-3.3,2.0,-3.1);scene.add(backWallL);
 const backWallR=new THREE.Mesh(new THREE.BoxGeometry(2.6,4.2,0.18),woodWallMat);
 backWallR.position.set(3.3,2.0,-3.1);scene.add(backWallR);
 const backWallTop=new THREE.Mesh(new THREE.BoxGeometry(9.2,1.15,0.20),woodWallMat);
 backWallTop.position.set(0,3.25,-3.08);scene.add(backWallTop);
 const backWallBot=new THREE.Mesh(new THREE.BoxGeometry(9.2,0.86,0.20),woodWallMat);
 backWallBot.position.set(0,0.43,-3.08);scene.add(backWallBot);

 /* Subtle warm slatted wood side walls */
 [-3.6,3.6].forEach(sx=>{
  const sw=new THREE.Mesh(new THREE.BoxGeometry(0.16,4.2,7.2),woodWallMat);
  sw.position.set(sx,2.0,0.2);scene.add(sw);
 });

 /* Crisp panoramic night city skyline canvas texture */
 const skyTex=canvasTex(1024,512,(g,w,h)=>{
  const bg=g.createLinearGradient(0,0,0,h);
  bg.addColorStop(0,"#050811");
  bg.addColorStop(0.58,"#0a111f");
  bg.addColorStop(1,"#18151b");
  g.fillStyle=bg;g.fillRect(0,0,w,h);
  /* tiny stars */
  g.fillStyle="rgba(255,250,235,.45)";
  for(let i=0;i<42;i++){
   const sx=(i*97)%w,sy=(i*43)%Math.floor(h*.45);
   g.fillRect(sx,sy,1.6,1.6);
  }
  /* layered dark skyscraper silhouettes + warm golden office windows */
  const bldgs=[
   [10,165,68],[84,115,74],[164,195,62],[232,96,86],[326,150,70],
   [402,82,92],[502,135,76],[586,74,88],[680,158,72],[758,108,82],
   [848,142,74],[928,118,88]
  ];
  bldgs.forEach(([bx,by,bw],bi)=>{
   g.fillStyle=bi%2?"#0d1422":"#111a2a";
   g.fillRect(bx,by,bw,h-by);
   const cols=Math.max(3,Math.floor((bw-12)/12));
   const rows=Math.max(4,Math.floor((h-by-18)/18));
   for(let r=0;r<rows;r++){
    for(let col=0;col<cols;col++){
     const hash=(bi*31+r*17+col*13)%11;
     if(hash>5)continue;
     g.fillStyle=hash===0?"#ffdf8e":(hash<=2?"#e8b35a":"rgba(245,198,107,.45)");
     g.fillRect(bx+8+col*12,by+12+r*18,7,9);
    }
   }
  });
  /* window mullion shadows */
  g.fillStyle="#1a120a";
  [256,512,768].forEach(mx=>g.fillRect(mx-5,0,10,h));
 });
 const windowPane=new THREE.Mesh(
  new THREE.PlaneGeometry(5.1,2.05),
  new THREE.MeshBasicMaterial({map:skyTex})
 );
 windowPane.position.set(0,1.82,-3.14);
 scene.add(windowPane);
 /* Dark bronze window frame */
 const frameMat=new THREE.MeshStandardMaterial({color:0x1b1510,roughness:.52});
 [-2.55,0,2.55].forEach(fx=>{
  const bar=new THREE.Mesh(new THREE.BoxGeometry(0.08,2.1,0.08),frameMat);
  bar.position.set(fx,1.82,-3.04);scene.add(bar);
 });
 [0.82,2.84].forEach(fy=>{
  const hbar=new THREE.Mesh(new THREE.BoxGeometry(5.2,0.08,0.10),frameMat);
  hbar.position.set(0,fy,-3.04);scene.add(hbar);
 });

 /* 3. Iconic glowing neon-green-framed "OneCorp" wall sign above skyline */
 const signMesh=new THREE.Mesh(
  new THREE.PlaneGeometry(1.75,0.34),
  new THREE.MeshBasicMaterial({map:signTexture()})
 );
 signMesh.position.set(0,2.38,-2.95);
 scene.add(signMesh);

 /* 4. Flanking warm executive desks left & right (authentic OneCorp office depth) */
 [-1.95,1.95].forEach((dx,idx)=>{
  const d=deskUnit({id:idx===0?"marcus":"nathan"});
  d.position.set(dx,0,-1.15);
  d.rotation.y=idx===0?0.12:-0.12;
  d.scale.setScalar(0.86);
  scene.add(d);
 });

 /* 5. Crisp articulated full-body 3D colleague standing on the red carpet */
 const person=buildPerson(c.id);
 const maxAniso=renderer.capabilities.getMaxAnisotropy?renderer.capabilities.getMaxAnisotropy():8;
 person.traverse(o=>{
  if(o.isMesh){
   o.castShadow=!soft;
   o.receiveShadow=!soft;
   if(o.material&&o.material.map){
    o.material.map.anisotropy=Math.min(16,maxAniso);
    o.material.map.needsUpdate=true;
   }
  }
 });
 setPose(person,0,0);
 person.position.set(0,0.02,0.18);
 person.scale.setScalar(1.06);
 scene.add(person);

 /* Interactive drag-to-turn + tap-to-wave/greet */
 let dragActive=false,dragStartX=0,dragStartYaw=0,targetYaw=0,currentYaw=0,movedPx=0;
 let greetTimer=1.2;
 const dom=renderer.domElement;
 const onDown=e=>{
  dragActive=true;movedPx=0;
  dragStartX=e.clientX??(e.touches&&e.touches[0]?e.touches[0].clientX:0);
  dragStartYaw=targetYaw;
  dom.style.cursor="grabbing";
 };
 const onMove=e=>{
  if(!dragActive)return;
  const cx=e.clientX??(e.touches&&e.touches[0]?e.touches[0].clientX:dragStartX);
  const dx=cx-dragStartX;
  movedPx=Math.max(movedPx,Math.abs(dx));
  targetYaw=Math.max(-1.15,Math.min(1.15,dragStartYaw+dx*0.011));
 };
 const onUp=()=>{
  if(!dragActive)return;
  dragActive=false;
  dom.style.cursor="grab";
  if(movedPx<8)greetTimer=1.35;
 };
 dom.addEventListener("pointerdown",onDown);
 window.addEventListener("pointermove",onMove);
 window.addEventListener("pointerup",onUp);
 window.addEventListener("pointercancel",onUp);

 function resize(){
  const w=Math.max(1,el.clientWidth||340),h=Math.max(1,el.clientHeight||300);
  camera.aspect=w/h;
  camera.updateProjectionMatrix();
  renderer.setSize(w,h,false);
 }
 resize();
 const ro=new ResizeObserver(resize);
 ro.observe(el);

 const u=person.userData;
 const clock=new THREE.Clock();
 const isCalm=c.id==="vance"||c.id==="harrison"||c.id==="alan";
 const isEnergetic=c.id==="ryan"||c.id==="sophie"||c.id==="lucas";
 let elapsed=0,alive=true,rafId=0;

 (function loop(){
  if(!alive)return;
  rafId=requestAnimationFrame(loop);
  if(!el.isConnected){stopPresent();return}
  const dt=Math.min(0.05,clock.getDelta());
  elapsed+=dt;
  const t=elapsed;

  if(!dragActive){
   const idleYaw=Math.sin(t*(isCalm?.42:.62))*0.09;
   targetYaw=THREE.MathUtils.damp(targetYaw,idleYaw,2.4,dt);
  }
  currentYaw=THREE.MathUtils.damp(currentYaw,targetYaw,8.5,dt);
  person.rotation.y=currentYaw;

  const breath=Math.sin(t*(isEnergetic?2.4:1.85));
  u.hips.position.y=0.94+breath*0.009+(isEnergetic?Math.abs(Math.sin(t*2.4))*0.006:0);
  u.hips.rotation.z=Math.sin(t*0.72)*0.020;
  u.hips.rotation.x=Math.sin(t*0.95)*0.014;

  u.legs.L.hip.rotation.x=0.02;u.legs.R.hip.rotation.x=-0.02;
  u.legs.L.knee.rotation.x=0.03;u.legs.R.knee.rotation.x=0.03;

  const nodWave=Math.sin(t*1.45)*0.042+Math.sin(t*0.62)*0.028;
  u.head.rotation.x=-0.02+nodWave+(greetTimer>0?Math.sin(greetTimer*Math.PI*2.2)*0.08:0);
  u.head.rotation.y=Math.sin(t*0.85)*0.11-currentYaw*0.28;
  u.head.rotation.z=Math.sin(t*0.68+0.7)*0.042;

  if(greetTimer>0){
   greetTimer=Math.max(0,greetTimer-dt);
   const env=Math.sin(Math.min(1,greetTimer/1.35)*Math.PI);
   const waveOsc=Math.sin(t*11.5)*0.22;
   u.arms.R.sh.rotation.x=-0.45-env*1.65;
   u.arms.R.sh.rotation.z=0.18+env*(0.52+waveOsc);
   u.arms.R.el.rotation.x=-0.35-env*0.85;
   u.arms.L.sh.rotation.x=-0.22+Math.sin(t*1.2)*0.06;
   u.arms.L.sh.rotation.z=-0.16;
   u.arms.L.el.rotation.x=-0.42+Math.sin(t*1.4)*0.08;
  }else{
   const gestCycle=Math.sin(t*(isCalm?0.85:1.25));
   const gestR=Math.max(0,gestCycle);
   const gestL=Math.max(0,-gestCycle);
   u.arms.R.sh.rotation.x=-0.16-gestR*(isCalm?0.36:0.52)+Math.sin(t*2.1)*0.04;
   u.arms.R.sh.rotation.z=0.16+gestR*0.14;
   u.arms.R.el.rotation.x=-0.34-gestR*(isCalm?0.58:0.74)+Math.sin(t*2.6)*0.07;

   u.arms.L.sh.rotation.x=-0.14-gestL*(isCalm?0.28:0.44)+Math.cos(t*1.9)*0.04;
   u.arms.L.sh.rotation.z=-0.16-gestL*0.12;
   u.arms.L.el.rotation.x=-0.32-gestL*(isCalm?0.52:0.66)+Math.cos(t*2.3)*0.06;
  }

  renderer.render(scene,camera);
 })();

 presenter={
  stop(){
   if(!alive)return;
   alive=false;
   cancelAnimationFrame(rafId);
   ro.disconnect();
   dom.removeEventListener("pointerdown",onDown);
   window.removeEventListener("pointermove",onMove);
   window.removeEventListener("pointerup",onUp);
   window.removeEventListener("pointercancel",onUp);
   scene.traverse(o=>{
    if(o.geometry)o.geometry.dispose();
    if(o.material){
     if(Array.isArray(o.material))o.material.forEach(m=>{if(m.map)m.map.dispose();m.dispose()});
     else{if(o.material.map)o.material.map.dispose();o.material.dispose()}
    }
   });
   renderer.dispose();
   if(dom&&dom.parentNode)dom.remove();
  }
 };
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

window.OneCorp3D={initOffice,present,stopPresent,openCinema,closeCinema,LOOK};
})();
