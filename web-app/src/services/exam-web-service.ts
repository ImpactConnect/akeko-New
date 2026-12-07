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
  setDoc,
  updateDoc,
  where,
  type QueryConstraint,
} from "firebase/firestore";
import { callCloudFunction, getFirebaseDb } from "@/lib/firebase/client";
import type {
  ChallengeRules,
  ExamQuestionItem,
  RagEvaluation,
  TheorySubQuestion,
} from "@/stores/use-exam-session-store";

export interface ExamConfigMap {
  [examType: string]: string[];
}

export interface ExamSessionHistoryItem {
  id: string;
  examType: string;
  subject: string;
  mode: string;
  status: string;
  score: number;
  total: number;
  scorePercent: number;
  year?: string;
  questionType?: string;
  timeSpentSeconds?: number;
  updatedAtMs: number;
}

export interface StudentWeaknessItem {
  id: string;
  subject: string;
  topic: string;
  scorePercent?: number;
  status?: string;
  classification?: "strength" | "weakness";
  source?: string;
  attempts?: number;
  updatedAtMs?: number;
}

export interface StudentStrengthWeaknessProfile {
  strengths: StudentWeaknessItem[];
  weaknesses: StudentWeaknessItem[];
}

export interface ScopedExamBank {
  id: string;
  scope: "institution" | "parent";
  sourceId: string;
  sourceName: string;
  title: string;
  subject: string;
  term: string;
  category: "past" | "practice" | "mock";
  level: string;
  classId?: string;
  questionFormat: "MCQ" | "Theory" | "all";
  questionCount: number;
  questions: ExamQuestionItem[];
  createdByName?: string;
  updatedAtMs: number;
}

export interface ScheduledExamSubmission {
  score: number;
  total: number;
  scorePercent: number;
  elapsedSeconds?: number;
  sessionId?: string | null;
  completedAtMs?: number;
}

export interface ScheduledExamItem {
  id: string;
  sourceType: "institution" | "parent";
  sourceId: string;
  sourceLabel: string;
  creatorUid: string;
  creatorName: string;
  title: string;
  subject: string;
  term?: string;
  category?: string;
  examBoardSource?: string;
  bankId?: string | null;
  targetScope: "all" | "class" | "student";
  targetClassId?: string | null;
  targetClassName?: string | null;
  targetUids: string[];
  targetCount: number;
  availableFromMs: number;
  availableUntilMs: number;
  pacingMode: "timed_cbt" | "ai_assisted";
  allowAiTools: boolean;
  durationMinutes: number;
  questionCount: number;
  questions: ExamQuestionItem[];
  submissions: Record<string, ScheduledExamSubmission>;
  createdAtMs: number;
}

export interface PacingCoachInsight {
  avgSecondsPerQuestion: number;
  rushedWrongCount: number;
  slowWrongCount: number;
  shakyRetryCount: number;
  summary: string;
}

export interface ExamDiagnosisResult {
  diagnosis: {
    headline: string;
    summary: string;
    strengths: string[];
    weaknesses: string[];
    recommendations: string[];
    topWeakTopic: string | null;
  };
  topicBreakdown: Array<{
    topic: string;
    correct: number;
    total: number;
    percent: number;
  }>;
  pacingCoach?: PacingCoachInsight | null;
}

export interface MistakeVaultItem {
  id: string;
  subject: string;
  examType: string;
  topic: string;
  question: string;
  options: string[];
  correctAnswer: string;
  lastChosen: string;
  explanation?: string;
  status: "unresolved" | "improving" | "conquered";
  consecutiveCorrect: number;
  missCount: number;
  errorType?: string;
  updatedAtMs: number;
}

export interface PeerChallengeEntry {
  uid: string;
  name: string;
  score: number;
  total: number;
  scorePercent: number;
  elapsedSeconds: number;
  tabSwitches?: number;
  completedAtMs?: number;
}

export interface PeerChallengeActiveParticipant {
  uid: string;
  name: string;
  status: "in_progress" | "submitted";
  attemptCount: number;
  tabSwitches: number;
  startedAtMs?: number;
}

export interface PeerChallengeItem {
  code: string;
  title: string;
  subject: string;
  examType: string;
  durationMinutes: number;
  questionCount: number;
  questions: ExamQuestionItem[];
  creatorUid: string;
  creatorName: string;
  sourceType: "admin" | "institution" | "student";
  sourceId: string;
  sourceLabel: string;
  status: "active" | "paused" | "closed";
  availableFromMs: number;
  availableUntilMs: number;
  targetScope: string;
  targetClassId?: string | null;
  targetLabel: string;
  targetUids: string[];
  invitedCount: number;
  allowPublicCodeJoin: boolean;
  rules: ChallengeRules;
  activeParticipants: Record<string, PeerChallengeActiveParticipant>;
  entries: PeerChallengeEntry[];
  createdAtMs?: number;
}

export interface AdminChallengeTargetData {
  institutions: Array<{
    id: string;
    name: string;
    shortCode: string;
    institutionType: string;
  }>;
  students: Array<{
    uid: string;
    fullName: string;
    email: string;
    educationLevel: string;
    currentClass: string;
    academicStream: string;
    institutionId: string;
  }>;
}

export interface OfflineExamPack {
  id: string;
  title: string;
  examType: string;
  subject: string;
  year: string;
  savedAtMs: number;
  questions: ExamQuestionItem[];
}

const SUPPORTED_EXAM_ORDER = ["JAMB", "WAEC", "NECO"];

export function stripLeadingOptionLabel(opt: string): string {
  return String(opt || "")
    .trim()
    .replace(/^[A-Ea-e]\s*[.):\-]\s+/, "")
    .trim();
}

