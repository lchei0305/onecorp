"use strict";
/* OneCorp 3D office — Three.js. 11 colleagues seated working, occasional aisle walk,
   tap colleague -> presentation scene. No emoji heads, no flat desks. */
(function(){
const LOOK={
 claire:{skin:0xf2c9a4,hair:0xe8c877,style:"waves",top:0x27355e,bottom:0x1d2438,eye:0x5a7a6a},
 marcus:{skin:0xe8b98d,hair:0x2b2118,style:"short",top:0x334155,bottom:0x22262e},
 evelyn:{skin:0xf4cfae,hair:0x241a16,style:"bob",top:0x1e6a3e,bottom:0x141416,skirt:1,glasses:1,eye:0x3a2a20},
 alan:{skin:0xd9a06b,hair:0x3a2c1e,style:"short",top:0x3f5a4a,bottom:0x2c332c,glasses:1},
 vance:{skin:0xecc39a,hair:0xe8e2d4,style:"hat",top:0x8a2a2a,bottom:0x2e2638,beard:1},
 nathan:{skin:0xeebd94,hair:0x1f1a16,style:"short",top:0x1f4a5a,bottom:0x22303a},
 lucas:{skin:0xf0c096,hair:0x4a2f1a,style:"messy",top:0x6e2f2f,bottom:0x2e2a30},
 victoria:{skin:0xc98a5e,hair:0x2a1c12,style:"pony",top:0x9a3a6e,skirt:1,bottom:0x38302a,freckle:1},
 harrison:{skin:0xe8bfa0,hair:0xe8e2d4,style:"grey",top:0x2e5a4a,bottom:0x2a2a34,glasses:1},
 sophie:{skin:0xf6d2b0,hair:0x3a2418,style:"bun",top:0x8a3a34,skirt:1,bottom:0x33262c,scarf:0xe07856},
 ryan:{skin:0xd99a68,hair:0x201812,style:"sport",top:0x1e4a6a,bottom:0x1c2a24}};
const SEATS=[ // screenshot layout: Claire centre back, left/right columns, red aisle x=0
 ["claire",0,-3.55],
 ["marcus",-2.55,-2.55],["nathan",2.55,-2.55],
 ["evelyn",-2.55,-1.35],["lucas",2.55,-1.35],
 ["alan",-2.55,-.1],["victoria",2.55,-.1],
 ["vance",-2.55,1.25],["harrison",2.55,1.25],
 ["sophie",-2.55,2.55],["ryan",2.55,2.55]];
const mat=(c,r=.85)=>new THREE.MeshStandardMaterial({color:c,roughness:r,metalness:.02});
function box(w,h,d,c,x=0,y=0,z=0,r){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat(c,r));m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;return m}
function cyl(rt,rb,h,c,x=0,y=0,z=0,seg=14){const m=new THREE.Mesh(new THREE.CylinderGeometry(rt,rb,h,seg),mat(c));m.position.set(x,y,z);m.castShadow=true;return m}
function sph(r,c,x=0,y=0,z=0,sx=1,sy=1,sz=1){const m=new THREE.Mesh(new THREE.SphereGeometry(r,24,18),mat(c,.6));m.position.set(x,y,z);m.scale.set(sx,sy,sz);m.castShadow=true;return m}
function limb(r,len,c){const g=new THREE.Group();const m=cyl(r,r*.82,len,c,0,-len/2,0,12);g.add(m);return g}
function textSprite(text,sub){
 const cv=document.createElement("canvas");cv.width=256;cv.height=72;const g=cv.getContext("2d");
 g.fillStyle="rgba(24,16,10,.92)";g.beginPath();g.roundRect(2,2,252,68,12);g.fill();
 g.strokeStyle="#c9a15e";g.lineWidth=3;g.stroke();
 g.fillStyle="#fff";g.font="bold 30px sans-serif";g.textAlign="center";g.fillText(text,128,34);
 g.fillStyle="#e8cf9e";g.font="20px sans-serif";g.fillText(sub,128,60);
 const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(cv),transparent:true}));
 sp.scale.set(.92,.26,1);return sp}
