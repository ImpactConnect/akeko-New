import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/json-ld";
import { buildBreadcrumbJsonLd } from "@/lib/seo/structured-data";
import { ContactPageClient } from "./contact-client";

export const metadata: Metadata = {
  title: "Contact Akeko+ Support, Schools & Sponsor Partnerships",
  description:
    "Contact the Akeko+ team for student assistance, school cohort onboarding, parent support, scholarship sponsor grants, or NDPR data protection requests.",
  alternates: { canonical: "/contact" },
  openGraph: {
    url: "/contact",
    title: "Contact Akeko+ Support, Schools & Sponsor Partnerships",
    description:
      "Reach Akeko+ for student support, institutional partnerships, parent inquiries, or NDPR data requests.",
  },
};

export default function ContactPage() {
  return (
    <>
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "Contact", path: "/contact" },
        ])}
      />
      <ContactPageClient />
    </>
  );
}
