export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://akekoapp.web.app";

export function buildOrganizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "EducationalOrganization",
    name: "Akeko+",
    alternateName: "Akeko Plus",
    url: SITE_URL,
    logo: `${SITE_URL}/images/logo.png`,
    description:
      "AI-powered exam preparation CBT platform, 5-language adaptive AI tutor (English, Yoruba, Igbo, Hausa, Nigerian Pidgin), study planner, ATS resume studio, and scholarship/mentorship hub for Nigerian and African learners.",
    parentOrganization: {
      "@type": "Organization",
      name: "ImpactTech Solutions",
    },
    areaServed: [
      { "@type": "Country", name: "Nigeria" },
      { "@type": "Place", name: "West Africa" },
      { "@type": "Place", name: "Global" },
    ],
    availableLanguage: ["English", "Yoruba", "Igbo", "Hausa", "Nigerian Pidgin"],
    contactPoint: [
      {
        "@type": "ContactPoint",
        contactType: "customer support",
        email: "support@akeko.app",
        url: `${SITE_URL}/contact`,
        availableLanguage: ["English"],
      },
    ],
  };
}

export function buildWebSiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "Akeko+",
    url: SITE_URL,
    inLanguage: "en-NG",
    description:
      "Timed JAMB UTME, WAEC, NECO, BECE, and university CBT mock exams, 5-language AI tutoring, ATS resume studio, scholarships, and mentorship.",
  };
}

export function buildSoftwareApplicationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Akeko+",
    applicationCategory: "EducationalApplication",
    operatingSystem: "Web, Android",
    url: SITE_URL,
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "NGN",
      description: "Free starter account with 50 starter AI credits and timed CBT practice.",
    },
    featureList: [
      "Timed JAMB UTME, WAEC, NECO, and BECE CBT exam simulations",
      "Diagram-aware AI theory marking and Mistake Vault diagnostics",
      "5-language AI Tutor (English, Yoruba, Igbo, Hausa, Nigerian Pidgin)",
      "Adaptive Study Planner and Curriculum Syllabus Study Path",
      "ATS Resume Studio and AI Mock Interview Coach",
      "Verified Scholarships Directory and 1-on-1 Mentor Network",
      "Parent, School, and Sponsor Cohort Oversight Portals",
    ],
  };
}

export function buildBreadcrumbJsonLd(items: Array<{ name: string; path: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: item.path.startsWith("http") ? item.path : `${SITE_URL}${item.path}`,
    })),
  };
}

export function buildCollectionPageJsonLd(opts: {
  name: string;
  description: string;
  path: string;
  itemCount: number;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: opts.name,
    description: opts.description,
    url: `${SITE_URL}${opts.path}`,
    numberOfItems: opts.itemCount,
    isPartOf: {
      "@type": "WebSite",
      name: "Akeko+",
      url: SITE_URL,
    },
  };
}
