"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileUp,
  Loader2,
  Layers,
  Target,
  Upload,
  X,
} from "lucide-react";
import {
  callExtractJobFromUrl,
  callParseUploadedResume,
  extractTextFromResumeFile,
  type WebResumeDocument,
} from "@/services/resume-web-service";

interface UploadCvModalProps {
  open: boolean;
  onClose: () => void;
  uid: string | null;
  currentResume: WebResumeDocument;
  onImportResume: (imported: WebResumeDocument, summaryNote: string) => void;
}

export function UploadCvModal({
  open,
  onClose,
  uid,
  currentResume,
  onImportResume,
}: UploadCvModalProps) {
  const [pastedText, setPastedText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [extractingFile, setExtractingFile] = useState(false);

  // Explicit user prompt: Do you have a specific job/scholarship opening in target?
  const [hasTargetOpening, setHasTargetOpening] = useState<boolean>(true);
  const [jobUrl, setJobUrl] = useState("");
  const [extractingUrl, setExtractingUrl] = useState(false);
  const [urlNotice, setUrlNotice] = useState<string | null>(null);
  const [targetRole, setTargetRole] = useState(currentResume.targetJobTitle || "");
  const [targetCompany, setTargetCompany] = useState(currentResume.targetCompany || "");
  const [jobDescription, setJobDescription] = useState(
    currentResume.targetJobDescription || ""
  );

  const [optimizeBullets, setOptimizeBullets] = useState(true);
  const [parsing, setParsing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!uid) {
      setError("Sign in to upload PDF/DOCX files, or paste your CV text below.");
      return;
    }
    setExtractingFile(true);
    setError(null);
    setFileName(file.name);
    try {
      const text = await extractTextFromResumeFile(uid, file);
      if (!text || text.trim().length < 30) {
        setError(
          "Could not extract readable text from that file (it may be a scanned image). Please copy-paste your CV text below."
        );
      } else {
        setPastedText(text);
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to extract text from uploaded file."
      );
    } finally {
      setExtractingFile(false);
    }
  };

  const handleExtractJobLink = async () => {
    if (!jobUrl.trim()) return;
    setExtractingUrl(true);
    setUrlNotice(null);
    setError(null);
    try {
      const res = await callExtractJobFromUrl(jobUrl.trim());
      if (res.ok && res.extracted) {
        setTargetRole(res.extracted.jobTitle || targetRole);
        setTargetCompany(res.extracted.company || targetCompany);
        setJobDescription(res.extracted.cleanJobDescription || jobDescription);
        setUrlNotice(
          `Extracted "${res.extracted.jobTitle}"${res.extracted.company ? ` at ${res.extracted.company}` : ""}!`
        );
      } else {
        setUrlNotice(
          res.message ||
            "This site blocks automatic extraction. Paste the job description below."
        );
      }
    } catch (err: unknown) {
      setUrlNotice(
        err instanceof Error ? err.message : "Could not fetch job link. Paste the JD below."
      );
    } finally {
      setExtractingUrl(false);
    }
  };

  const handleImport = async () => {
    if (!uid) {
      setError("Please sign in to parse and optimize your existing CV with AI.");
      return;
    }
    if (pastedText.trim().length < 40) {
      setError("Upload a PDF/DOCX/TXT CV or paste your full resume text first.");
      return;
    }
    setParsing(true);
    setError(null);
    try {
      const parsed = await callParseUploadedResume({
        resumeText: pastedText.trim(),
        targetRole: hasTargetOpening ? targetRole.trim() : "",
        targetCompany: hasTargetOpening ? targetCompany.trim() : "",
        jobDescription: hasTargetOpening ? jobDescription.trim() : "",
        optimizeBullets,
      });

      const titleLabel =
        hasTargetOpening && (targetCompany.trim() || targetRole.trim())
          ? `${[targetCompany.trim(), targetRole.trim()].filter(Boolean).join(" — ")} (Optimized)`
          : parsed.fullName
            ? `${parsed.fullName} — Optimized CV`
            : fileName
              ? `${fileName.replace(/\.(pdf|docx|txt)$/i, "")} (Optimized)`
              : "Optimized CV";

      const merged: WebResumeDocument = {
        ...currentResume,
        id: "",
        title: titleLabel,
        fullName: parsed.fullName || currentResume.fullName,
        headline: parsed.headline || currentResume.headline,
        email: parsed.email || currentResume.email,
        phone: parsed.phone || currentResume.phone,
        location: parsed.location || currentResume.location,
        linkedin: parsed.linkedin || currentResume.linkedin,
        portfolioUrl: parsed.portfolioUrl || currentResume.portfolioUrl,
        summary: parsed.summary || "",
        experience: parsed.experience || [],
        projects: parsed.projects || [],
        education: parsed.education || [],
        skills: parsed.skills || [],
        softSkills: parsed.softSkills || [],
        languages:
          parsed.languages && parsed.languages.length > 0 ? parsed.languages : ["English"],
        certifications: parsed.certifications || [],
        achievements: parsed.achievements || [],
        targetJobTitle: hasTargetOpening ? targetRole.trim() : "",
        targetCompany: hasTargetOpening ? targetCompany.trim() : "",
        targetJobDescription: hasTargetOpening ? jobDescription.trim() : "",
        sourceJobUrl: hasTargetOpening ? jobUrl.trim() : "",
      };

      onImportResume(
        merged,
        parsed.importSummary ||
          "Parsed and optimized your uploaded CV — you can edit any section and export PDF."
      );
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not parse uploaded CV.");
    } finally {
      setParsing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b bg-muted/30 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand/15 text-brand">
              <FileUp className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-heading text-base font-extrabold">
                Upload &amp; Optimize Existing Resume
              </h2>
              <p className="text-xs text-muted-foreground">
                Upload PDF, DOCX, or paste your CV — optionally optimize for a specific target
                opening
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close upload modal"
            className="rounded-xl border bg-background p-2 text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Step 1: Upload or Paste Current CV */}
          <div className="space-y-3">
            <p className="text-xs font-extrabold">Step 1 · Upload Your Existing Resume</p>
            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-brand/35 bg-brand/5 p-5 text-center transition hover:border-brand">
              {extractingFile ? (
                <Loader2 className="h-6 w-6 animate-spin text-brand" />
              ) : (
                <Upload className="h-6 w-6 text-brand" />
              )}
              <p className="text-xs font-bold">
                {extractingFile
                  ? `Extracting text from ${fileName}...`
                  : fileName
                    ? `Loaded: ${fileName} (click to replace)`
                    : "Click to upload your existing CV (PDF, DOCX, or TXT)"}
              </p>
              <p className="text-xs text-muted-foreground">
                AI extracts Contact, Summary, Experience, Projects, Education, Skills &amp;
                Achievements
              </p>
              <input
                type="file"
                accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>

            <textarea
              rows={5}
              value={pastedText}
              onChange={(e) => setPastedText(e.target.value)}
              placeholder="Or paste your current resume text directly here..."
              className="w-full rounded-2xl border bg-background p-3 text-xs leading-relaxed focus:outline-none focus:border-brand"
            />
          </div>

          {/* Step 2: Ask whether user is targeting a specific job opening */}
          <div className="space-y-3 rounded-2xl border bg-background p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-extrabold">
                <Target className="h-3.5 w-3.5 text-brand" /> Step 2 · Are you targeting a specific
                job or scholarship opening?
              </p>
              <div className="inline-flex rounded-xl border bg-card p-0.5 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setHasTargetOpening(true)}
                  className={`rounded-lg px-3 py-1 transition ${
                    hasTargetOpening ? "bg-brand text-white" : "text-muted-foreground"
                  }`}
                >
                  Yes, Target Opening
                </button>
                <button
                  type="button"
                  onClick={() => setHasTargetOpening(false)}
                  className={`rounded-lg px-3 py-1 transition ${
                    !hasTargetOpening ? "bg-brand text-white" : "text-muted-foreground"
                  }`}
                >
                  No, General Upgrade
                </button>
              </div>
            </div>

            {hasTargetOpening ? (
              <div className="space-y-2.5 pt-1">
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="url"
                    value={jobUrl}
                    onChange={(e) => setJobUrl(e.target.value)}
                    placeholder="Optional: Paste job/scholarship URL to auto-fill details"
                    className="flex-1 rounded-xl border bg-card px-3 py-2 text-xs focus:outline-none focus:border-brand"
                  />
                  <button
                    type="button"
                    disabled={extractingUrl || !jobUrl.trim()}
                    onClick={() => void handleExtractJobLink()}
                    className="inline-flex shrink-0 items-center justify-center gap-1 rounded-xl border bg-card px-3 py-2 text-xs font-bold text-brand hover:border-brand disabled:opacity-50"
                  >
                    {extractingUrl ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ExternalLink className="h-3.5 w-3.5" />
                    )}
                    Extract Link
                  </button>
                </div>

                {urlNotice && (
                  <p className="flex items-start gap-1.5 text-xs text-brand">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{urlNotice}</span>
                  </p>
                )}

                <div className="grid gap-2.5 sm:grid-cols-2">
                  <input
                    value={targetRole}
                    onChange={(e) => setTargetRole(e.target.value)}
                    placeholder="Target Role / Scholarship Title"
                    className="rounded-xl border bg-card px-3 py-2 text-xs font-semibold focus:outline-none focus:border-brand"
                  />
                  <input
                    value={targetCompany}
                    onChange={(e) => setTargetCompany(e.target.value)}
                    placeholder="Target Company / Organization"
                    className="rounded-xl border bg-card px-3 py-2 text-xs focus:outline-none focus:border-brand"
                  />
                </div>

                <textarea
                  rows={3}
                  value={jobDescription}
                  onChange={(e) => setJobDescription(e.target.value)}
                  placeholder="Paste the job description or key requirements so AI aligns your bullets and keywords..."
                  className="w-full rounded-xl border bg-card p-3 text-xs leading-relaxed focus:outline-none focus:border-brand"
                />
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                AI will cleanly parse your CV, upgrade grammar and ATS structure, and strengthen
                your impact bullets for general applications.
              </p>
            )}
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border bg-background px-3.5 py-2.5 text-xs font-semibold">
            <input
              type="checkbox"
              checked={optimizeBullets}
              onChange={(e) => setOptimizeBullets(e.target.checked)}
              className="h-4 w-4 accent-brand"
            />
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
              Rewrite bullets with strong STAR action verbs &amp; ATS formatting (without fabricating
              facts)
            </span>
          </label>

          {error && <p className="text-xs font-semibold text-rose-500">{error}</p>}

          <button
            type="button"
            disabled={parsing || extractingFile}
            onClick={() => void handleImport()}
            className="bg-brand hover:bg-brand-dark transition-colors inline-flex w-full items-center justify-center gap-2 rounded-xl py-3 text-xs font-extrabold text-white shadow-md disabled:opacity-50"
          >
            {parsing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Optimizing Your Resume...
              </>
            ) : (
              <>
                <Layers className="h-4 w-4" />
                {hasTargetOpening
                  ? "Parse & Optimize CV for Target Opening"
                  : "Parse & Optimize My Resume"}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
