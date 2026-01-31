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

exports.examAnswerEvaluate = functions.https.onRequest(async (req, res) => {
  try {
    const data = req.body || {};
    const { uid, sessionId, question, options, correct_option, student_answer, subject } = data;
    if (!question || !options || !student_answer) {
      return res.status(400).json({ error: 'question, options, and student_answer are required' });
    }

    const settings = await getExamSettings();
    const modelCfg = await loadExamProviderConfig();
    const providerCfg = toProviderCfg(modelCfg);

    const promptDoc = await getExamPrompt('answer_evaluation');
    const systemPrompt = promptDoc.content || '';
    const variables = {
      question,
      options: Array.isArray(options) ? options : JSON.stringify(options),
      correct_option: typeof correct_option === 'string' ? correct_option : (correct_option ?? ''),
      student_answer,
      subject: subject || '',
    };
    const finalPrompt = fillTemplateLoose(systemPrompt, variables);

    const messages = [
      { role: 'system', content: 'You are Akeko+, an exam preparation assistant.' },
      { role: 'user', content: finalPrompt },
    ];

    let reply = '';
    try {
      reply = await callLLMGeneric(providerCfg, messages, { temperature: settings?.exam_modes?.practice_mode?.temperature });
    } catch (e) {
      await admin.firestore().collection('ai_logs').add({ function: 'examAnswerEvaluate', error: e.message, timestamp: new Date().toISOString() });
      return res.status(200).json({ is_correct: null, explanation: 'Unable to evaluate right now.', improvement: 'Please try again.' });
    }

    const parsed = tryParseJsonFromText(reply);
    if (parsed && typeof parsed === 'object') {
      return res.status(200).json(parsed);
    }
    return res.status(200).json({
      is_correct: null,
      explanation: reply,
      improvement: 'Review the concept and attempt again.',
    });
  } catch (err) {
    console.error('examAnswerEvaluate error:', err);
    return res.status(500).json({ error: err.message || 'Internal error' });
  }
});