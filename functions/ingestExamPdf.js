const { onCall } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const admin = require("firebase-admin");
const { GoogleGenerativeAI } = require("@google/generative-ai");
const pdf = require("pdf-parse");
const fetch = require("node-fetch");

const db = admin.firestore();
const geminiApiKey = defineSecret("GEMINI_API_KEY");

exports.ingestExamPdf = onCall({
    timeoutSeconds: 540,
    memory: "1GiB",
    secrets: [geminiApiKey]
}, async (request) => {
    const { file_url, exam_type, subject } = request.data;

    if (!file_url || !exam_type || !subject) {
        throw new Error("Missing required fields: file_url, exam_type, subject");
    }

    try {
        // 1. Download PDF
        const response = await fetch(file_url);
        if (!response.ok) throw new Error(`Failed to fetch PDF: ${response.statusText}`);
        const buffer = await response.buffer();

        // 2. Extract Text
        const data = await pdf(buffer);
        const text = data.text;

        // 3. Process with Gemini
        // Initialize AI here to avoid deployment timeout
        const genAI = new GoogleGenerativeAI(geminiApiKey.value());
        const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });

        const prompt = `
      You are an expert exam question extractor.
      I will provide you with the text content of a past question paper (e.g., JAMB, WAEC).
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
      - topic: The topic this question belongs to (e.g., "Organic Chemistry").
      
      Output strictly valid JSON as a list of objects.
      Example:
      [
        {
          "question_text": "What is the capital of France?",
          "options": ["A. London", "B. Paris", "C. Berlin", "D. Madrid"],
          "correct_answer": "B",
          "explanation": "Paris is the capital of France.",
          "year": 2010,
          "topic": "Geography"
        }
      ]
      
      Input Text:
      ${text}
    `;

        const result = await model.generateContent(prompt);
        const responseText = result.response.text();

        // Clean up markdown code blocks if present
        const jsonString = responseText.replace(/```json/g, "").replace(/```/g, "").trim();
        const questions = JSON.parse(jsonString);

        // 4. Batch Write to Firestore
        const batch = db.batch();
        let count = 0;

        for (const q of questions) {
            const year = q.year || "Unknown";
            // Path: past_questions/{exam_type}/{subject}/questions/{docId}
            // We can also group by year if we want, but flat list with year field is flexible.
            // Let's use a subcollection 'questions' under the subject document.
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
                await batch.commit();
                count = 0;
            }
        }

        if (count > 0) {
            await batch.commit();
        }

        return { success: true, count: questions.length };

    } catch (error) {
        console.error("Error ingesting exam PDF:", error);
        throw new Error(`Ingestion failed: ${error.message}`);
    }
});
