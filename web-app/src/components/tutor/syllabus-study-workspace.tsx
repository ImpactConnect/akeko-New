"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Compass,
  Download,
  Edit3,
  FileUp,
  Flame,
  GraduationCap,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  Library,
  Loader2,
  Lock,
  Map as MapIcon,
  PanelLeft,
  Pause,
  PlayCircle,
  Plus,
  Send,
  Star,
  Target,
  Trash2,
  Volume2,
  X,
  Zap,
  ZoomIn,
} from "lucide-react";
import { useAuth } from "@/components/providers/app-providers";
import { FlashcardReviewModal } from "@/components/tutor/flashcard-review-modal";
import { LearningDnaModal } from "@/components/learning/learning-dna-modal";
import { WeaknessDiagnosisModal } from "@/components/weakness/weakness-diagnosis-modal";
import type { StudentWeaknessItem } from "@/services/exam-web-service";
import { MathMarkdown } from "@/components/ui/math-markdown";
import { exportTutorSessionToPdf } from "@/lib/export-tutor-pdf";
import {
  DiagramModeHeaderPill,
  DiagramModeSelector,
} from "@/components/tutor/diagram-mode-picker";
import {
  InlineDiagramSlot,
  interleaveMarkdownWithVisuals,
} from "@/components/tutor/inline-diagram-slot";
import { invokeHttpFunction } from "@/lib/firebase/http-functions";
import { getLearningStyleMeta } from "@/services/adaptive-learning-service";
import type { StudentLearningProfile } from "@/types/models";
import {
  fetchVisualPricingConfig,
  generateTutorVisualIllustrationCall,
  loadSavedDiagramModeDefault,
  MAX_STUDY_DOC_BYTES,
  recordInlineMasteryCheckResult,
  resolveStudentFirstName,
  saveDiagramModeDefault,
  uploadAndExtractStudyDocument,
  type SuggestedVisualMeta,
  type TutorDiagramMode,
} from "@/services/tutor-web-service";
import {
  assignCurriculumCall,
  deleteStudentSyllabus,
  fetchCurriculumTemplates,
  fetchStudentFlashcards,
  fetchStudentSyllabuses,
  fetchTopicChatHistory,
  fetchTopicMasteryQuiz,
  getActiveTopicTitle,
  parseSchemeOfWorkCall,
  recordTopicMasteryResult,
  runSyllabusTutorTurn,
  saveTopicActionPlanProgress,
  saveTopicChatHistory,
  saveTopicFlashcardDeck,
  syncSyllabusToStudyPlanner,
  updateActiveSyllabusPointer,
  updateStudentSyllabusDoc,
  type CurriculumCoverageReport,
  type CurriculumTemplate,
  type FlashcardDeck,
  type MasteryQuizQuestion,
  type StudentSyllabusInstance,
  type SyllabusChatTurn,
  type SyllabusModuleNode,
  type SyllabusSourceType,
  type SyllabusTopicNode,
} from "@/services/syllabus-tutor-web-service";

const SECONDARY_TERMS = [
  "First Term",
  "Second Term",
  "Third Term",
  "WAEC / SSCE",
  "JAMB UTME",
  "NECO",
];

const HIGHER_ED_TERMS = [
  "First Semester",
  "Second Semester",
  "Professional Exam",
  "Custom Course",
];

function provenanceBadge(sourceType: SyllabusSourceType) {
  switch (sourceType) {
    case "school_term":
      return {
        label: "School Term",
        cls: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30",
      };
    case "parent_plan":
      return {
        label: "Parent Plan",
        cls: "bg-brand-light text-brand border-brand/30",
      };
    case "official_template":
      return {
        label: "Official",
        cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
      };
    case "student_course":
      return {
        label: "My Course",
        cls: "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30",
      };
    default:
      return {
        label: "My Path",
        cls: "bg-brand/15 text-brand border-brand/30",
      };
  }
}

interface SyllabusStudyWorkspaceProps {
  language: string;
  initialSyllabusId?: string | null;
  onBackToHome?: () => void;
  onSyllabusesChanged?: () => void;
  onQuickAsk?: (prompt: string, options?: { openNotes?: boolean; file?: File }) => void;
}

