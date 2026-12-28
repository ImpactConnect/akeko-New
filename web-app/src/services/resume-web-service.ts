"use client";

import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from "firebase/firestore";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import {
  callCloudFunction,
  getFirebaseDb,
  getFirebaseStorage,
} from "@/lib/firebase/client";
import type { AkekoUser } from "@/types/models";
import { normalizeEducationLevel } from "@/config/experience-tracks";
import { fetchCgpaRecord } from "@/services/powerups-web-service";
import { fetchUserLatestCareerSummary } from "@/services/career-web-service";
import { uploadAndExtractStudyDocument } from "@/services/tutor-web-service";

export type ResumeTemplateId =
  | "executive"
  | "modern"
  | "sidebar"
  | "minimal"
  | "academic";

export type ResumeDocumentMode = "job" | "internship" | "scholarship";

export interface ResumeExperienceEntry {
  id: string;
  title: string;
  company: string;
  period: string;
  bullets: string;
}

export interface ResumeProjectEntry {
  id: string;
  name: string;
  technologies: string;
  link?: string;
  description: string;
}

export interface ResumeEducationEntry {
  id: string;
  degree: string;
  institution: string;
  year: string;
  gpa?: string;
}

export interface ResumeCertificationEntry {
  id: string;
  name: string;
  issuer: string;
  date: string;
}

export interface WebResumeDocument {
  id: string;
  userId?: string;
  title: string;
  template: ResumeTemplateId;
  documentMode?: ResumeDocumentMode;
  density?: "standard" | "compact";
  isPublic?: boolean;
  viewsCount?: number;
  fullName: string;
  headline: string;
  email: string;
  phone: string;
  location: string;
  linkedin?: string;
  portfolioUrl?: string;
  photoUrl?: string;
  summary: string;
  experience: ResumeExperienceEntry[];
  projects: ResumeProjectEntry[];
  education: ResumeEducationEntry[];
  skills: string[];
  softSkills: string[];
  languages: string[];
  certifications: ResumeCertificationEntry[];
  achievements: string[];
  targetJobTitle?: string;
  targetCompany?: string;
  targetJobDescription?: string;
  sourceJobUrl?: string;
  atsScore?: number;
}

export interface ExtractedJobPosting {
  jobTitle: string;
  company: string;
  location: string;
  opportunityType: string;
  seniority: string;
  deadline: string;
  requiredSkills: string[];
  preferredSkills: string[];
  keyResponsibilities: string[];
  qualifications: string[];
  cleanJobDescription: string;
}

export interface TailoredResumePayload {
  headline: string;
  summary: string;
  experience: ResumeExperienceEntry[];
  projects: ResumeProjectEntry[];
  skills: string[];
  softSkills: string[];
  achievements: string[];
  projectedAtsScore: number;
  matchedKeywords: string[];
  missingSkillGaps: string[];
  tailoringNotes: string[];
}

export interface CandidatePositioningKit {
  coverLetter: string;
  statementOfPurpose: string;
  linkedinHeadline: string;
  linkedinAbout: string;
  coldOutreachMessage: string;
  elevatorPitch: string;
}

export const DEFAULT_RESUME_DRAFT: WebResumeDocument = {
  id: "",
  title: "My Master Resume",
  template: "executive",
  documentMode: "job",
  density: "standard",
  isPublic: false,
  viewsCount: 0,
  fullName: "",
  headline: "",
  email: "",
  phone: "",
  location: "",
  linkedin: "",
  portfolioUrl: "",
  photoUrl: "",
  summary: "",
  experience: [],
  projects: [],
  education: [],
  skills: [],
  softSkills: [],
  languages: ["English"],
  certifications: [],
  achievements: [],
  targetJobTitle: "",
  targetCompany: "",
  targetJobDescription: "",
  sourceJobUrl: "",
};

/**
 * Creates a clean, stage-aware resume draft using ONLY the authenticated user's
 * real Akeko+ profile — zero hardcoded demo personas or fake social links.
 */
