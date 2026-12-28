"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BellRing,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Play,
  Plus,
  RefreshCw,
  Swords,
} from "lucide-react";
import {
  toLocalDateKey,
  type StudyTaskActivityType,
  type WebStudyGoal,
  type WebStudyTask,
} from "@/services/learning-web-service";
import type { PeerChallengeItem, ScheduledExamItem } from "@/services/exam-web-service";

interface WeeklyTimetableGridProps {
  goals: WebStudyGoal[];
  tasks: WebStudyTask[];
  scheduledExams: ScheduledExamItem[];
  invitedChallenges: PeerChallengeItem[];
  rebalancing: boolean;
  onRebalance: () => void;
  onExportIcs: () => void;
  onStartFocus: (task: WebStudyTask) => void;
  onMoveTaskToDate: (task: WebStudyTask, newDateIso: string) => Promise<void>;
  onAddQuickTask: (payload: {
    goalId: string;
    title: string;
    subject: string;
    activityType: StudyTaskActivityType;
    dateIso: string;
    scheduledTime: string;
    durationMinutes: number;
  }) => Promise<void>;
}

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function WeeklyTimetableGrid({
  goals,
  tasks,
  scheduledExams,
  invitedChallenges,
  rebalancing,
  onRebalance,
  onExportIcs,
  onStartFocus,
  onMoveTaskToDate,
  onAddQuickTask,
}: WeeklyTimetableGridProps) {
  const [weekOffset, setWeekOffset] = useState(0);
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickGoalId, setQuickGoalId] = useState(goals[0]?.id || "");
  const [quickTitle, setQuickTitle] = useState("");
  const [quickType, setQuickType] = useState<StudyTaskActivityType>("topicStudy");
  const [quickDate, setQuickDate] = useState(() => toLocalDateKey(new Date()));
  const [quickTime, setQuickTime] = useState("17:00");
  const [quickMins, setQuickMins] = useState(30);
  const [savingQuick, setSavingQuick] = useState(false);

  const todayKey = toLocalDateKey(new Date());

  const weekDays = useMemo(() => {
    const now = new Date();
    const dow = now.getDay();
    const diffToMon = dow === 0 ? -6 : 1 - dow;
    const mon = new Date(now);
    mon.setDate(now.getDate() + diffToMon + weekOffset * 7);
    mon.setHours(0, 0, 0, 0);

    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(mon.getTime() + i * 86400000);
      return {
        label: DAY_NAMES[i],
        dayNum: d.getDate(),
        monthShort: d.toLocaleDateString("en-NG", { month: "short" }),
        dateKey: toLocalDateKey(d),
        nextDayKey: toLocalDateKey(new Date(d.getTime() + 86400000)),
      };
    });
  }, [weekOffset]);

  const overdueCount = useMemo(
    () =>
      tasks.filter((t) => (t.status === "pending" || t.status === "missed") && t.dateKey < todayKey)
        .length,
    [tasks, todayKey]
  );

  const handleSaveQuick = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosenGoal = goals.find((g) => g.id === quickGoalId) || goals[0];
    if (!chosenGoal || !quickTitle.trim() || savingQuick) return;
    setSavingQuick(true);
    try {
      await onAddQuickTask({
        goalId: chosenGoal.id,
        title: quickTitle.trim(),
        subject: chosenGoal.subject,
        activityType: quickType,
        dateIso: quickDate,
        scheduledTime: quickTime,
        durationMinutes: quickMins,
      });
      setQuickTitle("");
      setQuickOpen(false);
    } finally {
      setSavingQuick(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border bg-card px-4 py-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setWeekOffset((w) => w - 1)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border bg-background hover:border-brand sm:h-9 sm:w-9"
            aria-label="Previous week"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="font-heading text-xs font-extrabold sm:text-sm">
            {weekDays[0].monthShort} {weekDays[0].dayNum} – {weekDays[6].monthShort}{" "}
            {weekDays[6].dayNum}
          </span>
          <button
            type="button"
            onClick={() => setWeekOffset((w) => w + 1)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border bg-background hover:border-brand sm:h-9 sm:w-9"
            aria-label="Next week"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          {weekOffset !== 0 && (
            <button
              type="button"
              onClick={() => setWeekOffset(0)}
              className="rounded-lg bg-brand/10 px-2.5 py-1 text-xs font-bold text-brand"
            >
              Today
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {overdueCount > 0 && (
            <button
              type="button"
              disabled={rebalancing}
              onClick={onRebalance}
              className="inline-flex items-center gap-1.5 rounded-xl border border-brand/40 bg-brand-light px-3 py-1.5 text-xs font-extrabold text-brand hover:bg-brand hover:text-white"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${rebalancing ? "animate-spin" : ""}`} />
              Rebalance {overdueCount} Overdue
            </button>
          )}
          {goals.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setQuickGoalId(goals[0].id);
                setQuickOpen((v) => !v);
              }}
              className="inline-flex items-center gap-1 rounded-xl border bg-background px-3 py-1.5 text-xs font-bold hover:border-brand"
            >
              <Plus className="h-3.5 w-3.5" /> Add Block
            </button>
          )}
          <button
            type="button"
            onClick={onExportIcs}
            className="inline-flex items-center gap-1 rounded-xl border bg-background px-3 py-1.5 text-xs font-bold hover:border-brand"
          >
            <CalendarPlus className="h-3.5 w-3.5 text-brand" /> Sync Calendar (.ics)
          </button>
        </div>
      </div>

      {/* Add Quick Study Block Inline Form */}
      {quickOpen && goals.length > 0 && (
        <form
          onSubmit={handleSaveQuick}
          className="grid gap-2.5 rounded-2xl border border-brand/30 bg-card p-4 text-xs sm:grid-cols-6"
        >
          <select
            value={quickGoalId}
            onChange={(e) => setQuickGoalId(e.target.value)}
            className="rounded-xl border bg-background px-2.5 py-2 font-bold sm:col-span-2"
          >
            {goals.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title} ({g.subject})
              </option>
            ))}
          </select>
          <input
            required
            value={quickTitle}
            onChange={(e) => setQuickTitle(e.target.value)}
            placeholder="Study block title (e.g. Waves Past Qs)"
            className="rounded-xl border bg-background px-3 py-2 sm:col-span-2"
          />
          <select
            value={quickType}
            onChange={(e) => setQuickType(e.target.value as StudyTaskActivityType)}
            className="rounded-xl border bg-background px-2.5 py-2 font-semibold"
          >
            <option value="topicStudy">Topic Study</option>
            <option value="pastQuestions">Past Questions</option>
            <option value="weaknessFocus">Weakness Drill</option>
            <option value="notePractice">Note Revision</option>
          </select>
          <div className="flex gap-1.5">
            <input
              type="date"
              value={quickDate}
              onChange={(e) => setQuickDate(e.target.value)}
              className="w-full rounded-xl border bg-background px-2 py-2"
            />
          </div>
          <div className="flex items-center gap-2 sm:col-span-6 justify-end">
            <input
              type="time"
              value={quickTime}
              onChange={(e) => setQuickTime(e.target.value)}
              className="rounded-xl border bg-background px-2.5 py-1.5"
            />
            <select
              value={quickMins}
              onChange={(e) => setQuickMins(Number(e.target.value))}
              className="rounded-xl border bg-background px-2.5 py-1.5 font-semibold"
            >
              {[15, 20, 30, 45, 60].map((m) => (
                <option key={m} value={m}>
                  {m} mins
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={savingQuick}
              className="bg-brand hover:bg-brand-dark transition-colors rounded-xl px-4 py-1.5 font-extrabold text-white"
            >
              {savingQuick ? "Adding..." : "Save to Timetable"}
            </button>
          </div>
        </form>
      )}

      {/* 7-Day Columns */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-7">
        {weekDays.map((day) => {
          const dayTasks = tasks.filter((t) => t.dateKey === day.dateKey);
          const dayExams = scheduledExams.filter(
            (ex) => ex.availableUntilMs > 0 && toLocalDateKey(new Date(ex.availableUntilMs)) === day.dateKey
          );
          const dayChallenges = invitedChallenges.filter(
            (ch) => ch.availableUntilMs > 0 && toLocalDateKey(new Date(ch.availableUntilMs)) === day.dateKey
          );
          const isToday = day.dateKey === todayKey;

          return (
            <div
              key={day.dateKey}
              className={`flex min-h-[210px] flex-col rounded-2xl border p-3 space-y-2 ${
                isToday ? "border-brand bg-brand/5" : "bg-card"
              }`}
            >
              <div className="flex items-center justify-between border-b pb-1.5">
                <span className="text-xs font-extrabold uppercase text-muted-foreground">
                  {day.label}
                </span>
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-extrabold ${
                    isToday ? "bg-brand text-white" : "text-foreground"
                  }`}
                >
                  {day.dayNum}
                </span>
              </div>

              <div className="flex-1 space-y-1.5">
                {/* Pinned Scheduled Exams */}
                {dayExams.map((ex) => (
                  <Link
                    key={ex.id}
                    href={`/exam-prep?scheduledExamId=${encodeURIComponent(ex.id)}`}
                    className="block rounded-xl border border-brand/40 bg-brand-light p-2 text-xs transition hover:border-brand"
                  >
                    <p className="inline-flex items-center gap-1 font-extrabold text-brand">
                      <BellRing className="h-3 w-3" /> Exam Due
                    </p>
                    <p className="mt-0.5 line-clamp-2 font-bold text-foreground">{ex.title}</p>
                  </Link>
                ))}

                {/* Pinned Class Challenges */}
                {dayChallenges.map((ch) => (
                  <Link
                    key={ch.code}
                    href={`/exam-prep?challenge=${encodeURIComponent(ch.code)}`}
                    className="block rounded-xl border border-indigo-500/40 bg-indigo-500/10 p-2 text-xs transition hover:border-indigo-500"
                  >
                    <p className="inline-flex items-center gap-1 font-extrabold text-indigo-600 dark:text-indigo-300">
                      <Swords className="h-3 w-3" /> Challenge
                    </p>
                    <p className="mt-0.5 line-clamp-2 font-bold text-foreground">{ch.title}</p>
                  </Link>
                ))}

                {/* Study Blocks */}
                {dayTasks.map((t) => {
                  const done = t.status === "completed";
                  return (
                    <div
                      key={t.id}
                      className={`rounded-xl border p-2 text-xs space-y-1.5 ${
                        done
                          ? "border-emerald-500/30 bg-emerald-500/10 opacity-75"
                          : "bg-background"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1">
                        <p
                          className={`line-clamp-2 font-bold leading-snug ${
                            done ? "line-through text-muted-foreground" : "text-foreground"
                          }`}
                        >
                          {t.title}
                        </p>
                        {done && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />}
                      </div>
                      <p className="inline-flex items-center gap-1 text-[9.5px] text-muted-foreground">
                        <Clock className="h-2.5 w-2.5" /> {t.scheduledTime} · {t.durationMinutes}m
                      </p>
                      {!done && (
                        <div className="flex items-center justify-between gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => onStartFocus(t)}
                            className="inline-flex min-h-[32px] items-center gap-1 rounded-md bg-brand/15 px-2.5 py-1 text-[11px] font-extrabold text-brand hover:bg-brand hover:text-white lg:min-h-[28px] lg:px-1.5 lg:text-[10px]"
                          >
                            <Play className="h-2.5 w-2.5 fill-current" /> Focus
                          </button>
                          <button
                            type="button"
                            onClick={() => void onMoveTaskToDate(t, day.nextDayKey)}
                            title="Move to next day"
                            className="inline-flex min-h-[32px] items-center gap-0.5 rounded-md bg-muted px-2.5 py-1 text-[11px] font-bold text-muted-foreground hover:text-foreground lg:min-h-[28px] lg:px-1.5 lg:text-[10px]"
                          >
                            +1d <ArrowRight className="h-2.5 w-2.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}

                {dayTasks.length === 0 && dayExams.length === 0 && dayChallenges.length === 0 && (
                  <p className="py-6 text-center text-xs text-muted-foreground/60">Open day</p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
