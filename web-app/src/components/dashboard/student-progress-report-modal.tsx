"use client";

import { useState } from "react";
import {
  Award,
  BookOpenCheck,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Flame,
  GraduationCap,
  Loader2,
  Printer,
  Share2,
  Layers,
  Target,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import type { AkekoUser } from "@/types/models";
import {
  callGenerateStudentProgressReport,
  type StudentAiProgressReport,
  type UnifiedDashboardSnapshot,
} from "@/services/dashboard-web-service";
import { publishGroupPost } from "@/services/community-web-service";
import { projectExamStanding } from "@/config/experience-tracks";

interface StudentProgressReportModalProps {
  open: boolean;
  onClose: () => void;
  uid: string;
  profile: AkekoUser | null;
  stageLabel: string;
  snapshot: UnifiedDashboardSnapshot;
}

export function StudentProgressReportModal({
  open,
  onClose,
  uid,
  profile,
  stageLabel,
  snapshot,
}: StudentProgressReportModalProps) {
  const [periodDays, setPeriodDays] = useState<7 | 30>(7);
  const [aiReports, setAiReports] = useState<
    Partial<Record<7 | 30, StudentAiProgressReport>>
  >({});
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [sharingGroupId, setSharingGroupId] = useState<string | null>(null);
  const [sharedGroupIds, setSharedGroupIds] = useState<Record<string, boolean>>({});

  if (!open) return null;

  const studentName =
    profile?.fullName || profile?.displayName || "Akeko+ Scholar";
  const periodMetrics =
    periodDays === 7 ? snapshot.weeklyMetrics : snapshot.monthlyMetrics;
  const activeAiReport = aiReports[periodDays] || null;
  const examSegment =
    snapshot.segment === "jss"
      ? "jss"
      : snapshot.segment === "ss"
        ? "ss"
        : "higher_ed";
  const standing = projectExamStanding(
    examSegment,
    periodMetrics.examAveragePercent ?? snapshot.averageExamPercent
  );

  const handleGenerateAiSummary = async () => {
    setGenerating(true);
    setError(null);
    try {
      const report = await callGenerateStudentProgressReport({
        periodDays,
        segment: snapshot.segment,
        studentName,
        stageLabel,
        metrics: {
          studyMinutes: periodMetrics.studyMinutes,
          dailyStudyGoalMins: snapshot.dailyStudyGoalMins,
          tasksCompleted: periodMetrics.tasksCompleted,
          overdueTasks: snapshot.overdueTasksCount,
          activeDays: periodMetrics.activeDays,
          currentStreak: snapshot.currentStreak,
          examsCompleted: periodMetrics.examsCompleted,
          examAveragePercent:
            periodMetrics.examAveragePercent ?? snapshot.averageExamPercent,
          examTrendDelta: snapshot.examTrendDelta,
          tutorSessionsCount: periodMetrics.tutorSessionsCount,
          syllabusPercent: snapshot.overallSyllabusPercent,
          mistakeVaultCount: snapshot.mistakeVaultCount,
          groupCbtsCompleted: periodMetrics.groupCbtsCompleted,
          topStrengths: snapshot.strengths
            .slice(0, 3)
            .map((s) => `${s.subject}: ${s.topic} (${Math.round(s.scorePercent ?? 80)}%)`),
          topWeaknesses: snapshot.weaknesses
            .slice(0, 3)
            .map((w) => `${w.subject}: ${w.topic} (${Math.round(w.scorePercent ?? 45)}%)`),
          careerMatchTitle: snapshot.careerSummary?.topMatchTitle || null,
          cgpaSummary: snapshot.computedCgpa
            ? `${snapshot.computedCgpa.currentCgpa.toFixed(2)}/${snapshot.computedCgpa.scale} (${snapshot.computedCgpa.honoursLabel})`
            : null,
          atsScore: snapshot.bestAtsScore,
          interviewScore: snapshot.latestInterview?.overallScore ?? null,
          activeApplications: snapshot.applications.length,
        },
      });
      setAiReports((prev) => ({ ...prev, [periodDays]: report }));
    } catch (e: unknown) {
      setError(
        e instanceof Error
          ? e.message
          : "Could not generate AI executive summary right now."
      );
    } finally {
      setGenerating(false);
    }
  };

  const buildShareText = () => {
    const lines = [
      `*Akeko+ ${periodDays === 7 ? "Weekly (7-Day)" : "Monthly (30-Day)"} Progress Report*`,
      `*Student:* ${studentName} (${stageLabel})`,
      `*Study Consistency:* ${periodMetrics.studyMinutes} mins focused · ${periodMetrics.activeDays}/${periodDays} active days · ${snapshot.currentStreak}-day streak`,
      `*Exam Prep CBT:* ${periodMetrics.examsCompleted} exams completed · Avg ${periodMetrics.examAveragePercent !== null ? `${periodMetrics.examAveragePercent}%` : "N/A"} (${standing.grade})`,
      `*AI Tutor & Syllabus:* ${periodMetrics.tutorSessionsCount} sessions · ${snapshot.overallSyllabusPercent !== null ? `${snapshot.overallSyllabusPercent}% syllabus mastered` : "Getting started"}`,
      `*Study Planner:* ${periodMetrics.tasksCompleted} tasks completed${snapshot.overdueTasksCount > 0 ? ` (${snapshot.overdueTasksCount} overdue)` : ""}`,
    ];
    if (snapshot.careerSummary) {
      lines.push(
        `*Career Match:* ${snapshot.careerSummary.topMatchTitle} (${snapshot.careerSummary.topMatchScore}% fit)`
      );
    }
    if (snapshot.computedCgpa && snapshot.computedCgpa.currentCgpa > 0) {
      lines.push(
        `*CGPA Standing:* ${snapshot.computedCgpa.currentCgpa.toFixed(2)}/${snapshot.computedCgpa.scale} (${snapshot.computedCgpa.honoursLabel})`
      );
    }
    if (activeAiReport?.executiveSummary) {
      lines.push("", `*AI Coach Note:* ${activeAiReport.executiveSummary}`);
    }
    return lines.join("\n");
  };

  const handleCopyDigest = async () => {
    try {
      await navigator.clipboard.writeText(buildShareText());
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setError("Could not copy to clipboard in this browser.");
    }
  };

  const handleShareToGroup = async (hubId: string) => {
    setSharingGroupId(hubId);
    try {
      await publishGroupPost({
        hubId,
        uid,
        authorName: studentName,
        authorRole: profile?.role || "student",
        postKind: "report_share",
        text: buildShareText(),
        attachment: {
          title: `${periodDays === 7 ? "Weekly" : "Monthly"} Akeko+ Progress Report`,
          periodDays,
          studyMinutes: periodMetrics.studyMinutes,
          examsCompleted: periodMetrics.examsCompleted,
          examAveragePercent: periodMetrics.examAveragePercent,
          streak: snapshot.currentStreak,
        },
      });
      setSharedGroupIds((prev) => ({ ...prev, [hubId]: true }));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not share report to study group.");
    } finally {
      setSharingGroupId(null);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const reportDateLabel = new Intl.DateTimeFormat("en-NG", {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date());

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border bg-card shadow-2xl">
        {/* Modal Header (Hidden on Print) */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-muted/30 px-5 py-4 print:hidden">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand hover:bg-brand-dark transition-colors text-white">
              <TrendingUp className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-heading text-base font-extrabold">
                Unified AI Student Progress Report
              </h2>
              <p className="text-xs text-muted-foreground">
                Live telemetry across Exam Prep, AI Tutor, Study Planner, Study Groups &amp; Career
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Period Toggle */}
            <div className="inline-flex rounded-xl border bg-background p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setPeriodDays(7)}
                className={`rounded-lg px-3 py-1.5 transition ${
                  periodDays === 7
                    ? "bg-brand text-white"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Weekly (7d)
              </button>
              <button
                type="button"
                onClick={() => setPeriodDays(30)}
                className={`rounded-lg px-3 py-1.5 transition ${
                  periodDays === 30
                    ? "bg-brand text-white"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Monthly (30d)
              </button>
            </div>

            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3 py-2 text-xs font-bold hover:border-brand"
            >
              <Printer className="h-3.5 w-3.5 text-brand" /> Print / PDF
            </button>

            <button
              type="button"
              onClick={handleCopyDigest}
              className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3 py-2 text-xs font-bold hover:border-emerald-500"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-500" /> Copied!
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-emerald-500" /> Copy for WhatsApp
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close progress report"
              className="rounded-xl border bg-background p-2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Printable Report Sheet */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-7">
          <div id="akeko-dashboard-report-print-sheet" className="space-y-6">
            {/* Report Masthead */}
            <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
              <div>
                <p className="text-xs font-bold text-brand">
                  Akeko+ Academic &amp; Career Progress Report · {periodMetrics.label}
                </p>
                <h1 className="mt-1 font-heading text-2xl font-extrabold">{studentName}</h1>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {stageLabel} · Generated {reportDateLabel}
                </p>
              </div>
              <div className="rounded-2xl border bg-muted/30 px-4 py-2.5 text-right">
                <p className="text-xs font-bold text-muted-foreground">
                  Current Standing
                </p>
                <p className="font-heading text-base font-extrabold text-brand">
                  {snapshot.segment === "undergraduate" &&
                  snapshot.computedCgpa &&
                  snapshot.computedCgpa.currentCgpa > 0
                    ? `${snapshot.computedCgpa.currentCgpa.toFixed(2)} / ${snapshot.computedCgpa.scale}`
                    : snapshot.segment === "graduate" && snapshot.bestAtsScore !== null
                      ? `ATS ${snapshot.bestAtsScore}/100`
                      : standing.grade}
                </p>
                <p className="text-xs text-muted-foreground">
                  {snapshot.segment === "undergraduate" && snapshot.computedCgpa
                    ? snapshot.computedCgpa.honoursLabel
                    : standing.sublabel}
                </p>
              </div>
            </div>

            {/* 4 Period Summary KPIs */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-2xl border bg-background p-3.5">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <Flame className="h-3.5 w-3.5 text-brand" /> Study Time
                </p>
                <p className="mt-1 font-heading text-xl font-extrabold">
                  {periodMetrics.studyMinutes}m
                </p>
                <p className="text-xs text-muted-foreground">
                  {periodMetrics.activeDays}/{periodDays} active days · {snapshot.currentStreak}d streak
                </p>
              </div>

              <div className="rounded-2xl border bg-background p-3.5">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <GraduationCap className="h-3.5 w-3.5 text-brand" /> Exam Prep CBT
                </p>
                <p className="mt-1 font-heading text-xl font-extrabold">
                  {periodMetrics.examAveragePercent !== null
                    ? `${periodMetrics.examAveragePercent}%`
                    : "—"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {periodMetrics.examsCompleted} mock{periodMetrics.examsCompleted === 1 ? "" : "s"} completed
                </p>
              </div>

              <div className="rounded-2xl border bg-background p-3.5">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <BookOpenCheck className="h-3.5 w-3.5 text-violet-500" /> Tutor &amp; Syllabus
                </p>
                <p className="mt-1 font-heading text-xl font-extrabold">
                  {snapshot.overallSyllabusPercent !== null
                    ? `${snapshot.overallSyllabusPercent}%`
                    : `${periodMetrics.tutorSessionsCount} sess.`}
                </p>
                <p className="text-xs text-muted-foreground">
                  {snapshot.totalSyllabusTopics > 0
                    ? `${snapshot.totalSyllabusTopicsMastered}/${snapshot.totalSyllabusTopics} topics mastered`
                    : `${periodMetrics.tutorSessionsCount} AI Tutor sessions`}
                </p>
              </div>

              <div className="rounded-2xl border bg-background p-3.5">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <Target className="h-3.5 w-3.5 text-emerald-500" /> Tasks &amp; Groups
                </p>
                <p className="mt-1 font-heading text-xl font-extrabold">
                  {periodMetrics.tasksCompleted}
                </p>
                <p className="text-xs text-muted-foreground">
                  tasks done · {periodMetrics.groupCbtsCompleted} group CBTs
                </p>
              </div>
            </div>

            {/* AI Coach Executive Synthesis Section */}
            <div className="rounded-2xl border border-brand/25 bg-brand/5 p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-brand" />
                  <h3 className="font-heading text-sm font-extrabold">
                    AI Success Coach Executive Commentary
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={handleGenerateAiSummary}
                  disabled={generating}
                  className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold text-white shadow-sm disabled:opacity-60 print:hidden"
                >
                  {generating ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Synthesizing...
                    </>
                  ) : activeAiReport ? (
                    <>
                      <Layers className="h-3.5 w-3.5" /> Refresh AI Insight
                    </>
                  ) : (
                    <>
                      <Layers className="h-3.5 w-3.5" /> Generate AI Coach Report
                    </>
                  )}
                </button>
              </div>

              {error && <p className="text-xs text-rose-500">{error}</p>}

              {activeAiReport ? (
                <div className="space-y-4">
                  <div>
                    <span className="inline-flex rounded-full bg-brand/15 px-2.5 py-0.5 text-xs font-bold text-brand">
                      {activeAiReport.readinessVerdict}
                    </span>
                    <h4 className="mt-1.5 font-heading text-base font-extrabold">
                      {activeAiReport.headline}
                    </h4>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {activeAiReport.executiveSummary}
                    </p>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border bg-background p-3.5">
                      <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                        Key Wins
                      </p>
                      <ul className="mt-2 space-y-1.5 text-xs">
                        {activeAiReport.keyWins.map((w, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                            <span>{w}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="rounded-xl border bg-background p-3.5">
                      <p className="text-xs font-bold text-brand">
                        Priority Focus Next
                      </p>
                      <ul className="mt-2 space-y-1.5 text-xs">
                        {activeAiReport.priorityFocusAreas.map((f, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <Target className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" />
                            <span>{f}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {activeAiReport.nextWeekPlan.length > 0 && (
                    <div className="rounded-xl border bg-background p-3.5">
                      <p className="text-xs font-bold text-brand">
                        Recommended Action Plan (Next 7 Days)
                      </p>
                      <ol className="mt-2 space-y-1.5 text-xs">
                        {activeAiReport.nextWeekPlan.map((step, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-brand/15 text-xs font-bold text-brand">
                              {idx + 1}
                            </span>
                            <span>{step}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}

                  {activeAiReport.parentOrMentorNote && (
                    <div className="rounded-xl border border-dashed bg-background/80 p-3 text-xs text-muted-foreground">
                      <strong className="text-foreground">Parent / Mentor / Sponsor Note: </strong>
                      {activeAiReport.parentOrMentorNote}
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {snapshot.briefingSummary} Click{" "}
                  <strong className="text-foreground">Generate AI Coach Report</strong> above to add
                  a personalized coaching commentary, key wins, and a 7-day action plan to your
                  printable report.
                </p>
              )}
            </div>

            {/* Subject / Skill Mastery Table */}
            {snapshot.subjectMastery.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="font-heading text-sm font-extrabold">
                  {snapshot.segment === "undergraduate"
                    ? "Course Mastery Breakdown"
                    : snapshot.segment === "graduate"
                      ? "Skill & Certification Readiness"
                      : "Subject Mastery Breakdown"}
                </h3>
                <div className="overflow-x-auto rounded-2xl border bg-background">
                  <table className="w-full min-w-[500px] text-left text-xs">
                    <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
                      <tr>
                        <th className="px-4 py-2.5 font-bold">Subject / Track</th>
                        <th className="px-4 py-2.5 font-bold">CBT Avg</th>
                        <th className="px-4 py-2.5 font-bold">Syllabus</th>
                        <th className="px-4 py-2.5 font-bold">Priority Topic</th>
                        <th className="px-4 py-2.5 text-right font-bold">Mastery</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {snapshot.subjectMastery.map((row) => (
                        <tr key={row.subject}>
                          <td className="px-4 py-2.5 font-semibold">{row.subject}</td>
                          <td className="px-4 py-2.5 text-muted-foreground">
                            {row.cbtAveragePercent !== null ? `${row.cbtAveragePercent}%` : "—"}
                          </td>
                          <td className="px-4 py-2.5 text-muted-foreground">
                            {row.syllabusPercent !== null ? `${row.syllabusPercent}%` : "—"}
                          </td>
                          <td className="px-4 py-2.5 text-muted-foreground">
                            {row.weakTopic || "On track"}
                          </td>
                          <td className="px-4 py-2.5 text-right font-bold">
                            {row.masteryPercent !== null ? `${row.masteryPercent}%` : "New"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Career / CGPA / Study Group Snapshot Footer */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border bg-background p-4">
                <p className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground">
                  <Compass className="h-3.5 w-3.5 text-brand" /> Career &amp; Academic Trajectory
                </p>
                {snapshot.careerSummary ? (
                  <div className="mt-2 space-y-1 text-xs">
                    <p className="font-bold text-foreground">
                      #1 Match: {snapshot.careerSummary.topMatchTitle} (
                      {snapshot.careerSummary.topMatchScore}% fit)
                    </p>
                    {snapshot.careerSummary.recommendedStream && (
                      <p className="text-muted-foreground">
                        Recommended Stream: {snapshot.careerSummary.recommendedStream}
                      </p>
                    )}
                    {snapshot.careerSummary.archetype && (
                      <p className="text-muted-foreground">
                        Career DNA: {snapshot.careerSummary.archetype}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Career Advisor assessment not yet completed.
                  </p>
                )}
              </div>

              <div className="rounded-2xl border bg-background p-4">
                <p className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground">
                  <Award className="h-3.5 w-3.5 text-emerald-500" /> Community &amp; Milestones
                </p>
                <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                  <p>
                    Study Groups Joined:{" "}
                    <strong className="text-foreground">
                      {snapshot.studyGroups.joinedGroupsCount}
                    </strong>{" "}
                    · Timed Group CBTs Completed:{" "}
                    <strong className="text-foreground">
                      {snapshot.studyGroups.completedGroupCbtsCount}
                    </strong>
                  </p>
                  <p>
                    Mistake Vault Pending:{" "}
                    <strong className="text-foreground">{snapshot.mistakeVaultCount}</strong> ·
                    Active Study Goals:{" "}
                    <strong className="text-foreground">{snapshot.activeGoalsCount}</strong>
                  </p>
                  {snapshot.applications.length > 0 && (
                    <p>
                      Tracked Applications:{" "}
                      <strong className="text-foreground">
                        {snapshot.applications.length}
                      </strong>{" "}
                      ({snapshot.applicationCounts.submitted} submitted,{" "}
                      {snapshot.applicationCounts.interview} interviews,{" "}
                      {snapshot.applicationCounts.offer} offers)
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Share to Study Group Bar (Hidden on Print) */}
          {snapshot.studyGroups.groups.length > 0 && (
            <div className="mt-6 rounded-2xl border bg-muted/20 p-4 print:hidden">
              <p className="flex items-center gap-2 text-xs font-bold">
                <Users className="h-4 w-4 text-brand" /> Share Progress Report to a Study Group
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {snapshot.studyGroups.groups.map((g) => {
                  const isShared = Boolean(sharedGroupIds[g.id]);
                  const isBusy = sharingGroupId === g.id;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      disabled={isBusy || isShared}
                      onClick={() => handleShareToGroup(g.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3 py-1.5 text-xs font-semibold transition hover:border-brand disabled:opacity-60"
                    >
                      {isBusy ? (
                        <Loader2 className="h-3 w-3 animate-spin text-brand" />
                      ) : isShared ? (
                        <Check className="h-3 w-3 text-emerald-500" />
                      ) : (
                        <Share2 className="h-3 w-3 text-brand" />
                      )}
                      {isShared ? `Shared to ${g.name}` : g.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
