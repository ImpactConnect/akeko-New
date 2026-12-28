"use client";

import { PublicNavbar } from "@/components/layout/public-navbar";
import { PublicFooter } from "@/components/layout/public-footer";
import { HeroPinnedShowcase } from "@/components/marketing/hero-pinned-showcase";
import { CredibilityStrip } from "@/components/marketing/credibility-strip";
import { StickyToolsStack } from "@/components/marketing/sticky-tools-stack";
import { FallingPillsBand } from "@/components/marketing/falling-pills-band";
import { LearningStageCards } from "@/components/marketing/learning-stage-cards";
import { ParentsSchoolsHero } from "@/components/marketing/parents-schools-hero";
import { HowAkekoWorks } from "@/components/marketing/how-akeko-works";
import { TestimonialsMarquee } from "@/components/marketing/testimonials-marquee";
import { StarterCreditsCta } from "@/components/marketing/starter-credits-cta";

/**
 * Akeko+ 2.0 Landing Page — Exact 11-Section Architecture:
 *  1. Navigation
 *  2. Three-stage pinned hero experience
 *  3. Product credibility and capability strip
 *  4. Six-tool sticky card section
 *  5. Falling educational pills effect (directly below Six Tools)
 *  6. Adapt to Your Learning Stage (Secondary School, University, Graduates only)
 *  7. Parents and Schools full-width hero-style section
 *  8. How Akeko+ Works (3 independent rows: AI Tutor, Exam Prep, Career Advisor)
 *  9. Testimonials and social proof
 * 10. Free starter credits and conversion CTA
 * 11. Deep navy footer
 */
export function LandingShowcase() {
  return (
    <div className="akeko-landing min-h-screen overflow-x-clip bg-white text-[#111827] dark:bg-[#09101a] dark:text-[#eef2f7]">
      <PublicNavbar />
      <main>
        <HeroPinnedShowcase />
        <CredibilityStrip />
        <StickyToolsStack />
        <FallingPillsBand />
        <LearningStageCards />
        <ParentsSchoolsHero />
        <HowAkekoWorks />
        <TestimonialsMarquee />
        <StarterCreditsCta />
      </main>
      <PublicFooter />
    </div>
  );
}