function signTexture(){
 const cv=document.createElement("canvas");cv.width=1024;cv.height=192;const g=cv.getContext("2d");
 g.fillStyle="#160f08";g.fillRect(0,0,1024,192);
 g.font="900 118px sans-serif";g.textAlign="center";
 g.strokeStyle="#7ee83a";g.lineWidth=7;g.strokeRect(14,14,996,164);g.shadowColor="#7ee83a";g.shadowBlur=30;g.fillStyle="#eaffd8";g.fillText("OneCorp",512,132);
 return new THREE.CanvasTexture(cv)}
function boardTexture(c){
 const cv=document.createElement("canvas");cv.width=640;cv.height=480;const g=cv.getContext("2d");
 g.fillStyle="#10201c";g.fillRect(0,0,640,480);g.strokeStyle="#14b8a6";g.lineWidth=8;g.strokeRect(8,8,624,464);
 g.fillStyle="#fff";g.font="bold 44px sans-serif";g.fillText(c.name+" 匯報",36,70);
 g.font="28px sans-serif";g.fillStyle="#a7f3e8";g.fillText(c.role+"｜"+c.duty,36,116);
 const bars=[.72,.5,.88,.62];bars.forEach((b,i)=>{g.fillStyle=i%2?"#5eead4":"#e3b45c";
   g.fillRect(60+i*140,400-b*210,84,b*210)});
 g.fillStyle="#fff";g.font="bold 30px sans-serif";g.fillText("結論先行・等老闆批准",36,452);
 return new THREE.CanvasTexture(cv)}

function buildPerson(id){
 const L=LOOK[id],root=new THREE.Group(),hips=new THREE.Group();root.add(hips);
 const torso=cyl(.23,.19,.62,L.top,0,.31,0,18);torso.scale.z=.72;hips.add(torso);
 hips.add(sph(.22,L.top,0,.6,0,1.05,.5,.7)); // shoulders
 if(L.skirt){const sk=cyl(.2,.34,.52,0x141416,0,-.18,0,18);sk.scale.z=.78;hips.add(sk)}
 if(L.scarf){const s=new THREE.Mesh(new THREE.TorusGeometry(.15,.05,10,24),mat(L.scarf));
   s.position.y=.64;s.rotation.x=Math.PI/2.3;hips.add(s)}
 const head=new THREE.Group();head.position.y=.86;hips.add(head);
 head.add(cyl(.07,.08,.14,L.skin,0,-.16,0));
 head.add(sph(.225,L.skin,0,0,0,.92,1.12,.98));            // smooth oval face
 head.add(sph(.045,L.skin,0,-.035,.26,.8,1.25,.8));          // nose bridge+tip
 const eyeC=L.eye||0x2a2018;
 [-1,1].forEach(s=>{head.add(sph(.03,eyeC,s*.075,.035,.255,1,1.25,.55));
   const brow=box(.075,.014,.012,L.hair,s*.078,.095,.255);brow.rotation.z=s*-.08;head.add(brow);
   head.add(sph(.035,L.skin,s*.19,0,0,.45,.8,.6))});       // ears
 const mouth=new THREE.Mesh(new THREE.TorusGeometry(.045,.009,8,20,Math.PI),mat(0xa85a52,.5));
 mouth.position.set(0,-.105,.25);mouth.rotation.z=Math.PI;head.add(mouth);
 if(L.freckle)[-.11,-.07,.07,.11].forEach(x=>head.add(sph(.008,0x8a5a3a,x,-.05,.255)));
 if(L.glasses)[-1,1].forEach(s=>{const ring=new THREE.Mesh(new THREE.TorusGeometry(.055,.008,8,24),mat(0x222222,.4));
   ring.position.set(s*.078,.035,.265);head.add(ring)});
 if(L.beard)head.add(sph(.16,0x8a7a68,0,-.13,.09,.95,.95,.75));
 // hair styles — distinct per colleague
 const hair=mat(L.hair,.75);
 const cap=sph(.235,L.hair,0,.055,-.035,.96,1.08,1);cap.material=hair;head.add(cap);
 const faceCut=sph(.218,L.skin,0,-.015,.045,.88,1.05,.92);head.add(faceCut);
 head.add(sph(.045,L.skin,0,-.035,.265,.8,1.25,.8));
 [-1,1].forEach(s=>head.add(sph(.03,eyeC,s*.075,.035,.26,1,1.25,.55)));
 const m2=mouth.clone();m2.position.z=.255;head.add(m2);
 if(L.style==="waves"||L.style==="bob"||L.style==="pony"||L.style==="bun"){
   const len=L.style==="waves"?.62:L.style==="bob"?.3:.42;
   const back=cyl(.19,.23,len,L.hair,0,-len/2+.05,-.13,16);back.scale.z=.62;head.add(back);
   if(L.style==="waves")[-1,1].forEach(s=>{const w=cyl(.07,.1,.55,L.hair,s*.19,-.28,-.02,10);w.rotation.z=s*.12;head.add(w)});
   if(L.style==="bun")head.add(sph(.1,L.hair,0,.24,-.1));
   if(L.style==="pony"){const p=cyl(.055,.035,.5,L.hair,0,-.25,-.24,10);p.rotation.x=.25;head.add(p)}}
 if(L.style==="hat"){head.add(cyl(.3,.32,.035,0x3a2c4e,0,.17,0,24));
   head.add(cyl(.13,.19,.3,0x4a3a5e,0,.32,0,18))}
 if(L.style==="messy")for(let i=0;i<5;i++)head.add(sph(.07,L.hair,-.12+i*.06,.2,-.03+((i%2)*.05)));
 const arms={},legs={};
 [-1,1].forEach(s=>{
   const sh=new THREE.Group();sh.position.set(s*.29,.55,0);hips.add(sh);
   sh.add(limb(.075,.34,L.top));
   const el=new THREE.Group();el.position.y=-.34;sh.add(el);
   el.add(limb(.06,.3,L.skin));el.add(sph(.065,L.skin,0,-.32,0,.85,1.1,.9));
   arms[s<0?"L":"R"]={sh,el};
   const hip=new THREE.Group();hip.position.set(s*.13,-.02,0);hips.add(hip);
   hip.add(limb(.095,.44,L.bottom));
   const knee=new THREE.Group();knee.position.y=-.44;hip.add(knee);
   knee.add(limb(.07,.42,L.bottom));
   knee.add(box(.11,.07,.26,0x1c1c20,0,-.44,.06));
   legs[s<0?"L":"R"]={hip,knee}});
 root.userData={id,hips,head,arms,legs,seat:0,phase:Math.random()*9};
 setPose(root,1,0);
 return root}
