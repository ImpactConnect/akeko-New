import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Database,
  Lock,
  Mail,
  Scale,
  UserCheck,
} from "lucide-react";
import { PublicNavbar } from "@/components/layout/public-navbar";
import { PublicFooter } from "@/components/layout/public-footer";
import { StarterCreditsCta } from "@/components/marketing/starter-credits-cta";

export const metadata: Metadata = {
  title: "Privacy Policy & AI Data Usage (NDPR & NDPA Compliant)",
  description:
    "Learn what information Akeko+ collects, how our AI engines use it for personalized tutoring and exam prep, and how your data is protected under NDPR and NDPA 2023.",
  alternates: { canonical: "/privacy" },
  openGraph: {
    url: "/privacy",
    title: "Privacy Policy & AI Data Usage (NDPR & NDPA Compliant) | Akeko+",
    description:
      "How Akeko+ protects student and institutional data under NDPR and NDPA 2023.",
  },
};

const QUICK_SECTIONS = [
  { href: "#collection", label: "Data Collected" },
  { href: "#ai-usage", label: "How AI Uses Data" },
  { href: "#ndpr", label: "NDPR & NDPA" },
  { href: "#rights", label: "Your Rights" },
  { href: "#security", label: "Security" },
  { href: "#dpo", label: "DPO Contact" },
];

