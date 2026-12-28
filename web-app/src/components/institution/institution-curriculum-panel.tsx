"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BookMarked,
  CheckCircle2,
  Compass,
  FileUp,
  Layers,
  Library,
  Loader2,
  RefreshCw,
  Send,
  Zap,
  Trash2,
  TrendingUp,
  Users,
} from "lucide-react";
import type {
  InstitutionClass,
  InstitutionStudentMember,
} from "@/services/institution-web-service";
import {
  assignCurriculumCall,
  deleteCurriculumTemplate,
  fetchCohortSyllabusPacing,
  fetchCurriculumTemplates,
  parseSchemeOfWorkCall,
  type CohortPacingReport,
  type CurriculumTemplate,
} from "@/services/syllabus-tutor-web-service";

const TERMS = [
  "First Term",
  "Second Term",
  "Third Term",
  "WAEC / SSCE",
  "JAMB UTME",
  "NECO",
  "University Semester",
];

const LEVELS = ["JSS1", "JSS2", "JSS3", "SS1", "SS2", "SS3", "100 Level", "200 Level", "300 Level", "400 Level"];

const COMMON_SUBJECTS = [
  "Mathematics",
  "English Language",
  "Physics",
  "Chemistry",
  "Biology",
  "Economics",
  "Government",
  "Literature-in-English",
  "Financial Accounting",
  "Commerce",
  "Further Mathematics",
  "Civic Education",
  "Computer Science",
  "Agricultural Science",
];

interface InstitutionCurriculumPanelProps {
  institutionId: string;
  classes: InstitutionClass[];
  students: InstitutionStudentMember[];
  selectedClassId: string;
  onInspectStudent: (uid: string) => void;
}

