"use client";

import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import { callCloudFunction, getFirebaseDb } from "@/lib/firebase/client";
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
  fetchStudentSyllabuses,
  type StudentSyllabusInstance,
} from "@/services/syllabus-tutor-web-service";
import { fetchCgpaRecord, type CgpaCourseRow } from "@/services/powerups-web-service";

export interface SyllabusTopicItem {
  id: string;
  title: string;
  order: number;
  isHighYield?: boolean;
  highYieldNote?: string;
  estimatedHours?: number;
  objectives: string[];
  status?: string;
  completed?: boolean;
}

export interface SyllabusModuleItem {
  id: string;
  title: string;
  order: number;
  estimatedHours?: number;
  topics: SyllabusTopicItem[];
}

export interface WebSyllabus {
  id?: string;
  subject: string;
  examType: string;
  level: string;
  overview: string;
  estimatedTotalHours: number;
  modules: SyllabusModuleItem[];
}

export type StudyTaskActivityType =
  | "topicStudy"
  | "pastQuestions"
  | "weaknessFocus"
  | "notePractice";

export interface WebStudyGoal {
  id: string;
  title: string;
  examType: string;
  subject: string;
  subjects: string[];
  weeklyHours: number;
  dailyMinutes: number;
  preferredDays: number[];
  preferredTime: string;
  deadline: string;
  deadlineMs: number;
  progress: number;
  completedTasksCount: number;
  totalTasksCount: number;
  currentStreak: number;
  longestStreak: number;
  crunchMode: boolean;
  syllabusId?: string | null;
  aiInsights: string[];
  assignedByParentId?: string | null;
  assignedByInstitutionId?: string | null;
  assignedByName?: string | null;
  status: "active" | "completed" | "paused";
}

export interface WebStudyTask {
  id: string;
  goalId: string;
  goalTitle: string;
  title: string;
  subject: string;
  topics: string[];
  activityType: StudyTaskActivityType;
  dateKey: string; // YYYY-MM-DD (local)
  dateMs: number;
  scheduledTime: string; // "17:00"
  durationMinutes: number;
  status: "pending" | "completed" | "missed" | "skipped";
  isHighYield: boolean;
  completedAtMs?: number;
  sessionNote?: string;
}

export interface WebWeeklyGoalReport {
  id: string;
  goalId: string;
  goalTitle: string;
  weekLabel: string;
  summary: string;
  completionRate: number;
  tasksCompleted: number;
  totalTasks: number;
  recommendations: string[];
  createdAtMs: number;
}

export interface DailyConsistencyDot {
  dayLabel: string; // M, T, W...
  dateKey: string;
  minutes: number;
  completedCount: number;
  isToday: boolean;
}

export interface StudyPlannerBundle {
  goals: WebStudyGoal[];
  tasks: WebStudyTask[];
  weeklyReports: WebWeeklyGoalReport[];
  syllabuses: StudentSyllabusInstance[];
  weaknesses: StudentWeaknessItem[];
  mistakeVault: MistakeVaultItem[];
  scheduledExams: ScheduledExamItem[];
  invitedChallenges: PeerChallengeItem[];
  cgpaPriorityCourses: CgpaCourseRow[];
  todayMinutesLogged: number;
  weekMinutesLogged: number;
  currentStreak: number;
  bestStreak: number;
  streakShieldEarned: boolean;
  weekDots: DailyConsistencyDot[];
}

export function toLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseTsMs(raw: unknown): number {
  if (!raw) return 0;
  if (typeof raw === "number") return raw;
  if (typeof raw === "string") {
    const t = Date.parse(raw);
    return Number.isNaN(t) ? 0 : t;
  }
  if (typeof raw === "object" && raw !== null) {
    const o = raw as { toMillis?: () => number; toDate?: () => Date; seconds?: number };
    if (typeof o.toMillis === "function") return o.toMillis();
    if (typeof o.toDate === "function") return o.toDate().getTime();
    if (typeof o.seconds === "number") return o.seconds * 1000;
  }
  return 0;
}

