"use strict";
/* OneCorp 3D office — Three.js. 3D colleagues, wide desk spacing, dim warm evening light.
   11 colleagues seated working, occasional aisle walk, tap -> presentation scene. */
(function(){
const LOOK={
 claire:{skin:0xf3cda6,hair:0xd9b36c,style:"waves",top:0x2b3a63,bottom:0x232a3d,female:1,lips:0xb96a5e,eye:0x4a6a5e},
 marcus:{skin:0xe9ba8e,hair:0x2b2118,style:"short",top:0x36455a,bottom:0x262a32},
 evelyn:{skin:0xf5d0ac,hair:0x1c1410,style:"bob",top:0x14532d,bottom:0x191919,skirt:1,glasses:1,female:1,lips:0xa85a50,eye:0x3a2a20},
 alan:{skin:0xdaa26e,hair:0x3a2c1e,style:"short",top:0x435f4e,bottom:0x30362e,glasses:1},
 vance:{skin:0xecc49c,hair:0xd8d2c2,style:"hat",top:0x7e2f2f,bottom:0x322a3e,beard:1},
 nathan:{skin:0xeebd94,hair:0x201914,style:"short",top:0x21505f,bottom:0x26333d},
 lucas:{skin:0xf0c298,hair:0x4a2f1a,style:"messy",top:0x743434,bottom:0x322e34},
 victoria:{skin:0xcb8d60,hair:0x2c1e13,style:"pony",top:0xa03e72,skirt:1,bottom:0x3d332b,freckle:1,female:1,lips:0xa85a52},
 harrison:{skin:0xe9c0a0,hair:0xd8d2c2,style:"grey",top:0x315c4b,bottom:0x2e2e38,glasses:1},
 sophie:{skin:0xf7d4b2,hair:0x3d2619,style:"bun",top:0x8f4038,skirt:1,bottom:0x372a30,scarf:0xe07856,female:1,lips:0xb96a5e},
 ryan:{skin:0xda9c6a,hair:0x201812,style:"sport",top:0x21506e,bottom:0x1e2e26}};
const SEATS=[ // screenshot layout, generous spacing: Claire centre back, wide columns
 ["claire",0,-3.35],
 ["marcus",-2.08,-2.15],["nathan",2.08,-2.15],
 ["evelyn",-2.08,-0.55],["lucas",2.08,-0.55],
 ["alan",-2.08,.5],["victoria",2.08,.5],
 ["vance",-2.08,2.5],["harrison",2.08,2.5],
 ["sophie",-2.08,3.95],["ryan",2.08,3.95]];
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
 g.strokeStyle="#7ee83a";g.lineWidth=7;g.strokeRect(14,14,996,164);
 g.shadowColor="#7ee83a";g.shadowBlur=26;g.fillStyle="#eaffd8";g.fillText("OneCorp",512,132);
 return new THREE.CanvasTexture(cv)}

/* ---- 3D colleagues: smooth sculpted faces, distinct hair/outfit per colleague ---- */
function buildPerson(id){
 const L=LOOK[id],root=new THREE.Group(),hips=new THREE.Group();root.add(hips);
 /* torso: lathe profile (waist -> chest -> shoulders), flattened front-back */
 const prof=L.female?[[.001,-.06],[.185,-.05],[.175,.12],[.145,.3],[.185,.46],[.205,.56],[.16,.64],[.07,.68]]
                    :[[.001,-.06],[.2,-.05],[.195,.14],[.185,.32],[.215,.48],[.23,.57],[.17,.65],[.075,.68]];
 const torso=lathe(prof,L.top);torso.scale.z=.74;hips.add(torso);
 hips.add(sph(.2,L.top,0,.6,0,1.12,.52,.74));                 // shoulder mass
 const shirt=lathe([[.001,.34],[.085,.36],[.06,.52],[.028,.63]],0xece4d2);
 shirt.scale.z=.5;shirt.position.z=.1;if(!L.skirt)hips.add(shirt);        // shirt V
 if(L.skirt){const sk=lathe([[.34,-.52],[.3,-.34],[.235,-.14],[.19,.02]],0x19191d);
   sk.scale.z=.8;hips.add(sk)}
 if(L.scarf){const sc=new THREE.Mesh(new THREE.TorusGeometry(.145,.048,10,26),mat(L.scarf,.7));
   sc.position.y=.65;sc.rotation.x=Math.PI/2.25;sc.castShadow=true;hips.add(sc);
   const tail=box(.09,.3,.03,L.scarf,.13,.42,.17);tail.rotation.z=.1;hips.add(tail)}
 /* head: smooth oval face, aligned features, nose clear of mouth */
 const head=new THREE.Group();head.position.y=.88;hips.add(head);
 head.add(cyl(.065,.078,.16,L.skin,0,-.18,0));
 head.add(sph(.225,L.skin,0,0,0,.92,1.13,.98));
 head.add(sph(.03,L.skin,0,-.04,.258,.68,1.3,.68));          // nose bridge+tip
 head.add(sph(.02,L.skin,0,-.085,.262,1.15,.55,.6));           // nose base
 const eyeC=L.eye||0x2a2018;
 [-1,1].forEach(sd=>{
   head.add(sph(.04,0xfbf6ee,sd*.076,.035,.246,1,1.2,.45));  // eye white
   head.add(sph(.026,eyeC,sd*.076,.035,.264,1,1.3,.45));      // iris
   const lash=box(.072,.012,.012,0x1c1410,sd*.076,.082,.262);lash.rotation.z=sd*.1;head.add(lash);
   head.add(sph(.009,0xffffff,sd*.068,.058,.28,1,1,.5));      // highlight
   const brow=box(.08,.015,.014,(L.style==="hat"||L.style==="grey")?0x8a8272:L.hair,sd*.08,.1,.25);
   brow.rotation.z=sd*-.07;head.add(brow);
   head.add(sph(.035,L.skin,sd*.2,-.01,0,.42,.82,.58));       // ears
   if(L.female)head.add(sph(.032,0xe88c78,sd*.125,-.065,.225,1.15,.7,.35)); // blush
 });
 const lips=new THREE.Mesh(new THREE.TorusGeometry(.04,.013,8,22,Math.PI),mat(L.lips||0x9a5f52,.5));
 lips.position.set(0,-.135,.242);lips.rotation.z=Math.PI;lips.scale.y=.72;head.add(lips);
 if(L.freckle)[-.115,-.07,.07,.115].forEach(x=>head.add(sph(.008,0x8a5a3a,x,-.055,.25,1,1,.5)));
 if(L.glasses){[-1,1].forEach(sd=>{const ring=new THREE.Mesh(
   new THREE.TorusGeometry(.047,.007,8,26),mat(0x26262a,.4));
   ring.position.set(sd*.078,.035,.27);ring.scale.y=.82;head.add(ring)});
   head.add(box(.045,.01,.01,0x26262a,0,.05,.27))}
 if(L.beard){const b=sph(.155,0xb8ae9c,0,-.17,.1,.98,1.05,.78);head.add(b);
   const m2=lips.clone();m2.position.z=.252;head.add(m2)}
 /* hair: partial-sphere cap swept back + style pieces, face stays clear */
 const capGeo=new THREE.SphereGeometry(.238,28,20,0,Math.PI*2,0,Math.PI*.58);
 const cap=new THREE.Mesh(capGeo,mat(L.hair,.72));
 cap.scale.set(.96,1.1,1.02);cap.position.set(0,.035,-.028);cap.rotation.x=-.32;
 cap.castShadow=true;head.add(cap);
 const backHair=(len,rad)=>{const b=cyl(rad,rad*1.18,len,L.hair,0,-len/2+.08,-.145,18);
   b.scale.z=.6;head.add(b)};
 if(L.style==="waves"){backHair(.68,.2);
   [-1,1].forEach(sd=>{for(let i=0;i<3;i++)
     head.add(sph(.075-i*.008,L.hair,sd*(.2+Math.sin(i*1.4)*.018),-.12-i*.2,-.01,.85,1.25,.85))})}
 if(L.style==="bob"){backHair(.52,.21);
   [-1,1].forEach(sd=>{const side=cyl(.062,.082,.52,L.hair,sd*.2,-.18,-.02,14);side.scale.z=.75;head.add(side);
     head.add(sph(.07,L.hair,sd*.2,-.43,-.02,.9,.7,.8))});
   [-1,1].forEach(sd=>head.add(sph(.085,L.hair,sd*.13,.16,.14,1.1,.8,.8)))}
 if(L.style==="bun"){backHair(.2,.19);head.add(sph(.105,L.hair,0,.27,-.1,1,.9,1));
   [-1,1].forEach(sd=>head.add(cyl(.04,.05,.2,L.hair,sd*.2,-.04,-.02,10)))}
 if(L.style==="pony"){const p=cyl(.06,.035,.55,L.hair,.05,-.28,-.24,12);
   p.rotation.x=.22;p.rotation.z=-.12;head.add(p);
   head.add(sph(.045,0xc94f7c,.02,.2,-.19))}
 if(L.style==="hat"){head.add(cyl(.31,.33,.035,0x3a2c4e,0,.18,0,26));
   head.add(cyl(.135,.195,.3,0x46365c,0,.34,0,20));
   head.add(cyl(.2,.205,.06,0xc9a15e,0,.22,0,20))}
 if(L.style==="messy")for(let i=0;i<5;i++)
   head.add(sph(.072,L.hair,-.13+i*.065,.21,-.04+((i%2)*.05),1,1.15,1));
 if(L.style==="grey")[-1,1].forEach(sd=>head.add(cyl(.045,.055,.22,L.hair,sd*.2,-.02,-.03,10)));
 /* arms + legs: capsule limbs, elbow/knee joints */
 const arms={},legs={};
 [-1,1].forEach(sd=>{
   const sh=new THREE.Group();sh.position.set(sd*.28,.56,0);hips.add(sh);
   sh.add(limb(.075,.34,L.top));
   const el=new THREE.Group();el.position.y=-.34;sh.add(el);
   el.add(limb(.058,.3,L.female?L.top:L.skin));el.add(sph(.062,L.skin,0,-.32,0,.85,1.12,.9));
   arms[sd<0?"L":"R"]={sh,el};
   const hip=new THREE.Group();hip.position.set(sd*.125,-.04,0);hips.add(hip);
   hip.add(limb(.095,.44,L.skirt?L.skin:L.bottom));
   const knee=new THREE.Group();knee.position.y=-.44;hip.add(knee);
   knee.add(limb(.068,.42,L.skirt?L.skin:L.bottom));
   const shoe=box(.11,.07,.27,0x1c1c20,0,-.44,.06);knee.add(shoe);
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
 u.head.rotation.x=.13*s+Math.sin(t*.8+u.phase)*.03;
 u.head.rotation.y=Math.sin(t*.5+u.phase)*.12*s;
 if(s<0.5){const sw=Math.sin(t*5+u.phase)*.52;
   u.legs.L.hip.rotation.x=sw;u.legs.R.hip.rotation.x=-sw;
   u.legs.L.knee.rotation.x=Math.max(0,-sw)*.7;
   u.legs.R.knee.rotation.x=Math.max(0,sw)*.7}}
function deskUnit(c){
 const g=new THREE.Group();
 g.add(box(1.88,.09,.8,0xbb8a52,0,.74,0,.5));
 g.add(box(1.58,.62,.6,0x9d6c38,0,.37,0,.65));
 g.add(box(2.12,.04,.05,0xb08a4e,0,.67,.45,.45));
 const mx=["marcus","evelyn","alan","vance","sophie"].includes(c.id)?-.58:.58;
 const mon=box(.4,.26,.035,0x11151b,mx,.97,-.16);mon.rotation.y=mx<0?.18:-.18;g.add(mon);
 const scr=new THREE.Mesh(new THREE.PlaneGeometry(.45,.27),
   new THREE.MeshBasicMaterial({color:0x16302e}));
 scr.position.set(mx,.97,-.182);scr.rotation.y=Math.PI+(mx<0?.18:-.18);g.add(scr);
 g.add(box(.36,.025,.14,0x1e2229,-.02,.795,.14));
 g.add(box(.32,.012,.44,0xd9cfb8,-.58,.79,.05));
 g.add(cyl(.045,.04,.1,0xcfc6b4,.74,.83,.18));
 const chair=new THREE.Group();chair.position.set(0,0,-1.0);
 chair.add(box(.54,.07,.48,0x26262e,0,.5,0));chair.add(box(.54,.6,.07,0x26262e,0,.87,-.23));
 chair.add(cyl(.035,.035,.46,0x454a52,0,.25,0));g.add(chair);
 g.traverse(o=>o.userData.colleagueId=c.id);
 return g}
function eveningLights(scene,present){
 scene.add(new THREE.AmbientLight(0xffe2bc,present?.5:.42));
 const key=new THREE.DirectionalLight(0xffe4ba,present?.62:.55);
 key.position.set(4,8,7);key.castShadow=true;
 key.shadow.mapSize.set(1024,1024);scene.add(key);
 const warm=new THREE.PointLight(0xffc98a,present?.4:.42,22);
 warm.position.set(0,3.8,1.5);scene.add(warm);
 const teal=new THREE.PointLight(0x7fd8c8,.14,16);
 teal.position.set(0,3.2,-3);scene.add(teal)}
function room(scene){
 const fc=document.createElement("canvas");fc.width=512;fc.height=512;const fg=fc.getContext("2d");
 fg.fillStyle="#b07c42";fg.fillRect(0,0,512,512);
 for(let j=0;j<8;j++){fg.fillStyle=j%2?"#b9854a":"#a9763f";fg.fillRect(0,j*64,512,64);
   fg.fillStyle="rgba(90,55,22,.28)";fg.fillRect(0,j*64,512,2);
   fg.fillRect((j*173)%512,j*64,2,64);
   for(let k=0;k<26;k++){fg.fillStyle=`rgba(150,102,52,${.08+Math.random()*.12})`;
     fg.fillRect(Math.random()*512,j*64+6+Math.random()*52,30+Math.random()*90,1.4)}}
 const ftex=new THREE.CanvasTexture(fc);ftex.wrapS=ftex.wrapT=THREE.RepeatWrapping;ftex.repeat.set(2.4,1.9);
 const floor=new THREE.Mesh(new THREE.PlaneGeometry(11.4,13.4),
   new THREE.MeshStandardMaterial({map:ftex,roughness:.78}));
 floor.rotation.x=-Math.PI/2;floor.position.y=0;floor.receiveShadow=true;scene.add(floor);
 for(let i=0;i<3;i++){scene.add(box(1.55,.035,3.5,0x5c2019,0,.02,-2.55+i*3.6,.95));
   scene.add(box(1.69,.02,3.64,0x8f6f38,0,.005,-2.55+i*3.6,.8))}
 scene.add(box(11.4,5.2,.25,0x45301e,0,2.6,-6.35));
 scene.add(box(.25,5.2,13.4,0x3c2a1a,-5.7,2.6,0));
 scene.add(box(.25,5.2,13.4,0x3c2a1a,5.7,2.6,0));
 for(let i=0;i<4;i++){const x=-4.05+i*2.7;
   const win=new THREE.Mesh(new THREE.PlaneGeometry(2.5,1.95),
     new THREE.MeshBasicMaterial({color:0x0a1626}));
   win.position.set(x,2.22,-6.2);scene.add(win);
   scene.add(box(2.65,.07,.06,0x241809,x,3.63,-6.18));
   scene.add(box(2.65,.07,.06,0x241809,x,1.62,-6.18));
   for(let k=0;k<130;k++){const dot=new THREE.Mesh(new THREE.PlaneGeometry(.035,.05),
     new THREE.MeshBasicMaterial({color:k%4?0xe8c47c:0x9fd8e8}));
     dot.position.set(x-1.18+Math.random()*2.36,1.72+Math.random()*1.8,-6.18);scene.add(dot)}}
 const sign=new THREE.Mesh(new THREE.PlaneGeometry(3.3,.62),
   new THREE.MeshBasicMaterial({map:signTexture(),transparent:true}));
 sign.position.set(-.3,2.72,-6.16);scene.add(sign);
 [-4.85,4.85].forEach(x=>{scene.add(cyl(.2,.26,.42,0x6e3c22,x,.21,-5.3));
   scene.add(sph(.42,0x1e9a6a,x,1.0,-5.3));scene.add(sph(.3,0x17b978,x+.28,.78,-5.15))});
 [-3.95,3.95].forEach(x=>{scene.add(box(.75,1.15,1.9,0x5a5f65,x,.6,.2,.7));
   for(let i=0;i<3;i++)scene.add(box(.06,.05,.55,0x33373d,x-Math.sign(x)*.4,.36+i*.36,.2))});
 const sofa=new THREE.Group();sofa.position.set(-4.5,0,4.9);sofa.rotation.y=.25;
 sofa.add(box(1.9,.42,.8,0x3d4c30,0,.36,0,.85));sofa.add(box(1.9,.65,.22,0x3d4c30,0,.8,-.32,.85));
 scene.add(sofa);
 eveningLights(scene,false)}

let office=null,presenter=null;
function makeRenderer(el){
 const renderer=new THREE.WebGLRenderer({antialias:true});
 renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.shadowMap.enabled=true;
 renderer.shadowMap.type=THREE.PCFSoftShadowMap;
 el.appendChild(renderer.domElement);return renderer}
function initOffice(el,colleagues,onTap){
 if(!window.THREE){el.innerHTML='<p class="hint">3D 載入失敗，請檢查網絡後重新整理。</p>';return}
 const renderer=makeRenderer(el);
 const scene=new THREE.Scene();scene.background=new THREE.Color(0x2a1a0e);
 scene.fog=new THREE.Fog(0x2a1a0e,18,34);
 const camera=new THREE.PerspectiveCamera(52,1,.1,60);
 const HOME={pos:new THREE.Vector3(0,6.25,9.25),look:new THREE.Vector3(0,-.15,-.85)};
 camera.position.copy(HOME.pos);camera.lookAt(HOME.look);
 room(scene);
 const people={};
 SEATS.forEach(([id,x,z])=>{
   const c=colleagues.find(k=>k.id===id),desk=deskUnit(c);
   desk.position.set(x,0,z);scene.add(desk);
   const p=buildPerson(id);p.scale.setScalar(1.0);p.position.set(x,0,z-.58);
   p.traverse(o=>o.userData.colleagueId=id);
   scene.add(p);people[id]={p,home:new THREE.Vector3(x,0,z-.52),seat:1,walk:null}});
 const plateBox=document.getElementById("nameplates");const plates={};
 if(plateBox){plateBox.innerHTML="";SEATS.forEach(([id,x,z])=>{const c=colleagues.find(k=>k.id===id);
   const d=document.createElement("div");d.className="nameplate";
   const wait=(window.__pendingById||{})[id]||0;
   d.innerHTML=`<i class="st ${wait?"wait":""}">${wait?"等你批准・"+wait:"待命"}</i><b>${c.name}</b><span>${c.role}</span>`;
   d.onclick=()=>onTap(id);plateBox.appendChild(d);
   plates[id]={el:d,pos:new THREE.Vector3(x===0?.9:x*.94,.78,z+.45)}})}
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
 const scene=new THREE.Scene();scene.background=new THREE.Color(0x2a1a0e);
 const camera=new THREE.PerspectiveCamera(40,1,.1,40);
 camera.position.set(0,1.8,4.65);camera.lookAt(0,1.12,-.5);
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
 sign.position.set(0,3.42,-3.54);scene.add(sign);
 [["marcus",-3.3,-1.6],["nathan",3.3,-1.6]].forEach(([id,x,z])=>{
   if(id===c.id)return;
   const desk=deskUnit({id,name:id,role:""});desk.position.set(x,0,z);scene.add(desk);
   const q=buildPerson(id);q.position.set(x,0,z-.28);scene.add(q);setPose(q,1,0)});
 const back=deskUnit({id:"claire",name:"",role:""});
 back.position.set(0,0,-2.7);back.scale.setScalar(.92);scene.add(back);
 const p=buildPerson(c.id);p.scale.setScalar(1.22);p.position.set(0,0,-.55);scene.add(p);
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
   p.userData.arms.L.sh.rotation.z=-.36;p.userData.arms.R.sh.rotation.z=.36;
   p.userData.head.rotation.y=Math.sin(t*.6)*.1;
   renderer.render(scene,camera)})();
 presenter={stop(){alive=false;renderer.dispose()}};
}
window.OneCorp3D={initOffice,present,LOOK};
})();
