"use client";

import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import { callCloudFunction, getFirebaseDb } from "@/lib/firebase/client";
import type { HeatmapDay } from "@/services/dashboard-web-service";

export interface ParentPermissions {
  viewExamScores: boolean;
  viewStudyActivity: boolean;
  assignStudyGoals: boolean;
  manageAiCredits: boolean;
  restrictCommunityDm: boolean;
}

export interface ParentChildLink {
  id: string;
  parentUid: string;
  parentName: string;
  childUid: string;
  childName: string;
  childEmail?: string;
  educationLevel?: string;
  currentClass?: string;
  academicStream?: string;
  linkType: "managed" | "linked";
  status: "active" | "revoked";
  weeklyCreditAllowance: number;
  permissions: ParentPermissions;
}

export interface HydratedChildProfile extends ParentChildLink {
  aiCredits: number;
  isUnlimited: boolean;
  currentSubjects: string[];
  discipline?: string;
  currentLevel?: string;
  institution?: string;
  careerPathChoice?: string;
  specialization?: string;
  latestCareerSummary?: {
    topMatchTitle: string;
    topMatchScore?: number;
    recommendedStream?: string | null;
    archetype?: string;
  } | null;
  country?: string;
  state?: string;
  city?: string;
  dailyStudyGoalMins?: number;
}

export interface ChildExamSession {
  id: string;
  examType: string;
  subject: string;
  status: string;
  score?: number;
  total?: number;
  percent?: number;
  dateLabel: string;
  timestampMs: number;
}

export interface SubjectPerformanceItem {
  subject: string;
  sessions: number;
  avgPercent: number;
}

export interface ChildStudyGoal {
  id: string;
  title: string;
  examType: string;
  subject?: string;
  status: string;
  progress: number;
  deadlineLabel: string;
  assignedByParentId?: string;
  assignedByParentName?: string;
}

export interface ChildProgressSnapshot {
  completedExamsCount: number;
  totalExamsCount: number;
  avgExamScorePercent: number | null;
  recentExams: ChildExamSession[];
  subjectPerformance: SubjectPerformanceItem[];
  goals: ChildStudyGoal[];
  heatmapDays: HeatmapDay[];
  currentStreak: number;
  totalActivityPoints: number;
  syllabusesCount: number;
  syllabusMasteryPercent: number | null;
}

function toDayKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseLinkDoc(id: string, raw: Record<string, unknown>): ParentChildLink {
  const permsRaw = (raw.permissions as Record<string, unknown> | undefined) || {};
  return {
    id,
    parentUid: String(raw.parentUid || ""),
    parentName: String(raw.parentName || "Parent"),
    childUid: String(raw.childUid || ""),
    childName: String(raw.childName || "Student"),
    childEmail: raw.childEmail ? String(raw.childEmail) : undefined,
    educationLevel: raw.educationLevel ? String(raw.educationLevel) : undefined,
    currentClass: raw.currentClass ? String(raw.currentClass) : undefined,
    academicStream: raw.academicStream ? String(raw.academicStream) : undefined,
    linkType: raw.linkType === "managed" ? "managed" : "linked",
    status: raw.status === "revoked" ? "revoked" : "active",
    weeklyCreditAllowance:
      typeof raw.weeklyCreditAllowance === "number" ? raw.weeklyCreditAllowance : 50,
    permissions: {
      viewExamScores: permsRaw.viewExamScores !== false,
      viewStudyActivity: permsRaw.viewStudyActivity !== false,
      assignStudyGoals: permsRaw.assignStudyGoals !== false,
      manageAiCredits: permsRaw.manageAiCredits !== false,
      restrictCommunityDm: Boolean(permsRaw.restrictCommunityDm),
    },
  };
}

