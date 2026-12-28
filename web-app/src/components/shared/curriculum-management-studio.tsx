"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Edit3,
  FileUp,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Send,
  Compass,
  Target,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { callCloudFunction } from "@/lib/firebase/client";
import {
  assignCurriculumCall,
  deleteCurriculumTemplateDoc,
  fetchCurriculumTemplates,
  fetchStudentSyllabuses,
  fetchUserCreatedCurriculumTemplates,
  parseSchemeOfWorkCall,
  saveCurriculumTemplateDoc,
  syncTemplateEditsCall,
  updateStudentSyllabusDoc,
  type CurriculumCoverageReport,
  type CurriculumTemplate,
  type StudentSyllabusInstance,
  type SyllabusModuleNode,
  type SyllabusTopicNode,
} from "@/services/syllabus-tutor-web-service";
import { fetchStudentStrengthsAndWeaknesses } from "@/services/exam-web-service";
import { fetchSponsorBeneficiaryWeaknesses } from "@/services/sponsor-web-service";

export interface CurriculumStudentOption {
  uid: string;
  fullName: string;
  subtitle?: string;
  level?: string;
  classId?: string;
  className?: string;
  subjects?: string[];
}

export interface CurriculumClassOption {
  id: string;
  name: string;
  level?: string;
  subjects?: string[];
}

interface CurriculumManagementStudioProps {
  mode: "institution" | "parent" | "sponsor";
  actorUid: string;
  actorName: string;
  institutionId?: string;
  classes?: CurriculumClassOption[];
  students: CurriculumStudentOption[];
  schoolSubjects?: string[];
  onRefreshParent?: () => void;
}

type CreateMethod = "ai" | "weakness" | "upload" | "template" | "manual";

interface EditableCurriculumDraft {
  id?: string | null;
  studentUid?: string | null;
  subject: string;
  examType: string;
  level: string;
  targetLevels?: string[];
  term: string;
  overview: string;
  strictSequential: boolean;
  modules: SyllabusModuleNode[];
}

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
  "JSS Classes (JSS1–JSS3)",
  "SS Classes (SS1–SS3)",
  "All Secondary (JSS1–SS3)",
  "JSS1",
  "JSS2",
  "JSS3",
  "SS1",
  "SS2",
  "SS3",
  "JAMB / UTME",
  "WAEC / NECO",
  "Undergraduate (100L–600L)",
  "100 Level",
  "200 Level",
  "300 Level",
  "400 Level",
];

