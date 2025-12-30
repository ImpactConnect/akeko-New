const { onCall } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const admin = require("firebase-admin");
const pdf = require("pdf-parse");
const fetch = require("node-fetch");
const OpenAI = require("openai");

const db = admin.firestore();
const openaiApiKey = defineSecret("OPENAI_API_KEY");

// Helper to split text into chunks that fit within token limits
// Rough estimate: 1 token ≈ 4 characters for English text
// We'll use max ~100K chars per chunk to stay safely under 128K tokens
const MAX_CHARS_PER_CHUNK = 80000;

function splitTextIntoChunks(text, maxChars = MAX_CHARS_PER_CHUNK) {
    const chunks = [];
    let currentIndex = 0;

    while (currentIndex < text.length) {
        let endIndex = Math.min(currentIndex + maxChars, text.length);

        // Try to break at a natural boundary (paragraph or sentence)
        if (endIndex < text.length) {
            // Look for paragraph break first
            const paragraphBreak = text.lastIndexOf('\n\n', endIndex);
            if (paragraphBreak > currentIndex + maxChars * 0.5) {
                endIndex = paragraphBreak;
            } else {
                // Look for sentence break
                const sentenceBreak = text.lastIndexOf('. ', endIndex);
                if (sentenceBreak > currentIndex + maxChars * 0.5) {
                    endIndex = sentenceBreak + 1;
                }
            }
        }

        chunks.push(text.slice(currentIndex, endIndex).trim());
        currentIndex = endIndex;
    }

    return chunks;
}

