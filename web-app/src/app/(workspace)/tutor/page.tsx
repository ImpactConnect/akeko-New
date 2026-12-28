"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  Compass,
  FileUp,
  Flame,
  History,
  Languages,
  Loader2,
  MessageSquare,
  Mic,
  Play,
  RefreshCw,
  Layers,
  Target,
  Trash2,
  UploadCloud,
  X,
  Zap,
} from "lucide-react";
import { useAuth } from "@/components/providers/app-providers";
import { AiFeatureHero } from "@/components/ui/ai-feature-hero";
import { DiagramModeSelector } from "@/components/tutor/diagram-mode-picker";

const VoiceTutorModal = dynamic(
  () => import("@/components/tutor/voice-tutor-modal").then((m) => m.VoiceTutorModal),
  { ssr: false }
);
const SyllabusStudyWorkspace = dynamic(
  () =>
    import("@/components/tutor/syllabus-study-workspace").then(
      (m) => m.SyllabusStudyWorkspace
    ),
  { ssr: false }
);
const GuidedTutorSession = dynamic(
  () => import("@/components/tutor/guided-tutor-session").then((m) => m.GuidedTutorSession),
  { ssr: false }
);
import {
  completeStudyPlannerTask,
  fetchUserStudyGoals,
  type WebStudyGoal,
} from "@/services/learning-web-service";
import {
  fetchStudentSyllabuses,
  getActiveTopicTitle,
  type StudentSyllabusInstance,
} from "@/services/syllabus-tutor-web-service";
import {
  createTutorSession,
  deleteTutorSession,
  fetchOrRefreshTutorCoach,
  fetchRecentTutorSessions,
  fetchTutorSessionById,
  fetchVisualPricingConfig,
  loadSavedDiagramModeDefault,
  MAX_STUDY_DOC_BYTES,
  resolveStudentFirstName,
  saveDiagramModeDefault,
  startGuidedTutorSessionCall,
  uploadAndExtractStudyDocument,
  type TutorCoachReport,
  type TutorCoachStats,
  type TutorDiagramMode,
  type TutorSessionMeta,
  type TutorSessionMode,
} from "@/services/tutor-web-service";

const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "yo", label: "Yoruba" },
  { code: "ig", label: "Igbo" },
  { code: "ha", label: "Hausa" },
  { code: "pidgin", label: "Nigerian Pidgin" },
];

const DEFAULT_SUBJECTS = [
  "Mathematics",
  "English Language",
  "Physics",
  "Chemistry",
  "Biology",
  "Economics",
  "Computer Science",
];

function modeBadge(mode: TutorSessionMode) {
  switch (mode) {
    case "upload_note":
      return {
        label: "Note",
        cls: "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300",
      };
    case "voice":
      return {
        label: "Voice",
        cls: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
      };
    case "syllabus":
      return {
        label: "Syllabus",
        cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
      };
    default:
      return {
        label: "Open Tutor",
        cls: "bg-brand/15 text-brand",
      };
  }
}

