"use strict";
/* OneCorp 3D office — Three.js. Pixel-art 2D colleagues (style 3), wide desk spacing, dim warm evening light.
   11 colleagues seated working, occasional aisle walk, tap -> presentation scene. */
(function(){
const LOOK={
 claire:{skin:0xf3cda6,hair:0xd9b36c,style:"waves",top:0x2b3a63,bottom:0x232a3d,female:1,lips:0xb96a5e,eye:0x4a6a5e},
 marcus:{skin:0xe9ba8e,hair:0x2b2118,style:"short",top:0x36455a,bottom:0x262a32},
 evelyn:{skin:0xf5d0ac,hair:0x2a1d17,style:"bob",top:0x20663f,bottom:0x191919,skirt:1,glasses:1,female:1,lips:0xa85a50,eye:0x3a2a20},
 alan:{skin:0xdaa26e,hair:0x3a2c1e,style:"short",top:0x435f4e,bottom:0x30362e,glasses:1},
 vance:{skin:0xecc49c,hair:0xd8d2c2,style:"hat",top:0x7e2f2f,bottom:0x322a3e,beard:1},
 nathan:{skin:0xeebd94,hair:0x201914,style:"short",top:0x21505f,bottom:0x26333d},
 lucas:{skin:0xf0c298,hair:0x4a2f1a,style:"messy",top:0x743434,bottom:0x322e34},
 victoria:{skin:0xcb8d60,hair:0x2c1e13,style:"pony",top:0xa03e72,skirt:1,bottom:0x3d332b,freckle:1,female:1,lips:0xa85a52},
 harrison:{skin:0xe9c0a0,hair:0xd8d2c2,style:"grey",top:0x315c4b,bottom:0x2e2e38,glasses:1},
 sophie:{skin:0xf7d4b2,hair:0x3d2619,style:"bun",top:0x8f4038,skirt:1,bottom:0x372a30,scarf:0xe07856,female:1,lips:0xb96a5e},
 ryan:{skin:0xda9c6a,hair:0x201812,style:"sport",top:0x21506e,bottom:0x1e2e26}};
const SEATS=[ // screenshot layout, generous spacing: Claire centre back, wide columns
 ["claire",0,-4.15],
 ["marcus",-2.9,-3.0],["nathan",2.9,-3.0],
 ["evelyn",-2.9,-1.5],["lucas",2.9,-1.5],
 ["alan",-2.9,0],["victoria",2.9,0],
 ["vance",-2.9,1.5],["harrison",2.9,1.5],
 ["sophie",-2.9,3.0],["ryan",2.9,3.0]];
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
function lathe(pts,c,seg=26){
 const v=pts.map(p=>new THREE.Vector2(Math.max(p[0],.001),p[1]));
 const m=new THREE.Mesh(new THREE.LatheGeometry(v,seg),mat(c,.6));
 m.castShadow=true;return m}
function signTexture(){
 const cv=document.createElement("canvas");cv.width=1024;cv.height=192;const g=cv.getContext("2d");
 g.fillStyle="#120d07";g.fillRect(0,0,1024,192);
 g.font="900 118px sans-serif";g.textAlign="center";
 g.strokeStyle="#5fae2e";g.lineWidth=7;g.strokeRect(14,14,996,164);
 g.shadowColor="#5fae2e";g.shadowBlur=18;g.fillStyle="#dff5c4";g.fillText("OneCorp",512,132);
 return new THREE.CanvasTexture(cv)}

/* ---- Pixel-art 2D colleagues (style 3): hand-plotted sprites on a 40px grid,
   nearest-neighbour scaling, distinct hair/outfit/face per colleague ---- */
const hex=n=>"#"+n.toString(16).padStart(6,"0");
function shade(n,f){const r=(n>>16)&255,g=(n>>8)&255,b=n&255;
 return `rgb(${Math.round(r*f)},${Math.round(g*f)},${Math.round(b*f)})`}
function pixelTexture(id,mode,frame){
 const L=LOOK[id],W=40,H=mode==="stand"?60:42,S=6;
 const cv=document.createElement("canvas");cv.width=W*S;cv.height=H*S;
 const g=cv.getContext("2d");
 const px=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(x*S,y*S,w*S,h*S)};
 const skin=hex(L.skin),skinD=shade(L.skin,.82),hair=hex(L.hair),hairD=shade(L.hair,.72),
       hairL=shade(L.hair,1.18),top=hex(L.top),topD=shade(L.top,.7),topL=shade(L.top,1.22),
       bot=hex(L.bottom),lip=hex(L.lips||0x9a5f52);
 const blink=frame===2, typeArm=frame===1?1:0;
 /* ---- back hair (behind body) ---- */
 const backHair=(x0,x1,y1,wave)=>{
   for(let y=4;y<y1;y++){const o=wave?Math.round(Math.sin(y*.55)*1):0;
     px(x0+o,y,3,1,hair);px(x1-2-o,y,3,1,hairD);
     px(x0+1+o,y,1,1,hairL)}}
 if(L.style==="waves")backHair(7,33,mode==="stand"?40:38,1);
 if(L.style==="bob")backHair(8,32,26,0);
 if(L.style==="pony"){for(let y=8;y<36;y++)px(29+Math.round(Math.sin(y*.4)),y,4,1,y%3?hair:hairD)}
 if(L.style==="bun")backHair(9,31,20,0);
 /* ---- legs / skirt (standing) ---- */
 if(mode==="stand"){
   if(L.skirt){
     for(let y=37;y<46;y++){const w=14+(y-37);px(20-w/2,y,w,1,y>43?shade(0x1a1a1e,1.25):"#1a1a1e")}
     px(15,46,4,9,skin);px(21,46,4,9,skin);px(18,46,1,9,skinD);px(24,46,1,9,skinD);
   }else{
     px(13,37,6,18,bot);px(21,37,6,18,bot);
     px(18,37,1,18,shade(L.bottom,.65));px(26,37,1,18,shade(L.bottom,.65));
     px(13,37,14,2,shade(L.bottom,1.25));
   }
   px(12,55,7,3,"#201d20");px(21,55,7,3,"#201d20");
   px(12,55,7,1,"#3a363c");px(21,55,7,1,"#3a363c");
 }
 /* ---- torso ---- */
 for(let y=23;y<38;y++){
   const t=(y-23)/14, half=Math.round(10-(L.female?3.2:2)*Math.sin(Math.min(t*1.15,1)*Math.PI*.62));
   px(20-half,y,half*2,1,top);px(20+half-2,y,2,1,topD);px(20-half,y,1,1,topL)}
 px(16,23,8,1,topD);                       // collar line
 px(17,24,6,1,"#ece4d2");px(18,25,4,1,"#ece4d2");px(19,26,2,2,"#ece4d2"); // shirt V
 px(19,29,2,8,topD);                       // placket shade
 if(L.scarf){px(14,22,12,3,hex(L.scarf));px(23,25,3,6,hex(L.scarf));px(23,25,1,6,shade(L.scarf,1.2))}
 /* ---- arms ---- */
 if(mode==="stand"){
   px(8,24,3,11,top);px(29,24,3,11,topD);
   px(8,24,1,11,topL);
   px(8,35,3,3,skin);px(29,35,3,3,skin);   // hands
 }else{ /* seated: forearms forward onto desk, typing frames */
   px(7,24,4,9,top);px(29,24,4,9,topD);
   px(9,33+typeArm,7,3,top);px(24,34-typeArm,7,3,topD);
   px(15,33+typeArm,4,3,skin);px(21,34-typeArm,4,3,skin);
 }
 /* ---- neck + face ---- */
 px(17,20,6,4,skinD);
 const faceRows=[[12,16],[11,18],[11,18],[11,18],[11,18],[11,18],[12,16],[12,16],[13,14],[15,10],[17,6]];
 faceRows.forEach((r,i)=>{px(r[0],6+i,r[1],1,skin);px(r[0]+r[1]-2,6+i,2,1,skinD)});
 /* brows, eyes (lash, white, iris, highlight), nose, lips, blush */
 const browC=(L.style==="hat"||L.style==="grey")?"#8a8272":hairD;
 px(14,10,4,1,browC);px(22,10,4,1,browC);
 [14,22].forEach(x=>{
   if(blink){px(x,13,4,1,"#3a2a22")}
   else{px(x,11,4,1,"#2e2118");px(x,12,4,2,"#fbf6ee");
     px(x+1,12,2,2,hex(L.eye||0x2e2118));px(x+1,12,1,1,"#ffffff")}});
 px(19,14,1,2,skinD);px(19,16,2,1,skinD);   // nose
 if(L.female){px(13,15,3,2,"rgba(232,140,120,.55)");px(24,15,3,2,"rgba(232,140,120,.55)")}
 px(18,18,4,1,lip);px(18,19,4,1,shade(L.lips||0x9a5f52,.85)); // lips clear of nose
 if(L.freckle)[14,16,23,25].forEach(x=>px(x,15,1,1,"#8a5a3a"));
 if(L.beard){for(let y=16;y<23;y++){const w=y<19?12:10;px(20-w/2,y,3,1,"#b8ae9c");px(20+w/2-3,y,3,1,"#a29884")}
   px(16,21,8,2,"#b8ae9c");px(18,18,4,1,lip)}
 if(L.glasses){[13,21].forEach(x=>{px(x,11,6,1,"#26262a");px(x,14,6,1,"#26262a");
   px(x,12,1,2,"#26262a");px(x+5,12,1,2,"#26262a")});px(19,12,2,1,"#26262a")}
 /* ---- front hair by style ---- */
 const cap=(y0,y1)=>{for(let y=y0;y<y1;y++){const w=y===y0?10:y===y0+1?14:16;px(20-w/2,y,w,1,hair);
   px(20-w/2,y,3,1,hairL);px(20+w/2-3,y,3,1,hairD)}};
 switch(L.style){
  case "waves":cap(2,6);px(19,6,2,2,skin);px(12,6,5,2,hair);px(23,6,5,2,hairD);
    for(let y=7;y<34;y++){const o=Math.round(Math.sin(y*.55)*1);
      px(9+o,y,2,1,hair);px(29-o,y,2,1,hairD);if(y%3)px(9+o,y,1,1,hairL)}break;
  case "bob":cap(2,6);px(19,6,2,2,skin);px(12,6,5,2,hair);px(23,6,5,2,hairD);
    for(let y=7;y<23;y++){const inset=y>19?1:0;px(10+inset,y,3,1,hair);px(27-inset,y,3,1,hairD);
      if(y%3)px(11+inset,y,1,1,hairL)}break;
  case "pony":cap(2,7);px(12,7,16,1,hair);px(27,5,4,3,"#c94f7c");break;
  case "bun":cap(2,7);px(12,7,16,1,hair);
    px(16,0,8,3,hair);px(17,0,3,1,hairL);px(11,8,2,6,hair);px(27,8,2,6,hairD);break;
  case "hat":px(6,6,28,2,"#3a2c4e");px(6,7,28,1,"#2c213c");
    px(13,0,14,6,"#46365c");px(13,0,4,6,"#554572");px(13,4,14,2,"#c9a15e");break;
  case "messy":cap(3,7);[[11,1],[15,0],[20,0],[25,1],[28,3]].forEach(p=>px(p[0],p[1],3,4,hair));
    px(12,7,6,1,hair);px(23,7,5,1,hairD);break;
  case "grey":cap(2,6);px(12,6,16,1,hair);px(10,7,2,5,hair);px(28,7,2,5,hairD);break;
  case "sport":cap(2,6);px(12,6,16,1,hairD);break;
  default:cap(2,6);px(12,6,17,1,hair);px(24,7,4,2,hairD);
 }
 const tex=new THREE.CanvasTexture(cv);
 tex.magFilter=THREE.NearestFilter;tex.minFilter=THREE.LinearMipmapLinearFilter;
 tex.encoding=THREE.sRGBEncoding;
 return tex}
function buildPerson(id){
 const root=new THREE.Group();
 const tex={seat0:pixelTexture(id,"seat",0),seat1:pixelTexture(id,"seat",1),
   stand:pixelTexture(id,"stand",0),blink:pixelTexture(id,"stand",2)};
 const matSpr=new THREE.SpriteMaterial({map:tex.seat0,transparent:true});
 const spr=new THREE.Sprite(matSpr);
 spr.scale.set(1.28,1.35,1);spr.position.y=1.34;
 root.add(spr);
 root.userData={id,spr,matSpr,tex,phase:Math.random()*9,frame:-1};
 return root}
function setPose(p,seat,t){
 const u=p.userData;
 if(seat>0.5){ /* seated typing, alternate pixel frames */
   const f=Math.floor(t*2.4+u.phase)%2;
   if(u.frame!==f){u.matSpr.map=f?u.tex.seat1:u.tex.seat0;u.frame=f}
   u.spr.scale.set(1.28,1.35,1);
   u.spr.position.y=1.34+Math.sin(t*1.6+u.phase)*.012;
 }else{ /* standing / walking, gentle bob, occasional blink */
   const blink=Math.floor(t*.7+u.phase)%7===0;
   const key=blink?3:2;
   if(u.frame!==key){u.matSpr.map=blink?u.tex.blink:u.tex.stand;u.frame=key}
   u.spr.scale.set(.95,1.42,1);
   u.spr.position.y=.73+Math.abs(Math.sin(t*5+u.phase))*.035;
 }
}
function deskUnit(c){
 const g=new THREE.Group();
 g.add(box(1.9,.08,.88,0x6e4c28,0,.74,0,.5));
 g.add(box(1.8,.6,.74,0x503618,0,.37,0,.65));
 g.add(box(1.86,.04,.05,0xa8874e,0,.67,.42,.45));
 const mon=box(.6,.38,.035,0x11151b,.4,1.07,-.12);mon.rotation.y=-.18;g.add(mon);
 const scr=new THREE.Mesh(new THREE.PlaneGeometry(.54,.32),
   new THREE.MeshBasicMaterial({color:0x16302e}));
 scr.position.set(.4,1.07,-.142);scr.rotation.y=Math.PI-.18;g.add(scr);
 g.add(box(.48,.025,.17,0x1e2229,-.05,.795,.12));
 g.add(box(.32,.012,.44,0xd9cfb8,-.58,.79,.05));
 g.add(cyl(.045,.04,.1,0xcfc6b4,.74,.83,.18));
 const chair=new THREE.Group();chair.position.set(0,0,-1.0);
 chair.add(box(.54,.07,.48,0x26262e,0,.5,0));chair.add(box(.54,.6,.07,0x26262e,0,.87,-.23));
 chair.add(cyl(.035,.035,.46,0x454a52,0,.25,0));g.add(chair);
 g.traverse(o=>o.userData.colleagueId=c.id);
 return g}
function eveningLights(scene,present){
 scene.add(new THREE.AmbientLight(0xffd9ae,present?.4:.26));
 const key=new THREE.DirectionalLight(0xffdfb4,present?.52:.36);
 key.position.set(4,8,7);key.castShadow=true;
 key.shadow.mapSize.set(1024,1024);scene.add(key);
 const warm=new THREE.PointLight(0xffc98a,present?.32:.3,20);
 warm.position.set(0,3.8,1.5);scene.add(warm);
 const teal=new THREE.PointLight(0x7fd8c8,.14,16);
 teal.position.set(0,3.2,-3);scene.add(teal)}
function room(scene){
 const floor=new THREE.Group();
 for(let j=0;j<24;j++)floor.add(box(12.6,.06,.55,j%2?0x4e351d:0x463017,0,-.03,-6.3+j*.55,.72));
 for(let i=0;i<9;i++)floor.add(box(.03,.062,13,0x54381c,-5.6+i*1.4,-.028,0,.8));
 scene.add(floor);
 for(let i=0;i<3;i++){scene.add(box(1.5,.035,3.1,0x5c2019,0,.02,-3.4+i*3.4,.95));
   scene.add(box(1.64,.02,3.24,0x8f6f38,0,.005,-3.4+i*3.4,.8))}
 scene.add(box(12.6,4.8,.25,0x2e2015,0,2.4,-6.35));
 scene.add(box(.25,4.8,13.2,0x2f2116,-6.3,2.4,0));
 scene.add(box(.25,4.8,13.2,0x2f2116,6.3,2.4,0));
 for(let i=0;i<4;i++){const x=-4.35+i*2.9;
   const win=new THREE.Mesh(new THREE.PlaneGeometry(2.65,1.7),
     new THREE.MeshBasicMaterial({color:0x0a1626}));
   win.position.set(x,2.7,-6.2);scene.add(win);
   scene.add(box(2.8,.07,.06,0x241809,x,3.78,-6.18));
   scene.add(box(2.8,.07,.06,0x241809,x,1.92,-6.18));
   for(let k=0;k<24;k++){const dot=new THREE.Mesh(new THREE.PlaneGeometry(.04,.055),
     new THREE.MeshBasicMaterial({color:k%3?0xd9b978:0x8fd8c8}));
     dot.position.set(x-1.25+Math.random()*2.5,2.05+Math.random()*1.55,-6.18);scene.add(dot)}}
 const sign=new THREE.Mesh(new THREE.PlaneGeometry(3.1,.58),
   new THREE.MeshBasicMaterial({map:signTexture(),transparent:true}));
 sign.position.set(0,3.85,-6.16);scene.add(sign);
 [-5.25,5.25].forEach(x=>{scene.add(cyl(.2,.26,.42,0x6e3c22,x,.21,-5.3));
   scene.add(sph(.42,0x176b4c,x,1.0,-5.3));scene.add(sph(.3,0x1d7d58,x+.28,.78,-5.15))});
 [-5.75,5.75].forEach(x=>{scene.add(box(.75,1.05,1.7,0x555a60,x,.53,.9,.7));
   for(let i=0;i<3;i++)scene.add(box(.06,.05,.5,0x33373d,x-Math.sign(x)*.39,.3+i*.32,.9))});
 const sofa=new THREE.Group();sofa.position.set(-4.5,0,4.9);sofa.rotation.y=.25;
 sofa.add(box(1.9,.42,.8,0x3d4c30,0,.36,0,.85));sofa.add(box(1.9,.65,.22,0x3d4c30,0,.8,-.32,.85));
 scene.add(sofa);
 [-2.6,2.6].forEach(x=>{for(let i=0;i<3;i++){
   const lamp=box(1.05,.045,.32,0xd8c39a,x,4.55,-3.9+i*3.1);
   lamp.material=new THREE.MeshBasicMaterial({color:0xcbb489});scene.add(lamp)}});
 eveningLights(scene,false)}

let office=null,presenter=null;
function makeRenderer(el){
 const renderer=new THREE.WebGLRenderer({antialias:true});
 renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.shadowMap.enabled=true;
 renderer.shadowMap.type=THREE.PCFSoftShadowMap;
 if(THREE.ACESFilmicToneMapping!==undefined){
   renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=.8}
 if(THREE.sRGBEncoding!==undefined)renderer.outputEncoding=THREE.sRGBEncoding;
 el.appendChild(renderer.domElement);return renderer}
function initOffice(el,colleagues,onTap){
 if(!window.THREE){el.innerHTML='<p class="hint">3D 載入失敗，請檢查網絡後重新整理。</p>';return}
 const renderer=makeRenderer(el);
 const scene=new THREE.Scene();scene.background=new THREE.Color(0x1c120a);
 scene.fog=new THREE.Fog(0x1c120a,16,30);
 const camera=new THREE.PerspectiveCamera(46,1,.1,60);
 const HOME={pos:new THREE.Vector3(0,6.7,12.3),look:new THREE.Vector3(0,.1,-.7)};
 camera.position.copy(HOME.pos);camera.lookAt(HOME.look);
 room(scene);
 const people={};
 SEATS.forEach(([id,x,z])=>{
   const c=colleagues.find(k=>k.id===id),desk=deskUnit(c);
   desk.position.set(x,0,z);scene.add(desk);
   const p=buildPerson(id);p.position.set(x,0,z-.28);
   p.traverse(o=>o.userData.colleagueId=id);
   scene.add(p);people[id]={p,home:new THREE.Vector3(x,0,z-.28),seat:1,walk:null}});
 const plateBox=document.getElementById("nameplates");const plates={};
 if(plateBox){plateBox.innerHTML="";SEATS.forEach(([id,x,z])=>{const c=colleagues.find(k=>k.id===id);
   const d=document.createElement("div");d.className="nameplate";
   const wait=(window.__pendingById||{})[id]||0;
   d.innerHTML=`<i class="st ${wait?"wait":""}">${wait?"等你批准・"+wait:"待命"}</i><b>${c.name}</b><span>${c.role}</span>`;
   d.onclick=()=>onTap(id);plateBox.appendChild(d);
   plates[id]={el:d,pos:new THREE.Vector3(x===0?0:x-Math.sign(x)*.62,.58,z+.72)}})}
 document.querySelectorAll(".office-seg button").forEach(b=>b.onclick=()=>{
   document.querySelectorAll(".office-seg button").forEach(x=>x.classList.toggle("on",x===b));
   if(b.dataset.seg==="團隊")document.querySelector('[data-view="people"]')?.click();
   else if(b.dataset.seg==="休息區"){camera.position.set(-4.0,3.6,8.4);camera.lookAt(-4.2,.6,3.6)}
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
 let nextWalk=performance.now()+6000;
 function startWalk(now){
   const ids=Object.keys(people).filter(id=>!people[id].walk);
   const id=ids[Math.floor(Math.random()*ids.length)],w=people[id],h=w.home;
   const sideX=h.x===0?1.25:h.x-Math.sign(h.x)*1.7;
   const aisleZ=-4.4+Math.random()*5.2;
   w.walk={pts:[new THREE.Vector3(sideX,0,h.z),new THREE.Vector3(0,0,aisleZ),
     new THREE.Vector3(0,0,h.z),new THREE.Vector3(sideX,0,h.z),h.clone()],i:0};
   nextWalk=now+11000+Math.random()*9000}
 const clock=new THREE.Clock();
 (function loop(){
   requestAnimationFrame(loop);
   if(!el.offsetParent)return;
   const t=clock.getElapsedTime(),now=performance.now();
   if(now>nextWalk)startWalk(now);
   Object.values(people).forEach(w=>{
     if(w.walk){
       w.seat=Math.max(0,w.seat-.04);
       const target=w.walk.pts[w.walk.i],d=target.clone().sub(w.p.position);d.y=0;
       if(w.seat<=0){
         if(d.length()<.08){if(++w.walk.i>=w.walk.pts.length){w.walk=null;w.p.rotation.y=0}}
         else{const dir=d.normalize();w.p.position.add(dir.multiplyScalar(.021));
           w.p.rotation.y=Math.atan2(dir.x,dir.z)}}
       setPose(w.p,w.seat,t);
     }else{w.seat=Math.min(1,w.seat+.04);setPose(w.p,w.seat,t)}});
   const w=el.clientWidth,h=el.clientHeight;
   Object.values(plates).forEach(pl=>{const v=pl.pos.clone().project(camera);
     pl.el.style.left=((v.x*.5+.5)*w)+"px";pl.el.style.top=((-v.y*.5+.5)*h)+"px";
     pl.el.style.display=v.z<1?"block":"none"});
   renderer.render(scene,camera)})();
 office={renderer,scene,camera};
}
function present(el,c){
 if(presenter){presenter.stop();presenter=null}
 el.innerHTML="";
 if(!window.THREE)return;
 const renderer=makeRenderer(el);
 const scene=new THREE.Scene();scene.background=new THREE.Color(0x1c120a);
 const camera=new THREE.PerspectiveCamera(40,1,.1,40);
 camera.position.set(0,1.55,5.2);camera.lookAt(0,1.0,-.6);
 for(let j=0;j<14;j++)scene.add(box(11.5,.06,.55,j%2?0x4e351d:0x463017,0,-.03,-3.8+j*.55,.72));
 for(let i=0;i<2;i++){scene.add(box(1.5,.035,2.7,0x5c2019,0,.02,-1.6+i*2.85,.95));
   scene.add(box(1.64,.02,2.85,0x8f6f38,0,.005,-1.6+i*2.85,.8))}
 scene.add(box(11.5,4.6,.25,0x2e2015,0,2.3,-3.7));
 for(let i=0;i<4;i++){const x=-3.9+i*2.6;
   const win=new THREE.Mesh(new THREE.PlaneGeometry(2.4,1.65),new THREE.MeshBasicMaterial({color:0x0a1626}));
   win.position.set(x,2.72,-3.56);scene.add(win);
   for(let k=0;k<26;k++){const dot=new THREE.Mesh(new THREE.PlaneGeometry(.045,.06),
     new THREE.MeshBasicMaterial({color:k%3?0xd9b978:0x8fd8c8}));
     dot.position.set(x-1.1+Math.random()*2.2,2.02+Math.random()*1.4,-3.54);scene.add(dot)}}
 const sign=new THREE.Mesh(new THREE.PlaneGeometry(3.0,.56),
   new THREE.MeshBasicMaterial({map:signTexture(),transparent:true}));
 sign.position.set(0,3.78,-3.54);scene.add(sign);
 [["marcus",-3.3,-1.6],["nathan",3.3,-1.6]].forEach(([id,x,z])=>{
   if(id===c.id)return;
   const desk=deskUnit({id,name:id,role:""});desk.position.set(x,0,z);scene.add(desk);
   const q=buildPerson(id);q.position.set(x,0,z-.28);scene.add(q);setPose(q,1,0)});
 const back=deskUnit({id:"claire",name:"",role:""});
 back.position.set(0,0,-2.7);back.scale.setScalar(.92);scene.add(back);
 const p=buildPerson(c.id);p.scale.setScalar(2.12);p.position.set(0,0,-.35);scene.add(p);
 eveningLights(scene,true);
 function resize(){const w=el.clientWidth||340,h=el.clientHeight||330;
   renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix()}
 new ResizeObserver(resize).observe(el);resize();
 let alive=true;const clock=new THREE.Clock();
 (function loop(){if(!alive)return;requestAnimationFrame(loop);
   const t=clock.getElapsedTime();setPose(p,0,t);
   renderer.render(scene,camera)})();
 presenter={stop(){alive=false;renderer.dispose()}};
}
window.OneCorp3D={initOffice,present,LOOK};
})();
