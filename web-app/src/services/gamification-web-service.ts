"use client";

import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { callCloudFunction, getFirebaseDb } from "@/lib/firebase/client";
import type { EducationLevel } from "@/types/models";

export type XpEventSource =
  | "syllabus_step"
  | "inline_check"
  | "syllabus_quiz"
  | "adaptive_mission"
  | "cbt_session"
  | "mistake_conquered"
  | "arcade_boss"
  | "arcade_blitz"
  | "arcade_match"
  | "arcade_two_truths"
  | "arcade_feynman"
  | "arcade_debug"
  | "arcade_hot_seat";

export interface GamificationBadge {
  id: string;
  label: string;
  description: string;
  earnedAt: string;
}

export interface VerifiableSeal {
  id: string;
  kind: "feynman" | "interview_skill" | "domain_mastery";
  title: string;
  subjectOrRole: string;
  score: number;
  earnedAt: string;
}

export interface GamificationArcadeStats {
  bossRoundsWon: number;
  mistakesConquered: number;
  blitzBestScore: number;
  blitzBestCombo: number;
  matchBestSeconds: number | null;
  twoTruthsRoundsWon: number;
  feynmanCompleted: number;
  debugSolved: number;
  hotSeatStreak: number;
  totalRoundsPlayed: number;
}

export interface GamificationProfile {
  xp: number;
  level: number;
  rankTitle: string;
  nextLevelXp: number;
  currentLevelFloorXp: number;
  currentStreak: number;
  longestStreak: number;
  streakFreezes: number;
  lastActiveDay: string | null;
  dailyXp: number;
  dailyXpDate: string;
  weeklyXp: number;
  weeklyXpWeek: string;
  leagueOptIn: boolean;
  badges: GamificationBadge[];
  seals: VerifiableSeal[];
  awardedKeys: string[];
  arcadeStats: GamificationArcadeStats;
}

// ==================== PHASE 2 TYPES ====================

export interface TwoTruthsRound {
  id: string;
  prompt: string;
  statements: string[];
  trapIndex: number;
  explanation: string;
}

export interface TwoTruthsActivity {
  subject: string;
  topic: string;
  rounds: TwoTruthsRound[];
}

export interface DebugDerivationStep {
  stepNumber: number;
  content: string;
}

export interface DebugDerivationActivity {
  title: string;
  problemStatement: string;
  domainType: string;
  steps: DebugDerivationStep[];
  faultyStepIndex: number;
  flawSummary: string;
  correctedStep: string;
}

export interface InterviewHotSeatPrompt {
  role: string;
  style: string;
  question: string;
  interviewerHint: string;
  idealPoints: string[];
  timeLimitSeconds: number;
}

export interface FeynmanEvaluation {
  clarityScore: number;
  accuracyScore: number;
  completenessScore: number;
  overallScore: number;
  feynmanSealEarned: boolean;
  juniorReaction: string;
  strengths: string[];
  missingNuances: string[];
  followUpQuestion: string;
}

export interface DebugFixEvaluation {
  stepMatched: boolean;
  fixAccuracyScore: number;
  overallScore: number;
  passed: boolean;
  feedback: string;
  canonicalFix: string;
}

export interface InterviewHotSeatEvaluation {
  clarityScore: number;
  impactScore: number;
  structureScore: number;
  overallScore: number;
  skillSealEarned: boolean;
  verdict: string;
  whatWorked: string[];
  gapsToFix: string[];
  upgradedSampleResponse: string;
}

// ==================== PHASE 3 TYPES ====================

export interface WeeklyLeagueEntry {
  uid: string;
  displayName: string;
  gradeBracket: string;
  weeklyXp: number;
  streak: number;
  level: number;
  tier: string;
  rank: number;
  zone: "promotion" | "safe";
  isCurrentUser: boolean;
}

export interface WeeklyLeagueBoardResponse {
  ok: boolean;
  weekKey: string;
  scope: "school" | "sponsor" | "grade";
  scopeLabel: string;
  hasSchool: boolean;
  hasSponsor: boolean;
  myStanding: WeeklyLeagueEntry | null;
  myTier: string;
  nextTierXp: number | null;
  leaderboard: WeeklyLeagueEntry[];
  totalParticipants: number;
}

export interface SchoolHonorRollEntry {
  uid: string;
  fullName: string;
  className: string;
  totalXp: number;
  weeklyXp: number;
  streak: number;
  masteredTopics: number;
  weaknessGainPoints: number;
  improvementScore: number;
  tier: string;
}

