"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Loader2,
  Users,
} from "lucide-react";
import { useAuth } from "@/components/providers/app-providers";
import {
  callGetStudyGroupInvitePreview,
  callJoinStudyGroupByCode,
  type GroupInvitePreview,
} from "@/services/community-web-service";

export default function JoinStudyGroupInvitePage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const { firebaseUser, loading: authLoading } = useAuth();
  const code = String(params?.code || "").trim().toUpperCase();

  const [loading, setLoading] = useState(true);
  const [group, setGroup] = useState<GroupInvitePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    if (!code) {
      setError("Invalid study group invite link.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    callGetStudyGroupInvitePreview(code)
      .then((res) => setGroup(res.group))
      .catch((err) =>
        setError(err instanceof Error ? err.message : "Invite link is invalid or expired.")
      )
      .finally(() => setLoading(false));
  }, [code]);

  const handleJoin = async () => {
    if (!firebaseUser) {
      router.push(`/sign-in?redirect=${encodeURIComponent(`/community/join/${code}`)}`);
      return;
    }
    setJoining(true);
    setError(null);
    try {
      const res = await callJoinStudyGroupByCode({ code });
      router.push(`/community?groupId=${res.hubId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join Study Group.");
      setJoining(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="w-full max-w-md rounded-xl border bg-card p-8 space-y-5 text-center">
        {loading || authLoading ? (
          <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin text-brand" /> Checking Study Group invite...
          </div>
        ) : error || !group ? (
          <>
            <AlertCircle className="mx-auto h-10 w-10 text-rose-500" />
            <h1 className="font-heading text-xl font-extrabold">Invite Unavailable</h1>
            <p className="text-xs text-muted-foreground">{error || "Group not found."}</p>
            <Link
              href="/community"
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-5 py-2.5 text-xs font-extrabold text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Go to Study Groups
            </Link>
          </>
        ) : (
          <>
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-light text-brand">
              <KeyRound className="h-7 w-7" />
            </div>
            <div className="space-y-1">
              <span className="rounded-md bg-brand-light px-3 py-1 text-xs font-semibold text-brand">
                Study Group Invitation — {group.ownerRole}
              </span>
              <h1 className="font-heading text-2xl font-extrabold">{group.name}</h1>
              <p className="text-xs font-semibold text-brand">{group.subject}</p>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {group.description || "Join this Akeko+ Study Group to collaborate with peers."}
            </p>
            <div className="flex items-center justify-center gap-4 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1 font-semibold">
                <Users className="h-3.5 w-3.5" /> {group.memberCount} members
              </span>
              <span>Hosted by {group.organizationName || group.creatorName}</span>
            </div>

            {group.alreadyMember ? (
              <Link
                href={`/community?groupId=${group.id}`}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg bg-brand py-3 text-xs font-semibold text-white transition-colors hover:bg-brand-dark"
              >
                <CheckCircle2 className="h-4 w-4" /> Already a Member — Open Study Room →
              </Link>
            ) : (
              <button
                type="button"
                disabled={joining}
                onClick={() => void handleJoin()}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg bg-brand py-3 text-xs font-semibold text-white transition-colors hover:bg-brand-dark disabled:opacity-50"
              >
                {joining ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                {firebaseUser ? "Accept Invite & Join Study Group" : "Sign In to Join Study Group"}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
