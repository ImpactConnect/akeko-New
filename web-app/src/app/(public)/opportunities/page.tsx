import type { Metadata } from "next";
import { PublicNavbar } from "@/components/layout/public-navbar";
import { PublicFooter } from "@/components/layout/public-footer";
import { JsonLd } from "@/components/seo/json-ld";
import { fetchPublicOpportunities } from "@/lib/firebase/public-firestore";
import { buildBreadcrumbJsonLd, buildCollectionPageJsonLd } from "@/lib/seo/structured-data";
import { OpportunitiesDirectoryClient } from "./opportunities-client";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Scholarships & Global Opportunities for African Students",
  description:
    "Discover fully funded undergraduate, Master's, PhD scholarships, fellowships, and internships curated for Nigerian and African students on Akeko+.",
  alternates: { canonical: "/opportunities" },
  openGraph: {
    url: "/opportunities",
    title: "Scholarships & Global Opportunities for African Students | Akeko+",
    description:
      "Explore verified fully funded scholarships, fellowships, and internships for Nigerian and African students.",
  },
};

export default async function OpportunitiesPage() {
  const opportunities = await fetchPublicOpportunities(36);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <JsonLd
        data={[
          buildCollectionPageJsonLd({
            name: "Scholarships, Fellowships & Grants",
            description:
              "Curated undergraduate, Master's, and PhD scholarships, fellowships, and grants for Nigerian and African students.",
            path: "/opportunities",
            itemCount: opportunities.length,
          }),
          buildBreadcrumbJsonLd([
            { name: "Home", path: "/" },
            { name: "Scholarships", path: "/opportunities" },
          ]),
        ]}
      />
      <PublicNavbar />
      <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <p className="text-xs font-semibold text-highlight">
              Verified Opportunities Directory
            </p>
            <h1 className="mt-3 font-heading text-3xl font-extrabold tracking-tight sm:text-4xl">
              Scholarships, Fellowships &amp; Grants
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground sm:text-base">
              Curated, searchable scholarships and fellowships updated regularly on Akeko+. Filter
              by country, funding type, or degree level and bookmark directly to your study
              dashboard.
            </p>
          </div>
        </div>

        <OpportunitiesDirectoryClient initialItems={opportunities} />
      </main>
      <PublicFooter />
    </div>
  );
}
