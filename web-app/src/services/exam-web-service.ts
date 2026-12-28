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
  where,
  type QueryConstraint,
} from "firebase/firestore";
import { callCloudFunction, getFirebaseDb } from "@/lib/firebase/client";
import { awardMasteryXp } from "@/services/gamification-web-service";
import type {
  ChallengeRules,
  ExamQuestionItem,
  RagEvaluation,
  TheorySubQuestion,
} from "@/stores/use-exam-session-store";

export interface ExamConfigMap {
  [examType: string]: string[];
}

export interface SubjectExamMetadata {
  years: string[];
  theoryYears: string[];
  mcqCount: number;
  theoryCount: number;
  totalCount: number;
}

export interface PersistedTheoryScriptQuestion {
  id: string;
  questionNumber: number;
  question: string;
  topic?: string;
  studentAnswer: string;
  partAnswers?: Record<string, string>;
  evaluation?: RagEvaluation | null;
  awarded: number;
  maxMarks: number;
}

export interface PersistedTheoryEvaluation {
  totalAwarded: number;
  totalMax: number;
  percentage: number;
  weaknesses: string[];
  questions: PersistedTheoryScriptQuestion[];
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
  hasTheoryEvaluation?: boolean;
}

export interface WeaknessHistoryPoint {
  scorePercent: number;
  dateIso: string;
  source?: string;
}

export interface StudentWeaknessItem {
  id: string;
  subject: string;
  topic: string;
  scorePercent?: number;
  lastSessionPercent?: number;
  status?: string;
  classification?: "strength" | "weakness";
  gapType?: string;
  source?: string;
  attempts?: number;
  totalQuestionsSeen?: number;
  totalCorrect?: number;
  syllabusId?: string;
  topicId?: string;
  history?: WeaknessHistoryPoint[];
  trendDelta?: number | null;
  daysSinceUpdated?: number;
  retentionStatus?: "fresh" | "fading" | "stale";
  updatedAtMs?: number;
}

export interface StudentStrengthWeaknessProfile {
  strengths: StudentWeaknessItem[];
  weaknesses: StudentWeaknessItem[];
}

export interface ScopedExamBank {
  id: string;
  scope: "institution" | "parent" | "sponsor";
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
  sourceType: "institution" | "parent" | "sponsor";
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

const SUPPORTED_EXAM_ORDER = ["JAMB", "WAEC", "NECO", "GCE", "POST-UTME", "NABTEB", "BECE"];

export function stripLeadingOptionLabel(opt: string): string {
  return String(opt || "")
    .trim()
    .replace(/^[A-Ea-e]\s*[.):]\s*/, "")
    .replace(/^[A-Ea-e]\s+-\s+/, "")
    .trim();
}

