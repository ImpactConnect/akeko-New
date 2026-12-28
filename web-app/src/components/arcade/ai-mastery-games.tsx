"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Award,
  Brain,
  Bug,
  CheckCircle2,
  Clock,
  Loader2,
  MessageSquare,
  Mic,
  Play,
  RefreshCw,
  Send,
  Sparkles,
  XCircle,
} from "lucide-react";
import {
  awardMasteryXp,
  callEvaluateDebugFix,
  callEvaluateFeynmanTeach,
  callEvaluateInterviewHotSeat,
  callGenerateDebugDerivation,
  callGenerateInterviewHotSeat,
  callGenerateTwoTruthsTrap,
  type DebugDerivationActivity,
  type DebugFixEvaluation,
  type FeynmanEvaluation,
  type GamificationProfile,
  type InterviewHotSeatEvaluation,
  type InterviewHotSeatPrompt,
  type TwoTruthsActivity,
} from "@/services/gamification-web-service";
import type { StudentSyllabusInstance } from "@/services/syllabus-tutor-web-service";
import type { EducationLevel } from "@/types/models";

export type AiGameMode = "two_truths" | "feynman" | "debug" | "hot_seat";

interface AiMasteryGamesProps {
  uid: string;
  educationLevel: EducationLevel;
  levelLabel: string;
  targetRole?: string;
  syllabuses: StudentSyllabusInstance[];
  onXpUpdated: (profile: GamificationProfile, toastMsg: string) => void;
}