export function createProfileResumeDraft(
  profile: AkekoUser | null | undefined,
  overrides?: {
    targetRole?: string | null;
    targetCompany?: string | null;
    targetJobDescription?: string | null;
    sourceJobUrl?: string | null;
    documentMode?: ResumeDocumentMode;
  }
): WebResumeDocument {
  const level = profile?.educationLevel
    ? normalizeEducationLevel(profile.educationLevel)
    : "Undergraduate";

  const inferredMode: ResumeDocumentMode =
    overrides?.documentMode ||
    (level === "Secondary"
      ? "scholarship"
      : level === "Undergraduate"
        ? "internship"
        : "job");

  const inferredTemplate: ResumeTemplateId =
    inferredMode === "scholarship"
      ? "academic"
      : inferredMode === "internship"
        ? "modern"
        : "executive";

  const location = [profile?.city, profile?.state, profile?.country]
    .filter(Boolean)
    .join(", ");

  const targetRole = overrides?.targetRole || profile?.targetRole || "";
  const fullName = profile?.fullName || profile?.displayName || "";

  let headline = "";
  if (targetRole) {
    headline =
      inferredMode === "scholarship"
        ? `${profile?.currentClass || "High School"} Scholar · Aspiring ${targetRole}`
        : `Aspiring ${targetRole}`;
  } else if (level === "Secondary") {
    headline = [profile?.currentClass, profile?.academicStream ? `${profile.academicStream} Track` : ""]
      .filter(Boolean)
      .join(" · ");
  } else if (level === "Undergraduate") {
    headline = [
      profile?.currentLevel ? `${profile.currentLevel} Undergraduate` : "",
      profile?.discipline || profile?.course || profile?.specialization,
    ]
      .filter(Boolean)
      .join(" · ");
  } else {
    headline =
      profile?.currentJobTitle ||
      profile?.specialization ||
      profile?.discipline ||
      "";
  }

  const realSkills =
    profile?.skills && profile.skills.length > 0
      ? profile.skills
      : level === "Undergraduate" && profile?.currentCourses?.length
        ? profile.currentCourses.slice(0, 6)
        : level === "Secondary" && profile?.currentSubjects?.length
          ? profile.currentSubjects.slice(0, 6)
          : [];

  const eduEntry: ResumeEducationEntry | null =
    level === "Secondary"
      ? {
          id: "edu-1",
          degree: [
            profile?.currentClass || "Senior Secondary Certificate (WAEC / NECO)",
            profile?.academicStream ? `${profile.academicStream} Stream` : "",
          ]
            .filter(Boolean)
            .join(" — "),
          institution: profile?.institution || "",
          year: profile?.expectedGraduationYear || "",
          gpa: "",
        }
      : profile?.institution || profile?.discipline || profile?.course
        ? {
            id: "edu-1",
            degree: [
              profile?.highestQualification || (level === "Undergraduate" ? "B.Sc." : "Bachelor's Degree"),
              profile?.discipline || profile?.course,
            ]
              .filter(Boolean)
              .join(" in "),
            institution: profile?.institution || "",
            year: profile?.expectedGraduationYear || "",
            gpa: "",
          }
        : null;

  const defaultTitle =
    overrides?.targetCompany && targetRole
      ? `${overrides.targetCompany} — ${targetRole}`
      : inferredMode === "scholarship"
        ? "Scholarship & Admissions Student CV"
        : inferredMode === "internship"
          ? "SIWES & Internship Master CV"
          : "Master Professional Resume";

  return {
    ...DEFAULT_RESUME_DRAFT,
    title: defaultTitle,
    template: inferredTemplate,
    documentMode: inferredMode,
    fullName,
    headline,
    email: profile?.email || "",
    phone: "",
    location,
    linkedin: "",
    portfolioUrl: "",
    photoUrl: profile?.photoURL || "",
    summary: "",
    experience: [],
    projects: [],
    education: eduEntry ? [eduEntry] : [],
    skills: realSkills,
    softSkills:
      inferredMode === "scholarship"
        ? ["Academic Research", "Leadership", "Public Speaking", "Teamwork"]
        : ["Problem Solving", "Communication", "Collaboration"],
    languages: ["English"],
    certifications: [],
    achievements: [],
    targetJobTitle: targetRole,
    targetCompany: overrides?.targetCompany || "",
    targetJobDescription: overrides?.targetJobDescription || "",
    sourceJobUrl: overrides?.sourceJobUrl || "",
  };
}

function normalizeTemplate(raw: unknown): ResumeTemplateId {
  const s = String(raw || "executive");
  if (s === "modern" || s === "sidebar" || s === "minimal" || s === "academic") return s;
  return "executive";
}

