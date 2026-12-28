import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  BookOpen,
  Bot,
  Briefcase,
  Building2,
  CheckCircle2,
  Compass,
  Eye,
  GraduationCap,
  Languages,
  ShieldCheck,
  Smartphone,
  Users,
} from "lucide-react";
import { PublicNavbar } from "@/components/layout/public-navbar";
import { PublicFooter } from "@/components/layout/public-footer";
import { StarterCreditsCta } from "@/components/marketing/starter-credits-cta";
import { JsonLd } from "@/components/seo/json-ld";
import { buildBreadcrumbJsonLd, buildOrganizationJsonLd } from "@/lib/seo/structured-data";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "About Akeko+ — Our Vision, Goals & Mission for African Scholars",
  description:
    "Learn how Akeko+ (by ImpactTech Solutions) builds exam readiness, multilingual AI tutoring, adaptive study planning, career guidance, and family/school oversight for African learners.",
  alternates: { canonical: "/about" },
  openGraph: {
    url: "/about",
    title: "About Akeko+ — Our Vision, Goals & Mission for African Scholars",
    description:
      "Learn how Akeko+ builds exam readiness, 5-language AI tutoring, career guidance, and family/school oversight for African learners.",
  },
};

const CORE_GOALS = [
  {
    icon: GraduationCap,
    accent: "bg-[#EAF3FB] text-[#0966A6] dark:bg-sky-500/15 dark:text-[#58b4ff]",
    title: "Close the Exam Readiness Gap Without Guesswork",
    description:
      "Put authentic timed simulations, diagram-aware theory grading, and topic-level Mistake Vaults into every learner's hands ahead of BECE, WAEC, NECO, JAMB, and university exams.",
    outcomes: [
      "Full 4-subject UTME marathon practice scored out of 400",
      "Instant isolation of weak syllabus topics after every mock attempt",
      "Custom course mocks built directly from uploaded lecture PDFs and notes",
    ],
  },
  {
    icon: Languages,
    accent: "bg-[#EEF0FF] text-[#635BFF] dark:bg-indigo-500/15 dark:text-indigo-300",
    title: "Remove Language Barriers From Deep Understanding",
    description:
      "Enable learners to ask questions, unpack dense STEM proofs, and hear patient explanations in English, Yoruba, Igbo, Hausa, or Nigerian Pidgin across written and voice sessions.",
    outcomes: [
      "Five-language voice and text tutoring grounded in local curricula",
      "Step-by-step derivations that teach underlying methods, not shortcuts",
      "Flashcards and quick concept checks synthesized from every study session",
    ],
  },
  {
    icon: Compass,
    accent: "bg-[#E6F7F5] text-[#0F766E] dark:bg-emerald-500/15 dark:text-emerald-300",
    title: "Connect Classroom Effort to Real Careers and Funding",
    description:
      "Guide every scholar from secondary stream discovery through SIWES placements, ATS-ready resumes, mock interviews, and international fellowships.",
    outcomes: [
      "Accurate WAEC and JAMB subject combination mapping for target courses",
      "Clean A4 CV layouts tailored directly from live job or grant links",
      "Verified directory of undergraduate, Master's, and PhD funding openings",
    ],
  },
  {
    icon: Users,
    accent: "bg-[#EBF1FC] text-[#1450B8] dark:bg-blue-500/15 dark:text-blue-300",
    title: "Unite Students, Parents, and Schools on One Academic Ledger",
    description:
      "Give families and institutions structured portals for schemes of work, timed cohort mocks, and weekly mastery digests so support stays proactive.",
    outcomes: [
      "Parent dashboards showing real study streaks, weak subjects, and hours",
      "School workspaces for class rosters, assigned exams, and cohort analytics",
      "Guardian-controlled AI credit allocation and sponsored student hubs",
    ],
  },
];

