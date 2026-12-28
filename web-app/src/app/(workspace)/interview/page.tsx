"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Award,
  CheckCircle2,
  Loader2,
  Mic,
  MicOff,
  Play,
  RotateCcw,
  Send,
  Layers,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useAuth } from "@/components/providers/app-providers";
import {
  callMockInterviewTurn,
  fetchPastMockInterviews,
  saveMockInterviewSession,
  type InterviewEvaluation,
  type InterviewMessage,
  type SavedMockInterview,
} from "@/services/powerups-web-service";

const INTERVIEW_TYPES = [
  "Graduate Trainee",
  "Technical / Software & Engineering",
  "Chevening / Commonwealth / MSc Scholarship",
  "University Admission Panel",
  "Product, Finance & Consulting",
];

type SpeechRecognitionCtor = new () => {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

export default function MockInterviewCoachPage() {
  const { firebaseUser, profile, loading: authLoading } = useAuth();

  const [interviewType, setInterviewType] = useState(INTERVIEW_TYPES[0]);
  const [roleOrProgram, setRoleOrProgram] = useState("");
  const [difficulty, setDifficulty] = useState<"Standard" | "Tough Panel">("Standard");
  const [speakAloud, setSpeakAloud] = useState(true);

  const [started, setStarted] = useState(false);
  const [messages, setMessages] = useState<InterviewMessage[]>([]);
  const [answerInput, setAnswerInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [evaluation, setEvaluation] = useState<InterviewEvaluation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);

  const [pastSessions, setPastSessions] = useState<SavedMockInterview[]>([]);
  const [initializedFromProfile, setInitializedFromProfile] = useState(false);
  const recognitionRef = useRef<InstanceType<SpeechRecognitionCtor> | null>(null);

  useEffect(() => {
    if (!profile || initializedFromProfile) return;
    setInitializedFromProfile(true);
    const urlRole =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("role")?.trim() || ""
        : "";
    setRoleOrProgram(
      urlRole ||
        profile.targetRole ||
        profile.careerPathChoice ||
        profile.specialization ||
        profile.discipline ||
        ""
    );
    const ed = (profile.educationLevel || "").toLowerCase();
    const goal = (profile.primaryGoal || "").toLowerCase();
    if (ed.includes("second")) {
      setInterviewType("University Admission Panel");
    } else if (goal.includes("scholarship") || goal.includes("msc") || goal.includes("phd")) {
      setInterviewType("Chevening / Commonwealth / MSc Scholarship");
    } else if (
      /software|engineer|computer|data|ai/i.test(
        `${profile.discipline || ""} ${profile.specialization || ""} ${profile.targetRole || ""}`
      )
    ) {
      setInterviewType("Technical / Software & Engineering");
    }
  }, [profile, initializedFromProfile]);

  const loadHistory = useCallback(async () => {
    if (!firebaseUser) return;
    try {
      const list = await fetchPastMockInterviews(firebaseUser.uid);
      setPastSessions(list);
    } catch {
      // ignore
    }
  }, [firebaseUser]);

  useEffect(() => {
    if (!authLoading && firebaseUser) {
      void loadHistory();
    }
  }, [authLoading, firebaseUser, loadHistory]);

  // Ensure speech synthesis and microphone recognition stop cleanly on unmount
  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore cleanup error
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore cleanup error
        }
      }
    };
  }, []);

  function speakText(text: string) {
    if (!speakAloud || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = 1.02;
      window.speechSynthesis.speak(utter);
    } catch {
      // Speech synthesis unavailable
    }
  }

  function toggleVoiceDictation() {
    if (typeof window === "undefined") return;
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) {
      setError("Voice dictation requires Chrome, Edge, or Safari.");
      return;
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const rec = new Rec();
    rec.lang = "en-US";
    rec.interimResults = false;
    rec.continuous = false;
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || "";
      if (transcript) {
        setAnswerInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  }

  const candidateContext = profile
    ? [
        profile.educationLevel && `Level: ${profile.educationLevel}`,
        profile.discipline && `Discipline: ${profile.discipline}`,
        profile.specialization && `Specialization: ${profile.specialization}`,
        profile.skills?.length ? `Skills: ${profile.skills.join(", ")}` : "",
      ]
        .filter(Boolean)
        .join(" | ")
    : "";

  async function handleStart() {
    if (!firebaseUser) return;
    setError(null);
    setEvaluation(null);
    setMessages([]);
    setThinking(true);
    try {
      const res = await callMockInterviewTurn({
        interviewType,
        roleOrProgram: roleOrProgram.trim() || interviewType,
        difficulty,
        action: "start",
        history: [],
        candidateContext,
      });
      const opening = res.reply || "Welcome! Please tell me about yourself and why you applied.";
      setMessages([{ role: "assistant", content: opening }]);
      setStarted(true);
      speakText(opening);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not start the AI Mock Interview right now. Please try again shortly."
      );
    } finally {
      setThinking(false);
    }
  }

  async function handleSendAnswer(e: React.FormEvent) {
    e.preventDefault();
    const text = answerInput.trim();
    if (!text || thinking) return;

    const updatedHistory: InterviewMessage[] = [...messages, { role: "user", content: text }];
    setMessages(updatedHistory);
    setAnswerInput("");
    setThinking(true);
    setError(null);

    try {
      const res = await callMockInterviewTurn({
        interviewType,
        roleOrProgram: roleOrProgram.trim() || interviewType,
        difficulty,
        action: "answer",
        history: messages,
        candidateAnswer: text,
        candidateContext,
      });
      const reply = res.reply || "Thank you. Let's move to the next question.";
      setMessages([...updatedHistory, { role: "assistant", content: reply }]);
      speakText(reply);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reach interviewer.");
    } finally {
      setThinking(false);
    }
  }

  async function handleEvaluate() {
    if (!firebaseUser || messages.length < 2) return;
    setEvaluating(true);
    setError(null);
    try {
      const res = await callMockInterviewTurn({
        interviewType,
        roleOrProgram: roleOrProgram.trim() || interviewType,
        difficulty,
        action: "evaluate",
        history: messages,
      });
      if (res.evaluation) {
        setEvaluation(res.evaluation);
        await saveMockInterviewSession(firebaseUser.uid, {
          interviewType,
          roleOrProgram: roleOrProgram.trim() || interviewType,
          difficulty,
          messages,
          evaluation: res.evaluation,
        });
        await loadHistory();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not score interview.");
    } finally {
      setEvaluating(false);
    }
  }

  if (authLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-brand" />
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border bg-card p-8 text-center">
        <Mic className="mx-auto h-10 w-10 text-brand" />
        <h1 className="mt-3 font-heading text-xl font-extrabold">AI Mock Interview Coach</h1>
        <p className="mt-2 text-xs text-muted-foreground">
          Sign in to rehearse technical, graduate-trainee, and scholarship panel interviews with
          voice dictation and instant 0–100 rubric scoring.
        </p>
        <Link
          href="/sign-in"
          className="mt-5 inline-flex rounded-xl bg-brand px-5 py-2.5 text-xs font-bold text-white"
        >
          Sign In
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[28px] border border-[#DCE2EA] bg-[radial-gradient(ellipse_at_88%_12%,rgba(56,189,248,0.16),transparent_52%),radial-gradient(ellipse_at_12%_88%,rgba(99,91,255,0.10),transparent_52%),linear-gradient(135deg,#FFFFFF_0%,#F4F8FF_100%)] p-6 shadow-[0_22px_50px_-34px_rgba(17,24,39,0.2)] dark:border-slate-800 dark:bg-[radial-gradient(ellipse_at_88%_12%,rgba(56,163,241,0.14),transparent_52%),radial-gradient(ellipse_at_12%_88%,rgba(99,91,255,0.12),transparent_52%),linear-gradient(135deg,#111b29_0%,#0f1a2d_100%)]">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DCE2EA] bg-white/90 px-3.5 py-1 text-xs font-bold text-[#0966A6] dark:border-slate-700 dark:bg-slate-900/90 dark:text-[#58b4ff]">
            <Layers className="h-3.5 w-3.5" /> Voice + Rubric AI Panel
          </span>
          <h1 className="mt-2 font-heading text-2xl font-bold text-[#111827] sm:text-3xl dark:text-white">
            AI Mock Interview Coach
          </h1>
          <p className="mt-1 max-w-2xl text-xs text-[#586273] sm:text-sm dark:text-slate-300">
            Practice realistic Graduate Trainee, Technical, and Chevening/MSc scholarship panels
            with live voice Q&amp;A and structured feedback.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setSpeakAloud((v) => !v)}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-[#DCE2EA] bg-white/95 px-4 py-2 text-xs font-semibold text-[#111827] transition-colors hover:border-[#0966A6] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
        >
          {speakAloud ? <Volume2 className="h-4 w-4 text-[#0966A6] dark:text-[#58b4ff]" /> : <VolumeX className="h-4 w-4" />}
          {speakAloud ? "Panel Voice On" : "Panel Voice Muted"}
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs font-medium text-red-600 dark:text-red-400">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Setup Card */}
      {!started && (
        <div className="space-y-4 rounded-2xl border bg-card p-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="text-xs font-semibold">Interview Panel Type</label>
              <select
                value={interviewType}
                onChange={(e) => setInterviewType(e.target.value)}
                className="mt-1 w-full rounded-xl border bg-background px-3 py-2.5 text-sm font-medium"
              >
                {INTERVIEW_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold">Difficulty</label>
              <div className="mt-1 grid grid-cols-2 gap-2">
                {(["Standard", "Tough Panel"] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDifficulty(d)}
                    className={`rounded-xl border py-2.5 text-xs font-bold ${
                      difficulty === d
                        ? "border-brand bg-brand-light text-brand"
                        : "bg-background text-muted-foreground"
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold">
              Target Role, Scholarship, or Degree Program
            </label>
            <input
              value={roleOrProgram}
              onChange={(e) => setRoleOrProgram(e.target.value)}
              placeholder="e.g. Chevening MSc Data Science / Frontend Engineer / KPMG Graduate Trainee"
              className="mt-1 w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm"
            />
          </div>

          <button
            type="button"
            disabled={thinking}
            onClick={handleStart}
            className="inline-flex items-center gap-2 rounded-xl bg-brand px-6 py-3 text-xs font-bold text-white hover:bg-brand-dark disabled:opacity-50"
          >
            {thinking ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            {thinking ? "Preparing Panel..." : "Start Live Mock Interview"}
          </button>
        </div>
      )}

      {/* Active Interview Chat + Voice */}
      {started && (
        <div className="space-y-4 rounded-2xl border bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
            <div>
              <p className="text-xs font-extrabold">{interviewType}</p>
              <p className="text-xs text-muted-foreground">
                {roleOrProgram || "General Panel"} · {difficulty}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {!evaluation && (
                <button
                  type="button"
                  disabled={evaluating || messages.length < 2}
                  onClick={handleEvaluate}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-40"
                >
                  {evaluating ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Award className="h-3.5 w-3.5" />
                  )}
                  End &amp; Score Interview
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setStarted(false);
                  setEvaluation(null);
                  setMessages([]);
                }}
                className="inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-semibold"
              >
                <RotateCcw className="h-3.5 w-3.5" /> New Panel
              </button>
            </div>
          </div>

          <div className="max-h-[420px] space-y-3 overflow-y-auto pr-1">
            {messages.map((m, i) => (
              <div
                key={i}
                className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    m.role === "user"
                      ? "bg-brand text-white"
                      : "border bg-background text-foreground"
                  }`}
                >
                  <p className="mb-1 text-xs font-bold uppercase opacity-70">
                    {m.role === "user" ? "Your Answer" : "Akeko+ Interview Panelist"}
                  </p>
                  <p className="whitespace-pre-wrap">{m.content}</p>
                </div>
              </div>
            ))}
            {thinking && (
              <div className="inline-flex items-center gap-2 rounded-xl border bg-background px-4 py-2.5 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-brand" /> Panelist is reviewing
                your response...
              </div>
            )}
          </div>

          {!evaluation && (
            <form onSubmit={handleSendAnswer} className="flex items-end gap-2 border-t pt-3">
              <button
                type="button"
                onClick={toggleVoiceDictation}
                title="Speak your answer"
                className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition ${
                  listening
                    ? "border-red-500 bg-red-500 text-white animate-pulse"
                    : "bg-background text-foreground hover:border-brand"
                }`}
              >
                {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
              <textarea
                rows={2}
                value={answerInput}
                onChange={(e) => setAnswerInput(e.target.value)}
                placeholder="Type or dictate your STAR answer here..."
                className="flex-1 rounded-xl border bg-background px-3.5 py-2.5 text-sm focus:outline-none focus:border-brand"
              />
              <button
                type="submit"
                disabled={thinking || !answerInput.trim()}
                className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-bold text-white hover:bg-brand-dark disabled:opacity-40"
              >
                <Send className="h-4 w-4" /> Answer
              </button>
            </form>
          )}
        </div>
      )}

      {/* Structured Scorecard */}
      {evaluation && (
        <div className="space-y-5 rounded-2xl border border-emerald-500/30 bg-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase text-emerald-600">Panel Scorecard</p>
              <h2 className="mt-1 font-heading text-2xl font-extrabold">
                {evaluation.overallScore} / 100 · {evaluation.verdict}
              </h2>
            </div>
            <div className="flex gap-3 text-center">
              {[
                { label: "Communication", val: evaluation.communicationScore },
                { label: "Clarity", val: evaluation.clarityScore },
                { label: "Domain Depth", val: evaluation.domainScore },
              ].map((s) => (
                <div key={s.label} className="rounded-xl border bg-background px-3.5 py-2">
                  <div className="text-lg font-extrabold text-brand">{s.val}</div>
                  <div className="text-xs font-semibold text-muted-foreground">{s.label}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl bg-emerald-500/10 p-4 space-y-2">
              <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4" /> Strengths
              </p>
              <ul className="space-y-1.5 text-xs text-foreground">
                {evaluation.strengths.map((s, i) => (
                  <li key={i}>• {s}</li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl bg-brand-light p-4 space-y-2">
              <p className="text-xs font-bold text-brand">
                Key Improvements
              </p>
              <ul className="space-y-1.5 text-xs text-foreground">
                {evaluation.improvements.map((s, i) => (
                  <li key={i}>• {s}</li>
                ))}
              </ul>
            </div>
          </div>

          {evaluation.modelAnswerTips.length > 0 && (
            <div className="rounded-xl border bg-background p-4 space-y-1.5">
              <p className="text-xs font-bold text-brand">Model Answer Tips</p>
              {evaluation.modelAnswerTips.map((tip, i) => (
                <p key={i} className="text-xs text-muted-foreground">
                  • {tip}
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Past Saved Sessions */}
      {pastSessions.length > 0 && (
        <div className="rounded-2xl border bg-card p-5 space-y-3">
          <h2 className="font-heading text-sm font-extrabold">Past Scored Mock Interviews</h2>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {pastSessions.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between rounded-xl border bg-background p-3.5 text-xs"
              >
                <div>
                  <p className="font-bold text-foreground">{s.roleOrProgram || s.interviewType}</p>
                  <p className="text-xs text-muted-foreground">
                    {s.interviewType} · {s.dateLabel} · {s.verdict}
                  </p>
                </div>
                <span className="rounded-lg bg-brand-light px-2.5 py-1 font-extrabold text-brand">
                  {s.overallScore}/100
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
