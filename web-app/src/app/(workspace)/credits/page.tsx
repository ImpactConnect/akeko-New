"use client";

import { useEffect, useState } from "react";
import { collection, getDocs, orderBy, query, where } from "firebase/firestore";
import { Zap, Ticket, ShieldCheck, CheckCircle2 } from "lucide-react";
import { useAuth } from "@/components/providers/app-providers";
import { callCloudFunction, getFirebaseDb } from "@/lib/firebase/client";
import type { CreditPlan } from "@/types/models";

const FALLBACK_PLANS: CreditPlan[] = [
  { id: "starter", name: "Starter Pack", credits: 100, price: 1500, currency: "NGN", description: "Great for weekly JAMB/WAEC practice" },
  { id: "scholar", name: "Scholar Pro", credits: 350, price: 4500, currency: "NGN", popular: true, description: "Best value for AI Tutor, Exam Prep & ATS Resumes" },
  { id: "unlimited", name: "Monthly Unlimited", credits: 9999, price: 9500, currency: "NGN", isUnlimited: true, description: "Unlimited AI Tutor, CBT grading & Career sessions" },
];

export default function CreditsWalletPage() {
  const { profile, firebaseUser } = useAuth();
  const [plans, setPlans] = useState<CreditPlan[]>(FALLBACK_PLANS);
  const [sponsorCode, setSponsorCode] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [redeeming, setRedeeming] = useState(false);

  useEffect(() => {
    const loadPlans = async () => {
      try {
        const db = getFirebaseDb();
        const q = query(
          collection(db, "credit_plans"),
          where("active", "==", true),
          orderBy("price")
        );
        const snap = await getDocs(q);
        if (!snap.empty) {
          setPlans(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<CreditPlan, "id">),
            }))
          );
        }
      } catch {
        // Keep fallback display plans when unauthenticated
      }
    };
    loadPlans();
  }, []);

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sponsorCode.trim()) return;
    if (!firebaseUser) {
      setStatusMessage("Please sign in first to redeem a sponsor code.");
      return;
    }
    setRedeeming(true);
    setStatusMessage(null);
    try {
      const redeem = callCloudFunction<{ code: string }, { message?: string }>("redeemSponsorCode");
      const res = await redeem({ code: sponsorCode.trim() });
      setStatusMessage(res.data?.message || "Sponsor code redeemed successfully!");
      setSponsorCode("");
    } catch (err: unknown) {
      setStatusMessage(err instanceof Error ? err.message : "Could not redeem sponsor code.");
    } finally {
      setRedeeming(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border bg-card p-6">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-cyan-500/10 px-3 py-1 text-xs font-bold text-cyan-600 dark:text-cyan-400">
            <Zap className="h-3.5 w-3.5" /> Unified AI Wallet
          </span>
          <h1 className="mt-2 font-heading text-3xl font-extrabold">
            {profile?.is_unlimited ? "Unlimited Plan Active" : `${profile?.ai_credits ?? 50} AI Credits`}
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Credits purchased on web work instantly on your Akeko+ Android app (and vice versa).
          </p>
        </div>

        <form onSubmit={handleRedeem} className="flex w-full max-w-sm gap-2">
          <div className="relative flex-1">
            <Ticket className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={sponsorCode}
              onChange={(e) => setSponsorCode(e.target.value)}
              placeholder="Enter sponsor / school code"
              className="w-full rounded-xl border bg-background py-2.5 pl-9 pr-3 text-xs outline-none focus:border-brand"
            />
          </div>
          <button
            type="submit"
            disabled={redeeming}
            className="rounded-xl bg-brand px-4 py-2.5 text-xs font-bold text-white hover:bg-brand-dark disabled:opacity-50"
          >
            {redeeming ? "..." : "Redeem"}
          </button>
        </form>
      </div>

      {statusMessage && (
        <div className="rounded-xl border border-brand/30 bg-brand-light px-4 py-3 text-xs font-semibold text-brand">
          {statusMessage}
        </div>
      )}

      <div className="grid gap-5 md:grid-cols-3">
        {plans.map((plan) => (
          <div
            key={plan.id}
            className={`flex flex-col rounded-2xl border bg-card p-6 ${
              plan.popular ? "ring-2 ring-brand" : ""
            }`}
          >
            {plan.popular && (
              <span className="mb-3 self-start rounded-full bg-brand-light px-3 py-1 text-[11px] font-bold text-brand">
                Most Popular
              </span>
            )}
            <h2 className="font-heading text-lg font-extrabold">{plan.name}</h2>
            <p className="mt-1 text-xs text-muted-foreground">{plan.description}</p>
            <p className="mt-5 font-heading text-3xl font-extrabold">
              ₦{Number(plan.price).toLocaleString("en-NG")}
            </p>
            <p className="mt-1 text-xs font-semibold text-cyan-600 dark:text-cyan-400">
              {plan.isUnlimited ? "Unlimited AI Usage (30 days)" : `${plan.credits} AI Credits`}
            </p>
            <ul className="mt-4 flex-1 space-y-2 text-xs text-muted-foreground">
              <li className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> AI Tutor, CBT RAG &amp; Resume Studio
              </li>
              <li className="flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-brand" /> Secured by Paystack Web Checkout
              </li>
            </ul>
            <button
              type="button"
              onClick={() =>
                setStatusMessage(
                  `Paystack checkout for ${plan.name} connects to verifyPaystackPayment once NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY is set in web-app/.env.local.`
                )
              }
              className="mt-6 rounded-xl bg-brand py-2.5 text-xs font-bold text-white transition hover:bg-brand-dark"
            >
              Pay with Paystack
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
