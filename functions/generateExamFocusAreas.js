const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const admin = require('firebase-admin');
const { loadExamProviderConfig, getExamPrompt, fillTemplateLoose, callLLMGeneric } = require('./utils/aiHandler');

const openaiApiKey = defineSecret("OPENAI_API_KEY");

function toProviderCfg(modelCfg) {
  const provider = (modelCfg.provider || 'openai').toLowerCase();
  return {
    providerId: provider,
    apiBase:
      modelCfg.apiBase ||
      (provider === 'openrouter' ? 'https://openrouter.ai/api/v1' : 'https://api.openai.com/v1'),
    apiKey: modelCfg.apiKey,
    model: modelCfg.model,
    temperature: modelCfg.temperature ?? 0.4,
    maxTokens: modelCfg.maxTokens ?? 1200,
  };
}

function tryParseJsonFromText(text) {
  try {
    const trimmed = (text || '').trim();
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      const jsonStr = trimmed.slice(start, end + 1);
      return JSON.parse(jsonStr);
    }
  } catch (_) { }
  return null;
}

exports.examGenerateFocusAreas = onCall({
  timeoutSeconds: 60,
  secrets: [openaiApiKey],
  cors: true, // Allow cross-origin (though usually handled by client SDK automatically)
}, async (request) => {
  try {
    if (!request.auth || !request.auth.uid) {
      throw new HttpsError('unauthenticated', 'Authentication required');
    }

    const data = request.data || {};
    const course = (data.course || '').toString();
    const topics = (data.topics || '').toString();

    if (!course || !topics) {
      throw new Error('course and topics are required');
    }

    // Pass openaiApiKey explicitly if needed by loadExamProviderConfig? 
    // Actually, loadExamProviderConfig resolves generic secrets. 
    // But since this is V2, we might not have process.env set automatically unless we pass secrets.
    // However, resolveApiKey checks process.env.OPENAI_API_KEY.
    // When secrets are declared, they confuse process.env lookup sometimes?
    // defineSecret('OPENAI_API_KEY').value() gives access.
    // utils/aiHandler expects config or process.env.
    // We can rely on resolveApiKey checking process.env.OPENAI_API_KEY if defineSecret injects it.
    // (It does inject it as env var for Node gen2 usually).

    // Better: override apiKey logic if needed, but let's trust loadExamProviderConfig first.

    const modelCfg = await loadExamProviderConfig();
    const providerCfg = toProviderCfg(modelCfg);

    let promptDoc;
    try {
      promptDoc = await getExamPrompt('focus_areas');
    } catch (_) {
      promptDoc = {
        id: 'focus_areas',
        content:
          'Subject: {{course}}. Topic(s): {{topics}}. Generate up to 5 concise focus areas. Return ONLY JSON: {"focus_areas": ["string"]}.',
      };
    }

    const filled = fillTemplateLoose(promptDoc.content || '', { course, topics });
    const messages = [
      { role: 'system', content: 'You are Akeko+, an exam preparation assistant.' },
      { role: 'user', content: filled },
    ];

    let reply = '';
    try {
      reply = await callLLMGeneric(providerCfg, messages);
    } catch (e) {
      console.error('[GenerateFocusAreas] LLM failed:', e);
      await admin.firestore().collection('ai_logs').add({
        function: 'examGenerateFocusAreas',
        error: e.message,
        timestamp: new Date().toISOString(),
      });
      // Fallback logic
      const derived = topics
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .map((t) => `${t}: key concepts and definitions`)
        .slice(0, 5);
      return { focus_areas: derived };
    }

    const parsed = tryParseJsonFromText(reply);
    if (parsed && typeof parsed === 'object') {
      const areas = Array.isArray(parsed.focus_areas)
        ? parsed.focus_areas.map((s) => String(s)).slice(0, 5)
        : [];
      return { focus_areas: areas };
    }
    return { focus_areas: [] };

  } catch (err) {
    console.error('examGenerateFocusAreas error:', err);
    if (err instanceof HttpsError) throw err;
    throw new HttpsError('internal', err.message || 'Internal error');
  }
});