export interface SchoolHonorRollResponse {
  ok: boolean;
  weekKey: string;
  totalEvaluated: number;
  mostImproved: SchoolHonorRollEntry[];
  topXp: SchoolHonorRollEntry[];
}

export interface FamilyRewardGoal {
  id: string;
  parentUid: string;
  parentName: string;
  childUid: string;
  childName: string;
  rewardTitle: string;
  metric: "xp" | "streak" | "mistakes_conquered";
  targetValue: number;
  baselineValue: number;
  status: "active" | "achieved" | "claimed";
  createdAtIso: string;
}

export interface GroupCoopQuest {
  id: string;
  hubId: string;
  title: string;
  targetCount: number;
  currentCount: number;
  unitLabel: string;
  weekKey: string;
  createdByUid: string;
  createdByName: string;
  contributors: Record<string, { name: string; count: number }>;
  status: "active" | "completed";
}

const DAILY_XP_SOFT_CAP = 500;

const LEVEL_THRESHOLDS = [0, 100, 250, 450, 700, 1050, 1500, 2050, 2700, 3500, 4500];

const RANK_TITLES: Record<EducationLevel, string[]> = {
  Secondary: [
    "Exam Contender",
    "Concept Builder",
    "Syllabus Tactician",
    "Subject Pathfinder",
    "Mock Strategist",
    "High-Yield Scholar",
    "Distinction Tier",
    "Senior Fellow",
    "Top Percentile",
    "Apex Candidate",
    "National Merit Tier",
  ],
  Undergraduate: [
    "Foundation Tier",
    "Core Analyst",
    "Module Practitioner",
    "Coursework Fellow",
    "Dean's List Track",
    "Research Associate",
    "Senior Scholar",
    "Honours Candidate",
    "First-Class Tier",
    "Principal Fellow",
    "Distinguished Laureate",
  ],
  Graduate: [
    "Associate Researcher",
    "Domain Specialist",
    "Methodology Fellow",
    "Senior Analyst",
    "Lead Investigator",
    "Principal Scholar",
    "Subject Authority",
    "Mastery Fellow",
    "Executive Strategist",
    "Distinguished Chair",
    "Eminent Fellow",
  ],
};

function getTodayDayKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function getIsoWeekKey(date = new Date()): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

