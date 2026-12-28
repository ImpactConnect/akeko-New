import { NextRequest, NextResponse } from "next/server";

const FUNCTIONS_BASE_URL =
  process.env.NEXT_PUBLIC_FUNCTIONS_BASE_URL ||
  "https://us-central1-akeko-b7b96.cloudfunctions.net";

// Cloud Run v2 functions use dedicated run.app URLs (mirroring lib/utils/constants.dart)
const OVERRIDE_URLS: Record<string, string> = {
  translateText: "https://translatetext-3l5v3jaqqa-uc.a.run.app",
  evaluateTheoryExamHttp: "https://evaluatetheoryexamhttp-3l5v3jaqqa-uc.a.run.app",
  summarizeNote: "https://summarizenote-3l5v3jaqqa-uc.a.run.app",
};

const ALLOWED_ENDPOINTS = new Set([
  // AI Tutor & Exam Prep
  "generateTutorResponse",
  "generateTTS",
  "processDocumentForStudy",
  "processTextForStudy",
  "processImageForOCR",
  "summarizeNote",
  "examExplainLike10",
  "examExplainQuestion",
  "examTeachTopic",
  "examAnswerEvaluate",
  "examAnalyzeResults",
  "evaluateTheoryExamHttp",
  "translateText",
  // Resume Builder, Auditor V2 & Cover Letter
  "generateResume",
  "calculateAtsScore",
  "exportResume",
  "rewriteResumeText",
  "optimizeExistingResume",
  "optimizeResumeOnSubmit",
  "resumeChat",
  "analyzeResumeVsJob",
  "optimizeResumeSection",
  "applyOptimization",
  "analyzeKeywords",
  "generateCoverLetter",
  // Syllabus & Real-Time Voice Tutor
  "generateSyllabus",
  "createVoiceSession",
  "voiceTutorQuery",
]);

const LARGE_PAYLOAD_ENDPOINTS = new Set([
  "processDocumentForStudy",
  "processImageForOCR",
  "processTextForStudy",
  "summarizeNote",
  "optimizeExistingResume",
  "optimizeResumeOnSubmit",
]);

const DEFAULT_MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB
const LARGE_MAX_BODY_BYTES = 8 * 1024 * 1024; // 8 MB

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ name: string }> }
) {
  const { name } = await context.params;
  if (!ALLOWED_ENDPOINTS.has(name)) {
    return NextResponse.json(
      { error: `Endpoint '${name}' is not allowed.` },
      { status: 403 }
    );
  }

  const authHeader = req.headers.get("authorization") || "";
  if (!authHeader.startsWith("Bearer ") || authHeader.slice(7).trim().length < 20) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  const maxBytes = LARGE_PAYLOAD_ENDPOINTS.has(name)
    ? LARGE_MAX_BODY_BYTES
    : DEFAULT_MAX_BODY_BYTES;
  const contentLength = Number(req.headers.get("content-length") || 0);
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    return NextResponse.json(
      { error: "Request payload exceeds the allowed size limit." },
      { status: 413 }
    );
  }

  let rawText: string;
  let body: unknown;
  try {
    rawText = await req.text();
    if (Buffer.byteLength(rawText, "utf8") > maxBytes) {
      return NextResponse.json(
        { error: "Request payload exceeds the allowed size limit." },
        { status: 413 }
      );
    }
    body = JSON.parse(rawText);
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const timeoutMs = name === "voiceTutorQuery" ? 180_000 : 45_000;
  const timeoutSignal =
    typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
      ? AbortSignal.timeout(timeoutMs)
      : undefined;
  const combinedSignal =
    timeoutSignal && typeof AbortSignal.any === "function"
      ? AbortSignal.any([req.signal, timeoutSignal])
      : req.signal;

  try {
    const acceptHeader = req.headers.get("accept");
    const appCheckHeader = req.headers.get("x-firebase-appcheck");
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: authHeader,
    };
    if (acceptHeader) {
      headers["Accept"] = acceptHeader;
    }
    if (appCheckHeader) {
      headers["X-Firebase-AppCheck"] = appCheckHeader;
    }

    const targetUrl = OVERRIDE_URLS[name] || `${FUNCTIONS_BASE_URL}/${name}`;
    const upstream = await fetch(targetUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: combinedSignal,
    });

    const upstreamContentType = upstream.headers.get("content-type") || "";

    // Zero-buffer SSE pass-through for real-time streaming endpoints (voiceTutorQuery)
    if (upstreamContentType.includes("text/event-stream") && upstream.body) {
      return new Response(upstream.body, {
        status: upstream.status,
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
          "X-Accel-Buffering": "no",
        },
      });
    }

    const text = await upstream.text();
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { text };
    }

    return NextResponse.json(parsed, { status: upstream.status });
  } catch (err: unknown) {
    if (err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError")) {
      return NextResponse.json(
        { error: "Request timed out while waiting for the server. Please try again." },
        { status: 504 }
      );
    }
    console.error(
      JSON.stringify({
        severity: "ERROR",
        event: "functions_proxy_upstream_error",
        endpoint: name,
        message: err instanceof Error ? err.message : String(err),
      })
    );
    return NextResponse.json(
      { error: "Upstream service temporarily unavailable. Please try again." },
      { status: 502 }
    );
  }
}
