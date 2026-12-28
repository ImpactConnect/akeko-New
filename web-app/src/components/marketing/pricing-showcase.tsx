"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  GraduationCap,
  HeartHandshake,
  Image as ImageIcon,
  Languages,
  Mic,
  RefreshCw,
  ShieldCheck,
  Users,
  Zap,
} from "lucide-react";
import { PublicNavbar } from "@/components/layout/public-navbar";
import { PublicFooter } from "@/components/layout/public-footer";
import { StarterCreditsCta } from "@/components/marketing/starter-credits-cta";
import { useAuth } from "@/components/providers/app-providers";
import {
  fetchPublicSubscriptionPlans,
  type PublicPricingCatalog,
} from "@/lib/firebase/public-firestore";
import type { PlanAudience, SubscriptionPlan } from "@/types/models";
import { cn } from "@/lib/utils";

type PrimaryAudience = Exclude<PlanAudience, "addon">;

const AUDIENCE_TABS: Array<{
  id: PrimaryAudience;
  label: string;
  shortLabel: string;
  icon: typeof GraduationCap;
  signupRole: string;
}> = [
  {
    id: "student",
    label: "Students",
    shortLabel: "Students",
    icon: GraduationCap,
    signupRole: "student",
  },
  {
    id: "parent",
    label: "Parents & Families",
    shortLabel: "Parents",
    icon: Users,
    signupRole: "parent",
  },
  {
    id: "institution",
    label: "Schools & Institutions",
    shortLabel: "Schools",
    icon: Building2,
    signupRole: "institution_admin",
  },
  {
    id: "sponsor",
    label: "Sponsors & Foundations",
    shortLabel: "Sponsors",
    icon: HeartHandshake,
    signupRole: "sponsor",
  },
];

const PLATFORM_ASSURANCES = [
  {
    icon: Languages,
    title: "Five-Language AI Tutor",
    description:
      "Learn step by step in English, Yoruba, Igbo, Hausa, and Nigerian Pidgin.",
    accent: "text-[#0966A6] bg-[#EAF3FB] dark:bg-sky-500/15 dark:text-[#58b4ff]",
  },
  {
    icon: CreditCard,
    title: "Instant Paystack Checkout",
    description:
      "Activate plans securely via card, bank transfer, or USSD with instant credit sync.",
    accent: "text-[#635BFF] bg-[#EEF0FF] dark:bg-indigo-500/15 dark:text-indigo-300",
  },
  {
    icon: Users,
    title: "Connected Family & School Seats",
    description:
      "Linked students automatically inherit active parent, school, or sponsor coverage.",
    accent: "text-[#0F766E] bg-[#E6F7F5] dark:bg-emerald-500/15 dark:text-emerald-300",
  },
  {
    icon: ShieldCheck,
    title: "NDPR & NDPA Compliant",
    description:
      "Student profiles, exam records, and AI interactions remain private and protected.",
    accent: "text-[#1450B8] bg-[#EBF1FC] dark:bg-blue-500/15 dark:text-blue-300",
  },
];

const PRICING_FAQS = [
  {
    q: "Can I try Akeko+ before subscribing to a paid plan?",
    a: "Yes. Every new student account starts with free starter AI credits so you can test the 5-language AI Tutor, exam preparation tools, and study planner before upgrading.",
  },
  {
    q: "How do Parent, School, and Sponsor plans cover students?",
    a: "When a parent, school, or sponsor activates a multi-seat plan, linked students automatically inherit the plan's learning access and quota allowances inside their workspace without paying separately.",
  },
  {
    q: "What happens if I run out of voice turns or AI credits mid-month?",
    a: "You can top up anytime with one-time Boost & Add-On packs for extra AI credits, Voice Tutor turns, HD visuals, or additional student seats without waiting for your next billing cycle.",
  },
  {
    q: "Are prices and plans updated automatically?",
    a: "Yes. Every plan, quota, and add-on pack displayed on this page is loaded live from the Akeko+ platform catalog and reflected immediately at checkout.",
  },
];

