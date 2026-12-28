"use client";

import Link from "next/link";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  Bot,
  Briefcase,
  Check,
  CheckCircle2,
  Copy,
  CopyPlus,
  Download,
  Eye,
  FileText,
  FileUp,
  FolderOpen,
  Globe,
  GraduationCap,
  Kanban,
  Linkedin,
  Loader2,
  Mail,
  Mic,
  Plus,
  Printer,
  Save,
  Share2,
  Layers,
  Target,
  Trash2,
  Wand2,
} from "lucide-react";
import { useAuth } from "@/components/providers/app-providers";
import { invokeHttpFunction } from "@/lib/firebase/http-functions";
import {
  ResumeA4Preview,
  ResumeAtsRobotPreview,
} from "@/components/resume/resume-a4-preview";
import { TailorFromUrlModal } from "@/components/resume/tailor-from-url-modal";
import { UploadCvModal } from "@/components/resume/upload-cv-modal";
import { ResumeCoachDialog } from "@/components/resume/resume-coach-dialog";
import {
  GenerateResumePickerModal,
  type GenerateResumeAction,
} from "@/components/resume/generate-resume-picker-modal";
import { CoverLetterCreatorModal } from "@/components/resume/cover-letter-creator-modal";
import { ResumeStudioLanding } from "@/components/resume/resume-studio-landing";
import { AiScratchDraftModal } from "@/components/resume/ai-scratch-draft-modal";
import { AiFinetuneDraftModal } from "@/components/resume/ai-finetune-draft-modal";
import {
  callGeneratePositioningKit,
  createProfileResumeDraft,
  deleteUserResume,
  fetchResumeEcosystemContext,
  listUserResumes,
  saveUserResume,
  uploadResumePhoto,
  type CandidatePositioningKit,
  type ResumeDocumentMode,
  type ResumeTemplateId,
  type WebResumeDocument,
} from "@/services/resume-web-service";
import { getExperienceTrack } from "@/config/experience-tracks";

type StudioTab = "editor" | "ats" | "positioning" | "saved";
type KitSubTab = "cover" | "sop" | "linkedin" | "pitch";

interface KeywordAnalysisResult {
  matchScore?: number;
  matchedKeywords?: string[];
  missingKeywords?: string[];
  categorized?: {
    technical?: string[];
    soft?: string[];
    industry?: string[];
  };
  summary?: string;
}

interface AuditFeedbackItem {
  id?: string;
  section?: string | null;
  category?: string;
  title?: string;
  description?: string;
  issue?: string;
  suggestion?: string;
  priority?: string;
}