function expandTargetLevelsFromLabel(label: string): string[] {
  const lower = (label || "").toLowerCase();
  if (lower.includes("all secondary")) return ["JSS1", "JSS2", "JSS3", "SS1", "SS2", "SS3"];
  if (lower.includes("jss class")) return ["JSS1", "JSS2", "JSS3"];
  if (lower.includes("ss class")) return ["SS1", "SS2", "SS3"];
  if (lower.includes("undergraduate (100l")) {
    return ["100 Level", "200 Level", "300 Level", "400 Level", "500 Level", "600 Level"];
  }
  return label
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

const TERM_OPTIONS = [
  "First Term",
  "Second Term",
  "Third Term",
  "Remediation Sprint",
  "Exam Revision",
  "First Semester",
  "Second Semester",
];

function createBlankDraft(defaultSubject: string): EditableCurriculumDraft {
  return {
    id: null,
    studentUid: null,
    subject: defaultSubject,
    examType: "Curriculum",
    level: "",
    term: "",
    overview: "",
    strictSequential: true,
    modules: [
      {
        id: `mod_${Date.now()}`,
        title: "",
        order: 1,
        estimatedHours: 4,
        topics: [
          {
            id: `top_${Date.now()}_1`,
            title: "",
            order: 1,
            weekNumber: 1,
            objectives: [],
            status: "ready",
          },
        ],
      },
    ],
  };
}

export function CurriculumManagementStudio({
  mode,
  actorUid,
  actorName,
  institutionId,
  classes = [],
  students,
  schoolSubjects = [],
  onRefreshParent,
}: CurriculumManagementStudioProps) {
  const [loading, setLoading] = useState(true);
  const [createdTemplates, setCreatedTemplates] = useState<CurriculumTemplate[]>([]);
  const [officialTemplates, setOfficialTemplates] = useState<CurriculumTemplate[]>([]);
  const [studentSyllabuses, setStudentSyllabuses] = useState<
    Array<{ student: CurriculumStudentOption; syllabus: StudentSyllabusInstance }>
  >([]);

  // Page filters
  const [searchQuery, setSearchQuery] = useState("");
  const [subjectFilter, setSubjectFilter] = useState<string>("all");
  const [activeListTab, setActiveListTab] = useState<"library" | "assigned">("library");
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Create Modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [createStep, setCreateStep] = useState<"source" | "editor">("source");
  const [createMethod, setCreateMethod] = useState<CreateMethod>("ai");
  const [aiSubject, setAiSubject] = useState("");
  const [aiLevel, setAiLevel] = useState("");
  const [aiTerm, setAiTerm] = useState("");
  const [aiFocusNotes, setAiFocusNotes] = useState("");
  const [rawSchemeText, setRawSchemeText] = useState("");
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [usedOcrFallback, setUsedOcrFallback] = useState(false);
  const [extractingFile, setExtractingFile] = useState(false);
  const [syncEditsToStudents, setSyncEditsToStudents] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Weakness builder state
  const [weakStudentUid, setWeakStudentUid] = useState<string>("");
  const [loadingWeaknesses, setLoadingWeaknesses] = useState(false);
  const [weakTopics, setWeakTopics] = useState<WeakTopicEntry[]>([]);
  const [selectedWeakKeys, setSelectedWeakKeys] = useState<string[]>([]);

  // Draft Editor & Assignment state (shared between Create Step 2 and View/Edit Modal)
  const [draft, setDraft] = useState<EditableCurriculumDraft | null>(null);
  const [draftCoverage, setDraftCoverage] = useState<CurriculumCoverageReport | null>(null);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [editingStudentRef, setEditingStudentRef] = useState<{
    studentUid: string;
    studentName: string;
    syllabusId: string;
  } | null>(null);
  const [viewModalOpen, setViewModalOpen] = useState(false);
  const [viewModalMode, setViewModalMode] = useState<"view" | "edit" | "assign">("view");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);

  // Assignment Target state
  const [assignScope, setAssignScope] = useState<"library_only" | "all" | "class" | "student">(
    mode === "institution" ? "class" : "student"
  );
  const [assignClassId, setAssignClassId] = useState<string>(classes[0]?.id || "all");
  const [assignStudentUid, setAssignStudentUid] = useState<string>(students[0]?.uid || "");
  const [expandedModuleIdx, setExpandedModuleIdx] = useState<number>(0);

  const availableSubjects = useMemo(() => {
    const set = new Set<string>();
    schoolSubjects.forEach((s) => s.trim() && set.add(s.trim()));
    classes.forEach((c) => (c.subjects || []).forEach((s) => s.trim() && set.add(s.trim())));
    students.forEach((st) => (st.subjects || []).forEach((s) => s.trim() && set.add(s.trim())));
    if (set.size === 0) {
      DEFAULT_SUBJECTS.forEach((s) => set.add(s));
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [schoolSubjects, classes, students]);

  useEffect(() => {
    if (!weakStudentUid && students.length > 0) {
      setWeakStudentUid(students[0].uid);
    }
    if (!assignStudentUid && students.length > 0) {
      setAssignStudentUid(students[0].uid);
    }
    if (classes.length > 0 && (assignClassId === "all" || !classes.some((c) => c.id === assignClassId))) {
      setAssignClassId(classes[0].id);
    }
  }, [students, classes, weakStudentUid, assignStudentUid, assignClassId]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [mine, allTemplates] = await Promise.all([
        fetchUserCreatedCurriculumTemplates({
          creatorUid: actorUid,
          institutionId: mode === "institution" ? institutionId : null,
        }),
        fetchCurriculumTemplates(mode === "institution" ? institutionId : null),
      ]);

      setCreatedTemplates(mine);
      setOfficialTemplates(allTemplates.filter((t) => t.scope === "official"));

      // Fetch assigned syllabuses for up to 25 students (for School & Parent; Sponsor skips direct subcollection reads if rules restrict)
      if (mode !== "sponsor" && students.length > 0) {
        const subset = students.slice(0, 25);
        const rows = await Promise.all(
          subset.map(async (st) => {
            const syls = await fetchStudentSyllabuses(st.uid).catch(() => []);
            return syls.map((syllabus) => ({ student: st, syllabus }));
          })
        );
        setStudentSyllabuses(rows.flat());
      } else {
        setStudentSyllabuses([]);
      }
    } catch {
      // Non-fatal
    } finally {
      setLoading(false);
    }
  }, [actorUid, institutionId, mode, students]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Load weak topics whenever Weakness method is active and student changes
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
    const masteryList = studentSyllabuses.map((x) => x.syllabus.overallMasteryPercent || 0);
    const avgMastery =
      masteryList.length > 0
        ? Math.round(masteryList.reduce((a, b) => a + b, 0) / masteryList.length)
        : null;
    let revisionCount = 0;
    studentSyllabuses.forEach(({ syllabus }) => {
      syllabus.modules.forEach((m) =>
        m.topics.forEach((t) => {
          if (t.status === "needs_review") revisionCount += 1;
        })
      );
    });
    return {
      createdCount: createdTemplates.length,
      assignedCount: studentSyllabuses.length,
      avgMastery,
      revisionCount,
    };
  }, [createdTemplates, studentSyllabuses]);

  const subjectFilterOptions = useMemo(() => {
    const s = new Set<string>();
    createdTemplates.forEach((t) => s.add(t.subject));
    studentSyllabuses.forEach((x) => s.add(x.syllabus.subject));
    return Array.from(s).sort((a, b) => a.localeCompare(b));
  }, [createdTemplates, studentSyllabuses]);

  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return createdTemplates.filter((t) => {
      if (subjectFilter !== "all" && t.subject !== subjectFilter) return false;
      if (!q) return true;
      return (
        t.subject.toLowerCase().includes(q) ||
        (t.term || "").toLowerCase().includes(q) ||
        t.level.toLowerCase().includes(q) ||
        t.overview.toLowerCase().includes(q)
      );
    });
  }, [createdTemplates, searchQuery, subjectFilter]);

  const filteredAssigned = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return studentSyllabuses.filter(({ student, syllabus }) => {
      if (subjectFilter !== "all" && syllabus.subject !== subjectFilter) return false;
      if (!q) return true;
      return (
        student.fullName.toLowerCase().includes(q) ||
        syllabus.subject.toLowerCase().includes(q) ||
        (syllabus.term || "").toLowerCase().includes(q)
      );
    });
  }, [studentSyllabuses, searchQuery, subjectFilter]);

  function openCreateModal(initialMethod: CreateMethod = "ai") {
    setCreateMethod(initialMethod);
    setCreateStep("source");
    setModalError(null);
    setDraft(null);
    setEditingTemplateId(null);
    setEditingStudentRef(null);
    setAiFocusNotes("");
    setRawSchemeText("");
    if (initialMethod === "weakness") {
      setAssignScope("student");
      if (weakStudentUid) setAssignStudentUid(weakStudentUid);
    } else if (mode === "institution") {
      setAssignScope(classes.length > 0 ? "class" : "all");
    } else if (mode === "parent") {
      setAssignScope(students.length > 0 ? "student" : "library_only");
    } else {
      setAssignScope(students.length > 0 ? "all" : "library_only");
    }
    setCreateOpen(true);
  }

  function openTemplateModal(tmpl: CurriculumTemplate, startMode: "view" | "edit" | "assign" = "view") {
    setEditingTemplateId(tmpl.id);
    setEditingStudentRef(null);
    setDraft({
      id: tmpl.id,
      subject: tmpl.subject,
      examType: tmpl.examType || "Curriculum",
      level: tmpl.level || "SS2",
      term: tmpl.term || "First Term",
      overview: tmpl.overview || "",
      strictSequential: Boolean(tmpl.strictSequential),
      modules: JSON.parse(JSON.stringify(tmpl.modules || [])),
    });
    setExpandedModuleIdx(0);
    setConfirmDelete(false);
    setModalError(null);
    setViewModalMode(startMode);
    setViewModalOpen(true);
  }

  function openStudentSyllabusModal(student: CurriculumStudentOption, syl: StudentSyllabusInstance) {
    setEditingTemplateId(null);
    setEditingStudentRef({
      studentUid: student.uid,
      studentName: student.fullName,
      syllabusId: syl.id,
    });
    setDraft({
      id: syl.id,
      studentUid: student.uid,
      subject: syl.subject,
      examType: syl.examType || "Curriculum",
      level: syl.level || "SS2",
      term: syl.term || "First Term",
      overview: syl.overview || "",
      strictSequential: Boolean(syl.strictSequential),
      modules: JSON.parse(JSON.stringify(syl.modules || [])),
    });
    setExpandedModuleIdx(0);
    setConfirmDelete(false);
    setModalError(null);
    setViewModalMode("view");
    setViewModalOpen(true);
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setModalError("File exceeds 5 MB limit. Upload a smaller PDF, DOCX, CSV, TXT, or Photo.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    setExtractingFile(true);
    setModalError(null);
    setUsedOcrFallback(false);
    try {
      if (file.type === "text/plain" || file.name.endsWith(".txt") || file.name.endsWith(".md")) {
        const txt = await file.text();
        setRawSchemeText(txt.slice(0, 80000));
        setUploadedFileName(file.name);
      } else {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        let binary = "";
        for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
        const base64 = btoa(binary);
        const fn = callCloudFunction<
          { fileBase64: string; fileName: string; mimeType: string; fileSize: number },
          { extractedText?: string; text?: string; usedOcrFallback?: boolean }
        >("extractStudyDocumentText", { timeout: 120000 });
        const res = await fn({
          fileBase64: base64,
          fileName: file.name,
          mimeType: file.type || "application/pdf",
          fileSize: file.size,
        });
        const extracted = res.data?.extractedText || res.data?.text || "";
        if (!extracted.trim()) {
          throw new Error("No readable text found in this document.");
        }
        setRawSchemeText(extracted.slice(0, 80000));
        setUploadedFileName(file.name);
        setUsedOcrFallback(Boolean(res.data?.usedOcrFallback));
      }
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Could not read document.");
    } finally {
      setExtractingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleGenerateDraft() {
    setModalError(null);
    const subj = aiSubject.trim();
    if (!subj && createMethod !== "weakness" && createMethod !== "upload") {
      setModalError("Select or enter a subject.");
      return;
    }

    if (createMethod === "manual") {
      setDraft(createBlankDraft(subj || "Mathematics"));
      setExpandedModuleIdx(0);
      setCreateStep("editor");
      return;
    }

    let schemeTextPayload = rawSchemeText.trim();
    let effectiveSubject = subj || "General";
    let effectiveTerm = aiTerm;
    let effectiveLevel = aiLevel;

    if (createMethod === "weakness") {
      const targetSt = students.find((s) => s.uid === weakStudentUid);
      const chosen = weakTopics.filter((w) => selectedWeakKeys.includes(`${w.subject}::${w.topic}`));
      if (chosen.length === 0 && !aiFocusNotes.trim()) {
        setModalError(
          "Select at least one weak topic or enter specific gap topics to build a remediation curriculum."
        );
        return;
      }
      if (chosen.length > 0) {
        const subjectsInWeak = Array.from(new Set(chosen.map((c) => c.subject)));
        effectiveSubject = subjectsInWeak.length === 1 ? subjectsInWeak[0] : subj || subjectsInWeak[0];
      }
      effectiveTerm = "Remediation Plan";
      effectiveLevel = targetSt?.level || aiLevel;
      const gapLines = chosen
        .map((c) => `- ${c.subject}: ${c.topic} (Current mastery: ${c.scorePercent}%)`)
        .join("\n");
      schemeTextPayload = [
        `Build a focused week-by-week remediation curriculum for ${targetSt?.fullName || "the student"} targeting their weakest topics first.`,
        gapLines ? `Recorded weak topics:\n${gapLines}` : "",
        aiFocusNotes.trim() ? `Additional focus instructions:\n${aiFocusNotes.trim()}` : "",
      ]
        .filter(Boolean)
        .join("\n\n");
      setAssignScope("student");
      if (weakStudentUid) setAssignStudentUid(weakStudentUid);
    } else if (createMethod === "ai") {
      schemeTextPayload = aiFocusNotes.trim() || undefined || "";
    } else if (createMethod === "upload") {
      if (schemeTextPayload.length < 20) {
        setModalError("Upload a scheme document or paste at least a short list of topics.");
        return;
      }
    }

    setGenerating(true);
    try {
      const res = await parseSchemeOfWorkCall({
        subject: effectiveSubject,
        examType: mode === "institution" ? "School Term" : "Guided Curriculum",
        level: effectiveLevel,
        targetLevels: expandTargetLevelsFromLabel(effectiveLevel),
        term: effectiveTerm,
        educationLevel:
          effectiveLevel.includes("Level") || effectiveLevel.includes("Undergrad")
            ? "Undergraduate"
            : "Secondary",
        schemeText: schemeTextPayload || undefined,
        strictSequential: true,
        saveToStudent: false,
        saveAsTemplate: false,
      });

      const syl = res.syllabus;
      setDraftCoverage(res.coverageReport || null);
      setDraft({
        id: null,
        subject: syl.subject || effectiveSubject,
        examType: syl.examType || "Curriculum",
        level: syl.level || effectiveLevel,
        targetLevels: syl.targetLevels || expandTargetLevelsFromLabel(syl.level || effectiveLevel),
        term: syl.term || effectiveTerm,
        overview: syl.overview || "",
        strictSequential: Boolean(syl.strictSequential),
        modules: syl.modules || [],
      });
      setExpandedModuleIdx(0);
      setCreateStep("editor");
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "AI could not generate the curriculum draft.");
    } finally {
      setGenerating(false);
    }
  }

  function loadOfficialTemplateIntoEditor(tmpl: CurriculumTemplate) {
    setDraft({
      id: null,
      subject: tmpl.subject,
      examType: tmpl.examType || "Official Syllabus",
      level: tmpl.level || "SS3",
      term: tmpl.term || "Full Syllabus",
      overview: tmpl.overview || "",
      strictSequential: Boolean(tmpl.strictSequential),
      modules: JSON.parse(JSON.stringify(tmpl.modules || [])),
    });
    setExpandedModuleIdx(0);
    setCreateStep("editor");
  }

  // Module / Topic mutation helpers on `draft`
  function updateModuleTitle(mIdx: number, title: string) {
    if (!draft) return;
    const next = [...draft.modules];
    next[mIdx] = { ...next[mIdx], title };
    setDraft({ ...draft, modules: next });
  }

  function addModule() {
    if (!draft) return;
    const order = draft.modules.length + 1;
    const newMod: SyllabusModuleNode = {
      id: `mod_${Date.now()}_${order}`,
      title: "",
      order,
      estimatedHours: 4,
      topics: [
        {
          id: `top_${Date.now()}_1`,
          title: "",
          order: 1,
          weekNumber: order,
          objectives: [],
          status: "ready",
        },
      ],
    };
    setDraft({ ...draft, modules: [...draft.modules, newMod] });
    setExpandedModuleIdx(draft.modules.length);
  }

  function removeModule(mIdx: number) {
    if (!draft || draft.modules.length <= 1) return;
    const next = draft.modules.filter((_, i) => i !== mIdx).map((m, i) => ({ ...m, order: i + 1 }));
    setDraft({ ...draft, modules: next });
    setExpandedModuleIdx(Math.max(0, mIdx - 1));
  }

  function updateTopic(mIdx: number, tIdx: number, patch: Partial<SyllabusTopicNode>) {
    if (!draft) return;
    const nextMods = [...draft.modules];
    const nextTopics = [...nextMods[mIdx].topics];
    nextTopics[tIdx] = { ...nextTopics[tIdx], ...patch };
    nextMods[mIdx] = { ...nextMods[mIdx], topics: nextTopics };
    setDraft({ ...draft, modules: nextMods });
  }

  function addTopic(mIdx: number) {
    if (!draft) return;
    const nextMods = [...draft.modules];
    const order = nextMods[mIdx].topics.length + 1;
    const newTopic: SyllabusTopicNode = {
      id: `top_${Date.now()}_${order}`,
      title: "",
      order,
      weekNumber: mIdx + 1,
      objectives: [],
      status: "ready",
    };
    nextMods[mIdx] = { ...nextMods[mIdx], topics: [...nextMods[mIdx].topics, newTopic] };
    setDraft({ ...draft, modules: nextMods });
  }

  function removeTopic(mIdx: number, tIdx: number) {
    if (!draft) return;
    const nextMods = [...draft.modules];
    if (nextMods[mIdx].topics.length <= 1) return;
    nextMods[mIdx] = {
      ...nextMods[mIdx],
      topics: nextMods[mIdx].topics
        .filter((_, i) => i !== tIdx)
        .map((t, i) => ({ ...t, order: i + 1 })),
    };
    setDraft({ ...draft, modules: nextMods });
  }

  async function assignDraftToSelectedTarget(templateId: string | null, activeDraft: EditableCurriculumDraft) {
    const inlineSyllabus = {
      subject: activeDraft.subject,
      examType: activeDraft.examType,
      level: activeDraft.level,
      term: activeDraft.term,
      overview: activeDraft.overview,
      strictSequential: activeDraft.strictSequential,
      modules: activeDraft.modules,
    };

    if (assignScope === "library_only") return 0;

    if (mode === "institution") {
      if (!institutionId) throw new Error("Institution ID is missing.");
      if (assignScope === "student") {
        if (!assignStudentUid) throw new Error("Select a student to assign this curriculum.");
        const res = await assignCurriculumCall({
          templateId: templateId || undefined,
          inlineSyllabus,
          targetType: "student",
          targetUid: assignStudentUid,
          institutionId,
          strictSequential: activeDraft.strictSequential,
          term: activeDraft.term,
        });
        return res.assignedCount;
      }
      const res = await assignCurriculumCall({
        templateId: templateId || undefined,
        inlineSyllabus,
        targetType: "class",
        institutionId,
        classId: assignScope === "all" ? "all" : assignClassId,
        strictSequential: activeDraft.strictSequential,
        term: activeDraft.term,
      });
      return res.assignedCount;
    }

    if (mode === "parent") {
      const targets =
        assignScope === "all"
          ? students.map((s) => s.uid)
          : assignStudentUid
            ? [assignStudentUid]
            : [];
      if (targets.length === 0) throw new Error("Select a child to assign this curriculum.");
      let count = 0;
      for (const childUid of targets) {
        const res = await assignCurriculumCall({
          templateId: templateId || undefined,
          inlineSyllabus,
          targetType: "child",
          targetUid: childUid,
          strictSequential: activeDraft.strictSequential,
          term: activeDraft.term,
        });
        count += res.assignedCount;
      }
      return count;
    }

    // Sponsor mode
    if (assignScope === "student") {
      if (!assignStudentUid) throw new Error("Select a sponsored scholar.");
      const res = await assignCurriculumCall({
        templateId: templateId || undefined,
        inlineSyllabus,
        targetType: "sponsor_student",
        targetUid: assignStudentUid,
        strictSequential: activeDraft.strictSequential,
        term: activeDraft.term,
      });
      return res.assignedCount;
    }
    const res = await assignCurriculumCall({
      templateId: templateId || undefined,
      inlineSyllabus,
      targetType: "sponsor_cohort",
      strictSequential: activeDraft.strictSequential,
      term: activeDraft.term,
    });
    return res.assignedCount;
  }

  async function handleSaveNewCurriculum() {
    if (!draft) return;
    if (!draft.subject.trim() || draft.modules.length === 0) {
      setModalError("Curriculum must have a subject and at least one module.");
      return;
    }
    setSaving(true);
    setModalError(null);
    try {
      const savedId = await saveCurriculumTemplateDoc({
        subject: draft.subject,
        examType: draft.examType,
        level: draft.level,
        targetLevels:
          draft.targetLevels && draft.targetLevels.length > 0
            ? draft.targetLevels
            : expandTargetLevelsFromLabel(draft.level),
        term: draft.term,
        overview: draft.overview,
        strictSequential: draft.strictSequential,
        scope: mode === "institution" ? "institution" : mode === "parent" ? "parent" : "sponsor",
        institutionId: mode === "institution" ? institutionId || null : null,
        createdByUid: actorUid,
        createdByName: actorName,
        modules: draft.modules,
      });

      let assignedCount = 0;
      if (assignScope !== "library_only") {
        assignedCount = await assignDraftToSelectedTarget(savedId, draft);
      }

      setCreateOpen(false);
      setDraft(null);
      setBanner({
        type: "ok",
        text:
          assignScope === "library_only"
            ? `Saved "${draft.subject}" to your Curriculum Library.`
            : `Saved "${draft.subject}" and assigned to ${assignedCount} learner${assignedCount === 1 ? "" : "s"}.`,
      });
      await loadData();
      onRefreshParent?.();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Could not save curriculum.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveEditedCurriculum() {
    if (!draft) return;
    setSaving(true);
    setModalError(null);
    try {
      if (editingStudentRef) {
        await updateStudentSyllabusDoc(editingStudentRef.studentUid, editingStudentRef.syllabusId, {
          subject: draft.subject,
          level: draft.level,
          term: draft.term,
          overview: draft.overview,
          strictSequential: draft.strictSequential,
          modules: draft.modules,
        });
        setBanner({
          type: "ok",
          text: `Updated "${draft.subject}" for ${editingStudentRef.studentName}.`,
        });
      } else if (editingTemplateId) {
        await saveCurriculumTemplateDoc({
          templateId: editingTemplateId,
          subject: draft.subject,
          examType: draft.examType,
          level: draft.level,
          targetLevels:
            draft.targetLevels && draft.targetLevels.length > 0
              ? draft.targetLevels
              : expandTargetLevelsFromLabel(draft.level),
          term: draft.term,
          overview: draft.overview,
          strictSequential: draft.strictSequential,
          scope: mode === "institution" ? "institution" : mode === "parent" ? "parent" : "sponsor",
          institutionId: mode === "institution" ? institutionId || null : null,
          createdByUid: actorUid,
          createdByName: actorName,
          modules: draft.modules,
        });
        let syncMsg = "";
        if (syncEditsToStudents) {
          try {
            const syncRes = await syncTemplateEditsCall(editingTemplateId);
            if (syncRes.syncedCount > 0) {
              syncMsg = ` Synced to ${syncRes.syncedCount} assigned learner${syncRes.syncedCount === 1 ? "" : "s"} (completed topics preserved).`;
            }
          } catch {
            // Template saved; non-fatal sync skip
          }
        }
        setBanner({ type: "ok", text: `Saved changes to "${draft.subject}".${syncMsg}` });
      }
      setViewModalMode("view");
      await loadData();
      onRefreshParent?.();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed to save changes.");
    } finally {
      setSaving(false);
    }
  }

  async function handleAssignExistingTemplate() {
    if (!draft) return;
    setSaving(true);
    setModalError(null);
    try {
      const assignedCount = await assignDraftToSelectedTarget(editingTemplateId, draft);
      setViewModalOpen(false);
      setBanner({
        type: "ok",
        text: `Assigned "${draft.subject}" to ${assignedCount} learner${assignedCount === 1 ? "" : "s"}.`,
      });
      await loadData();
      onRefreshParent?.();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Assignment failed.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteTemplate() {
    if (!editingTemplateId) return;
    setSaving(true);
    try {
      await deleteCurriculumTemplateDoc(editingTemplateId);
      setViewModalOpen(false);
      setBanner({ type: "ok", text: "Curriculum deleted from library." });
      await loadData();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Could not delete curriculum.");
    } finally {
      setSaving(false);
    }
  }

  const totalDraftTopics = draft
    ? draft.modules.reduce((acc, m) => acc + (m.topics?.length || 0), 0)
    : 0;

  return (
    <div className="space-y-6">
      {/* Status Banner */}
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
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="rounded-lg p-1 hover:bg-muted"
            aria-label="Dismiss message"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-full min-w-0 sm:w-auto sm:min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search curriculums..."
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
          <button
            type="button"
            onClick={() => openCreateModal("weakness")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-brand/35 bg-brand-light px-3.5 py-2 text-xs font-semibold text-brand hover:bg-brand-light"
          >
            <Target className="h-3.5 w-3.5" />
            Weakness Curriculum
          </button>
          <button
            type="button"
            onClick={() => openCreateModal("ai")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-sm hover:opacity-90"
          >
            <Plus className="h-4 w-4" />
            Create Curriculum
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-border bg-card p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
            <span>Created Curriculums</span>
            <BookOpen className="h-4 w-4 text-primary" />
          </div>
          <div className="mt-2 text-2xl font-bold text-foreground">{kpis.createdCount}</div>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
            <span>Assigned Learner Plans</span>
            <Users className="h-4 w-4 text-indigo-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-foreground">{kpis.assignedCount}</div>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
            <span>Avg Mastery</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-foreground">
            {kpis.avgMastery !== null ? `${kpis.avgMastery}%` : "—"}
          </div>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
            <span>Topics Needing Review</span>
            <AlertTriangle className="h-4 w-4 text-brand" />
          </div>
          <div className="mt-2 text-2xl font-bold text-foreground">{kpis.revisionCount}</div>
        </div>
      </div>

      {/* View Switcher */}
      {mode !== "sponsor" && (
        <div className="inline-flex rounded-xl border border-border bg-card p-1">
          <button
            type="button"
            onClick={() => setActiveListTab("library")}
            className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
              activeListTab === "library"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Curriculum Library ({filteredTemplates.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveListTab("assigned")}
            className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
              activeListTab === "assigned"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Assigned to Learners ({filteredAssigned.length})
          </button>
        </div>
      )}

      {/* Main Content Grid */}
      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-border bg-card py-16">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      ) : activeListTab === "library" ? (
        filteredTemplates.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card px-6 py-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <BookOpen className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-base font-bold text-foreground">No Curriculums Yet</h3>
            <p className="mt-1 max-w-md text-sm text-muted-foreground">
              Generate an editable curriculum with AI, build one from a student&apos;s weak topics, or upload a scheme of work.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => openCreateModal("ai")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
              >
                <Compass className="h-3.5 w-3.5" />
                Create with AI
              </button>
              <button
                type="button"
                onClick={() => openCreateModal("weakness")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted"
              >
                <Target className="h-3.5 w-3.5 text-brand" />
                From Student Weakness
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredTemplates.map((tmpl) => (
              <div
                key={tmpl.id}
                onClick={() => openTemplateModal(tmpl, "view")}
                className="group cursor-pointer rounded-2xl border border-border bg-card p-5 transition hover:border-primary/50 hover:shadow-md"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                        {tmpl.level}
                      </span>
                      {tmpl.term && (
                        <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                          {tmpl.term}
                        </span>
                      )}
                    </div>
                    <h3 className="mt-2 truncate text-base font-bold text-foreground group-hover:text-primary">
                      {tmpl.subject}
                    </h3>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openTemplateModal(tmpl, "edit");
                      }}
                      className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                      title="Edit Curriculum"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openTemplateModal(tmpl, "assign");
                      }}
                      className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-primary"
                      title="Assign Curriculum"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {tmpl.overview && (
                  <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">{tmpl.overview}</p>
                )}

                <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Layers className="h-3.5 w-3.5" />
                    {tmpl.modules.length} modules · {tmpl.totalTopics} topics
                  </span>
                  <span className="font-semibold text-primary">View &amp; Manage</span>
                </div>
              </div>
            ))}
          </div>
        )
      ) : filteredAssigned.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card px-6 py-14 text-center">
          <p className="text-sm font-medium text-muted-foreground">
            No active learner curriculums found. Click any created curriculum to assign it.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Learner</th>
                  <th className="px-4 py-3">Curriculum</th>
                  <th className="px-4 py-3">Progress</th>
                  <th className="px-4 py-3">Topics</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredAssigned.map(({ student, syllabus }) => (
                  <tr
                    key={`${student.uid}_${syllabus.id}`}
                    onClick={() => openStudentSyllabusModal(student, syllabus)}
                    className="cursor-pointer transition hover:bg-muted/40"
                  >
                    <td className="px-4 py-3">
                      <div className="font-semibold text-foreground">{student.fullName}</div>
                      <div className="text-xs text-muted-foreground">
                        {student.className || student.level || student.subtitle || ""}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-foreground">{syllabus.subject}</div>
                      <div className="text-xs text-muted-foreground">
                        {syllabus.level}
                        {syllabus.term ? ` · ${syllabus.term}` : ""}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="h-2 w-24 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-emerald-500"
                            style={{ width: `${Math.min(100, syllabus.overallMasteryPercent || 0)}%` }}
                          />
                        </div>
                        <span className="text-xs font-semibold text-foreground">
                          {syllabus.overallMasteryPercent || 0}%
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {syllabus.masteredTopics}/{syllabus.totalTopics} mastered
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs font-semibold text-foreground">
                        <Edit3 className="h-3 w-3" />
                        View / Edit
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== MODAL 1: CREATE CURRICULUM (2-STEP) ==================== */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-border px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-foreground">
                  {createStep === "source" ? "Create Curriculum" : "Review & Edit Curriculum Draft"}
                </h2>
                <p className="text-xs text-muted-foreground">
                  {createStep === "source"
                    ? "Step 1 of 2 · Choose how to generate your curriculum"
                    : "Step 2 of 2 · Edit modules, topics, and objectives before posting"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto px-6 py-5">
              {modalError && (
                <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  {modalError}
                </div>
              )}

              {createStep === "source" ? (
                <div className="space-y-5">
                  {/* Method Picker */}
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                    {(
                      [
                        { id: "ai", label: "AI Generate", icon: Compass },
                        { id: "weakness", label: "Student Weakness", icon: Target },
                        { id: "upload", label: "Upload Scheme", icon: FileUp },
                        { id: "template", label: "Official Syllabus", icon: BookOpen },
                        { id: "manual", label: "Manual", icon: Edit3 },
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

                  {/* Method Specific Inputs */}
                  {createMethod === "template" ? (
                    <div className="space-y-3">
                      <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Official Curriculum Templates ({officialTemplates.length})
                      </div>
                      {officialTemplates.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
                          No official templates loaded yet. Use AI Generate to build a custom syllabus immediately.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {officialTemplates.map((tmpl) => (
                            <button
                              key={tmpl.id}
                              type="button"
                              onClick={() => loadOfficialTemplateIntoEditor(tmpl)}
                              className="flex flex-col items-start rounded-xl border border-border bg-background p-4 text-left transition hover:border-primary"
                            >
                              <div className="flex items-center gap-2">
                                <span className="rounded bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                                  {tmpl.examType}
                                </span>
                                <span className="text-xs text-muted-foreground">{tmpl.level}</span>
                              </div>
                              <div className="mt-1.5 font-bold text-foreground">{tmpl.subject}</div>
                              <div className="mt-1 text-xs text-muted-foreground">
                                {tmpl.modules.length} modules · {tmpl.totalTopics} topics
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : createMethod === "weakness" ? (
                    <div className="space-y-4">
                      <div>
                        <label className="mb-1.5 block text-xs font-semibold text-foreground">
                          Select Learner
                        </label>
                        <select
                          value={weakStudentUid}
                          onChange={(e) => setWeakStudentUid(e.target.value)}
                          className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary"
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
                            Detected Weak Topics
                          </span>
                          {weakTopics.length > 0 && (
                            <span className="text-xs text-muted-foreground">
                              {selectedWeakKeys.length} selected
                            </span>
                          )}
                        </div>
                        {loadingWeaknesses ? (
                          <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
                            <Loader2 className="h-4 w-4 animate-spin text-primary" />
                            Analyzing weakness profile...
                          </div>
                        ) : weakTopics.length === 0 ? (
                          <p className="text-xs text-muted-foreground">
                            No CBT weak topics recorded for this learner yet. Enter target focus topics below and AI will build a remediation plan.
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

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="mb-1.5 block text-xs font-semibold text-foreground">
                            Primary Subject
                          </label>
                          <input
                            list="curriculum-subject-list"
                            value={aiSubject}
                            onChange={(e) => setAiSubject(e.target.value)}
                            placeholder="e.g. Mathematics"
                            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:border-primary"
                          />
                        </div>
                        <div>
                          <label className="mb-1.5 block text-xs font-semibold text-foreground">
                            Additional Remediation Notes (Optional)
                          </label>
                          <input
                            type="text"
                            value={aiFocusNotes}
                            onChange={(e) => setAiFocusNotes(e.target.value)}
                            placeholder="e.g. Emphasize step-by-step worked examples"
                            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:border-primary"
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                        <div>
                          <label className="mb-1.5 block text-xs font-semibold text-foreground">
                            Subject *
                          </label>
                          <input
                            list="curriculum-subject-list"
                            value={aiSubject}
                            onChange={(e) => setAiSubject(e.target.value)}
                            placeholder="Select or type subject"
                            className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary"
                          />
                        </div>
                        <div>
                          <label className="mb-1.5 block text-xs font-semibold text-foreground">
                            Level / Class
                          </label>
                          <select
                            value={aiLevel}
                            onChange={(e) => setAiLevel(e.target.value)}
                            className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary"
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
                          <label className="mb-1.5 block text-xs font-semibold text-foreground">
                            Term / Scope
                          </label>
                          <select
                            value={aiTerm}
                            onChange={(e) => setAiTerm(e.target.value)}
                            className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary"
                          >
                            <option value="">Select term</option>
                            {TERM_OPTIONS.map((tm) => (
                              <option key={tm} value={tm}>
                                {tm}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {createMethod === "upload" ? (
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-border bg-background p-4">
                            <div className="text-xs text-muted-foreground">
                              {uploadedFileName ? (
                                <span className="font-semibold text-foreground">
                                  Extracted: {uploadedFileName}
                                  {usedOcrFallback ? " (AI OCR)" : ""}
                                </span>
                              ) : (
                                "Upload PDF (text or scanned), DOCX, CSV, TXT, or Photo (max 5 MB)."
                              )}
                            </div>
                            <input
                              ref={fileInputRef}
                              type="file"
                              accept=".pdf,.docx,.csv,.tsv,.txt,.md,image/*"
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
                            value={rawSchemeText}
                            onChange={(e) => setRawSchemeText(e.target.value)}
                            placeholder="Or paste your scheme of work (Week 1: ..., Week 2: ...)"
                            className="w-full rounded-xl border border-border bg-background p-3 text-sm text-foreground focus:outline-none focus:border-primary"
                          />
                        </div>
                      ) : createMethod === "ai" ? (
                        <div>
                          <label className="mb-1.5 block text-xs font-semibold text-foreground">
                            Focus Areas / Guidelines (Optional)
                          </label>
                          <textarea
                            rows={3}
                            value={aiFocusNotes}
                            onChange={(e) => setAiFocusNotes(e.target.value)}
                            placeholder="e.g. Align strictly to NERDC / WAEC First Term, 10 weeks, include practical checkpoints."
                            className="w-full rounded-xl border border-border bg-background p-3 text-sm text-foreground focus:outline-none focus:border-primary"
                          />
                        </div>
                      ) : null}
                    </div>
                  )}

                  <datalist id="curriculum-subject-list">
                    {availableSubjects.map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                </div>
              ) : draft ? (
                /* STEP 2: FULL EDITABLE CURRICULUM DRAFT BEFORE POSTING */
                <div className="space-y-5">
                  {draftCoverage && (
                    <div
                      className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                        draftCoverage.coveragePercent >= 90
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                          : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-2 font-semibold">
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        <span>
                          {draftCoverage.coveragePercent}% Source Coverage ·{" "}
                          {draftCoverage.modulesCreated ?? draft.modules.length} modules ·{" "}
                          {draftCoverage.topicsCreated ?? totalDraftTopics} topics ·{" "}
                          {draftCoverage.subtopicsCaptured ?? 0} sub-concepts ·{" "}
                          {draftCoverage.objectivesCaptured ?? 0} objectives
                          {(draftCoverage.recoveredItemsCount ?? 0) > 0
                            ? ` (+${draftCoverage.recoveredItemsCount} auto-recovered)`
                            : ""}
                        </span>
                      </div>
                      {draftCoverage.missingSignals && draftCoverage.missingSignals.length > 0 && (
                        <p className="mt-1 text-[11px] opacity-90">
                          Review unmapped source items:{" "}
                          {draftCoverage.missingSignals
                            .slice(0, 5)
                            .map((m) => m.text)
                            .join(" · ")}
                        </p>
                      )}
                    </div>
                  )}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-foreground">
                        Subject
                      </label>
                      <input
                        value={draft.subject}
                        onChange={(e) => setDraft({ ...draft, subject: e.target.value })}
                        className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:border-primary"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-foreground">
                        Level
                      </label>
                      <input
                        value={draft.level}
                        onChange={(e) => setDraft({ ...draft, level: e.target.value })}
                        className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:border-primary"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-foreground">
                        Term / Focus
                      </label>
                      <input
                        value={draft.term}
                        onChange={(e) => setDraft({ ...draft, term: e.target.value })}
                        className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:border-primary"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-foreground">
                      Overview
                    </label>
                    <textarea
                      rows={2}
                      value={draft.overview}
                      onChange={(e) => setDraft({ ...draft, overview: e.target.value })}
                      className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:border-primary"
                    />
                  </div>

                  {/* Modules & Topics Editor */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                        Modules &amp; Topics ({draft.modules.length} modules · {totalDraftTopics} topics)
                      </span>
                      <button
                        type="button"
                        onClick={addModule}
                        className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-semibold text-foreground hover:bg-muted"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Module
                      </button>
                    </div>

                    {draft.modules.map((mod, mIdx) => {
                      const expanded = expandedModuleIdx === mIdx;
                      return (
                        <div key={mod.id || mIdx} className="rounded-xl border border-border bg-background">
                          <div className="flex items-center gap-2 px-3 py-2.5">
                            <button
                              type="button"
                              onClick={() => setExpandedModuleIdx(expanded ? -1 : mIdx)}
                              className="rounded p-1 text-muted-foreground hover:bg-muted"
                            >
                              {expanded ? (
                                <ChevronUp className="h-4 w-4" />
                              ) : (
                                <ChevronDown className="h-4 w-4" />
                              )}
                            </button>
                            <input
                              value={mod.title}
                              onChange={(e) => updateModuleTitle(mIdx, e.target.value)}
                              placeholder="Module title"
                              className="flex-1 bg-transparent text-sm font-semibold text-foreground focus:outline-none"
                            />
                            <span className="text-xs text-muted-foreground">
                              {mod.topics.length} topics
                            </span>
                            {draft.modules.length > 1 && (
                              <button
                                type="button"
                                onClick={() => removeModule(mIdx)}
                                className="rounded p-1 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-500"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>

                          {expanded && (
                            <div className="space-y-2.5 border-t border-border p-3">
                              {mod.topics.map((top, tIdx) => (
                                <div
                                  key={top.id || tIdx}
                                  className="rounded-lg border border-border bg-card p-3 space-y-2"
                                >
                                  <div className="flex items-center gap-2">
                                    <input
                                      type="number"
                                      min={1}
                                      max={52}
                                      value={top.weekNumber || tIdx + 1}
                                      onChange={(e) =>
                                        updateTopic(mIdx, tIdx, {
                                          weekNumber: Number(e.target.value) || 1,
                                        })
                                      }
                                      className="w-16 rounded-lg border border-border bg-background px-2 py-1 text-xs font-semibold text-foreground"
                                      title="Week Number"
                                    />
                                    <input
                                      value={top.title}
                                      onChange={(e) =>
                                        updateTopic(mIdx, tIdx, { title: e.target.value })
                                      }
                                      placeholder="Topic title"
                                      className="flex-1 rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-semibold text-foreground focus:outline-none focus:border-primary"
                                    />
                                    {mod.topics.length > 1 && (
                                      <button
                                        type="button"
                                        onClick={() => removeTopic(mIdx, tIdx)}
                                        className="rounded p-1 text-muted-foreground hover:text-rose-500"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                  </div>
                                  <textarea
                                    rows={2}
                                    value={(top.subtopics || []).join(", ")}
                                    onChange={(e) =>
                                      updateTopic(mIdx, tIdx, {
                                        subtopics: e.target.value
                                          .split(/[,\n]/)
                                          .map((line) => line.trim())
                                          .filter(Boolean),
                                      })
                                    }
                                    placeholder="Sub-concepts / methods to master (comma or line separated)"
                                    className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:border-primary"
                                  />
                                  <textarea
                                    rows={2}
                                    value={(top.objectives || []).join("\n")}
                                    onChange={(e) =>
                                      updateTopic(mIdx, tIdx, {
                                        objectives: e.target.value
                                          .split("\n")
                                          .map((line) => line.trim())
                                          .filter(Boolean),
                                      })
                                    }
                                    placeholder="Learning objectives (one per line)"
                                    className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-muted-foreground focus:outline-none focus:border-primary"
                                  />
                                </div>
                              ))}
                              <button
                                type="button"
                                onClick={() => addTopic(mIdx)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                Add Topic
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Assignment Target Picker */}
                  <div className="rounded-xl border border-border bg-background p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-foreground">Assign Immediately</span>
                      <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                        <input
                          type="checkbox"
                          checked={draft.strictSequential}
                          onChange={(e) =>
                            setDraft({ ...draft, strictSequential: e.target.checked })
                          }
                          className="rounded border-border"
                        />
                        Require sequential mastery
                      </label>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <select
                        value={assignScope}
                        onChange={(e) =>
                          setAssignScope(e.target.value as typeof assignScope)
                        }
                        className="rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground"
                      >
                        <option value="library_only">Save to Library Only</option>
                        {mode === "institution" && <option value="class">Assign to Class</option>}
                        <option value="all">
                          {mode === "institution"
                            ? "Assign to All Active Students"
                            : mode === "parent"
                              ? "Assign to All Linked Children"
                              : "Assign to All Sponsored Scholars"}
                        </option>
                        <option value="student">
                          {mode === "parent"
                            ? "Assign to Specific Child"
                            : mode === "sponsor"
                              ? "Assign to Specific Scholar"
                              : "Assign to Specific Student"}
                        </option>
                      </select>

                      {assignScope === "class" && mode === "institution" && (
                        <select
                          value={assignClassId}
                          onChange={(e) => setAssignClassId(e.target.value)}
                          className="rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground"
                        >
                          {classes.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      )}

                      {assignScope === "student" && (
                        <select
                          value={assignStudentUid}
                          onChange={(e) => setAssignStudentUid(e.target.value)}
                          className="rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground"
                        >
                          {students.map((st) => (
                            <option key={st.uid} value={st.uid}>
                              {st.fullName}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>
                </div>
              ) : null}
            </div>

            {/* Modal Footer */}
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
                createMethod !== "template" && (
                  <button
                    type="button"
                    onClick={() => void handleGenerateDraft()}
                    disabled={generating}
                    className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                  >
                    {generating ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Compass className="h-4 w-4" />
                    )}
                    {createMethod === "manual"
                      ? "Continue to Editor"
                      : generating
                        ? "Generating Editable Draft..."
                        : "Generate Editable Draft"}
                  </button>
                )
              ) : (
                <button
                  type="button"
                  onClick={() => void handleSaveNewCurriculum()}
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  {saving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  {assignScope === "library_only"
                    ? "Save to Library"
                    : "Save & Assign Curriculum"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL 2: VIEW / EDIT / ASSIGN EXISTING CURRICULUM ==================== */}
      {viewModalOpen && draft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-foreground">{draft.subject}</h2>
                <p className="text-xs text-muted-foreground">
                  {editingStudentRef
                    ? `Assigned to ${editingStudentRef.studentName}`
                    : `${draft.level} · ${draft.term} · ${draft.modules.length} modules · ${totalDraftTopics} topics`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-xl border border-border bg-background p-1">
                  <button
                    type="button"
                    onClick={() => setViewModalMode("view")}
                    className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                      viewModalMode === "view"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground"
                    }`}
                  >
                    Outline
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewModalMode("edit")}
                    className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                      viewModalMode === "edit"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground"
                    }`}
                  >
                    Edit
                  </button>
                  {!editingStudentRef && (
                    <button
                      type="button"
                      onClick={() => setViewModalMode("assign")}
                      className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                        viewModalMode === "assign"
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground"
                      }`}
                    >
                      Assign
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setViewModalOpen(false)}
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

              {viewModalMode === "view" && (
                <div className="space-y-4">
                  {draft.overview && (
                    <p className="rounded-xl border border-border bg-background p-4 text-sm text-muted-foreground">
                      {draft.overview}
                    </p>
                  )}
                  <div className="space-y-3">
                    {draft.modules.map((mod, mIdx) => (
                      <div key={mod.id || mIdx} className="rounded-xl border border-border bg-background p-4">
                        <h3 className="text-sm font-bold text-foreground">{mod.title}</h3>
                        <ul className="mt-2.5 space-y-2">
                          {mod.topics.map((top, tIdx) => (
                            <li
                              key={top.id || tIdx}
                              className="rounded-lg border border-border bg-card px-3 py-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-foreground">
                                  Week {top.weekNumber || tIdx + 1}: {top.title}
                                </span>
                                {top.status && editingStudentRef && (
                                  <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-semibold uppercase text-muted-foreground">
                                    {top.status.replace("_", " ")}
                                  </span>
                                )}
                              </div>
                              {top.subtopics && top.subtopics.length > 0 && (
                                <div className="mt-1.5 flex flex-wrap gap-1">
                                  {top.subtopics.map((sub, sIdx) => (
                                    <span
                                      key={sIdx}
                                      className="rounded-md border border-primary/25 bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary"
                                    >
                                      {sub}
                                    </span>
                                  ))}
                                </div>
                              )}
                              {top.objectives && top.objectives.length > 0 && (
                                <ul className="mt-1 list-disc pl-4 text-xs text-muted-foreground">
                                  {top.objectives.map((obj, oIdx) => (
                                    <li key={oIdx}>{obj}</li>
                                  ))}
                                </ul>
                              )}
                              {top.examFocusNotes && (
                                <p className="mt-1 text-[11px] italic text-muted-foreground">
                                  Exam Focus: {top.examFocusNotes}
                                </p>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {viewModalMode === "edit" && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <input
                      value={draft.subject}
                      onChange={(e) => setDraft({ ...draft, subject: e.target.value })}
                      className="rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                      placeholder="Subject"
                    />
                    <input
                      value={draft.level}
                      onChange={(e) => setDraft({ ...draft, level: e.target.value })}
                      className="rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                      placeholder="Level"
                    />
                    <input
                      value={draft.term}
                      onChange={(e) => setDraft({ ...draft, term: e.target.value })}
                      className="rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                      placeholder="Term"
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={draft.overview}
                    onChange={(e) => setDraft({ ...draft, overview: e.target.value })}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                    placeholder="Curriculum overview"
                  />
                  <div className="space-y-3">
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={addModule}
                        className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-semibold text-foreground hover:bg-muted"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Module
                      </button>
                    </div>
                    {draft.modules.map((mod, mIdx) => (
                      <div key={mod.id || mIdx} className="rounded-xl border border-border bg-background p-3 space-y-2.5">
                        <div className="flex items-center gap-2">
                          <input
                            value={mod.title}
                            onChange={(e) => updateModuleTitle(mIdx, e.target.value)}
                            className="flex-1 rounded-lg border border-border bg-card px-2.5 py-1.5 text-sm font-semibold text-foreground"
                          />
                          {draft.modules.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeModule(mIdx)}
                              className="rounded p-1.5 text-muted-foreground hover:text-rose-500"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                        {mod.topics.map((top, tIdx) => (
                          <div key={top.id || tIdx} className="rounded-lg border border-border bg-card p-2.5 space-y-1.5">
                            <div className="flex items-center gap-2">
                              <input
                                type="number"
                                min={1}
                                value={top.weekNumber || tIdx + 1}
                                onChange={(e) =>
                                  updateTopic(mIdx, tIdx, { weekNumber: Number(e.target.value) || 1 })
                                }
                                className="w-16 rounded border border-border bg-background px-2 py-1 text-xs text-foreground"
                              />
                              <input
                                value={top.title}
                                onChange={(e) => updateTopic(mIdx, tIdx, { title: e.target.value })}
                                className="flex-1 rounded border border-border bg-background px-2 py-1 text-xs font-semibold text-foreground"
                              />
                              {mod.topics.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => removeTopic(mIdx, tIdx)}
                                  className="rounded p-1 text-muted-foreground hover:text-rose-500"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                            <textarea
                              rows={2}
                              value={(top.subtopics || []).join(", ")}
                              onChange={(e) =>
                                updateTopic(mIdx, tIdx, {
                                  subtopics: e.target.value
                                    .split(/[,\n]/)
                                    .map((s) => s.trim())
                                    .filter(Boolean),
                                })
                              }
                              placeholder="Sub-concepts / methods to master (comma or line separated)"
                              className="w-full rounded border border-border bg-background px-2 py-1 text-xs text-foreground"
                            />
                            <textarea
                              rows={2}
                              value={(top.objectives || []).join("\n")}
                              onChange={(e) =>
                                updateTopic(mIdx, tIdx, {
                                  objectives: e.target.value
                                    .split("\n")
                                    .map((s) => s.trim())
                                    .filter(Boolean),
                                })
                              }
                              placeholder="Exam / learning objectives (one per line)"
                              className="w-full rounded border border-border bg-background px-2 py-1 text-xs text-muted-foreground"
                            />
                          </div>
                        ))}
                        <button
                          type="button"
                          onClick={() => addTopic(mIdx)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add Topic
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {viewModalMode === "assign" && !editingStudentRef && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-border bg-background p-4 space-y-3">
                    <label className="block text-xs font-semibold text-foreground">
                      Choose Target Audience
                    </label>
                    <select
                      value={assignScope === "library_only" ? "all" : assignScope}
                      onChange={(e) => setAssignScope(e.target.value as typeof assignScope)}
                      className="w-full rounded-xl border border-border bg-card px-3 py-2.5 text-sm text-foreground"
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

                    {assignScope === "class" && mode === "institution" && (
                      <select
                        value={assignClassId}
                        onChange={(e) => setAssignClassId(e.target.value)}
                        className="w-full rounded-xl border border-border bg-card px-3 py-2.5 text-sm text-foreground"
                      >
                        {classes.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    )}

                    {assignScope === "student" && (
                      <select
                        value={assignStudentUid}
                        onChange={(e) => setAssignStudentUid(e.target.value)}
                        className="w-full rounded-xl border border-border bg-card px-3 py-2.5 text-sm text-foreground"
                      >
                        {students.map((st) => (
                          <option key={st.uid} value={st.uid}>
                            {st.fullName}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-border px-6 py-4">
              <div>
                {editingTemplateId && !editingStudentRef && (
                  confirmDelete ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleDeleteTemplate()}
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
                  )
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {viewModalMode === "edit" && editingTemplateId && !editingStudentRef && (
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={syncEditsToStudents}
                      onChange={(e) => setSyncEditsToStudents(e.target.checked)}
                      className="h-3.5 w-3.5 accent-brand"
                    />
                    Sync edits to assigned learners
                  </label>
                )}
                <button
                  type="button"
                  onClick={() => setViewModalOpen(false)}
                  className="rounded-xl border border-border px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted"
                >
                  Close
                </button>
                {viewModalMode === "edit" && (
                  <button
                    type="button"
                    onClick={() => void handleSaveEditedCurriculum()}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                  >
                    {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Save Changes
                  </button>
                )}
                {viewModalMode === "assign" && !editingStudentRef && (
                  <button
                    type="button"
                    onClick={() => void handleAssignExistingTemplate()}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                  >
                    {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                    Assign Now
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
