"use client";

import { getFirebaseAuth } from "@/lib/firebase/client";

/**
 * Calls an HTTP `onRequest` Cloud Function through the same-origin Next.js proxy
 * (`/api/functions/[name]`), attaching the Firebase ID token when signed in.
 */
export async function invokeHttpFunction<TRes = Record<string, unknown>>(
  name: string,
  payload: Record<string, unknown>
): Promise<TRes> {
  const auth = getFirebaseAuth();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  const currentUser = auth.currentUser;
  if (currentUser) {
    try {
      const idToken = await currentUser.getIdToken();
      headers["Authorization"] = `Bearer ${idToken}`;
    } catch {
      // Proceed without token if refresh fails
    }
  }

  const res = await fetch(`/api/functions/${encodeURIComponent(name)}`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });

  const data = (await res.json()) as TRes & { error?: string };
  if (!res.ok) {
    throw new Error(data?.error || `Cloud Function '${name}' failed (${res.status})`);
  }
  return data;
}
