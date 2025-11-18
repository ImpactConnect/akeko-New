const functions = require('firebase-functions');
const admin = require('firebase-admin');
const {
  loadExamProviderConfig,
  getExamPrompt,
  fillTemplateLoose,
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
    temperature: modelCfg.temperature ?? 0.4,
    maxTokens: modelCfg.maxTokens ?? 2500,
  };
}

function tryParseJsonFromText(text) {
  try {
    const trimmed = (text || '').trim();
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      const jsonStr = trimmed.slice(start, end + 1);
      return JSON.parse(jsonStr);
    }
  } catch (_) {}
  return null;
}

exports.examGenerateQuestions = functions.https.onRequest(async (req, res) => {
  try {
    const data = req.body || {};
    const course = (data.course || '').toString();
    const topics = (data.topics || '').toString();
    const count = Number(data.question_count || 0);
    const type = (data.question_type || 'MCQ').toString();

    if (!course || !topics) {
      return res
        .status(400)
        .json({ error: 'course and topics are required' });
    }

    const modelCfg = await loadExamProviderConfig();
    const providerCfg = toProviderCfg(modelCfg);

    // Load prompt; fallback to inline if missing
    let promptDoc;
    try {
      promptDoc = await getExamPrompt('focus_questions');
    } catch (_) {
      promptDoc = {
        id: 'focus_questions',
        content:
          'You are Akeko+, an exam prep assistant. Given a course "{{course}}" and topics "{{topics}}", 1) suggest 5-8 concise focus areas students should prioritize, then 2) generate {{question_count}} practice questions of type {{question_type}} based strictly on these topics. Return ONLY valid JSON: {"focus_areas": string[], "questions": [{"question": string, "options": string[] | null, "correct_option": string | null}]}. Keep options between 3-5 when type is MCQ; when Theory, set options=null and correct_option=null.'
      };
    }

    const filled = fillTemplateLoose(promptDoc.content || '', {
      course,
      topics,
      question_count: String(count),
      question_type: type,
    });

    const messages = [
      { role: 'system', content: 'You are Akeko+, an exam preparation assistant.' },
      { role: 'user', content: filled },
    ];

    let reply = '';
    try {
      reply = await callLLMGeneric(providerCfg, messages);
    } catch (e) {
      await admin
        .firestore()
        .collection('ai_logs')
        .add({
          function: 'examGenerateQuestions',
          error: e.message,
          timestamp: new Date().toISOString(),
        });
      // Provide graceful fallback with derived focus and no questions
      const derivedFocus = topics
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .map((t) => `Focus: ${t} fundamentals`);
      return res.status(200).json({ focus_areas: derivedFocus, questions: [] });
    }

    const parsed = tryParseJsonFromText(reply);
    if (parsed && typeof parsed === 'object') {
      // Normalize structure
      const focusAreas = Array.isArray(parsed.focus_areas)
        ? parsed.focus_areas.map((s) => String(s))
        : [];
      const questions = Array.isArray(parsed.questions)
        ? parsed.questions.map((q) => ({
            question: String(q.question || ''),
            options: q.options == null
              ? null
              : Array.isArray(q.options)
                ? q.options.map((o) => String(o))
                : null,
            correct_option:
              q.correct_option == null ? null : String(q.correct_option),
          }))
        : [];
      return res.status(200).json({ focus_areas: focusAreas, questions });
    }

    // If not JSON, return text as a single explanation and no questions
    return res.status(200).json({ focus_areas: [], questions: [] });
  } catch (err) {
    console.error('examGenerateQuestions error:', err);
    return res.status(500).json({ error: err.message || 'Internal error' });
  }
});