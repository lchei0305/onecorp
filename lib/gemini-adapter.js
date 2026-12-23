'use strict';

/**
 * Universal Gemini API Adapter (Dec 2026 Models + JSON Schema + Free-Tier Quota Pool)
 * - Defaults to `gemini-3.5-flash-lite` (official Dec 2026 successor to gemini-2.5-flash,
 *   supports MINIMAL thinking for 1-3s replies) with automatic 429/404 failover across:
 *   gemini-3.5-flash-lite -> gemini-2.5-flash-lite -> gemini-3.6-flash -> gemini-3.8-flash
 * - Uses `config.responseJsonSchema` + empty-enum sanitization (plus schema-free JSON retry on 400)
 *   so complex nested NLU schemas like `busAlertUpdate` never trigger OpenAPI schema 400s.
 * - Strips adapter-only parameters before calling AI Studio `ai.interactions.create`.
 */

const DEFAULT_STANDARD_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const DEFAULT_LITE_MODEL = process.env.GEMINI_LITE_MODEL || 'gemini-3.5-flash-lite';
const AISTUDIO_MODEL = process.env.GEMINI_AISTUDIO_MODEL || 'gemini-helium';

function normalizeContentsForStandardApi(input) {
  if (typeof input === 'string') {
    return input;
  }
  if (Array.isArray(input)) {
    const parts = [];
    for (const item of input) {
      if (!item) continue;
      if (typeof item === 'string') {
        parts.push({ text: item });
      } else if (item.type === 'text' && typeof item.text === 'string') {
        parts.push({ text: item.text });
      } else if (item.type === 'image' && item.data) {
        parts.push({
          inlineData: {
            mimeType: item.mime_type || item.mimeType || 'image/jpeg',
            data: item.data,
          },
        });
      } else if (item.type === 'document' && item.data) {
        parts.push({
          inlineData: {
            mimeType: item.mime_type || item.mimeType || 'application/pdf',
            data: item.data,
          },
        });
      } else if (item.inlineData || item.text) {
        parts.push(item);
      }
    }
    return [{ role: 'user', parts }];
  }
  return String(input || '');
}

/**
 * Recursively sanitizes JSON schemas for Gemini `responseJsonSchema`:
 * removes empty strings from `enum` arrays which Gemini's structured-output validator rejects.
 */
function sanitizeJsonSchema(node) {
  if (!node || typeof node !== 'object') return node;
  if (Array.isArray(node)) return node.map((item) => sanitizeJsonSchema(item));
  const out = {};
  for (const [k, v] of Object.entries(node)) {
    if (k === 'enum' && Array.isArray(v)) {
      const cleaned = v.filter((val) => val !== '' && val !== null && val !== undefined);
      if (cleaned.length) out.enum = cleaned;
      continue;
    }
    out[k] = sanitizeJsonSchema(v);
  }
  return out;
}

function getStandardCandidateModels(params = {}) {
  const envPrimary = String(process.env.GEMINI_MODEL || '').trim();
  const envLite = String(process.env.GEMINI_LITE_MODEL || DEFAULT_LITE_MODEL).trim();
  const explicitParam =
    params.model && params.model !== 'gemini-helium' ? String(params.model).trim() : '';
  const primary =
    explicitParam ||
    (envPrimary && envPrimary !== 'gemini-helium' ? envPrimary : 'gemini-3.5-flash-lite');

  const rawList = params.preferLite
    ? [envLite, 'gemini-2.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.8-flash']
    : [primary, envLite, 'gemini-2.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.8-flash'];

  return Array.from(new Set(rawList.filter((m) => m && m !== 'gemini-helium')));
}

