const functions = require('firebase-functions');
const admin = require('firebase-admin');

exports.seedResumeProviders = functions.https.onRequest(async (req, res) => {
    const db = admin.firestore();
    try {
        // 1. Set Global Config (Active Provider)
        // This allows switching the provider globally without code changes
        await db.doc('resume_ai/model_config/items/active_provider').set({
            provider: 'openai', // Default to OpenAI
            fallback_provider: 'gemini', // Fallback if primary fails (future impl)
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        // 2. Configure Providers
        const providers = [
            {
                id: 'openai',
                data: {
                    provider: 'openai',
                    model: 'gpt-4o', // Default high-quality model
                    apiKey: 'ENV', // Uses process.env.OPENAI_API_KEY
                    temperature: 0.7,
                    maxTokens: 4096,
                }
            },
            {
                id: 'gemini',
                data: {
                    provider: 'gemini',
                    model: 'gemini-1.5-pro',
                    apiKey: 'ENV', // Uses process.env.GOOGLE_GENAI_API_KEY
                    temperature: 0.7,
                    maxTokens: 8192,
                }
            },
            {
                id: 'deepseek',
                data: {
                    provider: 'deepseek',
                    model: 'deepseek-chat',
                    apiKey: 'ENV', // Uses process.env.DEEPSEEK_API_KEY
                    apiBase: 'https://api.deepseek.com/v1',
                    temperature: 0.7,
                    maxTokens: 4096,
                }
            }
        ];

        for (const p of providers) {
            await db.doc(`resume_ai/ai_providers/items/${p.id}`).set({
                ...p.data,
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            }, { merge: true });
        }

        res.json({ success: true, message: 'Resume providers seeded successfully', providers: providers.map(p => p.id) });
    } catch (err) {
        console.error('[seedResumeProviders] Error', err);
        res.status(500).json({ error: err.message });
    }
});
