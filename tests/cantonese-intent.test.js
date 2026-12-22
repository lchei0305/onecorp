'use strict';
const assert=require('assert');
const{parseCantoneseIntent,normalizeCantonese}=require('../lib/cantonese-intent');
let n=0;const check=(name,fn)=>{fn();n++;console.log('PASS:',name);};
const cases=[
 ['claire','聽日邊度食好呀，幫我睇下有咩餐廳'],
 ['marcus','我今日使咗幾多錢呀'],
 ['evelyn','隻股而家買唔買得過，蝕咗點算好'],
 ['alan','呢樣我唔明，教我再講一次'],
 ['vance','我今日運程點呀，啱唔啱做決定'],
 ['nathan','我今日1530放工，搭961返屯門，咩站最近'],
 ['lucas','幫我寫劇本，記低佢'],
 ['victoria','我想轉工，下星期面試點算好'],
 ['harrison','我好大壓力瞓唔著，唔知點算好'],
 ['sophie','幫我安排下聽日啲嘢，提我'],
 ['ryan','我想減肥，今日做運動好唔好'],
];
for(const[who,text]of cases)check(`${who}: ${text}`,()=>{const r=parseCantoneseIntent(text);assert.strictEqual(r.colleague,who,JSON.stringify(r));});
check('正規化+金額時間',()=>{assert(normalizeCantonese('放工返屋企搞掂').includes('下班'));const r=parseCantoneseIntent('今日使咗128蚊');assert.strictEqual(r.amount,128);assert.strictEqual(parseCantoneseIntent('1530放工').time,'15:30');});
check('聽唔明一句問清楚',()=>{const r=parseCantoneseIntent('嗯');assert(r.needsClarify&&r.clarifyQuestion.length<60);});
console.log(`\n${n}/${n} passed`);
