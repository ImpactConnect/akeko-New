"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useEffect, useMemo } from "react";
import {
  LayoutDashboard,
  Bot,
  GraduationCap,
  FileText,
  Compass,
  BookOpenCheck,
  Award,
  Users,
  MessageSquare,
  Zap,
  Settings,
  Search,
  Bell,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Flame,
  Menu,
  X,
  ArrowRight,
  Building2,
  Calculator,
  Mic,
  ShieldCheck,
  Monitor,
  ClipboardList,
  KeyRound,
  Megaphone,
  Target,
  Gamepad2,
} from "lucide-react";
import { collection, doc, limit, onSnapshot, orderBy, query, updateDoc, where } from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase/client";
import { cn } from "@/lib/utils";
import { useAuth } from "@/components/providers/app-providers";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import {
  getCareerDiscoveryNudge,
  getExamTrackProfile,
  getExperienceTrack,
} from "@/config/experience-tracks";

type NavGroup = "core" | "career" | "community";

interface NavItemDef {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
  group: NavGroup;
  /** True = essential for mobile users; False = desktop-focused studio */
  mobileEssential: boolean;
}

const ALL_NAV_ITEMS: Record<string, NavItemDef> = {
  "/dashboard": {
    href: "/dashboard",
    label: "Dashboard & Reports",
    icon: LayoutDashboard,
    group: "core",
    mobileEssential: true,
  },
  // Parent Standalone Screens
  "/parent/children": {
    href: "/parent/children",
    label: "My Children",
    icon: Users,
    group: "core",
    mobileEssential: true,
  },
  "/parent/curriculum": {
    href: "/parent/curriculum",
    label: "Curriculum Setup",
    icon: BookOpenCheck,
    group: "core",
    mobileEssential: true,
  },
  "/parent/goals": {
    href: "/parent/goals",
    label: "Exams & Study Goals",
    icon: Target,
    group: "core",
    mobileEssential: true,
  },
  "/parent/guardrails": {
    href: "/parent/guardrails",
    label: "Guardrails & Credits",
    icon: ShieldCheck,
    group: "core",
    mobileEssential: true,
  },
  // School Standalone Screens
  "/institution/students": {
    href: "/institution/students",
    label: "Students Roster",
    icon: Users,
    group: "core",
    mobileEssential: true,
  },
  "/institution/classes": {
    href: "/institution/classes",
    label: "Classes & Subjects",
    icon: Building2,
    group: "core",
    mobileEssential: true,
  },
  "/institution/curriculum": {
    href: "/institution/curriculum",
    label: "Curriculum",
    icon: BookOpenCheck,
    group: "core",
    mobileEssential: true,
  },
  "/institution/assignments": {
    href: "/institution/assignments",
    label: "Exams & Assessments",
    icon: ClipboardList,
    group: "core",
    mobileEssential: true,
  },
  // Sponsor Standalone Screens
  "/sponsor/beneficiaries": {
    href: "/sponsor/beneficiaries",
    label: "Beneficiaries",
    icon: Users,
    group: "core",
    mobileEssential: true,
  },
  "/sponsor/curriculum": {
    href: "/sponsor/curriculum",
    label: "Curriculum",
    icon: BookOpenCheck,
    group: "core",
    mobileEssential: true,
  },
  "/sponsor/exams": {
    href: "/sponsor/exams",
    label: "Exams & Assessments",
    icon: ClipboardList,
    group: "core",
    mobileEssential: true,
  },
  "/sponsor/codes": {
    href: "/sponsor/codes",
    label: "Sponsor Codes",
    icon: KeyRound,
    group: "core",
    mobileEssential: true,
  },
  "/sponsor/broadcast": {
    href: "/sponsor/broadcast",
    label: "Broadcasts & Nudges",
    icon: Megaphone,
    group: "core",
    mobileEssential: true,
  },
  "/tutor": {
    href: "/tutor",
    label: "AI Tutor",
    icon: Bot,
    badge: "AI",
    group: "core",
    mobileEssential: true,
  },
  "/learning": {
    href: "/learning",
    label: "Study Planner",
    icon: BookOpenCheck,
    group: "core",
    mobileEssential: true,
  },
  "/exam-prep": {
    href: "/exam-prep",
    label: "Exam Prep CBT",
    icon: GraduationCap,
    badge: "CBT",
    group: "core",
    mobileEssential: true,
  },
  "/weaknesses": {
    href: "/weaknesses",
    label: "Weakness & Strengths",
    icon: Target,
    group: "core",
    mobileEssential: true,
  },
  "/arcade": {
    href: "/arcade",
    label: "Study Arcade",
    icon: Gamepad2,
    badge: "XP",
    group: "core",
    mobileEssential: true,
  },
  "/career": {
    href: "/career",
    label: "Career Advisor",
    icon: Compass,
    group: "career",
    mobileEssential: true,
  },
  "/opportunities": {
    href: "/opportunities",
    label: "Opportunities",
    icon: Award,
    group: "career",
    mobileEssential: true,
  },
  "/cgpa": {
    href: "/cgpa",
    label: "CGPA Forecaster",
    icon: Calculator,
    group: "career",
    mobileEssential: false,
  },
  "/resume": {
    href: "/resume",
    label: "Resume Studio",
    icon: FileText,
    group: "career",
    mobileEssential: false,
  },
  "/interview": {
    href: "/interview",
    label: "Mock Interview",
    icon: Mic,
    badge: "AI",
    group: "career",
    mobileEssential: false,
  },
  "/community": {
    href: "/community",
    label: "Study Groups & Hub",
    icon: Users,
    group: "community",
    mobileEssential: true,
  },
  "/messages": {
    href: "/messages",
    label: "Direct Messages",
    icon: MessageSquare,
    group: "community",
    mobileEssential: false,
  },
};

