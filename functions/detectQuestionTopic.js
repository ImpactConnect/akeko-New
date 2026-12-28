/**
 * Detect Question Topic - Cloud Function
 * Uses unified Exam Prep AI config + Server Vault (supports Gemini, OpenAI, OpenRouter, etc.)
 * and Admin-configurable `exam_prep` `topic_detection` prompt.
 */
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const { callLLMGeneric } = require("./utils/aiHandler");
const { loadDomainAiConfig, getDomainPrompt } = require("./utils/unifiedAiRouter");
const { buildMultimodalUserMessage } = require("./utils/examContextBuilder");

const OPENAI_API_KEY = defineSecret("OPENAI_API_KEY");
const GEMINI_API_KEY = defineSecret("GEMINI_API_KEY");

const DEFAULT_TOPIC_PROMPT = `You are an expert educator. Your task is to identify the specific topic or concept being tested in a question.

Rules:
- Return ONLY the topic name, nothing else
- Be specific (e.g., "Simultaneous Equations" not just "Algebra")
- Use proper capitalization
- If multiple topics, pick the primary one
- Keep it concise (2-4 words maximum)`;

exports.detectQuestionTopic = onCall(
  {
    region: "us-central1",
    secrets: [OPENAI_API_KEY, GEMINI_API_KEY],
    timeoutSeconds: 45,
    invoker: "public",
  },
  async (request) => {
    if (!request.auth || !request.auth.uid) {
      throw new HttpsError("unauthenticated", "Authentication required");
    }

    const { question, subject, options, imageUrl } = request.data || {};
    if (!question) {
      throw new HttpsError("invalid-argument", "question is required");
    }

    try {
      const [examCfg, customPrompt] = await Promise.all([
        loadDomainAiConfig("exam_prep"),
        getDomainPrompt("exam_prep", "topic_detection").catch(() => ""),
      ]);

      const systemPrompt =
        customPrompt && String(customPrompt).trim().length > 10
          ? String(customPrompt).trim()
          : DEFAULT_TOPIC_PROMPT;

      let userPrompt = `Subject: ${subject || "General"}\n\nQuestion: ${question}`;
      if (Array.isArray(options) && options.length) {
        userPrompt += `\n\nOptions:\n${options.join("\n")}`;
      }
      if (imageUrl) {
        userPrompt += `\n\nNOTE: This question includes a diagram/image. Please analyze it to identify the topic.`;
      }

      const userMsg = imageUrl
        ? buildMultimodalUserMessage(userPrompt, [imageUrl])
        : { role: "user", content: userPrompt };

      const rawTopic = await callLLMGeneric(
        {
          providerId: examCfg.providerId,
          apiKey: examCfg.apiKey,
          apiBase: examCfg.apiBase,
          model: examCfg.model || "gemini-2.5-flash",
          temperature: 0.2,
          maxTokens: 60,
          extraHeaders: examCfg.extraHeaders,
        },
        [
          { role: "system", content: systemPrompt },
          userMsg,
        ]
      );

      const topic =
        String(rawTopic || "")
          .replace(/^["'`]+|["'`]+$/g, "")
          .split("\n")[0]
          .trim() || "General Concepts";

      return { topic, success: true };
    } catch (error) {
      console.error("[detectQuestionTopic] Error:", error);
      return {
        topic: subject ? `${subject} Concepts` : "General Concepts",
        success: false,
        fallback: true,
      };
    }
  }
);
