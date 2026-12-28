"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, MessageSquare, Send, Lock, Search } from "lucide-react";
import { useAuth } from "@/components/providers/app-providers";
import {
  sendDirectMessage,
  subscribeConversations,
  subscribeDirectMessages,
  type WebConversation,
  type WebDirectMessage,
} from "@/services/community-web-service";

export default function MessagesInboxPage() {
  const { firebaseUser } = useAuth();
  const [conversations, setConversations] = useState<WebConversation[]>([]);
  const [activeConv, setActiveConv] = useState<WebConversation | null>(null);
  const [mobileShowThread, setMobileShowThread] = useState(false);
  const [messages, setMessages] = useState<WebDirectMessage[]>([]);
  const [filter, setFilter] = useState("");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!firebaseUser) return;
    const unsub = subscribeConversations(firebaseUser.uid, (list) => {
      setConversations(list);
      setActiveConv((prev) => prev || list[0] || null);
    });
    return () => unsub();
  }, [firebaseUser]);

  useEffect(() => {
    if (!activeConv) return;
    const unsub = subscribeDirectMessages(activeConv.id, (msgs) => {
      setMessages(msgs);
    });
    return () => unsub();
  }, [activeConv]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || !firebaseUser || !activeConv || sending) return;
    setSending(true);
    setSendError(null);
    try {
      await sendDirectMessage({
        conversationId: activeConv.id,
        senderId: firebaseUser.uid,
        otherUserId: activeConv.otherUserId,
        text,
      });
      setDraft("");
    } catch (err) {
      setSendError(
        err instanceof Error ? err.message : "Could not send message. Please try again."
      );
    } finally {
      setSending(false);
    }
  };

  const filtered = conversations.filter((c) =>
    c.otherUserName.toLowerCase().includes(filter.toLowerCase())
  );

  return (
    <div className="mx-auto max-w-6xl">
      <div className="grid h-[calc(100vh-11rem)] min-h-[520px] max-h-[720px] overflow-hidden rounded-[28px] border border-[#DCE2EA] bg-white shadow-[0_24px_56px_-34px_rgba(17,24,39,0.22)] md:grid-cols-12 dark:border-slate-800 dark:bg-[#111b29]">
        {/* Left Thread List */}
        <div
          className={`${
            mobileShowThread ? "hidden md:flex" : "flex"
          } flex-col border-r border-[#E6ECF5] md:col-span-4 dark:border-slate-800`}
        >
          <div className="space-y-3 border-b border-[#E6ECF5] bg-[linear-gradient(135deg,#F4F8FF_0%,#EEF4FF_100%)] p-4 dark:border-slate-800 dark:bg-[linear-gradient(135deg,#0f1a2b_0%,#132138_100%)]">
            <h1 className="font-heading text-xl font-bold text-[#111827] dark:text-white">
              Direct Messages
            </h1>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#586273]" />
              <input
                aria-label="Filter conversations"
                placeholder="Search conversations..."
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                className="w-full rounded-full border border-[#DCE2EA] bg-white py-2 pl-9 pr-3 text-xs text-[#111827] focus:border-[#0966A6] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="flex-1 space-y-1 overflow-y-auto p-2">
            {!firebaseUser ? (
              <div className="m-3 rounded-2xl border border-dashed bg-background p-5 text-center text-xs text-muted-foreground">
                Sign in with your Akeko+ account to load your conversations.
              </div>
            ) : filtered.length === 0 ? (
              <div className="m-3 rounded-2xl border border-dashed bg-background p-5 text-center text-xs text-muted-foreground">
                No conversations yet. Message a mentor from the Mentors directory to start chatting.
              </div>
            ) : (
              filtered.map((conv) => (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => {
                    setActiveConv(conv);
                    setMobileShowThread(true);
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                    activeConv?.id === conv.id ? "bg-brand-light" : "hover:bg-muted"
                  }`}
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-extrabold text-white">
                    {conv.otherUserName.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between">
                      <p className="truncate text-xs font-bold">{conv.otherUserName}</p>
                      {conv.unreadCount > 0 && (
                        <span className="rounded-full bg-brand px-1.5 py-0.5 text-xs font-bold text-white">
                          {conv.unreadCount}
                        </span>
                      )}
                    </div>
                    <p className="truncate text-xs text-muted-foreground">
                      {conv.lastMessage || "Start chatting..."}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Right Active Conversation Stream */}
        <div
          className={`${
            mobileShowThread ? "flex" : "hidden md:flex"
          } flex-col md:col-span-8`}
        >
          {activeConv ? (
            <>
              <div className="flex items-center justify-between border-b px-4 py-3.5 sm:px-5">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setMobileShowThread(false)}
                    aria-label="Back to conversations"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border hover:bg-muted md:hidden"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-light text-xs font-extrabold text-brand">
                    {activeConv.otherUserName.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <p className="text-sm font-bold">{activeConv.otherUserName}</p>
                  </div>
                </div>
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto p-5">
                {messages.map((m) => {
                  const mine = m.senderId === firebaseUser?.uid;
                  return (
                    <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                      <div
                        className={`max-w-[78%] rounded-2xl px-4 py-2.5 text-sm ${
                          mine ? "bg-brand text-white" : "border bg-background text-foreground"
                        }`}
                      >
                        <p className="whitespace-pre-wrap">{m.text}</p>
                        {m.createdAtText && (
                          <p
                            className={`mt-1 text-right text-xs ${
                              mine ? "text-white/75" : "text-muted-foreground"
                            }`}
                          >
                            {m.createdAtText}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
                <div ref={endRef} />
              </div>

              {sendError && (
                <div
                  role="alert"
                  className="mx-3.5 mb-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300"
                >
                  {sendError}
                </div>
              )}

              <form onSubmit={handleSend} className="flex items-center gap-2 border-t p-3.5">
                <input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={`Message ${activeConv.otherUserName}...`}
                  aria-label={`Message ${activeConv.otherUserName}`}
                  className="flex-1 rounded-xl border bg-background px-4 py-2.5 text-sm focus:border-brand focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sending || !draft.trim()}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-bold text-white hover:bg-brand-dark disabled:opacity-50"
                >
                  Send <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-light text-brand">
                <MessageSquare className="h-6 w-6" />
              </div>
              <h2 className="mt-4 font-heading text-base font-bold">Select a conversation</h2>
              <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                Real-time direct messaging synced across Akeko+ Android and Web.
              </p>
              <span className="mt-4 inline-flex items-center gap-1 text-xs text-muted-foreground">
                <Lock className="h-3 w-3" /> Private &amp; encrypted in transit
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
