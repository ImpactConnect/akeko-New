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
    console.log("[IngestExam] Function invoked");
    console.log("[IngestExam] Request data:", JSON.stringify(request.data));

    const { file_url, exam_type, subject, year, question_type } = request.data;
    // Default question_type is 'MCQ' if not provided
    const qType = question_type || 'MCQ';
    const qYear = year; // Optional override

    if (!file_url || !exam_type || !subject) {
        console.error("[IngestExam] Missing required fields");
        throw new Error("Missing required fields: file_url, exam_type, subject");
    }

    console.log("[IngestExam] Params - type:", exam_type, "subject:", subject, "year:", qYear, "qType:", qType);
    console.log("[IngestExam] File URL:", file_url);

    try {
        // 1. Download File (PDF or JSON)
        console.log("[IngestExam] Step 1: Downloading File...");
        const response = await fetch(file_url);

        if (!response.ok) {
            throw new Error(`Failed to fetch file: ${response.statusText}`);
        }

        // Determine if JSON based on URL or Content-Type (rough check)
        const isJson = file_url.toLowerCase().endsWith('.json') ||
            (response.headers.get('content-type') || '').includes('json');

        const buffer = await response.buffer();
        let allQuestions = [];

        if (isJson) {
            console.log("[IngestExam] Detected JSON file. Parsing directly...");
            try {
                const jsonText = buffer.toString('utf-8');
                const rawData = JSON.parse(jsonText);
                if (Array.isArray(rawData)) {
                    allQuestions = rawData.map(q => ({
                        // Map JSON fields to schema - support both formats
                        question_number: q.question_number || null,
                        question_text: q.question_text || q.question, // Support both field names
                        instruction: q.instruction || null, // Instruction field for context
                        options: q.options || [],
                        correct_answer: q.correct_answer || q.answer || null, // Optional for AI evaluation
                        explanation: q.explanation || null,
                        media_url: q.media_url || q.image_url || null, // Support both field names
                        year: qYear || q.year || "Unknown",
                        topic: q.topic || "General",
                        passage: q.passage || null,
                        passage_id: q.passage_id || (q.passage ? `passage_${Date.now()}` : null),
                        type: qType // Force type from selection
                    }));
                } else {
                    throw new Error("JSON must be an array of questions.");
                }
                console.log(`[IngestExam] Parsed ${allQuestions.length} questions from JSON.`);
            } catch (e) {
                console.error("[IngestExam] JSON parsing error:", e);
                throw new Error(`Invalid JSON format: ${e.message}`);
            }
        } else {
            // Assume PDF
            console.log("[IngestExam] PDF mode. Extracting text...");
            const pdfData = await pdf(buffer);
            const text = pdfData.text;

            const chunks = splitTextIntoChunks(text);
            console.log("[IngestExam] Split into", chunks.length, "chunks");

            const openai = new OpenAI({ apiKey: openaiApiKey.value() });

            for (let i = 0; i < chunks.length; i++) {
                const chunk = chunks[i];
                console.log(`[IngestExam] Processing chunk ${i + 1}/${chunks.length}`);

                const prompt = `You are an expert exam question extractor.
I will provide you with part of a ${exam_type} (${subject}) past question paper.
Your task is to extract all the questions into a structured JSON format.

CONTEXT:
- The Year is: ${qYear || "Unknown (extract from text if possible)"}.
- The Question Type is: ${qType} (e.g. MCQ or Theory).

IMPORTANT RULES:
1. COMPREHENSION PASSAGES:
   - If a passage is present, extract it completely into the "passage" field for EACH question referencing it.
   - Assign a "passage_id".

2. YEAR:
   - Use the provided year "${qYear}" if available. Otherwise extract from header "2010 Paper".

3. TYPE:
   - If Type is MCQ: Look for options A-D.
   - If Type is Theory: Options will be empty (null). Correct Answer might be keywords or model answer.

4. DIAGRAMS:
   - If referenced ("Figure 1"), set "has_diagram": true and "diagram_description": "Description...".

Extract fields:
- question_text: The full text.
- options: Array of strings (MCQ) or [] (Theory).
- correct_answer: The option letter (MCQ) or null (Theory/Unsolved).
- explanation: Brief explanation/solving.
- year: ${qYear ? "Force to '" + qYear + "'" : "Extracted year"}.
- topic: The topic.
- passage: (Optional) Full text.
- passage_id: (Optional).
- has_diagram: (Boolean).
- diagram_description: (String).
- media_url: (Always null for PDF - handled via admin update).

Output strictly valid JSON array.
If no questions, return [].

Input Text:
${chunk}`;

                // ... Call OpenAI ...
                try {
                    const completion = await openai.chat.completions.create({
                        model: "gpt-4o-mini",
                        messages: [
                            { role: "system", content: "You are a JSON extractor. Output valid JSON array only." },
                            { role: "user", content: prompt }
                        ],
                        max_tokens: 16000,
                        temperature: 0.3,
                    });

                    const responseText = completion.choices[0].message.content;
                    const jsonString = responseText.replace(/```json/g, "").replace(/```/g, "").trim();
                    const questions = JSON.parse(jsonString);
                    if (Array.isArray(questions)) {
                        // Post-process to ensure correct type/year
                        const processed = questions.map(q => ({
                            ...q,
                            year: qYear || q.year || "Unknown",
                            type: qType
                        }));
                        allQuestions.push(...processed);
                    }
                } catch (err) {
                    console.error(`[IngestExam] Chunk ${i + 1} failed: ${err.message}`);
                }
            }
        }

        console.log("[IngestExam] Total extracted:", allQuestions.length);
        if (allQuestions.length === 0) throw new Error("No questions extracted.");

        // Write to Firestore with new schema
        console.log("[IngestExam] Writing to Firestore...");
        let batch = db.batch();
        let count = 0;
        let totalWritten = 0;

        for (const q of allQuestions) {
            const yearVal = q.year || "Unknown";
            const typeVal = q.type || "MCQ";
            // Store under year/type subcollection? Or just fields?
            // Existing app queries collection group or where(subject)?
            // We'll keep usage of 'past_questions/{exam_type}/{subject}/{docId}' structure
            // But add 'year' and 'type' fields for filtering.

            const docRef = db.collection("past_questions")
                .doc(exam_type)
                .collection(subject)
                .doc();

            batch.set(docRef, {
                ...q,
                exam_type,
                subject,
                year: yearVal.toString(),
                type: typeVal, // 'MCQ' or 'Theory'
                media_url: q.media_url || null,
                question_number: q.question_number ? parseInt(q.question_number) : null, // Ensure integer
                createdAt: admin.firestore.FieldValue.serverTimestamp(),
            });

            count++;
            if (count >= 400) {
                await batch.commit();
                totalWritten += count;
                batch = db.batch();
                count = 0;
            }
        }
        if (count > 0) {
            await batch.commit();
            totalWritten += count;
        }

        return { success: true, count: totalWritten };

    } catch (error) {
        console.error("[IngestExam] ERROR:", error);
        throw new Error(`Ingestion failed: ${error.message}`);
    }
});
