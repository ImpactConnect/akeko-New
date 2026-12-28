"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export type QuestionKind = "mcq" | "theory";

export interface TheorySubQuestion {
  id: string;
  label: string;
  prompt: string;
  imageUrl?: string;
  maxMarks?: number;
  markingPoints?: string[];
}

export interface PrecedingChainItem {
  question_number?: number;
  question_text?: string;
  instruction?: string | null;
  options?: string[];
}

export interface ExamQuestionItem {
  id: string;
  questionNumber?: number;
  question: string;
  instruction?: string;
  passage?: string;
  passageId?: string;
  stimulusId?: string;
  stimulusType?: "passage" | "cloze" | "diagram" | "table_chart" | "table" | "case_study" | "chain";
  stimulusTitle?: string;
  groupIndex?: number;
  groupSize?: number;
  precedingChain?: PrecedingChainItem[];
  imageUrl?: string;
  type: QuestionKind;
  options: string[];
  correctAnswer: string;
  explanation?: string;
  topic?: string;
  year?: string;
  difficulty?: "easy" | "medium" | "hard";
  subQuestions?: TheorySubQuestion[];
}

export interface RubricPartGrade {
  id: string;
  label: string;
  awarded: number;
  maxMarks: number;
  pointsHit: string[];
  pointsMissed: string[];
  feedback: string;
  modelAnswer: string;
}

export interface ChallengeRules {
  pacingMode: "timed_cbt" | "practice";
  allowAiTools: boolean;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  lockNavigation: boolean;
  enforceFocusMode: boolean;
  showInstantFeedback: boolean;
  maxAttempts: number;
  leaderboardVisibility: "live" | "after_window" | "coordinator_only";
  customInstructions?: string;
}

export interface RagEvaluation {
  is_correct: boolean;
  explanation: string;
  correct_answer?: string;
  feedback?: string;
  hint?: string;
  totalAwarded?: number;
  totalMax?: number;
  percentage?: number;
  transcribedText?: string;
  overallRemark?: string;
  parts?: RubricPartGrade[];
  weaknesses?: string[];
}

interface ExamSessionState {
  examType: string;
  subject: string;
  year: string;
  mode: "practice" | "cbt";
  questionTypeFilter: "all" | "MCQ" | "Theory";
  questionCount: number;
  durationMinutes: number;
  allowAiTools: boolean;
  sessionLabel: string | null;
  activeScheduledExamId: string | null;
  activeChallengeCode: string | null;
  activeChallengeRules: ChallengeRules | null;
  tabSwitchCount: number;
  highestReachedIdx: number;
  focusMode: boolean;
  questions: ExamQuestionItem[];
  currentIdx: number;
  mcqAnswers: Record<string, string>;
  practiceAttempts: Record<string, number>;
  eliminatedOptions: Record<string, string[]>;
  questionTimings: Record<string, number>;
  theoryAnswers: Record<string, string>;
  theoryPartAnswers: Record<string, Record<string, string>>;
  ragEvaluations: Record<string, RagEvaluation>;
  flagged: Record<string, boolean>;
  secondsLeft: number;
  elapsedSeconds: number;
  startedAtMs: number | null;
  deadlineAtMs: number | null;
  scratchpadNotes: string;
  submitted: boolean;
  activeSessionDocId: string | null;

