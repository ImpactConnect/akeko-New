"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createUserWithEmailAndPassword,
  getRedirectResult,
  signInWithPopup,
  signInWithRedirect,
  updateProfile,
} from "firebase/auth";
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import {
  Mail,
  Lock,
  User,
  ArrowRight,
  GraduationCap,
  Briefcase,
  Users,
  Building2,
  ShieldCheck,
  CheckCircle2,
  Bot,
  Database,
  Scale,
  X,
  FileCheck2,
  LogIn,
} from "lucide-react";
import { getFirebaseAuth, getFirebaseDb, googleProvider } from "@/lib/firebase/client";
import type { UserRole } from "@/types/models";

const ACCOUNT_ROLES: Array<{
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

const PENDING_GOOGLE_SIGNUP_ROLE_KEY = "akeko_pending_google_signup_role";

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
      return "Google sign-up popup was closed before finishing. Click Continue with Google to try again.";
    case "auth/unauthorized-domain":
      return "This domain is not yet authorized for Google Sign-In in Firebase Authentication settings.";
    case "auth/network-request-failed":
      return "Network error while contacting Google Sign-In. Check your internet connection and try again.";
    case "auth/account-exists-with-different-credential":
      return "An account already exists with this email using a different sign-in method. Sign in instead.";
    default:
      return err instanceof Error ? err.message : "Google Sign-Up failed. Please try again.";
  }
}

