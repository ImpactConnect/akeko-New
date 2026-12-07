"use client";

import {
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
import type { CareerTrackStage } from "@/config/experience-tracks";
import type { MentorProfile, OpportunityItem } from "@/types/models";
import {
  fetchStudentStrengthsAndWeaknesses,
  type StudentWeaknessItem,
} from "@/services/exam-web-service";
import { fetchCgpaRecord, type CgpaRecord } from "@/services/powerups-web-service";

export type CareerStage = "secondary" | "tertiary" | "professional";

export interface CareerDnaDimension {
  label: string;
  score: number;
}

export interface CareerDnaProfile {
  archetype: string;
  tagline: string;
  summary: string;
  dimensions: CareerDnaDimension[];
  topStrengths: string[];
  growthEdges: string[];
  parentNote?: string;
  disciplinePositioningNote?: string;
  positioningPitch?: string;
}

export interface JssStreamScore {
  stream: string;
  score: number;
  summary: string;
}

export interface JssStreamRecommendation {
  primaryStream: string;
  primaryScore: number;
  primaryReason: string;
  backupStream: string;
  backupScore: number;
  backupReason: string;
  streamScores: JssStreamScore[];
  ssSubjectsToPrepare: string[];
}

export interface SsStreamAlignmentCheck {
  currentStream: string;
  alignmentStatus: string;
  summary: string;
  missingCriticalSubjects: string[];
}

export interface DreamRealityCheck {
  dreamCareer: string;
  alignmentLevel: string;
  realitySummary: string;
  whatItTakes: string;
  encouragingAdvice: string;
}

export interface CareerMatchCard {
  rank: number;
  slug: string;
  isRecommended: boolean;
  badge: string;
  title: string;
  universityCourse?: string;
  category: string;
  pathKind?: string;
  streamRequired?: string;
  matchScore: number;
  shortSummary: string;
  whyItFitsYou: string;
  relevance5YrScore: number;
  relevance5YrLabel: string;
  aiImpact?: string;
  opportunityFrequency: string;
  transitionEaseScore: number;
  transitionEaseLabel: string;
  estimatedTimeline?: string;
  salaryRange: string;
  keySkills: string[];
  // JSS fields
  ssSubjectCombo?: string[];
  whatItTakes?: string;
  clubsToJoin?: string[];
  // SS fields
  waecSubjects?: string[];
  jambSubjects?: string[];
  recommendedJambScore?: number;
  localUniversities?: string[];
  abroadUniversities?: string[];
  scholarships?: string[];
  alternativePathNote?: string;
  // Undergraduate fields
  topCertifications?: string[];
  signatureProject?: string;
  siwesInternshipTip?: string;
  // Graduate fields
  transferableSkills?: string[];
  skillGaps?: string[];
  ventureIdeaPreview?: string;
}

export interface CareerAssessmentResultV2 {
  careerDna: CareerDnaProfile;
  streamRecommendation?: JssStreamRecommendation;
  streamAlignmentCheck?: SsStreamAlignmentCheck;
  dreamRealityCheck?: DreamRealityCheck;
  matches: CareerMatchCard[];
}

export interface CareerDossierV2 {
  careerTitle: string;
  slug: string;
  stage: CareerTrackStage;
  overview: string;
  whyFitsYou: string[];
  dayInTheLife: string[];
  fiveYearOutlook: {
    score: number;
    trendLabel: string;
    aiImpact: string;
    drivers: string[];
    risks: string[];
  };
  opportunityFrequency: {
    rating: string;
    explanation: string;
    channels: string[];
  };
  transitionEase: {
    score: number;
    label: string;
    timeline: string;
    explanation: string;
  };
  salaryOutlook: {
    localEntry: string;
    localMid: string;
    localSenior: string;
    globalRemote: string;
    note: string;
  };
  skillsNeeded: {
    technical: string[];
    soft: string[];
    tools: string[];
    whereToLearn?: Array<{
      skill: string;
      resource: string;
      platform: string;
      costTier: string;
    }>;
  };
  roadmap: Array<{
    id: string;
    phase: string;
    timeline: string;
    focus: string;
    deliverables: string[];
  }>;
  careerProgression?: Array<{
    stageNumber: number;
    stageTitle: string;
    roleTitle: string;
    yearsRequired: string;
    cumulativeTimeline?: string;
    keyFocus: string;
    milestoneUnlock?: string;
    estimatedSalary?: string;
  }>;
  challengesAndRisks: Array<{
    challenge: string;
    mitigation: string;
  }>;
  positioningPlaybook: string[];
  // Stage-specific guides
  jssGuide?: {
    recommendedStream: string;
    ssSubjectCombination: {
      core: string[];
      streamSubjects: string[];
      recommendedElectives: string[];
    };
    whatItTakesToSucceed: string[];
    schoolClubsAndCompetitions: string[];
    funMiniProjectsNow: string[];
    pathwayChain: string[];
    parentNote: string;
  };
  ssGuide?: {
    examRequirements: {
      waecNeco: {
        subjects: string[];
        minimumGrade: string;
        creditsNeeded: number;
      };
      jambUtme: {
        subjects: string[];
        targetScore: number;
        note: string;
      };
      prioritySubjects: Array<{
        subject: string;
        whyImportant: string;
      }>;
    };
    universities: {
      local: Array<{ name: string; course: string; competitiveness: string }>;
      abroad: Array<{ name: string; country: string; entryRequirement: string }>;
    };
    alternativeRelatedCourses: Array<{ course: string; whyGoodBackup: string }>;
    studyOpportunitiesAndScholarships: Array<{
      name: string;
      coverage: string;
      eligibility: string;
    }>;
  };
  undergradGuide?: {
    academicFocus: {
      keyModules: string[];
      mustMasterTopics: string[];
      gradeAdvice: string;
    };
    certifications: Array<{
      name: string;
      provider: string;
      stageTiming: string;
      costTier: string;
      roiNote: string;
    }>;
    portfolioProjects: Array<{
      title: string;
      problemSolved: string;
      techOrMethod: string;
      deliverable: string;
    }>;
    siwesAndInternships: {
      targetOrganizations: string[];
      howToLandIt: string[];
    };
    jobPositioningChecklist: string[];
    progressionLadder: {
      entry: string[];
      mid: string[];
      senior: string[];
    };
  };
  graduateGuide?: {
    positioningStrategy: {
      cvHeadline: string;
      valuePitch: string;
      targetEmployerTiers: string[];
      networkingChannels: string[];
    };
    transitionPlan: {
      transferableStrengths: string[];
      criticalGaps: string[];
      bridgeRoles: string[];
    };
    certifications: Array<{
      name: string;
      provider: string;
      costTier: string;
      hiringImpact: string;
      skipWarning?: string;
    }>;
    experienceProjects: Array<{
      title: string;
      scope: string;
      businessOutcome: string;
      portfolioFormat: string;
    }>;
    businessIdeasFromDiscipline: Array<{
      name: string;
      concept: string;
      targetCustomers: string;
      startupCapitalTier: string;
      first30DaysValidation: string;
      revenueModel: string;
    }>;
    whereToAcquireSkills: Array<{
      skill: string;
      platform: string;
      courseName: string;
      costTier: string;
      duration: string;
    }>;
  };
}

export interface SavedCareerAssessmentV2 {
  id: string;
  version: number;
  stage: CareerTrackStage;
  country: string;
  status: string;
  answers: Record<string, unknown>;
  result: CareerAssessmentResultV2 | null;
  topRecommendationTitle: string;
  topRecommendationSlug: string;
  topRecommendationScore: number;
  recommendedStream?: string | null;
  archetype?: string | null;
  exploredDossiers: string[];
  roadmapProgress: Record<string, boolean>;
  shareId?: string | null;
  pdfUrl?: string | null;
  submittedAtMs: number;
}

export interface CareerChatMessage {
  role: "user" | "assistant";
  content: string;
  timestamp?: string;
}

export interface CareerChatThread {
  id: string;
  chatMode?: "general" | "report";
  assessmentId: string | null;
  stage: CareerTrackStage;
  careerSlug?: string | null;
  careerTitle?: string | null;
  title: string;
  lastMessagePreview: string;
  messageCount: number;
  messages: CareerChatMessage[];
  updatedAtMs: number;
}

export interface SharedCareerReportSnapshot {
  shareId: string;
  studentFirstName: string;
  stage: CareerTrackStage;
  country: string;
  educationContext: string;
  academicStream?: string | null;
  result: CareerAssessmentResultV2 | null;
  featuredDossier: CareerDossierV2 | null;
  generatedAtIso: string;
}

export interface CareerAdvisorBundle {
  assessments: SavedCareerAssessmentV2[];
  chats: CareerChatThread[];
  examStrengths: StudentWeaknessItem[];
  examWeaknesses: StudentWeaknessItem[];
  cgpaRecord: CgpaRecord | null;
}

function parseTsMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === "object" && val !== null && "toMillis" in val) {
    return Number((val as { toMillis: () => number }).toMillis()) || 0;
  }
  if (typeof val === "object" && val !== null && "seconds" in val) {
    return Number((val as { seconds: number }).seconds) * 1000;
  }
  if (typeof val === "string") {
    const p = Date.parse(val);
    return Number.isNaN(p) ? 0 : p;
  }
  if (typeof val === "number") return val;
  return 0;
}

