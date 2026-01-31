const functions = require('firebase-functions');
const admin = require('firebase-admin');
const { callLLMGeneric, getResumeProviderConfig, getResumePrompt, fillTemplate } = require('./utils/aiHandler');

exports.rewriteResumeText = functions.https.onRequest(async (req, res) => {
  try {
    const { kind = 'experience', text = '', job = {}, target = {} } = req.body || {};
    const db = admin.firestore();
    const providerCfg = await getResumeProviderConfig();
    const promptId = kind === 'skills' ? 'rewrite_skills_v1' : 'rewrite_experience_v1';
    const promptTpl = await getResumePrompt( promptId);
    if (!promptTpl) return res.status(400).json({ error: 'Prompt not found' });

    const variables = {
      text,
      jobTitle: job.title || '',
      company: job.company || '',
      level: target.seniority || 'entry',
      targetTitles: JSON.stringify(target.titles || []),
      industryKeywords: JSON.stringify(target.industryKeywords || []),
      requirements: JSON.stringify(target.requirements || []),
    };
    const prompt = fillTemplate(promptTpl.content || promptTpl.template || '', variables);
    const messages = [{ role: 'user', content: prompt }]; const llmRes = await callLLMGeneric(providerCfg, messages, { temperature: 0.4 });
    // Expect JSON, fallback to plain text
    let data;
    try { data = JSON.parse(llmRes); } catch(_) { data = { text: llmRes }; }
    return res.status(200).json(data);
  } catch (err) {
    console.error('[rewriteResumeText] Error', err);
    return res.status(500).json({ error: String(err && err.message || err) });
  }
});
