"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X, Sparkles, ArrowRight } from "lucide-react";
import { useState } from "react";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { useAuth } from "@/components/providers/app-providers";
import { cn } from "@/lib/utils";

const NAV_LINKS = [
  { href: "/#features", label: "Features" },
  { href: "/opportunities", label: "Scholarships" },
  { href: "/mentors", label: "Mentors" },
  { href: "/exam-prep", label: "JAMB/WAEC CBT" },
];

export function PublicNavbar() {
  const pathname = usePathname();
  const { firebaseUser } = useAuth();
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 border-b bg-background/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex items-center gap-2.5 font-heading text-xl font-extrabold tracking-tight">
          <img
            src="/images/logo.png"
            alt="Akeko+ Logo"
            className="h-9 w-9 rounded-xl object-contain"
          />
          <span>
            Akeko<span className="ai-gradient-text">+</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-7 md:flex">
          {NAV_LINKS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "text-sm font-medium transition hover:text-brand",
                pathname === item.href ? "text-brand" : "text-muted-foreground"
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          <ThemeToggle />
          {firebaseUser ? (
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 rounded-full bg-brand px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-dark"
            >
              Open Workspace <ArrowRight className="h-4 w-4" />
            </Link>
          ) : (
            <>
              <Link
                href="/sign-in"
                className="rounded-lg px-4 py-2 text-sm font-semibold text-foreground transition hover:bg-muted"
              >
                Sign In
              </Link>
              <Link
                href="/sign-up"
                className="ai-gradient-bg inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-sm font-semibold text-white shadow-md shadow-cyan-500/20 transition hover:opacity-95"
              >
                <Sparkles className="h-3.5 w-3.5" /> Start Free
              </Link>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 md:hidden">
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border bg-card"
            aria-label="Toggle Menu"
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t bg-card px-4 py-4 md:hidden">
          <div className="flex flex-col gap-3">
            {NAV_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className="rounded-lg px-3 py-2 text-sm font-medium text-foreground hover:bg-muted"
              >
                {item.label}
              </Link>
            ))}
            <div className="mt-2 flex gap-2 border-t pt-3">
              <Link
                href={firebaseUser ? "/dashboard" : "/sign-in"}
                onClick={() => setOpen(false)}
                className="flex-1 rounded-lg border px-4 py-2.5 text-center text-sm font-semibold"
              >
                {firebaseUser ? "Dashboard" : "Sign In"}
              </Link>
              <Link
                href="/sign-up"
                onClick={() => setOpen(false)}
                className="ai-gradient-bg flex-1 rounded-lg px-4 py-2.5 text-center text-sm font-semibold text-white"
              >
                Start Free
              </Link>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
