const functions = require('firebase-functions');
const admin = require('firebase-admin');
const cors = require('cors')({ origin: true });
const {
  loadExamProviderConfig,
  getExamPrompt,
  getExamSettings,
  fillTemplateLoose,
  callLLMGeneric,
} = require('./utils/aiHandler');
const { toProviderCfg, tryParseJsonFromText } = require('./utils/examHelpers');

exports.examAnswerEvaluate = functions.https.onRequest((req, res) => {
  cors(req, res, async () => {
    try {
      const data = req.body || {};
      const { uid, sessionId, question, options, correct_option, student_answer, subject } = data;
      if (!question || !student_answer) {
        return res.status(400).json({ error: 'question and student_answer are required' });
      }

      const settings = await getExamSettings();
      const modelCfg = await loadExamProviderConfig();
      const providerCfg = toProviderCfg(modelCfg, { temperature: 0.4, maxTokens: 1200 });

      const promptDoc = await getExamPrompt('answer_evaluation');
      const systemPrompt = promptDoc.content || '';
      const variables = {
        question,
        options: Array.isArray(options) ? options : (options ? JSON.stringify(options) : 'N/A (Theory Question)'),
        correct_option: typeof correct_option === 'string' ? correct_option : (correct_option ?? 'N/A'),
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
        return res.status(200).json({
          is_correct: null,
          isCorrect: null,
          explanation: 'Unable to evaluate right now.',
          feedback: 'Unable to evaluate right now.',
          improvement: 'Please try again.',
        });
      }

      const parsed = tryParseJsonFromText(reply);
      if (parsed && typeof parsed === 'object') {
        const isCorr = (parsed.is_correct !== undefined ? parsed.is_correct : parsed.isCorrect) ?? null;
        const expl = parsed.explanation || parsed.feedback || reply;
        const impr = parsed.improvement || (isCorr ? '' : 'Review the concept and attempt again.');
        return res.status(200).json({
          is_correct: isCorr,
          isCorrect: isCorr,
          explanation: expl,
          feedback: expl,
          improvement: impr,
        });
      }

      return res.status(200).json({
        is_correct: null,
        isCorrect: null,
        explanation: reply,
        feedback: reply,
        improvement: 'Review the concept and attempt again.',
      });
    } catch (err) {
      console.error('examAnswerEvaluate error:', err);
      return res.status(500).json({ error: err.message || 'Internal error' });
    }
  });
});