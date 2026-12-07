"use client";

import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { callCloudFunction, getFirebaseDb } from "@/lib/firebase/client";

// ==================== CGPA FORECASTER ====================

export type GradingScale = "5.0" | "4.0";

export interface CgpaCourseRow {
  id: string;
  code: string;
  units: number;
  grade: string;
}

export interface CgpaRecord {
  scale: GradingScale;
  priorCgpa: number;
  priorUnits: number;
  targetCgpa: number;
  nextSemesterUnits: number;
  courses: CgpaCourseRow[];
}

export async function fetchCgpaRecord(uid: string): Promise<CgpaRecord | null> {
  const db = getFirebaseDb();
  const snap = await getDoc(doc(db, "users", uid, "academic_records", "cgpa"));
  if (!snap.exists()) return null;
  const d = snap.data() || {};
  return {
    scale: d.scale === "4.0" ? "4.0" : "5.0",
    priorCgpa: typeof d.priorCgpa === "number" ? d.priorCgpa : 0,
    priorUnits: typeof d.priorUnits === "number" ? d.priorUnits : 0,
    targetCgpa: typeof d.targetCgpa === "number" ? d.targetCgpa : 4.5,
    nextSemesterUnits: typeof d.nextSemesterUnits === "number" ? d.nextSemesterUnits : 20,
    courses: Array.isArray(d.courses)
      ? d.courses.map((c: Record<string, unknown>, i: number) => ({
          id: String(c.id || `c-${i}`),
          code: String(c.code || ""),
          units: Number(c.units || 3),
          grade: String(c.grade || "A"),
        }))
      : [],
  };
}

