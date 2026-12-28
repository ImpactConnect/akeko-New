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
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { callCloudFunction, getFirebaseDb } from "@/lib/firebase/client";
import type {
  SavedVisualImage,
  SuggestedVisualMeta,
  TutorDiagramMode,
  VisualPlacementMeta,
} from "@/services/tutor-web-service";

export type SyllabusTopicStatus =
  | "locked"
  | "not_started"
  | "ready"
  | "in_progress"
  | "mastered"
  | "needs_review";

export type SyllabusSourceType =
  | "official_template"
  | "school_term"
  | "parent_plan"
  | "sponsor_plan"
  | "student_course"
  | "student_custom";

export interface SyllabusTopicNode {
  id: string;
  title: string;
  order: number;
  weekNumber?: number;
  isHighYield?: boolean;
  highYieldNote?: string | null;
  estimatedHours?: number;
  subtopics?: string[];
  objectives: string[];
  learningSteps?: string[];
  examFocusNotes?: string | null;
  completedStepIndices?: number[];
  completedSubtopics?: string[];
  status: SyllabusTopicStatus;
  completed?: boolean;
  masteryScore?: number | null;
  mockScore?: number | null;
  attemptsCount?: number;
  lastStudiedAt?: string | null;
}

export interface CurriculumCoverageReport {
  coveragePercent: number;
  sourceSignalsTotal?: number;
  sourceSignalsMatched?: number;
  sourceSectionsDetected?: number;
  modulesCreated?: number;
  topicsCreated?: number;
  subtopicsCaptured?: number;
  objectivesCaptured?: number;
  recoveredItemsCount?: number;
  chunksProcessed?: number;
  missingSignals?: Array<{ kind: string; section: string; text: string }>;
}

export interface SyllabusModuleNode {
  id: string;
  title: string;
  order: number;
  estimatedHours?: number;
  topics: SyllabusTopicNode[];
}

export interface StudentSyllabusInstance {
  id: string;
  subject: string;
  examType: string;
  level: string;
  targetLevels?: string[];
  term?: string | null;
  courseCode?: string | null;
  creditUnits?: number | null;
  educationLevel?: string;
  overview: string;
  estimatedTotalHours: number;
  totalTopics: number;
  masteredTopics: number;
  overallMasteryPercent: number;
  strictSequential?: boolean;
  sourceType: SyllabusSourceType;
  templateId?: string | null;
  institutionId?: string | null;
  classId?: string | null;
  assignedByUid?: string | null;
  assignedByName?: string | null;
  assignedByRole?: string | null;
  currentModuleId?: string | null;
  currentTopicId?: string | null;
  modules: SyllabusModuleNode[];
}

export interface CurriculumTemplate {
  id: string;
  subject: string;
  examType: string;
  level: string;
  targetLevels?: string[];
  term?: string | null;
  courseCode?: string | null;
  creditUnits?: number | null;
  educationLevel?: string;
  overview: string;
  estimatedTotalHours: number;
  totalTopics: number;
  scope: "official" | "institution" | "parent" | "sponsor" | "custom";
  institutionId?: string | null;
  createdByUid?: string | null;
  createdByName?: string;
  strictSequential?: boolean;
  modules: SyllabusModuleNode[];
}

export interface MasteryQuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  conceptTag: string;
  source: "past_question" | "ai";
  examBadge?: string;
}

export interface InlineMasteryCheck {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  conceptTag?: string;
}

export interface SyllabusChatTurn {
  id: string;
  sender: "user" | "assistant";
  content: string;
  voiceUrl?: string;
  masteryCheck?: InlineMasteryCheck | null;
  suggestedVisual?: SuggestedVisualMeta | null;
  suggestedVisuals?: SuggestedVisualMeta[] | null;
  visualImages?: Record<string, SavedVisualImage> | null;
  visualPlacement?: VisualPlacementMeta | null;
  imageUrl?: string | null;
  visualTitle?: string | null;
  visualAttribution?: string | null;
  visualFromCache?: boolean;
  stepIndex?: number | null;
  focusedSubtopic?: string | null;
}

function normalizeTopic(raw: Record<string, unknown>, idx: number): SyllabusTopicNode {
  const completed = Boolean(raw.completed) || raw.status === "mastered";
  const rawStatus = String(raw.status || (completed ? "mastered" : "not_started")) as SyllabusTopicStatus;
  return {
    id: String(raw.id || `top_${idx + 1}`),
    title: String(raw.title || `Topic ${idx + 1}`),
    order: Number(raw.order || idx + 1),
    weekNumber: raw.weekNumber ? Number(raw.weekNumber) : undefined,
    isHighYield: Boolean(raw.isHighYield),
    highYieldNote: raw.highYieldNote ? String(raw.highYieldNote) : null,
    estimatedHours: Number(raw.estimatedHours || 2),
    subtopics: Array.isArray(raw.subtopics)
      ? raw.subtopics.map((s) => String(s)).filter(Boolean)
      : undefined,
    objectives: Array.isArray(raw.objectives)
      ? raw.objectives.map((o) => String(o))
      : ["Understand core concepts and solve standard exam questions"],
    learningSteps: Array.isArray(raw.learningSteps)
      ? raw.learningSteps.map((s) => String(s)).filter(Boolean)
      : undefined,
    examFocusNotes: raw.examFocusNotes ? String(raw.examFocusNotes) : null,
    completedStepIndices: Array.isArray(raw.completedStepIndices)
      ? raw.completedStepIndices
          .map((n) => Number(n))
          .filter((n) => Number.isInteger(n) && n >= 0)
      : [],
    completedSubtopics: Array.isArray(raw.completedSubtopics)
      ? raw.completedSubtopics.map((s) => String(s)).filter(Boolean)
      : [],
    status: completed ? "mastered" : rawStatus,
    completed,
    masteryScore:
      typeof raw.masteryScore === "number"
        ? raw.masteryScore
        : typeof raw.mockScore === "number"
          ? raw.mockScore
          : null,
    mockScore: typeof raw.mockScore === "number" ? raw.mockScore : null,
    attemptsCount: Number(raw.attemptsCount || 0),
    lastStudiedAt: raw.lastStudiedAt ? String(raw.lastStudiedAt) : null,
  };
}

