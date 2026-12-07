"use client";

import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import {
  callCloudFunction,
  getFirebaseDb,
  getFirebaseStorage,
} from "@/lib/firebase/client";
import type { AkekoUser } from "@/types/models";

export type TutorSessionMode = "free_topic" | "upload_note" | "voice" | "syllabus" | "other";

export interface StudySubTopic {
  id: string;
  title: string;
  summary: string;
  completed: boolean;
}

export interface StudyOutlineSection {
  id: string;
  title: string;
  summary: string;
  completed: boolean;
  subTopics?: StudySubTopic[];
}

export interface TutorSessionMeta {
  id: string;
  subject: string;
  level: string;
  topic: string;
  mode: TutorSessionMode;
  language?: string;
  fileName?: string;
  fileUrl?: string;
  outline?: StudyOutlineSection[];
  activeSectionId?: string | null;
  activeSubTopicId?: string | null;
  noteSummary?: string | null;
  lastMessagePreview?: string;
  updatedAtMs: number;
  wrappedUp?: boolean;
  syllabusId?: string;
  topicId?: string;
}

export interface SuggestedVisualMeta {
  conceptKey: string;
  title: string;
  prompt: string;
  cached: boolean;
  cachedImageUrl?: string | null;
  creditCost: number;
  proDailyLimit?: number;
}

export interface TutorMessageItem {
  id: string;
  sender: "user" | "assistant" | "system";
  content: string;
  voiceUrl?: string;
  imageUrl?: string;
  isGreeting?: boolean;
  isRecap?: boolean;
  sectionId?: string;
  subTopicId?: string;
  suggestedVisual?: SuggestedVisualMeta;
  visualTitle?: string;
  visualFromCache?: boolean;
  visualCreditsCharged?: number;
}

export interface TutorCoachReport {
  headline: string;
  report: string;
  motivation: string;
  nextStepLabel: string;
  nextStepMode: "syllabus" | "free_topic" | "upload_note" | "voice";
}

export interface TutorCoachStats {
  streakDays: number;
  totalSessions: number;
  masteredTopics: number;
  totalTopics: number;
  syllabusesCount: number;
  activeGoalsCount: number;
  avgGoalProgress: number;
  completedTasks: number;
  avgExamPercent: number | null;
}

export interface ExitQuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface ExamPracticeQuestion {
  id: string;
  examBoard: string;
  sourceTag: string;
  questionType: "direct" | "applied";
  conceptTag: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  examinerTrap: string;
  fromPastBank?: boolean;
}

export interface ExamTheoryPreview {
  examBoard: string;
  question: string;
  markingScheme: string[];
  examinerTip: string;
}

export interface ExamQuestionsPack {
  focusLabel: string;
  examStandard: string;
  questions: ExamPracticeQuestion[];
  theoryPreview?: ExamTheoryPreview | null;
  generatedAtMs?: number;
}

export interface MissedExamItem {
  question: string;
  chosenOption: string;
  correctOption: string;
  conceptTag: string;
  questionType: "direct" | "applied";
  examinerTrap: string;
}

export function resolveStudentFirstName(
  profile?: AkekoUser | null,
  firebaseDisplayName?: string | null
): string {
  const candidates = [
    firebaseDisplayName,
    profile?.displayName,
    (profile as unknown as Record<string, unknown> | null)?.fullName as string | undefined,
    (profile as unknown as Record<string, unknown> | null)?.name as string | undefined,
  ];
  for (const raw of candidates) {
    const cleaned = String(raw || "").trim();
    if (!cleaned) continue;
    const first = cleaned.split(/\s+/)[0];
    if (first && !["update", "user", "student", "null", "undefined"].includes(first.toLowerCase())) {
      return first;
    }
  }
  return "Scholar";
}

function normalizeMode(raw: unknown, source?: unknown): TutorSessionMode {
  const m = String(raw || "").toLowerCase();
  const s = String(source || "").toLowerCase();
  if (m === "syllabus" || m === "syllabus_study" || s === "syllabus") return "syllabus";
  if (m === "voice" || m === "syllabus_voice") return "voice";
  if (m === "upload_note" || m === "note_study" || m === "document") return "upload_note";
  if (m === "free_topic" || m === "area_selection" || m === "exam_practice") return "free_topic";
  return "free_topic";
}

