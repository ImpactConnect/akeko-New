import type { Metadata } from "next";
import { PublicNavbar } from "@/components/layout/public-navbar";
import { fetchPublicOpportunities } from "@/lib/firebase/public-firestore";
import { OpportunitiesDirectoryClient } from "./opportunities-client";

export const metadata: Metadata = {
  title: "Scholarships & Global Opportunities for African Students",
  description:
    "Discover fully funded undergraduate, Master's, PhD scholarships, fellowships, and internships curated for Nigerian and African students on Akeko+.",
};

export default async function OpportunitiesPage() {
  const opportunities = await fetchPublicOpportunities(36);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <PublicNavbar />
      <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <span className="inline-flex rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              Verified Opportunities Directory
            </span>
            <h1 className="mt-3 font-heading text-3xl font-extrabold tracking-tight sm:text-4xl">
              Scholarships, Fellowships &amp; Grants
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground sm:text-base">
              Server-rendered, searchable opportunities synced live from Akeko+. Filter by country,
              funding type, or degree level and bookmark directly to your study dashboard.
            </p>
          </div>
        </div>

        <OpportunitiesDirectoryClient initialItems={opportunities} />
      </main>
    </div>
  );
}
