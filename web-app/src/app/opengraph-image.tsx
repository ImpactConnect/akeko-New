import { ImageResponse } from "next/og";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Akeko+ — Nigerian Exam CBT, AI Tutoring & Career Workbench";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#F7F9FC",
          color: "#0B1524",
          padding: "64px 72px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
          <div
            style={{
              width: "52px",
              height: "52px",
              borderRadius: "12px",
              backgroundColor: "#005A9C",
              color: "#FFFFFF",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "28px",
              fontWeight: 700,
            }}
          >
            A+
          </div>
          <span style={{ fontSize: "28px", fontWeight: 700, letterSpacing: "-0.02em" }}>
            Akeko+
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "20px", maxWidth: "920px" }}>
          <div style={{ fontSize: "64px", fontWeight: 700, lineHeight: 1.06, letterSpacing: "-0.025em" }}>
            Exam CBT, 5-language tutoring, and career preparation.
          </div>
          <div style={{ fontSize: "26px", color: "#475569", lineHeight: 1.4 }}>
            WAEC, JAMB, NECO, and university mock practice built for Nigerian scholars, parents, and schools.
          </div>
        </div>

        <div style={{ display: "flex", gap: "28px", fontSize: "20px", fontWeight: 600, color: "#005A9C" }}>
          <span>Timed CBT Practice</span>
          <span style={{ color: "#0F766E" }}>Yoruba, Igbo, Hausa &amp; Pidgin</span>
          <span>ATS CV Workbench</span>
        </div>
      </div>
    ),
    size
  );
}
