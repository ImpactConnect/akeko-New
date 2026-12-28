"use client";

import Link from "next/link";
import {
  ArrowRight,
  Award,
  Building2,
  Calendar,
  GraduationCap,
  HeartHandshake,
  MessageSquare,
  ShieldCheck,
  Layers,
  Users,
} from "lucide-react";
import type { AkekoUser } from "@/types/models";
import type { RoleCommandSnapshot } from "@/services/dashboard-web-service";

interface RoleCommandDashboardProps {
  profile: AkekoUser;
  data: RoleCommandSnapshot;
}

export function RoleCommandDashboard({ profile, data }: RoleCommandDashboardProps) {
  const role = data.role;
  const firstName =
    (profile.fullName || profile.displayName || "Partner").split(" ")[0];

  const portalMeta: Record<
    string,
    {
      badge: string;
      headline: string;
      subtitle: string;
      primaryHref: string;
      primaryLabel: string;
      secondaryHref: string;
      secondaryLabel: string;
    }
  > = {
    parent: {
      badge: "Parent / Guardian Command Center",
      headline: `Welcome back, ${firstName}`,
      subtitle:
        "Monitor your children's study consistency, CBT readiness, weekly family digests, and private family study groups from one view.",
      primaryHref: "/parent",
      primaryLabel: "Open Full Parent Portal",
      secondaryHref: "/community",
      secondaryLabel: "Family Study Groups",
    },
    institution: {
      badge: "School & Institution Command Center",
      headline: `Welcome back, ${firstName}`,
      subtitle:
        "Track enrolled students, active classes, assigned timed CBT exams, and classroom reading groups in real time.",
      primaryHref: "/institution",
      primaryLabel: "Open School Portal",
      secondaryHref: "/exam-prep",
      secondaryLabel: "Schedule Class Exam",
    },
    mentor: {
      badge: "Verified Mentor Command Center",
      headline: `Welcome back, ${firstName}`,
      subtitle:
        "Manage upcoming 1-on-1 mentorship sessions, guide your study groups, and answer student doubts.",
      primaryHref: "/mentorship",
      primaryLabel: "Manage Mentorship Sessions",
      secondaryHref: "/community",
      secondaryLabel: "Open Study Groups",
    },
    sponsor: {
      badge: "Sponsor Impact Command Center",
      headline: `Welcome back, ${firstName}`,
      subtitle:
        "Track beneficiary onboarding, active sponsor codes, and exclusive sponsor-led study & reading groups.",
      primaryHref: "/sponsor",
      primaryLabel: "Open Sponsor Impact Portal",
      secondaryHref: "/community",
      secondaryLabel: "Manage Sponsor Study Groups",
    },
  };

  const meta = portalMeta[role] || portalMeta.mentor;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Executive Role Hero */}
      <div className="flex flex-col justify-between gap-4 rounded-[28px] border border-[#DCE2EA] bg-[radial-gradient(ellipse_at_88%_12%,rgba(56,189,248,0.18),transparent_52%),radial-gradient(ellipse_at_12%_88%,rgba(99,91,255,0.11),transparent_52%),linear-gradient(135deg,#FFFFFF_0%,#F4F8FF_60%,#F7F9FF_100%)] p-6 shadow-[0_24px_56px_-34px_rgba(17,24,39,0.22)] sm:flex-row sm:items-center sm:p-8 dark:border-slate-800 dark:bg-[radial-gradient(ellipse_at_88%_12%,rgba(56,163,241,0.15),transparent_52%),radial-gradient(ellipse_at_12%_88%,rgba(99,91,255,0.14),transparent_52%),linear-gradient(135deg,#111b29_0%,#0f1a2d_60%,#121a2f_100%)]">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DCE2EA] bg-white/90 px-3.5 py-1 text-xs font-bold text-[#0966A6] dark:border-slate-700 dark:bg-slate-900/90 dark:text-[#58b4ff]">
            <Layers className="h-3.5 w-3.5" /> {meta.badge}
          </span>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-[#111827] sm:text-3xl dark:text-white">
            {meta.headline}
          </h1>
          <p className="max-w-2xl text-sm text-[#586273] dark:text-slate-300">{meta.subtitle}</p>
        </div>

        <div className="flex shrink-0 flex-wrap gap-2.5">
          <Link
            href={meta.primaryHref}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#0966A6] px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#075286]"
          >
            {meta.primaryLabel} <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href={meta.secondaryHref}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#DCE2EA] bg-white/95 px-5 py-2.5 text-sm font-semibold text-[#111827] transition-colors hover:border-[#0966A6] hover:text-[#0966A6] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            {meta.secondaryLabel}
          </Link>
        </div>
      </div>

      {/* PARENT VIEW */}
      {role === "parent" && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border bg-card p-5">
              <p className="text-xs font-semibold text-muted-foreground">Linked Children</p>
              <p className="mt-1 font-heading text-2xl font-extrabold">
                {data.linkedChildren.length}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Active family learner accounts
              </p>
            </div>
            <div className="rounded-2xl border bg-card p-5">
              <p className="text-xs font-semibold text-muted-foreground">Latest Family Digest</p>
              <p className="mt-1 font-heading text-2xl font-extrabold">
                {data.latestParentDigest ? data.latestParentDigest.weekId : "Ready to Run"}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Weekly CBT &amp; study summary
              </p>
            </div>
            <div className="rounded-2xl border bg-card p-5">
              <p className="text-xs font-semibold text-muted-foreground">Study Groups</p>
              <p className="mt-1 font-heading text-2xl font-extrabold">
                {data.ownedGroups.length}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Family &amp; community study hubs
              </p>
            </div>
          </div>

          <div className="rounded-2xl border bg-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-heading text-base font-bold">
                <Users className="h-4 w-4 text-brand" /> Linked Children Snapshot
              </h2>
              <Link href="/parent" className="text-xs font-bold text-brand hover:underline">
                Manage Family Portal →
              </Link>
            </div>
            {data.linkedChildren.length === 0 ? (
              <div className="rounded-xl border border-dashed bg-background p-6 text-center text-xs text-muted-foreground">
                No linked children yet. Open the{" "}
                <Link href="/parent" className="font-bold text-brand underline">
                  Parent Portal
                </Link>{" "}
                to link an existing learner or create a managed student account.
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data.linkedChildren.map((child) => (
                  <Link
                    key={child.id}
                    href="/parent"
                    className="rounded-xl border bg-background p-4 transition hover:border-brand/50"
                  >
                    <p className="font-heading text-sm font-bold">{child.childName}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {child.currentClass || child.educationLevel || "Student"}
                    </p>
                    <div className="mt-3 flex items-center justify-between text-xs">
                      <span className="rounded-full bg-brand/10 px-2.5 py-0.5 font-bold text-brand">
                        {child.aiCredits} AI Credits
                      </span>
                      <span className="font-semibold text-muted-foreground">View Report →</span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* INSTITUTION / SCHOOL VIEW */}
      {role === "institution" && (
        <div className="grid gap-4 sm:grid-cols-4">
          <div className="rounded-2xl border bg-card p-5">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <Building2 className="h-3.5 w-3.5 text-brand" /> Institution
            </p>
            <p className="mt-1 truncate font-heading text-lg font-extrabold">
              {data.institutionBundle?.institution?.name || "Your School"}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Code: {data.institutionBundle?.institution?.shortCode || "Setup in portal"}
            </p>
          </div>
          <div className="rounded-2xl border bg-card p-5">
            <p className="text-xs font-semibold text-muted-foreground">Enrolled Students</p>
            <p className="mt-1 font-heading text-2xl font-extrabold">
              {data.institutionBundle?.students?.length ?? 0}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">Active learners</p>
          </div>
          <div className="rounded-2xl border bg-card p-5">
            <p className="text-xs font-semibold text-muted-foreground">Active Classes</p>
            <p className="mt-1 font-heading text-2xl font-extrabold">
              {data.institutionBundle?.classes?.length ?? 0}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">Structured cohorts</p>
          </div>
          <div className="rounded-2xl border bg-card p-5">
            <p className="text-xs font-semibold text-muted-foreground">Study Groups</p>
            <p className="mt-1 font-heading text-2xl font-extrabold">
              {data.ownedGroups.length}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">Reading &amp; class rooms</p>
          </div>
        </div>
      )}

      {/* MENTOR VIEW */}
      {role === "mentor" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="rounded-2xl border bg-card p-5 lg:col-span-7 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-heading text-base font-bold">
                <Calendar className="h-4 w-4 text-brand" /> Upcoming Mentorship Sessions
              </h2>
              <Link href="/mentorship" className="text-xs font-bold text-brand hover:underline">
                View All →
              </Link>
            </div>
            {data.mentorSessions.length === 0 ? (
              <div className="rounded-xl border border-dashed bg-background p-6 text-center text-xs text-muted-foreground">
                No scheduled mentorship sessions yet. Students can book sessions from the Mentorship
                directory.
              </div>
            ) : (
              <div className="space-y-2.5">
                {data.mentorSessions.slice(0, 5).map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-3 rounded-xl border bg-background p-3.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold">
                        {s.studentName || "Scholar"} · {s.goal}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {s.scheduledAtText} · {s.durationMinutes} mins
                      </p>
                    </div>
                    <span className="rounded-full bg-brand/10 px-2.5 py-1 text-xs font-bold uppercase text-brand">
                      {s.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border bg-card p-5 lg:col-span-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-heading text-base font-bold">
                <MessageSquare className="h-4 w-4 text-violet-500" /> Mentored Study Groups
              </h2>
              <Link href="/community" className="text-xs font-bold text-brand hover:underline">
                Open Groups →
              </Link>
            </div>
            {data.ownedGroups.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Create a mentored Study Group to share syllabuses, voice notes, polls, and timed
                CBTs with your mentees.
              </p>
            ) : (
              <div className="space-y-2.5">
                {data.ownedGroups.map((g) => (
                  <Link
                    key={g.id}
                    href={`/community?group=${encodeURIComponent(g.id)}`}
                    className="block rounded-xl border bg-background p-3 transition hover:border-brand/50"
                  >
                    <p className="text-xs font-bold">{g.name}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {g.subject} · {g.memberCount} members
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SPONSOR VIEW */}
      {role === "sponsor" && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border bg-card p-5">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                <HeartHandshake className="h-3.5 w-3.5 text-emerald-500" /> Beneficiaries Reached
              </p>
              <p className="mt-1 font-heading text-2xl font-extrabold">
                {data.sponsorStats?.totalBeneficiaries ?? 0}
              </p>
            </div>
            <div className="rounded-2xl border bg-card p-5">
              <p className="text-xs font-semibold text-muted-foreground">Active Sponsor Codes</p>
              <p className="mt-1 font-heading text-2xl font-extrabold">
                {data.sponsorStats?.activeCodes ?? 0}
              </p>
            </div>
            <div className="rounded-2xl border bg-card p-5">
              <p className="text-xs font-semibold text-muted-foreground">Sponsor Study Groups</p>
              <p className="mt-1 font-heading text-2xl font-extrabold">
                {data.ownedGroups.length}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border bg-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-base font-bold">Your Sponsored Study Groups</h2>
              <Link href="/community" className="text-xs font-bold text-brand hover:underline">
                Create / Manage Groups →
              </Link>
            </div>
            {data.ownedGroups.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Launch a sponsor-gated Study Group in Community Hubs to onboard all your
                beneficiaries via sponsor codes or direct invite links.
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data.ownedGroups.map((g) => (
                  <Link
                    key={g.id}
                    href={`/community?group=${encodeURIComponent(g.id)}`}
                    className="rounded-xl border bg-background p-4 transition hover:border-brand/50"
                  >
                    <p className="text-xs font-bold">{g.name}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {g.memberCount} beneficiaries · {g.accessMode.replace(/_/g, " ")}
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
