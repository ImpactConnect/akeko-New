"use client";

import { getAppCheckTokenHeader, getFirebaseAuth } from "@/lib/firebase/client";

async function buildAuthHeaders(extra: Record<string, string> = {}): Promise<Record<string, string>> {
  const auth = getFirebaseAuth();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...extra,
  };
  const currentUser = auth.currentUser;
  if (!currentUser) {
    const err = new Error("Please sign in to continue.") as Error & { status?: number };
    err.status = 401;
    throw err;
  }

  const idToken = await currentUser.getIdToken();
  headers["Authorization"] = `Bearer ${idToken}`;

  const appCheckToken = await getAppCheckTokenHeader();
  if (appCheckToken) {
    headers["X-Firebase-AppCheck"] = appCheckToken;
  }
  return headers;
}

/**
 * Calls an HTTP `onRequest` Cloud Function through the same-origin Next.js proxy
 * (`/api/functions/[name]`), attaching the Firebase ID token when signed in.
 */
export async function invokeHttpFunction<TRes = Record<string, unknown>>(
  name: string,
  payload: Record<string, unknown>
): Promise<TRes> {
  const headers = await buildAuthHeaders();
  const res = await fetch(`/api/functions/${encodeURIComponent(name)}`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });

  const data = (await res.json()) as TRes & { error?: string; code?: string };
  if (!res.ok) {
    const err = new Error(data?.error || `Cloud Function '${name}' failed (${res.status})`) as Error & {
      status?: number;
      code?: string;
    };
    err.status = res.status;
    err.code = data?.code;
    throw err;
  }
  return data;
}

/**
 * Streams Server-Sent Events (SSE) from an HTTP Cloud Function through
 * `/api/functions/[name]` with zero JSON buffering and AbortController cancellation.
 */
export async function streamHttpFunction<TEvent = Record<string, unknown>>(
  name: string,
  payload: Record<string, unknown>,
  options: {
    signal?: AbortSignal;
    onEvent: (event: TEvent) => void;
  }
): Promise<void> {
  const headers = await buildAuthHeaders({ Accept: "text/event-stream" });
  const res = await fetch(`/api/functions/${encodeURIComponent(name)}`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
    signal: options.signal,
  });

  const contentType = res.headers.get("content-type") || "";
  if (!res.ok && !contentType.includes("text/event-stream")) {
    let msg = `Cloud Function '${name}' failed (${res.status})`;
    let code: string | undefined;
    try {
      const errBody = (await res.json()) as { error?: string; code?: string };
      if (errBody?.error) msg = errBody.error;
      code = errBody?.code;
    } catch {
      // ignore parse failure
    }
    const err = new Error(msg) as Error & { status?: number; code?: string };
    err.status = res.status;
    err.code = code;
    throw err;
  }

  if (!res.body) {
    throw new Error("Empty streaming response body.");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith("data:")) continue;
        const jsonStr = line.slice(5).trim();
        if (!jsonStr) continue;
        try {
          const parsed = JSON.parse(jsonStr) as TEvent;
          options.onEvent(parsed);
        } catch {
          // ignore partial or malformed keep-alive comments
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}
