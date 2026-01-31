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
    maxTokens: modelCfg.maxTokens ?? 1500,
  };
}

exports.examExplainQuestion = functions.https.onRequest(async (req, res) => {
  try {
    const data = req.body || {};
    const { question, subject, topic } = data;
    if (!question || !subject) {
      return res.status(400).json({ error: 'question and subject are required' });
    }

    const modelCfg = await loadExamProviderConfig();
    const providerCfg = toProviderCfg(modelCfg);
    const promptDoc = await getExamPrompt('question_hint');
    const finalPrompt = fillTemplateLoose(promptDoc.content || '', { question, subject, topic: topic || '' });

    const messages = [
      { role: 'system', content: 'You are Akeko+, a helpful tutor who gives concise, near-answer hints without revealing the full solution.' },
      { role: 'user', content: finalPrompt },
    ];

    let reply = '';
    try {
      reply = await callLLMGeneric(providerCfg, messages);
    } catch (e) {
      await admin.firestore().collection('ai_logs').add({ function: 'examExplainQuestion', error: e.message, timestamp: new Date().toISOString() });
      return res.status(200).json({ text: 'Explanation not available right now. Please try again.' });
    }
    return res.status(200).json({ text: reply });
  } catch (err) {
    console.error('examExplainQuestion error:', err);
    return res.status(500).json({ error: err.message || 'Internal error' });
  }
});