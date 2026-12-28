import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const STARTED_AT = Date.now();

export async function GET() {
  const firebaseConfigured = Boolean(
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY && process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID
  );

  return NextResponse.json(
    {
      status: firebaseConfigured ? "ok" : "degraded",
      service: "akeko-web-app",
      checks: {
        firebaseConfig: firebaseConfigured ? "ok" : "missing",
        siteUrl: process.env.NEXT_PUBLIC_SITE_URL || "https://akekoapp.web.app",
      },
      uptimeSeconds: Math.floor((Date.now() - STARTED_AT) / 1000),
      timestamp: new Date().toISOString(),
    },
    {
      status: firebaseConfigured ? 200 : 503,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
