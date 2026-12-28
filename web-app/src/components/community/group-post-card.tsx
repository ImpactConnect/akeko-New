"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Award,
  Bookmark,
  BookOpen,
  Bot,
  Check,
  CheckCircle2,
  ExternalLink,
  FileText,
  Flame,
  Heart,
  HelpCircle,
  Loader2,
  MessageCircle,
  Mic,
  Play,
  Send,
  Share2,
  Layers,
  Trophy,
  Video,
} from "lucide-react";
import { MathMarkdown } from "@/components/ui/math-markdown";
import {
  addPostComment,
  callVerifyGroupDoubtWithAI,
  fetchPostComments,
  markDoubtVerifiedAnswer,
  resolveEmbeddableVideoUrl,
  voteOnPoll,
  type WebCommunityPost,
  type WebPostComment,
} from "@/services/community-web-service";

interface GroupPostCardProps {
  post: WebCommunityPost;
  hubId?: string;
  currentUid?: string;
  currentUserName: string;
  currentUserRole: string;
  isLeader?: boolean;
  saved?: boolean;
  onToggleLike: (post: WebCommunityPost) => void;
  onToggleSave?: (post: WebCommunityPost) => void;
  onOpenFileReader?: (file: { title: string; fileUrl: string; mimeType: string; fileName: string }) => void;
  onShareToGroup?: (post: WebCommunityPost) => void;
}

