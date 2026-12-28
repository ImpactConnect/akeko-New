"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Award,
  Calculator,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eraser,
  EyeOff,
  Flag,
  Keyboard,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Trophy,
  XCircle,
} from "lucide-react";
import { useAuth } from "@/components/providers/app-providers";
import { MathMarkdown } from "@/components/ui/math-markdown";
import { CbtCalculatorModal } from "@/components/exam/cbt-calculator";
import type { ExamQuestionItem } from "@/stores/use-exam-session-store";
import {
  callEvaluateExamBatch,
  checkExamSubjectsAvailability,
  completeExamSessionRecord,
  createExamSessionRecord,
  loadRealExamQuestions,
} from "@/services/exam-web-service";

const OPTION_KEYS = ["A", "B", "C", "D", "E"];
const MARATHON_STORAGE_KEY = "akeko-jamb-marathon-v1";

interface PersistedMarathonState {
  preset: "full" | "sprint";
  sections: SubjectSection[];
  activeSubIdx: number;
  qIdxBySubject: Record<number, number>;
  answers: Record<string, string>;
  flagged: Record<string, boolean>;
  eliminated: Record<string, string[]>;
  deadlineAtMs: number;
}

interface Props {
  jambSubjects: string[];
  loadingConfig: boolean;
  onBackToHub?: () => void;
  onCompleted?: () => void;
}

interface SubjectSection {
  subject: string;
  questions: ExamQuestionItem[];
}

