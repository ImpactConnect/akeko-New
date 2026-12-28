"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import {
  BadgeCheck,
  Briefcase,
  Building2,
  Camera,
  GraduationCap,
  Loader2,
  Mail,
  MapPin,
  ShieldCheck,
  Trash2,
  Users,
  Zap,
} from "lucide-react";
import type { AkekoUser } from "@/types/models";
import {
  removeProfileAvatar,
  uploadProfileAvatar,
} from "@/services/profile-web-service";

interface ProfileHeroCardProps {
  uid: string;
  profile: AkekoUser | null;
  email: string;
}

function getRoleDisplay(role?: string): {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeClass: string;
} {
  const r = String(role || "student").toLowerCase();
  if (r === "parent") {
    return {
      label: "Parent / Guardian",
      icon: Users,
      badgeClass:
        "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20",
    };
  }
  if (r === "institution_admin") {
    return {
      label: "School Admin",
      icon: Building2,
      badgeClass:
        "bg-teal-500/10 text-teal-700 dark:text-teal-300 border-teal-500/20",
    };
  }
  if (r === "teacher") {
    return {
      label: "Teacher",
      icon: Building2,
      badgeClass:
        "bg-teal-500/10 text-teal-700 dark:text-teal-300 border-teal-500/20",
    };
  }
  if (r === "sponsor") {
    return {
      label: "Sponsor / Foundation",
      icon: ShieldCheck,
      badgeClass:
        "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20",
    };
  }
  if (r === "mentor") {
    return {
      label: "Mentor",
      icon: Briefcase,
      badgeClass:
        "bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/20",
    };
  }
  return {
    label: "Student",
    icon: GraduationCap,
    badgeClass: "bg-brand-light text-brand dark:text-[#58b4ff] border-brand/20",
  };
}

function computeProfileCompleteness(profile: AkekoUser | null): number {
  if (!profile) return 0;
  const r = String(profile.role || "student").toLowerCase();
  const checks: boolean[] = [
    Boolean(profile.fullName?.trim() && profile.fullName !== "Akeko Scholar"),
    Boolean(profile.phone?.trim()),
    Boolean(profile.country?.trim()),
    Boolean(profile.state?.trim() || profile.city?.trim()),
  ];

  if (r === "student") {
    checks.push(Boolean(profile.educationLevel?.trim()));
    const level = (profile.educationLevel || "").toLowerCase();
    if (level.includes("second")) {
      checks.push(Boolean(profile.currentClass?.trim()));
      checks.push(Boolean(profile.currentSubjects?.length));
    } else if (level.includes("grad") && !level.includes("undergrad")) {
      checks.push(Boolean(profile.highestQualification?.trim()));
      checks.push(Boolean(profile.primaryGoal?.trim()));
    } else {
      checks.push(Boolean(profile.institution?.trim()));
      checks.push(Boolean(profile.course?.trim() || profile.discipline?.trim()));
    }
  } else if (r === "parent") {
    checks.push(Boolean(profile.relationship?.trim()));
    checks.push(Boolean(profile.preferredLanguage?.trim()));
  } else if (r === "institution_admin" || r === "teacher") {
    checks.push(Boolean(profile.institution?.trim()));
    checks.push(Boolean(profile.adminTitle?.trim() || profile.institutionType?.trim()));
  } else if (r === "sponsor") {
    checks.push(Boolean(profile.organizationName?.trim()));
    checks.push(Boolean(profile.sponsorType?.trim() || profile.targetFocus?.trim()));
  } else if (r === "mentor") {
    checks.push(Boolean(profile.jobTitle?.trim()));
    checks.push(Boolean(profile.expertiseDomain?.trim()));
    checks.push(Boolean(profile.bio?.trim()));
  }

  const filled = checks.filter(Boolean).length;
  return Math.round((filled / Math.max(checks.length, 1)) * 100);
}

