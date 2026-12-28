"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  BookMarked,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Compass,
  FileUp,
  Library,
  Loader2,
  Plus,
  RefreshCw,
  Send,
  Layers,
} from "lucide-react";
import type { HydratedChildProfile } from "@/services/parent-web-service";
import {
  assignCurriculumCall,
  fetchCurriculumTemplates,
  fetchStudentSyllabuses,
  getActiveTopicTitle,
  getNeedsReviewTopics,
  parseSchemeOfWorkCall,
  type CurriculumTemplate,
  type StudentSyllabusInstance,
  type SyllabusSourceType,
} from "@/services/syllabus-tutor-web-service";

const PARENT_TERMS = [
  "First Term",
  "Second Term",
  "Third Term",
  "Holiday Catch-Up",
  "WAEC / SSCE",
  "JAMB UTME",
  "NECO",
];

function badgeStyle(sourceType: SyllabusSourceType) {
  switch (sourceType) {
    case "school_term":
      return { label: "School Term", cls: "bg-indigo-100 text-indigo-600 dark:text-indigo-300" };
    case "parent_plan":
      return { label: "Parent Plan", cls: "bg-brand-light text-brand" };
    case "official_template":
      return { label: "Official", cls: "bg-emerald-100 text-emerald-600 dark:text-emerald-300" };
    default:
      return { label: "Student Path", cls: "bg-muted text-foreground/85" };
  }
}

interface ParentChildCurriculumPanelProps {
  child: HydratedChildProfile;
}