function setPose(p,seat,t){ // seat 1=sitting working, 0=standing/walking
 const u=p.userData,s=seat;
 u.hips.position.y=.92-.3*s;
 u.legs.L.hip.rotation.x=u.legs.R.hip.rotation.x=-1.45*s;
 u.legs.L.knee.rotation.x=u.legs.R.knee.rotation.x=1.42*s;
 const type=s>0.5?Math.sin(t*7+u.phase)*.07:0;
 u.arms.L.sh.rotation.x=-.95*s+(1-s)*Math.sin(t*5+u.phase)*.45;
 u.arms.R.sh.rotation.x=-.95*s-(1-s)*Math.sin(t*5+u.phase)*.45;
 u.arms.L.sh.rotation.z=.18;u.arms.R.sh.rotation.z=-.18;
 u.arms.L.el.rotation.x=-.55*s+type;u.arms.R.el.rotation.x=-.55*s-type;
 u.head.rotation.x=.14*s+Math.sin(t*.8+u.phase)*.03;
 u.head.rotation.y=Math.sin(t*.5+u.phase)*.12*s;
 if(s<0.5){const sw=Math.sin(t*5+u.phase)*.55;
   u.legs.L.hip.rotation.x=sw;u.legs.R.hip.rotation.x=-sw;
   u.legs.L.knee.rotation.x=Math.max(0,-sw)*.7;u.legs.R.knee.rotation.x=Math.max(0,sw)*.7}}
