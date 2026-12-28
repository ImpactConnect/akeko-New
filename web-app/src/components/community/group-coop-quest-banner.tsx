"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Flame, Loader2, Plus, Trophy, Users, X } from "lucide-react";
import {
  contributeToGroupCoopQuest,
  createGroupCoopQuest,
  fetchGroupCoopQuests,
  type GroupCoopQuest,
} from "@/services/gamification-web-service";

interface GroupCoopQuestBannerProps {
  hubId: string;
  uid: string;
  displayName: string;
  canCreate?: boolean;
}

export function GroupCoopQuestBanner({
  hubId,
  uid,
  displayName,
  canCreate = true,
}: GroupCoopQuestBannerProps) {
  const [loading, setLoading] = useState(true);
  const [quests, setQuests] = useState<GroupCoopQuest[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [contributingId, setContributingId] = useState<string | null>(null);

  // Modal fields (no pre-filled values)
  const [title, setTitle] = useState("");
  const [targetCount, setTargetCount] = useState("");
  const [unitLabel, setUnitLabel] = useState("");
  const [saving, setSaving] = useState(false);

  const loadQuests = useCallback(async () => {
    if (!hubId) return;
    setLoading(true);
    try {
      const list = await fetchGroupCoopQuests(hubId);
      setQuests(list);
    } finally {
      setLoading(false);
    }
  }, [hubId]);

  useEffect(() => {
    void loadQuests();
  }, [loadQuests]);

  const handleCreate = async () => {
    const cleanTitle = title.trim();
    const numericTarget = Number.parseInt(targetCount, 10);
    if (!cleanTitle || !numericTarget || numericTarget < 3) return;
    setSaving(true);
    try {
      await createGroupCoopQuest({
        hubId,
        title: cleanTitle,
        targetCount: numericTarget,
        unitLabel: unitLabel.trim() || "topics mastered",
        createdByUid: uid,
        createdByName: displayName,
      });
      setTitle("");
      setTargetCount("");
      setUnitLabel("");
      setModalOpen(false);
      await loadQuests();
    } finally {
      setSaving(false);
    }
  };

  const handleContribute = async (questId: string) => {
    setContributingId(questId);
    try {
      await contributeToGroupCoopQuest({
        hubId,
        questId,
        uid,
        displayName,
        amount: 1,
      });
      await loadQuests();
    } finally {
      setContributingId(null);
    }
  };

  if (loading) return null;

  const activeQuest = quests.find((q) => q.status === "active") || quests[0] || null;

  return (
    <div className="rounded-2xl border border-indigo-500/25 bg-indigo-500/5 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-indigo-500" />
          <span className="text-xs font-bold uppercase tracking-wide text-indigo-600 dark:text-indigo-400">
            Group Co-op Quest
          </span>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1 rounded-lg border bg-background px-2.5 py-1 text-xs font-semibold hover:bg-muted"
          >
            <Plus className="h-3.5 w-3.5" /> New Co-op Goal
          </button>
        )}
      </div>

      {!activeQuest ? (
        <p className="text-xs text-muted-foreground">
          Start a weekly cooperative study goal so everyone in this group can contribute together
          (e.g., Master 20 Physics topics this week).
        </p>
      ) : (
        (() => {
          const pct = Math.min(
            100,
            Math.round((activeQuest.currentCount / Math.max(1, activeQuest.targetCount)) * 100)
          );
          const contributorCount = Object.keys(activeQuest.contributors || {}).length;
          return (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-foreground">{activeQuest.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {activeQuest.currentCount} / {activeQuest.targetCount} {activeQuest.unitLabel} ·{" "}
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3 w-3" /> {contributorCount} contributor
                      {contributorCount === 1 ? "" : "s"}
                    </span>
                  </p>
                </div>
                {activeQuest.status === "completed" ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Quest Complete!
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={contributingId === activeQuest.id}
                    onClick={() => void handleContribute(activeQuest.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {contributingId === activeQuest.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Flame className="h-3.5 w-3.5" />
                    )}
                    Log +1 Progress (+15 XP)
                  </button>
                )}
              </div>

              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-indigo-500 transition-all"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })()
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border bg-card p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Start Weekly Co-op Quest</h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3">
              <label className="block space-y-1 text-xs">
                <span className="font-semibold">Quest Title</span>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Master 20 WAEC Physics topics together"
                  className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1 text-xs">
                  <span className="font-semibold">Target Count</span>
                  <input
                    type="number"
                    min={3}
                    value={targetCount}
                    onChange={(e) => setTargetCount(e.target.value)}
                    placeholder="e.g. 20"
                    className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="font-semibold">Unit Label</span>
                  <input
                    type="text"
                    value={unitLabel}
                    onChange={(e) => setUnitLabel(e.target.value)}
                    placeholder="e.g. topics mastered"
                    className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                  />
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-xl border px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleCreate()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Launch Co-op Quest
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
