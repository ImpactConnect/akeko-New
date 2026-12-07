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

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  try {
    const authHeader = req.headers.get("authorization");
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (authHeader) {
      headers["Authorization"] = authHeader;
    }

    const targetUrl = OVERRIDE_URLS[name] || `${FUNCTIONS_BASE_URL}/${name}`;
    const upstream = await fetch(targetUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });

    const text = await upstream.text();
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { text };
    }

    return NextResponse.json(parsed, { status: upstream.status });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to reach Akeko+ Cloud Function.",
      },
      { status: 502 }
    );
  }
}