const PARENT_NAV_HREFS = [
  "/dashboard",
  "/parent/children",
  "/parent/curriculum",
  "/parent/goals",
  "/parent/guardrails",
  "/community",
  "/opportunities",
  "/messages",
];

const INSTITUTION_NAV_HREFS = [
  "/dashboard",
  "/institution/students",
  "/institution/classes",
  "/institution/curriculum",
  "/institution/assignments",
  "/community",
  "/opportunities",
];

const SPONSOR_NAV_HREFS = [
  "/dashboard",
  "/sponsor/beneficiaries",
  "/sponsor/curriculum",
  "/sponsor/exams",
  "/sponsor/codes",
  "/sponsor/broadcast",
  "/community",
  "/opportunities",
  "/messages",
];

interface LiveUserNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  route?: string | null;
  read: boolean;
  createdAtMs: number;
}

export function WorkspaceShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { firebaseUser, profile, loading, signOut } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [liveNotifs, setLiveNotifs] = useState<LiveUserNotification[]>([]);

  // Live Firestore notification feed
  useEffect(() => {
    if (!firebaseUser?.uid) {
      setLiveNotifs([]);
      return;
    }
    const db = getFirebaseDb();
    const q = query(
      collection(db, "notifications"),
      where("userId", "==", firebaseUser.uid),
      orderBy("createdAt", "desc"),
      limit(20)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: LiveUserNotification[] = snap.docs
          .map((d) => {
            const x = d.data() || {};
            const ts = x.createdAt as { toMillis?: () => number } | undefined;
            return {
              id: d.id,
              type: String(x.type || "general"),
              title: String(x.title || "Notification"),
              body: String(x.body || ""),
              route: x.route ? String(x.route) : null,
              read: Boolean(x.read),
              createdAtMs: ts?.toMillis ? ts.toMillis() : 0,
            };
          })
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
        setLiveNotifs(list);
      },
      () => {}
    );
    return () => unsub();
  }, [firebaseUser?.uid]);

  const unreadNotifCount = liveNotifs.filter((n) => !n.read).length;

  const markNotifRead = async (id: string) => {
    try {
      await updateDoc(doc(getFirebaseDb(), "notifications", id), { read: true });
    } catch {}
  };

  const markAllNotifsRead = async () => {
    const unread = liveNotifs.filter((n) => !n.read).slice(0, 15);
    await Promise.all(unread.map((n) => markNotifRead(n.id)));
  };

  // Strict Auth Gate: no unauthenticated user can access any workspace route
  useEffect(() => {
    if (!loading && !firebaseUser) {
      const search = typeof window !== "undefined" ? window.location.search : "";
      const fullPath = `${pathname || ""}${search}`;
      const target =
        fullPath && fullPath.startsWith("/") && !fullPath.startsWith("//")
          ? `?redirect=${encodeURIComponent(fullPath)}`
          : "";
      router.replace(`/sign-in${target}`);
    }
  }, [loading, firebaseUser, pathname, router]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
      if (e.key === "Escape") {
        setSearchOpen(false);
        setNotifOpen(false);
        setMobileOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const track = useMemo(() => getExperienceTrack(profile), [profile]);
  const careerNudge = useMemo(() => getCareerDiscoveryNudge(profile), [profile]);
  const examTrack = useMemo(() => getExamTrackProfile(profile), [profile]);

  const isParent = profile?.role === "parent";
  const isInstitutionStaff =
    profile?.role === "institution_admin" || profile?.role === "teacher";
  const isSponsor = profile?.role === "sponsor";
  const isAdminRole = ["admin", "super_admin", "superadmin", "owner"].includes(
    String(profile?.role || "").toLowerCase()
  );

  // Role-prefix RBAC route guard: prevent accessing another portal role's workspace routes
  useEffect(() => {
    if (loading || !firebaseUser || !profile || isAdminRole) return;
    if ((pathname === "/parent" || pathname.startsWith("/parent/")) && !isParent) {
      router.replace("/dashboard");
    } else if (
      (pathname === "/institution" || pathname.startsWith("/institution/")) &&
      !isInstitutionStaff
    ) {
      router.replace("/dashboard");
    } else if ((pathname === "/sponsor" || pathname.startsWith("/sponsor/")) && !isSponsor) {
      router.replace("/dashboard");
    }
  }, [loading, firebaseUser, profile, isAdminRole, isParent, isInstitutionStaff, isSponsor, pathname, router]);

  const orderedNavItems = useMemo(() => {
    const hrefs = isParent
      ? PARENT_NAV_HREFS
      : isInstitutionStaff
        ? INSTITUTION_NAV_HREFS
        : isSponsor
          ? SPONSOR_NAV_HREFS
          : track.sidebarPriorityHrefs;
    return hrefs
      .map((href) => {
        const base = ALL_NAV_ITEMS[href];
        if (!base) return undefined;
        if (href === "/exam-prep" && !isParent && !isInstitutionStaff && !isSponsor) {
          return { ...base, label: examTrack.navLabel, badge: examTrack.navBadge };
        }
        return base;
      })
      .filter((item): item is NavItemDef => Boolean(item));
  }, [isParent, isInstitutionStaff, isSponsor, track, examTrack]);

  // Redesigned Desktop Sidebar Sections
  const coreItems = useMemo(
    () => orderedNavItems.filter((i) => i.group === "core"),
    [orderedNavItems]
  );
  const careerItems = useMemo(
    () => orderedNavItems.filter((i) => i.group === "career"),
    [orderedNavItems]
  );
  const communityItems = useMemo(
    () => orderedNavItems.filter((i) => i.group === "community"),
    [orderedNavItems]
  );

  // Mobile & Tablet Drawer Sections: essentials first, plus desktop-first studios accessible anywhere
  const mobileNavItems = useMemo(
    () => orderedNavItems.filter((i) => i.mobileEssential),
    [orderedNavItems]
  );
  const studioNavItems = useMemo(
    () => orderedNavItems.filter((i) => !i.mobileEssential),
    [orderedNavItems]
  );

  const quickResults = orderedNavItems.filter((item) =>
    item.label.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleSignOut = async () => {
    await signOut();
    router.push("/sign-in");
  };

  const renderDesktopNavLink = (item: NavItemDef) => {
    const Icon = item.icon;
    const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? "page" : undefined}
        title={collapsed ? item.label : undefined}
        className={cn(
          "group flex min-h-[42px] items-center gap-3 rounded-2xl px-3.5 py-2 text-sm font-medium transition-all",
          active
            ? "bg-[#EAF3FB] font-semibold text-[#0966A6] shadow-[0_6px_16px_-10px_rgba(9,102,166,0.45)] dark:bg-sky-500/15 dark:text-[#58b4ff]"
            : "text-[#586273] hover:bg-[#F2F6FC] hover:text-[#111827] dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white"
        )}
      >
        <Icon className={cn("h-4 w-4 shrink-0 transition-colors", active ? "text-[#0966A6] dark:text-[#58b4ff]" : "group-hover:text-[#111827] dark:group-hover:text-white")} />
        {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
        {!collapsed && item.href === "/career" && careerNudge ? (
          <span className="h-2 w-2 rounded-full bg-[#0f766e] dark:bg-[#34d399]" title={careerNudge.title} />
        ) : (
          !collapsed &&
          item.badge && (
            <span className="rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-bold text-[#0966A6] ring-1 ring-[#0966A6]/15 dark:bg-slate-900 dark:text-[#58b4ff] dark:ring-sky-500/20">
              {item.badge}
            </span>
          )
        )}
      </Link>
    );
  };

  const activeDesktopOnlyRoute =
    orderedNavItems.find(
      (i) => !i.mobileEssential && (pathname === i.href || pathname.startsWith(`${i.href}/`))
    ) || null;

  // Never render protected learning workspace content until authenticated
  if (loading || !firebaseUser) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background text-foreground">
        <img
          src="/images/logo.png"
          alt="Akeko+"
          width={48}
          height={48}
          className="h-12 w-12 rounded-xl object-contain"
        />
        <div className="h-5 w-5 animate-spin rounded-full border-2 border-brand border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="akeko-workspace flex min-h-screen overflow-x-clip bg-[radial-gradient(ellipse_at_88%_0%,rgba(56,189,248,0.09),transparent_44%),radial-gradient(ellipse_at_12%_100%,rgba(99,91,255,0.06),transparent_44%),#F5F7FB] text-[#111827] dark:bg-[radial-gradient(ellipse_at_88%_0%,rgba(56,163,241,0.08),transparent_44%),radial-gradient(ellipse_at_12%_100%,rgba(99,91,255,0.07),transparent_44%),#09101a] dark:text-[#eef2f7]">
      {/* Desktop Left Sidebar */}
      <aside
        className={cn(
          "hidden flex-col border-r border-[#DCE2EA] bg-white/95 backdrop-blur-md transition-[width] duration-200 lg:fixed lg:inset-y-0 lg:left-0 lg:z-40 lg:flex print:hidden dark:border-slate-800/90 dark:bg-[#0d1524]/95",
          collapsed ? "lg:w-[76px]" : "lg:w-[264px]"
        )}
      >
        {/* Brand Header */}
        <div className="flex h-16 items-center justify-between border-b border-[#E6ECF5] px-4 dark:border-slate-800/80">
          <Link
            href="/dashboard"
            className="flex items-center gap-2.5 overflow-hidden"
          >
            <img
              src="/images/logo.png"
              alt="Akeko+"
              width={32}
              height={32}
              className="h-8 w-8 shrink-0 rounded-lg object-contain"
            />
            {!collapsed && (
              <span className="font-heading text-xl font-bold tracking-tight text-[#111827] dark:text-white">
                Akeko<span className="text-[#0966A6] dark:text-[#58b4ff]">+</span>
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[#586273] transition-colors hover:bg-[#F2F6FC] hover:text-[#111827] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        {/* Active Stage / Role Context Card */}
        {!collapsed && isParent ? (
          <div className="mx-3 mt-3 rounded-2xl border border-[#DCE2EA]/80 bg-[#F2F7FF] px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900/80">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-xs font-bold text-[#0F766E] dark:text-[#34d399]">
                Family Oversight
              </span>
              <Link
                href="/parent/children"
                className="shrink-0 text-xs font-semibold text-[#0F766E] hover:underline dark:text-[#34d399]"
              >
                Children
              </Link>
            </div>
          </div>
        ) : !collapsed && isInstitutionStaff ? (
          <div className="mx-3 mt-3 rounded-2xl border border-[#DCE2EA]/80 bg-[#F2F7FF] px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900/80">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-xs font-bold text-[#0F766E] dark:text-[#34d399]">
                {profile?.institution || "School Workspace"}
              </span>
              <Link
                href="/institution/students"
                className="shrink-0 text-xs font-semibold text-[#0F766E] hover:underline dark:text-[#34d399]"
              >
                Roster
              </Link>
            </div>
          </div>
        ) : !collapsed && isSponsor ? (
          <div className="mx-3 mt-3 rounded-2xl border border-[#DCE2EA]/80 bg-[#F2F7FF] px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900/80">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-xs font-bold text-[#0966A6] dark:text-[#58b4ff]">
                {profile?.organizationName || "Sponsor Impact"}
              </span>
              <Link
                href="/sponsor/beneficiaries"
                className="shrink-0 text-xs font-semibold text-[#0966A6] hover:underline dark:text-[#58b4ff]"
              >
                Cohorts
              </Link>
            </div>
          </div>
        ) : (
          !collapsed &&
          profile?.educationLevel && (
            <div className="mx-3 mt-3 rounded-2xl border border-[#DCE2EA]/80 bg-[#F2F7FF] px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900/80">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-bold text-[#0966A6] dark:text-[#58b4ff]">
                  {track.badge}
                </span>
                <Link
                  href="/onboarding"
                  className="shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold text-[#586273] transition-colors hover:bg-white hover:text-[#0966A6] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-[#58b4ff]"
                >
                  Change
                </Link>
              </div>
            </div>
          )
        )}

        {/* Grouped Sidebar Navigation */}
        <nav aria-label="Workspace navigation" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {coreItems.length > 0 && (
            <div className="space-y-1">
              {!collapsed && (
                <p className="mb-1.5 px-3 text-xs font-semibold text-muted-foreground">
                  {isParent
                    ? "Family management"
                    : isInstitutionStaff
                      ? "School management"
                      : isSponsor
                        ? "Sponsor management"
                        : "Core learning"}
                </p>
              )}
              {coreItems.map(renderDesktopNavLink)}
            </div>
          )}

          {careerItems.length > 0 && (
            <div className="space-y-1">
              {!collapsed && (
                <p className="mb-1.5 px-3 text-xs font-semibold text-muted-foreground">
                  Career &amp; growth
                </p>
              )}
              {careerItems.map(renderDesktopNavLink)}
            </div>
          )}

          {communityItems.length > 0 && (
            <div className="space-y-1">
              {!collapsed && (
                <p className="mb-1.5 px-3 text-xs font-semibold text-muted-foreground">
                  Community
                </p>
              )}
              {communityItems.map(renderDesktopNavLink)}
            </div>
          )}
        </nav>

        {/* AI Credits & Account Footer */}
        <div className="space-y-2 border-t border-[#E6ECF5] p-3 dark:border-slate-800/80">
          <Link
            href="/credits"
            aria-current={pathname === "/credits" ? "page" : undefined}
            className={cn(
              "flex min-h-[44px] items-center gap-2.5 rounded-2xl border border-[#DCE2EA]/80 bg-[linear-gradient(135deg,#F2F7FF_0%,#EEF4FF_100%)] px-3.5 py-2 transition-colors hover:border-[#0966A6]/40 dark:border-slate-800 dark:bg-[linear-gradient(135deg,#111d30_0%,#16233a_100%)]",
              collapsed && "justify-center px-2"
            )}
          >
            <Zap className="h-4 w-4 shrink-0 text-[#0966A6] dark:text-[#58b4ff]" />
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-[#111827] tabular-nums dark:text-white">
                  {profile?.is_unlimited
                    ? "Unlimited Plan"
                    : `${Number(profile?.ai_credits ?? 0) + Number(profile?.org_credits ?? 0)} Credits`}
                </p>
              </div>
            )}
          </Link>

          <div className="flex items-center justify-between gap-1">
            <Link
              href="/settings"
              aria-current={pathname === "/settings" ? "page" : undefined}
              className={cn(
                "flex min-h-[42px] flex-1 items-center gap-2.5 rounded-2xl px-3.5 py-2 text-sm font-medium text-[#586273] transition-colors hover:bg-[#F2F6FC] hover:text-[#111827] dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white",
                collapsed && "justify-center px-2",
                pathname === "/settings" && "bg-[#EAF3FB] font-semibold text-[#0966A6] dark:bg-sky-500/15 dark:text-[#58b4ff]"
              )}
            >
              <Settings className="h-4 w-4 shrink-0" />
              {!collapsed && <span>Profile &amp; Settings</span>}
            </Link>
            {firebaseUser && !collapsed && (
              <button
                type="button"
                onClick={handleSignOut}
                title="Sign out"
                aria-label="Sign out"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[#586273] transition-colors hover:bg-red-500/10 hover:text-red-700 dark:text-slate-400 dark:hover:text-red-300"
              >
                <LogOut className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div
        className={cn(
          "flex min-w-0 flex-1 flex-col transition-[padding] duration-200",
          collapsed ? "lg:pl-[76px]" : "lg:pl-[264px]"
        )}
      >
        {/* Sticky Top Command Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-2 border-b border-[#DCE2EA]/80 bg-white/90 px-3 backdrop-blur-md sm:gap-4 sm:px-6 print:hidden dark:border-slate-800/80 dark:bg-[#0d1524]/90">
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#DCE2EA] bg-white lg:hidden dark:border-slate-700 dark:bg-slate-900"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="flex min-h-[42px] w-full min-w-0 max-w-[220px] items-center gap-2 rounded-full border border-[#DCE2EA] bg-[#F8FAFE] px-3 py-2 text-xs text-[#586273] transition-colors hover:border-[#0966A6] hover:bg-white sm:w-80 sm:max-w-none sm:gap-2.5 sm:px-4 sm:text-sm dark:border-slate-700/80 dark:bg-slate-900/90 dark:text-slate-300 dark:hover:border-[#58b4ff]"
            >
              <Search className="h-4 w-4 shrink-0 text-[#0966A6] dark:text-[#58b4ff]" />
              <span className="flex-1 truncate text-left">
                {isParent || isInstitutionStaff || isSponsor
                  ? "Jump to page..."
                  : "Jump to study tool..."}
              </span>
              <kbd className="hidden rounded-full border border-[#DCE2EA] bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-[#586273] sm:inline dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                Cmd+K
              </kbd>
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
            {!isParent && !isInstitutionStaff && !isSponsor && (
              <Link
                href="/learning"
                className="hidden min-h-[42px] items-center gap-1.5 rounded-full border border-[#DCE2EA] bg-[#F8FAFE] px-4 py-1.5 text-xs font-semibold text-[#111827] transition-colors hover:border-[#0966A6] hover:bg-white sm:inline-flex dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-[#58b4ff]"
              >
                <Flame className="h-3.5 w-3.5 text-[#0966A6] dark:text-[#58b4ff]" />
                <span>Study Planner</span>
              </Link>
            )}
            <ThemeToggle />

            {/* Interactive Notification Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                className="relative inline-flex h-11 w-11 items-center justify-center rounded-full border border-[#DCE2EA] bg-white text-[#586273] transition-colors hover:border-[#0966A6] hover:text-[#111827] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-white"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {(unreadNotifCount > 0 || careerNudge) && (
                  <span className="absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#0966A6] px-1 font-mono text-[11px] font-semibold text-white">
                    {unreadNotifCount > 0 ? unreadNotifCount : "!"}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="fixed inset-x-3 top-[4.25rem] z-50 space-y-3 rounded-[24px] border border-[#DCE2EA] bg-white/98 p-4 shadow-[0_24px_60px_-28px_rgba(17,24,39,0.35)] backdrop-blur-md sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2.5 sm:w-96 dark:border-slate-800 dark:bg-[#111b29]/98">
                  <div className="flex items-center justify-between pb-2">
                    <span className="font-heading text-sm font-bold">
                      Notifications {unreadNotifCount > 0 ? `(${unreadNotifCount})` : ""}
                    </span>
                    <div className="flex items-center gap-2.5">
                      {unreadNotifCount > 0 && (
                        <button
                          type="button"
                          onClick={() => void markAllNotifsRead()}
                          className="text-xs font-semibold text-brand hover:underline dark:text-[#58b4ff]"
                        >
                          Mark all read
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setNotifOpen(false)}
                        className="text-xs text-muted-foreground hover:text-foreground"
                      >
                        Close
                      </button>
                    </div>
                  </div>

                  <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
                    {liveNotifs.slice(0, 12).map((n) => (
                      <div
                        key={n.id}
                        className={`space-y-1.5 rounded-lg border p-3 ${
                          n.read ? "bg-background" : "border-brand/40 bg-brand-light"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-semibold text-foreground">{n.title}</p>
                          {!n.read && (
                            <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-brand" />
                          )}
                        </div>
                        <p className="text-xs leading-relaxed text-muted-foreground">
                          {n.body}
                        </p>
                        <div className="flex items-center justify-between pt-0.5">
                          {n.route && n.route.startsWith("/") && !n.route.startsWith("//") ? (
                            <Link
                              href={n.route}
                              onClick={() => {
                                void markNotifRead(n.id);
                                setNotifOpen(false);
                              }}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline dark:text-[#58b4ff]"
                            >
                              {n.type === "exam_challenge"
                                ? "Accept Challenge"
                                : n.type === "scheduled_exam"
                                  ? "Open Exam"
                                  : "Open"}{" "}
                              <ArrowRight className="h-3 w-3" />
                            </Link>
                          ) : (
                            <span />
                          )}
                          {!n.read && (
                            <button
                              type="button"
                              onClick={() => void markNotifRead(n.id)}
                              className="text-xs font-semibold text-muted-foreground hover:text-foreground"
                            >
                              Mark read
                            </button>
                          )}
                        </div>
                      </div>
                    ))}

                    {careerNudge && (
                      <div className="space-y-1.5 rounded-lg border border-brand/30 bg-brand-light p-3">
                        <p className="flex items-center gap-1.5 text-xs font-semibold text-brand dark:text-[#58b4ff]">
                          <Compass className="h-3.5 w-3.5" /> {careerNudge.title}
                        </p>
                        <p className="text-xs leading-relaxed text-foreground">
                          {careerNudge.message}
                        </p>
                        <Link
                          href={careerNudge.href}
                          onClick={() => setNotifOpen(false)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline dark:text-[#58b4ff]"
                        >
                          {careerNudge.ctaLabel} <ArrowRight className="h-3 w-3" />
                        </Link>
                      </div>
                    )}

                    {liveNotifs.length === 0 && !careerNudge && (
                      <p className="py-4 text-center text-xs text-muted-foreground">
                        No pending notifications.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>

            {loading ? (
              <div className="h-11 w-20 rounded-full bg-muted sm:w-24" />
            ) : firebaseUser ? (
              <Link
                href="/settings"
                className="flex min-h-[44px] items-center gap-2 rounded-full border bg-card p-1 text-sm font-medium hover:border-brand sm:pl-1.5 sm:pr-3"
              >
                {profile?.profileImage ? (
                  <img
                    src={profile.profileImage}
                    alt={profile.fullName || "User"}
                    className="h-8 w-8 rounded-full object-cover"
                  />
                ) : (
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand text-xs font-bold text-white">
                    {(profile?.fullName || "A").charAt(0).toUpperCase()}
                  </div>
                )}
                <span className="hidden max-w-[120px] truncate sm:inline">
                  {profile?.fullName || "Scholar"}
                </span>
              </Link>
            ) : (
              <Link
                href="/sign-in"
                className="inline-flex min-h-[44px] items-center rounded-full bg-brand px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark"
              >
                Sign In
              </Link>
            )}
          </div>
        </header>

        {/* Helpful Mobile Hint when opening a Desktop-First Studio on a narrow phone */}
        {activeDesktopOnlyRoute && (
          <div className="flex items-center justify-between gap-3 border-b bg-muted px-4 py-2.5 text-xs text-foreground lg:hidden print:hidden">
            <span className="flex items-center gap-2">
              <Monitor className="h-4 w-4 shrink-0 text-brand dark:text-[#58b4ff]" />
              <span>
                <strong>{activeDesktopOnlyRoute.label}</strong> works best on a wider screen.
              </span>
            </span>
            <Link href="/dashboard" className="shrink-0 font-semibold text-brand underline dark:text-[#58b4ff]">
              Dashboard
            </Link>
          </div>
        )}

        <main className="min-w-0 flex-1 p-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:p-6 sm:pb-[calc(6rem+env(safe-area-inset-bottom))] lg:p-8 lg:pb-8">{children}</main>
      </div>

      {/* Mobile & Tablet Drawer */}
      {mobileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation menu"
          className="fixed inset-0 z-50 flex lg:hidden"
        >
          <div className="fixed inset-0 bg-black/60" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl">
            <div className="mb-3 flex items-center justify-between pb-3">
              <div className="flex items-center gap-2">
                <img
                  src="/images/logo.png"
                  alt="Akeko+"
                  width={28}
                  height={28}
                  className="h-7 w-7 rounded-lg object-contain"
                />
                <span className="font-heading text-lg font-bold">
                  Akeko<span className="text-brand dark:text-[#58b4ff]">+</span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="inline-flex h-11 w-11 items-center justify-center rounded-lg hover:bg-muted"
                aria-label="Close mobile menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {profile?.educationLevel && !isParent && !isInstitutionStaff && (
              <div className="mb-3 rounded-lg bg-muted px-3 py-2">
                <p className="truncate text-xs font-semibold text-brand dark:text-[#58b4ff]">{track.badge}</p>
              </div>
            )}

            <div className="flex-1 space-y-4 overflow-y-auto pr-0.5">
              <div className="space-y-1">
                <p className="mb-1.5 px-3 text-xs font-semibold text-muted-foreground">
                  Core navigation
                </p>
                {mobileNavItems.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      onClick={() => setMobileOpen(false)}
                      className={cn(
                        "flex min-h-[44px] items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                        active
                          ? "bg-brand-light font-semibold text-brand dark:text-[#58b4ff]"
                          : "hover:bg-muted"
                      )}
                    >
                      <Icon className="h-4 w-4 text-brand dark:text-[#58b4ff]" />
                      <span className="flex-1">{item.label}</span>
                      {item.badge && (
                        <span className="rounded bg-muted px-1.5 py-0.5 text-xs font-semibold text-brand dark:text-[#58b4ff]">
                          {item.badge}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>

              {studioNavItems.length > 0 && (
                <div className="space-y-1 border-t pt-3">
                  <p className="mb-1.5 px-3 text-xs font-semibold text-muted-foreground">
                    Studios &amp; tools
                  </p>
                  {studioNavItems.map((item) => {
                    const Icon = item.icon;
                    const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        onClick={() => setMobileOpen(false)}
                        className={cn(
                          "flex min-h-[44px] items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                          active
                            ? "bg-brand-light font-semibold text-brand dark:text-[#58b4ff]"
                            : "hover:bg-muted"
                        )}
                      >
                        <Icon className="h-4 w-4 text-brand dark:text-[#58b4ff]" />
                        <span className="flex-1">{item.label}</span>
                        <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                          Wide
                        </span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="mt-3 space-y-2 border-t pt-3">
              <Link
                href="/credits"
                aria-current={pathname === "/credits" ? "page" : undefined}
                onClick={() => setMobileOpen(false)}
                className="flex min-h-[44px] items-center gap-2.5 rounded-xl border border-[#DCE2EA]/80 bg-[#F2F7FF] px-3 py-2 text-xs font-bold text-[#111827] hover:border-[#0966A6]/40 dark:border-slate-800 dark:bg-slate-900 dark:text-white"
              >
                <Zap className="h-4 w-4 shrink-0 text-[#0966A6] dark:text-[#58b4ff]" />
                <span className="flex-1 truncate tabular-nums">
                  {profile?.is_unlimited
                    ? "Unlimited Plan"
                    : `${Number(profile?.ai_credits ?? 0) + Number(profile?.org_credits ?? 0)} Credits`}
                </span>
                <span className="text-[11px] font-semibold text-[#0966A6] dark:text-[#58b4ff]">
                  Manage
                </span>
              </Link>
              <div className="flex items-center justify-between gap-1">
                <Link
                  href="/settings"
                  aria-current={pathname === "/settings" ? "page" : undefined}
                  onClick={() => setMobileOpen(false)}
                  className="flex min-h-[44px] flex-1 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <Settings className="h-4 w-4" /> Profile &amp; Settings
                </Link>
                {firebaseUser && (
                  <button
                    type="button"
                    onClick={handleSignOut}
                    aria-label="Sign out"
                    className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-red-500/10 hover:text-red-700 dark:hover:text-red-300"
                  >
                    <LogOut className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Nav Bar */}
      <nav aria-label="Bottom navigation" className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t bg-card pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] lg:hidden print:hidden">
        {mobileNavItems.slice(0, 5).map((tab) => {
          const Icon = tab.icon;
          const active = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          const shortLabel =
            tab.href === "/dashboard"
              ? "Home"
              : tab.href === "/exam-prep"
                ? "Exam CBT"
                : tab.href === "/learning"
                  ? "Planner"
                  : tab.href === "/tutor"
                    ? "Tutor"
                    : tab.href === "/community"
                      ? "Groups"
                      : tab.label.split(" ")[0];
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-[44px] min-w-[48px] flex-col items-center justify-center gap-0.5 px-2 py-1 text-xs font-semibold",
                active ? "text-brand dark:text-[#58b4ff]" : "text-muted-foreground"
              )}
            >
              <Icon className="h-5 w-5" />
              <span className="max-w-[68px] truncate">{shortLabel}</span>
            </Link>
          );
        })}
      </nav>

      {/* Command Palette Modal (Cmd+K) */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-[#09101a]/60 px-4 pt-24 backdrop-blur-md"
          onClick={() => setSearchOpen(false)}
        >
          <div
            className="w-full max-w-lg overflow-hidden rounded-[26px] border border-[#DCE2EA] bg-white shadow-[0_28px_70px_-24px_rgba(17,24,39,0.42)] dark:border-slate-800 dark:bg-[#111b29]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 border-b border-[#E6ECF5] px-5 py-3.5 dark:border-slate-800">
              <Search className="h-4 w-4 text-[#0966A6] dark:text-[#58b4ff]" />
              <input
                autoFocus
                aria-label="Search workspace pages"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="flex-1 bg-transparent text-sm text-[#111827] focus-visible:outline-none dark:text-white"
              />
              <kbd className="rounded-full border border-[#DCE2EA] bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-[#586273] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                ESC
              </kbd>
            </div>
            <div className="max-h-72 space-y-1 overflow-y-auto p-2.5">
              {quickResults.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.href}
                    type="button"
                    onClick={() => {
                      setSearchOpen(false);
                      setSearchQuery("");
                      router.push(item.href);
                    }}
                    className="flex min-h-[44px] w-full items-center gap-3 rounded-2xl px-3.5 py-2 text-left text-sm transition-colors hover:bg-[#F2F7FF] dark:hover:bg-slate-800/80"
                  >
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#EAF3FB] text-[#0966A6] dark:bg-sky-500/15 dark:text-[#58b4ff]">
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="font-medium text-[#111827] dark:text-slate-100">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