export function ProfileHeroCard({ uid, profile, email }: ProfileHeroCardProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);

  const roleMeta = getRoleDisplay(profile?.role);
  const RoleIcon = roleMeta.icon;
  const locationText = [profile?.city, profile?.state, profile?.country]
    .filter(Boolean)
    .join(", ");
  const completeness = computeProfileCompleteness(profile);
  const displayName = profile?.fullName || "Akeko User";
  const initial = displayName.charAt(0).toUpperCase();
  const isStudent = String(profile?.role || "student").toLowerCase() === "student";

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setAvatarError(null);
    try {
      await uploadProfileAvatar(uid, file);
    } catch (err) {
      setAvatarError(
        err instanceof Error ? err.message : "Could not upload profile photo."
      );
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleRemovePhoto = async () => {
    setRemoving(true);
    setAvatarError(null);
    try {
      await removeProfileAvatar(uid);
    } catch (err) {
      setAvatarError(
        err instanceof Error ? err.message : "Could not remove profile photo."
      );
    } finally {
      setRemoving(false);
    }
  };

  return (
    <section className="rounded-[28px] border border-[#DCE2EA] bg-[radial-gradient(ellipse_at_88%_12%,rgba(56,189,248,0.16),transparent_52%),radial-gradient(ellipse_at_12%_88%,rgba(99,91,255,0.10),transparent_52%),linear-gradient(135deg,#FFFFFF_0%,#F4F8FF_100%)] p-6 shadow-[0_22px_50px_-34px_rgba(17,24,39,0.2)] sm:p-7 dark:border-slate-800 dark:bg-[radial-gradient(ellipse_at_88%_12%,rgba(56,163,241,0.14),transparent_52%),radial-gradient(ellipse_at_12%_88%,rgba(99,91,255,0.12),transparent_52%),linear-gradient(135deg,#111b29_0%,#0f1a2d_100%)]">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <div className="relative shrink-0">
            {profile?.profileImage ? (
              <img
                src={profile.profileImage}
                alt={displayName}
                className="h-20 w-20 rounded-full border-2 border-border object-cover"
              />
            ) : (
              <div className="flex h-20 w-20 items-center justify-center rounded-full bg-brand text-2xl font-bold text-white">
                {initial}
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={handleFileChange}
              className="hidden"
              aria-label="Upload profile photo"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading || removing}
              title="Change photo"
              aria-label="Change photo"
              className="absolute -bottom-1 -right-1 inline-flex h-8 w-8 items-center justify-center rounded-full border border-border bg-card text-foreground shadow-sm transition-colors hover:border-brand hover:text-brand disabled:opacity-60"
            >
              {uploading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Camera className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate font-heading text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                {displayName}
              </h1>
              {profile?.verified && (
                <BadgeCheck
                  className="h-5 w-5 shrink-0 text-brand dark:text-[#58b4ff]"
                  aria-label="Verified account"
                />
              )}
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${roleMeta.badgeClass}`}
              >
                <RoleIcon className="h-3.5 w-3.5" />
                {roleMeta.label}
              </span>
              {isStudent && profile?.educationLevel && (
                <span className="inline-flex items-center rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-foreground">
                  {profile.educationLevel}
                  {profile.currentLevel ? ` · ${profile.currentLevel}` : ""}
                  {profile.currentClass ? ` · ${profile.currentClass}` : ""}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {email && (
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Mail className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{email}</span>
                </span>
              )}
              {locationText && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 shrink-0" />
                  <span>{locationText}</span>
                </span>
              )}
            </div>

            {profile?.profileImage && (
              <button
                type="button"
                onClick={handleRemovePhoto}
                disabled={removing || uploading}
                className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-red-600 dark:hover:text-red-400 disabled:opacity-50"
              >
                {removing ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Trash2 className="h-3 w-3" />
                )}
                Remove photo
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 sm:flex-col sm:items-end">
          <Link
            href="/credits"
            className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-border bg-muted/60 px-3.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-brand hover:bg-brand-light hover:text-brand dark:hover:text-[#58b4ff]"
          >
            <Zap className="h-3.5 w-3.5 text-brand dark:text-[#58b4ff]" />
            <span>
              {profile?.is_unlimited
                ? "Unlimited Plan"
                : `${profile?.ai_credits ?? 0} AI Credits`}
            </span>
          </Link>

          <div className="flex items-center gap-2.5">
            <span className="text-xs font-medium text-muted-foreground tabular-nums">
              Profile {completeness}%
            </span>
            <div className="h-2 w-24 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-brand transition-all duration-300"
                style={{ width: `${completeness}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {avatarError && (
        <p className="mt-3 rounded-lg bg-red-500/10 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300">
          {avatarError}
        </p>
      )}
    </section>
  );
}
