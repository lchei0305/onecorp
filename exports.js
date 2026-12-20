"use strict";
/* OneCorp 匯出：真.pptx（zip+XML 本機生成）、圖像式.pdf（canvas 渲染中文）、
廣東話 podcast 文字稿 + 廣東話 TTS 接口（冇廣東話聲就唔出聲，唔用普通話扮）。 */
(function(){
const enc=new TextEncoder();
const CRC_TABLE=(()=>{const t=[];for(let n=0;n<256;n++){let c=n;
for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
function crc32(bytes){let c=0xFFFFFFFF;
for(const b of bytes)c=CRC_TABLE[(c^b)&255]^(c>>>8);return(c^0xFFFFFFFF)>>>0}
function zipStore(files){ /* files: [{name,data:Uint8Array}] stored, no compression */
const chunks=[],central=[];let offset=0;
const u16=n=>[n&255,(n>>8)&255],u32=n=>[n&255,(n>>8)&255,(n>>16)&255,(n>>24)&255];
for(const f of files){
const name=enc.encode(f.name),crc=crc32(f.data),size=f.data.length;
const local=new Uint8Array([0x50,0x4B,3,4,...u16(20),...u16(0x800),...u16(0),
...u16(0),...u16(0x21),...u32(crc),...u32(size),...u32(size),
...u16(name.length),...u16(0),...name]);
chunks.push(local,f.data);
central.push(new Uint8Array([0x50,0x4B,1,2,...u16(20),...u16(20),...u16(0x800),
...u16(0),...u16(0),...u16(0x21),...u32(crc),...u32(size),...u32(size),
...u16(name.length),...u16(0),...u16(0),...u16(0),...u16(0),...u32(0),
...u32(offset),...name]));
offset+=local.length+size}
const cdSize=central.reduce((s,c)=>s+c.length,0);
const end=new Uint8Array([0x50,0x4B,5,6,...u16(0),...u16(0),
...u16(files.length),...u16(files.length),...u32(cdSize),...u32(offset),...u16(0)]);
return new Blob([...chunks,...central,end],
{type:"application/vnd.openxmlformats-officedocument.presentationml.presentation"})}
const xesc=s=>String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
function slideXml(title,lines){
const paras=[title,...lines].map((t,i)=>{
const size=i===0?3200:1800,bold=i===0?' b="1"':"",color=i===0?"FFFFFF":"D8E6E2";
return `<a:p><a:pPr algn="l"><a:lnSpc><a:spcPct val="130000"/></a:lnSpc></a:pPr>`+
`<a:r><a:rPr lang="zh-HK" sz="${size}"${bold}><a:solidFill><a:srgbClr val="${color}"/></a:solidFill>`+
`<a:latin typeface="Microsoft JhengHei"/><a:ea typeface="Microsoft JhengHei"/></a:rPr>`+
`<a:t>${xesc(t)}</a:t></a:r></a:p>`}).join("");
return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`+
`<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" `+
`xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld>`+
`<p:bg><p:bgPr><a:solidFill><a:srgbClr val="14181C"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>`+
`<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>`+
`<p:grpSpPr/><p:sp><p:nvSpPr><p:cNvPr id="2" name="Text"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>`+
`<p:spPr><a:xfrm><a:off x="685800" y="548640"/><a:ext cx="10820400" cy="5486400"/></a:xfrm>`+
`<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>`+
`<p:txBody><a:bodyPr wrap="square"><a:normAutofit/></a:bodyPr><a:lstStyle/>${paras}</p:txBody></p:sp>`+
`</p:spTree></p:cSld></p:sld>`}
function download(blob,name){
const a=document.createElement("a");a.href=URL.createObjectURL(blob);
a.download=name;document.body.appendChild(a);a.click();a.remove();
setTimeout(()=>URL.revokeObjectURL(a.href),4000)}
/* pages: [{title, lines:[...]}] -> real.pptx */
function downloadPPT(pages,name){
const n=pages.length;
const overrides=pages.map((_,i)=>
`<Override PartName="/ppt/slides/slide${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join("");
const contentTypes=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`+
`<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>`+
`<Default Extension="xml" ContentType="application/xml"/>`+
`<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>`+
`<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>`+
`<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>`+
`<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>${overrides}</Types>`;
const rels=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`+
`<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>`;
const slideIds=pages.map((_,i)=>`<p:sldId id="${256+i}" r:id="rId${i+2}"/>`).join("");
const presentation=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`+
`<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" `+
`xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" `+
`xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">`+
`<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>`+
`<p:sldIdLst>${slideIds}</p:sldIdLst>`+
`<p:sldSz cx="12192000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`;
const presRels=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`+
`<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>`+
pages.map((_,i)=>`<Relationship Id="rId${i+2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i+1}.xml"/>`).join("")+
`</Relationships>`;
const master=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`+
`<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" `+
`xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" `+
`xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree>`+
`<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>`+
`<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>`+
`<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>`+
`<p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>`;
const masterRels=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`+
`<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>`+
`<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/></Relationships>`;
const layout=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`+
`<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" `+
`xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank"><p:cSld name="Blank"><p:spTree>`+
`<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld></p:sldLayout>`;
const layoutRels=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`+
`<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>`;
const slideRels=layoutRels;
const theme=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`+
`<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="OneCorp"><a:themeElements>`+
`<a:clrScheme name="OneCorp"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1>`+
`<a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="1F2A30"/></a:dk2>`+
`<a:lt2><a:srgbClr val="E8E2D2"/></a:lt2><a:accent1><a:srgbClr val="14B8A6"/></a:accent1>`+
`<a:accent2><a:srgbClr val="E3B45C"/></a:accent2><a:accent3><a:srgbClr val="5EEAD4"/></a:accent3>`+
`<a:accent4><a:srgbClr val="8A6236"/></a:accent4><a:accent5><a:srgbClr val="6E241C"/></a:accent5>`+
`<a:accent6><a:srgbClr val="2B3A63"/></a:accent6><a:hlink><a:srgbClr val="0563C1"/></a:hlink>`+
`<a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme>`+
`<a:fontScheme name="OneCorp"><a:majorFont><a:latin typeface="Microsoft JhengHei"/><a:ea typeface="Microsoft JhengHei"/></a:majorFont>`+
`<a:minorFont><a:latin typeface="Microsoft JhengHei"/><a:ea typeface="Microsoft JhengHei"/></a:minorFont></a:fontScheme>`+
`<a:fmtScheme name="OneCorp"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill>`+
`<a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>`+
`<a:lnStyleLst><a:ln><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>`+
`<a:ln><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>`+
`<a:ln><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>`+
`<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle>`+
`<a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>`+
`<a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill>`+
`<a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>`+
`</a:fmtScheme></a:themeElements></a:theme>`;
const F=(name,str)=>({name,data:enc.encode(str)});
const files=[F("[Content_Types].xml",contentTypes),F("_rels/.rels",rels),
F("ppt/presentation.xml",presentation),F("ppt/_rels/presentation.xml.rels",presRels),
F("ppt/slideMasters/slideMaster1.xml",master),
F("ppt/slideMasters/_rels/slideMaster1.xml.rels",masterRels),
F("ppt/slideLayouts/slideLayout1.xml",layout),
F("ppt/slideLayouts/_rels/slideLayout1.xml.rels",layoutRels),
F("ppt/theme/theme1.xml",theme)];
pages.forEach((p,i)=>{files.push(F(`ppt/slides/slide${i+1}.xml`,slideXml(p.title,p.lines)));
files.push(F(`ppt/slides/_rels/slide${i+1}.xml.rels`,slideRels))});
download(zipStore(files),name||"onecorp.pptx")}
/* pages -> image PDF (canvas renders Chinese, embedded JPEG per page) */
function wrapText(g,text,maxW){
const out=[];let line="";
for(const ch of String(text)){
if(g.measureText(line+ch).width>maxW&&line){out.push(line);line=ch}else line+=ch}
if(line)out.push(line);return out}
function pageCanvas(page,idx,total){
const cv=document.createElement("canvas");cv.width=1240;cv.height=1754;
const g=cv.getContext("2d");
g.fillStyle="#14181c";g.fillRect(0,0,1240,1754);
g.fillStyle="#14b8a6";g.fillRect(0,0,1240,14);
g.fillStyle="#ffffff";g.font="bold 64px 'PingFang HK','Microsoft JhengHei',sans-serif";
let y=170;
for(const l of wrapText(g,page.title,1040)){g.fillText(l,100,y);y+=82}
g.fillStyle="#e3b45c";g.fillRect(100,y-40,180,6);y+=50;
g.font="42px 'PingFang HK','Microsoft JhengHei',sans-serif";g.fillStyle="#d8e6e2";
for(const line of page.lines){
for(const l of wrapText(g,line,1040)){g.fillText(l,100,y);y+=62}
y+=18}
g.font="34px sans-serif";g.fillStyle="#8a949c";
g.fillText(`OneCorp・${idx+1} / ${total}`,100,1660);
return cv}
async function downloadPDF(pages,name){
const images=[];
for(let i=0;i<pages.length;i++){
const cv=pageCanvas(pages[i],i,pages.length);
const blob=await new Promise(r=>cv.toBlob(r,"image/jpeg",.88));
images.push(new Uint8Array(await blob.arrayBuffer()))}
/* minimal PDF: Catalog, Pages, per page Page+Content+Image */
const objects=[]; /* 1-based, strings or {dict,data} */
const pageIds=images.map((_,i)=>4+i*3);
objects[1]=`<< /Type /Catalog /Pages 2 0 R >>`;
objects[2]=`<< /Type /Pages /Kids [${pageIds.map(id=>id+" 0 R").join(" ")}] /Count ${images.length} >>`;
images.forEach((img,i)=>{
const pid=pageIds[i],cid=pid+1,iid=pid+2;
objects[pid]=`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] `+
`/Resources << /XObject << /Im${i} ${iid} 0 R >> >> /Contents ${cid} 0 R >>`;
const content=`q 595 0 0 842 0 0 cm /Im${i} Do Q`;
objects[cid]={dict:`<< /Length ${content.length} >>`,data:enc.encode(content)};
objects[iid]={dict:`<< /Type /XObject /Subtype /Image /Width 1240 /Height 1754 `+
`/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.length} >>`,data:img}});
const chunks=[enc.encode("%PDF-1.4\n")];let offset=chunks[0].length;
const offsets=[0];
for(let id=1;id<objects.length;id++){
if(!objects[id])continue;offsets[id]=offset;
const head=enc.encode(`${id} 0 obj\n`);
const body=typeof objects[id]==="string"
?enc.encode(objects[id]+"\nendobj\n")
:null;
if(body){chunks.push(head,body);offset+=head.length+body.length}
else{const d=enc.encode(objects[id].dict+"\nstream\n");
const tail=enc.encode("\nendstream\nendobj\n");
chunks.push(head,d,objects[id].data,tail);
offset+=head.length+d.length+objects[id].data.length+tail.length}}
const xrefAt=offset,maxId=objects.length-1;
let xref=`xref\n0 ${maxId+1}\n0000000000 65535 f \n`;
for(let id=1;id<=maxId;id++)xref+=String(offsets[id]||0).padStart(10,"0")+" 00000 n \n";
xref+=`trailer\n<< /Size ${maxId+1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF`;
chunks.push(enc.encode(xref));
download(new Blob(chunks,{type:"application/pdf"}),name||"onecorp.pdf")}
/* ---- 廣東話 podcast：文字稿 + TTS 接口 ---- */
function podcastScript(title,pages){
const lines=[`廣東話 podcast 文字稿`,"",
"主持：歡迎嚟到 OneCorp，我係你嘅同事。以下係今次匯報，結論先行。",""];
pages.forEach((p,i)=>{lines.push(`第${i+1}部分：${p.title}`);
p.lines.forEach(l=>lines.push(l));lines.push("")});
lines.push("主持：匯報完畢。郁錢、買賣、訂位要等老闆批准。多謝收聽。");
return lines.join("\n")}
function downloadScript(title,pages){
download(new Blob(["\ufeff"+podcastScript(title,pages)],{type:"text/plain;charset=utf-8"}),
"onecorp-podcast-script.txt")}
/* 只用廣東話聲：後端 cantoneseTtsEndpoint，或瀏覽器 yue/zh-HK 聲；
冇廣東話聲就拒絕，絕不用普通話扮廣東話。 */
async function speakCantonese(text,statusEl){
const say=m=>{if(statusEl)statusEl.textContent=m};
const ep=window.ONECORP_CONFIG?.cantoneseTtsEndpoint;
if(ep){
say("廣東話 TTS 生成緊…");
const headers={"Content-Type":"application/json"};
if(window.__onecorpIdToken)headers.Authorization="Bearer "+await window.__onecorpIdToken();
const r=await fetch(ep,{method:"POST",headers,body:JSON.stringify({text,lang:"yue-HK"})});
if(!r.ok){say("廣東話 TTS 後端未接好（"+r.status+"），已保留文字稿。");return false}
const url=URL.createObjectURL(await r.blob());
const audio=new Audio(url);await audio.play();
say("廣東話 podcast 播放中。");return true}
let voices=speechSynthesis?.getVoices()||[];
if(!voices.length&&typeof speechSynthesis!=="undefined"){
  await new Promise(res=>{
    let done=false;
    const fin=()=>{if(!done){done=true;res()}};
    speechSynthesis.onvoiceschanged=fin;
    setTimeout(fin,600);
  });
  voices=speechSynthesis.getVoices()||[];
}
const yue=voices.find(v=>/yue|zh[-_]HK|cantonese|廣東/i.test(v.lang+" "+v.name));
if(yue){
const u=new SpeechSynthesisUtterance(text);u.voice=yue;u.lang=yue.lang;
speechSynthesis.cancel();speechSynthesis.speak(u);
say("用緊裝置廣東話聲（"+yue.name+"）播放。");return true}
say("你部手機／瀏覽器暫時未安裝廣東話離線語音，你可以直接撳「下載文字稿」保存廣東話逐字稿。");
return false}
window.OneCorpExport={downloadPPT,downloadPDF,downloadScript,podcastScript,speakCantonese,download};
})();
