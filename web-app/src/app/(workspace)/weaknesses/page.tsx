"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BookOpen,
  Bot,
  CheckCircle2,
  Clock,
  Compass,
  Flame,
  GraduationCap,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { useAuth } from "@/components/providers/app-providers";
import { LearningDnaModal } from "@/components/learning/learning-dna-modal";
import { WeaknessDiagnosisModal } from "@/components/weakness/weakness-diagnosis-modal";
import {
  buildAdaptiveDailyRoadmap,
  getLearningStyleMeta,
  STUDY_PACE_OPTIONS,
} from "@/services/adaptive-learning-service";
import { detectPrerequisiteBottleneck } from "@/services/prerequisite-graph";
import {
  fetchStudentStrengthsAndWeaknesses,
  type StudentWeaknessItem,
} from "@/services/exam-web-service";
import {
  fetchStudentSyllabuses,
  type StudentSyllabusInstance,
} from "@/services/syllabus-tutor-web-service";
import type { StudentLearningProfile } from "@/types/models";

function sourceBadgeLabel(source?: string): string {
  switch (source) {
    case "exam_prep_cbt":
      return "Exam CBT";
    case "syllabus_mastery_quiz":
      return "Syllabus Quiz";
    case "ai_tutor_inline_check":
      return "AI Tutor Check";
    case "theory_rubric":
      return "Theory Grading";
    default:
      return "Study Activity";
  }
}

function gapBadgeInfo(gapType?: string, isStrength?: boolean): { label: string; cls: string } {
  if (isStrength || gapType === "mastered") {
    return {
      label: "Verified Strength",
      cls: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    };
  }
  switch (gapType) {
    case "careless_pacing":
      return {
        label: "Careless / Pacing",
        cls: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
      };
    case "conceptual":
      return {
        label: "Conceptual Gap",
        cls: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
      };
    case "application":
      return {
        label: "Application Gap",
        cls: "border-brand/30 bg-brand/10 text-brand",
      };
    default:
      return {
        label: "Needs Review",
        cls: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
      };
  }
}

