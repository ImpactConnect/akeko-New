"use client";

import type { CareerTrackStage } from "@/config/experience-tracks";
import type {
  CareerAssessmentResultV2,
  CareerDossierV2,
} from "@/services/career-web-service";

interface PrintableCareerReportProps {
  studentName: string;
  stage: CareerTrackStage;
  country: string;
  educationContext?: string;
  academicStream?: string | null;
  generatedDateLabel: string;
  result: CareerAssessmentResultV2;
  featuredDossier?: CareerDossierV2 | null;
  alwaysVisible?: boolean;
}

function stageLabel(stage: CareerTrackStage): string {
  if (stage === "jss") return "Junior Secondary — Stream & Career Discovery";
  if (stage === "ss") return "Senior Secondary — Career & University Pathway";
  if (stage === "undergraduate") return "Higher Institution — Specialization Blueprint";
  return "Graduate / Pro — Positioning, Transition & Ventures";
}

/**
 * Clean executive white-paper Career Assessment Dossier.
 * - When `alwaysVisible` is false (default on `/career`), it stays hidden on screen (`hidden print:block`)
 *   and expands into a crisp multi-page printable document when the user clicks "Print / PDF".
 * - When `alwaysVisible` is true (used on `/career/share/[shareId]`), it renders beautifully on screen AND in print!
 */
