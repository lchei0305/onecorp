"use strict";
/* OneCorp 3D office — Three.js. 3D colleagues, wide desk spacing, dim warm evening light.
   11 colleagues seated working, occasional aisle walk, tap -> presentation scene. */
(function(){
const LOOK={
 claire:{skin:0xf6d5b8,hair:0xf0c972,style:"waves",top:0x1d345c,bottom:0x1a2d4f,female:1,pearls:1,tote:0x1b1e24,watch:1,lips:0xd07b6e,eye:0x5a3d28},
 marcus:{skin:0xf0c8a3,hair:0x32231a,style:"short",top:0x354354,bottom:0x2b3645,watch:1,lips:0xa86e5e,eye:0x2b2019},
 evelyn:{skin:0xf6d6ba,hair:0x1b1d24,style:"bob",top:0x145e46,bottom:0x1c232d,skirt:1,glasses:"cat",female:1,tote:0x22262e,watch:1,lips:0xc44c50,eye:0x281c16},
 alan:{skin:0xe8ba92,hair:0x3c291c,style:"short",top:0x436355,bottom:0x2c333b,glasses:"round",watch:1,lips:0x9e6658,eye:0x3a2a1e},
 vance:{skin:0xf0d2b6,hair:0xdbe0e6,style:"grey",top:0x582330,bottom:0x2f3640,beard:1,mandarin:1,lips:0xa86e60,eye:0x3b4d5a},
 nathan:{skin:0xf3ceaf,hair:0x1b1e24,style:"short",top:0x1c5363,bottom:0x1c2b42,watch:1,lips:0xaa6d5e,eye:0x221a16},
 lucas:{skin:0xf2caa8,hair:0x593722,style:"messy",top:0x6e322a,bottom:0x232830,casual:1,lips:0xb07060,eye:0x4c301d},
 victoria:{skin:0xdca279,hair:0x2b1d15,style:"pony",top:0x6d2f52,bottom:0x262b35,skirt:1,freckle:1,female:1,tote:0x2a1f24,watch:1,lips:0xbe6258,eye:0x563720},
 harrison:{skin:0xefccb0,hair:0xd8dee4,style:"grey",top:0x1e4738,bottom:0x30363f,glasses:"rect",watch:1,lips:0xa06a5d,eye:0x2d3640},
 sophie:{skin:0xf9e2cc,hair:0xc87d3e,style:"olsen",top:0xb55945,bottom:0x232832,skirt:1,scarf:0xf2ad8e,female:1,watch:1,lips:0xce6a70,eye:0x587646},
 ryan:{skin:0xdfa679,hair:0x1b1e23,style:"sport",top:0x22559c,bottom:0x2a3038,sport:1,watch:1,lips:0x9f6456,eye:0x241912}};
const SEATS=[ // desks farther apart: Claire centre back, columns/rows pushed out
 ["claire",0,-4.35],
 ["marcus",-2.82,-2.75],["nathan",2.82,-2.75],
 ["evelyn",-2.82,-0.55],["lucas",2.82,-0.55],
 ["alan",-2.82,1.65],["victoria",2.82,1.65],
 ["vance",-2.82,3.85],["harrison",2.82,3.85],
 ["sophie",-2.82,6.0],["ryan",2.82,6.0]];
const mat=(c,r=.54,flat=false,m=0)=>new THREE.MeshStandardMaterial({color:c,roughness:r,metalness:m,flatShading:flat});
function box(w,h,d,c,x=0,y=0,z=0,r=.52,flat=false){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat(c,r,flat));m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;return m}
function cyl(rt,rb,h,c,x=0,y=0,z=0,seg=18,flat=false,r=.52){const m=new THREE.Mesh(new THREE.CylinderGeometry(rt,rb,h,seg),mat(c,r,flat));m.position.set(x,y,z);m.castShadow=true;return m}
function sph(r,c,x=0,y=0,z=0,sx=1,sy=1,sz=1,flat=false,rough=.48){const m=new THREE.Mesh(new THREE.SphereGeometry(r,flat?10:30,flat?8:24),mat(c,rough,flat));m.position.set(x,y,z);m.scale.set(sx,sy,sz);m.castShadow=true;return m}
/* tailored low-poly tapered limb hanging from group origin: crisp stylized facets + smooth anatomical silhouette */
function limb(rt,rb,len,c,flat=true,rough=.56){
 const g=new THREE.Group();
 const shaft=cyl(rt,rb,len,c,0,-len/2,0,flat?8:16,flat,rough);g.add(shaft);
 g.add(sph(rt*1.02,c,0,0,0,1,.88,1,flat,rough));
 g.add(sph(rb*1.02,c,0,-len,0,1,.88,1,flat,rough));
 return g}
/* lathe profile helper: pts = [[radius,y],...] bottom->top */
function lathe(pts,c,seg=12,tex,flat=true,rough=.58){
 const v=pts.map(p=>new THREE.Vector2(Math.max(p[0],.001),p[1]));
 const m=new THREE.Mesh(new THREE.LatheGeometry(v,seg,Math.PI,Math.PI*2),
   tex?new THREE.MeshStandardMaterial({map:tex,roughness:rough,flatShading:flat}):mat(c,rough,flat));
 m.castShadow=true;m.receiveShadow=true;return m}
const hexC=c=>"#"+c.toString(16).padStart(6,"0");
function shade(c,f){const r=Math.min(255,((c>>16)&255)*f),g=Math.min(255,((c>>8)&255)*f),
 b=Math.min(255,(c&255)*f);return `rgb(${r|0},${g|0},${b|0})`}
function canvasTex(w,h,draw){const cv=document.createElement("canvas");cv.width=w;cv.height=h;
 draw(cv.getContext("2d"),w,h);const t=new THREE.CanvasTexture(cv);
 t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;return t}
/* 11 distinct smooth clean stylized game-character facial archetypes */
const FACE={
 claire:  {fw:.81,fh:1.12,jawW:.63,chinY:-.214,eyeW:1.08,eyeH:1.14,tilt:.07,browArch:1.12,browThick:.78,browTilt:.04,lipW:.98,lipFull:1.08,smile:1.15,blush:.44,noseW:.78,noseL:1.00,wing:.95,aegyo:.75},
 evelyn:  {fw:.79,fh:1.14,jawW:.60,chinY:-.216,eyeW:1.10,eyeH:1.02,tilt:.15,browArch:1.22,browThick:.80,browTilt:.10,lipW:.94,lipFull:.98,smile:.55,blush:.32,noseW:.76,noseL:1.06,wing:1.30,aegyo:.5},
 victoria:{fw:.83,fh:1.11,jawW:.67,chinY:-.208,eyeW:1.05,eyeH:1.20,tilt:.04,browArch:.94,browThick:.84,browTilt:.02,lipW:1.02,lipFull:1.12,smile:1.28,blush:.50,noseW:.80,noseL:.95,freckle:1,wing:.85,aegyo:.85},
 sophie:  {fw:.83,fh:1.10,jawW:.63,chinY:-.208,eyeW:1.08,eyeH:1.18,tilt:.04,browArch:1.06,browThick:.82,browTilt:.04,lipW:1.02,lipFull:1.16,smile:1.34,blush:.52,noseW:.74,noseL:.94,wing:.65,aegyo:.80,hazelRing:1},
 marcus:  {fw:.89,fh:1.14,jawW:.79,chinY:-.218,eyeW:1.02,eyeH:.96,tilt:.05,browArch:.58,browThick:1.18,browTilt:.06,lipW:.95,lipFull:.82,smile:.60,blush:.12,noseW:.90,noseL:1.06},
 alan:    {fw:.85,fh:1.15,jawW:.72,chinY:-.218,eyeW:.98,eyeH:1.02,tilt:-.02,browArch:.88,browThick:1.00,browTilt:-.02,lipW:.92,lipFull:.84,smile:.92,blush:.14,noseW:.86,noseL:1.04},
 vance:   {fw:.88,fh:1.15,jawW:.78,chinY:-.216,eyeW:.96,eyeH:.92,tilt:-.02,browArch:.78,browThick:1.24,browTilt:.04,lipW:.90,lipFull:.80,smile:.62,blush:.12,noseW:.94,noseL:1.08,age:1},
 nathan:  {fw:.84,fh:1.14,jawW:.70,chinY:-.216,eyeW:1.06,eyeH:1.04,tilt:.09,browArch:.84,browThick:1.06,browTilt:.09,lipW:.94,lipFull:.86,smile:.96,blush:.16,noseW:.84,noseL:1.04},
 lucas:   {fw:.86,fh:1.12,jawW:.72,chinY:-.210,eyeW:1.08,eyeH:1.12,tilt:.03,browArch:1.02,browThick:.98,browTilt:.04,lipW:1.00,lipFull:.92,smile:1.18,blush:.20,noseW:.86,noseL:1.02},
 harrison:{fw:.90,fh:1.15,jawW:.79,chinY:-.218,eyeW:.96,eyeH:.94,tilt:.01,browArch:.64,browThick:1.12,browTilt:.02,lipW:.92,lipFull:.80,smile:.58,blush:.12,noseW:.92,noseL:1.06,age:1},
 ryan:    {fw:.91,fh:1.13,jawW:.82,chinY:-.214,eyeW:1.02,eyeH:1.02,tilt:.06,browArch:.54,browThick:1.24,browTilt:.08,lipW:1.02,lipFull:.88,smile:1.28,blush:.16,noseW:.94,noseL:1.04,teeth:1}};
function faceTexture(id,L){const F=FACE[id]||{};return canvasTex(1024,1024,g=>{
 g.clearRect(0,0,1024,1024);
 g.scale(1024/768,1024/768);
 const CX=384;
 const soft=(x,y,rx,ry,col)=>{const gr=g.createRadialGradient(x,y,2,x,y,rx);
   gr.addColorStop(0,col);gr.addColorStop(1,"rgba(0,0,0,0)");g.fillStyle=gr;
   g.save();g.translate(x,y);g.scale(1,ry/rx);g.translate(-x,-y);
   g.beginPath();g.arc(x,y,rx,0,7);g.fill();g.restore()};
 /* smooth sunlit studio portrait skin shading */
 soft(CX,215,195,112,"rgba(255,250,242,.24)");
 [-1,1].forEach(sd=>{
   soft(CX+sd*178,530,98,66,`rgba(238,136,118,${.20*(F.blush||.15)})`);
   soft(CX+sd*156,492,66,34,"rgba(255,248,240,.18)");
   soft(CX+sd*140,436,74,42,"rgba(138,88,68,.10)");
   soft(CX+sd*232,636,74,102,"rgba(128,78,58,.11)");
 });
 soft(CX,738,128,34,"rgba(130,80,58,.13)");
 const browColor=shade((L.style==="hat"||L.style==="grey")?0x948c7e:L.hair,L.style==="waves"?.52:.82);
 [-1,1].forEach(sd=>{
   const cx=CX+sd*142,cy=436;
   const ew=(L.female?70:60)*(F.eyeW||1),eh=(L.female?46:34)*(F.eyeH||1);
   const tiltY=-(F.tilt||0)*28;
   const innerX=cx-sd*ew,outerX=cx+sd*ew;
   const innerY=cy-tiltY*.32,outerY=cy+tiltY;
   /* clean smooth arched eyebrows */
   const by=cy-(L.female?82:74),bThick=(L.female?9.2:12.6)*(F.browThick||1);
   const bInX=cx-sd*(ew*.96),bOutX=cx+sd*(ew*1.08);
   const bArchX=cx+sd*(ew*0.28);
   const bInY=by+4*(F.browTilt||0)*4,bArchY=by-15*(F.browArch||1),bOutY=by-4-(F.browTilt||0)*15;
   g.fillStyle=browColor;
   g.beginPath();
   g.moveTo(bInX,bInY+bThick*.38);
   g.quadraticCurveTo(bArchX,bArchY-bThick*.55,bOutX,bOutY);
   g.quadraticCurveTo(bArchX,bArchY+bThick*.55,bInX,bInY+bThick*.92);
   g.quadraticCurveTo(bInX-sd*4,bInY+bThick*.62,bInX,bInY+bThick*.38);
   g.closePath();g.fill();
   if(L.female){
     soft(cx+sd*ew*.12,cy-eh*.84,ew*1.04,eh*.80,"rgba(170,104,88,.14)");
   }
   /* luminous stylized 3D game-character eyes: pure sclera, rich warm iris gradient, bright twin catchlights */
   g.save();g.beginPath();
   g.moveTo(innerX,innerY);
   g.bezierCurveTo(cx-sd*ew*.36,cy-eh*1.32,cx+sd*ew*.44,cy-eh*1.28+tiltY*.55,outerX,outerY);
   g.bezierCurveTo(cx+sd*ew*.38,cy+eh*.94+tiltY*.35,cx-sd*ew*.36,cy+eh*.96,innerX,innerY);
   g.closePath();g.clip();
   g.fillStyle="#fdfbf8";g.fillRect(cx-ew-10,cy-eh*1.7,ew*2+20,eh*3.4);
   soft(innerX+sd*6,innerY+2,11,8,"rgba(224,150,138,.28)");
   const topSh=g.createLinearGradient(cx,cy-eh*1.2,cx,cy-eh*.05);
   topSh.addColorStop(0,"rgba(62,42,38,.22)");topSh.addColorStop(1,"rgba(62,42,38,0)");
   g.fillStyle=topSh;g.fillRect(cx-ew-10,cy-eh*1.4,ew*2+20,eh*1.4);
   const irR=eh*(L.female?1.03:1.06),irY=cy-1;
   const eyeCol=L.eye||0x2b1e16;
   const ig=g.createRadialGradient(cx,irY+irR*.16,irR*.10,cx,irY,irR);
   ig.addColorStop(0,shade(eyeCol,2.15));
   ig.addColorStop(.52,hexC(eyeCol));
   ig.addColorStop(.82,shade(eyeCol,.52));
   ig.addColorStop(1,"#100a08");
   g.fillStyle=ig;g.beginPath();g.arc(cx,irY,irR,0,7);g.fill();
   soft(cx,irY+irR*.44,irR*.54,irR*.32,shade(eyeCol,2.4).replace("rgb","rgba").replace(")",",.46)"));
   if(F.hazelRing){soft(cx,irY,irR*.64,irR*.64,"rgba(218,168,84,.46)")}
   g.fillStyle="#0b0706";g.beginPath();g.arc(cx,irY,irR*.44,0,7);g.fill();
   g.fillStyle="rgba(255,255,255,.98)";
   g.beginPath();g.arc(cx-irR*.30,irY-irR*.30,irR*.25,0,7);g.fill();
   g.fillStyle="rgba(255,255,255,.76)";
   g.beginPath();g.arc(cx+irR*.28,irY+irR*.28,irR*.12,0,7);g.fill();
   g.restore();
   /* smooth clean upper lash line */
   g.strokeStyle="#1a120d";g.lineWidth=L.female?8.2:5.6;g.lineCap="round";
   g.beginPath();
   g.moveTo(innerX,innerY);
   g.bezierCurveTo(cx-sd*ew*.36,cy-eh*1.32,cx+sd*ew*.44,cy-eh*1.28+tiltY*.55,outerX,outerY);
   if(L.female&&F.wing){g.quadraticCurveTo(outerX+sd*(8*F.wing),outerY-4*F.wing,outerX+sd*(14*F.wing),outerY-9*F.wing)}
   g.stroke();
   if(L.female){
     g.lineWidth=2.6;
     for(let i=0;i<3;i++){
       const lx=outerX-sd*(4+i*11),ly=outerY-2-i*4;
       g.beginPath();g.moveTo(lx,ly);g.lineTo(lx+sd*(8-i),ly-9);g.stroke();
     }
   }
   if(F.aegyo){
     soft(cx,cy+eh*1.12,ew*.62,eh*.30,`rgba(255,244,234,${.22*F.aegyo})`);
   }
   g.strokeStyle="rgba(88,58,46,.28)";g.lineWidth=2.2;
   g.beginPath();
   g.moveTo(innerX+sd*ew*.20,innerY+eh*.54);
   g.quadraticCurveTo(cx,cy+eh*.98,outerX-sd*ew*.08,outerY+eh*.22);g.stroke();
   g.strokeStyle="rgba(105,66,48,.38)";g.lineWidth=2.2;
   g.beginPath();
   g.moveTo(innerX+sd*ew*.12,cy-eh*1.15);
   g.quadraticCurveTo(cx,cy-eh*1.72,outerX-sd*ew*.06,outerY-eh*.94);g.stroke();
   if(F.age){
     g.strokeStyle="rgba(118,74,54,.24)";g.lineWidth=2.0;
     g.beginPath();g.moveTo(outerX+sd*7,outerY+2);g.lineTo(outerX+sd*22,outerY-3);g.stroke();
     g.beginPath();g.moveTo(outerX+sd*9,outerY+11);g.lineTo(outerX+sd*21,outerY+13);g.stroke();
   }
 });
 /* smooth soft sculpted nose highlights */
 const nw=13.5*(F.noseW||1);
 [-1,1].forEach(sd=>{
   soft(CX+sd*(nw*1.15),488,15,72,"rgba(128,76,52,.18)");
   g.fillStyle="rgba(105,60,42,.28)";
   g.beginPath();g.ellipse(CX+sd*(nw*.75),582,5.8,2.9,sd*.22,0,7);g.fill();
 });
 soft(CX,496,11,68,"rgba(255,252,246,.42)");
 soft(CX,562,18,15,"rgba(255,252,246,.46)");
 soft(CX,582,nw*1.45,11,"rgba(122,72,50,.18)");
 /* clean natural confident smile */
 const lw=(L.female?45:46)*(F.lipW||1),ly=686;
 const full=(L.female?1.08:.72)*(F.lipFull||1);
 const lift=(F.smile||.85)*11;
 const lipBase=L.lips||(L.female?0xc97068:0xa2685a);
 g.fillStyle=shade(lipBase,.88);g.beginPath();
 g.moveTo(CX-lw,ly-lift*.68);
 g.quadraticCurveTo(CX-lw*.44,ly-16*full,CX-8,ly-9*full);
 g.quadraticCurveTo(CX,ly-5*full,CX+8,ly-9*full);
 g.quadraticCurveTo(CX+lw*.44,ly-16*full,CX+lw,ly-lift*.68);
 g.quadraticCurveTo(CX,ly+5,CX-lw,ly-lift*.68);g.closePath();g.fill();
 if(F.teeth){
   g.fillStyle="rgba(252,250,246,.92)";g.beginPath();
   g.moveTo(CX-lw*.66,ly-lift*.32);
   g.quadraticCurveTo(CX,ly+7,CX+lw*.66,ly-lift*.32);
   g.quadraticCurveTo(CX,ly+14,CX-lw*.66,ly-lift*.32);g.closePath();g.fill();
 }
 g.fillStyle=hexC(lipBase);g.beginPath();
 g.moveTo(CX-lw*.94,ly-lift*.62);
 g.quadraticCurveTo(CX,ly+(L.female?27:19)*full+(F.teeth?6:0),CX+lw*.94,ly-lift*.62);
 g.quadraticCurveTo(CX,ly+(F.teeth?9:4),CX-lw*.94,ly-lift*.62);g.closePath();g.fill();
 if(L.female){
   soft(CX,ly+11*full,lw*.38,6,"rgba(255,242,238,.52)");
 }else{
   soft(CX,ly+8*full,lw*.36,5,"rgba(255,236,226,.28)");
 }
 g.strokeStyle="rgba(88,46,42,.42)";g.lineWidth=2.2;g.lineCap="round";
 g.beginPath();g.moveTo(CX-lw*.96,ly-lift*.66);
 g.quadraticCurveTo(CX,ly+(F.teeth?3:4),CX+lw*.96,ly-lift*.66);g.stroke();
 soft(CX,ly+26*full,lw*.52,8,"rgba(128,76,54,.15)");
 if(F.freckle){
   g.fillStyle="rgba(128,74,44,.38)";
   const pts=[[-154,522],[-130,528],[-106,518],[-82,532],[-54,524],[-24,530],
              [24,530],[54,524],[82,532],[106,518],[130,528],[154,522],
              [-140,546],[-98,548],[-66,542],[66,542],[98,548],[140,546]];
   pts.forEach(([dx,y],i)=>{g.beginPath();g.arc(CX+dx,y,2.2+(i%2)*.7,0,7);g.fill()});
 }
})}
function hairTexture(L){return canvasTex(256,256,g=>{
 g.fillStyle=hexC(L.hair);g.fillRect(0,0,256,256);
 for(let i=0;i<140;i++){const x=(i*47)%256;
  g.strokeStyle=shade(L.hair,i%3? .72:1.24);g.globalAlpha=.28;g.lineWidth=1.8+(i%3);
  g.beginPath();g.moveTo(x,-6);
  g.bezierCurveTo(x+14,70,x-14,160,x+8,262);g.stroke()}
 g.globalAlpha=1})}
function clothTexture(id,L){return canvasTex(512,512,g=>{
 g.fillStyle=hexC(L.top);g.fillRect(0,0,512,512);
 /* subtle crisp low-poly textile shading bands */
 for(let i=0;i<12;i++){
  g.fillStyle=i%2?"rgba(255,255,255,.045)":"rgba(0,0,0,.06)";
  g.beginPath();g.moveTo(i*44,0);g.lineTo((i+1)*44,0);g.lineTo(i*44+22,512);g.closePath();g.fill();
 }
 const cx=256;
 if(L.female){
  /* crisp white silk V-neck blouse + tailored notched blazer lapels */
  g.fillStyle=id==="evelyn"?"#171b22":"#f7f8fa";
  g.beginPath();g.moveTo(cx-68,14);g.lineTo(cx+68,14);g.lineTo(cx+26,272);g.lineTo(cx-26,272);g.closePath();g.fill();
  g.strokeStyle="rgba(160,172,190,.42)";g.lineWidth=3;
  g.beginPath();g.moveTo(cx,65);g.lineTo(cx,270);g.stroke();
  /* crisp structured blazer lapels */
  g.fillStyle=shade(L.top,1.16);
  g.beginPath();g.moveTo(cx-76,10);g.lineTo(cx-44,10);g.lineTo(cx-12,265);g.lineTo(cx-60,210);g.lineTo(cx-48,148);g.lineTo(cx-86,128);g.closePath();g.fill();
  g.beginPath();g.moveTo(cx+76,10);g.lineTo(cx+44,10);g.lineTo(cx+12,265);g.lineTo(cx+60,210);g.lineTo(cx+48,148);g.lineTo(cx+86,128);g.closePath();g.fill();
  g.strokeStyle=shade(L.top,.52);g.lineWidth=5;
  g.beginPath();g.moveTo(cx-76,10);g.lineTo(cx-12,265);g.lineTo(cx+12,265);g.lineTo(cx+76,10);g.stroke();
  /* pocket flaps + tailored buttons */
  g.fillStyle=shade(L.top,.62);
  g.beginPath();g.arc(cx+10,295,8.5,0,7);g.fill();
  g.beginPath();g.arc(cx+10,362,8.5,0,7);g.fill();
  g.strokeStyle=shade(L.top,.55);g.lineWidth=4;
  g.strokeRect(cx-118,358,64,18);
  g.strokeRect(cx+54,358,64,18);
 }
 else if(L.mandarin){
  g.strokeStyle="#e0bb68";g.lineWidth=10;
  g.beginPath();g.moveTo(cx,14);g.lineTo(cx,512);g.stroke();
  g.strokeRect(cx-64,12,128,28);
  g.fillStyle="#e0bb68";g.fillRect(cx+58,158,54,10);
 }
 else if(L.sport){
  g.fillStyle="#f4f7fb";g.beginPath();g.moveTo(cx-52,14);g.lineTo(cx+52,14);g.lineTo(cx,198);g.closePath();g.fill();
  g.strokeStyle="#162a4a";g.lineWidth=9;
  g.beginPath();g.moveTo(cx,194);g.lineTo(cx,512);g.stroke();
 }
 else if(L.casual){
  g.fillStyle="#2b3038";g.beginPath();g.moveTo(cx-58,14);g.lineTo(cx+58,14);g.lineTo(cx,225);g.closePath();g.fill();
  g.strokeStyle=shade(L.top,.58);g.lineWidth=13;
  g.beginPath();g.moveTo(cx-58,12);g.lineTo(cx,225);g.lineTo(cx+58,12);g.stroke();
 }
 else{g.fillStyle="#f6f8fb";g.beginPath();g.moveTo(cx-52,14);g.lineTo(cx+52,14);
  g.lineTo(cx,196);g.closePath();g.fill();
  const tie={marcus:"#7a2436",alan:"#6c7a3e",nathan:"#165b69",
   harrison:"#5a738a"}[id]||"#455264";
  g.fillStyle=tie;g.beginPath();g.moveTo(cx-13,34);g.lineTo(cx+13,34);
  g.lineTo(cx+17,194);g.lineTo(cx,228);g.lineTo(cx-17,194);g.closePath();g.fill();
  g.fillStyle=shade(L.top,1.14);
  g.beginPath();g.moveTo(cx-62,12);g.lineTo(cx-14,162);g.lineTo(cx-52,132);g.closePath();g.fill();
  g.beginPath();g.moveTo(cx+62,12);g.lineTo(cx+14,162);g.lineTo(cx+52,132);g.closePath();g.fill();
  g.strokeStyle=shade(L.top,.55);g.lineWidth=6;
  g.beginPath();g.moveTo(cx-54,12);g.lineTo(cx-14,160);g.stroke();
  g.beginPath();g.moveTo(cx+54,12);g.lineTo(cx+14,160);g.stroke()}
 if(!L.female&&!L.mandarin&&!L.sport){
  g.fillStyle=shade(L.top,.48);
  [255,320,385].forEach(y=>{g.beginPath();g.arc(cx,y,7.5,0,7);g.fill()});
  g.strokeStyle="rgba(0,0,0,.22)";g.lineWidth=3;
  g.beginPath();g.moveTo(cx,218);g.lineTo(cx,512);g.stroke();
  g.strokeRect(cx+68,308,60,18)}
 })}
function skirtTexture(L){return canvasTex(256,256,g=>{
 g.fillStyle=hexC(L.bottom||0x20252e);g.fillRect(0,0,256,256);
 for(let i=0;i<16;i++){g.strokeStyle=i%2?"rgba(255,255,255,.055)":"rgba(0,0,0,.28)";
  g.lineWidth=4;g.beginPath();g.moveTo(i*16+8,0);g.lineTo(i*16+4,256);g.stroke()}})}
function strand(pts,r,c,flat=true){const curve=new THREE.CatmullRomCurve3(
 pts.map(p=>new THREE.Vector3(...p)));
 const m=new THREE.Mesh(new THREE.TubeGeometry(curve,16,r,flat?6:10),mat(c,.48,flat));
 m.castShadow=true;return m}
function signTexture(){
 const cv=document.createElement("canvas");cv.width=1024;cv.height=192;const g=cv.getContext("2d");
 g.fillStyle="#120d07";g.fillRect(0,0,1024,192);
 g.font="900 118px sans-serif";g.textAlign="center";
 g.strokeStyle="#7ee83a";g.lineWidth=7;g.strokeRect(14,14,996,164);
 g.shadowColor="#7ee83a";g.shadowBlur=26;g.fillStyle="#eaffd8";g.fillText("OneCorp",512,132);
 const t=new THREE.CanvasTexture(cv);t.colorSpace=THREE.SRGBColorSpace;return t}

/* ---- 3D colleagues: Low-poly 3D game characters with smooth clean faces & realistic proportions ---- */
function buildPerson(id){
 const L=LOOK[id],root=new THREE.Group(),hips=new THREE.Group();root.add(hips);
 /* 1. Realistic tailored torso silhouette (slender hourglass blazer for women, athletic tailored suit for men) */
 const prof=L.female
  ?[[.001,-.07],[.152,-.06],[.136,.08],[.106,.24],[.102,.32],[.148,.46],[.168,.57],[.124,.65],[.056,.69]]
  :[[.001,-.07],[.176,-.06],[.168,.12],[.160,.31],[.198,.48],[.214,.59],[.156,.67],[.066,.70]];
 const torso=lathe(prof,L.top,12,clothTexture(id,L),true,.56);torso.scale.z=.70;hips.add(torso);
 /* Tailored structured blazer hem flare + shoulder line */
 const blazerHem=lathe(
  L.female?[[.162,-.11],[.152,-.02],[.114,.16]]:[[.182,-.10],[.174,-.01],[.166,.16]],
  L.top,12,null,true,.56);
 blazerHem.scale.z=.72;hips.add(blazerHem);
 hips.add(sph(L.female?.164:.188,L.top,0,.60,0,1.06,.44,.68,true,.56));
 /* Crisp white V-collar rim peeking at neckline for tailored females */
 if(L.female&&id!=="evelyn"){
  const vNeck=lathe([[.058,.64],[.078,.68],[.056,.71]],0xf8f9fb,10,null,true,.65);
  vNeck.scale.z=.74;hips.add(vNeck);
 }
 /* Real 3D pearl necklace (like reference image for Claire) */
 if(L.pearls){
  const pearlMat=new THREE.MeshStandardMaterial({color:0xfbf8f2,roughness:.18,metalness:.14});
  for(let i=0;i<11;i++){
   const ang=-Math.PI*.44+i*(Math.PI*.88/10);
   const px=Math.sin(ang)*.074,pz=Math.cos(ang)*.064+.018,py=.675-Math.cos(ang)*.032;
   const bead=new THREE.Mesh(new THREE.SphereGeometry(.0115,10,8),pearlMat);
   bead.position.set(px,py,pz);hips.add(bead);
  }
 }
 if(L.skirt){
  const sk=lathe([[.174,-.42],[.188,-.24],[.172,-.08],[.150,.02]],L.bottom||0x20252e,12,skirtTexture(L),true,.60);
  sk.scale.z=.74;hips.add(sk);
 }
 if(L.scarf){
  const sc=new THREE.Mesh(new THREE.TorusGeometry(.118,.028,8,14),mat(L.scarf,.60,true));
  sc.position.y=.65;sc.rotation.x=Math.PI/2.25;sc.castShadow=true;hips.add(sc);
  const tail=box(.078,.24,.026,L.scarf,.085,.44,.14,.60,true);tail.rotation.z=.08;hips.add(tail);
 }

 /* 2. Smooth clean sculpted face with realistic head-to-body ratio (~7.5 heads tall!) */
 const F=FACE[id]||{fw:.86,fh:1.13,jawW:.74,chinY:-.214,noseW:1,noseL:1};
 const head=new THREE.Group();head.position.y=.845;head.scale.setScalar(L.female?.492:.482);hips.add(head);
 hips.add(cyl(.036,.046,.17,L.skin,0,.735,0,18,false,.46));
 head.add(cyl(.044,.054,.13,L.skin,0,-.192,0,18,false,.46));
 head.add(sph(.225,L.skin,0,0,0,F.fw,F.fh,.98,false,.46));
 head.add(sph(.140,L.skin,0,-.138,.018,F.jawW,.88,.84,false,.46));
 head.add(sph(.052,L.skin,0,F.chinY,.058,F.jawW*.95,.54,.72,false,.46));
 [-1,1].forEach(sd=>{
  head.add(sph(.029,L.skin,sd*(.222*F.fw),-.005,-.012,.38,.78,.52,false,.46));
  if(L.pearls){
   const stud=new THREE.Mesh(new THREE.SphereGeometry(.014,10,8),
    new THREE.MeshStandardMaterial({color:0xfbf8f2,roughness:.18,metalness:.14}));
   stud.position.set(sd*(.228*F.fw),-.038,.006);head.add(stud);
  }
 });
 /* curved smooth clean face shell (1024x1024) */
 const face=new THREE.Mesh(
   new THREE.SphereGeometry(.229,48,34,Math.PI/2-.84,1.68,.56,1.56),
   new THREE.MeshStandardMaterial({map:faceTexture(id,L),transparent:true,
     roughness:.44,polygonOffset:true,polygonOffsetFactor:-2,depthWrite:false}));
 face.scale.set(F.fw,F.fh,.98);face.renderOrder=3;head.add(face);
 /* Subtle skin-toned upper eyelids for natural live blinking animation */
 const blinkMat=mat(L.skin,.46,false);
 const blinkL=new THREE.Mesh(new THREE.SphereGeometry(.052,14,10,0,Math.PI*2,0,Math.PI*.55),blinkMat);
 const blinkR=blinkL.clone();
 blinkL.position.set(-.076*(F.fw/.81),.024,.198);blinkL.scale.set(1.05,.04,.55);blinkL.visible=false;
 blinkR.position.set(.076*(F.fw/.81),.024,.198);blinkR.scale.set(1.05,.04,.55);blinkR.visible=false;
 head.add(blinkL,blinkR);
 /* refined smooth sculpted nose */
 const nw=F.noseW||1,nl=F.noseL||1;
 const bridge=cyl(.0082*nw,.013*nw,.082*nl,L.skin,0,-.006,.228,16,false,.46);
 bridge.rotation.x=-.24;bridge.scale.z=1.18;head.add(bridge);
 head.add(sph(.0155,L.skin,0,-.042,.242,.80*nw,.74,.88,false,.46));
 [-1,1].forEach(sd=>{
   head.add(sph(.010,L.skin,sd*.014*nw,-.046,.227,.72,.62,.68,false,.46));
 });
 /* glasses */
 if(L.glasses){
   const gCol=L.glasses==="cat"?0x241e22:(L.glasses==="round"?0x4a3b2c:0x22262e);
   const gMat=mat(gCol,.28,false,.35);
   const ey=.034,ez=.244,ex=.062*(F.fw/.82);
   [-1,1].forEach(sd=>{
     const rad=L.glasses==="round"?.050:.052;
     const ring=new THREE.Mesh(new THREE.TorusGeometry(rad,.0038,8,28),gMat);
     ring.position.set(sd*ex,ey,ez);
     ring.scale.set(L.glasses==="rect"?1.10:1.04,L.glasses==="rect"?.76:(L.glasses==="cat"?.84:.96),1);
     if(L.glasses==="cat")ring.rotation.z=sd*.10;
     head.add(ring);
     head.add(box(.0055,.0055,.20,gCol,sd*(ex+.050),ey+.010,.148,.28));
   });
   head.add(box(.022,.0055,.0065,gCol,0,ey+.010,ez,.28));
 }
 /* Vance trimmed beard */
 if(L.beard){
   head.add(sph(.130,0xcbc2b0,0,-.176,.066,.88,.92,.72,true,.74));
   head.add(sph(.086,0xc5bba8,0,-.206,.098,.78,.68,.64,true,.74));
   const mo=new THREE.Mesh(new THREE.TorusGeometry(.036,.011,8,16,Math.PI),mat(0xd8d0be,.76,true));
   mo.position.set(0,-.072,.218);mo.rotation.z=Math.PI;mo.scale.set(1.10,.50,.78);head.add(mo);
 }

 /* 3. Stylized sculpted low-poly hair (faceted crisp highlights, lush silhouette like reference) */
 const hairTex=hairTexture(L);
 const hairMat=new THREE.MeshStandardMaterial({map:hairTex,color:0xe8e2da,roughness:.52,flatShading:true});
 const capGeo=new THREE.SphereGeometry(.242,16,12,0,Math.PI*2,0,Math.PI*.58);
 const cap=new THREE.Mesh(capGeo,hairMat);
 cap.scale.set(.98,1.12,1.04);cap.position.set(0,.042,-.028);cap.rotation.x=-.34;
 cap.castShadow=true;head.add(cap);
 const backHair=(len,rad)=>{const b=new THREE.Mesh(
   new THREE.CylinderGeometry(rad,rad*1.26,len,12),hairMat);
   b.position.set(0,-len/2+.08,-.14);b.scale.z=.64;b.castShadow=true;head.add(b)};
 const fringe=(sd,y=.20)=>{const f=sph(.096,L.hair,sd*.11,y,.13,1.22,.50,.68,true,.52);
   f.material=hairMat;f.rotation.z=sd*-.28;f.rotation.y=sd*.3;head.add(f)};
 if(L.style==="waves"){
   /* Voluminous glamorous side-parted golden waves (matching reference image!) */
   backHair(.64,.205);
   const crownSweep=sph(.135,L.hair,-.055,.205,.10,1.45,.66,.92,true,.48);
   crownSweep.material=hairMat;crownSweep.rotation.z=.22;head.add(crownSweep);
   const sideSweep=sph(.105,L.hair,.135,.185,.12,1.18,.54,.76,true,.48);
   sideSweep.material=hairMat;sideSweep.rotation.z=-.36;sideSweep.rotation.y=.28;head.add(sideSweep);
   [-1,1].forEach(sd=>{for(let i=0;i<4;i++){const x0=sd*(.168+i*.026),ph=i*1.45;
     head.add(strand([[x0,.18,.11-i*.03],[sd*(.255+Math.sin(ph)*.035),-.02,.105],
       [sd*(.205+Math.cos(ph)*.04),-.24,.13],[sd*(.268+Math.sin(ph+1)*.035),-.43,.095],
       [sd*.215,-.56,.06]],.038-i*.003,i%2?0xd9ae54:0xf5d484,true))}});
 }
 if(L.style==="bob"){backHair(.48,.205);fringe(-1,.175);fringe(1,.175);
   [-1,1].forEach(sd=>{const side=new THREE.Mesh(
     new THREE.CylinderGeometry(.064,.086,.50,10),hairMat);
     side.position.set(sd*.188,-.15,-.01);side.scale.z=.8;side.castShadow=true;head.add(side);
     head.add(sph(.068,L.hair,sd*.188,-.40,-.01,.95,.58,.82,true,.52));
     for(let i=0;i<3;i++)head.add(strand(
       [[sd*(.15+i*.042),.2,.1-i*.06],[sd*(.212+i*.02),-.08,.09-i*.05],
        [sd*(.192+i*.02),-.34,.05-i*.04]],.026,i%2?0x2c2019:0x17100c,true))})}
 if(L.style==="olsen"){backHair(.54,.20);
   [-1,1].forEach(sd=>{
     const bang=sph(.092,L.hair,sd*.115,.185,.125,1.15,.52,.70,true,.52);
     bang.material=hairMat;bang.rotation.z=sd*-.34;bang.rotation.y=sd*.32;head.add(bang);
     head.add(strand([[sd*.06,.22,.16],[sd*.175,.12,.165],[sd*.225,-.06,.13],[sd*.21,-.26,.10]],.028,0xc47e48,true));
     for(let i=0;i<3;i++){const x0=sd*(.172+i*.025),ph=i*1.3;
       head.add(strand([[x0,.16,.08-i*.035],[sd*(.245+Math.sin(ph)*.03),-.04,.09-i*.02],
         [sd*(.205+Math.cos(ph)*.035),-.24,.11-i*.02],[sd*(.24+Math.sin(ph+1)*.03),-.42,.07]],
         .032-i*.003,i%2?0x995632:0xc47d48,true))}
   })}
 if(L.style==="pony"){fringe(-1,.19);fringe(1,.19);
   for(let i=0;i<6;i++)head.add(sph(.060-i*.005,L.hair,
     .17+Math.sin(i*.9)*.028,.14-i*.122,-.1+i*.032,1,1.22,1,true,.52));
   head.add(sph(.048,0xc94f7c,.15,.2,-.13,1,1,1,true,.45));
   [-1,1].forEach(sd=>head.add(strand(
     [[sd*.17,.15,.07],[sd*.215,-.05,.05],[sd*.19,-.2,.03]],.028,L.hair,true)))}
 if(L.style==="messy"){for(let i=0;i<7;i++){const cone=new THREE.Mesh(
     new THREE.ConeGeometry(.050,.165,7),hairMat);
     cone.position.set(-.155+i*.052,.242,-.045+((i%2)*.065));
     cone.rotation.z=(i-3)*-.16;cone.rotation.x=-.15;cone.castShadow=true;head.add(cone)}
   [-1,1].forEach(sd=>head.add(box(.034,.13,.07,L.hair,sd*.204,.02,.05,.56,true)))}
 if(L.style==="grey"){[-1,1].forEach(sd=>{
   head.add(strand([[sd*.18,.16,-.04],[sd*.222,-.02,-.02],[sd*.208,-.18,0]],.044,L.hair,true))});
   const top=sph(.19,L.hair,0,.135,-.065,1,.62,1,true,.54);top.material=hairMat;head.add(top)}
 if(L.style==="short"||L.style==="sport"){
   const sweep=sph(.17,L.hair,id==="marcus"?.035:-.02,.158,.045,1.08,.55,.95,true,.52);
   sweep.material=hairMat;sweep.rotation.z=id==="marcus"?.14:-.08;head.add(sweep);
   [-1,1].forEach(sd=>head.add(box(.033,L.style==="sport"?.10:.145,.074,L.hair,sd*.204,.015,.05,.54,true)));
   if(id==="alan")[-1,1].forEach(sd=>head.add(sph(.044,0x9a8a76,sd*.2,.09,.03,.6,1,.8,true,.56)))}

 /* 4. Slender realistic low-poly arms, hands, wristwatch, tote bag & long tailored legs + stiletto heels/dress shoes */
 const arms={},legs={};
 let bagGroup=null;
 const shoeCol=L.sport?0x253b60:0x171a20;
 [-1,1].forEach(sd=>{
   const sh=new THREE.Group();sh.position.set(sd*(L.female?.205:.242),.565,0);hips.add(sh);
   sh.add(limb(L.female?.048:.058,L.female?.040:.048,.295,L.top,true,.56));
   const el=new THREE.Group();el.position.y=-.295;sh.add(el);
   el.add(limb(L.female?.040:.047,L.female?.031:.038,.255,L.top,true,.56));
   /* Subtle white shirt cuff + silver wristwatch on left wrist */
   if(L.watch&&sd===1){
    const strap=new THREE.Mesh(new THREE.CylinderGeometry(.034,.034,.024,12),mat(0xcfd6df,.24,false,.82));
    strap.position.y=-.248;el.add(strap);
    const dial=new THREE.Mesh(new THREE.CylinderGeometry(.020,.020,.009,12),mat(0xf5f8fb,.18,false,.25));
    dial.position.set(0,-.248,.028);dial.rotation.x=Math.PI/2;el.add(dial);
   }
   el.add(sph(L.female?.036:.042,L.skin,0,-.275,0,.78,1.02,.76,false,.46));
   for(let f=0;f<4;f++){const fg=cyl(.008,.0065,.058,L.skin,-.022+f*.015,-.335,.010,6,false,.46);
     fg.rotation.x=.22;el.add(fg)}
   /* Structured black leather executive tote bag in left hand (matches reference!) */
   if(L.tote&&sd===1){
    bagGroup=new THREE.Group();
    bagGroup.position.set(.01,-.355,.01);
    const bagMat=mat(L.tote,.38,true,.12);
    const body=new THREE.Mesh(new THREE.BoxGeometry(.095,.23,.29),bagMat);
    body.position.y=-.20;body.castShadow=true;bagGroup.add(body);
    const trim=new THREE.Mesh(new THREE.BoxGeometry(.102,.024,.296),mat(0x2a2f38,.32,true,.25));
    trim.position.y=-.10;bagGroup.add(trim);
    [-.034,.034].forEach(hx=>{
     const handle=new THREE.Mesh(new THREE.TorusGeometry(.088,.0085,6,14,Math.PI),bagMat);
     handle.position.set(hx,-.085,0);handle.rotation.y=Math.PI/2;bagGroup.add(handle);
    });
    el.add(bagGroup);
   }
   arms[sd<0?"L":"R"]={sh,el};

   /* Realistic long tapered legs */
   const hip=new THREE.Group();hip.position.set(sd*(L.female?.094:.110),-.04,0);hips.add(hip);
   const legCol=L.skirt?L.skin:L.bottom;
   const legFlat=!L.skirt;
   hip.add(limb(L.female?.074:.084,L.female?.054:.064,.47,legCol,legFlat,L.skirt?.46:.56));
   const knee=new THREE.Group();knee.position.y=-.47;hip.add(knee);
   knee.add(sph(L.female?.052:.060,legCol,0,0,.012,1,.88,1,legFlat,L.skirt?.46:.56));
   knee.add(limb(L.female?.050:.058,L.female?.034:.046,.45,legCol,legFlat,L.skirt?.46:.56));
   if(L.female){
    /* Sleek pointed-toe black leather pumps with slim stiletto heel (matches reference!) */
    const ankleSkin=cyl(.031,.028,.045,L.skin,0,-.455,0,12,false,.46);knee.add(ankleSkin);
    const vamp=new THREE.Mesh(new THREE.ConeGeometry(.044,.22,8),mat(shoeCol,.26,true,.18));
    vamp.rotation.x=Math.PI/2+.14;vamp.scale.set(.92,1,.58);vamp.position.set(0,-.482,.092);vamp.castShadow=true;knee.add(vamp);
    const heelCup=box(.064,.052,.072,shoeCol,0,-.465,-.012,.28,true);knee.add(heelCup);
    const stiletto=cyl(.010,.007,.074,shoeCol,0,-.492,-.038,8,true,.24);knee.add(stiletto);
   }else{
    /* Sleek tailored oxfords / athletic sneakers */
    knee.add(box(.096,.056,.23,shoeCol,0,-.474,.050,.36,true));
    if(L.sport)knee.add(box(.104,.022,.24,0xf4f6f9,0,-.494,.052,.60,true));
    knee.add(sph(.048,shoeCol,0,-.476,.158,1,.58,1.10,true,.36));
   }
   legs[sd<0?"L":"R"]={hip,knee}});
 root.userData={id,hips,head,arms,legs,blinkL,blinkR,bag:bagGroup,female:Boolean(L.female),phase:Math.random()*9};
 setPose(root,1,0);
 return root}
function setPose(p,seat,t){ /* seat 1=sitting typing, 0=standing/walking */
 const u=p.userData,s=seat;
 u.hips.position.y=.99-.47*s;
 u.legs.L.hip.rotation.x=u.legs.R.hip.rotation.x=-1.45*s;
 u.legs.L.knee.rotation.x=u.legs.R.knee.rotation.x=1.42*s;
 const type=s>0.5?Math.sin(t*7+u.phase)*.07:0;
 const swing=(1-s)*Math.sin(t*5+u.phase)*.42;
 u.arms.L.sh.rotation.x=-.95*s+swing;
 u.arms.R.sh.rotation.x=-.95*s-swing;
 u.arms.L.sh.rotation.z=-.14;u.arms.R.sh.rotation.z=.14;
 u.arms.L.el.rotation.x=-.55*s+type-(1-s)*.18;
 u.arms.R.el.rotation.x=-.55*s-type-(1-s)*.18;
 u.head.rotation.x=.04*s+Math.sin(t*.8+u.phase)*.03;
 u.head.rotation.y=Math.sin(t*.5+u.phase)*.12*s;
 if(u.bag)u.bag.visible=s<0.5;
 if(s<0.5){const sw=Math.sin(t*5+u.phase)*.46;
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
 /* potted plant standing ON the office floor, front-left beside the sofa (3D, in-scene) */
 const plant=new THREE.Group();plant.name="secretPlant";plant.position.set(-4.25,0,8.15);scene.add(plant);
 plant.add(cyl(.30,.22,.42,0x8a5a3b,0,.21,0,14,true));
 plant.add(cyl(.33,.33,.09,0x6e452a,0,.45,0,14,true));
 plant.add(cyl(.045,.06,.5,0x3d5a2e,0,.68,0,8,true));
 [[0,1.25,0,.30,.95,0x2f7a4d],[-.34,1.05,.08,.24,.8,0x3f9e63],[.34,1.08,-.05,.24,.82,0x57b877],
  [-.18,1.35,-.16,.22,.85,0x57b877],[.2,1.4,.14,.22,.9,0x2f7a4d],[0,1.05,.34,.2,.7,0x7cc793]
 ].forEach(([x,y,z,r,h,c])=>{
   const leaf=new THREE.Mesh(new THREE.ConeGeometry(r,h,7),mat(c,.85,true));
   leaf.position.set(x,y,z);leaf.rotation.z=x*-1.1;leaf.rotation.x=z*1.1;leaf.castShadow=true;plant.add(leaf)});
 const plantHit=new THREE.Mesh(
   new THREE.BoxGeometry(1.7,2.3,1.7),
   new THREE.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false}));
 plantHit.position.set(0,.95,0);plant.add(plantHit);
 plant.traverse(o=>{o.userData.secretPlant=true});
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
 roadTex.repeat.set(18,19);
 const ground=new THREE.Mesh(
   new THREE.PlaneGeometry(162,172),
   new THREE.MeshStandardMaterial({map:roadTex,roughness:.92,metalness:.05})
 );
 ground.rotation.x=-Math.PI/2;
 ground.position.set(0,cityY,12);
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
   for(let gz=-5;gz<=7;gz++){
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

     if(distFromCenter<46&&rng()<.58){
       const tx=bx+cell*.38,tz=bz+cell*.36;
       if(Math.hypot(tx,tz+.2)>5.4){
         treeList.push([tx,cityY+.95,tz]);
         trunkList.push([tx,cityY+.19,tz]);
       }
     }
     if(bz>-12&&Math.abs(bx)<30&&rng()<.55){
       const lx=bx-cell*.44,lz=bz-cell*.44;
       poleList.push([lx,cityY+.62,lz]);
       bulbList.push([lx,cityY+1.30,lz]);
     }
     if(bz>2&&Math.abs(bx)<26&&rng()<.28){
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
   [10.2,-7.4,12.2,1.45,"silver",-.14],
   [-9.4,-10.8,18.2,1.88,"slate",.14],
   [7.6,-11.2,19.4,1.95,"silver",-.15],
   [-3.4,-11.8,23.6,1.72,"slate",.12],
   [9.2,-12.0,25.2,1.64,"slate",-.13]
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
 const plantObj=scene.getObjectByName("secretPlant");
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
 let downAt=0,downX=0,downY=0,coffeeHold=null,coffeeHoldTimer=0,coffeeGlow=0,coffeeSteamUntil=0,plantHold=null,plantHoldTimer=0;
 function setPtrXY(cx,cy){
   const r=renderer.domElement.getBoundingClientRect();
   ptr.set(((cx-r.left)/r.width)*2-1,-((cy-r.top)/r.height)*2+1);
 }
 function setPtr(e){setPtrXY(e.clientX,e.clientY)}
 function clearCoffeeHold(){
   if(coffeeHoldTimer){clearTimeout(coffeeHoldTimer);coffeeHoldTimer=0}
   coffeeHold=null;
 }
 function clearPlantHold(){
   if(plantHoldTimer){clearTimeout(plantHoldTimer);plantHoldTimer=0}
   plantHold=null;
 }
 function startPlantHold(cx,cy){
   clearPlantHold();
   plantHold={start:performance.now(),x:cx,y:cy,fired:false};
   plantHoldTimer=setTimeout(()=>{
     if(!plantHold||plantHold.fired)return;
     plantHold.fired=true;clearPlantHold();
     window.dispatchEvent(new CustomEvent("onecorp-plant-hold"));
   },3000);
 }
 function hitPlant(cx,cy){
   if(!plantObj)return false;
   setPtrXY(cx,cy);ray.setFromCamera(ptr,camera);
   return ray.intersectObject(plantObj,true).length>0;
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
   if(e.touches.length!==1)return;
   const pt=e.touches[0];
   if(hitPlant(pt.clientX,pt.clientY)){
     e.preventDefault();downAt=Date.now();downX=pt.clientX;downY=pt.clientY;
     startPlantHold(pt.clientX,pt.clientY);return;
   }
   if(!coffeeObj||!onSecretCinema)return;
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
   if((!coffeeHold&&!plantHold)||!e.touches.length)return;
   const t=e.touches[0];
   if(coffeeHold&&Math.hypot(t.clientX-coffeeHold.x,t.clientY-coffeeHold.y)>28)clearCoffeeHold();
   if(plantHold&&Math.hypot(t.clientX-plantHold.x,t.clientY-plantHold.y)>28)clearPlantHold();
 },{passive:true});
 renderer.domElement.addEventListener("touchend",()=>{
   clearPlantHold();
   const wasHolding=Boolean(coffeeHold&&!coffeeHold.fired);
   const elapsed=Date.now()-downAt;
   clearCoffeeHold();
   if(wasHolding&&elapsed<=350)coffeeSteamUntil=performance.now()+2000;
 });
 renderer.domElement.addEventListener("touchcancel",()=>{clearCoffeeHold();clearPlantHold()});
 renderer.domElement.addEventListener("pointerdown",e=>{
   downAt=Date.now();downX=e.clientX;downY=e.clientY;
   if(e.pointerType==="touch")return;
   clearCoffeeHold();clearPlantHold();
   if(hitPlant(e.clientX,e.clientY)){startPlantHold(e.clientX,e.clientY);return}
   if(!coffeeObj||!onSecretCinema)return;
   setPtr(e);ray.setFromCamera(ptr,camera);
   const hitCoffee=ray.intersectObject(coffeeObj,true).length>0;
   if(hitCoffee&&canOpenCinema()){
     startCoffeeHold(e.clientX,e.clientY);
   }
 });
 renderer.domElement.addEventListener("pointermove",e=>{
   if(e.pointerType==="touch"||(!coffeeHold&&!plantHold))return;
   if(coffeeHold&&Math.hypot(e.clientX-coffeeHold.x,e.clientY-coffeeHold.y)>16)clearCoffeeHold();
   if(plantHold&&Math.hypot(e.clientX-plantHold.x,e.clientY-plantHold.y)>16)clearPlantHold();
 });
 renderer.domElement.addEventListener("pointercancel",()=>{clearCoffeeHold();clearPlantHold()});
 renderer.domElement.addEventListener("pointerleave",()=>{clearCoffeeHold();clearPlantHold()});
 renderer.domElement.addEventListener("pointerup",e=>{
   const fired=Boolean(coffeeHold&&coffeeHold.fired);
   if(e.pointerType!=="touch"){clearCoffeeHold();clearPlantHold()}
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
 const sceneWrap=el.closest(".hq-scene");
 const projWrap=el.closest(".office-wrap.hq-projected");
 const glanceEl=document.getElementById("todayGlanceBar");
 const pendingEl=document.getElementById("pendingBox");
 let lastOW=0,lastOH=0,lastHeroH=0,resizeRaf=0;
 function syncCanvasHeight(){
   const heroH=Math.max(480,sceneWrap?sceneWrap.clientHeight:640);
   const sceneTop=sceneWrap?sceneWrap.getBoundingClientRect().top:48;
   let contentBottom=heroH;
   [glanceEl,pendingEl].forEach(node=>{
     if(!node||!node.offsetHeight)return;
     const r=node.getBoundingClientRect();
     if(r.height>0)contentBottom=Math.max(contentBottom,Math.ceil(r.bottom-sceneTop));
   });
   const viewportNeed=Math.ceil((window.innerHeight||720)-sceneTop);
   const desiredH=Math.max(heroH,contentBottom+108,viewportNeed);
   const maxSafeH=Math.round(heroH*2.15);
   const targetH=Math.min(maxSafeH,desiredH);
   if(Math.abs((parseInt(el.style.height,10)||0)-targetH)>2){
     el.style.height=targetH+"px";
   }
   if(projWrap){
     projWrap.classList.toggle("is-soft-bottom",desiredH>maxSafeH+18);
   }
   return heroH;
 }
 function resize(){
   const w=el.clientWidth;
   if(w<1)return;
   const heroH=syncCanvasHeight();
   const h=el.clientHeight;
   if(h<1||(w===lastOW&&h===lastOH&&heroH===lastHeroH))return;
   lastOW=w;lastOH=h;lastHeroH=heroH;
   renderer.setSize(w,h);
   camera.aspect=w/heroH;
   if(h>heroH+1){
     camera.setViewOffset(w,heroH,0,0,w,h);
   }else{
     camera.clearViewOffset();
   }
   camera.updateProjectionMatrix();
   if(!document.querySelector('.office-seg [data-seg="休息區"].on'))fitHomeCamera();
 }
 function scheduleOfficeResize(){
   if(resizeRaf)return;
   resizeRaf=requestAnimationFrame(()=>{resizeRaf=0;resize()});
 }
 const ro=new ResizeObserver(scheduleOfficeResize);
 ro.observe(el);
 if(sceneWrap)ro.observe(sceneWrap);
 if(glanceEl)ro.observe(glanceEl);
 if(pendingEl)ro.observe(pendingEl);
 window.addEventListener("resize",scheduleOfficeResize);
 resize();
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
/* ---- Zero-Lag Retina Studio Portrait Stage: Native GPU <img> + Demand-Driven Almond Blink & Talking Mouth ---- */
/* Tightly verified inner eye-aperture & lip coordinates (0..1 top-left) — zero overlap with hair, brows, or glasses */
const PORTRAIT_FACE_RIG={
 alan:    {elx:.484,ely:.171,erx:.534,ery:.171,ew:.0102,eh:.0044,mx:.508,my:.209,mw:.018,glasses:true, fem:false},
 claire:  {elx:.500,ely:.251,erx:.541,ery:.244,ew:.0096,eh:.0048,mx:.521,my:.286,mw:.017,glasses:false,fem:true},
 evelyn:  {elx:.489,ely:.221,erx:.535,ery:.216,ew:.0092,eh:.0042,mx:.513,my:.256,mw:.017,glasses:true, fem:true},
 harrison:{elx:.474,ely:.164,erx:.523,ery:.164,ew:.0100,eh:.0041,mx:.498,my:.204,mw:.019,glasses:true, fem:false},
 lucas:   {elx:.479,ely:.169,erx:.523,ery:.168,ew:.0100,eh:.0043,mx:.500,my:.204,mw:.019,glasses:false,fem:false},
 marcus:  {elx:.485,ely:.174,erx:.528,ery:.174,ew:.0100,eh:.0041,mx:.507,my:.213,mw:.018,glasses:false,fem:false},
 nathan:  {elx:.484,ely:.159,erx:.530,ery:.159,ew:.0100,eh:.0040,mx:.508,my:.197,mw:.020,glasses:false,fem:false},
 ryan:    {elx:.475,ely:.159,erx:.519,ery:.159,ew:.0100,eh:.0043,mx:.497,my:.197,mw:.021,glasses:false,fem:false},
 sophie:  {elx:.498,ely:.255,erx:.543,ery:.251,ew:.0092,eh:.0048,mx:.521,my:.287,mw:.016,glasses:false,fem:true},
 vance:   {elx:.493,ely:.166,erx:.538,ery:.166,ew:.0098,eh:.0041,mx:.515,my:.206,mw:.017,glasses:false,fem:false,beard:true},
 victoria:{elx:.491,ely:.224,erx:.534,ery:.218,ew:.0096,eh:.0044,mx:.512,my:.260,mw:.018,glasses:false,fem:true}
};
const PORTRAIT_ASSET_CACHE=new Map();
const PORTRAIT_TONE_CACHE=new Map();

function portraitUrl(id){
 return `/assets/colleagues/${encodeURIComponent(id||"sophie")}.jpg?v=4`;
}

function loadStudioPortrait(id){
 const key=encodeURIComponent(id||"sophie");
 if(PORTRAIT_ASSET_CACHE.has(key))return PORTRAIT_ASSET_CACHE.get(key);
 const p=new Promise((resolve,reject)=>{
  const img=new Image();
  img.crossOrigin="anonymous";
  img.referrerPolicy="no-referrer";
  img.decoding="async";
  img.onload=()=>resolve(img);
  img.onerror=()=>reject(new Error("Portrait load failed"));
  img.src=portraitUrl(id);
 });
 PORTRAIT_ASSET_CACHE.set(key,p);
 return p;
}

/* Sample clean nose-bridge skin & lip RGB tones on a lightweight 256px canvas (cached per colleague, never hits brows/hair!) */
function samplePortraitTones(id,img,rig){
 if(PORTRAIT_TONE_CACHE.has(id))return PORTRAIT_TONE_CACHE.get(id);
 const fallback={
  lidSkin:[216,168,134],
  lipCol:rig.fem?[176,82,76]:[160,98,84],
  lashCol:[32,20,16]
 };
 try{
  const w=256,h=256;
  const cv=document.createElement("canvas");
  cv.width=w;cv.height=h;
  const g=cv.getContext("2d",{willReadFrequently:true});
  g.drawImage(img,0,0,w,h);
  const avg=(nx,ny,r=1)=>{
   const cx=Math.max(r,Math.min(w-r-1,Math.round(nx*w)));
   const cy=Math.max(r,Math.min(h-r-1,Math.round(ny*h)));
   const d=g.getImageData(cx-r,cy-r,r*2+1,r*2+1).data;
   let sr=0,sg=0,sb=0,n=0;
   for(let i=0;i<d.length;i+=4){sr+=d[i];sg+=d[i+1];sb+=d[i+2];n++}
   return n?[Math.round(sr/n),Math.round(sg/n),Math.round(sb/n)]:null;
  };
  /* Sample clean cheek/forehead skin guaranteed clear of brows, hair, and glasses frames */
  const midX=(rig.elx+rig.erx)*0.5;
  const midY=(rig.ely+rig.ery)*0.5;
  const s1=avg(midX,midY+0.010,1);
  const s2=avg(rig.elx,rig.ely+0.014,1);
  const s3=avg(rig.erx,rig.ery+0.014,1);
  const samples=[s1,s2,s3].filter(Boolean);
  let lidSkin=fallback.lidSkin;
  if(samples.length){
   const avgC=[0,1,2].map(k=>Math.round(samples.reduce((a,s)=>a+s[k],0)/samples.length));
   /* Slightly deepen skin by 6% to match natural upper eyelid shadow */
   lidSkin=[Math.round(avgC[0]*0.94),Math.round(avgC[1]*0.93),Math.round(avgC[2]*0.92)];
  }
  const lipSample=avg(rig.mx,rig.my+0.002,1)||fallback.lipCol;
  const res={lidSkin,lipCol:lipSample,lashCol:fallback.lashCol};
  PORTRAIT_TONE_CACHE.set(id,res);
  return res;
 }catch{
  return fallback;
 }
}

const rgbStr=(c,a=1)=>`rgba(${c[0]},${c[1]},${c[2]},${a})`;
const mulRgb=(c,f)=>[Math.min(255,Math.round(c[0]*f)),Math.min(255,Math.round(c[1]*f)),Math.min(255,Math.round(c[2]*f))];

/* Hong Kong Cantonese Speech Synthesis helper */
let voiceAudioOn=false;
function stopVoiceAudio(){
 try{if(window.speechSynthesis)window.speechSynthesis.cancel();}catch{}
}
function pickCantoneseVoice(){
 try{
  const list=window.speechSynthesis?window.speechSynthesis.getVoices():[];
  if(!list||!list.length)return null;
  return list.find(v=>/zh[-_]?hk/i.test(v.lang))
   ||list.find(v=>/cantonese|粵語|香港/i.test(v.name))
   ||list.find(v=>/zh[-_]?tw|zh/i.test(v.lang))
   ||null;
 }catch{return null}
}
const COLLEAGUE_GREETINGS={
 claire:"Alex，我係 Claire，今日公司所有重點已經準備好，隨時可以同你匯報！",
 marcus:"Alex，我係 Marcus，帳目同現金流已經對清晒，有咩單直接講就得！",
 evelyn:"Alex，我係 Evelyn，關注股同模擬倉最新走勢都幫你盯實緊！",
 alan:"Alex，我係 Dr Alan，想拆邊本書或者學咩概念，直接講書名俾我就得！",
 vance:"Alex，我係 Master Vance，八字流日已經排好，隨時可以幫你算今日運程。",
 nathan:"Alex，我係 Nathan，香港巴士實時班次同路線隨時幫你即刻查！",
 lucas:"Alex，我係 Lucas，新片題材同分鏡靈感滿滿，隨時開工！",
 victoria:"Alex，我係 Victoria，履歷、面試同職涯規劃隨時幫你打點好！",
 harrison:"Alex，我係 Dr Harrison，忙完記得抖一抖，有咩心事隨時同我傾。",
 sophie:"Alex，我係 Sophie，直接用日常廣東話講想做咩，我即刻幫你分派同事搞掂！",
 ryan:"Alex，我係 Coach Ryan，今日狀態點呀？一齊保持運動同健康節奏！"
};

function present(el,c,opts){
 stopPresent();
 stopVoiceAudio();
 if(!el||!c)return;
 el.innerHTML="";
 const cid=c.id||"sophie";
 const rig=PORTRAIT_FACE_RIG[cid]||PORTRAIT_FACE_RIG.sophie;
 const reduceMotion=Boolean(window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches);

 /* Pause heavy background 3D office while modal presenter is open so mobile UI stays 60fps smooth */
 const pausedOfficeHere=Boolean(el.closest("#sheet")&&!officePaused);
 if(pausedOfficeHere)officePaused=true;

 const srcUrl=portraitUrl(cid);

 /* 1. Static GPU-composited blurred wood fill for wide screens (0ms JS/frame!) */
 const bgImg=document.createElement("img");
 bgImg.className="stage-portrait-bg";
 bgImg.alt="";
 bgImg.setAttribute("aria-hidden","true");
 bgImg.decoding="async";
 bgImg.src=srcUrl;
 el.appendChild(bgImg);

 /* 2. Razor-sharp native Retina <img> foreground — 100% locked pixel stability (zero shimmering, zero warping!) */
 const fgImg=document.createElement("img");
 fgImg.className="stage-portrait-img";
 fgImg.alt=c.name||cid;
 fgImg.decoding="async";
 fgImg.draggable=false;
 fgImg.src=srcUrl;
 el.appendChild(fgImg);

 /* 3. Pure CSS GPU evening lamp warm glow layer (zero JS cost!) */
 const glowDiv=document.createElement("div");
 glowDiv.className="stage-ambient-glow";
 glowDiv.setAttribute("aria-hidden","true");
 el.appendChild(glowDiv);

 /* 4. Demand-driven transparent overlay <canvas> ONLY painted during blinks & talking (0% CPU/GPU at idle!) */
 const cv=document.createElement("canvas");
 cv.className="stage-face-overlay";
 el.appendChild(cv);
 const ctx=cv.getContext("2d");

 /* 5. Compact top-left Cantonese voice speak/mute toggle button */
 const speakBtn=document.createElement("button");
 speakBtn.type="button";
 speakBtn.className="stage-voice-btn";
 speakBtn.setAttribute("aria-label","開關同事語音說話");
 el.appendChild(speakBtn);

 let alive=true,rafId=0,blinkTimer=0,imgReady=false,tones=null;
 let cssW=360,cssH=396,dpr=1;
 let imgW=1360,imgH=1536;
 let drawX=0,drawY=0,drawW=360,drawH=396;
 let talkRemaining=0,talkSeed=0,greetGlow=0;
 let currentSpeechText=(opts&&opts.speechText)||COLLEAGUE_GREETINGS[cid]||"";
 let blinkStart=-10,isDoubleBlink=false;
 let curMouthOpen=0,curMouthRound=0;
 let canvasDirty=false,lastTs=0;

 const VOICE_ON_SVG='<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:4px" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
 const VOICE_OFF_SVG='<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:4px" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>';
 function updateVoiceBtn(){
  if(!speakBtn)return;
  speakBtn.innerHTML=voiceAudioOn?(VOICE_ON_SVG+(talkRemaining>0?"說話緊":"朗讀")):(VOICE_OFF_SVG+"語音");
  speakBtn.classList.toggle("on",voiceAudioOn);
 }

 function layoutPortrait(){
  cssW=Math.max(1,el.clientWidth||360);
  cssH=Math.max(1,el.clientHeight||396);
  dpr=Math.min(window.devicePixelRatio||2,3);
  cv.width=Math.round(cssW*dpr);
  cv.height=Math.round(cssH*dpr);

  const imgAsp=imgW/imgH;
  const viewAsp=cssW/cssH;
  if(viewAsp>imgAsp*1.75){
   /* Ultra-wide banner only: show full crisp portrait centered + static blurred wood side fill */
   bgImg.style.display="block";
   drawH=Math.round(cssH);
   drawW=Math.round(drawH*imgAsp);
   drawX=Math.round((cssW-drawW)*0.5);
   drawY=0;
  }else{
   /* Full-bleed edge-to-edge fill (zero sidebars on phones & cards!) with top-anchored headroom */
   bgImg.style.display="none";
   const sc=Math.max(cssW/imgW,cssH/imgH);
   drawW=Math.round(imgW*sc);
   drawH=Math.round(imgH*sc);
   const faceTargetX=cssW*0.5;
   drawX=Math.round(Math.min(0,Math.max(cssW-drawW,faceTargetX-rig.mx*drawW)));
   drawY=Math.round(Math.min(0,(cssH-drawH)*0.08));
  }
  fgImg.style.left=drawX+"px";
  fgImg.style.top=drawY+"px";
  fgImg.style.width=drawW+"px";
  fgImg.style.height=drawH+"px";
 }

 function clearOverlay(){
  if(!canvasDirty)return;
  ctx.setTransform(1,0,0,1,0,0);
  ctx.clearRect(0,0,cv.width,cv.height);
  canvasDirty=false;
 }

 function ensureLoop(){
  if(!alive||rafId)return;
  lastTs=performance.now();
  rafId=requestAnimationFrame(drawFrame);
 }

 function scheduleNextBlink(){
  if(!alive||reduceMotion)return;
  clearTimeout(blinkTimer);
  const delayMs=isDoubleBlink?240:(3100+Math.random()*2800);
  blinkTimer=setTimeout(()=>{
   if(!alive)return;
   blinkStart=performance.now()/1000;
   isDoubleBlink=!isDoubleBlink&&Math.random()<0.15;
   ensureLoop();
   scheduleNextBlink();
  },delayMs);
 }

 function triggerSpeak(text,speakOpts){
  const clean=String(text||"").replace(/\s+/g," ").trim();
  if(!clean)return;
  currentSpeechText=clean;
  const estSec=Math.max(2.0,Math.min(18,clean.length*0.21));
  talkRemaining=estSec;
  talkSeed=Math.random()*20;
  const wantAudio=Boolean((speakOpts&&speakOpts.audio)||voiceAudioOn);
  updateVoiceBtn();
  ensureLoop();
  if(wantAudio&&window.speechSynthesis){
   stopVoiceAudio();
   try{
    const u=new SpeechSynthesisUtterance(clean.slice(0,220));
    const v=pickCantoneseVoice();
    if(v)u.voice=v;
    u.lang="zh-HK";
    u.rate=1.05;
    u.pitch=rig.fem?1.08:0.94;
    u.onend=()=>{if(alive){talkRemaining=0;updateVoiceBtn();}};
    u.onerror=()=>{};
    window.speechSynthesis.speak(u);
   }catch{}
  }
 }

 speakBtn.onclick=e=>{
  e.stopPropagation();
  voiceAudioOn=!voiceAudioOn;
  if(voiceAudioOn){
   triggerSpeak(currentSpeechText||COLLEAGUE_GREETINGS[cid],{audio:true});
  }else{
   stopVoiceAudio();
   updateVoiceBtn();
  }
 };

 const onTap=e=>{
  if(e.target===speakBtn)return;
  greetGlow=1.0;
  triggerSpeak(COLLEAGUE_GREETINGS[cid]||`Alex，我係 ${c.name}，隨時為你服務！`,{audio:voiceAudioOn});
 };
 el.addEventListener("click",onTap);

 const ro=new ResizeObserver(layoutPortrait);
 ro.observe(el);
 layoutPortrait();

 loadStudioPortrait(cid).then(loaded=>{
  if(!alive)return;
  imgW=loaded.naturalWidth||1360;
  imgH=loaded.naturalHeight||1536;
  imgReady=true;
  tones=samplePortraitTones(cid,loaded,rig);
  layoutPortrait();
  if(talkRemaining>0||greetGlow>0)ensureLoop();
  scheduleNextBlink();
 }).catch(()=>{});

 if(currentSpeechText){
  triggerSpeak(currentSpeechText,{audio:false});
 }
 updateVoiceBtn();

 function drawFrame(now){
  rafId=0;
  if(!alive)return;
  if(!el.isConnected){stopPresent();return}
  const dt=Math.min(0.05,Math.max(0.001,(now-lastTs)/1000));
  lastTs=now;
  const t=now/1000;

  if(greetGlow>0)greetGlow=Math.max(0,greetGlow-dt*1.35);
  if(talkRemaining>0){
   talkRemaining=Math.max(0,talkRemaining-dt);
   if(talkRemaining===0)updateVoiceBtn();
  }
  const isTalking=talkRemaining>0;

  /* Blink progress (crisp 145ms natural blink) */
  const bAge=t-blinkStart;
  const bVal=(!reduceMotion&&bAge>=0&&bAge<0.145)?Math.sin((bAge/0.145)*Math.PI):0;

  /* Expressive Cantonese syllable open/close cadence */
  let targetMouthOpen=0,targetMouthRound=0;
  if(isTalking&&!reduceMotion){
   const ph=t*11.0+talkSeed;
   const phrasePause=Math.sin(t*1.75+talkSeed)>-0.62?1:0.03;
   const rawSyl=Math.max(0,0.48+0.38*Math.sin(ph)+0.24*Math.sin(ph*1.73+1.2)+0.16*Math.cos(ph*0.67));
   targetMouthOpen=Math.min(1,Math.pow(rawSyl,0.78)*phrasePause);
   targetMouthRound=0.5+0.5*Math.sin(t*5.0+talkSeed*0.7);
  }
  curMouthOpen+=(targetMouthOpen-curMouthOpen)*Math.min(1,dt*22);
  curMouthRound+=(targetMouthRound-curMouthRound)*Math.min(1,dt*15);

  const needDraw=imgReady&&(bVal>0.02||curMouthOpen>0.025||greetGlow>0.01);
  if(!needDraw){
   clearOverlay();
   /* Only keep RAF alive while actively talking/blinking/glowing — 0% CPU when idle! */
   if(isTalking||greetGlow>0.01||(bAge>=0&&bAge<0.15)){
    rafId=requestAnimationFrame(drawFrame);
   }
   return;
  }

  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.clearRect(0,0,cssW,cssH);
  canvasDirty=true;

  const px=nx=>drawX+nx*drawW;
  const py=ny=>drawY+ny*drawH;
  const T=tones||{lidSkin:[216,168,134],lipCol:[176,82,76],lashCol:[32,20,16]};

  /* A. Razor-Tight Almond Eye Blink (STRICTLY inside eye opening — never touches hair, brows, or glasses!) */
  if(bVal>0.02){
   const eyeTilt=Math.atan2(rig.ery-rig.ely,rig.erx-rig.elx);
   const drawAlmondLid=(ex,ey)=>{
    const cx=px(ex),cy=py(ey);
    const rx=rig.ew*drawW;
    const ry=rig.eh*drawH;
    ctx.save();
    ctx.translate(cx,cy);
    ctx.rotate(eyeTilt);
    /* Exact almond-shaped eye aperture clip */
    ctx.beginPath();
    ctx.moveTo(-rx,0);
    ctx.quadraticCurveTo(0,-ry*1.28,rx,0);
    ctx.quadraticCurveTo(0,ry*1.12,-rx,0);
    ctx.closePath();
    ctx.clip();

    const lidTop=-ry*1.32;
    const lidBot=lidTop+(ry*2.46)*bVal;
    const lg=ctx.createLinearGradient(0,lidTop,0,lidBot+1);
    lg.addColorStop(0,rgbStr(mulRgb(T.lidSkin,0.88),0.96));
    lg.addColorStop(0.68,rgbStr(T.lidSkin,0.98));
    lg.addColorStop(1,rgbStr(mulRgb(T.lidSkin,0.82),0.98));
    ctx.fillStyle=lg;
    ctx.fillRect(-rx-2,lidTop-2,rx*2+4,lidBot-lidTop+3);

    /* Delicate upper lash edge moving cleanly downward */
    ctx.strokeStyle=rgbStr(T.lashCol,0.82*bVal);
    ctx.lineWidth=Math.max(1.0,ry*0.26);
    ctx.lineCap="round";
    ctx.beginPath();
    ctx.moveTo(-rx*0.92,lidBot-ry*0.14);
    ctx.quadraticCurveTo(0,lidBot+ry*0.14,rx*0.92,lidBot-ry*0.14);
    ctx.stroke();
    ctx.restore();
   };
   drawAlmondLid(rig.elx,rig.ely);
   drawAlmondLid(rig.erx,rig.ery);
  }

  /* B. Clear Expressive Talking Mouth (wider, clearly visible open/close — zero chin blotching!) */
  if(curMouthOpen>0.025){
   const mCx=px(rig.mx);
   const mCy=py(rig.my);
   const baseW=rig.mw*drawW;
   const openW=baseW*(0.98-curMouthRound*0.16);
   const openH=baseW*(0.16+curMouthOpen*0.68);

   ctx.save();
   ctx.beginPath();
   ctx.moveTo(mCx-openW,mCy-openH*0.04);
   ctx.quadraticCurveTo(mCx,mCy-openH*0.30,mCx+openW,mCy-openH*0.04);
   ctx.quadraticCurveTo(mCx,mCy+openH*1.32,mCx-openW,mCy-openH*0.04);
   ctx.closePath();
   ctx.clip();

   const cavGrd=ctx.createLinearGradient(mCx,mCy-openH*0.28,mCx,mCy+openH*1.28);
   cavGrd.addColorStop(0,"rgba(42,12,18,0.95)");
   cavGrd.addColorStop(0.58,"rgba(74,22,30,0.93)");
   cavGrd.addColorStop(1,"rgba(100,34,42,0.90)");
   ctx.fillStyle=cavGrd;
   ctx.fillRect(mCx-openW-2,mCy-openH,openW*2+4,openH*2.8);

   /* Bright pearly upper teeth edge on open syllables */
   if(curMouthOpen>0.14){
    const teethH=Math.min(openH*0.38,baseW*0.22);
    ctx.fillStyle=`rgba(252,247,240,${0.88*Math.min(1,curMouthOpen*1.4)})`;
    ctx.fillRect(mCx-openW*0.62,mCy-openH*0.22,openW*1.24,teethH);
   }
   /* Subtle warm rose tongue curve on wide open vowels */
   if(curMouthOpen>0.40){
    ctx.fillStyle=`rgba(168,74,82,${0.55*(curMouthOpen-0.36)})`;
    ctx.beginPath();
    ctx.ellipse(mCx,mCy+openH*1.08,openW*0.52,openH*0.40,0,0,Math.PI*2);
    ctx.fill();
   }
   ctx.restore();

   /* Crisp lowered plush lower lip rim + clean upper lip arch */
   ctx.save();
   ctx.strokeStyle=rgbStr(T.lipCol,0.88);
   ctx.lineWidth=Math.max(1.5,baseW*0.14);
   ctx.lineCap="round";
   ctx.beginPath();
   ctx.moveTo(mCx-openW*0.92,mCy);
   ctx.quadraticCurveTo(mCx,mCy+openH*1.34,mCx+openW*0.92,mCy);
   ctx.stroke();

   ctx.strokeStyle=rgbStr(mulRgb(T.lipCol,0.84),0.68);
   ctx.lineWidth=Math.max(1.0,baseW*0.08);
   ctx.beginPath();
   ctx.moveTo(mCx-openW*0.94,mCy-openH*0.04);
   ctx.quadraticCurveTo(mCx,mCy-openH*0.28,mCx+openW*0.94,mCy-openH*0.04);
   ctx.stroke();
   ctx.restore();
  }

  /* C. Subtle tap acknowledgment halo */
  if(greetGlow>0.01){
   const gA=Math.sin(greetGlow*Math.PI)*0.14;
   const hg=ctx.createRadialGradient(px(rig.mx),py(rig.my+0.08),10,px(rig.mx),py(rig.my+0.08),drawW*0.36);
   hg.addColorStop(0,`rgba(86,238,214,${gA})`);
   hg.addColorStop(1,"rgba(86,238,214,0)");
   ctx.fillStyle=hg;
   ctx.fillRect(0,0,cssW,cssH);
  }

  rafId=requestAnimationFrame(drawFrame);
 }

 presenter={
  speak(text,sOpts){triggerSpeak(text,sOpts)},
  stop(){
   if(!alive)return;
   alive=false;
   cancelAnimationFrame(rafId);
   clearTimeout(blinkTimer);
   stopVoiceAudio();
   ro.disconnect();
   el.removeEventListener("click",onTap);
   if(pausedOfficeHere&&!cinemaCtrl)officePaused=false;
   if(bgImg&&bgImg.parentNode)bgImg.remove();
   if(fgImg&&fgImg.parentNode)fgImg.remove();
   if(glowDiv&&glowDiv.parentNode)glowDiv.remove();
   if(cv&&cv.parentNode)cv.remove();
   if(speakBtn&&speakBtn.parentNode)speakBtn.remove();
  }
 };
}

function speakPresent(text,opts){
 if(presenter&&typeof presenter.speak==="function")presenter.speak(text,opts);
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

window.OneCorp3D={initOffice,present,stopPresent,speak:speakPresent,openCinema,closeCinema,LOOK};
})();
