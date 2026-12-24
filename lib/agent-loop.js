'use strict';
/**
 * OneCorp Multi-Step Tool-Calling Agent Loop
 * - Pre-checks out-of-scope code/UI edit requests (honest refusal) & crisis signals (HK 24h hotline)
 * - Runs iterative Gemini function-calling loop (up to maxSteps), preserving thoughtSignatures
 * - Deterministic safety net executes obvious required tools if LLM omits them or hits 429
 * - Enforces idempotency via clientRequestId cache (10-min TTL)
 * - Verifies every reply against real receipts via verifyReplyAgainstReceipts
 */

const { runGeminiToolTurn } = require('./gemini-adapter');
const { parseCantoneseIntent, CANTONESE_GUIDE } = require('./cantonese-intent');
const { parseCantoneseTransportIntent, extractBusRouteFromText } = require('./bus-direction');
const { requestedStopKeyword } = require('./bus-alert-sync');
const { parseWeatherIntent, parseMapIntent } = require('./weather-map');
const { extractUrls } = require('./web-lookup');
const { verifyReplyAgainstReceipts, stripEmojis, HK_CRISIS_SUPPORT_TEXT } = require('./evidence-guard');
const { WANTS_DIAGRAM_RE } = require('./diagram-svg');

const IDEMPOTENCY_TTL_MS = 10 * 60 * 1000;
const idempotencyCache = new Map();

function pruneIdempotencyCache() {
  const now = Date.now();
  for (const [k, v] of idempotencyCache.entries()) {
    if (!v || now - v.ts > IDEMPOTENCY_TTL_MS) idempotencyCache.delete(k);
  }
  if (idempotencyCache.size > 200) {
    const oldest = Array.from(idempotencyCache.entries()).sort((a, b) => a[1].ts - b[1].ts).slice(0, idempotencyCache.size - 150);
    for (const [k] of oldest) idempotencyCache.delete(k);
  }
}

function buildColleagueRolePrompt(colleagueId, profile, { todayIso, hkTimeStr, hasPriorTrace, isCrisis }) {
  const roleNotes = {
    sophie: '你負責正確派工同追蹤進度，絕對唔可以假轉交。',
    claire: '你負責公開連結真讀取、搜尋、行程同跨部門總結；表格連結必用真實工具回傳 URL。',
    marcus: '你負責財務記帳同預算：對話記帳一律呼叫 ledger_add_draft（預設先出待確認草稿，唔好直接入帳），退款唔當開支，九巴月票唔逐程計。',
    evelyn: '你負責股票實時報價與模擬倉：先呼叫 invest_quote_and_scan 拎真價、來源同時間；真錢買賣永遠唔自動，用 real_trade_request 停低等 Alex 批准。',
    nathan: '你負責官方九巴／城巴雙向站表與實時 ETA、附近巴士即到、巴士提醒、地圖導航：查指定路線必叫 bus_lookup_eta，查附近有咩巴士即到必叫 bus_nearby_eta，設／改／刪提醒必叫 bus_alert_manage；只推啱方向車站。',
    ryan: '你負責運動、步數、睡眠與健康趨勢：先呼叫 health_manage(trend 或 log)，冇數據就老實講冇收到，唔好亂作。',
    alan: '你係私人導師：教學分步、俾例子同一條小測，並用 memory_and_prefs_manage(update_learning) 記住 Alex 學到邊。',
    vance: '你係風水師：必呼叫 bazi_manage 按實際出生資料或今日流日計算，講明純屬娛樂參考、唔保證、唔叫人俾錢改運。',
    lucas: '你係編劇導演：只寫文字劇本、對白同分鏡，絕不生成影片；先讀 drama_manage(list) 記住前文唔重複。',
    victoria: '你係 Career Coach：按 Alex 俾嘅 CV／職位資料俾具體改法同面試練習；冇資料就問佢拎，唔好作佢經歷。',
    harrison: '你係心理醫生：聆聽同俾溫暖支援，唔亂診斷；若出現自傷或自殺訊號，必附香港 24 小時求助熱線並鼓勵即時搵真人幫忙。',
  };

  return (
    `你係 OneCorp 嘅 ${profile.name}（${profile.role}）。而家係香港時間 ${todayIso} ${hkTimeStr}。\n` +
    `${roleNotes[colleagueId] || ''}\n` +
    `${CANTONESE_GUIDE}\n` +
    '硬性守則：\n' +
    '1. 必須「工具先行」：任何讀寫／查詢先呼叫對應工具，睇到工具真實回執（changed/after/error）先可以回覆。\n' +
    '2. 絕唔准口講做咗但其實冇做；工具失敗／查唔到／超出權限就直講「做唔到」或「查唔到」同原因。\n' +
    '3. 自然香港廣東話（繁體中文），稱呼用戶為 Alex；兩三句講重點，唔好「結論先行：」模板、唔用 Emoji、唔用 Markdown 星號（** / ###）。\n' +
    '4. 唔好亂塞其他部門資料，唔好問 Alex 系統內部 id。\n' +
    (hasPriorTrace ? '5. 呢個係跨同事協作任務，請直接基於前面同事嘅真實工具結果接力完成你呢步，唔好重複前面講過嘅內容。\n' : '') +
    (isCrisis ? `6. 偵測到情緒危機訊號，回覆必須包含香港求助熱線：\n${HK_CRISIS_SUPPORT_TEXT}\n` : '') +
    '7. 如果 Alex 想睇示意圖、動作示範圖、圖解、流程圖或草圖，必須呼叫 generate_simple_diagram 工具出圖，絕唔可以話「系統暫時出唔到圖」。\n'
  );
}

