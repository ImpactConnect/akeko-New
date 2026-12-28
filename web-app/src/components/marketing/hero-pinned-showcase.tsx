"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

interface HeroSceneData {
  id: string;
  indexLabel: string;
  tabLabel: string;
  headlineTop: string;
  headlineHighlight: string;
  description: string;
  primaryCtaLabel: string;
  primaryCtaHref: string;
  secondaryCtaLabel: string;
  secondaryCtaHref: string;
  visualImage: string;
  visualAlt: string;
  cardHeaderLabel: string;
  cardSelectorOptions: string[];
  cardChecks: string[];
  isConceptPreview?: boolean;
}

const HERO_SCENES: HeroSceneData[] = [
  {
    id: "ai-tutor",
    indexLabel: "01",
    tabLabel: "Adaptive AI Tutor",
    headlineTop: "An adaptive AI tutoring platform built for",
    headlineHighlight: "Nigerian scholars.",
    description:
      "Master complex subjects step by step in English, Yoruba, Igbo, Hausa, and Nigerian Pidgin — with personalized explanations, voice tutoring, and exam preparation.",
    primaryCtaLabel: "Start Learning for Free",
    primaryCtaHref: "/sign-up",
    secondaryCtaLabel: "Explore Akeko+",
    secondaryCtaHref: "/#features",
    visualImage: "/images/landing/hero-01-tutor.webp",
    visualAlt: "Nigerian student learning with headphones, laptop, and the Akeko+ AI Tutor robot",
    cardHeaderLabel: "Select Language:",
    cardSelectorOptions: ["English", "Yoruba", "Igbo", "Hausa", "Pidgin"],
    cardChecks: ["Concept Explanation", "Practice Questions", "Track Progress"],
  },
  {
    id: "exam-prep",
    indexLabel: "02",
    tabLabel: "Exam Preparation",
    headlineTop: "Focused exam preparation that helps students",
    headlineHighlight: "master every paper.",
    description:
      "Prepare confidently for JAMB, WAEC, NECO, BECE, and university course assessments with timed practice papers, diagram-aware theory grading, and topic-level mistake tracking.",
    primaryCtaLabel: "Start Exam Prep",
    primaryCtaHref: "/sign-up",
    secondaryCtaLabel: "Explore Akeko+",
    secondaryCtaHref: "/#features",
    visualImage: "/images/landing/hero-02-exam.webp",
    visualAlt: "Student solving timed practice exam questions next to the Akeko+ Exam Prep screen and stopwatch",
    cardHeaderLabel: "Exam Pathway:",
    cardSelectorOptions: ["JAMB UTME", "WAEC SSCE", "NECO", "BECE", "University"],
    cardChecks: ["Timed CBT & Theory", "AI Paper Diagnostics", "Mistake Vault Drills"],
  },
  {
    id: "academic-career",
    indexLabel: "03",
    tabLabel: "Academic & Career Growth",
    headlineTop: "From academic progress to your",
    headlineHighlight: "next opportunity.",
    description:
      "Connect adaptive study planning, ATS-ready CV creation, realistic career mapping, verified scholarships, and parent or school oversight in one unified platform.",
    primaryCtaLabel: "Create Free Account",
    primaryCtaHref: "/sign-up",
    secondaryCtaLabel: "Explore Akeko+",
    secondaryCtaHref: "/#features",
    visualImage: "/images/landing/hero-03-career.webp",
    visualAlt: "Young Nigerian scholar exploring STEM, Medicine, Business, and Arts career pathways",
    cardHeaderLabel: "Growth Track:",
    cardSelectorOptions: ["Study Planner", "ATS Resume", "Career Map", "Scholarships"],
    cardChecks: ["Weekly Smart Timetables", "Live Job-Link CV Tailor", "Verified Funding Feed"],
    isConceptPreview: true,
  },
];