function deskUnit(c){
 const g=new THREE.Group();
 g.add(box(2.05,.09,.9,0xa8763e,0,.74,0,.55));            // wood top
 g.add(box(1.95,.62,.76,0x7d552e,0,.38,0));                  // body
 g.add(box(2.0,.05,.06,0xc9a15e,0,.68,.43));                 // brass trim
 const mon=box(.62,.4,.04,0x14181e,.42,1.08,-.12);mon.rotation.y=-.18;g.add(mon);
 const scr=new THREE.Mesh(new THREE.PlaneGeometry(.56,.34),
   new THREE.MeshBasicMaterial({color:0x1d3a3a}));
 scr.position.set(.42,1.08,-.145);scr.rotation.y=Math.PI-.18;g.add(scr);
 g.add(box(.5,.03,.18,0x22262c,-.05,.8,.12));               // keyboard
 g.add(box(.34,.015,.46,0xf3ead8,-.62,.795,.05));           // papers
 g.add(cyl(.05,.045,.11,0xe8e2d4,.78,.84,.18));             // coffee
 const chair=new THREE.Group();chair.position.set(0,0,-1.02);
 chair.add(box(.55,.08,.5,0x2c2c34,0,.5,0));chair.add(box(.55,.62,.08,0x2c2c34,0,.88,-.24));
 chair.add(cyl(.04,.04,.48,0x555a62,0,.25,0));g.add(chair);
 g.traverse(o=>o.userData.colleagueId=c.id);
 return g}
function room(scene){
 const floor=new THREE.Group();
 for(let j=0;j<20;j++)floor.add(box(10.6,.06,.52,j%2?0x9a6a34:0x8a5c2c,0,-.03,-5.2+j*.55,.6));
 for(let i=0;i<8;i++)floor.add(box(.035,.065,11,0x7d552e,-4.9+i*1.4,-.028,0));
 scene.add(floor);
 for(let i=0;i<3;i++){scene.add(box(1.55,.035,2.9,0x6e241c,0,.02,-2.9+i*3,.95));
   scene.add(box(1.7,.02,3.05,0xc9a15e,0,.005,-2.9+i*3))}
 scene.add(box(10.6,4.6,.25,0x4a3421,0,2.3,-5.6));          // back warm wall
 scene.add(box(.25,4.6,11.4,0x3d2b1c,-5.3,2.3,0));
 scene.add(box(.25,4.6,11.4,0x3d2b1c,5.3,2.3,0));
 for(let i=0;i<4;i++){const x=-3.6+i*2.4;                   // night windows + city lights
   const win=new THREE.Mesh(new THREE.PlaneGeometry(2.25,1.55),
     new THREE.MeshBasicMaterial({color:0x0d1c30}));
   win.position.set(x,2.55,-5.46);scene.add(win);
   scene.add(box(2.62,.08,.06,0x2c1e12,x,3.64,-5.44));
   scene.add(box(2.62,.08,.06,0x2c1e12,x,1.86,-5.44));
   for(let k=0;k<26;k++){const dot=new THREE.Mesh(new THREE.PlaneGeometry(.045,.06),
     new THREE.MeshBasicMaterial({color:k%3?0xffd98a:0xa7f3e8}));
     dot.position.set(x-1.1+Math.random()*2.2,2+Math.random()*1.45,-5.44);scene.add(dot)}}
 const sign=new THREE.Mesh(new THREE.PlaneGeometry(3.1,.58),
   new THREE.MeshBasicMaterial({map:signTexture(),transparent:true}));
 sign.position.set(0,3.55,-5.42);scene.add(sign);
 [-4.35,4.35].forEach(x=>{scene.add(cyl(.2,.26,.42,0x8a4a2c,x,.21,-4.55));
   scene.add(sph(.42,0x1e9a6a,x,1.0,-4.55));scene.add(sph(.3,0x17b978,x+.28,.78,-4.4))});
 [-4.85,4.85].forEach(x=>{const cab=box(.75,1.05,1.7,0x6a6e74,x,.53,.9);scene.add(cab);
   for(let i=0;i<3;i++)scene.add(box(.06,.05,.5,0x3c4046,x-Math.sign(x)*.39,.3+i*.32,.9))});
 const sofa=new THREE.Group();sofa.position.set(-3.9,0,4.35);sofa.rotation.y=.25;
 sofa.add(box(1.9,.42,.8,0x4a5a3a,0,.36,0));sofa.add(box(1.9,.65,.22,0x4a5a3a,0,.8,-.32));
 scene.add(sofa);
 [-2.15,2.15].forEach(x=>{for(let i=0;i<3;i++){const lamp=box(1.05,.05,.34,0xfff3d8,x,4.42,-3.4+i*2.7);
   lamp.material=new THREE.MeshBasicMaterial({color:0xfff0d0});scene.add(lamp)}});
 scene.add(new THREE.AmbientLight(0xffe8c8,.75));
 const key=new THREE.DirectionalLight(0xfff0d8,.95);key.position.set(4,8,7);
 key.castShadow=true;key.shadow.mapSize.set(1024,1024);scene.add(key);
 const fill=new THREE.PointLight(0x9adfd2,.45,18);fill.position.set(0,3.6,3);scene.add(fill)}

