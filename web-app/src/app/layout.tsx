import type { Metadata, Viewport } from "next";
import { AppProviders } from "@/components/providers/app-providers";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f9fc" },
    { media: "(prefers-color-scheme: dark)", color: "#09101a" },
  ],
};

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://akekoapp.web.app";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Akeko+ | Nigerian Exam Prep CBT, AI Tutor & Career Workbench",
    template: "%s | Akeko+",
  },
  description:
    "Timed WAEC, JAMB, and university CBT mock exams, 5-language AI tutoring (English, Yoruba, Igbo, Hausa, Pidgin), ATS CV tools, scholarships, and mentorship.",
  keywords: [
    "Akeko+",
    "JAMB CBT practice",
    "WAEC exam prep",
    "AI Tutor Nigeria",
    "ATS Resume Builder",
    "Nigerian scholarships",
    "Student mentorship",
  ],
  openGraph: {
    title: "Akeko+ | Exam CBT, Tutoring & Academic Career Workbench",
    description:
      "JAMB and WAEC CBT mocks, 5-language AI Tutor, ATS CV studio, scholarships, and mentorship.",
    type: "website",
    siteName: "Akeko+",
    url: SITE_URL,
    locale: "en_NG",
  },
  twitter: {
    card: "summary_large_image",
    title: "Akeko+ | Exam CBT, Tutoring & Academic Career Workbench",
    description:
      "JAMB and WAEC CBT mocks, 5-language AI Tutor, ATS CV studio, scholarships, and mentorship.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link
          rel="preload"
          href="/fonts/newsreader-600-normal.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          href="/fonts/ibm-plex-sans-400-normal.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
      </head>
      <body
        suppressHydrationWarning
        className="min-h-screen bg-background text-foreground antialiased"
      >
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
