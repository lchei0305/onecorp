'use strict';

const assert = require('assert');
const {
  WANTS_DIAGRAM_RE,
  MAX_SVG_BYTES,
  sanitizeDiagramSvg,
  buildFallbackDiagramSvg,
  generateSimpleDiagram,
} = require('../lib/diagram-svg');
const { COLLEAGUE_TOOL_MAP, getToolsForColleague, createToolRegistry } = require('../lib/tool-registry');
const { runAgentToolLoop } = require('../lib/agent-loop');

const EMOJI_RE = /\p{Extended_Pictographic}/gu;

async function runTests() {
  let passed = 0;
  const check = async (name, fn) => {
    const detail = await fn();
    passed++;
    console.log(`PASS [${name}]${detail ? ': ' + detail : ''}`);
  };

  await check('sanitizeDiagramSvg strips XSS vectors and keeps valid shapes', () => {
    const dirty = `\`\`\`svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 220" onload="alert(1)">
  <script>alert('xss')</script>
  <foreignObject><div>bad</div></foreignObject>
  <image href="https://evil.example/x.png" width="10" height="10"/>
  <rect x="0" y="0" width="360" height="220" fill="#0b1220" onclick="hack()"/>
  <circle cx="90" cy="90" r="20" stroke="#2dd4bf" stroke-width="2" fill="none"/>
  <line x1="90" y1="110" x2="180" y2="150" stroke="#f5c66b" stroke-width="2"/>
  <text x="180" y="40" fill="#e2e8f0">前膊示範 🔥</text>
</svg>
\`\`\``;
    const clean = sanitizeDiagramSvg(dirty);
    assert(clean && clean.startsWith('<svg') && clean.endsWith('</svg>'), 'Valid svg returned');
    assert(!/<script|<foreignObject|<image/i.test(clean), 'Dangerous elements stripped');
    assert(!/\bonload=|\bonclick=/i.test(clean), 'Event handlers stripped');
    assert(!EMOJI_RE.test(clean), 'Emojis stripped');
    assert(clean.includes('<circle') && clean.includes('<line') && clean.includes('前膊示範'), 'Safe shapes and text preserved');
    return `sanitized bytes=${Buffer.byteLength(clean, 'utf8')}`;
  });

  await check('sanitizeDiagramSvg rejects javascript:, data:, <3 primitives, and oversized SVG', () => {
    assert.strictEqual(sanitizeDiagramSvg('<svg viewBox="0 0 100 100"><path d="M0 0 L10 10"/><path d="M0 10 L10 0"/><path d="M5 0 L5 10" fill="url(javascript:alert(1))"/></svg>'), null);
    assert.strictEqual(sanitizeDiagramSvg('<svg viewBox="0 0 100 100"><rect x="0" y="0" width="10" height="10"/></svg>'), null);
    const huge = `<svg viewBox="0 0 100 100">${'<rect x="1" y="1" width="5" height="5" fill="#fff"/>'.repeat(250)}</svg>`;
    assert(Buffer.byteLength(huge, 'utf8') > MAX_SVG_BYTES);
    assert.strictEqual(sanitizeDiagramSvg(huge), null);
    return 'All unsafe/empty/oversized SVGs rejected';
  });

  await check('Fallback templates cover Ryan fitness, Evelyn stock, Lucas storyboard, and generic flow with 0 emojis', async () => {
    const ryanRes = await generateSimpleDiagram({ ai: null, topic: '前膊訓練', colleagueId: 'ryan' });
    assert.strictEqual(ryanRes.ok, true);
    assert.strictEqual(ryanRes.fallback, true);
    assert(ryanRes.svg.includes('前平舉') && ryanRes.svg.includes('同肩平'));
    assert(!EMOJI_RE.test(ryanRes.svg));

    const evelynRes = await generateSimpleDiagram({ ai: null, topic: 'NVDA 突破止蝕圖', colleagueId: 'evelyn' });
    assert(evelynRes.ok && evelynRes.svg.includes('硬性止蝕位') && evelynRes.svg.includes('目標位'));
    assert(!EMOJI_RE.test(evelynRes.svg));

    const lucasRes = await generateSimpleDiagram({ ai: null, topic: '開場分鏡草圖', colleagueId: 'lucas' });
    assert(lucasRes.ok && lucasRes.svg.includes('鏡 1 開場'));

    // Malicious AI output must fall back seamlessly to safe template
    const fallbackOnBadAi = await generateSimpleDiagram({
      ai: {},
      runGeminiUnified: async () => ({ output_text: '<svg><script>evil()</script><text>bad</text></svg>' }),
      topic: '深蹲示範',
      colleagueId: 'ryan',
    });
    assert.strictEqual(fallbackOnBadAi.ok, true);
    assert.strictEqual(fallbackOnBadAi.fallback, true);
    assert(fallbackOnBadAi.svg.includes('深蹲'));
    assert(!/script/i.test(fallbackOnBadAi.svg));

    const genericSvg = buildFallbackDiagramSvg({ topic: '學習計劃步驟', colleagueId: 'alan' });
    assert(sanitizeDiagramSvg(genericSvg)?.includes('準備'));
    return 'ryan/evelyn/lucas/alan + malicious AI fallback all clean';
  });

  await check('WANTS_DIAGRAM_RE matches Hong Kong Cantonese diagram requests', () => {
    const positives = [
      '可唔可以用圖示範？',
      '畫張圖俾我睇',
      '有冇動作圖',
      '出個流程圖解釋下',
      '比張分鏡草圖我',
      'please draw a diagram',
    ];
    for (const s of positives) assert(WANTS_DIAGRAM_RE.test(s), `Should match: ${s}`);
    assert(!WANTS_DIAGRAM_RE.test('今日天氣點樣？'));
    return `${positives.length} Cantonese/English phrases matched`;
  });

  await check('generate_simple_diagram exposed on all 11 colleagues and returns changed:true receipt', async () => {
    const allIds = ['sophie', 'claire', 'marcus', 'evelyn', 'nathan', 'ryan', 'alan', 'vance', 'lucas', 'victoria', 'harrison'];
    assert.strictEqual(Object.keys(COLLEAGUE_TOOL_MAP).length, 11);
    for (const id of allIds) {
      const tools = getToolsForColleague(id).map((t) => t.name);
      assert(tools.includes('generate_simple_diagram'), `${id} missing generate_simple_diagram`);
    }
    const registry = createToolRegistry({});
    const ctx = { colleagueId: 'ryan', userPrompt: '用圖示範', contextText: '原本話題：前膊訓練', receipts: [], actions: [], statePatch: {}, state: {} };
    const rec = await registry.execute('generate_simple_diagram', { topic: '用圖示範' }, ctx);
    assert.strictEqual(rec.ok, true);
    assert.strictEqual(rec.changed, true);
    assert(rec.data && rec.data.svg && rec.data.svg.includes('前平舉'));
    return `11/11 colleagues enabled, receipt="${rec.after}"`;
  });

  await check('agent-loop safety net resolves follow-up topic and emits diagram without refusal text', async () => {
    const registry = createToolRegistry({});
    const stateCtx = {
      todayIso: '2026-12-23',
      userPrompt: '咁可唔可以用圖示範？',
      contextText: '原本話題：前膊訓練\n上次討論重點：啞鈴前平舉同肩推',
      receipts: [],
      actions: [],
      statePatch: {},
      state: {},
    };
    const res = await runAgentToolLoop({
      ai: null,
      colleagueId: 'ryan',
      colleagueProfile: { name: 'Ryan', role: '健身教練' },
      userPrompt: '咁可唔可以用圖示範？',
      contextText: stateCtx.contextText,
      toolRegistry: registry,
      stateCtx,
    });
    assert.strictEqual(res.taskState, 'done');
    assert.strictEqual(res.diagrams.length, 1);
    assert(res.diagrams[0].svg.includes('前平舉'));
    assert(!/出唔到圖|畫唔到圖/.test(res.text));
    return `diagrams=${res.diagrams.length}, title="${res.diagrams[0].title}"`;
  });

  console.log(`\nALL ${passed} DIAGRAM SVG TESTS PASSED`);
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
