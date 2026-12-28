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

  const objStart = clean.indexOf('{');
  const objEnd = clean.lastIndexOf('}');
  const arrStart = clean.indexOf('[');
  const arrEnd = clean.lastIndexOf(']');

  const parseWithRepair = (sliceStr) => {
    try {
      return JSON.parse(sliceStr);
    } catch (_) {
      try {
        const repaired = sliceStr
          .replace(/,\s*}/g, '}')
          .replace(/,\s*]/g, ']');
        return JSON.parse(repaired);
      } catch (__) {
        return undefined;
      }
    }
  };

  // If array bracket appears before object brace, try outer array first
  if (arrStart >= 0 && arrEnd > arrStart && (objStart === -1 || arrStart < objStart)) {
    const arrParsed = parseWithRepair(clean.slice(arrStart, arrEnd + 1));
    if (arrParsed !== undefined) return arrParsed;
  }

  if (objStart >= 0 && objEnd > objStart) {
    const objParsed = parseWithRepair(clean.slice(objStart, objEnd + 1));
    if (objParsed !== undefined) return objParsed;
  }

  if (arrStart >= 0 && arrEnd > arrStart) {
    const arrParsed = parseWithRepair(clean.slice(arrStart, arrEnd + 1));
    if (arrParsed !== undefined) return arrParsed;
  }

  return fallback;
}

module.exports = {
  STANDARD_EXAMS,
  toProviderCfg,
  tryParseJsonFromText,
};