export async function fetchLinkedChildren(
  parentUid: string
): Promise<HydratedChildProfile[]> {
  const db = getFirebaseDb();
  const snap = await getDocs(
    query(collection(db, "parent_child_links"), where("parentUid", "==", parentUid))
  );

  const activeLinks = snap.docs
    .map((d) => parseLinkDoc(d.id, d.data() as Record<string, unknown>))
    .filter((l) => l.status === "active");

  const hydrated = await Promise.all(
    activeLinks.map(async (link): Promise<HydratedChildProfile> => {
      try {
        const userSnap = await getDoc(doc(db, "users", link.childUid));
        const u = (userSnap.data() || {}) as Record<string, unknown>;
        return {
          ...link,
          childName: String(u.fullName || u.displayName || link.childName),
          childEmail: u.email ? String(u.email) : link.childEmail,
          educationLevel: u.educationLevel
            ? String(u.educationLevel)
            : link.educationLevel,
          currentClass: u.currentClass
            ? String(u.currentClass)
            : u.currentLevel
              ? String(u.currentLevel)
              : link.currentClass,
          academicStream: u.academicStream
            ? String(u.academicStream)
            : link.academicStream,
          aiCredits: typeof u.ai_credits === "number" ? u.ai_credits : 0,
          isUnlimited: Boolean(u.ai_unlimited || u.is_unlimited),
          currentSubjects: Array.isArray(u.currentSubjects)
            ? u.currentSubjects.map(String)
            : [],
          discipline: u.discipline ? String(u.discipline) : u.course ? String(u.course) : undefined,
          currentLevel: u.currentLevel ? String(u.currentLevel) : undefined,
          institution: u.institution ? String(u.institution) : undefined,
          careerPathChoice: u.careerPathChoice ? String(u.careerPathChoice) : undefined,
          specialization: u.specialization ? String(u.specialization) : undefined,
          latestCareerSummary:
            u.latestCareerSummary &&
            typeof u.latestCareerSummary === "object" &&
            (u.latestCareerSummary as Record<string, unknown>).topMatchTitle
              ? {
                  topMatchTitle: String(
                    (u.latestCareerSummary as Record<string, unknown>).topMatchTitle
                  ),
                  topMatchScore: Number(
                    (u.latestCareerSummary as Record<string, unknown>).topMatchScore || 0
                  ),
                  recommendedStream: (u.latestCareerSummary as Record<string, unknown>)
                    .recommendedStream
                    ? String(
                        (u.latestCareerSummary as Record<string, unknown>).recommendedStream
                      )
                    : null,
                  archetype: (u.latestCareerSummary as Record<string, unknown>).archetype
                    ? String((u.latestCareerSummary as Record<string, unknown>).archetype)
                    : undefined,
                }
              : null,
          country: u.country ? String(u.country) : undefined,
          state: u.state ? String(u.state) : undefined,
          city: u.city ? String(u.city) : undefined,
          dailyStudyGoalMins:
            typeof u.dailyStudyGoalMins === "number" ? u.dailyStudyGoalMins : undefined,
        };
      } catch {
        return {
          ...link,
          aiCredits: 0,
          isUnlimited: false,
          currentSubjects: [],
        };
      }
    })
  );

  hydrated.sort((a, b) => a.childName.localeCompare(b.childName));
  return hydrated;
}

export async function fetchStudentLinkedParents(
  childUid: string
): Promise<ParentChildLink[]> {
  const db = getFirebaseDb();
  const snap = await getDocs(
    query(collection(db, "parent_child_links"), where("childUid", "==", childUid))
  );
  return snap.docs
    .map((d) => parseLinkDoc(d.id, d.data() as Record<string, unknown>))
    .filter((l) => l.status === "active");
}