export async function listUserResumes(uid: string): Promise<WebResumeDocument[]> {
  const db = getFirebaseDb();
  const q = query(
    collection(db, "resumes"),
    where("userId", "==", uid),
    orderBy("updatedAt", "desc"),
    limit(20)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => {
    const data = d.data();
    const contact = (data.contactInfo as Record<string, string>) || {};
    const expRaw = Array.isArray(data.experience) ? data.experience : [];
    const projRaw = Array.isArray(data.projects) ? data.projects : [];
    const eduRaw = Array.isArray(data.education) ? data.education : [];
    const certRaw = Array.isArray(data.certifications) ? data.certifications : [];

    // Support both flat string[] and legacy nested { technical, soft, languages }
    const rawSkills = data.skills;
    const skills: string[] = Array.isArray(rawSkills)
      ? rawSkills.map(String).filter(Boolean)
      : Array.isArray(rawSkills?.technical)
        ? rawSkills.technical.map(String).filter(Boolean)
        : [];
    const softSkills: string[] = Array.isArray(data.softSkills)
      ? data.softSkills.map(String).filter(Boolean)
      : Array.isArray(rawSkills?.soft)
        ? rawSkills.soft.map(String).filter(Boolean)
        : [];
    const languages: string[] = Array.isArray(data.languages)
      ? data.languages.map(String).filter(Boolean)
      : Array.isArray(rawSkills?.languages)
        ? rawSkills.languages.map(String).filter(Boolean)
        : [];

    return {
      id: d.id,
      userId: String(data.userId || uid),
      title: String(data.title || data.targetJobTitle || "My Resume"),
      template: normalizeTemplate(data.template),
      documentMode:
        data.documentMode === "scholarship" || data.documentMode === "internship"
          ? data.documentMode
          : "job",
      density: data.density === "compact" ? "compact" : "standard",
      isPublic: Boolean(data.isPublic),
      viewsCount: typeof data.viewsCount === "number" ? data.viewsCount : 0,
      fullName: String(data.fullName || ""),
      headline: String(data.headline || data.targetJobTitle || ""),
      email: String(data.email || contact.email || ""),
      phone: String(data.phone || contact.phone || ""),
      location: String(data.location || contact.location || ""),
      linkedin: String(data.linkedin || contact.linkedin || ""),
      portfolioUrl: String(data.portfolioUrl || contact.portfolio || ""),
      photoUrl: String(data.photoUrl || contact.photoUrl || ""),
      summary: String(data.summary || ""),
      experience: expRaw.map((e: Record<string, unknown>, idx: number) => ({
        id: String(e.id || `exp-${idx}`),
        title: String(e.title || e.role || ""),
        company: String(e.company || e.organization || ""),
        period: String(e.period || e.duration || e.dates || ""),
        bullets: Array.isArray(e.bullets)
          ? e.bullets.map((b) => `• ${String(b)}`).join("\n")
          : String(e.bullets || e.description || e.responsibilities || ""),
      })),
      projects: projRaw.map((p: Record<string, unknown>, idx: number) => ({
        id: String(p.id || `proj-${idx}`),
        name: String(p.name || p.title || ""),
        technologies: Array.isArray(p.technologies)
          ? p.technologies.map(String).join(", ")
          : String(p.technologies || ""),
        link: p.link || p.url ? String(p.link || p.url) : "",
        description: String(p.description || p.bullets || ""),
      })),
      education: eduRaw.map((e: Record<string, unknown>, idx: number) => ({
        id: String(e.id || `edu-${idx}`),
        degree: String(e.degree || e.program || ""),
        institution: String(e.institution || e.school || ""),
        year: String(e.year || e.graduationYear || ""),
        gpa: e.gpa ? String(e.gpa) : "",
      })),
      skills,
      softSkills,
      languages,
      certifications: certRaw.map((c: Record<string, unknown>, idx: number) => ({
        id: String(c.id || `cert-${idx}`),
        name: String(c.name || ""),
        issuer: String(c.issuer || ""),
        date: String(c.date || ""),
      })),
      achievements: Array.isArray(data.achievements)
        ? data.achievements.map(String).filter(Boolean)
        : [],
      targetJobTitle: data.targetJobTitle ? String(data.targetJobTitle) : "",
      targetCompany: data.targetCompany ? String(data.targetCompany) : "",
      targetJobDescription: data.targetJobDescription
        ? String(data.targetJobDescription)
        : "",
      sourceJobUrl: data.sourceJobUrl ? String(data.sourceJobUrl) : "",
      atsScore: typeof data.atsScore === "number" ? data.atsScore : undefined,
    };
  });
}

