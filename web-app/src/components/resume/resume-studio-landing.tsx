"use client";

import Image from "next/image";
import {
  ArrowRight,
  Award,
  Bot,
  CheckCircle2,
  CopyPlus,
  Eye,
  FilePlus2,
  FileText,
  FileUp,
  FolderOpen,
  Globe,
  Mail,
  Layers,
  Target,
  Trash2,
} from "lucide-react";
import type {
  ResumeTemplateId,
  WebResumeDocument,
} from "@/services/resume-web-service";

interface ResumeStudioLandingProps {
  stageLabel: string;
  firstName: string;
  selectedTemplate: ResumeTemplateId;
  savedResumes: WebResumeDocument[];
  onSelectTemplate: (template: ResumeTemplateId) => void;
  onOpenGeneratePicker: () => void;
  onOpenSavedResume: (doc: WebResumeDocument) => void;
  onDuplicateSavedResume: (doc: WebResumeDocument) => void;
  onDeleteSavedResume: (id: string) => void;
  onOpenCoach: () => void;
}

const DESIGN_FORMATS: Array<{
  id: ResumeTemplateId;
  name: string;
  tagline: string;
  bestFor: string;
  accentBar: string;
  isDarkHeader?: boolean;
  isSidebar?: boolean;
  isCentered?: boolean;
  isMinimal?: boolean;
}> = [
  {
    id: "sidebar",
    name: "Executive Sidebar",
    tagline:
      "Thick navy left margin with profile photo, contact & skills beside a wide, cleanly demarcated main column.",
    bestFor: "Executive, Corporate, International & Standout CVs",
    accentBar: "bg-[#0f2942]",
    isSidebar: true,
  },
  {
    id: "executive",
    name: "Executive Classic",
    tagline: "Crisp top-border masthead with clean corporate hierarchy & structured bullets.",
    bestFor: "Corporate, Finance, Consulting & Graduate Roles",
    accentBar: "bg-[#0077b5]",
  },
  {
    id: "modern",
    name: "Modern Banner",
    tagline: "Bold dark slate header banner with cyan highlights and pill skill tags.",
    bestFor: "Tech, Product, Engineering & Startup Internships",
    accentBar: "bg-cyan-500",
    isDarkHeader: true,
  },
  {
    id: "minimal",
    name: "Minimal ATS Clean",
    tagline: "Ultra-clean monochrome single-column layout built for 100% ATS readability.",
    bestFor: "High-Density 1-Page Applications & Global Roles",
    accentBar: "bg-slate-900",
    isMinimal: true,
  },
  {
    id: "academic",
    name: "Academic & Scholarship",
    tagline: "Centered editorial masthead elevating Education, Honours, Awards & Projects first.",
    bestFor: "Scholarships, Fellowships, SS3 Admissions & Postgrad",
    accentBar: "bg-blue-900",
    isCentered: true,
  },
];

