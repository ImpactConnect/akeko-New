"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Users,
  Heart,
  MessageCircle,
  Send,
  Sparkles,
  Check,
  Plus,
  Calendar,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { useAuth } from "@/components/providers/app-providers";
import {
  fetchCommunityHubs,
  fetchHubEvents,
  publishCommunityPost,
  subscribePublicPosts,
  toggleJoinHub,
  toggleLikePost,
  type WebCommunityHub,
  type WebCommunityPost,
  type WebHubEvent,
} from "@/services/community-web-service";

export default function CommunityHubsPage() {
  const { firebaseUser, profile } = useAuth();
  const [hubs, setHubs] = useState<WebCommunityHub[]>([]);
  const [hubsLoading, setHubsLoading] = useState(true);
  const [hubsError, setHubsError] = useState<string | null>(null);

  const [posts, setPosts] = useState<WebCommunityPost[]>([]);
  const [postsLoading, setPostsLoading] = useState(true);
  const [postsError, setPostsError] = useState<string | null>(null);

  const [activeHubId, setActiveHubId] = useState<string | null>(null);
  const [events, setEvents] = useState<WebHubEvent[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);

  const [postText, setPostText] = useState("");
  const [posting, setPosting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadHubs = useCallback(() => {
    setHubsLoading(true);
    setHubsError(null);
    fetchCommunityHubs(firebaseUser?.uid)
      .then((list) => setHubs(list))
      .catch((err: unknown) =>
        setHubsError(
          err instanceof Error ? err.message : "Failed to load community hubs."
        )
      )
      .finally(() => setHubsLoading(false));
  }, [firebaseUser?.uid]);

  useEffect(() => {
    loadHubs();
  }, [loadHubs]);

  useEffect(() => {
    setPostsLoading(true);
    setPostsError(null);
    const unsub = subscribePublicPosts(
      (livePosts) => {
        setPosts(livePosts);
        setPostsLoading(false);
      },
      () => {
        setPostsError("Could not subscribe to Firestore `posts` feed.");
        setPostsLoading(false);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const targetHub = activeHubId || hubs.find((h) => h.joined)?.id || hubs[0]?.id;
    if (!firebaseUser || !targetHub) {
      setEvents([]);
      return;
    }
    setEventsLoading(true);
    fetchHubEvents(targetHub)
      .then((list) => setEvents(list))
      .catch(() => setEvents([]))
      .finally(() => setEventsLoading(false));
  }, [firebaseUser, activeHubId, hubs]);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = postText.trim();
    if (!text || posting) return;

    if (!firebaseUser) {
      setActionError("Please sign in to publish a post to the community feed.");
      return;
    }

    setPosting(true);
    setActionError(null);
    try {
      await publishCommunityPost({
        uid: firebaseUser.uid,
        authorName: profile?.fullName || firebaseUser.displayName || "Akeko Scholar",
        authorRole: profile?.role || "student",
        text,
        hubId: activeHubId || undefined,
      });
      setPostText("");
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : "Failed to publish post."
      );
    } finally {
      setPosting(false);
    }
  };

  const handleJoinToggle = async (hub: WebCommunityHub) => {
    if (!firebaseUser) {
      setActionError("Sign in to join or leave community hubs.");
      return;
    }
    const nextJoined = !hub.joined;
    setHubs((prev) =>
      prev.map((h) =>
        h.id === hub.id
          ? { ...h, joined: nextJoined, memberCount: Math.max(0, h.memberCount + (nextJoined ? 1 : -1)) }
          : h
      )
    );
    try {
      await toggleJoinHub(firebaseUser.uid, hub.id, Boolean(hub.joined));
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : "Could not update hub membership."
      );
      loadHubs();
    }
  };

  const handleLike = async (post: WebCommunityPost) => {
    if (!firebaseUser) {
      setActionError("Sign in to like posts.");
      return;
    }
    const liked = post.likedBy.includes(firebaseUser.uid);
    try {
      await toggleLikePost(post.id, firebaseUser.uid, liked);
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : "Could not update post reaction."
      );
    }
  };

  const visiblePosts = activeHubId
    ? posts.filter((p) => p.hubId === activeHubId)
    : posts;

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      {actionError && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs font-medium text-amber-800 dark:text-amber-300">
          <span className="flex items-center gap-1.5">
            <AlertCircle className="h-4 w-4 shrink-0" /> {actionError}
          </span>
          {!firebaseUser && (
            <Link href="/sign-in" className="font-bold underline">
              Sign In
            </Link>
          )}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Column: Hubs Discovery */}
        <aside className="space-y-4 lg:col-span-3">
          <div className="rounded-2xl border bg-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-sm font-extrabold">Community Hubs</h2>
              {activeHubId && (
                <button
                  type="button"
                  onClick={() => setActiveHubId(null)}
                  className="text-[11px] font-bold text-brand hover:underline"
                >
                  All Feed
                </button>
              )}
            </div>

            {hubsLoading ? (
              <div className="flex items-center justify-center py-8 text-xs text-muted-foreground">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-brand" /> Loading hubs...
              </div>
            ) : hubsError ? (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-600 dark:text-red-400">
                <p>{hubsError}</p>
                <button type="button" onClick={loadHubs} className="mt-2 font-bold underline">
                  Retry
                </button>
              </div>
            ) : hubs.length === 0 ? (
              <div className="rounded-xl border border-dashed bg-background p-4 text-center text-xs text-muted-foreground">
                No community hubs found in Firestore yet.
              </div>
            ) : (
              <div className="space-y-2">
                {hubs.map((hub) => (
                  <div
                    key={hub.id}
                    className={`rounded-xl border p-3 transition ${
                      activeHubId === hub.id ? "border-brand bg-brand-light/60" : "bg-background"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveHubId(hub.id === activeHubId ? null : hub.id)}
                      className="w-full text-left"
                    >
                      <p className="text-xs font-bold text-foreground">{hub.name}</p>
                      <p className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground">
                        {hub.description}
                      </p>
                    </button>
                    <div className="mt-2.5 flex items-center justify-between">
                      <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
                        <Users className="h-3 w-3" /> {hub.memberCount}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleJoinToggle(hub)}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          hub.joined
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : "bg-brand text-white"
                        }`}
                      >
                        {hub.joined ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                        {hub.joined ? "Joined" : "Join"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>

        {/* Center Column: Composer + Real-Time Feed */}
        <section className="space-y-4 lg:col-span-6">
          <form onSubmit={handlePublish} className="rounded-2xl border bg-card p-4 space-y-3">
            <textarea
              rows={3}
              value={postText}
              onChange={(e) => setPostText(e.target.value)}
              placeholder={
                firebaseUser
                  ? "Share a JAMB/WAEC study tip, scholarship alert, or ask mentors a question..."
                  : "Sign in to publish to the Akeko+ Community Timeline..."
              }
              className="w-full resize-none rounded-xl border bg-background p-3 text-sm outline-none focus:border-brand"
            />
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-muted-foreground">
                {activeHubId
                  ? `Posting to ${hubs.find((h) => h.id === activeHubId)?.name || "Hub"}`
                  : "Posting to Public Scholar Timeline"}
              </span>
              <button
                type="submit"
                disabled={posting || !postText.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white hover:bg-brand-dark disabled:opacity-50"
              >
                {posting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                Post
              </button>
            </div>
          </form>

          {postsLoading ? (
            <div className="flex items-center justify-center rounded-2xl border bg-card p-10 text-xs text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-brand" /> Loading live posts from
              Firestore...
            </div>
          ) : postsError ? (
            <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-6 text-xs text-red-600 dark:text-red-400">
              {postsError}
            </div>
          ) : visiblePosts.length === 0 ? (
            <div className="rounded-2xl border border-dashed bg-card p-10 text-center space-y-1">
              <p className="font-heading text-sm font-bold">
                {activeHubId ? "No posts in this hub yet" : "No community posts yet"}
              </p>
              <p className="text-xs text-muted-foreground">
                {activeHubId
                  ? "Switch back to All Feed or write the first post in this hub."
                  : "Be the first scholar to share an update."}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {visiblePosts.map((post) => {
                const liked = firebaseUser ? post.likedBy.includes(firebaseUser.uid) : false;
                return (
                  <article key={post.id} className="rounded-2xl border bg-card p-5 space-y-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-light font-heading text-sm font-extrabold text-brand">
                        {post.authorName.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-bold">{post.authorName}</p>
                          <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold uppercase text-muted-foreground">
                            {post.authorRole}
                          </span>
                        </div>
                        <p className="text-[11px] text-muted-foreground">{post.createdAtText}</p>
                      </div>
                    </div>

                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                      {post.text}
                    </p>

                    <div className="flex items-center gap-5 border-t pt-3 text-xs text-muted-foreground">
                      <button
                        type="button"
                        onClick={() => handleLike(post)}
                        className={`inline-flex items-center gap-1.5 font-semibold transition ${
                          liked ? "text-rose-500" : "hover:text-foreground"
                        }`}
                      >
                        <Heart className={`h-4 w-4 ${liked ? "fill-rose-500" : ""}`} />
                        {post.likeCount}
                      </button>
                      <span className="inline-flex items-center gap-1.5">
                        <MessageCircle className="h-4 w-4" />
                        {post.commentCount} comments
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Column: Live Hub Events */}
        <aside className="space-y-4 lg:col-span-3">
          <div className="rounded-2xl border bg-card p-4 space-y-3">
            <h2 className="flex items-center gap-1.5 font-heading text-sm font-extrabold">
              <Calendar className="h-4 w-4 text-brand" /> Hub Events
            </h2>
            {!firebaseUser ? (
              <p className="text-xs text-muted-foreground">
                Sign in to view upcoming events scheduled inside your community hubs.
              </p>
            ) : eventsLoading ? (
              <div className="flex items-center py-4 text-xs text-muted-foreground">
                <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> Loading events...
              </div>
            ) : events.length === 0 ? (
              <p className="rounded-xl border border-dashed bg-background p-3 text-xs text-muted-foreground">
                No upcoming events scheduled for this hub yet.
              </p>
            ) : (
              events.map((ev) => (
                <div key={ev.id} className="rounded-xl border bg-background p-3">
                  <p className="text-xs font-bold">{ev.title}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">{ev.startTimeText}</p>
                </div>
              ))
            )}
            <div className="rounded-xl bg-cyan-500/10 p-3 text-[11px] text-cyan-800 dark:text-cyan-300">
              <p className="flex items-center gap-1 font-bold">
                <Sparkles className="h-3.5 w-3.5" /> Mobile &amp; Web Sync
              </p>
              <p className="mt-1">
                Posts and hub memberships update live with your Akeko+ Android feed.
              </p>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
