"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  GraduationCap,
  Bot,
  FileText,
  Compass,
  Award,
  Flame,
  ArrowRight,
  Sparkles,
  CheckCircle2,
  Clock,
  Target,
  Loader2,
  Calendar,
  BookOpenCheck,
  BellRing,
  Calculator,
  Kanban,
  Mic,
  Swords,
  Users,
  Briefcase,
} from "lucide-react";
import { useAuth } from "@/components/providers/app-providers";
import { formatDeadline } from "@/lib/utils";
import type { OpportunityItem } from "@/types/models";
import {
  getCareerDiscoveryNudge,
  getExamTrackProfile,
  getExperienceTrack,
  scoreOpportunityForUser,
  type QuickActionKey,
} from "@/config/experience-tracks";
import {
  fetchClosingSoonOpportunities,
  fetchDashboardLiveSnapshot,
  type DashboardLiveSnapshot,
} from "@/services/dashboard-web-service";
import {
  fetchStudentInvitedChallenges,
  fetchStudentScheduledExams,
  type PeerChallengeItem,
  type ScheduledExamItem,
} from "@/services/exam-web-service";

const ACTION_CATALOG: Record<
  QuickActionKey,
  {
    title: string;
    subtitle: string;
    href: string;
    icon: React.ComponentType<{ className?: string }>;
    color: string;
  }
> = {
  "/exam-prep": {
    title: "Launch JAMB / WAEC CBT",
    subtitle: "Timed single-subject & 4-subject /400 UTME Marathon",
    href: "/exam-prep",
    icon: GraduationCap,
    color: "bg-purple-500/10 text-purple-600 dark:text-purple-400",
  },
  "/tutor": {
    title: "Open AI Tutor Studio",
    subtitle: "Upload notes & learn in EN, YO, IG, HA, Pidgin",
    href: "/tutor",
    icon: Bot,
    color: "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400",
  },
  "/resume": {
    title: "Live ATS Resume Studio",
    subtitle: "Split-pane A4 builder & job match scorer",
    href: "/resume",
    icon: FileText,
    color: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
  },
  "/career": {
    title: "AI Career Advisor",
    subtitle: "Discover tailored pathways, specializations & roadmaps",
    href: "/career",
    icon: Compass,
    color: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  },
  "/learning": {
    title: "AI Syllabus & Study Goals",
    subtitle: "Generate topic roadmaps & daily accountability tasks",
    href: "/learning",
    icon: BookOpenCheck,
    color: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  },
  "/opportunities": {
    title: "Scholarships & Opportunities",
    subtitle: "Curated grants, internships, fellowships & jobs",
    href: "/opportunities",
    icon: Award,
    color: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  },
  "/cgpa": {
    title: "CGPA & Target Forecaster",
    subtitle: "Simulate 5.0 / 4.0 grades & plan your Honours class",
    href: "/cgpa",
    icon: Calculator,
    color: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
  },
  "/applications": {
    title: "Application Kanban Board",
    subtitle: "Track Saved → Drafting → Submitted → Interview → Offer",
    href: "/applications",
    icon: Kanban,
    color: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  },
  "/interview": {
    title: "AI Mock Interview Coach",
    subtitle: "Voice Q&A + 0–100 panel rubric scoring",
    href: "/interview",
    icon: Mic,
    color: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
  },
  "/mentors": {
    title: "Connect With Mentors",
    subtitle: "1-on-1 guidance matched to your career track",
    href: "/mentors",
    icon: Users,
    color: "bg-teal-500/10 text-teal-600 dark:text-teal-400",
  },
};

function heatClass(level: number) {
  switch (level) {
    case 4:
      return "bg-emerald-500";
    case 3:
      return "bg-emerald-500/75";
    case 2:
      return "bg-emerald-500/45";
    case 1:
      return "bg-emerald-500/20";
    default:
      return "bg-muted";
  }
}

