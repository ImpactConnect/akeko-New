"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  Award,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  Edit3,
  FileUp,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Send,
  Layers,
  Target,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { callCloudFunction } from "@/lib/firebase/client";
import type { ExamQuestionItem } from "@/stores/use-exam-session-store";
import {
  callGenerateCustomExam,
  callParseExamPaper,
  callPublishScheduledExam,
  callSaveScopedExamBank,
  deleteScheduledExamDoc,
  deleteScopedExamBank,
  fetchInstitutionExamBanks,
  fetchInstitutionScheduledExams,
  fetchParentExamBanks,
  fetchParentScheduledExams,
  fetchSponsorExamBanks,
  fetchSponsorScheduledExams,
  fetchStudentStrengthsAndWeaknesses,
  type ScheduledExamItem,
  type ScopedExamBank,
} from "@/services/exam-web-service";
import { fetchSponsorBeneficiaryWeaknesses } from "@/services/sponsor-web-service";

export interface ExamStudentOption {
  uid: string;
  fullName: string;
  subtitle?: string;
  level?: string;
  classId?: string;
  className?: string;
  subjects?: string[];
}

export interface ExamClassOption {
  id: string;
  name: string;
  level?: string;
  subjects?: string[];
}

interface ExamManagementStudioProps {
  mode: "institution" | "parent" | "sponsor";
  actorUid: string;
  institutionId?: string;
  classes?: ExamClassOption[];
  students: ExamStudentOption[];
  schoolSubjects?: string[];
  extraHeaderActions?: ReactNode;
  onRefreshParent?: () => void;
}

type ExamCreateMethod = "ai" | "weakness" | "upload" | "manual";

interface WeakTopicEntry {
  subject: string;
  topic: string;
  scorePercent: number;
}

const DEFAULT_SUBJECTS = [
  "Mathematics",
  "English Language",
  "Physics",
  "Chemistry",
  "Biology",
  "Economics",
  "Government",
  "Literature in English",
  "Computer Science",
  "Civic Education",
  "Accounting",
  "Agricultural Science",
  "Geography",
];

const LEVEL_OPTIONS = [
  "JSS1",
  "JSS2",
  "JSS3",
  "SS1",
  "SS2",
  "SS3",
  "JAMB / UTME",
  "WAEC / NECO",
  "100 Level",
  "200 Level",
  "300 Level",
  "400 Level",
];

function createBlankQuestion(index: number, subject: string): ExamQuestionItem {
  return {
    id: `q_${Date.now()}_${index}`,
    topic: subject,
    type: "mcq",
    question: "",
    options: ["", "", "", ""],
    correctAnswer: "",
    explanation: "",
  };
}

