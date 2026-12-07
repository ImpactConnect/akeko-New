"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Flame,
  GraduationCap,
  KeyRound,
  Layers,
  Loader2,
  Plus,
  Printer,
  RefreshCw,
  Send,
  Shield,
  ShieldAlert,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/components/providers/app-providers";
import {
  ACADEMIC_STREAMS,
  isSeniorSecondary,
  NIGERIA_STATES,
  SECONDARY_CLASSES,
  STREAM_SUBJECT_SUGGESTIONS,
  TERTIARY_LEVELS,
} from "@/config/experience-tracks";
import { ParentChildCurriculumPanel } from "@/components/parent/parent-child-curriculum-panel";
import { ParentExamManager } from "@/components/parent/parent-exam-manager";
import {
  fetchParentWeeklyDigests,
  triggerParentWeeklyDigest,
  type ParentWeeklyDigest,
} from "@/services/powerups-web-service";
import {
  assignStudyGoalToChild,
  createManagedChild,
  fetchChildProgressSnapshot,
  fetchLinkedChildren,
  generateFamilyInviteCode,
  resetChildPassword,
  revokeChildLink,
  sendFamilyCredits,
  updateChildGuardrails,
  type ChildProgressSnapshot,
  type CreateManagedChildResponse,
  type FamilyInviteCodeResponse,
  type HydratedChildProfile,
} from "@/services/parent-web-service";

const HEATMAP_COLORS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: "bg-slate-100",
  1: "bg-emerald-200",
  2: "bg-emerald-400",
  3: "bg-emerald-600",
  4: "bg-emerald-800",
};

