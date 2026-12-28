"use client";

import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  Timestamp,
  where,
} from "firebase/firestore";
import { callCloudFunction, getFirebaseDb } from "@/lib/firebase/client";
import type { AkekoUser, OpportunityItem } from "@/types/models";
import {
  getStudyPlannerTrack,
  normalizeEducationLevel,
} from "@/config/experience-tracks";
import {
  fetchMistakeVault,
  fetchStudentInvitedChallenges,
  fetchStudentScheduledExams,
  fetchStudentStrengthsAndWeaknesses,
  type MistakeVaultItem,
  type PeerChallengeItem,
  type ScheduledExamItem,
  type StudentWeaknessItem,
} from "@/services/exam-web-service";
import {
  fetchUserStudyGoals,
  type WebStudyGoal,
  type WebStudyTask,
  type StudyTaskActivityType,
} from "@/services/learning-web-service";
import {
  fetchStudentSyllabuses,
  type StudentSyllabusInstance,
} from "@/services/syllabus-tutor-web-service";
import {
  fetchRecentTutorSessions,
  type TutorSessionMeta,
} from "@/services/tutor-web-service";
import { fetchUserLatestCareerSummary } from "@/services/career-web-service";
import {
  fetchCommunityHubs,
  fetchGroupCbtTests,
  type WebCommunityHub,
} from "@/services/community-web-service";
import {
  fetchCgpaRecord,
  fetchPastMockInterviews,
  fetchTrackedApplications,
  fetchParentWeeklyDigests,
  type CgpaRecord,
  type SavedMockInterview,
  type TrackedApplication,
  type ParentWeeklyDigest,
} from "@/services/powerups-web-service";
import { listUserResumes, type WebResumeDocument } from "@/services/resume-web-service";
import {
  fetchUserMentorshipSessions,
  type WebMentorshipSession,
} from "@/services/mentorship-web-service";
import {
  fetchLinkedChildren,
  type HydratedChildProfile,
} from "@/services/parent-web-service";
import {
  fetchInstitutionBundle,
  type InstitutionBundle,
} from "@/services/institution-web-service";

export type StudentSegment = "jss" | "ss" | "undergraduate" | "graduate";
export type DashboardLifecycleState = "onboarding" | "urgent" | "remediation" | "momentum";

export interface DashboardFocusTask {
  id: string;
  taskId: string;
  goalId: string;
  title: string;
  goalTitle: string;
  subject: string;
  scheduledTime?: string;
  durationMinutes: number;
  status: "pending" | "completed" | "missed" | "skipped";
  dueLabel: string;
  dateKey: string;
  isOverdue: boolean;
  activityType: StudyTaskActivityType;
}

export interface DashboardRecentExam {
  id: string;
  examType: string;
  subject: string;
  status: string;
  /** Accurate score percentage (0..100) for completed exams; null when no answers/total */
  scorePercent: number | null;
  /** Completion progress percentage (0..100) for in-progress sessions */
  completionPercent: number;
  /** Backward-compatible numeric field reflecting real score% when completed */
  progressPercent: number;
  score: number;
  total: number;
  timestampMs: number;
  dateLabel: string;
}

export interface HeatmapDay {
  dateKey: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface SubjectMasteryRow {
  subject: string;
  masteryPercent: number | null;
  cbtAveragePercent: number | null;
  syllabusPercent: number | null;
  ewmaPercent: number | null;
  weakTopic: string | null;
  creditUnits?: number | null;
  status: "strong" | "building" | "needs_focus" | "not_started";
  tutorHref: string;
  practiceHref: string;
}

export interface DashboardActionItem {
  id: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  href?: string;
  actionKey?: "rebalance_overdue";
  tone: "urgent" | "remediation" | "ai" | "career" | "group";
  badge: string;
}

export interface DashboardStudyGroupPulse {
  joinedGroupsCount: number;
  groups: WebCommunityHub[];
  openGroupCbts: Array<{
    hubId: string;
    hubName: string;
    challenge: PeerChallengeItem;
    hoursRemaining: number | null;
  }>;
  completedGroupCbtsCount: number;
  bestGroupCbtPercent: number | null;
  adoptedSyllabusesCount: number;
}

export interface DashboardTimelineEvent {
  id: string;
  kind: "exam" | "tutor" | "task" | "interview" | "group_cbt";
  title: string;
  detail: string;
  timestampMs: number;
  dateLabel: string;
  href: string;
  badge?: string;
  tone: "emerald" | "brand" | "violet" | "amber" | "rose";
}

export interface DashboardCareerSnapshot {
  assessmentId: string;
  stage: StudentSegment;
  archetype?: string;
  topMatchTitle: string;
  topMatchScore: number;
  recommendedStream?: string | null;
  backupStream?: string | null;
}

export interface PeriodReportMetrics {
  days: 7 | 30;
  label: string;
  studyMinutes: number;
  tasksCompleted: number;
  activeDays: number;
  examsCompleted: number;
  examAveragePercent: number | null;
  tutorSessionsCount: number;
  mockInterviewsCount: number;
  groupCbtsCompleted: number;
}

export interface UnifiedDashboardSnapshot {
  segment: StudentSegment;
  lifecycleState: DashboardLifecycleState;

  // Daily Briefing & Actions
  briefingHeadline: string;
  briefingSummary: string;
  nextBestActions: DashboardActionItem[];
  onboardingChecklist: Array<{
    id: string;
    label: string;
    done: boolean;
    href: string;
  }>;

  // Study Planner & Rhythm
  activeGoals: WebStudyGoal[];
  activeGoalsCount: number;
  focusTasks: DashboardFocusTask[];
  overdueTasksCount: number;
  todayStudyMinutes: number;
  dailyStudyGoalMins: number;
  todayTasksDone: number;
  todayTasksTotal: number;
  crunchModeActive: boolean;

  // Exam Prep & Mastery
  recentExams: DashboardRecentExam[];
  completedExamsCount: number;
  averageExamPercent: number | null;
  examTrendDelta: number | null;
  strengths: StudentWeaknessItem[];
  weaknesses: StudentWeaknessItem[];
  mistakeVaultCount: number;
  mistakeVaultSample: MistakeVaultItem[];
  scheduledExams: ScheduledExamItem[];
  activeAssignedExams: ScheduledExamItem[];
  invitedChallenges: PeerChallengeItem[];
  activeInvitedChallenges: PeerChallengeItem[];

  // AI Tutor & Syllabuses
  syllabuses: StudentSyllabusInstance[];
  overallSyllabusPercent: number | null;
  totalSyllabusTopicsMastered: number;
  totalSyllabusTopics: number;
  recentTutorSessions: TutorSessionMeta[];

  // Subject / Course / Skill Mastery Matrix
  subjectMastery: SubjectMasteryRow[];

  // Career Advisor
  careerSummary: DashboardCareerSnapshot | null;

  // Study Groups & Timed CBTs
  studyGroups: DashboardStudyGroupPulse;

  // Undergraduate & Graduate Power-Ups
  cgpaRecord: CgpaRecord | null;
  computedCgpa: {
    currentCgpa: number;
    targetCgpa: number;
    scale: "5.0" | "4.0";
    requiredNextGpa: number | null;
    totalCourses: number;
    honoursLabel: string;
  } | null;
  resumes: WebResumeDocument[];
  bestAtsScore: number | null;
  mockInterviews: SavedMockInterview[];
  latestInterview: SavedMockInterview | null;
  applications: TrackedApplication[];
  applicationCounts: Record<"saved" | "drafting" | "submitted" | "interview" | "offer", number>;
  mentorshipSessions: WebMentorshipSession[];
  nextMentorshipSession: WebMentorshipSession | null;