export async function fetchUserStudyGoals(uid: string): Promise<WebStudyGoal[]> {
  const db = getFirebaseDb();
  const q = query(collection(db, "studyGoals"), where("userId", "==", uid), limit(25));
  const snap = await getDocs(q);
  const goals = snap.docs.map((d) => {
    const data = d.data() || {};
    const completed = Number(data.completedTasksCount || 0);
    const total = Number(data.totalTasksCount || 0);
    const computedProgress =
      total > 0
        ? Math.min(100, Math.round((completed / total) * 100))
        : typeof data.progress === "number"
          ? data.progress
          : 0;
    const deadlineMs = parseTsMs(data.deadline);
    const deadlineStr = deadlineMs ? toLocalDateKey(new Date(deadlineMs)) : String(data.deadline || "");
    const subjects = Array.isArray(data.subjects) && data.subjects.length > 0
      ? data.subjects.map(String)
      : [String(data.subject || data.customExamName || data.examType || "General")];

    return {
      id: d.id,
      title: String(data.title || data.goalName || "Study Goal"),
      examType: String(data.examType || "Custom"),
      subject: subjects[0] || "General",
      subjects,
      weeklyHours: Number(data.weeklyHours || 6),
      dailyMinutes: Number(data.dailyMinutes || 45),
      preferredDays:
        Array.isArray(data.preferredDays) && data.preferredDays.length > 0
          ? data.preferredDays.map(Number)
          : [1, 2, 3, 4, 5, 6],
      preferredTime: String(data.preferredTime || "17:00"),
      deadline: deadlineStr || "No deadline",
      deadlineMs,
      progress: computedProgress,
      completedTasksCount: completed,
      totalTasksCount: total,
      currentStreak: Number(data.currentStreak || 0),
      longestStreak: Number(data.longestStreak || 0),
      crunchMode: Boolean(data.crunchMode),
      syllabusId: data.syllabusId ? String(data.syllabusId) : null,
      aiInsights: Array.isArray(data.aiInsights) ? data.aiInsights.map(String) : [],
      assignedByParentId: data.assignedByParentId ? String(data.assignedByParentId) : null,
      assignedByInstitutionId: data.assignedByInstitutionId
        ? String(data.assignedByInstitutionId)
        : null,
      assignedByName: data.assignedByName ? String(data.assignedByName) : null,
      status: (data.status === "completed"
        ? "completed"
        : data.status === "paused"
          ? "paused"
          : "active") as "active" | "completed" | "paused",
      _createdMs: parseTsMs(data.createdAt),
    };
  });

  goals.sort((a, b) => b._createdMs - a._createdMs);
  return goals.map(({ _createdMs: _unused, ...rest }) => rest);
}

/**
 * Loads the complete, unified Study Planner workspace bundle:
 * Goals + Tasks + Weekly Reports + Syllabuses + Weaknesses + Mistake Vault +
 * Scheduled Exams + Invited Challenges + 14-day Activity Streak + CGPA Courses.
 */
