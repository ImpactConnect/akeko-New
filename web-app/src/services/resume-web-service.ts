"use client";

import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase/client";

export interface ResumeExperienceEntry {
  id: string;
  title: string;
  company: string;
  period: string;
  bullets: string;
}

export interface ResumeEducationEntry {
  id: string;
  degree: string;
  institution: string;
  year: string;
  gpa?: string;
}

export interface WebResumeDocument {
  id: string;
  userId?: string;
  title: string;
  template: "executive" | "modern" | "minimal";
  isPublic?: boolean;
  fullName: string;
  headline: string;
  email: string;
  phone: string;
  location: string;
  linkedin?: string;
  portfolioUrl?: string;
  summary: string;
  experience: ResumeExperienceEntry[];
  education: ResumeEducationEntry[];
  skills: string[];
  achievements: string[];
  targetJobTitle?: string;
  targetCompany?: string;
  targetJobDescription?: string;
  atsScore?: number;
}

export const DEFAULT_RESUME_DRAFT: WebResumeDocument = {
  id: "",
  title: "Software Engineering Intern CV",
  template: "executive",
  isPublic: false,
  fullName: "Amina Bello",
  headline: "Final-Year Computer Science Scholar · Full-Stack & AI Builder",
  email: "amina.bello@email.com",
  phone: "+234 803 000 0000",
  location: "Kaduna, Nigeria",
  linkedin: "linkedin.com/in/aminabello",
  portfolioUrl: "github.com/aminabello",
  summary:
    "Results-driven Computer Science undergraduate building scalable web and mobile applications with TypeScript, Next.js, Flutter, and Firebase. Passionate about high-impact African EdTech and fintech products.",
  experience: [
    {
      id: "exp-1",
      title: "Software Engineering Intern",
      company: "ImpactTech Solutions",
      period: "May 2025 – Nov 2025",
      bullets:
        "• Engineered responsive student dashboards serving 2,500+ WAEC & JAMB learners.\n• Optimized Firestore composite queries, reducing page load latency by 38%.\n• Collaborated with designers to ship dark-mode accessibility across 14 screens.",
    },
  ],
  education: [
    {
      id: "edu-1",
      degree: "B.Sc. Computer Science",
      institution: "Ahmadu Bello University, Zaria",
      year: "Expected 2026",
      gpa: "4.42 / 5.00 (First Class Honours)",
    },
  ],
  skills: ["TypeScript", "Next.js", "React", "Flutter", "Firebase", "Python", "SQL", "Git"],
  achievements: [
    "Finalist, National University AI Innovation Challenge (2025)",
    "Lead Organizer, Campus Google Developer Student Club",
  ],
  targetJobTitle: "Junior Full-Stack Software Engineer",
  targetCompany: "Paystack",
  targetJobDescription:
    "We are looking for a Junior Full-Stack Software Engineer with strong TypeScript, React/Next.js, REST APIs, database optimization, automated testing, and clear technical communication skills.",
};

export async function listUserResumes(uid: string): Promise<WebResumeDocument[]> {
  const db = getFirebaseDb();
  const q = query(
    collection(db, "resumes"),
    where("userId", "==", uid),
    orderBy("updatedAt", "desc"),
    limit(15)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => {
    const data = d.data();
    const contact = (data.contactInfo as Record<string, string>) || {};
    const expRaw = Array.isArray(data.experience) ? data.experience : [];
    const eduRaw = Array.isArray(data.education) ? data.education : [];

    return {
      id: d.id,
      userId: String(data.userId || uid),
      title: String(data.title || data.targetJobTitle || "My Resume"),
      template:
        data.template === "modern" || data.template === "minimal"
          ? data.template
          : "executive",
      isPublic: Boolean(data.isPublic),
      fullName: String(data.fullName || ""),
      headline: String(data.headline || data.targetJobTitle || ""),
      email: String(data.email || contact.email || ""),
      phone: String(data.phone || contact.phone || ""),
      location: String(data.location || contact.location || ""),
      linkedin: String(data.linkedin || contact.linkedin || ""),
      portfolioUrl: String(data.portfolioUrl || contact.portfolio || ""),
      summary: String(data.summary || ""),
      experience:
        expRaw.length > 0
          ? expRaw.map((e: Record<string, unknown>, idx: number) => ({
              id: String(e.id || `exp-${idx}`),
              title: String(e.title || e.role || ""),
              company: String(e.company || e.organization || ""),
              period: String(e.period || e.duration || e.dates || ""),
              bullets: Array.isArray(e.bullets)
                ? e.bullets.map((b) => `• ${String(b)}`).join("\n")
                : String(e.bullets || e.description || ""),
            }))
          : DEFAULT_RESUME_DRAFT.experience,
      education:
        eduRaw.length > 0
          ? eduRaw.map((e: Record<string, unknown>, idx: number) => ({
              id: String(e.id || `edu-${idx}`),
              degree: String(e.degree || e.program || ""),
              institution: String(e.institution || e.school || ""),
              year: String(e.year || e.graduationYear || ""),
              gpa: e.gpa ? String(e.gpa) : "",
            }))
          : DEFAULT_RESUME_DRAFT.education,
      skills: Array.isArray(data.skills) ? data.skills.map(String) : [],
      achievements: Array.isArray(data.achievements) ? data.achievements.map(String) : [],
      targetJobTitle: data.targetJobTitle ? String(data.targetJobTitle) : "",
      targetCompany: data.targetCompany ? String(data.targetCompany) : "",
      targetJobDescription: data.targetJobDescription
        ? String(data.targetJobDescription)
        : "",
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

  // Persist both flat web fields and mobile-compatible nested keys (contactInfo, jobDescription)
  await setDoc(
    docRef,
    {
      userId: uid,
      uid,
      title: resume.title || `${resume.fullName} Resume`,
      template: resume.template,
      isPublic: Boolean(resume.isPublic),
      fullName: resume.fullName,
      headline: resume.headline,
      email: resume.email,
      phone: resume.phone,
      location: resume.location,
      linkedin: resume.linkedin || "",
      portfolioUrl: resume.portfolioUrl || "",
      contactInfo: {
        email: resume.email,
        phone: resume.phone,
        location: resume.location,
        linkedin: resume.linkedin || "",
        portfolio: resume.portfolioUrl || "",
      },
      summary: resume.summary,
      experience: resume.experience,
      education: resume.education,
      skills: resume.skills,
      achievements: resume.achievements,
      targetJobTitle: resume.targetJobTitle || "",
      targetCompany: resume.targetCompany || "",
      targetJobDescription: resume.targetJobDescription || "",
      jobDescription: resume.targetJobDescription || "",
      ...(typeof resume.atsScore === "number" ? { atsScore: resume.atsScore } : {}),
      updatedAt: serverTimestamp(),
      ...(resume.id ? {} : { createdAt: serverTimestamp() }),
    },
    { merge: true }
  );

  return docRef.id;
}