function buildStandardGenerateParams(
  params,
  { omitThinking = false, omitSchema = false, modelOverride = '' } = {}
) {
  const candidates = getStandardCandidateModels(params);
  const model = modelOverride || candidates[0] || DEFAULT_STANDARD_MODEL;
  const isGemini3Or4 = /^gemini-[34]/i.test(model);
  const supportsMinimalLevel = /^gemini-3\.5-flash-lite/i.test(model);

  const config = {};
  if (params.system_instruction) {
    config.systemInstruction = params.system_instruction;
  }
  if (params.response_format) {
    if (params.response_format.mime_type) {
      config.responseMimeType = params.response_format.mime_type;
    }
    if (!omitSchema && params.response_format.schema) {
      config.responseJsonSchema = sanitizeJsonSchema(params.response_format.schema);
    }
  }
  const gc = params.generation_config && typeof params.generation_config === 'object' ? params.generation_config : null;
  if (!isGemini3Or4) {
    if (typeof params.temperature === 'number') {
      config.temperature = params.temperature;
    }
    if (gc && typeof gc.temperature === 'number') {
      config.temperature = gc.temperature;
    }
  }
  const maxTokens = Number(params.maxOutputTokens || gc?.max_output_tokens || gc?.maxOutputTokens || 0);
  if (Number.isFinite(maxTokens) && maxTokens >= 64) {
    config.maxOutputTokens = Math.min(8192, Math.round(maxTokens));
  }
  if (!omitThinking && isGemini3Or4 && gc?.thinking_level) {
    const lvl = String(gc.thinking_level).toLowerCase();
    if (lvl === 'minimal') {
      config.thinkingConfig = { thinkingLevel: supportsMinimalLevel ? 'MINIMAL' : 'LOW' };
    } else if (lvl === 'low') {
      config.thinkingConfig = { thinkingLevel: 'LOW' };
    } else if (lvl === 'medium') {
      config.thinkingConfig = { thinkingLevel: 'MEDIUM' };
    } else if (lvl === 'high') {
      config.thinkingConfig = { thinkingLevel: 'HIGH' };
    }
  }

  return {
    model,
    contents: normalizeContentsForStandardApi(params.input),
    config,
  };
}

/**
 * Builds a strict allow-listed payload for Google AI Studio's `ai.interactions.create`
 * so adapter-only fields (`preferLite`, `maxOutputTokens`, etc.) never cause HTTP 400.
 */
function buildInteractionsParams(params = {}) {
  const out = {
    model: params.model || AISTUDIO_MODEL,
    input: params.input,
  };
  if (params.system_instruction) {
    out.system_instruction = params.system_instruction;
  }
  if (params.response_format) {
    out.response_format = params.response_format;
  }
  if (typeof params.store === 'boolean') {
    out.store = params.store;
  }
  const gc = params.generation_config && typeof params.generation_config === 'object' ? params.generation_config : null;
  if (gc && gc.thinking_level) {
    out.generation_config = { thinking_level: gc.thinking_level };
  }
  return out;
}

function extractTextFromStandardResponse(resp) {
  if (!resp) return '';
  if (typeof resp.text === 'string') return resp.text;
  if (typeof resp.output_text === 'string') return resp.output_text;
  const parts = resp?.candidates?.[0]?.content?.parts;
  if (Array.isArray(parts)) {
    return parts.map((p) => (typeof p?.text === 'string' ? p.text : '')).join('');
  }
  return '';
}

function withTimeout(promise, timeoutMs) {
  let timer = null;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => {
        const err = new Error('AI 處理逾時，請稍後再試。');
        err.status = 504;
        reject(err);
      }, timeoutMs);
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

function isRateLimitError(err) {
  const status = Number(err?.status || err?.statusCode || 0);
  const msg = String(err?.message || '');
  return status === 429 || /\b429\b|rate\s*limit|quota|RESOURCE_EXHAUSTED/i.test(msg);
}

function isModelNotFoundError(err) {
  const status = Number(err?.status || err?.statusCode || 0);
  const msg = String(err?.message || '');
  return status === 404 || /not found|does not exist|not supported for generateContent/i.test(msg);
}

function isFatalAuthError(err) {
  const status = Number(err?.status || err?.statusCode || 0);
  const msg = String(err?.message || '');
  return (status === 403 || status === 400) && /API_KEY|PERMISSION_DENIED/i.test(msg);
}

