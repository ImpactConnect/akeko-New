"use client";

import Link from "next/link";
import { Loader2, ShieldCheck, Swords } from "lucide-react";
import { useAuth } from "@/components/providers/app-providers";
import { ChallengeCommandStudio } from "@/components/exam/challenge-command-studio";

export default function AdminConsolePage() {
  const { firebaseUser, profile, loading } = useAuth();
  const role = String(profile?.role || "").toLowerCase();
  const isAdmin = role === "admin" || role === "super_admin" || role === "superadmin";

  if (loading) {
    return (
      <div className="flex min-h-[55vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
      </div>
    );
  }

  if (!firebaseUser || !isAdmin) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border bg-card p-8 text-center space-y-3">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-500">
          <ShieldCheck className="h-6 w-6" />
        </div>
        <h1 className="font-heading text-xl font-extrabold">Admin Console Access Required</h1>
        <p className="text-xs text-muted-foreground">
          Sign in with an Akeko+ Admin account to create platform-wide Peer &amp; Class Challenges,
          dictate rules, target cohorts, and monitor live participation.
        </p>
        <Link
          href="/dashboard"
          className="inline-flex rounded-xl bg-brand px-5 py-2.5 text-xs font-bold text-white"
        >
          Back to Dashboard
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-950 via-slate-900 to-indigo-900 p-6 text-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold text-indigo-200">
              <Swords className="h-3.5 w-3.5" /> Akeko+ Admin Command Studio
            </span>
            <h1 className="mt-2 font-heading text-2xl font-extrabold">
              Admin Peer &amp; Class Challenge Console
            </h1>
            <p className="mt-1 text-xs text-indigo-100/90">
              Launch platform-wide or targeted class challenges, dictate rules &amp; exam flow,
              notify target students across Web + Mobile, and monitor live attempts &amp; rankings.
            </p>
          </div>
          <Link
            href="/institution"
            className="rounded-xl border border-white/25 bg-white/10 px-4 py-2 text-xs font-bold text-white hover:bg-white/20"
          >
            Open School Portal →
          </Link>
        </div>
      </div>

      <ChallengeCommandStudio mode="admin" uid={firebaseUser.uid} />
    </div>
  );
}
