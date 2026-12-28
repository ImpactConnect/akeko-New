"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Award,
  BarChart3,
  BellRing,
  BookMarked,
  BookOpen,
  Bot,
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock,
  Compass,
  FileText,
  FileUp,
  Flame,
  GraduationCap,
  History,
  Layers,
  Loader2,
  Lock,
  Play,
  Plus,
  Printer,
  RotateCcw,
  ShieldCheck,
  Zap,
  Swords,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  Trophy,
  UploadCloud,
  Users,
  WifiOff,
  X,
} from "lucide-react";
import type { AkekoUser } from "@/types/models";
import { AiFeatureHero } from "@/components/ui/ai-feature-hero";
import { MathMarkdown } from "@/components/ui/math-markdown";
import { getExamTrackProfile, projectExamStanding } from "@/config/experience-tracks";
import { AdaptiveDiagnosticModal } from "@/components/exam/adaptive-diagnostic-modal";
import { CreatePeerChallengeModal } from "@/components/exam/create-peer-challenge-modal";
import {
  MAX_STUDY_DOC_BYTES,
  resolveStudentFirstName,
  uploadAndExtractStudyDocument,
} from "@/services/tutor-web-service";
import {
  callGenerateCustomExam,
  fetchExamSessionDetail,
  fetchSubjectExamMetadata,
  type ExamConfigMap,
  type ExamSessionHistoryItem,
  type MistakeVaultItem,
  type OfflineExamPack,
  type PeerChallengeItem,
  type PersistedTheoryEvaluation,
  type ScheduledExamItem,
  type ScopedExamBank,
  type StudentWeaknessItem,
  type SubjectExamMetadata,
} from "@/services/exam-web-service";
import type { StudentSyllabusInstance } from "@/services/syllabus-tutor-web-service";
import type { ChallengeRules, ExamQuestionItem } from "@/stores/use-exam-session-store";

const ORDERED_EXAMS = ["JAMB", "WAEC", "NECO"];
const QUESTION_COUNTS = [10, 20, 40, 60];
const CUSTOM_COUNTS = [5, 10, 15, 20, 30];
const DURATION_OPTIONS = [10, 15, 30, 45, 60, 90, 120];

function recommendCbtDurationMinutes(
  examBoard: string,
  qType: "all" | "MCQ" | "Theory",
  count: number
): number {
  const safeCount = Math.max(1, count);
  if (qType === "Theory") {
    return Math.min(120, Math.max(15, Math.round((safeCount * 10) / 5) * 5));
  }
  const secPerQ = examBoard.toUpperCase() === "JAMB" ? 42 : 60;
  const rawMin = Math.ceil((safeCount * secPerQ) / 60);
  return Math.min(120, Math.max(10, Math.round(rawMin / 5) * 5));
}

export interface StartStandardExamPayload {
  examType: string;
  subject: string;
  year: string;
  questionTypeFilter: "all" | "MCQ" | "Theory";
  questionCount: number;
  mode: "practice" | "cbt";
  durationMinutes: number;
  allowAiTools: boolean;
  /** Optional when student selects a School or Parent uploaded Exam Bank */
  scopedBank?: ScopedExamBank;
}

export interface StartCustomExamPayload {
  examLabel: string;
  subject: string;
  mode: "practice" | "cbt";
  durationMinutes: number;
  allowAiTools: boolean;
  questions: ExamQuestionItem[];
  scheduledExamId?: string | null;
  challengeCode?: string | null;
  challengeRules?: ChallengeRules | null;
}

interface ExamPrepHubProps {
  uid: string;
  firebaseDisplayName?: string | null;
  profile?: AkekoUser | null;
  examConfig: ExamConfigMap;
  configLoading: boolean;
  history: ExamSessionHistoryItem[];
  strengths: StudentWeaknessItem[];
  weaknesses: StudentWeaknessItem[];
  scopedBanks: ScopedExamBank[];
  scheduledExams: ScheduledExamItem[];
  invitedChallenges: PeerChallengeItem[];
  syllabuses: StudentSyllabusInstance[];
  mistakeVault: MistakeVaultItem[];
  offlinePacks: OfflineExamPack[];
  loadingHub: boolean;
  hasActiveSession: boolean;
  activeSessionSummary?: string;
  startingExam: boolean;
  startError: string | null;
  onResumeActiveSession: () => void;
  onDiscardActiveSession: () => void;
  onStartStandardExam: (payload: StartStandardExamPayload) => void;
  onStartCustomExam: (payload: StartCustomExamPayload) => void;
  onStartScheduledExam: (exam: ScheduledExamItem) => void;
  onOpenMarathon: () => void;
  onDeleteOfflinePack: (id: string) => void;
  onJoinPeerChallenge: (code: string) => Promise<void> | void;
}

