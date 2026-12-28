"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  getRedirectResult,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
} from "firebase/auth";
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { User, Lock, ArrowRight, UserPlus } from "lucide-react";
import {
  callCloudFunction,
  getFirebaseAuth,
  getFirebaseDb,
  googleProvider,
} from "@/lib/firebase/client";
import { getRegistrationCompleteness } from "@/config/experience-tracks";
import type { AkekoUser } from "@/types/models";

const POPUP_FALLBACK_CODES = new Set([
  "auth/popup-blocked",
  "auth/operation-not-supported-in-this-environment",
  "auth/cancelled-popup-request",
]);

function getFirebaseErrorCode(err: unknown): string {
  if (typeof err === "object" && err !== null && "code" in err) {
    return String((err as { code?: unknown }).code || "");
  }
  return "";
}

function formatGoogleAuthError(err: unknown): string {
  const code = getFirebaseErrorCode(err);
  switch (code) {
    case "auth/popup-closed-by-user":
      return "Google sign-in popup was closed before finishing. Click Continue with Google to try again.";
    case "auth/unauthorized-domain":
      return "This domain is not yet authorized for Google Sign-In in Firebase Authentication settings.";
    case "auth/network-request-failed":
      return "Network error while contacting Google Sign-In. Check your internet connection and try again.";
    case "auth/account-exists-with-different-credential":
      return "An account already exists with this email using a different sign-in method. Sign in with your email and password.";
    default:
      return err instanceof Error ? err.message : "Google Sign-In failed. Please try again.";
  }
}

function SignInContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawRedirect = searchParams.get("redirect") || "";
  const safeRedirect =
    rawRedirect.startsWith("/") && !rawRedirect.startsWith("//") && !rawRedirect.startsWith("/sign-")
      ? rawRedirect
      : "";
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const routeAfterSignIn = useCallback(async (uid: string, fallbackName?: string | null, fallbackEmail?: string | null) => {
    try {
      const db = getFirebaseDb();
      const userRef = doc(db, "users", uid);
      const snap = await getDoc(userRef);

      if (!snap.exists()) {
        // Brand-new Google user signing in directly -> let them choose Account Type & complete profile
        await setDoc(
          userRef,
          {
            fullName: fallbackName || "",
            displayName: fallbackName || "",
            email: fallbackEmail || "",
            roleSelectedAtSignup: false,
            onboardingCompleted: false,
            profileCompleted: false,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        router.push("/onboarding?source=google&chooseRole=1");
        return;
      }

      const data = snap.data() || {};
      const role = String(data.role || "").toLowerCase();
      if (!role) {
        router.push("/onboarding?source=google&chooseRole=1");
        return;
      }
      if (
        data.onboardingCompleted === false &&
        role !== "student" &&
        !["admin", "super_admin", "superadmin", "owner"].includes(role)
      ) {
        router.push(`/onboarding?role=${encodeURIComponent(role)}`);
        return;
      }
      if (role === "parent" || role === "institution_admin" || role === "teacher" || role === "sponsor") {
        router.push(safeRedirect || "/dashboard");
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
    router.push(safeRedirect || "/dashboard");
  }, [router, safeRedirect]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const result = await getRedirectResult(getFirebaseAuth());
        if (active && result?.user) {
          setGoogleLoading(true);
          await routeAfterSignIn(result.user.uid, result.user.displayName, result.user.email);
        }
      } catch (err: unknown) {
        if (active) {
          setError(formatGoogleAuthError(err));
        }
      } finally {
        if (active) setGoogleLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [routeAfterSignIn]);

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
    setResetNotice(null);
    setGoogleLoading(true);
    try {
      const auth = getFirebaseAuth();
      const cred = await signInWithPopup(auth, googleProvider);
      await routeAfterSignIn(cred.user.uid, cred.user.displayName, cred.user.email);
    } catch (err: unknown) {
      const code = getFirebaseErrorCode(err);
      if (POPUP_FALLBACK_CODES.has(code)) {
        try {
          await signInWithRedirect(getFirebaseAuth(), googleProvider);
          return;
        } catch (redirectErr: unknown) {
          setError(formatGoogleAuthError(redirectErr));
          return;
        }
      }
      setError(formatGoogleAuthError(err));
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    setError(null);
    setResetNotice(null);
    const raw = identifier.trim();
    if (!raw || !raw.includes("@")) {
      setError("Enter your account email address above first, then click Forgot password.");
      return;
    }
    setResetting(true);
    try {
      await sendPasswordResetEmail(getFirebaseAuth(), raw);
      setResetNotice(
        `Password reset instructions have been sent to ${raw}. Check your inbox and spam folder.`
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not send password reset email. Verify the email address and try again."
      );
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Editorial Left Pane */}
      <div className="hidden flex-col justify-between bg-[#09101a] p-12 text-[#eef2f7] lg:flex">
        <Link href="/" className="inline-flex items-center gap-3 font-heading text-2xl font-bold text-[#eef2f7]">
          <img
            src="/images/logo.png"
            alt="Akeko+"
            width={40}
            height={40}
            className="h-10 w-10 rounded-lg object-contain"
          />
          <span>
            Akeko<span className="text-[#58b4ff]">+</span>
          </span>
        </Link>

        <div className="max-w-md space-y-4">
          <h1 className="font-heading text-4xl font-bold leading-tight text-[#eef2f7]">
            Sign in to your study and exam portal.
          </h1>
          <p className="text-base leading-relaxed text-[#9fb0c7]">
            Continue timed CBT mocks, multilingual tutoring, study schedules, and ATS CV drafts across web and Android.
          </p>
        </div>

        <p className="text-xs text-[#9fb0c7]">
          © {new Date().getFullYear()} Akeko+ by ImpactTech Solutions
        </p>
      </div>

      {/* Sign In Form */}
      <div className="flex items-center justify-center bg-background px-6 py-12">
        <div className="w-full max-w-md space-y-6">
          <div>
            <Link
              href="/"
              className="mb-6 inline-flex items-center gap-2 font-heading text-xl font-bold lg:hidden"
            >
              <img
                src="/images/logo.png"
                alt="Akeko+"
                width={32}
                height={32}
                className="h-8 w-8 rounded-lg object-contain"
              />
              <span>
                Akeko<span className="text-brand dark:text-[#58b4ff]">+</span>
              </span>
            </Link>
            <h2 className="font-heading text-3xl font-bold tracking-tight text-foreground">
              Sign in to Akeko+
            </h2>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-700/30 bg-red-50 px-4 py-3 text-sm font-medium text-[#b91c1c] dark:border-red-400/30 dark:bg-red-950/40 dark:text-[#fca5a5]"
            >
              {error}
            </div>
          )}

          {resetNotice && (
            <div
              role="status"
              className="rounded-lg border border-emerald-600/30 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-950/40 dark:text-emerald-200"
            >
              {resetNotice}
            </div>
          )}

          <form onSubmit={handleSignIn} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="signin-identifier" className="block text-sm font-semibold text-foreground">
                Email address or student / child username
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  id="signin-identifier"
                  type="text"
                  required
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="you@email.com or amina.qac"
                  className="min-h-[44px] w-full rounded-lg border bg-card py-2.5 pl-10 pr-4 text-base text-foreground focus:border-brand"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="signin-password" className="block text-sm font-semibold text-foreground">
                  Password or PIN
                </label>
                <button
                  type="button"
                  disabled={resetting}
                  onClick={() => void handleForgotPassword()}
                  className="text-xs font-semibold text-brand hover:underline disabled:opacity-60 dark:text-[#58b4ff]"
                >
                  {resetting ? "Sending..." : "Forgot password?"}
                </button>
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  id="signin-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="min-h-[44px] w-full rounded-lg border bg-card py-2.5 pl-10 pr-4 text-base text-foreground focus:border-brand"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || googleLoading}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-brand py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-dark disabled:opacity-60"
            >
              {submitting ? "Signing in..." : "Sign In"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t" />
            <span className="mx-3 text-xs font-medium text-muted-foreground">or</span>
            <div className="flex-grow border-t" />
          </div>

          <button
            type="button"
            disabled={submitting || googleLoading}
            onClick={() => void handleGoogleSignIn()}
            className="flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-lg border bg-card px-4 py-3 text-sm font-semibold text-foreground transition-colors hover:bg-muted disabled:opacity-60"
          >
            {googleLoading ? "Connecting to Google..." : "Continue with Google"}
          </button>

          <div className="rounded-xl bg-muted p-4 text-center">
            <Link
              href="/sign-up"
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border bg-card py-2.5 text-sm font-semibold text-brand transition-colors hover:bg-brand-light dark:text-[#58b4ff]"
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

export default function SignInPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-brand border-t-transparent" />
        </div>
      }
    >
      <SignInContent />
    </Suspense>
  );
}
