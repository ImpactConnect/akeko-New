"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Bot,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  Loader2,
  Printer,
  Share2,
  Shield,
  Target,
  X,
  Zap,
} from "lucide-react";
import {
  ACADEMIC_STREAMS,
  SECONDARY_CLASSES,
  TERTIARY_LEVELS,
} from "@/config/experience-tracks";
import {
  assignStudyGoalToChild,
  fetchChildActivitySummary,
  updateChildGuardrails,
  updateManagedChildProfileCall,
  type ChildActivitySummary,
  type ChildProgressSnapshot,
  type HydratedChildProfile,
} from "@/services/parent-web-service";
import {
  fetchStudentStrengthsAndWeaknesses,
  type StudentStrengthWeaknessProfile,
} from "@/services/exam-web-service";
import { AdaptiveRootCauseSummary } from "@/components/shared/adaptive-root-cause-summary";

interface ParentChildOversightHubProps {
  parentUid: string;
  parentName: string;
  child: HydratedChildProfile;
  snapshot: ChildProgressSnapshot | null;
  onRefresh: () => void;
}

export function ParentChildOversightHub({
  parentUid,
  parentName,
  child,
  snapshot,
  onRefresh,
}: ParentChildOversightHubProps) {
  const [activity, setActivity] = useState<ChildActivitySummary | null>(null);
  const [childSW, setChildSW] = useState<StudentStrengthWeaknessProfile | null>(null);
  const [loading, setLoading] = useState(true);

  // Enforced Guardrails state
  const [restrictDm, setRestrictDm] = useState(child.permissions.restrictCommunityDm);
  const [weeklyAllowance, setWeeklyAllowance] = useState(child.weeklyCreditAllowance);
  const [quietStart, setQuietStart] = useState("");
  const [quietEnd, setQuietEnd] = useState("");
  const [examFocusMode, setExamFocusMode] = useState(false);
  const [accountPaused, setAccountPaused] = useState(false);
  const [savingGuardrails, setSavingGuardrails] = useState(false);
  const [guardrailMsg, setGuardrailMsg] = useState<string | null>(null);

  // Edit Managed Child Modal
  const [editOpen, setEditOpen] = useState(false);
  const [editClass, setEditClass] = useState(child.currentClass || "SS2");
  const [editStream, setEditStream] = useState(child.academicStream || "Science");
  const [editGoalMins, setEditGoalMins] = useState(child.dailyStudyGoalMins || 60);
  const [editSubjectsText, setEditSubjectsText] = useState(child.currentSubjects.join(", "));
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);

  // Quick Weakness Drill & WhatsApp Share
  const [drillingSubject, setDrillingSubject] = useState<string | null>(null);
  const [drillNotice, setDrillNotice] = useState<string | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    try {
      const [res, sw] = await Promise.all([
        fetchChildActivitySummary(child.childUid),
        fetchStudentStrengthsAndWeaknesses(child.childUid).catch(() => null),
      ]);
      setActivity(res);
      setChildSW(sw);
      if (res.guardrails) {
        setRestrictDm(Boolean(res.guardrails.restrictCommunityDm));
        setWeeklyAllowance(Number(res.guardrails.weeklyCreditAllowance ?? child.weeklyCreditAllowance));
        setQuietStart(res.guardrails.quietHoursStart || "");
        setQuietEnd(res.guardrails.quietHoursEnd || "");
        setExamFocusMode(Boolean(res.guardrails.examFocusMode));
        setAccountPaused(Boolean(res.guardrails.accountPaused));
      }
    } catch {
      setActivity(null);
    } finally {
      setLoading(false);
    }
  }, [child.childUid, child.weeklyCreditAllowance]);

  useEffect(() => {
    setRestrictDm(child.permissions.restrictCommunityDm);
    setWeeklyAllowance(child.weeklyCreditAllowance);
    setEditClass(child.currentClass || "SS2");
    setEditStream(child.academicStream || "Science");
    setEditGoalMins(child.dailyStudyGoalMins || 60);
    setEditSubjectsText(child.currentSubjects.join(", "));
    setGuardrailMsg(null);
    setDrillNotice(null);
    void loadSummary();
  }, [child, loadSummary]);

  const weakSubjects = (snapshot?.subjectPerformance || []).filter((s) => s.avgPercent < 65);

  const buildShareText = () => {
    const avg =
      snapshot?.avgExamScorePercent !== null && snapshot?.avgExamScorePercent !== undefined
        ? `${snapshot.avgExamScorePercent}%`
        : "No scored mocks yet";
    const streak = snapshot?.currentStreak ?? 0;
    const completed = snapshot?.completedExamsCount ?? 0;
    const weakList = weakSubjects.map((w) => `${w.subject} (${w.avgPercent}%)`).join(", ");
    return [
      `Akeko+ Family Progress Snapshot — ${child.childName}`,
      `Class: ${child.currentClass || child.educationLevel || "Student"}`,
      `CBT Avg Score: ${avg} (${completed} mocks completed)`,
      `Study Streak: ${streak} day(s)`,
      weakList ? `Focus Areas: ${weakList}` : "All tested subjects on track.",
    ].join("\n");
  };

  const handleAssignWeaknessDrill = async (subject: string) => {
    setDrillingSubject(subject);
    setDrillNotice(null);
    try {
      const due = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      await assignStudyGoalToChild({
        parentUid,
        parentName,
        childUid: child.childUid,
        title: `${subject} Weakness Remediation Drill (10 Qs)`,
        examType: "Targeted Drill",
        subject,
        deadlineDate: due,
      });
      setDrillNotice(`Assigned ${subject} drill and notified ${child.childName}.`);
      onRefresh();
    } catch (err) {
      setDrillNotice(err instanceof Error ? err.message : "Could not assign drill.");
    } finally {
      setDrillingSubject(null);
    }
  };

  const handleSaveEnforcedGuardrails = async () => {
    setSavingGuardrails(true);
    setGuardrailMsg(null);
    try {
      await updateChildGuardrails(child.id, {
        childUid: child.childUid,
        weeklyCreditAllowance: Math.max(0, Number(weeklyAllowance) || 0),
        permissions: {
          ...child.permissions,
          restrictCommunityDm: restrictDm,
        },
        quietHoursStart: quietStart,
        quietHoursEnd: quietEnd,
        examFocusMode,
        accountPaused,
      });
      setGuardrailMsg("Enforced guardrails updated live.");
      onRefresh();
    } catch (err) {
      setGuardrailMsg(err instanceof Error ? err.message : "Failed to save guardrails.");
    } finally {
      setSavingGuardrails(false);
    }
  };

  const handleSaveManagedProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileMsg(null);
    try {
      const subjects = editSubjectsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      await updateManagedChildProfileCall({
        childUid: child.childUid,
        educationLevel: child.educationLevel,
        currentClass: editClass,
        academicStream: editStream,
        currentSubjects: subjects,
        dailyStudyGoalMins: Number(editGoalMins) || 60,
      });
      setProfileMsg("Child profile updated.");
      setEditOpen(false);
      onRefresh();
    } catch (err) {
      setProfileMsg(err instanceof Error ? err.message : "Update failed.");
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Quick Parent Actions Bar: WhatsApp Share, Print, Edit Managed Child */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border bg-card p-4">
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`https://wa.me/?text=${encodeURIComponent(buildShareText())}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
          >
            <Share2 className="h-3.5 w-3.5" /> Share via WhatsApp
          </a>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(buildShareText());
                setCopiedSummary(true);
                setTimeout(() => setCopiedSummary(false), 1800);
              } catch {}
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3.5 py-2 text-xs font-bold hover:border-brand"
          >
            {copiedSummary ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedSummary ? "Copied Summary" : "Copy Report"}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3.5 py-2 text-xs font-bold hover:border-brand"
          >
            <Printer className="h-3.5 w-3.5" /> Print PDF
          </button>
        </div>

        {child.linkType === "managed" && (
          <button
            type="button"
            onClick={() => setEditOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-brand/40 bg-brand/10 px-3.5 py-2 text-xs font-bold text-brand hover:bg-brand/20"
          >
            <Edit3 className="h-3.5 w-3.5" /> Edit Class &amp; Subjects
          </button>
        )}
      </div>

      {/* Adaptive Root-Cause & Retention Telemetry */}
      {childSW && (
        <AdaptiveRootCauseSummary
          studentName={child.childName}
          weaknesses={childSW.weaknesses}
          strengths={childSW.strengths}
        />
      )}

      {/* 1-Click Weakness Remediation */}
      {weakSubjects.length > 0 && (
        <div className="rounded-2xl border border-brand/30 bg-card p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold">
              <Zap className="h-4 w-4 text-brand" />
              <span>Priority Weakness Remediation</span>
            </div>
            {drillNotice && (
              <span className="text-xs font-semibold text-emerald-500">{drillNotice}</span>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {weakSubjects.slice(0, 5).map((w) => (
              <button
                key={w.subject}
                type="button"
                disabled={drillingSubject === w.subject}
                onClick={() => void handleAssignWeaknessDrill(w.subject)}
                className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3 py-1.5 text-xs font-bold hover:border-brand disabled:opacity-50"
              >
                {drillingSubject === w.subject ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Target className="h-3 w-3 text-brand" />
                )}
                Assign {w.subject} Drill ({w.avgPercent}%)
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Grid: AI Tutor Activity + Mistake Vault | Parent-School Bridge | Enforced Guardrails */}
      <div className="grid gap-4 lg:grid-cols-3">
        {/* AI Tutor Topic Log & Mistake Vault */}
        <div className="rounded-2xl border bg-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-extrabold">
              <Bot className="h-4 w-4 text-brand" />
              <span>AI Tutor &amp; Mistake Vault</span>
            </div>
            {activity && (
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-bold text-emerald-500">
                {activity.mistakeStats.conquered} conquered · {activity.mistakeStats.unresolved} open
              </span>
            )}
          </div>
          {loading ? (
            <div className="flex justify-center py-6">
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
            </div>
          ) : activity && activity.tutorTopics.length > 0 ? (
            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {activity.tutorTopics.slice(0, 6).map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-2 rounded-xl border bg-background px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold">{t.topic}</p>
                    <p className="text-xs text-muted-foreground">{t.subject}</p>
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {t.updatedAtMs
                      ? new Intl.DateTimeFormat("en-NG", { month: "short", day: "numeric" }).format(
                          new Date(t.updatedAtMs)
                        )
                      : "Recent"}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="rounded-xl border border-dashed p-4 text-center text-xs text-muted-foreground">
              No AI Tutor topics logged yet.
            </p>
          )}
        </div>

        {/* Parent-School Bridge */}
        <div className="rounded-2xl border bg-card p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-extrabold">
            <Building2 className="h-4 w-4 text-sky-500" />
            <span>Parent–School Bridge</span>
          </div>
          {loading ? (
            <div className="flex justify-center py-6">
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
            </div>
          ) : activity?.schoolBridge ? (
            <div className="space-y-2.5 text-xs">
              <div className="rounded-xl border bg-background p-3">
                <p className="font-bold">{activity.schoolBridge.institutionName}</p>
                <p className="text-xs text-muted-foreground">
                  Class: {activity.schoolBridge.className || "Enrolled"} · Status:{" "}
                  {activity.schoolBridge.status}
                </p>
              </div>
              {activity.schoolBridge.upcomingAssignments.length > 0 ? (
                <div className="space-y-1.5">
                  {activity.schoolBridge.upcomingAssignments.map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between rounded-lg border bg-background px-2.5 py-1.5"
                    >
                      <span className="truncate font-semibold">{a.title}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {a.subject || a.examType}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  No active school assignments at the moment.
                </p>
              )}
            </div>
          ) : (
            <p className="rounded-xl border border-dashed p-4 text-center text-xs text-muted-foreground">
              Not linked to an Akeko+ School yet.
            </p>
          )}
        </div>

        {/* Enforced Safety & Screen-Time Guardrails */}
        <div className="rounded-2xl border bg-card p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-extrabold">
              <Shield className="h-4 w-4 text-emerald-500" />
              <span>Enforced Safety Guardrails</span>
            </div>
            {guardrailMsg && (
              <span className="text-xs font-bold text-emerald-500">{guardrailMsg}</span>
            )}
          </div>

          <label className="flex cursor-pointer items-center justify-between rounded-xl border bg-background px-3 py-2">
            <span className="font-semibold">Block Direct Messages (DMs)</span>
            <input
              type="checkbox"
              checked={restrictDm}
              onChange={(e) => setRestrictDm(e.target.checked)}
              className="accent-brand"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between rounded-xl border bg-background px-3 py-2">
            <span className="font-semibold">Exam Focus Mode</span>
            <input
              type="checkbox"
              checked={examFocusMode}
              onChange={(e) => setExamFocusMode(e.target.checked)}
              className="accent-brand"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between rounded-xl border bg-background px-3 py-2">
            <span className="font-semibold">Pause Account Access</span>
            <input
              type="checkbox"
              checked={accountPaused}
              onChange={(e) => setAccountPaused(e.target.checked)}
              className="accent-rose-500"
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="flex items-center gap-1 text-xs font-bold text-muted-foreground">
                <Clock className="h-3 w-3" /> Quiet Start
              </label>
              <input
                type="time"
                value={quietStart}
                onChange={(e) => setQuietStart(e.target.value)}
                className="mt-1 w-full rounded-lg border bg-background px-2 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="flex items-center gap-1 text-xs font-bold text-muted-foreground">
                <Clock className="h-3 w-3" /> Quiet End
              </label>
              <input
                type="time"
                value={quietEnd}
                onChange={(e) => setQuietEnd(e.target.value)}
                className="mt-1 w-full rounded-lg border bg-background px-2 py-1.5 text-xs"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={savingGuardrails}
            onClick={() => void handleSaveEnforcedGuardrails()}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand py-2 font-bold text-white disabled:opacity-50"
          >
            {savingGuardrails ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5" />
            )}
            Save &amp; Enforce Guardrails
          </button>
        </div>
      </div>

      {/* Edit Managed Child Profile Modal */}
      {editOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl border bg-card p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Edit {child.childName}&apos;s Profile</h3>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {profileMsg && (
              <p className="rounded-xl border border-brand/30 bg-brand/10 px-3 py-2 text-xs text-brand">
                {profileMsg}
              </p>
            )}
            <form onSubmit={handleSaveManagedProfile} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-bold">Class / Level</label>
                  <select
                    value={editClass}
                    onChange={(e) => setEditClass(e.target.value)}
                    className="mt-1 w-full rounded-xl border bg-background px-2.5 py-2"
                  >
                    {(child.educationLevel === "Undergraduate"
                      ? TERTIARY_LEVELS
                      : SECONDARY_CLASSES
                    ).map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold">Stream</label>
                  <select
                    value={editStream}
                    onChange={(e) => setEditStream(e.target.value)}
                    className="mt-1 w-full rounded-xl border bg-background px-2.5 py-2"
                  >
                    {ACADEMIC_STREAMS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="font-bold">Daily Study Goal (minutes)</label>
                <input
                  type="number"
                  min={15}
                  max={360}
                  value={editGoalMins}
                  onChange={(e) => setEditGoalMins(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border bg-background px-3 py-2"
                />
              </div>
              <div>
                <label className="font-bold">Registered Subjects (comma-separated)</label>
                <textarea
                  rows={2}
                  value={editSubjectsText}
                  onChange={(e) => setEditSubjectsText(e.target.value)}
                  className="mt-1 w-full rounded-xl border bg-background px-3 py-2"
                />
              </div>
              <button
                type="submit"
                disabled={savingProfile}
                className="w-full rounded-xl bg-brand py-2.5 font-bold text-white disabled:opacity-50"
              >
                {savingProfile ? "Saving..." : "Save Profile Changes"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
