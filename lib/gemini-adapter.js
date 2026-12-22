'use strict';

/**
 * Universal Gemini API Adapter (Dec 2026 Models + Free-Tier Multi-Model Quota Pool)
 * - Uses live Gemini 3.x / 2.5-lite models via standard `ai.models.generateContent`:
 *   gemini-3.8-flash, gemini-3.6-flash, gemini-3.5-flash-lite, gemini-2.5-flash-lite
 * - Uses native Gemini 3 `thinkingConfig.thinkingLevel` (avoiding deprecated `thinkingBudget: 0` 400s)
 * - Automatically fails over across models on HTTP 429/404 with per-model cooldowns
 * - Strips adapter-only parameters (e.g. `preferLite`) before calling `ai.interactions.create`
 */

const DEFAULT_STANDARD_MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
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

function getStandardCandidateModels(params = {}) {
  const envPrimary = String(process.env.GEMINI_MODEL || '').trim();
  const envLite = String(process.env.GEMINI_LITE_MODEL || DEFAULT_LITE_MODEL).trim();
  const explicitParam =
    params.model && params.model !== 'gemini-helium' ? String(params.model).trim() : '';
  const primary =
    explicitParam ||
    (envPrimary && envPrimary !== 'gemini-helium' ? envPrimary : 'gemini-3.8-flash');

  const rawList = params.preferLite
    ? [envLite, 'gemini-2.5-flash-lite', 'gemini-3.6-flash', primary]
    : [primary, 'gemini-3.6-flash', envLite, 'gemini-2.5-flash-lite'];

  return Array.from(new Set(rawList.filter((m) => m && m !== 'gemini-helium')));
}

function buildStandardGenerateParams(params, { omitThinking = false, modelOverride = '' } = {}) {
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
    if (params.response_format.schema) {
      config.responseSchema = params.response_format.schema;
    }
  }
  const gc = params.generation_config && typeof params.generation_config === 'object' ? params.generation_config : null;
  // Gemini 3/4 deprecate temperature; only forward for older 2.x models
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
const modelCooldowns = new Map();

function resetDetectedMode() {
  cachedMode = null;
  modelCooldowns.clear();
}

/**
 * Executes a Gemini call transparently across Standard GenAI API (with automatic multi-model 429/404 failover)
 * and AI Studio Interactions API.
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
      if (stdParams.config.thinkingConfig && status === 400) {
        const retryParams = buildStandardGenerateParams(params, { omitThinking: true, modelOverride: modelName });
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
    try {
      const res = await tryStandardPool();
      cachedMode = 'standard';
      return res;
    } catch (err) {
      if (hasInteractions && !isFatalAuthError(err) && !isRateLimitError(err) && Number(err?.status) !== 504) {
        const res = await tryInteractions();
        cachedMode = 'interactions';
        return res;
      }
      throw err;
    }
  }

  if (hasInteractions) {
    const res = await tryInteractions();
    cachedMode = 'interactions';
    return res;
  }

  throw new Error('Gemini SDK 未正確初始化。');
}

module.exports = {
  DEFAULT_STANDARD_MODEL,
  DEFAULT_LITE_MODEL,
  normalizeContentsForStandardApi,
  getStandardCandidateModels,
  buildStandardGenerateParams,
  buildInteractionsParams,
  extractTextFromStandardResponse,
  isRateLimitError,
  resetDetectedMode,
  runGeminiUnified,
};
