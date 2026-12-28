const functions = require('firebase-functions');
const admin = require('firebase-admin');
const ai = require('./utils/aiHandler');
const { verifyBearerToken, isAdminUser } = require('./utils/httpAuthGuard');

exports.generateResume = functions.https.onRequest(async (req, res) => {
  try {
    if (req.method !== 'POST') return res.status(405).send('Method Not Allowed');
    const decoded = await verifyBearerToken(req, res);
    if (!decoded) return;

    const { resumeId, provider } = req.body || {};
    if (!resumeId || typeof resumeId !== 'string') {
      return res.status(400).json({ error: 'resumeId required' });
    }

    const db = admin.firestore();
    const resumeRef = db.collection('resumes').doc(resumeId);
    const doc = await resumeRef.get();
    if (!doc.exists) return res.status(404).json({ error: 'resume not found' });
    const resume = doc.data() || {};
    const uid = resume.userId || resume.uid || null;
    if (uid !== decoded.uid && !(await isAdminUser(decoded, db))) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    // Load provider and prompt
    const providerCfg = await ai.getResumeProviderConfig(provider);
    const promptDoc = await ai.getResumePrompt('generate_resume_v1');

    // Build variables for template
    const variables = {
      title: resume.title || 'Resume',
      targetRoles: JSON.stringify(resume.targetRoles || []),
      summary: resume.summary || '',
      education: JSON.stringify(resume.education || []),
      experience: JSON.stringify(resume.experience || []),
      skills: JSON.stringify(resume.skills || []),
    };
    const prompt = ai.fillTemplate(promptDoc.content, variables);

    const messages = [
      { role: 'system', content: 'You are Akeko+, a helpful resume assistant.' },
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

    // Expect JSON payload from model; fallback to plain text
    let generated;
    try {
      generated = JSON.parse(content);
    } catch (e) {
      generated = { text: content };
    }

    // Save generated into subcollection
    const genRef = resumeRef.collection('generated').doc('latest');
    await genRef.set({
      provider: providerCfg.provider,
      model: providerCfg.model,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      payload: generated,
    }, { merge: true });

    return res.status(200).json({ ok: true, generated });
  } catch (err) {
    console.error('[generateResume] Error', err);
    return res.status(500).json({ error: String(err && err.message || err) });
  }
});