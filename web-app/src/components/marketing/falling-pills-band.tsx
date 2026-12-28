"use client";

import { FallingPillsPhysicsLayer } from "@/components/marketing/falling-pills-physics-layer";

export function FallingPillsBand() {
  return (
    <section
      aria-label="Akeko+ Learning Ecosystem Highlights"
      className="relative isolate flex min-h-[480px] items-start justify-center overflow-hidden bg-[linear-gradient(180deg,#F5F7FB_0%,#EEF4FB_55%,#E9F1FC_100%)] pb-48 pt-14 sm:min-h-[520px] sm:pb-56 sm:pt-16 dark:bg-[linear-gradient(180deg,#0b1320_0%,#111b29_55%,#0d1726_100%)]"
    >
      {/* Fast Gravity-Stacking Educational Pills Resting on Container Floor */}
      <FallingPillsPhysicsLayer seedOffset={0} />

      {/* Centered Editorial Narrative Bridge */}
      <div className="relative z-10 mx-auto max-w-3xl px-4 text-center sm:px-6">
        <div className="rounded-[22px] border border-[#DCE2EA]/90 bg-white/88 px-6 py-8 shadow-[0_18px_45px_-28px_rgba(17,24,39,0.2)] backdrop-blur-md sm:px-10 sm:py-10 dark:border-slate-700/80 dark:bg-[#111827]/88">
          <p className="font-heading text-3xl font-bold tracking-tight text-[#111827] sm:text-4xl dark:text-white">
            Your Learning. Your Pace.{" "}
            <span className="proofreader-mark">Your Future.</span>
          </p>
          <p className="mx-auto mt-3 max-w-[52ch] text-base leading-relaxed text-[#586273] dark:text-slate-300">
            Learn smarter. Understand better. Achieve more—across secondary exams,
            university courses, career growth, and family or school oversight.
          </p>
        </div>
      </div>
    </section>
  );
}