export function SyllabusStudyWorkspace({
  language,
  initialSyllabusId,
  onBackToHome,
  onSyllabusesChanged,
}: SyllabusStudyWorkspaceProps) {
  const { firebaseUser, profile } = useAuth();

  const isHigherEd =
    profile?.educationLevel === "Undergraduate" || profile?.educationLevel === "Graduate";
  const firstName = resolveStudentFirstName(profile, firebaseUser?.displayName);
  const totalSpendableCredits = Number(profile?.ai_credits ?? 0) + Number(profile?.org_credits ?? 0);
  const zeroCredits = Boolean(profile && !profile.is_unlimited && totalSpendableCredits <= 0);

  const [syllabuses, setSyllabuses] = useState<StudentSyllabusInstance[]>([]);
  const [templates, setTemplates] = useState<CurriculumTemplate[]>([]);
  const [flashcards, setFlashcards] = useState<FlashcardDeck[]>([]);
  const [flashcardsOpen, setFlashcardsOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Hub vs. Focused Lesson Canvas
  const [activeSyllabusId, setActiveSyllabusId] = useState<string | null>(null);
  const [activeModuleId, setActiveModuleId] = useState<string | null>(null);
  const [activeTopicId, setActiveTopicId] = useState<string | null>(null);
  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>({});
  const [roadmapOpen, setRoadmapOpen] = useState(true);

  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      setRoadmapOpen(false);
    }
  }, []);
  const [roadmapViewMode, setRoadmapViewMode] = useState<"list" | "quest">("list");
  const [objectivesOpen, setObjectivesOpen] = useState(false);

  const [startingSubject, setStartingSubject] = useState<string | null>(null);

  // Per-topic persistent chat history keyed by `${syllabusId}:${topicId}`
  const [chatsByTopic, setChatsByTopic] = useState<Record<string, SyllabusChatTurn[]>>({});
  const [loadingChatKey, setLoadingChatKey] = useState<string | null>(null);
  const [chatInput, setChatInput] = useState("");
  const [tutorBusy, setTutorBusy] = useState(false);
  const [tutorError, setTutorError] = useState<string | null>(null);
  const [inlineCheckAnswers, setInlineCheckAnswers] = useState<Record<string, number>>({});
  const [dnaModalOpen, setDnaModalOpen] = useState(false);
  const [diagnoseWeaknessItem, setDiagnoseWeaknessItem] = useState<StudentWeaknessItem | null>(null);
  const [localLearningProfile, setLocalLearningProfile] = useState<StudentLearningProfile | null>(
    null
  );
  const activeLearningProfile = localLearningProfile || profile?.learningProfile || null;
  const activeStyleMeta = getLearningStyleMeta(activeLearningProfile?.learningStyle);

  // Audio playback
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [ttsLoadingId, setTtsLoadingId] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Custom Scheme / Official Library Modal (2-Step Draft Review & Personal Edit)
  const [builderOpen, setBuilderOpen] = useState(false);
  const [builderStep, setBuilderStep] = useState<"input" | "review">("input");
  const [editingPersonalSyllabusId, setEditingPersonalSyllabusId] = useState<string | null>(null);
  const [draftSyllabus, setDraftSyllabus] = useState<{
    subject: string;
    examType: string;
    level: string;
    term: string;
    overview: string;
    strictSequential: boolean;
    modules: SyllabusModuleNode[];
  } | null>(null);
  const [draftCoverage, setDraftCoverage] = useState<CurriculumCoverageReport | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);
  const [syncingPlanner, setSyncingPlanner] = useState(false);
  const [plannerSyncNotice, setPlannerSyncNotice] = useState<string | null>(null);
  const [builderMode, setBuilderMode] = useState<"ai" | "upload">("ai");
  const [builderTab, setBuilderTab] = useState<"build" | "library">("build");
  const [availableTab, setAvailableTab] = useState<"school" | "akeko" | "saved">("school");
  const [showAllOfficialSubjects, setShowAllOfficialSubjects] = useState(false);
  const [builderSubject, setBuilderSubject] = useState("");
  const [builderCourseCode, setBuilderCourseCode] = useState("");
  const [builderCreditUnits, setBuilderCreditUnits] = useState("3");
  const [builderTerm, setBuilderTerm] = useState(isHigherEd ? "First Semester" : "First Term");
  const [builderSchemeText, setBuilderSchemeText] = useState("");
  const [builderStrict, setBuilderStrict] = useState(false);
  const [builderBusy, setBuilderBusy] = useState(false);
  const [builderError, setBuilderError] = useState<string | null>(null);
  const [extractingSchemeFile, setExtractingSchemeFile] = useState(false);
  const [schemeFileName, setSchemeFileName] = useState<string | null>(null);
  const [adoptingTemplateId, setAdoptingTemplateId] = useState<string | null>(null);
  const schemeFileRef = useRef<HTMLInputElement | null>(null);

  // Mastery Quiz Modal
  const [quizOpen, setQuizOpen] = useState(false);
  const [quizLoading, setQuizLoading] = useState(false);
  const [quizError, setQuizError] = useState<string | null>(null);
  const [quizQuestions, setQuizQuestions] = useState<MasteryQuizQuestion[]>([]);
  const [quizPassMark, setQuizPassMark] = useState(70);
  const [quizRealCount, setQuizRealCount] = useState(0);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);
  const [quizSubmitting, setQuizSubmitting] = useState(false);
  const [quizScorePercent, setQuizScorePercent] = useState(0);
  const [quizPassed, setQuizPassed] = useState(false);
  const [quizNextPointer, setQuizNextPointer] = useState<{ modId: string; topId: string } | null>(
    null
  );

  // Dedicated Visual / Diagram Generation state for Syllabus Study turns
  const [diagramMode, setDiagramMode] = useState<TutorDiagramMode>(() => {
    const saved = loadSavedDiagramModeDefault();
    return saved === "off" ? "off" : "auto_expand";
  });
  const [diagramPromptOpen, setDiagramPromptOpen] = useState(false);
  const [diagramPromptShown, setDiagramPromptShown] = useState(false);
  const [visualPricing, setVisualPricing] = useState({
    enabled: true,
    creditCost: 3,
    proDailyLimit: 8,
  });
  const [generatingVisualKeys, setGeneratingVisualKeys] = useState<Record<string, boolean>>({});
  const [visualErrors, setVisualErrors] = useState<Record<string, string>>({});
  const [zoomedDiagram, setZoomedDiagram] = useState<{ url: string; title: string } | null>(null);
  const autoExpandedTurnIdsRef = useRef<Set<string>>(new Set());
  const autoPaidTurnCountRef = useRef<number>(0);

  useEffect(() => {
    void fetchVisualPricingConfig().then(setVisualPricing);
  }, []);

  const loadWorkspaceData = async (openSyllabusId?: string | null) => {
    if (!firebaseUser) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [sylList, tmplList, deckList] = await Promise.all([
        fetchStudentSyllabuses(firebaseUser.uid),
        fetchCurriculumTemplates(profile?.institutionId),
        fetchStudentFlashcards(firebaseUser.uid).catch(() => [] as FlashcardDeck[]),
      ]);
      setSyllabuses(sylList);
      setTemplates(tmplList);
      setFlashcards(deckList);

      if (openSyllabusId) {
        const chosen = sylList.find((s) => s.id === openSyllabusId);
        if (chosen) openSyllabusInFocus(chosen);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your study paths.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWorkspaceData(initialSyllabusId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser?.uid, profile?.institutionId, initialSyllabusId]);

  const openSyllabusInFocus = (syl: StudentSyllabusInstance, preferredTopicId?: string | null) => {
    setActiveSyllabusId(syl.id);
    const urlTopicId =
      preferredTopicId ||
      (typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("topicId")
        : null);

    let mod =
      syl.modules.find((m) => m.id === (syl.currentModuleId || syl.modules[0]?.id)) ||
      syl.modules[0];
    let topId = syl.currentTopicId || mod?.topics[0]?.id || null;

    if (urlTopicId) {
      for (const candidateMod of syl.modules) {
        const hit = candidateMod.topics.find((t) => t.id === urlTopicId);
        if (hit && (!syl.strictSequential || hit.status !== "locked")) {
          mod = candidateMod;
          topId = hit.id;
          break;
        }
      }
    }

    setActiveModuleId(mod?.id || null);
    setActiveTopicId(topId);
    setObjectivesOpen(false);
    setTutorError(null);
    const exp: Record<string, boolean> = {};
    syl.modules.forEach((m, idx) => {
      exp[m.id] = m.id === mod?.id || idx === 0;
    });
    setExpandedModules(exp);
    // Prompt student once on entering a Syllabus Study session if they haven't saved a default preference
    if (!diagramPromptShown && !loadSavedDiagramModeDefault() && visualPricing.enabled) {
      setDiagramPromptShown(true);
      setDiagramPromptOpen(true);
    }
  };

  const activeSyllabus = useMemo(
    () => syllabuses.find((s) => s.id === activeSyllabusId) || null,
    [syllabuses, activeSyllabusId]
  );

  const activeModule: SyllabusModuleNode | null = useMemo(() => {
    if (!activeSyllabus) return null;
    return (
      activeSyllabus.modules.find((m) => m.id === activeModuleId) ||
      activeSyllabus.modules[0] ||
      null
    );
  }, [activeSyllabus, activeModuleId]);

  const activeTopic: SyllabusTopicNode | null = useMemo(() => {
    if (!activeModule) return null;
    return (
      activeModule.topics.find((t) => t.id === activeTopicId) ||
      activeModule.topics[0] ||
      null
    );
  }, [activeModule, activeTopicId]);

  // Compute exact sequential position + previous & next topics across the full syllabus
  const topicSequenceMeta = useMemo(() => {
    if (!activeSyllabus || !activeModule || !activeTopic) {
      return {
        prev: null as { mod: SyllabusModuleNode; top: SyllabusTopicNode } | null,
        next: null as { mod: SyllabusModuleNode; top: SyllabusTopicNode } | null,
        index: 0,
        total: 0,
      };
    }
    const flat: Array<{ mod: SyllabusModuleNode; top: SyllabusTopicNode }> = [];
    for (const m of activeSyllabus.modules) {
      for (const t of m.topics) {
        flat.push({ mod: m, top: t });
      }
    }
    const idx = flat.findIndex(
      (item) => item.mod.id === activeModule.id && item.top.id === activeTopic.id
    );
    return {
      prev: idx > 0 ? flat[idx - 1] : null,
      next: idx >= 0 && idx + 1 < flat.length ? flat[idx + 1] : null,
      index: idx >= 0 ? idx + 1 : 0,
      total: flat.length,
    };
  }, [activeSyllabus, activeModule, activeTopic]);

  const previousTopicMeta = topicSequenceMeta.prev;
  const nextTopicMeta = topicSequenceMeta.next;

  const activeLearningSteps = useMemo(
    () => (activeTopic?.learningSteps || []).filter((s) => s.trim().length > 0),
    [activeTopic]
  );
  const completedStepIndices = useMemo(
    () => activeTopic?.completedStepIndices || [],
    [activeTopic]
  );
  const completedSubtopics = useMemo(
    () => activeTopic?.completedSubtopics || [],
    [activeTopic]
  );
  const nextPendingStepIndex = useMemo(() => {
    if (activeLearningSteps.length === 0) return null;
    for (let i = 0; i < activeLearningSteps.length; i++) {
      if (!completedStepIndices.includes(i)) return i;
    }
    return null;
  }, [activeLearningSteps, completedStepIndices]);

  const topicChatKey =
    activeSyllabus && activeTopic ? `${activeSyllabus.id}:${activeTopic.id}` : "none";
  const currentChat = chatsByTopic[topicChatKey] || [];

  // Load persisted Firestore topic_chats when opening a topic
  useEffect(() => {
    if (!firebaseUser || !activeSyllabus || !activeTopic) return;
    const key = `${activeSyllabus.id}:${activeTopic.id}`;
    if (chatsByTopic[key] !== undefined) return;

    let cancelled = false;
    setLoadingChatKey(key);
    fetchTopicChatHistory(firebaseUser.uid, activeSyllabus.id, activeTopic.id)
      .then((turns) => {
        if (!cancelled) {
          setChatsByTopic((prev) => ({ ...prev, [key]: turns }));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setChatsByTopic((prev) => ({ ...prev, [key]: [] }));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingChatKey((cur) => (cur === key ? null : cur));
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser?.uid, activeSyllabus?.id, activeTopic?.id]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [currentChat.length, tutorBusy]);

  // Registered profile subjects/courses not yet started as syllabuses (eliminates cold-start dead end!)
  const unstartedSubjects = useMemo(() => {
    const raw = isHigherEd
      ? profile?.currentCourses || []
      : profile?.currentSubjects || [];
    const candidates =
      raw.length > 0
        ? raw
        : isHigherEd
          ? []
          : ["Mathematics", "English Language", "Physics", "Chemistry", "Biology"];

    const activeLower = new Set(syllabuses.map((s) => s.subject.trim().toLowerCase()));
    return candidates.filter((sub) => !activeLower.has(sub.trim().toLowerCase())).slice(0, 6);
  }, [isHigherEd, profile?.currentCourses, profile?.currentSubjects, syllabuses]);

  // Scoped Available Syllabuses:
  // 1) Official Admin templates (available to all; filtered by student's registered subjects unless toggled)
  // 2) Institution & Parent syllabuses (strictly scoped to invited student's institutionId / parent assignments)
  const studentSubjectSet = useMemo(() => {
    const raw = isHigherEd
      ? profile?.currentCourses || []
      : profile?.currentSubjects || [];
    return raw.map((s) => s.trim().toLowerCase()).filter(Boolean);
  }, [isHigherEd, profile?.currentCourses, profile?.currentSubjects]);

  const subjectMatchesStudent = (subj: string) => {
    if (studentSubjectSet.length === 0) return true;
    const lower = subj.trim().toLowerCase();
    return studentSubjectSet.some((s) => lower.includes(s) || s.includes(lower));
  };

  const templateMatchesStudentLevel = (tmpl: CurriculumTemplate): boolean => {
    const studentClass = (profile?.currentClass || profile?.currentLevel || "").trim().toLowerCase();
    if (!studentClass) return true;
    const targets = (tmpl.targetLevels || []).map((l) => l.trim().toLowerCase());
    if (targets.length > 0) {
      if (targets.some((t) => studentClass.includes(t) || t.includes(studentClass))) return true;
      if (studentClass.includes("jamb") && targets.some((t) => t.startsWith("ss"))) return true;
      return false;
    }
    const rawLevel = (tmpl.level || "").trim().toLowerCase();
    if (!rawLevel) return true;
    if (rawLevel.includes("all secondary") && (studentClass.startsWith("jss") || studentClass.startsWith("ss") || studentClass.includes("jamb"))) {
      return true;
    }
    if (rawLevel.includes("jss class") && studentClass.startsWith("jss")) return true;
    if (rawLevel.includes("ss class") && (studentClass.startsWith("ss") || studentClass.includes("jamb"))) {
      return true;
    }
    if (rawLevel.includes("undergrad") && studentClass.includes("level")) return true;
    if (rawLevel.includes(studentClass) || studentClass.includes(rawLevel)) return true;
    return false;
  };

  const officialTemplates = useMemo(() => {
    const all = templates.filter((t) => t.scope === "official");
    if (showAllOfficialSubjects) return all;
    const matched = all.filter(
      (t) => templateMatchesStudentLevel(t) && subjectMatchesStudent(t.subject)
    );
    if (matched.length > 0) return matched;
    const levelOnly = all.filter((t) => templateMatchesStudentLevel(t));
    return levelOnly.length > 0 ? levelOnly : all;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templates, showAllOfficialSubjects, studentSubjectSet, profile?.currentClass, profile?.currentLevel]);

  const institutionAndParentRows = useMemo(() => {
    const rows: Array<{
      key: string;
      subject: string;
      sourceLabel: string;
      levelTerm: string;
      topicsCount: number;
      existingSyllabus?: StudentSyllabusInstance;
      template?: CurriculumTemplate;
    }> = [];

    // Assigned school_term, parent_plan, or sponsor_plan syllabuses
    syllabuses
      .filter(
        (s) =>
          s.sourceType === "school_term" ||
          s.sourceType === "parent_plan" ||
          s.sourceType === "sponsor_plan"
      )
      .forEach((s) => {
        rows.push({
          key: `assigned_${s.id}`,
          subject: s.courseCode ? `${s.courseCode} · ${s.subject}` : s.subject,
          sourceLabel:
            s.sourceType === "parent_plan"
              ? "Parent Plan"
              : s.sourceType === "sponsor_plan"
                ? "Sponsor Plan"
                : "School Term",
          levelTerm: `${s.level} · ${s.term || s.examType}`,
          topicsCount: s.totalTopics,
          existingSyllabus: s,
        });
      });

    // School templates strictly matching student's institutionId (never shown to uninvited students)
    if (profile?.institutionId) {
      templates
        .filter(
          (t) =>
            t.scope === "institution" &&
            t.institutionId === profile.institutionId &&
            (showAllOfficialSubjects || subjectMatchesStudent(t.subject))
        )
        .forEach((t) => {
          const alreadyAdopted = syllabuses.find((s) => s.templateId === t.id);
          if (alreadyAdopted && rows.some((r) => r.existingSyllabus?.id === alreadyAdopted.id)) {
            return;
          }
          rows.push({
            key: `inst_tmpl_${t.id}`,
            subject: t.courseCode ? `${t.courseCode} · ${t.subject}` : t.subject,
            sourceLabel: "School Template",
            levelTerm: `${t.level} · ${t.term || t.examType}`,
            topicsCount: t.totalTopics,
            existingSyllabus: alreadyAdopted,
            template: t,
          });
        });
    }

    return rows;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syllabuses, templates, profile?.institutionId, showAllOfficialSubjects, studentSubjectSet]);

  const mySavedSyllabuses = useMemo(
    () =>
      syllabuses.filter(
        (s) =>
          s.sourceType !== "school_term" &&
          s.sourceType !== "parent_plan" &&
          s.sourceType !== "sponsor_plan"
      ),
    [syllabuses]
  );

  const dueFlashcardsCount = useMemo(
    () => flashcards.filter((d) => d.isDue).length,
    [flashcards]
  );

  // 1-Click Starter from a registered Subject/Course card (zero modal!)
  const handleQuickStartSubject = async (subjectName: string) => {
    if (!firebaseUser || startingSubject) return;
    setStartingSubject(subjectName);
    setError(null);
    try {
      const levelStr = isHigherEd
        ? `${profile?.currentLevel || "Undergraduate"}${profile?.discipline ? ` · ${profile.discipline}` : ""}`
        : `${profile?.currentClass || "SS3"}${profile?.academicStream ? ` (${profile.academicStream})` : ""}`;
      const defaultTrack = isHigherEd ? "First Semester" : "WAEC / JAMB Term Path";

      const res = await parseSchemeOfWorkCall({
        subject: subjectName,
        examType: defaultTrack,
        level: levelStr,
        term: defaultTrack,
        educationLevel: profile?.educationLevel || "Secondary",
        strictSequential: false,
        saveToStudent: true,
      });

      await loadWorkspaceData(res.syllabusId);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Could not start ${subjectName} study path. Check your AI credits or try again.`
      );
    } finally {
      setStartingSubject(null);
    }
  };

  const handleSelectTopic = async (mod: SyllabusModuleNode, top: SyllabusTopicNode) => {
    if (!activeSyllabus || !firebaseUser) return;
    if (activeSyllabus.strictSequential && top.status === "locked") return;
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      setRoadmapOpen(false);
    }
    setActiveModuleId(mod.id);
    setActiveTopicId(top.id);
    setObjectivesOpen(false);
    setTutorError(null);
    setExpandedModules((prev) => ({ ...prev, [mod.id]: true }));
    try {
      await updateActiveSyllabusPointer(firebaseUser.uid, activeSyllabus.id, mod.id, top.id);
      setSyllabuses((prev) =>
        prev.map((s) =>
          s.id === activeSyllabus.id
            ? { ...s, currentModuleId: mod.id, currentTopicId: top.id }
            : s
        )
      );
    } catch {
      // Non-blocking pointer sync
    }
  };

  const invokeTutorAction = async (
    action: "teach" | "teach_step" | "teach_subtopic" | "reply" | "remediate" | "prerequisite_rescue",
    options?: {
      userMessage?: string;
      missedConcepts?: string[];
      stepIndex?: number;
      focusedSubtopic?: string;
    }
  ) => {
    if (!firebaseUser || !activeSyllabus || !activeModule || !activeTopic || tutorBusy) return;
    setTutorBusy(true);
    setTutorError(null);

    const key = `${activeSyllabus.id}:${activeTopic.id}`;
    const existing = chatsByTopic[key] || [];
    const stepIdx = typeof options?.stepIndex === "number" ? options.stepIndex : null;
    const stepText =
      stepIdx !== null && activeLearningSteps[stepIdx] ? activeLearningSteps[stepIdx] : "";
    const focusedSub = (options?.focusedSubtopic || "").trim();

    const userBubbleText =
      action === "teach_step" && stepIdx !== null
        ? `Step ${stepIdx + 1} of ${activeLearningSteps.length}: ${stepText.replace(/^Step\s*\d+\s*:\s*/i, "")}`
        : action === "teach_subtopic" && focusedSub
          ? `Deep dive into ${focusedSub} (${activeTopic.title})`
          : action === "teach"
            ? `Teach me ${activeTopic.title} completely — covering every sub-concept and objective.`
            : action === "remediate"
              ? `Walk me through a quick remedial lesson on the concepts I missed in ${activeTopic.title}.`
              : action === "prerequisite_rescue"
                ? `Refresh the prerequisite basics I need before ${activeTopic.title}.`
                : (options?.userMessage || "").trim();

    if (action === "reply" && !userBubbleText) {
      setTutorBusy(false);
      return;
    }

    const withUserTurn: SyllabusChatTurn[] = [
      ...existing,
      {
        id: `u_${Date.now()}`,
        sender: "user",
        content: userBubbleText,
        stepIndex: stepIdx,
        focusedSubtopic: focusedSub || null,
      },
    ];
    setChatsByTopic((prev) => ({ ...prev, [key]: withUserTurn }));
    if (action === "reply") setChatInput("");

    try {
      const res = await runSyllabusTutorTurn({
        subject: activeSyllabus.subject,
        examType: activeSyllabus.term || activeSyllabus.examType,
        level: activeSyllabus.level,
        moduleTitle: activeModule.title,
        topicTitle: activeTopic.title,
        subtopics: activeTopic.subtopics,
        objectives: activeTopic.objectives,
        learningSteps: activeLearningSteps,
        examFocusNotes: activeTopic.examFocusNotes,
        activeStepIndex: stepIdx,
        focusedSubtopic: focusedSub || null,
        coveredSubtopics: completedSubtopics,
        previousTopicTitle: previousTopicMeta?.top.title || null,
        nextTopicTitle: nextTopicMeta?.top.title || null,
        topicPosition:
          topicSequenceMeta.total > 0
            ? {
                index: topicSequenceMeta.index,
                total: topicSequenceMeta.total,
                weekNumber: activeTopic.weekNumber,
              }
            : undefined,
        gapType:
          typeof window !== "undefined"
            ? new URLSearchParams(window.location.search).get("gapType")
            : null,
        learningProfile: activeLearningProfile,
        language,
        diagramMode,
        action,
        history: existing.slice(-8).map((m) => ({ sender: m.sender, content: m.content })),
        userMessage: options?.userMessage,
        missedConcepts: options?.missedConcepts,
      });

      const visualsList =
        res.suggestedVisuals && res.suggestedVisuals.length > 0
          ? res.suggestedVisuals
          : res.suggestedVisual
            ? [
                {
                  ...res.suggestedVisual,
                  visualPlacement: res.suggestedVisual.visualPlacement || res.visualPlacement || null,
                },
              ]
            : [];
      const preCachedMap: NonNullable<SyllabusChatTurn["visualImages"]> = {};
      if (diagramMode !== "off") {
        visualsList.forEach((v) => {
          if (v.cachedImageUrl) {
            preCachedMap[v.conceptKey] = {
              imageUrl: v.cachedImageUrl,
              title: v.title,
              conceptKey: v.conceptKey,
              fromCache: true,
              creditsCharged: 0,
              attribution: v.attribution || null,
            };
          }
        });
      }
      const autoCachedUrl =
        diagramMode !== "off" ? res.suggestedVisual?.cachedImageUrl || null : null;
      const finalTurns: SyllabusChatTurn[] = [
        ...withUserTurn,
        {
          id: `a_${Date.now()}`,
          sender: "assistant",
          content: res.reply || "I could not generate a lesson response. Please try again.",
          masteryCheck: res.masteryCheck || null,
          suggestedVisual: res.suggestedVisual || null,
          suggestedVisuals: visualsList.length > 0 ? visualsList : null,
          visualImages: Object.keys(preCachedMap).length > 0 ? preCachedMap : null,
          visualPlacement: res.visualPlacement || null,
          imageUrl: autoCachedUrl,
          visualTitle: autoCachedUrl ? res.suggestedVisual?.title || null : null,
          visualFromCache: Boolean(autoCachedUrl),
          stepIndex: stepIdx,
          focusedSubtopic: focusedSub || null,
        },
      ];
      setChatsByTopic((prev) => ({ ...prev, [key]: finalTurns }));
      // Persist cross-device in Firestore (`topic_chats`)
      saveTopicChatHistory(firebaseUser.uid, activeSyllabus.id, activeTopic.id, finalTurns).catch(
        () => {}
      );

      // Persist Action Plan step / sub-concept progress automatically
      if (action === "teach_step" || action === "teach_subtopic" || action === "teach") {
        saveTopicActionPlanProgress({
          uid: firebaseUser.uid,
          syllabus: activeSyllabus,
          moduleId: activeModule.id,
          topicId: activeTopic.id,
          markStepIndex: action === "teach_step" ? stepIdx : null,
          markSubtopic: action === "teach_subtopic" ? focusedSub : null,
          markAllSteps: action === "teach",
        })
          .then((updatedSyl) => {
            setSyllabuses((prev) =>
              prev.map((s) => (s.id === updatedSyl.id ? updatedSyl : s))
            );
          })
          .catch(() => {});
      }
    } catch (err) {
      setTutorError(err instanceof Error ? err.message : "Syllabus Tutor could not respond.");
    } finally {
      setTutorBusy(false);
    }
  };

  const getTurnVisualList = (turn: SyllabusChatTurn): SuggestedVisualMeta[] => {
    if (turn.suggestedVisuals && turn.suggestedVisuals.length > 0) return turn.suggestedVisuals;
    if (turn.suggestedVisual) {
      return [
        {
          ...turn.suggestedVisual,
          visualPlacement: turn.suggestedVisual.visualPlacement || turn.visualPlacement || null,
        },
      ];
    }
    return [];
  };

  const resolveTurnSavedImage = (
    turn: SyllabusChatTurn,
    vis: SuggestedVisualMeta,
    idx: number
  ) => {
    const mapped = turn.visualImages?.[vis.conceptKey];
    if (mapped?.imageUrl) {
      return {
        imageUrl: mapped.imageUrl,
        title: mapped.title || vis.title,
        attribution: mapped.attribution || vis.attribution || null,
        fromCache: mapped.fromCache,
      };
    }
    if (idx === 0 && turn.imageUrl) {
      return {
        imageUrl: turn.imageUrl,
        title: turn.visualTitle || vis.title,
        attribution: turn.visualAttribution || vis.attribution || null,
        fromCache: turn.visualFromCache,
      };
    }
    return null;
  };

  const handleGenerateTurnVisual = async (
    turn: SyllabusChatTurn,
    targetVisual?: SuggestedVisualMeta
  ) => {
    const vis = targetVisual || turn.suggestedVisual;
    if (!firebaseUser || !activeSyllabus || !activeTopic || !vis) return;
    const genKey = `${turn.id}:${vis.conceptKey}`;
    if (generatingVisualKeys[genKey]) return;
    setGeneratingVisualKeys((prev) => ({ ...prev, [genKey]: true }));
    setVisualErrors((prev) => {
      const next = { ...prev };
      delete next[genKey];
      return next;
    });
    setTutorError(null);
    try {
      const res = await generateTutorVisualIllustrationCall({
        source: "syllabus",
        sessionId: activeSyllabus.id,
        messageId: turn.id,
        conceptKey: vis.conceptKey,
        title: vis.title,
        prompt: vis.prompt,
        subject: activeSyllabus.subject,
        level: activeSyllabus.level,
      });
      if (res.imageUrl) {
        setChatsByTopic((prev) => {
          const updated = (prev[topicChatKey] || []).map((t) =>
            t.id === turn.id
              ? {
                  ...t,
                  imageUrl: t.imageUrl || res.imageUrl,
                  visualTitle: t.visualTitle || res.title || vis.title,
                  visualAttribution: t.visualAttribution || res.attribution || null,
                  visualFromCache: t.imageUrl ? t.visualFromCache : res.fromCache,
                  visualImages: {
                    ...(t.visualImages || {}),
                    [vis.conceptKey]: {
                      imageUrl: res.imageUrl,
                      title: res.title || vis.title,
                      conceptKey: vis.conceptKey,
                      fromCache: res.fromCache,
                      creditsCharged: res.creditsCharged,
                      attribution: res.attribution || null,
                    },
                  },
                }
              : t
          );
          saveTopicChatHistory(firebaseUser.uid, activeSyllabus.id, activeTopic.id, updated).catch(
            () => {}
          );
          return { ...prev, [topicChatKey]: updated };
        });
      }
    } catch (err) {
      const raw =
        err instanceof Error
          ? err.message
          : "Could not generate the diagram right now. Please try again.";
      const cleanErr = raw.replace(/^(INSUFFICIENT_CREDITS|QUOTA_EXCEEDED|GUARDRAIL_LIMIT):\s*/i, "");
      setVisualErrors((prev) => ({ ...prev, [genKey]: cleanErr }));
      setTutorError(cleanErr);
    } finally {
      setGeneratingVisualKeys((prev) => {
        const next = { ...prev };
        delete next[genKey];
        return next;
      });
    }
  };

  // Progressive Auto-Expand for Syllabus Study: all diagrams in latest turn generate in parallel
  useEffect(() => {
    if (diagramMode === "off" || tutorBusy) return;
    const turns = chatsByTopic[topicChatKey] || [];
    const latest = [...turns]
      .reverse()
      .find((t) => t.sender === "assistant" && getTurnVisualList(t).length > 0);
    if (!latest) return;

    const list = getTurnVisualList(latest);
    list.forEach((vis, idx) => {
      const genKey = `${latest.id}:${vis.conceptKey}`;
      if (autoExpandedTurnIdsRef.current.has(genKey)) return;
      if (resolveTurnSavedImage(latest, vis, idx)) {
        autoExpandedTurnIdsRef.current.add(genKey);
        return;
      }
      const isFree = vis.cached || vis.creditCost <= 0 || Boolean(profile?.is_unlimited);
      const credits = totalSpendableCredits;
      if (!isFree) {
        if (autoPaidTurnCountRef.current >= 8 || credits < vis.creditCost) {
          autoExpandedTurnIdsRef.current.add(genKey);
          return;
        }
        autoPaidTurnCountRef.current += 1;
      }
      autoExpandedTurnIdsRef.current.add(genKey);
      void handleGenerateTurnVisual(latest, vis);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatsByTopic, topicChatKey, diagramMode, tutorBusy]);

  const handleSpeakTurn = async (turn: SyllabusChatTurn) => {
    if (playingId === turn.id) {
      audioRef.current?.pause();
      if (typeof window !== "undefined") window.speechSynthesis?.cancel();
      setPlayingId(null);
      return;
    }

    const playUrl = (url: string) => {
      if (!audioRef.current) audioRef.current = new Audio();
      audioRef.current.src = url;
      audioRef.current.onended = () => setPlayingId(null);
      audioRef.current.play().catch(() => setPlayingId(null));
      setPlayingId(turn.id);
    };

    if (turn.voiceUrl) {
      playUrl(turn.voiceUrl);
      return;
    }

    if (firebaseUser) {
      setTtsLoadingId(turn.id);
      try {
        const res = await invokeHttpFunction<{ voice_url?: string }>("generateTTS", {
          uid: firebaseUser.uid,
          sessionId: activeSyllabus?.id || "syllabus-tts",
          text: turn.content.slice(0, 1200),
          language,
        });
        if (res.voice_url) {
          setChatsByTopic((prev) => ({
            ...prev,
            [topicChatKey]: (prev[topicChatKey] || []).map((t) =>
              t.id === turn.id ? { ...t, voiceUrl: res.voice_url } : t
            ),
          }));
          playUrl(res.voice_url);
          return;
        }
      } catch {
        // Fallback to browser speech synthesis
      } finally {
        setTtsLoadingId(null);
      }
    }

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const plain = turn.content.replace(/[$#*`_]/g, "");
      const utter = new SpeechSynthesisUtterance(plain);
      utter.onend = () => setPlayingId(null);
      setPlayingId(turn.id);
      window.speechSynthesis.speak(utter);
    }
  };

  const handleOpenQuiz = async () => {
    if (!activeSyllabus || !activeModule || !activeTopic) return;
    setQuizOpen(true);
    setQuizLoading(true);
    setQuizError(null);
    setQuizSubmitted(false);
    setQuizAnswers({});
    setQuizNextPointer(null);

    try {
      const res = await fetchTopicMasteryQuiz({
        examType: activeSyllabus.term || activeSyllabus.examType,
        subject: activeSyllabus.subject,
        level: activeSyllabus.level,
        moduleTitle: activeModule.title,
        topicTitle: activeTopic.title,
        subtopics: activeTopic.subtopics,
        objectives: activeTopic.objectives,
        count: 5,
      });
      setQuizQuestions(res.questions || []);
      setQuizPassMark(res.passMarkPercentage || 70);
      setQuizRealCount(res.realPastQuestionCount || 0);
    } catch (err) {
      setQuizError(err instanceof Error ? err.message : "Could not generate mastery quiz.");
    } finally {
      setQuizLoading(false);
    }
  };

  const handleSubmitQuiz = async () => {
    if (!firebaseUser || !activeSyllabus || !activeModule || !activeTopic) return;
    if (quizQuestions.length === 0) return;

    setQuizSubmitting(true);
    try {
      let correct = 0;
      quizQuestions.forEach((q) => {
        if (quizAnswers[q.id] === q.correctIndex) correct += 1;
      });
      const scorePercent = Math.round((correct / quizQuestions.length) * 100);
      setQuizScorePercent(scorePercent);

      const result = await recordTopicMasteryResult({
        uid: firebaseUser.uid,
        syllabus: activeSyllabus,
        moduleId: activeModule.id,
        topicId: activeTopic.id,
        scorePercent,
        passMarkPercentage: quizPassMark,
      });

      setQuizPassed(result.passed);
      setQuizNextPointer(
        result.nextModuleId && result.nextTopicId
          ? { modId: result.nextModuleId, topId: result.nextTopicId }
          : null
      );
      setSyllabuses((prev) =>
        prev.map((s) => (s.id === activeSyllabus.id ? result.updatedSyllabus : s))
      );
      setQuizSubmitted(true);

      // Silently auto-save spaced-repetition flashcards on quiz completion (deduplicated per topic)
      saveTopicFlashcardDeck({
        uid: firebaseUser.uid,
        syllabusId: activeSyllabus.id,
        subject: activeSyllabus.subject,
        topicId: activeTopic.id,
        topicTitle: activeTopic.title,
        questions: quizQuestions,
      })
        .then(() => fetchStudentFlashcards(firebaseUser.uid))
        .then((decks) => setFlashcards(decks))
        .catch(() => {});
    } catch (err) {
      setQuizError(err instanceof Error ? err.message : "Could not save your quiz result.");
    } finally {
      setQuizSubmitting(false);
    }
  };

  const handleRunRemedialFromQuiz = () => {
    const missed = quizQuestions
      .filter((q) => quizAnswers[q.id] !== q.correctIndex)
      .map((q) => `${q.conceptTag}: ${q.question.slice(0, 120)}`);
    setQuizOpen(false);
    invokeTutorAction("remediate", { missedConcepts: missed });
  };

  const handleAdvanceToNextTopic = () => {
    if (!activeSyllabus || !quizNextPointer) {
      setQuizOpen(false);
      return;
    }
    const nextMod = activeSyllabus.modules.find((m) => m.id === quizNextPointer.modId);
    const nextTop = nextMod?.topics.find((t) => t.id === quizNextPointer.topId);
    setQuizOpen(false);
    if (nextMod && nextTop) {
      handleSelectTopic(nextMod, nextTop);
    }
  };

  const handleBuildSyllabus = async () => {
    if (!firebaseUser) return;
    const subjectTrimmed = builderSubject.trim();
    const schemeTrimmed = builderSchemeText.trim();
    if (!subjectTrimmed && !schemeTrimmed) {
      setBuilderError("Enter a subject/course title or upload/paste your syllabus topics.");
      return;
    }
    setBuilderBusy(true);
    setBuilderError(null);
    try {
      const levelStr = isHigherEd
        ? `${profile?.currentLevel || "Undergraduate"}${profile?.discipline ? ` · ${profile.discipline}` : ""}`
        : `${profile?.currentClass || "SS2"}${profile?.academicStream ? ` (${profile.academicStream})` : ""}`;

      // Step 1 -> Generate editable structured draft first (never blind-save without student review)
      const res = await parseSchemeOfWorkCall({
        subject: subjectTrimmed || undefined,
        examType: builderTerm,
        level: levelStr,
        term: builderTerm,
        educationLevel: profile?.educationLevel || "Secondary",
        schemeText: schemeTrimmed || undefined,
        strictSequential: builderStrict,
        saveToStudent: false,
        saveAsTemplate: false,
        courseCode: isHigherEd && builderCourseCode.trim() ? builderCourseCode.trim() : undefined,
        creditUnits: isHigherEd && builderCreditUnits ? Number(builderCreditUnits) : undefined,
      });

      const syl = res.syllabus;
      setEditingPersonalSyllabusId(null);
      setDraftCoverage(res.coverageReport || null);
      setDraftSyllabus({
        subject: syl.subject || subjectTrimmed || "My Study Path",
        examType: syl.examType || builderTerm,
        level: syl.level || levelStr,
        term: syl.term || builderTerm,
        overview: syl.overview || "",
        strictSequential: builderStrict,
        modules: JSON.parse(JSON.stringify(syl.modules || [])),
      });
      setBuilderStep("review");
    } catch (err) {
      setBuilderError(
        err instanceof Error ? err.message : "Could not generate syllabus draft. Please retry."
      );
    } finally {
      setBuilderBusy(false);
    }
  };

  const canEditPersonalSyllabus = (syl: StudentSyllabusInstance): boolean => {
    const isPersonalSource =
      syl.sourceType === "student_custom" || syl.sourceType === "student_course";
    const isNotFromTemplate = !syl.templateId;
    const isSelfCreated = !syl.assignedByUid || syl.assignedByUid === firebaseUser?.uid;
    return isPersonalSource && isNotFromTemplate && isSelfCreated;
  };

  const handleOpenEditPersonalSyllabus = (syl: StudentSyllabusInstance) => {
    if (!canEditPersonalSyllabus(syl)) {
      return;
    }
    setDraftCoverage(null);
    setEditingPersonalSyllabusId(syl.id);
    setDraftSyllabus({
      subject: syl.subject,
      examType: syl.examType || "Custom Syllabus",
      level: syl.level,
      term: syl.term || syl.examType || "First Term",
      overview: syl.overview || "",
      strictSequential: Boolean(syl.strictSequential),
      modules: JSON.parse(JSON.stringify(syl.modules || [])),
    });
    setBuilderError(null);
    setBuilderTab("build");
    setBuilderStep("review");
    setBuilderOpen(true);
  };

  const handleSaveStudentDraft = async () => {
    if (!firebaseUser || !draftSyllabus) return;
    if (!draftSyllabus.subject.trim() || draftSyllabus.modules.length === 0) {
      setBuilderError("Syllabus must have a title and at least one module.");
      return;
    }
    setSavingDraft(true);
    setBuilderError(null);
    try {
      let targetSylId: string | null = editingPersonalSyllabusId;
      if (editingPersonalSyllabusId) {
        await updateStudentSyllabusDoc(firebaseUser.uid, editingPersonalSyllabusId, {
          subject: draftSyllabus.subject.trim(),
          level: draftSyllabus.level,
          term: draftSyllabus.term,
          overview: draftSyllabus.overview,
          strictSequential: draftSyllabus.strictSequential,
          modules: draftSyllabus.modules,
        });
      } else {
        const res = await assignCurriculumCall({
          inlineSyllabus: {
            subject: draftSyllabus.subject.trim(),
            examType: draftSyllabus.examType,
            level: draftSyllabus.level,
            term: draftSyllabus.term,
            overview: draftSyllabus.overview,
            strictSequential: draftSyllabus.strictSequential,
            modules: draftSyllabus.modules,
          },
          targetType: "self",
          strictSequential: draftSyllabus.strictSequential,
          term: draftSyllabus.term,
        });
        targetSylId = res.syllabusIds?.[0] || null;
      }

      setBuilderOpen(false);
      setBuilderStep("input");
      setDraftSyllabus(null);
      setEditingPersonalSyllabusId(null);
      setBuilderSubject("");
      setBuilderCourseCode("");
      setBuilderSchemeText("");
      setSchemeFileName(null);
      await loadWorkspaceData(targetSylId);
      onSyllabusesChanged?.();
    } catch (err) {
      setBuilderError(err instanceof Error ? err.message : "Could not save syllabus.");
    } finally {
      setSavingDraft(false);
    }
  };

  const handleSyncActiveToPlanner = async () => {
    if (!firebaseUser || !activeSyllabus || syncingPlanner) return;
    setSyncingPlanner(true);
    setPlannerSyncNotice(null);
    try {
      const count = await syncSyllabusToStudyPlanner(firebaseUser.uid, activeSyllabus);
      setPlannerSyncNotice(
        count > 0
          ? `Added ${count} weekly topic${count === 1 ? "" : "s"} to your Study Planner.`
          : "All topics in this curriculum are already mastered!"
      );
    } catch (err) {
      setPlannerSyncNotice(
        err instanceof Error ? err.message : "Could not sync to Study Planner."
      );
    } finally {
      setSyncingPlanner(false);
    }
  };

  const handleAdoptTemplate = async (tmpl: CurriculumTemplate) => {
    if (!firebaseUser) return;
    setAdoptingTemplateId(tmpl.id);
    setBuilderError(null);
    try {
      const res = await assignCurriculumCall({
        templateId: tmpl.id,
        targetType: "self",
        strictSequential: tmpl.strictSequential,
      });
      setBuilderOpen(false);
      await loadWorkspaceData(res.syllabusIds?.[0] || null);
    } catch (err) {
      setBuilderError(err instanceof Error ? err.message : "Could not add curriculum template.");
    } finally {
      setAdoptingTemplateId(null);
    }
  };

  const handleDeleteSyllabus = async (syl: StudentSyllabusInstance) => {
    if (!firebaseUser) return;
    if (
      syl.sourceType === "school_term" ||
      syl.sourceType === "parent_plan" ||
      syl.sourceType === "sponsor_plan"
    ) {
      return;
    }
    try {
      await deleteStudentSyllabus(firebaseUser.uid, syl.id);
      setActiveSyllabusId(null);
      await loadWorkspaceData();
    } catch {
      // ignore
    }
  };

  if (!firebaseUser) {
    return (
      <div className="rounded-2xl border bg-card p-8 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand/10 text-brand">
          <Compass className="h-6 w-6" />
        </div>
        <h2 className="font-heading text-lg font-extrabold">
          Sign in to open your Study Paths
        </h2>
        <p className="mx-auto mt-1.5 max-w-md text-xs text-muted-foreground">
          Follow your School Term Scheme of Work, Parent Plan, WAEC/JAMB roadmap, or University
          Course Outline with AI-guided lessons and mastery quizzes.
        </p>
        <Link
          href="/sign-in"
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white hover:bg-brand-dark"
        >
          Sign In <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {error && (
        <div className="flex items-center justify-between rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {/* ==================== VIEW 1: 2-COLUMN SYLLABUS LEARNING PAGE ==================== */}
      {!activeSyllabus ? (
        <div className="space-y-5">
          {/* Slim Top Header */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {onBackToHome && (
                <button
                  type="button"
                  onClick={onBackToHome}
                  className="inline-flex items-center gap-1 rounded-xl border bg-card px-3 py-1.5 text-xs font-bold hover:border-brand"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Tutor Home
                </button>
              )}
              <div>
                <h2 className="font-heading text-lg font-extrabold sm:text-xl">
                  Syllabus &amp; Curriculum Study
                </h2>
                <p className="text-xs text-muted-foreground">
                  Structured paths for{" "}
                  <strong>
                    {isHigherEd
                      ? `${profile?.currentLevel || "University"}${profile?.discipline ? ` · ${profile.discipline}` : ""}`
                      : `${profile?.currentClass || "High School"}${profile?.academicStream ? ` (${profile.academicStream})` : ""}`}
                  </strong>
                  , {firstName}.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {zeroCredits && (
                <Link
                  href="/credits"
                  className="inline-flex items-center gap-1 rounded-xl border border-brand/40 bg-brand-light px-2.5 py-1.5 text-xs font-bold text-brand"
                >
                  <Zap className="h-3.5 w-3.5" /> 0 Credits
                </Link>
              )}
              {flashcards.length > 0 && (
                <button
                  type="button"
                  onClick={() => setFlashcardsOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border bg-card px-3 py-1.5 text-xs font-bold hover:border-brand"
                >
                  <Layers className="h-3.5 w-3.5 text-brand" />
                  {dueFlashcardsCount > 0
                    ? `${dueFlashcardsCount} Flashcards Due`
                    : `Flashcards (${flashcards.length})`}
                </button>
              )}
            </div>
          </div>

          {/* 1. TOP STARTED SYLLABUS PROGRESS SECTION WITH RESUME BUTTON */}
          {syllabuses.length > 0 && (
            <div className="rounded-2xl border bg-card p-5">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h3 className="flex items-center gap-2 font-heading text-sm font-extrabold">
                    <PlayCircle className="h-4 w-4 text-emerald-500" />
                    Your Started Syllabuses ({syllabuses.length})
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Resume right where you stopped on any curriculum roadmap.
                  </p>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {syllabuses.map((syl) => {
                  const badge = provenanceBadge(syl.sourceType);
                  const currentTopic = getActiveTopicTitle(syl);
                  return (
                    <div
                      key={syl.id}
                      className="flex flex-col justify-between rounded-xl border bg-background p-3.5 transition hover:border-brand/60"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`rounded-md border px-2 py-0.5 text-xs font-bold ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                          <span className="text-xs font-extrabold text-emerald-500">
                            {syl.overallMasteryPercent}%
                          </span>
                        </div>
                        <h4 className="mt-2 truncate font-heading text-sm font-extrabold">
                          {syl.courseCode ? `${syl.courseCode} · ` : ""}
                          {syl.subject}
                        </h4>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                          Next: {currentTopic}
                        </p>
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-card"
                            style={{ width: `${Math.max(4, syl.overallMasteryPercent)}%` }}
                          />
                        </div>
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-2">
                        <span className="text-xs text-muted-foreground">
                          {syl.masteredTopics}/{syl.totalTopics} topics
                        </span>
                        <button
                          type="button"
                          onClick={() => openSyllabusInFocus(syl)}
                          className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold text-white"
                        >
                          Resume <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 2. MAIN 2-COLUMN LAYOUT (EQUAL 50%/50% WIDTH & EQUAL HEIGHT): AVAILABLE SYLLABUSES | GENERATE CUSTOM SYLLABUS */}
          <div className="grid gap-5 lg:grid-cols-2 lg:items-stretch">
            {/* LEFT COLUMN (50% width, equal height): Tabbed Available Syllabuses (1 source displayed at a time) */}
            <div className="flex h-full flex-col rounded-2xl border bg-card p-4 sm:p-5 lg:min-h-[600px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-2 font-heading text-sm font-extrabold">
                    <Library className="h-4 w-4 text-brand" />
                    Available Syllabuses
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Switch tabs between your School/Parent curricula, Akeko library, and Saved paths.
                  </p>
                </div>
                {studentSubjectSet.length > 0 && availableTab !== "saved" && (
                  <button
                    type="button"
                    onClick={() => setShowAllOfficialSubjects((v) => !v)}
                    className="rounded-lg border bg-background px-2.5 py-1 text-xs font-bold text-muted-foreground hover:border-brand hover:text-foreground"
                  >
                    {showAllOfficialSubjects ? "My Subjects Only" : "Show All Subjects"}
                  </button>
                )}
              </div>

              {/* 3 Source Tabs with Live Counts */}
              <div className="mt-4 flex flex-wrap gap-1 rounded-xl border bg-background p-1 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setAvailableTab("school")}
                  className={`flex-1 rounded-lg px-2.5 py-2 text-center transition ${
                    availableTab === "school"
                      ? "bg-brand text-white shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  School ({institutionAndParentRows.length})
                </button>
                <button
                  type="button"
                  onClick={() => setAvailableTab("akeko")}
                  className={`flex-1 rounded-lg px-2.5 py-2 text-center transition ${
                    availableTab === "akeko"
                      ? "bg-brand text-white shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Akeko Syllabuses ({officialTemplates.length})
                </button>
                <button
                  type="button"
                  onClick={() => setAvailableTab("saved")}
                  className={`flex-1 rounded-lg px-2.5 py-2 text-center transition ${
                    availableTab === "saved"
                      ? "bg-brand text-white shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  My Saved Syllabuses ({mySavedSyllabuses.length})
                </button>
              </div>

              {/* Tab Subtitle / Provenance Hint */}
              <div className="mt-3 mb-2 flex items-center justify-between text-xs">
                <span className="font-extrabold text-brand">
                  {availableTab === "school"
                    ? "School / Institution & Parent Syllabuses"
                    : availableTab === "akeko"
                      ? "Akeko Official Curricula"
                      : "Your Saved & AI-Generated Syllabuses"}
                </span>
                <span className="text-xs text-muted-foreground">
                  {availableTab === "school"
                    ? "Invited students only"
                    : availableTab === "akeko"
                      ? "NERDC · WAEC · JAMB · NUC"
                      : "Generated, Uploaded & Saved"}
                </span>
              </div>

              {/* Single Active Tab Scrollable Table Container */}
              {loading ? (
                <div className="mt-2 flex-1 animate-pulse rounded-xl bg-muted/60" />
              ) : (
                <div className="max-h-[430px] min-h-[300px] flex-1 overflow-x-auto overflow-y-auto rounded-xl border bg-background">
                  {availableTab === "school" ? (
                    <table className="w-full min-w-[460px] text-left text-xs">
                      <thead className="sticky top-0 z-10 border-b bg-card text-xs font-extrabold text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2.5">Subject</th>
                          <th className="px-3 py-2.5">Level / Term</th>
                          <th className="px-3 py-2.5">Topics</th>
                          <th className="px-3 py-2.5 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {institutionAndParentRows.length === 0 ? (
                          <tr>
                            <td
                              colSpan={4}
                              className="px-4 py-14 text-center text-xs text-muted-foreground"
                            >
                              {profile?.institutionId
                                ? "Your school or parent hasn't assigned any syllabuses yet. Once they push a term scheme, it will appear here."
                                : "Join a school class or link a parent account to receive school or parent syllabuses here."}
                            </td>
                          </tr>
                        ) : (
                          institutionAndParentRows.map((row) => (
                            <tr key={row.key} className="hover:bg-muted/40">
                              <td className="px-3 py-2.5">
                                <div className="font-bold">{row.subject}</div>
                                <span className="text-xs font-semibold text-indigo-500">
                                  {row.sourceLabel}
                                </span>
                              </td>
                              <td className="px-3 py-2.5 text-muted-foreground">
                                {row.levelTerm}
                              </td>
                              <td className="px-3 py-2.5 font-semibold">{row.topicsCount}</td>
                              <td className="px-3 py-2.5 text-right">
                                {row.existingSyllabus ? (
                                  <button
                                    type="button"
                                    onClick={() => openSyllabusInFocus(row.existingSyllabus!)}
                                    className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-xs font-bold text-emerald-600 hover:bg-emerald-600 hover:text-white dark:text-emerald-400"
                                  >
                                    Resume
                                  </button>
                                ) : row.template ? (
                                  <button
                                    type="button"
                                    disabled={adoptingTemplateId === row.template.id}
                                    onClick={() => void handleAdoptTemplate(row.template!)}
                                    className="rounded-lg bg-brand/15 px-2.5 py-1 text-xs font-bold text-brand hover:bg-brand hover:text-white disabled:opacity-50"
                                  >
                                    {adoptingTemplateId === row.template.id ? "..." : "Start"}
                                  </button>
                                ) : null}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  ) : availableTab === "akeko" ? (
                    <table className="w-full min-w-[460px] text-left text-xs">
                      <thead className="sticky top-0 z-10 border-b bg-card text-xs font-extrabold text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2.5">Subject</th>
                          <th className="px-3 py-2.5">Level / Term</th>
                          <th className="px-3 py-2.5">Topics</th>
                          <th className="px-3 py-2.5 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {officialTemplates.length === 0 ? (
                          <tr>
                            <td
                              colSpan={4}
                              className="px-4 py-14 text-center text-xs text-muted-foreground"
                            >
                              No Akeko Syllabuses published for your subjects yet — use{" "}
                              <strong>Generate Your Custom Syllabus</strong> on the right to create
                              one immediately.
                            </td>
                          </tr>
                        ) : (
                          officialTemplates.map((tmpl) => {
                            const existing = syllabuses.find((s) => s.templateId === tmpl.id);
                            return (
                              <tr key={tmpl.id} className="hover:bg-muted/40">
                                <td className="px-3 py-2.5">
                                  <div className="font-bold">{tmpl.subject}</div>
                                  <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                                    Akeko Official
                                  </span>
                                </td>
                                <td className="px-3 py-2.5 text-muted-foreground">
                                  {tmpl.level} · {tmpl.term || tmpl.examType}
                                </td>
                                <td className="px-3 py-2.5 font-semibold">{tmpl.totalTopics}</td>
                                <td className="px-3 py-2.5 text-right">
                                  {existing ? (
                                    <button
                                      type="button"
                                      onClick={() => openSyllabusInFocus(existing)}
                                      className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-xs font-bold text-emerald-600 hover:bg-emerald-600 hover:text-white dark:text-emerald-400"
                                    >
                                      Resume
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={adoptingTemplateId === tmpl.id}
                                      onClick={() => void handleAdoptTemplate(tmpl)}
                                      className="rounded-lg bg-brand/15 px-2.5 py-1 text-xs font-bold text-brand hover:bg-brand hover:text-white disabled:opacity-50"
                                    >
                                      {adoptingTemplateId === tmpl.id ? "..." : "Start"}
                                    </button>
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  ) : (
                    <table className="w-full min-w-[480px] text-left text-xs">
                      <thead className="sticky top-0 z-10 border-b bg-card text-xs font-extrabold text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2.5">Subject / Title</th>
                          <th className="px-3 py-2.5">Level / Track</th>
                          <th className="px-3 py-2.5">Progress</th>
                          <th className="px-3 py-2.5 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {mySavedSyllabuses.length === 0 ? (
                          <tr>
                            <td
                              colSpan={4}
                              className="px-4 py-14 text-center text-xs text-muted-foreground"
                            >
                              You haven&apos;t saved or generated any custom syllabuses yet. Use{" "}
                              <strong>Generate with AI</strong> or{" "}
                              <strong>Upload / Type Syllabus</strong> on the right!
                            </td>
                          </tr>
                        ) : (
                          mySavedSyllabuses.map((syl) => {
                            const badge = provenanceBadge(syl.sourceType);
                            return (
                              <tr key={syl.id} className="hover:bg-muted/40">
                                <td className="px-3 py-2.5">
                                  <div className="font-bold">
                                    {syl.courseCode ? `${syl.courseCode} · ` : ""}
                                    {syl.subject}
                                  </div>
                                  <span className="text-xs font-semibold text-brand">
                                    {badge.label}
                                  </span>
                                </td>
                                <td className="px-3 py-2.5 text-muted-foreground">
                                  {syl.level} · {syl.term || syl.examType}
                                </td>
                                <td className="px-3 py-2.5 font-semibold text-emerald-500">
                                  {syl.masteredTopics}/{syl.totalTopics} ({syl.overallMasteryPercent}%)
                                </td>
                                <td className="px-3 py-2.5 text-right">
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => openSyllabusInFocus(syl)}
                                      className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-xs font-bold text-emerald-600 hover:bg-emerald-600 hover:text-white dark:text-emerald-400"
                                    >
                                      Resume
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleDeleteSyllabus(syl)}
                                      className="rounded-md p-1 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-500"
                                      title="Delete saved syllabus"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
            </div>

            {/* RIGHT COLUMN (50% width, equal height): "Generate Your Custom Syllabus" Card with Same-Row Buttons */}
            <div className="flex h-full flex-col justify-between rounded-2xl border border-brand/35 bg-card p-5 shadow-sm sm:p-6 lg:min-h-[600px]">
              <div className="space-y-4">
                <div className="flex items-center gap-3.5">
                  <img
                    src="/images/landing/tool-01-ai-tutor.webp"
                    alt="Akeko AI Curriculum Architect"
                    className="h-16 w-16 rounded-2xl border-2 border-brand/30 bg-brand-light/50 object-contain p-1 shadow"
                  />
                  <div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-brand/15 px-2.5 py-0.5 text-xs font-extrabold text-brand">
                      Akeko AI Curriculum Builder
                    </span>
                    <h3 className="mt-1 font-heading text-lg font-extrabold">
                      Generate Your Custom Syllabus
                    </h3>
                  </div>
                </div>

                <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  Need a tailored roadmap for a specific term, exam, or university course?{" "}
                  <strong>Akeko AI</strong> creates a customized curriculum adapted to your exact
                  academic stage — turning topics into gradual learning steps, worked examples, and
                  mastery quizzes.
                </p>

                <div className="space-y-3 rounded-xl border bg-background/80 p-4 text-xs">
                  <div className="flex items-start gap-2.5">
                    <Target className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
                    <div>
                      <p className="font-bold">Generate with AI</p>
                      <p className="mt-0.5 text-muted-foreground">
                        Pick your subject, class/exam, or course and get a complete NERDC, WAEC,
                        JAMB, or university learning path immediately.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5 border-t pt-3">
                    <FileUp className="mt-0.5 h-4 w-4 shrink-0 text-cyan-500" />
                    <div>
                      <p className="font-bold">Upload / Type Syllabus</p>
                      <p className="mt-0.5 text-muted-foreground">
                        Submit your school&apos;s scheme of work or course outline — Akeko AI expands
                        every submitted topic into gradual, step-by-step lessons so learning stays
                        clear and easy.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Same-Row Action Buttons */}
              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => {
                    setBuilderError(null);
                    setBuilderSchemeText("");
                    setBuilderMode("ai");
                    setBuilderTab("build");
                    setBuilderOpen(true);
                  }}
                  className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-extrabold text-white shadow-sm transition hover:opacity-95"
                >
                  <Target className="h-4 w-4" /> Generate with AI
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setBuilderError(null);
                    setBuilderMode("upload");
                    setBuilderTab("build");
                    setBuilderOpen(true);
                  }}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border bg-background px-4 py-3 text-xs font-extrabold hover:border-brand"
                >
                  <FileUp className="h-4 w-4 text-brand" /> Upload / Type Syllabus
                </button>
              </div>
            </div>
          </div>

          {/* 3. SECONDARY SECTION: QUICK SUBJECT PATHS (3 CARDS VISIBLE + HORIZONTAL SCROLL) */}
          {unstartedSubjects.length > 0 && (
            <div className="rounded-2xl border bg-card p-5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-heading text-sm font-extrabold">
                    {isHigherEd ? "Quick Course Paths" : "Quick Subject Paths"}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    1-click starter roadmaps from your registered subjects — scroll horizontally to
                    see more.
                  </p>
                </div>
                <span className="text-xs font-semibold text-muted-foreground">
                  {unstartedSubjects.length} subjects · Scroll →
                </span>
              </div>

              <div className="flex gap-3 overflow-x-auto pb-2 snap-x">
                {unstartedSubjects.map((subjectName) => {
                  const isBuilding = startingSubject === subjectName;
                  return (
                    <div
                      key={subjectName}
                      className="flex w-[260px] shrink-0 snap-start flex-col justify-between rounded-xl border bg-background p-4 transition hover:border-brand sm:w-[calc(33.333%-8px)] sm:min-w-[240px]"
                    >
                      <div>
                        <span className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-xs font-bold text-muted-foreground">
                          <Target className="h-2.5 w-2.5 text-brand" /> Quick Start
                        </span>
                        <h4 className="mt-2 font-heading text-sm font-extrabold">{subjectName}</h4>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {isHigherEd
                            ? `${profile?.currentLevel || "University"} · Guided Course Path`
                            : `${profile?.currentClass || "High School"} · NERDC / WAEC / JAMB`}
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={Boolean(startingSubject)}
                        onClick={() => handleQuickStartSubject(subjectName)}
                        className="mt-3.5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-brand/10 py-2 text-xs font-bold text-brand hover:bg-brand hover:text-white disabled:opacity-50"
                      >
                        {isBuilding ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Building...
                          </>
                        ) : (
                          <>
                            Start Path <ArrowRight className="h-3.5 w-3.5" />
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* ==================== VIEW 2: DISTRACTION-FREE LESSON CANVAS ==================== */
        <div className="space-y-3">
          {/* Single Slim Lesson Context Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border bg-card px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveSyllabusId(null)}
                className="inline-flex items-center gap-1 rounded-xl border bg-background px-2.5 py-1.5 text-xs font-bold hover:border-brand"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> All Subjects
              </button>
              <button
                type="button"
                onClick={() => setRoadmapOpen((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold ${
                  roadmapOpen
                    ? "border-brand/40 bg-brand/10 text-brand"
                    : "bg-background text-muted-foreground hover:text-foreground"
                }`}
                title="Toggle Roadmap Sidebar"
              >
                <PanelLeft className="h-3.5 w-3.5" /> Roadmap
              </button>
              <div className="flex min-w-0 items-center gap-2">
                <span className="max-w-[160px] truncate text-sm font-extrabold sm:max-w-none">
                  {activeSyllabus.courseCode ? `${activeSyllabus.courseCode} · ` : ""}
                  {activeSyllabus.subject}
                </span>
                <span className="shrink-0 rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  {activeSyllabus.overallMasteryPercent}% mastered
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setDnaModalOpen(true)}
                className="inline-flex items-center gap-1 rounded-xl border bg-background px-2.5 py-1.5 text-xs font-bold hover:border-brand"
                title="Customize how Akeko AI teaches you"
              >
                <Compass className="h-3.5 w-3.5 text-brand" />
                {activeStyleMeta ? activeStyleMeta.shortLabel : "Set Learning Style"}
              </button>
              {canEditPersonalSyllabus(activeSyllabus) && (
                <button
                  type="button"
                  onClick={() => handleOpenEditPersonalSyllabus(activeSyllabus)}
                  className="inline-flex items-center gap-1 rounded-xl border bg-background px-2.5 py-1.5 text-xs font-bold hover:border-brand"
                >
                  <Edit3 className="h-3.5 w-3.5 text-brand" /> Edit Syllabus
                </button>
              )}
              {visualPricing.enabled && (
                <DiagramModeHeaderPill
                  mode={diagramMode}
                  creditCost={visualPricing.creditCost}
                  onChangeMode={setDiagramMode}
                />
              )}
              {activeTopic && currentChat.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    exportTutorSessionToPdf({
                      title: activeTopic.title,
                      subject: activeSyllabus.subject,
                      moduleTitle: activeModule?.title,
                      level: activeSyllabus.level,
                      subtitle: activeSyllabus.term || activeSyllabus.examType,
                      subtopics: activeTopic.subtopics,
                      objectives: activeTopic.objectives,
                      learningSteps: activeLearningSteps,
                      examFocusNotes: activeTopic.examFocusNotes,
                      messages: currentChat.map((t) => {
                        const visList = getTurnVisualList(t);
                        const diagrams = visList.map((v, idx) => {
                          const saved = resolveTurnSavedImage(t, v, idx);
                          return {
                            imageUrl: saved?.imageUrl || v.cachedImageUrl || null,
                            visualTitle: saved?.title || v.title,
                            visualAttribution: saved?.attribution || v.attribution || null,
                            visualPlacement: v.visualPlacement || t.visualPlacement || null,
                            suggestedVisualTitle: v.title,
                          };
                        });
                        return {
                          sender: t.sender,
                          content: t.content,
                          imageUrl: t.imageUrl || t.suggestedVisual?.cachedImageUrl || null,
                          visualTitle: t.visualTitle || t.suggestedVisual?.title || null,
                          visualAttribution: t.visualAttribution || null,
                          visualPlacement: t.visualPlacement || null,
                          suggestedVisualTitle: t.suggestedVisual?.title || null,
                          ...(diagrams.length > 0 ? { diagrams } : {}),
                        };
                      }),
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-xl border bg-background px-2.5 py-1.5 text-xs font-bold hover:border-brand"
                  title="Export this tutor lesson to PDF"
                >
                  <Download className="h-3.5 w-3.5 text-brand" /> Export PDF
                </button>
              )}
              <button
                type="button"
                disabled={syncingPlanner}
                onClick={() => void handleSyncActiveToPlanner()}
                className="inline-flex items-center gap-1 rounded-xl border bg-background px-2.5 py-1.5 text-xs font-bold hover:border-brand disabled:opacity-50"
              >
                {syncingPlanner ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-brand" />
                ) : (
                  <CalendarPlus className="h-3.5 w-3.5 text-emerald-500" />
                )}
                Sync to Planner
              </button>
              {flashcards.length > 0 && (
                <button
                  type="button"
                  onClick={() => setFlashcardsOpen(true)}
                  className="inline-flex items-center gap-1 rounded-xl border bg-background px-2.5 py-1.5 text-xs font-bold hover:border-brand"
                >
                  <Layers className="h-3.5 w-3.5 text-brand" />
                  {dueFlashcardsCount > 0 ? `${dueFlashcardsCount} Due` : "Flashcards"}
                </button>
              )}
              {activeSyllabus.sourceType !== "school_term" &&
                activeSyllabus.sourceType !== "parent_plan" &&
                activeSyllabus.sourceType !== "sponsor_plan" && (
                  <button
                    type="button"
                    onClick={() => handleDeleteSyllabus(activeSyllabus)}
                    className="rounded-xl p-1.5 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-500"
                    title="Delete custom syllabus"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
            </div>
          </div>

          {plannerSyncNotice && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <span>{plannerSyncNotice}</span>
              <div className="flex items-center gap-3">
                <Link href="/learning" className="underline hover:opacity-80">
                  Open Study Planner →
                </Link>
                <button
                  type="button"
                  onClick={() => setPlannerSyncNotice(null)}
                  className="rounded p-0.5 hover:bg-emerald-500/20"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          <div className="grid gap-3 lg:grid-cols-12">
            {/* Collapsible Roadmap Rail (Compact 3-col so Tutor gets 9-col width) */}
            {roadmapOpen && (
              <div className="flex max-h-[55dvh] min-w-0 flex-col rounded-2xl border bg-card p-3 lg:col-span-3 lg:max-h-none lg:h-[calc(100vh-175px)] lg:min-h-[660px]">
                <div className="mb-3">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-muted-foreground">
                      {activeSyllabus.masteredTopics}/{activeSyllabus.totalTopics} topics mastered
                    </span>
                    <span className="text-emerald-600 dark:text-emerald-400">
                      {activeSyllabus.overallMasteryPercent}%
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-brand transition-all"
                      style={{ width: `${activeSyllabus.overallMasteryPercent}%` }}
                    />
                  </div>
                  <div className="mt-2.5 grid grid-cols-2 gap-1 rounded-lg bg-muted p-0.5 text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setRoadmapViewMode("list")}
                      className={`rounded-md py-1 transition ${
                        roadmapViewMode === "list"
                          ? "bg-background text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      List View
                    </button>
                    <button
                      type="button"
                      onClick={() => setRoadmapViewMode("quest")}
                      className={`inline-flex items-center justify-center gap-1 rounded-md py-1 transition ${
                        roadmapViewMode === "quest"
                          ? "bg-background text-brand shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <MapIcon className="h-3 w-3" /> Quest Path
                    </button>
                  </div>
                </div>

                <div className="flex-1 space-y-2 overflow-y-auto pr-1">
                  {activeSyllabus.modules.map((mod, mIdx) => {
                    const isOpen = expandedModules[mod.id] ?? false;
                    const modMastered = mod.topics.filter(
                      (t) => t.status === "mastered" || t.completed
                    ).length;
                    return (
                      <div key={`${mod.id}_${mIdx}`} className="rounded-xl border bg-background">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedModules((prev) => ({ ...prev, [mod.id]: !isOpen }))
                          }
                          className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left"
                        >
                          <div className="flex min-w-0 items-center gap-1.5">
                            {isOpen ? (
                              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                            )}
                            <span className="truncate text-xs font-bold">{mod.title}</span>
                          </div>
                          <span className="shrink-0 text-xs font-bold text-muted-foreground">
                            {modMastered}/{mod.topics.length}
                          </span>
                        </button>

                        {isOpen && (
                          <div
                            className={
                              roadmapViewMode === "quest"
                                ? "relative space-y-2 border-t px-3 py-2.5 before:absolute before:bottom-4 before:left-[22px] before:top-4 before:w-0.5 before:bg-border"
                                : "space-y-1 border-t px-2 py-1.5"
                            }
                          >
                            {mod.topics.map((top, tIdx) => {
                              const isSelected =
                                activeModule?.id === mod.id && activeTopic?.id === top.id;
                              const isLocked =
                                Boolean(activeSyllabus.strictSequential) && top.status === "locked";
                              const isMastered = top.status === "mastered" || top.completed;
                              const needsReview = top.status === "needs_review";
                              const isModuleBoss = tIdx === mod.topics.length - 1;
                              const score = typeof top.masteryScore === "number" ? top.masteryScore : 0;
                              const stars =
                                score >= 95 ? 3 : score >= 85 ? 2 : score >= 70 || isMastered ? 1 : 0;

                              return (
                                <button
                                  key={`${top.id}_${tIdx}`}
                                  type="button"
                                  disabled={isLocked}
                                  onClick={() => handleSelectTopic(mod, top)}
                                  className={`relative flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition ${
                                    isSelected
                                      ? "bg-brand/15 ring-1 ring-brand/40"
                                      : isLocked
                                        ? "cursor-not-allowed opacity-50"
                                        : "hover:bg-muted/60"
                                  }`}
                                >
                                  <div
                                    className={`mt-0.5 shrink-0 ${
                                      roadmapViewMode === "quest"
                                        ? "z-10 flex h-5 w-5 items-center justify-center rounded-full border bg-background"
                                        : ""
                                    }`}
                                  >
                                    {isMastered ? (
                                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                                    ) : isLocked ? (
                                      <Lock className="h-3.5 w-3.5 text-muted-foreground" />
                                    ) : needsReview ? (
                                      <AlertTriangle className="h-3.5 w-3.5 text-brand" />
                                    ) : isSelected ? (
                                      <PlayCircle className="h-3.5 w-3.5 text-brand" />
                                    ) : (
                                      <Circle className="h-3.5 w-3.5 text-muted-foreground" />
                                    )}
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center justify-between gap-1.5">
                                      <p className="text-xs font-semibold leading-snug">
                                        {top.title}
                                      </p>
                                      {roadmapViewMode === "quest" && stars > 0 && (
                                        <span className="inline-flex shrink-0 items-center gap-0.5">
                                          {[1, 2, 3].map((n) => (
                                            <Star
                                              key={n}
                                              className={`h-2.5 w-2.5 ${
                                                n <= stars
                                                  ? "fill-amber-400 text-amber-400"
                                                  : "text-muted-foreground/30"
                                              }`}
                                            />
                                          ))}
                                        </span>
                                      )}
                                    </div>
                                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                                      {roadmapViewMode === "quest" && isModuleBoss && (
                                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-400">
                                          Unit Boss Checkpoint
                                        </span>
                                      )}
                                      {top.weekNumber ? <span>Wk {top.weekNumber}</span> : null}
                                      {top.subtopics && top.subtopics.length > 0 ? (
                                        <span>· {top.subtopics.length} concepts</span>
                                      ) : null}
                                      {top.learningSteps &&
                                      top.learningSteps.length > 0 &&
                                      !isMastered &&
                                      (top.completedStepIndices?.length || 0) > 0 ? (
                                        <span className="font-semibold text-brand">
                                          · {top.completedStepIndices?.length}/{top.learningSteps.length} steps
                                        </span>
                                      ) : null}
                                      {top.isHighYield ? (
                                        <span className="inline-flex items-center gap-0.5 font-bold text-brand">
                                          <Flame className="h-2.5 w-2.5" /> High-Yield
                                        </span>
                                      ) : null}
                                      {typeof top.masteryScore === "number" ? (
                                        <span className="font-bold text-emerald-600 dark:text-emerald-400">
                                          {top.masteryScore}%
                                        </span>
                                      ) : null}
                                    </div>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Expansive Focus Lesson Canvas */}
            <div
              className={`flex h-[calc(100dvh-230px)] min-h-[420px] min-w-0 flex-col rounded-2xl border bg-card lg:h-[calc(100vh-175px)] lg:min-h-[660px] ${
                roadmapOpen ? "lg:col-span-9" : "lg:col-span-12"
              }`}
            >
              {activeTopic && activeModule ? (
                <>
                  {/* Slim Single-Row Topic Header + Compact Inline Stepper */}
                  <div className="border-b px-4 py-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[11px] font-semibold text-muted-foreground">
                          {activeModule.title}
                          {topicSequenceMeta.total > 0
                            ? ` · Topic ${topicSequenceMeta.index}/${topicSequenceMeta.total}`
                            : ""}
                          {activeTopic.weekNumber ? ` · Week ${activeTopic.weekNumber}` : ""}
                        </p>
                        <h3 className="truncate font-heading text-base font-extrabold">
                          {activeTopic.title}
                        </h3>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {activeLearningSteps.length > 0 && (
                          <div className="inline-flex items-center gap-1 rounded-xl border bg-background px-1.5 py-1">
                            <span className="px-1 text-[11px] font-semibold text-muted-foreground">
                              Steps
                            </span>
                            {activeLearningSteps.map((step, sIdx) => {
                              const done = completedStepIndices.includes(sIdx);
                              const isNext = nextPendingStepIndex === sIdx;
                              return (
                                <button
                                  key={sIdx}
                                  type="button"
                                  disabled={tutorBusy}
                                  title={`Step ${sIdx + 1}: ${step.replace(/^Step\s*\d+\s*:\s*/i, "")}`}
                                  onClick={() =>
                                    invokeTutorAction("teach_step", { stepIndex: sIdx })
                                  }
                                  className={`inline-flex h-8 min-w-8 items-center justify-center gap-0.5 rounded-md px-2 text-xs font-bold transition disabled:opacity-50 sm:h-7 sm:min-w-7 ${
                                    done
                                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                      : isNext
                                        ? "bg-brand text-white"
                                        : "bg-muted text-muted-foreground hover:bg-brand/15 hover:text-brand"
                                  }`}
                                >
                                  {done ? (
                                    <CheckCircle2 className="h-3 w-3 shrink-0" />
                                  ) : (
                                    <span>{sIdx + 1}</span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => setObjectivesOpen((v) => !v)}
                          className="inline-flex items-center gap-1 rounded-xl border bg-background px-2.5 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
                        >
                          Requirements ({(activeTopic.subtopics?.length || 0) + activeTopic.objectives.length})
                          <ChevronDown
                            className={`h-3.5 w-3.5 transition ${objectivesOpen ? "rotate-180" : ""}`}
                          />
                        </button>
                      </div>
                    </div>

                    {objectivesOpen && (
                      <div className="mt-3 space-y-2.5 rounded-xl border bg-background px-3.5 py-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          {activeTopic.isHighYield && activeTopic.highYieldNote && (
                            <p className="inline-flex items-center gap-1 rounded-md bg-brand-light px-2 py-0.5 text-xs font-bold text-brand">
                              <Flame className="h-3 w-3" /> {activeTopic.highYieldNote}
                            </p>
                          )}
                          {activeTopic.examFocusNotes && (
                            <p className="text-xs italic text-muted-foreground">
                              Exam Focus: {activeTopic.examFocusNotes}
                            </p>
                          )}
                        </div>
                        {activeTopic.subtopics && activeTopic.subtopics.length > 0 && (
                          <div>
                            <p className="mb-1.5 text-xs font-extrabold text-brand">
                              Key Concepts to Master ({completedSubtopics.length}/{activeTopic.subtopics.length} explored)
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {activeTopic.subtopics.map((sub, subIdx) => {
                                const explored = completedSubtopics.includes(sub);
                                return (
                                  <button
                                    key={subIdx}
                                    type="button"
                                    disabled={tutorBusy}
                                    onClick={() =>
                                      invokeTutorAction("teach_subtopic", { focusedSubtopic: sub })
                                    }
                                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold transition disabled:opacity-50 ${
                                      explored
                                        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                        : "border-brand/25 bg-brand/5 text-brand hover:bg-brand/15"
                                    }`}
                                  >
                                    {explored && <CheckCircle2 className="h-3 w-3 shrink-0" />}
                                    {sub}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                        <ul className="space-y-1 text-xs text-muted-foreground">
                          {activeTopic.objectives.map((obj, idx) => (
                            <li key={idx} className="flex items-start gap-2">
                              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
                              <span>{obj}</span>
                            </li>
                          ))}
                        </ul>
                        {activeLearningSteps.length > 0 && (
                          <div className="border-t pt-2">
                            <p className="mb-1 text-xs font-extrabold text-brand">
                              Study Action Plan
                            </p>
                            <ol className="space-y-1 text-xs text-muted-foreground">
                              {activeLearningSteps.map((step, sIdx) => {
                                const done = completedStepIndices.includes(sIdx);
                                return (
                                  <li key={sIdx} className="flex items-center justify-between gap-2">
                                    <button
                                      type="button"
                                      disabled={tutorBusy}
                                      onClick={() =>
                                        invokeTutorAction("teach_step", { stepIndex: sIdx })
                                      }
                                      className="flex items-start gap-2 text-left hover:text-foreground disabled:opacity-50"
                                    >
                                      <span
                                        className={`font-extrabold ${
                                          done ? "text-emerald-600 dark:text-emerald-400" : "text-brand"
                                        }`}
                                      >
                                        {done ? (
                                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5" />
                                        ) : (
                                          `${sIdx + 1}.`
                                        )}
                                      </span>
                                      <span className={done ? "line-through opacity-75" : ""}>
                                        {step}
                                      </span>
                                    </button>
                                  </li>
                                );
                              })}
                            </ol>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Lesson Stream */}
                  <div className="flex-1 space-y-3.5 overflow-y-auto px-3.5 py-4 sm:px-5">
                    {loadingChatKey === topicChatKey ? (
                      <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                        <Loader2 className="mr-2 h-4 w-4 animate-spin text-brand" /> Loading your
                        saved lesson...
                      </div>
                    ) : currentChat.length === 0 ? (
                      <div className="flex h-full flex-col items-center justify-center py-6 text-center">
                        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand/10 text-brand">
                          <GraduationCap className="h-6 w-6" />
                        </div>
                        <h4 className="font-heading text-base font-extrabold">
                          {activeTopic.title}
                        </h4>
                        {activeTopic.subtopics && activeTopic.subtopics.length > 0 && (
                          <div className="mt-2.5 flex max-w-lg flex-wrap justify-center gap-1.5">
                            {activeTopic.subtopics.map((sub, idx) => (
                              <button
                                key={idx}
                                type="button"
                                disabled={tutorBusy}
                                onClick={() =>
                                  invokeTutorAction("teach_subtopic", { focusedSubtopic: sub })
                                }
                                className="rounded-md border border-brand/25 bg-brand/5 px-2 py-0.5 text-[11px] font-semibold text-brand hover:bg-brand/15 disabled:opacity-50"
                              >
                                {sub}
                              </button>
                            ))}
                          </div>
                        )}
                        <div className="mt-4 flex flex-wrap justify-center gap-2">
                          {activeLearningSteps.length > 0 ? (
                            <button
                              type="button"
                              disabled={tutorBusy}
                              onClick={() =>
                                invokeTutorAction("teach_step", {
                                  stepIndex: nextPendingStepIndex ?? 0,
                                })
                              }
                              className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold text-white shadow-sm"
                            >
                              <BookOpen className="h-4 w-4" />
                              Start Step {(nextPendingStepIndex ?? 0) + 1} of {activeLearningSteps.length}
                            </button>
                          ) : null}
                          <button
                            type="button"
                            disabled={tutorBusy}
                            onClick={() => invokeTutorAction("teach")}
                            className={
                              activeLearningSteps.length > 0
                                ? "inline-flex items-center gap-2 rounded-xl border bg-background px-4 py-2.5 text-xs font-bold text-foreground hover:border-brand"
                                : "bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold text-white shadow-sm"
                            }
                          >
                            <Zap className="h-4 w-4" /> Full Topic Lesson
                          </button>
                        </div>
                        <div className="mt-3 flex flex-wrap justify-center gap-2">
                          <button
                            type="button"
                            disabled={tutorBusy}
                            onClick={() => invokeTutorAction("prerequisite_rescue")}
                            className="rounded-lg border bg-background px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:border-brand hover:text-foreground"
                          >
                            Refresh prerequisite basics
                          </button>
                          <button
                            type="button"
                            onClick={handleOpenQuiz}
                            className="rounded-lg border bg-background px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:border-emerald-500 hover:text-foreground"
                          >
                            Skip to 5-Q Mastery Quiz
                          </button>
                        </div>
                      </div>
                    ) : (
                      currentChat.map((turn) => (
                        <div
                          key={turn.id}
                          className={`flex min-w-0 ${turn.sender === "user" ? "justify-end" : "justify-start"}`}
                        >
                          <div
                            className={`min-w-0 overflow-hidden rounded-2xl px-3.5 py-3 text-sm sm:px-4 ${
                              turn.sender === "user"
                                ? "max-w-[85%] bg-brand text-white"
                                : "w-full border bg-background text-foreground"
                            }`}
                          >
                            {turn.sender === "assistant" ? (
                              (() => {
                                const visList = getTurnVisualList(turn);
                                if (visList.length === 0 && !turn.imageUrl) {
                                  return <MathMarkdown content={turn.content} />;
                                }
                                if (visList.length === 0 && turn.imageUrl) {
                                  return (
                                    <div className="space-y-3">
                                      <MathMarkdown content={turn.content} />
                                      <InlineDiagramSlot
                                        title={turn.visualTitle || "Visual Diagram"}
                                        imageUrl={turn.imageUrl}
                                        attribution={turn.visualAttribution}
                                        fromCache={turn.visualFromCache}
                                        defaultExpanded
                                        onViewOrGenerate={() => {}}
                                        onZoom={(url, title) => setZoomedDiagram({ url, title })}
                                      />
                                    </div>
                                  );
                                }
                                const interleaved = interleaveMarkdownWithVisuals(
                                  turn.content,
                                  visList
                                );
                                return (
                                  <div className="space-y-3">
                                    {interleaved.map((chunk, cIdx) => {
                                      if (chunk.kind === "markdown") {
                                        return (
                                          <MathMarkdown
                                            key={`md_${cIdx}`}
                                            content={chunk.text}
                                          />
                                        );
                                      }
                                      const vis = chunk.visual;
                                      const saved = resolveTurnSavedImage(
                                        turn,
                                        vis,
                                        chunk.visualIndex
                                      );
                                      const genKey = `${turn.id}:${vis.conceptKey}`;
                                      return (
                                        <InlineDiagramSlot
                                          key={genKey}
                                          title={saved?.title || vis.title || "Visual Diagram"}
                                          imageUrl={saved?.imageUrl || null}
                                          suggestedVisual={vis}
                                          attribution={
                                            saved?.attribution || vis.attribution || null
                                          }
                                          fromCache={saved?.fromCache}
                                          isGenerating={Boolean(generatingVisualKeys[genKey])}
                                          error={visualErrors[genKey] || null}
                                          isUnlimitedUser={Boolean(profile?.is_unlimited)}
                                          userCredits={totalSpendableCredits}
                                          defaultExpanded={Boolean(
                                            saved?.imageUrl || generatingVisualKeys[genKey]
                                          )}
                                          onViewOrGenerate={() =>
                                            void handleGenerateTurnVisual(turn, vis)
                                          }
                                          onZoom={(url, title) => setZoomedDiagram({ url, title })}
                                        />
                                      );
                                    })}
                                  </div>
                                );
                              })()
                            ) : (
                              <p className="whitespace-pre-wrap text-xs font-medium leading-relaxed">
                                {turn.content}
                              </p>
                            )}

                            {/* Interactive Inline Mastery Check (Active Recall) */}
                            {turn.sender === "assistant" && turn.masteryCheck && (() => {
                              const mc = turn.masteryCheck;
                              const picked = inlineCheckAnswers[turn.id];
                              const hasAnswered = picked !== undefined;
                              const isRight = picked === mc.correctIndex;
                              return (
                                <div className="mt-3.5 rounded-xl border border-border bg-card p-3.5">
                                  <div className="mb-2 flex items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-brand dark:text-[#58b4ff]">
                                      <Target className="h-3.5 w-3.5" />
                                      Check Your Understanding
                                    </span>
                                    {mc.conceptTag && (
                                      <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                                        {mc.conceptTag}
                                      </span>
                                    )}
                                  </div>
                                  <div className="mb-2.5 text-xs font-semibold text-foreground">
                                    <MathMarkdown content={mc.question} className="[&_p]:my-0 text-xs" />
                                  </div>
                                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                                    {mc.options.map((opt, optIdx) => {
                                      const letter = String.fromCharCode(65 + optIdx);
                                      const selected = picked === optIdx;
                                      const correctOpt = optIdx === mc.correctIndex;
                                      let optStyle =
                                        "border-border bg-background text-foreground hover:border-brand";
                                      if (hasAnswered) {
                                        if (correctOpt) {
                                          optStyle =
                                            "border-emerald-500/60 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200";
                                        } else if (selected && !correctOpt) {
                                          optStyle =
                                            "border-red-500/60 bg-red-500/10 text-red-800 dark:text-red-200";
                                        } else {
                                          optStyle =
                                            "border-border/60 bg-background/50 text-muted-foreground opacity-70";
                                        }
                                      }
                                      return (
                                        <button
                                          key={optIdx}
                                          type="button"
                                          disabled={hasAnswered}
                                          onClick={() => {
                                            setInlineCheckAnswers((prev) => ({
                                              ...prev,
                                              [turn.id]: optIdx,
                                            }));
                                            if (firebaseUser && activeSyllabus && activeTopic) {
                                              void recordInlineMasteryCheckResult(firebaseUser.uid, {
                                                subject: activeSyllabus.subject,
                                                topic: activeTopic.title,
                                                conceptTag: mc.conceptTag,
                                                correct: optIdx === mc.correctIndex,
                                              });
                                            }
                                          }}
                                          className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors ${optStyle}`}
                                        >
                                          <span className="font-mono font-bold">{letter}.</span>
                                          <span className="flex-1">{opt}</span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                  {hasAnswered && (
                                    <div
                                      className={`mt-2.5 rounded-lg px-3 py-2 text-xs ${
                                        isRight
                                          ? "bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
                                          : "bg-amber-500/10 text-amber-800 dark:text-amber-200"
                                      }`}
                                    >
                                      <p className="font-bold">
                                        {isRight ? "Spot on!" : "Not quite — review this:"}
                                      </p>
                                      <p className="mt-0.5 leading-relaxed">{mc.explanation}</p>
                                    </div>
                                  )}
                                </div>
                              );
                            })()}

                            {turn.sender === "assistant" && (
                              <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t pt-2">
                                <button
                                  type="button"
                                  onClick={() => handleSpeakTurn(turn)}
                                  disabled={ttsLoadingId === turn.id}
                                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
                                >
                                  {ttsLoadingId === turn.id ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : playingId === turn.id ? (
                                    <Pause className="h-3 w-3 text-brand" />
                                  ) : (
                                    <Volume2 className="h-3 w-3 text-brand" />
                                  )}
                                  {playingId === turn.id ? "Stop" : "Listen"}
                                </button>
                                <button
                                  type="button"
                                  disabled={tutorBusy}
                                  onClick={() => invokeTutorAction("prerequisite_rescue")}
                                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
                                >
                                  <HelpCircle className="h-3 w-3 text-brand" /> Confused?
                                  Refresh basics
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      ))
                    )}

                    {tutorBusy && (
                      <div className="flex items-center gap-2 rounded-xl border bg-background px-3.5 py-2.5 text-xs font-semibold text-muted-foreground">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-brand" />
                        Akeko Tutor is writing your explanation...
                      </div>
                    )}

                    {tutorError && (
                      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                        {tutorError}
                      </div>
                    )}
                    <div ref={chatEndRef} />
                  </div>

                  {/* Contextual Single "Next Step" Coaching Strip */}
                  {currentChat.length > 0 && (
                    <div className="border-t bg-muted/30 px-4 py-2">
                      {activeTopic.status === "mastered" || activeTopic.completed ? (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="h-4 w-4" /> Topic Mastered
                            {typeof activeTopic.masteryScore === "number"
                              ? ` (${activeTopic.masteryScore}%)`
                              : ""}
                          </span>
                          {nextTopicMeta && (
                            <button
                              type="button"
                              onClick={() =>
                                handleSelectTopic(nextTopicMeta.mod, nextTopicMeta.top)
                              }
                              className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                            >
                              Next: {nextTopicMeta.top.title} <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      ) : nextPendingStepIndex !== null ? (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-medium text-muted-foreground">
                            Step {completedStepIndices.length}/{activeLearningSteps.length} completed
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={handleOpenQuiz}
                              className="inline-flex items-center gap-1 rounded-xl border bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:border-emerald-500"
                            >
                              <Award className="h-3.5 w-3.5 text-emerald-600" /> 5-Q Quiz
                            </button>
                            <button
                              type="button"
                              disabled={tutorBusy}
                              onClick={() =>
                                invokeTutorAction("teach_step", {
                                  stepIndex: nextPendingStepIndex,
                                })
                              }
                              className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3.5 py-1.5 text-xs font-bold text-white hover:bg-brand-dark disabled:opacity-50"
                            >
                              Continue to Step {nextPendingStepIndex + 1}/{activeLearningSteps.length}
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                            All study steps covered — ready to prove mastery?
                          </span>
                          <button
                            type="button"
                            onClick={handleOpenQuiz}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                          >
                            <Award className="h-3.5 w-3.5" /> Take 5-Q Mastery Quiz
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Clean Composer */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      invokeTutorAction("reply", { userMessage: chatInput });
                    }}
                    className="flex items-center gap-2 border-t p-3 sm:px-4"
                  >
                    <input
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder={`Ask a question or reply about "${activeTopic.title}"...`}
                      className="flex-1 rounded-xl border bg-background px-3.5 py-2.5 text-xs focus:outline-none focus:border-brand"
                    />
                    <button
                      type="submit"
                      disabled={tutorBusy || !chatInput.trim()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2.5 text-xs font-bold text-white hover:bg-brand-dark disabled:opacity-50"
                    >
                      <Send className="h-3.5 w-3.5" />
                    </button>
                  </form>
                </>
              ) : (
                <div className="flex flex-1 items-center justify-center p-8 text-xs text-muted-foreground">
                  Select any topic from the roadmap to start learning.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* CUSTOM SCHEME / OFFICIAL LIBRARY MODAL */}
      {builderOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl">
            <div className="flex items-center justify-between border-b px-5 py-3.5">
              <div>
                <h3 className="font-heading text-sm font-extrabold">
                  {builderMode === "upload"
                    ? "Upload / Type Syllabus — AI Expands Into Gradual Steps"
                    : isHigherEd
                      ? "Generate Course Syllabus with AI"
                      : "Generate Customized Syllabus with AI"}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {builderMode === "upload"
                    ? "Upload or type your topics — Akeko AI will expand every topic into gradual learning steps and objectives."
                    : "Pick your subject/course and term — Akeko AI creates a structured learning path tailored to your level."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setBuilderOpen(false);
                  setBuilderStep("input");
                  setDraftSyllabus(null);
                  setEditingPersonalSyllabusId(null);
                }}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {builderStep === "input" && templates.length > 0 && (
              <div className="flex border-b px-5 pt-2">
                <button
                  type="button"
                  onClick={() => setBuilderTab("build")}
                  className={`border-b-2 px-3 py-2 text-xs font-bold ${
                    builderTab === "build"
                      ? "border-brand text-brand"
                      : "border-transparent text-muted-foreground"
                  }`}
                >
                  Paste / Build Custom
                </button>
                <button
                  type="button"
                  onClick={() => setBuilderTab("library")}
                  className={`border-b-2 px-3 py-2 text-xs font-bold ${
                    builderTab === "library"
                      ? "border-brand text-brand"
                      : "border-transparent text-muted-foreground"
                  }`}
                >
                  Official &amp; School Library ({templates.length})
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-5">
              {builderError && (
                <div className="mb-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {builderError}
                </div>
              )}

              {builderStep === "review" && draftSyllabus ? (
                <div className="space-y-4">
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
                          {draftCoverage.modulesCreated ?? draftSyllabus.modules.length} modules ·{" "}
                          {draftCoverage.topicsCreated ?? 0} topics ·{" "}
                          {draftCoverage.subtopicsCaptured ?? 0} sub-concepts ·{" "}
                          {draftCoverage.objectivesCaptured ?? 0} objectives
                          {(draftCoverage.recoveredItemsCount ?? 0) > 0
                            ? ` (+${draftCoverage.recoveredItemsCount} auto-recovered)`
                            : ""}
                        </span>
                      </div>
                    </div>
                  )}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="text-xs font-bold">Subject / Course Title</label>
                      <input
                        value={draftSyllabus.subject}
                        onChange={(e) =>
                          setDraftSyllabus({ ...draftSyllabus, subject: e.target.value })
                        }
                        className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold">Term / Track</label>
                      <input
                        value={draftSyllabus.term}
                        onChange={(e) =>
                          setDraftSyllabus({ ...draftSyllabus, term: e.target.value })
                        }
                        className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                      />
                    </div>
                  </div>

                  <div className="space-y-3">
                    {draftSyllabus.modules.map((mod, mIdx) => (
                      <div key={mod.id} className="rounded-xl border border-border bg-background p-3.5 space-y-2.5">
                        <div className="flex items-center gap-2">
                          <input
                            value={mod.title}
                            onChange={(e) => {
                              const next = [...draftSyllabus.modules];
                              next[mIdx] = { ...next[mIdx], title: e.target.value };
                              setDraftSyllabus({ ...draftSyllabus, modules: next });
                            }}
                            aria-label={`Module ${mIdx + 1} title`}
                            className="flex-1 rounded-lg border bg-card px-2.5 py-1.5 text-xs font-bold focus:outline-none focus:border-brand"
                          />
                          {draftSyllabus.modules.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                const next = draftSyllabus.modules
                                  .filter((_, idx) => idx !== mIdx)
                                  .map((m, idx) => ({ ...m, order: idx + 1 }));
                                setDraftSyllabus({ ...draftSyllabus, modules: next });
                              }}
                              className="rounded-lg p-1.5 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600"
                              title="Remove module"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>

                        <div className="space-y-2 pl-2">
                          {mod.topics.map((top, tIdx) => (
                            <div key={`${top.id}_${tIdx}`} className="space-y-1.5 rounded-lg border bg-card/60 p-2">
                              <div className="flex items-center gap-2">
                                <input
                                  type="number"
                                  min={1}
                                  max={52}
                                  value={top.weekNumber ?? tIdx + 1}
                                  onChange={(e) => {
                                    const nextMods = [...draftSyllabus.modules];
                                    const nextTops = [...nextMods[mIdx].topics];
                                    nextTops[tIdx] = {
                                      ...nextTops[tIdx],
                                      weekNumber: Math.max(1, Number(e.target.value) || 1),
                                    };
                                    nextMods[mIdx] = { ...nextMods[mIdx], topics: nextTops };
                                    setDraftSyllabus({ ...draftSyllabus, modules: nextMods });
                                  }}
                                  aria-label="Week number"
                                  className="w-14 rounded-lg border bg-background px-2 py-1 text-center text-xs focus:outline-none focus:border-brand"
                                  title="Week #"
                                />
                                <input
                                  value={top.title}
                                  onChange={(e) => {
                                    const nextMods = [...draftSyllabus.modules];
                                    const nextTops = [...nextMods[mIdx].topics];
                                    nextTops[tIdx] = { ...nextTops[tIdx], title: e.target.value };
                                    nextMods[mIdx] = { ...nextMods[mIdx], topics: nextTops };
                                    setDraftSyllabus({ ...draftSyllabus, modules: nextMods });
                                  }}
                                  aria-label="Topic title"
                                  className="flex-1 rounded-lg border bg-background px-2.5 py-1 text-xs font-semibold focus:outline-none focus:border-brand"
                                />
                                {mod.topics.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const nextMods = [...draftSyllabus.modules];
                                      nextMods[mIdx] = {
                                        ...nextMods[mIdx],
                                        topics: nextMods[mIdx].topics
                                          .filter((_, i) => i !== tIdx)
                                          .map((t, i) => ({ ...t, order: i + 1 })),
                                      };
                                      setDraftSyllabus({ ...draftSyllabus, modules: nextMods });
                                    }}
                                    className="rounded-lg p-1 text-muted-foreground hover:text-rose-600"
                                    title="Remove topic"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                              <input
                                value={(top.subtopics || []).join(", ")}
                                onChange={(e) => {
                                  const nextMods = [...draftSyllabus.modules];
                                  const nextTops = [...nextMods[mIdx].topics];
                                  nextTops[tIdx] = {
                                    ...nextTops[tIdx],
                                    subtopics: e.target.value
                                      .split(",")
                                      .map((s) => s.trim())
                                      .filter(Boolean),
                                  };
                                  nextMods[mIdx] = { ...nextMods[mIdx], topics: nextTops };
                                  setDraftSyllabus({ ...draftSyllabus, modules: nextMods });
                                }}
                                aria-label="Sub-concepts"
                                placeholder="Sub-concepts / methods (comma-separated)"
                                className="w-full rounded-lg border bg-background px-2.5 py-1 text-[11px] text-muted-foreground focus:outline-none focus:border-brand"
                              />
                            </div>
                          ))}

                          <button
                            type="button"
                            onClick={() => {
                              const nextMods = [...draftSyllabus.modules];
                              const nextOrder = nextMods[mIdx].topics.length + 1;
                              nextMods[mIdx] = {
                                ...nextMods[mIdx],
                                topics: [
                                  ...nextMods[mIdx].topics,
                                  {
                                    id: `top_${Date.now()}_${nextOrder}`,
                                    title: "",
                                    order: nextOrder,
                                    weekNumber: nextOrder,
                                    objectives: [],
                                    status: "ready",
                                  },
                                ],
                              };
                              setDraftSyllabus({ ...draftSyllabus, modules: nextMods });
                            }}
                            className="inline-flex items-center gap-1 pt-1 text-xs font-semibold text-brand hover:underline"
                          >
                            <Plus className="h-3 w-3" /> Add Topic
                          </button>
                        </div>
                      </div>
                    ))}

                    <button
                      type="button"
                      onClick={() => {
                        const nextOrder = draftSyllabus.modules.length + 1;
                        setDraftSyllabus({
                          ...draftSyllabus,
                          modules: [
                            ...draftSyllabus.modules,
                            {
                              id: `mod_${Date.now()}_${nextOrder}`,
                              title: `Module ${nextOrder}`,
                              order: nextOrder,
                              estimatedHours: 4,
                              topics: [
                                {
                                  id: `top_${Date.now()}_1`,
                                  title: "",
                                  order: 1,
                                  weekNumber: nextOrder,
                                  objectives: [],
                                  status: "ready",
                                },
                              ],
                            },
                          ],
                        });
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-brand/40 px-3 py-2 text-xs font-bold text-brand hover:bg-brand/5"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Module
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2">
                    {!editingPersonalSyllabusId ? (
                      <button
                        type="button"
                        onClick={() => setBuilderStep("input")}
                        className="rounded-xl border px-4 py-2 text-xs font-bold"
                      >
                        Back
                      </button>
                    ) : (
                      <div />
                    )}
                    <button
                      type="button"
                      disabled={savingDraft}
                      onClick={() => void handleSaveStudentDraft()}
                      className="bg-brand hover:bg-brand-dark inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
                    >
                      {savingDraft && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      {savingDraft
                        ? "Saving..."
                        : editingPersonalSyllabusId
                          ? "Save Syllabus Changes"
                          : "Save & Start Studying"}
                    </button>
                  </div>
                </div>
              ) : builderTab === "build" || templates.length === 0 ? (
                <div className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="text-xs font-bold">
                        {isHigherEd ? "Course Title" : "Subject"}
                      </label>
                      <input
                        value={builderSubject}
                        onChange={(e) => setBuilderSubject(e.target.value)}
                        className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold">
                        {isHigherEd ? "Semester / Track" : "Term or Exam Focus"}
                      </label>
                      <select
                        value={builderTerm}
                        onChange={(e) => setBuilderTerm(e.target.value)}
                        className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                      >
                        {(isHigherEd ? HIGHER_ED_TERMS : SECONDARY_TERMS).map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {isHigherEd && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="text-xs font-bold">Course Code (optional)</label>
                        <input
                          value={builderCourseCode}
                          onChange={(e) => setBuilderCourseCode(e.target.value)}
                          className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs uppercase focus:outline-none focus:border-brand"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-bold">Credit Units</label>
                        <input
                          type="number"
                          min={1}
                          max={6}
                          value={builderCreditUnits}
                          onChange={(e) => setBuilderCreditUnits(e.target.value)}
                          className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label className="text-xs font-bold">
                        {builderMode === "upload"
                          ? "Upload or Type Your Syllabus Topics *"
                          : "Optional Scheme / Extra Focus Notes"}
                      </label>
                      <span className="rounded-md bg-brand-light px-2 py-0.5 text-xs font-extrabold text-brand">
                        Max size: 5 MB
                      </span>
                    </div>

                    <input
                      ref={schemeFileRef}
                      type="file"
                      accept=".pdf,.docx,.csv,.tsv,.txt,.md,image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f || !firebaseUser) return;
                        setBuilderError(null);
                        if (f.size > MAX_STUDY_DOC_BYTES) {
                          const mb = (f.size / (1024 * 1024)).toFixed(1);
                          setBuilderError(
                            `File "${f.name}" is ${mb} MB. Maximum accepted document size is 5 MB.`
                          );
                          return;
                        }
                        setSchemeFileName(f.name);
                        setExtractingSchemeFile(true);
                        try {
                          const res = await uploadAndExtractStudyDocument({
                            uid: firebaseUser.uid,
                            file: f,
                            folderPrefix: `scheme_${Date.now()}`,
                          });
                          setBuilderSchemeText(res.extractedText.slice(0, 80000));
                        } catch (err) {
                          setSchemeFileName(null);
                          setBuilderError(
                            err instanceof Error
                              ? err.message
                              : "Could not read syllabus file (max 5 MB). You can paste topics below."
                          );
                        } finally {
                          setExtractingSchemeFile(false);
                          if (schemeFileRef.current) schemeFileRef.current.value = "";
                        }
                      }}
                    />

                    <button
                      type="button"
                      disabled={extractingSchemeFile}
                      onClick={() => schemeFileRef.current?.click()}
                      className="mb-2 flex w-full items-center justify-between gap-2 rounded-xl border-2 border-dashed border-brand/40 bg-brand/5 px-3.5 py-2.5 text-left transition hover:border-brand hover:bg-brand/10 disabled:opacity-60"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {extractingSchemeFile ? (
                          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-brand" />
                        ) : (
                          <FileUp className="h-4 w-4 shrink-0 text-brand" />
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold">
                            {extractingSchemeFile
                              ? `Extracting ${schemeFileName}...`
                              : schemeFileName
                                ? `Uploaded: ${schemeFileName} · Click to replace`
                                : "Upload Syllabus File (PDF, DOCX, CSV, TXT, or Photo)"}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Accepted file size: not more than 5 MB
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-lg bg-brand px-2.5 py-1 text-xs font-bold text-white">
                        Browse
                      </span>
                    </button>

                    <textarea
                      rows={5}
                      value={builderSchemeText}
                      onChange={(e) => setBuilderSchemeText(e.target.value)}
                      aria-label="Syllabus topics"
                      className="mt-1 w-full rounded-xl border bg-background p-3 text-xs focus:outline-none focus:border-brand"
                    />
                  </div>

                  <label className="flex cursor-pointer items-center gap-2 rounded-xl border bg-background px-3 py-2 text-xs">
                    <input
                      type="checkbox"
                      checked={builderStrict}
                      onChange={(e) => setBuilderStrict(e.target.checked)}
                      className="h-4 w-4 accent-brand"
                    />
                    <span>Lock next topic until I pass the current topic&apos;s quiz</span>
                  </label>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setBuilderOpen(false)}
                      className="rounded-xl border px-4 py-2 text-xs font-bold"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={builderBusy}
                      onClick={handleBuildSyllabus}
                      className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
                    >
                      {builderBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      {builderBusy ? "Structuring..." : "Generate Editable Draft"}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {templates.map((tmpl) => (
                    <div
                      key={tmpl.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-background p-3.5"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-extrabold">{tmpl.subject}</span>
                          <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                            {tmpl.scope === "official" ? "Official" : "School"}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {tmpl.level} · {tmpl.term || tmpl.examType}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {tmpl.totalTopics} topics · ~{tmpl.estimatedTotalHours}h
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={adoptingTemplateId === tmpl.id}
                        onClick={() => handleAdoptTemplate(tmpl)}
                        className="rounded-xl bg-brand px-3 py-1.5 text-xs font-bold text-white hover:bg-brand-dark disabled:opacity-60"
                      >
                        {adoptingTemplateId === tmpl.id ? "Adding..." : "Add Path"}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MASTERY CHECKPOINT QUIZ MODAL */}
      {quizOpen && activeTopic && activeSyllabus && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl">
            <div className="flex items-center justify-between border-b px-5 py-3.5">
              <div>
                <h3 className="font-heading text-sm font-extrabold">
                  Mastery Quiz: {activeTopic.title}
                </h3>
                <p className="text-xs text-muted-foreground">
                  Pass mark: {quizPassMark}%
                  {quizRealCount > 0 ? ` · Includes ${quizRealCount} past exam questions` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQuizOpen(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {quizLoading ? (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <Loader2 className="h-7 w-7 animate-spin text-brand" />
                  <p className="mt-3 text-xs font-bold">Preparing your 5-question checkpoint...</p>
                </div>
              ) : quizError ? (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {quizError}
                </div>
              ) : (
                <div className="space-y-4">
                  {quizSubmitted && (
                    <div
                      className={`rounded-xl border p-4 ${
                        quizPassed
                          ? "border-emerald-500/40 bg-emerald-500/10"
                          : "border-brand/40 bg-brand-light"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-heading text-sm font-extrabold">
                            {quizPassed
                              ? `Topic Mastered! Score: ${quizScorePercent}%`
                              : `Score: ${quizScorePercent}% (Need ${quizPassMark}% to pass)`}
                          </p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {quizPassed
                              ? "Progress updated and key cards auto-saved to your Flashcards."
                              : "Key cards were saved to Flashcards — run a quick remedial review below."}
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          {quizPassed ? (
                            <button
                              type="button"
                              onClick={handleAdvanceToNextTopic}
                              className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                            >
                              {quizNextPointer ? "Continue to Next Topic" : "Done"}{" "}
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={handleRunRemedialFromQuiz}
                                className="inline-flex items-center gap-1 rounded-xl bg-brand px-3.5 py-1.5 text-xs font-bold text-white hover:bg-brand-dark"
                              >
                                <Target className="h-3.5 w-3.5" /> Fix Missed Concepts
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (!activeSyllabus || !activeTopic) return;
                                  setQuizOpen(false);
                                  setDiagnoseWeaknessItem({
                                    id: `${activeSyllabus.id}_${activeTopic.id}`,
                                    subject: activeSyllabus.subject,
                                    topic: activeTopic.title,
                                    scorePercent: quizScorePercent ?? 45,
                                    gapType: "conceptual",
                                    source: "syllabus_mastery_quiz",
                                  });
                                }}
                                className="inline-flex items-center gap-1 rounded-xl border border-brand/40 bg-background px-3 py-1.5 text-xs font-bold text-brand hover:bg-brand/10"
                              >
                                <Zap className="h-3.5 w-3.5" /> AI Diagnose Root Gap
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setQuizOpen(false);
                                  invokeTutorAction("prerequisite_rescue");
                                }}
                                className="rounded-xl border bg-background px-3 py-1.5 text-xs font-bold"
                              >
                                Refresh Basics
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {quizQuestions.map((q, qIdx) => {
                    const selectedIdx = quizAnswers[q.id];
                    return (
                      <div key={q.id} className="rounded-xl border bg-background p-4">
                        <div className="flex items-center justify-between gap-2 text-xs font-bold text-muted-foreground">
                          <span>Question {qIdx + 1}</span>
                          <span
                            className={`rounded px-1.5 py-0.5 ${
                              q.source === "past_question"
                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                : "bg-brand/10 text-brand"
                            }`}
                          >
                            {q.examBadge ||
                              (q.source === "past_question" ? "Past Question" : "Practice")}
                          </span>
                        </div>
                        <div className="mt-1.5 text-xs font-semibold">
                          <MathMarkdown content={q.question} />
                        </div>

                        <div className="mt-3 space-y-1.5">
                          {q.options.map((opt, optIdx) => {
                            const isPicked = selectedIdx === optIdx;
                            const isCorrect = q.correctIndex === optIdx;
                            let optCls = "border bg-card hover:border-brand/60";
                            if (quizSubmitted) {
                              if (isCorrect) {
                                optCls =
                                  "border-emerald-500 bg-emerald-500/15 text-emerald-900 dark:text-emerald-200";
                              } else if (isPicked && !isCorrect) {
                                optCls =
                                  "border-rose-500 bg-rose-500/15 text-rose-900 dark:text-rose-200";
                              }
                            } else if (isPicked) {
                              optCls = "border-brand bg-brand/10 ring-1 ring-brand/40";
                            }

                            return (
                              <button
                                key={optIdx}
                                type="button"
                                disabled={quizSubmitted}
                                onClick={() =>
                                  setQuizAnswers((prev) => ({ ...prev, [q.id]: optIdx }))
                                }
                                className={`flex w-full items-start gap-2 rounded-lg border px-3 py-2 text-left text-xs transition ${optCls}`}
                              >
                                <span className="mt-0.5 font-extrabold">
                                  {String.fromCharCode(65 + optIdx)}.
                                </span>
                                <span className="flex-1">
                                  <MathMarkdown content={opt} />
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        {quizSubmitted && (
                          <div className="mt-2.5 rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                            <strong className="text-foreground">Explanation: </strong>
                            <MathMarkdown content={q.explanation} />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {!quizLoading && !quizError && !quizSubmitted && (
              <div className="flex items-center justify-between border-t px-5 py-3">
                <span className="text-xs text-muted-foreground">
                  {Object.keys(quizAnswers).length} / {quizQuestions.length} answered
                </span>
                <button
                  type="button"
                  disabled={
                    quizSubmitting || Object.keys(quizAnswers).length < quizQuestions.length
                  }
                  onClick={handleSubmitQuiz}
                  className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  {quizSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Submit Quiz
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SPACED-REPETITION FLASHCARD VAULT MODAL */}
      <FlashcardReviewModal
        open={flashcardsOpen}
        uid={firebaseUser.uid}
        decks={flashcards}
        onClose={() => setFlashcardsOpen(false)}
        onDecksChanged={async () => {
          const updated = await fetchStudentFlashcards(firebaseUser.uid).catch(() => flashcards);
          setFlashcards(updated);
        }}
      />
      {dnaModalOpen && firebaseUser && (
        <LearningDnaModal
          uid={firebaseUser.uid}
          initialProfile={activeLearningProfile}
          initialLanguage={language}
          onClose={() => setDnaModalOpen(false)}
          onSaved={(saved) => {
            setLocalLearningProfile(saved);
          }}
        />
      )}
      {diagnoseWeaknessItem && firebaseUser && (
        <WeaknessDiagnosisModal
          uid={firebaseUser.uid}
          profile={profile || null}
          item={diagnoseWeaknessItem}
          onClose={() => setDiagnoseWeaknessItem(null)}
        />
      )}
      {diagramPromptOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Choose Textbook Diagram Preference"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          onClick={() => setDiagramPromptOpen(false)}
        >
          <div
            className="max-h-[90dvh] w-full max-w-lg space-y-4 overflow-y-auto rounded-2xl border bg-card p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-heading text-base font-bold text-foreground">
                  Choose Diagram Option for This Study Session
                </h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  Akeko+ automatically includes labeled textbook diagrams inside visual lessons.
                  Choose how you want diagrams handled and review the credit cost below.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close diagram preference dialog"
                onClick={() => setDiagramPromptOpen(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <DiagramModeSelector
              value={diagramMode}
              onChange={setDiagramMode}
              creditCost={visualPricing.creditCost}
              proDailyLimit={visualPricing.proDailyLimit}
              userCredits={totalSpendableCredits}
              isUnlimitedUser={Boolean(profile?.is_unlimited)}
            />

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  if (firebaseUser) {
                    void saveDiagramModeDefault(firebaseUser.uid, diagramMode);
                  }
                  setDiagramPromptOpen(false);
                }}
                className="rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white hover:bg-brand-dark"
              >
                Continue to Lesson
              </button>
            </div>
          </div>
        </div>
      )}
      {zoomedDiagram && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={zoomedDiagram.title}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          onClick={() => setZoomedDiagram(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-4xl overflow-hidden rounded-2xl border bg-card shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b px-4 py-3">
              <p className="font-heading text-sm font-bold text-foreground">
                {zoomedDiagram.title}
              </p>
              <button
                type="button"
                aria-label="Close zoomed diagram"
                onClick={() => setZoomedDiagram(null)}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex max-h-[80vh] items-center justify-center overflow-auto bg-white p-4">
              <img
                src={zoomedDiagram.url}
                alt={zoomedDiagram.title}
                className="max-h-[74vh] w-auto max-w-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
