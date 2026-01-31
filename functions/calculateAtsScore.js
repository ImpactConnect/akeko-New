const functions = require('firebase-functions');
const admin = require('firebase-admin');
const ai = require('./utils/aiHandler');

exports.calculateAtsScore = functions.https.onRequest(async (req, res) => {
  try {
    if (req.method !== 'POST') return res.status(405).send('Method Not Allowed');
    const { resumeId, provider } = req.body || {};
    if (!resumeId) return res.status(400).json({ error: 'resumeId required' });

    const db = admin.firestore();
    const resumeRef = db.collection('resumes').doc(resumeId);
    const doc = await resumeRef.get();
    if (!doc.exists) return res.status(404).json({ error: 'resume not found' });
    const resume = doc.data() || {};

    const providerCfg = await ai.getResumeProviderConfig(provider);
    const promptDoc = await ai.getResumePrompt('ats_score_v1');
    const variables = {
      targetRoles: JSON.stringify(resume.targetRoles || []),
      summary: resume.summary || '',
      education: JSON.stringify(resume.education || []),
      experience: JSON.stringify(resume.experience || []),
      skills: JSON.stringify(resume.skills || []),
    };
    const prompt = ai.fillTemplate(promptDoc.content, variables);
    const messages = [
      { role: 'system', content: 'You are an ATS scoring assistant.' },
      { role: 'user', content: prompt },
    ];
    const content = await ai.callLLMGeneric({
      providerId: providerCfg.provider,
      apiBase: providerCfg.apiBase || (providerCfg.provider === 'openrouter' ? 'https://openrouter.ai/api/v1' : 'https://api.openai.com/v1'),
      apiKey: providerCfg.apiKey,
      model: providerCfg.model,
      temperature: providerCfg.temperature,
      maxTokens: providerCfg.maxTokens,
    }, messages);

    let score = null;
    try {
      const parsed = JSON.parse(content);
      score = parsed.score ?? parsed.ats_score ?? null;
    } catch (e) {
      const m = /([0-9]{1,3})\s*\%/.exec(content);
      score = m ? Number(m[1]) : null;
    }
    if (score == null) score = 0;
    await resumeRef.set({ atsScore: score, updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
    return res.status(200).json({ ok: true, score });
  } catch (err) {
    console.error('[calculateAtsScore] Error', err);
    return res.status(500).json({ error: String(err && err.message || err) });
  }
});