export function AiMasteryGames({
  uid,
  educationLevel,
  levelLabel,
  targetRole,
  syllabuses,
  onXpUpdated,
}: AiMasteryGamesProps) {
  const defaultMode: AiGameMode =
    educationLevel === "Graduate"
      ? "hot_seat"
      : educationLevel === "Undergraduate"
        ? "debug"
        : "two_truths";

  const [mode, setMode] = useState<AiGameMode>(defaultMode);

  // Extract syllabus topics for 1-click selection
  const topicOptions = useMemo(() => {
    const items: Array<{
      id: string;
      subject: string;
      topic: string;
      examFocusNotes?: string;
    }> = [];
    for (const syl of syllabuses) {
      for (const mod of syl.modules) {
        for (const top of mod.topics) {
          items.push({
            id: `${syl.id}_${top.id}`,
            subject: syl.subject,
            topic: top.title,
            examFocusNotes: top.examFocusNotes || undefined,
          });
        }
      }
    }
    return items.slice(0, 60);
  }, [syllabuses]);

  const [selectedTopicId, setSelectedTopicId] = useState("");
  const [customSubject, setCustomSubject] = useState("");
  const [customTopic, setCustomTopic] = useState("");

  const activeSubject = useMemo(() => {
    const found = topicOptions.find((t) => t.id === selectedTopicId);
    return found?.subject || customSubject.trim();
  }, [topicOptions, selectedTopicId, customSubject]);

  const activeTopic = useMemo(() => {
    const found = topicOptions.find((t) => t.id === selectedTopicId);
    return found?.topic || customTopic.trim();
  }, [topicOptions, selectedTopicId, customTopic]);

  const activeFocusNotes = useMemo(() => {
    const found = topicOptions.find((t) => t.id === selectedTopicId);
    return found?.examFocusNotes || "";
  }, [topicOptions, selectedTopicId]);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // 1. Two Truths & 1 Trap state
  const [twoTruths, setTwoTruths] = useState<TwoTruthsActivity | null>(null);
  const [ttCached, setTtCached] = useState(false);
  const [ttIndex, setTtIndex] = useState(0);
  const [ttScore, setTtScore] = useState(0);
  const [ttPicked, setTtPicked] = useState<number | null>(null);
  const [ttDone, setTtDone] = useState(false);

  // 2. Feynman Teach-the-AI state
  const [feynmanText, setFeynmanText] = useState("");
  const [feynmanResult, setFeynmanResult] = useState<FeynmanEvaluation | null>(null);

  // 3. Debug the Derivation state
  const [debugActivity, setDebugActivity] = useState<DebugDerivationActivity | null>(null);
  const [debugPickedStep, setDebugPickedStep] = useState<number | null>(null);
  const [debugFixText, setDebugFixText] = useState("");
  const [debugResult, setDebugResult] = useState<DebugFixEvaluation | null>(null);

  // 4. 5-Minute Interview Hot-Seat state
  const [hotRole, setHotRole] = useState(targetRole || "");
  const [hotStyle, setHotStyle] = useState<"behavioral_star" | "technical">("behavioral_star");
  const [hotPrompt, setHotPrompt] = useState<InterviewHotSeatPrompt | null>(null);
  const [hotAnswer, setHotAnswer] = useState("");
  const [hotSeconds, setHotSeconds] = useState(300);
  const [hotResult, setHotResult] = useState<InterviewHotSeatEvaluation | null>(null);
  const hotTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (hotTimerRef.current) clearInterval(hotTimerRef.current);
    };
  }, []);

  const handleStartTwoTruths = async (forceRefresh = false) => {
    if (!activeSubject || !activeTopic) {
      setErrorMsg("Select a syllabus topic or enter a subject and topic first.");
      return;
    }
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await callGenerateTwoTruthsTrap({
        subject: activeSubject,
        topic: activeTopic,
        level: levelLabel,
        examFocusNotes: activeFocusNotes,
        forceRefresh,
      });
      setTwoTruths(res.payload);
      setTtCached(res.cached);
      setTtIndex(0);
      setTtScore(0);
      setTtPicked(null);
      setTtDone(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not generate challenge.");
    } finally {
      setBusy(false);
    }
  };

  const handlePickTrap = (idx: number) => {
    if (!twoTruths || ttPicked !== null) return;
    setTtPicked(idx);
    const round = twoTruths.rounds[ttIndex];
    if (round && idx === round.trapIndex) {
      setTtScore((s) => s + 1);
    }
  };

  const handleNextTrapRound = async () => {
    if (!twoTruths) return;
    if (ttIndex + 1 >= twoTruths.rounds.length) {
      setTtDone(true);
      const xp = 15 + ttScore * 4;
      const res = await awardMasteryXp({
        uid,
        amount: xp,
        source: "arcade_two_truths",
        idempotencyKey: `two_truths_${activeTopic}_${Math.floor(Date.now() / 20000)}`,
        educationLevel,
        arcadeStatPatch: {
          twoTruthsRoundsWon: ttScore >= 3 ? 1 : 0,
          totalRoundsPlayed: 1,
        },
      }).catch(() => null);
      if (res) {
        onXpUpdated(
          res.profile,
          res.awarded > 0
            ? `Exam Trap Hunt complete! +${res.awarded} Mastery XP`
            : "Exam Trap Hunt complete!"
        );
      }
    } else {
      setTtIndex((i) => i + 1);
      setTtPicked(null);
    }
  };

  const handleSubmitFeynman = async () => {
    if (!activeSubject || !activeTopic) {
      setErrorMsg("Select a syllabus topic or enter a subject and topic first.");
      return;
    }
    if (feynmanText.trim().length < 20) {
      setErrorMsg("Write at least a few sentences explaining the concept in your own words.");
      return;
    }
    setErrorMsg(null);
    setBusy(true);
    try {
      const evaluation = await callEvaluateFeynmanTeach({
        subject: activeSubject,
        topic: activeTopic,
        studentExplanation: feynmanText.trim(),
        level: levelLabel,
      });
      setFeynmanResult(evaluation);
      const earnedSeal = evaluation.overallScore >= 80;
      const res = await awardMasteryXp({
        uid,
        amount: earnedSeal ? 40 : 25,
        source: "arcade_feynman",
        idempotencyKey: `feynman_${activeTopic}_${Math.floor(Date.now() / 30000)}`,
        educationLevel,
        arcadeStatPatch: {
          feynmanCompleted: 1,
          totalRoundsPlayed: 1,
        },
        newSeal: earnedSeal
          ? {
              kind: "feynman",
              title: `Feynman Mastery Seal — ${activeTopic}`,
              subjectOrRole: activeSubject,
              score: evaluation.overallScore,
            }
          : null,
      }).catch(() => null);
      if (res) {
        onXpUpdated(
          res.profile,
          earnedSeal
            ? `Feynman Mastery Seal Unlocked! +${res.awarded} XP`
            : `Feynman evaluation complete! +${res.awarded} XP`
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Evaluation failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateDebug = async (forceRefresh = false) => {
    if (!activeSubject || !activeTopic) {
      setErrorMsg("Select a syllabus topic or enter a subject and topic first.");
      return;
    }
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await callGenerateDebugDerivation({
        subject: activeSubject,
        topic: activeTopic,
        level: levelLabel,
        forceRefresh,
      });
      setDebugActivity(res.payload);
      setDebugPickedStep(null);
      setDebugFixText("");
      setDebugResult(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not generate derivation challenge.");
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitDebugFix = async () => {
    if (!debugActivity || debugPickedStep === null) {
      setErrorMsg("Click the faulty step first, then explain how to fix it.");
      return;
    }
    setErrorMsg(null);
    setBusy(true);
    try {
      const evaluation = await callEvaluateDebugFix({
        title: debugActivity.title,
        steps: debugActivity.steps,
        faultyStepIndex: debugActivity.faultyStepIndex,
        selectedStepIndex: debugPickedStep,
        studentFix: debugFixText.trim() || "Identified the faulty step.",
        flawSummary: debugActivity.flawSummary,
        correctedStep: debugActivity.correctedStep,
        level: levelLabel,
      });
      setDebugResult(evaluation);
      const res = await awardMasteryXp({
        uid,
        amount: evaluation.passed ? 35 : 15,
        source: "arcade_debug",
        idempotencyKey: `debug_${debugActivity.title}_${Math.floor(Date.now() / 30000)}`,
        educationLevel,
        arcadeStatPatch: {
          debugSolved: evaluation.passed ? 1 : 0,
          totalRoundsPlayed: 1,
        },
      }).catch(() => null);
      if (res) {
        onXpUpdated(
          res.profile,
          evaluation.passed
            ? `Flaw Debugged! +${res.awarded} Mastery XP`
            : `Debug attempt logged! +${res.awarded} XP`
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not evaluate fix.");
    } finally {
      setBusy(false);
    }
  };

  const handleStartHotSeat = async () => {
    const cleanRole = hotRole.trim();
    if (!cleanRole) {
      setErrorMsg("Enter your target role or field (e.g., Data Analyst, Civil Engineer, Product Manager).");
      return;
    }
    setErrorMsg(null);
    setBusy(true);
    try {
      const prompt = await callGenerateInterviewHotSeat({
        targetRole: cleanRole,
        level: levelLabel,
        questionStyle: hotStyle,
      });
      setHotPrompt(prompt);
      setHotAnswer("");
      setHotResult(null);
      setHotSeconds(prompt.timeLimitSeconds || 300);

      if (hotTimerRef.current) clearInterval(hotTimerRef.current);
      hotTimerRef.current = setInterval(() => {
        setHotSeconds((prev) => {
          if (prev <= 1) {
            if (hotTimerRef.current) clearInterval(hotTimerRef.current);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not generate interview prompt.");
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitHotSeat = async () => {
    if (!hotPrompt) return;
    if (hotAnswer.trim().length < 20) {
      setErrorMsg("Write a complete response before submitting for panel grading.");
      return;
    }
    if (hotTimerRef.current) clearInterval(hotTimerRef.current);
    setErrorMsg(null);
    setBusy(true);
    try {
      const evaluation = await callEvaluateInterviewHotSeat({
        targetRole: hotPrompt.role,
        question: hotPrompt.question,
        studentAnswer: hotAnswer.trim(),
        level: levelLabel,
      });
      setHotResult(evaluation);
      const earnedSeal = evaluation.overallScore >= 85;
      const res = await awardMasteryXp({
        uid,
        amount: earnedSeal ? 45 : 30,
        source: "arcade_hot_seat",
        idempotencyKey: `hot_seat_${Math.floor(Date.now() / 30000)}`,
        educationLevel,
        arcadeStatPatch: {
          hotSeatStreak: 1,
          totalRoundsPlayed: 1,
        },
        newSeal: earnedSeal
          ? {
              kind: "interview_skill",
              title: `Interview Skill Seal — ${hotPrompt.role}`,
              subjectOrRole: hotPrompt.role,
              score: evaluation.overallScore,
            }
          : null,
      }).catch(() => null);
      if (res) {
        onXpUpdated(
          res.profile,
          earnedSeal
            ? `Verifiable Interview Skill Seal Earned! +${res.awarded} XP`
            : `Hot-Seat graded! +${res.awarded} XP`
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Grading failed.");
    } finally {
      setBusy(false);
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  return (
    <div className="space-y-5">
      {/* Sub-mode pills */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            id: "two_truths" as AiGameMode,
            label: "2 Truths & 1 Trap",
            tag: "JSS / SS",
            icon: AlertTriangle,
            recommended: educationLevel === "Secondary",
          },
          {
            id: "feynman" as AiGameMode,
            label: "Feynman Teach-the-AI",
            tag: "SS / Undergrad",
            icon: Brain,
            recommended: educationLevel === "Secondary" || educationLevel === "Undergraduate",
          },
          {
            id: "debug" as AiGameMode,
            label: "Debug Derivation / Code",
            tag: "Undergraduate",
            icon: Bug,
            recommended: educationLevel === "Undergraduate",
          },
          {
            id: "hot_seat" as AiGameMode,
            label: "5-Min Interview Hot-Seat",
            tag: "Graduate / Pro",
            icon: Mic,
            recommended: educationLevel === "Graduate",
          },
        ].map((item) => {
          const Icon = item.icon;
          const active = mode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setMode(item.id);
                setErrorMsg(null);
              }}
              className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                active
                  ? "border-primary bg-primary/5 ring-1 ring-primary"
                  : "bg-card hover:bg-muted/40"
              }`}
            >
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Icon className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <p className="truncate text-sm font-semibold">{item.label}</p>
                </div>
                <div className="mt-0.5 flex items-center gap-1.5">
                  <span className="text-[11px] text-muted-foreground">{item.tag}</span>
                  {item.recommended && (
                    <span className="rounded-full bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                      For you
                    </span>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Topic Selector (for two_truths, feynman, debug) */}
      {mode !== "hot_seat" && (
        <div className="rounded-2xl border bg-card p-5 space-y-3">
          <div className="grid gap-3 md:grid-cols-3">
            {topicOptions.length > 0 && (
              <label className="space-y-1 text-xs">
                <span className="font-semibold text-foreground">Pick from Your Syllabus</span>
                <select
                  value={selectedTopicId}
                  onChange={(e) => setSelectedTopicId(e.target.value)}
                  className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                >
                  <option value="">-- Or type any subject &amp; topic --</option>
                  {topicOptions.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.subject} — {t.topic}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-foreground">Subject / Course</span>
              <input
                type="text"
                value={selectedTopicId ? activeSubject : customSubject}
                disabled={Boolean(selectedTopicId)}
                onChange={(e) => setCustomSubject(e.target.value)}
                placeholder="e.g. Chemistry, MTH201, Data Structures"
                className="w-full rounded-xl border bg-background px-3 py-2 text-sm disabled:opacity-60"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-foreground">Topic / Concept</span>
              <input
                type="text"
                value={selectedTopicId ? activeTopic : customTopic}
                disabled={Boolean(selectedTopicId)}
                onChange={(e) => setCustomTopic(e.target.value)}
                placeholder="e.g. Electrolysis, Integration by Parts"
                className="w-full rounded-xl border bg-background px-3 py-2 text-sm disabled:opacity-60"
              />
            </label>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
          {errorMsg}
        </div>
      )}

      {/* MODE 1: 2 Truths & 1 Exam Trap */}
      {mode === "two_truths" && (
        <section className="rounded-2xl border bg-card p-6 shadow-sm space-y-5">
          {!twoTruths ? (
            <div className="space-y-3">
              <h2 className="text-lg font-bold">Spot the Exam Trap (2 Truths &amp; 1 Lie)</h2>
              <p className="text-sm text-muted-foreground">
                Each round shows 3 statements on your topic: 2 are accurate textbook rules and 1 is a
                classic exam trap. Spot the lie to sharpen your trap radar.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleStartTwoTruths(false)}
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                Launch 5-Round Trap Hunt
              </button>
            </div>
          ) : ttDone ? (
            <div className="py-6 text-center space-y-3">
              <Award className="mx-auto h-10 w-10 text-amber-500" />
              <h3 className="text-xl font-bold">
                Caught {ttScore} / {twoTruths.rounds.length} Exam Traps!
              </h3>
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setTtIndex(0);
                    setTtScore(0);
                    setTtPicked(null);
                    setTtDone(false);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-sm font-semibold"
                >
                  <RefreshCw className="h-4 w-4" /> Replay Set
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleStartTwoTruths(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
                >
                  <Sparkles className="h-4 w-4" /> Fresh AI Set
                </button>
              </div>
            </div>
          ) : (
            (() => {
              const round = twoTruths.rounds[ttIndex];
              if (!round) return null;
              return (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                    <div>
                      <span className="text-xs font-semibold uppercase text-primary">
                        {twoTruths.subject} • {twoTruths.topic}
                      </span>
                      <p className="text-xs text-muted-foreground">
                        Round {ttIndex + 1} of {twoTruths.rounds.length} • Traps Caught: {ttScore}
                        {ttCached ? " • Instant Cached Set" : ""}
                      </p>
                    </div>
                  </div>
                  <p className="text-base font-semibold">{round.prompt || "Tap the ONE statement that is an exam trap (FALSE):"}</p>
                  <div className="grid gap-2.5">
                    {round.statements.map((stmt, idx) => {
                      const isTrap = idx === round.trapIndex;
                      const isPicked = ttPicked === idx;
                      let cls = "border bg-background hover:border-primary hover:bg-primary/5";
                      if (ttPicked !== null) {
                        if (isTrap) {
                          cls = "border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
                        } else if (isPicked) {
                          cls = "border-rose-500 bg-rose-500/10 text-rose-700 dark:text-rose-300";
                        }
                      }
                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={ttPicked !== null}
                          onClick={() => handlePickTrap(idx)}
                          className={`flex items-center justify-between rounded-xl px-4 py-3.5 text-left text-sm transition ${cls}`}
                        >
                          <span>{stmt}</span>
                          {ttPicked !== null && isTrap && <CheckCircle2 className="h-4 w-4 shrink-0" />}
                          {ttPicked !== null && isPicked && !isTrap && <XCircle className="h-4 w-4 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                  {ttPicked !== null && (
                    <div className="space-y-3 rounded-xl border bg-muted/40 p-4">
                      <p className="text-sm font-semibold">
                        {ttPicked === round.trapIndex
                          ? "Sharp eye! You spotted the exam trap."
                          : "Missed the trap — review why the highlighted statement is false:"}
                      </p>
                      <p className="text-xs text-muted-foreground">{round.explanation}</p>
                      <button
                        type="button"
                        onClick={() => void handleNextTrapRound()}
                        className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
                      >
                        {ttIndex + 1 >= twoTruths.rounds.length ? "Finish & Claim XP" : "Next Round"}
                      </button>
                    </div>
                  )}
                </div>
              );
            })()
          )}
        </section>
      )}

      {/* MODE 2: Feynman Teach-the-AI */}
      {mode === "feynman" && (
        <section className="rounded-2xl border bg-card p-6 shadow-sm space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
              <MessageSquare className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold">Feynman &ldquo;Teach-the-AI&rdquo; Active Recall</h2>
              <p className="text-sm text-muted-foreground">
                Imagine teaching <strong>{activeTopic || "your chosen topic"}</strong> to a curious
                junior student in simple, clear language. Score ≥ 80% to earn a verifiable{" "}
                <strong>Feynman Mastery Seal</strong>.
              </p>
            </div>
          </div>

          <textarea
            rows={6}
            value={feynmanText}
            onChange={(e) => setFeynmanText(e.target.value)}
            placeholder="Explain the core idea, how it works step by step, and give 1 concrete example..."
            className="w-full rounded-xl border bg-background p-3.5 text-sm leading-relaxed focus:border-primary focus:outline-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">
              {feynmanText.trim().length} characters
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSubmitFeynman()}
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Grade My Explanation
            </button>
          </div>

          {feynmanResult && (
            <div className="space-y-4 rounded-2xl border bg-background p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
                <div>
                  <p className="text-xs font-semibold uppercase text-muted-foreground">
                    Overall Feynman Score
                  </p>
                  <p className="text-2xl font-bold">{feynmanResult.overallScore} / 100</p>
                </div>
                {feynmanResult.overallScore >= 80 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                    <Award className="h-4 w-4" /> Feynman Mastery Seal Earned
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="rounded-xl border bg-card p-3">
                  <p className="text-xs text-muted-foreground">Clarity</p>
                  <p className="text-lg font-bold">{feynmanResult.clarityScore}%</p>
                </div>
                <div className="rounded-xl border bg-card p-3">
                  <p className="text-xs text-muted-foreground">Accuracy</p>
                  <p className="text-lg font-bold">{feynmanResult.accuracyScore}%</p>
                </div>
                <div className="rounded-xl border bg-card p-3">
                  <p className="text-xs text-muted-foreground">Completeness</p>
                  <p className="text-lg font-bold">{feynmanResult.completenessScore}%</p>
                </div>
              </div>

              <div className="rounded-xl bg-muted/50 p-3.5 text-sm">
                <p className="font-semibold text-xs uppercase text-primary mb-1">Junior Student Reaction</p>
                <p>{feynmanResult.juniorReaction}</p>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <div className="rounded-xl border p-3.5 space-y-1.5">
                  <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400">What Clicked</p>
                  <ul className="list-disc pl-4 text-xs space-y-1 text-muted-foreground">
                    {feynmanResult.strengths.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-xl border p-3.5 space-y-1.5">
                  <p className="text-xs font-bold text-amber-600 dark:text-amber-400">Missing Nuances</p>
                  <ul className="list-disc pl-4 text-xs space-y-1 text-muted-foreground">
                    {feynmanResult.missingNuances.map((m, i) => (
                      <li key={i}>{m}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {feynmanResult.followUpQuestion && (
                <div className="rounded-xl border border-primary/25 bg-primary/5 p-3.5 text-xs">
                  <span className="font-bold text-primary">Follow-up Probe: </span>
                  <span>{feynmanResult.followUpQuestion}</span>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* MODE 3: Debug the Derivation / Code */}
      {mode === "debug" && (
        <section className="rounded-2xl border bg-card p-6 shadow-sm space-y-5">
          {!debugActivity ? (
            <div className="space-y-3">
              <h2 className="text-lg font-bold">Debug the Derivation / Code</h2>
              <p className="text-sm text-muted-foreground">
                Inspect a 5-step mathematical derivation, mechanism, calculation, or code solution
                containing one subtle logical flaw. Click the broken step and explain the fix.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGenerateDebug(false)}
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bug className="h-4 w-4" />}
                Generate Derivation Challenge
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                <div>
                  <h3 className="text-base font-bold">{debugActivity.title}</h3>
                  <p className="text-xs text-muted-foreground">{debugActivity.problemStatement}</p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleGenerateDebug(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold hover:bg-muted"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> New Challenge
                </button>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-muted-foreground">
                  Click the step that contains the logical or algebraic error:
                </p>
                {debugActivity.steps.map((step, idx) => {
                  const picked = debugPickedStep === idx;
                  const isActualFault = debugResult && idx === debugActivity.faultyStepIndex;
                  return (
                    <button
                      key={step.stepNumber}
                      type="button"
                      disabled={Boolean(debugResult)}
                      onClick={() => setDebugPickedStep(idx)}
                      className={`w-full rounded-xl border p-3.5 text-left text-sm transition ${
                        isActualFault
                          ? "border-emerald-500 bg-emerald-500/10"
                          : picked
                            ? "border-primary bg-primary/10 ring-1 ring-primary"
                            : "bg-background hover:bg-muted/40"
                      }`}
                    >
                      <span className="mr-2 font-mono text-xs font-bold text-primary">
                        Step {step.stepNumber}:
                      </span>
                      <span className="font-mono text-xs sm:text-sm">{step.content}</span>
                    </button>
                  );
                })}
              </div>

              {!debugResult ? (
                <div className="space-y-3">
                  <textarea
                    rows={3}
                    value={debugFixText}
                    onChange={(e) => setDebugFixText(e.target.value)}
                    placeholder="Explain what is wrong in your selected step and how it should be corrected..."
                    className="w-full rounded-xl border bg-background p-3 text-sm"
                  />
                  <button
                    type="button"
                    disabled={busy || debugPickedStep === null}
                    onClick={() => void handleSubmitDebugFix()}
                    className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                    Verify Diagnosis
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5 rounded-xl border bg-muted/40 p-4 text-sm">
                  <p className="font-bold">
                    {debugResult.passed
                      ? `Spot-on! Score: ${debugResult.overallScore}/100`
                      : `Fault was in Step ${debugActivity.faultyStepIndex + 1} (Score: ${debugResult.overallScore}/100)`}
                  </p>
                  <p className="text-xs text-muted-foreground">{debugResult.feedback}</p>
                  <div className="rounded-lg border bg-background p-3 font-mono text-xs">
                    <span className="font-sans font-semibold text-emerald-600 dark:text-emerald-400 block mb-1">
                      Corrected Step {debugActivity.faultyStepIndex + 1}:
                    </span>
                    {debugResult.canonicalFix || debugActivity.correctedStep}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* MODE 4: 5-Minute Interview Hot-Seat */}
      {mode === "hot_seat" && (
        <section className="rounded-2xl border bg-card p-6 shadow-sm space-y-5">
          {!hotPrompt ? (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-bold">5-Minute Interview Hot-Seat</h2>
                <p className="text-sm text-muted-foreground">
                  Rapid-fire single-question executive interview graded on Clarity, Impact Metrics,
                  and STAR/Technical structure. Score ≥ 85% to unlock a{" "}
                  <strong>Verifiable Skill Seal</strong>.
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-xs">
                  <span className="font-semibold">Target Role / Domain</span>
                  <input
                    type="text"
                    value={hotRole}
                    onChange={(e) => setHotRole(e.target.value)}
                    placeholder="e.g. Backend Engineer, Financial Analyst, MSc Scholar"
                    className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-semibold">Question Style</span>
                  <select
                    value={hotStyle}
                    onChange={(e) => setHotStyle(e.target.value as "behavioral_star" | "technical")}
                    className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                  >
                    <option value="behavioral_star">Behavioral (STAR Framework)</option>
                    <option value="technical">Applied Technical / Case Scenario</option>
                  </select>
                </label>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleStartHotSeat()}
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                Enter 5-Min Hot-Seat
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                <span className="text-xs font-semibold uppercase text-primary">
                  {hotPrompt.role} • {hotPrompt.style === "technical" ? "Technical" : "Behavioral STAR"}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/15 px-3 py-1 text-sm font-bold text-amber-600 dark:text-amber-400">
                  <Clock className="h-4 w-4" />
                  {formatTimer(hotSeconds)}
                </span>
              </div>

              <div className="rounded-xl border bg-background p-4 space-y-1.5">
                <p className="text-base font-semibold leading-relaxed">{hotPrompt.question}</p>
                {hotPrompt.interviewerHint && (
                  <p className="text-xs text-muted-foreground">Hint: {hotPrompt.interviewerHint}</p>
                )}
              </div>

              {!hotResult ? (
                <div className="space-y-3">
                  <textarea
                    rows={6}
                    value={hotAnswer}
                    onChange={(e) => setHotAnswer(e.target.value)}
                    placeholder="Structure your answer clearly (Situation, Task, Action, measurable Result)..."
                    className="w-full rounded-xl border bg-background p-3.5 text-sm"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSubmitHotSeat()}
                      className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
                    >
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                      Submit for Panel Grading
                    </button>
                    <button
                      type="button"
                      onClick={() => setHotPrompt(null)}
                      className="rounded-xl border px-4 py-2 text-sm font-semibold"
                    >
                      Change Role
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4 rounded-2xl border bg-background p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
                    <div>
                      <p className="text-xs uppercase text-muted-foreground font-semibold">
                        Hiring Panel Verdict: {hotResult.verdict}
                      </p>
                      <p className="text-2xl font-bold">{hotResult.overallScore} / 100</p>
                    </div>
                    {hotResult.overallScore >= 85 && (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                        <Award className="h-4 w-4" /> Verifiable Skill Seal Unlocked
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-3 text-center">
                    <div className="rounded-xl border bg-card p-3">
                      <p className="text-xs text-muted-foreground">Clarity</p>
                      <p className="text-lg font-bold">{hotResult.clarityScore}%</p>
                    </div>
                    <div className="rounded-xl border bg-card p-3">
                      <p className="text-xs text-muted-foreground">Impact Metrics</p>
                      <p className="text-lg font-bold">{hotResult.impactScore}%</p>
                    </div>
                    <div className="rounded-xl border bg-card p-3">
                      <p className="text-xs text-muted-foreground">STAR / Structure</p>
                      <p className="text-lg font-bold">{hotResult.structureScore}%</p>
                    </div>
                  </div>

                  <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3.5 text-xs space-y-1">
                    <p className="font-bold text-emerald-700 dark:text-emerald-300">
                      Executive Upgrade Rewrite
                    </p>
                    <p className="leading-relaxed text-foreground">{hotResult.upgradedSampleResponse}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleStartHotSeat()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
                  >
                    <RefreshCw className="h-4 w-4" /> Next Hot-Seat Question
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