function parseRetryAfterMs(err) {
  const msg = String(err?.message || '');
  const hms = msg.match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?/i);
  if (hms && (hms[1] || hms[2] || hms[3])) {
    const secs =
      (Number(hms[1] || 0) * 3600) +
      (Number(hms[2] || 0) * 60) +
      Number(hms[3] || 0);
    if (secs > 0) {
      return Math.max(5 * 60 * 1000, Math.min(6 * 3600 * 1000, Math.round(secs * 1000)));
    }
  }
  return 15 * 60 * 1000;
}

let cachedMode = null;
let loggedConnectedModel = false;
const modelCooldowns = new Map();

function resetDetectedMode() {
  cachedMode = null;
  loggedConnectedModel = false;
  modelCooldowns.clear();
}

/**
 * Executes a Gemini call transparently across Standard GenAI API (with automatic multi-model 429/404 failover
 * and 400 schema/thinking self-healing) and AI Studio Interactions API.
 * Always resolves to `{ output_text: string, modelUsed: string, mode: 'standard'|'interactions' }`.
 */
async function runGeminiUnified(ai, params, timeoutMs = 35000) {
  const hasStandard = Boolean(ai?.models?.generateContent);
  const hasInteractions = Boolean(ai?.interactions?.create);

  const trySingleStandardModel = async (modelName) => {
    const stdParams = buildStandardGenerateParams(params, { modelOverride: modelName });
    try {
      const resp = await withTimeout(ai.models.generateContent(stdParams), timeoutMs);
      return {
        output_text: extractTextFromStandardResponse(resp),
        modelUsed: stdParams.model,
        mode: 'standard',
      };
    } catch (err) {
      const status = Number(err?.status || err?.statusCode || 0);
      const hasOptionalConfig = Boolean(stdParams.config.thinkingConfig || stdParams.config.responseJsonSchema);
      if (status === 400 && hasOptionalConfig && !isFatalAuthError(err)) {
        const retryParams = buildStandardGenerateParams(params, {
          omitThinking: true,
          omitSchema: true,
          modelOverride: modelName,
        });
        const resp = await withTimeout(ai.models.generateContent(retryParams), timeoutMs);
        return {
          output_text: extractTextFromStandardResponse(resp),
          modelUsed: retryParams.model,
          mode: 'standard',
        };
      }
      throw err;
    }
  };

  const tryStandardPool = async () => {
    const candidates = getStandardCandidateModels(params);
    const now = Date.now();
    const active = candidates.filter((m) => (modelCooldowns.get(m) || 0) <= now);
    const order = active.length
      ? active
      : [...candidates].sort((a, b) => (modelCooldowns.get(a) || 0) - (modelCooldowns.get(b) || 0)).slice(0, 1);

    let lastErr = null;
    let lastRateErr = null;
    for (const modelName of order) {
      try {
        const res = await trySingleStandardModel(modelName);
        modelCooldowns.delete(modelName);
        if (!loggedConnectedModel) {
          loggedConnectedModel = true;
          console.log(`Gemini standard API connected using ${res.modelUsed}`);
        }
        return res;
      } catch (err) {
        lastErr = err;
        const status = Number(err?.status || err?.statusCode || 0);
        if (isFatalAuthError(err)) throw err;
        if (isRateLimitError(err)) {
          lastRateErr = err;
          const coolMs = parseRetryAfterMs(err);
          modelCooldowns.set(modelName, Date.now() + coolMs);
          console.warn(`Gemini model ${modelName} hit 429 quota; cooling down ${Math.round(coolMs / 60000)}m and failing over.`);
          continue;
        }
        if (isModelNotFoundError(err)) {
          modelCooldowns.set(modelName, Date.now() + 24 * 3600 * 1000);
          console.warn(`Gemini model ${modelName} unavailable (404); skipping for 24h.`);
          continue;
        }
        if (status === 400) {
          console.warn(`Gemini model ${modelName} returned 400 (${String(err?.message || '').slice(0, 120)}); trying next model.`);
          continue;
        }
        throw err;
      }
    }
    const finalErr = lastRateErr || lastErr;
    if (finalErr) {
      if (isRateLimitError(finalErr) && !finalErr.status) finalErr.status = 429;
      throw finalErr;
    }
    const err = new Error('所有 Gemini 免費模型配額暫時已滿，請稍後再試。');
    err.status = 429;
    throw err;
  };

  const tryInteractions = async () => {
    const intParams = buildInteractionsParams(params);
    const resp = await withTimeout(ai.interactions.create(intParams), timeoutMs);
    return {
      output_text: String(resp?.output_text || ''),
      modelUsed: intParams.model,
      mode: 'interactions',
    };
  };

  const preferInteractions =
    cachedMode === 'interactions' ||
    (cachedMode !== 'standard' &&
      hasInteractions &&
      (process.env.GEMINI_USE_INTERACTIONS === '1' || !hasStandard));

  if (preferInteractions && hasInteractions) {
    try {
      const res = await tryInteractions();
      cachedMode = 'interactions';
      return res;
    } catch (err) {
      if (hasStandard && !isFatalAuthError(err)) {
        const res = await tryStandardPool();
        cachedMode = 'standard';
        return res;
      }
      throw err;
    }
  }

  if (hasStandard) {
    const res = await tryStandardPool();
    cachedMode = 'standard';
    return res;
  }

  if (hasInteractions) {
    const res = await tryInteractions();
    cachedMode = 'interactions';
    return res;
  }

  throw new Error('Gemini SDK 未正確初始化。');
}

