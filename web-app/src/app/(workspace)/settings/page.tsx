"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { doc, serverTimestamp, setDoc } from "firebase/firestore";
import {
  Save,
  CheckCircle2,
  GraduationCap,
  ArrowRight,
  Users,
  Link2,
  Loader2,
  Trash2,
  Building2,
} from "lucide-react";
import { useAuth } from "@/components/providers/app-providers";
import { getFirebaseDb } from "@/lib/firebase/client";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import {
  fetchStudentLinkedParents,
  redeemFamilyCode,
  revokeChildLink,
  type ParentChildLink,
} from "@/services/parent-web-service";
import { joinSchoolByCode } from "@/services/institution-web-service";

export default function SettingsPage() {
  const { firebaseUser, profile } = useAuth();
  const [fullName, setFullName] = useState("");
  const [institution, setInstitution] = useState("");
  const [course, setCourse] = useState("");
  const [bio, setBio] = useState("");
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  // Family & Parent linking state
  const [inviteCode, setInviteCode] = useState("");
  const [linkingParent, setLinkingParent] = useState(false);
  const [linkFeedback, setLinkFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [linkedParents, setLinkedParents] = useState<ParentChildLink[]>([]);
  const [loadingLinks, setLoadingLinks] = useState(false);

  // School / Institution Class Join Code state
  const [schoolCode, setSchoolCode] = useState("");
  const [joiningSchool, setJoiningSchool] = useState(false);
  const [schoolFeedback, setSchoolFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const handleJoinSchoolCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolCode.trim()) return;
    setJoiningSchool(true);
    setSchoolFeedback(null);
    try {
      const res = await joinSchoolByCode(schoolCode.trim());
      setSchoolCode("");
      setSchoolFeedback({
        type: "ok",
        text: `Joined ${res.institutionName}${res.className ? ` (${res.className})` : ""}! School mocks and assignments will now appear on your Dashboard.`,
      });
    } catch (err) {
      setSchoolFeedback({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Invalid class join code. Confirm the code with your teacher.",
      });
    } finally {
      setJoiningSchool(false);
    }
  };

  const loadLinkedParents = useCallback(async () => {
    if (!firebaseUser || profile?.role === "parent") return;
    setLoadingLinks(true);
    try {
      const list = await fetchStudentLinkedParents(firebaseUser.uid);
      setLinkedParents(list);
    } catch {
      setLinkedParents([]);
    } finally {
      setLoadingLinks(false);
    }
  }, [firebaseUser, profile?.role]);

  useEffect(() => {
    void loadLinkedParents();
  }, [loadLinkedParents]);

  const handleRedeemFamilyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteCode.trim()) return;
    setLinkingParent(true);
    setLinkFeedback(null);
    try {
      const res = await redeemFamilyCode(inviteCode.trim());
      setInviteCode("");
      setLinkFeedback({
        type: "ok",
        text: `Linked successfully with ${res.parentName}. They can now monitor your academic readiness and assign study goals.`,
      });
      await loadLinkedParents();
    } catch (err) {
      setLinkFeedback({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Could not link invite code. Check the code and try again.",
      });
    } finally {
      setLinkingParent(false);
    }
  };

  const handleDisconnectParent = async (linkId: string) => {
    try {
      await revokeChildLink(linkId);
      setLinkedParents((prev) => prev.filter((l) => l.id !== linkId));
      setLinkFeedback({ type: "ok", text: "Parent connection removed." });
    } catch (err) {
      setLinkFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Could not disconnect parent link.",
      });
    }
  };

  useEffect(() => {
    if (profile) {
      setFullName(profile.fullName || "");
      setInstitution(profile.institution || "");
      setCourse(profile.course || "");
      setBio(profile.bio || "");
    }
  }, [profile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setSaving(true);
    setSaved(false);
    try {
      await setDoc(
        doc(getFirebaseDb(), "users", firebaseUser.uid),
        {
          fullName: fullName.trim(),
          displayName: fullName.trim(),
          institution: institution.trim(),
          course: course.trim(),
          bio: bio.trim(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      setSaved(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center justify-between rounded-2xl border bg-card p-6">
        <div>
          <h1 className="font-heading text-xl font-extrabold">Profile &amp; Workspace Settings</h1>
          <p className="text-xs text-muted-foreground">
            Changes sync immediately across your Akeko+ Web and Android apps.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">Theme</span>
          <ThemeToggle />
        </div>
      </div>

      {/* Saved Education Level & Personalization Summary */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-card p-6">
        <div className="space-y-1">
          <p className="flex items-center gap-1.5 font-heading text-sm font-extrabold">
            <GraduationCap className="h-4 w-4 text-brand" /> Education Track &amp; Personalization
          </p>
          <p className="text-xs text-muted-foreground">
            {profile?.educationLevel ? (
              <>
                <strong>{profile.educationLevel}</strong>
                {profile.currentClass ? ` · ${profile.currentClass}` : ""}
                {profile.academicStream ? ` (${profile.academicStream})` : ""}
                {profile.currentLevel ? ` · ${profile.currentLevel}` : ""}
                {profile.discipline ? ` · ${profile.discipline}` : ""}
                {profile.specialization ? ` · Specialization: ${profile.specialization}` : ""}
                {profile.careerPathChoice ? ` · Career Path: ${profile.careerPathChoice}` : ""}
              </>
            ) : (
              "Education level not configured yet. Complete onboarding to personalize your workspace."
            )}
          </p>
          {(profile?.city || profile?.state || profile?.country) && (
            <p className="text-[11px] text-muted-foreground">
              Location: {[profile.city, profile.state, profile.country].filter(Boolean).join(", ")}
            </p>
          )}
        </div>
        <Link
          href="/onboarding"
          className="inline-flex items-center gap-1.5 rounded-xl bg-brand-light px-4 py-2 text-xs font-bold text-brand hover:opacity-90"
        >
          Update Education Profile <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {/* Family & Parent Connections */}
      {firebaseUser && (
        <div className="space-y-4 rounded-2xl border bg-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="flex items-center gap-1.5 font-heading text-sm font-extrabold">
                <Users className="h-4 w-4 text-brand" /> Family &amp; Parent Connections
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {profile?.role === "parent"
                  ? "Manage all linked children, study goals, and shared AI credits in your Parent Portal."
                  : "Enter a 24-hour FAM-XXXXX invite code from your parent/guardian so they can track your CBT exam scores and study streaks. Your private messages stay hidden."}
              </p>
            </div>
            {profile?.role === "parent" && (
              <Link
                href="/parent"
                className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white hover:bg-brand-dark"
              >
                Open Parent Portal <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>

          {profile?.role !== "parent" && (
            <>
              <form onSubmit={handleRedeemFamilyCode} className="flex flex-wrap gap-2.5">
                <input
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                  placeholder="Enter code e.g. FAM-7K9Q2"
                  className="min-w-[220px] flex-1 rounded-xl border bg-background px-3.5 py-2.5 font-mono text-sm uppercase outline-none focus:border-brand"
                />
                <button
                  type="submit"
                  disabled={linkingParent || !inviteCode.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2.5 text-xs font-bold text-white hover:bg-brand-dark disabled:opacity-50"
                >
                  {linkingParent ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Link2 className="h-3.5 w-3.5" />
                  )}
                  Link Parent Account
                </button>
              </form>

              {linkFeedback && (
                <p
                  className={`text-xs font-semibold ${
                    linkFeedback.type === "ok" ? "text-emerald-600" : "text-red-500"
                  }`}
                >
                  {linkFeedback.text}
                </p>
              )}

              {loadingLinks ? (
                <p className="text-xs text-muted-foreground">Checking linked parents...</p>
              ) : linkedParents.length > 0 ? (
                <div className="space-y-2 pt-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Connected Parents / Guardians
                  </p>
                  {linkedParents.map((link) => (
                    <div
                      key={link.id}
                      className="flex items-center justify-between gap-3 rounded-xl border bg-background px-3.5 py-2.5"
                    >
                      <div>
                        <p className="text-xs font-bold">{link.parentName}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {link.linkType === "managed" ? "Managed Family Account" : "Linked Parent"}{" "}
                          · Academic progress &amp; goals shared
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDisconnectParent(link.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-2.5 py-1 text-[11px] font-semibold text-red-500 hover:bg-red-500/10"
                      >
                        <Trash2 className="h-3 w-3" />
                        Disconnect
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
            </>
          )}
        </div>
      )}

      {/* School / Institution Class Connection */}
      {firebaseUser && (
        <div className="space-y-4 rounded-2xl border bg-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="flex items-center gap-1.5 font-heading text-sm font-extrabold">
                <Building2 className="h-4 w-4 text-brand" /> School / Institution Class
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {profile?.role === "institution_admin" || profile?.role === "teacher"
                  ? "Manage your school's classes, student rosters, cohort analytics, and CBT mock broadcasts."
                  : profile?.institutionId
                    ? `Connected to ${profile.institution || "your institution"}. Enter a new class code below if you are switching classes.`
                    : "Have a Class Join Code from your school or tutorial center (e.g. QAC-SS3A)? Enter it below to join your class."}
              </p>
            </div>
            {(profile?.role === "institution_admin" || profile?.role === "teacher") && (
              <Link
                href="/institution"
                className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white hover:bg-brand-dark"
              >
                Open School Portal <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>

          {profile?.role !== "institution_admin" && profile?.role !== "teacher" && (
            <>
              <form onSubmit={handleJoinSchoolCode} className="flex flex-wrap gap-2.5">
                <input
                  value={schoolCode}
                  onChange={(e) => setSchoolCode(e.target.value.toUpperCase())}
                  placeholder="Enter class join code e.g. QAC-SS3A"
                  className="min-w-[220px] flex-1 rounded-xl border bg-background px-3.5 py-2.5 font-mono text-sm uppercase outline-none focus:border-brand"
                />
                <button
                  type="submit"
                  disabled={joiningSchool || !schoolCode.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2.5 text-xs font-bold text-white hover:bg-brand-dark disabled:opacity-50"
                >
                  {joiningSchool ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Building2 className="h-3.5 w-3.5" />
                  )}
                  Join School Class
                </button>
              </form>

              {schoolFeedback && (
                <p
                  className={`text-xs font-semibold ${
                    schoolFeedback.type === "ok" ? "text-emerald-600" : "text-red-500"
                  }`}
                >
                  {schoolFeedback.text}
                </p>
              )}
            </>
          )}
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-4 rounded-2xl border bg-card p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="text-xs font-semibold">Full Name</label>
            <input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Your full name"
              className="mt-1 w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm outline-none focus:border-brand"
            />
          </div>
          <div>
            <label className="text-xs font-semibold">Account Role</label>
            <input
              disabled
              value={profile?.role || "student"}
              className="mt-1 w-full rounded-xl border bg-muted px-3.5 py-2.5 text-sm capitalize text-muted-foreground"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="text-xs font-semibold">School / University</label>
            <input
              value={institution}
              onChange={(e) => setInstitution(e.target.value)}
              placeholder="e.g. Ahmadu Bello University, Zaria"
              className="mt-1 w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm outline-none focus:border-brand"
            />
          </div>
          <div>
            <label className="text-xs font-semibold">Course / Major</label>
            <input
              value={course}
              onChange={(e) => setCourse(e.target.value)}
              placeholder="e.g. Computer Science"
              className="mt-1 w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm outline-none focus:border-brand"
            />
          </div>
        </div>

        <div>
          <label className="text-xs font-semibold">Bio</label>
          <textarea
            rows={3}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Tell mentors and peers about your academic and career goals..."
            className="mt-1 w-full rounded-xl border bg-background p-3.5 text-sm outline-none focus:border-brand"
          />
        </div>

        <div className="flex items-center justify-between pt-2">
          {saved ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600">
              <CheckCircle2 className="h-4 w-4" /> Profile saved to Firestore
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">
              {firebaseUser ? `Signed in as ${firebaseUser.email}` : "Sign in to save profile edits"}
            </span>
          )}
          <button
            type="submit"
            disabled={!firebaseUser || saving}
            className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-xs font-bold text-white hover:bg-brand-dark disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </form>
    </div>
  );
}
