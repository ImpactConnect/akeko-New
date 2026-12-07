"use client";

import { BarChart3, CheckCircle2, Sparkles, X } from "lucide-react";
import type { WebWeeklyGoalReport } from "@/services/learning-web-service";

interface WeeklyReflectionDrawerProps {
  open: boolean;
  onClose: () => void;
  reports: WebWeeklyGoalReport[];
  weekMinutesLogged: number;
  weekCompletedCount: number;
  weekPlannedCount: number;
}

export function WeeklyReflectionDrawer({
  open,
  onClose,
  reports,
  weekMinutesLogged,
  weekCompletedCount,
  weekPlannedCount,
}: WeeklyReflectionDrawerProps) {
  if (!open) return null;

  const rate =
    weekPlannedCount > 0 ? Math.round((weekCompletedCount / weekPlannedCount) * 100) : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-500">
              <BarChart3 className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-heading text-sm font-extrabold">
                Weekly Study Reflection &amp; AI Digest
              </h3>
              <p className="text-[11px] text-muted-foreground">
                Live consistency summary + automated Sunday AI Accountability Reports.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {/* Live Current Week Snapshot */}
          <div className="grid grid-cols-3 gap-2.5 text-center">
            <div className="rounded-xl border bg-background p-3">
              <p className="text-[10px] font-bold uppercase text-muted-foreground">Study Time</p>
              <p className="mt-1 font-heading text-lg font-extrabold text-brand">
                {Math.floor(weekMinutesLogged / 60)}h {weekMinutesLogged % 60}m
              </p>
            </div>
            <div className="rounded-xl border bg-background p-3">
              <p className="text-[10px] font-bold uppercase text-muted-foreground">Tasks Done</p>
              <p className="mt-1 font-heading text-lg font-extrabold text-emerald-500">
                {weekCompletedCount}/{weekPlannedCount}
              </p>
            </div>
            <div className="rounded-xl border bg-background p-3">
              <p className="text-[10px] font-bold uppercase text-muted-foreground">Consistency</p>
              <p className="mt-1 font-heading text-lg font-extrabold">{rate}%</p>
            </div>
          </div>

          {/* Saved Sunday AI Weekly Reports */}
          <div className="space-y-3">
            <p className="inline-flex items-center gap-1.5 font-heading text-xs font-extrabold">
              <Sparkles className="h-3.5 w-3.5 text-brand" /> Past AI Weekly Digests (
              {reports.length})
            </p>

            {reports.length === 0 ? (
              <div className="rounded-2xl border border-dashed bg-background p-6 text-center text-muted-foreground space-y-1">
                <p className="font-bold text-foreground">Your first Sunday AI Digest is queued</p>
                <p className="text-[11px]">
                  Every Sunday at 8:00 PM WAT, Akeko automatically compiles your goal progress,
                  missed tasks, and tailored next-week study adjustments right here.
                </p>
              </div>
            ) : (
              reports.map((rep) => (
                <div
                  key={`${rep.goalId}_${rep.id}`}
                  className="rounded-2xl border bg-background p-4 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-extrabold text-foreground">
                      {rep.goalTitle} · {rep.weekLabel}
                    </span>
                    <span className="rounded-full bg-brand/15 px-2 py-0.5 text-[10px] font-extrabold text-brand">
                      {rep.completionRate}% ({rep.tasksCompleted}/{rep.totalTasks})
                    </span>
                  </div>
                  <p className="leading-relaxed text-muted-foreground">{rep.summary}</p>
                  {rep.recommendations.length > 0 && (
                    <ul className="space-y-1 pt-1">
                      {rep.recommendations.map((rec, i) => (
                        <li key={i} className="flex items-start gap-1.5 text-[11px]">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                          <span>{rec}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