  // Consistency Heatmap & Timeline
  heatmapDays: HeatmapDay[];
  currentStreak: number;
  longestStreak: number;
  streakShieldActive: boolean;
  totalActivityPoints: number;
  timeline: DashboardTimelineEvent[];

  // Period Metrics for Weekly (7d) & Monthly (30d) Progress Report
  weeklyMetrics: PeriodReportMetrics;
  monthlyMetrics: PeriodReportMetrics;
}

export interface DashboardLiveSnapshot {
  focusTasks: DashboardFocusTask[];
  activeGoalsCount: number;
  recentExams: DashboardRecentExam[];
  heatmapDays: HeatmapDay[];
  currentStreak: number;
  totalActivityPoints: number;
}

export interface StudentAiProgressReport {
  headline: string;
  executiveSummary: string;
  keyWins: string[];
  priorityFocusAreas: string[];
  nextWeekPlan: string[];
  parentOrMentorNote: string;
  readinessVerdict: string;
  generatedAtIso: string;
}

export interface RoleCommandSnapshot {
  role: string;
  // Parent
  linkedChildren: HydratedChildProfile[];
  latestParentDigest: ParentWeeklyDigest | null;
  // Institution
  institutionBundle: InstitutionBundle | null;
  // Mentor
  mentorSessions: WebMentorshipSession[];
  // Shared Community / Sponsor Groups managed or created
  ownedGroups: WebCommunityHub[];
  // Sponsor stats
  sponsorStats: {
    activeCodes: number;
    totalRedemptions: number;
    totalBeneficiaries: number;
  } | null;
}

function toDayKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseTsMs(raw: unknown): number {
  if (!raw) return 0;
  if (typeof raw === "number") return raw;
  if (typeof raw === "string") {
    const parsed = Date.parse(raw);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof raw === "object") {
    const o = raw as { toMillis?: () => number; toDate?: () => Date; seconds?: number };
    if (typeof o.toMillis === "function") return o.toMillis();
    if (typeof o.toDate === "function") return o.toDate().getTime();
    if (typeof o.seconds === "number") return o.seconds * 1000;
  }
  return 0;
}

function formatShortDate(ms: number): string {
  if (!ms) return "Recent";
  const now = Date.now();
  const diffHours = Math.floor((now - ms) / (1000 * 60 * 60));
  if (diffHours < 1) return "Just now";
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffHours < 48) return "Yesterday";
  return new Intl.DateTimeFormat("en-NG", { month: "short", day: "numeric" }).format(
    new Date(ms)
  );
}

function gradePoints(grade: string, scale: "5.0" | "4.0"): number {
  const g = grade.trim().toUpperCase();
  if (scale === "4.0") {
    if (g === "A" || g === "A+") return 4.0;
    if (g === "A-") return 3.7;
    if (g === "B+") return 3.3;
    if (g === "B") return 3.0;
    if (g === "B-") return 2.7;
    if (g === "C+") return 2.3;
    if (g === "C") return 2.0;
    if (g === "D") return 1.0;
    return 0;
  }
  if (g === "A") return 5.0;
  if (g === "B") return 4.0;
  if (g === "C") return 3.0;
  if (g === "D") return 2.0;
  if (g === "E") return 1.0;
  return 0;
}

function computeCgpaStats(record: CgpaRecord | null): UnifiedDashboardSnapshot["computedCgpa"] {
  if (!record) return null;
  const maxScale = record.scale === "4.0" ? 4.0 : 5.0;
  let semPoints = 0;
  let semUnits = 0;
  record.courses.forEach((c) => {
    const u = Number(c.units || 0);
    if (u > 0) {
      semUnits += u;
      semPoints += u * gradePoints(c.grade, record.scale);
    }
  });
  const totalUnits = Number(record.priorUnits || 0) + semUnits;
  const totalPoints = Number(record.priorCgpa || 0) * Number(record.priorUnits || 0) + semPoints;
  const currentCgpa =
    totalUnits > 0 ? Math.min(maxScale, Math.round((totalPoints / totalUnits) * 100) / 100) : 0;

  let requiredNextGpa: number | null = null;
  if (record.nextSemesterUnits > 0 && record.targetCgpa > 0) {
    const neededPoints =
      record.targetCgpa * (totalUnits + record.nextSemesterUnits) - totalPoints;
    requiredNextGpa = Math.round((neededPoints / record.nextSemesterUnits) * 100) / 100;
  }

  let honoursLabel = "Active Standing";
  if (record.scale === "5.0") {
    if (currentCgpa >= 4.5) honoursLabel = "First Class Honours";
    else if (currentCgpa >= 3.5) honoursLabel = "Second Class Upper (2:1)";
    else if (currentCgpa >= 2.4) honoursLabel = "Second Class Lower (2:2)";
    else if (currentCgpa > 0) honoursLabel = "Needs GPA Recovery";
  } else {
    if (currentCgpa >= 3.6) honoursLabel = "Summa / First Class Track";
    else if (currentCgpa >= 3.0) honoursLabel = "Upper Honours Track";
    else if (currentCgpa >= 2.0) honoursLabel = "Good Standing";
    else if (currentCgpa > 0) honoursLabel = "Needs GPA Recovery";
  }

  return {
    currentCgpa,
    targetCgpa: record.targetCgpa,
    scale: record.scale,
    requiredNextGpa,
    totalCourses: record.courses.length,
    honoursLabel,
  };
}

function resolveStudentSegment(profile: AkekoUser | null | undefined): StudentSegment {
  return getStudyPlannerTrack(profile).segment;
}

