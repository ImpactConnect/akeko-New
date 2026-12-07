/**
 * examHelpers.js
 * Shared utilities for Exam Prep Cloud Functions
 */

const STANDARD_EXAMS = ['WAEC', 'JAMB', 'NECO', 'GCE', 'NABTEB', 'BECE'];

/**
 * Standardize modelCfg into a format expected by callLLMGeneric
 */
function toProviderCfg(modelCfg, defaults = {}) {
  const provider = (modelCfg?.provider || 'openai').toLowerCase();
  return {
    provider,
    providerId: provider,
    apiBase: modelCfg?.apiBase || (provider === 'openrouter' ? 'https://openrouter.ai/api/v1' : 'https://api.openai.com/v1'),
    apiKey: modelCfg?.apiKey || process.env.OPENAI_API_KEY,
    model: modelCfg?.model,
    temperature: modelCfg?.temperature ?? defaults.temperature ?? 0.3,
    maxTokens: modelCfg?.maxTokens ?? defaults.maxTokens ?? 1500,
  };
}

/**
 * Safely parse JSON from LLM output, handling markdown code fences,
 * leading/trailing text, and trailing commas.
 */
function tryParseJsonFromText(text, fallback = null) {
  if (!text || typeof text !== 'string') return fallback;
  let clean = text.trim();

  // Strip markdown code fences if present
  if (clean.includes('```json')) {
    clean = clean.replace(/```json/g, '').replace(/```/g, '');
  } else if (clean.includes('```')) {
    clean = clean.replace(/```/g, '');
  }

  const start = clean.indexOf('{');
  const end = clean.lastIndexOf('}');
  if (start >= 0 && end > start) {
    const jsonStr = clean.slice(start, end + 1);
    try {
      return JSON.parse(jsonStr);
    } catch (e1) {
      // Repair trailing commas
      try {
        const repaired = jsonStr
          .replace(/,\s*}/g, '}')
          .replace(/,\s*]/g, ']');
        return JSON.parse(repaired);
      } catch (_) {
        return fallback;
      }
    }
  }

  // Also support array output
  const arrStart = clean.indexOf('[');
  const arrEnd = clean.lastIndexOf(']');
  if (arrStart >= 0 && arrEnd > arrStart) {
    const jsonArrStr = clean.slice(arrStart, arrEnd + 1);
    try {
      return JSON.parse(jsonArrStr);
    } catch (_) {
      try {
        const repaired = jsonArrStr
          .replace(/,\s*}/g, '}')
          .replace(/,\s*]/g, ']');
        return JSON.parse(repaired);
      } catch (_) {
        return fallback;
      }
    }
  }

  return fallback;
}

module.exports = {
  STANDARD_EXAMS,
  toProviderCfg,
  tryParseJsonFromText,
};
