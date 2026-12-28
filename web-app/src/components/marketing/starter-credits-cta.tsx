"use client";

import Link from "next/link";
import { ArrowRight, Award, Target } from "lucide-react";
import { FallingPillsPhysicsLayer } from "@/components/marketing/falling-pills-physics-layer";

export function StarterCreditsCta() {
  return (
    <section
      aria-labelledby="starter-credits-heading"
      className="relative isolate overflow-hidden bg-[linear-gradient(180deg,#F5F7FB_0%,#EEF4FB_55%,#E9F1FC_100%)] pb-48 pt-14 sm:pb-56 sm:pt-16 dark:bg-[linear-gradient(180deg,#0d1524_0%,#111b29_55%,#0b1320_100%)]"
    >
      {/* Matching Fast Gravity-Stacking Educational Pills Resting on Container Floor */}
      <FallingPillsPhysicsLayer seedOffset={2} />

      <div className="relative z-10 mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-4xl rounded-[24px] border border-[#DCE2EA]/90 bg-white/90 px-6 py-12 text-center shadow-[0_20px_50px_-30px_rgba(17,24,39,0.22)] backdrop-blur-md sm:px-12 sm:py-16 dark:border-slate-700/80 dark:bg-[#111b29]/90">
          <div className="mx-auto mb-5 inline-flex items-center gap-2 rounded-full bg-[#E6F7F5] px-4 py-1.5 text-xs font-bold text-[#0F766E] dark:bg-emerald-500/15 dark:text-emerald-300">
            <Award className="h-4 w-4" aria-hidden="true" />
            <span>50 Free Starter AI Credits</span>
          </div>

          <h2
            id="starter-credits-heading"
            className="font-heading text-3xl font-bold tracking-tight text-[#111827] sm:text-4xl lg:text-5xl dark:text-white"
          >
            Begin your next study session.
          </h2>

          <p className="mx-auto mt-4 max-w-[54ch] text-base leading-relaxed text-[#586273] dark:text-slate-300">
            Create an account and explore five-language adaptive AI tutoring, guided
            examination preparation, study planning and career support.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
            <Link
              href="/sign-up"
              className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-[#0966A6] px-7 py-3 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#075286]"
            >
              Create Free Account
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/about"
              className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-[#DCE2EA] bg-white px-6 py-3 text-sm font-semibold text-[#111827] transition-colors hover:bg-[#F5F7FB] dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800"
            >
              Read Our Mission
              <Target className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
