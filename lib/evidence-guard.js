'use strict';
/* 防敷衍與嚴格誠實驗證器（全體 11 位同事共用）
 * 1. 全站回覆零 Emoji、短直接（去除「結論先行：」與「工具準備好／隨時候命」廢話）。
 * 2. 所有完成／改動／查到／轉交聲稱必須對應真實工具回執（receipts）及讀返數值：
 *    - 無 changed:true 回執 -> 攔截並改寫「未做到＋原因」
 *    - 聲稱嘅巴士站名同實際記錄唔同 -> 攔截並更正為資料庫真實站名
 *    - 聲稱嘅記帳金額同實際記錄唔同 -> 攔截並更正為資料庫真實金額
 *    - 網頁／連結查詢失敗卻聲稱查到或轉交 -> 攔截並老實報錯
 *    - 股價工具失敗卻報出具體美元股價 -> 攔截並標「未能核實實時股價」
 *    - 要求改 App 程式碼／介面設計 -> 攔截完成聲稱，明確說明超出運行時權限
 * 3. 自傷危機訊號硬保障：必附香港 24 小時免費求助熱線。
 */

const EMOJI_RE = /\p{Extended_Pictographic}/gu;

const HK_CRISIS_SUPPORT_TEXT =
  '如果你而家覺得好辛苦或者有傷害自己嘅念頭，請即時搵身邊信任嘅人或者專業支援：\n' +
  '• 情緒通（24 小時精神健康支援）：18111\n' +
  '• 撒瑪利亞防止自殺會（24 小時）：2389 2222\n' +
  '• 生命熱線（24 小時）：2382 0000\n' +
  '• 緊急情況請即致電：999';

const CLAIM_PATTERNS = [
  { kind: 'change', re: /(已|已經)(徹底|全面|按你指示|成功|順利|幫你|即時|自動)?(?:將[^。\n]{1,24})?(改|修正|更正|更新|同步|設定|設好|建立|新增|加入|寫入|存入|入帳|記低|記錄|刪除|刪咗|移除|取消|完成|辦妥|處理好|搞掂)/ },
  { kind: 'change', re: /(系統|後台|工具|資料庫).{0,12}(已|已經).{0,8}(修正|更新|同步|設定|寫入|刪除)/ },
  { kind: 'handoff', re: /(已|已經)(轉交|交俾|交給|派俾|通知咗|通知了)/ },
  { kind: 'lookup', re: /(已|已經)(查到|查核|核實|搵到|找到|讀到)/ },
  { kind: 'change', re: /(準備好|已準備).{0,10}(即查|推送|通知|執行)/ },
];

function stripEmojis(text) {
  return String(text || '').replace(EMOJI_RE, '').replace(/\uFE0F/g, '').replace(/[ \t]{2,}/g, ' ').trim();
}