export function normalizeCloudQuestion(
  raw: Record<string, unknown>,
  idx: number
): ExamQuestionItem {
  const rawOptions = Array.isArray(raw.options)
    ? raw.options
        .map((o) => stripLeadingOptionLabel(typeof o === "string" ? o : String(o ?? "")))
        .filter(Boolean)
    : [raw.optionA, raw.optionB, raw.optionC, raw.optionD, raw.optionE]
        .filter((v) => v !== undefined && v !== null && String(v).trim() !== "")
        .map((v) => stripLeadingOptionLabel(String(v)));

  const rawType = String(raw.type || raw.question_type || "").toLowerCase();
  const isTheory = rawType === "theory" || rawType === "essay" || rawOptions.length === 0;
  const rawSubs = Array.isArray(raw.sub_questions)
    ? raw.sub_questions
    : Array.isArray(raw.subQuestions)
      ? raw.subQuestions
      : [];
  const subQuestions: TheorySubQuestion[] | undefined =
    rawSubs.length > 0
      ? rawSubs
          .filter((sq): sq is Record<string, unknown> => Boolean(sq && typeof sq === "object"))
          .map((sq, sIdx) => ({
            id: String(sq.id || sq.label || `part_${sIdx + 1}`),
            label: String(sq.label || `${String.fromCharCode(97 + sIdx)})`),
            prompt: String(sq.prompt || sq.text || ""),
            maxMarks: Number(sq.maxMarks || sq.max_marks || 5),
            markingPoints: Array.isArray(sq.markingPoints)
              ? sq.markingPoints.map(String)
              : undefined,
          }))
      : undefined;

  const rawStimType = String(raw.stimulus_type || raw.stimulusType || "").toLowerCase();
  const stimulusType: ExamQuestionItem["stimulusType"] =
    rawStimType === "cloze" ||
    rawStimType === "diagram" ||
    rawStimType === "table_chart" ||
    rawStimType === "case_study" ||
    rawStimType === "passage"
      ? rawStimType
      : undefined;

  return {
    id: String(raw.id || `q-${idx}`),
    questionNumber:
      typeof raw.question_number === "number"
        ? raw.question_number
        : Number.parseInt(String(raw.question_number || ""), 10) || idx + 1,
    question: String(raw.question_text || raw.question || raw.text || ""),
    instruction: raw.instruction ? String(raw.instruction) : undefined,
    passage: raw.passage
      ? String(raw.passage)
      : raw.passage_text
        ? String(raw.passage_text)
        : undefined,
    passageId: raw.passage_id ? String(raw.passage_id) : undefined,
    stimulusId: raw.stimulus_id
      ? String(raw.stimulus_id)
      : raw.stimulusId
        ? String(raw.stimulusId)
        : raw.passage_id
          ? String(raw.passage_id)
          : undefined,
    stimulusType,
    stimulusTitle: raw.stimulus_title
      ? String(raw.stimulus_title)
      : raw.stimulusTitle
        ? String(raw.stimulusTitle)
        : undefined,
    groupIndex: typeof raw.group_index === "number" ? raw.group_index : undefined,
    groupSize: typeof raw.group_size === "number" ? raw.group_size : undefined,
    imageUrl: raw.image_url
      ? String(raw.image_url)
      : raw.imageUrl
        ? String(raw.imageUrl)
        : raw.media_url
          ? String(raw.media_url)
          : undefined,
    type: isTheory ? "theory" : "mcq",
    options: rawOptions,
    correctAnswer: String(
      raw.correct_answer || raw.correctAnswer || raw.correct_option || raw.answer || ""
    ).trim(),
    explanation: raw.explanation ? String(raw.explanation) : undefined,
    topic: raw.topic ? String(raw.topic) : undefined,
    year: raw.year ? String(raw.year) : undefined,
    difficulty:
      raw.difficulty === "easy" || raw.difficulty === "hard" || raw.difficulty === "medium"
        ? raw.difficulty
        : undefined,
    subQuestions,
  };
}

/**
 * Reads `exam_config` collection (public read in firestore.rules) and returns
 * configured exams (filtered to JAMB, WAEC, NECO or any configured national exam with subjects).
 */
export async function fetchExamConfigMap(): Promise<ExamConfigMap> {
  const db = getFirebaseDb();
  const snap = await getDocs(collection(db, "exam_config"));
  const map: ExamConfigMap = {};

  snap.docs.forEach((d) => {
    const data = d.data();
    const subjects = Array.isArray(data?.subjects)
      ? data.subjects.map((s) => String(s).trim()).filter(Boolean).sort()
      : [];
    if (subjects.length > 0 && SUPPORTED_EXAM_ORDER.includes(d.id.toUpperCase())) {
      map[d.id] = subjects;
    }
  });

  // If exam_config uses non-uppercase keys or additional exams with subjects, keep them if map empty
  if (Object.keys(map).length === 0) {
    snap.docs.forEach((d) => {
      const data = d.data();
      const subjects = Array.isArray(data?.subjects)
        ? data.subjects.map((s) => String(s).trim()).filter(Boolean).sort()
        : [];
      if (subjects.length > 0) {
        map[d.id] = subjects;
      }
    });
  }

  return map;
}

/**
 * Fast 1-doc-per-subject probe to check which subjects actually have live questions
 * stored in `past_questions/{examType}/{subject}/questions/all_questions`.
 */
export async function checkExamSubjectsAvailability(
  examType: string,
  subjects: string[]
): Promise<Record<string, boolean>> {
  const db = getFirebaseDb();
  const entries = await Promise.all(
    subjects.map(async (sub) => {
      try {
        const snap = await getDocs(
          query(
            collection(db, "past_questions", examType, sub, "questions", "all_questions"),
            limit(1)
          )
        );
        return [sub, !snap.empty] as const;
      } catch {
        return [sub, false] as const;
      }
    })
  );
  return Object.fromEntries(entries);
}

/**
 * Resolves `passage_id` references from `past_questions/{examType}/{subject}/passages/all_passages/{passageId}`.
 */
async function attachPassages(
  examType: string,
  subject: string,
  questions: ExamQuestionItem[]
): Promise<ExamQuestionItem[]> {
  const missingIds = Array.from(
    new Set(questions.filter((q) => !q.passage && q.passageId).map((q) => q.passageId!))
  );
  if (missingIds.length === 0) return questions;

  const db = getFirebaseDb();
  const passageCache = new Map<string, string>();
  await Promise.all(
    missingIds.map(async (pid) => {
      try {
        const snap = await getDoc(
          doc(db, "past_questions", examType, subject, "passages", "all_passages", pid)
        );
        if (snap.exists()) {
          const pdata = snap.data();
          const text = String(pdata.text || pdata.passage || pdata.content || "").trim();
          if (text) passageCache.set(pid, text);
        }
      } catch {
        // ignore passage lookup error
      }
    })
  );

  return questions.map((q) =>
    !q.passage && q.passageId && passageCache.has(q.passageId)
      ? { ...q, passage: passageCache.get(q.passageId) }
      : q
  );
}

/**
 * Loads past questions for `past_questions/{examType}/{subject}` via `fetchExamQuestions`
 * Cloud Function first, falling back to a direct Firestore collection query if needed.
 */