export async function fetchUnifiedDashboardSnapshot(
  uid: string,
  profile?: AkekoUser | null
): Promise<UnifiedDashboardSnapshot> {
  const db = getFirebaseDb();
  const segment = resolveStudentSegment(profile);
  const level = profile?.educationLevel
    ? normalizeEducationLevel(profile.educationLevel)
    : "Secondary";
  const includeHigherEdTools = level === "Undergraduate" || level === "Graduate";

  const now = new Date();
  const todayKey = toDayKey(now);
  const daysCount = 98; // 14 weeks
  const startDate = new Date(now);
  startDate.setDate(now.getDate() - (daysCount - 1));
  startDate.setHours(0, 0, 0, 0);
  const startTs = Timestamp.fromDate(startDate);
  const ms7d = now.getTime() - 7 * 24 * 60 * 60 * 1000;
  const ms30d = now.getTime() - 30 * 24 * 60 * 60 * 1000;

  // Fire all cross-AI telemetry queries in parallel (resilient via Promise.allSettled)
  const [
    userDocRes,
    goalsRes,
    completedTasksRes,
    examsRes,
    swRes,
    mistakeRes,
    scheduledRes,
    challengesRes,
    syllabusesRes,
    tutorSessionsRes,
    careerRes,
    hubsRes,
    cgpaRes,
    resumesRes,
    interviewsRes,
    appsRes,
    mentorshipRes,
  ] = await Promise.allSettled([
    getDoc(doc(db, "users", uid)),
    fetchUserStudyGoals(uid),
    getDocs(
      query(
        collection(db, "study_tasks"),
        where("userId", "==", uid),
        where("status", "==", "completed"),
        where("completedAt", ">=", startTs),
        limit(150)
      )
    ),
    getDocs(
      query(
        collection(db, "exam_prep", "sessions", "items"),
        where("user_id", "==", uid),
        orderBy("last_updated", "desc"),
        limit(40)
      )
    ),
    fetchStudentStrengthsAndWeaknesses(uid),
    fetchMistakeVault(uid),
    fetchStudentScheduledExams(uid),
    fetchStudentInvitedChallenges(uid),
    fetchStudentSyllabuses(uid),
    fetchRecentTutorSessions(uid),
    fetchUserLatestCareerSummary(uid),
    fetchCommunityHubs(uid),
    level === "Undergraduate" ? fetchCgpaRecord(uid) : Promise.resolve(null),
    includeHigherEdTools ? listUserResumes(uid) : Promise.resolve([] as WebResumeDocument[]),
    includeHigherEdTools ? fetchPastMockInterviews(uid) : Promise.resolve([] as SavedMockInterview[]),
    fetchTrackedApplications(uid),
    fetchUserMentorshipSessions(uid),
  ]);

  const userData =
    userDocRes.status === "fulfilled" && userDocRes.value.exists()
      ? (userDocRes.value.data() as Record<string, unknown>)
      : {};
  const dailyStudyGoalMins = Number(
    userData.dailyStudyGoalMins ||
      (segment === "jss" ? 20 : segment === "undergraduate" ? 45 : 30)
  );

  // 1. Study Goals & Tasks (with Today's Focus + Overdue + Daily Minutes)
  const allGoals: WebStudyGoal[] = goalsRes.status === "fulfilled" ? goalsRes.value : [];
  const activeGoals = allGoals.filter((g) => g.status === "active");
  const crunchModeActive = activeGoals.some((g) => g.crunchMode);

  const allGoalTasks: DashboardFocusTask[] = [];
  await Promise.all(
    activeGoals.slice(0, 6).map(async (g) => {
      try {
        const tSnap = await getDocs(
          query(collection(db, "studyGoals", g.id, "tasks"), limit(40))
        );
        tSnap.docs.forEach((td) => {
          const t = td.data() || {};
          const dtMs = parseTsMs(t.date) || parseTsMs(t.createdAt) || Date.now();
          const dt = new Date(dtMs);
          const dateKey = toDayKey(dt);
          const rawSt = String(t.status || "pending");
          const status: DashboardFocusTask["status"] =
            rawSt === "completed" || rawSt === "missed" || rawSt === "skipped"
              ? rawSt
              : "pending";
          const isOverdue = status === "pending" && dateKey < todayKey;
          const rawType = String(t.activityType || "topicStudy");
          const activityType: StudyTaskActivityType =
            rawType === "pastQuestions" ||
            rawType === "weaknessFocus" ||
            rawType === "notePractice"
              ? rawType
              : "topicStudy";
          allGoalTasks.push({
            id: `${g.id}_${td.id}`,
            taskId: td.id,
            goalId: g.id,
            title: String(t.title || t.topic || "Study Session"),
            goalTitle: g.title,
            subject: String(t.subject || g.subject || "General"),
            scheduledTime: t.scheduledTime ? String(t.scheduledTime) : g.preferredTime || "17:00",
            durationMinutes: Number(t.durationMinutes || g.dailyMinutes || 25),
            status,
            dateKey,
            isOverdue,
            dueLabel:
              dateKey === todayKey
                ? `Today · ${String(t.scheduledTime || g.preferredTime || "17:00")}`
                : isOverdue
                  ? `Overdue (${new Intl.DateTimeFormat("en-NG", { month: "short", day: "numeric" }).format(dt)})`
                  : new Intl.DateTimeFormat("en-NG", { month: "short", day: "numeric" }).format(dt),
            activityType,
          });
        });
      } catch {
        // Ignore single goal subcollection read failure
      }
    })
  );

  // Sort focus tasks: overdue pending first, then today pending, then upcoming, then today completed
  allGoalTasks.sort((a, b) => {
    const rank = (t: DashboardFocusTask) => {
      if (t.isOverdue) return 0;
      if (t.dateKey === todayKey && t.status === "pending") return 1;
      if (t.status === "pending") return 2;
      if (t.dateKey === todayKey && t.status === "completed") return 3;
      return 4;
    };
    const diff = rank(a) - rank(b);
    if (diff !== 0) return diff;
    return a.dateKey.localeCompare(b.dateKey);
  });

  const overdueTasksCount = allGoalTasks.filter((t) => t.isOverdue).length;
  const todayTasks = allGoalTasks.filter((t) => t.dateKey === todayKey);
  const todayTasksDone = todayTasks.filter((t) => t.status === "completed").length;
  const todayTasksTotal = todayTasks.length;
  const focusTasks = allGoalTasks
    .filter((t) => t.isOverdue || t.dateKey >= todayKey)
    .slice(0, 6);

  // 2. Heatmap & Period Counters across Study Tasks + Exams + Tutor + Mock Interviews
  const countsByDay = new Map<string, number>();
  const bumpDay = (d: Date, weight = 1) => {
    const key = toDayKey(d);
    countsByDay.set(key, (countsByDay.get(key) || 0) + weight);
  };

  let todayStudyMinutes = 0;
  let weeklyStudyMinutes = 0;
  let monthlyStudyMinutes = 0;
  let weeklyTasksCompleted = 0;
  let monthlyTasksCompleted = 0;
  const activeDays7d = new Set<string>();
  const activeDays30d = new Set<string>();
  const timeline: DashboardTimelineEvent[] = [];

  if (completedTasksRes.status === "fulfilled") {
    completedTasksRes.value.docs.forEach((d) => {
      const data = d.data() || {};
      const ms = parseTsMs(data.completedAt) || parseTsMs(data.date);
      if (!ms) return;
      const dt = new Date(ms);
      const key = toDayKey(dt);
      const mins = Number(data.durationMinutes || data.actualMinutes || 25);
      bumpDay(dt, 1);

      if (key === todayKey) todayStudyMinutes += mins;
      if (ms >= ms7d) {
        weeklyStudyMinutes += mins;
        weeklyTasksCompleted += 1;
        activeDays7d.add(key);
      }
      if (ms >= ms30d) {
        monthlyStudyMinutes += mins;
        monthlyTasksCompleted += 1;
        activeDays30d.add(key);
      }

      if (timeline.length < 18) {
        timeline.push({
          id: `task_${d.id}`,
          kind: "task",
          title: `Completed: ${String(data.title || data.topic || "Study Block")}`,
          detail: `${String(data.subject || "Study Planner")} · ${mins}m focused`,
          timestampMs: ms,
          dateLabel: formatShortDate(ms),
          href: "/learning",
          badge: `${mins}m`,
          tone: "emerald",
        });
      }
    });
  }

  // Fallback if today's completed tasks were ticked in goal subcollection before root mirror
  if (todayStudyMinutes === 0 && todayTasksDone > 0) {
    todayStudyMinutes = todayTasks
      .filter((t) => t.status === "completed")
      .reduce((sum, t) => sum + t.durationMinutes, 0);
  }

  // 3. Exam Prep Sessions (FIXED: accurate scorePercent instead of hardcoded 100%)
  const allExams: DashboardRecentExam[] = [];
  let weeklyExamsCount = 0;
  let monthlyExamsCount = 0;
  const weeklyExamScores: number[] = [];
  const monthlyExamScores: number[] = [];

  if (examsRes.status === "fulfilled") {
    examsRes.value.docs.forEach((d) => {
      const data = d.data() || {};
      const ms = parseTsMs(data.last_updated) || parseTsMs(data.created_at);
      if (ms) {
        const dt = new Date(ms);
        const key = toDayKey(dt);
        if (dt >= startDate) bumpDay(dt, 2);
        if (ms >= ms7d) activeDays7d.add(key);
        if (ms >= ms30d) activeDays30d.add(key);
      }

      const rawStatus = String(data.status || "in_progress");
      const total = Number(
        data.total_questions ||
          (Array.isArray(data.questions) ? data.questions.length : 0) ||
          0
      );
      const score = Number(data.score ?? data.correct_count ?? 0);
      const answered =
        data.answers && typeof data.answers === "object"
          ? Object.keys(data.answers as Record<string, unknown>).length
          : 0;
      const completionPercent =
        rawStatus === "completed"
          ? 100
          : total > 0
            ? Math.min(99, Math.round((answered / total) * 100))
            : 0;

      const scorePercent =
        rawStatus === "completed"
          ? typeof data.percentage === "number"
            ? Math.round(data.percentage)
            : total > 0
              ? Math.min(100, Math.max(0, Math.round((score / total) * 100)))
              : 0
          : null;

      const examItem: DashboardRecentExam = {
        id: d.id,
        examType: String(data.exam_type || "CBT"),
        subject: String(data.subject || "General"),
        status: rawStatus,
        scorePercent,
        completionPercent,
        progressPercent: scorePercent !== null ? scorePercent : completionPercent,
        score,
        total,
        timestampMs: ms,
        dateLabel: formatShortDate(ms),
      };
      allExams.push(examItem);

      if (rawStatus === "completed") {
        const durationEst = Number(data.time_spent_seconds || 0)
          ? Math.max(5, Math.round(Number(data.time_spent_seconds) / 60))
          : Math.max(10, Math.round(total * 0.8));
        if (ms && toDayKey(new Date(ms)) === todayKey) {
          todayStudyMinutes += durationEst;
        }
        if (ms >= ms7d) {
          weeklyExamsCount += 1;
          weeklyStudyMinutes += durationEst;
          if (scorePercent !== null) weeklyExamScores.push(scorePercent);
        }
        if (ms >= ms30d) {
          monthlyExamsCount += 1;
          monthlyStudyMinutes += durationEst;
          if (scorePercent !== null) monthlyExamScores.push(scorePercent);
        }

        timeline.push({
          id: `exam_${d.id}`,
          kind: "exam",
          title: `${examItem.examType} · ${examItem.subject}`,
          detail:
            total > 0
              ? `Scored ${score}/${total} (${scorePercent ?? 0}%)`
              : `Completed CBT session`,
          timestampMs: ms,
          dateLabel: formatShortDate(ms),
          href: "/exam-prep",
          badge: `${scorePercent ?? 0}%`,
          tone:
            (scorePercent ?? 0) >= 70
              ? "emerald"
              : (scorePercent ?? 0) >= 50
                ? "amber"
                : "rose",
        });
      }
    });
  }

  const completedExams = allExams.filter((e) => e.status === "completed" && e.scorePercent !== null);
  const averageExamPercent =
    completedExams.length > 0
      ? Math.round(
          completedExams.reduce((sum, e) => sum + (e.scorePercent ?? 0), 0) /
            completedExams.length
        )
      : null;

  let examTrendDelta: number | null = null;
  if (completedExams.length >= 4) {
    const recentSlice = completedExams.slice(0, Math.min(5, Math.floor(completedExams.length / 2)));
    const prevSlice = completedExams.slice(
      recentSlice.length,
      recentSlice.length + recentSlice.length
    );
    if (prevSlice.length > 0) {
      const rAvg =
        recentSlice.reduce((s, e) => s + (e.scorePercent ?? 0), 0) / recentSlice.length;
      const pAvg = prevSlice.reduce((s, e) => s + (e.scorePercent ?? 0), 0) / prevSlice.length;
      examTrendDelta = Math.round(rAvg - pAvg);
    }
  }

  // 4. Weaknesses, Strengths, Mistake Vault, Scheduled Exams & Challenges
  const strengths: StudentWeaknessItem[] =
    swRes.status === "fulfilled" ? swRes.value.strengths : [];
  const weaknesses: StudentWeaknessItem[] =
    swRes.status === "fulfilled" ? swRes.value.weaknesses : [];
  const mistakeVault: MistakeVaultItem[] =
    mistakeRes.status === "fulfilled" ? mistakeRes.value : [];
  const scheduledExams: ScheduledExamItem[] =
    scheduledRes.status === "fulfilled" ? scheduledRes.value : [];
  const invitedChallenges: PeerChallengeItem[] =
    challengesRes.status === "fulfilled" ? challengesRes.value : [];

  const nowMs = Date.now();
  const activeAssignedExams = scheduledExams
    .filter((ex) => {
      const done = Boolean(ex.submissions[uid]);
      const expired = ex.availableUntilMs > 0 && ex.availableUntilMs < nowMs;
      return !done && !expired;
    })
    .sort((a, b) => a.availableUntilMs - b.availableUntilMs);

  const activeInvitedChallenges = invitedChallenges.filter((ch) => {
    if (ch.status !== "active") return false;
    const done = ch.entries.some((e) => e.uid === uid);
    const expired = ch.availableUntilMs > 0 && ch.availableUntilMs < nowMs;
    return !done && !expired;
  });

  // 5. AI Tutor Sessions & Syllabuses
  const syllabuses: StudentSyllabusInstance[] =
    syllabusesRes.status === "fulfilled" ? syllabusesRes.value : [];
  const recentTutorSessions: TutorSessionMeta[] =
    tutorSessionsRes.status === "fulfilled" ? tutorSessionsRes.value : [];

  let totalSyllabusTopics = 0;
  let totalSyllabusTopicsMastered = 0;
  syllabuses.forEach((s) => {
    totalSyllabusTopics += Number(s.totalTopics || 0);
    totalSyllabusTopicsMastered += Number(s.masteredTopics || 0);
  });
  const overallSyllabusPercent =
    totalSyllabusTopics > 0
      ? Math.round((totalSyllabusTopicsMastered / totalSyllabusTopics) * 100)
      : null;

  let weeklyTutorCount = 0;
  let monthlyTutorCount = 0;
  recentTutorSessions.forEach((ts) => {
    if (ts.updatedAtMs) {
      const dt = new Date(ts.updatedAtMs);
      const key = toDayKey(dt);
      if (dt >= startDate) bumpDay(dt, 1);
      if (ts.updatedAtMs >= ms7d) {
        weeklyTutorCount += 1;
        activeDays7d.add(key);
      }
      if (ts.updatedAtMs >= ms30d) {
        monthlyTutorCount += 1;
        activeDays30d.add(key);
      }
      timeline.push({
        id: `tutor_${ts.id}`,
        kind: "tutor",
        title: `AI Tutor · ${ts.subject}`,
        detail: ts.topic || "Guided learning session",
        timestampMs: ts.updatedAtMs,
        dateLabel: formatShortDate(ts.updatedAtMs),
        href: `/tutor?sessionId=${encodeURIComponent(ts.id)}`,
        badge: ts.wrappedUp ? "Completed" : "In Progress",
        tone: "violet",
      });
    }
  });

  // 6. Career Advisor Summary
  const rawCareer = careerRes.status === "fulfilled" ? careerRes.value : null;
  const careerSummary: DashboardCareerSnapshot | null = rawCareer
    ? {
        assessmentId: rawCareer.assessmentId,
        stage: rawCareer.stage as StudentSegment,
        archetype: rawCareer.archetype,
        topMatchTitle: rawCareer.topMatchTitle,
        topMatchScore: rawCareer.topMatchScore,
        recommendedStream: rawCareer.recommendedStream,
        backupStream: rawCareer.backupStream,
      }
    : null;

  // 7. Study Groups & Open Timed Group CBTs
  const allHubs: WebCommunityHub[] = hubsRes.status === "fulfilled" ? hubsRes.value : [];
  const joinedGroups = allHubs.filter((h) => h.joined);
  const openGroupCbts: DashboardStudyGroupPulse["openGroupCbts"] = [];
  let completedGroupCbtsCount = 0;
  let bestGroupCbtPercent: number | null = null;
  let weeklyGroupCbts = 0;
  let monthlyGroupCbts = 0;

  await Promise.all(
    joinedGroups.slice(0, 5).map(async (hub) => {
      try {
        const tests = await fetchGroupCbtTests(hub.id);
        tests.forEach((ch) => {
          const myEntry = ch.entries.find((e) => e.uid === uid);
          const expired = ch.availableUntilMs > 0 && ch.availableUntilMs < nowMs;
          if (myEntry) {
            completedGroupCbtsCount += 1;
            const pct = Math.round(myEntry.scorePercent || 0);
            if (bestGroupCbtPercent === null || pct > bestGroupCbtPercent) {
              bestGroupCbtPercent = pct;
            }
            const subMs = myEntry.completedAtMs || ch.createdAtMs || 0;
            if (subMs >= ms7d) weeklyGroupCbts += 1;
            if (subMs >= ms30d) monthlyGroupCbts += 1;
            if (subMs) {
              bumpDay(new Date(subMs), 2);
              timeline.push({
                id: `grpcbt_${ch.code}`,
                kind: "group_cbt",
                title: `Group CBT · ${ch.title}`,
                detail: `${hub.name} · Scored ${myEntry.score}/${myEntry.total} (${pct}%)`,
                timestampMs: subMs,
                dateLabel: formatShortDate(subMs),
                href: `/community?group=${encodeURIComponent(hub.id)}`,
                badge: `${pct}%`,
                tone: pct >= 70 ? "emerald" : pct >= 50 ? "amber" : "rose",
              });
            }
          } else if (ch.status === "active" && !expired) {
            const hoursRemaining =
              ch.availableUntilMs > 0
                ? Math.max(1, Math.round((ch.availableUntilMs - nowMs) / (1000 * 60 * 60)))
                : null;
            openGroupCbts.push({
              hubId: hub.id,
              hubName: hub.name,
              challenge: ch,
              hoursRemaining,
            });
          }
        });
      } catch {
        // Ignore single hub CBT read error
      }
    })
  );

  openGroupCbts.sort(
    (a, b) => (a.hoursRemaining ?? 9999) - (b.hoursRemaining ?? 9999)
  );
  const adoptedSyllabusesCount = joinedGroups.filter((g) => Boolean(g.syllabus?.topics?.length)).length;

  // 8. Undergraduate & Graduate Power-Ups
  const cgpaRecord = cgpaRes.status === "fulfilled" ? cgpaRes.value : null;
  const computedCgpa = computeCgpaStats(cgpaRecord);
  const resumes = resumesRes.status === "fulfilled" ? resumesRes.value : [];
  const bestAtsScore =
    resumes.length > 0
      ? resumes.reduce<number | null>((best, r) => {
          if (typeof r.atsScore !== "number") return best;
          return best === null || r.atsScore > best ? r.atsScore : best;
        }, null)
      : null;

  const mockInterviews = interviewsRes.status === "fulfilled" ? interviewsRes.value : [];
  const latestInterview = mockInterviews[0] || null;
  let weeklyInterviews = 0;
  let monthlyInterviews = 0;
  mockInterviews.forEach((mi) => {
    if (mi.timestampMs) {
      const dt = new Date(mi.timestampMs);
      if (dt >= startDate) bumpDay(dt, 2);
      if (mi.timestampMs >= ms7d) {
        weeklyInterviews += 1;
        activeDays7d.add(toDayKey(dt));
      }
      if (mi.timestampMs >= ms30d) {
        monthlyInterviews += 1;
        activeDays30d.add(toDayKey(dt));
      }
      timeline.push({
        id: `int_${mi.id}`,
        kind: "interview",
        title: `Mock Interview · ${mi.roleOrProgram || mi.interviewType}`,
        detail: `${mi.verdict} (${mi.overallScore}/100)`,
        timestampMs: mi.timestampMs,
        dateLabel: mi.dateLabel,
        href: "/interview",
        badge: `${mi.overallScore}%`,
        tone: mi.overallScore >= 75 ? "emerald" : mi.overallScore >= 55 ? "amber" : "rose",
      });
    }
  });

  const applications = appsRes.status === "fulfilled" ? appsRes.value : [];
  const applicationCounts: UnifiedDashboardSnapshot["applicationCounts"] = {
    saved: 0,
    drafting: 0,
    submitted: 0,
    interview: 0,
    offer: 0,
  };
  applications.forEach((a) => {
    applicationCounts[a.stage] = (applicationCounts[a.stage] || 0) + 1;
  });

  const mentorshipSessions =
    mentorshipRes.status === "fulfilled" ? mentorshipRes.value : [];
  const nextMentorshipSession =
    mentorshipSessions.find((m) => m.status === "scheduled" || m.status === "confirmed") ||
    null;

  // 9. Build Unified Subject / Course / Skill Mastery Matrix
  const subjectPool = new Set<string>();
  if (segment === "undergraduate") {
    (profile?.currentCourses || []).forEach((c) => c && subjectPool.add(c.trim()));
    (cgpaRecord?.courses || []).forEach((c) => c.code && subjectPool.add(c.code.trim()));
  } else if (segment === "graduate") {
    (profile?.skills || []).slice(0, 6).forEach((s) => s && subjectPool.add(s.trim()));
    activeGoals.forEach((g) => g.subjects.forEach((s) => s && subjectPool.add(s.trim())));
  } else {
    (profile?.currentSubjects || []).forEach((s) => s && subjectPool.add(s.trim()));
  }
  // Always include subjects with actual CBT / Weakness / Syllabus telemetry
  weaknesses.slice(0, 6).forEach((w) => w.subject && subjectPool.add(w.subject));
  strengths.slice(0, 4).forEach((s) => s.subject && subjectPool.add(s.subject));
  syllabuses.slice(0, 6).forEach((sy) => sy.subject && subjectPool.add(sy.subject));
  completedExams.slice(0, 8).forEach((ex) => ex.subject && subjectPool.add(ex.subject));

  const subjectMastery: SubjectMasteryRow[] = Array.from(subjectPool)
    .slice(0, 16)
    .map((subj) => {
      const lower = subj.toLowerCase();
      const matchingExams = completedExams.filter(
        (e) => e.subject.toLowerCase() === lower || e.subject.toLowerCase().includes(lower)
      );
      const cbtAveragePercent =
        matchingExams.length > 0
          ? Math.round(
              matchingExams.reduce((s, e) => s + (e.scorePercent ?? 0), 0) /
                matchingExams.length
            )
          : null;

      const matchingSyllabus = syllabuses.find(
        (sy) =>
          sy.subject.toLowerCase() === lower ||
          (sy.courseCode && sy.courseCode.toLowerCase() === lower)
      );
      const syllabusPercent = matchingSyllabus
        ? Math.round(matchingSyllabus.overallMasteryPercent || 0)
        : null;

      const matchingWeakness = weaknesses.find(
        (w) => w.subject.toLowerCase() === lower || w.subject.toLowerCase().includes(lower)
      );
      const matchingStrength = strengths.find(
        (s) => s.subject.toLowerCase() === lower || s.subject.toLowerCase().includes(lower)
      );
      const ewmaPercent = matchingWeakness
        ? Math.round(matchingWeakness.scorePercent ?? 45)
        : matchingStrength
          ? Math.round(matchingStrength.scorePercent ?? 80)
          : null;

      const components = [cbtAveragePercent, ewmaPercent, syllabusPercent].filter(
        (v): v is number => v !== null
      );
      const masteryPercent =
        components.length > 0
          ? Math.round(components.reduce((a, b) => a + b, 0) / components.length)
          : null;

      const status: SubjectMasteryRow["status"] =
        masteryPercent === null
          ? "not_started"
          : masteryPercent >= 75
            ? "strong"
            : masteryPercent >= 55
              ? "building"
              : "needs_focus";

      const cgpaCourse = cgpaRecord?.courses.find(
        (c) => c.code.toLowerCase() === lower
      );

      const weakTopic = matchingWeakness?.topic || null;
      // FIXED query params: AI Tutor reads openSubject & openTopic!
      const tutorHref = weakTopic
        ? `/tutor?openSubject=${encodeURIComponent(subj)}&openTopic=${encodeURIComponent(weakTopic)}`
        : `/tutor?openSubject=${encodeURIComponent(subj)}`;
      const practiceHref =
        status === "needs_focus" || weakTopic
          ? `/exam-prep?subject=${encodeURIComponent(subj)}&mode=weakness`
          : `/exam-prep?subject=${encodeURIComponent(subj)}`;

      return {
        subject: subj,
        masteryPercent,
        cbtAveragePercent,
        syllabusPercent,
        ewmaPercent,
        weakTopic,
        creditUnits: cgpaCourse?.units ?? matchingSyllabus?.creditUnits ?? null,
        status,
        tutorHref,
        practiceHref,
      };
    });

  // Sort subject mastery: needs_focus first, then building, then strong, then not_started
  const statusRank: Record<SubjectMasteryRow["status"], number> = {
    needs_focus: 0,
    building: 1,
    strong: 2,
    not_started: 3,
  };
  subjectMastery.sort((a, b) => {
    const diff = statusRank[a.status] - statusRank[b.status];
    if (diff !== 0) return diff;
    return (a.masteryPercent ?? 999) - (b.masteryPercent ?? 999);
  });

  // 10. Build 14-week Heatmap & Streaks
  const heatmapDays: HeatmapDay[] = [];
  let totalActivityPoints = 0;
  for (let i = 0; i < daysCount; i++) {
    const d = new Date(startDate);
    d.setDate(startDate.getDate() + i);
    const key = toDayKey(d);
    const count = countsByDay.get(key) || 0;
    totalActivityPoints += count;
    const levelHeat: 0 | 1 | 2 | 3 | 4 =
      count === 0 ? 0 : count === 1 ? 1 : count <= 3 ? 2 : count <= 5 ? 3 : 4;
    heatmapDays.push({ dateKey: key, count, level: levelHeat });
  }

  let currentStreak = 0;
  for (let i = heatmapDays.length - 1; i >= 0; i--) {
    if (heatmapDays[i].count > 0) {
      currentStreak++;
    } else if (i === heatmapDays.length - 1) {
      continue; // Grace for today not logged yet
    } else {
      break;
    }
  }
  let longestStreak = currentStreak;
  let run = 0;
  for (const hd of heatmapDays) {
    if (hd.count > 0) {
      run++;
      if (run > longestStreak) longestStreak = run;
    } else {
      run = 0;
    }
  }
  const streakShieldActive = currentStreak >= 3;

  // Sort timeline newest first
  timeline.sort((a, b) => b.timestampMs - a.timestampMs);

  // 11. Determine Dynamic Lifecycle State & AI Next Best Actions
  const expiringGroupCbt = openGroupCbts.find(
    (g) => g.hoursRemaining !== null && g.hoursRemaining <= 48
  );
  const isUrgent =
    activeAssignedExams.length > 0 ||
    Boolean(expiringGroupCbt) ||
    overdueTasksCount >= 2;
  const isOnboarding =
    completedExams.length < 2 &&
    activeGoals.length === 0 &&
    !careerSummary &&
    recentTutorSessions.length === 0 &&
    mockInterviews.length === 0;
  const topWeakness = weaknesses[0] || null;
  const isRemediation =
    (topWeakness && (topWeakness.scorePercent ?? 45) < 60) || mistakeVault.length >= 5;

  const lifecycleState: DashboardLifecycleState = isUrgent
    ? "urgent"
    : isOnboarding
      ? "onboarding"
      : isRemediation
        ? "remediation"
        : "momentum";

  const nextBestActions: DashboardActionItem[] = [];

  if (activeAssignedExams.length > 0) {
    const ex = activeAssignedExams[0];
    nextBestActions.push({
      id: "act_assigned_exam",
      title: `Take Assigned Exam: ${ex.title}`,
      subtitle: `${ex.sourceLabel} · ${ex.subject}`,
      ctaLabel: "Start Exam",
      href: `/exam-prep?scheduledExamId=${encodeURIComponent(ex.id)}`,
      tone: "urgent",
      badge: "Assigned",
    });
  }

  if (openGroupCbts.length > 0) {
    const gc = openGroupCbts[0];
    nextBestActions.push({
      id: "act_group_cbt",
      title: `Group Timed CBT: ${gc.challenge.title}`,
      subtitle: `${gc.hubName}${gc.hoursRemaining ? ` · Closes in ${gc.hoursRemaining}h` : ""}`,
      ctaLabel: "Take Group CBT",
      href: `/exam-prep?challengeCode=${encodeURIComponent(gc.challenge.code)}`,
      tone: "group",
      badge: "Study Group",
    });
  }

  if (overdueTasksCount > 0) {
    nextBestActions.push({
      id: "act_rebalance",
      title: `Rebalance ${overdueTasksCount} Overdue Study Task${overdueTasksCount > 1 ? "s" : ""}`,
      subtitle: "Let AI shift missed sessions smoothly without losing your streak.",
      ctaLabel: "Auto-Rebalance",
      actionKey: "rebalance_overdue",
      tone: "urgent",
      badge: "Planner",
    });
  }

  if (topWeakness && (topWeakness.scorePercent ?? 45) < 65) {
    nextBestActions.push({
      id: "act_weakness",
      title: `Boost ${topWeakness.subject}: ${topWeakness.topic}`,
      subtitle: `Currently at ${Math.round(topWeakness.scorePercent ?? 45)}% accuracy · 10-min targeted drill`,
      ctaLabel: "Drill Weakness",
      href: `/exam-prep?subject=${encodeURIComponent(topWeakness.subject)}&mode=weakness`,
      tone: "remediation",
      badge: "Score Booster",
    });
  } else if (mistakeVault.length > 0) {
    nextBestActions.push({
      id: "act_mistakes",
      title: `Clear ${mistakeVault.length} Mistake Vault Question${mistakeVault.length > 1 ? "s" : ""}`,
      subtitle: "Turn past CBT misses into locked-in exam marks.",
      ctaLabel: "Review Mistakes",
      href: "/exam-prep?mode=mistakes",
      tone: "remediation",
      badge: "Mistake Vault",
    });
  }

  if (recentTutorSessions.length > 0) {
    const lastTut = recentTutorSessions[0];
    nextBestActions.push({
      id: "act_resume_tutor",
      title: `Continue AI Tutor: ${lastTut.subject}`,
      subtitle: lastTut.topic || "Resume your interactive study session",
      ctaLabel: "Resume Tutor",
      href: `/tutor?sessionId=${encodeURIComponent(lastTut.id)}`,
      tone: "ai",
      badge: "AI Tutor",
    });
  }

  if (!careerSummary) {
    nextBestActions.push({
      id: "act_career",
      title:
        segment === "jss"
          ? "Discover Your Art, Science or Commercial Stream"
          : segment === "ss"
            ? "Validate Your WAEC/JAMB Career & Universities"
            : segment === "undergraduate"
              ? "Map Your Discipline Specializations & Projects"
              : "Build Your Career Transition & Positioning Blueprint",
      subtitle: "Run the 5-step Career Advisor assessment tailored to your stage.",
      ctaLabel: "Start Assessment",
      href: "/career",
      tone: "career",
      badge: "Career AI",
    });
  }

  if (segment === "undergraduate" && !cgpaRecord) {
    nextBestActions.push({
      id: "act_cgpa",
      title: "Set Up Your CGPA & Honours Target",
      subtitle: "Track credit units and see the exact semester GPA required for your honours goal.",
      ctaLabel: "Open CGPA Forecaster",
      href: "/cgpa",
      tone: "ai",
      badge: "CGPA",
    });
  }

  if (segment === "graduate" && resumes.length === 0) {
    nextBestActions.push({
      id: "act_resume",
      title: "Run an ATS Resume Audit",
      subtitle: "Score your CV against real job descriptions and export an executive PDF.",
      ctaLabel: "Open Resume Studio",
      href: "/resume",
      tone: "career",
      badge: "Resume AI",
    });
  }

  // Build dynamic AI Daily Briefing copy from live telemetry
  let briefingHeadline = "Your Cross-AI Study Briefing";
  let briefingSummary = "";
  if (lifecycleState === "urgent") {
    briefingHeadline = "Priority Deadlines & Focus Alert";
    const parts: string[] = [];
    if (activeAssignedExams.length > 0) {
      parts.push(
        `you have ${activeAssignedExams.length} assigned exam${activeAssignedExams.length > 1 ? "s" : ""} waiting`
      );
    }
    if (expiringGroupCbt) {
      parts.push(
        `your Study Group CBT "${expiringGroupCbt.challenge.title}" closes in ${expiringGroupCbt.hoursRemaining}h`
      );
    }
    if (overdueTasksCount > 0) {
      parts.push(`${overdueTasksCount} Study Planner task${overdueTasksCount > 1 ? "s are" : " is"} overdue`);
    }
    briefingSummary = `Right now, ${parts.join(" and ")}. Handle the highlighted priority first, then keep your ${currentStreak}-day study momentum going.`;
  } else if (lifecycleState === "onboarding") {
    briefingHeadline =
      segment === "jss"
        ? "Let's Start Your Smart Learning Adventure"
        : segment === "ss"
          ? "Launch Your WAEC & JAMB Readiness Engine"
          : segment === "undergraduate"
            ? "Activate Your Semester GPA & Course Command Center"
            : "Activate Your Career Positioning & Upskilling Hub";
    briefingSummary =
      "Complete the 3 quick starter milestones below — every CBT, AI Tutor lesson, study task, and career assessment feeds directly into your live mastery insights and Weekly Progress Report.";
  } else if (lifecycleState === "remediation") {
    briefingHeadline = "Targeted Score-Booster Opportunity";
    briefingSummary = topWeakness
      ? `Your live telemetry shows ${topWeakness.subject} (${topWeakness.topic}) at ${Math.round(topWeakness.scorePercent ?? 45)}% accuracy${mistakeVault.length > 0 ? ` alongside ${mistakeVault.length} unreviewed Mistake Vault items` : ""}. Spend 15 minutes drilling this topic today to lift your overall standing.`
      : `You have ${mistakeVault.length} questions waiting in your Mistake Vault. Clearing them today is the fastest way to boost your next CBT score.`;
  } else {
    briefingHeadline =
      currentStreak >= 3
        ? `Strong Momentum — ${currentStreak}-Day Streak Active`
        : "Steady Progress Across Your AI Workspace";
    const highlightBits: string[] = [];
    if (averageExamPercent !== null) {
      highlightBits.push(
        `your CBT average stands at ${averageExamPercent}%${examTrendDelta !== null && examTrendDelta !== 0 ? ` (${examTrendDelta > 0 ? "+" : ""}${examTrendDelta}% trend)` : ""}`
      );
    }
    if (overallSyllabusPercent !== null) {
      highlightBits.push(`${overallSyllabusPercent}% of your active syllabus topics are mastered`);
    }
    if (careerSummary) {
      highlightBits.push(`your #1 career match is ${careerSummary.topMatchTitle} (${careerSummary.topMatchScore}% fit)`);
    }
    if (computedCgpa && computedCgpa.currentCgpa > 0) {
      highlightBits.push(`your tracked CGPA is ${computedCgpa.currentCgpa.toFixed(2)}/${computedCgpa.scale}`);
    }
    briefingSummary =
      highlightBits.length > 0
        ? `Across Akeko+, ${highlightBits.join(", ")}. Complete ${Math.max(0, dailyStudyGoalMins - todayStudyMinutes)} more minutes today to close your daily study ring.`
        : `You have logged ${todayStudyMinutes}/${dailyStudyGoalMins} study minutes today. Pick any high-impact action below to keep building momentum.`;
  }

  // Onboarding starter checklist tailored per student segment
  const onboardingChecklist =
    segment === "jss"
      ? [
          {
            id: "ob_1",
            label: "Take a 10-question Subject Quiz",
            done: completedExams.length > 0,
            href: "/exam-prep",
          },
          {
            id: "ob_2",
            label: "Try an interactive AI Tutor lesson",
            done: recentTutorSessions.length > 0 || syllabuses.length > 0,
            href: "/tutor",
          },
          {
            id: "ob_3",
            label: "Run the JSS Stream & Career Explorer",
            done: Boolean(careerSummary),
            href: "/career",
          },
          {
            id: "ob_4",
            label: "Join a Reading / Study Group",
            done: joinedGroups.length > 0,
            href: "/community",
          },
        ]
      : segment === "ss"
        ? [
            {
              id: "ob_1",
              label: "Complete 1 Diagnostic JAMB / WAEC CBT",
              done: completedExams.length > 0,
              href: "/exam-prep",
            },
            {
              id: "ob_2",
              label: "Generate an AI Study Plan or Syllabus",
              done: activeGoals.length > 0 || syllabuses.length > 0,
              href: "/learning",
            },
            {
              id: "ob_3",
              label: "Validate WAEC/JAMB Career Subject Combo",
              done: Boolean(careerSummary),
              href: "/career",
            },
            {
              id: "ob_4",
              label: "Join a Study Group for Timed CBTs",
              done: joinedGroups.length > 0,
              href: "/community",
            },
          ]
        : segment === "undergraduate"
          ? [
              {
                id: "ob_1",
                label: "Configure your CGPA & Target Honours",
                done: Boolean(cgpaRecord),
                href: "/cgpa",
              },
              {
                id: "ob_2",
                label: "Upload a Lecture Note into AI Tutor",
                done: recentTutorSessions.length > 0 || syllabuses.length > 0,
                href: "/tutor",
              },
              {
                id: "ob_3",
                label: "Map Your Discipline Specializations",
                done: Boolean(careerSummary),
                href: "/career",
              },
              {
                id: "ob_4",
                label: "Track a SIWES / Scholarship Opportunity",
                done: applications.length > 0 || resumes.length > 0,
                href: "/applications",
              },
            ]
          : [
              {
                id: "ob_1",
                label: "Run Your Graduate Career Positioning Report",
                done: Boolean(careerSummary),
                href: "/career",
              },
              {
                id: "ob_2",
                label: "Build or ATS-Audit Your Resume",
                done: resumes.length > 0,
                href: "/resume",
              },
              {
                id: "ob_3",
                label: "Complete 1 AI Mock Interview",
                done: mockInterviews.length > 0,
                href: "/interview",
              },
              {
                id: "ob_4",
                label: "Create a Certification / Skill Sprint Plan",
                done: activeGoals.length > 0 || applications.length > 0,
                href: "/learning",
              },
            ];

  const weeklyMetrics: PeriodReportMetrics = {
    days: 7,
    label: "Last 7 Days",
    studyMinutes: weeklyStudyMinutes,
    tasksCompleted: weeklyTasksCompleted,
    activeDays: activeDays7d.size,
    examsCompleted: weeklyExamsCount,
    examAveragePercent:
      weeklyExamScores.length > 0
        ? Math.round(weeklyExamScores.reduce((a, b) => a + b, 0) / weeklyExamScores.length)
        : null,
    tutorSessionsCount: weeklyTutorCount,
    mockInterviewsCount: weeklyInterviews,
    groupCbtsCompleted: weeklyGroupCbts,
  };

  const monthlyMetrics: PeriodReportMetrics = {
    days: 30,
    label: "Last 30 Days",
    studyMinutes: monthlyStudyMinutes,
    tasksCompleted: monthlyTasksCompleted,
    activeDays: activeDays30d.size,
    examsCompleted: monthlyExamsCount,
    examAveragePercent:
      monthlyExamScores.length > 0
        ? Math.round(monthlyExamScores.reduce((a, b) => a + b, 0) / monthlyExamScores.length)
        : null,
    tutorSessionsCount: monthlyTutorCount,
    mockInterviewsCount: monthlyInterviews,
    groupCbtsCompleted: monthlyGroupCbts,
  };

  return {
    segment,
    lifecycleState,
    briefingHeadline,
    briefingSummary,
    nextBestActions: nextBestActions.slice(0, 3),
    onboardingChecklist,

    activeGoals,
    activeGoalsCount: activeGoals.length,
    focusTasks,
    overdueTasksCount,
    todayStudyMinutes,
    dailyStudyGoalMins,
    todayTasksDone,
    todayTasksTotal,
    crunchModeActive,

    recentExams: allExams.slice(0, 8),
    completedExamsCount: completedExams.length,
    averageExamPercent,
    examTrendDelta,
    strengths,
    weaknesses,
    mistakeVaultCount: mistakeVault.length,
    mistakeVaultSample: mistakeVault.slice(0, 4),
    scheduledExams,
    activeAssignedExams,
    invitedChallenges,
    activeInvitedChallenges,

    syllabuses,
    overallSyllabusPercent,
    totalSyllabusTopicsMastered,
    totalSyllabusTopics,
    recentTutorSessions: recentTutorSessions.slice(0, 5),

    subjectMastery,

    careerSummary,

    studyGroups: {
      joinedGroupsCount: joinedGroups.length,
      groups: joinedGroups.slice(0, 4),
      openGroupCbts: openGroupCbts.slice(0, 4),
      completedGroupCbtsCount,
      bestGroupCbtPercent,
      adoptedSyllabusesCount,
    },

    cgpaRecord,
    computedCgpa,
    resumes,
    bestAtsScore,
    mockInterviews,
    latestInterview,
    applications,
    applicationCounts,
    mentorshipSessions,
    nextMentorshipSession,

    heatmapDays,
    currentStreak,
    longestStreak,
    streakShieldActive,
    totalActivityPoints,
    timeline: timeline.slice(0, 8),

    weeklyMetrics,
    monthlyMetrics,
  };
}

