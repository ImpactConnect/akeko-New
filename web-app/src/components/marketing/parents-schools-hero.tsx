import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  CalendarDays,
  ClipboardList,
  CloudUpload,
  Target,
  Users,
} from "lucide-react";

const CAPABILITY_CARDS = [
  {
    icon: BarChart3,
    label: "Track\nProgress",
    iconColor: "text-[#2563EB] dark:text-[#60A5FA]",
  },
  {
    icon: Target,
    label: "Identify\nStrengths &\nWeaknesses",
    iconColor: "text-[#7C3AED] dark:text-[#A78BFA]",
  },
  {
    icon: ClipboardList,
    label: "Assign\nTasks",
    iconColor: "text-[#10B981] dark:text-[#34D399]",
  },
  {
    icon: CalendarDays,
    label: "Create Study\nCurriculum",
    iconColor: "text-[#F59E0B] dark:text-[#FBBF24]",
  },
  {
    icon: CloudUpload,
    label: "Upload Term\nSyllabus",
    iconColor: "text-[#1D74F5] dark:text-[#58B4FF]",
  },
  {
    icon: Users,
    label: "Stay Informed\nAlways",
    iconColor: "text-[#9333EA] dark:text-[#C084FC]",
  },
];

export function ParentsSchoolsHero() {
  return (
    <section
      aria-labelledby="parents-schools-heading"
      className="relative isolate overflow-hidden bg-[linear-gradient(125deg,#F3F7FF_0%,#E6F2FF_42%,#F2EDFF_82%,#EEF6FF_100%)] py-16 lg:py-24 dark:bg-[linear-gradient(125deg,#09101a_0%,#0f1c31_50%,#14162d_100%)]"
    >
      {/* Flowing Sky-Blue & Soft Lavender Decorative Waves Matching Reference */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <svg
          className="absolute inset-0 h-full w-full object-cover opacity-85 dark:opacity-25"
          viewBox="0 0 1440 720"
          fill="none"
          preserveAspectRatio="none"
        >
          <path
            d="M-60 90C190 -40 430 160 720 60C1010 -40 1240 40 1500 -20V310C1220 260 980 410 680 350C380 290 160 420 -60 330V90Z"
            fill="url(#psWaveTop)"
          />
          <path
            d="M-80 560C210 470 460 660 800 570C1140 480 1290 590 1520 490V760H-80V560Z"
            fill="url(#psWaveBottom)"
          />
          <ellipse cx="1220" cy="210" rx="360" ry="240" fill="url(#psVioletAura)" />
          <defs>
            <linearGradient id="psWaveTop" x1="0" y1="0" x2="1440" y2="340" gradientUnits="userSpaceOnUse">
              <stop stopColor="#FFFFFF" stopOpacity="0.85" />
              <stop offset="0.45" stopColor="#BAE6FD" stopOpacity="0.45" />
              <stop offset="1" stopColor="#C4B5FD" stopOpacity="0.5" />
            </linearGradient>
            <linearGradient id="psWaveBottom" x1="0" y1="500" x2="1440" y2="720" gradientUnits="userSpaceOnUse">
              <stop stopColor="#93C5FD" stopOpacity="0.38" />
              <stop offset="0.55" stopColor="#7DD3FC" stopOpacity="0.32" />
              <stop offset="1" stopColor="#D8B4FE" stopOpacity="0.48" />
            </linearGradient>
            <radialGradient id="psVioletAura" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(1220 210) rotate(90) scale(240 360)">
              <stop stopColor="#A78BFA" stopOpacity="0.3" />
              <stop offset="1" stopColor="#A78BFA" stopOpacity="0" />
            </radialGradient>
          </defs>
        </svg>
      </div>

      <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8">
        {/* Upper Hero Composition: Left Editorial Copy (4 cols) + Right Transparent Cutout Scene (8 cols) */}
        <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-6">
          {/* Left Column */}
          <div className="relative z-10 space-y-5 lg:col-span-4">
            <h2
              id="parents-schools-heading"
              className="font-heading text-4xl font-bold leading-[1.06] tracking-tight text-[#0D1B4C] sm:text-5xl lg:text-[3.25rem] dark:text-white"
            >
              Empower Your Child&apos;s Learning{" "}
              <span className="proofreader-mark-amber">Journey</span>
            </h2>

            <p className="max-w-[38ch] text-base leading-relaxed text-[#1E293B] dark:text-slate-300">
              Parents and Schools can onboard learners, monitor students&apos; progress, assign
              tasks, create study plans, and stay informed — all in one place.
            </p>

            <div className="pt-2">
              <Link
                href="/sign-up"
                className="inline-flex min-h-[50px] items-center gap-2.5 rounded-full bg-[#1660F6] px-7 py-3 text-sm font-semibold text-white shadow-[0_12px_28px_-10px_rgba(22,96,246,0.65)] transition-colors hover:bg-[#0E4AD1]"
              >
                <span>Start Monitoring Now</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>

          {/* Right Column: Seamless Transparent PNG Cutout (Parents + Student + Dashboard) */}
          <div className="relative z-10 lg:col-span-8">
            <div className="relative mx-auto max-w-[920px]">
              {/* Playful 3-stroke golden spark accent above the family cutout */}
              <svg
                aria-hidden="true"
                className="pointer-events-none absolute left-[24%] top-0 hidden h-10 w-12 sm:block"
                viewBox="0 0 48 40"
                fill="none"
              >
                <path d="M12 26L6 13" stroke="#F59E0B" strokeWidth="3.5" strokeLinecap="round" />
                <path d="M23 22L24 7" stroke="#F59E0B" strokeWidth="3.5" strokeLinecap="round" />
                <path d="M34 26L42 15" stroke="#F59E0B" strokeWidth="3.5" strokeLinecap="round" />
              </svg>

              <img
                src="/images/landing/parents-schools-hero.webp"
                alt="Parents and student reviewing Akeko+ Parent and School Dashboard together"
                width={1200}
                height={600}
                loading="lazy"
                decoding="async"
                className="h-auto w-full select-none object-contain drop-shadow-[0_18px_32px_rgba(15,23,42,0.14)]"
              />
            </div>
          </div>
        </div>

        {/* Bottom Horizontal Row: 6 Clean Frosted White Capability Cards */}
        <div className="relative z-20 -mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:-mt-4 lg:grid-cols-6 lg:gap-4">
          {CAPABILITY_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className="flex min-h-[124px] flex-col items-center justify-center rounded-[18px] border border-white/95 bg-white/92 px-3 py-5 text-center shadow-[0_14px_34px_-16px_rgba(15,23,42,0.16)] backdrop-blur-md transition-transform duration-200 hover:-translate-y-0.5 dark:border-slate-700/80 dark:bg-[#111b29]/92"
              >
                <Icon
                  className={`h-8 w-8 shrink-0 ${card.iconColor}`}
                  strokeWidth={2.2}
                  aria-hidden="true"
                />
                <p className="mt-3 whitespace-pre-line text-sm font-bold leading-snug text-[#0F172A] dark:text-white">
                  {card.label}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