function extractFunctionCallsFromResponse(resp) {
  if (!resp) return [];
  if (Array.isArray(resp.functionCalls) && resp.functionCalls.length) {
    return resp.functionCalls.filter((fc) => fc && fc.name).map((fc) => ({
      ...(fc.id ? { id: fc.id } : {}),
      name: String(fc.name),
      args: fc.args && typeof fc.args === 'object' ? fc.args : {},
    }));
  }
  const parts = resp?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return [];
  return parts
    .filter((p) => p && p.functionCall && p.functionCall.name)
    .map((p) => ({
      ...(p.functionCall.id ? { id: p.functionCall.id } : {}),
      name: String(p.functionCall.name),
      args: p.functionCall.args && typeof p.functionCall.args === 'object' ? p.functionCall.args : {},
    }));
}

/**
 * Executes a single turn of Gemini Standard API multi-step Function Calling.
 * Preserves raw `modelContent` (including Gemini 3.x `thoughtSignature` parts) so callers
 * can append it verbatim before sending the next `functionResponse` user turn.
 */
async function runGeminiToolTurn(ai, params = {}, timeoutMs = 22000) {
  if (!ai?.models?.generateContent) {
    // Fallback for test mocks or Interactions-only adapters without function calling
    const res = await runGeminiUnified(ai, {
      model: params.model,
      preferLite: params.preferLite,
      system_instruction: params.system_instruction,
      input: Array.isArray(params.contents)
        ? params.contents.map((c) => (c.parts || []).map((p) => p.text || '').join('')).join('\n')
        : params.contents,
      generation_config: params.generation_config,
    }, timeoutMs);
    return {
      output_text: res.output_text || '',
      functionCalls: [],
      modelContent: null,
      modelUsed: res.modelUsed,
      mode: res.mode,
    };
  }

  const candidates = getStandardCandidateModels(params);
  const now = Date.now();
  const active = candidates.filter((m) => (modelCooldowns.get(m) || 0) <= now);
  const order = active.length
    ? active
    : [...candidates].sort((a, b) => (modelCooldowns.get(a) || 0) - (modelCooldowns.get(b) || 0)).slice(0, 1);

  const rawDecls = Array.isArray(params.tools) ? params.tools : [];
  const functionDeclarations = rawDecls
    .filter((d) => d && d.name)
    .map((d) => ({
      name: String(d.name),
      description: String(d.description || ''),
      parametersJsonSchema: sanitizeJsonSchema(
        d.parametersJsonSchema || d.parameters || { type: 'object', properties: {} }
      ),
    }));

  const buildReq = (modelName, { omitThinking = false } = {}) => {
    const isGemini3Or4 = /^gemini-[34]/i.test(modelName);
    const supportsMinimalLevel = /^gemini-3\.5-flash-lite/i.test(modelName);
    const config = {};
    if (params.system_instruction) config.systemInstruction = params.system_instruction;
    if (functionDeclarations.length) {
      config.tools = [{ functionDeclarations }];
      if (params.toolConfig) config.toolConfig = params.toolConfig;
    }
    const gc = params.generation_config && typeof params.generation_config === 'object' ? params.generation_config : null;
    const maxTokens = Number(params.maxOutputTokens || gc?.max_output_tokens || gc?.maxOutputTokens || 0);
    if (Number.isFinite(maxTokens) && maxTokens >= 64) {
      config.maxOutputTokens = Math.min(8192, Math.round(maxTokens));
    }
    if (!omitThinking && isGemini3Or4 && gc?.thinking_level) {
      const lvl = String(gc.thinking_level).toLowerCase();
      const map = { minimal: supportsMinimalLevel ? 'MINIMAL' : 'LOW', low: 'LOW', medium: 'MEDIUM', high: 'HIGH' };
      if (map[lvl]) config.thinkingConfig = { thinkingLevel: map[lvl] };
    }
    return {
      model: modelName,
      contents: params.contents,
      config,
    };
  };

  let lastErr = null;
  let lastRateErr = null;
  for (const modelName of order) {
    try {
      let resp;
      try {
        resp = await withTimeout(ai.models.generateContent(buildReq(modelName)), timeoutMs);
      } catch (innerErr) {
        const st = Number(innerErr?.status || innerErr?.statusCode || 0);
        if (st === 400 && !isFatalAuthError(innerErr) && params.generation_config?.thinking_level) {
          resp = await withTimeout(ai.models.generateContent(buildReq(modelName, { omitThinking: true })), timeoutMs);
        } else {
          throw innerErr;
        }
      }
      modelCooldowns.delete(modelName);
      if (!loggedConnectedModel) {
        loggedConnectedModel = true;
        console.log(`Gemini standard API connected using ${modelName}`);
      }
      return {
        output_text: extractTextFromStandardResponse(resp),
        functionCalls: extractFunctionCallsFromResponse(resp),
        modelContent: resp?.candidates?.[0]?.content || null,
        modelUsed: modelName,
        mode: 'standard',
      };
    } catch (err) {
      lastErr = err;
      const status = Number(err?.status || err?.statusCode || 0);
      if (isFatalAuthError(err)) throw err;
      if (isRateLimitError(err)) {
        lastRateErr = err;
        const coolMs = parseRetryAfterMs(err);
        modelCooldowns.set(modelName, Date.now() + coolMs);
        console.warn(`Gemini model ${modelName} hit 429 quota; cooling down ${Math.round(coolMs / 60000)}m and failing over.`);
        continue;
      }
      if (isModelNotFoundError(err)) {
        modelCooldowns.set(modelName, Date.now() + 24 * 3600 * 1000);
        continue;
      }
      if (status === 400) {
        console.warn(`Gemini tool turn ${modelName} returned 400 (${String(err?.message || '').slice(0, 140)}); trying next model.`);
        continue;
      }
      throw err;
    }
  }
  const finalErr = lastRateErr || lastErr;
  if (finalErr) {
    if (isRateLimitError(finalErr) && !finalErr.status) finalErr.status = 429;
    throw finalErr;
  }
  const err = new Error('所有 Gemini 免費模型配額暫時已滿，請稍後再試。');
  err.status = 429;
  throw err;
}

module.exports = {
  DEFAULT_STANDARD_MODEL,
  DEFAULT_LITE_MODEL,
  normalizeContentsForStandardApi,
  sanitizeJsonSchema,
  getStandardCandidateModels,
  buildStandardGenerateParams,
  buildInteractionsParams,
  extractTextFromStandardResponse,
  extractFunctionCallsFromResponse,
  isRateLimitError,
  resetDetectedMode,
  runGeminiUnified,
  runGeminiToolTurn,
};
