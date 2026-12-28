"use client";

import Image from "next/image";
import { ArrowRight } from "lucide-react";

export interface AiFeatureHeroProps {
  avatarSrc: string;
  avatarAlt: string;
  avatarStatus?: string;
  badge: string;
  titlePrefix: string;
  titleHighlight: string;
  titleSuffix?: string;
  description: React.ReactNode;
  primaryAction: {
    label: string;
    onClick: () => void;
    icon?: React.ComponentType<{ className?: string }>;
  };
  secondaryAction?: {
    label: string;
    onClick: () => void;
    icon?: React.ComponentType<{ className?: string }>;
  };
  tertiaryAction?: {
    label: string;
    onClick: () => void;
    icon?: React.ComponentType<{ className?: string }>;
  };
  highlights: string[];
  extraBadge?: React.ReactNode;
  footerSlot?: React.ReactNode;
}

export function AiFeatureHero({
  avatarSrc,
  avatarAlt,
  avatarStatus,
  titlePrefix,
  titleHighlight,
  titleSuffix,
  description,
  primaryAction,
  secondaryAction,
  tertiaryAction,
  extraBadge,
  footerSlot,
}: AiFeatureHeroProps) {
  const PrimaryIcon = primaryAction.icon || ArrowRight;
  const SecondaryIcon = secondaryAction?.icon;
  const TertiaryIcon = tertiaryAction?.icon;

  return (
    <section className="relative overflow-hidden rounded-[28px] border border-[#DCE2EA] bg-[radial-gradient(ellipse_at_88%_12%,rgba(56,189,248,0.18),transparent_52%),radial-gradient(ellipse_at_12%_88%,rgba(99,91,255,0.11),transparent_52%),linear-gradient(135deg,#FFFFFF_0%,#F4F8FF_60%,#F7F9FF_100%)] p-6 shadow-[0_24px_56px_-34px_rgba(17,24,39,0.22)] sm:p-8 dark:border-slate-800 dark:bg-[radial-gradient(ellipse_at_88%_12%,rgba(56,163,241,0.15),transparent_52%),radial-gradient(ellipse_at_12%_88%,rgba(99,91,255,0.14),transparent_52%),linear-gradient(135deg,#111b29_0%,#0f1a2d_60%,#121a2f_100%)]">
      {/* Subtle Flowing Wave Accent Matching Akeko+ 2.0 Homepage */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <svg
          className="absolute -right-20 -top-12 h-[320px] w-[520px] opacity-45 dark:opacity-15"
          viewBox="0 0 600 400"
          fill="none"
        >
          <defs>
            <linearGradient id="workspaceHeroWave" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#60A5FA" stopOpacity="0.45" />
              <stop offset="55%" stopColor="#818CF8" stopOpacity="0.3" />
              <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.16" />
            </linearGradient>
          </defs>
          <path
            d="M40 340 C 120 200, 290 240, 390 120 C 460 35, 540 40, 620 95 L 620 400 L 40 400 Z"
            fill="url(#workspaceHeroWave)"
          />
        </svg>
      </div>

      <div className="relative z-10 grid items-center gap-6 lg:grid-cols-12">
        {/* AI Feature Visual */}
        <div className="flex flex-col items-center lg:col-span-4">
          <div className="relative">
            <div className="relative h-36 w-36 overflow-hidden rounded-[24px] border border-[#DCE2EA]/90 bg-[linear-gradient(145deg,#EAF3FF_0%,#F3EEFF_100%)] p-2.5 shadow-[0_18px_36px_-22px_rgba(9,102,166,0.28)] sm:h-48 sm:w-48 dark:border-slate-700/80 dark:bg-[linear-gradient(145deg,#0f2038_0%,#181c36_100%)]">
              <Image
                src={avatarSrc}
                alt={avatarAlt}
                fill
                sizes="192px"
                className="object-contain p-1.5 drop-shadow-sm"
                priority
              />
            </div>
            {avatarStatus && (
              <span className="mt-2.5 inline-block whitespace-nowrap rounded-full border border-[#0966A6]/25 bg-white/95 px-3 py-1 text-xs font-semibold text-[#0966A6] shadow-xs dark:border-sky-500/30 dark:bg-slate-900/90 dark:text-[#58b4ff]">
                {avatarStatus}
              </span>
            )}
          </div>
        </div>

        {/* Hero Heading & Pill CTAs */}
        <div className="space-y-4 text-center lg:col-span-8 lg:text-left">
          {extraBadge && (
            <div className="flex flex-wrap items-center justify-center gap-2 lg:justify-start">
              {extraBadge}
            </div>
          )}

          <h1 className="font-heading text-2xl font-bold leading-[1.12] tracking-tight text-[#111827] sm:text-3xl lg:text-4xl dark:text-white">
            {titlePrefix}{" "}
            <span className="text-[#0966A6] dark:text-[#58b4ff]">{titleHighlight}</span>
            {titleSuffix ? ` ${titleSuffix}` : ""}
          </h1>

          {description && (
            <p className="mx-auto max-w-2xl text-xs leading-relaxed text-[#586273] sm:text-sm lg:mx-0 dark:text-slate-300">
              {description}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1 lg:justify-start">
            <button
              type="button"
              onClick={primaryAction.onClick}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#0966A6] px-6 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#075286] sm:text-sm"
            >
              <PrimaryIcon className="h-4 w-4" /> {primaryAction.label}
            </button>

            {secondaryAction && (
              <button
                type="button"
                onClick={secondaryAction.onClick}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#DCE2EA] bg-white/95 px-5 py-2.5 text-xs font-semibold text-[#111827] transition-colors hover:border-[#0966A6] hover:text-[#0966A6] sm:text-sm dark:border-slate-700 dark:bg-slate-900/90 dark:text-slate-100 dark:hover:border-[#58b4ff] dark:hover:text-[#58b4ff]"
              >
                {SecondaryIcon && (
                  <SecondaryIcon className="h-4 w-4 text-[#0966A6] dark:text-[#58b4ff]" />
                )}
                {secondaryAction.label}
              </button>
            )}

            {tertiaryAction && (
              <button
                type="button"
                onClick={tertiaryAction.onClick}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#0966A6]/30 bg-[#EAF3FB] px-5 py-2.5 text-xs font-semibold text-[#0966A6] transition-colors hover:bg-[#0966A6] hover:text-white dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-[#58b4ff] dark:hover:bg-[#0966A6] dark:hover:text-white"
              >
                {TertiaryIcon && <TertiaryIcon className="h-4 w-4" />}
                {tertiaryAction.label}
              </button>
            )}
          </div>
        </div>
      </div>

      {footerSlot && (
        <div className="relative z-10 mt-6 border-t border-[#E4EAF3] pt-5 dark:border-slate-800/80">
          {footerSlot}
        </div>
      )}
    </section>
  );
}
