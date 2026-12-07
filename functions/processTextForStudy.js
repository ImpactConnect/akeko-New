const { onRequest } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');
const { loadTutorProviderConfig, getTutorAIPrompt, callLLMGeneric, fillTemplateLoose } = require('./utils/aiHandler');
const { verifyAppCheck } = require('./utils/appCheckMiddleware');

exports.processTextForStudy = onRequest({ cors: true, invoker: 'public', timeoutSeconds: 120 }, async (req, res) => {
    try {
        // App Check security verification (Task 5.8)
        const appCheckOk = await verifyAppCheck(req, res);
        if (!appCheckOk) return;

        // 1. Parse data from body (standard HTTP POST)
        const data = req.body || {};
        const { uid, sessionId, text } = data;

        if (!uid || !sessionId || !text) {
            return res.status(400).json({ error: 'Missing required fields: uid, sessionId, text' });
        }

        // 2. Validate text content
        const extractedText = text.trim();
        if (!extractedText) {
            return res.status(400).json({ error: 'Text content is empty.' });
        }

        if (extractedText.length > 50000) {
            return res.status(400).json({ error: 'Text content exceeds maximum length (50,000 characters).' });
        }

        // 3. Generate Study Plan via LLM
        // Use the Firestore-based prompt
        const promptData = await getTutorAIPrompt('note_study_plan_prompt');
        const promptTemplate = promptData.content; // Extract the content string

        // Fill the template
        const systemPrompt = fillTemplateLoose(promptTemplate, {
            note_content: extractedText.slice(0, 15000), // Truncate to avoid token limits
        });

        // 4. Save the pasted note content as a system message
        // This ensures subsequent chat turns (generateTutorResponse) can access the note context
        await admin
            .firestore()
            .collection('users')
            .doc(uid)
            .collection('tutor_sessions')
            .doc(sessionId)
            .collection('messages')
            .add({
                content: extractedText.slice(0, 20000), // Store up to 20k chars for context
                sender: 'system',
                role: 'system',
                createdAt: admin.firestore.FieldValue.serverTimestamp(),
                type: 'note_content',
                metadata: {
                    source: 'pasted_text',
                    original_length: extractedText.length,
                },
            });

        const messages = [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: 'Please analyze my notes and generate the study plan.' },
        ];

        // Load provider config (resolves API key from Firestore or env)
        const providerConfig = await loadTutorProviderConfig();

        const aiResponse = await callLLMGeneric(providerConfig, messages);

        // 5. Store the study plan in Firestore
        // Add an "assistant" message with the plan
        await admin
            .firestore()
            .collection('users')
            .doc(uid)
            .collection('tutor_sessions')
            .doc(sessionId)
            .collection('messages')
            .add({
                content: aiResponse,
                text: aiResponse,
                sender: 'ai',
                role: 'assistant',
                createdAt: admin.firestore.FieldValue.serverTimestamp(),
                type: 'plan', // Mark as the initial plan
                metadata: {
                    source: 'pasted_text',
                },
            });

        // 6. Update session status
        await admin.firestore()
            .collection('users')
            .doc(uid)
            .collection('tutor_sessions')
            .doc(sessionId)
            .update({
                lastMessage: 'Study plan generated.',
                lastMessageTime: admin.firestore.FieldValue.serverTimestamp(),
                study_mode_active: true, // Mark this session as having an active study plan
            });

        return res.status(200).json({ success: true, message: 'Study plan generated from pasted text.' });
    } catch (error) {
        console.error('processTextForStudy error:', error);
        return res.status(500).json({ error: error.message });
    }
});