function mapRawStage(raw: unknown): CareerTrackStage {
  const s = String(raw || "").toLowerCase();
  if (s === "jss") return "jss";
  if (s === "ss" || s === "secondary") return "ss";
  if (s === "undergraduate" || s === "tertiary") return "undergraduate";
  if (s === "graduate" || s === "professional") return "graduate";
  return "ss";
}

export async function fetchCareerAdvisorBundle(uid: string): Promise<CareerAdvisorBundle> {
  const db = getFirebaseDb();
  const [assessSnap, chatSnap, sw, cgpaRecord] = await Promise.all([
    getDocs(query(collection(db, "users", uid, "career_assessments"), limit(20))).catch(() => null),
    getDocs(query(collection(db, "users", uid, "career_chats"), limit(25))).catch(() => null),
    fetchStudentStrengthsAndWeaknesses(uid).catch(() => ({ strengths: [], weaknesses: [] })),
    fetchCgpaRecord(uid).catch(() => null),
  ]);

  const assessments: SavedCareerAssessmentV2[] = [];
  if (assessSnap) {
    assessSnap.docs.forEach((d) => {
      const data = d.data() || {};
      const res = (data.result as CareerAssessmentResultV2 | undefined) || null;
      // Only include V2 assessments with real structured results (skip half-empty legacy drafts)
      if (!res || !Array.isArray(res.matches) || res.matches.length === 0) return;
      assessments.push({
        id: d.id,
        version: Number(data.version || 2),
        stage: mapRawStage(data.stage),
        country: String(data.country || "Nigeria"),
        status: String(data.status || "completed"),
        answers: (data.answers as Record<string, unknown>) || {},
        result: res,
        topRecommendationTitle: String(
          data.topRecommendationTitle || res.matches[0]?.title || "Career Path"
        ),
        topRecommendationSlug: String(
          data.topRecommendationSlug || res.matches[0]?.slug || "career"
        ),
        topRecommendationScore: Number(
          data.topRecommendationScore || res.matches[0]?.matchScore || 90
        ),
        recommendedStream: data.recommendedStream ? String(data.recommendedStream) : null,
        archetype: data.archetype ? String(data.archetype) : res.careerDna?.archetype || null,
        exploredDossiers: Array.isArray(data.exploredDossiers)
          ? data.exploredDossiers.map(String)
          : [],
        roadmapProgress: (data.roadmapProgress as Record<string, boolean>) || {},
        shareId: data.shareId ? String(data.shareId) : null,
        pdfUrl: data.pdfUrl ? String(data.pdfUrl) : null,
        submittedAtMs: Math.max(parseTsMs(data.submittedAt), parseTsMs(data.updatedAt)),
      });
    });
  }
  assessments.sort((a, b) => b.submittedAtMs - a.submittedAtMs);

  const chats: CareerChatThread[] = [];
  if (chatSnap) {
    chatSnap.docs.forEach((d) => {
      const data = d.data() || {};
      const msgs = Array.isArray(data.messages)
        ? (data.messages as Array<Record<string, unknown>>).map((m) => ({
            role: m.role === "user" ? ("user" as const) : ("assistant" as const),
            content: String(m.content || ""),
            timestamp: m.timestamp ? String(m.timestamp) : undefined,
          }))
        : [];
      chats.push({
        id: d.id,
        chatMode: data.chatMode === "general" ? "general" : "report",
        assessmentId: data.assessmentId ? String(data.assessmentId) : null,
        stage: mapRawStage(data.stage),
        careerSlug: data.careerSlug ? String(data.careerSlug) : null,
        careerTitle: data.careerTitle ? String(data.careerTitle) : null,
        title: String(data.title || "Career Coaching Session"),
        lastMessagePreview: String(
          data.lastMessagePreview || msgs[msgs.length - 1]?.content?.slice(0, 100) || ""
        ),
        messageCount: Number(data.messageCount || msgs.length),
        messages: msgs,
        updatedAtMs: Math.max(parseTsMs(data.updatedAt), parseTsMs(data.createdAt)),
      });
    });
  }
  chats.sort((a, b) => b.updatedAtMs - a.updatedAtMs);

  return {
    assessments,
    chats,
    examStrengths: sw.strengths,
    examWeaknesses: sw.weaknesses,
    cgpaRecord,
  };
}

