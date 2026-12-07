import Link from "next/link";
import { BadgeCheck, ArrowLeft } from "lucide-react";
import { PublicNavbar } from "@/components/layout/public-navbar";
import { ResumeA4Preview } from "@/components/resume/resume-a4-preview";
import type { WebResumeDocument } from "@/services/resume-web-service";

const PROJECT_ID = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "akeko-b7b96";

async function fetchPublicResume(id: string): Promise<WebResumeDocument | null> {
  try {
    const res = await fetch(
      `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/resumes/${encodeURIComponent(
        id
      )}`,
      { cache: "no-store" }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      fields?: Record<string, { stringValue?: string; booleanValue?: boolean; arrayValue?: { values?: Array<{ stringValue?: string; mapValue?: { fields?: Record<string, { stringValue?: string }> } }> } }>;
    };
    const f = json.fields;
    if (!f || !f.isPublic?.booleanValue) return null;

    const skills = (f.skills?.arrayValue?.values || [])
      .map((v) => v.stringValue || "")
      .filter(Boolean);
    const achievements = (f.achievements?.arrayValue?.values || [])
      .map((v) => v.stringValue || "")
      .filter(Boolean);
    const experience = (f.experience?.arrayValue?.values || []).map((v, idx) => ({
      id: `pub-exp-${idx}`,
      title: v.mapValue?.fields?.title?.stringValue || "",
      company: v.mapValue?.fields?.company?.stringValue || "",
      period: v.mapValue?.fields?.period?.stringValue || "",
      bullets: v.mapValue?.fields?.bullets?.stringValue || "",
    }));
    const education = (f.education?.arrayValue?.values || []).map((v, idx) => ({
      id: `pub-edu-${idx}`,
      degree: v.mapValue?.fields?.degree?.stringValue || "",
      institution: v.mapValue?.fields?.institution?.stringValue || "",
      year: v.mapValue?.fields?.year?.stringValue || "",
      gpa: v.mapValue?.fields?.gpa?.stringValue || "",
    }));

    return {
      id,
      title: f.title?.stringValue || "Akeko+ Scholar Portfolio",
      template:
        f.template?.stringValue === "modern" || f.template?.stringValue === "minimal"
          ? f.template.stringValue
          : "executive",
      isPublic: true,
      fullName: f.fullName?.stringValue || "Akeko+ Scholar",
      headline: f.headline?.stringValue || "",
      email: f.email?.stringValue || "",
      phone: f.phone?.stringValue || "",
      location: f.location?.stringValue || "",
      linkedin: f.linkedin?.stringValue || "",
      portfolioUrl: f.portfolioUrl?.stringValue || "",
      summary: f.summary?.stringValue || "",
      experience,
      education,
      skills,
      achievements,
    };
  } catch {
    return null;
  }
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
      <PublicNavbar />
      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-brand"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Built with Akeko+ Resume Studio
          </Link>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-light px-3 py-1 text-xs font-bold text-brand">
            <BadgeCheck className="h-4 w-4" /> Public Scholar Portfolio
          </span>
        </div>

        {resume ? (
          <ResumeA4Preview resume={resume} />
        ) : (
          <div className="rounded-3xl border bg-card p-10 text-center space-y-3">
            <h1 className="font-heading text-xl font-extrabold">Portfolio Not Publicly Shared</h1>
            <p className="text-sm text-muted-foreground">
              This Akeko+ resume link is private or does not exist yet. Owners can toggle{" "}
              <strong>Share Link</strong> inside the Resume Studio to publish their portfolio.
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