function postKindBadge(kind: WebCommunityPost["postKind"]) {
  switch (kind) {
    case "topic_share":
      return { label: "Study Topic", cls: "bg-brand-light text-brand", icon: BookOpen };
    case "tutor_recap":
      return { label: "AI Tutor Recap", cls: "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300", icon: Bot };
    case "milestone":
      return { label: "Study Milestone", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300", icon: Flame };
    case "report_share":
      return { label: "Shared Report", cls: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300", icon: Award };
    case "doubt_qa":
      return { label: "Peer Doubt Q&A", cls: "bg-brand-light text-brand", icon: HelpCircle };
    case "poll":
      return { label: "Poll / Quick Quiz", cls: "bg-purple-500/15 text-purple-700 dark:text-purple-300", icon: Layers };
    case "voice_note":
      return { label: "Voice Note", cls: "bg-rose-500/15 text-rose-700 dark:text-rose-300", icon: Mic };
    case "video_link":
      return { label: "Study Video", cls: "bg-red-500/15 text-red-700 dark:text-red-300", icon: Video };
    case "file_share":
      return { label: "Readable Study File", cls: "bg-sky-500/15 text-sky-700 dark:text-sky-300", icon: FileText };
    case "cbt_announcement":
      return { label: "Timed CBT Test", cls: "bg-brand text-white", icon: Trophy };
    case "cbt_result":
      return { label: "CBT Result", cls: "bg-emerald-600 text-white", icon: Trophy };
    case "syllabus_update":
      return { label: "Group Syllabus", cls: "bg-brand-light text-brand", icon: BookOpen };
    default:
      return null;
  }
}

export function GroupPostCard({
  post,
  hubId,
  currentUid,
  currentUserName,
  currentUserRole,
  isLeader = false,
  saved = false,
  onToggleLike,
  onToggleSave,
  onOpenFileReader,
  onShareToGroup,
}: GroupPostCardProps) {
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<WebPostComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [sendingReply, setSendingReply] = useState(false);
  const [verifyingAi, setVerifyingAi] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);

  // Optimistic poll vote state
  const [localPollOptions, setLocalPollOptions] = useState(post.pollOptions || null);
  const [localUserVotes, setLocalUserVotes] = useState(post.userVotes || {});
  const [localVerifiedId, setLocalVerifiedId] = useState(post.verifiedAnswerCommentId || null);

  const liked = currentUid ? post.likedBy.includes(currentUid) : false;
  const badge = postKindBadge(post.postKind);
  const BadgeIcon = badge?.icon;
  const att = (post.attachment || {}) as Record<string, unknown>;

  const effectivePollOptions = localPollOptions || post.pollOptions || null;
  const myVoteIdx = currentUid ? localUserVotes[currentUid] ?? post.userVotes?.[currentUid] : undefined;
  const totalPollVotes = (effectivePollOptions || []).reduce((sum, o) => sum + o.votes, 0);

  const handleToggleComments = async () => {
    const next = !commentsOpen;
    setCommentsOpen(next);
    if (next && comments.length === 0) {
      setLoadingComments(true);
      try {
        const list = await fetchPostComments(post.id, hubId);
        setComments(list);
      } finally {
        setLoadingComments(false);
      }
    }
  };

  const handleAddReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUid || !replyText.trim() || sendingReply) return;
    setSendingReply(true);
    try {
      const created = await addPostComment({
        postId: post.id,
        hubId,
        uid: currentUid,
        authorName: currentUserName,
        authorRole: currentUserRole,
        text: replyText.trim(),
      });
      setComments((prev) => [...prev, created]);
      setReplyText("");
    } finally {
      setSendingReply(false);
    }
  };

  const handleVerifyWithAi = async () => {
    if (!hubId || verifyingAi) return;
    setVerifyingAi(true);
    setCommentsOpen(true);
    try {
      const res = await callVerifyGroupDoubtWithAI({ hubId, postId: post.id });
      const fresh = await fetchPostComments(post.id, hubId);
      setComments(fresh.length > 0 ? fresh : [
        ...comments,
        {
          id: res.commentId,
          authorId: "akeko_ai_tutor",
          authorName: "Akeko+ AI Tutor (Verified)",
          authorRole: "ai_tutor",
          isAiVerified: true,
          text: res.text,
          createdAtText: "Just now",
        },
      ]);
    } finally {
      setVerifyingAi(false);
    }
  };

  const handleVote = async (idx: number) => {
    if (!currentUid || myVoteIdx !== undefined || !effectivePollOptions) return;
    const updatedOpts = effectivePollOptions.map((o, i) =>
      i === idx ? { ...o, votes: o.votes + 1 } : o
    );
    const updatedVotes = { ...localUserVotes, [currentUid]: idx };
    setLocalPollOptions(updatedOpts);
    setLocalUserVotes(updatedVotes);
    await voteOnPoll({
      hubId,
      postId: post.id,
      uid: currentUid,
      optionIndex: idx,
      currentOptions: effectivePollOptions,
      currentUserVotes: post.userVotes || {},
    }).catch(() => {});
  };

  const handleCopyShare = () => {
    const shareText = `${post.authorName} on Akeko+: ${post.text.slice(0, 180)}`;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(shareText);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2000);
    }
  };

  const videoInfo =
    post.postKind === "video_link" && typeof att.videoUrl === "string"
      ? resolveEmbeddableVideoUrl(att.videoUrl)
      : null;

  return (
    <article className="rounded-xl border bg-card p-5 space-y-3.5 shadow-sm">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-light font-heading text-sm font-extrabold text-brand">
            {post.authorName.charAt(0).toUpperCase()}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="text-sm font-bold">{post.authorName}</p>
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-bold uppercase text-muted-foreground">
                {post.authorRole}
              </span>
              {post.category && !hubId && (
                <span className="rounded-full bg-brand-light/70 px-2 py-0.5 text-xs font-bold text-brand">
                  {post.category}
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground">{post.createdAtText}</p>
          </div>
        </div>

        {badge && BadgeIcon && (
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-extrabold ${badge.cls}`}
          >
            <BadgeIcon className="h-3 w-3" /> {badge.label}
          </span>
        )}
      </div>

      {/* Body Text */}
      <div className="text-sm leading-relaxed text-foreground">
        <MathMarkdown content={post.text} />
      </div>

      {/* 1. Topic Share / Tutor Recap Quick Action Card */}
      {(post.postKind === "topic_share" || post.postKind === "tutor_recap") &&
        Boolean(att.subject || att.topic) && (
          <div className="rounded-2xl border border-brand/25 bg-brand-light/25 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs">
              <p className="font-extrabold text-brand">
                {String(att.subject || "Study Topic")}
                {att.topic ? ` · ${String(att.topic)}` : ""}
              </p>
              {Boolean(att.outlineSummary) && (
                <p className="mt-0.5 text-xs text-muted-foreground line-clamp-2">
                  {String(att.outlineSummary)}
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                href={`/tutor?openSubject=${encodeURIComponent(
                  String(att.subject || "General")
                )}&openTopic=${encodeURIComponent(String(att.topic || att.subject || ""))}`}
                className="inline-flex items-center gap-1 rounded-xl bg-brand px-3 py-1.5 text-xs font-extrabold text-white hover:bg-brand-dark"
              >
                <Bot className="h-3.5 w-3.5" /> Study with AI Tutor
              </Link>
              <Link
                href={`/exam-prep?drillSubject=${encodeURIComponent(
                  String(att.subject || "General")
                )}&drillTopic=${encodeURIComponent(String(att.topic || ""))}`}
                className="inline-flex items-center gap-1 rounded-xl border bg-card px-3 py-1.5 text-xs font-bold hover:border-brand"
              >
                Drill 10 Qs
              </Link>
            </div>
          </div>
        )}

      {/* 2. Voice Note Player */}
      {post.postKind === "voice_note" && typeof att.audioUrl === "string" && (
        <div className="rounded-2xl border border-rose-500/25 bg-rose-500/5 p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-rose-700 dark:text-rose-300">
            <span className="inline-flex items-center gap-1.5">
              <Mic className="h-3.5 w-3.5" /> Voice Note Recording
            </span>
            {typeof att.durationSec === "number" && (
              <span>
                {Math.floor(att.durationSec / 60)}:
                {String(att.durationSec % 60).padStart(2, "0")}
              </span>
            )}
          </div>
          <audio controls src={att.audioUrl} className="w-full h-10" preload="metadata" />
        </div>
      )}

      {/* 3. Embedded Study Video Link */}
      {videoInfo && (
        <div className="overflow-hidden rounded-2xl border bg-background">
          {videoInfo.provider !== "link" ? (
            <div className="aspect-video w-full">
              <iframe
                src={videoInfo.embedUrl}
                title="Shared Study Video"
                className="h-full w-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          ) : (
            <a
              href={videoInfo.originalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-3 p-4 text-xs font-bold hover:bg-muted/50"
            >
              <span className="flex items-center gap-2 truncate">
                <Play className="h-4 w-4 text-red-500 shrink-0" />
                {videoInfo.originalUrl}
              </span>
              <ExternalLink className="h-4 w-4 shrink-0 text-brand" />
            </a>
          )}
        </div>
      )}

      {/* 4. In-Group Readable Study File */}
      {post.postKind === "file_share" && typeof att.fileUrl === "string" && (
        <div className="rounded-2xl border border-sky-500/30 bg-sky-500/5 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400">
              <FileText className="h-5 w-5" />
            </span>
            <div className="min-w-0 text-xs">
              <p className="font-extrabold truncate">
                {String(att.title || att.fileName || "Study Document")}
              </p>
              <p className="text-xs text-muted-foreground truncate">
                {String(att.fileName || "Document")}
                {typeof att.sizeBytes === "number"
                  ? ` · ${(att.sizeBytes / (1024 * 1024)).toFixed(2)} MB`
                  : ""}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {onOpenFileReader && (
              <button
                type="button"
                onClick={() =>
                  onOpenFileReader({
                    title: String(att.title || att.fileName || "Study Document"),
                    fileUrl: String(att.fileUrl),
                    mimeType: String(att.mimeType || "application/pdf"),
                    fileName: String(att.fileName || "file"),
                  })
                }
                className="rounded-xl bg-brand px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-brand-dark"
              >
                Read Inside Group
              </button>
            )}
            <a
              href={String(att.fileUrl)}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-xl border bg-card px-3 py-1.5 text-xs font-bold hover:border-brand"
            >
              Open Tab
            </a>
          </div>
        </div>
      )}

      {/* 5. Timed CBT Announcement / Auto-Posted Result Card */}
      {post.postKind === "cbt_announcement" && typeof att.challengeCode === "string" && (
        <div className="rounded-2xl border border-brand/35 bg-brand-light/30 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs space-y-0.5">
            <p className="font-extrabold text-brand">
              {String(att.title || "Timed Group CBT")} · Code: {String(att.challengeCode)}
            </p>
            <p className="text-xs text-muted-foreground">
              {String(att.subject || "")} · {String(att.questionCount || 10)} Qs ·{" "}
              {String(att.durationMinutes || 15)} mins
              {typeof att.closingDateIso === "string"
                ? ` · Closes ${new Date(att.closingDateIso).toLocaleString()}`
                : ""}
            </p>
          </div>
          <Link
            href={`/exam-prep?challenge=${encodeURIComponent(String(att.challengeCode))}`}
            className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-white shadow-sm"
          >
            <Play className="h-3.5 w-3.5 fill-current" /> Take Timed CBT →
          </Link>
        </div>
      )}

      {post.postKind === "cbt_result" && typeof att.challengeCode === "string" && (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 font-heading text-sm font-extrabold text-emerald-600 dark:text-emerald-400">
              {typeof att.scorePercent === "number" ? (
                `${att.scorePercent}%`
              ) : (
                <Check className="h-4 w-4" />
              )}
            </span>
            <div>
              <p className="font-extrabold">{String(att.testTitle || "Timed Group CBT")}</p>
              <p className="text-xs text-muted-foreground">
                {typeof att.rank === "number" ? `Rank #${att.rank}` : "Completed"}
                {att.timeStr ? ` · ${String(att.timeStr)}` : ""}
              </p>
            </div>
          </div>
          <Link
            href={`/exam-prep?challenge=${encodeURIComponent(String(att.challengeCode))}`}
            className="rounded-xl border bg-card px-3 py-1.5 text-xs font-bold hover:border-brand"
          >
            Take / Challenge →
          </Link>
        </div>
      )}

      {/* 6. Shared Report Card (Exam / Career) */}
      {post.postKind === "report_share" && Boolean(att.reportTitle) && (
        <div className="rounded-2xl border border-indigo-500/25 bg-indigo-500/5 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div>
            <p className="font-extrabold text-indigo-700 dark:text-indigo-300">
              {String(att.reportTitle)}
            </p>
            {Boolean(att.highlight) && (
              <p className="mt-0.5 text-xs text-muted-foreground">{String(att.highlight)}</p>
            )}
          </div>
          {typeof att.shareUrl === "string" && att.shareUrl && (
            <a
              href={att.shareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white"
            >
              Open Report <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      )}

      {/* 7. Interactive Poll / Quick Quiz */}
      {effectivePollOptions && effectivePollOptions.length > 0 && (
        <div className="space-y-2 rounded-2xl border bg-background p-4">
          {effectivePollOptions.map((opt, idx) => {
            const pct =
              totalPollVotes > 0 ? Math.round((opt.votes / totalPollVotes) * 100) : 0;
            const voted = myVoteIdx !== undefined;
            const isMyChoice = myVoteIdx === idx;
            const isCorrectQuiz =
              voted &&
              typeof post.pollCorrectIndex === "number" &&
              post.pollCorrectIndex === idx;
            const isWrongChoice =
              voted &&
              isMyChoice &&
              typeof post.pollCorrectIndex === "number" &&
              post.pollCorrectIndex !== idx;

            return (
              <button
                key={opt.id}
                type="button"
                disabled={voted || !currentUid}
                onClick={() => void handleVote(idx)}
                className={`relative w-full overflow-hidden rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold transition ${
                  isCorrectQuiz
                    ? "border-emerald-500 bg-emerald-500/10"
                    : isWrongChoice
                      ? "border-rose-500 bg-rose-500/10"
                      : isMyChoice
                        ? "border-brand bg-brand-light/40"
                        : "bg-card hover:border-brand/50"
                }`}
              >
                {voted && (
                  <div
                    className={`absolute inset-y-0 left-0 ${
                      isCorrectQuiz ? "bg-emerald-500/15" : "bg-brand/10"
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                )}
                <div className="relative flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5">
                    {isCorrectQuiz && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />}
                    {opt.text}
                  </span>
                  {voted && (
                    <span className="shrink-0 text-xs font-extrabold">
                      {pct}% ({opt.votes})
                    </span>
                  )}
                </div>
              </button>
            );
          })}
          <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
            <span>
              {totalPollVotes} vote{totalPollVotes === 1 ? "" : "s"}
              {typeof post.pollCorrectIndex === "number" ? " · Concept Quiz Poll" : " · Group Poll"}
            </span>
            {myVoteIdx !== undefined && post.pollExplanation && (
              <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                Explanation: {post.pollExplanation}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Action Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3 text-xs text-muted-foreground">
        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={() => onToggleLike(post)}
            className={`inline-flex items-center gap-1.5 font-semibold transition ${
              liked ? "text-rose-500" : "hover:text-foreground"
            }`}
          >
            <Heart className={`h-4 w-4 ${liked ? "fill-rose-500" : ""}`} />
            {post.likeCount}
          </button>

          <button
            type="button"
            onClick={() => void handleToggleComments()}
            className="inline-flex items-center gap-1.5 font-semibold hover:text-foreground"
          >
            <MessageCircle className="h-4 w-4" />
            {Math.max(post.commentCount, comments.length)} comments
          </button>

          {hubId && post.postKind === "doubt_qa" && (
            <button
              type="button"
              disabled={verifyingAi}
              onClick={() => void handleVerifyWithAi()}
              className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/15 px-2.5 py-1 text-xs font-extrabold text-cyan-700 dark:text-cyan-300 hover:bg-cyan-500/25 disabled:opacity-50"
            >
              {verifyingAi ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Layers className="h-3 w-3" />
              )}
              Verify with AI Tutor
            </button>
          )}
        </div>

        <div className="flex items-center gap-3">
          {onToggleSave && (
            <button
              type="button"
              onClick={() => onToggleSave(post)}
              className={`inline-flex items-center gap-1 font-semibold ${
                saved ? "text-brand" : "hover:text-foreground"
              }`}
            >
              <Bookmark className={`h-4 w-4 ${saved ? "fill-current" : ""}`} />
              {saved ? "Saved" : "Save"}
            </button>
          )}
          {onShareToGroup && (
            <button
              type="button"
              onClick={() => onShareToGroup(post)}
              className="inline-flex items-center gap-1 font-semibold hover:text-brand"
            >
              <Share2 className="h-3.5 w-3.5" /> Share to Group
            </button>
          )}
          <button
            type="button"
            onClick={handleCopyShare}
            className="inline-flex items-center gap-1 font-semibold hover:text-foreground"
          >
            <Share2 className="h-3.5 w-3.5" /> {copiedShare ? "Copied!" : "Copy"}
          </button>
        </div>
      </div>

      {/* Expandable Threaded Comments Drawer */}
      {commentsOpen && (
        <div className="space-y-3 rounded-2xl border bg-background p-4">
          {loadingComments ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-brand" /> Loading replies...
            </div>
          ) : comments.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No replies yet — start the discussion below!
            </p>
          ) : (
            <div className="space-y-2.5">
              {comments.map((c) => {
                const isBest = localVerifiedId === c.id;
                return (
                  <div
                    key={c.id}
                    className={`rounded-xl border p-3 text-xs space-y-1 ${
                      c.isAiVerified
                        ? "border-cyan-500/35 bg-cyan-500/5"
                        : isBest
                          ? "border-emerald-500/40 bg-emerald-500/5"
                          : "bg-card"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="font-extrabold">{c.authorName}</span>
                        {c.isAiVerified && (
                          <span className="rounded-full bg-cyan-500/20 px-2 py-0.5 text-xs font-extrabold text-cyan-700 dark:text-cyan-300">
                            AI Verified Solution
                          </span>
                        )}
                        {isBest && (
                          <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
                            Best Answer
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-muted-foreground">{c.createdAtText}</span>
                        {hubId &&
                          post.postKind === "doubt_qa" &&
                          !isBest &&
                          (isLeader || currentUid === post.authorId) && (
                            <button
                              type="button"
                              onClick={() => {
                                setLocalVerifiedId(c.id);
                                void markDoubtVerifiedAnswer(hubId, post.id, c.id).catch(() => {});
                              }}
                              className="text-xs font-bold text-emerald-600 hover:underline"
                            >
                              Mark Best
                            </button>
                          )}
                      </div>
                    </div>
                    <MathMarkdown content={c.text} />
                  </div>
                );
              })}
            </div>
          )}

          {currentUid && (
            <form onSubmit={handleAddReply} className="flex items-center gap-2 pt-1">
              <input
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="Write a helpful reply or explanation..."
                className="flex-1 rounded-xl border bg-card px-3 py-2 text-xs focus:outline-none focus:border-brand"
              />
              <button
                type="submit"
                disabled={sendingReply || !replyText.trim()}
                className="inline-flex h-8 items-center gap-1 rounded-xl bg-brand px-3 text-xs font-bold text-white disabled:opacity-50"
              >
                {sendingReply ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
              </button>
            </form>
          )}
        </div>
      )}
    </article>
  );
}
