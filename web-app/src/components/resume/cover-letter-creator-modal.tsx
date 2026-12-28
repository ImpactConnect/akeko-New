"use client";

import { useState } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  FileUp,
  Loader2,
  Mail,
  Printer,
  Layers,
  Upload,
  X,
} from "lucide-react";
import {
  callExtractJobFromUrl,
  callGeneratePositioningKit,
  extractTextFromResumeFile,
  type WebResumeDocument,
} from "@/services/resume-web-service";

interface CoverLetterCreatorModalProps {
  open: boolean;
  onClose: () => void;
  uid: string | null;
  defaultFullName: string;
  defaultEmail: string;
  defaultLocation: string;
  savedResumes: WebResumeDocument[];
}

type SourceMode = "upload" | "saved" | "manual";

export function CoverLetterCreatorModal({
  open,
  onClose,
  uid,
  defaultFullName,
  defaultEmail,
  defaultLocation,
  savedResumes,
}: CoverLetterCreatorModalProps) {
  const [sourceMode, setSourceMode] = useState<SourceMode>(
    savedResumes.length > 0 ? "saved" : "upload"
  );
  const [selectedResumeId, setSelectedResumeId] = useState<string>(
    savedResumes[0]?.id || ""
  );

  // Uploaded CV state
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [uploadedCvText, setUploadedCvText] = useState("");
  const [extractingFile, setExtractingFile] = useState(false);

  // Manual quick details
  const [manualName, setManualName] = useState(defaultFullName);
  const [manualHeadline, setManualHeadline] = useState("");
  const [manualSkills, setManualSkills] = useState("");
  const [manualHighlights, setManualHighlights] = useState("");

  // Target opening
  const [jobUrl, setJobUrl] = useState("");
  const [extractingUrl, setExtractingUrl] = useState(false);
  const [targetRole, setTargetRole] = useState("");
  const [targetCompany, setTargetCompany] = useState("");
  const [tone, setTone] = useState("professional");
  const [jobDescription, setJobDescription] = useState("");

  // Result
  const [generating, setGenerating] = useState(false);
  const [coverLetter, setCoverLetter] = useState("");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleUploadCv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!uid) {
      setError("Sign in to upload PDF/DOCX files, or choose Fill Quick Details.");
      return;
    }
    setExtractingFile(true);
    setError(null);
    setUploadedFileName(file.name);
    try {
      const text = await extractTextFromResumeFile(uid, file);
      if (!text || text.trim().length < 30) {
        setError("Could not extract readable text. Try pasting key highlights or Fill Quick Details.");
      } else {
        setUploadedCvText(text);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to extract text from CV.");
    } finally {
      setExtractingFile(false);
    }
  };

  const handleExtractJobLink = async () => {
    if (!jobUrl.trim()) return;
    setExtractingUrl(true);
    setError(null);
    try {
      const res = await callExtractJobFromUrl(jobUrl.trim());
      if (res.ok && res.extracted) {
        setTargetRole(res.extracted.jobTitle || targetRole);
        setTargetCompany(res.extracted.company || targetCompany);
        setJobDescription(res.extracted.cleanJobDescription || jobDescription);
      } else {
        setError(
          res.message || "Could not auto-extract that link. Paste the job description below."
        );
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not extract link.");
    } finally {
      setExtractingUrl(false);
    }
  };

  const handleGenerate = async () => {
    if (!uid) {
      setError("Please sign in to generate an AI cover letter.");
      return;
    }
    if (!targetRole.trim() && !targetCompany.trim()) {
      setError("Enter at least the Target Role or Organization name.");
      return;
    }

    let resumePayload: WebResumeDocument;
    if (sourceMode === "saved") {
      const found = savedResumes.find((r) => r.id === selectedResumeId) || savedResumes[0];
      if (!found) {
        setError("No saved resume selected. Upload a CV or fill in quick details instead.");
        return;
      }
      resumePayload = found;
    } else if (sourceMode === "upload") {
      if (uploadedCvText.trim().length < 30) {
        setError("Upload a PDF/DOCX resume or paste your CV text first.");
        return;
      }
      resumePayload = {
        id: "",
        title: "Uploaded Resume",
        template: "executive",
        fullName: manualName || defaultFullName,
        headline: targetRole,
        email: defaultEmail,
        phone: "",
        location: defaultLocation,
        summary: uploadedCvText.slice(0, 3200),
        experience: [],
        projects: [],
        education: [],
        skills: [],
        softSkills: [],
        languages: ["English"],
        certifications: [],
        achievements: [],
      };
    } else {
      resumePayload = {
        id: "",
        title: "Quick Profile",
        template: "executive",
        fullName: manualName || defaultFullName,
        headline: manualHeadline || targetRole,
        email: defaultEmail,
        phone: "",
        location: defaultLocation,
        summary: manualHighlights,
        experience: manualHighlights
          ? [
              {
                id: "exp-manual",
                title: manualHeadline || "Relevant Background",
                company: "",
                period: "",
                bullets: manualHighlights,
              },
            ]
          : [],
        projects: [],
        education: [],
        skills: manualSkills
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        softSkills: [],
        languages: ["English"],
        certifications: [],
        achievements: [],
      };
    }

    setGenerating(true);
    setError(null);
    try {
      const kit = await callGeneratePositioningKit({
        resume: resumePayload,
        jobTitle: targetRole.trim() || "Target Position",
        company: targetCompany.trim() || "Hiring Committee",
        jobDescription: jobDescription.trim(),
        opportunityType: tone === "academic" ? "scholarship" : "job",
        tone,
      });
      setCoverLetter(kit.coverLetter);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not generate cover letter.");
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b bg-muted/30 px-5 py-4 print:hidden">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-500">
              <Mail className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-heading text-base font-extrabold">
                AI Cover Letter Creator
              </h2>
              <p className="text-xs text-muted-foreground">
                Upload your resume, choose a saved CV, or enter quick details — edit &amp; export
                to PDF
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cover letter modal"
            className="rounded-xl border bg-background p-2 text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Source Selector */}
          <div className="space-y-3 rounded-2xl border bg-background p-4 print:hidden">
            <p className="text-xs font-extrabold">Step 1 · Provide Your Background</p>
            <div className="grid grid-cols-1 gap-1.5 rounded-xl border bg-card p-1 text-xs font-bold sm:grid-cols-3">
              <button
                type="button"
                onClick={() => setSourceMode("upload")}
                className={`rounded-lg py-2 transition ${
                  sourceMode === "upload" ? "bg-brand text-white" : "text-muted-foreground"
                }`}
              >
                Upload Resume
              </button>
              <button
                type="button"
                onClick={() => setSourceMode("saved")}
                className={`rounded-lg py-2 transition ${
                  sourceMode === "saved" ? "bg-brand text-white" : "text-muted-foreground"
                }`}
              >
                Saved CV ({savedResumes.length})
              </button>
              <button
                type="button"
                onClick={() => setSourceMode("manual")}
                className={`rounded-lg py-2 transition ${
                  sourceMode === "manual" ? "bg-brand text-white" : "text-muted-foreground"
                }`}
              >
                Fill Quick Details
              </button>
            </div>

            {sourceMode === "upload" && (
              <div className="space-y-2.5">
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-brand/35 bg-brand/5 p-4 text-xs font-bold hover:border-brand">
                  {extractingFile ? (
                    <Loader2 className="h-4 w-4 animate-spin text-brand" />
                  ) : (
                    <Upload className="h-4 w-4 text-brand" />
                  )}
                  <span>
                    {extractingFile
                      ? `Extracting ${uploadedFileName}...`
                      : uploadedFileName
                        ? `Loaded: ${uploadedFileName} (click to change)`
                        : "Upload your resume (PDF, DOCX, or TXT)"}
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.docx,.txt"
                    onChange={handleUploadCv}
                    className="hidden"
                  />
                </label>
                {uploadedCvText && (
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    <FileUp className="h-3.5 w-3.5" /> Extracted {uploadedCvText.length} characters
                    from your resume!
                  </p>
                )}
              </div>
            )}

            {sourceMode === "saved" && (
              <div>
                {savedResumes.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    You have no saved resumes yet. Switch to <strong>Upload Resume</strong> or{" "}
                    <strong>Fill Quick Details</strong> above.
                  </p>
                ) : (
                  <select
                    value={selectedResumeId}
                    onChange={(e) => setSelectedResumeId(e.target.value)}
                    className="w-full rounded-xl border bg-card px-3 py-2.5 text-xs font-semibold focus:outline-none focus:border-brand"
                  >
                    {savedResumes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.title || r.fullName} — {r.headline || r.template}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {sourceMode === "manual" && (
              <div className="space-y-2.5">
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <input
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                    placeholder="Your Full Name"
                    className="rounded-xl border bg-card px-3 py-2 text-xs font-semibold focus:outline-none"
                  />
                  <input
                    value={manualHeadline}
                    onChange={(e) => setManualHeadline(e.target.value)}
                    placeholder="Your Degree / Class / Current Role"
                    className="rounded-xl border bg-card px-3 py-2 text-xs focus:outline-none"
                  />
                </div>
                <input
                  value={manualSkills}
                  onChange={(e) => setManualSkills(e.target.value)}
                  placeholder="Top Skills (comma separated, e.g. Python, Data Analysis, Leadership)"
                  className="w-full rounded-xl border bg-card px-3 py-2 text-xs focus:outline-none"
                />
                <textarea
                  rows={3}
                  value={manualHighlights}
                  onChange={(e) => setManualHighlights(e.target.value)}
                  placeholder="Key achievements, projects, or experience you want highlighted in your cover letter..."
                  className="w-full rounded-xl border bg-card p-3 text-xs focus:outline-none"
                />
              </div>
            )}
          </div>

          {/* Step 2: Target Opening */}
          <div className="space-y-2.5 rounded-2xl border bg-background p-4 print:hidden">
            <p className="text-xs font-extrabold">Step 2 · Target Opening Details</p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="url"
                value={jobUrl}
                onChange={(e) => setJobUrl(e.target.value)}
                placeholder="Optional: Paste job or scholarship URL to extract details"
                className="flex-1 rounded-xl border bg-card px-3 py-2 text-xs focus:outline-none focus:border-brand"
              />
              <button
                type="button"
                disabled={extractingUrl || !jobUrl.trim()}
                onClick={() => void handleExtractJobLink()}
                className="inline-flex items-center justify-center gap-1 rounded-xl border bg-card px-3 py-2 text-xs font-bold text-brand hover:border-brand disabled:opacity-50"
              >
                {extractingUrl ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ExternalLink className="h-3.5 w-3.5" />
                )}
                Extract
              </button>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-3">
              <input
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                placeholder="Target Role / Scholarship"
                className="rounded-xl border bg-card px-3 py-2 text-xs font-semibold focus:outline-none"
              />
              <input
                value={targetCompany}
                onChange={(e) => setTargetCompany(e.target.value)}
                placeholder="Company / Sponsor Name"
                className="rounded-xl border bg-card px-3 py-2 text-xs focus:outline-none"
              />
              <select
                value={tone}
                onChange={(e) => setTone(e.target.value)}
                className="rounded-xl border bg-card px-3 py-2 text-xs font-semibold focus:outline-none"
              >
                <option value="professional">Professional Tone</option>
                <option value="confident">Confident &amp; Executive</option>
                <option value="enthusiastic">Entry-Level / Intern</option>
                <option value="academic">Academic / Scholarship</option>
              </select>
            </div>

            <textarea
              rows={3}
              value={jobDescription}
              onChange={(e) => setJobDescription(e.target.value)}
              placeholder="Optional: Paste the job description or scholarship requirements..."
              className="w-full rounded-xl border bg-card p-3 text-xs focus:outline-none"
            />

            {error && <p className="text-xs font-semibold text-rose-500">{error}</p>}

            <button
              type="button"
              disabled={generating || extractingFile}
              onClick={() => void handleGenerate()}
              className="bg-brand hover:bg-brand-dark transition-colors inline-flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-extrabold text-white shadow-md disabled:opacity-50"
            >
              {generating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Crafting Your Tailored Cover Letter...
                </>
              ) : (
                <>
                  <Layers className="h-4 w-4" /> Generate Tailored Cover Letter
                </>
              )}
            </button>
          </div>

          {/* Step 3: Editable + Printable Cover Letter */}
          {coverLetter && (
            <div className="space-y-3 rounded-2xl border bg-background p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
                <span className="text-xs font-extrabold">
                  Generated Cover Letter (Fully Editable)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(coverLetter).catch(() => {});
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border bg-card px-3 py-1.5 text-xs font-bold"
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copied ? "Copied" : "Copy Text"}
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1 rounded-lg bg-brand px-3 py-1.5 text-xs font-bold text-white"
                  >
                    <Printer className="h-3.5 w-3.5" /> Export PDF
                  </button>
                </div>
              </div>

              <textarea
                rows={12}
                value={coverLetter}
                onChange={(e) => setCoverLetter(e.target.value)}
                className="w-full rounded-xl border bg-card p-4 text-xs leading-relaxed focus:outline-none focus:border-brand print:hidden"
              />

              {/* Dedicated Clean A4 Print Sheet */}
              <div
                id="akeko-cover-letter-print-sheet"
                className="hidden whitespace-pre-wrap text-sm leading-relaxed text-slate-900 print:block"
              >
                <div className="mb-6 border-b-2 border-sky-700 pb-3">
                  <p className="text-xl font-bold text-slate-900">
                    {manualName || defaultFullName || "Candidate"}
                  </p>
                  <p className="text-xs text-slate-600">
                    {[defaultEmail, defaultLocation].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <p className="mb-4 text-xs font-semibold text-slate-600">
                  Re: Application for {targetRole || "Target Role"}
                  {targetCompany ? ` — ${targetCompany}` : ""}
                </p>
                <div>{coverLetter}</div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
