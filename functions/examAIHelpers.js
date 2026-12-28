/**
 * Exam AI Helpers - Callable functions for hints and evaluation
 * Uses loadExamProviderConfig / callLLMGeneric and loads prompts from Firestore
 */
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const admin = require("firebase-admin");
const OpenAI = require("openai");
const {
    loadExamProviderConfig,
    callLLMGeneric,
} = require("./utils/aiHandler");
const { tryParseJsonFromText, toProviderCfg } = require("./utils/examHelpers");
const {
    stripOptionPrefix,
    resolveOptionalAnswerKey,
} = require("./utils/questionIngestNormalizer");
const { formatQuestionContextBlock } = require("./utils/examContextBuilder");

const openaiApiKey = defineSecret("OPENAI_API_KEY");

// Helper to load prompt from Firestore
async function getPrompt(promptId) {
    try {
        const doc = await admin.firestore().doc(`exam_prep/system_prompts/items/${promptId}`).get();
        if (doc.exists) {
            const d = doc.data() || {};
            return d.template || d.content || null;
        }
    } catch (e) {
        console.warn(`[getPrompt] Failed to load ${promptId}:`, e.message);
    }
    return null;
}

// Simple template filler
function fillTemplate(template, vars) {
    let filled = template;
    for (const [key, value] of Object.entries(vars)) {
        filled = filled.replaceAll(`{{${key}}}`, value ?? '');
    }
    return filled;
}

/**
 * Get a hint for an exam question without revealing the answer
 */
