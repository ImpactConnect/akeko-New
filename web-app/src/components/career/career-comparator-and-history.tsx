"use client";

import { useState } from "react";
import {
  Clock,
  FolderOpen,
  GitCompare,
  MessageSquare,
  Share2,
  Star,
  Trash2,
} from "lucide-react";
import type { CareerTrackStage } from "@/config/experience-tracks";
import type {
  CareerChatThread,
  CareerMatchCard,
  SavedCareerAssessmentV2,
} from "@/services/career-web-service";

function stageBadgeLabel(stage: CareerTrackStage): string {
  if (stage === "jss") return "JSS Discovery";
  if (stage === "ss") return "Senior Secondary";
  if (stage === "undergraduate") return "Higher Institution";
  return "Graduate / Pro";
}

function formatDate(ms: number): string {
  if (!ms) return "Recent";
  return new Date(ms).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

// =========================================================================
// 1. Side-by-Side Career Path Comparator (Full Matrix + 2-Path Battle)
// =========================================================================
interface CareerComparatorViewProps {
  stage: CareerTrackStage;
  matches: CareerMatchCard[];
  initialCompareSlugs: string[];
  onOpenDossier: (m: CareerMatchCard) => void;
  onAskCoachCompare: (a: CareerMatchCard, b: CareerMatchCard) => void;
}

export function CareerComparatorView({
  stage,
  matches,
  initialCompareSlugs,
  onOpenDossier,
  onAskCoachCompare,
}: CareerComparatorViewProps) {
  const [slugA, setSlugA] = useState(
    initialCompareSlugs[0] || matches[0]?.slug || ""
  );
  const [slugB, setSlugB] = useState(
    initialCompareSlugs[1] || matches[1]?.slug || matches[0]?.slug || ""
  );

  const pathA = matches.find((m) => m.slug === slugA) || matches[0];
  const pathB = matches.find((m) => m.slug === slugB) || matches[1] || matches[0];

  if (matches.length === 0) return null;

  return (
    <div className="space-y-6">
      {/* Head-to-Head 2-Path Battle */}
      {pathA && pathB && (
        <div className="rounded-3xl border bg-card p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 font-heading text-lg font-extrabold">
                <GitCompare className="h-5 w-5 text-brand" /> Head-to-Head Path Comparator
              </h3>
              <p className="text-xs text-muted-foreground">
                Compare any 2 of your {matches.length} matched paths side by side before deciding.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onAskCoachCompare(pathA, pathB)}
              className="rounded-xl bg-brand px-3.5 py-2 text-xs font-extrabold text-white hover:bg-brand-dark"
            >
              Ask AI Coach to Break the Tie
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <select
              value={pathA.slug}
              onChange={(e) => setSlugA(e.target.value)}
              className="rounded-xl border bg-background px-3 py-2.5 text-xs font-bold outline-none focus:border-brand"
            >
              {matches.map((m) => (
                <option key={m.slug} value={m.slug}>
                  #{m.rank} {m.title} ({m.matchScore}% Fit)
                </option>
              ))}
            </select>
            <select
              value={pathB.slug}
              onChange={(e) => setSlugB(e.target.value)}
              className="rounded-xl border bg-background px-3 py-2.5 text-xs font-bold outline-none focus:border-brand"
            >
              {matches.map((m) => (
                <option key={m.slug} value={m.slug}>
                  #{m.rank} {m.title} ({m.matchScore}% Fit)
                </option>
              ))}
            </select>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {[pathA, pathB].map((p, idx) => (
              <div
                key={`${p.slug}-${idx}`}
                className={`rounded-2xl border p-5 space-y-3 ${
                  p.isRecommended ? "border-brand/50 bg-brand-light/20" : "bg-background"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-brand-light px-2.5 py-0.5 text-[10px] font-extrabold text-brand">
                    {p.badge}
                  </span>
                  <span className="font-heading text-base font-extrabold text-emerald-600 dark:text-emerald-400">
                    {p.matchScore}% Match
                  </span>
                </div>
                <h4 className="font-heading text-lg font-extrabold">{p.title}</h4>
                <p className="text-xs text-muted-foreground">{p.shortSummary}</p>

                <div className="space-y-2 border-t pt-3 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">5-Year Relevance:</span>
                    <span className="font-bold text-right">
                      {p.relevance5YrScore}/100 ({p.aiImpact || p.relevance5YrLabel})
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">Opportunity Frequency:</span>
                    <span className="font-bold text-right">{p.opportunityFrequency}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">Transition / Entry Ease:</span>
                    <span className="font-bold text-right">
                      {p.transitionEaseScore}/10 · {p.transitionEaseLabel}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">Salary Outlook:</span>
                    <span className="font-bold text-right">{p.salaryRange}</span>
                  </div>
                  {stage === "jss" && p.streamRequired && (
                    <div className="flex justify-between gap-2">
                      <span className="text-muted-foreground">Required SS Stream:</span>
                      <span className="font-bold text-brand">{p.streamRequired}</span>
                    </div>
                  )}
                  {stage === "ss" && p.jambSubjects && (
                    <div>
                      <span className="text-muted-foreground block">JAMB Subjects:</span>
                      <span className="font-bold">{p.jambSubjects.join(", ")}</span>
                    </div>
                  )}
                  {stage === "graduate" && p.ventureIdeaPreview && (
                    <div>
                      <span className="text-muted-foreground block">Discipline Venture Idea:</span>
                      <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                        {p.ventureIdeaPreview}
                      </span>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onOpenDossier(p)}
                  className="w-full rounded-xl border bg-card py-2 text-xs font-extrabold hover:border-brand"
                >
                  Open Full Dossier →
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Full Matrix Table Across All Matches */}
      <div className="rounded-3xl border bg-card p-6 space-y-3 overflow-x-auto">
        <h3 className="font-heading text-base font-extrabold">
          All {matches.length} Matched Paths — Executive Comparison Matrix
        </h3>
        <table className="w-full min-w-[680px] text-left text-xs">
          <thead>
            <tr className="border-b text-[11px] text-muted-foreground">
              <th className="py-2.5 pr-3">Career / Specialization</th>
              <th className="py-2.5 px-2">Fit</th>
              <th className="py-2.5 px-2">5-Yr Score</th>
              <th className="py-2.5 px-2">Opportunities</th>
              <th className="py-2.5 px-2">Transition</th>
              <th className="py-2.5 px-2">Salary Range</th>
              <th className="py-2.5 pl-2 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {matches.map((m) => (
              <tr key={m.slug} className="hover:bg-background/60">
                <td className="py-3 pr-3 font-bold">
                  <div className="flex items-center gap-1.5">
                    {m.isRecommended && <Star className="h-3.5 w-3.5 text-brand fill-current" />}
                    <span>{m.title}</span>
                  </div>
                  <span className="text-[10px] font-medium text-muted-foreground">
                    {m.category}
                  </span>
                </td>
                <td className="py-3 px-2 font-extrabold text-emerald-600 dark:text-emerald-400">
                  {m.matchScore}%
                </td>
                <td className="py-3 px-2 font-bold">{m.relevance5YrScore}/100</td>
                <td className="py-3 px-2">{m.opportunityFrequency}</td>
                <td className="py-3 px-2">{m.transitionEaseScore}/10</td>
                <td className="py-3 px-2 max-w-[180px] truncate" title={m.salaryRange}>
                  {m.salaryRange}
                </td>
                <td className="py-3 pl-2 text-right">
                  <button
                    type="button"
                    onClick={() => onOpenDossier(m)}
                    className="rounded-lg bg-brand-light px-2.5 py-1 text-[11px] font-bold text-brand hover:bg-brand hover:text-white transition"
                  >
                    Inspect
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// =========================================================================
// 2. Recent Assessments & Recent Career Coach Chats Hub
// =========================================================================
interface CareerHistoryHubProps {
  assessments: SavedCareerAssessmentV2[];
  chats: CareerChatThread[];
  activeAssessmentId: string | null;
  onOpenAssessment: (a: SavedCareerAssessmentV2) => void;
  onShareAssessment: (a: SavedCareerAssessmentV2) => void;
  onDeleteAssessment: (assessmentId: string) => void;
  onResumeChat: (thread: CareerChatThread) => void;
  onDeleteChat: (chatId: string) => void;
}

export function CareerHistoryHub({
  assessments,
  chats,
  activeAssessmentId,
  onOpenAssessment,
  onShareAssessment,
  onDeleteAssessment,
  onResumeChat,
  onDeleteChat,
}: CareerHistoryHubProps) {
  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Past Career Assessments & Reports */}
      <div className="rounded-3xl border bg-card p-6 lg:col-span-7 space-y-4">
        <div>
          <h3 className="flex items-center gap-2 font-heading text-base font-extrabold">
            <FolderOpen className="h-4 w-4 text-brand" /> Past Career Assessments &amp; Reports (
            {assessments.length})
          </h3>
          <p className="text-xs text-muted-foreground">
            Re-open any saved assessment, explore its 6 matched paths, or share it with parents &amp; mentors.
          </p>
        </div>

        {assessments.length === 0 ? (
          <div className="rounded-2xl border border-dashed bg-background p-8 text-center text-xs text-muted-foreground">
            You haven&apos;t completed a Career Assessment yet. Start one above to generate your Career DNA and 6 matched pathways!
          </div>
        ) : (
          <div className="space-y-3">
            {assessments.map((a) => {
              const isCurrent = a.id === activeAssessmentId;
              return (
                <div
                  key={a.id}
                  className={`rounded-2xl border p-4 transition ${
                    isCurrent ? "border-brand bg-brand-light/25" : "bg-background hover:border-brand/40"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full bg-brand-light px-2.5 py-0.5 text-[10px] font-extrabold text-brand">
                          {stageBadgeLabel(a.stage)}
                        </span>
                        {a.recommendedStream && (
                          <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                            Stream: {a.recommendedStream}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
                          <Clock className="h-3 w-3" /> {formatDate(a.submittedAtMs)}
                        </span>
                      </div>
                      <h4 className="font-heading text-sm font-extrabold">
                        Top Match: {a.topRecommendationTitle} ({a.topRecommendationScore}%)
                      </h4>
                      <p className="text-[11px] text-muted-foreground">
                        {a.archetype ? `${a.archetype} · ` : ""}
                        {a.result?.matches?.length || 0} matched paths ·{" "}
                        {a.exploredDossiers.length} deep dossiers saved · {a.country}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenAssessment(a)}
                        className="rounded-xl bg-brand px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-brand-dark"
                      >
                        {isCurrent ? "Active" : "Open"}
                      </button>
                      <button
                        type="button"
                        onClick={() => onShareAssessment(a)}
                        title="Share report"
                        className="rounded-xl border bg-card p-1.5 text-muted-foreground hover:border-brand hover:text-brand"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteAssessment(a.id)}
                        title="Delete assessment"
                        className="rounded-xl border bg-card p-1.5 text-muted-foreground hover:border-rose-500 hover:text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Recent Career Coach Chats */}
      <div className="rounded-3xl border bg-card p-6 lg:col-span-5 space-y-4">
        <div>
          <h3 className="flex items-center gap-2 font-heading text-base font-extrabold">
            <MessageSquare className="h-4 w-4 text-cyan-500" /> Recent Career Coach Chats (
            {chats.length})
          </h3>
          <p className="text-xs text-muted-foreground">
            Continue any saved AI Career Coach conversation with full report memory.
          </p>
        </div>

        {chats.length === 0 ? (
          <div className="rounded-2xl border border-dashed bg-background p-8 text-center text-xs text-muted-foreground">
            No career coaching conversations yet. Open your report and ask your AI Career Coach anything!
          </div>
        ) : (
          <div className="space-y-2.5">
            {chats.map((thread) => (
              <div
                key={thread.id}
                className="rounded-2xl border bg-background p-3.5 space-y-2 hover:border-brand/40 transition"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[9px] font-extrabold ${
                          thread.chatMode === "general"
                            ? "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300"
                            : "bg-brand-light text-brand"
                        }`}
                      >
                        {thread.chatMode === "general" ? "General Career Q&A" : "Report Coach"}
                      </span>
                      <span className="text-[10px] text-muted-foreground">
                        {formatDate(thread.updatedAtMs)}
                      </span>
                    </div>
                    <p className="text-xs font-extrabold truncate">{thread.title}</p>
                    <p className="text-[11px] text-muted-foreground line-clamp-2">
                      {thread.lastMessagePreview || "Saved coaching session"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteChat(thread.id)}
                    title="Delete chat thread"
                    className="shrink-0 rounded-lg p-1 text-muted-foreground hover:text-rose-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
                  <span>
                    {stageBadgeLabel(thread.stage)} · {thread.messageCount} messages
                  </span>
                  <button
                    type="button"
                    onClick={() => onResumeChat(thread)}
                    className="rounded-lg bg-brand-light px-2.5 py-1 text-[10px] font-extrabold text-brand hover:bg-brand hover:text-white transition"
                  >
                    Continue Chat →
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
