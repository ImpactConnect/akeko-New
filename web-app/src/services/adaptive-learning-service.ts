"use client";

import { addDoc, collection, doc, serverTimestamp, setDoc } from "firebase/firestore";
import { callCloudFunction, getFirebaseDb } from "@/lib/firebase/client";
import type {
  LearningStyleId,
  StudentLearningProfile,
  StudyPaceId,
} from "@/types/models";
import type { StudentWeaknessItem } from "@/services/exam-web-service";
import type {
  StudentSyllabusInstance,
  SyllabusModuleNode,
} from "@/services/syllabus-tutor-web-service";
import { startGuidedTutorSessionCall } from "@/services/tutor-web-service";
import { detectPrerequisiteBottleneck } from "@/services/prerequisite-graph";

export interface LearningStyleMeta {
  id: LearningStyleId;
  label: string;
  shortLabel: string;
  description: string;
  tutorBehavior: string;
}

export const LEARNING_STYLE_OPTIONS: LearningStyleMeta[] = [
  {
    id: "visual_diagrams",
    label: "Visual & Diagrams First",
    shortLabel: "Visual & Diagrams",
    description: "Learns fastest with diagrams, comparison tables, and flowcharts.",
    tutorBehavior: "Leads every lesson with inline SVG visuals and contrast tables.",
  },
  {
    id: "worked_examples",
    label: "Worked Examples First",
    shortLabel: "Worked Examples",
    description: "Prefers seeing real problems solved line-by-line before theory.",
    tutorBehavior: "Jumps into step-by-step derivations and exam calculations early.",
  },
  {
    id: "everyday_analogies",
    label: "Everyday Analogies & Stories",
    shortLabel: "Analogies & Stories",
    description: "Grasps concepts best through relatable Nigerian everyday examples.",
    tutorBehavior: "Opens every new rule with a memorable real-life analogy.",
  },
  {
    id: "socratic_guided",
    label: "Socratic Step-by-Step Q&A",
    shortLabel: "Socratic Guided",
    description: "Likes bite-sized interactive prompts that guide self-discovery.",
    tutorBehavior: "Breaks lessons into short logical steps with quick thinking prompts.",
  },
  {
    id: "exam_rapid_review",
    label: "Exam-Focused Rapid Review",
    shortLabel: "Exam Rapid Review",
    description: "Wants high-yield definitions, formula sheets, and examiner traps.",
    tutorBehavior: "Prioritizes marking-scheme keywords, shortcuts, and past-exam traps.",
  },
];

export const STUDY_PACE_OPTIONS: Array<{
  id: StudyPaceId;
  label: string;
  minutes: number;
  hint: string;
}> = [
  {
    id: "bite_sized",
    label: "Bite-Sized Sprints",
    minutes: 15,
    hint: "15-min focused micro-sessions",
  },
  {
    id: "balanced",
    label: "Balanced Mastery",
    minutes: 30,
    hint: "30-min structured study blocks",
  },
  {
    id: "deep_focus",
    label: "Deep Focus",
    minutes: 45,
    hint: "45-min thorough deep dives",
  },
];

export function getLearningStyleMeta(styleId?: string | null): LearningStyleMeta | null {
  if (!styleId) return null;
  return LEARNING_STYLE_OPTIONS.find((s) => s.id === styleId) || null;
}

