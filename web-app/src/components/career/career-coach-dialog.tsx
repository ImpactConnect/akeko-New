"use client";

import { useEffect, useRef } from "react";
import {
  Bot,
  History,
  Loader2,
  MessageSquarePlus,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { MathMarkdown } from "@/components/ui/math-markdown";
import type {
  CareerChatMessage,
  CareerChatThread,
} from "@/services/career-web-service";

interface CareerCoachDialogProps {
  open: boolean;
  mode: "general" | "report";
  careerTitle: string | null;
  threadId: string | null;
  threadTitle: string;
  messages: CareerChatMessage[];
  recentThreads: CareerChatThread[];
  quickPrompts: string[];
  input: string;
  sending: boolean;
  onClose: () => void;
  onInputChange: (v: string) => void;
  onSend: (msgOverride?: string) => void;
  onNewThread: (mode: "general" | "report") => void;
  onSelectThread: (thread: CareerChatThread) => void;
}

export function CareerCoachDialog({
  open,
  mode,
  careerTitle,
  threadId,
  threadTitle,
  messages,
  recentThreads,
  quickPrompts,
  input,
  sending,
  onClose,
  onInputChange,
  onSend,
  onNewThread,
  onSelectThread,
}: CareerCoachDialogProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [open, messages, sending]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-3 sm:p-5 backdrop-blur-sm">
      <div className="flex h-[84vh] max-h-[720px] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border bg-card shadow-2xl">
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-3 border-b bg-background/60 px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-2xl border border-brand/30 bg-brand-light">
              <img
                src="/images/academic-coach-avatar.jpg"
                alt="Akeko AI Career Coach"
                className="h-full w-full object-cover"
              />
              <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-card bg-emerald-500" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-heading text-sm font-extrabold sm:text-base truncate">
                  Akeko+ AI Career Coach
                </h2>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                    mode === "report"
                      ? "bg-brand-light text-brand"
                      : "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300"
                  }`}
                >
                  {mode === "report" ? "Report-Aware Coaching" : "General Career Q&A"}
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground truncate">
                {threadTitle ||
                  (mode === "report" && careerTitle
                    ? `Grounded in your Career Report & ${careerTitle}`
                    : "Ask any career, course, university, skill, or business question — saved automatically")}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNewThread(mode)}
              className="inline-flex items-center gap-1 rounded-xl border bg-background px-2.5 py-1.5 text-[11px] font-bold hover:border-brand"
            >
              <MessageSquarePlus className="h-3.5 w-3.5 text-brand" />
              <span className="hidden sm:inline">New Session</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Career Coach dialog"
              className="rounded-xl border bg-background p-2 text-muted-foreground hover:border-brand hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Optional compact Recent Sessions switcher bar */}
        {recentThreads.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto border-b bg-background/40 px-5 py-2">
            <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
              <History className="h-3 w-3" /> Recent:
            </span>
            {recentThreads.slice(0, 5).map((t) => {
              const active = t.id === threadId;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onSelectThread(t)}
                  className={`shrink-0 max-w-[190px] truncate rounded-full border px-2.5 py-1 text-[10px] font-bold transition ${
                    active
                      ? "border-brand bg-brand-light text-brand"
                      : "bg-card text-muted-foreground hover:border-brand/50"
                  }`}
                >
                  {t.title}
                </button>
              );
            })}
          </div>
        )}

        {/* Messages Body */}
        <div ref={scrollRef} className="flex-1 space-y-3.5 overflow-y-auto p-5">
          {messages.length === 0 ? (
            <div className="space-y-4 py-2">
              <div className="rounded-2xl border bg-background p-4 text-xs leading-relaxed space-y-1.5">
                <p className="flex items-center gap-1.5 font-extrabold text-brand">
                  <Bot className="h-4 w-4" />
                  {mode === "report"
                    ? `Ready to coach you on ${careerTitle || "your Career Assessment Report"}!`
                    : "Hi! Ask me anything about careers, courses, universities, skills, or work."}
                </p>
                <p className="text-muted-foreground">
                  {mode === "report"
                    ? "I have your full Career DNA, all 6 matched pathways, and active dossier loaded. Every session is saved automatically to your Recent Sessions list so you can continue anytime."
                    : "You can ask any general career question — whether you've taken an assessment or not. This conversation will be logged in your Recent Career Sessions so you can pick up right where you left off."}
                </p>
              </div>

              <div className="space-y-2">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground px-1">
                  Quick Starter Prompts
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {quickPrompts.map((qp) => (
                    <button
                      key={qp}
                      type="button"
                      disabled={sending}
                      onClick={() => onSend(qp)}
                      className="rounded-xl border bg-background px-3.5 py-2.5 text-left text-xs font-semibold hover:border-brand/60 hover:bg-brand-light/25 transition"
                    >
                      {qp}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            messages.map((m, idx) => (
              <div
                key={`${m.timestamp || idx}-${idx}`}
                className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                    m.role === "user"
                      ? "bg-brand text-white"
                      : "border bg-background text-foreground"
                  }`}
                >
                  <MathMarkdown content={m.content} />
                </div>
              </div>
            ))
          )}

          {sending && (
            <div className="flex justify-start">
              <div className="inline-flex items-center gap-2 rounded-2xl border bg-background px-4 py-2.5 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-brand" />
                Career Coach is thinking...
              </div>
            </div>
          )}
        </div>

        {/* Footer Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSend();
          }}
          className="flex items-center gap-2 border-t bg-background/50 p-3.5"
        >
          <Sparkles className="hidden sm:block h-4 w-4 shrink-0 text-cyan-500 ml-1" />
          <input
            value={input}
            onChange={(e) => onInputChange(e.target.value)}
            placeholder={
              mode === "report" && careerTitle
                ? `Ask about ${careerTitle}, compare paths, or plan next steps...`
                : "Ask any career question (courses, streams, salaries, skills, CV, business)..."
            }
            className="flex-1 rounded-xl border bg-background px-3.5 py-2.5 text-xs outline-none focus:border-brand"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="ai-gradient-bg inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-extrabold text-white disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </div>
    </div>
  );
}
