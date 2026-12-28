"use client";

import { useState } from "react";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Layers,
  Wand2,
  X,
} from "lucide-react";
import {
  callFinetuneEntireResumeDraft,
  type ResumeFinetuneFocus,
  type ResumeFinetuneResult,
  type WebResumeDocument,
} from "@/services/resume-web-service";

interface AiFinetuneDraftModalProps {
  open: boolean;
  onClose: () => void;
  uid: string | null;
  resume: WebResumeDocument;
  onApplyFinetuned: (updated: WebResumeDocument, notice: string) => void;
}

const FOCUS_PRESETS: Array<{
  id: ResumeFinetuneFocus;
  label: string;
  desc: string;
}> = [
  {
    id: "recruiter_polish",
    label: "Executive Polish",
    desc: "Fix weak phrasing, passive voice & upgrade to crisp STAR action verbs.",
  },
  {
    id: "quantify_impact",
    label: "Maximize Impact",
    desc: "Spotlight outcomes, scope & measurable results cleanly.",
  },
  {
    id: "ats_keywords",
    label: "ATS & Role Fit",
    desc: "Align headline, summary & skills ordering to target role keywords.",
  },
  {
    id: "executive_tight",
    label: "Tighten for 1-Page",
    desc: "Cut fluff so every line is scannable in 6 seconds by recruiters.",
  },
  {
    id: "scholarship_focus",
    label: "Scholarship Impact",
    desc: "Highlight academic merit, leadership & community impact.",
  },
  {
    id: "custom",
    label: "Custom Prompt",
    desc: "Tell AI exactly how you want this final draft rewritten.",
  },
];