function toDatetimeLocal(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function formatDurationSeconds(sec?: number): string {
  if (!sec || sec <= 0) return "—";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${String(s).padStart(2, "0")}s`;
}

export function ExamManagementStudio({
  mode,
  actorUid,
  institutionId,
  classes = [],
  students,
  schoolSubjects = [],
  extraHeaderActions,
  onRefreshParent,
}: ExamManagementStudioProps) {
  const [loading, setLoading] = useState(true);
  const [banks, setBanks] = useState<ScopedExamBank[]>([]);
  const [scheduledExams, setScheduledExams] = useState<ScheduledExamItem[]>([]);

  // Page filters & tabs
  const [activeTab, setActiveTab] = useState<"scheduled" | "banks">("scheduled");
  const [searchQuery, setSearchQuery] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("all");
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Create Exam Modal (2-step)
  const [createOpen, setCreateOpen] = useState(false);
  const [createStep, setCreateStep] = useState<"source" | "editor">("source");
  const [createMethod, setCreateMethod] = useState<ExamCreateMethod>("ai");
  const [aiSubject, setAiSubject] = useState("");
  const [aiLevel, setAiLevel] = useState("");
  const [aiCount, setAiCount] = useState(15);
  const [aiQuestionType, setAiQuestionType] = useState<"MCQ" | "Theory" | "all">("MCQ");
  const [aiDifficulty, setAiDifficulty] = useState<"easy" | "medium" | "hard">("medium");
  const [aiFocusTopics, setAiFocusTopics] = useState("");
  const [rawPaperText, setRawPaperText] = useState("");
  const [extractingFile, setExtractingFile] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Weakness Exam state
  const [weakStudentUid, setWeakStudentUid] = useState("");
  const [loadingWeaknesses, setLoadingWeaknesses] = useState(false);
  const [weakTopics, setWeakTopics] = useState<WeakTopicEntry[]>([]);
  const [selectedWeakKeys, setSelectedWeakKeys] = useState<string[]>([]);

  // Editable Draft state (Step 2 & Detail Edit Modal)
  const [draftTitle, setDraftTitle] = useState("");
  const [draftSubject, setDraftSubject] = useState("");
  const [draftTerm, setDraftTerm] = useState("");
  const [draftCategory, setDraftCategory] = useState<"mock" | "practice" | "past">("mock");
  const [draftQuestions, setDraftQuestions] = useState<ExamQuestionItem[]>([]);
  const [publishNow, setPublishNow] = useState(true);
  const [targetScope, setTargetScope] = useState<"all" | "class" | "student">(
    mode === "institution" ? "class" : "student"
  );
  const [targetClassId, setTargetClassId] = useState(classes[0]?.id || "all");
  const [targetStudentUid, setTargetStudentUid] = useState(students[0]?.uid || "");
  const [pacingMode, setPacingMode] = useState<"timed_cbt" | "ai_assisted">("timed_cbt");
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [fromLocal, setFromLocal] = useState(() => toDatetimeLocal(Date.now()));
  const [untilLocal, setUntilLocal] = useState(() =>
    toDatetimeLocal(Date.now() + 7 * 24 * 60 * 60 * 1000)
  );
  const [saving, setSaving] = useState(false);

  // Detail / Performance / Edit Modal state
  const [selectedScheduled, setSelectedScheduled] = useState<ScheduledExamItem | null>(null);
  const [selectedBank, setSelectedBank] = useState<ScopedExamBank | null>(null);
  const [detailTab, setDetailTab] = useState<"performance" | "edit" | "schedule">("performance");
  const [perfSearch, setPerfSearch] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const studentByUid = useMemo(() => {
    const map = new Map<string, ExamStudentOption>();
    students.forEach((s) => map.set(s.uid, s));
    return map;
  }, [students]);

  const availableSubjects = useMemo(() => {
    const set = new Set<string>();
    schoolSubjects.forEach((s) => s.trim() && set.add(s.trim()));
    classes.forEach((c) => (c.subjects || []).forEach((s) => s.trim() && set.add(s.trim())));
    students.forEach((st) => (st.subjects || []).forEach((s) => s.trim() && set.add(s.trim())));
    if (set.size === 0) DEFAULT_SUBJECTS.forEach((s) => set.add(s));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [schoolSubjects, classes, students]);

  useEffect(() => {
    if (!weakStudentUid && students.length > 0) setWeakStudentUid(students[0].uid);
    if (!targetStudentUid && students.length > 0) setTargetStudentUid(students[0].uid);
    if (classes.length > 0 && (targetClassId === "all" || !classes.some((c) => c.id === targetClassId))) {
      setTargetClassId(classes[0].id);
    }
  }, [students, classes, weakStudentUid, targetStudentUid, targetClassId]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (mode === "institution" && institutionId) {
        const [b, s] = await Promise.all([
          fetchInstitutionExamBanks(institutionId),
          fetchInstitutionScheduledExams(institutionId),
        ]);
        setBanks(b);
        setScheduledExams(s);
      } else if (mode === "parent") {
        const [b, s] = await Promise.all([
          fetchParentExamBanks(actorUid),
          fetchParentScheduledExams(actorUid),
        ]);
        setBanks(b);
        setScheduledExams(s);
      } else if (mode === "sponsor") {
        const [b, s] = await Promise.all([
          fetchSponsorExamBanks(actorUid),
          fetchSponsorScheduledExams(actorUid),
        ]);
        setBanks(b);
        setScheduledExams(s);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [actorUid, institutionId, mode]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Fetch weak topics when Weakness method is selected
  useEffect(() => {
    if (!createOpen || createMethod !== "weakness" || !weakStudentUid) return;
    let cancelled = false;
    setLoadingWeaknesses(true);
    setWeakTopics([]);
    setSelectedWeakKeys([]);
    (async () => {
      try {
        let list: WeakTopicEntry[] = [];
        if (mode === "sponsor") {
          const res = await fetchSponsorBeneficiaryWeaknesses(weakStudentUid);
          list = res.weaknesses || [];
        } else {
          const res = await fetchStudentStrengthsAndWeaknesses(weakStudentUid);
          list = (res.weaknesses || []).map((w) => ({
            subject: w.subject,
            topic: w.topic,
            scorePercent: Math.round(w.scorePercent ?? 40),
          }));
        }
        if (!cancelled) {
          setWeakTopics(list);
          if (list.length > 0) {
            setSelectedWeakKeys(list.slice(0, 6).map((w) => `${w.subject}::${w.topic}`));
            setAiSubject(list[0].subject);
          }
        }
      } catch {
        if (!cancelled) setWeakTopics([]);
      } finally {
        if (!cancelled) setLoadingWeaknesses(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [createOpen, createMethod, weakStudentUid, mode]);

  const kpis = useMemo(() => {
    let totalSubs = 0;
    let scoreSum = 0;
    scheduledExams.forEach((ex) => {
      Object.values(ex.submissions || {}).forEach((sub) => {
        totalSubs += 1;
        scoreSum += sub.scorePercent || 0;
      });
    });
    return {
      publishedCount: scheduledExams.length,
      bankCount: banks.length,
      totalSubmissions: totalSubs,
      avgScore: totalSubs > 0 ? Math.round(scoreSum / totalSubs) : null,
    };
  }, [scheduledExams, banks]);

  const subjectFilterOptions = useMemo(() => {
    const s = new Set<string>();
    scheduledExams.forEach((e) => s.add(e.subject));
    banks.forEach((b) => s.add(b.subject));
    return Array.from(s).sort((a, b) => a.localeCompare(b));
  }, [scheduledExams, banks]);

  const filteredScheduled = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scheduledExams.filter((ex) => {
      if (subjectFilter !== "all" && ex.subject !== subjectFilter) return false;
      if (!q) return true;
      return (
        ex.title.toLowerCase().includes(q) ||
        ex.subject.toLowerCase().includes(q) ||
        (ex.targetClassName || "").toLowerCase().includes(q)
      );
    });
  }, [scheduledExams, searchQuery, subjectFilter]);

  const filteredBanks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return banks.filter((b) => {
      if (subjectFilter !== "all" && b.subject !== subjectFilter) return false;
      if (!q) return true;
      return b.title.toLowerCase().includes(q) || b.subject.toLowerCase().includes(q);
    });
  }, [banks, searchQuery, subjectFilter]);

  function openCreateModal(method: ExamCreateMethod = "ai") {
    setCreateMethod(method);
    setCreateStep("source");
    setModalError(null);
    setDraftQuestions([]);
    setDraftTitle("");
    setAiFocusTopics("");
    setRawPaperText("");
    setFromLocal(toDatetimeLocal(Date.now()));
    setUntilLocal(toDatetimeLocal(Date.now() + 7 * 24 * 60 * 60 * 1000));
    setDurationMinutes(30);
    setPacingMode("timed_cbt");
    setPublishNow(students.length > 0);
    if (method === "weakness") {
      setTargetScope("student");
      if (weakStudentUid) setTargetStudentUid(weakStudentUid);
    } else if (mode === "institution") {
      setTargetScope(classes.length > 0 ? "class" : "all");
    } else if (mode === "parent") {
      setTargetScope(students.length > 0 ? "student" : "all");
    } else {
      setTargetScope("all");
    }
    setCreateOpen(true);
  }

  function openScheduledDetail(ex: ScheduledExamItem, startTab: "performance" | "edit" = "performance") {
    setSelectedBank(null);
    setSelectedScheduled(ex);
    setDraftTitle(ex.title);
    setDraftSubject(ex.subject);
    setDraftTerm(ex.term || "Assessment");
    setDraftCategory(
      ex.category === "past" ? "past" : ex.category === "practice" ? "practice" : "mock"
    );
    setDraftQuestions(JSON.parse(JSON.stringify(ex.questions || [])));
    setDurationMinutes(ex.durationMinutes || 30);
    setPacingMode(ex.pacingMode || "timed_cbt");
    setFromLocal(toDatetimeLocal(ex.availableFromMs || Date.now()));
    setUntilLocal(toDatetimeLocal(ex.availableUntilMs || Date.now() + 7 * 24 * 60 * 60 * 1000));
    setDetailTab(startTab);
    setPerfSearch("");
    setConfirmDelete(false);
    setModalError(null);
  }

  function openBankDetail(bank: ScopedExamBank, startTab: "edit" | "schedule" = "edit") {
    setSelectedScheduled(null);
    setSelectedBank(bank);
    setDraftTitle(bank.title);
    setDraftSubject(bank.subject);
    setDraftTerm(bank.term || "Assessment");
    setDraftCategory(bank.category || "mock");
    setDraftQuestions(JSON.parse(JSON.stringify(bank.questions || [])));
    setDurationMinutes(Math.max(15, Math.min(120, Math.round((bank.questions.length || 15) * 1.5))));
    setPacingMode("timed_cbt");
    setFromLocal(toDatetimeLocal(Date.now()));
    setUntilLocal(toDatetimeLocal(Date.now() + 7 * 24 * 60 * 60 * 1000));
    setDetailTab(startTab);
    setConfirmDelete(false);
    setModalError(null);
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setExtractingFile(true);
    setModalError(null);
    try {
      if (file.type === "text/plain" || file.name.endsWith(".txt") || file.name.endsWith(".csv")) {
        const txt = await file.text();
        setRawPaperText(txt.slice(0, 22000));
      } else {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        let binary = "";
        for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
        const base64 = btoa(binary);
        const fn = callCloudFunction<
          { fileBase64: string; fileName: string; mimeType: string },
          { text: string }
        >("extractStudyDocumentText");
        const res = await fn({
          fileBase64: base64,
          fileName: file.name,
          mimeType: file.type || "application/pdf",
        });
        setRawPaperText((res.data?.text || "").slice(0, 22000));
      }
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Could not read exam paper file.");
    } finally {
      setExtractingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleGenerateDraft() {
    setModalError(null);
    const subj = aiSubject.trim() || "Mathematics";

    if (createMethod === "manual") {
      setDraftTitle(`${subj} Assessment`);
      setDraftSubject(subj);
      setDraftTerm("Assessment");
      setDraftQuestions([createBlankQuestion(1, subj), createBlankQuestion(2, subj)]);
      setCreateStep("editor");
      return;
    }

    setGenerating(true);
    try {
      if (createMethod === "upload") {
        if (rawPaperText.trim().length < 25) {
          throw new Error("Upload a document or paste at least one exam question.");
        }
        const parsed = await callParseExamPaper({
          rawText: rawPaperText.trim(),
          subject: subj,
          term: draftTerm,
          category: draftCategory,
        });
        if (parsed.length === 0) {
          throw new Error("No structured questions could be parsed from the text.");
        }
        setDraftTitle(`${subj} Uploaded Exam`);
        setDraftSubject(subj);
        setDraftQuestions(parsed);
        setCreateStep("editor");
        return;
      }

      if (createMethod === "weakness") {
        const targetSt = students.find((s) => s.uid === weakStudentUid);
        const chosen = weakTopics.filter((w) => selectedWeakKeys.includes(`${w.subject}::${w.topic}`));
        const manualTopics = aiFocusTopics
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean);
        const combinedTopics = [...chosen.map((c) => `${c.subject}: ${c.topic}`), ...manualTopics];
        if (combinedTopics.length === 0) {
          throw new Error("Select at least one weak topic or enter focus topics.");
        }
        const effectiveSubject = chosen[0]?.subject || subj;
        const res = await callGenerateCustomExam({
          drillKind: "weakness",
          subject: effectiveSubject,
          level: targetSt?.level || aiLevel,
          examLabel: `${effectiveSubject} Weakness Remediation (${targetSt?.fullName || "Learner"})`,
          topics: combinedTopics,
          difficulty: aiDifficulty,
          questionType: aiQuestionType,
          count: aiCount,
        });
        setDraftTitle(
          `${effectiveSubject} Remediation — ${targetSt?.fullName || "Learner"}`
        );
        setDraftSubject(effectiveSubject);
        setDraftTerm("Remediation Drill");
        setDraftQuestions(res.questions);
        setTargetScope("student");
        if (weakStudentUid) setTargetStudentUid(weakStudentUid);
        setCreateStep("editor");
        return;
      }

      // Standard AI Generate
      const topicList = aiFocusTopics
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      const res = await callGenerateCustomExam({
        drillKind: mode === "parent" ? "parent_ai" : "custom",
        subject: subj,
        level: aiLevel,
        examLabel: `${subj} ${aiLevel} Exam`,
        topics: topicList.length > 0 ? topicList : undefined,
        difficulty: aiDifficulty,
        questionType: aiQuestionType,
        count: aiCount,
      });
      setDraftTitle(`${subj} ${aiLevel} Assessment`);
      setDraftSubject(subj);
      setDraftQuestions(res.questions);
      setCreateStep("editor");
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Could not generate exam draft.");
    } finally {
      setGenerating(false);
    }
  }

  // Question list mutation helpers
  function updateQuestion(idx: number, patch: Partial<ExamQuestionItem>) {
    setDraftQuestions((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], ...patch };
      return next;
    });
  }

  function updateOption(qIdx: number, optIdx: number, value: string) {
    setDraftQuestions((prev) => {
      const next = [...prev];
      const opts = [...(next[qIdx].options || ["", "", "", ""])];
      opts[optIdx] = value;
      next[qIdx] = { ...next[qIdx], options: opts };
      return next;
    });
  }

  function addQuestion() {
    setDraftQuestions((prev) => [
      ...prev,
      createBlankQuestion(prev.length + 1, draftSubject || aiSubject || "General"),
    ]);
  }

  function removeQuestion(idx: number) {
    setDraftQuestions((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSaveNewExam() {
    if (!draftTitle.trim() || !draftSubject.trim()) {
      setModalError("Title and subject are required.");
      return;
    }
    const validQs = draftQuestions.filter((q) => q.question.trim().length > 3);
    if (validQs.length === 0) {
      setModalError("Add at least one complete question before saving.");
      return;
    }

    setSaving(true);
    setModalError(null);
    try {
      const bankRes = await callSaveScopedExamBank({
        scope: mode,
        institutionId: mode === "institution" ? institutionId : undefined,
        childUids: mode === "parent" ? students.map((s) => s.uid) : undefined,
        beneficiaryUids: mode === "sponsor" ? students.map((s) => s.uid) : undefined,
        classId: mode === "institution" && targetScope === "class" ? targetClassId : "all",
        title: draftTitle.trim(),
        subject: draftSubject.trim(),
        term: draftTerm.trim(),
        category: draftCategory,
        level: aiLevel,
        questions: validQs,
      });

      let pubText = `Saved "${draftTitle.trim()}" to Exam Bank (${validQs.length} questions).`;
      if (publishNow && students.length > 0) {
        const pubRes = await callPublishScheduledExam({
          sourceType: mode,
          institutionId: mode === "institution" ? institutionId : undefined,
          title: draftTitle.trim(),
          subject: draftSubject.trim(),
          term: draftTerm.trim(),
          category: draftCategory,
          bankId: bankRes.bankId,
          targetScope,
          targetClassId: mode === "institution" && targetScope === "class" ? targetClassId : null,
          targetStudentUid: targetScope === "student" ? targetStudentUid : null,
          availableFromIso: new Date(fromLocal).toISOString(),
          availableUntilIso: new Date(untilLocal).toISOString(),
          pacingMode,
          allowAiTools: pacingMode === "ai_assisted",
          durationMinutes,
          questionCount: validQs.length,
          questions: validQs,
        });
        pubText = `Published "${draftTitle.trim()}" to ${pubRes.targetCount} learner${
          pubRes.targetCount === 1 ? "" : "s"
        }.`;
      }

      setCreateOpen(false);
      setBanner({ type: "ok", text: pubText });
      await loadData();
      onRefreshParent?.();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Could not save exam.");
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdateSelectedScheduled() {
    if (!selectedScheduled) return;
    const validQs = draftQuestions.filter((q) => q.question.trim().length > 3);
    if (!draftTitle.trim() || !draftSubject.trim()) {
      setModalError("Title and subject are required.");
      return;
    }
    setSaving(true);
    setModalError(null);
    try {
      await callPublishScheduledExam({
        scheduledExamId: selectedScheduled.id,
        sourceType: mode,
        institutionId: mode === "institution" ? institutionId : undefined,
        title: draftTitle.trim(),
        subject: draftSubject.trim(),
        term: draftTerm.trim(),
        category: draftCategory,
        bankId: selectedScheduled.bankId || null,
        targetScope: selectedScheduled.targetScope,
        targetClassId: selectedScheduled.targetClassId || null,
        targetStudentUid: selectedScheduled.targetUids[0] || null,
        availableFromIso: new Date(fromLocal).toISOString(),
        availableUntilIso: new Date(untilLocal).toISOString(),
        pacingMode,
        allowAiTools: pacingMode === "ai_assisted",
        durationMinutes,
        questionCount: validQs.length || selectedScheduled.questionCount,
        questions: validQs,
      });
      setBanner({ type: "ok", text: `Updated "${draftTitle.trim()}".` });
      setSelectedScheduled(null);
      await loadData();
      onRefreshParent?.();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Could not update exam.");
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdateSelectedBank() {
    if (!selectedBank) return;
    const validQs = draftQuestions.filter((q) => q.question.trim().length > 3);
    if (validQs.length === 0) {
      setModalError("At least one question is required.");
      return;
    }
    setSaving(true);
    setModalError(null);
    try {
      await callSaveScopedExamBank({
        scope: mode,
        institutionId: mode === "institution" ? institutionId : undefined,
        bankId: selectedBank.id,
        childUids: mode === "parent" ? students.map((s) => s.uid) : undefined,
        beneficiaryUids: mode === "sponsor" ? students.map((s) => s.uid) : undefined,
        title: draftTitle.trim(),
        subject: draftSubject.trim(),
        term: draftTerm.trim(),
        category: draftCategory,
        level: selectedBank.level,
        questions: validQs,
      });
      setBanner({ type: "ok", text: `Saved updates to "${draftTitle.trim()}".` });
      setSelectedBank(null);
      await loadData();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Could not save exam bank.");
    } finally {
      setSaving(false);
    }
  }

  async function handlePublishFromSelectedBank() {
    if (!selectedBank) return;
    setSaving(true);
    setModalError(null);
    try {
      const validQs = draftQuestions.filter((q) => q.question.trim().length > 3);
      const res = await callPublishScheduledExam({
        sourceType: mode,
        institutionId: mode === "institution" ? institutionId : undefined,
        title: draftTitle.trim(),
        subject: draftSubject.trim(),
        term: draftTerm.trim(),
        category: draftCategory,
        bankId: selectedBank.id,
        targetScope,
        targetClassId: mode === "institution" && targetScope === "class" ? targetClassId : null,
        targetStudentUid: targetScope === "student" ? targetStudentUid : null,
        availableFromIso: new Date(fromLocal).toISOString(),
        availableUntilIso: new Date(untilLocal).toISOString(),
        pacingMode,
        allowAiTools: pacingMode === "ai_assisted",
        durationMinutes,
        questionCount: validQs.length,
        questions: validQs,
      });
      setBanner({
        type: "ok",
        text: `Published "${draftTitle.trim()}" to ${res.targetCount} learner${
          res.targetCount === 1 ? "" : "s"
        }.`,
      });
      setSelectedBank(null);
      setActiveTab("scheduled");
      await loadData();
      onRefreshParent?.();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Could not publish exam.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteCurrent() {
    setSaving(true);
    setModalError(null);
    try {
      if (selectedScheduled) {
        await deleteScheduledExamDoc(selectedScheduled.id);
        setSelectedScheduled(null);
        setBanner({ type: "ok", text: "Scheduled exam deleted." });
      } else if (selectedBank) {
        await deleteScopedExamBank(mode, selectedBank.id, institutionId);
        setSelectedBank(null);
        setBanner({ type: "ok", text: "Exam bank deleted." });
      }
      await loadData();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Could not delete.");
    } finally {
      setSaving(false);
    }
  }

  // Performance rows for selectedScheduled
  const performanceRows = useMemo(() => {
    if (!selectedScheduled) return [];
    const uidSet = new Set<string>([
      ...(selectedScheduled.targetUids || []),
      ...Object.keys(selectedScheduled.submissions || {}),
    ]);
    const rows = Array.from(uidSet).map((uid) => {
      const st = studentByUid.get(uid);
      const sub = selectedScheduled.submissions?.[uid] || null;
      return {
        uid,
        name: st?.fullName || `Learner (${uid.slice(0, 6)})`,
        meta: st?.className || st?.level || st?.subtitle || "",
        submitted: Boolean(sub),
        score: sub?.score ?? null,
        total: sub?.total ?? selectedScheduled.questionCount,
        scorePercent: sub ? Math.round(sub.scorePercent) : null,
        elapsedSeconds: sub?.elapsedSeconds,
        completedAtMs: sub?.completedAtMs || 0,
      };
    });
    rows.sort((a, b) => {
      if (a.submitted !== b.submitted) return a.submitted ? -1 : 1;
      return (b.scorePercent ?? -1) - (a.scorePercent ?? -1);
    });
    const q = perfSearch.trim().toLowerCase();
    return q
      ? rows.filter(
          (r) => r.name.toLowerCase().includes(q) || r.meta.toLowerCase().includes(q)
        )
      : rows;
  }, [selectedScheduled, studentByUid, perfSearch]);

  const performanceStats = useMemo(() => {
    const submitted = performanceRows.filter((r) => r.submitted && r.scorePercent !== null);
    const pcts = submitted.map((r) => r.scorePercent as number);
    return {
      submittedCount: submitted.length,
      pendingCount: performanceRows.length - submitted.length,
      avg: pcts.length > 0 ? Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length) : null,
      highest: pcts.length > 0 ? Math.max(...pcts) : null,
      lowest: pcts.length > 0 ? Math.min(...pcts) : null,
    };
  }, [performanceRows]);

  function exportPerformanceCsv() {
    if (!selectedScheduled) return;
    const header = ["Learner", "Class / Stage", "Status", "Score", "Total", "Percent (%)", "Time Taken"];
    const rows = performanceRows.map((r) => [
      r.name,
      r.meta,
      r.submitted ? "Submitted" : "Pending",
      r.score ?? "-",
      r.total,
      r.scorePercent !== null ? r.scorePercent : "-",
      formatDurationSeconds(r.elapsedSeconds),
    ]);
    const csv = [header, ...rows]
      .map((line) => line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${selectedScheduled.title.replace(/[^a-z0-9]+/gi, "_")}_performance.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      {banner && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm ${
            banner.type === "ok"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              : "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
          }`}
        >
          <span className="flex items-center gap-2 font-medium">
            {banner.type === "ok" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            )}
            {banner.text}
          </span>
          <button type="button" onClick={() => setBanner(null)} className="rounded-lg p-1 hover:bg-muted">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-full min-w-0 sm:w-auto sm:min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search exams..."
              className="w-full rounded-xl border border-border bg-card py-2 pl-9 pr-3 text-sm text-foreground focus:outline-none focus:border-primary"
            />
          </div>
          {subjectFilterOptions.length > 0 && (
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground focus:outline-none focus:border-primary"
            >
              <option value="all">All Subjects</option>
              {subjectFilterOptions.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          {extraHeaderActions}
          <button
            type="button"
            onClick={() => openCreateModal("weakness")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-brand/35 bg-brand-light px-3.5 py-2 text-xs font-semibold text-brand hover:bg-brand-light"
          >
            <Target className="h-3.5 w-3.5" />
            Weakness Exam
          </button>
          <button
            type="button"
            onClick={() => openCreateModal("ai")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-sm hover:opacity-90"
          >
            <Plus className="h-4 w-4" />
            Create Exam
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-border bg-card p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
            <span>Published Exams</span>
            <CalendarClock className="h-4 w-4 text-primary" />
          </div>
          <div className="mt-2 text-2xl font-bold text-foreground">{kpis.publishedCount}</div>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
            <span>Saved Exam Banks</span>
            <ClipboardList className="h-4 w-4 text-indigo-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-foreground">{kpis.bankCount}</div>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
            <span>Total Submissions</span>
            <Users className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-foreground">{kpis.totalSubmissions}</div>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
            <span>Average Score</span>
            <Award className="h-4 w-4 text-brand" />
          </div>
          <div className="mt-2 text-2xl font-bold text-foreground">
            {kpis.avgScore !== null ? `${kpis.avgScore}%` : "—"}
          </div>
        </div>
      </div>

      {/* Tab Switcher */}
      <div className="inline-flex rounded-xl border border-border bg-card p-1">
        <button
          type="button"
          onClick={() => setActiveTab("scheduled")}
          className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
            activeTab === "scheduled"
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Published Exams ({filteredScheduled.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("banks")}
          className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
            activeTab === "banks"
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Exam Bank Library ({filteredBanks.length})
        </button>
      </div>

      {/* Main Content */}
      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-border bg-card py-16">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      ) : activeTab === "scheduled" ? (
        filteredScheduled.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card px-6 py-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <ClipboardList className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-base font-bold text-foreground">No Published Exams Yet</h3>
            <p className="mt-1 max-w-md text-sm text-muted-foreground">
              Generate an AI exam, target a learner&apos;s weak topics, or upload a paper — review &amp; edit every question before publishing.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => openCreateModal("ai")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
              >
                <Layers className="h-3.5 w-3.5" />
                Create Exam with AI
              </button>
              <button
                type="button"
                onClick={() => openCreateModal("weakness")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted"
              >
                <Target className="h-3.5 w-3.5 text-brand" />
                Weakness Exam
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredScheduled.map((ex) => {
              const subs = Object.values(ex.submissions || {});
              const avgPct =
                subs.length > 0
                  ? Math.round(subs.reduce((acc, s) => acc + (s.scorePercent || 0), 0) / subs.length)
                  : null;
              const isLive = Date.now() <= ex.availableUntilMs;
              return (
                <div
                  key={ex.id}
                  onClick={() => openScheduledDetail(ex, "performance")}
                  className="group cursor-pointer rounded-2xl border border-border bg-card p-5 transition hover:border-primary/50 hover:shadow-md"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                        {ex.subject}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
                          isLive
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {isLive ? "Active" : "Closed"}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openScheduledDetail(ex, "edit");
                      }}
                      className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                      title="Edit Exam"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                  </div>

                  <h3 className="mt-2.5 line-clamp-1 text-base font-bold text-foreground group-hover:text-primary">
                    {ex.title}
                  </h3>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span>{ex.targetClassName || "Assigned"}</span>
                    <span>·</span>
                    <span>{ex.questionCount} Qs</span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {ex.durationMinutes}m
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl border border-border bg-background p-3">
                    <div>
                      <div className="text-xs text-muted-foreground">Submissions</div>
                      <div className="text-sm font-bold text-foreground">
                        {subs.length} / {Math.max(ex.targetCount, ex.targetUids.length)}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">Avg Score</div>
                      <div className="text-sm font-bold text-foreground">
                        {avgPct !== null ? `${avgPct}%` : "—"}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between text-xs font-semibold text-primary">
                    <span className="inline-flex items-center gap-1">
                      <BarChart3 className="h-3.5 w-3.5" />
                      View Performance
                    </span>
                    <span className="text-muted-foreground">
                      Due {new Date(ex.availableUntilMs).toLocaleDateString("en-NG", { month: "short", day: "numeric" })}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : filteredBanks.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card px-6 py-14 text-center">
          <p className="text-sm text-muted-foreground">
            No saved exam banks yet. Create an exam to save reusable question papers.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredBanks.map((bank) => (
            <div
              key={bank.id}
              onClick={() => openBankDetail(bank, "edit")}
              className="group cursor-pointer rounded-2xl border border-border bg-card p-5 transition hover:border-primary/50 hover:shadow-md"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="rounded-md bg-indigo-500/15 px-2 py-0.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                  {bank.subject}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openBankDetail(bank, "edit");
                    }}
                    className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                    title="Edit Bank"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openBankDetail(bank, "schedule");
                    }}
                    className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-primary"
                    title="Schedule Exam"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <h3 className="mt-2.5 line-clamp-1 text-base font-bold text-foreground group-hover:text-primary">
                {bank.title}
              </h3>
              <div className="mt-1 text-xs text-muted-foreground">
                {bank.questionCount} questions · {bank.questionFormat} · {bank.term}
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-xs font-semibold text-primary">
                <span>View &amp; Edit Questions</span>
                <span>Schedule</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ==================== MODAL 1: CREATE EXAM (2-STEP) ==================== */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
            <div className="flex items-center justify-between border-b border-border px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-foreground">
                  {createStep === "source" ? "Create Exam" : "Review & Edit Exam Questions"}
                </h2>
                <p className="text-xs text-muted-foreground">
                  {createStep === "source"
                    ? "Step 1 of 2 · Generate with AI, target learner weaknesses, or upload a paper"
                    : "Step 2 of 2 · Modify questions, answers, and schedule settings before posting"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5">
              {modalError && (
                <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  {modalError}
                </div>
              )}

              {createStep === "source" ? (
                <div className="space-y-5">
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {(
                      [
                        { id: "ai", label: "AI Generate", icon: Layers },
                        { id: "weakness", label: "Student Weakness", icon: Target },
                        { id: "upload", label: "Upload Paper", icon: FileUp },
                        { id: "manual", label: "Manual Builder", icon: Edit3 },
                      ] as const
                    ).map((m) => {
                      const Icon = m.icon;
                      const active = createMethod === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setCreateMethod(m.id);
                            setModalError(null);
                          }}
                          className={`flex flex-col items-center gap-1.5 rounded-xl border p-3 text-xs font-semibold transition ${
                            active
                              ? "border-primary bg-primary/10 text-primary"
                              : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground"
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                          <span>{m.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {createMethod === "weakness" ? (
                    <div className="space-y-4">
                      <div>
                        <label className="mb-1.5 block text-xs font-semibold text-foreground">
                          Select Learner
                        </label>
                        <select
                          value={weakStudentUid}
                          onChange={(e) => setWeakStudentUid(e.target.value)}
                          className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground"
                        >
                          {students.length === 0 && <option value="">No learners available</option>}
                          {students.map((st) => (
                            <option key={st.uid} value={st.uid}>
                              {st.fullName}
                              {st.className ? ` (${st.className})` : st.level ? ` (${st.level})` : ""}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="rounded-xl border border-border bg-background p-4">
                        <div className="mb-2 flex items-center justify-between">
                          <span className="text-xs font-semibold text-foreground">
                            Recorded Weak Topics
                          </span>
                          {weakTopics.length > 0 && (
                            <span className="text-xs text-muted-foreground">
                              {selectedWeakKeys.length} selected
                            </span>
                          )}
                        </div>
                        {loadingWeaknesses ? (
                          <div className="flex items-center gap-2 py-3 text-xs text-muted-foreground">
                            <Loader2 className="h-4 w-4 animate-spin text-primary" />
                            Loading weakness profile...
                          </div>
                        ) : weakTopics.length === 0 ? (
                          <p className="text-xs text-muted-foreground">
                            No CBT weak topics detected yet for this learner. Enter focus topics below to generate a diagnostic test.
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-2">
                            {weakTopics.map((w) => {
                              const key = `${w.subject}::${w.topic}`;
                              const checked = selectedWeakKeys.includes(key);
                              return (
                                <button
                                  key={key}
                                  type="button"
                                  onClick={() =>
                                    setSelectedWeakKeys((prev) =>
                                      prev.includes(key)
                                        ? prev.filter((k) => k !== key)
                                        : [...prev, key]
                                    )
                                  }
                                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                                    checked
                                      ? "border-brand bg-brand-light text-brand"
                                      : "border-border bg-card text-muted-foreground hover:text-foreground"
                                  }`}
                                >
                                  {w.subject}: {w.topic} ({w.scorePercent}%)
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-foreground">
                            Questions
                          </label>
                          <select
                            value={aiCount}
                            onChange={(e) => setAiCount(Number(e.target.value))}
                            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                          >
                            {[5, 10, 15, 20, 30].map((n) => (
                              <option key={n} value={n}>
                                {n} Questions
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-foreground">
                            Question Type
                          </label>
                          <select
                            value={aiQuestionType}
                            onChange={(e) => setAiQuestionType(e.target.value as typeof aiQuestionType)}
                            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                          >
                            <option value="MCQ">Multiple Choice (MCQ)</option>
                            <option value="Theory">Theory / Essay</option>
                            <option value="all">Mixed (MCQ + Theory)</option>
                          </select>
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-foreground">
                            Difficulty
                          </label>
                          <select
                            value={aiDifficulty}
                            onChange={(e) => setAiDifficulty(e.target.value as typeof aiDifficulty)}
                            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                          >
                            <option value="easy">Foundational</option>
                            <option value="medium">Exam Standard</option>
                            <option value="hard">Challenge</option>
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-foreground">
                          Additional Focus Topics (Optional, comma-separated)
                        </label>
                        <input
                          value={aiFocusTopics}
                          onChange={(e) => setAiFocusTopics(e.target.value)}
                          placeholder="e.g. Quadratic Equations, Trigonometry"
                          className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-foreground">
                            Subject *
                          </label>
                          <input
                            list="exam-subject-list"
                            value={aiSubject}
                            onChange={(e) => setAiSubject(e.target.value)}
                            placeholder="Select or type subject"
                            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-foreground">
                            Level / Exam Standard
                          </label>
                          <select
                            value={aiLevel}
                            onChange={(e) => setAiLevel(e.target.value)}
                            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                          >
                            <option value="">Select level</option>
                            {LEVEL_OPTIONS.map((lv) => (
                              <option key={lv} value={lv}>
                                {lv}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-foreground">
                            Questions
                          </label>
                          <select
                            value={aiCount}
                            onChange={(e) => setAiCount(Number(e.target.value))}
                            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                          >
                            {[5, 10, 15, 20, 30, 40].map((n) => (
                              <option key={n} value={n}>
                                {n} Questions
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {createMethod === "ai" && (
                        <>
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div>
                              <label className="mb-1 block text-xs font-semibold text-foreground">
                                Question Format
                              </label>
                              <select
                                value={aiQuestionType}
                                onChange={(e) =>
                                  setAiQuestionType(e.target.value as typeof aiQuestionType)
                                }
                                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                              >
                                <option value="MCQ">Multiple Choice (MCQ)</option>
                                <option value="Theory">Theory / Essay</option>
                                <option value="all">Mixed (MCQ + Theory)</option>
                              </select>
                            </div>
                            <div>
                              <label className="mb-1 block text-xs font-semibold text-foreground">
                                Difficulty
                              </label>
                              <select
                                value={aiDifficulty}
                                onChange={(e) =>
                                  setAiDifficulty(e.target.value as typeof aiDifficulty)
                                }
                                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                              >
                                <option value="easy">Foundational</option>
                                <option value="medium">Exam Standard</option>
                                <option value="hard">Challenge</option>
                              </select>
                            </div>
                          </div>
                          <div>
                            <label className="mb-1 block text-xs font-semibold text-foreground">
                              Specific Topics (Optional, comma-separated)
                            </label>
                            <input
                              value={aiFocusTopics}
                              onChange={(e) => setAiFocusTopics(e.target.value)}
                              placeholder="e.g. Organic Chemistry, Electrolysis, Stoichiometry"
                              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                            />
                          </div>
                        </>
                      )}

                      {createMethod === "upload" && (
                        <div className="space-y-3">
                          <div className="flex items-center justify-between rounded-xl border border-dashed border-border bg-background p-4">
                            <span className="text-xs text-muted-foreground">
                              Upload PDF, DOCX, TXT, or CSV question paper.
                            </span>
                            <input
                              ref={fileInputRef}
                              type="file"
                              accept=".pdf,.docx,.txt,.csv"
                              onChange={handleFileUpload}
                              className="hidden"
                            />
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              disabled={extractingFile}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground hover:bg-muted"
                            >
                              {extractingFile ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <FileUp className="h-3.5 w-3.5" />
                              )}
                              Upload File
                            </button>
                          </div>
                          <textarea
                            rows={6}
                            value={rawPaperText}
                            onChange={(e) => setRawPaperText(e.target.value)}
                            placeholder="Or paste exam questions here..."
                            className="w-full rounded-xl border border-border bg-background p-3 text-sm text-foreground"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  <datalist id="exam-subject-list">
                    {availableSubjects.map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                </div>
              ) : (
                /* STEP 2: FULL EDITABLE EXAM QUESTIONS & SCHEDULE SETTINGS */
                <div className="space-y-5">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-foreground">
                        Exam Title *
                      </label>
                      <input
                        value={draftTitle}
                        onChange={(e) => setDraftTitle(e.target.value)}
                        className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-foreground">
                        Subject *
                      </label>
                      <input
                        value={draftSubject}
                        onChange={(e) => setDraftSubject(e.target.value)}
                        className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-foreground">
                        Term / Label
                      </label>
                      <input
                        value={draftTerm}
                        onChange={(e) => setDraftTerm(e.target.value)}
                        className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                      />
                    </div>
                  </div>

                  {/* Editable Question List */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                        Questions ({draftQuestions.length})
                      </span>
                      <button
                        type="button"
                        onClick={addQuestion}
                        className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-semibold text-foreground hover:bg-muted"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Question
                      </button>
                    </div>

                    <div className="space-y-3">
                      {draftQuestions.map((q, qIdx) => (
                        <div
                          key={q.id || qIdx}
                          className="rounded-xl border border-border bg-background p-4 space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-primary">Q{qIdx + 1}</span>
                            <div className="flex items-center gap-2">
                              <input
                                value={q.topic || ""}
                                onChange={(e) => updateQuestion(qIdx, { topic: e.target.value })}
                                placeholder="Topic tag"
                                className="w-40 rounded-lg border border-border bg-card px-2 py-1 text-xs text-foreground"
                              />
                              <select
                                value={q.type}
                                onChange={(e) =>
                                  updateQuestion(qIdx, {
                                    type: e.target.value === "theory" ? "theory" : "mcq",
                                  })
                                }
                                className="rounded-lg border border-border bg-card px-2 py-1 text-xs text-foreground"
                              >
                                <option value="mcq">MCQ</option>
                                <option value="theory">Theory</option>
                              </select>
                              <button
                                type="button"
                                onClick={() => removeQuestion(qIdx)}
                                className="rounded p-1 text-muted-foreground hover:text-rose-500"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          <textarea
                            rows={2}
                            value={q.question}
                            onChange={(e) => updateQuestion(qIdx, { question: e.target.value })}
                            placeholder="Enter question text..."
                            className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground"
                          />

                          {q.type === "mcq" && (
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              {["A", "B", "C", "D"].map((letter, optIdx) => (
                                <div key={letter} className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => updateQuestion(qIdx, { correctAnswer: letter })}
                                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                                      q.correctAnswer.toUpperCase() === letter
                                        ? "bg-emerald-600 text-white"
                                        : "border border-border bg-card text-muted-foreground"
                                    }`}
                                    title="Mark as correct answer"
                                  >
                                    {letter}
                                  </button>
                                  <input
                                    value={q.options?.[optIdx] || ""}
                                    onChange={(e) => updateOption(qIdx, optIdx, e.target.value)}
                                    placeholder={`Option ${letter}`}
                                    className="flex-1 rounded-lg border border-border bg-card px-2.5 py-1 text-xs text-foreground"
                                  />
                                </div>
                              ))}
                            </div>
                          )}

                          <input
                            value={q.explanation || ""}
                            onChange={(e) => updateQuestion(qIdx, { explanation: e.target.value })}
                            placeholder={
                              q.type === "theory"
                                ? "Marking guide / model answer..."
                                : "Answer explanation (shown after submission)..."
                            }
                            className="w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-muted-foreground"
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Schedule / Publish Controls */}
                  <div className="rounded-xl border border-border bg-background p-4 space-y-3">
                    <label className="flex items-center gap-2 text-xs font-bold text-foreground">
                      <input
                        type="checkbox"
                        checked={publishNow}
                        onChange={(e) => setPublishNow(e.target.checked)}
                        className="rounded border-border"
                      />
                      Publish &amp; schedule immediately to learners
                    </label>

                    {publishNow && (
                      <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                        <select
                          value={targetScope}
                          onChange={(e) => setTargetScope(e.target.value as typeof targetScope)}
                          className="rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground"
                        >
                          {mode === "institution" && <option value="class">Specific Class</option>}
                          <option value="all">
                            {mode === "institution"
                              ? "All Active Students"
                              : mode === "parent"
                                ? "All Linked Children"
                                : "All Sponsored Scholars"}
                          </option>
                          <option value="student">
                            {mode === "parent"
                              ? "Specific Child"
                              : mode === "sponsor"
                                ? "Specific Scholar"
                                : "Specific Student"}
                          </option>
                        </select>

                        {targetScope === "class" && mode === "institution" && (
                          <select
                            value={targetClassId}
                            onChange={(e) => setTargetClassId(e.target.value)}
                            className="rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground"
                          >
                            {classes.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        )}

                        {targetScope === "student" && (
                          <select
                            value={targetStudentUid}
                            onChange={(e) => setTargetStudentUid(e.target.value)}
                            className="rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground"
                          >
                            {students.map((st) => (
                              <option key={st.uid} value={st.uid}>
                                {st.fullName}
                              </option>
                            ))}
                          </select>
                        )}

                        <select
                          value={pacingMode}
                          onChange={(e) => setPacingMode(e.target.value as typeof pacingMode)}
                          className="rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground"
                        >
                          <option value="timed_cbt">Strict Timed CBT</option>
                          <option value="ai_assisted">AI-Assisted Practice</option>
                        </select>

                        <div className="flex items-center gap-2">
                          <label className="text-xs text-muted-foreground">Duration (mins)</label>
                          <input
                            type="number"
                            min={5}
                            max={240}
                            value={durationMinutes}
                            onChange={(e) => setDurationMinutes(Number(e.target.value) || 30)}
                            className="w-24 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground"
                          />
                        </div>

                        <div>
                          <label className="mb-1 block text-xs text-muted-foreground">Opens</label>
                          <input
                            type="datetime-local"
                            value={fromLocal}
                            onChange={(e) => setFromLocal(e.target.value)}
                            className="w-full rounded-xl border border-border bg-card px-3 py-1.5 text-xs text-foreground"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs text-muted-foreground">Closes</label>
                          <input
                            type="datetime-local"
                            value={untilLocal}
                            onChange={(e) => setUntilLocal(e.target.value)}
                            className="w-full rounded-xl border border-border bg-card px-3 py-1.5 text-xs text-foreground"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-border px-6 py-4">
              {createStep === "editor" ? (
                <button
                  type="button"
                  onClick={() => setCreateStep("source")}
                  className="rounded-xl border border-border px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted"
                >
                  Back
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-xl border border-border px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted"
                >
                  Cancel
                </button>
              )}

              {createStep === "source" ? (
                <button
                  type="button"
                  onClick={() => void handleGenerateDraft()}
                  disabled={generating}
                  className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  {generating ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Layers className="h-4 w-4" />
                  )}
                  {createMethod === "manual"
                    ? "Open Question Editor"
                    : generating
                      ? "Generating Editable Exam..."
                      : "Generate Editable Exam"}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleSaveNewExam()}
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  {saving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  {publishNow ? "Save & Publish Exam" : "Save to Exam Bank"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL 2: EXAM PERFORMANCE & EDIT MODAL ==================== */}
      {(selectedScheduled || selectedBank) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-foreground">{draftTitle}</h2>
                <p className="text-xs text-muted-foreground">
                  {draftSubject} · {draftQuestions.length} questions
                  {selectedScheduled ? ` · ${selectedScheduled.targetClassName || "Published"}` : " · Exam Bank"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-xl border border-border bg-background p-1">
                  {selectedScheduled && (
                    <button
                      type="button"
                      onClick={() => setDetailTab("performance")}
                      className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                        detailTab === "performance"
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground"
                      }`}
                    >
                      Student Performance
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDetailTab("edit")}
                    className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                      detailTab === "edit"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground"
                    }`}
                  >
                    View &amp; Edit Exam
                  </button>
                  {selectedBank && (
                    <button
                      type="button"
                      onClick={() => setDetailTab("schedule")}
                      className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                        detailTab === "schedule"
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground"
                      }`}
                    >
                      Schedule &amp; Assign
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedScheduled(null);
                    setSelectedBank(null);
                  }}
                  className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5">
              {modalError && (
                <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                  {modalError}
                </div>
              )}

              {/* STUDENT PERFORMANCE TAB */}
              {selectedScheduled && detailTab === "performance" && (
                <div className="space-y-5">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-xl border border-border bg-background p-3.5">
                      <div className="text-xs font-semibold text-muted-foreground">Submitted</div>
                      <div className="mt-1 text-xl font-bold text-emerald-600 dark:text-emerald-400">
                        {performanceStats.submittedCount}
                      </div>
                    </div>
                    <div className="rounded-xl border border-border bg-background p-3.5">
                      <div className="text-xs font-semibold text-muted-foreground">Pending</div>
                      <div className="mt-1 text-xl font-bold text-brand">
                        {performanceStats.pendingCount}
                      </div>
                    </div>
                    <div className="rounded-xl border border-border bg-background p-3.5">
                      <div className="text-xs font-semibold text-muted-foreground">Cohort Avg</div>
                      <div className="mt-1 text-xl font-bold text-foreground">
                        {performanceStats.avg !== null ? `${performanceStats.avg}%` : "—"}
                      </div>
                    </div>
                    <div className="rounded-xl border border-border bg-background p-3.5">
                      <div className="text-xs font-semibold text-muted-foreground">High / Low</div>
                      <div className="mt-1 text-xl font-bold text-foreground">
                        {performanceStats.highest !== null
                          ? `${performanceStats.highest}% / ${performanceStats.lowest}%`
                          : "—"}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="relative w-full min-w-0 sm:w-auto sm:min-w-[220px]">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <input
                        value={perfSearch}
                        onChange={(e) => setPerfSearch(e.target.value)}
                        placeholder="Filter learners..."
                        className="w-full rounded-xl border border-border bg-background py-1.5 pl-9 pr-3 text-xs text-foreground"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={exportPerformanceCsv}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export CSV
                    </button>
                  </div>

                  <div className="overflow-hidden rounded-xl border border-border">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-border bg-muted/40 font-semibold uppercase tracking-wide text-muted-foreground">
                          <tr>
                            <th className="px-4 py-2.5">Learner</th>
                            <th className="px-4 py-2.5">Status</th>
                            <th className="px-4 py-2.5">Score</th>
                            <th className="px-4 py-2.5">Performance</th>
                            <th className="px-4 py-2.5">Time Taken</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border bg-card">
                          {performanceRows.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                                No targeted learners found.
                              </td>
                            </tr>
                          ) : (
                            performanceRows.map((row) => (
                              <tr key={row.uid}>
                                <td className="px-4 py-3">
                                  <div className="font-semibold text-foreground">{row.name}</div>
                                  {row.meta && (
                                    <div className="text-xs text-muted-foreground">{row.meta}</div>
                                  )}
                                </td>
                                <td className="px-4 py-3">
                                  <span
                                    className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                                      row.submitted
                                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                        : "bg-brand-light text-brand"
                                    }`}
                                  >
                                    {row.submitted ? "Submitted" : "Pending"}
                                  </span>
                                </td>
                                <td className="px-4 py-3 font-semibold text-foreground">
                                  {row.submitted ? `${row.score} / ${row.total}` : "—"}
                                </td>
                                <td className="px-4 py-3">
                                  {row.scorePercent !== null ? (
                                    <div className="flex items-center gap-2">
                                      <div className="h-2 w-20 overflow-hidden rounded-full bg-muted">
                                        <div
                                          className={`h-full rounded-full ${
                                            row.scorePercent >= 70
                                              ? "bg-emerald-500"
                                              : row.scorePercent >= 50
                                                ? "bg-brand"
                                                : "bg-rose-500"
                                          }`}
                                          style={{ width: `${Math.min(100, row.scorePercent)}%` }}
                                        />
                                      </div>
                                      <span className="font-bold text-foreground">{row.scorePercent}%</span>
                                    </div>
                                  ) : (
                                    <span className="text-muted-foreground">—</span>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-muted-foreground">
                                  {formatDurationSeconds(row.elapsedSeconds)}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* VIEW & EDIT EXAM TAB */}
              {detailTab === "edit" && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <input
                      value={draftTitle}
                      onChange={(e) => setDraftTitle(e.target.value)}
                      placeholder="Exam Title"
                      className="rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                    />
                    <input
                      value={draftSubject}
                      onChange={(e) => setDraftSubject(e.target.value)}
                      placeholder="Subject"
                      className="rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                    />
                    <input
                      value={draftTerm}
                      onChange={(e) => setDraftTerm(e.target.value)}
                      placeholder="Term / Label"
                      className="rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                    />
                  </div>

                  {selectedScheduled && (
                    <div className="grid grid-cols-1 gap-3 rounded-xl border border-border bg-background p-3.5 sm:grid-cols-4">
                      <select
                        value={pacingMode}
                        onChange={(e) => setPacingMode(e.target.value as typeof pacingMode)}
                        className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground"
                      >
                        <option value="timed_cbt">Strict Timed CBT</option>
                        <option value="ai_assisted">AI-Assisted Practice</option>
                      </select>
                      <input
                        type="number"
                        min={5}
                        max={240}
                        value={durationMinutes}
                        onChange={(e) => setDurationMinutes(Number(e.target.value) || 30)}
                        className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground"
                        title="Duration (minutes)"
                      />
                      <input
                        type="datetime-local"
                        value={fromLocal}
                        onChange={(e) => setFromLocal(e.target.value)}
                        className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground"
                      />
                      <input
                        type="datetime-local"
                        value={untilLocal}
                        onChange={(e) => setUntilLocal(e.target.value)}
                        className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground"
                      />
                    </div>
                  )}

                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                      Questions ({draftQuestions.length})
                    </span>
                    <button
                      type="button"
                      onClick={addQuestion}
                      className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-semibold text-foreground hover:bg-muted"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Question
                    </button>
                  </div>

                  <div className="space-y-3">
                    {draftQuestions.map((q, qIdx) => (
                      <div key={q.id || qIdx} className="rounded-xl border border-border bg-background p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-primary">Q{qIdx + 1}</span>
                          <div className="flex items-center gap-2">
                            <input
                              value={q.topic || ""}
                              onChange={(e) => updateQuestion(qIdx, { topic: e.target.value })}
                              placeholder="Topic"
                              className="w-36 rounded-lg border border-border bg-card px-2 py-1 text-xs text-foreground"
                            />
                            <button
                              type="button"
                              onClick={() => removeQuestion(qIdx)}
                              className="rounded p-1 text-muted-foreground hover:text-rose-500"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                        <textarea
                          rows={2}
                          value={q.question}
                          onChange={(e) => updateQuestion(qIdx, { question: e.target.value })}
                          className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground"
                        />
                        {q.type === "mcq" && (
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {["A", "B", "C", "D"].map((letter, optIdx) => (
                              <div key={letter} className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => updateQuestion(qIdx, { correctAnswer: letter })}
                                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                                    q.correctAnswer.toUpperCase() === letter
                                      ? "bg-emerald-600 text-white"
                                      : "border border-border bg-card text-muted-foreground"
                                  }`}
                                >
                                  {letter}
                                </button>
                                <input
                                  value={q.options?.[optIdx] || ""}
                                  onChange={(e) => updateOption(qIdx, optIdx, e.target.value)}
                                  className="flex-1 rounded-lg border border-border bg-card px-2.5 py-1 text-xs text-foreground"
                                />
                              </div>
                            ))}
                          </div>
                        )}
                        <input
                          value={q.explanation || ""}
                          onChange={(e) => updateQuestion(qIdx, { explanation: e.target.value })}
                          placeholder="Explanation / marking scheme"
                          className="w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-muted-foreground"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* SCHEDULE FROM BANK TAB */}
              {selectedBank && detailTab === "schedule" && (
                <div className="space-y-4 rounded-xl border border-border bg-background p-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <select
                      value={targetScope}
                      onChange={(e) => setTargetScope(e.target.value as typeof targetScope)}
                      className="rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground"
                    >
                      {mode === "institution" && <option value="class">Specific Class</option>}
                      <option value="all">
                        {mode === "institution"
                          ? "All Active Students"
                          : mode === "parent"
                            ? "All Linked Children"
                            : "All Sponsored Scholars"}
                      </option>
                      <option value="student">
                        {mode === "parent"
                          ? "Specific Child"
                          : mode === "sponsor"
                            ? "Specific Scholar"
                            : "Specific Student"}
                      </option>
                    </select>

                    {targetScope === "class" && mode === "institution" && (
                      <select
                        value={targetClassId}
                        onChange={(e) => setTargetClassId(e.target.value)}
                        className="rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground"
                      >
                        {classes.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    )}

                    {targetScope === "student" && (
                      <select
                        value={targetStudentUid}
                        onChange={(e) => setTargetStudentUid(e.target.value)}
                        className="rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground"
                      >
                        {students.map((st) => (
                          <option key={st.uid} value={st.uid}>
                            {st.fullName}
                          </option>
                        ))}
                      </select>
                    )}

                    <select
                      value={pacingMode}
                      onChange={(e) => setPacingMode(e.target.value as typeof pacingMode)}
                      className="rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground"
                    >
                      <option value="timed_cbt">Strict Timed CBT</option>
                      <option value="ai_assisted">AI-Assisted Practice</option>
                    </select>

                    <div className="flex items-center gap-2">
                      <label className="text-xs text-muted-foreground">Duration (mins)</label>
                      <input
                        type="number"
                        min={5}
                        max={240}
                        value={durationMinutes}
                        onChange={(e) => setDurationMinutes(Number(e.target.value) || 30)}
                        className="w-24 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs text-muted-foreground">Opens</label>
                      <input
                        type="datetime-local"
                        value={fromLocal}
                        onChange={(e) => setFromLocal(e.target.value)}
                        className="w-full rounded-xl border border-border bg-card px-3 py-1.5 text-xs text-foreground"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs text-muted-foreground">Closes</label>
                      <input
                        type="datetime-local"
                        value={untilLocal}
                        onChange={(e) => setUntilLocal(e.target.value)}
                        className="w-full rounded-xl border border-border bg-card px-3 py-1.5 text-xs text-foreground"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-border px-6 py-4">
              <div>
                {confirmDelete ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleDeleteCurrent()}
                      disabled={saving}
                      className="rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="rounded-xl border border-border px-3 py-1.5 text-xs font-semibold text-foreground"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-500/10 dark:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedScheduled(null);
                    setSelectedBank(null);
                  }}
                  className="rounded-xl border border-border px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted"
                >
                  Close
                </button>
                {detailTab === "edit" && selectedScheduled && (
                  <button
                    type="button"
                    onClick={() => void handleUpdateSelectedScheduled()}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                  >
                    {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Save Exam Changes
                  </button>
                )}
                {detailTab === "edit" && selectedBank && (
                  <button
                    type="button"
                    onClick={() => void handleUpdateSelectedBank()}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                  >
                    {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Save Bank Changes
                  </button>
                )}
                {detailTab === "schedule" && selectedBank && (
                  <button
                    type="button"
                    onClick={() => void handlePublishFromSelectedBank()}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                  >
                    {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                    Publish Exam
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
