"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RefreshCw, LayoutDashboard } from "lucide-react";

export default function WorkspaceError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[WorkspaceError]", error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <div className="w-full max-w-md space-y-4 rounded-2xl border bg-card p-8 text-center shadow-sm">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-500/10 text-red-600 dark:text-red-400">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h1 className="font-heading text-xl font-bold text-foreground">
          This workspace tool encountered an error
        </h1>
        <p className="text-sm text-muted-foreground">
          Your account and saved progress are unaffected. Try reloading this tool or return to your
          dashboard.
        </p>
        {error.digest && (
          <p className="font-mono text-xs text-muted-foreground">Ref: {error.digest}</p>
        )}
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-brand px-5 py-2.5 text-xs font-semibold text-white hover:bg-brand-dark"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Reload Tool
          </button>
          <Link
            href="/dashboard"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-5 py-2.5 text-xs font-semibold text-foreground hover:bg-muted"
          >
            <LayoutDashboard className="h-3.5 w-3.5" /> Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
