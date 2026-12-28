"use client";

import { useEffect, useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  Layers,
  Users,
  X,
} from "lucide-react";
import {
  callCreateStudyGroup,
  callManageStudyGroup,
  type AvailableSponsorCodeItem,
  type EligibleInviteeItem,
  type StudyGroupAccessMode,
  type StudyGroupOwnerRole,
  type StudyGroupTargetStage,
} from "@/services/community-web-service";
import type { AkekoUser } from "@/types/models";

interface CreateStudyGroupModalProps {
  open: boolean;
  profile: AkekoUser | null;
  onClose: () => void;
  onCreated: (hubId: string) => void;
}

export function CreateStudyGroupModal({
  open,
  profile,
  onClose,
  onCreated,
}: CreateStudyGroupModalProps) {
  const roleStr = String(profile?.role || "student").toLowerCase();
  const ownerRole: StudyGroupOwnerRole =
    roleStr === "sponsor"
      ? "sponsor"
      : roleStr === "parent"
        ? "parent"
        : roleStr === "institution_admin" || roleStr === "teacher"
          ? "institution"
          : "mentor";

  const [name, setName] = useState("");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [groupType, setGroupType] = useState<"study_group" | "reading_group" | "cohort">(
    "study_group"
  );
  const [targetStage, setTargetStage] = useState<StudyGroupTargetStage>("all");
  const [accessMode, setAccessMode] = useState<StudyGroupAccessMode>(
    ownerRole === "sponsor"
      ? "sponsor_code"
      : ownerRole === "parent"
        ? "family_private"
        : ownerRole === "institution"
          ? "institution_class"
          : "open"
  );
  const [organizationName, setOrganizationName] = useState("");
  const [sponsorCodesInput, setSponsorCodesInput] = useState("");
  const [selectedSponsorCodes, setSelectedSponsorCodes] = useState<string[]>([]);
  const [autoEnrollAllBeneficiaries, setAutoEnrollAllBeneficiaries] = useState(true);
  const [autoEnrollChildren, setAutoEnrollChildren] = useState(true);
  const [autoEnrollClass, setAutoEnrollClass] = useState(true);

  const [availableCodes, setAvailableCodes] = useState<AvailableSponsorCodeItem[]>([]);
  const [invitees, setInvitees] = useState<EligibleInviteeItem[]>([]);
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [loadingInvitees, setLoadingInvitees] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<{
    hubId: string;
    inviteCode: string;
    invitePath: string;
    enrolledCount: number;
  } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const loadInvitees = async (codesOverride?: string[]) => {
    setLoadingInvitees(true);
    try {
      const res = await callManageStudyGroup<{
        ok: boolean;
        invitees?: EligibleInviteeItem[];
        sponsorCodes?: AvailableSponsorCodeItem[];
      }>({
        action: "list_eligible_invitees",
        sponsorCodes: codesOverride || selectedSponsorCodes,
        institutionId: profile?.institutionId || undefined,
      });
      setInvitees(res.invitees || []);
      if (Array.isArray(res.sponsorCodes) && res.sponsorCodes.length > 0) {
        setAvailableCodes(res.sponsorCodes);
      }
    } catch {
      // non-fatal
    } finally {
      setLoadingInvitees(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setError(null);
    setCreatedResult(null);
    void loadInvitees([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const mergedSponsorCodes = Array.from(
    new Set([
      ...selectedSponsorCodes,
      ...sponsorCodesInput
        .split(",")
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean),
    ])
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 3) {
      setError("Please enter a Study Group name (at least 3 characters).");
      return;
    }
    if (
      (accessMode === "sponsor_code" || accessMode === "sponsor_beneficiaries") &&
      mergedSponsorCodes.length === 0 &&
      selectedUids.length === 0
    ) {
      setError("Enter or select at least one Sponsor Code (or select beneficiaries) for a Sponsored Group.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await callCreateStudyGroup({
        name: name.trim(),
        description: description.trim(),
        subject: subject.trim() || "General Studies",
        topics: subject
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        groupType,
        accessMode,
        targetStage,
        organizationName: organizationName.trim() || undefined,
        linkedSponsorCodes: mergedSponsorCodes,
        autoEnrollAllBeneficiaries:
          accessMode === "sponsor_beneficiaries" ? autoEnrollAllBeneficiaries : false,
        autoEnrollChildren: accessMode === "family_private" ? autoEnrollChildren : false,
        autoEnrollClass: accessMode === "institution_class" ? autoEnrollClass : false,
        institutionId: profile?.institutionId || undefined,
        invitedUids: selectedUids,
      });
      setCreatedResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create Study Group.");
    } finally {
      setSubmitting(false);
    }
  };

  const fullInviteUrl =
    createdResult && typeof window !== "undefined"
      ? `${window.location.origin}${createdResult.invitePath}`
      : createdResult?.invitePath || "";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-5">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b px-6 py-4">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-brand-light px-2.5 py-0.5 text-xs font-extrabold text-brand">
              <Layers className="h-3 w-3" /> Study &amp; Reading Group Creator
            </span>
            <h2 className="mt-1 font-heading text-lg font-extrabold">
              {createdResult ? "Study Group Created!" : "Create a New Study Group"}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              if (createdResult) onCreated(createdResult.hubId);
              onClose();
            }}
            className="rounded-xl border bg-background p-2 text-muted-foreground hover:border-brand"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {createdResult ? (
            <div className="space-y-5 text-center py-4">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600">
                <CheckCircle2 className="h-8 w-8" />
              </div>
              <div>
                <h3 className="font-heading text-xl font-extrabold">{name}</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  {createdResult.enrolledCount} member{createdResult.enrolledCount === 1 ? "" : "s"}{" "}
                  enrolled &amp; notified. Share the invite code or direct join link below:
                </p>
              </div>

              <div className="rounded-2xl border bg-background p-4 space-y-3 text-left">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-muted-foreground">Group Invite Code</span>
                  <span className="rounded-lg bg-brand-light px-3 py-1 font-mono text-sm font-extrabold text-brand">
                    {createdResult.inviteCode}
                  </span>
                </div>
                <div className="flex items-center gap-2 rounded-xl border bg-card p-2">
                  <input
                    readOnly
                    value={fullInviteUrl}
                    className="flex-1 bg-transparent px-2 text-xs font-mono focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(fullInviteUrl);
                      setCopiedLink(true);
                      setTimeout(() => setCopiedLink(false), 2000);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-brand px-3 py-1.5 text-xs font-bold text-white"
                  >
                    {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedLink ? "Copied" : "Copy Link"}
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  onCreated(createdResult.hubId);
                  onClose();
                }}
                className="bg-brand hover:bg-brand-dark transition-colors rounded-xl px-6 py-2.5 text-xs font-extrabold text-white"
              >
                Open Study Group Room →
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-bold">Group Name *</label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g., JAMB Science 300+ Reading Club"
                    className="mt-1 w-full rounded-xl border bg-background px-3.5 py-2.5 text-xs focus:outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold">Primary Subject / Focus *</label>
                  <input
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="e.g., Physics & Chemistry, WAEC English, CSC 300L"
                    className="mt-1 w-full rounded-xl border bg-background px-3.5 py-2.5 text-xs focus:outline-none focus:border-brand"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold">Description &amp; Study Goals</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe what members will study together, weekly reading pace, and CBT goals..."
                  className="mt-1 w-full rounded-xl border bg-background p-3 text-xs focus:outline-none focus:border-brand"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="text-xs font-bold">Group Format</label>
                  <select
                    value={groupType}
                    onChange={(e) =>
                      setGroupType(e.target.value as "study_group" | "reading_group" | "cohort")
                    }
                    className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs font-semibold focus:outline-none focus:border-brand"
                  >
                    <option value="study_group">Study Group</option>
                    <option value="reading_group">Reading Group</option>
                    <option value="cohort">Guided Cohort</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold">Target Learner Stage</label>
                  <select
                    value={targetStage}
                    onChange={(e) => setTargetStage(e.target.value as StudyGroupTargetStage)}
                    className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs font-semibold focus:outline-none focus:border-brand"
                  >
                    <option value="all">All Stages</option>
                    <option value="jss">Junior Secondary (JSS)</option>
                    <option value="ss">Senior Secondary (SS / JAMB)</option>
                    <option value="undergraduate">Higher Institution</option>
                    <option value="graduate">Graduates / Professionals</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold">Host / Sponsor Name (Optional)</label>
                  <input
                    value={organizationName}
                    onChange={(e) => setOrganizationName(e.target.value)}
                    placeholder="e.g., Foundation / School Name"
                    className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                  />
                </div>
              </div>

              {/* Access Control Mode */}
              <div className="space-y-2">
                <label className="text-xs font-bold">Access &amp; Membership Policy</label>
                <div className="grid gap-2 sm:grid-cols-2">
                  {[
                    {
                      id: "open" as const,
                      title: "Open to Everyone",
                      desc: "Public Study Group — any student can discover and join in 1 click.",
                      icon: Globe,
                    },
                    {
                      id: "sponsor_code" as const,
                      title: "Sponsor Code Gated",
                      desc: "Private — only learners with linked Sponsor Code(s) or invite link can join.",
                      icon: KeyRound,
                    },
                    {
                      id: "sponsor_beneficiaries" as const,
                      title: "Sponsor Beneficiaries",
                      desc: "Private — auto-add all or selected beneficiaries who redeemed your code(s).",
                      icon: Users,
                    },
                    {
                      id: "invite_only" as const,
                      title: "Private Invite Link Only",
                      desc: "Hidden cohort — members join only via your invite link or direct add.",
                      icon: Lock,
                    },
                  ].map((opt) => {
                    const Icon = opt.icon;
                    const active = accessMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setAccessMode(opt.id)}
                        className={`flex items-start gap-2.5 rounded-2xl border p-3 text-left transition ${
                          active
                            ? "border-brand bg-brand-light/40"
                            : "bg-background hover:border-brand/40"
                        }`}
                      >
                        <Icon className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
                        <div>
                          <p className="text-xs font-extrabold">{opt.title}</p>
                          <p className="text-xs text-muted-foreground">{opt.desc}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Sponsor Code / Beneficiary Controls */}
              {(accessMode === "sponsor_code" || accessMode === "sponsor_beneficiaries") && (
                <div className="rounded-2xl border border-brand/30 bg-brand-light p-4 space-y-3">
                  <p className="text-xs font-extrabold text-brand">
                    Sponsor Code &amp; Beneficiary Settings
                  </p>
                  {availableCodes.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {availableCodes.map((sc) => {
                        const active = selectedSponsorCodes.includes(sc.code);
                        return (
                          <button
                            key={sc.code}
                            type="button"
                            onClick={() => {
                              const next = active
                                ? selectedSponsorCodes.filter((c) => c !== sc.code)
                                : [...selectedSponsorCodes, sc.code];
                              setSelectedSponsorCodes(next);
                              void loadInvitees(next);
                            }}
                            className={`rounded-full border px-2.5 py-1 text-xs font-bold transition ${
                              active
                                ? "border-brand bg-brand text-white"
                                : "bg-card text-muted-foreground hover:border-brand"
                            }`}
                          >
                            {sc.code} ({sc.usedCount} redeemed)
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <input
                    value={sponsorCodesInput}
                    onChange={(e) => setSponsorCodesInput(e.target.value)}
                    placeholder="Or type Sponsor Code(s) separated by commas (e.g., MTN2026, STEM50)..."
                    className="w-full rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                  />
                  {accessMode === "sponsor_beneficiaries" && (
                    <label className="flex items-center gap-2 text-xs font-semibold">
                      <input
                        type="checkbox"
                        checked={autoEnrollAllBeneficiaries}
                        onChange={(e) => setAutoEnrollAllBeneficiaries(e.target.checked)}
                        className="accent-brand"
                      />
                      Automatically enroll &amp; notify ALL beneficiaries who redeemed the selected code(s)
                    </label>
                  )}
                </div>
              )}

              {/* Parent / Institution Auto-Enroll Checkboxes */}
              {ownerRole === "parent" && (
                <label className="flex items-center gap-2 rounded-2xl border bg-background px-4 py-3 text-xs font-semibold">
                  <input
                    type="checkbox"
                    checked={autoEnrollChildren}
                    onChange={(e) => setAutoEnrollChildren(e.target.checked)}
                    className="accent-brand"
                  />
                  Automatically enroll all my linked children in this Family Study Circle
                </label>
              )}

              {ownerRole === "institution" && (
                <label className="flex items-center gap-2 rounded-2xl border bg-background px-4 py-3 text-xs font-semibold">
                  <input
                    type="checkbox"
                    checked={autoEnrollClass}
                    onChange={(e) => setAutoEnrollClass(e.target.checked)}
                    className="accent-brand"
                  />
                  Automatically enroll &amp; notify my active school students
                </label>
              )}

              {/* Optional Selected Beneficiaries / Students Picker */}
              {invitees.length > 0 && (
                <div className="rounded-2xl border bg-background p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold">
                      Add Specific Beneficiaries / Learners ({selectedUids.length} selected)
                    </p>
                    {loadingInvitees && <Loader2 className="h-3.5 w-3.5 animate-spin text-brand" />}
                  </div>
                  <div className="max-h-36 space-y-1.5 overflow-y-auto pr-1">
                    {invitees.map((inv) => {
                      const picked = selectedUids.includes(inv.uid);
                      return (
                        <label
                          key={inv.uid}
                          className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border bg-card px-3 py-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={picked}
                              onChange={() =>
                                setSelectedUids((prev) =>
                                  picked ? prev.filter((x) => x !== inv.uid) : [...prev, inv.uid]
                                )
                              }
                              className="accent-brand"
                            />
                            <span className="font-bold truncate">{inv.name}</span>
                            <span className="text-xs text-muted-foreground truncate">
                              {inv.level || inv.email}
                            </span>
                          </div>
                          <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-bold">
                            {inv.tag}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 border-t pt-4">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border bg-background px-4 py-2 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-extrabold text-white disabled:opacity-50"
                >
                  {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Layers className="h-3.5 w-3.5" />}
                  Create Study Group
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
