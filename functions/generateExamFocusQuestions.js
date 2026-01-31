const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const admin = require("firebase-admin");
const {
  loadExamProviderConfig,
  getExamPrompt,
  fillTemplateLoose,
  callLLMGeneric,
} = require("./utils/aiHandler");

const openaiApiKey = defineSecret("OPENAI_API_KEY");

function toProviderCfg(modelCfg) {
  const provider = (modelCfg.provider || "openai").toLowerCase();
  const envKey = process.env.OPENAI_API_KEY;
  return {
    providerId: provider,
    apiBase:
      modelCfg.apiBase ||
      (provider === "openrouter"
        ? "https://openrouter.ai/api/v1"
        : "https://api.openai.com/v1"),
    apiKey: modelCfg.apiKey || envKey,
    model: modelCfg.model,
    temperature: modelCfg.temperature ?? 0.4,
    maxTokens: modelCfg.maxTokens ?? 2500,
  };
}

function tryParseJsonFromText(text) {
  try {
    const trimmed = (text || "").trim();
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      const jsonStr = trimmed.slice(start, end + 1);
      return JSON.parse(jsonStr);
    }
  } catch (_) { }
  return null;
}

exports.examGenerateQuestions = onCall(
  { secrets: [openaiApiKey], cors: true, timeoutSeconds: 120, invoker: 'public' }, // Force Update
  async (request) => {
    try {
      const data = request.data || {};
      const payload = data.data || data;

      const course = (payload.course || "").toString();
      const topics = (payload.topics || "").toString();
      const count = Number(payload.question_count || 0);
      const type = (payload.question_type || "MCQ").toString();

      if (!course || !topics) {
        throw new HttpsError("invalid-argument", "course and topics are required");
      }

      if (!admin.apps.length) admin.initializeApp();

      const modelCfg = await loadExamProviderConfig();
      const providerCfg = toProviderCfg(modelCfg);

      let promptDoc;
      try {
        promptDoc = await getExamPrompt("focus_questions");
      } catch (_) {
        promptDoc = {
          id: "focus_questions",
          content:
            'You are Akeko+, an exam prep assistant. Given a course "{{course}}" and topics "{{topics}}", generate {{question_count}} practice questions of type "{{question_type}}".\n\nIMPORTANT FORMAT RULES:\n- If question_type is "MCQ": Each question MUST have exactly 4 options labeled A, B, C, D. Set "correct_option" to the correct letter (e.g., "A").\n- If question_type is "Theory": Set "options" to null and "correct_option" to null.\n\nReturn ONLY valid JSON:\n{"focus_areas": ["area1", "area2"], "questions": [{"question": "...", "options": ["A. ...", "B. ...", "C. ...", "D. ..."] or null, "correct_option": "A" or null}]}',
        };
      }

      const filled = fillTemplateLoose(promptDoc.content || "", {
        course,
        topics,
        question_count: String(count),
        question_type: type,
      });

      const messages = [
        { role: "system", content: "You are Akeko+, an exam preparation assistant." },
        { role: "user", content: filled },
      ];

      let reply = "";
      try {
        reply = await callLLMGeneric(providerCfg, messages);
      } catch (e) {
        console.error("LLM Call Failed:", e);
        await admin
          .firestore()
          .collection("ai_logs")
          .add({
            function: "examGenerateQuestions",
            error: e.message,
            timestamp: new Date().toISOString(),
          });
        throw new HttpsError("internal", "AI generation failed.");
      }

      const parsed = tryParseJsonFromText(reply);
      if (parsed && typeof parsed === "object") {
        const focusAreas = Array.isArray(parsed.focus_areas)
          ? parsed.focus_areas.map((s) => String(s))
          : [];
        const questions = Array.isArray(parsed.questions)
          ? parsed.questions.map((q) => ({
            question: String(q.question || ""),
            options:
              q.options == null
                ? null
                : Array.isArray(q.options)
                  ? q.options.map((o) => String(o))
                  : null,
            correct_option:
              q.correct_option == null ? null : String(q.correct_option),
          }))
          : [];
        return { focus_areas: focusAreas, questions };
      }

      console.error("Invalid JSON response:", reply);
      throw new HttpsError("internal", "Invalid AI response format");
    } catch (err) {
      console.error("examGenerateQuestions error:", err);
      if (err instanceof HttpsError) throw err;
      throw new HttpsError("internal", err.message || "Internal error");
    }
  }
);