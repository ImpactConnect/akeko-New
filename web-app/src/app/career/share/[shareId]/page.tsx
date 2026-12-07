"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Loader2, Printer } from "lucide-react";
import {
  callGetSharedCareerReport,
  type SharedCareerReportSnapshot,
} from "@/services/career-web-service";
import { PrintableCareerReport } from "@/components/career/printable-career-report";

export default function SharedCareerReportPage() {
  const params = useParams<{ shareId: string }>();
  const shareId = params?.shareId || "";

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<SharedCareerReportSnapshot | null>(null);

  useEffect(() => {
    if (!shareId) return;
    let active = true;
    setLoading(true);
    callGetSharedCareerReport(shareId)
      .then((res) => {
        if (active) setReport(res.report);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "This shared Career Report could not be found or has been revoked."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [shareId]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-600">
          <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
          Loading shared Akeko+ Career Report...
        </div>
      </div>
    );
  }

  if (error || !report || !report.result) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md rounded-3xl border bg-white p-8 text-center space-y-4 shadow-sm">
          <AlertCircle className="mx-auto h-10 w-10 text-rose-500" />
          <h1 className="text-lg font-extrabold text-slate-900">Report Unavailable</h1>
          <p className="text-xs text-slate-600">{error || "Report not found."}</p>
          <Link
            href="/career"
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Open Akeko+ Career Advisor
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 py-8 px-4 print:bg-white print:p-0">
      <div className="mx-auto mb-4 flex max-w-4xl items-center justify-between gap-3 print:hidden">
        <Link
          href="/career"
          className="inline-flex items-center gap-1.5 rounded-xl border bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-blue-500"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Try Akeko+ Career Advisor
        </Link>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-blue-700"
        >
          <Printer className="h-3.5 w-3.5" /> Print / Save as PDF
        </button>
      </div>

      <PrintableCareerReport
        studentName={report.studentFirstName}
        stage={report.stage}
        country={report.country}
        educationContext={report.educationContext}
        academicStream={report.academicStream}
        generatedDateLabel={new Date(report.generatedAtIso).toLocaleDateString()}
        result={report.result}
        featuredDossier={report.featuredDossier}
        alwaysVisible
      />
    </div>
  );
}
