"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Calculator,
  CheckCircle2,
  Loader2,
  Plus,
  Save,
  Layers,
  Target,
  Trash2,
  TrendingUp,
} from "lucide-react";
import { useAuth } from "@/components/providers/app-providers";
import {
  fetchCgpaRecord,
  saveCgpaRecord,
  type CgpaCourseRow,
  type GradingScale,
} from "@/services/powerups-web-service";

const SCALE_POINTS: Record<GradingScale, Record<string, number>> = {
  "5.0": { A: 5, B: 4, C: 3, D: 2, E: 1, F: 0 },
  "4.0": { A: 4.0, "B+": 3.5, B: 3.0, "C+": 2.5, C: 2.0, D: 1.0, F: 0 },
};

function getStandingLabel(cgpa: number, scale: GradingScale): { label: string; color: string } {
  if (scale === "5.0") {
    if (cgpa >= 4.5) return { label: "First Class Honours", color: "text-emerald-600" };
    if (cgpa >= 3.5) return { label: "Second Class Upper (2:1)", color: "text-emerald-600" };
    if (cgpa >= 2.4) return { label: "Second Class Lower (2:2)", color: "text-brand" };
    if (cgpa >= 1.5) return { label: "Third Class", color: "text-brand" };
    return { label: "Pass / Academic Probation", color: "text-rose-600" };
  }
  if (cgpa >= 3.5) return { label: "Distinction / First Class", color: "text-emerald-600" };
  if (cgpa >= 3.0) return { label: "Upper Credit / 2:1", color: "text-emerald-600" };
  if (cgpa >= 2.5) return { label: "Lower Credit / 2:2", color: "text-brand" };
  if (cgpa >= 2.0) return { label: "Pass", color: "text-brand" };
  return { label: "Below Good Standing", color: "text-rose-600" };
}

