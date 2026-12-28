"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Building2,
  CheckCircle2,
  ClipboardList,
  Link2,
  Loader2,
  MessageSquare,
  ShieldCheck,
  Trash2,
  Users,
} from "lucide-react";
import {
  fetchStudentLinkedParents,
  redeemFamilyCode,
  revokeChildLink,
  type ParentChildLink,
} from "@/services/parent-web-service";
import { joinSchoolByCode } from "@/services/institution-web-service";
import type { AkekoUser } from "@/types/models";

interface ConnectionsTabProps {
  uid: string;
  profile: AkekoUser | null;
}

export function ConnectionsTab({ uid, profile }: ConnectionsTabProps) {
  const roleKey = String(profile?.role || "student").toLowerCase();
  const isStudent = roleKey === "student";
  const isParent = roleKey === "parent";
  const isSchoolStaff = roleKey === "institution_admin" || roleKey === "teacher";
  const isSponsor = roleKey === "sponsor";
  const isMentor = roleKey === "mentor";

  // Student-only parent linking state
  const [inviteCode, setInviteCode] = useState("");
  const [linkingParent, setLinkingParent] = useState(false);
  const [linkFeedback, setLinkFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [linkedParents, setLinkedParents] = useState<ParentChildLink[]>([]);
  const [loadingLinks, setLoadingLinks] = useState(false);
  const [confirmDisconnectId, setConfirmDisconnectId] = useState<string | null>(null);

  // Student-only school class join state
  const [schoolCode, setSchoolCode] = useState("");
  const [joiningSchool, setJoiningSchool] = useState(false);
  const [schoolFeedback, setSchoolFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const loadLinkedParents = useCallback(async () => {
    if (!uid || !isStudent) return;
    setLoadingLinks(true);
    try {
      const list = await fetchStudentLinkedParents(uid);
      setLinkedParents(list);
    } catch {
      setLinkedParents([]);
    } finally {
      setLoadingLinks(false);
    }
  }, [uid, isStudent]);

  useEffect(() => {
    void loadLinkedParents();
  }, [loadLinkedParents]);

  const handleRedeemFamilyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = inviteCode.trim().toUpperCase();
    if (!cleaned) return;
    setLinkingParent(true);
    setLinkFeedback(null);
    try {
      const res = await redeemFamilyCode(cleaned);
      setInviteCode("");
      setLinkFeedback({
        type: "ok",
        text: `Connected with ${res.parentName}.`,
      });
      await loadLinkedParents();
    } catch (err) {
      setLinkFeedback({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Invalid family invite code.",
      });
    } finally {
      setLinkingParent(false);
    }
  };

  const handleDisconnectParent = async (linkId: string) => {
    try {
      await revokeChildLink(linkId);
      setLinkedParents((prev) => prev.filter((l) => l.id !== linkId));
      setConfirmDisconnectId(null);
      setLinkFeedback({ type: "ok", text: "Parent connection removed." });
    } catch (err) {
      setLinkFeedback({
        type: "err",
        text:
          err instanceof Error ? err.message : "Could not remove connection.",
      });
    }
  };

  const handleJoinSchoolCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = schoolCode.trim().toUpperCase();
    if (!cleaned) return;
    setJoiningSchool(true);
    setSchoolFeedback(null);
    try {
      const res = await joinSchoolByCode(cleaned);
      setSchoolCode("");
      setSchoolFeedback({
        type: "ok",
        text: `Joined ${res.institutionName}${res.className ? ` (${res.className})` : ""}.`,
      });
    } catch (err) {
      setSchoolFeedback({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Invalid class join code.",
      });
    } finally {
      setJoiningSchool(false);
    }
  };

  // STUDENT VIEW
  if (isStudent) {
    return (
      <div className="space-y-5">
        {/* Family & Parent Connections */}
        <section className="space-y-4 rounded-xl border border-border bg-card p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-brand dark:text-[#58b4ff]" />
            <h2 className="font-heading text-lg font-semibold text-foreground">
              Family &amp; Parent Connections
            </h2>
          </div>

          <form
            onSubmit={handleRedeemFamilyCode}
            className="flex flex-col gap-2.5 sm:flex-row"
          >
            <input
              type="text"
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
              aria-label="Parent invite code"
              className="h-11 flex-1 rounded-lg border border-border bg-background px-3.5 font-mono text-sm text-foreground outline-none transition-colors focus:border-brand"
            />
            <button
              type="submit"
              disabled={linkingParent || !inviteCode.trim()}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-dark disabled:opacity-60"
            >
              {linkingParent ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Link2 className="h-4 w-4" />
              )}
              Link Parent Account
            </button>
          </form>

          {linkFeedback && (
            <div
              className={`flex items-center gap-2 rounded-lg px-3.5 py-2.5 text-xs font-medium ${
                linkFeedback.type === "ok"
                  ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : "bg-red-500/10 text-red-700 dark:text-red-300"
              }`}
            >
              {linkFeedback.type === "ok" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0" />
              )}
              <span>{linkFeedback.text}</span>
            </div>
          )}

          {loadingLinks ? (
            <div className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading linked guardians...
            </div>
          ) : linkedParents.length > 0 ? (
            <div className="space-y-2 pt-1">
              <p className="text-xs font-semibold text-muted-foreground">
                Connected Parents / Guardians
              </p>
              {linkedParents.map((link) => (
                <div
                  key={link.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 px-4 py-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      {link.parentName}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Linked Guardian
                    </p>
                  </div>

                  {confirmDisconnectId === link.id ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleDisconnectParent(link.id)}
                        className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDisconnectId(null)}
                        className="rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDisconnectId(link.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-500/20 dark:text-red-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Disconnect
                    </button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              No guardian linked yet.
            </p>
          )}
        </section>

        {/* School / Class Join Code */}
        <section className="space-y-4 rounded-xl border border-border bg-card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Building2 className="h-5 w-5 text-brand dark:text-[#58b4ff]" />
              <h2 className="font-heading text-lg font-semibold text-foreground">
                School / Institution Class
              </h2>
            </div>
            {profile?.institutionId && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Enrolled
              </span>
            )}
          </div>

          {profile?.institutionId && profile?.institution && (
            <div className="rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm">
              <span className="font-semibold text-foreground">
                {profile.institution}
              </span>
            </div>
          )}

          <form
            onSubmit={handleJoinSchoolCode}
            className="flex flex-col gap-2.5 sm:flex-row"
          >
            <input
              type="text"
              value={schoolCode}
              onChange={(e) => setSchoolCode(e.target.value.toUpperCase())}
              aria-label="Class join code"
              className="h-11 flex-1 rounded-lg border border-border bg-background px-3.5 font-mono text-sm text-foreground outline-none transition-colors focus:border-brand"
            />
            <button
              type="submit"
              disabled={joiningSchool || !schoolCode.trim()}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-dark disabled:opacity-60"
            >
              {joiningSchool ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Building2 className="h-4 w-4" />
              )}
              Join School Class
            </button>
          </form>

          {schoolFeedback && (
            <div
              className={`flex items-center gap-2 rounded-lg px-3.5 py-2.5 text-xs font-medium ${
                schoolFeedback.type === "ok"
                  ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : "bg-red-500/10 text-red-700 dark:text-red-300"
              }`}
            >
              {schoolFeedback.type === "ok" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0" />
              )}
              <span>{schoolFeedback.text}</span>
            </div>
          )}
        </section>
      </div>
    );
  }

  // MANAGEMENT / MENTOR WORKSPACE SHORTCUTS
  const shortcuts: Array<{
    title: string;
    href: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = isParent
    ? [
        { title: "Children & Invite Codes", href: "/parent/children", icon: Users },
        { title: "Family Curriculum", href: "/parent/curriculum", icon: BookOpen },
        { title: "Goals & Rewards", href: "/parent/goals", icon: ClipboardList },
        { title: "Family Dashboard", href: "/dashboard", icon: ShieldCheck },
      ]
    : isSchoolStaff
      ? [
          { title: "Classes & Subjects", href: "/institution/classes", icon: Building2 },
          { title: "Students Roster", href: "/institution/students", icon: Users },
          { title: "School Curriculum", href: "/institution/curriculum", icon: BookOpen },
          { title: "Exams & Assignments", href: "/institution/assignments", icon: ClipboardList },
        ]
      : isSponsor
        ? [
            { title: "Beneficiaries & Cohorts", href: "/sponsor/beneficiaries", icon: Users },
            { title: "Sponsored Curriculum", href: "/sponsor/curriculum", icon: BookOpen },
            { title: "Cohort Assessments", href: "/sponsor/exams", icon: ClipboardList },
            { title: "Impact Dashboard", href: "/dashboard", icon: ShieldCheck },
          ]
        : isMentor
          ? [
              { title: "Direct Messages", href: "/messages", icon: MessageSquare },
              { title: "Dashboard", href: "/dashboard", icon: ShieldCheck },
            ]
          : [{ title: "Dashboard", href: "/dashboard", icon: ShieldCheck }];

  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-5 sm:p-6">
      <h2 className="font-heading text-lg font-semibold text-foreground">
        Workspace Access
      </h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {shortcuts.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="group flex items-center justify-between rounded-xl border border-border bg-background p-4 transition-colors hover:border-brand"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-light text-brand dark:text-[#58b4ff]">
                  <Icon className="h-5 w-5" />
                </div>
                <span className="text-sm font-semibold text-foreground">
                  {item.title}
                </span>
              </div>
              <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-brand dark:group-hover:text-[#58b4ff]" />
            </Link>
          );
        })}
      </div>
    </section>
  );
}