  setConfig: (patch: {
    examType?: string;
    subject?: string;
    year?: string;
    mode?: "practice" | "cbt";
    questionTypeFilter?: "all" | "MCQ" | "Theory";
    questionCount?: number;
    durationMinutes?: number;
    allowAiTools?: boolean;
  }) => void;
  setFocusMode: (enabled: boolean) => void;
  startSession: (
    questions: ExamQuestionItem[],
    durationMinutes: number,
    sessionDocId?: string | null,
    sessionLabel?: string | null,
    options?: {
      allowAiTools?: boolean;
      scheduledExamId?: string | null;
      challengeCode?: string | null;
      challengeRules?: ChallengeRules | null;
    }
  ) => void;
  incrementTabSwitch: () => void;
  clearQuestions: () => void;
  setCurrentIdx: (idx: number) => void;
  selectMcqAnswer: (questionId: string, letter: string) => void;
  recordPracticeAttempt: (questionId: string, letter: string) => number;
  clearMcqAnswerForRetry: (questionId: string) => void;
  toggleEliminatedOption: (questionId: string, letter: string) => void;
  patchQuestionCorrectAnswer: (
    questionId: string,
    correctAnswer: string,
    explanation?: string,
    topic?: string
  ) => void;
  applyBatchEvaluations: (
    updates: Array<{
      id: string;
      correctAnswer?: string;
      explanation?: string;
      topic?: string;
    }>
  ) => void;
  setTheoryAnswer: (questionId: string, text: string) => void;
  setTheoryPartAnswer: (questionId: string, partId: string, text: string) => void;
  setRagEvaluation: (questionId: string, evaluation: RagEvaluation) => void;
  applyRagEvaluations: (evaluations: Record<string, RagEvaluation>) => void;
  clearMcqAnswer: (questionId: string) => void;
  setScratchpadNotes: (notes: string) => void;
  toggleFlag: (questionId: string) => void;
  tickSecond: () => void;
  submitSession: () => void;
  resetSession: () => void;
}

