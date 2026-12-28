"use client";

import { useMemo } from "react";
import { AlertTriangle, Clock, Compass, Gauge, Layers } from "lucide-react";
import type { StudentWeaknessItem } from "@/services/exam-web-service";
import { detectPrerequisiteBottleneck } from "@/services/prerequisite-graph";

interface AdaptiveRootCauseSummaryProps {
  studentName: string;
  weaknesses: StudentWeaknessItem[];
  strengths: StudentWeaknessItem[];
}

export function AdaptiveRootCauseSummary({
  studentName,
  weaknesses,
  strengths,
}: AdaptiveRootCauseSummaryProps) {
  const analysis = useMemo(() => {
    let conceptual = 0;
    let pacing = 0;
    let application = 0;

    weaknesses.forEach((w) => {
      const g = (w.gapType || "conceptual").toLowerCase();
      if (g === "careless_pacing") pacing += 1;
      else if (g === "application") application += 1;
      else conceptual += 1;
    });

    const fadingStrengths = strengths
      .filter((s) => s.retentionStatus === "fading" || s.retentionStatus === "stale")
      .sort((a, b) => (b.daysSinceUpdated || 0) - (a.daysSinceUpdated || 0))
      .slice(0, 3);

    const allItems = [...weaknesses, ...strengths];
    const topWeak = weaknesses[0] || null;
    const bottleneck = topWeak
      ? detectPrerequisiteBottleneck({
          targetSubject: topWeak.subject,
          targetTopic: topWeak.topic,
          targetScorePercent: Math.round(topWeak.scorePercent ?? 45),
          allItems,
        })
      : null;

    let coachingAdvice =
      "Balanced study momentum — continue sequential syllabus lessons and weekly mock practice.";
    if (pacing >= conceptual && pacing >= application && pacing > 0) {
      coachingAdvice = `${studentName.split(" ")[0]} understands core concepts but rushes MCQ options — encourage 40-second Speed Blitz drills to eliminate careless traps.`;
    } else if (conceptual >= application && conceptual > 0) {
      coachingAdvice = `Primary bottleneck is conceptual understanding — assign AI Tutor step-by-step lessons or Prerequisite Rescue before timed exams.`;
    } else if (application > 0) {
      coachingAdvice = `Theory is developing well, but exam application lags — assign worked-example drills and past-question practice.`;
    }

    return { conceptual, pacing, application, fadingStrengths, bottleneck, coachingAdvice };
  }, [studentName, weaknesses, strengths]);

  if (weaknesses.length === 0 && analysis.fadingStrengths.length === 0) {
    return null;
  }

  return (
    <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/5 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-extrabold text-indigo-700 dark:text-indigo-300">
          <Compass className="h-4 w-4" />
          <span>Adaptive Root-Cause &amp; Retention Telemetry</span>
        </div>
        <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
          <span className="rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-rose-700 dark:text-rose-300">
            Conceptual: {analysis.conceptual}
          </span>
          <span className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-amber-700 dark:text-amber-300">
            Rushed Pacing: {analysis.pacing}
          </span>
          <span className="rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-sky-700 dark:text-sky-300">
            Application: {analysis.application}
          </span>
        </div>
      </div>

      <p className="flex items-start gap-2 text-xs text-foreground leading-relaxed">
        <Gauge className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-500" />
        <span>{analysis.coachingAdvice}</span>
      </p>

      {analysis.bottleneck && (
        <div className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-background p-2.5 text-xs">
          <Layers className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
          <div>
            <span className="font-bold text-rose-600 dark:text-rose-400">
              Prerequisite Root Bottleneck ({analysis.bottleneck.targetSubject}):{" "}
            </span>
            <span className="text-muted-foreground">{analysis.bottleneck.reason}</span>
          </div>
        </div>
      )}

      {analysis.fadingStrengths.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-amber-500/30 bg-background p-2.5 text-xs">
          <Clock className="h-3.5 w-3.5 shrink-0 text-amber-500" />
          <span className="font-bold text-amber-700 dark:text-amber-300">
            Fading Retention Alerts:
          </span>
          {analysis.fadingStrengths.map((s) => (
            <span
              key={s.id}
              className="rounded-md border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-200"
            >
              {s.subject}: {s.topic} ({s.daysSinceUpdated}d ago)
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