export async function fetchAssessmentDossiers(
  uid: string,
  assessmentId: string
): Promise<Record<string, CareerDossierV2>> {
  const db = getFirebaseDb();
  const snap = await getDocs(
    collection(db, "users", uid, "career_assessments", assessmentId, "dossiers")
  ).catch(() => null);
  const map: Record<string, CareerDossierV2> = {};
  if (snap) {
    snap.docs.forEach((d) => {
      const data = d.data() || {};
      const dossier = (data.dossier || data) as CareerDossierV2;
      if (dossier && dossier.overview) {
        map[d.id] = dossier;
      }
    });
  }
  return map;
}

export async function callRunCareerAssessmentV2(payload: {
  stage: CareerTrackStage;
  answers: Record<string, unknown>;
}): Promise<{
  ok: boolean;
  assessmentId: string;
  stage: CareerTrackStage;
  country: string;
  result: CareerAssessmentResultV2;
}> {
  const fn = callCloudFunction<
    typeof payload,
    {
      ok: boolean;
      assessmentId: string;
      stage: CareerTrackStage;
      country: string;
      result: CareerAssessmentResultV2;
    }
  >("runCareerAssessmentV2");
  const res = await fn(payload);
  return res.data;
}

export async function callGenerateCareerDossierV2(payload: {
  assessmentId: string;
  careerSlug: string;
  careerTitle: string;
  force?: boolean;
}): Promise<{
  ok: boolean;
  cached: boolean;
  slug: string;
  dossier: CareerDossierV2;
}> {
  const fn = callCloudFunction<
    typeof payload,
    { ok: boolean; cached: boolean; slug: string; dossier: CareerDossierV2 }
  >("generateCareerDossierV2");
  const res = await fn(payload);
  return res.data;
}