export async function loadRealExamQuestions(params: {
  examType: string;
  subject: string;
  year?: string;
  questionType?: string;
  limitCount?: number;
}): Promise<{ questions: ExamQuestionItem[]; source: "cloud-function" | "firestore" }> {
  const { examType, subject, year, limitCount = 20 } = params;
  const rawType = (params.questionType || "").trim();
  const normalizedType =
    rawType.toLowerCase() === "mcq"
      ? "MCQ"
      : rawType.toLowerCase() === "theory"
        ? "Theory"
        : rawType;
  const db = getFirebaseDb();

  // 1. Try callable Cloud Function `fetchExamQuestions`
  try {
    const fn = callCloudFunction<
      {
        exam_type: string;
        subject: string;
        year?: string;
        question_type?: string;
        type?: string;
        limit: number;
      },
      { questions?: Array<Record<string, unknown>> }
    >("fetchExamQuestions");

    const res = await fn({
      exam_type: examType,
      subject,
      ...(year && year !== "all" ? { year } : {}),
      ...(normalizedType && normalizedType !== "all"
        ? { question_type: normalizedType, type: normalizedType }
        : {}),
      limit: limitCount,
    });

    const rawList = (res.data?.questions || []).filter((q) => {
      const id = String(q.id || "");
      return id !== "passages" && !id.startsWith("_") && (q.question || q.question_text);
    });

    if (rawList.length > 0) {
      const normalized = rawList.map(normalizeCloudQuestion);
      const withPassages = await attachPassages(examType, subject, normalized);
      return { questions: withPassages, source: "cloud-function" };
    }
  } catch {
    // Fall through to direct Firestore query
  }

  // 2. Direct Firestore query on `past_questions/{examType}/{subject}`
  const runFirestoreFetch = async (includeTypeFilter: boolean) => {
    const constraints: QueryConstraint[] = [];
    if (year && year !== "all") {
      constraints.push(where("year", "==", year));
    }
    if (includeTypeFilter && normalizedType && normalizedType !== "all") {
      constraints.push(where("type", "==", normalizedType));
    }
    constraints.push(limit(Math.max(limitCount * 2, 60)));

    const snap = await getDocs(
      query(collection(db, "past_questions", examType, subject), ...constraints)
    );
    return snap.docs
      .filter((d) => d.id !== "passages" && !d.id.startsWith("_"))
      .map((d): Record<string, unknown> => ({
        ...(d.data() as Record<string, unknown>),
        id: d.id,
      }))
      .filter((q) => Boolean(q.question || q.question_text));
  };

  let docs = await runFirestoreFetch(true);
  // Graceful fallback if legacy docs omitted `type` or used different casing
  if (docs.length === 0 && normalizedType && normalizedType !== "all") {
    const unfiltered = await runFirestoreFetch(false);
    docs = unfiltered.filter((q) => {
      const nq = normalizeCloudQuestion(q, 0);
      return normalizedType === "MCQ" ? nq.type === "mcq" : nq.type === "theory";
    });
  }

  docs.sort((a, b) => {
    const na = Number.parseInt(String(a.question_number ?? 0), 10) || 0;
    const nb = Number.parseInt(String(b.question_number ?? 0), 10) || 0;
    return na - nb;
  });

  const normalized = docs.slice(0, limitCount).map(normalizeCloudQuestion);
  const withPassages = await attachPassages(examType, subject, normalized);
  return { questions: withPassages, source: "firestore" };
}

/**
 * Directly queries available years from `past_questions/{examType}/{subject}` if callable fails.
 */
export async function fetchYearsForSubject(
  examType: string,
  subject: string
): Promise<string[]> {
  try {
    const fn = callCloudFunction<
      { exam_type: string; subject: string },
      { years?: string[] }
    >("getAvailableYears");
    const res = await fn({ exam_type: examType, subject });
    if (Array.isArray(res.data?.years) && res.data.years.length > 0) {
      return res.data.years;
    }
  } catch {
    // Fallback to direct Firestore scan of sample docs
  }

  try {
    const db = getFirebaseDb();
    const snap = await getDocs(
      query(collection(db, "past_questions", examType, subject), limit(150))
    );
    const years = new Set<string>();
    snap.docs.forEach((d) => {
      const y = d.data()?.year;
      if (y) years.add(String(y));
    });
    return Array.from(years).sort((a, b) => Number.parseInt(b, 10) - Number.parseInt(a, 10));
  } catch {
    return [];
  }
}

export async function createExamSessionRecord(params: {
  uid: string;
  examType: string;
  subject: string;
  questionCount: number;
  mode: string;
  year?: string;
  questionType: string;
}): Promise<string> {
  const db = getFirebaseDb();
  const ref = await addDoc(collection(db, "exam_prep", "sessions", "items"), {
    user_id: params.uid,
    created_at: serverTimestamp(),
    last_updated: serverTimestamp(),
    mode: params.mode === "cbt" ? "Exam" : "Practice",
    exam_type: params.examType,
    subject: params.subject,
    question_count: params.questionCount,
    question_type: params.questionType,
    status: "in_progress",
    progress_percent: 0,
    current_index: 0,
    ...(params.year && params.year !== "all" ? { year: params.year } : {}),
  });
  return ref.id;
}

export async function completeExamSessionRecord(params: {
  sessionId: string;
  correct: number;
  total: number;
  timeSpentSeconds?: number;
}) {
  const db = getFirebaseDb();
  const safeTotal = Math.max(1, params.total);
  const scorePercent = Math.round((params.correct / safeTotal) * 100);
  await updateDoc(doc(db, "exam_prep", "sessions", "items", params.sessionId), {
    status: "completed",
    score: params.correct,
    total: safeTotal,
    score_percent: scorePercent,
    progress_percent: 100,
    ...(typeof params.timeSpentSeconds === "number"
      ? { time_spent_seconds: params.timeSpentSeconds }
      : {}),
    last_updated: serverTimestamp(),
  });
}

function parseTimestampMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === "object" && val !== null && "toMillis" in val) {
    return Number((val as { toMillis: () => number }).toMillis()) || 0;
  }
  if (typeof val === "string") {
    const parsed = Date.parse(val);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof val === "number") return val;
  return 0;
}

export async function fetchRecentExamSessions(uid: string): Promise<ExamSessionHistoryItem[]> {
  const db = getFirebaseDb();
  const snap = await getDocs(
    query(
      collection(db, "exam_prep", "sessions", "items"),
      where("user_id", "==", uid),
      limit(40)
    )
  );
  return snap.docs
    .map((d) => {
      const data = d.data() || {};
      const total = Number(data.total || data.question_count || 0);
      const score = Number(data.score || 0);
      const scorePercent =
        typeof data.score_percent === "number"
          ? data.score_percent
          : total > 0
            ? Math.round((score / total) * 100)
            : 0;
      const updatedAtMs = Math.max(
        parseTimestampMs(data.last_updated),
        parseTimestampMs(data.created_at)
      );
      return {
        id: d.id,
        examType: String(data.exam_type || "CBT"),
        subject: String(data.subject || "General"),
        mode: String(data.mode || "Practice"),
        status: String(data.status || "in_progress"),
        score,
        total,
        scorePercent,
        year: data.year ? String(data.year) : undefined,
        questionType: data.question_type ? String(data.question_type) : undefined,
        timeSpentSeconds:
          typeof data.time_spent_seconds === "number" ? data.time_spent_seconds : undefined,
        updatedAtMs,
      };
    })
    .filter((s) => s.status === "completed" && s.total > 0)
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
}

