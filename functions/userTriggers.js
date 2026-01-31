const { beforeUserCreated } = require('firebase-functions/v2/identity');
const admin = require('firebase-admin');

/**
 * Trigger: Auth User Created (Blocking Function)
 * Purpose: Initialize new users with default AI credits (Trial Mode).
 * 
 * Note: Blocking functions fire BEFORE the user is technically saved to Auth, 
 * or purely synchronously. But we need to write to Firestore.
 * Using blocking functions ensures data is there before they login.
 */
exports.onUserCreated = beforeUserCreated(async (event) => {
    const user = event.data;
    const db = admin.firestore();
    const DEFAULT_CREDITS = 50;

    try {
        // NOTE: In v2 blocking functions, we can return constraints, but here 
        // we just want to seed Firestore side-effects.
        await db.collection('users').doc(user.uid).set({
            email: user.email,
            displayName: user.displayName || '',
            photoURL: user.photoURL || '',
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            ai_credits: DEFAULT_CREDITS,
            ai_unlimited: false,
            role: 'student'
        }, { merge: true });

        console.log(`[AuthTrigger v2] Initialized user ${user.uid} with ${DEFAULT_CREDITS} credits.`);
    } catch (error) {
        console.error(`[AuthTrigger v2] Error initializing user ${user.uid}:`, error);
    }
});