export async function fetchStudyPlannerBundle(
  uid: string,
  includeCgpa = false
): Promise<StudyPlannerBundle> {
  const db = getFirebaseDb();
  const now = new Date();
  const lookback = new Date(now);
  lookback.setDate(now.getDate() - 30);
  lookback.setHours(0, 0, 0, 0);

  const [
    goals,
    syllabuses,
    sw,
    mistakeVault,
    scheduledExams,
    invitedChallenges,
    studyTasksSnap,
    cgpaRecord,
  ] = await Promise.all([
    fetchUserStudyGoals(uid),
    fetchStudentSyllabuses(uid).catch(() => [] as StudentSyllabusInstance[]),
    fetchStudentStrengthsAndWeaknesses(uid).catch(() => ({
      strengths: [] as StudentWeaknessItem[],
      weaknesses: [] as StudentWeaknessItem[],
    })),
    fetchMistakeVault(uid).catch(() => [] as MistakeVaultItem[]),
    fetchStudentScheduledExams(uid).catch(() => [] as ScheduledExamItem[]),
    fetchStudentInvitedChallenges(uid).catch(() => [] as PeerChallengeItem[]),
    getDocs(
      query(
        collection(db, "study_tasks"),
        where("userId", "==", uid),
        where("status", "==", "completed"),
        limit(120)
      )
    ).catch(() => null),
    includeCgpa ? fetchCgpaRecord(uid).catch(() => null) : Promise.resolve(null),
  ]);

  // Fetch tasks & weeklyReports for active/paused goals in parallel
  const allTasks: WebStudyTask[] = [];
  const allReports: WebWeeklyGoalReport[] = [];

  await Promise.all(
    goals.slice(0, 12).map(async (g) => {
      const [tSnap, rSnap] = await Promise.all([
        getDocs(query(collection(db, "studyGoals", g.id, "tasks"), limit(60))).catch(() => null),
        getDocs(query(collection(db, "studyGoals", g.id, "weeklyReports"), limit(6))).catch(
          () => null
        ),
      ]);

      if (tSnap) {
        tSnap.docs.forEach((td) => {
          const x = td.data() || {};
          const dtMs = parseTsMs(x.date) || parseTsMs(x.createdAt) || Date.now();
          const dt = new Date(dtMs);
          const rawType = String(x.activityType || "topicStudy");
          const activityType: StudyTaskActivityType =
            rawType === "pastQuestions" ||
            rawType === "weaknessFocus" ||
            rawType === "notePractice"
              ? rawType
              : "topicStudy";
          const st = String(x.status || "pending");
          const status: WebStudyTask["status"] =
            st === "completed" || st === "missed" || st === "skipped" ? st : "pending";
          const topics = Array.isArray(x.topics) ? x.topics.map(String).filter(Boolean) : [];
          const subj = String(x.subject || g.subject || "Study");
          allTasks.push({
            id: td.id,
            goalId: g.id,
            goalTitle: g.title,
            title: String(
              x.title ||
                (topics[0] ? `${subj}: ${topics[0]}` : `${subj} (${activityType})`)
            ),
            subject: subj,
            topics,
            activityType,
            dateKey: toLocalDateKey(dt),
            dateMs: dtMs,
            scheduledTime: String(x.scheduledTime || g.preferredTime || "17:00"),
            durationMinutes: Number(x.durationMinutes || x.duration || g.dailyMinutes || 30),
            status,
            isHighYield: Boolean(x.isHighYield),
            completedAtMs: parseTsMs(x.completedAt) || undefined,
            sessionNote: x.sessionNote ? String(x.sessionNote) : undefined,
          });
        });
      }

      if (rSnap) {
        rSnap.docs.forEach((rd) => {
          const r = rd.data() || {};
          allReports.push({
            id: rd.id,
            goalId: g.id,
            goalTitle: g.title,
            weekLabel: String(r.weekId || rd.id),
            summary: String(r.aiSummary || r.summary || "Weekly study summary recorded."),
            completionRate: Number(r.completionRate || 0),
            tasksCompleted: Number(r.tasksCompleted || r.completedTasks || 0),
            totalTasks: Number(r.totalTasks || 0),
            recommendations: Array.isArray(r.recommendations)
              ? r.recommendations.map(String)
              : [],
            createdAtMs: parseTsMs(r.createdAt),
          });
        });
      }
    })
  );

  allTasks.sort((a, b) => a.dateMs - b.dateMs || a.scheduledTime.localeCompare(b.scheduledTime));
  allReports.sort((a, b) => b.createdAtMs - a.createdAtMs);

  // Compute real daily minutes, 7-day consistency dots (Mon-Sun of current week) & live streak
  const minutesByDay = new Map<string, number>();
  const countByDay = new Map<string, number>();

  const addLog = (dayKey: string, mins: number) => {
    minutesByDay.set(dayKey, (minutesByDay.get(dayKey) || 0) + Math.max(5, mins));
    countByDay.set(dayKey, (countByDay.get(dayKey) || 0) + 1);
  };

  if (studyTasksSnap) {
    studyTasksSnap.docs.forEach((d) => {
      const x = d.data() || {};
      const ms = parseTsMs(x.completedAt) || parseTsMs(x.createdAt);
      if (!ms) return;
      const key = toLocalDateKey(new Date(ms));
      addLog(key, Number(x.durationMinutes || x.duration || 25));
    });
  }

  // Also include completed goal tasks that may predate root mirror (dedupe roughly if day empty)
  allTasks.forEach((t) => {
    if (t.status === "completed" && t.completedAtMs) {
      const key = toLocalDateKey(new Date(t.completedAtMs));
      if (!countByDay.has(key)) {
        addLog(key, t.durationMinutes);
      }
    }
  });

  const todayKey = toLocalDateKey(now);
  const todayMinutesLogged = minutesByDay.get(todayKey) || 0;

  // Build Mon..Sun week dots
  const dayOfWeek = now.getDay(); // 0=Sun..6=Sat
  const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const monday = new Date(now);
  monday.setDate(now.getDate() + diffToMon);
  monday.setHours(0, 0, 0, 0);

  const dayLabels = ["M", "T", "W", "T", "F", "S", "S"];
  const weekDots: DailyConsistencyDot[] = [];
  let weekMinutesLogged = 0;
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday.getTime() + i * 86400000);
    const key = toLocalDateKey(d);
    const mins = minutesByDay.get(key) || 0;
    weekMinutesLogged += mins;
    weekDots.push({
      dayLabel: dayLabels[i],
      dateKey: key,
      minutes: mins,
      completedCount: countByDay.get(key) || 0,
      isToday: key === todayKey,
    });
  }

  // Compute live streak backwards from today (or yesterday if today hasn't started yet)
  let currentStreak = 0;
  const startOffset = (countByDay.get(todayKey) || 0) > 0 ? 0 : 1;
  for (let offset = startOffset; offset < 30; offset++) {
    const d = new Date(now.getTime() - offset * 86400000);
    if ((countByDay.get(toLocalDateKey(d)) || 0) > 0) {
      currentStreak++;
    } else {
      break;
    }
  }
  const goalMaxStreak = goals.reduce((m, g) => Math.max(m, g.longestStreak, g.currentStreak), 0);
  const bestStreak = Math.max(currentStreak, goalMaxStreak);
  const streakShieldEarned = currentStreak >= 5;

  // Prioritize high-credit-unit courses (>= 3 CU) for Undergraduates
  const cgpaPriorityCourses = (cgpaRecord?.courses || [])
    .filter((c) => c.code.trim() && c.units >= 2)
    .sort((a, b) => b.units - a.units)
    .slice(0, 6);

  return {
    goals,
    tasks: allTasks,
    weeklyReports: allReports,
    syllabuses,
    weaknesses: sw.weaknesses,
    mistakeVault,
    scheduledExams,
    invitedChallenges,
    cgpaPriorityCourses,
    todayMinutesLogged,
    weekMinutesLogged,
    currentStreak,
    bestStreak,
    streakShieldEarned,
    weekDots,
  };
}

