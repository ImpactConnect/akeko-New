import { BookOpen, ShieldCheck, Trophy } from "lucide-react";

const EXAM_PATHWAYS = [
  { label: "WAEC", cls: "bg-[#E4F0FF] text-[#0F3D7A] dark:bg-sky-500/15 dark:text-[#58b4ff]" },
  { label: "JAMB", cls: "bg-[#E4F0FF] text-[#0F3D7A] dark:bg-sky-500/15 dark:text-[#58b4ff]" },
  { label: "NECO", cls: "bg-[#E4F0FF] text-[#0F3D7A] dark:bg-sky-500/15 dark:text-[#58b4ff]" },
  { label: "BECE", cls: "bg-[#E4F0FF] text-[#0F3D7A] dark:bg-sky-500/15 dark:text-[#58b4ff]" },
  {
    label: "University",
    cls: "bg-[#EDE9FE] text-[#5B21B6] dark:bg-indigo-500/15 dark:text-indigo-300",
  },
];

export function CredibilityStrip() {
  return (
    <section
      aria-label="Platform Capabilities"
      className="relative z-20 bg-[#F5F7FB] px-4 pb-6 pt-2 sm:px-6 lg:-mt-8 lg:bg-transparent lg:px-8 lg:pb-10 lg:pt-0 dark:bg-[#09101a] lg:dark:bg-transparent"
    >
      <div className="mx-auto max-w-[1360px]">
        <div className="flex flex-col items-start justify-between gap-5 rounded-[22px] border border-[#E2EAF5] bg-white px-5 py-4 shadow-[0_14px_38px_-18px_rgba(15,23,42,0.14)] lg:flex-row lg:items-center lg:px-7 lg:py-5 dark:border-slate-800 dark:bg-[#111b29]">
          {/* Left Half: 3 Genuine Capability Metrics */}
          <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-3 lg:w-auto lg:gap-8">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#EAF3FB] text-[#1450B8] dark:bg-sky-500/15 dark:text-[#58b4ff]">
                <BookOpen className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="font-mono text-sm font-bold text-[#0F172A] dark:text-white">5</p>
                <p className="text-xs font-medium text-[#586273] dark:text-slate-400">
                  Learning languages
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#FEF3C7] text-[#D97706] dark:bg-amber-500/15 dark:text-amber-300">
                <Trophy className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="font-mono text-sm font-bold text-[#0F172A] dark:text-white">4+</p>
                <p className="text-xs font-medium text-[#586273] dark:text-slate-400">
                  Major exam pathways
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#E6F7F5] text-[#0F766E] dark:bg-emerald-500/15 dark:text-emerald-300">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="font-mono text-sm font-bold text-[#0F172A] dark:text-white">AI</p>
                <p className="text-xs font-medium text-[#586273] dark:text-slate-400">
                  Personalized &amp; NDPR safe
                </p>
              </div>
            </div>
          </div>

          {/* Vertical Hairline on Desktop */}
          <div className="hidden h-10 w-px bg-[#DCE2EA] lg:block dark:bg-slate-700" aria-hidden="true" />

          {/* Right Half: Examination Pathways */}
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="mr-1 text-xs font-semibold text-[#334155] dark:text-slate-300">
              Built for Nigerian &amp; campus exams
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {EXAM_PATHWAYS.map((item) => (
                <span
                  key={item.label}
                  className={`rounded-full px-3.5 py-1 text-xs font-bold ${item.cls}`}
                >
                  {item.label}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
