"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  BookMarked,
  CheckCircle2,
  Circle,
  Compass,
  Download,
  FileText,
  GraduationCap,
  HelpCircle,
  ImageIcon,
  Layers,
  Lightbulb,
  ListChecks,
  Loader2,
  Maximize2,
  MessageCircleQuestion,
  MoreHorizontal,
  PanelLeft,
  Pause,
  Plus,
  Send,
  Target,
  Users,
  Volume2,
  X,
  Zap,
} from "lucide-react";
import { ShareToStudyGroupModal } from "@/components/community/share-to-study-group-modal";
import { LearningDnaModal } from "@/components/learning/learning-dna-modal";
import { getLearningStyleMeta } from "@/services/adaptive-learning-service";
import { useAuth } from "@/components/providers/app-providers";
import type { StudentLearningProfile } from "@/types/models";
import { MathMarkdown } from "@/components/ui/math-markdown";
import { exportTutorSessionToPdf } from "@/lib/export-tutor-pdf";
import { ExamQuestionsModal } from "@/components/tutor/exam-questions-modal";
import { DiagramModeHeaderPill } from "@/components/tutor/diagram-mode-picker";
import {
  InlineDiagramSlot,
  interleaveMarkdownWithVisuals,
} from "@/components/tutor/inline-diagram-slot";
import { invokeHttpFunction } from "@/lib/firebase/http-functions";
import {
  fetchTodayVisualUsage,
  fetchVisualPricingConfig,
  generateTutorVisualIllustrationCall,
  loadSavedDiagramModeDefault,
  promoteOutlineToSyllabus,
  recordInlineMasteryCheckResult,
  runTutorSessionTurnCall,
  subscribeSessionMessages,
  toggleOutlineSectionComplete,
  updateSessionDiagramMode,
  type ExitQuizQuestion,
  type MissedExamItem,
  type StudyOutlineSection,
  type StudySubTopic,
  type SuggestedVisualMeta,
  type TutorDiagramMode,
  type TutorMessageItem,
  type TutorSessionMeta,
} from "@/services/tutor-web-service";

interface GuidedTutorSessionProps {
  uid: string;
  session: TutorSessionMeta;
  language: string;
  onBack: () => void;
  backLabel?: string;
  compactModal?: boolean;
  onPromotedToSyllabus?: (syllabusId: string) => void;
  onSessionUpdated?: () => void;
}

type ResponseSegment =
  | { kind: "body"; text: string }
  | { kind: "trap"; text: string }
  | { kind: "closing"; text: string };

/**
 * Separates "Common Exam Traps" and the final "Closing Note / Next Step" invitation
 * from the main lesson body so students immediately spot high-yield exam pitfalls and prompts.
 */
