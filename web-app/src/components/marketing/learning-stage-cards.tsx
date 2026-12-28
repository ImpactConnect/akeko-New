import Link from "next/link";
import { ArrowRight, Briefcase, GraduationCap, School } from "lucide-react";

const STAGE_PILLS = [
  {
    id: "secondary-school",
    label: "Secondary\nSchool",
    mobileLabel: "Secondary School",
    audience: "JSS1–SS3 · BECE, WAEC, NECO & JAMB",
    href: "/sign-up",
    icon: School,
    iconBg: "bg-[#1D6CF6] text-white",
    arrowCls: "text-[#1D6CF6] dark:text-[#60A5FA]",
    cardBg:
      "bg-[linear-gradient(155deg,#DBEAFE_0%,#60A5FA_60%,#2563EB_100%)] dark:bg-[linear-gradient(155deg,#1e3a8a_0%,#1d4ed8_100%)]",
    image: "/images/landing/stage-secondary.webp",
  },
  {
    id: "university",
    label: "University",
    mobileLabel: "University",
    audience: "100L–Final Year · Courses, CGPA & SIWES",
    href: "/sign-up",
    icon: GraduationCap,
    iconBg: "bg-[#7C3AED] text-white",
    arrowCls: "text-[#7C3AED] dark:text-[#A78BFA]",
    cardBg:
      "bg-[linear-gradient(155deg,#EDE9FE_0%,#C4B5FD_55%,#7C3AED_100%)] dark:bg-[linear-gradient(155deg,#4c1d95_0%,#6d28d9_100%)]",
    image: "/images/landing/stage-university.webp",
  },
  {
    id: "graduates",
    label: "Graduates",
    mobileLabel: "Graduates",
    audience: "NYSC, Career Roles & Scholarships",
    href: "/sign-up",
    icon: Briefcase,
    iconBg: "bg-[#22A748] text-white",
    arrowCls: "text-[#22A748] dark:text-[#4ADE80]",
    cardBg:
      "bg-[linear-gradient(155deg,#DCFCE7_0%,#86EFAC_55%,#22C55E_100%)] dark:bg-[linear-gradient(155deg,#14532d_0%,#15803d_100%)]",
    image: "/images/landing/stage-graduate.webp",
  },
];