export default function PrivacyPolicyPage() {
  return (
    <div className="akeko-landing min-h-screen overflow-x-clip bg-white text-[#111827] dark:bg-[#09101a] dark:text-[#eef2f7]">
      <PublicNavbar />

      <main>
        {/* Airy Akeko+ 2.0 Hero Header */}
        <section className="relative overflow-hidden bg-[radial-gradient(ellipse_at_76%_18%,rgba(56,189,248,0.22),transparent_52%),radial-gradient(ellipse_at_22%_72%,rgba(99,91,255,0.13),transparent_54%),linear-gradient(180deg,#F2F7FF_0%,#EBF3FF_56%,#F5F7FB_100%)] pb-14 pt-14 sm:pb-18 sm:pt-20 dark:bg-[radial-gradient(ellipse_at_76%_18%,rgba(56,163,241,0.16),transparent_52%),radial-gradient(ellipse_at_22%_72%,rgba(99,91,255,0.14),transparent_54%),linear-gradient(180deg,#09101a_0%,#0f1929_100%)]">
          {/* Flowing Decorative Wave Matching Homepage Hero */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            <svg
              className="absolute -right-24 -top-8 h-[460px] w-[720px] opacity-55 dark:opacity-20"
              viewBox="0 0 800 600"
              fill="none"
            >
              <defs>
                <linearGradient id="privacyHeroWave" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#60A5FA" stopOpacity="0.45" />
                  <stop offset="55%" stopColor="#818CF8" stopOpacity="0.32" />
                  <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.18" />
                </linearGradient>
              </defs>
              <path
                d="M90 480 C 170 290, 390 340, 500 185 C 585 65, 705 70, 820 135 L 820 560 L 90 560 Z"
                fill="url(#privacyHeroWave)"
              />
            </svg>
          </div>

          <div className="relative z-10 mx-auto max-w-4xl px-4 text-center sm:px-6 lg:px-8">
            <h1 className="font-heading text-4xl font-bold leading-[1.08] tracking-tight text-[#111827] sm:text-5xl lg:text-[3.35rem] dark:text-white">
              Privacy Policy &amp;{" "}
              <span className="proofreader-mark-amber">AI Data Usage</span>
            </h1>

            <p className="mx-auto mt-4 max-w-[56ch] text-base leading-relaxed text-[#586273] sm:text-lg dark:text-slate-300">
              Clear, student-first commitments on what Akeko+ collects, how our AI engines
              process academic content, and how your records are protected.
            </p>

            <p className="mt-3 text-xs font-semibold text-[#586273] dark:text-slate-400">
              Effective Date: December 2026 — Controller: Akeko+ AI (ImpactTech Solutions)
            </p>

            {/* Quick Section Navigation Pills */}
            <nav
              aria-label="Privacy policy sections"
              className="mt-8 flex flex-wrap items-center justify-center gap-2"
            >
              {QUICK_SECTIONS.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  className="inline-flex min-h-[38px] items-center rounded-full border border-[#DCE2EA] bg-white/90 px-4 py-1.5 text-xs font-semibold text-[#374151] shadow-xs backdrop-blur-sm transition-colors hover:border-[#0966A6] hover:text-[#0966A6] dark:border-slate-700 dark:bg-[#111b29]/90 dark:text-slate-200 dark:hover:border-[#58b4ff] dark:hover:text-[#58b4ff]"
                >
                  {item.label}
                </a>
              ))}
            </nav>
          </div>
        </section>

        {/* Policy Body Cards */}
        <section className="bg-[#F5F7FB] py-14 sm:py-18 dark:bg-[#09101a]">
          <div className="mx-auto max-w-4xl space-y-6 px-4 sm:px-6 lg:px-8">
            {/* 1. Data Collected */}
            <article
              id="collection"
              className="scroll-mt-24 space-y-5 rounded-[28px] border border-[#DCE2EA] bg-white p-7 shadow-[0_22px_50px_-34px_rgba(17,24,39,0.2)] sm:p-9 dark:border-slate-800 dark:bg-[#111b29]"
            >
              <div className="flex items-center gap-3.5">
                <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#EAF3FB] text-[#0966A6] dark:bg-sky-500/15 dark:text-[#58b4ff]">
                  <Database className="h-5 w-5" />
                </span>
                <h2 className="font-heading text-2xl font-bold text-[#111827] dark:text-white">
                  1. Information We Collect &amp; Why We Collect It
                </h2>
              </div>

              <p className="text-sm leading-relaxed text-[#586273] sm:text-base dark:text-slate-300">
                We collect only the information necessary to deliver personalized academic
                preparation, career guidance, and authorized family or school reporting:
              </p>

              <ul className="space-y-3 text-sm leading-relaxed text-[#374151] dark:text-slate-200">
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0F766E] dark:text-emerald-400" />
                  <span>
                    <strong className="text-[#111827] dark:text-white">
                      Account &amp; Profile Details:
                    </strong>{" "}
                    Name, email address, account role (Student, Parent, Institution, Sponsor, or
                    Mentor), state/country, and authentication ID to securely identify your
                    workspace and sync across web and Android.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0F766E] dark:text-emerald-400" />
                  <span>
                    <strong className="text-[#111827] dark:text-white">Academic Context:</strong>{" "}
                    Education stage (Secondary class/stream, University level/discipline, or
                    Graduate track), selected subjects or courses, and target exams (BECE, WAEC,
                    NECO, JAMB, or semester assessments).
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0F766E] dark:text-emerald-400" />
                  <span>
                    <strong className="text-[#111827] dark:text-white">
                      Learning &amp; Assessment Activity:
                    </strong>{" "}
                    Mock exam scores, weakness topics, Mistake Vault items, syllabus progress,
                    study schedules, and learning streaks.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0F766E] dark:text-emerald-400" />
                  <span>
                    <strong className="text-[#111827] dark:text-white">
                      User-Uploaded Content:
                    </strong>{" "}
                    Lecture notes, textbook photos, resume drafts, cover letters, and optional
                    profile photos you explicitly upload for AI tutoring or CV optimization.
                  </span>
                </li>
              </ul>
            </article>

            {/* 2. How AI Uses Your Information */}
            <article
              id="ai-usage"
              className="scroll-mt-24 space-y-5 rounded-[28px] border border-[#0966A6]/35 bg-white p-7 shadow-[0_24px_54px_-32px_rgba(9,102,166,0.25)] ring-1 ring-[#0966A6]/10 sm:p-9 dark:border-[#58b4ff]/35 dark:bg-[#111b29]"
            >
              <div className="flex items-center gap-3.5">
                <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#EEF0FF] text-[#635BFF] dark:bg-indigo-500/15 dark:text-indigo-300">
                  <Bot className="h-5 w-5" />
                </span>
                <h2 className="font-heading text-2xl font-bold text-[#111827] dark:text-white">
                  2. How Akeko+ AI Uses Your Information
                </h2>
              </div>

              <p className="text-sm leading-relaxed text-[#586273] sm:text-base dark:text-slate-300">
                Akeko+ uses secure cloud AI models strictly to generate personalized learning and
                career outputs requested by you:
              </p>

              <ul className="space-y-3 text-sm leading-relaxed text-[#374151] dark:text-slate-200">
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0966A6] dark:text-[#58b4ff]" />
                  <span>
                    <strong className="text-[#111827] dark:text-white">
                      Personalized Tutoring &amp; Exam Diagnostics:
                    </strong>{" "}
                    Your selected class, subject, question attempts, and uploaded study notes are
                    sent to our AI engines to generate step-by-step explanations, five-language
                    voice tutoring, theory grading, and targeted weakness drills.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0966A6] dark:text-[#58b4ff]" />
                  <span>
                    <strong className="text-[#111827] dark:text-white">
                      Adaptive Study Plans &amp; Career Matching:
                    </strong>{" "}
                    Study completion logs and career assessment inputs are analyzed to build
                    timetables, recommend university subject combinations, and match relevant
                    scholarships.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0966A6] dark:text-[#58b4ff]" />
                  <span>
                    <strong className="text-[#111827] dark:text-white">
                      Resume &amp; Cover Letter Crafting:
                    </strong>{" "}
                    Candidate details and target job descriptions are processed solely to draft,
                    score, and fine-tune your editable CV and positioning documents without
                    fabricating credentials.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0966A6] dark:text-[#58b4ff]" />
                  <span>
                    <strong className="text-[#111827] dark:text-white">
                      Strict AI Safeguards:
                    </strong>{" "}
                    We <strong>never sell</strong> student data to advertisers or data brokers,
                    and we do <strong>not</strong> use your private identity, chats, or uploaded
                    resumes to train public third-party AI models.
                  </span>
                </li>
              </ul>
            </article>

            {/* 3. NDPR & NDPA Compliance */}
            <article
              id="ndpr"
              className="scroll-mt-24 space-y-5 rounded-[28px] border border-[#DCE2EA] bg-white p-7 shadow-[0_22px_50px_-34px_rgba(17,24,39,0.2)] sm:p-9 dark:border-slate-800 dark:bg-[#111b29]"
            >
              <div className="flex items-center gap-3.5">
                <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#E6F7F5] text-[#0F766E] dark:bg-emerald-500/15 dark:text-emerald-300">
                  <Scale className="h-5 w-5" />
                </span>
                <h2 className="font-heading text-2xl font-bold text-[#111827] dark:text-white">
                  3. Nigeria Data Protection Regulation (NDPR) &amp; NDPA Compliance
                </h2>
              </div>

              <p className="text-sm leading-relaxed text-[#586273] sm:text-base dark:text-slate-300">
                Akeko+ adheres to the Nigeria Data Protection Regulation (NDPR 2019) and the
                Nigeria Data Protection Act (NDPA 2023) supervised by the Nigeria Data Protection
                Commission (NDPC):
              </p>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5 rounded-[20px] border border-[#E4EAF3] bg-[#F8FAFE] p-5 dark:border-slate-800 dark:bg-slate-900/75">
                  <p className="font-heading text-base font-bold text-[#111827] dark:text-white">
                    Lawful Basis &amp; Consent
                  </p>
                  <p className="text-xs leading-relaxed text-[#586273] sm:text-sm dark:text-slate-300">
                    We process your data based on your explicit consent at sign-up and contractual
                    necessity to deliver requested educational services. You may withdraw consent
                    at any time.
                  </p>
                </div>

                <div className="space-y-1.5 rounded-[20px] border border-[#E4EAF3] bg-[#F8FAFE] p-5 dark:border-slate-800 dark:bg-slate-900/75">
                  <p className="font-heading text-base font-bold text-[#111827] dark:text-white">
                    Data Minimization &amp; Purpose Limit
                  </p>
                  <p className="text-xs leading-relaxed text-[#586273] sm:text-sm dark:text-slate-300">
                    Personal records are collected exclusively for educational delivery, account
                    security, credit accounting, and authorized parent or school reporting.
                  </p>
                </div>

                <div className="space-y-1.5 rounded-[20px] border border-[#E4EAF3] bg-[#F8FAFE] p-5 dark:border-slate-800 dark:bg-slate-900/75">
                  <p className="font-heading text-base font-bold text-[#111827] dark:text-white">
                    Minors &amp; Guardian Oversight
                  </p>
                  <p className="text-xs leading-relaxed text-[#586273] sm:text-sm dark:text-slate-300">
                    Students under 18 may be linked with verified Parents/Guardians or Schools who
                    can review progress digests and manage account permissions.
                  </p>
                </div>

                <div className="space-y-1.5 rounded-[20px] border border-[#E4EAF3] bg-[#F8FAFE] p-5 dark:border-slate-800 dark:bg-slate-900/75">
                  <p className="font-heading text-base font-bold text-[#111827] dark:text-white">
                    Cross-Border Cloud Safeguards
                  </p>
                  <p className="text-xs leading-relaxed text-[#586273] sm:text-sm dark:text-slate-300">
                    Encrypted cloud infrastructure (Google Cloud / Firebase) processes data under
                    strict access controls, TLS encryption in transit, and encryption at rest.
                  </p>
                </div>
              </div>
            </article>

            {/* 4 & 5. Rights and Security */}
            <section id="rights" className="scroll-mt-24 grid gap-6 md:grid-cols-2">
              <div className="space-y-4 rounded-[28px] border border-[#DCE2EA] bg-white p-7 shadow-[0_22px_50px_-34px_rgba(17,24,39,0.2)] dark:border-slate-800 dark:bg-[#111b29]">
                <div className="flex items-center gap-3">
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#EAF3FB] text-[#0966A6] dark:bg-sky-500/15 dark:text-[#58b4ff]">
                    <UserCheck className="h-5 w-5" />
                  </span>
                  <h2 className="font-heading text-xl font-bold text-[#111827] dark:text-white">
                    4. Your Rights Under NDPR
                  </h2>
                </div>
                <ul className="space-y-2.5 text-sm leading-relaxed text-[#586273] dark:text-slate-300">
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0966A6] dark:text-[#58b4ff]" />
                    <span>Request access to a copy of your personal and academic records.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0966A6] dark:text-[#58b4ff]" />
                    <span>
                      Correct inaccurate profile, school, or academic track details anytime in
                      Settings.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0966A6] dark:text-[#58b4ff]" />
                    <span>
                      Request permanent deletion of your account and associated study/resume data.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0966A6] dark:text-[#58b4ff]" />
                    <span>Export your progress reports and resumes in portable PDF formats.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0966A6] dark:text-[#58b4ff]" />
                    <span>Lodge a complaint with our Data Protection Officer or the NDPC.</span>
                  </li>
                </ul>
              </div>

              <div
                id="security"
                className="scroll-mt-24 space-y-4 rounded-[28px] border border-[#DCE2EA] bg-white p-7 shadow-[0_22px_50px_-34px_rgba(17,24,39,0.2)] dark:border-slate-800 dark:bg-[#111b29]"
              >
                <div className="flex items-center gap-3">
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#E6F7F5] text-[#0F766E] dark:bg-emerald-500/15 dark:text-emerald-300">
                    <Lock className="h-5 w-5" />
                  </span>
                  <h2 className="font-heading text-xl font-bold text-[#111827] dark:text-white">
                    5. Security &amp; Retention
                  </h2>
                </div>
                <ul className="space-y-2.5 text-sm leading-relaxed text-[#586273] dark:text-slate-300">
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0F766E] dark:text-emerald-400" />
                    <span>
                      Authenticated role-based access rules enforce strict user data isolation.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0F766E] dark:text-emerald-400" />
                    <span>
                      Credit transactions and payments execute inside verified server transactions.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0F766E] dark:text-emerald-400" />
                    <span>
                      Data is retained only while your account remains active or as required by
                      law.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0F766E] dark:text-emerald-400" />
                    <span>
                      Deleted resumes, tutor sessions, and accounts are purged from active
                      storage.
                    </span>
                  </li>
                </ul>
              </div>
            </section>

            {/* 6. DPO Contact */}
            <section
              id="dpo"
              className="scroll-mt-24 flex flex-col items-start justify-between gap-5 rounded-[28px] border border-[#DCE2EA] bg-[linear-gradient(135deg,#FFFFFF_0%,#F4F8FD_100%)] p-7 shadow-[0_22px_50px_-34px_rgba(17,24,39,0.2)] sm:flex-row sm:items-center sm:p-9 dark:border-slate-800 dark:bg-[linear-gradient(135deg,#111b29_0%,#0f172a_100%)]"
            >
              <div className="space-y-1.5">
                <h2 className="font-heading text-2xl font-bold text-[#111827] dark:text-white">
                  Data Protection Officer (DPO)
                </h2>
                <p className="text-sm text-[#586273] dark:text-slate-300">
                  For data access, deletion, or NDPR inquiries, contact{" "}
                  <a
                    href="mailto:privacy@akeko.app"
                    className="font-semibold text-[#0966A6] hover:underline dark:text-[#58b4ff]"
                  >
                    privacy@akeko.app
                  </a>
                  .
                </p>
              </div>
              <Link
                href="/contact"
                className="inline-flex min-h-[46px] shrink-0 items-center gap-2 rounded-full bg-[#0966A6] px-6 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#075286]"
              >
                <Mail className="h-4 w-4" />
                Contact Privacy Team
                <ArrowRight className="h-4 w-4" />
              </Link>
            </section>
          </div>
        </section>

        {/* Bottom CTA with Gravity-Stacking Pills */}
        <StarterCreditsCta />
      </main>

      <PublicFooter />
    </div>
  );
}
