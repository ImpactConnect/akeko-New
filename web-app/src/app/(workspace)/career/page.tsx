"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BarChart3,
  Bot,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Download,
  ExternalLink,
  FileText,
  GitCompare,
  Layers,
  Loader2,
  Lock,
  MessageSquare,
  Play,
  Printer,
  Share2,
  Zap,
  Target,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/components/providers/app-providers";

const ShareToStudyGroupModal = dynamic(
  () =>
    import("@/components/community/share-to-study-group-modal").then(
      (m) => m.ShareToStudyGroupModal
    ),
  { ssr: false }
);
import {
  getCareerTrackProfile,
  type CareerTrackStage,
} from "@/config/experience-tracks";
import {
  adoptCareerSelection,
  callChatCareerCoachV2,
  callCreateCareerShareSnapshot,
  callExportCareerReportPdfV2,
  callGenerateCareerDossierV2,
  callRunCareerAssessmentV2,
  deleteCareerAssessment,
  deleteCareerChatThread,
  fetchAssessmentDossiers,
  fetchCareerAdvisorBundle,
  fetchCareerMatchesEcosystem,
  toggleRoadmapMilestone,
  type CareerChatMessage,
  type CareerChatThread,
  type CareerDossierV2,
  type CareerMatchCard,
  type SavedCareerAssessmentV2,
} from "@/services/career-web-service";
import { callGenerateAdaptiveStudySchedule } from "@/services/learning-web-service";
import type { StudentWeaknessItem } from "@/services/exam-web-service";
import type { CgpaRecord } from "@/services/powerups-web-service";
import type { MentorProfile, OpportunityItem } from "@/types/models";
import { CareerDnaAndShortlist } from "@/components/career/career-dna-and-shortlist";
import {
  CareerComparatorView,
  CareerHistoryHub,
} from "@/components/career/career-comparator-and-history";

const StageAssessmentWizard = dynamic(
  () =>
    import("@/components/career/stage-assessment-wizard").then(
      (m) => m.StageAssessmentWizard
    ),
  { ssr: false }
);
const CareerDossierView = dynamic(
  () => import("@/components/career/career-dossier-view").then((m) => m.CareerDossierView),
  { ssr: false }
);
const CareerCoachDialog = dynamic(
  () => import("@/components/career/career-coach-dialog").then((m) => m.CareerCoachDialog),
  { ssr: false }
);
const PrintableCareerReport = dynamic(
  () =>
    import("@/components/career/printable-career-report").then(
      (m) => m.PrintableCareerReport
    ),
  { ssr: false }
);

type CareerPageView = "hub" | "report";
type ReportSubTab = "dossier" | "compare";

const GENERAL_COACH_PROMPTS: Record<CareerTrackStage, string[]> = {
  jss: [
    "How do I decide between Science, Commercial, Art, and Humanities?",
    "What subjects do I need in SS1 if I want to become a Doctor or Engineer?",
    "What exciting modern careers will be big in the next 10 years?",
    "How can I discover what I am naturally good at in JSS?",
  ],
  ss: [
    "Which high-demand courses fit my stream with strong 5-year prospects?",
    "What JAMB & WAEC combinations keep the most university doors open?",
    "Compare studying locally in Nigeria vs applying for scholarships abroad",
    "What skills should I start learning before university admission?",
  ],
  undergraduate: [
    "What are the highest-paying specializations in my course right now?",
    "How do I land a great SIWES or internship with no prior work experience?",
    "Which student certifications are worth paying for vs skipping?",
    "Give me a standout final-year or portfolio project idea for my degree",
  ],
  graduate: [
    "How do I position my degree to land interviews faster or work remotely?",
    "What lean businesses can I start from my discipline with small capital?",
    "How can I pivot into a higher-growth role within 3 to 6 months?",
    "Which certifications and proof-of-work projects boost my CV fastest?",
  ],
};