export async function fetchStudentStrengthsAndWeaknesses(
  uid: string
): Promise<StudentStrengthWeaknessProfile> {
  const db = getFirebaseDb();
  const snap = await getDocs(
    query(collection(db, "users", uid, "weakness_progress"), limit(50))
  ).catch(() => null);

  const strengths: StudentWeaknessItem[] = [];
  const weaknesses: StudentWeaknessItem[] = [];
  const seenStrength = new Set<string>();
  const seenWeak = new Set<string>();

  if (snap) {
    snap.docs.forEach((d) => {
      const data = d.data() || {};
      const topic = String(data.topic || data.focusLabel || "").trim();
      const subject = String(data.subject || "General").trim();
      if (!topic) return;
      const key = `${subject.toLowerCase()}::${topic.toLowerCase()}`;
      const scorePercent =
        typeof data.scorePercent === "number" ? data.scorePercent : undefined;
      const status = data.status ? String(data.status) : undefined;
      const explicitClass = data.classification ? String(data.classification) : undefined;
      const isStrength =
        explicitClass === "strength" ||
        status === "strength" ||
        (status === "mastered" && (scorePercent === undefined || scorePercent >= 75)) ||
        (scorePercent !== undefined && scorePercent >= 75);

      const item: StudentWeaknessItem = {
        id: d.id,
        subject,
        topic,
        scorePercent,
        status: status || (isStrength ? "mastered" : "needs_boost"),
        classification: isStrength ? "strength" : "weakness",
        source: data.source ? String(data.source) : undefined,
        attempts: typeof data.attempts === "number" ? data.attempts : undefined,
        updatedAtMs: parseTimestampMs(data.updatedAt),
      };

      if (isStrength) {
        if (!seenStrength.has(key)) {
          seenStrength.add(key);
          strengths.push(item);
        }
      } else {
        if (!seenWeak.has(key)) {
          seenWeak.add(key);
          weaknesses.push(item);
        }
      }
    });
  }

  strengths.sort((a, b) => (b.scorePercent ?? 80) - (a.scorePercent ?? 80));
  weaknesses.sort((a, b) => (a.scorePercent ?? 50) - (b.scorePercent ?? 50));

  return { strengths, weaknesses };
}

export async function fetchStudentWeaknesses(uid: string): Promise<StudentWeaknessItem[]> {
  const { weaknesses } = await fetchStudentStrengthsAndWeaknesses(uid);
  return weaknesses;
}

export async function callExamPrepHint(payload: {
  question: string;
  subject: string;
  topic?: string;
  examType?: string;
  options?: string[];
}): Promise<string> {
  const fn = callCloudFunction<
    typeof payload & { action: "hint" },
    { ok: boolean; text: string }
  >("examPrepAssistant");
  const res = await fn({ action: "hint", ...payload });
  return res.data.text || "Try breaking down the key term in the question first.";
}

export async function callDetectQuestionSubjectTopic(payload: {
  question: string;
  subject?: string;
  topic?: string;
  options?: string[];
}): Promise<{ subject: string; topic: string; focusNote: string }> {
  const fn = callCloudFunction<
    typeof payload & { action: "detect_topic" },
    { ok: boolean; subject: string; topic: string; focusNote: string }
  >("examPrepAssistant");
  const res = await fn({ action: "detect_topic", ...payload });
  return {
    subject: res.data.subject || payload.subject || "General Studies",
    topic: res.data.topic || payload.topic || "Core Concepts",
    focusNote:
      res.data.focusNote ||
      "Akeko AI will build a structured Study Outline around this topic and guide you step-by-step.",
  };
}

export interface PracticeAnswerCheckResult {
  isCorrect: boolean;
  canRetry: boolean;
  attemptNumber: number;
  resolvedCorrectLetter?: string;
  headline: string;
  comment: string;
}

export async function callCheckPracticeAnswer(payload: {
  question: string;
  subject: string;
  topic?: string;
  options: string[];
  chosenLetter: string;
  correctLetter?: string;
  attemptNumber: number;
  explanation?: string;
}): Promise<PracticeAnswerCheckResult> {
  const fn = callCloudFunction<
    typeof payload & { action: "check_practice_answer" },
    { ok: boolean } & PracticeAnswerCheckResult
  >("examPrepAssistant");
  const res = await fn({ action: "check_practice_answer", ...payload });
  return {
    isCorrect: res.data.isCorrect,
    canRetry: res.data.canRetry,
    attemptNumber: res.data.attemptNumber,
    resolvedCorrectLetter: res.data.resolvedCorrectLetter,
    headline: res.data.headline,
    comment: res.data.comment,
  };
}

export async function callExamPrepEli10(payload: {
  question: string;
  subject: string;
  topic?: string;
  correctAnswer?: string;
  revealAnswer?: boolean;
}): Promise<string> {
  const fn = callCloudFunction<
    typeof payload & { action: "eli10" },
    { ok: boolean; text: string }
  >("examPrepAssistant");
  const res = await fn({ action: "eli10", ...payload });
  return res.data.text || "Simple explanation unavailable right now.";
}

export async function callExamPrepAnalyzeResults(payload: {
  examType: string;
  subject: string;
  correctCount: number;
  totalCount: number;
  items: Array<{
    topic?: string;
    question: string;
    options?: string[];
    explanation?: string;
    chosen?: string;
    correct?: string;
    isCorrect: boolean;
    timeSpentSec?: number;
    attempts?: number;
  }>;
}): Promise<ExamDiagnosisResult> {
  const fn = callCloudFunction<
    typeof payload & { action: "analyze_results" },
    { ok: boolean } & ExamDiagnosisResult
  >("examPrepAssistant");
  const res = await fn({ action: "analyze_results", ...payload });
  return {
    diagnosis: res.data.diagnosis,
    topicBreakdown: res.data.topicBreakdown || [],
    pacingCoach: res.data.pacingCoach || null,
  };
}

export async function callGradeTheoryRubric(payload: {
  question: string;
  subject: string;
  examType: string;
  passage?: string;
  subQuestions?: TheorySubQuestion[];
  answersByPart?: Record<string, string>;
  userAnswer?: string;
  handwritingImageDataUrl?: string;
}): Promise<RagEvaluation> {
  const fn = callCloudFunction<typeof payload & { action: "grade_theory_rubric" }, RagEvaluation>(
    "examPrepAssistant"
  );
  const res = await fn({ action: "grade_theory_rubric", ...payload });
  return res.data;
}

export async function callAdaptiveDiagnosticStep(payload: {
  subject: string;
  level: string;
  history: Array<{ topic: string; difficulty: string; isCorrect: boolean }>;
}): Promise<{ difficulty: "easy" | "medium" | "hard"; question: ExamQuestionItem }> {
  const fn = callCloudFunction<
    typeof payload & { action: "adaptive_diagnostic_step" },
    { ok: boolean; difficulty: "easy" | "medium" | "hard"; question: Record<string, unknown> }
  >("examPrepAssistant");
  const res = await fn({ action: "adaptive_diagnostic_step", ...payload });
  return {
    difficulty: res.data.difficulty,
    question: normalizeCloudQuestion(res.data.question || {}, payload.history.length),
  };
}

