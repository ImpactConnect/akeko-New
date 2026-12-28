"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  CreditCard,
  Image as ImageIcon,
  Loader2,
  Mic,
  Plus,
  Receipt,
  ShieldCheck,
  Sparkles,
  Tag,
  Ticket,
  Users,
  Zap,
} from "lucide-react";
import { useAuth } from "@/components/providers/app-providers";
import {
  createSponsorCohortClaimCode,
  fetchEffectiveSubscriptionStatus,
  fetchPublishedPlansForRole,
  fetchUserTransactions,
  launchPaystackWebCheckout,
  redeemSponsorOrVoucherCode,
  roleToPlanAudience,
  validateCheckoutPromoCode,
  type WalletTransactionItem,
} from "@/services/subscription-web-service";
import type { EffectiveSubscriptionStatus, SubscriptionPlan } from "@/types/models";

function formatCycleLabel(cycle: string, validityDays: number): string {
  if (cycle === "free") return "Free";
  if (cycle === "one_time") return "One-Time";
  if (cycle === "monthly") return "/ month";
  if (cycle === "termly") return `/ term (${validityDays}d)`;
  if (cycle === "annual") return "/ year";
  return `/ ${validityDays}d`;
}

export default function CreditsWalletPage() {
  const { profile, firebaseUser } = useAuth();
  const roleKey = String(profile?.role || "student").toLowerCase();
  const audience = roleToPlanAudience(roleKey);
  const isStudent = audience === "student";
  const isSponsor = audience === "sponsor";

  const [loading, setLoading] = useState(true);
  const [primaryPlans, setPrimaryPlans] = useState<SubscriptionPlan[]>([]);
  const [addonPlans, setAddonPlans] = useState<SubscriptionPlan[]>([]);
  const [activeCatalogTab, setActiveCatalogTab] = useState<"plans" | "addons">("plans");
  const [status, setStatus] = useState<EffectiveSubscriptionStatus | null>(null);
  const [transactions, setTransactions] = useState<WalletTransactionItem[]>([]);

  // Sponsor / voucher code redemption (student)
  const [voucherCode, setVoucherCode] = useState("");
  const [redeeming, setRedeeming] = useState(false);

  // Checkout promo discount
  const [promoInput, setPromoInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState<{
    code: string;
    discountPercent: number;
  } | null>(null);
  const [checkingPromo, setCheckingPromo] = useState(false);

  // Sponsor self-service cohort code generator
  const [cohortModalOpen, setCohortModalOpen] = useState(false);
  const [newCohortCode, setNewCohortCode] = useState("");
  const [newCohortName, setNewCohortName] = useState("");
  const [newCohortSeats, setNewCohortSeats] = useState("");
  const [creatingCohortCode, setCreatingCohortCode] = useState(false);

  // Checkout & feedback
  const [payingPlanId, setPayingPlanId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const loadBillingData = useCallback(async () => {
    setLoading(true);
    try {
      const [plansRes, statusRes, txRes] = await Promise.allSettled([
        fetchPublishedPlansForRole(roleKey),
        firebaseUser
          ? fetchEffectiveSubscriptionStatus(firebaseUser.uid, profile)
          : Promise.resolve(null),
        firebaseUser ? fetchUserTransactions(firebaseUser.uid) : Promise.resolve([]),
      ]);

      if (plansRes.status === "fulfilled") {
        setPrimaryPlans(plansRes.value.primaryPlans);
        setAddonPlans(plansRes.value.addonPlans);
      }
      if (statusRes.status === "fulfilled" && statusRes.value) {
        setStatus(statusRes.value);
      }
      if (txRes.status === "fulfilled") {
        setTransactions(txRes.value);
      }
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, profile, roleKey]);

  useEffect(() => {
    void loadBillingData();
  }, [loadBillingData]);

  const handleRedeemCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voucherCode.trim() || !firebaseUser) return;
    setRedeeming(true);
    setFeedback(null);
    try {
      const res = await redeemSponsorOrVoucherCode(voucherCode);
      setVoucherCode("");
      setFeedback({
        type: "ok",
        text: res.message || "Code redeemed successfully.",
      });
      await loadBillingData();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Could not redeem code.",
      });
    } finally {
      setRedeeming(false);
    }
  };

  const handleApplyPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoInput.trim()) return;
    setCheckingPromo(true);
    setFeedback(null);
    try {
      const res = await validateCheckoutPromoCode(promoInput);
      if (res.valid) {
        setAppliedPromo({
          code: res.normalizedCode,
          discountPercent: res.discountPercent,
        });
        setFeedback({ type: "ok", text: res.message });
      } else {
        setAppliedPromo(null);
        setFeedback({ type: "err", text: res.message });
      }
    } catch (err) {
      setAppliedPromo(null);
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Could not validate promo code right now.",
      });
    } finally {
      setCheckingPromo(false);
    }
  };

  const handlePayPlan = async (plan: SubscriptionPlan) => {
    if (!firebaseUser) {
      setFeedback({ type: "err", text: "Sign in to activate a plan." });
      return;
    }
    const email = profile?.email || firebaseUser.email || "";
    if (!email) {
      setFeedback({ type: "err", text: "An email address is required for checkout." });
      return;
    }

    const basePrice = Number(plan.price_ngn || 0);
    const finalPrice = appliedPromo
      ? Math.max(100, Math.round(basePrice * (1 - appliedPromo.discountPercent / 100)))
      : basePrice;

    setPayingPlanId(plan.id);
    setFeedback(null);

    await launchPaystackWebCheckout({
      email,
      amountNgn: finalPrice,
      currency: plan.currency || "NGN",
      planId: plan.id,
      userId: firebaseUser.uid,
      promoCode: appliedPromo?.code,
      onSuccess: async () => {
        setPayingPlanId(null);
        setAppliedPromo(null);
        setPromoInput("");
        setFeedback({
          type: "ok",
          text: `${plan.name} activated successfully.`,
        });
        await loadBillingData();
      },
      onError: (msg) => {
        setPayingPlanId(null);
        setFeedback({ type: "err", text: msg });
      },
      onClose: () => {
        setPayingPlanId(null);
      },
    });
  };

  const handleCreateSponsorCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const seats = Number(newCohortSeats);
    if (!Number.isFinite(seats) || seats < 1) {
      setFeedback({ type: "err", text: "Enter a valid number of seats." });
      return;
    }
    setCreatingCohortCode(true);
    setFeedback(null);
    try {
      const res = await createSponsorCohortClaimCode({
        code: newCohortCode.trim() || undefined,
        cohortName: newCohortName.trim() || undefined,
        maxUses: seats,
      });
      setCohortModalOpen(false);
      setNewCohortCode("");
      setNewCohortName("");
      setNewCohortSeats("");
      setFeedback({
        type: "ok",
        text: `Cohort Claim Code ${res.code} created for ${res.maxUses} scholar(s).`,
      });
      await loadBillingData();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Could not generate cohort code.",
      });
    } finally {
      setCreatingCohortCode(false);
    }
  };

  const audienceTitle =
    audience === "parent"
      ? "Family Subscriptions"
      : audience === "institution"
        ? "School & Institution Plans"
        : audience === "sponsor"
          ? "Sponsor Cohort Plans"
          : "Student Subscriptions";

  const activeCatalog = activeCatalogTab === "plans" ? primaryPlans : addonPlans;
  const totalCredits =
    (status?.wallets.personalCredits ?? profile?.ai_credits ?? 0) +
    (status?.wallets.orgCredits ?? 0);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Active Subscription & Quota Hero */}
      <section className="rounded-[28px] border border-[#DCE2EA] bg-[radial-gradient(ellipse_at_88%_12%,rgba(56,189,248,0.16),transparent_52%),radial-gradient(ellipse_at_12%_88%,rgba(99,91,255,0.10),transparent_52%),linear-gradient(135deg,#FFFFFF_0%,#F4F8FF_100%)] p-6 shadow-[0_24px_56px_-34px_rgba(17,24,39,0.22)] sm:p-7 dark:border-slate-800 dark:bg-[radial-gradient(ellipse_at_88%_12%,rgba(56,163,241,0.14),transparent_52%),radial-gradient(ellipse_at_12%_88%,rgba(99,91,255,0.12),transparent_52%),linear-gradient(135deg,#111b29_0%,#0f1a2d_100%)]">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">
                {audienceTitle}
              </h1>
              {status?.hasActivePaidPlan ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  Active Plan
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">
                  Free Tier
                </span>
              )}
            </div>

            {status && status.sources.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {status.sources.map((src, idx) => (
                  <span
                    key={`${src.source}-${idx}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-brand/25 bg-brand-light px-2.5 py-1 text-xs font-semibold text-brand dark:text-[#58b4ff]"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>{src.planName}</span>
                    {src.expiresAt && (
                      <span className="font-normal opacity-80">
                        · ends {new Date(src.expiresAt).toLocaleDateString()}
                      </span>
                    )}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isStudent && (
              <form onSubmit={handleRedeemCode} className="flex w-full gap-2 sm:w-auto">
                <div className="relative flex-1 sm:w-56">
                  <Ticket className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    value={voucherCode}
                    onChange={(e) => setVoucherCode(e.target.value.toUpperCase())}
                    aria-label="Sponsor or voucher code"
                    className="h-10 w-full rounded-lg border border-border bg-background pl-9 pr-3 font-mono text-xs text-foreground outline-none focus:border-brand"
                  />
                </div>
                <button
                  type="submit"
                  disabled={redeeming || !voucherCode.trim()}
                  className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#0966A6] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#075286] disabled:opacity-50"
                >
                  {redeeming && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Redeem Code
                </button>
              </form>
            )}

            {isSponsor && (
              <button
                type="button"
                onClick={() => setCohortModalOpen(true)}
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#0966A6] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#075286]"
              >
                <Plus className="h-4 w-4" />
                Generate Cohort Code
              </button>
            )}
          </div>
        </div>

        {/* Live Quota & Seat Cards */}
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-border bg-background p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
              <span>AI Credits</span>
              <Zap className="h-4 w-4 text-brand dark:text-[#58b4ff]" />
            </div>
            <p className="mt-2 font-heading text-xl font-bold text-foreground tabular-nums">
              {status?.fairUseUnlimitedText ? "Fair-Use Unlimited" : totalCredits.toLocaleString()}
            </p>
            {status?.fairUseUnlimitedText && (
              <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                Wallet: {totalCredits.toLocaleString()} bonus credits
              </p>
            )}
          </div>

          <div className="rounded-xl border border-border bg-background p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
              <span>Voice Tutor (Month)</span>
              <Mic className="h-4 w-4 text-brand dark:text-[#58b4ff]" />
            </div>
            <p className="mt-2 font-heading text-xl font-bold text-foreground tabular-nums">
              {status ? `${status.usage.voiceTurnsMonth} / ${status.quotas.monthly_voice_turns}` : "—"}
            </p>
            {status && status.wallets.voiceTurnsAddon > 0 && (
              <p className="mt-0.5 text-xs text-emerald-600 dark:text-emerald-400">
                +{status.wallets.voiceTurnsAddon} boost turns
              </p>
            )}
          </div>

          <div className="rounded-xl border border-border bg-background p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
              <span>HD Diagrams (Today / Month)</span>
              <ImageIcon className="h-4 w-4 text-brand dark:text-[#58b4ff]" />
            </div>
            <p className="mt-2 font-heading text-xl font-bold text-foreground tabular-nums">
              {status
                ? `${status.usage.hdImagesToday} / ${
                    status.quotas.daily_hd_image_cap > 0
                      ? status.quotas.daily_hd_image_cap
                      : "Unlimited"
                  }`
                : "—"}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
              {status
                ? `Month: ${status.usage.hdImagesMonth} / ${status.quotas.monthly_hd_images} · Resets daily`
                : "Cached diagrams free"}
            </p>
          </div>

          {status?.seatSummary ? (
            <div className="rounded-xl border border-border bg-background p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
                <span>{status.seatSummary.label}</span>
                <Users className="h-4 w-4 text-brand dark:text-[#58b4ff]" />
              </div>
              <p className="mt-2 font-heading text-xl font-bold text-foreground tabular-nums">
                {status.seatSummary.used} / {status.seatSummary.limit}
              </p>
              {typeof status.seatSummary.creditPool === "number" && (
                <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                  Pool: {status.seatSummary.creditPool.toLocaleString()} credits
                </p>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-border bg-background p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
                <span>Daily Voice Cap</span>
                <ShieldCheck className="h-4 w-4 text-brand dark:text-[#58b4ff]" />
              </div>
              <p className="mt-2 font-heading text-xl font-bold text-foreground tabular-nums">
                {status ? `${status.usage.voiceTurnsToday} / ${status.quotas.daily_voice_turn_cap}` : "—"}
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Connected Sponsor / Parent / School Plan Coverage (Students) */}
      {isStudent && status?.connections && status.connections.length > 0 && (
        <section className="space-y-3 rounded-xl border border-border bg-card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-brand dark:text-[#58b4ff]" />
              <h2 className="font-heading text-base font-semibold text-foreground">
                Parent, School &amp; Sponsor Coverage
              </h2>
            </div>
            <Link
              href="/settings?tab=connections"
              className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline dark:text-[#58b4ff]"
            >
              Manage Connections
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {status.connections.map((conn, idx) => {
              const Icon =
                conn.type === "school"
                  ? Building2
                  : conn.type === "sponsor"
                    ? ShieldCheck
                    : Users;
              const typeLabel =
                conn.type === "school"
                  ? "School Seat"
                  : conn.type === "sponsor"
                    ? "Sponsor Cohort"
                    : "Family / Parent";

              return (
                <div
                  key={`${conn.type}-${conn.uid || conn.name}-${idx}`}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-background p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-light text-brand dark:text-[#58b4ff]">
                        <Icon className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-foreground">
                          {conn.name}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {typeLabel} · {conn.planName}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        conn.planActive
                          ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {conn.planActive ? "Plan Active" : "Connected"}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2 border-t border-border pt-2.5 text-xs text-muted-foreground">
                    {conn.type === "parent" && (
                      <>
                        {typeof conn.weeklyAllowance === "number" && conn.weeklyAllowance > 0 && (
                          <span className="rounded-md bg-muted px-2 py-1 font-medium text-foreground">
                            Weekly Cap: {conn.weeklyAllowance} cr/wk
                          </span>
                        )}
                        {typeof conn.parentCreditsAvailable === "number" && (
                          <span className="rounded-md bg-muted px-2 py-1 font-medium text-foreground">
                            Parent Pool: {conn.parentCreditsAvailable.toLocaleString()} cr
                          </span>
                        )}
                      </>
                    )}
                    {conn.type === "school" && typeof conn.poolCredits === "number" && (
                      <span className="rounded-md bg-muted px-2 py-1 font-medium text-foreground">
                        School Pool: {conn.poolCredits.toLocaleString()} cr
                      </span>
                    )}
                    {conn.type === "sponsor" && (
                      <>
                        {conn.code && (
                          <span className="rounded-md bg-muted px-2 py-1 font-mono font-medium text-foreground">
                            {conn.code}
                          </span>
                        )}
                        {typeof conn.creditsAvailable === "number" && (
                          <span className="rounded-md bg-muted px-2 py-1 font-medium text-foreground">
                            Sponsored Credits: {conn.creditsAvailable.toLocaleString()}
                          </span>
                        )}
                      </>
                    )}
                    {conn.expiresAt && (
                      <span className="rounded-md bg-muted px-2 py-1">
                        Renews/Ends {new Date(conn.expiresAt).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-semibold ${
            feedback.type === "ok"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              : "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
          }`}
        >
          {feedback.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Catalog Switcher + Checkout Promo Code */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-border bg-card p-1">
          <button
            type="button"
            onClick={() => setActiveCatalogTab("plans")}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
              activeCatalogTab === "plans"
                ? "bg-brand text-white"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {audienceTitle} ({primaryPlans.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveCatalogTab("addons")}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
              activeCatalogTab === "addons"
                ? "bg-brand text-white"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Boost &amp; Top-Up Packs ({addonPlans.length})
          </button>
        </div>

        <form onSubmit={handleApplyPromo} className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[140px] flex-1 sm:flex-none">
            <Tag className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              value={promoInput}
              onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
              aria-label="Checkout promo code"
              className="h-10 w-full rounded-lg border border-border bg-card pl-8 pr-3 font-mono text-xs text-foreground outline-none focus:border-brand sm:h-9 sm:w-40"
            />
          </div>
          <button
            type="submit"
            disabled={checkingPromo || !promoInput.trim()}
            className="h-9 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground hover:border-brand disabled:opacity-50"
          >
            {checkingPromo ? "..." : "Apply Promo"}
          </button>
          {appliedPromo && (
            <span className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              {appliedPromo.code} (-{appliedPromo.discountPercent}%)
            </span>
          )}
        </form>
      </div>

      {/* Plans Grid */}
      {loading ? (
        <div className="flex min-h-[200px] items-center justify-center rounded-xl border border-border bg-card">
          <Loader2 className="h-6 w-6 animate-spin text-brand" />
        </div>
      ) : activeCatalog.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center">
          <p className="text-sm font-semibold text-foreground">
            No published plans in this category yet.
          </p>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {activeCatalog.map((plan) => {
            const rawPrice = Number(plan.price_ngn || 0);
            const discountedPrice = appliedPromo
              ? Math.max(100, Math.round(rawPrice * (1 - appliedPromo.discountPercent / 100)))
              : rawPrice;
            const seatCount = plan.seat_config?.max_student_seats ?? 1;
            const isPaying = payingPlanId === plan.id;

            return (
              <div
                key={plan.id}
                className={`flex flex-col rounded-[28px] border bg-white/95 p-6 transition-all duration-200 hover:-translate-y-0.5 dark:bg-[#111b29]/95 ${
                  plan.is_popular
                    ? "border-[#0966A6] shadow-[0_24px_56px_-30px_rgba(9,102,166,0.34)] ring-2 ring-[#0966A6]/15 dark:border-[#58b4ff]"
                    : "border-[#DCE2EA] shadow-[0_20px_44px_-32px_rgba(17,24,39,0.2)] dark:border-slate-800"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-heading text-lg font-bold text-foreground">
                    {plan.name}
                  </h2>
                  {plan.is_popular && (
                    <span className="shrink-0 rounded-full bg-brand-light px-2.5 py-0.5 text-xs font-bold text-brand dark:text-[#58b4ff]">
                      Popular
                    </span>
                  )}
                </div>

                <div className="mt-4 flex items-baseline gap-2">
                  <span className="font-heading text-3xl font-extrabold text-foreground tabular-nums">
                    ₦{discountedPrice.toLocaleString("en-NG")}
                  </span>
                  <span className="text-xs font-medium text-muted-foreground">
                    {formatCycleLabel(plan.billing_cycle, plan.validity_days)}
                  </span>
                  {appliedPromo && discountedPrice < rawPrice && (
                    <span className="text-xs text-muted-foreground line-through">
                      ₦{rawPrice.toLocaleString("en-NG")}
                    </span>
                  )}
                </div>

                {/* Structured Quota Summary Pills */}
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {plan.audience !== "addon" && seatCount > 1 && (
                    <span className="rounded-md bg-muted px-2 py-1 text-xs font-semibold text-foreground">
                      Up to {seatCount} seats
                    </span>
                  )}
                  {plan.audience !== "addon" && plan.quotas && (
                    <>
                      <span className="rounded-md bg-muted px-2 py-1 text-xs font-medium text-foreground">
                        {plan.fair_use_unlimited_text
                          ? "Fair-Use Text AI"
                          : `${plan.quotas.monthly_ai_credits} Credits/mo`}
                      </span>
                      {plan.quotas.monthly_voice_turns > 0 && (
                        <span className="rounded-md bg-muted px-2 py-1 text-xs font-medium text-foreground">
                          {plan.quotas.monthly_voice_turns} Voice/mo
                        </span>
                      )}
                      {plan.quotas.monthly_hd_images > 0 && (
                        <span className="rounded-md bg-muted px-2 py-1 text-xs font-medium text-foreground">
                          {plan.quotas.monthly_hd_images} HD Img/mo
                        </span>
                      )}
                      <span className="rounded-md bg-muted px-2 py-1 text-xs font-medium text-foreground">
                        {plan.quotas.daily_hd_image_cap > 0
                          ? `${plan.quotas.daily_hd_image_cap} Diagrams/day`
                          : "Unlimited Diagrams/day"}
                      </span>
                    </>
                  )}
                  {plan.audience === "addon" && plan.addon_grants && (
                    <>
                      {plan.addon_grants.credits > 0 && (
                        <span className="rounded-md bg-muted px-2 py-1 text-xs font-medium text-foreground">
                          +{plan.addon_grants.credits} Credits
                        </span>
                      )}
                      {plan.addon_grants.voice_turns > 0 && (
                        <span className="rounded-md bg-muted px-2 py-1 text-xs font-medium text-foreground">
                          +{plan.addon_grants.voice_turns} Voice Turns
                        </span>
                      )}
                      {plan.addon_grants.hd_images > 0 && (
                        <span className="rounded-md bg-muted px-2 py-1 text-xs font-medium text-foreground">
                          +{plan.addon_grants.hd_images} HD Images
                        </span>
                      )}
                      {plan.addon_grants.extra_seats > 0 && (
                        <span className="rounded-md bg-muted px-2 py-1 text-xs font-medium text-foreground">
                          +{plan.addon_grants.extra_seats} Seats
                        </span>
                      )}
                    </>
                  )}
                </div>

                <ul className="mt-4 flex-1 space-y-2 text-xs text-muted-foreground">
                  {plan.display_features.map((feat, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>

                <button
                  type="button"
                  disabled={isPaying || rawPrice <= 0}
                  onClick={() => handlePayPlan(plan)}
                  className="mt-6 inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full bg-[#0966A6] px-5 py-2.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#075286] disabled:opacity-50"
                >
                  {isPaying ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CreditCard className="h-4 w-4" />
                  )}
                  {rawPrice <= 0
                    ? "Included Free"
                    : isPaying
                      ? "Processing..."
                      : "Pay with Paystack"}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Transaction History */}
      {transactions.length > 0 && (
        <section className="space-y-3 rounded-xl border border-border bg-card p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <Receipt className="h-4 w-4 text-brand dark:text-[#58b4ff]" />
            <h2 className="font-heading text-base font-semibold text-foreground">
              Billing &amp; Credit History
            </h2>
          </div>
          <div className="divide-y divide-border">
            {transactions.map((tx) => (
              <div
                key={tx.id}
                className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs"
              >
                <div>
                  <p className="font-semibold text-foreground">{tx.description}</p>
                  <p className="text-muted-foreground">
                    {tx.timestampIso ? new Date(tx.timestampIso).toLocaleString() : ""}
                    {tx.reference ? ` · ${tx.reference}` : ""}
                  </p>
                </div>
                <div className="text-right tabular-nums">
                  {typeof tx.pricePaid === "number" && tx.pricePaid > 0 && (
                    <p className="font-semibold text-foreground">
                      ₦{tx.pricePaid.toLocaleString("en-NG")}
                    </p>
                  )}
                  <p
                    className={`font-semibold ${
                      tx.amount >= 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-muted-foreground"
                    }`}
                  >
                    {tx.amount >= 0 ? `+${tx.amount}` : tx.amount} cr
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Sponsor Cohort Code Generator Modal */}
      {cohortModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-border bg-card p-6 shadow-xl">
            <h3 className="font-heading text-lg font-bold text-foreground">
              Generate Sponsor Cohort Claim Code
            </h3>
            <form onSubmit={handleCreateSponsorCode} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-foreground">
                  Cohort / Campaign Name
                </label>
                <input
                  type="text"
                  value={newCohortName}
                  onChange={(e) => setNewCohortName(e.target.value)}
                  className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-brand"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-foreground">
                  Custom Code (Optional)
                </label>
                <input
                  type="text"
                  value={newCohortCode}
                  onChange={(e) => setNewCohortCode(e.target.value.toUpperCase())}
                  className="h-10 w-full rounded-lg border border-border bg-background px-3 font-mono text-sm text-foreground outline-none focus:border-brand"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-foreground">
                  Number of Scholar Seats *
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={newCohortSeats}
                  onChange={(e) => setNewCohortSeats(e.target.value)}
                  className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-brand"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCohortModalOpen(false)}
                  className="h-10 rounded-lg border border-border bg-background px-4 text-xs font-semibold text-foreground hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingCohortCode}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
                >
                  {creatingCohortCode && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Generate Code
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
