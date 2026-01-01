/**
 * Detect Question Topic - Cloud Function
 * Uses OpenAI to extract the math/science topic from a question
 */
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const OpenAI = require("openai");

const openaiApiKey = defineSecret("OPENAI_API_KEY");

exports.detectQuestionTopic = onCall(
    {
        region: "us-central1",
        secrets: [openaiApiKey],
        timeoutSeconds: 30,
        invoker: "public",
    },
    async (request) => {
        const { question, subject, options } = request.data;

        if (!question) {
            throw new HttpsError("invalid-argument", "question is required");
        }

        const openai = new OpenAI({ apiKey: openaiApiKey.value() });

        const systemPrompt = `You are an expert educator. Your task is to identify the specific topic or concept being tested in a question.

Rules:
- Return ONLY the topic name, nothing else
- Be specific (e.g., "Simultaneous Equations" not just "Algebra")
- Use proper capitalization
- If multiple topics, pick the primary one
- Keep it concise (2-4 words maximum)`;

        let userPrompt = `Subject: ${subject || "General"}\n\nQuestion: ${question}`;
        if (options?.length) {
            userPrompt += `\n\nOptions:\n${options.join("\n")}`;
        }

        console.log("[detectQuestionTopic] Processing question:", question.substring(0, 100));

        try {
            const completion = await openai.chat.completions.create({
                model: "gpt-4o-mini",
                messages: [
                    { role: "system", content: systemPrompt },
                    { role: "user", content: userPrompt },
                ],
                max_tokens: 50,
                temperature: 0.3,
            });

            const topic = completion.choices[0]?.message?.content?.trim() || "General Concepts";
            console.log("[detectQuestionTopic] Detected topic:", topic);

            return {
                topic,
                success: true
            };
        } catch (error) {
            console.error("[detectQuestionTopic] Error:", error);
            // Return a fallback instead of throwing
            return {
                topic: subject ? `${subject} Concepts` : "General Concepts",
                success: false,
                fallback: true
            };
        }
    }
);
