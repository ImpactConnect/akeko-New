"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  BookMarked,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Flame,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Target,
  X,
} from "lucide-react";
import type { AkekoUser } from "@/types/models";
import type { StudentWeaknessItem } from "@/services/exam-web-service";
import {
  diagnoseWeaknessTopicCall,
  saveWeaknessRoadmapAsCurriculum,
  transferDiagnosisToGuidedTutor,
  type WeaknessDiagnosisReport,
} from "@/services/adaptive-learning-service";

interface WeaknessDiagnosisModalProps {
  uid: string;
  profile: AkekoUser | null;
  item: StudentWeaknessItem;
  onClose: () => void;
}

export function WeaknessDiagnosisModal({
  uid,
  profile,
  item,
  onClose,
}: WeaknessDiagnosisModalProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [diagnosis, setDiagnosis] = useState<WeaknessDiagnosisReport | null>(null);
  const [wasCached, setWasCached] = useState(false);
  const [expandedModuleIdx, setExpandedModuleIdx] = useState<number>(0);

  const [savingCurriculum, setSavingCurriculum] = useState(false);
  const [savedSyllabusId, setSavedSyllabusId] = useState<string | null>(null);
  const [transferringTutor, setTransferringTutor] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const runDiagnosis = async (forceRefresh = false) => {
    if (forceRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    setActionError(null);
    try {
      const res = await diagnoseWeaknessTopicCall({
        subject: item.subject,
        topic: item.topic,
        weaknessId: item.id,
        scorePercent: item.scorePercent,
        gapType: item.gapType,
        source: item.source,
        level: profile?.currentClass || profile?.currentLevel || profile?.educationLevel || "SS3",
        educationLevel: profile?.educationLevel || "Secondary",
        forceRefresh,
      });
      setDiagnosis(res.diagnosis);
      setWasCached(Boolean(res.cached));
      setExpandedModuleIdx(0);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not generate AI diagnosis for this topic. Please retry."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void runDiagnosis(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id, item.subject, item.topic]);

  const handleSaveAsCurriculum = async () => {
    if (!diagnosis || savingCurriculum) return;
    setSavingCurriculum(true);
    setActionError(null);
    try {
      const sylId = await saveWeaknessRoadmapAsCurriculum({
        uid,
        studentName: profile?.fullName || profile?.displayName || "Student",
        diagnosis,
      });
      setSavedSyllabusId(sylId);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Could not save roadmap as curriculum."
      );
    } finally {
      setSavingCurriculum(false);
    }
  };

  const handleTransferToTutor = async () => {
    if (!diagnosis || transferringTutor) return;
    setTransferringTutor(true);
    setActionError(null);
    try {
      if (savedSyllabusId) {
        onClose();
        router.push(
          `/tutor?mode=syllabus&syllabusId=${encodeURIComponent(savedSyllabusId)}&gapType=${encodeURIComponent(diagnosis.gapType || "conceptual")}`
        );
        return;
      }
      const sessionId = await transferDiagnosisToGuidedTutor({
        diagnosis,
        studentName: profile?.fullName || profile?.displayName || undefined,
        educationLevel: profile?.educationLevel || "Secondary",
        language: profile?.learningProfile?.preferredLanguage || profile?.preferredLanguage || "en",
      });
      onClose();
      router.push(
        `/tutor?sessionId=${encodeURIComponent(sessionId)}&gapType=${encodeURIComponent(diagnosis.gapType || "conceptual")}`
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Could not launch AI Tutor session."
      );
      setTransferringTutor(false);
    }
  };

  const pct = Math.round(item.scorePercent ?? 45);
  const totalRoadmapTopics =
    diagnosis?.masteryRoadmap.modules.reduce((acc, m) => acc + (m.topics?.length || 0), 0) || 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-3 border-b px-5 py-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400">
              <Target className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                  {item.subject}
                </span>
                <span className="rounded-md bg-rose-500/15 px-2 py-0.5 font-mono text-[11px] font-extrabold text-rose-700 dark:text-rose-300">
                  {pct}% Accuracy
                </span>
                {wasCached && (
                  <span className="rounded-md border bg-background px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                    Saved Diagnosis
                  </span>
                )}
              </div>
              <h2 className="mt-0.5 font-heading text-lg font-extrabold leading-snug">
                AI Diagnosis: {item.topic}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {!loading && (
              <button
                type="button"
                disabled={refreshing}
                onClick={() => void runDiagnosis(true)}
                className="inline-flex items-center gap-1 rounded-xl border bg-background px-2.5 py-1.5 text-xs font-bold hover:border-brand disabled:opacity-50"
                title="Re-run fresh AI diagnosis"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
                Re-Analyze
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

        {/* Modal Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand/10 text-brand">
                <Loader2 className="h-6 w-6 animate-spin" />
              </div>
              <p className="mt-3 text-sm font-extrabold">
                Diagnosing your area of confusion...
              </p>
              <p className="mt-1 max-w-md text-xs text-muted-foreground">
                Analyzing your mistake history, exam accuracy, and Learning DNA to pinpoint why
                marks were lost and build a custom mastery roadmap.
              </p>
            </div>
          ) : error ? (
            <div className="space-y-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-700 dark:text-rose-300">
              <p className="font-bold">{error}</p>
              <button
                type="button"
                onClick={() => void runDiagnosis(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 font-bold text-white hover:bg-rose-700"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Retry Diagnosis
              </button>
            </div>
          ) : diagnosis ? (
            <>
              {/* 1. Area of Confusion */}
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-4">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-rose-700 dark:text-rose-300">
                    <AlertTriangle className="h-3.5 w-3.5" /> Diagnosed Area of Confusion
                  </span>
                  {diagnosis.missedQuestionsCount > 0 && (
                    <span className="rounded-md bg-rose-500/15 px-2 py-0.5 text-[11px] font-bold text-rose-700 dark:text-rose-300">
                      Grounded in {diagnosis.missedQuestionsCount} missed question
                      {diagnosis.missedQuestionsCount === 1 ? "" : "s"}
                    </span>
                  )}
                </div>
                <p className="text-xs leading-relaxed text-foreground">
                  {diagnosis.areaOfConfusion}
                </p>
              </div>

              {/* 2. Why You Missed It */}
              {diagnosis.whyMissed.length > 0 && (
                <div className="rounded-xl border bg-background p-4">
                  <h3 className="mb-2 text-xs font-extrabold uppercase tracking-wide text-muted-foreground">
                    Why You Missed Questions Here
                  </h3>
                  <ul className="space-y-1.5 text-xs text-foreground">
                    {diagnosis.whyMissed.map((reason, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-rose-500/15 font-mono text-[10px] font-bold text-rose-700 dark:text-rose-300">
                          {idx + 1}
                        </span>
                        <span className="leading-relaxed">{reason}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* 3. Misconception vs. True Rule */}
              {diagnosis.misconceptionVsTruth.length > 0 && (
                <div className="rounded-xl border bg-background p-4">
                  <h3 className="mb-2.5 text-xs font-extrabold uppercase tracking-wide text-muted-foreground">
                    Misconception Reset
                  </h3>
                  <div className="space-y-2">
                    {diagnosis.misconceptionVsTruth.map((pair, idx) => (
                      <div
                        key={idx}
                        className="grid gap-2 rounded-lg border bg-card p-2.5 sm:grid-cols-2"
                      >
                        <div>
                          <span className="text-[10px] font-extrabold uppercase text-rose-600 dark:text-rose-400">
                            Common Confusion
                          </span>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {pair.misconception}
                          </p>
                        </div>
                        <div className="border-t pt-2 sm:border-l sm:border-t-0 sm:pl-3 sm:pt-0">
                          <span className="text-[10px] font-extrabold uppercase text-emerald-600 dark:text-emerald-400">
                            Exact Exam Rule
                          </span>
                          <p className="mt-0.5 text-xs font-medium text-foreground">
                            {pair.truth}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 4. Exam Trap Alert */}
              {diagnosis.examTrapAlert && (
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-900 dark:text-amber-200">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <div>
                    <span className="font-extrabold">Exam Trap Alert: </span>
                    <span>{diagnosis.examTrapAlert}</span>
                  </div>
                </div>
              )}

              {/* 5. Personalized Mastery Learning Roadmap */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="h-4 w-4 text-brand" />
                    <h3 className="text-xs font-extrabold uppercase tracking-wide text-foreground">
                      Mastery Learning Roadmap ({diagnosis.masteryRoadmap.modules.length} stages ·{" "}
                      {totalRoadmapTopics} topics)
                    </h3>
                  </div>
                  <span className="inline-flex items-center gap-1 font-mono text-xs text-muted-foreground">
                    <Clock className="h-3.5 w-3.5" /> ~{diagnosis.estimatedMasteryHours}h total
                  </span>
                </div>

                {diagnosis.masteryRoadmap.modules.map((mod, mIdx) => {
                  const open = expandedModuleIdx === mIdx;
                  return (
                    <div
                      key={`${mod.id}_${mIdx}`}
                      className="overflow-hidden rounded-xl border bg-background"
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedModuleIdx(open ? -1 : mIdx)}
                        className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-muted/40"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-brand/10 font-mono text-xs font-extrabold text-brand">
                            {mIdx + 1}
                          </span>
                          <span className="truncate text-xs font-extrabold">{mod.title}</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 text-xs text-muted-foreground">
                          <span>{mod.topics.length} topics</span>
                          {open ? (
                            <ChevronUp className="h-4 w-4" />
                          ) : (
                            <ChevronDown className="h-4 w-4" />
                          )}
                        </div>
                      </button>

                      {open && (
                        <div className="space-y-2 border-t p-3">
                          {mod.topics.map((top, tIdx) => (
                            <div
                              key={`${top.id}_${tIdx}`}
                              className="rounded-lg border bg-card p-3 space-y-1.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-bold">{top.title}</span>
                                <div className="flex items-center gap-1.5">
                                  {top.isHighYield && (
                                    <span className="inline-flex items-center gap-0.5 rounded bg-brand/10 px-1.5 py-0.5 text-[10px] font-bold text-brand">
                                      <Flame className="h-2.5 w-2.5" /> High-Yield
                                    </span>
                                  )}
                                  <span className="font-mono text-[11px] text-muted-foreground">
                                    {top.estimatedHours || 1}h
                                  </span>
                                </div>
                              </div>
                              {top.subtopics && top.subtopics.length > 0 && (
                                <div className="flex flex-wrap gap-1">
                                  {top.subtopics.map((sub, sIdx) => (
                                    <span
                                      key={sIdx}
                                      className="rounded border border-brand/25 bg-brand/5 px-1.5 py-0.5 text-[10.5px] font-semibold text-brand"
                                    >
                                      {sub}
                                    </span>
                                  ))}
                                </div>
                              )}
                              {top.objectives && top.objectives.length > 0 && (
                                <ul className="space-y-0.5 text-[11px] text-muted-foreground">
                                  {top.objectives.map((obj, oIdx) => (
                                    <li key={oIdx}>• {obj}</li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {savedSyllabusId && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    Saved to your personal Syllabuses &amp; Curricula!
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      router.push(
                        `/tutor?mode=syllabus&syllabusId=${encodeURIComponent(savedSyllabusId)}&gapType=${encodeURIComponent(diagnosis.gapType || "conceptual")}`
                      );
                    }}
                    className="inline-flex items-center gap-1 underline hover:opacity-80"
                  >
                    Open in Syllabus Tutor <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {actionError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {actionError}
                </div>
              )}
            </>
          ) : null}
        </div>

        {/* Action Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-muted/20 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border bg-background px-4 py-2 text-xs font-bold"
          >
            Close
          </button>

          {diagnosis && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={savingCurriculum || Boolean(savedSyllabusId)}
                onClick={() => void handleSaveAsCurriculum()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-brand/40 bg-background px-4 py-2 text-xs font-bold text-brand hover:bg-brand/10 disabled:opacity-60"
              >
                {savingCurriculum ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : savedSyllabusId ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <BookMarked className="h-3.5 w-3.5" />
                )}
                {savedSyllabusId ? "Saved as Curriculum" : "Save as Curriculum"}
              </button>

              <button
                type="button"
                disabled={transferringTutor}
                onClick={() => void handleTransferToTutor()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white hover:bg-brand-dark disabled:opacity-60"
              >
                {transferringTutor ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Bot className="h-3.5 w-3.5" />
                )}
                {transferringTutor
                  ? "Preparing AI Tutor..."
                  : savedSyllabusId
                    ? "Study Saved Curriculum"
                    : "Transfer to AI Tutor"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