export default function WeaknessesAndStrengthsPage() {
  const { firebaseUser, profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [weaknesses, setWeaknesses] = useState<StudentWeaknessItem[]>([]);
  const [strengths, setStrengths] = useState<StudentWeaknessItem[]>([]);
  const [syllabuses, setSyllabuses] = useState<StudentSyllabusInstance[]>([]);
  const [activeTab, setActiveTab] = useState<"weaknesses" | "strengths" | "all">("weaknesses");
  const [subjectFilter, setSubjectFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [dnaModalOpen, setDnaModalOpen] = useState(false);
  const [diagnosingItem, setDiagnosingItem] = useState<StudentWeaknessItem | null>(null);
  const [localLearningProfile, setLocalLearningProfile] = useState<StudentLearningProfile | null>(
    null
  );

  const activeLearningProfile = localLearningProfile || profile?.learningProfile || null;
  const activeStyleMeta = getLearningStyleMeta(activeLearningProfile?.learningStyle);
  const activePaceMeta = STUDY_PACE_OPTIONS.find((p) => p.id === activeLearningProfile?.studyPace);

  const loadData = useCallback(
    async (isRefresh = false) => {
      if (!firebaseUser) {
        setLoading(false);
        return;
      }
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      try {
        const [sw, syls] = await Promise.all([
          fetchStudentStrengthsAndWeaknesses(firebaseUser.uid),
          fetchStudentSyllabuses(firebaseUser.uid).catch(() => [] as StudentSyllabusInstance[]),
        ]);
        setWeaknesses(sw.weaknesses || []);
        setStrengths(sw.strengths || []);
        setSyllabuses(syls || []);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [firebaseUser]
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const allItems = useMemo(() => [...weaknesses, ...strengths], [weaknesses, strengths]);

  const adaptiveMissions = useMemo(
    () =>
      buildAdaptiveDailyRoadmap({
        learningProfile: activeLearningProfile,
        weaknesses,
        strengths,
        syllabuses,
      }),
    [activeLearningProfile, weaknesses, strengths, syllabuses]
  );

  const subjectSummaries = useMemo(() => {
    const map = new Map<
      string,
      { subject: string; weakCount: number; strongCount: number; scoreSum: number; total: number }
    >();
    for (const item of allItems) {
      const subj = item.subject || "General";
      const cur = map.get(subj) || {
        subject: subj,
        weakCount: 0,
        strongCount: 0,
        scoreSum: 0,
        total: 0,
      };
      if (item.classification === "strength") cur.strongCount += 1;
      else cur.weakCount += 1;
      cur.scoreSum += item.scorePercent ?? (item.classification === "strength" ? 80 : 45);
      cur.total += 1;
      map.set(subj, cur);
    }
    return Array.from(map.values())
      .map((s) => ({
        ...s,
        avgPercent: s.total > 0 ? Math.round(s.scoreSum / s.total) : 0,
      }))
      .sort((a, b) => a.avgPercent - b.avgPercent);
  }, [allItems]);

  const avgAccuracy = useMemo(() => {
    if (allItems.length === 0) return null;
    const sum = allItems.reduce(
      (acc, i) => acc + (i.scorePercent ?? (i.classification === "strength" ? 80 : 45)),
      0
    );
    return Math.round(sum / allItems.length);
  }, [allItems]);

  const decayingCount = useMemo(
    () =>
      strengths.filter((s) => s.retentionStatus === "fading" || s.retentionStatus === "stale")
        .length,
    [strengths]
  );

  const visibleItems = useMemo(() => {
    const base =
      activeTab === "weaknesses"
        ? weaknesses
        : activeTab === "strengths"
          ? strengths
          : allItems;
    const q = searchQuery.trim().toLowerCase();
    return base.filter((item) => {
      if (subjectFilter !== "all" && item.subject !== subjectFilter) return false;
      if (q) {
        return (
          item.topic.toLowerCase().includes(q) ||
          item.subject.toLowerCase().includes(q) ||
          (item.gapType || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [activeTab, weaknesses, strengths, allItems, subjectFilter, searchQuery]);

  const buildTutorHref = (item: StudentWeaknessItem) => {
    const gapParam = item.gapType ? `&gapType=${encodeURIComponent(item.gapType)}` : "";
    if (item.syllabusId && item.topicId) {
      return `/tutor?mode=syllabus&syllabusId=${encodeURIComponent(item.syllabusId)}&topicId=${encodeURIComponent(item.topicId)}${gapParam}`;
    }
    return `/tutor?openSubject=${encodeURIComponent(item.subject)}&openTopic=${encodeURIComponent(item.topic)}${gapParam}`;
  };

  const buildDrillHref = (item: StudentWeaknessItem) =>
    `/exam-prep?drillSubject=${encodeURIComponent(item.subject)}&drillTopic=${encodeURIComponent(item.topic)}`;

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[28px] border border-[#DCE2EA] bg-[radial-gradient(ellipse_at_88%_12%,rgba(56,189,248,0.16),transparent_52%),radial-gradient(ellipse_at_12%_88%,rgba(99,91,255,0.10),transparent_52%),linear-gradient(135deg,#FFFFFF_0%,#F4F8FF_100%)] p-6 shadow-[0_22px_50px_-34px_rgba(17,24,39,0.2)] dark:border-slate-800 dark:bg-[radial-gradient(ellipse_at_88%_12%,rgba(56,163,241,0.14),transparent_52%),radial-gradient(ellipse_at_12%_88%,rgba(99,91,255,0.12),transparent_52%),linear-gradient(135deg,#111b29_0%,#0f1a2d_100%)]">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#EAF3FB] text-[#0966A6] dark:bg-sky-500/15 dark:text-[#58b4ff]">
            <Target className="h-6 w-6" />
          </div>
          <div>
            <h1 className="font-heading text-2xl font-bold tracking-tight text-[#111827] sm:text-3xl dark:text-white">
              Weakness, Strengths &amp; Adaptive Roadmap
            </h1>
            <p className="mt-0.5 text-xs text-[#586273] sm:text-sm dark:text-slate-300">
              Personalized study missions calibrated to your Learning DNA, live exam gaps, and retention curve.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setDnaModalOpen(true)}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-[#0966A6]/30 bg-[#EAF3FB] px-4 py-2 text-xs font-semibold text-[#0966A6] transition-colors hover:bg-[#0966A6] hover:text-white dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-[#58b4ff]"
          >
            <Compass className="h-3.5 w-3.5" />
            {activeStyleMeta ? `Style: ${activeStyleMeta.shortLabel}` : "Calibrate Learning DNA"}
          </button>
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void loadData(true)}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-[#DCE2EA] bg-white/95 px-4 py-2 text-xs font-semibold text-[#111827] transition-colors hover:border-[#0966A6] disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <Link
            href="/exam-prep"
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-[#0966A6] px-5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#075286]"
          >
            <GraduationCap className="h-3.5 w-3.5" /> Run Diagnostic / Drill
          </Link>
        </div>
      </div>

      {/* Adaptive Learning DNA & Today's Top 3 Adaptive Missions */}
      <div className="rounded-2xl border bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-brand" />
            <h2 className="font-heading text-base font-extrabold">
              Today&apos;s Adaptive Study Action Plan
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {activeStyleMeta ? (
              <span className="rounded-lg border border-brand/25 bg-brand/5 px-2.5 py-1 font-semibold text-brand">
                {activeStyleMeta.label} · {activePaceMeta ? `${activePaceMeta.minutes}m blocks` : "30m blocks"}
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setDnaModalOpen(true)}
                className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 font-semibold text-amber-700 hover:bg-amber-500/15 dark:text-amber-300"
              >
                Set your Learning Style so AI adapts every lesson →
              </button>
            )}
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          {adaptiveMissions.map((m, idx) => {
            const badgeTone =
              m.tone === "rose"
                ? "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                : m.tone === "amber"
                  ? "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                  : m.tone === "emerald"
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : "border-brand/30 bg-brand/10 text-brand";
            return (
              <div
                key={m.id}
                className="flex flex-col justify-between gap-3 rounded-xl border bg-background p-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${badgeTone}`}>
                      {idx + 1}. {m.priorityLabel}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-muted-foreground">
                      <Clock className="h-3 w-3" /> {m.estimatedMinutes}m
                    </span>
                  </div>
                  <h3 className="text-sm font-extrabold leading-snug">{m.title}</h3>
                  <p className="text-xs leading-relaxed text-muted-foreground">{m.reason}</p>
                </div>
                <Link
                  href={m.href}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-bold text-white hover:bg-brand-dark"
                >
                  {m.ctaLabel} <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            );
          })}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border bg-card p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted-foreground">Weaknesses to Fix</span>
            <AlertTriangle className="h-4 w-4 text-rose-500" />
          </div>
          <p className="mt-2 font-mono text-2xl font-extrabold text-rose-600 dark:text-rose-400">
            {weaknesses.length}
          </p>
        </div>
        <div className="rounded-2xl border bg-card p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted-foreground">Verified Strengths</span>
            <Award className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="mt-2 font-mono text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">
            {strengths.length}
          </p>
          {decayingCount > 0 && (
            <p className="mt-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
              {decayingCount} due for retention refresh
            </p>
          )}
        </div>
        <div className="rounded-2xl border bg-card p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted-foreground">Average Accuracy</span>
            <TrendingUp className="h-4 w-4 text-brand" />
          </div>
          <p className="mt-2 font-mono text-2xl font-extrabold">
            {avgAccuracy !== null ? `${avgAccuracy}%` : "—"}
          </p>
        </div>
        <div className="rounded-2xl border bg-card p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted-foreground">Subjects Tracked</span>
            <BookOpen className="h-4 w-4 text-brand" />
          </div>
          <p className="mt-2 font-mono text-2xl font-extrabold">{subjectSummaries.length}</p>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border bg-card py-20 text-xs font-semibold text-muted-foreground">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-brand" /> Loading your mastery diagnostics...
        </div>
      ) : allItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border bg-card px-6 py-16 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand/10 text-brand">
            <Target className="h-6 w-6" />
          </div>
          <h2 className="font-heading text-lg font-extrabold">No Mastery Data Yet</h2>
          <p className="mt-1 max-w-md text-xs text-muted-foreground">
            Complete a quick Exam Prep CBT practice, Syllabus Mastery Quiz, or AI Tutor lesson check
            to map your exact strong topics and weak spots automatically.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link
              href="/exam-prep"
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white hover:bg-brand-dark"
            >
              <GraduationCap className="h-4 w-4" /> Start Exam Prep CBT
            </Link>
            <Link
              href="/tutor"
              className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-4 py-2 text-xs font-bold hover:border-brand"
            >
              <Bot className="h-4 w-4 text-brand" /> Open AI Tutor
            </Link>
          </div>
        </div>
      ) : (
        <>
          {/* Subject Mastery Overview Strip */}
          {subjectSummaries.length > 0 && (
            <div className="rounded-2xl border bg-card p-4">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-xs font-extrabold uppercase tracking-wide text-muted-foreground">
                  Subject Mastery Overview
                </h2>
                {subjectFilter !== "all" && (
                  <button
                    type="button"
                    onClick={() => setSubjectFilter("all")}
                    className="text-xs font-bold text-brand hover:underline"
                  >
                    Show All Subjects
                  </button>
                )}
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {subjectSummaries.map((s) => {
                  const selected = subjectFilter === s.subject;
                  const barColor =
                    s.avgPercent >= 75
                      ? "bg-emerald-500"
                      : s.avgPercent >= 55
                        ? "bg-amber-500"
                        : "bg-rose-500";
                  return (
                    <button
                      key={s.subject}
                      type="button"
                      onClick={() => setSubjectFilter(selected ? "all" : s.subject)}
                      className={`rounded-xl border p-3 text-left transition ${
                        selected
                          ? "border-brand bg-brand/10 ring-1 ring-brand/40"
                          : "bg-background hover:border-brand/50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-bold">{s.subject}</span>
                        <span className="font-mono text-xs font-extrabold">{s.avgPercent}%</span>
                      </div>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className={`h-full rounded-full ${barColor}`}
                          style={{ width: `${Math.min(100, Math.max(4, s.avgPercent))}%` }}
                        />
                      </div>
                      <div className="mt-2 flex items-center gap-3 text-[11px] text-muted-foreground">
                        <span className="text-rose-600 dark:text-rose-400">
                          {s.weakCount} weak
                        </span>
                        <span className="text-emerald-600 dark:text-emerald-400">
                          {s.strongCount} strong
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Filter & Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-xl border bg-card p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => setActiveTab("weaknesses")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 transition ${
                  activeTab === "weaknesses"
                    ? "bg-rose-600 text-white"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Flame className="h-3.5 w-3.5" /> Weak Areas ({weaknesses.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("strengths")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 transition ${
                  activeTab === "strengths"
                    ? "bg-emerald-600 text-white"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Strong Areas ({strengths.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("all")}
                className={`rounded-lg px-3.5 py-1.5 transition ${
                  activeTab === "all"
                    ? "bg-brand text-white"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                All Topics ({allItems.length})
              </button>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search topic or subject..."
                className="w-full rounded-xl border bg-card py-2 pl-9 pr-3 text-xs focus:border-brand focus:outline-none"
              />
            </div>
          </div>

          {/* Topic List */}
          {visibleItems.length === 0 ? (
            <div className="rounded-2xl border bg-card py-12 text-center text-xs text-muted-foreground">
              No topics match the current filter.
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {visibleItems.map((item) => {
                const isStrength = item.classification === "strength";
                const pct = Math.round(item.scorePercent ?? (isStrength ? 80 : 45));
                const gapBadge = gapBadgeInfo(item.gapType, isStrength);
                const barColor =
                  pct >= 75 ? "bg-emerald-500" : pct >= 55 ? "bg-amber-500" : "bg-rose-500";
                const delta = item.trendDelta;

                return (
                  <div
                    key={item.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setDiagnosingItem(item)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setDiagnosingItem(item);
                      }
                    }}
                    className="group flex cursor-pointer flex-col justify-between gap-3 rounded-2xl border bg-card p-4 transition hover:border-brand/60 hover:shadow-sm"
                  >
                    <div>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <span className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                            {item.subject}
                          </span>
                          <h3 className="text-sm font-extrabold leading-snug group-hover:text-brand">
                            {item.topic}
                          </h3>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {typeof delta === "number" && delta !== 0 && (
                            <span
                              className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold ${
                                delta > 0
                                  ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                  : "bg-rose-500/10 text-rose-700 dark:text-rose-300"
                              }`}
                              title="Progress trend across recorded attempts"
                            >
                              {delta > 0 ? (
                                <TrendingUp className="h-3 w-3" />
                              ) : (
                                <TrendingDown className="h-3 w-3" />
                              )}
                              {delta > 0 ? `+${delta}%` : `${delta}%`}
                            </span>
                          )}
                          <span
                            className={`rounded-lg px-2 py-0.5 font-mono text-xs font-extrabold ${
                              isStrength
                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                            }`}
                          >
                            {pct}%
                          </span>
                        </div>
                      </div>

                      <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className={`h-full rounded-full ${barColor}`}
                          style={{ width: `${Math.min(100, Math.max(4, pct))}%` }}
                        />
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${gapBadge.cls}`}
                        >
                          {gapBadge.label}
                        </span>
                        <span className="rounded-md border bg-background px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                          {sourceBadgeLabel(item.source)}
                        </span>
                        {isStrength &&
                          (item.retentionStatus === "fading" ||
                            item.retentionStatus === "stale") && (
                            <span className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                              {item.retentionStatus === "stale"
                                ? `Stale (${item.daysSinceUpdated}d) · Refresh`
                                : `Fading (${item.daysSinceUpdated}d)`}
                            </span>
                          )}
                        {typeof item.totalQuestionsSeen === "number" &&
                          item.totalQuestionsSeen > 0 && (
                            <span className="font-mono text-[11px] text-muted-foreground">
                              {item.totalCorrect ?? 0}/{item.totalQuestionsSeen} correct
                            </span>
                          )}
                      </div>
                      {!isStrength &&
                        (() => {
                          const bottleneck = detectPrerequisiteBottleneck({
                            targetSubject: item.subject,
                            targetTopic: item.topic,
                            targetScorePercent: pct,
                            allItems: [...weaknesses, ...strengths],
                          });
                          if (!bottleneck) return null;
                          return (
                            <p className="mt-2 rounded-lg border border-indigo-500/25 bg-indigo-500/5 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                              Prerequisite Bottleneck: Repair &ldquo;{bottleneck.missingPrerequisite}&rdquo; first
                            </p>
                          );
                        })()}
                    </div>

                    <div
                      className="flex flex-wrap items-center gap-2 border-t pt-3"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => setDiagnosingItem(item)}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand px-3 py-2 text-xs font-bold text-white hover:bg-brand-dark"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        {isStrength ? "AI Mastery Plan" : "AI Diagnose & Roadmap"}
                      </button>
                      <Link
                        href={buildTutorHref(item)}
                        className="inline-flex items-center justify-center gap-1 rounded-xl border bg-background px-3 py-2 text-xs font-bold hover:border-brand"
                      >
                        <Bot className="h-3.5 w-3.5 text-brand" /> Tutor
                      </Link>
                      <Link
                        href={buildDrillHref(item)}
                        className="inline-flex items-center justify-center gap-1 rounded-xl border bg-background px-3 py-2 text-xs font-bold hover:border-brand"
                      >
                        {isStrength ? "Refresh" : "Drill"}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {dnaModalOpen && firebaseUser && (
        <LearningDnaModal
          uid={firebaseUser.uid}
          initialProfile={activeLearningProfile}
          initialLanguage={profile?.preferredLanguage}
          onClose={() => setDnaModalOpen(false)}
          onSaved={(saved) => setLocalLearningProfile(saved)}
        />
      )}

      {diagnosingItem && firebaseUser && (
        <WeaknessDiagnosisModal
          uid={firebaseUser.uid}
          profile={profile}
          item={diagnosingItem}
          onClose={() => setDiagnosingItem(null)}
        />
      )}
    </div>
  );
}