/**
 * Legacy-compatible thin wrapper for callers expecting DashboardLiveSnapshot.
 */
export async function fetchDashboardLiveSnapshot(
  uid: string
): Promise<DashboardLiveSnapshot> {
  const unified = await fetchUnifiedDashboardSnapshot(uid);
  return {
    focusTasks: unified.focusTasks,
    activeGoalsCount: unified.activeGoalsCount,
    recentExams: unified.recentExams,
    heatmapDays: unified.heatmapDays,
    currentStreak: unified.currentStreak,
    totalActivityPoints: unified.totalActivityPoints,
  };
}

/**
 * Role Command Snapshot for Parent, Institution, Mentor, and Sponsor accounts.
 */
export async function fetchRoleCommandSnapshot(
  uid: string,
  role: string,
  institutionId?: string | null
): Promise<RoleCommandSnapshot> {
  const db = getFirebaseDb();
  const rawRole = role.toLowerCase();
  const normalized =
    rawRole === "institution_admin" || rawRole === "teacher" ? "institution" : rawRole;

  const [hubsRes, parentChildrenRes, parentDigestRes, instRes, mentorRes, sponsorRes] =
    await Promise.allSettled([
      fetchCommunityHubs(uid),
      normalized === "parent" ? fetchLinkedChildren(uid) : Promise.resolve([]),
      normalized === "parent" ? fetchParentWeeklyDigests(uid) : Promise.resolve([]),
      normalized === "institution" && institutionId
        ? fetchInstitutionBundle(institutionId)
        : Promise.resolve(null),
      normalized === "mentor" ? fetchUserMentorshipSessions(uid) : Promise.resolve([]),
      normalized === "sponsor"
        ? getDocs(query(collection(db, "sponsor_codes"), where("sponsorId", "==", uid), limit(30)))
        : Promise.resolve(null),
    ]);

  const allHubs = hubsRes.status === "fulfilled" ? hubsRes.value : [];
  const ownedGroups = allHubs
    .filter((h) =>
      normalized === "parent" || normalized === "institution" || normalized === "sponsor"
        ? h.creatorId === uid
        : h.creatorId === uid || h.joined
    )
    .slice(0, 6);

  let sponsorStats: RoleCommandSnapshot["sponsorStats"] = null;
  if (normalized === "sponsor") {
    const docs =
      sponsorRes.status === "fulfilled" && sponsorRes.value ? sponsorRes.value.docs : [];
    let totalRedemptions = 0;
    docs.forEach((d) => {
      totalRedemptions += Number(d.data()?.redeemedCount || d.data()?.usedCount || 0);
    });
    const groupMembers = ownedGroups.reduce((s, g) => s + Number(g.memberCount || 0), 0);
    sponsorStats = {
      activeCodes: docs.length,
      totalRedemptions,
      totalBeneficiaries: Math.max(totalRedemptions, groupMembers),
    };
  }

  return {
    role: normalized,
    linkedChildren: parentChildrenRes.status === "fulfilled" ? parentChildrenRes.value : [],
    latestParentDigest:
      parentDigestRes.status === "fulfilled" ? parentDigestRes.value[0] || null : null,
    institutionBundle: instRes.status === "fulfilled" ? instRes.value : null,
    mentorSessions: mentorRes.status === "fulfilled" ? mentorRes.value : [],
    ownedGroups,
    sponsorStats,
  };
}

