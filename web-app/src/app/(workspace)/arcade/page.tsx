"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Award,
  CheckCircle2,
  Clock,
  Flame,
  Gamepad2,
  Heart,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  XCircle,
  Zap,
} from "lucide-react";
import { useAuth } from "@/components/providers/app-providers";
import { getExperienceTrack } from "@/config/experience-tracks";
import {
  fetchExamConfigMap,
  fetchMistakeVault,
  loadRealExamQuestions,
  type ExamConfigMap,
  type MistakeVaultItem,
} from "@/services/exam-web-service";
import {
  awardMasteryXp,
  fetchGamificationProfile,
  recordMistakeBossResult,
  type GamificationProfile,
} from "@/services/gamification-web-service";
import {
  fetchStudentFlashcards,
  fetchStudentSyllabuses,
  type StudentSyllabusInstance,
} from "@/services/syllabus-tutor-web-service";
import { AiMasteryGames } from "@/components/arcade/ai-mastery-games";
import { LeaguesAndRewardsPanel } from "@/components/arcade/leagues-and-rewards-panel";
import type { ExamQuestionItem } from "@/stores/use-exam-session-store";
import type { EducationLevel } from "@/types/models";

type ArcadeTab = "boss" | "blitz" | "match" | "ai_games" | "leagues";

interface MatchPair {
  id: string;
  term: string;
  definition: string;
}

