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

        // NOTE: orderBy('question_number') removed temporarily until Firestore indexes are built
        // We'll sort in-memory instead (see below)
        console.log("[FetchQuestions] Using in-memory sorting (Firestore index not ready)");

        let questions;

        // Fetch questions with limit
        query = query.limit(limit);

        console.log("[FetchQuestions] Executing query...");
        const snapshot = await query.get();
        console.log("[FetchQuestions] Query returned", snapshot.docs.length, "documents");

        questions = snapshot.docs.map((doc) => ({
            id: doc.id,
            ...doc.data(),
        }));

        // Sort by question_number to maintain sequential order
        // This is critical for passage-based questions and sequential question sets
        questions.sort((a, b) => {
            const numA = parseInt(a.question_number) || 0;
            const numB = parseInt(b.question_number) || 0;
            return numA - numB;
        });

        console.log("[FetchQuestions] Sorted", questions.length, "questions by question_number");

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

