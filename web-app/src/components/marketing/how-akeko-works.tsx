"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Briefcase,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  ClipboardList,
  FileSearch,
  GraduationCap,
  LayoutGrid,
  Monitor,
  Play,
  RefreshCw,
  Target,
  TrendingUp,
} from "lucide-react";
import { cn } from "@/lib/utils";

const ALL_EXAM_MODES = [
  "Smart Adaptive Mix (60/25/15)",
  "Past Questions CBT (JAMB, WAEC, NECO)",
  "JAMB /400 Marathon (45Q Sprint or 180Q Full)",
  "Syllabus Knowledge Test",
  "Adaptive Diagnostic Placement",
  "Weakness & Gap Drill",
  "Custom Practice Exam (Notes, MCQ or Theory)",
];

const BADGE_COLORS: Record<number, string> = {
  1: "bg-[#1D6CF6] text-white",
  2: "bg-[#8B3DFF] text-white",
  3: "bg-[#16B84E] text-white",
  4: "bg-[#F59E0B] text-white",
};

interface StepCardItem {
  num: number;
  title: string;
  subtitle: string;
  iconKind:
    | "books"
    | "play"
    | "chart-up"
    | "grid"
    | "cbt"
    | "bars"
    | "cycle"
    | "assess"
    | "target"
    | "checklist";
  hasExamModesExpand?: boolean;
}

interface FeatureRowSpec {
  id: string;
  title: string;
  description: string;
  ctaLabel: string;
  ctaHref: string;
  illustration: string;
  illustrationAlt: string;
  headerIcon: "tutor" | "exam" | "career";
  rowShellCls: string;
  iconCircleCls: string;
  ctaCls: string;
  steps: StepCardItem[];
}