export async function callVerifyAndTagBatch(payload: {
  subject: string;
  questions: ExamQuestionItem[];
}): Promise<ExamQuestionItem[]> {
  const fn = callCloudFunction<
    typeof payload & { action: "verify_and_tag_batch" },
    { ok: boolean; questions: Array<Record<string, unknown>> }
  >("examPrepAssistant");
  const res = await fn({ action: "verify_and_tag_batch", ...payload });
  return (res.data.questions || []).map((q, i) => normalizeCloudQuestion(q, i));
}

export async function fetchMistakeVault(uid: string): Promise<MistakeVaultItem[]> {
  const db = getFirebaseDb();
  const snap = await getDocs(
    query(collection(db, "users", uid, "mistake_vault"), limit(60))
  ).catch(() => null);
  if (!snap) return [];
  return snap.docs
    .map((d) => {
      const data = d.data() || {};
      const st = String(data.status || "unresolved");
      return {
        id: d.id,
        subject: String(data.subject || "General"),
        examType: String(data.examType || "Exam"),
        topic: String(data.topic || data.subject || "Topic"),
        question: String(data.question || ""),
        options: Array.isArray(data.options) ? data.options.map(String) : [],
        correctAnswer: String(data.correctAnswer || ""),
        lastChosen: String(data.lastChosen || ""),
        explanation: data.explanation ? String(data.explanation) : undefined,
        status: (st === "conquered"
          ? "conquered"
          : st === "improving"
            ? "improving"
            : "unresolved") as MistakeVaultItem["status"],
        consecutiveCorrect: Number(data.consecutiveCorrect || 0),
        missCount: Number(data.missCount || 1),
        errorType: data.errorType ? String(data.errorType) : undefined,
        updatedAtMs: parseTimestampMs(data.updatedAt),
      };
    })
    .filter((m) => Boolean(m.question))
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
}

export function normalizeChallengeDoc(
  code: string,
  data: Record<string, unknown>
): PeerChallengeItem {
  const rawQs = Array.isArray(data.questions)
    ? (data.questions as Array<Record<string, unknown>>)
    : [];
  const rawEntries =
    data.entries && typeof data.entries === "object"
      ? (data.entries as Record<string, Record<string, unknown>>)
      : {};
  const rawActive =
    data.activeParticipants && typeof data.activeParticipants === "object"
      ? (data.activeParticipants as Record<string, Record<string, unknown>>)
      : {};

  const entries: PeerChallengeEntry[] = Object.values(rawEntries)
    .map((e) => ({
      uid: String(e.uid || ""),
      name: String(e.name || "Scholar"),
      score: Number(e.score || 0),
      total: Number(e.total || rawQs.length || 1),
      scorePercent: Number(e.scorePercent || 0),
      elapsedSeconds: Number(e.elapsedSeconds || 0),
      tabSwitches: Number(e.tabSwitches || 0),
      completedAtMs: parseTimestampMs(e.completedAt),
    }))
    .sort((a, b) => b.scorePercent - a.scorePercent || a.elapsedSeconds - b.elapsedSeconds);

  const activeParticipants: Record<string, PeerChallengeActiveParticipant> = {};
  Object.entries(rawActive).forEach(([k, v]) => {
    activeParticipants[k] = {
      uid: String(v.uid || k),
      name: String(v.name || "Scholar"),
      status: v.status === "submitted" ? "submitted" : "in_progress",
      attemptCount: Number(v.attemptCount || 1),
      tabSwitches: Number(v.tabSwitches || 0),
      startedAtMs: parseTimestampMs(v.startedAt),
    };
  });

  const rawRules =
    data.rules && typeof data.rules === "object"
      ? (data.rules as Record<string, unknown>)
      : {};
  const vis = String(rawRules.leaderboardVisibility || "live");
  const rules: ChallengeRules = {
    pacingMode: rawRules.pacingMode === "practice" ? "practice" : "timed_cbt",
    allowAiTools: Boolean(rawRules.allowAiTools),
    shuffleQuestions: Boolean(rawRules.shuffleQuestions),
    shuffleOptions: Boolean(rawRules.shuffleOptions),
    lockNavigation: Boolean(rawRules.lockNavigation),
    enforceFocusMode: Boolean(rawRules.enforceFocusMode),
    showInstantFeedback:
      rawRules.pacingMode === "practice" ? rawRules.showInstantFeedback !== false : false,
    maxAttempts:
      typeof rawRules.maxAttempts === "number" ? rawRules.maxAttempts : 1,
    leaderboardVisibility:
      vis === "after_window" || vis === "coordinator_only" ? vis : "live",
    customInstructions: rawRules.customInstructions
      ? String(rawRules.customInstructions)
      : "",
  };

  const st = String(data.status || "active");
  const srcType = String(data.sourceType || "student");
  const targetUids = Array.isArray(data.targetUids) ? data.targetUids.map(String) : [];

  return {
    code: String(data.code || code),
    title: String(data.title || "Peer Mock Challenge"),
    subject: String(data.subject || "General"),
    examType: String(data.examType || "MOCK"),
    durationMinutes: Number(data.durationMinutes || 15),
    questionCount: Number(data.questionCount || rawQs.length),
    questions: rawQs.map((q, i) => normalizeCloudQuestion(q, i)),
    creatorUid: String(data.creatorUid || ""),
    creatorName: String(data.creatorName || "Scholar"),
    sourceType:
      srcType === "admin" || srcType === "institution" ? srcType : "student",
    sourceId: String(data.sourceId || data.creatorUid || ""),
    sourceLabel: String(data.sourceLabel || data.creatorName || "Scholar"),
    status: st === "paused" || st === "closed" ? st : "active",
    availableFromMs: parseTimestampMs(data.availableFrom),
    availableUntilMs: parseTimestampMs(data.availableUntil),
    targetScope: String(data.targetScope || "public_code"),
    targetClassId: data.targetClassId ? String(data.targetClassId) : null,
    targetLabel: String(data.targetLabel || "Open Invite Code"),
    targetUids,
    invitedCount: Number(data.invitedCount ?? targetUids.length),
    allowPublicCodeJoin: data.allowPublicCodeJoin !== false,
    rules,
    activeParticipants,
    entries,
    createdAtMs: parseTimestampMs(data.createdAt),
  };
}

