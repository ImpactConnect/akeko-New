/**
 * Cloud Function: generateLearningGapAnalysis
 * 
 * Generates AI-powered analysis for learning gaps using the same
 * provider configuration as the AI Tutor feature.
 */

const functions = require('firebase-functions');
const admin = require('firebase-admin');
const {
    loadTutorProviderConfig,
    callLLMProvider,
    fillTemplateLoose,
} = require('./utils/aiHandler');

const db = admin.firestore();

/**
 * Main function to generate learning gap analysis
 */
exports.generateLearningGapAnalysis = functions.https.onRequest({
    timeoutSeconds: 60,
    memory: '256MB',
}, async (req, res) => {
    // Enable CORS
    res.set('Access-Control-Allow-Origin', '*');
    if (req.method === 'OPTIONS') {
        res.set('Access-Control-Allow-Methods', 'POST');
        res.set('Access-Control-Allow-Headers', 'Content-Type');
        return res.status(204).send('');
    }

    try {
        const { topic, subject, occurrences, severity, userId } = req.body || {};

        if (!topic || !subject) {
            return res.status(400).json({ error: 'topic and subject are required' });
        }

        // Check cache first - use weakness_data which has proper permissions
        const cacheId = `${subject}_${topic}`.toLowerCase().replace(/[^a-z0-9]/g, '_');
        const cacheRef = db.collection('users').doc(userId || 'default')
            .collection('weakness_data').doc(cacheId);

        const cacheDoc = await cacheRef.get();
        if (cacheDoc.exists) {
            const cacheData = cacheDoc.data();
            const cacheAge = Date.now() - cacheData.generated_at?.toMillis();
            const cacheHours = cacheAge / (1000 * 60 * 60);

            // Return cached if less than 24 hours old
            if (cacheHours < 24) {
                console.log(`[LearningGap] Returning cached analysis for ${topic}`);
                return res.status(200).json(cacheData.analysis);
            }
        }

        // Load prompts from Firestore
        const promptsDoc = await db.collection('learning_gap_ai').doc('prompts').get();
        if (!promptsDoc.exists) {
            return res.status(500).json({ error: 'Learning Gap AI prompts not configured. Run seed script.' });
        }
        const prompts = promptsDoc.data();

        // Load the same provider config as AI Tutor
        const providerConfig = await loadTutorProviderConfig();
        console.log(`[LearningGap] Using provider: ${providerConfig?.provider}, model: ${providerConfig?.model}`);

        const templateValues = {
            topic,
            subject,
            occurrences: occurrences || 1,
            severity: severity >= 0.7 ? 'high' : severity >= 0.4 ? 'medium' : 'low',
        };

        // Generate all sections in parallel using the same LLM as AI Tutor
        const generateSection = async (promptTemplate) => {
            const filledPrompt = fillTemplateLoose(promptTemplate, templateValues);
            const messages = [{ role: 'user', content: filledPrompt }];
            return await callLLMProvider(providerConfig, messages);
        };

        const [whatWentWrong, whatToDoNext, focusAreas, studyStrategy, encouragement, timeEstimate] =
            await Promise.all([
                generateSection(prompts.what_went_wrong?.content || ''),
                generateSection(prompts.what_to_do_next?.content || ''),
                generateSection(prompts.focus_areas?.content || ''),
                generateSection(prompts.study_strategy?.content || ''),
                generateSection(prompts.encouragement?.content || ''),
                generateSection(prompts.time_estimate?.content || ''),
            ]);

        const analysis = {
            what_went_wrong: (whatWentWrong || '').trim(),
            what_to_do_next: (whatToDoNext || '').trim(),
            focus_areas: (focusAreas || '').trim(),
            study_strategy: (studyStrategy || '').trim(),
            encouragement: (encouragement || '').trim(),
            time_estimate: (timeEstimate || '').trim(),
            topic,
            subject,
            generated_at: new Date().toISOString(),
        };

        // Cache the result
        if (userId) {
            await cacheRef.set({
                analysis,
                generated_at: admin.firestore.FieldValue.serverTimestamp(),
            });
        }

        console.log(`[LearningGap] Generated analysis for ${topic}`);
        return res.status(200).json(analysis);

    } catch (err) {
        console.error('[LearningGap] Error:', err);
        return res.status(500).json({ error: err.message || 'Internal error' });
    }
});
