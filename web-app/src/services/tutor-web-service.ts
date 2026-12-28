"use client";

import { awardMasteryXp } from "@/services/gamification-web-service";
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
export type TutorDiagramMode = "expand_on_view" | "auto_expand" | "off";

export interface VisualPlacementMeta {
  afterBlockIndex: number;
}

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
  diagramMode?: TutorDiagramMode;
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
  attribution?: string | null;
  creditCost: number;
  proDailyLimit?: number;
  visualPlacement?: VisualPlacementMeta | null;
}

export interface SavedVisualImage {
  imageUrl: string;
  title: string;
  conceptKey: string;
  fromCache?: boolean;
  creditsCharged?: number;
  attribution?: string | null;
}

export interface InlineMasteryCheck {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  conceptTag?: string;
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
  suggestedVisuals?: SuggestedVisualMeta[];
  visualImages?: Record<string, SavedVisualImage>;
  visualPlacement?: VisualPlacementMeta;
  visualAttribution?: string;
  masteryCheck?: InlineMasteryCheck;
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
    level: String(data.level || "High School / University"),
    topic: String(data.topic || data.subject || "Study Session"),
    mode: normalizeMode(data.mode, data.source),
    language: String(data.language || "en"),
    diagramMode:
      data.diagramMode === "auto_expand" || data.diagramMode === "off" || data.diagramMode === "expand_on_view"
        ? (data.diagramMode as TutorDiagramMode)
        : undefined,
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
      const parseSuggestedVisual = (
        raw: Record<string, unknown> | undefined
      ): SuggestedVisualMeta | undefined => {
        if (!raw || !raw.title || !raw.prompt) return undefined;
        const rawVp = raw.visualPlacement as Record<string, unknown> | undefined;
        return {
          conceptKey: String(raw.conceptKey || ""),
          title: String(raw.title),
          prompt: String(raw.prompt),
          cached: Boolean(raw.cached),
          cachedImageUrl: raw.cachedImageUrl ? String(raw.cachedImageUrl) : null,
          attribution: raw.attribution ? String(raw.attribution) : null,
          creditCost: Number(raw.creditCost ?? 3),
          proDailyLimit: raw.proDailyLimit ? Number(raw.proDailyLimit) : undefined,
          visualPlacement:
            rawVp && typeof rawVp.afterBlockIndex === "number"
              ? { afterBlockIndex: Number(rawVp.afterBlockIndex) }
              : null,
        };
      };

      const suggestedVisual = parseSuggestedVisual(
        data.suggestedVisual as Record<string, unknown> | undefined
      );
      const rawVisualList = Array.isArray(data.suggestedVisuals)
        ? data.suggestedVisuals
            .map((item) => parseSuggestedVisual(item as Record<string, unknown>))
            .filter((item): item is SuggestedVisualMeta => Boolean(item))
        : [];
      const suggestedVisuals =
        rawVisualList.length > 0 ? rawVisualList : suggestedVisual ? [suggestedVisual] : undefined;

      const rawVisualImages =
        data.visualImages && typeof data.visualImages === "object"
          ? (data.visualImages as Record<string, Record<string, unknown>>)
          : null;
      const visualImages: Record<string, SavedVisualImage> | undefined = rawVisualImages
        ? Object.fromEntries(
            Object.entries(rawVisualImages)
              .filter(([, v]) => v && typeof v === "object" && v.imageUrl)
              .map(([k, v]) => [
                k,
                {
                  imageUrl: String(v.imageUrl),
                  title: String(v.title || ""),
                  conceptKey: String(v.conceptKey || k),
                  fromCache: Boolean(v.fromCache),
                  creditsCharged:
                    typeof v.creditsCharged === "number" ? v.creditsCharged : undefined,
                  attribution: v.attribution ? String(v.attribution) : null,
                },
              ])
          )
        : undefined;

      const rawCheck = data.masteryCheck as Record<string, unknown> | undefined;
      const checkOptions = Array.isArray(rawCheck?.options)
        ? rawCheck.options.map((o) => String(o || "").trim()).filter(Boolean)
        : [];
      const checkCorrect = Number(rawCheck?.correctIndex);
      const masteryCheck: InlineMasteryCheck | undefined =
        rawCheck &&
        rawCheck.question &&
        checkOptions.length >= 2 &&
        Number.isInteger(checkCorrect) &&
        checkCorrect >= 0 &&
        checkCorrect < checkOptions.length
          ? {
              question: String(rawCheck.question),
              options: checkOptions,
              correctIndex: checkCorrect,
              explanation: String(rawCheck.explanation || ""),
              conceptTag: rawCheck.conceptTag ? String(rawCheck.conceptTag) : undefined,
            }
          : undefined;

