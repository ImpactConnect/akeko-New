import type { Metadata } from "next";
import { LandingShowcase } from "@/components/marketing/landing-showcase";
import { JsonLd } from "@/components/seo/json-ld";
import {
  buildOrganizationJsonLd,
  buildSoftwareApplicationJsonLd,
  buildWebSiteJsonLd,
} from "@/lib/seo/structured-data";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
  openGraph: {
    url: "/",
    title: "Akeko+ | Nigerian Exam Prep CBT, 5-Language AI Tutor & Career Workbench",
    description:
      "Timed WAEC, JAMB UTME, NECO, and university CBT mock exams, 5-language AI tutoring (English, Yoruba, Igbo, Hausa, Pidgin), ATS CV tools, scholarships, and mentorship.",
  },
};

export default function MarketingLandingPage() {
  return (
    <>
      <JsonLd
        data={[
          buildOrganizationJsonLd(),
          buildWebSiteJsonLd(),
          buildSoftwareApplicationJsonLd(),
        ]}
      />
      <LandingShowcase />
    </>
  );
}
