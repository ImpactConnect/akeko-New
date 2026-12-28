"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Compass,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  MessageSquare,
  Plus,
  Layers,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/components/providers/app-providers";
import {
  isSeniorSecondary,
  normalizeEducationLevel,
} from "@/config/experience-tracks";
import {
  callJoinStudyGroupByCode,
  fetchCommunityHubs,
  fetchUserRedeemedSponsorCodes,
  toggleJoinHub,
  type StudyGroupTargetStage,
  type WebCommunityHub,
  type WebCommunityPost,
} from "@/services/community-web-service";
const CreateStudyGroupModal = dynamic(
  () =>
    import("@/components/community/create-study-group-modal").then(
      (m) => m.CreateStudyGroupModal
    ),
  { ssr: false }
);
const StudyGroupRoom = dynamic(
  () => import("@/components/community/study-group-room").then((m) => m.StudyGroupRoom),
  { ssr: false }
);
const EducativeFeedPanel = dynamic(
  () =>
    import("@/components/community/educative-feed-panel").then((m) => m.EducativeFeedPanel),
  { ssr: false }
);
const ShareToStudyGroupModal = dynamic(
  () =>
    import("@/components/community/share-to-study-group-modal").then(
      (m) => m.ShareToStudyGroupModal
    ),
  { ssr: false }
);

type HubPrimaryTab = "groups" | "feed";

const CREATOR_ROLES = new Set([
  "mentor",
  "tutor",
  "sponsor",
  "institution_admin",
  "teacher",
  "parent",
]);

function ownerRoleLabel(role: WebCommunityHub["ownerRole"]) {
  if (role === "sponsor") return "Sponsored Cohort";
  if (role === "institution") return "School / Class";
  if (role === "parent") return "Family Circle";
  if (role === "mentor") return "Mentor Cohort";
  return "Admin Official";
}

