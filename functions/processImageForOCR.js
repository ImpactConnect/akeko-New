const { onRequest } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');
const { callLLMProvider, loadTutorProviderConfig } = require('./utils/aiHandler');

exports.processImageForOCR = onRequest({ cors: true, invoker: 'public', timeoutSeconds: 300 }, async (req, res) => {
  // Allow CORS
  if (req.method === 'OPTIONS') {
    res.set('Access-Control-Allow-Origin', '*');
    res.set('Access-Control-Allow-Methods', 'POST');
    res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.status(204).send('');
    return;
  }

  try {
    const { uid, sessionId, image_url } = req.body;

    if (!uid) {
      res.status(400).send({ error: 'Missing uid' });
      return;
    }
    if (!image_url) {
      res.status(400).send({ error: 'Missing image_url' });
      return;
    }

    console.log(`[OCR] Request for uid=${uid} session=${sessionId} url=${image_url}`);

    // Verify session ownership if sessionId is provided
    let sessionRef;
    if (sessionId) {
      sessionRef = admin
        .firestore()
        .collection('users')
        .doc(uid)
        .collection('tutor_sessions')
        .doc(sessionId);

      const sessionDoc = await sessionRef.get();
      if (!sessionDoc.exists) {
        res.status(404).send({ error: 'Session not found' });
        return;
      }
    }

    // Call LLM
    const prompt = `
    Analyze this image for a student.
    Extract all readable text from the image accurately.
    If it contains diagrams or math, describe them in detail.
    Format your response as a clean study note.
    RETURN ONLY THE EXTRACTED AND DESCRIBED CONTENT.
    `;

    // Load provider config from Firestore/environment (has API keys)
    const modelCfg = await loadTutorProviderConfig();
    console.log(`[OCR] Using provider: ${modelCfg.provider || 'default'}`);

    // System prompt for image analysis
    const systemPrompt = "You are an expert AI vision assistant. Analyze the image provided accurately.";

    const result = await callLLMProvider(
      modelCfg,
      [
        { role: 'system', content: systemPrompt },
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: image_url } }
          ]
        }
      ]
    );

    // callLLMProvider returns the text directly (not an object)
    const cleanedText = result || '[No content analyzed from image]';
    console.log(`[OCR] Extraction complete. Length: ${cleanedText.length}`);
    console.log(`[OCR] First 200 chars: ${cleanedText.substring(0, 200)}`);

    // Update session metadata (but do NOT save a message - let Flutter handle display)
    if (sessionId && sessionRef) {
      try {
        // Update session metadata only - do NOT add a message (Flutter will handle it)
        await sessionRef.update({
          last_updated: admin.firestore.FieldValue.serverTimestamp(),
          file_name: 'Image Analysis',
          processing_status: 'complete',
          image_analysis_text: cleanedText // Store for reference if needed
        });
      } catch (dbError) {
        console.error('[OCR] Failed to update session:', dbError);
        // Do not fail the request, just log
      }
    }

    res.status(200).send({ cleanedText });

  } catch (error) {
    console.error('[OCR] Error:', error);
    res.status(500).send({ error: error.message });
  }
});