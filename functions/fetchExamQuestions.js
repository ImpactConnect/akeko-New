const { onCall } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");

const db = admin.firestore();

exports.fetchExamQuestions = onCall({ timeoutSeconds: 60 }, async (request) => {
    const { exam_type, subject, year, limit = 20, startAfter } = request.data;

    if (!exam_type || !subject) {
        throw new Error("Missing required fields: exam_type, subject");
    }

    try {
        let query = db.collection("past_questions")
            .doc(exam_type)
            .collection(subject)
            .collection("questions");

        if (year) {
            query = query.where("year", "==", year);
        }

        // Default ordering by creation time or year if we want consistent order
        // For now, let's order by year then random/ID if possible, or just default.
        // To support pagination, we need a consistent order.
        query = query.orderBy("year").orderBy("__name__");

        if (startAfter) {
            // startAfter should be the document snapshot or ID. 
            // For simple client-side pagination, passing the last doc ID is tricky with simple queries unless we fetch the doc first.
            // A simpler way is to pass the last doc's values for the orderBy fields.
            // But for this MVP, let's just support simple limit or random fetch if needed.
            // Let's stick to simple limit for now.
        }

        const snapshot = await query.limit(limit).get();

        const questions = snapshot.docs.map((doc) => ({
            id: doc.id,
            ...doc.data(),
        }));

        return {
            questions,
            count: questions.length,
            lastDocId: questions.length > 0 ? questions[questions.length - 1].id : null,
        };

    } catch (error) {
        console.error("Error fetching exam questions:", error);
        throw new Error(`Fetch failed: ${error.message}`);
    }
});