const FEATURE_ROWS: FeatureRowSpec[] = [
  {
    id: "ai-tutor",
    title: "AI Tutor",
    description: "Get personalised explanations and learning support anytime.",
    ctaLabel: "Learn More",
    ctaHref: "/sign-up",
    illustration: "/images/landing/how-ai-tutor-3d.webp",
    illustrationAlt: "Akeko+ 3D AI Tutor robot holding an open study book",
    headerIcon: "tutor",
    rowShellCls:
      "border-[#BFDBFE]/90 bg-[linear-gradient(100deg,#E8F4FF_0%,#F6FAFF_45%,#EBF5FF_100%)] dark:border-sky-800/60 dark:bg-[linear-gradient(100deg,#0e1e33_0%,#111b29_50%,#0e1d30_100%)]",
    iconCircleCls: "bg-[#16C456] text-white",
    ctaCls:
      "bg-[#A7D3FF] text-[#0E3A8A] hover:bg-[#1450B8] hover:text-white dark:bg-sky-500/20 dark:text-[#7CC4FF] dark:hover:bg-[#1450B8] dark:hover:text-white",
    steps: [
      {
        num: 1,
        title: "Select Tutor Mode",
        subtitle: "Syllabus · Open Tutor · Voice Tutor · Upload Note",
        iconKind: "books",
      },
      {
        num: 2,
        title: "Learn with AI",
        subtitle: "Get step-by-step explanations.",
        iconKind: "play",
      },
      {
        num: 3,
        title: "Check Understanding",
        subtitle: "Take quizzes and get feedback.",
        iconKind: "chart-up",
      },
    ],
  },
  {
    id: "ai-exam-prep",
    title: "AI Exam Prep",
    description: "Practice with confidence using AI-powered past questions and mock exams.",
    ctaLabel: "Start Practicing",
    ctaHref: "/sign-up",
    illustration: "/images/landing/how-exam-prep-3d.webp",
    illustrationAlt: "Exam clipboard, stacked textbooks, and blue countdown stopwatch",
    headerIcon: "exam",
    rowShellCls:
      "border-[#E9D5FF]/95 bg-[linear-gradient(100deg,#F5EEFF_0%,#FAF7FF_45%,#F3EAFF_100%)] dark:border-purple-800/50 dark:bg-[linear-gradient(100deg,#1a1430_0%,#131829_50%,#19132e_100%)]",
    iconCircleCls: "bg-[#8B3DFF] text-white",
    ctaCls:
      "bg-[#D6C7FF] text-[#3B178A] hover:bg-[#7C3AED] hover:text-white dark:bg-purple-500/25 dark:text-purple-200 dark:hover:bg-[#7C3AED] dark:hover:text-white",
    steps: [
      {
        num: 1,
        title: "Select Exam Mode",
        subtitle: "Adaptive Mix · Past Questions · JAMB/WAEC · More",
        iconKind: "grid",
        hasExamModesExpand: true,
      },
      {
        num: 2,
        title: "Take the Test",
        subtitle: "Timed or untimed practice.",
        iconKind: "cbt",
      },
      {
        num: 3,
        title: "View Results",
        subtitle: "Know your strengths and gaps.",
        iconKind: "bars",
      },
      {
        num: 4,
        title: "Get Revision Plan",
        subtitle: "Focus on weak topics.",
        iconKind: "cycle",
      },
    ],
  },
  {
    id: "career-advisor",
    title: "Career Advisor",
    description: "Explore career options and build a future-ready skillset.",
    ctaLabel: "Explore Careers",
    ctaHref: "/sign-up",
    illustration: "/images/landing/how-career-advisor-3d.webp",
    illustrationAlt: "STEM, Medicine, Business, and Arts career pathway signpost with graduation cap",
    headerIcon: "career",
    rowShellCls:
      "border-[#BBF7D0]/90 bg-[linear-gradient(100deg,#ECFBEC_0%,#F7FDF6_45%,#EBF9EC_100%)] dark:border-emerald-800/50 dark:bg-[linear-gradient(100deg,#0f241c_0%,#111b27_50%,#0e221b_100%)]",
    iconCircleCls: "bg-[#16C456] text-white",
    ctaCls:
      "bg-[#8AF02D] text-[#0E3F14] hover:bg-[#16A34A] hover:text-white dark:bg-emerald-500/25 dark:text-emerald-200 dark:hover:bg-[#16A34A] dark:hover:text-white",
    steps: [
      {
        num: 1,
        title: "AI Assess Student",
        subtitle: "Analyse strengths and weaknesses.",
        iconKind: "assess",
      },
      {
        num: 2,
        title: "Map Careers",
        subtitle: "Find careers that match your profile.",
        iconKind: "target",
      },
      {
        num: 3,
        title: "Check Requirements",
        subtitle: "Know the skills and next steps.",
        iconKind: "checklist",
      },
    ],
  },
];

function StepGraphic({ kind }: { kind: StepCardItem["iconKind"] }) {
  switch (kind) {
    case "books":
      return (
        <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EBF4FF] text-[#1D6CF6] dark:bg-sky-500/15 dark:text-[#60A5FA]">
          <BookOpen className="h-6 w-6" strokeWidth={2.2} />
        </span>
      );
    case "play":
      return (
        <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#1D6CF6] text-white shadow-xs">
          <Play className="ml-0.5 h-5 w-5 fill-white" />
        </span>
      );
    case "chart-up":
      return (
        <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#E6F7F5] text-[#16A34A] dark:bg-emerald-500/15 dark:text-emerald-400">
          <TrendingUp className="h-6 w-6" strokeWidth={2.3} />
        </span>
      );
    case "grid":
      return (
        <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EBF4FF] text-[#1D6CF6] dark:bg-sky-500/15 dark:text-[#60A5FA]">
          <LayoutGrid className="h-6 w-6" strokeWidth={2.2} />
        </span>
      );
    case "cbt":
      return (
        <span className="inline-flex h-11 w-14 flex-col items-center justify-center rounded-xl bg-[#1D6CF6] text-white shadow-xs">
          <Monitor className="h-4 w-4" />
          <span className="font-mono text-[9px] font-extrabold leading-none">CBT</span>
        </span>
      );
    case "bars":
      return (
        <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EBF4FF] text-[#16A34A] dark:bg-emerald-500/15 dark:text-emerald-400">
          <BarChart3 className="h-6 w-6" strokeWidth={2.3} />
        </span>
      );
    case "cycle":
      return (
        <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EBF4FF] text-[#1D6CF6] dark:bg-sky-500/15 dark:text-[#60A5FA]">
          <RefreshCw className="h-6 w-6" strokeWidth={2.3} />
        </span>
      );
    case "assess":
      return (
        <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EBF4FF] text-[#1D6CF6] dark:bg-sky-500/15 dark:text-[#60A5FA]">
          <FileSearch className="h-6 w-6" strokeWidth={2.2} />
        </span>
      );
    case "target":
      return (
        <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#FCE7F3] text-[#DB2777] dark:bg-pink-500/15 dark:text-pink-400">
          <Target className="h-6 w-6" strokeWidth={2.3} />
        </span>
      );
    case "checklist":
      return (
        <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EBF4FF] text-[#1D6CF6] dark:bg-sky-500/15 dark:text-[#60A5FA]">
          <ClipboardList className="h-6 w-6" strokeWidth={2.2} />
        </span>
      );
  }
}

