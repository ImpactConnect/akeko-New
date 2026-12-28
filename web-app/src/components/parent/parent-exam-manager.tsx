"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  FileUp,
  Loader2,
  Send,
  ShieldCheck,
  Layers,
  Trash2,
  TrendingDown,
  TrendingUp,
  UploadCloud,
} from "lucide-react";
import type { HydratedChildProfile } from "@/services/parent-web-service";
import {
  callGenerateCustomExam,
  callParseExamPaper,
  callPublishScheduledExam,
  callSaveScopedExamBank,
  fetchParentExamBanks,
  fetchParentScheduledExams,
  fetchStudentStrengthsAndWeaknesses,
  type ScheduledExamItem,
  type ScopedExamBank,
  type StudentWeaknessItem,
} from "@/services/exam-web-service";
import {
  MAX_STUDY_DOC_BYTES,
  uploadAndExtractStudyDocument,
} from "@/services/tutor-web-service";
import type { ExamQuestionItem } from "@/stores/use-exam-session-store";

interface ParentExamManagerProps {
  parentUid: string;
  child: HydratedChildProfile;
}

function toDatetimeLocal(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function ParentExamManager({ parentUid, child }: ParentExamManagerProps) {
  const [strengths, setStrengths] = useState<StudentWeaknessItem[]>([]);
  const [weaknesses, setWeaknesses] = useState<StudentWeaknessItem[]>([]);
  const [banks, setBanks] = useState<ScopedExamBank[]>([]);
  const [scheduled, setScheduled] = useState<ScheduledExamItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Builder state
  const [buildMode, setBuildMode] = useState<"ai" | "upload">("ai");
  const [examTitle, setExamTitle] = useState("");
  const [subject, setSubject] = useState(child.currentSubjects[0] || "Mathematics");
  const [topicFocus, setTopicFocus] = useState("");
  const [qType, setQType] = useState<"MCQ" | "Theory" | "all">("MCQ");
  const [qCount, setQCount] = useState(10);
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">("medium");
  const [rawUploadText, setRawUploadText] = useState("");
  const [uploadName, setUploadName] = useState<string | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [draftQuestions, setDraftQuestions] = useState<ExamQuestionItem[]>([]);

  // Schedule options
  const [scheduleEnabled, setScheduleEnabled] = useState(true);
  const [pacingMode, setPacingMode] = useState<"timed_cbt" | "ai_assisted">("ai_assisted");
  const [durationMins, setDurationMins] = useState(25);
  const [fromIso, setFromIso] = useState(() => toDatetimeLocal(Date.now()));
  const [untilIso, setUntilIso] = useState(() =>
    toDatetimeLocal(Date.now() + 5 * 24 * 60 * 60 * 1000)
  );
  const [publishing, setPublishing] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSubject(child.currentSubjects[0] || "Mathematics");
    setNotice(null);
  }, [child.childUid, child.currentSubjects]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [sw, bList, sList] = await Promise.all([
        fetchStudentStrengthsAndWeaknesses(child.childUid),
        fetchParentExamBanks(parentUid),
        fetchParentScheduledExams(parentUid),
      ]);
      setStrengths(sw.strengths);
      setWeaknesses(sw.weaknesses);
      setBanks(bList);
      setScheduled(sList.filter((e) => e.targetUids.includes(child.childUid)));
    } finally {
      setLoading(false);
    }
  }, [child.childUid, parentUid]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const childLevelLabel =
    child.educationLevel === "Undergraduate"
      ? `${child.currentLevel || "Undergraduate"} ${child.discipline || ""}`.trim()
      : `${child.currentClass || "SS2"}${
          child.academicStream ? ` (${child.academicStream})` : ""
        }`;

  const handleGenerateAiQuestions = async () => {
    if (!subject.trim()) return;
    setGenerating(true);
    setNotice(null);
    try {
      const topics = topicFocus
        .split(/[,;\n]+/)
        .map((t) => t.trim())
        .filter(Boolean);
      const res = await callGenerateCustomExam({
        drillKind: "parent_ai",
        subject: subject.trim(),
        level: childLevelLabel,
        examLabel: examTitle.trim() || `${subject.trim()} Parent Practice`,
        topics,
        difficulty,
        questionType: qType,
        count: qCount,
      });
      setDraftQuestions(res.questions);
      if (!examTitle.trim()) {
        setExamTitle(
          topics.length > 0
            ? `${subject.trim()}: ${topics[0]} Check-In`
            : `${subject.trim()} Mastery Quiz`
        );
      }
      setNotice({
        type: "ok",
        text: `Generated ${res.questions.length} ${subject.trim()} questions for ${child.childName}. Review below and save or assign!`,
      });
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Could not generate AI exam questions.",
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleUploadFile = async (file: File) => {
    setNotice(null);
    if (file.size > MAX_STUDY_DOC_BYTES) {
      setNotice({
        type: "err",
        text: `File "${file.name}" exceeds the 5 MB limit.`,
      });
      return;
    }
    setUploadName(file.name);
    setExtracting(true);
    try {
      const res = await uploadAndExtractStudyDocument({
        uid: parentUid,
        file,
        folderPrefix: `parent_exam_${Date.now()}`,
      });
      setRawUploadText(res.extractedText.slice(0, 18000));
    } catch (err) {
      setUploadName(null);
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Could not read uploaded file (max 5 MB).",
      });
    } finally {
      setExtracting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const handleParseUploaded = async () => {
    if (rawUploadText.trim().length < 20) return;
    setGenerating(true);
    setNotice(null);
    try {
      const parsed = await callParseExamPaper({
        rawText: rawUploadText,
        subject: subject.trim() || "General",
        category: "practice",
      });
      setDraftQuestions(parsed);
      if (!examTitle.trim()) setExamTitle(`${subject.trim()} Family Practice Paper`);
      setNotice({
        type: "ok",
        text: `Parsed ${parsed.length} questions from your document. Review and publish below.`,
      });
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to parse questions.",
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveAndSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (draftQuestions.length === 0 || !subject.trim()) {
      setNotice({ type: "err", text: "Generate or upload at least one question first." });
      return;
    }
    const cleanTitle = examTitle.trim() || `${subject.trim()} Family Practice`;
    setPublishing(true);
    setNotice(null);
    try {
      // 1. Always save into Parent Exam Bank so it shows up in the child's Exam Board options
      const bankRes = await callSaveScopedExamBank({
        scope: "parent",
        childUids: [child.childUid],
        title: cleanTitle,
        subject: subject.trim(),
        level: childLevelLabel,
        questions: draftQuestions,
      });

      // 2. Optionally schedule with a date window + Dashboard & Exam Prep notification
      if (scheduleEnabled) {
        await callPublishScheduledExam({
          sourceType: "parent",
          title: cleanTitle,
          subject: subject.trim(),
          bankId: bankRes.bankId,
          targetScope: "student",
          targetStudentUid: child.childUid,
          availableFromIso: new Date(fromIso).toISOString(),
          availableUntilIso: new Date(untilIso).toISOString(),
          pacingMode,
          allowAiTools: pacingMode === "ai_assisted",
          durationMinutes: durationMins,
          questionCount: draftQuestions.length,
          questions: draftQuestions,
        });
      }

      setNotice({
        type: "ok",
        text: scheduleEnabled
          ? `Published "${cleanTitle}" to ${child.childName}'s Exam Bank AND sent a scheduled exam notification to their Dashboard & Exam Prep page!`
          : `Saved "${cleanTitle}" to ${child.childName}'s Exam Bank!`,
      });
      setDraftQuestions([]);
      setExamTitle("");
      setTopicFocus("");
      setRawUploadText("");
      setUploadName(null);
      await loadData();
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Could not publish family exam.",
      });
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. CHILD STRENGTHS & WEAKNESSES REPORT (Mirrored from Student Exam Prep) */}
      <div className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
              <ShieldCheck className="h-4 w-4 text-emerald-700" />
              {child.childName}&apos;s Verified Strengths &amp; Weaknesses
            </h3>
            <p className="text-xs text-muted-foreground">
              Live topic-level diagnostics captured from completed exams &amp; AI Tutor practice.
            </p>
          </div>
        </div>

        {loading ? (
          <div className="h-24 animate-pulse rounded-xl bg-muted" />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 space-y-2">
              <p className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-300">
                <TrendingUp className="h-3.5 w-3.5" /> Strengths ({strengths.length})
              </p>
              {strengths.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No strength topics verified yet (75%+ mastery).
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {strengths.slice(0, 10).map((s) => (
                    <span
                      key={s.id}
                      className="rounded-lg border border-emerald-500/30 bg-card px-2.5 py-1 text-xs font-semibold text-emerald-600 dark:text-emerald-300"
                    >
                      {s.subject}: {s.topic}
                      {typeof s.scorePercent === "number" ? ` (${s.scorePercent}%)` : ""}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 space-y-2">
              <p className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-600 dark:text-rose-300">
                <TrendingDown className="h-3.5 w-3.5" /> Weaknesses / Focus Gaps ({weaknesses.length})
              </p>
              {weaknesses.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No weak topics flagged yet — great standing!
                </p>
              ) : (
                <div className="space-y-1.5">
                  {weaknesses.slice(0, 6).map((w) => (
                    <div
                      key={w.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-rose-500/30/70 bg-card px-2.5 py-1.5 text-xs"
                    >
                      <span className="truncate font-semibold text-foreground">
                        {w.subject} · {w.topic}
                        {typeof w.scorePercent === "number" ? ` (${w.scorePercent}%)` : ""}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setBuildMode("ai");
                          setSubject(w.subject);
                          setTopicFocus(w.topic);
                          setExamTitle(`${w.subject}: ${w.topic} Practice`);
                        }}
                        className="shrink-0 rounded-md bg-brand-light px-2 py-0.5 text-xs font-bold text-brand hover:bg-brand hover:text-white"
                      >
                        Set Exam →
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 2. PARENT AI EXAM GENERATOR / UPLOADER + SCHEDULED WINDOW ASSIGNMENT */}
      <div className="grid gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleSaveAndSchedule}
          className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-sm lg:col-span-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-foreground">
                Create &amp; Schedule Exam for {child.childName}
              </h3>
              <p className="text-xs text-muted-foreground">
                Generate tailored AI exam questions by subject or upload your own paper.
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setBuildMode("ai")}
                className={`rounded-md px-2.5 py-1 ${
                  buildMode === "ai" ? "bg-emerald-700 text-white" : "text-muted-foreground"
                }`}
              >
                Generate with AI
              </button>
              <button
                type="button"
                onClick={() => setBuildMode("upload")}
                className={`rounded-md px-2.5 py-1 ${
                  buildMode === "upload" ? "bg-emerald-700 text-white" : "text-muted-foreground"
                }`}
              >
                Upload Paper
              </button>
            </div>
          </div>

          {notice && (
            <div
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
                notice.type === "ok"
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300"
                  : "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400"
              }`}
            >
              {notice.type === "ok" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0" />
              )}
              <span>{notice.text}</span>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-foreground/85">Subject *</label>
              <input
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g. Mathematics"
                className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-xs text-foreground"
              />
              {child.currentSubjects.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {child.currentSubjects.slice(0, 5).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setSubject(s)}
                      className={`rounded-md border px-2 py-0.5 text-xs font-bold ${
                        subject === s
                          ? "border-emerald-600 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300"
                          : "border-border text-muted-foreground"
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground/85">Exam Title</label>
              <input
                value={examTitle}
                onChange={(e) => setExamTitle(e.target.value)}
                placeholder="e.g. Weekend Biology Revision Test"
                className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-xs text-foreground"
              />
            </div>
          </div>

          {buildMode === "ai" ? (
            <div className="space-y-3 rounded-xl border border-border bg-muted/40 p-3.5">
              <div>
                <label className="block text-xs font-semibold text-foreground/85">
                  Focus Topic(s) (Optional)
                </label>
                <input
                  value={topicFocus}
                  onChange={(e) => setTopicFocus(e.target.value)}
                  placeholder="e.g. Quadratic Equations, Indices"
                  className="mt-1 w-full rounded-lg border border-border bg-card px-3 py-1.5 text-xs text-foreground"
                />
              </div>
              <div className="grid gap-2.5 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-foreground/85">Format</label>
                  <select
                    value={qType}
                    onChange={(e) => setQType(e.target.value as "MCQ" | "Theory" | "all")}
                    className="mt-1 w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground"
                  >
                    <option value="MCQ">Objective MCQ</option>
                    <option value="all">Mixed</option>
                    <option value="Theory">Theory</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-foreground/85">
                    Questions
                  </label>
                  <select
                    value={qCount}
                    onChange={(e) => setQCount(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground"
                  >
                    {[5, 10, 15, 20, 30].map((c) => (
                      <option key={c} value={c}>
                        {c} Questions
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-foreground/85">
                    Difficulty
                  </label>
                  <select
                    value={difficulty}
                    onChange={(e) =>
                      setDifficulty(e.target.value as "easy" | "medium" | "hard")
                    }
                    className="mt-1 w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground"
                  >
                    <option value="easy">Foundational</option>
                    <option value="medium">Standard Exam</option>
                    <option value="hard">Challenging</option>
                  </select>
                </div>
              </div>
              <button
                type="button"
                disabled={generating || !subject.trim()}
                onClick={() => void handleGenerateAiQuestions()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-brand/90 disabled:opacity-40"
              >
                {generating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Layers className="h-3.5 w-3.5" />
                )}
                {generating ? "Generating Questions..." : "Generate Questions with AI"}
              </button>
            </div>
          ) : (
            <div className="space-y-2.5 rounded-xl border border-border bg-muted/40 p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-foreground/85">
                  Upload Exam Document (PDF, DOCX, TXT, Photo)
                </span>
                <span className="rounded bg-brand-light px-2 py-0.5 text-xs font-bold text-brand">
                  Max size: 5 MB
                </span>
              </div>
              <input
                ref={fileRef}
                type="file"
                accept=".pdf,.docx,.txt,.md,image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleUploadFile(f);
                }}
              />
              <button
                type="button"
                disabled={extracting}
                onClick={() => fileRef.current?.click()}
                className="flex w-full items-center justify-between rounded-xl border-2 border-dashed border-emerald-300 bg-card px-3 py-2 text-xs"
              >
                <span className="inline-flex items-center gap-2 truncate font-semibold text-foreground/85">
                  {extracting ? (
                    <Loader2 className="h-4 w-4 animate-spin text-emerald-700" />
                  ) : (
                    <UploadCloud className="h-4 w-4 text-emerald-700" />
                  )}
                  {uploadName || "Choose document or paste questions below"}
                </span>
                <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-xs font-bold text-white">
                  <FileUp className="h-3 w-3" /> Browse
                </span>
              </button>
              <textarea
                rows={3}
                value={rawUploadText}
                onChange={(e) => setRawUploadText(e.target.value)}
                placeholder="Paste questions here..."
                className="w-full rounded-lg border border-border bg-card px-3 py-2 text-xs text-foreground"
              />
              <button
                type="button"
                disabled={generating || rawUploadText.trim().length < 20}
                onClick={() => void handleParseUploaded()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-1.5 text-xs font-bold text-white disabled:opacity-40"
              >
                {generating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Layers className="h-3.5 w-3.5" />
                )}
                Parse into Questions
              </button>
            </div>
          )}

          {/* Draft Preview */}
          {draftQuestions.length > 0 && (
            <div className="space-y-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
              <div className="flex items-center justify-between text-xs font-bold text-emerald-600 dark:text-emerald-300">
                <span>Prepared Exam ({draftQuestions.length} questions)</span>
                <button
                  type="button"
                  onClick={() => setDraftQuestions([])}
                  className="text-xs font-semibold text-rose-600"
                >
                  Clear
                </button>
              </div>
              <div className="max-h-40 space-y-1 overflow-y-auto pr-1">
                {draftQuestions.map((q, idx) => (
                  <div
                    key={q.id}
                    className="flex items-start justify-between gap-2 rounded-lg border border-border bg-card p-2 text-xs"
                  >
                    <p className="flex-1 text-foreground">
                      <strong>{idx + 1}.</strong> {q.question}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftQuestions((prev) => prev.filter((item) => item.id !== q.id))
                      }
                      className="text-muted-foreground hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Schedule Window & Mode Options */}
          <div className="space-y-3 rounded-xl border border-border p-3.5">
            <label className="flex cursor-pointer items-center justify-between text-xs font-bold text-foreground">
              <span className="inline-flex items-center gap-1.5">
                <CalendarClock className="h-4 w-4 text-emerald-700" />
                Set Time Window &amp; Notify {child.childName}
              </span>
              <input
                type="checkbox"
                checked={scheduleEnabled}
                onChange={(e) => setScheduleEnabled(e.target.checked)}
                className="h-4 w-4 accent-emerald-700"
              />
            </label>

            {scheduleEnabled && (
              <>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-muted-foreground">
                      Available From
                    </label>
                    <input
                      type="datetime-local"
                      value={fromIso}
                      onChange={(e) => setFromIso(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-border px-2.5 py-1.5 text-xs text-foreground"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-muted-foreground">
                      Available Until
                    </label>
                    <input
                      type="datetime-local"
                      value={untilIso}
                      onChange={(e) => setUntilIso(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-border px-2.5 py-1.5 text-xs text-foreground"
                    />
                  </div>
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setPacingMode("ai_assisted")}
                    className={`rounded-lg border p-2.5 text-left text-xs ${
                      pacingMode === "ai_assisted"
                        ? "border-emerald-600 bg-emerald-500/10"
                        : "border-border"
                    }`}
                  >
                    <p className="font-bold text-foreground">AI-Assisted Exam</p>
                    <p className="text-xs text-muted-foreground">
                      Full AI Hints &amp; study tools unlocked
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPacingMode("timed_cbt")}
                    className={`rounded-lg border p-2.5 text-left text-xs ${
                      pacingMode === "timed_cbt"
                        ? "border-brand bg-brand-light"
                        : "border-border"
                    }`}
                  >
                    <p className="font-bold text-foreground">Timed Exam ({durationMins}m)</p>
                    <p className="text-xs text-muted-foreground">
                      Strict countdown, AI locked until finish
                    </p>
                  </button>
                </div>

                {pacingMode === "timed_cbt" && (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-semibold text-foreground/85">Duration (mins):</span>
                    <input
                      type="number"
                      min={5}
                      max={180}
                      value={durationMins}
                      onChange={(e) => setDurationMins(Number(e.target.value))}
                      className="w-24 rounded-lg border border-border px-2.5 py-1 text-xs text-foreground"
                    />
                  </div>
                )}
              </>
            )}
          </div>

          <button
            type="submit"
            disabled={publishing || draftQuestions.length === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-40"
          >
            {publishing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            {scheduleEnabled
              ? `Save & Assign to ${child.childName}`
              : "Save to Child's Exam Bank"}
          </button>
        </form>

        {/* Right Column: Assigned Exams + Saved Family Banks */}
        <div className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-sm lg:col-span-5">
          <h3 className="text-sm font-bold text-foreground">
            Assigned Exams for {child.childName} ({scheduled.length})
          </h3>
          {scheduled.length === 0 ? (
            <p className="rounded-xl bg-muted/40 p-5 text-center text-xs text-muted-foreground">
              No scheduled exams assigned to {child.childName} yet.
            </p>
          ) : (
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {scheduled.map((ex) => {
                const sub = ex.submissions[child.childUid];
                return (
                  <div
                    key={ex.id}
                    className="rounded-xl border border-border bg-muted/40 p-3 text-xs space-y-1"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-bold text-foreground">{ex.title}</span>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${
                          sub
                            ? "bg-emerald-100 text-emerald-600 dark:text-emerald-300"
                            : "bg-brand-light text-brand"
                        }`}
                      >
                        {sub ? `${sub.scorePercent}%` : "Pending"}
                      </span>
                    </div>
                    <p className="text-muted-foreground">
                      {ex.subject} · {ex.questionCount} Qs ·{" "}
                      {ex.pacingMode === "ai_assisted"
                        ? "AI-Assisted"
                        : `Timed ${ex.durationMinutes}m`}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Due {new Date(ex.availableUntilMs).toLocaleDateString("en-NG")}
                    </p>
                  </div>
                );
              })}
            </div>
          )}

          {banks.length > 0 && (
            <div className="border-t pt-3">
              <p className="text-xs font-bold text-foreground">
                Saved Family Exam Banks ({banks.length})
              </p>
              <div className="mt-2 max-h-40 space-y-1.5 overflow-y-auto pr-1">
                {banks.map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2 text-xs"
                  >
                    <span className="truncate font-semibold text-foreground">
                      {b.title} ({b.subject})
                    </span>
                    <span className="shrink-0 text-muted-foreground">{b.questionCount} Qs</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
