"use client";

import { useEffect } from "react";
import { doc, increment, updateDoc } from "firebase/firestore";
import { ExternalLink, Mail, Printer } from "lucide-react";
import { getFirebaseDb } from "@/lib/firebase/client";

interface PublicPortfolioActionsProps {
  resumeId: string;
  email?: string;
  linkedin?: string;
  portfolioUrl?: string;
}

function toExternalHref(raw?: string): string | null {
  if (!raw?.trim()) return null;
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function PublicPortfolioActions({
  resumeId,
  email,
  linkedin,
  portfolioUrl,
}: PublicPortfolioActionsProps) {
  // Best-effort view increment (safe if security rules disallow anonymous writes)
  useEffect(() => {
    if (!resumeId) return;
    const key = `akeko_resume_viewed_${resumeId}`;
    if (typeof window !== "undefined" && sessionStorage.getItem(key)) return;
    try {
      const db = getFirebaseDb();
      void updateDoc(doc(db, "resumes", resumeId), { viewsCount: increment(1) }).catch(
        () => {}
      );
      if (typeof window !== "undefined") sessionStorage.setItem(key, "1");
    } catch {
      // Ignore client view increment failure
    }
  }, [resumeId]);

  const linkedinHref = toExternalHref(linkedin);
  const portfolioHref = toExternalHref(portfolioUrl);

  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      <button
        type="button"
        onClick={() => window.print()}
        className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-brand-dark"
      >
        <Printer className="h-3.5 w-3.5" /> Download PDF
      </button>
      {email && (
        <a
          href={`mailto:${email}`}
          className="inline-flex items-center gap-1.5 rounded-xl border bg-card px-3 py-2 text-xs font-bold hover:border-brand"
        >
          <Mail className="h-3.5 w-3.5 text-brand" /> Contact Candidate
        </a>
      )}
      {linkedinHref && (
        <a
          href={linkedinHref}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-xl border bg-card px-3 py-2 text-xs font-bold hover:border-brand"
        >
          LinkedIn <ExternalLink className="h-3 w-3" />
        </a>
      )}
      {portfolioHref && (
        <a
          href={portfolioHref}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-xl border bg-card px-3 py-2 text-xs font-bold hover:border-brand"
        >
          Portfolio <ExternalLink className="h-3 w-3" />
        </a>
      )}
    </div>
  );
}
