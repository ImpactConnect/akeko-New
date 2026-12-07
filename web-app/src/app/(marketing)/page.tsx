import Link from "next/link";
import {
  ArrowRight,
  Bot,
  GraduationCap,
  FileText,
  Compass,
  Award,
  Users,
  Sparkles,
  CheckCircle2,
  Globe2,
  Keyboard,
} from "lucide-react";
import { PublicNavbar } from "@/components/layout/public-navbar";

const FEATURES = [
  {
    title: "Authentic JAMB & WAEC CBT Simulator",
    description:
      "Practice on desktop just like the real JAMB CBT center — keyboard shortcuts (A/B/C/D, N/P, S), question grid navigator, AI RAG theory grading, and instant explanations.",
    icon: GraduationCap,
    image: "/images/exam.png",
    href: "/exam-prep",
    accent: "from-purple-500 to-indigo-500",
    tag: "Desktop CBT Ready",
  },
  {
    title: "Multilingual AI Tutor & Note Studio",
    description:
      "Upload lecture PDFs, slides, or homework images side-by-side with your AI Tutor. Get crystal-clear step-by-step explanations in English, Yoruba, Igbo, Hausa, or Pidgin.",
    icon: Bot,
    image: "/images/tutor.png",
    href: "/tutor",
    accent: "from-cyan-500 to-blue-500",
    tag: "EN · YO · IG · HA",
  },
  {
    title: "Split-Pane ATS Resume & Cover Letter Studio",
    description:
      "Build or optimize your CV with live A4 preview, real-time ATS job-description scoring, AI bullet rewrites, and 1-click PDF/DOCX export.",
    icon: FileText,
    image: "/images/resume.png",
    href: "/resume",
    accent: "from-blue-600 to-cyan-500",
    tag: "Live A4 Preview",
  },
  {
    title: "AI Career Discovery & Roadmap Advisor",
    description:
      "Take our multi-stage career assessment tailored for Secondary, Tertiary, and Young Professionals to uncover high-fit career tracks and personalized learning roadmaps.",
    icon: Compass,
    image: "/images/assessment.png",
    href: "/career",
    accent: "from-amber-500 to-orange-500",
    tag: "Personalized",
  },
  {
    title: "Verified Scholarships & Global Opportunities",
    description:
      "Browse fully funded undergraduate, Master's, PhD scholarships, internships, and grants curated for African scholars — with deadline tracking and eligibility tips.",
    icon: Award,
    image: "/images/opportunity.png",
    href: "/opportunities",
    accent: "from-emerald-500 to-teal-500",
    tag: "SEO Directory",
  },
  {
    title: "1-on-1 Industry Mentorship & Study Hubs",
    description:
      "Connect with verified engineers, scholars, and leaders for live browser audio & screen-share mentorship sessions, goal reviews, and peer study communities.",
    icon: Users,
    image: "/images/community.png",
    href: "/mentors",
    accent: "from-rose-500 to-pink-500",
    tag: "Live Sessions",
  },
];

