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
  Gauge,
  Loader2,
  RotateCcw,
  Share2,
  Sparkles,
  Target,
  Trophy,
  XCircle,
} from "lucide-react";
import type { ExamQuestionItem, RagEvaluation } from "@/stores/use-exam-session-store";
import {
  callCreatePeerChallenge,
  callExamPrepAnalyzeResults,
  fetchPeerChallenge,
  saveMissedExamQuestionsDeck,
  type ExamDiagnosisResult,
  type PeerChallengeItem,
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
  ragEvaluations: Record<string, RagEvaluation>;
  questionTimings?: Record<string, number>;
  practiceAttempts?: Record<string, number>;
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
  ragEvaluations,
  questionTimings = {},
  practiceAttempts = {},
  challengeCode = null,
  onReviewQuestions,
  onRetakeMissed,
  onBackToHub,
}: ExamResultsDashboardProps) {
  const [loadingDiagnosis, setLoadingDiagnosis] = useState(true);
  const [diagnosisRes, setDiagnosisRes] = useState<ExamDiagnosisResult | null>(null);
  const [savingFlashcards, setSavingFlashcards] = useState(false);
  const [savedFlashcards, setSavedFlashcards] = useState(false);
  const [creatingChallenge, setCreatingChallenge] = useState(false);
  const [sharedCode, setSharedCode] = useState<string | null>(challengeCode);
  const [copiedCode, setCopiedCode] = useState(false);
  const [challengeBoard, setChallengeBoard] = useState<PeerChallengeItem | null>(null);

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
      };
    }
    const text = (theoryAnswers[q.id] || "").trim();
    const rag = ragEvaluations[q.id];
    return {
      q,
      answered: Boolean(text),
      isCorrect: Boolean(rag?.is_correct),
      chosen: text ? text.slice(0, 140) : "Skipped",
      correct: q.correctAnswer || "Marking Scheme",
    };
  });

  const totalCount = Math.max(1, evalRows.length);
  const correctCount = evalRows.filter((r) => r.isCorrect).length;
  const skippedCount = evalRows.filter((r) => !r.answered).length;
  const wrongCount = evalRows.length - correctCount - skippedCount;
  const scorePercent = Math.round((correctCount / totalCount) * 100);
  const passed = scorePercent >= 70;
  const missedQuestions = evalRows.filter((r) => !r.isCorrect).map((r) => r.q);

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
        className={`rounded-3xl border p-6 shadow-sm ${
          passed
            ? "border-emerald-500/35 bg-gradient-to-br from-emerald-500/15 via-card to-cyan-500/10"
            : "border-amber-500/35 bg-gradient-to-br from-amber-500/15 via-card to-brand/10"
        }`}
      >
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
          <div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-[11px] font-extrabold ${
                passed
                  ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                  : "bg-amber-500/20 text-amber-700 dark:text-amber-300"
              }`}
            >
              <Award className="h-3.5 w-3.5" />
              {passed ? "Strong Exam Readiness" : "Learning Gaps Identified"}
            </span>
            <h1 className="mt-2 font-heading text-2xl font-extrabold sm:text-3xl">
              {diagnosisRes?.diagnosis.headline ||
                `You scored ${correctCount} / ${evalRows.length} (${scorePercent}%)`}
            </h1>
            <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-muted-foreground sm:text-sm">
              {diagnosisRes?.diagnosis.summary ||
                `Review your missed questions below or launch a quick AI Tutor session on your weakest topic to turn this into an A1/300+ score.`}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            <div className="rounded-2xl border bg-background/90 px-5 py-3 text-center">
              <p className="font-heading text-3xl font-extrabold text-brand">{scorePercent}%</p>
              <p className="text-[11px] font-bold text-muted-foreground">
                {correctCount} / {evalRows.length}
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
            <Target className="h-4 w-4 text-amber-500" /> Skipped: {skippedCount}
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
              className="ai-gradient-bg inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-white shadow-sm"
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

          {missedQuestions.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => onRetakeMissed(missedQuestions)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-xs font-bold text-amber-700 hover:bg-amber-500 hover:text-white dark:text-amber-300"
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
                ) : (
                  <BookmarkPlus className="h-3.5 w-3.5 text-brand" />
                )}
                {savedFlashcards ? "Saved to Flashcards ✓" : "Save Missed to Flashcards"}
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
                <span className="rounded-full bg-cyan-500/15 px-2.5 py-0.5 text-[11px] font-extrabold text-cyan-700 dark:text-cyan-300">
                  Avg {diagnosisRes.pacingCoach.avgSecondsPerQuestion}s / Q
                </span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-foreground">
                {diagnosisRes.pacingCoach.summary}
              </p>
              <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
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
              </div>
            </div>
          )}

          {challengeBoard && challengeBoard.entries.length > 0 && (
            <div
              className={`rounded-2xl border border-amber-500/30 bg-amber-500/5 p-5 ${
                diagnosisRes?.pacingCoach ? "lg:col-span-6" : "lg:col-span-12"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 font-heading text-sm font-extrabold text-amber-700 dark:text-amber-300">
                  <Trophy className="h-4 w-4" /> Challenge Leaderboard · {challengeBoard.code}
                </h2>
                {challengeBoard.allowPublicCodeJoin && (
                  <button
                    type="button"
                    onClick={handleCopyChallenge}
                    className="text-[11px] font-bold text-brand hover:underline"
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
          <p className="mt-0.5 text-[11px] text-muted-foreground">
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
                            ? "bg-amber-500"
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
            <Sparkles className="h-4 w-4 text-brand" /> AI Chief Examiner Recommendations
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
                  <p className="mb-1.5 text-[11px] font-bold uppercase text-amber-600 dark:text-amber-400">
                    Priority Gaps to Close
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {diagnosisRes!.diagnosis.weaknesses.map((w) => (
                      <span
                        key={w}
                        className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 font-bold text-amber-700 dark:text-amber-300"
                      >
                        {w}
                      </span>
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
    </div>
  );
}
