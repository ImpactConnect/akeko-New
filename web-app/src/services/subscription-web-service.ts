"use client";

import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  where,
} from "firebase/firestore";
import { callCloudFunction, getFirebaseDb } from "@/lib/firebase/client";
import {
  fetchPublicSubscriptionPlans,
  groupSubscriptionPlans,
  normalizePublicSubscriptionPlan,
  type PublicPricingCatalog,
} from "@/lib/firebase/public-firestore";
import type {
  AkekoUser,
  CoverageConnectionItem,
  EffectiveSubscriptionStatus,
  PlanAudience,
  SubscriptionPlan,
} from "@/types/models";

declare global {
  interface Window {
    PaystackPop?: {
      new (): {
        resumeTransaction: (
          accessCode: string,
          callbacks?: {
            onSuccess?: (transaction: { reference?: string }) => void;
            onCancel?: () => void;
            onError?: (err: { message?: string }) => void;
          }
        ) => void;
      };
      setup?: (config: Record<string, unknown>) => { openIframe: () => void };
    };
  }
}

export interface WalletTransactionItem {
  id: string;
  type: string;
  amount: number;
  description: string;
  planName?: string;
  pricePaid?: number;
  reference?: string;
  timestampIso: string | null;
}

export function roleToPlanAudience(role?: string): PlanAudience {
  const r = String(role || "student").toLowerCase();
  if (r === "parent") return "parent";
  if (r === "institution_admin" || r === "teacher") return "institution";
  if (r === "sponsor") return "sponsor";
  return "student";
}

export type PublishedPlansCatalog = PublicPricingCatalog;

export async function fetchAllPublishedPlans(): Promise<PublishedPlansCatalog> {
  // Fast path: Firestore REST API avoids client App Check / IndexedDB stalls
  const restCatalog = await fetchPublicSubscriptionPlans(8000);
  if (restCatalog.allPlans.length > 0) {
    return restCatalog;
  }

  // Fallback: Firebase Web SDK (useful when offline cache has plans)
  const db = getFirebaseDb();
  let docsList: SubscriptionPlan[] = [];

  const subSnap = await getDocs(
    query(collection(db, "subscription_plans"), where("active", "==", true))
  );

  if (!subSnap.empty) {
    docsList = subSnap.docs
      .map((d) => normalizePublicSubscriptionPlan(d.id, d.data() as Record<string, unknown>))
      .filter((p) => p.is_public !== false);
  } else {
    const legacySnap = await getDocs(
      query(collection(db, "credit_plans"), where("active", "==", true))
    );
    docsList = legacySnap.docs
      .map((d) => normalizePublicSubscriptionPlan(d.id, d.data() as Record<string, unknown>))
      .filter((p) => p.is_public !== false);
  }

  return groupSubscriptionPlans(docsList, 50, 5);
}

export async function fetchPublishedPlansForRole(role?: string): Promise<{
  primaryPlans: SubscriptionPlan[];
  addonPlans: SubscriptionPlan[];
}> {
  const targetAudience = roleToPlanAudience(role);
  const catalog = await fetchAllPublishedPlans();

  return {
    primaryPlans: catalog.byAudience[targetAudience],
    addonPlans: catalog.addonPlans,
  };
}

function tsToIso(ts: unknown): string | null {
  if (!ts) return null;
  const obj = ts as { toDate?: () => Date; seconds?: number; _seconds?: number };
  if (typeof obj.toDate === "function") return obj.toDate().toISOString();
  if (typeof obj.seconds === "number") return new Date(obj.seconds * 1000).toISOString();
  if (typeof obj._seconds === "number") return new Date(obj._seconds * 1000).toISOString();
  if (typeof ts === "string") return ts;
  return null;
}

function isFutureIso(iso: string | null): boolean {
  if (!iso) return true;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms > Date.now() : true;
}

/**
 * Direct Firestore fallback resolver so `/credits` ALWAYS shows accurate
 * personal plan status, usage counters, and Parent / School / Sponsor connections
 * even if callable functions are cold or not yet deployed.
 */
