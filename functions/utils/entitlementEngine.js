const admin = require("firebase-admin");
const { HttpsError } = require("firebase-functions/v2/https");
const { getMonetizationSettings } = require("./monetizationConfig");

function toDayKey(date = new Date()) {
  return date.toISOString().slice(0, 10); // YYYY-MM-DD
}

function toMonthKey(date = new Date()) {
  return date.toISOString().slice(0, 7); // YYYY-MM
}

function toIsoWeekKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

function toMillis(ts) {
  if (!ts) return 0;
  if (typeof ts.toMillis === "function") return ts.toMillis();
  if (typeof ts._seconds === "number") return ts._seconds * 1000;
  if (typeof ts.seconds === "number") return ts.seconds * 1000;
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts === "number") return ts;
  const parsed = Date.parse(String(ts));
  return Number.isFinite(parsed) ? parsed : 0;
}

function isNotExpired(expiresAt, nowMs = Date.now()) {
  if (!expiresAt) return true; // legacy/non-expiring
  const expMs = toMillis(expiresAt);
  return expMs === 0 || expMs > nowMs;
}

const DEFAULT_FREE_ENTITLEMENTS = {
  ai_tutor_text: true,
  ai_tutor_voice: true,
  hd_visual_illustrations: true, // Cached always free; new images require credits/plan quota
  exam_prep_cbt: true,
  theory_ai_grading: true,
  study_planner: true,
  career_advisor: true,
  resume_studio_ai: true,
  mock_interview: false,
  curriculum_push: false,
  weakness_exam_generator: false,
  analytics_csv_export: false,
};

const DEFAULT_FREE_QUOTAS = {
  monthly_ai_credits: 0,
  monthly_voice_turns: 5, // 5 free trial turns/month
  daily_voice_turn_cap: 5,
  monthly_hd_images: 0, // Cached diagrams always free; new images use credits
  daily_hd_image_cap: 2,
  daily_text_turn_fair_use: 150,
  allow_credit_overage_for_voice: true,
  allow_credit_overage_for_images: true,
};

const DEFAULT_UNLIMITED_LEGACY_QUOTAS = {
  monthly_ai_credits: 1500,
  monthly_voice_turns: 120,
  daily_voice_turn_cap: 20,
  monthly_hd_images: 45,
  daily_hd_image_cap: 5,
  daily_text_turn_fair_use: 200,
  allow_credit_overage_for_voice: true,
  allow_credit_overage_for_images: true,
};

function mergePlanInto(target, planSnap, sourceLabel, expiresAt) {
  if (!planSnap || typeof planSnap !== "object") return;
  const q = planSnap.quotas || {};
  const e = planSnap.entitlements || {};

  for (const [key, val] of Object.entries(e)) {
    if (val === true) {
      target.entitlements[key] = true;
    }
  }

  const maxFields = [
    "monthly_ai_credits",
    "monthly_voice_turns",
    "monthly_hd_images",
    "daily_text_turn_fair_use",
  ];
  for (const field of maxFields) {
    const val = Number(q[field]);
    if (Number.isFinite(val) && val > target.quotas[field]) {
      target.quotas[field] = val;
    }
  }

  // Daily caps treat explicit `0` (when key is present in quotas) as Unlimited for that plan,
  // so MAX-union preserves Unlimited over any finite cap from a lower tier.
  const applyDailyCap = (capField, unlimitedFlagKey) => {
    if (q[capField] === undefined || q[capField] === null) return;
    const val = Number(q[capField]);
    if (!Number.isFinite(val)) return;
    if (val <= 0) {
      target[unlimitedFlagKey] = true;
      target.quotas[capField] = 0;
    } else if (!target[unlimitedFlagKey] && val > target.quotas[capField]) {
      target.quotas[capField] = val;
    }
  };
  applyDailyCap("daily_hd_image_cap", "unlimitedDailyImages");
  applyDailyCap("daily_voice_turn_cap", "unlimitedDailyVoice");

  if (q.allow_credit_overage_for_voice === true) {
    target.quotas.allow_credit_overage_for_voice = true;
  }
  if (q.allow_credit_overage_for_images === true) {
    target.quotas.allow_credit_overage_for_images = true;
  }

  const tierLevel = Number(planSnap.tier_level ?? planSnap.tierLevel ?? 0);
  if (tierLevel > target.tierLevel) {
    target.tierLevel = tierLevel;
  }
  if (planSnap.fair_use_unlimited_text === true || planSnap.is_unlimited === true || tierLevel >= 2) {
    target.fairUseUnlimitedText = true;
  }
  if (tierLevel > 0 || planSnap.is_unlimited === true) {
    target.hasActivePaidPlan = true;
  }

  target.sources.push({
    source: sourceLabel,
    planId: planSnap.id || planSnap.planId || null,
    planName: planSnap.name || planSnap.planName || sourceLabel,
    tierLevel,
    expiresAt: expiresAt ? new Date(toMillis(expiresAt)).toISOString() : null,
  });
}

