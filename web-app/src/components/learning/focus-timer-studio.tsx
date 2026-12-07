"use client";

import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Coffee,
  Flame,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Timer,
} from "lucide-react";
import type {
  DailyConsistencyDot,
  StudyTaskActivityType,
  WebStudyTask,
} from "@/services/learning-web-service";

export interface FocusTargetItem {
  taskId?: string;
  goalId?: string;
  title: string;
  subject: string;
  durationMinutes: number;
  activityType?: StudyTaskActivityType;
}

interface FocusTimerStudioProps {
  activeTarget: FocusTargetItem | null;
  defaultMinutes: number;
  weekDots: DailyConsistencyDot[];
  weekMinutesLogged: number;
  onCompleteSession: (payload: {
    target: FocusTargetItem | null;
    elapsedMinutes: number;
    sessionNote: string;
    freeSubject: string;
  }) => Promise<void>;
  onClearTarget: () => void;
}

const PRESETS = [
  { label: "15m Sprint", focus: 15, brk: 3 },
  { label: "25/5 Classic", focus: 25, brk: 5 },
  { label: "45/10 Deep", focus: 45, brk: 10 },
];

export function FocusTimerStudio({
  activeTarget,
  defaultMinutes,
  weekDots,
  weekMinutesLogged,
  onCompleteSession,
  onClearTarget,
}: FocusTimerStudioProps) {
  const [focusMins, setFocusMins] = useState(defaultMinutes || 25);
  const [breakMins, setBreakMins] = useState(5);
  const [secondsLeft, setSecondsLeft] = useState((defaultMinutes || 25) * 60);
  const [running, setRunning] = useState(false);
  const [phase, setPhase] = useState<"focus" | "break">("focus");
  const [elapsedFocusSec, setElapsedFocusSec] = useState(0);
  const [sessionNote, setSessionNote] = useState("");
  const [freeSubject, setFreeSubject] = useState("General Revision");
  const [logging, setLogging] = useState(false);
  const [loggedBanner, setLoggedBanner] = useState<string | null>(null);
  const lastTargetKey = useRef<string>("");

  // Sync timer duration when a new task is pinned into the Focus Studio
  useEffect(() => {
    const key = activeTarget
      ? `${activeTarget.goalId || ""}_${activeTarget.taskId || activeTarget.title}`
      : "";
    if (!key || key === lastTargetKey.current) return;
    lastTargetKey.current = key;
    const mins = Math.max(10, Math.min(90, activeTarget?.durationMinutes || defaultMinutes));
    setFocusMins(mins);
    setSecondsLeft(mins * 60);
    setPhase("focus");
    setRunning(false);
    setElapsedFocusSec(0);
    setLoggedBanner(null);
  }, [activeTarget, defaultMinutes]);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          if (phase === "focus") {
            setPhase("break");
            return breakMins * 60;
          }
          setPhase("focus");
          return focusMins * 60;
        }
        return prev - 1;
      });
      if (phase === "focus") {
        setElapsedFocusSec((e) => e + 1);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [running, phase, breakMins, focusMins]);

  const totalPhaseSec = (phase === "focus" ? focusMins : breakMins) * 60;
  const pct =
    totalPhaseSec > 0
      ? Math.max(0, Math.min(100, Math.round(((totalPhaseSec - secondsLeft) / totalPhaseSec) * 100)))
      : 0;
  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (pct / 100) * circumference;

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const ss = String(secondsLeft % 60).padStart(2, "0");

  const applyPreset = (f: number, b: number) => {
    setRunning(false);
    setPhase("focus");
    setFocusMins(f);
    setBreakMins(b);
    setSecondsLeft(f * 60);
    setElapsedFocusSec(0);
  };

  const handleLogComplete = async () => {
    if (logging) return;
    setLogging(true);
    setRunning(false);
    setLoggedBanner(null);
    try {
      const recordedMins = Math.max(
        activeTarget?.durationMinutes ? Math.min(activeTarget.durationMinutes, Math.max(10, Math.round(elapsedFocusSec / 60) || activeTarget.durationMinutes)) : focusMins,
        Math.round(elapsedFocusSec / 60)
      );
      await onCompleteSession({
        target: activeTarget,
        elapsedMinutes: recordedMins,
        sessionNote: sessionNote.trim(),
        freeSubject: freeSubject.trim() || "General Revision",
      });
      setLoggedBanner(
        `Logged ${recordedMins}m verified study session — Streak & Dashboard Heatmap updated!`
      );
      setSessionNote("");
      setElapsedFocusSec(0);
      setSecondsLeft(focusMins * 60);
      setPhase("focus");
      onClearTarget();
    } finally {
      setLogging(false);
    }
  };

  const weekHours = Math.floor(weekMinutesLogged / 60);
  const weekRemMins = weekMinutesLogged % 60;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border bg-card p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div
              className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                phase === "break"
                  ? "bg-emerald-500/15 text-emerald-500"
                  : "bg-brand/15 text-brand"
              }`}
            >
              {phase === "break" ? <Coffee className="h-4 w-4" /> : <Timer className="h-4 w-4" />}
            </div>
            <div>
              <h2 className="font-heading text-sm font-extrabold">
                {phase === "break" ? "Recovery Break" : "Focus Timer Studio"}
              </h2>
              <p className="text-[11px] text-muted-foreground">
                Verified Pomodoro sessions sync straight to your Streak &amp; Heatmap.
              </p>
            </div>
          </div>
          {activeTarget && (
            <button
              type="button"
              onClick={onClearTarget}
              className="text-[10.5px] font-bold text-muted-foreground hover:text-foreground"
            >
              Unpin
            </button>
          )}
        </div>

        {/* Active Task Banner or Free Subject Input */}
        {activeTarget ? (
          <div className="rounded-xl border border-brand/30 bg-brand/5 px-3.5 py-2.5 text-xs">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-brand">
              Active Focus Block · {activeTarget.subject}
            </p>
            <p className="mt-0.5 font-bold text-foreground">{activeTarget.title}</p>
          </div>
        ) : (
          <input
            value={freeSubject}
            onChange={(e) => setFreeSubject(e.target.value)}
            placeholder="Free focus subject (e.g. Chemistry Past Questions)"
            className="w-full rounded-xl border bg-background px-3 py-2 text-xs font-semibold outline-none focus:border-brand"
          />
        )}

        {/* Circular SVG Ring Timer */}
        <div className="flex flex-col items-center py-2">
          <div className="relative flex h-36 w-36 items-center justify-center">
            <svg className="h-full w-full -rotate-90" viewBox="0 0 132 132">
              <circle
                cx="66"
                cy="66"
                r={radius}
                fill="none"
                stroke="currentColor"
                strokeWidth="8"
                className="text-muted/60"
              />
              <circle
                cx="66"
                cy="66"
                r={radius}
                fill="none"
                stroke="currentColor"
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className={`transition-all duration-500 ${
                  phase === "break" ? "text-emerald-500" : "text-brand"
                }`}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-mono text-2xl font-extrabold tracking-tight">
                {mm}:{ss}
              </span>
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                {phase === "break" ? "Break" : running ? "Focusing" : "Ready"}
              </span>
            </div>
          </div>

          {/* Presets */}
          <div className="mt-3 flex flex-wrap justify-center gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => applyPreset(p.focus, p.brk)}
                className={`rounded-lg border px-2.5 py-1 text-[10.5px] font-bold transition ${
                  focusMins === p.focus && phase === "focus"
                    ? "border-brand bg-brand/15 text-brand"
                    : "bg-background text-muted-foreground hover:border-brand/40"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Controls */}
          <div className="mt-3.5 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setRunning((r) => !r)}
              className="ai-gradient-bg inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-extrabold text-white shadow-sm"
            >
              {running ? (
                <>
                  <Pause className="h-3.5 w-3.5" /> Pause
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 fill-current" />{" "}
                  {elapsedFocusSec > 0 ? "Resume" : "Start Focus"}
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setRunning(false);
                setPhase("focus");
                setSecondsLeft(focusMins * 60);
                setElapsedFocusSec(0);
              }}
              className="inline-flex items-center gap-1 rounded-xl border bg-background px-3 py-2 text-xs font-bold text-muted-foreground hover:text-foreground"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </button>
          </div>
        </div>

        {/* Takeaway Note & Verified Complete Button */}
        <div className="space-y-2 border-t pt-3">
          <input
            value={sessionNote}
            onChange={(e) => setSessionNote(e.target.value)}
            placeholder="Quick takeaway or formula learned (optional)..."
            className="w-full rounded-xl border bg-background px-3 py-2 text-xs outline-none focus:border-brand"
          />
          <button
            type="button"
            disabled={logging}
            onClick={() => void handleLogComplete()}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 py-2 text-xs font-extrabold text-emerald-700 transition hover:bg-emerald-600 hover:text-white dark:text-emerald-300 disabled:opacity-50"
          >
            {logging ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5" />
            )}
            {activeTarget ? "Complete Task & Log Study Time" : "Log Completed Focus Session"}
          </button>

          {loggedBanner && (
            <p className="flex items-center gap-1.5 rounded-xl bg-emerald-500/15 px-3 py-2 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              <span>{loggedBanner}</span>
            </p>
          )}
        </div>
      </div>

      {/* This Week's Consistency Strip (Mon-Sun) */}
      <div className="rounded-2xl border bg-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 font-heading text-xs font-extrabold">
            <Flame className="h-3.5 w-3.5 text-orange-500" /> This Week&apos;s Consistency
          </span>
          <span className="text-[11px] font-bold text-brand">
            {weekHours > 0 ? `${weekHours}h ${weekRemMins}m` : `${weekRemMins}m`} logged
          </span>
        </div>
        <div className="grid grid-cols-7 gap-1.5 text-center">
          {weekDots.map((dot) => {
            const level =
              dot.minutes >= 45
                ? "bg-emerald-500 text-white border-emerald-500"
                : dot.minutes > 0
                  ? "bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border-emerald-500/40"
                  : "bg-muted/50 text-muted-foreground border-transparent";
            return (
              <div
                key={dot.dateKey}
                title={`${dot.dateKey}: ${dot.minutes} mins (${dot.completedCount} sessions)`}
                className={`flex flex-col items-center rounded-xl border py-2 ${
                  dot.isToday ? "ring-2 ring-brand/40" : ""
                } ${level}`}
              >
                <span className="text-[10px] font-extrabold">{dot.dayLabel}</span>
                <span className="mt-0.5 text-[9.5px] font-bold">
                  {dot.minutes > 0 ? `${dot.minutes}m` : "·"}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function taskToFocusTarget(t: WebStudyTask): FocusTargetItem {
  return {
    taskId: t.id,
    goalId: t.goalId,
    title: t.title,
    subject: t.subject,
    durationMinutes: t.durationMinutes,
    activityType: t.activityType,
  };
}
