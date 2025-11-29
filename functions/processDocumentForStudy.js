const functions = require('firebase-functions');
const admin = require('firebase-admin');
const fetch = require('node-fetch');
const pdfParse = require('pdf-parse');
const mammoth = require('mammoth');
const crypto = require('crypto'); // OPTIMIZATION: For cache keys
const { getTutorSettings, getTutorAIPrompt, loadTutorProviderConfig, callLLMProvider } = require('./utils/aiHandler');

// Helper: fetch URL into Buffer
async function fetchBuffer(url) {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`Fetch failed ${resp.status}`);
    const buf = await resp.buffer();
    return buf;
}

// Helper: basic filetype guess from extension
function guessTypeFromUrl(url, fallback) {
    try {
        const u = new URL(url);
        const pathname = u.pathname || '';
        const ext = (pathname.split('.').pop() || '').toLowerCase();
        if (['pdf', 'docx', 'txt'].includes(ext)) return ext;
        return fallback || ext || 'unknown';
    } catch (_) {
        return fallback || 'unknown';
    }
}

// Helper: chunk long text into message-sized parts
function chunkText(text, maxLen = 8000) {
    const chunks = [];
    let i = 0;
    while (i < text.length) {
        chunks.push(text.slice(i, i + maxLen));
        i += maxLen;
    }
    return chunks;
}