const JOURNEY_STAGES = [
  {
    icon: GraduationCap,
    accent: "bg-[#EAF3FB] text-[#0966A6] dark:bg-sky-500/15 dark:text-[#58b4ff]",
    stage: "Secondary Scholars",
    span: "JSS1 to SS3 & UTME",
    focus: "Foundation & Board Mastery",
    summary:
      "Build steady daily habits with adaptive timetables, 5-language homework help, BECE/WAEC/NECO/JAMB drills, and early career-stream exploration.",
  },
  {
    icon: BookOpen,
    accent: "bg-[#EEF0FF] text-[#635BFF] dark:bg-indigo-500/15 dark:text-indigo-300",
    stage: "University Students",
    span: "100L to Final Year",
    focus: "Coursework & SIWES Readiness",
    summary:
      "Turn bulky departmental handouts into interactive tutorials and mock exams, forecast semester CGPA goals, and prepare SIWES-ready resumes.",
  },
  {
    icon: Briefcase,
    accent: "bg-[#E6F7F5] text-[#0F766E] dark:bg-emerald-500/15 dark:text-emerald-300",
    stage: "Graduates & Early Career",
    span: "NYSC, Job Seekers & Postgrad",
    focus: "Interviews & Global Fellowships",
    summary:
      "Audit and tailor resumes to specific job or fellowship links, practise with rubric-scored mock interview panels, and track curated funding.",
  },
  {
    icon: Building2,
    accent: "bg-[#EBF1FC] text-[#1450B8] dark:bg-blue-500/15 dark:text-blue-300",
    stage: "Parents, Schools & Sponsors",
    span: "Families & Institutions",
    focus: "Visible Outcomes at Scale",
    summary:
      "Monitor real mastery trends across children or cohorts, publish scheduled class assessments, and distribute safe AI credit access at scale.",
  },
];

const OPERATING_PRINCIPLES = [
  {
    icon: Bot,
    accent: "bg-[#EAF3FB] text-[#0966A6] dark:bg-sky-500/15 dark:text-[#58b4ff]",
    title: "Teach the Method, Never the Shortcut",
    text: "Our AI Tutor and grading engines are engineered for Socratic explanation and syllabus rigor—guiding learners to understand how an equation, diagram, or accounting entry works rather than handing out bare answers.",
  },
  {
    icon: ShieldCheck,
    accent: "bg-[#E6F7F5] text-[#0F766E] dark:bg-emerald-500/15 dark:text-emerald-300",
    title: "Student-Owned Privacy & NDPR Compliance",
    text: "Student records belong strictly to the student and authorized guardians. Akeko+ operates under Nigeria's NDPR 2019 and NDPA 2023 frameworks: we never sell learner profiles or train public third-party models on private chats or CVs.",
  },
  {
    icon: Smartphone,
    accent: "bg-[#EEF0FF] text-[#635BFF] dark:bg-indigo-500/15 dark:text-indigo-300",
    title: "Built for Real Everyday Access",
    text: "From desktop study sessions to Android phones on variable connections, Akeko+ is designed to stay fast, readable, keyboard-accessible, and synced across devices so consistency never breaks.",
  },
];

