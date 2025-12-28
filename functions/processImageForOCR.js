const { onCall, HttpsError } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');
const crypto = require('crypto'); // OPTIMIZATION: For cache keys
const { getTutorSettings, getTutorAIPrompt, loadTutorProviderConfig, callLLMProvider, visionExtractText, fillTemplateLoose } = require('./utils/aiHandler');

// REFACTOR: Upgraded to Gen 2 onCall
exports.processImageForOCR = onCall({ cors: true }, async (request) => {
  // Auth check
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'The function must be called while authenticated.');
  }

  let statusRef;
  try {
    const { uid, sessionId, image_url } = request.data;
    const authUid = request.auth.uid;

    // Verify user matches auth token
    if (uid !== authUid) {
      throw new HttpsError('permission-denied', 'User ID mismatch.');
    }

    if (!uid || !sessionId || !image_url) {
      throw new HttpsError('invalid-argument', 'uid, sessionId, image_url are required');
    }

    const db = admin.firestore();
    const sessionRef = db.collection('users').doc(uid).collection('tutor_sessions').doc(sessionId);
    const sessionSnap = await sessionRef.get();
    if (!sessionSnap.exists) {
      throw new HttpsError('not-found', 'Session not found');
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

    // REFACTOR: Use Multimodal AI instead of raw OCR
    console.log(`[processImageForOCR] analyzing image via Multimodal AI: ${image_url}`);
    const modelCfg = await loadTutorProviderConfig();

    // Construct multimodal prompt
    let systemPrompt = "You are an expert AI Tutor vision assistant. Analyze the image provided.";
    try {
      // Try to load custom prompt from Firestore
      const p = await getTutorAIPrompt('image_analysis_prompt');
      if (p && p.content) systemPrompt = p.content;
    } catch (_) {
      // Fallback
      systemPrompt = `You are an expert AI Tutor vision assistant. 
      
      Analyze the image provided. 
      - If it contains text, transcribe it accurately (preserving markdown formatting where applicable).
      - If it contains math problems, transcribe the equation clearly (using LaTeX or standard notation).
      - If it contains diagrams or charts, describe them in detail so they can be explained later.
      - Ignore irrelevant background details.
      
      Return ONLY the analyzed content in clean format.`;
    }

    // Construct the multimodal message payload
    // Note: callLLMGeneric (via callLLMProvider) now supports array content for multimodal inputs
    const analysisMessages = [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Please analyze this image and extract all relevant content.' },
          { type: 'image_url', image_url: { url: image_url } }
        ]
      }
    ];

    let cleanedText = '';
    try {
      cleanedText = await callLLMProvider(modelCfg, analysisMessages);
    } catch (e) {
      console.error('[processImageForOCR] Multimodal analysis failed:', e);
      // Fallback to legacy OCR if AI fails? No, simpler to just error or return empty.
      // Or we could try visionExtractText as a backup if we kept the import. 
      // For now, let's assume the AI provider is configured correctly.
      throw new Error(`AI Analysis failed: ${e.message}`);
    }

    if (!cleanedText) cleanedText = '[No content analyzed from image]';

    // Append system message with analysis result
    const sysMsg = {
      role: 'system',
      type: 'ocr', // Keeping type 'ocr' for frontend compatibility, though it's 'ai_analysis'
      content: cleanedText,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    };
    await messagesCol.add(sysMsg);

    // NOTE: Study plan generation removed - Flutter app handles the intro message
    // The cleanedText is stored in the 'system' message above and will be used as context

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
      type: 'ai_vision',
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

    throw new HttpsError('internal', e.message || 'Internal error');
  }
});