let office=null,presenter=null;
function initOffice(el,colleagues,onTap){
 if(!window.THREE){el.innerHTML='<p class="hint">3D 載入失敗，請檢查網絡後重新整理。</p>';return}
 const renderer=new THREE.WebGLRenderer({antialias:true});
 renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.shadowMap.enabled=true;
 el.appendChild(renderer.domElement);
 const scene=new THREE.Scene();scene.background=new THREE.Color(0x2a1a0e);
 const camera=new THREE.PerspectiveCamera(42,1,.1,60);
 camera.position.set(0,7.4,11.6);camera.lookAt(0,.1,-1.1);
 room(scene);
 const people={};
 SEATS.forEach(([id,x,z])=>{
   const c=colleagues.find(k=>k.id===id),desk=deskUnit(c);
   desk.position.set(x,0,z);scene.add(desk);
   const p=buildPerson(id);p.scale.setScalar(1.02);p.position.set(x,0,z-.62);p.traverse(o=>o.userData.colleagueId=id);
   scene.add(p);people[id]={p,home:new THREE.Vector3(x,0,z-.62),seat:1,walk:null}});
 const plateBox=document.getElementById("nameplates");const plates={};
 if(plateBox){plateBox.innerHTML="";SEATS.forEach(([id,x,z])=>{const c=colleagues.find(k=>k.id===id);
   const d=document.createElement("div");d.className="nameplate";
   const wait=(window.__pendingById||{})[id]||0;
   d.innerHTML=`<i class="st ${wait?"wait":""}">${wait?"等你批准・"+wait:"待命"}</i><b>${c.name}</b><span>${c.role}</span>`;
   d.onclick=()=>onTap(id);plateBox.appendChild(d);plates[id]={el:d,pos:new THREE.Vector3(x*.8,.92,z+.5)}})}
 document.querySelectorAll(".office-seg button").forEach(b=>b.onclick=()=>{
   document.querySelectorAll(".office-seg button").forEach(x=>x.classList.toggle("on",x===b));
   if(b.dataset.seg==="團隊")document.querySelector('[data-view="people"]')?.click();
   else if(b.dataset.seg==="休息區"){camera.position.set(-3.4,3.4,7.6);camera.lookAt(-3.4,.6,3.2)}
   else{camera.position.set(0,9.8,11.2);camera.lookAt(0,-.2,-.9)}});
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
   renderer.setSize(w,h);camera.aspect=w/h;
   camera.updateProjectionMatrix()}
 new ResizeObserver(resize).observe(el);resize();
 // occasional walker: desk -> side -> centre aisle -> back, never through desks
 let nextWalk=performance.now()+6000;
 function startWalk(now){
   const ids=Object.keys(people).filter(id=>!people[id].walk);
   const id=ids[Math.floor(Math.random()*ids.length)],w=people[id],h=w.home;
   const sideX=h.x===0?1.15:h.x-Math.sign(h.x)*1.55;
   const aisleZ=-3.9+Math.random()*4.6;
   w.walk={pts:[new THREE.Vector3(sideX,0,h.z),new THREE.Vector3(0,0,aisleZ),
     new THREE.Vector3(0,0,h.z),new THREE.Vector3(sideX,0,h.z),h.clone()],i:0,pause:0};
   nextWalk=now+11000+Math.random()*9000}
 const clock=new THREE.Clock();
 (function loop(){
   requestAnimationFrame(loop);
   if(!el.offsetParent)return;
   const t=clock.getElapsedTime(),dt=Math.min(clock.getDelta?.()||.016,.05),now=performance.now();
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
 const renderer=new THREE.WebGLRenderer({antialias:true});
 renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.shadowMap.enabled=true;
 el.appendChild(renderer.domElement);
 const scene=new THREE.Scene();scene.background=new THREE.Color(0x2a1a0e);
 const camera=new THREE.PerspectiveCamera(40,1,.1,40);
 camera.position.set(0,1.55,5.1);camera.lookAt(0,1.0,-.6);
 for(let j=0;j<12;j++)scene.add(box(11,.06,.55,j%2?0x9a6a34:0x8a5c2c,0,-.03,-3.4+j*.55,.6));
 for(let i=0;i<2;i++){scene.add(box(1.5,.035,2.7,0x6e241c,0,.02,-1.6+i*2.85,.95));
   scene.add(box(1.65,.02,2.85,0xc9a15e,0,.005,-1.6+i*2.85))}
 scene.add(box(11,4.4,.25,0x4a3421,0,2.2,-3.55));
 for(let i=0;i<4;i++){const x=-3.6+i*2.4;
   const win=new THREE.Mesh(new THREE.PlaneGeometry(2.25,1.55),new THREE.MeshBasicMaterial({color:0x0d1c30}));
   win.position.set(x,2.65,-3.41);scene.add(win);
   for(let k=0;k<30;k++){const dot=new THREE.Mesh(new THREE.PlaneGeometry(.05,.065),
     new THREE.MeshBasicMaterial({color:k%3?0xffd98a:0xa7f3e8}));
     dot.position.set(x-1+Math.random()*2,1.98+Math.random()*1.35,-3.39);scene.add(dot)}}
 const sign=new THREE.Mesh(new THREE.PlaneGeometry(3.0,.56),
   new THREE.MeshBasicMaterial({map:signTexture(),transparent:true}));
 sign.position.set(0,3.62,-3.39);scene.add(sign);
 // side desks with seated colleagues (screenshot)
 [["marcus",-3.15,-1.5],["nathan",3.15,-1.5]].forEach(([id,x,z])=>{
   if(id===c.id)return;
   const cc={id,name:id,role:""};const desk=deskUnit(cc);desk.position.set(x,0,z);scene.add(desk);
   const q=buildPerson(id);q.scale.setScalar(.98);q.position.set(x,0,z-.62);scene.add(q);setPose(q,1,0)});
 const back=deskUnit({id:"claire",name:"",role:""});back.position.set(0,0,-2.55);back.scale.setScalar(.92);scene.add(back);
 const p=buildPerson(c.id);p.scale.setScalar(1.12);p.position.set(0,0,-.35);scene.add(p);
 scene.add(new THREE.AmbientLight(0xffe8c8,.85));
 const key=new THREE.DirectionalLight(0xffffff,.85);key.position.set(3,6,6);key.castShadow=true;scene.add(key);
 function resize(){const w=el.clientWidth||340,h=el.clientHeight||330;
   renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix()}
 new ResizeObserver(resize).observe(el);resize();
 let alive=true;const clock=new THREE.Clock();
 (function loop(){if(!alive)return;requestAnimationFrame(loop);
   const t=clock.getElapsedTime();setPose(p,0,0);
   p.userData.legs.L.hip.rotation.x=p.userData.legs.R.hip.rotation.x=0;
   p.userData.legs.L.knee.rotation.x=p.userData.legs.R.knee.rotation.x=0;
   p.userData.arms.L.sh.rotation.x=.12+Math.sin(t*1.3)*.07;
   p.userData.arms.R.sh.rotation.x=.12-Math.sin(t*1.3)*.07;
   p.userData.arms.L.sh.rotation.z=.32;p.userData.arms.R.sh.rotation.z=-.32;
   p.userData.head.rotation.y=Math.sin(t*.6)*.1;
   renderer.render(scene,camera)})();
 presenter={stop(){alive=false;renderer.dispose()}};
}
window.OneCorp3D={initOffice,present,LOOK};
})();
