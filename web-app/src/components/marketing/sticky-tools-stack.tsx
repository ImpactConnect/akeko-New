"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, CheckCircle2, Globe2, Sparkles } from "lucide-react";
import { PLATFORM_TOOLS, type PlatformToolCard } from "@/components/marketing/landing-content";
import { cn } from "@/lib/utils";

const TOOL_SHORT_LABELS: Record<string, string> = {
  "ai-tutor": "AI Tutor",
  "exam-prep": "Exam Prep",
  "study-planner": "Study Planner",
  "resume-studio": "Resume Studio",
  "career-pathways": "Career Map",
  "shared-progress": "Parent & School",
};

const TOOL_FLOATING_PILLS: Record<string, { items: string[]; badge: string }> = {
  "ai-tutor": {
    items: ["Mathematics", "Physics", "Chemistry", "Biology", "English"],
    badge: "5 Languages",
  },
  "exam-prep": {
    items: ["JAMB /400", "WAEC Theory", "NECO CBT", "BECE Prep", "Mistake Vault"],
    badge: "Timed Mocks",
  },
  "study-planner": {
    items: ["Weakness First", "Pomodoro 25m", "Crunch Mode", "Streak Shield", "Weekly PDF"],
    badge: "Auto-Rebalance",
  },
  "resume-studio": {
    items: ["Live Job URL", "ATS Keyword", "Cover Letter", "SOP Editor", "PDF Print"],
    badge: "5 A4 Layouts",
  },
  "career-pathways": {
    items: ["WAEC Combos", "JAMB Cutoffs", "University Fit", "SIWES Roles", "Scholarships"],
    badge: "Verified Paths",
  },
  "shared-progress": {
    items: ["Study Groups", "Mock Battles", "Parent Digest", "Class Rosters", "Credit Guard"],
    badge: "Connected Portals",
  },
};

function PeekingSideCard({
  tool,
  side,
  depth,
  onSelect,
}: {
  tool: PlatformToolCard;
  side: "left" | "right";
  depth: 1 | 2;
  onSelect: () => void;
}) {
  const shortTitle = TOOL_SHORT_LABELS[tool.id] || tool.category;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-label={`View tool ${tool.number}: ${tool.title}`}
      className={cn(
        "group relative flex h-[370px] w-[148px] shrink-0 flex-col justify-between overflow-hidden rounded-[22px] border border-[#DCE2EA] bg-white/95 p-3.5 text-left shadow-[0_14px_34px_-20px_rgba(15,23,42,0.2)] transition-all duration-300 hover:-translate-y-1 hover:border-[#1450B8]/50 dark:border-slate-700/80 dark:bg-[#111b29]/95",
        depth === 2 && "hidden xl:flex h-[332px] w-[132px] opacity-85",
        side === "left" && depth === 1 && "-mr-6 z-20",
        side === "left" && depth === 2 && "-mr-8 z-10",
        side === "right" && depth === 1 && "-ml-6 z-20",
        side === "right" && depth === 2 && "-ml-8 z-10"
      )}
    >
      <div>
        <span className="inline-block rounded-full bg-[#EAF3FB] px-2 py-0.5 font-mono text-[11px] font-bold text-[#1450B8] dark:bg-sky-500/15 dark:text-[#58b4ff]">
          {tool.number}
        </span>
        <p className="mt-2 font-heading text-sm font-bold leading-snug text-[#0F172A] group-hover:text-[#1450B8] dark:text-white dark:group-hover:text-[#58b4ff]">
          {shortTitle}
        </p>
      </div>

      <div className="mt-3 flex flex-1 items-center justify-center overflow-hidden rounded-xl bg-[linear-gradient(145deg,#EBF5FF_0%,#F3EEFF_100%)] p-2 dark:bg-slate-800/70">
        <img
          src={tool.image}
          alt={tool.title}
          width={220}
          height={260}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-contain drop-shadow-sm transition-transform duration-300 group-hover:scale-105"
        />
      </div>
    </button>
  );
}