export async function callChatCareerCoachV2(payload: {
  chatId?: string;
  chatMode?: "general" | "report";
  stage?: CareerTrackStage;
  assessmentId?: string | null;
  careerSlug?: string | null;
  careerTitle?: string | null;
  message: string;
}): Promise<{
  ok: boolean;
  chatId: string;
  chatMode?: "general" | "report";
  title: string;
  reply: CareerChatMessage;
}> {
  const fn = callCloudFunction<
    typeof payload,
    {
      ok: boolean;
      chatId: string;
      chatMode?: "general" | "report";
      title: string;
      reply: CareerChatMessage;
    }
  >("chatCareerCoachV2");
  const res = await fn(payload);
  return res.data;
}

export async function callCreateCareerShareSnapshot(payload: {
  assessmentId: string;
  careerSlug?: string | null;
  revoke?: boolean;
}): Promise<{ ok: boolean; shareId?: string; sharePath?: string; revoked?: boolean }> {
  const fn = callCloudFunction<
    typeof payload,
    { ok: boolean; shareId?: string; sharePath?: string; revoked?: boolean }
  >("createCareerShareSnapshot");
  const res = await fn(payload);
  return res.data;
}

export async function callGetSharedCareerReport(
  shareId: string
): Promise<{ ok: boolean; report: SharedCareerReportSnapshot }> {
  const fn = callCloudFunction<
    { shareId: string },
    { ok: boolean; report: SharedCareerReportSnapshot }
  >("getSharedCareerReport");
  const res = await fn({ shareId });
  return res.data;
}

