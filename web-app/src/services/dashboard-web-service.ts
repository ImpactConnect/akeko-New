"use client";

import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  Timestamp,
  where,
} from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase/client";
import type { OpportunityItem } from "@/types/models";

export interface DashboardFocusTask {
  id: string;
  title: string;
  goalTitle: string;
  scheduledTime?: string;
  status: string;
  dueLabel: string;
}

export interface DashboardRecentExam {
  id: string;
  examType: string;
  subject: string;
  status: string;
  progressPercent: number;
  score?: number;
  total?: number;
}

export interface HeatmapDay {
  dateKey: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface DashboardLiveSnapshot {
  focusTasks: DashboardFocusTask[];
  activeGoalsCount: number;
  recentExams: DashboardRecentExam[];
  heatmapDays: HeatmapDay[];
  currentStreak: number;
  totalActivityPoints: number;
}

function toDayKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export async function fetchDashboardLiveSnapshot(
  uid: string
): Promise<DashboardLiveSnapshot> {
  const db = getFirebaseDb();
  const now = new Date();
  const daysCount = 98; // 14 weeks
  const startDate = new Date(now);
  startDate.setDate(now.getDate() - (daysCount - 1));
  startDate.setHours(0, 0, 0, 0);
  const startTs = Timestamp.fromDate(startDate);

  const [goalsRes, tasksRes, examsRes] = await Promise.allSettled([
    getDocs(
      query(
        collection(db, "studyGoals"),
        where("userId", "==", uid),
        where("status", "==", "active"),
        limit(5)
      )
    ),
    getDocs(
      query(
        collection(db, "study_tasks"),
        where("userId", "==", uid),
        where("status", "==", "completed"),
        where("completedAt", ">=", startTs)
      )
    ),
    getDocs(
      query(
        collection(db, "exam_prep", "sessions", "items"),
        where("user_id", "==", uid),
        orderBy("last_updated", "desc"),
        limit(30)
      )
    ),
  ]);

  // 1. Focus Tasks from active studyGoals/{goalId}/tasks
  const focusTasks: DashboardFocusTask[] = [];
  let activeGoalsCount = 0;

  if (goalsRes.status === "fulfilled") {
    activeGoalsCount = goalsRes.value.docs.length;
    await Promise.all(
      goalsRes.value.docs.slice(0, 4).map(async (goalDoc) => {
        const gData = goalDoc.data();
        const goalTitle = String(gData.title || gData.examType || "Study Goal");
        try {
          const tSnap = await getDocs(
            query(
              collection(db, "studyGoals", goalDoc.id, "tasks"),
              orderBy("date", "asc"),
              limit(4)
            )
          );
          if (!tSnap.empty) {
            tSnap.docs.forEach((td) => {
              const t = td.data();
              const dt = t.date?.toDate ? t.date.toDate() : null;
              focusTasks.push({
                id: `${goalDoc.id}_${td.id}`,
                title: String(t.title || t.topic || "Study Task"),
                goalTitle,
                scheduledTime: t.scheduledTime ? String(t.scheduledTime) : undefined,
                status: String(t.status || "pending"),
                dueLabel: dt
                  ? new Intl.DateTimeFormat("en-NG", { month: "short", day: "numeric" }).format(dt)
                  : "Scheduled",
              });
            });
          } else {
            // Represent the active goal itself if no subcollection tasks exist yet
            const deadlineDt = gData.deadline?.toDate ? gData.deadline.toDate() : null;
            focusTasks.push({
              id: goalDoc.id,
              title: goalTitle,
              goalTitle: String(gData.examType || "Study Goal"),
              status: "pending",
              dueLabel: deadlineDt
                ? `Due ${new Intl.DateTimeFormat("en-NG", {
                    month: "short",
                    day: "numeric",
                  }).format(deadlineDt)}`
                : "Active goal",
            });
          }
        } catch {
          focusTasks.push({
            id: goalDoc.id,
            title: goalTitle,
            goalTitle: String(gData.examType || "Study Goal"),
            status: "pending",
            dueLabel: "Active goal",
          });
        }
      })
    );
  }

  // 2. Heatmap counts from completed study_tasks (+1) & completed exam_prep sessions (+2)
  const activityByDay = new Map<string, number>();

  if (tasksRes.status === "fulfilled") {
    tasksRes.value.docs.forEach((d) => {
      const completedAt = d.data()?.completedAt?.toDate ? d.data().completedAt.toDate() : null;
      if (completedAt) {
        const key = toDayKey(completedAt);
        activityByDay.set(key, (activityByDay.get(key) || 0) + 1);
      }
    });
  }

  const recentExams: DashboardRecentExam[] = [];
  if (examsRes.status === "fulfilled") {
    examsRes.value.docs.forEach((d) => {
      const data = d.data();
      const status = String(data.status || "in_progress");
      const lastUpdated = data.last_updated?.toDate
        ? data.last_updated.toDate()
        : data.created_at?.toDate
          ? data.created_at.toDate()
          : null;

      if (status === "completed" && lastUpdated && lastUpdated >= startDate) {
        const key = toDayKey(lastUpdated);
        activityByDay.set(key, (activityByDay.get(key) || 0) + 2);
      }

      if (recentExams.length < 4) {
        recentExams.push({
          id: d.id,
          examType: String(data.exam_type || data.examType || data.mode || "Exam"),
          subject: String(data.subject || "General"),
          status,
          progressPercent:
            status === "completed"
              ? 100
              : typeof data.progress_percent === "number"
                ? Math.round(data.progress_percent)
                : 0,
          score: typeof data.score === "number" ? data.score : undefined,
          total: typeof data.total === "number" ? data.total : undefined,
        });
      }
    });
  }

  // Build 98-day grid & compute real streak
  const heatmapDays: HeatmapDay[] = [];
  let totalActivityPoints = 0;

  for (let i = 0; i < daysCount; i++) {
    const dt = new Date(startDate);
    dt.setDate(startDate.getDate() + i);
    const key = toDayKey(dt);
    const count = activityByDay.get(key) || 0;
    totalActivityPoints += count;
    const level: 0 | 1 | 2 | 3 | 4 =
      count >= 5 ? 4 : count >= 3 ? 3 : count === 2 ? 2 : count === 1 ? 1 : 0;
    heatmapDays.push({ dateKey: key, count, level });
  }

  // Streak: consecutive days with count > 0 counting backwards from today (or yesterday if today is 0)
  let currentStreak = 0;
  let cursor = heatmapDays.length - 1;
  if (heatmapDays[cursor]?.count === 0) {
    cursor -= 1;
  }
  while (cursor >= 0 && heatmapDays[cursor].count > 0) {
    currentStreak += 1;
    cursor -= 1;
  }

  return {
    focusTasks: focusTasks.slice(0, 5),
    activeGoalsCount,
    recentExams,
    heatmapDays,
    currentStreak,
    totalActivityPoints,
  };
}

export async function fetchClosingSoonOpportunities(
  maxItems = 4
): Promise<OpportunityItem[]> {
  const db = getFirebaseDb();
  const snap = await getDocs(query(collection(db, "opportunities"), limit(40)));
  const nowMs = Date.now();

  const items: Array<OpportunityItem & { _deadlineMs: number }> = [];
  snap.docs.forEach((d) => {
    const raw = d.data();
    const status = raw.status !== undefined && raw.status !== null ? String(raw.status) : "";
    if (status && status !== "active") return;

    let deadlineMs = Number.MAX_SAFE_INTEGER;
    let deadlineVal: string | { seconds: number } | null = null;
    if (raw.deadline?.toDate) {
      const dt = raw.deadline.toDate() as Date;
      deadlineMs = dt.getTime();
      deadlineVal = dt.toISOString();
    } else if (typeof raw.deadline === "string" && raw.deadline.trim()) {
      const parsed = Date.parse(raw.deadline);
      if (!Number.isNaN(parsed)) deadlineMs = parsed;
      deadlineVal = raw.deadline;
    }

    items.push({
      id: d.id,
      title: String(raw.title || "Untitled Opportunity"),
      description: String(raw.description || ""),
      organization: String(raw.organization || raw.institution || ""),
      country: String(raw.country || ""),
      location: String(raw.location || ""),
      fundType: String(raw.fundType || raw.fundingType || ""),
      fundingType: String(raw.fundType || raw.fundingType || ""),
      level: String(raw.level || raw.degreeLevel || ""),
      degreeLevel: String(raw.level || raw.degreeLevel || ""),
      deadline: deadlineVal,
      applicationLink: raw.applicationLink ? String(raw.applicationLink) : undefined,
      thumbnailUrl: raw.thumbnailUrl ? String(raw.thumbnailUrl) : undefined,
      _deadlineMs: deadlineMs,
    });
  });

  // Prioritize upcoming deadlines >= today (soonest closing first), then others
  items.sort((a, b) => {
    const aUpcoming = a._deadlineMs >= nowMs && a._deadlineMs !== Number.MAX_SAFE_INTEGER;
    const bUpcoming = b._deadlineMs >= nowMs && b._deadlineMs !== Number.MAX_SAFE_INTEGER;
    if (aUpcoming && !bUpcoming) return -1;
    if (!aUpcoming && bUpcoming) return 1;
    return a._deadlineMs - b._deadlineMs;
  });

  return items.slice(0, maxItems);
}
