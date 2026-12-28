"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Globe,
  Loader2,
  Layers,
  Target,
  X,
} from "lucide-react";
import {
  callExtractJobFromUrl,
  callTailorResumeForOpening,
  type ExtractedJobPosting,
  type TailoredResumePayload,
  type WebResumeDocument,
} from "@/services/resume-web-service";

interface TailorFromUrlModalProps {
  open: boolean;
  onClose: () => void;
  resume: WebResumeDocument;
  onApplyTailoredCopy: (
    nextResume: WebResumeDocument,
    meta: { tailoringNotes: string[]; projectedAtsScore: number }
  ) => void;
}

export function TailorFromUrlModal({
  open,
  onClose,
  resume,
  onApplyTailoredCopy,
}: TailorFromUrlModalProps) {
  const [urlInput, setUrlInput] = useState(resume.sourceJobUrl || "");
  const [extracting, setExtracting] = useState(false);
  const [blockedNotice, setBlockedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [jobTitle, setJobTitle] = useState(resume.targetJobTitle || "");
  const [company, setCompany] = useState(resume.targetCompany || "");
  const [opportunityType, setOpportunityType] = useState<string>(
    resume.documentMode || "job"
  );
  const [jobDescription, setJobDescription] = useState(
    resume.targetJobDescription || ""
  );
  const [extracted, setExtracted] = useState<ExtractedJobPosting | null>(null);

  const [tailoring, setTailoring] = useState(false);
  const [result, setResult] = useState<TailoredResumePayload | null>(null);

  if (!open) return null;

  const handleExtractUrl = async () => {
    const cleanUrl = urlInput.trim();
    if (!cleanUrl) return;
    setExtracting(true);
    setError(null);
    setBlockedNotice(null);
    try {
      const res = await callExtractJobFromUrl(cleanUrl);
      if (res.ok && res.extracted) {
        setExtracted(res.extracted);
        setJobTitle(res.extracted.jobTitle || jobTitle);
        setCompany(res.extracted.company || company);
        if (res.extracted.opportunityType) {
          setOpportunityType(res.extracted.opportunityType);
        }
        setJobDescription(res.extracted.cleanJobDescription || "");
      } else {
        setBlockedNotice(
          res.message ||
            "This site blocks automated preview. Paste the job description text below and AI will tailor your CV immediately."
        );
      }
    } catch (e: unknown) {
      setError(
        e instanceof Error ? e.message : "Could not extract details from that link."
      );
    } finally {
      setExtracting(false);
    }
  };

  const handleRunTailor = async () => {
    if (!jobTitle.trim() && !jobDescription.trim()) {
      setError("Enter a job link, role title, or paste the job description first.");
      return;
    }
    setTailoring(true);
    setError(null);
    try {
      const tailored = await callTailorResumeForOpening({
        resume,
        jobTitle: jobTitle.trim(),
        company: company.trim(),
        jobDescription: jobDescription.trim(),
        opportunityType,
        sourceUrl: urlInput.trim() || undefined,
      });
      setResult(tailored);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Tailoring failed. Please try again.");
    } finally {
      setTailoring(false);
    }
  };

  const handleCommitCopy = (saveAsNewCopy: boolean) => {
    if (!result) return;
    const versionTitle = [company.trim(), jobTitle.trim()]
      .filter(Boolean)
      .join(" — ");
    const nextDoc: WebResumeDocument = {
      ...resume,
      id: saveAsNewCopy ? "" : resume.id,
      title: versionTitle ? `${versionTitle} (Tailored)` : `${resume.title} (Tailored)`,
      headline: result.headline,
      summary: result.summary,
      experience: result.experience,
      projects: result.projects,
      skills: result.skills,
      softSkills: result.softSkills,
      achievements: result.achievements,
      targetJobTitle: jobTitle.trim(),
      targetCompany: company.trim(),
      targetJobDescription: jobDescription.trim(),
      sourceJobUrl: urlInput.trim(),
      atsScore: result.projectedAtsScore,
      documentMode:
        opportunityType === "scholarship" || opportunityType === "fellowship"
          ? "scholarship"
          : opportunityType === "internship"
            ? "internship"
            : "job",
    };
    onApplyTailoredCopy(nextDoc, {
      tailoringNotes: result.tailoringNotes,
      projectedAtsScore: result.projectedAtsScore,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border bg-card shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b bg-muted/30 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand hover:bg-brand-dark transition-colors text-white">
              <Globe className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-heading text-base font-extrabold">
                Tailor CV from Job or Scholarship Link
              </h2>
              <p className="text-xs text-muted-foreground">
                Paste an opening URL (or description) — AI extracts requirements &amp; crafts a
                truthful tailored CV copy
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close tailor modal"
            className="rounded-xl border bg-background p-2 text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Step 1: Paste URL */}
          <div className="rounded-2xl border bg-background p-4 space-y-2.5">
            <label className="text-xs font-bold">
              Step 1 · Paste Job, Internship, or Scholarship Link (Optional)
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://boards.greenhouse.io/... or company careers / scholarship URL"
                className="flex-1 rounded-xl border bg-card px-3.5 py-2.5 text-xs focus:outline-none focus:border-brand"
              />
              <button
                type="button"
                disabled={extracting || !urlInput.trim()}
                onClick={handleExtractUrl}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-brand px-4 py-2.5 text-xs font-extrabold text-white transition hover:bg-brand-dark disabled:opacity-50"
              >
                {extracting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Extracting...
                  </>
                ) : (
                  <>
                    <ExternalLink className="h-3.5 w-3.5" /> Extract Details
                  </>
                )}
              </button>
            </div>

            {blockedNotice && (
              <div className="flex items-start gap-2 rounded-xl border border-brand/35 bg-brand-light p-3 text-xs text-brand">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{blockedNotice}</span>
              </div>
            )}

            {extracted && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-2">
                <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Extracted:{" "}
                  {extracted.jobTitle} {extracted.company ? `at ${extracted.company}` : ""}
                  {extracted.location ? ` (${extracted.location})` : ""}
                </p>
                {extracted.requiredSkills.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {extracted.requiredSkills.slice(0, 10).map((sk) => (
                      <span
                        key={sk}
                        className="rounded-full bg-background px-2 py-0.5 text-xs font-semibold text-foreground border"
                      >
                        {sk}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Step 2: Review / Paste Opening Details */}
          <div className="space-y-3 rounded-2xl border bg-background p-4">
            <p className="text-xs font-bold">Step 2 · Verify or Paste Opening Details</p>
            <div className="grid gap-2.5 sm:grid-cols-3">
              <input
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                placeholder="Role or Scholarship Title"
                className="rounded-xl border bg-card px-3 py-2 text-xs font-semibold focus:outline-none focus:border-brand"
              />
              <input
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="Company / Organization"
                className="rounded-xl border bg-card px-3 py-2 text-xs focus:outline-none focus:border-brand"
              />
              <select
                value={opportunityType}
                onChange={(e) => setOpportunityType(e.target.value)}
                className="rounded-xl border bg-card px-3 py-2 text-xs font-semibold focus:outline-none focus:border-brand"
              >
                <option value="job">Full-Time / Graduate Job</option>
                <option value="internship">Internship / SIWES</option>
                <option value="scholarship">Scholarship / Admissions</option>
                <option value="fellowship">Fellowship / Grant</option>
              </select>
            </div>
            <textarea
              rows={5}
              value={jobDescription}
              onChange={(e) => setJobDescription(e.target.value)}
              placeholder="Job responsibilities, required skills, or scholarship criteria (auto-filled when URL extracts, or paste directly here)..."
              className="w-full rounded-xl border bg-card p-3 text-xs leading-relaxed focus:outline-none focus:border-brand"
            />

            {error && <p className="text-xs font-semibold text-rose-500">{error}</p>}

            <button
              type="button"
              disabled={tailoring}
              onClick={handleRunTailor}
              className="bg-brand hover:bg-brand-dark transition-colors inline-flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-extrabold text-white shadow-md disabled:opacity-50"
            >
              {tailoring ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Tailoring Your CV Truthfully...
                </>
              ) : (
                <>
                  <Layers className="h-4 w-4" /> Generate Tailored CV for This Opening
                </>
              )}
            </button>
          </div>

          {/* Step 3: Preview Tailoring Diff & Apply */}
          {result && (
            <div className="space-y-3 rounded-2xl border border-brand/35 bg-brand/5 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 font-heading text-sm font-extrabold">
                  <Target className="h-4 w-4 text-brand" /> Tailored CV Ready!
                </h3>
                <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
                  Projected ATS: {result.projectedAtsScore}/100
                </span>
              </div>

              {result.tailoringNotes.length > 0 && (
                <ul className="space-y-1 text-xs">
                  {result.tailoringNotes.map((note, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                      <span>{note}</span>
                    </li>
                  ))}
                </ul>
              )}

              {result.missingSkillGaps.length > 0 && (
                <div className="rounded-xl border bg-background p-3">
                  <p className="text-xs font-bold text-brand">
                    Honest Skill Gaps Mentioned in Opening (we did NOT fabricate these):
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {result.missingSkillGaps.map((g) => (
                      <span
                        key={g}
                        className="rounded-full bg-brand-light px-2 py-0.5 text-xs font-semibold text-brand"
                      >
                        {g}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleCommitCopy(true)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand px-4 py-2.5 text-xs font-extrabold text-white hover:bg-brand-dark"
                >
                  Open as New Tailored Copy (Keep Master CV) <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleCommitCopy(false)}
                  className="rounded-xl border bg-background px-4 py-2.5 text-xs font-bold hover:border-brand"
                >
                  Update Current Draft
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