function normalizeModules(rawModules: unknown): SyllabusModuleNode[] {
  if (!Array.isArray(rawModules)) return [];
  const seenModIds = new Set<string>();
  const seenTopIds = new Set<string>();

  return rawModules.map((mod, mIdx) => {
    const m = (mod || {}) as Record<string, unknown>;
    const modOrder = mIdx + 1;
    let modId = String(m.id || `mod_${modOrder}`).trim() || `mod_${modOrder}`;
    if (seenModIds.has(modId)) {
      modId = `mod_${modOrder}`;
      while (seenModIds.has(modId)) {
        modId = `${modId}_${mIdx + 1}`;
      }
    }
    seenModIds.add(modId);

    const topics = Array.isArray(m.topics)
      ? m.topics.map((t, tIdx) => {
          const normalized = normalizeTopic((t || {}) as Record<string, unknown>, tIdx);
          let topId = normalized.id.trim() || `top_${modOrder}_${tIdx + 1}`;
          if (seenTopIds.has(topId)) {
            topId = `top_${modOrder}_${tIdx + 1}`;
            while (seenTopIds.has(topId)) {
              topId = `${topId}_${tIdx + 1}`;
            }
          }
          seenTopIds.add(topId);
          return {
            ...normalized,
            id: topId,
            order: tIdx + 1,
          };
        })
      : [];

    return {
      id: modId,
      title: String(m.title || `Module ${modOrder}`),
      order: modOrder,
      estimatedHours: Number(m.estimatedHours || topics.length * 2),
      topics,
    };
  });
}

function computeProgressMetrics(modules: SyllabusModuleNode[]) {
  let totalTopics = 0;
  let masteredTopics = 0;
  let firstUnmasteredModuleId: string | null = null;
  let firstUnmasteredTopicId: string | null = null;
  let firstModuleId: string | null = null;
  let firstTopicId: string | null = null;

  for (const mod of modules) {
    for (const topic of mod.topics) {
      totalTopics += 1;
      if (!firstTopicId) {
        firstModuleId = mod.id;
        firstTopicId = topic.id;
      }
      if (topic.status === "mastered" || topic.completed) {
        masteredTopics += 1;
      } else if (!firstUnmasteredTopicId) {
        firstUnmasteredModuleId = mod.id;
        firstUnmasteredTopicId = topic.id;
      }
    }
  }

  const overallMasteryPercent =
    totalTopics > 0 ? Math.round((masteredTopics / totalTopics) * 100) : 0;

  return {
    totalTopics,
    masteredTopics,
    overallMasteryPercent,
    recommendedModuleId: firstUnmasteredModuleId || firstModuleId,
    recommendedTopicId: firstUnmasteredTopicId || firstTopicId,
  };
}

export async function fetchStudentSyllabuses(uid: string): Promise<StudentSyllabusInstance[]> {
  const db = getFirebaseDb();
  const snap = await getDocs(
    query(collection(db, "users", uid, "syllabuses"), limit(40))
  );

  return snap.docs.map((docSnap) => {
    const d = docSnap.data();
    const modules = normalizeModules(d.modules);
    const metrics = computeProgressMetrics(modules);
    return {
      id: docSnap.id,
      subject: String(d.subject || "General Subject"),
      examType: String(d.examType || "Term Curriculum"),
      level: String(d.level || "Secondary"),
      targetLevels: Array.isArray(d.targetLevels)
        ? d.targetLevels.map((l: unknown) => String(l)).filter(Boolean)
        : undefined,
      term: d.term ? String(d.term) : null,
      courseCode: d.courseCode ? String(d.courseCode) : null,
      creditUnits: d.creditUnits ? Number(d.creditUnits) : null,
      educationLevel: d.educationLevel ? String(d.educationLevel) : "Secondary",
      overview: String(d.overview || ""),
      estimatedTotalHours: Number(d.estimatedTotalHours || 20),
      totalTopics: metrics.totalTopics,
      masteredTopics: metrics.masteredTopics,
      overallMasteryPercent: metrics.overallMasteryPercent,
      strictSequential: Boolean(d.strictSequential),
      sourceType: (d.sourceType as SyllabusSourceType) || "student_custom",
      templateId: d.templateId ? String(d.templateId) : null,
      institutionId: d.institutionId ? String(d.institutionId) : null,
      classId: d.classId ? String(d.classId) : null,
      assignedByUid: d.assignedByUid ? String(d.assignedByUid) : null,
      assignedByName: d.assignedByName ? String(d.assignedByName) : null,
      assignedByRole: d.assignedByRole ? String(d.assignedByRole) : null,
      currentModuleId: d.currentModuleId ? String(d.currentModuleId) : metrics.recommendedModuleId,
      currentTopicId: d.currentTopicId ? String(d.currentTopicId) : metrics.recommendedTopicId,
      modules,
    };
  });
}

export async function fetchCurriculumTemplates(
  institutionId?: string | null
): Promise<CurriculumTemplate[]> {
  const db = getFirebaseDb();
  const results: CurriculumTemplate[] = [];

  try {
    const officialSnap = await getDocs(
      query(
        collection(db, "curriculum_templates"),
        where("scope", "==", "official"),
        limit(30)
      )
    );
    officialSnap.forEach((docSnap) => {
      const d = docSnap.data();
      const modules = normalizeModules(d.modules);
      const metrics = computeProgressMetrics(modules);
      results.push({
        id: docSnap.id,
        subject: String(d.subject || "Subject"),
        examType: String(d.examType || "Official Syllabus"),
        level: String(d.level || "Secondary"),
        targetLevels: Array.isArray(d.targetLevels)
          ? d.targetLevels.map((l: unknown) => String(l)).filter(Boolean)
          : undefined,
        term: d.term ? String(d.term) : null,
        courseCode: d.courseCode ? String(d.courseCode) : null,
        creditUnits: d.creditUnits ? Number(d.creditUnits) : null,
        educationLevel: d.educationLevel ? String(d.educationLevel) : "Secondary",
        overview: String(d.overview || ""),
        estimatedTotalHours: Number(d.estimatedTotalHours || 24),
        totalTopics: metrics.totalTopics,
        scope: "official",
        createdByName: d.createdByName ? String(d.createdByName) : "Akeko Official",
        strictSequential: Boolean(d.strictSequential),
        modules,
      });
    });
  } catch {
    // Empty or rules pending
  }

  if (institutionId) {
    try {
      const schoolSnap = await getDocs(
        query(
          collection(db, "curriculum_templates"),
          where("institutionId", "==", institutionId),
          limit(30)
        )
      );
      schoolSnap.forEach((docSnap) => {
        if (results.some((r) => r.id === docSnap.id)) return;
        const d = docSnap.data();
        const modules = normalizeModules(d.modules);
        const metrics = computeProgressMetrics(modules);
        results.push({
          id: docSnap.id,
          subject: String(d.subject || "Subject"),
          examType: String(d.examType || "School Term"),
          level: String(d.level || "Secondary"),
          targetLevels: Array.isArray(d.targetLevels)
            ? d.targetLevels.map((l: unknown) => String(l)).filter(Boolean)
            : undefined,
          term: d.term ? String(d.term) : null,
          courseCode: d.courseCode ? String(d.courseCode) : null,
          creditUnits: d.creditUnits ? Number(d.creditUnits) : null,
          educationLevel: d.educationLevel ? String(d.educationLevel) : "Secondary",
          overview: String(d.overview || ""),
          estimatedTotalHours: Number(d.estimatedTotalHours || 20),
          totalTopics: metrics.totalTopics,
          scope: "institution",
          institutionId,
          createdByName: d.createdByName ? String(d.createdByName) : "School Curriculum",
          strictSequential: Boolean(d.strictSequential),
          modules,
        });
      });
    } catch {
      // No institution templates yet
    }
  }

  return results;
}