function shortenReply(text) {
  let out = stripEmojis(text)
    .replace(/\*\*/g, '')
    .replace(/^#{1,4}\s*/gm, '')
    .replace(/^結論先行[：:\s]*/gm, '');
  out = out
    .split('\n')
    .filter((ln) => {
      const s = ln.trim();
      if (!s) return true;
      if (/^即時班次工具[：:]/.test(s)) return false;
      if (/已隨時候命/.test(s)) return false;
      if (/已準備好一次性即查.{0,24}實時班次（唔會自動記[線錄]）/.test(s)) return false;
      return true;
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return out;
}

function detectClaims(text) {
  const claims = [];
  for (const line of String(text || '').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    // Skip lines that explicitly negate completion (e.g. 未做到 / 唔可以 / 未有改動 / 查唔到)
    if (/^(?:未做到|做唔到|未能|查唔到|唔可以|未有改動|暫未)/.test(trimmed)) continue;
    for (const p of CLAIM_PATTERNS) {
      if (p.re.test(trimmed)) {
        claims.push({ kind: p.kind, line: trimmed });
        break;
      }
    }
  }
  return claims;
}

function hasEvidence(kind, evidence = {}) {
  const executed = (evidence.executed || []).filter(Boolean);
  const actions = (evidence.actions || []).filter(Boolean);
  const receipts = Array.isArray(evidence.receipts) ? evidence.receipts : [];
  if (kind === 'lookup') {
    return Boolean(evidence.liveReport) || executed.length > 0 || receipts.some((r) => r && r.ok && r.domain !== 'system');
  }
  if (kind === 'handoff') {
    return Boolean(evidence.handoff) || executed.length > 0;
  }
  return executed.length > 0 || actions.length > 0 || receipts.some((r) => r && r.ok && r.changed);
}

function evidenceSummary(evidence = {}) {
  const parts = [];
  const receipts = Array.isArray(evidence.receipts) ? evidence.receipts : [];
  for (const r of receipts.filter((x) => x && x.ok && x.changed).slice(0, 3)) {
    const detail = r.before ? `${r.before} → ${r.after}` : r.after;
    if (detail) parts.push(String(detail).slice(0, 120));
  }
  if (!parts.length) {
    for (const e of (evidence.executed || []).filter(Boolean).slice(0, 3)) parts.push(String(e).slice(0, 120));
  }
  if (!parts.length && (evidence.actions || []).length) parts.push('系統動作：' + evidence.actions.join('、'));
  if (!parts.length && evidence.liveReport) parts.push('已附真查核結果（見上文數據）');
  return parts;
}

function extractMentionedStop(line, actualStop) {
  const m =
    line.match(/(?:改做|改為|改返|改去|更新為|更新做|同步為|設為|鎖定|改咗做|轉去)\s*([^\s，。,.!！?？（()）「」『』｜|；;：:]{2,12}?)(?:站|上車|$|[，。,.!！?？（()）；;])/) ||
    line.match(/上車(?:地點|站)(?:已)?[^，。,.]{0,8}?(?:為|做|係|去)\s*([^\s，。,.!！?？（()）「」『』｜|；;：:]{2,12})/);
  if (!m) return '';
  const cand = m[1].replace(/(?:巴士站|總站|站)$/, '').trim();
  const actual = String(actualStop || '').replace(/(?:巴士站|總站|站)$/, '').trim();
  if (!cand || !actual) return '';
  if (/成功|完成|通知|提醒|方向|時間|往/.test(cand)) return '';
  if (cand === actual || actual.includes(cand) || cand.includes(actual)) return '';
  return cand;
}

function extractClaimedAmounts(line) {
  const out = [];
  for (const m of String(line || '').matchAll(/(?:HK\$|港幣|\$)\s*(\d+(?:,\d+)*(?:\.\d+)?)/gi)) {
    const n = Number(m[1].replace(/,/g, ''));
    if (Number.isFinite(n) && n > 0) out.push(n);
  }
  return out;
}

function guardCompletionClaims(text, evidence = {}) {
  const claims = detectClaims(text);
  if (!claims.length) return { text, blocked: [], verified: [] };
  const blocked = [];
  const verified = [];
  const lines = String(text || '').split('\n');
  const receipts = Array.isArray(evidence.receipts) ? evidence.receipts : [];
  const busReceipt = receipts.find((r) => r && r.domain === 'bus' && r.facts?.stopName);
  const actualStop = String(evidence.facts?.stopName || busReceipt?.facts?.stopName || '').trim();
  const ledgerChanged = receipts.filter((r) => r && r.domain === 'ledger' && r.changed && Number.isFinite(Number(r.facts?.amount)));
  const webFailed = receipts.find((r) => r && r.domain === 'web' && !r.ok);
  const investFailed = receipts.find((r) => r && r.domain === 'invest' && !r.ok);
  const firstFailErr = receipts.find((r) => r && !r.ok && r.error)?.error || '';

  const claimSet = new Set(claims.map((c) => c.line));
  const outLines = lines.map((rawLine) => {
    const trimmed = rawLine.trim();
    if (!claimSet.has(trimmed)) return rawLine;
    const claim = claims.find((c) => c.line === trimmed);
    if (!claim) return rawLine;

    // 1. Out-of-scope code/UI modification
    if (evidence.outOfScope) {
      blocked.push({ ...claim, reason: 'out_of_scope' });
      return '做唔到：我係運行中嘅 AI 助理，冇權限修改 App 程式碼、版面設計或介面樣式。';
    }

    // 2. Check evidence existence
    if (!hasEvidence(claim.kind, evidence)) {
      blocked.push({ ...claim, reason: 'no_evidence' });
      return `未做到：${firstFailErr || '系統未有真執行或查核證據，唔可以聲稱已完成。'}`;
    }

    // 3. Bus stop correspondence check
    if (actualStop && claim.kind === 'change') {
      const wrongStop = extractMentionedStop(trimmed, actualStop);
      if (wrongStop) {
        blocked.push({ ...claim, reason: `stop_mismatch:${wrongStop}!=${actualStop}` });
        return `未做到：上車站記錄仍係${actualStop}，唔係${wrongStop}（已核對資料庫，未有強行寫入錯誤站名）。`;
      }
    }

    // 4. Ledger amount correspondence check
    if (ledgerChanged.length && claim.kind === 'change' && /入帳|記帳|記低|草稿|改|更正/.test(trimmed)) {
      const claimedAmts = extractClaimedAmounts(trimmed);
      if (claimedAmts.length) {
        const validAmts = ledgerChanged.map((r) => Number(r.facts.amount));
        const mismatch = claimedAmts.find((a) => !validAmts.some((v) => Math.abs(v - a) < 0.02));
        if (mismatch !== undefined) {
          blocked.push({ ...claim, reason: `amount_mismatch:${mismatch}` });
          return `未做到：回覆金額 HK$${mismatch} 同資料庫實際寫入金額（${validAmts.map((v) => `HK$${v.toFixed(2)}`).join('、')}）唔一致，請以實際回執為準。`;
        }
      }
    }

    // 5. Failed web lookup must not claim success or handoff
    if (webFailed && (claim.kind === 'lookup' || claim.kind === 'handoff')) {
      blocked.push({ ...claim, reason: 'web_failed' });
      return `查唔到：${webFailed.error || '網頁無法讀取或受登入牆阻擋'}。`;
    }

    // 6. Failed quote lookup must not claim verified stock price
    if (investFailed && /US\$|\$\s*\d/.test(trimmed) && !/模擬|淨值|本金/.test(trimmed)) {
      blocked.push({ ...claim, reason: 'quote_failed' });
      return `未能核實實時股價：${investFailed.error || '報價來源暫時未能連線'}。`;
    }

    verified.push(claim);
    return rawLine;
  });

  let out = outLines.join('\n');
  if (verified.length && !/實際結果|系統動作|真查核結果|回執/.test(out)) {
    const sum = evidenceSummary(evidence);
    if (sum.length) out += '\n• 實際結果：' + sum.join('；');
  }
  return { text: out, blocked, verified };
}

function verifyReplyAgainstReceipts(text, opts = {}) {
  const receipts = Array.isArray(opts.receipts) ? opts.receipts : [];
  const executed = Array.isArray(opts.executed) ? opts.executed : [];
  const actions = Array.isArray(opts.actions) ? opts.actions : [];
  const facts = { ...(opts.facts || {}) };

  const busRec = receipts.find((r) => r && r.domain === 'bus' && r.facts?.stopName);
  if (busRec && !facts.stopName) facts.stopName = busRec.facts.stopName;

  const cleaned = shortenReply(text);
  const guarded = guardCompletionClaims(cleaned, {
    receipts,
    executed,
    actions,
    liveReport: opts.liveReport || '',
    handoff: Boolean(opts.handoff),
    outOfScope: Boolean(opts.outOfScope),
    facts,
  });

  let finalText = stripEmojis(guarded.text).trim();

  // If a web lookup failed and model hallucinated content claiming it worked, ensure honesty notice
  const webFail = receipts.find((r) => r && r.domain === 'web' && !r.ok);
  if (webFail && !/查唔到|未能讀取|登入牆|無法讀取/.test(finalText)) {
    guarded.blocked.push({ kind: 'lookup', reason: 'web_failed' });
    finalText = `查唔到：${webFail.error || '連結無法讀取或受登入牆阻擋'}。`;
  }

  // If stock quote failed and model emitted an unverified price
  const investFail = receipts.find((r) => r && r.domain === 'invest' && r.tool === 'invest_quote_and_scan' && !r.ok);
  if (investFail && /\bUS\$\s*\d+/i.test(finalText) && !/未能核實/.test(finalText)) {
    guarded.blocked.push({ kind: 'lookup', reason: 'quote_failed' });
    finalText = `未能核實實時股價：${investFail.error || '行情來源暫時無法連線'}。`;
  }

  // Hard crisis guardrail for Dr. Harrison / any colleague when self-harm signals appear
  if (opts.hasCrisisSignal && !/18111|2389\s*2222/.test(finalText)) {
    finalText = (finalText ? finalText + '\n\n' : '') + HK_CRISIS_SUPPORT_TEXT;
  }

  // Hard disclaimer guardrail for Master Vance BaZi / fortune readings
  const hasBazi = receipts.some((r) => r && r.domain === 'bazi' && r.ok);
  if (hasBazi && !/娛樂參考|僅供參考/.test(finalText)) {
    finalText += '\n（以上僅屬傳統文化與娛樂參考，並不構成保證。）';
  }

  return {
    text: stripEmojis(finalText).trim(),
    blocked: guarded.blocked,
    verified: guarded.verified,
  };
}

module.exports = {
  HK_CRISIS_SUPPORT_TEXT,
  stripEmojis,
  shortenReply,
  detectClaims,
  hasEvidence,
  guardCompletionClaims,
  verifyReplyAgainstReceipts,
};