      const rawPlacement = data.visualPlacement as Record<string, unknown> | undefined;
      const visualPlacement: VisualPlacementMeta | undefined =
        rawPlacement && typeof rawPlacement.afterBlockIndex === "number"
          ? { afterBlockIndex: Number(rawPlacement.afterBlockIndex) }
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
        suggestedVisuals,
        visualImages,
        visualPlacement,
        visualAttribution: data.visualAttribution ? String(data.visualAttribution) : undefined,
        masteryCheck,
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

export async function recordInlineMasteryCheckResult(
  uid: string,
  payload: { subject: string; topic: string; conceptTag?: string; correct: boolean }
): Promise<void> {
  if (!uid) return;
  const concept = (payload.conceptTag || payload.topic || "General").trim();
  const docId = `${payload.subject}_${concept}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 80);
  if (!docId) return;
  try {
    const db = getFirebaseDb();
    const ref = doc(db, "users", uid, "weakness_progress", docId);
    const snap = await getDoc(ref).catch(() => null);
    const prev = snap && snap.exists() ? snap.data() || {} : {};
    const prevScore =
      typeof prev.scorePercent === "number"
        ? prev.scorePercent
        : typeof prev.masteryPercent === "number"
          ? prev.masteryPercent
          : null;
    const sessionScore = payload.correct ? 90 : 35;
    const nextScore =
      prevScore !== null ? Math.round(0.6 * sessionScore + 0.4 * prevScore) : sessionScore;
    const prevSeen = Number(prev.totalQuestionsSeen || prev.attempts || 0);
    const prevCorrect = Number(prev.totalCorrect || 0);
    const newSeen = prevSeen + 1;
    const newCorrect = prevCorrect + (payload.correct ? 1 : 0);
    const isStrength = nextScore >= 75 && newSeen >= 1;

    const prevHistory = Array.isArray(prev.history) ? prev.history : [];
    const nextHistory = [
      ...prevHistory,
      { scorePercent: sessionScore, dateIso: new Date().toISOString(), source: "ai_tutor_inline_check" },
    ].slice(-8);

    await setDoc(
      ref,
      {
        subject: payload.subject,
        topic: concept,
        focusLabel: concept,
        scorePercent: nextScore,
        ewmaAccuracy: nextScore,
        lastSessionPercent: sessionScore,
        lastScorePercent: sessionScore,
        masteryPercent: nextScore,
        totalQuestionsSeen: newSeen,
        totalCorrect: newCorrect,
        attempts: newSeen,
        history: nextHistory,
        classification: isStrength ? "strength" : "weakness",
        status: isStrength ? "mastered" : "needs_boost",
        gapType: isStrength ? "mastered" : "conceptual",
        source: "ai_tutor_inline_check",
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );

    if (payload.correct) {
      awardMasteryXp({
        uid,
        amount: 10,
        source: "inline_check",
        idempotencyKey: `inline_check_${docId}_${Math.floor(Date.now() / 15000)}`,
      }).catch(() => undefined);
    }
  } catch {
    // Non-fatal background sync
  }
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
  diagramMode?: TutorDiagramMode;
  noteText?: string;
  fileName?: string;
  fileUrl?: string;
}): Promise<{
  ok: boolean;
  sessionId: string;
  session: TutorSessionMeta;
  openingMessage: string;
  visualConfig?: { enabled: boolean; creditCost: number; proDailyLimit: number };
}> {
  const fn = callCloudFunction<
    typeof payload,
    {
      ok: boolean;
      sessionId: string;
      session: Record<string, unknown>;
      openingMessage: string;
      visualConfig?: { enabled: boolean; creditCost: number; proDailyLimit: number };
    }
  >("startGuidedTutorSession");
  const res = await fn(payload);
  return {
    ok: res.data.ok,
    sessionId: res.data.sessionId,
    session: parseSessionDoc(res.data.sessionId, res.data.session || {}),
    openingMessage: res.data.openingMessage,
    visualConfig: res.data.visualConfig,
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
  diagramMode?: TutorDiagramMode;
  learningProfile?: {
    learningStyle?: string;
    studyPace?: string;
    dailyStudyMinutes?: number;
    preferredLanguage?: string;
  } | null;
  gapType?: string;
}): Promise<{
  ok: boolean;
  reply?: string;
  outline?: StudyOutlineSection[];
  activeSectionId?: string | null;
  activeSubTopicId?: string | null;
  diagramMode?: TutorDiagramMode;
  suggestedVisual?: SuggestedVisualMeta;
  suggestedVisuals?: SuggestedVisualMeta[];
  visualPlacement?: VisualPlacementMeta;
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
      diagramMode?: TutorDiagramMode;
      suggestedVisual?: SuggestedVisualMeta;
      visualPlacement?: VisualPlacementMeta;
      recap?: string;
      keyTakeaways?: string[];
      exitQuiz?: ExitQuizQuestion[];
    }
  >("runTutorSessionTurn");
  const res = await fn(payload);
  return res.data;
}

export async function generateTutorVisualIllustrationCall(payload: {
  source?: "tutor" | "syllabus";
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
  providerUsed?: string | null;
  attribution?: string | null;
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
      providerUsed?: string | null;
      attribution?: string | null;
      remainingCredits?: number | null;
      dailyRemaining?: number | null;
    }
  >("generateTutorVisualIllustration");
  const res = await fn(payload);
  return res.data;
}

const DIAGRAM_MODE_STORAGE_KEY = "akeko_tutor_diagram_mode_default";

export function loadSavedDiagramModeDefault(): TutorDiagramMode | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(DIAGRAM_MODE_STORAGE_KEY);
    if (raw === "expand_on_view" || raw === "auto_expand" || raw === "off") return raw;
  } catch {
    // ignore storage errors
  }
  return null;
}

export async function saveDiagramModeDefault(
  uid: string | undefined,
  mode: TutorDiagramMode
): Promise<void> {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(DIAGRAM_MODE_STORAGE_KEY, mode);
    } catch {
      // ignore
    }
  }
  if (!uid) return;
  try {
    const db = getFirebaseDb();
    await setDoc(
      doc(db, "users", uid),
      { tutorPreferences: { diagramMode: mode, updatedAt: serverTimestamp() } },
      { merge: true }
    );
  } catch {
    // non-fatal preference persistence
  }
}

export async function updateSessionDiagramMode(
  uid: string,
  sessionId: string,
  diagramMode: TutorDiagramMode
): Promise<void> {
  if (!uid || !sessionId) return;
  try {
    const db = getFirebaseDb();
    await updateDoc(doc(db, "users", uid, "tutor_sessions", sessionId), {
      diagramMode,
      last_updated: serverTimestamp(),
    });
  } catch {
    // non-fatal
  }
}

export async function fetchVisualPricingConfig(): Promise<{
  enabled: boolean;
  creditCost: number;
  proDailyLimit: number;
}> {
  const fallback = { enabled: true, creditCost: 3, proDailyLimit: 8 };
  try {
    const db = getFirebaseDb();
    const [costsSnap, visSnap] = await Promise.all([
      getDoc(doc(db, "app_config", "credit_costs")).catch(() => null),
      getDoc(doc(db, "tutor_ai", "model_config", "items", "visual_engine")).catch(() => null),
    ]);
    const costs = costsSnap?.exists() ? (costsSnap.data() as Record<string, unknown>) : {};
    const vis = visSnap?.exists() ? (visSnap.data() as Record<string, unknown>) : {};
    const rawCost = Number(
      vis.creditCost ?? vis.credit_cost ?? costs.tutor_visual_illustration ?? 3
    );
    const rawLimit = Number(vis.proDailyLimit ?? vis.pro_daily_limit ?? 8);
    return {
      enabled: vis.enabled !== false,
      creditCost: Number.isFinite(rawCost) && rawCost >= 0 ? Math.round(rawCost) : 3,
      proDailyLimit: Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.round(rawLimit) : 8,
    };
  } catch {
    return fallback;
  }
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
  >("extractStudyDocumentText", { timeout: 120000 });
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
      extractedText: txt.slice(0, 80000),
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
