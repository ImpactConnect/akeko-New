const functions = require('firebase-functions');
const admin = require('firebase-admin');
const crypto = require('crypto'); // OPTIMIZATION: For cache keys
const { getTutorSettings, getTutorAIPrompt, loadTutorProviderConfig, callLLMProvider, visionExtractText } = require('./utils/aiHandler');

// REFACTOR: Switched to onCall for automatic auth handling
exports.processImageForOCR = functions.https.onCall(async (data, context) => {
  // Auth check
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'The function must be called while authenticated.');
  }

  let statusRef;
  try {
    const { uid, sessionId, image_url } = data;

    // Verify user matches auth token
    if (uid !== context.auth.uid) {
      throw new functions.https.HttpsError('permission-denied', 'User ID mismatch.');
    }

    if (!uid || !sessionId || !image_url) {
      throw new functions.https.HttpsError('invalid-argument', 'uid, sessionId, image_url are required');
    }

    const db = admin.firestore();
    const sessionRef = db.collection('users').doc(uid).collection('tutor_sessions').doc(sessionId);
    const sessionSnap = await sessionRef.get();
    if (!sessionSnap.exists) {
      throw new functions.https.HttpsError('not-found', 'Session not found');
    }
    const messagesCol = sessionRef.collection('messages');

    const settings = await getTutorSettings();
    if (!(settings?.enable_ocr || settings?.ocr?.enabled)) return { ok: true, cleanedText: '' };

    // OPTIMIZATION: Check cache
    const cacheKey = crypto.createHash('sha256').update(image_url).digest('hex');
    const cacheRef = db.collection('doc_processing_cache').doc(cacheKey);
    const cacheDoc = await cacheRef.get();

    if (cacheDoc.exists) {
      const cached = cacheDoc.data();
      const age = Date.now() - (cached.createdAt?.toMillis() || 0);
      if (age < 7 * 24 * 60 * 60 * 1000) { // 7 days TTL
        // Use cached result
        console.log(`[processImageForOCR] Cache hit for ${image_url}`);

        // Add cached content as system message
        const sysMsg = {
          role: 'system',
          type: 'ocr',
          content: cached.cleanedText,
          extra: { source_url: image_url, from_cache: true },
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        };
        await messagesCol.add(sysMsg);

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
      type: 'ocr',
      image_url: image_url,
      started_at: admin.firestore.FieldValue.serverTimestamp()
    });

    // Extract raw text via Vision API
    const modelCfg = await loadTutorProviderConfig();
    const OCR_KEY = process.env.GOOGLE_VISION_API_KEY || process.env.GOOGLE_API_KEY || '';
    const extracted = await visionExtractText(image_url, OCR_KEY);

    // Clean/normalize extracted text via LLM using app_config prompt
    let cleanedText = extracted;
    try {
      const ocrPrompt = await getTutorAIPrompt('ocr_cleaner_prompt');
      const combined = `${ocrPrompt?.content || ''}\n\n${extracted}`;
      cleanedText = await callLLMProvider(modelCfg, combined);
    } catch (e) {
      await db.collection('ai_logs').add({ function: 'processImageForOCR', step: 'LLM-clean', error: e.message, timestamp: new Date().toISOString() });
    }

    // Append system message with cleaned OCR text into messages subcollection
    const sysMsg = {
      role: 'system',
      type: 'ocr',
      content: cleanedText,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    };
    await messagesCol.add(sysMsg);

    // OPTIMIZATION: Generate Study Plan
    let studyPlan = '';
    try {
      const planPrompt = `You are an expert AI Tutor. The user has just uploaded an image of study notes. 
      Analyze the following extracted text and provide:
      1. A brief 2-sentence summary of the key concepts.
      2. 3 suggested study topics or questions to start the session.
      
      Keep the tone encouraging and helpful.
      
      Content:
      ${cleanedText.substring(0, 5000)}... (truncated)`;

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
      fileUrl: image_url,
      type: 'ocr',
      studyPlan, // OPTIMIZATION: Cache the study plan
      createdAt: admin.firestore.FieldValue.serverTimestamp()
    });

    return { ok: true, cleanedText };
  } catch (e) {
    console.error('processImageForOCR error:', e);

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