const functions = require('firebase-functions');
const admin = require('firebase-admin');
const { loadExamProviderConfig, getExamPrompt, fillTemplateLoose, callLLMGeneric } = require('./utils/aiHandler');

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
  } catch (_) {}
  return null;
}

exports.examGenerateFocusAreas = functions.https.onRequest(async (req, res) => {
  try {
    const data = req.body || {};
    const course = (data.course || '').toString();
    const topics = (data.topics || '').toString();

    if (!course || !topics) {
      return res.status(400).json({ error: 'course and topics are required' });
    }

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
      await admin.firestore().collection('ai_logs').add({
        function: 'examGenerateFocusAreas',
        error: e.message,
        timestamp: new Date().toISOString(),
      });
      const derived = topics
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .map((t) => `${t}: key concepts and definitions`)
        .slice(0, 5);
      return res.status(200).json({ focus_areas: derived });
    }

    const parsed = tryParseJsonFromText(reply);
    if (parsed && typeof parsed === 'object') {
      const areas = Array.isArray(parsed.focus_areas)
        ? parsed.focus_areas.map((s) => String(s)).slice(0, 5)
        : [];
      return res.status(200).json({ focus_areas: areas });
    }
    return res.status(200).json({ focus_areas: [] });
  } catch (err) {
    console.error('examGenerateFocusAreas error:', err);
    return res.status(500).json({ error: err.message || 'Internal error' });
  }
});