/**
 * Generates an executive AI Coaching Progress Report for Weekly (7d) or Monthly (30d) review.
 */
export async function callGenerateStudentProgressReport(payload: {
  periodDays: 7 | 30;
  segment: StudentSegment;
  studentName: string;
  stageLabel: string;
  metrics: {
    studyMinutes: number;
    dailyStudyGoalMins: number;
    tasksCompleted: number;
    overdueTasks: number;
    activeDays: number;
    currentStreak: number;
    examsCompleted: number;
    examAveragePercent: number | null;
    examTrendDelta: number | null;
    tutorSessionsCount: number;
    syllabusPercent: number | null;
    mistakeVaultCount: number;
    groupCbtsCompleted: number;
    topStrengths: string[];
    topWeaknesses: string[];
    careerMatchTitle?: string | null;
    cgpaSummary?: string | null;
    atsScore?: number | null;
    interviewScore?: number | null;
    activeApplications?: number;
  };
}): Promise<StudentAiProgressReport> {
  const fn = callCloudFunction<typeof payload, { ok: boolean; report: StudentAiProgressReport }>(
    "generateStudentProgressReport"
  );
  const res = await fn(payload);
  return res.data.report;
}

export async function fetchActiveOpportunities(
  maxItems = 4
): Promise<OpportunityItem[]> {
  const db = getFirebaseDb();
  const snap = await getDocs(
    query(collection(db, "opportunities"), limit(24))
  );
  const items: OpportunityItem[] = snap.docs
    .map((d) => ({
      id: d.id,
      ...(d.data() as Omit<OpportunityItem, "id">),
    }))
    .filter((o) => (o as { isActive?: boolean }).isActive !== false && o.status !== "archived");

  const getDeadlineMs = (val: unknown): number => {
    if (!val) return Number.MAX_SAFE_INTEGER;
    if (typeof val === "string") {
      const parsed = Date.parse(val);
      return Number.isNaN(parsed) ? Number.MAX_SAFE_INTEGER : parsed;
    }
    if (typeof val === "object" && val !== null) {
      const o = val as { toMillis?: () => number; seconds?: number };
      if (typeof o.toMillis === "function") return o.toMillis();
      if (typeof o.seconds === "number") return o.seconds * 1000;
    }
    return Number.MAX_SAFE_INTEGER;
  };

  items.sort((a, b) => getDeadlineMs(a.deadline) - getDeadlineMs(b.deadline));
  return items.slice(0, maxItems);
}
