"use client";

import { Suspense, useEffect, useState, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import {
  Clock,
  Flag,
  ChevronLeft,
  ChevronRight,
  Layers,
  CheckCircle2,
  XCircle,
  Keyboard,
  Calculator,
  Maximize2,
  Minimize2,
  BookOpen,
  Bot,
  Send,
  Lock,
  Loader2,
  AlertCircle,
  ArrowLeft,
  Lightbulb,
  BookmarkPlus,
  Check,
  AlertTriangle,
  Award,
  X,
  ShieldCheck,
  RotateCcw,
  ArrowRight,
  GraduationCap,
  Eye,
  EyeOff,
  ZoomIn,
  Camera,
  DownloadCloud,
  Eraser,
  Gauge,
  StickyNote,
  Type,
} from "lucide-react";
import { useAuth } from "@/components/providers/app-providers";
import { callCloudFunction } from "@/lib/firebase/client";
import { MathMarkdown } from "@/components/ui/math-markdown";
import {
  ExamPrepHub,
  type StartCustomExamPayload,
  type StartStandardExamPayload,
} from "@/components/exam/exam-prep-hub";

const CbtCalculatorModal = dynamic(
  () => import("@/components/exam/cbt-calculator").then((m) => m.CbtCalculatorModal),
  { ssr: false }
);
const JambMarathonPanel = dynamic(
  () => import("@/components/exam/jamb-marathon-panel").then((m) => m.JambMarathonPanel),
  { ssr: false }
);
const ExamResultsDashboard = dynamic(
  () =>
    import("@/components/exam/exam-results-dashboard").then((m) => m.ExamResultsDashboard),
  { ssr: false }
);
const GuidedTutorSession = dynamic(
  () => import("@/components/tutor/guided-tutor-session").then((m) => m.GuidedTutorSession),
  { ssr: false }
);
import {
  startGuidedTutorSessionCall,
  type TutorSessionMeta,
} from "@/services/tutor-web-service";
import {
  useExamSessionStore,
  type ExamQuestionItem,
  type RagEvaluation,
} from "@/stores/use-exam-session-store";
import {
  applyChallengeQuestionTransforms,
  callCheckPracticeAnswer,
  callDetectQuestionSubjectTopic,
  callEvaluateExamBatch,
  callExamPrepHint,
  callGenerateCustomExam,
  callGradeTheoryBatch,
  callGradeTheoryRubric,
  callReportQuestionError,
  computeSessionWeightedScore,
  type QuestionErrorReportResult,
  computeTheoryMarks,
  hasTheoryResponse,
  type PersistedTheoryEvaluation,
  callStartPeerChallengeAttempt,
  callSubmitPeerChallengeScore,
  deleteOfflineExamPack,
  fetchMistakeVault,
  fetchPeerChallenge,
  fetchStudentInvitedChallenges,
  listOfflineExamPacks,
  saveOfflineExamPack,
  type MistakeVaultItem,
  type OfflineExamPack,
  type PeerChallengeItem,
  type PracticeAnswerCheckResult,
  callRecordScheduledExamSubmission,
  completeExamSessionRecord,
  createExamSessionRecord,
  fetchExamConfigMap,
  fetchRecentExamSessions,
  fetchStudentScheduledExams,
  fetchStudentScopedExamBanks,
  fetchStudentStrengthsAndWeaknesses,
  loadRealExamQuestions,
  saveMissedExamQuestionsDeck,
  type ExamConfigMap,
  type ExamSessionHistoryItem,
  type ScheduledExamItem,
  type ScopedExamBank,
  type StudentWeaknessItem,
} from "@/services/exam-web-service";
import {
  fetchStudentSyllabuses,
  type StudentSyllabusInstance,
} from "@/services/syllabus-tutor-web-service";
import { completeStudyPlannerTask } from "@/services/learning-web-service";

const OPTION_KEYS = ["A", "B", "C", "D", "E"];
const THEORY_SYMBOLS = [
  { label: "^", insert: "^" },
  { label: "_", insert: "_" },
  { label: "→", insert: " → " },
  { label: "⇌", insert: " ⇌ " },
  { label: "Δ", insert: "Δ" },
  { label: "√", insert: "√(" },
  { label: "π", insert: "π" },
  { label: "θ", insert: "θ" },
  { label: "°", insert: "°" },
  { label: "≤", insert: " ≤ " },
  { label: "≥", insert: " ≥ " },
  { label: "×", insert: " × " },
  { label: "$math$", insert: "$x$" },
];

type ExamStage = "hub" | "preparing" | "exam" | "results" | "marathon";
type NavFilter = "all" | "flagged" | "unanswered" | "missed";

function cleanOptionDisplay(raw: string): string {
  return String(raw || "")
    .trim()
    .replace(/^[A-Ea-e]\s*[.):]\s*/, "")
    .replace(/^[A-Ea-e]\s+-\s+/, "")
    .trim();
}