export default function DashboardPage() {
  const { firebaseUser, profile, loading: authLoading } = useAuth();
  const firstName = (profile?.fullName || "Scholar").split(" ")[0];

  const track = useMemo(() => getExperienceTrack(profile), [profile]);
  const examTrack = useMemo(() => getExamTrackProfile(profile), [profile]);
  const careerNudge = useMemo(() => getCareerDiscoveryNudge(profile), [profile]);
  const orderedActions = useMemo(
    () =>
      track.quickActionOrder.map((key) => {
        const item = ACTION_CATALOG[key];
        if (key === "/exam-prep") {
          return {
            ...item,
            title: examTrack.dashboardActionTitle,
            subtitle: examTrack.dashboardActionSubtitle,
          };
        }
        return item;
      }),
    [track, examTrack]
  );

  const [snapshot, setSnapshot] = useState<DashboardLiveSnapshot | null>(null);
  const [snapLoading, setSnapLoading] = useState(false);
  const [snapError, setSnapError] = useState<string | null>(null);
  const [scheduledExams, setScheduledExams] = useState<ScheduledExamItem[]>([]);
  const [invitedChallenges, setInvitedChallenges] = useState<PeerChallengeItem[]>([]);

  const [opportunities, setOpportunities] = useState<OpportunityItem[]>([]);
  const [oppsLoading, setOppsLoading] = useState(true);
  const [oppsError, setOppsError] = useState<string | null>(null);

  const orderedOpportunities = useMemo(() => {
    if (!profile?.educationLevel) return opportunities.slice(0, 4);
    return [...opportunities]
      .sort(
        (a, b) => scoreOpportunityForUser(b, profile) - scoreOpportunityForUser(a, profile)
      )
      .slice(0, 4);
  }, [opportunities, profile]);

  useEffect(() => {
    setOppsLoading(true);
    setOppsError(null);
    fetchClosingSoonOpportunities(16)
      .then((list) => setOpportunities(list))
      .catch((err: unknown) =>
        setOppsError(
          err instanceof Error ? err.message : "Could not load opportunities."
        )
      )
      .finally(() => setOppsLoading(false));
  }, []);

  useEffect(() => {
    if (!firebaseUser) {
      setSnapshot(null);
      setScheduledExams([]);
      return;
    }
    setSnapLoading(true);
    setSnapError(null);
    fetchDashboardLiveSnapshot(firebaseUser.uid)
      .then((data) => setSnapshot(data))
      .catch((err: unknown) =>
        setSnapError(
          err instanceof Error ? err.message : "Could not load your study activity."
        )
      )
      .finally(() => setSnapLoading(false));

    fetchStudentScheduledExams(firebaseUser.uid)
      .then((list) => setScheduledExams(list))
      .catch(() => setScheduledExams([]));

    fetchStudentInvitedChallenges(firebaseUser.uid)
      .then((list) => setInvitedChallenges(list))
      .catch(() => setInvitedChallenges([]));
  }, [firebaseUser]);

  const activeInvitedChallenges = useMemo(() => {
    if (!firebaseUser) return [];
    const now = Date.now();
    return invitedChallenges.filter((ch) => {
      if (ch.status !== "active") return false;
      const done = ch.entries.some((e) => e.uid === firebaseUser.uid);
      const expired = ch.availableUntilMs > 0 && ch.availableUntilMs < now;
      return !done && !expired;
    });
  }, [invitedChallenges, firebaseUser]);

  const activeAssignedExams = useMemo(() => {
    if (!firebaseUser) return [];
    const now = Date.now();
    return scheduledExams
      .filter((ex) => {
        const done = Boolean(ex.submissions[firebaseUser.uid]);
        const expired = ex.availableUntilMs > 0 && ex.availableUntilMs < now;
        return !done && !expired;
      })
      .sort((a, b) => a.availableUntilMs - b.availableUntilMs);
  }, [scheduledExams, firebaseUser]);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Scheduled / Assigned Exam Notification Banner (School or Parent Timed/AI-Assisted Exams) */}
      {activeAssignedExams.length > 0 && (
        <div className="space-y-2.5 rounded-2xl border border-brand/35 bg-gradient-to-r from-brand/15 via-card to-card px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand/20 text-brand">
                <BellRing className="h-4 w-4" />
              </div>
              <div>
                <p className="font-heading text-sm font-extrabold text-foreground">
                  {activeAssignedExams.length === 1
                    ? `Scheduled Exam Assigned: ${activeAssignedExams[0].title}`
                    : `${activeAssignedExams.length} Scheduled Exams Waiting for You`}
                </p>
                <p className="text-xs text-muted-foreground">
                  {activeAssignedExams[0].sourceLabel} · {activeAssignedExams[0].subject} ·{" "}
                  {activeAssignedExams[0].pacingMode === "ai_assisted"
                    ? "AI-Assisted Exam"
                    : `Timed CBT (${activeAssignedExams[0].durationMinutes}m)`}{" "}
                  · Due{" "}
                  {new Date(activeAssignedExams[0].availableUntilMs).toLocaleDateString("en-NG", {
                    month: "short",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {activeAssignedExams[0].availableFromMs <= Date.now() ? (
                <Link
                  href={`/exam-prep?scheduledExamId=${encodeURIComponent(
                    activeAssignedExams[0].id
                  )}`}
                  className="ai-gradient-bg inline-flex shrink-0 items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-white shadow-sm"
                >
                  Take Scheduled Exam <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              ) : (
                <Link
                  href="/exam-prep"
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border bg-background px-4 py-2 text-xs font-bold hover:border-brand"
                >
                  View Schedule <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              )}
            </div>
          </div>
          {activeAssignedExams.length > 1 && (
            <div className="flex flex-wrap gap-2 border-t pt-2.5">
              {activeAssignedExams.slice(1, 4).map((ex) => (
                <Link
                  key={ex.id}
                  href={`/exam-prep?scheduledExamId=${encodeURIComponent(ex.id)}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3 py-1.5 text-[11px] font-bold hover:border-brand"
                >
                  <Clock className="h-3 w-3 text-brand" />
                  {ex.title} ({ex.subject})
                </Link>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Invited Peer / Class Challenges Notification Banner */}
      {activeInvitedChallenges.length > 0 && (
        <div className="space-y-2.5 rounded-2xl border border-indigo-500/35 bg-gradient-to-r from-indigo-500/15 via-card to-card px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-500">
                <Swords className="h-4 w-4" />
              </div>
              <div>
                <p className="font-heading text-sm font-extrabold text-foreground">
                  {activeInvitedChallenges.length === 1
                    ? `Class Challenge Invite: ${activeInvitedChallenges[0].title}`
                    : `${activeInvitedChallenges.length} Class / Admin Challenges Waiting`}
                </p>
                <p className="text-xs text-muted-foreground">
                  {activeInvitedChallenges[0].sourceLabel} · {activeInvitedChallenges[0].subject} ·{" "}
                  Code{" "}
                  <span className="font-mono font-extrabold text-foreground">
                    {activeInvitedChallenges[0].code}
                  </span>{" "}
                  ·{" "}
                  {activeInvitedChallenges[0].rules.pacingMode === "practice"
                    ? "Practice"
                    : `Timed ${activeInvitedChallenges[0].durationMinutes}m`}
                </p>
              </div>
            </div>
            <Link
              href={`/exam-prep?challenge=${encodeURIComponent(activeInvitedChallenges[0].code)}`}
              className="ai-gradient-bg inline-flex shrink-0 items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-white shadow-sm"
            >
              Accept Challenge <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {activeInvitedChallenges.length > 1 && (
            <div className="flex flex-wrap gap-2 border-t pt-2.5">
              {activeInvitedChallenges.slice(1, 4).map((ch) => (
                <Link
                  key={ch.code}
                  href={`/exam-prep?challenge=${encodeURIComponent(ch.code)}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3 py-1.5 text-[11px] font-bold hover:border-indigo-500"
                >
                  <Swords className="h-3 w-3 text-indigo-500" />
                  {ch.title} ({ch.code})
                </Link>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Automatic Career Advisor Notification Banner (SS without Career Path OR Tertiary without Specialization) */}
      {careerNudge && (
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-5 py-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-700 dark:text-amber-300">
              <BellRing className="h-4 w-4" />
            </div>
            <div>
              <p className="font-heading text-sm font-extrabold text-foreground">
                {careerNudge.title}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">{careerNudge.message}</p>
            </div>
          </div>
          <Link
            href={careerNudge.href}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-sm hover:bg-amber-400"
          >
            {careerNudge.ctaLabel} <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      {/* Adaptive Welcome Header */}
      <div className="flex flex-col justify-between gap-4 rounded-3xl border bg-card p-6 sm:flex-row sm:items-center">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-brand-light px-3 py-1 text-xs font-bold text-brand">
            <Sparkles className="h-3.5 w-3.5" /> {track.badge}
          </div>
          <h1 className="mt-2 font-heading text-2xl font-extrabold sm:text-3xl">
            Welcome back, {firstName}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{track.subtitle}</p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Link
            href={track.primaryCta.href}
            className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-brand-dark"
          >
            {track.primaryCta.label} <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href={track.secondaryCta.href}
            className="ai-gradient-bg inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-white shadow-sm"
          >
            {track.secondaryCta.label}
          </Link>
        </div>
      </div>

      {/* Level-Specific Life-Stage Priority Strip & Quick Launch Chips */}
      {profile?.educationLevel && (
        <div className="space-y-3 rounded-2xl border bg-card px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-brand">
                {track.subStage} · Priority Focus
              </p>
              <p className="text-sm font-bold text-foreground">{track.priorityTitle}</p>
              <p className="text-xs text-muted-foreground">{track.priorityTip}</p>
            </div>
            {track.level === "Undergraduate" && (
              <div className="flex flex-wrap gap-2">
                <Link
                  href="/cgpa"
                  className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3 py-1.5 text-xs font-bold hover:border-brand hover:text-brand"
                >
                  <Calculator className="h-3.5 w-3.5 text-brand" /> CGPA Forecaster
                </Link>
                <Link
                  href="/applications"
                  className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3 py-1.5 text-xs font-bold hover:border-brand hover:text-brand"
                >
                  <Kanban className="h-3.5 w-3.5 text-brand" /> App Tracker
                </Link>
              </div>
            )}
            {track.level === "Graduate" && (
              <div className="flex flex-wrap gap-2">
                <Link
                  href="/interview"
                  className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3 py-1.5 text-xs font-bold hover:border-brand hover:text-brand"
                >
                  <Mic className="h-3.5 w-3.5 text-brand" /> Mock Panel
                </Link>
                <Link
                  href="/applications"
                  className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3 py-1.5 text-xs font-bold hover:border-brand hover:text-brand"
                >
                  <Briefcase className="h-3.5 w-3.5 text-brand" /> Pipeline Kanban
                </Link>
              </div>
            )}
          </div>

          {track.level === "Secondary" &&
            profile.currentSubjects &&
            profile.currentSubjects.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-muted-foreground">
                  Your {profile.academicStream || ""} Subjects:
                </span>
                {profile.currentSubjects.map((subj) => (
                  <Link
                    key={subj}
                    href={`/tutor?subject=${encodeURIComponent(subj)}`}
                    className="rounded-full border bg-background px-3 py-1 text-xs font-semibold transition hover:border-brand hover:text-brand"
                  >
                    {subj} · AI Tutor
                  </Link>
                ))}
              </div>
            )}

          {track.level === "Undergraduate" && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-muted-foreground">
                Your Current Courses:
              </span>
              {profile.currentCourses && profile.currentCourses.length > 0 ? (
                profile.currentCourses.map((course) => (
                  <Link
                    key={course}
                    href={`/tutor?subject=${encodeURIComponent(
                      profile.discipline || course
                    )}&topic=${encodeURIComponent(course)}`}
                    className="rounded-full border bg-background px-3 py-1 text-xs font-semibold transition hover:border-brand hover:text-brand"
                  >
                    {course}
                  </Link>
                ))
              ) : (
                <Link href="/onboarding" className="text-xs font-semibold text-brand hover:underline">
                  + Add your current semester courses for tailored AI tutoring
                </Link>
              )}
            </div>
          )}

          {track.level === "Graduate" && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-muted-foreground">Your Career Profile:</span>
              {profile.targetRole && (
                <Link
                  href={`/resume?targetRole=${encodeURIComponent(profile.targetRole)}`}
                  className="rounded-full bg-brand-light px-3 py-1 text-xs font-bold text-brand"
                >
                  Target: {profile.targetRole}
                </Link>
              )}
              {(profile.skills || []).slice(0, 6).map((skill) => (
                <span
                  key={skill}
                  className="rounded-full border bg-background px-3 py-1 text-xs font-medium text-muted-foreground"
                >
                  {skill}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 12-Column Bento Grid */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Adaptive Quick Launch Actions + Live Exam Sessions (8 cols) */}
        <div className="space-y-4 lg:col-span-8">
          <div className="grid gap-4 sm:grid-cols-2">
            {orderedActions.map((action) => {
              const Icon = action.icon;
              return (
                <Link
                  key={action.href}
                  href={action.href}
                  className="group flex items-start gap-4 rounded-2xl border bg-card p-5 transition hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-md"
                >
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${action.color}`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 className="font-heading text-base font-bold group-hover:text-brand">
                      {action.title}
                    </h2>
                    <p className="mt-1 text-xs text-muted-foreground">{action.subtitle}</p>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition group-hover:translate-x-1 group-hover:text-brand" />
                </Link>
              );
            })}
          </div>

          {firebaseUser && track.level === "Secondary" && (
            <div className="rounded-2xl border bg-card p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-heading text-sm font-bold">
                  <GraduationCap className="h-4 w-4 text-purple-500" /> Recent Exam Prep Sessions
                </h2>
                <Link href="/exam-prep" className="text-xs font-semibold text-brand hover:underline">
                  Practice CBT
                </Link>
              </div>
              {snapLoading ? (
                <div className="flex items-center gap-2 py-3 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading sessions...
                </div>
              ) : snapshot && snapshot.recentExams.length > 0 ? (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {snapshot.recentExams.map((ex) => (
                    <Link
                      key={ex.id}
                      href="/exam-prep"
                      className="flex items-center justify-between rounded-xl border bg-background p-3 hover:border-brand/40"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold">
                          {ex.examType} · {ex.subject}
                        </p>
                        <p className="text-[11px] text-muted-foreground capitalize">
                          {ex.status.replace("_", " ")}
                          {ex.score !== undefined && ex.total ? ` · ${ex.score}/${ex.total}` : ""}
                        </p>
                      </div>
                      <span className="rounded-full bg-brand-light px-2.5 py-0.5 text-[11px] font-bold text-brand">
                        {ex.progressPercent}%
                      </span>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {examTrack.recentEmptyCopy}
                </p>
              )}
            </div>
          )}

          {firebaseUser && track.level === "Undergraduate" && (
            <div className="rounded-2xl border bg-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-heading text-sm font-bold">
                  <Calculator className="h-4 w-4 text-indigo-500" /> Academic &amp; Career Milestones
                </h2>
                <Link href="/cgpa" className="text-xs font-semibold text-brand hover:underline">
                  Open CGPA Forecaster
                </Link>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border bg-background p-3">
                  <p className="text-[11px] text-muted-foreground">Institution &amp; Level</p>
                  <p className="mt-0.5 truncate text-xs font-bold">
                    {profile?.institution || "Higher Education"} · {profile?.currentLevel || "Student"}
                  </p>
                </div>
                <div className="rounded-xl border bg-background p-3">
                  <p className="text-[11px] text-muted-foreground">Registered Courses</p>
                  <p className="mt-0.5 text-xs font-bold">
                    {(profile?.currentCourses || []).length} Semester Courses
                  </p>
                </div>
                <div className="rounded-xl border bg-background p-3">
                  <p className="text-[11px] text-muted-foreground">Specialization</p>
                  <p className="mt-0.5 truncate text-xs font-bold">
                    {profile?.specialization || "Explore via Career Advisor"}
                  </p>
                </div>
              </div>
            </div>
          )}

          {firebaseUser && track.level === "Graduate" && (
            <div className="rounded-2xl border bg-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-heading text-sm font-bold">
                  <Briefcase className="h-4 w-4 text-brand" /> Career &amp; Fellowship Launchpad
                </h2>
                <Link href="/resume" className="text-xs font-semibold text-brand hover:underline">
                  Audit Resume
                </Link>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border bg-background p-3">
                  <p className="text-[11px] text-muted-foreground">Primary Focus</p>
                  <p className="mt-0.5 truncate text-xs font-bold">
                    {profile?.primaryGoal || "Career Growth"}
                  </p>
                </div>
                <div className="rounded-xl border bg-background p-3">
                  <p className="text-[11px] text-muted-foreground">Current Status</p>
                  <p className="mt-0.5 truncate text-xs font-bold">
                    {profile?.currentJobTitle || profile?.employmentStatus || "Graduate"}
                  </p>
                </div>
                <div className="rounded-xl border bg-background p-3">
                  <p className="text-[11px] text-muted-foreground">Skills Tagged</p>
                  <p className="mt-0.5 text-xs font-bold">
                    {(profile?.skills || []).length} Skills Ready for ATS
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Today's Focus Card — Live from studyGoals + tasks (4 cols) */}
        <div className="flex flex-col rounded-2xl border bg-card p-5 lg:col-span-4">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-heading text-base font-bold">
              <Target className="h-4 w-4 text-brand" /> Today&apos;s Focus
            </h2>
            <Link href="/learning" className="text-xs font-semibold text-brand hover:underline">
              All Goals
            </Link>
          </div>

          <div className="mt-4 flex-1 space-y-3">
            {!authLoading && !firebaseUser ? (
              <div className="rounded-xl border border-dashed bg-background p-4 text-center space-y-2">
                <p className="text-xs text-muted-foreground">
                  Sign in to view your active <code className="font-mono">studyGoals</code> and
                  scheduled study tasks.
                </p>
                <Link href="/sign-in" className="inline-block text-xs font-bold text-brand underline">
                  Sign In
                </Link>
              </div>
            ) : snapLoading ? (
              <div className="flex items-center justify-center py-8 text-xs text-muted-foreground">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-brand" /> Loading goals...
              </div>
            ) : snapError ? (
              <p className="text-xs text-red-500">{snapError}</p>
            ) : snapshot && snapshot.focusTasks.length > 0 ? (
              snapshot.focusTasks.map((item) => {
                const done = item.status === "completed";
                return (
                  <Link
                    key={item.id}
                    href="/learning"
                    className="flex items-start gap-3 rounded-xl border bg-background p-3 transition hover:border-brand/40"
                  >
                    <CheckCircle2
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        done ? "text-emerald-500" : "text-muted-foreground/40"
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-xs font-semibold ${
                          done ? "line-through text-muted-foreground" : "text-foreground"
                        }`}
                      >
                        {item.title}
                      </p>
                      <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                        <Clock className="h-3 w-3" /> {item.goalTitle} · {item.dueLabel}
                      </p>
                    </div>
                  </Link>
                );
              })
            ) : (
              <div className="rounded-xl border border-dashed bg-background p-5 text-center space-y-2">
                <p className="text-xs font-semibold">No active study goals yet</p>
                <p className="text-[11px] text-muted-foreground">
                  Create a goal or AI syllabus tailored to your {track.level.toLowerCase()} track.
                </p>
                <Link
                  href="/learning"
                  className="inline-flex rounded-lg bg-brand px-3.5 py-1.5 text-[11px] font-bold text-white"
                >
                  Create Study Goal
                </Link>
              </div>
            )}
          </div>
        </div>

        {/* Live Study Consistency Heatmap (7 cols) */}
        <div className="rounded-2xl border bg-card p-6 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="flex items-center gap-2 font-heading text-base font-bold">
                <Flame className="h-4 w-4 text-orange-500" /> Study Consistency Heatmap
              </h2>
              <p className="text-xs text-muted-foreground">
                Live 14-week activity from completed <code className="font-mono">study_tasks</code>{" "}
                &amp; <code className="font-mono">exam_prep</code> sessions
              </p>
            </div>
            <span className="rounded-full bg-orange-500/10 px-3 py-1 text-xs font-bold text-orange-600 dark:text-orange-400">
              {firebaseUser ? `${snapshot?.currentStreak ?? 0} Day Streak` : "Sign in to track"}
            </span>
          </div>

          {!authLoading && !firebaseUser ? (
            <div className="rounded-2xl border border-dashed bg-background p-8 text-center text-xs text-muted-foreground">
              Sign in to view your real study streak and 14-week activity heatmap.
            </div>
          ) : snapLoading ? (
            <div className="flex h-32 items-center justify-center text-xs text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-brand" /> Loading study history...
            </div>
          ) : snapshot ? (
            <>
              <div className="grid grid-flow-col grid-rows-7 gap-1.5 overflow-x-auto pb-2">
                {snapshot.heatmapDays.map((day) => (
                  <div
                    key={day.dateKey}
                    className={`h-4 w-4 rounded-[4px] ${heatClass(day.level)}`}
                    title={`${day.dateKey}: ${day.count} activity point${day.count === 1 ? "" : "s"}`}
                  />
                ))}
              </div>

              <div className="mt-3 flex items-center justify-between text-[11px] text-muted-foreground">
                <span>{snapshot.totalActivityPoints} total activity points in last 14 weeks</span>
                <div className="flex items-center gap-1.5">
                  <span>Less</span>
                  {[0, 1, 2, 3, 4].map((l) => (
                    <span key={l} className={`h-3 w-3 rounded-[3px] ${heatClass(l)}`} />
                  ))}
                  <span>More</span>
                </div>
              </div>
            </>
          ) : null}
        </div>

        {/* Live Closing Soon Opportunities (Matched to User Stage, 5 cols) */}
        <div className="flex flex-col rounded-2xl border bg-card p-6 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-heading text-base font-bold">
              <Award className="h-4 w-4 text-emerald-500" />{" "}
              {profile?.educationLevel
                ? `Recommended for ${track.level}`
                : "Closing Soon Opportunities"}
            </h2>
            <Link href="/opportunities" className="text-xs font-semibold text-brand hover:underline">
              Browse All
            </Link>
          </div>

          <div className="space-y-3">
            {oppsLoading ? (
              <div className="flex items-center justify-center py-8 text-xs text-muted-foreground">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-brand" /> Loading opportunities...
              </div>
            ) : oppsError ? (
              <p className="text-xs text-red-500">{oppsError}</p>
            ) : orderedOpportunities.length === 0 ? (
              <div className="rounded-xl border border-dashed bg-background p-5 text-center text-xs text-muted-foreground">
                No active opportunities found in Firestore right now.
              </div>
            ) : (
              orderedOpportunities.map((opp) => (
                <Link
                  key={opp.id}
                  href="/opportunities"
                  className="block rounded-xl border bg-background p-3.5 transition hover:border-brand/40"
                >
                  <p className="line-clamp-1 text-sm font-bold text-foreground">{opp.title}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                    <span>
                      {[opp.fundType || opp.fundingType, opp.level || opp.degreeLevel, opp.country]
                        .filter(Boolean)
                        .join(" · ") || opp.organization}
                    </span>
                    <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                      <Calendar className="h-3 w-3" /> {formatDeadline(opp.deadline)}
                    </span>
                  </div>
                </Link>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
