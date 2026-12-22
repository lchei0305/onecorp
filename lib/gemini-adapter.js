'use strict';

/**
 * Universal Gemini API Adapter
 * Supports both standard Google GenAI SDK (`ai.models.generateContent`, e.g. gemini-2.5-flash)
 * for standalone 24/7 Cloud Run / server deployments AND Google AI Studio Build's
 * `ai.interactions.create` (`gemini-helium`) runtime without code changes.
 */

const DEFAULT_STANDARD_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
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

function buildStandardGenerateParams(params, { omitThinking = false } = {}) {
  const defaultModel = process.env.GEMINI_MODEL || DEFAULT_STANDARD_MODEL;
  const model =
    params.model && params.model !== 'gemini-helium'
      ? params.model
      : defaultModel;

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

let cachedMode = null;

function resetDetectedMode() {
  cachedMode = null;
}

/**
 * Executes a Gemini call transparently across Standard GenAI API and AI Studio Interactions API.
 * Auto-detects the active runtime on first call and caches the working mode to avoid retry overhead.
 * Always resolves to `{ output_text: string, modelUsed: string, mode: 'standard'|'interactions' }`.
 */
async function runGeminiUnified(ai, params, timeoutMs = 35000) {
  const hasStandard = Boolean(ai?.models?.generateContent);
  const hasInteractions = Boolean(ai?.interactions?.create);

  const tryStandard = async () => {
    const stdParams = buildStandardGenerateParams(params);
    try {
      const resp = await withTimeout(ai.models.generateContent(stdParams), timeoutMs);
      const outputText = extractTextFromStandardResponse(resp);
      return {
        output_text: outputText,
        modelUsed: stdParams.model,
        mode: 'standard',
      };
    } catch (err) {
      const status = Number(err?.status || err?.statusCode || 0);
      const msg = String(err?.message || '');
      if (stdParams.config.thinkingConfig && status === 400 && /thinking/i.test(msg)) {
        const retryParams = buildStandardGenerateParams(params, { omitThinking: true });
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

  const explicitStandard = Boolean(process.env.GEMINI_MODEL) && process.env.GEMINI_USE_INTERACTIONS !== '1';
  const preferInteractions =
    cachedMode === 'interactions' ||
    (cachedMode !== 'standard' &&
      !explicitStandard &&
      hasInteractions &&
      (process.env.GEMINI_USE_INTERACTIONS === '1' || params.model === 'gemini-helium' || !hasStandard));

  const isAuthOrRateError = (err) => {
    const status = Number(err?.status || err?.statusCode || 0);
    const msg = String(err?.message || '');
    return status === 429 || status === 504 || (status === 403 && /API_KEY/i.test(msg));
  };

  if (preferInteractions && hasInteractions) {
    try {
      const res = await tryInteractions();
      cachedMode = 'interactions';
      return res;
    } catch (err) {
      if (hasStandard && !isAuthOrRateError(err)) {
        const res = await tryStandard();
        cachedMode = 'standard';
        return res;
      }
      throw err;
    }
  }

  if (hasStandard) {
    try {
      const res = await tryStandard();
      cachedMode = 'standard';
      return res;
    } catch (err) {
      if (hasInteractions && !isAuthOrRateError(err)) {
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
  normalizeContentsForStandardApi,
  buildStandardGenerateParams,
  extractTextFromStandardResponse,
  resetDetectedMode,
  runGeminiUnified,
};
