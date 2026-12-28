"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X, ArrowRight } from "lucide-react";
import { useEffect, useState } from "react";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { useAuth } from "@/components/providers/app-providers";
import { cn } from "@/lib/utils";

const NAV_LINKS = [
  { href: "/#features", label: "Platform" },
  { href: "/pricing", label: "Pricing" },
  { href: "/opportunities", label: "Scholarships" },
  { href: "/mentors", label: "Mentors" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" },
];

export function PublicNavbar() {
  const pathname = usePathname();
  const { firebaseUser } = useAuth();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={cn(
        "sticky top-0 z-50 border-b transition-colors duration-200",
        scrolled
          ? "border-[#DCE2EA] bg-white/90 shadow-xs backdrop-blur-md dark:border-slate-800 dark:bg-[#111827]/90"
          : "border-[#DCE2EA]/70 bg-white/95 backdrop-blur-sm dark:border-slate-800/70 dark:bg-[#111827]/95"
      )}
    >
      <div className="mx-auto flex h-16 max-w-[1360px] items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="flex items-center gap-2.5 font-heading text-xl font-bold tracking-tight text-[#111827] dark:text-white"
        >
          <img
            src="/images/logo.png"
            alt="Akeko+"
            width={36}
            height={36}
            className="h-9 w-9 rounded-lg object-contain"
          />
          <span>
            Akeko<span className="text-[#0966A6] dark:text-[#58b4ff]">+</span>
          </span>
        </Link>

        <nav aria-label="Primary" className="hidden items-center gap-6 xl:gap-7 lg:flex">
          {NAV_LINKS.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-[44px] items-center text-sm font-medium transition-colors hover:text-[#0966A6] dark:hover:text-[#58b4ff]",
                  active
                    ? "font-semibold text-[#0966A6] dark:text-[#58b4ff]"
                    : "text-[#586273] dark:text-slate-300"
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden items-center gap-3 lg:flex">
          <ThemeToggle />
          {firebaseUser ? (
            <Link
              href="/dashboard"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#0966A6] px-5 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#075286]"
            >
              Open Workspace <ArrowRight className="h-4 w-4" />
            </Link>
          ) : (
            <>
              <Link
                href="/sign-in"
                className="inline-flex min-h-[44px] items-center rounded-full px-4 py-2 text-sm font-semibold text-[#111827] transition-colors hover:bg-[#F5F7FB] dark:text-slate-100 dark:hover:bg-slate-800"
              >
                Sign In
              </Link>
              <Link
                href="/sign-up"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#0966A6] px-5 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#075286]"
              >
                Open Workspace <ArrowRight className="h-4 w-4" />
              </Link>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 lg:hidden">
          <ThemeToggle />
          <Link
            href={firebaseUser ? "/dashboard" : "/sign-up"}
            className="inline-flex min-h-[44px] items-center rounded-full bg-[#0966A6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#075286]"
          >
            Workspace
          </Link>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#DCE2EA] bg-white text-[#111827] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            aria-label="Toggle Menu"
            aria-expanded={open}
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-[#DCE2EA] bg-white px-4 py-4 dark:border-slate-800 dark:bg-[#111827] lg:hidden">
          <nav aria-label="Mobile" className="flex flex-col gap-1">
            {NAV_LINKS.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setOpen(false)}
                  className={cn(
                    "flex min-h-[44px] items-center rounded-xl px-3.5 py-2 text-sm font-medium hover:bg-[#F5F7FB] dark:hover:bg-slate-800",
                    active
                      ? "bg-[#EAF3FB] font-semibold text-[#0966A6] dark:bg-sky-500/15 dark:text-[#58b4ff]"
                      : "text-[#111827] dark:text-slate-100"
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
            <div className="mt-3 flex gap-2.5 pt-3">
              <Link
                href={firebaseUser ? "/dashboard" : "/sign-in"}
                onClick={() => setOpen(false)}
                className="flex min-h-[44px] flex-1 items-center justify-center rounded-full border border-[#DCE2EA] px-4 py-2.5 text-sm font-semibold text-[#111827] dark:border-slate-700 dark:text-slate-100"
              >
                {firebaseUser ? "Dashboard" : "Sign In"}
              </Link>
              <Link
                href={firebaseUser ? "/dashboard" : "/sign-up"}
                onClick={() => setOpen(false)}
                className="flex min-h-[44px] flex-1 items-center justify-center rounded-full bg-[#0966A6] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#075286]"
              >
                Open Workspace
              </Link>
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
