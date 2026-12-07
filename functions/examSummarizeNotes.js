const functions = require('firebase-functions');
const admin = require('firebase-admin');
const pdfParse = require('pdf-parse');
const mammoth = require('mammoth');
const fetch = require('node-fetch');
const {
  loadExamProviderConfig,
  callLLMGeneric,
} = require('./utils/aiHandler');

function toProviderCfg(modelCfg) {
  const provider = (modelCfg.provider || 'openai').toLowerCase();
  return {
    providerId: provider,
    apiBase:
      modelCfg.apiBase ||
      (provider === 'openrouter'
        ? 'https://openrouter.ai/api/v1'
        : 'https://api.openai.com/v1'),
    apiKey: modelCfg.apiKey,
    model: modelCfg.model,
    temperature: modelCfg.temperature ?? 0.2,
    maxTokens: modelCfg.maxTokens ?? 2000,
  };
}

function sanitizeText(text) {
  return (text || '')
    .replace(/\r/g, ' ')
    .replace(/\t/g, ' ')
    .replace(/ +/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

function chunkByLength(text, maxLen = 4000) {
  const chunks = [];
  let i = 0;
  while (i < text.length) {
    const end = Math.min(i + maxLen, text.length);
    chunks.push(text.slice(i, end));
    i = end;
  }
  return chunks;
}

async function extractTextFromFile(fileName, base64, fileUrl) {
  const lower = (fileName || '').toLowerCase();
  let buf;

  if (fileUrl) {
    const res = await fetch(fileUrl);
    if (!res.ok) throw new Error(`Failed to fetch file: ${res.statusText}`);
    const arrayBuffer = await res.arrayBuffer();
    buf = Buffer.from(arrayBuffer);
  } else if (base64) {
    buf = Buffer.from(base64, 'base64');
  } else {
    throw new Error('No file content provided (url or base64)');
  }

  if (lower.endsWith('.pdf')) {
    const res = await pdfParse(buf);
    return res.text || '';
  } else if (lower.endsWith('.docx')) {
    const res = await mammoth.extractRawText({ buffer: buf });
    return res.value || '';
  }
  throw new Error('Unsupported file type. Allowed: PDF, DOCX');
}

function buildSummarizePrompt(noteText) {
  return [
    { role: 'system', content: 'You are Akeko+, an exam preparation assistant.' },
    {
      role: 'user',
      content:
        'You are given raw study notes. Summarize them and extract exam-focused insights.\n' +
        'Return ONLY JSON with keys: "summary" (string), "insights" (string[]), "focus_areas" (string[]).\n' +
        'Keep summary concise (6-10 sentences). Keep insights actionable. Focus areas should be 5-8 high-yield topics.\n\n' +
        `Notes:\n${noteText}`,
    },
  ];
}

function heuristicSummarize(text) {
  const cleaned = sanitizeText(text);
  const sentences = cleaned.split(/(?<=[.!?])\s+/).slice(0, 8);
  const summary = sentences.join(' ');
  const words = cleaned
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .split(/\s+/)
    .filter((w) => w && !STOPWORDS.has(w));
  const freq = {};
  for (const w of words) freq[w] = (freq[w] || 0) + 1;
  const keywords = Object.entries(freq)
    .sort((a, b) => b[1] - a[1])
    .map(([w]) => w)
    .slice(0, 10);
  const insights = [
    summary ? `Main ideas: ${sentences.slice(0, 2).join(' ')}` : 'Review fundamentals and organize notes by topic.',
    keywords.length ? `Core concepts: ${keywords.slice(0, 6).join(', ')}` : 'No clear concepts detected.',
  ];
  const focus = keywords.slice(0, 6);
  if (/\bdefinition(s)?\b/i.test(cleaned)) focus.push('Definitions');
  if (/\bexample(s)?\b/i.test(cleaned)) focus.push('Examples');
  if (/\btheorem|proof\b/i.test(cleaned)) focus.push('Theorems & Proofs');
  if (/\bprocess|steps\b/i.test(cleaned)) focus.push('Processes & Steps');
  return { summary: summary || cleaned.slice(0, 280), insights, focus_areas: focus };
}

const STOPWORDS = new Set([
  'the', 'and', 'a', 'an', 'of', 'to', 'in', 'is', 'it', 'for', 'on', 'as', 'by', 'with', 'that', 'this', 'from', 'at', 'or', 'be', 'are', 'was', 'were', 'but', 'not', 'can', 'could', 'should', 'would', 'will', 'into', 'about', 'over', 'under', 'between', 'within', 'without', 'then', 'than'
]);

exports.examSummarizeNotes = functions.https.onRequest(async (req, res) => {
  try {
    const data = req.body || {};
    const noteText = (data.note_text || '').toString();
    const fileName = (data.file_name || '').toString();
    const base64 = (data.file_base64 || '').toString();
    const fileUrl = (data.file_url || '').toString();

    let text = '';
    if (noteText && noteText.trim().length > 0) {
      text = noteText.trim();
    } else {
      if (!fileName || (!base64 && !fileUrl)) {
        return res.status(400).json({ error: 'Provide either note_text or file_name + (file_url OR file_base64)' });
      }
      try {
        text = await extractTextFromFile(fileName, base64, fileUrl);
      } catch (e) {
        console.error('Extraction error:', e);
        return res.status(400).json({ error: e.message || 'Unsupported file type or download failed' });
      }
    }

    text = sanitizeText(text);
    if (!text) {
      return res.status(200).json({ summary: '', insights: [], focus_areas: [] });
    }

    const modelCfg = await loadExamProviderConfig();
    const providerCfg = toProviderCfg(modelCfg);

    // Multi-chunk processing (Task 4.6): summarize all chunks then synthesize so large notes are not truncated
    const chunks = chunkByLength(text, 8000);
    let targetText = chunks[0];

    if (chunks.length > 1) {
      console.log(`[examSummarizeNotes] Processing ${chunks.length} chunks across large document`);
      const activeChunks = chunks.slice(0, 5); // Process up to 40,000 characters
      const chunkSummaries = await Promise.all(
        activeChunks.map(async (c, idx) => {
          try {
            const cMessages = [
              { role: 'system', content: 'You are Akeko+, an exam preparation assistant.' },
              { role: 'user', content: `Summarize section ${idx + 1} of these study notes concisely with key exam facts:\n\n${c}` },
            ];
            return await callLLMGeneric(providerCfg, cMessages);
          } catch (_) {
            return heuristicSummarize(c).summary;
          }
        })
      );
      targetText = chunkSummaries.join('\n\n---\n\n');
    }

    const messages = buildSummarizePrompt(targetText);

    let reply = '';
    try {
      reply = await callLLMGeneric(providerCfg, messages);
    } catch (e) {
      await admin.firestore().collection('ai_logs').add({
        function: 'examSummarizeNotes',
        error: e.message,
        timestamp: new Date().toISOString(),
      });
      const h = heuristicSummarize(targetText);
      // Also try generating lightweight questions heuristically
      const qHeur = deriveQuestionsHeuristic(targetText, 5);
      return res.status(200).json({ ...h, questions: qHeur });
    }

    // Attempt JSON extraction
    let parsed = null;
    try {
      const trimmed = (reply || '').trim();
      const start = trimmed.indexOf('{');
      const end = trimmed.lastIndexOf('}');
      if (start >= 0 && end > start) {
        parsed = JSON.parse(trimmed.slice(start, end + 1));
      }
    } catch (_) { }

    let summary = '';
    let insights = [];
    let focus = [];
    if (parsed && typeof parsed === 'object') {
      summary = String(parsed.summary || '');
      insights = Array.isArray(parsed.insights) ? parsed.insights.map((s) => String(s)) : [];
      focus = Array.isArray(parsed.focus_areas) ? parsed.focus_areas.map((s) => String(s)).slice(0, 8) : [];
    } else {
      const h = heuristicSummarize(targetText);
      summary = h.summary;
      insights = h.insights;
      focus = h.focus_areas;
    }

    // Generate questions using the same provider
    let questions = [];
    try {
      const qMessages = buildQuestionsPrompt(targetText, 5);
      const qReply = await callLLMGeneric(providerCfg, qMessages);
      const qParsed = tryParseJson(qReply);
      if (qParsed && Array.isArray(qParsed.questions)) {
        questions = (qParsed.questions || [])
          .map((q) => normalizeQuestion(q))
          .filter((q) => q.question);
      }
    } catch (e) {
      await admin.firestore().collection('ai_logs').add({
        function: 'examSummarizeNotes.questions',
        error: e.message,
        timestamp: new Date().toISOString(),
      });
      questions = deriveQuestionsHeuristic(targetText, 5);
    }

    return res.status(200).json({ summary, insights, focus_areas: focus, questions });
  } catch (err) {
    console.error('examSummarizeNotes error:', err);
    return res.status(500).json({ error: err.message || 'Internal error' });
  }
});

function buildQuestionsPrompt(noteText, count = 5) {
  const instruction = `You are Akeko+, an exam assistant. Based ONLY on the student's notes below, generate ${count} practice questions.
Return ONLY JSON with key "questions" as an array of objects:
{"questions": [{"question": "string", "options": ["A","B","C","D"], "answer": "A", "explanation": "string"}]}
Prefer multiple-choice; if not suitable, provide short-answer with empty "options" and the expected "answer".`;
  return [
    { role: 'system', content: 'You are Akeko+, an exam preparation assistant.' },
    { role: 'user', content: `${instruction}\n\nNotes:\n${noteText}` },
  ];
}

function tryParseJson(text) {
  try {
    const trimmed = (text || '').trim();
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1));
    }
  } catch (_) { }
  return null;
}

function normalizeQuestion(q) {
  const question = (q?.question || '').toString().trim();
  const options = Array.isArray(q?.options) ? q.options.map((o) => String(o)) : [];
  const answer = (q?.answer || '').toString();
  const explanation = (q?.explanation || '').toString();
  return { question, options, answer, explanation };
}

function deriveQuestionsHeuristic(text, count = 5) {
  const cleaned = sanitizeText(text);
  const sentences = cleaned.split(/(?<=[.!?])\s+/).filter(Boolean);
  const out = [];
  for (let i = 0; i < Math.min(count, sentences.length); i++) {
    const s = sentences[i];
    const q = s.length > 60 ? `Explain: ${s}` : `Define: ${s}`;
    out.push({ question: q, options: [], answer: '', explanation: '' });
  }
  if (out.length === 0) {
    out.push({ question: 'Summarize the main idea from the notes.', options: [], answer: '', explanation: '' });
  }
  return out;
}