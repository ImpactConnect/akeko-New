"use client";

import Link from "next/link";
import {
  AlertTriangle,
  Award,
  BookOpen,
  Bot,
  Briefcase,
  Building2,
  CalendarPlus,
  CheckCircle2,
  CheckSquare,
  Clock,
  Compass,
  ExternalLink,
  FileText,
  Globe,
  GraduationCap,
  Lightbulb,
  Loader2,
  Mic,
  Printer,
  RefreshCw,
  Rocket,
  Share2,
  ShieldAlert,
  Sparkles,
  Square,
  TrendingUp,
  Users,
} from "lucide-react";
import type { CareerTrackStage } from "@/config/experience-tracks";
import type { MentorProfile, OpportunityItem } from "@/types/models";
import type { CareerDossierV2, CareerMatchCard } from "@/services/career-web-service";

interface CareerDossierViewProps {
  stage: CareerTrackStage;
  match: CareerMatchCard;
  dossier: CareerDossierV2 | null;
  loading: boolean;
  adoptLabel: string;
  adopting: boolean;
  sendingToPlanner: boolean;
  studentSubjects: string[];
  roadmapProgress: Record<string, boolean>;
  matchedMentors: MentorProfile[];
  matchedOpportunities: OpportunityItem[];
  onAdopt: () => void;
  onSendToStudyPlanner: () => void;
  onToggleMilestone: (milestoneKey: string, completed: boolean) => void;
  onPrint: () => void;
  onShare: () => void;
  onOpenCoach: () => void;
  onAskCoach: (prompt: string) => void;
  onRefreshDossier?: () => void;
}

function subjectMatchesUser(reqSubj: string, userSubjects: string[]): boolean {
  const cleanReq = reqSubj.toLowerCase().replace(/language|use of|studies/g, "").trim();
  return userSubjects.some((u) => {
    const cu = u.toLowerCase().replace(/language|use of|studies/g, "").trim();
    return cu.includes(cleanReq) || cleanReq.includes(cu);
  });
}

