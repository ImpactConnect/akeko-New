"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  CalendarClock,
  Check,
  Flame,
  Loader2,
  Layers,
  Target,
  X,
} from "lucide-react";
import type { StudyPlannerTrackProfile } from "@/config/experience-tracks";
import type { StudentSyllabusInstance } from "@/services/syllabus-tutor-web-service";
import {
  callGenerateAdaptiveStudySchedule,
  toLocalDateKey,
} from "@/services/learning-web-service";

interface SmartGoalWizardModalProps {
  open: boolean;
  onClose: () => void;
  track: StudyPlannerTrackProfile;
  levelLabel: string;
  suggestedSubjects: string[];
  syllabuses: StudentSyllabusInstance[];
  defaultDailyMins: number;
  onCreated: (summary: string) => Promise<void> | void;
}

const DAY_CHIPS = [
  { id: 1, label: "Mon" },
  { id: 2, label: "Tue" },
  { id: 3, label: "Wed" },
  { id: 4, label: "Thu" },
  { id: 5, label: "Fri" },
  { id: 6, label: "Sat" },
  { id: 0, label: "Sun" },
];

const TIME_SLOTS = [
  { label: "Early Bird (6:30 AM)", value: "06:30" },
  { label: "After School (4:30 PM)", value: "16:30" },
  { label: "Evening (7:30 PM)", value: "19:30" },
  { label: "Night Owl (9:30 PM)", value: "21:30" },
];

function defaultFutureDateIso(daysAhead = 30): string {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return toLocalDateKey(d);
}

