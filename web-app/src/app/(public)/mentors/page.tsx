import type { Metadata } from "next";
import { PublicNavbar } from "@/components/layout/public-navbar";
import { fetchPublicMentors } from "@/lib/firebase/public-firestore";
import { MentorsDirectoryClient } from "./mentors-client";

export const metadata: Metadata = {
  title: "Verified Industry Mentors & Scholarship Coaches",
  description:
    "Connect with verified engineers, scholars, and career mentors on Akeko+ for 1-on-1 guidance, resume reviews, and live audio/screen-share sessions.",
};

export default async function PublicMentorsPage() {
  const mentors = await fetchPublicMentors(30);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <PublicNavbar />
      <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-8">
          <span className="inline-flex rounded-full border border-brand/30 bg-brand-light px-3 py-1 text-xs font-bold uppercase tracking-wider text-brand">
            Verified Mentor Network
          </span>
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
    </div>
  );
}
