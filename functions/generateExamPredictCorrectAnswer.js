const functions = require('firebase-functions');
const admin = require('firebase-admin');
const {
  loadExamProviderConfig,
  getExamPrompt,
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
    temperature: modelCfg.temperature ?? 0.25,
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

exports.examPredictCorrectAnswer = functions.https.onRequest(async (req, res) => {
  try {
    const data = req.body || {};
    const { question, options } = data;
    if (!question || !options) {
      return res.status(400).json({ error: 'question and options are required' });
    }

    const modelCfg = await loadExamProviderConfig();
    const providerCfg = toProviderCfg(modelCfg);
    const promptDoc = await getExamPrompt('predict_correct_answer');
    const finalPrompt = fillTemplateLoose(promptDoc.content || '', {
      question,
      options: Array.isArray(options) ? options : JSON.stringify(options),
    });

    const messages = [
      { role: 'system', content: 'You are Akeko+, an expert examiner.' },
      { role: 'user', content: finalPrompt },
    ];

    let reply = '';
    try {
      reply = await callLLMGeneric(providerCfg, messages);
    } catch (e) {
      await admin.firestore().collection('ai_logs').add({ function: 'examPredictCorrectAnswer', error: e.message, timestamp: new Date().toISOString() });
      return res.status(200).json({ correct_option: null, reason: 'Prediction not available right now.' });
    }

    const parsed = tryParseJsonFromText(reply);
    if (parsed && typeof parsed === 'object') {
      return res.status(200).json(parsed);
    }
    return res.status(200).json({ correct_option: null, reason: reply });
  } catch (err) {
    console.error('examPredictCorrectAnswer error:', err);
    return res.status(500).json({ error: err.message || 'Internal error' });
  }
});