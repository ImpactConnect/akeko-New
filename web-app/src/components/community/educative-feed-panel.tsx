"use client";

import { useEffect, useMemo, useState } from "react";
import { Award, Bookmark, Loader2, Send, Layers } from "lucide-react";
import {
  fetchSavedPostIds,
  publishCommunityPost,
  subscribePublicPosts,
  toggleLikePost,
  toggleSavePost,
  type WebCommunityHub,
  type WebCommunityPost,
} from "@/services/community-web-service";
import type { AkekoUser } from "@/types/models";
import { GroupPostCard } from "@/components/community/group-post-card";

const FEED_CATEGORIES = [
  "All",
  "Study Tips",
  "Exam Alerts",
  "Scholarships",
  "Career Advice",
  "Q&A",
  "Saved",
];

interface EducativeFeedPanelProps {
  uid?: string;
  profile: AkekoUser | null;
  joinedGroups: WebCommunityHub[];
  onSharePostToGroup: (post: WebCommunityPost) => void;
}

export function EducativeFeedPanel({
  uid,
  profile,
  onSharePostToGroup,
}: EducativeFeedPanelProps) {
  const [posts, setPosts] = useState<WebCommunityPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [categoryFilter, setCategoryFilter] = useState("All");

  // Composer
  const [postCategory, setPostCategory] = useState("Study Tips");
  const [isPoll, setIsPoll] = useState(false);
  const [pollOpts, setPollOpts] = useState(["", "", ""]);
  const [text, setText] = useState("");
  const [posting, setPosting] = useState(false);

  const userName = profile?.fullName || profile?.displayName || "Akeko Scholar";
  const userRole = profile?.role || "student";

  useEffect(() => {
    setLoading(true);
    const unsub = subscribePublicPosts(
      (list) => {
        setPosts(list);
        setLoading(false);
      },
      () => setLoading(false)
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!uid) return;
    void fetchSavedPostIds(uid).then(setSavedIds);
  }, [uid]);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid || !text.trim() || posting) return;
    setPosting(true);
    try {
      await publishCommunityPost({
        uid,
        authorName: userName,
        authorRole: userRole,
        text,
        category: postCategory,
        postKind: isPoll ? "poll" : "discussion",
        pollOptions: isPoll ? pollOpts : undefined,
      });
      setText("");
      setIsPoll(false);
      setPollOpts(["", "", ""]);
    } finally {
      setPosting(false);
    }
  };

  const handleToggleSave = async (post: WebCommunityPost) => {
    if (!uid) return;
    const currentlySaved = savedIds.includes(post.id);
    setSavedIds((prev) =>
      currentlySaved ? prev.filter((id) => id !== post.id) : [...prev, post.id]
    );
    await toggleSavePost(uid, post.id, currentlySaved).catch(() => {});
  };

  const visiblePosts = useMemo(() => {
    if (categoryFilter === "All") return posts;
    if (categoryFilter === "Saved") return posts.filter((p) => savedIds.includes(p.id));
    return posts.filter(
      (p) => (p.category || "Study Tips").toLowerCase() === categoryFilter.toLowerCase()
    );
  }, [posts, categoryFilter, savedIds]);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {/* Category Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {FEED_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`inline-flex items-center gap-1 rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
              categoryFilter === cat
                ? "border-brand bg-brand text-white"
                : "bg-card text-muted-foreground hover:border-brand/50"
            }`}
          >
            {cat === "Saved" && <Bookmark className="h-3 w-3" />}
            {cat}
          </button>
        ))}
      </div>

      {/* Educative Post Composer */}
      {uid && (
        <form onSubmit={handlePublish} className="rounded-xl border bg-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-brand" />
              <span className="text-xs font-extrabold">Share Educative Update or Question</span>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={postCategory}
                onChange={(e) => setPostCategory(e.target.value)}
                className="rounded-lg border bg-background px-2.5 py-1 text-xs font-bold focus:outline-none"
              >
                {FEED_CATEGORIES.filter((c) => c !== "All" && c !== "Saved").map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setIsPoll((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold ${
                  isPoll ? "border-brand bg-brand-light text-brand" : "bg-background"
                }`}
              >
                <Award className="h-3 w-3" /> Poll
              </button>
            </div>
          </div>

          <textarea
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Share a study tip, exam update, scholarship alert, or ask the community..."
            className="w-full resize-none rounded-2xl border bg-background p-3 text-sm focus:outline-none focus:border-brand"
          />

          {isPoll && (
            <div className="space-y-2 rounded-2xl border bg-background p-3">
              {pollOpts.map((opt, idx) => (
                <input
                  key={idx}
                  value={opt}
                  onChange={(e) =>
                    setPollOpts((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                  }
                  placeholder={`Poll Option ${idx + 1}`}
                  className="w-full rounded-xl border bg-card px-3 py-1.5 text-xs focus:outline-none focus:border-brand"
                />
              ))}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={posting || !text.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-extrabold text-white hover:bg-brand-dark disabled:opacity-50"
            >
              {posting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              Publish to Feed
            </button>
          </div>
        </form>
      )}

      {/* Feed Stream */}
      {loading ? (
        <div className="flex items-center justify-center py-12 text-xs text-muted-foreground">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-brand" /> Loading educative feed...
        </div>
      ) : visiblePosts.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-card p-10 text-center text-xs text-muted-foreground">
          No posts in this category yet.
        </div>
      ) : (
        <div className="space-y-4">
          {visiblePosts.map((post) => (
            <GroupPostCard
              key={post.id}
              post={post}
              currentUid={uid}
              currentUserName={userName}
              currentUserRole={userRole}
              saved={savedIds.includes(post.id)}
              onToggleLike={(p) =>
                uid && void toggleLikePost(p.id, uid, p.likedBy.includes(uid))
              }
              onToggleSave={(p) => void handleToggleSave(p)}
              onShareToGroup={(p) => onSharePostToGroup(p)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