export async function callExportCareerReportPdfV2(payload: {
  assessmentId: string;
  careerSlug?: string | null;
}): Promise<{ ok: boolean; pdfUrl: string }> {
  const fn = callCloudFunction<typeof payload, { ok: boolean; pdfUrl: string }>(
    "exportCareerReportPdf"
  );
  const res = await fn(payload);
  return res.data;
}

export async function toggleRoadmapMilestone(params: {
  uid: string;
  assessmentId: string;
  milestoneKey: string;
  completed: boolean;
}): Promise<void> {
  const db = getFirebaseDb();
  await updateDoc(
    doc(db, "users", params.uid, "career_assessments", params.assessmentId),
    {
      [`roadmapProgress.${params.milestoneKey}`]: params.completed,
      updatedAt: serverTimestamp(),
    }
  );
}

export async function adoptCareerSelection(params: {
  uid: string;
  stage: CareerTrackStage;
  careerTitle: string;
  recommendedStream?: string | null;
}): Promise<void> {
  const db = getFirebaseDb();
  const patch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (params.stage === "jss") {
    patch.careerPathChoice = params.careerTitle;
    if (params.recommendedStream) {
      patch.academicStream = params.recommendedStream;
    }
  } else if (params.stage === "ss") {
    patch.careerPathChoice = params.careerTitle;
  } else if (params.stage === "undergraduate") {
    patch.specialization = params.careerTitle;
  } else {
    patch.targetRole = params.careerTitle;
    patch.specialization = params.careerTitle;
  }
  await setDoc(doc(db, "users", params.uid), patch, { merge: true });
}

export async function deleteCareerAssessment(uid: string, assessmentId: string): Promise<void> {
  const db = getFirebaseDb();
  await deleteDoc(doc(db, "users", uid, "career_assessments", assessmentId));
}

export async function deleteCareerChatThread(uid: string, chatId: string): Promise<void> {
  const db = getFirebaseDb();
  await deleteDoc(doc(db, "users", uid, "career_chats", chatId));
}

