"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createUserWithEmailAndPassword,
  signInWithPopup,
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
} from "lucide-react";
import { getFirebaseAuth, getFirebaseDb, googleProvider } from "@/lib/firebase/client";
import type { UserRole } from "@/types/models";

const ACCOUNT_ROLES: Array<{
  id: UserRole;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: "student",
    label: "Student / Learner",
    desc: "Secondary, Tertiary & Graduate tracks",
    icon: GraduationCap,
  },
  {
    id: "parent",
    label: "Parent / Guardian",
    desc: "Monitor & manage 1+ children",
    icon: Users,
  },
  {
    id: "institution_admin",
    label: "School / Institution",
    desc: "Manage classes & student cohorts",
    icon: Building2,
  },
  {
    id: "mentor",
    label: "Industry Mentor",
    desc: "Coach scholars & professionals",
    icon: Briefcase,
  },
];

export default function SignUpPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRole>("student");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const destinationAfterSignup = (selectedRole: UserRole) => {
    if (selectedRole === "student") return "/onboarding";
    if (selectedRole === "parent") return "/parent";
    if (selectedRole === "institution_admin" || selectedRole === "teacher") return "/institution";
    return "/dashboard";
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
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
          onboardingCompleted: role !== "student",
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      router.push(destinationAfterSignup(role));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not create account.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignUp = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const cred = await signInWithPopup(getFirebaseAuth(), googleProvider);
      const db = getFirebaseDb();
      const userRef = doc(db, "users", cred.user.uid);
      const snap = await getDoc(userRef);
      const existing = snap.data();
      const resolvedRole = (existing?.role || role) as UserRole;

      if (resolvedRole === "student") {
        // Always route Google sign-up students to Complete Profile form (with optional invite code)
        await setDoc(
          userRef,
          {
            fullName: existing?.fullName || cred.user.displayName || "",
            displayName: cred.user.displayName || "",
            email: cred.user.email || "",
            role: "student",
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        router.push("/onboarding?source=google");
        return;
      }

      await setDoc(
        userRef,
        {
          fullName: existing?.fullName || cred.user.displayName || "",
          displayName: cred.user.displayName || "",
          email: cred.user.email || "",
          role: resolvedRole,
          onboardingCompleted: true,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      router.push(destinationAfterSignup(resolvedRole));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Google Sign-Up failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-lg rounded-3xl border bg-card p-8 shadow-xl space-y-6">
        <div className="text-center">
          <Link href="/" className="inline-flex items-center gap-2 font-heading text-2xl font-extrabold">
            <img src="/images/logo.png" alt="Akeko+" className="h-9 w-9 rounded-xl" />
            Akeko<span className="ai-gradient-text">+</span>
          </Link>
          <h1 className="mt-4 font-heading text-2xl font-extrabold">Create your free account</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Choose your account type — students personalize their education track next.
          </p>
        </div>

        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-600 dark:text-red-400">
            {error}
          </div>
        )}

        {/* Account Type Selector */}
        <div className="space-y-2">
          <p className="text-xs font-bold text-foreground">I am registering as a:</p>
          <div className="grid grid-cols-2 gap-2.5">
            {ACCOUNT_ROLES.map((opt) => {
              const Icon = opt.icon;
              const active = role === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRole(opt.id)}
                  className={`flex flex-col items-start rounded-2xl border p-3 text-left transition ${
                    active
                      ? "border-brand bg-brand-light/70 ring-1 ring-brand"
                      : "bg-background hover:border-brand/40"
                  }`}
                >
                  <Icon className={`h-4 w-4 ${active ? "text-brand" : "text-muted-foreground"}`} />
                  <p className={`mt-1.5 text-xs font-bold ${active ? "text-brand" : "text-foreground"}`}>
                    {opt.label}
                  </p>
                  <p className="mt-0.5 text-[10px] leading-snug text-muted-foreground">{opt.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          disabled={submitting}
          onClick={handleGoogleSignUp}
          className="flex w-full items-center justify-center rounded-xl border bg-background py-3 text-sm font-semibold hover:border-brand/50 disabled:opacity-50"
        >
          Continue with Google
        </button>

        <div className="relative flex items-center">
          <div className="flex-grow border-t" />
          <span className="mx-3 text-[11px] text-muted-foreground">or register with email</span>
          <div className="flex-grow border-t" />
        </div>

        <form onSubmit={handleSignUp} className="space-y-3.5">
          <div className="relative">
            <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder={
                role === "institution_admin" ? "Coordinator / Principal Full Name" : "Full Name"
              }
              className="w-full rounded-xl border bg-background py-2.5 pl-10 pr-4 text-sm outline-none focus:border-brand"
            />
          </div>

          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email Address"
              className="w-full rounded-xl border bg-background py-2.5 pl-10 pr-4 text-sm outline-none focus:border-brand"
            />
          </div>

          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password (min. 6 characters)"
              className="w-full rounded-xl border bg-background py-2.5 pl-10 pr-4 text-sm outline-none focus:border-brand"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="ai-gradient-bg inline-flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold text-white shadow-md disabled:opacity-50"
          >
            {submitting
              ? "Creating account..."
              : role === "student"
                ? "Continue to Education Profile"
                : "Create Account"}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <p className="text-center text-xs text-muted-foreground">
          Already have an Akeko+ account?{" "}
          <Link href="/sign-in" className="font-bold text-brand hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
