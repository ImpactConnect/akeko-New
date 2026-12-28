import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck, ArrowLeft } from "lucide-react";
import { PublicNavbar } from "@/components/layout/public-navbar";
import { ResumeA4Preview } from "@/components/resume/resume-a4-preview";
import { PublicPortfolioActions } from "@/components/resume/public-portfolio-actions";
import type { ResumeTemplateId, WebResumeDocument } from "@/services/resume-web-service";

const PROJECT_ID = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "akeko-b7b96";

interface FirestoreField {
  stringValue?: string;
  booleanValue?: boolean;
  integerValue?: string;
  arrayValue?: {
    values?: Array<{
      stringValue?: string;
      mapValue?: { fields?: Record<string, { stringValue?: string }> };
    }>;
  };
}

function normalizeTpl(val?: string): ResumeTemplateId {
  if (val === "modern" || val === "sidebar" || val === "minimal" || val === "academic") {
    return val;
  }
  return "executive";
}

async function fetchPublicResume(id: string): Promise<WebResumeDocument | null> {
  try {
    const res = await fetch(
      `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/resumes/${encodeURIComponent(
        id
      )}`,
      { cache: "no-store" }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { fields?: Record<string, FirestoreField> };
    const f = json.fields;
    if (!f || !f.isPublic?.booleanValue) return null;

    const readStrArr = (field?: FirestoreField) =>
      (field?.arrayValue?.values || []).map((v) => v.stringValue || "").filter(Boolean);

    const skills = readStrArr(f.skills);
    const softSkills = readStrArr(f.softSkills);
    const languages = readStrArr(f.languages);
    const achievements = readStrArr(f.achievements);

    const experience = (f.experience?.arrayValue?.values || []).map((v, idx) => ({
      id: `pub-exp-${idx}`,
      title: v.mapValue?.fields?.title?.stringValue || "",
      company: v.mapValue?.fields?.company?.stringValue || "",
      period: v.mapValue?.fields?.period?.stringValue || "",
      bullets: v.mapValue?.fields?.bullets?.stringValue || "",
    }));
    const projects = (f.projects?.arrayValue?.values || []).map((v, idx) => ({
      id: `pub-proj-${idx}`,
      name: v.mapValue?.fields?.name?.stringValue || "",
      technologies: v.mapValue?.fields?.technologies?.stringValue || "",
      link: v.mapValue?.fields?.link?.stringValue || "",
      description: v.mapValue?.fields?.description?.stringValue || "",
    }));
    const education = (f.education?.arrayValue?.values || []).map((v, idx) => ({
      id: `pub-edu-${idx}`,
      degree: v.mapValue?.fields?.degree?.stringValue || "",
      institution: v.mapValue?.fields?.institution?.stringValue || "",
      year: v.mapValue?.fields?.year?.stringValue || "",
      gpa: v.mapValue?.fields?.gpa?.stringValue || "",
    }));
    const certifications = (f.certifications?.arrayValue?.values || []).map((v, idx) => ({
      id: `pub-cert-${idx}`,
      name: v.mapValue?.fields?.name?.stringValue || "",
      issuer: v.mapValue?.fields?.issuer?.stringValue || "",
      date: v.mapValue?.fields?.date?.stringValue || "",
    }));

    return {
      id,
      title: f.title?.stringValue || "Akeko+ Scholar Portfolio",
      template: normalizeTpl(f.template?.stringValue),
      documentMode:
        f.documentMode?.stringValue === "scholarship" ||
        f.documentMode?.stringValue === "internship"
          ? f.documentMode.stringValue
          : "job",
      density: f.density?.stringValue === "compact" ? "compact" : "standard",
      isPublic: true,
      fullName: f.fullName?.stringValue || "Akeko+ Scholar",
      headline: f.headline?.stringValue || "",
      email: f.email?.stringValue || "",
      phone: f.phone?.stringValue || "",
      location: f.location?.stringValue || "",
      linkedin: f.linkedin?.stringValue || "",
      portfolioUrl: f.portfolioUrl?.stringValue || "",
      photoUrl: f.photoUrl?.stringValue || "",
      summary: f.summary?.stringValue || "",
      experience,
      projects,
      education,
      skills,
      softSkills,
      languages,
      certifications,
      achievements,
    };
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const resume = await fetchPublicResume(id);
  if (!resume) {
    return {
      title: "Portfolio Not Publicly Shared",
      robots: { index: false, follow: false },
    };
  }
  const title = resume.headline
    ? `${resume.fullName} — ${resume.headline}`
    : `${resume.fullName} — Verified Portfolio`;
  const description =
    resume.summary?.slice(0, 160) ||
    `View ${resume.fullName}'s verified Akeko+ resume and candidate portfolio.`;
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "profile",
    },
  };
}

export default async function PublicPortfolioPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const resume = await fetchPublicResume(id);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="print:hidden">
        <PublicNavbar />
      </div>
      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-brand"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Built with Akeko+ Resume Studio
          </Link>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-light px-3 py-1 text-xs font-bold text-brand">
            <BadgeCheck className="h-4 w-4" /> Verified Akeko+ Candidate Portfolio
          </span>
        </div>

        {resume ? (
          <div className="space-y-5">
            {/* Recruiter Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4 print:hidden">
              <div>
                <h1 className="font-heading text-base font-extrabold">{resume.fullName}</h1>
                <p className="text-xs text-muted-foreground">
                  {resume.headline || "Candidate Resume & Portfolio"}
                </p>
              </div>
              <PublicPortfolioActions
                resumeId={resume.id}
                email={resume.email}
                linkedin={resume.linkedin}
                portfolioUrl={resume.portfolioUrl}
              />
            </div>

            <ResumeA4Preview resume={resume} />
          </div>
        ) : (
          <div className="rounded-xl border bg-card p-10 text-center space-y-3">
            <h1 className="font-heading text-xl font-extrabold">Portfolio Not Publicly Shared</h1>
            <p className="text-sm text-muted-foreground">
              This Akeko+ resume link is private or does not exist yet. Owners can toggle{" "}
              <strong>Share Portfolio</strong> inside Resume Studio to publish their link.
            </p>
            <Link
              href="/resume"
              className="mt-2 inline-flex rounded-xl bg-brand px-5 py-2.5 text-xs font-bold text-white"
            >
              Build Your Own Free Portfolio
            </Link>
          </div>
        )}
      </main>
    </div>
  );
}