export default function SignUpPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRole>("student");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  // Mandatory Privacy & AI Policy popup state
  const [policyModalOpen, setPolicyModalOpen] = useState(false);
  const [policyReadAndAgreed, setPolicyReadAndAgreed] = useState(false);
  const [pendingAction, setPendingAction] = useState<"email" | "google" | null>(null);

  const destinationAfterSignup = (_selectedRole: UserRole) => "/dashboard";

  const selectedRoleLabel =
    ACCOUNT_ROLES.find((r) => r.id === role)?.label || "Student";

  const completeGoogleSignUpUser = useCallback(
    async (
      user: { uid: string; displayName: string | null; email: string | null },
      selectedRole: UserRole
    ) => {
      const db = getFirebaseDb();
      const userRef = doc(db, "users", user.uid);
      const snap = await getDoc(userRef);
      const existing = snap.data();

      // If this Google account already completed onboarding, route directly to their portal
      if (snap.exists() && existing?.onboardingCompleted === true && existing?.role) {
        router.push(destinationAfterSignup(existing.role as UserRole));
        return;
      }

      // New or incomplete account: honor the Account Type selected on this sign-up screen
      await setDoc(
        userRef,
        {
          fullName: existing?.fullName || user.displayName || "",
          displayName: user.displayName || "",
          email: user.email || "",
          role: selectedRole,
          isSponsor: selectedRole === "sponsor",
          roleSelectedAtSignup: true,
          onboardingCompleted: false,
          profileCompleted: false,
          policyAccepted: true,
          policyVersion: "ndpr-ai-2026-v1",
          policyAcceptedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      router.push(`/onboarding?role=${encodeURIComponent(selectedRole)}&source=google`);
    },
    [router]
  );

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const result = await getRedirectResult(getFirebaseAuth());
        if (active && result?.user) {
          setGoogleLoading(true);
          let storedRole: UserRole = "student";
          try {
            const raw = window.sessionStorage.getItem(PENDING_GOOGLE_SIGNUP_ROLE_KEY);
            window.sessionStorage.removeItem(PENDING_GOOGLE_SIGNUP_ROLE_KEY);
            if (raw && ACCOUNT_ROLES.some((r) => r.id === raw)) {
              storedRole = raw as UserRole;
            }
          } catch {
            // sessionStorage unavailable
          }
          await completeGoogleSignUpUser(result.user, storedRole);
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
  }, [completeGoogleSignUpUser]);

  const executeEmailSignUp = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const auth = getFirebaseAuth();
      const db = getFirebaseDb();
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(cred.user, { displayName: fullName.trim() });
      await setDoc(
        doc(db, "users", cred.user.uid),
        {
          fullName: fullName.trim(),
          displayName: fullName.trim(),
          email: email.trim(),
          role,
          isSponsor: role === "sponsor",
          roleSelectedAtSignup: true,
          onboardingCompleted: false,
          profileCompleted: false,
          policyAccepted: true,
          policyVersion: "ndpr-ai-2026-v1",
          policyAcceptedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      router.push(`/onboarding?role=${encodeURIComponent(role)}&source=email`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not create account.");
    } finally {
      setSubmitting(false);
    }
  };

  const executeGoogleSignUp = async () => {
    setError(null);
    setGoogleLoading(true);
    try {
      const auth = getFirebaseAuth();
      const cred = await signInWithPopup(auth, googleProvider);
      await completeGoogleSignUpUser(cred.user, role);
    } catch (err: unknown) {
      const code = getFirebaseErrorCode(err);
      if (POPUP_FALLBACK_CODES.has(code)) {
        try {
          window.sessionStorage.setItem(PENDING_GOOGLE_SIGNUP_ROLE_KEY, role);
        } catch {
          // ignore storage errors
        }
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

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!policyReadAndAgreed) {
      setPendingAction("email");
      setPolicyModalOpen(true);
      return;
    }
    await executeEmailSignUp();
  };

  const handleGoogleClick = async () => {
    if (!policyReadAndAgreed) {
      setPendingAction("google");
      setPolicyModalOpen(true);
      return;
    }
    await executeGoogleSignUp();
  };

  const handleConfirmPolicy = async () => {
    setPolicyReadAndAgreed(true);
    setPolicyModalOpen(false);
    const nextAction = pendingAction;
    setPendingAction(null);

    if (nextAction === "google") {
      await executeGoogleSignUp();
    } else if (nextAction === "email" && fullName.trim() && email.trim() && password.length >= 6) {
      await executeEmailSignUp();
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Editorial Left Pane (matches sign-in layout) */}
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
            Create your adaptive AI learning &amp; portal account.
          </h1>
          <p className="text-base leading-relaxed text-[#9fb0c7]">
            Get personalized 5-language AI tutoring, guided exam preparation, adaptive study schedules, and parent or school management tools across web and Android.
          </p>
        </div>

        <p className="text-xs text-[#9fb0c7]">
          © {new Date().getFullYear()} Akeko+ by ImpactTech Solutions
        </p>
      </div>

      {/* Sign Up Form Pane (matches sign-in layout) */}
      <div className="flex items-center justify-center bg-background px-6 py-10">
        <div className="w-full max-w-md space-y-5">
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
              Create your Akeko+ account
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

          {/* Account Type Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-foreground">
                Choose account type
              </span>
              <span className="rounded-full bg-brand-light px-3 py-0.5 text-xs font-semibold text-brand dark:text-[#58b4ff]">
                {selectedRoleLabel}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {ACCOUNT_ROLES.map((opt) => {
                const Icon = opt.icon;
                const active = role === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRole(opt.id)}
                    className={`flex min-h-[42px] items-center gap-2 rounded-lg border px-3 py-2 text-left transition-colors ${
                      active
                        ? "border-brand bg-brand-light ring-1 ring-brand"
                        : "bg-card hover:border-brand"
                    }`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${active ? "text-brand dark:text-[#58b4ff]" : "text-muted-foreground"}`} />
                    <span className={`truncate text-xs font-semibold ${active ? "text-brand dark:text-[#58b4ff]" : "text-foreground"}`}>
                      {opt.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <form onSubmit={handleSignUp} className="space-y-3.5">
            <div className="space-y-1.5">
              <label htmlFor="signup-fullname" className="block text-sm font-semibold text-foreground">
                {role === "institution_admin" ? "Coordinator or Principal name" : "Full name"}
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  id="signup-fullname"
                  required
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Chidinma Okafor"
                  className="min-h-[44px] w-full rounded-lg border bg-card py-2.5 pl-10 pr-4 text-base text-foreground focus:border-brand"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="signup-email" className="block text-sm font-semibold text-foreground">
                Email address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  id="signup-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@email.com"
                  className="min-h-[44px] w-full rounded-lg border bg-card py-2.5 pl-10 pr-4 text-base text-foreground focus:border-brand"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="signup-password" className="block text-sm font-semibold text-foreground">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  id="signup-password"
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="min-h-[44px] w-full rounded-lg border bg-card py-2.5 pl-10 pr-4 text-base text-foreground focus:border-brand"
                />
              </div>
            </div>

            {/* Mandatory Policy Popup Trigger & Sign-Up Agreement Notice */}
            <div
              className={`rounded-lg border p-3 space-y-2 transition-colors ${
                policyReadAndAgreed
                  ? "border-[#0f766e]/40 bg-[#0f766e]/5 dark:border-[#34d399]/35"
                  : "border-brand/35 bg-brand-light"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  {policyReadAndAgreed ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0f766e] dark:text-[#34d399]" />
                      <span className="text-[#0f766e] dark:text-[#34d399]">
                        Privacy &amp; AI Policy Accepted
                      </span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="h-4 w-4 shrink-0 text-brand dark:text-[#58b4ff]" />
                      <span className="text-foreground">Privacy &amp; AI Data Usage Policy</span>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPendingAction(null);
                    setPolicyModalOpen(true);
                  }}
                  className="min-h-[34px] shrink-0 rounded-lg bg-brand px-3 py-1 text-xs font-semibold text-white hover:bg-brand-dark"
                >
                  {policyReadAndAgreed ? "Review Policy" : "Read Policy"}
                </button>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                By signing up, you confirm that you have read and agreed to the Akeko+{" "}
                <button
                  type="button"
                  onClick={() => {
                    setPendingAction(null);
                    setPolicyModalOpen(true);
                  }}
                  className="font-semibold text-brand underline dark:text-[#58b4ff]"
                >
                  Privacy Policy &amp; AI Data Usage Terms
                </button>{" "}
                (NDPR Compliant).
              </p>
            </div>

            <button
              type="submit"
              disabled={submitting || googleLoading}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-brand py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-dark disabled:opacity-60"
            >
              {submitting
                ? "Creating account..."
                : role === "student"
                  ? "Continue to Education Profile"
                  : "Create Account"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="relative flex items-center py-0.5">
            <div className="flex-grow border-t" />
            <span className="mx-3 text-xs font-medium text-muted-foreground">or</span>
            <div className="flex-grow border-t" />
          </div>

          <button
            type="button"
            disabled={submitting || googleLoading}
            onClick={() => void handleGoogleClick()}
            className="flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-lg border bg-card px-4 py-3 text-sm font-semibold text-foreground transition-colors hover:bg-muted disabled:opacity-60"
          >
            {googleLoading ? "Connecting to Google..." : `Continue with Google as ${selectedRoleLabel}`}
          </button>

          <div className="rounded-xl bg-muted p-4 text-center">
            <Link
              href="/sign-in"
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border bg-card py-2.5 text-sm font-semibold text-brand transition-colors hover:bg-brand-light dark:text-[#58b4ff]"
            >
              <LogIn className="h-4 w-4" />
              Sign In to Existing Account
            </Link>
          </div>
        </div>
      </div>

      {/* Mandatory Privacy & AI Usage Policy Popup Modal */}
      {policyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#09101a]/65 p-4 backdrop-blur-md">
          <div className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-[28px] border border-[#DCE2EA] bg-white shadow-[0_28px_70px_-24px_rgba(17,24,39,0.45)] dark:border-slate-800 dark:bg-[#111b29]">
            <div className="flex items-center justify-between border-b border-[#E6ECF5] bg-[linear-gradient(135deg,#F2F7FF_0%,#EEF4FF_100%)] px-6 py-4 dark:border-slate-800 dark:bg-[linear-gradient(135deg,#0f1929_0%,#131f33_100%)]">
              <div className="flex items-center gap-3">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#E6F7F5] text-[#0F766E] dark:bg-emerald-500/15 dark:text-emerald-300">
                  <ShieldCheck className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="font-heading text-lg font-bold text-[#111827] dark:text-white">
                    Privacy Policy &amp; AI Data Usage
                  </h2>
                  <p className="text-xs font-medium text-[#0F766E] dark:text-emerald-300">
                    NDPR &amp; NDPA 2023 Compliant
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPolicyModalOpen(false);
                  setPendingAction(null);
                }}
                aria-label="Close policy modal"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#DCE2EA] bg-white/90 text-[#586273] transition-colors hover:border-[#0966A6] hover:text-[#111827] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5 text-sm leading-relaxed text-[#374151] dark:text-slate-200">
              <div className="space-y-2 rounded-[20px] border border-[#E4EAF3] bg-[#F8FAFE] p-4 dark:border-slate-800 dark:bg-slate-900/75">
                <p className="flex items-center gap-2 font-heading text-base font-bold text-[#111827] dark:text-white">
                  <Database className="h-4 w-4 text-[#0966A6] dark:text-[#58b4ff]" />
                  What User Information We Collect &amp; Why
                </p>
                <p className="text-sm text-[#586273] dark:text-slate-300">
                  Akeko+ collects your account details (name, email, role), academic profile
                  (education level, class/stream, subjects or university courses, target exams),
                  learning telemetry (CBT practice scores, weakness topics, study schedules), and
                  any study notes or resumes you choose to upload. We collect this strictly to
                  personalize your workspace, track progress, and sync across web and mobile.
                </p>
              </div>

              <div className="space-y-2 rounded-[20px] border border-[#0966A6]/25 bg-[#F2F7FF] p-4 dark:border-[#58b4ff]/25 dark:bg-sky-500/10">
                <p className="flex items-center gap-2 font-heading text-base font-bold text-[#111827] dark:text-white">
                  <Bot className="h-4 w-4 text-[#635BFF] dark:text-indigo-300" />
                  How Akeko+ AI Uses Your Information
                </p>
                <p className="text-sm text-[#586273] dark:text-slate-300">
                  When you use AI Tutor, Exam Prep diagnostics, Study Planner, Career Advisor, or
                  Resume Studio, your relevant academic context, question attempts, uploaded notes,
                  or resume text are processed by our AI engines exclusively to generate tailored
                  explanations, multilingual tutoring, grade forecasts, timetables, career matches,
                  and ATS-optimized CVs.
                </p>
                <ul className="space-y-1.5 pt-1 text-sm text-[#111827] dark:text-slate-100">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0F766E] dark:text-emerald-400" />
                    <span>We never sell student profiles or personal information to third parties.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0F766E] dark:text-emerald-400" />
                    <span>
                      Your private identity, chats, and uploaded documents are not used to train
                      public third-party AI models.
                    </span>
                  </li>
                </ul>
              </div>

              <div className="space-y-2 rounded-[20px] border border-[#E4EAF3] bg-[#F8FAFE] p-4 dark:border-slate-800 dark:bg-slate-900/75">
                <p className="flex items-center gap-2 font-heading text-base font-bold text-[#111827] dark:text-white">
                  <Scale className="h-4 w-4 text-[#0F766E] dark:text-emerald-400" />
                  NDPR &amp; NDPA Rights
                </p>
                <p className="text-sm text-[#586273] dark:text-slate-300">
                  In accordance with the Nigeria Data Protection Regulation (NDPR) and NDPA 2023,
                  you have the right to access, correct, export, or request permanent deletion of
                  your data at any time via Settings or by contacting{" "}
                  <span className="font-semibold text-[#111827] dark:text-white">privacy@akeko.app</span>.
                  Parents and guardians may oversee linked minor accounts.
                </p>
              </div>

              <p className="text-xs text-[#586273] dark:text-slate-400">
                You can review the complete legal document anytime on our{" "}
                <Link
                  href="/privacy"
                  target="_blank"
                  className="font-semibold text-[#0966A6] underline dark:text-[#58b4ff]"
                >
                  Full Privacy Policy &amp; NDPR Compliance page
                </Link>
                .
              </p>
            </div>

            <div className="flex flex-col gap-2.5 border-t border-[#E6ECF5] bg-[#F8FAFE] px-6 py-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-[#0d1524]">
              <p className="text-xs font-medium text-[#586273] dark:text-slate-400">
                Signing up confirms you have read and agreed to this policy.
              </p>
              <button
                type="button"
                onClick={handleConfirmPolicy}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-full bg-[#0966A6] px-6 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#075286]"
              >
                <FileCheck2 className="h-4 w-4" />
                I Have Read &amp; Agree
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
