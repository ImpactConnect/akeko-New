const functions = require('firebase-functions');
const admin = require('firebase-admin');
const { callLLMGeneric, getResumeProviderConfig, getResumePrompt, fillTemplate } = require('./utils/aiHandler');

exports.optimizeExistingResume = functions.https.onRequest(async (req, res) => {
  try {
    const { existingText = '', target = {}, template = 'ATS' } = req.body || {};
    const db = admin.firestore();
    const providerCfg = await getResumeProviderConfig();
    const promptTpl = await getResumePrompt( 'optimize_existing_resume_v1');
    if (!promptTpl) return res.status(400).json({ error: 'Prompt not found' });

    const variables = {
      existingText,
      targetTitles: JSON.stringify(target.titles || []),
      industryKeywords: JSON.stringify(target.industryKeywords || []),
      requirements: JSON.stringify(target.requirements || []),
      level: target.seniority || 'entry',
      template,
    };
    const prompt = fillTemplate(promptTpl.content || promptTpl.template || '', variables);
    const messages = [{ role: 'user', content: prompt }]; const llmRes = await callLLMGeneric(providerCfg, messages, { temperature: 0.3 });
    let data;
    try { data = JSON.parse(llmRes); } catch(_) { data = { text: llmRes }; }
    return res.status(200).json(data);
  } catch (err) {
    console.error('[optimizeExistingResume] Error', err);
    return res.status(500).json({ error: String(err && err.message || err) });
  }
});
