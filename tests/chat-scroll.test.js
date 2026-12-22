const fs=require('fs'),assert=require('assert');
const a=fs.readFileSync('app.js','utf8'),css=fs.readFileSync('styles.css','utf8'),html=fs.readFileSync('index.html','utf8');
// extract pure helpers
const m=a.match(/function chatNearBottom[\s\S]*?function chatRestoreScroll[^\n]*/);assert(m);eval(m[0]);
let el={scrollHeight:1000,clientHeight:400,scrollTop:500};assert.strictEqual(chatNearBottom(el),true);
el.scrollTop=100;assert.strictEqual(chatNearBottom(el),false);
chatRestoreScroll(el,{top:100,nearBottom:false});assert.strictEqual(el.scrollTop,100,'not at bottom: keep position, no bounce to top/bottom');
chatRestoreScroll(el,{top:500,nearBottom:true});assert.strictEqual(el.scrollTop,1000,'at bottom: follow new reply');
assert(html.includes('maximum-scale=1')&&html.includes('user-scalable=no'));
assert(css.includes('touch-action:manipulation')&&css.includes('env(safe-area-inset-top)')&&css.includes('.chat-scroll-bottom-btn'));
assert(a.includes('chatScrollBottomBtn')&&a.includes('gesturestart'));
console.log('chat-scroll 7/7 passed');