export function LearningStageCards() {
  return (
    <section
      aria-labelledby="learning-stage-heading"
      className="bg-white py-16 lg:py-24 dark:bg-[#09101a]"
    >
      <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8">
        {/* Main Rounded Banner Container Matching Reference Image 1 */}
        <div className="relative overflow-hidden rounded-[30px] border border-[#DCE6F5] bg-[radial-gradient(ellipse_at_top_right,rgba(147,197,253,0.28),transparent_55%),linear-gradient(125deg,#F8FBFF_0%,#EDF5FF_55%,#F3F7FF_100%)] px-6 py-10 shadow-[0_22px_54px_-30px_rgba(15,23,42,0.22)] sm:px-10 lg:px-12 lg:py-12 dark:border-slate-800 dark:bg-[linear-gradient(125deg,#0d1626_0%,#111e33_55%,#0e1726_100%)]">
          <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-8">
            {/* Left 4 Columns: Editorial Title, Description & Cobalt Pill CTA */}
            <div className="relative z-10 space-y-5 lg:col-span-4">
              <h2
                id="learning-stage-heading"
                className="font-heading text-4xl font-bold leading-[1.06] tracking-tight text-[#0D1B4C] sm:text-5xl dark:text-white"
              >
                Adapt to your learning stage
              </h2>

              <p className="max-w-[36ch] text-base leading-relaxed text-[#334155] dark:text-slate-300">
                Select your academic level to unlock tailored subjects, exam boards, coursework
                tools, and career guidance.
              </p>

              <div className="pt-2">
                <Link
                  href="/sign-up"
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-[#1660F6] px-7 py-3 text-sm font-semibold text-white shadow-[0_12px_28px_-10px_rgba(22,96,246,0.65)] transition-colors hover:bg-[#0E4AD1]"
                >
                  <span>Explore All Levels</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>

            {/* Right 8 Columns (Desktop & Tablet): 3 Angled Colored Backdrop Panels + Seamless Transparent Trio Cutout */}
            <div className="relative hidden md:block lg:col-span-8">
              {/* Top-Right Playful Sky-Blue Spark Lines Matching Reference */}
              <svg
                aria-hidden="true"
                className="pointer-events-none absolute -right-2 -top-2 z-20 h-11 w-12"
                viewBox="0 0 48 44"
                fill="none"
              >
                <path d="M12 24L16 8" stroke="#60A5FA" strokeWidth="4" strokeLinecap="round" />
                <path d="M22 28L34 15" stroke="#60A5FA" strokeWidth="4" strokeLinecap="round" />
                <path d="M27 36L41 31" stroke="#60A5FA" strokeWidth="4" strokeLinecap="round" />
              </svg>

              <div className="relative mx-auto max-w-[780px] pt-6">
                {/* 3 Slanted Colored Backdrop Panels Behind the Transparent Trio */}
                <div className="grid grid-cols-3 items-end gap-4 px-2">
                  {/* Panel 1: Secondary School (Sky Blue) */}
                  <div className="relative h-[290px] -skew-x-3 overflow-hidden rounded-[26px] rounded-tl-[84px] bg-[linear-gradient(155deg,#DBEAFE_0%,#60A5FA_60%,#2563EB_100%)] shadow-md lg:h-[315px] dark:bg-[linear-gradient(155deg,#1e3a8a_0%,#1d4ed8_100%)]" />

                  {/* Panel 2: University (Soft Lavender-Violet, Slightly Taller) */}
                  <div className="relative -mt-6 h-[320px] -skew-x-3 overflow-hidden rounded-[26px] bg-[linear-gradient(155deg,#F3E8FF_0%,#C4B5FD_55%,#7C3AED_100%)] shadow-md lg:h-[345px] dark:bg-[linear-gradient(155deg,#4c1d95_0%,#6d28d9_100%)]" />

                  {/* Panel 3: Graduates (Fresh Mint Green) */}
                  <div className="relative h-[290px] -skew-x-3 overflow-hidden rounded-[26px] rounded-tr-[84px] bg-[linear-gradient(155deg,#DCFCE7_0%,#86EFAC_55%,#22C55E_100%)] shadow-md lg:h-[315px] dark:bg-[linear-gradient(155deg,#14532d_0%,#15803d_100%)]" />
                </div>

                {/* Seamless Transparent Trio Cutout Floating Cleanly Across All 3 Colored Panels */}
                <div className="pointer-events-none absolute inset-x-0 bottom-7 z-10 flex justify-center">
                  <img
                    src="/images/landing/stage-trio.webp"
                    alt="Secondary School student, University undergraduate, and Graduate professional using Akeko+"
                    width={1200}
                    height={600}
                    loading="lazy"
                    decoding="async"
                    className="h-auto w-[98%] max-w-[770px] select-none object-contain drop-shadow-[0_14px_24px_rgba(15,23,42,0.16)]"
                  />
                </div>

                {/* 3 Floating White Pill Labels Anchored Across the Bottom */}
                <div className="relative z-20 -mt-10 grid grid-cols-3 gap-4 px-3">
                  {STAGE_PILLS.map((stage) => {
                    const Icon = stage.icon;
                    return (
                      <Link
                        key={stage.id}
                        href={stage.href}
                        className="group flex min-h-[64px] items-center justify-between gap-2 rounded-[18px] border border-white/95 bg-white px-3.5 py-2.5 shadow-[0_14px_30px_-14px_rgba(15,23,42,0.22)] transition-transform duration-200 hover:-translate-y-0.5 dark:border-slate-700 dark:bg-[#111b29]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full shadow-xs ${stage.iconBg}`}
                          >
                            <Icon className="h-5 w-5" aria-hidden="true" />
                          </span>
                          <span className="whitespace-pre-line text-sm font-bold leading-tight text-[#0D1B4C] dark:text-white">
                            {stage.label}
                          </span>
                        </div>
                        <ArrowRight
                          className={`h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5 ${stage.arrowCls}`}
                        />
                      </Link>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Mobile View (< md): 3 Crisp Stacked Stage Cards */}
            <div className="grid gap-4 md:hidden">
              {STAGE_PILLS.map((stage) => {
                const Icon = stage.icon;
                return (
                  <Link
                    key={stage.id}
                    href={stage.href}
                    className="group relative overflow-hidden rounded-[22px] border border-white/90 bg-white shadow-sm dark:border-slate-800 dark:bg-[#111b29]"
                  >
                    <div className={`relative h-44 w-full overflow-hidden ${stage.cardBg}`}>
                      <img
                        src={stage.image}
                        alt={stage.mobileLabel}
                        width={600}
                        height={500}
                        loading="lazy"
                        decoding="async"
                        className="mx-auto h-full w-auto object-contain object-bottom"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-3 p-4">
                      <div className="flex items-center gap-3">
                        <span
                          className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${stage.iconBg}`}
                        >
                          <Icon className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <div>
                          <p className="text-base font-bold text-[#0D1B4C] dark:text-white">
                            {stage.mobileLabel}
                          </p>
                          <p className="text-xs text-[#586273] dark:text-slate-400">
                            {stage.audience}
                          </p>
                        </div>
                      </div>
                      <ArrowRight className={`h-4 w-4 shrink-0 ${stage.arrowCls}`} />
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