function formatRelativeTime(ms: number): string {
  if (!ms) return "Recent";
  const mins = Math.floor((Date.now() - ms) / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  return new Date(ms).toLocaleDateString("en-NG", { month: "short", day: "numeric" });
}

function formatWindowDate(ms: number): string {
  if (!ms) return "—";
  return new Date(ms).toLocaleDateString("en-NG", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function bankBoardKey(bank: ScopedExamBank): string {
  if (bank.scope === "institution") {
    const catLabel =
      bank.category === "past"
        ? "Past Questions"
        : bank.category === "practice"
          ? "Practice"
          : "Mock";
    return `SCHOOL::${bank.sourceName} (${catLabel})`;
  }
  return `PARENT::${bank.sourceName} (Family Bank)`;
}

export function ExamPrepHub({
  uid,
  firebaseDisplayName,
  profile,
  examConfig,
  configLoading,
  history,
  strengths,
  weaknesses,
  scopedBanks,
  scheduledExams,
  invitedChallenges,
  syllabuses,
  mistakeVault,
  offlinePacks,
  loadingHub,
  hasActiveSession,
  activeSessionSummary,
  startingExam,
  startError,
  onResumeActiveSession,
  onDiscardActiveSession,
  onStartStandardExam,
  onStartCustomExam,
  onStartScheduledExam,
  onOpenMarathon,
  onDeleteOfflinePack,
  onJoinPeerChallenge,
}: ExamPrepHubProps) {
  const firstName = resolveStudentFirstName(profile, firebaseDisplayName);
  const examTrack = useMemo(() => getExamTrackProfile(profile), [profile]);
  const isHigherEd = examTrack.segment === "higher_ed";

  const [diagnosticOpen, setDiagnosticOpen] = useState(false);
  const [createChallengeOpen, setCreateChallengeOpen] = useState(false);
  const [vaultTab, setVaultTab] = useState<"unresolved" | "conquered">("unresolved");
  const [peerCodeInput, setPeerCodeInput] = useState("");
  const [joiningChallenge, setJoiningChallenge] = useState(false);

  const unresolvedMistakes = useMemo(
    () => mistakeVault.filter((m) => m.status !== "conquered"),
    [mistakeVault]
  );
  const conqueredMistakes = useMemo(
    () => mistakeVault.filter((m) => m.status === "conquered"),
    [mistakeVault]
  );

  const studentLevelLabel = useMemo(() => {
    if (!profile) return "High School / University";
    if (profile.educationLevel === "Secondary") {
      return `${profile.currentClass || "SS3"}${
        profile.academicStream ? ` (${profile.academicStream})` : ""
      }`;
    }
    if (profile.educationLevel === "Undergraduate") {
      return `${profile.currentLevel || "Undergraduate"} · ${
        profile.discipline || "University"
      }`;
    }
    return `Graduate · ${profile.discipline || "Professional"}`;
  }, [profile]);

  // National exam boards strictly segmented by Education Stage (JSS vs SS vs Higher Ed)
  const nationalExamOptions = useMemo(() => {
    const allowedUpper = examTrack.allowedNationalBoards.map((b) => b.toUpperCase());
    return Object.keys(examConfig)
      .filter((board) => {
        const up = board.toUpperCase();
        return allowedUpper.some((allow) => up === allow || up.includes(allow) || allow.includes(up));
      })
      .sort((a, b) => {
        const ia = ORDERED_EXAMS.indexOf(a.toUpperCase());
        const ib = ORDERED_EXAMS.indexOf(b.toUpperCase());
        if (ia !== -1 && ib !== -1) return ia - ib;
        if (ia !== -1) return -1;
        if (ib !== -1) return 1;
        return a.localeCompare(b);
      });
  }, [examConfig, examTrack.allowedNationalBoards]);

  // Scoped exam boards grouped by School / Parent bank key
  const scopedBoardsMap = useMemo(() => {
    const map = new Map<string, ScopedExamBank[]>();
    scopedBanks.forEach((b) => {
      const k = bankBoardKey(b);
      const list = map.get(k) || [];
      list.push(b);
      map.set(k, list);
    });
    return map;
  }, [scopedBanks]);

  const scopedBoardKeys = useMemo(
    () => Array.from(scopedBoardsMap.keys()),
    [scopedBoardsMap]
  );

  // Metrics computed strictly from real completed history
  const avgReadiness = useMemo(() => {
    if (history.length === 0) return null;
    const sum = history.reduce((acc, s) => acc + s.scorePercent, 0);
    return Math.round(sum / history.length);
  }, [history]);

  const totalQuestionsAnswered = useMemo(
    () => history.reduce((acc, s) => acc + s.total, 0),
    [history]
  );

  const recentAvg = useMemo(() => {
    if (history.length === 0) return null;
    const recent = history.slice(0, 3);
    return Math.round(recent.reduce((acc, s) => acc + s.scorePercent, 0) / recent.length);
  }, [history]);

  const scoreDelta = useMemo(() => {
    if (history.length < 4 || recentAvg === null) return null;
    const earlier = history.slice(3, 8);
    if (earlier.length === 0) return null;
    const earlierAvg = Math.round(
      earlier.reduce((acc, s) => acc + s.scorePercent, 0) / earlier.length
    );
    return recentAvg - earlierAvg;
  }, [history, recentAvg]);

  const bestScore = useMemo(() => {
    if (history.length === 0) return null;
    return Math.max(...history.map((h) => h.scorePercent));
  }, [history]);

  const totalTopicsTracked = strengths.length + weaknesses.length;
  const masteryRate =
    totalTopicsTracked > 0 ? Math.round((strengths.length / totalTopicsTracked) * 100) : null;

  const activeReadiness = recentAvg ?? avgReadiness;

  const projectedStanding = useMemo(
    () => projectExamStanding(examTrack.segment, activeReadiness),
    [examTrack.segment, activeReadiness]
  );

  const handleRetakeMistakeVault = (items: MistakeVaultItem[]) => {
    if (items.length === 0) return;
    const qs: ExamQuestionItem[] = items.slice(0, 20).map((m, idx) => ({
      id: `vault_${m.id}_${idx}`,
      question: m.question,
      options: m.options.length > 0 ? m.options : ["A. Review concept", "B. Try again"],
      correctAnswer: m.correctAnswer,
      explanation: m.explanation,
      topic: m.topic,
      type: m.options.length > 0 ? "mcq" : "theory",
      subject: m.subject,
    }));
    onStartCustomExam({
      examLabel: "Mistake Vault Retake",
      subject: items[0].subject,
      mode: "practice",
      durationMinutes: 25,
      allowAiTools: true,
      questions: qs,
    });
  };

  const handleLaunchOfflinePack = (pack: OfflineExamPack) => {
    onStartCustomExam({
      examLabel: `${pack.examType} (Offline)`,
      subject: pack.subject,
      mode: "practice",
      durationMinutes: 30,
      allowAiTools: false,
      questions: pack.questions,
    });
  };

  const handleJoinChallengeSubmit = async () => {
    const clean = peerCodeInput.trim().toUpperCase();
    if (!clean || joiningChallenge) return;
    setJoiningChallenge(true);
    try {
      await onJoinPeerChallenge(clean);
      setPeerCodeInput("");
    } finally {
      setJoiningChallenge(false);
    }
  };

  const subjectReadiness = useMemo(() => {
    const map = new Map<
      string,
      { subject: string; totalPct: number; count: number; lastExam: string }
    >();
    history.forEach((h) => {
      const key = h.subject.trim();
      const prev = map.get(key) || { subject: key, totalPct: 0, count: 0, lastExam: h.examType };
      prev.totalPct += h.scorePercent;
      prev.count += 1;
      map.set(key, prev);
    });
    return Array.from(map.values())
      .map((s) => ({
        subject: s.subject,
        avgPercent: Math.round(s.totalPct / s.count),
        attempts: s.count,
        lastExam: s.lastExam,
      }))
      .sort((a, b) => a.avgPercent - b.avgPercent);
  }, [history]);

  const topWeakness = weaknesses[0] || null;
  const nowMs = Date.now();

  // Active / upcoming scheduled exams sorted with urgent open ones first
  const visibleScheduledExams = useMemo(() => {
    return [...scheduledExams].sort((a, b) => {
      const aDone = Boolean(a.submissions[uid]);
      const bDone = Boolean(b.submissions[uid]);
      if (aDone !== bDone) return aDone ? 1 : -1;
      return a.availableUntilMs - b.availableUntilMs;
    });
  }, [scheduledExams, uid]);

  // ==================== MODAL 1: PAST QUESTIONS & SCOPED BANK SETUP ====================
  // Strict order: 1. Exam Board -> 2. Subject -> 3. Year / Term
  const [modePickerOpen, setModePickerOpen] = useState(false);
  const [standardOpen, setStandardOpen] = useState(false);
  const [selExam, setSelExam] = useState("JAMB");
  const [selSubject, setSelSubject] = useState("");
  const [selYear, setSelYear] = useState("all");
  const [selBankId, setSelBankId] = useState<string>("");
  const [selQType, setSelQType] = useState<"all" | "MCQ" | "Theory">("MCQ");
  const [selCount, setSelCount] = useState(20);
  const [selMode, setSelMode] = useState<"practice" | "cbt">("practice");
  const [selAllowAi, setSelAllowAi] = useState(true);
  const [selDuration, setSelDuration] = useState(30);
  const [availableYears, setAvailableYears] = useState<string[]>([]);
  const [subjectMeta, setSubjectMeta] = useState<SubjectExamMetadata | null>(null);
  const [loadingYears, setLoadingYears] = useState(false);
  const [historyScriptModal, setHistoryScriptModal] = useState<{
    loading: boolean;
    title: string;
    subject: string;
    scorePercent: number;
    evaluation: PersistedTheoryEvaluation | null;
  } | null>(null);

  const isScopedBoard = selExam.startsWith("SCHOOL::") || selExam.startsWith("PARENT::");
  const activeScopedBoardBanks = useMemo(
    () => (isScopedBoard ? scopedBoardsMap.get(selExam) || [] : []),
    [isScopedBoard, scopedBoardsMap, selExam]
  );

  const rawSubjects = useMemo(() => {
    if (isScopedBoard) {
      return Array.from(new Set(activeScopedBoardBanks.map((b) => b.subject))).sort();
    }
    return examConfig[selExam] || [];
  }, [isScopedBoard, activeScopedBoardBanks, examConfig, selExam]);

  const mineLower = useMemo(
    () => (profile?.currentSubjects || []).map((s) => s.toLowerCase()),
    [profile?.currentSubjects]
  );
  const myMatchedSubjects = useMemo(
    () =>
      rawSubjects
        .filter((s) =>
          mineLower.some((m) => s.toLowerCase().includes(m) || m.includes(s.toLowerCase()))
        )
        .sort(),
    [rawSubjects, mineLower]
  );
  const otherSubjects = useMemo(
    () => rawSubjects.filter((s) => !myMatchedSubjects.includes(s)).sort(),
    [rawSubjects, myMatchedSubjects]
  );

  // Scoped papers matching selected board + subject
  const matchingScopedPapers = useMemo(
    () =>
      isScopedBoard
        ? activeScopedBoardBanks.filter(
            (b) => b.subject.toLowerCase() === selSubject.toLowerCase()
          )
        : [],
    [isScopedBoard, activeScopedBoardBanks, selSubject]
  );

  useEffect(() => {
    const validNational = nationalExamOptions.includes(selExam);
    const validScoped = scopedBoardKeys.includes(selExam);
    if (validNational || validScoped) return;
    if (nationalExamOptions.length > 0) {
      const pref = profile?.targetExams?.find((ex) => nationalExamOptions.includes(ex));
      setSelExam(pref || nationalExamOptions[0]);
    } else if (scopedBoardKeys.length > 0) {
      setSelExam(scopedBoardKeys[0]);
    }
  }, [nationalExamOptions, scopedBoardKeys, selExam, profile?.targetExams]);

  // Subject automatically resets when Exam Board changes
  useEffect(() => {
    const all = [...myMatchedSubjects, ...otherSubjects];
    if (all.length > 0 && !all.includes(selSubject)) {
      setSelSubject(all[0]);
      setSelYear("all");
      setSelBankId("");
    }
  }, [myMatchedSubjects, otherSubjects, selSubject]);

  // Year/Term strictly depends on selected (Exam Board, Subject)
  useEffect(() => {
    if (!standardOpen || !selExam || !selSubject) return;
    if (isScopedBoard) {
      setAvailableYears([]);
      setSubjectMeta(null);
      setLoadingYears(false);
      if (matchingScopedPapers.length > 0) {
        setSelBankId((prev) =>
          matchingScopedPapers.some((p) => p.id === prev) ? prev : matchingScopedPapers[0].id
        );
      } else {
        setSelBankId("");
      }
      return;
    }

    let active = true;
    setLoadingYears(true);
    setAvailableYears([]);
    setSubjectMeta(null);
    setSelYear("all");
    fetchSubjectExamMetadata(selExam, selSubject)
      .then((meta) => {
        if (!active) return;
        setSubjectMeta(meta);
        setAvailableYears(meta.years);
        if (meta.theoryCount === 0 && meta.mcqCount > 0) {
          setSelQType((prev) => (prev === "Theory" ? "MCQ" : prev));
        }
      })
      .finally(() => {
        if (active) setLoadingYears(false);
      });
    return () => {
      active = false;
    };
  }, [standardOpen, selExam, selSubject, isScopedBoard, matchingScopedPapers]);

  const effectiveYears = useMemo(() => {
    if (selQType === "Theory" && subjectMeta && subjectMeta.theoryYears.length > 0) {
      return subjectMeta.theoryYears;
    }
    return availableYears;
  }, [selQType, subjectMeta, availableYears]);

  const handleOpenSavedScript = async (att: ExamSessionHistoryItem) => {
    setHistoryScriptModal({
      loading: true,
      title: `${att.examType} · ${att.subject}`,
      subject: att.subject,
      scorePercent: att.scorePercent,
      evaluation: null,
    });
    try {
      const detail = await fetchExamSessionDetail(att.id);
      setHistoryScriptModal({
        loading: false,
        title: `${att.examType} · ${att.subject}`,
        subject: att.subject,
        scorePercent: detail?.scorePercent ?? att.scorePercent,
        evaluation: detail?.theoryEvaluation || null,
      });
    } catch {
      setHistoryScriptModal({
        loading: false,
        title: `${att.examType} · ${att.subject}`,
        subject: att.subject,
        scorePercent: att.scorePercent,
        evaluation: null,
      });
    }
  };

  // ==================== MODAL 2: SYLLABUS KNOWLEDGE TEST ====================
  const [syllabusModalOpen, setSyllabusModalOpen] = useState(false);
  const [sylSelectedId, setSylSelectedId] = useState<string>("");
  const [sylScope, setSylScope] = useState<"covered" | "full" | "pick">("covered");
  const [sylPickedTopicIds, setSylPickedTopicIds] = useState<string[]>([]);
  const [sylQType, setSylQType] = useState<"MCQ" | "Theory" | "all">("MCQ");
  const [sylCount, setSylCount] = useState(15);
  const [sylMode, setSylMode] = useState<"practice" | "cbt">("practice");
  const [sylAllowAi, setSylAllowAi] = useState(true);
  const [sylDuration, setSylDuration] = useState(25);
  const [buildingSylExam, setBuildingSylExam] = useState(false);
  const [sylError, setSylError] = useState<string | null>(null);

  const selectedSyllabus = useMemo(
    () => syllabuses.find((s) => s.id === sylSelectedId) || syllabuses[0] || null,
    [syllabuses, sylSelectedId]
  );

  const syllabusAllTopics = useMemo(() => {
    if (!selectedSyllabus) return [];
    return selectedSyllabus.modules.flatMap((m) =>
      m.topics.map((t) => ({ ...t, moduleTitle: m.title }))
    );
  }, [selectedSyllabus]);

  const syllabusCoveredTopics = useMemo(
    () =>
      syllabusAllTopics.filter(
        (t) =>
          t.completed ||
          t.status === "mastered" ||
          t.status === "in_progress" ||
          t.status === "needs_review"
      ),
    [syllabusAllTopics]
  );

  const openSyllabusTestModal = () => {
    setSylError(null);
    const first = syllabuses[0] || null;
    setSylSelectedId(first?.id || "");
    setSylScope("covered");
    setSylPickedTopicIds(
      first
        ? first.modules
            .flatMap((m) => m.topics)
            .slice(0, 5)
            .map((t) => t.id)
        : []
    );
    setSylQType("MCQ");
    setSylCount(15);
    setSylMode("practice");
    setSylAllowAi(true);
    setSylDuration(25);
    setSyllabusModalOpen(true);
  };

  const handleLaunchSyllabusExam = async () => {
    if (!selectedSyllabus || buildingSylExam) return;
    setSylError(null);

    const chosenNodes =
      sylScope === "covered"
        ? syllabusCoveredTopics.length > 0
          ? syllabusCoveredTopics
          : syllabusAllTopics.slice(0, 8)
        : sylScope === "pick"
          ? syllabusAllTopics.filter((t) => sylPickedTopicIds.includes(t.id))
          : syllabusAllTopics;

    if (chosenNodes.length === 0) {
      setSylError("Select at least one syllabus topic to test.");
      return;
    }

    setBuildingSylExam(true);
    try {
      const topics = chosenNodes.slice(0, 12).map((t) => t.title);
      const objectives = chosenNodes
        .flatMap((t) => t.objectives || [])
        .filter(Boolean)
        .slice(0, 18);

      const res = await callGenerateCustomExam({
        drillKind: "syllabus",
        subject: selectedSyllabus.subject,
        level: selectedSyllabus.level || studentLevelLabel,
        examLabel: `${selectedSyllabus.subject} Syllabus Test`,
        topics,
        syllabusObjectives: objectives,
        questionType: sylQType,
        count: sylCount,
      });

      setSyllabusModalOpen(false);
      onStartCustomExam({
        examLabel: `${selectedSyllabus.subject} Syllabus (${
          sylScope === "covered"
            ? "Covered Topics"
            : sylScope === "full"
              ? "Full Syllabus"
              : `${chosenNodes.length} Topics`
        })`,
        subject: res.subject,
        mode: sylMode,
        durationMinutes: sylMode === "cbt" ? sylDuration : 30,
        allowAiTools: sylAllowAi,
        questions: res.questions,
      });
    } catch (err) {
      setSylError(err instanceof Error ? err.message : "Could not generate syllabus test.");
    } finally {
      setBuildingSylExam(false);
    }
  };

  // ==================== MODAL 3: WEAKNESS DRILL & CUSTOM PRACTICE ====================
  const [aiExamModal, setAiExamModal] = useState<"weakness" | "custom" | null>(null);
  const [selectedWeakIds, setSelectedWeakIds] = useState<string[]>([]);
  const [customSubject, setCustomSubject] = useState("");
  const [customTopics, setCustomTopics] = useState("");
  const [customNoteText, setCustomNoteText] = useState("");
  const [customFileName, setCustomFileName] = useState<string | null>(null);
  const [customQType, setCustomQType] = useState<"MCQ" | "Theory" | "all">("MCQ");
  const [customCount, setCustomCount] = useState(10);
  const [customMode, setCustomMode] = useState<"practice" | "cbt">("practice");
  const [customAllowAi, setCustomAllowAi] = useState(true);
  const [customDuration, setCustomDuration] = useState(20);
  const [extractingFile, setExtractingFile] = useState(false);
  const [generatingAiExam, setGeneratingAiExam] = useState(false);
  const [aiExamError, setAiExamError] = useState<string | null>(null);
  const customFileRef = useRef<HTMLInputElement | null>(null);

  // Suggested topic chips from matching student syllabuses for customSubject
  const suggestedCustomTopics = useMemo(() => {
    const clean = customSubject.trim().toLowerCase();
    if (!clean) return [];
    const matching = syllabuses.filter(
      (s) =>
        s.subject.toLowerCase().includes(clean) || clean.includes(s.subject.toLowerCase())
    );
    return Array.from(
      new Set(matching.flatMap((s) => s.modules.flatMap((m) => m.topics.map((t) => t.title))))
    ).slice(0, 12);
  }, [customSubject, syllabuses]);

  const studentSubjectChoices = useMemo(() => {
    const raw = isHigherEd
      ? [...(profile?.currentCourses || []), ...(profile?.currentSubjects || [])]
      : profile?.currentSubjects || [];
    return Array.from(new Set(raw.map((s) => s.trim()).filter(Boolean)));
  }, [isHigherEd, profile?.currentCourses, profile?.currentSubjects]);

  const openWeaknessModal = (preselectId?: string) => {
    setAiExamError(null);
    setSelectedWeakIds(
      preselectId ? [preselectId] : weaknesses.slice(0, 4).map((w) => w.id)
    );
    setCustomCount(10);
    setCustomMode("practice");
    setCustomAllowAi(true);
    setAiExamModal("weakness");
  };

  const openCustomModal = () => {
    setAiExamError(null);
    const firstSub = studentSubjectChoices[0] || profile?.discipline || "";
    setCustomSubject(firstSub);
    setCustomTopics("");
    setCustomNoteText("");
    setCustomFileName(null);
    setCustomCount(10);
    setCustomQType("MCQ");
    setCustomMode("practice");
    setCustomAllowAi(true);
    setCustomDuration(20);
    setAiExamModal("custom");
  };

  const toggleSuggestedTopic = (topic: string) => {
    const parts = customTopics
      .split(/[,;\n]+/)
      .map((p) => p.trim())
      .filter(Boolean);
    const exists = parts.some((p) => p.toLowerCase() === topic.toLowerCase());
    if (exists) {
      setCustomTopics(parts.filter((p) => p.toLowerCase() !== topic.toLowerCase()).join(", "));
    } else {
      setCustomTopics([...parts, topic].join(", "));
    }
  };

  const handleUploadCustomExamDoc = async (file: File) => {
    setAiExamError(null);
    if (file.size > MAX_STUDY_DOC_BYTES) {
      const mb = (file.size / (1024 * 1024)).toFixed(1);
      setAiExamError(
        `File "${file.name}" is ${mb} MB. Maximum accepted document size is 5 MB.`
      );
      return;
    }
    setCustomFileName(file.name);
    setExtractingFile(true);
    try {
      const res = await uploadAndExtractStudyDocument({
        uid,
        file,
        folderPrefix: `custom_exam_${Date.now()}`,
      });
      setCustomNoteText(res.extractedText.slice(0, 12000));
    } catch (err) {
      setCustomFileName(null);
      setAiExamError(
        err instanceof Error
          ? err.message
          : "Could not read file (max 5 MB). Paste notes below."
      );
    } finally {
      setExtractingFile(false);
      if (customFileRef.current) customFileRef.current.value = "";
    }
  };

  const handleStartSmartAdaptiveExam = async () => {
    if (generatingAiExam) return;
    const primarySubject =
      weaknesses[0]?.subject ||
      syllabuses[0]?.subject ||
      studentSubjectChoices[0] ||
      profile?.discipline ||
      "Mathematics";

    // 60% Weak/Fading + 25% Unmastered Syllabus + 15% Confidence Anchors
    const fadingStrengths = strengths.filter(
      (s) => s.retentionStatus === "fading" || s.retentionStatus === "stale"
    );
    const weakPool = [...weaknesses, ...fadingStrengths]
      .slice(0, 6)
      .map((w) => `${w.subject}: ${w.topic}`);

    const sylPool: string[] = [];
    for (const s of syllabuses) {
      for (const m of s.modules || []) {
        for (const t of m.topics || []) {
          if (!t.completed && t.status !== "mastered") {
            sylPool.push(`${s.subject}: ${t.title}`);
          }
          if (sylPool.length >= 3) break;
        }
        if (sylPool.length >= 3) break;
      }
    }

    const anchorPool = strengths
      .filter((s) => s.retentionStatus === "fresh")
      .slice(0, 2)
      .map((s) => `${s.subject}: ${s.topic}`);

    const mixedTopics = Array.from(new Set([...weakPool, ...sylPool, ...anchorPool])).slice(0, 10);
    if (mixedTopics.length === 0) {
      setDiagnosticOpen(true);
      return;
    }

    setGeneratingAiExam(true);
    setAiExamError(null);
    try {
      const res = await callGenerateCustomExam({
        drillKind: "weakness",
        subject: primarySubject,
        level: studentLevelLabel,
        examLabel: "Smart Adaptive Mix (60/25/15)",
        topics: mixedTopics,
        questionType: "MCQ",
        count: 10,
      });
      onStartCustomExam({
        examLabel: res.examLabel || "Smart Adaptive Practice",
        subject: res.subject || primarySubject,
        mode: "practice",
        durationMinutes: 15,
        allowAiTools: true,
        questions: res.questions,
      });
    } catch (err) {
      setAiExamError(err instanceof Error ? err.message : "Could not launch adaptive practice.");
    } finally {
      setGeneratingAiExam(false);
    }
  };

  const handleLaunchAiExam = async () => {
    if (!aiExamModal || generatingAiExam) return;
    setAiExamError(null);

    let subject = customSubject.trim() || "General Study";
    let topics: string[] = [];
    let examLabel = isHigherEd ? "University Exam" : "Custom Practice";

    if (aiExamModal === "weakness") {
      const picked = weaknesses.filter((w) => selectedWeakIds.includes(w.id));
      if (picked.length === 0) {
        setAiExamError("Select at least one weak topic to drill.");
        return;
      }
      subject = picked[0].subject;
      topics = picked.map((w) => `${w.subject}: ${w.topic}`);
      examLabel = "Weakness Drill";
    } else {
      topics = customTopics
        .split(/[,;\n]+/)
        .map((t) => t.trim())
        .filter(Boolean);
      if (!customSubject.trim() && !customNoteText.trim()) {
        setAiExamError("Enter a subject/course or upload study notes first.");
        return;
      }
    }

    setGeneratingAiExam(true);
    try {
      const res = await callGenerateCustomExam({
        drillKind: aiExamModal,
        subject,
        level: studentLevelLabel,
        examLabel,
        topics,
        noteText: aiExamModal === "custom" ? customNoteText.trim() : undefined,
        questionType: aiExamModal === "weakness" ? "MCQ" : customQType,
        count: customCount,
      });
      setAiExamModal(null);
      onStartCustomExam({
        examLabel: res.examLabel,
        subject: res.subject,
        mode: customMode,
        durationMinutes: customMode === "cbt" ? customDuration : 30,
        allowAiTools: customAllowAi,
        questions: res.questions,
      });
    } catch (err) {
      setAiExamError(err instanceof Error ? err.message : "Could not build exam right now.");
    } finally {
      setGeneratingAiExam(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* UNIFIED AI CHIEF EXAMINER HERO (Matching Resume Studio Design) */}
      <AiFeatureHero
        avatarSrc="/images/landing/tool-02-exam-prep.webp"
        avatarAlt="Akeko+ AI Chief Examiner"
        avatarStatus="AI Chief Examiner · Ready"
        badge={`${examTrack.examinerBadge} · ${studentLevelLabel}`}
        titlePrefix="Ace Your Exams with Smart CBT Practice,"
        titleHighlight={firstName}
        description={examTrack.examinerDescription}
        extraBadge={
          scopedBanks.length > 0 ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/15 px-3 py-1 text-xs font-bold text-indigo-600 dark:text-indigo-300">
              <Building2 className="h-3.5 w-3.5" />
              {scopedBanks.length} School/Parent bank{scopedBanks.length === 1 ? "" : "s"}
            </span>
          ) : undefined
        }
        primaryAction={{
          label: "Start Exam Prep Now",
          onClick: () => setModePickerOpen(true),
          icon: Play,
        }}
        secondaryAction={{
          label: "Baseline Diagnostic",
          onClick: () => setDiagnosticOpen(true),
          icon: Target,
        }}
        highlights={[
          "Instant AI Explanations & Step-by-Step Hints",
          "Auto Mistake Vault & Weakness Radar",
          "Timed CBT & Practice Modes",
        ]}
      />

      {/* Resume Unfinished Active Exam Banner */}
      {hasActiveSession && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand/40 bg-brand-light px-4 py-3">
          <div className="flex items-center gap-2.5">
            <Clock className="h-5 w-5 shrink-0 text-brand" />
            <div>
              <p className="text-xs font-extrabold">You have an active exam in progress</p>
              <p className="text-xs text-muted-foreground">
                {activeSessionSummary || "Pick up right where you paused without losing answers."}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onDiscardActiveSession}
              className="rounded-xl border bg-background px-3 py-1.5 text-xs font-bold text-muted-foreground hover:text-foreground"
            >
              Discard
            </button>
            <button
              type="button"
              onClick={onResumeActiveSession}
              className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-extrabold text-white"
            >
              <Play className="h-3.5 w-3.5 fill-current" /> Resume Exam
            </button>
          </div>
        </div>
      )}

      {/* SCHEDULED / ASSIGNED EXAMS NOTIFICATION PANEL (School & Parent Windowed Exams) */}
      {visibleScheduledExams.length > 0 && (
        <div className="rounded-2xl border border-brand/35 bg-card p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand/15 text-brand">
                <BellRing className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-heading text-sm font-extrabold">
                  Assigned &amp; Scheduled Exams ({visibleScheduledExams.length})
                </h2>
                <p className="text-xs text-muted-foreground">
                  Time-framed exams assigned by your School or Parent — complete within the active
                  window.
                </p>
              </div>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {visibleScheduledExams.slice(0, 6).map((ex) => {
              const mySub = ex.submissions[uid];
              const isUpcoming = ex.availableFromMs > nowMs;
              const isExpired = ex.availableUntilMs > 0 && ex.availableUntilMs < nowMs;
              const isOpen = !isUpcoming && !isExpired;

              return (
                <div
                  key={ex.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border bg-background/90 p-3.5"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${
                          ex.sourceType === "institution"
                            ? "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300"
                            : "bg-brand-light text-brand"
                        }`}
                      >
                        {ex.sourceType === "institution" ? (
                          <Building2 className="h-3 w-3" />
                        ) : (
                          <Users className="h-3 w-3" />
                        )}
                        {ex.sourceLabel}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-extrabold ${
                          mySub
                            ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                            : isUpcoming
                              ? "bg-sky-500/15 text-sky-600 dark:text-sky-400"
                              : isExpired
                                ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                                : "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                        }`}
                      >
                        {mySub
                          ? `Completed · ${mySub.scorePercent}%`
                          : isUpcoming
                            ? "Upcoming"
                            : isExpired
                              ? "Window Closed"
                              : "Open Now"}
                      </span>
                    </div>

                    <p className="font-heading text-xs font-extrabold">{ex.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {ex.subject} · {ex.questionCount} Qs ·{" "}
                      {ex.pacingMode === "ai_assisted"
                        ? "AI-Assisted Exam (Hints Unlocked)"
                        : `Timed CBT (${ex.durationMinutes}m · Strict)`}
                    </p>
                    <p className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <CalendarClock className="h-3 w-3" />
                      {isUpcoming
                        ? `Opens ${formatWindowDate(ex.availableFromMs)}`
                        : `Due ${formatWindowDate(ex.availableUntilMs)}`}
                    </p>
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    {mySub ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Scored {mySub.score}/{mySub.total} ({mySub.scorePercent}%)
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={!isOpen || startingExam}
                        onClick={() => onStartScheduledExam(ex)}
                        className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-extrabold text-white disabled:opacity-40"
                      >
                        {isOpen ? (
                          <>
                            Start Assigned Exam <ArrowRight className="h-3 w-3" />
                          </>
                        ) : isUpcoming ? (
                          <>
                            <Lock className="h-3 w-3" /> Opens Soon
                          </>
                        ) : (
                          "Closed"
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* INVITED PEER & CLASS CHALLENGES PANEL (Admin / School Directed Challenges) */}
      {invitedChallenges.length > 0 && (
        <div className="rounded-2xl border border-indigo-500/35 bg-card p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-500">
                <Swords className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-heading text-sm font-extrabold">
                  Invited Class &amp; Admin Challenges ({invitedChallenges.length})
                </h2>
                <p className="text-xs text-muted-foreground">
                  Official challenges with dictated rules &amp; rankings from your School or Akeko+
                  Admin.
                </p>
              </div>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {invitedChallenges.slice(0, 6).map((ch) => {
              const myEntry = ch.entries.find((e) => e.uid === uid);
              const myActive = ch.activeParticipants[uid];
              const isUpcoming = ch.availableFromMs > nowMs;
              const isExpired = ch.availableUntilMs > 0 && ch.availableUntilMs < nowMs;
              const isPaused = ch.status === "paused";
              const isOpen = !isUpcoming && !isExpired && ch.status === "active";
              const canRetry =
                !myEntry ||
                (ch.rules.maxAttempts === 0 ||
                  (myActive?.attemptCount || 1) < ch.rules.maxAttempts);

              return (
                <div
                  key={ch.code}
                  className="flex flex-col justify-between gap-3 rounded-xl border bg-background/90 p-3.5"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2 py-0.5 text-xs font-bold text-indigo-600 dark:text-indigo-300">
                        {ch.sourceType === "institution" ? (
                          <Building2 className="h-3 w-3" />
                        ) : (
                          <ShieldCheck className="h-3 w-3" />
                        )}
                        {ch.sourceLabel} · {ch.code}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-extrabold ${
                          myEntry
                            ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                            : isPaused
                              ? "bg-brand-light text-brand"
                              : isOpen
                                ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                                : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {myEntry
                          ? `Scored ${myEntry.scorePercent}%`
                          : isPaused
                            ? "Paused"
                            : isUpcoming
                              ? "Opens Soon"
                              : isExpired
                                ? "Ended"
                                : "Live Now"}
                      </span>
                    </div>

                    <p className="font-heading text-xs font-extrabold">{ch.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {ch.subject} · {ch.questionCount} Qs ·{" "}
                      {ch.rules.pacingMode === "practice"
                        ? "Practice Mode"
                        : `Timed ${ch.durationMinutes}m`}
                      {ch.rules.lockNavigation ? " · Forward-Only" : ""}
                      {ch.rules.enforceFocusMode ? " · Proctored" : ""}
                    </p>
                    {ch.rules.customInstructions && (
                      <p className="line-clamp-2 rounded-lg bg-muted/60 px-2.5 py-1.5 text-xs text-foreground/90">
                        {ch.rules.customInstructions}
                      </p>
                    )}
                    {ch.availableUntilMs > 0 && (
                      <p className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <CalendarClock className="h-3 w-3" />
                        {isUpcoming
                          ? `Opens ${formatWindowDate(ch.availableFromMs)}`
                          : `Ends ${formatWindowDate(ch.availableUntilMs)}`}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">
                      {ch.entries.length} submitted
                    </span>
                    {isOpen && canRetry ? (
                      <button
                        type="button"
                        disabled={startingExam}
                        onClick={() => void onJoinPeerChallenge(ch.code)}
                        className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-extrabold text-white disabled:opacity-40"
                      >
                        {myEntry ? "Retake Challenge" : "Accept & Start"}{" "}
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    ) : myEntry ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Completed ({myEntry.score}/
                        {myEntry.total})
                      </span>
                    ) : (
                      <span className="text-xs font-bold text-muted-foreground">
                        {isPaused ? "Paused by Coordinator" : "Unavailable"}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {startError && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs font-semibold text-rose-700 dark:text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{startError}</span>
        </div>
      )}

      {/* 1. STUDENT KPI PERFORMANCE SUMMARY (Meaningful, non-truncated coaching metrics) */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {/* KPI 1: Exam Readiness & Forecast */}
        <div className="flex flex-col justify-between gap-2 rounded-2xl border bg-card p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-muted-foreground">
              <Award className="h-3.5 w-3.5 text-brand" /> Exam Readiness
            </span>
            {activeReadiness !== null && (
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-extrabold ${
                  projectedStanding.tone === "emerald"
                    ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                    : projectedStanding.tone === "amber"
                      ? "bg-brand-light text-brand"
                      : "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                }`}
              >
                {projectedStanding.grade}
              </span>
            )}
          </div>

          <div className="flex items-baseline gap-2">
            <span className="font-heading text-2xl font-extrabold">
              {activeReadiness !== null ? `${activeReadiness}%` : "—"}
            </span>
            {scoreDelta !== null && scoreDelta !== 0 ? (
              <span
                className={`text-xs font-extrabold ${
                  scoreDelta > 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-rose-500"
                }`}
              >
                {scoreDelta > 0 ? `↑ +${scoreDelta}%` : `↓ ${scoreDelta}%`} recent
              </span>
            ) : (
              <span className="text-xs text-muted-foreground">
                {history.length >= 3 ? "last 3 tests" : "target: 75%"}
              </span>
            )}
          </div>

          <div className="space-y-1">
            <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className={`h-full rounded-full transition-colors ${
                  (activeReadiness ?? 0) >= 75
                    ? "bg-emerald-500"
                    : (activeReadiness ?? 0) >= 50
                      ? "bg-brand"
                      : "bg-rose-500"
                }`}
                style={{ width: `${Math.min(100, Math.max(activeReadiness ?? 0, 4))}%` }}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              {activeReadiness === null
                ? "Complete 1 exam to unlock your readiness forecast"
                : activeReadiness >= 75
                  ? `On track — ${projectedStanding.sublabel}`
                  : `${75 - activeReadiness}% away from 75% merit target`}
            </p>
          </div>
        </div>

        {/* KPI 2: Topic Mastery (reconciles directly with Strengths & Weaknesses below) */}
        <div className="flex flex-col justify-between gap-2 rounded-2xl border bg-card p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" /> Topic Mastery
            </span>
            {masteryRate !== null && (
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
                {masteryRate}%
              </span>
            )}
          </div>

          <div className="flex items-baseline gap-1.5">
            <span className="font-heading text-2xl font-extrabold">{strengths.length}</span>
            <span className="text-xs font-semibold text-muted-foreground">
              / {totalTopicsTracked} topics mastered
            </span>
          </div>

          <div className="space-y-1">
            <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted">
              {totalTopicsTracked > 0 && (
                <>
                  <div
                    className="h-full bg-emerald-500"
                    style={{ width: `${(strengths.length / totalTopicsTracked) * 100}%` }}
                  />
                  <div
                    className="h-full bg-rose-500/70"
                    style={{ width: `${(weaknesses.length / totalTopicsTracked) * 100}%` }}
                  />
                </>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {totalTopicsTracked === 0
                ? "Tracked automatically as you practice topics"
                : `${strengths.length} strong (≥75%) · ${weaknesses.length} to improve`}
            </p>
          </div>
        </div>

        {/* KPI 3: Practice Volume & Best Score */}
        <div className="flex flex-col justify-between gap-2 rounded-2xl border bg-card p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-muted-foreground">
              <GraduationCap className="h-3.5 w-3.5 text-cyan-500" /> Practice Volume
            </span>
            {bestScore !== null && (
              <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 text-xs font-extrabold text-cyan-600 dark:text-cyan-400">
                Best {bestScore}%
              </span>
            )}
          </div>

          <div className="flex items-baseline gap-1.5">
            <span className="font-heading text-2xl font-extrabold">
              {totalQuestionsAnswered}
            </span>
            <span className="text-xs font-semibold text-muted-foreground">questions answered</span>
          </div>

          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              {history.length} exam{history.length === 1 ? "" : "s"} completed
            </span>
            <span>
              {unresolvedMistakes.length > 0
                ? `${unresolvedMistakes.length} in Mistake Vault`
                : avgReadiness !== null
                  ? `All-time avg ${avgReadiness}%`
                  : "Ready to start"}
            </span>
          </div>
        </div>

        {/* KPI 4: Actionable Next Best Step */}
        <div className="flex flex-col justify-between gap-2 rounded-2xl border border-brand/25 bg-card p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-brand">
              <Target className="h-3.5 w-3.5" /> Next Best Step
            </span>
            {topWeakness && typeof topWeakness.scorePercent === "number" && (
              <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-xs font-extrabold text-rose-600 dark:text-rose-400">
                {topWeakness.scorePercent}%
              </span>
            )}
          </div>

          {topWeakness ? (
            <>
              <div className="min-w-0">
                <p className="text-xs font-bold text-muted-foreground">
                  {topWeakness.subject}
                </p>
                <p className="line-clamp-2 text-xs font-extrabold leading-snug text-foreground">
                  {topWeakness.topic}
                </p>
              </div>
              <button
                type="button"
                onClick={() => openWeaknessModal(topWeakness.id)}
                className="inline-flex items-center justify-between rounded-xl bg-brand-light px-3 py-1.5 text-xs font-extrabold text-brand transition hover:bg-brand hover:text-white"
              >
                <span>Drill This Weak Topic</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </>
          ) : unresolvedMistakes.length > 0 ? (
            <>
              <p className="text-xs font-extrabold leading-snug text-foreground">
                {unresolvedMistakes.length} missed question
                {unresolvedMistakes.length === 1 ? "" : "s"} waiting in your Mistake Vault
              </p>
              <button
                type="button"
                onClick={() => handleRetakeMistakeVault(unresolvedMistakes)}
                className="inline-flex items-center justify-between rounded-xl bg-rose-500/15 px-3 py-1.5 text-xs font-extrabold text-rose-600 transition hover:bg-rose-500 hover:text-white dark:text-rose-300"
              >
                <span>Retake Mistakes</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </>
          ) : (
            <>
              <p className="text-xs font-semibold leading-snug text-muted-foreground">
                Take a quick 8-question diagnostic to map your strengths &amp; gaps.
              </p>
              <button
                type="button"
                onClick={() => setDiagnosticOpen(true)}
                className="inline-flex items-center justify-between rounded-xl bg-brand/15 px-3 py-1.5 text-xs font-extrabold text-brand transition hover:bg-brand hover:text-white"
              >
                <span>Run Baseline Check</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Active Challenges / Banks Section continues smoothly below KPIs */}

      {/* EXAM MODE PICKER POPUP (strictly segmented by JSS / SS / Higher Ed) */}
      {modePickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl">
            <div className="flex items-center justify-between border-b px-5 py-3.5">
              <div className="flex items-center gap-3">
                <img
                  src="/images/landing/tool-02-exam-prep.webp"
                  alt="AI Examiner"
                  className="h-10 w-10 rounded-xl border border-brand/30 bg-brand-light/50 object-contain p-0.5"
                />
                <div>
                  <h3 className="font-heading text-sm font-extrabold">Choose Your Exam Mode</h3>
                  <p className="text-xs text-muted-foreground">
                    Tailored for {studentLevelLabel} — configure calmly before the timer starts.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModePickerOpen(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
              {(() => {
                const hasPastOrScoped =
                  nationalExamOptions.length > 0 || scopedBanks.length > 0;
                const pastMode = hasPastOrScoped
                  ? {
                      key: "past",
                      icon: GraduationCap,
                      tone: "brand",
                      title: examTrack.pastQuestionsCardTitle,
                      desc:
                        examTrack.segment === "ss"
                          ? `${nationalExamOptions.join(", ") || "JAMB, WAEC, NECO"}${
                              scopedBanks.length > 0 ? " + School & Family banks" : ""
                            }. Pick board, subject & year.`
                          : examTrack.pastQuestionsCardDesc,
                      badge:
                        scopedBanks.length > 0
                          ? `${scopedBanks.length} bank${scopedBanks.length === 1 ? "" : "s"}`
                          : (null as string | null),
                      onPick: () => setStandardOpen(true),
                    }
                  : null;
                const customModeCard = {
                  key: "custom",
                  icon: Zap,
                  tone: "purple",
                  title: examTrack.customExamCardTitle,
                  desc: examTrack.customExamCardDesc,
                  badge: isHigherEd ? "Recommended" : (null as string | null),
                  onPick: openCustomModal,
                };
                const syllabusMode = {
                  key: "syllabus",
                  icon: BookMarked,
                  tone: "cyan",
                  title: isHigherEd ? "Course Outline & Syllabus Test" : "Syllabus Knowledge Test",
                  desc: "Test yourself on topics covered so far or a full syllabus.",
                  badge: `${syllabuses.length} active`,
                  onPick: openSyllabusTestModal,
                };
                const diagnosticMode = {
                  key: "diagnostic",
                  icon: Compass,
                  tone: "violet",
                  title: "Adaptive Diagnostic Placement",
                  desc: "8-question AI difficulty ladder that adapts to each answer and maps your gaps.",
                  badge: "AI Adaptive",
                  onPick: () => setDiagnosticOpen(true),
                };
                const marathonMode = examTrack.showJambMarathon
                  ? {
                      key: "marathon",
                      icon: Trophy,
                      tone: "emerald",
                      title: "JAMB /400 Marathon",
                      desc: "4-subject UTME simulator (Sprint 45Q or Full 180Q) scored out of 400.",
                      badge: "UTME /400",
                      onPick: onOpenMarathon,
                    }
                  : null;
                const weaknessMode = {
                  key: "weakness",
                  icon: Flame,
                  tone: "amber",
                  title: "Weakness & Gap Drill",
                  desc: "Targeted practice from weak topics detected in exams & AI Tutor.",
                  badge: `${weaknesses.length} gap${weaknesses.length === 1 ? "" : "s"}`,
                  onPick: () => openWeaknessModal(),
                };
                const smartAdaptiveMode = {
                  key: "smart_adaptive",
                  icon: Zap,
                  tone: "emerald",
                  title: "Smart Adaptive Mix (60/25/15)",
                  desc: "Auto-balances 60% weak/fading topics, 25% syllabus next steps & 15% confidence anchors.",
                  badge: "Backbone",
                  onPick: () => void handleStartSmartAdaptiveExam(),
                };

                const ordered = isHigherEd
                  ? [smartAdaptiveMode, customModeCard, syllabusMode, diagnosticMode, weaknessMode, pastMode]
                  : examTrack.segment === "jss"
                    ? [smartAdaptiveMode, pastMode, syllabusMode, diagnosticMode, weaknessMode, customModeCard]
                    : [smartAdaptiveMode, pastMode, marathonMode, syllabusMode, diagnosticMode, weaknessMode, customModeCard];

                return ordered.filter((x): x is NonNullable<typeof x> => Boolean(x));
              })().map((m) => {
                const Icon = m.icon;
                const toneCls: Record<string, string> = {
                  brand: "border-brand/35 hover:border-brand bg-brand/5 text-brand",
                  cyan: "border-cyan-500/35 hover:border-cyan-500 bg-cyan-500/5 text-cyan-500",
                  emerald:
                    "border-emerald-500/35 hover:border-emerald-500 bg-emerald-500/5 text-emerald-500",
                  amber: "border-brand/35 hover:border-brand bg-brand-light text-brand",
                  purple:
                    "border-purple-500/35 hover:border-purple-500 bg-purple-500/5 text-purple-500",
                  violet:
                    "border-violet-500/35 hover:border-violet-500 bg-violet-500/5 text-violet-500",
                };
                return (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => {
                      setModePickerOpen(false);
                      m.onPick();
                    }}
                    className={`group flex w-full items-center gap-3.5 rounded-xl border p-3.5 text-left transition hover:shadow-md ${toneCls[m.tone]}`}
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-background/70">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <h4 className="font-heading text-sm font-extrabold text-foreground">
                          {m.title}
                        </h4>
                        {m.badge && (
                          <span className="rounded-md bg-background/80 px-1.5 py-0.5 text-xs font-extrabold">
                            {m.badge}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                        {m.desc}
                      </p>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground group-hover:text-foreground" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 3. STUDENT STRENGTHS & WEAKNESSES PERFORMANCE TRACKER (Synced to School & Parent Portals!) */}
      <div className="rounded-2xl border bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 font-heading text-sm font-extrabold">
              <ShieldCheck className="h-4 w-4 text-brand" />
              Strengths &amp; Weaknesses Report
            </h2>
            <p className="text-xs text-muted-foreground">
              Automatically captured from every exam &amp; AI Tutor quiz — synced live with your
              Parent and School progress views.
            </p>
          </div>
          {weaknesses.length > 0 && (
            <button
              type="button"
              onClick={() => openWeaknessModal()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-light px-3 py-1.5 text-xs font-extrabold text-brand hover:bg-brand/25"
            >
              <Flame className="h-3.5 w-3.5" /> Drill All Weak Topics
            </button>
          )}
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {/* Verified Strengths */}
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
                <TrendingUp className="h-4 w-4" /> Verified Strengths ({strengths.length})
              </span>
              <span className="text-xs font-semibold text-muted-foreground">≥ 75% mastery</span>
            </div>
            {strengths.length === 0 ? (
              <p className="py-4 text-center text-xs text-muted-foreground">
                Score 75%+ on any exam topic to unlock your verified strengths here.
              </p>
            ) : (
              <div className="flex max-h-44 flex-wrap gap-2 overflow-y-auto pr-1">
                {strengths.slice(0, 14).map((s) => (
                  <div
                    key={s.id}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-background px-2.5 py-1.5 text-xs"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    <span className="font-bold">{s.subject}:</span>
                    <span className="text-muted-foreground">{s.topic}</span>
                    {typeof s.scorePercent === "number" && (
                      <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
                        {s.scorePercent}%
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Priority Weaknesses */}
          <div className="rounded-xl border border-rose-500/25 bg-rose-500/5 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-rose-700 dark:text-rose-300">
                <TrendingDown className="h-4 w-4" /> Priority Weaknesses ({weaknesses.length})
              </span>
              <span className="text-xs font-semibold text-muted-foreground">
                Focus areas to boost
              </span>
            </div>
            {weaknesses.length === 0 ? (
              <p className="py-4 text-center text-xs text-muted-foreground">
                No weak topics flagged yet — keep practicing to diagnose specific gaps.
              </p>
            ) : (
              <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                {weaknesses.slice(0, 10).map((w) => (
                  <div
                    key={w.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/20 bg-background px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="font-extrabold">{w.subject}</span>
                      <span className="mx-1 text-muted-foreground">·</span>
                      <span className="truncate text-muted-foreground">{w.topic}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {typeof w.scorePercent === "number" && (
                        <span className="rounded-md bg-rose-500/15 px-1.5 py-0.5 text-xs font-extrabold text-rose-600 dark:text-rose-400">
                          {w.scorePercent}%
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => openWeaknessModal(w.id)}
                        className="rounded-lg bg-brand-light px-2 py-0.5 text-xs font-bold text-brand hover:bg-brand hover:text-white"
                      >
                        Drill
                      </button>
                      <Link
                        href={`/tutor?openSubject=${encodeURIComponent(
                          w.subject
                        )}&openTopic=${encodeURIComponent(w.topic)}`}
                        className="inline-flex items-center gap-0.5 rounded-lg bg-brand/10 px-2 py-0.5 text-xs font-bold text-brand hover:bg-brand hover:text-white"
                      >
                        <Bot className="h-3 w-3" /> Tutor
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 3B. MISTAKE VAULT, PEER CHALLENGE & OFFLINE PACKS */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Wrong Answer Mistake Vault (7 cols) */}
        <div className="rounded-2xl border bg-card p-5 space-y-3 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 font-heading text-sm font-extrabold">
                <RotateCcw className="h-4 w-4 text-rose-500" />
                Wrong Answer Mistake Vault
              </h2>
              <p className="text-xs text-muted-foreground">
                Every missed exam question is saved here until you beat it twice in a row.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex rounded-lg border bg-background p-0.5 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setVaultTab("unresolved")}
                  className={`rounded-md px-2.5 py-1 ${
                    vaultTab === "unresolved"
                      ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                      : "text-muted-foreground"
                  }`}
                >
                  Unresolved ({unresolvedMistakes.length})
                </button>
                <button
                  type="button"
                  onClick={() => setVaultTab("conquered")}
                  className={`rounded-md px-2.5 py-1 ${
                    vaultTab === "conquered"
                      ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                      : "text-muted-foreground"
                  }`}
                >
                  Conquered ({conqueredMistakes.length})
                </button>
              </div>
              {unresolvedMistakes.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleRetakeMistakeVault(unresolvedMistakes)}
                  className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-extrabold text-white"
                >
                  <Play className="h-3 w-3 fill-current" /> Retake ({Math.min(20, unresolvedMistakes.length)})
                </button>
              )}
            </div>
          </div>

          {(() => {
            const list = vaultTab === "unresolved" ? unresolvedMistakes : conqueredMistakes;
            if (list.length === 0) {
              return (
                <div className="rounded-xl border border-dashed bg-background p-5 text-center">
                  <p className="text-xs font-bold">
                    {vaultTab === "unresolved"
                      ? "Your Mistake Vault is spotless!"
                      : "No conquered mistakes yet"}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {vaultTab === "unresolved"
                      ? "Any question you miss in an exam is automatically captured here for spaced retake."
                      : "Answer an unresolved mistake correctly twice to move it to Conquered."}
                  </p>
                </div>
              );
            }
            return (
              <div className="max-h-52 space-y-2 overflow-y-auto pr-1">
                {list.slice(0, 12).map((m) => (
                  <div
                    key={m.id}
                    className="flex items-start justify-between gap-2.5 rounded-xl border bg-background p-3 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-extrabold text-foreground">
                          {m.subject} · {m.topic}
                        </span>
                        {m.errorType && (
                          <span className="rounded-md bg-brand-light px-1.5 py-0.5 text-[9.5px] font-bold text-brand">
                            {m.errorType}
                          </span>
                        )}
                        <span className="text-xs text-muted-foreground">
                          {m.status === "conquered"
                            ? "Conquered"
                            : `Missed ${m.missCount}× · ${m.consecutiveCorrect}/2 streak`}
                        </span>
                      </div>
                      <p className="line-clamp-2 text-xs text-muted-foreground">{m.question}</p>
                    </div>
                    {m.status !== "conquered" && (
                      <button
                        type="button"
                        onClick={() => handleRetakeMistakeVault([m])}
                        className="shrink-0 rounded-lg border border-brand/30 bg-brand/10 px-2.5 py-1 text-xs font-bold text-brand hover:bg-brand hover:text-white"
                      >
                        Retry
                      </button>
                    )}
                  </div>
                ))}
              </div>
            );
          })()}
        </div>

        {/* Peer Mock Challenge + Offline Saved Packs (5 cols) */}
        <div className="flex flex-col gap-4 lg:col-span-5">
          {/* Peer / Class Challenge Box (Create OR Join with 6-char code) */}
          <div className="rounded-2xl border bg-card p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-500">
                  <Swords className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-heading text-xs font-extrabold">
                    Peer / Class Mock Challenge
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Create a shared test to generate a 6-char code, or join a classmate&apos;s code.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCreateChallengeOpen(true)}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-extrabold text-white transition hover:bg-indigo-700"
              >
                <Plus className="h-3.5 w-3.5" /> Create
              </button>
            </div>
            <div className="flex gap-2">
              <input
                value={peerCodeInput}
                onChange={(e) => setPeerCodeInput(e.target.value.toUpperCase())}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleJoinChallengeSubmit();
                }}
                placeholder="Join code e.g. AK4X9P"
                maxLength={10}
                className="flex-1 rounded-xl border bg-background px-3 py-1.5 text-xs font-extrabold tracking-widest uppercase focus:outline-none focus:border-brand"
              />
              <button
                type="button"
                disabled={!peerCodeInput.trim() || joiningChallenge || startingExam}
                onClick={() => void handleJoinChallengeSubmit()}
                className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1 rounded-xl px-3.5 py-1.5 text-xs font-extrabold text-white disabled:opacity-40"
              >
                {joiningChallenge ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Join"}
              </button>
            </div>
          </div>

          {/* Offline Saved Exam Packs */}
          <div className="flex-1 rounded-2xl border bg-card p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-500">
                  <WifiOff className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-heading text-xs font-extrabold">
                    Offline Exam Packs ({offlinePacks.length}/5)
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Cached locally for zero-data revision anytime.
                  </p>
                </div>
              </div>
            </div>

            {offlinePacks.length === 0 ? (
              <p className="rounded-xl border border-dashed bg-background px-3 py-3 text-center text-xs text-muted-foreground">
                Tap <strong>Save Offline</strong> inside any active exam room to cache up to 5
                papers on this device.
              </p>
            ) : (
              <div className="space-y-1.5">
                {offlinePacks.map((pack) => (
                  <div
                    key={pack.id}
                    className="flex items-center justify-between gap-2 rounded-xl border bg-background px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-bold">{pack.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {pack.questions.length} Qs · Saved {formatRelativeTime(pack.savedAtMs)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleLaunchOfflinePack(pack)}
                        className="rounded-lg bg-cyan-500/15 px-2.5 py-1 text-xs font-bold text-cyan-600 hover:bg-cyan-500 hover:text-white dark:text-cyan-300"
                      >
                        Launch
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteOfflinePack(pack.id)}
                        title="Remove offline pack"
                        className="rounded-lg p-1 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 4. LOWER 2-COLUMN EQUAL-HEIGHT SECTION: SUBJECT READINESS | SCROLLABLE RECENT ATTEMPTS */}
      <div className="grid gap-5 lg:grid-cols-12 lg:items-stretch">
        {/* LEFT COLUMN (7 cols): Subject Readiness Breakdown */}
        <div className="rounded-2xl border bg-card p-5 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="flex items-center gap-2 font-heading text-sm font-extrabold">
                <BarChart3 className="h-4 w-4 text-brand" />
                Subject Readiness Breakdown
              </h2>
              <p className="text-xs text-muted-foreground">
                Average accuracy across your completed exams — lowest subjects shown first.
              </p>
            </div>
            <Link href="/tutor" className="text-xs font-bold text-brand hover:underline">
              Open AI Tutor →
            </Link>
          </div>

          {loadingHub ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-12 animate-pulse rounded-xl bg-muted/60" />
              ))}
            </div>
          ) : subjectReadiness.length === 0 ? (
            <div className="flex min-h-[220px] flex-col items-center justify-center rounded-xl border border-dashed bg-background p-6 text-center">
              <BarChart3 className="h-8 w-8 text-muted-foreground" />
              <p className="mt-2 text-xs font-bold">No subject readiness data yet</p>
              <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                Complete your first Past Questions CBT, Syllabus Test, or Custom Exam to unlock
                subject accuracy tracking.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {subjectReadiness.slice(0, 8).map((item) => {
                const barColor =
                  item.avgPercent >= 75
                    ? "bg-emerald-500"
                    : item.avgPercent >= 50
                      ? "bg-brand"
                      : "bg-rose-500";
                return (
                  <div
                    key={item.subject}
                    className="rounded-xl border bg-background p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="truncate font-extrabold">{item.subject}</span>
                        <span className="text-xs text-muted-foreground">
                          {item.attempts} attempt{item.attempts === 1 ? "" : "s"}
                        </span>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <span className="font-extrabold">{item.avgPercent}%</span>
                        <button
                          type="button"
                          onClick={() => {
                            if (nationalExamOptions.includes(item.lastExam)) {
                              setSelExam(item.lastExam);
                              setSelSubject(item.subject);
                              setStandardOpen(true);
                            } else if (nationalExamOptions.length > 0) {
                              setSelExam(nationalExamOptions[0]);
                              setSelSubject(item.subject);
                              setStandardOpen(true);
                            } else if (scopedBoardKeys.length > 0) {
                              setSelExam(scopedBoardKeys[0]);
                              setSelSubject(item.subject);
                              setStandardOpen(true);
                            } else {
                              setCustomSubject(item.subject);
                              setAiExamModal("custom");
                            }
                          }}
                          className="rounded-lg bg-brand/10 px-2 py-0.5 text-xs font-bold text-brand hover:bg-brand hover:text-white"
                        >
                          Practice
                        </button>
                      </div>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className={`h-full rounded-full ${barColor}`}
                        style={{ width: `${Math.max(4, item.avgPercent)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT COLUMN (5 cols — EXACT SAME HEIGHT AS LEFT COLUMN, INTERNAL SCROLL) */}
        <div className="min-h-[300px] lg:relative lg:col-span-5">
          <div className="flex h-full flex-col rounded-2xl border bg-card p-5 lg:absolute lg:inset-0">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 font-heading text-sm font-extrabold">
                  <History className="h-4 w-4 text-brand" />
                  Recent Exam Attempts ({history.length})
                </h2>
                <p className="text-xs text-muted-foreground">
                  Your completed CBT &amp; Practice scores synced in real time.
                </p>
              </div>
            </div>

            <div className="mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
              {loadingHub ? (
                <div className="space-y-2">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="h-16 animate-pulse rounded-xl bg-muted/60" />
                  ))}
                </div>
              ) : history.length === 0 ? (
                <div className="flex h-full min-h-[180px] flex-col items-center justify-center rounded-xl border border-dashed bg-background p-6 text-center">
                  <History className="h-7 w-7 text-muted-foreground" />
                  <p className="mt-2 text-xs font-bold">No completed attempts yet</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {examTrack.recentEmptyCopy}
                  </p>
                </div>
              ) : (
                history.map((att) => {
                  const canOpenScript =
                    Boolean(att.hasTheoryEvaluation) ||
                    (att.questionType || "").toLowerCase() === "theory";
                  return (
                    <div
                      key={att.id}
                      className="flex items-center justify-between gap-2 rounded-xl border bg-background p-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-xs font-extrabold">
                            {att.examType} · {att.subject}
                          </span>
                          <span className="rounded-md bg-muted px-1.5 py-0.5 text-[9.5px] font-bold text-muted-foreground">
                            {att.mode}
                          </span>
                          {canOpenScript && (
                            <button
                              type="button"
                              onClick={() => void handleOpenSavedScript(att)}
                              className="inline-flex items-center gap-1 rounded-md bg-brand/10 px-1.5 py-0.5 text-[10px] font-bold text-brand hover:bg-brand hover:text-white"
                            >
                              <FileText className="h-3 w-3" /> View Script
                            </button>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {att.score}/{att.total} {canOpenScript ? "marks" : "correct"} ·{" "}
                          {formatRelativeTime(att.updatedAtMs)}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span
                          className={`rounded-lg px-2 py-1 text-xs font-extrabold ${
                            att.scorePercent >= 75
                              ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                              : att.scorePercent >= 50
                                ? "bg-brand-light text-brand"
                                : "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                          }`}
                        >
                          {att.scorePercent}%
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ==================== MODAL 1: PAST QUESTIONS & SCHOOL/PARENT BANK SETUP ==================== */}
      {/* STRICT SEQUENTIAL ORDER: 1. Exam Board -> 2. Subject -> 3. Available Year / Term */}
      {standardOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
          <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl">
            <div className="flex items-center justify-between border-b px-5 py-3.5">
              <div>
                <h3 className="font-heading text-sm font-extrabold">
                  Configure Past Questions Exam
                </h3>
                <p className="text-xs text-muted-foreground">
                  Select your exam board, then subject, then available year or school term.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStandardOpen(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
              {/* STEP 1: EXAM BOARD (National + School Banks + Parent Banks) */}
              <div>
                <label className="font-bold">1. Exam Board / Source *</label>
                <select
                  disabled={configLoading && nationalExamOptions.length === 0 && scopedBoardKeys.length === 0}
                  value={selExam}
                  onChange={(e) => {
                    setSelExam(e.target.value);
                    setSelYear("all");
                    setSelBankId("");
                  }}
                  className="mt-1 w-full rounded-xl border bg-background px-3 py-2 font-bold focus:outline-none focus:border-brand"
                >
                  {nationalExamOptions.length > 0 && (
                    <optgroup
                      label={
                        examTrack.segment === "jss"
                          ? "Junior Secondary Exam Boards"
                          : examTrack.segment === "higher_ed"
                            ? "University & Professional Banks"
                            : "National Exam Boards"
                      }
                    >
                      {nationalExamOptions.map((ex) => (
                        <option key={ex} value={ex}>
                          {ex}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {scopedBoardKeys.length > 0 && (
                    <optgroup label="School &amp; Parent Exam Banks">
                      {scopedBoardKeys.map((k) => (
                        <option key={k} value={k}>
                          {k.replace(/^(SCHOOL|PARENT)::/, "")}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>

              {/* STEP 2: SUBJECT (Determined by selected Exam Board!) */}
              <div>
                <label className="font-bold">2. Subject *</label>
                <select
                  value={selSubject}
                  onChange={(e) => {
                    setSelSubject(e.target.value);
                    setSelYear("all");
                  }}
                  className="mt-1 w-full rounded-xl border bg-background px-3 py-2 font-bold focus:outline-none focus:border-brand"
                >
                  {myMatchedSubjects.length > 0 && (
                    <optgroup label="Your Registered Subjects">
                      {myMatchedSubjects.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {otherSubjects.length > 0 && (
                    <optgroup
                      label={myMatchedSubjects.length > 0 ? "All Other Subjects" : "Subjects"}
                    >
                      {otherSubjects.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
                {myMatchedSubjects.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {myMatchedSubjects.slice(0, 6).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => {
                          setSelSubject(s);
                          setSelYear("all");
                        }}
                        className={`rounded-lg border px-2 py-0.5 text-xs font-bold transition ${
                          selSubject === s
                            ? "border-brand bg-brand/15 text-brand"
                            : "bg-background text-muted-foreground hover:border-brand/50"
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* STEP 3: AVAILABLE YEAR OR SCHOOL/PARENT PAPER (Strictly driven by Subject!) */}
              {isScopedBoard ? (
                <div>
                  <label className="font-bold">3. Term / Uploaded Paper *</label>
                  <select
                    value={selBankId}
                    onChange={(e) => setSelBankId(e.target.value)}
                    className="mt-1 w-full rounded-xl border bg-background px-3 py-2 font-semibold focus:outline-none focus:border-brand"
                  >
                    {matchingScopedPapers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title} ({p.term} · {p.questionCount} Qs)
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <div className="flex items-center justify-between">
                    <label className="font-bold">3. Past Question Year (for {selSubject || "Subject"})</label>
                    {loadingYears && (
                      <span className="inline-flex items-center gap-1 text-xs text-brand">
                        <Loader2 className="h-3 w-3 animate-spin" /> Loading years...
                      </span>
                    )}
                  </div>
                  <select
                    disabled={loadingYears}
                    value={selYear}
                    onChange={(e) => setSelYear(e.target.value)}
                    className="mt-1 w-full rounded-xl border bg-background px-3 py-2 font-semibold focus:outline-none focus:border-brand disabled:opacity-60"
                  >
                    <option value="all">
                      All Available Years{" "}
                      {effectiveYears.length > 0 ? `(${effectiveYears.length} years)` : ""}
                    </option>
                    {effectiveYears.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Question Format & Count (for National Exams) */}
              {!isScopedBoard && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label className="font-bold">Question Format</label>
                      {subjectMeta && !loadingYears && (
                        <span className="text-[11px] font-semibold text-muted-foreground">
                          MCQ: {subjectMeta.mcqCount} · Theory: {subjectMeta.theoryCount}
                        </span>
                      )}
                    </div>
                    <select
                      value={selQType}
                      onChange={(e) => {
                        setSelQType(e.target.value as "all" | "MCQ" | "Theory");
                        setSelYear("all");
                      }}
                      className="mt-1 w-full rounded-xl border bg-background px-3 py-2 font-semibold focus:outline-none focus:border-brand"
                    >
                      <option value="MCQ">
                        Objective (MCQ){subjectMeta ? ` (${subjectMeta.mcqCount})` : ""}
                      </option>
                      <option
                        value="Theory"
                        disabled={Boolean(subjectMeta && subjectMeta.theoryCount === 0)}
                      >
                        {subjectMeta && subjectMeta.theoryCount === 0
                          ? "Theory / Essay (None available)"
                          : `Theory / Essay (AI Graded${subjectMeta ? ` · ${subjectMeta.theoryCount}` : ""})`}
                      </option>
                      <option value="all">Mixed (MCQ + Theory)</option>
                    </select>
                    {subjectMeta && subjectMeta.theoryCount === 0 && (
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {selExam} {selSubject} currently has MCQ past questions only.
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="font-bold">Number of Questions</label>
                    <div className="mt-1 grid grid-cols-4 gap-1.5">
                      {QUESTION_COUNTS.map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => {
                            setSelCount(cnt);
                            setSelDuration(recommendCbtDurationMinutes(selExam, selQType, cnt));
                          }}
                          className={`rounded-xl border py-2 font-bold transition ${
                            selCount === cnt
                              ? "border-brand bg-brand text-white"
                              : "bg-background text-muted-foreground hover:border-brand/50"
                          }`}
                        >
                          {cnt}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Study Practice vs Timed CBT */}
              <div>
                <label className="font-bold">Exam Pacing Mode</label>
                <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelMode("practice");
                      setSelAllowAi(true);
                    }}
                    className={`rounded-xl border p-3 text-left transition ${
                      selMode === "practice"
                        ? "border-brand bg-brand/10"
                        : "bg-background hover:border-brand/40"
                    }`}
                  >
                    <p className="font-extrabold">Study Practice</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Untimed · Instant answers, Socratic Hint popup &amp; AI Tutor handoff.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelMode("cbt");
                      setSelAllowAi(false);
                      setSelDuration(recommendCbtDurationMinutes(selExam, selQType, selCount));
                    }}
                    className={`rounded-xl border p-3 text-left transition ${
                      selMode === "cbt"
                        ? "border-brand bg-brand-light"
                        : "bg-background hover:border-brand/40"
                    }`}
                  >
                    <p className="font-extrabold">Timed CBT Simulation</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Strict countdown + auto-submit · Authentic exam hall conditions.
                    </p>
                  </button>
                </div>
              </div>

              {selMode === "cbt" && (
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label className="font-bold">Time Limit (Minutes)</label>
                    <button
                      type="button"
                      onClick={() =>
                        setSelDuration(recommendCbtDurationMinutes(selExam, selQType, selCount))
                      }
                      className="text-[11px] font-bold text-brand hover:underline"
                    >
                      Board Pace: {recommendCbtDurationMinutes(selExam, selQType, selCount)}m
                    </button>
                  </div>
                  <div className="mt-1.5 grid grid-cols-4 gap-1.5 sm:grid-cols-7">
                    {DURATION_OPTIONS.map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => setSelDuration(mins)}
                        className={`rounded-lg border py-1.5 text-xs font-bold ${
                          selDuration === mins
                            ? "border-brand bg-brand text-white"
                            : "bg-background text-muted-foreground"
                        }`}
                      >
                        {mins}m
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Explicit AI Tools Toggle */}
              <div className="flex items-center justify-between rounded-xl border bg-background px-3.5 py-2.5">
                <div>
                  <p className="font-bold">AI Exam Helpers (Get Hint &amp; Tutor Link)</p>
                  <p className="text-xs text-muted-foreground">
                    {selAllowAi
                      ? "Unlocked during exam (Socratic hints without spoiling answers)"
                      : "Strict exam mode — AI tools unlock only after submission"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelAllowAi((v) => !v)}
                  className={`rounded-lg px-3 py-1 text-xs font-extrabold transition ${
                    selAllowAi
                      ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  {selAllowAi ? "Enabled" : "Locked"}
                </button>
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t px-5 py-3">
              <button
                type="button"
                onClick={() => setStandardOpen(false)}
                className="rounded-xl border px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  startingExam ||
                  !selSubject ||
                  (isScopedBoard && !matchingScopedPapers.some((p) => p.id === selBankId))
                }
                onClick={() => {
                  const chosenBank = isScopedBoard
                    ? matchingScopedPapers.find((p) => p.id === selBankId)
                    : undefined;
                  setStandardOpen(false);
                  onStartStandardExam({
                    examType: chosenBank
                      ? chosenBank.scope === "institution"
                        ? `${chosenBank.sourceName} (${chosenBank.term})`
                        : `${chosenBank.sourceName} Quiz`
                      : selExam,
                    subject: selSubject,
                    year: chosenBank ? chosenBank.term : selYear,
                    questionTypeFilter: chosenBank ? chosenBank.questionFormat : selQType,
                    questionCount: chosenBank ? chosenBank.questionCount : selCount,
                    mode: selMode,
                    durationMinutes: selDuration,
                    allowAiTools: selAllowAi,
                    scopedBank: chosenBank,
                  });
                }}
                className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-extrabold text-white disabled:opacity-50"
              >
                {startingExam && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Start Exam →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL 2: SYLLABUS KNOWLEDGE SELF-TEST ==================== */}
      {syllabusModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
          <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl">
            <div className="flex items-center justify-between border-b px-5 py-3.5">
              <div>
                <h3 className="font-heading text-sm font-extrabold">
                  Test Yourself by Syllabus
                </h3>
                <p className="text-xs text-muted-foreground">
                  Verify how well you remember what you have covered in your subject syllabus.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSyllabusModalOpen(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
              {sylError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 font-semibold text-rose-700 dark:text-rose-300">
                  {sylError}
                </div>
              )}

              {syllabuses.length === 0 ? (
                <div className="rounded-xl border border-dashed bg-background p-6 text-center space-y-2">
                  <Layers className="mx-auto h-7 w-7 text-cyan-500" />
                  <p className="font-bold">No active syllabuses yet</p>
                  <p className="text-xs text-muted-foreground">
                    Open AI Tutor → Syllabus Study to activate a School, Akeko, or Saved Syllabus
                    for your subjects first.
                  </p>
                  <Link
                    href="/tutor?mode=syllabus"
                    className="inline-flex rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white"
                  >
                    Open Syllabus Studio →
                  </Link>
                </div>
              ) : (
                <>
                  <div>
                    <label className="font-bold">1. Select Available Syllabus *</label>
                    <select
                      value={selectedSyllabus?.id || ""}
                      onChange={(e) => {
                        setSylSelectedId(e.target.value);
                        const next = syllabuses.find((s) => s.id === e.target.value);
                        setSylPickedTopicIds(
                          next
                            ? next.modules
                                .flatMap((m) => m.topics)
                                .slice(0, 5)
                                .map((t) => t.id)
                            : []
                        );
                      }}
                      className="mt-1 w-full rounded-xl border bg-background px-3 py-2 font-bold focus:outline-none focus:border-brand"
                    >
                      {syllabuses.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.subject} — {s.term || s.examType} ({s.masteredTopics}/{s.totalTopics}{" "}
                          mastered)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="font-bold">2. Syllabus Coverage Scope</label>
                    <div className="mt-1.5 grid gap-2 sm:grid-cols-3">
                      <button
                        type="button"
                        onClick={() => setSylScope("covered")}
                        className={`rounded-xl border p-2.5 text-left ${
                          sylScope === "covered"
                            ? "border-cyan-500 bg-cyan-500/10"
                            : "bg-background"
                        }`}
                      >
                        <p className="font-extrabold">Covered Topics</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {syllabusCoveredTopics.length} studied so far
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSylScope("full")}
                        className={`rounded-xl border p-2.5 text-left ${
                          sylScope === "full"
                            ? "border-cyan-500 bg-cyan-500/10"
                            : "bg-background"
                        }`}
                      >
                        <p className="font-extrabold">Full Syllabus</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          All {syllabusAllTopics.length} topics
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSylScope("pick")}
                        className={`rounded-xl border p-2.5 text-left ${
                          sylScope === "pick"
                            ? "border-cyan-500 bg-cyan-500/10"
                            : "bg-background"
                        }`}
                      >
                        <p className="font-extrabold">Pick Topics</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          Choose exact units
                        </p>
                      </button>
                    </div>
                  </div>

                  {sylScope === "pick" && (
                    <div className="max-h-40 space-y-1 overflow-y-auto rounded-xl border bg-background p-2.5">
                      {syllabusAllTopics.map((t) => {
                        const checked = sylPickedTopicIds.includes(t.id);
                        return (
                          <label
                            key={t.id}
                            className="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1 hover:bg-muted/50"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setSylPickedTopicIds((prev) =>
                                    prev.includes(t.id)
                                      ? prev.filter((id) => id !== t.id)
                                      : [...prev, t.id]
                                  )
                                }
                                className="accent-cyan-500"
                              />
                              <span className="truncate font-semibold">{t.title}</span>
                            </div>
                            <span className="shrink-0 text-xs text-muted-foreground">
                              {t.status === "mastered" ? "Mastered" : t.status.replace("_", " ")}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  )}

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="font-bold">Question Format</label>
                      <select
                        value={sylQType}
                        onChange={(e) => setSylQType(e.target.value as "MCQ" | "Theory" | "all")}
                        className="mt-1 w-full rounded-xl border bg-background px-3 py-1.5 font-semibold"
                      >
                        <option value="MCQ">Objective (MCQ)</option>
                        <option value="all">Mixed (MCQ + Theory)</option>
                        <option value="Theory">Theory Only</option>
                      </select>
                    </div>
                    <div>
                      <label className="font-bold">Questions</label>
                      <div className="mt-1 grid grid-cols-4 gap-1.5">
                        {[10, 15, 20, 30].map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setSylCount(c)}
                            className={`rounded-lg border py-1.5 font-bold ${
                              sylCount === c
                                ? "border-cyan-500 bg-cyan-600 text-white"
                                : "bg-background text-muted-foreground"
                            }`}
                          >
                            {c}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setSylMode("practice")}
                      className={`rounded-xl border px-3 py-2 font-bold ${
                        sylMode === "practice"
                          ? "border-brand bg-brand/10 text-brand"
                          : "bg-background"
                      }`}
                    >
                      Untimed Practice
                    </button>
                    <button
                      type="button"
                      onClick={() => setSylMode("cbt")}
                      className={`rounded-xl border px-3 py-2 font-bold ${
                        sylMode === "cbt"
                          ? "border-brand bg-brand-light text-brand"
                          : "bg-background"
                      }`}
                    >
                      Timed CBT ({sylDuration}m)
                    </button>
                  </div>

                  {sylMode === "cbt" && (
                    <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                      {DURATION_OPTIONS.map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setSylDuration(m)}
                          className={`rounded-lg border py-1 text-xs font-bold ${
                            sylDuration === m
                              ? "border-brand bg-brand text-white"
                              : "bg-background text-muted-foreground"
                          }`}
                        >
                          {m}m
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center justify-between rounded-xl border bg-background px-3.5 py-2.5">
                    <div>
                      <p className="font-bold">AI Exam Tools (Get Hint &amp; Tutor)</p>
                      <p className="text-xs text-muted-foreground">
                        {sylAllowAi
                          ? "AI Socratic Hints enabled during exam"
                          : "Strict exam test — AI helpers locked until finish"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSylAllowAi((v) => !v)}
                      className={`rounded-lg px-3 py-1 text-xs font-extrabold ${
                        sylAllowAi
                          ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {sylAllowAi ? "Enabled" : "Off"}
                    </button>
                  </div>
                </>
              )}
            </div>

            <div className="flex justify-end gap-2 border-t px-5 py-3">
              <button
                type="button"
                onClick={() => setSyllabusModalOpen(false)}
                className="rounded-xl border px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              {syllabuses.length > 0 && (
                <button
                  type="button"
                  disabled={buildingSylExam || !selectedSyllabus}
                  onClick={() => void handleLaunchSyllabusExam()}
                  className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-extrabold text-white disabled:opacity-40"
                >
                  {buildingSylExam && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {buildingSylExam ? "Building Syllabus Test..." : "Start Syllabus Test →"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL 3: WEAKNESS DRILL OR CUSTOM PRACTICE EXAM ==================== */}
      {aiExamModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
          <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl">
            <div className="flex items-center justify-between border-b px-5 py-3.5">
              <div>
                <h3 className="font-heading text-sm font-extrabold">
                  {aiExamModal === "weakness"
                    ? "Weakness & Learning Gap Drill"
                    : isHigherEd
                      ? "Custom University / Course Practice"
                      : "Custom Exam Practice Builder"}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {aiExamModal === "weakness"
                    ? "Target the exact topics where you lost marks in past tests & AI Tutor."
                    : "Choose subject, topics, format, count, timer, and AI tools preference."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAiExamModal(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
              {aiExamError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 font-semibold text-rose-700 dark:text-rose-300">
                  {aiExamError}
                </div>
              )}

              {aiExamModal === "weakness" ? (
                weaknesses.length === 0 ? (
                  <div className="rounded-xl border border-dashed bg-background p-6 text-center">
                    <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-500" />
                    <p className="mt-2 font-bold">No weak topics logged yet!</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Complete a Past Questions CBT or AI Tutor Exam Practice first — Akeko will
                      automatically track your missed topics here.
                    </p>
                  </div>
                ) : (
                  <div>
                    <label className="font-bold">Select Weak Topics to Drill *</label>
                    <div className="mt-2 max-h-52 space-y-1.5 overflow-y-auto pr-1">
                      {weaknesses.map((w) => {
                        const checked = selectedWeakIds.includes(w.id);
                        return (
                          <label
                            key={w.id}
                            className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                              checked ? "border-brand bg-brand-light" : "bg-background"
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setSelectedWeakIds((prev) =>
                                    prev.includes(w.id)
                                      ? prev.filter((id) => id !== w.id)
                                      : [...prev, w.id]
                                  )
                                }
                                className="accent-brand"
                              />
                              <span className="truncate font-bold">
                                {w.subject}: {w.topic}
                              </span>
                            </div>
                            {typeof w.scorePercent === "number" && (
                              <span className="shrink-0 rounded-md bg-rose-500/15 px-1.5 py-0.5 text-xs font-extrabold text-rose-500">
                                {w.scorePercent}%
                              </span>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )
              ) : (
                <>
                  <div>
                    <label className="font-bold">
                      {isHigherEd ? "Course / Subject *" : "Subject *"}
                    </label>
                    <input
                      value={customSubject}
                      onChange={(e) => setCustomSubject(e.target.value)}
                      placeholder={
                        isHigherEd ? "e.g. CSC 201 Data Structures" : "e.g. Chemistry"
                      }
                      className="mt-1 w-full rounded-xl border bg-background px-3 py-2 focus:outline-none focus:border-brand"
                    />
                    {studentSubjectChoices.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {studentSubjectChoices.slice(0, 6).map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => setCustomSubject(s)}
                            className={`rounded-lg border px-2 py-0.5 text-xs font-bold ${
                              customSubject.toLowerCase() === s.toLowerCase()
                                ? "border-brand bg-brand/15 text-brand"
                                : "bg-background text-muted-foreground"
                            }`}
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="font-bold">Topic(s) to Practice</label>
                    <input
                      value={customTopics}
                      onChange={(e) => setCustomTopics(e.target.value)}
                      placeholder="e.g. Electrolysis, Organic Chemistry, Stoichiometry"
                      className="mt-1 w-full rounded-xl border bg-background px-3 py-2 focus:outline-none focus:border-brand"
                    />
                    {suggestedCustomTopics.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {suggestedCustomTopics.slice(0, 8).map((tp) => {
                          const active = customTopics
                            .toLowerCase()
                            .includes(tp.toLowerCase());
                          return (
                            <button
                              key={tp}
                              type="button"
                              onClick={() => toggleSuggestedTopic(tp)}
                              className={`rounded-lg border px-2 py-0.5 text-xs font-semibold ${
                                active
                                  ? "border-purple-500 bg-purple-500/15 text-purple-600 dark:text-purple-300"
                                  : "bg-background text-muted-foreground hover:border-purple-400"
                              }`}
                            >
                              + {tp}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Prominent Upload Dropzone (Max 5 MB) */}
                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label className="font-bold">Upload Lecture Notes (Optional)</label>
                      <span className="rounded-md bg-brand-light px-2 py-0.5 text-xs font-extrabold text-brand">
                        Max size: 5 MB
                      </span>
                    </div>
                    <input
                      ref={customFileRef}
                      type="file"
                      accept=".pdf,.docx,.txt,.md,image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleUploadCustomExamDoc(f);
                      }}
                    />
                    <button
                      type="button"
                      disabled={extractingFile}
                      onClick={() => customFileRef.current?.click()}
                      className="flex w-full items-center justify-between gap-2 rounded-xl border-2 border-dashed border-brand/40 bg-brand/5 px-3.5 py-2.5 text-left transition hover:border-brand hover:bg-brand/10"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {extractingFile ? (
                          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-brand" />
                        ) : (
                          <UploadCloud className="h-4 w-4 shrink-0 text-brand" />
                        )}
                        <span className="truncate font-bold">
                          {extractingFile
                            ? `Extracting ${customFileName}...`
                            : customFileName
                              ? `Loaded: ${customFileName}`
                              : "Upload PDF, DOCX, TXT, or Photo (Max 5 MB)"}
                        </span>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-brand px-2.5 py-1 text-xs font-bold text-white">
                        <FileUp className="h-3 w-3" /> Browse
                      </span>
                    </button>
                  </div>
                </>
              )}

              {/* Question Count & Format */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="font-bold">Number of Questions</label>
                  <div className="mt-1 grid grid-cols-5 gap-1">
                    {CUSTOM_COUNTS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setCustomCount(c)}
                        className={`rounded-lg border py-1.5 font-bold ${
                          customCount === c
                            ? "border-brand bg-brand text-white"
                            : "bg-background text-muted-foreground"
                        }`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                </div>
                {aiExamModal === "custom" && (
                  <div>
                    <label className="font-bold">Question Type</label>
                    <select
                      value={customQType}
                      onChange={(e) =>
                        setCustomQType(e.target.value as "MCQ" | "Theory" | "all")
                      }
                      className="mt-1 w-full rounded-xl border bg-background px-3 py-1.5 font-semibold"
                    >
                      <option value="MCQ">Objective (MCQ)</option>
                      <option value="Theory">Theory / Essay</option>
                      <option value="all">Mixed (MCQ + Theory)</option>
                    </select>
                  </div>
                )}
              </div>

              {/* Timed vs Untimed */}
              <div className="grid gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setCustomMode("practice")}
                  className={`rounded-xl border px-3 py-2 font-bold ${
                    customMode === "practice"
                      ? "border-brand bg-brand/10 text-brand"
                      : "bg-background"
                  }`}
                >
                  Untimed Practice
                </button>
                <button
                  type="button"
                  onClick={() => setCustomMode("cbt")}
                  className={`rounded-xl border px-3 py-2 font-bold ${
                    customMode === "cbt"
                      ? "border-brand bg-brand-light text-brand"
                      : "bg-background"
                  }`}
                >
                  Timed Exam ({customDuration}m)
                </button>
              </div>

              {customMode === "cbt" && (
                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                  {DURATION_OPTIONS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setCustomDuration(m)}
                      className={`rounded-lg border py-1 text-xs font-bold ${
                        customDuration === m
                          ? "border-brand bg-brand text-white"
                          : "bg-background text-muted-foreground"
                      }`}
                    >
                      {m}m
                    </button>
                  ))}
                </div>
              )}

              {/* Explicit AI Tools Option (Decoupled from Timer!) */}
              <div className="flex items-center justify-between rounded-xl border bg-background px-3.5 py-2.5">
                <div>
                  <p className="font-bold">AI Exam Tools (Get Hint &amp; Tutor Link)</p>
                  <p className="text-xs text-muted-foreground">
                    {customAllowAi
                      ? "AI Socratic Hints & study tools enabled during this session"
                      : "No AI Tools — pure independent test until you submit"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCustomAllowAi((v) => !v)}
                  className={`rounded-lg px-3 py-1 text-xs font-extrabold ${
                    customAllowAi
                      ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  {customAllowAi ? "AI Tools On" : "No AI Tools"}
                </button>
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t px-5 py-3">
              <button
                type="button"
                onClick={() => setAiExamModal(null)}
                className="rounded-xl border px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  generatingAiExam ||
                  extractingFile ||
                  (aiExamModal === "weakness" && selectedWeakIds.length === 0)
                }
                onClick={() => void handleLaunchAiExam()}
                className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-extrabold text-white disabled:opacity-40"
              >
                {generatingAiExam && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {generatingAiExam ? "Generating Exam..." : "Build & Start Exam →"}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* SAVED THEORY MARKED SCRIPT REVIEW MODAL */}
      {historyScriptModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
          <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl">
            <div className="flex items-center justify-between border-b px-5 py-3.5">
              <div>
                <h3 className="font-heading text-sm font-extrabold">
                  Marked Theory Script — {historyScriptModal.title}
                </h3>
                <p className="text-xs text-muted-foreground">
                  Score: {historyScriptModal.scorePercent}%
                  {historyScriptModal.evaluation
                    ? ` (${historyScriptModal.evaluation.totalAwarded} / ${historyScriptModal.evaluation.totalMax} marks)`
                    : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {historyScriptModal.evaluation && (
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1 rounded-lg border bg-background px-2.5 py-1.5 text-xs font-bold hover:border-brand print:hidden"
                  >
                    <Printer className="h-3.5 w-3.5 text-brand" /> Print / PDF
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setHistoryScriptModal(null)}
                  className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
              {historyScriptModal.loading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="h-6 w-6 animate-spin text-brand" />
                </div>
              ) : !historyScriptModal.evaluation ? (
                <div className="rounded-xl border border-dashed p-6 text-center text-muted-foreground">
                  Detailed rubric breakdown was not saved for this older attempt.
                </div>
              ) : (
                <>
                  {historyScriptModal.evaluation.weaknesses.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 rounded-xl border bg-background p-3">
                      <span className="font-bold text-muted-foreground">Focus Topics:</span>
                      {historyScriptModal.evaluation.weaknesses.map((w) => (
                        <Link
                          key={w}
                          href={`/tutor?openSubject=${encodeURIComponent(
                            historyScriptModal.subject
                          )}&openTopic=${encodeURIComponent(w)}`}
                          className="rounded-md bg-brand-light px-2 py-0.5 font-bold text-brand hover:bg-brand hover:text-white"
                        >
                          {w}
                        </Link>
                      ))}
                    </div>
                  )}

                  {historyScriptModal.evaluation.questions.map((q) => (
                    <div key={q.id} className="rounded-xl border bg-background p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <span className="font-extrabold text-brand">
                            Question {q.questionNumber}
                          </span>
                          <div className="mt-1 text-sm font-semibold">
                            <MathMarkdown content={q.question} />
                          </div>
                        </div>
                        <span className="shrink-0 rounded-lg bg-brand-light px-2 py-1 font-extrabold text-brand">
                          {q.awarded} / {q.maxMarks} marks
                        </span>
                      </div>

                      {q.evaluation?.parts && q.evaluation.parts.length > 0 ? (
                        <div className="space-y-2">
                          {q.evaluation.parts.map((pt) => (
                            <div key={pt.id} className="rounded-lg border bg-card p-3 space-y-1">
                              <div className="flex items-center justify-between font-bold">
                                <span>Part {pt.label}</span>
                                <span className="text-brand">
                                  {pt.awarded} / {pt.maxMarks} marks
                                </span>
                              </div>
                              <MathMarkdown content={pt.feedback} />
                              {pt.modelAnswer && (
                                <details className="pt-1">
                                  <summary className="cursor-pointer font-bold text-brand">
                                    View Model Answer
                                  </summary>
                                  <div className="mt-1">
                                    <MathMarkdown content={pt.modelAnswer} />
                                  </div>
                                </details>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-muted-foreground">
                          {q.studentAnswer || "No response recorded."}
                        </p>
                      )}
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      <AdaptiveDiagnosticModal
        open={diagnosticOpen}
        onClose={() => setDiagnosticOpen(false)}
        levelLabel={studentLevelLabel}
        suggestedSubjects={
          studentSubjectChoices.length > 0
            ? studentSubjectChoices
            : examTrack.segment === "jss"
              ? ["Mathematics", "English", "Basic Science", "Social Studies", "Civic Education"]
              : examTrack.segment === "higher_ed"
                ? [profile?.discipline || "General Studies", "Research Methods", "Statistics"]
                : ["Mathematics", "English", "Biology", "Chemistry", "Physics", "Economics"]
        }
      />

      <CreatePeerChallengeModal
        open={createChallengeOpen}
        onClose={() => setCreateChallengeOpen(false)}
        levelLabel={studentLevelLabel}
        examConfig={examConfig}
        allowedNationalBoards={nationalExamOptions}
        suggestedSubjects={
          studentSubjectChoices.length > 0
            ? studentSubjectChoices
            : examTrack.segment === "jss"
              ? ["Mathematics", "English", "Basic Science", "Social Studies"]
              : examTrack.segment === "higher_ed"
                ? [profile?.discipline || "General Studies", "Research Methods"]
                : ["English", "Mathematics", "Biology", "Chemistry", "Physics", "Economics"]
        }
        onLaunchChallenge={(c) => {
          onStartCustomExam({
            examLabel: `Challenge #${c.code}`,
            subject: c.subject,
            mode: "cbt",
            durationMinutes: c.durationMinutes,
            allowAiTools: false,
            questions: c.questions,
            challengeCode: c.code,
          });
        }}
      />
    </div>
  );
}