function normalizeOutline(raw: unknown): StudyOutlineSection[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item, idx) => {
    const r = (item || {}) as Record<string, unknown>;
    const secId = String(r.id || `sec_${idx + 1}`);
    const rawSubs = Array.isArray(r.subTopics) ? r.subTopics : [];
    const subTopics: StudySubTopic[] = rawSubs
      .map((st, sIdx) => {
        const sObj = (st || {}) as Record<string, unknown>;
        const title = String(sObj.title || "").trim();
        if (!title) return null;
        return {
          id: String(sObj.id || `${secId}_${String.fromCharCode(97 + sIdx)}`),
          title,
          summary: String(sObj.summary || ""),
          completed: Boolean(sObj.completed),
        };
      })
      .filter((x): x is StudySubTopic => Boolean(x));

    return {
      id: secId,
      title: String(r.title || `Section ${idx + 1}`),
      summary: String(r.summary || ""),
      completed: Boolean(r.completed),
      ...(subTopics.length > 0 ? { subTopics } : {}),
    };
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

function parseSessionDoc(id: string, data: Record<string, unknown>): TutorSessionMeta {
  const updatedAtMs = Math.max(
    parseTimestampMs(data.last_updated),
    parseTimestampMs(data.last_accessed),
    parseTimestampMs(data.created_at)
  );
  return {
    id,
    subject: String(data.subject || "General Study"),
    level: String(data.level || "Secondary / University"),
    topic: String(data.topic || data.subject || "Study Session"),
    mode: normalizeMode(data.mode, data.source),
    language: String(data.language || "en"),
    fileName: data.fileName ? String(data.fileName) : undefined,
    fileUrl: data.fileUrl ? String(data.fileUrl) : undefined,
    outline: normalizeOutline(data.outline),
    activeSectionId: data.activeSectionId ? String(data.activeSectionId) : null,
    activeSubTopicId: data.activeSubTopicId ? String(data.activeSubTopicId) : null,
    noteSummary: data.noteSummary ? String(data.noteSummary) : null,
    lastMessagePreview: data.lastMessagePreview ? String(data.lastMessagePreview) : undefined,
    updatedAtMs,
    wrappedUp: Boolean(data.wrappedUp),
    syllabusId: data.syllabus_id ? String(data.syllabus_id) : undefined,
    topicId: data.topic_id ? String(data.topic_id) : undefined,
  };
}

export async function createTutorSession(params: {
  uid: string;
  subject: string;
  level: string;
  topic: string;
  language: string;
  mode?: TutorSessionMode;
  source?: string;
  sourceQuestion?: string;
}): Promise<string> {
  const db = getFirebaseDb();
  const sessionRef = doc(collection(db, "users", params.uid, "tutor_sessions"));
  await setDoc(sessionRef, {
    sessionId: sessionRef.id,
    subject: params.subject,
    level: params.level,
    topic: params.topic,
    language: params.language,
    mode: params.mode || (params.source === "exam_practice" ? "free_topic" : "free_topic"),
    ...(params.source ? { source: params.source } : {}),
    ...(params.sourceQuestion ? { source_question: params.sourceQuestion } : {}),
    created_at: serverTimestamp(),
    last_accessed: serverTimestamp(),
    last_updated: serverTimestamp(),
  });
  return sessionRef.id;
}

export async function fetchRecentTutorSessions(uid: string): Promise<TutorSessionMeta[]> {
  const db = getFirebaseDb();
  // Fetch without strict orderBy so sessions created on Mobile (last_updated) or Web (last_accessed) both appear!
  const snap = await getDocs(
    query(collection(db, "users", uid, "tutor_sessions"), limit(40))
  );
  return snap.docs
    .map((d) => parseSessionDoc(d.id, d.data() as Record<string, unknown>))
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
}

export async function fetchTutorSessionById(
  uid: string,
  sessionId: string
): Promise<TutorSessionMeta | null> {
  const db = getFirebaseDb();
  const snap = await getDoc(doc(db, "users", uid, "tutor_sessions", sessionId));
  if (!snap.exists()) return null;
  return parseSessionDoc(snap.id, snap.data() as Record<string, unknown>);
}

export function subscribeSessionMessages(
  uid: string,
  sessionId: string,
  onUpdate: (messages: TutorMessageItem[]) => void
) {
  const db = getFirebaseDb();
  const q = query(
    collection(db, "users", uid, "tutor_sessions", sessionId, "messages"),
    orderBy("timestamp", "asc")
  );
  return onSnapshot(q, (snap) => {
    const list: TutorMessageItem[] = [];
    snap.docs.forEach((d) => {
      const data = d.data();
      const senderRaw = String(data.sender || data.role || "assistant").toLowerCase();
      if (senderRaw === "system" && data.type === "note_content") return;
      const content = String(data.content || data.text || "").trim();
      if (!content) return;
      const rawVis = data.suggestedVisual as Record<string, unknown> | undefined;
      const suggestedVisual: SuggestedVisualMeta | undefined =
        rawVis && rawVis.title && rawVis.prompt
          ? {
              conceptKey: String(rawVis.conceptKey || ""),
              title: String(rawVis.title),
              prompt: String(rawVis.prompt),
              cached: Boolean(rawVis.cached),
              cachedImageUrl: rawVis.cachedImageUrl ? String(rawVis.cachedImageUrl) : null,
              creditCost: Number(rawVis.creditCost ?? 3),
              proDailyLimit: rawVis.proDailyLimit ? Number(rawVis.proDailyLimit) : undefined,
            }
          : undefined;

      list.push({
        id: d.id,
        sender: senderRaw === "user" ? "user" : senderRaw === "system" ? "system" : "assistant",
        content,
        voiceUrl: data.voice_url ? String(data.voice_url) : undefined,
        imageUrl: data.image_url ? String(data.image_url) : undefined,
        isGreeting: typeof data.isGreeting === "boolean" ? data.isGreeting : undefined,
        isRecap: typeof data.isRecap === "boolean" ? data.isRecap : undefined,
        sectionId: data.sectionId ? String(data.sectionId) : undefined,
        subTopicId: data.subTopicId ? String(data.subTopicId) : undefined,
        suggestedVisual,
        visualTitle: data.visualTitle ? String(data.visualTitle) : undefined,
        visualFromCache:
          typeof data.visualFromCache === "boolean" ? data.visualFromCache : undefined,
        visualCreditsCharged:
          typeof data.visualCreditsCharged === "number" ? data.visualCreditsCharged : undefined,
      });
    });
    onUpdate(list);
  });
}

export async function appendTutorMessage(
  uid: string,
  sessionId: string,
  payload: { sender: "user" | "assistant"; content: string; imageUrl?: string }
) {
  const db = getFirebaseDb();
  await addDoc(collection(db, "users", uid, "tutor_sessions", sessionId, "messages"), {
    sender: payload.sender,
    role: payload.sender,
    content: payload.content,
    text: payload.content,
    ...(payload.imageUrl ? { image_url: payload.imageUrl } : {}),
    timestamp: serverTimestamp(),
    createdAt: serverTimestamp(),
  });
  await setDoc(
    doc(db, "users", uid, "tutor_sessions", sessionId),
    {
      lastMessagePreview: payload.content.replace(/[#*`$]/g, "").slice(0, 120),
      last_accessed: serverTimestamp(),
      last_updated: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function toggleOutlineSectionComplete(
  uid: string,
  sessionId: string,
  outline: StudyOutlineSection[]
): Promise<void> {
  const db = getFirebaseDb();
  await updateDoc(doc(db, "users", uid, "tutor_sessions", sessionId), {
    outline,
    last_accessed: serverTimestamp(),
    last_updated: serverTimestamp(),
  });
}

export async function fetchOrRefreshTutorCoach(forceRefresh = false): Promise<{
  ok: boolean;
  cached: boolean;
  coach: TutorCoachReport;
  stats: TutorCoachStats;
}> {
  const fn = callCloudFunction<
    { forceRefresh: boolean },
    { ok: boolean; cached: boolean; coach: TutorCoachReport; stats: TutorCoachStats }
  >("generateTutorProgressCoach");
  const res = await fn({ forceRefresh });
  return res.data;
}

export async function startGuidedTutorSessionCall(payload: {
  mode: "free_topic" | "upload_note";
  subject: string;
  topic: string;
  level?: string;
  educationLevel?: string;
  studentName?: string;
  language?: string;
  noteText?: string;
  fileName?: string;
  fileUrl?: string;
}): Promise<{
  ok: boolean;
  sessionId: string;
  session: TutorSessionMeta;
  openingMessage: string;
}> {
  const fn = callCloudFunction<
    typeof payload,
    { ok: boolean; sessionId: string; session: Record<string, unknown>; openingMessage: string }
  >("startGuidedTutorSession");
  const res = await fn(payload);
  return {
    ok: res.data.ok,
    sessionId: res.data.sessionId,
    session: parseSessionDoc(res.data.sessionId, res.data.session || {}),
    openingMessage: res.data.openingMessage,
  };
}

export async function runTutorSessionTurnCall(payload: {
  sessionId: string;
  action:
    | "chat"
    | "jump_section"
    | "study_subtopic"
    | "summarize_remaining"
    | "remediate_gaps"
    | "wrap_up";
  userMessage?: string;
  sectionId?: string;
  subTopicId?: string;
  missedItems?: MissedExamItem[];
  studentName?: string;
  language?: string;
}): Promise<{
  ok: boolean;
  reply?: string;
  outline?: StudyOutlineSection[];
  activeSectionId?: string | null;
  activeSubTopicId?: string | null;
  recap?: string;
  keyTakeaways?: string[];
  exitQuiz?: ExitQuizQuestion[];
}> {
  const fn = callCloudFunction<
    typeof payload,
    {
      ok: boolean;
      reply?: string;
      outline?: StudyOutlineSection[];
      activeSectionId?: string | null;
      activeSubTopicId?: string | null;
      recap?: string;
      keyTakeaways?: string[];
      exitQuiz?: ExitQuizQuestion[];
    }
  >("runTutorSessionTurn");
  const res = await fn(payload);
  return res.data;
}

export async function generateTutorVisualIllustrationCall(payload: {
  sessionId: string;
  messageId: string;
  conceptKey: string;
  title: string;
  prompt: string;
  subject: string;
  level: string;
}): Promise<{
  ok: boolean;
  imageUrl: string;
  title: string;
  conceptKey: string;
  fromCache: boolean;
  creditsCharged: number;
  remainingCredits?: number | null;
  dailyRemaining?: number | null;
}> {
  const fn = callCloudFunction<
    typeof payload,
    {
      ok: boolean;
      imageUrl: string;
      title: string;
      conceptKey: string;
      fromCache: boolean;
      creditsCharged: number;
      remainingCredits?: number | null;
      dailyRemaining?: number | null;
    }
  >("generateTutorVisualIllustration");
  const res = await fn(payload);
  return res.data;
}

export async function fetchTodayVisualUsage(uid: string): Promise<number> {
  const db = getFirebaseDb();
  const now = new Date();
  const dayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")}`;
  try {
    const snap = await getDoc(doc(db, "users", uid, "visual_usage", dayKey));
    return snap.exists() ? Number(snap.data()?.count || 0) : 0;
  } catch {
    return 0;
  }
}

export async function generateResponseExamQuestionsCall(payload: {
  sessionId: string;
  messageId: string;
  subject: string;
  topic: string;
  level: string;
  conceptTitle?: string;
  responseExcerpt: string;
  language?: string;
  forceRegenerate?: boolean;
}): Promise<{
  ok: boolean;
  cached: boolean;
  pack: ExamQuestionsPack;
}> {
  const fn = callCloudFunction<
    typeof payload,
    { ok: boolean; cached: boolean; pack: ExamQuestionsPack }
  >("generateResponseExamQuestions");
  const res = await fn(payload);
  return res.data;
}

export async function recordExamPracticeOutcome(params: {
  uid: string;
  subject: string;
  topic: string;
  focusLabel: string;
  scorePercent: number;
  passed: boolean;
  directCorrect: number;
  directTotal: number;
  appliedCorrect: number;
  appliedTotal: number;
  missedConcepts: string[];
  gapType: "none" | "conceptual" | "application" | "both";
}): Promise<void> {
  const db = getFirebaseDb();
  const docId = `${params.subject}_${params.focusLabel}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 75);
  await setDoc(
    doc(db, "users", params.uid, "weakness_progress", docId || `gap_${Date.now()}`),
    {
      subject: params.subject,
      topic: params.topic,
      focusLabel: params.focusLabel,
      scorePercent: params.scorePercent,
      passed: params.passed,
      status: params.passed ? "mastered" : "needs_boost",
      gapType: params.gapType,
      directCorrect: params.directCorrect,
      directTotal: params.directTotal,
      appliedCorrect: params.appliedCorrect,
      appliedTotal: params.appliedTotal,
      missedConcepts: params.missedConcepts,
      source: "tutor_exam_questions",
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function saveMissedExamQuestionsToFlashcards(params: {
  uid: string;
  sessionId: string;
  subject: string;
  topicTitle: string;
  questions: ExamPracticeQuestion[];
}): Promise<void> {
  if (params.questions.length === 0) return;
  const db = getFirebaseDb();
  const deckId = `tutor_exam_${params.sessionId}`.replace(/[^a-zA-Z0-9_-]/g, "_");
  const deckRef = doc(db, "users", params.uid, "flashcards", deckId);
  const existingSnap = await getDoc(deckRef).catch(() => null);
  const existingCards =
    existingSnap && existingSnap.exists() && Array.isArray(existingSnap.data()?.cards)
      ? (existingSnap.data().cards as Array<Record<string, unknown>>)
      : [];

  const seenFronts = new Set(existingCards.map((c) => String(c.front || "").trim().toLowerCase()));
  const newCards = params.questions
    .filter((q) => !seenFronts.has(q.question.trim().toLowerCase()))
    .map((q) => ({
      front: `[${q.sourceTag}] ${q.question}`,
      back: `**Correct Answer:** ${q.options[q.correctIndex] || ""}\n\n${q.explanation}${
        q.examinerTrap ? `\n\n**Examiner Trap:** ${q.examinerTrap}` : ""
      }`,
      conceptTag: q.conceptTag,
      intervalDays: 1,
    }));

  await setDoc(
    deckRef,
    {
      syllabusId: `tutor_session_${params.sessionId}`,
      subject: params.subject,
      topicId: params.sessionId,
      topicTitle: `${params.topicTitle} (Exam Traps)`,
      cards: [...existingCards, ...newCards],
      nextReviewAt: new Date().toISOString(),
      source: "exam_questions_popup",
      updatedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function promoteOutlineToSyllabus(params: {
  uid: string;
  session: TutorSessionMeta;
}): Promise<string> {
  const db = getFirebaseDb();
  const sections = params.session.outline || [];
  const topics = (sections.length > 0
    ? sections
    : [{ id: "sec_1", title: params.session.topic, summary: "Core study concepts", completed: false }]
  ).map((sec, idx) => ({
    id: `top_1_${idx + 1}`,
    title: sec.title,
    order: idx + 1,
    weekNumber: idx + 1,
    isHighYield: idx === 0,
    estimatedHours: 2,
    objectives: [sec.summary || `Master ${sec.title}`],
    status: sec.completed ? "mastered" : idx === 0 ? "ready" : "not_started",
    completed: sec.completed,
    masteryScore: sec.completed ? 100 : null,
    mockScore: sec.completed ? 100 : null,
    attemptsCount: 0,
  }));

  const masteredCount = topics.filter((t) => t.completed).length;
  const pct = topics.length > 0 ? Math.round((masteredCount / topics.length) * 100) : 0;

  const docRef = await addDoc(collection(db, "users", params.uid, "syllabuses"), {
    subject: params.session.subject,
    examType: params.session.mode === "upload_note" ? "Uploaded Note Path" : "Guided Study Path",
    term: params.session.topic,
    level: params.session.level,
    overview: params.session.noteSummary || `Converted from AI Tutor session: ${params.session.topic}`,
    estimatedTotalHours: topics.length * 2,
    totalTopics: topics.length,
    masteredTopics: masteredCount,
    overallMasteryPercent: pct,
    strictSequential: false,
    sourceType: "student_custom",
    currentModuleId: "mod_1",
    currentTopicId: topics.find((t) => !t.completed)?.id || topics[0]?.id || "top_1_1",
    modules: [
      {
        id: "mod_1",
        title: params.session.topic,
        order: 1,
        estimatedHours: topics.length * 2,
        topics,
      },
    ],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return docRef.id;
}

export const MAX_STUDY_DOC_BYTES = 5 * 1024 * 1024; // 5 MB

export async function uploadTutorAttachment(
  uid: string,
  sessionId: string,
  file: File
): Promise<string> {
  const storage = getFirebaseStorage();
  const safeName = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
  const storageRef = ref(storage, `users/${uid}/tutor_sessions/${sessionId}/${safeName}`);
  await uploadBytes(storageRef, file);
  return getDownloadURL(storageRef);
}

export async function extractStudyDocumentTextCall(payload: {
  fileUrl?: string;
  storagePath?: string;
  fileName: string;
  fileType?: string;
  mimeType?: string;
  fileSize?: number;
}): Promise<{ ok: boolean; extractedText: string; charCount: number; truncated?: boolean }> {
  const fn = callCloudFunction<
    typeof payload,
    { ok: boolean; extractedText: string; charCount: number; truncated?: boolean }
  >("extractStudyDocumentText");
  const res = await fn(payload);
  return res.data;
}

export async function uploadAndExtractStudyDocument(params: {
  uid: string;
  file: File;
  folderPrefix?: string;
}): Promise<{ fileUrl: string; storagePath: string; extractedText: string; charCount: number }> {
  const { uid, file, folderPrefix = `note_${Date.now()}` } = params;
  if (file.size > MAX_STUDY_DOC_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    throw new Error(
      `File is ${mb} MB. Maximum accepted document size is 5 MB — please compress or split it.`
    );
  }

  const ext = file.name.split(".").pop()?.toLowerCase() || "";
  if (ext === "doc") {
    throw new Error("Legacy .doc format is not supported — please save as .docx or .pdf (max 5 MB).");
  }

  if (ext === "txt" || ext === "md") {
    const txt = (await file.text()).trim();
    if (!txt) throw new Error("This text file is empty.");
    return {
      fileUrl: "",
      storagePath: "",
      extractedText: txt.slice(0, 14000),
      charCount: txt.length,
    };
  }

  const storage = getFirebaseStorage();
  const safeName = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
  const storagePath = `users/${uid}/tutor_sessions/${folderPrefix}/${safeName}`;
  const storageRef = ref(storage, storagePath);
  await uploadBytes(storageRef, file);
  const fileUrl = await getDownloadURL(storageRef);

  const extracted = await extractStudyDocumentTextCall({
    fileUrl,
    storagePath,
    fileName: file.name,
    fileType: ext,
    mimeType: file.type,
    fileSize: file.size,
  });

  return {
    fileUrl,
    storagePath,
    extractedText: extracted.extractedText,
    charCount: extracted.charCount,
  };
}

export async function deleteTutorSession(uid: string, sessionId: string) {
  const db = getFirebaseDb();
  const sessionRef = doc(db, "users", uid, "tutor_sessions", sessionId);
  const msgs = await getDocs(query(collection(sessionRef, "messages"), limit(100)));
  if (!msgs.empty) {
    const batch = writeBatch(db);
    msgs.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
  await deleteDoc(sessionRef);
}
