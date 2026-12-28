"use client";

import { useMemo, useState } from "react";
import { Pause, Play } from "lucide-react";
import { PRESERVED_TESTIMONIALS } from "@/components/marketing/landing-content";
import { cn } from "@/lib/utils";

const REVIEW_FILTERS = ["All", "JAMB / WAEC", "University", "Graduate", "Parent"] as const;

export function TestimonialsMarquee() {
  const [reviewFilter, setReviewFilter] = useState<string>("All");
  const [marqueePaused, setMarqueePaused] = useState(false);

  const filteredReviews = useMemo(() => {
    const base =
      reviewFilter === "All"
        ? PRESERVED_TESTIMONIALS
        : PRESERVED_TESTIMONIALS.filter((r) => r.stage === reviewFilter);
    if (base.length <= 2) {
      return [...base, ...base, ...base];
    }
    return base;
  }, [reviewFilter]);

  const marqueeItems = useMemo(
    () => [...filteredReviews, ...filteredReviews],
    [filteredReviews]
  );

  return (
    <section
      id="reviews"
      aria-labelledby="testimonials-heading"
      className="bg-white py-20 lg:py-28 dark:bg-[#09101a]"
    >
      <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-end">
          <div>
            <h2
              id="testimonials-heading"
              className="font-heading text-3xl font-bold tracking-tight text-[#111827] sm:text-4xl dark:text-white"
            >
              What Students Are Saying
            </h2>
            <p className="mt-2 max-w-[54ch] text-base text-[#586273] dark:text-slate-300">
              Real experiences from secondary candidates, university undergraduates, graduates,
              parents, and schools across Nigeria.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {REVIEW_FILTERS.map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setReviewFilter(tab)}
                className={cn(
                  "min-h-[44px] rounded-full px-4 py-2 text-xs font-semibold transition-colors",
                  reviewFilter === tab
                    ? "bg-[#0966A6] text-white"
                    : "border border-[#DCE2EA] bg-white text-[#111827] hover:border-[#0966A6] dark:border-slate-700 dark:bg-[#111b29] dark:text-slate-200"
                )}
              >
                {tab}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setMarqueePaused((p) => !p)}
              aria-label={marqueePaused ? "Resume review autoscroll" : "Pause review autoscroll"}
              title={marqueePaused ? "Resume autoscroll" : "Pause autoscroll"}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[#DCE2EA] bg-white text-[#111827] transition-colors hover:border-[#0966A6] hover:text-[#0966A6] dark:border-slate-700 dark:bg-[#111b29] dark:text-slate-200"
            >
              {marqueePaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </div>

      {/* Horizontal Marquee Viewport (Pauses on Hover / Focus / Toggle; Swipeable when Paused) */}
      <div
        className={cn(
          "review-marquee-viewport mt-10 py-2",
          marqueePaused && "overflow-x-auto"
        )}
      >
        <div
          key={reviewFilter}
          data-paused={marqueePaused ? "true" : "false"}
          className="review-marquee-track px-4 sm:px-6 lg:px-8"
        >
          {marqueeItems.map((rev, idx) => (
            <blockquote
              key={`${rev.name}-${idx}`}
              aria-hidden={idx >= filteredReviews.length}
              className="flex w-[min(320px,calc(100vw-2rem))] shrink-0 flex-col justify-between rounded-[20px] border border-[#DCE2EA] bg-white p-6 shadow-[0_12px_32px_-24px_rgba(17,24,39,0.2)] transition-colors hover:border-[#0966A6]/50 sm:w-[400px] sm:p-7 dark:border-slate-800 dark:bg-[#111b29]"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span
                    aria-hidden="true"
                    className="font-heading text-4xl leading-none text-[#0966A6] dark:text-[#58b4ff]"
                  >
                    &ldquo;
                  </span>
                  <span className="rounded-full bg-[#EAF3FB] px-3 py-1 font-mono text-xs font-semibold text-[#0966A6] dark:bg-sky-500/15 dark:text-[#58b4ff]">
                    {rev.outcome}
                  </span>
                </div>

                <p className="font-heading text-lg leading-[1.6] text-[#111827] dark:text-slate-100">
                  {rev.quote}
                </p>
              </div>

              <footer className="mt-7 flex items-center justify-between gap-3 pt-5">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F5F7FB] font-mono text-xs font-semibold text-[#111827] dark:bg-slate-800 dark:text-white">
                    {rev.initials}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#111827] dark:text-white">
                      {rev.name}
                    </p>
                    <p className="truncate text-xs text-[#586273] dark:text-slate-400">
                      {rev.role}, {rev.location}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 rounded-full border border-[#DCE2EA] bg-[#F5F7FB] px-2.5 py-1 text-xs font-semibold text-[#586273] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {rev.stage}
                </span>
              </footer>
            </blockquote>
          ))}
        </div>
      </div>

      <p className="mt-5 px-4 text-center text-xs text-[#586273] dark:text-slate-400">
        Tap the pause button or hover over any review card to pause and swipe horizontally.
      </p>
    </section>
  );
}