export default function CareerAdvisorPage() {
  const { firebaseUser, profile, loading: authLoading } = useAuth();
  const track = useMemo(() => getCareerTrackProfile(profile), [profile]);
  const firstName = useMemo(() => {
    const raw =
      profile?.fullName || profile?.displayName || firebaseUser?.displayName || "Scholar";
    return raw.trim().split(/\s+/)[0] || "Scholar";
  }, [profile?.fullName, profile?.displayName, firebaseUser?.displayName]);

  // Optional next-stage preview toggle for SS3 / Final-Year Undergrads
  const [stageOverride, setStageOverride] = useState<CareerTrackStage | null>(null);
  const activeWizardStage: CareerTrackStage = stageOverride || track.stage;

  // Data bundle
  const [loadingBundle, setLoadingBundle] = useState(true);
  const [assessments, setAssessments] = useState<SavedCareerAssessmentV2[]>([]);
  const [chats, setChats] = useState<CareerChatThread[]>([]);
  const [examStrengths, setExamStrengths] = useState<StudentWeaknessItem[]>([]);
  const [examWeaknesses, setExamWeaknesses] = useState<StudentWeaknessItem[]>([]);
  const [cgpaRecord, setCgpaRecord] = useState<CgpaRecord | null>(null);

  // Page view: ALWAYS lands on "hub" first — zero auto-started forms or sessions!
  const [pageView, setPageView] = useState<CareerPageView>("hub");
  const [reportTab, setReportTab] = useState<ReportSubTab>("dossier");

  // Modal Dialogs (Assessment & AI Career Coach never auto-start on landing page)
  const [assessmentModalOpen, setAssessmentModalOpen] = useState(false);
  const [submittingAssessment, setSubmittingAssessment] = useState(false);

  const [coachModalOpen, setCoachModalOpen] = useState(false);
  const [coachMode, setCoachMode] = useState<"general" | "report">("general");
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [activeChatTitle, setActiveChatTitle] = useState<string>("");
  const [chatMessages, setChatMessages] = useState<CareerChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatSending, setChatSending] = useState(false);

  // Active Report & Dossier state (populated when user opens a report or finishes an assessment)
  const [activeAssessment, setActiveAssessment] = useState<SavedCareerAssessmentV2 | null>(null);
  const [dossiersBySlug, setDossiersBySlug] = useState<Record<string, CareerDossierV2>>({});
  const [selectedMatch, setSelectedMatch] = useState<CareerMatchCard | null>(null);
  const [dossierModalOpen, setDossierModalOpen] = useState(false);
  const [loadingDossier, setLoadingDossier] = useState(false);
  const [compareSlugs, setCompareSlugs] = useState<string[]>([]);
  const [matchedMentors, setMatchedMentors] = useState<MentorProfile[]>([]);
  const [matchedOpportunities, setMatchedOpportunities] = useState<OpportunityItem[]>([]);

  // Feedback & Actions
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [adopting, setAdopting] = useState(false);
  const [sendingToPlanner, setSendingToPlanner] = useState(false);

  // Share & Cloud PDF Modal
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [shareLoading, setShareLoading] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [shareGroupOpen, setShareGroupOpen] = useState(false);

  const latestAssessment = assessments[0] || null;

  const openAssessmentReport = useCallback(
    async (
      record: SavedCareerAssessmentV2,
      initialTab: ReportSubTab = "dossier",
      openTopDossierPopup = false
    ) => {
      setActiveAssessment(record);
      setReportTab(initialTab);
      setPageView("report");
      setCompareSlugs([]);
      setDossierModalOpen(openTopDossierPopup);

      const top =
        record.result?.matches?.find((m) => m.isRecommended) ||
        record.result?.matches?.[0] ||
        null;
      setSelectedMatch(top);

      if (!firebaseUser) return;
      const cached = await fetchAssessmentDossiers(firebaseUser.uid, record.id);
      setDossiersBySlug(cached);

      if (top) {
        void fetchCareerMatchesEcosystem([
          top.title,
          top.category,
          ...(top.keySkills || []).slice(0, 3),
        ]).then((eco) => {
          setMatchedMentors(eco.mentors);
          setMatchedOpportunities(eco.opportunities);
        });

        if (openTopDossierPopup && !cached[top.slug]) {
          setLoadingDossier(true);
          callGenerateCareerDossierV2({
            assessmentId: record.id,
            careerSlug: top.slug,
            careerTitle: top.title,
          })
            .then((res) => {
              setDossiersBySlug((prev) => ({ ...prev, [res.slug]: res.dossier }));
              setActiveAssessment((prev) =>
                prev && prev.id === record.id
                  ? {
                      ...prev,
                      exploredDossiers: Array.from(
                        new Set([...prev.exploredDossiers, res.slug])
                      ),
                    }
                  : prev
              );
            })
            .catch(() => {})
            .finally(() => setLoadingDossier(false));
        }
      }
    },
    [firebaseUser]
  );

  const loadBundle = useCallback(async () => {
    if (!firebaseUser) {
      setLoadingBundle(false);
      return;
    }
    setLoadingBundle(true);
    try {
      const b = await fetchCareerAdvisorBundle(firebaseUser.uid);
      setAssessments(b.assessments);
      setChats(b.chats);
      setExamStrengths(b.examStrengths);
      setExamWeaknesses(b.examWeaknesses);
      setCgpaRecord(b.cgpaRecord);
    } finally {
      setLoadingBundle(false);
    }
  }, [firebaseUser]);

  useEffect(() => {
    if (!authLoading) {
      void loadBundle();
    }
  }, [authLoading, loadBundle]);

  // Aggregate milestone progress across saved assessments for Hub KPI
  const totalMilestonesCompleted = useMemo(() => {
    return assessments.reduce(
      (sum, a) => sum + Object.values(a.roadmapProgress || {}).filter(Boolean).length,
      0
    );
  }, [assessments]);

  const handleRunAssessment = async (
    stage: CareerTrackStage,
    answers: Record<string, unknown>
  ) => {
    if (!firebaseUser) return;
    setSubmittingAssessment(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await callRunCareerAssessmentV2({ stage, answers });
      const newRecord: SavedCareerAssessmentV2 = {
        id: res.assessmentId,
        version: 2,
        stage: res.stage,
        country: res.country,
        status: "completed",
        answers,
        result: res.result,
        topRecommendationTitle: res.result.matches[0]?.title || "Career Path",
        topRecommendationSlug: res.result.matches[0]?.slug || "career",
        topRecommendationScore: res.result.matches[0]?.matchScore || 90,
        recommendedStream: res.result.streamRecommendation?.primaryStream || null,
        archetype: res.result.careerDna?.archetype || null,
        exploredDossiers: [],
        roadmapProgress: {},
        submittedAtMs: Date.now(),
      };
      setAssessments((prev) => [newRecord, ...prev]);
      setAssessmentModalOpen(false);
      await openAssessmentReport(newRecord, "dossier", false);
      setNotice(
        `Career Assessment complete! Found ${res.result.matches.length} matched pathways — #1 Recommended: ${newRecord.topRecommendationTitle}.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not complete career assessment. Please retry."
      );
    } finally {
      setSubmittingAssessment(false);
    }
  };

  const handleSelectCareerCard = async (match: CareerMatchCard, forceRefresh = false) => {
    setSelectedMatch(match);
    setDossierModalOpen(true);
    setErrorMsg(null);
    if (!activeAssessment) return;

    void fetchCareerMatchesEcosystem([
      match.title,
      match.category,
      ...(match.keySkills || []).slice(0, 3),
    ]).then((eco) => {
      setMatchedMentors(eco.mentors);
      setMatchedOpportunities(eco.opportunities);
    });

    if (!forceRefresh && dossiersBySlug[match.slug]) return;

    setLoadingDossier(true);
    try {
      const res = await callGenerateCareerDossierV2({
        assessmentId: activeAssessment.id,
        careerSlug: match.slug,
        careerTitle: match.title,
        force: forceRefresh,
      });
      setDossiersBySlug((prev) => ({ ...prev, [res.slug]: res.dossier }));
      setActiveAssessment((prev) =>
        prev
          ? {
              ...prev,
              exploredDossiers: Array.from(new Set([...prev.exploredDossiers, res.slug])),
            }
          : prev
      );
      setAssessments((prev) =>
        prev.map((a) =>
          a.id === activeAssessment.id
            ? { ...a, exploredDossiers: Array.from(new Set([...a.exploredDossiers, res.slug])) }
            : a
        )
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : `Could not generate dossier for ${match.title}.`
      );
    } finally {
      setLoadingDossier(false);
    }
  };

  const handleToggleCompare = (slug: string) => {
    setCompareSlugs((prev) => {
      const next = prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug].slice(-2);
      if (next.length === 2) {
        setReportTab("compare");
      }
      return next;
    });
  };

  // Open AI Career Coach Dialog in General or Report mode
  const openCoachDialog = (
    mode: "general" | "report",
    opts?: { thread?: CareerChatThread; initialPrompt?: string }
  ) => {
    setCoachMode(mode);
    if (opts?.thread) {
      setActiveChatId(opts.thread.id);
      setActiveChatTitle(opts.thread.title);
      setChatMessages(opts.thread.messages);
    } else {
      setActiveChatId(null);
      setActiveChatTitle("");
      setChatMessages([]);
    }
    setChatInput("");
    setCoachModalOpen(true);

    if (opts?.initialPrompt) {
      void handleSendCoachMessage(opts.initialPrompt, mode, null);
    }
  };

  const handleSendCoachMessage = async (
    msgOverride?: string,
    modeOverride?: "general" | "report",
    chatIdOverride?: string | null
  ) => {
    const text = (msgOverride ?? chatInput).trim();
    if (!text || chatSending || !firebaseUser) return;

    const effectiveMode = modeOverride || coachMode;
    const effectiveChatId = chatIdOverride !== undefined ? chatIdOverride : activeChatId;
    const targetAssessment = activeAssessment || latestAssessment;

    const userMsg: CareerChatMessage = {
      role: "user",
      content: text,
      timestamp: new Date().toISOString(),
    };
    setChatMessages((prev) => [...prev, userMsg]);
    if (!msgOverride) setChatInput("");
    setChatSending(true);
    setErrorMsg(null);

    try {
      const res = await callChatCareerCoachV2({
        chatId: effectiveChatId || undefined,
        chatMode: effectiveMode,
        stage: targetAssessment?.stage || activeWizardStage,
        assessmentId:
          effectiveMode === "report" ? targetAssessment?.id || null : targetAssessment?.id || null,
        careerSlug: effectiveMode === "report" ? selectedMatch?.slug || null : null,
        careerTitle: effectiveMode === "report" ? selectedMatch?.title || null : null,
        message: text,
      });

      setActiveChatId(res.chatId);
      setActiveChatTitle(res.title);
      setChatMessages((prev) => [...prev, res.reply]);

      // Update Recent Sessions list immediately so user can continue anytime
      setChats((prev) => {
        const existing = prev.find((c) => c.id === res.chatId);
        const baseMsgs = existing ? existing.messages : effectiveChatId ? chatMessages : [];
        const updatedMsgs = [...baseMsgs, userMsg, res.reply];
        const nextThread: CareerChatThread = {
          id: res.chatId,
          chatMode: res.chatMode || effectiveMode,
          assessmentId: targetAssessment?.id || null,
          stage: targetAssessment?.stage || activeWizardStage,
          careerSlug: effectiveMode === "report" ? selectedMatch?.slug || null : null,
          careerTitle: effectiveMode === "report" ? selectedMatch?.title || null : null,
          title: res.title,
          lastMessagePreview: text.slice(0, 110),
          messageCount: updatedMsgs.length,
          messages: updatedMsgs,
          updatedAtMs: Date.now(),
        };
        return [nextThread, ...prev.filter((c) => c.id !== res.chatId)];
      });
    } catch (err) {
      setChatMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: `Sorry — could not reach the AI Career Coach right now (${
            err instanceof Error ? err.message : "network error"
          }). Please try again.`,
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setChatSending(false);
    }
  };

  const handleAdoptCareer = async () => {
    if (!firebaseUser || !selectedMatch || !activeAssessment) return;
    setAdopting(true);
    try {
      await adoptCareerSelection({
        uid: firebaseUser.uid,
        stage: activeAssessment.stage,
        careerTitle: selectedMatch.title,
        recommendedStream:
          activeAssessment.stage === "jss"
            ? selectedMatch.streamRequired || activeAssessment.recommendedStream
            : undefined,
      });
      setNotice(
        `Adopted "${selectedMatch.title}"! Your Dashboard, Study Planner, AI Tutor, and Mock Interview are now tailored to this path.`
      );
    } catch {
      setErrorMsg("Could not save selection to your profile.");
    } finally {
      setAdopting(false);
    }
  };

  const handleSendToStudyPlanner = async () => {
    if (!firebaseUser || !selectedMatch || !activeAssessment) return;
    setSendingToPlanner(true);
    setErrorMsg(null);
    try {
      const dossier = dossiersBySlug[selectedMatch.slug];
      const subjectsList =
        activeAssessment.stage === "ss"
          ? dossier?.ssGuide?.examRequirements?.jambUtme?.subjects ||
            selectedMatch.jambSubjects ||
            [selectedMatch.title]
          : activeAssessment.stage === "jss"
            ? selectedMatch.ssSubjectCombo?.slice(0, 4) || [selectedMatch.title]
            : (
                dossier?.skillsNeeded?.technical ||
                selectedMatch.keySkills ||
                [selectedMatch.title]
              ).slice(0, 4);

      const deadlineDate = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
      await callGenerateAdaptiveStudySchedule({
        title: `Career Roadmap: ${selectedMatch.title}`,
        examType:
          activeAssessment.stage === "jss"
            ? "JSS Foundation"
            : activeAssessment.stage === "ss"
              ? "WAEC & JAMB"
              : activeAssessment.stage === "undergraduate"
                ? "Specialization Sprint"
                : "Career Transition Sprint",
        subject: subjectsList[0] || selectedMatch.title,
        subjects: subjectsList,
        level:
          profile?.currentClass ||
          profile?.currentLevel ||
          profile?.educationLevel ||
          activeAssessment.stage,
        deadline: deadlineDate,
        dailyMinutes: profile?.dailyStudyGoalMins || 45,
        preferredDays: [1, 2, 3, 4, 5, 6],
        preferredTime: "18:00",
        crunchMode: false,
      });
      setNotice(
        `Created a live 60-day Adaptive Study Plan for "${selectedMatch.title}" in Study Planner!`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not send roadmap to Study Planner."
      );
    } finally {
      setSendingToPlanner(false);
    }
  };

  const handleToggleMilestone = async (milestoneKey: string, completed: boolean) => {
    if (!firebaseUser || !activeAssessment) return;
    setActiveAssessment((prev) =>
      prev
        ? { ...prev, roadmapProgress: { ...prev.roadmapProgress, [milestoneKey]: completed } }
        : prev
    );
    setAssessments((prev) =>
      prev.map((a) =>
        a.id === activeAssessment.id
          ? { ...a, roadmapProgress: { ...a.roadmapProgress, [milestoneKey]: completed } }
          : a
      )
    );
    await toggleRoadmapMilestone({
      uid: firebaseUser.uid,
      assessmentId: activeAssessment.id,
      milestoneKey,
      completed,
    }).catch(() => {});
  };

  const handleOpenShareModal = async (targetAssess?: SavedCareerAssessmentV2) => {
    const assess = targetAssess || activeAssessment || latestAssessment;
    if (!assess || !firebaseUser) return;
    if (!activeAssessment) setActiveAssessment(assess);
    setShareModalOpen(true);
    setShareLoading(true);
    setCopiedShare(false);
    try {
      const res = await callCreateCareerShareSnapshot({
        assessmentId: assess.id,
        careerSlug:
          assess.id === activeAssessment?.id
            ? selectedMatch?.slug || assess.topRecommendationSlug
            : assess.topRecommendationSlug,
      });
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      if (res.sharePath) {
        setShareUrl(`${origin}${res.sharePath}`);
      }
      if (res.shareId) {
        setActiveAssessment((prev) =>
          prev && prev.id === assess.id ? { ...prev, shareId: res.shareId } : prev
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not create shareable link.");
    } finally {
      setShareLoading(false);
    }
  };

  const handleRevokeShare = async () => {
    const target = activeAssessment || latestAssessment;
    if (!target) return;
    setShareLoading(true);
    try {
      await callCreateCareerShareSnapshot({
        assessmentId: target.id,
        revoke: true,
      });
      setShareUrl(null);
      setActiveAssessment((prev) => (prev ? { ...prev, shareId: null } : prev));
      setNotice("Shareable report link revoked.");
      setShareModalOpen(false);
    } finally {
      setShareLoading(false);
    }
  };

  const handleDownloadCloudPdf = async () => {
    const target = activeAssessment || latestAssessment;
    if (!target) return;
    setExportingPdf(true);
    try {
      const res = await callExportCareerReportPdfV2({
        assessmentId: target.id,
        careerSlug:
          target.id === activeAssessment?.id
            ? selectedMatch?.slug || target.topRecommendationSlug
            : target.topRecommendationSlug,
      });
      if (res.pdfUrl && typeof window !== "undefined") {
        window.open(res.pdfUrl, "_blank", "noopener,noreferrer");
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `Cloud PDF failed (${err.message}). Use Print / Save as PDF instead!`
          : "Could not export cloud PDF."
      );
    } finally {
      setExportingPdf(false);
    }
  };

  const handleDeleteAssessment = async (id: string) => {
    if (!firebaseUser) return;
    await deleteCareerAssessment(firebaseUser.uid, id).catch(() => {});
    const remaining = assessments.filter((a) => a.id !== id);
    setAssessments(remaining);
    if (activeAssessment?.id === id) {
      setActiveAssessment(null);
      setSelectedMatch(null);
      setPageView("hub");
    }
  };

  const handleDeleteChat = async (chatId: string) => {
    if (!firebaseUser) return;
    await deleteCareerChatThread(firebaseUser.uid, chatId).catch(() => {});
    setChats((prev) => prev.filter((c) => c.id !== chatId));
    if (activeChatId === chatId) {
      setActiveChatId(null);
      setActiveChatTitle("");
      setChatMessages([]);
    }
  };

  const printableAssessment = activeAssessment || latestAssessment;
  const activeDossier = selectedMatch ? dossiersBySlug[selectedMatch.slug] || null : null;
  const studentSubjectsList = useMemo(() => {
    const ansSubj = activeAssessment?.answers?.currentSubjects;
    if (Array.isArray(ansSubj)) return ansSubj.map(String);
    return profile?.currentSubjects || [];
  }, [activeAssessment, profile?.currentSubjects]);

  // Auth Gate
  if (!authLoading && !firebaseUser) {
    return (
      <div className="mx-auto max-w-4xl py-8">
        <div className="rounded-xl border bg-card p-10 text-center space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-light text-brand">
            <Lock className="h-7 w-7" />
          </div>
          <h1 className="font-heading text-2xl font-extrabold">
            Sign in to unlock Akeko+ Career Advisor
          </h1>
          <p className="mx-auto max-w-md text-sm text-muted-foreground">
            Get stage-tailored career assessments for JSS, Senior Secondary, Higher Institution,
            and Graduates — with 6 matched pathways, printable dossiers, and your 24/7 AI Career Coach.
          </p>
          <div className="flex justify-center gap-3 pt-2">
            <Link
              href="/sign-in"
              className="rounded-xl bg-brand px-6 py-2.5 text-xs font-bold text-white hover:bg-brand-dark"
            >
              Sign In
            </Link>
            <Link
              href="/sign-up"
              className="rounded-xl border bg-background px-6 py-2.5 text-xs font-bold hover:border-brand"
            >
              Create Free Account
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="mx-auto max-w-7xl space-y-6 print:hidden">
        {/* Notices / Errors */}
        {notice && (
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" /> {notice}
            </span>
            <button type="button" onClick={() => setNotice(null)}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
        {errorMsg && (
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs font-semibold text-rose-800 dark:text-rose-200">
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg(null)}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {loadingBundle ? (
          <div className="flex items-center justify-center gap-2 py-20 text-sm text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin text-brand" /> Loading Career Advisor Studio...
          </div>
        ) : pageView === "hub" ? (
          /* ================================================================
             LANDING HUB VIEW (NO AUTO-STARTED FORM OR FEATURE SESSION)
             ================================================================ */
          <div className="space-y-6">
            {/* Greeting Title */}
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h1 className="font-heading text-2xl font-extrabold sm:text-3xl">
                  Career Advisor Studio, {firstName}
                </h1>
                <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
                  {track.badge}
                </p>
              </div>
              {track.nextPreviewStage && (
                <button
                  type="button"
                  onClick={() =>
                    setStageOverride((prev) =>
                      prev ? null : track.nextPreviewStage!.stage
                    )
                  }
                  className="rounded-xl border bg-card px-3.5 py-2 text-xs font-bold hover:border-brand"
                >
                  {stageOverride
                    ? "← Switch Back to My Stage"
                    : track.nextPreviewStage.label}
                </button>
              )}
            </div>

            {/* 4 Executive Career KPI Cards */}
            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border bg-card p-4">
                <span className="text-xs font-bold text-muted-foreground">
                  {track.stage === "jss" ? "Target Stream / Path" : "Adopted Career Path"}
                </span>
                <p className="mt-1 font-heading text-base font-extrabold truncate">
                  {profile?.careerPathChoice ||
                    profile?.specialization ||
                    profile?.targetRole ||
                    latestAssessment?.topRecommendationTitle ||
                    "Not Set Yet"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {latestAssessment?.recommendedStream
                    ? `Recommended Stream: ${latestAssessment.recommendedStream}`
                    : latestAssessment
                      ? `#1 Match: ${latestAssessment.topRecommendationScore}% fit`
                      : "Start an assessment to discover"}
                </p>
              </div>

              <div className="rounded-2xl border bg-card p-4">
                <span className="text-xs font-bold text-muted-foreground">
                  Saved Career Reports
                </span>
                <p className="mt-1 font-heading text-xl font-extrabold">{assessments.length}</p>
                <p className="text-xs text-muted-foreground">
                  {latestAssessment
                    ? `${latestAssessment.result?.matches?.length || 6} matched paths ready`
                    : "6 matched paths per assessment"}
                </p>
              </div>

              <div className="rounded-2xl border bg-card p-4">
                <span className="text-xs font-bold text-muted-foreground">
                  Roadmap Milestones Done
                </span>
                <p className="mt-1 font-heading text-xl font-extrabold text-emerald-600 dark:text-emerald-400">
                  {totalMilestonesCompleted}
                </p>
                <p className="text-xs text-muted-foreground">
                  Track step-by-step career execution
                </p>
              </div>

              <div className="rounded-2xl border bg-card p-4">
                <span className="text-xs font-bold text-muted-foreground">
                  AI Career Coach Sessions
                </span>
                <p className="mt-1 font-heading text-xl font-extrabold text-brand">
                  {chats.length}
                </p>
                <p className="text-xs text-muted-foreground">
                  General Q&amp;A &amp; report coaching logged
                </p>
              </div>
            </div>

            {/* Hero Showcase Card (Matches Exam Prep Studio Executive Aesthetic) */}
            <div className="rounded-xl border bg-card p-6 sm:p-8 shadow-sm">
              <div className="flex flex-col items-start gap-6 md:flex-row md:items-center">
                <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-2xl border-2 border-brand/30 bg-[linear-gradient(145deg,#EAF3FF_0%,#F3EEFF_100%)] p-1.5 shadow-md dark:bg-[linear-gradient(145deg,#0f2038_0%,#181c36_100%)]">
                  <img
                    src="/images/landing/tool-05-career-pathways.webp"
                    alt="Akeko+ AI Career Strategist"
                    className="h-full w-full object-contain"
                  />
                  <span className="absolute bottom-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-card bg-emerald-500 text-white">
                    <CheckCircle2 className="h-3 w-3" />
                  </span>
                </div>

                <div className="flex-1 space-y-2.5">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-light px-3 py-1 text-xs font-extrabold text-brand">
                    <Zap className="h-3.5 w-3.5" /> Akeko+ AI Career Strategist · On Duty 24/7
                  </span>
                  <h2 className="font-heading text-xl font-extrabold sm:text-2xl">
                    {track.heroTitle}
                  </h2>
                  <p className="max-w-3xl text-xs leading-relaxed text-muted-foreground sm:text-sm">
                    {track.heroSubtitle}
                  </p>

                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setAssessmentModalOpen(true)}
                      className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-extrabold text-white shadow-md hover:opacity-95"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      {assessments.length > 0 ? "Start New Assessment" : "Start Assessment"}
                    </button>
                    <button
                      type="button"
                      onClick={() => openCoachDialog("general")}
                      className="inline-flex items-center gap-2 rounded-xl border border-brand/40 bg-background px-5 py-2.5 text-xs font-extrabold text-foreground hover:border-brand hover:bg-brand-light/30 transition"
                    >
                      <Bot className="h-4 w-4 text-cyan-500" />
                      Ask AI Career Coach
                    </button>
                    {latestAssessment && (
                      <button
                        type="button"
                        onClick={() => void openAssessmentReport(latestAssessment, "dossier", false)}
                        className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-4 py-2.5 text-xs font-bold hover:border-brand"
                      >
                        Open Latest Report <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* SECTION 1: CAREER INTELLIGENCE REPORTS (Different Report Cards) */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-heading text-lg font-extrabold">
                    Your Career Intelligence Reports
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {latestAssessment
                      ? `Latest report generated ${new Date(
                          latestAssessment.submittedAtMs
                        ).toLocaleDateString()} · ${latestAssessment.country}`
                      : "Complete your quick 5-step stage assessment to generate all 3 executive reports."}
                  </p>
                </div>
                {latestAssessment && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveAssessment(latestAssessment);
                        setTimeout(() => window.print(), 100);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border bg-card px-3 py-1.5 text-xs font-bold hover:border-brand"
                    >
                      <Printer className="h-3.5 w-3.5" /> Print / PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleOpenShareModal(latestAssessment)}
                      className="inline-flex items-center gap-1.5 rounded-xl border bg-card px-3 py-1.5 text-xs font-bold hover:border-brand"
                    >
                      <Share2 className="h-3.5 w-3.5" /> Share Report
                    </button>
                  </div>
                )}
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                {/* Report Card 1: Career DNA & Stream / Alignment Report */}
                <div className="flex flex-col rounded-xl border bg-card p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-brand-light text-brand">
                      <Compass className="h-5 w-5" />
                    </span>
                    <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-bold">
                      {latestAssessment ? "Ready" : "Ready After Assessment"}
                    </span>
                  </div>
                  <div className="flex-1 space-y-1.5">
                    <h3 className="font-heading text-base font-extrabold">
                      {track.stage === "jss"
                        ? "Stream Discovery & Career DNA Report"
                        : "Career DNA & Fit Profile Report"}
                    </h3>
                    {latestAssessment?.result ? (
                      <>
                        <p className="text-xs font-bold text-brand">
                          Archetype: {latestAssessment.result.careerDna.archetype}
                        </p>
                        <p className="text-xs text-muted-foreground line-clamp-3">
                          {latestAssessment.result.careerDna.summary}
                        </p>
                        {latestAssessment.recommendedStream && (
                          <span className="inline-block rounded-lg bg-emerald-500/15 px-2.5 py-1 text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
                            Recommended Stream: {latestAssessment.recommendedStream}
                          </span>
                        )}
                      </>
                    ) : (
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {track.stage === "jss"
                          ? "Maps your 6 natural aptitude dimensions, recommends Science, Commercial, Art, or Humanities (plus backup), and checks your dream careers."
                          : "Maps your 6 aptitude dimensions, top strengths, growth edges, stream/discipline alignment, and ready-to-use personal positioning."}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      latestAssessment
                        ? void openAssessmentReport(latestAssessment, "dossier", false)
                        : setAssessmentModalOpen(true)
                    }
                    className="w-full rounded-xl border bg-background py-2 text-xs font-extrabold hover:border-brand hover:text-brand transition"
                  >
                    {latestAssessment ? "View DNA & Full Report →" : "Start Assessment →"}
                  </button>
                </div>

                {/* Report Card 2: 6-Path Comparison & 5-Year Outlook Matrix */}
                <div className="flex flex-col rounded-xl border bg-card p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                      <BarChart3 className="h-5 w-5" />
                    </span>
                    <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-bold">
                      {latestAssessment
                        ? `${latestAssessment.result?.matches?.length || 6} Matches`
                        : "6 Matched Paths"}
                    </span>
                  </div>
                  <div className="flex-1 space-y-1.5">
                    <h3 className="font-heading text-base font-extrabold">
                      {track.stage === "undergraduate"
                        ? "6-Specialization Comparison Matrix"
                        : track.stage === "graduate"
                          ? "Career, Pivot & Venture Matrix"
                          : "6-Path Career Comparison Report"}
                    </h3>
                    {latestAssessment?.result?.matches?.length ? (
                      <div className="space-y-1.5 pt-0.5">
                        {latestAssessment.result.matches.slice(0, 3).map((m) => (
                          <div
                            key={m.slug}
                            className="flex items-center justify-between gap-2 rounded-xl bg-background px-2.5 py-1.5 text-xs"
                          >
                            <span className="font-bold truncate">
                              #{m.rank} {m.title}
                            </span>
                            <span className="shrink-0 font-extrabold text-emerald-600 dark:text-emerald-400">
                              {m.matchScore}%
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        Compares at least 6 personalized career paths side-by-side across Match %,
                        5-Year AI Relevance, Opportunity Frequency, Transition Ease, and Salary Range.
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      latestAssessment
                        ? void openAssessmentReport(latestAssessment, "compare", false)
                        : setAssessmentModalOpen(true)
                    }
                    className="w-full rounded-xl border bg-background py-2 text-xs font-extrabold hover:border-brand hover:text-brand transition"
                  >
                    {latestAssessment ? "Compare All Paths →" : "Start Assessment →"}
                  </button>
                </div>

                {/* Report Card 3: Deep Executive Dossier & Action Roadmap */}
                <div className="flex flex-col rounded-xl border bg-card p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-cyan-500/15 text-cyan-600 dark:text-cyan-400">
                      <FileText className="h-5 w-5" />
                    </span>
                    <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-bold">
                      Printable &amp; Shareable
                    </span>
                  </div>
                  <div className="flex-1 space-y-1.5">
                    <h3 className="font-heading text-base font-extrabold">
                      Executive Deep Dossier &amp; Roadmap
                    </h3>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {track.stage === "jss"
                        ? "SS1–SS3 subject combinations, school clubs, mini-projects, parent discussion guide, and printable PDF report."
                        : track.stage === "ss"
                          ? "WAEC/NECO & JAMB subject validator, local & abroad universities, backup courses, scholarships, and printable PDF."
                          : track.stage === "undergraduate"
                            ? "Portfolio projects, student certifications, SIWES playbook, job positioning checklist, and printable executive PDF."
                            : "CV positioning pitch, where to learn skills, high-ROI certifications, experience projects, and discipline business ideas."}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      latestAssessment
                        ? void openAssessmentReport(latestAssessment, "dossier", true)
                        : setAssessmentModalOpen(true)
                    }
                    className="w-full rounded-xl border bg-background py-2 text-xs font-extrabold hover:border-brand hover:text-brand transition"
                  >
                    {latestAssessment
                      ? `Open Executive Dossier (${latestAssessment.exploredDossiers.length} saved) →`
                      : "Start Assessment →"}
                  </button>
                </div>
              </div>
            </div>

            {/* SECTION 2: WHAT CAREER ADVISOR FEATURES ARE MEANT FOR */}
            <div className="rounded-xl border bg-card p-6 space-y-4">
              <div>
                <h2 className="font-heading text-lg font-extrabold">
                  How Akeko+ Career Advisor Works for You
                </h2>
                <p className="text-xs text-muted-foreground">
                  Everything here is designed to turn confusion into a clear, actionable plan tailored to your exact education stage.
                </p>
              </div>
              <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  {
                    icon: Target,
                    title: "Stage-Tailored Assessment",
                    desc:
                      track.stage === "jss"
                        ? "Uses fun thinking scenarios and JSS subject preferences to match your ideal Senior Secondary stream and career pool."
                        : track.stage === "ss"
                          ? "Evaluates your stream, subjects, Exam Prep strengths, and target countries to map 6 viable courses & backups."
                          : track.stage === "undergraduate"
                            ? "Analyzes your degree modules, CGPA, tools, and practical comfort to pinpoint high-value specializations."
                            : "Maps your degree, skills, budget, and timeline into positioning moves, pivots, and discipline-based ventures.",
                  },
                  {
                    icon: Layers,
                    title: "Deep Shareable Dossiers",
                    desc: "Every matched path expands into a structured white-paper dossier you can print as PDF or share via link with parents, counselors, or mentors.",
                  },
                  {
                    icon: MessageSquare,
                    title: "24/7 AI Career Coach Bot",
                    desc: "Open the Career Coach dialogue anytime for general career Q&A or deep questions on your report — every conversation is saved to continue later.",
                  },
                  {
                    icon: GitCompare,
                    title: "Synced Across Akeko+",
                    desc: "Push your roadmap straight into Study Planner, drill required subjects in Exam Prep, build a tailored CV, practice Mock Interviews, and match with Mentors.",
                  },
                ].map((feat) => {
                  const Icon = feat.icon;
                  return (
                    <div
                      key={feat.title}
                      className="rounded-2xl border bg-background p-4 space-y-2"
                    >
                      <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-brand-light text-brand">
                        <Icon className="h-4 w-4" />
                      </span>
                      <h3 className="font-heading text-sm font-extrabold">{feat.title}</h3>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {feat.desc}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* SECTION 3: RECENT CAREER ASSESSMENTS & RECENT AI COACH SESSIONS */}
            <CareerHistoryHub
              assessments={assessments}
              chats={chats}
              activeAssessmentId={activeAssessment?.id || null}
              onOpenAssessment={(a) => void openAssessmentReport(a, "dossier", false)}
              onShareAssessment={(a) => void handleOpenShareModal(a)}
              onDeleteAssessment={(id) => void handleDeleteAssessment(id)}
              onResumeChat={(thread) =>
                openCoachDialog(thread.chatMode || "general", { thread })
              }
              onDeleteChat={(id) => void handleDeleteChat(id)}
            />
          </div>
        ) : (
          /* ================================================================
             FOCUSED REPORT VIEW (Opened intentionally from Hub or Assessment)
             ================================================================ */
          activeAssessment &&
          activeAssessment.result && (
            <div className="space-y-6">
              {/* Report View Top Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-5">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setPageView("hub")}
                    className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3.5 py-2 text-xs font-bold hover:border-brand"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" /> Back to Career Hub
                  </button>
                  <div>
                    <h1 className="font-heading text-lg font-extrabold sm:text-xl">
                      Career Report · {activeAssessment.topRecommendationTitle}
                    </h1>
                    <p className="text-xs text-muted-foreground">
                      {activeAssessment.archetype || activeAssessment.stage.toUpperCase()} ·{" "}
                      {activeAssessment.country} ·{" "}
                      {new Date(activeAssessment.submittedAtMs).toLocaleDateString()}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openCoachDialog("report")}
                    className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-white shadow-sm"
                  >
                    <Bot className="h-4 w-4" /> Ask AI Career Coach
                  </button>
                  <button
                    type="button"
                    onClick={() => setShareGroupOpen(true)}
                    className="hidden md:inline-flex items-center gap-1.5 rounded-xl border bg-background px-3 py-2 text-xs font-bold hover:border-brand"
                  >
                    <Users className="h-3.5 w-3.5 text-brand" /> Share to Group
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3.5 py-2 text-xs font-bold hover:border-brand"
                  >
                    <Printer className="h-3.5 w-3.5" /> Print / PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleOpenShareModal(activeAssessment)}
                    className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3.5 py-2 text-xs font-bold hover:border-brand"
                  >
                    <Share2 className="h-3.5 w-3.5" /> Share
                  </button>
                </div>
              </div>

              {/* Clean Report Sub-Tabs */}
              <div className="flex flex-wrap items-center gap-2 border-b pb-3">
                <button
                  type="button"
                  onClick={() => setReportTab("dossier")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                    reportTab === "dossier"
                      ? "bg-brand text-white shadow-sm"
                      : "border bg-card text-muted-foreground hover:border-brand/50"
                  }`}
                >
                  <Compass className="h-3.5 w-3.5" /> Career DNA &amp; Deep Dossier
                </button>
                <button
                  type="button"
                  onClick={() => setReportTab("compare")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                    reportTab === "compare"
                      ? "bg-brand text-white shadow-sm"
                      : "border bg-card text-muted-foreground hover:border-brand/50"
                  }`}
                >
                  <GitCompare className="h-3.5 w-3.5" /> Compare{" "}
                  {activeAssessment.result.matches.length} Paths
                </button>
              </div>

              {reportTab === "dossier" ? (
                <CareerDnaAndShortlist
                  stage={activeAssessment.stage}
                  result={activeAssessment.result}
                  selectedSlug={dossierModalOpen ? selectedMatch?.slug || null : null}
                  exploredDossiers={activeAssessment.exploredDossiers}
                  compareSlugs={compareSlugs}
                  onSelectCareer={(m) => void handleSelectCareerCard(m)}
                  onToggleCompare={handleToggleCompare}
                />
              ) : (
                <CareerComparatorView
                  stage={activeAssessment.stage}
                  matches={activeAssessment.result.matches}
                  initialCompareSlugs={compareSlugs}
                  onOpenDossier={(m) => {
                    void handleSelectCareerCard(m);
                  }}
                  onAskCoachCompare={(a, b) =>
                    openCoachDialog("report", {
                      initialPrompt: `Compare "${a.title}" vs "${b.title}" specifically for my profile — which one gives me better 5-year prospects, easier entry, and higher upside?`,
                    })
                  }
                />
              )}
            </div>
          )
        )}

        {/* ======================== DEEP DOSSIER POPUP MODAL ======================== */}
        {dossierModalOpen && activeAssessment && selectedMatch && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-5">
            <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border bg-background shadow-2xl">
              {/* Sticky Popup Top Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-card px-5 py-3.5">
                <div className="min-w-0">
                  <span className="text-xs font-extrabold text-brand">
                    Executive Career Dossier · #{selectedMatch.rank} Match ({selectedMatch.matchScore}% Fit)
                  </span>
                  <h2 className="font-heading text-base font-extrabold sm:text-lg truncate">
                    {selectedMatch.title}
                  </h2>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openCoachDialog("report")}
                    className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold text-white shadow-sm"
                  >
                    <Bot className="h-3.5 w-3.5" /> Ask AI Coach
                  </button>
                  <button
                    type="button"
                    onClick={() => setShareGroupOpen(true)}
                    className="hidden md:inline-flex items-center gap-1.5 rounded-xl border bg-background px-3 py-2 text-xs font-bold hover:border-brand"
                  >
                    <Users className="h-3.5 w-3.5 text-brand" /> Share to Group
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border bg-background px-3 py-2 text-xs font-bold hover:border-brand"
                  >
                    <Printer className="h-3.5 w-3.5" /> Print / PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => setDossierModalOpen(false)}
                    aria-label="Close Deep Dossier"
                    className="rounded-xl border bg-background p-2 text-muted-foreground hover:border-brand hover:text-foreground"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Scrollable Dossier Content */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-6">
                <CareerDossierView
                  stage={activeAssessment.stage}
                  match={selectedMatch}
                  dossier={activeDossier}
                  loading={loadingDossier}
                  adoptLabel={track.adoptCtaLabel}
                  adopting={adopting}
                  sendingToPlanner={sendingToPlanner}
                  studentSubjects={studentSubjectsList}
                  roadmapProgress={activeAssessment.roadmapProgress}
                  matchedMentors={matchedMentors}
                  matchedOpportunities={matchedOpportunities}
                  onAdopt={() => void handleAdoptCareer()}
                  onSendToStudyPlanner={() => void handleSendToStudyPlanner()}
                  onToggleMilestone={(k, done) => void handleToggleMilestone(k, done)}
                  onPrint={() => window.print()}
                  onShare={() => void handleOpenShareModal(activeAssessment)}
                  onOpenCoach={() => openCoachDialog("report")}
                  onAskCoach={(prompt) =>
                    openCoachDialog("report", { initialPrompt: prompt })
                  }
                  onRefreshDossier={() => void handleSelectCareerCard(selectedMatch, true)}
                />
              </div>
            </div>
          </div>
        )}

        {/* ======================== ASSESSMENT DIALOGUE MODAL ======================== */}
        {assessmentModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-5">
            <div className="relative max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-xl shadow-2xl">
              <button
                type="button"
                disabled={submittingAssessment}
                onClick={() => setAssessmentModalOpen(false)}
                aria-label="Close assessment dialog"
                className="absolute right-5 top-5 z-10 rounded-xl border bg-background p-2 text-muted-foreground hover:border-brand hover:text-foreground disabled:opacity-40"
              >
                <X className="h-4 w-4" />
              </button>
              <StageAssessmentWizard
                stage={activeWizardStage}
                profile={profile}
                examStrengths={examStrengths}
                examWeaknesses={examWeaknesses}
                cgpaRecord={cgpaRecord}
                submitting={submittingAssessment}
                onSubmit={handleRunAssessment}
              />
            </div>
          </div>
        )}

        {/* ======================== AI CAREER COACH DIALOGUE MODAL ======================== */}
        <CareerCoachDialog
          open={coachModalOpen}
          mode={coachMode}
          careerTitle={
            coachMode === "report"
              ? selectedMatch?.title ||
                activeAssessment?.topRecommendationTitle ||
                latestAssessment?.topRecommendationTitle ||
                null
              : null
          }
          threadId={activeChatId}
          threadTitle={activeChatTitle}
          messages={chatMessages}
          recentThreads={chats}
          quickPrompts={
            coachMode === "report"
              ? track.coachQuickPrompts
              : GENERAL_COACH_PROMPTS[activeWizardStage]
          }
          input={chatInput}
          sending={chatSending}
          onClose={() => setCoachModalOpen(false)}
          onInputChange={setChatInput}
          onSend={(ov) => void handleSendCoachMessage(ov)}
          onNewThread={(m) => {
            setCoachMode(m);
            setActiveChatId(null);
            setActiveChatTitle("");
            setChatMessages([]);
          }}
          onSelectThread={(thread) => {
            setCoachMode(thread.chatMode || "general");
            setActiveChatId(thread.id);
            setActiveChatTitle(thread.title);
            setChatMessages(thread.messages);
          }}
        />

        <ShareToStudyGroupModal
          open={shareGroupOpen}
          onClose={() => setShareGroupOpen(false)}
          postKind="report_share"
          title="Share Career Dossier to Study Group"
          defaultText={
            selectedMatch && activeAssessment
              ? `Sharing my Akeko+ Career Report match: **${selectedMatch.title}** (${selectedMatch.matchScore}% Fit · 5-Yr Relevance ${selectedMatch.relevance5YrScore}/100). Would love feedback from the group!`
              : ""
          }
          attachment={
            selectedMatch && activeAssessment
              ? {
                  reportTitle: `Career Blueprint: ${selectedMatch.title} (${selectedMatch.matchScore}% Fit)`,
                  highlight: `${activeAssessment.archetype || activeAssessment.stage.toUpperCase()} · ${selectedMatch.salaryRange}`,
                  shareUrl: activeAssessment.shareId
                    ? `${typeof window !== "undefined" ? window.location.origin : ""}/career/share/${activeAssessment.shareId}`
                    : undefined,
                }
              : null
          }
        />

        {/* ======================== SHARE & EXPORT MODAL ======================== */}
        {shareModalOpen && printableAssessment && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/65 p-4">
            <div className="w-full max-w-lg rounded-xl border bg-card p-6 shadow-2xl space-y-5">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 font-heading text-lg font-extrabold">
                  <Award className="h-5 w-5 text-brand" /> Share or Export Career Report
                </h3>
                <button
                  type="button"
                  onClick={() => setShareModalOpen(false)}
                  className="rounded-lg p-1 hover:bg-muted"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="text-xs text-muted-foreground">
                Share a clean, read-only executive Career Dossier with your Parents, School
                Counselor, or Mentor — no login needed to view, and you can revoke it anytime.
              </p>

              {shareLoading ? (
                <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin text-brand" /> Preparing secure share link...
                </div>
              ) : shareUrl ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 rounded-xl border bg-background p-2">
                    <input
                      readOnly
                      value={shareUrl}
                      className="flex-1 bg-transparent px-2 text-xs font-mono focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(shareUrl);
                        setCopiedShare(true);
                        setTimeout(() => setCopiedShare(false), 2000);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-brand px-3 py-1.5 text-xs font-bold text-white"
                    >
                      {copiedShare ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedShare ? "Copied" : "Copy"}
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <a
                      href={shareUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3.5 py-2 text-xs font-bold hover:border-brand"
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> Preview Shared Page
                    </a>
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(
                        `Check out my Akeko+ Career Assessment Report (${printableAssessment.topRecommendationTitle}): ${shareUrl}`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      Share via WhatsApp
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleRevokeShare()}
                      className="ml-auto text-xs font-bold text-rose-500 hover:underline"
                    >
                      Revoke Link
                    </button>
                  </div>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
                <button
                  type="button"
                  onClick={() => {
                    setShareModalOpen(false);
                    setTimeout(() => window.print(), 150);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-extrabold text-white"
                >
                  <Printer className="h-3.5 w-3.5" /> Print / Save Executive PDF
                </button>
                <button
                  type="button"
                  disabled={exportingPdf}
                  onClick={() => void handleDownloadCloudPdf()}
                  className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-4 py-2 text-xs font-bold hover:border-brand disabled:opacity-50"
                >
                  {exportingPdf ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  Download Cloud PDF
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Dedicated Printable Executive White-Paper Report (visible ONLY when printing!) */}
      {printableAssessment && printableAssessment.result && (
        <PrintableCareerReport
          studentName={profile?.fullName || profile?.displayName || "Akeko+ Scholar"}
          stage={printableAssessment.stage}
          country={printableAssessment.country}
          educationContext={
            profile?.currentClass || profile?.discipline || profile?.currentLevel || ""
          }
          academicStream={profile?.academicStream || printableAssessment.recommendedStream}
          generatedDateLabel={new Date(
            printableAssessment.submittedAtMs || Date.now()
          ).toLocaleDateString()}
          result={printableAssessment.result}
          featuredDossier={activeDossier}
        />
      )}
    </>
  );
}