export async function saveUserResume(
  uid: string,
  resume: WebResumeDocument
): Promise<string> {
  const db = getFirebaseDb();
  const docRef = resume.id
    ? doc(db, "resumes", resume.id)
    : doc(collection(db, "resumes"));

  await setDoc(
    docRef,
    {
      userId: uid,
      uid,
      title: resume.title || `${resume.fullName || "My"} Resume`,
      template: resume.template,
      documentMode: resume.documentMode || "job",
      density: resume.density || "standard",
      isPublic: Boolean(resume.isPublic),
      fullName: resume.fullName,
      headline: resume.headline,
      email: resume.email,
      phone: resume.phone,
      location: resume.location,
      linkedin: resume.linkedin || "",
      portfolioUrl: resume.portfolioUrl || "",
      photoUrl: resume.photoUrl || "",
      contactInfo: {
        email: resume.email,
        phone: resume.phone,
        location: resume.location,
        linkedin: resume.linkedin || "",
        portfolio: resume.portfolioUrl || "",
        photoUrl: resume.photoUrl || "",
      },
      summary: resume.summary,
      experience: resume.experience,
      projects: resume.projects || [],
      education: resume.education,
      skills: resume.skills,
      softSkills: resume.softSkills || [],
      languages: resume.languages || [],
      certifications: resume.certifications || [],
      achievements: resume.achievements,
      target: {
        titles: resume.targetJobTitle ? [resume.targetJobTitle] : [],
        company: resume.targetCompany || "",
      },
      targetJobTitle: resume.targetJobTitle || "",
      targetCompany: resume.targetCompany || "",
      targetJobDescription: resume.targetJobDescription || "",
      jobDescription: resume.targetJobDescription || "",
      sourceJobUrl: resume.sourceJobUrl || "",
      ...(typeof resume.atsScore === "number" ? { atsScore: resume.atsScore } : {}),
      updatedAt: serverTimestamp(),
      ...(resume.id ? {} : { createdAt: serverTimestamp() }),
    },
    { merge: true }
  );

  return docRef.id;
}

export async function deleteUserResume(resumeId: string): Promise<void> {
  const db = getFirebaseDb();
  await deleteDoc(doc(db, "resumes", resumeId));
}

export async function uploadResumePhoto(uid: string, file: File): Promise<string> {
  const storage = getFirebaseStorage();
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const path = `profile_pictures/resume_${uid}_${Date.now()}_${safeName}`;
  const storageRef = ref(storage, path);
  await uploadBytes(storageRef, file, { contentType: file.type || "image/jpeg" });
  return await getDownloadURL(storageRef);
}

/**
 * Pulls live CGPA & Career Advisor insights to 1-click enrich the student's resume.
 */
export async function fetchResumeEcosystemContext(uid: string): Promise<{
  cgpaText: string | null;
  cgpaCourses: string[];
  careerTopMatch: string | null;
  careerArchetype: string | null;
}> {
  const [cgpaRes, careerRes] = await Promise.allSettled([
    fetchCgpaRecord(uid),
    fetchUserLatestCareerSummary(uid),
  ]);

  let cgpaText: string | null = null;
  let cgpaCourses: string[] = [];
  if (cgpaRes.status === "fulfilled" && cgpaRes.value) {
    const rec = cgpaRes.value;
    if (rec.priorCgpa > 0) {
      const honours =
        rec.scale === "5.0"
          ? rec.priorCgpa >= 4.5
            ? "First Class Honours"
            : rec.priorCgpa >= 3.5
              ? "Second Class Upper (2:1)"
              : ""
          : rec.priorCgpa >= 3.6
            ? "First Class Honours"
            : "";
      cgpaText = `${rec.priorCgpa.toFixed(2)} / ${rec.scale}${honours ? ` (${honours})` : ""}`;
    }
    cgpaCourses = rec.courses.map((c) => c.code).filter(Boolean);
  }

  const career = careerRes.status === "fulfilled" ? careerRes.value : null;
  return {
    cgpaText,
    cgpaCourses,
    careerTopMatch: career?.topMatchTitle || null,
    careerArchetype: career?.archetype || null,
  };
}

// ==================== RESUME STUDIO V2 AI CALLABLES ====================

export async function callExtractJobFromUrl(url: string): Promise<{
  ok: boolean;
  blocked?: boolean;
  message?: string;
  sourceUrl?: string;
  extracted?: ExtractedJobPosting;
}> {
  const fn = callCloudFunction<
    { url: string },
    {
      ok: boolean;
      blocked?: boolean;
      message?: string;
      sourceUrl?: string;
      extracted?: ExtractedJobPosting;
    }
  >("extractJobPostingFromUrl");
  const res = await fn({ url });
  return res.data;
}