async function buildClientFallbackStatus(
  uid: string,
  profile: AkekoUser | null
): Promise<EffectiveSubscriptionStatus> {
  const db = getFirebaseDb();
  const now = new Date();
  const dayKey = now.toISOString().slice(0, 10);
  const monthKey = now.toISOString().slice(0, 7);

  const [userRes, dayRes, monthRes, parentLinksRes, monRes] = await Promise.allSettled([
    getDoc(doc(db, "users", uid)),
    getDoc(doc(db, "users", uid, "usage_counters", `day_${dayKey}`)),
    getDoc(doc(db, "users", uid, "usage_counters", `month_${monthKey}`)),
    getDocs(
      query(
        collection(db, "parent_child_links"),
        where("childUid", "==", uid),
        where("status", "==", "active")
      )
    ),
    getDoc(doc(db, "app_config", "monetization_settings")),
  ]);

  const u = (userRes.status === "fulfilled" && userRes.value.exists()
    ? userRes.value.data()
    : {}) as Record<string, unknown>;
  const dayData = (dayRes.status === "fulfilled" && dayRes.value.exists()
    ? dayRes.value.data()
    : {}) as Record<string, unknown>;
  const monthData = (monthRes.status === "fulfilled" && monthRes.value.exists()
    ? monthRes.value.data()
    : {}) as Record<string, unknown>;
  const monData = (monRes.status === "fulfilled" && monRes.value.exists()
    ? monRes.value.data()
    : {}) as Record<string, unknown>;

  const freeImgCap = Number(monData.free_daily_hd_image_cap ?? 2);
  const unlimitedLegacyImgCap = Number(monData.unlimited_daily_hd_image_cap ?? 5);

  const role = String(u.role || profile?.role || "student").toLowerCase();
  const sources: EffectiveSubscriptionStatus["sources"] = [];
  const connections: CoverageConnectionItem[] = [];

  let tierLevel = 0;
  let hasActivePaidPlan = false;
  let fairUseUnlimitedText = false;
  let unlimitedDailyImages = Number.isFinite(freeImgCap) && freeImgCap <= 0;
  let unlimitedDailyVoice = false;
  const quotas = {
    monthly_ai_credits: 0,
    monthly_voice_turns: 5,
    daily_voice_turn_cap: 5,
    monthly_hd_images: 0,
    daily_hd_image_cap: Number.isFinite(freeImgCap) && freeImgCap > 0 ? Math.floor(freeImgCap) : 0,
    daily_text_turn_fair_use: 150,
  };

  const applyPlanQuotas = (snapObj: Record<string, unknown>, sourceLabel: string, expIso: string | null) => {
    const q = (snapObj.quotas || {}) as Record<string, unknown>;
    quotas.monthly_ai_credits = Math.max(quotas.monthly_ai_credits, Number(q.monthly_ai_credits || 0));
    quotas.monthly_voice_turns = Math.max(quotas.monthly_voice_turns, Number(q.monthly_voice_turns || 0));
    quotas.monthly_hd_images = Math.max(quotas.monthly_hd_images, Number(q.monthly_hd_images || 0));
    if (q.daily_voice_turn_cap !== undefined && q.daily_voice_turn_cap !== null) {
      const dv = Number(q.daily_voice_turn_cap);
      if (dv <= 0) {
        unlimitedDailyVoice = true;
        quotas.daily_voice_turn_cap = 0;
      } else if (!unlimitedDailyVoice) {
        quotas.daily_voice_turn_cap = Math.max(quotas.daily_voice_turn_cap, dv);
      }
    }
    if (q.daily_hd_image_cap !== undefined && q.daily_hd_image_cap !== null) {
      const di = Number(q.daily_hd_image_cap);
      if (di <= 0) {
        unlimitedDailyImages = true;
        quotas.daily_hd_image_cap = 0;
      } else if (!unlimitedDailyImages) {
        quotas.daily_hd_image_cap = Math.max(quotas.daily_hd_image_cap, di);
      }
    }
    quotas.daily_text_turn_fair_use = Math.max(
      quotas.daily_text_turn_fair_use,
      Number(q.daily_text_turn_fair_use || 150)
    );
    const tl = Number(snapObj.tier_level ?? snapObj.tierLevel ?? 1);
    if (tl > tierLevel) tierLevel = tl;
    if (tl > 0 || snapObj.is_unlimited === true) hasActivePaidPlan = true;
    if (snapObj.fair_use_unlimited_text === true || snapObj.is_unlimited === true || tl >= 2) {
      fairUseUnlimitedText = true;
    }
    sources.push({
      source: sourceLabel,
      planId: snapObj.id ? String(snapObj.id) : null,
      planName: String(snapObj.name || snapObj.planName || sourceLabel),
      tierLevel: tl,
      expiresAt: expIso,
    });
  };

  // 1. Personal active subscription or legacy unlimited flag
  const activeSub = u.activeSubscription as Record<string, unknown> | undefined;
  const subExpIso = tsToIso(activeSub?.expiresAt || u.subscriptionExpiresAt);
  if (activeSub && activeSub.status === "active" && isFutureIso(subExpIso)) {
    applyPlanQuotas(
      (activeSub.planSnapshot as Record<string, unknown>) || activeSub,
      "personal",
      subExpIso
    );
  } else if ((u.is_unlimited === true || u.ai_unlimited === true || profile?.is_unlimited) && isFutureIso(subExpIso)) {
    hasActivePaidPlan = true;
    fairUseUnlimitedText = true;
    tierLevel = 2;
    quotas.monthly_voice_turns = 120;
    quotas.daily_voice_turn_cap = 20;
    quotas.monthly_hd_images = 45;
    quotas.daily_hd_image_cap =
      Number.isFinite(unlimitedLegacyImgCap) && unlimitedLegacyImgCap >= 0
        ? Math.floor(unlimitedLegacyImgCap)
        : 5;
    quotas.daily_text_turn_fair_use = 200;
    sources.push({
      source: "personal",
      planId: "unlimited",
      planName: "Unlimited Plan",
      tierLevel: 2,
      expiresAt: subExpIso,
    });
  }

  // 2. Parent / Family connections
  const parentIds = new Set<string>();
  const linkMeta = new Map<string, Record<string, unknown>>();
  if (typeof u.managedByParentId === "string" && u.managedByParentId) {
    parentIds.add(u.managedByParentId);
  }
  if (parentLinksRes.status === "fulfilled") {
    parentLinksRes.value.docs.forEach((d) => {
      const ld = d.data() as Record<string, unknown>;
      if (typeof ld.parentUid === "string" && ld.parentUid) {
        parentIds.add(ld.parentUid);
        linkMeta.set(ld.parentUid, ld);
      }
    });
  }

  for (const pUid of parentIds) {
    try {
      const pSnap = await getDoc(doc(db, "users", pUid));
      const pd = (pSnap.exists() ? pSnap.data() : {}) as Record<string, unknown>;
      const lm = linkMeta.get(pUid) || {};
      const pSub = pd.activeSubscription as Record<string, unknown> | undefined;
      const pExp = tsToIso(pSub?.expiresAt);
      const pActive = Boolean(pSub && pSub.status === "active" && isFutureIso(pExp));
      if (pActive && pSub) {
        applyPlanQuotas(
          (pSub.planSnapshot as Record<string, unknown>) || pSub,
          `family:${String(pd.fullName || lm.parentName || "Family Plan")}`,
          pExp
        );
      }
      const guardrails = (u.parentGuardrails || {}) as Record<string, unknown>;
      connections.push({
        type: "parent",
        uid: pUid,
        name: String(pd.fullName || pd.displayName || lm.parentName || "Parent / Guardian"),
        planName: pActive
          ? String(pSub?.planName || "Family Plan")
          : "Linked Family Account",
        planActive: pActive,
        expiresAt: pExp,
        weeklyAllowance: Number(lm.weeklyCreditAllowance || guardrails.weeklyCreditAllowance || 0),
        parentCreditsAvailable: Number(pd.ai_credits || 0),
        linkType: String(lm.linkType || "linked"),
      });
    } catch {
      // ignore individual parent lookup error
    }
  }

  // 3. School / Institution connection
  const instId = typeof u.institutionId === "string" ? u.institutionId : profile?.institutionId;
  if (instId) {
    try {
      const iSnap = await getDoc(doc(db, "institutions", instId));
      if (iSnap.exists()) {
        const idata = iSnap.data() as Record<string, unknown>;
        const iSub = idata.activeSubscription as Record<string, unknown> | undefined;
        const iExp = tsToIso(iSub?.expiresAt || idata.subscriptionExpiresAt);
        const iActive = Boolean(iSub && iSub.status === "active" && isFutureIso(iExp));
        if (iActive && iSub) {
          applyPlanQuotas(
            (iSub.planSnapshot as Record<string, unknown>) || iSub,
            `school:${String(idata.name || "School")}`,
            iExp
          );
        }
        connections.push({
          type: "school",
          name: String(idata.name || profile?.institution || "School"),
          planName: iActive
            ? String(iSub?.planName || idata.activePlanName || "School Plan")
            : "School Pilot",
          planActive: iActive || idata.verificationStatus === "pilot_active",
          expiresAt: iExp,
          poolCredits: Number(idata.creditPool || 0),
        });
      }
    } catch {
      // ignore
    }
  }

  // 4. Sponsor Cohort Seat connection
  const sponsorSeat = u.sponsorSeat as Record<string, unknown> | undefined;
  const spExp = tsToIso(sponsorSeat?.expiresAt);
  if (sponsorSeat && sponsorSeat.status === "active" && isFutureIso(spExp)) {
    applyPlanQuotas(
      (sponsorSeat.planSnapshot as Record<string, unknown>) || sponsorSeat,
      "sponsor",
      spExp
    );
    connections.push({
      type: "sponsor",
      name: String(sponsorSeat.sponsorName || "Sponsor Cohort"),
      code: sponsorSeat.code ? String(sponsorSeat.code) : null,
      planName: String(
        ((sponsorSeat.planSnapshot as Record<string, unknown>) || {}).name ||
          "Sponsored Scholar Seat"
      ),
      planActive: true,
      expiresAt: spExp,
      creditsAvailable: Number(u.org_credits || 0),
    });
  }

  return {
    ok: true,
    role,
    tierLevel,
    hasActivePaidPlan,
    fairUseUnlimitedText,
    sources,
    connections,
    entitlements: {},
    quotas,
    wallets: {
      personalCredits: Number(u.ai_credits ?? profile?.ai_credits ?? 0),
      orgCredits: Number(u.org_credits || 0),
      voiceTurnsAddon: Number(u.voice_turns_addon || 0),
      hdImagesAddon: Number(u.hd_images_addon || 0),
    },
    usage: {
      dayKey,
      monthKey,
      voiceTurnsToday: Number(dayData.voiceTurns || 0),
      voiceTurnsMonth: Number(monthData.voiceTurns || 0),
      hdImagesToday: Number(dayData.hdImages || 0),
      hdImagesMonth: Number(monthData.hdImages || 0),
      textTurnsToday: Number(dayData.textTurns || 0),
    },
    seatSummary: null,
  };
}

