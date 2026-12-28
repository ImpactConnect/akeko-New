"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Award,
  Building2,
  CheckCircle2,
  Flame,
  Gift,
  GraduationCap,
  HeartHandshake,
  Loader2,
  Printer,
  Shield,
  Trophy,
  Users,
} from "lucide-react";
import {
  callGetWeeklyLeagueBoard,
  fetchChildFamilyRewards,
  setLeagueOptIn,
  type FamilyRewardGoal,
  type GamificationProfile,
  type VerifiableSeal,
  type WeeklyLeagueBoardResponse,
} from "@/services/gamification-web-service";

interface LeaguesAndRewardsPanelProps {
  uid: string;
  studentName: string;
  gamification: GamificationProfile | null;
  onOptInChanged: (optedIn: boolean) => void;
}

const TIER_COLORS: Record<string, string> = {
  Bronze: "bg-amber-700/15 text-amber-700 dark:text-amber-400",
  Silver: "bg-slate-400/20 text-slate-600 dark:text-slate-300",
  Gold: "bg-amber-500/20 text-amber-600 dark:text-amber-300",
  Emerald: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  "Akeko Scholar": "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300",
};

export function LeaguesAndRewardsPanel({
  uid,
  studentName,
  gamification,
  onOptInChanged,
}: LeaguesAndRewardsPanelProps) {
  const [scope, setScope] = useState<"grade" | "school" | "sponsor">("grade");
  const [loading, setLoading] = useState(true);
  const [board, setBoard] = useState<WeeklyLeagueBoardResponse | null>(null);
  const [familyRewards, setFamilyRewards] = useState<FamilyRewardGoal[]>([]);
  const [togglingOptIn, setTogglingOptIn] = useState(false);

  const loadBoard = useCallback(
    async (targetScope: "grade" | "school" | "sponsor") => {
      if (!uid) return;
      setLoading(true);
      try {
        const [leagueRes, rewardsRes] = await Promise.all([
          callGetWeeklyLeagueBoard(targetScope).catch(() => null),
          fetchChildFamilyRewards(uid).catch(() => [] as FamilyRewardGoal[]),
        ]);
        setBoard(leagueRes);
        setFamilyRewards(rewardsRes);
      } finally {
        setLoading(false);
      }
    },
    [uid]
  );

  useEffect(() => {
    void loadBoard(scope);
  }, [loadBoard, scope]);

  const handleToggleOptIn = async () => {
    if (!gamification) return;
    setTogglingOptIn(true);
    try {
      const next = !gamification.leagueOptIn;
      await setLeagueOptIn(uid, next);
      onOptInChanged(next);
      await loadBoard(scope);
    } finally {
      setTogglingOptIn(false);
    }
  };

  const escapeHtml = (value: unknown): string =>
    String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const printSealCertificate = (seal: VerifiableSeal) => {
    const win = window.open("", "_blank", "width=840,height=620");
    if (!win) return;
    win.opener = null;
    const dateLabel = new Date(seal.earnedAt).toLocaleDateString("en-NG", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
    win.document.write(`
      <html>
        <head>
          <title>Akeko+ Verifiable Mastery Seal</title>
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; padding: 48px; background: #f8fafc; color: #0f172a; }
            .card { max-width: 700px; margin: 0 auto; background: white; border: 3px solid #2563eb; border-radius: 20px; padding: 48px; text-align: center; }
            .badge { display: inline-block; background: #eff6ff; color: #1d4ed8; font-weight: 700; padding: 6px 16px; border-radius: 999px; font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; }
            h1 { font-size: 28px; margin: 20px 0 8px; }
            .name { font-size: 32px; font-weight: 800; color: #1e3a8a; margin: 16px 0; }
            .meta { color: #475569; font-size: 14px; margin-top: 12px; }
            .score { display: inline-block; margin-top: 20px; padding: 10px 24px; background: #ecfdf5; color: #047857; font-weight: 800; border-radius: 12px; font-size: 18px; }
            .footer { margin-top: 36px; font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 16px; }
          </style>
        </head>
        <body>
          <div class="card">
            <span class="badge">Akeko+ Verifiable Skill Seal</span>
            <h1>${escapeHtml(seal.title)}</h1>
            <p class="meta">Awarded to</p>
            <div class="name">${escapeHtml(studentName)}</div>
            <p class="meta">Domain / Subject: <strong>${escapeHtml(seal.subjectOrRole)}</strong></p>
            <div class="score">Verified Mastery Score: ${escapeHtml(seal.score)}%</div>
            <div class="footer">Issued ${escapeHtml(dateLabel)} · Seal ID: ${escapeHtml(seal.id)} · Akeko+ Adaptive Learning Platform</div>
          </div>
        </body>
      </html>
    `);
    win.document.close();
    window.setTimeout(() => {
      try {
        win.focus();
        win.print();
      } catch {
        // ignore print dialog interruption
      }
    }, 150);
  };

  const computeRewardProgress = (goal: FamilyRewardGoal) => {
    if (!gamification) return { current: 0, pct: 0, reached: false };
    const current =
      goal.metric === "xp"
        ? Math.max(0, gamification.xp - goal.baselineValue)
        : goal.metric === "streak"
          ? gamification.currentStreak
          : Math.max(0, gamification.arcadeStats.mistakesConquered - goal.baselineValue);
    const pct = Math.min(100, Math.round((current / Math.max(1, goal.targetValue)) * 100));
    return { current, pct, reached: current >= goal.targetValue || goal.status === "claimed" };
  };

  return (
    <div className="space-y-6">
      {/* Parent Family Rewards (if linked parent created any!) */}
      {familyRewards.length > 0 && (
        <section className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Gift className="h-5 w-5 text-amber-600 dark:text-amber-400" />
            <h2 className="text-base font-bold">Family Reward Milestones</h2>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {familyRewards.map((goal) => {
              const prog = computeRewardProgress(goal);
              const unit =
                goal.metric === "xp"
                  ? "XP earned"
                  : goal.metric === "streak"
                    ? "day streak"
                    : "mistakes conquered";
              return (
                <div key={goal.id} className="rounded-xl border bg-card p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold">{goal.rewardTitle}</p>
                      <p className="text-xs text-muted-foreground">
                        From {goal.parentName} · Target: {goal.targetValue} {unit}
                      </p>
                    </div>
                    {goal.status === "claimed" ? (
                      <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-600">
                        Claimed
                      </span>
                    ) : prog.reached ? (
                      <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                        Goal Reached!
                      </span>
                    ) : (
                      <span className="text-xs font-bold text-primary">{prog.pct}%</span>
                    )}
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-amber-500 transition-all"
                      style={{ width: `${prog.pct}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Progress: {prog.current} / {goal.targetValue} {unit}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Weekly League Leaderboard */}
      <section className="rounded-2xl border bg-card p-6 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Trophy className="h-5 w-5 text-amber-500" />
              <h2 className="text-lg font-bold">Weekly Academic Leagues</h2>
              {board && (
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                    TIER_COLORS[board.myTier] || TIER_COLORS.Bronze
                  }`}
                >
                  {board.myTier} Tier
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Safe, grade-bracketed weekly XP ladders ({board?.weekKey || "This Week"}). Compete
              only with peers at your level, class, or cohort.
            </p>
          </div>

          <button
            type="button"
            disabled={togglingOptIn}
            onClick={() => void handleToggleOptIn()}
            className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold hover:bg-muted"
          >
            <Shield className="h-3.5 w-3.5 text-primary" />
            {gamification?.leagueOptIn ? "Opted In (Public Rank)" : "Opted Out (Private)"}
          </button>
        </div>

        {/* Scope selector */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setScope("grade")}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
              scope === "grade" ? "border-primary bg-primary/10 text-primary" : "bg-background hover:bg-muted"
            }`}
          >
            <GraduationCap className="h-3.5 w-3.5" />
            Grade Bracket
          </button>
          {board?.hasSchool && (
            <button
              type="button"
              onClick={() => setScope("school")}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                scope === "school" ? "border-primary bg-primary/10 text-primary" : "bg-background hover:bg-muted"
              }`}
            >
              <Building2 className="h-3.5 w-3.5" />
              My School
            </button>
          )}
          {board?.hasSponsor && (
            <button
              type="button"
              onClick={() => setScope("sponsor")}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                scope === "sponsor" ? "border-primary bg-primary/10 text-primary" : "bg-background hover:bg-muted"
              }`}
            >
              <HeartHandshake className="h-3.5 w-3.5" />
              My Sponsor Cohort
            </button>
          )}
        </div>

        {loading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        ) : !board || board.leaderboard.length === 0 ? (
          <div className="rounded-xl border border-dashed p-8 text-center space-y-2">
            <Users className="mx-auto h-8 w-8 text-muted-foreground" />
            <p className="text-sm font-semibold">Be the first on this week&apos;s {board?.scopeLabel || "League"} board!</p>
            <p className="text-xs text-muted-foreground">
              Complete a syllabus step, CBT drill, or Study Arcade round to log your weekly XP.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {board.leaderboard.map((entry) => (
              <div
                key={entry.uid}
                className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 ${
                  entry.isCurrentUser ? "border-primary bg-primary/5" : "bg-background"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      entry.rank <= 3
                        ? "bg-amber-500/20 text-amber-600 dark:text-amber-300"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    #{entry.rank}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">
                      {entry.displayName} {entry.isCurrentUser ? "(You)" : ""}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {entry.gradeBracket} · Lvl {entry.level} · {entry.tier}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                    <Flame className="h-3.5 w-3.5 text-orange-500" />
                    {entry.streak}d
                  </span>
                  <span className="rounded-lg bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary">
                    {entry.weeklyXp} XP
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Verifiable Mastery Seals Shelf */}
      <section className="rounded-2xl border bg-card p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5 text-emerald-500" />
            <h2 className="text-base font-bold">Verifiable Mastery Seals</h2>
          </div>
          <span className="text-xs text-muted-foreground">
            {gamification?.seals.length || 0} earned
          </span>
        </div>

        {!gamification || gamification.seals.length === 0 ? (
          <p className="rounded-xl border border-dashed p-6 text-center text-xs text-muted-foreground">
            Score ≥ 80% in Feynman Teach-the-AI or ≥ 85% in the 5-Min Interview Hot-Seat to unlock
            printable, verifiable Akeko+ Mastery Seals.
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {gamification.seals.map((seal) => (
              <div
                key={seal.id}
                className="flex items-center justify-between gap-3 rounded-xl border bg-background p-4"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                    <p className="truncate text-sm font-bold">{seal.title}</p>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {seal.subjectOrRole} · Score: <strong>{seal.score}%</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => printSealCertificate(seal)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold hover:bg-muted"
                >
                  <Printer className="h-3.5 w-3.5" /> Certificate
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
