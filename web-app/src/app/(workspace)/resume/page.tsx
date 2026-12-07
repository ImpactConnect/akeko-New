"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Printer,
  Sparkles,
  CheckCircle2,
  Save,
  Plus,
  Trash2,
  FileText,
  Target,
  Mail,
  FolderOpen,
  Share2,
  Copy,
  Check,
  Download,
  Loader2,
  AlertTriangle,
} from "lucide-react";
import { useAuth } from "@/components/providers/app-providers";
import { invokeHttpFunction } from "@/lib/firebase/http-functions";
import { ResumeA4Preview } from "@/components/resume/resume-a4-preview";
import {
  DEFAULT_RESUME_DRAFT,
  listUserResumes,
  saveUserResume,
  type WebResumeDocument,
} from "@/services/resume-web-service";

type StudioTab = "editor" | "ats" | "cover-letter" | "saved";

interface KeywordAnalysisResult {
  matchScore?: number;
  matchedKeywords?: string[];
  missingKeywords?: string[];
  summary?: string;
}

interface AuditFeedbackItem {
  id?: string;
  section?: string;
  title?: string;
  issue?: string;
  suggestion?: string;
  severity?: string;
}

function ResumeStudioInner() {
  const { firebaseUser, profile } = useAuth();
  const searchParams = useSearchParams();
  const targetRoleParam = searchParams.get("targetRole");

  const [activeTab, setActiveTab] = useState<StudioTab>("editor");
  const [resume, setResume] = useState<WebResumeDocument>(() => ({
    ...DEFAULT_RESUME_DRAFT,
    ...(targetRoleParam
      ? {
          targetJobTitle: targetRoleParam,
          headline: `Aspiring ${targetRoleParam}`,
        }
      : {}),
  }));
  const [skillsInput, setSkillsInput] = useState(DEFAULT_RESUME_DRAFT.skills.join(", "));
  const [savedResumes, setSavedResumes] = useState<WebResumeDocument[]>([]);

  // Actions state
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [rewritingId, setRewritingId] = useState<string | null>(null);
  const [auditing, setAuditing] = useState(false);
  const [auditScore, setAuditScore] = useState<number | null>(null);
  const [auditFeedback, setAuditFeedback] = useState<AuditFeedbackItem[]>([]);
  const [keywordAnalysis, setKeywordAnalysis] = useState<KeywordAnalysisResult | null>(null);

  // Cover letter state
  const [coverTone, setCoverTone] = useState("professional");
  const [generatingCover, setGeneratingCover] = useState(false);
  const [coverLetterText, setCoverLetterText] = useState("");
  const [copiedCover, setCopiedCover] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  const [exportingDocx, setExportingDocx] = useState(false);

  // Pre-fill profile info & load user resumes when signed in
  useEffect(() => {
    if (!firebaseUser) return;
    listUserResumes(firebaseUser.uid)
      .then((list) => {
        setSavedResumes(list);
        if (list.length > 0 && !targetRoleParam) {
          setResume(list[0]);
          setSkillsInput(list[0].skills.join(", "));
        } else if (profile) {
          const profileLocation = [profile.city, profile.state, profile.country]
            .filter(Boolean)
            .join(", ");
          const profileSkills =
            profile.skills && profile.skills.length > 0
              ? profile.skills
              : profile.currentCourses && profile.currentCourses.length > 0
                ? profile.currentCourses
                : DEFAULT_RESUME_DRAFT.skills;

          setResume((prev) => ({
            ...prev,
            fullName: profile.fullName || prev.fullName,
            email: profile.email || prev.email,
            location: profileLocation || prev.location,
            targetJobTitle: targetRoleParam || profile.targetRole || prev.targetJobTitle,
            headline:
              targetRoleParam ||
              profile.currentJobTitle ||
              profile.specialization ||
              profile.discipline ||
              prev.headline,
            skills: profileSkills,
            education:
              profile.institution || profile.discipline
                ? [
                    {
                      id: "edu-profile",
                      degree: [profile.highestQualification || profile.currentLevel, profile.discipline]
                        .filter(Boolean)
                        .join(" in ") || prev.education[0]?.degree || "",
                      institution:
                        profile.institution || prev.education[0]?.institution || "",
                      year: profile.expectedGraduationYear || prev.education[0]?.year || "",
                    },
                  ]
                : prev.education,
          }));
          setSkillsInput(profileSkills.join(", "));
        }
      })
      .catch(() => {});
  }, [firebaseUser, profile, targetRoleParam]);

  const localAtsScore =
    auditScore ??
    Math.min(
      98,
      50 +
        (resume.summary.length > 80 ? 12 : 4) +
        (resume.skills.length >= 6 ? 14 : 6) +
        (resume.experience.some((e) => e.bullets.includes("•")) ? 14 : 5) +
        (resume.education.length > 0 ? 6 : 0)
    );

  const persistResume = async (override?: WebResumeDocument): Promise<string | null> => {
    const target = override || resume;
    if (!firebaseUser) {
      setSaveNotice("Sign in with your Akeko+ account to save resumes to Firestore and run Cloud AI audits.");
      return null;
    }
    setSaving(true);
    setSaveNotice(null);
    try {
      const id = await saveUserResume(firebaseUser.uid, target);
      const updated = { ...target, id };
      setResume(updated);
      setSavedResumes((prev) => {
        const filtered = prev.filter((r) => r.id !== id);
        return [updated, ...filtered];
      });
      setSaveNotice("Saved to Firestore (synced with your Akeko+ mobile account).");
      return id;
    } catch (err: unknown) {
      setSaveNotice(err instanceof Error ? err.message : "Failed to save resume.");
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleRewriteExperience = async (expId: string, text: string, title: string, company: string) => {
    setRewritingId(expId);
    try {
      const res = await invokeHttpFunction<{ text?: string; rewritten?: string; bullets?: string[] }>(
        "rewriteResumeText",
        {
          kind: "experience",
          text,
          job: { title, company },
          target: {
            titles: [resume.targetJobTitle || title],
            seniority: "entry",
          },
        }
      );
      const improved = Array.isArray(res.bullets)
        ? res.bullets.map((b) => `• ${b}`).join("\n")
        : res.rewritten || res.text;
      if (improved) {
        setResume((prev) => ({
          ...prev,
          experience: prev.experience.map((e) =>
            e.id === expId ? { ...e, bullets: improved } : e
          ),
        }));
      }
    } catch {
      setSaveNotice("Sign in to polish bullets with `rewriteResumeText` AI.");
    } finally {
      setRewritingId(null);
    }
  };

  const handleRunAtsAudit = async () => {
    setAuditing(true);
    setSaveNotice(null);

    // Local instant keyword comparison as fallback or immediate feedback
    const jdWords = (resume.targetJobDescription || "")
      .toLowerCase()
      .match(/\b[a-z][a-z0-9+#.-]{2,}\b/g) || [];
    const commonStop = new Set([
      "the", "and", "for", "with", "are", "you", "our", "looking", "strong", "skills", "will", "have", "that", "this", "from", "your",
    ]);
    const uniqueJd = Array.from(new Set(jdWords.filter((w) => !commonStop.has(w)))).slice(0, 14);
    const resumeCorpus = `${resume.summary} ${resume.skills.join(" ")} ${resume.experience
      .map((e) => `${e.title} ${e.bullets}`)
      .join(" ")}`.toLowerCase();

    const localMatched = uniqueJd.filter((k) => resumeCorpus.includes(k));
    const localMissing = uniqueJd.filter((k) => !resumeCorpus.includes(k));

    if (!firebaseUser) {
      const pct = uniqueJd.length
        ? Math.round((localMatched.length / uniqueJd.length) * 100)
        : 78;
      setAuditScore(Math.max(62, Math.min(96, pct)));
      setKeywordAnalysis({
        matchScore: pct,
        matchedKeywords: localMatched,
        missingKeywords: localMissing,
        summary:
          "Local keyword preview complete. Sign in to run the full 5-credit AI Resume Auditor (`analyzeResumeVsJob` + `analyzeKeywords`).",
      });
      setAuditFeedback([
        {
          id: "local-1",
          section: "Experience",
          title: "Quantify measurable outcomes",
          suggestion:
            "Include concrete metrics (%, users served, latency reduced, revenue impact) in every bullet.",
        },
        {
          id: "local-2",
          section: "Keywords",
          title: "Mirror missing job description keywords",
          suggestion:
            localMissing.length > 0
              ? `Consider adding relevant terms like ${localMissing.slice(0, 5).join(", ")} where truthful.`
              : "Great keyword coverage against this job description!",
        },
      ]);
      setAuditing(false);
      return;
    }

    try {
      const rid = (await persistResume()) || resume.id;
      if (!rid) return;

      const [auditRes, kwRes] = await Promise.allSettled([
        invokeHttpFunction<{
          overallScore?: number;
          score?: number;
          atsScore?: number;
          feedback?: AuditFeedbackItem[];
          issues?: AuditFeedbackItem[];
        }>("analyzeResumeVsJob", { resumeId: rid }),
        resume.targetJobDescription
          ? invokeHttpFunction<{
              matchScore?: number;
              matchPercentage?: number;
              matched?: string[];
              missing?: string[];
              matchedKeywords?: string[];
              missingKeywords?: string[];
            }>("analyzeKeywords", {
              resumeId: rid,
              jobDescription: resume.targetJobDescription,
            })
          : Promise.resolve(null),
      ]);

      if (auditRes.status === "fulfilled" && auditRes.value) {
        const d = auditRes.value;
        const resolvedScore = d.overallScore ?? d.atsScore ?? d.score ?? null;
        if (typeof resolvedScore === "number") setAuditScore(resolvedScore);
        const fb = d.feedback || d.issues || [];
        if (Array.isArray(fb)) setAuditFeedback(fb);
      }

      if (kwRes.status === "fulfilled" && kwRes.value) {
        const k = kwRes.value;
        setKeywordAnalysis({
          matchScore: k.matchScore ?? k.matchPercentage,
          matchedKeywords: k.matchedKeywords || k.matched || localMatched,
          missingKeywords: k.missingKeywords || k.missing || localMissing,
        });
      } else {
        setKeywordAnalysis({
          matchedKeywords: localMatched,
          missingKeywords: localMissing,
        });
      }
    } catch (err: unknown) {
      setSaveNotice(err instanceof Error ? err.message : "ATS audit failed.");
    } finally {
      setAuditing(false);
    }
  };

  const handleGenerateCoverLetter = async () => {
    setGeneratingCover(true);
    setSaveNotice(null);

    if (!firebaseUser) {
      setCoverLetterText(
        `Dear Hiring Team at ${resume.targetCompany || "your organization"},\n\nI am writing to express my strong interest in the ${
          resume.targetJobTitle || "role"
        } position. As a ${resume.headline}, I bring hands-on experience in ${resume.skills
          .slice(0, 5)
          .join(", ")}.\n\n${resume.summary}\n\nI would welcome the opportunity to contribute to ${
          resume.targetCompany || "your team"
        } and discuss how my background aligns with your goals.\n\nWarm regards,\n${resume.fullName}\n${resume.email}`
      );
      setGeneratingCover(false);
      return;
    }

    try {
      const rid = (await persistResume()) || resume.id;
      if (!rid) return;
      const res = await invokeHttpFunction<{
        coverLetter?: string;
        content?: string;
        text?: string;
      }>("generateCoverLetter", {
        resumeId: rid,
        jobTitle: resume.targetJobTitle || resume.headline || "Target Role",
        company: resume.targetCompany || "Hiring Organization",
        jobDescription: resume.targetJobDescription || "",
        tone: coverTone,
        candidateInfo: {
          name: resume.fullName,
          email: resume.email,
          phone: resume.phone,
          location: resume.location,
        },
      });
      setCoverLetterText(
        res.coverLetter || res.content || res.text || "Cover letter generated."
      );
    } catch (err: unknown) {
      setSaveNotice(
        err instanceof Error ? err.message : "Could not generate cover letter."
      );
    } finally {
      setGeneratingCover(false);
    }
  };

  const handleExportDocx = async () => {
    if (!firebaseUser) {
      setSaveNotice("Sign in to export a cloud-formatted DOCX via `exportResume`, or use Export PDF right now.");
      return;
    }
    setExportingDocx(true);
    try {
      const rid = (await persistResume()) || resume.id;
      if (!rid) return;
      const res = await invokeHttpFunction<{ url?: string }>("exportResume", {
        resumeId: rid,
        format: "docx",
      });
      if (res.url) {
        window.open(res.url, "_blank", "noopener,noreferrer");
      }
    } catch (err: unknown) {
      setSaveNotice(err instanceof Error ? err.message : "DOCX export failed.");
    } finally {
      setExportingDocx(false);
    }
  };

  const handleToggleShare = async () => {
    const nextPublic = !resume.isPublic;
    const updated = { ...resume, isPublic: nextPublic };
    setResume(updated);
    const rid = await persistResume(updated);
    if (rid && nextPublic && typeof window !== "undefined") {
      const shareUrl = `${window.location.origin}/p/${rid}`;
      navigator.clipboard?.writeText(shareUrl).catch(() => {});
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2500);
      setSaveNotice(`Public portfolio link enabled & copied: ${shareUrl}`);
    }
  };

  const addSkillChip = (kw: string) => {
    const normalized = kw.trim();
    if (!normalized) return;
    if (resume.skills.some((s) => s.toLowerCase() === normalized.toLowerCase())) return;
    const nextSkills = [...resume.skills, normalized];
    setResume((prev) => ({ ...prev, skills: nextSkills }));
    setSkillsInput(nextSkills.join(", "));
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {/* Top Studio Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <h1 className="font-heading text-lg font-extrabold">
              Resume, ATS Auditor &amp; Cover Letter Studio
            </h1>
            <p className="text-xs text-muted-foreground">
              Live 50/50 A4 Studio · Synced with `resumes` collection &amp; Cloud AI Auditor
            </p>
          </div>
          <div className="inline-flex rounded-xl border bg-background p-0.5 text-[11px] font-bold">
            {(["executive", "modern", "minimal"] as const).map((tpl) => (
              <button
                key={tpl}
                type="button"
                onClick={() => setResume((prev) => ({ ...prev, template: tpl }))}
                className={`rounded-lg px-2.5 py-1 capitalize transition ${
                  resume.template === tpl ? "bg-brand text-white" : "text-muted-foreground"
                }`}
              >
                {tpl}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" /> ATS: {localAtsScore}/100
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => persistResume()}
            className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3.5 py-2 text-xs font-semibold hover:border-brand"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5 text-brand" />}
            Save
          </button>
          <button
            type="button"
            onClick={handleToggleShare}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
              resume.isPublic
                ? "border-cyan-500 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300"
                : "bg-background hover:border-brand"
            }`}
          >
            {copiedShare ? <Check className="h-3.5 w-3.5" /> : <Share2 className="h-3.5 w-3.5" />}
            {resume.isPublic ? "Public Link On" : "Share Link"}
          </button>
          <button
            type="button"
            disabled={exportingDocx}
            onClick={handleExportDocx}
            className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3 py-2 text-xs font-semibold hover:border-brand"
          >
            <Download className="h-3.5 w-3.5" /> DOCX
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white hover:bg-brand-dark"
          >
            <Printer className="h-3.5 w-3.5" /> Export PDF
          </button>
        </div>
      </div>

      {saveNotice && (
        <div className="rounded-xl border border-brand/25 bg-brand-light/70 px-4 py-2.5 text-xs font-medium text-foreground">
          {saveNotice}
        </div>
      )}

      {/* 50/50 Split Studio */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Pane: Tabbed Editor, ATS Auditor, Cover Letter, Saved */}
        <div className="flex flex-col rounded-2xl border bg-card lg:col-span-6">
          <div className="flex flex-wrap gap-1 border-b p-2">
            {[
              { id: "editor" as const, label: "Resume Editor", icon: FileText },
              { id: "ats" as const, label: "ATS Auditor", icon: Target },
              { id: "cover-letter" as const, label: "Cover Letter", icon: Mail },
              { id: "saved" as const, label: `Saved (${savedResumes.length})`, icon: FolderOpen },
            ].map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                    activeTab === tab.id
                      ? "bg-brand-light text-brand"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" /> {tab.label}
                </button>
              );
            })}
          </div>

          <div className="max-h-[760px] flex-1 space-y-5 overflow-y-auto p-5">
            {activeTab === "editor" && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="text-xs font-semibold">Full Name</label>
                    <input
                      value={resume.fullName}
                      onChange={(e) => setResume({ ...resume, fullName: e.target.value })}
                      className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-sm outline-none focus:border-brand"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold">Professional Headline</label>
                    <input
                      value={resume.headline}
                      onChange={(e) => setResume({ ...resume, headline: e.target.value })}
                      className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-sm outline-none focus:border-brand"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold">Email</label>
                    <input
                      value={resume.email}
                      onChange={(e) => setResume({ ...resume, email: e.target.value })}
                      className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-sm outline-none focus:border-brand"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold">Phone &amp; Location</label>
                    <input
                      value={resume.location}
                      onChange={(e) => setResume({ ...resume, location: e.target.value })}
                      className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-sm outline-none focus:border-brand"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold">Professional Summary</label>
                  <textarea
                    rows={3}
                    value={resume.summary}
                    onChange={(e) => setResume({ ...resume, summary: e.target.value })}
                    className="mt-1 w-full rounded-xl border bg-background p-3 text-sm outline-none focus:border-brand"
                  />
                </div>

                {/* Dynamic Experience Section */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="font-heading text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      Experience
                    </h2>
                    <button
                      type="button"
                      onClick={() =>
                        setResume({
                          ...resume,
                          experience: [
                            ...resume.experience,
                            {
                              id: `exp-${Date.now()}`,
                              title: "Role Title",
                              company: "Organization",
                              period: "2025 – Present",
                              bullets: "• Describe measurable impact here.",
                            },
                          ],
                        })
                      }
                      className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Role
                    </button>
                  </div>

                  {resume.experience.map((exp) => (
                    <div key={exp.id} className="space-y-2.5 rounded-2xl border bg-background p-4">
                      <div className="grid gap-2 sm:grid-cols-3">
                        <input
                          value={exp.title}
                          onChange={(e) =>
                            setResume({
                              ...resume,
                              experience: resume.experience.map((item) =>
                                item.id === exp.id ? { ...item, title: e.target.value } : item
                              ),
                            })
                          }
                          placeholder="Job Title"
                          className="rounded-lg border bg-card px-2.5 py-1.5 text-xs font-semibold outline-none"
                        />
                        <input
                          value={exp.company}
                          onChange={(e) =>
                            setResume({
                              ...resume,
                              experience: resume.experience.map((item) =>
                                item.id === exp.id ? { ...item, company: e.target.value } : item
                              ),
                            })
                          }
                          placeholder="Company"
                          className="rounded-lg border bg-card px-2.5 py-1.5 text-xs outline-none"
                        />
                        <input
                          value={exp.period}
                          onChange={(e) =>
                            setResume({
                              ...resume,
                              experience: resume.experience.map((item) =>
                                item.id === exp.id ? { ...item, period: e.target.value } : item
                              ),
                            })
                          }
                          placeholder="Dates"
                          className="rounded-lg border bg-card px-2.5 py-1.5 text-xs outline-none"
                        />
                      </div>

                      <textarea
                        rows={3}
                        value={exp.bullets}
                        onChange={(e) =>
                          setResume({
                            ...resume,
                            experience: resume.experience.map((item) =>
                              item.id === exp.id ? { ...item, bullets: e.target.value } : item
                            ),
                          })
                        }
                        className="w-full rounded-lg border bg-card p-2.5 text-xs leading-relaxed outline-none"
                      />

                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          disabled={rewritingId === exp.id}
                          onClick={() =>
                            handleRewriteExperience(exp.id, exp.bullets, exp.title, exp.company)
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/10 px-2.5 py-1 text-[11px] font-bold text-cyan-700 dark:text-cyan-300"
                        >
                          <Sparkles className="h-3 w-3" />
                          {rewritingId === exp.id ? "Rewriting..." : "AI Polish Bullets"}
                        </button>
                        {resume.experience.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setResume({
                                ...resume,
                                experience: resume.experience.filter((item) => item.id !== exp.id),
                              })
                            }
                            className="text-muted-foreground hover:text-red-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Education */}
                <div className="space-y-2.5">
                  <h2 className="font-heading text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Education
                  </h2>
                  {resume.education.map((edu) => (
                    <div key={edu.id} className="grid gap-2 rounded-2xl border bg-background p-3 sm:grid-cols-2">
                      <input
                        value={edu.degree}
                        onChange={(e) =>
                          setResume({
                            ...resume,
                            education: resume.education.map((item) =>
                              item.id === edu.id ? { ...item, degree: e.target.value } : item
                            ),
                          })
                        }
                        placeholder="Degree / Program"
                        className="rounded-lg border bg-card px-2.5 py-1.5 text-xs font-semibold outline-none"
                      />
                      <input
                        value={edu.institution}
                        onChange={(e) =>
                          setResume({
                            ...resume,
                            education: resume.education.map((item) =>
                              item.id === edu.id ? { ...item, institution: e.target.value } : item
                            ),
                          })
                        }
                        placeholder="University / School"
                        className="rounded-lg border bg-card px-2.5 py-1.5 text-xs outline-none"
                      />
                      <input
                        value={edu.year}
                        onChange={(e) =>
                          setResume({
                            ...resume,
                            education: resume.education.map((item) =>
                              item.id === edu.id ? { ...item, year: e.target.value } : item
                            ),
                          })
                        }
                        placeholder="Graduation Year"
                        className="rounded-lg border bg-card px-2.5 py-1.5 text-xs outline-none"
                      />
                      <input
                        value={edu.gpa || ""}
                        onChange={(e) =>
                          setResume({
                            ...resume,
                            education: resume.education.map((item) =>
                              item.id === edu.id ? { ...item, gpa: e.target.value } : item
                            ),
                          })
                        }
                        placeholder="CGPA / Honours (optional)"
                        className="rounded-lg border bg-card px-2.5 py-1.5 text-xs outline-none"
                      />
                    </div>
                  ))}
                </div>

                {/* Skills */}
                <div>
                  <label className="text-xs font-semibold">Core Skills (comma separated)</label>
                  <input
                    value={skillsInput}
                    onChange={(e) => {
                      setSkillsInput(e.target.value);
                      setResume({
                        ...resume,
                        skills: e.target.value
                          .split(",")
                          .map((s) => s.trim())
                          .filter(Boolean),
                      });
                    }}
                    className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-sm outline-none focus:border-brand"
                  />
                </div>
              </>
            )}

            {activeTab === "ats" && (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="text-xs font-semibold">Target Job Title</label>
                    <input
                      value={resume.targetJobTitle || ""}
                      onChange={(e) => setResume({ ...resume, targetJobTitle: e.target.value })}
                      placeholder="e.g. Junior Software Engineer"
                      className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-sm outline-none focus:border-brand"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold">Target Company</label>
                    <input
                      value={resume.targetCompany || ""}
                      onChange={(e) => setResume({ ...resume, targetCompany: e.target.value })}
                      placeholder="e.g. Paystack, Flutterwave, Google"
                      className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-sm outline-none focus:border-brand"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold">Paste Target Job Description</label>
                  <textarea
                    rows={5}
                    value={resume.targetJobDescription || ""}
                    onChange={(e) =>
                      setResume({ ...resume, targetJobDescription: e.target.value })
                    }
                    placeholder="Paste the job posting requirements here to run ATS Audit & Keyword Gap Analysis..."
                    className="mt-1 w-full rounded-xl border bg-background p-3 text-sm outline-none focus:border-brand"
                  />
                </div>

                <button
                  type="button"
                  disabled={auditing}
                  onClick={handleRunAtsAudit}
                  className="ai-gradient-bg inline-flex w-full items-center justify-center gap-2 rounded-xl py-3 text-xs font-bold text-white shadow-md disabled:opacity-50"
                >
                  {auditing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  {auditing ? "Running ATS Audit & Keyword Analysis..." : "Run AI ATS Audit & Keyword Gap Analysis"}
                </button>

                {keywordAnalysis && (
                  <div className="space-y-3 rounded-2xl border bg-background p-4">
                    <h3 className="font-heading text-sm font-bold">Keyword Match Breakdown</h3>
                    {keywordAnalysis.summary && (
                      <p className="text-xs text-muted-foreground">{keywordAnalysis.summary}</p>
                    )}

                    {keywordAnalysis.matchedKeywords && keywordAnalysis.matchedKeywords.length > 0 && (
                      <div>
                        <p className="mb-1.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                          Matched Keywords ({keywordAnalysis.matchedKeywords.length})
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {keywordAnalysis.matchedKeywords.map((k) => (
                            <span
                              key={k}
                              className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"
                            >
                              ✓ {k}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {keywordAnalysis.missingKeywords && keywordAnalysis.missingKeywords.length > 0 && (
                      <div>
                        <p className="mb-1.5 text-[11px] font-bold text-amber-600 dark:text-amber-400">
                          Missing Keywords (click to add to Skills)
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {keywordAnalysis.missingKeywords.map((k) => (
                            <button
                              key={k}
                              type="button"
                              onClick={() => addSkillChip(k)}
                              className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 hover:bg-amber-500/20 dark:text-amber-300"
                            >
                              + {k}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {auditFeedback.length > 0 && (
                  <div className="space-y-2.5">
                    <h3 className="font-heading text-sm font-bold">Actionable Recruiter Feedback</h3>
                    {auditFeedback.map((fb, i) => (
                      <div key={fb.id || i} className="rounded-xl border bg-background p-3.5 text-xs">
                        <p className="flex items-center gap-1.5 font-bold text-foreground">
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                          {fb.title || fb.section || "Optimization Tip"}
                        </p>
                        <p className="mt-1 text-muted-foreground">{fb.suggestion || fb.issue}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === "cover-letter" && (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <input
                    value={resume.targetJobTitle || ""}
                    onChange={(e) => setResume({ ...resume, targetJobTitle: e.target.value })}
                    placeholder="Target Role"
                    className="rounded-xl border bg-background px-3 py-2 text-xs font-semibold outline-none"
                  />
                  <input
                    value={resume.targetCompany || ""}
                    onChange={(e) => setResume({ ...resume, targetCompany: e.target.value })}
                    placeholder="Company Name"
                    className="rounded-xl border bg-background px-3 py-2 text-xs outline-none"
                  />
                  <select
                    value={coverTone}
                    onChange={(e) => setCoverTone(e.target.value)}
                    className="rounded-xl border bg-background px-3 py-2 text-xs font-semibold outline-none"
                  >
                    <option value="professional">Professional Tone</option>
                    <option value="confident">Confident &amp; Bold</option>
                    <option value="enthusiastic">Entry-Level Enthusiastic</option>
                    <option value="academic">Academic / Scholarship</option>
                  </select>
                </div>

                <button
                  type="button"
                  disabled={generatingCover}
                  onClick={handleGenerateCoverLetter}
                  className="ai-gradient-bg inline-flex w-full items-center justify-center gap-2 rounded-xl py-3 text-xs font-bold text-white shadow-md disabled:opacity-50"
                >
                  <Sparkles className="h-4 w-4" />
                  {generatingCover ? "Drafting Cover Letter..." : "Generate Tailored Cover Letter"}
                </button>

                {coverLetterText && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold">Generated Cover Letter (Editable)</span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(coverLetterText).catch(() => {});
                          setCopiedCover(true);
                          setTimeout(() => setCopiedCover(false), 2000);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold"
                      >
                        {copiedCover ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                        {copiedCover ? "Copied" : "Copy"}
                      </button>
                    </div>
                    <textarea
                      rows={13}
                      value={coverLetterText}
                      onChange={(e) => setCoverLetterText(e.target.value)}
                      className="w-full rounded-2xl border bg-background p-4 text-xs leading-relaxed outline-none focus:border-brand"
                    />
                  </div>
                )}
              </div>
            )}

            {activeTab === "saved" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-muted-foreground">
                    Resumes saved in Firestore sync across Android &amp; Web.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setResume({ ...DEFAULT_RESUME_DRAFT, id: "" });
                      setSkillsInput(DEFAULT_RESUME_DRAFT.skills.join(", "));
                      setActiveTab("editor");
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-brand px-3 py-1.5 text-xs font-bold text-white"
                  >
                    <Plus className="h-3.5 w-3.5" /> New Blank
                  </button>
                </div>

                {savedResumes.length === 0 ? (
                  <div className="rounded-2xl border border-dashed bg-background p-6 text-center text-xs text-muted-foreground">
                    {firebaseUser
                      ? "No saved resumes yet. Click Save in the toolbar to store your first cloud resume."
                      : "Sign in to access your cloud resumes from Firestore."}
                  </div>
                ) : (
                  savedResumes.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setResume(item);
                        setSkillsInput(item.skills.join(", "));
                        setActiveTab("editor");
                      }}
                      className={`flex w-full items-center justify-between rounded-2xl border p-4 text-left transition ${
                        resume.id === item.id
                          ? "border-brand bg-brand-light/60"
                          : "bg-background hover:border-brand/40"
                      }`}
                    >
                      <div>
                        <p className="text-sm font-bold">{item.title || item.fullName}</p>
                        <p className="text-xs text-muted-foreground">{item.headline}</p>
                      </div>
                      <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-semibold capitalize">
                        {item.template}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Pane: Live A4 Paper Preview */}
        <div className="rounded-2xl border bg-slate-100/90 p-5 dark:bg-slate-900/60 lg:col-span-6">
          <ResumeA4Preview resume={resume} />
        </div>
      </div>
    </div>
  );
}

export default function ResumeStudioPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl rounded-2xl border bg-card p-8 text-sm text-muted-foreground">
          Loading Resume Studio...
        </div>
      }
    >
      <ResumeStudioInner />
    </Suspense>
  );
}
