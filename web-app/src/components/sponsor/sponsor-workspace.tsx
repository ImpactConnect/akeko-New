"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Award,
  Check,
  Coins,
  Copy,
  Download,
  Flame,
  GraduationCap,
  KeyRound,
  Loader2,
  Megaphone,
  Plus,
  RefreshCw,
  Search,
  Send,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/components/providers/app-providers";
import { CurriculumManagementStudio } from "@/components/shared/curriculum-management-studio";
import { ExamManagementStudio } from "@/components/shared/exam-management-studio";
import {
  buildSponsorImpactCsv,
  callBroadcastSponsorMessage,
  fetchSponsorImpactDashboard,
  type SponsorImpactDashboardData,
} from "@/services/sponsor-web-service";

export type SponsorSection =
  | "overview"
  | "beneficiaries"
  | "codes"
  | "broadcast"
  | "curriculum"
  | "exams";

export function SponsorWorkspace({ section = "overview" }: { section?: SponsorSection }) {
  const { firebaseUser, profile, loading: authLoading } = useAuth();
  const [data, setData] = useState<SponsorImpactDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const [showBroadcastModal, setShowBroadcastModal] = useState(false);
  const [msgTitle, setMsgTitle] = useState("");
  const [msgBody, setMsgBody] = useState("");
  const [sending, setSending] = useState(false);
  const [broadcastFeedback, setBroadcastFeedback] = useState<string | null>(null);
  const [recentBroadcasts, setRecentBroadcasts] = useState<
    Array<{ title: string; body: string; sentCount: number; sentAt: string }>
  >([]);

  const isSponsor = profile?.role === "sponsor";

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchSponsorImpactDashboard();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load Sponsor workspace.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && firebaseUser && isSponsor) {
      void loadDashboard();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, firebaseUser, isSponsor, loadDashboard]);

  const filteredBeneficiaries = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    if (!q) return data.beneficiaries;
    return data.beneficiaries.filter(
      (b) =>
        b.fullName.toLowerCase().includes(q) ||
        b.email.toLowerCase().includes(q) ||
        b.currentClass.toLowerCase().includes(q) ||
        b.codesRedeemed.some((c) => c.toLowerCase().includes(q))
    );
  }, [data, search]);

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 1800);
    } catch {}
  };

  const handleExportCsv = () => {
    if (!data) return;
    const csv = buildSponsorImpactCsv(
      profile?.fullName || profile?.displayName || "Akeko+ Sponsor",
      filteredBeneficiaries
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "akeko-sponsor-impact-report.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgTitle.trim() || !msgBody.trim()) return;
    setSending(true);
    setBroadcastFeedback(null);
    try {
      const titleClean = msgTitle.trim();
      const bodyClean = msgBody.trim();
      const res = await callBroadcastSponsorMessage({
        title: titleClean,
        body: bodyClean,
      });
      setRecentBroadcasts((prev) => [
        {
          title: titleClean,
          body: bodyClean,
          sentCount: res.sentCount,
          sentAt: new Date().toLocaleTimeString("en-NG", { hour: "2-digit", minute: "2-digit" }),
        },
        ...prev,
      ]);
      setMsgTitle("");
      setMsgBody("");
      setShowBroadcastModal(false);
      setBroadcastFeedback(`Sent to ${res.sentCount} beneficiary scholar(s).`);
    } catch (err) {
      setBroadcastFeedback(err instanceof Error ? err.message : "Could not send broadcast.");
    } finally {
      setSending(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-brand" />
      </div>
    );
  }

  if (!firebaseUser || !isSponsor) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border bg-card p-8 text-center space-y-4">
        <Award className="mx-auto h-10 w-10 text-brand" />
        <h1 className="font-heading text-xl font-extrabold">Sponsor Account Required</h1>
        <Link
          href="/dashboard"
          className="inline-flex items-center justify-center rounded-xl bg-brand px-5 py-2.5 text-xs font-bold text-white"
        >
          Back to Dashboard
        </Link>
      </div>
    );
  }

  const s = data?.summary;
  const headingMap: Record<SponsorSection, string> = {
    overview: `${profile?.organizationName || profile?.fullName || "Sponsor"} Impact Dashboard`,
    beneficiaries: "Beneficiary Scholars",
    codes: "Sponsor Voucher Codes",
    curriculum: "Curriculum Management",
    exams: "Exams & Assessments",
    broadcast: "Broadcasts & Announcements",
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          {section === "overview" && (
            <span className="mb-1.5 inline-flex items-center gap-1.5 rounded-full bg-brand/15 px-3 py-0.5 text-xs font-bold text-brand">
              <Award className="h-3.5 w-3.5" /> Sponsor Impact Workspace
            </span>
          )}
          <h1 className="font-heading text-2xl font-extrabold tracking-tight">
            {headingMap[section]}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(section === "overview" || section === "beneficiaries" || section === "codes") && (
            <button
              type="button"
              onClick={() => void loadDashboard()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-bold hover:bg-muted"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
          )}
          {(section === "overview" || section === "beneficiaries") && (
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!data || data.beneficiaries.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-bold hover:bg-muted disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" /> Export Impact CSV
            </button>
          )}
          {section === "broadcast" && (
            <button
              type="button"
              onClick={() => {
                setBroadcastFeedback(null);
                setShowBroadcastModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
            >
              <Plus className="h-4 w-4" /> New Broadcast
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs font-semibold text-rose-500">
          {error}
        </div>
      )}

      {/* KPI Strip shown cleanly on Overview & Reports */}
      {section === "overview" && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-2xl border bg-card p-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                <Users className="h-3.5 w-3.5 text-brand" /> Beneficiaries
              </div>
              <p className="mt-1 font-heading text-2xl font-extrabold">
                {s?.totalBeneficiaries ?? 0}
              </p>
            </div>
            <div className="rounded-2xl border bg-card p-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                <Flame className="h-3.5 w-3.5 text-brand" /> Active (7d)
              </div>
              <p className="mt-1 font-heading text-2xl font-extrabold">
                {s?.activeLast7Days ?? 0}
              </p>
            </div>
            <div className="rounded-2xl border bg-card p-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                <GraduationCap className="h-3.5 w-3.5 text-emerald-500" /> Cohort CBT Avg
              </div>
              <p className="mt-1 font-heading text-2xl font-extrabold">
                {s?.cohortAvgPercent !== null && s?.cohortAvgPercent !== undefined
                  ? `${s.cohortAvgPercent}%`
                  : "—"}
              </p>
            </div>
            <div className="rounded-2xl border bg-card p-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                <KeyRound className="h-3.5 w-3.5 text-violet-500" /> Active Codes
              </div>
              <p className="mt-1 font-heading text-2xl font-extrabold">
                {s?.activeCodes ?? 0}
              </p>
            </div>
            <div className="rounded-2xl border bg-card p-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                <Coins className="h-3.5 w-3.5 text-sky-500" /> Credits Granted
              </div>
              <p className="mt-1 font-heading text-2xl font-extrabold">
                {s?.totalCreditsDistributed ?? 0}
              </p>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Code Utilization Snapshot */}
            <div className="rounded-2xl border bg-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold">Sponsor Code Utilization</h2>
                <Link href="/sponsor/codes" className="text-xs font-bold text-brand hover:underline">
                  View all codes →
                </Link>
              </div>
              {(data?.codes || []).length === 0 ? (
                <p className="rounded-xl border border-dashed p-6 text-center text-xs text-muted-foreground">
                  No sponsor codes linked yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {(data?.codes || []).slice(0, 5).map((c) => {
                    const pct = c.maxUses > 0 ? Math.min(100, Math.round((c.usedCount / c.maxUses) * 100)) : 0;
                    return (
                      <div key={c.code} className="space-y-1 text-xs">
                        <div className="flex justify-between font-bold">
                          <span className="font-mono text-brand">{c.code}</span>
                          <span>
                            {c.usedCount}/{c.maxUses} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-muted">
                          <div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Recent Active Beneficiaries Report */}
            <div className="rounded-2xl border bg-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold">Recent Beneficiary Activity</h2>
                <Link
                  href="/sponsor/beneficiaries"
                  className="text-xs font-bold text-brand hover:underline"
                >
                  Full roster →
                </Link>
              </div>
              {(data?.beneficiaries || []).length === 0 ? (
                <p className="rounded-xl border border-dashed p-6 text-center text-xs text-muted-foreground">
                  Beneficiaries will appear here once they redeem your sponsor code.
                </p>
              ) : (
                <div className="space-y-2">
                  {(data?.beneficiaries || []).slice(0, 5).map((b) => (
                    <div
                      key={b.uid}
                      className="flex items-center justify-between rounded-xl border bg-background px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-bold">{b.fullName}</p>
                        <p className="text-xs text-muted-foreground">
                          {b.currentClass || b.educationLevel} · {b.completedExams} mocks
                        </p>
                      </div>
                      <span className="font-bold text-brand">
                        {b.avgExamPercent !== null ? `${b.avgExamPercent}%` : "—"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Beneficiaries Roster Page */}
      {section === "beneficiaries" && (
        <div className="rounded-2xl border bg-card p-5 space-y-4">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search beneficiary name, email, class, or code..."
              className="w-full rounded-xl border bg-background py-2 pl-9 pr-3 text-xs focus:outline-none focus:border-brand"
            />
          </div>

          {filteredBeneficiaries.length === 0 ? (
            <div className="rounded-xl border border-dashed p-10 text-center text-xs text-muted-foreground">
              No beneficiaries have redeemed your sponsor codes yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b text-muted-foreground">
                    <th className="py-2.5 pr-4 font-bold">Scholar</th>
                    <th className="py-2.5 pr-4 font-bold">Class / Stage</th>
                    <th className="py-2.5 pr-4 font-bold">Code(s)</th>
                    <th className="py-2.5 pr-4 font-bold">CBT Mocks</th>
                    <th className="py-2.5 pr-4 font-bold">Avg Score</th>
                    <th className="py-2.5 pr-4 font-bold">Credits Left</th>
                    <th className="py-2.5 font-bold">Last Active</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredBeneficiaries.map((b) => (
                    <tr key={b.uid} className="hover:bg-muted/30">
                      <td className="py-3 pr-4">
                        <p className="font-bold">{b.fullName}</p>
                        <p className="text-xs text-muted-foreground">{b.email}</p>
                      </td>
                      <td className="py-3 pr-4">{b.currentClass || b.educationLevel}</td>
                      <td className="py-3 pr-4">
                        <div className="flex flex-wrap gap-1">
                          {b.codesRedeemed.map((c) => (
                            <span
                              key={c}
                              className="rounded-md bg-brand/15 px-2 py-0.5 font-mono text-xs font-bold text-brand"
                            >
                              {c}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 pr-4 font-semibold">{b.completedExams}</td>
                      <td className="py-3 pr-4 font-bold">
                        {b.avgExamPercent !== null ? `${b.avgExamPercent}%` : "—"}
                      </td>
                      <td className="py-3 pr-4">{b.aiCredits}</td>
                      <td className="py-3 text-muted-foreground">
                        {b.lastActiveMs
                          ? new Intl.DateTimeFormat("en-NG", {
                              month: "short",
                              day: "numeric",
                            }).format(new Date(b.lastActiveMs))
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Sponsor Codes Page */}
      {section === "codes" && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(data?.codes || []).length === 0 ? (
            <div className="col-span-full rounded-2xl border border-dashed bg-card p-10 text-center text-xs text-muted-foreground">
              No sponsor codes are linked to your account yet. Contact Akeko+ Admin to assign your foundation&apos;s code batch.
            </div>
          ) : (
            (data?.codes || []).map((c) => {
              const pct = c.maxUses > 0 ? Math.min(100, Math.round((c.usedCount / c.maxUses) * 100)) : 0;
              return (
                <div key={c.code} className="rounded-2xl border bg-card p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-lg bg-brand/15 px-2.5 py-1 font-mono text-sm font-extrabold text-brand">
                      {c.code}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyCode(c.code)}
                      className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold hover:border-brand"
                    >
                      {copiedCode === c.code ? (
                        <Check className="h-3 w-3 text-emerald-500" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      {copiedCode === c.code ? "Copied" : "Copy"}
                    </button>
                  </div>
                  <p className="text-xs font-bold">{c.sponsorName}</p>
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>Utilization</span>
                      <span className="font-bold text-foreground">
                        {c.usedCount} / {c.maxUses} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>{c.creditsPerUse} credits / scholar</span>
                    <span className={c.active ? "font-bold text-emerald-500" : "font-bold text-rose-500"}>
                      {c.active ? "Active" : "Inactive"}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Curriculum Page (Modal-Driven) */}
      {section === "curriculum" && (
        <CurriculumManagementStudio
          mode="sponsor"
          actorUid={firebaseUser.uid}
          actorName={profile?.organizationName || profile?.fullName || "Sponsor"}
          students={(data?.beneficiaries || []).map((b) => ({
            uid: b.uid,
            fullName: b.fullName,
            level: b.currentClass || b.educationLevel,
            subtitle: b.email,
          }))}
          onRefreshParent={() => void loadDashboard()}
        />
      )}

      {/* Exams Page (Modal-Driven + Student Performance) */}
      {section === "exams" && (
        <ExamManagementStudio
          mode="sponsor"
          actorUid={firebaseUser.uid}
          students={(data?.beneficiaries || []).map((b) => ({
            uid: b.uid,
            fullName: b.fullName,
            level: b.currentClass || b.educationLevel,
            subtitle: b.email,
          }))}
          onRefreshParent={() => void loadDashboard()}
        />
      )}

      {/* Broadcast Page (Zero Inline Forms — Modal Driven) */}
      {section === "broadcast" && (
        <div className="space-y-4">
          {broadcastFeedback && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              {broadcastFeedback}
            </div>
          )}

          {recentBroadcasts.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card px-6 py-16 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <Megaphone className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-base font-bold text-foreground">
                Reach {data?.beneficiaries.length ?? 0} Sponsored Scholars
              </h2>
              <p className="mt-1 max-w-md text-xs text-muted-foreground">
                Send exam reminders, scholarship updates, and study check-ins straight to your cohort&apos;s notifications.
              </p>
              <button
                type="button"
                onClick={() => setShowBroadcastModal(true)}
                className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
              >
                <Plus className="h-4 w-4" />
                Create Broadcast
              </button>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {recentBroadcasts.map((item, idx) => (
                <div key={idx} className="rounded-2xl border border-border bg-card p-5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-foreground">{item.title}</h3>
                    <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-300">
                      {item.sentCount} recipients · {item.sentAt}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">{item.body}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* New Broadcast Popup Modal */}
      {showBroadcastModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-foreground">
                New Broadcast ({data?.beneficiaries.length ?? 0} Scholars)
              </h2>
              <button
                type="button"
                onClick={() => setShowBroadcastModal(false)}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleBroadcast} className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-foreground">Announcement Title *</label>
                <input
                  required
                  value={msgTitle}
                  onChange={(e) => setMsgTitle(e.target.value)}
                  placeholder="e.g. Monthly Scholarship Mock Reminder"
                  className="mt-1 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-foreground">Message *</label>
                <textarea
                  required
                  rows={4}
                  value={msgBody}
                  onChange={(e) => setMsgBody(e.target.value)}
                  placeholder="Write your update, exam reminder, or encouragement..."
                  className="mt-1 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowBroadcastModal(false)}
                  className="rounded-xl border border-border px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sending || (data?.beneficiaries.length ?? 0) === 0}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-40"
                >
                  {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  Send Announcement
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
