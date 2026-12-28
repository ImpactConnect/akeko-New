const { beforeUserCreated } = require('firebase-functions/v2/identity');
const admin = require('firebase-admin');
const { getMonetizationSettings } = require('./utils/monetizationConfig');

/**
 * Trigger: Auth User Created (Blocking Function)
 * Purpose: Initialize new users with Admin-configured registration bonus credits
 * from `app_config/monetization_settings` (instead of a hardcoded value).
 */
exports.onUserCreated = beforeUserCreated(async (event) => {
  const user = event.data;
  const db = admin.firestore();

  try {
    const cfg = await getMonetizationSettings(db);
    const bonusCredits = Math.max(0, Number(cfg.student_signup_bonus_credits ?? 50));
    const bonusVoice = Math.max(0, Number(cfg.student_signup_bonus_voice_turns ?? 0));
    const bonusImages = Math.max(0, Number(cfg.student_signup_bonus_hd_images ?? 0));

    const payload = {
      email: user.email || '',
      displayName: user.displayName || '',
      photoURL: user.photoURL || '',
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      ai_credits: bonusCredits,
      ai_unlimited: false,
      role: 'student',
    };
    if (bonusVoice > 0) payload.voice_turns_addon = bonusVoice;
    if (bonusImages > 0) payload.hd_images_addon = bonusImages;

    await db.collection('users').doc(user.uid).set(payload, { merge: true });

    if (bonusCredits > 0) {
      await db
        .collection('users')
        .doc(user.uid)
        .collection('transaction_history')
        .add({
          type: 'registration_bonus',
          amount: bonusCredits,
          description: 'Welcome registration bonus credits',
          timestamp: admin.firestore.FieldValue.serverTimestamp(),
        })
        .catch(() => {});
    }

    console.log(
      `[AuthTrigger v2] Initialized user ${user.uid} with ${bonusCredits} credits, ${bonusVoice} voice, ${bonusImages} images.`
    );
  } catch (error) {
    console.error(`[AuthTrigger v2] Error initializing user ${user.uid}:`, error);
  }
});
