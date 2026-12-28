const { onRequest } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const admin = require('firebase-admin');
const fetch = require('node-fetch');
const pdfParse = require('pdf-parse');
const mammoth = require('mammoth');
const { loadTutorProviderConfig, getTutorAIPrompt, callLLMGeneric, fillTemplateLoose } = require('./utils/aiHandler');
const { verifyVoiceRequestAuth } = require('./utils/voiceEngineUtils');

const OPENAI_API_KEY = defineSecret('OPENAI_API_KEY');
const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');

const MAX_STUDY_DOC_BYTES = 5 * 1024 * 1024;

// Helper: securely download ONLY user-owned Firebase Storage file (prevents SSRF & IDOR)
async function downloadOwnedStorageFile(fileUrl, authUid) {
    if (!fileUrl || typeof fileUrl !== 'string' || !fileUrl.includes('/o/')) {
        const err = new Error('Only user-uploaded Firebase Storage files are supported.');
        err.status = 400;
        throw err;
    }
    const rawPath = decodeURIComponent(fileUrl.split('/o/')[1].split('?')[0]);
    if (!rawPath || rawPath.includes('..') || !rawPath.startsWith(`users/${authUid}/`)) {
        const err = new Error('Permission denied: you may only process your own uploaded documents.');
        err.status = 403;
        throw err;
    }
    const file = admin.storage().bucket().file(rawPath);
    const [meta] = await file.getMetadata();
    if (Number(meta.size || 0) > MAX_STUDY_DOC_BYTES) {
        const err = new Error('Document exceeds the 5 MB maximum size limit.');
        err.status = 400;
        throw err;
    }
    const [buf] = await file.download();
    return buf;
}

exports.processDocumentForStudy = onRequest({
    cors: true,
    invoker: 'public',
    timeoutSeconds: 300,
    secrets: [OPENAI_API_KEY, GEMINI_API_KEY],
}, async (req, res) => {
    try {
        // 1. Authenticate & parse data from body
        const data = req.body || {};
        const authInfo = await verifyVoiceRequestAuth(req, data.uid);
        const uid = authInfo.uid;
        const { sessionId, file_url, file_type } = data;

        if (!uid || !sessionId || !file_url || !file_type) {
            return res.status(400).json({ error: 'Missing required fields: uid, sessionId, file_url, file_type' });
        }

        // 2. Download user-owned file from Storage
        let fileBuffer;
        try {
            fileBuffer = await downloadOwnedStorageFile(file_url, uid);
        } catch (downloadError) {
            console.error('Error downloading file:', downloadError);
            const status = downloadError.status || 500;
            return res.status(status).json({ error: downloadError.message || 'Failed to download file.' });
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