export async function parseSchemeOfWorkCall(payload: {
  subject?: string;
  examType: string;
  level: string;
  targetLevels?: string[];
  term?: string;
  educationLevel?: string;
  schemeText?: string;
  weeklyHours?: number;
  strictSequential?: boolean;
  saveToStudent?: boolean;
  saveAsTemplate?: boolean;
  institutionId?: string;
  courseCode?: string;
  creditUnits?: number;
}): Promise<{
  ok: boolean;
  syllabusId: string | null;
  templateId: string | null;
  coverageReport?: CurriculumCoverageReport;
  syllabus: StudentSyllabusInstance;
}> {
  const fn = callCloudFunction<
    typeof payload,
    {
      ok: boolean;
      syllabusId: string | null;
      templateId: string | null;
      coverageReport?: CurriculumCoverageReport;
      syllabus: StudentSyllabusInstance;
    }
  >("parseSchemeOfWork", { timeout: 300000 });
  const res = await fn(payload);
  return res.data;
}

export async function refineCurriculumTopicCall(payload: {
  action: "expand_topic" | "split_topic";
  subject: string;
  level: string;
  examType: string;
  term?: string;
  moduleTitle: string;
  topic: SyllabusTopicNode;
}): Promise<{ ok: boolean; topics: SyllabusTopicNode[] }> {
  const fn = callCloudFunction<
    typeof payload,
    { ok: boolean; topics: SyllabusTopicNode[] }
  >("parseSchemeOfWork", { timeout: 120000 });
  const res = await fn(payload);
  return res.data;
}

export async function syncTemplateEditsCall(
  templateId: string
): Promise<{ ok: boolean; syncedCount: number }> {
  const fn = callCloudFunction<{ templateId: string }, { ok: boolean; syncedCount: number }>(
    "syncTemplateEditsToStudents"
  );
  const res = await fn({ templateId });
  return res.data;
}

/**
 * Converts uncompleted topics of a structured curriculum into dated Study Planner tasks
 * inside `users/{uid}/study_tasks` starting from `startDate`.
 */
export async function syncSyllabusToStudyPlanner(
  uid: string,
  syllabus: StudentSyllabusInstance,
  startDate = new Date()
): Promise<number> {
  const db = getFirebaseDb();
  const pendingTopics: Array<{ modTitle: string; topic: SyllabusTopicNode }> = [];
  for (const mod of syllabus.modules || []) {
    for (const top of mod.topics || []) {
      if (top.status !== "mastered") {
        pendingTopics.push({ modTitle: mod.title, topic: top });
      }
    }
  }
  if (pendingTopics.length === 0) return 0;

  const baseMs = startDate.getTime();
  const dayMs = 24 * 60 * 60 * 1000;
  let created = 0;

  // Firestore writeBatch limit is 500; cap at 60 tasks per sync
  const batch = writeBatch(db);
  for (let i = 0; i < Math.min(pendingTopics.length, 60); i++) {
    const { modTitle, topic } = pendingTopics[i];
    const weekOffset =
      typeof topic.weekNumber === "number" && topic.weekNumber >= 1
        ? (topic.weekNumber - 1) * 7
        : Math.floor(i / 2) * 7 + (i % 2) * 3;
    const dueDate = new Date(baseMs + weekOffset * dayMs);
    const taskDocId = `syl_${syllabus.id}_${topic.id}`.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 100);
    const ref = doc(db, "users", uid, "study_tasks", taskDocId);
    batch.set(
      ref,
      {
        title: `${syllabus.subject}: ${topic.title}`,
        subject: syllabus.subject,
        moduleTitle: modTitle,
        syllabusId: syllabus.id,
        topicId: topic.id,
        weekNumber: topic.weekNumber || null,
        isHighYield: Boolean(topic.isHighYield),
        subtopics: topic.subtopics || [],
        objectives: topic.objectives || [],
        learningSteps: topic.learningSteps || [],
        examFocusNotes: topic.examFocusNotes || null,
        actionUrl: `/tutor?tab=syllabus&syllabusId=${encodeURIComponent(syllabus.id)}&topicId=${encodeURIComponent(topic.id)}`,
        estimatedMins: Math.max(30, Math.round((topic.estimatedHours || 1.5) * 60)),
        completed: false,
        source: "curriculum_sync",
        dueDate: dueDate.toISOString().slice(0, 10),
        updatedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      },
      { merge: true }
    );
    created += 1;
  }

  await batch.commit();
  return created;
}

export async function assignCurriculumCall(payload: {
  templateId?: string;
  inlineSyllabus?: Record<string, unknown>;
  targetType: "self" | "child" | "student" | "class" | "sponsor_cohort" | "sponsor_student";
  targetUid?: string;
  institutionId?: string;
  classId?: string;
  strictSequential?: boolean;
  term?: string;
}): Promise<{ ok: boolean; assignedCount: number; syllabusIds: string[]; message?: string }> {
  const fn = callCloudFunction<
    typeof payload,
    { ok: boolean; assignedCount: number; syllabusIds: string[]; message?: string }
  >("assignCurriculumToStudents");
  const res = await fn(payload);
  return res.data;
}

export async function fetchUserCreatedCurriculumTemplates(params: {
  creatorUid?: string | null;
  institutionId?: string | null;
}): Promise<CurriculumTemplate[]> {
  const db = getFirebaseDb();
  const map = new Map<string, CurriculumTemplate>();

  const parseDoc = (docSnap: { id: string; data: () => Record<string, unknown> }) => {
    const d = docSnap.data();
    const modules = normalizeModules(d.modules);
    const metrics = computeProgressMetrics(modules);
    const rawScope = String(d.scope || "custom");
    const scope: CurriculumTemplate["scope"] =
      rawScope === "official" ||
      rawScope === "institution" ||
      rawScope === "parent" ||
      rawScope === "sponsor"
        ? rawScope
        : "custom";
    map.set(docSnap.id, {
      id: docSnap.id,
      subject: String(d.subject || "Subject"),
      examType: String(d.examType || "Curriculum"),
      level: String(d.level || "Secondary"),
      targetLevels: Array.isArray(d.targetLevels)
        ? d.targetLevels.map((l: unknown) => String(l)).filter(Boolean)
        : undefined,
      term: d.term ? String(d.term) : null,
      courseCode: d.courseCode ? String(d.courseCode) : null,
      creditUnits: d.creditUnits ? Number(d.creditUnits) : null,
      educationLevel: d.educationLevel ? String(d.educationLevel) : "Secondary",
      overview: String(d.overview || ""),
      estimatedTotalHours: Number(d.estimatedTotalHours || 20),
      totalTopics: metrics.totalTopics,
      scope,
      institutionId: d.institutionId ? String(d.institutionId) : null,
      createdByUid: d.createdByUid ? String(d.createdByUid) : null,
      createdByName: d.createdByName ? String(d.createdByName) : "Curriculum",
      strictSequential: Boolean(d.strictSequential),
      modules,
    });
  };

  if (params.institutionId) {
    try {
      const snap = await getDocs(
        query(
          collection(db, "curriculum_templates"),
          where("institutionId", "==", params.institutionId),
          limit(60)
        )
      );
      snap.forEach((d) => parseDoc({ id: d.id, data: () => d.data() as Record<string, unknown> }));
    } catch {
      // ignore
    }
  }

  if (params.creatorUid) {
    try {
      const snap = await getDocs(
        query(
          collection(db, "curriculum_templates"),
          where("createdByUid", "==", params.creatorUid),
          limit(60)
        )
      );
      snap.forEach((d) => parseDoc({ id: d.id, data: () => d.data() as Record<string, unknown> }));
    } catch {
      // ignore
    }
  }

  return Array.from(map.values());
}

