const functions = require('firebase-functions');
const admin = require('firebase-admin');
const cors = require('cors')({ origin: true });
const {
  loadExamProviderConfig,
  getExamPrompt,
  fillTemplateLoose,
  callLLMGeneric,
} = require('./utils/aiHandler');
const { toProviderCfg } = require('./utils/examHelpers');

exports.examTeachTopic = functions.https.onRequest((req, res) => {
  cors(req, res, async () => {
    try {
      const data = req.body || {};
      const { subject, topic, level } = data;
      if (!subject || !topic) {
        return res.status(400).json({ error: 'subject and topic are required' });
      }

      const modelCfg = await loadExamProviderConfig();
      const providerCfg = toProviderCfg(modelCfg);
      const promptDoc = await getExamPrompt('teach_topic');
      const finalPrompt = fillTemplateLoose(promptDoc.content || '', { subject, topic, student_level: level || '' });

      const messages = [
        { role: 'system', content: 'You are Akeko+, an exam preparation assistant.' },
        { role: 'user', content: finalPrompt },
      ];

      let reply = '';
      try {
        reply = await callLLMGeneric(providerCfg, messages);
      } catch (e) {
        await admin.firestore().collection('ai_logs').add({ function: 'examTeachTopic', error: e.message, timestamp: new Date().toISOString() });
        return res.status(200).json({ text: 'Teaching content not available right now. Please try again.' });
      }
      return res.status(200).json({ text: reply });
    } catch (err) {
      console.error('examTeachTopic error:', err);
      return res.status(500).json({ error: err.message || 'Internal error' });
    }
  });
});