export function InstitutionCurriculumPanel({
  institutionId,
  classes,
  students,
  selectedClassId,
  onInspectStudent,
}: InstitutionCurriculumPanelProps) {
  const [templates, setTemplates] = useState<CurriculumTemplate[]>([]);
  const [pacing, setPacing] = useState<CohortPacingReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Authoring & assignment form state
  const [authorTab, setAuthorTab] = useState<"create" | "templates">("create");
  const [targetMode, setTargetMode] = useState<"class" | "student">("class");
  const [targetClassId, setTargetClassId] = useState<string>(
    selectedClassId !== "all" ? selectedClassId : classes[0]?.id || "all"
  );
  const [targetStudentUid, setTargetStudentUid] = useState<string>(students[0]?.uid || "");
  const [subject, setSubject] = useState("Mathematics");
  const [level, setLevel] = useState(classes[0]?.level || "SS3");
  const [term, setTerm] = useState("First Term");
  const [schemeText, setSchemeText] = useState("");
  const [strictSequential, setStrictSequential] = useState(true);
  const [saveAsTemplate, setSaveAsTemplate] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [pushingTemplateId, setPushingTemplateId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (selectedClassId !== "all") {
      setTargetClassId(selectedClassId);
    }
  }, [selectedClassId]);

  const filteredStudents = useMemo(() => {
    const active = students.filter((s) => s.status !== "removed");
    if (selectedClassId === "all") return active;
    return active.filter((s) => s.classId === selectedClassId);
  }, [students, selectedClassId]);

  const loadCurriculumData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [tmplList, pacingReport] = await Promise.all([
        fetchCurriculumTemplates(institutionId),
        fetchCohortSyllabusPacing(
          filteredStudents.map((s) => ({
            uid: s.uid,
            fullName: s.fullName,
            classId: s.classId,
            className: s.className,
          }))
        ),
      ]);
      setTemplates(tmplList);
      setPacing(pacingReport);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load curriculum pacing data.");
    } finally {
      setLoading(false);
    }
  }, [institutionId, filteredStudents]);

  useEffect(() => {
    loadCurriculumData();
  }, [loadCurriculumData]);

  const handleGenerateAndAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSubject = subject.trim();
    if (!cleanSubject) {
      setFeedback({ type: "err", text: "Enter a subject or course name." });
      return;
    }
    if (targetMode === "student" && !targetStudentUid) {
      setFeedback({ type: "err", text: "Select a target student." });
      return;
    }
    if (targetMode === "class" && !targetClassId) {
      setFeedback({ type: "err", text: "Select a target class." });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      // 1. Parse / generate structured curriculum (and save as School Template if checked)
      const parsed = await parseSchemeOfWorkCall({
        subject: cleanSubject,
        examType: term,
        level,
        term,
        educationLevel: level.includes("Level") ? "Undergraduate" : "Secondary",
        schemeText: schemeText.trim() || undefined,
        strictSequential,
        saveToStudent: false,
        saveAsTemplate,
        institutionId,
      });

      // 2. Push clean progress-initialized copies to every student in the class (or chosen student)
      const assignRes = await assignCurriculumCall({
        templateId: parsed.templateId || undefined,
        inlineSyllabus: parsed.templateId
          ? undefined
          : (parsed.syllabus as unknown as Record<string, unknown>),
        targetType: targetMode === "class" ? "class" : "student",
        targetUid: targetMode === "student" ? targetStudentUid : undefined,
        institutionId,
        classId: targetMode === "class" ? targetClassId : undefined,
        strictSequential,
        term,
      });

      setSchemeText("");
      setFeedback({
        type: "ok",
        text:
          assignRes.assignedCount > 0
            ? `Assigned "${cleanSubject} (${term})" to ${assignRes.assignedCount} student${assignRes.assignedCount === 1 ? "" : "s"}! It is now live in their AI Tutor Syllabus Study Mode.`
            : assignRes.message ||
              "Curriculum template created, but no active students were found in that class yet.",
      });
      await loadCurriculumData();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Could not create and assign curriculum.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAssignTemplate = async (tmpl: CurriculumTemplate) => {
    if (targetMode === "student" && !targetStudentUid) {
      setFeedback({ type: "err", text: "Select a target student first." });
      return;
    }
    setPushingTemplateId(tmpl.id);
    setFeedback(null);
    try {
      const res = await assignCurriculumCall({
        templateId: tmpl.id,
        targetType: targetMode === "class" ? "class" : "student",
        targetUid: targetMode === "student" ? targetStudentUid : undefined,
        institutionId,
        classId: targetMode === "class" ? targetClassId || "all" : undefined,
        strictSequential: tmpl.strictSequential ?? true,
        term: tmpl.term || term,
      });
      setFeedback({
        type: "ok",
        text:
          res.assignedCount > 0
            ? `Pushed "${tmpl.subject}" to ${res.assignedCount} student${res.assignedCount === 1 ? "" : "s"}.`
            : res.message || "No active students matched the target.",
      });
      await loadCurriculumData();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Could not assign curriculum template.",
      });
    } finally {
      setPushingTemplateId(null);
    }
  };

  const handleDeleteTemplate = async (tmpl: CurriculumTemplate) => {
    if (tmpl.scope !== "institution" || tmpl.institutionId !== institutionId) return;
    try {
      await deleteCurriculumTemplate(tmpl.id);
      setTemplates((prev) => prev.filter((t) => t.id !== tmpl.id));
    } catch {
      // ignore
    }
  };

  const studentsNeedingSupport = useMemo(
    () => (pacing?.studentRows || []).filter((r) => r.needsReviewTopics.length > 0).length,
    [pacing]
  );

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
            <span>School &amp; Official Schemes</span>
            <Library className="h-4 w-4 text-emerald-700" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-foreground">{templates.length}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Ready to assign to classes in 1 click
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
            <span>Active Student Syllabuses</span>
            <BookMarked className="h-4 w-4 text-indigo-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-foreground">
            {pacing?.totalAssignedSyllabuses ?? 0}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Across {pacing?.studentsWithSyllabuses ?? 0} of {filteredStudents.length} students
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
            <span>Avg Syllabus Mastery</span>
            <TrendingUp className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-emerald-700">
            {pacing?.overallAvgMastery !== null && pacing?.overallAvgMastery !== undefined
              ? `${pacing.overallAvgMastery}%`
              : "—"}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Based on passed AI Mastery Checkpoints
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
            <span>Topics Needing Revision</span>
            <AlertTriangle className="h-4 w-4 text-brand" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-brand">
            {studentsNeedingSupport}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Students flagged on a checkpoint topic
          </p>
        </div>
      </div>

      {error && (
        <div className="flex items-center justify-between rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
          <span>{error}</span>
          <button type="button" onClick={loadCurriculumData} className="underline">
            Retry
          </button>
        </div>
      )}

      {/* Main 2-Column Layout: Authoring (5 cols) + Pacing Radar (7 cols) */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* LEFT: Term Scheme Authoring & Assignment */}
        <div className="rounded-2xl border border-border bg-card p-5 shadow-sm lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold text-foreground">
                <Compass className="h-4 w-4 text-emerald-700" />
                Term Curriculum &amp; Scheme Push
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Paste a Term Scheme of Work or push a saved template straight into students&apos; AI
                Tutor Syllabus Mode.
              </p>
            </div>
          </div>

          {/* Target selector (shared between Create and Templates tabs) */}
          <div className="mt-4 rounded-xl border border-border bg-muted/40 p-3">
            <div className="flex items-center gap-2 text-xs font-bold text-foreground/85">
              <span>Assign Target:</span>
              <button
                type="button"
                onClick={() => setTargetMode("class")}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                  targetMode === "class"
                    ? "bg-emerald-700 text-white"
                    : "bg-card text-muted-foreground border border-border"
                }`}
              >
                Whole Class
              </button>
              <button
                type="button"
                onClick={() => setTargetMode("student")}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                  targetMode === "student"
                    ? "bg-emerald-700 text-white"
                    : "bg-card text-muted-foreground border border-border"
                }`}
              >
                Individual Student
              </button>
            </div>

            <div className="mt-2.5">
              {targetMode === "class" ? (
                <select
                  value={targetClassId}
                  onChange={(e) => {
                    setTargetClassId(e.target.value);
                    const match = classes.find((c) => c.id === e.target.value);
                    if (match?.level) setLevel(match.level);
                  }}
                  className="w-full rounded-lg border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground focus:outline-none focus:border-emerald-600"
                >
                  <option value="all">All Active School Students ({students.length})</option>
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name} ({cls.level} · {cls.stream})
                    </option>
                  ))}
                </select>
              ) : (
                <select
                  value={targetStudentUid}
                  onChange={(e) => setTargetStudentUid(e.target.value)}
                  className="w-full rounded-lg border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground focus:outline-none focus:border-emerald-600"
                >
                  {students.length === 0 ? (
                    <option value="">No enrolled students yet</option>
                  ) : (
                    students.map((st) => (
                      <option key={st.uid} value={st.uid}>
                        {st.fullName} ({st.className})
                      </option>
                    ))
                  )}
                </select>
              )}
            </div>
          </div>

          {/* Sub-tabs: Create New Scheme vs Push Saved Template */}
          <div className="mt-4 flex border-b border-border">
            <button
              type="button"
              onClick={() => setAuthorTab("create")}
              className={`border-b-2 px-3 py-2 text-xs font-bold ${
                authorTab === "create"
                  ? "border-emerald-700 text-emerald-700"
                  : "border-transparent text-muted-foreground"
              }`}
            >
              <Zap className="mr-1 inline h-3.5 w-3.5" /> Create / Paste Scheme
            </button>
            <button
              type="button"
              onClick={() => setAuthorTab("templates")}
              className={`border-b-2 px-3 py-2 text-xs font-bold ${
                authorTab === "templates"
                  ? "border-emerald-700 text-emerald-700"
                  : "border-transparent text-muted-foreground"
              }`}
            >
              <Layers className="mr-1 inline h-3.5 w-3.5" /> Templates ({templates.length})
            </button>
          </div>

          {feedback && (
            <div
              className={`mt-3 rounded-xl border px-3 py-2.5 text-xs font-semibold ${
                feedback.type === "ok"
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300"
                  : "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400"
              }`}
            >
              {feedback.text}
            </div>
          )}

          {authorTab === "create" ? (
            <form onSubmit={handleGenerateAndAssign} className="mt-4 space-y-3">
              <div>
                <label className="text-xs font-bold text-foreground/85">Subject *</label>
                <input
                  list="inst-subject-options"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g. Physics"
                  className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-foreground focus:outline-none focus:border-emerald-600"
                />
                <datalist id="inst-subject-options">
                  {COMMON_SUBJECTS.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-bold text-foreground/85">Class / Level</label>
                  <select
                    value={level}
                    onChange={(e) => setLevel(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-foreground focus:outline-none focus:border-emerald-600"
                  >
                    {LEVELS.map((lv) => (
                      <option key={lv} value={lv}>
                        {lv}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-foreground/85">Term / Exam Focus</label>
                  <select
                    value={term}
                    onChange={(e) => setTerm(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-foreground focus:outline-none focus:border-emerald-600"
                  >
                    {TERMS.map((t) => (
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
                    School Scheme of Work (optional)
                  </label>
                  <div>
                    <input
                      ref={fileInputRef}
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
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:underline"
                    >
                      <FileUp className="h-3 w-3" /> Load .txt / .md
                    </button>
                  </div>
                </div>
                <textarea
                  rows={5}
                  value={schemeText}
                  onChange={(e) => setSchemeText(e.target.value)}
                  placeholder="Week 1: Quadratic Equations&#10;Week 2: Simultaneous Equations&#10;Week 3: Circle Theorems...&#10;&#10;Leave blank to auto-generate an official NERDC/WAEC/JAMB scheme."
                  className="mt-1 w-full rounded-xl border border-border bg-card p-2.5 text-xs text-foreground focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div className="space-y-2 rounded-xl border border-border bg-muted/40 p-3 text-xs text-foreground/85">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={strictSequential}
                    onChange={(e) => setStrictSequential(e.target.checked)}
                    className="h-3.5 w-3.5 accent-emerald-700"
                  />
                  <span>
                    <strong>Mastery-Gated:</strong> Students pass each topic&apos;s checkpoint before
                    unlocking the next week.
                  </span>
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={saveAsTemplate}
                    onChange={(e) => setSaveAsTemplate(e.target.checked)}
                    className="h-3.5 w-3.5 accent-emerald-700"
                  />
                  <span>Save to School Curriculum Library for reuse in future terms</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-800 disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                {submitting
                  ? "Structuring & Assigning Curriculum..."
                  : targetMode === "class"
                    ? "Generate & Push to Class"
                    : "Generate & Assign to Student"}
              </button>
            </form>
          ) : (
            <div className="mt-4 max-h-[420px] space-y-2.5 overflow-y-auto pr-1">
              {templates.length === 0 ? (
                <div className="rounded-xl bg-muted/40 p-6 text-center text-xs text-muted-foreground">
                  No saved school or official templates yet. Create your first Term Scheme in the
                  Create tab and tick &quot;Save to School Curriculum Library&quot;.
                </div>
              ) : (
                templates.map((tmpl) => (
                  <div
                    key={tmpl.id}
                    className="rounded-xl border border-border bg-muted/40 p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-foreground">{tmpl.subject}</span>
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-xs font-bold ${
                              tmpl.scope === "official"
                                ? "bg-emerald-100 text-emerald-600 dark:text-emerald-300"
                                : "bg-indigo-100 text-indigo-600 dark:text-indigo-300"
                            }`}
                          >
                            {tmpl.scope === "official" ? "Official" : "School"}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {tmpl.level} · {tmpl.term || tmpl.examType} · {tmpl.totalTopics} topics
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {tmpl.scope === "institution" && tmpl.institutionId === institutionId && (
                          <button
                            type="button"
                            onClick={() => handleDeleteTemplate(tmpl)}
                            className="rounded-lg p-1.5 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600"
                            title="Delete school template"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={pushingTemplateId === tmpl.id}
                          onClick={() => handleAssignTemplate(tmpl)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                        >
                          {pushingTemplateId === tmpl.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Send className="h-3 w-3" />
                          )}
                          Assign
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* RIGHT: Live Class & Subject Syllabus Pacing Radar */}
        <div className="space-y-6 lg:col-span-7">
          {/* Subject Pacing & Bottleneck Radar */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-foreground">
                  Class Curriculum Pacing &amp; Topic Bottlenecks
                </h2>
                <p className="text-xs text-muted-foreground">
                  Live syllabus mastery across assigned subjects — lowest mastery subjects appear
                  first.
                </p>
              </div>
              <button
                type="button"
                onClick={loadCurriculumData}
                className="inline-flex items-center gap-1 rounded-xl border border-border px-2.5 py-1.5 text-xs font-semibold text-muted-foreground hover:bg-muted/40"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                Refresh
              </button>
            </div>

            {loading ? (
              <div className="mt-4 space-y-2.5">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-14 animate-pulse rounded-xl bg-muted" />
                ))}
              </div>
            ) : !pacing || pacing.subjectSummaries.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-border bg-muted/40 p-6 text-center text-xs text-muted-foreground">
                No syllabuses are active for students in this view yet. Push your first Term Scheme
                on the left to see live class pacing here.
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {pacing.subjectSummaries.map((row) => (
                  <div
                    key={row.key}
                    className="rounded-xl border border-border bg-muted/40 p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-extrabold text-foreground">
                          {row.subject}
                        </span>
                        <span className="ml-2 rounded-md bg-card px-2 py-0.5 text-xs font-semibold text-muted-foreground border border-border">
                          {row.term}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-xs">
                        <span className="text-muted-foreground">
                          <Users className="mr-1 inline h-3 w-3" />
                          {row.studentsAssigned} student{row.studentsAssigned === 1 ? "" : "s"}
                        </span>
                        <span className="font-extrabold text-emerald-700">
                          {row.avgMasteryPercent}% avg
                        </span>
                      </div>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                      <div
                        className={`h-full rounded-full ${
                          row.avgMasteryPercent < 40
                            ? "bg-rose-500"
                            : row.avgMasteryPercent < 70
                              ? "bg-brand"
                              : "bg-emerald-600"
                        }`}
                        style={{ width: `${row.avgMasteryPercent}%` }}
                      />
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-muted-foreground">
                        {row.studentsBehindCount > 0 ? (
                          <span className="font-semibold text-rose-600">
                            {row.studentsBehindCount} behind target (&lt;40%)
                          </span>
                        ) : (
                          <span className="font-semibold text-emerald-700">
                            <CheckCircle2 className="mr-1 inline h-3 w-3" /> Class on pace
                          </span>
                        )}
                      </span>
                      {row.topBottleneckTopic && (
                        <span className="rounded-md bg-brand-light px-2 py-0.5 font-semibold text-brand">
                          Bottleneck: {row.topBottleneckTopic}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Student-by-Student Syllabus Pacing Table */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <h3 className="text-sm font-bold text-foreground">
              Student-by-Student Syllabus Pacing ({pacing?.studentRows.length ?? 0})
            </h3>
            <p className="text-xs text-muted-foreground">
              Click any student to inspect their full academic snapshot, exam scores, and credits.
            </p>

            {loading ? (
              <div className="mt-4 h-36 animate-pulse rounded-xl bg-muted" />
            ) : !pacing || pacing.studentRows.length === 0 ? (
              <div className="mt-4 rounded-xl bg-muted/40 p-5 text-center text-xs text-muted-foreground">
                No enrolled students in this class filter yet.
              </div>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-border text-xs text-muted-foreground">
                      <th className="pb-2 pr-3 font-bold">Student</th>
                      <th className="pb-2 pr-3 font-bold">Syllabuses</th>
                      <th className="pb-2 pr-3 font-bold">Mastery</th>
                      <th className="pb-2 pr-3 font-bold">Current Topic</th>
                      <th className="pb-2 font-bold">Needs Review</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pacing.studentRows.map((row) => (
                      <tr key={row.studentUid} className="hover:bg-muted/40">
                        <td className="py-2.5 pr-3">
                          <button
                            type="button"
                            onClick={() => onInspectStudent(row.studentUid)}
                            className="text-left font-bold text-emerald-600 dark:text-emerald-300 hover:underline"
                          >
                            {row.studentName}
                          </button>
                          <div className="text-xs text-muted-foreground">{row.className}</div>
                        </td>
                        <td className="py-2.5 pr-3 font-semibold text-foreground/85">
                          {row.syllabusesCount} ({row.totalTopicsMastered}/{row.totalTopicsAssigned}{" "}
                          topics)
                        </td>
                        <td className="py-2.5 pr-3">
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
                              <div
                                className="h-full rounded-full bg-emerald-600"
                                style={{ width: `${row.avgMasteryPercent}%` }}
                              />
                            </div>
                            <span className="font-bold text-foreground">
                              {row.avgMasteryPercent}%
                            </span>
                          </div>
                        </td>
                        <td className="max-w-[180px] truncate py-2.5 pr-3 text-muted-foreground">
                          {row.activeTopicLabel}
                        </td>
                        <td className="py-2.5">
                          {row.needsReviewTopics.length > 0 ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-brand-light px-2 py-0.5 text-xs font-bold text-brand">
                              <AlertTriangle className="h-3 w-3" />
                              {row.needsReviewTopics[0].topicTitle}
                              {row.needsReviewTopics.length > 1
                                ? ` +${row.needsReviewTopics.length - 1}`
                                : ""}
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground">On track</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