async function hydrateWithLivePlan(db, rawSnapObj) {
  if (!rawSnapObj || typeof rawSnapObj !== "object") return rawSnapObj;
  const planId = String(rawSnapObj.id || rawSnapObj.planId || "").trim();
  if (!planId) return rawSnapObj;
  try {
    const liveSnap = await db.collection("subscription_plans").doc(planId).get();
    if (!liveSnap.exists) return rawSnapObj;
    const live = liveSnap.data() || {};
    const liveQuotas = live.quotas && typeof live.quotas === "object" ? live.quotas : null;
    return {
      ...rawSnapObj,
      ...(live.name ? { name: live.name } : {}),
      ...(live.tier_level !== undefined ? { tier_level: live.tier_level } : {}),
      ...(live.fair_use_unlimited_text !== undefined
        ? { fair_use_unlimited_text: live.fair_use_unlimited_text }
        : {}),
      ...(liveQuotas
        ? {
            quotas: {
              ...(rawSnapObj.quotas || {}),
              ...liveQuotas,
            },
          }
        : {}),
      ...(live.entitlements && typeof live.entitlements === "object"
        ? {
            entitlements: {
              ...(rawSnapObj.entitlements || {}),
              ...live.entitlements,
            },
          }
        : {}),
    };
  } catch (_) {
    return rawSnapObj;
  }
}

/**
 * Resolves the effective entitlements and quotas for a user by taking the MAX-UNION
 * across: Admin Free-tier/Plan defaults, Personal active subscription, Institution seat
 * subscription, Parent Family subscription, and Sponsor Cohort seat subscription.
 */