export function HowAkekoWorks() {
  const [showAllExamModes, setShowAllExamModes] = useState(false);

  return (
    <section
      aria-labelledby="how-akeko-works-heading"
      className="relative isolate overflow-hidden bg-[linear-gradient(145deg,#F2F7FF_0%,#E8F3FF_42%,#F3ECFF_85%,#EEF7FF_100%)] py-20 lg:py-24 dark:bg-[linear-gradient(145deg,#09101a_0%,#0f1a2d_50%,#14142b_100%)]"
    >
      {/* Subtle Sky-Blue & Lavender Aura Backdrop */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute -right-24 -top-24 h-[420px] w-[520px] rounded-full bg-[#C4B5FD]/25 blur-3xl dark:bg-indigo-500/10" />
        <div className="absolute -bottom-24 -left-24 h-[380px] w-[480px] rounded-full bg-[#93C5FD]/30 blur-3xl dark:bg-sky-500/10" />
      </div>

      <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8">
        {/* Centered Header Matching Reference Image 1 */}
        <div className="mx-auto mb-12 max-w-3xl text-center">
          <div className="mb-3 flex items-center justify-center gap-3">
            <span className="h-px w-16 bg-[#93C5FD] sm:w-28 dark:bg-sky-700" aria-hidden="true" />
            <span className="rounded-full bg-[#CBE4FF] px-4 py-1 text-xs font-bold text-[#1450B8] dark:bg-sky-500/20 dark:text-[#7CC4FF]">
              How It Works
            </span>
            <span className="h-px w-16 bg-[#93C5FD] sm:w-28 dark:bg-sky-700" aria-hidden="true" />
          </div>

          <h2
            id="how-akeko-works-heading"
            className="font-heading text-4xl font-bold tracking-tight text-[#0D1B4C] sm:text-5xl dark:text-white"
          >
            How <span className="proofreader-mark-amber">Akeko+</span> works
          </h2>

          <p className="mx-auto mt-3 max-w-[60ch] text-sm font-medium text-[#1E293B] sm:text-base dark:text-slate-300">
            A smarter, more engaging way to learn,{" "}
            <span className="proofreader-mark-amber">prepare and plan</span> for a brighter future.
          </p>
        </div>

        {/* Three Independent Horizontal Feature Rows (AI Tutor, AI Exam Prep, Career Advisor) */}
        <div className="space-y-6 lg:space-y-7">
          {FEATURE_ROWS.map((row) => {
            const HeaderIcon =
              row.headerIcon === "tutor"
                ? GraduationCap
                : row.headerIcon === "exam"
                  ? ClipboardCheck
                  : Briefcase;

            return (
              <div
                key={row.id}
                className={cn(
                  "rounded-[28px] border p-5 shadow-[0_18px_46px_-26px_rgba(15,23,42,0.2)] sm:p-6 lg:px-7 lg:py-6",
                  row.rowShellCls
                )}
              >
                <div className="grid items-center gap-6 lg:grid-cols-12 lg:gap-5">
                  {/* Left: 3D Cutout Illustration (2 cols on lg) */}
                  <div className="flex justify-center lg:col-span-2">
                    <img
                      src={row.illustration}
                      alt={row.illustrationAlt}
                      width={260}
                      height={220}
                      loading="lazy"
                      decoding="async"
                      className="h-36 w-auto max-w-[200px] select-none object-contain drop-shadow-[0_12px_20px_rgba(15,23,42,0.14)] lg:h-40"
                    />
                  </div>

                  {/* Middle: Feature Title, Short Description & Tinted Pill CTA (3 cols on lg) */}
                  <div className="space-y-3 border-[#CBD5E1]/70 lg:col-span-3 lg:border-l lg:pl-5 dark:border-slate-700/70">
                    <div className="flex items-center gap-3">
                      <span
                        className={cn(
                          "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full shadow-xs",
                          row.iconCircleCls
                        )}
                      >
                        <HeaderIcon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <h3 className="font-heading text-2xl font-bold text-[#0D1B4C] dark:text-white">
                        {row.title}
                      </h3>
                    </div>

                    <p className="text-sm leading-snug text-[#1E293B] dark:text-slate-300">
                      {row.description}
                    </p>

                    <div className="pt-1">
                      <Link
                        href={row.ctaHref}
                        className={cn(
                          "inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold transition-colors",
                          row.ctaCls
                        )}
                      >
                        <span>{row.ctaLabel}</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>

                  {/* Right: Numbered White Step Cards with Overlapping Top Badges & Intra-Row Arrows (7 cols on lg) */}
                  <div className="lg:col-span-7">
                    <div className="flex flex-col gap-5 pt-3 md:flex-row md:items-stretch md:gap-2">
                      {row.steps.map((step, sIdx) => (
                        <Fragment key={`${row.id}-${step.num}`}>
                          <div className="relative flex flex-1 flex-col items-center rounded-[20px] border border-white/95 bg-white px-3.5 pb-4 pt-7 text-center shadow-[0_12px_30px_-18px_rgba(15,23,42,0.18)] dark:border-slate-700/80 dark:bg-[#111b29]">
                            {/* Overlapping Top-Center Number Badge */}
                            <span
                              className={cn(
                                "absolute -top-3.5 left-1/2 flex h-7 w-7 -translate-x-1/2 items-center justify-center rounded-full font-mono text-xs font-extrabold shadow-sm tabular-nums",
                                BADGE_COLORS[step.num] || BADGE_COLORS[1]
                              )}
                            >
                              {step.num}
                            </span>

                            <StepGraphic kind={step.iconKind} />

                            <h4 className="mt-2.5 text-sm font-bold leading-snug text-[#0F172A] dark:text-white">
                              {step.title}
                            </h4>

                            <p className="mt-1 text-xs leading-relaxed text-[#475569] dark:text-slate-300">
                              {step.subtitle}
                            </p>

                            {step.hasExamModesExpand && (
                              <div className="mt-2 w-full">
                                <button
                                  type="button"
                                  onClick={() => setShowAllExamModes((v) => !v)}
                                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1D6CF6] hover:underline dark:text-[#60A5FA]"
                                >
                                  {showAllExamModes ? (
                                    <>
                                      Hide modes <ChevronUp className="h-3 w-3" />
                                    </>
                                  ) : (
                                    <>
                                      View all 7 modes <ChevronDown className="h-3 w-3" />
                                    </>
                                  )}
                                </button>
                                {showAllExamModes && (
                                  <ul className="mt-2 space-y-1 rounded-xl border border-[#E2EAF5] bg-[#F8FAFC] p-2.5 text-left text-[11px] font-medium text-[#334155] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                                    {ALL_EXAM_MODES.map((m) => (
                                      <li key={m}>• {m}</li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            )}
                          </div>

                          {/* Intra-Row Connector Arrow Only (Never between separate rows) */}
                          {sIdx < row.steps.length - 1 && (
                            <div
                              aria-hidden="true"
                              className="hidden shrink-0 items-center justify-center text-[#1D4ED8] md:flex dark:text-[#60A5FA]"
                            >
                              <ArrowRight className="h-4 w-4" strokeWidth={2.5} />
                            </div>
                          )}
                        </Fragment>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