function CommunityHubsInner() {
  const { firebaseUser, profile } = useAuth();
  const searchParams = useSearchParams();

  // Primary Tab: Study Groups FIRST, Educative Feed SECOND
  const [primaryTab, setPrimaryTab] = useState<HubPrimaryTab>("groups");
  const [hubs, setHubs] = useState<WebCommunityHub[]>([]);
  const [loadingHubs, setLoadingHubs] = useState(true);
  const [redeemedSponsorCodes, setRedeemedSponsorCodes] = useState<string[]>([]);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);

  // Filters
  const [discoverFilter, setDiscoverFilter] = useState<"stage" | "all" | "admin" | "mentor">("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Modals
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [joinCodeModalOpen, setJoinCodeModalOpen] = useState(false);
  const [inviteCodeInput, setInviteCodeInput] = useState("");
  const [joiningCode, setJoiningCode] = useState(false);
  const [shareFeedPost, setShareFeedPost] = useState<WebCommunityPost | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const userStage: StudyGroupTargetStage = useMemo(() => {
    const norm = normalizeEducationLevel(profile?.educationLevel);
    if (norm === "Secondary") return isSeniorSecondary(profile?.currentClass) ? "ss" : "jss";
    if (norm === "Undergraduate") return "undergraduate";
    if (norm === "Graduate") return "graduate";
    return "all";
  }, [profile?.educationLevel, profile?.currentClass]);

  const canCreateGroup = useMemo(() => {
    const r = String(profile?.role || "").toLowerCase();
    return CREATOR_ROLES.has(r);
  }, [profile?.role]);

  // Parent, School/Institution, and Sponsor portals only manage Study Groups they created (no general student discovery directory)
  const isPortalOwnerOnly = useMemo(() => {
    const r = String(profile?.role || "").toLowerCase();
    return ["parent", "institution_admin", "teacher", "sponsor"].includes(r);
  }, [profile?.role]);

  const loadGroups = useCallback(async () => {
    setLoadingHubs(true);
    try {
      const [list, codes] = await Promise.all([
        fetchCommunityHubs(firebaseUser?.uid),
        firebaseUser ? fetchUserRedeemedSponsorCodes(firebaseUser.uid) : Promise.resolve([]),
      ]);
      setHubs(list);
      setRedeemedSponsorCodes(codes);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load Study Groups.");
    } finally {
      setLoadingHubs(false);
    }
  }, [firebaseUser]);

  useEffect(() => {
    void loadGroups();
  }, [loadGroups]);

  // Handle `?groupId=...` deep link from notifications
  useEffect(() => {
    const deepGroup = searchParams.get("groupId");
    if (deepGroup && hubs.some((h) => h.id === deepGroup)) {
      setActiveGroupId(deepGroup);
      setPrimaryTab("groups");
    }
  }, [searchParams, hubs]);

  const myGroups = useMemo(() => {
    if (isPortalOwnerOnly) {
      return hubs.filter((h) => h.creatorId === firebaseUser?.uid);
    }
    return hubs.filter((h) => h.joined);
  }, [hubs, isPortalOwnerOnly, firebaseUser?.uid]);

  // Private Sponsored groups unlocked automatically because user already redeemed their sponsor code!
  const unlockedSponsoredGroups = useMemo(() => {
    if (redeemedSponsorCodes.length === 0) return [];
    return hubs.filter(
      (h) =>
        !h.joined &&
        h.isPrivate &&
        h.linkedSponsorCodes.some((c) => redeemedSponsorCodes.includes(c.toUpperCase()))
    );
  }, [hubs, redeemedSponsorCodes]);

  // Public open study groups
  const openDiscoverGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return hubs
      .filter((h) => !h.isPrivate && !h.joined)
      .filter((h) => {
        if (discoverFilter === "stage") {
          return h.targetStage === "all" || h.targetStage === userStage;
        }
        if (discoverFilter === "admin") return h.ownerRole === "admin";
        if (discoverFilter === "mentor") return h.ownerRole === "mentor";
        return true;
      })
      .filter((h) => {
        if (!q) return true;
        return `${h.name} ${h.subject} ${h.description}`.toLowerCase().includes(q);
      });
  }, [hubs, discoverFilter, userStage, searchQuery]);

  const handleJoinPublicGroup = async (hub: WebCommunityHub) => {
    if (!firebaseUser) {
      setErrorMsg("Please sign in to join a Study Group.");
      return;
    }
    setErrorMsg(null);
    try {
      await toggleJoinHub(firebaseUser.uid, hub.id, false);
      setHubs((prev) =>
        prev.map((h) =>
          h.id === hub.id ? { ...h, joined: true, memberCount: h.memberCount + 1 } : h
        )
      );
      setActiveGroupId(hub.id);
      setNotice(`Joined "${hub.name}"! Welcome to the Study Room.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not join group.");
    }
  };

  const handleJoinSponsoredUnlocked = async (hub: WebCommunityHub) => {
    if (!firebaseUser) return;
    setErrorMsg(null);
    try {
      const res = await callJoinStudyGroupByCode({ hubId: hub.id });
      await loadGroups();
      setActiveGroupId(res.hubId);
      setNotice(`Joined Sponsored Study Group "${res.hubName}"!`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not join sponsored group.");
    }
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = inviteCodeInput.trim().toUpperCase();
    if (!clean || joiningCode || !firebaseUser) return;
    setJoiningCode(true);
    setErrorMsg(null);
    try {
      const res = await callJoinStudyGroupByCode({ code: clean });
      setJoinCodeModalOpen(false);
      setInviteCodeInput("");
      await loadGroups();
      setActiveGroupId(res.hubId);
      setNotice(
        res.alreadyMember
          ? `Opened "${res.hubName}".`
          : `Successfully joined "${res.hubName}"!`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Invalid Sponsor or Invite Code.");
    } finally {
      setJoiningCode(false);
    }
  };

  const activeGroup = useMemo(
    () => hubs.find((h) => h.id === activeGroupId) || null,
    [hubs, activeGroupId]
  );

  // If inside a Study Group Room, show the focused 5-Tab Collaborative Workspace
  if (activeGroup && firebaseUser) {
    return (
      <div className="mx-auto max-w-7xl">
        <StudyGroupRoom
          hub={activeGroup}
          uid={firebaseUser.uid}
          profile={profile}
          onBack={() => setActiveGroupId(null)}
          onHubUpdated={(patch) =>
            setHubs((prev) =>
              prev.map((h) => (h.id === activeGroup.id ? { ...h, ...patch } : h))
            )
          }
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Top Command Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[28px] border border-[#DCE2EA] bg-[radial-gradient(ellipse_at_88%_12%,rgba(56,189,248,0.16),transparent_52%),radial-gradient(ellipse_at_12%_88%,rgba(99,91,255,0.10),transparent_52%),linear-gradient(135deg,#FFFFFF_0%,#F4F8FF_100%)] p-6 shadow-[0_22px_50px_-34px_rgba(17,24,39,0.2)] dark:border-slate-800 dark:bg-[radial-gradient(ellipse_at_88%_12%,rgba(56,163,241,0.14),transparent_52%),radial-gradient(ellipse_at_12%_88%,rgba(99,91,255,0.12),transparent_52%),linear-gradient(135deg,#111b29_0%,#0f1a2d_100%)]">
        <div className="flex items-center gap-4">
          <div className="hidden h-20 w-20 shrink-0 overflow-hidden rounded-[22px] border border-[#DCE2EA] bg-[linear-gradient(145deg,#EAF3FF_0%,#F3EEFF_100%)] p-1.5 shadow-xs sm:block dark:border-slate-700 dark:bg-[linear-gradient(145deg,#0f2038_0%,#181c36_100%)]">
            <img
              src="/images/landing/tool-06-portals-community.webp"
              alt="Akeko+ Study Groups & Shared Portals"
              className="h-full w-full object-contain"
            />
          </div>
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DCE2EA] bg-white/90 px-3.5 py-1 text-xs font-bold text-[#0966A6] dark:border-slate-700 dark:bg-slate-900/90 dark:text-[#58b4ff]">
              <Users className="h-3.5 w-3.5" /> Peer Learning &amp; Study Cohorts
            </span>
            <h1 className="font-heading text-2xl font-bold text-[#111827] sm:text-3xl dark:text-white">
              Study Groups &amp; Community
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isPortalOwnerOnly && (
            <button
              type="button"
              onClick={() => setJoinCodeModalOpen(true)}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-[#DCE2EA] bg-white/95 px-4 py-2 text-xs font-semibold text-[#111827] transition-colors hover:border-[#0966A6] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <KeyRound className="h-3.5 w-3.5 text-[#0966A6] dark:text-[#58b4ff]" /> Join with Sponsor / Invite Code
            </button>
          )}
          {canCreateGroup && (
            <button
              type="button"
              onClick={() => setCreateModalOpen(true)}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-[#0966A6] px-5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#075286]"
            >
              <Plus className="h-4 w-4" /> Create Study Group
            </button>
          )}
        </div>
      </div>

      {/* Notices / Errors */}
      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" /> {notice}
          </span>
          <button type="button" onClick={() => setNotice(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {errorMsg && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs font-semibold text-rose-800 dark:text-rose-200">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Primary vs Secondary Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPrimaryTab("groups")}
            className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-extrabold transition ${
              primaryTab === "groups"
                ? "bg-brand text-white shadow-sm"
                : "border bg-card text-muted-foreground hover:border-brand/50"
            }`}
          >
            <BookOpen className="h-4 w-4" />{" "}
            {isPortalOwnerOnly
              ? `My Created Study Groups (${myGroups.length})`
              : `Study & Reading Groups (${myGroups.length} joined)`}
          </button>
          {!isPortalOwnerOnly && (
            <button
              type="button"
              onClick={() => setPrimaryTab("feed")}
              className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-extrabold transition ${
                primaryTab === "feed"
                  ? "bg-brand text-white shadow-sm"
                  : "border bg-card text-muted-foreground hover:border-brand/50"
              }`}
            >
              <MessageSquare className="h-4 w-4" /> Educative Feed
            </button>
          )}
        </div>

        {!firebaseUser && (
          <Link
            href="/sign-in"
            className="text-xs font-bold text-brand hover:underline"
          >
            Sign in to join groups &amp; post →
          </Link>
        )}
      </div>

      {/* ======================== PRIMARY TAB: STUDY & READING GROUPS ======================== */}
      {primaryTab === "groups" ? (
        loadingHubs ? (
          <div className="flex items-center justify-center py-20 text-xs text-muted-foreground">
            <Loader2 className="mr-2 h-5 w-5 animate-spin text-brand" /> Loading Study Groups...
          </div>
        ) : (
          <div className="space-y-8">
            {/* 1. MY ACTIVE STUDY GROUPS */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-heading text-lg font-extrabold">
                  My Study &amp; Reading Groups ({myGroups.length})
                </h2>
              </div>

              {myGroups.length === 0 ? (
                <div className="rounded-xl border border-dashed bg-card p-8 text-center space-y-3">
                  <Compass className="mx-auto h-8 w-8 text-brand" />
                  <p className="font-heading text-sm font-extrabold">
                    {isPortalOwnerOnly
                      ? "You haven't created a Study Group yet"
                      : "You haven't joined a Study Group yet"}
                  </p>
                  <p className="mx-auto max-w-md text-xs text-muted-foreground">
                    {isPortalOwnerOnly
                      ? "Create a dedicated Study Group for your wards, students, or scholarship beneficiaries to share syllabuses, notes, and timed CBT mocks."
                      : 'Join an open official Study Group below, or click "Join with Sponsor / Invite Code" if your sponsor, school, mentor, or parent sent you an invite!'}
                  </p>
                  {isPortalOwnerOnly && canCreateGroup && (
                    <button
                      type="button"
                      onClick={() => setCreateModalOpen(true)}
                      className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-white"
                    >
                      <Plus className="h-3.5 w-3.5" /> Create Study Group
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {myGroups.map((hub) => (
                    <div
                      key={hub.id}
                      className="flex flex-col rounded-xl border border-brand/30 bg-card p-5 space-y-3 shadow-sm hover:border-brand transition"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-full bg-brand-light px-2.5 py-0.5 text-xs font-extrabold text-brand">
                          {ownerRoleLabel(hub.ownerRole)}
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-muted-foreground">
                          {hub.isPrivate ? (
                            <Lock className="h-3 w-3 text-brand" />
                          ) : (
                            <Globe className="h-3 w-3 text-emerald-500" />
                          )}
                          {hub.memberCount} members
                        </span>
                      </div>

                      <div className="flex-1 space-y-1">
                        <h3 className="font-heading text-base font-extrabold">{hub.name}</h3>
                        <p className="text-xs font-semibold text-brand">{hub.subject}</p>
                        <p className="text-xs text-muted-foreground line-clamp-2">
                          {hub.description}
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-1.5 text-xs">
                        {hub.syllabus && (
                          <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 font-bold text-emerald-700 dark:text-emerald-300">
                            Syllabus: {hub.syllabus.topics.length} topics
                          </span>
                        )}
                        {hub.activeChallengeCode && (
                          <span className="rounded-md bg-brand-light px-2 py-0.5 font-bold text-brand">
                            Timed CBT Live
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => setActiveGroupId(hub.id)}
                        className="bg-brand hover:bg-brand-dark transition-colors inline-flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-extrabold text-white"
                      >
                        Open Study Room <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* 2. SPONSORED GROUPS UNLOCKED BY YOUR SPONSOR CODES */}
            {!isPortalOwnerOnly && unlockedSponsoredGroups.length > 0 && (
              <section className="space-y-3">
                <h2 className="flex items-center gap-2 font-heading text-lg font-extrabold text-brand">
                  <Layers className="h-5 w-5" /> Sponsored Groups Unlocked for You
                </h2>
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {unlockedSponsoredGroups.map((hub) => (
                    <div
                      key={hub.id}
                      className="flex flex-col rounded-xl border border-brand/40 bg-brand-light p-5 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="rounded-full bg-brand-light px-2.5 py-0.5 text-xs font-extrabold text-brand">
                          Sponsor Beneficiary Access
                        </span>
                        <span className="text-xs font-bold text-muted-foreground">
                          {hub.memberCount} members
                        </span>
                      </div>
                      <div className="flex-1">
                        <h3 className="font-heading text-base font-extrabold">{hub.name}</h3>
                        <p className="mt-1 text-xs text-muted-foreground line-clamp-2">
                          {hub.description}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleJoinSponsoredUnlocked(hub)}
                        className="w-full rounded-xl bg-brand py-2 text-xs font-extrabold text-white hover:bg-brand"
                      >
                        Claim Beneficiary Spot →
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* 3. DISCOVER OPEN STUDY GROUPS (Students & Mentors only — hidden for Parent/School/Sponsor portals) */}
            {!isPortalOwnerOnly && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-heading text-lg font-extrabold">
                    Discover Open Study &amp; Reading Groups
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Official Admin groups and open Mentor cohorts available to join immediately.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search subject or group..."
                    className="rounded-xl border bg-card px-3 py-1.5 text-xs focus:outline-none focus:border-brand"
                  />
                  {(
                    [
                      { id: "all", label: "All Open" },
                      { id: "stage", label: "For My Stage" },
                      { id: "admin", label: "Official Admin" },
                      { id: "mentor", label: "Mentor Cohorts" },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setDiscoverFilter(f.id)}
                      className={`rounded-full border px-3 py-1 text-xs font-bold transition ${
                        discoverFilter === f.id
                          ? "border-brand bg-brand text-white"
                          : "bg-card text-muted-foreground hover:border-brand/50"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {openDiscoverGroups.length === 0 ? (
                <div className="rounded-xl border border-dashed bg-card p-8 text-center text-xs text-muted-foreground">
                  No additional open groups match this filter right now.
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {openDiscoverGroups.map((hub) => (
                    <div
                      key={hub.id}
                      className="flex flex-col rounded-xl border bg-card p-5 space-y-3 hover:border-brand/40 transition"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-bold text-muted-foreground">
                          {ownerRoleLabel(hub.ownerRole)}
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                          <Users className="h-3.5 w-3.5" /> {hub.memberCount}
                        </span>
                      </div>
                      <div className="flex-1 space-y-1">
                        <h3 className="font-heading text-base font-extrabold">{hub.name}</h3>
                        <p className="text-xs font-semibold text-brand">{hub.subject}</p>
                        <p className="text-xs text-muted-foreground line-clamp-2">
                          {hub.description}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleJoinPublicGroup(hub)}
                        className="w-full rounded-xl bg-brand py-2 text-xs font-extrabold text-white hover:bg-brand-dark"
                      >
                        + Join Study Group
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
            )}
          </div>
        )
      ) : !isPortalOwnerOnly ? (
        /* ======================== SECONDARY TAB: GENERAL EDUCATIVE FEED ======================== */
        <EducativeFeedPanel
          uid={firebaseUser?.uid}
          profile={profile}
          joinedGroups={myGroups}
          onSharePostToGroup={(post) => setShareFeedPost(post)}
        />
      ) : null}

      {/* ======================== MODALS ======================== */}
      <CreateStudyGroupModal
        open={createModalOpen}
        profile={profile}
        onClose={() => setCreateModalOpen(false)}
        onCreated={(hubId) => {
          void loadGroups().then(() => setActiveGroupId(hubId));
        }}
      />

      {/* Join by Sponsor / Invite Code Modal */}
      {joinCodeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
          <form
            onSubmit={handleJoinByCode}
            className="w-full max-w-md rounded-xl border bg-card p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 font-heading text-base font-extrabold">
                <KeyRound className="h-4 w-4 text-brand" /> Join Private / Sponsored Study Group
              </h3>
              <button
                type="button"
                onClick={() => setJoinCodeModalOpen(false)}
                className="rounded-lg p-1 hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              Enter the **Sponsor Code** or **Group Invite Code** shared by your Sponsor, School,
              Mentor, or Parent to unlock your private Study Room.
            </p>
            <input
              required
              value={inviteCodeInput}
              onChange={(e) => setInviteCodeInput(e.target.value.toUpperCase())}
              placeholder="e.g., SP7K9M2A or MTN2026"
              className="w-full rounded-xl border bg-background px-4 py-3 text-center font-mono text-sm font-extrabold focus:outline-none focus:border-brand"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setJoinCodeModalOpen(false)}
                className="rounded-xl border px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={joiningCode || !inviteCodeInput.trim()}
                className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-extrabold text-white disabled:opacity-50"
              >
                {joiningCode ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                Verify &amp; Join
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Share Educative Feed Post into a Study Group */}
      <ShareToStudyGroupModal
        open={Boolean(shareFeedPost)}
        onClose={() => setShareFeedPost(null)}
        postKind="discussion"
        title="Share Feed Post to Study Group"
        defaultText={
          shareFeedPost
            ? `Shared from Akeko+ Feed (${shareFeedPost.authorName}):\n\n${shareFeedPost.text}`
            : ""
        }
      />
    </div>
  );
}

export default function CommunityHubsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-20 text-xs text-muted-foreground">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-brand" /> Loading Community Hub...
        </div>
      }
    >
      <CommunityHubsInner />
    </Suspense>
  );
}
