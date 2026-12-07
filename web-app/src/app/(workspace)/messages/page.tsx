"use client";

import { useEffect, useRef, useState } from "react";
import { MessageSquare, Send, Lock, Search } from "lucide-react";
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
  const [messages, setMessages] = useState<WebDirectMessage[]>([]);
  const [filter, setFilter] = useState("");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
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
    try {
      await sendDirectMessage({
        conversationId: activeConv.id,
        senderId: firebaseUser.uid,
        otherUserId: activeConv.otherUserId,
        text,
      });
      setDraft("");
    } finally {
      setSending(false);
    }
  };

  const filtered = conversations.filter((c) =>
    c.otherUserName.toLowerCase().includes(filter.toLowerCase())
  );

  return (
    <div className="mx-auto max-w-6xl">
      <div className="grid h-[620px] overflow-hidden rounded-3xl border bg-card md:grid-cols-12">
        {/* Left Thread List */}
        <div className="flex flex-col border-r md:col-span-4">
          <div className="border-b p-4 space-y-3">
            <h1 className="font-heading text-lg font-extrabold">Direct Messages</h1>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Search mentors or peers..."
                className="w-full rounded-xl border bg-background py-2 pl-8 pr-3 text-xs outline-none focus:border-brand"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {!firebaseUser ? (
              <div className="m-3 rounded-2xl border border-dashed bg-background p-5 text-center text-xs text-muted-foreground">
                Sign in with your Akeko+ account to load your live Firestore conversations.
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
                  onClick={() => setActiveConv(conv)}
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
                        <span className="rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-bold text-white">
                          {conv.unreadCount}
                        </span>
                      )}
                    </div>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {conv.lastMessage || "Start chatting..."}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Right Active Conversation Stream */}
        <div className="flex flex-col md:col-span-8">
          {activeConv ? (
            <>
              <div className="flex items-center justify-between border-b px-5 py-3.5">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-light text-xs font-extrabold text-brand">
                    {activeConv.otherUserName.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <p className="text-sm font-bold">{activeConv.otherUserName}</p>
                    <p className="text-[11px] text-emerald-600 dark:text-emerald-400">
                      Synced live with mobile inbox
                    </p>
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
                            className={`mt-1 text-right text-[10px] ${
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

              <form onSubmit={handleSend} className="flex items-center gap-2 border-t p-3.5">
                <input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={`Message ${activeConv.otherUserName}...`}
                  className="flex-1 rounded-xl border bg-background px-4 py-2.5 text-sm outline-none focus:border-brand"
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
                Real-time direct messaging synced across Akeko+ Android and Web via Firestore `conversations`.
              </p>
              <span className="mt-4 inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                <Lock className="h-3 w-3" /> Secured by Firebase Auth &amp; Firestore Rules
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