function segmentStudyResponse(content: string): ResponseSegment[] {
  if (!content) return [];
  const blocks = content.split(/\n{2,}/);
  const segments: ResponseSegment[] = [];
  let inTrapSection = false;

  const pushSegment = (kind: ResponseSegment["kind"], text: string) => {
    const clean = text.trim();
    if (!clean) return;
    const prev = segments[segments.length - 1];
    if (prev && prev.kind === kind) {
      prev.text = `${prev.text}\n\n${clean}`;
    } else {
      segments.push({ kind, text: clean });
    }
  };

  blocks.forEach((rawBlock, idx) => {
    const block = rawBlock.trim();
    if (!block) return;

    const startsTrap =
      /^(?:#{1,4}\s*)?(?:\*\*)?(?:⚠️\s*)?(?:Common Exam Traps?|Exam Traps?|Watch Out|Key Exam Pitfalls?)\s*:?\*?\*?/i.test(
        block
      ) ||
      /^\s*[-*•]\s*(?:\*\*)?(?:⚠️\s*)?Common Exam Traps?\s*:?\*?\*?/i.test(block) ||
      /^\d+\.\s*(?:\*\*)?Common Exam Traps?\s*:?\*?\*?/i.test(block);

    const startsClosingHeading =
      /^(?:#{1,4}\s*)?(?:\*\*)?(?:💡\s*)?(?:Closing Note|Next Step(?:\s*\/\s*Check-In)?|Wrap-Up Prompt)\s*:?\*?\*?/i.test(
        block
      );

    const isImplicitClosingParagraph =
      idx === blocks.length - 1 &&
      idx > 0 &&
      /(?:if you have any questions|feel free to ask|need further explanation|clarifications?|more examples?|real-life analogy|next (?:section|sub-concept|concept)|move on to the next)/i.test(
        block
      ) &&
      block.length <= 520;

    // Exit trap block when encountering the next numbered heading (e.g., "3. Concrete Examples")
    const startsNewMajorSection = /^(?:#{1,4}\s|\*\*\d+\.|3\.|4\.)/.test(block) && !startsTrap;

    if (startsClosingHeading || isImplicitClosingParagraph) {
      inTrapSection = false;
      const cleanedClosing = block.replace(
        /^(?:#{1,4}\s*)?(?:\*\*)?(?:💡\s*)?(?:Closing Note|Next Step(?:\s*\/\s*Check-In)?|Wrap-Up Prompt)\s*:?\*?\*?\s*/i,
        ""
      );
      pushSegment("closing", cleanedClosing || block);
      return;
    }

    if (startsTrap) {
      inTrapSection = true;
      // Strip markdown heading, bold/italic markers, and numbered/bullet prefix cleanly
      const normalizedTrap = block
        .replace(/^\s*(?:[-*•]|\d+\.)\s*/, "")
        .replace(
          /^(?:#{1,4}\s*)?[*_]{0,2}(?:⚠️\s*)?(?:Common Exam Traps?|Exam Traps?|Watch Out|Key Exam Pitfalls?)\s*:?[*_]{0,2}\s*/i,
          ""
        )
        .replace(/^[*_]+\s*/, "");
      if (normalizedTrap.trim()) {
        pushSegment("trap", normalizedTrap);
      }
      return;
    }

    if (inTrapSection && !startsNewMajorSection && /^[-*•]/.test(block)) {
      pushSegment("trap", block);
      return;
    }

    inTrapSection = false;
    pushSegment("body", block);
  });

  return segments.length > 0 ? segments : [{ kind: "body", text: content }];
}

export function GuidedTutorSession({
  uid,
  session: initialSession,
  language,
  onBack,
  backLabel = "Tutor Home",
  compactModal = false,
  onPromotedToSyllabus,
  onSessionUpdated,
}: GuidedTutorSessionProps) {
  const { firebaseUser, profile } = useAuth();
  const resolvedStudentName = firebaseUser?.displayName || profile?.displayName || undefined;
  const [dnaModalOpen, setDnaModalOpen] = useState(false);
  const [localLearningProfile, setLocalLearningProfile] = useState<StudentLearningProfile | null>(
    null
  );
  const activeLearningProfile = localLearningProfile || profile?.learningProfile || null;
  const activeStyleMeta = getLearningStyleMeta(activeLearningProfile?.learningStyle);
  const [session, setSession] = useState<TutorSessionMeta>(initialSession);
  const [outline, setOutline] = useState<StudyOutlineSection[]>(initialSession.outline || []);
  const [activeSectionId, setActiveSectionId] = useState<string | null>(
    initialSession.activeSectionId ?? null
  );
  const [activeSubTopicId, setActiveSubTopicId] = useState<string | null>(
    initialSession.activeSubTopicId ?? null
  );
  const [guardTargetSection, setGuardTargetSection] = useState<StudyOutlineSection | null>(null);
  const [examModalMsg, setExamModalMsg] = useState<TutorMessageItem | null>(null);
  const [messages, setMessages] = useState<TutorMessageItem[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(true);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Add-to-outline inline editor state
  const [addingOutline, setAddingOutline] = useState(false);
  const [newOutlineTitle, setNewOutlineTitle] = useState("");
  const [newOutlineSummary, setNewOutlineSummary] = useState("");
  const [savingOutline, setSavingOutline] = useState(false);

  // Tier 2 Contextual Visual Illustrations state
  const [diagramMode, setDiagramMode] = useState<TutorDiagramMode>(() => {
    const raw = initialSession.diagramMode || loadSavedDiagramModeDefault();
    return raw === "off" ? "off" : "auto_expand";
  });
  const [visualPricing, setVisualPricing] = useState({
    enabled: true,
    creditCost: 3,
    proDailyLimit: 8,
  });
  const [generatingVisualKeys, setGeneratingVisualKeys] = useState<Record<string, boolean>>({});
  const [visualErrors, setVisualErrors] = useState<Record<string, string>>({});
  const [visualError, setVisualError] = useState<string | null>(null);
  const [confirmVisualMsg, setConfirmVisualMsg] = useState<TutorMessageItem | null>(null);
  const [skipVisualConfirmChecked, setSkipVisualConfirmChecked] = useState(false);
  const [todayVisualUsed, setTodayVisualUsed] = useState<number>(0);
  const [creditsOverride, setCreditsOverride] = useState<number | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; title: string } | null>(null);
  const autoExpandedIdsRef = useRef<Set<string>>(new Set());
  const autoPaidCountRef = useRef<number>(0);

  const isUnlimitedUser = Boolean(
    profile?.is_unlimited ||
      (profile as unknown as Record<string, unknown> | null)?.ai_unlimited === true
  );
  const userCredits =
    creditsOverride ?? Number(profile?.ai_credits ?? 0) + Number(profile?.org_credits ?? 0);

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
  }, []);
  const [sidebarTab, setSidebarTab] = useState<"outline" | "summary">("outline");
  const [promoting, setPromoting] = useState(false);
  const [promotedNotice, setPromotedNotice] = useState<string | null>(null);
  const [shareGroupOpen, setShareGroupOpen] = useState(false);

  // Audio playback
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [ttsLoadingId, setTtsLoadingId] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Interactive inline mastery check answers per message ID
  const [inlineCheckAnswers, setInlineCheckAnswers] = useState<Record<string, number>>({});

  // Wrap-Up Exit Ticket Modal
  const [wrapOpen, setWrapOpen] = useState(false);
  const [wrapping, setWrapping] = useState(false);
  const [wrapError, setWrapError] = useState<string | null>(null);
  const [wrapRecap, setWrapRecap] = useState("");
  const [wrapTakeaways, setWrapTakeaways] = useState<string[]>([]);
  const [exitQuiz, setExitQuiz] = useState<ExitQuizQuestion[]>([]);
  const [exitAnswers, setExitAnswers] = useState<Record<string, number>>({});
  const [exitSubmitted, setExitSubmitted] = useState(false);

  useEffect(() => {
    setSession(initialSession);
    setOutline(initialSession.outline || []);
    setActiveSectionId(initialSession.activeSectionId ?? null);
    setActiveSubTopicId(initialSession.activeSubTopicId ?? null);
    if (initialSession.diagramMode) {
      setDiagramMode(initialSession.diagramMode);
    }
    autoExpandedIdsRef.current = new Set();
    autoPaidCountRef.current = 0;
  }, [initialSession]);

  useEffect(() => {
    void fetchVisualPricingConfig().then(setVisualPricing);
  }, []);

  const handleChangeDiagramMode = (nextMode: TutorDiagramMode) => {
    setDiagramMode(nextMode);
    void updateSessionDiagramMode(uid, session.id, nextMode);
  };

  useEffect(() => {
    setLoadingMsgs(true);
    const unsub = subscribeSessionMessages(uid, session.id, (msgs) => {
      setMessages(msgs);
      setLoadingMsgs(false);
    });
    void fetchTodayVisualUsage(uid).then(setTodayVisualUsed);
    return () => unsub();
  }, [uid, session.id]);

  const getMessageVisualList = (m: TutorMessageItem): SuggestedVisualMeta[] => {
    if (m.suggestedVisuals && m.suggestedVisuals.length > 0) return m.suggestedVisuals;
    if (m.suggestedVisual) {
      return [
        {
          ...m.suggestedVisual,
          visualPlacement: m.suggestedVisual.visualPlacement || m.visualPlacement || null,
        },
      ];
    }
    return [];
  };

  const resolveSavedImageForVisual = (
    m: TutorMessageItem,
    vis: SuggestedVisualMeta,
    idx: number
  ) => {
    const mapped = m.visualImages?.[vis.conceptKey];
    if (mapped?.imageUrl) {
      return {
        imageUrl: mapped.imageUrl,
        title: mapped.title || vis.title,
        attribution: mapped.attribution || vis.attribution || null,
        fromCache: mapped.fromCache,
      };
    }
    if (idx === 0 && m.imageUrl) {
      return {
        imageUrl: m.imageUrl,
        title: m.visualTitle || vis.title,
        attribution: m.visualAttribution || vis.attribution || null,
        fromCache: m.visualFromCache,
      };
    }
    return null;
  };

  const executeGenerateVisual = async (
    msg: TutorMessageItem,
    targetVisual?: SuggestedVisualMeta
  ) => {
    const vis = targetVisual || msg.suggestedVisual;
    if (!vis) return;
    const genKey = `${msg.id}:${vis.conceptKey}`;
    if (generatingVisualKeys[genKey]) return;
    setGeneratingVisualKeys((prev) => ({ ...prev, [genKey]: true }));
    setVisualErrors((prev) => {
      const next = { ...prev };
      delete next[genKey];
      return next;
    });
    setVisualError(null);
    setConfirmVisualMsg(null);
    try {
      const res = await generateTutorVisualIllustrationCall({
        sessionId: session.id,
        messageId: msg.id,
        conceptKey: vis.conceptKey,
        title: vis.title,
        prompt: vis.prompt,
        subject: session.subject,
        level: session.level,
      });
      if (!res.fromCache) {
        if (isUnlimitedUser) {
          setTodayVisualUsed((prev) => prev + 1);
        } else if (typeof res.remainingCredits === "number") {
          setCreditsOverride(res.remainingCredits);
        }
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : "Could not generate illustration.";
      const cleanErr = raw.replace(/^(INSUFFICIENT_CREDITS|QUOTA_EXCEEDED|GUARDRAIL_LIMIT):\s*/i, "");
      setVisualErrors((prev) => ({ ...prev, [genKey]: cleanErr }));
      setVisualError(cleanErr);
    } finally {
      setGeneratingVisualKeys((prev) => {
        const next = { ...prev };
        delete next[genKey];
        return next;
      });
    }
  };

  const handleRequestVisual = (msg: TutorMessageItem, targetVisual?: SuggestedVisualMeta) => {
    const vis = targetVisual || msg.suggestedVisual;
    if (!vis) return;
    const genKey = `${msg.id}:${vis.conceptKey}`;
    if (generatingVisualKeys[genKey]) return;
    // Free cached or unlimited illustrations generate immediately with zero friction
    if (vis.cached || vis.creditCost <= 0 || isUnlimitedUser) {
      void executeGenerateVisual(msg, vis);
      return;
    }
    if (userCredits < vis.creditCost) {
      setConfirmVisualMsg({ ...msg, suggestedVisual: vis });
      return;
    }
    void executeGenerateVisual(msg, vis);
  };

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, sending]);

  // Progressive Auto-Expand: text arrives first, then all included diagrams in the latest
  // assistant message generate in parallel and expand smoothly inline!
  useEffect(() => {
    if (diagramMode === "off" || loadingMsgs) return;
    const latestAssistant = [...messages]
      .reverse()
      .find((m) => m.sender === "assistant" && getMessageVisualList(m).length > 0);
    if (!latestAssistant) return;

    const list = getMessageVisualList(latestAssistant);
    list.forEach((vis, idx) => {
      const genKey = `${latestAssistant.id}:${vis.conceptKey}`;
      if (autoExpandedIdsRef.current.has(genKey)) return;
      if (resolveSavedImageForVisual(latestAssistant, vis, idx)) {
        autoExpandedIdsRef.current.add(genKey);
        return;
      }
      const isFree = vis.cached || vis.creditCost <= 0 || isUnlimitedUser;
      if (!isFree) {
        if (autoPaidCountRef.current >= 8 || userCredits < vis.creditCost) {
          autoExpandedIdsRef.current.add(genKey);
          return;
        }
        autoPaidCountRef.current += 1;
      }
      autoExpandedIdsRef.current.add(genKey);
      void executeGenerateVisual(latestAssistant, vis);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, diagramMode, loadingMsgs, isUnlimitedUser, userCredits]);

  const sendQuickPrompt = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean || sending) return;
    setSending(true);
    setError(null);
    try {
      const res = await runTutorSessionTurnCall({
        sessionId: session.id,
        action: "chat",
        userMessage: clean,
        studentName: resolvedStudentName,
        language,
        diagramMode,
        learningProfile: activeLearningProfile,
      });
      if (res.outline) setOutline(res.outline);
      if (res.activeSectionId !== undefined) setActiveSectionId(res.activeSectionId);
      if (res.activeSubTopicId !== undefined) setActiveSubTopicId(res.activeSubTopicId);
      onSessionUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send message.");
    } finally {
      setSending(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || sending) return;
    setInput("");
    await sendQuickPrompt(text);
  };

  const handleAddOutlineSection = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = newOutlineTitle.trim();
    if (!cleanTitle || savingOutline) return;
    const newItem: StudyOutlineSection = {
      id: `sec_custom_${Date.now()}`,
      title: cleanTitle,
      summary: newOutlineSummary.trim(),
      completed: false,
    };
    const updated = [...outline, newItem];
    setSavingOutline(true);
    setOutline(updated);
    try {
      await toggleOutlineSectionComplete(uid, session.id, updated);
      setNewOutlineTitle("");
      setNewOutlineSummary("");
      setAddingOutline(false);
      onSessionUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save new outline item.");
    } finally {
      setSavingOutline(false);
    }
  };

  const executeJumpSection = async (sec: StudyOutlineSection) => {
    if (sending) return;
    setGuardTargetSection(null);
    setSending(true);
    setError(null);
    setActiveSectionId(sec.id);
    setActiveSubTopicId(null);
    try {
      const res = await runTutorSessionTurnCall({
        sessionId: session.id,
        action: "jump_section",
        sectionId: sec.id,
        studentName: resolvedStudentName,
        language,
        diagramMode,
        learningProfile: activeLearningProfile,
      });
      if (res.outline) setOutline(res.outline);
      if (res.activeSectionId !== undefined) setActiveSectionId(res.activeSectionId);
      if (res.activeSubTopicId !== undefined) setActiveSubTopicId(res.activeSubTopicId);
      onSessionUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not switch section.");
    } finally {
      setSending(false);
    }
  };

  const handleJumpSection = (sec: StudyOutlineSection) => {
    if (sending) return;
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
    // Completeness Guard: if moving away from an active section that still has unstudied sub-topics, gently ask!
    const currentSec = outline.find((s) => s.id === activeSectionId);
    const hasUncoveredSubs =
      currentSec &&
      currentSec.id !== sec.id &&
      Array.isArray(currentSec.subTopics) &&
      currentSec.subTopics.some((st) => !st.completed);

    if (hasUncoveredSubs) {
      setGuardTargetSection(sec);
      return;
    }
    void executeJumpSection(sec);
  };

  const handleStudySubTopic = async (sec: StudyOutlineSection, sub: StudySubTopic) => {
    if (sending) return;
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
    setGuardTargetSection(null);
    setSending(true);
    setError(null);
    setActiveSectionId(sec.id);
    setActiveSubTopicId(sub.id);
    try {
      const res = await runTutorSessionTurnCall({
        sessionId: session.id,
        action: "study_subtopic",
        sectionId: sec.id,
        subTopicId: sub.id,
        studentName: resolvedStudentName,
        language,
        diagramMode,
        learningProfile: activeLearningProfile,
      });
      if (res.outline) setOutline(res.outline);
      if (res.activeSectionId !== undefined) setActiveSectionId(res.activeSectionId);
      if (res.activeSubTopicId !== undefined) setActiveSubTopicId(res.activeSubTopicId);
      onSessionUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load sub-topic lesson.");
    } finally {
      setSending(false);
    }
  };

  const handleSummarizeRemaining = async (sec: StudyOutlineSection) => {
    if (sending) return;
    setGuardTargetSection(null);
    setSending(true);
    setError(null);
    setActiveSectionId(sec.id);
    setActiveSubTopicId(null);
    try {
      const res = await runTutorSessionTurnCall({
        sessionId: session.id,
        action: "summarize_remaining",
        sectionId: sec.id,
        studentName: resolvedStudentName,
        language,
        diagramMode,
        learningProfile: activeLearningProfile,
      });
      if (res.outline) setOutline(res.outline);
      if (res.activeSectionId !== undefined) setActiveSectionId(res.activeSectionId);
      if (res.activeSubTopicId !== undefined) setActiveSubTopicId(res.activeSubTopicId);
      onSessionUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not cover remaining concepts.");
    } finally {
      setSending(false);
    }
  };

  const handleRemediateGaps = async (missedItems: MissedExamItem[]) => {
    if (sending || missedItems.length === 0) return;
    setSending(true);
    setError(null);
    try {
      const res = await runTutorSessionTurnCall({
        sessionId: session.id,
        action: "remediate_gaps",
        missedItems,
        studentName: resolvedStudentName,
        language,
        diagramMode,
        learningProfile: activeLearningProfile,
      });
      if (res.outline) setOutline(res.outline);
      if (res.activeSectionId !== undefined) setActiveSectionId(res.activeSectionId);
      if (res.activeSubTopicId !== undefined) setActiveSubTopicId(res.activeSubTopicId);
      onSessionUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate targeted explanation.");
    } finally {
      setSending(false);
    }
  };

  const resolveMessageConceptTitle = (msg: TutorMessageItem): string => {
    const sec = outline.find((s) => s.id === (msg.sectionId || activeSectionId));
    if (sec) {
      if (msg.subTopicId && sec.subTopics) {
        const sub = sec.subTopics.find((st) => st.id === msg.subTopicId);
        if (sub) return sub.title;
      }
      if (activeSubTopicId && sec.subTopics) {
        const sub = sec.subTopics.find((st) => st.id === activeSubTopicId);
        if (sub) return sub.title;
      }
      return sec.title;
    }
    return session.topic;
  };

  const handleToggleSubTopicCheckbox = async (secId: string, subId: string) => {
    const updated = outline.map((s) => {
      if (s.id !== secId || !s.subTopics) return s;
      const nextSubs = s.subTopics.map((st) =>
        st.id === subId ? { ...st, completed: !st.completed } : st
      );
      return {
        ...s,
        subTopics: nextSubs,
        completed: nextSubs.every((st) => st.completed) ? true : s.completed,
      };
    });
    setOutline(updated);
    try {
      await toggleOutlineSectionComplete(uid, session.id, updated);
    } catch {
      // non-blocking
    }
  };

  const handleToggleCheckbox = async (secId: string) => {
    const updated = outline.map((s) =>
      s.id === secId ? { ...s, completed: !s.completed } : s
    );
    setOutline(updated);
    try {
      await toggleOutlineSectionComplete(uid, session.id, updated);
    } catch {
      // non-blocking
    }
  };

  const handleWrapUp = async () => {
    setWrapOpen(true);
    setWrapping(true);
    setWrapError(null);
    setExitSubmitted(false);
    setExitAnswers({});
    try {
      const res = await runTutorSessionTurnCall({
        sessionId: session.id,
        action: "wrap_up",
        language,
      });
      setWrapRecap(res.recap || "");
      setWrapTakeaways(res.keyTakeaways || []);
      setExitQuiz(res.exitQuiz || []);
      onSessionUpdated?.();
    } catch (err) {
      setWrapError(err instanceof Error ? err.message : "Could not generate session recap.");
    } finally {
      setWrapping(false);
    }
  };

  const handlePromoteToSyllabus = async () => {
    if (promoting) return;
    setPromoting(true);
    setPromotedNotice(null);
    try {
      const newSylId = await promoteOutlineToSyllabus({
        uid,
        session: { ...session, outline },
      });
      setPromotedNotice("Saved to your Syllabuses!");
      onPromotedToSyllabus?.(newSylId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save as syllabus.");
    } finally {
      setPromoting(false);
    }
  };

  const handleSpeak = async (msg: TutorMessageItem) => {
    if (playingId === msg.id) {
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
      setPlayingId(msg.id);
    };

    if (msg.voiceUrl) {
      playUrl(msg.voiceUrl);
      return;
    }

    setTtsLoadingId(msg.id);
    try {
      const res = await invokeHttpFunction<{ voice_url?: string }>("generateTTS", {
        uid,
        sessionId: session.id,
        text: msg.content.slice(0, 1200),
        language,
      });
      if (res.voice_url) {
        playUrl(res.voice_url);
        return;
      }
    } catch {
      // Fallback below
    } finally {
      setTtsLoadingId(null);
    }

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(msg.content.replace(/[$#*`_]/g, ""));
      utter.onend = () => setPlayingId(null);
      setPlayingId(msg.id);
      window.speechSynthesis.speak(utter);
    }
  };

  const completedSectionsCount = outline.filter((s) => s.completed).length;
  const hasSidebarContent =
    outline.length > 0 || Boolean(session.noteSummary) || session.mode === "free_topic";

  const nextOutlineSection = (() => {
    if (outline.length === 0) return null;
    if (activeSectionId) {
      const idx = outline.findIndex((s) => s.id === activeSectionId);
      if (idx >= 0 && idx + 1 < outline.length) {
        return outline[idx + 1];
      }
    }
    return outline.find((s) => !s.completed && s.id !== activeSectionId) || null;
  })();

  const lastStudyAssistantId = (() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const msg = messages[i];
      const isGreetingMsg =
        msg.isGreeting === true || (i === 0 && msg.sender === "assistant" && msg.isGreeting !== false);
      if (msg.sender === "assistant" && !isGreetingMsg && !msg.isRecap) {
        return msg.id;
      }
    }
    return null;
  })();

  const exitScore = exitQuiz.reduce(
    (sum, q) => sum + (exitAnswers[q.id] === q.correctIndex ? 1 : 0),
    0
  );

  return (
    <div className="space-y-3">
      {/* Slim Active Session Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border bg-card px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1 rounded-xl border bg-background px-2.5 py-1.5 text-xs font-bold hover:border-brand"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> {backLabel}
          </button>

          {hasSidebarContent && (
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold ${
                sidebarOpen
                  ? "border-brand/40 bg-brand/10 text-brand"
                  : "bg-background text-muted-foreground hover:text-foreground"
              }`}
            >
              <PanelLeft className="h-3.5 w-3.5" /> Outline
            </button>
          )}

          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-extrabold">{session.topic}</span>
              <span className="rounded-md bg-brand/10 px-2 py-0.5 text-xs font-bold text-brand">
                {session.mode === "upload_note"
                  ? "Note Tutor"
                  : session.mode === "voice"
                    ? "Voice Transcript"
                    : "Open Tutor"}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              {session.subject} · {session.level}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {visualPricing.enabled && (
            <DiagramModeHeaderPill
              mode={diagramMode}
              creditCost={visualPricing.creditCost}
              onChangeMode={handleChangeDiagramMode}
            />
          )}
          <button
            type="button"
            onClick={() => setDnaModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3 py-1.5 text-xs font-bold hover:border-brand"
            title="Calibrate your Learning Style DNA for this tutor session"
          >
            <Compass className="h-3.5 w-3.5 text-brand" />
            {activeStyleMeta ? activeStyleMeta.shortLabel : "Learning DNA"}
          </button>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() =>
                exportTutorSessionToPdf({
                  title: session.topic,
                  subject: session.subject,
                  level: session.level,
                  subtopics: outline.map((s) => s.title),
                  messages: messages
                    .filter((m) => m.sender === "user" || m.sender === "assistant")
                    .map((m) => {
                      const visList = getMessageVisualList(m);
                      const diagrams = visList.map((v, idx) => {
                        const saved = resolveSavedImageForVisual(m, v, idx);
                        return {
                          imageUrl: saved?.imageUrl || v.cachedImageUrl || null,
                          visualTitle: saved?.title || v.title,
                          visualAttribution: saved?.attribution || v.attribution || null,
                          visualPlacement: v.visualPlacement || m.visualPlacement || null,
                          suggestedVisualTitle: v.title,
                        };
                      });
                      return {
                        sender: m.sender === "user" ? ("user" as const) : ("assistant" as const),
                        content: m.content,
                        imageUrl: m.imageUrl || m.suggestedVisual?.cachedImageUrl || null,
                        visualTitle: m.visualTitle || m.suggestedVisual?.title || null,
                        visualAttribution: m.visualAttribution || null,
                        visualPlacement: m.visualPlacement || null,
                        suggestedVisualTitle: m.suggestedVisual?.title || null,
                        ...(diagrams.length > 0 ? { diagrams } : {}),
                      };
                    }),
                })
              }
              className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3 py-1.5 text-xs font-bold hover:border-brand"
              title="Export this tutor session to PDF"
            >
              <Download className="h-3.5 w-3.5 text-brand" /> Export PDF
            </button>
          )}

          {outline.length > 0 && (
            <button
              type="button"
              disabled={promoting}
              onClick={handlePromoteToSyllabus}
              className="hidden items-center gap-1.5 rounded-xl border bg-background px-3 py-1.5 text-xs font-bold hover:border-brand sm:inline-flex"
              title="Save this study outline into your tracked Syllabuses"
            >
              <BookMarked className="h-3.5 w-3.5 text-brand" />
              {promotedNotice || (promoting ? "Saving..." : "Save as Syllabus")}
            </button>
          )}

          <button
            type="button"
            onClick={() => setShareGroupOpen(true)}
            className="hidden items-center gap-1.5 rounded-xl border bg-background px-3 py-1.5 text-xs font-bold hover:border-brand md:inline-flex"
            title="Share this AI Tutor outline & topic with your Study Group"
          >
            <Users className="h-3.5 w-3.5 text-brand" /> Share to Group
          </button>

          {/* Compact mobile/tablet overflow menu for Save as Syllabus & Share to Group */}
          <div className="relative md:hidden">
            <button
              type="button"
              onClick={() => setMobileMoreOpen((v) => !v)}
              aria-label="More session actions"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border bg-background text-muted-foreground hover:border-brand hover:text-foreground"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
            {mobileMoreOpen && (
              <div className="absolute right-0 z-40 mt-1.5 w-48 space-y-1 rounded-xl border bg-card p-1.5 shadow-xl">
                {outline.length > 0 && (
                  <button
                    type="button"
                    disabled={promoting}
                    onClick={() => {
                      setMobileMoreOpen(false);
                      void handlePromoteToSyllabus();
                    }}
                    className="flex min-h-[40px] w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-bold hover:bg-muted"
                  >
                    <BookMarked className="h-3.5 w-3.5 text-brand" />
                    {promotedNotice || (promoting ? "Saving..." : "Save as Syllabus")}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMobileMoreOpen(false);
                    setShareGroupOpen(true);
                  }}
                  className="flex min-h-[40px] w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-bold hover:bg-muted"
                >
                  <Users className="h-3.5 w-3.5 text-brand" /> Share to Group
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleWrapUp}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
          >
            <Award className="h-3.5 w-3.5" /> Finish &amp; Recap
          </button>
        </div>
      </div>

      {/* Main Split Workspace (Compact 3-col outline -> Wide 9-col tutor display) */}
      <div className="grid gap-3 lg:grid-cols-12">
        {/* Collapsible Interactive Study Outline & Note Summary Rail */}
        {hasSidebarContent && sidebarOpen && (
          <div
            className={`flex min-w-0 flex-col rounded-2xl border bg-card p-3.5 lg:col-span-3 ${
              compactModal
                ? "max-h-[52dvh] lg:max-h-[66vh]"
                : "max-h-[55dvh] lg:max-h-none lg:h-[calc(100vh-185px)] lg:min-h-[660px]"
            }`}
          >
            {session.noteSummary && outline.length > 0 ? (
              <div className="mb-3 inline-flex rounded-xl border bg-background p-0.5 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setSidebarTab("outline")}
                  className={`flex-1 rounded-lg px-2.5 py-1.5 ${
                    sidebarTab === "outline" ? "bg-brand text-white" : "text-muted-foreground"
                  }`}
                >
                  <ListChecks className="mr-1 inline h-3.5 w-3.5" /> Outline ({completedSectionsCount}/
                  {outline.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarTab("summary")}
                  className={`flex-1 rounded-lg px-2.5 py-1.5 ${
                    sidebarTab === "summary" ? "bg-brand text-white" : "text-muted-foreground"
                  }`}
                >
                  <FileText className="mr-1 inline h-3.5 w-3.5" /> Note Summary
                </button>
              </div>
            ) : (
              <div className="mb-3 flex items-center justify-between text-xs font-bold">
                <span className="flex items-center gap-1.5">
                  <ListChecks className="h-4 w-4 text-brand" /> Study Outline
                </span>
                <span className="text-emerald-600 dark:text-emerald-400">
                  {completedSectionsCount}/{outline.length} done
                </span>
              </div>
            )}

            <div className="flex-1 overflow-y-auto pr-1">
              {sidebarTab === "summary" && session.noteSummary ? (
                <div className="rounded-xl border bg-background p-3 text-xs">
                  {session.fileName && (
                    <p className="mb-2 text-xs font-bold text-brand">
                      Source: {session.fileName}
                    </p>
                  )}
                  <MathMarkdown content={session.noteSummary} />
                </div>
              ) : (
                <div className="space-y-2">
                  {outline.map((sec, idx) => {
                    const isActive = activeSectionId === sec.id;
                    const subs = sec.subTopics || [];
                    const subsDoneCount = subs.filter((st) => st.completed).length;

                    return (
                      <div
                        key={sec.id}
                        className={`rounded-xl border p-2.5 transition ${
                          isActive
                            ? "border-brand bg-brand/10"
                            : "bg-background hover:border-brand/40"
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          <button
                            type="button"
                            onClick={() => handleToggleCheckbox(sec.id)}
                            className="mt-0.5 shrink-0"
                            title="Mark section complete"
                          >
                            {sec.completed ? (
                              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                            ) : (
                              <Circle className="h-4 w-4 text-muted-foreground" />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={sending}
                            onClick={() => handleJumpSection(sec)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <p className="text-xs font-bold leading-snug">
                                {idx + 1}. {sec.title}
                              </p>
                              {subs.length > 0 && (
                                <span
                                  className={`shrink-0 rounded-md px-1.5 py-0.5 text-xs font-bold ${
                                    subsDoneCount === subs.length
                                      ? "bg-emerald-500/15 text-emerald-500"
                                      : "bg-brand/15 text-brand"
                                  }`}
                                >
                                  {subsDoneCount}/{subs.length}
                                </span>
                              )}
                            </div>
                            {sec.summary && (
                              <p className="mt-0.5 text-xs text-muted-foreground">
                                {sec.summary}
                              </p>
                            )}
                          </button>
                        </div>

                        {/* Nested Tracked Sub-Topics (1a, 1b, 1c...) */}
                        {subs.length > 0 && (
                          <div className="mt-2 ml-4 space-y-1 border-l border-brand/25 pl-2.5">
                            {subs.map((sub, sIdx) => {
                              const letter = String.fromCharCode(97 + (sIdx % 26));
                              const isSubActive = activeSubTopicId === sub.id;
                              return (
                                <div
                                  key={sub.id}
                                  className={`flex items-start gap-1.5 rounded-lg px-2 py-1.5 transition ${
                                    isSubActive
                                      ? "bg-brand/15 text-brand"
                                      : "hover:bg-muted/60"
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => void handleToggleSubTopicCheckbox(sec.id, sub.id)}
                                    className="mt-0.5 shrink-0"
                                    title="Toggle concept covered"
                                  >
                                    {sub.completed ? (
                                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                                    ) : (
                                      <Circle className="h-3.5 w-3.5 text-muted-foreground/70" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={sending}
                                    onClick={() => void handleStudySubTopic(sec, sub)}
                                    className="min-w-0 flex-1 text-left"
                                  >
                                    <p
                                      className={`text-xs font-semibold leading-snug ${
                                        sub.completed && !isSubActive
                                          ? "text-muted-foreground"
                                          : "text-foreground"
                                      }`}
                                    >
                                      <span className="font-extrabold text-brand">
                                        {idx + 1}
                                        {letter}.
                                      </span>{" "}
                                      {sub.title}
                                    </p>
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {/* Add Custom Topic to Study Outline */}
                  {addingOutline ? (
                    <form
                      onSubmit={handleAddOutlineSection}
                      className="space-y-2 rounded-xl border border-brand/40 bg-brand/5 p-3"
                    >
                      <p className="text-xs font-extrabold text-brand">
                        Add to Study Outline
                      </p>
                      <input
                        value={newOutlineTitle}
                        onChange={(e) => setNewOutlineTitle(e.target.value)}
                        placeholder="Sub-topic title (e.g. Quantum Numbers)"
                        autoFocus
                        className="w-full rounded-lg border bg-background px-2.5 py-1.5 text-xs focus:outline-none focus:border-brand"
                      />
                      <input
                        value={newOutlineSummary}
                        onChange={(e) => setNewOutlineSummary(e.target.value)}
                        placeholder="Optional focus note..."
                        className="w-full rounded-lg border bg-background px-2.5 py-1.5 text-xs focus:outline-none focus:border-brand"
                      />
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setAddingOutline(false);
                            setNewOutlineTitle("");
                            setNewOutlineSummary("");
                          }}
                          className="rounded-lg border px-2.5 py-1 text-xs font-bold text-muted-foreground hover:text-foreground"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={savingOutline || !newOutlineTitle.trim()}
                          className="inline-flex items-center gap-1 rounded-lg bg-brand px-2.5 py-1 text-xs font-bold text-white disabled:opacity-40"
                        >
                          {savingOutline ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Plus className="h-3 w-3" />
                          )}
                          Add
                        </button>
                      </div>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAddingOutline(true)}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-brand/40 bg-brand/5 px-3 py-2 text-xs font-bold text-brand transition hover:border-brand hover:bg-brand/10"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add to Outline
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Chain-of-Conversation Chat Stream */}
        <div
          className={`flex min-w-0 flex-col rounded-2xl border bg-card ${
            compactModal
              ? "h-[66vh]"
              : "h-[calc(100dvh-230px)] min-h-[420px] lg:h-[calc(100vh-185px)] lg:min-h-[660px]"
          } ${hasSidebarContent && sidebarOpen ? "lg:col-span-9" : "lg:col-span-12"}`}
        >
          <div className="flex-1 space-y-3.5 overflow-y-auto p-3.5 sm:p-5">
            {loadingMsgs ? (
              <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-brand" /> Loading conversation
                history...
              </div>
            ) : messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-xs text-muted-foreground">
                <Target className="mb-2 h-6 w-6 text-brand" />
                Ask your first question below to continue studying <strong>{session.topic}</strong>.
              </div>
            ) : (
              messages.map((m, idx) => {
                const isOpeningGreeting =
                  m.isGreeting === true ||
                  (idx === 0 && m.sender === "assistant" && m.isGreeting !== false);
                const showStudyActions =
                  m.sender === "assistant" && !isOpeningGreeting && !m.isRecap;
                const isLatestStudyResponse = m.id === lastStudyAssistantId;

                return (
                  <div
                    key={m.id}
                    className={`flex min-w-0 ${m.sender === "user" ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`min-w-0 overflow-hidden rounded-2xl px-3.5 py-3 text-sm sm:px-4 ${
                        m.sender === "user"
                          ? "max-w-[85%] bg-brand text-white"
                          : isOpeningGreeting
                            ? "w-full border border-brand/35 bg-brand-light/40 text-foreground"
                            : "w-full border bg-background text-foreground"
                      }`}
                    >
                      {m.sender === "assistant" ? (
                        <>
                          {isOpeningGreeting && (
                            <div className="mb-2.5 flex items-center gap-2 border-b border-brand/20 pb-2">
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand/15 px-2.5 py-0.5 text-xs font-extrabold text-brand">
                                <Compass className="h-3 w-3" /> Akeko AI · Session Orientation
                              </span>
                            </div>
                          )}

                          {showStudyActions ? (
                            <div className="space-y-3">
                              {(() => {
                                const segs = segmentStudyResponse(m.content);
                                const visList = getMessageVisualList(m);
                                const hasSavedOnly = visList.length === 0 && Boolean(m.imageUrl);
                                const firstBodyIdx = segs.findIndex((s) => s.kind === "body");

                                const renderDiagramSlot = (
                                  vis: SuggestedVisualMeta,
                                  idx: number
                                ) => {
                                  const saved = resolveSavedImageForVisual(m, vis, idx);
                                  const genKey = `${m.id}:${vis.conceptKey}`;
                                  return (
                                    <InlineDiagramSlot
                                      key={genKey}
                                      title={saved?.title || vis.title || "Educational Illustration"}
                                      imageUrl={saved?.imageUrl || null}
                                      suggestedVisual={vis}
                                      attribution={saved?.attribution || vis.attribution || null}
                                      fromCache={saved?.fromCache}
                                      isGenerating={Boolean(generatingVisualKeys[genKey])}
                                      error={visualErrors[genKey] || null}
                                      isUnlimitedUser={isUnlimitedUser}
                                      userCredits={userCredits}
                                      todayVisualUsed={todayVisualUsed}
                                      defaultExpanded={Boolean(
                                        saved?.imageUrl || generatingVisualKeys[genKey]
                                      )}
                                      onViewOrGenerate={() => handleRequestVisual(m, vis)}
                                      onZoom={(url, title) => setLightboxImage({ url, title })}
                                    />
                                  );
                                };

                                const savedOnlySlot = hasSavedOnly ? (
                                  <InlineDiagramSlot
                                    title={m.visualTitle || "Educational Illustration"}
                                    imageUrl={m.imageUrl}
                                    attribution={m.visualAttribution}
                                    fromCache={m.visualFromCache}
                                    defaultExpanded
                                    onViewOrGenerate={() => {}}
                                    onZoom={(url, title) => setLightboxImage({ url, title })}
                                  />
                                ) : null;

                                return (
                                  <>
                                    {segs.map((seg, sIdx) => {
                                      if (seg.kind === "trap") {
                                        return (
                                          <div
                                            key={sIdx}
                                            className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3"
                                          >
                                            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-extrabold text-amber-700 dark:text-amber-300">
                                              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                              Common Exam Traps
                                            </div>
                                            <div className="text-xs leading-relaxed text-foreground">
                                              <MathMarkdown content={seg.text} />
                                            </div>
                                          </div>
                                        );
                                      }
                                      if (seg.kind === "closing") {
                                        return (
                                          <div
                                            key={sIdx}
                                            className="flex items-start gap-2 border-t border-border/60 pt-3 text-xs italic text-muted-foreground"
                                          >
                                            <MessageCircleQuestion className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand dark:text-[#58b4ff]" />
                                            <div className="leading-relaxed">
                                              <MathMarkdown
                                                content={seg.text}
                                                className="[&_p]:my-0 text-xs text-muted-foreground"
                                              />
                                            </div>
                                          </div>
                                        );
                                      }
                                      if (sIdx === firstBodyIdx && visList.length > 0) {
                                        const interleaved = interleaveMarkdownWithVisuals(
                                          seg.text,
                                          visList
                                        );
                                        return (
                                          <div key={sIdx} className="space-y-3">
                                            {interleaved.map((chunk, cIdx) =>
                                              chunk.kind === "markdown" ? (
                                                <MathMarkdown
                                                  key={`md_${cIdx}`}
                                                  content={chunk.text}
                                                />
                                              ) : (
                                                renderDiagramSlot(chunk.visual, chunk.visualIndex)
                                              )
                                            )}
                                          </div>
                                        );
                                      }
                                      if (sIdx === firstBodyIdx && savedOnlySlot) {
                                        return (
                                          <div key={sIdx} className="space-y-3">
                                            <MathMarkdown content={seg.text} />
                                            {savedOnlySlot}
                                          </div>
                                        );
                                      }
                                      return <MathMarkdown key={sIdx} content={seg.text} />;
                                    })}
                                    {firstBodyIdx === -1 &&
                                      visList.map((v, idx) => renderDiagramSlot(v, idx))}
                                    {firstBodyIdx === -1 && savedOnlySlot}
                                  </>
                                );
                              })()}
                            </div>
                          ) : (
                            <MathMarkdown content={m.content} />
                          )}

                          {/* INTERACTIVE INLINE MASTERY CHECK (ACTIVE RECALL) */}
                          {showStudyActions && m.masteryCheck && (() => {
                            const mc = m.masteryCheck;
                            const picked = inlineCheckAnswers[m.id];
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
                                        optStyle = "border-border/60 bg-background/50 text-muted-foreground opacity-70";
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
                                            [m.id]: optIdx,
                                          }));
                                          void recordInlineMasteryCheckResult(uid, {
                                            subject: session.subject,
                                            topic: session.topic,
                                            conceptTag: mc.conceptTag,
                                            correct: optIdx === mc.correctIndex,
                                          });
                                        }}
                                        className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors ${optStyle}`}
                                      >
                                        <span className="mt-0.5 shrink-0 font-bold">{letter}.</span>
                                        <span className="min-w-0 flex-1">
                                          <MathMarkdown content={opt} className="[&_p]:my-0 text-xs" />
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>

                                {hasAnswered && (
                                  <div
                                    className={`mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs ${
                                      isRight
                                        ? "bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
                                        : "bg-red-500/10 text-red-800 dark:text-red-200"
                                    }`}
                                  >
                                    <div className="min-w-0 flex-1">
                                      <span className="font-bold">
                                        {isRight ? "Correct! " : "Not quite. "}
                                      </span>
                                      <MathMarkdown
                                        content={mc.explanation}
                                        className="inline [&_p]:my-0 [&_p]:inline text-xs"
                                      />
                                    </div>
                                    {!isRight && (
                                      <button
                                        type="button"
                                        disabled={sending}
                                        onClick={() =>
                                          void sendQuickPrompt(
                                            `I missed the mastery check on "${mc.conceptTag || session.topic}" (I picked "${mc.options[picked]}" instead of "${mc.options[mc.correctIndex]}"). Please explain why the correct answer works in a clearer way.`
                                          )
                                        }
                                        className="shrink-0 rounded-md bg-brand px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-brand-dark"
                                      >
                                        Clarify This
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })()}

                          {/* TRACKED SUB-TOPIC CONCEPT CHECKPOINT CHIPS (ONLY ON LATEST STUDY RESPONSE) */}
                          {showStudyActions &&
                            isLatestStudyResponse &&
                            (() => {
                              const secForMsg =
                                outline.find((s) => s.id === (m.sectionId || activeSectionId)) ||
                                null;
                              const secIdx = secForMsg
                                ? outline.findIndex((s) => s.id === secForMsg.id)
                                : -1;
                              const subs = secForMsg?.subTopics || [];
                              if (!secForMsg || subs.length === 0) return null;

                              const coveredCount = subs.filter((st) => st.completed).length;
                              const remainingSubs = subs.filter((st) => !st.completed);

                              return (
                                <div
                                  className={`mt-3 rounded-xl border border-brand/25 bg-card/70 p-3 ${
                                    sidebarOpen ? "lg:hidden" : ""
                                  }`}
                                >
                                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-xs font-extrabold text-brand">
                                      Section {secIdx + 1} Key Concepts · {coveredCount}/
                                      {subs.length} Explored
                                    </span>
                                    {remainingSubs.length >= 2 && (
                                      <button
                                        type="button"
                                        disabled={sending}
                                        onClick={() => void handleSummarizeRemaining(secForMsg)}
                                        className="rounded-lg bg-brand/10 px-2 py-0.5 text-xs font-bold text-brand transition hover:bg-brand hover:text-white disabled:opacity-40"
                                      >
                                        Cover Remaining {remainingSubs.length} Together
                                      </button>
                                    )}
                                  </div>
                                  <div className="flex flex-wrap gap-1.5">
                                    {subs.map((sub, sIdx) => {
                                      const letter = String.fromCharCode(97 + (sIdx % 26));
                                      return (
                                        <button
                                          key={sub.id}
                                          type="button"
                                          disabled={sending}
                                          onClick={() => void handleStudySubTopic(secForMsg, sub)}
                                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold transition disabled:opacity-40 ${
                                            sub.completed
                                              ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                              : "border-brand/40 bg-brand/10 text-foreground hover:border-brand hover:bg-brand hover:text-white"
                                          }`}
                                          title={sub.summary || `Study ${sub.title} in depth`}
                                        >
                                          {sub.completed ? (
                                            <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                                          ) : (
                                            <Circle className="h-3 w-3 text-brand" />
                                          )}
                                          <span>
                                            {secIdx + 1}
                                            {letter}. {sub.title}
                                          </span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })()}

                          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t pt-2">
                            <button
                              type="button"
                              onClick={() => handleSpeak(m)}
                              disabled={ttsLoadingId === m.id}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
                            >
                              {ttsLoadingId === m.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : playingId === m.id ? (
                                <Pause className="h-3 w-3 text-brand" />
                              ) : (
                                <Volume2 className="h-3 w-3 text-brand" />
                              )}
                              {playingId === m.id ? "Stop" : "Listen"}
                            </button>

                            {showStudyActions && (
                              <>
                                <button
                                  type="button"
                                  disabled={sending}
                                  onClick={() =>
                                    void sendQuickPrompt(
                                      "Explain what you just taught in a simpler way using a vivid everyday real-life analogy."
                                    )
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg border bg-card px-2.5 py-1 text-xs font-semibold text-foreground/90 transition hover:border-brand hover:text-brand disabled:opacity-40"
                                >
                                  <Lightbulb className="h-3 w-3 text-amber-500" /> Simpler Analogy
                                </button>
                                <button
                                  type="button"
                                  disabled={sending}
                                  onClick={() =>
                                    void sendQuickPrompt(
                                      "Give me 2 more fully worked step-by-step examples (with calculations, tables, or code where applicable) on what we just covered."
                                    )
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg border bg-card px-2.5 py-1 text-xs font-semibold text-foreground/90 transition hover:border-brand hover:text-brand disabled:opacity-40"
                                >
                                  <Layers className="h-3 w-3 text-emerald-500" /> More Examples
                                </button>
                                <button
                                  type="button"
                                  disabled={sending}
                                  onClick={() => setExamModalMsg(m)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-purple-500/35 bg-purple-500/10 px-2.5 py-1 text-xs font-bold text-purple-700 transition hover:bg-purple-600 hover:text-white dark:text-purple-300 disabled:opacity-40"
                                  title="Practice exam-style questions on this lesson"
                                >
                                  <GraduationCap className="h-3 w-3" /> Exam Questions
                                </button>

                                {isLatestStudyResponse &&
                                  (() => {
                                    const activeSec =
                                      outline.find((s) => s.id === activeSectionId) || null;
                                    const activeSecIdx = activeSec
                                      ? outline.findIndex((s) => s.id === activeSec.id)
                                      : -1;
                                    const nextSubIdx = activeSec?.subTopics
                                      ? activeSec.subTopics.findIndex((st) => !st.completed)
                                      : -1;

                                    if (activeSec && activeSec.subTopics && nextSubIdx >= 0) {
                                      const nextSub = activeSec.subTopics[nextSubIdx];
                                      const letter = String.fromCharCode(97 + (nextSubIdx % 26));
                                      return (
                                        <button
                                          type="button"
                                          disabled={sending}
                                          onClick={() => void handleStudySubTopic(activeSec, nextSub)}
                                          className="ml-auto inline-flex max-w-full items-center gap-1 rounded-lg bg-brand px-2.5 py-1.5 text-xs font-bold text-white transition hover:opacity-90 disabled:opacity-40"
                                        >
                                          <span className="truncate">
                                            Next Concept ({activeSecIdx + 1}
                                            {letter}): {nextSub.title}
                                          </span>
                                          <ArrowRight className="h-3 w-3 shrink-0" />
                                        </button>
                                      );
                                    }

                                    if (nextOutlineSection) {
                                      return (
                                        <button
                                          type="button"
                                          disabled={sending}
                                          onClick={() => handleJumpSection(nextOutlineSection)}
                                          className="ml-auto inline-flex max-w-full items-center gap-1 rounded-lg bg-brand/15 px-2.5 py-1.5 text-xs font-bold text-brand transition hover:bg-brand hover:text-white disabled:opacity-40"
                                        >
                                          <span className="truncate">
                                            Next Section: {nextOutlineSection.title}
                                          </span>
                                          <ArrowRight className="h-3 w-3 shrink-0" />
                                        </button>
                                      );
                                    }
                                    return null;
                                  })()}
                              </>
                            )}
                          </div>
                        </>
                      ) : (
                        <p className="whitespace-pre-wrap text-xs font-medium leading-relaxed">
                          {m.content}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {sending && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-brand" /> Akeko Tutor is
                responding...
              </div>
            )}
            {(error || visualError) && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
                <span>{visualError || error}</span>
                {visualError &&
                  /(insufficient|not enough|need \d+ ai credit|exhausted|top up|daily .*limit|upgrade your plan|reset)/i.test(
                    visualError
                  ) && (
                    <Link
                      href="/credits"
                      className="inline-flex items-center gap-1 rounded-lg bg-brand px-2.5 py-1 text-xs font-extrabold text-white hover:bg-brand"
                    >
                      <Zap className="h-3 w-3" />{" "}
                      {/(upgrade your plan|daily .*limit|reset)/i.test(visualError)
                        ? "Upgrade Plan"
                        : "Top Up Credits"}
                    </Link>
                  )}
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          <form onSubmit={handleSendMessage} className="flex items-center gap-2 border-t p-3">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={`Continue studying "${session.topic}" — AI remembers this entire session...`}
              className="flex-1 rounded-xl border bg-background px-3.5 py-2.5 text-xs focus:outline-none focus:border-brand"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold text-white disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      </div>

      {/* CONTEXTUAL EXAM QUESTIONS POPUP (DIRECT + APPLIED + THEORY + GAP REMEDIATION) */}
      {examModalMsg &&
        (() => {
          const activeSec = outline.find((s) => s.id === activeSectionId) || null;
          const nextSub = activeSec?.subTopics?.find((st) => !st.completed) || null;
          const continueLabel = nextSub
            ? `Next Concept: ${nextSub.title}`
            : nextOutlineSection
              ? `Next Section: ${nextOutlineSection.title}`
              : undefined;

          return (
            <ExamQuestionsModal
              open={Boolean(examModalMsg)}
              uid={uid}
              sessionId={session.id}
              messageId={examModalMsg.id}
              subject={session.subject}
              topic={session.topic}
              level={session.level}
              conceptTitle={resolveMessageConceptTitle(examModalMsg)}
              responseExcerpt={examModalMsg.content}
              language={language}
              nextActionLabel={continueLabel}
              onClose={() => setExamModalMsg(null)}
              onPassed={() => {
                // Auto-mark active sub-topic complete on exam verification!
                if (activeSectionId && activeSubTopicId) {
                  const sec = outline.find((s) => s.id === activeSectionId);
                  const sub = sec?.subTopics?.find((st) => st.id === activeSubTopicId);
                  if (sub && !sub.completed) {
                    void handleToggleSubTopicCheckbox(activeSectionId, activeSubTopicId);
                  }
                }
              }}
              onContinueNext={
                nextSub && activeSec
                  ? () => void handleStudySubTopic(activeSec, nextSub)
                  : nextOutlineSection
                    ? () => handleJumpSection(nextOutlineSection)
                    : undefined
              }
              onRemediateGaps={(missedItems) => void handleRemediateGaps(missedItems)}
            />
          );
        })()}

      {/* COMPLETENESS GUARD MODAL (PREVENTS ACCIDENTALLY SKIPPING UNCOVERED SUB-TOPICS) */}
      {guardTargetSection &&
        (() => {
          const currentSec = outline.find((s) => s.id === activeSectionId);
          if (!currentSec || !currentSec.subTopics) return null;
          const currentSecIdx = outline.findIndex((s) => s.id === currentSec.id);
          const uncovered = currentSec.subTopics.filter((st) => !st.completed);
          const coveredCount = currentSec.subTopics.length - uncovered.length;
          const nextSub = uncovered[0];
          const nextSubIdx = nextSub
            ? currentSec.subTopics.findIndex((st) => st.id === nextSub.id)
            : -1;
          const nextLetter =
            nextSubIdx >= 0 ? String.fromCharCode(97 + (nextSubIdx % 26)) : "";

          return (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
              <div className="w-full max-w-md overflow-hidden rounded-2xl border bg-card shadow-2xl">
                <div className="flex items-center justify-between border-b px-5 py-3.5">
                  <div>
                    <h3 className="font-heading text-sm font-extrabold">
                      {uncovered.length} Key Concept{uncovered.length === 1 ? "" : "s"} Left in
                      Section {currentSecIdx + 1}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      You&apos;ve explored {coveredCount}/{currentSec.subTopics.length} concepts in{" "}
                      <strong>{currentSec.title}</strong>.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setGuardTargetSection(null)}
                    className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="space-y-3 p-5 text-xs">
                  <div className="rounded-xl border bg-background p-3">
                    <p className="mb-1.5 text-xs font-bold text-muted-foreground">
                      Not yet explored in depth:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {uncovered.map((st) => (
                        <span
                          key={st.id}
                          className="rounded-md border border-brand/30 bg-brand/10 px-2 py-0.5 text-xs font-bold text-brand"
                        >
                          {st.title}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    {nextSub && (
                      <button
                        type="button"
                        onClick={() => void handleStudySubTopic(currentSec, nextSub)}
                        className="bg-brand hover:bg-brand-dark transition-colors flex w-full items-center justify-between rounded-xl px-4 py-2.5 text-left text-xs font-extrabold text-white"
                      >
                        <span>
                          Continue Next Concept ({currentSecIdx + 1}
                          {nextLetter}): {nextSub.title}
                        </span>
                        <ArrowRight className="h-4 w-4 shrink-0" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => void handleSummarizeRemaining(currentSec)}
                      className="flex w-full items-center justify-between rounded-xl border border-brand/40 bg-brand/10 px-4 py-2 text-left text-xs font-bold text-brand hover:bg-brand hover:text-white"
                    >
                      <span>
                        Quick-Cover All {uncovered.length} Remaining Concept
                        {uncovered.length === 1 ? "" : "s"} Together
                      </span>
                      <Target className="h-3.5 w-3.5 shrink-0" />
                    </button>

                    <button
                      type="button"
                      onClick={() => void executeJumpSection(guardTargetSection)}
                      className="flex w-full items-center justify-center rounded-xl border px-4 py-2 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      Skip for now &amp; move to &ldquo;{guardTargetSection.title}&rdquo; →
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

      {/* TIER 2 TRANSPARENT CREDIT CONSUMPTION CONFIRMATION DIALOG */}
      {confirmVisualMsg && confirmVisualMsg.suggestedVisual && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
          <div className="w-full max-w-md overflow-hidden rounded-2xl border bg-card shadow-2xl">
            <div className="flex items-center justify-between border-b px-5 py-3.5">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand/15 text-brand">
                  <ImageIcon className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-heading text-sm font-extrabold">
                    Generate HD Textbook Illustration
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {confirmVisualMsg.suggestedVisual.title}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmVisualMsg(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3.5 p-5 text-xs">
              <p className="leading-relaxed text-muted-foreground">
                High-detail AI textbook illustrations use specialized image models and consume more
                compute than standard text &amp; inline SVG diagrams (which remain free). Once
                created, this visual is saved to the Akeko Visual Library so you can view it anytime
                for free.
              </p>

              {isUnlimitedUser ? (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-emerald-800 dark:text-emerald-200">
                  <p className="font-bold">Included in your Pro / Unlimited Plan</p>
                  <p className="mt-0.5 text-xs">
                    Daily fair-use allowance:{" "}
                    <strong>
                      {Math.max(
                        0,
                        (confirmVisualMsg.suggestedVisual.proDailyLimit ?? 8) - todayVisualUsed
                      )}{" "}
                      of {confirmVisualMsg.suggestedVisual.proDailyLimit ?? 8}
                    </strong>{" "}
                    HD illustrations remaining today.
                  </p>
                </div>
              ) : (
                <div className="space-y-1.5 rounded-xl border bg-background p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Illustration Cost</span>
                    <span className="font-extrabold text-brand">
                      {confirmVisualMsg.suggestedVisual.creditCost} AI Credits
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Your Current Balance</span>
                    <span className="font-bold">{userCredits} AI Credits</span>
                  </div>
                  <div className="flex items-center justify-between border-t pt-1.5">
                    <span className="text-muted-foreground">Balance After</span>
                    <span
                      className={`font-extrabold ${
                        userCredits < confirmVisualMsg.suggestedVisual.creditCost
                          ? "text-rose-500"
                          : "text-emerald-500"
                      }`}
                    >
                      {userCredits < confirmVisualMsg.suggestedVisual.creditCost
                        ? "Insufficient Credits"
                        : `${userCredits - confirmVisualMsg.suggestedVisual.creditCost} AI Credits`}
                    </span>
                  </div>
                </div>
              )}

              {(isUnlimitedUser || userCredits >= confirmVisualMsg.suggestedVisual.creditCost) && (
                <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={skipVisualConfirmChecked}
                    onChange={(e) => setSkipVisualConfirmChecked(e.target.checked)}
                    className="rounded border"
                  />
                  Don&apos;t show this credit confirmation again
                </label>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setConfirmVisualMsg(null)}
                  className="rounded-xl border px-3.5 py-2 text-xs font-bold"
                >
                  Cancel
                </button>
                {!isUnlimitedUser && userCredits < confirmVisualMsg.suggestedVisual.creditCost ? (
                  <Link
                    href="/credits"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-extrabold text-white hover:bg-brand"
                  >
                    <Zap className="h-3.5 w-3.5" /> Top Up Credits →
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (skipVisualConfirmChecked && typeof window !== "undefined") {
                        window.localStorage.setItem("akeko_skip_visual_confirm", "1");
                      }
                      void executeGenerateVisual(confirmVisualMsg);
                    }}
                    className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-white"
                  >
                    <Target className="h-3.5 w-3.5" />
                    {isUnlimitedUser
                      ? "Generate HD Illustration"
                      : `Confirm & Use ${confirmVisualMsg.suggestedVisual.creditCost} Credits`}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* FULLSCREEN LIGHTBOX FOR ZOOMING EDUCATIONAL ILLUSTRATIONS */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="relative max-h-[92vh] max-w-4xl overflow-hidden rounded-2xl border bg-card shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b px-4 py-3">
              <span className="text-sm font-extrabold">{lightboxImage.title}</span>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[82vh] overflow-auto bg-white p-4">
              <img
                src={lightboxImage.url}
                alt={lightboxImage.title}
                className="mx-auto max-h-[76vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}

      {/* WRAP-UP RECAP & 3-QUESTION EXIT TICKET MODAL */}
      {wrapOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl">
            <div className="flex items-center justify-between border-b px-5 py-3.5">
              <div>
                <h3 className="font-heading text-sm font-extrabold">
                  Session Recap &amp; Exit Ticket
                </h3>
                <p className="text-xs text-muted-foreground">
                  Completing this logs progress toward your Study Goals &amp; Streak!
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWrapOpen(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {wrapping ? (
                <div className="flex flex-col items-center justify-center py-10 text-center">
                  <Loader2 className="h-7 w-7 animate-spin text-brand" />
                  <p className="mt-3 text-xs font-bold">
                    Summarizing your session &amp; building a 3-question recall check...
                  </p>
                </div>
              ) : wrapError ? (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {wrapError}
                </div>
              ) : (
                <>
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
                    <p className="text-xs font-semibold leading-relaxed">{wrapRecap}</p>
                    {wrapTakeaways.length > 0 && (
                      <ul className="mt-2.5 space-y-1 text-xs text-muted-foreground">
                        {wrapTakeaways.map((t, i) => (
                          <li key={i} className="flex items-start gap-1.5">
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                            <span>{t}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {exitQuiz.length > 0 && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-extrabold text-muted-foreground">
                          Quick 3-Question Recall Check
                        </h4>
                        {exitSubmitted && (
                          <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                            Score: {exitScore}/{exitQuiz.length}
                          </span>
                        )}
                      </div>

                      {exitQuiz.map((q, idx) => {
                        const picked = exitAnswers[q.id];
                        return (
                          <div key={q.id} className="rounded-xl border bg-background p-3.5">
                            <div className="text-xs font-bold">
                              {idx + 1}. <MathMarkdown content={q.question} />
                            </div>
                            <div className="mt-2 space-y-1.5">
                              {q.options.map((opt, optIdx) => {
                                const isPicked = picked === optIdx;
                                const isCorrect = q.correctIndex === optIdx;
                                let cls = "border bg-card hover:border-brand/50";
                                if (exitSubmitted) {
                                  if (isCorrect) cls = "border-emerald-500 bg-emerald-500/15";
                                  else if (isPicked) cls = "border-rose-500 bg-rose-500/15";
                                } else if (isPicked) {
                                  cls = "border-brand bg-brand/10";
                                }
                                return (
                                  <button
                                    key={optIdx}
                                    type="button"
                                    disabled={exitSubmitted}
                                    onClick={() =>
                                      setExitAnswers((prev) => ({ ...prev, [q.id]: optIdx }))
                                    }
                                    className={`flex w-full items-start gap-2 rounded-lg border px-3 py-1.5 text-left text-xs ${cls}`}
                                  >
                                    <span className="font-bold">
                                      {String.fromCharCode(65 + optIdx)}.
                                    </span>
                                    <span className="flex-1">
                                      <MathMarkdown content={opt} />
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                            {exitSubmitted && q.explanation && (
                              <p className="mt-2 text-xs text-muted-foreground">
                                {q.explanation}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>

            {!wrapping && !wrapError && (
              <div className="flex justify-end gap-2 border-t px-5 py-3">
                {exitQuiz.length > 0 && !exitSubmitted ? (
                  <button
                    type="button"
                    disabled={Object.keys(exitAnswers).length < exitQuiz.length}
                    onClick={() => setExitSubmitted(true)}
                    className="bg-brand hover:bg-brand-dark transition-colors rounded-xl px-4 py-2 text-xs font-bold text-white disabled:opacity-40"
                  >
                    Check Answers
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setWrapOpen(false);
                      onBack();
                    }}
                    className="rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white"
                  >
                    Back to Tutor Home
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
      <ShareToStudyGroupModal
        open={shareGroupOpen}
        onClose={() => setShareGroupOpen(false)}
        postKind="tutor_recap"
        title="Share AI Tutor Session to Study Group"
        defaultText={`Just studied **${session.topic}** (${session.subject}) with Akeko+ AI Tutor! Key outline sections: ${outline
          .slice(0, 4)
          .map((o) => o.title)
          .join(" • ")}. Tap below to launch your own guided session!`}
        attachment={{
          subject: session.subject,
          topic: session.topic,
          outlineSummary: outline
            .slice(0, 4)
            .map((o) => o.title)
            .join(" • "),
        }}
      />
      {dnaModalOpen && (
        <LearningDnaModal
          uid={uid}
          initialProfile={activeLearningProfile}
          initialLanguage={language}
          onClose={() => setDnaModalOpen(false)}
          onSaved={(saved) => {
            setLocalLearningProfile(saved);
            setDnaModalOpen(false);
          }}
        />
      )}
    </div>
  );
}