export default function ParentPortalPage() {
  const { firebaseUser: user, profile, loading: authLoading } = useAuth();

  const [childrenList, setChildrenList] = useState<HydratedChildProfile[]>([]);
  const [loadingChildren, setLoadingChildren] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedChildUid, setSelectedChildUid] = useState<string>("overview");
  const [snapshot, setSnapshot] = useState<ChildProgressSnapshot | null>(null);
  const [loadingSnapshot, setLoadingSnapshot] = useState(false);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);

  // Add Child Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [addMode, setAddMode] = useState<"managed" | "invite">("managed");

  // Managed child form
  const [childName, setChildName] = useState("");
  const [childEmailOrUsername, setChildEmailOrUsername] = useState("");
  const [childLevel, setChildLevel] = useState<"Secondary" | "Undergraduate">("Secondary");
  const [childClass, setChildClass] = useState("SS2");
  const [childStream, setChildStream] = useState("Science");
  const [childSubjects, setChildSubjects] = useState<string[]>([
    "English",
    "Mathematics",
    "Physics",
    "Chemistry",
  ]);
  const [childDiscipline, setChildDiscipline] = useState("");
  const [childCoursesText, setChildCoursesText] = useState("");
  const [childCareerOrSpec, setChildCareerOrSpec] = useState("");
  const [childState, setChildState] = useState("Lagos");
  const [childCity, setChildCity] = useState("");
  const [childLanguage, setChildLanguage] = useState("en");
  const [childPin, setChildPin] = useState("");
  const [childAllowance, setChildAllowance] = useState(50);
  const [childSafeDm, setChildSafeDm] = useState(true);
  const [creatingChild, setCreatingChild] = useState(false);
  const [createdResult, setCreatedResult] = useState<CreateManagedChildResponse | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [resettingPwd, setResettingPwd] = useState(false);
  const [resetPwdValue, setResetPwdValue] = useState<string | null>(null);

  // Invite code state
  const [generatingCode, setGeneratingCode] = useState(false);
  const [inviteResult, setInviteResult] = useState<FamilyInviteCodeResponse | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Assign study goal form
  const [goalTitle, setGoalTitle] = useState("");
  const [goalExamType, setGoalExamType] = useState("JAMB");
  const [goalSubject, setGoalSubject] = useState("");
  const [goalDeadline, setGoalDeadline] = useState(() => {
    const dt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    return dt.toISOString().slice(0, 10);
  });
  const [assigningGoal, setAssigningGoal] = useState(false);
  const [goalMessage, setGoalMessage] = useState<string | null>(null);

  // Credit transfer state
  const [transferAmount, setTransferAmount] = useState<number>(25);
  const [transferring, setTransferring] = useState(false);
  const [transferFeedback, setTransferFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // Guardrails state
  const [allowanceDraft, setAllowanceDraft] = useState<number>(50);
  const [restrictDmDraft, setRestrictDmDraft] = useState<boolean>(true);
  const [savingGuardrails, setSavingGuardrails] = useState(false);
  const [guardrailNotice, setGuardrailNotice] = useState<string | null>(null);
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const [unlinking, setUnlinking] = useState(false);

  // Weekly Family Digest state
  const [digests, setDigests] = useState<ParentWeeklyDigest[]>([]);
  const [generatingDigest, setGeneratingDigest] = useState(false);
  const [digestError, setDigestError] = useState<string | null>(null);

  const isParentOrAdmin =
    profile?.role === "parent" || profile?.role === "admin";

  const selectedChild = useMemo(
    () => childrenList.find((c) => c.childUid === selectedChildUid) || null,
    [childrenList, selectedChildUid]
  );

  const loadChildren = useCallback(async () => {
    if (!user) return;
    setLoadingChildren(true);
    setLoadError(null);
    try {
      const [list, savedDigests] = await Promise.all([
        fetchLinkedChildren(user.uid),
        fetchParentWeeklyDigests(user.uid).catch(() => []),
      ]);
      setChildrenList(list);
      setDigests(savedDigests);
      setSelectedChildUid((prev) => {
        if (prev !== "overview" && !list.some((c) => c.childUid === prev)) {
          return "overview";
        }
        return prev;
      });
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Could not load linked children."
      );
    } finally {
      setLoadingChildren(false);
    }
  }, [user]);

  useEffect(() => {
    if (!authLoading && user && isParentOrAdmin) {
      void loadChildren();
    } else if (!authLoading) {
      setLoadingChildren(false);
    }
  }, [authLoading, user, isParentOrAdmin, loadChildren]);

  const loadSelectedSnapshot = useCallback(async (childUid: string) => {
    setLoadingSnapshot(true);
    setSnapshotError(null);
    try {
      const data = await fetchChildProgressSnapshot(childUid);
      setSnapshot(data);
    } catch (err) {
      setSnapshotError(
        err instanceof Error ? err.message : "Could not fetch child's academic data."
      );
      setSnapshot(null);
    } finally {
      setLoadingSnapshot(false);
    }
  }, []);

  useEffect(() => {
    if (selectedChild) {
      setAllowanceDraft(selectedChild.weeklyCreditAllowance);
      setRestrictDmDraft(selectedChild.permissions.restrictCommunityDm);
      setGoalSubject(selectedChild.currentSubjects[0] || "");
      setGoalMessage(null);
      setTransferFeedback(null);
      setGuardrailNotice(null);
      setConfirmUnlink(false);
      void loadSelectedSnapshot(selectedChild.childUid);
    } else {
      setSnapshot(null);
    }
  }, [selectedChild, loadSelectedSnapshot]);

  const subjectPool = useMemo(() => {
    if (childLevel === "Undergraduate") return [];
    if (isSeniorSecondary(childClass)) {
      return STREAM_SUBJECT_SUGGESTIONS[childStream] || STREAM_SUBJECT_SUGGESTIONS.Science;
    }
    return STREAM_SUBJECT_SUGGESTIONS.Junior;
  }, [childLevel, childClass, childStream]);

  function toggleSubject(sub: string) {
    setChildSubjects((prev) =>
      prev.includes(sub) ? prev.filter((s) => s !== sub) : [...prev, sub]
    );
  }

  async function copyText(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Clipboard unavailable
    }
  }

  async function handleCreateManagedChild(e: React.FormEvent) {
    e.preventDefault();
    setModalError(null);
    if (childName.trim().length < 2) {
      setModalError("Enter your child's full name.");
      return;
    }
    if (childPin.trim().length > 0 && childPin.trim().length < 6) {
      setModalError("Custom password must be at least 6 characters (or leave blank to auto-generate).");
      return;
    }

    const parsedCourses = childCoursesText
      .split(",")
      .map((c) => c.trim())
      .filter(Boolean);

    setCreatingChild(true);
    try {
      const res = await createManagedChild({
        childName: childName.trim(),
        emailOrUsername: childEmailOrUsername.trim() || undefined,
        pinPassword: childPin.trim() || undefined,
        educationLevel: childLevel,
        currentClass: childClass,
        currentLevel: childLevel === "Undergraduate" ? childClass : undefined,
        academicStream:
          childLevel === "Secondary" && isSeniorSecondary(childClass) ? childStream : "",
        currentSubjects: childLevel === "Secondary" ? childSubjects : [],
        discipline: childLevel === "Undergraduate" ? childDiscipline.trim() : "",
        currentCourses: childLevel === "Undergraduate" ? parsedCourses : [],
        careerPathChoice: childLevel === "Secondary" ? childCareerOrSpec.trim() : "",
        specialization: childLevel === "Undergraduate" ? childCareerOrSpec.trim() : "",
        preferredLanguage: childLanguage,
        country: profile?.country || "Nigeria",
        state: childState || profile?.state || "Lagos",
        city: childCity.trim() || profile?.city || childState || "Lagos",
        weeklyCreditAllowance: Number(childAllowance) || 50,
        restrictCommunityDm: childSafeDm,
      });
      setCreatedResult(res);
      setChildName("");
      setChildEmailOrUsername("");
      setChildPin("");
      setChildCareerOrSpec("");
      await loadChildren();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : "Could not create managed child account. Ensure Parent Cloud Functions are deployed."
      );
    } finally {
      setCreatingChild(false);
    }
  }

  async function handleResetManagedChildPassword() {
    if (!selectedChild) return;
    setResettingPwd(true);
    setResetPwdValue(null);
    setGuardrailNotice(null);
    try {
      const res = await resetChildPassword(selectedChild.childUid);
      setResetPwdValue(res.newPassword);
      setGuardrailNotice("Generated a brand-new password for your child.");
    } catch (err) {
      setGuardrailNotice(
        err instanceof Error ? err.message : "Could not reset child password."
      );
    } finally {
      setResettingPwd(false);
    }
  }

  async function handleGenerateInviteCode() {
    setModalError(null);
    setGeneratingCode(true);
    try {
      const res = await generateFamilyInviteCode();
      setInviteResult(res);
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : "Could not generate family invite code."
      );
    } finally {
      setGeneratingCode(false);
    }
  }

  async function handleAssignGoal(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !selectedChild || !goalTitle.trim()) return;
    setAssigningGoal(true);
    setGoalMessage(null);
    try {
      await assignStudyGoalToChild({
        parentUid: user.uid,
        parentName: profile?.fullName || profile?.displayName || "Parent",
        childUid: selectedChild.childUid,
        title: goalTitle,
        examType: goalExamType,
        subject: goalSubject,
        deadlineDate: goalDeadline,
      });
      setGoalTitle("");
      setGoalMessage(`Study goal assigned to ${selectedChild.childName}.`);
      await loadSelectedSnapshot(selectedChild.childUid);
    } catch (err) {
      setGoalMessage(
        err instanceof Error ? err.message : "Failed to assign study goal."
      );
    } finally {
      setAssigningGoal(false);
    }
  }

  async function handleTransferCredits(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedChild || transferAmount <= 0) return;
    setTransferring(true);
    setTransferFeedback(null);
    try {
      const res = await sendFamilyCredits(selectedChild.childUid, transferAmount);
      setTransferFeedback({
        type: "ok",
        text: `Transferred ${transferAmount} credits. ${selectedChild.childName} now has ${res.childBalance} credits.`,
      });
      await loadChildren();
    } catch (err) {
      setTransferFeedback({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Transfer failed. Check your AI credit balance.",
      });
    } finally {
      setTransferring(false);
    }
  }

  async function handleSaveGuardrails() {
    if (!selectedChild) return;
    setSavingGuardrails(true);
    setGuardrailNotice(null);
    try {
      await updateChildGuardrails(selectedChild.id, {
        weeklyCreditAllowance: Math.max(0, Number(allowanceDraft) || 0),
        permissions: {
          ...selectedChild.permissions,
          restrictCommunityDm: restrictDmDraft,
        },
      });
      setGuardrailNotice("Guardrails saved.");
      await loadChildren();
    } catch (err) {
      setGuardrailNotice(
        err instanceof Error ? err.message : "Could not save guardrails."
      );
    } finally {
      setSavingGuardrails(false);
    }
  }

  async function handleGenerateWeeklyDigest() {
    setGeneratingDigest(true);
    setDigestError(null);
    try {
      const digest = await triggerParentWeeklyDigest();
      setDigests((prev) => [digest, ...prev.filter((d) => d.weekId !== digest.weekId)]);
    } catch (err) {
      setDigestError(
        err instanceof Error
          ? err.message
          : "Could not generate weekly digest. Ensure Cloud Functions are deployed."
      );
    } finally {
      setGeneratingDigest(false);
    }
  }

  async function handleUnlinkChild() {
    if (!selectedChild) return;
    setUnlinking(true);
    try {
      await revokeChildLink(selectedChild.id);
      setSelectedChildUid("overview");
      setConfirmUnlink(false);
      await loadChildren();
    } catch (err) {
      setGuardrailNotice(
        err instanceof Error ? err.message : "Failed to unlink child."
      );
    } finally {
      setUnlinking(false);
    }
  }

  if (authLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
          <Users className="h-6 w-6" />
        </div>
        <h1 className="text-xl font-bold text-slate-900">Parent &amp; Guardian Portal</h1>
        <p className="mt-2 text-sm text-slate-600">
          Sign in with your Parent / Guardian account to add multiple children, monitor live
          CBT exam readiness, assign study goals, and share family AI credits.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            href="/sign-in"
            className="rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
          >
            Sign In
          </Link>
          <Link
            href="/sign-up"
            className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Create Parent Account
          </Link>
        </div>
      </div>
    );
  }

  if (!isParentOrAdmin) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
          <Shield className="h-6 w-6" />
        </div>
        <h1 className="text-xl font-bold text-slate-900">
          Parent / Guardian Account Required
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          You are currently signed in as a{" "}
          <span className="font-semibold capitalize">{profile?.role || "student"}</span>.
          If your parent sent you a <span className="font-mono font-semibold">FAM-XXXXX</span>{" "}
          invite code, link your account from Settings.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            href="/settings"
            className="rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
          >
            Enter Parent Invite Code in Settings
          </Link>
          <Link
            href="/dashboard"
            className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
            <Users className="h-3.5 w-3.5" />
            Parent &amp; Guardian Command Center
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
            {selectedChild
              ? `${selectedChild.childName}'s Academic Monitor`
              : "Family Learning Hub"}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Monitor each child independently, spot weak subjects early, assign study targets,
            and manage shared AI credits.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 print:hidden">
          <Link
            href="/credits"
            className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-sm font-semibold text-amber-900 hover:bg-amber-100"
          >
            <Coins className="h-4 w-4 text-amber-600" />
            <span>
              {profile?.ai_unlimited || profile?.is_unlimited
                ? "Unlimited"
                : `${profile?.ai_credits ?? 0} Family Credits`}
            </span>
          </Link>
          <button
            type="button"
            onClick={() => {
              setCreatedResult(null);
              setInviteResult(null);
              setModalError(null);
              setShowAddModal(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-800"
          >
            <Plus className="h-4 w-4" />
            Add Child
          </button>
        </div>
      </div>

      {/* Top Child Switcher Bar */}
      <div className="flex items-center gap-2 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-sm print:hidden">
        <button
          type="button"
          onClick={() => setSelectedChildUid("overview")}
          className={`flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
            selectedChildUid === "overview"
              ? "bg-emerald-700 text-white shadow-sm"
              : "text-slate-700 hover:bg-slate-100"
          }`}
        >
          <Layers className="h-4 w-4" />
          Family Overview
          <span
            className={`rounded-full px-2 py-0.5 text-xs ${
              selectedChildUid === "overview"
                ? "bg-white/20 text-white"
                : "bg-slate-100 text-slate-600"
            }`}
          >
            {childrenList.length}
          </span>
        </button>

        {childrenList.map((child) => {
          const active = selectedChildUid === child.childUid;
          const tag = child.currentClass || child.educationLevel || "Student";
          return (
            <button
              key={child.childUid}
              type="button"
              onClick={() => setSelectedChildUid(child.childUid)}
              className={`flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
                active
                  ? "bg-slate-900 text-white shadow-sm"
                  : "border border-transparent bg-slate-50 text-slate-700 hover:border-slate-200 hover:bg-slate-100"
              }`}
            >
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                  active
                    ? "bg-emerald-500 text-white"
                    : "bg-emerald-100 text-emerald-800"
                }`}
              >
                {child.childName.charAt(0).toUpperCase()}
              </span>
              <span>{child.childName}</span>
              <span
                className={`text-xs font-medium ${
                  active ? "text-slate-300" : "text-slate-500"
                }`}
              >
                · {tag}
              </span>
            </button>
          );
        })}
      </div>

      {loadError && (
        <div className="flex items-center gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {/* Loading state */}
      {loadingChildren ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-52 animate-pulse rounded-2xl border border-slate-200 bg-white p-5"
            />
          ))}
        </div>
      ) : selectedChildUid === "overview" ? (
        /* ==================== FAMILY OVERVIEW MODE ==================== */
        childrenList.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
              <UserPlus className="h-7 w-7" />
            </div>
            <h2 className="mt-4 text-lg font-bold text-slate-900">
              Add your first child to get started
            </h2>
            <p className="mx-auto mt-2 max-w-lg text-sm text-slate-600">
              You can manage multiple children from this single parent account—each with their
              own isolated study tracker, CBT exam analytics, study goals, and AI credit
              allowance.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setAddMode("managed");
                  setCreatedResult(null);
                  setModalError(null);
                  setShowAddModal(true);
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
              >
                <KeyRound className="h-4 w-4" />
                Create Managed Child (No Email Needed)
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddMode("invite");
                  setInviteResult(null);
                  setModalError(null);
                  setShowAddModal(true);
                }}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Sparkles className="h-4 w-4 text-emerald-700" />
                Generate Invite Code for Existing Student
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {childrenList.map((child) => (
                <div
                  key={child.childUid}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-emerald-300"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-100 text-base font-bold text-emerald-800">
                          {child.childName.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <h3 className="font-bold text-slate-900">{child.childName}</h3>
                          <p className="text-xs text-slate-500">
                            {child.currentClass || child.educationLevel || "Student"}
                            {child.academicStream ? ` · ${child.academicStream}` : ""}
                            {child.discipline ? ` · ${child.discipline}` : ""}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          child.linkType === "managed"
                            ? "bg-indigo-50 text-indigo-700"
                            : "bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        {child.linkType === "managed" ? "Managed" : "Linked"}
                      </span>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
                      <div className="rounded-xl bg-slate-50 p-2.5">
                        <div className="text-slate-500">AI Credits</div>
                        <div className="mt-0.5 text-sm font-bold text-slate-900">
                          {child.isUnlimited ? "Unlimited" : child.aiCredits}
                        </div>
                      </div>
                      <div className="rounded-xl bg-slate-50 p-2.5">
                        <div className="text-slate-500">Weekly Cap</div>
                        <div className="mt-0.5 text-sm font-bold text-slate-900">
                          {child.weeklyCreditAllowance} / wk
                        </div>
                      </div>
                    </div>

                    {child.currentSubjects.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {child.currentSubjects.slice(0, 5).map((sub) => (
                          <span
                            key={sub}
                            className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                          >
                            {sub}
                          </span>
                        ))}
                        {child.currentSubjects.length > 5 && (
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                            +{child.currentSubjects.length - 5} more
                          </span>
                        )}
                      </div>
                    )}

                    <div className="mt-3 space-y-1 text-xs text-slate-500">
                      {child.careerPathChoice || child.specialization ? (
                        <span>
                          Path:{" "}
                          <strong className="text-slate-700">
                            {child.careerPathChoice || child.specialization}
                          </strong>
                        </span>
                      ) : (
                        <span className="text-amber-700">
                          Career path not selected yet (Career Advisor recommended)
                        </span>
                      )}
                      {child.latestCareerSummary && (
                        <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 px-2.5 py-1.5 text-[11px] text-indigo-900">
                          <span className="font-bold">AI Career Match:</span>{" "}
                          {child.latestCareerSummary.topMatchTitle}
                          {child.latestCareerSummary.topMatchScore
                            ? ` (${child.latestCareerSummary.topMatchScore}%)`
                            : ""}
                          {child.latestCareerSummary.recommendedStream && (
                            <span className="ml-1.5 rounded bg-indigo-200/80 px-1.5 py-0.5 text-[10px] font-bold">
                              Stream: {child.latestCareerSummary.recommendedStream}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedChildUid(child.childUid)}
                    className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
                  >
                    Monitor &amp; Manage
                    <TrendingUp className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>

            {/* Weekly Family Digest (Sunday Auto-Summary + WhatsApp Share) */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <Sparkles className="h-4 w-4 text-emerald-700" />
                    Weekly Family Digest (Sunday Auto-Report &amp; WhatsApp Ready)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Akeko+ automatically compiles a 7-day academic digest every Sunday evening at
                    6:00 PM WAT—or generate one on demand below.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={generatingDigest}
                  onClick={handleGenerateWeeklyDigest}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  {generatingDigest ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  {generatingDigest ? "Compiling 7-Day Digest..." : "Generate This Week's Digest"}
                </button>
              </div>

              {digestError && (
                <p className="text-xs font-medium text-rose-600">{digestError}</p>
              )}

              {digests.length > 0 && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-emerald-900">
                      Latest Digest · {digests[0].weekId} ({digests[0].childrenCount} child
                      {digests[0].childrenCount === 1 ? "" : "ren"})
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => copyText("digest", digests[0].whatsappText)}
                        className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-100"
                      >
                        {copiedKey === "digest" ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedKey === "digest" ? "Copied!" : "Copy Text"}
                      </button>
                      <a
                        href={`https://wa.me/?text=${encodeURIComponent(digests[0].whatsappText)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                      >
                        Share on WhatsApp
                      </a>
                    </div>
                  </div>
                  <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap rounded-xl bg-white p-3.5 font-sans text-xs leading-relaxed text-slate-800">
                    {digests[0].whatsappText}
                  </pre>
                </div>
              )}
            </div>
          </div>
        )
      ) : selectedChild ? (
        /* ==================== SINGLE CHILD ISOLATED MONITOR ==================== */
        <div className="space-y-6">
          {/* Child Profile Strip */}
          <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-lg font-bold text-emerald-800">
                {selectedChild.childName.charAt(0).toUpperCase()}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold text-slate-900">
                    {selectedChild.childName}
                  </h2>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                    {selectedChild.currentClass || selectedChild.educationLevel || "Student"}
                    {selectedChild.academicStream
                      ? ` · ${selectedChild.academicStream}`
                      : ""}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                    {selectedChild.linkType === "managed"
                      ? "Managed Account"
                      : "Linked Account"}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  {selectedChild.institution
                    ? `${selectedChild.institution} · `
                    : ""}
                  {selectedChild.discipline ? `${selectedChild.discipline} · ` : ""}
                  {selectedChild.childEmail ? `Login: ${selectedChild.childEmail}` : ""}
                </p>
                {selectedChild.currentSubjects.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {selectedChild.currentSubjects.map((sub) => (
                      <span
                        key={sub}
                        className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                      >
                        {sub}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <button
                type="button"
                onClick={() => void loadSelectedSnapshot(selectedChild.childUid)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loadingSnapshot ? "animate-spin" : ""}`}
                />
                Refresh
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Printer className="h-3.5 w-3.5" />
                Print PDF Report
              </button>
            </div>
          </div>

          {snapshotError && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{snapshotError}</span>
            </div>
          )}

          {/* 4 Live KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>CBT Exam Average</span>
                <Award className="h-4 w-4 text-emerald-600" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {loadingSnapshot
                  ? "…"
                  : snapshot?.avgExamScorePercent !== null &&
                      snapshot?.avgExamScorePercent !== undefined
                    ? `${snapshot.avgExamScorePercent}%`
                    : "—"}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {snapshot
                  ? `${snapshot.completedExamsCount} completed mock${
                      snapshot.completedExamsCount === 1 ? "" : "s"
                    }`
                  : "Live from exam_prep"}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Study Streak</span>
                <Flame className="h-4 w-4 text-orange-500" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {loadingSnapshot ? "…" : `${snapshot?.currentStreak ?? 0} days`}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {snapshot
                  ? `${snapshot.totalActivityPoints} activity pts (14 wks)`
                  : "Live study tasks & mocks"}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Syllabus Mastery</span>
                <BookOpen className="h-4 w-4 text-indigo-600" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {loadingSnapshot
                  ? "…"
                  : snapshot?.syllabusMasteryPercent !== null &&
                      snapshot?.syllabusMasteryPercent !== undefined
                    ? `${snapshot.syllabusMasteryPercent}%`
                    : "—"}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {snapshot
                  ? `${snapshot.syllabusesCount} active syllabus${
                      snapshot.syllabusesCount === 1 ? "" : "es"
                    }`
                  : "Tracks completed chapters"}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Child AI Credits</span>
                <Coins className="h-4 w-4 text-amber-600" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {selectedChild.isUnlimited ? "Unlimited" : selectedChild.aiCredits}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Weekly guardrail: {selectedChild.weeklyCreditAllowance} credits
              </p>
            </div>
          </div>

          {/* Heatmap + Subject Weaknesses */}
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    14-Week Study Consistency
                  </h3>
                  <p className="text-xs text-slate-500">
                    Completed study tasks &amp; CBT exams over the last 98 days.
                  </p>
                </div>
                <div className="flex items-center gap-1 text-[11px] text-slate-500">
                  <span>Less</span>
                  {([0, 1, 2, 3, 4] as const).map((lvl) => (
                    <span
                      key={lvl}
                      className={`h-3 w-3 rounded-[3px] ${HEATMAP_COLORS[lvl]}`}
                    />
                  ))}
                  <span>More</span>
                </div>
              </div>

              {loadingSnapshot || !snapshot ? (
                <div className="mt-4 h-28 animate-pulse rounded-xl bg-slate-100" />
              ) : (
                <div className="mt-4 overflow-x-auto pb-1">
                  <div className="grid min-w-[540px] grid-flow-col grid-rows-7 gap-1.5">
                    {snapshot.heatmapDays.map((day) => (
                      <div
                        key={day.dateKey}
                        title={`${day.dateKey}: ${day.count} activity point${
                          day.count === 1 ? "" : "s"
                        }`}
                        className={`h-3.5 w-3.5 rounded-[3px] ${HEATMAP_COLORS[day.level]}`}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="text-sm font-bold text-slate-900">
                Subject Performance (Focus Areas First)
              </h3>
              <p className="text-xs text-slate-500">
                Lowest averages appear first so you know where to support.
              </p>

              {loadingSnapshot ? (
                <div className="mt-4 space-y-2.5">
                  {[1, 2, 3].map((n) => (
                    <div key={n} className="h-10 animate-pulse rounded-lg bg-slate-100" />
                  ))}
                </div>
              ) : snapshot && snapshot.subjectPerformance.length > 0 ? (
                <div className="mt-4 space-y-3">
                  {snapshot.subjectPerformance.slice(0, 6).map((item) => {
                    const barColor =
                      item.avgPercent < 50
                        ? "bg-rose-500"
                        : item.avgPercent < 70
                          ? "bg-amber-500"
                          : "bg-emerald-600";
                    return (
                      <div key={item.subject}>
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-800">
                            {item.subject}
                          </span>
                          <span className="text-slate-600">
                            {item.avgPercent}% ({item.sessions})
                          </span>
                        </div>
                        <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full ${barColor}`}
                            style={{ width: `${Math.min(100, item.avgPercent)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="mt-4 rounded-xl bg-slate-50 p-4 text-center text-xs text-slate-500">
                  No completed CBT subjects recorded for {selectedChild.childName} yet.
                </div>
              )}
            </div>
          </div>

          {/* Child Strengths/Weaknesses + Parent AI Exam Generator & Scheduled Exams */}
          {user && <ParentExamManager parentUid={user.uid} child={selectedChild} />}

          {/* Child Syllabus Study Path & Term Curriculum Assignment */}
          <ParentChildCurriculumPanel child={selectedChild} />

          {/* Study Goals + Recent Exams */}
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Study Goals & Assignment */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <Target className="h-4 w-4 text-emerald-700" />
                    Study Goals &amp; Parent Targets
                  </h3>
                  <p className="text-xs text-slate-500">
                    Goals assigned here appear immediately in {selectedChild.childName}&apos;s
                    Dashboard.
                  </p>
                </div>
              </div>

              <form
                onSubmit={handleAssignGoal}
                className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 print:hidden"
              >
                <div className="text-xs font-semibold text-slate-700">
                  Assign a New Study Goal
                </div>
                <input
                  type="text"
                  required
                  value={goalTitle}
                  onChange={(e) => setGoalTitle(e.target.value)}
                  placeholder="e.g. Complete 3 JAMB Physics Past Question Mocks"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
                <div className="grid gap-2.5 sm:grid-cols-3">
                  <select
                    value={goalExamType}
                    onChange={(e) => setGoalExamType(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700"
                  >
                    <option value="JAMB">JAMB</option>
                    <option value="WAEC">WAEC</option>
                    <option value="NECO">NECO</option>
                    <option value="School Exam">School Exam</option>
                    <option value="Coursework">Coursework</option>
                  </select>
                  <input
                    type="text"
                    value={goalSubject}
                    onChange={(e) => setGoalSubject(e.target.value)}
                    placeholder="Subject (optional)"
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900"
                  />
                  <input
                    type="date"
                    value={goalDeadline}
                    onChange={(e) => setGoalDeadline(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  {goalMessage ? (
                    <span className="text-xs font-medium text-emerald-700">
                      {goalMessage}
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-500">
                      Synced directly to Firestore studyGoals
                    </span>
                  )}
                  <button
                    type="submit"
                    disabled={assigningGoal || !goalTitle.trim()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                  >
                    {assigningGoal ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    Assign Goal
                  </button>
                </div>
              </form>

              <div className="mt-4 space-y-2.5">
                {loadingSnapshot ? (
                  <div className="h-24 animate-pulse rounded-xl bg-slate-100" />
                ) : snapshot && snapshot.goals.length > 0 ? (
                  snapshot.goals.map((goal) => (
                    <div
                      key={goal.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-slate-900">
                            {goal.title}
                          </span>
                          {goal.assignedByParentId && (
                            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                              Parent Assigned
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {goal.examType}
                          {goal.subject ? ` · ${goal.subject}` : ""} · Due{" "}
                          {goal.deadlineLabel}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-emerald-700 shadow-xs">
                        {goal.progress}%
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="rounded-xl bg-slate-50 p-4 text-center text-xs text-slate-500">
                    No active study goals yet. Assign one above to kick off{" "}
                    {selectedChild.childName}&apos;s weekly focus.
                  </div>
                )}
              </div>
            </div>

            {/* Recent CBT Exam Sessions */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <GraduationCap className="h-4 w-4 text-emerald-700" />
                Recent CBT Exam Sessions
              </h3>
              <p className="text-xs text-slate-500">
                Live attempts from Akeko+ JAMB, WAEC &amp; NECO past questions.
              </p>

              <div className="mt-4 space-y-2.5">
                {loadingSnapshot ? (
                  <div className="h-32 animate-pulse rounded-xl bg-slate-100" />
                ) : snapshot && snapshot.recentExams.length > 0 ? (
                  snapshot.recentExams.map((ex) => (
                    <div
                      key={ex.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3"
                    >
                      <div>
                        <div className="text-sm font-semibold text-slate-900">
                          {ex.subject}
                        </div>
                        <div className="text-xs text-slate-500">
                          {ex.examType} · {ex.dateLabel} ·{" "}
                          <span className="capitalize">{ex.status.replace("_", " ")}</span>
                        </div>
                      </div>
                      <div className="text-right">
                        {ex.percent !== undefined ? (
                          <>
                            <div
                              className={`text-sm font-bold ${
                                ex.percent >= 70
                                  ? "text-emerald-700"
                                  : ex.percent >= 50
                                    ? "text-amber-700"
                                    : "text-rose-600"
                              }`}
                            >
                              {ex.percent}%
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {ex.score}/{ex.total}
                            </div>
                          </>
                        ) : (
                          <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                            In Progress
                          </span>
                        )}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="rounded-xl bg-slate-50 p-6 text-center text-xs text-slate-500">
                    {selectedChild.childName} has not taken any CBT practice sessions yet.
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Family AI Credit Transfer + Safety Guardrails */}
          <div className="grid gap-6 lg:grid-cols-2 print:hidden">
            {/* Credit Transfer */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <Coins className="h-4 w-4 text-amber-600" />
                    Transfer Family AI Credits
                  </h3>
                  <p className="text-xs text-slate-500">
                    Top up {selectedChild.childName}&apos;s AI Tutor &amp; Exam Prep balance
                    from your wallet ({profile?.ai_credits ?? 0} available).
                  </p>
                </div>
              </div>

              <form onSubmit={handleTransferCredits} className="mt-4 space-y-3">
                <div className="flex flex-wrap gap-2">
                  {[10, 25, 50, 100].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setTransferAmount(preset)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                        transferAmount === preset
                          ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      +{preset} Credits
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2.5">
                  <input
                    type="number"
                    min={1}
                    max={5000}
                    value={transferAmount}
                    onChange={(e) => setTransferAmount(Number(e.target.value))}
                    className="w-32 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-900"
                  />
                  <button
                    type="submit"
                    disabled={transferring || transferAmount <= 0}
                    className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                  >
                    {transferring ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Coins className="h-4 w-4" />
                    )}
                    Send to {selectedChild.childName.split(" ")[0]}
                  </button>
                </div>

                {transferFeedback && (
                  <p
                    className={`text-xs font-medium ${
                      transferFeedback.type === "ok"
                        ? "text-emerald-700"
                        : "text-rose-600"
                    }`}
                  >
                    {transferFeedback.text}
                  </p>
                )}
              </form>
            </div>

            {/* Safety Guardrails */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Shield className="h-4 w-4 text-emerald-700" />
                Child Safety &amp; Allowance Guardrails
              </h3>
              <p className="text-xs text-slate-500">
                Configure per-child limits and privacy boundaries for{" "}
                {selectedChild.childName}.
              </p>

              <div className="mt-4 space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-semibold text-slate-800">
                      Weekly AI Credit Allowance
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Target weekly cap for AI tutoring &amp; explanations
                    </div>
                  </div>
                  <input
                    type="number"
                    min={0}
                    max={2000}
                    value={allowanceDraft}
                    onChange={(e) => setAllowanceDraft(Number(e.target.value))}
                    className="w-24 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm font-semibold text-slate-900"
                  />
                </div>

                <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div>
                    <div className="text-xs font-semibold text-slate-800">
                      Restrict Open Community Direct Messages
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Recommended for JSS / SS students under 16.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={restrictDmDraft}
                    onChange={(e) => setRestrictDmDraft(e.target.checked)}
                    className="h-4 w-4 accent-emerald-700"
                  />
                </label>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleSaveGuardrails}
                    disabled={savingGuardrails}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                  >
                    {savingGuardrails ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    Save Guardrails
                  </button>

                  {!confirmUnlink ? (
                    <button
                      type="button"
                      onClick={() => setConfirmUnlink(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Unlink Child
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleUnlinkChild}
                        disabled={unlinking}
                        className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                      >
                        {unlinking ? "Unlinking..." : "Confirm Unlink"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmUnlink(false)}
                        className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>

                {selectedChild.linkType === "managed" && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-slate-800">
                          Forgot Child Password?
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Generate a fresh password instantly for {selectedChild.childName}.
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={resettingPwd}
                        onClick={handleResetManagedChildPassword}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                      >
                        {resettingPwd ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <KeyRound className="h-3.5 w-3.5" />
                        )}
                        Reset Password
                      </button>
                    </div>
                    {resetPwdValue && (
                      <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs">
                        <span className="font-mono font-bold text-emerald-900">
                          New Password: {resetPwdValue}
                        </span>
                        <button
                          type="button"
                          onClick={() => copyText("reset-pwd", resetPwdValue)}
                          className="inline-flex items-center gap-1 rounded bg-white px-2 py-1 text-[11px] font-semibold text-slate-700"
                        >
                          {copiedKey === "reset-pwd" ? (
                            <Check className="h-3 w-3 text-emerald-600" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          Copy
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {guardrailNotice && (
                  <p className="text-xs font-medium text-emerald-700">{guardrailNotice}</p>
                )}
              </div>
            </div>
          </div>

          {/* Privacy Boundary Assurance */}
          <div className="flex items-start gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
            <span>
              <strong>Student Privacy Boundary:</strong> Akeko+ shares live CBT exam scores,
              subject strengths/weaknesses, syllabus progress, and study streaks with linked
              parents, while keeping private student messages confidential to build healthy
              academic trust.
            </span>
          </div>
        </div>
      ) : null}

      {/* ==================== ADD CHILD MODAL ==================== */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Add a Child to Your Hub</h2>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Mode Switcher */}
            <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setAddMode("managed");
                  setModalError(null);
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  addMode === "managed"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Create Managed Child
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddMode("invite");
                  setModalError(null);
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  addMode === "invite"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Link Existing Student (Code)
              </button>
            </div>

            {modalError && (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            {addMode === "managed" ? (
              createdResult ? (
                <div className="mt-5 space-y-4">
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
                    <div className="flex items-center gap-2 text-sm font-bold text-emerald-900">
                      <CheckCircle2 className="h-5 w-5 text-emerald-700" />
                      {createdResult.childName}&apos;s account is ready!
                    </div>
                    <p className="mt-1 text-xs text-emerald-800">
                      Save these credentials so your child can sign in on any device:
                    </p>

                    <div className="mt-3 space-y-2">
                      {createdResult.username && (
                        <div className="flex items-center justify-between rounded-xl bg-white px-3 py-2 text-xs">
                          <div>
                            <div className="text-[10px] uppercase text-slate-400">
                              Child Sign-In Username (Recommended)
                            </div>
                            <div className="font-mono font-bold text-emerald-800">
                              {createdResult.username}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => copyText("uname", createdResult.username!)}
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-200"
                          >
                            {copiedKey === "uname" ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                            Copy
                          </button>
                        </div>
                      )}

                      <div className="flex items-center justify-between rounded-xl bg-white px-3 py-2 text-xs">
                        <div>
                          <div className="text-[10px] uppercase text-slate-400">
                            Child Login Email
                          </div>
                          <div className="font-mono font-semibold text-slate-900">
                            {createdResult.loginEmail}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyText("email", createdResult.loginEmail)}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-200"
                        >
                          {copiedKey === "email" ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          Copy
                        </button>
                      </div>

                      <div className="flex items-center justify-between rounded-xl bg-white px-3 py-2 text-xs">
                        <div>
                          <div className="text-[10px] uppercase text-slate-400">
                            Auto-Generated Password
                          </div>
                          <div className="font-mono font-bold text-slate-900">
                            {createdResult.password}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyText("pin", createdResult.password)}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-200"
                        >
                          {copiedKey === "pin" ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          Copy
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex gap-2">
                      <a
                        href={`https://wa.me/?text=${encodeURIComponent(
                          `Hi ${createdResult.childName}! Your Akeko+ learning account is ready.\nSign in at: ${typeof window !== "undefined" ? window.location.origin : "https://akeko.app"}/sign-in\nUsername/Email: ${createdResult.username || createdResult.loginEmail}\nPassword: ${createdResult.password}`
                        )}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                      >
                        Send via WhatsApp
                      </a>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Printer className="h-3.5 w-3.5" /> Print Card
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedChildUid(createdResult.childUid);
                        setShowAddModal(false);
                      }}
                      className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
                    >
                      Open {createdResult.childName}&apos;s Monitor
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleCreateManagedChild} className="mt-4 space-y-4">
                  <p className="text-xs text-slate-600">
                    Create a ready-to-use account for your child with a simple username (or
                    email), auto-generated password, and complete academic profile—no extra
                    onboarding required when they sign in.
                  </p>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        Child&apos;s Full Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={childName}
                        onChange={(e) => setChildName(e.target.value)}
                        placeholder="e.g. Tunde Adebayo"
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        Username or Email (Optional)
                      </label>
                      <input
                        type="text"
                        value={childEmailOrUsername}
                        onChange={(e) => setChildEmailOrUsername(e.target.value)}
                        placeholder="e.g. tunde2026 or email@domain.com"
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                      />
                      <p className="mt-0.5 text-[10px] text-slate-500">
                        Leave blank to auto-generate a kid-friendly username.
                      </p>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">State</label>
                      <select
                        value={childState}
                        onChange={(e) => setChildState(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900"
                      >
                        {NIGERIA_STATES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">City</label>
                      <input
                        type="text"
                        value={childCity}
                        onChange={(e) => setChildCity(e.target.value)}
                        placeholder="e.g. Ikeja, Abuja"
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
                      />
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        Education Level
                      </label>
                      <select
                        value={childLevel}
                        onChange={(e) => {
                          const lvl = e.target.value as "Secondary" | "Undergraduate";
                          setChildLevel(lvl);
                          setChildClass(lvl === "Secondary" ? "SS2" : "100 Level");
                        }}
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
                      >
                        <option value="Secondary">Secondary School</option>
                        <option value="Undergraduate">Higher Education (Tertiary)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        {childLevel === "Secondary" ? "Current Class" : "Current Level"}
                      </label>
                      <select
                        value={childClass}
                        onChange={(e) => setChildClass(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
                      >
                        {(childLevel === "Secondary"
                          ? SECONDARY_CLASSES
                          : TERTIARY_LEVELS
                        ).map((cls) => (
                          <option key={cls} value={cls}>
                            {cls}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {childLevel === "Secondary" && isSeniorSecondary(childClass) && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        Senior Secondary Stream
                      </label>
                      <div className="mt-1.5 grid grid-cols-4 gap-2">
                        {ACADEMIC_STREAMS.map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => {
                              setChildStream(st);
                              setChildSubjects(
                                (STREAM_SUBJECT_SUGGESTIONS[st] || []).slice(0, 5)
                              );
                            }}
                            className={`rounded-xl border py-2 text-xs font-semibold ${
                              childStream === st
                                ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                                : "border-slate-200 text-slate-700 hover:bg-slate-50"
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {childLevel === "Secondary" && subjectPool.length > 0 && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        Current Subjects ({childSubjects.length} selected)
                      </label>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {subjectPool.map((sub) => {
                          const picked = childSubjects.includes(sub);
                          return (
                            <button
                              key={sub}
                              type="button"
                              onClick={() => toggleSubject(sub)}
                              className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                                picked
                                  ? "border-emerald-600 bg-emerald-600 text-white"
                                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                              }`}
                            >
                              {sub}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {childLevel === "Undergraduate" && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700">
                          Discipline / Department
                        </label>
                        <input
                          type="text"
                          value={childDiscipline}
                          onChange={(e) => setChildDiscipline(e.target.value)}
                          placeholder="e.g. Medicine, Computer Science"
                          className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700">
                          Current Courses (comma-separated)
                        </label>
                        <input
                          type="text"
                          value={childCoursesText}
                          onChange={(e) => setChildCoursesText(e.target.value)}
                          placeholder="e.g. CSC 101, MTH 102"
                          className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
                        />
                      </div>
                    </div>
                  )}

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        {childLevel === "Secondary"
                          ? "Career Path (optional)"
                          : "Specialization (optional)"}
                      </label>
                      <input
                        type="text"
                        value={childCareerOrSpec}
                        onChange={(e) => setChildCareerOrSpec(e.target.value)}
                        placeholder="Leave blank to discover via AI Career Advisor"
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        AI Tutor Language
                      </label>
                      <select
                        value={childLanguage}
                        onChange={(e) => setChildLanguage(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900"
                      >
                        <option value="en">English</option>
                        <option value="yo">Yoruba</option>
                        <option value="ig">Igbo</option>
                        <option value="ha">Hausa</option>
                        <option value="pidgin">Nigerian Pidgin</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        Password (Auto-Generated if Blank)
                      </label>
                      <input
                        type="text"
                        value={childPin}
                        onChange={(e) => setChildPin(e.target.value)}
                        placeholder="Leave blank to auto-generate"
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        Weekly AI Credit Allowance
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={2000}
                        value={childAllowance}
                        onChange={(e) => setChildAllowance(Number(e.target.value))}
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900"
                      />
                    </div>
                  </div>

                  <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div>
                      <div className="text-xs font-semibold text-slate-800">
                        Safe Mode: Restrict Open Community Direct Messages
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Recommended for children &amp; secondary school students.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={childSafeDm}
                      onChange={(e) => setChildSafeDm(e.target.checked)}
                      className="h-4 w-4 accent-emerald-700"
                    />
                  </label>

                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setShowAddModal(false)}
                      className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={creatingChild}
                      className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                    >
                      {creatingChild && <Loader2 className="h-4 w-4 animate-spin" />}
                      Create Child Account
                    </button>
                  </div>
                </form>
              )
            ) : (
              /* Invite Code Tab */
              <div className="mt-4 space-y-4">
                <p className="text-xs text-slate-600">
                  Already have a child using Akeko+? Generate a 24-hour family invite code and
                  have them enter it inside <strong>Settings → Family &amp; Parent Connections</strong>.
                </p>

                {inviteResult ? (
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center">
                    <div className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                      24-Hour Family Invite Code
                    </div>
                    <div className="mt-2 font-mono text-3xl font-extrabold tracking-widest text-slate-900">
                      {inviteResult.code}
                    </div>
                    <div className="mt-3 flex justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => copyText("invite", inviteResult.code)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                      >
                        {copiedKey === "invite" ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedKey === "invite" ? "Copied!" : "Copy Code"}
                      </button>
                      <button
                        type="button"
                        onClick={handleGenerateInviteCode}
                        disabled={generatingCode}
                        className="rounded-xl border border-emerald-200 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                      >
                        Generate New
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleGenerateInviteCode}
                    disabled={generatingCode}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 py-3 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                  >
                    {generatingCode ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Sparkles className="h-4 w-4" />
                    )}
                    Generate 24-Hour Invite Code
                  </button>
                )}

                <ol className="space-y-1.5 rounded-xl bg-slate-50 p-4 text-xs text-slate-600">
                  <li>1. Copy the generated <span className="font-mono font-semibold">FAM-XXXXX</span> code.</li>
                  <li>2. Your child signs in to Akeko+ and opens <strong>Settings</strong>.</li>
                  <li>3. They paste the code under <strong>Family &amp; Parent Connections</strong> and click Link.</li>
                </ol>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
