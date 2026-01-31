const functions = require('firebase-functions');
const admin = require('firebase-admin');
const { callLLMGeneric, getResumeProviderConfig, getResumePrompt, fillTemplate } = require('./utils/aiHandler');

exports.optimizeResumeOnSubmit = functions.https.onRequest(async (req, res) => {
    try {
        const { resumeData = {}, targetJob = {} } = req.body || {};
        const db = admin.firestore();
        const providerCfg = await getResumeProviderConfig();
        const promptTpl = await getResumePrompt( 'optimize_resume_on_submit_v1');

        if (!promptTpl) {
            return res.status(400).json({ error: 'Prompt optimize_resume_on_submit_v1 not found' });
        }

        // Prepare variables for the prompt
        const variables = {
            targetTitles: JSON.stringify(targetJob.titles || []),
            industryKeywords: JSON.stringify(targetJob.industryKeywords || []),
            level: targetJob.seniority || 'entry',
            requirements: JSON.stringify(targetJob.requirements || []),
            summary: resumeData.summary || '',
            experience: JSON.stringify(resumeData.experience || []),
            skills: JSON.stringify(resumeData.skills || {}),
        };

        const prompt = fillTemplate(promptTpl.content || promptTpl.template || '', variables);

        // Call LLM with a slightly lower temperature for consistency
        const messages = [{ role: 'user', content: prompt }]; const llmRes = await callLLMGeneric(providerCfg, messages, { temperature: 0.3 });

        let optimizedData;
        try {
            optimizedData = JSON.parse(llmRes);
        } catch (e) {
            console.error('Failed to parse LLM response as JSON', llmRes);
            return res.status(500).json({ error: 'Failed to parse AI response' });
        }

        return res.status(200).json(optimizedData);
    } catch (err) {
        console.error('[optimizeResumeOnSubmit] Error', err);
        return res.status(500).json({ error: String(err && err.message || err) });
    }
});