export async function fetchEffectiveSubscriptionStatus(
  uid?: string,
  profile?: AkekoUser | null
): Promise<EffectiveSubscriptionStatus> {
  try {
    const fn = callCloudFunction<Record<string, never>, EffectiveSubscriptionStatus>(
      "getEffectiveSubscriptionStatus"
    );
    const res = await fn({});
    if (res.data?.ok) return res.data;
  } catch {
    // Fall back gracefully to direct Firestore resolution
  }
  if (uid) {
    return buildClientFallbackStatus(uid, profile || null);
  }
  throw new Error("Could not resolve subscription status.");
}

export async function fetchUserTransactions(uid: string): Promise<WalletTransactionItem[]> {
  const db = getFirebaseDb();
  const snap = await getDocs(
    query(
      collection(db, "users", uid, "transaction_history"),
      orderBy("timestamp", "desc"),
      limit(20)
    )
  );
  return snap.docs.map((d) => {
    const raw = d.data() || {};
    const ts = raw.timestamp as { toDate?: () => Date } | undefined;
    return {
      id: d.id,
      type: String(raw.type || "credit"),
      amount: Number(raw.amount || 0),
      description: String(raw.description || "Account transaction"),
      planName: raw.plan_name ? String(raw.plan_name) : undefined,
      pricePaid: typeof raw.price_paid === "number" ? raw.price_paid : undefined,
      reference: raw.reference ? String(raw.reference) : undefined,
      timestampIso: ts?.toDate ? ts.toDate().toISOString() : null,
    };
  });
}

