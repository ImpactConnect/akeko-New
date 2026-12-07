"use client";

import { useEffect, useRef } from "react";
import { Loader2, MessageSquarePlus, Send, Sparkles } from "lucide-react";
import { MathMarkdown } from "@/components/ui/math-markdown";
import type { CareerChatMessage } from "@/services/career-web-service";

interface CareerCoachPanelProps {
  careerTitle: string | null;
  threadTitle: string;
  messages: CareerChatMessage[];
  quickPrompts: string[];
  input: string;
  sending: boolean;
  onInputChange: (v: string) => void;
  onSend: (msgOverride?: string) => void;
  onNewThread: () => void;
  compact?: boolean;
}

export function CareerCoachPanel({
  careerTitle,
  threadTitle,
  messages,
  quickPrompts,
  input,
  sending,
  onInputChange,
  onSend,
  onNewThread,
  compact = false,
}: CareerCoachPanelProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, sending]);

  return (
    <div
      className={`flex flex-col rounded-3xl border bg-card ${
        compact ? "h-[600px]" : "h-[660px]"
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b px-5 py-3.5">
        <div className="min-w-0">
          <h3 className="flex items-center gap-1.5 font-heading text-sm font-extrabold truncate">
            <Sparkles className="h-4 w-4 shrink-0 text-cyan-500" /> AI Career Coach
          </h3>
          <p className="text-[11px] text-muted-foreground truncate">
            {threadTitle ||
              (careerTitle
                ? `Aware of your full assessment & ${careerTitle}`
                : "Aware of your full assessment & all matched paths")}
          </p>
        </div>
        <button
          type="button"
          onClick={onNewThread}
          title="Start a fresh coaching thread"
          className="inline-flex shrink-0 items-center gap-1 rounded-xl border bg-background px-2.5 py-1.5 text-[11px] font-bold hover:border-brand"
        >
          <MessageSquarePlus className="h-3.5 w-3.5 text-brand" /> New Chat
        </button>
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto p-4">
        {messages.length === 0 ? (
          <div className="space-y-3 py-4">
            <div className="rounded-2xl border bg-background p-4 text-xs leading-relaxed">
              <p className="font-bold text-brand">
                Hi! I&apos;ve reviewed your complete Career Assessment
                {careerTitle ? ` and your ${careerTitle} dossier` : ""}.
              </p>
              <p className="mt-1 text-muted-foreground">
                Ask me to compare any of your matched paths, explain subject combinations, plan a
                30-day starter sprint, prepare for parent discussions, or map out a business idea.
              </p>
            </div>
            <div className="space-y-1.5">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground px-1">
                Suggested Questions
              </p>
              {quickPrompts.map((qp) => (
                <button
                  key={qp}
                  type="button"
                  disabled={sending}
                  onClick={() => onSend(qp)}
                  className="block w-full rounded-xl border bg-background px-3 py-2 text-left text-xs font-semibold hover:border-brand/60 hover:bg-brand-light/30 transition"
                >
                  {qp}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m, idx) => (
            <div
              key={`${m.timestamp || idx}-${idx}`}
              className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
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
            <div className="inline-flex items-center gap-2 rounded-2xl border bg-background px-3.5 py-2.5 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-brand" />
              Thinking with your career report...
            </div>
          </div>
        )}
      </div>

      {/* Quick chips bar when chat already active */}
      {messages.length > 0 && quickPrompts.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto border-t bg-background/50 px-3 py-2">
          {quickPrompts.slice(0, 3).map((qp) => (
            <button
              key={qp}
              type="button"
              disabled={sending}
              onClick={() => onSend(qp)}
              className="shrink-0 rounded-full border bg-card px-2.5 py-1 text-[10px] font-semibold hover:border-brand"
            >
              {qp}
            </button>
          ))}
        </div>
      )}

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSend();
        }}
        className="flex items-center gap-2 border-t p-3"
      >
        <input
          value={input}
          onChange={(e) => onInputChange(e.target.value)}
          placeholder="Ask about your report, compare paths, or plan next steps..."
          className="flex-1 rounded-xl border bg-background px-3.5 py-2 text-xs outline-none focus:border-brand"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="ai-gradient-bg inline-flex h-9 items-center gap-1 rounded-xl px-3.5 text-xs font-bold text-white disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
}