export function CareerDossierView({
  stage,
  match,
  dossier,
  loading,
  adoptLabel,
  adopting,
  sendingToPlanner,
  studentSubjects,
  roadmapProgress,
  matchedMentors,
  matchedOpportunities,
  onAdopt,
  onSendToStudyPlanner,
  onToggleMilestone,
  onPrint,
  onShare,
  onOpenCoach,
  onAskCoach,
  onRefreshDossier,
}: CareerDossierViewProps) {
  if (loading) {
    return (
      <div className="rounded-3xl border bg-card p-10 text-center space-y-3">
        <Loader2 className="mx-auto h-7 w-7 animate-spin text-brand" />
        <h3 className="font-heading text-lg font-extrabold">
          Building Executive Dossier for {match.title}...
        </h3>
        <p className="mx-auto max-w-md text-xs text-muted-foreground">
          Compiling stage-specific requirements, 5-year outlook, salary benchmarks, certifications,
          projects, and your step-by-step action roadmap.
        </p>
      </div>
    );
  }

  if (!dossier) return null;

  // Compute interactive roadmap completion %
  const allMilestoneKeys: string[] = [];
  (dossier.roadmap || []).forEach((phase, pIdx) => {
    (phase.deliverables || []).forEach((_, dIdx) => {
      allMilestoneKeys.push(`${dossier.slug}__${phase.id || pIdx}__${dIdx}`);
    });
  });
  const completedCount = allMilestoneKeys.filter((k) => roadmapProgress[k]).length;
  const roadmapPct =
    allMilestoneKeys.length > 0 ? Math.round((completedCount / allMilestoneKeys.length) * 100) : 0;

  // Build Career Progression stages (preferring AI-generated careerProgression, with clean stage-aware fallback for previously cached dossiers)
  const progressionStages =
    Array.isArray(dossier.careerProgression) && dossier.careerProgression.length > 0
      ? dossier.careerProgression
      : [
          {
            stageNumber: 1,
            stageTitle:
              stage === "jss"
                ? "Stage 1: Secondary & University Foundation"
                : stage === "ss"
                  ? "Stage 1: University Degree & Core Training"
                  : stage === "undergraduate"
                    ? "Stage 1: Finish Degree, SIWES & Portfolio"
                    : "Stage 1: Positioning, Skills & Proof-of-Work",
            roleTitle:
              stage === "jss"
                ? "SS1–SS3 + Undergraduate Degree"
                : stage === "ss"
                  ? match.universityCourse || "Bachelor's Degree / Training"
                  : stage === "undergraduate"
                    ? "Student / SIWES Intern"
                    : "Bridge / Upskilling Sprint",
            yearsRequired:
              stage === "jss"
                ? "6–7 Years"
                : stage === "ss"
                  ? "4–5 Years"
                  : stage === "undergraduate"
                    ? "1–2 Years"
                    : "3–6 Months",
            cumulativeTimeline:
              stage === "jss"
                ? "Years 0–7"
                : stage === "ss"
                  ? "Years 0–5"
                  : stage === "undergraduate"
                    ? "Years 0–2"
                    : "Months 0–6",
            keyFocus:
              "Build core domain mastery, earn required credentials/certifications, and complete verifiable portfolio projects.",
            milestoneUnlock: "Graduation / Core Certification / Portfolio Proof",
            estimatedSalary: "Internship / Stipend",
          },
          {
            stageNumber: 2,
            stageTitle: "Stage 2: Entry / Junior Practitioner",
            roleTitle: `Junior ${dossier.careerTitle}`,
            yearsRequired: "1–2 Years",
            cumulativeTimeline: stage === "graduate" ? "Years 0.5–2" : "Next 1–2 Years",
            keyFocus:
              "Deliver reliable day-to-day execution on real projects, absorb industry standards, and gain mentorship.",
            milestoneUnlock: "Consistent independent execution & measurable KPIs",
            estimatedSalary: dossier.salaryOutlook?.localEntry || match.salaryRange,
          },
          {
            stageNumber: 3,
            stageTitle: "Stage 3: Mid-Level Specialist",
            roleTitle: dossier.careerTitle,
            yearsRequired: "2–3 Years",
            cumulativeTimeline: "Years 3–5 in Industry",
            keyFocus:
              "Own complex end-to-end projects, deepen niche specialization, and earn recognized professional certifications.",
            milestoneUnlock: "Professional certification & end-to-end ownership",
            estimatedSalary: dossier.salaryOutlook?.localMid || "Mid-level market band",
          },
          {
            stageNumber: 4,
            stageTitle: "Stage 4: Senior / Team Lead",
            roleTitle: `Senior ${dossier.careerTitle} / Lead`,
            yearsRequired: "3–4 Years",
            cumulativeTimeline: "Years 5–9 in Industry",
            keyFocus:
              "Lead strategy, mentor junior teammates, architect high-value systems, and compete for global remote roles.",
            milestoneUnlock: "Cross-functional leadership & strategic impact",
            estimatedSalary:
              dossier.salaryOutlook?.localSenior || dossier.salaryOutlook?.globalRemote || "Senior band",
          },
          {
            stageNumber: 5,
            stageTitle: "Stage 5: Executive / Principal / Founder",
            roleTitle: "Director / Principal Consultant / Venture Founder",
            yearsRequired: "5+ Years (Ongoing Mastery)",
            cumulativeTimeline: "Year 10+ in Industry",
            keyFocus:
              "Shape organization or industry direction, advise boards, or build an independent consulting firm / venture.",
            milestoneUnlock: "Executive leadership or independent practice",
            estimatedSalary: dossier.salaryOutlook?.globalRemote || "Executive / Equity upside",
          },
        ];

  return (
    <div className="space-y-5">
      {/* Header & Cross-App Action Bar */}
      <div className="rounded-3xl border bg-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-brand-light px-2.5 py-0.5 text-[10px] font-extrabold text-brand">
                <Award className="h-3 w-3" /> {match.badge || `#${match.rank} Match`} ·{" "}
                {match.matchScore}% Fit
              </span>
              {match.universityCourse && (
                <span className="rounded-full bg-muted px-2.5 py-0.5 text-[10px] font-bold">
                  {match.universityCourse}
                </span>
              )}
            </div>
            <h2 className="font-heading text-2xl font-extrabold">{dossier.careerTitle}</h2>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onOpenCoach}
              className="ai-gradient-bg inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold text-white shadow-sm"
            >
              <Bot className="h-3.5 w-3.5" /> Ask AI Coach
            </button>
            <button
              type="button"
              disabled={adopting}
              onClick={onAdopt}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {adopting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              {adoptLabel}
            </button>
            <button
              type="button"
              disabled={sendingToPlanner}
              onClick={onSendToStudyPlanner}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-extrabold text-white hover:bg-brand-dark disabled:opacity-50"
            >
              {sendingToPlanner ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CalendarPlus className="h-3.5 w-3.5" />
              )}
              Send to Study Planner
            </button>
            <button
              type="button"
              onClick={onPrint}
              className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3 py-2 text-xs font-bold hover:border-brand"
            >
              <Printer className="h-3.5 w-3.5" /> Print / PDF
            </button>
            <button
              type="button"
              onClick={onShare}
              className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3 py-2 text-xs font-bold hover:border-brand"
            >
              <Share2 className="h-3.5 w-3.5" /> Share
            </button>
          </div>
        </div>

        {/* Overview & Why It Fits */}
        <p className="text-sm leading-relaxed text-foreground/90">{dossier.overview}</p>

        {dossier.whyFitsYou?.length > 0 && (
          <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-4">
            <p className="text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
              Why This Path Matches Your Assessment
            </p>
            <ul className="mt-2 space-y-1.5 text-xs">
              {dossier.whyFitsYou.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* 4 Key Market Intelligence Cards */}
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl border bg-background p-3.5 space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              5-Year Relevance (2026–2031)
            </span>
            <p className="font-heading text-lg font-extrabold text-emerald-600 dark:text-emerald-400">
              {dossier.fiveYearOutlook?.score ?? match.relevance5YrScore}/100
            </p>
            <p className="text-[11px] font-semibold">
              {dossier.fiveYearOutlook?.trendLabel || match.relevance5YrLabel}
            </p>
          </div>

          <div className="rounded-2xl border bg-background p-3.5 space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Opportunity Frequency
            </span>
            <p className="font-heading text-lg font-extrabold text-brand">
              {dossier.opportunityFrequency?.rating || match.opportunityFrequency}
            </p>
            <p className="text-[11px] text-muted-foreground line-clamp-2">
              {dossier.opportunityFrequency?.explanation}
            </p>
          </div>

          <div className="rounded-2xl border bg-background p-3.5 space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Transition / Entry Ease
            </span>
            <p className="font-heading text-lg font-extrabold">
              {dossier.transitionEase?.score ?? match.transitionEaseScore}/10 ·{" "}
              {dossier.transitionEase?.label || "Smooth"}
            </p>
            <p className="text-[11px] text-muted-foreground">
              Timeline: {dossier.transitionEase?.timeline || match.estimatedTimeline || "Structured"}
            </p>
          </div>

          <div className="rounded-2xl border bg-background p-3.5 space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Salary &amp; Earning Outlook
            </span>
            <p className="text-xs font-extrabold">
              Entry: {dossier.salaryOutlook?.localEntry || match.salaryRange}
            </p>
            {dossier.salaryOutlook?.localMid && (
              <p className="text-[11px] text-muted-foreground">
                Mid: {dossier.salaryOutlook.localMid}
              </p>
            )}
            {dossier.salaryOutlook?.globalRemote && (
              <p className="text-[11px] font-semibold text-cyan-600 dark:text-cyan-400">
                Global: {dossier.salaryOutlook.globalRemote}
              </p>
            )}
          </div>
        </div>

        {/* Quick Deep-Links to Akeko+ Tools */}
        <div className="flex flex-wrap gap-2 pt-1">
          {(stage === "undergraduate" || stage === "graduate") && (
            <>
              <Link
                href={`/resume?targetRole=${encodeURIComponent(dossier.careerTitle)}`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-brand-light px-3 py-1.5 text-xs font-bold text-brand hover:opacity-90"
              >
                <FileText className="h-3.5 w-3.5" /> Build Tailored CV
              </Link>
              <Link
                href={`/interview?role=${encodeURIComponent(dossier.careerTitle)}`}
                className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3 py-1.5 text-xs font-bold hover:border-brand"
              >
                <Mic className="h-3.5 w-3.5 text-brand" /> Practice Mock Interview
              </Link>
            </>
          )}
          <button
            type="button"
            onClick={() =>
              onAskCoach(
                `Give me a realistic 30-day starter plan for "${dossier.careerTitle}" based on my assessment results.`
              )
            }
            className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3 py-1.5 text-xs font-bold hover:border-brand"
          >
            <Sparkles className="h-3.5 w-3.5 text-cyan-500" /> Ask Coach for 30-Day Plan
          </button>
        </div>
      </div>

      {/* ==================== STAGE 1: JSS GUIDE ==================== */}
      {stage === "jss" && dossier.jssGuide && (
        <div className="rounded-3xl border bg-card p-6 space-y-5">
          <h3 className="flex items-center gap-2 font-heading text-lg font-extrabold">
            <Compass className="h-5 w-5 text-brand" /> Your JSS → Senior Secondary Stream Guide
          </h3>

          {/* Pathway Chain */}
          {dossier.jssGuide.pathwayChain?.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {dossier.jssGuide.pathwayChain.map((stepTxt, idx) => (
                <div key={stepTxt} className="flex items-center gap-2">
                  <span className="rounded-xl border border-brand/30 bg-brand-light/60 px-3 py-1.5 text-xs font-bold text-brand">
                    {idx + 1}. {stepTxt}
                  </span>
                  {idx < dossier.jssGuide!.pathwayChain.length - 1 && (
                    <span className="text-muted-foreground font-bold">→</span>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* SS Subject Combinations */}
          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-2xl border bg-background p-4">
              <p className="text-[11px] font-extrabold uppercase text-muted-foreground">
                Core SS Subjects
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(dossier.jssGuide.ssSubjectCombination?.core || []).map((s) => (
                  <span key={s} className="rounded-md bg-muted px-2 py-0.5 text-xs font-semibold">
                    {s}
                  </span>
                ))}
              </div>
            </div>
            <div className="rounded-2xl border border-brand/30 bg-brand-light/30 p-4">
              <p className="text-[11px] font-extrabold uppercase text-brand">
                {dossier.jssGuide.recommendedStream} Stream Subjects
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(dossier.jssGuide.ssSubjectCombination?.streamSubjects || []).map((s) => (
                  <span
                    key={s}
                    className="rounded-md bg-brand px-2 py-0.5 text-xs font-bold text-white"
                  >
                    {s}
                  </span>
                ))}
              </div>
            </div>
            <div className="rounded-2xl border bg-background p-4">
              <p className="text-[11px] font-extrabold uppercase text-muted-foreground">
                Helpful Electives
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(dossier.jssGuide.ssSubjectCombination?.recommendedElectives || []).map((s) => (
                  <span key={s} className="rounded-md bg-muted px-2 py-0.5 text-xs font-semibold">
                    {s}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-2xl border bg-background p-4 space-y-2">
              <p className="text-xs font-extrabold">What It Takes to Succeed</p>
              <ul className="space-y-1.5 text-xs text-muted-foreground">
                {(dossier.jssGuide.whatItTakesToSucceed || []).map((w) => (
                  <li key={w}>• {w}</li>
                ))}
              </ul>
            </div>
            <div className="rounded-2xl border bg-background p-4 space-y-2">
              <p className="text-xs font-extrabold">School Clubs &amp; Competitions</p>
              <ul className="space-y-1.5 text-xs text-muted-foreground">
                {(dossier.jssGuide.schoolClubsAndCompetitions || []).map((c) => (
                  <li key={c}>• {c}</li>
                ))}
              </ul>
            </div>
            <div className="rounded-2xl border bg-background p-4 space-y-2">
              <p className="text-xs font-extrabold">Fun Mini-Projects You Can Try Now</p>
              <ul className="space-y-1.5 text-xs text-muted-foreground">
                {(dossier.jssGuide.funMiniProjectsNow || []).map((p) => (
                  <li key={p}>• {p}</li>
                ))}
              </ul>
            </div>
          </div>

          {dossier.jssGuide.parentNote && (
            <div className="rounded-2xl border border-indigo-500/20 bg-indigo-500/5 p-4 text-xs">
              <p className="font-extrabold text-indigo-700 dark:text-indigo-300">
                Parent &amp; Guardian Support Note
              </p>
              <p className="mt-1 text-muted-foreground">{dossier.jssGuide.parentNote}</p>
            </div>
          )}
        </div>
      )}

      {/* ==================== STAGE 2: SS GUIDE ==================== */}
      {stage === "ss" && dossier.ssGuide && (
        <div className="space-y-5">
          {/* Interactive WAEC & JAMB Subject Combination Validator */}
          <div className="rounded-3xl border bg-card p-6 space-y-4">
            <h3 className="flex items-center gap-2 font-heading text-lg font-extrabold">
              <GraduationCap className="h-5 w-5 text-brand" /> Exam Subject Combinations &amp; Eligibility Check
            </h3>

            <div className="grid gap-4 md:grid-cols-2">
              {/* WAEC / NECO */}
              <div className="rounded-2xl border bg-background p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-extrabold">WAEC / NECO / O&apos;Level Subjects</p>
                  <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold">
                    Min {dossier.ssGuide.examRequirements?.waecNeco?.minimumGrade || "C6"} ·{" "}
                    {dossier.ssGuide.examRequirements?.waecNeco?.creditsNeeded || 5} Credits
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(dossier.ssGuide.examRequirements?.waecNeco?.subjects || []).map((s) => {
                    const hasIt =
                      studentSubjects.length === 0 || subjectMatchesUser(s, studentSubjects);
                    return (
                      <span
                        key={s}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold ${
                          hasIt
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                            : "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                        }`}
                      >
                        {hasIt ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <AlertTriangle className="h-3 w-3" />
                        )}
                        {s}
                      </span>
                    );
                  })}
                </div>
              </div>

              {/* JAMB UTME */}
              <div className="rounded-2xl border border-brand/30 bg-brand-light/25 p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-extrabold text-brand">JAMB UTME 4-Subject Combo</p>
                  <span className="rounded-full bg-brand px-2.5 py-0.5 text-[10px] font-extrabold text-white">
                    Target {dossier.ssGuide.examRequirements?.jambUtme?.targetScore || 260}+ / 400
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(dossier.ssGuide.examRequirements?.jambUtme?.subjects || []).map((s) => (
                    <Link
                      key={s}
                      href={`/exam-prep?drillSubject=${encodeURIComponent(s)}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-brand/30 bg-card px-2.5 py-1 text-xs font-bold hover:border-brand"
                      title={`Practice ${s} in Exam Prep CBT`}
                    >
                      {s} <ExternalLink className="h-3 w-3 text-brand" />
                    </Link>
                  ))}
                </div>
                {dossier.ssGuide.examRequirements?.jambUtme?.note && (
                  <p className="text-[11px] text-muted-foreground">
                    {dossier.ssGuide.examRequirements.jambUtme.note}
                  </p>
                )}
              </div>
            </div>

            {/* Priority Subjects with Direct AI Tutor Links */}
            {dossier.ssGuide.examRequirements?.prioritySubjects?.length > 0 && (
              <div className="grid gap-2.5 sm:grid-cols-3">
                {dossier.ssGuide.examRequirements.prioritySubjects.map((ps) => (
                  <div
                    key={ps.subject}
                    className="flex flex-col justify-between rounded-2xl border bg-background p-3.5"
                  >
                    <div>
                      <p className="text-xs font-extrabold">{ps.subject}</p>
                      <p className="mt-1 text-[11px] text-muted-foreground">{ps.whyImportant}</p>
                    </div>
                    <div className="mt-2.5 flex gap-2">
                      <Link
                        href={`/exam-prep?drillSubject=${encodeURIComponent(ps.subject)}`}
                        className="rounded-lg bg-brand-light px-2.5 py-1 text-[10px] font-bold text-brand"
                      >
                        Drill CBT
                      </Link>
                      <Link
                        href={`/tutor?openSubject=${encodeURIComponent(ps.subject)}`}
                        className="rounded-lg border px-2.5 py-1 text-[10px] font-bold hover:border-brand"
                      >
                        AI Tutor
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Local & International Universities + Alternatives + Scholarships */}
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-3xl border bg-card p-6 space-y-3">
              <h3 className="flex items-center gap-2 font-heading text-base font-extrabold">
                <Building2 className="h-4 w-4 text-brand" /> Universities Offering This Course (Local)
              </h3>
              <div className="space-y-2">
                {(dossier.ssGuide.universities?.local || []).map((u) => (
                  <div
                    key={`${u.name}-${u.course}`}
                    className="flex items-center justify-between gap-2 rounded-xl border bg-background px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-bold">{u.name}</p>
                      <p className="text-[11px] text-muted-foreground">{u.course}</p>
                    </div>
                    <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold">
                      {u.competitiveness}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-3xl border bg-card p-6 space-y-3">
              <h3 className="flex items-center gap-2 font-heading text-base font-extrabold">
                <Globe className="h-4 w-4 text-cyan-500" /> Top Universities Abroad
              </h3>
              <div className="space-y-2">
                {(dossier.ssGuide.universities?.abroad || []).map((u) => (
                  <div
                    key={`${u.name}-${u.country}`}
                    className="rounded-xl border bg-background px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-bold">{u.name}</p>
                      <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold text-cyan-700 dark:text-cyan-300">
                        {u.country}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">{u.entryRequirement}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Alternative Backup Courses & Scholarships */}
          <div className="grid gap-5 lg:grid-cols-2">
            {dossier.ssGuide.alternativeRelatedCourses?.length > 0 && (
              <div className="rounded-3xl border bg-card p-6 space-y-2.5">
                <h3 className="text-sm font-extrabold">Smart Alternative / Backup Courses</h3>
                {dossier.ssGuide.alternativeRelatedCourses.map((alt) => (
                  <div key={alt.course} className="rounded-xl border bg-background p-3 text-xs">
                    <p className="font-bold">{alt.course}</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">{alt.whyGoodBackup}</p>
                  </div>
                ))}
              </div>
            )}
            {dossier.ssGuide.studyOpportunitiesAndScholarships?.length > 0 && (
              <div className="rounded-3xl border bg-card p-6 space-y-2.5">
                <h3 className="text-sm font-extrabold">Study Opportunities &amp; Scholarships</h3>
                {dossier.ssGuide.studyOpportunitiesAndScholarships.map((sch) => (
                  <div key={sch.name} className="rounded-xl border bg-background p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-bold">{sch.name}</p>
                      <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                        {sch.coverage}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">{sch.eligibility}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== STAGE 3: UNDERGRADUATE GUIDE ==================== */}
      {stage === "undergraduate" && dossier.undergradGuide && (
        <div className="space-y-5">
          {/* Portfolio Projects + Certifications */}
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-3xl border bg-card p-6 space-y-3">
              <h3 className="flex items-center gap-2 font-heading text-base font-extrabold">
                <Rocket className="h-4 w-4 text-brand" /> Projects to Build for Experience
              </h3>
              <div className="space-y-3">
                {(dossier.undergradGuide.portfolioProjects || []).map((proj) => (
                  <div key={proj.title} className="rounded-2xl border bg-background p-3.5 text-xs space-y-1">
                    <p className="font-extrabold text-brand">{proj.title}</p>
                    <p className="text-muted-foreground">{proj.problemSolved}</p>
                    <div className="flex flex-wrap gap-2 pt-1 text-[10px] font-bold">
                      <span className="rounded-md bg-muted px-2 py-0.5">Stack: {proj.techOrMethod}</span>
                      <span className="rounded-md bg-emerald-500/10 px-2 py-0.5 text-emerald-700 dark:text-emerald-300">
                        Deliverable: {proj.deliverable}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-3xl border bg-card p-6 space-y-3">
              <h3 className="flex items-center gap-2 font-heading text-base font-extrabold">
                <Award className="h-4 w-4 text-amber-500" /> Professional Certifications Roadmap
              </h3>
              <div className="space-y-2.5">
                {(dossier.undergradGuide.certifications || []).map((cert) => (
                  <div key={cert.name} className="rounded-2xl border bg-background p-3.5 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-extrabold">{cert.name}</p>
                      <span className="rounded-full bg-brand-light px-2 py-0.5 text-[10px] font-bold text-brand">
                        {cert.stageTiming}
                      </span>
                    </div>
                    <p className="text-[11px] font-semibold text-muted-foreground">
                      {cert.provider} · {cert.costTier}
                    </p>
                    <p className="text-[11px] text-muted-foreground">{cert.roiNote}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Academic Focus + SIWES & Job Positioning */}
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-3xl border bg-card p-6 space-y-3">
              <h3 className="text-sm font-extrabold">Campus Academic Focus &amp; SIWES Playbook</h3>
              <div className="flex flex-wrap gap-1.5">
                {(dossier.undergradGuide.academicFocus?.keyModules || []).map((m) => (
                  <span key={m} className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-semibold">
                    {m}
                  </span>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                <span className="font-bold text-foreground">CGPA Reality:</span>{" "}
                {dossier.undergradGuide.academicFocus?.gradeAdvice}
              </p>
              <div className="rounded-2xl border bg-background p-3.5 text-xs space-y-1.5">
                <p className="font-extrabold">SIWES / Internship Strategy</p>
                <p className="text-[11px] text-muted-foreground">
                  Target: {(dossier.undergradGuide.siwesAndInternships?.targetOrganizations || []).join(", ")}
                </p>
                <ul className="space-y-1 text-[11px] text-muted-foreground">
                  {(dossier.undergradGuide.siwesAndInternships?.howToLandIt || []).map((s) => (
                    <li key={s}>• {s}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="rounded-3xl border bg-card p-6 space-y-3">
              <h3 className="text-sm font-extrabold">Positioning for Job Opportunities &amp; Ladder</h3>
              <ul className="space-y-1.5 text-xs">
                {(dossier.undergradGuide.jobPositioningChecklist || []).map((p) => (
                  <li key={p} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
              {dossier.undergradGuide.progressionLadder && (
                <div className="grid grid-cols-3 gap-2 pt-2 text-[11px]">
                  <div className="rounded-xl bg-background p-2.5 border">
                    <p className="font-extrabold text-muted-foreground">Entry</p>
                    <p className="mt-1 font-semibold">
                      {(dossier.undergradGuide.progressionLadder.entry || []).join(", ")}
                    </p>
                  </div>
                  <div className="rounded-xl bg-background p-2.5 border">
                    <p className="font-extrabold text-brand">Mid-Level</p>
                    <p className="mt-1 font-semibold">
                      {(dossier.undergradGuide.progressionLadder.mid || []).join(", ")}
                    </p>
                  </div>
                  <div className="rounded-xl bg-background p-2.5 border">
                    <p className="font-extrabold text-emerald-600 dark:text-emerald-400">Senior</p>
                    <p className="mt-1 font-semibold">
                      {(dossier.undergradGuide.progressionLadder.senior || []).join(", ")}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== STAGE 4: GRADUATE GUIDE ==================== */}
      {stage === "graduate" && dossier.graduateGuide && (
        <div className="space-y-5">
          {/* Positioning & Transition Strategy */}
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-3xl border bg-card p-6 space-y-3">
              <h3 className="flex items-center gap-2 font-heading text-base font-extrabold">
                <Briefcase className="h-4 w-4 text-brand" /> Market Positioning Playbook
              </h3>
              <div className="rounded-2xl border border-brand/25 bg-brand-light/40 p-3.5 text-xs space-y-1">
                <p className="text-[10px] font-extrabold uppercase text-brand">Recommended CV / LinkedIn Headline</p>
                <p className="font-bold text-foreground">
                  {dossier.graduateGuide.positioningStrategy?.cvHeadline}
                </p>
                <p className="pt-1 text-muted-foreground">
                  {dossier.graduateGuide.positioningStrategy?.valuePitch}
                </p>
              </div>
              <div className="text-xs space-y-1">
                <p className="font-bold">Target Employer Tiers:</p>
                <p className="text-muted-foreground">
                  {(dossier.graduateGuide.positioningStrategy?.targetEmployerTiers || []).join(" · ")}
                </p>
              </div>
              <div className="text-xs space-y-1">
                <p className="font-bold">High-Signal Networking Channels:</p>
                <p className="text-muted-foreground">
                  {(dossier.graduateGuide.positioningStrategy?.networkingChannels || []).join(" · ")}
                </p>
              </div>
            </div>

            <div className="rounded-3xl border bg-card p-6 space-y-3">
              <h3 className="flex items-center gap-2 font-heading text-base font-extrabold">
                <TrendingUp className="h-4 w-4 text-emerald-500" /> Transition &amp; Bridge Plan
              </h3>
              <div className="space-y-2 text-xs">
                <div>
                  <p className="font-bold text-emerald-600 dark:text-emerald-400">Transferable Strengths You Already Have</p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {(dossier.graduateGuide.transitionPlan?.transferableStrengths || []).map((s) => (
                      <span key={s} className="rounded-md bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                        {s}
                      </span>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="font-bold text-amber-600 dark:text-amber-400">Critical Skill Gaps to Close</p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {(dossier.graduateGuide.transitionPlan?.criticalGaps || []).map((g) => (
                      <span key={g} className="rounded-md bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                        {g}
                      </span>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="font-bold">Smart Stepping-Stone / Bridge Roles</p>
                  <p className="text-muted-foreground">
                    {(dossier.graduateGuide.transitionPlan?.bridgeRoles || []).join(" · ")}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Where to Acquire Skills & Capacity-Boosting Certifications */}
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-3xl border bg-card p-6 space-y-3">
              <h3 className="flex items-center gap-2 font-heading text-base font-extrabold">
                <BookOpen className="h-4 w-4 text-cyan-500" /> Where to Acquire These Skills
              </h3>
              <div className="space-y-2">
                {(dossier.graduateGuide.whereToAcquireSkills || []).map((item) => (
                  <div key={`${item.skill}-${item.courseName}`} className="rounded-xl border bg-background p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-bold">{item.skill}</p>
                      <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold text-cyan-700 dark:text-cyan-300">
                        {item.costTier} · {item.duration}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {item.courseName} ({item.platform})
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-3xl border bg-card p-6 space-y-3">
              <h3 className="flex items-center gap-2 font-heading text-base font-extrabold">
                <Award className="h-4 w-4 text-amber-500" /> Certifications to Boost Capacity
              </h3>
              <div className="space-y-2">
                {(dossier.graduateGuide.certifications || []).map((cert) => (
                  <div key={cert.name} className="rounded-xl border bg-background p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-bold">{cert.name}</p>
                      <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold">
                        {cert.costTier}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {cert.provider} — {cert.hiringImpact}
                    </p>
                    {cert.skipWarning && (
                      <p className="text-[10px] text-amber-600 dark:text-amber-400">
                        Note: {cert.skipWarning}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Proof-of-Work Projects */}
          {dossier.graduateGuide.experienceProjects?.length > 0 && (
            <div className="rounded-3xl border bg-card p-6 space-y-3">
              <h3 className="flex items-center gap-2 font-heading text-base font-extrabold">
                <Rocket className="h-4 w-4 text-brand" /> Proof-of-Work Projects to Build Experience
              </h3>
              <div className="grid gap-3 md:grid-cols-3">
                {dossier.graduateGuide.experienceProjects.map((ep) => (
                  <div key={ep.title} className="rounded-2xl border bg-background p-4 text-xs space-y-1.5">
                    <p className="font-extrabold text-brand">{ep.title}</p>
                    <p className="text-muted-foreground">{ep.scope}</p>
                    <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                      Outcome: {ep.businessOutcome}
                    </p>
                    <span className="inline-block rounded-md bg-muted px-2 py-0.5 text-[10px] font-bold">
                      Format: {ep.portfolioFormat}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Businesses & Ventures Based on Their Discipline */}
          {dossier.graduateGuide.businessIdeasFromDiscipline?.length > 0 && (
            <div className="rounded-3xl border border-emerald-500/30 bg-card p-6 space-y-3">
              <h3 className="flex items-center gap-2 font-heading text-base font-extrabold text-emerald-700 dark:text-emerald-300">
                <Lightbulb className="h-5 w-5" /> Businesses &amp; Ventures You Can Start From Your Discipline
              </h3>
              <div className="grid gap-4 md:grid-cols-3">
                {dossier.graduateGuide.businessIdeasFromDiscipline.map((biz) => (
                  <div key={biz.name} className="flex flex-col rounded-2xl border bg-background p-4 text-xs space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-heading text-sm font-extrabold">{biz.name}</p>
                      <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                        {biz.startupCapitalTier}
                      </span>
                    </div>
                    <p className="text-muted-foreground flex-1">{biz.concept}</p>
                    <div className="space-y-1 border-t pt-2 text-[11px]">
                      <p>
                        <span className="font-bold">Target Customers:</span> {biz.targetCustomers}
                      </p>
                      <p>
                        <span className="font-bold">Revenue Model:</span> {biz.revenueModel}
                      </p>
                      <p className="text-emerald-700 dark:text-emerald-300 font-semibold">
                        30-Day Validation: {biz.first30DaysValidation}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== SHARED: 5-YEAR AI OUTLOOK & SKILLS ==================== */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-3xl border bg-card p-6 space-y-3">
          <h3 className="font-heading text-base font-extrabold">
            5-Year Future-Proofing &amp; AI Impact
          </h3>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {dossier.fiveYearOutlook?.aiImpact}
          </p>
          <div className="grid gap-3 sm:grid-cols-2 text-xs">
            <div className="rounded-2xl bg-background p-3 border">
              <p className="font-bold text-emerald-600 dark:text-emerald-400">Growth Drivers</p>
              <ul className="mt-1 space-y-1 text-[11px] text-muted-foreground">
                {(dossier.fiveYearOutlook?.drivers || []).map((d) => (
                  <li key={d}>• {d}</li>
                ))}
              </ul>
            </div>
            <div className="rounded-2xl bg-background p-3 border">
              <p className="font-bold text-amber-600 dark:text-amber-400">Watch-Out Risks</p>
              <ul className="mt-1 space-y-1 text-[11px] text-muted-foreground">
                {(dossier.fiveYearOutlook?.risks || []).map((r) => (
                  <li key={r}>• {r}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        <div className="rounded-3xl border bg-card p-6 space-y-3">
          <h3 className="font-heading text-base font-extrabold">Core Skills, Tools &amp; Daily Reality</h3>
          <div className="flex flex-wrap gap-1.5">
            {(dossier.skillsNeeded?.technical || []).map((s) => (
              <span key={s} className="rounded-md bg-brand-light px-2 py-0.5 text-[11px] font-bold text-brand">
                {s}
              </span>
            ))}
            {(dossier.skillsNeeded?.tools || []).map((t) => (
              <span key={t} className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-semibold">
                {t}
              </span>
            ))}
            {(dossier.skillsNeeded?.soft || []).map((sf) => (
              <span key={sf} className="rounded-md border px-2 py-0.5 text-[11px] font-medium">
                {sf}
              </span>
            ))}
          </div>
          {dossier.dayInTheLife?.length > 0 && (
            <ul className="space-y-1 text-xs text-muted-foreground pt-1">
              {dossier.dayInTheLife.map((d) => (
                <li key={d}>• {d}</li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* ==================== CAREER ROADMAP PROGRESSION (YEARS PER STAGE) ==================== */}
      <div className="rounded-3xl border bg-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 font-heading text-base font-extrabold">
              <Clock className="h-4 w-4 text-brand" /> Career Roadmap Progression &amp; Years Per Stage
            </h3>
            <p className="text-xs text-muted-foreground">
              End-to-end timeline showing how many years each career stage typically takes from where you are today to leadership.
            </p>
          </div>
          {onRefreshDossier && (!dossier.careerProgression || dossier.careerProgression.length === 0) && (
            <button
              type="button"
              onClick={onRefreshDossier}
              className="inline-flex items-center gap-1 rounded-xl border bg-background px-3 py-1.5 text-[11px] font-bold hover:border-brand"
            >
              <RefreshCw className="h-3 w-3" /> Regenerate AI Timeline
            </button>
          )}
        </div>

        <div className="relative space-y-3 before:absolute before:bottom-4 before:left-[17px] before:top-4 before:w-0.5 before:bg-border">
          {progressionStages.map((st, idx) => (
            <div key={`${st.stageTitle}-${idx}`} className="relative flex items-start gap-3.5 pl-1">
              <span className="relative z-10 mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-brand bg-card text-[11px] font-extrabold text-brand">
                {st.stageNumber || idx + 1}
              </span>
              <div className="flex-1 rounded-2xl border bg-background p-4 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-brand">
                      {st.stageTitle}
                    </p>
                    <h4 className="font-heading text-sm font-extrabold">{st.roleTitle}</h4>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full bg-brand-light px-2.5 py-0.5 text-[11px] font-extrabold text-brand">
                      <Clock className="h-3 w-3" /> {st.yearsRequired}
                    </span>
                    {st.cumulativeTimeline && (
                      <span className="rounded-full bg-muted px-2.5 py-0.5 text-[10px] font-bold text-muted-foreground">
                        {st.cumulativeTimeline}
                      </span>
                    )}
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">{st.keyFocus}</p>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                  {st.milestoneUnlock && (
                    <span className="font-semibold text-foreground/85">
                      Milestone: <span className="text-muted-foreground">{st.milestoneUnlock}</span>
                    </span>
                  )}
                  {st.estimatedSalary && (
                    <span className="font-extrabold text-emerald-600 dark:text-emerald-400">
                      Est. Pay: {st.estimatedSalary}
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ==================== INTERACTIVE PERSISTENT ROADMAP CHECKLIST ==================== */}
      {dossier.roadmap?.length > 0 && (
        <div className="rounded-3xl border bg-card p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-heading text-base font-extrabold">
                Interactive Career Roadmap Checklist
              </h3>
              <p className="text-xs text-muted-foreground">
                Check off milestones as you complete them — saved automatically to your account.
              </p>
            </div>
            <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
              {completedCount}/{allMilestoneKeys.length} Done ({roadmapPct}%)
            </span>
          </div>

          <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all"
              style={{ width: `${roadmapPct}%` }}
            />
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {dossier.roadmap.map((phase, pIdx) => (
              <div key={phase.id || phase.phase} className="rounded-2xl border bg-background p-4 space-y-2.5">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-brand">
                    {phase.timeline}
                  </span>
                  <h4 className="font-heading text-sm font-extrabold">{phase.phase}</h4>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">{phase.focus}</p>
                </div>
                <div className="space-y-1.5 pt-1">
                  {(phase.deliverables || []).map((del, dIdx) => {
                    const key = `${dossier.slug}__${phase.id || pIdx}__${dIdx}`;
                    const checked = Boolean(roadmapProgress[key]);
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => onToggleMilestone(key, !checked)}
                        className={`flex w-full items-start gap-2 rounded-xl border p-2 text-left text-xs transition ${
                          checked
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 line-through"
                            : "bg-card hover:border-brand/40"
                        }`}
                      >
                        {checked ? (
                          <CheckSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        ) : (
                          <Square className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        )}
                        <span>{del}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== CHALLENGES + LIVE ECOSYSTEM MENTORS & OPPORTUNITIES ==================== */}
      {dossier.challengesAndRisks?.length > 0 && (
        <div className="rounded-3xl border bg-card p-6 space-y-3">
          <h3 className="flex items-center gap-2 font-heading text-base font-extrabold">
            <ShieldAlert className="h-4 w-4 text-amber-500" /> Reality Check: Common Obstacles &amp; How to Beat Them
          </h3>
          <div className="grid gap-3 md:grid-cols-2">
            {dossier.challengesAndRisks.map((cr) => (
              <div key={cr.challenge} className="rounded-2xl border bg-background p-3.5 text-xs space-y-1">
                <p className="font-bold text-amber-700 dark:text-amber-300">{cr.challenge}</p>
                <p className="text-muted-foreground">Mitigation: {cr.mitigation}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {(matchedMentors.length > 0 || matchedOpportunities.length > 0) && (
        <div className="grid gap-5 lg:grid-cols-2">
          {matchedMentors.length > 0 && (
            <div className="rounded-3xl border bg-card p-6 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 font-heading text-sm font-extrabold">
                  <Users className="h-4 w-4 text-brand" /> Matching Verified Mentors on Akeko+
                </h3>
                <Link href="/mentors" className="text-[11px] font-bold text-brand hover:underline">
                  Browse All →
                </Link>
              </div>
              <div className="space-y-2">
                {matchedMentors.map((m) => (
                  <Link
                    key={m.id}
                    href="/mentors"
                    className="flex items-center justify-between gap-3 rounded-xl border bg-background p-3 text-xs hover:border-brand/50"
                  >
                    <div>
                      <p className="font-bold">{m.fullName}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {m.title || m.currentJobTitle || m.professionalField}
                        {m.company ? ` · ${m.company}` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-lg bg-brand-light px-2.5 py-1 text-[10px] font-bold text-brand">
                      Connect
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {matchedOpportunities.length > 0 && (
            <div className="rounded-3xl border bg-card p-6 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 font-heading text-sm font-extrabold">
                  <Sparkles className="h-4 w-4 text-emerald-500" /> Live Scholarships &amp; Opportunities
                </h3>
                <Link href="/opportunities" className="text-[11px] font-bold text-brand hover:underline">
                  Explore All →
                </Link>
              </div>
              <div className="space-y-2">
                {matchedOpportunities.map((o) => (
                  <Link
                    key={o.id}
                    href="/opportunities"
                    className="flex items-center justify-between gap-3 rounded-xl border bg-background p-3 text-xs hover:border-brand/50"
                  >
                    <div>
                      <p className="font-bold">{o.title}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {o.organization || o.category || "Opportunity"}
                        {o.country ? ` · ${o.country}` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                      View
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