function formatClock(totalSec: number): string {
  const m = String(Math.floor(totalSec / 60)).padStart(2, "0");
  const s = String(totalSec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function ExamPrepCbtPageInner() {
  const searchParams = useSearchParams();
  const { firebaseUser, profile, loading: authLoading } = useAuth();
  const {
    examType,
    subject,
    mode,
    allowAiTools,
    focusMode,
    questions,
    currentIdx,
    mcqAnswers,
    theoryAnswers,
    theoryPartAnswers,
    eliminatedOptions,
    questionTimings,
    ragEvaluations,
    flagged,
    secondsLeft,
    elapsedSeconds,
    durationMinutes,
    scratchpadNotes,
    submitted,
    activeSessionDocId,
    activeScheduledExamId,
    activeChallengeCode,
    activeChallengeRules,
    tabSwitchCount,
    sessionLabel,
    setConfig,
    setFocusMode,
    startSession,
    incrementTabSwitch,
    clearQuestions,
    setCurrentIdx,
    selectMcqAnswer,
    recordPracticeAttempt,
    clearMcqAnswerForRetry,
    toggleEliminatedOption,
    patchQuestionCorrectAnswer,
    applyBatchEvaluations,
    practiceAttempts,
    setTheoryAnswer,
    setTheoryPartAnswer,
    setRagEvaluation,
    applyRagEvaluations,
    clearMcqAnswer,
    setScratchpadNotes,
    toggleFlag,
    tickSecond,
    submitSession,
  } = useExamSessionStore();

  const [stage, setStage] = useState<ExamStage>("hub");
  const [examConfig, setExamConfig] = useState<ExamConfigMap>({});
  const [configLoading, setConfigLoading] = useState(true);
  const [history, setHistory] = useState<ExamSessionHistoryItem[]>([]);
  const [strengths, setStrengths] = useState<StudentWeaknessItem[]>([]);
  const [weaknesses, setWeaknesses] = useState<StudentWeaknessItem[]>([]);
  const [scopedBanks, setScopedBanks] = useState<ScopedExamBank[]>([]);
  const [scheduledExams, setScheduledExams] = useState<ScheduledExamItem[]>([]);
  const [invitedChallenges, setInvitedChallenges] = useState<PeerChallengeItem[]>([]);
  const [syllabuses, setSyllabuses] = useState<StudentSyllabusInstance[]>([]);
  const [mistakeVault, setMistakeVault] = useState<MistakeVaultItem[]>([]);
  const [offlinePacks, setOfflinePacks] = useState<OfflineExamPack[]>([]);
  const [loadingHub, setLoadingHub] = useState(true);
  const [startingExam, setStartingExam] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [passageFontSize, setPassageFontSize] = useState<"sm" | "base" | "lg">("sm");
  const [passageCollapsed, setPassageCollapsed] = useState(false);
  const [zoomedImageUrl, setZoomedImageUrl] = useState<string | null>(null);
  const [handwritingPreview, setHandwritingPreview] = useState<Record<string, string>>({});
  const [savedOfflineNotice, setSavedOfflineNotice] = useState(false);
  const handwritingFileRef = useRef<HTMLInputElement | null>(null);

  // "Getting Ready..." Interstitial state
  const [preparingMeta, setPreparingMeta] = useState<{
    title: string;
    subtitle: string;
    modeBadge: string;
    aiNote: string;
  } | null>(null);

  // Stage 2 Exam Room UI state
  const [calcOpen, setCalcOpen] = useState(false);
  const [scratchpadOpen, setScratchpadOpen] = useState(false);
  const [milestoneNotice, setMilestoneNotice] = useState<string | null>(null);
  const [confidenceTags, setConfidenceTags] = useState<Record<string, "sure" | "guessing">>({});
  const firedMilestonesRef = useRef<Set<number>>(new Set());
  const [gradingRag, setGradingRag] = useState(false);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [navFilter, setNavFilter] = useState<NavFilter>("all");
  const [reviewMissedOnly, setReviewMissedOnly] = useState(false);
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [exitModalOpen, setExitModalOpen] = useState(false);
  const [autoSubmitNotice, setAutoSubmitNotice] = useState(false);
  const [submitSyncError, setSubmitSyncError] = useState<string | null>(null);
  const [retryingSync, setRetryingSync] = useState(false);
  const pendingSyncRef = useRef<(() => Promise<void>) | null>(null);
  const [savedCardIds, setSavedCardIds] = useState<Record<string, boolean>>({});
  const [savingCardId, setSavingCardId] = useState<string | null>(null);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportNote, setReportNote] = useState("");
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportResult, setReportResult] = useState<QuestionErrorReportResult | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);

  // Centered Socratic Hint Popup Modal (replaces inline drawer!)
  const [hintModal, setHintModal] = useState<{
    questionNumber: number;
    topic: string;
    body: string;
    loading: boolean;
  } | null>(null);

  // Practice-mode answer check popup (1 retry max, practice mode only)
  const [practiceFeedback, setPracticeFeedback] = useState<{
    questionId: string;
    chosenLetter: string;
    loading: boolean;
    result: PracticeAnswerCheckResult | null;
    isLast: boolean;
  } | null>(null);

  // Embedded AI Tutor popup (auto-detected subject/topic, read-only)
  const [tutorModal, setTutorModal] = useState<{
    phase: "detecting" | "confirm" | "starting" | "session";
    subject: string;
    topic: string;
    focusNote: string;
    questionText: string;
    session: TutorSessionMeta | null;
    error: string | null;
  } | null>(null);

  const autoSubmittedRef = useRef(false);
  const handledDeepLinkRef = useRef<string | null>(null);
  const linkedStudyTaskRef = useRef<{
    goalId: string;
    taskId: string;
    subject: string;
    title: string;
  } | null>(null);

  // 1. Load exam_config
  useEffect(() => {
    let active = true;
    setConfigLoading(true);
    fetchExamConfigMap()
      .then((map) => {
        if (active) setExamConfig(map);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setConfigLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // 2. Load Hub metrics (History, Strengths & Weaknesses, Scoped Banks, Scheduled Exams, Syllabuses)
  const refreshHubData = useCallback(async () => {
    if (!firebaseUser) {
      setHistory([]);
      setStrengths([]);
      setWeaknesses([]);
      setScopedBanks([]);
      setScheduledExams([]);
      setSyllabuses([]);
      setLoadingHub(false);
      return;
    }
    setLoadingHub(true);
    try {
      const [hist, sw, banks, sched, invites, syls, vault] = await Promise.all([
        fetchRecentExamSessions(firebaseUser.uid),
        fetchStudentStrengthsAndWeaknesses(firebaseUser.uid),
        fetchStudentScopedExamBanks(firebaseUser.uid, profile?.institutionId),
        fetchStudentScheduledExams(firebaseUser.uid),
        fetchStudentInvitedChallenges(firebaseUser.uid),
        fetchStudentSyllabuses(firebaseUser.uid).catch(() => [] as StudentSyllabusInstance[]),
        fetchMistakeVault(firebaseUser.uid),
      ]);
      setHistory(hist);
      setStrengths(sw.strengths);
      setWeaknesses(sw.weaknesses);
      setScopedBanks(banks);
      setScheduledExams(sched);
      setInvitedChallenges(invites);
      setSyllabuses(syls);
      setMistakeVault(vault);
      setOfflinePacks(listOfflineExamPacks());
    } catch (err) {
      setStartError(
        err instanceof Error
          ? err.message
          : "Could not refresh your exam hub data. Please try again."
      );
    } finally {
      setLoadingHub(false);
    }
  }, [firebaseUser, profile?.institutionId]);

  useEffect(() => {
    void refreshHubData();
  }, [refreshHubData]);

  const currentQuestion = questions[currentIdx] || null;
  const activeExamLabel = sessionLabel || `${examType} ${subject}`.trim();

  // Compute answered / flagged / missed indices
  const stats = useMemo(() => {
    let answeredCount = 0;
    let flaggedCount = 0;
    const missedIndices: number[] = [];

    questions.forEach((q, idx) => {
      const hasAnswer =
        q.type === "mcq"
          ? Boolean(mcqAnswers[q.id])
          : hasTheoryResponse(q, theoryAnswers, theoryPartAnswers, handwritingPreview);
      if (hasAnswer) answeredCount++;
      if (flagged[q.id]) flaggedCount++;

      if (submitted) {
        if (q.type === "mcq") {
          const picked = (mcqAnswers[q.id] || "").toUpperCase();
          if (!picked || picked !== q.correctAnswer.toUpperCase()) {
            missedIndices.push(idx);
          }
        } else {
          const rag = ragEvaluations[q.id];
          if (!rag?.is_correct) {
            missedIndices.push(idx);
          }
        }
      }
    });

    return {
      answeredCount,
      unansweredCount: Math.max(0, questions.length - answeredCount),
      flaggedCount,
      missedIndices,
    };
  }, [
    questions,
    mcqAnswers,
    theoryAnswers,
    theoryPartAnswers,
    handwritingPreview,
    flagged,
    submitted,
    ragEvaluations,
  ]);

  // 3. Submit handler (shared by manual confirm & CBT 00:00 auto-submit)
  const executeSubmitExam = useCallback(
    async (triggeredByTimer = false) => {
      if (submitted) return;
      submitSession();
      setSubmitModalOpen(false);
      setFocusMode(false);
      setHintModal(null);
      setReviewMissedOnly(false);
      setNavFilter("all");
      if (triggeredByTimer) setAutoSubmitNotice(true);

      const mcqList = questions.filter((q) => q.type === "mcq");
      const resolvedAnswerById = new Map<string, string>();
      mcqList.forEach((q) => {
        if (q.correctAnswer.trim()) {
          resolvedAnswerById.set(q.id, q.correctAnswer.trim().toUpperCase());
        }
      });

      const needsAiBatchEval = mcqList.some((q) => !q.correctAnswer.trim());
      if (needsAiBatchEval && mcqList.length > 0) {
        setPreparingMeta({
          title: "AI Chief Examiner Grading...",
          subtitle: `Evaluating ${mcqList.length} objective question(s) with full diagram, table, passage, and chain context`,
          modeBadge: "Context-Aware AI Assessment",
          aiNote:
            "Akeko+ AI inspects shared exhibits and preceding chained questions to verify every answer accurately.",
        });
        setStage("preparing");
        try {
          const batchRes = await callEvaluateExamBatch({
            examType,
            subject,
            persistCache: true,
            items: mcqList.map((q) => ({
              id: q.id,
              firestoreDocId: q.id,
              subject,
              questionNumber: q.questionNumber,
              question: q.question,
              options: q.options,
              chosenLetter: mcqAnswers[q.id] || "",
              correctAnswer: q.correctAnswer || undefined,
              explanation: q.explanation,
              topic: q.topic,
              instruction: q.instruction,
              passage: q.passage,
              mediaUrl: q.imageUrl,
              stimulusId: q.stimulusId,
              stimulusType: q.stimulusType,
              stimulusTitle: q.stimulusTitle,
              precedingChain: q.precedingChain,
            })),
          });
          applyBatchEvaluations(
            batchRes.results.map((r) => ({
              id: r.id,
              correctAnswer: r.correctAnswer,
              explanation: r.explanation,
              topic: r.topic,
            }))
          );
          batchRes.results.forEach((r) => {
            if (r.correctAnswer) {
              resolvedAnswerById.set(r.id, r.correctAnswer.toUpperCase());
            }
          });
        } catch {
          // Proceed to results even if offline/timeout
        } finally {
          setPreparingMeta(null);
        }
      }

      const mergedRagEvaluations: Record<string, RagEvaluation> = { ...ragEvaluations };
      const theoryList = questions.filter((q) => q.type === "theory");
      const ungradedAnsweredTheory = theoryList.filter(
        (q) =>
          !mergedRagEvaluations[q.id] &&
          hasTheoryResponse(q, theoryAnswers, theoryPartAnswers, handwritingPreview)
      );

      if (ungradedAnsweredTheory.length > 0) {
        setPreparingMeta({
          title: "AI Chief Examiner Grading Written Scripts...",
          subtitle: `Scoring ${ungradedAnsweredTheory.length} written theory question(s) against marking rubrics with partial credit`,
          modeBadge: "Weighted Rubric Grading",
          aiNote:
            "Akeko+ AI evaluates every sub-part, diagram, table, chain dependency, and handwritten working photo.",
        });
        setStage("preparing");
        try {
          const batchTheoryRes = await callGradeTheoryBatch({
            examType,
            subject,
            items: ungradedAnsweredTheory.map((q) => {
              const hasSubParts = Boolean(q.subQuestions && q.subQuestions.length > 0);
              return {
                id: q.id,
                question: q.question,
                subject,
                examType,
                instruction: q.instruction,
                passage: q.passage,
                imageUrl: q.imageUrl,
                stimulusTitle: q.stimulusTitle,
                precedingChain: q.precedingChain,
                subQuestions: hasSubParts ? q.subQuestions : undefined,
                answersByPart: hasSubParts ? theoryPartAnswers[q.id] || {} : undefined,
                userAnswer: (theoryAnswers[q.id] || "").trim() || undefined,
                handwritingImageDataUrl: handwritingPreview[q.id] || undefined,
              };
            }),
          });
          if (batchTheoryRes?.results) {
            Object.entries(batchTheoryRes.results).forEach(([qId, evalData]) => {
              mergedRagEvaluations[qId] = evalData;
            });
            applyRagEvaluations(batchTheoryRes.results);
          }
        } catch {
          // Proceed cleanly to results even if offline/timeout
        } finally {
          setPreparingMeta(null);
        }
      }

      const weighted = computeSessionWeightedScore({
        questions,
        mcqAnswers,
        resolvedAnswerById,
        ragEvaluations: mergedRagEvaluations,
      });

      const totalCorrect = weighted.earnedMarks;
      const safeTotal = weighted.maxMarks;

      let theoryEvaluationPayload: PersistedTheoryEvaluation | null = null;
      if (theoryList.length > 0) {
        const weaknessSet = new Set<string>();
        const persistedQuestions = theoryList.map((q, idx) => {
          const evalData = mergedRagEvaluations[q.id] || null;
          if (evalData?.weaknesses) {
            evalData.weaknesses.forEach((w) => {
              if (w.trim()) weaknessSet.add(w.trim());
            });
          } else if ((!evalData || !evalData.is_correct) && q.topic) {
            weaknessSet.add(q.topic);
          }
          const marks = computeTheoryMarks(q, evalData || undefined);
          return {
            id: q.id,
            questionNumber: q.questionNumber ?? idx + 1,
            question: q.question,
            topic: q.topic || subject,
            studentAnswer: (theoryAnswers[q.id] || "").trim(),
            partAnswers: theoryPartAnswers[q.id] || undefined,
            evaluation: evalData,
            awarded: marks.earned,
            maxMarks: marks.max,
          };
        });
        theoryEvaluationPayload = {
          totalAwarded: weighted.theoryEarned,
          totalMax: Math.max(1, weighted.theoryMax),
          percentage: Math.round(
            (weighted.theoryEarned / Math.max(1, weighted.theoryMax)) * 100
          ),
          weaknesses: Array.from(weaknessSet).slice(0, 10),
          questions: persistedQuestions,
        };
      }

      const runResultSync = async () => {
        const failedSteps: string[] = [];
        if (firebaseUser && activeSessionDocId) {
          try {
            await completeExamSessionRecord({
              sessionId: activeSessionDocId,
              correct: totalCorrect,
              total: safeTotal,
              timeSpentSeconds: elapsedSeconds,
              uid: firebaseUser.uid,
              subject,
              theoryEvaluation: theoryEvaluationPayload,
            });
          } catch (err) {
            console.error("[exam-prep] completeExamSessionRecord failed:", err);
            failedSteps.push("session score");
          }
        }

        if (firebaseUser && activeScheduledExamId) {
          try {
            await callRecordScheduledExamSubmission({
              scheduledExamId: activeScheduledExamId,
              correct: totalCorrect,
              total: safeTotal,
              elapsedSeconds,
              sessionId: activeSessionDocId,
            });
          } catch (err) {
            console.error("[exam-prep] callRecordScheduledExamSubmission failed:", err);
            failedSteps.push("assigned exam submission");
          }
        }

        if (firebaseUser && activeChallengeCode) {
          try {
            await callSubmitPeerChallengeScore({
              code: activeChallengeCode,
              correct: totalCorrect,
              total: safeTotal,
              elapsedSeconds,
              tabSwitches: tabSwitchCount,
            });
          } catch (err) {
            console.error("[exam-prep] callSubmitPeerChallengeScore failed:", err);
            failedSteps.push("challenge leaderboard score");
          }
        }

        if (firebaseUser && linkedStudyTaskRef.current) {
          const linked = linkedStudyTaskRef.current;
          try {
            await completeStudyPlannerTask({
              uid: firebaseUser.uid,
              goalId: linked.goalId,
              taskId: linked.taskId,
              subject: linked.subject || subject || "Study",
              title: linked.title || `${subject || "Study"} Practice CBT`,
              durationMinutes: Math.max(5, Math.round(elapsedSeconds / 60)),
              activityType: "pastQuestions",
              score: Math.round((totalCorrect / safeTotal) * 100),
            });
            linkedStudyTaskRef.current = null;
          } catch (err) {
            console.error("[exam-prep] completeStudyPlannerTask failed:", err);
            failedSteps.push("study planner check-off");
          }
        }

        if (failedSteps.length > 0) {
          pendingSyncRef.current = runResultSync;
          setSubmitSyncError(
            `Your results are shown below, but syncing ${failedSteps.join(", ")} failed. Click Retry Sync to save your score.`
          );
        } else {
          pendingSyncRef.current = null;
          setSubmitSyncError(null);
        }
      };

      setSubmitSyncError(null);
      await runResultSync();

      setStage("results");
      void refreshHubData();
    },
    [
      submitted,
      submitSession,
      setFocusMode,
      firebaseUser,
      activeSessionDocId,
      activeScheduledExamId,
      activeChallengeCode,
      tabSwitchCount,
      questions,
      mcqAnswers,
      theoryAnswers,
      theoryPartAnswers,
      handwritingPreview,
      ragEvaluations,
      elapsedSeconds,
      refreshHubData,
      examType,
      subject,
      applyBatchEvaluations,
      applyRagEvaluations,
    ]
  );

  // Track tab-switch integrity when coordinator enforces Proctored Focus Mode
  useEffect(() => {
    if (stage !== "exam" || submitted || !activeChallengeRules?.enforceFocusMode) return;
    const onVisChange = () => {
      if (document.hidden) {
        incrementTabSwitch();
      }
    };
    document.addEventListener("visibilitychange", onVisChange);
    return () => document.removeEventListener("visibilitychange", onVisChange);
  }, [stage, submitted, activeChallengeRules?.enforceFocusMode, incrementTabSwitch]);

  // 4. Wall-clock timer tick + background-tab resync + beforeunload exit guard
  useEffect(() => {
    if (stage !== "exam" || submitted || questions.length === 0) return;
    const id = setInterval(() => tickSecond(), 1000);
    const onVis = () => {
      if (!document.hidden) tickSecond();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [stage, submitted, questions.length, tickSecond]);

  // Warn user before accidental refresh / tab close during active Timed CBT
  useEffect(() => {
    if (stage !== "exam" || mode !== "cbt" || submitted || questions.length === 0) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "Your timed exam is currently in progress. Leaving now may interrupt your session.";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [stage, mode, submitted, questions.length]);

  // Non-blocking milestone countdown notices at 10m, 5m, and 1m remaining in CBT mode
  useEffect(() => {
    if (stage !== "exam" || mode !== "cbt" || submitted || questions.length === 0) {
      firedMilestonesRef.current.clear();
      setMilestoneNotice(null);
      return;
    }
    const milestones: Array<{ sec: number; msg: string }> = [
      { sec: 600, msg: "10 minutes remaining — review your pacing and flagged items." },
      { sec: 300, msg: "5 minutes remaining — start finalizing unanswered questions." },
      { sec: 60, msg: "1 minute remaining — exam will auto-submit at 00:00." },
    ];
    for (const m of milestones) {
      if (
        secondsLeft <= m.sec &&
        secondsLeft > m.sec - 5 &&
        !firedMilestonesRef.current.has(m.sec)
      ) {
        firedMilestonesRef.current.add(m.sec);
        setMilestoneNotice(m.msg);
      }
    }
  }, [stage, mode, submitted, questions.length, secondsLeft]);

  // 5. Auto-submit when Timed CBT reaches 00:00
  useEffect(() => {
    if (
      stage === "exam" &&
      mode === "cbt" &&
      !submitted &&
      questions.length > 0 &&
      secondsLeft === 0 &&
      !autoSubmittedRef.current
    ) {
      autoSubmittedRef.current = true;
      void executeSubmitExam(true);
    }
  }, [stage, mode, submitted, questions.length, secondsLeft, executeSubmitExam]);

  // Helper: indices visible in review/navigation
  const visibleReviewIndices = useMemo(() => {
    if (submitted && reviewMissedOnly) {
      return stats.missedIndices;
    }
    return questions.map((_, idx) => idx);
  }, [submitted, reviewMissedOnly, stats.missedIndices, questions]);

  const navigateStep = useCallback(
    (delta: 1 | -1) => {
      if (submitted && reviewMissedOnly && visibleReviewIndices.length > 0) {
        const pos = visibleReviewIndices.indexOf(currentIdx);
        const nextPos = Math.max(
          0,
          Math.min(visibleReviewIndices.length - 1, (pos === -1 ? 0 : pos) + delta)
        );
        setCurrentIdx(visibleReviewIndices[nextPos]);
      } else {
        setCurrentIdx(currentIdx + delta);
      }
      setHintModal(null);
      setRoomError(null);
    },
    [submitted, reviewMissedOnly, visibleReviewIndices, currentIdx, setCurrentIdx]
  );

  // Option pick handler: Practice mode => instant AI answer check popup with a single retry
  const handleMcqPick = useCallback(
    async (q: ExamQuestionItem, letter: string) => {
      if (submitted || practiceFeedback) return;
      const instantPracticeAllowed =
        mode === "practice" &&
        q.type === "mcq" &&
        (!activeChallengeRules || activeChallengeRules.showInstantFeedback);
      if (!instantPracticeAllowed) {
        selectMcqAnswer(q.id, letter);
        return;
      }
      const rawCorrect = q.correctAnswer.trim().toUpperCase();
      const correctLetter = /^[A-E]/.test(rawCorrect) ? rawCorrect.charAt(0) : "";
      const currentPicked = (mcqAnswers[q.id] || "").trim().toUpperCase();
      const alreadyCorrect =
        Boolean(currentPicked) && Boolean(correctLetter) && currentPicked === correctLetter;
      if ((practiceAttempts[q.id] || 0) >= 2 || alreadyCorrect) return;

      const attempt = recordPracticeAttempt(q.id, letter);
      const isLast = questions.findIndex((x) => x.id === q.id) === questions.length - 1;
      setPracticeFeedback({
        questionId: q.id,
        chosenLetter: letter,
        loading: true,
        result: null,
        isLast,
      });

      const isCorrectLocal = Boolean(correctLetter) && letter === correctLetter;
      const canRetryLocal = !isCorrectLocal && attempt === 1;
      try {
        const result = await callCheckPracticeAnswer({
          question: q.question,
          subject,
          examType,
          questionDocId: q.id,
          topic: q.topic,
          options: q.options,
          chosenLetter: letter,
          correctLetter: correctLetter || undefined,
          attemptNumber: attempt,
          explanation: q.explanation,
          instruction: q.instruction,
          passage: q.passage,
          imageUrl: q.imageUrl,
          questionNumber: q.questionNumber,
          stimulusId: q.stimulusId,
          stimulusTitle: q.stimulusTitle,
          stimulusType: q.stimulusType,
          precedingChain: q.precedingChain,
        });
        if (
          result.resolvedCorrectLetter &&
          result.resolvedCorrectLetter !== correctLetter
        ) {
          patchQuestionCorrectAnswer(
            q.id,
            result.resolvedCorrectLetter,
            result.resolvedExplanation,
            result.resolvedTopic
          );
        }
        setPracticeFeedback((prev) => (prev ? { ...prev, loading: false, result } : prev));
      } catch {
        const fallback: PracticeAnswerCheckResult = {
          isCorrect: isCorrectLocal,
          canRetry: canRetryLocal,
          attemptNumber: attempt,
          headline: isCorrectLocal
            ? "Correct!"
            : canRetryLocal
              ? "Not Quite Right — You Have 1 Retry!"
              : correctLetter
                ? `Incorrect — Correct Answer is ${correctLetter}`
                : "Attempt Recorded",
          comment: isCorrectLocal
            ? q.explanation || "Well done — that is the right answer."
            : canRetryLocal
              ? "That option isn't right. Re-read the question carefully and try once more."
              : correctLetter
                ? `The correct answer is **${correctLetter}**.${
                    q.explanation ? `\n\n${q.explanation}` : ""
                  }`
                : q.explanation || "Review this concept with AI Tutor or continue to the next question.",
        };
        setPracticeFeedback((prev) =>
          prev ? { ...prev, loading: false, result: fallback } : prev
        );
      }
    },
    [
      submitted,
      practiceFeedback,
      mode,
      activeChallengeRules,
      selectMcqAnswer,
      mcqAnswers,
      practiceAttempts,
      recordPracticeAttempt,
      patchQuestionCorrectAnswer,
      questions,
      subject,
    ]
  );

  // 6. Keyboard shortcuts (active only in Stage 2 Exam Room without open modals)
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (
        stage !== "exam" ||
        submitModalOpen ||
        exitModalOpen ||
        hintModal ||
        practiceFeedback ||
        tutorModal ||
        reportModalOpen
      ) {
        return;
      }
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (!currentQuestion) return;
      const key = e.key.toUpperCase();
      if (
        !submitted &&
        currentQuestion.type === "mcq" &&
        OPTION_KEYS.slice(0, currentQuestion.options.length).includes(key)
      ) {
        void handleMcqPick(currentQuestion, key);
      } else if (key === "N" || e.key === "ArrowRight") {
        navigateStep(1);
      } else if (key === "P" || e.key === "ArrowLeft") {
        if (submitted || !activeChallengeRules?.lockNavigation) {
          navigateStep(-1);
        }
      } else if (key === "R") {
        toggleFlag(currentQuestion.id);
      } else if (key === "C") {
        setCalcOpen((v) => !v);
      } else if (key === "S") {
        setScratchpadOpen((v) => !v);
      } else if (key === "F") {
        setFocusMode(!focusMode);
      }
    },
    [
      stage,
      submitModalOpen,
      exitModalOpen,
      hintModal,
      practiceFeedback,
      tutorModal,
      reportModalOpen,
      currentQuestion,
      submitted,
      activeChallengeRules,
      handleMcqPick,
      navigateStep,
      toggleFlag,
      setFocusMode,
      focusMode,
    ]
  );

  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  // ==================== STAGE 1 LAUNCH HANDLERS WITH "GETTING READY..." TRANSITION ====================

  async function handleStartStandardExam(payload: StartStandardExamPayload) {
    if (!firebaseUser) return;
    setStartingExam(true);
    setStartError(null);
    setRoomError(null);
    setHintModal(null);
    setAutoSubmitNotice(false);
    autoSubmittedRef.current = false;

    const label = payload.scopedBank
      ? `${payload.scopedBank.title} · ${payload.subject}`
      : `${payload.examType} ${payload.subject}${
          payload.year !== "all" ? ` (${payload.year})` : ""
        }`;

    setPreparingMeta({
      title: label,
      subtitle: `${payload.questionCount} questions · ${
        payload.mode === "cbt" ? `${payload.durationMinutes} min Timed CBT` : "Untimed Practice"
      }`,
      modeBadge: payload.mode === "cbt" ? "Timed CBT Simulation" : "Study Practice",
      aiNote: payload.allowAiTools
        ? "Socratic Hints & Study Tools enabled for this exam."
        : "Strict exam conditions — AI tools unlock after submission.",
    });
    setStage("preparing");

    try {
      const minTransition = delay(1400);
      let loadedQuestions: ExamQuestionItem[] = [];

      if (payload.scopedBank) {
        loadedQuestions = payload.scopedBank.questions;
      } else {
        const res = await loadRealExamQuestions({
          examType: payload.examType,
          subject: payload.subject,
          year: payload.year,
          questionType: payload.questionTypeFilter,
          limitCount: payload.questionCount,
        });
        loadedQuestions = res.questions;
      }

      if (loadedQuestions.length === 0) {
        setStage("hub");
        setStartError(
          `No questions matched ${payload.examType} · ${payload.subject} (${
            payload.year === "all" ? "All Years" : payload.year
          }). Try "All Available Years" or another question format.`
        );
        return;
      }

      let sessionDocId: string | null = null;
      try {
        sessionDocId = await createExamSessionRecord({
          uid: firebaseUser.uid,
          examType: payload.examType,
          subject: payload.subject,
          questionCount: loadedQuestions.length,
          mode: payload.mode,
          year: payload.year,
          questionType: payload.questionTypeFilter,
        });
      } catch {
        // Non-blocking
      }

      await minTransition;

      setConfig({
        examType: payload.examType,
        subject: payload.subject,
        year: payload.year,
        mode: payload.mode,
        questionTypeFilter: payload.questionTypeFilter,
        questionCount: loadedQuestions.length,
        durationMinutes: payload.durationMinutes,
        allowAiTools: payload.allowAiTools,
      });

      startSession(loadedQuestions, payload.durationMinutes, sessionDocId, label, {
        allowAiTools: payload.allowAiTools,
        scheduledExamId: null,
      });
      setNavFilter("all");
      setReviewMissedOnly(false);
      setStage("exam");
    } catch (err: unknown) {
      setStage("hub");
      setStartError(
        err instanceof Error
          ? err.message
          : "Could not load exam questions. Please try again."
      );
    } finally {
      setStartingExam(false);
      setPreparingMeta(null);
    }
  }

  async function handleStartCustomExam(payload: StartCustomExamPayload) {
    if (!firebaseUser) return;
    setStartError(null);
    setRoomError(null);
    setHintModal(null);
    setAutoSubmitNotice(false);
    autoSubmittedRef.current = false;

    setPreparingMeta({
      title: payload.examLabel,
      subtitle: `${payload.questions.length} questions · ${
        payload.mode === "cbt" ? `${payload.durationMinutes} min Timed Exam` : "Untimed Practice"
      }`,
      modeBadge: payload.mode === "cbt" ? "Timed Exam" : "Study Practice",
      aiNote: payload.allowAiTools
        ? "Socratic Hints & Study Tools enabled for this exam."
        : "Strict exam conditions — AI tools unlock after submission.",
    });
    setStage("preparing");

    const minTransition = delay(1400);
    const derivedExamType = payload.examLabel.includes("Weakness")
      ? "DRILL"
      : payload.examLabel.includes("Syllabus")
        ? "SYLLABUS"
        : payload.scheduledExamId
          ? "ASSIGNED"
          : "CUSTOM";

    let sessionDocId: string | null = null;
    try {
      sessionDocId = await createExamSessionRecord({
        uid: firebaseUser.uid,
        examType: derivedExamType,
        subject: payload.subject,
        questionCount: payload.questions.length,
        mode: payload.mode,
        year: "all",
        questionType: "MCQ",
      });
    } catch {
      // Non-blocking
    }

    await minTransition;

    setConfig({
      examType: derivedExamType,
      subject: payload.subject,
      year: "all",
      mode: payload.mode,
      questionTypeFilter: "MCQ",
      questionCount: payload.questions.length,
      durationMinutes: payload.durationMinutes,
      allowAiTools: payload.allowAiTools,
    });

    startSession(payload.questions, payload.durationMinutes, sessionDocId, payload.examLabel, {
      allowAiTools: payload.allowAiTools,
      scheduledExamId: payload.scheduledExamId ?? null,
      challengeCode: payload.challengeCode ?? null,
      challengeRules: payload.challengeRules ?? null,
    });
    setNavFilter("all");
    setReviewMissedOnly(false);
    setPreparingMeta(null);
    setStage("exam");
  }

  const handleStartScheduledExam = useCallback(
    async (exam: ScheduledExamItem) => {
      if (!firebaseUser) return;
      const now = Date.now();
      if (exam.availableFromMs > now) {
        setStartError("This scheduled exam has not opened yet.");
        return;
      }
      if (exam.availableUntilMs > 0 && exam.availableUntilMs < now) {
        setStartError("The time window for this scheduled exam has closed.");
        return;
      }

      setStartingExam(true);
      setStartError(null);
      setRoomError(null);
      setHintModal(null);
      setAutoSubmitNotice(false);
      autoSubmittedRef.current = false;

      const isTimed = exam.pacingMode === "timed_cbt";
      setPreparingMeta({
        title: `${exam.title} · ${exam.subject}`,
        subtitle: `Assigned by ${exam.sourceLabel} · ${exam.questionCount} questions`,
        modeBadge: isTimed ? `Timed CBT (${exam.durationMinutes}m)` : "AI-Assisted Exam",
        aiNote: exam.allowAiTools
          ? "Full AI exam helpers (Socratic Hints & Tutor) are enabled by your coordinator."
          : "Strict Timed Exam — AI hints are locked until submission.",
      });
      setStage("preparing");

      try {
        const minTransition = delay(1500);
        let loadedQs = exam.questions;

        if (loadedQs.length === 0) {
          const board = exam.examBoardSource && exam.examBoardSource !== "CUSTOM_BANK"
            ? exam.examBoardSource
            : "JAMB";
          const res = await loadRealExamQuestions({
            examType: board,
            subject: exam.subject,
            limitCount: exam.questionCount || 20,
          });
          loadedQs = res.questions;
        }

        if (loadedQs.length === 0) {
          setStage("hub");
          setStartError(
            `No questions were available for scheduled exam "${exam.title}". Please inform ${exam.sourceLabel}.`
          );
          return;
        }

        let sessionDocId: string | null = null;
        try {
          sessionDocId = await createExamSessionRecord({
            uid: firebaseUser.uid,
            examType: exam.sourceType === "institution" ? "SCHOOL_EXAM" : "PARENT_EXAM",
            subject: exam.subject,
            questionCount: loadedQs.length,
            mode: isTimed ? "cbt" : "practice",
            year: exam.term || "all",
            questionType: "all",
          });
        } catch {
          // Non-blocking
        }

        await minTransition;

        setConfig({
          examType: exam.sourceType === "institution" ? "SCHOOL_EXAM" : "PARENT_EXAM",
          subject: exam.subject,
          year: exam.term || "all",
          mode: isTimed ? "cbt" : "practice",
          questionTypeFilter: "all",
          questionCount: loadedQs.length,
          durationMinutes: exam.durationMinutes,
          allowAiTools: exam.allowAiTools,
        });

        startSession(loadedQs, exam.durationMinutes, sessionDocId, `${exam.title}`, {
          allowAiTools: exam.allowAiTools,
          scheduledExamId: exam.id,
        });
        setNavFilter("all");
        setReviewMissedOnly(false);
        setStage("exam");
      } catch (err) {
        setStage("hub");
        setStartError(
          err instanceof Error ? err.message : "Could not launch scheduled exam."
        );
      } finally {
        setStartingExam(false);
        setPreparingMeta(null);
      }
    },
    [firebaseUser, setConfig, startSession]
  );

  const launchChallengeByCode = useCallback(
    async (rawCode: string) => {
      const code = rawCode.trim().toUpperCase();
      if (!code || !firebaseUser) return;
      setStartingExam(true);
      setStartError(null);
      try {
        const ch = await fetchPeerChallenge(code);
        if (!ch || ch.questions.length === 0) {
          setStartError(`Challenge code "${code}" was not found.`);
          return;
        }
        const started = await callStartPeerChallengeAttempt(ch.code);
        const rules = started.rules || ch.rules;
        const transformedQuestions = applyChallengeQuestionTransforms(ch.questions, rules);

        await handleStartCustomExam({
          examLabel: `${ch.title} (${ch.code})`,
          subject: ch.subject,
          mode: rules.pacingMode === "practice" ? "practice" : "cbt",
          durationMinutes: ch.durationMinutes,
          allowAiTools: rules.allowAiTools,
          questions: transformedQuestions,
          challengeCode: ch.code,
          challengeRules: rules,
        });
      } catch (err) {
        setStartError(
          err instanceof Error ? err.message : `Could not join challenge "${code}".`
        );
      } finally {
        setStartingExam(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [firebaseUser]
  );

  // Deep link handler: `/exam-prep?scheduledExamId=...`, `/exam-prep?challenge=ABC123`,
  // OR `/exam-prep?drillSubject=...&drillTopic=...&studyTaskId=...&goalId=...`
  useEffect(() => {
    const deepId = searchParams.get("scheduledExamId");
    const challengeParam = searchParams.get("challenge") || searchParams.get("challengeCode");
    const studyTaskId = searchParams.get("studyTaskId");
    const goalId = searchParams.get("goalId");
    const drillSubject = searchParams.get("drillSubject");
    const drillTopic = searchParams.get("drillTopic");

    if (studyTaskId && goalId) {
      linkedStudyTaskRef.current = {
        goalId,
        taskId: studyTaskId,
        subject: drillSubject || subject || "Study",
        title: drillTopic
          ? `Practice CBT: ${drillTopic}`
          : `${drillSubject || "Study"} Practice CBT`,
      };
    }

    if (
      drillSubject &&
      firebaseUser &&
      stage === "hub" &&
      handledDeepLinkRef.current !== `drill:${drillSubject}:${drillTopic || ""}:${studyTaskId || ""}`
    ) {
      handledDeepLinkRef.current = `drill:${drillSubject}:${drillTopic || ""}:${studyTaskId || ""}`;
      const levelStr =
        profile?.currentClass || profile?.educationLevel || "Secondary";
      void (async () => {
        setStartingExam(true);
        setStartError(null);
        setPreparingMeta({
          title: drillTopic ? `${drillSubject} · ${drillTopic}` : `${drillSubject} Study Drill`,
          subtitle: "10 targeted questions synced from your Study Planner",
          modeBadge: "Study Planner Drill",
          aiNote: "Completing this drill automatically checks off your Study Planner task & updates your streak.",
        });
        setStage("preparing");
        try {
          const gen = await callGenerateCustomExam({
            drillKind: drillTopic ? "weakness" : "custom",
            subject: drillSubject,
            level: levelStr,
            examLabel: drillTopic
              ? `Study Drill · ${drillSubject} (${drillTopic})`
              : `Study Drill · ${drillSubject}`,
            topics: drillTopic ? [drillTopic] : [],
            questionType: "MCQ",
            count: 10,
          });
          if (!gen.questions || gen.questions.length === 0) {
            throw new Error(`No practice questions generated for ${drillSubject}.`);
          }
          await handleStartCustomExam({
            examLabel: gen.examLabel,
            subject: gen.subject || drillSubject,
            mode: "practice",
            durationMinutes: 15,
            allowAiTools: true,
            questions: gen.questions,
          });
        } catch (err) {
          setStage("hub");
          setStartError(
            err instanceof Error ? err.message : `Could not prepare ${drillSubject} drill.`
          );
        } finally {
          setStartingExam(false);
          setPreparingMeta(null);
        }
      })();
      return;
    }

    if (
      challengeParam &&
      firebaseUser &&
      stage === "hub" &&
      handledDeepLinkRef.current !== `ch:${challengeParam}`
    ) {
      handledDeepLinkRef.current = `ch:${challengeParam}`;
      void launchChallengeByCode(challengeParam);
      return;
    }

    if (!deepId || loadingHub || stage !== "hub" || handledDeepLinkRef.current === deepId) {
      return;
    }
    const found = scheduledExams.find((e) => e.id === deepId);
    if (found && firebaseUser && !found.submissions[firebaseUser.uid]) {
      handledDeepLinkRef.current = deepId;
      void handleStartScheduledExam(found);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, loadingHub, stage, scheduledExams, firebaseUser, profile, handleStartScheduledExam, launchChallengeByCode]);

  function handleRetakeMissed(missedQuestions: ExamQuestionItem[]) {
    if (!firebaseUser || missedQuestions.length === 0) return;
    void handleStartCustomExam({
      examLabel: `Missed Retry · ${subject}`,
      subject,
      mode: "practice",
      durationMinutes: Math.max(10, missedQuestions.length * 2),
      allowAiTools: true,
      questions: missedQuestions,
    });
  }

  // ==================== STAGE 2 AI & THEORY HELPERS ====================

  const handleGradeTheoryRag = async () => {
    if (!currentQuestion) return;
    const hasSubParts = Boolean(currentQuestion.subQuestions && currentQuestion.subQuestions.length > 0);
    const partMap = theoryPartAnswers[currentQuestion.id] || {};
    const userAnswer = (theoryAnswers[currentQuestion.id] || "").trim();
    const photoUrl = handwritingPreview[currentQuestion.id] || "";
    const anyPartFilled = Object.values(partMap).some((v) => v.trim().length > 0);
    if (!userAnswer && !anyPartFilled && !photoUrl) return;

    setGradingRag(true);
    setRoomError(null);
    try {
      const res = await callGradeTheoryRubric({
        question: currentQuestion.question,
        subject,
        examType,
        instruction: currentQuestion.instruction,
        passage: currentQuestion.passage,
        imageUrl: currentQuestion.imageUrl,
        stimulusTitle: currentQuestion.stimulusTitle,
        precedingChain: currentQuestion.precedingChain,
        subQuestions: hasSubParts ? currentQuestion.subQuestions : undefined,
        answersByPart: hasSubParts ? partMap : undefined,
        userAnswer: userAnswer || undefined,
        handwritingImageDataUrl: photoUrl || undefined,
      });
      if (res) {
        setRagEvaluation(currentQuestion.id, res);
      }
    } catch (err: unknown) {
      setRoomError(
        err instanceof Error
          ? `Theory rubric grading failed: ${err.message}`
          : "Could not reach theory rubric grading engine."
      );
    } finally {
      setGradingRag(false);
    }
  };

  const handleUploadHandwritingPhoto = (file: File) => {
    if (!currentQuestion) return;
    if (file.size > 4 * 1024 * 1024) {
      setRoomError("Handwritten photo must be under 4 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setHandwritingPreview((prev) => ({
          ...prev,
          [currentQuestion.id]: reader.result as string,
        }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveCurrentPackOffline = () => {
    if (questions.length === 0) return;
    const updated = saveOfflineExamPack({
      id: `${examType}_${subject}_${Date.now()}`.toLowerCase().replace(/[^a-z0-9_]+/g, "_"),
      title: activeExamLabel,
      examType,
      subject,
      year: questions[0]?.year || "all",
      savedAtMs: Date.now(),
      questions,
    });
    setOfflinePacks(updated);
    setSavedOfflineNotice(true);
    setTimeout(() => setSavedOfflineNotice(false), 3000);
  };

  // Opens centered Socratic Hint POPUP screen (no inline drawer!)
  const handleGetHintPopup = async () => {
    if (!currentQuestion) return;
    setHintModal({
      questionNumber: currentIdx + 1,
      topic: currentQuestion.topic || subject,
      body: "",
      loading: true,
    });
    try {
      const text = await callExamPrepHint({
        subject,
        topic: currentQuestion.topic,
        examType,
        question: currentQuestion.question,
        options: currentQuestion.options,
        instruction: currentQuestion.instruction,
        passage: currentQuestion.passage,
        imageUrl: currentQuestion.imageUrl,
        questionNumber: currentQuestion.questionNumber,
        stimulusTitle: currentQuestion.stimulusTitle,
        stimulusType: currentQuestion.stimulusType,
        precedingChain: currentQuestion.precedingChain,
      });
      setHintModal({
        questionNumber: currentIdx + 1,
        topic: currentQuestion.topic || subject,
        body: text,
        loading: false,
      });
    } catch (err: unknown) {
      setHintModal({
        questionNumber: currentIdx + 1,
        topic: currentQuestion.topic || subject,
        body:
          err instanceof Error
            ? `Could not fetch hint: ${err.message}`
            : "Could not fetch hint right now.",
        loading: false,
      });
    }
  };

  const handleSaveSingleFlashcard = async (q: ExamQuestionItem) => {
    if (!firebaseUser || savingCardId) return;
    setSavingCardId(q.id);
    try {
      await saveMissedExamQuestionsDeck({
        uid: firebaseUser.uid,
        examType: activeExamLabel,
        subject,
        questions: [q],
      });
      setSavedCardIds((prev) => ({ ...prev, [q.id]: true }));
    } catch {
      setRoomError("Could not save question to Flashcards right now.");
    } finally {
      setSavingCardId(null);
    }
  };

  // Embedded AI Tutor popup: auto-detect subject + topic, then build outline & teach
  const handleOpenTutorPopup = async (q: ExamQuestionItem) => {
    setHintModal(null);
    setTutorModal({
      phase: "detecting",
      subject: subject || "General Studies",
      topic: q.topic || subject,
      focusNote: "",
      questionText: q.question,
      session: null,
      error: null,
    });
    try {
      const det = await callDetectQuestionSubjectTopic({
        question: q.question,
        subject,
        topic: q.topic,
        options: q.options,
      });
      setTutorModal((prev) =>
        prev
          ? {
              ...prev,
              phase: "confirm",
              subject: det.subject,
              topic: det.topic,
              focusNote: det.focusNote,
            }
          : prev
      );
    } catch {
      setTutorModal((prev) =>
        prev
          ? {
              ...prev,
              phase: "confirm",
              subject: subject || "General Studies",
              topic: q.topic && q.topic !== subject ? q.topic : `${subject} Key Concepts`,
              focusNote:
                "Akeko AI will build a structured Study Outline around this question topic and guide you step-by-step.",
            }
          : prev
      );
    }
  };

  const handleStartTutorSession = async () => {
    if (!tutorModal || !firebaseUser) return;
    const snapshot = tutorModal;
    setTutorModal({ ...snapshot, phase: "starting", error: null });
    const levelLabel =
      profile?.educationLevel === "Undergraduate"
        ? `${profile.currentLevel || "Undergraduate"} · ${profile.discipline || "University"}`
        : `${profile?.currentClass || "SS3"}${
            profile?.academicStream ? ` (${profile.academicStream})` : ""
          }`;
    try {
      const res = await startGuidedTutorSessionCall({
        mode: "free_topic",
        subject: snapshot.subject,
        topic: snapshot.topic,
        level: levelLabel,
        educationLevel: profile?.educationLevel || "Secondary",
        studentName: firebaseUser.displayName || profile?.displayName || undefined,
        language: profile?.preferredLanguage || "en",
      });
      setTutorModal((prev) =>
        prev ? { ...prev, phase: "session", session: res.session } : prev
      );
    } catch (err) {
      setTutorModal((prev) =>
        prev
          ? {
              ...prev,
              phase: "confirm",
              error:
                err instanceof Error ? err.message : "Could not start the tutor session. Try again.",
            }
          : prev
      );
    }
  };

  // ==================== AUTH GATE ====================
  if (!authLoading && !firebaseUser) {
    return (
      <div className="mx-auto max-w-4xl py-8">
        <div className="rounded-xl border bg-card p-10 text-center space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-light text-brand">
            <Lock className="h-7 w-7" />
          </div>
          <h1 className="font-heading text-2xl font-extrabold">
            Sign in to access Akeko+ Exam Prep CBT
          </h1>
          <p className="mx-auto max-w-md text-sm text-muted-foreground">
            Practice 11,000+ JAMB, WAEC &amp; NECO past questions, school &amp; family tests,
            syllabus mastery exams, and track your topic strengths &amp; weaknesses.
          </p>
          <div className="flex justify-center gap-3 pt-2">
            <Link
              href="/sign-in"
              className="rounded-xl bg-brand px-6 py-2.5 text-xs font-bold text-white hover:bg-brand-dark"
            >
              Sign In to Start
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

  const isInstitutionRole =
    profile?.role === "institution_admin" || profile?.role === "teacher";

  if (isInstitutionRole) {
    return (
      <div className="mx-auto flex min-h-[65vh] max-w-2xl items-center justify-center p-4">
        <div className="w-full rounded-xl border bg-card p-8 text-center shadow-lg space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand/15 text-brand">
            <GraduationCap className="h-7 w-7" />
          </div>
          <h1 className="font-heading text-xl font-extrabold">
            Exam Prep CBT is for Student Practice
          </h1>
          <p className="text-xs text-muted-foreground">
            Manage school question banks, scheduled CBT mock exams, and class challenges inside Assignments &amp; Challenges.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Link
              href="/institution/assignments"
              className="bg-brand hover:bg-brand-dark transition-colors rounded-xl px-5 py-2.5 text-xs font-bold text-white"
            >
              Open Assignments &amp; Challenges
            </Link>
            <Link
              href="/dashboard"
              className="rounded-xl border bg-background px-5 py-2.5 text-xs font-bold hover:border-brand"
            >
              Back to School Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // ==================== INTERSTITIAL: "GETTING READY..." TRANSITION SCREEN ====================
  if (stage === "preparing") {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-2xl items-center justify-center p-4">
        <div className="w-full rounded-xl border bg-card p-8 text-center shadow-xl space-y-5">
          <div className="relative mx-auto flex h-16 w-16 items-center justify-center rounded-xl bg-brand/15 text-brand">
            <Loader2 className="h-8 w-8 animate-spin" />
          </div>

          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-light px-3 py-1 text-xs font-extrabold text-brand">
              <Layers className="h-3.5 w-3.5" />
              {preparingMeta?.modeBadge || "Preparing Exam Room"}
            </span>
            <h1 className="font-heading text-2xl font-extrabold">
              Getting ready...
            </h1>
            <p className="text-sm font-semibold text-foreground/90">
              {preparingMeta?.title || "Loading your exam questions"}
            </p>
            <p className="text-xs text-muted-foreground">
              {preparingMeta?.subtitle || "Preparing questions, passages, and exam workspace..."}
            </p>
          </div>

          <div className="mx-auto max-w-md rounded-2xl border bg-background px-4 py-3 text-xs text-muted-foreground space-y-1">
            <p className="inline-flex items-center gap-1.5 font-bold text-foreground">
              <ShieldCheck className="h-4 w-4 text-emerald-500" />
              Your clock will only start once Question 1 appears.
            </p>
            {preparingMeta?.aiNote && <p>{preparingMeta.aiNote}</p>}
          </div>
        </div>
      </div>
    );
  }

  // ==================== STAGE 1: EXAM PREP COMMAND HUB ====================
  if (stage === "hub" && firebaseUser) {
    const hasActiveSession = questions.length > 0 && !submitted;
    const activeSummary = hasActiveSession
      ? `${activeExamLabel} · ${mode === "cbt" ? "Timed CBT" : "Practice"} · ${
          stats.answeredCount
        }/${questions.length} answered${
          mode === "cbt" ? ` · ${formatClock(secondsLeft)} left` : ""
        }`
      : undefined;

    return (
      <div className="mx-auto max-w-7xl">
        <ExamPrepHub
          uid={firebaseUser.uid}
          firebaseDisplayName={firebaseUser.displayName}
          profile={profile}
          examConfig={examConfig}
          configLoading={configLoading}
          history={history}
          strengths={strengths}
          weaknesses={weaknesses}
          scopedBanks={scopedBanks}
          scheduledExams={scheduledExams}
          invitedChallenges={invitedChallenges}
          syllabuses={syllabuses}
          mistakeVault={mistakeVault}
          offlinePacks={offlinePacks}
          onDeleteOfflinePack={(id) => setOfflinePacks(deleteOfflineExamPack(id))}
          onJoinPeerChallenge={async (code) => {
            await launchChallengeByCode(code);
          }}
          loadingHub={loadingHub}
          hasActiveSession={hasActiveSession}
          activeSessionSummary={activeSummary}
          startingExam={startingExam}
          startError={startError}
          onResumeActiveSession={() => {
            setReviewMissedOnly(false);
            setNavFilter("all");
            setStage("exam");
          }}
          onDiscardActiveSession={() => {
            clearQuestions();
          }}
          onStartStandardExam={handleStartStandardExam}
          onStartCustomExam={handleStartCustomExam}
          onStartScheduledExam={(ex) => void handleStartScheduledExam(ex)}
          onOpenMarathon={() => setStage("marathon")}
        />
      </div>
    );
  }

  // ==================== STAGE 4: 4-SUBJECT JAMB /400 MARATHON ====================
  if (stage === "marathon") {
    return (
      <div className="mx-auto max-w-7xl">
        <JambMarathonPanel
          jambSubjects={examConfig["JAMB"] || examConfig["jamb"] || []}
          loadingConfig={configLoading}
          onBackToHub={() => setStage("hub")}
          onCompleted={() => {
            void refreshHubData();
          }}
        />
      </div>
    );
  }

  // ==================== STAGE 3: RESULTS & REMEDIATION DASHBOARD ====================
  if (stage === "results" && firebaseUser) {
    return (
      <div className="mx-auto max-w-7xl space-y-4">
        {autoSubmitNotice && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-brand/30 bg-brand-light px-4 py-3 text-xs font-medium text-brand">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 shrink-0" />
              <span>
                Time elapsed! Your Timed CBT exam was automatically submitted and scored.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setAutoSubmitNotice(false)}
              className="rounded-lg p-1 hover:bg-brand-light"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
        {submitSyncError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs font-medium text-amber-800 dark:text-amber-200"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{submitSyncError}</span>
            </div>
            <button
              type="button"
              disabled={retryingSync}
              onClick={() => {
                if (!pendingSyncRef.current) return;
                setRetryingSync(true);
                void pendingSyncRef.current().finally(() => setRetryingSync(false));
              }}
              className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-60"
            >
              {retryingSync ? "Syncing..." : "Retry Sync"}
            </button>
          </div>
        )}
        <ExamResultsDashboard
          uid={firebaseUser.uid}
          examLabel={activeExamLabel}
          subject={subject}
          mode={mode}
          elapsedSeconds={elapsedSeconds}
          questions={questions}
          mcqAnswers={mcqAnswers}
          theoryAnswers={theoryAnswers}
          theoryPartAnswers={theoryPartAnswers}
          ragEvaluations={ragEvaluations}
          questionTimings={questionTimings}
          practiceAttempts={practiceAttempts}
          confidenceTags={confidenceTags}
          challengeCode={activeChallengeCode}
          onReviewQuestions={(missedOnly) => {
            setReviewMissedOnly(missedOnly);
            setNavFilter(missedOnly ? "missed" : "all");
            if (missedOnly && stats.missedIndices.length > 0) {
              setCurrentIdx(stats.missedIndices[0]);
            } else {
              setCurrentIdx(0);
            }
            setHintModal(null);
            setStage("exam");
          }}
          onRetakeMissed={handleRetakeMissed}
          onBackToHub={() => {
            void refreshHubData();
            setStage("hub");
          }}
        />
      </div>
    );
  }

  // ==================== STAGE 2: FOCUSED EXAM ROOM ====================
  const hasSplitContext = Boolean(currentQuestion?.passage || currentQuestion?.imageUrl);
  const currentRag = currentQuestion ? ragEvaluations[currentQuestion.id] : undefined;
  const aiToolsUnlocked = submitted || allowAiTools;
  const rawCurrentCorrect = currentQuestion ? currentQuestion.correctAnswer.trim().toUpperCase() : "";
  const currentCorrectLetter = /^[A-E]/.test(rawCurrentCorrect) ? rawCurrentCorrect.charAt(0) : "";
  const currentPickedLetter = currentQuestion
    ? (mcqAnswers[currentQuestion.id] || "").trim().toUpperCase()
    : "";
  const practiceResolved =
    mode === "practice" &&
    (!activeChallengeRules || activeChallengeRules.showInstantFeedback) &&
    currentQuestion?.type === "mcq" &&
    Boolean(currentQuestion) &&
    ((practiceAttempts[currentQuestion.id] || 0) >= 2 ||
      (Boolean(currentPickedLetter) &&
        Boolean(currentCorrectLetter) &&
        currentPickedLetter === currentCorrectLetter));
  const revealCurrentAnswer =
    Boolean(currentQuestion) && (submitted || Boolean(practiceResolved));
  const completionPct =
    questions.length > 0 ? Math.round((stats.answeredCount / questions.length) * 100) : 0;
  const targetSecPerQ =
    questions.length > 0 ? Math.max(15, Math.round((durationMinutes * 60) / questions.length)) : 60;
  const currentPaceSecPerQ =
    stats.answeredCount > 0 ? Math.round(elapsedSeconds / stats.answeredCount) : 0;
  const lowTimeWarning = mode === "cbt" && !submitted && secondsLeft <= 300;

  // Filtered indices for the Navigator Grid
  const navIndices = questions
    .map((q, idx) => ({ q, idx }))
    .filter(({ q, idx }) => {
      if (navFilter === "flagged") return Boolean(flagged[q.id]);
      if (navFilter === "unanswered") {
        return q.type === "mcq"
          ? !mcqAnswers[q.id]
          : !hasTheoryResponse(q, theoryAnswers, theoryPartAnswers, handwritingPreview);
      }
      if (navFilter === "missed" && submitted) {
        return stats.missedIndices.includes(idx);
      }
      return true;
    });

  return (
    <div
      className={
        focusMode
          ? "fixed inset-0 z-40 overflow-y-auto bg-background p-4 sm:p-6"
          : "mx-auto max-w-7xl space-y-5"
      }
    >
      <div className="mx-auto max-w-7xl space-y-5">
        {/* Clean Focused Exam Room Header */}
        <div className="rounded-2xl border bg-card px-4 py-3.5 sm:px-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => {
                  if (submitted) {
                    setFocusMode(false);
                    setStage("results");
                  } else {
                    setExitModalOpen(true);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3 py-2 text-xs font-bold hover:border-brand/40 shrink-0"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {submitted ? "Results" : "Exit"}
              </button>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="truncate font-heading text-sm sm:text-base font-extrabold">
                    {activeExamLabel}
                  </h1>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-bold uppercase ${
                      submitted
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : mode === "cbt"
                          ? "bg-brand-light text-brand"
                          : "bg-brand-light text-brand"
                    }`}
                  >
                    {submitted
                      ? "Review Mode"
                      : mode === "cbt"
                        ? "Timed CBT"
                        : "Study Practice"}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {stats.answeredCount} of {questions.length} answered
                  {stats.flaggedCount > 0 ? ` · ${stats.flaggedCount} flagged` : ""}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={handleSaveCurrentPackOffline}
                title="Save this paper for offline practice"
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition sm:px-3 sm:py-2 ${
                  savedOfflineNotice
                    ? "border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                    : "bg-background hover:border-brand/40"
                }`}
              >
                {savedOfflineNotice ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <DownloadCloud className="h-3.5 w-3.5" />
                )}
                <span className="hidden md:inline">
                  {savedOfflineNotice ? "Saved Offline" : "Offline"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setCalcOpen((v) => !v)}
                title="Toggle Scientific Calculator (C)"
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition sm:px-3 sm:py-2 ${
                  calcOpen
                    ? "border-brand bg-brand-light text-brand"
                    : "bg-background hover:border-brand/40"
                }`}
              >
                <Calculator className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Calc</span>
              </button>

              <button
                type="button"
                onClick={() => setScratchpadOpen((v) => !v)}
                title="Toggle Rough-Work Scratchpad (S)"
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition sm:px-3 sm:py-2 ${
                  scratchpadOpen
                    ? "border-brand bg-brand-light text-brand"
                    : "bg-background hover:border-brand/40"
                }`}
              >
                <StickyNote className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Notes</span>
              </button>

              <button
                type="button"
                onClick={() => setFocusMode(!focusMode)}
                title="Distraction-Free Fullscreen CBT (F)"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border bg-background px-2.5 py-1.5 text-xs font-semibold hover:border-brand/40 sm:px-3 sm:py-2"
              >
                {focusMode ? (
                  <Minimize2 className="h-3.5 w-3.5" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )}
                <span className="hidden sm:inline">{focusMode ? "Exit Focus" : "Focus"}</span>
              </button>

              {!submitted && (
                <div
                  title={
                    mode === "cbt"
                      ? "Countdown timer — auto-submits at 00:00"
                      : "Untimed study practice — elapsed study time"
                  }
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-2.5 py-1.5 font-mono text-xs font-bold sm:px-3 sm:py-2 sm:text-sm ${
                    mode === "cbt"
                      ? lowTimeWarning
                        ? "animate-pulse bg-red-500/15 text-red-600 dark:text-red-400"
                        : "bg-brand-light text-brand"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  <Clock className="h-4 w-4" />
                  {mode === "cbt" ? formatClock(secondsLeft) : formatClock(elapsedSeconds)}
                </div>
              )}

              {!submitted ? (
                <button
                  type="button"
                  onClick={() => setSubmitModalOpen(true)}
                  className="min-h-[38px] rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 sm:px-4 sm:py-2"
                >
                  Submit<span className="hidden sm:inline"> Exam</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setFocusMode(false);
                    setStage("results");
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-brand px-3.5 py-1.5 text-xs font-bold text-white hover:bg-brand-dark sm:px-4 sm:py-2"
                >
                  <Award className="h-3.5 w-3.5" /> Back to Results
                </button>
              )}
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-muted-foreground">
              <span>
                Completion: {completionPct}% ({stats.answeredCount}/{questions.length} answered · Q
                {currentIdx + 1})
              </span>
              {mode === "cbt" && !submitted && (
                <span
                  className={`inline-flex items-center gap-1 ${
                    currentPaceSecPerQ > targetSecPerQ * 1.25
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-emerald-600 dark:text-emerald-400"
                  }`}
                >
                  <Gauge className="h-3 w-3" />
                  Target: {targetSecPerQ}s/Q
                  {currentPaceSecPerQ > 0 ? ` · Pace: ${currentPaceSecPerQ}s/Q` : ""}
                </span>
              )}
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-brand transition-all duration-300"
                style={{ width: `${completionPct}%` }}
              />
            </div>
          </div>

          {milestoneNotice && !submitted && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-bold text-amber-800 dark:text-amber-200">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 shrink-0" />
                {milestoneNotice}
              </span>
              <button
                type="button"
                onClick={() => setMilestoneNotice(null)}
                className="rounded p-0.5 hover:bg-amber-500/20"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {scratchpadOpen && (
            <div className="rounded-xl border bg-background p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-bold text-foreground">
                  <StickyNote className="h-3.5 w-3.5 text-brand" /> Rough-Work Scratchpad (Saved
                  Locally)
                </span>
                <div className="flex items-center gap-2">
                  {scratchpadNotes.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setScratchpadNotes("")}
                      className="text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setScratchpadOpen(false)}
                    className="rounded p-0.5 text-muted-foreground hover:bg-muted"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <textarea
                rows={3}
                value={scratchpadNotes}
                onChange={(e) => setScratchpadNotes(e.target.value)}
                placeholder="Jot formulas, intermediate calculations, or elimination notes here..."
                className="w-full rounded-lg border bg-card p-2.5 text-xs focus:border-brand focus:outline-none"
              />
            </div>
          )}

          {activeChallengeRules && !submitted && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-500/25 bg-indigo-500/10 px-3 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-extrabold text-indigo-600 dark:text-indigo-300">
                  Challenge Rules:
                </span>
                {activeChallengeRules.lockNavigation && (
                  <span className="rounded bg-brand-light px-2 py-0.5 font-bold text-brand">
                    Forward-Only Flow (No Backtracking)
                  </span>
                )}
                {activeChallengeRules.enforceFocusMode && (
                  <span className="rounded bg-indigo-500/15 px-2 py-0.5 font-bold text-indigo-700 dark:text-indigo-300">
                    Proctored Focus Mode
                  </span>
                )}
                {activeChallengeRules.customInstructions && (
                  <span className="text-muted-foreground">
                    {activeChallengeRules.customInstructions}
                  </span>
                )}
              </div>
              {tabSwitchCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded bg-rose-500/15 px-2 py-0.5 font-extrabold text-rose-600 dark:text-rose-400">
                  <AlertTriangle className="h-3 w-3" /> {tabSwitchCount} tab switch
                  {tabSwitchCount === 1 ? "" : "es"} recorded
                </span>
              )}
            </div>
          )}
        </div>

        {/* Review Mode Filter Banner */}
        {submitted && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand/25 bg-brand-light/40 px-4 py-2.5">
            <p className="text-xs font-semibold">
              {reviewMissedOnly
                ? `Reviewing Missed Questions Only (${stats.missedIndices.length} missed)`
                : `Reviewing All ${questions.length} Questions (${
                    questions.length - stats.missedIndices.length
                  } correct · ${stats.missedIndices.length} missed)`}
            </p>
            <div className="inline-flex rounded-xl border bg-background p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => {
                  setReviewMissedOnly(false);
                  setNavFilter("all");
                }}
                className={`rounded-lg px-2.5 py-1 transition ${
                  !reviewMissedOnly ? "bg-brand text-white" : "text-muted-foreground"
                }`}
              >
                All ({questions.length})
              </button>
              <button
                type="button"
                disabled={stats.missedIndices.length === 0}
                onClick={() => {
                  setReviewMissedOnly(true);
                  setNavFilter("missed");
                  if (
                    stats.missedIndices.length > 0 &&
                    !stats.missedIndices.includes(currentIdx)
                  ) {
                    setCurrentIdx(stats.missedIndices[0]);
                  }
                }}
                className={`rounded-lg px-2.5 py-1 transition disabled:opacity-40 ${
                  reviewMissedOnly ? "bg-red-600 text-white" : "text-muted-foreground"
                }`}
              >
                Missed Only ({stats.missedIndices.length})
              </button>
            </div>
          </div>
        )}

        {roomError && (
          <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs font-medium text-red-700 dark:text-red-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{roomError}</span>
          </div>
        )}

        {!currentQuestion ? (
          <div className="rounded-xl border border-dashed bg-card p-12 text-center space-y-3">
            <p className="font-heading text-base font-bold">No active exam loaded</p>
            <button
              type="button"
              onClick={() => setStage("hub")}
              className="rounded-xl bg-brand px-5 py-2 text-xs font-bold text-white"
            >
              Return to Exam Hub
            </button>
          </div>
        ) : (
          <div className="grid gap-5 lg:grid-cols-12 lg:gap-6">
            {/* Sticky Reference Passage / Zoomable Diagram Split Pane (Intact Stimulus Groups!) */}
            {hasSplitContext && (
              <div className="min-w-0 space-y-3 rounded-xl border bg-card p-4 sm:p-6 lg:sticky lg:top-6 lg:col-span-4 lg:max-h-[78vh] lg:overflow-y-auto lg:space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <BookOpen className="h-4 w-4 shrink-0 text-brand" />
                    <div className="min-w-0">
                      <h2 className="truncate font-heading text-sm font-bold">
                        {currentQuestion.stimulusTitle ||
                          (currentQuestion.imageUrl && !currentQuestion.passage
                            ? "Reference Diagram & Exhibit"
                            : "Reference Passage & Exhibit")}
                      </h2>
                      {currentQuestion.groupSize && currentQuestion.groupSize > 1 && (
                        <span className="inline-flex rounded-full bg-brand/15 px-2 py-0.5 text-xs font-extrabold text-brand">
                          Chained Exhibit · Q{currentQuestion.groupIndex || 1} of{" "}
                          {currentQuestion.groupSize}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {currentQuestion.passage && (
                      <div className="inline-flex items-center gap-1 rounded-lg border bg-background p-0.5">
                        <Type className="ml-1 h-3 w-3 text-muted-foreground" />
                        {(["sm", "base", "lg"] as const).map((sz) => (
                          <button
                            key={sz}
                            type="button"
                            onClick={() => setPassageFontSize(sz)}
                            className={`rounded-md px-1.5 py-0.5 text-xs font-bold uppercase ${
                              passageFontSize === sz
                                ? "bg-brand text-white"
                                : "text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            {sz === "sm" ? "A-" : sz === "base" ? "A" : "A+"}
                          </button>
                        ))}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setPassageCollapsed((v) => !v)}
                      className="rounded-lg border bg-background px-2.5 py-1 text-xs font-bold text-brand lg:hidden"
                    >
                      {passageCollapsed ? "Show" : "Hide"}
                    </button>
                  </div>
                </div>
                <div
                  className={`${
                    passageCollapsed ? "hidden lg:block" : "block"
                  } max-h-[38dvh] space-y-3 overflow-y-auto pr-1 lg:max-h-none lg:overflow-visible`}
                >
                  {currentQuestion.imageUrl && (
                    <div className="group relative">
                      <img
                        src={currentQuestion.imageUrl}
                        alt="Question diagram"
                        onClick={() => setZoomedImageUrl(currentQuestion.imageUrl || null)}
                        className="w-full cursor-zoom-in rounded-xl border bg-white/95 object-contain transition hover:opacity-95"
                      />
                      <button
                        type="button"
                        onClick={() => setZoomedImageUrl(currentQuestion.imageUrl || null)}
                        className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-black/75 px-2.5 py-1 text-xs font-bold text-white"
                      >
                        <ZoomIn className="h-3 w-3" /> Zoom Diagram
                      </button>
                    </div>
                  )}
                  {currentQuestion.passage && (
                    <MathMarkdown
                      content={currentQuestion.passage}
                      className={`leading-relaxed text-foreground ${
                        passageFontSize === "lg"
                          ? "text-base"
                          : passageFontSize === "base"
                            ? "text-[15px]"
                            : "text-sm"
                      }`}
                    />
                  )}
                </div>
              </div>
            )}

            {/* Main Question Card */}
            <div
              className={`flex min-w-0 flex-col rounded-xl border bg-card p-4 sm:p-6 ${
                hasSplitContext ? "lg:col-span-5" : "lg:col-span-8"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-brand">
                      Question {currentIdx + 1} of {questions.length}
                    </span>
                    <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-bold uppercase">
                      {currentQuestion.type === "theory"
                        ? "Theory · AI Graded"
                        : "Objective MCQ"}
                    </span>
                    {currentQuestion.year && (
                      <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
                        {currentQuestion.year}
                      </span>
                    )}
                  </div>
                  {currentQuestion.topic && (
                    <p className="mt-1 text-xs font-medium text-muted-foreground">
                      Topic: {currentQuestion.topic}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => toggleFlag(currentQuestion.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                    flagged[currentQuestion.id]
                      ? "border-brand bg-brand-light text-brand"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Flag className="h-3.5 w-3.5" />
                  {flagged[currentQuestion.id] ? "Flagged" : "Flag (R)"}
                </button>
              </div>

              {currentQuestion.instruction && (
                <div className="mt-4 rounded-xl border border-brand/25 bg-brand-light px-3.5 py-2 text-xs text-brand">
                  <MathMarkdown content={currentQuestion.instruction} />
                </div>
              )}

              <div className="mt-5 text-base font-medium leading-relaxed text-foreground">
                <MathMarkdown content={currentQuestion.question} />
              </div>

              {/* Options (with CBT Strikethrough Tool) or Multi-Part Theory + Photo OCR Input */}
              {currentQuestion.type === "mcq" ? (
                <div className="mt-6 space-y-3">
                  {currentQuestion.options.map((opt, idx) => {
                    const letter = OPTION_KEYS[idx];
                    const selected = mcqAnswers[currentQuestion.id] === letter;
                    const isEliminated = (eliminatedOptions[currentQuestion.id] || []).includes(
                      letter
                    );
                    const isCorrect =
                      revealCurrentAnswer &&
                      currentQuestion.correctAnswer.toUpperCase() === letter;
                    const isWrong = revealCurrentAnswer && selected && !isCorrect;
                    const cleanedText = cleanOptionDisplay(opt);

                    return (
                      <div key={letter} className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={
                            submitted || Boolean(practiceFeedback) || Boolean(practiceResolved)
                          }
                          onContextMenu={(e) => {
                            if (!submitted) {
                              e.preventDefault();
                              toggleEliminatedOption(currentQuestion.id, letter);
                            }
                          }}
                          onClick={() => void handleMcqPick(currentQuestion, letter)}
                          className={`flex flex-1 items-center gap-3.5 rounded-2xl border p-4 text-left text-sm transition ${
                            isCorrect
                              ? "border-emerald-500 bg-emerald-500/10 font-semibold"
                              : isWrong
                                ? "border-red-500 bg-red-500/10"
                                : selected
                                  ? "border-brand bg-brand-light font-semibold"
                                  : isEliminated
                                    ? "bg-muted/30 opacity-45 line-through"
                                    : "bg-background hover:border-brand/40"
                          } disabled:cursor-default`}
                        >
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                              isCorrect
                                ? "bg-emerald-600 text-white"
                                : isWrong
                                  ? "bg-red-600 text-white"
                                  : selected
                                    ? "bg-brand text-white"
                                    : "bg-muted text-muted-foreground"
                            }`}
                          >
                            {letter}
                          </span>
                          <div className="flex-1 min-w-0">
                            <MathMarkdown content={cleanedText} />
                          </div>
                          {isCorrect && (
                            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                          )}
                          {isWrong && <XCircle className="h-5 w-5 shrink-0 text-red-600" />}
                        </button>
                        {!submitted && !practiceResolved && (
                          <button
                            type="button"
                            onClick={() => toggleEliminatedOption(currentQuestion.id, letter)}
                            title={
                              isEliminated
                                ? "Restore option"
                                : "Strike out eliminated distractor (or right-click option)"
                            }
                            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition sm:h-10 sm:w-9 ${
                              isEliminated
                                ? "border-brand/40 bg-brand-light text-brand"
                                : "bg-background text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            <EyeOff className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                  {mode === "cbt" && !submitted && Boolean(mcqAnswers[currentQuestion.id]) && (
                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        onClick={() => clearMcqAnswer(currentQuestion.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border bg-background px-2.5 py-1 text-xs font-semibold text-muted-foreground hover:border-brand hover:text-brand"
                      >
                        <Eraser className="h-3.5 w-3.5" /> Clear Selection
                      </button>
                    </div>
                  )}

                  {!submitted && Boolean(mcqAnswers[currentQuestion.id]) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-background/70 px-3 py-2 text-xs">
                      <span className="font-semibold text-muted-foreground">
                        Confidence check (optional):
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setConfidenceTags((prev) => ({
                              ...prev,
                              [currentQuestion.id]: "sure",
                            }))
                          }
                          className={`rounded-lg border px-2.5 py-1 font-bold transition ${
                            confidenceTags[currentQuestion.id] === "sure"
                              ? "border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                              : "bg-card text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          Sure
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfidenceTags((prev) => ({
                              ...prev,
                              [currentQuestion.id]: "guessing",
                            }))
                          }
                          className={`rounded-lg border px-2.5 py-1 font-bold transition ${
                            confidenceTags[currentQuestion.id] === "guessing"
                              ? "border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                              : "bg-card text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          Guessing
                        </button>
                      </div>
                    </div>
                  )}

                  {!submitted &&
                    (() => {
                      const recentFast = Object.values(questionTimings)
                        .slice(-3)
                        .filter((sec) => sec > 0 && sec < 6);
                      if (recentFast.length < 3) return null;
                      return (
                        <div className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-700 dark:text-amber-300">
                          <AlertTriangle className="h-4 w-4 shrink-0" />
                          <span>
                            Pacing Coach: Your last 3 answers took under 6s each — pause a moment to watch for distractor traps.
                          </span>
                        </div>
                      );
                    })()}
                </div>
              ) : (
                <div className="mt-6 space-y-3.5">
                  {currentQuestion.subQuestions && currentQuestion.subQuestions.length > 0 ? (
                    <div className="space-y-3">
                      {currentQuestion.subQuestions.map((sq) => (
                        <div key={sq.id} className="rounded-2xl border bg-background p-3.5 space-y-2">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-extrabold text-brand">Part {sq.label}</span>
                            {sq.maxMarks && (
                              <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-bold">
                                {sq.maxMarks} marks
                              </span>
                            )}
                          </div>
                          {sq.prompt && (
                            <MathMarkdown content={sq.prompt} className="text-xs text-foreground" />
                          )}
                          <textarea
                            rows={3}
                            disabled={submitted}
                            value={(theoryPartAnswers[currentQuestion.id] || {})[sq.id] || ""}
                            onChange={(e) =>
                              setTheoryPartAnswer(currentQuestion.id, sq.id, e.target.value)
                            }
                            placeholder={`Write your answer for Part ${sq.label}...`}
                            className="w-full rounded-xl border bg-card p-3 text-xs focus:outline-none focus:border-brand disabled:opacity-75"
                          />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <textarea
                      rows={5}
                      disabled={submitted}
                      value={theoryAnswers[currentQuestion.id] || ""}
                      onChange={(e) => setTheoryAnswer(currentQuestion.id, e.target.value)}
                      placeholder="Write your full structured theory / essay response here..."
                      className="w-full rounded-2xl border bg-background p-4 text-sm focus:outline-none focus:border-brand disabled:opacity-75"
                    />
                  )}

                  {/* Scientific / Math Quick-Insert Palette */}
                  {!submitted && (
                    <div className="flex flex-wrap items-center gap-1.5 rounded-xl border bg-muted/30 px-2.5 py-2">
                      <span className="mr-1 text-[11px] font-bold text-muted-foreground">
                        Symbols:
                      </span>
                      {THEORY_SYMBOLS.map((sym) => (
                        <button
                          key={sym.label}
                          type="button"
                          onClick={() => {
                            if (
                              currentQuestion.subQuestions &&
                              currentQuestion.subQuestions.length > 0
                            ) {
                              const firstPart = currentQuestion.subQuestions[0];
                              const existing =
                                (theoryPartAnswers[currentQuestion.id] || {})[firstPart.id] || "";
                              setTheoryPartAnswer(
                                currentQuestion.id,
                                firstPart.id,
                                `${existing}${sym.insert}`
                              );
                            } else {
                              const existing = theoryAnswers[currentQuestion.id] || "";
                              setTheoryAnswer(currentQuestion.id, `${existing}${sym.insert}`);
                            }
                          }}
                          className="min-h-[36px] rounded-md border bg-card px-2.5 py-1 text-xs font-semibold hover:border-brand hover:text-brand"
                          title={`Insert ${sym.label}`}
                        >
                          {sym.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Handwritten Solution Photo OCR Upload */}
                  {!submitted && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <input
                          ref={handwritingFileRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleUploadHandwritingPhoto(f);
                            if (handwritingFileRef.current) handwritingFileRef.current.value = "";
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => handwritingFileRef.current?.click()}
                          className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3 py-1.5 text-xs font-bold hover:border-brand"
                        >
                          <Camera className="h-3.5 w-3.5 text-brand" />
                          {handwritingPreview[currentQuestion.id]
                            ? "Change Handwritten Photo"
                            : "Upload Handwritten Photo (OCR)"}
                        </button>
                      </div>

                      {aiToolsUnlocked ? (
                        <button
                          type="button"
                          disabled={
                            gradingRag ||
                            !hasTheoryResponse(
                              currentQuestion,
                              theoryAnswers,
                              theoryPartAnswers,
                              handwritingPreview
                            )
                          }
                          onClick={handleGradeTheoryRag}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white hover:bg-brand-dark disabled:opacity-50"
                        >
                          {gradingRag ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Send className="h-3.5 w-3.5" />
                          )}
                          {gradingRag ? "Grading Rubric..." : "Grade with Partial Rubric"}
                        </button>
                      ) : (
                        <span className="rounded-lg border bg-muted/40 px-2.5 py-1 text-xs font-semibold text-muted-foreground">
                          CBT Mode · Auto-graded on final Submit
                        </span>
                      )}
                    </div>
                  )}

                  {handwritingPreview[currentQuestion.id] && (
                    <div className="flex items-center gap-3 rounded-xl border bg-background p-2.5 text-xs">
                      <img
                        src={handwritingPreview[currentQuestion.id]}
                        alt="Handwritten working"
                        className="h-14 w-14 rounded-lg border object-cover"
                      />
                      <div className="flex-1">
                        <p className="font-bold">Handwritten Working Attached</p>
                        <p className="text-xs text-muted-foreground">
                          AI Vision OCR will transcribe and award partial rubric marks.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setHandwritingPreview((prev) => {
                            const next = { ...prev };
                            delete next[currentQuestion.id];
                            return next;
                          })
                        }
                        className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  {currentRag && (
                    <div
                      className={`rounded-2xl border p-4 text-xs space-y-3 ${
                        currentRag.is_correct
                          ? "border-emerald-500/30 bg-emerald-500/10"
                          : "border-brand/30 bg-brand-light"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-bold text-sm">
                          {typeof currentRag.totalAwarded === "number" && currentRag.totalMax
                            ? `Rubric Score: ${currentRag.totalAwarded} / ${currentRag.totalMax} marks (${currentRag.percentage ?? 0}%)`
                            : currentRag.is_correct
                              ? "Strong Answer — Meets Marking Scheme"
                              : "Needs More Precision"}
                        </p>
                      </div>

                      {currentRag.transcribedText && (
                        <div className="rounded-xl border bg-background/80 p-2.5 text-xs">
                          <p className="font-bold text-muted-foreground">Transcribed Handwriting:</p>
                          <MathMarkdown content={currentRag.transcribedText} />
                        </div>
                      )}

                      {currentRag.parts && currentRag.parts.length > 0 ? (
                        <div className="space-y-2.5">
                          {currentRag.parts.map((pt) => (
                            <div
                              key={pt.id}
                              className="rounded-xl border bg-background/80 p-3 space-y-1.5"
                            >
                              <div className="flex items-center justify-between font-bold">
                                <span>{pt.label}</span>
                                <span className="text-brand">
                                  {pt.awarded} / {pt.maxMarks} marks
                                </span>
                              </div>
                              <MathMarkdown content={pt.feedback} />
                              {pt.pointsHit.length > 0 && (
                                <p className="text-xs text-emerald-700 dark:text-emerald-300">
                                  <strong>Earned marks:</strong> {pt.pointsHit.join(" · ")}
                                </p>
                              )}
                              {pt.pointsMissed.length > 0 && (
                                <p className="text-xs text-rose-700 dark:text-rose-300">
                                  <strong>Missed points:</strong> {pt.pointsMissed.join(" · ")}
                                </p>
                              )}
                              {pt.modelAnswer && (
                                <details className="pt-1 text-xs">
                                  <summary className="cursor-pointer font-bold text-brand">
                                    View Model Full-Marks Answer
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
                        <MathMarkdown content={currentRag.explanation} />
                      )}

                      {currentRag.overallRemark && (
                        <p className="font-semibold text-foreground/90">{currentRag.overallRemark}</p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Official Marking Scheme / Explanation (only when revealed) */}
              {revealCurrentAnswer && currentQuestion.explanation && (
                <div className="mt-5 rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-4 text-xs leading-relaxed space-y-1.5">
                  <p className="font-bold text-emerald-700 dark:text-emerald-300">
                    Official Solution &amp; Marking Notes
                  </p>
                  <MathMarkdown content={currentQuestion.explanation} />
                </div>
              )}

              {/* Focused Exam Tools Bar (NO "Explain Like I'm 10" — ELI10 lives in AI Tutor!) */}
              <div className="mt-5 rounded-2xl border bg-background/60 p-3.5">
                {aiToolsUnlocked ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleGetHintPopup}
                      className="inline-flex items-center gap-1.5 rounded-xl border bg-card px-3 py-1.5 text-xs font-bold text-brand hover:border-brand/50"
                    >
                      <Lightbulb className="h-3.5 w-3.5" /> Get Hint
                    </button>
                    <button
                      type="button"
                      disabled={
                        savingCardId === currentQuestion.id || savedCardIds[currentQuestion.id]
                      }
                      onClick={() => void handleSaveSingleFlashcard(currentQuestion)}
                      className="inline-flex items-center gap-1.5 rounded-xl border bg-card px-3 py-1.5 text-xs font-bold hover:border-brand/40 disabled:opacity-60"
                    >
                      {savedCardIds[currentQuestion.id] ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" /> Saved Card
                        </>
                      ) : savingCardId === currentQuestion.id ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving...
                        </>
                      ) : (
                        <>
                          <BookmarkPlus className="h-3.5 w-3.5" /> Save to Flashcards
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleOpenTutorPopup(currentQuestion)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-brand/10 px-3 py-1.5 text-xs font-bold text-brand hover:bg-brand/15"
                    >
                      <Bot className="h-3.5 w-3.5" /> Study Topic with AI Tutor
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReportNote("");
                        setReportResult(null);
                        setReportError(null);
                        setReportModalOpen(true);
                      }}
                      className="ml-auto inline-flex items-center gap-1.5 rounded-xl border bg-card px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:border-amber-500/50 hover:text-amber-600 dark:hover:text-amber-300"
                      title="Flag a suspected wrong answer key or question typo for instant AI re-verification"
                    >
                      <AlertTriangle className="h-3.5 w-3.5" /> Report Issue
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Lock className="h-3.5 w-3.5 shrink-0 text-brand" />
                    <span>
                      <strong>Strict Exam Mode:</strong> AI Hints &amp; Study Helpers are locked
                      until you submit your exam.
                    </span>
                  </div>
                )}
              </div>

              {/* Prev / Next Navigation Footer */}
              <div className="mt-auto flex items-center justify-between gap-3 pt-6">
                <button
                  type="button"
                  disabled={
                    (!submitted && Boolean(activeChallengeRules?.lockNavigation)) ||
                    (submitted && reviewMissedOnly
                      ? visibleReviewIndices.indexOf(currentIdx) <= 0
                      : currentIdx === 0)
                  }
                  onClick={() => navigateStep(-1)}
                  title={
                    !submitted && activeChallengeRules?.lockNavigation
                      ? "Backtracking disabled by challenge rules"
                      : undefined
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-4 py-2.5 text-xs font-bold hover:border-brand/40 disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                  {!submitted && activeChallengeRules?.lockNavigation
                    ? "Locked (Forward-Only)"
                    : "Previous (P)"}
                </button>

                {!submitted && currentIdx === questions.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => setSubmitModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    Review &amp; Submit Exam
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={
                      submitted && reviewMissedOnly
                        ? visibleReviewIndices.indexOf(currentIdx) >=
                          visibleReviewIndices.length - 1
                        : currentIdx >= questions.length - 1
                    }
                    onClick={() => navigateStep(1)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2.5 text-xs font-bold text-white hover:bg-brand-dark disabled:opacity-40"
                  >
                    Next (N) <ChevronRight className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Right Sidebar: Question Navigator Grid + Filters + Legend + Shortcuts */}
            <div className="min-w-0 space-y-4 lg:col-span-3">
              <div className="rounded-xl border bg-card p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-heading text-sm font-bold">Question Navigator</h2>
                  <span className="text-xs font-semibold text-muted-foreground">
                    {stats.answeredCount}/{questions.length} done
                  </span>
                </div>

                {/* Filter Pills */}
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setNavFilter("all")}
                    className={`rounded-lg px-2 py-1 text-xs font-bold transition ${
                      navFilter === "all"
                        ? "bg-brand text-white"
                        : "bg-muted text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    All ({questions.length})
                  </button>
                  {!submitted ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setNavFilter("unanswered")}
                        className={`rounded-lg px-2 py-1 text-xs font-bold transition ${
                          navFilter === "unanswered"
                            ? "bg-brand text-white"
                            : "bg-muted text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        Unanswered ({stats.unansweredCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => setNavFilter("flagged")}
                        className={`rounded-lg px-2 py-1 text-xs font-bold transition ${
                          navFilter === "flagged"
                            ? "bg-brand text-white"
                            : "bg-muted text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        Flagged ({stats.flaggedCount})
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setNavFilter("missed")}
                      className={`rounded-lg px-2 py-1 text-xs font-bold transition ${
                        navFilter === "missed"
                          ? "bg-red-600 text-white"
                          : "bg-muted text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Missed ({stats.missedIndices.length})
                    </button>
                  )}
                </div>

                {/* Number Grid */}
                {navIndices.length === 0 ? (
                  <p className="py-4 text-center text-xs text-muted-foreground">
                    No questions match this filter.
                  </p>
                ) : (
                  <div className="grid max-h-[280px] grid-cols-5 gap-2 overflow-y-auto pr-1">
                    {navIndices.map(({ q, idx }) => {
                      const isActive = idx === currentIdx;
                      const isFlagged = Boolean(flagged[q.id]);
                      const isBackwardLocked =
                        !submitted &&
                        Boolean(activeChallengeRules?.lockNavigation) &&
                        idx < currentIdx;
                      const isAnswered =
                        q.type === "mcq"
                          ? Boolean(mcqAnswers[q.id])
                          : hasTheoryResponse(
                              q,
                              theoryAnswers,
                              theoryPartAnswers,
                              handwritingPreview
                            );
                      const isMissed = submitted && stats.missedIndices.includes(idx);

                      let cellClass = "bg-muted/70 text-foreground hover:bg-muted";
                      if (submitted) {
                        cellClass = isMissed
                          ? "bg-red-500/15 text-red-700 dark:text-red-300 border border-red-500/30"
                          : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30";
                      } else if (isBackwardLocked) {
                        cellClass = "bg-muted/35 text-muted-foreground/50 cursor-not-allowed";
                      } else if (isFlagged) {
                        cellClass =
                          "bg-brand-light text-brand border border-brand/40";
                      } else if (isAnswered) {
                        cellClass =
                          "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30";
                      }

                      if (isActive) {
                        cellClass = "bg-brand text-white ring-2 ring-brand/40";
                      }

                      return (
                        <button
                          key={q.id}
                          type="button"
                          disabled={isBackwardLocked}
                          onClick={() => {
                            if (isBackwardLocked) return;
                            setCurrentIdx(idx);
                            setHintModal(null);
                            setRoomError(null);
                          }}
                          className={`relative flex h-10 items-center justify-center rounded-xl text-xs font-bold transition sm:h-9 ${cellClass}`}
                        >
                          {idx + 1}
                          {isFlagged && !isActive && (
                            <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-brand" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Status Legend */}
                <div className="flex flex-wrap gap-x-3 gap-y-1.5 border-t pt-3 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-xs bg-brand" /> Current
                  </span>
                  {submitted ? (
                    <>
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500/40" /> Correct
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2.5 w-2.5 rounded-xs bg-red-500/40" /> Missed
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500/40" /> Answered
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2.5 w-2.5 rounded-xs bg-brand/40" /> Flagged
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2.5 w-2.5 rounded-xs bg-muted" /> Unanswered
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Keyboard Shortcuts Card */}
              <div className="rounded-xl border bg-card p-4 space-y-2 text-xs text-muted-foreground">
                <div className="flex items-center gap-1.5 font-bold text-foreground">
                  <Keyboard className="h-3.5 w-3.5 text-brand" /> CBT Shortcuts
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1">
                  <span>
                    <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                      A–D
                    </kbd>{" "}
                    Choose
                  </span>
                  <span>
                    <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                      N / P
                    </kbd>{" "}
                    Next / Prev
                  </span>
                  <span>
                    <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                      R
                    </kbd>{" "}
                    Flag
                  </span>
                  <span>
                    <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                      C
                    </kbd>{" "}
                    Calc
                  </span>
                  <span>
                    <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                      F
                    </kbd>{" "}
                    Focus
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Scientific Calculator Modal */}
      <CbtCalculatorModal open={calcOpen} onClose={() => setCalcOpen(false)} />

      {/* ZOOMABLE DIAGRAM LIGHTBOX MODAL */}
      {zoomedImageUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setZoomedImageUrl(null)}
        >
          <div
            className="relative max-h-[90vh] max-w-4xl overflow-auto rounded-2xl border bg-white p-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setZoomedImageUrl(null)}
              className="absolute right-3 top-3 rounded-full bg-black/75 p-1.5 text-white hover:bg-black"
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={zoomedImageUrl}
              alt="Zoomed exhibit diagram"
              className="max-h-[82vh] w-auto object-contain"
            />
          </div>
        </div>
      )}

      {/* SOCRATIC HINT POPUP MODAL (Dedicated Pop-up Screen!) */}
      {hintModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-4">
          <div className="flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-xl border border-brand/35 bg-card shadow-2xl">
            <div className="flex shrink-0 items-center justify-between border-b bg-brand-light px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-light text-brand">
                  <Lightbulb className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-heading text-sm font-extrabold">
                    Socratic Hint · Question {hintModal.questionNumber}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {hintModal.topic} · No spoilers
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setHintModal(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="overflow-y-auto p-5 text-sm">
              {hintModal.loading ? (
                <div className="flex flex-col items-center justify-center gap-2.5 py-8 text-xs text-muted-foreground">
                  <Loader2 className="h-6 w-6 animate-spin text-brand" />
                  <span>Preparing a targeted clue without revealing the answer...</span>
                </div>
              ) : (
                <MathMarkdown
                  content={hintModal.body}
                  className="leading-relaxed text-foreground"
                />
              )}
            </div>

            <div className="flex items-center justify-between gap-2 border-t px-5 py-3">
              <button
                type="button"
                onClick={() => {
                  setHintModal(null);
                  if (currentQuestion) void handleOpenTutorPopup(currentQuestion);
                }}
                className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline"
              >
                <Bot className="h-3.5 w-3.5" /> Deep-dive in AI Tutor
              </button>
              <button
                type="button"
                onClick={() => setHintModal(null)}
                className="rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white hover:bg-brand-dark"
              >
                Got it, Back to Question
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PRACTICE ANSWER CHECK POPUP (practice mode only · 1 retry) */}
      {practiceFeedback && (() => {
        const fq = questions.find((x) => x.id === practiceFeedback.questionId);
        const res = practiceFeedback.result;
        const ok = Boolean(res?.isCorrect);
        const tone = practiceFeedback.loading
          ? "border-brand/40 bg-brand/10"
          : ok
            ? "border-emerald-500/40 bg-emerald-500/10"
            : "border-red-500/40 bg-red-500/10";
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-4">
            <div className="flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-xl border bg-card shadow-2xl">
              <div className={`flex shrink-0 items-center gap-3 border-b px-5 py-4 ${tone}`}>
                <div
                  className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                    practiceFeedback.loading
                      ? "bg-brand/20 text-brand"
                      : ok
                        ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-300"
                        : "bg-red-500/20 text-red-600 dark:text-red-300"
                  }`}
                >
                  {practiceFeedback.loading ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : ok ? (
                    <CheckCircle2 className="h-5 w-5" />
                  ) : (
                    <XCircle className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <h2 className="font-heading text-sm font-extrabold">
                    {practiceFeedback.loading
                      ? `Checking your answer (${practiceFeedback.chosenLetter})...`
                      : res?.headline || (ok ? "Correct!" : "Incorrect")}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    You picked option {practiceFeedback.chosenLetter}
                    {res ? ` · Attempt ${res.attemptNumber} of 2` : ""}
                  </p>
                </div>
              </div>

              <div className="overflow-y-auto p-5 text-sm">
                {practiceFeedback.loading ? (
                  <div className="flex flex-col items-center gap-2 py-6 text-xs text-muted-foreground">
                    <Loader2 className="h-6 w-6 animate-spin text-brand" />
                    <span>Your AI Examiner is reviewing your choice...</span>
                  </div>
                ) : (
                  <MathMarkdown
                    content={res?.comment || ""}
                    className="leading-relaxed text-foreground"
                  />
                )}
              </div>

              {!practiceFeedback.loading && res && (
                <div className="flex flex-wrap items-center justify-end gap-2 border-t px-5 py-3">
                  {res.canRetry ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (fq) clearMcqAnswerForRetry(fq.id);
                        setPracticeFeedback(null);
                      }}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-brand px-5 py-2 text-xs font-semibold text-white hover:bg-brand-dark"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Try Again (1 retry)
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        const last = practiceFeedback.isLast;
                        setPracticeFeedback(null);
                        if (last) {
                          setSubmitModalOpen(true);
                        } else {
                          navigateStep(1);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-5 py-2 text-xs font-extrabold text-white hover:bg-brand-dark"
                    >
                      {practiceFeedback.isLast
                        ? "Finish & Review Exam"
                        : "Continue to Next Question"}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* EMBEDDED AI TUTOR POPUP (auto-detected subject & topic, read-only) */}
      {tutorModal && tutorModal.phase !== "session" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-4">
          <div className="flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-xl border bg-card shadow-2xl">
            <div className="flex shrink-0 items-center justify-between border-b px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand/15 text-brand">
                  <GraduationCap className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-heading text-sm font-extrabold">Study This Topic with AI Tutor</h2>
                  <p className="text-xs text-muted-foreground">
                    Subject &amp; topic detected automatically from your question.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={tutorModal.phase === "starting"}
                onClick={() => setTutorModal(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted disabled:opacity-40"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 overflow-y-auto p-5 text-xs">
              {tutorModal.phase === "detecting" ? (
                <div className="flex flex-col items-center gap-2 py-8 text-muted-foreground">
                  <Loader2 className="h-6 w-6 animate-spin text-brand" />
                  <span>Detecting the subject and topic of this question...</span>
                </div>
              ) : (
                <>
                  {tutorModal.error && (
                    <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 font-semibold text-red-700 dark:text-red-300">
                      {tutorModal.error}
                    </div>
                  )}
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <div className="rounded-xl border bg-background px-3.5 py-2.5">
                      <p className="text-xs font-bold text-muted-foreground">
                        Subject
                      </p>
                      <p className="mt-0.5 font-extrabold">{tutorModal.subject}</p>
                    </div>
                    <div className="rounded-xl border bg-background px-3.5 py-2.5">
                      <p className="text-xs font-bold text-muted-foreground">
                        Topic
                      </p>
                      <p className="mt-0.5 font-extrabold">{tutorModal.topic}</p>
                    </div>
                  </div>
                  <div className="rounded-xl border border-brand/25 bg-brand/5 px-3.5 py-2.5 text-muted-foreground">
                    <p className="inline-flex items-center gap-1.5 font-bold text-foreground">
                      <Lock className="h-3.5 w-3.5 text-brand" /> Auto-set · not editable
                    </p>
                    <p className="mt-1 leading-relaxed">{tutorModal.focusNote}</p>
                  </div>
                  <p className="rounded-xl bg-muted/50 px-3.5 py-2 text-xs text-muted-foreground">
                    Your tutor will build a Study Outline around this topic. This session is saved to
                    your Tutor past sessions, and the back button returns you to this question.
                  </p>
                </>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t px-5 py-3">
              <button
                type="button"
                disabled={tutorModal.phase === "starting"}
                onClick={() => setTutorModal(null)}
                className="rounded-xl border px-4 py-2 text-xs font-bold disabled:opacity-40"
              >
                Back to Question
              </button>
              <button
                type="button"
                disabled={tutorModal.phase === "detecting" || tutorModal.phase === "starting"}
                onClick={() => void handleStartTutorSession()}
                className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-extrabold text-white disabled:opacity-50"
              >
                {tutorModal.phase === "starting" ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Building Outline...
                  </>
                ) : (
                  <>
                    <Eye className="h-3.5 w-3.5" /> Build Outline &amp; Start
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {tutorModal && tutorModal.phase === "session" && tutorModal.session && firebaseUser && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/75 p-3 sm:p-6">
          <div className="mx-auto max-w-6xl rounded-xl border bg-background p-3 shadow-2xl sm:p-4">
            <GuidedTutorSession
              uid={firebaseUser.uid}
              session={tutorModal.session}
              language={profile?.preferredLanguage || "en"}
              backLabel="Back to Exam Question"
              compactModal
              onBack={() => setTutorModal(null)}
            />
          </div>
        </div>
      )}

      {/* Submit Confirmation Modal */}
      {submitModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4">
          <div className="max-h-[90dvh] w-full max-w-md space-y-4 overflow-y-auto rounded-xl border bg-card p-5 shadow-2xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600">
                  <CheckCircle2 className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-heading text-base font-extrabold">
                    Submit Exam for Grading?
                  </h2>
                  <p className="text-xs text-muted-foreground">{activeExamLabel}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSubmitModalOpen(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-2xl border bg-background p-3">
                <p className="font-heading text-xl font-extrabold text-emerald-600">
                  {stats.answeredCount}
                </p>
                <p className="text-xs text-muted-foreground">Answered</p>
              </div>
              <div className="rounded-2xl border bg-background p-3">
                <p
                  className={`font-heading text-xl font-extrabold ${
                    stats.unansweredCount > 0 ? "text-red-500" : "text-foreground"
                  }`}
                >
                  {stats.unansweredCount}
                </p>
                <p className="text-xs text-muted-foreground">Unanswered</p>
              </div>
              <div className="rounded-2xl border bg-background p-3">
                <p
                  className={`font-heading text-xl font-extrabold ${
                    stats.flaggedCount > 0 ? "text-brand" : "text-foreground"
                  }`}
                >
                  {stats.flaggedCount}
                </p>
                <p className="text-xs text-muted-foreground">Flagged</p>
              </div>
            </div>

            {(stats.unansweredCount > 0 || stats.flaggedCount > 0) && (
              <div className="space-y-2.5 rounded-xl border border-brand/30 bg-brand-light p-3 text-xs text-brand">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    You still have{" "}
                    {stats.unansweredCount > 0
                      ? `${stats.unansweredCount} unanswered question${
                          stats.unansweredCount === 1 ? "" : "s"
                        }`
                      : ""}
                    {stats.unansweredCount > 0 && stats.flaggedCount > 0 ? " and " : ""}
                    {stats.flaggedCount > 0
                      ? `${stats.flaggedCount} flagged item${stats.flaggedCount === 1 ? "" : "s"}`
                      : ""}
                    . You can jump straight to them or submit now for AI Diagnosis.
                  </span>
                </div>
                <div className="flex flex-wrap gap-2 pl-6">
                  {stats.unansweredCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const firstUnanswered = questions.findIndex((q) =>
                          q.type === "mcq"
                            ? !mcqAnswers[q.id]
                            : !hasTheoryResponse(
                                q,
                                theoryAnswers,
                                theoryPartAnswers,
                                handwritingPreview
                              )
                        );
                        setSubmitModalOpen(false);
                        setNavFilter("unanswered");
                        if (firstUnanswered >= 0) setCurrentIdx(firstUnanswered);
                      }}
                      className="rounded-lg bg-background px-2.5 py-1 font-bold text-foreground shadow-xs hover:text-brand"
                    >
                      Jump to First Unanswered
                    </button>
                  )}
                  {stats.flaggedCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const firstFlagged = questions.findIndex((q) => Boolean(flagged[q.id]));
                        setSubmitModalOpen(false);
                        setNavFilter("flagged");
                        if (firstFlagged >= 0) setCurrentIdx(firstFlagged);
                      }}
                      className="rounded-lg bg-background px-2.5 py-1 font-bold text-foreground shadow-xs hover:text-brand"
                    >
                      Jump to First Flagged
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSubmitModalOpen(false)}
                className="rounded-xl border bg-background px-4 py-2 text-xs font-bold hover:border-brand/40"
              >
                Keep Reviewing
              </button>
              <button
                type="button"
                onClick={() => void executeSubmitExam(false)}
                className="rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
              >
                Submit &amp; Score Exam
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Student Report Question / Answer Error Modal (with Instant Independent Re-Check) */}
      {reportModalOpen && currentQuestion && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-4">
          <div className="flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-xl border bg-card shadow-2xl">
            <div className="flex shrink-0 items-center justify-between border-b px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-300">
                  <AlertTriangle className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="font-heading text-sm font-extrabold">
                    Report Question or Answer Issue
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Question {currentIdx + 1} · Instant Chief Examiner re-check
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReportModalOpen(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
                aria-label="Close report dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 overflow-y-auto p-5 text-xs">
              {reportResult ? (
                <div className="space-y-3">
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-emerald-800 dark:text-emerald-200">
                    <p className="font-bold">Report logged for our academic team</p>
                    <p className="mt-1 leading-relaxed">
                      Thank you for helping keep Akeko+ 100% accurate.
                    </p>
                  </div>
                  {reportResult.aiAudit && (
                    <div
                      className={`rounded-xl border p-3.5 space-y-1.5 ${
                        reportResult.aiAudit.agreedWithKey
                          ? "border-border bg-background"
                          : "border-amber-500/40 bg-amber-500/10"
                      }`}
                    >
                      <p className="font-extrabold text-foreground">
                        {reportResult.aiAudit.agreedWithKey
                          ? `Independent Audit Confirmed Option ${reportResult.aiAudit.verifiedLetter}`
                          : `Answer Key Updated to Option ${reportResult.aiAudit.verifiedLetter}`}
                      </p>
                      {reportResult.aiAudit.briefProof && (
                        <MathMarkdown
                          content={reportResult.aiAudit.briefProof}
                          className="text-xs leading-relaxed text-foreground"
                        />
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <p className="leading-relaxed text-muted-foreground">
                    Think the marked answer is wrong, the options are ambiguous, or there is a
                    typo? Submit a report and Akeko+ will immediately run an independent blind
                    verification and notify our exam reviewers.
                  </p>
                  {reportError && (
                    <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 font-semibold text-red-700 dark:text-red-300">
                      {reportError}
                    </div>
                  )}
                  <div>
                    <label className="font-bold text-foreground">
                      What looks wrong? (optional)
                    </label>
                    <textarea
                      rows={3}
                      value={reportNote}
                      onChange={(e) => setReportNote(e.target.value)}
                      placeholder="e.g. The explanation calculates $450 (Option B), but Option A ($400) was marked correct."
                      className="mt-1.5 w-full rounded-xl border bg-background p-3 text-xs focus:border-brand focus:outline-none"
                    />
                  </div>
                </>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t px-5 py-3">
              <button
                type="button"
                onClick={() => setReportModalOpen(false)}
                className="rounded-xl border bg-background px-4 py-2 text-xs font-bold"
              >
                {reportResult ? "Back to Question" : "Cancel"}
              </button>
              {!reportResult && (
                <button
                  type="button"
                  disabled={reportSubmitting}
                  onClick={async () => {
                    setReportSubmitting(true);
                    setReportError(null);
                    try {
                      const res = await callReportQuestionError({
                        question: currentQuestion.question,
                        subject,
                        examType,
                        topic: currentQuestion.topic,
                        questionDocId: currentQuestion.id,
                        options: currentQuestion.options,
                        claimedCorrectAnswer: currentQuestion.correctAnswer,
                        studentAnswer: mcqAnswers[currentQuestion.id] || "",
                        explanation: currentQuestion.explanation,
                        studentNote: reportNote.trim() || undefined,
                        imageUrl: currentQuestion.imageUrl,
                      });
                      if (
                        res.aiAudit &&
                        !res.aiAudit.agreedWithKey &&
                        res.aiAudit.verifiedLetter
                      ) {
                        patchQuestionCorrectAnswer(
                          currentQuestion.id,
                          res.aiAudit.verifiedLetter,
                          res.aiAudit.briefProof || currentQuestion.explanation
                        );
                      }
                      setReportResult(res);
                    } catch (err) {
                      setReportError(
                        err instanceof Error
                          ? err.message
                          : "Could not submit report right now. Please try again."
                      );
                    } finally {
                      setReportSubmitting(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white hover:bg-brand-dark disabled:opacity-50"
                >
                  {reportSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {reportSubmitting ? "Auditing & Reporting..." : "Run Audit & Report"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Exit Confirmation Modal */}
      {exitModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4">
          <div className="max-h-[90dvh] w-full max-w-sm space-y-4 overflow-y-auto rounded-xl border bg-card p-5 shadow-2xl sm:p-6">
            <h2 className="font-heading text-base font-extrabold">Pause &amp; Return to Hub?</h2>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Your progress ({stats.answeredCount}/{questions.length} answered) stays saved in this
              browser so you can resume from the Exam Prep Hub anytime, or you can discard this
              attempt.
            </p>
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setExitModalOpen(false)}
                className="rounded-xl border bg-background px-3.5 py-2 text-xs font-bold"
              >
                Stay in Exam
              </button>
              <button
                type="button"
                onClick={() => {
                  setExitModalOpen(false);
                  setFocusMode(false);
                  clearQuestions();
                  setStage("hub");
                }}
                className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs font-bold text-red-600 dark:text-red-400"
              >
                Discard
              </button>
              <button
                type="button"
                onClick={() => {
                  setExitModalOpen(false);
                  setFocusMode(false);
                  setStage("hub");
                }}
                className="rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white"
              >
                Save &amp; Pause
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ExamPrepCbtPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-brand" />
        </div>
      }
    >
      <ExamPrepCbtPageInner />
    </Suspense>
  );
}