export default function CgpaForecasterPage() {
  const { firebaseUser, profile, loading: authLoading } = useAuth();

  const [scale, setScale] = useState<GradingScale>("5.0");
  const [priorCgpa, setPriorCgpa] = useState<number>(0);
  const [priorUnits, setPriorUnits] = useState<number>(0);
  const [targetCgpa, setTargetCgpa] = useState<number>(4.5);
  const [nextSemesterUnits, setNextSemesterUnits] = useState<number>(20);
  const [courses, setCourses] = useState<CgpaCourseRow[]>([
    { id: "c-1", code: "", units: 3, grade: "A" },
  ]);

  const [loadingRecord, setLoadingRecord] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading) return;
    if (!firebaseUser) {
      setLoadingRecord(false);
      return;
    }

    let active = true;
    fetchCgpaRecord(firebaseUser.uid)
      .then((rec) => {
        if (!active) return;
        if (rec) {
          setScale(rec.scale);
          setPriorCgpa(rec.priorCgpa);
          setPriorUnits(rec.priorUnits);
          setTargetCgpa(rec.targetCgpa);
          setNextSemesterUnits(rec.nextSemesterUnits);
          setCourses(
            rec.courses.length > 0
              ? rec.courses
              : [{ id: "c-1", code: "", units: 3, grade: "A" }]
          );
        } else if (profile?.currentCourses && profile.currentCourses.length > 0) {
          setCourses(
            profile.currentCourses.map((c, i) => ({
              id: `c-${i + 1}`,
              code: c,
              units: 3,
              grade: "A",
            }))
          );
          if (profile.institutionType === "Polytechnic") {
            setScale("4.0");
            setTargetCgpa(3.5);
          }
        }
      })
      .finally(() => {
        if (active) setLoadingRecord(false);
      });

    return () => {
      active = false;
    };
  }, [authLoading, firebaseUser, profile?.currentCourses, profile?.institutionType]);

  const gradeOptions = Object.keys(SCALE_POINTS[scale]);
  const maxScale = scale === "5.0" ? 5.0 : 4.0;

  const stats = useMemo(() => {
    const pts = SCALE_POINTS[scale];
    const semUnits = courses.reduce((sum, c) => sum + Math.max(0, Number(c.units) || 0), 0);
    const semPoints = courses.reduce(
      (sum, c) => sum + Math.max(0, Number(c.units) || 0) * (pts[c.grade] ?? 0),
      0
    );
    const semesterGpa = semUnits > 0 ? semPoints / semUnits : 0;

    const totalUnits = Math.max(0, priorUnits) + semUnits;
    const totalPoints = Math.max(0, priorCgpa) * Math.max(0, priorUnits) + semPoints;
    const projectedCgpa = totalUnits > 0 ? totalPoints / totalUnits : 0;

    const futureUnits = Math.max(1, nextSemesterUnits);
    const requiredNextPoints = targetCgpa * (totalUnits + futureUnits) - totalPoints;
    const requiredNextGpa = requiredNextPoints / futureUnits;

    return {
      semUnits,
      semesterGpa,
      totalUnits,
      projectedCgpa,
      requiredNextGpa,
      achievable: requiredNextGpa <= maxScale,
    };
  }, [scale, courses, priorCgpa, priorUnits, targetCgpa, nextSemesterUnits, maxScale]);

  const standing = getStandingLabel(stats.projectedCgpa, scale);

  function addCourse() {
    setCourses((prev) => [
      ...prev,
      { id: `c-${Date.now()}`, code: "", units: 3, grade: "A" },
    ]);
  }

  function updateCourse(id: string, patch: Partial<CgpaCourseRow>) {
    setCourses((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  }

  function removeCourse(id: string) {
    setCourses((prev) => (prev.length > 1 ? prev.filter((c) => c.id !== id) : prev));
  }

  async function handleSave() {
    if (!firebaseUser) return;
    setSaving(true);
    setSavedMsg(null);
    try {
      await saveCgpaRecord(firebaseUser.uid, {
        scale,
        priorCgpa,
        priorUnits,
        targetCgpa,
        nextSemesterUnits,
        courses,
      });
      setSavedMsg("Saved to your Akeko+ academic record.");
    } catch (err) {
      setSavedMsg(err instanceof Error ? err.message : "Could not save CGPA record.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[28px] border border-[#DCE2EA] bg-[radial-gradient(ellipse_at_88%_12%,rgba(56,189,248,0.16),transparent_52%),radial-gradient(ellipse_at_12%_88%,rgba(99,91,255,0.10),transparent_52%),linear-gradient(135deg,#FFFFFF_0%,#F4F8FF_100%)] p-6 shadow-[0_22px_50px_-34px_rgba(17,24,39,0.2)] dark:border-slate-800 dark:bg-[radial-gradient(ellipse_at_88%_12%,rgba(56,163,241,0.14),transparent_52%),radial-gradient(ellipse_at_12%_88%,rgba(99,91,255,0.12),transparent_52%),linear-gradient(135deg,#111b29_0%,#0f1a2d_100%)]">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DCE2EA] bg-white/90 px-3.5 py-1 text-xs font-bold text-[#0966A6] dark:border-slate-700 dark:bg-slate-900/90 dark:text-[#58b4ff]">
            <Calculator className="h-3.5 w-3.5" /> Tertiary Power-Up
          </span>
          <h1 className="mt-2 font-heading text-2xl font-bold text-[#111827] sm:text-3xl dark:text-white">
            CGPA Calculator &amp; Target Forecaster
          </h1>
          <p className="mt-1 max-w-2xl text-xs text-[#586273] sm:text-sm dark:text-slate-300">
            Simulate your semester grades on the 5.0 University or 4.0 Polytechnic/Global scale
            and see the exact GPA needed next semester to hit your dream class of degree.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-full border border-[#DCE2EA] bg-white/90 p-1 dark:border-slate-700 dark:bg-slate-900">
            {(["5.0", "4.0"] as const).map((sc) => (
              <button
                key={sc}
                type="button"
                onClick={() => {
                  setScale(sc);
                  setTargetCgpa(sc === "5.0" ? 4.5 : 3.5);
                }}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors ${
                  scale === sc ? "bg-[#0966A6] text-white" : "text-[#586273] dark:text-slate-300"
                }`}
              >
                {sc} Scale
              </button>
            ))}
          </div>
          {firebaseUser && (
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Save Record
            </button>
          )}
        </div>
      </div>

      {savedMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4" />
          {savedMsg}
        </div>
      )}

      {/* 3 Live Metric Cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border bg-card p-5">
          <p className="text-xs font-semibold text-muted-foreground">Current Semester GPA</p>
          <p className="mt-2 font-heading text-3xl font-extrabold">
            {stats.semesterGpa.toFixed(2)}
            <span className="text-base text-muted-foreground"> / {scale}</span>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Across {stats.semUnits} credit unit{stats.semUnits === 1 ? "" : "s"}
          </p>
        </div>

        <div className="rounded-2xl border bg-card p-5">
          <p className="text-xs font-semibold text-muted-foreground">Projected Cumulative CGPA</p>
          <p className="mt-2 font-heading text-3xl font-extrabold">
            {stats.projectedCgpa.toFixed(2)}
            <span className="text-base text-muted-foreground"> / {scale}</span>
          </p>
          <p className={`mt-1 text-xs font-bold ${standing.color}`}>{standing.label}</p>
        </div>

        <div className="rounded-2xl border bg-card p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-muted-foreground">Required Next-Sem GPA</p>
            <Target className="h-4 w-4 text-brand" />
          </div>
          <p className="mt-2 font-heading text-3xl font-extrabold">
            {stats.requiredNextGpa <= 0
              ? "Achieved!"
              : stats.requiredNextGpa.toFixed(2)}
          </p>
          <p
            className={`mt-1 text-xs font-semibold ${
              stats.requiredNextGpa <= 0
                ? "text-emerald-600"
                : stats.achievable
                  ? "text-emerald-600"
                  : "text-rose-600"
            }`}
          >
            {stats.requiredNextGpa <= 0
              ? `You already meet your ${targetCgpa.toFixed(2)} target!`
              : stats.achievable
                ? `Achievable with ${nextSemesterUnits} units next semester`
                : `Exceeds ${scale} cap — spread target across 2+ semesters`}
          </p>
        </div>
      </div>

      {loadingRecord ? (
        <div className="h-48 animate-pulse rounded-2xl border bg-card" />
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Course Grade Simulator */}
          <div className="space-y-4 rounded-2xl border bg-card p-5 lg:col-span-2">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-heading text-sm font-extrabold">
                  Current Semester Courses
                </h2>
                <p className="text-xs text-muted-foreground">
                  Adjust target grades to see instant impact on your CGPA.
                </p>
              </div>
              <button
                type="button"
                onClick={addCourse}
                className="inline-flex items-center gap-1 rounded-xl bg-brand-light px-3 py-1.5 text-xs font-bold text-brand hover:opacity-90"
              >
                <Plus className="h-3.5 w-3.5" /> Add Course
              </button>
            </div>

            <div className="space-y-2.5">
              {courses.map((row, idx) => (
                <div
                  key={row.id}
                  className="grid grid-cols-12 items-center gap-2 rounded-xl border bg-background p-2.5"
                >
                  <input
                    value={row.code}
                    onChange={(e) => updateCourse(row.id, { code: e.target.value })}
                    placeholder={`Course ${idx + 1} (e.g. CSC 301)`}
                    className="col-span-12 rounded-lg border bg-card px-3 py-2 text-xs font-semibold focus:border-brand focus:outline-none sm:col-span-6"
                  />
                  <div className="col-span-4 sm:col-span-2">
                    <input
                      type="number"
                      min={1}
                      max={12}
                      value={row.units}
                      onChange={(e) => updateCourse(row.id, { units: Number(e.target.value) })}
                      title="Credit Units"
                      aria-label={`Course ${idx + 1} units`}
                      className="w-full rounded-lg border bg-card px-2 py-2 text-center text-xs font-bold focus:border-brand focus:outline-none"
                    />
                  </div>
                  <select
                    value={row.grade}
                    onChange={(e) => updateCourse(row.id, { grade: e.target.value })}
                    aria-label={`Course ${idx + 1} grade`}
                    className="col-span-6 rounded-lg border bg-card px-2 py-2 text-xs font-bold focus:border-brand focus:outline-none sm:col-span-3"
                  >
                    {gradeOptions.map((g) => (
                      <option key={g} value={g}>
                        {g} ({SCALE_POINTS[scale][g]})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => removeCourse(row.id)}
                    className="col-span-2 flex h-10 items-center justify-center rounded-lg text-muted-foreground hover:text-red-500 sm:col-span-1"
                    aria-label="Remove course"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Prior Record & Target Forecaster Controls */}
          <div className="space-y-4 rounded-2xl border bg-card p-5">
            <h2 className="flex items-center gap-1.5 font-heading text-sm font-extrabold">
              <TrendingUp className="h-4 w-4 text-brand" /> Cumulative Forecast Settings
            </h2>

            <div>
              <label className="text-xs font-semibold">Previous CGPA (Before This Semester)</label>
              <input
                type="number"
                step="0.01"
                min={0}
                max={maxScale}
                value={priorCgpa}
                onChange={(e) => setPriorCgpa(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-sm font-bold"
              />
            </div>

            <div>
              <label className="text-xs font-semibold">Previous Total Credit Units Completed</label>
              <input
                type="number"
                min={0}
                max={300}
                value={priorUnits}
                onChange={(e) => setPriorUnits(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-sm font-bold"
              />
            </div>

            <div className="border-t pt-4 space-y-3">
              <div>
                <label className="text-xs font-semibold">
                  Target Cumulative CGPA (Goal)
                </label>
                <input
                  type="number"
                  step="0.05"
                  min={0}
                  max={maxScale}
                  value={targetCgpa}
                  onChange={(e) => setTargetCgpa(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-sm font-bold"
                />
              </div>

              <div>
                <label className="text-xs font-semibold">
                  Planned Units Next Semester
                </label>
                <input
                  type="number"
                  min={1}
                  max={40}
                  value={nextSemesterUnits}
                  onChange={(e) => setNextSemesterUnits(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-sm font-bold"
                />
              </div>
            </div>

            <div className="rounded-xl bg-brand-light/70 p-3 text-xs text-foreground">
              <p className="flex items-center gap-1.5 font-bold text-brand">
                <Layers className="h-3.5 w-3.5" /> Scholarship Tip
              </p>
              <p className="mt-1 leading-relaxed text-muted-foreground">
                Most international MSc scholarships (Chevening, Commonwealth, Erasmus+) look for
                at least a <strong>2:1 ({scale === "5.0" ? "3.50+" : "3.00+"})</strong>. Track
                your active applications in the{" "}
                <Link href="/applications" className="font-bold text-brand underline">
                  Application Kanban
                </Link>
                .
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
