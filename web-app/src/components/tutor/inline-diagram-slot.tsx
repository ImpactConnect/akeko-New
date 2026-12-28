"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  RefreshCw,
  Sparkles,
  Zap,
} from "lucide-react";
import type { SuggestedVisualMeta, VisualPlacementMeta } from "@/services/tutor-web-service";

function parseTopLevelMarkdownBlocks(markdown: string): string[] {
  const lines = String(markdown || "").replace(/\r\n/g, "\n").split("\n");
  const blocks: string[] = [];
  let buf: string[] = [];
  let inFence = false;

  const flush = () => {
    const joined = buf.join("\n").trim();
    if (joined) blocks.push(joined);
    buf = [];
  };

  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      buf.push(line);
      continue;
    }
    if (!inFence && line.trim() === "") {
      flush();
    } else {
      buf.push(line);
    }
  }
  flush();
  return blocks;
}

function resolveDefaultAnchorIndex(blocks: string[]): number {
  const trapIdx = blocks.findIndex((b) =>
    /(?:^|\n)\s*(?:#{1,4}\s*)?(?:\*\*)?(?:common\s+exam\s+traps|exam\s+traps|closing\s+note)\b/i.test(
      b
    )
  );
  return trapIdx > 0 ? trapIdx - 1 : Math.max(0, blocks.length - 1);
}

/**
 * Splits markdown into logical top-level blocks (preserving fenced code blocks)
 * and partitions it at `placement.afterBlockIndex` for a single inline diagram.
 */
export function splitMarkdownAtVisualAnchor(
  markdown: string,
  placement?: VisualPlacementMeta | null
): { before: string; after: string } {
  const blocks = parseTopLevelMarkdownBlocks(markdown);
  if (blocks.length === 0) return { before: "", after: "" };

  const anchorIdx =
    placement && typeof placement.afterBlockIndex === "number" && placement.afterBlockIndex >= 0
      ? Math.min(placement.afterBlockIndex, blocks.length - 1)
      : resolveDefaultAnchorIndex(blocks);

  return {
    before: blocks.slice(0, anchorIdx + 1).join("\n\n"),
    after: blocks.slice(anchorIdx + 1).join("\n\n"),
  };
}

/**
 * Interleaves Markdown text segments with 1..N inline diagrams at their exact
 * `visualPlacement.afterBlockIndex` positions.
 */
export function interleaveMarkdownWithVisuals<T extends { visualPlacement?: VisualPlacementMeta | null }>(
  markdown: string,
  visuals: T[]
): Array<{ kind: "markdown"; text: string } | { kind: "visual"; visual: T; visualIndex: number }> {
  const blocks = parseTopLevelMarkdownBlocks(markdown);
  if (visuals.length === 0) {
    return markdown.trim() ? [{ kind: "markdown", text: markdown }] : [];
  }
  if (blocks.length === 0) {
    return visuals.map((visual, visualIndex) => ({ kind: "visual", visual, visualIndex }));
  }

  const defaultIdx = resolveDefaultAnchorIndex(blocks);
  const byBlock = new Map<number, Array<{ visual: T; visualIndex: number }>>();
  visuals.forEach((visual, visualIndex) => {
    const rawIdx = visual.visualPlacement?.afterBlockIndex;
    const anchorIdx =
      typeof rawIdx === "number" && rawIdx >= 0
        ? Math.min(rawIdx, blocks.length - 1)
        : defaultIdx;
    const arr = byBlock.get(anchorIdx) || [];
    arr.push({ visual, visualIndex });
    byBlock.set(anchorIdx, arr);
  });

  const out: Array<
    { kind: "markdown"; text: string } | { kind: "visual"; visual: T; visualIndex: number }
  > = [];
  let textBuf: string[] = [];

  const flushText = () => {
    if (textBuf.length > 0) {
      out.push({ kind: "markdown", text: textBuf.join("\n\n") });
      textBuf = [];
    }
  };

  blocks.forEach((blk, idx) => {
    textBuf.push(blk);
    const attached = byBlock.get(idx);
    if (attached && attached.length > 0) {
      flushText();
      attached.forEach(({ visual, visualIndex }) => {
        out.push({ kind: "visual", visual, visualIndex });
      });
    }
  });
  flushText();
  return out;
}

interface InlineDiagramSlotProps {
  title: string;
  imageUrl?: string | null;
  suggestedVisual?: SuggestedVisualMeta | null;
  attribution?: string | null;
  fromCache?: boolean;
  isGenerating?: boolean;
  error?: string | null;
  isUnlimitedUser?: boolean;
  userCredits?: number;
  todayVisualUsed?: number;
  defaultExpanded?: boolean;
  onViewOrGenerate: () => void;
  onZoom?: (url: string, title: string) => void;
}