export async function fetchCareerMatchesEcosystem(keywords: string[]): Promise<{
  mentors: MentorProfile[];
  opportunities: OpportunityItem[];
}> {
  const db = getFirebaseDb();
  const cleanKws = keywords
    .flatMap((k) => k.toLowerCase().split(/[\s,/&\-]+/))
    .filter((w) => w.length >= 3 && !["and", "the", "for", "with", "from", "into"].includes(w));

  const [mentorSnap, oppSnap] = await Promise.all([
    getDocs(query(collection(db, "mentors"), limit(30))).catch(() => null),
    getDocs(query(collection(db, "opportunities"), limit(40))).catch(() => null),
  ]);

  const mentors: Array<{ item: MentorProfile; score: number }> = [];
  if (mentorSnap) {
    mentorSnap.docs.forEach((d) => {
      const data = d.data() || {};
      const m: MentorProfile = {
        id: d.id,
        fullName: String(data.fullName || data.name || "Verified Mentor"),
        title: data.title ? String(data.title) : undefined,
        currentJobTitle: data.currentJobTitle ? String(data.currentJobTitle) : undefined,
        professionalField: data.professionalField ? String(data.professionalField) : undefined,
        company: data.company ? String(data.company) : undefined,
        bio: String(data.bio || ""),
        expertise: Array.isArray(data.expertise) ? data.expertise.map(String) : [],
        fieldsOfExpertise: Array.isArray(data.fieldsOfExpertise)
          ? data.fieldsOfExpertise.map(String)
          : [],
        country: data.country ? String(data.country) : undefined,
        profileImage: data.profileImage ? String(data.profileImage) : undefined,
        photoUrl: data.photoUrl ? String(data.photoUrl) : undefined,
        verified: Boolean(data.verified),
        rating: typeof data.rating === "number" ? data.rating : undefined,
      };
      const hay = [
        m.title,
        m.currentJobTitle,
        m.professionalField,
        m.company,
        m.bio,
        ...m.expertise,
        ...(m.fieldsOfExpertise || []),
      ]
        .join(" ")
        .toLowerCase();
      let score = m.verified ? 1 : 0;
      cleanKws.forEach((kw) => {
        if (hay.includes(kw)) score += 3;
      });
      if (score >= 3) mentors.push({ item: m, score });
    });
  }

  const opportunities: Array<{ item: OpportunityItem; score: number }> = [];
  if (oppSnap) {
    oppSnap.docs.forEach((d) => {
      const data = d.data() || {};
      const status = String(data.status || "active").toLowerCase();
      if (status === "closed" || status === "archived") return;
      const opp: OpportunityItem = {
        id: d.id,
        title: String(data.title || "Opportunity"),
        description: String(data.description || ""),
        organization: data.organization ? String(data.organization) : undefined,
        country: data.country ? String(data.country) : undefined,
        category: data.category ? String(data.category) : undefined,
        type: data.type ? String(data.type) : undefined,
        fundingType: data.fundingType ? String(data.fundingType) : undefined,
        fieldOfStudy: Array.isArray(data.fieldOfStudy) ? data.fieldOfStudy.map(String) : [],
        applicationLink: data.applicationLink ? String(data.applicationLink) : undefined,
      };
      const hay = [
        opp.title,
        opp.description,
        opp.category,
        opp.type,
        ...(opp.fieldOfStudy || []),
      ]
        .join(" ")
        .toLowerCase();
      let score = 0;
      cleanKws.forEach((kw) => {
        if (hay.includes(kw)) score += 3;
      });
      if (score >= 3) opportunities.push({ item: opp, score });
    });
  }

  mentors.sort((a, b) => b.score - a.score);
  opportunities.sort((a, b) => b.score - a.score);

  return {
    mentors: mentors.slice(0, 3).map((x) => x.item),
    opportunities: opportunities.slice(0, 3).map((x) => x.item),
  };
}

export async function fetchUserLatestCareerSummary(uid: string): Promise<{
  assessmentId: string;
  stage: CareerTrackStage;
  archetype?: string;
  topMatchTitle: string;
  topMatchScore: number;
  recommendedStream?: string | null;
  backupStream?: string | null;
} | null> {
  const db = getFirebaseDb();
  const snap = await getDoc(doc(db, "users", uid)).catch(() => null);
  if (!snap || !snap.exists()) return null;
  const summary = snap.data()?.latestCareerSummary as Record<string, unknown> | undefined;
  if (!summary || !summary.topMatchTitle) return null;
  return {
    assessmentId: String(summary.assessmentId || ""),
    stage: mapRawStage(summary.stage),
    archetype: summary.archetype ? String(summary.archetype) : undefined,
    topMatchTitle: String(summary.topMatchTitle),
    topMatchScore: Number(summary.topMatchScore || 90),
    recommendedStream: summary.recommendedStream ? String(summary.recommendedStream) : null,
    backupStream: summary.backupStream ? String(summary.backupStream) : null,
  };
}