export function applyChallengeQuestionTransforms(
  questions: ExamQuestionItem[],
  rules?: ChallengeRules | null
): ExamQuestionItem[] {
  let list = questions.map((q) => ({ ...q, options: [...q.options] }));
  if (rules?.shuffleOptions) {
    const keys = ["A", "B", "C", "D", "E"];
    list = list.map((q) => {
      if (q.type !== "mcq" || q.options.length < 2) return q;
      const origCorrectLetter = q.correctAnswer.trim().toUpperCase().charAt(0);
      const indexed = q.options.map((opt, idx) => ({
        opt,
        isCorrect: keys[idx] === origCorrectLetter,
      }));
      for (let i = indexed.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [indexed[i], indexed[j]] = [indexed[j], indexed[i]];
      }
      const newCorrectIdx = indexed.findIndex((x) => x.isCorrect);
      return {
        ...q,
        options: indexed.map((x) => x.opt),
        correctAnswer: newCorrectIdx >= 0 ? keys[newCorrectIdx] : q.correctAnswer,
      };
    });
  }
  if (rules?.shuffleQuestions) {
    // Keep stimulus-grouped items together when shuffling
    const blocks: ExamQuestionItem[][] = [];
    const seenStim = new Set<string>();
    list.forEach((q) => {
      if (q.stimulusId) {
        if (seenStim.has(q.stimulusId)) return;
        seenStim.add(q.stimulusId);
        blocks.push(list.filter((x) => x.stimulusId === q.stimulusId));
      } else {
        blocks.push([q]);
      }
    });
    for (let i = blocks.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [blocks[i], blocks[j]] = [blocks[j], blocks[i]];
    }
    list = blocks.flat();
  }
  return list;
}

export async function callCreatePeerChallenge(payload: {
  sourceType?: "student" | "institution" | "admin";
  institutionId?: string;
  bankId?: string | null;
  title: string;
  subject: string;
  examType: string;
  durationMinutes?: number;
  questions: ExamQuestionItem[];
  targetScope?: "all" | "class" | "selected" | "segment" | "institution" | "public_code";
  targetClassId?: string | null;
  targetLabel?: string;
  targetUids?: string[];
  educationLevel?: string;
  currentClass?: string;
  academicStream?: string;
  availableFromIso?: string;
  availableUntilIso?: string;
  allowPublicCodeJoin?: boolean;
  rules?: Partial<ChallengeRules>;
  creatorCorrect?: number;
  creatorScorePercent?: number;
  creatorElapsedSeconds?: number;
}): Promise<{ ok: boolean; code: string; targetCount?: number }> {
  const fn = callCloudFunction<
    typeof payload,
    { ok: boolean; code: string; targetCount?: number }
  >("createPeerChallenge");
  const res = await fn(payload);
  return res.data;
}

export async function callStartPeerChallengeAttempt(
  code: string
): Promise<{ ok: boolean; rules: ChallengeRules }> {
  const fn = callCloudFunction<{ code: string }, { ok: boolean; rules: ChallengeRules }>(
    "startPeerChallengeAttempt"
  );
  const res = await fn({ code: code.trim().toUpperCase() });
  return res.data;
}

export async function fetchPeerChallenge(code: string): Promise<PeerChallengeItem | null> {
  const clean = code.trim().toUpperCase();
  if (!clean) return null;
  const db = getFirebaseDb();
  const snap = await getDoc(doc(db, "exam_challenges", clean)).catch(() => null);
  if (!snap || !snap.exists()) return null;
  return normalizeChallengeDoc(clean, snap.data() as Record<string, unknown>);
}

export async function fetchStudentInvitedChallenges(
  uid: string
): Promise<PeerChallengeItem[]> {
  if (!uid) return [];
  const db = getFirebaseDb();
  const snap = await getDocs(
    query(collection(db, "exam_challenges"), where("targetUids", "array-contains", uid), limit(25))
  ).catch(() => null);
  if (!snap) return [];
  return snap.docs
    .map((d) => normalizeChallengeDoc(d.id, d.data() as Record<string, unknown>))
    .filter((c) => c.status !== "closed")
    .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
}

export async function fetchCoordinatorChallenges(opts: {
  sourceType: "admin" | "institution";
  sourceId?: string;
}): Promise<PeerChallengeItem[]> {
  const db = getFirebaseDb();
  const constraints: QueryConstraint[] = [where("sourceType", "==", opts.sourceType)];
  if (opts.sourceType === "institution" && opts.sourceId) {
    constraints.push(where("sourceId", "==", opts.sourceId));
  }
  const snap = await getDocs(
    query(collection(db, "exam_challenges"), ...constraints, limit(40))
  ).catch(() => null);
  if (!snap) return [];
  return snap.docs
    .map((d) => normalizeChallengeDoc(d.id, d.data() as Record<string, unknown>))
    .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
}

export async function callSubmitPeerChallengeScore(payload: {
  code: string;
  correct: number;
  total: number;
  elapsedSeconds: number;
  tabSwitches?: number;
}): Promise<{ ok: boolean; scorePercent: number }> {
  const fn = callCloudFunction<typeof payload, { ok: boolean; scorePercent: number }>(
    "submitPeerChallengeScore"
  );
  const res = await fn(payload);
  return res.data;
}

export async function callManagePeerChallenge(payload: {
  code: string;
  action: "update_status" | "update_rules" | "invite_students" | "remind_pending";
  status?: "active" | "paused" | "closed";
  rules?: Partial<ChallengeRules>;
  durationMinutes?: number;
  allowPublicCodeJoin?: boolean;
  availableUntilIso?: string;
  targetUids?: string[];
}): Promise<Record<string, unknown>> {
  const fn = callCloudFunction<typeof payload, Record<string, unknown>>(
    "managePeerChallenge"
  );
  const res = await fn(payload);
  return res.data;
}

export async function callFetchAdminChallengeTargets(): Promise<AdminChallengeTargetData> {
  const fn = callCloudFunction<Record<string, never>, AdminChallengeTargetData>(
    "fetchAdminChallengeTargets"
  );
  const res = await fn({});
  return res.data;
}

export async function callSubmitSponsorQuestionPack(payload: {
  title: string;
  examType: string;
  subject: string;
  year: string;
  institutionId?: string;
  publishDirect?: boolean;
  stimuli?: Array<{
    id: string;
    stimulusType: "passage" | "diagram" | "case_study";
    title: string;
    instruction?: string;
    passage?: string;
    mediaUrl?: string;
  }>;
  questions: ExamQuestionItem[];
}): Promise<{ ok: boolean; status: string; submissionId?: string; publishedCount?: number }> {
  const fn = callCloudFunction<
    typeof payload,
    { ok: boolean; status: string; submissionId?: string; publishedCount?: number }
  >("submitSponsorQuestionPack");
  const res = await fn(payload);
  return res.data;
}

const OFFLINE_PACKS_KEY = "akeko-offline-exam-packs-v1";

export function listOfflineExamPacks(): OfflineExamPack[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(OFFLINE_PACKS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function saveOfflineExamPack(pack: OfflineExamPack): OfflineExamPack[] {
  const existing = listOfflineExamPacks().filter((p) => p.id !== pack.id);
  const next = [pack, ...existing].slice(0, 5);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(OFFLINE_PACKS_KEY, JSON.stringify(next));
    } catch {
      // storage quota full
    }
  }
  return next;
}