export function JambMarathonPanel({
  jambSubjects,
  loadingConfig,
  onBackToHub,
  onCompleted,
}: Props) {
  const { firebaseUser, profile } = useAuth();

  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([]);
  const [preset, setPreset] = useState<"full" | "sprint">("sprint");
  const [sections, setSections] = useState<SubjectSection[]>([]);
  const [activeSubIdx, setActiveSubIdx] = useState(0);
  const [qIdxBySubject, setQIdxBySubject] = useState<Record<number, number>>({
    0: 0,
    1: 0,
    2: 0,
    3: 0,
  });
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [flagged, setFlagged] = useState<Record<string, boolean>>({});
  const [eliminated, setEliminated] = useState<Record<string, string[]>>({});
  const [secondsLeft, setSecondsLeft] = useState(35 * 60);
  const [deadlineAtMs, setDeadlineAtMs] = useState<number | null>(null);
  const [focusMode, setFocusMode] = useState(false);
  const [resumableDraft, setResumableDraft] = useState<PersistedMarathonState | null>(null);
  const [running, setRunning] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [loadingPaper, setLoadingPaper] = useState(false);
  const [gradingPaper, setGradingPaper] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [calcOpen, setCalcOpen] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [availability, setAvailability] = useState<Record<string, boolean>>({});
  const [checkingVault, setCheckingVault] = useState(false);

  // Probe live Firestore vault so subjects without questions are flagged immediately
  useEffect(() => {
    if (jambSubjects.length === 0) return;
    let active = true;
    setCheckingVault(true);
    checkExamSubjectsAvailability("JAMB", jambSubjects)
      .then((map) => {
        if (!active) return;
        setAvailability(map);
      })
      .finally(() => {
        if (active) setCheckingVault(false);
      });
    return () => {
      active = false;
    };
  }, [jambSubjects]);

  // Auto-select English + 3 available registered/stream JAMB subjects once vault check completes
  useEffect(() => {
    if (jambSubjects.length === 0 || checkingVault) return;
    const availKnown = Object.keys(availability).length > 0;
    const pool = availKnown
      ? jambSubjects.filter((s) => availability[s] !== false)
      : jambSubjects;

    // Strip any previously auto-selected subjects that turned out unavailable
    setSelectedSubjects((prev) => {
      const validPrev = availKnown ? prev.filter((s) => availability[s] !== false) : prev;
      if (validPrev.length > 0) return validPrev;
      if (pool.length === 0) return [];
      const english =
        pool.find((s) => s.toLowerCase().includes("english")) || pool[0];
      const mine = (profile?.currentSubjects || []).map((s) => s.toLowerCase());
      const matched = pool.filter(
        (s) =>
          s !== english &&
          mine.some((m) => s.toLowerCase().includes(m) || m.includes(s.toLowerCase()))
      );
      const others = pool.filter((s) => s !== english && !matched.includes(s));
      return [english, ...matched, ...others].slice(0, 4);
    });
  }, [jambSubjects, profile?.currentSubjects, availability, checkingVault]);

  // Check for interrupted JAMB Marathon session on mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(MARATHON_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as PersistedMarathonState;
      if (
        parsed &&
        Array.isArray(parsed.sections) &&
        parsed.sections.length === 4 &&
        typeof parsed.deadlineAtMs === "number" &&
        parsed.deadlineAtMs > Date.now()
      ) {
        setResumableDraft(parsed);
      } else {
        window.localStorage.removeItem(MARATHON_STORAGE_KEY);
      }
    } catch {
      // Ignore corrupt storage
    }
  }, []);

  // Persist active JAMB Marathon to localStorage so accidental refresh never wipes a 2h session
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!running || submitted || sections.length === 0 || !deadlineAtMs) return;
    try {
      const payload: PersistedMarathonState = {
        preset,
        sections,
        activeSubIdx,
        qIdxBySubject,
        answers,
        flagged,
        eliminated,
        deadlineAtMs,
      };
      window.localStorage.setItem(MARATHON_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }, [running, submitted, preset, sections, activeSubIdx, qIdxBySubject, answers, flagged, eliminated, deadlineAtMs]);

  // Warn before accidental refresh / tab close during active Marathon
  useEffect(() => {
    if (!running || submitted) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "Your timed JAMB UTME Marathon is in progress.";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [running, submitted]);

  // Wall-clock countdown timer + visibilitychange resync (immune to background tab throttling)
  useEffect(() => {
    if (!running || submitted || !deadlineAtMs) return;
    const syncClock = () => {
      const rem = Math.max(0, Math.ceil((deadlineAtMs - Date.now()) / 1000));
      setSecondsLeft(rem);
    };
    syncClock();
    const id = setInterval(syncClock, 1000);
    const onVis = () => {
      if (!document.hidden) syncClock();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [running, submitted, deadlineAtMs]);

  // Keyboard shortcuts for authentic JAMB CBT rehearsal (A-D, N/P, Arrows, R, C, F, 1-4)
  useEffect(() => {
    if (!running || submitted) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      const sec = sections[activeSubIdx];
      const qIdx = qIdxBySubject[activeSubIdx] || 0;
      const q = sec?.questions[qIdx];
      if (!sec || !q) return;
      const key = e.key.toUpperCase();
      if (OPTION_KEYS.slice(0, q.options.length).includes(key)) {
        setAnswers((prev) => ({ ...prev, [q.id]: key }));
      } else if (key === "N" || e.key === "ArrowRight") {
        if (qIdx < sec.questions.length - 1) {
          setQIdxBySubject((prev) => ({ ...prev, [activeSubIdx]: qIdx + 1 }));
        } else if (activeSubIdx < sections.length - 1) {
          setActiveSubIdx(activeSubIdx + 1);
        }
      } else if (key === "P" || e.key === "ArrowLeft") {
        if (qIdx > 0) {
          setQIdxBySubject((prev) => ({ ...prev, [activeSubIdx]: qIdx - 1 }));
        } else if (activeSubIdx > 0) {
          setActiveSubIdx(activeSubIdx - 1);
        }
      } else if (key === "R") {
        setFlagged((prev) => ({ ...prev, [q.id]: !prev[q.id] }));
      } else if (key === "C") {
        setCalcOpen((v) => !v);
      } else if (key === "F") {
        setFocusMode((v) => !v);
      } else if (["1", "2", "3", "4"].includes(key)) {
        const targetIdx = Number(key) - 1;
        if (targetIdx < sections.length) setActiveSubIdx(targetIdx);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [running, submitted, sections, activeSubIdx, qIdxBySubject]);

  // Auto-submit when clock reaches 0
  useEffect(() => {
    if (running && !submitted && secondsLeft === 0) {
      void handleSubmitMarathon();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secondsLeft, running, submitted]);

  function handleResumeDraft() {
    if (!resumableDraft) return;
    setPreset(resumableDraft.preset);
    setSections(resumableDraft.sections);
    setActiveSubIdx(resumableDraft.activeSubIdx);
    setQIdxBySubject(resumableDraft.qIdxBySubject);
    setAnswers(resumableDraft.answers || {});
    setFlagged(resumableDraft.flagged || {});
    setEliminated(resumableDraft.eliminated || {});
    setDeadlineAtMs(resumableDraft.deadlineAtMs);
    setSecondsLeft(Math.max(1, Math.ceil((resumableDraft.deadlineAtMs - Date.now()) / 1000)));
    setResumableDraft(null);
    setSubmitted(false);
    setRunning(true);
  }

  function handleDiscardDraft() {
    setResumableDraft(null);
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(MARATHON_STORAGE_KEY);
    }
  }

  function toggleEliminatedOption(qId: string, letter: string) {
    setEliminated((prev) => {
      const curr = prev[qId] || [];
      const next = curr.includes(letter) ? curr.filter((x) => x !== letter) : [...curr, letter];
      return { ...prev, [qId]: next };
    });
  }

  function toggleSubject(sub: string) {
    if (availability[sub] === false) {
      setError(
        `Past questions for "${sub}" are not available in the JAMB vault yet. Please pick from the available subjects.`
      );
      return;
    }
    setError(null);
    setSelectedSubjects((prev) => {
      if (prev.includes(sub)) {
        return prev.filter((s) => s !== sub);
      }
      if (prev.length >= 4) return prev;
      return [...prev, sub];
    });
  }

  async function handleStartMarathon() {
    if (!firebaseUser) return;
    if (selectedSubjects.length !== 4) {
      setError("Select exactly 4 JAMB subjects to start the UTME /400 Marathon.");
      return;
    }

    setLoadingPaper(true);
    setError(null);
    setSubmitted(false);
    setSavedNotice(false);
    setAnswers({});
    setActiveSubIdx(0);
    setQIdxBySubject({ 0: 0, 1: 0, 2: 0, 3: 0 });

    try {
      const results = await Promise.all(
        selectedSubjects.map(async (sub, idx) => {
          const isEnglish = sub.toLowerCase().includes("english") || idx === 0;
          const count =
            preset === "full" ? (isEnglish ? 60 : 40) : isEnglish ? 15 : 10;
          const res = await loadRealExamQuestions({
            examType: "JAMB",
            subject: sub,
            questionType: "MCQ",
            limitCount: count,
          });
          // Ensure unique IDs across subjects
          const scoped = res.questions
            .filter((q) => q.type === "mcq" && q.options.length >= 2)
            .map((q) => ({ ...q, id: `${sub}__${q.id}` }));
          return { subject: sub, questions: scoped };
        })
      );

      const emptySubs = results.filter((r) => r.questions.length === 0).map((r) => r.subject);
      if (emptySubs.length > 0) {
        setAvailability((prev) => {
          const next = { ...prev };
          emptySubs.forEach((s) => {
            next[s] = false;
          });
          return next;
        });
        setError(
          `Questions not available in the JAMB vault for: ${emptySubs.join(", ")}. Please swap for an available subject.`
        );
        setLoadingPaper(false);
        return;
      }

      const durationSec = preset === "full" ? 120 * 60 : 35 * 60;
      const nextDeadline = Date.now() + durationSec * 1000;
      setSections(results);
      setFlagged({});
      setEliminated({});
      setResumableDraft(null);
      setDeadlineAtMs(nextDeadline);
      setSecondsLeft(durationSec);
      setRunning(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load 4-subject JAMB paper."
      );
    } finally {
      setLoadingPaper(false);
    }
  }

  const scoreSummary = useMemo(() => {
    const perSubject = sections.map((sec) => {
      const total = sec.questions.length;
      const correct = sec.questions.reduce((acc, q) => {
        const picked = (answers[q.id] || "").toUpperCase();
        return acc + (picked && picked === q.correctAnswer.toUpperCase() ? 1 : 0);
      }, 0);
      const scaled100 = total > 0 ? Math.round((correct / total) * 100) : 0;
      return { subject: sec.subject, correct, total, scaled100 };
    });

    const utmeScore400 = perSubject.reduce((sum, s) => sum + s.scaled100, 0);
    const totalCorrect = perSubject.reduce((sum, s) => sum + s.correct, 0);
    const totalQuestions = perSubject.reduce((sum, s) => sum + s.total, 0);
    return { perSubject, utmeScore400, totalCorrect, totalQuestions };
  }, [sections, answers]);

  async function handleSubmitMarathon() {
    if (submitted || gradingPaper) return;
    setRunning(false);

    let activeSections = sections;
    const allItems = sections.flatMap((sec) =>
      sec.questions.map((q) => ({ secSubject: sec.subject, q }))
    );
    const needsAiBatch = allItems.some(({ q }) => !q.correctAnswer.trim());

    if (needsAiBatch && allItems.length > 0) {
      setGradingPaper(true);
      try {
        const batchRes = await callEvaluateExamBatch({
          examType: "JAMB",
          persistCache: true,
          items: allItems.map(({ secSubject, q }) => ({
            id: q.id,
            firestoreDocId: q.id.includes("__") ? q.id.split("__").pop() : q.id,
            subject: secSubject,
            questionNumber: q.questionNumber,
            question: q.question,
            options: q.options,
            chosenLetter: answers[q.id] || "",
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
        const resolvedMap = new Map(batchRes.results.map((r) => [r.id, r]));
        activeSections = sections.map((sec) => ({
          ...sec,
          questions: sec.questions.map((q) => {
            const r = resolvedMap.get(q.id);
            if (!r) return q;
            return {
              ...q,
              correctAnswer: q.correctAnswer.trim() || r.correctAnswer,
              explanation: q.explanation || r.explanation,
              topic:
                q.topic && q.topic.toLowerCase() !== "general"
                  ? q.topic
                  : r.topic || q.topic,
            };
          }),
        }));
        setSections(activeSections);
      } catch {
        // Proceed with best available keys if network error
      } finally {
        setGradingPaper(false);
      }
    }

    setSubmitted(true);
    setFocusMode(false);
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(MARATHON_STORAGE_KEY);
    }

    if (!firebaseUser) return;
    try {
      const computedPerSubject = activeSections.map((sec) => {
        const total = sec.questions.length;
        const correct = sec.questions.reduce((acc, q) => {
          const picked = (answers[q.id] || "").toUpperCase();
          const verified = q.correctAnswer.trim().toUpperCase();
          return acc + (Boolean(verified) && picked === verified ? 1 : 0);
        }, 0);
        return { subject: sec.subject, correct, total };
      });

      // Save each subject session so Dashboard, Parent & School Subject Matrices stay accurate
      await Promise.all(
        computedPerSubject.map(async (s) => {
          const sid = await createExamSessionRecord({
            uid: firebaseUser.uid,
            examType: "JAMB",
            subject: s.subject,
            questionCount: s.total,
            mode: "cbt",
            questionType: "mcq",
          });
          await completeExamSessionRecord({
            sessionId: sid,
            correct: s.correct,
            total: s.total,
          });
        })
      );
      setSavedNotice(true);
      onCompleted?.();
    } catch {
      // Score still displayed on screen
    }
  }

  if (gradingPaper) {
    return (
      <div className="flex min-h-[45vh] flex-col items-center justify-center rounded-2xl border bg-card p-10 text-center">
        <Loader2 className="h-8 w-8 animate-spin text-brand" />
        <h3 className="mt-4 font-heading text-lg font-extrabold">
          AI Chief Examiner Grading Your 4-Subject UTME Paper...
        </h3>
        <p className="mt-1 max-w-md text-xs text-muted-foreground">
          Evaluating every subject question in context (including diagrams, tables, passages, and
          chained exhibits) to compute your verified score out of 400.
        </p>
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <div className="rounded-2xl border bg-card p-8 text-center">
        <Lock className="mx-auto h-8 w-8 text-muted-foreground" />
        <h2 className="mt-3 font-heading text-lg font-extrabold">
          Sign in for the 4-Subject JAMB /400 Marathon
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Your live past questions and predicted /400 UTME score sync directly to your Akeko+
          account.
        </p>
        <Link
          href="/sign-in"
          className="mt-4 inline-flex rounded-xl bg-brand px-5 py-2.5 text-xs font-bold text-white"
        >
          Sign In
        </Link>
      </div>
    );
  }

  /* ==================== SETUP SCREEN ==================== */
  if (!running && !submitted) {
    return (
      <div className="space-y-5 rounded-2xl border bg-card p-6">
        {onBackToHub && (
          <div className="flex items-center justify-between border-b pb-3">
            <button
              type="button"
              onClick={onBackToHub}
              className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3 py-1.5 text-xs font-bold hover:border-brand/40"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Back to Exam Hub
            </button>
            <span className="text-xs text-muted-foreground">
              Live UTME 4-subject simulator · Scores scaled out of 400
            </span>
          </div>
        )}
        {resumableDraft && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand/40 bg-brand-light p-3.5 text-xs">
            <div>
              <p className="font-extrabold text-brand">Interrupted JAMB Marathon Found</p>
              <p className="mt-0.5 text-muted-foreground">
                {resumableDraft.sections.map((s) => s.subject).join(" · ")} —{" "}
                {Object.keys(resumableDraft.answers || {}).length} answered ·{" "}
                {Math.max(1, Math.ceil((resumableDraft.deadlineAtMs - Date.now()) / 60000))}m left
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResumeDraft}
                className="rounded-lg bg-brand px-3.5 py-1.5 font-bold text-white hover:bg-brand-dark"
              >
                Resume Marathon
              </button>
              <button
                type="button"
                onClick={handleDiscardDraft}
                className="rounded-lg border bg-background px-3 py-1.5 font-semibold text-muted-foreground hover:text-foreground"
              >
                Discard
              </button>
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300">
              <Trophy className="h-3.5 w-3.5" /> Authentic UTME /400 Simulator
            </span>
            <h2 className="mt-2 font-heading text-xl font-extrabold">
              4-Subject JAMB UTME Marathon
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Combine 4 real subjects from your 11,767-question Firestore bank under one countdown
              clock and get your predicted UTME score out of <strong>400</strong>.
            </p>
          </div>

          <div className="flex gap-2 rounded-xl bg-muted p-1">
            <button
              type="button"
              onClick={() => setPreset("sprint")}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                preset === "sprint" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground"
              }`}
            >
              Sprint /400 (45 Qs · 35m)
            </button>
            <button
              type="button"
              onClick={() => setPreset("full")}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                preset === "full" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground"
              }`}
            >
              Full UTME (180 Qs · 120m)
            </button>
          </div>
        </div>

        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs font-medium text-red-600 dark:text-red-400">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <p className="text-xs font-bold">
                Choose Exactly 4 JAMB Subjects ({selectedSubjects.length}/4 selected)
              </p>
              {checkingVault && (
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                  <Loader2 className="h-3 w-3 animate-spin" /> Checking vault availability...
                </span>
              )}
            </div>
            {selectedSubjects.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedSubjects([])}
                className="text-xs font-semibold text-muted-foreground hover:text-foreground"
              >
                Clear selection
              </button>
            )}
          </div>

          {loadingConfig ? (
            <div className="mt-3 h-20 animate-pulse rounded-xl bg-muted" />
          ) : jambSubjects.length === 0 ? (
            <p className="mt-3 rounded-xl bg-muted p-4 text-xs text-muted-foreground">
              No JAMB subjects configured in <code>exam_config/JAMB</code>.
            </p>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              {jambSubjects.map((sub) => {
                const picked = selectedSubjects.includes(sub);
                const unavailable = availability[sub] === false;
                const maxedOut = !picked && selectedSubjects.length >= 4 && !unavailable;
                return (
                  <button
                    key={sub}
                    type="button"
                    disabled={maxedOut}
                    onClick={() => toggleSubject(sub)}
                    title={
                      unavailable
                        ? `No JAMB past questions available in vault for ${sub}`
                        : `Select ${sub}`
                    }
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                      unavailable
                        ? "border-dashed border-muted-foreground/30 bg-muted/40 text-muted-foreground/70 hover:border-brand/50"
                        : picked
                          ? "border-brand bg-brand text-white shadow-xs"
                          : "bg-background text-foreground hover:border-brand/50 disabled:opacity-40"
                    }`}
                  >
                    <span>{sub}</span>
                    {unavailable && (
                      <span className="rounded bg-brand-light px-1.5 py-0.5 text-[9.5px] font-bold text-brand">
                        Not available
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <div className="text-xs text-muted-foreground">
            Selected:{" "}
            <strong className="text-foreground">
              {selectedSubjects.length > 0 ? selectedSubjects.join(" · ") : "None"}
            </strong>
          </div>
          <button
            type="button"
            disabled={loadingPaper || selectedSubjects.length !== 4}
            onClick={handleStartMarathon}
            className="inline-flex items-center gap-2 rounded-xl bg-brand px-6 py-2.5 text-xs font-bold text-white hover:bg-brand-dark disabled:opacity-50"
          >
            {loadingPaper ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-4 w-4" />
            )}
            {loadingPaper ? "Loading 4-Subject Paper..." : "Start JAMB /400 Marathon"}
          </button>
        </div>
      </div>
    );
  }

  /* ==================== RESULTS REPORT SCREEN ==================== */
  if (submitted) {
    const score400 = scoreSummary.utmeScore400;
    const band =
      score400 >= 300
        ? { label: "Elite Band (Competitive for Medicine, Law, CS & Engineering)", color: "text-emerald-600" }
        : score400 >= 250
          ? { label: "Strong Federal University Cut-Off Range", color: "text-emerald-600" }
          : score400 >= 200
            ? { label: "Competitive — Push Weakest Subject +30 pts", color: "text-brand" }
            : { label: "Foundation Stage — Focus Daily Revision Drills", color: "text-rose-600" };

    return (
      <div className="space-y-6 rounded-2xl border bg-card p-6">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600">
            <Award className="h-8 w-8" />
          </div>
          <p className="mt-3 text-xs font-bold text-muted-foreground">
            Predicted JAMB UTME Score
          </p>
          <div className="mt-1 font-heading text-5xl font-extrabold text-foreground">
            {score400}
            <span className="text-2xl text-muted-foreground"> / 400</span>
          </div>
          <p className={`mt-2 text-xs font-bold ${band.color}`}>{band.label}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Raw accuracy: {scoreSummary.totalCorrect} / {scoreSummary.totalQuestions} correct
            {savedNotice ? " · Saved to your live exam history" : ""}
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {scoreSummary.perSubject.map((s) => (
            <div key={s.subject} className="rounded-2xl border bg-background p-4">
              <div className="text-xs font-bold text-muted-foreground">{s.subject}</div>
              <div className="mt-1 font-heading text-2xl font-extrabold">
                {s.scaled100}
                <span className="text-sm text-muted-foreground"> / 100</span>
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {s.correct} / {s.total} answered correctly
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className={`h-full rounded-full ${
                    s.scaled100 >= 70
                      ? "bg-emerald-600"
                      : s.scaled100 >= 50
                        ? "bg-brand"
                        : "bg-rose-500"
                  }`}
                  style={{ width: `${s.scaled100}%` }}
                />
              </div>
            </div>
          ))}
        </div>

        {/* Review missed answers quick summary */}
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => {
              setSubmitted(false);
              setRunning(false);
              setSections([]);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-xs font-bold text-white hover:bg-brand-dark"
          >
            <RotateCcw className="h-4 w-4" />
            Take Another /400 Marathon
          </button>
          <Link
            href="/tutor"
            className="inline-flex items-center gap-2 rounded-xl border bg-background px-5 py-2.5 text-xs font-bold hover:border-brand/50"
          >
            Review Weak Subjects with AI Tutor
          </Link>
        </div>
      </div>
    );
  }

  /* ==================== LIVE 4-SUBJECT EXAM RUNNER ==================== */
  const activeSec = sections[activeSubIdx];
  const currentQIdx = qIdxBySubject[activeSubIdx] || 0;
  const currentQ = activeSec?.questions[currentQIdx];
  const hrs = String(Math.floor(secondsLeft / 3600)).padStart(2, "0");
  const mins = String(Math.floor((secondsLeft % 3600) / 60)).padStart(2, "0");
  const secs = String(secondsLeft % 60).padStart(2, "0");

  return (
    <div
      className={
        focusMode
          ? "fixed inset-0 z-40 overflow-y-auto bg-background p-4 sm:p-6 space-y-4"
          : "space-y-4"
      }
    >
      {/* Top 4-Subject Tab Bar + Timer */}
      <div className="flex flex-col gap-2.5 rounded-2xl border bg-card p-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-nowrap gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:pb-0">
          {sections.map((sec, idx) => {
            const answeredCount = sec.questions.filter((q) => Boolean(answers[q.id])).length;
            const active = idx === activeSubIdx;
            return (
              <button
                key={sec.subject}
                type="button"
                onClick={() => setActiveSubIdx(idx)}
                className={`shrink-0 rounded-xl px-3 py-2 text-xs font-bold transition ${
                  active
                    ? "bg-brand text-white shadow-xs"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                {idx + 1}. {sec.subject}{" "}
                <span className={active ? "text-white/80" : "text-foreground/60"}>
                  ({answeredCount}/{sec.questions.length})
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono text-xs font-extrabold ${
              secondsLeft < 300
                ? "animate-pulse border-red-500/40 bg-red-500/10 text-red-600"
                : "bg-background text-foreground"
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            {hrs}:{mins}:{secs}
          </div>
          <button
            type="button"
            onClick={() => setCalcOpen((v) => !v)}
            title="Toggle Calculator (C)"
            className="inline-flex items-center gap-1 rounded-xl border bg-background px-3 py-1.5 text-xs font-semibold hover:bg-muted"
          >
            <Calculator className="h-3.5 w-3.5" /> Calc
          </button>
          <button
            type="button"
            onClick={() => setFocusMode((v) => !v)}
            title="Toggle Fullscreen Focus Mode (F)"
            className="inline-flex items-center gap-1 rounded-xl border bg-background px-3 py-1.5 text-xs font-semibold hover:bg-muted"
          >
            {focusMode ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{focusMode ? "Exit Focus" : "Focus"}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSubmitMarathon()}
            className="rounded-xl bg-emerald-700 px-4 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
          >
            Submit UTME
          </button>
        </div>
      </div>

      {/* Active Question + Navigator Grid */}
      {currentQ && activeSec && (
        <div className="grid gap-4 lg:grid-cols-4">
          <div className="min-w-0 space-y-4 rounded-2xl border bg-card p-4 sm:p-5 lg:col-span-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span className="font-bold text-brand">
                {activeSec.subject} · Question {currentQIdx + 1} of {activeSec.questions.length}
              </span>
              <div className="flex items-center gap-2">
                {currentQ.year && <span>JAMB {currentQ.year}</span>}
                <button
                  type="button"
                  onClick={() =>
                    setFlagged((prev) => ({ ...prev, [currentQ.id]: !prev[currentQ.id] }))
                  }
                  title="Flag for review (R)"
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                    flagged[currentQ.id]
                      ? "border-brand bg-brand-light text-brand"
                      : "bg-background text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Flag className="h-3.5 w-3.5" />
                  {flagged[currentQ.id] ? "Flagged" : "Flag"}
                </button>
              </div>
            </div>

            {currentQ.stimulusTitle && (
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/25 bg-indigo-500/10 px-2.5 py-1 text-xs font-bold text-indigo-700 dark:text-indigo-300">
                {currentQ.stimulusTitle}
                {currentQ.groupIndex && currentQ.groupSize
                  ? ` (Part ${currentQ.groupIndex} of ${currentQ.groupSize})`
                  : ""}
              </div>
            )}

            {currentQ.passage && (
              <div className="max-h-48 overflow-y-auto rounded-xl border bg-muted/50 p-3.5 text-xs leading-relaxed">
                <MathMarkdown content={currentQ.passage} />
              </div>
            )}

            {currentQ.imageUrl && (
              <div className="flex justify-center rounded-xl border bg-muted/30 p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={currentQ.imageUrl}
                  alt="Exam diagram exhibit"
                  className="max-h-56 w-auto rounded-lg object-contain"
                />
              </div>
            )}

            {currentQ.instruction && (
              <div className="rounded-xl border border-brand/25 bg-brand-light p-3 text-xs italic leading-relaxed text-foreground">
                <MathMarkdown content={currentQ.instruction} />
              </div>
            )}

            <div className="text-sm font-medium leading-relaxed text-foreground">
              <MathMarkdown content={currentQ.question} />
            </div>

            <div className="space-y-2">
              {currentQ.options.map((opt, oIdx) => {
                const key = OPTION_KEYS[oIdx] || String(oIdx + 1);
                const selected = answers[currentQ.id] === key;
                const isStruck = (eliminated[currentQ.id] || []).includes(key);
                return (
                  <div key={key} className="flex items-center gap-2">
                    <button
                      type="button"
                      onContextMenu={(e) => {
                        e.preventDefault();
                        toggleEliminatedOption(currentQ.id, key);
                      }}
                      onClick={() => setAnswers((prev) => ({ ...prev, [currentQ.id]: key }))}
                      className={`flex flex-1 items-start gap-3 rounded-xl border p-3.5 text-left text-sm transition ${
                        selected
                          ? "border-brand bg-brand-light/70 font-semibold ring-1 ring-brand"
                          : isStruck
                            ? "bg-muted/35 opacity-45 line-through"
                            : "bg-background hover:border-brand/40"
                      }`}
                    >
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                          selected ? "bg-brand text-white" : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {key}
                      </span>
                      <span className="min-w-0 flex-1">
                        <MathMarkdown content={opt} />
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleEliminatedOption(currentQ.id, key)}
                      title={isStruck ? "Restore option" : "Strike out distractor"}
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition sm:h-10 sm:w-9 ${
                        isStruck
                          ? "border-brand/40 bg-brand-light text-brand"
                          : "bg-background text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <EyeOff className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
              {Boolean(answers[currentQ.id]) && (
                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      setAnswers((prev) => {
                        const next = { ...prev };
                        delete next[currentQ.id];
                        return next;
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border bg-background px-2.5 py-1 text-xs font-semibold text-muted-foreground hover:border-brand hover:text-brand"
                  >
                    <Eraser className="h-3.5 w-3.5" /> Clear Selection
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t pt-4">
              <button
                type="button"
                disabled={currentQIdx === 0}
                onClick={() =>
                  setQIdxBySubject((prev) => ({
                    ...prev,
                    [activeSubIdx]: Math.max(0, currentQIdx - 1),
                  }))
                }
                className="inline-flex items-center gap-1 rounded-xl border px-3.5 py-2 text-xs font-semibold disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" /> Previous
              </button>

              {currentQIdx < activeSec.questions.length - 1 ? (
                <button
                  type="button"
                  onClick={() =>
                    setQIdxBySubject((prev) => ({
                      ...prev,
                      [activeSubIdx]: currentQIdx + 1,
                    }))
                  }
                  className="inline-flex items-center gap-1 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white"
                >
                  Next <ChevronRight className="h-4 w-4" />
                </button>
              ) : activeSubIdx < sections.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setActiveSubIdx((i) => i + 1)}
                  className="inline-flex items-center gap-1 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white"
                >
                  Next Subject: {sections[activeSubIdx + 1].subject}{" "}
                  <ChevronRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleSubmitMarathon()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white"
                >
                  <CheckCircle2 className="h-4 w-4" /> Finish &amp; Predict /400 Score
                </button>
              )}
            </div>
          </div>

          {/* Subject Question Grid */}
          <div className="space-y-3">
            <div className="rounded-2xl border bg-card p-4">
              <p className="text-xs font-bold">{activeSec.subject} Navigator</p>
              <div className="mt-3 grid grid-cols-5 gap-1.5">
                {activeSec.questions.map((q, idx) => {
                  const isCurr = idx === currentQIdx;
                  const isAns = Boolean(answers[q.id]);
                  const isFlag = Boolean(flagged[q.id]);
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() =>
                        setQIdxBySubject((prev) => ({ ...prev, [activeSubIdx]: idx }))
                      }
                      className={`relative h-10 rounded-lg text-xs font-bold transition sm:h-9 ${
                        isCurr
                          ? "bg-brand text-white ring-2 ring-brand/40"
                          : isFlag
                            ? "border border-brand/50 bg-brand-light text-brand"
                            : isAns
                              ? "bg-emerald-600 text-white"
                              : "bg-muted text-muted-foreground hover:bg-muted/80"
                      }`}
                    >
                      {idx + 1}
                      {isFlag && !isCurr && (
                        <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-brand" />
                      )}
                    </button>
                  );
                })}
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  Done: {activeSec.questions.filter((q) => answers[q.id]).length}
                </span>
                <span className="flex items-center gap-1">
                  <Flag className="h-3.5 w-3.5 text-brand" />
                  Flagged: {activeSec.questions.filter((q) => flagged[q.id]).length}
                </span>
                <span className="flex items-center gap-1">
                  <XCircle className="h-3.5 w-3.5 text-slate-400" />
                  Left: {activeSec.questions.filter((q) => !answers[q.id]).length}
                </span>
              </div>
            </div>

            <div className="rounded-xl border bg-card p-3.5 text-[11px] text-muted-foreground space-y-1.5">
              <div className="flex items-center gap-1.5 font-bold text-foreground">
                <Keyboard className="h-3.5 w-3.5 text-brand" /> UTME Shortcuts
              </div>
              <p>A–D Pick · N/P Next/Prev · R Flag · C Calc · F Focus · 1–4 Switch Subject</p>
            </div>
          </div>
        </div>
      )}

      {calcOpen && <CbtCalculatorModal open={calcOpen} onClose={() => setCalcOpen(false)} />}
    </div>
  );
}