function ResumeStudioInner() {
  const { firebaseUser, profile } = useAuth();
  const searchParams = useSearchParams();
  const track = useMemo(() => getExperienceTrack(profile), [profile]);

  const targetRoleParam = searchParams.get("targetRole");
  const companyParam = searchParams.get("company");
  const descParam = searchParams.get("description");
  const sourceUrlParam = searchParams.get("sourceUrl");

  const [view, setView] = useState<"landing" | "studio">(() =>
    Boolean(targetRoleParam || companyParam || descParam) ? "studio" : "landing"
  );
  const [preferredTemplate, setPreferredTemplate] =
    useState<ResumeTemplateId>("sidebar");
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [activeTab, setActiveTab] = useState<StudioTab>("editor");
  const [previewMode, setPreviewMode] = useState<"paper" | "ats">("paper");
  const [resume, setResume] = useState<WebResumeDocument>(() =>
    createProfileResumeDraft(null, {
      targetRole: targetRoleParam,
      targetCompany: companyParam,
      targetJobDescription: descParam,
      sourceJobUrl: sourceUrlParam,
    })
  );
  const [skillsInput, setSkillsInput] = useState("");
  const [softSkillsInput, setSoftSkillsInput] = useState("");
  const [languagesInput, setLanguagesInput] = useState("");
  const [savedResumes, setSavedResumes] = useState<WebResumeDocument[]>([]);
  const [initializedForUid, setInitializedForUid] = useState<string | null>(null);

  // Ecosystem sync context (CGPA + Career Advisor)
  const [ecoContext, setEcoContext] = useState<{
    cgpaText: string | null;
    cgpaCourses: string[];
    careerTopMatch: string | null;
    careerArchetype: string | null;
  } | null>(null);

  // Modals
  const [generatePickerOpen, setGeneratePickerOpen] = useState(false);
  const [aiScratchOpen, setAiScratchOpen] = useState(false);
  const [finetuneOpen, setFinetuneOpen] = useState(false);
  const [tailorModalOpen, setTailorModalOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [coverLetterModalOpen, setCoverLetterModalOpen] = useState(false);
  const [coachOpen, setCoachOpen] = useState(false);
  const [aiCoachingTips, setAiCoachingTips] = useState<string[]>([]);

  // Actions state
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [rewritingId, setRewritingId] = useState<string | null>(null);
  const [fixingFeedbackId, setFixingFeedbackId] = useState<string | null>(null);
  const [auditing, setAuditing] = useState(false);
  const [auditScore, setAuditScore] = useState<number | null>(null);
  const [auditFeedback, setAuditFeedback] = useState<AuditFeedbackItem[]>([]);
  const [keywordAnalysis, setKeywordAnalysis] = useState<KeywordAnalysisResult | null>(null);

  // Positioning Kit state
  const [kitSubTab, setKitSubTab] = useState<KitSubTab>("cover");
  const [coverTone, setCoverTone] = useState("professional");
  const [generatingKit, setGeneratingKit] = useState(false);
  const [kit, setKit] = useState<CandidatePositioningKit>({
    coverLetter: "",
    statementOfPurpose: "",
    linkedinHeadline: "",
    linkedinAbout: "",
    coldOutreachMessage: "",
    elevatorPitch: "",
  });
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);
  const [exportingDocx, setExportingDocx] = useState(false);

  const syncSkillInputs = (doc: WebResumeDocument) => {
    setSkillsInput((doc.skills || []).join(", "));
    setSoftSkillsInput((doc.softSkills || []).join(", "));
    setLanguagesInput((doc.languages || []).join(", "));
  };

  // Load user's saved resumes + ecosystem context once profile is ready
  useEffect(() => {
    if (!firebaseUser || initializedForUid === firebaseUser.uid) return;
    setInitializedForUid(firebaseUser.uid);

    fetchResumeEcosystemContext(firebaseUser.uid)
      .then((ctx) => setEcoContext(ctx))
      .catch(() => {});

    listUserResumes(firebaseUser.uid)
      .then((list) => {
        setSavedResumes(list);
        const hasOpportunityDeepLink = Boolean(targetRoleParam || companyParam || descParam);
        if (hasOpportunityDeepLink) {
          const base =
            list.length > 0
              ? {
                  ...list[0],
                  id: "",
                  title:
                    [companyParam, targetRoleParam].filter(Boolean).join(" — ") || list[0].title,
                  targetJobTitle: targetRoleParam || list[0].targetJobTitle,
                  targetCompany: companyParam || list[0].targetCompany,
                  targetJobDescription: descParam || list[0].targetJobDescription,
                  sourceJobUrl: sourceUrlParam || list[0].sourceJobUrl,
                }
              : createProfileResumeDraft(profile, {
                  targetRole: targetRoleParam,
                  targetCompany: companyParam,
                  targetJobDescription: descParam,
                  sourceJobUrl: sourceUrlParam,
                });
          setResume(base);
          syncSkillInputs(base);
          setView("studio");
          setTailorModalOpen(true);
        } else {
          // Prepare a clean profile draft in memory while staying on the Landing Page
          const fresh = createProfileResumeDraft(profile);
          setResume(fresh);
          syncSkillInputs(fresh);
        }
      })
      .catch(() => {
        const draft = createProfileResumeDraft(profile, {
          targetRole: targetRoleParam,
          targetCompany: companyParam,
          targetJobDescription: descParam,
          sourceJobUrl: sourceUrlParam,
        });
        setResume(draft);
        syncSkillInputs(draft);
      });
  }, [
    firebaseUser,
    profile,
    initializedForUid,
    targetRoleParam,
    companyParam,
    descParam,
    sourceUrlParam,
  ]);

  const stageLabel = useMemo(() => {
    if (profile?.currentClass && profile?.academicStream) {
      return `${profile.currentClass} · ${profile.academicStream}`;
    }
    if (profile?.currentClass) return profile.currentClass;
    if (profile?.institution && profile?.currentLevel) {
      return `${profile.institution} · ${profile.currentLevel}`;
    }
    return track.badge;
  }, [profile, track.badge]);

  const localAtsScore = useMemo(() => {
    if (typeof auditScore === "number") return auditScore;
    if (typeof resume.atsScore === "number") return resume.atsScore;
    let pts = 32;
    if (resume.fullName.trim() && resume.email.trim()) pts += 8;
    if (resume.summary.trim().length > 80) pts += 14;
    if (resume.skills.length >= 5) pts += 14;
    if (
      resume.experience.some((e) => e.bullets.trim().length > 20) ||
      (resume.projects || []).some((p) => p.description.trim().length > 20)
    ) {
      pts += 16;
    }
    if (resume.education.length > 0) pts += 8;
    if (resume.achievements.filter((a) => a.trim()).length > 0) pts += 6;
    return Math.min(96, pts);
  }, [auditScore, resume]);

  const persistResume = async (override?: WebResumeDocument): Promise<string | null> => {
    const target = {
      ...(override || resume),
      atsScore: auditScore ?? (override || resume).atsScore ?? localAtsScore,
    };
    if (!firebaseUser) {
      setSaveNotice("Sign in to save your resumes and run Cloud AI optimization.");
      return null;
    }
    setSaving(true);
    setSaveNotice(null);
    try {
      const id = await saveUserResume(firebaseUser.uid, target);
      const updated = { ...target, id };
      setResume(updated);
      setSavedResumes((prev) => [updated, ...prev.filter((r) => r.id !== id)]);
      setSaveNotice("Saved to cloud (synced across Web & Akeko+ Mobile).");
      return id;
    } catch (err: unknown) {
      setSaveNotice(err instanceof Error ? err.message : "Failed to save resume.");
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleApplyEcosystemSync = () => {
    if (!ecoContext) return;
    setResume((prev) => {
      const nextEdu =
        prev.education.length > 0 && ecoContext.cgpaText
          ? prev.education.map((e, i) =>
              i === 0 ? { ...e, gpa: ecoContext.cgpaText || e.gpa } : e
            )
          : prev.education;
      const mergedSkills = Array.from(
        new Set([...prev.skills, ...ecoContext.cgpaCourses.slice(0, 4)])
      );
      const next: WebResumeDocument = {
        ...prev,
        education: nextEdu,
        skills: mergedSkills,
        targetJobTitle: prev.targetJobTitle || ecoContext.careerTopMatch || "",
        headline:
          prev.headline ||
          (ecoContext.careerTopMatch ? `Aspiring ${ecoContext.careerTopMatch}` : prev.headline),
      };
      syncSkillInputs(next);
      return next;
    });
    setSaveNotice("Synced your CGPA & Career Advisor profile into this resume!");
  };

  const handleRewriteExperience = async (
    expId: string,
    text: string,
    title: string,
    company: string
  ) => {
    setRewritingId(expId);
    setSaveNotice(null);
    try {
      const res = await invokeHttpFunction<{
        text?: string;
        rewritten?: string;
        bullets?: string[];
      }>("rewriteResumeText", {
        kind: "experience",
        text,
        job: { title, company },
        target: {
          titles: [resume.targetJobTitle || title],
          seniority: resume.documentMode === "job" ? "entry" : "intern",
        },
      });
      const improved = Array.isArray(res.bullets)
        ? res.bullets.map((b) => `• ${String(b).replace(/^[•\-*]\s*/, "")}`).join("\n")
        : res.rewritten || res.text;
      if (improved) {
        setResume((prev) => ({
          ...prev,
          experience: prev.experience.map((e) =>
            e.id === expId ? { ...e, bullets: improved } : e
          ),
        }));
        setSaveNotice("Polished experience bullets with STAR impact language!");
      }
    } catch {
      setSaveNotice("Sign in to polish bullets with AI.");
    } finally {
      setRewritingId(null);
    }
  };

  const handleAiWriteSummary = async () => {
    setRewritingId("summary");
    setSaveNotice(null);
    try {
      const contextText =
        resume.summary.trim() ||
        `${resume.headline}. Skills: ${resume.skills.join(", ")}. Education: ${resume.education
          .map((e) => `${e.degree} at ${e.institution}`)
          .join("; ")}.`;
      const res = await invokeHttpFunction<{ text?: string; rewritten?: string }>(
        "rewriteResumeText",
        {
          kind: "summary",
          text: contextText,
          target: {
            titles: [resume.targetJobTitle || resume.headline || "Target Role"],
            seniority: resume.documentMode === "scholarship" ? "student" : "entry",
          },
        }
      );
      const nextSummary = res.rewritten || res.text;
      if (nextSummary) {
        setResume((prev) => ({ ...prev, summary: nextSummary.trim() }));
        setSaveNotice("Generated a sharp tailored summary!");
      }
    } catch {
      setSaveNotice("Sign in to generate an AI summary.");
    } finally {
      setRewritingId(null);
    }
  };

  const handleRunAtsAudit = async () => {
    setAuditing(true);
    setSaveNotice(null);

    const jdWords = (resume.targetJobDescription || "")
      .toLowerCase()
      .match(/\b[a-z][a-z0-9+#.-]{2,}\b/g) || [];
    const commonStop = new Set([
      "the", "and", "for", "with", "are", "you", "our", "looking", "strong",
      "skills", "will", "have", "that", "this", "from", "your", "about", "role",
    ]);
    const uniqueJd = Array.from(new Set(jdWords.filter((w) => !commonStop.has(w)))).slice(0, 14);
    const resumeCorpus = `${resume.summary} ${resume.skills.join(" ")} ${(resume.softSkills || []).join(" ")} ${resume.experience
      .map((e) => `${e.title} ${e.bullets}`)
      .join(" ")} ${(resume.projects || []).map((p) => `${p.name} ${p.technologies} ${p.description}`).join(" ")}`.toLowerCase();

    const localMatched = uniqueJd.filter((k) => resumeCorpus.includes(k));
    const localMissing = uniqueJd.filter((k) => !resumeCorpus.includes(k));

    if (!firebaseUser) {
      const pct = uniqueJd.length ? Math.round((localMatched.length / uniqueJd.length) * 100) : 74;
      setAuditScore(Math.max(55, Math.min(95, pct)));
      setKeywordAnalysis({
        matchScore: pct,
        matchedKeywords: localMatched,
        missingKeywords: localMissing,
        summary: "Local preview complete. Sign in to run the full Cloud AI ATS Auditor.",
      });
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
          summary?: string;
          feedback?: AuditFeedbackItem[];
          issues?: AuditFeedbackItem[];
          keywords?: { found?: string[]; missing?: string[] };
        }>("analyzeResumeVsJob", { resumeId: rid }),
        resume.targetJobDescription?.trim()
          ? invokeHttpFunction<{
              keywords?: { technical?: string[]; soft?: string[]; industry?: string[] };
              matching?: { present?: string[]; missing?: string[]; matchScore?: number };
              matchScore?: number;
              matchedKeywords?: string[];
              missingKeywords?: string[];
            }>("analyzeKeywords", {
              resumeId: rid,
              jobDescription: resume.targetJobDescription,
            })
          : Promise.resolve(null),
      ]);

      let fallbackFound: string[] = [];
      let fallbackMissing: string[] = [];

      if (auditRes.status === "fulfilled" && auditRes.value) {
        const d = auditRes.value;
        const resolvedScore = d.overallScore ?? d.score ?? d.atsScore ?? null;
        if (typeof resolvedScore === "number") {
          setAuditScore(resolvedScore);
          setResume((prev) => ({ ...prev, atsScore: resolvedScore }));
        }
        const fb = d.feedback || d.issues || [];
        if (Array.isArray(fb)) setAuditFeedback(fb);
        if (d.keywords?.found) fallbackFound = d.keywords.found;
        if (d.keywords?.missing) fallbackMissing = d.keywords.missing;
      }

      // FIXED: properly read `matching.present`, `matching.missing`, `matching.matchScore`
      if (kwRes.status === "fulfilled" && kwRes.value) {
        const k = kwRes.value;
        const matched = k.matching?.present || k.matchedKeywords || fallbackFound || localMatched;
        const missing = k.matching?.missing || k.missingKeywords || fallbackMissing || localMissing;
        setKeywordAnalysis({
          matchScore: k.matching?.matchScore ?? k.matchScore,
          matchedKeywords: matched,
          missingKeywords: missing,
          categorized: k.keywords,
        });
      } else {
        setKeywordAnalysis({
          matchedKeywords: fallbackFound.length > 0 ? fallbackFound : localMatched,
          missingKeywords: fallbackMissing.length > 0 ? fallbackMissing : localMissing,
        });
      }
    } catch (err: unknown) {
      setSaveNotice(err instanceof Error ? err.message : "ATS audit failed.");
    } finally {
      setAuditing(false);
    }
  };

  const handleApplyFeedbackFix = async (fb: AuditFeedbackItem) => {
    if (!firebaseUser || !fb.id || !fb.section) return;
    setFixingFeedbackId(fb.id);
    setSaveNotice(null);
    try {
      const rid = (await persistResume()) || resume.id;
      if (!rid) return;
      const res = await invokeHttpFunction<{ optimized?: string; section?: string }>(
        "optimizeResumeSection",
        {
          resumeId: rid,
          section: fb.section,
          feedbackId: fb.id,
        }
      );
      const out = (res.optimized || "").trim();
      if (!out) return;

      if (fb.section === "summary") {
        setResume((prev) => ({ ...prev, summary: out }));
        setSaveNotice("Applied AI-improved summary! Review on the live preview and click Save.");
      } else if (fb.section === "skills") {
        const added = out
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        setResume((prev) => {
          const merged = Array.from(new Set([...prev.skills, ...added]));
          setSkillsInput(merged.join(", "));
          return { ...prev, skills: merged };
        });
        setSaveNotice(`Added ${added.length} role-aligned skills to your Skills section!`);
      } else if (fb.section === "experience") {
        try {
          const parsed = JSON.parse(out.replace(/```json/gi, "").replace(/```/g, "").trim());
          if (Array.isArray(parsed) && parsed.length > 0) {
            setResume((prev) => ({
              ...prev,
              experience: parsed.map((e: Record<string, unknown>, idx: number) => ({
                id: String(e.id || prev.experience[idx]?.id || `exp-${idx}`),
                title: String(e.title || prev.experience[idx]?.title || ""),
                company: String(e.company || prev.experience[idx]?.company || ""),
                period: String(e.period || prev.experience[idx]?.period || ""),
                bullets: Array.isArray(e.bullets)
                  ? e.bullets.map((b) => `• ${String(b).replace(/^[•\-*]\s*/, "")}`).join("\n")
                  : String(e.bullets || e.achievements || e.responsibilities || ""),
              })),
            }));
            setSaveNotice("Applied AI-quantified bullets to your Experience section!");
          }
        } catch {
          setSaveNotice("AI suggested updates — use 'AI Polish Bullets' on each role in Editor.");
        }
      }
      setAuditFeedback((prev) => prev.filter((item) => item.id !== fb.id));
    } catch (err: unknown) {
      setSaveNotice(err instanceof Error ? err.message : "Could not apply AI fix.");
    } finally {
      setFixingFeedbackId(null);
    }
  };

  const handleGeneratePositioningKit = async () => {
    if (!firebaseUser) {
      setSaveNotice("Sign in to generate your full AI Opportunity Positioning Kit.");
      return;
    }
    setGeneratingKit(true);
    setSaveNotice(null);
    try {
      const result = await callGeneratePositioningKit({
        resume,
        jobTitle: resume.targetJobTitle || resume.headline || "Target Role",
        company: resume.targetCompany || "Hiring Organization",
        jobDescription: resume.targetJobDescription || "",
        opportunityType: resume.documentMode || "job",
        tone: coverTone,
      });
      setKit(result);
      setSaveNotice("Generated your Cover Letter, SOP, LinkedIn profile copy & Recruiter Pitch!");
    } catch (err: unknown) {
      setSaveNotice(
        err instanceof Error ? err.message : "Could not generate positioning kit."
      );
    } finally {
      setGeneratingKit(false);
    }
  };

  const handleExportDocx = async () => {
    if (!firebaseUser) {
      setSaveNotice("Sign in to export a cloud-formatted DOCX, or use Export PDF right now.");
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
      setSaveNotice(`Public portfolio enabled & copied: ${shareUrl}`);
    }
  };

  const handleDeleteSaved = async (rid: string) => {
    try {
      await deleteUserResume(rid);
      setSavedResumes((prev) => prev.filter((r) => r.id !== rid));
      if (resume.id === rid) {
        const fresh = createProfileResumeDraft(profile);
        setResume(fresh);
        syncSkillInputs(fresh);
      }
      setSaveNotice("Deleted saved resume version.");
    } catch {
      setSaveNotice("Could not delete resume.");
    }
  };

  const handleDuplicateSaved = async (item: WebResumeDocument) => {
    const copy: WebResumeDocument = {
      ...item,
      id: "",
      title: `${item.title} (Copy)`,
      isPublic: false,
    };
    setResume(copy);
    syncSkillInputs(copy);
    setActiveTab("editor");
    await persistResume(copy);
  };

  const addSkillChip = (kw: string) => {
    const normalized = kw.trim();
    if (!normalized) return;
    if (resume.skills.some((s) => s.toLowerCase() === normalized.toLowerCase())) return;
    const nextSkills = [...resume.skills, normalized];
    setResume((prev) => ({ ...prev, skills: nextSkills }));
    setSkillsInput(nextSkills.join(", "));
  };

  const copyText = (key: string, value: string) => {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleGenerateAction = (action: GenerateResumeAction) => {
    if (action === "scratch") {
      const fresh: WebResumeDocument = {
        ...createProfileResumeDraft(profile),
        template: preferredTemplate,
      };
      setResume(fresh);
      syncSkillInputs(fresh);
      setAuditScore(null);
      setAiCoachingTips([]);
      setAiScratchOpen(true);
    } else if (action === "upload") {
      const fresh: WebResumeDocument = {
        ...createProfileResumeDraft(profile),
        template: preferredTemplate,
      };
      setResume(fresh);
      syncSkillInputs(fresh);
      setUploadModalOpen(true);
    } else if (action === "job-link") {
      const base: WebResumeDocument = {
        ...(savedResumes[0] || createProfileResumeDraft(profile)),
        template: preferredTemplate,
      };
      setResume(base);
      syncSkillInputs(base);
      setTailorModalOpen(true);
    } else if (action === "cover-letter") {
      setCoverLetterModalOpen(true);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!firebaseUser) {
      // Fallback local preview when signed out
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          setResume((prev) => ({ ...prev, photoUrl: reader.result as string }));
        }
      };
      reader.readAsDataURL(file);
      return;
    }
    setUploadingPhoto(true);
    try {
      const url = await uploadResumePhoto(firebaseUser.uid, file);
      setResume((prev) => ({ ...prev, photoUrl: url }));
      setSaveNotice("Profile photo uploaded and added to your resume!");
    } catch (err: unknown) {
      setSaveNotice(err instanceof Error ? err.message : "Could not upload profile photo.");
    } finally {
      setUploadingPhoto(false);
    }
  };

  const firstName =
    (profile?.fullName || profile?.displayName || firebaseUser?.displayName || "Scholar").split(
      " "
    )[0];
  const defaultLocation = [profile?.city, profile?.state, profile?.country]
    .filter(Boolean)
    .join(", ");

  return (
    <>
      {view === "landing" ? (
        <ResumeStudioLanding
          stageLabel={stageLabel}
          firstName={firstName}
          selectedTemplate={preferredTemplate}
          savedResumes={savedResumes}
          onSelectTemplate={(tpl) => setPreferredTemplate(tpl)}
          onOpenGeneratePicker={() => setGeneratePickerOpen(true)}
          onOpenSavedResume={(doc) => {
            setResume(doc);
            syncSkillInputs(doc);
            setAuditScore(doc.atsScore ?? null);
            setActiveTab("editor");
            setView("studio");
          }}
          onDuplicateSavedResume={(doc) => {
            void handleDuplicateSaved(doc).then(() => setView("studio"));
          }}
          onDeleteSavedResume={(id) => void handleDeleteSaved(id)}
          onOpenCoach={() => setCoachOpen(true)}
        />
      ) : (
        <div className="mx-auto max-w-7xl space-y-5">
      {/* Top Studio Command Bar */}
      <div className="space-y-3 rounded-2xl border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setView("landing")}
                className="inline-flex items-center gap-1 rounded-lg border bg-background px-2.5 py-1 text-xs font-bold text-muted-foreground transition hover:border-brand hover:text-brand"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Resume Home
              </button>
              <h1 className="font-heading text-lg font-extrabold">
                Resume Editor &amp; ATS Optimizer
              </h1>
              <span className="rounded-full bg-brand/15 px-2.5 py-0.5 text-xs font-bold text-brand">
                {resume.documentMode === "scholarship"
                  ? "Scholarship / Admissions CV"
                  : resume.documentMode === "internship"
                    ? "SIWES / Internship CV"
                    : "Job-Winning Resume"}
              </span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Modify any generated section below, switch among the 5 resume designs, and export to
              PDF or DOCX
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setFinetuneOpen(true)}
              className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold text-white shadow-sm transition hover:opacity-95"
            >
              <Wand2 className="h-3.5 w-3.5" /> AI Fine-Tune &amp; Regenerate
            </button>
            <button
              type="button"
              onClick={() => setTailorModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3 py-2 text-xs font-bold hover:border-brand"
            >
              <Globe className="h-3.5 w-3.5 text-brand" /> Tailor from Job Link
            </button>
            <button
              type="button"
              onClick={() => setUploadModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3 py-2 text-xs font-bold hover:border-brand"
            >
              <FileUp className="h-3.5 w-3.5 text-brand" /> Upload CV
            </button>
            <button
              type="button"
              onClick={() => setCoachOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-violet-500/35 bg-violet-500/10 px-3 py-2 text-xs font-bold text-violet-600 dark:text-violet-300 hover:border-violet-500"
            >
              <Bot className="h-3.5 w-3.5" /> AI Coach
            </button>
          </div>
        </div>

        {/* Templates (5 Recruiter-Tested Designs) + Export Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex flex-wrap rounded-xl border bg-background p-0.5 text-xs font-bold">
              {(
                [
                  ["sidebar", "Sidebar Photo"],
                  ["executive", "Executive"],
                  ["modern", "Modern"],
                  ["minimal", "Minimal"],
                  ["academic", "Academic"],
                ] as Array<[ResumeTemplateId, string]>
              ).map(([tpl, label]) => (
                <button
                  key={tpl}
                  type="button"
                  onClick={() => setResume((prev) => ({ ...prev, template: tpl }))}
                  className={`rounded-lg px-2.5 py-1 transition ${
                    resume.template === tpl ? "bg-brand text-white" : "text-muted-foreground"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <select
              value={resume.documentMode || "job"}
              onChange={(e) =>
                setResume((prev) => ({
                  ...prev,
                  documentMode: e.target.value as ResumeDocumentMode,
                }))
              }
              aria-label="Resume purpose mode"
              className="rounded-xl border bg-background px-2.5 py-1.5 text-xs font-bold focus:outline-none focus:border-brand"
            >
              <option value="job">Mode: Job / Graduate</option>
              <option value="internship">Mode: SIWES / Internship</option>
              <option value="scholarship">Mode: Scholarship / Admissions</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" /> ATS: {localAtsScore}/100
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => void persistResume()}
              className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3 py-1.5 text-xs font-bold hover:border-brand"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5 text-brand" />
              )}
              Save
            </button>
            <button
              type="button"
              onClick={() => void handleToggleShare()}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                resume.isPublic
                  ? "border-cyan-500 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300"
                  : "bg-background hover:border-brand"
              }`}
            >
              {copiedShare ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Share2 className="h-3.5 w-3.5" />
              )}
              {resume.isPublic
                ? `Public (${resume.viewsCount || 0} views)`
                : "Share Portfolio"}
            </button>
            <button
              type="button"
              disabled={exportingDocx}
              onClick={() => void handleExportDocx()}
              className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3 py-1.5 text-xs font-bold hover:border-brand"
            >
              {exportingDocx ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              DOCX
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-brand-dark"
            >
              <Printer className="h-3.5 w-3.5" /> PDF
            </button>
          </div>
        </div>
      </div>

      {saveNotice && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-brand/25 bg-brand-light/70 px-4 py-2.5 text-xs font-medium text-foreground">
          <span>{saveNotice}</span>
          <button
            type="button"
            onClick={() => setSaveNotice(null)}
            className="text-xs font-bold text-brand hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 50/50 Split Studio */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* LEFT PANE: Editor, ATS Auditor, Positioning Kit, Saved */}
        <div className="flex flex-col rounded-2xl border bg-card lg:col-span-6">
          <div className="flex flex-wrap gap-1 border-b p-2">
            {[
              { id: "editor" as const, label: "Resume Editor", icon: FileText },
              { id: "ats" as const, label: "ATS Auditor", icon: Target },
              { id: "positioning" as const, label: "Positioning Kit", icon: Mail },
              { id: "saved" as const, label: `Saved (${savedResumes.length})`, icon: FolderOpen },
            ].map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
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

          <div className="max-h-[820px] flex-1 space-y-5 overflow-y-auto p-5">
            {/* ==================== TAB 1: FULL MODULAR EDITOR ==================== */}
            {activeTab === "editor" && (
              <>
                {/* 1-Click Ecosystem Sync Banner */}
                {ecoContext && (ecoContext.cgpaText || ecoContext.careerTopMatch) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-brand/25 bg-brand/5 p-3.5">
                    <div className="text-xs">
                      <p className="font-bold text-foreground">
                        Auto-fill from your Akeko+ profile
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {[
                          ecoContext.cgpaText ? `CGPA: ${ecoContext.cgpaText}` : null,
                          ecoContext.careerTopMatch
                            ? `Career Match: ${ecoContext.careerTopMatch}`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleApplyEcosystemSync}
                      className="rounded-lg bg-brand px-3 py-1.5 text-xs font-bold text-white hover:bg-brand-dark"
                    >
                      Sync to CV
                    </button>
                  </div>
                )}

                {/* Document Title */}
                <div>
                  <label className="text-xs font-semibold">Resume Version Name</label>
                  <input
                    value={resume.title}
                    onChange={(e) => setResume({ ...resume, title: e.target.value })}
                    placeholder="e.g. Master CV or Paystack SWE Intern (Tailored)"
                    className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-sm font-semibold focus:outline-none focus:border-brand"
                  />
                </div>

                {/* Complete Header & Contact Info (ALL Fields Editable + Profile Photo!) */}
                <div className="space-y-2.5">
                  <h2 className="font-heading text-xs font-bold text-muted-foreground">
                    Header, Profile Photo &amp; Contact Links
                  </h2>

                  {/* Profile Photo Upload (Used on Executive Sidebar & Modern Banner) */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-background p-3">
                    <div className="flex items-center gap-3">
                      {resume.photoUrl ? (
                        <img
                          src={resume.photoUrl}
                          alt="Profile headshot"
                          className="h-11 w-11 rounded-full border object-cover"
                        />
                      ) : (
                        <div className="flex h-11 w-11 items-center justify-center rounded-full border bg-muted text-xs font-extrabold text-muted-foreground">
                          Photo
                        </div>
                      )}
                      <div>
                        <p className="text-xs font-bold">Profile Photo (Optional)</p>
                        <p className="text-xs text-muted-foreground">
                          Displayed cleanly in the thick-margin <strong>Sidebar Photo</strong> &amp;{" "}
                          <strong>Modern</strong> designs.
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="cursor-pointer rounded-lg border bg-card px-3 py-1.5 text-xs font-bold hover:border-brand">
                        {uploadingPhoto ? "Uploading..." : resume.photoUrl ? "Change Photo" : "Upload Photo"}
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => void handlePhotoUpload(e)}
                          className="hidden"
                        />
                      </label>
                      {resume.photoUrl && (
                        <button
                          type="button"
                          onClick={() => setResume((prev) => ({ ...prev, photoUrl: "" }))}
                          className="rounded-lg border bg-card px-2.5 py-1.5 text-xs font-semibold text-rose-500 hover:border-rose-500"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="text-xs font-semibold text-muted-foreground">
                        Full Name
                      </label>
                      <input
                        value={resume.fullName}
                        onChange={(e) => setResume({ ...resume, fullName: e.target.value })}
                        placeholder="Your full name"
                        className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs font-semibold focus:outline-none focus:border-brand"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-muted-foreground">
                        Headline / Target Positioning
                      </label>
                      <input
                        value={resume.headline}
                        onChange={(e) => setResume({ ...resume, headline: e.target.value })}
                        placeholder="e.g. Computer Science Scholar · Full-Stack Builder"
                        className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-muted-foreground">
                        Email
                      </label>
                      <input
                        value={resume.email}
                        onChange={(e) => setResume({ ...resume, email: e.target.value })}
                        placeholder="you@email.com"
                        className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-muted-foreground">
                        Phone Number
                      </label>
                      <input
                        value={resume.phone}
                        onChange={(e) => setResume({ ...resume, phone: e.target.value })}
                        placeholder="+234 800 000 0000"
                        className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-muted-foreground">
                        City &amp; Country
                      </label>
                      <input
                        value={resume.location}
                        onChange={(e) => setResume({ ...resume, location: e.target.value })}
                        placeholder="Lagos, Nigeria"
                        className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-muted-foreground">
                        LinkedIn Profile URL
                      </label>
                      <input
                        value={resume.linkedin || ""}
                        onChange={(e) => setResume({ ...resume, linkedin: e.target.value })}
                        placeholder="linkedin.com/in/yourname"
                        className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-xs font-semibold text-muted-foreground">
                        GitHub / Portfolio Website (Optional)
                      </label>
                      <input
                        value={resume.portfolioUrl || ""}
                        onChange={(e) => setResume({ ...resume, portfolioUrl: e.target.value })}
                        placeholder="github.com/yourname or yourportfolio.com"
                        className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                      />
                    </div>
                  </div>
                </div>

                {/* Professional Summary / Academic Profile */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="font-heading text-xs font-bold text-muted-foreground">
                      {resume.documentMode === "scholarship"
                        ? "Personal Profile & Academic Statement"
                        : "Professional Summary"}
                    </label>
                    <button
                      type="button"
                      disabled={rewritingId === "summary"}
                      onClick={() => void handleAiWriteSummary()}
                      className="inline-flex items-center gap-1 rounded-lg bg-brand/10 px-2.5 py-1 text-xs font-bold text-brand hover:bg-brand hover:text-white"
                    >
                      <Layers className="h-3 w-3" />
                      {rewritingId === "summary" ? "Writing..." : "AI Write Summary"}
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={resume.summary}
                    onChange={(e) => setResume({ ...resume, summary: e.target.value })}
                    placeholder="2-4 crisp sentences summarizing your strengths, academic/work focus, and target opportunity..."
                    className="w-full rounded-xl border bg-background p-3 text-xs leading-relaxed focus:outline-none focus:border-brand"
                  />
                </div>

                {/* Experience Section */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="flex items-center gap-1.5 font-heading text-xs font-bold text-muted-foreground">
                      <Briefcase className="h-3.5 w-3.5" />
                      {resume.documentMode === "scholarship"
                        ? "Leadership, Internships & Experience"
                        : "Work & Internship Experience"}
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
                              title: "",
                              company: "",
                              period: "",
                              bullets: "• ",
                            },
                          ],
                        })
                      }
                      className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Role
                    </button>
                  </div>

                  {resume.experience.length === 0 ? (
                    <p className="rounded-xl border border-dashed bg-background p-3.5 text-center text-xs text-muted-foreground">
                      No roles added yet. Add internships, jobs, volunteer leadership, or click{" "}
                      <strong>Add Project</strong> below if you are a student!
                    </p>
                  ) : (
                    resume.experience.map((exp) => (
                      <div key={exp.id} className="space-y-2.5 rounded-2xl border bg-background p-3.5">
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
                            placeholder="Role / Position"
                            className="rounded-lg border bg-card px-2.5 py-1.5 text-xs font-semibold focus:outline-none"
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
                            placeholder="Organization"
                            className="rounded-lg border bg-card px-2.5 py-1.5 text-xs focus:outline-none"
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
                            placeholder="e.g. Jun 2025 – Present"
                            className="rounded-lg border bg-card px-2.5 py-1.5 text-xs focus:outline-none"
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
                          placeholder="• Engineered/Led/Built X resulting in Y% improvement..."
                          className="w-full rounded-lg border bg-card p-2.5 text-xs leading-relaxed focus:outline-none"
                        />

                        <div className="flex items-center justify-between">
                          <button
                            type="button"
                            disabled={rewritingId === exp.id}
                            onClick={() =>
                              void handleRewriteExperience(
                                exp.id,
                                exp.bullets,
                                exp.title,
                                exp.company
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/10 px-2.5 py-1 text-xs font-bold text-cyan-700 dark:text-cyan-300"
                          >
                            <Layers className="h-3 w-3" />
                            {rewritingId === exp.id ? "Quantifying..." : "AI STAR Polish"}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setResume({
                                ...resume,
                                experience: resume.experience.filter((item) => item.id !== exp.id),
                              })
                            }
                            aria-label="Remove experience"
                            className="text-muted-foreground hover:text-rose-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Projects & Portfolio Section */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="font-heading text-xs font-bold text-muted-foreground">
                      Projects &amp; Portfolio
                    </h2>
                    <button
                      type="button"
                      onClick={() =>
                        setResume({
                          ...resume,
                          projects: [
                            ...(resume.projects || []),
                            {
                              id: `proj-${Date.now()}`,
                              name: "",
                              technologies: "",
                              link: "",
                              description: "• ",
                            },
                          ],
                        })
                      }
                      className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Project
                    </button>
                  </div>

                  {(resume.projects || []).map((proj) => (
                    <div key={proj.id} className="space-y-2 rounded-2xl border bg-background p-3.5">
                      <div className="grid gap-2 sm:grid-cols-3">
                        <input
                          value={proj.name}
                          onChange={(e) =>
                            setResume({
                              ...resume,
                              projects: resume.projects.map((p) =>
                                p.id === proj.id ? { ...p, name: e.target.value } : p
                              ),
                            })
                          }
                          placeholder="Project Title"
                          className="rounded-lg border bg-card px-2.5 py-1.5 text-xs font-semibold focus:outline-none"
                        />
                        <input
                          value={proj.technologies}
                          onChange={(e) =>
                            setResume({
                              ...resume,
                              projects: resume.projects.map((p) =>
                                p.id === proj.id ? { ...p, technologies: e.target.value } : p
                              ),
                            })
                          }
                          placeholder="Tools / Stack (e.g. Python, Figma)"
                          className="rounded-lg border bg-card px-2.5 py-1.5 text-xs focus:outline-none"
                        />
                        <input
                          value={proj.link || ""}
                          onChange={(e) =>
                            setResume({
                              ...resume,
                              projects: resume.projects.map((p) =>
                                p.id === proj.id ? { ...p, link: e.target.value } : p
                              ),
                            })
                          }
                          placeholder="GitHub / Live URL"
                          className="rounded-lg border bg-card px-2.5 py-1.5 text-xs focus:outline-none"
                        />
                      </div>
                      <textarea
                        rows={2}
                        value={proj.description}
                        onChange={(e) =>
                          setResume({
                            ...resume,
                            projects: resume.projects.map((p) =>
                              p.id === proj.id ? { ...p, description: e.target.value } : p
                            ),
                          })
                        }
                        placeholder="• Built X solving Y for Z users..."
                        className="w-full rounded-lg border bg-card p-2 text-xs focus:outline-none"
                      />
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            setResume({
                              ...resume,
                              projects: resume.projects.filter((p) => p.id !== proj.id),
                            })
                          }
                          className="text-muted-foreground hover:text-rose-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Education Section (Add & Delete supported!) */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h2 className="flex items-center gap-1.5 font-heading text-xs font-bold text-muted-foreground">
                      <GraduationCap className="h-3.5 w-3.5" /> Education
                    </h2>
                    <button
                      type="button"
                      onClick={() =>
                        setResume({
                          ...resume,
                          education: [
                            ...resume.education,
                            {
                              id: `edu-${Date.now()}`,
                              degree: "",
                              institution: "",
                              year: "",
                              gpa: "",
                            },
                          ],
                        })
                      }
                      className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Education
                    </button>
                  </div>
                  {resume.education.map((edu) => (
                    <div
                      key={edu.id}
                      className="space-y-2 rounded-2xl border bg-background p-3"
                    >
                      <div className="grid gap-2 sm:grid-cols-2">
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
                          placeholder="Degree / Certificate / Class"
                          className="rounded-lg border bg-card px-2.5 py-1.5 text-xs font-semibold focus:outline-none"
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
                          placeholder="University / High School"
                          className="rounded-lg border bg-card px-2.5 py-1.5 text-xs focus:outline-none"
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
                          placeholder="Graduation Year (e.g. Expected 2027)"
                          className="rounded-lg border bg-card px-2.5 py-1.5 text-xs focus:outline-none"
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
                          placeholder="CGPA / WAEC Honours (optional)"
                          className="rounded-lg border bg-card px-2.5 py-1.5 text-xs focus:outline-none"
                        />
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            setResume({
                              ...resume,
                              education: resume.education.filter((item) => item.id !== edu.id),
                            })
                          }
                          className="text-muted-foreground hover:text-rose-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Categorized Skills */}
                <div className="space-y-3">
                  <h2 className="font-heading text-xs font-bold text-muted-foreground">
                    Skills &amp; Languages
                  </h2>
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground">
                      Technical / Domain Skills (comma separated)
                    </label>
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
                      placeholder="e.g. Python, SQL, Financial Modeling, AutoCAD, Data Analysis"
                      className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="text-xs font-semibold text-muted-foreground">
                        Core Competencies / Soft Skills
                      </label>
                      <input
                        value={softSkillsInput}
                        onChange={(e) => {
                          setSoftSkillsInput(e.target.value);
                          setResume({
                            ...resume,
                            softSkills: e.target.value
                              .split(",")
                              .map((s) => s.trim())
                              .filter(Boolean),
                          });
                        }}
                        placeholder="Leadership, Communication, Research"
                        className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-muted-foreground">
                        Languages
                      </label>
                      <input
                        value={languagesInput}
                        onChange={(e) => {
                          setLanguagesInput(e.target.value);
                          setResume({
                            ...resume,
                            languages: e.target.value
                              .split(",")
                              .map((s) => s.trim())
                              .filter(Boolean),
                          });
                        }}
                        placeholder="English, Yoruba, French"
                        className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                      />
                    </div>
                  </div>
                </div>

                {/* Certifications */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h2 className="font-heading text-xs font-bold text-muted-foreground">
                      Certifications &amp; Licenses
                    </h2>
                    <button
                      type="button"
                      onClick={() =>
                        setResume({
                          ...resume,
                          certifications: [
                            ...(resume.certifications || []),
                            { id: `cert-${Date.now()}`, name: "", issuer: "", date: "" },
                          ],
                        })
                      }
                      className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Certification
                    </button>
                  </div>
                  {(resume.certifications || []).map((cert) => (
                    <div
                      key={cert.id}
                      className="grid items-center gap-2 rounded-xl border bg-background p-2.5 sm:grid-cols-12"
                    >
                      <input
                        value={cert.name}
                        onChange={(e) =>
                          setResume({
                            ...resume,
                            certifications: resume.certifications.map((c) =>
                              c.id === cert.id ? { ...c, name: e.target.value } : c
                            ),
                          })
                        }
                        placeholder="Certification Name"
                        className="rounded-lg border bg-card px-2.5 py-1.5 text-xs font-semibold focus:outline-none sm:col-span-5"
                      />
                      <input
                        value={cert.issuer}
                        onChange={(e) =>
                          setResume({
                            ...resume,
                            certifications: resume.certifications.map((c) =>
                              c.id === cert.id ? { ...c, issuer: e.target.value } : c
                            ),
                          })
                        }
                        placeholder="Issuer (e.g. Coursera, ICAN)"
                        className="rounded-lg border bg-card px-2.5 py-1.5 text-xs focus:outline-none sm:col-span-4"
                      />
                      <input
                        value={cert.date}
                        onChange={(e) =>
                          setResume({
                            ...resume,
                            certifications: resume.certifications.map((c) =>
                              c.id === cert.id ? { ...c, date: e.target.value } : c
                            ),
                          })
                        }
                        placeholder="Year"
                        className="rounded-lg border bg-card px-2.5 py-1.5 text-xs focus:outline-none sm:col-span-2"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setResume({
                            ...resume,
                            certifications: resume.certifications.filter((c) => c.id !== cert.id),
                          })
                        }
                        className="justify-self-end text-muted-foreground hover:text-rose-500 sm:col-span-1"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                {/* Achievements & Leadership (NOW FULLY EDITABLE!) */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h2 className="flex items-center gap-1.5 font-heading text-xs font-bold text-muted-foreground">
                      <Award className="h-3.5 w-3.5" /> Achievements, Honors &amp; Leadership
                    </h2>
                    <button
                      type="button"
                      onClick={() =>
                        setResume({
                          ...resume,
                          achievements: [...resume.achievements, ""],
                        })
                      }
                      className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Highlight
                    </button>
                  </div>
                  {resume.achievements.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Add competition awards, dean&apos;s list honours, club leadership, or
                      scholarship recognitions.
                    </p>
                  ) : (
                    resume.achievements.map((ach, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          value={ach}
                          onChange={(e) =>
                            setResume({
                              ...resume,
                              achievements: resume.achievements.map((a, i) =>
                                i === idx ? e.target.value : a
                              ),
                            })
                          }
                          placeholder="e.g. 1st Place, State Mathematics Olympiad (2025)"
                          className="flex-1 rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setResume({
                              ...resume,
                              achievements: resume.achievements.filter((_, i) => i !== idx),
                            })
                          }
                          className="text-muted-foreground hover:text-rose-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}

            {/* ==================== TAB 2: ATS AUDITOR & 1-CLICK FIXES ==================== */}
            {activeTab === "ats" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-brand/25 bg-brand/5 p-3.5">
                  <div className="text-xs">
                    <p className="font-bold">Have a link to the job or scholarship posting?</p>
                    <p className="text-xs text-muted-foreground">
                      Extract requirements automatically &amp; create a tailored CV copy in 1 click.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTailorModalOpen(true)}
                    className="rounded-xl bg-brand px-3 py-1.5 text-xs font-bold text-white"
                  >
                    Paste Opening Link →
                  </button>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="text-xs font-semibold">Target Role / Scholarship</label>
                    <input
                      value={resume.targetJobTitle || ""}
                      onChange={(e) => setResume({ ...resume, targetJobTitle: e.target.value })}
                      placeholder="e.g. Junior Software Engineer / MTN Scholar"
                      className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold">Target Company / Sponsor</label>
                    <input
                      value={resume.targetCompany || ""}
                      onChange={(e) => setResume({ ...resume, targetCompany: e.target.value })}
                      placeholder="e.g. Paystack, Mastercard Foundation"
                      className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold">Job or Scholarship Description</label>
                  <textarea
                    rows={5}
                    value={resume.targetJobDescription || ""}
                    onChange={(e) =>
                      setResume({ ...resume, targetJobDescription: e.target.value })
                    }
                    placeholder="Paste the job posting or scholarship criteria here to run ATS Audit & Keyword Gap Analysis..."
                    className="mt-1 w-full rounded-xl border bg-background p-3 text-xs leading-relaxed focus:outline-none focus:border-brand"
                  />
                </div>

                <button
                  type="button"
                  disabled={auditing}
                  onClick={() => void handleRunAtsAudit()}
                  className="bg-brand hover:bg-brand-dark transition-colors inline-flex w-full items-center justify-center gap-2 rounded-xl py-3 text-xs font-extrabold text-white shadow-md disabled:opacity-50"
                >
                  {auditing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Layers className="h-4 w-4" />
                  )}
                  {auditing
                    ? "Running Cloud AI ATS Audit..."
                    : "Run AI ATS Audit & Keyword Gap Analysis"}
                </button>

                {keywordAnalysis && (
                  <div className="space-y-3 rounded-2xl border bg-background p-4">
                    <div className="flex items-center justify-between">
                      <h3 className="font-heading text-sm font-bold">Keyword Match Breakdown</h3>
                      {typeof keywordAnalysis.matchScore === "number" && (
                        <span className="rounded-full bg-brand/15 px-2.5 py-0.5 text-xs font-extrabold text-brand">
                          {keywordAnalysis.matchScore}% Match
                        </span>
                      )}
                    </div>
                    {keywordAnalysis.summary && (
                      <p className="text-xs text-muted-foreground">{keywordAnalysis.summary}</p>
                    )}

                    {keywordAnalysis.matchedKeywords && keywordAnalysis.matchedKeywords.length > 0 && (
                      <div>
                        <p className="mb-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                          Matched Keywords ({keywordAnalysis.matchedKeywords.length})
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {keywordAnalysis.matchedKeywords.map((k) => (
                            <span
                              key={k}
                              className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
                            >
                              <Check className="h-3 w-3" /> {k}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {keywordAnalysis.missingKeywords && keywordAnalysis.missingKeywords.length > 0 && (
                      <div>
                        <p className="mb-1.5 text-xs font-bold text-brand">
                          Missing Keywords (click truthful skills to add)
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {keywordAnalysis.missingKeywords.map((k) => (
                            <button
                              key={k}
                              type="button"
                              onClick={() => addSkillChip(k)}
                              className="rounded-full border border-brand/40 bg-brand-light px-2.5 py-0.5 text-xs font-semibold text-brand hover:bg-brand-light"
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
                    {auditFeedback.map((fb, i) => {
                      const canAutoFix =
                        Boolean(firebaseUser) &&
                        fb.id &&
                        ["missing_skills", "weak_metrics", "weak_verbs", "weak_summary"].includes(
                          fb.id
                        );
                      return (
                        <div
                          key={fb.id || i}
                          className="rounded-xl border bg-background p-3.5 text-xs space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="flex items-center gap-1.5 font-bold text-foreground">
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-brand" />
                              {fb.title || fb.category || fb.section || "Optimization Tip"}
                            </p>
                            {canAutoFix && (
                              <button
                                type="button"
                                disabled={fixingFeedbackId === fb.id}
                                onClick={() => void handleApplyFeedbackFix(fb)}
                                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-brand/10 px-2.5 py-1 text-xs font-bold text-brand hover:bg-brand hover:text-white disabled:opacity-50"
                              >
                                {fixingFeedbackId === fb.id ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Wand2 className="h-3 w-3" />
                                )}
                                Fix with AI
                              </button>
                            )}
                          </div>
                          <p className="text-muted-foreground">
                            {fb.description || fb.suggestion || fb.issue}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ==================== TAB 3: FULL OPPORTUNITY POSITIONING KIT ==================== */}
            {activeTab === "positioning" && (
              <div className="space-y-4">
                <div className="grid gap-2.5 sm:grid-cols-3">
                  <input
                    value={resume.targetJobTitle || ""}
                    onChange={(e) => setResume({ ...resume, targetJobTitle: e.target.value })}
                    placeholder="Target Role / Scholarship"
                    className="rounded-xl border bg-background px-3 py-2 text-xs font-semibold focus:outline-none"
                  />
                  <input
                    value={resume.targetCompany || ""}
                    onChange={(e) => setResume({ ...resume, targetCompany: e.target.value })}
                    placeholder="Company / Sponsor"
                    className="rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none"
                  />
                  <select
                    value={coverTone}
                    onChange={(e) => setCoverTone(e.target.value)}
                    className="rounded-xl border bg-background px-3 py-2 text-xs font-semibold focus:outline-none"
                  >
                    <option value="professional">Professional Tone</option>
                    <option value="confident">Confident &amp; Bold</option>
                    <option value="enthusiastic">Entry-Level Enthusiastic</option>
                    <option value="academic">Academic / Scholarship</option>
                  </select>
                </div>

                <button
                  type="button"
                  disabled={generatingKit}
                  onClick={() => void handleGeneratePositioningKit()}
                  className="bg-brand hover:bg-brand-dark transition-colors inline-flex w-full items-center justify-center gap-2 rounded-xl py-3 text-xs font-extrabold text-white shadow-md disabled:opacity-50"
                >
                  {generatingKit ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Layers className="h-4 w-4" />
                  )}
                  {generatingKit
                    ? "Generating 4-Part Positioning Kit..."
                    : "Generate Full Kit (Cover Letter, SOP, LinkedIn & Recruiter Pitch)"}
                </button>

                <div className="flex flex-wrap gap-1.5 rounded-xl border bg-background p-1 text-xs font-bold">
                  {(
                    [
                      ["cover", "Cover Letter"],
                      ["sop", "Scholarship SOP"],
                      ["linkedin", "LinkedIn Profile"],
                      ["pitch", "Cold Pitch & Elevator"],
                    ] as Array<[KitSubTab, string]>
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setKitSubTab(id)}
                      className={`flex-1 rounded-lg px-2.5 py-1.5 transition ${
                        kitSubTab === id
                          ? "bg-brand text-white"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {kitSubTab === "cover" && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold">Tailored Cover Letter</span>
                      {kit.coverLetter && (
                        <button
                          type="button"
                          onClick={() => copyText("cover", kit.coverLetter)}
                          className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold"
                        >
                          {copiedKey === "cover" ? (
                            <Check className="h-3 w-3 text-emerald-500" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          {copiedKey === "cover" ? "Copied" : "Copy"}
                        </button>
                      )}
                    </div>
                    <textarea
                      rows={12}
                      value={kit.coverLetter}
                      onChange={(e) => setKit({ ...kit, coverLetter: e.target.value })}
                      placeholder="Click Generate Full Kit above to draft a tailored cover letter quoting your real achievements..."
                      className="w-full rounded-2xl border bg-background p-4 text-xs leading-relaxed focus:outline-none focus:border-brand"
                    />
                  </div>
                )}

                {kitSubTab === "sop" && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold">
                        Scholarship / Fellowship Statement of Purpose
                      </span>
                      {kit.statementOfPurpose && (
                        <button
                          type="button"
                          onClick={() => copyText("sop", kit.statementOfPurpose)}
                          className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold"
                        >
                          {copiedKey === "sop" ? (
                            <Check className="h-3 w-3 text-emerald-500" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          {copiedKey === "sop" ? "Copied" : "Copy"}
                        </button>
                      )}
                    </div>
                    <textarea
                      rows={12}
                      value={kit.statementOfPurpose}
                      onChange={(e) => setKit({ ...kit, statementOfPurpose: e.target.value })}
                      placeholder="Your structured Statement of Purpose connecting academic track, projects, and 5-year impact..."
                      className="w-full rounded-2xl border bg-background p-4 text-xs leading-relaxed focus:outline-none focus:border-brand"
                    />
                  </div>
                )}

                {kitSubTab === "linkedin" && (
                  <div className="space-y-3">
                    <div className="rounded-2xl border bg-background p-3.5 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 text-xs font-bold">
                          <Linkedin className="h-3.5 w-3.5 text-sky-500" /> SEO LinkedIn Headline
                        </span>
                        {kit.linkedinHeadline && (
                          <button
                            type="button"
                            onClick={() => copyText("li_head", kit.linkedinHeadline)}
                            className="text-xs font-bold text-brand"
                          >
                            {copiedKey === "li_head" ? "Copied!" : "Copy"}
                          </button>
                        )}
                      </div>
                      <input
                        value={kit.linkedinHeadline}
                        onChange={(e) => setKit({ ...kit, linkedinHeadline: e.target.value })}
                        placeholder="Keyword-rich headline so recruiters discover your profile..."
                        className="w-full rounded-xl border bg-card px-3 py-2 text-xs font-semibold focus:outline-none"
                      />
                    </div>
                    <div className="rounded-2xl border bg-background p-3.5 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold">LinkedIn About Section</span>
                        {kit.linkedinAbout && (
                          <button
                            type="button"
                            onClick={() => copyText("li_about", kit.linkedinAbout)}
                            className="text-xs font-bold text-brand"
                          >
                            {copiedKey === "li_about" ? "Copied!" : "Copy"}
                          </button>
                        )}
                      </div>
                      <textarea
                        rows={8}
                        value={kit.linkedinAbout}
                        onChange={(e) => setKit({ ...kit, linkedinAbout: e.target.value })}
                        placeholder="First-person narrative positioning your projects, strengths, and career goals..."
                        className="w-full rounded-xl border bg-card p-3 text-xs leading-relaxed focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                {kitSubTab === "pitch" && (
                  <div className="space-y-3">
                    <div className="rounded-2xl border bg-background p-3.5 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold">
                          Cold Recruiter / Hiring Manager Message
                        </span>
                        {kit.coldOutreachMessage && (
                          <button
                            type="button"
                            onClick={() => copyText("cold", kit.coldOutreachMessage)}
                            className="text-xs font-bold text-brand"
                          >
                            {copiedKey === "cold" ? "Copied!" : "Copy"}
                          </button>
                        )}
                      </div>
                      <textarea
                        rows={5}
                        value={kit.coldOutreachMessage}
                        onChange={(e) => setKit({ ...kit, coldOutreachMessage: e.target.value })}
                        placeholder="Short, high-reply DM or email for recruiters & scholarship leads..."
                        className="w-full rounded-xl border bg-card p-3 text-xs leading-relaxed focus:outline-none"
                      />
                    </div>
                    <div className="rounded-2xl border bg-background p-3.5 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold">30-Second Spoken Elevator Pitch</span>
                        {kit.elevatorPitch && (
                          <button
                            type="button"
                            onClick={() => copyText("pitch", kit.elevatorPitch)}
                            className="text-xs font-bold text-brand"
                          >
                            {copiedKey === "pitch" ? "Copied!" : "Copy"}
                          </button>
                        )}
                      </div>
                      <textarea
                        rows={5}
                        value={kit.elevatorPitch}
                        onChange={(e) => setKit({ ...kit, elevatorPitch: e.target.value })}
                        placeholder="Confident spoken introduction for career fairs and 'Tell me about yourself'..."
                        className="w-full rounded-xl border bg-card p-3 text-xs leading-relaxed focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ==================== TAB 4: SAVED MASTER & TAILORED VERSIONS ==================== */}
            {activeTab === "saved" && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-muted-foreground">
                    Keep one clean Master CV + tailored copies for every opening.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      const fresh = createProfileResumeDraft(profile);
                      setResume(fresh);
                      syncSkillInputs(fresh);
                      setAuditScore(null);
                      setActiveTab("editor");
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-brand px-3 py-1.5 text-xs font-bold text-white"
                  >
                    <Plus className="h-3.5 w-3.5" /> New Clean CV
                  </button>
                </div>

                {savedResumes.length === 0 ? (
                  <div className="rounded-2xl border border-dashed bg-background p-6 text-center text-xs text-muted-foreground">
                    {firebaseUser
                      ? "No saved resumes yet. Click Save in the toolbar to store your first cloud version."
                      : "Sign in to access your saved cloud resumes."}
                  </div>
                ) : (
                  savedResumes.map((item) => (
                    <div
                      key={item.id}
                      className={`flex items-center justify-between gap-3 rounded-2xl border p-4 transition ${
                        resume.id === item.id
                          ? "border-brand bg-brand-light/60"
                          : "bg-background hover:border-brand/40"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setResume(item);
                          syncSkillInputs(item);
                          setAuditScore(item.atsScore ?? null);
                          setActiveTab("editor");
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="truncate text-sm font-bold">{item.title || item.fullName}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {item.targetCompany
                            ? `${item.targetCompany} · ${item.targetJobTitle || item.headline}`
                            : item.headline || "Draft CV"}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="rounded-full bg-muted px-2 py-0.5 font-semibold capitalize">
                            {item.template}
                          </span>
                          {typeof item.atsScore === "number" && (
                            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-bold text-emerald-600 dark:text-emerald-400">
                              ATS {item.atsScore}/100
                            </span>
                          )}
                          {item.isPublic && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-cyan-500/15 px-2 py-0.5 font-bold text-cyan-600 dark:text-cyan-400">
                              <Eye className="h-2.5 w-2.5" /> {item.viewsCount || 0} views
                            </span>
                          )}
                        </div>
                      </button>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          title="Duplicate this resume version"
                          onClick={() => void handleDuplicateSaved(item)}
                          className="rounded-lg border bg-card p-2 text-muted-foreground hover:border-brand hover:text-brand"
                        >
                          <CopyPlus className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Delete this resume version"
                          onClick={() => void handleDeleteSaved(item.id)}
                          className="rounded-lg border bg-card p-2 text-muted-foreground hover:border-rose-500 hover:text-rose-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT PANE: Live A4 Paper / ATS Robot Preview + Ecosystem Loops */}
        <div className="space-y-4 lg:col-span-6">
          <div className="rounded-2xl border bg-slate-100/90 p-4 dark:bg-slate-900/60 sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-xl border bg-card p-0.5 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setPreviewMode("paper")}
                  className={`rounded-lg px-3 py-1 transition ${
                    previewMode === "paper" ? "bg-brand text-white" : "text-muted-foreground"
                  }`}
                >
                  A4 Paper Preview
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode("ats")}
                  className={`rounded-lg px-3 py-1 transition ${
                    previewMode === "ats"
                      ? "bg-emerald-600 text-white"
                      : "text-muted-foreground"
                  }`}
                >
                  ATS Robot View
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setFinetuneOpen(true)}
                  className="inline-flex items-center gap-1 rounded-xl border border-brand/40 bg-card px-2.5 py-1 text-xs font-extrabold text-brand transition hover:bg-brand hover:text-white"
                >
                  <Wand2 className="h-3 w-3" /> AI Review &amp; Fine-Tune
                </button>
                <div className="inline-flex rounded-xl border bg-card p-0.5 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setResume((p) => ({ ...p, density: "standard" }))}
                  className={`rounded-lg px-2.5 py-1 transition ${
                    (resume.density || "standard") === "standard"
                      ? "bg-muted text-foreground"
                      : "text-muted-foreground"
                  }`}
                >
                  Standard
                </button>
                <button
                  type="button"
                  onClick={() => setResume((p) => ({ ...p, density: "compact" }))}
                  className={`rounded-lg px-2.5 py-1 transition ${
                    resume.density === "compact"
                      ? "bg-muted text-foreground"
                      : "text-muted-foreground"
                  }`}
                >
                  Compact 1-Page
                </button>
                </div>
              </div>
            </div>

            {previewMode === "paper" ? (
              <div className="space-y-1.5">
                <p className="text-[11px] font-medium text-muted-foreground sm:hidden">
                  Swipe horizontally to inspect full A4 layout.
                </p>
                <div className="overflow-x-auto rounded-2xl pb-2">
                  <div className="min-w-[560px]">
                    <ResumeA4Preview resume={resume} />
                  </div>
                </div>
              </div>
            ) : (
              <ResumeAtsRobotPreview resume={resume} />
            )}
          </div>

          {/* Ecosystem Opportunity Loop Bar */}
          <div className="grid gap-2.5 sm:grid-cols-2">
            <Link
              href={`/interview?role=${encodeURIComponent(
                resume.targetJobTitle || resume.headline || "Candidate Interview"
              )}&company=${encodeURIComponent(resume.targetCompany || "")}`}
              className="flex items-center justify-between gap-2 rounded-2xl border bg-card p-3.5 text-xs font-bold transition hover:border-brand"
            >
              <span className="flex items-center gap-2">
                <Mic className="h-4 w-4 text-violet-500" /> Practice Mock Interview on This CV
              </span>
              <span className="text-brand">→</span>
            </Link>
            <Link
              href={`/opportunities`}
              className="flex items-center justify-between gap-2 rounded-2xl border bg-card p-3.5 text-xs font-bold transition hover:border-brand"
            >
              <span className="flex items-center gap-2">
                <Award className="h-4 w-4 text-emerald-500" /> Browse Matching Opportunities
              </span>
              <span className="text-brand">→</span>
            </Link>
          </div>
        </div>
      </div>

        </div>
      )}

      {aiCoachingTips.length > 0 && view === "studio" && (
        <div className="mx-auto mt-3 max-w-7xl rounded-2xl border border-violet-500/30 bg-violet-500/10 p-4 text-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 font-extrabold text-violet-700 dark:text-violet-300">
              <Layers className="h-3.5 w-3.5" /> AI Resume Architect Tips to Strengthen This Draft
            </p>
            <button
              type="button"
              onClick={() => setAiCoachingTips([])}
              className="text-xs font-bold underline opacity-80 hover:opacity-100"
            >
              Dismiss
            </button>
          </div>
          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-muted-foreground">
            {aiCoachingTips.map((tip, i) => (
              <li key={i}>{tip}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Modals (Accessible from BOTH Landing Page and Studio View) */}
      <GenerateResumePickerModal
        open={generatePickerOpen}
        onClose={() => setGeneratePickerOpen(false)}
        onSelect={handleGenerateAction}
      />

      <AiScratchDraftModal
        open={aiScratchOpen}
        onClose={() => setAiScratchOpen(false)}
        uid={firebaseUser?.uid || null}
        profile={profile}
        stageLabel={stageLabel}
        baseResume={resume}
        cgpaText={ecoContext?.cgpaText || null}
        careerTopMatch={ecoContext?.careerTopMatch || null}
        onDraftReady={(nextDoc, tips) => {
          setResume(nextDoc);
          syncSkillInputs(nextDoc);
          setAuditScore(nextDoc.atsScore ?? null);
          setAiCoachingTips(tips);
          setActiveTab("editor");
          setView("studio");
          setSaveNotice(
            "AI drafted your complete resume! Review, edit any section, run AI Fine-Tune, or export PDF."
          );
        }}
        onSkipToManualEditor={() => {
          setActiveTab("editor");
          setView("studio");
        }}
      />

      <AiFinetuneDraftModal
        open={finetuneOpen}
        onClose={() => setFinetuneOpen(false)}
        uid={firebaseUser?.uid || null}
        resume={resume}
        onApplyFinetuned={(updated, notice) => {
          setResume(updated);
          syncSkillInputs(updated);
          setAuditScore(updated.atsScore ?? null);
          setSaveNotice(notice);
        }}
      />

      <TailorFromUrlModal
        open={tailorModalOpen}
        onClose={() => setTailorModalOpen(false)}
        resume={resume}
        onApplyTailoredCopy={(nextDoc, meta) => {
          setResume(nextDoc);
          syncSkillInputs(nextDoc);
          setAuditScore(meta.projectedAtsScore);
          setActiveTab("editor");
          setView("studio");
          setSaveNotice(
            `Tailored CV created (Projected ATS: ${meta.projectedAtsScore}/100)! Review, edit any section, and click Save or Export PDF.`
          );
        }}
      />

      <UploadCvModal
        open={uploadModalOpen}
        onClose={() => setUploadModalOpen(false)}
        uid={firebaseUser?.uid || null}
        currentResume={resume}
        onImportResume={(imported, summaryNote) => {
          setResume(imported);
          syncSkillInputs(imported);
          setActiveTab("editor");
          setView("studio");
          setSaveNotice(summaryNote);
        }}
      />

      <CoverLetterCreatorModal
        open={coverLetterModalOpen}
        onClose={() => setCoverLetterModalOpen(false)}
        uid={firebaseUser?.uid || null}
        defaultFullName={profile?.fullName || profile?.displayName || ""}
        defaultEmail={profile?.email || ""}
        defaultLocation={defaultLocation}
        savedResumes={savedResumes}
      />

      <ResumeCoachDialog
        open={coachOpen}
        onClose={() => setCoachOpen(false)}
        resume={resume}
        stageLabel={stageLabel}
      />
    </>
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