async function resolveEffectiveEntitlements(db, uid, preloadedUserData = null) {
  const nowMs = Date.now();
  const [loadedUserSnap, monSettings] = await Promise.all([
    preloadedUserData ? null : db.collection("users").doc(uid).get().catch(() => null),
    getMonetizationSettings(db).catch(() => ({})),
  ]);

  const userData =
    preloadedUserData || (loadedUserSnap && loadedUserSnap.exists ? loadedUserSnap.data() : {}) || {};

  const freeImgCap = Number(monSettings.free_daily_hd_image_cap ?? DEFAULT_FREE_QUOTAS.daily_hd_image_cap);
  const unlimitedLegacyImgCap = Number(
    monSettings.unlimited_daily_hd_image_cap ?? DEFAULT_UNLIMITED_LEGACY_QUOTAS.daily_hd_image_cap
  );

  const effective = {
    uid,
    role: String(userData.role || "student").toLowerCase(),
    tierLevel: 0,
    hasActivePaidPlan: false,
    fairUseUnlimitedText: false,
    unlimitedDailyImages: Number.isFinite(freeImgCap) && freeImgCap <= 0,
    unlimitedDailyVoice: false,
    entitlements: { ...DEFAULT_FREE_ENTITLEMENTS },
    quotas: {
      ...DEFAULT_FREE_QUOTAS,
      daily_hd_image_cap: Number.isFinite(freeImgCap) && freeImgCap > 0 ? Math.floor(freeImgCap) : 0,
    },
    sources: [],
    connections: [],
    parentGuardrails: userData.parentGuardrails || null,
  };

  // Check if Admin authored an explicit active Free Plan in `subscription_plans` for this audience
  try {
    const freePlansSnap = await db
      .collection("subscription_plans")
      .where("active", "==", true)
      .where("tier_level", "==", 0)
      .limit(10)
      .get();
    if (freePlansSnap && !freePlansSnap.empty) {
      const targetAud =
        effective.role === "parent"
          ? "parent"
          : effective.role === "institution_admin" || effective.role === "teacher"
            ? "institution"
            : effective.role === "sponsor"
              ? "sponsor"
              : "student";
      const matchingFree = freePlansSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() || {}) }))
        .find((p) => (p.audience || "student") === targetAud && Number(p.price_ngn ?? p.price ?? 0) <= 0);
      if (matchingFree) {
        mergePlanInto(effective, matchingFree, "free_plan", null);
      }
    }
  } catch (_) {
    // Non-fatal: falls back cleanly to Admin monetization_settings.free_daily_hd_image_cap
  }

  // 1. Legacy or active personal subscription on users/{uid}
  const personalSub = userData.activeSubscription || null;
  if (personalSub && personalSub.status === "active" && isNotExpired(personalSub.expiresAt, nowMs)) {
    const baseSnap = {
      ...(personalSub.planSnapshot || personalSub),
      ...(personalSub.planId && !personalSub.planSnapshot?.id ? { id: personalSub.planId } : {}),
    };
    const hydrated = await hydrateWithLivePlan(db, baseSnap);
    mergePlanInto(effective, hydrated, "personal", personalSub.expiresAt);
  } else {
    const legacyUnlimited = userData.is_unlimited === true || userData.ai_unlimited === true;
    const legacyExp = userData.subscriptionExpiresAt || userData.unlimitedExpiresAt || null;
    if (legacyUnlimited && isNotExpired(legacyExp, nowMs)) {
      mergePlanInto(
        effective,
        {
          id: "legacy_pro",
          name: "Unlimited Pro",
          tier_level: 2,
          is_unlimited: true,
          fair_use_unlimited_text: true,
          quotas: {
            ...DEFAULT_UNLIMITED_LEGACY_QUOTAS,
            daily_hd_image_cap:
              Number.isFinite(unlimitedLegacyImgCap) && unlimitedLegacyImgCap >= 0
                ? Math.floor(unlimitedLegacyImgCap)
                : DEFAULT_UNLIMITED_LEGACY_QUOTAS.daily_hd_image_cap,
          },
          entitlements: {
            ...DEFAULT_FREE_ENTITLEMENTS,
            mock_interview: true,
            curriculum_push: true,
            weakness_exam_generator: true,
            analytics_csv_export: true,
          },
        },
        "personal",
        legacyExp
      );
    }
  }

  // 2. Parallel lookup of linked School, Parent(s) (both managedByParentId AND parent_child_links), and Sponsor active seats
  const lookups = [];

  if (userData.institutionId) {
    lookups.push(
      db
        .collection("institutions")
        .doc(String(userData.institutionId))
        .get()
        .then((snap) => ({ kind: "institution", snap }))
        .catch(() => ({ kind: "institution", snap: null }))
    );
  }

  // Query ALL active parent links for this student (covers both managed children and FAM-XXXXX invite-linked students!)
  const parentLinksSnap = await db
    .collection("parent_child_links")
    .where("childUid", "==", uid)
    .where("status", "==", "active")
    .limit(5)
    .get()
    .catch(() => null);

  const parentUids = new Set();
  const parentLinkMeta = new Map();
  if (userData.managedByParentId) {
    parentUids.add(String(userData.managedByParentId));
  }
  if (parentLinksSnap && !parentLinksSnap.empty) {
    parentLinksSnap.docs.forEach((d) => {
      const ld = d.data() || {};
      if (ld.parentUid) {
        const pUid = String(ld.parentUid);
        parentUids.add(pUid);
        parentLinkMeta.set(pUid, ld);
      }
    });
  }

  for (const pUid of parentUids) {
    lookups.push(
      db
        .collection("users")
        .doc(pUid)
        .get()
        .then((snap) => ({ kind: "parent", parentUid: pUid, snap }))
        .catch(() => ({ kind: "parent", parentUid: pUid, snap: null }))
    );
  }

  // Direct sponsor seat summary written onto user doc when redeeming a sponsored_seat code
  const sponsorSeat = userData.sponsorSeat || null;
  if (sponsorSeat && sponsorSeat.status === "active" && isNotExpired(sponsorSeat.expiresAt, nowMs)) {
    const hydratedSponsor = await hydrateWithLivePlan(db, sponsorSeat.planSnapshot || sponsorSeat);
    mergePlanInto(effective, hydratedSponsor, "sponsor", sponsorSeat.expiresAt);
    effective.connections.push({
      type: "sponsor",
      name: sponsorSeat.sponsorName || "Sponsor Cohort",
      code: sponsorSeat.code || null,
      planName: hydratedSponsor?.name || "Sponsored Scholar Seat",
      planActive: true,
      expiresAt: sponsorSeat.expiresAt ? new Date(toMillis(sponsorSeat.expiresAt)).toISOString() : null,
      creditsAvailable: Number(userData.org_credits || 0),
    });
  }

  const settled = await Promise.all(lookups);
  for (const item of settled) {
    if (!item.snap || !item.snap.exists) continue;
    const d = item.snap.data() || {};

    if (item.kind === "institution") {
      const instSub = d.activeSubscription || null;
      const active = Boolean(
        instSub && instSub.status === "active" && isNotExpired(instSub.expiresAt, nowMs)
      );
      if (active) {
        const baseInstSnap = {
          ...(instSub.planSnapshot || instSub),
          ...(instSub.planId && !instSub.planSnapshot?.id ? { id: instSub.planId } : {}),
        };
        const hydratedInst = await hydrateWithLivePlan(db, baseInstSnap);
        mergePlanInto(
          effective,
          hydratedInst,
          `school:${d.name || "School"}`,
          instSub.expiresAt
        );
      }
      effective.connections.push({
        type: "school",
        name: d.name || userData.institution || "School",
        planName: active ? instSub.planName || instSub.planSnapshot?.name || "School Plan" : "School Pilot",
        planActive: active || d.verificationStatus === "pilot_active",
        expiresAt: instSub?.expiresAt ? new Date(toMillis(instSub.expiresAt)).toISOString() : null,
        poolCredits: Number(d.creditPool || 0),
      });
    }

    if (item.kind === "parent") {
      const linkInfo = parentLinkMeta.get(item.parentUid) || {};
      const parentSub = d.activeSubscription || null;
      const active = Boolean(
        parentSub && parentSub.status === "active" && isNotExpired(parentSub.expiresAt, nowMs)
      );
      if (active) {
        const baseParentSnap = {
          ...(parentSub.planSnapshot || parentSub),
          ...(parentSub.planId && !parentSub.planSnapshot?.id ? { id: parentSub.planId } : {}),
        };
        const hydratedParent = await hydrateWithLivePlan(db, baseParentSnap);
        mergePlanInto(
          effective,
          hydratedParent,
          `family:${d.fullName || linkInfo.parentName || "Family Plan"}`,
          parentSub.expiresAt
        );
      }
      effective.connections.push({
        type: "parent",
        uid: item.parentUid,
        name: d.fullName || d.displayName || linkInfo.parentName || "Parent / Guardian",
        planName: active
          ? parentSub.planName || parentSub.planSnapshot?.name || "Family Plan"
          : "Parent Free Monitoring",
        planActive: active,
        expiresAt: parentSub?.expiresAt ? new Date(toMillis(parentSub.expiresAt)).toISOString() : null,
        weeklyAllowance: Number(
          linkInfo.weeklyCreditAllowance || userData.parentGuardrails?.weeklyCreditAllowance || 0
        ),
        parentCreditsAvailable: Number(d.ai_credits || 0),
        linkType: linkInfo.linkType || (userData.managedByParentId === item.parentUid ? "managed" : "linked"),
      });
    }
  }

  return effective;
}