export function deleteOfflineExamPack(id: string): OfflineExamPack[] {
  const next = listOfflineExamPacks().filter((p) => p.id !== id);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(OFFLINE_PACKS_KEY, JSON.stringify(next));
    } catch {}
  }
  return next;
}

export async function callGenerateCustomExam(payload: {
  drillKind: "custom" | "weakness" | "syllabus" | "parent_ai";
  subject: string;
  level: string;
  examLabel?: string;
  topics?: string[];
  syllabusObjectives?: string[];
  difficulty?: "easy" | "medium" | "hard";
  noteText?: string;
  questionType?: "MCQ" | "Theory" | "all";
  count: number;
}): Promise<{ examLabel: string; subject: string; questions: ExamQuestionItem[] }> {
  const fn = callCloudFunction<
    typeof payload & { action: "generate_custom_exam" },
    { ok: boolean; examLabel: string; subject: string; questions: Array<Record<string, unknown>> }
  >("examPrepAssistant");
  const res = await fn({ action: "generate_custom_exam", ...payload });
  const normalized = (res.data.questions || []).map((q, idx) => normalizeCloudQuestion(q, idx));
  return {
    examLabel: res.data.examLabel || payload.examLabel || "Custom Exam",
    subject: res.data.subject || payload.subject,
    questions: normalized,
  };
}

export async function callParseExamPaper(payload: {
  rawText: string;
  subject: string;
  term?: string;
  category?: "past" | "practice" | "mock";
}): Promise<ExamQuestionItem[]> {
  const fn = callCloudFunction<
    typeof payload & { action: "parse_exam_paper" },
    { ok: boolean; questions: Array<Record<string, unknown>> }
  >("examPrepAssistant");
  const res = await fn({ action: "parse_exam_paper", ...payload });
  return (res.data.questions || []).map((q, idx) => normalizeCloudQuestion(q, idx));
}

export async function callSaveScopedExamBank(payload: {
  scope: "institution" | "parent";
  institutionId?: string;
  bankId?: string;
  childUids?: string[];
  classId?: string;
  title: string;
  subject: string;
  term?: string;
  category?: "past" | "practice" | "mock";
  level?: string;
  questions: ExamQuestionItem[];
}): Promise<{ ok: boolean; bankId: string; questionCount: number }> {
  const fn = callCloudFunction<
    typeof payload,
    { ok: boolean; bankId: string; questionCount: number }
  >("saveScopedExamBank");
  const res = await fn(payload);
  return res.data;
}

export async function callPublishScheduledExam(payload: {
  sourceType: "institution" | "parent";
  institutionId?: string;
  title: string;
  subject: string;
  term?: string;
  category?: "past" | "practice" | "mock";
  examBoardSource?: string;
  bankId?: string | null;
  targetScope: "all" | "class" | "student";
  targetClassId?: string | null;
  targetClassName?: string | null;
  targetStudentUid?: string | null;
  availableFromIso: string;
  availableUntilIso: string;
  pacingMode: "timed_cbt" | "ai_assisted";
  allowAiTools?: boolean;
  durationMinutes: number;
  questionCount?: number;
  questions?: ExamQuestionItem[];
}): Promise<{ ok: boolean; scheduledExamId: string; targetCount: number }> {
  const fn = callCloudFunction<
    typeof payload,
    { ok: boolean; scheduledExamId: string; targetCount: number }
  >("publishScheduledExam");
  const res = await fn(payload);
  return res.data;
}

export async function callRecordScheduledExamSubmission(payload: {
  scheduledExamId: string;
  correct: number;
  total: number;
  elapsedSeconds?: number;
  sessionId?: string | null;
}): Promise<{ ok: boolean; scorePercent: number }> {
  const fn = callCloudFunction<typeof payload, { ok: boolean; scorePercent: number }>(
    "recordScheduledExamSubmission"
  );
  const res = await fn(payload);
  return res.data;
}

function parseScopedBankDoc(
  id: string,
  scope: "institution" | "parent",
  data: Record<string, unknown>
): ScopedExamBank {
  const rawQs = Array.isArray(data.questions)
    ? (data.questions as Array<Record<string, unknown>>)
    : [];
  const catRaw = String(data.category || "mock").toLowerCase();
  const category: "past" | "practice" | "mock" =
    catRaw === "past" ? "past" : catRaw === "practice" ? "practice" : "mock";
  const fmtRaw = String(data.questionFormat || "MCQ");
  const questionFormat: "MCQ" | "Theory" | "all" =
    fmtRaw === "Theory" ? "Theory" : fmtRaw === "all" ? "all" : "MCQ";

  return {
    id,
    scope,
    sourceId: String(scope === "institution" ? data.institutionId || "" : data.parentUid || ""),
    sourceName: String(
      scope === "institution"
        ? data.institutionName || "School"
        : data.parentName || "Parent"
    ),
    title: String(data.title || "Uploaded Exam"),
    subject: String(data.subject || "General"),
    term: String(data.term || (scope === "institution" ? "First Term" : "Parent Practice")),
    category,
    level: String(data.level || ""),
    classId: data.classId ? String(data.classId) : undefined,
    questionFormat,
    questionCount: Number(data.questionCount || rawQs.length),
    questions: rawQs.map((q, i) => normalizeCloudQuestion(q, i)),
    createdByName: data.createdByName ? String(data.createdByName) : undefined,
    updatedAtMs: Math.max(
      parseTimestampMs(data.updatedAt),
      parseTimestampMs(data.createdAt)
    ),
  };
}

