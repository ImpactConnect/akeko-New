"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileUp,
  Globe2,
  ImagePlus,
  Link2,
  Loader2,
  Plus,
  Send,
  ShieldCheck,
  Layers,
  Swords,
  Trash2,
  UploadCloud,
  Users,
  X,
} from "lucide-react";
import { getFirebaseStorage } from "@/lib/firebase/client";
import { ChallengeCommandStudio } from "@/components/exam/challenge-command-studio";
import type {
  InstitutionClass,
  InstitutionStudentMember,
} from "@/services/institution-web-service";
import {
  callParseExamPaper,
  callPublishScheduledExam,
  callSaveScopedExamBank,
  callSubmitSponsorQuestionPack,
  callVerifyAndTagBatch,
  fetchInstitutionExamBanks,
  fetchInstitutionScheduledExams,
  type ScheduledExamItem,
  type ScopedExamBank,
} from "@/services/exam-web-service";
import {
  MAX_STUDY_DOC_BYTES,
  uploadAndExtractStudyDocument,
} from "@/services/tutor-web-service";
import type { ExamQuestionItem } from "@/stores/use-exam-session-store";

const TERMS = ["First Term", "Second Term", "Third Term", "Mid-Term", "Mock / Revision"];
const CATEGORIES: Array<{ id: "past" | "practice" | "mock"; label: string }> = [
  { id: "past", label: "Past Questions" },
  { id: "practice", label: "Practice Questions" },
  { id: "mock", label: "Mock Exam" },
];

const CSV_TEMPLATE_CONTENT = [
  "question,optionA,optionB,optionC,optionD,correctAnswer,topic,type,passageTitle,passageText",
  `"Which organelle is responsible for ATP synthesis in eukaryotic cells?","Nucleus","Mitochondrion","Ribosome","Golgi apparatus","B","Cell Biology","MCQ","",""`,
  `"According to the passage, why did the river dry up during the third decade?","Deforestation upstream","Seasonal frost","Volcanic eruption","Dam construction","A","Reading Comprehension","MCQ","Passage I: The River Basin","For generations the river fed the valley until rapid logging upstream stripped the watershed of trees."`,
  `"Define osmosis and state two biological roles in plants.","","","","","Movement of water across a semi-permeable membrane from high to low water potential; turgidity and root absorption.","Transport in Plants","Theory","",""`,
].join("\n");

