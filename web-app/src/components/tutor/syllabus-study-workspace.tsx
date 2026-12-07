"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Compass,
  FileUp,
  Flame,
  GraduationCap,
  HelpCircle,
  Layers,
  Library,
  Loader2,
  Lock,
  PanelLeft,
  Pause,
  PlayCircle,
  Send,
  Sparkles,
  Trash2,
  Volume2,
  X,
  Zap,
} from "lucide-react";
import { useAuth } from "@/components/providers/app-providers";
import { FlashcardReviewModal } from "@/components/tutor/flashcard-review-modal";
import { MathMarkdown } from "@/components/ui/math-markdown";
import { invokeHttpFunction } from "@/lib/firebase/http-functions";
import {
  MAX_STUDY_DOC_BYTES,
  resolveStudentFirstName,
  uploadAndExtractStudyDocument,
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
  saveTopicChatHistory,
  saveTopicFlashcardDeck,
  updateActiveSyllabusPointer,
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
        cls: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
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
  const zeroCredits = Boolean(profile && !profile.is_unlimited && (profile.ai_credits ?? 0) <= 0);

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
  const [objectivesOpen, setObjectivesOpen] = useState(false);

  const [startingSubject, setStartingSubject] = useState<string | null>(null);

  // Per-topic persistent chat history keyed by `${syllabusId}:${topicId}`
  const [chatsByTopic, setChatsByTopic] = useState<Record<string, SyllabusChatTurn[]>>({});
  const [loadingChatKey, setLoadingChatKey] = useState<string | null>(null);
  const [chatInput, setChatInput] = useState("");
  const [tutorBusy, setTutorBusy] = useState(false);
  const [tutorError, setTutorError] = useState<string | null>(null);

  // Audio playback
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [ttsLoadingId, setTtsLoadingId] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Custom Scheme / Official Library Modal
  const [builderOpen, setBuilderOpen] = useState(false);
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

  const openSyllabusInFocus = (syl: StudentSyllabusInstance) => {
    setActiveSyllabusId(syl.id);
    const modId = syl.currentModuleId || syl.modules[0]?.id || null;
    const mod = syl.modules.find((m) => m.id === modId) || syl.modules[0];
    const topId = syl.currentTopicId || mod?.topics[0]?.id || null;
    setActiveModuleId(mod?.id || null);
    setActiveTopicId(topId);
    setObjectivesOpen(false);
    setTutorError(null);
    const exp: Record<string, boolean> = {};
    syl.modules.forEach((m, idx) => {
      exp[m.id] = m.id === mod?.id || idx === 0;
    });
    setExpandedModules(exp);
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

  // Compute the next topic in sequence for the contextual coaching bar
  const nextTopicMeta = useMemo(() => {
    if (!activeSyllabus || !activeModule || !activeTopic) return null;
    const flat: Array<{ mod: SyllabusModuleNode; top: SyllabusTopicNode }> = [];
    for (const m of activeSyllabus.modules) {
      for (const t of m.topics) {
        flat.push({ mod: m, top: t });
      }
    }
    const idx = flat.findIndex(
      (item) => item.mod.id === activeModule.id && item.top.id === activeTopic.id
    );
    return idx >= 0 && idx + 1 < flat.length ? flat[idx + 1] : null;
  }, [activeSyllabus, activeModule, activeTopic]);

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

  const officialTemplates = useMemo(() => {
    const all = templates.filter((t) => t.scope === "official");
    if (showAllOfficialSubjects || studentSubjectSet.length === 0) return all;
    const matched = all.filter((t) => subjectMatchesStudent(t.subject));
    return matched.length > 0 ? matched : all;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templates, showAllOfficialSubjects, studentSubjectSet]);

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

    // Assigned school_term or parent_plan syllabuses already cloned to this invited student
    syllabuses
      .filter((s) => s.sourceType === "school_term" || s.sourceType === "parent_plan")
      .forEach((s) => {
        rows.push({
          key: `assigned_${s.id}`,
          subject: s.courseCode ? `${s.courseCode} · ${s.subject}` : s.subject,
          sourceLabel: s.sourceType === "parent_plan" ? "Parent Plan" : "School Term",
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
        (s) => s.sourceType !== "school_term" && s.sourceType !== "parent_plan"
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
    action: "teach" | "reply" | "remediate" | "prerequisite_rescue",
    options?: { userMessage?: string; missedConcepts?: string[] }
  ) => {
    if (!firebaseUser || !activeSyllabus || !activeModule || !activeTopic || tutorBusy) return;
    setTutorBusy(true);
    setTutorError(null);

    const key = `${activeSyllabus.id}:${activeTopic.id}`;
    const existing = chatsByTopic[key] || [];

    const userBubbleText =
      action === "teach"
        ? `Teach me **${activeTopic.title}** step-by-step.`
        : action === "remediate"
          ? `Walk me through a quick remedial lesson on the concepts I missed in **${activeTopic.title}**.`
          : action === "prerequisite_rescue"
            ? `Refresh the prerequisite basics I need before **${activeTopic.title}**.`
            : (options?.userMessage || "").trim();

    if (action === "reply" && !userBubbleText) {
      setTutorBusy(false);
      return;
    }

    const withUserTurn: SyllabusChatTurn[] = [
      ...existing,
      { id: `u_${Date.now()}`, sender: "user", content: userBubbleText },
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
        objectives: activeTopic.objectives,
        language,
        action,
        history: existing.slice(-8).map((m) => ({ sender: m.sender, content: m.content })),
        userMessage: options?.userMessage,
        missedConcepts: options?.missedConcepts,
      });

      const finalTurns: SyllabusChatTurn[] = [
        ...withUserTurn,
        {
          id: `a_${Date.now()}`,
          sender: "assistant",
          content: res.reply || "I could not generate a lesson response. Please try again.",
        },
      ];
      setChatsByTopic((prev) => ({ ...prev, [key]: finalTurns }));
      // Persist cross-device in Firestore (`topic_chats`)
      saveTopicChatHistory(firebaseUser.uid, activeSyllabus.id, activeTopic.id, finalTurns).catch(
        () => {}
      );
    } catch (err) {
      setTutorError(err instanceof Error ? err.message : "Syllabus Tutor could not respond.");
    } finally {
      setTutorBusy(false);
    }
  };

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
    if (!subjectTrimmed) {
      setBuilderError("Please enter a subject or course title.");
      return;
    }
    setBuilderBusy(true);
    setBuilderError(null);
    try {
      const levelStr = isHigherEd
        ? `${profile?.currentLevel || "Undergraduate"}${profile?.discipline ? ` · ${profile.discipline}` : ""}`
        : `${profile?.currentClass || "SS2"}${profile?.academicStream ? ` (${profile.academicStream})` : ""}`;

      const res = await parseSchemeOfWorkCall({
        subject: subjectTrimmed,
        examType: builderTerm,
        level: levelStr,
        term: builderTerm,
        educationLevel: profile?.educationLevel || "Secondary",
        schemeText: builderSchemeText.trim() || undefined,
        strictSequential: builderStrict,
        saveToStudent: true,
        courseCode: isHigherEd && builderCourseCode.trim() ? builderCourseCode.trim() : undefined,
        creditUnits: isHigherEd && builderCreditUnits ? Number(builderCreditUnits) : undefined,
      });

      setBuilderOpen(false);
      setBuilderSubject("");
      setBuilderCourseCode("");
      setBuilderSchemeText("");
      await loadWorkspaceData(res.syllabusId);
      onSyllabusesChanged?.();
    } catch (err) {
      setBuilderError(
        err instanceof Error ? err.message : "Could not generate syllabus. Please retry."
      );
    } finally {
      setBuilderBusy(false);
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
    if (syl.sourceType === "school_term" || syl.sourceType === "parent_plan") return;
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
                      : `${profile?.currentClass || "Secondary"}${profile?.academicStream ? ` (${profile.academicStream})` : ""}`}
                  </strong>
                  , {firstName}.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {zeroCredits && (
                <Link
                  href="/credits"
                  className="inline-flex items-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-xs font-bold text-amber-700 dark:text-amber-300"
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
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}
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
                        <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                          Next: {currentTopic}
                        </p>
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-brand to-emerald-500"
                            style={{ width: `${Math.max(4, syl.overallMasteryPercent)}%` }}
                          />
                        </div>
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-2">
                        <span className="text-[11px] text-muted-foreground">
                          {syl.masteredTopics}/{syl.totalTopics} topics
                        </span>
                        <button
                          type="button"
                          onClick={() => openSyllabusInFocus(syl)}
                          className="ai-gradient-bg inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold text-white"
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
            <div className="flex h-full min-h-[600px] flex-col rounded-2xl border bg-card p-5">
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
                    className="rounded-lg border bg-background px-2.5 py-1 text-[11px] font-bold text-muted-foreground hover:border-brand hover:text-foreground"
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
              <div className="mt-3 mb-2 flex items-center justify-between text-[11px]">
                <span className="font-extrabold uppercase tracking-wider text-brand">
                  {availableTab === "school"
                    ? "School / Institution & Parent Syllabuses"
                    : availableTab === "akeko"
                      ? "Akeko Official Curricula"
                      : "Your Saved & AI-Generated Syllabuses"}
                </span>
                <span className="text-[10px] text-muted-foreground">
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
                <div className="max-h-[430px] min-h-[340px] flex-1 overflow-y-auto rounded-xl border bg-background">
                  {availableTab === "school" ? (
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 z-10 border-b bg-card text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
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
                                <span className="text-[10px] font-semibold text-indigo-500">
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
                                    className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-600 hover:bg-emerald-600 hover:text-white dark:text-emerald-400"
                                  >
                                    Resume
                                  </button>
                                ) : row.template ? (
                                  <button
                                    type="button"
                                    disabled={adoptingTemplateId === row.template.id}
                                    onClick={() => void handleAdoptTemplate(row.template!)}
                                    className="rounded-lg bg-brand/15 px-2.5 py-1 text-[11px] font-bold text-brand hover:bg-brand hover:text-white disabled:opacity-50"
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
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 z-10 border-b bg-card text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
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
                                  <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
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
                                      className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-600 hover:bg-emerald-600 hover:text-white dark:text-emerald-400"
                                    >
                                      Resume
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={adoptingTemplateId === tmpl.id}
                                      onClick={() => void handleAdoptTemplate(tmpl)}
                                      className="rounded-lg bg-brand/15 px-2.5 py-1 text-[11px] font-bold text-brand hover:bg-brand hover:text-white disabled:opacity-50"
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
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 z-10 border-b bg-card text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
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
                                  <span className="text-[10px] font-semibold text-brand">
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
                                      className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-600 hover:bg-emerald-600 hover:text-white dark:text-emerald-400"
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
            <div className="flex h-full min-h-[600px] flex-col justify-between rounded-2xl border border-brand/35 bg-gradient-to-br from-brand/15 via-card to-cyan-500/10 p-6 shadow-sm">
              <div className="space-y-4">
                <div className="flex items-center gap-3.5">
                  <img
                    src="/images/ai-tutor-avatar.jpg"
                    alt="Akeko AI Curriculum Architect"
                    className="h-16 w-16 rounded-2xl border-2 border-brand/40 object-cover shadow"
                  />
                  <div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-brand/15 px-2.5 py-0.5 text-[10px] font-extrabold text-brand">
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
                    <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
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
                  className="ai-gradient-bg inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-extrabold text-white shadow-sm transition hover:opacity-95"
                >
                  <Sparkles className="h-4 w-4" /> Generate with AI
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
                <span className="text-[11px] font-semibold text-muted-foreground">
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
                        <span className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-[10px] font-bold text-muted-foreground">
                          <Sparkles className="h-2.5 w-2.5 text-brand" /> Quick Start
                        </span>
                        <h4 className="mt-2 font-heading text-sm font-extrabold">{subjectName}</h4>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {isHigherEd
                            ? `${profile?.currentLevel || "University"} · Guided Course Path`
                            : `${profile?.currentClass || "Secondary"} · NERDC / WAEC / JAMB`}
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
              <div className="hidden items-center gap-2 sm:flex">
                <span className="text-sm font-extrabold">
                  {activeSyllabus.courseCode ? `${activeSyllabus.courseCode} · ` : ""}
                  {activeSyllabus.subject}
                </span>
                <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                  {activeSyllabus.overallMasteryPercent}% mastered
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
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
                activeSyllabus.sourceType !== "parent_plan" && (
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

          <div className="grid gap-4 lg:grid-cols-12">
            {/* Collapsible Roadmap Rail */}
            {roadmapOpen && (
              <div className="flex max-h-[720px] flex-col rounded-2xl border bg-card p-3.5 lg:col-span-4">
                <div className="mb-3">
                  <div className="flex items-center justify-between text-[11px] font-bold">
                    <span className="text-muted-foreground">
                      {activeSyllabus.masteredTopics}/{activeSyllabus.totalTopics} topics mastered
                    </span>
                    <span className="text-emerald-600 dark:text-emerald-400">
                      {activeSyllabus.overallMasteryPercent}%
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-brand to-emerald-500"
                      style={{ width: `${activeSyllabus.overallMasteryPercent}%` }}
                    />
                  </div>
                </div>

                <div className="flex-1 space-y-2 overflow-y-auto pr-1">
                  {activeSyllabus.modules.map((mod) => {
                    const isOpen = expandedModules[mod.id] ?? false;
                    const modMastered = mod.topics.filter(
                      (t) => t.status === "mastered" || t.completed
                    ).length;
                    return (
                      <div key={mod.id} className="rounded-xl border bg-background">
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
                          <span className="shrink-0 text-[10px] font-bold text-muted-foreground">
                            {modMastered}/{mod.topics.length}
                          </span>
                        </button>

                        {isOpen && (
                          <div className="space-y-1 border-t px-2 py-1.5">
                            {mod.topics.map((top) => {
                              const isSelected =
                                activeModule?.id === mod.id && activeTopic?.id === top.id;
                              const isLocked =
                                Boolean(activeSyllabus.strictSequential) && top.status === "locked";
                              const isMastered = top.status === "mastered" || top.completed;
                              const needsReview = top.status === "needs_review";

                              return (
                                <button
                                  key={top.id}
                                  type="button"
                                  disabled={isLocked}
                                  onClick={() => handleSelectTopic(mod, top)}
                                  className={`flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left transition ${
                                    isSelected
                                      ? "bg-brand/15 ring-1 ring-brand/40"
                                      : isLocked
                                        ? "cursor-not-allowed opacity-50"
                                        : "hover:bg-muted/60"
                                  }`}
                                >
                                  <div className="mt-0.5 shrink-0">
                                    {isMastered ? (
                                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                                    ) : isLocked ? (
                                      <Lock className="h-3.5 w-3.5 text-muted-foreground" />
                                    ) : needsReview ? (
                                      <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                                    ) : isSelected ? (
                                      <PlayCircle className="h-3.5 w-3.5 text-brand" />
                                    ) : (
                                      <Circle className="h-3.5 w-3.5 text-muted-foreground" />
                                    )}
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <p className="text-xs font-semibold leading-snug">
                                      {top.title}
                                    </p>
                                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                                      {top.weekNumber ? <span>Wk {top.weekNumber}</span> : null}
                                      {top.isHighYield ? (
                                        <span className="inline-flex items-center gap-0.5 font-bold text-amber-600 dark:text-amber-400">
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

            {/* Calm Focus Lesson Canvas */}
            <div
              className={`flex h-[720px] flex-col rounded-2xl border bg-card ${
                roadmapOpen ? "lg:col-span-8" : "lg:col-span-12"
              }`}
            >
              {activeTopic && activeModule ? (
                <>
                  {/* Minimal Topic Header (Objectives collapsed by default!) */}
                  <div className="border-b px-5 py-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-semibold text-muted-foreground">
                          {activeModule.title}
                          {activeTopic.weekNumber ? ` · Week ${activeTopic.weekNumber}` : ""}
                        </p>
                        <h3 className="font-heading text-base font-extrabold">
                          {activeTopic.title}
                        </h3>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setObjectivesOpen((v) => !v)}
                          className="inline-flex items-center gap-1 rounded-xl border bg-background px-2.5 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
                        >
                          Objectives ({activeTopic.objectives.length})
                          <ChevronDown
                            className={`h-3.5 w-3.5 transition ${objectivesOpen ? "rotate-180" : ""}`}
                          />
                        </button>
                      </div>
                    </div>

                    {objectivesOpen && (
                      <div className="mt-3 space-y-2.5 rounded-xl border bg-background px-3.5 py-2.5">
                        {activeTopic.isHighYield && activeTopic.highYieldNote && (
                          <p className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                            <Flame className="h-3 w-3" /> {activeTopic.highYieldNote}
                          </p>
                        )}
                        <ul className="space-y-1 text-xs text-muted-foreground">
                          {activeTopic.objectives.map((obj, idx) => (
                            <li key={idx} className="flex items-start gap-2">
                              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
                              <span>{obj}</span>
                            </li>
                          ))}
                        </ul>
                        {activeTopic.learningSteps && activeTopic.learningSteps.length > 0 && (
                          <div className="border-t pt-2">
                            <p className="mb-1 text-[10px] font-extrabold uppercase tracking-wider text-brand">
                              Gradual Learning Steps
                            </p>
                            <ol className="space-y-1 text-xs text-muted-foreground">
                              {activeTopic.learningSteps.map((step, sIdx) => (
                                <li key={sIdx} className="flex items-start gap-2">
                                  <span className="font-extrabold text-brand">{sIdx + 1}.</span>
                                  <span>{step}</span>
                                </li>
                              ))}
                            </ol>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Lesson Stream */}
                  <div className="flex-1 space-y-3.5 overflow-y-auto px-5 py-4">
                    {loadingChatKey === topicChatKey ? (
                      <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                        <Loader2 className="mr-2 h-4 w-4 animate-spin text-brand" /> Loading your
                        saved lesson...
                      </div>
                    ) : currentChat.length === 0 ? (
                      <div className="flex h-full flex-col items-center justify-center py-8 text-center">
                        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand/10 text-brand">
                          <GraduationCap className="h-6 w-6" />
                        </div>
                        <h4 className="font-heading text-base font-extrabold">
                          {activeTopic.title}
                        </h4>
                        <p className="mt-1 max-w-md text-xs text-muted-foreground">
                          Get a clear step-by-step explanation with worked examples, then prove
                          mastery with a quick 5-question checkpoint.
                        </p>
                        <button
                          type="button"
                          disabled={tutorBusy}
                          onClick={() => invokeTutorAction("teach")}
                          className="ai-gradient-bg mt-4 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold text-white shadow-sm"
                        >
                          <BookOpen className="h-4 w-4" /> Start Guided Lesson
                        </button>
                        <div className="mt-3 flex flex-wrap justify-center gap-2">
                          <button
                            type="button"
                            disabled={tutorBusy}
                            onClick={() => invokeTutorAction("prerequisite_rescue")}
                            className="rounded-lg border bg-background px-3 py-1.5 text-[11px] font-semibold text-muted-foreground hover:border-brand hover:text-foreground"
                          >
                            Refresh prerequisite basics first
                          </button>
                          <button
                            type="button"
                            onClick={handleOpenQuiz}
                            className="rounded-lg border bg-background px-3 py-1.5 text-[11px] font-semibold text-muted-foreground hover:border-emerald-500 hover:text-foreground"
                          >
                            Skip to 5-Q Mastery Quiz
                          </button>
                        </div>
                      </div>
                    ) : (
                      currentChat.map((turn) => (
                        <div
                          key={turn.id}
                          className={`flex ${turn.sender === "user" ? "justify-end" : "justify-start"}`}
                        >
                          <div
                            className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm ${
                              turn.sender === "user"
                                ? "bg-brand text-white"
                                : "border bg-background text-foreground"
                            }`}
                          >
                            {turn.sender === "assistant" ? (
                              <MathMarkdown content={turn.content} />
                            ) : (
                              <p className="whitespace-pre-wrap text-xs font-medium leading-relaxed">
                                {turn.content}
                              </p>
                            )}

                            {turn.sender === "assistant" && (
                              <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t pt-2">
                                <button
                                  type="button"
                                  onClick={() => handleSpeakTurn(turn)}
                                  disabled={ttsLoadingId === turn.id}
                                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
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
                                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
                                >
                                  <HelpCircle className="h-3 w-3 text-amber-500" /> Confused?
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
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs text-muted-foreground">
                            Ready to check your understanding?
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
                      className="flex-1 rounded-xl border bg-background px-3.5 py-2.5 text-xs outline-none focus:border-brand"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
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
                <p className="text-[11px] text-muted-foreground">
                  {builderMode === "upload"
                    ? "Upload or type your topics — Akeko AI will expand every topic into gradual learning steps and objectives."
                    : "Pick your subject/course and term — Akeko AI creates a structured learning path tailored to your level."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBuilderOpen(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {templates.length > 0 && (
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

              {builderTab === "build" || templates.length === 0 ? (
                <div className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="text-xs font-bold">
                        {isHigherEd ? "Course Title *" : "Subject *"}
                      </label>
                      <input
                        value={builderSubject}
                        onChange={(e) => setBuilderSubject(e.target.value)}
                        placeholder={isHigherEd ? "e.g. Data Structures" : "e.g. Physics"}
                        className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs outline-none focus:border-brand"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold">
                        {isHigherEd ? "Semester / Track" : "Term or Exam Focus"}
                      </label>
                      <select
                        value={builderTerm}
                        onChange={(e) => setBuilderTerm(e.target.value)}
                        className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs outline-none focus:border-brand"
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
                          placeholder="e.g. CSC 201"
                          className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs uppercase outline-none focus:border-brand"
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
                          className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs outline-none focus:border-brand"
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
                      <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-extrabold text-amber-600 dark:text-amber-300">
                        Max size: 5 MB
                      </span>
                    </div>

                    <input
                      ref={schemeFileRef}
                      type="file"
                      accept=".pdf,.docx,.txt,.md,image/*"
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
                          setBuilderSchemeText(res.extractedText.slice(0, 12000));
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
                                : "Upload Syllabus File (PDF, DOCX, TXT, or Photo)"}
                          </p>
                          <p className="text-[10.5px] text-muted-foreground">
                            Accepted file size: not more than 5 MB
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-lg bg-brand px-2.5 py-1 text-[11px] font-bold text-white">
                        Browse
                      </span>
                    </button>

                    <textarea
                      rows={5}
                      value={builderSchemeText}
                      onChange={(e) => setBuilderSchemeText(e.target.value)}
                      placeholder="Week 1: Vectors & Scalars&#10;Week 2: Equations of Motion...&#10;&#10;Upload a file above or type/paste topics here."
                      className="mt-1 w-full rounded-xl border bg-background p-3 text-xs outline-none focus:border-brand"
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
                      className="ai-gradient-bg inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
                    >
                      {builderBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      {builderBusy ? "Creating..." : "Create Study Path"}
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
                          <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                            {tmpl.scope === "official" ? "Official" : "School"}
                          </span>
                          <span className="text-[11px] text-muted-foreground">
                            {tmpl.level} · {tmpl.term || tmpl.examType}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl">
            <div className="flex items-center justify-between border-b px-5 py-3.5">
              <div>
                <h3 className="font-heading text-sm font-extrabold">
                  Mastery Quiz: {activeTopic.title}
                </h3>
                <p className="text-[11px] text-muted-foreground">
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
                          : "border-amber-500/40 bg-amber-500/10"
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
                                <Sparkles className="h-3.5 w-3.5" /> Fix Missed Concepts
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
                        <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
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
                          <div className="mt-2.5 rounded-lg bg-muted/60 px-3 py-2 text-[11px] text-muted-foreground">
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
                  className="ai-gradient-bg inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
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
    </div>
  );
}
