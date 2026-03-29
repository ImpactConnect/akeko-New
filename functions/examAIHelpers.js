/**
 * Exam AI Helpers - Callable functions for hints and evaluation
 * Uses OPENAI_API_KEY secret and loads prompts from Firestore
 */
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const admin = require("firebase-admin");
const OpenAI = require("openai");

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
        invoker: "public",
    },
    async (request) => {
        const { question, options, subject, passage, imageUrl } = request.data;

        if (!question) {
            throw new HttpsError("invalid-argument", "question is required");
        }

        const openai = new OpenAI({ apiKey: openaiApiKey.value() });

        // Try to load prompt from Firestore
        let firestorePrompt = await getPrompt("question_hint");
        let systemPrompt = "You are Akeko+, a helpful exam tutor. Give hints that guide students WITHOUT revealing the answer directly. Be concise.";
        let userPrompt = "";

        if (firestorePrompt) {
            // Use Firestore template filled with variables as the user prompt
            userPrompt = fillTemplate(firestorePrompt, {
                subject: subject || "exam",
                question: question,
                options: options?.join("\\n") || "(No options provided)",
                passage: passage || "",
            });
        } else {
            // Fallback to hardcoded prompt
            userPrompt = `Give a concise hint for this ${subject || "exam"} question WITHOUT revealing the answer.\n\n`;
            if (passage) userPrompt += `Passage:\n${passage}\n\n`;
            userPrompt += `Question: ${question}`;
            if (options?.length) userPrompt += `\n\nOptions:\n${options.join("\n")}`;
            userPrompt += `\n\nProvide a helpful hint in 2-3 sentences that guides the student toward the answer without directly stating it.`;
        }

        // FORCE plain text instruction
        userPrompt += `\n\nIMPORTANT: Provide the response in PLAIN TEXT. Do NOT use JSON format. Use LaTeX with $ delimiters for math.`;

        // If there's an image, add instruction to consider it
        if (imageUrl) {
            userPrompt += `\n\nNOTE: This question includes a diagram/image. Please analyze the image and incorporate relevant visual elements into your hint.`;
        }

        console.log("[examHint] systemPrompt:", systemPrompt);
        console.log("[examHint] userPrompt:", userPrompt);
        console.log("[examHint] imageUrl:", imageUrl || "none");

        try {
            // Build messages array - use vision if image is present
            const messages = [
                { role: "system", content: systemPrompt },
            ];

            if (imageUrl) {
                // Use vision-capable message format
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

            const completion = await openai.chat.completions.create({
                model: imageUrl ? "gpt-4o" : "gpt-4o-mini", // Use gpt-4o for vision
                messages: messages,
                max_tokens: 400,
                temperature: 0.7,
            });

            let hint = completion.choices[0]?.message?.content || "Think carefully about the key concepts in the question.";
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
        invoker: "public",
    },
    async (request) => {
        const { question, options, correctAnswer, studentAnswer, subject, passage, explanation, imageUrl } = request.data;

        if (!question || !studentAnswer) {
            throw new HttpsError("invalid-argument", "question and studentAnswer are required");
        }

        // Determine correctness from stored answer if available
        let isCorrect = null;
        if (correctAnswer) {
            // Normalize for comparison
            const normalizedStudent = studentAnswer.toString().trim().toLowerCase();
            const normalizedCorrect = correctAnswer.toString().trim().toLowerCase();

            // Handle multiple comparison scenarios:
            // 1. Exact match: "B" === "B"
            // 2. Student starts with correct + separator: "b. predictive analysis", "b) answer", "b answer"
            // 3. Extract first letter/word before any separator: "B. Text", "B) Text", "B Text" -> "B"
            const studentFirstPart = normalizedStudent.split(/[.)\s]/)[0]; // Get first part before ., ), or space

            isCorrect = normalizedStudent === normalizedCorrect ||
                normalizedStudent.startsWith(normalizedCorrect + ".") ||
                normalizedStudent.startsWith(normalizedCorrect + ")") ||
                normalizedStudent.startsWith(normalizedCorrect + " ") ||
                studentFirstPart === normalizedCorrect;

            console.log(`[examEvaluate] Comparison: correct="${normalizedCorrect}", student="${normalizedStudent}", firstPart="${studentFirstPart}", isCorrect=${isCorrect}`);
        }

        // If we have stored explanation and known correctness, use it without AI
        if (explanation && isCorrect !== null) {
            return {
                isCorrect,
                feedback: isCorrect ? "Great job! " + explanation : "Not quite. " + explanation,
                explanation: explanation,
            };
        }

        const openai = new OpenAI({ apiKey: openaiApiKey.value() });

        // Try to load prompt from Firestore
        let firestorePrompt = await getPrompt("answer_evaluation");
        let systemPrompt = "You are Akeko+, a helpful exam tutor. Evaluate answers and provide clear, educational feedback.";
        let userPrompt = "";

        if (firestorePrompt) {
            userPrompt = fillTemplate(firestorePrompt, {
                subject: subject || "exam",
                question: question,
                options: options?.join("\n") || "",
                passage: passage || "",
                student_answer: studentAnswer,
                correct_option: correctAnswer || "unknown",
                correct_answer: correctAnswer || "unknown",
            });
        } else {
            // Fallback prompt - ask for plain text feedback (not JSON)
            userPrompt = `Evaluate this ${subject || "exam"} answer.\n\n`;
            if (passage) userPrompt += `Passage:\n${passage}\n\n`;
            userPrompt += `Question: ${question}`;
            if (options?.length) userPrompt += `\nOptions:\n${options.join("\n")}`;
            userPrompt += `\n\nStudent's Answer: ${studentAnswer}`;
            if (correctAnswer) userPrompt += `\nCorrect Answer: ${correctAnswer}`;
        }

        // FORCE plain text instruction to override any Firestore prompt settings
        userPrompt += `\n\nIMPORTANT: Provide the response in PLAIN TEXT. Do NOT use JSON format. Do not use markdown code blocks. Use LaTeX with $ delimiters for math.`;

        // If there's an image, add instruction to consider it
        if (imageUrl) {
            userPrompt += `\n\nNOTE: This question includes a diagram/image. Please analyze the image when evaluating the answer.`;
            
            // If no correct answer is provided, instruct AI to determine correctness from the image
            if (!correctAnswer) {
                userPrompt += `\n\nSince no correct answer is provided, you must determine the correct answer by analyzing the diagram/image and the question. Then evaluate if the student's answer is correct based on your analysis. Start your response with either "CORRECT:" or "INCORRECT:" followed by your explanation.`;
            }
        }

        console.log("[examEvaluate] systemPrompt:", systemPrompt);
        console.log("[examEvaluate] userPrompt:", userPrompt);
        console.log("[examEvaluate] imageUrl:", imageUrl || "none");

        try {
            // Build messages array - use vision if image is present
            const messages = [
                { role: "system", content: systemPrompt },
            ];

            if (imageUrl) {
                // Use vision-capable message format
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

            const completion = await openai.chat.completions.create({
                model: imageUrl ? "gpt-4o" : "gpt-4o-mini", // Use gpt-4o for vision
                messages: messages,
                max_tokens: 500,
                temperature: 0.5,
            });

            const responseText = completion.choices[0]?.message?.content || "";
            console.log("[examEvaluate] Raw AI Response:", responseText);

            // If no correct answer was provided, extract correctness from AI response
            let aiDeterminedCorrectness = null;
            if (!correctAnswer && imageUrl) {
                const responseUpper = responseText.toUpperCase();
                // IMPORTANT: Check for INCORRECT first (before CORRECT) since "INCORRECT" contains "CORRECT"
                if (responseUpper.startsWith("INCORRECT:") || responseUpper.includes("INCORRECT:")) {
                    aiDeterminedCorrectness = false;
                } else if (responseUpper.startsWith("CORRECT:") || responseUpper.includes("CORRECT:")) {
                    aiDeterminedCorrectness = true;
                }
                console.log("[examEvaluate] AI determined correctness from image:", aiDeterminedCorrectness);
            }

            // Try to parse JSON response
            let parsed = null;
            try {
                const jsonStart = responseText.indexOf("{");
                const jsonEnd = responseText.lastIndexOf("}");
                if (jsonStart >= 0 && jsonEnd > jsonStart) {
                    parsed = JSON.parse(responseText.slice(jsonStart, jsonEnd + 1));
                }
            } catch (e) {
                console.warn("[examEvaluate] Failed to parse JSON response:", e.message);
            }

            if (parsed) {
                // Use parsed JSON for structured response
                const aiIsCorrect = parsed.is_correct ?? parsed.isCorrect ?? aiDeterminedCorrectness;
                return {
                    isCorrect: isCorrect ?? aiIsCorrect,
                    feedback: parsed.feedback || parsed.explanation || responseText,
                    explanation: parsed.feedback || parsed.explanation || responseText,
                };
            }

            // Fallback: Use text response and determined correctness
            return {
                isCorrect: isCorrect ?? aiDeterminedCorrectness,
                feedback: responseText,
                explanation: responseText,
            };
        } catch (error) {
            console.error("[examEvaluate] Error:", error);
            // Fallback response
            return {
                isCorrect,
                feedback: isCorrect === true ? "Correct! Well done." : isCorrect === false ? "Incorrect. Review the concept and try again." : "Unable to evaluate. Please try again.",
                explanation: null,
            };
        }
    }
);
