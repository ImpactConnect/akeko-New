"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  Link2,
  Loader2,
  Play,
  Layers,
  Swords,
  X,
} from "lucide-react";
import {
  callCreatePeerChallenge,
  callGenerateCustomExam,
  loadRealExamQuestions,
  type ExamConfigMap,
} from "@/services/exam-web-service";
import type { ExamQuestionItem } from "@/stores/use-exam-session-store";

interface CreatePeerChallengeModalProps {
  open: boolean;
  onClose: () => void;
  levelLabel: string;
  examConfig: ExamConfigMap;
  allowedNationalBoards: string[];
  suggestedSubjects: string[];
  onLaunchChallenge: (payload: {
    code: string;
    title: string;
    subject: string;
    durationMinutes: number;
    questions: ExamQuestionItem[];
  }) => void;
}

const CHALLENGE_COUNTS = [10, 15, 20];
const CHALLENGE_MINUTES = [10, 15, 20, 30];

export function CreatePeerChallengeModal({
  open,
  onClose,
  levelLabel,
  examConfig,
  allowedNationalBoards,
  suggestedSubjects,
  onLaunchChallenge,
}: CreatePeerChallengeModalProps) {
  const hasPastBoards = allowedNationalBoards.length > 0;
  const [source, setSource] = useState<"past" | "ai">(hasPastBoards ? "past" : "ai");
  const [board, setBoard] = useState(allowedNationalBoards[0] || "JAMB");
  const [subject, setSubject] = useState("");
  const [topic, setTopic] = useState("");
  const [title, setTitle] = useState("");
  const [count, setCount] = useState(10);
  const [durationMinutes, setDurationMinutes] = useState(15);

  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{
    code: string;
    title: string;
    subject: string;
    durationMinutes: number;
    questions: ExamQuestionItem[];
  } | null>(null);
  const [copiedWhat, setCopiedWhat] = useState<"code" | "link" | null>(null);

  const boardSubjects = examConfig[board] || [];

  useEffect(() => {
    if (!open) return;
    setError(null);
    setCreated(null);
    setCopiedWhat(null);
    if (allowedNationalBoards.length > 0) {
      const nextBoard = allowedNationalBoards.includes(board)
        ? board
        : allowedNationalBoards[0];
      setBoard(nextBoard);
      const subs = examConfig[nextBoard] || [];
      if (subs.length > 0 && !subs.includes(subject)) {
        setSubject(subs[0]);
      }
    } else {
      setSource("ai");
      if (!subject) {
        setSubject(suggestedSubjects[0] || "Mathematics");
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (source === "past" && boardSubjects.length > 0 && !boardSubjects.includes(subject)) {
      setSubject(boardSubjects[0]);
    }
  }, [source, boardSubjects, subject]);

  if (!open) return null;

  const handleGenerate = async () => {
    const cleanSubject = subject.trim();
    if (!cleanSubject) {
      setError("Please select or enter a subject first.");
      return;
    }
    setCreating(true);
    setError(null);

    try {
      let questions: ExamQuestionItem[] = [];
      let examTypeLabel = "AI Challenge";

      if (source === "past" && hasPastBoards) {
        examTypeLabel = board;
        const res = await loadRealExamQuestions({
          examType: board,
          subject: cleanSubject,
          questionType: "MCQ",
          limitCount: count,
        });
        questions = res.questions.filter((q) => q.type === "mcq" && q.options.length >= 2);
        if (questions.length < 3) {
          // Graceful fallback to AI-generated questions so the challenge never fails on empty subjects
          const aiRes = await callGenerateCustomExam({
            drillKind: "custom",
            subject: cleanSubject,
            level: levelLabel,
            examLabel: `${board} Challenge`,
            topics: topic.trim() ? [topic.trim()] : [],
            questionType: "MCQ",
            count,
          });
          questions = aiRes.questions;
          examTypeLabel = `${board} AI Mock`;
        }
      } else {
        const aiRes = await callGenerateCustomExam({
          drillKind: "custom",
          subject: cleanSubject,
          level: levelLabel,
          examLabel: "Peer Mock Challenge",
          topics: topic.trim() ? topic.split(/[,;\n]+/).map((t) => t.trim()).filter(Boolean) : [],
          questionType: "MCQ",
          count,
        });
        questions = aiRes.questions;
      }

      if (questions.length === 0) {
        setError("Could not build questions for this challenge. Try another subject.");
        return;
      }

      const finalTitle =
        title.trim() || `${cleanSubject} ${questions.length}-Q Class Challenge`;

      const res = await callCreatePeerChallenge({
        title: finalTitle,
        subject: cleanSubject,
        examType: examTypeLabel,
        durationMinutes,
        questions,
      });

      setCreated({
        code: res.code,
        title: finalTitle,
        subject: cleanSubject,
        durationMinutes,
        questions,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not create challenge right now."
      );
    } finally {
      setCreating(false);
    }
  };

  const shareUrl =
    created && typeof window !== "undefined"
      ? `${window.location.origin}/exam-prep?challenge=${encodeURIComponent(created.code)}`
      : "";

  const copyValue = async (text: string, kind: "code" | "link") => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedWhat(kind);
      setTimeout(() => setCopiedWhat(null), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-500">
              <Swords className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-heading text-sm font-extrabold">
                Create a Peer / Class Challenge
              </h3>
              <p className="text-xs text-muted-foreground">
                Generate a 6-character code so classmates compete on the exact same test.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 font-semibold text-rose-700 dark:text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {!created ? (
            <>
              <div className="rounded-xl border border-indigo-500/20 bg-indigo-500/5 p-3 text-xs leading-relaxed text-muted-foreground">
                <strong className="text-foreground">How it works:</strong> Any student can start a
                challenge. Pick a subject, question count, and timer below — Akeko locks the shared
                question set and gives you a <strong>6-character code &amp; link</strong> to share
                with friends or your class WhatsApp group. Everyone&apos;s score ranks live on the
                challenge leaderboard.
              </div>

              {hasPastBoards && (
                <div>
                  <label className="font-bold">Question Source</label>
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setSource("past")}
                      className={`rounded-xl border px-3 py-2 text-left font-bold transition ${
                        source === "past"
                          ? "border-indigo-500 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300"
                          : "bg-background text-muted-foreground"
                      }`}
                    >
                      Past Questions Bank
                    </button>
                    <button
                      type="button"
                      onClick={() => setSource("ai")}
                      className={`rounded-xl border px-3 py-2 text-left font-bold transition ${
                        source === "ai"
                          ? "border-indigo-500 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300"
                          : "bg-background text-muted-foreground"
                      }`}
                    >
                      AI Custom Topic Set
                    </button>
                  </div>
                </div>
              )}

              {source === "past" && hasPastBoards ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="font-bold">Exam Board</label>
                    <select
                      value={board}
                      onChange={(e) => setBoard(e.target.value)}
                      className="mt-1 w-full rounded-xl border bg-background px-3 py-2 font-bold focus:outline-none focus:border-brand"
                    >
                      {allowedNationalBoards.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="font-bold">Subject *</label>
                    <select
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      className="mt-1 w-full rounded-xl border bg-background px-3 py-2 font-bold focus:outline-none focus:border-brand"
                    >
                      {boardSubjects.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label className="font-bold">Subject / Course *</label>
                    <input
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="e.g. Biology, Mathematics, English, CSC 201"
                      className="mt-1 w-full rounded-xl border bg-background px-3 py-2 font-semibold focus:outline-none focus:border-brand"
                    />
                    {suggestedSubjects.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {suggestedSubjects.slice(0, 6).map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => setSubject(s)}
                            className={`rounded-lg border px-2 py-0.5 text-xs font-bold ${
                              subject.toLowerCase() === s.toLowerCase()
                                ? "border-indigo-500 bg-indigo-500/15 text-indigo-600 dark:text-indigo-300"
                                : "bg-background text-muted-foreground"
                            }`}
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="font-bold">Focus Topic (Optional)</label>
                    <input
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      placeholder="e.g. Genetics, Quadratic Equations, Concord"
                      className="mt-1 w-full rounded-xl border bg-background px-3 py-2 focus:outline-none focus:border-brand"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="font-bold">Challenge Title (Optional)</label>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={`e.g. SS3 ${subject || "Biology"} Friday Clash`}
                  className="mt-1 w-full rounded-xl border bg-background px-3 py-2 focus:outline-none focus:border-brand"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="font-bold">Questions</label>
                  <div className="mt-1 grid grid-cols-3 gap-1.5">
                    {CHALLENGE_COUNTS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setCount(c)}
                        className={`rounded-lg border py-1.5 font-bold ${
                          count === c
                            ? "border-indigo-500 bg-indigo-600 text-white"
                            : "bg-background text-muted-foreground"
                        }`}
                      >
                        {c} Qs
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="font-bold">Time Limit</label>
                  <div className="mt-1 grid grid-cols-4 gap-1">
                    {CHALLENGE_MINUTES.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setDurationMinutes(m)}
                        className={`rounded-lg border py-1.5 font-bold ${
                          durationMinutes === m
                            ? "border-brand bg-brand text-white"
                            : "bg-background text-muted-foreground"
                        }`}
                      >
                        {m}m
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-4 py-2 text-center">
              <div className="rounded-2xl border border-indigo-500/35 bg-indigo-500/10 p-5 space-y-2">
                <p className="text-xs font-bold text-indigo-600 dark:text-indigo-300">
                  Challenge Code Ready · Share with Classmates
                </p>
                <p className="font-heading text-3xl font-extrabold tracking-[0.22em] text-foreground">
                  {created.code}
                </p>
                <p className="text-xs text-muted-foreground">
                  {created.title} · {created.questions.length} Qs · {created.durationMinutes} min
                </p>

                <div className="mt-3 flex flex-wrap justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void copyValue(created.code, "code")}
                    className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3.5 py-2 text-xs font-bold hover:border-indigo-500"
                  >
                    {copiedWhat === "code" ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedWhat === "code" ? "Code Copied!" : "Copy Code"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void copyValue(shareUrl, "link")}
                    className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3.5 py-2 text-xs font-bold hover:border-indigo-500"
                  >
                    {copiedWhat === "link" ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <Link2 className="h-3.5 w-3.5" />
                    )}
                    {copiedWhat === "link" ? "Link Copied!" : "Copy Invite Link"}
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  onLaunchChallenge(created);
                  onClose();
                }}
                className="bg-brand hover:bg-brand-dark transition-colors inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-xs font-extrabold text-white shadow-md"
              >
                <Play className="h-4 w-4 fill-current" /> Take Your Challenge Now &amp; Set Score to Beat
              </button>
            </div>
          )}
        </div>

        {!created && (
          <div className="flex justify-end gap-2 border-t px-5 py-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border px-4 py-2 text-xs font-bold"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={creating || !subject.trim()}
              onClick={() => void handleGenerate()}
              className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-extrabold text-white disabled:opacity-40"
            >
              {creating ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Creating Challenge...
                </>
              ) : (
                <>
                  <Layers className="h-3.5 w-3.5" /> Generate 6-Char Code
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
