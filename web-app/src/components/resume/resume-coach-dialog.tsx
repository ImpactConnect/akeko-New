"use client";

import { useState } from "react";
import { Bot, Loader2, Send, Layers, X } from "lucide-react";
import {
  callChatResumeCoachV2,
  type WebResumeDocument,
} from "@/services/resume-web-service";

interface ResumeCoachDialogProps {
  open: boolean;
  onClose: () => void;
  resume: WebResumeDocument;
  stageLabel: string;
}

interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export function ResumeCoachDialog({
  open,
  onClose,
  resume,
  stageLabel,
}: ResumeCoachDialogProps) {
  const [messages, setMessages] = useState<ChatTurn[]>([
    {
      role: "assistant",
      content: `Hi ${resume.fullName?.split(" ")[0] || "there"}! I've reviewed your live resume${resume.targetJobTitle ? ` targeting "${resume.targetJobTitle}"` : ""}. Ask me to rewrite weak bullets with STAR metrics, strengthen your positioning for scholarships/jobs, or spot recruiter red flags.`,
    },
  ]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);

  if (!open) return null;

  const quickPrompts = [
    "What are the top 3 things weakening my resume right now?",
    "Rewrite my professional summary so recruiters stop and read.",
    "How can I stand out if I don't have much formal work experience?",
    "Give me 3 quantified STAR bullet examples for my target role.",
  ];

  const sendMessage = async (textOverride?: string) => {
    const content = (textOverride ?? input).trim();
    if (!content || sending) return;
    const nextHistory: ChatTurn[] = [...messages, { role: "user", content }];
    setMessages(nextHistory);
    setInput("");
    setSending(true);
    try {
      const reply = await callChatResumeCoachV2({
        resume,
        message: content,
        history: messages,
        stageLabel,
      });
      setMessages([...nextHistory, { role: "assistant", content: reply }]);
    } catch (err: unknown) {
      setMessages([
        ...nextHistory,
        {
          role: "assistant",
          content:
            err instanceof Error
              ? `I couldn't reach the Resume Coach right now: ${err.message}`
              : "Please sign in to chat with the AI Resume Coach.",
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6">
      <div className="flex h-[82vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b bg-muted/30 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand hover:bg-brand-dark transition-colors text-white">
              <Bot className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-heading text-sm font-extrabold">
                AI Resume &amp; Positioning Coach
              </h2>
              <p className="text-xs text-muted-foreground">
                Live-aware of your current resume · {stageLabel}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Resume Coach"
            className="rounded-xl border bg-background p-2 text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                  m.role === "user"
                    ? "bg-brand text-white"
                    : "border bg-background text-foreground"
                }`}
              >
                {m.content}
              </div>
            </div>
          ))}
          {sending && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-brand" /> Reviewing your resume...
            </div>
          )}
        </div>

        <div className="border-t bg-muted/20 p-4 space-y-2.5">
          <div className="flex flex-wrap gap-1.5">
            {quickPrompts.map((qp) => (
              <button
                key={qp}
                type="button"
                onClick={() => void sendMessage(qp)}
                disabled={sending}
                className="inline-flex items-center gap-1 rounded-full border bg-background px-2.5 py-1 text-xs font-semibold text-muted-foreground transition hover:border-brand hover:text-brand"
              >
                <Layers className="h-2.5 w-2.5 text-brand" /> {qp}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="flex items-center gap-2"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask how to frame a project, strengthen a bullet, or target a scholarship..."
              className="flex-1 rounded-xl border bg-background px-3.5 py-2.5 text-xs focus:outline-none focus:border-brand"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2.5 text-xs font-extrabold text-white hover:bg-brand-dark disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" /> Send
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