function daysBetween(dayA: string, dayB: string): number {
  const a = Date.parse(`${dayA}T00:00:00Z`);
  const b = Date.parse(`${dayB}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 999;
  return Math.round((b - a) / 86_400_000);
}

export function computeLevelFromXp(
  xp: number,
  educationLevel: EducationLevel = "Secondary"
): {
  level: number;
  rankTitle: string;
  currentLevelFloorXp: number;
  nextLevelXp: number;
} {
  let idx = 0;
  for (let i = 0; i < LEVEL_THRESHOLDS.length; i++) {
    if (xp >= LEVEL_THRESHOLDS[i]) idx = i;
  }
  const level = idx + 1;
  const titles = RANK_TITLES[educationLevel] || RANK_TITLES.Secondary;
  const rankTitle = titles[Math.min(idx, titles.length - 1)];
  const currentLevelFloorXp = LEVEL_THRESHOLDS[idx];
  const nextLevelXp =
    idx + 1 < LEVEL_THRESHOLDS.length
      ? LEVEL_THRESHOLDS[idx + 1]
      : LEVEL_THRESHOLDS[LEVEL_THRESHOLDS.length - 1] + (idx - LEVEL_THRESHOLDS.length + 2) * 1000;

  return { level, rankTitle, currentLevelFloorXp, nextLevelXp };
}

function defaultProfile(educationLevel: EducationLevel = "Secondary"): GamificationProfile {
  const lvl = computeLevelFromXp(0, educationLevel);
  return {
    xp: 0,
    level: lvl.level,
    rankTitle: lvl.rankTitle,
    currentLevelFloorXp: lvl.currentLevelFloorXp,
    nextLevelXp: lvl.nextLevelXp,
    currentStreak: 0,
    longestStreak: 0,
    streakFreezes: 1,
    lastActiveDay: null,
    dailyXp: 0,
    dailyXpDate: getTodayDayKey(),
    weeklyXp: 0,
    weeklyXpWeek: getIsoWeekKey(),
    leagueOptIn: true,
    badges: [],
    seals: [],
    awardedKeys: [],
    arcadeStats: {
      bossRoundsWon: 0,
      mistakesConquered: 0,
      blitzBestScore: 0,
      blitzBestCombo: 0,
      matchBestSeconds: null,
      twoTruthsRoundsWon: 0,
      feynmanCompleted: 0,
      debugSolved: 0,
      hotSeatStreak: 0,
      totalRoundsPlayed: 0,
    },
  };
}

function normalizeProfile(
  raw: Record<string, unknown> | undefined,
  educationLevel: EducationLevel = "Secondary"
): GamificationProfile {
  if (!raw) return defaultProfile(educationLevel);
  const xp = Math.max(0, Number(raw.xp || 0));
  const lvl = computeLevelFromXp(xp, educationLevel);
  const today = getTodayDayKey();
  const thisWeek = getIsoWeekKey();
  const dailyXpDate = typeof raw.dailyXpDate === "string" ? raw.dailyXpDate : today;
  const dailyXp = dailyXpDate === today ? Math.max(0, Number(raw.dailyXp || 0)) : 0;
  const weeklyXpWeek = typeof raw.weeklyXpWeek === "string" ? raw.weeklyXpWeek : thisWeek;
  const weeklyXp = weeklyXpWeek === thisWeek ? Math.max(0, Number(raw.weeklyXp || 0)) : 0;
  const rawStats = (raw.arcadeStats as Record<string, unknown> | undefined) || {};

  return {
    xp,
    level: lvl.level,
    rankTitle: lvl.rankTitle,
    currentLevelFloorXp: lvl.currentLevelFloorXp,
    nextLevelXp: lvl.nextLevelXp,
    currentStreak: Math.max(0, Number(raw.currentStreak || 0)),
    longestStreak: Math.max(0, Number(raw.longestStreak || 0)),
    streakFreezes: Math.max(0, Number(raw.streakFreezes ?? 1)),
    lastActiveDay: typeof raw.lastActiveDay === "string" ? raw.lastActiveDay : null,
    dailyXp,
    dailyXpDate: today,
    weeklyXp,
    weeklyXpWeek: thisWeek,
    leagueOptIn: raw.leagueOptIn !== false,
    badges: Array.isArray(raw.badges) ? (raw.badges as GamificationBadge[]) : [],
    seals: Array.isArray(raw.seals) ? (raw.seals as VerifiableSeal[]) : [],
    awardedKeys: Array.isArray(raw.awardedKeys)
      ? (raw.awardedKeys as string[]).slice(-80)
      : [],
    arcadeStats: {
      bossRoundsWon: Math.max(0, Number(rawStats.bossRoundsWon || 0)),
      mistakesConquered: Math.max(0, Number(rawStats.mistakesConquered || 0)),
      blitzBestScore: Math.max(0, Number(rawStats.blitzBestScore || 0)),
      blitzBestCombo: Math.max(0, Number(rawStats.blitzBestCombo || 0)),
      matchBestSeconds:
        typeof rawStats.matchBestSeconds === "number" ? rawStats.matchBestSeconds : null,
      twoTruthsRoundsWon: Math.max(0, Number(rawStats.twoTruthsRoundsWon || 0)),
      feynmanCompleted: Math.max(0, Number(rawStats.feynmanCompleted || 0)),
      debugSolved: Math.max(0, Number(rawStats.debugSolved || 0)),
      hotSeatStreak: Math.max(0, Number(rawStats.hotSeatStreak || 0)),
      totalRoundsPlayed: Math.max(0, Number(rawStats.totalRoundsPlayed || 0)),
    },
  };
}

export async function fetchGamificationProfile(
  uid: string,
  educationLevel: EducationLevel = "Secondary"
): Promise<GamificationProfile> {
  if (!uid) return defaultProfile(educationLevel);
  try {
    const db = getFirebaseDb();
    const snap = await getDoc(doc(db, "users", uid, "gamification", "profile"));
    return normalizeProfile(snap.exists() ? snap.data() : undefined, educationLevel);
  } catch {
    return defaultProfile(educationLevel);
  }
}

export async function setLeagueOptIn(uid: string, optedIn: boolean): Promise<void> {
  if (!uid) return;
  const db = getFirebaseDb();
  const weekKey = getIsoWeekKey();
  await Promise.all([
    setDoc(
      doc(db, "users", uid, "gamification", "profile"),
      { leagueOptIn: optedIn, updatedAt: serverTimestamp() },
      { merge: true }
    ),
    setDoc(
      doc(db, "weekly_leagues", weekKey, "entries", uid),
      { optedIn, updatedAt: serverTimestamp() },
      { merge: true }
    ).catch(() => undefined),
  ]);
}

function evaluateMilestoneBadges(
  profile: GamificationProfile,
  source: XpEventSource
): GamificationBadge[] {
  const existing = new Set(profile.badges.map((b) => b.id));
  const next = [...profile.badges];
  const nowIso = new Date().toISOString();

  const maybeAdd = (id: string, label: string, description: string, condition: boolean) => {
    if (condition && !existing.has(id)) {
      existing.add(id);
      next.push({ id, label, description, earnedAt: nowIso });
    }
  };

  maybeAdd("first_xp", "First Spark", "Earned your first Mastery XP", profile.xp >= 10);
  maybeAdd("streak_3", "3-Day Momentum", "Maintained a 3-day study streak", profile.currentStreak >= 3);
  maybeAdd("streak_7", "7-Day Iron Streak", "Studied 7 days in a row", profile.currentStreak >= 7);
  maybeAdd(
    "boss_slayer",
    "Mistake Conqueror",
    "Conquered a weakness from your Mistake Vault",
    profile.arcadeStats.mistakesConquered >= 1 || source === "mistake_conquered"
  );
  maybeAdd(
    "trap_hunter",
    "Exam Trap Hunter",
    "Spotted exam traps in 2 Truths & 1 Lie",
    profile.arcadeStats.twoTruthsRoundsWon >= 1 || source === "arcade_two_truths"
  );
  maybeAdd(
    "feynman_teacher",
    "Feynman Explainer",
    "Taught a concept clearly in Feynman Mode",
    profile.arcadeStats.feynmanCompleted >= 1 || source === "arcade_feynman"
  );
  maybeAdd(
    "derivation_debugger",
    "Precision Debugger",
    "Caught a logical flaw in Debug the Derivation",
    profile.arcadeStats.debugSolved >= 1 || source === "arcade_debug"
  );
  maybeAdd(
    "arcade_regular",
    "Arcade Tactician",
    "Completed 5 rounds in the Study Arcade",
    profile.arcadeStats.totalRoundsPlayed >= 5
  );
  maybeAdd("xp_500", "500 XP Milestone", "Accumulated 500 Mastery XP", profile.xp >= 500);
  maybeAdd("xp_1500", "1,500 XP Milestone", "Accumulated 1,500 Mastery XP", profile.xp >= 1500);

  return next;
}

export async function awardMasteryXp(params: {
  uid: string;
  amount: number;
  source: XpEventSource;
  idempotencyKey?: string;
  educationLevel?: EducationLevel;
  arcadeStatPatch?: Partial<GamificationArcadeStats>;
  newSeal?: Omit<VerifiableSeal, "id" | "earnedAt"> | null;
}): Promise<{
  awarded: number;
  profile: GamificationProfile;
  leveledUp: boolean;
  newBadges: GamificationBadge[];
}> {
  const {
    uid,
    amount,
    source,
    idempotencyKey,
    educationLevel = "Secondary",
    arcadeStatPatch,
    newSeal,
  } = params;
  if (!uid || amount <= 0) {
    const profile = await fetchGamificationProfile(uid, educationLevel);
    return { awarded: 0, profile, leveledUp: false, newBadges: [] };
  }

  const db = getFirebaseDb();
  const ref = doc(db, "users", uid, "gamification", "profile");
  const [snap, userSnap] = await Promise.all([
    getDoc(ref).catch(() => null),
    getDoc(doc(db, "users", uid)).catch(() => null),
  ]);
  const userData = userSnap && userSnap.exists() ? userSnap.data() || {} : {};
  const resolvedEdu = (userData.educationLevel as EducationLevel) || educationLevel;
  const current = normalizeProfile(snap && snap.exists() ? snap.data() : undefined, resolvedEdu);

  if (idempotencyKey && current.awardedKeys.includes(idempotencyKey)) {
    return { awarded: 0, profile: current, leveledUp: false, newBadges: [] };
  }

  const remainingDaily = Math.max(0, DAILY_XP_SOFT_CAP - current.dailyXp);
  const actualAward = Math.min(amount, remainingDaily);

  const today = getTodayDayKey();
  const thisWeek = getIsoWeekKey();
  let nextStreak = current.currentStreak;
  let nextFreezes = current.streakFreezes;

  if (!current.lastActiveDay) {
    nextStreak = 1;
  } else if (current.lastActiveDay !== today) {
    const gap = daysBetween(current.lastActiveDay, today);
    if (gap === 1) {
      nextStreak = current.currentStreak + 1;
    } else if (gap === 2 && nextFreezes > 0) {
      nextFreezes -= 1;
      nextStreak = current.currentStreak + 1;
    } else if (gap > 1) {
      nextStreak = 1;
    }
    if (nextStreak > 0 && nextStreak % 7 === 0 && nextFreezes < 3) {
      nextFreezes += 1;
    }
  }

  const nextXp = current.xp + actualAward;
  const nextWeeklyXp = current.weeklyXp + actualAward;
  const lvl = computeLevelFromXp(nextXp, resolvedEdu);
  const leveledUp = lvl.level > current.level;

  const nextStats: GamificationArcadeStats = {
    bossRoundsWon: current.arcadeStats.bossRoundsWon + (arcadeStatPatch?.bossRoundsWon || 0),
    mistakesConquered:
      current.arcadeStats.mistakesConquered + (arcadeStatPatch?.mistakesConquered || 0),
    blitzBestScore: Math.max(
      current.arcadeStats.blitzBestScore,
      arcadeStatPatch?.blitzBestScore || 0
    ),
    blitzBestCombo: Math.max(
      current.arcadeStats.blitzBestCombo,
      arcadeStatPatch?.blitzBestCombo || 0
    ),
    matchBestSeconds:
      typeof arcadeStatPatch?.matchBestSeconds === "number"
        ? current.arcadeStats.matchBestSeconds === null
          ? arcadeStatPatch.matchBestSeconds
          : Math.min(current.arcadeStats.matchBestSeconds, arcadeStatPatch.matchBestSeconds)
        : current.arcadeStats.matchBestSeconds,
    twoTruthsRoundsWon:
      current.arcadeStats.twoTruthsRoundsWon + (arcadeStatPatch?.twoTruthsRoundsWon || 0),
    feynmanCompleted:
      current.arcadeStats.feynmanCompleted + (arcadeStatPatch?.feynmanCompleted || 0),
    debugSolved: current.arcadeStats.debugSolved + (arcadeStatPatch?.debugSolved || 0),
    hotSeatStreak: current.arcadeStats.hotSeatStreak + (arcadeStatPatch?.hotSeatStreak || 0),
    totalRoundsPlayed:
      current.arcadeStats.totalRoundsPlayed + (arcadeStatPatch?.totalRoundsPlayed || 0),
  };

  const nextSeals = [...current.seals];
  if (newSeal) {
    nextSeals.unshift({
      id: `seal_${Date.now()}`,
      ...newSeal,
      earnedAt: new Date().toISOString(),
    });
  }

  const nextKeys = idempotencyKey
    ? [...current.awardedKeys, idempotencyKey].slice(-80)
    : current.awardedKeys;

  const draftProfile: GamificationProfile = {
    ...current,
    xp: nextXp,
    level: lvl.level,
    rankTitle: lvl.rankTitle,
    currentLevelFloorXp: lvl.currentLevelFloorXp,
    nextLevelXp: lvl.nextLevelXp,
    currentStreak: nextStreak,
    longestStreak: Math.max(current.longestStreak, nextStreak),
    streakFreezes: nextFreezes,
    lastActiveDay: today,
    dailyXp: current.dailyXp + actualAward,
    dailyXpDate: today,
    weeklyXp: nextWeeklyXp,
    weeklyXpWeek: thisWeek,
    seals: nextSeals.slice(0, 30),
    awardedKeys: nextKeys,
    arcadeStats: nextStats,
  };

  const updatedBadges = evaluateMilestoneBadges(draftProfile, source);
  const prevBadgeIds = new Set(current.badges.map((b) => b.id));
  const newBadges = updatedBadges.filter((b) => !prevBadgeIds.has(b.id));
  draftProfile.badges = updatedBadges;

  await setDoc(
    ref,
    {
      xp: draftProfile.xp,
      level: draftProfile.level,
      rankTitle: draftProfile.rankTitle,
      currentStreak: draftProfile.currentStreak,
      longestStreak: draftProfile.longestStreak,
      streakFreezes: draftProfile.streakFreezes,
      lastActiveDay: draftProfile.lastActiveDay,
      dailyXp: draftProfile.dailyXp,
      dailyXpDate: draftProfile.dailyXpDate,
      weeklyXp: draftProfile.weeklyXp,
      weeklyXpWeek: draftProfile.weeklyXpWeek,
      leagueOptIn: draftProfile.leagueOptIn,
      badges: draftProfile.badges,
      seals: draftProfile.seals,
      awardedKeys: draftProfile.awardedKeys,
      arcadeStats: draftProfile.arcadeStats,
      lastXpSource: source,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  // Sync weekly league entry (grade-bracketed, school/sponsor tagged)
  const gradeBracket = String(
    userData.currentClass || userData.currentLevel || userData.educationLevel || "Secondary"
  ).trim();
  await setDoc(
    doc(db, "weekly_leagues", thisWeek, "entries", uid),
    {
      displayName: String(userData.fullName || userData.displayName || "Akeko Scholar"),
      gradeBracket,
      institutionId: String(userData.institutionId || ""),
      sponsorId: String(userData.sponsorId || userData.linkedSponsorId || ""),
      weeklyXp: draftProfile.weeklyXp,
      streak: draftProfile.currentStreak,
      level: draftProfile.level,
      optedIn: draftProfile.leagueOptIn,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  ).catch(() => undefined);

  // Mirror lightweight summary onto users/{uid}
  await updateDoc(doc(db, "users", uid), {
    gamificationXp: draftProfile.xp,
    gamificationLevel: draftProfile.level,
    gamificationStreak: draftProfile.currentStreak,
  }).catch(() => undefined);

  return {
    awarded: actualAward,
    profile: draftProfile,
    leveledUp,
    newBadges,
  };
}

export async function recordMistakeBossResult(params: {
  uid: string;
  itemId: string;
  isCorrect: boolean;
  educationLevel?: EducationLevel;
}): Promise<{ conquered: boolean; nextConsecutive: number; xpAwarded: number }> {
  const { uid, itemId, isCorrect, educationLevel = "Secondary" } = params;
  if (!uid || !itemId) {
    return { conquered: false, nextConsecutive: 0, xpAwarded: 0 };
  }

  const db = getFirebaseDb();
  const ref = doc(db, "users", uid, "mistake_vault", itemId);
  const snap = await getDoc(ref).catch(() => null);
  const prev = snap && snap.exists() ? snap.data() || {} : {};
  const prevConsecutive = Number(prev.consecutiveCorrect || 0);
  const nextConsecutive = isCorrect ? prevConsecutive + 1 : 0;
  const conquered = nextConsecutive >= 2;

  await setDoc(
    ref,
    {
      consecutiveCorrect: nextConsecutive,
      status: conquered ? "conquered" : "unresolved",
      lastPracticedAt: serverTimestamp(),
      ...(conquered ? { conqueredAt: serverTimestamp() } : {}),
    },
    { merge: true }
  );

  let xpAwarded = 0;
  if (conquered) {
    const res = await awardMasteryXp({
      uid,
      amount: 25,
      source: "mistake_conquered",
      idempotencyKey: `mistake_conquered_${itemId}_${Math.floor(Date.now() / 60000)}`,
      educationLevel,
      arcadeStatPatch: { mistakesConquered: 1 },
    }).catch(() => null);
    xpAwarded = res?.awarded || 0;
  }

  return { conquered, nextConsecutive, xpAwarded };
}

// ==================== PHASE 2 AI CLOUD CALLABLES ====================

export async function callGenerateTwoTruthsTrap(params: {
  subject: string;
  topic: string;
  level: string;
  examFocusNotes?: string;
  forceRefresh?: boolean;
}): Promise<{ cached: boolean; payload: TwoTruthsActivity }> {
  const fn = callCloudFunction<
    Record<string, unknown>,
    { ok: boolean; cached: boolean; payload: TwoTruthsActivity }
  >("generateGamifiedActivity");
  const res = await fn({ mode: "two_truths_trap", ...params });
  return { cached: Boolean(res.data?.cached), payload: res.data.payload };
}

export async function callGenerateDebugDerivation(params: {
  subject: string;
  topic: string;
  level: string;
  forceRefresh?: boolean;
}): Promise<{ cached: boolean; payload: DebugDerivationActivity }> {
  const fn = callCloudFunction<
    Record<string, unknown>,
    { ok: boolean; cached: boolean; payload: DebugDerivationActivity }
  >("generateGamifiedActivity");
  const res = await fn({ mode: "debug_derivation", ...params });
  return { cached: Boolean(res.data?.cached), payload: res.data.payload };
}

export async function callGenerateInterviewHotSeat(params: {
  targetRole: string;
  level: string;
  questionStyle: "behavioral_star" | "technical";
}): Promise<InterviewHotSeatPrompt> {
  const fn = callCloudFunction<
    Record<string, unknown>,
    { ok: boolean; payload: InterviewHotSeatPrompt }
  >("generateGamifiedActivity");
  const res = await fn({ mode: "interview_hot_seat", ...params });
  return res.data.payload;
}

export async function callEvaluateFeynmanTeach(params: {
  subject: string;
  topic: string;
  studentExplanation: string;
  level: string;
}): Promise<FeynmanEvaluation> {
  const fn = callCloudFunction<
    Record<string, unknown>,
    { ok: boolean; evaluation: FeynmanEvaluation }
  >("evaluateGamifiedResponse");
  const res = await fn({ mode: "feynman_teach", ...params });
  return res.data.evaluation;
}

export async function callEvaluateDebugFix(params: {
  title: string;
  steps: DebugDerivationStep[];
  faultyStepIndex: number;
  selectedStepIndex: number;
  studentFix: string;
  flawSummary: string;
  correctedStep: string;
  level: string;
}): Promise<DebugFixEvaluation> {
  const fn = callCloudFunction<
    Record<string, unknown>,
    { ok: boolean; evaluation: DebugFixEvaluation }
  >("evaluateGamifiedResponse");
  const res = await fn({ mode: "debug_fix", ...params });
  return res.data.evaluation;
}

export async function callEvaluateInterviewHotSeat(params: {
  targetRole: string;
  question: string;
  studentAnswer: string;
  level: string;
}): Promise<InterviewHotSeatEvaluation> {
  const fn = callCloudFunction<
    Record<string, unknown>,
    { ok: boolean; evaluation: InterviewHotSeatEvaluation }
  >("evaluateGamifiedResponse");
  const res = await fn({ mode: "interview_hot_seat", ...params });
  return res.data.evaluation;
}

// ==================== PHASE 3: LEAGUES, FAMILY REWARDS, HONOR ROLL, CO-OP QUESTS ====================

export async function callGetWeeklyLeagueBoard(
  scope: "school" | "sponsor" | "grade"
): Promise<WeeklyLeagueBoardResponse> {
  const fn = callCloudFunction<{ scope: string }, WeeklyLeagueBoardResponse>("getWeeklyLeagueBoard");
  const res = await fn({ scope });
  return res.data;
}

export async function callGetSchoolHonorRoll(params: {
  institutionId: string;
  classId?: string;
}): Promise<SchoolHonorRollResponse> {
  const fn = callCloudFunction<
    { institutionId: string; classId?: string },
    SchoolHonorRollResponse
  >("getSchoolHonorRoll");
  const res = await fn(params);
  return res.data;
}

export async function fetchChildFamilyRewards(childUid: string): Promise<FamilyRewardGoal[]> {
  if (!childUid) return [];
  const db = getFirebaseDb();
  const snap = await getDocs(
    query(collection(db, "parent_reward_goals"), where("childUid", "==", childUid), limit(20))
  ).catch(() => null);
  if (!snap) return [];
  return snap.docs.map((d) => {
    const row = d.data() || {};
    return {
      id: d.id,
      parentUid: String(row.parentUid || ""),
      parentName: String(row.parentName || "Parent"),
      childUid: String(row.childUid || childUid),
      childName: String(row.childName || "Student"),
      rewardTitle: String(row.rewardTitle || ""),
      metric: (row.metric as FamilyRewardGoal["metric"]) || "xp",
      targetValue: Number(row.targetValue || 200),
      baselineValue: Number(row.baselineValue || 0),
      status: (row.status as FamilyRewardGoal["status"]) || "active",
      createdAtIso: String(row.createdAtIso || ""),
    };
  });
}

export async function fetchParentFamilyRewards(
  parentUid: string,
  childUid?: string
): Promise<FamilyRewardGoal[]> {
  if (!parentUid) return [];
  const db = getFirebaseDb();
  const snap = await getDocs(
    query(collection(db, "parent_reward_goals"), where("parentUid", "==", parentUid), limit(30))
  ).catch(() => null);
  if (!snap) return [];
  const list = snap.docs.map((d) => {
    const row = d.data() || {};
    return {
      id: d.id,
      parentUid: String(row.parentUid || parentUid),
      parentName: String(row.parentName || "Parent"),
      childUid: String(row.childUid || ""),
      childName: String(row.childName || "Student"),
      rewardTitle: String(row.rewardTitle || ""),
      metric: (row.metric as FamilyRewardGoal["metric"]) || "xp",
      targetValue: Number(row.targetValue || 200),
      baselineValue: Number(row.baselineValue || 0),
      status: (row.status as FamilyRewardGoal["status"]) || "active",
      createdAtIso: String(row.createdAtIso || ""),
    };
  });
  return childUid ? list.filter((g) => g.childUid === childUid) : list;
}

export async function createFamilyRewardGoal(params: {
  parentUid: string;
  parentName: string;
  childUid: string;
  childName: string;
  rewardTitle: string;
  metric: "xp" | "streak" | "mistakes_conquered";
  targetValue: number;
}): Promise<string> {
  const db = getFirebaseDb();
  const childProfile = await fetchGamificationProfile(params.childUid);
  const baselineValue =
    params.metric === "xp"
      ? childProfile.xp
      : params.metric === "mistakes_conquered"
        ? childProfile.arcadeStats.mistakesConquered
        : 0;

  const docRef = await addDoc(collection(db, "parent_reward_goals"), {
    parentUid: params.parentUid,
    parentName: params.parentName,
    childUid: params.childUid,
    childName: params.childName,
    rewardTitle: params.rewardTitle.trim(),
    metric: params.metric,
    targetValue: Math.max(1, params.targetValue),
    baselineValue,
    status: "active",
    createdAtIso: new Date().toISOString(),
    createdAt: serverTimestamp(),
  });
  return docRef.id;
}

export async function markFamilyRewardClaimed(goalId: string): Promise<void> {
  const db = getFirebaseDb();
  await updateDoc(doc(db, "parent_reward_goals", goalId), {
    status: "claimed",
    claimedAt: serverTimestamp(),
  });
}

export async function deleteFamilyRewardGoal(goalId: string): Promise<void> {
  const db = getFirebaseDb();
  await deleteDoc(doc(db, "parent_reward_goals", goalId));
}

export async function fetchGroupCoopQuests(hubId: string): Promise<GroupCoopQuest[]> {
  if (!hubId) return [];
  const db = getFirebaseDb();
  const snap = await getDocs(
    query(collection(db, "communityHubs", hubId, "coop_quests"), limit(12))
  ).catch(() => null);
  if (!snap) return [];
  return snap.docs.map((d) => {
    const row = d.data() || {};
    const targetCount = Math.max(1, Number(row.targetCount || 20));
    const currentCount = Math.max(0, Number(row.currentCount || 0));
    return {
      id: d.id,
      hubId,
      title: String(row.title || "Weekly Study Co-op Quest"),
      targetCount,
      currentCount,
      unitLabel: String(row.unitLabel || "topics mastered"),
      weekKey: String(row.weekKey || getIsoWeekKey()),
      createdByUid: String(row.createdByUid || ""),
      createdByName: String(row.createdByName || "Member"),
      contributors: (row.contributors as Record<string, { name: string; count: number }>) || {},
      status: currentCount >= targetCount ? "completed" : "active",
    };
  });
}

export async function createGroupCoopQuest(params: {
  hubId: string;
  title: string;
  targetCount: number;
  unitLabel: string;
  createdByUid: string;
  createdByName: string;
}): Promise<string> {
  const db = getFirebaseDb();
  const docRef = await addDoc(collection(db, "communityHubs", params.hubId, "coop_quests"), {
    title: params.title.trim(),
    targetCount: Math.max(3, params.targetCount),
    currentCount: 0,
    unitLabel: params.unitLabel.trim() || "topics mastered",
    weekKey: getIsoWeekKey(),
    createdByUid: params.createdByUid,
    createdByName: params.createdByName,
    contributors: {},
    status: "active",
    createdAt: serverTimestamp(),
  });
  return docRef.id;
}

export async function contributeToGroupCoopQuest(params: {
  hubId: string;
  questId: string;
  uid: string;
  displayName: string;
  amount?: number;
}): Promise<void> {
  const db = getFirebaseDb();
  const inc = Math.max(1, params.amount || 1);
  const questRef = doc(db, "communityHubs", params.hubId, "coop_quests", params.questId);
  await updateDoc(questRef, {
    currentCount: increment(inc),
    [`contributors.${params.uid}.name`]: params.displayName,
    [`contributors.${params.uid}.count`]: increment(inc),
    updatedAt: serverTimestamp(),
  });
  // Reward the student with +15 XP for contributing to their group co-op quest!
  awardMasteryXp({
    uid: params.uid,
    amount: 15,
    source: "adaptive_mission",
    idempotencyKey: `coop_${params.questId}_${getTodayDayKey()}`,
  }).catch(() => undefined);
}
