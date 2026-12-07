"use client";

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
} from "firebase/firestore";
import { callCloudFunction, getFirebaseDb } from "@/lib/firebase/client";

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
  objectives: string[];
  learningSteps?: string[];
  status: SyllabusTopicStatus;
  completed?: boolean;
  masteryScore?: number | null;
  mockScore?: number | null;
  attemptsCount?: number;
  lastStudiedAt?: string | null;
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
  term?: string | null;
  courseCode?: string | null;
  creditUnits?: number | null;
  educationLevel?: string;
  overview: string;
  estimatedTotalHours: number;
  totalTopics: number;
  scope: "official" | "institution" | "custom";
  institutionId?: string | null;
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

export interface SyllabusChatTurn {
  id: string;
  sender: "user" | "assistant";
  content: string;
  voiceUrl?: string;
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
    objectives: Array.isArray(raw.objectives)
      ? raw.objectives.map((o) => String(o))
      : ["Understand core concepts and solve standard exam questions"],
    learningSteps: Array.isArray(raw.learningSteps)
      ? raw.learningSteps.map((s) => String(s)).filter(Boolean)
      : undefined,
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
  return rawModules.map((mod, mIdx) => {
    const m = (mod || {}) as Record<string, unknown>;
    const topics = Array.isArray(m.topics)
      ? m.topics.map((t, tIdx) => normalizeTopic((t || {}) as Record<string, unknown>, tIdx))
      : [];
    return {
      id: String(m.id || `mod_${mIdx + 1}`),
      title: String(m.title || `Module ${mIdx + 1}`),
      order: Number(m.order || mIdx + 1),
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
  subject: string;
  examType: string;
  level: string;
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
}): Promise<{ ok: boolean; syllabusId: string | null; templateId: string | null; syllabus: StudentSyllabusInstance }> {
  const fn = callCloudFunction<
    typeof payload,
    { ok: boolean; syllabusId: string | null; templateId: string | null; syllabus: StudentSyllabusInstance }
  >("parseSchemeOfWork");
  const res = await fn(payload);
  return res.data;
}

export async function assignCurriculumCall(payload: {
  templateId?: string;
  inlineSyllabus?: Record<string, unknown>;
  targetType: "self" | "child" | "student" | "class";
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

export async function runSyllabusTutorTurn(payload: {
  subject: string;
  examType: string;
  level: string;
  moduleTitle: string;
  topicTitle: string;
  objectives: string[];
  language: string;
  action: "teach" | "reply" | "remediate" | "prerequisite_rescue";
  history: Array<{ sender: "user" | "assistant"; content: string }>;
  userMessage?: string;
  missedConcepts?: string[];
}): Promise<{ ok: boolean; reply: string; provider?: string; model?: string }> {
  const fn = callCloudFunction<
    typeof payload,
    { ok: boolean; reply: string; provider?: string; model?: string }
  >("syllabusTopicTutor");
  const res = await fn(payload);
  return res.data;
}

export async function fetchTopicMasteryQuiz(payload: {
  examType: string;
  subject: string;
  level: string;
  moduleTitle: string;
  topicTitle: string;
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

  // Also record a completed study task so the student's Heatmap & Weekly Digest reflect syllabus mastery
  if (passed) {
    const topicTitle =
      syllabus.modules
        .find((m) => m.id === moduleId)
        ?.topics.find((t) => t.id === topicId)?.title || "Syllabus Topic";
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
}

export async function fetchStudentFlashcards(uid: string): Promise<FlashcardDeck[]> {
  const db = getFirebaseDb();
  const snap = await getDocs(
    query(collection(db, "users", uid, "flashcards"), limit(40))
  );
  const nowMs = Date.now();
  return snap.docs.map((docSnap) => {
    const d = docSnap.data();
    const nextIso = String(d.nextReviewAt || new Date(0).toISOString());
    const nextMs = Date.parse(nextIso);
    const rawCards = Array.isArray(d.cards) ? d.cards : [];
    const cards: FlashcardItem[] = rawCards.map((c: Record<string, unknown>) => ({
      front: String(c.front || ""),
      back: String(c.back || ""),
      conceptTag: c.conceptTag ? String(c.conceptTag) : undefined,
      intervalDays: Number(c.intervalDays || 1),
    }));
    return {
      id: docSnap.id,
      syllabusId: String(d.syllabusId || ""),
      subject: String(d.subject || "General"),
      topicId: String(d.topicId || ""),
      topicTitle: String(d.topicTitle || "Topic Review"),
      cards,
      nextReviewAt: nextIso,
      isDue: Number.isNaN(nextMs) ? true : nextMs <= nowMs,
    };
  });
}

export async function updateFlashcardDeckSchedule(
  uid: string,
  deckId: string,
  rating: "again" | "good" | "easy"
): Promise<string> {
  const days = rating === "easy" ? 7 : rating === "good" ? 3 : 1;
  const nextReviewAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
  const db = getFirebaseDb();
  await updateDoc(doc(db, "users", uid, "flashcards", deckId), {
    nextReviewAt,
    lastReviewedAt: serverTimestamp(),
  });
  return nextReviewAt;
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
      })),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

// Keep unused import clean
void orderBy;
void addDoc;
