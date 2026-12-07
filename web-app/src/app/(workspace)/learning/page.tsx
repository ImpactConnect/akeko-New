"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  BellRing,
  BookOpen,
  BookOpenCheck,
  Bot,
  Building2,
  Calendar,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Flame,
  GraduationCap,
  Loader2,
  PauseCircle,
  Play,
  PlayCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Swords,
  Target,
  Trash2,
  Users,
} from "lucide-react";
import { useAuth } from "@/components/providers/app-providers";
import {
  getStudyPlannerTrack,
  normalizeEducationLevel,
} from "@/config/experience-tracks";
import {
  addQuickStudyTask,
  callActivateExamCrunchMode,
  callGetStudyGoalsCoachInsight,
  callRebalanceOverdueStudyTasks,
  completeStudyPlannerTask,
  deleteStudyGoal,
  downloadRecurringScheduleIcs,
  fetchStudyPlannerBundle,
  logStandaloneFocusSession,
  rescheduleStudyTask,
  toLocalDateKey,
  updateStudyGoalMeta,
  updateUserDailyGoalMins,
  type StudyPlannerBundle,
  type WebStudyGoal,
  type WebStudyTask,
} from "@/services/learning-web-service";
import {
  FocusTimerStudio,
  taskToFocusTarget,
  type FocusTargetItem,
} from "@/components/learning/focus-timer-studio";
import { SmartGoalWizardModal } from "@/components/learning/smart-goal-wizard-modal";
import { WeeklyTimetableGrid } from "@/components/learning/weekly-timetable-grid";
import { WeeklyReflectionDrawer } from "@/components/learning/weekly-reflection-drawer";

type PlannerTab = "today" | "timetable" | "goals";

