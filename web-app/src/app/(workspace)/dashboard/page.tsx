"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BellRing,
  BookOpen,
  BookOpenCheck,
  Bot,
  Briefcase,
  Calculator,
  Calendar,
  CheckCircle2,
  Clock,
  Compass,
  FileBarChart2,
  FileText,
  Flame,
  Gamepad2,
  Gift,
  GraduationCap,
  Kanban,
  Loader2,
  Mic,
  RefreshCw,
  Shield,
  ShieldCheck,
  Swords,
  Target,
  TrendingUp,
  Trophy,
  Users,
  X,
  Zap,
} from "lucide-react";
import { useAuth } from "@/components/providers/app-providers";
import {
  fetchActiveOpportunities,
  fetchRoleCommandSnapshot,
  fetchUnifiedDashboardSnapshot,
  type DashboardFocusTask,
  type RoleCommandSnapshot,
  type UnifiedDashboardSnapshot,
} from "@/services/dashboard-web-service";
import {
  callRebalanceOverdueStudyTasks,
  completeStudyPlannerTask,
} from "@/services/learning-web-service";
import {
  getExamTrackProfile,
  getExperienceTrack,
  projectExamStanding,
  scoreOpportunityForUser,
} from "@/config/experience-tracks";
import type { OpportunityItem } from "@/types/models";
import {
  fetchChildFamilyRewards,
  fetchGamificationProfile,
  type FamilyRewardGoal,
  type GamificationProfile,
} from "@/services/gamification-web-service";
import { AdaptiveMissionsPanel } from "@/components/learning/adaptive-missions-panel";

const StudentProgressReportModal = dynamic(
  () =>
    import("@/components/dashboard/student-progress-report-modal").then(
      (m) => m.StudentProgressReportModal
    ),
  { ssr: false }
);
const RoleCommandDashboard = dynamic(
  () =>
    import("@/components/dashboard/role-command-dashboard").then(
      (m) => m.RoleCommandDashboard
    ),
  { ssr: false }
);
const InstitutionWorkspace = dynamic(
  () =>
    import("@/components/institution/institution-workspace").then(
      (m) => m.InstitutionWorkspace
    ),
  { ssr: false }
);
const ParentWorkspace = dynamic(
  () =>
    import("@/components/parent/parent-workspace").then((m) => m.ParentWorkspace),
  { ssr: false }
);
const SponsorWorkspace = dynamic(
  () =>
    import("@/components/sponsor/sponsor-workspace").then((m) => m.SponsorWorkspace),
  { ssr: false }
);

function heatClass(level: number) {
  switch (level) {
    case 4:
      return "bg-brand";
    case 3:
      return "bg-brand/75";
    case 2:
      return "bg-brand/45";
    case 1:
      return "bg-brand/20";
    default:
      return "bg-muted";
  }
}

function scoreBadgeTone(pct: number | null) {
  if (pct === null) return "bg-muted text-muted-foreground";
  if (pct >= 70) return "bg-highlight/15 text-highlight";
  if (pct >= 50) return "bg-brand-light text-brand";
  return "bg-danger/15 text-danger";
}

function masteryBarColor(status: "strong" | "building" | "needs_focus" | "not_started") {
  if (status === "strong") return "bg-highlight";
  if (status === "building") return "bg-brand";
  if (status === "needs_focus") return "bg-danger";
  return "bg-muted-foreground/30";
}

