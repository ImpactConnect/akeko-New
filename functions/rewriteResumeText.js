const functions = require('firebase-functions');
const cors = require('cors')({ origin: true });
const {
  callLLMGeneric,
  callLLMProvider,
  getResumeProviderConfig,
  loadTutorProviderConfig,
} = require('./utils/aiHandler');
const { verifyBearerToken } = require('./utils/httpAuthGuard');

exports.rewriteResumeText = functions.https.onRequest((req, res) => {
  cors(req, res, async () => {
    try {
      const decoded = await verifyBearerToken(req, res);
      if (!decoded) return;
      const { kind = 'experience', text = '', job = {}, target = {} } = req.body || {};
      const targetRole = (target.titles && target.titles[0]) || job.title || 'the target role';
      const seniority = target.seniority || 'entry';

      const prompt =
        kind === 'summary'
          ? `Write a compelling 3-sentence professional resume summary for a ${seniority}-level candidate targeting "${targetRole}".
Context / current notes:
${String(text || '').slice(0, 2000)}

Return ONLY valid JSON: { "rewritten": "Your 3-sentence summary text here" }`
          : kind === 'skills'
            ? `Suggest the 8-12 sharpest ATS skills relevant to "${targetRole}" based on: ${String(text || '')}.
Return ONLY valid JSON: { "skills": ["Skill 1", "Skill 2"] }`
            : `Rewrite and strengthen these resume experience/project bullets for "${job.title || targetRole}"${job.company ? ` at ${job.company}` : ''} (${seniority} level) using crisp STAR action verbs and truthful impact framing without inventing fake numbers.

Current text:
${String(text || '').slice(0, 2500)}

Return ONLY valid JSON: { "bullets": ["Action verb bullet 1", "Action verb bullet 2", "Action verb bullet 3"] }`;

      let raw = '';
      try {
        const providerCfg = await getResumeProviderConfig();
        raw = await callLLMGeneric(providerCfg, [{ role: 'user', content: prompt }], {
          temperature: 0.45,
        });
      } catch {
        const fallbackCfg = await loadTutorProviderConfig();
        raw = await callLLMProvider(fallbackCfg, [{ role: 'user', content: prompt }]);
      }

      const cleaned = String(raw || '')
        .replace(/```json/gi, '')
        .replace(/```/g, '')
        .trim();
      let data;
      try {
        data = JSON.parse(cleaned);
      } catch {
        data = kind === 'summary' ? { rewritten: cleaned } : { text: cleaned };
      }
      return res.status(200).json(data);
    } catch (err) {
      console.error('[rewriteResumeText] Error', err);
      return res.status(500).json({ error: String((err && err.message) || err) });
    }
  });
});