export function AiFinetuneDraftModal({
  open,
  onClose,
  uid,
  resume,
  onApplyFinetuned,
}: AiFinetuneDraftModalProps) {
  const [focusPreset, setFocusPreset] =
    useState<ResumeFinetuneFocus>("recruiter_polish");
  const [customInstruction, setCustomInstruction] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ResumeFinetuneResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Per-section apply toggles so candidate keeps full control
  const [includeHeadlineSummary, setIncludeHeadlineSummary] = useState(true);
  const [includeExperience, setIncludeExperience] = useState(true);
  const [includeProjects, setIncludeProjects] = useState(true);
  const [includeSkills, setIncludeSkills] = useState(true);
  const [includeAchievements, setIncludeAchievements] = useState(true);

  if (!open) return null;

  const handleRunFinetune = async () => {
    if (!uid) {
      setError("Please sign in to run AI Review & Fine-Tune on your drafted resume.");
      return;
    }
    if (focusPreset === "custom" && customInstruction.trim().length < 5) {
      setError("Write a brief instruction describing how AI should refine this draft.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await callFinetuneEntireResumeDraft({
        resume,
        focusPreset,
        customInstruction: customInstruction.trim(),
        targetRole: resume.targetJobTitle,
        targetCompany: resume.targetCompany,
        jobDescription: resume.targetJobDescription,
      });
      setResult(res);
      setIncludeHeadlineSummary(true);
      setIncludeExperience(true);
      setIncludeProjects(true);
      setIncludeSkills(true);
      setIncludeAchievements(true);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Could not fine-tune your resume draft."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleApply = () => {
    if (!result) return;
    const next: WebResumeDocument = {
      ...resume,
      headline: includeHeadlineSummary ? result.headline : resume.headline,
      summary: includeHeadlineSummary ? result.summary : resume.summary,
      experience: includeExperience ? result.experience : resume.experience,
      projects: includeProjects ? result.projects : resume.projects,
      skills: includeSkills ? result.skills : resume.skills,
      softSkills: includeSkills ? result.softSkills : resume.softSkills,
      achievements: includeAchievements ? result.achievements : resume.achievements,
      atsScore: result.scoreAfter,
    };
    onApplyFinetuned(
      next,
      `Applied AI fine-tuned copy (Readiness lifted ${result.scoreBefore} → ${result.scoreAfter}/100)! Review and export PDF when ready.`
    );
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border bg-card shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b bg-muted/30 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand hover:bg-brand-dark transition-colors text-white">
              <Wand2 className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-heading text-base font-extrabold">
                AI Review, Fine-Tune &amp; Regenerate Copy
              </h2>
              <p className="text-xs text-muted-foreground">
                Holistic senior-recruiter pass on your drafted resume — review every upgrade
                before applying
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI fine-tune modal"
            className="rounded-xl border bg-background p-2 text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Focus Controls */}
          <div className="space-y-3 rounded-2xl border bg-background p-4">
            <p className="text-xs font-extrabold">
              1. Choose What AI Should Optimize in Your Final Draft
            </p>
            <div className="grid gap-2 sm:grid-cols-3">
              {FOCUS_PRESETS.map((p) => {
                const active = focusPreset === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setFocusPreset(p.id)}
                    className={`rounded-xl border p-3 text-left transition ${
                      active
                        ? "border-brand bg-brand/10"
                        : "bg-card hover:border-brand/40"
                    }`}
                  >
                    <p className="text-xs font-extrabold text-foreground">{p.label}</p>
                    <p className="mt-0.5 text-xs leading-snug text-muted-foreground">
                      {p.desc}
                    </p>
                  </button>
                );
              })}
            </div>

            <div>
              <label className="text-xs font-semibold text-muted-foreground">
                Optional Custom Instruction (works with any preset or Custom Prompt)
              </label>
              <input
                value={customInstruction}
                onChange={(e) => setCustomInstruction(e.target.value)}
                placeholder="e.g. Make my internship bullets highlight backend scalability & teamwork, or make tone confident for an international fellowship"
                className="mt-1 w-full rounded-xl border bg-card px-3.5 py-2 text-xs focus:outline-none focus:border-brand"
              />
            </div>

            {error && <p className="text-xs font-semibold text-rose-500">{error}</p>}

            <button
              type="button"
              disabled={loading}
              onClick={() => void handleRunFinetune()}
              className="bg-brand hover:bg-brand-dark transition-colors inline-flex w-full items-center justify-center gap-2 rounded-xl py-3 text-xs font-extrabold text-white shadow-md disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Reviewing &amp; Regenerating Entire
                  Copy...
                </>
              ) : result ? (
                <>
                  <RefreshCw className="h-4 w-4" /> Regenerate Again with Current Focus
                </>
              ) : (
                <>
                  <Layers className="h-4 w-4" /> AI Review &amp; Fine-Tune Draft Now
                </>
              )}
            </button>
          </div>

          {/* Results & Before/After Diff */}
          {result && (
            <div className="space-y-4">
              {/* Recruiter Score Comparison */}
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                    <span className="font-heading text-sm font-extrabold">
                      Recruiter Review &amp; Regenerated Copy Ready
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-xs font-extrabold">
                    <span className="rounded-full bg-muted px-2.5 py-0.5 text-muted-foreground">
                      Before: {result.scoreBefore}/100
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-emerald-500" />
                    <span className="rounded-full bg-emerald-500/20 px-3 py-0.5 text-emerald-600 dark:text-emerald-300">
                      After: {result.scoreAfter}/100
                    </span>
                  </div>
                </div>
                {result.recruiterVerdict && (
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {result.recruiterVerdict}
                  </p>
                )}
                {result.sectionNotes.length > 0 && (
                  <div className="grid gap-2 pt-1 sm:grid-cols-3">
                    {result.sectionNotes.map((sn, i) => (
                      <div key={i} className="rounded-xl border bg-background p-2.5 text-xs">
                        <p className="font-bold text-brand">{sn.section}</p>
                        <p className="mt-0.5 text-muted-foreground">{sn.improvement}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Section-by-Section Diff + Toggle */}
              <div className="space-y-3">
                {/* Headline & Summary Diff */}
                <div className="rounded-2xl border bg-background p-4 space-y-2.5">
                  <label className="flex cursor-pointer items-center justify-between gap-2">
                    <span className="text-xs font-extrabold">
                      Headline &amp; Professional Summary
                    </span>
                    <input
                      type="checkbox"
                      checked={includeHeadlineSummary}
                      onChange={(e) => setIncludeHeadlineSummary(e.target.checked)}
                      className="h-4 w-4 accent-brand"
                    />
                  </label>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border bg-card p-3 text-xs opacity-75">
                      <p className="mb-1 text-xs font-bold uppercase text-muted-foreground">
                        Current Draft
                      </p>
                      <p className="font-bold">{resume.headline || "—"}</p>
                      <p className="mt-1 text-muted-foreground">{resume.summary || "Empty"}</p>
                    </div>
                    <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-3 text-xs">
                      <p className="mb-1 text-xs font-bold uppercase text-emerald-600 dark:text-emerald-400">
                        AI Regenerated
                      </p>
                      <p className="font-bold text-foreground">{result.headline}</p>
                      <p className="mt-1 text-foreground/90">{result.summary}</p>
                    </div>
                  </div>
                </div>

                {/* Experience Diff */}
                {result.experience.length > 0 && (
                  <div className="rounded-2xl border bg-background p-4 space-y-2.5">
                    <label className="flex cursor-pointer items-center justify-between gap-2">
                      <span className="text-xs font-extrabold">
                        Experience Bullets ({result.experience.length} roles)
                      </span>
                      <input
                        type="checkbox"
                        checked={includeExperience}
                        onChange={(e) => setIncludeExperience(e.target.checked)}
                        className="h-4 w-4 accent-brand"
                      />
                    </label>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-2 rounded-xl border bg-card p-3 text-xs opacity-75">
                        <p className="text-xs font-bold uppercase text-muted-foreground">
                          Current Draft
                        </p>
                        {resume.experience.map((e) => (
                          <div key={e.id}>
                            <p className="font-bold">
                              {e.title} · {e.company}
                            </p>
                            <p className="whitespace-pre-wrap text-muted-foreground">
                              {e.bullets}
                            </p>
                          </div>
                        ))}
                      </div>
                      <div className="space-y-2 rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-3 text-xs">
                        <p className="text-xs font-bold uppercase text-emerald-600 dark:text-emerald-400">
                          AI Regenerated
                        </p>
                        {result.experience.map((e) => (
                          <div key={e.id}>
                            <p className="font-bold text-foreground">
                              {e.title} · {e.company}
                            </p>
                            <p className="whitespace-pre-wrap text-foreground/90">{e.bullets}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* Projects Diff */}
                {result.projects.length > 0 && (
                  <div className="rounded-2xl border bg-background p-4 space-y-2.5">
                    <label className="flex cursor-pointer items-center justify-between gap-2">
                      <span className="text-xs font-extrabold">
                        Projects ({result.projects.length})
                      </span>
                      <input
                        type="checkbox"
                        checked={includeProjects}
                        onChange={(e) => setIncludeProjects(e.target.checked)}
                        className="h-4 w-4 accent-brand"
                      />
                    </label>
                    <div className="space-y-2 rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-3 text-xs">
                      {result.projects.map((p) => (
                        <div key={p.id}>
                          <p className="font-bold">{p.name}</p>
                          <p className="whitespace-pre-wrap text-foreground/90">{p.description}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Skills & Achievements Diff */}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border bg-background p-4 space-y-2">
                    <label className="flex cursor-pointer items-center justify-between text-xs font-extrabold">
                      <span>Refined Skills Ordering</span>
                      <input
                        type="checkbox"
                        checked={includeSkills}
                        onChange={(e) => setIncludeSkills(e.target.checked)}
                        className="h-4 w-4 accent-brand"
                      />
                    </label>
                    <div className="flex flex-wrap gap-1">
                      {result.skills.map((s) => (
                        <span
                          key={s}
                          className="rounded-full border bg-card px-2 py-0.5 text-xs font-semibold"
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>

                  {result.achievements.length > 0 && (
                    <div className="rounded-2xl border bg-background p-4 space-y-2">
                      <label className="flex cursor-pointer items-center justify-between text-xs font-extrabold">
                        <span>Refined Achievements</span>
                        <input
                          type="checkbox"
                          checked={includeAchievements}
                          onChange={(e) => setIncludeAchievements(e.target.checked)}
                          className="h-4 w-4 accent-brand"
                        />
                      </label>
                      <ul className="list-disc space-y-1 pl-4 text-xs">
                        {result.achievements.map((a, i) => (
                          <li key={i}>{a}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>

              {/* Sticky Apply Bar */}
              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border bg-background px-4 py-2.5 text-xs font-bold hover:border-brand"
                >
                  Keep Original
                </button>
                <button
                  type="button"
                  onClick={handleApply}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-emerald-700"
                >
                  <Check className="h-4 w-4" /> Apply Selected Upgrades to Resume
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
