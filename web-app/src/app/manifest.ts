import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Akeko+ — Exam CBT, AI Tutor & Career Workbench",
    short_name: "Akeko+",
    description:
      "Timed WAEC, JAMB, and university CBT mock exams, 5-language AI tutoring, study planner, ATS CV studio, and career portals.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#f5f7fb",
    theme_color: "#0966a6",
    icons: [
      {
        src: "/images/logo.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