exports.ingestExamPdf = onCall({
    timeoutSeconds: 540,
    memory: "1GiB",
    secrets: [openaiApiKey]
}, async (request) => {
    console.log("[IngestPDF] Function invoked");
    console.log("[IngestPDF] Request data:", JSON.stringify(request.data));

    const { file_url, exam_type, subject } = request.data;

    if (!file_url || !exam_type || !subject) {
        console.error("[IngestPDF] Missing required fields");
        throw new Error("Missing required fields: file_url, exam_type, subject");
    }

    console.log("[IngestPDF] Params - exam_type:", exam_type, "subject:", subject);
    console.log("[IngestPDF] File URL:", file_url);

    try {
        // 1. Download PDF
        console.log("[IngestPDF] Step 1: Downloading PDF...");
        const response = await fetch(file_url);
        console.log("[IngestPDF] Fetch response status:", response.status, response.statusText);

        if (!response.ok) {
            console.error("[IngestPDF] Failed to fetch PDF:", response.statusText);
            throw new Error(`Failed to fetch PDF: ${response.statusText}`);
        }
        const buffer = await response.buffer();
        console.log("[IngestPDF] PDF downloaded, buffer size:", buffer.length, "bytes");

        // 2. Extract Text
        console.log("[IngestPDF] Step 2: Extracting text from PDF...");
        const data = await pdf(buffer);
        const text = data.text;
        console.log("[IngestPDF] Text extracted, length:", text.length, "chars");

        // 3. Split into chunks if needed
        const chunks = splitTextIntoChunks(text);
        console.log("[IngestPDF] Split into", chunks.length, "chunks");

        // 4. Process each chunk with OpenAI
        console.log("[IngestPDF] Step 3: Processing with OpenAI...");
        console.log("[IngestPDF] OpenAI API key present:", !!openaiApiKey.value());

        const openai = new OpenAI({ apiKey: openaiApiKey.value() });
        const allQuestions = [];

        for (let i = 0; i < chunks.length; i++) {
            const chunk = chunks[i];
            console.log(`[IngestPDF] Processing chunk ${i + 1}/${chunks.length} (${chunk.length} chars)`);

            const prompt = `You are an expert exam question extractor.
I will provide you with part of a past question paper (e.g., JAMB, WAEC).
Your task is to extract all the questions into a structured JSON format.

The document may contain questions from multiple years (e.g., 2010, 2011, 2012).
You must identify the year for each question based on headers like "2010 Paper" or "Year 2010".
If you cannot find a specific year for a section, use "Unknown" or the most likely year based on context.

Extract the following fields for each question:
- question_text: The full text of the question.
- options: An array of options (e.g., ["A. ...", "B. ..."]).
- correct_answer: The correct option letter (e.g., "A", "B", "C", "D"). If the answer key is not present in the document, YOU MUST SOLVE THE QUESTION and provide the correct option based on your knowledge.
- explanation: A brief explanation of why the answer is correct (generate this if not present).
- year: The year of the question (e.g., 2010).
- topic: The topic this question belongs to (e.g., "Comprehension", "Sentence Structure", etc.).

Output strictly valid JSON as a list of objects. Do not include any markdown code blocks or extra text, just the raw JSON array.
If this chunk doesn't contain any complete questions, return an empty array: []

Input Text (chunk ${i + 1} of ${chunks.length}):
${chunk}`;

            try {
                const completion = await openai.chat.completions.create({
                    model: "gpt-4o-mini",
                    messages: [
                        {
                            role: "system",
                            content: "You are an expert exam question extractor. Always respond with valid JSON arrays only, no markdown formatting. If no complete questions are found, return []."
                        },
                        {
                            role: "user",
                            content: prompt
                        }
                    ],
                    max_tokens: 16000,
                    temperature: 0.3,
                });

                const responseText = completion.choices[0].message.content;
                console.log(`[IngestPDF] Chunk ${i + 1} response length:`, responseText.length);

                // Clean up markdown code blocks if present
                const jsonString = responseText.replace(/```json/g, "").replace(/```/g, "").trim();

                try {
                    const questions = JSON.parse(jsonString);
                    if (Array.isArray(questions)) {
                        allQuestions.push(...questions);
                        console.log(`[IngestPDF] Chunk ${i + 1} extracted ${questions.length} questions (total: ${allQuestions.length})`);
                    }
                } catch (parseError) {
                    console.error(`[IngestPDF] Chunk ${i + 1} JSON parse error:`, parseError.message);
                    console.error(`[IngestPDF] Failed JSON (first 500 chars):`, jsonString.substring(0, 500));
                    // Continue with other chunks even if one fails
                }
            } catch (chunkError) {
                console.error(`[IngestPDF] Chunk ${i + 1} processing error:`, chunkError.message);
                // Continue with other chunks even if one fails
            }
        }

        console.log("[IngestPDF] Total questions extracted:", allQuestions.length);

        if (allQuestions.length === 0) {
            throw new Error("No questions could be extracted from the PDF. Please check the PDF format.");
        }

        // 5. Batch Write to Firestore
        console.log("[IngestPDF] Step 4: Writing to Firestore...");
        let batch = db.batch();
        let count = 0;
        let totalWritten = 0;

        for (const q of allQuestions) {
            const year = q.year || "Unknown";
            const docRef = db.collection("past_questions")
                .doc(exam_type)
                .collection(subject)
                .doc(); // Auto-ID

            batch.set(docRef, {
                ...q,
                exam_type,
                subject,
                createdAt: admin.firestore.FieldValue.serverTimestamp(),
            });

            count++;
            if (count >= 400) { // Firestore batch limit is 500
                console.log("[IngestPDF] Committing batch of", count, "documents...");
                await batch.commit();
                totalWritten += count;
                batch = db.batch(); // Create new batch
                count = 0;
            }
        }

        if (count > 0) {
            console.log("[IngestPDF] Committing final batch of", count, "documents...");
            await batch.commit();
            totalWritten += count;
        }

        console.log("[IngestPDF] SUCCESS! Total questions written:", totalWritten);
        return { success: true, count: allQuestions.length };

    } catch (error) {
        console.error("[IngestPDF] ERROR:", error.message);
        console.error("[IngestPDF] Stack trace:", error.stack);
        throw new Error(`Ingestion failed: ${error.message}`);
    }
});