exports.examHint = onCall(
    {
        region: "us-central1",
        secrets: [openaiApiKey],
        timeoutSeconds: 60,
    },
    async (request) => {
        if (!request.auth) {
            throw new HttpsError("unauthenticated", "User must be logged in to use exam AI features.");
        }

        const {
            question,
            options,
            subject,
            passage,
            instruction,
            imageUrl,
            precedingChain,
            questionNumber,
            stimulusType,
            stimulusTitle,
        } = request.data || {};

        if (!question) {
            throw new HttpsError("invalid-argument", "question is required");
        }

        const contextBlock = formatQuestionContextBlock({
            passage,
            instruction,
            mediaUrl: imageUrl,
            precedingChain,
            questionNumber,
            stimulusType,
            stimulusTitle,
        });

        // Try to load prompt from Firestore
        let firestorePrompt = await getPrompt("question_hint");
        let systemPrompt = "You are Akeko+, a helpful exam tutor. Give hints grounded in any attached diagram, table, passage, or chained context WITHOUT revealing the answer directly. Be concise.";
        let userPrompt = "";
        const formattedOptions = Array.isArray(options) && options.length > 0
            ? options.map((o, i) => `${String.fromCharCode(65 + i)}. ${stripOptionPrefix(o)}`).join("\n")
            : "(No options provided)";

        if (firestorePrompt) {
            userPrompt = fillTemplate(firestorePrompt, {
                subject: subject || "exam",
                question: contextBlock ? `${contextBlock}\n\nQuestion: ${question}` : question,
                options: formattedOptions,
                passage: passage || "",
            });
        } else {
            // Fallback to hardcoded prompt
            userPrompt = `Give a concise hint for this ${subject || "exam"} question WITHOUT revealing the answer.\n\n`;
            if (contextBlock) userPrompt += `${contextBlock}\n\n`;
            userPrompt += `Question: ${question}`;
            if (options?.length) userPrompt += `\n\nOptions:\n${formattedOptions}`;
            userPrompt += `\n\nProvide a helpful hint in 2-3 sentences that guides the student toward the answer without directly stating it.`;
        }

        // FORCE plain text instruction
        userPrompt += `\n\nIMPORTANT: Provide the response in PLAIN TEXT. Do NOT use JSON format. Use LaTeX with $ delimiters for math.`;

        if (imageUrl) {
            userPrompt += `\n\nNOTE: This question includes a diagram/image. Please analyze the image and incorporate relevant visual elements into your hint.`;
        }

        console.log("[examHint] systemPrompt:", systemPrompt);
        console.log("[examHint] userPrompt:", userPrompt);
        console.log("[examHint] imageUrl:", imageUrl || "none");

        try {
            const messages = [
                { role: "system", content: systemPrompt },
            ];

            if (imageUrl) {
                messages.push({
                    role: "user",
                    content: [
                        { type: "text", text: userPrompt },
                        { type: "image_url", image_url: { url: imageUrl, detail: "low" } },
                    ],
                });
            } else {
                messages.push({ role: "user", content: userPrompt });
            }

            let hint = "";
            try {
                const modelCfg = await loadExamProviderConfig();
                const providerCfg = toProviderCfg(modelCfg, { temperature: 0.7, maxTokens: 400 });
                hint = await callLLMGeneric(providerCfg, messages);
            } catch (providerErr) {
                console.warn("[examHint] Provider abstraction failed, falling back to OpenAI directly:", providerErr.message);
                const openai = new OpenAI({ apiKey: openaiApiKey.value() || process.env.OPENAI_API_KEY });
                const completion = await openai.chat.completions.create({
                    model: imageUrl ? "gpt-4o" : "gpt-4o-mini",
                    messages,
                    max_tokens: 400,
                    temperature: 0.7,
                });
                hint = completion.choices[0]?.message?.content || "";
            }

            hint = hint || "Think carefully about the key concepts in the question.";
            // Convert markdown headers (####, ###) to bold (**) for Flutter rendering
            hint = hint.replace(/^#{1,4}\s*(.+)$/gm, '**$1**');
            return { text: hint };
        } catch (error) {
            console.error("[examHint] Error:", error);
            throw new HttpsError("internal", "Failed to generate hint");
        }
    }
);

/**
 * Evaluate a student's answer and provide feedback
 */
exports.examEvaluate = onCall(
    {
        region: "us-central1",
        secrets: [openaiApiKey],
        timeoutSeconds: 60,
    },
    async (request) => {
        if (!request.auth) {
            throw new HttpsError("unauthenticated", "User must be logged in to use exam AI features.");
        }

        const {
            question,
            options,
            correctAnswer,
            studentAnswer,
            subject,
            passage,
            instruction,
            explanation,
            imageUrl,
            precedingChain,
            questionNumber,
            stimulusType,
            stimulusTitle,
        } = request.data || {};

        if (!question || !studentAnswer) {
            throw new HttpsError("invalid-argument", "question and studentAnswer are required");
        }

        const cleanOptions = Array.isArray(options)
            ? options.map((o) => stripOptionPrefix(o))
            : [];
        const isTheory = cleanOptions.length === 0;

        // Determine correctness accurately whether options are prefixed or unprefixed
        let isCorrect = null;
        if (correctAnswer && !isTheory) {
            const resolvedCorrectLetter = resolveOptionalAnswerKey(correctAnswer, cleanOptions, false);
            const resolvedStudentLetter = resolveOptionalAnswerKey(studentAnswer, cleanOptions, false);
            if (resolvedCorrectLetter && resolvedStudentLetter) {
                isCorrect = resolvedCorrectLetter === resolvedStudentLetter;
            } else {
                const normalizedStudent = stripOptionPrefix(studentAnswer).toLowerCase();
                const normalizedCorrect = stripOptionPrefix(correctAnswer).toLowerCase();
                isCorrect = Boolean(normalizedStudent && normalizedStudent === normalizedCorrect);
            }
            console.log(
                `[examEvaluate] Option resolution: correct="${correctAnswer}"->"${resolvedCorrectLetter}", student="${studentAnswer}"->"${resolvedStudentLetter}", isCorrect=${isCorrect}`
            );
        } else if (correctAnswer && isTheory) {
            const normalizedStudent = studentAnswer.toString().trim().toLowerCase();
            const normalizedCorrect = correctAnswer.toString().trim().toLowerCase();
            if (normalizedStudent === normalizedCorrect) isCorrect = true;
        }

        // If we have stored explanation and known correctness, use it without AI
        if (explanation && isCorrect !== null) {
            return {
                is_correct: isCorrect,
                isCorrect: isCorrect,
                feedback: isCorrect ? "Great job! " + explanation : "Not quite. " + explanation,
                explanation: explanation,
                improvement: isCorrect ? "" : "Review the explanation above.",
            };
        }

        const contextBlock = formatQuestionContextBlock({
            passage,
            instruction,
            mediaUrl: imageUrl,
            precedingChain,
            questionNumber,
            stimulusType,
            stimulusTitle,
        });
        const formattedOptions = cleanOptions.length > 0
            ? cleanOptions.map((o, i) => `${String.fromCharCode(65 + i)}. ${o}`).join("\n")
            : "";

        // Try to load prompt from Firestore
        let firestorePrompt = await getPrompt("answer_evaluation");
        let systemPrompt = "You are Akeko+, an authoritative exam examiner. Use ALL preceding context (attached diagrams, tables, chemical equations, passages, and chained questions) to deduce the right answer and evaluate the student's response.";
        let userPrompt = "";

        if (firestorePrompt) {
            userPrompt = fillTemplate(firestorePrompt, {
                subject: subject || "exam",
                question: contextBlock ? `${contextBlock}\n\nQuestion: ${question}` : question,
                options: formattedOptions,
                passage: passage || "",
                student_answer: studentAnswer,
                correct_option: correctAnswer || "unknown",
                correct_answer: correctAnswer || "unknown",
            });
        } else {
            userPrompt = `Evaluate this ${subject || "exam"} answer using full preceding context.\n\n`;
            if (contextBlock) userPrompt += `${contextBlock}\n\n`;
            userPrompt += `Question: ${question}`;
            if (formattedOptions) userPrompt += `\nOptions:\n${formattedOptions}`;
            userPrompt += `\n\nStudent's Answer: ${studentAnswer}`;
            if (correctAnswer) userPrompt += `\nReference Answer: ${correctAnswer}`;
        }

        if (imageUrl) {
            userPrompt += `\n\nNOTE: This question includes a diagram/image. Please analyze the image carefully when evaluating the answer.`;
        }

        userPrompt += `\n\nIMPORTANT: You MUST respond with a valid JSON object in exactly this format (no markdown code blocks, no extra text outside the JSON):
{
  "is_correct": true or false,
  "explanation": "your explanation here",
  "improvement": "actionable advice on how to improve or remember this"
}
Deduce the correct answer by reasoning through the question and all provided options — do not assume an answer key. Set "is_correct" to true only if the student's selected answer is the best/correct option. Use LaTeX with $ delimiters for math within JSON string values.`;

        console.log("[examEvaluate] systemPrompt:", systemPrompt);
        console.log("[examEvaluate] userPrompt:", userPrompt);
        console.log("[examEvaluate] imageUrl:", imageUrl || "none");

        try {
            const messages = [
                { role: "system", content: systemPrompt },
            ];

            if (imageUrl) {
                messages.push({
                    role: "user",
                    content: [
                        { type: "text", text: userPrompt },
                        { type: "image_url", image_url: { url: imageUrl, detail: "low" } },
                    ],
                });
            } else {
                messages.push({ role: "user", content: userPrompt });
            }

            let responseText = "";
            try {
                const modelCfg = await loadExamProviderConfig();
                const providerCfg = toProviderCfg(modelCfg, { temperature: 0.4, maxTokens: 500 });
                responseText = await callLLMGeneric(providerCfg, messages);
            } catch (providerErr) {
                console.warn("[examEvaluate] Provider abstraction failed, falling back to OpenAI directly:", providerErr.message);
                const openai = new OpenAI({ apiKey: openaiApiKey.value() || process.env.OPENAI_API_KEY });
                const completion = await openai.chat.completions.create({
                    model: imageUrl ? "gpt-4o" : "gpt-4o-mini",
                    messages,
                    max_tokens: 500,
                    temperature: 0.4,
                });
                responseText = completion.choices[0]?.message?.content || "";
            }

            console.log("[examEvaluate] Raw AI Response:", responseText);

            let aiDeterminedCorrectness = null;
            const responseUpper = (responseText || "").toUpperCase().trim();
            if (responseUpper.startsWith("INCORRECT:") || responseUpper.includes("\"IS_CORRECT\": FALSE") || responseUpper.includes("\"IS_CORRECT\":FALSE")) {
                aiDeterminedCorrectness = false;
            } else if (responseUpper.startsWith("CORRECT:") || responseUpper.includes("\"IS_CORRECT\": TRUE") || responseUpper.includes("\"IS_CORRECT\":TRUE")) {
                aiDeterminedCorrectness = true;
            }

            const parsed = tryParseJsonFromText(responseText);
            if (parsed) {
                const aiIsCorrect = (parsed.is_correct !== undefined ? parsed.is_correct : null)
                    ?? (parsed.isCorrect !== undefined ? parsed.isCorrect : null)
                    ?? aiDeterminedCorrectness;

                const finalIsCorrect = (aiIsCorrect !== null && aiIsCorrect !== undefined) ? aiIsCorrect : isCorrect;
                const explanationText = parsed.explanation || parsed.feedback || responseText;
                const improvementText = parsed.improvement || (finalIsCorrect ? "" : "Review the concept and attempt again.");

                return {
                    is_correct: finalIsCorrect,
                    isCorrect: finalIsCorrect,
                    feedback: explanationText,
                    explanation: explanationText,
                    improvement: improvementText,
                };
            }

            const finalIsCorrect = (aiDeterminedCorrectness !== null && aiDeterminedCorrectness !== undefined) ? aiDeterminedCorrectness : isCorrect;
            return {
                is_correct: finalIsCorrect,
                isCorrect: finalIsCorrect,
                feedback: responseText,
                explanation: responseText,
                improvement: finalIsCorrect ? "" : "Review the concept and attempt again.",
            };
        } catch (error) {
            console.error("[examEvaluate] Error:", error);
            return {
                is_correct: isCorrect,
                isCorrect: isCorrect,
                feedback: isCorrect === true ? "Correct! Well done." : isCorrect === false ? "Incorrect. Review the concept and try again." : "Unable to evaluate. Please try again.",
                explanation: isCorrect === true ? "Correct!" : "Review the concept.",
                improvement: isCorrect ? "" : "Please review the relevant study material.",
            };
        }
    }
);