export const useExamSessionStore = create<ExamSessionState>()(
  persist(
    (set) => ({
      examType: "JAMB",
      subject: "",
      year: "all",
      mode: "practice",
      questionTypeFilter: "MCQ",
      questionCount: 20,
      durationMinutes: 30,
      allowAiTools: true,
      sessionLabel: null,
      activeScheduledExamId: null,
      activeChallengeCode: null,
      activeChallengeRules: null,
      tabSwitchCount: 0,
      highestReachedIdx: 0,
      focusMode: false,
      questions: [],
      currentIdx: 0,
      mcqAnswers: {},
      practiceAttempts: {},
      eliminatedOptions: {},
      questionTimings: {},
      theoryAnswers: {},
      theoryPartAnswers: {},
      ragEvaluations: {},
      flagged: {},
      secondsLeft: 30 * 60,
      elapsedSeconds: 0,
      startedAtMs: null,
      deadlineAtMs: null,
      scratchpadNotes: "",
      submitted: false,
      activeSessionDocId: null,

      setConfig: (patch) => set((state) => ({ ...state, ...patch })),
      setFocusMode: (enabled) => set({ focusMode: enabled }),
      startSession: (
        questions,
        durationMinutes,
        sessionDocId = null,
        sessionLabel = null,
        options
      ) =>
        set((state) => {
          const now = Date.now();
          const totalSec = Math.max(60, durationMinutes * 60);
          return {
            questions,
            currentIdx: 0,
            mcqAnswers: {},
            practiceAttempts: {},
            eliminatedOptions: {},
            questionTimings: {},
            theoryAnswers: {},
            theoryPartAnswers: {},
            ragEvaluations: {},
            flagged: {},
            scratchpadNotes: "",
            durationMinutes,
            secondsLeft: totalSec,
            elapsedSeconds: 0,
            startedAtMs: now,
            deadlineAtMs: now + totalSec * 1000,
            submitted: false,
            activeSessionDocId: sessionDocId,
            sessionLabel,
            allowAiTools:
              typeof options?.allowAiTools === "boolean"
                ? options.allowAiTools
                : state.mode !== "cbt",
            activeScheduledExamId: options?.scheduledExamId ?? null,
            activeChallengeCode: options?.challengeCode ?? null,
            activeChallengeRules: options?.challengeRules ?? null,
            tabSwitchCount: 0,
            highestReachedIdx: 0,
            focusMode: Boolean(options?.challengeRules?.enforceFocusMode),
          };
        }),
      incrementTabSwitch: () =>
        set((state) => ({ tabSwitchCount: state.tabSwitchCount + 1 })),
      clearQuestions: () =>
        set({
          questions: [],
          currentIdx: 0,
          highestReachedIdx: 0,
          tabSwitchCount: 0,
          mcqAnswers: {},
          practiceAttempts: {},
          eliminatedOptions: {},
          questionTimings: {},
          theoryAnswers: {},
          theoryPartAnswers: {},
          ragEvaluations: {},
          flagged: {},
          elapsedSeconds: 0,
          submitted: false,
          activeSessionDocId: null,
          activeScheduledExamId: null,
          activeChallengeCode: null,
          activeChallengeRules: null,
          sessionLabel: null,
        }),
      setCurrentIdx: (idx) =>
        set((state) => {
          const clamped = Math.max(
            0,
            Math.min(Math.max(0, state.questions.length - 1), idx)
          );
          if (!state.submitted && state.activeChallengeRules?.lockNavigation && clamped < state.currentIdx) {
            return state;
          }
          return {
            currentIdx: clamped,
            highestReachedIdx: Math.max(state.highestReachedIdx, clamped),
          };
        }),
      selectMcqAnswer: (questionId, letter) =>
        set((state) =>
          state.submitted
            ? state
            : { mcqAnswers: { ...state.mcqAnswers, [questionId]: letter } }
        ),
      recordPracticeAttempt: (questionId, letter) => {
        let nextAttempt = 1;
        set((state) => {
          if (state.submitted) return state;
          const prev = state.practiceAttempts[questionId] || 0;
          nextAttempt = Math.min(2, prev + 1);
          return {
            mcqAnswers: { ...state.mcqAnswers, [questionId]: letter },
            practiceAttempts: { ...state.practiceAttempts, [questionId]: nextAttempt },
          };
        });
        return nextAttempt;
      },
      clearMcqAnswerForRetry: (questionId) =>
        set((state) => {
          if (state.submitted) return state;
          const nextAnswers = { ...state.mcqAnswers };
          delete nextAnswers[questionId];
          return { mcqAnswers: nextAnswers };
        }),
      toggleEliminatedOption: (questionId, letter) =>
        set((state) => {
          if (state.submitted) return state;
          const prev = state.eliminatedOptions[questionId] || [];
          const exists = prev.includes(letter);
          return {
            eliminatedOptions: {
              ...state.eliminatedOptions,
              [questionId]: exists ? prev.filter((l) => l !== letter) : [...prev, letter],
            },
          };
        }),
      patchQuestionCorrectAnswer: (questionId, correctAnswer, explanation, topic) =>
        set((state) => ({
          questions: state.questions.map((q) =>
            q.id === questionId
              ? {
                  ...q,
                  correctAnswer: q.correctAnswer.trim() || correctAnswer,
                  explanation: q.explanation || explanation || undefined,
                  topic:
                    q.topic && q.topic.toLowerCase() !== "general"
                      ? q.topic
                      : topic || q.topic,
                }
              : q
          ),
        })),
      applyBatchEvaluations: (updates) =>
        set((state) => {
          const map = new Map(updates.map((u) => [u.id, u]));
          return {
            questions: state.questions.map((q) => {
              const u = map.get(q.id);
              if (!u) return q;
              return {
                ...q,
                correctAnswer: q.correctAnswer.trim() || String(u.correctAnswer || "").trim(),
                explanation: q.explanation || u.explanation || undefined,
                topic:
                  q.topic && q.topic.toLowerCase() !== "general"
                    ? q.topic
                    : u.topic || q.topic,
              };
            }),
          };
        }),
      setTheoryAnswer: (questionId, text) =>
        set((state) => ({
          theoryAnswers: { ...state.theoryAnswers, [questionId]: text },
        })),
      setTheoryPartAnswer: (questionId, partId, text) =>
        set((state) => ({
          theoryPartAnswers: {
            ...state.theoryPartAnswers,
            [questionId]: {
              ...(state.theoryPartAnswers[questionId] || {}),
              [partId]: text,
            },
          },
        })),
      setRagEvaluation: (questionId, evaluation) =>
        set((state) => ({
          ragEvaluations: { ...state.ragEvaluations, [questionId]: evaluation },
        })),
      applyRagEvaluations: (evaluations) =>
        set((state) => ({
          ragEvaluations: { ...state.ragEvaluations, ...evaluations },
        })),
      clearMcqAnswer: (questionId) =>
        set((state) => {
          const next = { ...state.mcqAnswers };
          delete next[questionId];
          return { mcqAnswers: next };
        }),
      setScratchpadNotes: (notes) => set({ scratchpadNotes: notes }),
      toggleFlag: (questionId) =>
        set((state) => ({
          flagged: { ...state.flagged, [questionId]: !state.flagged[questionId] },
        })),
      tickSecond: () =>
        set((state) => {
          if (state.submitted) return state;
          const now = Date.now();
          const wallElapsed = state.startedAtMs
            ? Math.max(0, Math.floor((now - state.startedAtMs) / 1000))
            : state.elapsedSeconds + 1;
          const nextElapsed = Math.max(state.elapsedSeconds + 1, wallElapsed);
          const activeQ = state.questions[state.currentIdx];
          const nextTimings = activeQ
            ? {
                ...state.questionTimings,
                [activeQ.id]: (state.questionTimings[activeQ.id] || 0) + 1,
              }
            : state.questionTimings;
          if (state.mode === "cbt") {
            const nextLeft = state.deadlineAtMs
              ? Math.max(0, Math.ceil((state.deadlineAtMs - now) / 1000))
              : state.secondsLeft > 0
                ? state.secondsLeft - 1
                : 0;
            return {
              elapsedSeconds: nextElapsed,
              questionTimings: nextTimings,
              secondsLeft: nextLeft,
            };
          }
          return { elapsedSeconds: nextElapsed, questionTimings: nextTimings };
        }),
      submitSession: () => set({ submitted: true }),
      resetSession: () =>
        set((state) => {
          const now = Date.now();
          const totalSec = Math.max(60, state.durationMinutes * 60);
          return {
            currentIdx: 0,
            mcqAnswers: {},
            practiceAttempts: {},
            eliminatedOptions: {},
            questionTimings: {},
            theoryAnswers: {},
            theoryPartAnswers: {},
            ragEvaluations: {},
            flagged: {},
            scratchpadNotes: "",
            secondsLeft: totalSec,
            elapsedSeconds: 0,
            startedAtMs: now,
            deadlineAtMs: now + totalSec * 1000,
            submitted: false,
            questions: state.questions,
          };
        }),
    }),
    {
      name: "akeko-cbt-session-v6",
      partialize: (state) => ({
        examType: state.examType,
        subject: state.subject,
        year: state.year,
        mode: state.mode,
        questionTypeFilter: state.questionTypeFilter,
        questionCount: state.questionCount,
        durationMinutes: state.durationMinutes,
        allowAiTools: state.allowAiTools,
        sessionLabel: state.sessionLabel,
        activeScheduledExamId: state.activeScheduledExamId,
        activeChallengeCode: state.activeChallengeCode,
        activeChallengeRules: state.activeChallengeRules,
        tabSwitchCount: state.tabSwitchCount,
        highestReachedIdx: state.highestReachedIdx,
        questions: state.questions,
        currentIdx: state.currentIdx,
        mcqAnswers: state.mcqAnswers,
        practiceAttempts: state.practiceAttempts,
        eliminatedOptions: state.eliminatedOptions,
        questionTimings: state.questionTimings,
        theoryAnswers: state.theoryAnswers,
        theoryPartAnswers: state.theoryPartAnswers,
        ragEvaluations: state.ragEvaluations,
        flagged: state.flagged,
        secondsLeft: state.secondsLeft,
        elapsedSeconds: state.elapsedSeconds,
        startedAtMs: state.startedAtMs,
        deadlineAtMs: state.deadlineAtMs,
        scratchpadNotes: state.scratchpadNotes,
        submitted: state.submitted,
        activeSessionDocId: state.activeSessionDocId,
      }),
    }
  )
);