export async function callTailorResumeForOpening(payload: {
  resume: WebResumeDocument;
  jobTitle: string;
  company: string;
  jobDescription: string;
  opportunityType?: string;
  sourceUrl?: string;
}): Promise<TailoredResumePayload> {
  const fn = callCloudFunction<
    typeof payload,
    { ok: boolean; tailored: TailoredResumePayload }
  >("tailorResumeForOpening");
  const res = await fn(payload);
  return res.data.tailored;
}

export async function callParseUploadedResume(payload: {
  resumeText: string;
  targetRole?: string;
  targetCompany?: string;
  jobDescription?: string;
  optimizeBullets?: boolean;
}): Promise<Partial<WebResumeDocument> & { importSummary?: string }> {
  const fn = callCloudFunction<
    typeof payload,
    { ok: boolean; parsed: Partial<WebResumeDocument> & { importSummary?: string } }
  >("parseAndOptimizeUploadedResume");
  const res = await fn(payload);
  return res.data.parsed;
}

export async function extractTextFromResumeFile(uid: string, file: File): Promise<string> {
  // Plain text files can be read directly on client
  if (file.type === "text/plain" || file.name.toLowerCase().endsWith(".txt")) {
    return await file.text();
  }
  const { extractedText } = await uploadAndExtractStudyDocument({ uid, file });
  return extractedText;
}

export async function callGeneratePositioningKit(payload: {
  resume: WebResumeDocument;
  jobTitle: string;
  company: string;
  jobDescription: string;
  opportunityType?: string;
  tone?: string;
}): Promise<CandidatePositioningKit> {
  const fn = callCloudFunction<
    typeof payload,
    { ok: boolean; kit: CandidatePositioningKit }
  >("generateCandidatePositioningKit");
  const res = await fn(payload);
  return res.data.kit;
}

export async function callChatResumeCoachV2(payload: {
  resume: WebResumeDocument;
  message: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
  stageLabel?: string;
}): Promise<string> {
  const fn = callCloudFunction<typeof payload, { ok: boolean; reply: string }>(
    "chatResumeCoachV2"
  );
  const res = await fn(payload);
  return res.data.reply;
}

export interface AiGeneratedDraftPayload {
  headline: string;
  summary: string;
  experience: ResumeExperienceEntry[];
  projects: ResumeProjectEntry[];
  education: ResumeEducationEntry[];
  skills: string[];
  softSkills: string[];
  languages: string[];
  certifications: ResumeCertificationEntry[];
  achievements: string[];
  estimatedAtsScore: number;
  coachingTips: string[];
}

export async function callGenerateAiResumeFromScratch(payload: {
  fullName: string;
  email: string;
  phone?: string;
  location?: string;
  linkedin?: string;
  portfolioUrl?: string;
  stageLabel?: string;
  documentMode: ResumeDocumentMode;
  targetRole?: string;
  targetCompany?: string;
  experienceLevel: "student_no_exp" | "intern_entry" | "graduate_mid";
  rawBackgroundNotes: string;
  educationSummary?: string;
  existingSkills?: string[];
  jobDescription?: string;
}): Promise<AiGeneratedDraftPayload> {
  const fn = callCloudFunction<
    typeof payload,
    { ok: boolean; generated: AiGeneratedDraftPayload }
  >("generateAiResumeFromScratch");
  const res = await fn(payload);
  return res.data.generated;
}

export type ResumeFinetuneFocus =
  | "recruiter_polish"
  | "quantify_impact"
  | "ats_keywords"
  | "executive_tight"
  | "scholarship_focus"
  | "custom";

export interface ResumeFinetuneResult {
  scoreBefore: number;
  scoreAfter: number;
  recruiterVerdict: string;
  headline: string;
  summary: string;
  experience: ResumeExperienceEntry[];
  projects: ResumeProjectEntry[];
  skills: string[];
  softSkills: string[];
  achievements: string[];
  sectionNotes: Array<{ section: string; improvement: string }>;
}

export async function callFinetuneEntireResumeDraft(payload: {
  resume: WebResumeDocument;
  focusPreset: ResumeFinetuneFocus;
  customInstruction?: string;
  targetRole?: string;
  targetCompany?: string;
  jobDescription?: string;
}): Promise<ResumeFinetuneResult> {
  const fn = callCloudFunction<
    typeof payload,
    { ok: boolean; result: ResumeFinetuneResult }
  >("finetuneEntireResumeDraft");
  const res = await fn(payload);
  return res.data.result;
}
