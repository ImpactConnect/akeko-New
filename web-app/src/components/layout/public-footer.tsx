import Link from "next/link";
import { ShieldCheck } from "lucide-react";

export function PublicFooter() {
  return (
    <footer className="bg-[#111827] text-slate-200">
      <div className="mx-auto max-w-[1360px] px-4 py-14 sm:px-6 lg:px-8 lg:py-16">
        <div className="grid gap-10 md:grid-cols-12">
          <div className="space-y-4 md:col-span-5">
            <Link
              href="/"
              className="inline-flex items-center gap-2.5 font-heading text-2xl font-bold text-white"
            >
              <img
                src="/images/logo.png"
                alt="Akeko+"
                width={34}
                height={34}
                className="h-8 w-8 rounded-lg object-contain"
              />
              <span>
                Akeko<span className="text-[#635BFF]">+</span>
              </span>
            </Link>
            <p className="max-w-[40ch] text-sm leading-relaxed text-slate-300">
              Timed CBT exams, 5-language adaptive AI tutoring, study planning, and career
              preparation built for Nigerian learners, families, and schools.
            </p>
            <p className="text-xs font-medium text-slate-400">
              Your Learning. Your Pace. Your Future.
            </p>
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-3.5 py-1.5 text-xs font-semibold text-[#19A99A]">
              <ShieldCheck className="h-4 w-4" />
              NDPR &amp; NDPA Compliant
            </div>
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 md:col-span-7">
            <div className="space-y-3">
              <p className="text-sm font-semibold text-white">Platform</p>
              <ul className="space-y-0.5 text-sm text-slate-300">
                <li>
                  <Link
                    href="/#features"
                    className="inline-flex min-h-[44px] items-center transition-colors hover:text-white"
                  >
                    Study modules
                  </Link>
                </li>
                <li>
                  <Link
                    href="/pricing"
                    className="inline-flex min-h-[44px] items-center transition-colors hover:text-white"
                  >
                    Pricing
                  </Link>
                </li>
                <li>
                  <Link
                    href="/opportunities"
                    className="inline-flex min-h-[44px] items-center transition-colors hover:text-white"
                  >
                    Scholarships &amp; Grants
                  </Link>
                </li>
                <li>
                  <Link
                    href="/mentors"
                    className="inline-flex min-h-[44px] items-center transition-colors hover:text-white"
                  >
                    Verified Mentors
                  </Link>
                </li>
                <li>
                  <Link
                    href="/#reviews"
                    className="inline-flex min-h-[44px] items-center transition-colors hover:text-white"
                  >
                    Student stories
                  </Link>
                </li>
                <li>
                  <Link
                    href="/sign-up"
                    className="inline-flex min-h-[44px] items-center transition-colors hover:text-white"
                  >
                    Create free account
                  </Link>
                </li>
                <li>
                  <Link
                    href="/sign-in"
                    className="inline-flex min-h-[44px] items-center transition-colors hover:text-white"
                  >
                    Sign in
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <p className="text-sm font-semibold text-white">Company</p>
              <ul className="space-y-0.5 text-sm text-slate-300">
                <li>
                  <Link
                    href="/about"
                    className="inline-flex min-h-[44px] items-center transition-colors hover:text-white"
                  >
                    About Akeko+
                  </Link>
                </li>
                <li>
                  <Link
                    href="/contact"
                    className="inline-flex min-h-[44px] items-center transition-colors hover:text-white"
                  >
                    Contact support
                  </Link>
                </li>
                <li>
                  <a
                    href="https://play.google.com/store/apps/details?id=com.akeko.app"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[44px] items-center transition-colors hover:text-white"
                  >
                    Android app
                  </a>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <p className="text-sm font-semibold text-white">Privacy</p>
              <ul className="space-y-0.5 text-sm text-slate-300">
                <li>
                  <Link
                    href="/privacy"
                    className="inline-flex min-h-[44px] items-center transition-colors hover:text-white"
                  >
                    Privacy policy
                  </Link>
                </li>
                <li>
                  <Link
                    href="/privacy#ndpr"
                    className="inline-flex min-h-[44px] items-center transition-colors hover:text-white"
                  >
                    NDPR compliance
                  </Link>
                </li>
                <li>
                  <Link
                    href="/privacy#ai-usage"
                    className="inline-flex min-h-[44px] items-center transition-colors hover:text-white"
                  >
                    AI data notice
                  </Link>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-start justify-between gap-3 border-t border-slate-800 pt-6 text-xs text-slate-400 sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} Akeko+ by ImpactTech Solutions.</p>
          <p>Protected under Nigeria Data Protection Regulation (NDPR) and NDPA.</p>
        </div>
      </div>
    </footer>
  );
}
