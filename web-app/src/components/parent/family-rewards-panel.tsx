"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Gift, Loader2, Plus, Trash2, X } from "lucide-react";
import {
  createFamilyRewardGoal,
  deleteFamilyRewardGoal,
  fetchGamificationProfile,
  fetchParentFamilyRewards,
  markFamilyRewardClaimed,
  type FamilyRewardGoal,
  type GamificationProfile,
} from "@/services/gamification-web-service";

interface FamilyRewardsPanelProps {
  parentUid: string;
  parentName: string;
  childUid: string;
  childName: string;
}

export function FamilyRewardsPanel({
  parentUid,
  parentName,
  childUid,
  childName,
}: FamilyRewardsPanelProps) {
  const [loading, setLoading] = useState(true);
  const [goals, setGoals] = useState<FamilyRewardGoal[]>([]);
  const [childGamification, setChildGamification] = useState<GamificationProfile | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  // Modal form fields (never pre-filled!)
  const [rewardTitle, setRewardTitle] = useState("");
  const [metric, setMetric] = useState<"xp" | "streak" | "mistakes_conquered">("xp");
  const [targetValue, setTargetValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadRewards = useCallback(async () => {
    if (!parentUid || !childUid) return;
    setLoading(true);
    try {
      const [list, gProf] = await Promise.all([
        fetchParentFamilyRewards(parentUid, childUid),
        fetchGamificationProfile(childUid),
      ]);
      setGoals(list);
      setChildGamification(gProf);
    } finally {
      setLoading(false);
    }
  }, [parentUid, childUid]);

  useEffect(() => {
    void loadRewards();
  }, [loadRewards]);

  const handleCreate = async () => {
    const cleanTitle = rewardTitle.trim();
    const numericTarget = Number.parseInt(targetValue, 10);
    if (!cleanTitle) {
      setErrorMsg("Enter a reward description.");
      return;
    }
    if (!numericTarget || numericTarget < 1) {
      setErrorMsg("Enter a valid numeric target.");
      return;
    }
    setErrorMsg(null);
    setSaving(true);
    try {
      await createFamilyRewardGoal({
        parentUid,
        parentName,
        childUid,
        childName,
        rewardTitle: cleanTitle,
        metric,
        targetValue: numericTarget,
      });
      setRewardTitle("");
      setTargetValue("");
      setModalOpen(false);
      await loadRewards();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not create reward goal.");
    } finally {
      setSaving(false);
    }
  };

  const getProgress = (goal: FamilyRewardGoal) => {
    if (!childGamification) return { current: 0, pct: 0, reached: false };
    const current =
      goal.metric === "xp"
        ? Math.max(0, childGamification.xp - goal.baselineValue)
        : goal.metric === "streak"
          ? childGamification.currentStreak
          : Math.max(0, childGamification.arcadeStats.mistakesConquered - goal.baselineValue);
    const pct = Math.min(100, Math.round((current / Math.max(1, goal.targetValue)) * 100));
    return { current, pct, reached: current >= goal.targetValue };
  };

  return (
    <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Gift className="h-4 w-4 text-amber-500" />
          <h2 className="text-sm font-bold text-foreground">
            Family Reward Milestones ({childName})
          </h2>
        </div>
        <button
          type="button"
          onClick={() => {
            setErrorMsg(null);
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Family Reward
        </button>
      </div>

      {loading ? (
        <div className="h-16 animate-pulse rounded-xl bg-muted" />
      ) : goals.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-background p-6 text-center text-xs text-muted-foreground">
          Attach a motivating family reward to {childName}&apos;s XP, study streak, or conquered
          mistakes (e.g., 7-day streak → Weekend Treat).
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {goals.map((goal) => {
            const prog = getProgress(goal);
            const unit =
              goal.metric === "xp"
                ? "Mastery XP"
                : goal.metric === "streak"
                  ? "day streak"
                  : "mistakes conquered";
            return (
              <div
                key={goal.id}
                className="rounded-xl border border-border bg-background p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-foreground">{goal.rewardTitle}</p>
                    <p className="text-xs text-muted-foreground">
                      Goal: {goal.targetValue} {unit}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {goal.status === "claimed" ? (
                      <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-600">
                        Claimed
                      </span>
                    ) : prog.reached ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await markFamilyRewardClaimed(goal.id);
                          await loadRewards();
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white"
                      >
                        <CheckCircle2 className="h-3 w-3" /> Mark Claimed
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteFamilyRewardGoal(goal.id);
                        await loadRewards();
                      }}
                      title="Delete reward"
                      className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-amber-500 transition-all"
                    style={{ width: `${prog.pct}%` }}
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Progress: {prog.current} / {goal.targetValue} {unit} ({prog.pct}%)
                </p>
              </div>
            );
          })}
        </div>
      )}

      {/* Popup Modal for Creating Family Reward */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Gift className="h-5 w-5 text-amber-500" />
                <h3 className="text-base font-bold text-foreground">Create Family Reward</h3>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {errorMsg && (
              <p className="rounded-lg bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-600">
                {errorMsg}
              </p>
            )}

            <div className="space-y-3">
              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-foreground">Reward Promise</span>
                <input
                  type="text"
                  value={rewardTitle}
                  onChange={(e) => setRewardTitle(e.target.value)}
                  placeholder="e.g. Weekend Treat, Extra Data Bundle, Outing"
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-foreground">Milestone Metric</span>
                <select
                  value={metric}
                  onChange={(e) =>
                    setMetric(e.target.value as "xp" | "streak" | "mistakes_conquered")
                  }
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                >
                  <option value="xp">Mastery XP Earned</option>
                  <option value="streak">Consecutive Daily Study Streak (Days)</option>
                  <option value="mistakes_conquered">Mistake Vault Items Conquered</option>
                </select>
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-foreground">Target Number</span>
                <input
                  type="number"
                  min={1}
                  value={targetValue}
                  onChange={(e) => setTargetValue(e.target.value)}
                  placeholder={metric === "xp" ? "e.g. 300" : metric === "streak" ? "e.g. 7" : "e.g. 5"}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-xl border border-border px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleCreate()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save Family Reward
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