export async function saveStudentLearningProfile(
  uid: string,
  profile: StudentLearningProfile
): Promise<StudentLearningProfile> {
  const db = getFirebaseDb();
  const paceOpt = STUDY_PACE_OPTIONS.find((p) => p.id === profile.studyPace);
  const cleaned: StudentLearningProfile = {
    learningStyle: profile.learningStyle,
    studyPace: profile.studyPace,
    dailyStudyMinutes: profile.dailyStudyMinutes || paceOpt?.minutes || 30,
    preferredLanguage: profile.preferredLanguage || "en",
    calibratedAt: new Date().toISOString(),
  };

  await setDoc(
    doc(db, "users", uid),
    {
      learningProfile: cleaned,
      dailyStudyGoalMins: cleaned.dailyStudyMinutes,
      preferredLanguage: cleaned.preferredLanguage,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  return cleaned;
}

export type AdaptiveMission = {
  id: string;
  priorityLabel: string;
  missionType:
    | "conceptual_repair"
    | "prerequisite_rescue"
    | "pacing_drill"
    | "application_practice"
    | "syllabus_step"
    | "retention_refresh"
    | "diagnostic";
  title: string;
  reason: string;
  subject: string;
  estimatedMinutes: number;
  ctaLabel: string;
  href: string;
  tone: "rose" | "amber" | "brand" | "emerald";
};

/**
 * Dynamically builds the student's Top 3 Adaptive Missions for today by fusing:
 * 1. Learning DNA (pace & style)
 * 2. Priority Weaknesses (routing conceptual gaps -> AI Tutor Rescue, careless/pacing -> Timed CBT Drill,
 *    application gaps -> Worked-Example Tutor + Drill)
 * 3. Active Syllabus next unmastered step
 * 4. Forgetting-Curve Decay on Verified Strengths (>= 14 days since last check)
 */
export function buildAdaptiveDailyRoadmap(params: {
  learningProfile?: StudentLearningProfile | null;
  weaknesses: StudentWeaknessItem[];
  strengths: StudentWeaknessItem[];
  syllabuses: StudentSyllabusInstance[];
}): AdaptiveMission[] {
  const { learningProfile, weaknesses, strengths, syllabuses } = params;
  const baseMins = learningProfile?.dailyStudyMinutes || 30;
  const missionMins = Math.max(10, Math.round(baseMins / 2));
  const drillMins = Math.max(5, Math.min(15, Math.round(baseMins / 3)));

  const missions: AdaptiveMission[] = [];

  // Mission 1: Highest-Impact Weakness tailored to Prerequisite Graph + exact gapType
  const topWeak = weaknesses[0] || null;
  if (topWeak) {
    const gap = (topWeak.gapType || "conceptual").toLowerCase();
    const pct = Math.round(topWeak.scorePercent ?? 45);
    const bottleneck = detectPrerequisiteBottleneck({
      targetSubject: topWeak.subject,
      targetTopic: topWeak.topic,
      targetScorePercent: pct,
      allItems: [...weaknesses, ...strengths],
    });
    const tutorHref =
      topWeak.syllabusId && topWeak.topicId
        ? `/tutor?mode=syllabus&syllabusId=${encodeURIComponent(topWeak.syllabusId)}&topicId=${encodeURIComponent(topWeak.topicId)}&gapType=${encodeURIComponent(gap)}`
        : `/tutor?openSubject=${encodeURIComponent(topWeak.subject)}&openTopic=${encodeURIComponent(topWeak.topic)}&gapType=${encodeURIComponent(gap)}`;

    if (bottleneck && gap !== "careless_pacing") {
      missions.push({
        id: `mission_prereq_${topWeak.id}`,
        priorityLabel: "Prerequisite Root Fix",
        missionType: "prerequisite_rescue",
        title: `${topWeak.subject}: ${bottleneck.missingPrerequisite}`,
        reason: bottleneck.reason,
        subject: topWeak.subject,
        estimatedMinutes: missionMins,
        ctaLabel: "Bridge Prerequisite",
        href: `/tutor?openSubject=${encodeURIComponent(topWeak.subject)}&openTopic=${encodeURIComponent(bottleneck.missingPrerequisite)}&gapType=conceptual`,
        tone: "rose",
      });
    } else if (gap === "careless_pacing") {
      missions.push({
        id: `mission_pace_${topWeak.id}`,
        priorityLabel: "Pacing & Trap Drill",
        missionType: "pacing_drill",
        title: `${topWeak.subject}: ${topWeak.topic}`,
        reason: `Currently ${pct}% due to rushed answers — run a focused timed drill to eliminate careless traps.`,
        subject: topWeak.subject,
        estimatedMinutes: drillMins,
        ctaLabel: "Run Timed Drill",
        href: `/exam-prep?drillSubject=${encodeURIComponent(topWeak.subject)}&drillTopic=${encodeURIComponent(topWeak.topic)}`,
        tone: "amber",
      });
    } else if (gap === "application") {
      missions.push({
        id: `mission_app_${topWeak.id}`,
        priorityLabel: "Application Mastery",
        missionType: "application_practice",
        title: `${topWeak.subject}: ${topWeak.topic}`,
        reason: `Currently ${pct}% — practice worked exam problems with AI Tutor to bridge theory to exam questions.`,
        subject: topWeak.subject,
        estimatedMinutes: missionMins,
        ctaLabel: "Solve with AI Tutor",
        href: tutorHref,
        tone: "rose",
      });
    } else {
      missions.push({
        id: `mission_concept_${topWeak.id}`,
        priorityLabel: "Conceptual Repair",
        missionType: "conceptual_repair",
        title: `${topWeak.subject}: ${topWeak.topic}`,
        reason: `Currently ${pct}% — rebuild fundamentals using your preferred learning style before re-testing.`,
        subject: topWeak.subject,
        estimatedMinutes: missionMins,
        ctaLabel: "Repair with AI Tutor",
        href: tutorHref,
        tone: "rose",
      });
    }
  }

  // Mission 2: Next Sequential Syllabus Topic / Step
  let syllabusMissionAdded = false;
  for (const syl of syllabuses) {
    if (syl.overallMasteryPercent >= 100) continue;
    for (const mod of syl.modules || []) {
      const nextTop = mod.topics.find(
        (t) => t.status !== "mastered" && !t.completed && t.status !== "locked"
      );
      if (nextTop) {
        const stepsDone = nextTop.completedStepIndices?.length || 0;
        const stepsTotal = nextTop.learningSteps?.length || 0;
        missions.push({
          id: `mission_syl_${syl.id}_${nextTop.id}`,
          priorityLabel: "Next Syllabus Step",
          missionType: "syllabus_step",
          title: `${syl.subject}: ${nextTop.title}`,
          reason:
            stepsTotal > 0
              ? `Continue your sequential path (${stepsDone}/${stepsTotal} action steps done · ${syl.overallMasteryPercent}% overall).`
              : `Continue your tracked ${syl.term || syl.examType} roadmap (${syl.overallMasteryPercent}% mastered).`,
          subject: syl.subject,
          estimatedMinutes: missionMins,
          ctaLabel: stepsDone > 0 ? "Continue Step" : "Start Topic",
          href: `/tutor?mode=syllabus&syllabusId=${encodeURIComponent(syl.id)}&topicId=${encodeURIComponent(nextTop.id)}`,
          tone: "brand",
        });
        syllabusMissionAdded = true;
        break;
      }
    }
    if (syllabusMissionAdded) break;
  }

  // Mission 3: Forgetting-Curve Retention Refresh on Fading/Stale Strength OR 2nd Weakness OR Diagnostic
  const decayingStrength = strengths
    .filter((s) => s.retentionStatus === "stale" || s.retentionStatus === "fading")
    .sort((a, b) => (b.daysSinceUpdated || 0) - (a.daysSinceUpdated || 0))[0];

  if (decayingStrength) {
    missions.push({
      id: `mission_decay_${decayingStrength.id}`,
      priorityLabel: "Retention Refresh",
      missionType: "retention_refresh",
      title: `${decayingStrength.subject}: ${decayingStrength.topic}`,
      reason: `Last verified ${decayingStrength.daysSinceUpdated}d ago (${Math.round(decayingStrength.scorePercent ?? 80)}%) — run a quick refresher to lock long-term memory.`,
      subject: decayingStrength.subject,
      estimatedMinutes: drillMins,
      ctaLabel: "Quick Refresh Quiz",
      href: `/exam-prep?drillSubject=${encodeURIComponent(decayingStrength.subject)}&drillTopic=${encodeURIComponent(decayingStrength.topic)}`,
      tone: "emerald",
    });
  } else if (weaknesses[1]) {
    const w2 = weaknesses[1];
    missions.push({
      id: `mission_w2_${w2.id}`,
      priorityLabel: "Secondary Focus",
      missionType: "application_practice",
      title: `${w2.subject}: ${w2.topic}`,
      reason: `Currently ${Math.round(w2.scorePercent ?? 45)}% — drill targeted questions to push past the 75% mastery threshold.`,
      subject: w2.subject,
      estimatedMinutes: drillMins,
      ctaLabel: "Drill Topic",
      href: `/exam-prep?drillSubject=${encodeURIComponent(w2.subject)}&drillTopic=${encodeURIComponent(w2.topic)}`,
      tone: "amber",
    });
  } else if (missions.length < 2) {
    missions.push({
      id: "mission_diagnostic",
      priorityLabel: "Baseline Calibration",
      missionType: "diagnostic",
      title: "Run an 8-Question Adaptive Diagnostic",
      reason: "Pinpoint your exact strong topics and hidden gaps in 5 minutes to unlock personalized daily missions.",
      subject: "Exam Prep",
      estimatedMinutes: 5,
      ctaLabel: "Start Diagnostic",
      href: "/exam-prep",
      tone: "brand",
    });
  }

  return missions.slice(0, 3);
}

export interface WeaknessMisconceptionPair {
  misconception: string;
  truth: string;
}

export interface WeaknessDiagnosisReport {
  subject: string;
  topic: string;
  level: string;
  scorePercent: number;
  gapType: string;
  missedQuestionsCount: number;
  areaOfConfusion: string;
  whyMissed: string[];
  misconceptionVsTruth: WeaknessMisconceptionPair[];
  examTrapAlert: string;
  estimatedMasteryHours: number;
  tutorHandoffBrief: string;
  masteryRoadmap: {
    subject: string;
    examType: string;
    level: string;
    term?: string | null;
    educationLevel?: string;
    overview: string;
    estimatedTotalHours: number;
    totalTopics: number;
    strictSequential?: boolean;
    currentModuleId?: string | null;
    currentTopicId?: string | null;
    modules: SyllabusModuleNode[];
  };
  diagnosedAtIso?: string;
}

export async function diagnoseWeaknessTopicCall(payload: {
  subject: string;
  topic: string;
  weaknessId?: string;
  scorePercent?: number;
  gapType?: string;
  source?: string;
  level?: string;
  educationLevel?: string;
  forceRefresh?: boolean;
}): Promise<{
  ok: boolean;
  cached?: boolean;
  missedQuestionsCount: number;
  diagnosis: WeaknessDiagnosisReport;
}> {
  const fn = callCloudFunction<
    typeof payload,
    {
      ok: boolean;
      cached?: boolean;
      missedQuestionsCount: number;
      diagnosis: WeaknessDiagnosisReport;
    }
  >("diagnoseWeaknessTopic", { timeout: 120000 });
  const res = await fn(payload);
  return res.data;
}

export async function saveWeaknessRoadmapAsCurriculum(params: {
  uid: string;
  studentName: string;
  diagnosis: WeaknessDiagnosisReport;
}): Promise<string> {
  const { uid, studentName, diagnosis } = params;
  const db = getFirebaseDb();
  const rm = diagnosis.masteryRoadmap;
  const ref = await addDoc(collection(db, "users", uid, "syllabuses"), {
    subject: rm.subject || `${diagnosis.subject} — ${diagnosis.topic} Mastery`,
    examType: rm.examType || "Weakness Remediation",
    level: rm.level || diagnosis.level || "Secondary",
    term: rm.term || "Mastery Plan",
    educationLevel: rm.educationLevel || "Secondary",
    overview: rm.overview || diagnosis.areaOfConfusion,
    estimatedTotalHours: rm.estimatedTotalHours || diagnosis.estimatedMasteryHours || 4,
    totalTopics:
      rm.totalTopics || rm.modules.reduce((acc, m) => acc + (m.topics?.length || 0), 0),
    masteredTopics: 0,
    overallMasteryPercent: 0,
    strictSequential: Boolean(rm.strictSequential ?? true),
    currentModuleId: rm.currentModuleId || rm.modules[0]?.id || null,
    currentTopicId: rm.currentTopicId || rm.modules[0]?.topics?.[0]?.id || null,
    modules: rm.modules,
    sourceType: "student_custom",
    templateId: null,
    assignedByUid: uid,
    assignedByName: studentName || "Student",
    assignedByRole: "student",
    fromWeaknessDiagnosis: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function transferDiagnosisToGuidedTutor(params: {
  diagnosis: WeaknessDiagnosisReport;
  studentName?: string;
  educationLevel?: string;
  language?: string;
}): Promise<string> {
  const { diagnosis, studentName, educationLevel, language = "en" } = params;
  const misconceptionLines = diagnosis.misconceptionVsTruth
    .map((p, idx) => `${idx + 1}. Misconception: ${p.misconception}\n   True Rule: ${p.truth}`)
    .join("\n");
  const roadmapLines = (diagnosis.masteryRoadmap.modules || [])
    .map((m, mIdx) => {
      const tops = (m.topics || [])
        .map(
          (t) =>
            `  - ${t.title}${t.subtopics?.length ? ` [${t.subtopics.join(", ")}]` : ""}`
        )
        .join("\n");
      return `Stage ${mIdx + 1}: ${m.title}\n${tops}`;
    })
    .join("\n");

  const diagnosticNote = [
    `WEAKNESS DIAGNOSTIC BRIEF — ${diagnosis.subject}: ${diagnosis.topic} (Current Accuracy: ${diagnosis.scorePercent}% · Gap Type: ${diagnosis.gapType})`,
    `AREA OF CONFUSION:\n${diagnosis.areaOfConfusion}`,
    diagnosis.whyMissed.length > 0
      ? `WHY STUDENT MISSED IT:\n${diagnosis.whyMissed.map((r) => `- ${r}`).join("\n")}`
      : "",
    misconceptionLines ? `MISCONCEPTIONS TO FIX:\n${misconceptionLines}` : "",
    diagnosis.examTrapAlert ? `EXAM TRAP ALERT:\n${diagnosis.examTrapAlert}` : "",
    roadmapLines ? `MASTERY ROADMAP TO FOLLOW:\n${roadmapLines}` : "",
    diagnosis.tutorHandoffBrief ? `TUTOR STARTING FOCUS:\n${diagnosis.tutorHandoffBrief}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const res = await startGuidedTutorSessionCall({
    mode: "upload_note",
    subject: diagnosis.subject,
    topic: diagnosis.topic,
    level: diagnosis.level,
    educationLevel: educationLevel || "Secondary",
    studentName,
    language,
    noteText: diagnosticNote,
    fileName: `Weakness Diagnosis — ${diagnosis.topic}`,
  });

  return res.sessionId;
}