function buildDeterministicReplyFromReceipts(receipts, colleagueId, userPrompt, hasCrisis) {
  const parts = [];
  for (const r of receipts) {
    if (!r) continue;
    if (!r.ok) {
      const errMsg = String(r.error || '工具執行失敗').replace(/[。.]+\s*$/, '');
      if (r.domain === 'web') parts.push(`查唔到：${errMsg}。`);
      else if (r.domain === 'invest' && r.tool === 'invest_quote_and_scan') parts.push(`未能核實實時股價：${errMsg}。`);
      else parts.push(`未做到：${errMsg}。`);
    } else if (r.changed) {
      parts.push(`已更新：${r.after}`);
    } else if (r.after) {
      parts.push(r.after);
    }
  }
  if (!parts.length) {
    const intent = parseCantoneseIntent(userPrompt);
    if (intent.needsClarify) return intent.clarifyQuestion;
    parts.push('暫時未能連線模型完成整理，未有對資料庫作出改動。');
  }
  let out = parts.join('\n');
  if (hasCrisis) out += '\n\n' + HK_CRISIS_SUPPORT_TEXT;
  return stripEmojis(out);
}

async function runDeterministicSafetyNet({ colleagueId, userPrompt, contextText = '', toolRegistry, stateCtx, startCount }) {
  const rawUserText = userPrompt.includes('原要求：') ? userPrompt.split('原要求：').pop().trim() : userPrompt;
  const called = new Set(stateCtx.receipts.slice(startCount).map((r) => r.tool));
  const urls = extractUrls(rawUserText);
  if (urls.length && !called.has('web_read_and_search') && toolRegistry.hasTool('web_read_and_search')) {
    await toolRegistry.execute('web_read_and_search', { mode: 'url', url: urls[0] }, stateCtx);
    called.add('web_read_and_search');
  }

  const busIntent = parseCantoneseTransportIntent(rawUserText);
  const stopChangeReq = requestedStopKeyword({}, rawUserText, (stateCtx.state.commuteAlerts || [])[0] || null);
  if (
    colleagueId === 'nathan' &&
    stopChangeReq &&
    Array.isArray(stateCtx.state.commuteAlerts) &&
    stateCtx.state.commuteAlerts.length &&
    /(?:改|轉|換|唔好)/.test(rawUserText) &&
    !called.has('bus_alert_manage')
  ) {
    await toolRegistry.execute('bus_alert_manage', {
      action: 'update',
      route: busIntent.route || '',
      stopKeyword: stopChangeReq,
      directionHint: busIntent.directionHint || '',
      matchTime: busIntent.departureTime || '',
    }, stateCtx);
    called.add('bus_alert_manage');
  } else if (
    colleagueId === 'nathan' &&
    busIntent.isTransport &&
    busIntent.route &&
    !called.has('bus_lookup_eta') &&
    !called.has('bus_alert_manage')
  ) {
    const wantsSchedule = /(?:提醒|提我|通知|推播|推送|每\s*\d+\s*分|平日|一至五)/.test(rawUserText);
    if (wantsSchedule) {
      const isRecurring = /(?:平日|每日|每天|一至五|逢|每個|星期)/.test(rawUserText);
      const isSingleDay = !isRecurring && /(?:今日|今天|聽日|聽朝|明天|後日|今晚|一次性)/.test(rawUserText);
      let onlyDate = '';
      if (isSingleDay) {
        const baseIso = stateCtx.todayIso || new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
        const baseMs = Date.parse(`${baseIso}T00:00:00+08:00`);
        const dMs = Number.isFinite(baseMs) ? baseMs + (Number(busIntent.dayOffset) || 0) * 86400000 : Date.now() + 8 * 3600 * 1000;
        onlyDate = new Date(dMs + 8 * 3600 * 1000).toISOString().slice(0, 10);
      }
      await toolRegistry.execute('bus_alert_manage', {
        action: 'create',
        route: busIntent.route,
        stopKeyword: busIntent.originLandmark || '',
        directionHint: busIntent.directionHint || '',
        tripType: busIntent.tripType || 'custom',
        startTime: busIntent.departureTime || '07:15',
        ...(busIntent.endTime ? { endTime: busIntent.endTime } : {}),
        ...(onlyDate ? { onlyDate } : {}),
        days: /平日|一至五|返工/.test(rawUserText) ? [1, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5, 6],
        notifyGapMin: 5,
      }, stateCtx);
    } else {
      await toolRegistry.execute('bus_lookup_eta', {
        route: busIntent.route,
        stopKeyword: busIntent.originLandmark || '',
        directionHint: busIntent.directionHint || '',
      }, stateCtx);
    }
  } else if (
    colleagueId === 'nathan' &&
    !busIntent.route &&
    !called.has('bus_nearby_eta') &&
    !called.has('bus_lookup_eta') &&
    !called.has('bus_alert_manage') &&
    /(?:附近|身邊|最近|周邊).*(?:巴士|車|站|班次|即到)|(?:有咩|邊架|邊啲).*(?:巴士|車).*(?:即到|快到|到站|附近)/.test(rawUserText)
  ) {
    await toolRegistry.execute('bus_nearby_eta', {
      destHint: busIntent.directionHint || '',
    }, stateCtx);
    called.add('bus_nearby_eta');
  }

  const wIntent = parseWeatherIntent(rawUserText);
  if (wIntent.isWeather && !called.has('weather_and_map') && (colleagueId === 'claire' || colleagueId === 'nathan')) {
    await toolRegistry.execute('weather_and_map', { mode: 'weather', place: wIntent.place || '香港', dayOffset: wIntent.dayOffset || 0 }, stateCtx);
    called.add('weather_and_map');
  }
  const mIntent = parseMapIntent(rawUserText);
  if (mIntent.isMap && !wIntent.isWeather && !called.has('weather_and_map') && (colleagueId === 'nathan' || colleagueId === 'claire')) {
    await toolRegistry.execute('weather_and_map', { mode: 'map', destination: mIntent.destination, origin: mIntent.origin }, stateCtx);
    called.add('weather_and_map');
  }

  if (colleagueId === 'vance' && !called.has('bazi_manage')) {
    await toolRegistry.execute('bazi_manage', { action: 'calculate' }, stateCtx);
  }
  if (colleagueId === 'marcus' && !called.has('ledger_add_draft') && !called.has('ledger_update_or_delete') && !called.has('ledger_budget_summary')) {
    if (/(?:九巴月票|月票|PayMe|AlipayHK|八達通|HK\$|\$|蚊|退款|refund)/i.test(rawUserText) && !/(?:預算|剩幾多|使咗幾多|總共)/.test(rawUserText)) {
      await toolRegistry.execute('ledger_add_draft', { rawText: rawUserText }, stateCtx);
    } else if (/(?:預算|開支|剩幾多|使咗幾多|幾錢|草稿)/.test(rawUserText)) {
      await toolRegistry.execute('ledger_budget_summary', {}, stateCtx);
    }
  }
  if (colleagueId === 'ryan' && !called.has('health_manage') && /(?:趨勢|點樣|最近|檢查|分析|建議)/.test(rawUserText)) {
    await toolRegistry.execute('health_manage', { action: 'trend' }, stateCtx);
  }
  if (colleagueId === 'evelyn' && !called.has('invest_quote_and_scan') && !called.has('invest_manage')) {
    if (/(?:真錢|實盤).*(?:買|沽|賣)/.test(rawUserText)) {
      await toolRegistry.execute('invest_manage', { action: 'real_trade_request', note: rawUserText }, stateCtx);
    } else {
      const syms = Array.from(new Set((rawUserText.toUpperCase().match(/\b[A-Z]{2,5}\b/g) || []).filter((s) => !/^(THE|AND|FOR|USD|HKD|CEO|CFO|CIO|API|ETF)$/.test(s)))).slice(0, 4);
      await toolRegistry.execute('invest_quote_and_scan', { symbols: syms }, stateCtx);
    }
  }

  if (WANTS_DIAGRAM_RE.test(rawUserText) && !called.has('generate_simple_diagram') && toolRegistry.hasTool('generate_simple_diagram')) {
    const cleanReq = rawUserText.trim();
    const isShortFollowUp = cleanReq.length <= 16 || /^(?:咁|嗰個|可?唔?可以|麻煩)?\s*(?:用圖|畫(?:張|個|幅)?圖|出(?:張|個|幅)?圖|圖示範|示範圖|示意圖|圖解|比張圖|俾張圖)/.test(cleanReq);
    const topicHint = isShortFollowUp && contextText ? contextText.slice(0, 260) : cleanReq;
    await toolRegistry.execute('generate_simple_diagram', {
      topic: topicHint,
      focus: String(contextText || '').slice(0, 400),
    }, stateCtx);
    called.add('generate_simple_diagram');
  }
}