function formatCurrencyPrice(amount: number, currency?: string): string {
  const numeric = Number(amount || 0);
  if (numeric <= 0) return "Free";
  const curr = String(currency || "NGN").toUpperCase();
  const formatted = numeric.toLocaleString("en-NG");
  if (curr === "NGN") return `₦${formatted}`;
  if (curr === "USD") return `$${formatted}`;
  if (curr === "GBP") return `£${formatted}`;
  if (curr === "EUR") return `€${formatted}`;
  return `${curr} ${formatted}`;
}

function formatBillingCycle(cycle: string, validityDays: number): string {
  const normalized = String(cycle || "monthly").toLowerCase();
  if (normalized === "free") return "forever";
  if (normalized === "one_time") return validityDays > 0 ? `one-time · ${validityDays} days` : "one-time";
  if (normalized === "monthly") return "/ month";
  if (normalized === "termly") return validityDays > 0 ? `/ term (${validityDays} days)` : "/ term";
  if (normalized === "annual" || normalized === "yearly") return "/ year";
  return validityDays > 0 ? `/ ${validityDays} days` : "";
}

function formatCycleTabLabel(cycle: string): string {
  const normalized = String(cycle || "").toLowerCase();
  if (normalized === "all") return "All Cycles";
  if (normalized === "free") return "Free";
  if (normalized === "monthly") return "Monthly";
  if (normalized === "termly") return "Termly";
  if (normalized === "annual" || normalized === "yearly") return "Annual";
  if (normalized === "one_time") return "One-Time";
  return cycle;
}

function buildFreeStarterPlan(
  starterCredits = 50,
  starterVoiceTurns = 5
): SubscriptionPlan {
  return {
    id: "student-free-starter",
    slug: "free-starter",
    name: "Free Starter",
    description:
      "Start learning immediately with free registration credits — no payment card required.",
    audience: "student",
    tier_level: 0,
    billing_cycle: "free",
    validity_days: 0,
    price_ngn: 0,
    currency: "NGN",
    fair_use_unlimited_text: false,
    is_unlimited: false,
    seat_config: { max_student_seats: 1 },
    quotas: {
      monthly_ai_credits: starterCredits,
      monthly_voice_turns: starterVoiceTurns,
      daily_voice_turn_cap: starterVoiceTurns,
      monthly_hd_images: 0,
      daily_hd_image_cap: 0,
    },
    display_features: [
      `${starterCredits} Free Starter AI Credits on sign-up`,
      starterVoiceTurns > 0
        ? `${starterVoiceTurns} Multilingual Voice Tutor starter turns`
        : "Text tutoring in 5 Nigerian languages",
      "Adaptive AI Tutor in English, Yoruba, Igbo, Hausa & Pidgin",
      "Exam Prep practice, Weakness Tracker & Smart Study Planner",
      "Upgrade anytime or connect to a Parent, School, or Sponsor plan",
    ],
    is_popular: false,
    is_public: true,
    active: true,
    sort_order: 0,
  };
}

interface PricingShowcaseProps {
  initialCatalog?: PublicPricingCatalog;
}