function getArcadeCopy(level: EducationLevel) {
  switch (level) {
    case "Undergraduate":
    case "Graduate":
      return {
        title: "Mastery Drills & Arcade",
        subtitle: "High-speed recall sprints, mistake remediation, and concept pairing.",
        bossTitle: "Mistake Remediation Drill",
        blitzTitle: "40s Recall Sprint",
        matchTitle: "Concept Association",
      };
    default:
      return {
        title: "Study Arcade",
        subtitle: "Fast recall drills, boss fights on your missed questions, and concept matching.",
        bossTitle: "Mistake Vault Boss Fight",
        blitzTitle: "40s Speed Blitz",
        matchTitle: "Concept Match-Up",
      };
  }
}

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export default function StudyArcadePage() {
  const { firebaseUser, profile } = useAuth();
  const uid = firebaseUser?.uid || profile?.uid || "";
  const track = useMemo(() => getExperienceTrack(profile || null), [profile]);
  const level = track.level;
  const copy = useMemo(() => getArcadeCopy(level), [level]);

  const [loading, setLoading] = useState(true);
  const [gamification, setGamification] = useState<GamificationProfile | null>(null);
  const [syllabuses, setSyllabuses] = useState<StudentSyllabusInstance[]>([]);
  const [activeTab, setActiveTab] = useState<ArcadeTab>("boss");
  const [xpToast, setXpToast] = useState<string | null>(null);

  // Boss Fight state
  const [mistakes, setMistakes] = useState<MistakeVaultItem[]>([]);
  const [bossIndex, setBossIndex] = useState(0);
  const [bossHearts, setBossHearts] = useState(3);
  const [bossScore, setBossScore] = useState(0);
  const [bossFeedback, setBossFeedback] = useState<{
    selected: string;
    correct: boolean;
    conquered: boolean;
    explanation?: string;
  } | null>(null);
  const [bossFinished, setBossFinished] = useState(false);

  // Speed Blitz state
  const [examConfig, setExamConfig] = useState<ExamConfigMap>({});
  const [blitzExamType, setBlitzExamType] = useState("");
  const [blitzSubject, setBlitzSubject] = useState("");
  const [blitzLoading, setBlitzLoading] = useState(false);
  const [blitzQuestions, setBlitzQuestions] = useState<ExamQuestionItem[]>([]);
  const [blitzIndex, setBlitzIndex] = useState(0);
  const [blitzRunning, setBlitzRunning] = useState(false);
  const [blitzFinished, setBlitzFinished] = useState(false);
  const [blitzSeconds, setBlitzSeconds] = useState(40);
  const [blitzCombo, setBlitzCombo] = useState(0);
  const [blitzMaxCombo, setBlitzMaxCombo] = useState(0);
  const [blitzPoints, setBlitzPoints] = useState(0);
  const [blitzCorrectCount, setBlitzCorrectCount] = useState(0);
  const blitzTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Concept Match-Up state
  const [matchPairs, setMatchPairs] = useState<MatchPair[]>([]);
  const [leftCards, setLeftCards] = useState<Array<{ id: string; text: string }>>([]);
  const [rightCards, setRightCards] = useState<Array<{ id: string; text: string }>>([]);
  const [selectedLeft, setSelectedLeft] = useState<string | null>(null);
  const [matchedIds, setMatchedIds] = useState<Set<string>>(new Set());
  const [wrongPair, setWrongPair] = useState<{ left: string; right: string } | null>(null);
  const [matchMoves, setMatchMoves] = useState(0);
  const [matchElapsed, setMatchElapsed] = useState(0);
  const [matchFinished, setMatchFinished] = useState(false);
  const matchTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const showToast = useCallback((msg: string) => {
    setXpToast(msg);
    setTimeout(() => setXpToast(null), 3500);
  }, []);

  const loadInitialData = useCallback(async () => {
    if (!uid) return;
    setLoading(true);
    try {
      const [gProfile, vault, configMap, flashcards, syllabuses] = await Promise.all([
        fetchGamificationProfile(uid, level),
        fetchMistakeVault(uid).catch(() => [] as MistakeVaultItem[]),
        fetchExamConfigMap().catch(() => ({} as ExamConfigMap)),
        fetchStudentFlashcards(uid).catch(() => []),
        fetchStudentSyllabuses(uid).catch(() => []),
      ]);

      setGamification(gProfile);
      setSyllabuses(syllabuses);

      const unresolved = vault.filter((m) => m.status !== "conquered" && m.options.length >= 2);
      setMistakes(unresolved);

      setExamConfig(configMap);
      const examKeys = Object.keys(configMap);
      if (examKeys.length > 0) {
        const firstExam = examKeys[0];
        setBlitzExamType(firstExam);
        if (configMap[firstExam]?.length > 0) {
          setBlitzSubject(configMap[firstExam][0]);
        }
      }

      // Build concept match pairs from flashcards first, then syllabus subtopics/objectives
      const pairs: MatchPair[] = [];
      for (const deck of flashcards) {
        for (const card of deck.cards) {
          if (card.front && card.back && pairs.length < 18) {
            pairs.push({
              id: `fc_${pairs.length}`,
              term: card.front.slice(0, 75),
              definition: card.back.slice(0, 110),
            });
          }
        }
      }
      if (pairs.length < 6) {
        for (const syl of syllabuses) {
          for (const mod of syl.modules) {
            for (const top of mod.topics) {
              if (pairs.length >= 18) break;
              const desc =
                (top.objectives && top.objectives[0]) ||
                (top.subtopics && top.subtopics.slice(0, 3).join(", ")) ||
                mod.title;
              if (top.title && desc) {
                pairs.push({
                  id: `syl_${pairs.length}`,
                  term: top.title.slice(0, 75),
                  definition: String(desc).slice(0, 110),
                });
              }
            }
          }
        }
      }
      setMatchPairs(pairs);
    } finally {
      setLoading(false);
    }
  }, [uid, level]);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  // Setup Match-Up round whenever matchPairs changes
  const startMatchRound = useCallback(
    (sourcePairs = matchPairs) => {
      if (matchTimerRef.current) clearInterval(matchTimerRef.current);
      const chosen = shuffleArray(sourcePairs).slice(0, 6);
      setLeftCards(shuffleArray(chosen.map((p) => ({ id: p.id, text: p.term }))));
      setRightCards(shuffleArray(chosen.map((p) => ({ id: p.id, text: p.definition }))));
      setSelectedLeft(null);
      setMatchedIds(new Set());
      setWrongPair(null);
      setMatchMoves(0);
      setMatchElapsed(0);
      setMatchFinished(false);

      if (chosen.length >= 2) {
        matchTimerRef.current = setInterval(() => {
          setMatchElapsed((s) => s + 1);
        }, 1000);
      }
    },
    [matchPairs]
  );

  useEffect(() => {
    if (activeTab === "match" && matchPairs.length >= 2 && leftCards.length === 0) {
      startMatchRound(matchPairs);
    }
  }, [activeTab, matchPairs, leftCards.length, startMatchRound]);

  useEffect(() => {
    return () => {
      if (blitzTimerRef.current) clearInterval(blitzTimerRef.current);
      if (matchTimerRef.current) clearInterval(matchTimerRef.current);
    };
  }, []);

  // Boss Fight handlers
  const activeBossQuestion = mistakes[bossIndex] || null;

  const handleBossAnswer = async (option: string) => {
    if (!activeBossQuestion || bossFeedback || bossFinished) return;
    const isCorrect =
      option.trim().toLowerCase() === activeBossQuestion.correctAnswer.trim().toLowerCase();

    const res = await recordMistakeBossResult({
      uid,
      itemId: activeBossQuestion.id,
      isCorrect,
      educationLevel: level,
    });

    if (isCorrect) {
      setBossScore((s) => s + 1);
      if (res.conquered && res.xpAwarded > 0) {
        showToast(`Mistake Conquered! +${res.xpAwarded} Mastery XP`);
        const updated = await fetchGamificationProfile(uid, level);
        setGamification(updated);
      }
    } else {
      const nextHearts = Math.max(0, bossHearts - 1);
      setBossHearts(nextHearts);
      if (nextHearts === 0) {
        setBossFinished(true);
      }
    }

    setBossFeedback({
      selected: option,
      correct: isCorrect,
      conquered: res.conquered,
      explanation: activeBossQuestion.explanation,
    });
  };

  const handleBossNext = async () => {
    setBossFeedback(null);
    if (bossIndex + 1 >= mistakes.length || bossHearts === 0) {
      setBossFinished(true);
      if (bossScore > 0) {
        const res = await awardMasteryXp({
          uid,
          amount: 20,
          source: "arcade_boss",
          idempotencyKey: `arcade_boss_${Math.floor(Date.now() / 30000)}`,
          educationLevel: level,
          arcadeStatPatch: {
            bossRoundsWon: bossHearts > 0 ? 1 : 0,
            totalRoundsPlayed: 1,
          },
        }).catch(() => null);
        if (res) {
          setGamification(res.profile);
          if (res.awarded > 0) showToast(`Boss Drill Complete! +${res.awarded} Mastery XP`);
        }
      }
      return;
    }
    setBossIndex((i) => i + 1);
  };

  const restartBossFight = async () => {
    setBossIndex(0);
    setBossHearts(3);
    setBossScore(0);
    setBossFeedback(null);
    setBossFinished(false);
    const vault = await fetchMistakeVault(uid).catch(() => [] as MistakeVaultItem[]);
    setMistakes(vault.filter((m) => m.status !== "conquered" && m.options.length >= 2));
  };

  // Speed Blitz handlers
  const finishBlitzRound = useCallback(
    async (finalPoints: number, maxCombo: number, correctCnt: number) => {
      if (blitzTimerRef.current) clearInterval(blitzTimerRef.current);
      setBlitzRunning(false);
      setBlitzFinished(true);

      const xpEarned = Math.min(45, 15 + correctCnt * 4);
      const res = await awardMasteryXp({
        uid,
        amount: xpEarned,
        source: "arcade_blitz",
        idempotencyKey: `arcade_blitz_${Math.floor(Date.now() / 20000)}`,
        educationLevel: level,
        arcadeStatPatch: {
          blitzBestScore: finalPoints,
          blitzBestCombo: maxCombo,
          totalRoundsPlayed: 1,
        },
      }).catch(() => null);
      if (res) {
        setGamification(res.profile);
        if (res.awarded > 0) showToast(`Speed Blitz Complete! +${res.awarded} Mastery XP`);
      }
    },
    [uid, level, showToast]
  );

  const startBlitzRound = async () => {
    if (!blitzExamType || !blitzSubject) return;
    setBlitzLoading(true);
    try {
      const res = await loadRealExamQuestions({
        examType: blitzExamType,
        subject: blitzSubject,
        questionType: "MCQ",
        limitCount: 25,
      });
      const mcqs = shuffleArray(res.questions.filter((q) => q.options && q.options.length >= 2));
      if (mcqs.length === 0) {
        showToast("No MCQ questions found for this subject yet.");
        return;
      }
      setBlitzQuestions(mcqs);
      setBlitzIndex(0);
      setBlitzSeconds(40);
      setBlitzCombo(0);
      setBlitzMaxCombo(0);
      setBlitzPoints(0);
      setBlitzCorrectCount(0);
      setBlitzFinished(false);
      setBlitzRunning(true);

      if (blitzTimerRef.current) clearInterval(blitzTimerRef.current);
      blitzTimerRef.current = setInterval(() => {
        setBlitzSeconds((prev) => {
          if (prev <= 1) {
            if (blitzTimerRef.current) clearInterval(blitzTimerRef.current);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } finally {
      setBlitzLoading(false);
    }
  };

  useEffect(() => {
    if (blitzRunning && blitzSeconds === 0) {
      void finishBlitzRound(blitzPoints, blitzMaxCombo, blitzCorrectCount);
    }
  }, [blitzRunning, blitzSeconds, blitzPoints, blitzMaxCombo, blitzCorrectCount, finishBlitzRound]);

  const handleBlitzAnswer = (option: string) => {
    if (!blitzRunning || blitzFinished) return;
    const q = blitzQuestions[blitzIndex];
    if (!q) return;

    const isCorrect =
      option.trim().toLowerCase() === (q.correctAnswer || "").trim().toLowerCase();

    let nextCombo = blitzCombo;
    let nextMax = blitzMaxCombo;
    let nextPoints = blitzPoints;
    let nextCorrect = blitzCorrectCount;

    if (isCorrect) {
      nextCombo += 1;
      nextMax = Math.max(nextMax, nextCombo);
      const mult = nextCombo >= 5 ? 5 : nextCombo >= 3 ? 3 : nextCombo >= 2 ? 2 : 1;
      nextPoints += 10 * mult;
      nextCorrect += 1;
    } else {
      nextCombo = 0;
    }

    setBlitzCombo(nextCombo);
    setBlitzMaxCombo(nextMax);
    setBlitzPoints(nextPoints);
    setBlitzCorrectCount(nextCorrect);

    if (blitzIndex + 1 >= blitzQuestions.length) {
      void finishBlitzRound(nextPoints, nextMax, nextCorrect);
    } else {
      setBlitzIndex((i) => i + 1);
    }
  };

  // Match-Up handler
  const handleSelectRight = async (rightId: string) => {
    if (!selectedLeft || matchedIds.has(rightId) || matchFinished) return;
    setMatchMoves((m) => m + 1);

    if (selectedLeft === rightId) {
      const nextMatched = new Set(matchedIds);
      nextMatched.add(rightId);
      setMatchedIds(nextMatched);
      setSelectedLeft(null);

      if (nextMatched.size === leftCards.length) {
        if (matchTimerRef.current) clearInterval(matchTimerRef.current);
        setMatchFinished(true);
        const res = await awardMasteryXp({
          uid,
          amount: 25,
          source: "arcade_match",
          idempotencyKey: `arcade_match_${Math.floor(Date.now() / 20000)}`,
          educationLevel: level,
          arcadeStatPatch: {
            matchBestSeconds: matchElapsed,
            totalRoundsPlayed: 1,
          },
        }).catch(() => null);
        if (res) {
          setGamification(res.profile);
          if (res.awarded > 0) showToast(`All Concepts Matched! +${res.awarded} Mastery XP`);
        }
      }
    } else {
      setWrongPair({ left: selectedLeft, right: rightId });
      setTimeout(() => {
        setWrongPair(null);
        setSelectedLeft(null);
      }, 500);
    }
  };

  const xpProgressPercent = useMemo(() => {
    if (!gamification) return 0;
    const span = Math.max(1, gamification.nextLevelXp - gamification.currentLevelFloorXp);
    const earned = Math.max(0, gamification.xp - gamification.currentLevelFloorXp);
    return Math.min(100, Math.round((earned / span) * 100));
  }, [gamification]);

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      {xpToast && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-lg">
          <Sparkles className="h-4 w-4" />
          <span>{xpToast}</span>
        </div>
      )}

      {/* Progression Header */}
      <section className="rounded-[28px] border border-[#DCE2EA] bg-[radial-gradient(ellipse_at_88%_12%,rgba(56,189,248,0.16),transparent_52%),radial-gradient(ellipse_at_12%_88%,rgba(99,91,255,0.12),transparent_52%),linear-gradient(135deg,#FFFFFF_0%,#F4F8FF_100%)] p-6 shadow-[0_24px_56px_-34px_rgba(17,24,39,0.22)] sm:p-7 dark:border-slate-800 dark:bg-[radial-gradient(ellipse_at_88%_12%,rgba(56,163,241,0.14),transparent_52%),radial-gradient(ellipse_at_12%_88%,rgba(99,91,255,0.14),transparent_52%),linear-gradient(135deg,#111b29_0%,#0f1a2d_100%)]">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#DCE2EA] bg-white/90 px-3.5 py-1 text-xs font-bold text-[#0966A6] dark:border-slate-700 dark:bg-slate-900/90 dark:text-[#58b4ff]">
              <Gamepad2 className="h-3.5 w-3.5" />
              <span>{track.badge}</span>
            </div>
            <h1 className="font-heading text-2xl font-bold tracking-tight text-[#111827] sm:text-3xl dark:text-white">{copy.title}</h1>
            <p className="text-sm text-[#586273] dark:text-slate-300">{copy.subtitle}</p>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border bg-background p-3">
              <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Trophy className="h-3.5 w-3.5 text-amber-500" />
                <span>Level {gamification?.level || 1}</span>
              </div>
              <p className="mt-1 truncate text-sm font-bold">{gamification?.rankTitle}</p>
            </div>
            <div className="rounded-xl border bg-background p-3">
              <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Zap className="h-3.5 w-3.5 text-primary" />
                <span>Mastery XP</span>
              </div>
              <p className="mt-1 text-sm font-bold">{gamification?.xp || 0} XP</p>
            </div>
            <div className="rounded-xl border bg-background p-3">
              <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Flame className="h-3.5 w-3.5 text-orange-500" />
                <span>Daily Streak</span>
              </div>
              <p className="mt-1 text-sm font-bold">{gamification?.currentStreak || 0} days</p>
            </div>
            <div className="rounded-xl border bg-background p-3">
              <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Shield className="h-3.5 w-3.5 text-sky-500" />
                <span>Streak Freezes</span>
              </div>
              <p className="mt-1 text-sm font-bold">{gamification?.streakFreezes ?? 1}</p>
            </div>
          </div>
        </div>

        {/* XP Bar */}
        <div className="mt-5 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              Progress to Level {(gamification?.level || 1) + 1} ({gamification?.nextLevelXp || 100} XP)
            </span>
            <span>Daily XP: {gamification?.dailyXp || 0} / 500</span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary transition-all duration-300"
              style={{ width: `${xpProgressPercent}%` }}
            />
          </div>
        </div>

        {gamification && gamification.badges.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {gamification.badges.map((badge) => (
              <span
                key={badge.id}
                title={badge.description}
                className="inline-flex items-center gap-1.5 rounded-lg border bg-background px-2.5 py-1 text-xs font-medium"
              >
                <Award className="h-3.5 w-3.5 text-amber-500" />
                {badge.label}
              </span>
            ))}
          </div>
        )}
      </section>

      {/* Mode Switcher */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <button
          type="button"
          onClick={() => setActiveTab("boss")}
          className={`flex items-center gap-3 rounded-xl border p-4 text-left transition ${
            activeTab === "boss"
              ? "border-primary bg-primary/5 ring-1 ring-primary"
              : "bg-card hover:bg-muted/40"
          }`}
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-rose-500/10 text-rose-500">
            <Swords className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{copy.bossTitle}</p>
            <p className="text-xs text-muted-foreground">{mistakes.length} unresolved</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("blitz")}
          className={`flex items-center gap-3 rounded-xl border p-4 text-left transition ${
            activeTab === "blitz"
              ? "border-primary bg-primary/5 ring-1 ring-primary"
              : "bg-card hover:bg-muted/40"
          }`}
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 text-amber-500">
            <Clock className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{copy.blitzTitle}</p>
            <p className="text-xs text-muted-foreground">
              Best: {gamification?.arcadeStats.blitzBestScore || 0} pts
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("match")}
          className={`flex items-center gap-3 rounded-xl border p-4 text-left transition ${
            activeTab === "match"
              ? "border-primary bg-primary/5 ring-1 ring-primary"
              : "bg-card hover:bg-muted/40"
          }`}
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-500">
            <Layers className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{copy.matchTitle}</p>
            <p className="text-xs text-muted-foreground">
              {gamification?.arcadeStats.matchBestSeconds !== null &&
              gamification?.arcadeStats.matchBestSeconds !== undefined
                ? `Best: ${gamification.arcadeStats.matchBestSeconds}s`
                : `${matchPairs.length} concepts`}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("ai_games")}
          className={`flex items-center gap-3 rounded-xl border p-4 text-left transition ${
            activeTab === "ai_games"
              ? "border-primary bg-primary/5 ring-1 ring-primary"
              : "bg-card hover:bg-muted/40"
          }`}
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-500/10 text-indigo-500">
            <Sparkles className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">AI Mastery Games</p>
            <p className="text-xs text-muted-foreground">Traps · Feynman · Debug</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("leagues")}
          className={`flex items-center gap-3 rounded-xl border p-4 text-left transition ${
            activeTab === "leagues"
              ? "border-primary bg-primary/5 ring-1 ring-primary"
              : "bg-card hover:bg-muted/40"
          }`}
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-sky-500/10 text-sky-500">
            <Trophy className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">Leagues &amp; Seals</p>
            <p className="text-xs text-muted-foreground">
              {gamification?.weeklyXp || 0} wk XP · {gamification?.seals.length || 0} seals
            </p>
          </div>
        </button>
      </div>

      {/* Mode 1: Mistake Vault 3-Heart Boss Fight */}
      {activeTab === "boss" && (
        <section className="rounded-2xl border bg-card p-6 shadow-sm">
          {mistakes.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-500" />
              <h2 className="text-lg font-semibold">Mistake Vault Clear</h2>
              <p className="mx-auto max-w-md text-sm text-muted-foreground">
                You have no unresolved questions in your Mistake Vault. Take an Exam Prep CBT or
                Syllabus Mastery Quiz to feed new challenges here.
              </p>
              <Link
                href="/exam-prep"
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
              >
                Go to Exam Prep
              </Link>
            </div>
          ) : bossFinished ? (
            <div className="py-8 text-center space-y-4">
              <Trophy className="mx-auto h-10 w-10 text-amber-500" />
              <h2 className="text-xl font-bold">
                {bossHearts > 0 ? "Boss Defeated!" : "Out of Hearts"}
              </h2>
              <p className="text-sm text-muted-foreground">
                You answered {bossScore} question(s) correctly in this remediation run. Answer any
                item right twice in a row to mark it Conquered.
              </p>
              <button
                type="button"
                onClick={() => void restartBossFight()}
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
              >
                <RefreshCw className="h-4 w-4" />
                Play Again
              </button>
            </div>
          ) : activeBossQuestion ? (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wide text-primary">
                    {activeBossQuestion.subject} • {activeBossQuestion.topic}
                  </span>
                  <p className="text-xs text-muted-foreground">
                    Question {bossIndex + 1} of {mistakes.length} • Streak:{" "}
                    {activeBossQuestion.consecutiveCorrect}/2 to conquer
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  {[0, 1, 2].map((h) => (
                    <Heart
                      key={h}
                      className={`h-5 w-5 ${
                        h < bossHearts ? "fill-rose-500 text-rose-500" : "text-muted-foreground/30"
                      }`}
                    />
                  ))}
                </div>
              </div>

              <p className="text-base font-medium leading-relaxed">{activeBossQuestion.question}</p>

              <div className="grid gap-2.5">
                {activeBossQuestion.options.map((opt, idx) => {
                  const isSelected = bossFeedback?.selected === opt;
                  const isRightAnswer =
                    opt.trim().toLowerCase() ===
                    activeBossQuestion.correctAnswer.trim().toLowerCase();
                  let btnClass = "border bg-background hover:bg-muted/50";
                  if (bossFeedback) {
                    if (isRightAnswer) {
                      btnClass = "border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
                    } else if (isSelected) {
                      btnClass = "border-rose-500 bg-rose-500/10 text-rose-700 dark:text-rose-300";
                    }
                  }
                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={Boolean(bossFeedback)}
                      onClick={() => void handleBossAnswer(opt)}
                      className={`flex items-center justify-between rounded-xl px-4 py-3 text-left text-sm transition ${btnClass}`}
                    >
                      <span>{opt}</span>
                      {bossFeedback && isRightAnswer && <CheckCircle2 className="h-4 w-4 shrink-0" />}
                      {bossFeedback && isSelected && !isRightAnswer && (
                        <XCircle className="h-4 w-4 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>

              {bossFeedback && (
                <div className="space-y-3 rounded-xl border bg-muted/40 p-4">
                  <p className="text-sm font-semibold">
                    {bossFeedback.correct
                      ? bossFeedback.conquered
                        ? "Conquered! Removed from your active Mistake Vault (+25 XP)."
                        : "Correct! Answer right once more in a future run to conquer it."
                      : `Incorrect. Correct answer: ${activeBossQuestion.correctAnswer}`}
                  </p>
                  {bossFeedback.explanation && (
                    <p className="text-xs text-muted-foreground">{bossFeedback.explanation}</p>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleBossNext()}
                    className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
                  >
                    Next Challenge
                  </button>
                </div>
              )}
            </div>
          ) : null}
        </section>
      )}

      {/* Mode 2: 40-Second Speed Blitz */}
      {activeTab === "blitz" && (
        <section className="rounded-2xl border bg-card p-6 shadow-sm">
          {!blitzRunning && !blitzFinished && (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-semibold">{copy.blitzTitle}</h2>
                <p className="text-sm text-muted-foreground">
                  Answer as many MCQs as you can in 40 seconds. Consecutive hits build a ×2, ×3, and
                  ×5 combo multiplier.
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="space-y-1.5 text-sm">
                  <span className="font-medium">Exam Track</span>
                  <select
                    value={blitzExamType}
                    onChange={(e) => {
                      const nextExam = e.target.value;
                      setBlitzExamType(nextExam);
                      setBlitzSubject(examConfig[nextExam]?.[0] || "");
                    }}
                    className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                  >
                    {Object.keys(examConfig).map((exam) => (
                      <option key={exam} value={exam}>
                        {exam}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1.5 text-sm">
                  <span className="font-medium">Subject</span>
                  <select
                    value={blitzSubject}
                    onChange={(e) => setBlitzSubject(e.target.value)}
                    className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                  >
                    {(examConfig[blitzExamType] || []).map((subj) => (
                      <option key={subj} value={subj}>
                        {subj}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <button
                type="button"
                disabled={blitzLoading || !blitzExamType || !blitzSubject}
                onClick={() => void startBlitzRound()}
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
              >
                {blitzLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                Start 40s Blitz
              </button>
            </div>
          )}

          {blitzRunning && blitzQuestions[blitzIndex] && (
            <div className="space-y-5">
              <div className="flex items-center justify-between border-b pb-4">
                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/15 px-3 py-1 text-sm font-bold text-amber-600 dark:text-amber-400">
                    <Clock className="h-4 w-4" />
                    {blitzSeconds}s
                  </span>
                  <span className="text-sm font-semibold">{blitzPoints} pts</span>
                </div>
                <span className="rounded-lg border px-2.5 py-1 text-xs font-semibold">
                  Combo: {blitzCombo} (×
                  {blitzCombo >= 5 ? 5 : blitzCombo >= 3 ? 3 : blitzCombo >= 2 ? 2 : 1})
                </span>
              </div>

              <p className="text-base font-medium leading-relaxed">
                {blitzQuestions[blitzIndex].question}
              </p>

              <div className="grid gap-2.5">
                {blitzQuestions[blitzIndex].options.map((opt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleBlitzAnswer(opt)}
                    className="rounded-xl border bg-background px-4 py-3 text-left text-sm transition hover:border-primary hover:bg-primary/5"
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {blitzFinished && (
            <div className="py-8 text-center space-y-4">
              <Trophy className="mx-auto h-10 w-10 text-amber-500" />
              <h2 className="text-xl font-bold">Time&apos;s Up!</h2>
              <p className="text-sm text-muted-foreground">
                Score: <strong>{blitzPoints} pts</strong> • Correct:{" "}
                <strong>{blitzCorrectCount}</strong> • Best Combo:{" "}
                <strong>{blitzMaxCombo}</strong>
              </p>
              <button
                type="button"
                onClick={() => {
                  setBlitzFinished(false);
                  void startBlitzRound();
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
              >
                <RefreshCw className="h-4 w-4" />
                Run Another 40s Blitz
              </button>
            </div>
          )}
        </section>
      )}

      {/* Mode 3: Concept Match-Up */}
      {activeTab === "match" && (
        <section className="rounded-2xl border bg-card p-6 shadow-sm">
          {matchPairs.length < 2 ? (
            <div className="py-10 text-center space-y-3">
              <Layers className="mx-auto h-10 w-10 text-muted-foreground" />
              <h2 className="text-lg font-semibold">No Concepts Ready Yet</h2>
              <p className="mx-auto max-w-md text-sm text-muted-foreground">
                Open a syllabus topic in AI Tutor or create flashcards to populate your Concept
                Match-Up deck automatically.
              </p>
              <Link
                href="/tutor"
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
              >
                Open AI Tutor
              </Link>
            </div>
          ) : matchFinished ? (
            <div className="py-8 text-center space-y-4">
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-500" />
              <h2 className="text-xl font-bold">All Pairs Matched!</h2>
              <p className="text-sm text-muted-foreground">
                Finished in <strong>{matchElapsed}s</strong> with <strong>{matchMoves}</strong>{" "}
                moves.
              </p>
              <button
                type="button"
                onClick={() => startMatchRound(matchPairs)}
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
              >
                <RefreshCw className="h-4 w-4" />
                New Match-Up Round
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
                <p className="text-sm text-muted-foreground">
                  Select a concept on the left, then tap its matching definition or objective on the
                  right.
                </p>
                <div className="flex items-center gap-3 text-xs font-semibold">
                  <span>{matchElapsed}s</span>
                  <span>•</span>
                  <span>
                    {matchedIds.size}/{leftCards.length} matched
                  </span>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2.5">
                  {leftCards.map((card) => {
                    const isMatched = matchedIds.has(card.id);
                    const isSelected = selectedLeft === card.id;
                    const isWrong = wrongPair?.left === card.id;
                    return (
                      <button
                        key={card.id}
                        type="button"
                        disabled={isMatched}
                        onClick={() => setSelectedLeft(card.id)}
                        className={`w-full rounded-xl border p-3.5 text-left text-sm font-medium transition ${
                          isMatched
                            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 opacity-60"
                            : isWrong
                              ? "border-rose-500 bg-rose-500/10"
                              : isSelected
                                ? "border-primary bg-primary/10 ring-1 ring-primary"
                                : "bg-background hover:bg-muted/40"
                        }`}
                      >
                        {card.text}
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-2.5">
                  {rightCards.map((card) => {
                    const isMatched = matchedIds.has(card.id);
                    const isWrong = wrongPair?.right === card.id;
                    return (
                      <button
                        key={card.id}
                        type="button"
                        disabled={isMatched || !selectedLeft}
                        onClick={() => void handleSelectRight(card.id)}
                        className={`w-full rounded-xl border p-3.5 text-left text-sm transition ${
                          isMatched
                            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 opacity-60"
                            : isWrong
                              ? "border-rose-500 bg-rose-500/10"
                              : selectedLeft
                                ? "bg-background hover:border-primary hover:bg-primary/5"
                                : "bg-background opacity-80"
                        }`}
                      >
                        {card.text}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Mode 4: Phase 2 Level-Adaptive AI Mastery Games */}
      {activeTab === "ai_games" && (
        <AiMasteryGames
          uid={uid}
          educationLevel={level}
          levelLabel={profile?.currentClass || profile?.currentLevel || track.badge}
          targetRole={profile?.targetRole || profile?.careerPathChoice || undefined}
          syllabuses={syllabuses}
          onXpUpdated={(updated, msg) => {
            setGamification(updated);
            showToast(msg);
          }}
        />
      )}

      {/* Mode 5: Phase 3 Weekly Leagues, Family Rewards & Verifiable Seals */}
      {activeTab === "leagues" && (
        <LeaguesAndRewardsPanel
          uid={uid}
          studentName={profile?.fullName || "Akeko Scholar"}
          gamification={gamification}
          onOptInChanged={(optedIn) =>
            setGamification((prev) => (prev ? { ...prev, leagueOptIn: optedIn } : prev))
          }
        />
      )}
    </div>
  );
}