export function SmartGoalWizardModal({
  open,
  onClose,
  track,
  levelLabel,
  suggestedSubjects,
  syllabuses,
  defaultDailyMins,
  onCreated,
}: SmartGoalWizardModalProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [goalType, setGoalType] = useState(track.defaultGoalType);
  const [title, setTitle] = useState("");
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([]);
  const [customSubjectInput, setCustomSubjectInput] = useState("");
  const [syllabusId, setSyllabusId] = useState<string>("");
  const [topicsInput, setTopicsInput] = useState("");
  const [deadline, setDeadline] = useState(() => defaultFutureDateIso(30));

  const [preferredDays, setPreferredDays] = useState<number[]>([1, 2, 3, 4, 5, 6]);
  const [preferredTime, setPreferredTime] = useState("16:30");
  const [dailyMinutes, setDailyMinutes] = useState(
    Math.max(20, Math.min(120, defaultDailyMins || track.defaultFocusMinutes))
  );
  const [crunchMode, setCrunchMode] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setError(null);
    setGoalType(track.defaultGoalType);
    setDeadline(defaultFutureDateIso(30));
    setSelectedSubjects(suggestedSubjects.slice(0, 2));
    setDailyMinutes(Math.max(20, Math.min(120, defaultDailyMins || track.defaultFocusMinutes)));
    setCrunchMode(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const daysUntil = Math.max(
    1,
    Math.ceil((new Date(`${deadline}T23:59:59`).getTime() - Date.now()) / 86400000)
  );
  const suggestCrunch = daysUntil <= 14;

  const allChosenSubjects = Array.from(
    new Set(
      [
        ...selectedSubjects,
        ...customSubjectInput
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      ].filter(Boolean)
    )
  );

  const toggleSubject = (sub: string) => {
    setSelectedSubjects((prev) =>
      prev.includes(sub) ? prev.filter((s) => s !== sub) : [...prev, sub]
    );
  };

  const toggleDay = (d: number) => {
    setPreferredDays((prev) => {
      if (prev.includes(d)) {
        return prev.length > 1 ? prev.filter((x) => x !== d) : prev;
      }
      return [...prev, d];
    });
  };

  const handleSubmit = async () => {
    const cleanTitle =
      title.trim() ||
      `${goalType}: ${allChosenSubjects.slice(0, 2).join(" & ") || "Study Plan"}`;
    const subjectsList =
      allChosenSubjects.length > 0 ? allChosenSubjects : [suggestedSubjects[0] || "General Study"];

    setSubmitting(true);
    setError(null);
    try {
      const res = await callGenerateAdaptiveStudySchedule({
        title: cleanTitle,
        examType: goalType,
        subject: subjectsList[0],
        subjects: subjectsList,
        level: levelLabel,
        deadline,
        dailyMinutes,
        preferredDays,
        preferredTime,
        syllabusId: syllabusId || null,
        topics: topicsInput
          .split(/[,;\n]+/)
          .map((t) => t.trim())
          .filter(Boolean),
        crunchMode: crunchMode || suggestCrunch,
      });
      await onCreated(
        `Created "${cleanTitle}" with ${res.tasksCreated} auto-scheduled study sessions${
          res.crunchMode ? " (Crunch Mode active)" : ""
        }!`
      );
      setTitle("");
      setCustomSubjectInput("");
      setTopicsInput("");
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not generate adaptive study schedule."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand/15 text-brand">
              <Target className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-heading text-sm font-extrabold">
                Create Smart Study Goal &amp; Timetable
              </h3>
              <p className="text-xs text-muted-foreground">
                Step {step} of 2 · Auto-builds dated sessions from your syllabus &amp; CBT gaps.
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
          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 font-semibold text-rose-700 dark:text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {step === 1 ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="font-bold">Goal / Exam Category *</label>
                  <select
                    value={goalType}
                    onChange={(e) => setGoalType(e.target.value)}
                    className="mt-1 w-full rounded-xl border bg-background px-3 py-2 font-bold focus:outline-none focus:border-brand"
                  >
                    {track.goalTypeOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold">Target Deadline *</label>
                  <input
                    type="date"
                    min={toLocalDateKey(new Date())}
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                    className="mt-1 w-full rounded-xl border bg-background px-3 py-2 font-semibold focus:outline-none focus:border-brand"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold">Goal Name *</label>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={track.goalTitlePlaceholder}
                  className="mt-1 w-full rounded-xl border bg-background px-3 py-2 focus:outline-none focus:border-brand"
                />
              </div>

              <div>
                <label className="font-bold">{track.subjectLabel}s to Schedule *</label>
                {suggestedSubjects.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {suggestedSubjects.slice(0, 10).map((s) => {
                      const active = selectedSubjects.includes(s);
                      return (
                        <button
                          key={s}
                          type="button"
                          onClick={() => toggleSubject(s)}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                            active
                              ? "border-brand bg-brand/15 text-brand"
                              : "bg-background text-muted-foreground hover:border-brand/40"
                          }`}
                        >
                          {active && <Check className="h-3 w-3" />}
                          {s}
                        </button>
                      );
                    })}
                  </div>
                )}
                <input
                  value={customSubjectInput}
                  onChange={(e) => setCustomSubjectInput(e.target.value)}
                  placeholder={`Add other ${track.subjectLabel.toLowerCase()}s (comma-separated)...`}
                  className="mt-2 w-full rounded-xl border bg-background px-3 py-2 focus:outline-none focus:border-brand"
                />
              </div>

              {syllabuses.length > 0 && (
                <div>
                  <label className="font-bold">Link Active Syllabus (Optional)</label>
                  <select
                    value={syllabusId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setSyllabusId(id);
                      const found = syllabuses.find((s) => s.id === id);
                      if (found && !selectedSubjects.includes(found.subject)) {
                        setSelectedSubjects((prev) => [found.subject, ...prev]);
                      }
                    }}
                    className="mt-1 w-full rounded-xl border bg-background px-3 py-2 font-semibold focus:outline-none focus:border-brand"
                  >
                    <option value="">No specific syllabus (auto-plan from subjects &amp; CBT gaps)</option>
                    {syllabuses.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.subject} — {s.term || s.examType} ({s.masteredTopics}/{s.totalTopics}{" "}
                        mastered)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="font-bold">Specific Priority Topics (Optional)</label>
                <input
                  value={topicsInput}
                  onChange={(e) => setTopicsInput(e.target.value)}
                  placeholder="e.g. Calculus, Organic Chemistry, Essay Writing"
                  className="mt-1 w-full rounded-xl border bg-background px-3 py-2 focus:outline-none focus:border-brand"
                />
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="font-bold">Preferred Study Days</label>
                <div className="mt-2 grid grid-cols-4 gap-1.5 sm:grid-cols-7">
                  {DAY_CHIPS.map((d) => {
                    const active = preferredDays.includes(d.id);
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => toggleDay(d.id)}
                        className={`rounded-xl border py-2 text-center font-bold transition ${
                          active
                            ? "border-brand bg-brand text-white"
                            : "bg-background text-muted-foreground"
                        }`}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="font-bold">Preferred Study Time</label>
                <div className="mt-1.5 grid gap-1.5 sm:grid-cols-2">
                  {TIME_SLOTS.map((slot) => (
                    <button
                      key={slot.value}
                      type="button"
                      onClick={() => setPreferredTime(slot.value)}
                      className={`rounded-xl border px-3 py-2 text-left font-bold transition ${
                        preferredTime === slot.value
                          ? "border-brand bg-brand/15 text-brand"
                          : "bg-background text-muted-foreground"
                      }`}
                    >
                      {slot.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="font-bold">Daily Focus Session Length</label>
                <div className="mt-1.5 grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                  {[20, 30, 45, 60, 90].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setDailyMinutes(m)}
                      className={`rounded-xl border py-2 font-bold ${
                        dailyMinutes === m
                          ? "border-brand bg-brand text-white"
                          : "bg-background text-muted-foreground"
                      }`}
                    >
                      {m}m
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-brand/30 bg-brand-light p-3.5 space-y-1.5">
                <label className="flex cursor-pointer items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-extrabold text-brand">
                    <Flame className="h-4 w-4" /> Exam Crunch Mode
                    {suggestCrunch && (
                      <span className="rounded-full bg-brand-light px-2 py-0.5 text-[9.5px]">
                        Recommended ({daysUntil}d left)
                      </span>
                    )}
                  </span>
                  <input
                    type="checkbox"
                    checked={crunchMode || suggestCrunch}
                    onChange={() => setCrunchMode((v) => !v)}
                    className="accent-brand"
                  />
                </label>
                <p className="text-xs text-muted-foreground">
                  Prioritizes High-Yield topics, Past Question CBT drills, and Weakness Fixes over
                  long reading sessions.
                </p>
              </div>

              <div className="rounded-xl border bg-background p-3 text-xs text-muted-foreground space-y-1">
                <p className="inline-flex items-center gap-1.5 font-bold text-foreground">
                  <CalendarClock className="h-3.5 w-3.5 text-brand" /> Schedule Preview
                </p>
                <p>
                  <strong>{allChosenSubjects.join(", ") || "Selected subject"}</strong> ·{" "}
                  {preferredDays.length} days/week × {dailyMinutes}m (~
                  {Math.round((preferredDays.length * dailyMinutes) / 60)} hrs/wk) · Deadline{" "}
                  <strong>{deadline}</strong> ({daysUntil} days away)
                </p>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t px-5 py-3">
          {step === 2 ? (
            <button
              type="button"
              onClick={() => setStep(1)}
              className="rounded-xl border px-4 py-2 text-xs font-bold"
            >
              ← Back
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border px-4 py-2 text-xs font-bold"
            >
              Cancel
            </button>
          )}

          {step === 1 ? (
            <button
              type="button"
              disabled={allChosenSubjects.length === 0 && !title.trim()}
              onClick={() => setStep(2)}
              className="bg-brand hover:bg-brand-dark transition-colors rounded-xl px-5 py-2 text-xs font-extrabold text-white disabled:opacity-40"
            >
              Next: Study Rhythm →
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSubmit()}
              className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-extrabold text-white disabled:opacity-40"
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Layers className="h-3.5 w-3.5" />
              )}
              {submitting ? "Building Schedule..." : "Generate Adaptive Timetable"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