export function resolveNormalizedMcqAnswer(
  rawAnswer: unknown,
  cleanOptions: string[],
  isTheory: boolean
): string {
  if (rawAnswer === undefined || rawAnswer === null) return "";
  const raw = String(rawAnswer).trim();
  if (!raw) return "";
  if (isTheory) return raw;

  const upper = raw.toUpperCase();
  if (/^[A-E]$/.test(upper)) return upper;

  const leadPrefix = raw.match(/^([A-Ea-e])\s*[.):]\s*(.+)$/);
  if (leadPrefix) return leadPrefix[1].toUpperCase();

  const strippedTarget = stripLeadingOptionLabel(raw).toLowerCase();
  const letters = ["A", "B", "C", "D", "E"];
  const idx = cleanOptions.findIndex(
    (o) => stripLeadingOptionLabel(o).toLowerCase() === strippedTarget
  );
  if (idx >= 0 && idx < letters.length) return letters[idx];
  return "";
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
  const rawSubs = Array.isArray(raw.sub_questions)
    ? raw.sub_questions
    : Array.isArray(raw.subQuestions)
      ? raw.subQuestions
      : Array.isArray(raw.questions)
        ? raw.questions
        : [];
  const isTheory = rawType === "theory" || rawType === "essay" || (rawOptions.length === 0 && rawSubs.length > 0) || rawOptions.length === 0;
  const subQuestions: TheorySubQuestion[] | undefined =
    rawSubs.length > 0
      ? rawSubs
          .filter((sq): sq is Record<string, unknown> => Boolean(sq && typeof sq === "object"))
          .map((sq, sIdx) => ({
            id: String(sq.id || sq.label || sq.part || `part_${sIdx + 1}`),
            label: String(sq.label || sq.part || `${String.fromCharCode(97 + sIdx)})`),
            prompt: String(sq.prompt || sq.text || ""),
            imageUrl:
              sq.media_url || sq.image_url || sq.imageUrl
                ? String(sq.media_url || sq.image_url || sq.imageUrl)
                : undefined,
            maxMarks: Number(sq.maxMarks || sq.max_marks || 5),
            markingPoints: Array.isArray(sq.markingPoints || sq.marking_points)
              ? ((sq.markingPoints || sq.marking_points) as unknown[]).map(String)
              : undefined,
          }))
      : undefined;

  const rawStimType = String(raw.stimulus_type || raw.stimulusType || "").toLowerCase();
  const stimulusType: ExamQuestionItem["stimulusType"] =
    rawStimType === "cloze" ||
    rawStimType === "diagram" ||
    rawStimType === "table_chart" ||
    rawStimType === "table" ||
    rawStimType === "case_study" ||
    rawStimType === "chain" ||
    rawStimType === "passage"
      ? rawStimType
      : undefined;

  const rawChain = Array.isArray(raw.preceding_chain)
    ? raw.preceding_chain
    : Array.isArray(raw.precedingChain)
      ? raw.precedingChain
      : undefined;
  const precedingChain = rawChain
    ? rawChain
        .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === "object"))
        .map((c) => ({
          question_number:
            typeof c.question_number === "number"
              ? c.question_number
              : Number.parseInt(String(c.question_number || ""), 10) || undefined,
          question_text: String(c.question_text || c.question || ""),
          instruction: c.instruction ? String(c.instruction) : null,
          options: Array.isArray(c.options) ? c.options.map(String) : undefined,
        }))
    : undefined;

  const candidateAnswer =
    raw.correct_answer ??
    raw.correctAnswer ??
    raw.correct_option ??
    raw.answer ??
    raw.ai_resolved_answer ??
    "";

  const resolvedTopic = String(raw.topic || "").trim();
  const finalTopic =
    resolvedTopic && resolvedTopic.toLowerCase() !== "general"
      ? resolvedTopic
      : raw.ai_topic
        ? String(raw.ai_topic)
        : resolvedTopic || undefined;

  return {
    id: String(raw.id || `q-${idx}`),
    questionNumber:
      typeof raw.question_number === "number"
        ? raw.question_number
        : Number.parseInt(String(raw.question_number || ""), 10) || idx + 1,
    question: String(raw.question_text || raw.question || raw.text || ""),
    instruction: raw.instruction
      ? String(raw.instruction)
      : raw.context
        ? String(raw.context)
        : undefined,
    passage: raw.passage
      ? String(raw.passage)
      : raw.passage_text
        ? String(raw.passage_text)
        : raw.section_text
          ? String(raw.section_text)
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
    precedingChain,
    imageUrl: raw.media_url
      ? String(raw.media_url)
      : raw.image_url
        ? String(raw.image_url)
        : raw.imageUrl
          ? String(raw.imageUrl)
          : undefined,
    type: isTheory ? "theory" : "mcq",
    options: rawOptions,
    correctAnswer: resolveNormalizedMcqAnswer(candidateAnswer, rawOptions, isTheory),
    explanation: raw.explanation
      ? String(raw.explanation)
      : raw.ai_explanation
        ? String(raw.ai_explanation)
        : undefined,
    topic: finalTopic,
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
  const rawEntries: Array<[string, string[]]> = [];

  snap.docs.forEach((d) => {
    const data = d.data();
    if (data?.isActive === false) return;
    const subjectMeta =
      data?.subjectMeta && typeof data.subjectMeta === "object"
        ? (data.subjectMeta as Record<string, { totalCount?: number }>)
        : {};
    const subjects = Array.isArray(data?.subjects)
      ? data.subjects
          .map((s) => String(s).trim())
          .filter(Boolean)
          .filter((s) => {
            const m = subjectMeta[s];
            if (m && typeof m.totalCount === "number") {
              return m.totalCount > 0;
            }
            return true;
          })
          .sort()
      : [];
    if (subjects.length > 0) {
      rawEntries.push([d.id, subjects]);
    }
  });

  rawEntries.sort(([a], [b]) => {
    const ia = SUPPORTED_EXAM_ORDER.indexOf(a.toUpperCase());
    const ib = SUPPORTED_EXAM_ORDER.indexOf(b.toUpperCase());
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b);
  });

  return Object.fromEntries(rawEntries);
}