export function PrintableCareerReport({
  studentName,
  stage,
  country,
  educationContext,
  academicStream,
  generatedDateLabel,
  result,
  featuredDossier,
  alwaysVisible = false,
}: PrintableCareerReportProps) {
  const { careerDna, streamRecommendation, streamAlignmentCheck, dreamRealityCheck, matches } =
    result;

  return (
    <div
      id="akeko-career-print-sheet"
      className={`${
        alwaysVisible ? "block" : "hidden print:block"
      } mx-auto max-w-4xl bg-white text-slate-900 p-6 sm:p-10 space-y-6 rounded-3xl border border-slate-200 print:border-0 print:rounded-none print:p-0`}
    >
      {/* Executive Header */}
      <div className="border-b-2 border-blue-600 pb-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-extrabold uppercase tracking-widest text-blue-600">
            Akeko+ Career Intelligence Report
          </p>
          <h1 className="mt-1 text-2xl font-extrabold text-slate-900">
            {studentName}&apos;s Career Blueprint
          </h1>
          <p className="mt-0.5 text-xs font-medium text-slate-600">
            {stageLabel(stage)} · {country}
            {educationContext ? ` · ${educationContext}` : ""}
            {academicStream ? ` · ${academicStream}` : ""}
          </p>
        </div>
        <div className="text-right text-xs text-slate-500">
          <p className="font-bold text-slate-800">Archetype: {careerDna.archetype}</p>
          <p>Generated: {generatedDateLabel}</p>
        </div>
      </div>

      {/* Career DNA & Aptitude Bars */}
      <section className="space-y-3">
        <h2 className="text-sm font-extrabold uppercase tracking-wider text-blue-700">
          1. Career DNA Snapshot
        </h2>
        <p className="text-xs font-bold text-slate-800">{careerDna.tagline}</p>
        <p className="text-xs leading-relaxed text-slate-700">{careerDna.summary}</p>
        {careerDna.dimensions?.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
            {careerDna.dimensions.map((d) => (
              <div key={d.label} className="rounded-lg border border-slate-200 p-2.5">
                <div className="flex justify-between text-[11px] font-bold">
                  <span>{d.label}</span>
                  <span className="text-blue-700">{d.score}%</span>
                </div>
                <div className="mt-1 h-1.5 w-full rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full bg-blue-600"
                    style={{ width: `${Math.min(100, Math.max(10, d.score))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="grid sm:grid-cols-2 gap-3 text-xs pt-1">
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3">
            <p className="font-bold text-emerald-800">Top Strengths</p>
            <p className="mt-1 text-slate-700">{(careerDna.topStrengths || []).join(" • ")}</p>
          </div>
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-3">
            <p className="font-bold text-amber-800">Growth Edges</p>
            <p className="mt-1 text-slate-700">{(careerDna.growthEdges || []).join(" • ")}</p>
          </div>
        </div>
        {careerDna.parentNote && (
          <div className="rounded-xl bg-indigo-50 border border-indigo-200 p-3 text-xs">
            <p className="font-bold text-indigo-800">Note for Parents &amp; Guardians</p>
            <p className="mt-0.5 text-slate-700">{careerDna.parentNote}</p>
          </div>
        )}
      </section>

      {/* JSS Stream Recommendation OR SS Alignment */}
      {streamRecommendation && (
        <section className="rounded-2xl border border-blue-200 bg-blue-50/60 p-4 space-y-2">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-blue-800">
            Recommended Senior Secondary Stream: {streamRecommendation.primaryStream} (
            {streamRecommendation.primaryScore}% Fit)
          </h2>
          <p className="text-xs text-slate-700">{streamRecommendation.primaryReason}</p>
          <p className="text-xs text-slate-700">
            <strong>Backup Stream:</strong> {streamRecommendation.backupStream} (
            {streamRecommendation.backupScore}%) — {streamRecommendation.backupReason}
          </p>
          {streamRecommendation.ssSubjectsToPrepare?.length > 0 && (
            <p className="text-xs text-slate-800">
              <strong>Key SS1 Subjects:</strong>{" "}
              {streamRecommendation.ssSubjectsToPrepare.join(", ")}
            </p>
          )}
        </section>
      )}

      {streamAlignmentCheck && (
        <section className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-1 text-xs">
          <h2 className="font-extrabold text-slate-800">
            Stream Alignment ({streamAlignmentCheck.currentStream}) —{" "}
            {streamAlignmentCheck.alignmentStatus}
          </h2>
          <p className="text-slate-700">{streamAlignmentCheck.summary}</p>
          {streamAlignmentCheck.missingCriticalSubjects?.length > 0 && (
            <p className="font-bold text-rose-700">
              Missing Critical Subjects: {streamAlignmentCheck.missingCriticalSubjects.join(", ")}
            </p>
          )}
        </section>
      )}

      {dreamRealityCheck && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 space-y-1 text-xs">
          <h2 className="font-extrabold text-amber-900">
            Dream vs. Reality Check: {dreamRealityCheck.dreamCareer} (
            {dreamRealityCheck.alignmentLevel})
          </h2>
          <p className="text-slate-700">{dreamRealityCheck.realitySummary}</p>
          <p className="text-slate-700">
            <strong>What It Takes:</strong> {dreamRealityCheck.whatItTakes}
          </p>
        </section>
      )}

      {/* All 5-6 Matched Paths Table */}
      <section className="space-y-2.5">
        <h2 className="text-sm font-extrabold uppercase tracking-wider text-blue-700">
          2. Top {matches.length} Matched Pathways
        </h2>
        <div className="space-y-2">
          {matches.map((m) => (
            <div
              key={m.slug}
              className={`rounded-xl border p-3 text-xs ${
                m.isRecommended ? "border-blue-500 bg-blue-50/40" : "border-slate-200"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-extrabold text-slate-900">
                  #{m.rank} {m.title}
                  {m.isRecommended ? " (Recommended)" : ""}
                </p>
                <p className="font-bold text-blue-700">
                  {m.matchScore}% Fit · 5-Yr Relevance {m.relevance5YrScore}/100 · {m.salaryRange}
                </p>
              </div>
              <p className="mt-1 text-slate-700">{m.shortSummary}</p>
              {m.jambSubjects?.length ? (
                <p className="mt-1 text-[11px] text-slate-600">
                  <strong>JAMB Combo:</strong> {m.jambSubjects.join(", ")}{" "}
                  {m.recommendedJambScore ? `(Target ${m.recommendedJambScore}+)` : ""}
                </p>
              ) : null}
              {m.ssSubjectCombo?.length ? (
                <p className="mt-1 text-[11px] text-slate-600">
                  <strong>SS Subjects:</strong> {m.ssSubjectCombo.join(", ")}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      </section>

      {/* Featured Deep Executive Dossier */}
      {featuredDossier && (
        <section className="space-y-4 border-t border-slate-200 pt-5">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-blue-700">
            3. Deep Executive Dossier: {featuredDossier.careerTitle}
          </h2>
          <p className="text-xs leading-relaxed text-slate-700">{featuredDossier.overview}</p>

          <div className="grid sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl border border-slate-200 p-3">
              <p className="font-bold text-slate-900">5-Year &amp; AI Outlook</p>
              <p className="mt-0.5 text-slate-700">
                {featuredDossier.fiveYearOutlook?.score}/100 —{" "}
                {featuredDossier.fiveYearOutlook?.aiImpact}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 p-3">
              <p className="font-bold text-slate-900">Transition &amp; Opportunities</p>
              <p className="mt-0.5 text-slate-700">
                Ease: {featuredDossier.transitionEase?.score}/10 (
                {featuredDossier.transitionEase?.timeline}) · Opportunities:{" "}
                {featuredDossier.opportunityFrequency?.rating}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 p-3">
              <p className="font-bold text-slate-900">Salary Benchmarks</p>
              <p className="mt-0.5 text-slate-700">
                Entry: {featuredDossier.salaryOutlook?.localEntry} | Global:{" "}
                {featuredDossier.salaryOutlook?.globalRemote}
              </p>
            </div>
          </div>

          {featuredDossier.ssGuide?.examRequirements && (
            <div className="rounded-xl border border-slate-200 p-3.5 text-xs space-y-1">
              <p className="font-bold text-slate-900">WAEC/NECO &amp; JAMB Requirements</p>
              <p>
                <strong>WAEC/NECO:</strong>{" "}
                {(featuredDossier.ssGuide.examRequirements.waecNeco?.subjects || []).join(", ")} (
                {featuredDossier.ssGuide.examRequirements.waecNeco?.minimumGrade})
              </p>
              <p>
                <strong>JAMB UTME:</strong>{" "}
                {(featuredDossier.ssGuide.examRequirements.jambUtme?.subjects || []).join(", ")}{" "}
                (Target {featuredDossier.ssGuide.examRequirements.jambUtme?.targetScore}+)
              </p>
              <p>
                <strong>Local Universities:</strong>{" "}
                {(featuredDossier.ssGuide.universities?.local || [])
                  .map((u) => `${u.name} (${u.course})`)
                  .join(" • ")}
              </p>
              <p>
                <strong>Abroad Universities:</strong>{" "}
                {(featuredDossier.ssGuide.universities?.abroad || [])
                  .map((u) => `${u.name}, ${u.country}`)
                  .join(" • ")}
              </p>
            </div>
          )}

          {featuredDossier.undergradGuide?.portfolioProjects?.length ? (
            <div className="rounded-xl border border-slate-200 p-3.5 text-xs space-y-1">
              <p className="font-bold text-slate-900">
                Certifications &amp; Portfolio Projects
              </p>
              <p>
                <strong>Certs:</strong>{" "}
                {(featuredDossier.undergradGuide.certifications || [])
                  .map((c) => `${c.name} (${c.stageTiming})`)
                  .join(" • ")}
              </p>
              <ul className="list-disc pl-4 space-y-0.5 text-slate-700">
                {featuredDossier.undergradGuide.portfolioProjects.map((p) => (
                  <li key={p.title}>
                    <strong>{p.title}:</strong> {p.problemSolved} ({p.deliverable})
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {featuredDossier.graduateGuide?.businessIdeasFromDiscipline?.length ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 text-xs space-y-1">
              <p className="font-bold text-emerald-900">
                Discipline-Based Business &amp; Venture Ideas
              </p>
              <ul className="list-disc pl-4 space-y-1 text-slate-700">
                {featuredDossier.graduateGuide.businessIdeasFromDiscipline.map((b) => (
                  <li key={b.name}>
                    <strong>{b.name}</strong> ({b.startupCapitalTier}): {b.concept} — 30-day
                    validation: {b.first30DaysValidation}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {featuredDossier.careerProgression && featuredDossier.careerProgression.length > 0 && (
            <div className="space-y-2 text-xs">
              <p className="font-bold text-slate-900">
                Career Roadmap Progression (Years Per Stage)
              </p>
              <div className="space-y-1.5">
                {featuredDossier.careerProgression.map((cp, idx) => (
                  <div
                    key={`${cp.stageTitle}-${idx}`}
                    className="rounded-xl border border-slate-200 p-2.5 flex flex-wrap items-start justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1 sm:min-w-[200px]">
                      <p className="font-bold text-slate-900">
                        {cp.stageTitle} — {cp.roleTitle}
                      </p>
                      <p className="text-[11px] text-slate-700">{cp.keyFocus}</p>
                    </div>
                    <div className="text-right text-[11px] shrink-0">
                      <p className="font-bold text-blue-700">
                        {cp.yearsRequired}
                        {cp.cumulativeTimeline ? ` (${cp.cumulativeTimeline})` : ""}
                      </p>
                      {cp.estimatedSalary && (
                        <p className="font-semibold text-emerald-700">{cp.estimatedSalary}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {featuredDossier.roadmap?.length > 0 && (
            <div className="space-y-2 text-xs">
              <p className="font-bold text-slate-900">Action Roadmap</p>
              <div className="grid sm:grid-cols-3 gap-2.5">
                {featuredDossier.roadmap.map((ph) => (
                  <div key={ph.id || ph.phase} className="rounded-xl border border-slate-200 p-3">
                    <p className="text-[10px] font-bold uppercase text-blue-700">{ph.timeline}</p>
                    <p className="font-bold text-slate-900">{ph.phase}</p>
                    <ul className="mt-1 list-disc pl-4 space-y-0.5 text-[11px] text-slate-700">
                      {(ph.deliverables || []).map((d) => (
                        <li key={d}>{d}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      <footer className="border-t border-slate-200 pt-3 text-center text-[10px] text-slate-500">
        Generated with Akeko+ AI Career Intelligence · Empowered Learning &amp; Career Navigation
      </footer>
    </div>
  );
}