export async function saveCurriculumTemplateDoc(params: {
  templateId?: string | null;
  subject: string;
  examType: string;
  level: string;
  targetLevels?: string[];
  term?: string | null;
  overview: string;
  educationLevel?: string;
  strictSequential?: boolean;
  scope: "institution" | "parent" | "sponsor" | "custom";
  institutionId?: string | null;
  createdByUid: string;
  createdByName: string;
  modules: SyllabusModuleNode[];
}): Promise<string> {
  const db = getFirebaseDb();
  const metrics = computeProgressMetrics(params.modules);
  const payload = {
    subject: params.subject.trim(),
    examType: params.examType.trim() || "Curriculum",
    level: params.level.trim() || "Secondary",
    ...(params.targetLevels && params.targetLevels.length > 0
      ? { targetLevels: params.targetLevels }
      : {}),
    term: params.term?.trim() || null,
    overview: params.overview.trim(),
    educationLevel: params.educationLevel || "Secondary",
    strictSequential: Boolean(params.strictSequential),
    scope: params.scope,
    institutionId: params.institutionId || null,
    createdByUid: params.createdByUid,
    createdByName: params.createdByName,
    totalTopics: metrics.totalTopics,
    estimatedTotalHours: Math.max(4, metrics.totalTopics * 2),
    modules: params.modules,
    published: true,
    updatedAt: serverTimestamp(),
  };

  if (params.templateId) {
    await setDoc(doc(db, "curriculum_templates", params.templateId), payload, { merge: true });
    return params.templateId;
  }

  const ref = await addDoc(collection(db, "curriculum_templates"), {
    ...payload,
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

export async function deleteCurriculumTemplateDoc(templateId: string): Promise<void> {
  const db = getFirebaseDb();
  await deleteDoc(doc(db, "curriculum_templates", templateId));
}

export async function updateStudentSyllabusDoc(
  studentUid: string,
  syllabusId: string,
  patch: {
    subject?: string;
    term?: string | null;
    level?: string;
    overview?: string;
    strictSequential?: boolean;
    modules?: SyllabusModuleNode[];
  }
): Promise<void> {
  const db = getFirebaseDb();
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.subject !== undefined) payload.subject = patch.subject;
  if (patch.term !== undefined) payload.term = patch.term;
  if (patch.level !== undefined) payload.level = patch.level;
  if (patch.overview !== undefined) payload.overview = patch.overview;
  if (patch.strictSequential !== undefined) payload.strictSequential = patch.strictSequential;
  if (patch.modules !== undefined) {
    const metrics = computeProgressMetrics(patch.modules);
    payload.modules = patch.modules;
    payload.totalTopics = metrics.totalTopics;
    payload.masteredTopics = metrics.masteredTopics;
    payload.overallMasteryPercent = metrics.overallMasteryPercent;
  }
  await updateDoc(doc(db, "users", studentUid, "syllabuses", syllabusId), payload);
}

export async function runSyllabusTutorTurn(payload: {
  subject: string;
  examType: string;
  level: string;
  moduleTitle: string;
  topicTitle: string;
  subtopics?: string[];
  objectives: string[];
  learningSteps?: string[];
  examFocusNotes?: string | null;
  activeStepIndex?: number | null;
  focusedSubtopic?: string | null;
  coveredSubtopics?: string[];
  previousTopicTitle?: string | null;
  nextTopicTitle?: string | null;
  topicPosition?: { index: number; total: number; weekNumber?: number };
  gapType?: string | null;
  learningProfile?: {
    learningStyle?: string;
    studyPace?: string;
    dailyStudyMinutes?: number;
  } | null;
  language: string;
  diagramMode?: TutorDiagramMode;
  action: "teach" | "teach_step" | "teach_subtopic" | "reply" | "remediate" | "prerequisite_rescue";
  history: Array<{ sender: "user" | "assistant"; content: string }>;
  userMessage?: string;
  missedConcepts?: string[];
}): Promise<{
  ok: boolean;
  reply: string;
  diagramMode?: TutorDiagramMode;
  masteryCheck?: InlineMasteryCheck | null;
  suggestedVisual?: SuggestedVisualMeta | null;
  suggestedVisuals?: SuggestedVisualMeta[] | null;
  visualPlacement?: VisualPlacementMeta | null;
  provider?: string;
  model?: string;
}> {
  const fn = callCloudFunction<
    typeof payload,
    {
      ok: boolean;
      reply: string;
      diagramMode?: TutorDiagramMode;
      masteryCheck?: InlineMasteryCheck | null;
      suggestedVisual?: SuggestedVisualMeta | null;
      suggestedVisuals?: SuggestedVisualMeta[] | null;
      visualPlacement?: VisualPlacementMeta | null;
      provider?: string;
      model?: string;
    }
  >("syllabusTopicTutor");
  const res = await fn(payload);
  return res.data;
}

export async function saveTopicActionPlanProgress(params: {
  uid: string;
  syllabus: StudentSyllabusInstance;
  moduleId: string;
  topicId: string;
  markStepIndex?: number | null;
  markSubtopic?: string | null;
  markAllSteps?: boolean;
}): Promise<StudentSyllabusInstance> {
  const { uid, syllabus, moduleId, topicId, markStepIndex, markSubtopic, markAllSteps } = params;
  const nowIso = new Date().toISOString();

  const updatedModules: SyllabusModuleNode[] = syllabus.modules.map((mod) => ({
    ...mod,
    topics: mod.topics.map((top) => {
      if (mod.id !== moduleId || top.id !== topicId) return top;
      const stepSet = new Set<number>(top.completedStepIndices || []);
      if (typeof markStepIndex === "number" && markStepIndex >= 0) {
        stepSet.add(markStepIndex);
      }
      if (markAllSteps && Array.isArray(top.learningSteps)) {
        top.learningSteps.forEach((_, idx) => stepSet.add(idx));
      }
      const subSet = new Set<string>(top.completedSubtopics || []);
      if (markSubtopic && markSubtopic.trim()) {
        subSet.add(markSubtopic.trim());
      }
      const nextStatus: SyllabusTopicStatus =
        top.status === "mastered" || top.completed ? "mastered" : "in_progress";
      return {
        ...top,
        completedStepIndices: Array.from(stepSet).sort((a, b) => a - b),
        completedSubtopics: Array.from(subSet),
        status: nextStatus,
        lastStudiedAt: nowIso,
      };
    }),
  }));

  const db = getFirebaseDb();
  await updateDoc(doc(db, "users", uid, "syllabuses", syllabus.id), {
    modules: updatedModules,
    currentModuleId: moduleId,
    currentTopicId: topicId,
    updatedAt: serverTimestamp(),
  });

  if (typeof markStepIndex === "number" && markStepIndex >= 0) {
    awardMasteryXp({
      uid,
      amount: 15,
      source: "syllabus_step",
      idempotencyKey: `syllabus_step_${syllabus.id}_${moduleId}_${topicId}_${markStepIndex}`,
    }).catch(() => undefined);
  }

  return {
    ...syllabus,
    modules: updatedModules,
    currentModuleId: moduleId,
    currentTopicId: topicId,
  };
}

export async function fetchTopicMasteryQuiz(payload: {
  examType: string;
  subject: string;
  level: string;
  moduleTitle: string;
  topicTitle: string;
  subtopics?: string[];
  objectives: string[];
  count?: number;
}): Promise<{
  ok: boolean;
  passMarkPercentage: number;
  realPastQuestionCount: number;
  questions: MasteryQuizQuestion[];
}> {
  const fn = callCloudFunction<
    typeof payload,
    {
      ok: boolean;
      passMarkPercentage: number;
      realPastQuestionCount: number;
      questions: MasteryQuizQuestion[];
    }
  >("generateTopicMasteryQuiz");
  const res = await fn(payload);
  return res.data;
}

export async function updateActiveSyllabusPointer(
  uid: string,
  syllabusId: string,
  moduleId: string,
  topicId: string
): Promise<void> {
  const db = getFirebaseDb();
  await updateDoc(doc(db, "users", uid, "syllabuses", syllabusId), {
    currentModuleId: moduleId,
    currentTopicId: topicId,
    updatedAt: serverTimestamp(),
  });
}

export async function recordTopicMasteryResult(params: {
  uid: string;
  syllabus: StudentSyllabusInstance;
  moduleId: string;
  topicId: string;
  scorePercent: number;
  passMarkPercentage: number;
}): Promise<{
  updatedSyllabus: StudentSyllabusInstance;
  passed: boolean;
  nextModuleId: string | null;
  nextTopicId: string | null;
}> {
  const { uid, syllabus, moduleId, topicId, scorePercent, passMarkPercentage } = params;
  const passed = scorePercent >= passMarkPercentage;
  const nowIso = new Date().toISOString();

  // Flatten topic order to easily locate the next sequential topic
  const flatOrder: Array<{ modId: string; topId: string }> = [];
  for (const mod of syllabus.modules) {
    for (const top of mod.topics) {
      flatOrder.push({ modId: mod.id, topId: top.id });
    }
  }
  const currentIdx = flatOrder.findIndex((p) => p.modId === moduleId && p.topId === topicId);
  const nextPointer = currentIdx >= 0 && currentIdx + 1 < flatOrder.length ? flatOrder[currentIdx + 1] : null;

  const updatedModules: SyllabusModuleNode[] = syllabus.modules.map((mod) => ({
    ...mod,
    topics: mod.topics.map((top) => {
      if (mod.id === moduleId && top.id === topicId) {
        const bestScore = Math.max(scorePercent, top.masteryScore ?? 0);
        const alreadyMastered = top.status === "mastered" || top.completed;
        const nowMastered = passed || alreadyMastered;
        return {
          ...top,
          status: nowMastered ? "mastered" : "needs_review",
          completed: nowMastered,
          masteryScore: bestScore,
          mockScore: bestScore,
          attemptsCount: (top.attemptsCount || 0) + 1,
          lastStudiedAt: nowIso,
        };
      }
      // Unlock the next sequential topic if passed
      if (passed && nextPointer && mod.id === nextPointer.modId && top.id === nextPointer.topId && top.status === "locked") {
        return {
          ...top,
          status: "ready",
        };
      }
      return top;
    }),
  }));

  const metrics = computeProgressMetrics(updatedModules);
  const newCurrentModuleId = passed && nextPointer ? nextPointer.modId : moduleId;
  const newCurrentTopicId = passed && nextPointer ? nextPointer.topId : topicId;

  const db = getFirebaseDb();
  await updateDoc(doc(db, "users", uid, "syllabuses", syllabus.id), {
    modules: updatedModules,
    totalTopics: metrics.totalTopics,
    masteredTopics: metrics.masteredTopics,
    overallMasteryPercent: metrics.overallMasteryPercent,
    currentModuleId: newCurrentModuleId,
    currentTopicId: newCurrentTopicId,
    updatedAt: serverTimestamp(),
  });

  if (passed) {
    awardMasteryXp({
      uid,
      amount: scorePercent >= 90 ? 60 : 40,
      source: "syllabus_quiz",
      idempotencyKey: `syllabus_quiz_${syllabus.id}_${moduleId}_${topicId}`,
    }).catch(() => undefined);
  }

  // Sync Syllabus Mastery Quiz outcome directly into users/{uid}/weakness_progress
  const topicTitleForSync =
    syllabus.modules
      .find((m) => m.id === moduleId)
      ?.topics.find((t) => t.id === topicId)?.title || "Syllabus Topic";
  try {
    const slug = `${syllabus.subject}_${topicTitleForSync}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "")
      .slice(0, 80);
    if (slug) {
      const wpRef = doc(db, "users", uid, "weakness_progress", slug);
      const wpSnap = await getDoc(wpRef).catch(() => null);
      const prev = wpSnap && wpSnap.exists() ? wpSnap.data() || {} : {};
      const prevScore = typeof prev.scorePercent === "number" ? prev.scorePercent : null;
      const ewma =
        prevScore !== null ? Math.round(0.65 * scorePercent + 0.35 * prevScore) : scorePercent;
      const isStrength = ewma >= 75 || (passed && scorePercent >= 75);
      const prevHistory = Array.isArray(prev.history) ? prev.history : [];
      const nextHistory = [
        ...prevHistory,
        { scorePercent, dateIso: new Date().toISOString(), source: "syllabus_mastery_quiz" },
      ].slice(-8);
      await setDoc(
        wpRef,
        {
          subject: syllabus.subject,
          topic: topicTitleForSync,
          focusLabel: topicTitleForSync,
          scorePercent: ewma,
          ewmaAccuracy: ewma,
          lastSessionPercent: scorePercent,
          totalQuestionsSeen: Number(prev.totalQuestionsSeen || 0) + 5,
          totalCorrect: Number(prev.totalCorrect || 0) + Math.round((scorePercent / 100) * 5),
          attempts: Number(prev.attempts || 0) + 1,
          history: nextHistory,
          classification: isStrength ? "strength" : "weakness",
          status: isStrength ? "mastered" : "needs_boost",
          gapType: isStrength ? "mastered" : "conceptual",
          source: "syllabus_mastery_quiz",
          syllabusId: syllabus.id,
          topicId,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  } catch {
    // Non-blocking sync
  }

  // Also record a completed study task so the student's Heatmap & Weekly Digest reflect syllabus mastery
  if (passed) {
    const topicTitle = topicTitleForSync;
    try {
      await Promise.all([
        addDoc(collection(db, "users", uid, "study_tasks"), {
          title: `Mastered: ${topicTitle} (${syllabus.subject})`,
          subject: syllabus.subject,
          completed: true,
          source: "syllabus_tutor",
          syllabusId: syllabus.id,
          scorePercent,
          completedAt: serverTimestamp(),
          createdAt: serverTimestamp(),
        }),
        // Mirror to root `study_tasks` so Dashboard 14-wk Heatmap & Parent/School Analytics stay 100% synced!
        addDoc(collection(db, "study_tasks"), {
          userId: uid,
          title: `Mastered: ${topicTitle} (${syllabus.subject})`,
          subject: syllabus.subject,
          taskType: "topicStudy",
          status: "completed",
          duration: 25,
          durationMinutes: 25,
          score: scorePercent,
          source: "syllabus_tutor",
          syllabusId: syllabus.id,
          completedAt: serverTimestamp(),
          createdAt: serverTimestamp(),
        }),
      ]);
    } catch {
      // Non-blocking activity log
    }
  }

  return {
    updatedSyllabus: {
      ...syllabus,
      modules: updatedModules,
      totalTopics: metrics.totalTopics,
      masteredTopics: metrics.masteredTopics,
      overallMasteryPercent: metrics.overallMasteryPercent,
      currentModuleId: newCurrentModuleId,
      currentTopicId: newCurrentTopicId,
    },
    passed,
    nextModuleId: nextPointer?.modId || null,
    nextTopicId: nextPointer?.topId || null,
  };
}

export async function deleteStudentSyllabus(uid: string, syllabusId: string): Promise<void> {
  const db = getFirebaseDb();
  await deleteDoc(doc(db, "users", uid, "syllabuses", syllabusId));
}

export async function deleteCurriculumTemplate(templateId: string): Promise<void> {
  const db = getFirebaseDb();
  await deleteDoc(doc(db, "curriculum_templates", templateId));
}

export interface StudentPacingRow {
  studentUid: string;
  studentName: string;
  classId: string;
  className: string;
  syllabusesCount: number;
  avgMasteryPercent: number;
  totalTopicsMastered: number;
  totalTopicsAssigned: number;
  needsReviewTopics: Array<{ subject: string; topicTitle: string; score: number | null }>;
  activeTopicLabel: string;
  syllabuses: StudentSyllabusInstance[];
}

export interface SubjectPacingSummary {
  key: string;
  subject: string;
  term: string;
  studentsAssigned: number;
  avgMasteryPercent: number;
  studentsBehindCount: number;
  topBottleneckTopic: string | null;
}

export interface CohortPacingReport {
  studentRows: StudentPacingRow[];
  subjectSummaries: SubjectPacingSummary[];
  overallAvgMastery: number | null;
  totalAssignedSyllabuses: number;
  studentsWithSyllabuses: number;
}

export function getActiveTopicTitle(syl: StudentSyllabusInstance): string {
  for (const mod of syl.modules) {
    for (const top of mod.topics) {
      if (top.id === syl.currentTopicId) return top.title;
    }
  }
  const firstUnmastered = syl.modules
    .flatMap((m) => m.topics)
    .find((t) => t.status !== "mastered" && !t.completed);
  return firstUnmastered?.title || syl.modules[0]?.topics[0]?.title || "Getting Started";
}

export function getNeedsReviewTopics(
  syllabuses: StudentSyllabusInstance[]
): Array<{ subject: string; topicTitle: string; score: number | null }> {
  const out: Array<{ subject: string; topicTitle: string; score: number | null }> = [];
  for (const syl of syllabuses) {
    for (const mod of syl.modules) {
      for (const top of mod.topics) {
        if (top.status === "needs_review") {
          out.push({
            subject: syl.subject,
            topicTitle: top.title,
            score: top.masteryScore ?? null,
          });
        }
      }
    }
  }
  return out;
}

export async function fetchCohortSyllabusPacing(
  students: Array<{ uid: string; fullName: string; classId: string; className: string }>
): Promise<CohortPacingReport> {
  if (students.length === 0) {
    return {
      studentRows: [],
      subjectSummaries: [],
      overallAvgMastery: null,
      totalAssignedSyllabuses: 0,
      studentsWithSyllabuses: 0,
    };
  }

  const settled = await Promise.allSettled(
    students.slice(0, 60).map(async (st) => {
      const syls = await fetchStudentSyllabuses(st.uid);
      return { st, syls };
    })
  );

  const studentRows: StudentPacingRow[] = [];
  const subjectAgg = new Map<
    string,
    {
      subject: string;
      term: string;
      masterySum: number;
      count: number;
      behindCount: number;
      bottlenecks: Map<string, number>;
    }
  >();

  let totalAssignedSyllabuses = 0;
  let studentsWithSyllabuses = 0;
  let masterySumAll = 0;

  for (const res of settled) {
    if (res.status !== "fulfilled") continue;
    const { st, syls } = res.value;
    totalAssignedSyllabuses += syls.length;
    if (syls.length > 0) studentsWithSyllabuses += 1;

    const totalTopicsAssigned = syls.reduce((s, item) => s + item.totalTopics, 0);
    const totalTopicsMastered = syls.reduce((s, item) => s + item.masteredTopics, 0);
    const avgMasteryPercent =
      syls.length > 0
        ? Math.round(syls.reduce((s, item) => s + item.overallMasteryPercent, 0) / syls.length)
        : 0;

    if (syls.length > 0) masterySumAll += avgMasteryPercent;

    const needsReviewTopics = getNeedsReviewTopics(syls);
    const primarySyl = syls[0];
    const activeTopicLabel = primarySyl
      ? `${primarySyl.subject}: ${getActiveTopicTitle(primarySyl)}`
      : "No syllabus assigned yet";

    studentRows.push({
      studentUid: st.uid,
      studentName: st.fullName,
      classId: st.classId,
      className: st.className,
      syllabusesCount: syls.length,
      avgMasteryPercent,
      totalTopicsMastered,
      totalTopicsAssigned,
      needsReviewTopics,
      activeTopicLabel,
      syllabuses: syls,
    });

    for (const syl of syls) {
      const termLabel = syl.term || syl.examType || "Term";
      const key = `${syl.subject}__${termLabel}`;
      const existing = subjectAgg.get(key) || {
        subject: syl.subject,
        term: termLabel,
        masterySum: 0,
        count: 0,
        behindCount: 0,
        bottlenecks: new Map<string, number>(),
      };
      existing.masterySum += syl.overallMasteryPercent;
      existing.count += 1;
      if (syl.overallMasteryPercent < 40) existing.behindCount += 1;

      for (const mod of syl.modules) {
        for (const top of mod.topics) {
          if (top.status === "needs_review") {
            existing.bottlenecks.set(top.title, (existing.bottlenecks.get(top.title) || 0) + 1);
          }
        }
      }
      subjectAgg.set(key, existing);
    }
  }

  studentRows.sort((a, b) => {
    if (a.syllabusesCount === 0 && b.syllabusesCount > 0) return 1;
    if (b.syllabusesCount === 0 && a.syllabusesCount > 0) return -1;
    return a.avgMasteryPercent - b.avgMasteryPercent;
  });

  const subjectSummaries: SubjectPacingSummary[] = Array.from(subjectAgg.entries())
    .map(([key, agg]) => {
      let topBottleneckTopic: string | null = null;
      let maxHits = 0;
      agg.bottlenecks.forEach((hits, title) => {
        if (hits > maxHits) {
          maxHits = hits;
          topBottleneckTopic = title;
        }
      });
      return {
        key,
        subject: agg.subject,
        term: agg.term,
        studentsAssigned: agg.count,
        avgMasteryPercent: Math.round(agg.masterySum / agg.count),
        studentsBehindCount: agg.behindCount,
        topBottleneckTopic,
      };
    })
    .sort((a, b) => a.avgMasteryPercent - b.avgMasteryPercent);

  return {
    studentRows,
    subjectSummaries,
    overallAvgMastery:
      studentsWithSyllabuses > 0 ? Math.round(masterySumAll / studentsWithSyllabuses) : null,
    totalAssignedSyllabuses,
    studentsWithSyllabuses,
  };
}

export interface FlashcardItem {
  front: string;
  back: string;
  conceptTag?: string;
  intervalDays: number;
  easeFactor?: number;
  reps?: number;
  lapses?: number;
  nextReviewAt?: string;
  isDue?: boolean;
}

export interface FlashcardDeck {
  id: string;
  syllabusId: string;
  subject: string;
  topicId: string;
  topicTitle: string;
  cards: FlashcardItem[];
  nextReviewAt: string;
  isDue: boolean;
  dueCardCount: number;
}

export function computeSm2CardNextState(
  card: Pick<FlashcardItem, "intervalDays" | "easeFactor" | "reps" | "lapses">,
  rating: "again" | "good" | "easy"
): {
  intervalDays: number;
  easeFactor: number;
  reps: number;
  lapses: number;
  nextReviewAt: string;
} {
  const prevEase = typeof card.easeFactor === "number" ? card.easeFactor : 2.5;
  const prevReps = typeof card.reps === "number" ? card.reps : 0;
  const prevInterval = Math.max(1, Number(card.intervalDays || 1));
  const prevLapses = typeof card.lapses === "number" ? card.lapses : 0;

  let nextEase = prevEase;
  let nextReps = prevReps;
  let nextLapses = prevLapses;
  let nextInterval = 1;

  if (rating === "again") {
    nextReps = 0;
    nextLapses = prevLapses + 1;
    nextInterval = 1;
    nextEase = Math.max(1.3, Number((prevEase - 0.2).toFixed(2)));
  } else if (rating === "good") {
    nextReps = prevReps + 1;
    nextInterval =
      prevReps === 0 ? 1 : prevReps === 1 ? 6 : Math.round(prevInterval * prevEase);
  } else {
    nextReps = prevReps + 1;
    nextEase = Math.min(3.0, Number((prevEase + 0.15).toFixed(2)));
    nextInterval =
      prevReps === 0 ? 4 : Math.max(4, Math.round(prevInterval * nextEase * 1.3));
  }

  const nextReviewAt = new Date(
    Date.now() + nextInterval * 24 * 60 * 60 * 1000
  ).toISOString();

  return {
    intervalDays: nextInterval,
    easeFactor: nextEase,
    reps: nextReps,
    lapses: nextLapses,
    nextReviewAt,
  };
}

export async function fetchStudentFlashcards(uid: string): Promise<FlashcardDeck[]> {
  const db = getFirebaseDb();
  const snap = await getDocs(
    query(collection(db, "users", uid, "flashcards"), limit(40))
  );
  const nowMs = Date.now();
  return snap.docs.map((docSnap) => {
    const d = docSnap.data();
    const deckNextIso = String(d.nextReviewAt || new Date(0).toISOString());
    const deckNextMs = Date.parse(deckNextIso);
    const rawCards = Array.isArray(d.cards) ? d.cards : [];
    const cards: FlashcardItem[] = rawCards.map((c: Record<string, unknown>) => {
      const cardNextIso = c.nextReviewAt ? String(c.nextReviewAt) : deckNextIso;
      const cardNextMs = Date.parse(cardNextIso);
      return {
        front: String(c.front || ""),
        back: String(c.back || ""),
        conceptTag: c.conceptTag ? String(c.conceptTag) : undefined,
        intervalDays: Number(c.intervalDays || 1),
        easeFactor: typeof c.easeFactor === "number" ? c.easeFactor : 2.5,
        reps: typeof c.reps === "number" ? c.reps : 0,
        lapses: typeof c.lapses === "number" ? c.lapses : 0,
        nextReviewAt: cardNextIso,
        isDue: Number.isNaN(cardNextMs) ? true : cardNextMs <= nowMs,
      };
    });
    const dueCardCount = cards.filter((c) => c.isDue).length;
    const isDue =
      dueCardCount > 0 || (Number.isNaN(deckNextMs) ? true : deckNextMs <= nowMs);
    return {
      id: docSnap.id,
      syllabusId: String(d.syllabusId || ""),
      subject: String(d.subject || "General"),
      topicId: String(d.topicId || ""),
      topicTitle: String(d.topicTitle || "Topic Review"),
      cards,
      nextReviewAt: deckNextIso,
      isDue,
      dueCardCount,
    };
  });
}

export async function rateFlashcardItemSm2(params: {
  uid: string;
  deckId: string;
  cardIndex: number;
  rating: "again" | "good" | "easy";
}): Promise<{ nextIntervalDays: number; nextReviewAt: string }> {
  const { uid, deckId, cardIndex, rating } = params;
  const db = getFirebaseDb();
  const ref = doc(db, "users", uid, "flashcards", deckId);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    const fallback = computeSm2CardNextState({ intervalDays: 1 }, rating);
    return { nextIntervalDays: fallback.intervalDays, nextReviewAt: fallback.nextReviewAt };
  }

  const d = snap.data() || {};
  const rawCards = Array.isArray(d.cards) ? [...d.cards] : [];
  const target = (rawCards[cardIndex] || { intervalDays: 1 }) as Record<string, unknown>;
  const sm2 = computeSm2CardNextState(
    {
      intervalDays: Number(target.intervalDays || 1),
      easeFactor: typeof target.easeFactor === "number" ? target.easeFactor : 2.5,
      reps: typeof target.reps === "number" ? target.reps : 0,
      lapses: typeof target.lapses === "number" ? target.lapses : 0,
    },
    rating
  );

  rawCards[cardIndex] = {
    ...target,
    ...sm2,
  };

  // Compute deck nextReviewAt as the earliest card review timestamp
  let earliestIso = sm2.nextReviewAt;
  let earliestMs = Date.parse(earliestIso);
  for (const c of rawCards) {
    const row = c as Record<string, unknown>;
    const iso = row.nextReviewAt ? String(row.nextReviewAt) : new Date(0).toISOString();
    const ms = Date.parse(iso);
    if (!Number.isNaN(ms) && ms < earliestMs) {
      earliestMs = ms;
      earliestIso = iso;
    }
  }

  await updateDoc(ref, {
    cards: rawCards,
    nextReviewAt: earliestIso,
    lastReviewedAt: serverTimestamp(),
  });

  return { nextIntervalDays: sm2.intervalDays, nextReviewAt: sm2.nextReviewAt };
}

export async function updateFlashcardDeckSchedule(
  uid: string,
  deckId: string,
  rating: "again" | "good" | "easy"
): Promise<string> {
  const res = await rateFlashcardItemSm2({ uid, deckId, cardIndex: 0, rating });
  return res.nextReviewAt;
}

export async function deleteFlashcardDeck(uid: string, deckId: string): Promise<void> {
  const db = getFirebaseDb();
  await deleteDoc(doc(db, "users", uid, "flashcards", deckId));
}

export async function saveTopicFlashcardDeck(params: {
  uid: string;
  syllabusId: string;
  subject: string;
  topicId: string;
  topicTitle: string;
  questions: MasteryQuizQuestion[];
}): Promise<void> {
  const db = getFirebaseDb();
  const deckId = `${params.syllabusId}_${params.topicId}`.replace(/[^a-zA-Z0-9_-]/g, "_");
  await setDoc(
    doc(db, "users", params.uid, "flashcards", deckId),
    {
      syllabusId: params.syllabusId,
      subject: params.subject,
      topicId: params.topicId,
      topicTitle: params.topicTitle,
      cards: params.questions.map((q) => ({
        front: q.question,
        back: `${q.options[q.correctIndex] || ""}\n\n${q.explanation}`,
        conceptTag: q.conceptTag,
        intervalDays: 1,
      })),
      nextReviewAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function fetchTopicChatHistory(
  uid: string,
  syllabusId: string,
  topicId: string
): Promise<SyllabusChatTurn[]> {
  const db = getFirebaseDb();
  const safeTopicId = topicId.replace(/[^a-zA-Z0-9_-]/g, "_");
  const snap = await getDoc(
    doc(db, "users", uid, "syllabuses", syllabusId, "topic_chats", safeTopicId)
  );
  if (!snap.exists()) return [];
  const data = snap.data();
  const raw = Array.isArray(data.messages) ? data.messages : [];
  return raw
    .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === "object"))
    .map((m, idx) => ({
      id: String(m.id || `m_${idx}`),
      sender: m.sender === "user" ? "user" : "assistant",
      content: String(m.content || ""),
      voiceUrl: m.voiceUrl ? String(m.voiceUrl) : undefined,
      masteryCheck:
        m.masteryCheck && typeof m.masteryCheck === "object"
          ? (m.masteryCheck as InlineMasteryCheck)
          : null,
      suggestedVisual:
        m.suggestedVisual && typeof m.suggestedVisual === "object"
          ? (m.suggestedVisual as SuggestedVisualMeta)
          : null,
      suggestedVisuals: Array.isArray(m.suggestedVisuals)
        ? (m.suggestedVisuals as SuggestedVisualMeta[])
        : null,
      visualImages:
        m.visualImages && typeof m.visualImages === "object"
          ? (m.visualImages as Record<string, SavedVisualImage>)
          : null,
      visualPlacement:
        m.visualPlacement &&
        typeof m.visualPlacement === "object" &&
        typeof (m.visualPlacement as { afterBlockIndex?: unknown }).afterBlockIndex === "number"
          ? { afterBlockIndex: Number((m.visualPlacement as { afterBlockIndex: number }).afterBlockIndex) }
          : null,
      imageUrl: m.imageUrl ? String(m.imageUrl) : null,
      visualTitle: m.visualTitle ? String(m.visualTitle) : null,
      visualAttribution: m.visualAttribution ? String(m.visualAttribution) : null,
      visualFromCache: Boolean(m.visualFromCache),
      stepIndex: typeof m.stepIndex === "number" ? m.stepIndex : null,
      focusedSubtopic: m.focusedSubtopic ? String(m.focusedSubtopic) : null,
    }));
}

export async function saveTopicChatHistory(
  uid: string,
  syllabusId: string,
  topicId: string,
  messages: SyllabusChatTurn[]
): Promise<void> {
  const db = getFirebaseDb();
  const safeTopicId = topicId.replace(/[^a-zA-Z0-9_-]/g, "_");
  await setDoc(
    doc(db, "users", uid, "syllabuses", syllabusId, "topic_chats", safeTopicId),
    {
      topicId,
      messages: messages.slice(-40).map((m) => ({
        id: m.id,
        sender: m.sender,
        content: m.content,
        ...(m.voiceUrl ? { voiceUrl: m.voiceUrl } : {}),
        ...(m.masteryCheck ? { masteryCheck: m.masteryCheck } : {}),
        ...(m.suggestedVisual ? { suggestedVisual: m.suggestedVisual } : {}),
        ...(m.suggestedVisuals && m.suggestedVisuals.length > 0
          ? { suggestedVisuals: m.suggestedVisuals }
          : {}),
        ...(m.visualImages && Object.keys(m.visualImages).length > 0
          ? { visualImages: m.visualImages }
          : {}),
        ...(m.visualPlacement ? { visualPlacement: m.visualPlacement } : {}),
        ...(m.imageUrl ? { imageUrl: m.imageUrl } : {}),
        ...(m.visualTitle ? { visualTitle: m.visualTitle } : {}),
        ...(m.visualAttribution ? { visualAttribution: m.visualAttribution } : {}),
        ...(m.visualFromCache ? { visualFromCache: true } : {}),
        ...(typeof m.stepIndex === "number" ? { stepIndex: m.stepIndex } : {}),
        ...(m.focusedSubtopic ? { focusedSubtopic: m.focusedSubtopic } : {}),
      })),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

// Keep unused import clean
void orderBy;
void addDoc;
