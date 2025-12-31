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

    console.log("[FetchQuestions] Params - exam_type:", exam_type, "subject:", subject, "year:", year, "limit:", limit);

    try {
        // Path: past_questions/{exam_type}/{subject}/{questionId}
        const collectionPath = `past_questions/${exam_type}/${subject}`;
        console.log("[FetchQuestions] Collection path:", collectionPath);

        let query = db.collection("past_questions")
            .doc(exam_type)
            .collection(subject);

        if (year && year !== "all") {
            console.log("[FetchQuestions] Filtering by year:", year);
            query = query.where("year", "==", year);
        }

        if (request.data.type && request.data.type !== "all") {
            const qType = request.data.type;
            console.log("[FetchQuestions] Filtering by type:", qType);
            query = query.where("type", "==", qType);
        }

        // Note: orderBy with where on different fields requires composite index
        // Only orderBy if not filtering by year, otherwise just limit
        if (!year || year === "all") {
            query = query.orderBy("createdAt", "desc");
        }
        query = query.limit(limit);

        console.log("[FetchQuestions] Executing query...");
        const snapshot = await query.get();
        console.log("[FetchQuestions] Query returned", snapshot.docs.length, "documents");

        const questions = snapshot.docs.map((doc) => ({
            id: doc.id,
            ...doc.data(),
        }));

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
