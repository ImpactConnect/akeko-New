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
  Sparkles,
  ArrowRight,
  Building2,
  Calculator,
  Kanban,
  Mic,
  ShieldCheck,
} from "lucide-react";
import { collection, doc, limit, onSnapshot, query, updateDoc, where } from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase/client";
import { cn } from "@/lib/utils";
import { useAuth } from "@/components/providers/app-providers";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import {
  getCareerDiscoveryNudge,
  getExamTrackProfile,
  getExperienceTrack,
} from "@/config/experience-tracks";

interface NavItemDef {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
}

const ALL_NAV_ITEMS: Record<string, NavItemDef> = {
  "/admin": { href: "/admin", label: "Admin Console", icon: ShieldCheck, badge: "ADMIN" },
  "/parent": { href: "/parent", label: "Parent Portal", icon: Users, badge: "FAMILY" },
  "/institution": { href: "/institution", label: "School Portal", icon: Building2, badge: "SCHOOL" },
  "/dashboard": { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  "/learning": { href: "/learning", label: "Study Planner", icon: BookOpenCheck },
  "/exam-prep": { href: "/exam-prep", label: "Exam Prep CBT", icon: GraduationCap, badge: "CBT" },
  "/tutor": { href: "/tutor", label: "AI Tutor", icon: Bot, badge: "AI" },
  "/resume": { href: "/resume", label: "Resume Studio", icon: FileText },
  "/interview": { href: "/interview", label: "Mock Interview", icon: Mic, badge: "AI" },
  "/applications": { href: "/applications", label: "App Tracker", icon: Kanban },
  "/cgpa": { href: "/cgpa", label: "CGPA Forecaster", icon: Calculator },
  "/career": { href: "/career", label: "Career Advisor", icon: Compass },
  "/opportunities": { href: "/opportunities", label: "Opportunities", icon: Award },
  "/mentorship": { href: "/mentorship", label: "Mentorship", icon: Users },
  "/community": { href: "/community", label: "Community Hubs", icon: MessageSquare },
  "/messages": { href: "/messages", label: "Direct Messages", icon: MessageSquare },
};

const PARENT_NAV_HREFS = [
  "/parent",
  "/opportunities",
  "/mentorship",
  "/community",
  "/messages",
  "/dashboard",
];

const INSTITUTION_NAV_HREFS = [
  "/institution",
  "/exam-prep",
  "/opportunities",
  "/community",
  "/mentorship",
  "/dashboard",
];

const ADMIN_NAV_HREFS = [
  "/admin",
  "/institution",
  "/parent",
  "/exam-prep",
  "/opportunities",
  "/dashboard",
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

  // Live Firestore notification feed (Challenge invites, Scheduled Exams, Admin broadcasts)
  useEffect(() => {
    if (!firebaseUser?.uid) {
      setLiveNotifs([]);
      return;
    }
    const db = getFirebaseDb();
    const q = query(
      collection(db, "notifications"),
      where("userId", "==", firebaseUser.uid),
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

  // Note: Student registration completeness is enforced globally via <CompleteRegistrationDialog /> in AppProviders.

  // Keyboard shortcut Cmd+K / Ctrl+K for Command Search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
      if (e.key === "Escape") {
        setSearchOpen(false);
        setNotifOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const track = useMemo(() => getExperienceTrack(profile), [profile]);
  const careerNudge = useMemo(() => getCareerDiscoveryNudge(profile), [profile]);

  const isParent = profile?.role === "parent";
  const isInstitutionStaff =
    profile?.role === "institution_admin" || profile?.role === "teacher";
  const isPlatformAdmin = profile?.role === "admin";

  const examTrack = useMemo(() => getExamTrackProfile(profile), [profile]);

  const orderedNavItems = useMemo(() => {
    const hrefs = isPlatformAdmin
      ? ADMIN_NAV_HREFS
      : isParent
        ? PARENT_NAV_HREFS
        : isInstitutionStaff
          ? INSTITUTION_NAV_HREFS
          : track.sidebarPriorityHrefs;
    return hrefs
      .map((href) => {
        const base = ALL_NAV_ITEMS[href];
        if (!base) return undefined;
        if (href === "/exam-prep" && !isParent && !isInstitutionStaff && !isPlatformAdmin) {
          return { ...base, label: examTrack.navLabel, badge: examTrack.navBadge };
        }
        return base;
      })
      .filter((item): item is NavItemDef => Boolean(item));
  }, [isPlatformAdmin, isParent, isInstitutionStaff, track, examTrack]);

  const quickResults = orderedNavItems.filter((item) =>
    item.label.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleSignOut = async () => {
    await signOut();
    router.push("/sign-in");
  };

  const primaryItems = orderedNavItems.slice(0, 6);
  const networkItems = orderedNavItems.slice(6);

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {/* Desktop Left Sidebar */}
      <aside
        className={cn(
          "sticky top-0 hidden h-screen flex-col border-r bg-card transition-all duration-200 lg:flex print:hidden",
          collapsed ? "w-[76px]" : "w-[264px]"
        )}
      >
        <div className="flex h-16 items-center justify-between border-b px-4">
          <Link
            href={isParent ? "/parent" : isInstitutionStaff ? "/institution" : "/dashboard"}
            className="flex items-center gap-2.5 overflow-hidden"
          >
            <img
              src="/images/logo.png"
              alt="Akeko+"
              className="h-8 w-8 shrink-0 rounded-lg object-contain"
            />
            {!collapsed && (
              <span className="font-heading text-lg font-extrabold tracking-tight">
                Akeko<span className="ai-gradient-text">+</span>
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        {/* Active Persona / Education Level Track Pill */}
        {!collapsed && isParent ? (
          <div className="mx-3 mt-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                Parent / Guardian Hub
              </span>
              <Link
                href="/parent"
                className="shrink-0 text-[10px] font-semibold text-emerald-700 hover:underline dark:text-emerald-300"
              >
                Children
              </Link>
            </div>
          </div>
        ) : !collapsed && isInstitutionStaff ? (
          <div className="mx-3 mt-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                {profile?.institution || "School Portal"}
              </span>
              <Link
                href="/institution"
                className="shrink-0 text-[10px] font-semibold text-emerald-700 hover:underline dark:text-emerald-300"
              >
                Roster
              </Link>
            </div>
          </div>
        ) : (
          !collapsed &&
          profile?.educationLevel && (
            <div className="mx-3 mt-3 rounded-xl border bg-background px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[11px] font-bold text-brand">{track.badge}</span>
                <Link
                  href="/onboarding"
                  className="shrink-0 text-[10px] font-semibold text-muted-foreground hover:text-brand"
                >
                  Edit
                </Link>
              </div>
            </div>
          )
        )}

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          <div>
            {!collapsed && (
              <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {isParent
                  ? "Family Workspace"
                  : isInstitutionStaff
                    ? "Institution Workspace"
                    : profile?.educationLevel
                      ? `${track.level} Workspace`
                      : "Workspace"}
              </p>
            )}
            <div className="space-y-1">
              {primaryItems.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={collapsed ? item.label : undefined}
                    className={cn(
                      "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition",
                      active
                        ? "bg-brand-light text-brand font-semibold"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground"
                    )}
                  >
                    <Icon className={cn("h-4 w-4 shrink-0", active && "text-brand")} />
                    {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
                    {!collapsed && item.href === "/career" && careerNudge ? (
                      <span className="h-2 w-2 rounded-full bg-amber-500" title={careerNudge.title} />
                    ) : (
                      !collapsed &&
                      item.badge && (
                        <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold text-cyan-600 dark:text-cyan-400">
                          {item.badge}
                        </span>
                      )
                    )}
                  </Link>
                );
              })}
            </div>
          </div>

          <div>
            {!collapsed && (
              <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                More &amp; Network
              </p>
            )}
            <div className="space-y-1">
              {networkItems.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={collapsed ? item.label : undefined}
                    className={cn(
                      "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition",
                      active
                        ? "bg-brand-light text-brand font-semibold"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground"
                    )}
                  >
                    <Icon className={cn("h-4 w-4 shrink-0", active && "text-brand")} />
                    {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
                  </Link>
                );
              })}
            </div>
          </div>
        </nav>

        {/* AI Credits & Settings Footer */}
        <div className="border-t p-3 space-y-2">
          <Link
            href="/credits"
            className={cn(
              "flex items-center gap-2.5 rounded-xl border border-cyan-500/25 bg-cyan-500/10 px-3 py-2.5 transition hover:bg-cyan-500/15",
              collapsed && "justify-center px-2"
            )}
          >
            <Zap className="h-4 w-4 shrink-0 text-cyan-500" />
            {!collapsed && (
              <div className="flex-1 min-w-0">
                <p className="text-xs font-bold text-foreground truncate">
                  {profile?.is_unlimited
                    ? "Unlimited AI Plan"
                    : `${profile?.ai_credits ?? 0} AI Credits`}
                </p>
                <p className="text-[11px] text-muted-foreground">Top up or redeem code</p>
              </div>
            )}
          </Link>

          <div className="flex items-center justify-between gap-1">
            <Link
              href="/settings"
              className={cn(
                "flex flex-1 items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground",
                collapsed && "justify-center px-2"
              )}
            >
              <Settings className="h-4 w-4 shrink-0" />
              {!collapsed && <span>Settings</span>}
            </Link>
            {firebaseUser && !collapsed && (
              <button
                type="button"
                onClick={handleSignOut}
                title="Sign out"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-muted-foreground hover:bg-red-500/10 hover:text-red-500"
              >
                <LogOut className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky Top Command Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b bg-background/85 px-4 backdrop-blur-xl sm:px-6 print:hidden">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border bg-card lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="flex w-52 items-center gap-2.5 rounded-xl border bg-card px-3.5 py-2 text-sm text-muted-foreground transition hover:border-brand/50 sm:w-80"
            >
              <Search className="h-4 w-4 shrink-0" />
              <span className="flex-1 truncate text-left">Search CBT, tutor, scholarships...</span>
              <kbd className="hidden rounded border bg-muted px-1.5 py-0.5 text-[10px] font-semibold sm:inline">
                ⌘K
              </kbd>
            </button>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <Link
              href="/learning"
              className="hidden items-center gap-1.5 rounded-full border bg-card px-3 py-1.5 text-xs font-semibold hover:border-brand/40 sm:flex"
            >
              <Flame className="h-3.5 w-3.5 text-orange-500" />
              <span>Study Planner</span>
            </Link>
            <ThemeToggle />

            {/* Interactive Notification Bell (Challenge Invites + Scheduled Exams + Career Nudge) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border bg-card text-muted-foreground hover:text-foreground"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {(unreadNotifCount > 0 || careerNudge) && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-brand px-1 text-[9px] font-extrabold text-white">
                    {unreadNotifCount > 0 ? unreadNotifCount : "!"}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border bg-card p-4 shadow-2xl z-50 space-y-3">
                  <div className="flex items-center justify-between border-b pb-2">
                    <span className="font-heading text-xs font-extrabold">
                      Notifications {unreadNotifCount > 0 ? `(${unreadNotifCount} new)` : ""}
                    </span>
                    <div className="flex items-center gap-2.5">
                      {unreadNotifCount > 0 && (
                        <button
                          type="button"
                          onClick={() => void markAllNotifsRead()}
                          className="text-[11px] font-bold text-brand hover:underline"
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
                        className={`rounded-xl border p-3 space-y-1.5 ${
                          n.read ? "bg-background/60 opacity-80" : "border-brand/35 bg-brand/5"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-bold text-foreground">{n.title}</p>
                          {!n.read && (
                            <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-brand" />
                          )}
                        </div>
                        <p className="text-[11px] leading-relaxed text-muted-foreground">
                          {n.body}
                        </p>
                        <div className="flex items-center justify-between pt-0.5">
                          {n.route ? (
                            <Link
                              href={n.route}
                              onClick={() => {
                                void markNotifRead(n.id);
                                setNotifOpen(false);
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-brand hover:underline"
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
                              className="text-[10px] font-semibold text-muted-foreground hover:text-foreground"
                            >
                              Mark read
                            </button>
                          )}
                        </div>
                      </div>
                    ))}

                    {careerNudge && (
                      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 space-y-1.5">
                        <p className="flex items-center gap-1.5 text-xs font-bold text-amber-800 dark:text-amber-300">
                          <Sparkles className="h-3.5 w-3.5" /> {careerNudge.title}
                        </p>
                        <p className="text-[11px] leading-relaxed text-foreground">
                          {careerNudge.message}
                        </p>
                        <Link
                          href={careerNudge.href}
                          onClick={() => setNotifOpen(false)}
                          className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline"
                        >
                          {careerNudge.ctaLabel} <ArrowRight className="h-3 w-3" />
                        </Link>
                      </div>
                    )}

                    {liveNotifs.length === 0 && !careerNudge && (
                      <p className="py-4 text-center text-xs text-muted-foreground">
                        You&apos;re all caught up! No pending notifications.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>

            {loading ? (
              <div className="h-9 w-24 animate-pulse rounded-full bg-muted" />
            ) : firebaseUser ? (
              <Link
                href="/settings"
                className="flex items-center gap-2 rounded-full border bg-card py-1 pl-1 pr-3 text-sm font-medium hover:border-brand/40"
              >
                <div className="flex h-7 w-7 items-center justify-center rounded-full bg-brand text-xs font-bold text-white">
                  {(profile?.fullName || "A").charAt(0).toUpperCase()}
                </div>
                <span className="hidden max-w-[120px] truncate sm:inline">
                  {profile?.fullName || "Scholar"}
                </span>
              </Link>
            ) : (
              <Link
                href="/sign-in"
                className="rounded-full bg-brand px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark"
              >
                Sign In
              </Link>
            )}
          </div>
        </header>

        {/* Auth Preview Banner if browsing workspace unauthenticated */}
        {!loading && !firebaseUser && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-brand-light/70 px-4 py-2 text-xs sm:px-6">
            <span className="text-foreground">
              Sign in with your Akeko+ account to unlock your personalized Secondary, Higher
              Education, or Graduate workspace.
            </span>
            <Link href="/sign-in" className="font-bold text-brand underline">
              Sign in or create free account →
            </Link>
          </div>
        )}

        <main className="flex-1 p-4 pb-24 sm:p-6 lg:p-8 lg:pb-8">{children}</main>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 flex w-72 flex-col bg-card p-4 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b pb-3">
              <span className="font-heading text-lg font-extrabold">
                Akeko<span className="ai-gradient-text">+</span>
              </span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-1.5 hover:bg-muted"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 space-y-1 overflow-y-auto">
              {orderedNavItems.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium hover:bg-muted"
                  >
                    <Icon className="h-4 w-4 text-brand" />
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Nav Bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t bg-card/95 py-2 backdrop-blur-lg lg:hidden print:hidden">
        {orderedNavItems.slice(0, 5).map((tab) => {
          const Icon = tab.icon;
          const active = pathname === tab.href;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={cn(
                "flex flex-col items-center gap-0.5 px-2 py-1 text-[10px] font-semibold",
                active ? "text-brand" : "text-muted-foreground"
              )}
            >
              <Icon className="h-5 w-5" />
              <span className="truncate max-w-[60px]">{tab.label.split(" ")[0]}</span>
            </Link>
          );
        })}
      </nav>

      {/* Command Palette Modal (Cmd+K) */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-4 pt-24 backdrop-blur-sm"
          onClick={() => setSearchOpen(false)}
        >
          <div
            className="w-full max-w-lg overflow-hidden rounded-2xl border bg-card shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 border-b px-4 py-3">
              <Search className="h-4 w-4 text-muted-foreground" />
              <input
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Jump to Exams, AI Tutor, Study Planner, Scholarships..."
                className="flex-1 bg-transparent text-sm outline-none"
              />
              <kbd className="rounded border bg-muted px-1.5 py-0.5 text-[10px]">ESC</kbd>
            </div>
            <div className="max-h-72 overflow-y-auto p-2">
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
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm hover:bg-muted"
                  >
                    <Icon className="h-4 w-4 text-brand" />
                    <span className="font-medium">{item.label}</span>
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
