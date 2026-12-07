"use client";

import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Compass,
  GitCompare,
  Sparkles,
  Star,
  TrendingUp,
  Users,
} from "lucide-react";
import type { CareerTrackStage } from "@/config/experience-tracks";
import type {
  CareerAssessmentResultV2,
  CareerMatchCard,
} from "@/services/career-web-service";

interface CareerDnaAndShortlistProps {
  stage: CareerTrackStage;
  result: CareerAssessmentResultV2;
  selectedSlug: string | null;
  exploredDossiers: string[];
  compareSlugs: string[];
  onSelectCareer: (match: CareerMatchCard) => void;
  onToggleCompare: (slug: string) => void;
}

export function CareerDnaAndShortlist({
  stage,
  result,
  selectedSlug,
  exploredDossiers,
  compareSlugs,
  onSelectCareer,
  onToggleCompare,
}: CareerDnaAndShortlistProps) {
  const { careerDna, streamRecommendation, streamAlignmentCheck, dreamRealityCheck, matches } =
    result;

  return (
    <div className="space-y-6">
      {/* 1. Career DNA Executive Card + JSS Stream / SS Alignment + Dream Reality Check */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Career DNA */}
        <div className="rounded-3xl border bg-card p-6 lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-light px-3 py-1 text-[11px] font-extrabold text-brand">
                <Sparkles className="h-3.5 w-3.5" /> Career DNA Archetype
              </span>
              <h2 className="mt-2 font-heading text-2xl font-extrabold">
                {careerDna.archetype}
              </h2>
              <p className="mt-0.5 text-xs font-semibold text-brand">{careerDna.tagline}</p>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
            {careerDna.summary}
          </p>

          {/* Clean Aptitude Bar Visual */}
          {Array.isArray(careerDna.dimensions) && careerDna.dimensions.length > 0 && (
            <div className="grid gap-2.5 sm:grid-cols-2 pt-1">
              {careerDna.dimensions.map((dim) => {
                const pct = Math.max(10, Math.min(100, Number(dim.score || 70)));
                return (
                  <div key={dim.label} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span>{dim.label}</span>
                      <span className="text-brand">{pct}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-brand to-cyan-500 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Strengths & Growth Edges */}
          <div className="grid gap-3 sm:grid-cols-2 pt-2">
            <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-3.5">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                Top Verified Strengths
              </p>
              <ul className="mt-1.5 space-y-1 text-xs">
                {(careerDna.topStrengths || []).map((s) => (
                  <li key={s} className="flex items-start gap-1.5">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    <span>{s}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-2xl border border-amber-500/20 bg-amber-500/5 p-3.5">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                Key Growth Edges
              </p>
              <ul className="mt-1.5 space-y-1 text-xs">
                {(careerDna.growthEdges || []).map((g) => (
                  <li key={g} className="flex items-start gap-1.5">
                    <TrendingUp className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                    <span>{g}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {careerDna.positioningPitch && (
            <div className="rounded-2xl border border-brand/25 bg-brand-light/40 p-3.5 text-xs">
              <p className="font-extrabold text-brand">Ready-to-Use Positioning Pitch:</p>
              <p className="mt-1 italic text-foreground/90">&ldquo;{careerDna.positioningPitch}&rdquo;</p>
            </div>
          )}

          {careerDna.disciplinePositioningNote && (
            <div className="rounded-2xl border border-brand/25 bg-brand-light/40 p-3.5 text-xs">
              <p className="font-extrabold text-brand">Campus Differentiation Edge:</p>
              <p className="mt-1 text-foreground/90">{careerDna.disciplinePositioningNote}</p>
            </div>
          )}
        </div>

        {/* Right Side: Stage-Specific Signal Box */}
        <div className="space-y-4 lg:col-span-5">
          {/* JSS 4-Stream Recommendation */}
          {stage === "jss" && streamRecommendation && (
            <div className="rounded-3xl border border-brand/30 bg-card p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-brand">
                  <Compass className="h-4 w-4" /> Recommended Senior Secondary Stream
                </span>
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300">
                  {streamRecommendation.primaryScore}% Fit
                </span>
              </div>

              <div className="rounded-2xl bg-brand-light/60 p-3.5">
                <p className="font-heading text-lg font-extrabold text-brand">
                  Primary: {streamRecommendation.primaryStream} Stream
                </p>
                <p className="mt-1 text-xs text-foreground/90">
                  {streamRecommendation.primaryReason}
                </p>
                <p className="mt-2 text-[11px] font-bold text-muted-foreground">
                  Smart Backup: <span className="text-foreground">{streamRecommendation.backupStream} ({streamRecommendation.backupScore}%)</span> — {streamRecommendation.backupReason}
                </p>
              </div>

              {Array.isArray(streamRecommendation.streamScores) && (
                <div className="space-y-2">
                  {streamRecommendation.streamScores.map((st) => (
                    <div key={st.stream} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-bold">
                        <span>{st.stream}</span>
                        <span>{st.score}%</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className={`h-full rounded-full ${
                            st.stream === streamRecommendation.primaryStream
                              ? "bg-emerald-500"
                              : "bg-brand/60"
                          }`}
                          style={{ width: `${Math.min(100, Math.max(10, st.score))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {streamRecommendation.ssSubjectsToPrepare?.length > 0 && (
                <div>
                  <p className="text-[11px] font-bold text-muted-foreground">
                    Key SS1 Subjects to Prepare For:
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {streamRecommendation.ssSubjectsToPrepare.map((s) => (
                      <span
                        key={s}
                        className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-semibold"
                      >
                        {s}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SS Stream Alignment Check */}
          {stage === "ss" && streamAlignmentCheck && (
            <div className="rounded-3xl border bg-card p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold">
                  Stream &amp; Subject Alignment ({streamAlignmentCheck.currentStream})
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                    streamAlignmentCheck.alignmentStatus.toLowerCase().includes("well")
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                      : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                  }`}
                >
                  {streamAlignmentCheck.alignmentStatus}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">{streamAlignmentCheck.summary}</p>
              {Array.isArray(streamAlignmentCheck.missingCriticalSubjects) &&
                streamAlignmentCheck.missingCriticalSubjects.length > 0 && (
                  <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs">
                    <p className="flex items-center gap-1.5 font-extrabold text-rose-700 dark:text-rose-300">
                      <AlertTriangle className="h-3.5 w-3.5" /> Missing Critical Subject(s):
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {streamAlignmentCheck.missingCriticalSubjects.map((ms) => (
                        <span
                          key={ms}
                          className="rounded-md bg-rose-500/20 px-2 py-0.5 text-[11px] font-bold text-rose-800 dark:text-rose-200"
                        >
                          {ms}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
            </div>
          )}

          {/* Dream vs. Reality Check (JSS & SS) */}
          {dreamRealityCheck && (
            <div className="rounded-3xl border bg-card p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-amber-600 dark:text-amber-400">
                  Dream vs. Reality Check
                </span>
                <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                  {dreamRealityCheck.alignmentLevel}
                </span>
              </div>
              <p className="font-heading text-sm font-extrabold">{dreamRealityCheck.dreamCareer}</p>
              <p className="text-xs text-muted-foreground">{dreamRealityCheck.realitySummary}</p>
              <p className="text-xs">
                <span className="font-bold">What it takes:</span> {dreamRealityCheck.whatItTakes}
              </p>
              <p className="text-xs text-emerald-700 dark:text-emerald-300 font-semibold">
                Next move: {dreamRealityCheck.encouragingAdvice}
              </p>
            </div>
          )}

          {/* Parent Guidance Note (JSS/SS) */}
          {careerDna.parentNote && (
            <div className="rounded-3xl border border-indigo-500/20 bg-indigo-500/5 p-5 space-y-1.5">
              <p className="flex items-center gap-1.5 text-xs font-extrabold text-indigo-700 dark:text-indigo-300">
                <Users className="h-4 w-4" /> Note for Parents &amp; Guardians
              </p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {careerDna.parentNote}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* 2. 5–6 Matched Career Paths Grid */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-heading text-lg font-extrabold">
              Your {matches.length} Matched{" "}
              {stage === "undergraduate"
                ? "Discipline Specializations"
                : stage === "graduate"
                  ? "Career & Venture Pathways"
                  : "Career Paths"}
            </h3>
            <p className="text-xs text-muted-foreground">
              Click any card to open its full Executive Dossier, or select 2+ paths to compare side-by-side.
            </p>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {matches.map((m) => {
            const isSelected = selectedSlug === m.slug;
            const isExplored = exploredDossiers.includes(m.slug);
            const isCompared = compareSlugs.includes(m.slug);

            return (
              <div
                key={m.slug}
                className={`flex flex-col rounded-3xl border bg-card p-5 transition ${
                  m.isRecommended
                    ? "border-brand/60 ring-1 ring-brand/40 shadow-sm"
                    : "hover:border-brand/40"
                } ${isSelected ? "ring-2 ring-brand" : ""}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-extrabold ${
                      m.isRecommended
                        ? "bg-brand text-white"
                        : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    }`}
                  >
                    {m.isRecommended ? (
                      <Star className="h-3 w-3 fill-current" />
                    ) : (
                      <Award className="h-3 w-3" />
                    )}
                    {m.badge || `#${m.rank} Match`}
                  </span>
                  <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-extrabold">
                    {m.matchScore}% Fit
                  </span>
                </div>

                <h4 className="mt-3 font-heading text-base font-extrabold leading-snug">
                  {m.title}
                </h4>
                <p className="text-[11px] font-semibold text-muted-foreground">
                  {m.universityCourse || m.category}
                  {m.streamRequired ? ` · ${m.streamRequired} Stream` : ""}
                </p>

                <p className="mt-2 flex-1 text-xs leading-relaxed text-muted-foreground">
                  {m.shortSummary}
                </p>

                {/* Compact Metrics Strip */}
                <div className="mt-3 grid grid-cols-2 gap-2 rounded-2xl bg-background p-2.5 text-[10px]">
                  <div>
                    <span className="text-muted-foreground block">5-Yr Relevance</span>
                    <span className="font-extrabold text-emerald-600 dark:text-emerald-400">
                      {m.relevance5YrScore}/100 {m.aiImpact ? `· ${m.aiImpact}` : ""}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">Opportunity Freq.</span>
                    <span className="font-extrabold">{m.opportunityFrequency}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">Transition / Entry</span>
                    <span className="font-extrabold">{m.transitionEaseLabel}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">Salary Outlook</span>
                    <span className="font-extrabold truncate block" title={m.salaryRange}>
                      {m.salaryRange}
                    </span>
                  </div>
                </div>

                {/* Stage-Specific Preview Chips */}
                {stage === "jss" && m.ssSubjectCombo && m.ssSubjectCombo.length > 0 && (
                  <div className="mt-2.5">
                    <span className="text-[10px] font-bold text-muted-foreground">
                      SS Subjects Needed:
                    </span>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {m.ssSubjectCombo.slice(0, 5).map((s) => (
                        <span
                          key={s}
                          className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-semibold"
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {stage === "ss" && m.jambSubjects && m.jambSubjects.length > 0 && (
                  <div className="mt-2.5">
                    <span className="text-[10px] font-bold text-muted-foreground">
                      JAMB Combo {m.recommendedJambScore ? `(Target ${m.recommendedJambScore}+)` : ""}:
                    </span>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {m.jambSubjects.slice(0, 4).map((s) => (
                        <span
                          key={s}
                          className="rounded-md bg-brand-light/70 px-1.5 py-0.5 text-[10px] font-bold text-brand"
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {stage === "graduate" && m.ventureIdeaPreview && (
                  <p className="mt-2.5 rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-2.5 py-1.5 text-[10px] text-emerald-700 dark:text-emerald-300">
                    <span className="font-extrabold">Venture angle:</span> {m.ventureIdeaPreview}
                  </p>
                )}

                {stage === "undergraduate" && m.signatureProject && (
                  <p className="mt-2.5 rounded-xl border border-cyan-500/20 bg-cyan-500/5 px-2.5 py-1.5 text-[10px] text-cyan-700 dark:text-cyan-300">
                    <span className="font-extrabold">Portfolio idea:</span> {m.signatureProject}
                  </p>
                )}

                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectCareer(m)}
                    className={`flex-1 rounded-xl py-2 text-xs font-extrabold transition ${
                      isSelected
                        ? "bg-emerald-600 text-white"
                        : "bg-brand text-white hover:bg-brand-dark"
                    }`}
                  >
                    {isSelected
                      ? "Viewing Dossier"
                      : isExplored
                        ? "Open Saved Dossier"
                        : "Open Deep Dossier"}
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleCompare(m.slug)}
                    title="Toggle side-by-side comparison"
                    className={`inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-[11px] font-bold transition ${
                      isCompared
                        ? "border-brand bg-brand-light text-brand"
                        : "bg-background text-muted-foreground hover:border-brand/50"
                    }`}
                  >
                    <GitCompare className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