export async function fetchChildProgressSnapshot(
  childUid: string
): Promise<ChildProgressSnapshot> {
  const db = getFirebaseDb();
  const now = new Date();
  const daysCount = 98; // 14 weeks
  const startDate = new Date(now);
  startDate.setDate(now.getDate() - (daysCount - 1));
  startDate.setHours(0, 0, 0, 0);

  const [examsRes, goalsRes, tasksRes, syllabiRes] = await Promise.allSettled([
    getDocs(
      query(
        collection(db, "exam_prep", "sessions", "items"),
        where("user_id", "==", childUid),
        limit(60)
      )
    ),
    getDocs(
      query(
        collection(db, "studyGoals"),
        where("userId", "==", childUid),
        limit(25)
      )
    ),
    getDocs(
      query(
        collection(db, "study_tasks"),
        where("userId", "==", childUid),
        limit(150)
      )
    ),
    getDocs(collection(db, "users", childUid, "syllabuses")),
  ]);

  const activityByDay = new Map<string, number>();

  // 1. Exam sessions + subject averages
  const allExams: ChildExamSession[] = [];
  const subjectTotals = new Map<string, { sumPercent: number; count: number }>();
  let completedPercentSum = 0;
  let completedWithScoreCount = 0;
  let completedExamsCount = 0;

  if (examsRes.status === "fulfilled") {
    examsRes.value.docs.forEach((d) => {
      const data = d.data();
      const status = String(data.status || "in_progress");
      const dt: Date | null = data.last_updated?.toDate
        ? data.last_updated.toDate()
        : data.created_at?.toDate
          ? data.created_at.toDate()
          : null;
      const timestampMs = dt ? dt.getTime() : 0;

      const score = typeof data.score === "number" ? data.score : undefined;
      const total = typeof data.total === "number" ? data.total : undefined;
      const percent =
        score !== undefined && total !== undefined && total > 0
          ? Math.round((score / total) * 100)
          : undefined;

      const subject = String(data.subject || "General");
      if (status === "completed") {
        completedExamsCount += 1;
        if (dt && dt >= startDate) {
          const key = toDayKey(dt);
          activityByDay.set(key, (activityByDay.get(key) || 0) + 2);
        }
        if (percent !== undefined) {
          completedPercentSum += percent;
          completedWithScoreCount += 1;
          const prev = subjectTotals.get(subject) || { sumPercent: 0, count: 0 };
          subjectTotals.set(subject, {
            sumPercent: prev.sumPercent + percent,
            count: prev.count + 1,
          });
        }
      }

      allExams.push({
        id: d.id,
        examType: String(data.exam_type || data.examType || data.mode || "Exam"),
        subject,
        status,
        score,
        total,
        percent,
        dateLabel: dt
          ? new Intl.DateTimeFormat("en-NG", { month: "short", day: "numeric" }).format(dt)
          : "Recent",
        timestampMs,
      });
    });
  }

  allExams.sort((a, b) => b.timestampMs - a.timestampMs);

  const subjectPerformance: SubjectPerformanceItem[] = Array.from(subjectTotals.entries())
    .map(([subject, stats]) => ({
      subject,
      sessions: stats.count,
      avgPercent: Math.round(stats.sumPercent / stats.count),
    }))
    .sort((a, b) => a.avgPercent - b.avgPercent);

  // 2. Study tasks for heatmap
  if (tasksRes.status === "fulfilled") {
    tasksRes.value.docs.forEach((d) => {
      const data = d.data();
      if (String(data.status || "") !== "completed") return;
      const completedAt: Date | null = data.completedAt?.toDate
        ? data.completedAt.toDate()
        : null;
      if (completedAt && completedAt >= startDate) {
        const key = toDayKey(completedAt);
        activityByDay.set(key, (activityByDay.get(key) || 0) + 1);
      }
    });
  }

  // 3. Study goals
  const goals: ChildStudyGoal[] = [];
  if (goalsRes.status === "fulfilled") {
    goalsRes.value.docs.forEach((d) => {
      const g = d.data();
      const deadlineDt: Date | null = g.deadline?.toDate ? g.deadline.toDate() : null;
      goals.push({
        id: d.id,
        title: String(g.title || g.examType || "Study Goal"),
        examType: String(g.examType || "Study"),
        subject: g.subject ? String(g.subject) : undefined,
        status: String(g.status || "active"),
        progress: typeof g.progress === "number" ? Math.round(g.progress) : 0,
        deadlineLabel: deadlineDt
          ? new Intl.DateTimeFormat("en-NG", { month: "short", day: "numeric", year: "numeric" }).format(
              deadlineDt
            )
          : "No deadline",
        assignedByParentId: g.assignedByParentId ? String(g.assignedByParentId) : undefined,
        assignedByParentName: g.assignedByParentName
          ? String(g.assignedByParentName)
          : undefined,
      });
    });
  }

  // 4. Syllabuses mastery
  let syllabusesCount = 0;
  let syllabusMasteryPercent: number | null = null;
  if (syllabiRes.status === "fulfilled") {
    syllabusesCount = syllabiRes.value.docs.length;
    let totalUnits = 0;
    let completedUnits = 0;
    syllabiRes.value.docs.forEach((d) => {
      const s = d.data();
      const chapters = Array.isArray(s.chapters)
        ? s.chapters
        : Array.isArray(s.topics)
          ? s.topics
          : [];
      chapters.forEach((ch: Record<string, unknown>) => {
        totalUnits += 1;
        if (ch?.completed === true || ch?.status === "completed") {
          completedUnits += 1;
        }
      });
    });
    if (totalUnits > 0) {
      syllabusMasteryPercent = Math.round((completedUnits / totalUnits) * 100);
    }
  }

  // 5. Build 98-day heatmap & streak
  const heatmapDays: HeatmapDay[] = [];
  let totalActivityPoints = 0;
  for (let i = 0; i < daysCount; i++) {
    const dt = new Date(startDate);
    dt.setDate(startDate.getDate() + i);
    const key = toDayKey(dt);
    const count = activityByDay.get(key) || 0;
    totalActivityPoints += count;
    const level: 0 | 1 | 2 | 3 | 4 =
      count >= 5 ? 4 : count >= 3 ? 3 : count === 2 ? 2 : count === 1 ? 1 : 0;
    heatmapDays.push({ dateKey: key, count, level });
  }

  let currentStreak = 0;
  let cursor = heatmapDays.length - 1;
  if (heatmapDays[cursor]?.count === 0) cursor -= 1;
  while (cursor >= 0 && heatmapDays[cursor].count > 0) {
    currentStreak += 1;
    cursor -= 1;
  }

  return {
    completedExamsCount,
    totalExamsCount: allExams.length,
    avgExamScorePercent:
      completedWithScoreCount > 0
        ? Math.round(completedPercentSum / completedWithScoreCount)
        : null,
    recentExams: allExams.slice(0, 8),
    subjectPerformance,
    goals,
    heatmapDays,
    currentStreak,
    totalActivityPoints,
    syllabusesCount,
    syllabusMasteryPercent,
  };
}