export function ParentChildCurriculumPanel({ child }: ParentChildCurriculumPanelProps) {
  const [syllabuses, setSyllabuses] = useState<StudentSyllabusInstance[]>([]);
  const [officialTemplates, setOfficialTemplates] = useState<CurriculumTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedSylId, setExpandedSylId] = useState<string | null>(null);

  // Assign form state
  const [showAssignBox, setShowAssignBox] = useState(false);
  const [assignTab, setAssignTab] = useState<"custom" | "official">("custom");
  const [subject, setSubject] = useState(child.currentSubjects[0] || "Mathematics");
  const [term, setTerm] = useState("First Term");
  const [schemeText, setSchemeText] = useState("");
  const [strictSequential, setStrictSequential] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [assigningTmplId, setAssigningTmplId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSubject(child.currentSubjects[0] || "Mathematics");
    setExpandedSylId(null);
    setFeedback(null);
  }, [child.childUid, child.currentSubjects]);

  const loadChildSyllabuses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sylList, tmplList] = await Promise.all([
        fetchStudentSyllabuses(child.childUid),
        fetchCurriculumTemplates(null),
      ]);
      setSyllabuses(sylList);
      setOfficialTemplates(tmplList);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load syllabus progress.");
    } finally {
      setLoading(false);
    }
  }, [child.childUid]);

  useEffect(() => {
    loadChildSyllabuses();
  }, [loadChildSyllabuses]);

  const handleCreateAndAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSubj = subject.trim();
    if (!cleanSubj) {
      setFeedback({ type: "err", text: "Please enter a subject." });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const childLevelStr =
        child.educationLevel === "Undergraduate"
          ? `${child.currentLevel || "Undergraduate"}${child.discipline ? ` · ${child.discipline}` : ""}`
          : `${child.currentClass || "SS2"}${child.academicStream ? ` (${child.academicStream})` : ""}`;

      const parsed = await parseSchemeOfWorkCall({
        subject: cleanSubj,
        examType: term,
        level: childLevelStr,
        term,
        educationLevel: child.educationLevel || "Secondary",
        schemeText: schemeText.trim() || undefined,
        strictSequential,
        saveToStudent: false,
        saveAsTemplate: false,
      });

      await assignCurriculumCall({
        inlineSyllabus: parsed.syllabus as unknown as Record<string, unknown>,
        targetType: "child",
        targetUid: child.childUid,
        strictSequential,
        term,
      });

      setSchemeText("");
      setShowAssignBox(false);
      setFeedback({
        type: "ok",
        text: `Assigned "${cleanSubj} (${term})" to ${child.childName}'s AI Tutor Syllabus Mode!`,
      });
      await loadChildSyllabuses();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Could not assign syllabus to child.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAssignOfficial = async (tmpl: CurriculumTemplate) => {
    setAssigningTmplId(tmpl.id);
    setFeedback(null);
    try {
      await assignCurriculumCall({
        templateId: tmpl.id,
        targetType: "child",
        targetUid: child.childUid,
        strictSequential: true,
        term: tmpl.term || term,
      });
      setShowAssignBox(false);
      setFeedback({
        type: "ok",
        text: `Assigned "${tmpl.subject}" to ${child.childName}'s Syllabus Study Path!`,
      });
      await loadChildSyllabuses();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Could not assign template.",
      });
    } finally {
      setAssigningTmplId(null);
    }
  };

  const needsReviewList = getNeedsReviewTopics(syllabuses);

  return (
    <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
            <Compass className="h-4 w-4 text-emerald-700" />
            Syllabus Study Path &amp; Term Curriculum Pacing
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Track every topic {child.childName} has mastered in AI Tutor Syllabus Mode, or assign a
            term / holiday scheme of work.
          </p>
        </div>

        <div className="flex items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={loadChildSyllabuses}
            className="inline-flex items-center gap-1 rounded-xl border border-border px-2.5 py-1.5 text-xs font-semibold text-muted-foreground hover:bg-muted/40"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
          <button
            type="button"
            onClick={() => {
              setFeedback(null);
              setShowAssignBox((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
          >
            <Plus className="h-3.5 w-3.5" />
            {showAssignBox ? "Close Assign Form" : "Assign Term Syllabus"}
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`mt-3 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
            feedback.type === "ok"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300"
              : "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {error && (
        <div className="mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
          {error}
        </div>
      )}

      {/* Parent Assign Term Syllabus Drawer */}
      {showAssignBox && (
        <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 print:hidden">
          <div className="flex items-center gap-3 border-b border-emerald-500/30/70 pb-2">
            <button
              type="button"
              onClick={() => setAssignTab("custom")}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                assignTab === "custom"
                  ? "bg-emerald-700 text-white"
                  : "text-muted-foreground hover:bg-card"
              }`}
            >
              <Layers className="mr-1 inline h-3.5 w-3.5" /> Create / Paste Scheme
            </button>
            <button
              type="button"
              onClick={() => setAssignTab("official")}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                assignTab === "official"
                  ? "bg-emerald-700 text-white"
                  : "text-muted-foreground hover:bg-card"
              }`}
            >
              <Library className="mr-1 inline h-3.5 w-3.5" /> Official Templates (
              {officialTemplates.length})
            </button>
          </div>

          {assignTab === "custom" ? (
            <form onSubmit={handleCreateAndAssign} className="mt-3 space-y-3">
              {child.currentSubjects.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {child.currentSubjects.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setSubject(s)}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                        subject === s
                          ? "border-emerald-700 bg-emerald-700 text-white"
                          : "border-border bg-card text-foreground/85"
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-bold text-foreground/85">Subject *</label>
                  <input
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="e.g. Mathematics"
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-foreground focus:outline-none focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-foreground/85">Term / Exam Focus</label>
                  <select
                    value={term}
                    onChange={(e) => setTerm(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-foreground focus:outline-none focus:border-emerald-600"
                  >
                    {PARENT_TERMS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-foreground/85">
                    Paste School Scheme of Work (optional)
                  </label>
                  <div>
                    <input
                      ref={fileRef}
                      type="file"
                      accept=".txt,.md"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          const txt = await file.text();
                          setSchemeText(txt.slice(0, 80000));
                        }
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:underline"
                    >
                      <FileUp className="h-3 w-3" /> Load .txt / .md
                    </button>
                  </div>
                </div>
                <textarea
                  rows={4}
                  value={schemeText}
                  onChange={(e) => setSchemeText(e.target.value)}
                  placeholder="Paste topics from your child's school WhatsApp/handbook scheme of work, or leave blank to auto-build an official NERDC/WAEC/JAMB roadmap..."
                  className="mt-1 w-full rounded-xl border border-border bg-card p-2.5 text-xs text-foreground focus:outline-none focus:border-emerald-600"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground/85">
                <input
                  type="checkbox"
                  checked={strictSequential}
                  onChange={(e) => setStrictSequential(e.target.checked)}
                  className="h-3.5 w-3.5 accent-emerald-700"
                />
                <span>
                  <strong>Mastery-Gated:</strong> {child.childName} must pass each topic&apos;s quiz
                  before advancing to the next week.
                </span>
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                {submitting
                  ? "Building & Assigning..."
                  : `Create & Assign to ${child.childName}`}
              </button>
            </form>
          ) : officialTemplates.length === 0 ? (
            <p className="mt-3 text-xs text-muted-foreground">
              No official templates published yet — use &quot;Create / Paste Scheme&quot; to generate
              one instantly!
            </p>
          ) : (
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {officialTemplates.map((tmpl) => (
                <div
                  key={tmpl.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card p-3"
                >
                  <div>
                    <p className="text-xs font-bold text-foreground">{tmpl.subject}</p>
                    <p className="text-xs text-muted-foreground">
                      {tmpl.level} · {tmpl.term || tmpl.examType} · {tmpl.totalTopics} topics
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={assigningTmplId === tmpl.id}
                    onClick={() => handleAssignOfficial(tmpl)}
                    className="rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                  >
                    {assigningTmplId === tmpl.id ? "..." : "Assign"}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Stuck / Needs Review Topics Alert */}
      {needsReviewList.length > 0 && (
        <div className="mt-4 rounded-xl border border-brand/30 bg-brand-light p-3.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-brand">
            <AlertTriangle className="h-4 w-4 text-brand" />
            Topics Where {child.childName} Needs Extra Practice ({needsReviewList.length})
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {needsReviewList.slice(0, 6).map((item, idx) => (
              <span
                key={idx}
                className="rounded-lg border border-brand/30 bg-card px-2.5 py-1 text-xs font-semibold text-brand"
              >
                {item.subject}: {item.topicTitle}
                {typeof item.score === "number" ? ` (${item.score}%)` : ""}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Active Syllabuses List */}
      {loading ? (
        <div className="mt-4 space-y-2.5">
          {[1, 2].map((n) => (
            <div key={n} className="h-16 animate-pulse rounded-xl bg-muted" />
          ))}
        </div>
      ) : syllabuses.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-border bg-muted/40 p-6 text-center">
          <BookMarked className="mx-auto h-7 w-7 text-muted-foreground" />
          <p className="mt-2 text-xs font-bold text-foreground/85">
            {child.childName} has no active syllabuses yet
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Click &quot;Assign Term Syllabus&quot; above to set up a week-by-week AI Tutor study
            path for {child.childName}.
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {syllabuses.map((syl) => {
            const isExpanded = expandedSylId === syl.id;
            const badge = badgeStyle(syl.sourceType);
            const currentTopic = getActiveTopicTitle(syl);

            return (
              <div
                key={syl.id}
                className="overflow-hidden rounded-xl border border-border bg-muted/40"
              >
                <button
                  type="button"
                  onClick={() => setExpandedSylId(isExpanded ? null : syl.id)}
                  className="flex w-full flex-wrap items-center justify-between gap-3 p-3.5 text-left hover:bg-muted"
                >
                  <div className="flex items-start gap-2">
                    {isExpanded ? (
                      <ChevronDown className="mt-0.5 h-4 w-4 text-muted-foreground" />
                    ) : (
                      <ChevronRight className="mt-0.5 h-4 w-4 text-muted-foreground" />
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-extrabold text-foreground">
                          {syl.subject}
                        </span>
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-xs font-bold ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {syl.term || syl.examType} · {syl.level}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Currently on: <strong>{currentTopic}</strong>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <div className="text-xs font-extrabold text-emerald-700">
                        {syl.overallMasteryPercent}% mastered
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {syl.masteredTopics}/{syl.totalTopics} topics
                      </div>
                    </div>
                    <div className="h-2 w-24 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-emerald-600"
                        style={{ width: `${syl.overallMasteryPercent}%` }}
                      />
                    </div>
                  </div>
                </button>

                {isExpanded && (
                  <div className="space-y-2 border-t border-border bg-card p-3.5">
                    {syl.modules.map((mod) => (
                      <div key={mod.id} className="rounded-lg border border-border/60 p-2.5">
                        <p className="text-xs font-bold text-foreground">{mod.title}</p>
                        <div className="mt-1.5 grid gap-1.5 sm:grid-cols-2">
                          {mod.topics.map((top) => {
                            const mastered = top.status === "mastered" || top.completed;
                            const needsRev = top.status === "needs_review";
                            return (
                              <div
                                key={top.id}
                                className="flex items-center justify-between gap-2 rounded-lg bg-muted/40 px-2.5 py-1.5 text-xs"
                              >
                                <span className="flex items-center gap-1.5 truncate text-foreground/85">
                                  {mastered ? (
                                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                                  ) : needsRev ? (
                                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-brand" />
                                  ) : (
                                    <span className="h-2 w-2 shrink-0 rounded-full bg-slate-300" />
                                  )}
                                  <span className="truncate">{top.title}</span>
                                </span>
                                {typeof top.masteryScore === "number" ? (
                                  <span
                                    className={`shrink-0 font-bold ${
                                      mastered ? "text-emerald-700" : "text-brand"
                                    }`}
                                  >
                                    {top.masteryScore}%
                                  </span>
                                ) : top.weekNumber ? (
                                  <span className="shrink-0 text-xs text-muted-foreground">
                                    Wk {top.weekNumber}
                                  </span>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
