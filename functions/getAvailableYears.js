const { onCall } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");

const db = admin.firestore();

/**
 * Fetches distinct years available for a specific exam type and subject.
 * Returns array of years as strings, sorted descending.
 */
exports.getAvailableYears = onCall({ timeoutSeconds: 30 }, async (request) => {
    console.log("[GetAvailableYears] Function invoked");
    const { exam_type, subject } = request.data;

    if (!exam_type || !subject) {
        console.error("[GetAvailableYears] Missing required fields");
        throw new Error("Missing required fields: exam_type, subject");
    }

    console.log("[GetAvailableYears] exam_type:", exam_type, "subject:", subject);

    try {
        // Query all questions for this exam/subject
        const collectionPath = `past_questions/${exam_type}/${subject}`;
        console.log("[GetAvailableYears] Collection path:", collectionPath);

        const snapshot = await db.collection("past_questions")
            .doc(exam_type)
            .collection(subject)
            .get();

        console.log("[GetAvailableYears] Found", snapshot.docs.length, "questions");

        // Extract unique years
        const yearsSet = new Set();
        snapshot.docs.forEach(doc => {
            const year = doc.data().year;
            if (year) {
                yearsSet.add(year.toString());
            }
        });

        const years = Array.from(yearsSet).sort((a, b) => parseInt(b) - parseInt(a));
        console.log("[GetAvailableYears] Available years:", years);

        return { years };

    } catch (error) {
        console.error("[GetAvailableYears] ERROR:", error.message);
        throw new Error(`Failed to fetch years: ${error.message}`);
    }
});
