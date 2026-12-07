const { onRequest } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');
const fetch = require('node-fetch');
const pdfParse = require('pdf-parse');
const mammoth = require('mammoth');
const { loadTutorProviderConfig, getTutorAIPrompt, callLLMGeneric, fillTemplateLoose } = require('./utils/aiHandler');

// Helper: fetch URL into Buffer
async function fetchBuffer(url) {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`Fetch failed ${resp.status}`);
    const buf = await resp.buffer();
    return buf;
}

exports.processDocumentForStudy = onRequest({ cors: true, invoker: 'public', timeoutSeconds: 300 }, async (req, res) => {
    try {
        // 1. Parse data from body (standard HTTP POST)
        const data = req.body || {};
        const { uid, sessionId, file_url, file_type } = data;

        if (!uid || !sessionId || !file_url || !file_type) {
            return res.status(400).json({ error: 'Missing required fields: uid, sessionId, file_url, file_type' });
        }

        // 2. Download file
        let fileBuffer;
        try {
            fileBuffer = await fetchBuffer(file_url);
        } catch (downloadError) {
            console.error('Error downloading file:', downloadError);
            return res.status(500).json({ error: 'Failed to download file from URL.' });
        }

        // 3. Extract text
        let extractedText = '';
        const ext = file_type.toLowerCase().replace('.', '');

        if (ext === 'pdf') {
            const pdfData = await pdfParse(fileBuffer);
            extractedText = pdfData.text;
        } else if (ext === 'docx') {
            const result = await mammoth.extractRawText({ buffer: fileBuffer });
            extractedText = result.value;
        } else {
            return res.status(400).json({ error: 'Unsupported file type. Use PDF or DOCX.' });
        }

        extractedText = (extractedText || '').trim();
        if (!extractedText) {
            return res.status(400).json({ error: 'Could not extract any text from the document.' });
        }

        // 4. Generate Study Plan via LLM
        // Use the new Firestore-based prompt
        const promptData = await getTutorAIPrompt('note_study_plan_prompt');
        const promptTemplate = promptData.content; // Extract the content string

        // Fill the template
        const systemPrompt = fillTemplateLoose(promptTemplate, {
            note_content: extractedText.slice(0, 15000), // Truncate to avoid token limits
        });

        // CRITICAL: Save the extracted note content as a system message
        // This ensures subsequent chat turns (generateTutorResponse) can access the note context
        // CORRECT PATH: users/{uid}/tutor_sessions/{sessionId}/messages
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
                    source_file: file_url,
                    file_type: file_type,
                },
            });

        const messages = [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: 'Please analyze my notes and generate the study plan.' },
        ];

        // Load provider config (resolves API key from Firestore or env)
        const providerConfig = await loadTutorProviderConfig();

        const aiResponse = await callLLMGeneric(providerConfig, messages);

        // 5. Store in Firestore
        // Add a "system" message with the plan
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
                    source_file: file_url,
                    file_type: file_type,
                },
            });

        // Update session status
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

        return res.status(200).json({ success: true, message: 'Study plan generated.' });
    } catch (error) {
        console.error('processDocumentForStudy error:', error);
        return res.status(500).json({ error: error.message });
    }
});