export async function redeemSponsorOrVoucherCode(code: string): Promise<{
  success: boolean;
  message?: string;
  credits_added?: number;
  code_type?: string;
}> {
  const fn = callCloudFunction<
    { code: string },
    { success: boolean; message?: string; credits_added?: number; code_type?: string }
  >("redeemSponsorCode");
  const res = await fn({ code: code.trim().toUpperCase() });
  return res.data;
}

export async function validateCheckoutPromoCode(code: string): Promise<{
  valid: boolean;
  discountPercent: number;
  normalizedCode: string;
  message: string;
}> {
  const normalized = code.trim().toUpperCase();
  if (!normalized) {
    return { valid: false, discountPercent: 0, normalizedCode: "", message: "" };
  }
  const fn = callCloudFunction<
    { code: string },
    { valid: boolean; discountPercent: number; normalizedCode: string; message: string }
  >("validateCheckoutPromoCode");
  const res = await fn({ code: normalized });
  return {
    valid: Boolean(res.data?.valid),
    discountPercent: Number(res.data?.discountPercent || 0),
    normalizedCode: String(res.data?.normalizedCode || normalized),
    message: String(res.data?.message || ""),
  };
}

export async function createSponsorCohortClaimCode(payload: {
  code?: string;
  cohortName?: string;
  maxUses: number;
  description?: string;
}): Promise<{ ok: boolean; code: string; maxUses: number; remainingUnallocatedSeats: number }> {
  const fn = callCloudFunction<
    typeof payload,
    { ok: boolean; code: string; maxUses: number; remainingUnallocatedSeats: number }
  >("createSponsorCohortCode");
  const res = await fn(payload);
  return res.data;
}

