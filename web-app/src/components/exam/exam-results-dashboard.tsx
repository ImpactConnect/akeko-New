"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookmarkPlus,
  Bot,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  FileText,
  Gauge,
  Loader2,
  Printer,
  RotateCcw,
  Share2,
  Layers,
  Target,
  Trophy,
  Users,
  XCircle,
} from "lucide-react";
import { ShareToStudyGroupModal } from "@/components/community/share-to-study-group-modal";
import { WeaknessDiagnosisModal } from "@/components/weakness/weakness-diagnosis-modal";
import { useAuth } from "@/components/providers/app-providers";
import { MathMarkdown } from "@/components/ui/math-markdown";
import type { ExamQuestionItem, RagEvaluation } from "@/stores/use-exam-session-store";
import {
  callCreatePeerChallenge,
  callExamPrepAnalyzeResults,
  computeSessionWeightedScore,
  computeTheoryMarks,
  fetchPeerChallenge,
  hasTheoryResponse,
  saveMissedExamQuestionsDeck,
  type ExamDiagnosisResult,
  type PeerChallengeItem,
  type StudentWeaknessItem,
} from "@/services/exam-web-service";

interface ExamResultsDashboardProps {
  uid: string;
  examLabel: string;
  subject: string;
  mode: "practice" | "cbt";
  elapsedSeconds: number;
  questions: ExamQuestionItem[];
  mcqAnswers: Record<string, string>;
  theoryAnswers: Record<string, string>;
  theoryPartAnswers?: Record<string, Record<string, string>>;
  ragEvaluations: Record<string, RagEvaluation>;
  questionTimings?: Record<string, number>;
  practiceAttempts?: Record<string, number>;
  confidenceTags?: Record<string, "sure" | "guessing">;
  challengeCode?: string | null;
  onReviewQuestions: (missedOnly: boolean) => void;
  onRetakeMissed: (missedQuestions: ExamQuestionItem[]) => void;
  onBackToHub: () => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m === 0) return `${s}s`;
  return `${m}m ${String(s).padStart(2, "0")}s`;
}

