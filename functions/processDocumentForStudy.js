const functions = require('firebase-functions');
const admin = require('firebase-admin');
const fetch = require('node-fetch');
const pdfParse = require('pdf-parse');
const mammoth = require('mammoth');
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

exports.processDocumentForStudy = functions.https.onRequest(async (req, res) => {
  try {
    const data = req.body || {};
    const { uid, sessionId, file_url, file_type } = data;
    if (!uid || !sessionId || !file_url) {
      return res.status(400).json({ error: 'uid, sessionId, file_url are required' });
    }

    const db = admin.firestore();
    const sessionRef = db.collection('users').doc(uid).collection('tutor_sessions').doc(sessionId);
    const sessionSnap = await sessionRef.get();
    if (!sessionSnap.exists) return res.status(404).json({ error: 'Session not found' });
    const messagesCol = sessionRef.collection('messages');

    const settings = await getTutorSettings();
    if (settings?.disable_doc_processing === true) {
      return res.status(200).json({ ok: true, text: '' });
    }

    // Detect type and extract raw text
    const type = guessTypeFromUrl(file_url, (file_type || '').toLowerCase());
    let rawText = '';
    if (type === 'pdf') {
      const buf = await fetchBuffer(file_url);
      const parsed = await pdfParse(buf);
      rawText = (parsed.text || '').trim();
    } else if (type === 'docx') {
      const buf = await fetchBuffer(file_url);
      const result = await mammoth.extractRawText({ buffer: buf });
      rawText = (result.value || '').trim();
    } else if (type === 'txt') {
      const resp = await fetch(file_url);
      if (!resp.ok) throw new Error(`Fetch text failed ${resp.status}`);
      rawText = (await resp.text()).trim();
    } else {
      // Unknown file type; store a system note indicating unsupported
      await messagesCol.add({
        role: 'system',
        type: 'doc',
        content: `I couldn't process this file type automatically (${type}). Please upload PDF, DOCX, or TXT.`,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      await sessionRef.update({ last_updated: admin.firestore.FieldValue.serverTimestamp() });
      return res.status(200).json({ ok: true, text: '' });
    }

    if (!rawText || rawText.length < 10) {
      await messagesCol.add({
        role: 'system',
        type: 'doc',
        content: 'The uploaded document appears empty or unreadable.',
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      await sessionRef.update({ last_updated: admin.firestore.FieldValue.serverTimestamp() });
      return res.status(200).json({ ok: true, text: '' });
    }

    // Clean/normalize via LLM using app_config prompt
    const modelCfg = await loadTutorProviderConfig();
    let cleanerPrompt;
    try {
      cleanerPrompt = await getTutorAIPrompt('doc_cleaner_prompt');
    } catch (_) {
      // Fallback to OCR cleaner if specific doc prompt is not configured
      try { cleanerPrompt = await getTutorAIPrompt('ocr_cleaner_prompt'); } catch (_) {}
    }
    let cleanedText = rawText;
    try {
      if (cleanerPrompt?.content) {
        const combined = `${cleanerPrompt.content}\n\n${rawText}`;
        cleanedText = await callLLMProvider(modelCfg, combined);
      }
    } catch (e) {
      await db.collection('ai_logs').add({ function: 'processDocumentForStudy', step: 'LLM-clean', error: e.message, timestamp: new Date().toISOString() });
    }

    // Chunk if too long and append system messages
    const chunks = chunkText(cleanedText, 7000);
    for (let idx = 0; idx < chunks.length; idx++) {
      const sysMsg = {
        role: 'system',
        type: 'doc',
        content: chunks[idx],
        extra: { source_url: file_url, file_type: type, chunk_index: idx, chunk_count: chunks.length },
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      };
      await messagesCol.add(sysMsg);
    }
    await sessionRef.update({ last_updated: admin.firestore.FieldValue.serverTimestamp() });

    return res.status(200).json({ ok: true, text: cleanedText, chunks: chunks.length });
  } catch (e) {
    console.error('processDocumentForStudy error:', e);
    return res.status(500).json({ error: e.message || 'Internal error' });
  }
});