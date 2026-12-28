"use client";

import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[GlobalError]", error);
  }, [error]);

  return (
    <html lang="en">
      <body className="flex min-h-screen items-center justify-center bg-slate-950 p-6 font-sans text-slate-100">
        <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center shadow-xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-sky-400">
            Akeko+ Recovery
          </p>
          <h1 className="text-2xl font-bold">Something went wrong</h1>
          <p className="text-sm text-slate-300">
            An unexpected error interrupted this page. Your saved progress in Akeko+ is safe.
          </p>
          {error.digest && (
            <p className="font-mono text-xs text-slate-400">Ref: {error.digest}</p>
          )}
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => reset()}
              className="rounded-lg bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-500"
            >
              Try Again
            </button>
            <a
              href="/"
              className="rounded-lg border border-slate-700 px-5 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-800"
            >
              Return Home
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