export async function assignStudyGoalToChild(input: {
  parentUid: string;
  parentName: string;
  childUid: string;
  title: string;
  examType: string;
  subject?: string;
  deadlineDate: string;
}): Promise<string> {
  // Prefer Cloud Function so the child also receives an instant in-app notification
  try {
    const fn = callCloudFunction<
      {
        childUid: string;
        title: string;
        examType: string;
        subject?: string;
        deadlineDate: string;
      },
      { ok: boolean; goalId: string }
    >("assignParentStudyGoal");
    const res = await fn({
      childUid: input.childUid,
      title: input.title.trim(),
      examType: input.examType.trim() || "Study Target",
      subject: input.subject?.trim() || "",
      deadlineDate: input.deadlineDate,
    });
    if (res.data?.goalId) return res.data.goalId;
  } catch {
    // Fallback to direct write
  }

  const db = getFirebaseDb();
  const parsedDeadline = input.deadlineDate ? new Date(input.deadlineDate) : null;
  const deadline =
    parsedDeadline && !Number.isNaN(parsedDeadline.getTime())
      ? Timestamp.fromDate(parsedDeadline)
      : Timestamp.fromDate(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000));

  const ref = await addDoc(collection(db, "studyGoals"), {
    userId: input.childUid,
    title: input.title.trim(),
    examType: input.examType.trim() || "Study Target",
    subject: input.subject?.trim() || "",
    deadline,
    status: "active",
    progress: 0,
    completedTasksCount: 0,
    totalTasksCount: 0,
    assignedByParentId: input.parentUid,
    assignedByParentName: input.parentName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export interface ExtendedChildGuardrails {
  restrictCommunityDm: boolean;
  weeklyCreditAllowance: number;
  quietHoursStart?: string;
  quietHoursEnd?: string;
  examFocusMode?: boolean;
  accountPaused?: boolean;
}

export async function updateChildGuardrails(
  linkId: string,
  updates: {
    childUid?: string;
    permissions: ParentPermissions;
    weeklyCreditAllowance: number;
    quietHoursStart?: string;
    quietHoursEnd?: string;
    examFocusMode?: boolean;
    accountPaused?: boolean;
  }
): Promise<void> {
  const childUid = updates.childUid || linkId.split("_")[1] || "";
  if (childUid) {
    try {
      const fn = callCloudFunction<
        {
          childUid: string;
          restrictCommunityDm: boolean;
          weeklyCreditAllowance: number;
          quietHoursStart?: string;
          quietHoursEnd?: string;
          examFocusMode?: boolean;
          accountPaused?: boolean;
        },
        { ok: boolean }
      >("updateChildGuardrails");
      await fn({
        childUid,
        restrictCommunityDm: updates.permissions.restrictCommunityDm,
        weeklyCreditAllowance: updates.weeklyCreditAllowance,
        quietHoursStart: updates.quietHoursStart || "",
        quietHoursEnd: updates.quietHoursEnd || "",
        examFocusMode: Boolean(updates.examFocusMode),
        accountPaused: Boolean(updates.accountPaused),
      });
      return;
    } catch {
      // Fallback to link doc update
    }
  }

  const db = getFirebaseDb();
  await updateDoc(doc(db, "parent_child_links", linkId), {
    permissions: updates.permissions,
    weeklyCreditAllowance: updates.weeklyCreditAllowance,
    updatedAt: serverTimestamp(),
  });
}

export async function updateManagedChildProfileCall(payload: {
  childUid: string;
  childName?: string;
  educationLevel?: string;
  currentClass?: string;
  academicStream?: string;
  currentSubjects?: string[];
  dailyStudyGoalMins?: number;
  preferredLanguage?: string;
}): Promise<{ ok: boolean; childUid: string }> {
  const fn = callCloudFunction<typeof payload, { ok: boolean; childUid: string }>(
    "updateManagedChildProfile"
  );
  const res = await fn(payload);
  return res.data;
}

export interface ChildActivitySummary {
  ok: boolean;
  tutorTopics: Array<{
    id: string;
    subject: string;
    topic: string;
    mode: string;
    updatedAtMs: number;
  }>;
  mistakeStats: {
    unresolved: number;
    conquered: number;
  };
  schoolBridge: {
    institutionId: string;
    institutionName: string;
    className: string;
    status: string;
    upcomingAssignments: Array<{
      id: string;
      title: string;
      subject: string;
      examType: string;
      dueDateIso: string | null;
    }>;
  } | null;
  guardrails: ExtendedChildGuardrails | null;
}

export async function fetchChildActivitySummary(
  childUid: string
): Promise<ChildActivitySummary> {
  const fn = callCloudFunction<{ childUid: string }, ChildActivitySummary>(
    "getParentChildActivitySummary"
  );
  const res = await fn({ childUid });
  return res.data;
}

export async function revokeChildLink(linkId: string): Promise<void> {
  const db = getFirebaseDb();
  await updateDoc(doc(db, "parent_child_links", linkId), {
    status: "revoked",
    updatedAt: serverTimestamp(),
  });
}

export interface CreateManagedChildRequest {
  childName: string;
  emailOrUsername?: string;
  pinPassword?: string;
  educationLevel: string;
  currentClass: string;
  currentLevel?: string;
  academicStream: string;
  currentSubjects: string[];
  discipline?: string;
  currentCourses?: string[];
  careerPathChoice?: string;
  specialization?: string;
  preferredLanguage?: string;
  country?: string;
  state?: string;
  city?: string;
  weeklyCreditAllowance: number;
  restrictCommunityDm?: boolean;
}

export interface CreateManagedChildResponse {
  ok: boolean;
  childUid: string;
  childName: string;
  username?: string | null;
  loginEmail: string;
  password: string;
  linkId: string;
}

export async function createManagedChild(
  payload: CreateManagedChildRequest
): Promise<CreateManagedChildResponse> {
  const fn = callCloudFunction<CreateManagedChildRequest, CreateManagedChildResponse>(
    "createManagedChildAccount"
  );
  const res = await fn(payload);
  return res.data;
}

export async function resetChildPassword(
  childUid: string,
  newPassword?: string
): Promise<{ ok: boolean; childUid: string; newPassword: string }> {
  const fn = callCloudFunction<
    { childUid: string; newPassword?: string },
    { ok: boolean; childUid: string; newPassword: string }
  >("resetManagedChildPassword");
  const res = await fn({ childUid, ...(newPassword ? { newPassword } : {}) });
  return res.data;
}

export interface FamilyInviteCodeResponse {
  ok: boolean;
  code: string;
  expiresAtIso: string;
}

export async function generateFamilyInviteCode(): Promise<FamilyInviteCodeResponse> {
  const fn = callCloudFunction<Record<string, never>, FamilyInviteCodeResponse>(
    "createFamilyInviteCode"
  );
  const res = await fn({});
  return res.data;
}

export interface RedeemInviteCodeResponse {
  ok: boolean;
  linkId: string;
  parentName: string;
}

export async function redeemFamilyCode(code: string): Promise<RedeemInviteCodeResponse> {
  const fn = callCloudFunction<{ code: string }, RedeemInviteCodeResponse>(
    "redeemFamilyInviteCode"
  );
  const res = await fn({ code: code.trim().toUpperCase() });
  return res.data;
}

export interface TransferCreditsResponse {
  ok: boolean;
  parentBalance: number;
  childBalance: number;
}

export async function sendFamilyCredits(
  childUid: string,
  amount: number
): Promise<TransferCreditsResponse> {
  const fn = callCloudFunction<{ childUid: string; amount: number }, TransferCreditsResponse>(
    "transferFamilyCredits"
  );
  const res = await fn({ childUid, amount });
  return res.data;
}