export default function MarketingLandingPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <PublicNavbar />

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b">
        <div className="pointer-events-none absolute -top-24 left-1/2 h-[480px] w-[780px] -translate-x-1/2 rounded-full bg-cyan-500/10 blur-3xl dark:bg-cyan-500/15" />
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-12 lg:px-8 lg:py-24">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-4 py-1.5 text-xs font-bold uppercase tracking-wider text-cyan-700 dark:text-cyan-300">
              <Sparkles className="h-3.5 w-3.5" />
              Now on Web &amp; Google Play · Built for African Scholars
            </div>

            <h1 className="font-heading text-4xl font-extrabold leading-[1.1] tracking-tight sm:text-5xl lg:text-6xl">
              Master Exams, Build Winning Resumes &amp;{" "}
              <span className="ai-gradient-text">Unlock Your Career</span>
            </h1>

            <p className="max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              Akeko+ combines a realistic desktop JAMB/WAEC CBT simulator, a multilingual AI Tutor
              (English, Yoruba, Igbo, Hausa), an ATS Resume Studio, curated scholarships, and
              verified mentors—synced seamlessly across web and mobile.
            </p>

            <div className="flex flex-wrap items-center gap-3.5 pt-2">
              <Link
                href="/sign-in"
                className="ai-gradient-bg inline-flex items-center gap-2 rounded-full px-7 py-3.5 text-sm font-bold text-white shadow-lg shadow-cyan-500/25 transition hover:opacity-95"
              >
                Sign In to Workspace <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/sign-up"
                className="inline-flex items-center gap-2 rounded-full border bg-card px-6 py-3.5 text-sm font-semibold text-foreground transition hover:border-brand/50"
              >
                Create Free Account
              </Link>
              <a
                href="https://play.google.com/store/apps/details?id=com.akeko.app"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-full px-4 py-3 text-sm font-semibold text-muted-foreground hover:text-brand"
              >
                Get Android App →
              </a>
            </div>

            <div className="grid max-w-lg grid-cols-3 gap-4 border-t pt-6">
              <div>
                <p className="font-heading text-xl font-extrabold text-foreground">CBT Ready</p>
                <p className="text-xs text-muted-foreground">WAEC · JAMB · GRE</p>
              </div>
              <div>
                <p className="font-heading text-xl font-extrabold text-foreground">Multilingual</p>
                <p className="text-xs text-muted-foreground">EN · YO · IG · HA</p>
              </div>
              <div>
                <p className="font-heading text-xl font-extrabold text-foreground">50 Free</p>
                <p className="text-xs text-muted-foreground">AI Credits on Sign-Up</p>
              </div>
            </div>
          </div>

          {/* Desktop Workspace Visual Preview Card */}
          <div className="lg:col-span-5">
            <div className="relative rounded-3xl border bg-card p-5 shadow-2xl">
              <div className="mb-4 flex items-center justify-between border-b pb-3">
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-red-400" />
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                </div>
                <span className="rounded-md bg-muted px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                  akeko.app/workspace
                </span>
              </div>

              <div className="space-y-3">
                <div className="rounded-2xl bg-brand-light/70 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-brand">
                      JAMB UTME Physics · CBT Live
                    </span>
                    <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                      92% Accuracy
                    </span>
                  </div>
                  <p className="mt-2 text-sm font-medium text-foreground">
                    Keyboard-navigable CBT engine with RAG past-question explanations &amp; weakness tracking.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-2xl border bg-background p-3.5">
                    <p className="text-xs font-semibold text-muted-foreground">ATS Resume Score</p>
                    <p className="mt-1 font-heading text-2xl font-extrabold text-brand">88/100</p>
                    <p className="mt-0.5 text-[11px] text-emerald-600 dark:text-emerald-400">
                      +19 pts after AI Optimize
                    </p>
                  </div>
                  <div className="rounded-2xl border bg-background p-3.5">
                    <p className="text-xs font-semibold text-muted-foreground">AI Tutor Voice</p>
                    <p className="mt-1 font-heading text-2xl font-extrabold ai-gradient-text">
                      Yoruba
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      Instant concept breakdown
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-2xl border bg-background px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <Globe2 className="h-4 w-4 text-cyan-500" />
                    <span className="text-xs font-semibold">Synced with Akeko+ Android App</span>
                  </div>
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Grid */}
      <section id="features" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <span className="inline-flex rounded-full border border-brand/25 bg-brand-light px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-brand">
            Complete Web Workspace
          </span>
          <h2 className="mt-4 font-heading text-3xl font-extrabold tracking-tight sm:text-4xl">
            Everything You Need to <span className="ai-gradient-text">Excel</span> — Now Optimized for Desktop
          </h2>
          <p className="mt-3 text-muted-foreground">
            One account across mobile and desktop. Study deeply on a big screen, review on the go.
          </p>
        </div>

        <div className="mt-14 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feat) => {
            const Icon = feat.icon;
            return (
              <Link
                key={feat.title}
                href={feat.href}
                className="group flex flex-col overflow-hidden rounded-2xl border bg-card p-6 transition hover:-translate-y-1 hover:border-brand/40 hover:shadow-xl"
              >
                <div className="mb-4 flex items-center justify-between">
                  <div
                    className={`inline-flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br ${feat.accent} text-white shadow-sm`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="rounded-full bg-muted px-3 py-1 text-[11px] font-semibold text-muted-foreground">
                    {feat.tag}
                  </span>
                </div>
                <h3 className="font-heading text-lg font-bold group-hover:text-brand">
                  {feat.title}
                </h3>
                <p className="mt-2 flex-1 text-sm leading-relaxed text-muted-foreground">
                  {feat.description}
                </p>
                <div className="mt-5 inline-flex items-center gap-1.5 text-xs font-bold text-brand">
                  Explore module <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-1" />
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="border-t bg-card">
        <div className="mx-auto flex max-w-5xl flex-col items-center px-4 py-16 text-center sm:px-6">
          <h2 className="font-heading text-3xl font-extrabold sm:text-4xl">
            Ready to accelerate your academic &amp; career journey?
          </h2>
          <p className="mt-3 max-w-xl text-muted-foreground">
            Create your free Akeko+ account in seconds and start with 50 complimentary AI credits.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link
              href="/sign-up"
              className="ai-gradient-bg inline-flex items-center gap-2 rounded-full px-8 py-3.5 text-sm font-bold text-white shadow-lg"
            >
              Get Started Free <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/opportunities"
              className="inline-flex items-center gap-2 rounded-full border bg-background px-7 py-3.5 text-sm font-semibold hover:border-brand/50"
            >
              Browse Scholarships
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t py-8 text-center text-xs text-muted-foreground">
        <p>© {new Date().getFullYear()} Akeko+ AI · ImpactTech Solutions. Built for African Scholars &amp; Professionals.</p>
      </footer>
    </div>
  );
}