function parseCsvRows(raw: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    const next = raw[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && next === "\n") i++;
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

interface InstitutionExamManagerProps {
  uid: string;
  institutionId: string;
  classes: InstitutionClass[];
  students: InstitutionStudentMember[];
  preselectStudentUid?: string | null;
  preselectSubject?: string | null;
  preselectTitle?: string | null;
}

function toDatetimeLocalValue(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function InstitutionExamManager({
  uid,
  institutionId,
  classes,
  students,
  preselectStudentUid,
  preselectSubject,
  preselectTitle,
}: InstitutionExamManagerProps) {
  const [subTab, setSubTab] = useState<"schedule" | "bank" | "challenges">(
    preselectStudentUid ? "schedule" : "bank"
  );
  const [banks, setBanks] = useState<ScopedExamBank[]>([]);
  const [scheduled, setScheduled] = useState<ScheduledExamItem[]>([]);
  const [loading, setLoading] = useState(true);

  // ==================== EXAM BANK UPLOAD / CREATE STATE ====================
  const [bankTitle, setBankTitle] = useState("");
  const [bankSubject, setBankSubject] = useState("Mathematics");
  const [bankTerm, setBankTerm] = useState("First Term");
  const [bankCategory, setBankCategory] = useState<"past" | "practice" | "mock">("mock");
  const [bankLevel, setBankLevel] = useState(classes[0]?.level || "SS3");
  const [bankRawText, setBankRawText] = useState("");
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [draftQuestions, setDraftQuestions] = useState<ExamQuestionItem[]>([]);
  const [selectedDraftIds, setSelectedDraftIds] = useState<string[]>([]);
  const [verifyingBatch, setVerifyingBatch] = useState(false);
  const [submittingNational, setSubmittingNational] = useState(false);
  const [nationalBoardTarget, setNationalBoardTarget] = useState("WAEC");
  const [savingBank, setSavingBank] = useState(false);
  const [bankMsg, setBankMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const csvFileRef = useRef<HTMLInputElement | null>(null);

  // Visual Passage / Diagram Group Linker Modal state
  const [linkerOpen, setLinkerOpen] = useState(false);
  const [linkerType, setLinkerType] = useState<"passage" | "diagram" | "case_study">("passage");
  const [linkerTitle, setLinkerTitle] = useState("");
  const [linkerPassage, setLinkerPassage] = useState("");
  const [linkerImageUrl, setLinkerImageUrl] = useState("");
  const [uploadingDiagram, setUploadingDiagram] = useState(false);
  const diagramFileRef = useRef<HTMLInputElement | null>(null);

  // Manual single-question quick adder
  const [manualQ, setManualQ] = useState("");
  const [manualOptA, setManualOptA] = useState("");
  const [manualOptB, setManualOptB] = useState("");
  const [manualOptC, setManualOptC] = useState("");
  const [manualOptD, setManualOptD] = useState("");
  const [manualAnswer, setManualAnswer] = useState("A");
  const [manualTopic, setManualTopic] = useState("");

  // ==================== SCHEDULED EXAM FORM STATE ====================
  const [schedTitle, setSchedTitle] = useState(preselectTitle || "");
  const [schedSubject, setSchedSubject] = useState(preselectSubject || "Mathematics");
  const [schedSourceBankId, setSchedSourceBankId] = useState<string>("");
  const [schedBoardFallback, setSchedBoardFallback] = useState("JAMB");
  const [schedQCount, setSchedQCount] = useState(20);
  const [schedTargetScope, setSchedTargetScope] = useState<"all" | "class" | "student">(
    preselectStudentUid ? "student" : "class"
  );
  const [schedClassId, setSchedClassId] = useState(classes[0]?.id || "all");
  const [schedStudentUid, setSchedStudentUid] = useState(
    preselectStudentUid || students[0]?.uid || ""
  );
  const [schedPacing, setSchedPacing] = useState<"timed_cbt" | "ai_assisted">("timed_cbt");
  const [schedDuration, setSchedDuration] = useState(40);
  const [schedFrom, setSchedFrom] = useState(() => toDatetimeLocalValue(Date.now()));
  const [schedUntil, setSchedUntil] = useState(() =>
    toDatetimeLocalValue(Date.now() + 7 * 24 * 60 * 60 * 1000)
  );
  const [publishing, setPublishing] = useState(false);
  const [schedMsg, setSchedMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    if (preselectStudentUid) {
      setSubTab("schedule");
      setSchedTargetScope("student");
      setSchedStudentUid(preselectStudentUid);
    }
    if (preselectSubject) setSchedSubject(preselectSubject);
    if (preselectTitle) setSchedTitle(preselectTitle);
  }, [preselectStudentUid, preselectSubject, preselectTitle]);

  const loadExamPortalData = useCallback(async () => {
    setLoading(true);
    try {
      const [bList, sList] = await Promise.all([
        fetchInstitutionExamBanks(institutionId),
        fetchInstitutionScheduledExams(institutionId),
      ]);
      setBanks(bList);
      setScheduled(sList);
    } finally {
      setLoading(false);
    }
  }, [institutionId]);

  useEffect(() => {
    void loadExamPortalData();
  }, [loadExamPortalData]);

  const handleUploadPaperFile = async (file: File) => {
    setBankMsg(null);
    if (file.size > MAX_STUDY_DOC_BYTES) {
      setBankMsg({
        type: "err",
        text: `File "${file.name}" exceeds the 5 MB maximum upload limit.`,
      });
      return;
    }
    setUploadedFileName(file.name);
    setExtracting(true);
    try {
      const res = await uploadAndExtractStudyDocument({
        uid,
        file,
        folderPrefix: `inst_exam_${institutionId}_${Date.now()}`,
      });
      setBankRawText(res.extractedText.slice(0, 18000));
      setBankMsg({
        type: "ok",
        text: `Extracted text from ${file.name}. Click "Parse into Questions" below to inspect before saving.`,
      });
    } catch (err) {
      setUploadedFileName(null);
      setBankMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Could not read file (max 5 MB).",
      });
    } finally {
      setExtracting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const handleParseRawPaper = async () => {
    if (!bankRawText.trim()) return;
    setParsing(true);
    setBankMsg(null);
    try {
      const parsed = await callParseExamPaper({
        rawText: bankRawText,
        subject: bankSubject,
        term: bankTerm,
        category: bankCategory,
      });
      setDraftQuestions((prev) => [...prev, ...parsed]);
      setBankMsg({
        type: "ok",
        text: `Parsed ${parsed.length} structured question(s). Review below and click Save to School Exam Bank.`,
      });
    } catch (err) {
      setBankMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to parse exam paper.",
      });
    } finally {
      setParsing(false);
    }
  };

  const handleAddManualQuestion = () => {
    if (!manualQ.trim()) return;
    const opts = [manualOptA, manualOptB, manualOptC, manualOptD]
      .map((s) => s.trim())
      .filter(Boolean);
    const isTheory = opts.length < 2;
    const item: ExamQuestionItem = {
      id: `manual_${Date.now()}_${draftQuestions.length + 1}`,
      questionNumber: draftQuestions.length + 1,
      question: manualQ.trim(),
      type: isTheory ? "theory" : "mcq",
      options: isTheory ? [] : opts,
      correctAnswer: manualAnswer.trim() || "A",
      topic: manualTopic.trim() || bankSubject,
      year: bankTerm,
    };
    setDraftQuestions((prev) => [...prev, item]);
    setManualQ("");
    setManualOptA("");
    setManualOptB("");
    setManualOptC("");
    setManualOptD("");
    setManualTopic("");
  };

  const handleDownloadCsvTemplate = () => {
    const blob = new Blob([CSV_TEMPLATE_CONTENT], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "akeko_exam_questions_template.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleImportCsvFile = async (file: File) => {
    setBankMsg(null);
    try {
      const text = await file.text();
      const rows = parseCsvRows(text);
      if (rows.length < 2) {
        setBankMsg({
          type: "err",
          text: "CSV needs a header row and at least one question row. Download the template to see the format.",
        });
        return;
      }
      const header = rows[0].map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ""));
      const col = (name: string, fallback: number) => {
        const idx = header.indexOf(name.toLowerCase());
        return idx >= 0 ? idx : fallback;
      };

      const qIdx = col("question", 0);
      const aIdx = col("optiona", 1);
      const bIdx = col("optionb", 2);
      const cIdx = col("optionc", 3);
      const dIdx = col("optiond", 4);
      const ansIdx = col("correctanswer", 5);
      const topicIdx = col("topic", 6);
      const typeIdx = col("type", 7);
      const pTitleIdx = col("passagetitle", 8);
      const pTextIdx = col("passagetext", 9);

      const imported: ExamQuestionItem[] = [];
      const groupBuckets = new Map<string, number[]>();

      rows.slice(1).forEach((r, idx) => {
        const qText = (r[qIdx] || "").trim();
        if (!qText) return;
        const opts = [r[aIdx], r[bIdx], r[cIdx], r[dIdx]]
          .map((o) => (o || "").trim())
          .filter(Boolean);
        const rawType = (r[typeIdx] || "").toLowerCase();
        const isTheory = rawType.includes("theory") || rawType.includes("essay") || opts.length < 2;
        const pTitle = (r[pTitleIdx] || "").trim();
        const pText = (r[pTextIdx] || "").trim();
        const item: ExamQuestionItem = {
          id: `csv_${Date.now()}_${idx + 1}`,
          questionNumber: draftQuestions.length + imported.length + 1,
          question: qText,
          type: isTheory ? "theory" : "mcq",
          options: isTheory ? [] : opts,
          correctAnswer: (r[ansIdx] || "").trim(),
          topic: (r[topicIdx] || "").trim() || bankSubject,
          year: bankTerm,
          passage: pText || undefined,
          stimulusTitle: pTitle || undefined,
          stimulusType: pText ? "passage" : undefined,
        };
        const outIdx = imported.length;
        imported.push(item);
        if (pText || pTitle) {
          const key = `${pTitle}::${pText.slice(0, 80)}`;
          const list = groupBuckets.get(key) || [];
          list.push(outIdx);
          groupBuckets.set(key, list);
        }
      });

      // Link CSV rows sharing the same passage into intact stimulus groups
      let gNum = 1;
      groupBuckets.forEach((indices) => {
        if (indices.length > 0) {
          const stimId = `csv_stim_${Date.now()}_${gNum++}`;
          indices.forEach((itemIdx, pos) => {
            imported[itemIdx].stimulusId = stimId;
            imported[itemIdx].groupIndex = pos + 1;
            imported[itemIdx].groupSize = indices.length;
          });
        }
      });

      if (imported.length === 0) {
        setBankMsg({ type: "err", text: "No valid question rows found in that CSV." });
        return;
      }
      setDraftQuestions((prev) => [...prev, ...imported]);
      setBankMsg({
        type: "ok",
        text: `Imported ${imported.length} question(s) from ${file.name}. Run "AI Verify & Auto-Tag" or link passages before saving.`,
      });
    } catch (err) {
      setBankMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Could not parse CSV file.",
      });
    } finally {
      if (csvFileRef.current) csvFileRef.current.value = "";
    }
  };

  const handleAiVerifyAndTag = async () => {
    if (draftQuestions.length === 0 || verifyingBatch) return;
    setVerifyingBatch(true);
    setBankMsg(null);
    try {
      const verified = await callVerifyAndTagBatch({
        subject: bankSubject.trim() || "General",
        questions: draftQuestions,
      });
      // Preserve stimulus links & IDs across AI verification
      const merged = draftQuestions.map((orig, i) => {
        const v = verified[i];
        if (!v) return orig;
        return {
          ...orig,
          correctAnswer: v.correctAnswer || orig.correctAnswer,
          topic: v.topic && v.topic.toLowerCase() !== "general" ? v.topic : orig.topic,
          explanation: v.explanation || orig.explanation,
        };
      });
      setDraftQuestions(merged);
      setBankMsg({
        type: "ok",
        text: `AI verified answer keys, syllabus topic tags & explanations across ${merged.length} staged question(s)!`,
      });
    } catch (err) {
      setBankMsg({
        type: "err",
        text: err instanceof Error ? err.message : "AI verification failed right now.",
      });
    } finally {
      setVerifyingBatch(false);
    }
  };

  const handleUploadDiagramForLinker = async (file: File) => {
    if (file.size > MAX_STUDY_DOC_BYTES) {
      setBankMsg({ type: "err", text: "Diagram image must be 5 MB or smaller." });
      return;
    }
    setUploadingDiagram(true);
    try {
      const storage = getFirebaseStorage();
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const storageRef = ref(
        storage,
        `institution_stimuli/${institutionId}/${Date.now()}_${safeName}`
      );
      await uploadBytes(storageRef, file);
      const url = await getDownloadURL(storageRef);
      setLinkerImageUrl(url);
    } catch (err) {
      setBankMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to upload diagram image.",
      });
    } finally {
      setUploadingDiagram(false);
      if (diagramFileRef.current) diagramFileRef.current.value = "";
    }
  };

  const handleApplyStimulusLink = () => {
    if (selectedDraftIds.length === 0) return;
    if (!linkerPassage.trim() && !linkerImageUrl.trim()) return;
    const stimId = `stim_${Date.now()}`;
    const selectedSet = new Set(selectedDraftIds);
    const orderedIds = draftQuestions.filter((q) => selectedSet.has(q.id)).map((q) => q.id);
    const groupSize = orderedIds.length;

    setDraftQuestions((prev) =>
      prev.map((q) => {
        const pos = orderedIds.indexOf(q.id);
        if (pos === -1) return q;
        return {
          ...q,
          stimulusId: stimId,
          stimulusType: linkerType,
          stimulusTitle:
            linkerTitle.trim() ||
            (linkerType === "diagram" ? "Shared Reference Diagram" : "Reading Passage"),
          passage: linkerPassage.trim() || q.passage,
          imageUrl: linkerImageUrl.trim() || q.imageUrl,
          groupIndex: pos + 1,
          groupSize,
        };
      })
    );
    setSelectedDraftIds([]);
    setLinkerOpen(false);
    setLinkerTitle("");
    setLinkerPassage("");
    setLinkerImageUrl("");
    setBankMsg({
      type: "ok",
      text: `Linked ${groupSize} question(s) to one intact ${linkerType} exhibit! They will never split during exams.`,
    });
  };

  const handleSubmitToNationalBank = async () => {
    if (!bankTitle.trim() || !bankSubject.trim() || draftQuestions.length === 0 || submittingNational) {
      setBankMsg({
        type: "err",
        text: "Provide a title, subject, and staged questions before submitting to the Akeko National Bank.",
      });
      return;
    }
    setSubmittingNational(true);
    setBankMsg(null);
    try {
      const stimuliMap = new Map<
        string,
        {
          id: string;
          stimulusType: "passage" | "diagram" | "case_study";
          title: string;
          passage?: string;
          mediaUrl?: string;
        }
      >();
      draftQuestions.forEach((q) => {
        if (q.stimulusId && !stimuliMap.has(q.stimulusId)) {
          stimuliMap.set(q.stimulusId, {
            id: q.stimulusId,
            stimulusType:
              q.stimulusType === "diagram" || q.stimulusType === "case_study"
                ? q.stimulusType
                : "passage",
            title: q.stimulusTitle || "Shared Exhibit",
            passage: q.passage,
            mediaUrl: q.imageUrl,
          });
        }
      });

      const res = await callSubmitSponsorQuestionPack({
        title: bankTitle.trim(),
        examType: nationalBoardTarget,
        subject: bankSubject.trim(),
        year: String(new Date().getFullYear()),
        institutionId,
        publishDirect: false,
        stimuli: Array.from(stimuliMap.values()),
        questions: draftQuestions,
      });

      setBankMsg({
        type: "ok",
        text: `Submitted ${draftQuestions.length} question(s) (${res.status}) to the Akeko National ${nationalBoardTarget} Bank for QA verification!`,
      });
    } catch (err) {
      setBankMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Could not submit pack to National Bank.",
      });
    } finally {
      setSubmittingNational(false);
    }
  };

  const handleSaveSchoolBank = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bankTitle.trim() || !bankSubject.trim() || draftQuestions.length === 0) {
      setBankMsg({
        type: "err",
        text: "Provide a title, subject, and at least one parsed or manually added question.",
      });
      return;
    }
    setSavingBank(true);
    setBankMsg(null);
    try {
      const res = await callSaveScopedExamBank({
        scope: "institution",
        institutionId,
        title: bankTitle.trim(),
        subject: bankSubject.trim(),
        term: bankTerm,
        category: bankCategory,
        level: bankLevel,
        questions: draftQuestions,
      });
      setBankMsg({
        type: "ok",
        text: `Saved "${bankTitle.trim()}" (${res.questionCount} Qs) to your School Exam Bank! Students can now select it under Exam Board.`,
      });
      setBankTitle("");
      setBankRawText("");
      setUploadedFileName(null);
      setDraftQuestions([]);
      await loadExamPortalData();
    } catch (err) {
      setBankMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Could not save school exam bank.",
      });
    } finally {
      setSavingBank(false);
    }
  };

  const handlePublishScheduled = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedTitle.trim() || !schedSubject.trim()) return;
    setPublishing(true);
    setSchedMsg(null);
    try {
      const chosenBank = banks.find((b) => b.id === schedSourceBankId) || null;
      const res = await callPublishScheduledExam({
        sourceType: "institution",
        institutionId,
        title: schedTitle.trim(),
        subject: chosenBank ? chosenBank.subject : schedSubject.trim(),
        term: chosenBank?.term || bankTerm,
        category: chosenBank?.category || "mock",
        bankId: chosenBank?.id || null,
        examBoardSource: chosenBank ? "CUSTOM_BANK" : schedBoardFallback,
        targetScope: schedTargetScope,
        targetClassId: schedTargetScope === "class" ? schedClassId : null,
        targetStudentUid: schedTargetScope === "student" ? schedStudentUid : null,
        availableFromIso: new Date(schedFrom).toISOString(),
        availableUntilIso: new Date(schedUntil).toISOString(),
        pacingMode: schedPacing,
        allowAiTools: schedPacing === "ai_assisted",
        durationMinutes: schedDuration,
        questionCount: chosenBank ? chosenBank.questionCount : schedQCount,
      });
      setSchedMsg({
        type: "ok",
        text: `Scheduled "${schedTitle.trim()}" and notified ${res.targetCount} student(s) on their Dashboard & Exam Prep page!`,
      });
      setSchedTitle("");
      await loadExamPortalData();
    } catch (err) {
      setSchedMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to schedule exam.",
      });
    } finally {
      setPublishing(false);
    }
  };

  const activeStudents = students.filter((s) => s.status !== "removed");

  return (
    <div className="space-y-6">
      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-border bg-card p-1 shadow-xs">
          <button
            type="button"
            onClick={() => setSubTab("bank")}
            className={`rounded-lg px-4 py-2 text-xs font-bold transition ${
              subTab === "bank"
                ? "bg-emerald-700 text-white"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Upload School Exam Bank ({banks.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("schedule")}
            className={`rounded-lg px-4 py-2 text-xs font-bold transition ${
              subTab === "schedule"
                ? "bg-emerald-700 text-white"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Schedule Timed / AI-Assisted Exam ({scheduled.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("challenges")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold transition ${
              subTab === "challenges"
                ? "bg-indigo-600 text-white"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Swords className="h-3.5 w-3.5" /> Peer &amp; Class Challenges
          </button>
        </div>
        <span className="text-xs text-muted-foreground">
          Uploaded banks appear automatically in every enrolled student&apos;s Exam Board selector.
        </span>
      </div>

      {/* ==================== TAB A: SCHOOL EXAM BANK UPLOAD & LIBRARY ==================== */}
      {subTab === "bank" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleSaveSchoolBank}
            className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-sm lg:col-span-7"
          >
            <div>
              <h2 className="text-sm font-bold text-foreground">
                Upload School Past / Practice / Mock Exam Questions
              </h2>
              <p className="text-xs text-muted-foreground">
                Upload a PDF/DOCX/Photo exam paper (max 5 MB), paste text, or add questions
                manually — tagged by Subject, Term, and Category.
              </p>
            </div>

            {bankMsg && (
              <div
                className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                  bankMsg.type === "ok"
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300"
                    : "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400"
                }`}
              >
                {bankMsg.type === "ok" ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0" />
                )}
                <span>{bankMsg.text}</span>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-foreground/85">Exam Title *</label>
                <input
                  required
                  value={bankTitle}
                  onChange={(e) => setBankTitle(e.target.value)}
                  placeholder="e.g. SS3 1st Term Physics Mock 2026"
                  className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-xs text-foreground"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-foreground/85">Subject *</label>
                <input
                  required
                  value={bankSubject}
                  onChange={(e) => setBankSubject(e.target.value)}
                  placeholder="e.g. Physics"
                  className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-xs text-foreground"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-foreground/85">Term *</label>
                <select
                  value={bankTerm}
                  onChange={(e) => setBankTerm(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-xs text-foreground"
                >
                  {TERMS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-foreground/85">Category *</label>
                <select
                  value={bankCategory}
                  onChange={(e) =>
                    setBankCategory(e.target.value as "past" | "practice" | "mock")
                  }
                  className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-xs text-foreground"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-foreground/85">Class / Level</label>
                <input
                  value={bankLevel}
                  onChange={(e) => setBankLevel(e.target.value)}
                  placeholder="e.g. SS3"
                  className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-xs text-foreground"
                />
              </div>
            </div>

            {/* File Upload Dropzone (5 MB) */}
            <div>
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-foreground/85">
                  Step 1: Ingest Questions (CSV Bulk, PDF/DOCX/Photo, or Paste)
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleDownloadCsvTemplate}
                    className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/40 px-2 py-0.5 text-xs font-bold text-foreground/85 hover:bg-muted"
                  >
                    <Download className="h-3 w-3" /> CSV Template
                  </button>
                  <input
                    ref={csvFileRef}
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleImportCsvFile(f);
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => csvFileRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-xs font-bold text-emerald-600 dark:text-emerald-300 hover:bg-emerald-100"
                  >
                    <FileSpreadsheet className="h-3 w-3" /> Import CSV
                  </button>
                  <span className="rounded bg-brand-light px-2 py-0.5 text-xs font-bold text-brand">
                    Max: 5 MB
                  </span>
                </div>
              </div>
              <input
                ref={fileRef}
                type="file"
                accept=".pdf,.docx,.txt,.md,image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleUploadPaperFile(f);
                }}
              />
              <button
                type="button"
                disabled={extracting}
                onClick={() => fileRef.current?.click()}
                className="flex w-full items-center justify-between gap-2 rounded-xl border-2 border-dashed border-emerald-300 bg-emerald-500/10 px-3.5 py-2.5 text-left text-xs transition hover:border-emerald-500"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {extracting ? (
                    <Loader2 className="h-4 w-4 animate-spin text-emerald-700" />
                  ) : (
                    <UploadCloud className="h-4 w-4 text-emerald-700" />
                  )}
                  <span className="truncate font-semibold text-foreground">
                    {extracting
                      ? `Reading ${uploadedFileName}...`
                      : uploadedFileName
                        ? `Loaded: ${uploadedFileName}`
                        : "Click to upload exam paper or paste questions below"}
                  </span>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-xs font-bold text-white">
                  <FileUp className="h-3 w-3" /> Browse
                </span>
              </button>

              <textarea
                rows={4}
                value={bankRawText}
                onChange={(e) => setBankRawText(e.target.value)}
                placeholder="Paste raw numbered exam questions with options A-D and answers here, then click Parse into Questions..."
                className="mt-2 w-full rounded-xl border border-border px-3 py-2 text-xs text-foreground"
              />
              <div className="mt-2 flex justify-end">
                <button
                  type="button"
                  disabled={parsing || bankRawText.trim().length < 20}
                  onClick={() => void handleParseRawPaper()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-brand/90 disabled:opacity-40"
                >
                  {parsing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Layers className="h-3.5 w-3.5" />
                  )}
                  {parsing ? "Parsing Questions..." : "Parse into Structured Questions"}
                </button>
              </div>
            </div>

            {/* Manual Single Question Adder */}
            <div className="rounded-xl border border-border bg-muted/40 p-3.5 space-y-2.5">
              <p className="text-xs font-bold text-foreground">Or Add a Question Manually</p>
              <input
                value={manualQ}
                onChange={(e) => setManualQ(e.target.value)}
                placeholder="Question prompt..."
                className="w-full rounded-lg border border-border bg-card px-3 py-1.5 text-xs text-foreground"
              />
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  value={manualOptA}
                  onChange={(e) => setManualOptA(e.target.value)}
                  placeholder="Option A (leave blank for Theory)"
                  className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground"
                />
                <input
                  value={manualOptB}
                  onChange={(e) => setManualOptB(e.target.value)}
                  placeholder="Option B"
                  className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground"
                />
                <input
                  value={manualOptC}
                  onChange={(e) => setManualOptC(e.target.value)}
                  placeholder="Option C"
                  className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground"
                />
                <input
                  value={manualOptD}
                  onChange={(e) => setManualOptD(e.target.value)}
                  placeholder="Option D"
                  className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={manualAnswer}
                  onChange={(e) => setManualAnswer(e.target.value)}
                  placeholder="Correct (A/B/C/D or Marking Guide)"
                  className="flex-1 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground"
                />
                <input
                  value={manualTopic}
                  onChange={(e) => setManualTopic(e.target.value)}
                  placeholder="Topic tag"
                  className="w-36 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground"
                />
                <button
                  type="button"
                  onClick={handleAddManualQuestion}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white"
                >
                  <Plus className="h-3.5 w-3.5" /> Add
                </button>
              </div>
            </div>

            {/* Step 2: Staging Review Table with Quality Badges, AI Verifier & Passage/Diagram Linker */}
            {draftQuestions.length > 0 && (
              <div className="space-y-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-emerald-600 dark:text-emerald-300">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={
                        draftQuestions.length > 0 &&
                        selectedDraftIds.length === draftQuestions.length
                      }
                      onChange={(e) =>
                        setSelectedDraftIds(
                          e.target.checked ? draftQuestions.map((q) => q.id) : []
                        )
                      }
                      className="accent-emerald-700"
                    />
                    <span>Step 2: Staging Review ({draftQuestions.length} questions)</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={verifyingBatch}
                      onClick={() => void handleAiVerifyAndTag()}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-40"
                    >
                      {verifyingBatch ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <ShieldCheck className="h-3 w-3" />
                      )}
                      {verifyingBatch ? "Verifying..." : "AI Verify Keys & Tag Topics"}
                    </button>
                    <button
                      type="button"
                      disabled={selectedDraftIds.length === 0}
                      onClick={() => setLinkerOpen(true)}
                      className="inline-flex items-center gap-1 rounded-lg border border-cyan-300 bg-cyan-50 px-2.5 py-1 text-xs font-bold text-cyan-800 hover:bg-cyan-100 disabled:opacity-40"
                    >
                      <Link2 className="h-3 w-3" />
                      Link Passage / Diagram ({selectedDraftIds.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDraftQuestions([]);
                        setSelectedDraftIds([]);
                      }}
                      className="text-xs font-semibold text-rose-600 hover:underline"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
                  {draftQuestions.map((q, idx) => {
                    const isMcq = !q.type.toLowerCase().includes("theory") && q.options.length >= 2;
                    const missingKey = isMcq && !/^[A-E]/i.test((q.correctAnswer || "").trim());
                    const genericTopic =
                      !q.topic || q.topic.trim().toLowerCase() === "general";
                    const checked = selectedDraftIds.includes(q.id);
                    return (
                      <div
                        key={q.id}
                        className={`flex items-start gap-2 rounded-lg border bg-card p-2.5 text-xs ${
                          checked ? "border-cyan-500 ring-1 ring-cyan-200" : "border-border"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedDraftIds((prev) =>
                              prev.includes(q.id)
                                ? prev.filter((id) => id !== q.id)
                                : [...prev, q.id]
                            )
                          }
                          className="mt-0.5 accent-cyan-600"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="font-semibold text-foreground">
                            {idx + 1}. {q.question}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5 text-xs">
                            <span className="rounded bg-muted px-1.5 py-0.5 font-bold uppercase text-foreground/85">
                              {q.type}
                            </span>
                            {missingKey ? (
                              <span className="inline-flex items-center gap-0.5 rounded bg-rose-100 px-1.5 py-0.5 font-bold text-rose-600 dark:text-rose-400">
                                <AlertTriangle className="h-2.5 w-2.5" /> Missing Key
                              </span>
                            ) : (
                              <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-bold text-emerald-600 dark:text-emerald-300">
                                Key: {q.correctAnswer || "Rubric"}
                              </span>
                            )}
                            {genericTopic ? (
                              <span className="inline-flex items-center gap-0.5 rounded bg-brand-light px-1.5 py-0.5 font-bold text-brand">
                                <AlertTriangle className="h-2.5 w-2.5" /> Needs Topic
                              </span>
                            ) : (
                              <span className="rounded bg-indigo-500/10 px-1.5 py-0.5 font-semibold text-indigo-700">
                                {q.topic}
                              </span>
                            )}
                            {q.stimulusId && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-cyan-100 px-1.5 py-0.5 font-bold text-cyan-800">
                                <Link2 className="h-2.5 w-2.5" />
                                {q.stimulusTitle || "Exhibit"} (Q{q.groupIndex || 1}/
                                {q.groupSize || 1})
                              </span>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setDraftQuestions((prev) => prev.filter((item) => item.id !== q.id));
                            setSelectedDraftIds((prev) => prev.filter((id) => id !== q.id));
                          }}
                          className="text-muted-foreground hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Step 3: Publish to School Bank OR Contribute to Akeko National Bank */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="submit"
                disabled={savingBank || draftQuestions.length === 0 || !bankTitle.trim()}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-40"
              >
                {savingBank ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <BookOpen className="h-3.5 w-3.5" />
                )}
                Step 3: Save to School Exam Bank
              </button>

              <div className="flex items-center gap-1.5">
                <select
                  value={nationalBoardTarget}
                  onChange={(e) => setNationalBoardTarget(e.target.value)}
                  className="rounded-lg border border-border bg-muted/40 px-2 py-2 text-xs font-bold text-foreground/85"
                >
                  <option value="WAEC">WAEC</option>
                  <option value="JAMB">JAMB</option>
                  <option value="NECO">NECO</option>
                  <option value="BECE">BECE</option>
                </select>
                <button
                  type="button"
                  disabled={submittingNational || draftQuestions.length === 0 || !bankTitle.trim()}
                  onClick={() => void handleSubmitToNationalBank()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3.5 py-2 text-xs font-bold text-indigo-600 dark:text-indigo-300 hover:bg-indigo-100 disabled:opacity-40"
                >
                  {submittingNational ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Globe2 className="h-3.5 w-3.5" />
                  )}
                  Contribute to Akeko Bank
                </button>
              </div>
            </div>
          </form>

          {/* Right Column: Saved School Banks */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-sm lg:col-span-5">
            <h2 className="text-sm font-bold text-foreground">
              Uploaded School Exam Banks ({banks.length})
            </h2>
            <p className="text-xs text-muted-foreground">
              Available to students under Exam Board &amp; ready to schedule anytime.
            </p>
            <div className="mt-4 max-h-[520px] space-y-2.5 overflow-y-auto pr-1">
              {loading ? (
                <div className="h-24 animate-pulse rounded-xl bg-muted" />
              ) : banks.length === 0 ? (
                <p className="rounded-xl bg-muted/40 p-6 text-center text-xs text-muted-foreground">
                  No school exam banks uploaded yet. Upload your first paper on the left!
                </p>
              ) : (
                banks.map((b) => (
                  <div
                    key={b.id}
                    className="rounded-xl border border-border bg-muted/40 p-3.5 text-xs space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-bold text-foreground">{b.title}</span>
                      <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold uppercase text-emerald-600 dark:text-emerald-300">
                        {b.category}
                      </span>
                    </div>
                    <p className="text-muted-foreground">
                      {b.subject} · {b.term} · {b.questionCount} Qs ({b.questionFormat})
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSchedSourceBankId(b.id);
                        setSchedSubject(b.subject);
                        setSchedTitle(b.title);
                        setSubTab("schedule");
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-700/10 px-2.5 py-1 text-xs font-bold text-emerald-600 dark:text-emerald-300 hover:bg-emerald-700 hover:text-white"
                    >
                      <CalendarClock className="h-3 w-3" /> Schedule This Paper →
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB C: INSTITUTION PEER & CLASS CHALLENGES STUDIO ==================== */}
      {subTab === "challenges" && (
        <ChallengeCommandStudio
          mode="institution"
          uid={uid}
          institutionId={institutionId}
          classes={classes}
          students={students}
          banks={banks}
        />
      )}

      {/* ==================== TAB B: SCHEDULE WINDOWED EXAM (CLASS OR INDIVIDUAL STUDENT) ==================== */}
      {subTab === "schedule" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handlePublishScheduled}
            className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-sm lg:col-span-7"
          >
            <div>
              <h2 className="text-sm font-bold text-foreground">
                Set Time-Framed Exam (Class or Specific Student)
              </h2>
              <p className="text-xs text-muted-foreground">
                Choose date duration, Timed CBT vs AI-Assisted mode, and notify students immediately
                on their Dashboard &amp; Exam Prep page.
              </p>
            </div>

            {schedMsg && (
              <div
                className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                  schedMsg.type === "ok"
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300"
                    : "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400"
                }`}
              >
                {schedMsg.type === "ok" ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0" />
                )}
                <span>{schedMsg.text}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-foreground/85">Exam Title *</label>
              <input
                required
                value={schedTitle}
                onChange={(e) => setSchedTitle(e.target.value)}
                placeholder="e.g. Week 5 First Term Chemistry CBT Mock"
                className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-xs text-foreground"
              />
            </div>

            {/* Target Scope: All / Class / Individual Student */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-foreground/85">Assign To *</label>
                <select
                  value={schedTargetScope}
                  onChange={(e) =>
                    setSchedTargetScope(e.target.value as "all" | "class" | "student")
                  }
                  className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-xs text-foreground"
                >
                  <option value="all">All Active Students ({activeStudents.length})</option>
                  <option value="class">Specific Class</option>
                  <option value="student">Specific Individual Student</option>
                </select>
              </div>

              {schedTargetScope === "class" && (
                <div>
                  <label className="block text-xs font-semibold text-foreground/85">
                    Select Class *
                  </label>
                  <select
                    value={schedClassId}
                    onChange={(e) => setSchedClassId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-xs text-foreground"
                  >
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {schedTargetScope === "student" && (
                <div>
                  <label className="block text-xs font-semibold text-foreground/85">
                    Select Individual Student *
                  </label>
                  <select
                    value={schedStudentUid}
                    onChange={(e) => setSchedStudentUid(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-xs text-foreground"
                  >
                    {activeStudents.map((s) => (
                      <option key={s.uid} value={s.uid}>
                        {s.fullName} {s.className ? `(${s.className})` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Question Source: School Bank OR National Past Questions */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-foreground/85">
                  Question Source
                </label>
                <select
                  value={schedSourceBankId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSchedSourceBankId(id);
                    const b = banks.find((item) => item.id === id);
                    if (b) setSchedSubject(b.subject);
                  }}
                  className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-xs text-foreground"
                >
                  <option value="">National Past Question Bank (JAMB/WAEC/NECO)</option>
                  {banks.map((b) => (
                    <option key={b.id} value={b.id}>
                      School Bank: {b.title} ({b.questionCount} Qs)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-foreground/85">Subject *</label>
                <input
                  required
                  disabled={Boolean(schedSourceBankId)}
                  value={schedSubject}
                  onChange={(e) => setSchedSubject(e.target.value)}
                  placeholder="e.g. Biology"
                  className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-xs text-foreground disabled:bg-muted/40"
                />
              </div>
            </div>

            {!schedSourceBankId && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-foreground/85">Exam Board</label>
                  <select
                    value={schedBoardFallback}
                    onChange={(e) => setSchedBoardFallback(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-xs text-foreground"
                  >
                    <option value="JAMB">JAMB</option>
                    <option value="WAEC">WAEC</option>
                    <option value="NECO">NECO</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-foreground/85">
                    Number of Questions
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={60}
                    value={schedQCount}
                    onChange={(e) => setSchedQCount(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-xs text-foreground"
                  />
                </div>
              </div>
            )}

            {/* Date Duration Window */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-foreground/85">
                  Available From *
                </label>
                <input
                  type="datetime-local"
                  required
                  value={schedFrom}
                  onChange={(e) => setSchedFrom(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-xs text-foreground"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-foreground/85">
                  Available Until (Deadline) *
                </label>
                <input
                  type="datetime-local"
                  required
                  value={schedUntil}
                  onChange={(e) => setSchedUntil(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-xs text-foreground"
                />
              </div>
            </div>

            {/* Pacing Mode: Timed CBT vs AI-Assisted */}
            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setSchedPacing("timed_cbt")}
                className={`rounded-xl border p-3 text-left text-xs transition ${
                  schedPacing === "timed_cbt"
                    ? "border-brand bg-brand-light"
                    : "border-border bg-card"
                }`}
              >
                <p className="font-bold text-foreground">Timed Exam (Strict CBT)</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Countdown + auto-submit. AI hints stay locked until finished.
                </p>
              </button>
              <button
                type="button"
                onClick={() => setSchedPacing("ai_assisted")}
                className={`rounded-xl border p-3 text-left text-xs transition ${
                  schedPacing === "ai_assisted"
                    ? "border-emerald-600 bg-emerald-500/10"
                    : "border-border bg-card"
                }`}
              >
                <p className="font-bold text-foreground">AI-Assisted Exam</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Full AI tools unlocked (Socratic Hint popup, instant feedback &amp; AI Tutor).
                </p>
              </button>
            </div>

            {schedPacing === "timed_cbt" && (
              <div>
                <label className="block text-xs font-semibold text-foreground/85">
                  Exam Duration (Minutes)
                </label>
                <input
                  type="number"
                  min={5}
                  max={180}
                  value={schedDuration}
                  onChange={(e) => setSchedDuration(Number(e.target.value))}
                  className="mt-1 w-40 rounded-xl border border-border px-3 py-2 text-xs text-foreground"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={publishing || !schedTitle.trim()}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-40"
            >
              {publishing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              Schedule &amp; Notify Students
            </button>
          </form>

          {/* Right Column: Live Scheduled Exams + Submission Tracker */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-sm lg:col-span-5">
            <h2 className="text-sm font-bold text-foreground">
              Scheduled School Exams ({scheduled.length})
            </h2>
            <div className="mt-4 max-h-[540px] space-y-2.5 overflow-y-auto pr-1">
              {loading ? (
                <div className="h-24 animate-pulse rounded-xl bg-muted" />
              ) : scheduled.length === 0 ? (
                <p className="rounded-xl bg-muted/40 p-6 text-center text-xs text-muted-foreground">
                  No windowed exams scheduled yet.
                </p>
              ) : (
                scheduled.map((ex) => {
                  const subList = Object.values(ex.submissions);
                  const avgPct =
                    subList.length > 0
                      ? Math.round(
                          subList.reduce((acc, s) => acc + s.scorePercent, 0) / subList.length
                        )
                      : null;
                  return (
                    <div
                      key={ex.id}
                      className="rounded-xl border border-border bg-muted/40 p-3.5 text-xs space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-bold text-foreground">{ex.title}</span>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${
                            ex.pacingMode === "ai_assisted"
                              ? "bg-emerald-100 text-emerald-600 dark:text-emerald-300"
                              : "bg-brand-light text-brand"
                          }`}
                        >
                          {ex.pacingMode === "ai_assisted"
                            ? "AI-Assisted"
                            : `Timed ${ex.durationMinutes}m`}
                        </span>
                      </div>
                      <p className="text-muted-foreground">
                        {ex.subject} · {ex.targetClassName || `${ex.targetCount} students`} ·{" "}
                        {ex.questionCount} Qs
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Window: {new Date(ex.availableFromMs).toLocaleDateString("en-NG")} →{" "}
                        {new Date(ex.availableUntilMs).toLocaleDateString("en-NG")}
                      </p>
                      <div className="flex items-center justify-between pt-1 text-xs">
                        <span className="inline-flex items-center gap-1 font-semibold text-foreground/85">
                          <Users className="h-3.5 w-3.5 text-emerald-700" />
                          {subList.length}/{ex.targetCount} completed
                        </span>
                        {avgPct !== null && (
                          <span className="font-bold text-emerald-700">Avg {avgPct}%</span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
      {/* VISUAL PASSAGE / DIAGRAM GROUP LINKER MODAL */}
      {linkerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-border/60 pb-3">
              <div>
                <h3 className="text-sm font-bold text-foreground">
                  Link {selectedDraftIds.length} Question(s) to Shared Passage / Diagram
                </h3>
                <p className="text-xs text-muted-foreground">
                  Chained questions stay together in the exam room with a sticky split-pane exhibit.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLinkerOpen(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 text-xs">
              <div>
                <label className="block font-semibold text-foreground/85">Exhibit Type</label>
                <select
                  value={linkerType}
                  onChange={(e) =>
                    setLinkerType(e.target.value as "passage" | "diagram" | "case_study")
                  }
                  className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-foreground"
                >
                  <option value="passage">Reading Comprehension Passage</option>
                  <option value="diagram">Biology / Chemistry / Physics Diagram</option>
                  <option value="case_study">Case Study / Data Table</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-foreground/85">Exhibit Heading</label>
                <input
                  value={linkerTitle}
                  onChange={(e) => setLinkerTitle(e.target.value)}
                  placeholder="e.g. Comprehension Passage I or Fig. 2.1"
                  className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-foreground"
                />
              </div>
            </div>

            <div className="text-xs">
              <label className="block font-semibold text-foreground/85">
                Passage / Caption Text
              </label>
              <textarea
                rows={4}
                value={linkerPassage}
                onChange={(e) => setLinkerPassage(e.target.value)}
                placeholder="Paste the reading comprehension passage or diagram description..."
                className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-foreground"
              />
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <label className="font-semibold text-foreground/85">
                  Shared Diagram Image (Optional)
                </label>
                <input
                  ref={diagramFileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadDiagramForLinker(f);
                  }}
                />
                <button
                  type="button"
                  disabled={uploadingDiagram}
                  onClick={() => diagramFileRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-lg bg-cyan-50 px-2.5 py-1 text-xs font-bold text-cyan-800 hover:bg-cyan-100"
                >
                  {uploadingDiagram ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <ImagePlus className="h-3 w-3" />
                  )}
                  {uploadingDiagram ? "Uploading..." : "Upload Diagram Image"}
                </button>
              </div>
              <input
                value={linkerImageUrl}
                onChange={(e) => setLinkerImageUrl(e.target.value)}
                placeholder="Or paste an https:// diagram image URL..."
                className="w-full rounded-xl border border-border px-3 py-2 text-foreground"
              />
              {linkerImageUrl && (
                <img
                  src={linkerImageUrl}
                  alt="Diagram preview"
                  className="max-h-36 rounded-xl border border-border object-contain"
                />
              )}
            </div>

            <div className="flex justify-end gap-2 border-t border-border/60 pt-3">
              <button
                type="button"
                onClick={() => setLinkerOpen(false)}
                className="rounded-xl border border-border px-4 py-2 text-xs font-bold text-foreground/85"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!linkerPassage.trim() && !linkerImageUrl.trim()}
                onClick={handleApplyStimulusLink}
                className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-40"
              >
                <Link2 className="h-3.5 w-3.5" /> Apply Shared Exhibit
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