/**
 * O(1) subject availability check via `exam_config/{examType}.subjectMeta`,
 * falling back to a 1-doc probe on `past_questions/{examType}/{subject}` when metadata is absent.
 */
export async function checkExamSubjectsAvailability(
  examType: string,
  subjects: string[]
): Promise<Record<string, boolean>> {
  const db = getFirebaseDb();
  let subjectMeta: Record<string, { totalCount?: number }> = {};
  try {
    const cfgSnap = await getDoc(doc(db, "exam_config", examType));
    if (cfgSnap.exists()) {
      const d = cfgSnap.data();
      if (d?.subjectMeta && typeof d.subjectMeta === "object") {
        subjectMeta = d.subjectMeta as Record<string, { totalCount?: number }>;
      }
    }
  } catch {
    // Fall back to direct collection probes
  }

  const entries = await Promise.all(
    subjects.map(async (sub) => {
      const cached = subjectMeta[sub];
      if (cached && typeof cached.totalCount === "number") {
        return [sub, cached.totalCount > 0] as const;
      }
      try {
        const snap = await getDocs(
          query(collection(db, "past_questions", examType, sub), limit(3))
        );
        const hasRealQuestion = snap.docs.some(
          (d) => d.id !== "passages" && d.id !== "stimuli" && !d.id.startsWith("_")
        );
        return [sub, hasRealQuestion] as const;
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

export function hasTheoryResponse(
  q: ExamQuestionItem,
  theoryAnswers: Record<string, string>,
  theoryPartAnswers: Record<string, Record<string, string>>,
  handwritingPreview?: Record<string, string>
): boolean {
  if ((theoryAnswers[q.id] || "").trim().length > 0) return true;
  const partMap = theoryPartAnswers[q.id];
  if (partMap && Object.values(partMap).some((v) => String(v || "").trim().length > 0)) {
    return true;
  }
  if (handwritingPreview && handwritingPreview[q.id]) return true;
  return false;
}

export function getTheoryQuestionMaxMarks(q: ExamQuestionItem): number {
  if (q.subQuestions && q.subQuestions.length > 0) {
    return q.subQuestions.reduce((sum, sq) => sum + Math.max(1, Number(sq.maxMarks || 5)), 0);
  }
  return 10;
}

export function computeTheoryMarks(
  q: ExamQuestionItem,
  rag?: RagEvaluation
): { earned: number; max: number } {
  if (rag && typeof rag.totalMax === "number" && rag.totalMax > 0) {
    return {
      earned: Math.max(0, Math.min(rag.totalMax, Math.round(Number(rag.totalAwarded ?? 0)))),
      max: Math.round(rag.totalMax),
    };
  }
  const fallbackMax = getTheoryQuestionMaxMarks(q);
  return {
    earned: rag?.is_correct ? fallbackMax : 0,
    max: fallbackMax,
  };
}

export function computeSessionWeightedScore(params: {
  questions: ExamQuestionItem[];
  mcqAnswers: Record<string, string>;
  resolvedAnswerById?: Map<string, string>;
  ragEvaluations: Record<string, RagEvaluation>;
}): {
  earnedMarks: number;
  maxMarks: number;
  scorePercent: number;
  hasTheory: boolean;
  mcqCorrect: number;
  mcqTotal: number;
  theoryEarned: number;
  theoryMax: number;
} {
  let mcqCorrect = 0;
  let mcqTotal = 0;
  let theoryEarned = 0;
  let theoryMax = 0;

  params.questions.forEach((q) => {
    if (q.type === "mcq") {
      mcqTotal += 1;
      const verified = (
        params.resolvedAnswerById?.get(q.id) || q.correctAnswer || ""
      )
        .trim()
        .toUpperCase();
      const picked = (params.mcqAnswers[q.id] || "").trim().toUpperCase();
      if (verified && picked === verified) {
        mcqCorrect += 1;
      }
    } else {
      const m = computeTheoryMarks(q, params.ragEvaluations[q.id]);
      theoryEarned += m.earned;
      theoryMax += m.max;
    }
  });

  const hasTheory = theoryMax > 0;
  const earnedMarks = mcqCorrect + theoryEarned;
  const maxMarks = Math.max(1, mcqTotal + theoryMax);
  const scorePercent = Math.round((earnedMarks / maxMarks) * 100);

  return {
    earnedMarks,
    maxMarks,
    scorePercent,
    hasTheory,
    mcqCorrect,
    mcqTotal,
    theoryEarned,
    theoryMax,
  };
}

/**
 * Fetches distinct years AND MCQ/Theory count breakdown for an exam board and subject.
 */
export async function fetchSubjectExamMetadata(
  examType: string,
  subject: string
): Promise<SubjectExamMetadata> {
  try {
    const fn = callCloudFunction<
      { exam_type: string; subject: string },
      {
        years?: string[];
        theoryYears?: string[];
        mcqCount?: number;
        theoryCount?: number;
        totalCount?: number;
      }
    >("getAvailableYears");
    const res = await fn({ exam_type: examType, subject });
    if (res.data) {
      return {
        years: Array.isArray(res.data.years) ? res.data.years : [],
        theoryYears: Array.isArray(res.data.theoryYears) ? res.data.theoryYears : [],
        mcqCount: Number(res.data.mcqCount || 0),
        theoryCount: Number(res.data.theoryCount || 0),
        totalCount: Number(res.data.totalCount || 0),
      };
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
    const theoryYears = new Set<string>();
    let mcqCount = 0;
    let theoryCount = 0;
    snap.docs.forEach((d) => {
      if (d.id === "passages" || d.id.startsWith("_")) return;
      const data = d.data() || {};
      const rawType = String(data.type || "").toLowerCase();
      const opts = Array.isArray(data.options) ? data.options : [];
      const isTheory =
        rawType === "theory" || rawType === "essay" || (rawType !== "mcq" && opts.length === 0);
      if (isTheory) theoryCount += 1;
      else mcqCount += 1;
      if (data.year) {
        const y = String(data.year);
        years.add(y);
        if (isTheory) theoryYears.add(y);
      }
    });
    const sortDesc = (s: Set<string>) =>
      Array.from(s).sort((a, b) => Number.parseInt(b, 10) - Number.parseInt(a, 10));
    return {
      years: sortDesc(years),
      theoryYears: sortDesc(theoryYears),
      mcqCount,
      theoryCount,
      totalCount: mcqCount + theoryCount,
    };
  } catch {
    return { years: [], theoryYears: [], mcqCount: 0, theoryCount: 0, totalCount: 0 };
  }
}

/**
 * Directly queries available years from `past_questions/{examType}/{subject}` if callable fails.
 */
export async function fetchYearsForSubject(
  examType: string,
  subject: string
): Promise<string[]> {
  const meta = await fetchSubjectExamMetadata(examType, subject);
  return meta.years;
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
  uid?: string;
  subject?: string;
  theoryEvaluation?: PersistedTheoryEvaluation | null;
}) {
  const db = getFirebaseDb();
  const safeTotal = Math.max(1, params.total);
  const scorePercent = Math.round((params.correct / safeTotal) * 100);
  const patch: Record<string, unknown> = {
    status: "completed",
    score: params.correct,
    total: safeTotal,
    score_percent: scorePercent,
    progress_percent: 100,
    ...(typeof params.timeSpentSeconds === "number"
      ? { time_spent_seconds: params.timeSpentSeconds }
      : {}),
    last_updated: serverTimestamp(),
  };

  if (params.theoryEvaluation) {
    patch.theory_evaluation = params.theoryEvaluation;
    patch.analysis_result = {
      weaknesses: params.theoryEvaluation.weaknesses || [],
      percentage: params.theoryEvaluation.percentage,
      total_score: params.theoryEvaluation.totalAwarded,
      max_total: params.theoryEvaluation.totalMax,
    };
  }

  await updateDoc(doc(db, "exam_prep", "sessions", "items", params.sessionId), patch);

  // Sync extracted Theory weak topics into users/{uid}/weakness_progress
  if (
    params.uid &&
    params.theoryEvaluation &&
    params.theoryEvaluation.weaknesses.length > 0
  ) {
    const subj = (params.subject || "General").trim();
    const pct = params.theoryEvaluation.percentage;
    await Promise.all(
      params.theoryEvaluation.weaknesses.slice(0, 6).map((topic) => {
        const cleanTopic = topic.trim();
        if (!cleanTopic) return Promise.resolve();
        const slug = `${subj}_${cleanTopic}`
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "_")
          .slice(0, 80);
        return setDoc(
          doc(db, "users", params.uid!, "weakness_progress", slug),
          {
            subject: subj,
            topic: cleanTopic,
            focusLabel: cleanTopic,
            scorePercent: pct,
            status: pct >= 75 ? "mastered" : "needs_boost",
            classification: pct >= 75 ? "strength" : "weakness",
            source: "theory_rubric",
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        ).catch(() => {});
      })
    );
  }

  // Award Mastery XP & update Weekly League for completing an exam session
  if (params.uid) {
    const xpAmount = scorePercent >= 80 ? 50 : scorePercent >= 60 ? 35 : 25;
    awardMasteryXp({
      uid: params.uid,
      amount: xpAmount,
      source: "cbt_session",
      idempotencyKey: `cbt_session_${params.sessionId}`,
    }).catch(() => undefined);
  }
}

export async function fetchExamSessionDetail(sessionId: string): Promise<{
  id: string;
  examType: string;
  subject: string;
  mode: string;
  score: number;
  total: number;
  scorePercent: number;
  theoryEvaluation?: PersistedTheoryEvaluation | null;
} | null> {
  if (!sessionId) return null;
  const db = getFirebaseDb();
  const snap = await getDoc(doc(db, "exam_prep", "sessions", "items", sessionId)).catch(
    () => null
  );
  if (!snap || !snap.exists()) return null;
  const data = snap.data() || {};
  const total = Number(data.total || data.question_count || 1);
  const score = Number(data.score || 0);
  const scorePercent =
    typeof data.score_percent === "number"
      ? data.score_percent
      : Math.round((score / Math.max(1, total)) * 100);
  return {
    id: snap.id,
    examType: String(data.exam_type || "Theory"),
    subject: String(data.subject || "General"),
    mode: String(data.mode || "Practice"),
    score,
    total,
    scorePercent,
    theoryEvaluation:
      (data.theory_evaluation as PersistedTheoryEvaluation | undefined) || null,
  };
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
        hasTheoryEvaluation: Boolean(data.theory_evaluation),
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
        typeof data.scorePercent === "number"
          ? data.scorePercent
          : typeof data.ewmaAccuracy === "number"
            ? data.ewmaAccuracy
            : typeof data.masteryPercent === "number"
              ? data.masteryPercent
              : typeof data.lastScorePercent === "number"
                ? data.lastScorePercent
                : undefined;
      const status = data.status ? String(data.status) : undefined;
      const explicitClass = data.classification ? String(data.classification) : undefined;
      const isStrength =
        explicitClass === "strength" ||
        status === "strength" ||
        (status === "mastered" && (scorePercent === undefined || scorePercent >= 75)) ||
        (scorePercent !== undefined && scorePercent >= 75);

      const updatedAtMs = parseTimestampMs(data.updatedAt);
      const daysSinceUpdated =
        updatedAtMs > 0 ? Math.max(0, Math.floor((Date.now() - updatedAtMs) / (24 * 60 * 60 * 1000))) : 0;
      const retentionStatus: "fresh" | "fading" | "stale" =
        daysSinceUpdated >= 30 ? "stale" : daysSinceUpdated >= 14 ? "fading" : "fresh";
      const history: WeaknessHistoryPoint[] = Array.isArray(data.history)
        ? data.history
            .filter((h): h is Record<string, unknown> => Boolean(h && typeof h === "object"))
            .map((h) => ({
              scorePercent: Number(h.scorePercent ?? 0),
              dateIso: String(h.dateIso || ""),
              source: h.source ? String(h.source) : undefined,
            }))
            .slice(-8)
        : [];
      const trendDelta =
        history.length >= 2
          ? Math.round(history[history.length - 1].scorePercent - history[0].scorePercent)
          : null;

      const item: StudentWeaknessItem = {
        id: d.id,
        subject,
        topic,
        scorePercent,
        lastSessionPercent:
          typeof data.lastSessionPercent === "number" ? data.lastSessionPercent : undefined,
        status: status || (isStrength ? "mastered" : "needs_boost"),
        classification: isStrength ? "strength" : "weakness",
        gapType: data.gapType ? String(data.gapType) : undefined,
        source: data.source ? String(data.source) : undefined,
        attempts: typeof data.attempts === "number" ? data.attempts : undefined,
        totalQuestionsSeen:
          typeof data.totalQuestionsSeen === "number" ? data.totalQuestionsSeen : undefined,
        totalCorrect: typeof data.totalCorrect === "number" ? data.totalCorrect : undefined,
        syllabusId: data.syllabusId ? String(data.syllabusId) : undefined,
        topicId: data.topicId ? String(data.topicId) : undefined,
        history,
        trendDelta,
        daysSinceUpdated,
        retentionStatus,
        updatedAtMs,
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
  instruction?: string;
  passage?: string;
  imageUrl?: string;
  questionNumber?: number;
  stimulusTitle?: string;
  stimulusType?: string;
  precedingChain?: ExamQuestionItem["precedingChain"];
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
  resolvedExplanation?: string;
  resolvedTopic?: string;
  headline: string;
  comment: string;
}

export async function callCheckPracticeAnswer(payload: {
  question: string;
  subject: string;
  examType?: string;
  questionDocId?: string;
  topic?: string;
  options: string[];
  chosenLetter: string;
  correctLetter?: string;
  attemptNumber: number;
  explanation?: string;
  instruction?: string;
  passage?: string;
  imageUrl?: string;
  questionNumber?: number;
  stimulusId?: string;
  stimulusTitle?: string;
  stimulusType?: string;
  precedingChain?: ExamQuestionItem["precedingChain"];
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
    resolvedExplanation: res.data.resolvedExplanation,
    resolvedTopic: res.data.resolvedTopic,
    headline: res.data.headline,
    comment: res.data.comment,
  };
}

export interface QuestionErrorReportResult {
  reportId: string;
  aiAudit: {
    verifiedLetter: string;
    agreedWithKey: boolean;
    briefProof: string;
  } | null;
}

export async function callReportQuestionError(payload: {
  question: string;
  subject: string;
  examType?: string;
  topic?: string;
  questionDocId?: string;
  options?: string[];
  claimedCorrectAnswer?: string;
  studentAnswer?: string;
  explanation?: string;
  studentNote?: string;
  imageUrl?: string;
}): Promise<QuestionErrorReportResult> {
  const fn = callCloudFunction<
    typeof payload & { action: "report_question_error" },
    { ok: boolean; reportId: string; aiAudit: QuestionErrorReportResult["aiAudit"] }
  >("examPrepAssistant");
  const res = await fn({ action: "report_question_error", ...payload });
  return {
    reportId: res.data.reportId,
    aiAudit: res.data.aiAudit || null,
  };
}

export async function callExamPrepEli10(payload: {
  question: string;
  subject: string;
  topic?: string;
  correctAnswer?: string;
  revealAnswer?: boolean;
  instruction?: string;
  passage?: string;
  imageUrl?: string;
  questionNumber?: number;
  stimulusTitle?: string;
  stimulusType?: string;
  precedingChain?: ExamQuestionItem["precedingChain"];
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
  instruction?: string;
  passage?: string;
  imageUrl?: string;
  stimulusTitle?: string;
  precedingChain?: ExamQuestionItem["precedingChain"];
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

export async function callGradeTheoryBatch(payload: {
  subject: string;
  examType: string;
  items: Array<{
    id: string;
    question: string;
    subject?: string;
    examType?: string;
    instruction?: string;
    passage?: string;
    imageUrl?: string;
    stimulusTitle?: string;
    precedingChain?: ExamQuestionItem["precedingChain"];
    subQuestions?: TheorySubQuestion[];
    answersByPart?: Record<string, string>;
    userAnswer?: string;
    handwritingImageDataUrl?: string;
  }>;
}): Promise<{
  ok: boolean;
  results: Record<string, RagEvaluation>;
  weaknesses: string[];
}> {
  const fn = callCloudFunction<
    typeof payload & { action: "grade_theory_batch" },
    { ok: boolean; results: Record<string, RagEvaluation>; weaknesses: string[] }
  >("examPrepAssistant");
  const res = await fn({ action: "grade_theory_batch", ...payload });
  return res.data;
}

export interface BatchEvaluatedQuestionResult {
  id: string;
  subject: string;
  questionNumber: number;
  chosenLetter: string | null;
  correctAnswer: string;
  isCorrect: boolean;
  topic: string;
  explanation: string;
}

export interface EvaluateExamBatchResponse {
  results: BatchEvaluatedQuestionResult[];
  resolvedByAiCount: number;
  summary: {
    totalCorrect: number;
    totalQuestions: number;
    scorePercent: number;
    utmeScore400: number;
    perSubject: Array<{
      subject: string;
      correct: number;
      total: number;
      scaled100: number;
    }>;
  };
}

export async function callEvaluateExamBatch(payload: {
  examType: string;
  subject?: string;
  persistCache?: boolean;
  items: Array<{
    id: string;
    firestoreDocId?: string;
    subject?: string;
    questionNumber?: number;
    question: string;
    options: string[];
    chosenLetter?: string;
    correctAnswer?: string;
    explanation?: string;
    topic?: string;
    instruction?: string;
    passage?: string;
    mediaUrl?: string;
    stimulusId?: string;
    stimulusType?: string;
    stimulusTitle?: string;
    precedingChain?: ExamQuestionItem["precedingChain"];
  }>;
}): Promise<EvaluateExamBatchResponse> {
  const fn = callCloudFunction<
    typeof payload & { action: "evaluate_exam_batch" },
    { ok: boolean } & EvaluateExamBatchResponse
  >("examPrepAssistant");
  const res = await fn({ action: "evaluate_exam_batch", ...payload });
  return {
    results: Array.isArray(res.data.results) ? res.data.results : [],
    resolvedByAiCount: Number(res.data.resolvedByAiCount || 0),
    summary: res.data.summary,
  };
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
  scope: "institution" | "parent" | "sponsor";
  institutionId?: string;
  bankId?: string;
  childUids?: string[];
  beneficiaryUids?: string[];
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
  scheduledExamId?: string;
  sourceType: "institution" | "parent" | "sponsor";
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
}): Promise<{ ok: boolean; scheduledExamId: string; targetCount: number; updated?: boolean }> {
  const fn = callCloudFunction<
    typeof payload,
    { ok: boolean; scheduledExamId: string; targetCount: number; updated?: boolean }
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
  scope: "institution" | "parent" | "sponsor",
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
    sourceId: String(
      scope === "institution"
        ? data.institutionId || ""
        : scope === "sponsor"
          ? data.sponsorUid || ""
          : data.parentUid || ""
    ),
    sourceName: String(
      scope === "institution"
        ? data.institutionName || "School"
        : scope === "sponsor"
          ? data.sponsorName || "Sponsor"
          : data.parentName || "Parent"
    ),
    title: String(data.title || "Uploaded Exam"),
    subject: String(data.subject || "General"),
    term: String(
      data.term ||
        (scope === "institution"
          ? "First Term"
          : scope === "sponsor"
            ? "Sponsor Assessment"
            : "Parent Practice")
    ),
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
    sourceType:
      String(data.sourceType) === "parent"
        ? "parent"
        : String(data.sourceType) === "sponsor"
          ? "sponsor"
          : "institution",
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

export async function fetchSponsorExamBanks(sponsorUid: string): Promise<ScopedExamBank[]> {
  const db = getFirebaseDb();
  const snap = await getDocs(
    query(collection(db, "sponsor_exams"), where("sponsorUid", "==", sponsorUid), limit(40))
  ).catch(() => null);
  if (!snap) return [];
  return snap.docs
    .map((d) => parseScopedBankDoc(d.id, "sponsor", d.data() as Record<string, unknown>))
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
}

export async function fetchSponsorScheduledExams(
  sponsorUid: string
): Promise<ScheduledExamItem[]> {
  const db = getFirebaseDb();
  const snap = await getDocs(
    query(
      collection(db, "scheduled_exams"),
      where("sourceType", "==", "sponsor"),
      where("creatorUid", "==", sponsorUid),
      limit(40)
    )
  ).catch(() => null);
  if (!snap) return [];
  return snap.docs
    .map((d) => parseScheduledExamDoc(d.id, d.data() as Record<string, unknown>))
    .sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export async function deleteScopedExamBank(
  scope: "institution" | "parent" | "sponsor",
  bankId: string,
  institutionId?: string
): Promise<void> {
  const db = getFirebaseDb();
  if (scope === "institution" && institutionId) {
    await deleteDoc(doc(db, "institutions", institutionId, "exam_banks", bankId));
  } else if (scope === "sponsor") {
    await deleteDoc(doc(db, "sponsor_exams", bankId));
  } else {
    await deleteDoc(doc(db, "parent_exams", bankId));
  }
}

export async function deleteScheduledExamDoc(scheduledExamId: string): Promise<void> {
  const db = getFirebaseDb();
  await deleteDoc(doc(db, "scheduled_exams", scheduledExamId));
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