export function ExamResultsDashboard({
  uid,
  examLabel,
  subject,
  mode,
  elapsedSeconds,
  questions,
  mcqAnswers,
  theoryAnswers,
  theoryPartAnswers = {},
  ragEvaluations,
  questionTimings = {},
  practiceAttempts = {},
  confidenceTags = {},
  challengeCode = null,
  onReviewQuestions,
  onRetakeMissed,
  onBackToHub,
}: ExamResultsDashboardProps) {
  const { profile } = useAuth();
  const [diagnoseItem, setDiagnoseItem] = useState<StudentWeaknessItem | null>(null);
  const [loadingDiagnosis, setLoadingDiagnosis] = useState(true);
  const [diagnosisRes, setDiagnosisRes] = useState<ExamDiagnosisResult | null>(null);
  const [savingFlashcards, setSavingFlashcards] = useState(false);
  const [savedFlashcards, setSavedFlashcards] = useState(false);
  const [creatingChallenge, setCreatingChallenge] = useState(false);
  const [sharedCode, setSharedCode] = useState<string | null>(challengeCode);
  const [copiedCode, setCopiedCode] = useState(false);
  const [challengeBoard, setChallengeBoard] = useState<PeerChallengeItem | null>(null);
  const [shareGroupOpen, setShareGroupOpen] = useState(false);

  const evalRows = questions.map((q) => {
    if (q.type === "mcq") {
      const picked = (mcqAnswers[q.id] || "").toUpperCase();
      const correct = q.correctAnswer.toUpperCase();
      return {
        q,
        answered: Boolean(picked),
        isCorrect: Boolean(picked) && picked === correct,
        chosen: picked || "Skipped",
        correct,
        earnedMarks: Boolean(picked) && picked === correct ? 1 : 0,
        maxMarks: 1,
        rag: undefined as RagEvaluation | undefined,
      };
    }
    const answered = hasTheoryResponse(q, theoryAnswers, theoryPartAnswers);
    const partText = Object.entries(theoryPartAnswers[q.id] || {})
      .filter(([, v]) => String(v || "").trim().length > 0)
      .map(([k, v]) => `${k}: ${v}`)
      .join(" | ");
    const combinedText = (theoryAnswers[q.id] || "").trim() || partText;
    const rag = ragEvaluations[q.id];
    const marks = computeTheoryMarks(q, rag);
    return {
      q,
      answered,
      isCorrect: Boolean(rag?.is_correct),
      chosen: combinedText ? combinedText.slice(0, 160) : answered ? "Handwritten Working" : "Skipped",
      correct: q.correctAnswer || "Marking Scheme",
      earnedMarks: marks.earned,
      maxMarks: marks.max,
      rag,
    };
  });

  const weighted = computeSessionWeightedScore({
    questions,
    mcqAnswers,
    ragEvaluations,
  });

  const totalCount = Math.max(1, evalRows.length);
  const correctCount = evalRows.filter((r) => r.isCorrect).length;
  const skippedCount = evalRows.filter((r) => !r.answered).length;
  const wrongCount = evalRows.length - correctCount - skippedCount;
  const scorePercent = weighted.scorePercent;
  const passed = scorePercent >= 70;
  const missedQuestions = evalRows.filter((r) => !r.isCorrect).map((r) => r.q);
  const theoryRows = evalRows.filter((r) => r.q.type === "theory");

  useEffect(() => {
    let active = true;
    setLoadingDiagnosis(true);
    callExamPrepAnalyzeResults({
      examType: examLabel,
      subject,
      correctCount,
      totalCount: evalRows.length,
      items: evalRows.map((r) => ({
        topic: r.q.topic || subject,
        question: r.q.question,
        options: r.q.options,
        explanation: r.q.explanation,
        chosen: r.chosen,
        correct: r.correct,
        isCorrect: r.isCorrect,
        timeSpentSec: questionTimings[r.q.id] ?? undefined,
        attempts: practiceAttempts[r.q.id] ?? 1,
      })),
    })
      .then((res) => {
        if (active) setDiagnosisRes(res);
      })
      .catch(() => {
        // Fallback stats still render cleanly
      })
      .finally(() => {
        if (active) setLoadingDiagnosis(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [examLabel, subject, correctCount, evalRows.length]);

  useEffect(() => {
    if (!sharedCode) return;
    fetchPeerChallenge(sharedCode)
      .then((c) => {
        if (c) setChallengeBoard(c);
      })
      .catch(() => {});
  }, [sharedCode]);

  const handleCreateChallenge = async () => {
    if (creatingChallenge || questions.length < 3) return;
    setCreatingChallenge(true);
    try {
      const res = await callCreatePeerChallenge({
        title: `${examLabel} Challenge`,
        subject,
        examType: examLabel,
        durationMinutes: Math.max(10, Math.min(45, questions.length * 2)),
        questions: questions.slice(0, 20),
        creatorCorrect: correctCount,
        creatorScorePercent: scorePercent,
        creatorElapsedSeconds: elapsedSeconds,
      });
      setSharedCode(res.code);
    } finally {
      setCreatingChallenge(false);
    }
  };

  const handleCopyChallenge = () => {
    if (!sharedCode || typeof window === "undefined") return;
    const url = `${window.location.origin}/exam-prep?challenge=${sharedCode}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2500);
  };

  const handleSaveFlashcards = async () => {
    if (savingFlashcards || savedFlashcards || missedQuestions.length === 0) return;
    setSavingFlashcards(true);
    try {
      await saveMissedExamQuestionsDeck({
        uid,
        examType: examLabel,
        subject,
        questions: missedQuestions,
      });
      setSavedFlashcards(true);
    } finally {
      setSavingFlashcards(false);
    }
  };

  const weakestTopic =
    diagnosisRes?.diagnosis.topWeakTopic ||
    diagnosisRes?.topicBreakdown?.[0]?.topic ||
    missedQuestions[0]?.topic ||
    subject;

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBackToHub}
          className="inline-flex items-center gap-1.5 rounded-xl border bg-card px-3.5 py-2 text-xs font-bold hover:border-brand"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Exam Prep Hub
        </button>
        <span className="rounded-full border bg-card px-3 py-1 text-xs font-bold text-muted-foreground">
          {examLabel} · {subject} · {mode === "cbt" ? "Timed CBT" : "Study Practice"}
        </span>
      </div>

      {/* 1. SCORE & READINESS HERO CARD */}
      <div
        className={`rounded-xl border p-6 shadow-sm ${
          passed
            ? "border-emerald-500/35 bg-card"
            : "border-brand/35 bg-card"
        }`}
      >
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
          <div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-xs font-extrabold ${
                passed
                  ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                  : "bg-brand-light text-brand"
              }`}
            >
              <Award className="h-3.5 w-3.5" />
              {passed ? "Strong Exam Readiness" : "Learning Gaps Identified"}
            </span>
            <h1 className="mt-2 font-heading text-2xl font-extrabold sm:text-3xl">
              {diagnosisRes?.diagnosis.headline ||
                (weighted.hasTheory
                  ? `You earned ${weighted.earnedMarks} / ${weighted.maxMarks} marks (${scorePercent}%)`
                  : `You scored ${correctCount} / ${evalRows.length} (${scorePercent}%)`)}
            </h1>
            <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-muted-foreground sm:text-sm">
              {diagnosisRes?.diagnosis.summary ||
                `Review your missed questions below or launch a quick AI Tutor session on your weakest topic to turn this into an A1/300+ score.`}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            <div className="rounded-2xl border bg-background/90 px-5 py-3 text-center">
              <p className="font-heading text-3xl font-extrabold text-brand">{scorePercent}%</p>
              <p className="text-xs font-bold text-muted-foreground">
                {weighted.hasTheory
                  ? `${weighted.earnedMarks} / ${weighted.maxMarks} marks`
                  : `${correctCount} / ${evalRows.length}`}
              </p>
            </div>
          </div>
        </div>

        {/* Stat Breakdown Pills */}
        <div className="mt-5 grid gap-2.5 sm:grid-cols-4">
          <div className="flex items-center gap-2 rounded-xl border bg-background/80 px-3.5 py-2.5 text-xs font-bold">
            <CheckCircle2 className="h-4 w-4 text-emerald-500" /> Correct: {correctCount}
          </div>
          <div className="flex items-center gap-2 rounded-xl border bg-background/80 px-3.5 py-2.5 text-xs font-bold">
            <XCircle className="h-4 w-4 text-rose-500" /> Missed: {wrongCount}
          </div>
          <div className="flex items-center gap-2 rounded-xl border bg-background/80 px-3.5 py-2.5 text-xs font-bold">
            <Target className="h-4 w-4 text-brand" /> Skipped: {skippedCount}
          </div>
          <div className="flex items-center gap-2 rounded-xl border bg-background/80 px-3.5 py-2.5 text-xs font-bold">
            <Clock className="h-4 w-4 text-cyan-500" /> Time: {formatDuration(elapsedSeconds)}
          </div>
        </div>

        {/* ONE-CLICK REMEDIATION ACTION STRIP */}
        <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-foreground/10 pt-4">
          {missedQuestions.length > 0 && (
            <button
              type="button"
              onClick={() => onReviewQuestions(true)}
              className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-white shadow-sm"
            >
              <Eye className="h-3.5 w-3.5" /> Review Missed Only ({missedQuestions.length})
            </button>
          )}

          <button
            type="button"
            onClick={() => onReviewQuestions(false)}
            className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-4 py-2 text-xs font-bold hover:border-brand"
          >
            Review All ({evalRows.length})
          </button>

          {theoryRows.length > 0 && (
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-4 py-2 text-xs font-bold hover:border-brand print:hidden"
            >
              <Printer className="h-3.5 w-3.5 text-brand" /> Print / Save Marked Script PDF
            </button>
          )}

          {missedQuestions.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => onRetakeMissed(missedQuestions)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-brand/40 bg-brand-light px-4 py-2 text-xs font-bold text-brand hover:bg-brand hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Retake Missed ({missedQuestions.length})
              </button>

              <button
                type="button"
                disabled={savingFlashcards || savedFlashcards}
                onClick={() => void handleSaveFlashcards()}
                className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-4 py-2 text-xs font-bold hover:border-brand disabled:opacity-60"
              >
                {savingFlashcards ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : savedFlashcards ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <BookmarkPlus className="h-3.5 w-3.5 text-brand" />
                )}
                {savedFlashcards ? "Saved to Flashcards" : "Save Missed to Flashcards"}
              </button>

              <Link
                href={`/tutor?openSubject=${encodeURIComponent(subject)}&openTopic=${encodeURIComponent(
                  weakestTopic
                )}`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-brand/15 px-4 py-2 text-xs font-extrabold text-brand hover:bg-brand hover:text-white"
              >
                <Bot className="h-3.5 w-3.5" /> Study &ldquo;{weakestTopic}&rdquo; with AI Tutor{" "}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </>
          )}

          {/* Share Exam Scorecard to Study Group */}
          <button
            type="button"
            onClick={() => setShareGroupOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-4 py-2 text-xs font-bold hover:border-brand"
          >
            <Users className="h-3.5 w-3.5 text-brand" /> Share to Study Group
          </button>

          {/* Peer / Class Friendly Mock Challenge Share Button */}
          {questions.length >= 3 &&
            (sharedCode ? (
              <button
                type="button"
                onClick={handleCopyChallenge}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 text-xs font-extrabold text-emerald-700 dark:text-emerald-300"
              >
                {copiedCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedCode ? "Challenge Link Copied!" : `Challenge Code: ${sharedCode}`}
              </button>
            ) : (
              <button
                type="button"
                disabled={creatingChallenge}
                onClick={() => void handleCreateChallenge()}
                className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-4 py-2 text-xs font-bold hover:border-brand disabled:opacity-50"
              >
                {creatingChallenge ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Share2 className="h-3.5 w-3.5 text-brand" />
                )}
                Challenge Classmates
              </button>
            ))}
        </div>
      </div>

      {/* SMART PACING & STAMINA COACH + PEER CHALLENGE LEADERBOARD */}
      {(diagnosisRes?.pacingCoach || (challengeBoard && challengeBoard.entries.length > 0)) && (
        <div className="grid gap-5 lg:grid-cols-12">
          {diagnosisRes?.pacingCoach && (
            <div
              className={`rounded-2xl border border-cyan-500/30 bg-cyan-500/5 p-5 ${
                challengeBoard && challengeBoard.entries.length > 0
                  ? "lg:col-span-6"
                  : "lg:col-span-12"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 font-heading text-sm font-extrabold text-cyan-700 dark:text-cyan-300">
                  <Gauge className="h-4 w-4" /> Smart Pacing &amp; Exam Stamina Coach
                </h2>
                <span className="rounded-full bg-cyan-500/15 px-2.5 py-0.5 text-xs font-extrabold text-cyan-700 dark:text-cyan-300">
                  Avg {diagnosisRes.pacingCoach.avgSecondsPerQuestion}s / Q
                </span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-foreground">
                {diagnosisRes.pacingCoach.summary}
              </p>
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                <span className="rounded-lg border bg-background px-2.5 py-1 font-semibold">
                  Rushed Wrong (&le;10s): <strong>{diagnosisRes.pacingCoach.rushedWrongCount}</strong>
                </span>
                <span className="rounded-lg border bg-background px-2.5 py-1 font-semibold">
                  Slow Stalls (&ge;60s): <strong>{diagnosisRes.pacingCoach.slowWrongCount}</strong>
                </span>
                {diagnosisRes.pacingCoach.shakyRetryCount > 0 && (
                  <span className="rounded-lg border bg-background px-2.5 py-1 font-semibold">
                    Won on 2nd Retry: <strong>{diagnosisRes.pacingCoach.shakyRetryCount}</strong>
                  </span>
                )}
                {(() => {
                  const luckyGuesses = evalRows.filter(
                    (r) => r.isCorrect && confidenceTags[r.q.id] === "guessing"
                  ).length;
                  const confidentWrong = evalRows.filter(
                    (r) => !r.isCorrect && confidenceTags[r.q.id] === "sure"
                  ).length;
                  return (
                    <>
                      {luckyGuesses > 0 && (
                        <span className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 font-semibold text-amber-700 dark:text-amber-300">
                          Lucky Guesses: <strong>{luckyGuesses}</strong>
                        </span>
                      )}
                      {confidentWrong > 0 && (
                        <span className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 font-semibold text-rose-700 dark:text-rose-300">
                          Confident Misconceptions: <strong>{confidentWrong}</strong>
                        </span>
                      )}
                    </>
                  );
                })()}
              </div>
              {(() => {
                const avgSec = Math.max(15, diagnosisRes.pacingCoach.avgSecondsPerQuestion || 30);
                const sinks = evalRows
                  .map((r, idx) => ({
                    idx: idx + 1,
                    topic: r.q.topic || subject,
                    sec: questionTimings[r.q.id] || 0,
                    isCorrect: r.isCorrect,
                  }))
                  .filter((x) => !x.isCorrect && x.sec >= Math.max(45, Math.round(avgSec * 1.6)))
                  .sort((a, b) => b.sec - a.sec)
                  .slice(0, 3);
                if (sinks.length === 0) return null;
                return (
                  <div className="mt-3 rounded-xl border border-amber-500/30 bg-background/85 p-3 text-xs">
                    <p className="font-bold text-amber-700 dark:text-amber-300">
                      Biggest Time Sinks (Consider flagging &amp; moving on earlier):
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {sinks.map((s) => (
                        <span
                          key={s.idx}
                          className="rounded-md border bg-card px-2 py-0.5 font-semibold"
                        >
                          Q#{s.idx} ({s.topic}) · {s.sec}s
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {challengeBoard && challengeBoard.entries.length > 0 && (
            <div
              className={`rounded-2xl border border-brand/30 bg-brand-light p-5 ${
                diagnosisRes?.pacingCoach ? "lg:col-span-6" : "lg:col-span-12"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 font-heading text-sm font-extrabold text-brand">
                  <Trophy className="h-4 w-4" /> Challenge Leaderboard · {challengeBoard.code}
                </h2>
                {challengeBoard.allowPublicCodeJoin && (
                  <button
                    type="button"
                    onClick={handleCopyChallenge}
                    className="text-xs font-bold text-brand hover:underline"
                  >
                    {copiedCode ? "Copied!" : "Copy Invite Link"}
                  </button>
                )}
              </div>

              {(() => {
                const vis = challengeBoard.rules?.leaderboardVisibility || "live";
                const windowOpen =
                  challengeBoard.availableUntilMs > 0 &&
                  challengeBoard.availableUntilMs > Date.now();
                const isCoordinator = challengeBoard.creatorUid === uid;
                if (!isCoordinator && vis === "coordinator_only") {
                  return (
                    <p className="mt-3 rounded-xl border bg-background p-3.5 text-xs text-muted-foreground">
                      Your score has been submitted. Rankings for this challenge are visible to the
                      coordinator only.
                    </p>
                  );
                }
                if (!isCoordinator && vis === "after_window" && windowOpen) {
                  return (
                    <p className="mt-3 rounded-xl border bg-background p-3.5 text-xs text-muted-foreground">
                      Your score is locked in! Full class rankings unlock after{" "}
                      {new Date(challengeBoard.availableUntilMs).toLocaleString("en-NG")}.
                    </p>
                  );
                }
                return (
                  <div className="mt-3 space-y-1.5">
                    {challengeBoard.entries.slice(0, 8).map((ent, idx) => (
                      <div
                        key={ent.uid}
                        className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                          ent.uid === uid
                            ? "border-brand bg-brand/10 font-extrabold"
                            : "bg-background"
                        }`}
                      >
                        <span>
                          #{idx + 1} {ent.name} {ent.uid === uid ? "(You)" : ""}
                        </span>
                        <span className="font-bold">
                          {ent.scorePercent}% · {formatDuration(ent.elapsedSeconds)}
                        </span>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* 2. TOPIC BREAKDOWN & AI WEAKNESS DIAGNOSIS */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Topic-by-Topic Bars */}
        <div className="rounded-2xl border bg-card p-5 lg:col-span-6">
          <h2 className="font-heading text-sm font-extrabold">Topic Accuracy Breakdown</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Automatically synced to your Learning Gap Tracker &amp; AI Academic Coach.
          </p>

          {loadingDiagnosis ? (
            <div className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-brand" /> Analyzing topic strengths &amp;
              weaknesses...
            </div>
          ) : (diagnosisRes?.topicBreakdown || []).length === 0 ? (
            <p className="mt-4 text-xs text-muted-foreground">
              General subject performance recorded ({scorePercent}%).
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {diagnosisRes!.topicBreakdown.map((t) => (
                <div key={t.topic} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold">{t.topic}</span>
                    <span className="font-extrabold">
                      {t.correct}/{t.total} ({t.percent}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className={`h-full rounded-full ${
                        t.percent >= 75
                          ? "bg-emerald-500"
                          : t.percent >= 50
                            ? "bg-brand"
                            : "bg-rose-500"
                      }`}
                      style={{ width: `${Math.max(5, t.percent)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* AI Examiner Recommendations */}
        <div className="rounded-2xl border bg-card p-5 lg:col-span-6">
          <h2 className="flex items-center gap-1.5 font-heading text-sm font-extrabold">
            <Layers className="h-4 w-4 text-brand" /> AI Chief Examiner Recommendations
          </h2>
          {loadingDiagnosis ? (
            <div className="mt-4 space-y-2">
              <div className="h-8 animate-pulse rounded-xl bg-muted/60" />
              <div className="h-8 animate-pulse rounded-xl bg-muted/60" />
              <div className="h-8 animate-pulse rounded-xl bg-muted/60" />
            </div>
          ) : (
            <div className="mt-3 space-y-3 text-xs">
              {(diagnosisRes?.diagnosis.weaknesses || []).length > 0 && (
                <div>
                  <p className="mb-1.5 text-xs font-bold uppercase text-brand">
                    Priority Gaps to Close (Click any topic to launch AI Diagnosis)
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {diagnosisRes!.diagnosis.weaknesses.map((w) => (
                      <button
                        key={w}
                        type="button"
                        onClick={() =>
                          setDiagnoseItem({
                            id: `cbt_gap_${w.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`,
                            subject,
                            topic: w,
                            scorePercent: scorePercent,
                            gapType: "conceptual",
                            source: "exam_prep_cbt",
                          })
                        }
                        className="rounded-lg border border-brand/30 bg-brand-light px-2.5 py-1 font-bold text-brand transition hover:bg-brand hover:text-white"
                      >
                        {w} →
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <ul className="space-y-2">
                {(diagnosisRes?.diagnosis.recommendations || []).map((rec, i) => (
                  <li
                    key={i}
                    className="flex items-start gap-2 rounded-xl border bg-background p-2.5"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
                    <span>{rec}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
      {/* WRITTEN THEORY MARKED SCRIPT BREAKDOWN */}
      {theoryRows.length > 0 && (
        <div className="rounded-2xl border bg-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 font-heading text-base font-extrabold">
                <FileText className="h-4 w-4 text-brand" />
                Written Theory Marked Script ({weighted.theoryEarned} / {weighted.theoryMax} marks)
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Part-by-part partial rubric scores, examiner comments, and full-marks model answers.
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3 py-1.5 text-xs font-bold hover:border-brand print:hidden"
            >
              <Printer className="h-3.5 w-3.5 text-brand" /> Print / PDF
            </button>
          </div>

          <div className="space-y-4">
            {theoryRows.map((row, idx) => (
              <div
                key={row.q.id}
                className="rounded-xl border bg-background p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <span className="text-xs font-extrabold uppercase tracking-wide text-brand">
                      Question {row.q.questionNumber ?? idx + 1}
                      {row.q.topic ? ` · ${row.q.topic}` : ""}
                    </span>
                    <div className="mt-1 text-sm font-semibold">
                      <MathMarkdown content={row.q.question} />
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-extrabold ${
                      row.earnedMarks >= Math.ceil(row.maxMarks * 0.6)
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : "bg-brand-light text-brand"
                    }`}
                  >
                    {row.earnedMarks} / {row.maxMarks} marks
                  </span>
                </div>

                {row.rag?.transcribedText && (
                  <div className="rounded-lg border bg-card p-3 text-xs">
                    <p className="font-bold text-muted-foreground">Transcribed Handwritten Working:</p>
                    <div className="mt-1">
                      <MathMarkdown content={row.rag.transcribedText} />
                    </div>
                  </div>
                )}

                {row.rag?.parts && row.rag.parts.length > 0 ? (
                  <div className="space-y-2.5">
                    {row.rag.parts.map((pt) => (
                      <div key={pt.id} className="rounded-lg border bg-card p-3 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between gap-2 font-bold">
                          <span>Part {pt.label}</span>
                          <span className="text-brand">
                            {pt.awarded} / {pt.maxMarks} marks
                          </span>
                        </div>
                        <MathMarkdown content={pt.feedback} />
                        {pt.pointsHit.length > 0 && (
                          <p className="text-emerald-700 dark:text-emerald-300">
                            <strong>Earned marks:</strong> {pt.pointsHit.join(" · ")}
                          </p>
                        )}
                        {pt.pointsMissed.length > 0 && (
                          <p className="text-rose-700 dark:text-rose-300">
                            <strong>Missed points:</strong> {pt.pointsMissed.join(" · ")}
                          </p>
                        )}
                        {pt.modelAnswer && (
                          <details className="pt-1">
                            <summary className="cursor-pointer font-bold text-brand">
                              View Full-Marks Model Answer
                            </summary>
                            <div className="mt-1.5 rounded-lg bg-background p-2.5">
                              <MathMarkdown content={pt.modelAnswer} />
                            </div>
                          </details>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-lg border bg-card p-3 text-xs text-muted-foreground">
                    {row.answered
                      ? row.rag?.explanation || "Submitted answer evaluated."
                      : "No answer provided for this question (0 marks)."}
                  </div>
                )}

                {row.rag?.overallRemark && (
                  <p className="text-xs font-semibold text-foreground/90">
                    Examiner Remark: {row.rag.overallRemark}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <ShareToStudyGroupModal
        open={shareGroupOpen}
        onClose={() => setShareGroupOpen(false)}
        postKind="report_share"
        title="Share Exam Scorecard to Study Group"
        defaultText={`Just completed **${examLabel}** (${subject}) — scored **${scorePercent}%** (${correctCount}/${totalCount}) in ${formatDuration(elapsedSeconds)}!`}
        attachment={{
          reportTitle: `${examLabel} · ${scorePercent}% (${correctCount}/${totalCount})`,
          highlight: `Subject: ${subject} · Time: ${formatDuration(elapsedSeconds)}`,
        }}
      />
      {diagnoseItem && (
        <WeaknessDiagnosisModal
          uid={uid}
          profile={profile || null}
          item={diagnoseItem}
          onClose={() => setDiagnoseItem(null)}
        />
      )}
    </div>
  );
}