function formatRelativeTime(ms: number): string {
  if (!ms) return "Recent";
  const diffMins = Math.floor((Date.now() - ms) / 60000);
  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHrs = Math.floor(diffMins / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  const diffDays = Math.floor(diffHrs / 24);
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(ms).toLocaleDateString("en-NG", { month: "short", day: "numeric" });
}

function AiTutorCommandCenterInner() {
  const { firebaseUser, profile } = useAuth();
  const searchParams = useSearchParams();

  const firstName = resolveStudentFirstName(profile, firebaseUser?.displayName);
  const isHigherEd =
    profile?.educationLevel === "Undergraduate" || profile?.educationLevel === "Graduate";
  const totalSpendableCredits = Number(profile?.ai_credits ?? 0) + Number(profile?.org_credits ?? 0);
  const zeroCredits = Boolean(profile && !profile.is_unlimited && totalSpendableCredits <= 0);

  const studentLevelLabel = useMemo(() => {
    if (!profile) return "High School / University";
    if (profile.educationLevel === "Secondary") {
      return `${profile.currentClass || "High School"}${
        profile.academicStream ? ` (${profile.academicStream})` : ""
      }`;
    }
    if (profile.educationLevel === "Undergraduate") {
      return `${profile.currentLevel || "Undergraduate"} · ${profile.discipline || "University"}`;
    }
    if (profile.educationLevel === "Graduate") {
      return `Graduate · ${profile.specialization || profile.discipline || "Professional"}`;
    }
    return "High School / University";
  }, [profile]);

  const studentSpecifiedSubjects = useMemo(() => {
    const raw = isHigherEd
      ? [
          ...(profile?.currentCourses || []),
          ...(profile?.currentSubjects || []),
          ...(profile?.discipline ? [profile.discipline] : []),
        ]
      : [
          ...(profile?.currentSubjects || []),
          ...(profile?.currentCourses || []),
          ...(profile?.discipline ? [profile.discipline] : []),
        ];
    return Array.from(new Set(raw.map((s) => String(s).trim()).filter(Boolean)));
  }, [isHigherEd, profile?.currentCourses, profile?.currentSubjects, profile?.discipline]);

  const subjectSuggestions = useMemo(() => {
    const seen = new Set(studentSpecifiedSubjects.map((s) => s.toLowerCase()));
    const extra = DEFAULT_SUBJECTS.filter((s) => !seen.has(s.toLowerCase()));
    return [...studentSpecifiedSubjects, ...extra];
  }, [studentSpecifiedSubjects]);

  // Active Screen View: "home" | "syllabus" | "session"
  const [view, setView] = useState<"home" | "syllabus" | "session">("home");
  const [selectedSyllabusId, setSelectedSyllabusId] = useState<string | null>(null);
  const [activeSession, setActiveSession] = useState<TutorSessionMeta | null>(null);
  const [language, setLanguage] = useState("en");

  // Live Command Center Data
  const [sessions, setSessions] = useState<TutorSessionMeta[]>([]);
  const [syllabuses, setSyllabuses] = useState<StudentSyllabusInstance[]>([]);
  const [goals, setGoals] = useState<WebStudyGoal[]>([]);
  const [coach, setCoach] = useState<TutorCoachReport | null>(null);
  const [coachStats, setCoachStats] = useState<TutorCoachStats | null>(null);
  const [loadingHome, setLoadingHome] = useState(true);
  const [loadingCoach, setLoadingCoach] = useState(false);
  const [sessionFilter, setSessionFilter] = useState<"all" | TutorSessionMode>("all");

  // Mode Picker Dialog (Triggered by the "Start a Study Session" Hero Card!)
  const [modePickerOpen, setModePickerOpen] = useState(false);

  // Mode Launch Modals ("free" | "note" | "voice" | null)
  const [launchModal, setLaunchModal] = useState<"free" | "note" | "voice" | null>(null);
  const [modalSubject, setModalSubject] = useState("");
  const [modalCustomSubject, setModalCustomSubject] = useState(false);
  const [modalTopic, setModalTopic] = useState("");
  const [modalNoteText, setModalNoteText] = useState("");
  const [modalFileName, setModalFileName] = useState<string | null>(null);
  const [modalFileSizeLabel, setModalFileSizeLabel] = useState<string | null>(null);
  const [modalFileUrl, setModalFileUrl] = useState<string | null>(null);
  const [extractingFile, setExtractingFile] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [modalDiagramMode, setModalDiagramMode] = useState<TutorDiagramMode>("auto_expand");
  const [visualPricing, setVisualPricing] = useState({
    enabled: true,
    creditCost: 3,
    proDailyLimit: 8,
  });
  const noteFileRef = useRef<HTMLInputElement | null>(null);
  const linkedStudyTaskRef = useRef<{ goalId: string; taskId: string } | null>(null);

  // Voice Mode live session
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [voiceSessionId, setVoiceSessionId] = useState<string | null>(null);
  const [voiceSubject, setVoiceSubject] = useState("");
  const [voiceTopic, setVoiceTopic] = useState("");

  useEffect(() => {
    if (profile?.preferredLanguage) setLanguage(profile.preferredLanguage);
  }, [profile?.preferredLanguage]);

  useEffect(() => {
    const saved = loadSavedDiagramModeDefault();
    if (saved) setModalDiagramMode(saved === "off" ? "off" : "auto_expand");
    void fetchVisualPricingConfig().then(setVisualPricing);
  }, []);

  useEffect(() => {
    const modeParam = searchParams.get("mode") || searchParams.get("tab");
    const syllabusIdParam = searchParams.get("syllabusId");
    const sessionIdParam = searchParams.get("sessionId");
    const openSubject = searchParams.get("openSubject") || searchParams.get("subject");
    const openTopic = searchParams.get("openTopic") || searchParams.get("topic");
    const qParam = searchParams.get("question");
    const studyTaskId = searchParams.get("studyTaskId");
    const goalId = searchParams.get("goalId");

    if (studyTaskId && goalId) {
      linkedStudyTaskRef.current = { goalId, taskId: studyTaskId };
    }

    if (sessionIdParam && firebaseUser) {
      fetchTutorSessionById(firebaseUser.uid, sessionIdParam)
        .then((hydrated) => {
          if (hydrated) {
            setActiveSession(hydrated);
            setView("session");
          }
        })
        .catch(() => {});
    } else if (modeParam === "syllabus" || syllabusIdParam) {
      if (syllabusIdParam) setSelectedSyllabusId(syllabusIdParam);
      setView("syllabus");
    } else if (openSubject || openTopic) {
      const targetSubj = openSubject || subjectSuggestions[0] || "Physics";
      const inList = subjectSuggestions.some(
        (s) => s.toLowerCase() === targetSubj.toLowerCase()
      );
      setModalSubject(targetSubj);
      setModalCustomSubject(!inList);
      setModalTopic(openTopic || "");
      setLaunchModal("free");
    } else if (qParam) {
      setModalSubject(searchParams.get("subject") || subjectSuggestions[0] || "Physics");
      setModalTopic("Exam Question Walkthrough");
      setModalNoteText(`Exam Question:\n${qParam}`);
      setLaunchModal("note");
    }
  }, [searchParams, subjectSuggestions, firebaseUser]);

  const refreshHomeData = useCallback(async () => {
    if (!firebaseUser) {
      setLoadingHome(false);
      return;
    }
    setLoadingHome(true);
    try {
      const [sessList, sylList, goalList] = await Promise.all([
        fetchRecentTutorSessions(firebaseUser.uid).catch(() => [] as TutorSessionMeta[]),
        fetchStudentSyllabuses(firebaseUser.uid).catch(() => [] as StudentSyllabusInstance[]),
        fetchUserStudyGoals(firebaseUser.uid).catch(() => [] as WebStudyGoal[]),
      ]);
      setSessions(sessList);
      setSyllabuses(sylList);
      setGoals(goalList);
    } finally {
      setLoadingHome(false);
    }
  }, [firebaseUser]);

  const loadCoachReport = useCallback(
    async (forceRefresh = false) => {
      if (!firebaseUser) return;
      setLoadingCoach(true);
      try {
        const res = await fetchOrRefreshTutorCoach(forceRefresh);
        setCoach(res.coach);
        setCoachStats(res.stats);
      } catch {
        // Silent graceful fallback
      } finally {
        setLoadingCoach(false);
      }
    },
    [firebaseUser]
  );

  useEffect(() => {
    void refreshHomeData();
    void loadCoachReport(false);
  }, [refreshHomeData, loadCoachReport]);

  const handleOpenLauncher = (kind: "free" | "note" | "voice") => {
    setModePickerOpen(false);
    setLaunchError(null);
    setModalTopic("");
    setModalNoteText("");
    setModalFileName(null);
    setModalFileSizeLabel(null);
    setModalFileUrl(null);
    const firstSubj = studentSpecifiedSubjects[0] || subjectSuggestions[0] || "Physics";
    setModalSubject(firstSubj);
    setModalCustomSubject(false);
    const savedMode = loadSavedDiagramModeDefault();
    setModalDiagramMode(savedMode === "off" ? "off" : "auto_expand");
    setLaunchModal(kind);
  };

  const handleUploadNoteFile = async (file: File) => {
    setLaunchError(null);
    if (file.size > MAX_STUDY_DOC_BYTES) {
      const mb = (file.size / (1024 * 1024)).toFixed(1);
      setLaunchError(
        `File "${file.name}" is ${mb} MB. Maximum accepted document size is 5 MB.`
      );
      return;
    }
    if (!firebaseUser) {
      setLaunchError("Please sign in to upload PDF, DOCX, or Image files.");
      return;
    }

    const kbOrMb =
      file.size >= 1024 * 1024
        ? `${(file.size / (1024 * 1024)).toFixed(2)} MB`
        : `${Math.max(1, Math.round(file.size / 1024))} KB`;

    setModalFileName(file.name);
    setModalFileSizeLabel(kbOrMb);
    setExtractingFile(true);
    try {
      const res = await uploadAndExtractStudyDocument({
        uid: firebaseUser.uid,
        file,
        folderPrefix: `note_${Date.now()}`,
      });
      if (res.fileUrl) setModalFileUrl(res.fileUrl);
      setModalNoteText((prev) =>
        `${prev && !prev.startsWith("Uploaded document:") ? `${prev}\n\n` : ""}${
          res.extractedText
        }`.slice(0, 14000)
      );
    } catch (err) {
      setModalFileName(null);
      setModalFileSizeLabel(null);
      setLaunchError(
        err instanceof Error
          ? err.message
          : "Could not extract text from file. Please ensure it is under 5 MB or paste your notes below."
      );
    } finally {
      setExtractingFile(false);
      if (noteFileRef.current) noteFileRef.current.value = "";
    }
  };

  const handleLaunchFreeOrNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !launchModal) return;

    const cleanSubject = modalSubject.trim() || "General Study";
    const cleanTopic = modalTopic.trim();

    if (launchModal === "free" && !cleanTopic) {
      setLaunchError("Please enter the topic you want to study.");
      return;
    }
    if (launchModal === "note" && !modalNoteText.trim()) {
      setLaunchError("Please upload a note file or paste your notes first.");
      return;
    }

    setLaunching(true);
    setLaunchError(null);
    try {
      void saveDiagramModeDefault(firebaseUser.uid, modalDiagramMode);

      const res = await startGuidedTutorSessionCall({
        mode: launchModal === "note" ? "upload_note" : "free_topic",
        subject: cleanSubject,
        topic: cleanTopic || modalFileName || `${cleanSubject} Notes`,
        level: studentLevelLabel,
        educationLevel: profile?.educationLevel || "Secondary",
        studentName: firebaseUser.displayName || profile?.displayName || undefined,
        language,
        diagramMode: modalDiagramMode,
        noteText: launchModal === "note" ? modalNoteText.trim() : undefined,
        fileName: modalFileName || undefined,
        fileUrl: modalFileUrl || undefined,
      });

      setLaunchModal(null);
      setActiveSession(res.session);
      setView("session");
      if (linkedStudyTaskRef.current) {
        const linked = linkedStudyTaskRef.current;
        linkedStudyTaskRef.current = null;
        void completeStudyPlannerTask({
          uid: firebaseUser.uid,
          goalId: linked.goalId,
          taskId: linked.taskId,
          subject: cleanSubject,
          title: `AI Tutor: ${cleanTopic || modalFileName || cleanSubject}`,
          durationMinutes: 25,
          activityType: "topicStudy",
        }).catch(() => {});
      }
      void refreshHomeData();
    } catch (err) {
      setLaunchError(err instanceof Error ? err.message : "Could not start study session.");
    } finally {
      setLaunching(false);
    }
  };

  const handleLaunchVoiceSession = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSubject = modalSubject.trim() || "General Study";
    const cleanTopic = modalTopic.trim() || cleanSubject;

    setLaunching(true);
    setLaunchError(null);
    try {
      let sid: string | null = null;
      if (firebaseUser) {
        sid = await createTutorSession({
          uid: firebaseUser.uid,
          subject: cleanSubject,
          level: studentLevelLabel,
          topic: cleanTopic,
          language,
          mode: "voice",
        });
      }
      setVoiceSubject(cleanSubject);
      setVoiceTopic(cleanTopic);
      setVoiceSessionId(sid);
      setLaunchModal(null);
      setVoiceModalOpen(true);
      void refreshHomeData();
    } catch (err) {
      setLaunchError(err instanceof Error ? err.message : "Could not start voice session.");
    } finally {
      setLaunching(false);
    }
  };

  const handleResumeSession = async (sess: TutorSessionMeta) => {
    if (!firebaseUser) return;
    if (sess.mode === "syllabus" && sess.syllabusId) {
      setSelectedSyllabusId(sess.syllabusId);
      setView("syllabus");
      return;
    }
    const hydrated = (await fetchTutorSessionById(firebaseUser.uid, sess.id)) || sess;
    setActiveSession(hydrated);
    setView("session");
  };

  const handleDeleteSession = async (sessionId: string) => {
    if (!firebaseUser) return;
    await deleteTutorSession(firebaseUser.uid, sessionId);
    setSessions((prev) => prev.filter((s) => s.id !== sessionId));
  };

  const filteredSessions = useMemo(() => {
    if (sessionFilter === "all") return sessions;
    return sessions.filter((s) => s.mode === sessionFilter);
  }, [sessions, sessionFilter]);

  const primaryGoal = goals[0] || null;
  const avgGoalPct =
    goals.length > 0
      ? Math.round(goals.reduce((s, g) => s + g.progress, 0) / goals.length)
      : coachStats?.avgGoalProgress ?? 0;

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {/* ==================== VIEW A: SYLLABUS MODE ==================== */}
      {view === "syllabus" ? (
        <SyllabusStudyWorkspace
          language={language}
          initialSyllabusId={selectedSyllabusId}
          onBackToHome={() => {
            setSelectedSyllabusId(null);
            setView("home");
            void refreshHomeData();
          }}
          onSyllabusesChanged={() => {
            void refreshHomeData();
            void loadCoachReport(true);
          }}
        />
      ) : view === "session" && activeSession && firebaseUser ? (
        /* ==================== VIEW B: ACTIVE GUIDED SESSION ==================== */
        <GuidedTutorSession
          uid={firebaseUser.uid}
          session={activeSession}
          language={language}
          onBack={() => {
            setActiveSession(null);
            setView("home");
            void refreshHomeData();
            void loadCoachReport(true);
          }}
          onPromotedToSyllabus={(sylId) => {
            setSelectedSyllabusId(sylId);
            void refreshHomeData();
          }}
          onSessionUpdated={() => {
            void refreshHomeData();
          }}
        />
      ) : (
        /* ==================== VIEW C: WELCOMING AI TUTOR HOME ==================== */
        <>
          {/* Header Greeting + Language */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-heading text-xl font-extrabold sm:text-2xl">
                Welcome back, {firstName}!
              </h1>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Your personal AI learning studio tailored for <strong>{studentLevelLabel}</strong>.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {zeroCredits && (
                <Link
                  href="/credits"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-brand/40 bg-brand-light px-3 py-1.5 text-xs font-bold text-brand"
                >
                  <Zap className="h-3.5 w-3.5" /> 0 Credits · Top Up
                </Link>
              )}
              <div className="inline-flex items-center gap-1.5 rounded-xl border bg-card px-3 py-1.5">
                <Languages className="h-3.5 w-3.5 text-cyan-500" />
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="bg-transparent text-xs font-bold focus:outline-none"
                  aria-label="Tutor Language"
                >
                  {LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {!firebaseUser ? (
            <div className="rounded-2xl border bg-card p-8 text-center">
              <Layers className="mx-auto h-8 w-8 text-brand" />
              <h2 className="mt-2 font-heading text-lg font-extrabold">
                Sign in to launch your personalized AI Tutor
              </h2>
              <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
                Access your Academic Coach, Syllabus Paths, outline-first Open Tutor, Note
                Summarizer, Voice Tutor, and saved study history.
              </p>
              <Link
                href="/sign-in"
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white"
              >
                Sign In <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ) : (
            <>
              {/* 1. UNIFIED AI TUTOR HERO WITH INTEGRATED ACADEMIC COACH REMARK */}
              <AiFeatureHero
                avatarSrc="/images/landing/tool-01-ai-tutor.webp"
                avatarAlt="Akeko+ AI Tutor"
                badge={`${studentLevelLabel} · Interactive Learning Studio`}
                titlePrefix="Master Every Topic Step-by-Step,"
                titleHighlight={firstName}
                extraBadge={
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-brand/25 bg-brand-light px-2.5 py-1 text-xs font-semibold text-brand">
                    {studentLevelLabel} · Interactive Learning Studio
                  </span>
                }
                description={
                  <>
                    Follow your <strong>Curriculum Syllabus</strong>, break down tough concepts in{" "}
                    <strong>Open Tutor</strong>, analyze PDF or photo notes, or practice explaining
                    concepts aloud in <strong>Voice Mode</strong>.
                  </>
                }
                primaryAction={{
                  label: "Start New Session",
                  onClick: () => setModePickerOpen(true),
                  icon: Play,
                }}
                highlights={[
                  "EN, Yoruba, Igbo, Hausa & Pidgin",
                  "Upload Notes & Diagrams",
                  "Mastery Checkpoints & Flashcards",
                ]}
                footerSlot={
                  <div className="rounded-2xl border border-cyan-500/30 bg-gradient-to-br from-cyan-500/[0.07] via-background/80 to-brand/[0.05] p-5 sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border/60">
                      <span className="inline-flex items-center gap-2 rounded-full bg-cyan-500/15 px-3 py-1 text-xs font-extrabold tracking-wide text-cyan-700 dark:text-cyan-300">
                        <Award className="h-3.5 w-3.5" />
                        Academic Coach Remark
                      </span>
                      <button
                        type="button"
                        disabled={loadingCoach}
                        onClick={() => void loadCoachReport(true)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-background/70 px-3 py-1.5 text-xs font-bold text-muted-foreground transition hover:border-cyan-500/40 hover:text-foreground"
                        title="Refresh Academic Coach Report"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${loadingCoach ? "animate-spin" : ""}`}
                        />
                        <span className="hidden sm:inline">Refresh Remark</span>
                      </button>
                    </div>

                    {loadingCoach && !coach ? (
                      <div className="space-y-2.5 pt-4">
                        <div className="h-5 w-2/3 animate-pulse rounded bg-muted" />
                        <div className="h-12 animate-pulse rounded bg-muted" />
                      </div>
                    ) : (
                      <div className="mt-4 grid gap-4 lg:grid-cols-12 lg:items-center">
                        <div className="space-y-2 lg:col-span-7">
                          <h2 className="font-heading text-base font-extrabold tracking-tight text-foreground sm:text-lg">
                            {coach?.headline || `You're on the right track, ${firstName}!`}
                          </h2>
                          <p className="text-sm font-semibold leading-relaxed text-foreground/90">
                            {coach?.report ||
                              "Welcome to your Akeko+ study studio! Completing just one focused session today starts your learning streak and unlocks personalized progress coaching."}
                          </p>
                        </div>
                        <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-4 py-3.5 text-sm font-bold italic leading-relaxed text-cyan-950 dark:text-cyan-100 lg:col-span-5">
                          “
                          {coach?.motivation ||
                            "Every topic you master today puts you one step closer to top exam results."}
                          ”
                        </div>
                      </div>
                    )}
                  </div>
                }
              />

              {/* 2. TELEMETRY BAR (STUDY STREAK, SESSIONS, TOPICS MASTERED, GOALS) */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="flex items-center gap-3.5 rounded-xl border bg-card px-4 py-3.5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-light text-brand">
                    <Flame className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-muted-foreground">Study Streak</p>
                    <p className="font-heading text-lg font-extrabold">
                      {coachStats?.streakDays ?? 0} Day
                      {(coachStats?.streakDays ?? 0) === 1 ? "" : "s"}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3.5 rounded-xl border bg-card px-4 py-3.5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand/15 text-brand">
                    <History className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-muted-foreground">Study Sessions</p>
                    <p className="font-heading text-lg font-extrabold">
                      {coachStats?.totalSessions ?? sessions.length}{" "}
                      <span className="text-xs font-semibold text-muted-foreground">taken</span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3.5 rounded-xl border bg-card px-4 py-3.5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-500">
                    <Award className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-muted-foreground">Topics Mastered</p>
                    <p className="font-heading text-lg font-extrabold">
                      {coachStats?.masteredTopics ?? 0}
                      {(coachStats?.totalTopics ?? 0) > 0 && (
                        <span className="text-xs font-semibold text-muted-foreground">
                          {" "}
                          / {coachStats?.totalTopics}
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex flex-col justify-center rounded-xl border bg-card px-4 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-muted-foreground">
                      <Target className="h-3.5 w-3.5 text-cyan-500" /> Study Goals
                    </span>
                    <Link
                      href="/learning"
                      className="text-xs font-bold text-brand hover:underline"
                    >
                      {goals.length > 0 ? `${avgGoalPct}%` : "Set Goal"}
                    </Link>
                  </div>
                  {primaryGoal ? (
                    <>
                      <p className="mt-1 truncate text-xs font-bold">{primaryGoal.title}</p>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-brand"
                          style={{ width: `${Math.min(100, avgGoalPct)}%` }}
                        />
                      </div>
                    </>
                  ) : (
                    <p className="mt-1 text-xs text-muted-foreground">
                      No active goals yet —{" "}
                      <Link href="/learning" className="font-bold text-brand hover:underline">
                        add an exam target
                      </Link>
                    </p>
                  )}
                </div>
              </div>

              {/* 3. FOUR DIRECT STUDY MODES GRID */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-heading text-sm font-extrabold sm:text-base">
                      Study Workbench
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Launch a guided learning mode tailored to {studentLevelLabel}.
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-muted-foreground">
                    Teaching in {LANGUAGES.find((l) => l.code === language)?.label || "English"}
                  </span>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSyllabusId(null);
                      setView("syllabus");
                    }}
                    className="group flex flex-col justify-between rounded-xl border bg-card p-4 text-left transition hover:border-emerald-500/60 hover:bg-card/80"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-500">
                        <Compass className="h-5 w-5" />
                      </div>
                      <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-emerald-500" />
                    </div>
                    <div className="mt-3">
                      <h3 className="font-heading text-sm font-extrabold">Curriculum Syllabus</h3>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                        Follow official or school roadmaps with topic mastery checkpoints.
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenLauncher("free")}
                    className="group flex flex-col justify-between rounded-xl border bg-card p-4 text-left transition hover:border-brand/60 hover:bg-card/80"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand/15 text-brand">
                        <MessageSquare className="h-5 w-5" />
                      </div>
                      <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-brand" />
                    </div>
                    <div className="mt-3">
                      <h3 className="font-heading text-sm font-extrabold">Open Tutor</h3>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                        Pick any subject and topic for a structured outline and step-by-step chat.
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenLauncher("note")}
                    className="group flex flex-col justify-between rounded-xl border bg-card p-4 text-left transition hover:border-cyan-500/60 hover:bg-card/80"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-500">
                        <FileUp className="h-5 w-5" />
                      </div>
                      <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-cyan-500" />
                    </div>
                    <div className="mt-3">
                      <h3 className="font-heading text-sm font-extrabold">Note &amp; PDF Lab</h3>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                        Upload PDF, DOCX, or photos of class notes for summaries and quizzes.
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenLauncher("voice")}
                    className="group flex flex-col justify-between rounded-xl border bg-card p-4 text-left transition hover:border-violet-500/60 hover:bg-card/80"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-violet-500/15 text-violet-500">
                        <Mic className="h-5 w-5" />
                      </div>
                      <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-violet-500" />
                    </div>
                    <div className="mt-3">
                      <h3 className="font-heading text-sm font-extrabold">Voice Tutor</h3>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                        Speak live with your AI Tutor with automatic session transcripts saved.
                      </p>
                    </div>
                  </button>
                </div>
              </div>

              {/* 4. BALANCED WORKSPACE GRID: LEFT (SYLLABUS + SUBJECTS + TARGETS) | RIGHT (RECENT SESSIONS) */}
              <div className="grid gap-5 lg:grid-cols-12 lg:items-stretch">
                {/* LEFT COLUMN (7 cols) */}
                <div className="flex flex-col gap-5 lg:col-span-7">
                  {/* ACTIVE SYLLABUS PROGRESS OR KICKSTART */}
                  {syllabuses.length > 0 ? (
                    <div className="rounded-xl border bg-card p-5">
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <div>
                          <h3 className="flex items-center gap-2 font-heading text-sm font-extrabold">
                            <BookOpen className="h-4 w-4 text-emerald-500" />
                            Active Syllabus Progress ({syllabuses.length})
                          </h3>
                          <p className="text-xs text-muted-foreground">
                            Jump straight back into your curriculum roadmap.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedSyllabusId(null);
                            setView("syllabus");
                          }}
                          className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline"
                        >
                          Open Syllabus <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        {syllabuses.slice(0, 4).map((syl) => (
                          <div
                            key={syl.id}
                            className="flex flex-col justify-between rounded-xl border bg-background p-3.5"
                          >
                            <div>
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate text-xs font-extrabold">
                                  {syl.courseCode ? `${syl.courseCode} · ` : ""}
                                  {syl.subject}
                                </span>
                                <span className="text-xs font-extrabold text-emerald-500">
                                  {syl.overallMasteryPercent}%
                                </span>
                              </div>
                              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                                Next: {getActiveTopicTitle(syl)}
                              </p>
                              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                                <div
                                  className="h-full rounded-full bg-emerald-500"
                                  style={{ width: `${Math.max(4, syl.overallMasteryPercent)}%` }}
                                />
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                setSelectedSyllabusId(syl.id);
                                setView("syllabus");
                              }}
                              className="mt-3 inline-flex w-full items-center justify-center gap-1 rounded-lg bg-brand/10 py-1.5 text-xs font-bold text-brand hover:bg-brand hover:text-white"
                            >
                              Resume Syllabus <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl border bg-card p-5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h3 className="flex items-center gap-2 font-heading text-sm font-extrabold">
                            <BookOpen className="h-4 w-4 text-emerald-500" />
                            Structured Curriculum Roadmaps
                          </h3>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            Load a WAEC, JAMB, BECE, school, or course syllabus and track topic-by-topic mastery.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedSyllabusId(null);
                            setView("syllabus");
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-600 transition hover:bg-emerald-500 hover:text-white dark:text-emerald-400"
                        >
                          Browse Syllabuses <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* QUICK SUBJECT LAUNCHER & ACTIVE STUDY TARGETS */}
                  <div className="flex-1 rounded-xl border bg-card p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-heading text-sm font-extrabold">
                          Quick Subject Launch
                        </h3>
                        <p className="text-xs text-muted-foreground">
                          Click any subject to open a structured tutor session right away.
                        </p>
                      </div>
                      <Link
                        href="/learning"
                        className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline"
                      >
                        Study Planner <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-2">
                      {subjectSuggestions.slice(0, 10).map((subj) => (
                        <button
                          key={subj}
                          type="button"
                          onClick={() => {
                            setLaunchError(null);
                            setModalTopic("");
                            setModalNoteText("");
                            setModalFileName(null);
                            setModalFileSizeLabel(null);
                            setModalFileUrl(null);
                            setModalSubject(subj);
                            setModalCustomSubject(false);
                            setLaunchModal("free");
                          }}
                          className="rounded-lg border bg-background px-3 py-1.5 text-xs font-semibold text-foreground transition hover:border-brand hover:bg-brand-light hover:text-brand"
                        >
                          {subj}
                        </button>
                      ))}
                    </div>

                    {goals.length > 0 && (
                      <div className="mt-5 space-y-2.5 border-t border-border/70 pt-4">
                        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                          Active Exam &amp; Study Targets
                        </p>
                        {goals.slice(0, 3).map((goal) => (
                          <Link
                            key={goal.id}
                            href="/learning"
                            className="block rounded-lg border bg-background p-3 transition hover:border-brand/50"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-xs font-bold">{goal.title}</span>
                              <span className="text-xs font-extrabold text-brand">
                                {Math.round(goal.progress)}%
                              </span>
                            </div>
                            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                              <div
                                className="h-full rounded-full bg-brand"
                                style={{ width: `${Math.min(100, Math.round(goal.progress))}%` }}
                              />
                            </div>
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* RIGHT COLUMN (5 cols — EXACT SAME HEIGHT AS LEFT COLUMN, INTERNAL SCROLL ONLY) */}
                <div className="min-h-[340px] lg:relative lg:col-span-5">
                  <div className="flex h-full flex-col rounded-xl border bg-card p-5 lg:absolute lg:inset-0">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h2 className="flex items-center gap-2 font-heading text-sm font-extrabold">
                          <History className="h-4 w-4 text-brand" />
                          Recent Study Sessions ({sessions.length})
                        </h2>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          Click any session to continue right where you stopped.
                        </p>
                      </div>
                    </div>

                    {/* Compact Filter Pills */}
                    <div className="mt-3 flex flex-wrap gap-1 rounded-xl border bg-background p-1 text-xs font-bold">
                      {(
                        [
                          { id: "all", label: "All" },
                          { id: "free_topic", label: "Open" },
                          { id: "upload_note", label: "Notes" },
                          { id: "voice", label: "Voice" },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setSessionFilter(tab.id)}
                          className={`flex-1 rounded-lg px-2 py-1 text-center transition ${
                            sessionFilter === tab.id
                              ? "bg-brand text-white"
                              : "text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    {/* Scrollable Recent Sessions List (Strictly contained inside card height) */}
                    <div className="mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
                      {loadingHome ? (
                        <div className="space-y-2">
                          {[1, 2, 3, 4].map((i) => (
                            <div key={i} className="h-16 animate-pulse rounded-xl bg-muted/60" />
                          ))}
                        </div>
                      ) : filteredSessions.length === 0 ? (
                        <div className="flex h-full min-h-[180px] flex-col items-center justify-center rounded-xl border border-dashed bg-background p-6 text-center">
                          <History className="h-7 w-7 text-muted-foreground" />
                          <p className="mt-2 text-xs font-bold">No sessions yet</p>
                          <p className="mt-1 max-w-xs text-xs text-muted-foreground">
                            Click <strong>Start New Session</strong> above — every session
                            automatically saves here so you can pick up anytime.
                          </p>
                        </div>
                      ) : (
                        filteredSessions.map((sess) => {
                          const badge = modeBadge(sess.mode);
                          return (
                            <div
                              key={sess.id}
                              className="group flex items-start justify-between gap-2.5 rounded-xl border bg-background p-3 transition hover:border-brand/60"
                            >
                              <button
                                type="button"
                                onClick={() => void handleResumeSession(sess)}
                                className="min-w-0 flex-1 text-left"
                              >
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="truncate text-xs font-extrabold group-hover:text-brand">
                                    {sess.topic || sess.subject}
                                  </span>
                                  <span
                                    className={`rounded-md px-1.5 py-0.5 text-xs font-bold ${badge.cls}`}
                                  >
                                    {badge.label}
                                  </span>
                                </div>
                                <p className="mt-0.5 text-xs font-semibold text-muted-foreground">
                                  {sess.subject} · {formatRelativeTime(sess.updatedAtMs)}
                                </p>
                                {sess.lastMessagePreview && (
                                  <p className="mt-1 line-clamp-1 text-xs text-muted-foreground/80">
                                    {sess.lastMessagePreview}
                                  </p>
                                )}
                              </button>

                              <div className="flex shrink-0 flex-col items-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void handleResumeSession(sess)}
                                  className="rounded-lg bg-brand/10 px-2.5 py-1 text-xs font-bold text-brand hover:bg-brand hover:text-white"
                                >
                                  Resume
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteSession(sess.id)}
                                  className="rounded-md p-1 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-500"
                                  title="Delete session"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </>
      )}

      {/* ==================== DIALOG 1: STUDY MODE SELECTION DIALOG ==================== */}
      {modePickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-4">
          <div className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl">
            <div className="flex shrink-0 items-center justify-between border-b px-4 py-3.5 sm:px-5 sm:py-4">
              <div className="flex items-center gap-3">
                <img
                  src="/images/landing/tool-01-ai-tutor.webp"
                  alt="Akeko AI Tutor"
                  className="h-10 w-10 rounded-xl border border-brand/30 bg-brand-light/50 object-contain p-0.5"
                />
                <div>
                  <h3 className="font-heading text-base font-extrabold">
                    Choose How You Want to Study
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Every mode adapts automatically to <strong>{studentLevelLabel}</strong>.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModePickerOpen(false)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"
                aria-label="Close study mode selector"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid gap-3 overflow-y-auto p-4 sm:grid-cols-2 sm:p-5">
              <button
                type="button"
                onClick={() => {
                  setModePickerOpen(false);
                  setSelectedSyllabusId(null);
                  setView("syllabus");
                }}
                className="group flex flex-col justify-between rounded-2xl border bg-background p-4 text-left transition hover:border-emerald-500 hover:shadow-md"
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-500">
                    <Compass className="h-5 w-5" />
                  </div>
                  <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-emerald-500" />
                </div>
                <div className="mt-3">
                  <h4 className="font-heading text-sm font-extrabold">From Syllabus</h4>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Follow Official, School, or Parent syllabuses, generate a tailored roadmap with
                    AI, or upload/type your scheme.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleOpenLauncher("free")}
                className="group flex flex-col justify-between rounded-2xl border bg-background p-4 text-left transition hover:border-brand hover:shadow-md"
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand/15 text-brand">
                    <MessageSquare className="h-5 w-5" />
                  </div>
                  <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-brand" />
                </div>
                <div className="mt-3">
                  <h4 className="font-heading text-sm font-extrabold">Open Tutor</h4>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Enter any subject &amp; topic — AI creates a level-tailored Study Outline first
                    and teaches step-by-step.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleOpenLauncher("note")}
                className="group flex flex-col justify-between rounded-2xl border bg-background p-4 text-left transition hover:border-cyan-500 hover:shadow-md"
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-500">
                    <FileUp className="h-5 w-5" />
                  </div>
                  <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-cyan-500" />
                </div>
                <div className="mt-3">
                  <h4 className="font-heading text-sm font-extrabold">Upload Note</h4>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Upload PDF, DOCX, photo, or paste notes — AI summarizes it &amp; builds an
                    interactive Study Outline.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleOpenLauncher("voice")}
                className="group flex flex-col justify-between rounded-2xl border bg-background p-4 text-left transition hover:border-violet-500 hover:shadow-md"
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/15 text-violet-500">
                    <Mic className="h-5 w-5" />
                  </div>
                  <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-violet-500" />
                </div>
                <div className="mt-3">
                  <h4 className="font-heading text-sm font-extrabold">Voice Mode</h4>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Select your course &amp; topic and speak live with your AI Tutor — transcript
                    saved for later review.
                  </p>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== DIALOG 2: MODE LAUNCHER (FREE / NOTE / VOICE) ==================== */}
      {launchModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-4">
          <div className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl">
            <div className="flex shrink-0 items-center justify-between border-b px-4 py-3 sm:px-5 sm:py-3.5">
              <div>
                <h3 className="font-heading text-sm font-extrabold">
                  {launchModal === "free"
                    ? "Start Open Tutor Session"
                    : launchModal === "note"
                      ? "Start Upload Note Session"
                      : "Start Voice Tutor Session"}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {launchModal === "free"
                    ? `AI will first create a tailored Study Outline for ${studentLevelLabel}.`
                    : launchModal === "note"
                      ? "AI will summarize your note and build a clickable Study Outline from it."
                      : `Choose your course & topic so Voice Tutor teaches at ${studentLevelLabel}.`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLaunchModal(null)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"
                aria-label="Close session launcher"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={
                launchModal === "voice" ? handleLaunchVoiceSession : handleLaunchFreeOrNote
              }
              className="space-y-4 overflow-y-auto p-4 sm:p-5"
            >
              {launchError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {launchError}
                </div>
              )}

              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold">
                    {isHigherEd ? "Course / Subject *" : "Subject *"}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      if (modalCustomSubject) {
                        setModalCustomSubject(false);
                        setModalSubject(studentSpecifiedSubjects[0] || subjectSuggestions[0] || "Physics");
                      } else {
                        setModalCustomSubject(true);
                        setModalSubject("");
                      }
                    }}
                    className="text-xs font-bold text-brand hover:underline"
                  >
                    {modalCustomSubject ? "Choose from my subjects" : "+ Type a new subject"}
                  </button>
                </div>

                {!modalCustomSubject ? (
                  <select
                    value={modalSubject}
                    onChange={(e) => {
                      if (e.target.value === "__CUSTOM__") {
                        setModalCustomSubject(true);
                        setModalSubject("");
                      } else {
                        setModalSubject(e.target.value);
                      }
                    }}
                    className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs font-semibold focus:outline-none focus:border-brand"
                  >
                    {studentSpecifiedSubjects.length > 0 && (
                      <optgroup label={`Your ${studentLevelLabel} Subjects`}>
                        {studentSpecifiedSubjects.map((s) => (
                          <option key={`stu_${s}`} value={s}>
                            {s}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    <optgroup label="Other Subjects">
                      {DEFAULT_SUBJECTS.filter(
                        (d) =>
                          !studentSpecifiedSubjects.some(
                            (s) => s.toLowerCase() === d.toLowerCase()
                          )
                      ).map((s) => (
                        <option key={`def_${s}`} value={s}>
                          {s}
                        </option>
                      ))}
                    </optgroup>
                    <option value="__CUSTOM__">+ Type a custom subject / course...</option>
                  </select>
                ) : (
                  <input
                    value={modalSubject}
                    onChange={(e) => setModalSubject(e.target.value)}
                    autoFocus
                    placeholder={
                      isHigherEd
                        ? "Type your course/subject (e.g. CSC 201 Data Structures)"
                        : "Type your new subject (e.g. Data Processing, Further Maths)"
                    }
                    className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                  />
                )}

                {studentSpecifiedSubjects.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {studentSpecifiedSubjects.slice(0, 6).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => {
                          setModalCustomSubject(false);
                          setModalSubject(s);
                        }}
                        className={`rounded-lg border px-2 py-0.5 text-xs font-bold transition ${
                          !modalCustomSubject && modalSubject === s
                            ? "border-brand bg-brand/15 text-brand"
                            : "bg-background text-muted-foreground hover:border-brand/50 hover:text-foreground"
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="text-xs font-bold">
                  {launchModal === "note" ? "Note Title / Focus (optional)" : "Topic to Study *"}
                </label>
                <input
                  value={modalTopic}
                  onChange={(e) => setModalTopic(e.target.value)}
                  placeholder={
                    launchModal === "note"
                      ? "e.g. Week 4 Electrolysis Lecture Notes"
                      : "e.g. Projectile Motion, Electrolysis, Quadratic Equations"
                  }
                  className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                />
              </div>

              {launchModal === "note" && (
                <div className="space-y-3">
                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label className="text-xs font-bold">Upload Study Document *</label>
                      <span className="rounded-md bg-brand-light px-2 py-0.5 text-xs font-extrabold text-brand">
                        Max size: 5 MB
                      </span>
                    </div>

                    <input
                      ref={noteFileRef}
                      type="file"
                      accept=".pdf,.docx,.txt,.md,image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleUploadNoteFile(f);
                      }}
                    />

                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => !extractingFile && noteFileRef.current?.click()}
                      onKeyDown={(e) => {
                        if ((e.key === "Enter" || e.key === " ") && !extractingFile) {
                          e.preventDefault();
                          noteFileRef.current?.click();
                        }
                      }}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        const f = e.dataTransfer.files?.[0];
                        if (f && !extractingFile) void handleUploadNoteFile(f);
                      }}
                      className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-4 text-center transition ${
                        extractingFile
                          ? "border-brand/50 bg-brand/5"
                          : modalFileName
                            ? "border-emerald-500/50 bg-emerald-500/10"
                            : "border-brand/40 bg-brand/5 hover:border-brand hover:bg-brand/10"
                      }`}
                    >
                      {extractingFile ? (
                        <>
                          <Loader2 className="h-6 w-6 animate-spin text-brand" />
                          <p className="mt-2 text-xs font-extrabold">
                            Extracting text from {modalFileName}...
                          </p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            Reading document contents so Akeko AI can summarize it cleanly
                          </p>
                        </>
                      ) : modalFileName ? (
                        <>
                          <CheckCircle2 className="h-6 w-6 text-emerald-500" />
                          <p className="mt-1.5 text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
                            {modalFileName} {modalFileSizeLabel ? `(${modalFileSizeLabel})` : ""}
                          </p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            Extracted {modalNoteText.length.toLocaleString()} characters · Click to
                            upload a different file
                          </p>
                        </>
                      ) : (
                        <>
                          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand/15 text-brand">
                            <UploadCloud className="h-5 w-5" />
                          </div>
                          <span className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-1.5 text-xs font-extrabold text-white shadow-sm">
                            <FileUp className="h-3.5 w-3.5" /> Choose File to Upload
                          </span>
                          <p className="mt-1.5 text-xs text-muted-foreground">
                            Supports <strong>PDF, DOCX, TXT, MD</strong> or clear note{" "}
                            <strong>Photos</strong> (Maximum <strong>5 MB</strong>)
                          </p>
                        </>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-bold">
                      Extracted / Pasted Study Notes *
                    </label>
                    <textarea
                      rows={4}
                      value={modalNoteText}
                      onChange={(e) => setModalNoteText(e.target.value)}
                      placeholder="Upload a file above or paste your lecture notes directly here..."
                      className="mt-1 w-full rounded-xl border bg-background p-3 text-xs focus:outline-none focus:border-brand"
                    />
                  </div>
                </div>
              )}

              {launchModal !== "voice" && visualPricing.enabled && (
                <DiagramModeSelector
                  value={modalDiagramMode}
                  onChange={setModalDiagramMode}
                  creditCost={visualPricing.creditCost}
                  proDailyLimit={visualPricing.proDailyLimit}
                  userCredits={Number(profile?.ai_credits ?? 0)}
                  isUnlimitedUser={Boolean(profile?.is_unlimited)}
                />
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setLaunchModal(null)}
                  className="rounded-xl border px-4 py-2 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={launching || extractingFile}
                  className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  {launching && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {launching
                    ? launchModal === "note"
                      ? "Summarizing & Building Outline..."
                      : launchModal === "free"
                        ? "Creating Study Outline..."
                        : "Starting Voice..."
                    : launchModal === "voice"
                      ? "Launch Voice Tutor"
                      : "Build Outline & Start"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* LIVE VOICE TUTOR MODAL */}
      <VoiceTutorModal
        open={voiceModalOpen}
        onClose={() => {
          setVoiceModalOpen(false);
          void refreshHomeData();
        }}
        uid={firebaseUser?.uid}
        sessionId={voiceSessionId}
        subject={voiceSubject}
        topic={voiceTopic || voiceSubject}
        level={profile?.educationLevel || "SS2"}
        language={language}
      />
    </div>
  );
}

export default function AiTutorStudioPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl rounded-2xl border bg-card p-8 text-sm text-muted-foreground">
          Loading AI Tutor...
        </div>
      }
    >
      <AiTutorCommandCenterInner />
    </Suspense>
  );
}
