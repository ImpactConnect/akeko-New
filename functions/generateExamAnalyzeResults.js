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

exports.examAnalyzeResults = functions.https.onRequest((req, res) => {
  cors(req, res, async () => {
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
        // Complete the Smart Learning feedback loop: record identified weaknesses
        if (uid && Array.isArray(parsed.weaknesses) && parsed.weaknesses.length > 0) {
          try {
            const batch = admin.firestore().batch();
            for (const item of parsed.weaknesses.slice(0, 5)) {
              const topic = typeof item === 'string' ? item : (item.topic || item.name || 'General');
              const cleanKey = topic.toLowerCase().replace(/[^a-z0-9_-]/g, '_').slice(0, 40);
              const ref = admin.firestore().collection('users').doc(uid).collection('weakness_data').doc(cleanKey);
              batch.set(ref, {
                topic: topic,
                subject: data.subject || 'General Studies',
                severity: typeof item === 'object' && item.severity ? item.severity : 8,
                last_studied: admin.firestore.FieldValue.serverTimestamp(),
                updated_at: admin.firestore.FieldValue.serverTimestamp(),
                source: 'exam_simulation',
              }, { merge: true });
            }
            await batch.commit();
            console.log(`[examAnalyzeResults] Persisted ${parsed.weaknesses.length} weakness topics for user ${uid}`);
          } catch (wErr) {
            console.warn('[examAnalyzeResults] Failed to persist weakness_data:', wErr.message);
          }
        }

        return res.status(200).json(parsed);
      }
      return res.status(200).json({ score: 0, total: questions_json.length, details: [], strengths: [], weaknesses: [], recommendations: [] });
    } catch (err) {
      console.error('examAnalyzeResults error:', err);
      return res.status(500).json({ error: err.message || 'Internal error' });
    }
  });
});