function formatDeadline(val: unknown): string {
  if (!val) return "Rolling";
  if (typeof val === "string") {
    const parsed = Date.parse(val);
    if (!Number.isNaN(parsed)) {
      return new Intl.DateTimeFormat("en-NG", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(new Date(parsed));
    }
    return val;
  }
  if (typeof val === "object" && val !== null) {
    const o = val as { toDate?: () => Date; seconds?: number };
    const d = o.toDate ? o.toDate() : o.seconds ? new Date(o.seconds * 1000) : null;
    if (d) {
      return new Intl.DateTimeFormat("en-NG", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(d);
    }
  }
  return "Open";
}

const NON_STUDENT_ROLES = new Set([
  "parent",
  "institution",
  "institution_admin",
  "teacher",
  "mentor",
  "sponsor",
]);

export default function DashboardPage() {
  const { firebaseUser, profile, loading: authLoading } = useAuth();
  const track = useMemo(() => getExperienceTrack(profile), [profile]);
  const examTrack = useMemo(() => getExamTrackProfile(profile), [profile]);
  const stageLabel = useMemo(() => {
    if (profile?.currentClass && profile?.academicStream) {
      return `${profile.currentClass} — ${profile.academicStream}`;
    }
    if (profile?.currentClass) return profile.currentClass;
    if (profile?.institution && profile?.currentLevel) {
      return `${profile.institution} — ${profile.currentLevel}`;
    }
    return track.badge;
  }, [profile, track.badge]);

  const roleLower = (profile?.role || "student").toLowerCase();
  const isNonStudentRole = Boolean(firebaseUser && profile && NON_STUDENT_ROLES.has(roleLower));

  const [snapshot, setSnapshot] = useState<UnifiedDashboardSnapshot | null>(null);
  const [roleSnapshot, setRoleSnapshot] = useState<RoleCommandSnapshot | null>(null);
  const [snapLoading, setSnapLoading] = useState(false);
  const [snapError, setSnapError] = useState<string | null>(null);

  const [opportunities, setOpportunities] = useState<OpportunityItem[]>([]);
  const [oppsLoading, setOppsLoading] = useState(true);
  const [oppsError, setOppsError] = useState<string | null>(null);

  const [completingTaskId, setCompletingTaskId] = useState<string | null>(null);
  const [rebalancing, setRebalancing] = useState(false);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [weaknessModalOpen, setWeaknessModalOpen] = useState(false);
  const [gamification, setGamification] = useState<GamificationProfile | null>(null);
  const [familyRewards, setFamilyRewards] = useState<FamilyRewardGoal[]>([]);

  const isDedicatedWorkspaceRole =
    roleLower === "parent" ||
    roleLower === "institution" ||
    roleLower === "institution_admin" ||
    roleLower === "teacher" ||
    roleLower === "sponsor";

  const loadDashboard = useCallback(async () => {
    if (!firebaseUser) {
      setSnapshot(null);
      setRoleSnapshot(null);
      return;
    }
    if (isDedicatedWorkspaceRole) {
      setSnapLoading(false);
      return;
    }
    setSnapLoading(true);
    setSnapError(null);
    try {
      if (profile && NON_STUDENT_ROLES.has((profile.role || "").toLowerCase())) {
        const data = await fetchRoleCommandSnapshot(
          firebaseUser.uid,
          profile.role || "mentor",
          profile.institutionId
        );
        setRoleSnapshot(data);
        setSnapshot(null);
      } else {
        const [data, gProf, fRewards] = await Promise.all([
          fetchUnifiedDashboardSnapshot(firebaseUser.uid, profile),
          fetchGamificationProfile(
            firebaseUser.uid,
            (profile?.educationLevel as "Secondary" | "Undergraduate" | "Graduate" | undefined) ||
              "Secondary"
          ).catch(
            () => null
          ),
          fetchChildFamilyRewards(firebaseUser.uid).catch(() => [] as FamilyRewardGoal[]),
        ]);
        setSnapshot(data);
        setGamification(gProf);
        setFamilyRewards(fRewards.filter((r) => r.status !== "claimed"));
        setRoleSnapshot(null);
      }
    } catch (e: unknown) {
      setSnapError(
        e instanceof Error ? e.message : "Could not load your unified dashboard telemetry."
      );
    } finally {
      setSnapLoading(false);
    }
  }, [firebaseUser, profile, isDedicatedWorkspaceRole]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    let active = true;
    setOppsLoading(true);
    fetchActiveOpportunities(16)
      .then((items) => {
        if (active) setOpportunities(items);
      })
      .catch((e: unknown) => {
        if (active) {
          setOppsError(e instanceof Error ? e.message : "Could not load opportunities.");
        }
      })
      .finally(() => {
        if (active) setOppsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const orderedOpportunities = useMemo(() => {
    if (opportunities.length === 0) return [];
    return [...opportunities]
      .sort(
        (a, b) =>
          scoreOpportunityForUser(b, profile) - scoreOpportunityForUser(a, profile)
      )
      .slice(0, 4);
  }, [opportunities, profile]);

  const handleToggleTaskInline = async (item: DashboardFocusTask) => {
    if (!firebaseUser || item.status === "completed") return;
    setCompletingTaskId(item.id);
    try {
      await completeStudyPlannerTask({
        uid: firebaseUser.uid,
        goalId: item.goalId,
        taskId: item.taskId,
        subject: item.subject,
        title: item.title,
        durationMinutes: item.durationMinutes,
        activityType: item.activityType,
      });
      setActionToast(`Completed "${item.title}" (+${item.durationMinutes}m logged to your streak!)`);
      setTimeout(() => setActionToast(null), 3500);
      await loadDashboard();
    } catch {
      setActionToast("Could not update task right now. Please try from Study Planner.");
      setTimeout(() => setActionToast(null), 3500);
    } finally {
      setCompletingTaskId(null);
    }
  };

  const handleAutoRebalance = async () => {
    if (!firebaseUser) return;
    setRebalancing(true);
    try {
      const res = await callRebalanceOverdueStudyTasks();
      setActionToast(
        res.rescheduledCount > 0
          ? `Rebalanced ${res.rescheduledCount} overdue study task${res.rescheduledCount === 1 ? "" : "s"} smoothly into upcoming slots.`
          : "Your Study Planner schedule is already up to date!"
      );
      setTimeout(() => setActionToast(null), 4000);
      await loadDashboard();
    } catch {
      setActionToast("Could not auto-rebalance right now. Open Study Planner to adjust tasks.");
      setTimeout(() => setActionToast(null), 4000);
    } finally {
      setRebalancing(false);
    }
  };

  // School, Parent, and Sponsor accounts render their full Overview & Reports directly on /dashboard
  if (roleLower === "institution_admin" || roleLower === "teacher" || roleLower === "institution") {
    return (
      <Suspense
        fallback={
          <div className="flex min-h-[50vh] items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-brand" />
          </div>
        }
      >
        <InstitutionWorkspace section="overview" />
      </Suspense>
    );
  }
  if (roleLower === "parent") {
    return (
      <Suspense
        fallback={
          <div className="flex min-h-[50vh] items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-brand" />
          </div>
        }
      >
        <ParentWorkspace section="overview" />
      </Suspense>
    );
  }
  if (roleLower === "sponsor") {
    return <SponsorWorkspace section="overview" />;
  }

  // Mentor accounts get their Role Command Dashboard
  if (isNonStudentRole && profile) {
    if (snapLoading && !roleSnapshot) {
      return (
        <div className="flex min-h-[50vh] items-center justify-center text-sm text-muted-foreground">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-brand" /> Loading your{" "}
          {roleLower} command center...
        </div>
      );
    }
    if (roleSnapshot) {
      return <RoleCommandDashboard profile={profile} data={roleSnapshot} />;
    }
  }

  const firstName =
    (profile?.fullName || profile?.displayName || firebaseUser?.displayName || "Scholar").split(
      " "
    )[0];

  const segment = snapshot?.segment || (examTrack.segment === "jss" ? "jss" : examTrack.segment === "ss" ? "ss" : track.level === "Graduate" ? "graduate" : "undergraduate");
  const examStanding = projectExamStanding(
    segment === "jss" ? "jss" : segment === "ss" ? "ss" : "higher_ed",
    snapshot?.averageExamPercent ?? null
  );

  const dailyGoalPct = snapshot
    ? Math.min(100, Math.round((snapshot.todayStudyMinutes / Math.max(1, snapshot.dailyStudyGoalMins)) * 100))
    : 0;

  const urgentGroupCbt = snapshot?.studyGroups.openGroupCbts[0] || null;
  const activeAssignedExams = snapshot?.activeAssignedExams || [];
  const activeInvitedChallenges = snapshot?.activeInvitedChallenges || [];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Live Action Toast */}
      {actionToast && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs font-bold text-emerald-700 dark:text-emerald-300">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" /> {actionToast}
          </span>
          <button
            type="button"
            onClick={() => setActionToast(null)}
            className="text-xs underline opacity-80 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 1. URGENT ACTION STRIP (Assigned Exams, Invited Challenges, Open Group Timed CBTs, Overdue Tasks) */}
      {(activeAssignedExams.length > 0 ||
        activeInvitedChallenges.length > 0 ||
        (urgentGroupCbt && (urgentGroupCbt.hoursRemaining === null || urgentGroupCbt.hoursRemaining <= 72)) ||
        (snapshot && snapshot.overdueTasksCount >= 2)) && (
        <div className="space-y-2.5">
          {activeAssignedExams.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand/40 bg-card px-5 py-3.5">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-light text-brand">
                  <BellRing className="h-4 w-4" />
                </div>
                <div>
                  <p className="font-heading text-sm font-bold">
                    {activeAssignedExams.length === 1
                      ? `Assigned Exam: ${activeAssignedExams[0].title}`
                      : `${activeAssignedExams.length} Assigned Exams Waiting`}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {activeAssignedExams[0].sourceLabel} — {activeAssignedExams[0].subject} (Due{" "}
                    {new Date(activeAssignedExams[0].availableUntilMs).toLocaleDateString("en-NG", {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })})
                  </p>
                </div>
              </div>
              <Link
                href={`/exam-prep?scheduledExamId=${encodeURIComponent(activeAssignedExams[0].id)}`}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-dark"
              >
                Take Assigned Exam <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}

          {urgentGroupCbt && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand/35 bg-card px-5 py-3.5">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-light text-brand">
                  <Users className="h-4 w-4" />
                </div>
                <div>
                  <p className="font-heading text-sm font-bold">
                    Live Group Timed CBT: {urgentGroupCbt.challenge.title}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {urgentGroupCbt.hubName} — {urgentGroupCbt.challenge.subject}
                    {urgentGroupCbt.hoursRemaining !== null
                      ? ` (Closes in ${urgentGroupCbt.hoursRemaining}h)`
                      : " (Open now)"}{" "}
                    — Results post automatically to the group
                  </p>
                </div>
              </div>
              <Link
                href={`/exam-prep?challengeCode=${encodeURIComponent(urgentGroupCbt.challenge.code)}`}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-dark"
              >
                Take Timed Group CBT <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}

          {activeInvitedChallenges.length > 0 && !urgentGroupCbt && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand/35 bg-card px-5 py-3.5">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-light text-brand">
                  <Swords className="h-4 w-4" />
                </div>
                <div>
                  <p className="font-heading text-sm font-bold">
                    Class Challenge Invite: {activeInvitedChallenges[0].title}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {activeInvitedChallenges[0].subject} — Code {activeInvitedChallenges[0].code}
                  </p>
                </div>
              </div>
              <Link
                href={`/exam-prep?challengeCode=${encodeURIComponent(activeInvitedChallenges[0].code)}`}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-dark"
              >
                Accept Challenge <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}

          {snapshot && snapshot.overdueTasksCount >= 2 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/35 bg-danger/10 px-5 py-3">
              <div className="flex items-center gap-2.5 text-xs">
                <AlertTriangle className="h-4 w-4 shrink-0 text-danger" />
                <span>
                  <strong>{snapshot.overdueTasksCount} Study Planner tasks are overdue.</strong> Let
                  AI shift them into your next open slots without breaking your streak.
                </span>
              </div>
              <button
                type="button"
                disabled={rebalancing}
                onClick={handleAutoRebalance}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-danger px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:opacity-90 disabled:opacity-60"
              >
                {rebalancing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                Auto-Rebalance Schedule
              </button>
            </div>
          )}
        </div>
      )}

      {/* 2. ASPIRATIONAL, EDUCATION-LEVEL ADAPTED PLATFORM WELCOME HERO */}
      <div className="relative overflow-hidden rounded-[28px] border border-[#DCE2EA] bg-[radial-gradient(ellipse_at_88%_12%,rgba(56,189,248,0.18),transparent_52%),radial-gradient(ellipse_at_12%_88%,rgba(99,91,255,0.11),transparent_52%),linear-gradient(135deg,#FFFFFF_0%,#F4F8FF_60%,#F7F9FF_100%)] p-6 shadow-[0_24px_56px_-34px_rgba(17,24,39,0.22)] sm:p-8 dark:border-slate-800 dark:bg-[radial-gradient(ellipse_at_88%_12%,rgba(56,163,241,0.15),transparent_52%),radial-gradient(ellipse_at_12%_88%,rgba(99,91,255,0.14),transparent_52%),linear-gradient(135deg,#111b29_0%,#0f1a2d_60%,#121a2f_100%)]">
        <div className="relative z-10 grid items-center gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DCE2EA] bg-white/90 px-3.5 py-1 text-xs font-bold text-[#0966A6] shadow-xs dark:border-slate-700 dark:bg-slate-900/90 dark:text-[#58b4ff]">
                {stageLabel}
              </span>
              {firebaseUser && snapshot && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EAF3FB] px-3.5 py-1 text-xs font-bold text-[#0966A6] tabular-nums dark:bg-sky-500/15 dark:text-[#58b4ff]">
                  <Flame className="h-3.5 w-3.5" /> {snapshot.currentStreak}-Day Study Streak
                  {snapshot.streakShieldActive && " (Shield ON)"}
                </span>
              )}
              {snapshot?.crunchModeActive && (
                <span className="inline-flex items-center gap-1 rounded-full bg-danger/15 px-3.5 py-1 text-xs font-semibold text-danger">
                  <Zap className="h-3.5 w-3.5" /> Exam Crunch Mode
                </span>
              )}
            </div>

            <h1 className="font-heading text-3xl font-bold tracking-tight text-[#111827] sm:text-4xl dark:text-white">
              Welcome back, <span className="proofreader-mark-amber text-[#0966A6] dark:text-[#58b4ff]">{firstName}</span>
            </h1>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <Link
                href={segment === "graduate" ? "/career" : "/exam-prep"}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#0966A6] px-6 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#075286] sm:text-sm"
              >
                {segment === "jss"
                  ? "Practice Subject Quiz"
                  : segment === "ss"
                    ? "Start CBT Mock"
                    : segment === "undergraduate"
                      ? "Course Mock Exam"
                      : "Explore Career Blueprint"}{" "}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                href={segment === "graduate" ? "/learning" : "/tutor"}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#DCE2EA] bg-white/95 px-5 py-2.5 text-xs font-semibold text-[#111827] transition-colors hover:border-[#0966A6] hover:text-[#0966A6] sm:text-sm dark:border-slate-700 dark:bg-slate-900/90 dark:text-white dark:hover:border-[#58b4ff] dark:hover:text-[#58b4ff]"
              >
                <Bot className="h-4 w-4 text-[#0966A6] dark:text-[#58b4ff]" />
                {segment === "graduate" ? "Skill Study Planner" : "Open AI Tutor"}
              </Link>
              {firebaseUser && snapshot && (
                <button
                  type="button"
                  onClick={() => setReportModalOpen(true)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#0966A6]/30 bg-[#EAF3FB] px-5 py-2.5 text-xs font-semibold text-[#0966A6] transition-colors hover:bg-[#0966A6] hover:text-white dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-[#58b4ff]"
                >
                  <FileBarChart2 className="h-4 w-4" /> Progress Report (PDF)
                </button>
              )}
            </div>
          </div>

          {/* Right Side of Hero: Clean Daily Rhythm Summary Card */}
          <div className="space-y-3 rounded-[22px] border border-[#DCE2EA]/90 bg-white/92 p-4 shadow-xs backdrop-blur-sm sm:p-5 lg:col-span-4 dark:border-slate-800 dark:bg-[#0d1524]/90">
            {!authLoading && !firebaseUser ? (
              <div className="space-y-2.5 text-center">
                <p className="text-xs font-bold">Ready to personalize your workspace?</p>
                <p className="text-xs text-muted-foreground">
                  Sign in to sync your study streak, mock exam history, and tailored career report.
                </p>
                <Link
                  href="/sign-in"
                  className="inline-flex min-h-[44px] items-center rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white"
                >
                  Sign In to Akeko+
                </Link>
              </div>
            ) : snapLoading && !snapshot ? (
              <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin text-brand" /> Loading your study rhythm...
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-brand">
                    Daily Study Rhythm
                  </span>
                  <button
                    type="button"
                    onClick={() => void loadDashboard()}
                    title="Sync dashboard"
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border bg-card px-2.5 py-1 text-xs font-semibold text-muted-foreground hover:text-foreground"
                  >
                    <RefreshCw className={`h-3 w-3 ${snapLoading ? "animate-spin" : ""}`} /> Sync
                  </button>
                </div>

                <div>
                  <div className="flex items-baseline justify-between tabular-nums">
                    <span className="font-heading text-2xl font-bold">
                      {snapshot?.todayStudyMinutes ?? 0} / {snapshot?.dailyStudyGoalMins ?? 30}m
                    </span>
                    <span className="text-xs font-bold text-brand">{dailyGoalPct}% of today</span>
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-brand transition-[width]"
                      style={{ width: `${Math.max(dailyGoalPct, 4)}%` }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                  <div className="rounded-lg border bg-card px-3 py-2">
                    <p className="text-muted-foreground">Active Days (7d)</p>
                    <p className="font-heading text-sm font-bold tabular-nums">
                      {snapshot?.weeklyMetrics.activeDays ?? 0} / 7
                    </p>
                  </div>
                  <div className="rounded-lg border bg-card px-3 py-2">
                    <p className="text-muted-foreground">Study Groups</p>
                    <p className="font-heading text-sm font-bold tabular-nums">
                      {snapshot?.studyGroups.joinedGroupsCount ?? 0} Joined
                    </p>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 2B. LEVEL-CALIBRATED MASTERY MOMENTUM & STUDY ARCADE STRIP */}
      {firebaseUser && gamification && (
        <div className="rounded-2xl border bg-card p-4 sm:p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-4">
              {segment === "undergraduate" || segment === "graduate" ? (
                <div className="relative flex h-12 w-12 shrink-0 items-center justify-center">
                  <svg className="h-12 w-12 -rotate-90" viewBox="0 0 48 48">
                    <circle
                      cx="24"
                      cy="24"
                      r="20"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="4"
                      className="text-muted"
                    />
                    <circle
                      cx="24"
                      cy="24"
                      r="20"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="4"
                      strokeDasharray={125.6}
                      strokeDashoffset={
                        125.6 -
                        (125.6 *
                          Math.min(
                            100,
                            Math.round(
                              ((gamification.xp - gamification.currentLevelFloorXp) /
                                Math.max(
                                  1,
                                  gamification.nextLevelXp - gamification.currentLevelFloorXp
                                )) *
                                100
                            )
                          )) /
                          100
                      }
                      className="text-brand transition-all"
                    />
                  </svg>
                  <span className="absolute text-xs font-bold">L{gamification.level}</span>
                </div>
              ) : (
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
                  <Trophy className="h-5 w-5" />
                </div>
              )}

              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-foreground">
                    Level {gamification.level} · {gamification.rankTitle}
                  </span>
                  <span className="rounded-full bg-brand/10 px-2.5 py-0.5 text-xs font-bold text-brand">
                    {gamification.xp} XP
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-orange-500/10 px-2.5 py-0.5 text-xs font-semibold text-orange-600 dark:text-orange-400">
                    <Flame className="h-3 w-3" /> {gamification.currentStreak}d
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/10 px-2.5 py-0.5 text-xs font-semibold text-sky-600 dark:text-sky-400">
                    <Shield className="h-3 w-3" /> {gamification.streakFreezes} Freeze
                  </span>
                  {gamification.seals.length > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      <Award className="h-3 w-3" /> {gamification.seals.length} Seal
                      {gamification.seals.length === 1 ? "" : "s"}
                    </span>
                  )}
                </div>
                {familyRewards.length > 0 && (
                  <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
                    <Gift className="h-3.5 w-3.5" />
                    Family Reward Active: {familyRewards[0].rewardTitle}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/arcade"
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white transition hover:bg-brand-dark"
              >
                <Gamepad2 className="h-4 w-4" />
                {segment === "undergraduate" || segment === "graduate"
                  ? "Mastery Drills & Leagues"
                  : "Open Study Arcade"}
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* 2C. ADAPTIVE LEARNING BACKBONE: TOP 3 MISSIONS & DUE SM-2 FLASHCARDS */}
      {firebaseUser && snapshot && (
        <AdaptiveMissionsPanel
          uid={firebaseUser.uid}
          learningProfile={profile?.learningProfile || null}
          preferredLanguage={profile?.preferredLanguage || "en"}
          syllabuses={snapshot.syllabuses}
        />
      )}

      {/* 3. FOUR STAGE-ADAPTIVE EXECUTIVE KPI CARDS */}
      {firebaseUser && snapshot && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {/* KPI 1: Primary Academic / Readiness Standing */}
          {segment === "undergraduate" ? (
            <Link
              href="/cgpa"
              className="rounded-2xl border bg-card p-5 transition hover:border-brand/50"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-muted-foreground">CGPA vs Target</span>
                <Calculator className="h-4 w-4 text-indigo-500" />
              </div>
              <p className="mt-2 font-heading text-2xl font-bold tabular-nums">
                {snapshot.computedCgpa && snapshot.computedCgpa.currentCgpa > 0
                  ? `${snapshot.computedCgpa.currentCgpa.toFixed(2)} / ${snapshot.computedCgpa.scale}`
                  : "Set Up CGPA"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {snapshot.computedCgpa && snapshot.computedCgpa.currentCgpa > 0
                  ? `${snapshot.computedCgpa.honoursLabel}${snapshot.computedCgpa.requiredNextGpa ? ` — Need ${snapshot.computedCgpa.requiredNextGpa.toFixed(2)} next sem` : ""}`
                  : "Track courses & honours target →"}
              </p>
            </Link>
          ) : segment === "graduate" ? (
            <Link
              href="/resume"
              className="rounded-xl border bg-card p-5 transition-colors hover:border-brand/50"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-muted-foreground">
                  ATS Resume &amp; Interview
                </span>
                <FileText className="h-4 w-4 text-brand" />
              </div>
              <p className="mt-2 font-heading text-2xl font-bold tabular-nums">
                {snapshot.bestAtsScore !== null
                  ? `ATS ${snapshot.bestAtsScore}/100`
                  : snapshot.latestInterview
                    ? `${snapshot.latestInterview.overallScore}/100`
                    : "Audit Ready"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                {snapshot.resumes.length} resume{snapshot.resumes.length === 1 ? "" : "s"},{" "}
                {snapshot.mockInterviews.length} mock interview
                {snapshot.mockInterviews.length === 1 ? "" : "s"}
              </p>
            </Link>
          ) : (
            <Link
              href="/exam-prep"
              className="rounded-xl border bg-card p-5 transition-colors hover:border-brand/50"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-muted-foreground">
                  {segment === "jss" ? "BECE / Term Readiness" : "Projected WAEC / UTME"}
                </span>
                <GraduationCap className="h-4 w-4 text-brand" />
              </div>
              <p className="mt-2 font-heading text-2xl font-bold tabular-nums">{examStanding.grade}</p>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
                <span>
                  {snapshot.averageExamPercent !== null
                    ? `${snapshot.averageExamPercent}% avg (${snapshot.completedExamsCount} CBTs)`
                    : examStanding.sublabel}
                </span>
                {snapshot.examTrendDelta !== null && snapshot.examTrendDelta !== 0 && (
                  <span
                    className={`font-bold ${
                      snapshot.examTrendDelta > 0 ? "text-highlight" : "text-danger"
                    }`}
                  >
                    {snapshot.examTrendDelta > 0 ? "▲" : "▼"} {Math.abs(snapshot.examTrendDelta)}%
                  </span>
                )}
              </p>
            </Link>
          )}

          {/* KPI 2: Daily Study Rhythm & Ring */}
          <Link
            href="/learning"
            className="rounded-xl border bg-card p-5 transition-colors hover:border-brand/50"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground">
                {segment === "graduate" ? "Daily Upskilling Ring" : "Today's Study Ring"}
              </span>
              <Flame className="h-4 w-4 text-brand" />
            </div>
            <p className="mt-2 font-heading text-2xl font-bold tabular-nums">
              {snapshot.todayStudyMinutes} / {snapshot.dailyStudyGoalMins}m
            </p>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-brand transition-[width]"
                style={{ width: `${dailyGoalPct}%` }}
              />
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground tabular-nums">
              {snapshot.weeklyMetrics.studyMinutes}m this week, {snapshot.overdueTasksCount} overdue
            </p>
          </Link>

          {/* KPI 3: Mastery / Weakness Vault / Study Consistency */}
          {segment === "graduate" ? (
            <Link
              href="/learning"
              className="rounded-xl border bg-card p-5 transition-colors hover:border-brand/50"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-muted-foreground">
                  Skill &amp; Cert Progress
                </span>
                <Target className="h-4 w-4 text-highlight" />
              </div>
              <p className="mt-2 font-heading text-2xl font-bold tabular-nums">
                {snapshot.activeGoalsCount} Active Goal{snapshot.activeGoalsCount === 1 ? "" : "s"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                {snapshot.weeklyMetrics.tasksCompleted} tasks completed this week
              </p>
            </Link>
          ) : segment === "ss" ? (
            <Link
              href="/exam-prep?mode=mistakes"
              className="rounded-xl border bg-card p-5 transition-colors hover:border-brand/50"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-muted-foreground">
                  Weak Topics &amp; Mistake Vault
                </span>
                <Target className="h-4 w-4 text-danger" />
              </div>
              <p className="mt-2 font-heading text-2xl font-bold tabular-nums">
                {snapshot.weaknesses.length} Weak, {snapshot.mistakeVaultCount} Vault
              </p>
              <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                {snapshot.overallSyllabusPercent !== null
                  ? `${snapshot.overallSyllabusPercent}% AI syllabus mastered`
                  : `${snapshot.recentTutorSessions.length} AI Tutor sessions logged`}
              </p>
            </Link>
          ) : (
            <Link
              href="/tutor"
              className="rounded-xl border bg-card p-5 transition-colors hover:border-brand/50"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-muted-foreground">
                  {segment === "undergraduate"
                    ? "Course & Syllabus Mastery"
                    : "AI Tutor & Syllabus Topics"}
                </span>
                <Bot className="h-4 w-4 text-brand" />
              </div>
              <p className="mt-2 font-heading text-2xl font-bold tabular-nums">
                {snapshot.overallSyllabusPercent !== null
                  ? `${snapshot.overallSyllabusPercent}%`
                  : `${snapshot.recentTutorSessions.length} Sessions`}
              </p>
              <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                {snapshot.totalSyllabusTopics > 0
                  ? `${snapshot.totalSyllabusTopicsMastered}/${snapshot.totalSyllabusTopics} topics mastered`
                  : "Upload notes or pick a syllabus topic →"}
              </p>
            </Link>
          )}

          {/* KPI 4: Career Blueprint / Stream Discovery */}
          <Link
            href="/career"
            className="rounded-xl border bg-card p-5 transition-colors hover:border-brand/50"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground">
                {segment === "jss"
                  ? "Future Stream Explorer"
                  : segment === "ss"
                    ? "Career & Admissions Match"
                    : segment === "undergraduate"
                      ? "Discipline Specialization"
                      : "Career Positioning Match"}
              </span>
              <Compass className="h-4 w-4 text-brand" />
            </div>
            <p className="mt-2 truncate font-heading text-lg font-bold">
              {snapshot.careerSummary
                ? segment === "jss" && snapshot.careerSummary.recommendedStream
                  ? `${snapshot.careerSummary.recommendedStream} Stream`
                  : snapshot.careerSummary.topMatchTitle
                : "Not Mapped Yet"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground tabular-nums">
              {snapshot.careerSummary
                ? `${snapshot.careerSummary.topMatchScore}% AI fit — ${snapshot.careerSummary.archetype || "Open Deep Dossier →"}`
                : "Take 5-step Career Advisor assessment →"}
            </p>
          </Link>
        </div>
      )}

      {/* 3B. RECOMMENDED NEXT STEPS & SCORE BOOSTERS CARD (Inside Cards Section, NOT Hero!) */}
      {firebaseUser &&
        snapshot &&
        (snapshot.lifecycleState === "onboarding" || snapshot.nextBestActions.length > 0) && (
          <div className="rounded-xl border bg-card p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-heading text-sm font-bold">
                <Target className="h-4 w-4 text-brand" />
                {snapshot.lifecycleState === "onboarding"
                  ? "Recommended Quick-Start Steps"
                  : "AI Recommended Next Steps"}
              </h2>
            </div>

            {snapshot.lifecycleState === "onboarding" ? (
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {snapshot.onboardingChecklist.map((step) => (
                  <Link
                    key={step.id}
                    href={step.href}
                    className={`flex min-h-[44px] items-center gap-2.5 rounded-lg border p-3 text-xs font-semibold transition-colors ${
                      step.done
                        ? "border-highlight/40 bg-highlight/10 text-highlight"
                        : "bg-background hover:border-brand/50"
                    }`}
                  >
                    <CheckCircle2
                      className={`h-4 w-4 shrink-0 ${
                        step.done ? "text-highlight" : "text-muted-foreground/40"
                      }`}
                    />
                    <span className={step.done ? "line-through opacity-80" : ""}>{step.label}</span>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {snapshot.nextBestActions.map((act) => {
                  const cardClasses =
                    "group flex min-h-[44px] items-center justify-between gap-3 rounded-lg border bg-background p-3.5 transition-colors hover:border-brand/50";
                  const inner = (
                    <>
                      <div className="min-w-0">
                        <span className="inline-block rounded-md bg-brand-light px-2 py-0.5 text-xs font-semibold text-brand">
                          {act.badge}
                        </span>
                        <p className="mt-1 line-clamp-1 text-xs font-bold">{act.title}</p>
                      </div>
                      <span className="shrink-0 rounded-lg bg-brand-light px-2.5 py-1.5 text-xs font-semibold text-brand transition-colors group-hover:bg-brand group-hover:text-white">
                        {act.ctaLabel}
                      </span>
                    </>
                  );

                  if (act.actionKey === "rebalance_overdue") {
                    return (
                      <button
                        key={act.id}
                        type="button"
                        onClick={handleAutoRebalance}
                        disabled={rebalancing}
                        className={`${cardClasses} text-left`}
                      >
                        {inner}
                      </button>
                    );
                  }
                  return (
                    <Link key={act.id} href={act.href || "/dashboard"} className={cardClasses}>
                      {inner}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        )}

      {/* 4. MAIN BALANCED WORKSPACE (7 cols Left + 5 cols Right) */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN (7 cols): Weakness Radar (5 items) + Recent Exams / Graduate Pipeline */}
        <div className="space-y-6 lg:col-span-7">
          {/* 4A. INTERACTIVE SUBJECT / COURSE / SKILL MASTERY MATRIX (Top 5 + View All) */}
          {firebaseUser && snapshot && (
            <div className="rounded-2xl border bg-card p-5 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 font-heading text-base font-bold">
                  <BookOpenCheck className="h-4 w-4 text-brand" />
                  {segment === "undergraduate"
                    ? "Semester Course Mastery Matrix"
                    : segment === "graduate"
                      ? "Skill & Certification Mastery Matrix"
                      : segment === "jss"
                        ? "JSS Subject Foundation Radar"
                        : "WAEC / JAMB Subject Readiness & Weakness Radar"}
                </h2>
                <div className="flex items-center gap-3">
                  {snapshot.subjectMastery.length > 5 && (
                    <button
                      type="button"
                      onClick={() => setWeaknessModalOpen(true)}
                      className="text-xs font-bold text-brand hover:underline"
                    >
                      View all ({snapshot.subjectMastery.length}) →
                    </button>
                  )}
                  <Link
                    href={segment === "graduate" ? "/tutor" : "/exam-prep?mode=weakness"}
                    className="text-xs font-semibold text-muted-foreground hover:text-brand"
                  >
                    {segment === "graduate" ? "AI Tutor" : "Weakness Lab"}
                  </Link>
                </div>
              </div>

              {snapshot.subjectMastery.length === 0 ? (
                <div className="rounded-xl border border-dashed bg-background p-5 text-center space-y-2">
                  <p className="text-xs font-semibold">No subjects or skills tracked yet</p>
                  <p className="text-xs text-muted-foreground">
                    Update your subjects in Settings or complete 1 CBT mock / AI Tutor lesson to
                    populate your live mastery radar.
                  </p>
                  <div className="flex justify-center gap-2 pt-1">
                    <Link
                      href="/settings"
                      className="inline-flex min-h-[36px] items-center rounded-lg border bg-card px-3 py-1.5 text-xs font-semibold hover:border-brand"
                    >
                      Edit Profile Subjects
                    </Link>
                    <Link
                      href="/exam-prep"
                      className="inline-flex min-h-[36px] items-center rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Take First CBT
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  {snapshot.subjectMastery.slice(0, 5).map((row) => (
                    <div
                      key={row.subject}
                      className="flex flex-col justify-between gap-2.5 rounded-lg border bg-background p-3 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-xs font-bold">{row.subject}</p>
                          {row.creditUnits && (
                            <span className="rounded bg-muted px-1.5 py-0.5 text-xs font-semibold text-muted-foreground tabular-nums">
                              {row.creditUnits}U
                            </span>
                          )}
                          {row.status === "needs_focus" && (
                            <span className="rounded-md bg-danger/15 px-2 py-0.5 text-xs font-semibold text-danger">
                              Priority Focus
                            </span>
                          )}
                          {row.status === "strong" && (
                            <span className="rounded-md bg-highlight/15 px-2 py-0.5 text-xs font-semibold text-highlight">
                              Strong
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                            <div
                              className={`h-full rounded-full transition-[width] ${masteryBarColor(row.status)}`}
                              style={{ width: `${row.masteryPercent ?? 6}%` }}
                            />
                          </div>
                          <span className="w-10 text-right text-xs font-bold tabular-nums">
                            {row.masteryPercent !== null ? `${row.masteryPercent}%` : "New"}
                          </span>
                        </div>
                        <p className="truncate text-xs text-muted-foreground">
                          {row.weakTopic
                            ? `Weak topic: ${row.weakTopic}`
                            : [
                                row.cbtAveragePercent !== null
                                  ? `CBT Avg: ${row.cbtAveragePercent}%`
                                  : null,
                                row.syllabusPercent !== null
                                  ? `Syllabus: ${row.syllabusPercent}%`
                                  : null,
                                row.cbtAveragePercent === null &&
                                row.syllabusPercent === null &&
                                row.ewmaPercent !== null
                                  ? `Topic Mastery: ${row.ewmaPercent}%`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(" — ") || "Ready for your first AI Tutor lesson or quiz"}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <Link
                          href={row.tutorHref}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border bg-card px-2.5 py-1.5 text-xs font-semibold transition-colors hover:border-brand hover:text-brand"
                        >
                          <Bot className="h-3.5 w-3.5 text-brand" /> AI Tutor
                        </Link>
                        {segment !== "graduate" && (
                          <Link
                            href={row.practiceHref}
                            className={`inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white transition-colors ${
                              row.status === "needs_focus"
                                ? "bg-danger hover:opacity-90"
                                : "bg-brand hover:bg-brand-dark"
                            }`}
                          >
                            {row.status === "needs_focus" ? "Drill Weak" : "Quiz"}
                          </Link>
                        )}
                      </div>
                    </div>
                  ))}
                  {snapshot.subjectMastery.length > 5 && (
                    <div className="pt-1 text-center">
                      <button
                        type="button"
                        onClick={() => setWeaknessModalOpen(true)}
                        className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline"
                      >
                        View all {snapshot.subjectMastery.length} tracked subjects &amp; topics →
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 4B. STAGE-SPECIFIC ANCHOR PERFORMANCE (Graduate Career Tools OR Recent CBTs) */}
          {firebaseUser && snapshot && segment === "graduate" && (
            <div className="hidden gap-4 sm:grid-cols-2 lg:grid">
              <div className="rounded-2xl border bg-card p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-2 font-heading text-sm font-bold">
                    <FileText className="h-4 w-4 text-emerald-500" /> Resume &amp; Portfolio Versions
                  </h2>
                  <Link href="/resume" className="text-xs font-bold text-brand hover:underline">
                    Resume Studio →
                  </Link>
                </div>
                {snapshot.resumes.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Create your ATS-ready CV or tailor a version from any job link in Resume Studio.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {snapshot.resumes.slice(0, 2).map((res) => (
                      <Link
                        key={res.id}
                        href="/resume"
                        className="flex items-center justify-between rounded-xl border bg-background px-3 py-2 text-xs hover:border-brand/40"
                      >
                        <span className="truncate font-semibold">{res.title || res.fullName}</span>
                        {typeof res.atsScore === "number" && (
                          <span className="ml-2 shrink-0 rounded-md bg-highlight/15 px-2 py-0.5 text-xs font-semibold text-highlight tabular-nums">
                            ATS {res.atsScore}/100
                          </span>
                        )}
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border bg-card p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-2 font-heading text-sm font-bold">
                    <Mic className="h-4 w-4 text-brand" /> Interview &amp; ATS Readiness
                  </h2>
                  <Link href="/interview" className="text-xs font-semibold text-brand hover:underline">
                    Practice →
                  </Link>
                </div>
                {snapshot.latestInterview ? (
                  <div className="rounded-lg border bg-background p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <p className="truncate text-xs font-bold">
                        {snapshot.latestInterview.roleOrProgram ||
                          snapshot.latestInterview.interviewType}
                      </p>
                      <span
                        className={`rounded-md px-2 py-0.5 text-xs font-bold tabular-nums ${scoreBadgeTone(
                          snapshot.latestInterview.overallScore
                        )}`}
                      >
                        {snapshot.latestInterview.overallScore}/100
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Verdict: {snapshot.latestInterview.verdict} ({snapshot.latestInterview.dateLabel})
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    No AI Mock Interviews scored yet. Run a realistic panel session to review rubric
                    analytics.
                  </p>
                )}
                <div className="flex gap-2">
                  <Link
                    href="/resume"
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg border bg-background py-2 text-xs font-semibold hover:border-brand"
                  >
                    {snapshot.resumes.length > 0
                      ? `Resume ATS (${snapshot.bestAtsScore ?? "Check"})`
                      : "Build ATS Resume"}
                  </Link>
                  <Link
                    href="/interview"
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg bg-brand py-2 text-xs font-semibold text-white hover:bg-brand-dark"
                  >
                    Mock Interview
                  </Link>
                </div>
              </div>
            </div>
          )}

          {firebaseUser && snapshot && segment !== "graduate" && (
            <div className="rounded-xl border bg-card p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 font-heading text-sm font-bold">
                    <GraduationCap className="h-4 w-4 text-brand" />{" "}
                    {segment === "jss"
                      ? "Recent Subject Quiz & BECE Results"
                      : segment === "undergraduate"
                        ? "Recent Course Mock & Assessment Results"
                        : "Recent Exam Prep CBT Performance"}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Real accuracy percentages — click any result to review answers in Exam Prep
                  </p>
                </div>
                <Link href="/exam-prep" className="text-xs font-semibold text-brand hover:underline">
                  View all in Exam Prep →
                </Link>
              </div>

              {snapshot.recentExams.length === 0 ? (
                <div className="rounded-lg border border-dashed bg-background p-5 text-center text-xs text-muted-foreground">
                  {examTrack.recentEmptyCopy}
                </div>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {snapshot.recentExams.slice(0, 4).map((ex) => {
                    const isCompleted = ex.status === "completed";
                    return (
                      <Link
                        key={ex.id}
                        href="/exam-prep"
                        className="flex min-h-[44px] items-center justify-between gap-3 rounded-lg border bg-background p-3 transition-colors hover:border-brand/50"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold">
                            {ex.examType} — {ex.subject}
                          </p>
                          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                            {isCompleted
                              ? `Scored ${ex.score}/${ex.total} (${ex.dateLabel})`
                              : `In Progress (${ex.completionPercent}%) — ${ex.dateLabel}`}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-md px-2.5 py-1 text-xs font-bold tabular-nums ${
                            isCompleted
                              ? scoreBadgeTone(ex.scorePercent)
                              : "bg-brand-light text-brand"
                          }`}
                        >
                          {isCompleted
                            ? `${ex.scorePercent ?? 0}%`
                            : `${ex.completionPercent}%`}
                        </span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* RIGHT COLUMN (5 cols): Today's Focus + Study Groups + Unified Heatmap */}
        <div className="space-y-6 lg:col-span-5">
          {/* 4C. INTERACTIVE TODAY'S FOCUS CHECKLIST */}
          <div className="rounded-xl border bg-card p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-heading text-sm font-bold">
                <Target className="h-4 w-4 text-brand" /> Today&apos;s Focus
              </h2>
              <Link href="/learning" className="text-xs font-semibold text-brand hover:underline">
                Study Planner →
              </Link>
            </div>

            {!authLoading && !firebaseUser ? (
              <div className="rounded-lg border border-dashed bg-background p-4 text-center text-xs text-muted-foreground">
                Sign in to check off your daily Study Planner blocks.
              </div>
            ) : snapshot && snapshot.focusTasks.length > 0 ? (
              <div className="space-y-2">
                {snapshot.focusTasks.slice(0, 4).map((item) => {
                  const done = item.status === "completed";
                  const busy = completingTaskId === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`flex items-start gap-2.5 rounded-lg border p-3 transition-colors ${
                        item.isOverdue
                          ? "border-danger/40 bg-danger/5"
                          : "bg-background hover:border-brand/50"
                      }`}
                    >
                      <button
                        type="button"
                        disabled={done || busy}
                        onClick={() => void handleToggleTaskInline(item)}
                        aria-label={`Mark ${item.title} complete`}
                        className="mt-0.5 shrink-0 disabled:cursor-default"
                      >
                        {busy ? (
                          <Loader2 className="h-4 w-4 animate-spin text-brand" />
                        ) : (
                          <CheckCircle2
                            className={`h-4 w-4 transition-colors ${
                              done
                                ? "text-highlight"
                                : "text-muted-foreground/40 hover:text-highlight"
                            }`}
                          />
                        )}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-xs font-bold ${
                            done ? "line-through text-muted-foreground" : "text-foreground"
                          }`}
                        >
                          {item.title}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
                          <Clock className="h-3 w-3 shrink-0" /> {item.subject}, {item.durationMinutes}m —{" "}
                          <span className={item.isOverdue ? "font-bold text-danger" : ""}>
                            {item.dueLabel}
                          </span>
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed bg-background p-4 text-center space-y-2.5">
                <p className="text-xs font-bold">No active study blocks scheduled</p>
                <Link
                  href="/learning"
                  className="inline-flex min-h-[36px] items-center rounded-lg bg-brand px-3.5 py-1.5 text-xs font-semibold text-white"
                >
                  Generate Study Plan
                </Link>
              </div>
            )}
          </div>

          {/* 4D. STUDY GROUPS & TIMED GROUP CBTs PULSE */}
          {firebaseUser && snapshot && (
            <div className="rounded-xl border bg-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-heading text-sm font-bold">
                  <Users className="h-4 w-4 text-brand" /> Study Groups &amp; Timed CBTs
                </h2>
                <Link href="/community" className="text-xs font-semibold text-brand hover:underline">
                  All Groups →
                </Link>
              </div>

              {snapshot.studyGroups.joinedGroupsCount === 0 ? (
                <div className="rounded-lg border border-dashed bg-background p-4 text-center space-y-2.5">
                  <p className="text-xs font-semibold">No study groups joined yet</p>
                  <Link
                    href="/community"
                    className="inline-flex min-h-[36px] items-center rounded-lg bg-brand px-3.5 py-1.5 text-xs font-semibold text-white"
                  >
                    Join Study Group
                  </Link>
                </div>
              ) : (
                <div className="space-y-2">
                  {snapshot.studyGroups.openGroupCbts.slice(0, 2).map((gc) => (
                    <Link
                      key={gc.challenge.code}
                      href={`/exam-prep?challengeCode=${encodeURIComponent(gc.challenge.code)}`}
                      className="block rounded-lg border border-brand/30 bg-brand-light/40 p-3 transition-colors hover:border-brand"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-brand">
                          Open Timed CBT
                        </span>
                        {gc.hoursRemaining !== null && (
                          <span className="text-xs font-semibold text-danger tabular-nums">
                            {gc.hoursRemaining}h left
                          </span>
                        )}
                      </div>
                      <p className="mt-1 truncate text-xs font-bold">{gc.challenge.title}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{gc.hubName}</p>
                    </Link>
                  ))}

                  {snapshot.studyGroups.groups.slice(0, 3).map((g) => (
                    <Link
                      key={g.id}
                      href={`/community?group=${encodeURIComponent(g.id)}`}
                      className="flex min-h-[44px] items-center justify-between gap-2 rounded-lg border bg-background px-3 py-2.5 transition-colors hover:border-brand/50"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold">{g.name}</p>
                        <p className="text-xs text-muted-foreground tabular-nums">
                          {g.memberCount} members{g.syllabus?.topics?.length ? `, ${g.syllabus.topics.length}-topic syllabus` : ""}
                        </p>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 4E. UNIFIED STUDY CONSISTENCY HEATMAP (Desktop & Tablet Focus) */}
          <div className="hidden rounded-xl border bg-card p-5 space-y-3 sm:block">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 font-heading text-sm font-bold">
                  <Flame className="h-4 w-4 text-brand" /> 14-Week Study Consistency
                </h2>
                <p className="text-xs text-muted-foreground">
                  Tasks, CBTs, AI Tutor &amp; Group Tests
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {snapshot?.streakShieldActive && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-highlight/15 px-2 py-0.5 text-xs font-semibold text-highlight">
                    <ShieldCheck className="h-3 w-3" /> Shield
                  </span>
                )}
                <span className="rounded-md bg-brand-light px-2.5 py-0.5 text-xs font-semibold text-brand tabular-nums">
                  {firebaseUser ? `${snapshot?.currentStreak ?? 0}d Streak` : "Sign in"}
                </span>
              </div>
            </div>

            {!authLoading && !firebaseUser ? (
              <div className="rounded-lg border border-dashed bg-background p-5 text-center text-xs text-muted-foreground">
                Sign in to view your real study streak and 14-week activity heatmap.
              </div>
            ) : snapshot ? (
              <>
                <div className="grid grid-flow-col grid-rows-7 gap-1 overflow-x-auto pb-1">
                  {snapshot.heatmapDays.map((day) => (
                    <div
                      key={day.dateKey}
                      className={`h-3.5 w-3.5 rounded-[3px] ${heatClass(day.level)}`}
                      title={`${day.dateKey}: ${day.count} activity point${day.count === 1 ? "" : "s"}`}
                    />
                  ))}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
                  <span>
                    {snapshot.totalActivityPoints} pts, Best:{" "}
                    <strong className="text-foreground">{snapshot.longestStreak}d</strong>
                  </span>
                  <div className="flex items-center gap-1">
                    <span>Less</span>
                    {[0, 1, 2, 3, 4].map((l) => (
                      <span key={l} className={`h-2.5 w-2.5 rounded-[2px] ${heatClass(l)}`} />
                    ))}
                    <span>More</span>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex h-24 items-center justify-center text-xs text-muted-foreground">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-brand" /> Loading heatmap...
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 5. BOTTOM SYMMETRICAL 3-CARD ROW: CAREER BLUEPRINT | OPPORTUNITIES & MENTORSHIP | RECENT ACTIVITY */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Card 1: Career Blueprint / Stream Discovery */}
        {firebaseUser && snapshot ? (
          <div className="flex flex-col justify-between rounded-xl border bg-card p-5 space-y-3.5">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 font-heading text-sm font-bold">
                  <Compass className="h-4 w-4 text-brand" />
                  {segment === "jss"
                    ? "Stream Discovery"
                    : segment === "ss"
                      ? "Career & Universities"
                      : segment === "undergraduate"
                        ? "Specialization Roadmap"
                        : "Career Positioning"}
                </h2>
                <Link href="/career" className="text-xs font-semibold text-brand hover:underline">
                  {snapshot.careerSummary ? "View Dossier →" : "Assess →"}
                </Link>
              </div>

              {snapshot.careerSummary ? (
                <div className="space-y-2.5">
                  <div className="rounded-lg border bg-background p-3.5">
                    <p className="text-xs font-semibold text-muted-foreground">
                      #1 Recommended Path
                    </p>
                    <p className="mt-1 truncate text-sm font-bold">
                      {snapshot.careerSummary.topMatchTitle}
                    </p>
                    <p className="mt-0.5 text-xs font-semibold text-highlight tabular-nums">
                      {snapshot.careerSummary.topMatchScore}% AI Fit Score
                    </p>
                  </div>
                  <div className="rounded-lg border bg-background p-3.5">
                    <p className="text-xs font-semibold text-muted-foreground">
                      {segment === "jss" ? "Recommended SS Stream" : "Career DNA Archetype"}
                    </p>
                    <p className="mt-1 truncate text-xs font-bold">
                      {segment === "jss" && snapshot.careerSummary.recommendedStream
                        ? snapshot.careerSummary.recommendedStream
                        : snapshot.careerSummary.archetype || "Strategic Builder"}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {segment === "jss" && snapshot.careerSummary.backupStream
                        ? `Backup: ${snapshot.careerSummary.backupStream}`
                        : "Subject combos, universities & coach Q&A"}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-dashed bg-background p-4 text-xs text-muted-foreground">
                  {segment === "jss"
                    ? "Discover whether Science, Art, Commercial, or Humanities fits you best."
                    : segment === "ss"
                      ? "See 6 matched careers, WAEC/JAMB subject combinations, and target universities."
                      : segment === "undergraduate"
                        ? "Map discipline specializations, salary bands & portfolio projects."
                        : "Get a career transition roadmap, certifications & venture ideas."}
                </div>
              )}
            </div>

            <Link
              href="/career"
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-dark"
            >
              {snapshot.careerSummary ? "Open Career Blueprint" : "Start Career Assessment"}{" "}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        ) : (
          <div className="rounded-xl border bg-card p-5 space-y-3">
            <h2 className="flex items-center gap-2 font-heading text-sm font-bold">
              <Compass className="h-4 w-4 text-brand" /> AI Career Advisor
            </h2>
            <p className="text-xs text-muted-foreground">
              Sign in to map your Career DNA, subject combinations, and 5-year career outlook.
            </p>
          </div>
        )}

        {/* Card 2: Stage-Matched Opportunities & Mentorship */}
        <div className="rounded-xl border bg-card p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-heading text-sm font-bold">
              <Award className="h-4 w-4 text-highlight" />
              {segment === "jss"
                ? "Competitions & Awards"
                : segment === "ss"
                  ? "Scholarships & Awards"
                  : segment === "undergraduate"
                    ? "Scholarships & SIWES"
                    : "Fellowships & Grants"}
            </h2>
            <Link href="/opportunities" className="text-xs font-semibold text-brand hover:underline">
              Browse All →
            </Link>
          </div>

          <div className="space-y-2">
            {oppsLoading ? (
              <div className="flex items-center justify-center py-6 text-xs text-muted-foreground">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-brand" /> Loading
                opportunities...
              </div>
            ) : oppsError ? (
              <p className="text-xs text-danger">{oppsError}</p>
            ) : orderedOpportunities.length === 0 ? (
              <p className="text-xs text-muted-foreground">No active opportunities right now.</p>
            ) : (
              orderedOpportunities.slice(0, 3).map((opp) => (
                <Link
                  key={opp.id}
                  href="/opportunities"
                  className="block rounded-lg border bg-background p-3 transition-colors hover:border-brand/50"
                >
                  <p className="line-clamp-1 text-xs font-bold">{opp.title}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground tabular-nums">
                    <span>
                      {[opp.fundType || opp.fundingType, opp.country]
                        .filter(Boolean)
                        .join(", ") || opp.organization}
                    </span>
                    <span className="inline-flex items-center gap-1 text-brand">
                      <Calendar className="h-3 w-3" /> {formatDeadline(opp.deadline)}
                    </span>
                  </div>
                </Link>
              ))
            )}
          </div>
        </div>

        {/* Card 3: Cross-AI Activity Timeline (Desktop & Tablet Focus) */}
        <div className="hidden rounded-xl border bg-card p-5 space-y-3.5 sm:block">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-heading text-sm font-bold">
              <TrendingUp className="h-4 w-4 text-brand" /> Cross-AI Activity
            </h2>
            {firebaseUser && snapshot && (
              <button
                type="button"
                onClick={() => setReportModalOpen(true)}
                className="text-xs font-semibold text-brand hover:underline"
              >
                Full Report →
              </button>
            )}
          </div>

          {!firebaseUser ? (
            <p className="text-xs text-muted-foreground">
              Sign in to see your unified timeline across all Akeko+ AI tools.
            </p>
          ) : snapshot && snapshot.timeline.length > 0 ? (
            <div className="space-y-2">
              {snapshot.timeline.slice(0, 4).map((ev) => (
                <Link
                  key={ev.id}
                  href={ev.href}
                  className="flex min-h-[44px] items-center justify-between gap-2.5 rounded-lg border bg-background px-3 py-2.5 transition-colors hover:border-brand/50"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold">{ev.title}</p>
                    <p className="truncate text-xs text-muted-foreground tabular-nums">
                      {ev.detail} ({ev.dateLabel})
                    </p>
                  </div>
                  {ev.badge && (
                    <span className="shrink-0 rounded-md bg-brand-light px-2 py-0.5 text-xs font-semibold text-brand">
                      {ev.badge}
                    </span>
                  )}
                </Link>
              ))}
            </div>
          ) : (
            <div className="rounded-lg border border-dashed bg-background p-6 text-center text-xs text-muted-foreground">
              <BookOpen className="mx-auto mb-2 h-5 w-5 text-muted-foreground/50" />
              Your completed CBT mocks, AI Tutor topics, study blocks, and group tests will appear
              here automatically.
            </div>
          )}
        </div>
      </div>

      {/* View All Subjects / Weakness Radar Modal */}
      {weaknessModalOpen && snapshot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border bg-card">
            <div className="flex items-center justify-between border-b px-5 py-4">
              <div>
                <h2 className="font-heading text-base font-bold">
                  {segment === "undergraduate"
                    ? "All Semester Courses Mastery"
                    : segment === "graduate"
                      ? "All Tracked Skills & Certifications"
                      : "All Subjects Readiness & Weakness Radar"}
                </h2>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {snapshot.subjectMastery.length} subjects/tracks sorted by priority focus
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWeaknessModalOpen(false)}
                aria-label="Close subjects modal"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border bg-background p-2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 space-y-2.5 overflow-y-auto p-5">
              {snapshot.subjectMastery.map((row) => (
                <div
                  key={row.subject}
                  className="flex flex-col justify-between gap-3 rounded-lg border bg-background p-3.5 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-xs font-bold">{row.subject}</p>
                      {row.status === "needs_focus" && (
                        <span className="rounded-md bg-danger/15 px-2 py-0.5 text-xs font-semibold text-danger">
                          Priority Focus
                        </span>
                      )}
                      {row.status === "strong" && (
                        <span className="rounded-md bg-highlight/15 px-2 py-0.5 text-xs font-semibold text-highlight">
                          Strong
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                        <div
                          className={`h-full rounded-full ${masteryBarColor(row.status)}`}
                          style={{ width: `${row.masteryPercent ?? 6}%` }}
                        />
                      </div>
                      <span className="w-10 text-right text-xs font-bold tabular-nums">
                        {row.masteryPercent !== null ? `${row.masteryPercent}%` : "New"}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {row.weakTopic
                        ? `Weak topic: ${row.weakTopic}`
                        : [
                            row.cbtAveragePercent !== null
                              ? `CBT Avg: ${row.cbtAveragePercent}%`
                              : null,
                            row.syllabusPercent !== null
                              ? `Syllabus: ${row.syllabusPercent}%`
                              : null,
                            row.cbtAveragePercent === null &&
                            row.syllabusPercent === null &&
                            row.ewmaPercent !== null
                              ? `Topic Mastery: ${row.ewmaPercent}%`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(" — ") || "Ready to practice"}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Link
                      href={row.tutorHref}
                      onClick={() => setWeaknessModalOpen(false)}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border bg-card px-2.5 py-1.5 text-xs font-semibold hover:border-brand hover:text-brand"
                    >
                      <Bot className="h-3.5 w-3.5 text-brand" /> AI Tutor
                    </Link>
                    {segment !== "graduate" && (
                      <Link
                        href={row.practiceHref}
                        onClick={() => setWeaknessModalOpen(false)}
                        className={`inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white ${
                          row.status === "needs_focus"
                            ? "bg-danger hover:opacity-90"
                            : "bg-brand hover:bg-brand-dark"
                        }`}
                      >
                        {row.status === "needs_focus" ? "Drill Weak" : "Quiz"}
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Printable & Shareable Weekly / Monthly AI Progress Report Modal */}
      {firebaseUser && snapshot && (
        <StudentProgressReportModal
          open={reportModalOpen}
          onClose={() => setReportModalOpen(false)}
          uid={firebaseUser.uid}
          profile={profile}
          stageLabel={stageLabel}
          snapshot={snapshot}
        />
      )}
    </div>
  );
}