export async function saveCgpaRecord(uid: string, record: CgpaRecord): Promise<void> {
  const db = getFirebaseDb();
  await setDoc(
    doc(db, "users", uid, "academic_records", "cgpa"),
    {
      ...record,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

// ==================== APPLICATION KANBAN TRACKER ====================

export type ApplicationStage =
  | "saved"
  | "drafting"
  | "submitted"
  | "interview"
  | "offer";

export interface TrackedApplication {
  id: string;
  title: string;
  organization: string;
  category: "Scholarship" | "Job" | "Internship / SIWES" | "Fellowship";
  stage: ApplicationStage;
  deadline?: string;
  link?: string;
  notes?: string;
  updatedAtMs: number;
}

export async function fetchTrackedApplications(
  uid: string
): Promise<TrackedApplication[]> {
  const db = getFirebaseDb();
  const snap = await getDocs(
    query(collection(db, "users", uid, "applications"), limit(100))
  );
  const items: TrackedApplication[] = snap.docs.map((d) => {
    const raw = d.data();
    const dt: Date | null = raw.updatedAt?.toDate
      ? raw.updatedAt.toDate()
      : raw.createdAt?.toDate
        ? raw.createdAt.toDate()
        : null;
    const stageRaw = String(raw.stage || "saved") as ApplicationStage;
    const validStages: ApplicationStage[] = [
      "saved",
      "drafting",
      "submitted",
      "interview",
      "offer",
    ];
    return {
      id: d.id,
      title: String(raw.title || "Untitled Application"),
      organization: String(raw.organization || ""),
      category:
        raw.category === "Job" ||
        raw.category === "Internship / SIWES" ||
        raw.category === "Fellowship"
          ? raw.category
          : "Scholarship",
      stage: validStages.includes(stageRaw) ? stageRaw : "saved",
      deadline: raw.deadline ? String(raw.deadline) : undefined,
      link: raw.link ? String(raw.link) : undefined,
      notes: raw.notes ? String(raw.notes) : undefined,
      updatedAtMs: dt ? dt.getTime() : 0,
    };
  });
  items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  return items;
}

export async function createTrackedApplication(
  uid: string,
  payload: Omit<TrackedApplication, "id" | "updatedAtMs">
): Promise<string> {
  const db = getFirebaseDb();
  const ref = await addDoc(collection(db, "users", uid, "applications"), {
    ...payload,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function moveTrackedApplication(
  uid: string,
  appId: string,
  stage: ApplicationStage
): Promise<void> {
  const db = getFirebaseDb();
  await updateDoc(doc(db, "users", uid, "applications", appId), {
    stage,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteTrackedApplication(uid: string, appId: string): Promise<void> {
  const db = getFirebaseDb();
  await deleteDoc(doc(db, "users", uid, "applications", appId));
}

// ==================== AI MOCK INTERVIEW COACH ====================

export interface InterviewMessage {
  role: "assistant" | "user";
  content: string;
}

export interface InterviewEvaluation {
  overallScore: number;
  communicationScore: number;
  clarityScore: number;
  domainScore: number;
  verdict: string;
  strengths: string[];
  improvements: string[];
  modelAnswerTips: string[];
}

export interface SavedMockInterview {
  id: string;
  interviewType: string;
  roleOrProgram: string;
  difficulty: string;
  overallScore: number;
  verdict: string;
  dateLabel: string;
  timestampMs: number;
}

export async function callMockInterviewTurn(payload: {
  interviewType: string;
  roleOrProgram: string;
  difficulty: string;
  action: "start" | "answer" | "evaluate";
  history: InterviewMessage[];
  candidateAnswer?: string;
  candidateContext?: string;
}): Promise<{ ok: boolean; reply?: string; evaluation?: InterviewEvaluation }> {
  const fn = callCloudFunction<
    typeof payload,
    { ok: boolean; reply?: string; evaluation?: InterviewEvaluation }
  >("runMockInterviewTurn");
  const res = await fn(payload);
  return res.data;
}

export async function saveMockInterviewSession(
  uid: string,
  data: {
    interviewType: string;
    roleOrProgram: string;
    difficulty: string;
    messages: InterviewMessage[];
    evaluation: InterviewEvaluation;
  }
): Promise<string> {
  const db = getFirebaseDb();
  const ref = await addDoc(collection(db, "users", uid, "mock_interviews"), {
    ...data,
    overallScore: data.evaluation.overallScore,
    verdict: data.evaluation.verdict,
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

export async function fetchPastMockInterviews(uid: string): Promise<SavedMockInterview[]> {
  const db = getFirebaseDb();
  const snap = await getDocs(
    query(collection(db, "users", uid, "mock_interviews"), limit(20))
  );
  const list: SavedMockInterview[] = snap.docs.map((d) => {
    const raw = d.data();
    const dt: Date | null = raw.createdAt?.toDate ? raw.createdAt.toDate() : null;
    return {
      id: d.id,
      interviewType: String(raw.interviewType || "Mock Interview"),
      roleOrProgram: String(raw.roleOrProgram || ""),
      difficulty: String(raw.difficulty || "Standard"),
      overallScore: Number(raw.overallScore || raw.evaluation?.overallScore || 0),
      verdict: String(raw.verdict || raw.evaluation?.verdict || "Completed"),
      dateLabel: dt
        ? new Intl.DateTimeFormat("en-NG", { month: "short", day: "numeric" }).format(dt)
        : "Recent",
      timestampMs: dt ? dt.getTime() : 0,
    };
  });
  list.sort((a, b) => b.timestampMs - a.timestampMs);
  return list;
}

// ==================== WEEKLY PARENT DIGEST ====================

export interface WeeklyDigestChildSummary {
  childUid: string;
  childName: string;
  classLabel: string;
  mocksThisWeek: number;
  avgPercent: number | null;
  tasksThisWeek: number;
  activeGoals: number;
  focusSubject: string | null;
  aiCreditsRemaining: number;
}

export interface ParentWeeklyDigest {
  weekId: string;
  generatedAtIso: string;
  childrenCount: number;
  children: WeeklyDigestChildSummary[];
  whatsappText: string;
}

export async function triggerParentWeeklyDigest(): Promise<ParentWeeklyDigest> {
  const fn = callCloudFunction<Record<string, never>, { ok: boolean; digest: ParentWeeklyDigest }>(
    "generateParentWeeklyDigest"
  );
  const res = await fn({});
  return res.data.digest;
}

export async function fetchParentWeeklyDigests(
  parentUid: string
): Promise<ParentWeeklyDigest[]> {
  const db = getFirebaseDb();
  const snap = await getDocs(
    query(collection(db, "users", parentUid, "weekly_digests"), limit(8))
  );
  return snap.docs
    .map((d) => d.data() as ParentWeeklyDigest)
    .sort((a, b) => String(b.generatedAtIso || "").localeCompare(String(a.generatedAtIso || "")));
}