export function PricingShowcase({ initialCatalog }: PricingShowcaseProps) {
  const { firebaseUser } = useAuth();
  const hasServerPlans = Boolean(initialCatalog && initialCatalog.allPlans.length > 0);
  const [catalog, setCatalog] = useState<PublicPricingCatalog | null>(
    hasServerPlans && initialCatalog ? initialCatalog : null
  );
  const [loading, setLoading] = useState(!hasServerPlans);
  const [error, setError] = useState<string | null>(null);
  const [activeAudience, setActiveAudience] = useState<PrimaryAudience>("student");
  const [activeCycle, setActiveCycle] = useState<string>("all");
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  const loadPlans = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const data = await fetchPublicSubscriptionPlans(8000);
      if (data.allPlans.length > 0) {
        setCatalog(data);
      } else if (!silent) {
        setCatalog(data);
      }
    } catch (err) {
      if (!silent) {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load live pricing plans right now."
        );
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (hasServerPlans) {
      // Already rendered from SSR; refresh quietly to pick up any instant admin edits
      void loadPlans(true);
    } else {
      void loadPlans(false);
    }
  }, [hasServerPlans, loadPlans]);

  const starterCredits = catalog?.studentStarterCredits ?? 50;
  const starterVoiceTurns = catalog?.studentStarterVoiceTurns ?? 5;

  const plansByAudience = useMemo(() => {
    const rawStudent = catalog?.byAudience.student ?? [];
    const hasCustomFreeStudent = rawStudent.some(
      (p) =>
        Number(p.price_ngn || 0) <= 0 ||
        String(p.billing_cycle || "").toLowerCase() === "free"
    );
    const studentWithFree = hasCustomFreeStudent
      ? rawStudent
      : [buildFreeStarterPlan(starterCredits, starterVoiceTurns), ...rawStudent];

    return {
      student: studentWithFree,
      parent: catalog?.byAudience.parent ?? [],
      institution: catalog?.byAudience.institution ?? [],
      sponsor: catalog?.byAudience.sponsor ?? [],
    };
  }, [catalog, starterCredits, starterVoiceTurns]);

  const audiencePlans = useMemo(
    () => plansByAudience[activeAudience] ?? [],
    [plansByAudience, activeAudience]
  );

  const availableCycles = useMemo(() => {
    const set = new Set<string>();
    for (const plan of audiencePlans) {
      const c = String(plan.billing_cycle || "monthly").toLowerCase();
      if (c && c !== "free") set.add(c);
    }
    return Array.from(set);
  }, [audiencePlans]);

  useEffect(() => {
    setActiveCycle("all");
  }, [activeAudience]);

  const visiblePlans = useMemo(() => {
    if (activeCycle === "all") return audiencePlans;
    return audiencePlans.filter((plan) => {
      const c = String(plan.billing_cycle || "monthly").toLowerCase();
      return c === activeCycle || c === "free" || Number(plan.price_ngn || 0) === 0;
    });
  }, [audiencePlans, activeCycle]);

  const addonPlans = catalog?.addonPlans ?? [];
  const activeTabMeta =
    AUDIENCE_TABS.find((t) => t.id === activeAudience) ?? AUDIENCE_TABS[0];

  const getPlanCtaHref = (plan: SubscriptionPlan) => {
    if (firebaseUser) return "/credits";
    const params = new URLSearchParams();
    if (plan.audience !== "addon") {
      const role =
        AUDIENCE_TABS.find((t) => t.id === plan.audience)?.signupRole || "student";
      params.set("role", role);
    }
    if (plan.slug || plan.id) {
      params.set("plan", plan.slug || plan.id);
    }
    const qs = params.toString();
    return qs ? `/sign-up?${qs}` : "/sign-up";
  };

  return (
    <div className="akeko-landing min-h-screen overflow-x-clip bg-white text-[#111827] dark:bg-[#09101a] dark:text-[#eef2f7]">
      <PublicNavbar />

      <main>
        {/* Hero & Audience Switcher */}
        <section className="relative overflow-hidden bg-[radial-gradient(ellipse_at_76%_18%,rgba(56,189,248,0.22),transparent_52%),radial-gradient(ellipse_at_22%_72%,rgba(99,91,255,0.13),transparent_54%),linear-gradient(180deg,#F2F7FF_0%,#EBF3FF_56%,#F5F7FB_100%)] pb-14 pt-14 sm:pb-20 sm:pt-20 dark:bg-[radial-gradient(ellipse_at_76%_18%,rgba(56,163,241,0.16),transparent_52%),radial-gradient(ellipse_at_22%_72%,rgba(99,91,255,0.14),transparent_54%),linear-gradient(180deg,#09101a_0%,#0f1929_100%)]">
          {/* Flowing Decorative Wave Matching Homepage Hero */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            <svg
              className="absolute -right-24 -top-8 h-[480px] w-[720px] opacity-55 dark:opacity-20"
              viewBox="0 0 800 600"
              fill="none"
            >
              <defs>
                <linearGradient id="pricingHeroWave" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#60A5FA" stopOpacity="0.45" />
                  <stop offset="55%" stopColor="#818CF8" stopOpacity="0.32" />
                  <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.18" />
                </linearGradient>
              </defs>
              <path
                d="M90 480 C 170 290, 390 340, 500 185 C 585 65, 705 70, 820 135 L 820 560 L 90 560 Z"
                fill="url(#pricingHeroWave)"
              />
            </svg>
          </div>

          <div className="relative z-10 mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-3xl text-center">
              <h1 className="font-heading text-4xl font-bold leading-[1.08] tracking-tight text-[#111827] sm:text-5xl lg:text-[3.5rem] dark:text-white">
                Simple, transparent pricing for{" "}
                <span className="proofreader-mark-amber">every learning stage.</span>
              </h1>

              <p className="mx-auto mt-5 max-w-[56ch] text-base leading-relaxed text-[#586273] sm:text-lg dark:text-slate-300">
                Start free with starter AI credits, then choose a Student, Parent, School, or
                Sponsor plan tailored to your learning goals.
              </p>

              {/* Audience Switcher */}
              <div className="mt-9 flex flex-col items-center gap-4">
                <div
                  role="tablist"
                  aria-label="Select pricing audience"
                  className="inline-flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-3xl border border-[#DCE2EA] bg-white/90 p-1.5 shadow-[0_14px_34px_-22px_rgba(17,24,39,0.28)] backdrop-blur-md dark:border-slate-700/80 dark:bg-[#111b29]/90 sm:rounded-full"
                >
                  {AUDIENCE_TABS.map((tab) => {
                    const Icon = tab.icon;
                    const isActive = activeAudience === tab.id;
                    const count = plansByAudience[tab.id].length;

                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => setActiveAudience(tab.id)}
                        className={cn(
                          "inline-flex min-h-[42px] items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition-all sm:px-5 sm:text-sm",
                          isActive
                            ? "bg-[#0966A6] text-white shadow-xs"
                            : "text-[#586273] hover:bg-[#F2F6FC] hover:text-[#111827] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                        )}
                      >
                        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span className="hidden sm:inline">{tab.label}</span>
                        <span className="sm:hidden">{tab.shortLabel}</span>
                        {!loading && count > 0 && (
                          <span
                            className={cn(
                              "inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[11px] font-bold tabular-nums",
                              isActive
                                ? "bg-white/20 text-white"
                                : "bg-[#EAF3FB] text-[#0966A6] dark:bg-slate-800 dark:text-[#58b4ff]"
                            )}
                          >
                            {count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Optional Billing Cycle Filter (only when multiple cycles exist in active audience) */}
                {availableCycles.length > 1 && (
                  <div className="inline-flex flex-wrap items-center justify-center gap-1.5 rounded-full border border-[#DCE2EA]/80 bg-white/80 p-1 backdrop-blur-sm dark:border-slate-700/70 dark:bg-slate-900/75">
                    {["all", ...availableCycles].map((cycle) => {
                      const active = activeCycle === cycle;
                      return (
                        <button
                          key={cycle}
                          type="button"
                          onClick={() => setActiveCycle(cycle)}
                          className={cn(
                            "rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors",
                            active
                              ? "bg-[#111827] text-white dark:bg-[#58b4ff] dark:text-[#09101a]"
                              : "text-[#586273] hover:text-[#111827] dark:text-slate-300 dark:hover:text-white"
                          )}
                        >
                          {formatCycleTabLabel(cycle)}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Live Pricing Cards Area */}
            <div className="mt-12 sm:mt-14">
              {loading ? (
                <div className="mx-auto grid max-w-[1240px] gap-6 md:grid-cols-2 lg:grid-cols-3">
                  {[0, 1, 2].map((idx) => (
                    <div
                      key={idx}
                      className="flex min-h-[440px] flex-col rounded-[28px] border border-[#DCE2EA] bg-white/90 p-7 shadow-xs dark:border-slate-800 dark:bg-[#111b29]/90"
                    >
                      <div className="h-6 w-36 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
                      <div className="mt-3 h-4 w-52 animate-pulse rounded-md bg-slate-100 dark:bg-slate-800/80" />
                      <div className="mt-7 h-11 w-40 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
                      <div className="mt-6 grid grid-cols-2 gap-2.5">
                        <div className="h-14 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800/70" />
                        <div className="h-14 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800/70" />
                      </div>
                      <div className="mt-6 flex-1 space-y-3">
                        <div className="h-4 w-full animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
                        <div className="h-4 w-5/6 animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
                        <div className="h-4 w-4/6 animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
                      </div>
                      <div className="mt-8 h-12 w-full animate-pulse rounded-full bg-slate-200 dark:bg-slate-800" />
                    </div>
                  ))}
                </div>
              ) : error ? (
                <div className="mx-auto max-w-xl rounded-[24px] border border-red-200 bg-white/95 p-8 text-center shadow-xs dark:border-red-900/40 dark:bg-[#111b29]">
                  <AlertCircle className="mx-auto h-9 w-9 text-red-500" />
                  <h2 className="mt-3 font-heading text-xl font-bold text-[#111827] dark:text-white">
                    Could not load current plans
                  </h2>
                  <p className="mt-2 text-sm text-[#586273] dark:text-slate-300">{error}</p>
                  <button
                    type="button"
                    onClick={() => void loadPlans()}
                    className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#0966A6] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#075286]"
                  >
                    <RefreshCw className="h-4 w-4" />
                    Try Again
                  </button>
                </div>
              ) : visiblePlans.length === 0 ? (
                <div className="mx-auto max-w-2xl rounded-[28px] border border-[#DCE2EA] bg-white/95 p-10 text-center shadow-[0_20px_50px_-34px_rgba(17,24,39,0.2)] dark:border-slate-800 dark:bg-[#111b29]">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EAF3FB] text-[#0966A6] dark:bg-sky-500/15 dark:text-[#58b4ff]">
                    <activeTabMeta.icon className="h-6 w-6" />
                  </div>
                  <h2 className="mt-4 font-heading text-2xl font-bold text-[#111827] dark:text-white">
                    {activeTabMeta.label} plans coming soon
                  </h2>
                  <p className="mx-auto mt-2 max-w-[46ch] text-sm leading-relaxed text-[#586273] dark:text-slate-300">
                    No public plans are currently published under {activeTabMeta.label}. Create a
                    free account to get started or reach out to our team for tailored access.
                  </p>
                  <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                    <Link
                      href={firebaseUser ? "/credits" : "/sign-up"}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#0966A6] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#075286]"
                    >
                      {firebaseUser ? "Open Billing Workspace" : "Create Free Account"}
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                    <Link
                      href="/contact"
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#DCE2EA] bg-white px-6 py-2.5 text-sm font-semibold text-[#111827] transition-colors hover:bg-[#F5F7FB] dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800"
                    >
                      Contact Team
                    </Link>
                  </div>
                </div>
              ) : (
                <div
                  className={cn(
                    "mx-auto grid gap-6 lg:gap-7",
                    visiblePlans.length === 1
                      ? "max-w-lg grid-cols-1"
                      : visiblePlans.length === 2
                        ? "max-w-4xl grid-cols-1 md:grid-cols-2"
                        : "max-w-[1260px] grid-cols-1 md:grid-cols-2 lg:grid-cols-3"
                  )}
                >
                  {visiblePlans.map((plan) => {
                    const isPopular = Boolean(plan.is_popular);
                    const isFree =
                      Number(plan.price_ngn || 0) <= 0 ||
                      String(plan.billing_cycle || "").toLowerCase() === "free";
                    const seatCount = plan.seat_config?.max_student_seats ?? 1;
                    const showSeats =
                      seatCount > 1 ||
                      plan.audience === "parent" ||
                      plan.audience === "institution" ||
                      plan.audience === "sponsor";
                    const quotas = plan.quotas;

                    return (
                      <article
                        key={plan.id}
                        className={cn(
                          "relative flex flex-col overflow-hidden rounded-[28px] border bg-white/95 p-7 transition-all duration-300 hover:-translate-y-1 dark:bg-[#111b29]/95 sm:p-8",
                          isPopular
                            ? "border-[#0966A6] shadow-[0_28px_64px_-30px_rgba(9,102,166,0.36)] ring-2 ring-[#0966A6]/15 dark:border-[#58b4ff] dark:ring-[#58b4ff]/20"
                            : "border-[#DCE2EA] shadow-[0_22px_50px_-34px_rgba(17,24,39,0.22)] hover:border-[#BFD3EE] dark:border-slate-800 dark:hover:border-slate-700"
                        )}
                      >
                        {isPopular && (
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-[radial-gradient(ellipse_at_top,rgba(9,102,166,0.12),transparent_72%)] dark:bg-[radial-gradient(ellipse_at_top,rgba(88,180,255,0.14),transparent_72%)]"
                          />
                        )}

                        <div className="relative flex items-start justify-between gap-3">
                          <div>
                            <h2 className="font-heading text-2xl font-bold tracking-tight text-[#111827] dark:text-white">
                              {plan.name}
                            </h2>
                            {plan.description && (
                              <p className="mt-1.5 text-sm leading-relaxed text-[#586273] dark:text-slate-300">
                                {plan.description}
                              </p>
                            )}
                          </div>
                          {isPopular ? (
                            <span className="shrink-0 rounded-full bg-[#0966A6] px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-white shadow-xs">
                              Popular
                            </span>
                          ) : isFree ? (
                            <span className="shrink-0 rounded-full bg-[#E6F7F5] px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-[#0F766E] dark:bg-emerald-500/15 dark:text-emerald-300">
                              Starter
                            </span>
                          ) : null}
                        </div>

                        {/* Price Block */}
                        <div className="relative mt-6 flex flex-wrap items-baseline gap-2 border-b border-[#E8EDF4] pb-6 dark:border-slate-800">
                          <span className="font-heading text-4xl font-extrabold tracking-tight text-[#111827] tabular-nums sm:text-[2.65rem] dark:text-white">
                            {formatCurrencyPrice(plan.price_ngn, plan.currency)}
                          </span>
                          <span className="text-sm font-medium text-[#586273] dark:text-slate-400">
                            {isFree
                              ? `· ${Number(quotas?.monthly_ai_credits || starterCredits).toLocaleString()} starter credits`
                              : formatBillingCycle(plan.billing_cycle, plan.validity_days)}
                          </span>
                        </div>

                        {/* Structured Quota Summary Grid */}
                        <div className="relative mt-5 grid grid-cols-2 gap-2.5">
                          {showSeats && (
                            <div className="rounded-2xl bg-[#F4F8FD] px-3.5 py-2.5 dark:bg-slate-900/90">
                              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#586273] dark:text-slate-400">
                                <Users className="h-3.5 w-3.5 text-[#0966A6] dark:text-[#58b4ff]" />
                                <span>Student Seats</span>
                              </div>
                              <p className="mt-1 text-sm font-bold text-[#111827] tabular-nums dark:text-white">
                                {seatCount > 1
                                  ? `Up to ${seatCount.toLocaleString()}`
                                  : "1 Student"}
                              </p>
                            </div>
                          )}

                          <div className="rounded-2xl bg-[#F4F8FD] px-3.5 py-2.5 dark:bg-slate-900/90">
                            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#586273] dark:text-slate-400">
                              <Zap className="h-3.5 w-3.5 text-[#0966A6] dark:text-[#58b4ff]" />
                              <span>AI Study Access</span>
                            </div>
                            <p className="mt-1 text-sm font-bold text-[#111827] tabular-nums dark:text-white">
                              {plan.fair_use_unlimited_text || plan.is_unlimited
                                ? "Fair-Use Unlimited"
                                : `${Number(quotas?.monthly_ai_credits || 0).toLocaleString()} Credits`}
                            </p>
                          </div>

                          {quotas && quotas.monthly_voice_turns > 0 && (
                            <div className="rounded-2xl bg-[#F5F4FF] px-3.5 py-2.5 dark:bg-indigo-950/35">
                              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#586273] dark:text-slate-400">
                                <Mic className="h-3.5 w-3.5 text-[#635BFF] dark:text-indigo-300" />
                                <span>Voice Tutor</span>
                              </div>
                              <p className="mt-1 text-sm font-bold text-[#111827] tabular-nums dark:text-white">
                                {isFree
                                  ? `${quotas.monthly_voice_turns.toLocaleString()} starter turns`
                                  : `${quotas.monthly_voice_turns.toLocaleString()} turns/mo`}
                              </p>
                            </div>
                          )}

                          {quotas && (quotas.monthly_hd_images > 0 || quotas.daily_hd_image_cap > 0) && (
                            <div className="rounded-2xl bg-[#EDF9F7] px-3.5 py-2.5 dark:bg-emerald-950/35">
                              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#586273] dark:text-slate-400">
                                <ImageIcon className="h-3.5 w-3.5 text-[#0F766E] dark:text-emerald-300" />
                                <span>Diagrams</span>
                              </div>
                              <p className="mt-1 text-sm font-bold text-[#111827] tabular-nums dark:text-white">
                                {quotas.daily_hd_image_cap > 0
                                  ? `${quotas.daily_hd_image_cap.toLocaleString()} / day`
                                  : `${quotas.monthly_hd_images.toLocaleString()} / mo`}
                              </p>
                            </div>
                          )}
                        </div>

                        {/* Admin-Defined Display Features */}
                        {plan.display_features.length > 0 && (
                          <ul className="relative mt-6 flex-1 space-y-2.5">
                            {plan.display_features.map((feat, idx) => (
                              <li
                                key={idx}
                                className="flex items-start gap-2.5 text-sm leading-snug text-[#374151] dark:text-slate-200"
                              >
                                <CheckCircle2
                                  className="mt-0.5 h-4 w-4 shrink-0 text-[#0966A6] dark:text-[#58b4ff]"
                                  aria-hidden="true"
                                />
                                <span>{feat}</span>
                              </li>
                            ))}
                          </ul>
                        )}

                        {/* Action CTA */}
                        <div className="relative mt-8 pt-2">
                          <Link
                            href={getPlanCtaHref(plan)}
                            className={cn(
                              "inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full px-6 py-3 text-sm font-semibold transition-all",
                              isPopular
                                ? "bg-[#0966A6] text-white shadow-sm hover:bg-[#075286]"
                                : "border border-[#DCE2EA] bg-[#F5F7FB] text-[#111827] hover:border-[#0966A6] hover:bg-[#0966A6] hover:text-white dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:border-[#58b4ff] dark:hover:bg-[#0966A6]"
                            )}
                          >
                            <span>
                              {firebaseUser
                                ? isFree
                                  ? "Open Workspace"
                                  : "Choose in Workspace"
                                : isFree
                                  ? "Start Free"
                                  : "Get Started"}
                            </span>
                            <ArrowRight className="h-4 w-4" />
                          </Link>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Boost & Add-On Packs (Auto-rendered when Admin publishes addon plans) */}
        {!loading && addonPlans.length > 0 && (
          <section className="border-t border-[#E6ECF5] bg-white py-16 sm:py-20 dark:border-slate-800/80 dark:bg-[#09101a]">
            <div className="mx-auto max-w-[1260px] px-4 sm:px-6 lg:px-8">
              <div className="mx-auto max-w-2xl text-center">
                <h2 className="font-heading text-3xl font-bold tracking-tight text-[#111827] sm:text-4xl dark:text-white">
                  Boost &amp; Top-Up Packs
                </h2>
                <p className="mt-3 text-base text-[#586273] dark:text-slate-300">
                  Add extra AI credits, Voice Tutor turns, HD visuals, or extra student seats
                  whenever you need more capacity.
                </p>
              </div>

              <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {addonPlans.map((pack) => {
                  const grants = pack.addon_grants;
                  return (
                    <div
                      key={pack.id}
                      className="flex flex-col rounded-[24px] border border-[#DCE2EA] bg-[#F8FAFE] p-6 transition-all hover:border-[#BFD3EE] hover:bg-white hover:shadow-[0_18px_40px_-28px_rgba(17,24,39,0.22)] dark:border-slate-800 dark:bg-[#111b29]"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <h3 className="font-heading text-xl font-bold text-[#111827] dark:text-white">
                          {pack.name}
                        </h3>
                        <span className="shrink-0 font-heading text-2xl font-extrabold text-[#0966A6] tabular-nums dark:text-[#58b4ff]">
                          {formatCurrencyPrice(pack.price_ngn, pack.currency)}
                        </span>
                      </div>

                      {pack.description && (
                        <p className="mt-1.5 text-sm text-[#586273] dark:text-slate-300">
                          {pack.description}
                        </p>
                      )}

                      {grants && (
                        <div className="mt-4 flex flex-wrap gap-2">
                          {grants.credits > 0 && (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EAF3FB] px-3 py-1 text-xs font-semibold text-[#0966A6] dark:bg-sky-500/15 dark:text-[#58b4ff]">
                              <Zap className="h-3.5 w-3.5" />+{grants.credits.toLocaleString()}{" "}
                              Credits
                            </span>
                          )}
                          {grants.voice_turns > 0 && (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EEF0FF] px-3 py-1 text-xs font-semibold text-[#635BFF] dark:bg-indigo-500/15 dark:text-indigo-300">
                              <Mic className="h-3.5 w-3.5" />+
                              {grants.voice_turns.toLocaleString()} Voice Turns
                            </span>
                          )}
                          {grants.hd_images > 0 && (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E6F7F5] px-3 py-1 text-xs font-semibold text-[#0F766E] dark:bg-emerald-500/15 dark:text-emerald-300">
                              <ImageIcon className="h-3.5 w-3.5" />+
                              {grants.hd_images.toLocaleString()} HD Visuals
                            </span>
                          )}
                          {grants.extra_seats > 0 && (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEF3C7] px-3 py-1 text-xs font-semibold text-[#B45309] dark:bg-amber-500/15 dark:text-amber-300">
                              <Users className="h-3.5 w-3.5" />+
                              {grants.extra_seats.toLocaleString()} Extra Seats
                            </span>
                          )}
                        </div>
                      )}

                      {pack.display_features.length > 0 && (
                        <ul className="mt-4 flex-1 space-y-2">
                          {pack.display_features.map((feat, i) => (
                            <li
                              key={i}
                              className="flex items-start gap-2 text-xs text-[#586273] dark:text-slate-300"
                            >
                              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0966A6] dark:text-[#58b4ff]" />
                              <span>{feat}</span>
                            </li>
                          ))}
                        </ul>
                      )}

                      <Link
                        href={getPlanCtaHref(pack)}
                        className="mt-6 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-[#DCE2EA] bg-white px-5 py-2.5 text-sm font-semibold text-[#111827] transition-colors hover:border-[#0966A6] hover:bg-[#0966A6] hover:text-white dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:bg-[#0966A6]"
                      >
                        {firebaseUser ? "Top Up in Workspace" : "Get This Pack"}
                        <ArrowRight className="h-4 w-4" />
                      </Link>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* Included With Every Account Strip */}
        <section className="border-t border-[#E6ECF5] bg-[#F5F7FB] py-16 sm:py-20 dark:border-slate-800/80 dark:bg-[#0d1524]">
          <div className="mx-auto max-w-[1260px] px-4 sm:px-6 lg:px-8">
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {PLATFORM_ASSURANCES.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="rounded-[22px] border border-[#DCE2EA] bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-[#111b29]"
                  >
                    <div
                      className={cn(
                        "inline-flex h-11 w-11 items-center justify-center rounded-2xl",
                        item.accent
                      )}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <h3 className="mt-4 font-heading text-lg font-bold text-[#111827] dark:text-white">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-[#586273] dark:text-slate-300">
                      {item.description}
                    </p>
                  </div>
                );
              })}
            </div>

            {/* Concise Pricing FAQ */}
            <div className="mx-auto mt-16 max-w-3xl">
              <h2 className="text-center font-heading text-3xl font-bold tracking-tight text-[#111827] sm:text-4xl dark:text-white">
                Frequently asked questions
              </h2>

              <div className="mt-8 space-y-3">
                {PRICING_FAQS.map((item, idx) => {
                  const isOpen = openFaqIdx === idx;
                  return (
                    <div
                      key={item.q}
                      className="overflow-hidden rounded-[20px] border border-[#DCE2EA] bg-white transition-colors dark:border-slate-800 dark:bg-[#111b29]"
                    >
                      <button
                        type="button"
                        onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                        aria-expanded={isOpen}
                        className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left"
                      >
                        <span className="font-heading text-base font-bold text-[#111827] sm:text-lg dark:text-white">
                          {item.q}
                        </span>
                        <ChevronDown
                          className={cn(
                            "h-5 w-5 shrink-0 text-[#586273] transition-transform duration-200 dark:text-slate-400",
                            isOpen && "rotate-180 text-[#0966A6] dark:text-[#58b4ff]"
                          )}
                        />
                      </button>
                      {isOpen && (
                        <div className="border-t border-[#EDF1F7] px-6 py-4 text-sm leading-relaxed text-[#586273] dark:border-slate-800 dark:text-slate-300">
                          {item.a}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Homepage Matching Bottom CTA with Falling Pills */}
        <StarterCreditsCta />
      </main>

      <PublicFooter />
    </div>
  );
}