export function StickyToolsStack() {
  const trackRef = useRef<HTMLElement | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);

  // Desktop scroll-pinned progression: stays fixed while scrolling through all 6 tools
  useEffect(() => {
    let rafId = 0;

    const updateOnScroll = () => {
      rafId = 0;
      if (window.innerWidth < 1280) return;
      const el = trackRef.current;
      if (!el) return;

      const rect = el.getBoundingClientRect();
      const scrollable = Math.max(1, el.offsetHeight - window.innerHeight);
      const progress = Math.min(1, Math.max(0, -rect.top / scrollable));
      const nextIdx = Math.min(
        PLATFORM_TOOLS.length - 1,
        Math.floor(progress * PLATFORM_TOOLS.length)
      );
      setActiveIdx((prev) => (prev === nextIdx ? prev : nextIdx));
    };

    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(updateOnScroll);
    };

    updateOnScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  const jumpToTool = useCallback((idx: number) => {
    const safeIdx = (idx + PLATFORM_TOOLS.length) % PLATFORM_TOOLS.length;
    setActiveIdx(safeIdx);
    const el = trackRef.current;
    if (!el || window.innerWidth < 1280) return;
    const scrollable = Math.max(1, el.offsetHeight - window.innerHeight);
    const targetProgress = (safeIdx + 0.12) / PLATFORM_TOOLS.length;
    const sectionTop = el.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({
      top: sectionTop + scrollable * targetProgress,
      behavior: "smooth",
    });
  }, []);

  const activeTool = PLATFORM_TOOLS[activeIdx] || PLATFORM_TOOLS[0];
  const floatingMeta = TOOL_FLOATING_PILLS[activeTool.id] || {
    items: activeTool.uiSnippetRows.map((r) => r.label),
    badge: activeTool.capabilityValue,
  };

  // Compute cyclic peeking side cards (2 on left, 2 on right) so deck always looks balanced
  const total = PLATFORM_TOOLS.length;
  const leftFarIdx = (activeIdx + 2) % total;
  const leftNearIdx = (activeIdx + 1) % total;
  const rightNearIdx = (activeIdx + 4) % total;
  const rightFarIdx = (activeIdx + 5) % total;

  return (
    <section
      id="features"
      ref={trackRef}
      aria-labelledby="six-tools-heading"
      className="relative bg-[linear-gradient(180deg,#F5F7FB_0%,#EDF4FF_55%,#F5F7FB_100%)] xl:h-[380vh] dark:bg-[linear-gradient(180deg,#09101a_0%,#0e1726_55%,#09101a_100%)]"
    >
      {/* Pinned Sticky Stage on Desktop */}
      <div className="xl:sticky xl:top-16 xl:flex xl:min-h-[calc(100vh-4rem)] xl:items-center">
        <div className="mx-auto w-full max-w-[1360px] px-4 py-14 sm:px-6 lg:px-8 lg:py-10">
          {/* Section Heading Matching Screenshot */}
          <div className="mx-auto mb-10 max-w-3xl text-center">
            <h2
              id="six-tools-heading"
              className="font-heading text-3xl font-bold tracking-tight text-[#0F172A] sm:text-4xl lg:text-[2.85rem] dark:text-white"
            >
              Six tools built around{" "}
              <span className="proofreader-mark-violet italic text-[#1D4ED8] dark:text-[#818CF8]">
                real
              </span>{" "}
              academic work
            </h2>
          </div>

          {/* Mobile / Tablet Tool Pill Selector */}
          <div className="mb-5 flex gap-2 overflow-x-auto pb-2 xl:hidden">
            {PLATFORM_TOOLS.map((t, idx) => (
              <button
                key={t.id}
                type="button"
                onClick={() => jumpToTool(idx)}
                className={cn(
                  "min-h-[40px] shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors",
                  idx === activeIdx
                    ? "border-[#1450B8] bg-[#1450B8] text-white"
                    : "border-[#DCE2EA] bg-white text-[#334155] dark:border-slate-700 dark:bg-[#111b29] dark:text-slate-300"
                )}
              >
                {t.number} · {TOOL_SHORT_LABELS[t.id] || t.category}
              </button>
            ))}
          </div>

          {/* Fanned Horizontal Card Deck Stage */}
          <div className="relative flex items-center justify-center">
            {/* Left Peeking Cards (Desktop) */}
            <div className="hidden items-center xl:flex">
              <PeekingSideCard
                tool={PLATFORM_TOOLS[leftFarIdx]}
                side="left"
                depth={2}
                onSelect={() => jumpToTool(leftFarIdx)}
              />
              <PeekingSideCard
                tool={PLATFORM_TOOLS[leftNearIdx]}
                side="left"
                depth={1}
                onSelect={() => jumpToTool(leftNearIdx)}
              />
            </div>

            {/* CENTER ACTIVE SHOWCASE CARD */}
            <article
              key={activeTool.id}
              className="chapter-enter relative z-30 w-full max-w-[790px] overflow-hidden rounded-[26px] border border-[#CFE0F5] bg-white p-6 shadow-[0_26px_68px_-24px_rgba(20,80,184,0.28)] sm:p-8 lg:p-9 dark:border-slate-700 dark:bg-[#111b29]"
            >
              <div className="grid items-center gap-7 md:grid-cols-12">
                {/* Left Content Column (6 cols) */}
                <div className="space-y-4 md:col-span-6">
                  <div className="flex items-center gap-2.5">
                    <span className="inline-flex h-7 min-w-[34px] items-center justify-center rounded-full bg-[#1450B8] px-2.5 font-mono text-xs font-bold text-white tabular-nums">
                      {activeTool.number}
                    </span>
                    <span className="text-sm font-bold text-[#0F172A] dark:text-slate-200">
                      {activeTool.category}
                    </span>
                  </div>

                  <h3 className="font-heading text-2xl font-bold leading-tight tracking-tight text-[#0F172A] sm:text-[1.85rem] dark:text-white">
                    {activeTool.title}
                  </h3>

                  <p className="text-sm leading-relaxed text-[#475569] dark:text-slate-300">
                    {activeTool.description}
                  </p>

                  <ul className="space-y-2 pt-1">
                    {activeTool.bullets.map((bullet) => (
                      <li
                        key={bullet}
                        className="flex items-start gap-2.5 text-xs font-semibold leading-snug text-[#1E293B] sm:text-sm dark:text-slate-200"
                      >
                        <CheckCircle2
                          className="mt-0.5 h-4 w-4 shrink-0 fill-[#1450B8]/15 text-[#1450B8] dark:text-[#58b4ff]"
                          aria-hidden="true"
                        />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="pt-2">
                    <Link
                      href={activeTool.ctaHref}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#1450B8] px-6 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#0E3D91]"
                    >
                      {activeTool.ctaLabel}
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </div>
                </div>

                {/* Right Luminous Visual + Stacked Floating Pills (6 cols) */}
                <div className="md:col-span-6">
                  <div className="relative overflow-hidden rounded-[20px] bg-[radial-gradient(circle_at_30%_30%,rgba(56,189,248,0.28),transparent_60%),radial-gradient(circle_at_75%_75%,rgba(99,91,255,0.24),transparent_60%),linear-gradient(145deg,#E0F2FE_0%,#EEF2FF_55%,#E0F7F4_100%)] p-4 sm:p-5 dark:bg-[linear-gradient(145deg,#0f223d_0%,#171b3d_60%,#0f292b_100%)]">
                    <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-12 sm:gap-3">
                      {/* Tool 3D Robot Visual (Transparent Cutout) */}
                      <div className="flex items-center justify-center p-1 sm:col-span-7">
                        <div className="aspect-[4/4.4] w-full max-w-[220px] sm:max-w-none">
                          <img
                            src={activeTool.image}
                            alt={activeTool.title}
                            width={420}
                            height={440}
                            loading="eager"
                            decoding="async"
                            className="h-full w-full select-none object-contain drop-shadow-[0_14px_24px_rgba(15,23,42,0.18)]"
                          />
                        </div>
                      </div>

                      {/* Stacked Floating Capability Pills (Matching Reference) */}
                      <div className="flex flex-wrap gap-2 sm:col-span-5 sm:block sm:space-y-2">
                        {floatingMeta.items.map((pillLabel, pIdx) => (
                          <div
                            key={pillLabel}
                            className="flex items-center gap-2 rounded-full border border-white/90 bg-white/95 px-3 py-1.5 text-[11px] font-bold text-[#0F172A] shadow-xs dark:border-slate-700 dark:bg-[#111b29]/95 dark:text-slate-100"
                          >
                            <span
                              className={cn(
                                "h-2 w-2 shrink-0 rounded-full",
                                pIdx % 3 === 0
                                  ? "bg-[#F59E0B]"
                                  : pIdx % 3 === 1
                                    ? "bg-[#635BFF]"
                                    : "bg-[#19A99A]"
                              )}
                              aria-hidden="true"
                            />
                            <span className="truncate">{pillLabel}</span>
                          </div>
                        ))}

                        <div className="flex items-center gap-1.5 rounded-full border border-[#19A99A]/30 bg-[#E6F7F5] px-3 py-1.5 text-[11px] font-bold text-[#0F766E] dark:bg-emerald-500/15 dark:text-emerald-300">
                          {activeTool.id === "ai-tutor" ? (
                            <Globe2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          )}
                          <span className="truncate">{floatingMeta.badge}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </article>

            {/* Right Peeking Cards (Desktop) */}
            <div className="hidden items-center xl:flex">
              <PeekingSideCard
                tool={PLATFORM_TOOLS[rightNearIdx]}
                side="right"
                depth={1}
                onSelect={() => jumpToTool(rightNearIdx)}
              />
              <PeekingSideCard
                tool={PLATFORM_TOOLS[rightFarIdx]}
                side="right"
                depth={2}
                onSelect={() => jumpToTool(rightFarIdx)}
              />
            </div>
          </div>

          {/* Bottom Navigation Bar: Dark Navy Circular Left/Right Arrows + Progress Dots */}
          <div className="mt-7 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => jumpToTool(activeIdx - 1)}
              aria-label="Previous tool"
              className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#1E293B] text-white shadow-md transition-colors hover:bg-[#1450B8] dark:bg-slate-800 dark:hover:bg-[#1450B8]"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-0.5" role="tablist" aria-label="Platform tools">
              {PLATFORM_TOOLS.map((t, idx) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={idx === activeIdx}
                  aria-label={`Tool ${t.number}: ${t.category}`}
                  onClick={() => jumpToTool(idx)}
                  className="inline-flex min-h-[44px] min-w-[28px] items-center justify-center px-1"
                >
                  <span
                    className={cn(
                      "block h-2.5 rounded-full transition-all",
                      idx === activeIdx
                        ? "w-8 bg-[#1450B8] dark:bg-[#58b4ff]"
                        : "w-2.5 bg-[#CBD5E1] hover:bg-[#94A3B8] dark:bg-slate-700"
                    )}
                  />
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => jumpToTool(activeIdx + 1)}
              aria-label="Next tool"
              className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#1E293B] text-white shadow-md transition-colors hover:bg-[#1450B8] dark:bg-slate-800 dark:hover:bg-[#1450B8]"
            >
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
