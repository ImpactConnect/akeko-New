const functions = require('firebase-functions');
const admin = require('firebase-admin');
const cors = require('cors')({ origin: true });
const {
  loadExamProviderConfig,
  getExamPrompt,
  fillTemplateLoose,
  callLLMProvider,
} = require('./utils/aiHandler');

exports.examExplainLike10 = functions.https.onRequest((req, res) => {
  cors(req, res, async () => {
    try {
      const data = req.body || {};
      const { topic, question } = data;
      if (!topic || !question) {
        return res.status(400).json({ error: 'topic and question are required' });
      }

      const modelCfg = await loadExamProviderConfig();
      const promptDoc = await getExamPrompt('explain_like_10');
      const finalPrompt = fillTemplateLoose(promptDoc.content || '', { topic, question });

      const messages = [
        { role: 'system', content: 'You are Akeko+, an exam preparation assistant.' },
        { role: 'user', content: finalPrompt },
      ];

      let reply = '';
      try {
        reply = await callLLMProvider(modelCfg, messages);
      } catch (e) {
        await admin.firestore().collection('ai_logs').add({ function: 'examExplainLike10', provider: modelCfg?.provider, error: e.message, timestamp: new Date().toISOString() });
        return res.status(200).json({ text: 'Simple explanation not available right now. Please try again.' });
      }
      return res.status(200).json({ text: reply, provider: modelCfg?.provider });
    } catch (err) {
      console.error('examExplainLike10 error:', err);
      return res.status(500).json({ error: err.message || 'Internal error' });
    }
  });
});