export default function AboutPage() {
  return (
    <div className="akeko-landing min-h-screen overflow-x-clip bg-white text-[#111827] dark:bg-[#09101a] dark:text-[#eef2f7]">
      <JsonLd
        data={[
          buildOrganizationJsonLd(),
          buildBreadcrumbJsonLd([
            { name: "Home", path: "/" },
            { name: "About", path: "/about" },
          ]),
        ]}
      />
      <PublicNavbar />

      <main>
        {/* ================================================================= */}
        {/* 1. AKEKO+ 2.0 EDITORIAL HERO                                      */}
        {/* ================================================================= */}
        <section className="relative overflow-hidden bg-[radial-gradient(ellipse_at_76%_18%,rgba(56,189,248,0.22),transparent_52%),radial-gradient(ellipse_at_22%_72%,rgba(99,91,255,0.13),transparent_54%),linear-gradient(180deg,#F2F7FF_0%,#EBF3FF_58%,#F5F7FB_100%)] pb-16 pt-14 sm:pb-20 sm:pt-20 dark:bg-[radial-gradient(ellipse_at_76%_18%,rgba(56,163,241,0.16),transparent_52%),radial-gradient(ellipse_at_22%_72%,rgba(99,91,255,0.14),transparent_54%),linear-gradient(180deg,#09101a_0%,#0f1929_100%)]">
          {/* Flowing Decorative Wave Matching Homepage Hero */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            <svg
              className="absolute -right-24 -top-8 h-[500px] w-[760px] opacity-55 dark:opacity-20"
              viewBox="0 0 800 600"
              fill="none"
            >
              <defs>
                <linearGradient id="aboutHeroWave" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#60A5FA" stopOpacity="0.45" />
                  <stop offset="55%" stopColor="#818CF8" stopOpacity="0.32" />
                  <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.18" />
                </linearGradient>
              </defs>
              <path
                d="M90 480 C 170 290, 390 340, 500 185 C 585 65, 705 70, 820 135 L 820 560 L 90 560 Z"
                fill="url(#aboutHeroWave)"
              />
            </svg>
          </div>

          <div className="relative z-10 mx-auto max-w-[1320px] px-4 sm:px-6 lg:px-8">
            <div className="grid items-center gap-12 lg:grid-cols-12">
              <div className="space-y-6 lg:col-span-7">
                <h1 className="font-heading text-4xl font-bold leading-[1.08] tracking-tight text-[#111827] sm:text-5xl lg:text-[3.5rem] dark:text-white">
                  Building an enduring learning and career workbench for{" "}
                  <span className="proofreader-mark-amber">African scholars.</span>
                </h1>

                <p className="max-w-[58ch] text-base leading-relaxed text-[#586273] sm:text-lg dark:text-slate-300">
                  Students across Nigeria and Africa rarely lack ambition—they lack a single,
                  trustworthy workspace that stays with them from secondary school exams through
                  university coursework, scholarships, and their first career milestones.
                </p>

                <p className="max-w-[58ch] text-base leading-relaxed text-[#586273] dark:text-slate-300">
                  Akeko+ brings multilingual AI tutoring, exam preparation, adaptive study planning,
                  career mapping, ATS resume crafting, and parent or school oversight into one
                  disciplined platform built around real academic work.
                </p>

                <div className="flex flex-wrap items-center gap-3.5 pt-2">
                  <Link
                    href="/sign-up"
                    className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-[#0966A6] px-7 py-3 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#075286]"
                  >
                    Create Free Account
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link
                    href="/pricing"
                    className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-[#DCE2EA] bg-white px-6 py-3 text-sm font-semibold text-[#111827] transition-colors hover:border-[#0966A6] hover:bg-[#F5F7FB] dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800"
                  >
                    View Pricing
                  </Link>
                  <Link
                    href="/contact"
                    className="inline-flex min-h-[48px] items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold text-[#0966A6] transition-colors hover:bg-white/70 dark:text-[#58b4ff] dark:hover:bg-slate-800/60"
                  >
                    Partner With Us
                  </Link>
                </div>
              </div>

              <div className="lg:col-span-5">
                <div className="relative mx-auto max-w-lg rounded-[30px] border border-[#DCE2EA]/90 bg-white/85 p-5 shadow-[0_28px_60px_-34px_rgba(17,24,39,0.28)] backdrop-blur-md dark:border-slate-800 dark:bg-[#111b29]/90">
                  <img
                    src="/images/landing/stage-trio.webp"
                    alt="Secondary school, university, and graduate Nigerian learners using Akeko+"
                    width={1200}
                    height={600}
                    loading="eager"
                    decoding="async"
                    fetchPriority="high"
                    className="h-auto w-full rounded-[22px] object-contain"
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ================================================================= */}
        {/* 2. OUR VISION — LUMINOUS EDITORIAL CARD                           */}
        {/* ================================================================= */}
        <section className="bg-white py-16 sm:py-20 dark:bg-[#09101a]">
          <div className="mx-auto max-w-[1260px] px-4 sm:px-6 lg:px-8">
            <div className="relative overflow-hidden rounded-[28px] border border-[#DCE2EA] bg-[linear-gradient(135deg,#FFFFFF_0%,#F6FAFF_100%)] p-8 shadow-[0_22px_50px_-34px_rgba(17,24,39,0.22)] sm:p-12 dark:border-slate-800 dark:bg-[linear-gradient(135deg,#111b29_0%,#0f172a_100%)]">
              <div className="grid items-start gap-8 lg:grid-cols-12">
                <div className="space-y-4 lg:col-span-4">
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EAF3FB] text-[#0966A6] dark:bg-sky-500/15 dark:text-[#58b4ff]">
                    <Eye className="h-5 w-5" />
                  </span>
                  <h2 className="font-heading text-3xl font-bold tracking-tight text-[#111827] dark:text-white">
                    Our Vision
                  </h2>
                  <p className="text-sm leading-relaxed text-[#586273] dark:text-slate-300">
                    Where we are taking African digital education over the next decade.
                  </p>
                </div>

                <div className="space-y-5 lg:col-span-8">
                  <blockquote className="font-heading text-2xl font-semibold leading-snug text-[#111827] sm:text-3xl dark:text-white">
                    &ldquo;An Africa where a learner&apos;s postal code, school budget, or first
                    language never limits their exam mastery, university admission, or global
                    career readiness.&rdquo;
                  </blockquote>

                  <p className="text-base leading-relaxed text-[#586273] dark:text-slate-300">
                    For decades, high-quality private tutoring, realistic exam coaching, and
                    structured career mentorship were available only to a small fraction of
                    families. Meanwhile, most digital tools fragmented the student journey into
                    isolated quiz apps that stopped the moment a single exam ended.
                  </p>

                  <p className="text-base leading-relaxed text-[#586273] dark:text-slate-300">
                    Our vision is a continuous academic infrastructure: a single scholar workspace
                    that understands Nigerian and African curricula deeply, teaches patiently in
                    familiar local languages, keeps parents and teachers transparently informed,
                    and carries every student&apos;s verified progress forward into scholarships,
                    internships, and meaningful careers.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ================================================================= */}
        {/* 3. CORE GOALS — ROUNDED FROSTED CARDS                             */}
        {/* ================================================================= */}
        <section className="border-t border-[#E6ECF5] bg-[#F5F7FB] py-16 sm:py-20 dark:border-slate-800/80 dark:bg-[#0d1524]">
          <div className="mx-auto max-w-[1260px] px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="font-heading text-3xl font-bold tracking-tight text-[#111827] sm:text-4xl dark:text-white">
                The Core Goals Driving{" "}
                <span className="proofreader-mark-amber">Akeko+</span>
              </h2>
              <p className="mx-auto mt-3 max-w-[54ch] text-base text-[#586273] dark:text-slate-300">
                Every capability we ship is measured against four concrete outcomes for students,
                families, and schools.
              </p>
            </div>

            <div className="mt-12 grid gap-6 md:grid-cols-2">
              {CORE_GOALS.map((goal) => {
                const Icon = goal.icon;
                return (
                  <article
                    key={goal.title}
                    className="flex flex-col justify-between space-y-5 rounded-[28px] border border-[#DCE2EA] bg-white p-7 shadow-[0_22px_50px_-34px_rgba(17,24,39,0.2)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#BFD3EE] sm:p-8 dark:border-slate-800 dark:bg-[#111b29]"
                  >
                    <div className="space-y-4">
                      <span
                        className={cn(
                          "inline-flex h-12 w-12 items-center justify-center rounded-2xl",
                          goal.accent
                        )}
                      >
                        <Icon className="h-5 w-5" />
                      </span>

                      <h3 className="font-heading text-2xl font-bold text-[#111827] dark:text-white">
                        {goal.title}
                      </h3>

                      <p className="text-sm leading-relaxed text-[#586273] dark:text-slate-300">
                        {goal.description}
                      </p>
                    </div>

                    <ul className="space-y-2.5 border-t border-[#EDF1F7] pt-5 dark:border-slate-800">
                      {goal.outcomes.map((outcome) => (
                        <li
                          key={outcome}
                          className="flex items-start gap-2.5 text-sm leading-snug text-[#374151] dark:text-slate-200"
                        >
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0966A6] dark:text-[#58b4ff]" />
                          <span>{outcome}</span>
                        </li>
                      ))}
                    </ul>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* ================================================================= */}
        {/* 4. ONE CONTINUOUS PLATFORM ACROSS EVERY STAGE                     */}
        {/* ================================================================= */}
        <section className="border-t border-[#E6ECF5] bg-white py-16 sm:py-20 dark:border-slate-800/80 dark:bg-[#09101a]">
          <div className="mx-auto max-w-[1260px] space-y-10 px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl space-y-3">
              <h2 className="font-heading text-3xl font-bold tracking-tight text-[#111827] sm:text-4xl dark:text-white">
                Designed to Grow With Every Learner
              </h2>
              <p className="text-base text-[#586273] dark:text-slate-300">
                Instead of starting over at each academic transition, Akeko+ adapts its
                syllabus, exam engine, and career toolkit as learners advance.
              </p>
            </div>

            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
              {JOURNEY_STAGES.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.stage}
                    className="flex flex-col rounded-[24px] border border-[#DCE2EA] bg-[#F8FAFE] p-6 transition-all hover:border-[#BFD3EE] hover:bg-white hover:shadow-[0_18px_40px_-28px_rgba(17,24,39,0.22)] dark:border-slate-800 dark:bg-[#111b29]"
                  >
                    <span
                      className={cn(
                        "inline-flex h-11 w-11 items-center justify-center rounded-2xl",
                        item.accent
                      )}
                    >
                      <Icon className="h-5 w-5" />
                    </span>

                    <div className="mt-4">
                      <p className="text-xs font-bold text-[#0966A6] dark:text-[#58b4ff]">
                        {item.span}
                      </p>
                      <h3 className="mt-1 font-heading text-xl font-bold text-[#111827] dark:text-white">
                        {item.stage}
                      </h3>
                    </div>

                    <p className="mt-2 text-xs font-semibold text-[#374151] dark:text-slate-200">
                      {item.focus}
                    </p>
                    <p className="mt-2 text-sm leading-relaxed text-[#586273] dark:text-slate-300">
                      {item.summary}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* ================================================================= */}
        {/* 5. OPERATING PRINCIPLES & PARTNERSHIPS                            */}
        {/* ================================================================= */}
        <section className="border-t border-[#E6ECF5] bg-[#F5F7FB] py-16 sm:py-20 dark:border-slate-800/80 dark:bg-[#0d1524]">
          <div className="mx-auto max-w-[1260px] space-y-12 px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="font-heading text-3xl font-bold tracking-tight text-[#111827] sm:text-4xl dark:text-white">
                Built With Pedagogical Integrity and Trust
              </h2>
              <p className="mx-auto mt-3 max-w-[54ch] text-base text-[#586273] dark:text-slate-300">
                Technology in education only matters when students genuinely learn more and families
                can trust how their records are protected.
              </p>
            </div>

            <div className="grid gap-6 md:grid-cols-3">
              {OPERATING_PRINCIPLES.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="space-y-4 rounded-[24px] border border-[#DCE2EA] bg-white p-7 shadow-xs dark:border-slate-800 dark:bg-[#111b29]"
                  >
                    <span
                      className={cn(
                        "inline-flex h-11 w-11 items-center justify-center rounded-2xl",
                        item.accent
                      )}
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                    <h3 className="font-heading text-xl font-bold text-[#111827] dark:text-white">
                      {item.title}
                    </h3>
                    <p className="text-sm leading-relaxed text-[#586273] dark:text-slate-300">
                      {item.text}
                    </p>
                  </div>
                );
              })}
            </div>

            <div className="grid gap-6 rounded-[28px] border border-[#DCE2EA] bg-white p-8 shadow-[0_22px_50px_-34px_rgba(17,24,39,0.2)] md:grid-cols-2 md:p-10 dark:border-slate-800 dark:bg-[#111b29]">
              <div className="space-y-4">
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#E6F7F5] text-[#0F766E] dark:bg-emerald-500/15 dark:text-emerald-300">
                  <ShieldCheck className="h-5 w-5" />
                </span>
                <h3 className="font-heading text-2xl font-bold text-[#111827] dark:text-white">
                  NDPR &amp; NDPA 2023 Stewardship
                </h3>
                <p className="text-sm leading-relaxed text-[#586273] dark:text-slate-300">
                  Akeko+ aligns with the Nigeria Data Protection Regulation (NDPR) and the
                  Nigeria Data Protection Act (NDPA 2023). Learner chats, exam histories, and
                  uploaded resumes stay isolated to your account and are never sold to third
                  parties.
                </p>
                <Link
                  href="/privacy"
                  className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-[#0966A6] hover:underline dark:text-[#58b4ff]"
                >
                  Read Privacy &amp; AI Data Policy <ArrowRight className="h-4 w-4" />
                </Link>
              </div>

              <div className="space-y-4">
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EAF3FB] text-[#0966A6] dark:bg-sky-500/15 dark:text-[#58b4ff]">
                  <Award className="h-5 w-5" />
                </span>
                <h3 className="font-heading text-2xl font-bold text-[#111827] dark:text-white">
                  Partner With ImpactTech Solutions
                </h3>
                <p className="text-sm leading-relaxed text-[#586273] dark:text-slate-300">
                  We work with secondary schools, tertiary institutions, state ministries,
                  scholarship foundations, and community sponsors to onboard student cohorts,
                  deploy term CBT exams, and sponsor AI credit access at scale.
                </p>
                <Link
                  href="/contact"
                  className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-[#0966A6] hover:underline dark:text-[#58b4ff]"
                >
                  Contact Our Partnerships Team <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* ================================================================= */}
        {/* 6. BOTTOM CTA WITH GRAVITY-STACKING PILLS                         */}
        {/* ================================================================= */}
        <StarterCreditsCta />
      </main>

      <PublicFooter />
    </div>
  );
}