export default function LearningGoalsPage() {
  const { firebaseUser, profile, loading: authLoading } = useAuth();
  const track = useMemo(() => getStudyPlannerTrack(profile), [profile]);
  const isUndergrad =
    profile?.educationLevel && normalizeEducationLevel(profile.educationLevel) === "Undergraduate";
  const isGrad =
    profile?.educationLevel && normalizeEducationLevel(profile.educationLevel) === "Graduate";

  const [bundle, setBundle] = useState<StudyPlannerBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<PlannerTab>("today");
  const [wizardOpen, setWizardOpen] = useState(false);
  const [reflectionOpen, setReflectionOpen] = useState(false);
  const [activeFocus, setActiveFocus] = useState<FocusTargetItem | null>(null);

  const [coachInsight, setCoachInsight] = useState<string | null>(null);
  const [loadingCoach, setLoadingCoach] = useState(false);
  const [rebalancing, setRebalancing] = useState(false);
  const [busyGoalId, setBusyGoalId] = useState<string | null>(null);
  const [dailyGoalMins, setDailyGoalMins] = useState<number>(45);
  const [editingDailyGoal, setEditingDailyGoal] = useState(false);

  useEffect(() => {
    if (profile?.dailyStudyGoalMins) {
      setDailyGoalMins(profile.dailyStudyGoalMins);
    } else {
      setDailyGoalMins(track.defaultFocusMinutes >= 45 ? 60 : 45);
    }
  }, [profile?.dailyStudyGoalMins, track.defaultFocusMinutes]);

  const studentLevelLabel = useMemo(() => {
    if (!profile) return "Secondary";
    if (profile.educationLevel === "Secondary") {
      return `${profile.currentClass || "SS3"}${
        profile.academicStream ? ` (${profile.academicStream})` : ""
      }`;
    }
    if (profile.educationLevel === "Undergraduate") {
      return `${profile.currentLevel || "Undergraduate"} · ${profile.discipline || "University"}`;
    }
    return `Graduate · ${profile.discipline || "Professional"}`;
  }, [profile]);

  const loadPlanner = useCallback(async () => {
    if (!firebaseUser) {
      setBundle(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await fetchStudyPlannerBundle(firebaseUser.uid, Boolean(isUndergrad));
      setBundle(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your Study Planner.");
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, isUndergrad]);

  useEffect(() => {
    void loadPlanner();
  }, [loadPlanner]);

  // Load AI Study Accountability Coach insight after bundle mounts
  useEffect(() => {
    if (!firebaseUser || !bundle) return;
    let active = true;
    setLoadingCoach(true);
    callGetStudyGoalsCoachInsight()
      .then((res) => {
        if (active && res.insight) setCoachInsight(res.insight);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingCoach(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser?.uid, bundle?.goals.length, bundle?.todayMinutesLogged]);

  const todayKey = toLocalDateKey(new Date());

  const suggestedSubjects = useMemo(() => {
    const raw: string[] = [];
    if (isUndergrad) {
      (bundle?.cgpaPriorityCourses || []).forEach((c) => raw.push(c.code));
      (profile?.currentCourses || []).forEach((c) => raw.push(c));
    } else if (isGrad) {
      if (profile?.specialization) raw.push(profile.specialization);
      (profile?.skills || []).forEach((s) => raw.push(s));
      if (profile?.discipline) raw.push(profile.discipline);
    } else {
      (profile?.currentSubjects || []).forEach((s) => raw.push(s));
    }
    (bundle?.syllabuses || []).forEach((s) => raw.push(s.subject));
    return Array.from(new Set(raw.map((x) => x.trim()).filter(Boolean)));
  }, [isUndergrad, isGrad, bundle?.cgpaPriorityCourses, bundle?.syllabuses, profile]);

  const derived = useMemo(() => {
    const goals = bundle?.goals || [];
    const tasks = bundle?.tasks || [];
    const activeGoals = goals.filter((g) => g.status === "active");
    const todayTasks = tasks.filter((t) => t.dateKey === todayKey);
    const overdueTasks = tasks.filter(
      (t) => (t.status === "pending" || t.status === "missed") && t.dateKey < todayKey
    );
    const weekKeys = new Set((bundle?.weekDots || []).map((d) => d.dateKey));
    const weekTasks = tasks.filter((t) => weekKeys.has(t.dateKey));
    const weekCompleted = weekTasks.filter((t) => t.status === "completed").length;

    const upcomingPending = tasks.filter(
      (t) => t.status === "pending" && t.dateKey >= todayKey
    );
    const nextTask = upcomingPending[0] || null;

    // Nearest deadline across active goals
    const nowMs = Date.now();
    const upcomingGoal = activeGoals
      .filter((g) => g.deadlineMs > nowMs)
      .sort((a, b) => a.deadlineMs - b.deadlineMs)[0] || null;
    const daysToNearestGoal = upcomingGoal
      ? Math.max(1, Math.ceil((upcomingGoal.deadlineMs - nowMs) / 86400000))
      : null;

    // Pinned active scheduled exams & invited challenges not yet completed
    const uid = firebaseUser?.uid || "";
    const pinnedExams = (bundle?.scheduledExams || []).filter((ex) => {
      const done = Boolean(ex.submissions[uid]);
      const expired = ex.availableUntilMs > 0 && ex.availableUntilMs < nowMs;
      return !done && !expired;
    });
    const pinnedChallenges = (bundle?.invitedChallenges || []).filter((ch) => {
      if (ch.status !== "active") return false;
      const done = ch.entries.some((e) => e.uid === uid);
      const expired = ch.availableUntilMs > 0 && ch.availableUntilMs < nowMs;
      return !done && !expired;
    });

    const unresolvedMistakes = (bundle?.mistakeVault || []).filter(
      (m) => m.status !== "conquered"
    );

    // Find next ready unmastered topic across verified syllabuses
    let nextSyllabusTopic: {
      syllabusId: string;
      subject: string;
      topicTitle: string;
      isHighYield: boolean;
    } | null = null;
    for (const s of bundle?.syllabuses || []) {
      for (const m of s.modules) {
        const ready = m.topics.find((t) => !t.completed && t.status !== "mastered");
        if (ready) {
          nextSyllabusTopic = {
            syllabusId: s.id,
            subject: s.subject,
            topicTitle: ready.title,
            isHighYield: Boolean(ready.isHighYield),
          };
          break;
        }
      }
      if (nextSyllabusTopic) break;
    }

    return {
      activeGoals,
      todayTasks,
      overdueTasks,
      weekTasks,
      weekCompleted,
      nextTask,
      upcomingGoal,
      daysToNearestGoal,
      pinnedExams,
      pinnedChallenges,
      unresolvedMistakes,
      nextSyllabusTopic,
    };
  }, [bundle, todayKey, firebaseUser?.uid]);

  const handleCompleteFocusOrTask = async (payload: {
    target: FocusTargetItem | null;
    elapsedMinutes: number;
    sessionNote: string;
    freeSubject: string;
  }) => {
    if (!firebaseUser) return;
    if (payload.target?.goalId && payload.target?.taskId) {
      await completeStudyPlannerTask({
        uid: firebaseUser.uid,
        goalId: payload.target.goalId,
        taskId: payload.target.taskId,
        subject: payload.target.subject,
        title: payload.target.title,
        durationMinutes: payload.elapsedMinutes,
        activityType: payload.target.activityType,
        sessionNote: payload.sessionNote,
      });
    } else {
      await logStandaloneFocusSession({
        uid: firebaseUser.uid,
        subject: payload.target?.subject || payload.freeSubject,
        title: payload.target?.title || `${payload.freeSubject} Focus Session`,
        durationMinutes: payload.elapsedMinutes,
        taskType: payload.target?.activityType || "topicStudy",
        sessionNote: payload.sessionNote,
      });
    }
    await loadPlanner();
  };

  const handleQuickCompleteTask = async (t: WebStudyTask) => {
    if (!firebaseUser || t.status === "completed") return;
    await completeStudyPlannerTask({
      uid: firebaseUser.uid,
      goalId: t.goalId,
      taskId: t.id,
      subject: t.subject,
      title: t.title,
      durationMinutes: t.durationMinutes,
      activityType: t.activityType,
    });
    setNotice(`Completed "${t.title}" (+${t.durationMinutes}m logged to Streak & Heatmap)!`);
    await loadPlanner();
  };

  const handleRebalance = async () => {
    if (rebalancing) return;
    setRebalancing(true);
    setNotice(null);
    try {
      const res = await callRebalanceOverdueStudyTasks();
      setNotice(res.summary);
      await loadPlanner();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not rebalance overdue tasks.");
    } finally {
      setRebalancing(false);
    }
  };

  const handleToggleCrunch = async (goal: WebStudyGoal) => {
    setBusyGoalId(goal.id);
    setNotice(null);
    try {
      const res = await callActivateExamCrunchMode(goal.id, !goal.crunchMode);
      setNotice(
        res.crunchMode
          ? `Crunch Mode enabled for "${goal.title}" — ${res.upgradedTasks} upcoming sessions upgraded to High-Yield Drills!`
          : `Crunch Mode turned off for "${goal.title}".`
      );
      await loadPlanner();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not toggle Crunch Mode.");
    } finally {
      setBusyGoalId(null);
    }
  };

  const handleTogglePauseGoal = async (goal: WebStudyGoal) => {
    setBusyGoalId(goal.id);
    try {
      const nextStatus = goal.status === "paused" ? "active" : "paused";
      await updateStudyGoalMeta(goal.id, { status: nextStatus });
      setNotice(
        nextStatus === "paused" ? `Paused "${goal.title}".` : `Resumed "${goal.title}".`
      );
      await loadPlanner();
    } finally {
      setBusyGoalId(null);
    }
  };

  const handleDeleteGoal = async (goal: WebStudyGoal) => {
    setBusyGoalId(goal.id);
    try {
      await deleteStudyGoal(goal.id);
      setNotice(`Removed study goal "${goal.title}".`);
      await loadPlanner();
    } finally {
      setBusyGoalId(null);
    }
  };

  const handleSaveDailyGoal = async (mins: number) => {
    setDailyGoalMins(mins);
    setEditingDailyGoal(false);
    if (firebaseUser) {
      await updateUserDailyGoalMins(firebaseUser.uid, mins).catch(() => {});
    }
  };

  const firstName = (profile?.fullName || "Scholar").split(" ")[0];
  const todayMins = bundle?.todayMinutesLogged || 0;
  const dailyPct = Math.min(100, Math.round((todayMins / Math.max(15, dailyGoalMins)) * 100));
  const weekPct =
    derived.weekTasks.length > 0
      ? Math.round((derived.weekCompleted / derived.weekTasks.length) * 100)
      : 0;

  if (!authLoading && !firebaseUser) {
    return (
      <div className="mx-auto max-w-2xl rounded-3xl border bg-card p-10 text-center space-y-3">
        <BookOpenCheck className="mx-auto h-10 w-10 text-brand" />
        <h1 className="font-heading text-xl font-extrabold">Sign in to Your Smart Study Planner</h1>
        <p className="text-xs text-muted-foreground">
          Build adaptive timetables, focus with Pomodoro timers, auto-sync Exam Weaknesses &amp;
          School Deadlines, and track your study streak across Web &amp; Mobile.
        </p>
        <Link
          href="/sign-in"
          className="ai-gradient-bg inline-flex rounded-xl px-5 py-2.5 text-xs font-extrabold text-white"
        >
          Sign In
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {/* HEADER BAR */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-light px-3 py-0.5 text-[11px] font-extrabold text-brand">
              <BookOpenCheck className="h-3.5 w-3.5" /> {track.badge}
            </span>
            {derived.upcomingGoal && derived.daysToNearestGoal !== null && (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                  derived.daysToNearestGoal <= 14
                    ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                <CalendarClock className="h-3 w-3" />
                {derived.daysToNearestGoal}d to {derived.upcomingGoal.title}
              </span>
            )}
          </div>
          <h1 className="mt-1.5 font-heading text-xl font-extrabold sm:text-2xl">
            Study Planner, {firstName}
          </h1>
          <p className="text-xs text-muted-foreground">{track.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {derived.overdueTasks.length > 0 && (
            <button
              type="button"
              disabled={rebalancing}
              onClick={() => void handleRebalance()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs font-extrabold text-amber-700 transition hover:bg-amber-500 hover:text-white dark:text-amber-300"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${rebalancing ? "animate-spin" : ""}`} />
              Rebalance {derived.overdueTasks.length} Overdue
            </button>
          )}
          <button
            type="button"
            onClick={() => setReflectionOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border bg-card px-3.5 py-2 text-xs font-bold hover:border-brand"
          >
            <BarChart3 className="h-3.5 w-3.5 text-cyan-500" /> Weekly Digest
          </button>
          <button
            type="button"
            onClick={() => setWizardOpen(true)}
            className="ai-gradient-bg inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-white shadow-sm"
          >
            <Plus className="h-4 w-4" /> Create Smart Goal
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-[11px] underline">
            Dismiss
          </button>
        </div>
      )}

      {/* TOP 4 MEANINGFUL KPI CARDS */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {/* KPI 1: Daily Study Ring */}
        <div className="flex flex-col justify-between gap-2 rounded-2xl border bg-card p-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-wider text-muted-foreground">
              <Clock className="h-3.5 w-3.5 text-brand" /> Today&apos;s Study Goal
            </span>
            <button
              type="button"
              onClick={() => setEditingDailyGoal((v) => !v)}
              className="text-[10.5px] font-bold text-brand hover:underline"
            >
              {editingDailyGoal ? "Done" : "Edit"}
            </button>
          </div>
          {editingDailyGoal ? (
            <div className="flex flex-wrap gap-1.5 py-1">
              {[30, 45, 60, 90].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => void handleSaveDailyGoal(m)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-bold ${
                    dailyGoalMins === m ? "border-brand bg-brand text-white" : "bg-background"
                  }`}
                >
                  {m}m
                </button>
              ))}
            </div>
          ) : (
            <div className="flex items-baseline gap-1.5">
              <span className="font-heading text-2xl font-extrabold">{todayMins}m</span>
              <span className="text-xs font-semibold text-muted-foreground">
                / {dailyGoalMins}m ({dailyPct}%)
              </span>
            </div>
          )}
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-brand transition-all"
              style={{ width: `${Math.max(dailyPct, todayMins > 0 ? 6 : 0)}%` }}
            />
          </div>
        </div>

        {/* KPI 2: Study Streak & Shield */}
        <div className="flex flex-col justify-between gap-2 rounded-2xl border bg-card p-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-wider text-muted-foreground">
              <Flame className="h-3.5 w-3.5 text-orange-500" /> Study Streak
            </span>
            {bundle?.streakShieldEarned && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-extrabold text-emerald-600 dark:text-emerald-400">
                <ShieldCheck className="h-3 w-3" /> Shield Ready
              </span>
            )}
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-heading text-2xl font-extrabold">
              {bundle?.currentStreak || 0}
            </span>
            <span className="text-xs font-semibold text-muted-foreground">
              day{(bundle?.currentStreak || 0) === 1 ? "" : "s"} in a row
            </span>
          </div>
          <p className="text-[10.5px] text-muted-foreground">
            Best: <strong>{bundle?.bestStreak || 0}d</strong> ·{" "}
            {bundle?.streakShieldEarned
              ? "1 streak freeze active"
              : "Hit 5 days to earn a Streak Shield"}
          </p>
        </div>

        {/* KPI 3: Weekly Plan Progress */}
        <div className="flex flex-col justify-between gap-2 rounded-2xl border bg-card p-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-wider text-muted-foreground">
              <Target className="h-3.5 w-3.5 text-emerald-500" /> This Week&apos;s Plan
            </span>
            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-extrabold text-emerald-600 dark:text-emerald-400">
              {weekPct}%
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-heading text-2xl font-extrabold">{derived.weekCompleted}</span>
            <span className="text-xs font-semibold text-muted-foreground">
              / {derived.weekTasks.length} sessions done
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all"
              style={{ width: `${weekPct}%` }}
            />
          </div>
        </div>

        {/* KPI 4: Next Scheduled Session */}
        <div className="flex flex-col justify-between gap-2 rounded-2xl border border-brand/25 bg-gradient-to-br from-brand/5 via-card to-card p-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-wider text-brand">
              <Sparkles className="h-3.5 w-3.5" /> Up Next
            </span>
            {derived.nextTask && (
              <span className="text-[10px] font-bold text-muted-foreground">
                {derived.nextTask.dateKey === todayKey ? "Today" : derived.nextTask.dateKey} ·{" "}
                {derived.nextTask.scheduledTime}
              </span>
            )}
          </div>
          {derived.nextTask ? (
            <>
              <p className="line-clamp-2 text-xs font-extrabold leading-snug">
                {derived.nextTask.title}
              </p>
              <button
                type="button"
                onClick={() => {
                  setActiveFocus(taskToFocusTarget(derived.nextTask!));
                  setActiveTab("today");
                }}
                className="inline-flex items-center justify-between rounded-xl bg-brand/15 px-3 py-1.5 text-[11px] font-extrabold text-brand transition hover:bg-brand hover:text-white"
              >
                <span>Start {derived.nextTask.durationMinutes}m Focus</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </>
          ) : (
            <>
              <p className="text-xs text-muted-foreground">
                No sessions scheduled yet — build your adaptive timetable in 30 seconds.
              </p>
              <button
                type="button"
                onClick={() => setWizardOpen(true)}
                className="inline-flex items-center justify-between rounded-xl bg-brand/15 px-3 py-1.5 text-[11px] font-extrabold text-brand transition hover:bg-brand hover:text-white"
              >
                <span>Create Smart Goal</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* LIVE AI STUDY ACCOUNTABILITY COACH BANNER */}
      <div className="rounded-2xl border border-brand/30 bg-gradient-to-r from-brand/10 via-card to-purple-500/10 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand text-white">
              <Bot className="h-5 w-5" />
            </div>
            <div className="min-w-0 space-y-1">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-brand">
                Akeko+ AI Study Accountability Coach
              </p>
              {loadingCoach ? (
                <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Reviewing your goals, CBT gaps
                  &amp; weekly rhythm...
                </p>
              ) : (
                <p className="whitespace-pre-line text-xs leading-relaxed text-foreground">
                  {coachInsight ||
                    "Set a Smart Study Goal with your preferred days and time — I will keep your timetable balanced around your exam weaknesses and school deadlines."}
                </p>
              )}
            </div>
          </div>

          {bundle && bundle.weaknesses.length > 0 && (
            <Link
              href={`/exam-prep?drillSubject=${encodeURIComponent(
                bundle.weaknesses[0].subject
              )}&drillTopic=${encodeURIComponent(bundle.weaknesses[0].topic)}`}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-amber-500/15 px-3 py-1.5 text-[11px] font-extrabold text-amber-700 hover:bg-amber-500 hover:text-white dark:text-amber-300"
            >
              <Flame className="h-3.5 w-3.5" /> Drill Top Weakness →
            </Link>
          )}
        </div>
      </div>

      {/* VIEW TABS */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2.5">
        <div className="inline-flex rounded-xl border bg-card p-1">
          {(
            [
              {
                id: "today",
                label: `Today & Focus (${derived.todayTasks.length + derived.overdueTasks.length})`,
                icon: Flame,
              },
              { id: "timetable", label: "Weekly Timetable", icon: Calendar },
              {
                id: "goals",
                label: `Goals & Syllabuses (${(bundle?.goals.length || 0) + (bundle?.syllabuses.length || 0)})`,
                icon: Target,
              },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-extrabold transition ${
                  active ? "bg-brand text-white" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() =>
            bundle && downloadRecurringScheduleIcs(bundle.goals, bundle.tasks)
          }
          className="inline-flex items-center gap-1.5 rounded-xl border bg-card px-3 py-1.5 text-xs font-bold hover:border-brand"
        >
          <CalendarPlus className="h-3.5 w-3.5 text-brand" /> Export Schedule (.ics)
        </button>
      </div>

      {loading ? (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="h-80 animate-pulse rounded-2xl bg-muted/60 lg:col-span-7" />
          <div className="h-80 animate-pulse rounded-2xl bg-muted/60 lg:col-span-5" />
        </div>
      ) : (
        <>
          {/* ==================== TAB 1: TODAY'S SMART STUDY QUEUE + FOCUS STUDIO ==================== */}
          {activeTab === "today" && bundle && (
            <div className="grid gap-5 lg:grid-cols-12 lg:items-start">
              {/* LEFT (7 cols): Unified Daily Study Queue */}
              <div className="space-y-4 lg:col-span-7">
                {/* 1A. Pinned Assigned School/Parent Exams & Class Challenges */}
                {(derived.pinnedExams.length > 0 || derived.pinnedChallenges.length > 0) && (
                  <div className="rounded-2xl border border-amber-500/35 bg-amber-500/5 p-4 space-y-2.5">
                    <p className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-700 dark:text-amber-300">
                      <BellRing className="h-4 w-4" /> Pinned Exam &amp; Challenge Deadlines
                    </p>
                    <div className="space-y-2">
                      {derived.pinnedExams.slice(0, 3).map((ex) => (
                        <div
                          key={ex.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-3 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-extrabold">{ex.title}</p>
                            <p className="text-[11px] text-muted-foreground">
                              {ex.sourceLabel} · {ex.subject} · Due{" "}
                              {new Date(ex.availableUntilMs).toLocaleDateString("en-NG", {
                                month: "short",
                                day: "numeric",
                              })}
                            </p>
                          </div>
                          <Link
                            href={`/exam-prep?scheduledExamId=${encodeURIComponent(ex.id)}`}
                            className="ai-gradient-bg inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-[11px] font-extrabold text-white"
                          >
                            Launch Exam <ArrowRight className="h-3 w-3" />
                          </Link>
                        </div>
                      ))}
                      {derived.pinnedChallenges.slice(0, 2).map((ch) => (
                        <div
                          key={ch.code}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-3 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="inline-flex items-center gap-1.5 font-extrabold">
                              <Swords className="h-3.5 w-3.5 text-indigo-500" />
                              {ch.title} ({ch.code})
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              {ch.sourceLabel} · {ch.subject} · {ch.durationMinutes}m
                            </p>
                          </div>
                          <Link
                            href={`/exam-prep?challenge=${encodeURIComponent(ch.code)}`}
                            className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-indigo-700"
                          >
                            Accept Challenge <ArrowRight className="h-3 w-3" />
                          </Link>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 1B. Today's Scheduled Study Blocks (+ Overdue) */}
                <div className="rounded-2xl border bg-card p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-heading text-sm font-extrabold">
                        Today&apos;s Scheduled Study Blocks
                      </h2>
                      <p className="text-[11px] text-muted-foreground">
                        Launch straight into Pomodoro Focus, AI Tutor, or Exam Prep — completions
                        sync automatically.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab("timetable")}
                      className="text-xs font-bold text-brand hover:underline"
                    >
                      Full Week →
                    </button>
                  </div>

                  {derived.todayTasks.length === 0 && derived.overdueTasks.length === 0 ? (
                    <div className="rounded-2xl border border-dashed bg-background p-6 text-center space-y-2.5">
                      <Calendar className="mx-auto h-8 w-8 text-muted-foreground" />
                      <p className="text-xs font-bold">No scheduled blocks for today yet</p>
                      <p className="mx-auto max-w-sm text-[11px] text-muted-foreground">
                        Create a Smart Study Goal to auto-fill your week, or pick one of your
                        auto-synced Exam Prep / Syllabus sessions below!
                      </p>
                      <button
                        type="button"
                        onClick={() => setWizardOpen(true)}
                        className="ai-gradient-bg inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-white"
                      >
                        <Plus className="h-3.5 w-3.5" /> Build Adaptive Timetable
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {[...derived.overdueTasks, ...derived.todayTasks].map((task) => {
                        const isOverdue = task.status !== "completed" && task.dateKey < todayKey;
                        const done = task.status === "completed";
                        const primaryTopic = task.topics[0] || task.subject;
                        const tutorHref = `/tutor?openSubject=${encodeURIComponent(
                          task.subject
                        )}&openTopic=${encodeURIComponent(
                          primaryTopic
                        )}&studyTaskId=${encodeURIComponent(task.id)}&goalId=${encodeURIComponent(
                          task.goalId
                        )}`;
                        const cbtHref = `/exam-prep?drillSubject=${encodeURIComponent(
                          task.subject
                        )}&drillTopic=${encodeURIComponent(
                          primaryTopic
                        )}&studyTaskId=${encodeURIComponent(task.id)}&goalId=${encodeURIComponent(
                          task.goalId
                        )}`;

                        return (
                          <div
                            key={task.id}
                            className={`rounded-2xl border p-3.5 text-xs transition ${
                              done
                                ? "border-emerald-500/30 bg-emerald-500/5 opacity-75"
                                : isOverdue
                                  ? "border-amber-500/35 bg-amber-500/5"
                                  : "bg-background hover:border-brand/40"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2.5">
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`font-extrabold ${
                                      done ? "line-through text-muted-foreground" : "text-foreground"
                                    }`}
                                  >
                                    {task.title}
                                  </span>
                                  {isOverdue && (
                                    <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[9.5px] font-extrabold text-amber-700 dark:text-amber-300">
                                      Overdue ({task.dateKey})
                                    </span>
                                  )}
                                  {task.isHighYield && (
                                    <span className="inline-flex items-center gap-0.5 rounded-full bg-orange-500/15 px-2 py-0.5 text-[9.5px] font-bold text-orange-600 dark:text-orange-300">
                                      <Flame className="h-2.5 w-2.5" /> High-Yield
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-muted-foreground">
                                  {task.subject} · {task.goalTitle} · {task.scheduledTime} ·{" "}
                                  {task.durationMinutes} mins
                                </p>
                              </div>

                              {done ? (
                                <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[10.5px] font-extrabold text-emerald-600 dark:text-emerald-400">
                                  <CheckCircle2 className="h-3.5 w-3.5" /> Done
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => void handleQuickCompleteTask(task)}
                                  className="shrink-0 rounded-lg border px-2.5 py-1 text-[10.5px] font-bold text-muted-foreground hover:border-emerald-500 hover:text-emerald-600"
                                >
                                  Mark Done
                                </button>
                              )}
                            </div>

                            {!done && (
                              <div className="mt-3 flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setActiveFocus(taskToFocusTarget(task))}
                                  className="inline-flex items-center gap-1 rounded-lg bg-brand/15 px-2.5 py-1 text-[11px] font-extrabold text-brand hover:bg-brand hover:text-white"
                                >
                                  <Play className="h-3 w-3 fill-current" /> Focus Here
                                </button>
                                <Link
                                  href={tutorHref}
                                  className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/10 px-2.5 py-1 text-[11px] font-bold text-cyan-700 hover:bg-cyan-500 hover:text-white dark:text-cyan-300"
                                >
                                  <Bot className="h-3 w-3" /> Study in AI Tutor
                                </Link>
                                <Link
                                  href={cbtHref}
                                  className="inline-flex items-center gap-1 rounded-lg border bg-card px-2.5 py-1 text-[11px] font-bold hover:border-brand"
                                >
                                  <GraduationCap className="h-3 w-3 text-brand" /> Practice CBT
                                </Link>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* 1C. Auto-Synced Smart Actions (Weaknesses + Mistake Vault + Next Syllabus + CGPA/Career) */}
                <div className="rounded-2xl border bg-card p-5 space-y-3">
                  <div>
                    <h2 className="flex items-center gap-1.5 font-heading text-sm font-extrabold">
                      <Sparkles className="h-4 w-4 text-brand" /> Smart Synced Study Suggestions
                    </h2>
                    <p className="text-[11px] text-muted-foreground">
                      Pulled live from your Exam Prep Weaknesses, Mistake Vault, Syllabuses &amp;
                      Academic Goals.
                    </p>
                  </div>

                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {/* Priority Weaknesses from Exam Prep */}
                    {bundle.weaknesses.slice(0, 2).map((w) => (
                      <div
                        key={w.id}
                        className="flex flex-col justify-between gap-2.5 rounded-xl border border-rose-500/25 bg-rose-500/5 p-3.5 text-xs"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[10px] font-extrabold uppercase text-rose-600 dark:text-rose-400">
                              CBT Weakness Fix · 20m
                            </span>
                            {typeof w.scorePercent === "number" && (
                              <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-extrabold text-rose-600 dark:text-rose-400">
                                {w.scorePercent}%
                              </span>
                            )}
                          </div>
                          <p className="mt-1 font-extrabold">
                            {w.subject}: {w.topic}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setActiveFocus({
                                title: `Weakness Drill: ${w.topic}`,
                                subject: w.subject,
                                durationMinutes: 20,
                                activityType: "weaknessFocus",
                              })
                            }
                            className="rounded-lg bg-brand/15 px-2.5 py-1 text-[10.5px] font-bold text-brand"
                          >
                            Focus 20m
                          </button>
                          <Link
                            href={`/exam-prep?drillSubject=${encodeURIComponent(
                              w.subject
                            )}&drillTopic=${encodeURIComponent(w.topic)}`}
                            className="rounded-lg border bg-card px-2.5 py-1 text-[10.5px] font-bold hover:border-brand"
                          >
                            Drill CBT →
                          </Link>
                          <Link
                            href={`/tutor?openSubject=${encodeURIComponent(
                              w.subject
                            )}&openTopic=${encodeURIComponent(w.topic)}`}
                            className="rounded-lg bg-cyan-500/10 px-2.5 py-1 text-[10.5px] font-bold text-cyan-700 dark:text-cyan-300"
                          >
                            Tutor
                          </Link>
                        </div>
                      </div>
                    ))}

                    {/* Unresolved Mistake Vault Warm-up */}
                    {derived.unresolvedMistakes.length > 0 && (
                      <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5 text-xs">
                        <div>
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase text-amber-700 dark:text-amber-300">
                            <RotateCcw className="h-3 w-3" /> Mistake Vault Warm-Up · 10m
                          </span>
                          <p className="mt-1 font-extrabold">
                            {derived.unresolvedMistakes.length} missed question
                            {derived.unresolvedMistakes.length === 1 ? "" : "s"} waiting to conquer
                          </p>
                        </div>
                        <Link
                          href="/exam-prep"
                          className="inline-flex items-center gap-1 text-[11px] font-extrabold text-amber-700 hover:underline dark:text-amber-300"
                        >
                          Retake Mistake Vault <ArrowRight className="h-3 w-3" />
                        </Link>
                      </div>
                    )}

                    {/* Next Ready Verified Syllabus Topic */}
                    {derived.nextSyllabusTopic && (
                      <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-cyan-500/25 bg-cyan-500/5 p-3.5 text-xs">
                        <div>
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase text-cyan-700 dark:text-cyan-300">
                            <BookOpen className="h-3 w-3" /> Next Syllabus Unit · 30m
                          </span>
                          <p className="mt-1 font-extrabold">
                            {derived.nextSyllabusTopic.subject}:{" "}
                            {derived.nextSyllabusTopic.topicTitle}
                          </p>
                        </div>
                        <Link
                          href={`/tutor?mode=syllabus&openSubject=${encodeURIComponent(
                            derived.nextSyllabusTopic.subject
                          )}&openTopic=${encodeURIComponent(
                            derived.nextSyllabusTopic.topicTitle
                          )}`}
                          className="inline-flex items-center gap-1 text-[11px] font-extrabold text-cyan-700 hover:underline dark:text-cyan-300"
                        >
                          Open in Syllabus Studio <ArrowRight className="h-3 w-3" />
                        </Link>
                      </div>
                    )}

                    {/* Undergraduate CGPA High-Credit Course Priority */}
                    {isUndergrad && bundle.cgpaPriorityCourses.length > 0 && (
                      <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-indigo-500/25 bg-indigo-500/5 p-3.5 text-xs">
                        <div>
                          <span className="text-[10px] font-extrabold uppercase text-indigo-600 dark:text-indigo-300">
                            CGPA High-Weight Courses
                          </span>
                          <p className="mt-1 font-extrabold">
                            {bundle.cgpaPriorityCourses
                              .slice(0, 3)
                              .map((c) => `${c.code} (${c.units} CU)`)
                              .join(" · ")}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setActiveFocus({
                              title: `High-Unit Revision: ${bundle.cgpaPriorityCourses[0].code}`,
                              subject: bundle.cgpaPriorityCourses[0].code,
                              durationMinutes: 45,
                              activityType: "notePractice",
                            })
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-extrabold text-indigo-600 hover:underline dark:text-indigo-300"
                        >
                          Start 45m GPA Protection Block →
                        </button>
                      </div>
                    )}

                    {/* Graduate Career Skill Sprint */}
                    {isGrad && (profile?.specialization || profile?.careerPathChoice) && (
                      <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-purple-500/25 bg-purple-500/5 p-3.5 text-xs">
                        <div>
                          <span className="text-[10px] font-extrabold uppercase text-purple-600 dark:text-purple-300">
                            Career Roadmap Sprint · 30m
                          </span>
                          <p className="mt-1 font-extrabold">
                            {profile.specialization || profile.careerPathChoice}
                          </p>
                        </div>
                        <Link
                          href={`/tutor?openSubject=${encodeURIComponent(
                            profile.specialization || profile.discipline || "Career Skills"
                          )}&openTopic=${encodeURIComponent(
                            profile.skills?.[0] || "Core Portfolio & Interview Prep"
                          )}`}
                          className="inline-flex items-center gap-1 text-[11px] font-extrabold text-purple-600 hover:underline dark:text-purple-300"
                        >
                          Practice with AI Tutor <ArrowRight className="h-3 w-3" />
                        </Link>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* RIGHT (5 cols): Built-in Pomodoro Focus Studio + Consistency */}
              <div className="lg:col-span-5 lg:sticky lg:top-20">
                <FocusTimerStudio
                  activeTarget={activeFocus}
                  defaultMinutes={track.defaultFocusMinutes}
                  weekDots={bundle.weekDots}
                  weekMinutesLogged={bundle.weekMinutesLogged}
                  onCompleteSession={handleCompleteFocusOrTask}
                  onClearTarget={() => setActiveFocus(null)}
                />
              </div>
            </div>
          )}

          {/* ==================== TAB 2: WEEKLY TIMETABLE ==================== */}
          {activeTab === "timetable" && bundle && (
            <WeeklyTimetableGrid
              goals={bundle.goals}
              tasks={bundle.tasks}
              scheduledExams={bundle.scheduledExams}
              invitedChallenges={bundle.invitedChallenges}
              rebalancing={rebalancing}
              onRebalance={() => void handleRebalance()}
              onExportIcs={() => downloadRecurringScheduleIcs(bundle.goals, bundle.tasks)}
              onStartFocus={(t) => {
                setActiveFocus(taskToFocusTarget(t));
                setActiveTab("today");
              }}
              onMoveTaskToDate={async (t, nextDate) => {
                await rescheduleStudyTask(t.goalId, t.id, nextDate);
                setNotice(`Moved "${t.title}" to ${nextDate}.`);
                await loadPlanner();
              }}
              onAddQuickTask={async (p) => {
                if (!firebaseUser) return;
                await addQuickStudyTask({ uid: firebaseUser.uid, ...p });
                setNotice(`Added "${p.title}" to your timetable!`);
                await loadPlanner();
              }}
            />
          )}

          {/* ==================== TAB 3: GOALS & VERIFIED SYLLABUSES ==================== */}
          {activeTab === "goals" && bundle && (
            <div className="grid gap-5 lg:grid-cols-12">
              {/* Left (7 cols): Full Lifecycle Study Goals */}
              <div className="space-y-3 lg:col-span-7">
                <div className="flex items-center justify-between">
                  <h2 className="font-heading text-sm font-extrabold">
                    Your Study Goals ({bundle.goals.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() => setWizardOpen(true)}
                    className="inline-flex items-center gap-1 rounded-xl bg-brand/15 px-3 py-1.5 text-xs font-extrabold text-brand hover:bg-brand hover:text-white"
                  >
                    <Plus className="h-3.5 w-3.5" /> New Goal
                  </button>
                </div>

                {bundle.goals.length === 0 ? (
                  <div className="rounded-2xl border border-dashed bg-card p-8 text-center space-y-2">
                    <Target className="mx-auto h-8 w-8 text-muted-foreground" />
                    <p className="text-xs font-bold">No study goals yet</p>
                    <p className="text-[11px] text-muted-foreground">
                      Click <strong>New Goal</strong> to generate a full task-backed weekly
                      schedule.
                    </p>
                  </div>
                ) : (
                  bundle.goals.map((g) => {
                    const daysLeft = g.deadlineMs
                      ? Math.ceil((g.deadlineMs - Date.now()) / 86400000)
                      : null;
                    const busy = busyGoalId === g.id;

                    return (
                      <div
                        key={g.id}
                        className="rounded-2xl border bg-card p-4 space-y-3 text-xs"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-heading text-sm font-extrabold">{g.title}</span>
                              {g.assignedByInstitutionId && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-bold text-indigo-600 dark:text-indigo-300">
                                  <Building2 className="h-3 w-3" /> School Assigned
                                </span>
                              )}
                              {g.assignedByParentId && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                                  <Users className="h-3 w-3" /> Parent Assigned
                                </span>
                              )}
                              {g.crunchMode && (
                                <span className="inline-flex items-center gap-0.5 rounded-full bg-orange-500/15 px-2 py-0.5 text-[10px] font-extrabold text-orange-600 dark:text-orange-300">
                                  <Flame className="h-3 w-3" /> Crunch Mode
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-muted-foreground">
                              {g.examType} · {g.subjects.join(", ")} · Due {g.deadline}
                              {daysLeft !== null && daysLeft > 0 ? ` (${daysLeft}d left)` : ""} ·{" "}
                              {g.completedTasksCount}/{g.totalTasksCount} tasks
                            </p>
                          </div>

                          <span className="rounded-full bg-brand-light px-2.5 py-0.5 text-xs font-extrabold text-brand">
                            {g.progress}%
                          </span>
                        </div>

                        <div className="h-2 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-brand transition-all"
                            style={{ width: `${g.progress}%` }}
                          />
                        </div>

                        {g.aiInsights.length > 0 && (
                          <p className="rounded-xl bg-background px-3 py-2 text-[11px] text-muted-foreground">
                            <strong className="text-foreground">Coach Tip: </strong>
                            {g.aiInsights[g.aiInsights.length - 1]}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleToggleCrunch(g)}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[10.5px] font-bold ${
                                g.crunchMode
                                  ? "border-orange-500/40 bg-orange-500/15 text-orange-600 dark:text-orange-300"
                                  : "bg-background text-muted-foreground hover:border-orange-400"
                              }`}
                            >
                              <Flame className="h-3 w-3" />
                              {g.crunchMode ? "Crunch Active" : "Enable Crunch Mode"}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleTogglePauseGoal(g)}
                              className="inline-flex items-center gap-1 rounded-lg border bg-background px-2.5 py-1 text-[10.5px] font-bold text-muted-foreground hover:text-foreground"
                            >
                              {g.status === "paused" ? (
                                <>
                                  <PlayCircle className="h-3 w-3 text-emerald-500" /> Resume
                                </>
                              ) : (
                                <>
                                  <PauseCircle className="h-3 w-3" /> Pause
                                </>
                              )}
                            </button>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                downloadRecurringScheduleIcs(
                                  [g],
                                  bundle.tasks.filter((t) => t.goalId === g.id)
                                )
                              }
                              className="text-[11px] font-semibold text-muted-foreground hover:text-brand"
                            >
                              .ics
                            </button>
                            {!g.assignedByInstitutionId && !g.assignedByParentId && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleDeleteGoal(g)}
                                title="Delete study goal"
                                className="rounded-lg p-1 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-500"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Right (5 cols): Verified Syllabuses (Single Source of Truth with AI Tutor Syllabus Studio) */}
              <div className="space-y-3 lg:col-span-5">
                <div className="flex items-center justify-between">
                  <h2 className="font-heading text-sm font-extrabold">
                    Verified Syllabuses ({bundle.syllabuses.length})
                  </h2>
                  <Link
                    href="/tutor?mode=syllabus"
                    className="text-xs font-bold text-brand hover:underline"
                  >
                    Open Syllabus Studio →
                  </Link>
                </div>

                {bundle.syllabuses.length === 0 ? (
                  <div className="rounded-2xl border border-dashed bg-card p-6 text-center space-y-2">
                    <BookOpen className="mx-auto h-7 w-7 text-cyan-500" />
                    <p className="text-xs font-bold">No verified syllabuses active</p>
                    <p className="text-[11px] text-muted-foreground">
                      Activate an official, school, or custom syllabus in AI Tutor Syllabus Studio
                      to track verified mastery quizzes and auto-schedule units here.
                    </p>
                    <Link
                      href="/tutor?mode=syllabus"
                      className="inline-flex rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white"
                    >
                      Activate a Syllabus →
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {bundle.syllabuses.map((syl) => {
                      const nextReady = syl.modules
                        .flatMap((m) => m.topics)
                        .find((t) => !t.completed && t.status !== "mastered");
                      return (
                        <div
                          key={syl.id}
                          className="rounded-2xl border bg-card p-4 space-y-2.5 text-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-heading text-sm font-extrabold">
                                {syl.subject}
                              </p>
                              <p className="text-[11px] text-muted-foreground">
                                {syl.term || syl.examType} · {syl.masteredTopics}/{syl.totalTopics}{" "}
                                verified mastered
                              </p>
                            </div>
                            <span className="rounded-full bg-cyan-500/15 px-2.5 py-0.5 text-[11px] font-extrabold text-cyan-700 dark:text-cyan-300">
                              {syl.overallMasteryPercent}%
                            </span>
                          </div>

                          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                            <div
                              className="h-full rounded-full bg-cyan-500"
                              style={{ width: `${syl.overallMasteryPercent}%` }}
                            />
                          </div>

                          {nextReady && (
                            <p className="text-[11px] text-muted-foreground">
                              Next unit: <strong className="text-foreground">{nextReady.title}</strong>
                            </p>
                          )}

                          <div className="flex flex-wrap gap-2 pt-0.5">
                            <Link
                              href={`/tutor?mode=syllabus&openSubject=${encodeURIComponent(
                                syl.subject
                              )}${
                                nextReady
                                  ? `&openTopic=${encodeURIComponent(nextReady.title)}`
                                  : ""
                              }`}
                              className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/15 px-2.5 py-1 text-[11px] font-bold text-cyan-700 hover:bg-cyan-500 hover:text-white dark:text-cyan-300"
                            >
                              <Bot className="h-3 w-3" /> Study Next Unit
                            </Link>
                            <Link
                              href={`/exam-prep?drillSubject=${encodeURIComponent(
                                syl.subject
                              )}${
                                nextReady
                                  ? `&drillTopic=${encodeURIComponent(nextReady.title)}`
                                  : ""
                              }`}
                              className="inline-flex items-center gap-1 rounded-lg border bg-background px-2.5 py-1 text-[11px] font-bold hover:border-brand"
                            >
                              <GraduationCap className="h-3 w-3 text-brand" /> Test Syllabus
                            </Link>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* MODALS */}
      <SmartGoalWizardModal
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        track={track}
        levelLabel={studentLevelLabel}
        suggestedSubjects={suggestedSubjects}
        syllabuses={bundle?.syllabuses || []}
        defaultDailyMins={dailyGoalMins}
        onCreated={async (msg) => {
          setNotice(msg);
          await loadPlanner();
        }}
      />

      <WeeklyReflectionDrawer
        open={reflectionOpen}
        onClose={() => setReflectionOpen(false)}
        reports={bundle?.weeklyReports || []}
        weekMinutesLogged={bundle?.weekMinutesLogged || 0}
        weekCompletedCount={derived.weekCompleted}
        weekPlannedCount={derived.weekTasks.length}
      />
    </div>
  );
}