export async function createUserStudyGoal(
  uid: string,
  goal: {
    title: string;
    examType: string;
    subject: string;
    weeklyHours: number;
    deadline: string;
  }
): Promise<string> {
  const db = getFirebaseDb();
  const parsedDate = new Date(goal.deadline);
  const deadlineVal = Number.isNaN(parsedDate.getTime())
    ? Timestamp.fromDate(new Date(Date.now() + 30 * 86400000))
    : Timestamp.fromDate(parsedDate);

  const ref = await addDoc(collection(db, "studyGoals"), {
    userId: uid,
    title: goal.title,
    objectives: [goal.subject],
    examType: goal.examType,
    subject: goal.subject,
    subjects: [goal.subject],
    weeklyHours: goal.weeklyHours,
    dailyMinutes: Math.max(20, Math.round((goal.weeklyHours * 60) / 6)),
    preferredDays: [1, 2, 3, 4, 5, 6],
    preferredTime: "17:00",
    deadline: deadlineVal,
    progress: 0,
    completedTasksCount: 0,
    totalTasksCount: 0,
    currentStreak: 0,
    longestStreak: 0,
    status: "active",
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

export async function updateGoalProgress(goalId: string, progress: number) {
  const db = getFirebaseDb();
  await updateDoc(doc(db, "studyGoals", goalId), {
    progress,
    status: progress >= 100 ? "completed" : "active",
    updatedAt: serverTimestamp(),
  });
}

export async function updateStudyGoalMeta(
  goalId: string,
  patch: {
    title?: string;
    status?: "active" | "paused" | "completed";
    deadlineIso?: string;
    dailyMinutes?: number;
    crunchMode?: boolean;
  }
) {
  const db = getFirebaseDb();
  const updateObj: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.title !== undefined) updateObj.title = patch.title.trim();
  if (patch.status !== undefined) updateObj.status = patch.status;
  if (patch.dailyMinutes !== undefined) updateObj.dailyMinutes = patch.dailyMinutes;
  if (patch.crunchMode !== undefined) updateObj.crunchMode = patch.crunchMode;
  if (patch.deadlineIso) {
    const dt = new Date(patch.deadlineIso);
    if (!Number.isNaN(dt.getTime())) {
      updateObj.deadline = Timestamp.fromDate(dt);
    }
  }
  await updateDoc(doc(db, "studyGoals", goalId), updateObj);
}

export async function deleteStudyGoal(goalId: string) {
  const db = getFirebaseDb();
  await deleteDoc(doc(db, "studyGoals", goalId));
}

export async function addQuickStudyTask(params: {
  uid: string;
  goalId: string;
  title: string;
  subject: string;
  topics?: string[];
  activityType: StudyTaskActivityType;
  dateIso: string; // YYYY-MM-DD
  scheduledTime: string;
  durationMinutes: number;
  isHighYield?: boolean;
}): Promise<string> {
  const db = getFirebaseDb();
  const dt = new Date(`${params.dateIso}T09:00:00`);
  const safeDate = Number.isNaN(dt.getTime()) ? new Date() : dt;

  const tRef = await addDoc(collection(db, "studyGoals", params.goalId, "tasks"), {
    goalId: params.goalId,
    userId: params.uid,
    title: params.title.trim(),
    subject: params.subject.trim(),
    topics: params.topics && params.topics.length > 0 ? params.topics : [params.subject.trim()],
    activityType: params.activityType,
    date: Timestamp.fromDate(safeDate),
    scheduledTime: params.scheduledTime || "17:00",
    durationMinutes: Math.max(10, Math.min(180, params.durationMinutes)),
    isHighYield: Boolean(params.isHighYield),
    status: "pending",
    createdAt: serverTimestamp(),
  });

  await updateDoc(doc(db, "studyGoals", params.goalId), {
    totalTasksCount: increment(1),
    updatedAt: serverTimestamp(),
  }).catch(() => {});

  return tRef.id;
}

export async function rescheduleStudyTask(
  goalId: string,
  taskId: string,
  newDateIso: string,
  newTime?: string
) {
  const db = getFirebaseDb();
  const dt = new Date(`${newDateIso}T09:00:00`);
  if (Number.isNaN(dt.getTime())) return;
  const patch: Record<string, unknown> = {
    date: Timestamp.fromDate(dt),
    status: "pending",
    updatedAt: serverTimestamp(),
  };
  if (newTime) patch.scheduledTime = newTime;
  await updateDoc(doc(db, "studyGoals", goalId, "tasks", taskId), patch);
}

/**
 * Unified Task Completion Pipeline:
 * 1. Marks `studyGoals/{goalId}/tasks/{taskId}` completed (+ session note)
 * 2. Updates `studyGoals/{goalId}` completedTasksCount, progress, currentStreak & longestStreak
 * 3. Mirrors verified completion to root `study_tasks` so Dashboard 14-week Heatmap,
 *    Study Streak, Parent Weekly Digest, and School At-Risk Radar stay 100% synced!
 */
export async function completeStudyPlannerTask(params: {
  uid: string;
  goalId: string;
  taskId: string;
  subject: string;
  title: string;
  durationMinutes: number;
  activityType?: StudyTaskActivityType;
  sessionNote?: string;
  score?: number;
}) {
  const db = getFirebaseDb();
  const now = new Date();

  const taskRef = doc(db, "studyGoals", params.goalId, "tasks", params.taskId);
  const taskSnap = await getDoc(taskRef).catch(() => null);
  const alreadyDone = taskSnap?.exists() && taskSnap.data()?.status === "completed";

  await updateDoc(taskRef, {
    status: "completed",
    completedAt: Timestamp.fromDate(now),
    ...(typeof params.score === "number" ? { score: params.score } : {}),
    ...(params.sessionNote?.trim() ? { sessionNote: params.sessionNote.trim() } : {}),
    updatedAt: serverTimestamp(),
  });

  if (!alreadyDone) {
    const goalRef = doc(db, "studyGoals", params.goalId);
    const goalSnap = await getDoc(goalRef).catch(() => null);
    if (goalSnap?.exists()) {
      const g = goalSnap.data() || {};
      const nextCompleted = Number(g.completedTasksCount || 0) + 1;
      const total = Math.max(nextCompleted, Number(g.totalTasksCount || 1));
      const nextProgress = Math.min(100, Math.round((nextCompleted / total) * 100));

      const lastMs = parseTsMs(g.lastStudyDate);
      let nextStreak = Number(g.currentStreak || 0);
      if (lastMs) {
        const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        const lastD = new Date(lastMs);
        const lastStart = new Date(lastD.getFullYear(), lastD.getMonth(), lastD.getDate()).getTime();
        const diffDays = Math.round((todayStart - lastStart) / 86400000);
        if (diffDays === 1) nextStreak += 1;
        else if (diffDays > 1) nextStreak = 1;
      } else {
        nextStreak = 1;
      }
      const longestStreak = Math.max(nextStreak, Number(g.longestStreak || 0));

      await updateDoc(goalRef, {
        completedTasksCount: nextCompleted,
        progress: nextProgress,
        currentStreak: nextStreak,
        longestStreak,
        lastStudyDate: Timestamp.fromDate(now),
        status: nextProgress >= 100 ? "completed" : "active",
        updatedAt: serverTimestamp(),
      });
    }

    // Mirror to root `study_tasks` for Dashboard 14-week Heatmap & Parent/School Analytics!
    await addDoc(collection(db, "study_tasks"), {
      userId: params.uid,
      goalId: params.goalId,
      goalTaskId: params.taskId,
      title: params.title,
      subject: params.subject,
      taskType: params.activityType || "topicStudy",
      duration: params.durationMinutes,
      durationMinutes: params.durationMinutes,
      status: "completed",
      source: "study_planner",
      ...(typeof params.score === "number" ? { score: params.score } : {}),
      ...(params.sessionNote?.trim() ? { sessionNote: params.sessionNote.trim() } : {}),
      completedAt: Timestamp.fromDate(now),
      createdAt: serverTimestamp(),
    }).catch(() => {});
  }
}

export async function logStandaloneFocusSession(params: {
  uid: string;
  subject: string;
  title: string;
  durationMinutes: number;
  taskType?: StudyTaskActivityType;
  sessionNote?: string;
}) {
  const db = getFirebaseDb();
  await addDoc(collection(db, "study_tasks"), {
    userId: params.uid,
    title: params.title.trim() || `${params.subject} Focus Session`,
    subject: params.subject.trim() || "General Study",
    taskType: params.taskType || "topicStudy",
    duration: Math.max(5, params.durationMinutes),
    durationMinutes: Math.max(5, params.durationMinutes),
    status: "completed",
    source: "focus_timer",
    ...(params.sessionNote?.trim() ? { sessionNote: params.sessionNote.trim() } : {}),
    completedAt: serverTimestamp(),
    createdAt: serverTimestamp(),
  });
}

export async function updateUserDailyGoalMins(uid: string, dailyStudyGoalMins: number) {
  const db = getFirebaseDb();
  await updateDoc(doc(db, "users", uid), {
    dailyStudyGoalMins: Math.max(15, Math.min(240, dailyStudyGoalMins)),
    updatedAt: serverTimestamp(),
  });
}

export async function callGenerateAdaptiveStudySchedule(payload: {
  title: string;
  examType: string;
  subject: string;
  subjects?: string[];
  level: string;
  deadline: string;
  dailyMinutes: number;
  preferredDays: number[];
  preferredTime: string;
  syllabusId?: string | null;
  topics?: string[];
  crunchMode?: boolean;
}): Promise<{ ok: boolean; goalId: string; tasksCreated: number; crunchMode: boolean }> {
  const fn = callCloudFunction<
    typeof payload,
    { ok: boolean; goalId: string; tasksCreated: number; crunchMode: boolean }
  >("generateAdaptiveStudySchedule");
  const res = await fn(payload);
  return res.data;
}

export async function callRebalanceOverdueStudyTasks(): Promise<{
  ok: boolean;
  rescheduledCount: number;
  summary: string;
}> {
  const fn = callCloudFunction<
    Record<string, never>,
    { ok: boolean; rescheduledCount: number; summary: string }
  >("rebalanceOverdueStudyTasks");
  const res = await fn({});
  return res.data;
}

export async function callActivateExamCrunchMode(
  goalId: string,
  enabled: boolean
): Promise<{ ok: boolean; crunchMode: boolean; upgradedTasks: number }> {
  const fn = callCloudFunction<
    { goalId: string; enabled: boolean },
    { ok: boolean; crunchMode: boolean; upgradedTasks: number }
  >("activateExamCrunchMode");
  const res = await fn({ goalId, enabled });
  return res.data;
}

export async function callGetStudyGoalsCoachInsight(): Promise<{
  insight: string;
  cached: boolean;
}> {
  const fn = callCloudFunction<Record<string, never>, { insight: string; cached: boolean }>(
    "getStudyGoalsCoachInsight"
  );
  const res = await fn({});
  return res.data;
}

/**
 * Generates a true multi-event / recurring RFC-5545 `.ics` calendar file covering
 * either concrete pending tasks OR weekly recurring blocks (`RRULE:FREQ=WEEKLY`).
 */
export function downloadRecurringScheduleIcs(
  goals: WebStudyGoal[],
  tasks: WebStudyTask[]
) {
  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const icsDays = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Akeko+ AI//Smart Study Planner//EN",
    "CALSCALE:GREGORIAN",
  ];

  const pendingTasks = tasks.filter((t) => t.status === "pending").slice(0, 30);
  if (pendingTasks.length > 0) {
    pendingTasks.forEach((t) => {
      const [hh, mm] = (t.scheduledTime || "17:00").split(":").map((n) => Number(n) || 0);
      const start = new Date(`${t.dateKey}T00:00:00`);
      start.setHours(hh, mm, 0, 0);
      const end = new Date(start.getTime() + t.durationMinutes * 60000);
      lines.push(
        "BEGIN:VEVENT",
        `UID:akeko-task-${t.id}@akeko.app`,
        `DTSTART:${fmt(start)}`,
        `DTEND:${fmt(end)}`,
        `SUMMARY:Akeko+ Study: ${t.title}`,
        `DESCRIPTION:${t.subject} (${t.goalTitle}) · ${t.durationMinutes} min focus session`,
        "END:VEVENT"
      );
    });
  } else {
    goals
      .filter((g) => g.status === "active")
      .forEach((g) => {
        const [hh, mm] = (g.preferredTime || "17:00").split(":").map((n) => Number(n) || 0);
        const start = new Date();
        start.setDate(start.getDate() + 1);
        start.setHours(hh, mm, 0, 0);
        const end = new Date(start.getTime() + (g.dailyMinutes || 45) * 60000);
        const byDay = (g.preferredDays.length > 0 ? g.preferredDays : [1, 2, 3, 4, 5])
          .map((d) => icsDays[d] || "MO")
          .join(",");
        const until = g.deadlineMs ? `;UNTIL=${fmt(new Date(g.deadlineMs))}` : "";
        lines.push(
          "BEGIN:VEVENT",
          `UID:akeko-goal-${g.id}@akeko.app`,
          `DTSTART:${fmt(start)}`,
          `DTEND:${fmt(end)}`,
          `RRULE:FREQ=WEEKLY;BYDAY=${byDay}${until}`,
          `SUMMARY:Akeko+ Study: ${g.title} (${g.subject})`,
          `DESCRIPTION:Target ${g.weeklyHours} hrs/week for ${g.examType} (Due ${g.deadline})`,
          "END:VEVENT"
        );
      });
  }

  lines.push("END:VCALENDAR");
  const blob = new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `akeko-study-schedule-${toLocalDateKey(new Date())}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/**
 * Legacy helper kept for backwards compatibility.
 */
export async function fetchUserSyllabuses(uid: string): Promise<WebSyllabus[]> {
  const db = getFirebaseDb();
  const snap = await getDocs(query(collection(db, "users", uid, "syllabuses"), limit(15)));

  const items = snap.docs
    .filter((d) => d.data()?.status !== "archived")
    .map((d) => {
      const data = d.data();
      const rawMods = Array.isArray(data.modules) ? data.modules : [];
      const modules: SyllabusModuleItem[] = rawMods.map(
        (m: Record<string, unknown>, mi: number) => {
          const rawTopics = Array.isArray(m.topics) ? m.topics : [];
          return {
            id: String(m.id || `mod_${mi + 1}`),
            title: String(m.title || `Module ${mi + 1}`),
            order: Number(m.order || mi + 1),
            estimatedHours: Number(m.estimatedHours || 0),
            topics: rawTopics.map((t: Record<string, unknown>, ti: number) => {
              const status = String(t.status || "");
              return {
                id: String(t.id || `top_${mi}_${ti}`),
                title: String(t.title || `Topic ${ti + 1}`),
                order: Number(t.order || ti + 1),
                isHighYield: Boolean(t.isHighYield),
                highYieldNote: t.highYieldNote ? String(t.highYieldNote) : undefined,
                estimatedHours: Number(t.estimatedHours || 1),
                objectives: Array.isArray(t.objectives) ? t.objectives.map(String) : [],
                status,
                completed: Boolean(t.completed) || status === "mastered",
              };
            }),
          };
        }
      );

      return {
        id: d.id,
        subject: String(data.subject || "Subject"),
        examType: String(data.examType || "JAMB"),
        level: String(data.level || "Senior Secondary"),
        overview: String(data.overview || ""),
        estimatedTotalHours: Number(data.estimatedTotalHours || 0),
        modules,
        _createdMs: parseTsMs(data.createdAt),
      };
    });

  items.sort((a, b) => b._createdMs - a._createdMs);
  return items.map(({ _createdMs: _unused, ...rest }) => rest);
}

export async function saveUserSyllabus(uid: string, syllabus: WebSyllabus): Promise<string> {
  const db = getFirebaseDb();
  const ref = syllabus.id
    ? doc(db, "users", uid, "syllabuses", syllabus.id)
    : doc(collection(db, "users", uid, "syllabuses"));
  await setDoc(
    ref,
    {
      ...syllabus,
      id: ref.id,
      userId: uid,
      status: "active",
      updatedAt: serverTimestamp(),
      ...(syllabus.id ? {} : { createdAt: serverTimestamp() }),
    },
    { merge: true }
  );
  return ref.id;
}
