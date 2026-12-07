"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BookmarkPlus,
  BookOpenCheck,
  CheckCircle2,
  Eye,
  FileSpreadsheet,
  GraduationCap,
  Loader2,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Target,
  X,
  XCircle,
} from "lucide-react";
import { MathMarkdown } from "@/components/ui/math-markdown";
import {
  generateResponseExamQuestionsCall,
  recordExamPracticeOutcome,
  saveMissedExamQuestionsToFlashcards,
  type ExamPracticeQuestion,
  type ExamQuestionsPack,
  type MissedExamItem,
} from "@/services/tutor-web-service";

interface ExamQuestionsModalProps {
  open: boolean;
  uid: string;
  sessionId: string;
  messageId: string;
  subject: string;
  topic: string;
  level: string;
  conceptTitle: string;
  responseExcerpt: string;
  language: string;
  nextActionLabel?: string;
  onClose: () => void;
  onPassed?: () => void;
  onContinueNext?: () => void;
  onRemediateGaps: (missedItems: MissedExamItem[]) => void;
}

export function ExamQuestionsModal({
  open,
  uid,
  sessionId,
  messageId,
  subject,
  topic,
  level,
  conceptTitle,
  responseExcerpt,
  language,
  nextActionLabel,
  onClose,
  onPassed,
  onContinueNext,
  onRemediateGaps,
}: ExamQuestionsModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pack, setPack] = useState<ExamQuestionsPack | null>(null);
  const [activeTab, setActiveTab] = useState<"objective" | "theory">("objective");
  const [studyGuideMode, setStudyGuideMode] = useState(false);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [savingFlashcards, setSavingFlashcards] = useState(false);
  const [savedFlashcards, setSavedFlashcards] = useState(false);

  const loadQuestions = async (forceRegenerate = false) => {
    setLoading(true);
    setError(null);
    setSubmitted(false);
    setAnswers({});
    setSavedFlashcards(false);
    setStudyGuideMode(false);
    setActiveTab("objective");
    try {
      const res = await generateResponseExamQuestionsCall({
        sessionId,
        messageId,
        subject,
        topic,
        level,
        conceptTitle,
        responseExcerpt,
        language,
        forceRegenerate,
      });
      setPack(res.pack);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate exam questions.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open || !messageId) return;
    void loadQuestions(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, messageId]);

  if (!open) return null;

  const questions = pack?.questions || [];
  const totalCount = questions.length;
  const answeredCount = Object.keys(answers).length;

  const correctCount = questions.reduce(
    (sum, q) => sum + (answers[q.id] === q.correctIndex ? 1 : 0),
    0
  );
  const scorePercent = totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0;
  const passed = scorePercent >= 75;

  const directQs = questions.filter((q) => q.questionType === "direct");
  const appliedQs = questions.filter((q) => q.questionType === "applied");
  const directCorrect = directQs.filter((q) => answers[q.id] === q.correctIndex).length;
  const appliedCorrect = appliedQs.filter((q) => answers[q.id] === q.correctIndex).length;

  const missedQuestions: ExamPracticeQuestion[] = questions.filter(
    (q) => answers[q.id] !== q.correctIndex
  );

  const gapType: "none" | "conceptual" | "application" | "both" = (() => {
    const missedDirect = directQs.length - directCorrect > 0;
    const missedApplied = appliedQs.length - appliedCorrect > 0;
    if (!missedDirect && !missedApplied) return "none";
    if (missedDirect && missedApplied) return "both";
    return missedDirect ? "conceptual" : "application";
  })();

  const buildMissedItems = (): MissedExamItem[] =>
    missedQuestions.map((q) => ({
      question: q.question,
      chosenOption:
        typeof answers[q.id] === "number" ? q.options[answers[q.id]] || "No option" : "Skipped",
      correctOption: q.options[q.correctIndex] || "",
      conceptTag: q.conceptTag,
      questionType: q.questionType,
      examinerTrap: q.examinerTrap,
    }));

  const handleCheckAnswers = async () => {
    setSubmitted(true);
    if (passed) {
      onPassed?.();
    }
    try {
      await recordExamPracticeOutcome({
        uid,
        subject,
        topic,
        focusLabel: pack?.focusLabel || conceptTitle,
        scorePercent,
        passed,
        directCorrect,
        directTotal: directQs.length,
        appliedCorrect,
        appliedTotal: appliedQs.length,
        missedConcepts: Array.from(new Set(missedQuestions.map((q) => q.conceptTag))),
        gapType,
      });
    } catch {
      // Non-blocking learning gap log
    }
  };

  const handleSaveFlashcards = async () => {
    if (savingFlashcards || missedQuestions.length === 0) return;
    setSavingFlashcards(true);
    try {
      await saveMissedExamQuestionsToFlashcards({
        uid,
        sessionId,
        subject,
        topicTitle: pack?.focusLabel || conceptTitle || topic,
        questions: missedQuestions,
      });
      setSavedFlashcards(true);
    } finally {
      setSavingFlashcards(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-5">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl">
        {/* Top Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand/15 text-brand">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="font-heading text-sm font-extrabold">
                  Exam-Style Practice: {pack?.focusLabel || conceptTitle}
                </h3>
                {pack?.examStandard && (
                  <span className="rounded-md bg-brand/15 px-2 py-0.5 text-[10px] font-extrabold text-brand">
                    {pack.examStandard}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Direct &amp; applied exam questions grounded in this explanation — diagnose gaps
                before moving on.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {pack && !loading && (
              <button
                type="button"
                onClick={() => void loadQuestions(true)}
                className="inline-flex items-center gap-1 rounded-lg border bg-background px-2.5 py-1.5 text-[11px] font-bold text-muted-foreground hover:border-brand hover:text-brand"
                title="Generate 4 brand-new exam questions"
              >
                <RefreshCw className="h-3 w-3" /> New Set
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Sub-Toolbar: Objective vs Theory Tabs + Practice vs Study Guide Toggle */}
        {!loading && !error && pack && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/20 px-5 py-2.5">
            <div className="inline-flex rounded-xl border bg-background p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setActiveTab("objective")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                  activeTab === "objective"
                    ? "bg-brand text-white"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <BookOpenCheck className="h-3.5 w-3.5" /> Objective ({questions.length})
              </button>
              {pack.theoryPreview && (
                <button
                  type="button"
                  onClick={() => setActiveTab("theory")}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                    activeTab === "theory"
                      ? "bg-brand text-white"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" /> Theory Marking Scheme
                </button>
              )}
            </div>

            {activeTab === "objective" && !submitted && (
              <button
                type="button"
                onClick={() => setStudyGuideMode((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-bold transition ${
                  studyGuideMode
                    ? "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                    : "bg-background text-muted-foreground hover:border-brand hover:text-foreground"
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                {studyGuideMode ? "Study Guide On (Answers Visible)" : "Peek Study Guide"}
              </button>
            )}
          </div>
        )}

        {/* Scrollable Modal Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-14 text-center">
              <Loader2 className="h-8 w-8 animate-spin text-brand" />
              <p className="mt-3 text-xs font-extrabold">
                Crafting Direct &amp; Applied {level} exam questions from this explanation...
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Checking past question patterns &amp; common examiner traps
              </p>
            </div>
          ) : error ? (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-center text-xs font-semibold text-rose-700 dark:text-rose-300">
              <p>{error}</p>
              <button
                type="button"
                onClick={() => void loadQuestions(true)}
                className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Retry
              </button>
            </div>
          ) : !pack ? null : activeTab === "theory" && pack.theoryPreview ? (
            /* ==================== TAB B: WAEC / UNIVERSITY THEORY MARKING SCHEME ==================== */
            <div className="space-y-4">
              <div className="rounded-2xl border border-brand/30 bg-background p-4">
                <span className="inline-flex items-center gap-1 rounded-md bg-brand/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-brand">
                  {pack.theoryPreview.examBoard}
                </span>
                <div className="mt-2.5 text-sm font-bold leading-relaxed">
                  <MathMarkdown content={pack.theoryPreview.question} />
                </div>
              </div>

              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4">
                <h4 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" /> Official Marking Scheme Breakdown
                </h4>
                <ul className="mt-2.5 space-y-2 text-xs">
                  {pack.theoryPreview.markingScheme.map((pt, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-2 rounded-xl border bg-background/80 px-3 py-2"
                    >
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-[10px] font-extrabold text-emerald-600 dark:text-emerald-300">
                        {i + 1}
                      </span>
                      <div className="flex-1">
                        <MathMarkdown content={pt} />
                      </div>
                    </li>
                  ))}
                </ul>

                {pack.theoryPreview.examinerTip && (
                  <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                    <div>
                      <span className="font-extrabold">Examiner&apos;s Tip: </span>
                      {pack.theoryPreview.examinerTip}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* ==================== TAB A: OBJECTIVE QUESTIONS + GAP DIAGNOSIS ==================== */
            <>
              {/* Score & Learning Gap Diagnosis Summary Card (After Submission) */}
              {submitted && (
                <div
                  className={`rounded-2xl border p-4 ${
                    passed
                      ? "border-emerald-500/35 bg-emerald-500/10"
                      : "border-amber-500/40 bg-amber-500/10"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        {passed ? (
                          <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                        ) : (
                          <Target className="h-5 w-5 text-amber-500" />
                        )}
                        <h4 className="font-heading text-sm font-extrabold">
                          {passed
                            ? `Concept Verified! You scored ${correctCount}/${totalCount} (${scorePercent}%)`
                            : `Learning Gap Spotted · Score ${correctCount}/${totalCount} (${scorePercent}%)`}
                        </h4>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {gapType === "none"
                          ? "Strong mastery on both direct rules and applied exam scenarios!"
                          : gapType === "conceptual"
                            ? "You missed direct definition/rule question(s) — a quick conceptual recap will lock this in."
                            : gapType === "application"
                              ? "You understand the core definitions, but applied exam twists tripped you up — let's clear those traps!"
                              : "Both core rules and applied scenarios had tricky spots — let Akeko re-explain ONLY what you missed in a simpler way."}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 text-[11px] font-bold">
                      <span className="rounded-lg border bg-background px-2.5 py-1">
                        Direct: {directCorrect}/{directQs.length}
                      </span>
                      <span className="rounded-lg border bg-background px-2.5 py-1">
                        Applied: {appliedCorrect}/{appliedQs.length}
                      </span>
                    </div>
                  </div>

                  {missedQuestions.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-foreground/10 pt-3">
                      <button
                        type="button"
                        onClick={() => {
                          const items = buildMissedItems();
                          onClose();
                          onRemediateGaps(items);
                        }}
                        className="ai-gradient-bg inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-white shadow-sm"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        Re-Explain Only Missed Part{missedQuestions.length === 1 ? "" : "s"}{" "}
                        (Simpler &amp; Relatable) →
                      </button>

                      <button
                        type="button"
                        disabled={savingFlashcards || savedFlashcards}
                        onClick={() => void handleSaveFlashcards()}
                        className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3.5 py-2 text-xs font-bold hover:border-brand disabled:opacity-60"
                      >
                        {savingFlashcards ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <BookmarkPlus className="h-3.5 w-3.5 text-brand" />
                        )}
                        {savedFlashcards
                          ? "Saved to Flashcards ✓"
                          : `Save ${missedQuestions.length} Missed to Flashcards`}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Questions List */}
              <div className="space-y-3.5">
                {questions.map((q, idx) => {
                  const picked = answers[q.id];
                  const reveal = submitted || studyGuideMode;
                  const isRight = submitted && picked === q.correctIndex;
                  const isWrong = submitted && picked !== q.correctIndex;

                  return (
                    <div
                      key={q.id}
                      className={`rounded-2xl border bg-background p-4 ${
                        isRight
                          ? "border-emerald-500/40"
                          : isWrong
                            ? "border-rose-500/40"
                            : "border-border"
                      }`}
                    >
                      {/* Question Badges */}
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md bg-brand/15 px-2 py-0.5 text-[10px] font-extrabold text-brand">
                            Q{idx + 1} · {q.sourceTag}
                          </span>
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                              q.questionType === "direct"
                                ? "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300"
                                : "bg-purple-500/15 text-purple-700 dark:text-purple-300"
                            }`}
                          >
                            {q.questionType === "direct" ? "Direct" : "Applied Scenario"}
                          </span>
                          <span className="rounded-md bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                            {q.conceptTag}
                          </span>
                        </div>

                        {submitted &&
                          (isRight ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-emerald-500">
                              <CheckCircle2 className="h-3.5 w-3.5" /> Correct
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-rose-500">
                              <XCircle className="h-3.5 w-3.5" /> Missed
                            </span>
                          ))}
                      </div>

                      {/* Question Prompt */}
                      <div className="text-xs font-bold leading-relaxed sm:text-sm">
                        <MathMarkdown content={q.question} />
                      </div>

                      {/* Options A - D */}
                      <div className="mt-3 space-y-1.5">
                        {q.options.map((opt, optIdx) => {
                          const isPicked = picked === optIdx;
                          const isCorrectOpt = q.correctIndex === optIdx;
                          let cls = "border bg-card hover:border-brand/60";
                          if (reveal) {
                            if (isCorrectOpt) {
                              cls =
                                "border-emerald-500 bg-emerald-500/15 text-foreground font-semibold";
                            } else if (submitted && isPicked) {
                              cls = "border-rose-500 bg-rose-500/15 text-foreground";
                            }
                          } else if (isPicked) {
                            cls = "border-brand bg-brand/15 font-semibold";
                          }

                          return (
                            <button
                              key={optIdx}
                              type="button"
                              disabled={submitted || studyGuideMode}
                              onClick={() =>
                                setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))
                              }
                              className={`flex w-full items-start gap-2.5 rounded-xl border px-3 py-2 text-left text-xs transition ${cls}`}
                            >
                              <span className="mt-0.5 font-extrabold text-brand">
                                {String.fromCharCode(65 + optIdx)}.
                              </span>
                              <span className="flex-1">
                                <MathMarkdown content={opt} />
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Examiner Explanation + Trap Alert (Shown after Submit OR in Study Guide Mode) */}
                      {reveal && (
                        <div className="mt-3 space-y-2 border-t pt-2.5 text-xs">
                          <div className="rounded-xl bg-muted/50 px-3 py-2">
                            <span className="font-extrabold text-emerald-600 dark:text-emerald-400">
                              Examiner&apos;s Explanation:{" "}
                            </span>
                            <MathMarkdown content={q.explanation} className="inline" />
                          </div>
                          {q.examinerTrap && (
                            <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11.5px] text-amber-800 dark:text-amber-200">
                              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                              <span>
                                <strong>Examiner&apos;s Trap Alert:</strong> {q.examinerTrap}
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Bottom Sticky Action Bar */}
        {!loading && !error && pack && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-muted/15 px-5 py-3">
            <span className="text-[11px] font-semibold text-muted-foreground">
              {activeTab === "theory"
                ? "Compare your written structure against each mark allocation above."
                : submitted
                  ? `Score logged to Learning Gap Tracker (${scorePercent}%)`
                  : studyGuideMode
                    ? "Switch off Study Guide to test yourself & get scored."
                    : `Answered ${answeredCount}/${totalCount} questions`}
            </span>

            <div className="flex items-center gap-2">
              {activeTab === "objective" && !submitted && !studyGuideMode ? (
                <button
                  type="button"
                  disabled={answeredCount < totalCount}
                  onClick={() => void handleCheckAnswers()}
                  className="ai-gradient-bg inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-white disabled:opacity-40"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Check Answers &amp; Diagnose Gaps
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-xl border bg-background px-3.5 py-2 text-xs font-bold"
                  >
                    Close
                  </button>
                  {submitted && passed && onContinueNext && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onContinueNext();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-700"
                    >
                      {nextActionLabel || "Continue Next Concept"}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