// REFACTOR: Switched to onCall for automatic auth handling
exports.processDocumentForStudy = functions.https.onCall(async (data, context) => {
    // Auth check
    if (!context.auth) {
        throw new functions.https.HttpsError('unauthenticated', 'The function must be called while authenticated.');
    }

    let statusRef;
    try {
        const { uid, sessionId, file_url, file_type } = data;

        // Verify user matches auth token
        if (uid !== context.auth.uid) {
            throw new functions.https.HttpsError('permission-denied', 'User ID mismatch.');
        }

        if (!uid || !sessionId || !file_url) {
            throw new functions.https.HttpsError('invalid-argument', 'uid, sessionId, file_url are required');
        }

        const db = admin.firestore();
        const sessionRef = db.collection('users').doc(uid).collection('tutor_sessions').doc(sessionId);
        const sessionSnap = await sessionRef.get();
        if (!sessionSnap.exists) {
            throw new functions.https.HttpsError('not-found', 'Session not found');
        }
        const messagesCol = sessionRef.collection('messages');

        const settings = await getTutorSettings();
        if (settings?.disable_doc_processing === true) {
            return { ok: true, text: '' };
        }

        // OPTIMIZATION: Check cache
        const cacheKey = crypto.createHash('sha256').update(file_url).digest('hex');
        const cacheRef = db.collection('doc_processing_cache').doc(cacheKey);
        const cacheDoc = await cacheRef.get();

        if (cacheDoc.exists) {
            const cached = cacheDoc.data();
            const age = Date.now() - (cached.createdAt?.toMillis() || 0);
            if (age < 7 * 24 * 60 * 60 * 1000) { // 7 days TTL
                // Use cached result
                console.log(`[processDocumentForStudy] Cache hit for ${file_url}`);

                // Add cached content as system messages if not already present
                // Note: We blindly add for now, assuming the client won't call this if already processed.
                // Or we could check if messages exist.
                const chunks = chunkText(cached.cleanedText, 7000);
                const batch = db.batch();

                chunks.forEach((chunk, idx) => {
                    const sysMsgRef = messagesCol.doc();
                    batch.set(sysMsgRef, {
                        role: 'system',
                        type: 'doc',
                        content: chunk,
                        extra: { source_url: file_url, part: idx + 1, total: chunks.length, from_cache: true },
                        createdAt: admin.firestore.FieldValue.serverTimestamp(),
                    });
                });
                await batch.commit();

                // OPTIMIZATION: Add cached study plan if available
                if (cached.studyPlan) {
                    await messagesCol.add({
                        role: 'assistant',
                        type: 'text',
                        content: cached.studyPlan,
                        createdAt: admin.firestore.FieldValue.serverTimestamp(),
                    });
                }

                await sessionRef.update({ last_updated: admin.firestore.FieldValue.serverTimestamp() });

                return { ok: true, cleanedText: cached.cleanedText, cached: true };
            }
        }

        // OPTIMIZATION: Create processing status
        const processingId = `proc_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        statusRef = sessionRef.collection('processing_status').doc(processingId);
        await statusRef.set({
            status: 'processing',
            type: 'doc',
            file_url: file_url,
            started_at: admin.firestore.FieldValue.serverTimestamp()
        });

        // Download and extract text
        const buffer = await fetchBuffer(file_url);
        const type = file_type || guessTypeFromUrl(file_url, 'pdf');
        let rawText = '';

        if (type === 'pdf') {
            const data = await pdfParse(buffer);
            rawText = data.text || '';
        } else if (type === 'docx') {
            const result = await mammoth.extractRawText({ buffer });
            rawText = result.value || '';
        } else {
            // txt or unknown
            rawText = buffer.toString('utf-8');
        }

        // Clean text via LLM (optional, or just truncate/clean basic)
        const cleanedText = rawText.replace(/\s+/g, ' ').trim();

        // Save chunks to Firestore
        const chunks = chunkText(cleanedText, 7000);
        const batch = db.batch();
        chunks.forEach((chunk, idx) => {
            const sysMsgRef = messagesCol.doc();
            batch.set(sysMsgRef, {
                role: 'system',
                type: 'doc',
                content: chunk,
                extra: { source_url: file_url, part: idx + 1, total: chunks.length },
                createdAt: admin.firestore.FieldValue.serverTimestamp(),
            });
        });
        await batch.commit();

        // OPTIMIZATION: Generate Study Plan
        let studyPlan = '';
        try {
            const modelCfg = await loadTutorProviderConfig();
            const planPrompt = `You are an expert AI Tutor. The user has just uploaded a study document. 
      Analyze the following content and provide:
      1. A brief 2-sentence summary of the key concepts.
      2. 3 suggested study topics or questions to start the session.
      
      Keep the tone encouraging and helpful.
      
      Content:
      ${cleanedText.substring(0, 10000)}... (truncated)`; // Truncate to avoid huge context

            studyPlan = await callLLMProvider(modelCfg, planPrompt);

            if (studyPlan) {
                await messagesCol.add({
                    role: 'assistant',
                    type: 'text',
                    content: studyPlan,
                    createdAt: admin.firestore.FieldValue.serverTimestamp(),
                });
            }
        } catch (e) {
            console.error('Study plan generation failed:', e);
            // Non-critical, continue
        }

        await sessionRef.update({ last_updated: admin.firestore.FieldValue.serverTimestamp() });

        // OPTIMIZATION: Update status to complete
        await statusRef.update({
            status: 'complete',
            completed_at: admin.firestore.FieldValue.serverTimestamp()
        });

        // OPTIMIZATION: Save to cache
        await cacheRef.set({
            cleanedText,
            fileUrl: file_url,
            type,
            studyPlan, // OPTIMIZATION: Cache the study plan
            createdAt: admin.firestore.FieldValue.serverTimestamp()
        });

        return { ok: true, textLen: cleanedText.length };
    } catch (e) {
        console.error('processDocumentForStudy error:', e);

        // OPTIMIZATION: Update status to error
        if (statusRef) {
            try {
                await statusRef.update({
                    status: 'error',
                    error_message: e.message || 'Internal error during processing',
                    completed_at: admin.firestore.FieldValue.serverTimestamp()
                });
            } catch (updateError) {
                console.error('Failed to update processing status to error:', updateError);
            }
        }

        throw new functions.https.HttpsError('internal', e.message || 'Internal error');
    }
});