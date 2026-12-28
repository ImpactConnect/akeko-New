"use client";

import { ArrowRight, FilePlus2, FileUp, Globe, Mail, Layers, X } from "lucide-react";

export type GenerateResumeAction = "scratch" | "upload" | "job-link" | "cover-letter";

interface GenerateResumePickerModalProps {
  open: boolean;
  onClose: () => void;
  onSelect: (action: GenerateResumeAction) => void;
}

export function GenerateResumePickerModal({
  open,
  onClose,
  onSelect,
}: GenerateResumePickerModalProps) {
  if (!open) return null;

  const options: Array<{
    id: GenerateResumeAction;
    title: string;
    subtitle: string;
    badge: string;
    icon: React.ComponentType<{ className?: string }>;
    accent: string;
  }> = [
    {
      id: "scratch",
      title: "Create Resume from Scratch",
      subtitle:
        "Build a clean, ATS-ready CV for a job, SIWES/internship, or scholarship application with 4 designs & AI bullet polish.",
      badge: "Guided Builder",
      icon: FilePlus2,
      accent: "bg-brand/15 text-brand",
    },
    {
      id: "upload",
      title: "Upload Existing Resume to Optimize",
      subtitle:
        "Upload your PDF/DOCX CV — tell us if you have a target job opening and AI restructures & upgrades your bullets.",
      badge: "PDF / DOCX Import",
      icon: FileUp,
      accent: "bg-cyan-500/15 text-cyan-500",
    },
    {
      id: "job-link",
      title: "Provide Job Link for Tailored Resume",
      subtitle:
        "Copy & paste a job or scholarship URL — AI extracts exact requirements & crafts a truthful tailored CV copy.",
      badge: "1-Click Link Tailor",
      icon: Globe,
      accent: "bg-violet-500/15 text-violet-500",
    },
    {
      id: "cover-letter",
      title: "Create a Tailored Cover Letter",
      subtitle:
        "Upload your resume, pick a saved CV, or enter quick details to generate an editable, PDF-ready cover letter.",
      badge: "Letter & SOP",
      icon: Mail,
      accent: "bg-emerald-500/15 text-emerald-500",
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-2xl overflow-hidden rounded-xl border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b bg-muted/30 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand hover:bg-brand-dark transition-colors text-white">
              <Layers className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-heading text-base font-extrabold">
                How would you like to get started?
              </h2>
              <p className="text-xs text-muted-foreground">
                Every generated resume or letter is 100% editable and exports cleanly to PDF.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close options modal"
            className="rounded-xl border bg-background p-2 text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid gap-3 p-6 sm:grid-cols-2">
          {options.map((opt) => {
            const Icon = opt.icon;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  onClose();
                  onSelect(opt.id);
                }}
                className="group flex flex-col justify-between gap-3 rounded-2xl border bg-background p-4 text-left transition hover:border-brand hover:bg-brand/5"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div
                      className={`flex h-10 w-10 items-center justify-center rounded-xl ${opt.accent}`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-bold text-muted-foreground">
                      {opt.badge}
                    </span>
                  </div>
                  <div>
                    <h3 className="font-heading text-sm font-extrabold text-foreground group-hover:text-brand">
                      {opt.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {opt.subtitle}
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-brand">
                  Continue <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
