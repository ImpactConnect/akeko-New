"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signInWithEmailAndPassword, signInWithPopup } from "firebase/auth";
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { User, Lock, ArrowRight, Sparkles, UserPlus } from "lucide-react";
import {
  callCloudFunction,
  getFirebaseAuth,
  getFirebaseDb,
  googleProvider,
} from "@/lib/firebase/client";
import { getRegistrationCompleteness } from "@/config/experience-tracks";
import type { AkekoUser } from "@/types/models";

export default function SignInPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const routeAfterSignIn = async (uid: string, fallbackName?: string | null, fallbackEmail?: string | null) => {
    try {
      const db = getFirebaseDb();
      const userRef = doc(db, "users", uid);
      const snap = await getDoc(userRef);

      if (!snap.exists()) {
        // Brand-new Google user signing in directly -> seed base student doc and send to Complete Profile
        await setDoc(
          userRef,
          {
            fullName: fallbackName || "Akeko Scholar",
            displayName: fallbackName || "Akeko Scholar",
            email: fallbackEmail || "",
            role: "student",
            onboardingCompleted: false,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        router.push("/onboarding?source=google");
        return;
      }

      const data = snap.data() || {};
      const role = String(data.role || "student").toLowerCase();
      if (role === "parent") {
        router.push("/parent");
        return;
      }
      if (role === "institution_admin" || role === "teacher") {
        router.push("/institution");
        return;
      }
      if (role === "student") {
        const completeness = getRegistrationCompleteness({
          uid,
          fullName: String(data.fullName || data.displayName || ""),
          email: String(data.email || ""),
          role: "student",
          ai_credits: Number(data.ai_credits || 0),
          ...(data as Partial<AkekoUser>),
        });
        if (!completeness.complete) {
          router.push("/onboarding");
          return;
        }
      }
    } catch {
      // Fallback to dashboard
    }
    router.push("/dashboard");
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const raw = identifier.trim();
    if (!raw) {
      setError("Enter your email address or student/child username.");
      return;
    }

    setSubmitting(true);
    try {
      let emailToUse = raw;
      if (!raw.includes("@")) {
        const resolveFn = callCloudFunction<{ identifier: string }, { ok: boolean; email: string }>(
          "resolveLoginIdentifier"
        );
        const res = await resolveFn({ identifier: raw });
        emailToUse = res.data.email;
      }

      const cred = await signInWithEmailAndPassword(
        getFirebaseAuth(),
        emailToUse.trim(),
        password
      );
      await routeAfterSignIn(cred.user.uid, cred.user.displayName, cred.user.email);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to sign in. Check your email/username and password."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const cred = await signInWithPopup(getFirebaseAuth(), googleProvider);
      await routeAfterSignIn(cred.user.uid, cred.user.displayName, cred.user.email);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Google Sign-In failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Branded Left Showcase */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-[#060a14] p-12 text-white lg:flex">
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-cyan-500/20 blur-3xl" />
        <Link href="/" className="flex items-center gap-3 font-heading text-2xl font-extrabold">
          <img src="/images/logo.png" alt="Akeko+" className="h-10 w-10 rounded-xl" />
          <span>
            Akeko<span className="ai-gradient-text">+</span>
          </span>
        </Link>

        <div className="max-w-md space-y-4">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-xs font-bold text-cyan-300">
            <Sparkles className="h-3.5 w-3.5" /> Students · Parents · Schools · Mentors
          </span>
          <h1 className="font-heading text-4xl font-extrabold leading-tight">
            Sign in to your personalized Akeko+ portal.
          </h1>
          <p className="text-sm leading-relaxed text-slate-300">
            Use your email address or the username provided by your school or parent. Your CBT
            sessions, AI Tutor chats, study goals, and credits sync in real time.
          </p>
        </div>

        <p className="text-xs text-slate-500">
          © {new Date().getFullYear()} Akeko+ AI · ImpactTech Solutions
        </p>
      </div>

      {/* Sign In Form */}
      <div className="flex items-center justify-center bg-background px-6 py-12">
        <div className="w-full max-w-md space-y-6">
          <div>
            <Link
              href="/"
              className="mb-6 inline-flex items-center gap-2 font-heading text-xl font-extrabold lg:hidden"
            >
              <img src="/images/logo.png" alt="Akeko+" className="h-8 w-8 rounded-lg" />
              Akeko<span className="ai-gradient-text">+</span>
            </Link>
            <h2 className="font-heading text-2xl font-extrabold">Sign in to Akeko+</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Welcome back! Sign in with your email, student/child username, or Google account.
            </p>
          </div>

          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs font-medium text-red-600 dark:text-red-400">
              {error}
            </div>
          )}

          <form onSubmit={handleSignIn} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">
                Email Address or Student / Child Username
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="you@email.com or username (e.g. amina.qac)"
                  className="w-full rounded-xl border bg-card py-2.5 pl-10 pr-4 text-sm outline-none focus:border-brand"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">Password / PIN</label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border bg-card py-2.5 pl-10 pr-4 text-sm outline-none focus:border-brand"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand py-3 text-sm font-bold text-white transition hover:bg-brand-dark disabled:opacity-60"
            >
              {submitting ? "Signing in..." : "Sign In"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t" />
            <span className="mx-3 text-xs text-muted-foreground">or</span>
            <div className="flex-grow border-t" />
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={handleGoogleSignIn}
            className="flex w-full items-center justify-center gap-2.5 rounded-xl border bg-card px-4 py-3 text-sm font-semibold transition hover:border-brand/50 hover:bg-muted disabled:opacity-60"
          >
            Continue with Google
          </button>

          {/* Dedicated Option to Create New Account */}
          <div className="rounded-2xl border bg-card p-4 text-center space-y-2.5">
            <p className="text-xs text-muted-foreground">
              New to Akeko+? Register as a Student, Parent, School, or Mentor.
            </p>
            <Link
              href="/sign-up"
              className="ai-gradient-bg inline-flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold text-white shadow-sm hover:opacity-95"
            >
              <UserPlus className="h-4 w-4" />
              Create New Account
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
