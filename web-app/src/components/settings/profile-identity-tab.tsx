"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, Save } from "lucide-react";
import { COUNTRIES, NIGERIA_STATES } from "@/config/experience-tracks";
import { saveUserProfileSection } from "@/services/profile-web-service";
import type { AkekoUser } from "@/types/models";

interface ProfileIdentityTabProps {
  uid: string;
  email: string;
  profile: AkekoUser | null;
}

const ROLE_LABELS: Record<string, string> = {
  student: "Student",
  parent: "Parent / Guardian",
  institution_admin: "School / Institution Admin",
  teacher: "Teacher / Staff",
  sponsor: "Sponsor / Foundation",
  mentor: "Mentor",
  tutor: "Tutor",
  admin: "Administrator",
};

export function ProfileIdentityTab({
  uid,
  email,
  profile,
}: ProfileIdentityTabProps) {
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [country, setCountry] = useState("");
  const [stateName, setStateName] = useState("");
  const [city, setCity] = useState("");
  const [bio, setBio] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!profile) return;
    setFullName(profile.fullName === "Akeko Scholar" ? "" : profile.fullName || "");
    setPhone(profile.phone || "");
    setCountry(profile.country || "");
    setStateName(profile.state || "");
    setCity(profile.city || "");
    setBio(profile.bio || "");
  }, [profile]);

  const roleKey = String(profile?.role || "student").toLowerCase();
  const isNigeria = country === "Nigeria";

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fullName.trim().length < 2) {
      setFeedback({ type: "err", text: "Enter your full name." });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const isSchoolStaff =
        roleKey === "institution_admin" || roleKey === "teacher";
      await saveUserProfileSection(
        uid,
        {
          fullName: fullName.trim(),
          displayName: fullName.trim(),
          phone: phone.trim(),
          country: country.trim(),
          state: stateName.trim(),
          city: city.trim(),
          bio: bio.trim(),
        },
        isSchoolStaff && profile?.institutionId
          ? {
              institutionId: profile.institutionId,
              phone: phone.trim(),
              country: country.trim(),
              state: stateName.trim(),
              city: city.trim(),
            }
          : undefined
      );
      setFeedback({ type: "ok", text: "Identity details saved." });
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Could not save profile changes.",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSave}
      className="space-y-6 rounded-xl border border-border bg-card p-5 sm:p-6"
    >
      <h2 className="font-heading text-lg font-semibold text-foreground">
        Profile &amp; Identity
      </h2>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="profile-full-name"
            className="mb-1.5 block text-xs font-semibold text-foreground"
          >
            Full Name
          </label>
          <input
            id="profile-full-name"
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="h-11 w-full rounded-lg border border-border bg-background px-3.5 text-sm text-foreground outline-none transition-colors focus:border-brand"
          />
        </div>

        <div>
          <label
            htmlFor="profile-email"
            className="mb-1.5 block text-xs font-semibold text-foreground"
          >
            Email Address
          </label>
          <input
            id="profile-email"
            type="email"
            disabled
            value={email}
            className="h-11 w-full rounded-lg border border-border bg-muted px-3.5 text-sm text-muted-foreground"
          />
        </div>

        <div>
          <label
            htmlFor="profile-phone"
            className="mb-1.5 block text-xs font-semibold text-foreground"
          >
            Phone Number
          </label>
          <input
            id="profile-phone"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="h-11 w-full rounded-lg border border-border bg-background px-3.5 text-sm text-foreground outline-none transition-colors focus:border-brand"
          />
        </div>

        <div>
          <label
            htmlFor="profile-role"
            className="mb-1.5 block text-xs font-semibold text-foreground"
          >
            Account Type
          </label>
          <input
            id="profile-role"
            type="text"
            disabled
            value={ROLE_LABELS[roleKey] || "Student"}
            className="h-11 w-full rounded-lg border border-border bg-muted px-3.5 text-sm text-muted-foreground"
          />
        </div>
      </div>

      <div className="border-t border-border pt-5">
        <h3 className="mb-3 text-sm font-semibold text-foreground">Location</h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label
              htmlFor="profile-country"
              className="mb-1.5 block text-xs font-semibold text-foreground"
            >
              Country
            </label>
            <select
              id="profile-country"
              value={country}
              onChange={(e) => {
                setCountry(e.target.value);
                if (e.target.value !== "Nigeria" && NIGERIA_STATES.includes(stateName)) {
                  setStateName("");
                }
              }}
              className="h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none transition-colors focus:border-brand"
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
            <label
              htmlFor="profile-state"
              className="mb-1.5 block text-xs font-semibold text-foreground"
            >
              State / Region
            </label>
            {isNigeria ? (
              <select
                id="profile-state"
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                className="h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none transition-colors focus:border-brand"
              >
                <option value="">Select state</option>
                {NIGERIA_STATES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id="profile-state"
                type="text"
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                className="h-11 w-full rounded-lg border border-border bg-background px-3.5 text-sm text-foreground outline-none transition-colors focus:border-brand"
              />
            )}
          </div>

          <div>
            <label
              htmlFor="profile-city"
              className="mb-1.5 block text-xs font-semibold text-foreground"
            >
              City
            </label>
            <input
              id="profile-city"
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="h-11 w-full rounded-lg border border-border bg-background px-3.5 text-sm text-foreground outline-none transition-colors focus:border-brand"
            />
          </div>
        </div>
      </div>

      <div>
        <label
          htmlFor="profile-bio"
          className="mb-1.5 block text-xs font-semibold text-foreground"
        >
          Bio
        </label>
        <textarea
          id="profile-bio"
          rows={3}
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          className="w-full rounded-lg border border-border bg-background p-3 text-sm text-foreground outline-none transition-colors focus:border-brand"
        />
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-lg px-3.5 py-2.5 text-xs font-medium ${
            feedback.type === "ok"
              ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              : "bg-red-500/10 text-red-700 dark:text-red-300"
          }`}
        >
          {feedback.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-dark disabled:opacity-60"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          {saving ? "Saving..." : "Save Changes"}
        </button>
      </div>
    </form>
  );
}
