"use client";

import { useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Compass,
  Loader2,
  Layers,
  TrendingDown,
  TrendingUp,
  X,
  XCircle,
} from "lucide-react";
import {
  callAdaptiveDiagnosticStep,
  callExamPrepAnalyzeResults,
  type ExamDiagnosisResult,
} from "@/services/exam-web-service";
import type { ExamQuestionItem } from "@/stores/use-exam-session-store";

interface AdaptiveDiagnosticModalProps {
  open: boolean;
  onClose: () => void;
  levelLabel: string;
  suggestedSubjects: string[];
  onCompleted?: () => void;
}

const TOTAL_DIAGNOSTIC_QUESTIONS = 8;

interface AnsweredRecord {
  question: ExamQuestionItem;
  difficulty: "easy" | "medium" | "hard";
  chosenLetter: string;
  correctLetter: string;
  isCorrect: boolean;
  timeSpentSec: number;
}

function extractLetter(raw: string): string {
  const m = String(raw || "")
    .trim()
    .toUpperCase()
    .match(/^([A-E])\b/);
  return m ? m[1] : String(raw || "").trim().toUpperCase().slice(0, 1);
}

export function AdaptiveDiagnosticModal({
  open,
  onClose,
  levelLabel,
  suggestedSubjects,
  onCompleted,
}: AdaptiveDiagnosticModalProps) {
  const [stage, setStage] = useState<"setup" | "testing" | "summary">("setup");
  const [subject, setSubject] = useState(suggestedSubjects[0] || "Mathematics");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [currentDifficulty, setCurrentDifficulty] = useState<"easy" | "medium" | "hard">("medium");
  const [currentQuestion, setCurrentQuestion] = useState<ExamQuestionItem | null>(null);
  const [questionStartedAt, setQuestionStartedAt] = useState<number>(Date.now());
  const [records, setRecords] = useState<AnsweredRecord[]>([]);
  const [pickedLetter, setPickedLetter] = useState<string | null>(null);
  const [diagnosis, setDiagnosis] = useState<ExamDiagnosisResult | null>(null);

  if (!open) return null;

  const resetAndClose = () => {
    setStage("setup");
    setError(null);
    setCurrentQuestion(null);
    setRecords([]);
    setPickedLetter(null);
    setDiagnosis(null);
    onClose();
  };

  const fetchNextQuestion = async (
    targetSubject: string,
    hist: Array<{ topic: string; difficulty: string; isCorrect: boolean }>
  ) => {
    setLoading(true);
    setError(null);
    setPickedLetter(null);
    try {
      const res = await callAdaptiveDiagnosticStep({
        subject: targetSubject,
        level: levelLabel,
        history: hist,
      });
      setCurrentDifficulty(res.difficulty);
      setCurrentQuestion(res.question);
      setQuestionStartedAt(Date.now());
      setStage("testing");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not generate diagnostic question right now."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleStart = () => {
    const cleanSub = subject.trim();
    if (!cleanSub) {
      setError("Please enter or pick a subject/course first.");
      return;
    }
    setRecords([]);
    setDiagnosis(null);
    void fetchNextQuestion(cleanSub, []);
  };

  const handlePickOption = (optIndex: number) => {
    if (!currentQuestion || pickedLetter || loading) return;
    const chosen = ["A", "B", "C", "D", "E"][optIndex] || "A";
    const correct = extractLetter(currentQuestion.correctAnswer || "");
    const elapsed = Math.max(2, Math.round((Date.now() - questionStartedAt) / 1000));
    const isCorrect = Boolean(correct && chosen === correct);

    setPickedLetter(chosen);
    setRecords((prev) => [
      ...prev,
      {
        question: currentQuestion,
        difficulty: currentDifficulty,
        chosenLetter: chosen,
        correctLetter: correct || chosen,
        isCorrect,
        timeSpentSec: elapsed,
      },
    ]);
  };

  const handleAdvance = async () => {
    if (records.length < TOTAL_DIAGNOSTIC_QUESTIONS) {
      const hist = records.map((r) => ({
        topic: r.question.topic || subject,
        difficulty: r.difficulty,
        isCorrect: r.isCorrect,
      }));
      await fetchNextQuestion(subject.trim(), hist);
      return;
    }

    // Completed all 8 adaptive items — run EWMA & Weakness/Strength sync!
    setLoading(true);
    setError(null);
    try {
      const correctCount = records.filter((r) => r.isCorrect).length;
      const res = await callExamPrepAnalyzeResults({
        examType: "Adaptive Diagnostic",
        subject: subject.trim(),
        correctCount,
        totalCount: records.length,
        items: records.map((r) => ({
          topic: r.question.topic || subject.trim(),
          question: r.question.question,
          options: r.question.options,
          explanation: r.question.explanation,
          chosen: r.chosenLetter,
          correct: r.correctLetter,
          isCorrect: r.isCorrect,
          timeSpentSec: r.timeSpentSec,
          attempts: 1,
        })),
      });
      setDiagnosis(res);
      setStage("summary");
      onCompleted?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not finalize diagnostic report.");
      setStage("summary");
    } finally {
      setLoading(false);
    }
  };

  const correctCount = records.filter((r) => r.isCorrect).length;
  const scorePercent =
    records.length > 0 ? Math.round((correctCount / records.length) * 100) : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/15 text-violet-500">
              <Compass className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-heading text-sm font-extrabold">
                Adaptive Diagnostic Placement
              </h3>
              <p className="text-xs text-muted-foreground">
                8-question AI difficulty ladder · Instantly maps your strengths &amp; gaps.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 font-semibold text-rose-700 dark:text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {stage === "setup" && (
            <div className="space-y-4">
              <div className="rounded-xl border border-violet-500/25 bg-violet-500/5 p-3.5 text-[11.5px] leading-relaxed text-muted-foreground">
                <p className="font-bold text-foreground">How Adaptive Placement Works:</p>
                <p className="mt-1">
                  Starts at <strong>Medium</strong> difficulty. Answer right and the AI steps up to{" "}
                  <strong>Hard</strong> across a fresh topic; miss one and it calibrates down to{" "}
                  <strong>Easy</strong> to pinpoint the exact foundation gap. All results sync straight
                  to your <strong>Strengths, Weaknesses &amp; Mistake Vault</strong>.
                </p>
              </div>

              <div>
                <label className="font-bold">Subject or Course to Diagnose *</label>
                <input
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g. Biology, Mathematics, Basic Science, CSC 201"
                  className="mt-1 w-full rounded-xl border bg-background px-3 py-2 font-semibold focus:outline-none focus:border-brand"
                />
                {suggestedSubjects.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {suggestedSubjects.slice(0, 8).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setSubject(s)}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                          subject.toLowerCase() === s.toLowerCase()
                            ? "border-violet-500 bg-violet-500/15 text-violet-600 dark:text-violet-300"
                            : "bg-background text-muted-foreground hover:border-violet-400"
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={resetAndClose}
                  className="rounded-xl border px-4 py-2 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={loading || !subject.trim()}
                  onClick={handleStart}
                  className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1.5 rounded-xl px-5 py-2 font-extrabold text-white disabled:opacity-40"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Calibrating Q1...
                    </>
                  ) : (
                    <>
                      <Layers className="h-3.5 w-3.5" /> Start 8-Question Diagnostic
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {stage === "testing" && (
            <div className="space-y-4">
              {/* Progress Bar & Difficulty Pill */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded-md bg-violet-500/15 px-2 py-0.5 text-xs font-extrabold text-violet-600 dark:text-violet-300">
                    {subject.trim()}
                  </span>
                  <span className="font-extrabold text-foreground">
                    Question {Math.min(records.length + (pickedLetter ? 0 : 1), TOTAL_DIAGNOSTIC_QUESTIONS)} of{" "}
                    {TOTAL_DIAGNOSTIC_QUESTIONS}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {currentQuestion?.topic && (
                    <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-bold text-muted-foreground">
                      {currentQuestion.topic}
                    </span>
                  )}
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold uppercase ${
                      currentDifficulty === "hard"
                        ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                        : currentDifficulty === "easy"
                          ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                          : "bg-brand-light text-brand"
                    }`}
                  >
                    {currentDifficulty}
                  </span>
                </div>
              </div>

              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-violet-500 transition-colors"
                  style={{
                    width: `${Math.round(
                      ((records.length + (pickedLetter ? 0 : 0.35)) / TOTAL_DIAGNOSTIC_QUESTIONS) *
                        100
                    )}%`,
                  }}
                />
              </div>

              {loading && !pickedLetter ? (
                <div className="flex flex-col items-center justify-center py-10 text-center">
                  <Loader2 className="h-7 w-7 animate-spin text-violet-500" />
                  <p className="mt-2 font-bold">Adapting your next question...</p>
                </div>
              ) : currentQuestion ? (
                <>
                  <p className="text-sm font-bold leading-relaxed text-foreground">
                    {currentQuestion.question}
                  </p>

                  <div className="space-y-2">
                    {currentQuestion.options.map((opt, idx) => {
                      const letter = ["A", "B", "C", "D", "E"][idx] || String(idx + 1);
                      const cleanOpt = opt.replace(/^[A-E][.)]\s*/i, "");
                      const correctL = extractLetter(currentQuestion.correctAnswer || "");
                      const isPicked = pickedLetter === letter;
                      const isCorrectOpt = Boolean(pickedLetter && correctL === letter);
                      const isWrongPick = Boolean(pickedLetter && isPicked && correctL !== letter);

                      return (
                        <button
                          key={letter}
                          type="button"
                          disabled={Boolean(pickedLetter)}
                          onClick={() => handlePickOption(idx)}
                          className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition ${
                            isCorrectOpt
                              ? "border-emerald-500 bg-emerald-500/10"
                              : isWrongPick
                                ? "border-rose-500 bg-rose-500/10"
                                : "bg-background hover:border-violet-500/50"
                          }`}
                        >
                          <span
                            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold ${
                              isCorrectOpt
                                ? "bg-emerald-500 text-white"
                                : isWrongPick
                                  ? "bg-rose-500 text-white"
                                  : "bg-muted text-muted-foreground"
                            }`}
                          >
                            {letter}
                          </span>
                          <span className="flex-1 text-xs font-medium">{cleanOpt}</span>
                          {isCorrectOpt && <CheckCircle2 className="h-4 w-4 text-emerald-500" />}
                          {isWrongPick && <XCircle className="h-4 w-4 text-rose-500" />}
                        </button>
                      );
                    })}
                  </div>

                  {pickedLetter && (
                    <div className="space-y-3 rounded-xl border bg-background p-3.5">
                      {currentQuestion.explanation && (
                        <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                          <strong className="text-foreground">Quick Insight: </strong>
                          {currentQuestion.explanation}
                        </p>
                      )}
                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() => void handleAdvance()}
                          className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-white disabled:opacity-40"
                        >
                          {loading ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              {records.length >= TOTAL_DIAGNOSTIC_QUESTIONS
                                ? "Compiling Mastery Map..."
                                : "Adapting Next Question..."}
                            </>
                          ) : records.length >= TOTAL_DIAGNOSTIC_QUESTIONS ? (
                            <>
                              See Diagnostic Map <ArrowRight className="h-3.5 w-3.5" />
                            </>
                          ) : (
                            <>
                              Next Adaptive Question <ArrowRight className="h-3.5 w-3.5" />
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                </>
              ) : null}
            </div>
          )}

          {stage === "summary" && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-violet-500/30 bg-violet-500/10 p-4 text-center">
                <p className="text-xs font-bold text-violet-600 dark:text-violet-300">
                  {subject} Diagnostic Complete
                </p>
                <p className="mt-1 font-heading text-3xl font-extrabold">{scorePercent}%</p>
                <p className="text-[11.5px] text-muted-foreground">
                  {correctCount} of {records.length} correct across adaptive difficulty levels
                </p>
              </div>

              {diagnosis?.diagnosis && (
                <div className="rounded-xl border bg-background p-3.5 leading-relaxed text-muted-foreground">
                  <p className="font-bold text-foreground">
                    {diagnosis.diagnosis.headline || "AI Examiner Baseline Diagnosis"}
                  </p>
                  <p className="mt-1">{diagnosis.diagnosis.summary}</p>
                </div>
              )}

              {diagnosis && diagnosis.topicBreakdown.length > 0 && (
                <div className="grid gap-2 sm:grid-cols-2">
                  {diagnosis.topicBreakdown.map((t) => {
                    const isStrong = t.percent >= 75;
                    return (
                      <div
                        key={t.topic}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                          isStrong
                            ? "border-emerald-500/30 bg-emerald-500/5"
                            : "border-rose-500/30 bg-rose-500/5"
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          {isStrong ? (
                            <TrendingUp className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                          ) : (
                            <TrendingDown className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                          )}
                          <span className="truncate font-bold">{t.topic}</span>
                        </div>
                        <span className="shrink-0 font-extrabold">{t.percent}%</span>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={resetAndClose}
                  className="bg-brand hover:bg-brand-dark transition-colors rounded-xl px-5 py-2 font-extrabold text-white"
                >
                  Done · View Updated Hub
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
