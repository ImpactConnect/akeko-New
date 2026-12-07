import type { Metadata } from "next";
import { AppProviders } from "@/components/providers/app-providers";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Akeko+ AI | Intelligent Career, Exam Prep & Academic Platform",
    template: "%s | Akeko+ AI",
  },
  description:
    "Nigeria's leading AI-powered platform for WAEC/JAMB CBT exam prep, multilingual AI tutoring (English, Yoruba, Igbo, Hausa), ATS resume building, career discovery, scholarships, and mentorship.",
  keywords: [
    "Akeko+ AI",
    "JAMB CBT practice",
    "WAEC exam prep",
    "AI Tutor Nigeria",
    "ATS Resume Builder",
    "Nigerian scholarships",
    "Student mentorship",
  ],
  openGraph: {
    title: "Akeko+ AI | Unlock Your Academic & Career Potential",
    description:
      "AI-powered JAMB & WAEC CBT prep, multilingual AI Tutor, live Resume Studio, scholarships, and mentorship.",
    type: "website",
    siteName: "Akeko+ AI",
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
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap"
          rel="stylesheet"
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
