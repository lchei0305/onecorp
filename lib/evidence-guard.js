'use strict';
/* 防敷衍：同事聲稱已改/已設定/已完成/已同步/已轉交/已查到，
   必須有真工具/狀態變更證據先俾出；冇證據改寫成未做到+原因。
   有證據就附實際結果，唔准淨係空話。 */
const CLAIM_PATTERNS = [
  { kind: 'change', re: /(已|已經)[^，。,.]{0,8}?(改|修正|更新|同步|設定|建立|新增|刪除|取消|完成|辦妥|處理好|搞掂)/ },
  { kind: 'change', re: /(系統|後台|工具).{0,12}(已|已經).{0,8}(修正|更新|同步|設定)/ },
  { kind: 'handoff', re: /(已|已經)(轉交|交俾|交給|派俾|通知咗|通知了)/ },
  { kind: 'lookup', re: /(已|已經)(查到|查核|核實|搵到|找到)/ },
  { kind: 'change', re: /(準備好|已準備).{0,10}(即查|推送|通知|執行)/ },
];
function detectClaims(text) {
  const claims = [];
  for (const line of String(text || '').split('\n')) {
    for (const p of CLAIM_PATTERNS) if (p.re.test(line)) { claims.push({ kind: p.kind, line: line.trim() }); break; }
  }
  return claims;
}
/* evidence: { executed: [string] 系統真執行摘要, actions: [type], liveReport: string 真查核結果, handoff: bool } */
function hasEvidence(kind, evidence = {}) {
  const executed = (evidence.executed || []).filter(Boolean);
  const actions = (evidence.actions || []).filter(Boolean);
  if (kind === 'lookup') return Boolean(evidence.liveReport) || executed.length > 0;
  if (kind === 'handoff') return Boolean(evidence.handoff) || executed.length > 0;
  return executed.length > 0 || actions.length > 0;
}
function evidenceSummary(evidence = {}) {
  const parts = [];
  for (const e of (evidence.executed || []).filter(Boolean).slice(0, 3)) parts.push(String(e).slice(0, 120));
  if (!parts.length && (evidence.actions || []).length) parts.push('系統動作：' + evidence.actions.join('、'));
  if (!parts.length && evidence.liveReport) parts.push('已附真查核結果（見上文店名/地址/數據）');
  return parts;
}
// Claimed new stop in a completion line, e.g. 更新為文華里 / 改做文華里.
function claimedStop(line) {
  const m = String(line || '').match(/(?:更新為|改為|改做|改返|轉做|換做|上車地點[^，。]{0,8}?(?:為|係))\s*([^\s，。,.？?！!]{2,12})/);
  return m ? m[1].replace(/站$/, '') : '';
}
function guardCompletionClaims(text, evidence = {}) {
  const claims = detectClaims(text);
  if (!claims.length) return { text, blocked: [], verified: [] };
  const blocked = [], verified = [];
  let out = String(text || '');
  for (const c of claims) {
    // Content correspondence: evidence existing is not enough. If the claim
    // names a new stop but the actual record still has another stop, block.
    const claimed = claimedStop(c.line);
    const actualStop = String(evidence.facts?.stopName || '').trim();
    if (claimed && actualStop && claimed !== actualStop) {
      blocked.push(c);
      out = out.split('\n').map((line) =>
        line.trim() === c.line
          ? `未做到：上車站記錄仍係${actualStop}，唔係${claimed}，唔可以聲稱已改。`
          : line
      ).join('\n');
      continue;
    }
    if (hasEvidence(c.kind, evidence)) { verified.push(c); continue; }
    blocked.push(c);
    // 改寫該行：未做到+原因，唔准保留完成聲稱
    out = out.split('\n').map((line) =>
      line.trim() === c.line
        ? '未做到：系統冇真執行/查核證據，唔可以聲稱已完成。請再講一次要改咩，我用真工具做完先報實際結果。'
        : line
    ).join('\n');
  }
  // 有證據但冇附實際結果 -> 補上
  if (verified.length && !/實際結果|系統動作|真查核結果/.test(out)) {
    const sum = evidenceSummary(evidence);
    if (sum.length) out += '\n• 實際結果：' + sum.join('；');
  }
  return { text: out, blocked, verified };
}
// Short direct replies: no 結論先行 template, no 工具準備好/隨時候命 filler.
function shortenReply(text) {
  return String(text || '')
    .split('\n')
    .map((l) => l.replace(/^\s*結論先行[：:]\s*/, '').trimEnd())
    .filter((l) => !/(工具|班次工具).{0,8}(已準備好|準備好|隨時候命)|已準備好一次性即查|隨時候命/.test(l))
    .join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
module.exports = { detectClaims, hasEvidence, guardCompletionClaims, claimedStop, shortenReply };
