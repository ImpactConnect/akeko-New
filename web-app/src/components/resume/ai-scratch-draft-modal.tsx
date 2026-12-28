"use client";

import { useState } from "react";
import { ArrowRight, FileEdit, Loader2, Layers, X } from "lucide-react";
import type { AkekoUser } from "@/types/models";
import {
  callGenerateAiResumeFromScratch,
  type ResumeDocumentMode,
  type WebResumeDocument,
} from "@/services/resume-web-service";

interface AiScratchDraftModalProps {
  open: boolean;
  onClose: () => void;
  uid: string | null;
  profile: AkekoUser | null;
  stageLabel: string;
  baseResume: WebResumeDocument;
  cgpaText: string | null;
  careerTopMatch: string | null;
  onDraftReady: (nextResume: WebResumeDocument, coachingTips: string[]) => void;
  onSkipToManualEditor: () => void;
}

export function AiScratchDraftModal({
  open,
  onClose,
  uid,
  profile,
  stageLabel,
  baseResume,
  cgpaText,
  careerTopMatch,
  onDraftReady,
  onSkipToManualEditor,
}: AiScratchDraftModalProps) {
  const [documentMode, setDocumentMode] = useState<ResumeDocumentMode>(
    baseResume.documentMode || "job"
  );
  const [experienceLevel, setExperienceLevel] = useState<
    "student_no_exp" | "intern_entry" | "graduate_mid"
  >(documentMode === "scholarship" ? "student_no_exp" : "intern_entry");
  const [targetRole, setTargetRole] = useState(
    baseResume.targetJobTitle || careerTopMatch || ""
  );
  const [targetCompany, setTargetCompany] = useState(baseResume.targetCompany || "");
  const [rawNotes, setRawNotes] = useState("");
  const [jobDescription, setJobDescription] = useState("");
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const samplePrompts =
    documentMode === "scholarship"
      ? [
          "SS3 Science student aiming for Engineering scholarship. Strong in Maths & Physics, Maths Olympiad finalist, Science Club president.",
          "First-class Computer Science student, 4.42 CGPA, built a WAEC quiz app, volunteered teaching coding to 40 junior students.",
        ]
      : documentMode === "internship"
        ? [
            "300L Electrical Engineering student seeking SIWES internship. Built solar voltage monitor project, proficient in AutoCAD, Python & Excel.",
            "Computer Science undergraduate, built student study portal in React/Firebase, organized campus tech workshop for 120 students.",
          ]
        : [
            "Business Admin graduate (2:1), completed NYSC at fintech ops team, improved customer onboarding turnaround, skilled in Excel, SQL & CRM.",
            "Junior Software Engineer with React, TypeScript & Node.js internship experience, built 3 full-stack web apps and led 4-person capstone.",
          ];

  const handleGenerate = async () => {
    if (!uid) {
      setError("Please sign in to run AI Resume Draft generation, or click Edit Manually Below.");
      return;
    }
    if (rawNotes.trim().length < 20 && baseResume.skills.length === 0) {
      setError(
        "Tell the AI a few sentences about your school, projects, roles, or strengths so it can craft an authentic draft."
      );
      return;
    }

    setGenerating(true);
    setError(null);
    try {
      const eduSummary = [
        baseResume.education
          .map((e) => `${e.degree} at ${e.institution} (${e.year})`)
          .join("; "),
        cgpaText ? `CGPA: ${cgpaText}` : "",
      ]
        .filter(Boolean)
        .join(" · ");

      const generated = await callGenerateAiResumeFromScratch({
        fullName: baseResume.fullName || profile?.fullName || "Candidate",
        email: baseResume.email || profile?.email || "",
        phone: baseResume.phone,
        location: baseResume.location,
        linkedin: baseResume.linkedin,
        portfolioUrl: baseResume.portfolioUrl,
        stageLabel,
        documentMode,
        targetRole: targetRole.trim(),
        targetCompany: targetCompany.trim(),
        experienceLevel,
        rawBackgroundNotes: rawNotes.trim(),
        educationSummary: eduSummary,
        existingSkills: baseResume.skills,
        jobDescription: jobDescription.trim(),
      });

      const eduWithCgpa =
        generated.education.length > 0
          ? generated.education.map((ed, i) =>
              i === 0 && !ed.gpa && cgpaText ? { ...ed, gpa: cgpaText } : ed
            )
          : baseResume.education;

      const nextDoc: WebResumeDocument = {
        ...baseResume,
        id: "",
        documentMode,
        title: [targetCompany.trim(), targetRole.trim() || "AI Drafted CV"]
          .filter(Boolean)
          .join(" — "),
        headline: generated.headline || baseResume.headline,
        summary: generated.summary,
        experience: generated.experience,
        projects: generated.projects,
        education: eduWithCgpa,
        skills: generated.skills.length > 0 ? generated.skills : baseResume.skills,
        softSkills:
          generated.softSkills.length > 0 ? generated.softSkills : baseResume.softSkills,
        languages: generated.languages,
        certifications: generated.certifications,
        achievements: generated.achievements,
        targetJobTitle: targetRole.trim(),
        targetCompany: targetCompany.trim(),
        targetJobDescription: jobDescription.trim(),
        atsScore: generated.estimatedAtsScore,
      };

      onDraftReady(nextDoc, generated.coachingTips);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not generate AI draft right now.");
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b bg-muted/30 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand hover:bg-brand-dark transition-colors text-white">
              <Layers className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-heading text-base font-extrabold">
                AI Resume Writer — Create from Scratch
              </h2>
              <p className="text-xs text-muted-foreground">
                Share rough notes in plain English — AI writes STAR bullets, summary &amp; sections
                for you to edit
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Resume Writer"
            className="rounded-xl border bg-background p-2 text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Application Goal & Experience Level */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-bold">Application Purpose</label>
              <select
                value={documentMode}
                onChange={(e) => setDocumentMode(e.target.value as ResumeDocumentMode)}
                className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs font-semibold focus:outline-none focus:border-brand"
              >
                <option value="job">Job / Graduate Application</option>
                <option value="internship">SIWES / Internship</option>
                <option value="scholarship">Scholarship / Admissions</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-bold">Experience Stage</label>
              <select
                value={experienceLevel}
                onChange={(e) =>
                  setExperienceLevel(
                    e.target.value as "student_no_exp" | "intern_entry" | "graduate_mid"
                  )
                }
                className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs font-semibold focus:outline-none focus:border-brand"
              >
                <option value="student_no_exp">Student / Little Formal Work Experience</option>
                <option value="intern_entry">Intern / NYSC / Entry-Level (0–2 yrs)</option>
                <option value="graduate_mid">Experienced Graduate / Early Career (2+ yrs)</option>
              </select>
            </div>
          </div>

          {/* Target Role & Company */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-bold">Target Role or Scholarship</label>
              <input
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                placeholder="e.g. Junior Data Analyst, MTN Foundation Scholar"
                className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs font-semibold focus:outline-none focus:border-brand"
              />
            </div>
            <div>
              <label className="text-xs font-bold">Target Company / Sponsor (Optional)</label>
              <input
                value={targetCompany}
                onChange={(e) => setTargetCompany(e.target.value)}
                placeholder="e.g. Paystack, Shell, Chevening"
                className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
              />
            </div>
          </div>

          {/* Brain Dump Box */}
          <div className="space-y-2">
            <label className="text-xs font-extrabold">
              Tell AI About Yourself (Rough Notes Are Totally Fine!)
            </label>
            <textarea
              rows={5}
              value={rawNotes}
              onChange={(e) => setRawNotes(e.target.value)}
              placeholder="Write casually about your school, internships, NYSC, projects, clubs, awards, or tools you know. AI will transform this into sharp executive bullets without inventing fake facts..."
              className="w-full rounded-2xl border bg-background p-3.5 text-xs leading-relaxed focus:outline-none focus:border-brand"
            />
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-bold text-muted-foreground">
                Try example:
              </span>
              {samplePrompts.map((sp, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setRawNotes(sp)}
                  className="rounded-full border bg-background px-2.5 py-1 text-xs font-semibold text-muted-foreground hover:border-brand hover:text-brand"
                >
                  Use Example {i + 1}
                </button>
              ))}
            </div>
          </div>

          {/* Optional Target Job Description */}
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Optional: Paste Job / Scholarship Description for Keyword Alignment
            </label>
            <textarea
              rows={3}
              value={jobDescription}
              onChange={(e) => setJobDescription(e.target.value)}
              placeholder="Paste requirements if you have them..."
              className="mt-1 w-full rounded-xl border bg-background p-3 text-xs focus:outline-none focus:border-brand"
            />
          </div>

          {error && <p className="text-xs font-semibold text-rose-500">{error}</p>}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                onClose();
                onSkipToManualEditor();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-4 py-2.5 text-xs font-bold text-muted-foreground hover:border-brand hover:text-foreground"
            >
              <FileEdit className="h-3.5 w-3.5" /> Skip AI &amp; Fill Manually
            </button>

            <button
              type="button"
              disabled={generating}
              onClick={() => void handleGenerate()}
              className="bg-brand hover:bg-brand-dark transition-colors inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs font-extrabold text-white shadow-md disabled:opacity-50"
            >
              {generating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Writing Your Full AI Resume...
                </>
              ) : (
                <>
                  <Layers className="h-4 w-4" /> AI Generate Full Resume Draft{" "}
                  <ArrowRight className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
