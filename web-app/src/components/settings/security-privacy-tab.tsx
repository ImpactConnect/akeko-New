"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  updatePassword,
  type User as FirebaseUser,
} from "firebase/auth";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  KeyRound,
  Loader2,
  LogOut,
  Shield,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { getFirebaseAuth } from "@/lib/firebase/client";
import {
  deleteOwnUserAccount,
  exportUserNdprData,
} from "@/services/profile-web-service";
import type { AkekoUser } from "@/types/models";

interface SecurityPrivacyTabProps {
  firebaseUser: FirebaseUser;
  profile: AkekoUser | null;
  onSignOut: () => Promise<void>;
}

export function SecurityPrivacyTab({
  firebaseUser,
  profile,
  onSignOut,
}: SecurityPrivacyTabProps) {
  const router = useRouter();
  const providerIds = firebaseUser.providerData.map((p) => p.providerId);
  const hasPasswordProvider = providerIds.includes("password");
  const hasGoogleProvider = providerIds.includes("google.com");

  // Password change state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [securityFeedback, setSecurityFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // NDPR export state
  const [exporting, setExporting] = useState(false);
  const [exportFeedback, setExportFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // NDPR delete modal state
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deleteReason, setDeleteReason] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecurityFeedback(null);
    if (newPassword.length < 6) {
      setSecurityFeedback({
        type: "err",
        text: "New password must be at least 6 characters.",
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setSecurityFeedback({
        type: "err",
        text: "New passwords do not match.",
      });
      return;
    }
    if (!firebaseUser.email) {
      setSecurityFeedback({
        type: "err",
        text: "No email address associated with this account.",
      });
      return;
    }

    setUpdatingPassword(true);
    try {
      const credential = EmailAuthProvider.credential(
        firebaseUser.email,
        currentPassword
      );
      await reauthenticateWithCredential(firebaseUser, credential);
      await updatePassword(firebaseUser, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setSecurityFeedback({
        type: "ok",
        text: "Password updated successfully.",
      });
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || "";
      if (
        code === "auth/wrong-password" ||
        code === "auth/invalid-credential"
      ) {
        setSecurityFeedback({
          type: "err",
          text: "Current password is incorrect.",
        });
      } else {
        setSecurityFeedback({
          type: "err",
          text:
            err instanceof Error
              ? err.message
              : "Could not update password.",
        });
      }
    } finally {
      setUpdatingPassword(false);
    }
  };

  const handleSendResetEmail = async () => {
    if (!firebaseUser.email) return;
    setSendingReset(true);
    setSecurityFeedback(null);
    try {
      await sendPasswordResetEmail(getFirebaseAuth(), firebaseUser.email);
      setSecurityFeedback({
        type: "ok",
        text: `Password reset link sent to ${firebaseUser.email}.`,
      });
    } catch (err) {
      setSecurityFeedback({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Could not send password reset email.",
      });
    } finally {
      setSendingReset(false);
    }
  };

  const handleDownloadData = async () => {
    setExporting(true);
    setExportFeedback(null);
    try {
      const payload = await exportUserNdprData(firebaseUser.uid);
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `akeko-ndpr-data-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setExportFeedback({
        type: "ok",
        text: "Your account data export has been downloaded.",
      });
    } catch (err) {
      setExportFeedback({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Could not export your data right now.",
      });
    } finally {
      setExporting(false);
    }
  };

  const handleConfirmDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deleteConfirmText.trim() !== "DELETE") {
      setDeleteError('Type "DELETE" in uppercase to confirm.');
      return;
    }

    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteOwnUserAccount("DELETE", deleteReason.trim() || undefined);
      await onSignOut();
      router.replace("/");
    } catch (err) {
      setDeleteError(
        err instanceof Error
          ? err.message
          : "Account deletion failed. Please try again."
      );
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Plan & Credits Summary */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-card p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-light text-brand dark:text-[#58b4ff]">
            <Zap className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-heading text-base font-semibold text-foreground">
              {profile?.is_unlimited
                ? "Unlimited Plan"
                : `${profile?.ai_credits ?? 0} AI Credits Available`}
            </h2>
            <p className="text-xs text-muted-foreground">
              Billing &amp; AI Credit Balance
            </p>
          </div>
        </div>
        <Link
          href="/credits"
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-border bg-background px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:border-brand hover:text-brand dark:hover:text-[#58b4ff]"
        >
          Manage Credits
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </section>

      {/* Sign-In & Password */}
      <section className="space-y-5 rounded-xl border border-border bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-brand dark:text-[#58b4ff]" />
            <h2 className="font-heading text-lg font-semibold text-foreground">
              Sign-In &amp; Password
            </h2>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {hasGoogleProvider && (
              <span className="rounded-full border border-border bg-muted px-2.5 py-1 text-xs font-medium text-foreground">
                Google Sign-In
              </span>
            )}
            {hasPasswordProvider && (
              <span className="rounded-full border border-border bg-muted px-2.5 py-1 text-xs font-medium text-foreground">
                Email &amp; Password
              </span>
            )}
          </div>
        </div>

        {hasPasswordProvider && (
          <form onSubmit={handleUpdatePassword} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="sec-cur-pass"
                  className="mb-1.5 block text-xs font-semibold text-foreground"
                >
                  Current Password
                </label>
                <input
                  id="sec-cur-pass"
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="h-11 w-full rounded-lg border border-border bg-background px-3.5 text-sm text-foreground outline-none focus:border-brand"
                />
              </div>

              <div>
                <label
                  htmlFor="sec-new-pass"
                  className="mb-1.5 block text-xs font-semibold text-foreground"
                >
                  New Password
                </label>
                <input
                  id="sec-new-pass"
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="h-11 w-full rounded-lg border border-border bg-background px-3.5 text-sm text-foreground outline-none focus:border-brand"
                />
              </div>

              <div>
                <label
                  htmlFor="sec-confirm-pass"
                  className="mb-1.5 block text-xs font-semibold text-foreground"
                >
                  Confirm New Password
                </label>
                <input
                  id="sec-confirm-pass"
                  type="password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="h-11 w-full rounded-lg border border-border bg-background px-3.5 text-sm text-foreground outline-none focus:border-brand"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleSendResetEmail}
                disabled={sendingReset}
                className="text-xs font-semibold text-brand hover:underline dark:text-[#58b4ff] disabled:opacity-50"
              >
                {sendingReset ? "Sending reset email..." : "Send password reset email"}
              </button>

              <button
                type="submit"
                disabled={updatingPassword}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-dark disabled:opacity-60"
              >
                {updatingPassword && <Loader2 className="h-4 w-4 animate-spin" />}
                Update Password
              </button>
            </div>
          </form>
        )}

        {!hasPasswordProvider && firebaseUser.email && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 px-4 py-3">
            <span className="text-sm text-foreground">
              Signed in via Google ({firebaseUser.email})
            </span>
            <button
              type="button"
              onClick={handleSendResetEmail}
              disabled={sendingReset}
              className="rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground hover:border-brand disabled:opacity-50"
            >
              {sendingReset ? "Sending..." : "Set Email Password"}
            </button>
          </div>
        )}

        {securityFeedback && (
          <div
            className={`flex items-center gap-2 rounded-lg px-3.5 py-2.5 text-xs font-medium ${
              securityFeedback.type === "ok"
                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : "bg-red-500/10 text-red-700 dark:text-red-300"
            }`}
          >
            {securityFeedback.type === "ok" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{securityFeedback.text}</span>
          </div>
        )}

        <div className="flex justify-end border-t border-border pt-4">
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-border bg-background px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-700 dark:hover:text-red-300"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </section>

      {/* NDPR Data Privacy & Erasure */}
      <section className="space-y-4 rounded-xl border border-border bg-card p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-brand dark:text-[#58b4ff]" />
            <h2 className="font-heading text-lg font-semibold text-foreground">
              Data &amp; Privacy (NDPR)
            </h2>
          </div>
          <Link
            href="/privacy"
            className="text-xs font-semibold text-brand hover:underline dark:text-[#58b4ff]"
          >
            Privacy Policy
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-background p-4">
            <span className="text-sm font-semibold text-foreground">
              Export Account Data
            </span>
            <button
              type="button"
              onClick={handleDownloadData}
              disabled={exporting}
              className="inline-flex min-h-[40px] w-fit items-center gap-2 rounded-lg border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground transition-colors hover:border-brand disabled:opacity-60"
            >
              {exporting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              {exporting ? "Preparing JSON..." : "Download JSON"}
            </button>
          </div>

          <div className="flex flex-col justify-between gap-3 rounded-xl border border-red-500/25 bg-red-500/5 p-4">
            <span className="text-sm font-semibold text-red-700 dark:text-red-300">
              Delete Account
            </span>
            <button
              type="button"
              onClick={() => {
                setDeleteConfirmText("");
                setDeleteReason("");
                setDeleteError(null);
                setDeleteModalOpen(true);
              }}
              className="inline-flex min-h-[40px] w-fit items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2 text-xs font-semibold text-red-700 transition-colors hover:bg-red-500/20 dark:text-red-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete Account
            </button>
          </div>
        </div>

        {exportFeedback && (
          <div
            className={`flex items-center gap-2 rounded-lg px-3.5 py-2.5 text-xs font-medium ${
              exportFeedback.type === "ok"
                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : "bg-red-500/10 text-red-700 dark:text-red-300"
            }`}
          >
            {exportFeedback.type === "ok" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{exportFeedback.text}</span>
          </div>
        )}
      </section>

      {/* Delete Account Confirmation Modal */}
      {deleteModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-title"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-border bg-card p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-500/10 text-red-600 dark:text-red-400">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <h3
                  id="delete-account-title"
                  className="font-heading text-base font-bold text-foreground"
                >
                  Permanently Delete Account
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDeleteModalOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs leading-relaxed text-muted-foreground">
              This permanently removes your profile, active family links, and
              sign-in access in accordance with NDPR erasure rights. This action
              cannot be undone.
            </p>

            <form onSubmit={handleConfirmDeleteAccount} className="space-y-4">
              <div>
                <label
                  htmlFor="delete-reason"
                  className="mb-1.5 block text-xs font-semibold text-foreground"
                >
                  Reason (Optional)
                </label>
                <input
                  id="delete-reason"
                  type="text"
                  value={deleteReason}
                  onChange={(e) => setDeleteReason(e.target.value)}
                  className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-brand"
                />
              </div>

              <div>
                <label
                  htmlFor="delete-confirm"
                  className="mb-1.5 block text-xs font-semibold text-foreground"
                >
                  Type DELETE to confirm
                </label>
                <input
                  id="delete-confirm"
                  type="text"
                  required
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  className="h-10 w-full rounded-lg border border-border bg-background px-3 font-mono text-sm text-foreground outline-none focus:border-red-500"
                />
              </div>

              {deleteError && (
                <p className="rounded-lg bg-red-500/10 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300">
                  {deleteError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setDeleteModalOpen(false)}
                  disabled={deleting}
                  className="h-10 rounded-lg border border-border bg-background px-4 text-xs font-semibold text-foreground hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={deleting || deleteConfirmText.trim() !== "DELETE"}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-red-600 px-4 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {deleting ? "Deleting..." : "Confirm Permanent Deletion"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
