"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { doc, serverTimestamp, setDoc } from "firebase/firestore";
import {
  ArrowRight,
  Award,
  Briefcase,
  Building2,
  CheckCircle2,
  GraduationCap,
  Loader2,
  ShieldCheck,
  Users,
} from "lucide-react";
import { getFirebaseDb } from "@/lib/firebase/client";
import { COUNTRIES, NIGERIA_STATES, SECONDARY_CLASSES } from "@/config/experience-tracks";
import { registerInstitutionAccount } from "@/services/institution-web-service";
import type { AkekoUser, UserRole } from "@/types/models";

interface RoleProfileOnboardingProps {
  uid: string;
  email: string;
  profile: AkekoUser | null;
  initialRole: UserRole | null;
  allowRoleChange: boolean;
  onSelectStudentRole: () => void;
  onComplete?: () => void;
}

const ROLE_OPTIONS: Array<{
  id: UserRole;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "student", label: "Student", icon: GraduationCap },
  { id: "parent", label: "Parent / Guardian", icon: Users },
  { id: "institution_admin", label: "School / Institution", icon: Building2 },
  { id: "sponsor", label: "Sponsor / Foundation", icon: ShieldCheck },
  { id: "mentor", label: "Mentor", icon: Briefcase },
];

export function RoleProfileOnboarding({
  uid,
  email,
  profile,
  initialRole,
  allowRoleChange,
  onSelectStudentRole,
  onComplete,
}: RoleProfileOnboardingProps) {
  const router = useRouter();
  const normalizedInitial =
    initialRole &&
    ["student", "parent", "institution_admin", "teacher", "sponsor", "mentor"].includes(
      String(initialRole).toLowerCase()
    )
      ? (String(initialRole).toLowerCase() as UserRole)
      : null;
  const [role, setRole] = useState<UserRole | null>(normalizedInitial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Shared fields (start empty — zero pre-filled values)
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [country, setCountry] = useState("");
  const [stateName, setStateName] = useState("");
  const [city, setCity] = useState("");

  // Parent fields
  const [relationship, setRelationship] = useState("");
  const [wardCount, setWardCount] = useState("");
  const [preferredLanguage, setPreferredLanguage] = useState("");

  // School / Institution fields
  const [instName, setInstName] = useState("");
  const [instShortCode, setInstShortCode] = useState("");
  const [instType, setInstType] = useState("");
  const [adminTitle, setAdminTitle] = useState("");
  const [estimatedStudents, setEstimatedStudents] = useState("");
  const [initialClassName, setInitialClassName] = useState("");
  const [initialClassLevel, setInitialClassLevel] = useState("");

  // Sponsor fields
  const [orgName, setOrgName] = useState("");
  const [sponsorType, setSponsorType] = useState("");
  const [targetFocus, setTargetFocus] = useState("");
  const [targetCohortSize, setTargetCohortSize] = useState("");

  // Mentor fields
  const [mentorTitle, setMentorTitle] = useState("");
  const [mentorOrg, setMentorOrg] = useState("");
  const [mentorDomain, setMentorDomain] = useState("");
  const [mentorYears, setMentorYears] = useState("");
  const [mentorBio, setMentorBio] = useState("");

  const handleChooseRole = async (chosen: UserRole) => {
    setError(null);
    const db = getFirebaseDb();
    await setDoc(
      doc(db, "users", uid),
      {
        role: chosen,
        isSponsor: chosen === "sponsor",
        roleSelectedAtSignup: true,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    if (chosen === "student") {
      onSelectStudentRole();
      return;
    }
    setRole(chosen);
  };

  const finishAndNavigate = () => {
    onComplete?.();
    router.push("/dashboard");
    router.refresh();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const activeRole = String(role || "").toLowerCase();
    if (!activeRole || activeRole === "student") {
      setError("Please select an account type to continue.");
      return;
    }
    if (fullName.trim().length < 2) {
      setError("Please enter your full name.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const db = getFirebaseDb();
      const userRef = doc(db, "users", uid);

      if (activeRole === "parent") {
        await setDoc(
          userRef,
          {
            fullName: fullName.trim(),
            displayName: fullName.trim(),
            email,
            role: "parent",
            roleSelectedAtSignup: true,
            phone: phone.trim(),
            relationship: relationship || "Parent",
            wardCount: Number(wardCount) || 1,
            preferredLanguage: preferredLanguage || "en",
            country,
            state: stateName,
            city: city.trim(),
            onboardingCompleted: true,
            profileCompleted: true,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        finishAndNavigate();
        return;
      }

      if (activeRole === "institution_admin" || activeRole === "teacher") {
        if (instName.trim().length < 3) {
          setError("Enter your School / Institution name (at least 3 characters).");
          setSaving(false);
          return;
        }
        await setDoc(
          userRef,
          {
            fullName: fullName.trim(),
            displayName: fullName.trim(),
            email,
            role: "institution_admin",
            roleSelectedAtSignup: true,
            phone: phone.trim(),
            country,
            state: stateName,
            city: city.trim(),
            onboardingCompleted: true,
            profileCompleted: true,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        await registerInstitutionAccount({
          name: instName.trim(),
          shortCode: instShortCode.trim() || undefined,
          institutionType: instType || "Secondary School",
          country: country || "Nigeria",
          state: stateName,
          city: city.trim(),
          officialEmail: email,
          phone: phone.trim(),
          adminTitle: adminTitle.trim() || "Principal",
          estimatedStudents: Number(estimatedStudents) || 50,
          initialClassName: initialClassName.trim() || undefined,
          initialClassLevel: initialClassLevel || undefined,
        });
        finishAndNavigate();
        return;
      }

      if (activeRole === "sponsor") {
        if (orgName.trim().length < 2) {
          setError("Enter your Organization or Foundation name.");
          setSaving(false);
          return;
        }
        await setDoc(
          userRef,
          {
            fullName: fullName.trim(),
            displayName: fullName.trim(),
            email,
            role: "sponsor",
            isSponsor: true,
            roleSelectedAtSignup: true,
            organizationName: orgName.trim(),
            sponsorType,
            targetFocus,
            targetCohortSize: Number(targetCohortSize) || 25,
            phone: phone.trim(),
            country,
            state: stateName,
            city: city.trim(),
            onboardingCompleted: true,
            profileCompleted: true,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        finishAndNavigate();
        return;
      }

      if (activeRole === "mentor") {
        await setDoc(
          userRef,
          {
            fullName: fullName.trim(),
            displayName: fullName.trim(),
            email,
            role: "mentor",
            roleSelectedAtSignup: true,
            jobTitle: mentorTitle.trim(),
            organizationName: mentorOrg.trim(),
            expertiseDomain: mentorDomain,
            yearsExperience: Number(mentorYears) || 1,
            bio: mentorBio.trim(),
            phone: phone.trim(),
            country,
            state: stateName,
            city: city.trim(),
            onboardingCompleted: true,
            profileCompleted: true,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        finishAndNavigate();
        return;
      }

      // Safe fallback for any other role so submit never fails silently
      await setDoc(
        userRef,
        {
          fullName: fullName.trim(),
          displayName: fullName.trim(),
          email,
          roleSelectedAtSignup: true,
          phone: phone.trim(),
          country,
          state: stateName,
          city: city.trim(),
          onboardingCompleted: true,
          profileCompleted: true,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      finishAndNavigate();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not complete profile.");
    } finally {
      setSaving(false);
    }
  };

  // Step 0: Account Type Selection (when coming from Sign-In with Google as a brand-new user)
  if (!role || (allowRoleChange && !profile?.roleSelectedAtSignup && !initialRole)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
        <div className="w-full max-w-xl rounded-xl border bg-card p-8 space-y-6">
          <div className="text-center space-y-2">
            <p className="text-xs font-semibold text-brand">
              Account Setup
            </p>
            <h1 className="font-heading text-2xl font-extrabold">
              How will you use Akeko+?
            </h1>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {ROLE_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => void handleChooseRole(opt.id)}
                  className="flex items-center gap-3 rounded-2xl border bg-background p-4 text-left transition hover:border-brand hover:bg-brand/5"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand/15 text-brand">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="text-sm font-bold">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  const roleHeading: Record<string, { badge: string; title: string; icon: React.ComponentType<{ className?: string }> }> = {
    parent: { badge: "Parent / Guardian Profile", title: "Complete Your Family Profile", icon: Users },
    institution_admin: { badge: "School / Institution Setup", title: "Register Your School Workspace", icon: Building2 },
    teacher: { badge: "School / Institution Setup", title: "Complete Staff Profile", icon: Building2 },
    sponsor: { badge: "Sponsor / Foundation Profile", title: "Complete Sponsor Profile", icon: Award },
    mentor: { badge: "Mentor Profile", title: "Complete Your Mentor Profile", icon: Briefcase },
  };
  const meta = roleHeading[role] || roleHeading.parent;
  const HeaderIcon = meta.icon;

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-2xl rounded-xl border bg-card p-6 sm:p-8 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand">
              <HeaderIcon className="h-3.5 w-3.5" /> {meta.badge}
            </p>
            <h1 className="mt-2 font-heading text-2xl font-extrabold">{meta.title}</h1>
          </div>
          {allowRoleChange && (
            <button
              type="button"
              onClick={() => setRole(null)}
              className="rounded-xl border bg-background px-3 py-1.5 text-xs font-bold hover:border-brand"
            >
              Change Account Type
            </button>
          )}
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs font-semibold text-rose-500">
            {error}
          </div>
        )}

        {/* Shared Contact & Location */}
        <div className="grid gap-3 sm:grid-cols-2 text-xs">
          <div>
            <label className="font-bold">
              {role === "institution_admin" ? "Coordinator / Principal Full Name *" : "Full Name *"}
            </label>
            <input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="mt-1 w-full rounded-xl border bg-background px-3 py-2.5 text-sm focus:outline-none focus:border-brand"
            />
          </div>
          <div>
            <label className="font-bold">Phone Number</label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+234 800 000 0000"
              className="mt-1 w-full rounded-xl border bg-background px-3 py-2.5 text-sm focus:outline-none focus:border-brand"
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3 text-xs">
          <div>
            <label className="font-bold">Country</label>
            <select
              required
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="mt-1 w-full rounded-xl border bg-background px-2.5 py-2.5 text-sm"
            >
              <option value="">Select country</option>
              {COUNTRIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="font-bold">State</label>
            {!country || country === "Nigeria" ? (
              <select
                required
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                className="mt-1 w-full rounded-xl border bg-background px-2.5 py-2.5 text-sm"
              >
                <option value="">Select state</option>
                {NIGERIA_STATES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            ) : (
              <input
                required
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                placeholder="State / Province"
                className="mt-1 w-full rounded-xl border bg-background px-3 py-2.5 text-sm focus:outline-none focus:border-brand"
              />
            )}
          </div>
          <div>
            <label className="font-bold">City</label>
            <input
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="e.g. Ikeja"
              className="mt-1 w-full rounded-xl border bg-background px-3 py-2.5 text-sm focus:outline-none focus:border-brand"
            />
          </div>
        </div>

        {/* PARENT SPECIFIC FIELDS */}
        {role === "parent" && (
          <div className="grid gap-3 sm:grid-cols-3 text-xs">
            <div>
              <label className="font-bold">Relationship</label>
              <select
                value={relationship}
                onChange={(e) => setRelationship(e.target.value)}
                className="mt-1 w-full rounded-xl border bg-background px-2.5 py-2.5 text-sm"
              >
                <option value="">Select relationship</option>
                <option value="Mother">Mother</option>
                <option value="Father">Father</option>
                <option value="Guardian">Guardian</option>
              </select>
            </div>
            <div>
              <label className="font-bold">Number of Wards</label>
              <input
                type="number"
                min={1}
                max={15}
                value={wardCount}
                onChange={(e) => setWardCount(e.target.value)}
                placeholder="1"
                className="mt-1 w-full rounded-xl border bg-background px-3 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="font-bold">Preferred Language</label>
              <select
                value={preferredLanguage}
                onChange={(e) => setPreferredLanguage(e.target.value)}
                className="mt-1 w-full rounded-xl border bg-background px-2.5 py-2.5 text-sm"
              >
                <option value="">Select language</option>
                <option value="en">English</option>
                <option value="yo">Yoruba</option>
                <option value="ig">Igbo</option>
                <option value="ha">Hausa</option>
                <option value="pidgin">Nigerian Pidgin</option>
              </select>
            </div>
          </div>
        )}

        {/* SCHOOL / INSTITUTION SPECIFIC FIELDS */}
        {(role === "institution_admin" || role === "teacher") && (
          <div className="space-y-3 rounded-2xl border bg-muted/30 p-4 text-xs">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="font-bold">School / Institution Name *</label>
                <input
                  required
                  value={instName}
                  onChange={(e) => setInstName(e.target.value)}
                  placeholder="e.g. Queens Academy Lagos"
                  className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-sm focus:outline-none focus:border-brand"
                />
              </div>
              <div>
                <label className="font-bold">Short Code</label>
                <input
                  value={instShortCode}
                  onChange={(e) => setInstShortCode(e.target.value.toUpperCase())}
                  placeholder="e.g. QAL"
                  maxLength={5}
                  className="mt-1 w-full rounded-xl border bg-background px-3 py-2 font-mono text-sm uppercase focus:outline-none focus:border-brand"
                />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="font-bold">Institution Type</label>
                <select
                  value={instType}
                  onChange={(e) => setInstType(e.target.value)}
                  className="mt-1 w-full rounded-xl border bg-background px-2.5 py-2 text-sm"
                >
                  <option value="">Select type</option>
                  <option value="Secondary School">Secondary School</option>
                  <option value="University / Faculty">University / Faculty</option>
                  <option value="WAEC/JAMB Tutorial Center">Tutorial Center</option>
                  <option value="Scholarship NGO / Foundation">Scholarship NGO</option>
                </select>
              </div>
              <div>
                <label className="font-bold">Your Official Title</label>
                <input
                  value={adminTitle}
                  onChange={(e) => setAdminTitle(e.target.value)}
                  placeholder="Principal / Coordinator"
                  className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-bold">Estimated Students</label>
                <input
                  type="number"
                  min={5}
                  value={estimatedStudents}
                  onChange={(e) => setEstimatedStudents(e.target.value)}
                  placeholder="50"
                  className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="font-bold">Initial Class Name</label>
                <input
                  value={initialClassName}
                  onChange={(e) => setInitialClassName(e.target.value)}
                  placeholder="e.g. SS3 Science A"
                  className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-bold">Initial Class Level</label>
                <select
                  value={initialClassLevel}
                  onChange={(e) => setInitialClassLevel(e.target.value)}
                  className="mt-1 w-full rounded-xl border bg-background px-2.5 py-2 text-sm"
                >
                  <option value="">Select level</option>
                  {SECONDARY_CLASSES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}

        {/* SPONSOR SPECIFIC FIELDS */}
        {role === "sponsor" && (
          <div className="space-y-3 rounded-2xl border bg-muted/30 p-4 text-xs">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="font-bold">Organization / Foundation Name *</label>
                <input
                  required
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder="e.g. Future Leaders Foundation"
                  className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-sm focus:outline-none focus:border-brand"
                />
              </div>
              <div>
                <label className="font-bold">Sponsor Category</label>
                <select
                  value={sponsorType}
                  onChange={(e) => setSponsorType(e.target.value)}
                  className="mt-1 w-full rounded-xl border bg-background px-2.5 py-2 text-sm"
                >
                  <option value="">Select category</option>
                  <option value="NGO / Scholarship Foundation">NGO / Scholarship Foundation</option>
                  <option value="Corporate CSR">Corporate CSR</option>
                  <option value="Alumni Association">Alumni Association</option>
                  <option value="Individual Philanthropist">Individual Philanthropist</option>
                </select>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="font-bold">Primary Beneficiary Focus</label>
                <select
                  value={targetFocus}
                  onChange={(e) => setTargetFocus(e.target.value)}
                  className="mt-1 w-full rounded-xl border bg-background px-2.5 py-2 text-sm"
                >
                  <option value="">Select focus</option>
                  <option value="WAEC / JAMB Candidates">WAEC / JAMB Candidates</option>
                  <option value="STEM Scholars">STEM Scholars</option>
                  <option value="University Undergraduates">University Undergraduates</option>
                  <option value="All Learners">All Learners</option>
                </select>
              </div>
              <div>
                <label className="font-bold">Target Cohort Size</label>
                <input
                  type="number"
                  min={5}
                  value={targetCohortSize}
                  onChange={(e) => setTargetCohortSize(e.target.value)}
                  placeholder="25"
                  className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-sm"
                />
              </div>
            </div>
          </div>
        )}

        {/* MENTOR SPECIFIC FIELDS */}
        {role === "mentor" && (
          <div className="space-y-3 rounded-2xl border bg-muted/30 p-4 text-xs">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="font-bold">Professional Title *</label>
                <input
                  required
                  value={mentorTitle}
                  onChange={(e) => setMentorTitle(e.target.value)}
                  placeholder="e.g. Senior Software Engineer"
                  className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-bold">Organization / Company</label>
                <input
                  value={mentorOrg}
                  onChange={(e) => setMentorOrg(e.target.value)}
                  placeholder="e.g. Paystack / University of Lagos"
                  className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="font-bold">Expertise Domain</label>
                <select
                  value={mentorDomain}
                  onChange={(e) => setMentorDomain(e.target.value)}
                  className="mt-1 w-full rounded-xl border bg-background px-2.5 py-2 text-sm"
                >
                  <option value="">Select domain</option>
                  <option value="Software & Engineering">Software &amp; Engineering</option>
                  <option value="Medicine & Health">Medicine &amp; Health</option>
                  <option value="Finance & Business">Finance &amp; Business</option>
                  <option value="Law & Policy">Law &amp; Policy</option>
                  <option value="Sciences & Research">Sciences &amp; Research</option>
                  <option value="Design & Creative">Design &amp; Creative</option>
                </select>
              </div>
              <div>
                <label className="font-bold">Years of Experience</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={mentorYears}
                  onChange={(e) => setMentorYears(e.target.value)}
                  placeholder="3"
                  className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="font-bold">Mentorship Bio</label>
              <textarea
                rows={3}
                value={mentorBio}
                onChange={(e) => setMentorBio(e.target.value)}
                placeholder="Briefly describe how you guide students and scholars..."
                className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-sm"
              />
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-brand py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-dark disabled:opacity-50"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <CheckCircle2 className="h-4 w-4" />
          )}
          Complete Profile &amp; Continue
          <ArrowRight className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