async function resolvePaystackPublicKey(): Promise<string> {
  const envKey = process.env.NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY;
  if (envKey && envKey.trim()) return envKey.trim();

  try {
    const db = getFirebaseDb();
    const cfg = await getDoc(doc(db, "config", "payment_public"));
    const key = cfg.data()?.paystackPublicKey || cfg.data()?.publicKey;
    if (typeof key === "string" && key.trim()) return key.trim();
  } catch {
    // ignore
  }
  return "";
}

function loadPaystackScript(src = "https://js.paystack.co/v2/inline.js"): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("Browser required"));
  if (window.PaystackPop) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      reject(new Error("Timed out loading Paystack checkout. Please check your connection and retry."));
    }, 15_000);

    const cleanup = () => window.clearTimeout(timeoutId);
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`);
    if (existing) {
      if (window.PaystackPop) {
        cleanup();
        resolve();
        return;
      }
      existing.addEventListener(
        "load",
        () => {
          cleanup();
          resolve();
        },
        { once: true }
      );
      existing.addEventListener(
        "error",
        () => {
          cleanup();
          reject(new Error("Could not load Paystack checkout script."));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.onload = () => {
      cleanup();
      resolve();
    };
    script.onerror = () => {
      cleanup();
      reject(new Error("Could not load Paystack checkout script."));
    };
    document.body.appendChild(script);
  });
}

export async function launchPaystackWebCheckout(params: {
  email: string;
  amountNgn: number;
  currency: string;
  planId: string;
  userId: string;
  promoCode?: string;
  onSuccess: (verification: Record<string, unknown>) => void;
  onError: (message: string) => void;
  onClose?: () => void;
}): Promise<void> {
  const verifyFn = callCloudFunction<
    { reference: string; plan_id: string; promo_code?: string },
    Record<string, unknown>
  >("verifyPaystackPayment");

  const handleVerifiedSuccess = (txRef: string) => {
    verifyFn({
      reference: txRef,
      plan_id: params.planId,
      promo_code: params.promoCode || undefined,
    })
      .then((res) => params.onSuccess(res.data || {}))
      .catch((err: unknown) => {
        params.onError(
          err instanceof Error
            ? err.message
            : "Payment succeeded, but verification failed. Contact support with ref: " + txRef
        );
      });
  };

  // Preferred secure path: initialize transaction server-side so price & promo are locked in access_code
  try {
    const initFn = callCloudFunction<
      { plan_id: string; promo_code?: string },
      {
        ok: boolean;
        reference: string;
        accessCode: string;
        authorizationUrl?: string;
        amountKobo: number;
        currency: string;
      }
    >("initializePaystackCheckout");
    const initRes = await initFn({
      plan_id: params.planId,
      promo_code: params.promoCode || undefined,
    });

    if (initRes.data?.accessCode) {
      await loadPaystackScript("https://js.paystack.co/v2/inline.js");
      if (window.PaystackPop) {
        const popup = new window.PaystackPop();
        if (typeof popup.resumeTransaction === "function") {
          popup.resumeTransaction(initRes.data.accessCode, {
            onSuccess: (tx) => handleVerifiedSuccess(tx?.reference || initRes.data.reference),
            onCancel: () => params.onClose?.(),
            onError: (err) => params.onError(err?.message || "Paystack checkout could not complete."),
          });
          return;
        }
      }
      if (initRes.data.authorizationUrl) {
        window.location.assign(initRes.data.authorizationUrl);
        return;
      }
    }
  } catch (err: unknown) {
    const code = String((err as { code?: string })?.code || "");
    // Only fall back to legacy inline v1 if the new callable isn't deployed yet
    if (!code.includes("not-found") && !code.includes("unimplemented")) {
      params.onError(err instanceof Error ? err.message : "Could not initialize checkout.");
      return;
    }
  }

  // Fallback path (still verified server-side by verifyPaystackPayment)
  const publicKey = await resolvePaystackPublicKey();
  if (!publicKey) {
    params.onError(
      "Paystack public key is not configured yet. Set NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY or config/payment_public.paystackPublicKey."
    );
    return;
  }

  try {
    await loadPaystackScript("https://js.paystack.co/v1/inline.js");
  } catch (err) {
    params.onError(err instanceof Error ? err.message : "Could not load Paystack checkout.");
    return;
  }

  if (!window.PaystackPop || typeof window.PaystackPop.setup !== "function") {
    params.onError("Paystack checkout unavailable in this browser.");
    return;
  }

  const ref = `AKEKO_${params.userId.slice(0, 6)}_${Date.now()}`;
  const handler = window.PaystackPop.setup({
    key: publicKey,
    email: params.email,
    amount: Math.round(params.amountNgn * 100),
    currency: params.currency || "NGN",
    ref,
    metadata: {
      user_id: params.userId,
      plan_id: params.planId,
      promo_code: params.promoCode || "",
    },
    callback: (response: { reference?: string }) => {
      handleVerifiedSuccess(response?.reference || ref);
    },
    onClose: () => {
      params.onClose?.();
    },
  });

  handler.openIframe();
}
