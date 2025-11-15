const functions = require('firebase-functions');
const admin = require('firebase-admin');
const { getTutorSettings, getTutorAIPrompt, loadTutorProviderConfig, callLLMProvider, visionExtractText } = require('./utils/aiHandler');

exports.processImageForOCR = functions.https.onRequest(async (req, res) => {
  try {
    const data = req.body || {};
    const { uid, sessionId, image_url } = data;
    if (!uid || !sessionId || !image_url) {
      return res.status(400).json({ error: 'uid, sessionId, image_url are required' });
    }

    const db = admin.firestore();
    const sessionRef = db.collection('users').doc(uid).collection('tutor_sessions').doc(sessionId);
    const sessionSnap = await sessionRef.get();
    if (!sessionSnap.exists) return res.status(404).json({ error: 'Session not found' });
    const session = sessionSnap.data() || {};
    const messagesCol = sessionRef.collection('messages');

    const settings = await getTutorSettings();
    if (!(settings?.enable_ocr || settings?.ocr?.enabled)) return res.status(200).json({ ok: true, cleanedText: '' });

    // Extract raw text via Vision API
    const modelCfg = await loadTutorProviderConfig();
    const OCR_KEY = process.env.GOOGLE_VISION_API_KEY || process.env.GOOGLE_VISION_API_KEY;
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
    await sessionRef.update({ last_updated: admin.firestore.FieldValue.serverTimestamp() });
    return res.status(200).json({ ok: true, cleanedText });
  } catch (e) {
    console.error('processImageForOCR error:', e);
    return res.status(500).json({ error: e.message || 'Internal error' });
  }
});