export function HeroPinnedShowcase() {
  const trackRef = useRef<HTMLElement | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({
    "ai-tutor": "English",
    "exam-prep": "JAMB UTME",
    "academic-career": "Study Planner",
  });

  // Calm scroll-responsive content transition without heavy sliding card movement
  useEffect(() => {
    let rafId = 0;

    const handleUpdate = () => {
      rafId = 0;
      if (window.innerWidth < 1280) return;
      const el = trackRef.current;
      if (!el) return;

      const rect = el.getBoundingClientRect();
      const scrollable = Math.max(1, el.offsetHeight - window.innerHeight);
      const progress = Math.min(1, Math.max(0, -rect.top / scrollable));
      const nextIdx = progress < 0.34 ? 0 : progress < 0.68 ? 1 : 2;
      setActiveIdx((prev) => (prev === nextIdx ? prev : nextIdx));
    };

    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(handleUpdate);
    };

    handleUpdate();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  const jumpToStage = useCallback((idx: number) => {
    setActiveIdx(idx);
    const el = trackRef.current;
    if (!el || window.innerWidth < 1280) return;
    const scrollable = Math.max(1, el.offsetHeight - window.innerHeight);
    const targets = [0.02, 0.48, 0.92];
    const sectionTop = el.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({
      top: sectionTop + scrollable * (targets[idx] ?? 0),
      behavior: "smooth",
    });
  }, []);

  useEffect(() => {
    // Warm cache for hero slides 02 & 03 after initial paint
    const preload = [
      "/images/landing/hero-02-exam.webp",
      "/images/landing/hero-03-career.webp",
    ];
    for (const src of preload) {
      const img = new window.Image();
      img.decoding = "async";
      img.src = src;
    }
  }, []);

  const scene = HERO_SCENES[activeIdx] || HERO_SCENES[0];
  const currentOption = selectedOptions[scene.id] || scene.cardSelectorOptions[0];

  return (
    <section
      ref={trackRef}
      aria-label="Akeko+ Adaptive Learning Highlights"
      className="relative bg-[radial-gradient(ellipse_at_75%_28%,rgba(56,189,248,0.22),transparent_52%),radial-gradient(ellipse_at_60%_72%,rgba(99,91,255,0.14),transparent_54%),linear-gradient(180deg,#F2F7FF_0%,#EBF3FF_60%,#F5F7FB_100%)] xl:h-[210vh] dark:bg-[radial-gradient(ellipse_at_75%_28%,rgba(56,163,241,0.16),transparent_52%),radial-gradient(ellipse_at_60%_72%,rgba(99,91,255,0.14),transparent_54%),linear-gradient(180deg,#09101a_0%,#0f1929_100%)]"
    >
      {/* Subtle decorative flowing ribbon behind hero visual */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <svg
          className="absolute -right-24 top-0 h-[560px] w-[780px] opacity-55 dark:opacity-20"
          viewBox="0 0 780 560"
          fill="none"
        >
          <path
            d="M40 480C170 280 340 120 740 40C660 220 590 380 430 520C310 560 150 540 40 480Z"
            fill="url(#heroWaveGrad)"
          />
          <defs>
            <linearGradient
              id="heroWaveGrad"
              x1="40"
              y1="480"
              x2="740"
              y2="40"
              gradientUnits="userSpaceOnUse"
            >
              <stop stopColor="#93C5FD" stopOpacity="0.45" />
              <stop offset="0.55" stopColor="#60A5FA" stopOpacity="0.35" />
              <stop offset="1" stopColor="#818CF8" stopOpacity="0.4" />
            </linearGradient>
          </defs>
        </svg>
      </div>

      {/* Stationary Sticky Hero Canvas */}
      <div className="xl:sticky xl:top-16 xl:flex xl:min-h-[calc(100vh-5.5rem)] xl:items-center">
        <div className="relative z-10 mx-auto w-full max-w-[1360px] px-4 pb-16 pt-10 sm:px-6 lg:px-8 lg:pb-20 lg:pt-8">
          <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-6">
            {/* LEFT 5 COLUMNS: Headline, Copy, Primary/Secondary Pills & Calm Stage Switcher */}
            <div key={scene.id} className="chapter-enter space-y-6 lg:col-span-5">
              <h1 className="font-heading text-4xl font-bold leading-[1.06] tracking-tight text-[#0F172A] sm:text-5xl lg:text-[3.45rem] dark:text-white">
                {scene.headlineTop}{" "}
                <span className="proofreader-mark-amber">{scene.headlineHighlight}</span>
              </h1>

              <p className="max-w-[46ch] text-base leading-relaxed text-[#334155] sm:text-lg dark:text-slate-300">
                {scene.description}
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-1">
                <Link
                  href={scene.primaryCtaHref}
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-[#1450B8] px-7 py-3 text-sm font-semibold text-white shadow-[0_10px_24px_-10px_rgba(20,80,184,0.65)] transition-colors hover:bg-[#0E3D91]"
                >
                  {scene.primaryCtaLabel}
                  <ArrowRight className="h-4 w-4" />
                </Link>

                <Link
                  href={scene.secondaryCtaHref}
                  className="inline-flex min-h-[48px] items-center gap-2.5 rounded-full border border-[#DCE2EA] bg-white px-6 py-3 text-sm font-semibold text-[#0F172A] shadow-xs transition-colors hover:border-[#1450B8]/40 hover:bg-[#F8FAFC] dark:border-slate-700 dark:bg-[#111b29] dark:text-white dark:hover:bg-slate-800"
                >
                  <span>{scene.secondaryCtaLabel}</span>
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#1450B8] text-white">
                    <ArrowRight className="h-3 w-3" />
                  </span>
                </Link>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs font-semibold text-[#475569] dark:text-slate-400">
                <Link
                  href="/sign-in"
                  className="hover:text-[#0966A6] hover:underline dark:hover:text-[#58b4ff]"
                >
                  Sign In
                </Link>
                <a
                  href="https://play.google.com/store/apps/details?id=com.akeko.app"
                  target="_blank"
                  rel="noreferrer"
                  className="hover:text-[#0966A6] hover:underline dark:hover:text-[#58b4ff]"
                >
                  Get Android App
                </a>

                <div
                  className="flex items-center gap-1.5 sm:ml-auto"
                  role="tablist"
                  aria-label="Hero topics"
                >
                  {HERO_SCENES.map((s, idx) => {
                    const active = idx === activeIdx;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => jumpToStage(idx)}
                        className={cn(
                          "min-h-[36px] rounded-full px-3 py-1.5 font-mono text-[11px] font-bold transition-colors",
                          active
                            ? "bg-[#1450B8] text-white"
                            : "bg-white/80 text-[#475569] hover:bg-white hover:text-[#0F172A] dark:bg-slate-800/80 dark:text-slate-300"
                        )}
                      >
                        {s.indexLabel}/03
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* RIGHT 7 COLUMNS: Seamless Transparent Hero Cutout + Floating Frosted Card */}
            <div className="relative lg:col-span-7">
              <div
                key={`visual-${scene.id}`}
                className="chapter-enter relative mx-auto flex max-w-[740px] flex-col items-center lg:items-end"
              >
                {/* Embedded Transparent Cutout Image (No Box Frame) */}
                <div className="relative w-full max-w-[660px]">
                  <img
                    src={scene.visualImage}
                    alt={scene.visualAlt}
                    width={935}
                    height={490}
                    loading="eager"
                    decoding="async"
                    fetchPriority="high"
                    className="mx-auto max-h-[410px] w-full select-none object-contain drop-shadow-[0_18px_32px_rgba(15,23,42,0.14)]"
                  />
                </div>

                {/* Floating Frosted Glass Interactive Card */}
                <div className="relative z-20 -mt-3 w-full max-w-[300px] rounded-[20px] border border-white/95 bg-white/92 p-4 shadow-[0_20px_48px_-20px_rgba(15,23,42,0.22)] backdrop-blur-md sm:w-[270px] lg:absolute lg:-bottom-4 lg:right-0 lg:mt-0 dark:border-slate-700/80 dark:bg-[#111b29]/95">
                  <div className="flex items-center justify-between gap-2 pb-2.5">
                    <label
                      htmlFor={`hero-select-${scene.id}`}
                      className="text-xs font-semibold text-[#0F172A] dark:text-slate-200"
                    >
                      {scene.cardHeaderLabel}
                    </label>
                    <div className="relative">
                      <select
                        id={`hero-select-${scene.id}`}
                        value={currentOption}
                        onChange={(e) =>
                          setSelectedOptions((prev) => ({
                            ...prev,
                            [scene.id]: e.target.value,
                          }))
                        }
                        className="appearance-none rounded-lg border border-[#DCE2EA] bg-[#F8FAFC] py-1 pl-2.5 pr-6 text-xs font-bold text-[#0966A6] focus:border-[#0966A6] dark:border-slate-700 dark:bg-slate-800 dark:text-[#58b4ff]"
                      >
                        {scene.cardSelectorOptions.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                      <ChevronDown
                        className="pointer-events-none absolute right-1.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#0966A6] dark:text-[#58b4ff]"
                        aria-hidden="true"
                      />
                    </div>
                  </div>

                  <ul className="space-y-2 pt-0.5">
                    {scene.cardChecks.map((item) => (
                      <li
                        key={item}
                        className="flex items-center gap-2 text-xs font-semibold text-[#1E293B] sm:text-sm dark:text-slate-200"
                      >
                        <CheckCircle2
                          className="h-4 w-4 shrink-0 fill-[#2563EB]/15 text-[#2563EB] dark:text-[#58b4ff]"
                          aria-hidden="true"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>

                  {scene.isConceptPreview && (
                    <p className="mt-2.5 text-[11px] font-medium text-[#586273] dark:text-slate-400">
                      Concept workspace preview
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