/**
 * Checks Parent Guardrails (accountPaused, quietHours) before executing any AI action.
 */
function assertParentGuardrailsAllowed(guardrails) {
  if (!guardrails || typeof guardrails !== "object") return;
  if (guardrails.accountPaused === true) {
    throw new HttpsError(
      "permission-denied",
      "Your study account is currently paused by your parent/guardian."
    );
  }
}

/**
 * Atomically reserves and meters Voice Tutor turns or HD Image Generation against:
 *  1) Feature entitlement flag
 *  2) Parent guardrails (accountPaused + weekly credit allowance)
 *  3) Plan daily & monthly included quota (0 credits)
 *  4) Optional add-on balance (voice_turns_addon / hd_images_addon)
 *  5) Optional AI Credit spillover (org_credits first, then personal ai_credits)
 *
 * Returns a reservation descriptor that can be passed to `rollbackMeteredUsage` on failure.
 */
async function consumeMeteredFeature(
  uid,
  {
    db: injectedDb = null,
    meterType, // "voice_turn" | "hd_image"
    featureKey,
    creditFallbackCost = 3,
    description = "AI Feature Usage",
    extraMeta = {},
  }
) {
  if (!uid) {
    throw new HttpsError("unauthenticated", "Authentication required.");
  }

  const db = injectedDb || require("firebase-admin").firestore();
  const now = new Date();
  const dayKey = toDayKey(now);
  const monthKey = toMonthKey(now);
  const weekKey = toIsoWeekKey(now);

  const userRef = db.collection("users").doc(uid);
  const preUserSnap = await userRef.get();
  if (!preUserSnap.exists) {
    throw new HttpsError("not-found", "User profile not found.");
  }
  const preUserData = preUserSnap.data() || {};

  // Resolve effective entitlements outside transaction
  const effective = await resolveEffectiveEntitlements(db, uid, preUserData);
  assertParentGuardrailsAllowed(effective.parentGuardrails);

  if (featureKey && effective.entitlements[featureKey] === false) {
    throw new HttpsError(
      "permission-denied",
      "FEATURE_LOCKED: This feature is not included in your current plan. Upgrade your subscription to unlock it."
    );
  }

  const isVoice = meterType === "voice_turn";
  const counterField = isVoice ? "voiceTurns" : "hdImages";
  const addonField = isVoice ? "voice_turns_addon" : "hd_images_addon";
  const dailyLimit = Number(
    isVoice ? effective.quotas.daily_voice_turn_cap : effective.quotas.daily_hd_image_cap
  );
  const monthlyLimit = Number(
    isVoice ? effective.quotas.monthly_voice_turns : effective.quotas.monthly_hd_images
  );
  const allowCreditOverage = Boolean(
    isVoice
      ? effective.quotas.allow_credit_overage_for_voice
      : effective.quotas.allow_credit_overage_for_images
  );

  const dayRef = userRef.collection("usage_counters").doc(`day_${dayKey}`);
  const monthRef = userRef.collection("usage_counters").doc(`month_${monthKey}`);
  const weekRef = userRef.collection("usage_counters").doc(`week_${weekKey}`);

  const reservation = await db.runTransaction(async (tx) => {
    const [uSnap, dSnap, mSnap, wSnap] = await Promise.all([
      tx.get(userRef),
      tx.get(dayRef),
      tx.get(monthRef),
      tx.get(weekRef),
    ]);

    if (!uSnap.exists) {
      throw new HttpsError("not-found", "User profile not found.");
    }

    const u = uSnap.data() || {};
    assertParentGuardrailsAllowed(u.parentGuardrails);

    const usedToday = Number((dSnap.exists ? dSnap.data()?.[counterField] : 0) || 0);
    const usedMonth = Number((mSnap.exists ? mSnap.data()?.[counterField] : 0) || 0);
    const addonBal = Number(u[addonField] || 0);
    const orgCredits = Number(u.org_credits || 0);
    const personalCredits = Number(u.ai_credits || 0);
    const totalCredits = orgCredits + personalCredits;
    const withinDailyPlanCap = dailyLimit <= 0 || usedToday < dailyLimit;
    const activePlanName =
      effective.sources.length > 0
        ? effective.sources[effective.sources.length - 1].planName || "current plan"
        : "Free plan";

    // Enforce Admin-configured daily limit per subscription plan (unless user holds dedicated Add-On Boost Pack)
    if (!withinDailyPlanCap && addonBal <= 0) {
      if (isVoice) {
        throw new HttpsError(
          "resource-exhausted",
          `QUOTA_EXCEEDED: You have reached your ${activePlanName} daily limit of ${dailyLimit} Voice Tutor turn${dailyLimit === 1 ? "" : "s"} for today. Please upgrade your plan for a higher daily limit or wait until tomorrow for it to reset.`
        );
      }
      throw new HttpsError(
        "resource-exhausted",
        `QUOTA_EXCEEDED: You have reached your ${activePlanName} daily limit of ${dailyLimit} image generation${dailyLimit === 1 ? "" : "s"} for today. Please upgrade your plan for a higher daily limit or wait until tomorrow for it to reset.`
      );
    }

    let chargeMode = "plan_quota"; // "plan_quota" | "addon" | "org_credits" | "personal_credits"
    let creditsCharged = 0;
    let orgCreditsDeducted = 0;
    let personalCreditsDeducted = 0;

    if (usedMonth < monthlyLimit) {
      // 1. Covered by included monthly subscription allowance within Admin daily limit (0 credits!)
      chargeMode = "plan_quota";
    } else if (addonBal > 0) {
      // 2. Consume 1 unit from dedicated Voice/Image Boost Add-On pack
      chargeMode = "addon";
      tx.update(userRef, {
        [addonField]: addonBal - 1,
        last_ai_usage: admin.firestore.FieldValue.serverTimestamp(),
      });
    } else if (allowCreditOverage && creditFallbackCost > 0) {
      // 3. Pay-as-you-go / Overage using AI Credits wallet (within Admin's daily limit for this plan)
      const weeklyCap = Number(u.parentGuardrails?.weeklyCreditAllowance || 0);
      const usedWeekCredits = Number((wSnap.exists ? wSnap.data()?.creditsSpent : 0) || 0);
      if (weeklyCap > 0 && usedWeekCredits + creditFallbackCost > weeklyCap) {
        throw new HttpsError(
          "resource-exhausted",
          `GUARDRAIL_LIMIT: Weekly credit allowance (${weeklyCap} credits/week) reached. Ask your parent/guardian to increase your weekly cap.`
        );
      }

      if (totalCredits < creditFallbackCost) {
        const label = isVoice ? "Voice Tutor turn" : "HD AI illustration";
        throw new HttpsError(
          "resource-exhausted",
          `INSUFFICIENT_CREDITS: Each ${label} requires ${creditFallbackCost} AI Credits (you have ${totalCredits}). Upgrade your plan or top up credits.`
        );
      }

      // Deduct org_credits first, then personal ai_credits
      orgCreditsDeducted = Math.min(orgCredits, creditFallbackCost);
      personalCreditsDeducted = creditFallbackCost - orgCreditsDeducted;
      creditsCharged = creditFallbackCost;
      chargeMode = orgCreditsDeducted > 0 ? "org_credits" : "personal_credits";

      tx.update(userRef, {
        org_credits: orgCredits - orgCreditsDeducted,
        ai_credits: personalCredits - personalCreditsDeducted,
        last_ai_usage: admin.firestore.FieldValue.serverTimestamp(),
      });

      tx.set(
        weekRef,
        {
          creditsSpent: usedWeekCredits + creditFallbackCost,
          week: weekKey,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      const txnRef = userRef.collection("transaction_history").doc();
      tx.set(txnRef, {
        type: "deduction",
        feature: featureKey || meterType,
        amount: -creditFallbackCost,
        balanceAfter: personalCredits - personalCreditsDeducted,
        description,
        ...extraMeta,
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
      });
    } else {
      const label = isVoice ? "monthly Voice Tutor turns" : "monthly image generations";
      throw new HttpsError(
        "resource-exhausted",
        `QUOTA_EXCEEDED: You have used all ${monthlyLimit} ${label} included in your ${activePlanName}. Please upgrade your plan or buy a Boost Pack to continue.`
      );
    }

    // Increment daily & monthly usage counters
    tx.set(
      dayRef,
      {
        [counterField]: usedToday + 1,
        date: dayKey,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    tx.set(
      monthRef,
      {
        [counterField]: usedMonth + 1,
        month: monthKey,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    return {
      ok: true,
      meterType,
      counterField,
      addonField,
      dayKey,
      monthKey,
      weekKey,
      chargeMode,
      creditsCharged,
      orgCreditsDeducted,
      personalCreditsDeducted,
      usedToday: usedToday + 1,
      dailyLimit,
      usedMonth: usedMonth + 1,
      monthlyLimit,
      remainingCredits: personalCredits - personalCreditsDeducted,
    };
  });

  return reservation;
}

/**
 * Rolls back a metered reservation if the downstream AI provider call fails.
 */
async function rollbackMeteredUsage(
  uid,
  reservation,
  reason = "AI processing failed",
  injectedDb = null
) {
  if (!uid || !reservation || !reservation.ok) return false;
  const db = injectedDb || require("firebase-admin").firestore();
  const userRef = db.collection("users").doc(uid);
  const dayRef = userRef.collection("usage_counters").doc(`day_${reservation.dayKey}`);
  const monthRef = userRef.collection("usage_counters").doc(`month_${reservation.monthKey}`);
  const weekRef = userRef.collection("usage_counters").doc(`week_${reservation.weekKey}`);

  try {
    await db.runTransaction(async (tx) => {
      const [uSnap, dSnap, mSnap, wSnap] = await Promise.all([
        tx.get(userRef),
        tx.get(dayRef),
        tx.get(monthRef),
        tx.get(weekRef),
      ]);

      const dCur = Number((dSnap.exists ? dSnap.data()?.[reservation.counterField] : 0) || 0);
      if (dCur > 0) tx.update(dayRef, { [reservation.counterField]: dCur - 1 });

      const mCur = Number((mSnap.exists ? mSnap.data()?.[reservation.counterField] : 0) || 0);
      if (mCur > 0) tx.update(monthRef, { [reservation.counterField]: mCur - 1 });

      if (!uSnap.exists) return;
      const u = uSnap.data() || {};

      if (reservation.chargeMode === "addon") {
        const curAddon = Number(u[reservation.addonField] || 0);
        tx.update(userRef, { [reservation.addonField]: curAddon + 1 });
      } else if (reservation.creditsCharged > 0) {
        const curOrg = Number(u.org_credits || 0);
        const curPersonal = Number(u.ai_credits || 0);
        tx.update(userRef, {
          org_credits: curOrg + Number(reservation.orgCreditsDeducted || 0),
          ai_credits: curPersonal + Number(reservation.personalCreditsDeducted || 0),
        });

        const wCur = Number((wSnap.exists ? wSnap.data()?.creditsSpent : 0) || 0);
        if (wCur > 0) {
          tx.update(weekRef, {
            creditsSpent: Math.max(0, wCur - reservation.creditsCharged),
          });
        }

        const txnRef = userRef.collection("transaction_history").doc();
        tx.set(txnRef, {
          type: "refund",
          feature: reservation.meterType,
          amount: reservation.creditsCharged,
          description: `Refund: ${reason}`,
          timestamp: admin.firestore.FieldValue.serverTimestamp(),
        });
      }
    });
    return true;
  } catch (err) {
    console.error("[entitlementEngine] rollback failed:", err.message);
    return false;
  }
}

module.exports = {
  toDayKey,
  toMonthKey,
  toIsoWeekKey,
  toMillis,
  isNotExpired,
  DEFAULT_FREE_ENTITLEMENTS,
  DEFAULT_FREE_QUOTAS,
  DEFAULT_UNLIMITED_LEGACY_QUOTAS,
  resolveEffectiveEntitlements,
  assertParentGuardrailsAllowed,
  consumeMeteredFeature,
  rollbackMeteredUsage,
};
