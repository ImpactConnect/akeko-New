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
    temperature: modelCfg.temperature ?? 0.3,
    maxTokens: modelCfg.maxTokens ?? 1200,
  };
}

exports.examExplainLike10 = functions.https.onRequest(async (req, res) => {
  try {
    const data = req.body || {};
    const { topic, question } = data;
    if (!topic || !question) {
      return res.status(400).json({ error: 'topic and question are required' });
    }

    const modelCfg = await loadExamProviderConfig();
    const providerCfg = toProviderCfg(modelCfg);
    const promptDoc = await getExamPrompt('explain_like_10');
    const finalPrompt = fillTemplateLoose(promptDoc.content || '', { topic, question });

    const messages = [
      { role: 'system', content: 'You are Akeko+, an exam preparation assistant.' },
      { role: 'user', content: finalPrompt },
    ];

    let reply = '';
    try {
      reply = await callLLMGeneric(providerCfg, messages);
    } catch (e) {
      await admin.firestore().collection('ai_logs').add({ function: 'examExplainLike10', error: e.message, timestamp: new Date().toISOString() });
      return res.status(200).json({ text: 'Simple explanation not available right now. Please try again.' });
    }
    return res.status(200).json({ text: reply });
  } catch (err) {
    console.error('examExplainLike10 error:', err);
    return res.status(500).json({ error: err.message || 'Internal error' });
  }
});