async function runAgentToolLoop({
  ai,
  colleagueId,
  colleagueProfile,
  userPrompt,
  contextText = '',
  imageAttachment = null,
  toolRegistry,
  stateCtx,
  maxSteps = 4,
  budgetMs = 22000,
  priorTraceText = '',
  clientRequestId = '',
}) {
  pruneIdempotencyCache();
  const reqKey = clientRequestId ? `${colleagueId}:${clientRequestId}` : '';
  if (reqKey && idempotencyCache.has(reqKey)) {
    return { ...idempotencyCache.get(reqKey).result, idempotentReplay: true };
  }

  const intent = parseCantoneseIntent(userPrompt);
  const startCount = stateCtx.receipts.length;
  if (stateCtx && typeof stateCtx === 'object') stateCtx.colleagueId = colleagueId;

  // Hard Pre-Check 1: Out-of-scope app code / UI layout change
  if (intent.outOfScopeCodeUi) {
    const outReceipt = {
      tool: 'runtime_policy',
      domain: 'system',
      ok: false,
      changed: false,
      before: '',
      after: '',
      source: 'OneCorp 權限守衛',
      checkedAt: new Date().toLocaleTimeString('zh-HK', { timeZone: 'Asia/Hong_Kong', hour12: false }),
      facts: { outOfScope: true },
      error: '超出運行時權限：AI 同事冇權限修改 App 程式碼、版面設計或介面顏色。',
      data: null,
    };
    stateCtx.receipts.push(outReceipt);
    const res = {
      text: '做唔到：我係運行中嘅 AI 助理，冇權限直接修改 OneCorp 嘅程式碼、介面版面、字體或顏色設計。呢類改動需要經由開發者改碼再部署。',
      receipts: [outReceipt],
      diagrams: [],
      taskState: 'failed',
      needsApproval: false,
      outOfScope: true,
      hasCrisisSignal: false,
    };
    if (reqKey) idempotencyCache.set(reqKey, { ts: Date.now(), result: res });
    return res;
  }

  const todayIso = stateCtx.todayIso || new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  const hkTimeStr = new Date().toLocaleTimeString('zh-HK', { timeZone: 'Asia/Hong_Kong', hour: '2-digit', minute: '2-digit', hour12: false });
  const tools = toolRegistry.getToolsForColleague(colleagueId);
  const sys = buildColleagueRolePrompt(colleagueId, colleagueProfile, {
    todayIso,
    hkTimeStr,
    hasPriorTrace: Boolean(priorTraceText),
    isCrisis: intent.hasCrisisSignal,
  });

  const userParts = [];
  if (imageAttachment && imageAttachment.data) {
    userParts.push({ inlineData: { mimeType: imageAttachment.mimeType || 'image/jpeg', data: imageAttachment.data } });
  }
  const inputChunks = [];
  if (contextText) inputChunks.push(`【公司現況】\n${contextText.slice(0, 1800)}`);
  if (priorTraceText) inputChunks.push(`【前面同事真實工具結果】\n${priorTraceText.slice(0, 1800)}`);
  inputChunks.push(`Alex 吩咐：${userPrompt}`);
  userParts.push({ text: inputChunks.join('\n\n') });

  const contents = [{ role: 'user', parts: userParts }];
  const startMs = Date.now();
  let modelText = '';
  let llmFailed = false;

  if (ai) {
    for (let step = 0; step < maxSteps; step++) {
      const remaining = budgetMs - (Date.now() - startMs);
      if (remaining < 3500) break;
      try {
        const turn = await runGeminiToolTurn(ai, {
          model: 'gemini-helium',
          preferLite: true,
          system_instruction: sys,
          contents,
          tools,
          generation_config: { thinking_level: 'minimal', max_output_tokens: 720 },
        }, Math.min(remaining, 18000));

        if (turn.functionCalls && turn.functionCalls.length > 0) {
          // Append exact modelContent to preserve Gemini 3.x thoughtSignature
          contents.push(turn.modelContent || {
            role: 'model',
            parts: turn.functionCalls.map((fc) => ({ functionCall: { name: fc.name, args: fc.args } })),
          });
          const respParts = [];
          for (const fc of turn.functionCalls.slice(0, 4)) {
            const receipt = await toolRegistry.execute(fc.name, fc.args || {}, stateCtx);
            respParts.push({
              functionResponse: {
                name: fc.name,
                response: {
                  ok: receipt.ok,
                  changed: receipt.changed,
                  before: receipt.before,
                  after: receipt.after,
                  source: receipt.source,
                  checkedAt: receipt.checkedAt,
                  facts: receipt.facts,
                  error: receipt.error,
                  ...(receipt.data ? { summary: typeof receipt.data === 'string' ? receipt.data.slice(0, 1200) : JSON.stringify(receipt.data).slice(0, 1200) } : {}),
                },
              },
            });
          }
          contents.push({ role: 'user', parts: respParts });
          if (turn.output_text) modelText = turn.output_text;
          continue;
        }
        modelText = String(turn.output_text || '').trim();
        break;
      } catch (err) {
        console.warn(`Agent loop (${colleagueId}) step ${step} error:`, err?.message || err);
        llmFailed = true;
        break;
      }
    }
  } else {
    llmFailed = true;
  }

  // Deterministic safety net: run obvious required tools if LLM missed them or errored
  const afterLlmCount = stateCtx.receipts.length;
  await runDeterministicSafetyNet({ colleagueId, userPrompt, contextText, toolRegistry, stateCtx, startCount });
  const safetyReceipts = stateCtx.receipts.slice(afterLlmCount);
  const safetyNetRan = safetyReceipts.length > 0;
  const onlyDiagramSafety = safetyNetRan && safetyReceipts.every((r) => r && r.tool === 'generate_simple_diagram');
  const refusedDrawing = /(?:出唔到圖|畫唔到圖|顯示唔到圖|做唔到圖|無法(?:產生|繪製|生成)圖)/.test(modelText || '');

  const stepReceipts = stateCtx.receipts.slice(startCount);
  const rawReply = (!llmFailed && modelText && (!safetyNetRan || (onlyDiagramSafety && !refusedDrawing)))
    ? modelText
    : buildDeterministicReplyFromReceipts(stepReceipts, colleagueId, userPrompt, intent.hasCrisisSignal);

  const verified = verifyReplyAgainstReceipts(rawReply, {
    receipts: stepReceipts,
    hasCrisisSignal: intent.hasCrisisSignal,
    outOfScope: false,
    handoff: Boolean(priorTraceText),
  });

  const diagrams = stepReceipts
    .filter((r) => r && r.tool === 'generate_simple_diagram' && r.ok && r.data && r.data.svg)
    .map((r) => ({
      title: String(r.data.title || '示意圖').slice(0, 80),
      svg: r.data.svg,
      caption: String(r.data.caption || '').slice(0, 160),
      source: String(r.data.source || r.source || '示意圖').slice(0, 40),
    }))
    .slice(0, 2);

  const needsApproval = stepReceipts.some((r) => r && r.facts?.needsApproval);
  const hadAttemptedFail = stepReceipts.length > 0 && stepReceipts.every((r) => !r.ok);
  const taskState = needsApproval ? 'waiting_approval' : (hadAttemptedFail ? 'failed' : 'done');

  const result = {
    text: verified.text,
    receipts: stepReceipts,
    diagrams,
    blockedClaims: verified.blocked,
    taskState,
    needsApproval,
    outOfScope: false,
    hasCrisisSignal: intent.hasCrisisSignal,
    routeHint: extractBusRouteFromText(userPrompt) || '',
  };
  if (reqKey) idempotencyCache.set(reqKey, { ts: Date.now(), result });
  return result;
}

module.exports = {
  runAgentToolLoop,
  buildColleagueRolePrompt,
  buildDeterministicReplyFromReceipts,
  clearIdempotencyCache: () => idempotencyCache.clear(),
};