export function ResumeStudioLanding({
  stageLabel,
  firstName,
  selectedTemplate,
  savedResumes,
  onSelectTemplate,
  onOpenGeneratePicker,
  onOpenSavedResume,
  onDuplicateSavedResume,
  onDeleteSavedResume,
  onOpenCoach,
}: ResumeStudioLandingProps) {
  return (
    <div className="mx-auto max-w-7xl space-y-8">
      {/* 1. AI RESUME BUILDER AVATAR HERO SECTION */}
      <section className="relative overflow-hidden rounded-xl border bg-card p-6 sm:p-8">
        <div className="grid items-center gap-6 lg:grid-cols-12">
          {/* AI Avatar Portrait */}
          <div className="flex flex-col items-center lg:col-span-4">
            <div className="relative">
              <div className="relative h-44 w-44 overflow-hidden rounded-2xl border-2 border-brand/30 bg-[linear-gradient(145deg,#EAF3FF_0%,#F3EEFF_100%)] p-2 shadow-lg sm:h-52 sm:w-52 dark:bg-[linear-gradient(145deg,#0f2038_0%,#181c36_100%)]">
                <Image
                  src="/images/landing/tool-04-resume-studio.webp"
                  alt="Akeko+ AI Resume Builder Avatar"
                  fill
                  sizes="208px"
                  className="object-contain p-2"
                  priority
                />
              </div>
              <span className="absolute -bottom-2.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-cyan-400/40 bg-slate-950/90 px-3 py-1 text-xs font-extrabold text-cyan-300 shadow-lg">
                AI Resume Architect · Online
              </span>
            </div>
          </div>

          {/* Hero Description + Primary CTA */}
          <div className="space-y-5 text-center lg:col-span-8 lg:text-left">
            <h1 className="font-heading text-2xl font-extrabold tracking-tight sm:text-4xl">
              Build ATS-Winning Resumes &amp; Cover Letters,{" "}
              <span className="text-brand">{firstName}</span>
            </h1>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-1 lg:justify-start">
              <button
                type="button"
                onClick={onOpenGeneratePicker}
                className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-2 rounded-2xl px-6 py-3.5 text-sm font-extrabold text-white shadow-lg shadow-brand/20 transition hover:opacity-95"
              >
                <Layers className="h-4 w-4" /> Generate New Resume{" "}
                <ArrowRight className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={onOpenCoach}
                className="inline-flex items-center gap-2 rounded-2xl border bg-background px-5 py-3.5 text-sm font-bold transition hover:border-brand hover:text-brand"
              >
                <Bot className="h-4 w-4 text-violet-500" /> Ask AI Resume Coach
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 2. CAPABILITIES OVERVIEW (NO START LINKS, LAYOUT-DRIVEN) */}
      <section className="space-y-4">
        <h2 className="font-heading text-lg font-extrabold">
          What Akeko+ AI Resume Studio Can Do
        </h2>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { title: "Create from Scratch", icon: FilePlus2, tone: "bg-brand/15 text-brand" },
            { title: "Upload & Optimize CV", icon: FileUp, tone: "bg-cyan-500/15 text-cyan-500" },
            { title: "Tailor from Job Link", icon: Globe, tone: "bg-violet-500/15 text-violet-500" },
            { title: "AI Cover Letter & Kit", icon: Mail, tone: "bg-emerald-500/15 text-emerald-500" },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.title}
                className="flex items-center gap-3.5 rounded-2xl border bg-card p-5"
              >
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${card.tone}`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="font-heading text-sm font-extrabold text-foreground">
                  {card.title}
                </h3>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. CHOOSE FROM 5 RECRUITER-TESTED RESUME DESIGN FORMATS */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-heading text-lg font-extrabold">
            <Award className="h-5 w-5 text-brand" /> 5 Resume Design Formats
          </h2>
          <button
            type="button"
            onClick={onOpenGeneratePicker}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-extrabold text-white hover:bg-brand-dark"
          >
            Generate with Selected Design <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {DESIGN_FORMATS.map((fmt) => {
            const isSelected = selectedTemplate === fmt.id;
            return (
              <button
                key={fmt.id}
                type="button"
                onClick={() => onSelectTemplate(fmt.id)}
                className={`group flex flex-col overflow-hidden rounded-2xl border bg-card text-left transition ${
                  isSelected
                    ? "border-brand ring-2 ring-brand/30 shadow-lg"
                    : "hover:border-brand/60 hover:shadow-md"
                }`}
              >
                {/* Crisp Visual Miniature Thumbnail */}
                <div className="border-b bg-slate-100/90 p-3.5 dark:bg-slate-900/70">
                  {fmt.isSidebar ? (
                    <div className="mx-auto grid h-40 w-full max-w-[160px] grid-cols-12 overflow-hidden rounded-lg bg-white text-slate-800 shadow-sm ring-1 ring-slate-200 transition group-hover:scale-[1.02]">
                      {/* Thick Navy Left Margin with Profile Avatar */}
                      <div className="col-span-4 flex flex-col items-center gap-2 bg-[#0f2942] p-2">
                        <div className="h-8 w-8 rounded-full border border-sky-300/70 bg-sky-800" />
                        <div className="w-full space-y-1 border-t border-white/15 pt-1.5">
                          <div className="h-1 w-6 rounded bg-sky-300/80" />
                          <div className="h-1 w-full rounded bg-white/30" />
                          <div className="h-1 w-4/5 rounded bg-white/30" />
                        </div>
                        <div className="w-full space-y-1 border-t border-white/15 pt-1.5">
                          <div className="h-1 w-7 rounded bg-sky-300/80" />
                          <div className="h-1 w-full rounded bg-white/30" />
                          <div className="h-1 w-3/4 rounded bg-white/30" />
                        </div>
                      </div>
                      {/* Wider Right Main Content */}
                      <div className="col-span-8 space-y-2 p-2.5">
                        <div className="border-b-2 border-[#0f2942] pb-1.5">
                          <div className="h-2 w-16 rounded bg-[#0f2942]" />
                          <div className="mt-1 h-1 w-12 rounded bg-sky-600/80" />
                        </div>
                        <div className="space-y-1">
                          <div className="h-1 w-10 rounded bg-[#0f2942]/75" />
                          <div className="h-1 w-full rounded bg-slate-200" />
                          <div className="h-1 w-5/6 rounded bg-slate-200" />
                        </div>
                        <div className="space-y-1">
                          <div className="h-1 w-12 rounded bg-[#0f2942]/75" />
                          <div className="h-1 w-full rounded bg-slate-200" />
                          <div className="h-1 w-4/5 rounded bg-slate-200" />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="mx-auto h-40 w-full max-w-[160px] overflow-hidden rounded-lg bg-white p-3 text-slate-800 shadow-sm ring-1 ring-slate-200 transition group-hover:scale-[1.02]">
                      {fmt.isDarkHeader ? (
                        <div className="rounded bg-slate-900 p-2 text-white">
                          <div className="h-2 w-20 rounded bg-white/90" />
                          <div className="mt-1 h-1.5 w-14 rounded bg-cyan-400" />
                        </div>
                      ) : fmt.isCentered ? (
                        <div className="border-b-2 border-blue-900 pb-2 text-center">
                          <div className="mx-auto h-2 w-20 rounded bg-slate-900" />
                          <div className="mx-auto mt-1 h-1.5 w-14 rounded bg-blue-800/70" />
                        </div>
                      ) : (
                        <div
                          className={`border-b-2 pb-2 ${
                            fmt.isMinimal ? "border-slate-900" : "border-[#0077b5]"
                          }`}
                        >
                          <div className="h-2 w-24 rounded bg-slate-900" />
                          <div
                            className={`mt-1 h-1.5 w-16 rounded ${
                              fmt.isMinimal ? "bg-slate-500" : "bg-[#0077b5]/80"
                            }`}
                          />
                        </div>
                      )}

                      {/* Miniature Demarcated Sections */}
                      <div className="mt-2.5 space-y-2">
                        <div>
                          <div className={`h-1.5 w-12 rounded ${fmt.accentBar} opacity-75`} />
                          <div className="mt-1 space-y-1">
                            <div className="h-1 w-full rounded bg-slate-200" />
                            <div className="h-1 w-5/6 rounded bg-slate-200" />
                          </div>
                        </div>
                        <div>
                          <div className={`h-1.5 w-14 rounded ${fmt.accentBar} opacity-75`} />
                          <div className="mt-1 space-y-1">
                            <div className="h-1 w-full rounded bg-slate-200" />
                            <div className="h-1 w-4/5 rounded bg-slate-200" />
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          <span className="h-2 w-7 rounded bg-slate-200" />
                          <span className="h-2 w-8 rounded bg-slate-200" />
                          <span className="h-2 w-6 rounded bg-slate-200" />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 p-3.5">
                  <h3 className="font-heading text-xs font-extrabold group-hover:text-brand">
                    {fmt.name}
                  </h3>
                  {isSelected && (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-brand" />
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. YOUR SAVED RESUMES & TAILORED VERSIONS */}
      <section className="rounded-xl border bg-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-heading text-base font-extrabold">
            <FolderOpen className="h-4 w-4 text-brand" /> Saved Resumes ({savedResumes.length})
          </h2>
          <button
            type="button"
            onClick={onOpenGeneratePicker}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-extrabold text-white hover:bg-brand-dark"
          >
            <Layers className="h-3.5 w-3.5" /> Generate New Resume
          </button>
        </div>

        {savedResumes.length === 0 ? (
          <div className="rounded-2xl border border-dashed bg-background p-8 text-center space-y-2.5">
            <FileText className="mx-auto h-8 w-8 text-muted-foreground/40" />
            <p className="text-sm font-bold">No saved resumes yet</p>
            <p className="mx-auto max-w-md text-xs text-muted-foreground">
              Click <strong>Generate New Resume</strong> above to create a fresh CV from scratch,
              upload an existing resume for AI optimization, or tailor one from a job link.
            </p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {savedResumes.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border bg-background p-4 transition hover:border-brand/50"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="line-clamp-1 font-heading text-sm font-extrabold">
                      {item.title || item.fullName || "Untitled Resume"}
                    </p>
                    <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-bold capitalize text-muted-foreground">
                      {item.template}
                    </span>
                  </div>
                  <p className="line-clamp-1 text-xs text-muted-foreground">
                    {item.targetCompany
                      ? `${item.targetCompany} · ${item.targetJobTitle || item.headline}`
                      : item.headline || item.fullName || "Editable CV draft"}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs">
                    {typeof item.atsScore === "number" && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 font-bold text-emerald-600 dark:text-emerald-400">
                        <Target className="h-2.5 w-2.5" /> ATS {item.atsScore}/100
                      </span>
                    )}
                    {item.isPublic && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-cyan-500/15 px-2 py-0.5 font-bold text-cyan-600 dark:text-cyan-400">
                        <Eye className="h-2.5 w-2.5" /> Public · {item.viewsCount || 0} views
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 border-t pt-3">
                  <button
                    type="button"
                    onClick={() => onOpenSavedResume(item)}
                    className="flex-1 rounded-xl bg-brand px-3 py-1.5 text-xs font-extrabold text-white hover:bg-brand-dark"
                  >
                    Edit &amp; Export
                  </button>
                  <button
                    type="button"
                    title="Duplicate resume"
                    onClick={() => onDuplicateSavedResume(item)}
                    className="rounded-xl border bg-card p-1.5 text-muted-foreground hover:border-brand hover:text-brand"
                  >
                    <CopyPlus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Delete resume"
                    onClick={() => onDeleteSavedResume(item.id)}
                    className="rounded-xl border bg-card p-1.5 text-muted-foreground hover:border-rose-500 hover:text-rose-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
