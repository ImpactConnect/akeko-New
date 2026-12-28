"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Calendar,
  ExternalLink,
  FileText,
  Kanban,
  Loader2,
  Mic,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useAuth } from "@/components/providers/app-providers";
import {
  createTrackedApplication,
  deleteTrackedApplication,
  fetchTrackedApplications,
  moveTrackedApplication,
  type ApplicationStage,
  type TrackedApplication,
} from "@/services/powerups-web-service";

const COLUMNS: Array<{
  id: ApplicationStage;
  label: string;
  accent: string;
}> = [
  { id: "saved", label: "Saved", accent: "border-slate-300 bg-slate-500/10 text-slate-700 dark:text-slate-300" },
  { id: "drafting", label: "Drafting SOP / CV", accent: "border-brand bg-brand-light text-brand" },
  { id: "submitted", label: "Submitted", accent: "border-sky-400 bg-sky-500/10 text-sky-700 dark:text-sky-300" },
  { id: "interview", label: "Interview Panel", accent: "border-indigo-400 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" },
  { id: "offer", label: "Offer / Awarded", accent: "border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
];

export default function ApplicationKanbanPage() {
  const { firebaseUser, loading: authLoading } = useAuth();
  const [apps, setApps] = useState<TrackedApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);

  const [title, setTitle] = useState("");
  const [organization, setOrganization] = useState("");
  const [category, setCategory] = useState<TrackedApplication["category"]>("Scholarship");
  const [stage, setStage] = useState<ApplicationStage>("saved");
  const [deadline, setDeadline] = useState("");
  const [link, setLink] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadApps = useCallback(async () => {
    if (!firebaseUser) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const list = await fetchTrackedApplications(firebaseUser.uid);
      setApps(list);
    } finally {
      setLoading(false);
    }
  }, [firebaseUser]);

  useEffect(() => {
    if (!authLoading) {
      void loadApps();
    }
  }, [authLoading, loadApps]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!firebaseUser || !title.trim()) return;
    setSubmitting(true);
    try {
      await createTrackedApplication(firebaseUser.uid, {
        title: title.trim(),
        organization: organization.trim(),
        category,
        stage,
        deadline: deadline || undefined,
        link: link.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      setTitle("");
      setOrganization("");
      setDeadline("");
      setLink("");
      setNotes("");
      setShowAdd(false);
      await loadApps();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleShift(app: TrackedApplication, dir: -1 | 1) {
    if (!firebaseUser) return;
    const idx = COLUMNS.findIndex((c) => c.id === app.stage);
    const next = COLUMNS[idx + dir];
    if (!next) return;
    setApps((prev) => prev.map((a) => (a.id === app.id ? { ...a, stage: next.id } : a)));
    await moveTrackedApplication(firebaseUser.uid, app.id, next.id);
  }

  async function handleDelete(appId: string) {
    if (!firebaseUser) return;
    setApps((prev) => prev.filter((a) => a.id !== appId));
    await deleteTrackedApplication(firebaseUser.uid, appId);
  }

  if (authLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-brand" />
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border bg-card p-8 text-center">
        <Kanban className="mx-auto h-10 w-10 text-brand" />
        <h1 className="mt-3 font-heading text-xl font-extrabold">
          Scholarship &amp; Job Application Tracker
        </h1>
        <p className="mt-2 text-xs text-muted-foreground">
          Sign in to organize your scholarships, internships, graduate jobs, and fellowships
          from Saved through Offer.
        </p>
        <Link
          href="/sign-in"
          className="mt-5 inline-flex rounded-xl bg-brand px-5 py-2.5 text-xs font-bold text-white"
        >
          Sign In
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[28px] border border-[#DCE2EA] bg-[radial-gradient(ellipse_at_88%_12%,rgba(56,189,248,0.16),transparent_52%),radial-gradient(ellipse_at_12%_88%,rgba(99,91,255,0.10),transparent_52%),linear-gradient(135deg,#FFFFFF_0%,#F4F8FF_100%)] p-6 shadow-[0_22px_50px_-34px_rgba(17,24,39,0.2)] dark:border-slate-800 dark:bg-[radial-gradient(ellipse_at_88%_12%,rgba(56,163,241,0.14),transparent_52%),radial-gradient(ellipse_at_12%_88%,rgba(99,91,255,0.12),transparent_52%),linear-gradient(135deg,#111b29_0%,#0f1a2d_100%)]">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DCE2EA] bg-white/90 px-3.5 py-1 text-xs font-bold text-[#0966A6] dark:border-slate-700 dark:bg-slate-900/90 dark:text-[#58b4ff]">
            <Briefcase className="h-3.5 w-3.5" /> Career &amp; Scholarship Pipeline
          </span>
          <h1 className="mt-2 font-heading text-2xl font-bold text-[#111827] sm:text-3xl dark:text-white">
            Application Kanban Tracker
          </h1>
          <p className="mt-1 max-w-2xl text-xs text-[#586273] sm:text-sm dark:text-slate-300">
            Track every scholarship, SIWES placement, or graduate role alongside your ATS Resume
            and AI Mock Interview prep.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/opportunities"
            className="inline-flex min-h-[42px] items-center rounded-full border border-[#DCE2EA] bg-white/95 px-4 py-2 text-xs font-semibold text-[#111827] transition-colors hover:border-[#0966A6] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            Browse Opportunities
          </Link>
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-[#0966A6] px-5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#075286]"
          >
            <Plus className="h-4 w-4" /> Add Application
          </button>
        </div>
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-3 lg:grid-cols-5">
          {COLUMNS.map((c) => (
            <div key={c.id} className="h-72 animate-pulse rounded-2xl border bg-card" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
          {COLUMNS.map((col, colIdx) => {
            const colApps = apps.filter((a) => a.stage === col.id);
            return (
              <div
                key={col.id}
                className="flex min-h-[340px] flex-col rounded-2xl border bg-card/70 p-3"
              >
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${col.accent}`}
                  >
                    {col.label}
                  </span>
                  <span className="text-xs font-bold text-muted-foreground">
                    {colApps.length}
                  </span>
                </div>

                <div className="flex-1 space-y-2.5">
                  {colApps.length === 0 ? (
                    <div className="rounded-xl border border-dashed p-4 text-center text-xs text-muted-foreground">
                      No items in {col.label}
                    </div>
                  ) : (
                    colApps.map((app) => (
                      <div
                        key={app.id}
                        className="rounded-xl border bg-background p-3 shadow-xs space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="rounded bg-muted px-1.5 py-0.5 text-xs font-bold text-muted-foreground">
                            {app.category}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleDelete(app.id)}
                            className="text-muted-foreground hover:text-red-500"
                            aria-label="Delete application"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div>
                          <h3 className="text-xs font-extrabold leading-snug text-foreground">
                            {app.title}
                          </h3>
                          {app.organization && (
                            <p className="text-xs text-muted-foreground">
                              {app.organization}
                            </p>
                          )}
                        </div>

                        {app.deadline && (
                          <div className="flex items-center gap-1 text-xs font-semibold text-brand">
                            <Calendar className="h-3 w-3" /> Due {app.deadline}
                          </div>
                        )}

                        {app.notes && (
                          <p className="line-clamp-2 text-xs text-muted-foreground">
                            {app.notes}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <Link
                            href="/resume"
                            className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-xs font-semibold hover:text-brand"
                          >
                            <FileText className="h-3 w-3" /> CV
                          </Link>
                          <Link
                            href="/interview"
                            className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-xs font-semibold hover:text-brand"
                          >
                            <Mic className="h-3 w-3" /> Prep
                          </Link>
                          {app.link && (
                            <a
                              href={app.link}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-xs font-semibold hover:text-brand"
                            >
                              <ExternalLink className="h-3 w-3" /> Link
                            </a>
                          )}
                        </div>

                        <div className="flex items-center justify-between border-t pt-2">
                          <button
                            type="button"
                            disabled={colIdx === 0}
                            onClick={() => void handleShift(app, -1)}
                            className="inline-flex items-center gap-0.5 rounded-lg border px-2 py-1 text-xs font-bold disabled:opacity-30"
                          >
                            <ArrowLeft className="h-3 w-3" /> Back
                          </button>
                          <button
                            type="button"
                            disabled={colIdx === COLUMNS.length - 1}
                            onClick={() => void handleShift(app, 1)}
                            className="inline-flex items-center gap-0.5 rounded-lg bg-brand/10 px-2 py-1 text-xs font-bold text-brand disabled:opacity-30"
                          >
                            Advance <ArrowRight className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Application Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl border bg-card p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-lg font-extrabold">Add to Application Pipeline</h2>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="mt-4 space-y-3.5">
              <div>
                <label className="text-xs font-semibold">Opportunity / Role Title *</label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Chevening MSc Scholarship 2026 / Shell Graduate Trainee"
                  className="mt-1 w-full rounded-xl border bg-background px-3.5 py-2 text-sm"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-semibold">Organization / Sponsor</label>
                  <input
                    value={organization}
                    onChange={(e) => setOrganization(e.target.value)}
                    placeholder="e.g. UK FCDO / Paystack"
                    className="mt-1 w-full rounded-xl border bg-background px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold">Category</label>
                  <select
                    value={category}
                    onChange={(e) =>
                      setCategory(e.target.value as TrackedApplication["category"])
                    }
                    className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-sm"
                  >
                    <option value="Scholarship">Scholarship</option>
                    <option value="Job">Job</option>
                    <option value="Internship / SIWES">Internship / SIWES</option>
                    <option value="Fellowship">Fellowship</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-semibold">Initial Stage</label>
                  <select
                    value={stage}
                    onChange={(e) => setStage(e.target.value as ApplicationStage)}
                    className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-sm"
                  >
                    {COLUMNS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold">Deadline</label>
                  <input
                    type="date"
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                    className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold">Application Portal URL (optional)</label>
                <input
                  type="url"
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                  placeholder="https://..."
                  className="mt-1 w-full rounded-xl border bg-background px-3.5 py-2 text-sm"
                />
              </div>

              <div>
                <label className="text-xs font-semibold">Notes / Required Documents</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="2 reference letters, tailored CV, transcript..."
                  className="mt-1 w-full rounded-xl border bg-background p-3 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="rounded-xl border px-4 py-2 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-5 py-2 text-xs font-bold text-white"
                >
                  {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save to Board
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
