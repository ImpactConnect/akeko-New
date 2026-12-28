"use client";

import { Suspense, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Briefcase,
  Building2,
  GraduationCap,
  Link2,
  Loader2,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  User,
  Users,
} from "lucide-react";
import { useAuth } from "@/components/providers/app-providers";
import { ProfileHeroCard } from "@/components/settings/profile-hero-card";
import { ProfileIdentityTab } from "@/components/settings/profile-identity-tab";
import { RoleProfileTab } from "@/components/settings/role-profile-tab";
import { ConnectionsTab } from "@/components/settings/connections-tab";
import { PreferencesTab } from "@/components/settings/preferences-tab";
import { SecurityPrivacyTab } from "@/components/settings/security-privacy-tab";

type SettingsTabId = "identity" | "role" | "connections" | "preferences" | "security";

const VALID_TABS = new Set<SettingsTabId>([
  "identity",
  "role",
  "connections",
  "preferences",
  "security",
]);

function SettingsPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { firebaseUser, profile, loading, signOut } = useAuth();

  const rawTab = (searchParams.get("tab") || "identity").toLowerCase() as SettingsTabId;
  const activeTab: SettingsTabId = VALID_TABS.has(rawTab) ? rawTab : "identity";

  const roleKey = String(profile?.role || "student").toLowerCase();

  const tabs = useMemo(() => {
    const roleTabMeta =
      roleKey === "parent"
        ? { label: "Family Profile", icon: Users }
        : roleKey === "institution_admin" || roleKey === "teacher"
          ? { label: "School Profile", icon: Building2 }
          : roleKey === "sponsor"
            ? { label: "Sponsor Profile", icon: ShieldCheck }
            : roleKey === "mentor"
              ? { label: "Mentor Profile", icon: Briefcase }
              : { label: "Academic Profile", icon: GraduationCap };

    const connectionsLabel =
      roleKey === "student" ? "Connections" : "Workspace Access";

    return [
      { id: "identity" as const, label: "Profile & Identity", icon: User },
      { id: "role" as const, label: roleTabMeta.label, icon: roleTabMeta.icon },
      { id: "connections" as const, label: connectionsLabel, icon: Link2 },
      { id: "preferences" as const, label: "Preferences", icon: SlidersHorizontal },
      { id: "security" as const, label: "Security & Privacy", icon: Shield },
    ];
  }, [roleKey]);

  const selectTab = (tabId: SettingsTabId) => {
    router.replace(`/settings?tab=${tabId}`, { scroll: false });
  };

  if (loading || !firebaseUser) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-brand" />
      </div>
    );
  }

  const email = profile?.email || firebaseUser.email || "";

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <ProfileHeroCard uid={firebaseUser.uid} profile={profile} email={email} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        {/* Section Navigation — horizontal scroll pills on mobile, vertical rail on desktop */}
        <nav
          aria-label="Profile sections"
          className="flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => selectTab(tab.id)}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-[42px] shrink-0 items-center gap-2.5 rounded-lg px-3.5 py-2 text-left text-sm font-medium transition-colors ${
                  active
                    ? "bg-brand-light font-semibold text-brand dark:text-[#58b4ff]"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Active Tab Content */}
        <div className="min-w-0">
          {activeTab === "identity" && (
            <ProfileIdentityTab
              uid={firebaseUser.uid}
              email={email}
              profile={profile}
            />
          )}
          {activeTab === "role" && (
            <RoleProfileTab uid={firebaseUser.uid} profile={profile} />
          )}
          {activeTab === "connections" && (
            <ConnectionsTab uid={firebaseUser.uid} profile={profile} />
          )}
          {activeTab === "preferences" && (
            <PreferencesTab uid={firebaseUser.uid} profile={profile} />
          )}
          {activeTab === "security" && (
            <SecurityPrivacyTab
              firebaseUser={firebaseUser}
              profile={profile}
              onSignOut={signOut}
            />
          )}
        </div>
      </div>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[40vh] items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-brand" />
        </div>
      }
    >
      <SettingsPageInner />
    </Suspense>
  );
}
