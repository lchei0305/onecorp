'use strict';

/**
 * Universal Gemini API Adapter with Free-Tier Multi-Model Quota Pool
 * - Supports standard Google GenAI SDK (`ai.models.generateContent`) for Render / Cloud Run / Node
 *   AND Google AI Studio Build's `ai.interactions.create` (`gemini-helium`) runtime.
 * - Automatically fails over across free-tier model pools (gemini-2.5-flash <-> gemini-2.5-flash-lite
 *   <-> gemini-2.0-flash) when a model hits HTTP 429 daily/minute quota, caching per-model cooldowns
 *   so requests never stall on an exhausted model.
 */

const DEFAULT_STANDARD_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const DEFAULT_LITE_MODEL = process.env.GEMINI_LITE_MODEL || 'gemini-2.5-flash-lite';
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
    (envPrimary && envPrimary !== 'gemini-helium' ? envPrimary : 'gemini-2.5-flash');

  const rawList = params.preferLite
    ? [envLite, primary, 'gemini-2.0-flash-lite', 'gemini-2.0-flash']
    : [primary, envLite, 'gemini-2.0-flash', 'gemini-2.0-flash-lite'];

  return Array.from(new Set(rawList.filter((m) => m && m !== 'gemini-helium')));
}

function buildStandardGenerateParams(params, { omitThinking = false, modelOverride = '' } = {}) {
  const candidates = getStandardCandidateModels(params);
  const model = modelOverride || candidates[0] || DEFAULT_STANDARD_MODEL;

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
  if (typeof params.temperature === 'number') {
    config.temperature = params.temperature;
  }
  const gc = params.generation_config && typeof params.generation_config === 'object' ? params.generation_config : null;
  if (gc && typeof gc.temperature === 'number') {
    config.temperature = gc.temperature;
  }
  const maxTokens = Number(params.maxOutputTokens || gc?.max_output_tokens || gc?.maxOutputTokens || 0);
  if (Number.isFinite(maxTokens) && maxTokens >= 64) {
    config.maxOutputTokens = Math.min(8192, Math.round(maxTokens));
  }
  if (!omitThinking && /^gemini-2\.5/i.test(model) && gc?.thinking_level) {
    if (gc.thinking_level === 'minimal') {
      config.thinkingConfig = { thinkingBudget: 0 };
    } else if (gc.thinking_level === 'low') {
      config.thinkingConfig = { thinkingBudget: 512 };
    }
  }

  return {
    model,
    contents: normalizeContentsForStandardApi(params.input),
    config,
  };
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
 * Executes a Gemini call transparently across Standard GenAI API (with automatic multi-model 429 failover)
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
      const msg = String(err?.message || '');
      if (stdParams.config.thinkingConfig && status === 400 && /thinking/i.test(msg)) {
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
    for (const modelName of order) {
      try {
        const res = await trySingleStandardModel(modelName);
        modelCooldowns.delete(modelName);
        return res;
      } catch (err) {
        lastErr = err;
        if (isFatalAuthError(err)) throw err;
        if (isRateLimitError(err)) {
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
        // On timeout or transient error, don't burn remaining timeout across 4 models
        throw err;
      }
    }
    if (lastErr) {
      if (isRateLimitError(lastErr) && !lastErr.status) lastErr.status = 429;
      throw lastErr;
    }
    const err = new Error('所有 Gemini 免費模型配額暫時已滿，請稍後再試。');
    err.status = 429;
    throw err;
  };

  const tryInteractions = async () => {
    const intParams = {
      ...params,
      model: params.model || AISTUDIO_MODEL,
    };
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
      // Only fall back to AI Studio interactions if explicitly requested or non-quota/non-auth error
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
  extractTextFromStandardResponse,
  isRateLimitError,
  resetDetectedMode,
  runGeminiUnified,
};