export function InlineDiagramSlot({
  title,
  imageUrl,
  suggestedVisual,
  attribution,
  fromCache,
  isGenerating = false,
  error = null,
  isUnlimitedUser = false,
  userCredits = 0,
  todayVisualUsed = 0,
  defaultExpanded = false,
  onViewOrGenerate,
  onZoom,
}: InlineDiagramSlotProps) {
  const [expanded, setExpanded] = useState<boolean>(Boolean(defaultExpanded || imageUrl));

  // Automatically expand when generation starts, completes, or hits a limit/error
  useEffect(() => {
    if (isGenerating || imageUrl || error) {
      setExpanded(true);
    }
  }, [isGenerating, imageUrl, error]);

  const effectiveTitle = title || suggestedVisual?.title || "Labeled Textbook Diagram";
  const isSaved = Boolean(imageUrl);
  const isCachedFree = Boolean(suggestedVisual?.cached || (suggestedVisual?.creditCost ?? 3) <= 0);
  const creditCost = suggestedVisual?.creditCost ?? 3;
  const proLimit = suggestedVisual?.proDailyLimit ?? 8;
  const proRemaining = Math.max(0, proLimit - todayVisualUsed);
  const needsCredits = !isSaved && !isCachedFree && !isUnlimitedUser;
  const isDailyQuotaError = Boolean(
    error && /(upgrade your plan|daily limit|quota_exceeded|reset)/i.test(error)
  );
  const insufficientCredits = needsCredits && userCredits < creditCost;

  const handleToggleClick = () => {
    if (isGenerating) return;
    if (isSaved) {
      setExpanded((prev) => !prev);
      return;
    }
    setExpanded(true);
    onViewOrGenerate();
  };

  return (
    <div className="my-3.5 overflow-hidden rounded-xl border border-brand/25 bg-gradient-to-br from-brand/5 via-background to-background shadow-sm">
      {/* Compact Inline Header Strip (Always visible with zero text delay) */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand/12 text-brand">
            <ImageIcon className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wide text-brand">
                Diagram
              </span>
              <span className="truncate text-xs font-bold text-foreground">
                {effectiveTitle}
              </span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
              {isSaved ? (
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" />
                  {fromCache ? "Saved from Library · Free" : "Saved in session"}
                </span>
              ) : isCachedFree ? (
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300">
                  <Sparkles className="h-3 w-3" />
                  Free (Cached)
                </span>
              ) : isUnlimitedUser ? (
                <span>
                  Pro Plan ({proRemaining}/{proLimit} left today)
                </span>
              ) : (
                <span>
                  <strong className="text-foreground">{creditCost} AI Credits</strong>
                </span>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          disabled={isGenerating}
          onClick={handleToggleClick}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors disabled:opacity-60 ${
            isSaved
              ? "border border-border bg-card text-foreground hover:border-brand hover:text-brand"
              : "bg-brand text-white hover:bg-brand-dark"
          }`}
        >
          {isGenerating ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Generating...
            </>
          ) : isSaved ? (
            expanded ? (
              <>
                Hide
                <ChevronUp className="h-3.5 w-3.5" />
              </>
            ) : (
              <>
                View Diagram
                <ChevronDown className="h-3.5 w-3.5" />
              </>
            )
          ) : (
            <>
              {isCachedFree || isUnlimitedUser
                ? "View Diagram"
                : `View Diagram (${creditCost} cr)`}
              <ChevronDown className="h-3.5 w-3.5" />
            </>
          )}
        </button>
      </div>

      {/* Smooth In-Place Expandable Space */}
      <div
        className={`grid transition-[grid-template-rows] duration-300 ease-out ${
          expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
        }`}
      >
        <div className="overflow-hidden">
          <div className="border-t border-brand/15 bg-card/60 px-3.5 py-3">
            {isGenerating && !imageUrl && (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-brand/30 bg-background/80 px-4 py-6 text-center">
                <Loader2 className="h-6 w-6 animate-spin text-brand" />
                <p className="mt-2 text-xs font-bold text-foreground">
                  Generating diagram: {effectiveTitle}...
                </p>
              </div>
            )}

            {!isGenerating && imageUrl && (
              <div className="space-y-2">
                <div className="relative overflow-hidden rounded-xl border bg-white p-2.5 shadow-inner">
                  <button
                    type="button"
                    onClick={() => onZoom?.(imageUrl, effectiveTitle)}
                    className="group relative block w-full cursor-zoom-in text-left"
                    title="Click to zoom diagram fullscreen"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={imageUrl}
                      alt={effectiveTitle}
                      className="mx-auto max-h-[380px] w-full rounded-lg object-contain"
                    />
                    <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-lg bg-slate-900/75 px-2 py-1 text-[11px] font-semibold text-white opacity-90 transition-opacity group-hover:opacity-100">
                      <Maximize2 className="h-3 w-3" />
                      Zoom
                    </span>
                  </button>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span>
                    Figure: <strong className="text-foreground">{effectiveTitle}</strong>
                    {attribution ? ` · ${attribution}` : ""}
                  </span>
                </div>
              </div>
            )}

            {!isGenerating && !imageUrl && (error || insufficientCredits) && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs">
                <p className="text-amber-900 dark:text-amber-200">
                  {error ||
                    `You need ${creditCost} AI Credits to render this diagram (you have ${userCredits}).`}
                </p>
                <div className="flex items-center gap-2">
                  {isDailyQuotaError ? (
                    <Link
                      href="/credits"
                      className="inline-flex items-center gap-1 rounded-lg bg-brand px-2.5 py-1 text-[11px] font-bold text-white hover:bg-brand-dark"
                    >
                      <Zap className="h-3 w-3" /> Upgrade Plan
                    </Link>
                  ) : insufficientCredits ? (
                    <Link
                      href="/credits"
                      className="inline-flex items-center gap-1 rounded-lg bg-brand px-2.5 py-1 text-[11px] font-bold text-white hover:bg-brand-dark"
                    >
                      <Zap className="h-3 w-3" /> Top Up Credits
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={onViewOrGenerate}
                      className="inline-flex items-center gap-1 rounded-lg border bg-card px-2.5 py-1 text-[11px] font-bold text-foreground hover:border-brand"
                    >
                      <RefreshCw className="h-3 w-3" /> Retry
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
