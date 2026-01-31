const functions = require('firebase-functions');
const admin = require('firebase-admin');
const {
  loadExamProviderConfig,
  getExamPrompt,
  getExamSettings,
  fillTemplateLoose,
  callLLMGeneric,
} = require('./utils/aiHandler');

function toProviderCfg(modelCfg) {
  const provider = (modelCfg.provider || 'openai').toLowerCase();
  return {
    providerId: provider,
    apiBase: modelCfg.apiBase || (provider === 'openrouter' ? 'https://openrouter.ai/api/v1' : 'https://api.openai.com/v1'),
    apiKey: modelCfg.apiKey,
    model: modelCfg.model,
    temperature: modelCfg.temperature ?? 0.2,
    maxTokens: modelCfg.maxTokens ?? 1800,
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

exports.examAnalyzeResults = functions.https.onRequest(async (req, res) => {
  try {
    const data = req.body || {};
    const { uid, sessionId, questions_json } = data;
    if (!questions_json || !Array.isArray(questions_json)) {
      return res.status(400).json({ error: 'questions_json array is required' });
    }

    const settings = await getExamSettings();
    const modelCfg = await loadExamProviderConfig();
    const providerCfg = toProviderCfg(modelCfg);

    const promptDoc = await getExamPrompt('exam_mode_result_analysis');
    const finalPrompt = fillTemplateLoose(promptDoc.content || '', { questions_json: JSON.stringify(questions_json) });

    const messages = [
      { role: 'system', content: 'You are Akeko+, an exam evaluator.' },
      { role: 'user', content: finalPrompt },
    ];

    let reply = '';
    try {
      reply = await callLLMGeneric(providerCfg, messages, { temperature: settings?.exam_modes?.exam_simulation?.temperature });
    } catch (e) {
      await admin.firestore().collection('ai_logs').add({ function: 'examAnalyzeResults', error: e.message, timestamp: new Date().toISOString() });
      return res.status(200).json({ score: 0, total: questions_json.length, details: [], strengths: [], weaknesses: [], recommendations: [] });
    }

    const parsed = tryParseJsonFromText(reply);
    if (parsed && typeof parsed === 'object') {
      return res.status(200).json(parsed);
    }
    return res.status(200).json({ score: 0, total: questions_json.length, details: [], strengths: [], weaknesses: [], recommendations: [] });
  } catch (err) {
    console.error('examAnalyzeResults error:', err);
    return res.status(500).json({ error: err.message || 'Internal error' });
  }
});