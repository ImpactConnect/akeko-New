const admin = require("firebase-admin");

const DEFAULT_MONETIZATION_SETTINGS = {
  student_signup_bonus_credits: 50,
  student_signup_bonus_voice_turns: 5,
  student_signup_bonus_hd_images: 0,
  parent_signup_bonus_credits: 25,
  managed_child_signup_bonus_credits: 30,
  school_pilot_seat_limit: 25,
  school_pilot_credit_pool: 250,
  school_pilot_validity_days: 30,
  school_enrolled_student_bonus_credits: 30,
  sponsor_signup_bonus_credits: 0,
  free_parent_max_children: 1,
  free_daily_hd_image_cap: 2,
  unlimited_daily_hd_image_cap: 5,
  low_credit_warning_threshold: 10,
};

let cachedSettings = null;
let lastFetchedMs = 0;
const CACHE_TTL_MS = 5 * 60 * 1000;

/**
 * Loads Admin-configured monetization & registration bonus settings from
 * Firestore `app_config/monetization_settings` with safe fallbacks.
 */
async function getMonetizationSettings(db = null, forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedSettings && now - lastFetchedMs < CACHE_TTL_MS) {
    return cachedSettings;
  }

  try {
    const store = db || admin.firestore();
    const snap = await store.collection("app_config").doc("monetization_settings").get();
    if (snap.exists && snap.data()) {
      const raw = snap.data();
      const merged = { ...DEFAULT_MONETIZATION_SETTINGS };
      for (const key of Object.keys(DEFAULT_MONETIZATION_SETTINGS)) {
        const val = Number(raw[key]);
        if (Number.isFinite(val) && val >= 0) {
          merged[key] = Math.floor(val);
        }
      }
      cachedSettings = merged;
      lastFetchedMs = now;
      return merged;
    }
  } catch (err) {
    console.warn(
      "[monetizationConfig] Failed reading app_config/monetization_settings, using defaults:",
      err.message
    );
  }

  return { ...DEFAULT_MONETIZATION_SETTINGS };
}

module.exports = {
  DEFAULT_MONETIZATION_SETTINGS,
  getMonetizationSettings,
};
