import type { Metadata } from "next";
import { PricingShowcase } from "@/components/marketing/pricing-showcase";
import { JsonLd } from "@/components/seo/json-ld";
import { fetchPublicSubscriptionPlans } from "@/lib/firebase/public-firestore";
import { buildBreadcrumbJsonLd } from "@/lib/seo/structured-data";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Pricing & Subscriptions",
  description:
    "Explore live Akeko+ subscription plans for Students, Parents, Schools, and Sponsors — including 50 free starter AI credits, 5-language AI tutoring, exam preparation, voice turns, and add-on packs.",
  alternates: { canonical: "/pricing" },
  openGraph: {
    url: "/pricing",
    title: "Akeko+ Pricing & Subscription Plans (Students, Parents, Schools & Sponsors)",
    description:
      "Compare live Akeko+ subscription tiers, free starter AI credits, voice turns, and one-time credit boost packs.",
  },
};

export default async function PricingPage() {
  const initialCatalog = await fetchPublicSubscriptionPlans(4000);
  return (
    <>
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "Pricing", path: "/pricing" },
        ])}
      />
      <PricingShowcase initialCatalog={initialCatalog} />
    </>
  );
}
