import type { MetadataRoute } from "next";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://akekoapp.web.app";

const PUBLIC_ALLOW = [
  "/",
  "/about",
  "/pricing",
  "/contact",
  "/privacy",
  "/opportunities",
  "/mentors",
  "/llms.txt",
  "/llms-full.txt",
];

const PRIVATE_DISALLOW = [
  "/api/",
  "/dashboard",
  "/exam-prep",
  "/tutor",
  "/learning",
  "/resume",
  "/career",
  "/community",
  "/messages",
  "/mentorship",
  "/credits",
  "/settings",
  "/profile",
  "/applications",
  "/arcade",
  "/cgpa",
  "/interview",
  "/weaknesses",
  "/parent/",
  "/institution/",
  "/sponsor/",
  "/sign-in",
  "/sign-up",
  "/onboarding",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: PUBLIC_ALLOW,
        disallow: PRIVATE_DISALLOW,
      },
      {
        userAgent: [
          "OAI-SearchBot",
          "GPTBot",
          "ChatGPT-User",
          "PerplexityBot",
          "ClaudeBot",
          "Google-Extended",
        ],
        allow: PUBLIC_ALLOW,
        disallow: PRIVATE_DISALLOW,
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
