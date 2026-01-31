const { onCall } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");

const db = admin.firestore();

// Fisher-Yates shuffle algorithm
function shuffleArray(array) {
    for (let i = array.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
}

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

        // if (!isAllYears) {
        //     query = query.orderBy("question_number", "asc");
        // }

        let questions;

        if (isAllYears) {
            // For "all years" mode: fetch more questions and shuffle for random selection
            const fetchLimit = Math.min(limit * 3, 100); // Fetch 3x requested or max 100
            query = query.limit(fetchLimit);

            console.log("[FetchQuestions] All years mode - fetching", fetchLimit, "for randomization");
            const snapshot = await query.get();
            console.log("[FetchQuestions] Query returned", snapshot.docs.length, "documents");

            let allQuestions = snapshot.docs.map((doc) => ({
                id: doc.id,
                ...doc.data(),
            }));

            // Shuffle and take the requested limit
            allQuestions = shuffleArray(allQuestions);
            questions = allQuestions.slice(0, limit);

            // Log year distribution for debugging
            const yearDistribution = {};
            questions.forEach(q => {
                yearDistribution[q.year] = (yearDistribution[q.year] || 0) + 1;
            });
            console.log("[FetchQuestions] Year distribution in result:", JSON.stringify(yearDistribution));

        } else {
            // For specific year: fetch and shuffle for theory questions
            query = query.limit(limit);

            console.log("[FetchQuestions] Executing query...");
            const snapshot = await query.get();
            console.log("[FetchQuestions] Query returned", snapshot.docs.length, "documents");

            questions = snapshot.docs.map((doc) => ({
                id: doc.id,
                ...doc.data(),
            }));

            // Shuffle theory questions to randomize order across sessions
            const questionType = request.data.type;
            if (questionType && questionType.toLowerCase() === 'theory') {
                console.log("[FetchQuestions] Shuffling theory questions for randomization");
                questions = shuffleArray(questions);
            } else {
                // Sort MCQs by question number for consistency
                questions.sort((a, b) => {
                    const numA = parseInt(a.question_number) || 0;
                    const numB = parseInt(b.question_number) || 0;
                    return numA - numB;
                });
            }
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

