"use strict";
/* OneCorp 3D office — Three.js. 3D colleagues, wide desk spacing, dim warm evening light.
   11 colleagues seated working, occasional aisle walk, tap -> presentation scene. */
(function(){
const LOOK={
 claire:{skin:0xf3cda6,hair:0xd9b36c,style:"waves",top:0x2b3a63,bottom:0x232a3d,female:1,lips:0xb96a5e,eye:0x2e4a3e},
 marcus:{skin:0xe9ba8e,hair:0x2b2118,style:"short",top:0x36455a,bottom:0x262a32},
 evelyn:{skin:0xf2c9a0,hair:0x1c1410,style:"bob",top:0x14532d,bottom:0x191919,skirt:1,glasses:1,female:1,lips:0xb84a42,eye:0x3a2a20},
 alan:{skin:0xdaa26e,hair:0x3a2c1e,style:"short",top:0x435f4e,bottom:0x30362e,glasses:1},
 vance:{skin:0xecc49c,hair:0xd8d2c2,style:"hat",top:0x7e2f2f,bottom:0x322a3e,beard:1},
 nathan:{skin:0xeebd94,hair:0x201914,style:"short",top:0x21505f,bottom:0x26333d},
 lucas:{skin:0xf0c298,hair:0x4a2f1a,style:"messy",top:0x743434,bottom:0x322e34},
 victoria:{skin:0xcb8d60,hair:0x2c1e13,style:"pony",top:0xa03e72,skirt:1,bottom:0x3d332b,freckle:1,female:1,lips:0xa85a52},
 harrison:{skin:0xe9c0a0,hair:0xd8d2c2,style:"grey",top:0x315c4b,bottom:0x2e2e38,glasses:1},
 sophie:{skin:0xf7d4b2,hair:0x3d2619,style:"bun",top:0x8f4038,skirt:1,bottom:0x372a30,scarf:0xe07856,female:1,lips:0xb96a5e},
 ryan:{skin:0xda9c6a,hair:0x201812,style:"sport",top:0x21506e,bottom:0x1e2e26}};
const SEATS=[ // desks farther apart: Claire centre back, columns/rows pushed out
 ["claire",0,-4.35],
 ["marcus",-2.82,-2.75],["nathan",2.82,-2.75],
 ["evelyn",-2.82,-0.55],["lucas",2.82,-0.55],
 ["alan",-2.82,1.65],["victoria",2.82,1.65],
 ["vance",-2.82,3.85],["harrison",2.82,3.85],
 ["sophie",-2.82,6.0],["ryan",2.82,6.0]];
const mat=(c,r=.62)=>new THREE.MeshStandardMaterial({color:c,roughness:r,metalness:0});
function box(w,h,d,c,x=0,y=0,z=0,r){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat(c,r));m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;return m}
function cyl(rt,rb,h,c,x=0,y=0,z=0,seg=18){const m=new THREE.Mesh(new THREE.CylinderGeometry(rt,rb,h,seg),mat(c));m.position.set(x,y,z);m.castShadow=true;return m}
function sph(r,c,x=0,y=0,z=0,sx=1,sy=1,sz=1){const m=new THREE.Mesh(new THREE.SphereGeometry(r,28,22),mat(c,.55));m.position.set(x,y,z);m.scale.set(sx,sy,sz);m.castShadow=true;return m}
/* capsule-like limb hanging from group origin: tapered shaft + round caps */
function limb(r,len,c){
 const g=new THREE.Group();
 const shaft=cyl(r*.88,r*.72,len,c,0,-len/2,0,16);g.add(shaft);
 g.add(sph(r,c,0,0,0,1,.9,1));
 g.add(sph(r*.74,c,0,-len,0,1,.9,1));
 return g}
/* lathe profile helper: pts = [[radius,y],...] bottom->top */
function lathe(pts,c,seg=26,tex){
 const v=pts.map(p=>new THREE.Vector2(Math.max(p[0],.001),p[1]));
 const m=new THREE.Mesh(new THREE.LatheGeometry(v,seg,Math.PI,Math.PI*2),
   tex?new THREE.MeshStandardMaterial({map:tex,roughness:.62}):mat(c,.6));
 m.castShadow=true;return m}
const hexC=c=>"#"+c.toString(16).padStart(6,"0");
function shade(c,f){const r=Math.min(255,((c>>16)&255)*f),g=Math.min(255,((c>>8)&255)*f),
 b=Math.min(255,(c&255)*f);return `rgb(${r|0},${g|0},${b|0})`}
function canvasTex(w,h,draw){const cv=document.createElement("canvas");cv.width=w;cv.height=h;
 draw(cv.getContext("2d"),w,h);const t=new THREE.CanvasTexture(cv);
 t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t}
/* painted facial features on a curved 3D face shell (procedural, per colleague) */
const FACE={claire:{eye:1.25,brow:.75,lip:1.12,blush:.5},evelyn:{eye:1.35,brow:.85,lip:.95,blush:.4},
 victoria:{eye:1.2,brow:.9,lip:1.05,blush:.55,freckle:1},sophie:{eye:1.28,brow:.8,lip:1.05,blush:.65,mole:1},
 marcus:{eye:.88,brow:1.25,lip:.85},alan:{eye:.9,brow:1.1,lip:.8},vance:{eye:.85,brow:1.3,lip:.8},
 nathan:{eye:.9,brow:1.2,lip:.85},lucas:{eye:.95,brow:1.05,lip:.9},harrison:{eye:.86,brow:1.25,lip:.8},
 ryan:{eye:.92,brow:1.15,lip:.88}};
function faceTexture(id,L){const F=FACE[id]||{};return canvasTex(512,512,g=>{
 g.clearRect(0,0,512,512);
 const soft=(x,y,rx,ry,col)=>{const gr=g.createRadialGradient(x,y,2,x,y,rx);
   gr.addColorStop(0,col);gr.addColorStop(1,"rgba(0,0,0,0)");g.fillStyle=gr;
   g.save();g.translate(x,y);g.scale(1,ry/rx);g.translate(-x,-y);
   g.beginPath();g.arc(x,y,rx,0,7);g.fill();g.restore()};
 soft(256,150,150,95,"rgba(255,240,220,.20)");            // forehead light
 soft(120,350,80,70,`rgba(232,130,105,${.16*(F.blush||.25)})`);
 soft(392,350,80,70,`rgba(232,130,105,${.16*(F.blush||.25)})`);
 soft(256,492,130,55,"rgba(150,90,60,.18)");               // jaw shade
 [-1,1].forEach(sd=>{const cx=256+sd*99,cy=266,ew=(L.female?46:40)*(F.eye||1),eh=(L.female?30:21)*(F.eye||1);
  /* brow: tapered filled shape */
  g.fillStyle=shade((L.style==="hat"||L.style==="grey")?0x9a9282:L.hair,.85);
  g.beginPath();g.moveTo(cx-ew-6,cy-52);
  g.quadraticCurveTo(cx-ew*.2,cy-52-13*(F.brow||1),cx+ew+8,cy-58);
  g.quadraticCurveTo(cx,cy-40,cx-ew-6,cy-52);g.fill();
  /* eye: almond white, iris, pupil, highlights, lash line + wing, crease */
  g.save();g.beginPath();
  g.moveTo(cx-ew,cy);g.quadraticCurveTo(cx,cy-eh*1.25,cx+ew,cy);
  g.quadraticCurveTo(cx,cy+eh*.95,cx-ew,cy);g.clip();
  g.fillStyle="#fdf8f1";g.fillRect(cx-ew-2,cy-eh*1.4,ew*2+4,eh*2.8);
  const ig=g.createRadialGradient(cx,cy-3,2,cx,cy,eh*.95);
  ig.addColorStop(0,shade(L.eye||0x2a2018,1.7));ig.addColorStop(.65,hexC(L.eye||0x2a2018));
  ig.addColorStop(1,"#140d08");g.fillStyle=ig;
  g.beginPath();g.arc(cx,cy-1,eh*1.08,0,7);g.fill();
  g.fillStyle="#0d0906";g.beginPath();g.arc(cx,cy-1,eh*.5,0,7);g.fill();
  g.fillStyle="rgba(255,255,255,.95)";g.beginPath();g.arc(cx-eh*.32,cy-eh*.42,eh*.2,0,7);g.fill();
  g.fillStyle="rgba(255,255,255,.55)";g.beginPath();g.arc(cx+eh*.3,cy+eh*.3,eh*.11,0,7);g.fill();
  g.restore();
  g.strokeStyle="#1d130c";g.lineWidth=L.female?6.5:4.5;g.lineCap="round";
  g.beginPath();g.moveTo(cx-ew,cy);
  g.quadraticCurveTo(cx,cy-eh*1.3,cx+ew,cy);
  if(L.female)g.lineTo(cx+ew+sd*11,cy-7);g.stroke();
  g.strokeStyle="rgba(120,75,55,.4)";g.lineWidth=2.4;
  g.beginPath();g.moveTo(cx-ew*.8,cy+eh*.72);
  g.quadraticCurveTo(cx,cy+eh*1.05,cx+ew*.8,cy+eh*.72);g.stroke();
  g.strokeStyle="rgba(120,75,55,.35)";
  g.beginPath();g.moveTo(cx-ew*.75,cy-eh*1.55);
  g.quadraticCurveTo(cx,cy-eh*2.05,cx+ew*.75,cy-eh*1.55);g.stroke()});
 /* nose shading + nostrils (3D nose sits over this) */
 g.strokeStyle="rgba(150,90,58,.75)";g.lineWidth=5.5;g.lineCap="round";
 g.beginPath();g.moveTo(244,292);g.quadraticCurveTo(240,332,232,352);g.stroke();
 g.beginPath();g.moveTo(268,292);g.quadraticCurveTo(272,332,280,352);g.stroke();
 soft(256,352,30,20,"rgba(255,238,215,.35)");
 g.fillStyle="rgba(120,70,48,.65)";
 [-1,1].forEach(sd=>{g.beginPath();g.ellipse(256+sd*15,366,7,4.5,sd*.4,0,7);g.fill()});
 g.strokeStyle="rgba(150,95,62,.4)";g.lineWidth=3;
 g.beginPath();g.moveTo(228,358);g.quadraticCurveTo(256,378,284,358);g.stroke();
 /* lips: two-tone with centre line + highlight, clear below nose */
 const lw=(L.female?52:40)*(F.lip||1),ly=444;
 g.fillStyle=shade(L.lips||0x9a5f52,.82);g.beginPath();
 g.moveTo(256-lw,ly);g.quadraticCurveTo(256-lw*.45,ly-15,256-7,ly-8);
 g.quadraticCurveTo(256,ly-13,256+7,ly-8);
 g.quadraticCurveTo(256+lw*.45,ly-15,256+lw,ly);
 g.quadraticCurveTo(256,ly+7,256-lw,ly);g.fill();
 g.fillStyle=hexC(L.lips||0x9a5f52);g.beginPath();
 g.moveTo(256-lw,ly);g.quadraticCurveTo(256,ly+42,256+lw,ly);
 g.quadraticCurveTo(256,ly+9,256-lw,ly);g.fill();
 soft(256,ly+15,lw*.55,11,"rgba(255,220,205,.4)");
 g.strokeStyle="rgba(90,40,35,.55)";g.lineWidth=2.6;
 g.beginPath();g.moveTo(256-lw,ly);g.quadraticCurveTo(256,ly+6,256+lw,ly);g.stroke();
 if(F.freckle){g.fillStyle="rgba(95,52,28,.9)";
  for(let i=0;i<26;i++){const x=150+((i*83)%212),y=338+((i*37)%34);
   g.beginPath();g.arc(x,y,3.4,0,7);g.fill()}}
 if(F.mole){g.fillStyle="#4a2c1c";g.beginPath();g.arc(322,408,3.6,0,7);g.fill()}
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
 if(L.female){g.fillStyle=id==="evelyn"?"#17181c":"#efe6d4";
  g.beginPath();g.moveTo(cx-74,16);g.lineTo(cx+74,16);g.lineTo(cx,248);g.closePath();g.fill();
  g.strokeStyle=shade(L.top,.55);g.lineWidth=13;
  g.beginPath();g.moveTo(cx-74,12);g.lineTo(cx,248);g.lineTo(cx+74,12);g.stroke();
  if(id==="claire"){g.strokeStyle="#c9a15e";g.lineWidth=4;
   g.beginPath();g.arc(cx,86,26,.3,Math.PI-.3);g.stroke();
   g.fillStyle="#e8cf8e";g.beginPath();g.arc(cx,112,6,0,7);g.fill()}}
 else{g.fillStyle="#ece4d2";g.beginPath();g.moveTo(cx-52,14);g.lineTo(cx+52,14);
  g.lineTo(cx,190);g.closePath();g.fill();
  const tie={marcus:"#7e2f35",alan:"#3f5a44",nathan:"#1f4d5a",lucas:"#5c3a5e",
   harrison:"#44506e",ryan:"#0f766e",vance:"#8a6a2a"}[id]||"#555";
  g.fillStyle=tie;g.beginPath();g.moveTo(cx-13,34);g.lineTo(cx+13,34);
  g.lineTo(cx+17,190);g.lineTo(cx,224);g.lineTo(cx-17,190);g.closePath();g.fill();
  g.strokeStyle=shade(L.top,.5);g.lineWidth=14;
  g.beginPath();g.moveTo(cx-54,12);g.lineTo(cx-16,150);g.stroke();
  g.beginPath();g.moveTo(cx+54,12);g.lineTo(cx+16,150);g.stroke()}
 g.fillStyle=shade(L.top,.45);
 [250,315,380,445].forEach(y=>{g.beginPath();g.arc(cx,y,7,0,7);g.fill()});
 g.strokeStyle="rgba(0,0,0,.28)";g.lineWidth=3;
 g.beginPath();g.moveTo(cx,215);g.lineTo(cx,512);g.stroke();
 g.strokeRect(cx+78,300,58,44)})}
function skirtTexture(L){return canvasTex(256,256,g=>{
 g.fillStyle="#1b1b1f";g.fillRect(0,0,256,256);
 for(let i=0;i<16;i++){g.strokeStyle=i%2?"rgba(255,255,255,.055)":"rgba(0,0,0,.5)";
  g.lineWidth=5;g.beginPath();g.moveTo(i*16+8,0);g.lineTo(i*16+2,256);g.stroke()}})}
function strand(pts,r,c){const curve=new THREE.CatmullRomCurve3(
 pts.map(p=>new THREE.Vector3(...p)));
 const m=new THREE.Mesh(new THREE.TubeGeometry(curve,22,r,8),mat(c,.68));
 m.castShadow=true;return m}
function signTexture(){
 const cv=document.createElement("canvas");cv.width=1024;cv.height=192;const g=cv.getContext("2d");
 g.fillStyle="#120d07";g.fillRect(0,0,1024,192);
 g.font="900 118px sans-serif";g.textAlign="center";
 g.strokeStyle="#7ee83a";g.lineWidth=7;g.strokeRect(14,14,996,164);
 g.shadowColor="#7ee83a";g.shadowBlur=26;g.fillStyle="#eaffd8";g.fillText("OneCorp",512,132);
 return new THREE.CanvasTexture(cv)}

/* ---- 3D colleagues: smooth sculpted faces, distinct hair/outfit per colleague ---- */
function buildPerson(id){
 const L=LOOK[id],root=new THREE.Group(),hips=new THREE.Group();root.add(hips);
 /* torso: lathe profile (waist -> chest -> shoulders), flattened front-back */
 const prof=L.female?[[.001,-.06],[.165,-.05],[.15,.12],[.122,.3],[.165,.46],[.185,.56],[.145,.64],[.065,.68]]
                    :[[.001,-.06],[.2,-.05],[.195,.14],[.185,.32],[.215,.48],[.23,.57],[.17,.65],[.075,.68]];
 const torso=lathe(prof,L.top,34,clothTexture(id,L));torso.scale.z=.74;hips.add(torso);
 hips.add(sph(.185,L.top,0,.6,0,1.05,.5,.72));                 // shoulder mass
 if(L.skirt){const sk=lathe([[.27,-.46],[.245,-.3],[.2,-.12],[.165,.02]],0x19191d,34,skirtTexture(L));
   sk.scale.z=.8;hips.add(sk)}
 if(L.scarf){const sc=new THREE.Mesh(new THREE.TorusGeometry(.135,.036,10,26),mat(L.scarf,.7));
   sc.position.y=.65;sc.rotation.x=Math.PI/2.25;sc.castShadow=true;hips.add(sc);
   const tail=box(.09,.3,.03,L.scarf,.13,.42,.17);tail.rotation.z=.1;hips.add(tail)}
 /* head: smooth oval face, aligned features, nose clear of mouth */
 const head=new THREE.Group();head.position.y=.845;head.scale.setScalar(L.female?.607:.581);hips.add(head); // heads +10% from .552/.528
 hips.add(cyl(.042,.052,.17,L.skin,0,.735,0)); // short visible neck between shoulders and head
 head.add(cyl(.05,.062,.14,L.skin,0,-.20,0));
 head.add(sph(.225,L.skin,0,0,0,L.female?.84:.92,1.16,.98));               // cranium/face, one smooth mass
 head.add(sph(.145,L.skin,0,-.145,.01,.78,.9,.8));          // jaw
 head.add(sph(.055,L.skin,0,-.23,.06,.85,.55,.7));             // chin
 [-1,1].forEach(sd=>{head.add(sph(.032,L.skin,sd*.198,-.012,-.01,.4,.8,.55))}); // ears
 /* curved face shell carrying detailed painted features, moves with the head */
 const face=new THREE.Mesh(
   new THREE.SphereGeometry(.231,36,28,Math.PI/2-.95,1.9,.5,1.85),
   new THREE.MeshStandardMaterial({map:faceTexture(id,L),transparent:true,
     roughness:.55,polygonOffset:true,polygonOffsetFactor:-2,depthWrite:false}));
 face.scale.set(L.female?.84:.92,1.16,.98);face.renderOrder=3;head.add(face);
 head.add(sph(.026,L.skin,0,-.045,.252,.62,1.35,.62));        // nose bridge+tip
 head.add(sph(.018,L.skin,0,-.088,.256,1.2,.55,.55));          // nose base
 if(L.glasses){[-1,1].forEach(sd=>{const ring=new THREE.Mesh(
   new THREE.TorusGeometry(.068,.005,8,30),mat(0x26262a,.35));
   ring.position.set(sd*.08,.02,.262);ring.scale.y=.88;head.add(ring);
   const arm=box(.008,.008,.2,0x26262a,sd*.135,.062,.16);head.add(arm)});
   head.add(box(.04,.009,.009,0x26262a,0,.055,.262))}
 if(L.beard){const b=sph(.14,0xcabfa8,0,-.205,.085,.95,1.0,.72);head.add(b);
   const mo=new THREE.Mesh(new THREE.TorusGeometry(.042,.016,8,20,Math.PI),mat(0xd8cfbc,.8));
   mo.position.set(0,-.115,.235);mo.rotation.z=Math.PI;mo.scale.y=.6;head.add(mo)}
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
 /* arms + legs: capsule limbs, elbow/knee joints */
 const arms={},legs={};
 [-1,1].forEach(sd=>{
   const sh=new THREE.Group();sh.position.set(sd*(L.female?.24:.27),.56,0);hips.add(sh);
   sh.add(limb(L.female?.062:.072,.34,L.top));
   const el=new THREE.Group();el.position.y=-.34;sh.add(el);
   el.add(limb(L.female?.048:.056,.3,L.female?L.top:L.skin));el.add(sph(.05,L.skin,0,-.32,0,.8,1.05,.85));
   for(let f=0;f<4;f++){const fg=cyl(.011,.009,.075,L.skin,-.03+f*.02,-.4,.012,7);
     fg.rotation.x=.25;el.add(fg)}
   arms[sd<0?"L":"R"]={sh,el};
   const hip=new THREE.Group();hip.position.set(sd*.125,-.04,0);hips.add(hip);
   hip.add(limb(L.skirt?.078:.095,.44,L.skirt?L.skin:L.bottom));
   const knee=new THREE.Group();knee.position.y=-.44;hip.add(knee);
   knee.add(sph(.075,L.skirt?L.skin:L.bottom,0,0,.015,1,.9,1));
   knee.add(limb(L.skirt?.058:.068,.42,L.skirt?L.skin:L.bottom));
   const shoe=box(.11,.065,.25,0x1c1c20,0,-.445,.055);knee.add(shoe);
   knee.add(sph(.055,0x1c1c20,0,-.45,.17,1,.62,1.15));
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
const deskWood=canvasTex(512,256,g=>{g.fillStyle="#96652f";g.fillRect(0,0,512,256);
 for(let j=0;j<5;j++){g.fillStyle=j%2?"#a06c38":"#8a5a2c";g.fillRect(0,j*52,512,52);
  g.fillStyle="rgba(80,48,20,.45)";g.fillRect(0,j*52,512,2)}
 for(let i=0;i<110;i++){g.strokeStyle=`rgba(120,76,36,${.15+(i%5)*.05})`;g.lineWidth=1.6;
  const y=(i*37)%256;g.beginPath();g.moveTo(0,y);
  g.bezierCurveTo(150,y+5,340,y-5,512,y+3);g.stroke()}});
const paperTex=canvasTex(128,176,g=>{g.fillStyle="#e9e0ca";g.fillRect(0,0,128,176);
 g.fillStyle="#8a7a5c";for(let i=0;i<9;i++)g.fillRect(14,22+i*16,100-(i%3)*22,4)});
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
 const top=new THREE.Mesh(new THREE.BoxGeometry(1.8,.09,.78),
   new THREE.MeshStandardMaterial({map:deskWood,roughness:.55}));
 top.position.y=.74;top.castShadow=top.receiveShadow=true;g.add(top);
 const body=new THREE.Mesh(new THREE.BoxGeometry(1.52,.62,.58),
   new THREE.MeshStandardMaterial({map:deskWood,roughness:.68}));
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
   new THREE.MeshStandardMaterial({map:paperTex,roughness:.9}));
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
 scene.add(new THREE.AmbientLight(0xffe2bc,present?.42:.29));
 const key=new THREE.DirectionalLight(0xffe4ba,present?.5:.39);
 key.position.set(4,8,7);key.castShadow=true;
 key.shadow.mapSize.set(1024,1024);scene.add(key);
 const warm=new THREE.PointLight(0xffc98a,present?.4:.31,22);
 warm.position.set(0,3.8,1.5);scene.add(warm);
 const teal=new THREE.PointLight(0x7fd8c8,present?.14:.09,16);
 teal.position.set(0,3.2,-3);scene.add(teal);
 if(present){const face=new THREE.PointLight(0xffe8cc,.3,9);
  face.position.set(0,2.1,2.6);scene.add(face)}}
function room(scene){
 const fc=document.createElement("canvas");fc.width=512;fc.height=512;const fg=fc.getContext("2d");
 fg.fillStyle="#9c6c36";fg.fillRect(0,0,512,512);
 for(let j=0;j<8;j++){fg.fillStyle=j%2?"#a5733d":"#8f6130";fg.fillRect(0,j*64,512,64);
   fg.fillStyle="rgba(90,55,22,.28)";fg.fillRect(0,j*64,512,2);
   fg.fillRect((j*173)%512,j*64,2,64);
   for(let k=0;k<26;k++){fg.fillStyle=`rgba(150,102,52,${.08+Math.random()*.12})`;
     fg.fillRect(Math.random()*512,j*64+6+Math.random()*52,30+Math.random()*90,1.4)}}
 const ftex=new THREE.CanvasTexture(fc);ftex.wrapS=ftex.wrapT=THREE.RepeatWrapping;ftex.repeat.set(2.4,1.9);
 const floor=new THREE.Mesh(new THREE.PlaneGeometry(13.8,17.6),
   new THREE.MeshStandardMaterial({map:ftex,roughness:.78}));
 floor.rotation.x=-Math.PI/2;floor.position.set(0,0,1.0);floor.receiveShadow=true;scene.add(floor);
 for(let i=0;i<3;i++){scene.add(box(1.55,.035,3.35,0x5c2019,0,.02,-2.35+i*3.45,.95));
   scene.add(box(1.69,.02,3.49,0x8f6f38,0,.005,-2.35+i*3.45,.8))}
 scene.add(box(13.8,5.2,.25,0x45301e,0,2.6,-6.85));
 scene.add(box(.25,5.2,17.6,0x3c2a1a,-6.9,2.6,1.0));
 scene.add(box(.25,5.2,17.6,0x3c2a1a,6.9,2.6,1.0));
 for(let i=0;i<4;i++){const x=-4.05+i*2.7;
   const win=new THREE.Mesh(new THREE.PlaneGeometry(2.5,1.95),
     new THREE.MeshBasicMaterial({color:0x0a1626}));
   win.position.set(x,2.22,-6.7);scene.add(win);
   scene.add(box(2.65,.07,.06,0x241809,x,3.63,-6.68));
   scene.add(box(2.65,.07,.06,0x241809,x,1.62,-6.68));
   for(let k=0;k<130;k++){const dot=new THREE.Mesh(new THREE.PlaneGeometry(.035,.05),
     new THREE.MeshBasicMaterial({color:k%4?0xe8c47c:0x9fd8e8}));
     dot.position.set(x-1.18+Math.random()*2.36,1.72+Math.random()*1.8,-6.68);scene.add(dot)}}
 const sign=new THREE.Mesh(new THREE.PlaneGeometry(3.3,.62),
   new THREE.MeshBasicMaterial({map:signTexture(),transparent:true}));
 sign.position.set(-.3,2.72,-6.66);scene.add(sign);
 [-5.55,5.55].forEach(x=>{scene.add(cyl(.2,.26,.42,0x6e3c22,x,.21,-5.8));
   scene.add(sph(.42,0x1e9a6a,x,1.0,-5.8));scene.add(sph(.3,0x17b978,x+.28,.78,-5.65))});
 [-5.35,5.35].forEach(x=>{scene.add(box(.75,1.15,1.9,0x5a5f65,x,.6,.7,.7));
   for(let i=0;i<3;i++)scene.add(box(.06,.05,.55,0x33373d,x-Math.sign(x)*.4,.36+i*.36,.2))});
 /* front rest area: rug, long sofa facing the office, armchairs, side tables, lamp */
 const lounge=new THREE.Group();lounge.position.z=-.58;lounge.scale.setScalar(.94);scene.add(lounge);
 lounge.add(box(5.6,.03,2.15,0x1f3d36,0,.015,8.45,.95));
 lounge.add(box(5.75,.018,2.3,0x8f6f38,0,.006,8.45,.8));
 const sofa=new THREE.Group();sofa.position.set(0,0,8.75);sofa.rotation.y=Math.PI;lounge.add(sofa); // facing camera so resting colleagues are visible
 sofa.add(box(3.5,.4,.88,0x3d4c30,0,.38,0,.9));
 sofa.add(box(3.5,.72,.24,0x35452a,0,.84,.36,.9));
 [-1.82,1.82].forEach(x=>sofa.add(box(.28,.62,.92,0x35452a,x,.58,0,.9)));
 [-1.12,0,1.12].forEach((x,i)=>{sofa.add(box(1.02,.16,.72,i===1?0x4a5a38:0x435434,x,.62,-.04,.92));
   const cush=box(.52,.52,.14,[0xb46a45,0x2b6a62,0xc9a15e][i],x,.88,.22,.92);cush.rotation.x=-.16;sofa.add(cush)});
 [-1.55,1.55].forEach(x=>[-.32,.32].forEach(z=>sofa.add(cyl(.035,.035,.2,0x2a1c10,x,.1,z))));
 const plaque=new THREE.Mesh(new THREE.PlaneGeometry(1.35,.34),
   new THREE.MeshBasicMaterial({map:canvasTex(512,128,g=>{g.fillStyle="#1c1c1e";g.fillRect(0,0,512,128);
     g.strokeStyle="#2dd4bf";g.lineWidth=6;g.strokeRect(8,8,496,112);
     g.fillStyle="#eaffd8";g.font="bold 64px sans-serif";g.textAlign="center";g.fillText("休息區",256,88)}),transparent:true}));
 plaque.position.set(0,.42,9.22);lounge.add(plaque);
 [-2.75,2.75].forEach(x=>{const chair=new THREE.Group();chair.position.set(x,0,8.35);
   chair.rotation.y=Math.PI+(x<0?-.5:.5);lounge.add(chair);
   chair.add(box(.95,.38,.82,0x5a4632,0,.37,0,.9));
   chair.add(box(.95,.68,.22,0x4e3c2a,0,.8,.34,.9));
   [-.55,.55].forEach(ax=>chair.add(box(.2,.55,.85,0x4e3c2a,ax,.55,0,.9)));
   chair.add(box(.62,.14,.62,0x6a543c,0,.6,-.05,.92))});
 [-2.05,2.05].forEach(x=>{lounge.add(cyl(.3,.34,.05,0x6e4a26,x,.56,9.05));
   lounge.add(cyl(.04,.05,.54,0x3a2814,x,.28,9.05));
   lounge.add(cyl(.045,.04,.1,0x2dd4bf,x+.1,.64,9.0));
   lounge.add(box(.24,.035,.32,0x8f4038,x-.08,.6,9.12))});
 lounge.add(cyl(.035,.05,1.55,0x2c2c30,-3.55,.78,9.05));
 const shade=new THREE.Mesh(new THREE.CylinderGeometry(.2,.3,.42,20,1,true),
   new THREE.MeshBasicMaterial({color:0xffd9a0,side:THREE.DoubleSide}));
 shade.position.set(-3.55,1.68,9.05);lounge.add(shade);
 const lamp=new THREE.PointLight(0xffc98a,.22,6.5);lamp.position.set(-3.55,1.6,9.05);lounge.add(lamp);
 lounge.add(cyl(.2,.26,.42,0x6e3c22,3.55,.21,9.05));
 lounge.add(sph(.4,0x1e7a52,3.55,.95,9.05));lounge.add(sph(.28,0x17a06a,3.82,.72,8.92));
 eveningLights(scene,false)}

let office=null,presenter=null;
function makeRenderer(el){
 const renderer=new THREE.WebGLRenderer({antialias:true});
 renderer.outputColorSpace=THREE.SRGBColorSpace;
 renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.03;
 renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.shadowMap.enabled=true;
 renderer.shadowMap.type=THREE.PCFSoftShadowMap;
 el.appendChild(renderer.domElement);return renderer}
function initOffice(el,colleagues,onTap){
 if(!window.THREE){el.innerHTML='<p class="hint">3D 載入失敗，請檢查網絡後重新整理。</p>';return}
 const renderer=makeRenderer(el);
 const scene=new THREE.Scene();scene.background=new THREE.Color(0x2a1a0e);
 scene.fog=new THREE.Fog(0x2a1a0e,18,34);
 const camera=new THREE.PerspectiveCamera(60,1,.1,80);
 const HOME={pos:new THREE.Vector3(0,7.7,12.3),look:new THREE.Vector3(0,-.25,.95)}; // wider + farther for spread desks
 camera.position.copy(HOME.pos);camera.lookAt(HOME.look);
 room(scene);
 const people={};
 SEATS.forEach(([id,x,z])=>{
   const c=colleagues.find(k=>k.id===id),desk=deskUnit(c);
   desk.scale.setScalar(.82);desk.position.set(x,0,z);scene.add(desk); // smaller desks
   const p=buildPerson(id);p.scale.setScalar(.90);p.position.set(x,0,z-.43); // smaller employees
   p.traverse(o=>o.userData.colleagueId=id);
   scene.add(p);people[id]={p,home:new THREE.Vector3(x,0,z-.43),seat:1,walk:null}});
 const plateBox=document.getElementById("nameplates");const plates={};
 if(plateBox){plateBox.innerHTML="";SEATS.forEach(([id,x,z])=>{const c=colleagues.find(k=>k.id===id);
   const d=document.createElement("div");d.className="nameplate";
   const wait=(window.__pendingById||{})[id]||0;
   d.innerHTML=`<i class="st ${wait?"wait":""}">${wait?"等你批准・"+wait:"待命"}</i><b>${c.name}</b><span>${c.role}</span>`;
   d.onclick=()=>onTap(id);plateBox.appendChild(d);
   plates[id]={el:d,pos:new THREE.Vector3(x===0?.98:x+Math.sign(x)*1.08,.38,z+.28)}})}
 document.querySelectorAll(".office-seg button").forEach(b=>b.onclick=()=>{
   document.querySelectorAll(".office-seg button").forEach(x=>x.classList.toggle("on",x===b));
   if(b.dataset.seg==="團隊")document.querySelector('[data-view="people"]')?.click();
   else if(b.dataset.seg==="休息區"){camera.position.set(4.8,3.7,12.4);camera.lookAt(0,.55,8.45)}
   else{camera.position.copy(HOME.pos);camera.lookAt(HOME.look)}});
 const ray=new THREE.Raycaster(),ptr=new THREE.Vector2();let downAt=0;
 renderer.domElement.addEventListener("pointerdown",()=>downAt=Date.now());
 renderer.domElement.addEventListener("pointerup",e=>{
   if(Date.now()-downAt>350)return;
   const r=renderer.domElement.getBoundingClientRect();
   ptr.set(((e.clientX-r.left)/r.width)*2-1,-((e.clientY-r.top)/r.height)*2+1);
   ray.setFromCamera(ptr,camera);
   const hit=ray.intersectObjects(scene.children,true).find(h=>h.object.userData.colleagueId);
   if(hit)onTap(hit.object.userData.colleagueId)});
 function resize(){const w=el.clientWidth,h=el.clientHeight;
   renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix()}
 new ResizeObserver(resize).observe(el);resize();
 let nextWalk=performance.now()+4500,walkCount=0;
 const REST_SEATS=[-1.12,0,1.12];
 function startWalk(now){
   const ids=Object.keys(people).filter(id=>!people[id].walk);
   const id=ids[Math.floor(Math.random()*ids.length)],w=people[id],h=w.home;
   const sideX=h.x===0?1.25:Math.sign(h.x)*.68;
   walkCount++;
   if(walkCount%2===1){ /* every other outing: rest on the front lounge sofa */
     const seatX=REST_SEATS[Math.floor(Math.random()*REST_SEATS.length)];
     w.walk={rest:true,resting:false,restUntil:0,restIdx:2,pts:[
       new THREE.Vector3(sideX,0,h.z),new THREE.Vector3(sideX,0,7.25),
       new THREE.Vector3(seatX,0,7.55),new THREE.Vector3(seatX,0,8.18),
       new THREE.Vector3(seatX,0,7.55),new THREE.Vector3(sideX,0,7.25),
       new THREE.Vector3(sideX,0,h.z),h.clone()],i:0};
   }else{
     const aisleZ=-4.7+Math.random()*6.2;
     w.walk={pts:[new THREE.Vector3(sideX,0,h.z),new THREE.Vector3(sideX,0,aisleZ),
       new THREE.Vector3(0,0,aisleZ),new THREE.Vector3(sideX,0,aisleZ),
       new THREE.Vector3(sideX,0,h.z),h.clone()],i:0};
   }
   nextWalk=now+15000+Math.random()*10000}
 const clock=new THREE.Clock();
 (function loop(){
   requestAnimationFrame(loop);
   if(!el.offsetParent)return;
   const t=clock.getElapsedTime(),now=performance.now();
   if(now>nextWalk)startWalk(now);
   Object.values(people).forEach(w=>{
     if(w.walk&&w.walk.resting){
       w.seat=Math.min(1,w.seat+.05);w.p.rotation.y=0;setPose(w.p,w.seat,t);
       const u=w.p.userData; /* relaxed on sofa, not typing */
       u.arms.L.sh.rotation.x=-.25;u.arms.R.sh.rotation.x=-.25;
       u.arms.L.el.rotation.x=-.35;u.arms.R.el.rotation.x=-.35;
       u.head.rotation.x=-.06+Math.sin(t*.7+u.phase)*.025;
       if(now>w.walk.restUntil){w.walk.resting=false;w.walk.i++}
     }else if(w.walk){
       w.seat=Math.max(0,w.seat-.04);
       const target=w.walk.pts[w.walk.i],d=target.clone().sub(w.p.position);d.y=0;
       if(w.seat<=0){
         if(d.length()<.08){
           if(w.walk.rest&&w.walk.i===w.walk.restIdx){
             w.walk.resting=true;w.walk.restUntil=now+7000+Math.random()*5000;
             w.p.rotation.y=0;
           }else if(++w.walk.i>=w.walk.pts.length){w.walk=null;w.p.rotation.y=0}
         }
         else{const dir=d.normalize();w.p.position.add(dir.multiplyScalar(.021));
           w.p.rotation.y=Math.atan2(dir.x,dir.z)}}
       setPose(w.p,w.seat,t);
     }else{w.seat=Math.min(1,w.seat+.04);setPose(w.p,w.seat,t)}});
   const w=el.clientWidth,h=el.clientHeight;
   Object.values(plates).forEach(pl=>{const v=pl.pos.clone().project(camera);
     pl.el.style.left=Math.max(30,Math.min(w-30,(v.x*.5+.5)*w))+"px";pl.el.style.top=((-v.y*.5+.5)*h)+"px";
     pl.el.style.display=v.z<1?"block":"none"});
   renderer.render(scene,camera)})();
 office={renderer,scene,camera};
}
function present(el,c){
 if(presenter){presenter.stop();presenter=null}
 el.innerHTML="";
 if(!window.THREE)return;
 const renderer=makeRenderer(el);
 const scene=new THREE.Scene();scene.background=new THREE.Color(0x2a1a0e);
 const camera=new THREE.PerspectiveCamera(40,1,.1,40);
 camera.position.set(0,1.8,4.55);camera.lookAt(0,1.12,-.5);
 for(let j=0;j<14;j++)scene.add(box(11.5,.06,.55,j%2?0xb9854a:0xa9763f,0,-.03,-3.8+j*.55,.72));
 for(let i=0;i<2;i++){scene.add(box(1.18,.035,2.7,0x5c2019,0,.02,-1.6+i*2.85,.95));
   scene.add(box(1.32,.02,2.85,0x8f6f38,0,.005,-1.6+i*2.85,.8))}
 scene.add(box(11.5,4.6,.25,0x4a3421,0,2.3,-3.7));
 for(let i=0;i<4;i++){const x=-3.9+i*2.6;
   const win=new THREE.Mesh(new THREE.PlaneGeometry(2.55,2.0),new THREE.MeshBasicMaterial({color:0x0a1626}));
   win.position.set(x,2.62,-3.56);scene.add(win);
   for(let k=0;k<130;k++){const dot=new THREE.Mesh(new THREE.PlaneGeometry(.035,.05),
     new THREE.MeshBasicMaterial({color:k%4?0xe8c47c:0x9fd8e8}));
     dot.position.set(x-1.15+Math.random()*2.3,1.78+Math.random()*1.75,-3.54);scene.add(dot)}}
 const sign=new THREE.Mesh(new THREE.PlaneGeometry(4.5,.84),
   new THREE.MeshBasicMaterial({map:signTexture(),transparent:true}));
 sign.position.set(0,3.16,-3.54);scene.add(sign);
 [["marcus",-2.95,-1.6],["nathan",2.95,-1.6]].forEach(([id,x,z])=>{
   if(id===c.id)return;
   const desk=deskUnit({id,name:id,role:""});desk.position.set(x,0,z);scene.add(desk);
   const q=buildPerson(id);q.scale.setScalar(1.14);q.position.set(x,0,z-.3);scene.add(q);setPose(q,1,0)});
 const back=deskUnit({id:"claire",name:"",role:""});
 back.position.set(0,0,-2.7);back.scale.setScalar(.92);scene.add(back);
 const p=buildPerson(c.id);p.scale.setScalar(1.28);p.position.set(0,0,-.62);scene.add(p);
 eveningLights(scene,true);
 function resize(){const w=el.clientWidth||340,h=el.clientHeight||330;
   renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix()}
 new ResizeObserver(resize).observe(el);resize();
 let alive=true;const clock=new THREE.Clock();
 (function loop(){if(!alive)return;requestAnimationFrame(loop);
   const t=clock.getElapsedTime();setPose(p,0,0);
   p.userData.legs.L.hip.rotation.x=p.userData.legs.R.hip.rotation.x=0;
   p.userData.legs.L.knee.rotation.x=p.userData.legs.R.knee.rotation.x=0;
   p.userData.arms.L.sh.rotation.x=.1+Math.sin(t*1.3)*.07;
   p.userData.arms.R.sh.rotation.x=.1-Math.sin(t*1.3)*.07;
   p.userData.arms.L.sh.rotation.z=-.5;p.userData.arms.R.sh.rotation.z=.5;
   p.userData.arms.L.el.rotation.x=p.userData.arms.R.el.rotation.x=-.22;
   p.userData.head.rotation.y=Math.sin(t*.6)*.1;
   renderer.render(scene,camera)})();
 presenter={stop(){alive=false;renderer.dispose()}};
}
window.OneCorp3D={initOffice,present,LOOK};
})();
