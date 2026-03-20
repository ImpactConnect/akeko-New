const { onCall } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");

const db = admin.firestore();

exports.fetchExamQuestions = onCall({ timeoutSeconds: 60 }, async (request) => {
    console.log("[FetchQuestions] Function invoked");
    console.log("[FetchQuestions] Request data:", JSON.stringify(request.data));

    const { exam_type, subject, year, limit = 20, startAfter } = request.data;

    if (!exam_type || !subject) {
        console.error("[FetchQuestions] Missing required fields");
        throw new Error("Missing required fields: exam_type, subject");
    }

    const isAllYears = !year || year === "all" || year === null;
    console.log("[FetchQuestions] Params - exam_type:", exam_type, "subject:", subject, "year:", year, "limit:", limit, "isAllYears:", isAllYears);

    try {
        // Path: past_questions/{exam_type}/{subject}/{questionId}
        const collectionPath = `past_questions/${exam_type}/${subject}`;
        console.log("[FetchQuestions] Collection path:", collectionPath);

        let query = db.collection("past_questions")
            .doc(exam_type)
            .collection(subject);

        // Filter by year if specific year selected
        if (!isAllYears) {
            console.log("[FetchQuestions] Filtering by year:", year);
            query = query.where("year", "==", year);
        }

        // Filter by question type if specified
        if (request.data.type && request.data.type !== "all") {
            const qType = request.data.type;
            console.log("[FetchQuestions] Filtering by type:", qType);
            query = query.where("type", "==", qType);
        }

        // NOTE: Temporarily removing orderBy due to index issues
        // Will sort in-memory instead
        // IMPORTANT: Fetch MORE questions than needed, sort, then limit
        // This ensures we get sequential questions (1, 2, 3...) not random ones
        console.log("[FetchQuestions] Will fetch all questions and sort in-memory");

        let questions;

        // Fetch ALL questions (no limit yet)
        console.log("[FetchQuestions] Executing query (fetching all)...");
        const snapshot = await query.get();
        console.log("[FetchQuestions] Query returned", snapshot.docs.length, "documents");

        questions = snapshot.docs.map((doc) => ({
            id: doc.id,
            ...doc.data(),
        }));

        // Sort by question_number in-memory to maintain sequential order
        questions.sort((a, b) => {
            const numA = parseInt(a.question_number) || 0;
            const numB = parseInt(b.question_number) || 0;
            return numA - numB;
        });

        console.log("[FetchQuestions] Sorted", questions.length, "questions by question_number (in-memory)");

        // NOW apply the limit to get first N sequential questions
        questions = questions.slice(0, limit);
        console.log("[FetchQuestions] Limited to first", questions.length, "questions");
        
        // DEBUG: Log all questions with their question_number
        console.log("[FetchQuestions] ===== SORTED QUESTIONS DEBUG =====");
        for (let i = 0; i < questions.length; i++) {
            const q = questions[i];
            const qNum = q.question_number;
            const qText = (q.question_text || q.question || 'N/A').substring(0, 60);
            console.log(`[FetchQuestions] [${i}] question_number: ${qNum} | type: ${typeof qNum} | text: ${qText}...`);
        }
        console.log("[FetchQuestions] ===== END SORTED QUESTIONS DEBUG =====");

        // Log year distribution for debugging (if all years mode)
        if (isAllYears) {
            const yearDistribution = {};
            questions.forEach(q => {
                yearDistribution[q.year] = (yearDistribution[q.year] || 0) + 1;
            });
            console.log("[FetchQuestions] Year distribution in result:", JSON.stringify(yearDistribution));
        }

        console.log("[FetchQuestions] SUCCESS! Returning", questions.length, "questions");

        return {
            questions,
            count: questions.length,
            lastDocId: questions.length > 0 ? questions[questions.length - 1].id : null,
        };

    } catch (error) {
        console.error("[FetchQuestions] ERROR:", error.message);
        console.error("[FetchQuestions] Stack:", error.stack);
        throw new Error(`Fetch failed: ${error.message}`);
    }
});