function parseScheduledExamDoc(id: string, data: Record<string, unknown>): ScheduledExamItem {
  const rawQs = Array.isArray(data.questions)
    ? (data.questions as Array<Record<string, unknown>>)
    : [];
  const rawSubs =
    data.submissions && typeof data.submissions === "object"
      ? (data.submissions as Record<string, Record<string, unknown>>)
      : {};
  const submissions: Record<string, ScheduledExamSubmission> = {};
  Object.entries(rawSubs).forEach(([u, val]) => {
    if (!val || typeof val !== "object") return;
    submissions[u] = {
      score: Number(val.score || 0),
      total: Number(val.total || 1),
      scorePercent: Number(val.scorePercent || 0),
      elapsedSeconds:
        typeof val.elapsedSeconds === "number" ? val.elapsedSeconds : undefined,
      sessionId: val.sessionId ? String(val.sessionId) : null,
      completedAtMs: parseTimestampMs(val.completedAt),
    };
  });

  const pacing =
    String(data.pacingMode || "timed_cbt") === "ai_assisted"
      ? "ai_assisted"
      : "timed_cbt";

  return {
    id,
    sourceType: String(data.sourceType) === "parent" ? "parent" : "institution",
    sourceId: String(data.sourceId || ""),
    sourceLabel: String(data.sourceLabel || "Assigned Exam"),
    creatorUid: String(data.creatorUid || ""),
    creatorName: String(data.creatorName || "Coordinator"),
    title: String(data.title || "Scheduled Exam"),
    subject: String(data.subject || "General"),
    term: data.term ? String(data.term) : undefined,
    category: data.category ? String(data.category) : undefined,
    examBoardSource: data.examBoardSource ? String(data.examBoardSource) : undefined,
    bankId: data.bankId ? String(data.bankId) : null,
    targetScope:
      data.targetScope === "class"
        ? "class"
        : data.targetScope === "student"
          ? "student"
          : "all",
    targetClassId: data.targetClassId ? String(data.targetClassId) : null,
    targetClassName: data.targetClassName ? String(data.targetClassName) : null,
    targetUids: Array.isArray(data.targetUids) ? data.targetUids.map(String) : [],
    targetCount: Number(data.targetCount || 0),
    availableFromMs: parseTimestampMs(data.availableFrom),
    availableUntilMs: parseTimestampMs(data.availableUntil),
    pacingMode: pacing,
    allowAiTools:
      typeof data.allowAiTools === "boolean" ? data.allowAiTools : pacing === "ai_assisted",
    durationMinutes: Number(data.durationMinutes || 30),
    questionCount: Number(data.questionCount || rawQs.length || 20),
    questions: rawQs.map((q, i) => normalizeCloudQuestion(q, i)),
    submissions,
    createdAtMs: parseTimestampMs(data.createdAt),
  };
}

export async function fetchStudentScopedExamBanks(
  uid: string,
  institutionId?: string | null
): Promise<ScopedExamBank[]> {
  const db = getFirebaseDb();
  const tasks: Promise<ScopedExamBank[]>[] = [];

  if (institutionId) {
    tasks.push(
      getDocs(
        query(collection(db, "institutions", institutionId, "exam_banks"), limit(50))
      )
        .then((snap) =>
          snap.docs.map((d) =>
            parseScopedBankDoc(d.id, "institution", d.data() as Record<string, unknown>)
          )
        )
        .catch(() => [])
    );
  }

  tasks.push(
    getDocs(
      query(
        collection(db, "parent_exams"),
        where("childUids", "array-contains", uid),
        limit(30)
      )
    )
      .then((snap) =>
        snap.docs.map((d) =>
          parseScopedBankDoc(d.id, "parent", d.data() as Record<string, unknown>)
        )
      )
      .catch(() => [])
  );

  const results = await Promise.all(tasks);
  return results.flat().sort((a, b) => b.updatedAtMs - a.updatedAtMs);
}

export async function fetchStudentScheduledExams(uid: string): Promise<ScheduledExamItem[]> {
  const db = getFirebaseDb();
  const snap = await getDocs(
    query(
      collection(db, "scheduled_exams"),
      where("targetUids", "array-contains", uid),
      limit(30)
    )
  ).catch(() => null);
  if (!snap) return [];
  return snap.docs
    .map((d) => parseScheduledExamDoc(d.id, d.data() as Record<string, unknown>))
    .sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export async function fetchInstitutionExamBanks(
  institutionId: string
): Promise<ScopedExamBank[]> {
  const db = getFirebaseDb();
  const snap = await getDocs(
    query(collection(db, "institutions", institutionId, "exam_banks"), limit(60))
  ).catch(() => null);
  if (!snap) return [];
  return snap.docs
    .map((d) => parseScopedBankDoc(d.id, "institution", d.data() as Record<string, unknown>))
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
}

export async function fetchInstitutionScheduledExams(
  institutionId: string
): Promise<ScheduledExamItem[]> {
  const db = getFirebaseDb();
  const snap = await getDocs(
    query(
      collection(db, "scheduled_exams"),
      where("sourceType", "==", "institution"),
      where("sourceId", "==", institutionId),
      limit(40)
    )
  ).catch(() => null);
  if (!snap) return [];
  return snap.docs
    .map((d) => parseScheduledExamDoc(d.id, d.data() as Record<string, unknown>))
    .sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export async function fetchParentExamBanks(parentUid: string): Promise<ScopedExamBank[]> {
  const db = getFirebaseDb();
  const snap = await getDocs(
    query(collection(db, "parent_exams"), where("parentUid", "==", parentUid), limit(40))
  ).catch(() => null);
  if (!snap) return [];
  return snap.docs
    .map((d) => parseScopedBankDoc(d.id, "parent", d.data() as Record<string, unknown>))
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
}

export async function fetchParentScheduledExams(
  parentUid: string
): Promise<ScheduledExamItem[]> {
  const db = getFirebaseDb();
  const snap = await getDocs(
    query(
      collection(db, "scheduled_exams"),
      where("sourceType", "==", "parent"),
      where("creatorUid", "==", parentUid),
      limit(40)
    )
  ).catch(() => null);
  if (!snap) return [];
  return snap.docs
    .map((d) => parseScheduledExamDoc(d.id, d.data() as Record<string, unknown>))
    .sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export async function saveMissedExamQuestionsDeck(params: {
  uid: string;
  examType: string;
  subject: string;
  questions: ExamQuestionItem[];
}): Promise<void> {
  if (params.questions.length === 0) return;
  const db = getFirebaseDb();
  const deckId = `exam_cbt_${params.examType}_${params.subject}`
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .slice(0, 64);
  const deckRef = doc(db, "users", params.uid, "flashcards", deckId);
  const snap = await getDoc(deckRef).catch(() => null);
  const existing =
    snap && snap.exists() && Array.isArray(snap.data()?.cards)
      ? (snap.data().cards as Array<Record<string, unknown>>)
      : [];

  const seen = new Set(existing.map((c) => String(c.front || "").trim().toLowerCase()));
  const newCards = params.questions
    .filter((q) => !seen.has(`[${params.examType}] ${q.question}`.trim().toLowerCase()))
    .map((q) => {
      const optIdx = ["A", "B", "C", "D", "E"].indexOf(q.correctAnswer.toUpperCase());
      const answerText =
        q.type === "mcq" && optIdx >= 0 && q.options[optIdx]
          ? `${q.correctAnswer.toUpperCase()}. ${q.options[optIdx]}`
          : q.correctAnswer;
      return {
        front: `[${params.examType}] ${q.question}`,
        back: `**Correct Answer:** ${answerText}${q.explanation ? `\n\n${q.explanation}` : ""}`,
        conceptTag: q.topic || params.subject,
        intervalDays: 1,
      };
    });

  await setDoc(
    deckRef,
    {
      syllabusId: `exam_prep_${deckId}`,
      subject: params.subject,
      topicId: deckId,
      topicTitle: `${params.examType} ${params.subject} (Missed Questions)`,
      cards: [...existing, ...newCards],
      nextReviewAt: new Date().toISOString(),
      source: "exam_prep_cbt",
      updatedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
    },
    { merge: true }
  );
}
