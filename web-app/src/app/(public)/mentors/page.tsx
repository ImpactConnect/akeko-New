import type { Metadata } from "next";
import { PublicNavbar } from "@/components/layout/public-navbar";
import { PublicFooter } from "@/components/layout/public-footer";
import { JsonLd } from "@/components/seo/json-ld";
import { fetchPublicMentors } from "@/lib/firebase/public-firestore";
import { buildBreadcrumbJsonLd, buildCollectionPageJsonLd } from "@/lib/seo/structured-data";
import { MentorsDirectoryClient } from "./mentors-client";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Verified Industry Mentors & Scholarship Coaches",
  description:
    "Connect with verified engineers, scholars, and career mentors on Akeko+ for 1-on-1 guidance, resume reviews, and live audio/screen-share sessions.",
  alternates: { canonical: "/mentors" },
  openGraph: {
    url: "/mentors",
    title: "Verified Industry Mentors & Scholarship Coaches | Akeko+",
    description:
      "Book 1-on-1 sessions with verified mentors for career guidance, scholarship reviews, and exam coaching.",
  },
};

export default async function PublicMentorsPage() {
  const mentors = await fetchPublicMentors(30);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <JsonLd
        data={[
          buildCollectionPageJsonLd({
            name: "Verified Industry Mentors & Scholarship Coaches",
            description:
              "Verified engineers, scholars, and career mentors available for 1-on-1 audio and screen-share mentoring on Akeko+.",
            path: "/mentors",
            itemCount: mentors.length,
          }),
          buildBreadcrumbJsonLd([
            { name: "Home", path: "/" },
            { name: "Mentors", path: "/mentors" },
          ]),
        ]}
      />
      <PublicNavbar />
      <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-8">
          <p className="text-xs font-semibold text-brand">
            Verified Mentor Network
          </p>
          <h1 className="mt-3 font-heading text-3xl font-extrabold tracking-tight sm:text-4xl">
            Learn Directly From Verified Mentors
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground sm:text-base">
            Book 1-on-1 audio and screen-share sessions for career guidance, Chevening/graduate
            scholarship reviews, exam coaching, and technical mentorship.
          </p>
        </div>

        <MentorsDirectoryClient initialMentors={mentors} />
      </main>
      <PublicFooter />
    </div>
  );
}
