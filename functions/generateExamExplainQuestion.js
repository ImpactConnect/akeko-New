const functions = require('firebase-functions');
const admin = require('firebase-admin');
const cors = require('cors')({ origin: true });
const {
  loadExamProviderConfig,
  getExamPrompt,
  fillTemplateLoose,
  callLLMProvider,
} = require('./utils/aiHandler');

exports.examExplainQuestion = functions.https.onRequest((req, res) => {
  cors(req, res, async () => {
    try {
      const data = req.body || {};
      const { question, subject, topic } = data;
      if (!question || !subject) {
        return res.status(400).json({ error: 'question and subject are required' });
      }

      const modelCfg = await loadExamProviderConfig();
      const promptDoc = await getExamPrompt('question_hint');
      const finalPrompt = fillTemplateLoose(promptDoc.content || '', { question, subject, topic: topic || '' });

      const messages = [
        { role: 'system', content: 'You are Akeko+, a helpful tutor who gives concise, near-answer hints without revealing the full solution.' },
        { role: 'user', content: finalPrompt },
      ];

      let reply = '';
      try {
        reply = await callLLMProvider(modelCfg, messages);
      } catch (e) {
        await admin.firestore().collection('ai_logs').add({ function: 'examExplainQuestion', provider: modelCfg?.provider, error: e.message, timestamp: new Date().toISOString() });
        return res.status(200).json({ text: 'Explanation not available right now. Please try again.' });
      }
      return res.status(200).json({ text: reply, provider: modelCfg?.provider });
    } catch (err) {
      console.error('examExplainQuestion error:', err);
      return res.status(500).json({ error: err.message || 'Internal error' });
    }
  });
});