'use strict';
/**
 * OneCorp $0 Inline Simple SVG Diagram Engine (All 11 Colleagues)
 * - Strict XML/SVG whitelist sanitizer blocks scripts, handlers, external loads, and emojis
 * - Deterministic dark-mode vector fallback templates (fitness motion, stock chart, storyboard, 3-step flow)
 * - Optional Gemini SVG generation with automatic sanitizer & seamless fallback on error/429
 */

const WANTS_DIAGRAM_RE = /(?:用圖|畫(?:張|個|幅)?圖|出(?:張|個|幅)?圖|圖示範|示範圖|示意圖|圖解|動作圖|姿勢圖|流程圖|結構圖|架構圖|心智圖|分鏡圖|草圖|畫俾我睇|比張圖|俾張圖|睇下張圖|diagram|illustrate|sketch)/i;
const EMOJI_RE = /\p{Extended_Pictographic}/gu;
const MAX_SVG_BYTES = 10000;

const DANGEROUS_TAG_RE = /<(script|style|foreignObject|iframe|object|embed|image|use|animate|animateTransform|animateMotion|set|meta|link|audio|video|canvas)\b[\s\S]*?(?:<\/\1\s*>|\/>)/gi;
const DANGEROUS_OPEN_TAG_RE = /<(script|style|foreignObject|iframe|object|embed|image|use|animate|animateTransform|animateMotion|set|meta|link|audio|video|canvas)\b[^>]*>/gi;
const DANGEROUS_VALUE_RE = /(?:javascript:|vbscript:|data:|http:\/\/|https:\/\/|expression\s*\()/i;
const EVENT_ATTR_RE = /^on[a-z]+$/i;

const CANONICAL_TAG = {
  svg: 'svg',
  g: 'g',
  rect: 'rect',
  circle: 'circle',
  ellipse: 'ellipse',
  line: 'line',
  polyline: 'polyline',
  polygon: 'polygon',
  path: 'path',
  text: 'text',
  tspan: 'tspan',
  defs: 'defs',
  marker: 'marker',
  lineargradient: 'linearGradient',
  radialgradient: 'radialGradient',
  stop: 'stop',
  title: 'title',
};

const CANONICAL_ATTR = {
  viewbox: 'viewBox',
  xmlns: 'xmlns',
  width: 'width',
  height: 'height',
  preserveaspectratio: 'preserveAspectRatio',
  id: 'id',
  x: 'x',
  y: 'y',
  x1: 'x1',
  y1: 'y1',
  x2: 'x2',
  y2: 'y2',
  cx: 'cx',
  cy: 'cy',
  r: 'r',
  rx: 'rx',
  ry: 'ry',
  d: 'd',
  points: 'points',
  fill: 'fill',
  'fill-opacity': 'fill-opacity',
  fillopacity: 'fill-opacity',
  stroke: 'stroke',
  'stroke-width': 'stroke-width',
  strokewidth: 'stroke-width',
  'stroke-opacity': 'stroke-opacity',
  strokeopacity: 'stroke-opacity',
  'stroke-dasharray': 'stroke-dasharray',
  strokedasharray: 'stroke-dasharray',
  'stroke-linecap': 'stroke-linecap',
  strokelinecap: 'stroke-linecap',
  'stroke-linejoin': 'stroke-linejoin',
  strokelinejoin: 'stroke-linejoin',
  opacity: 'opacity',
  transform: 'transform',
  'font-size': 'font-size',
  fontsize: 'font-size',
  'font-weight': 'font-weight',
  fontweight: 'font-weight',
  'font-family': 'font-family',
  fontfamily: 'font-family',
  'text-anchor': 'text-anchor',
  textanchor: 'text-anchor',
  'dominant-baseline': 'dominant-baseline',
  dx: 'dx',
  dy: 'dy',
  offset: 'offset',
  'stop-color': 'stop-color',
  stopcolor: 'stop-color',
  'stop-opacity': 'stop-opacity',
  stopopacity: 'stop-opacity',
  'marker-end': 'marker-end',
  markerend: 'marker-end',
  'marker-start': 'marker-start',
  markerstart: 'marker-start',
  markerwidth: 'markerWidth',
  markerheight: 'markerHeight',
  refx: 'refX',
  refy: 'refY',
  orient: 'orient',
};

function stripEmojis(text) {
  return String(text || '').replace(EMOJI_RE, '').replace(/\uFE0F/g, '');
}

function xmlEsc(str) {
  return stripEmojis(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .trim();
}

function isSafeAttrValue(name, value) {
  const v = String(value || '').trim();
  if (!v) return true;
  if (name === 'xmlns') return v === 'http://www.w3.org/2000/svg';
  if (DANGEROUS_VALUE_RE.test(v)) return false;
  const urlMatches = v.match(/url\([^)]*\)/gi);
  if (urlMatches) {
    for (const um of urlMatches) {
      if (!/^url\(\s*#[A-Za-z0-9_-]+\s*\)$/i.test(um)) return false;
    }
  }
  return true;
}

function sanitizeAttrs(rawAttrs, isRootSvg) {
  const out = [];
  let hasXmlns = false;
  let hasViewBox = false;
  const attrRe = /([A-Za-z_:][A-Za-z0-9_.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let m;
  while ((m = attrRe.exec(rawAttrs)) !== null) {
    const rawKey = m[1];
    const lowerKey = rawKey.toLowerCase();
    const val = m[2] !== undefined ? m[2] : (m[3] !== undefined ? m[3] : (m[4] || ''));
    if (EVENT_ATTR_RE.test(rawKey)) continue;
    const canon = CANONICAL_ATTR[lowerKey];
    if (!canon) continue;
    // Special case: xmlns on root svg is fixed to official SVG namespace
    if (canon === 'xmlns') {
      if (isRootSvg && val.trim() === 'http://www.w3.org/2000/svg') {
        out.push('xmlns="http://www.w3.org/2000/svg"');
        hasXmlns = true;
      }
      continue;
    }
    if (isRootSvg && (canon === 'width' || canon === 'height')) continue;
    if (canon === 'viewBox') {
      const vb = val.trim().replace(/,/g, ' ').replace(/\s+/g, ' ');
      if (/^-?\d+(?:\.\d+)?\s+-?\d+(?:\.\d+)?\s+\d+(?:\.\d+)?\s+\d+(?:\.\d+)?$/.test(vb)) {
        out.push(`viewBox="${vb}"`);
        hasViewBox = true;
      }
      continue;
    }
    if (!isSafeAttrValue(lowerKey, val)) continue;
    out.push(`${canon}="${xmlEsc(val)}"`);
  }
  if (isRootSvg) {
    if (!hasXmlns) out.unshift('xmlns="http://www.w3.org/2000/svg"');
    if (!hasViewBox) out.push('viewBox="0 0 360 220"');
    out.push('width="100%"');
  }
  return out.length ? ' ' + out.join(' ') : '';
}

function sanitizeDiagramSvg(rawSvg) {
  if (typeof rawSvg !== 'string' || !rawSvg.trim()) return null;
  let cleaned = rawSvg
    .replace(/```(?:svg|xml|html)?\s*/gi, '')
    .replace(/```/g, '');
  const match = cleaned.match(/<svg\b[\s\S]*?<\/svg>/i);
  if (!match) return null;

  let svg = stripEmojis(match[0]);
  svg = svg
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .replace(DANGEROUS_TAG_RE, '')
    .replace(DANGEROUS_OPEN_TAG_RE, '');

  // Reject lingering dangerous schemes or inline handlers in any tag attribute
  if (/\b(?:javascript|vbscript)\s*:/i.test(svg) || /\bdata\s*:\s*(?:text|image|application)/i.test(svg)) {
    return null;
  }

  let rootSeen = false;
  let primitiveCount = 0;
  let tagFailed = false;

  const rebuilt = svg.replace(/<(\/?)([A-Za-z][A-Za-z0-9:_-]*)([^>]*?)(\/?)>/g, (full, slash, rawName, rawAttrs, selfClose) => {
    const lower = rawName.toLowerCase();
    const canon = CANONICAL_TAG[lower];
    if (!canon) return '';
    if (slash) {
      return `</${canon}>`;
    }
    const isRoot = canon === 'svg' && !rootSeen;
    if (canon === 'svg') {
      if (rootSeen) return '';
      rootSeen = true;
    }
    if (['rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'path'].includes(canon)) {
      primitiveCount++;
    }
    const safeAttrs = sanitizeAttrs(rawAttrs || '', isRoot);
    if (/\bon[a-z]+\s*=/i.test(safeAttrs) || DANGEROUS_VALUE_RE.test(safeAttrs.replace('xmlns="http://www.w3.org/2000/svg"', ''))) {
      tagFailed = true;
      return '';
    }
    return `<${canon}${safeAttrs}${selfClose ? '/' : ''}>`;
  });

  if (tagFailed || !rootSeen || primitiveCount < 3) return null;
  const finalSvg = rebuilt.replace(/\n{3,}/g, '\n').trim();
  if (!/^<svg\b/i.test(finalSvg) || !/<\/svg>$/i.test(finalSvg)) return null;
  if (Buffer.byteLength(finalSvg, 'utf8') > MAX_SVG_BYTES) return null;
  if (/\bon[a-z]+\s*=/i.test(finalSvg) || /<(?:script|foreignObject|iframe|object|embed|image|use)\b/i.test(finalSvg)) {
    return null;
  }
  return finalSvg;
}

function inferDiagramCategory(topic = '', colleagueId = '') {
  const t = String(topic || '').toLowerCase();
  const c = String(colleagueId || '').toLowerCase();
  if (c === 'ryan' || /(前膊|膊頭|肩推|平舉|側平舉|推舉|胸|掌上壓|背|划船|深蹲|腿|腹|健身|訓練|動作|姿勢|拉筋|重訓|啞鈴|槓鈴)/.test(t)) {
    return 'fitness';
  }
  if (c === 'evelyn' || /(股|支撐|阻力|止蝕|止盈|突破|回踩|vwap|均線|k線|短炒|買入|平倉|趨勢)/.test(t)) {
    return 'stock';
  }
  if (c === 'lucas' || /(分鏡|鏡位|場次|劇本|鏡頭|剪接)/.test(t)) {
    return 'storyboard';
  }
  return 'flow';
}

function matchVerifiedFitnessExercise(topic = '') {
  const t = String(topic || '').trim();
  if (!t) return null;
  if (/前平舉/.test(t)) return 'front_raise';
  if (/肩推|過頭推|阿諾德|坐姿.*推舉|啞鈴推舉|槓鈴推舉|推舉/.test(t)) return 'shoulder_press';
  if (/前膊|前三角/.test(t)) return 'front_raise';
  if (/側平舉|中膊|側三角/.test(t)) return 'lateral_raise';
  if (/後膊|後三角|臉拉|面拉|反向飛鳥|俯身飛鳥/.test(t)) return 'rear_delt';
  if (/深蹲|深屈|練腿/.test(t)) return 'squat';
  if (/掌上壓|伏地挺身|臥推|推胸|胸推|練胸/.test(t)) return 'chest_press';
  if (/划船|划艇|拉背|引體|練背/.test(t)) return 'row';
  return null;
}

// Reusable right-facing side-profile head (clear nose notch + eye on right side so direction is unmistakable)
function sideHeadRight(cx, cy) {
  return `<circle cx="${cx}" cy="${cy}" r="9.5" fill="none" stroke="#e2e8f0" stroke-width="2.4"/>
        <path d="M ${cx + 9} ${cy - 2} L ${cx + 13} ${cy + 1} L ${cx + 9} ${cy + 3}" fill="none" stroke="#e2e8f0" stroke-width="2" stroke-linejoin="round"/>
        <circle cx="${cx + 4.5}" cy="${cy - 2.5}" r="1.4" fill="#e2e8f0"/>`;
}

function buildFitnessSvg(topic = '') {
  const t = String(topic || '');
  const ex = matchVerifiedFitnessExercise(t);
  let subTitle = '動作分解示範';
  let p1Head = '1. 預備姿勢';
  let p1Tip = '挺胸收腹・穩住重心';
  let p2Head = '2. 發力頂點';
  let p2Tip = '控制肌群・慢放 2 秒';
  let panels = '';

  if (ex === 'front_raise') {
    subTitle = '啞鈴前平舉（前膊・側面視角）';
    p1Head = '1. 起始位（側面）';
    p1Tip = '垂手喺大腿前・收核心';
    p2Head = '2. 頂點（向前舉）';
    p2Tip = '雙手向前舉（非向兩邊）';
    panels = `
      <g transform="translate(80,108)">
        <text x="12" y="-44" fill="#94a3b8" font-size="8.5" text-anchor="middle" font-family="sans-serif">面向右方</text>
        <line x1="-22" y1="48" x2="36" y2="48" stroke="#475569" stroke-width="1.2"/>
        ${sideHeadRight(-4, -30)}
        <line x1="-4" y1="-20" x2="-4" y2="14" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        <line x1="-4" y1="14" x2="-10" y2="46" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        <line x1="-4" y1="14" x2="4" y2="46" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        <line x1="-10" y1="46" x2="-2" y2="46" stroke="#e2e8f0" stroke-width="2.6" stroke-linecap="round"/>
        <line x1="4" y1="46" x2="13" y2="46" stroke="#e2e8f0" stroke-width="2.6" stroke-linecap="round"/>
        <circle cx="-1" cy="-14" r="4.2" fill="#f5c66b"/>
        <line x1="-1" y1="-14" x2="8" y2="18" stroke="#2dd4bf" stroke-width="3.2" stroke-linecap="round"/>
        <rect x="4" y="16" width="12" height="6" rx="2" fill="#f5c66b"/>
        <path d="M 18 16 Q 46 6 44 -14" fill="none" stroke="#2dd4bf" stroke-width="2" stroke-dasharray="4 3" marker-end="url(#ocArr)"/>
      </g>
      <g transform="translate(248,108)">
        <line x1="-22" y1="48" x2="48" y2="48" stroke="#475569" stroke-width="1.2"/>
        <line x1="-4" y1="-14" x2="54" y2="-14" stroke="#94a3b8" stroke-width="1" stroke-dasharray="3 3"/>
        ${sideHeadRight(-4, -30)}
        <line x1="-4" y1="-20" x2="-4" y2="14" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        <line x1="-4" y1="14" x2="-10" y2="46" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        <line x1="-4" y1="14" x2="4" y2="46" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        <line x1="-10" y1="46" x2="-2" y2="46" stroke="#e2e8f0" stroke-width="2.6" stroke-linecap="round"/>
        <line x1="4" y1="46" x2="13" y2="46" stroke="#e2e8f0" stroke-width="2.6" stroke-linecap="round"/>
        <circle cx="-1" cy="-14" r="5.5" fill="#f5c66b"/>
        <polyline points="-1,-14 24,-12 45,-14" fill="none" stroke="#2dd4bf" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
        <rect x="43" y="-21" width="8" height="14" rx="2" fill="#f5c66b"/>
        <text x="32" y="-26" fill="#f5c66b" font-size="9" text-anchor="middle" font-family="sans-serif">向前舉至同肩平</text>
      </g>`;
  } else if (ex === 'shoulder_press') {
    subTitle = '啞鈴肩推（前／中膊・正面視角）';
    p1Head = '1. 起始位（正面）';
    p1Tip = '啞鈴齊耳・手肘微向前';
    p2Head = '2. 推頂位（正面）';
    p2Tip = '垂直推上・避免聳肩';
    panels = `
      <g transform="translate(92,110)">
        <circle cx="0" cy="-40" r="9.5" fill="none" stroke="#e2e8f0" stroke-width="2.4"/>
        <line x1="0" y1="-30" x2="0" y2="12" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        <line x1="0" y1="12" x2="-12" y2="44" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        <line x1="0" y1="12" x2="12" y2="44" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        <polyline points="-20,-34 -20,-18 20,-18 20,-34" fill="none" stroke="#2dd4bf" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        <rect x="-26" y="-40" width="12" height="5" rx="2" fill="#f5c66b"/>
        <rect x="14" y="-40" width="12" height="5" rx="2" fill="#f5c66b"/>
        <line x1="-30" y1="-26" x2="-30" y2="-50" stroke="#2dd4bf" stroke-width="2" stroke-dasharray="3 2" marker-end="url(#ocArr)"/>
        <line x1="30" y1="-26" x2="30" y2="-50" stroke="#2dd4bf" stroke-width="2" stroke-dasharray="3 2" marker-end="url(#ocArr)"/>
      </g>
      <g transform="translate(268,110)">
        <circle cx="0" cy="-36" r="9.5" fill="none" stroke="#e2e8f0" stroke-width="2.4"/>
        <line x1="0" y1="-26" x2="0" y2="12" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        <line x1="0" y1="12" x2="-12" y2="44" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        <line x1="0" y1="12" x2="12" y2="44" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        <polyline points="-12,-54 -9,-18 9,-18 12,-54" fill="none" stroke="#2dd4bf" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        <rect x="-18" y="-60" width="12" height="5" rx="2" fill="#f5c66b"/>
        <rect x="6" y="-60" width="12" height="5" rx="2" fill="#f5c66b"/>
        <circle cx="-9" cy="-18" r="4.5" fill="#f5c66b"/>
        <circle cx="9" cy="-18" r="4.5" fill="#f5c66b"/>
      </g>`;
  } else if (ex === 'lateral_raise') {
    subTitle = '啞鈴側平舉（中膊・正面視角）';
    p1Head = '1. 起始位（正面）';
    p1Tip = '手肘微曲・身軀唔擺';
    p2Head = '2. 頂點（向兩側）';
    p2Tip = '向左右平舉至肩高';
    panels = `
      <g transform="translate(92,108)">
        <circle cx="0" cy="-40" r="9.5" fill="none" stroke="#e2e8f0" stroke-width="2.4"/>
        <line x1="0" y1="-30" x2="0" y2="12" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        <line x1="0" y1="12" x2="-11" y2="44" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        <line x1="0" y1="12" x2="11" y2="44" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        <line x1="-6" y1="-22" x2="-18" y2="10" stroke="#2dd4bf" stroke-width="3" stroke-linecap="round"/>
        <line x1="6" y1="-22" x2="18" y2="10" stroke="#2dd4bf" stroke-width="3" stroke-linecap="round"/>
        <rect x="-24" y="8" width="11" height="5" rx="2" fill="#f5c66b"/>
        <rect x="13" y="8" width="11" height="5" rx="2" fill="#f5c66b"/>
        <path d="M 24 6 Q 38 -8 36 -22" fill="none" stroke="#2dd4bf" stroke-width="2" stroke-dasharray="3 2" marker-end="url(#ocArr)"/>
        <path d="M -24 6 Q -38 -8 -36 -22" fill="none" stroke="#2dd4bf" stroke-width="2" stroke-dasharray="3 2" marker-end="url(#ocArr)"/>
      </g>
      <g transform="translate(268,108)">
        <line x1="-44" y1="-22" x2="44" y2="-22" stroke="#94a3b8" stroke-width="1" stroke-dasharray="3 3"/>
        <circle cx="0" cy="-40" r="9.5" fill="none" stroke="#e2e8f0" stroke-width="2.4"/>
        <line x1="0" y1="-30" x2="0" y2="12" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        <line x1="0" y1="12" x2="-11" y2="44" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        <line x1="0" y1="12" x2="11" y2="44" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        <line x1="-6" y1="-22" x2="-38" y2="-22" stroke="#2dd4bf" stroke-width="3" stroke-linecap="round"/>
        <line x1="6" y1="-22" x2="38" y2="-22" stroke="#2dd4bf" stroke-width="3" stroke-linecap="round"/>
        <rect x="-45" y="-25" width="10" height="6" rx="2" fill="#f5c66b"/>
        <rect x="35" y="-25" width="10" height="6" rx="2" fill="#f5c66b"/>
        <circle cx="-6" cy="-22" r="4.5" fill="#f5c66b"/>
        <circle cx="6" cy="-22" r="4.5" fill="#f5c66b"/>
      </g>`;
  } else if (ex === 'rear_delt') {
    subTitle = '俯身反向飛鳥（後膊・側面視角）';
    p1Head = '1. 俯身起始（側面）';
    p1Tip = '背部挺直前傾・雙手垂下';
    p2Head = '2. 後拉頂點（側面）';
    p2Tip = '後膊發力向後上方打開';
    panels = `
      <g transform="translate(86,112)">
        <line x1="-30" y1="44" x2="36" y2="44" stroke="#475569" stroke-width="1.2"/>
        ${sideHeadRight(22, -26)}
        <line x1="16" y1="-16" x2="-10" y2="10" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        <polyline points="-10,10 -2,26 -8,44" fill="none" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        <line x1="-8" y1="44" x2="1" y2="44" stroke="#e2e8f0" stroke-width="2.6" stroke-linecap="round"/>
        <circle cx="13" cy="-14" r="4" fill="#f5c66b"/>
        <line x1="13" y1="-14" x2="16" y2="20" stroke="#2dd4bf" stroke-width="3" stroke-linecap="round"/>
        <rect x="11" y="18" width="11" height="6" rx="2" fill="#f5c66b"/>
        <path d="M 10 18 Q -6 8 -14 -12" fill="none" stroke="#2dd4bf" stroke-width="2" stroke-dasharray="3 2" marker-end="url(#ocArr)"/>
      </g>
      <g transform="translate(262,112)">
        <line x1="-30" y1="44" x2="36" y2="44" stroke="#475569" stroke-width="1.2"/>
        ${sideHeadRight(22, -26)}
        <line x1="16" y1="-16" x2="-10" y2="10" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        <polyline points="-10,10 -2,26 -8,44" fill="none" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        <line x1="-8" y1="44" x2="1" y2="44" stroke="#e2e8f0" stroke-width="2.6" stroke-linecap="round"/>
        <circle cx="12" cy="-15" r="5" fill="#f5c66b"/>
        <polyline points="12,-15 -6,-18 -20,-12" fill="none" stroke="#2dd4bf" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        <rect x="-28" y="-17" width="10" height="6" rx="2" fill="#f5c66b"/>
      </g>`;
  } else if (ex === 'squat') {
    subTitle = '深蹲動作要領（側面視角）';
    p1Head = '1. 預備位（側面）';
    p1Tip = '雙腳與肩寬・挺胸收腹';
    p2Head = '2. 下蹲位（側面）';
    p2Tip = '髖向後坐・膝蓋跟腳尖';
    panels = `
      <g transform="translate(88,108)">
        <line x1="-26" y1="46" x2="32" y2="46" stroke="#475569" stroke-width="1.2"/>
        ${sideHeadRight(-2, -32)}
        <line x1="-2" y1="-22" x2="-2" y2="12" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        <line x1="-2" y1="12" x2="-4" y2="45" stroke="#2dd4bf" stroke-width="3" stroke-linecap="round"/>
        <line x1="-4" y1="45" x2="6" y2="45" stroke="#e2e8f0" stroke-width="2.6" stroke-linecap="round"/>
        <line x1="-2" y1="-12" x2="22" y2="-10" stroke="#e2e8f0" stroke-width="2.6" stroke-linecap="round"/>
        <line x1="20" y1="0" x2="20" y2="24" stroke="#2dd4bf" stroke-width="2" stroke-dasharray="3 2" marker-end="url(#ocArr)"/>
      </g>
      <g transform="translate(262,108)">
        <line x1="-26" y1="46" x2="32" y2="46" stroke="#475569" stroke-width="1.2"/>
        ${sideHeadRight(6, -16)}
        <line x1="4" y1="-6" x2="-14" y2="18" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        <polyline points="-14,18 14,20 2,45" fill="none" stroke="#2dd4bf" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
        <line x1="2" y1="45" x2="12" y2="45" stroke="#e2e8f0" stroke-width="2.6" stroke-linecap="round"/>
        <line x1="2" y1="2" x2="28" y2="-2" stroke="#e2e8f0" stroke-width="2.6" stroke-linecap="round"/>
        <circle cx="-14" cy="18" r="4.5" fill="#f5c66b"/>
      </g>`;
  } else if (ex === 'chest_press') {
    subTitle = '掌上壓／推胸（側面視角）';
    p1Head = '1. 最低位（側面）';
    p1Tip = '手肘約 45 度・身體成直線';
    p2Head = '2. 推頂位（側面）';
    p2Tip = '胸肌發力推起・核心繃緊';
    panels = `
      <g transform="translate(92,118)">
        <line x1="-54" y1="30" x2="54" y2="30" stroke="#475569" stroke-width="1.2"/>
        <line x1="-42" y1="28" x2="22" y2="10" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        ${sideHeadRight(32, 4)}
        <polyline points="16,12 10,22 20,29" fill="none" stroke="#2dd4bf" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="16" cy="12" r="4" fill="#f5c66b"/>
      </g>
      <g transform="translate(268,118)">
        <line x1="-54" y1="30" x2="54" y2="30" stroke="#475569" stroke-width="1.2"/>
        <line x1="-42" y1="28" x2="22" y2="-10" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        ${sideHeadRight(32, -16)}
        <line x1="16" y1="-6" x2="20" y2="29" stroke="#2dd4bf" stroke-width="3" stroke-linecap="round"/>
        <circle cx="16" cy="-6" r="5" fill="#f5c66b"/>
        <line x1="2" y1="8" x2="2" y2="-14" stroke="#2dd4bf" stroke-width="2" stroke-dasharray="3 2" marker-end="url(#ocArr)"/>
      </g>`;
  } else if (ex === 'row') {
    subTitle = '俯身划船（背肌・側面視角）';
    p1Head = '1. 下放伸展（側面）';
    p1Tip = '背平挺胸・啞鈴垂直垂下';
    p2Head = '2. 後拉頂點（側面）';
    p2Tip = '手肘拉向髖側・夾緊背肌';
    panels = `
      <g transform="translate(86,112)">
        <line x1="-30" y1="44" x2="36" y2="44" stroke="#475569" stroke-width="1.2"/>
        ${sideHeadRight(22, -26)}
        <line x1="16" y1="-16" x2="-10" y2="10" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        <polyline points="-10,10 -2,26 -8,44" fill="none" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        <line x1="-8" y1="44" x2="1" y2="44" stroke="#e2e8f0" stroke-width="2.6" stroke-linecap="round"/>
        <line x1="12" y1="-12" x2="12" y2="22" stroke="#2dd4bf" stroke-width="3" stroke-linecap="round"/>
        <rect x="6" y="20" width="12" height="6" rx="2" fill="#f5c66b"/>
        <line x1="4" y1="16" x2="-12" y2="2" stroke="#2dd4bf" stroke-width="2" stroke-dasharray="3 2" marker-end="url(#ocArr)"/>
      </g>
      <g transform="translate(262,112)">
        <line x1="-30" y1="44" x2="36" y2="44" stroke="#475569" stroke-width="1.2"/>
        ${sideHeadRight(22, -26)}
        <line x1="16" y1="-16" x2="-10" y2="10" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        <polyline points="-10,10 -2,26 -8,44" fill="none" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        <line x1="-8" y1="44" x2="1" y2="44" stroke="#e2e8f0" stroke-width="2.6" stroke-linecap="round"/>
        <polyline points="12,-12 -6,-6 0,8" fill="none" stroke="#2dd4bf" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        <rect x="-4" y="6" width="12" height="6" rx="2" fill="#f5c66b"/>
        <circle cx="8" cy="-10" r="5" fill="#f5c66b"/>
      </g>`;
  } else {
    subTitle = xmlEsc(t.slice(0, 18) || '訓練動作分解');
    panels = `
      <g transform="translate(92,108)">
        <circle cx="0" cy="-42" r="10" fill="none" stroke="#e2e8f0" stroke-width="2.6"/>
        <line x1="0" y1="-32" x2="0" y2="10" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        <line x1="0" y1="10" x2="-12" y2="44" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        <line x1="0" y1="10" x2="12" y2="44" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        <line x1="0" y1="-22" x2="-18" y2="-2" stroke="#2dd4bf" stroke-width="3" stroke-linecap="round"/>
        <line x1="0" y1="-22" x2="18" y2="-2" stroke="#2dd4bf" stroke-width="3" stroke-linecap="round"/>
      </g>
      <g transform="translate(268,108)">
        <circle cx="0" cy="-42" r="10" fill="none" stroke="#e2e8f0" stroke-width="2.6"/>
        <line x1="0" y1="-32" x2="0" y2="10" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        <line x1="0" y1="10" x2="-12" y2="44" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        <line x1="0" y1="10" x2="12" y2="44" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        <line x1="0" y1="-22" x2="-24" y2="-38" stroke="#2dd4bf" stroke-width="3" stroke-linecap="round"/>
        <line x1="0" y1="-22" x2="24" y2="-38" stroke="#2dd4bf" stroke-width="3" stroke-linecap="round"/>
        <circle cx="0" cy="-22" r="5" fill="#f5c66b"/>
      </g>`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 220" width="100%">
  <defs>
    <marker id="ocArr" markerWidth="7" markerHeight="7" refX="5" refY="3.5" orient="auto">
      <polygon points="0,0 7,3.5 0,7" fill="#2dd4bf"/>
    </marker>
  </defs>
  <rect x="0" y="0" width="360" height="220" rx="12" fill="#0b1220"/>
  <text x="180" y="24" fill="#f8fafc" font-size="13.5" font-weight="bold" text-anchor="middle" font-family="sans-serif">${xmlEsc(subTitle)}</text>
  <rect x="14" y="38" width="156" height="164" rx="10" fill="#132033" stroke="#2dd4bf" stroke-opacity="0.35" stroke-width="1.2"/>
  <rect x="190" y="38" width="156" height="164" rx="10" fill="#132033" stroke="#f5c66b" stroke-opacity="0.45" stroke-width="1.2"/>
  <line x1="173" y1="114" x2="187" y2="114" stroke="#2dd4bf" stroke-width="2" marker-end="url(#ocArr)"/>
  <text x="92" y="56" fill="#2dd4bf" font-size="11" font-weight="bold" text-anchor="middle" font-family="sans-serif">${xmlEsc(p1Head)}</text>
  <text x="268" y="56" fill="#f5c66b" font-size="11" font-weight="bold" text-anchor="middle" font-family="sans-serif">${xmlEsc(p2Head)}</text>
  ${panels}
  <text x="92" y="186" fill="#cbd5e1" font-size="10" text-anchor="middle" font-family="sans-serif">${xmlEsc(p1Tip)}</text>
  <text x="268" y="186" fill="#cbd5e1" font-size="10" text-anchor="middle" font-family="sans-serif">${xmlEsc(p2Tip)}</text>
</svg>`;
}

function buildStockSvg(topic = '') {
  const cleanTitle = xmlEsc(String(topic || '支持阻力與止蝕止盈示意').slice(0, 20));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 220" width="100%">
  <defs>
    <marker id="stArr" markerWidth="6" markerHeight="6" refX="4" refY="3" orient="auto">
      <polygon points="0,0 6,3 0,6" fill="#2dd4bf"/>
    </marker>
  </defs>
  <rect x="0" y="0" width="360" height="220" rx="12" fill="#0b1220"/>
  <text x="180" y="24" fill="#f8fafc" font-size="13" font-weight="bold" text-anchor="middle" font-family="sans-serif">${cleanTitle}</text>
  <rect x="24" y="38" width="312" height="148" rx="8" fill="#132033" stroke="#334155" stroke-width="1"/>
  <line x1="34" y1="62" x2="326" y2="62" stroke="#2dd4bf" stroke-width="1.4" stroke-dasharray="5 4"/>
  <text x="322" y="56" fill="#2dd4bf" font-size="10" text-anchor="end" font-family="sans-serif">目標位 / 阻力區</text>
  <line x1="34" y1="122" x2="326" y2="122" stroke="#f5c66b" stroke-width="1.3" stroke-dasharray="4 3"/>
  <text x="322" y="116" fill="#f5c66b" font-size="10" text-anchor="end" font-family="sans-serif">支持位 / VWAP</text>
  <line x1="34" y1="158" x2="326" y2="158" stroke="#f87171" stroke-width="1.3" stroke-dasharray="4 3"/>
  <text x="322" y="172" fill="#f87171" font-size="10" text-anchor="end" font-family="sans-serif">硬性止蝕位</text>
  <polyline points="42,146 78,132 108,138 142,118 176,124 214,96 248,104 294,66" fill="none" stroke="#2dd4bf" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" marker-end="url(#stArr)"/>
  <circle cx="142" cy="118" r="4.5" fill="#f5c66b"/>
  <text x="142" y="108" fill="#f5c66b" font-size="9.5" text-anchor="middle" font-family="sans-serif">回踩買入</text>
  <circle cx="294" cy="66" r="4.5" fill="#2dd4bf"/>
  <text x="180" y="204" fill="#94a3b8" font-size="10" text-anchor="middle" font-family="sans-serif">只作結構示意，實際價位以 Evelyn 即市報價與工具為準</text>
</svg>`;
}

function buildStoryboardSvg(topic = '') {
  const cleanTitle = xmlEsc(String(topic || '三鏡文字分鏡草圖').slice(0, 20));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 220" width="100%">
  <defs>
    <marker id="sbArr" markerWidth="6" markerHeight="6" refX="4" refY="3" orient="auto">
      <polygon points="0,0 6,3 0,6" fill="#f5c66b"/>
    </marker>
  </defs>
  <rect x="0" y="0" width="360" height="220" rx="12" fill="#0b1220"/>
  <text x="180" y="26" fill="#f8fafc" font-size="13.5" font-weight="bold" text-anchor="middle" font-family="sans-serif">${cleanTitle}</text>
  <rect x="16" y="48" width="98" height="128" rx="8" fill="#132033" stroke="#2dd4bf" stroke-opacity="0.5"/>
  <rect x="131" y="48" width="98" height="128" rx="8" fill="#132033" stroke="#f5c66b" stroke-opacity="0.55"/>
  <rect x="246" y="48" width="98" height="128" rx="8" fill="#132033" stroke="#2dd4bf" stroke-opacity="0.5"/>
  <line x1="116" y1="112" x2="128" y2="112" stroke="#f5c66b" stroke-width="2" marker-end="url(#sbArr)"/>
  <line x1="231" y1="112" x2="243" y2="112" stroke="#f5c66b" stroke-width="2" marker-end="url(#sbArr)"/>
  <rect x="28" y="64" width="74" height="46" rx="4" fill="#0f172a" stroke="#475569"/>
  <circle cx="65" cy="84" r="9" fill="none" stroke="#e2e8f0" stroke-width="2"/>
  <rect x="143" y="64" width="74" height="46" rx="4" fill="#0f172a" stroke="#475569"/>
  <polyline points="154,96 176,78 192,90 208,72" fill="none" stroke="#f5c66b" stroke-width="2"/>
  <rect x="258" y="64" width="74" height="46" rx="4" fill="#0f172a" stroke="#475569"/>
  <circle cx="295" cy="87" r="12" fill="none" stroke="#2dd4bf" stroke-width="2"/>
  <text x="65" y="136" fill="#2dd4bf" font-size="11.5" font-weight="bold" text-anchor="middle" font-family="sans-serif">鏡 1 開場</text>
  <text x="65" y="156" fill="#cbd5e1" font-size="10" text-anchor="middle" font-family="sans-serif">建立場景與人物</text>
  <text x="180" y="136" fill="#f5c66b" font-size="11.5" font-weight="bold" text-anchor="middle" font-family="sans-serif">鏡 2 衝突</text>
  <text x="180" y="156" fill="#cbd5e1" font-size="10" text-anchor="middle" font-family="sans-serif">節奏加快切近鏡</text>
  <text x="295" y="136" fill="#2dd4bf" font-size="11.5" font-weight="bold" text-anchor="middle" font-family="sans-serif">鏡 3 轉折</text>
  <text x="295" y="156" fill="#cbd5e1" font-size="10" text-anchor="middle" font-family="sans-serif">留白懸念收尾</text>
  <text x="180" y="200" fill="#94a3b8" font-size="10" text-anchor="middle" font-family="sans-serif">純文字分鏡結構草圖（唔生成影片以節省額度）</text>
</svg>`;
}

function buildFlowSvg(topic = '') {
  const cleanTitle = xmlEsc(String(topic || '重點步驟示意圖').slice(0, 22));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 220" width="100%">
  <defs>
    <marker id="flArr" markerWidth="6" markerHeight="6" refX="4" refY="3" orient="auto">
      <polygon points="0,0 6,3 0,6" fill="#2dd4bf"/>
    </marker>
  </defs>
  <rect x="0" y="0" width="360" height="220" rx="12" fill="#0b1220"/>
  <text x="180" y="30" fill="#f8fafc" font-size="13.5" font-weight="bold" text-anchor="middle" font-family="sans-serif">${cleanTitle}</text>
  <rect x="18" y="62" width="96" height="98" rx="10" fill="#132033" stroke="#2dd4bf" stroke-opacity="0.55" stroke-width="1.3"/>
  <rect x="132" y="62" width="96" height="98" rx="10" fill="#132033" stroke="#f5c66b" stroke-opacity="0.6" stroke-width="1.3"/>
  <rect x="246" y="62" width="96" height="98" rx="10" fill="#132033" stroke="#2dd4bf" stroke-opacity="0.55" stroke-width="1.3"/>
  <line x1="116" y1="111" x2="129" y2="111" stroke="#2dd4bf" stroke-width="2" marker-end="url(#flArr)"/>
  <line x1="230" y1="111" x2="243" y2="111" stroke="#2dd4bf" stroke-width="2" marker-end="url(#flArr)"/>
  <circle cx="66" cy="92" r="14" fill="#0f172a" stroke="#2dd4bf" stroke-width="2"/>
  <text x="66" y="96" fill="#2dd4bf" font-size="12" font-weight="bold" text-anchor="middle" font-family="sans-serif">1</text>
  <circle cx="180" cy="92" r="14" fill="#0f172a" stroke="#f5c66b" stroke-width="2"/>
  <text x="180" y="96" fill="#f5c66b" font-size="12" font-weight="bold" text-anchor="middle" font-family="sans-serif">2</text>
  <circle cx="294" cy="92" r="14" fill="#0f172a" stroke="#2dd4bf" stroke-width="2"/>
  <text x="294" y="96" fill="#2dd4bf" font-size="12" font-weight="bold" text-anchor="middle" font-family="sans-serif">3</text>
  <text x="66" y="130" fill="#e2e8f0" font-size="12" font-weight="bold" text-anchor="middle" font-family="sans-serif">準備</text>
  <text x="66" y="148" fill="#94a3b8" font-size="10" text-anchor="middle" font-family="sans-serif">確認目標</text>
  <text x="180" y="130" fill="#f5c66b" font-size="12" font-weight="bold" text-anchor="middle" font-family="sans-serif">執行</text>
  <text x="180" y="148" fill="#94a3b8" font-size="10" text-anchor="middle" font-family="sans-serif">拆解重點</text>
  <text x="294" y="130" fill="#e2e8f0" font-size="12" font-weight="bold" text-anchor="middle" font-family="sans-serif">檢視</text>
  <text x="294" y="148" fill="#94a3b8" font-size="10" text-anchor="middle" font-family="sans-serif">核對結果</text>
  <text x="180" y="192" fill="#94a3b8" font-size="10.5" text-anchor="middle" font-family="sans-serif">可再講具體步驟，我幫你換成更貼題嘅示意圖</text>
</svg>`;
}

function buildFallbackDiagramSvg({ topic = '', colleagueId = '' } = {}) {
  const cat = inferDiagramCategory(topic, colleagueId);
  if (cat === 'fitness') return buildFitnessSvg(topic);
  if (cat === 'stock') return buildStockSvg(topic);
  if (cat === 'storyboard') return buildStoryboardSvg(topic);
  return buildFlowSvg(topic);
}

function resolveDiagramTopic(topic = '', contextHint = '') {
  const rawTopic = stripEmojis(topic).trim();
  const isGeneric = !rawTopic || /^(?:咁|嗰個|呢個|可?唔?可以|麻煩|幫我)?(?:用圖|畫(?:張|個|幅)?圖|出(?:張|個|幅)?圖|圖示範|示範圖|示意圖|圖解|動作圖|姿勢圖|畫俾我睇|比張圖|俾張圖|睇下張圖|示範|解釋)(?:下|俾我睇|一次|呢個|呢樣|一下)?[？?。!！\s]*$/.test(rawTopic)
    || /^(?:咁|可?唔?可以|幫我|麻煩)?(?:用圖示範|畫圖示範|用圖解釋|用圖講解|出圖示範|比張圖我|俾張圖我)[呀啊啦呢嘛？?。!！\s]*$/.test(rawTopic);
  if (!isGeneric && rawTopic.length >= 2) {
    return rawTopic.slice(0, 48);
  }
  const hint = stripEmojis(contextHint).trim();
  const match =
    hint.match(/(啞鈴前平舉|前平舉|啞鈴肩推|肩推|側平舉|深蹲|掌上壓|引體上升|划船|硬拉|臥推|前膊|中膊|後膊|膊頭|二頭肌|三頭肌|背肌|胸肌|核心)/) ||
    hint.match(/原本話題[：:]\s*([^\n。]{2,36})/) ||
    hint.match(/([A-Z]{2,5}\s*(?:突破|回踩|止蝕|走勢)?)/);
  if (match && match[1]) return match[1].trim().slice(0, 48);
  return rawTopic || '重點示意圖';
}

async function generateSimpleDiagram({
  ai = null,
  runGeminiUnified = null,
  topic = '',
  colleagueId = 'claire',
  contextHint = '',
} = {}) {
  const cleanTopic = resolveDiagramTopic(topic, contextHint);
  const verifiedExercise = matchVerifiedFitnessExercise(cleanTopic);
  const cat = inferDiagramCategory(cleanTopic, colleagueId);

  // Use anatomically verified deterministic vector diagrams for standard gym poses & stock price schematics
  // so Gemini never hallucinates e.g. a front-view lateral raise when demonstrating a front raise.
  if (verifiedExercise || cat === 'stock') {
    const verifiedSvg = sanitizeDiagramSvg(buildFallbackDiagramSvg({ topic: cleanTopic, colleagueId }));
    if (verifiedSvg) {
      const isSideView = ['front_raise', 'rear_delt', 'squat', 'chest_press', 'row'].includes(verifiedExercise);
      return {
        ok: true,
        title: cleanTopic,
        svg: verifiedSvg,
        caption: verifiedExercise
          ? `標準動作分解圖（${isSideView ? '側面視角' : '正面視角'}，避免 AI 畫錯姿勢；零額度消耗）。`
          : '標準價位結構示意圖（實際價位以即市數據為準；零額度消耗）。',
        source: verifiedExercise ? '標準動作向量圖' : '標準結構示意圖',
        fallback: true,
        verifiedTemplate: true,
      };
    }
  }

  let finalSvg = null;
  let usedAi = false;

  if (ai && typeof runGeminiUnified === 'function') {
    const sys =
      '你係專業向量圖設計師，只負責輸出單一簡潔易明嘅 SVG 示意圖。硬性要求：\n' +
      '1. 只輸出 <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 220">...</svg>，前後唔好加任何解釋或 markdown 圍欄。\n' +
      '2. 深色背景 #0b1220，卡片 #132033，主要線條用 #2dd4bf（青）、重點標記用 #f5c66b（金）、輔助文字用 #e2e8f0 與 #94a3b8。\n' +
      '3. 若為流程／概念／結構，畫簡潔框圖與箭咀並加短繁體中文提示。\n' +
      '4. 嚴禁使用 Emoji、script、style、foreignObject、image、use、外部 URL 或任何 on* 屬性，總長度控制在 6000 bytes 內。';
    const userMsg = `主題：${cleanTopic}\n同事角色：${colleagueId}${contextHint ? `\n參考上文：${String(contextHint).slice(0, 320)}` : ''}`;
    try {
      const resp = await runGeminiUnified(
        ai,
        {
          model: 'gemini-helium',
          preferLite: true,
          system_instruction: sys,
          input: userMsg,
          generation_config: { thinking_level: 'minimal', max_output_tokens: 1400 },
        },
        10000
      );
      const candidate = sanitizeDiagramSvg(resp?.output_text || '');
      if (candidate) {
        finalSvg = candidate;
        usedAi = true;
      }
    } catch {
      finalSvg = null;
    }
  }

  if (!finalSvg) {
    finalSvg = sanitizeDiagramSvg(buildFallbackDiagramSvg({ topic: cleanTopic, colleagueId }));
  }
  return {
    ok: Boolean(finalSvg),
    title: cleanTopic,
    svg: finalSvg || '',
    caption: usedAi
      ? '由 AI 即場繪製簡潔向量示意圖（可再講想改邊個細節）。'
      : '已用內置離線向量圖模板即時繪製（零額度消耗）。',
    source: usedAi ? 'AI 向量示意圖' : '內置示意圖引擎',
    fallback: !usedAi,
    verifiedTemplate: !usedAi,
  };
}

module.exports = {
  WANTS_DIAGRAM_RE,
  MAX_SVG_BYTES,
  sanitizeDiagramSvg,
  matchVerifiedFitnessExercise,
  buildFallbackDiagramSvg,
  inferDiagramCategory,
  resolveDiagramTopic,
  generateSimpleDiagram,
};
