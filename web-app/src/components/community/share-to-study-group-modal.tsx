"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, Send, Users, X } from "lucide-react";
import {
  fetchCommunityHubs,
  publishGroupPost,
  type GroupPostKind,
  type WebCommunityHub,
} from "@/services/community-web-service";
import { useAuth } from "@/components/providers/app-providers";

interface ShareToStudyGroupModalProps {
  open: boolean;
  onClose: () => void;
  postKind: GroupPostKind;
  defaultText: string;
  attachment?: Record<string, unknown> | null;
  title?: string;
}

export function ShareToStudyGroupModal({
  open,
  onClose,
  postKind,
  defaultText,
  attachment,
  title = "Share to a Study Group",
}: ShareToStudyGroupModalProps) {
  const { firebaseUser, profile } = useAuth();
  const [groups, setGroups] = useState<WebCommunityHub[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedHubId, setSelectedHubId] = useState("");
  const [note, setNote] = useState(defaultText);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!open || !firebaseUser) return;
    setNote(defaultText);
    setDone(false);
    setLoading(true);
    fetchCommunityHubs(firebaseUser.uid)
      .then((list) => {
        const joined = list.filter((h) => h.joined);
        setGroups(joined);
        if (joined[0]) setSelectedHubId(joined[0].id);
      })
      .finally(() => setLoading(false));
  }, [open, firebaseUser, defaultText]);

  if (!open) return null;

  const handleShare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !selectedHubId || sending) return;
    setSending(true);
    try {
      await publishGroupPost({
        hubId: selectedHubId,
        uid: firebaseUser.uid,
        authorName: profile?.fullName || profile?.displayName || "Akeko Scholar",
        authorRole: profile?.role || "student",
        postKind,
        text: note.trim() || defaultText,
        attachment: attachment || null,
      });
      setDone(true);
      setTimeout(() => {
        setDone(false);
        onClose();
      }, 1100);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/65 p-4">
      <div className="w-full max-w-md rounded-xl border bg-card p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 font-heading text-base font-extrabold">
            <Users className="h-4 w-4 text-brand" /> {title}
          </h3>
          <button type="button" onClick={onClose} className="rounded-lg p-1 hover:bg-muted">
            <X className="h-4 w-4" />
          </button>
        </div>

        {done ? (
          <div className="py-6 text-center space-y-2">
            <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-500" />
            <p className="text-sm font-extrabold">Shared to your Study Group!</p>
          </div>
        ) : loading ? (
          <div className="flex items-center justify-center py-8 text-xs text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-brand" /> Loading your study groups...
          </div>
        ) : groups.length === 0 ? (
          <p className="rounded-2xl border border-dashed bg-background p-5 text-center text-xs text-muted-foreground">
            You haven&apos;t joined any Study Group yet. Visit Community Hubs to join or enter a Sponsor/Invite code first!
          </p>
        ) : (
          <form onSubmit={handleShare} className="space-y-3.5">
            <div>
              <label className="text-xs font-bold">Choose Study Group</label>
              <select
                value={selectedHubId}
                onChange={(e) => setSelectedHubId(e.target.value)}
                className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs font-semibold focus:outline-none focus:border-brand"
              >
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.subject})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-bold">Message to Group</label>
              <textarea
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="mt-1 w-full rounded-xl border bg-background p-3 text-xs focus:outline-none focus:border-brand"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={sending}
                className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-white disabled:opacity-50"
              >
                {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                Share Now
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
