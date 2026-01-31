const functions = require('firebase-functions');
const admin = require('firebase-admin');

/**
 * One-time migration to give all existing users default credits.
 * Callable by Admin only.
 */
exports.migrateUsersToCredits = functions.https.onCall(async (data, context) => {
    // 1. Security Check
    if (!context.auth) {
        throw new functions.https.HttpsError('unauthenticated', 'User must be logged in.');
    }

    const uid = context.auth.uid;
    const callerDoc = await admin.firestore().collection('users').doc(uid).get();
    const role = callerDoc.data()?.role;

    if (role !== 'admin') {
        throw new functions.https.HttpsError('permission-denied', 'Only admins can run migration.');
    }

    const DEFAULT_CREDITS = 50;
    const db = admin.firestore();
    let updatedCount = 0;
    let batch = db.batch();
    let opCount = 0;

    // 2. Scan Users
    const snapshot = await db.collection('users').get();

    for (const doc of snapshot.docs) {
        const userData = doc.data();

        // Skip if already has credits field
        if (userData.ai_credits !== undefined) continue;

        const docRef = db.collection('users').doc(doc.id);
        batch.set(docRef, {
            ai_credits: DEFAULT_CREDITS,
            ai_unlimited: false,
            updated_at: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });

        opCount++;
        updatedCount++;

        // Commit batches of 400
        if (opCount >= 400) {
            await batch.commit();
            batch = db.batch();
            opCount = 0;
        }
    }

    // Commit remaining
    if (opCount > 0) {
        await batch.commit();
    }

    return { success: true, updated: updatedCount, total_scanned: snapshot.size };
});
