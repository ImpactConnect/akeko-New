const { onCall, HttpsError } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const { PDFDocument, StandardFonts, rgb } = require("pdf-lib");

function sanitizeWinAnsi(str) {
  return String(str || "")
    .replace(/₦/g, "NGN ")
    .replace(/[•▪►]/g, "-")
    .replace(/[—–]/g, "-")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E\n]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function wrapText(text, font, size, maxWidth) {
  const clean = sanitizeWinAnsi(text);
  if (!clean) return [];
  const words = clean.split(" ");
  const lines = [];
  let current = "";
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

exports.exportCareerReportPdf = onCall(
  {
    region: "us-central1",
    timeoutSeconds: 60,
  },
  async (request) => {
    try {
      const { userId: rawUid, reportId, assessmentId, careerSlug } = request.data || {};
      const userId = request.auth?.uid || rawUid;
      if (!request.auth || request.auth.uid !== userId) {
        throw new HttpsError("unauthenticated", "Must be authenticated as the owner");
      }

      const db = admin.firestore();
      let title = "Akeko+ Career Assessment Report";
      let subtitle = "";
      let sections = [];
      let updateRef = null;

      if (assessmentId) {
        const assessRef = db
          .collection("users")
          .doc(userId)
          .collection("career_assessments")
          .doc(assessmentId);
        const assessSnap = await assessRef.get();
        if (!assessSnap.exists) {
          throw new HttpsError("not-found", "Career assessment not found");
        }
        const assess = assessSnap.data() || {};
        updateRef = assessRef;
        const result = assess.result || {};
        const dna = result.careerDna || {};
        const matches = Array.isArray(result.matches) ? result.matches : [];
        const stageLabel =
          assess.stage === "jss"
            ? "Junior Secondary (Stream Discovery)"
            : assess.stage === "ss"
              ? "Senior Secondary (Career & University Pathway)"
              : assess.stage === "undergraduate"
                ? "Higher Institution (Specialization Blueprint)"
                : "Graduate / Professional (Positioning & Ventures)";

        title = `Akeko+ Career Dossier: ${assess.topRecommendationTitle || "Career Blueprint"}`;
        subtitle = `${stageLabel} | Country: ${assess.country || "Nigeria"} | Generated ${new Date().toLocaleDateString()}`;

        if (dna.archetype || dna.summary) {
          sections.push({
            heading: `Career DNA: ${dna.archetype || "Profile Snapshot"}`,
            lines: [
              dna.tagline || "",
              dna.summary || "",
              dna.topStrengths?.length ? `Top Strengths: ${dna.topStrengths.join(", ")}` : "",
              dna.growthEdges?.length ? `Growth Areas: ${dna.growthEdges.join(", ")}` : "",
              dna.parentNote ? `Parent Note: ${dna.parentNote}` : "",
            ].filter(Boolean),
          });
        }

        if (result.streamRecommendation) {
          const sr = result.streamRecommendation;
          sections.push({
            heading: "Recommended Senior Secondary Stream",
            lines: [
              `Primary Stream: ${sr.primaryStream} (${sr.primaryScore || 0}% Fit) - ${sr.primaryReason || ""}`,
              `Backup Stream: ${sr.backupStream} (${sr.backupScore || 0}% Fit) - ${sr.backupReason || ""}`,
              sr.ssSubjectsToPrepare?.length
                ? `Key SS Subjects to Prepare: ${sr.ssSubjectsToPrepare.join(", ")}`
                : "",
            ].filter(Boolean),
          });
        }

        if (matches.length > 0) {
          sections.push({
            heading: `Top ${matches.length} Matched Career Paths`,
            lines: matches.map(
              (m, i) =>
                `${i + 1}. ${m.title} (${m.matchScore || 0}% Match${m.isRecommended ? " - RECOMMENDED #1" : ""}) | 5-Yr Relevance: ${m.relevance5YrScore || 85}/100 | ${m.salaryRange || ""} - ${m.shortSummary || ""}`
            ),
          });
        }

        const slug = careerSlug || assess.topRecommendationSlug;
        if (slug) {
          const dSnap = await assessRef.collection("dossiers").doc(slug).get();
          if (dSnap.exists) {
            const d = dSnap.data()?.dossier || dSnap.data() || {};
            title = `Akeko+ Career Dossier: ${d.careerTitle || assess.topRecommendationTitle || "Report"}`;
            sections.push({
              heading: `Deep Dive: ${d.careerTitle || slug}`,
              lines: [
                d.overview || "",
                ...(Array.isArray(d.whyFitsYou) ? d.whyFitsYou.map((x) => `- Why it fits: ${x}`) : []),
                d.fiveYearOutlook?.aiImpact
                  ? `5-Year & AI Outlook (${d.fiveYearOutlook.score}/100): ${d.fiveYearOutlook.aiImpact}`
                  : "",
                d.salaryOutlook
                  ? `Salary Outlook: Entry ${d.salaryOutlook.localEntry || "-"} | Mid ${d.salaryOutlook.localMid || "-"} | Global Remote ${d.salaryOutlook.globalRemote || "-"}`
                  : "",
              ].filter(Boolean),
            });

            if (Array.isArray(d.careerProgression) && d.careerProgression.length) {
              sections.push({
                heading: "Career Roadmap Progression (Years Per Stage)",
                lines: d.careerProgression.map(
                  (cp) =>
                    `${cp.stageTitle} (${cp.yearsRequired} | ${cp.cumulativeTimeline || ""}) - ${cp.roleTitle}: ${cp.keyFocus} | Est. Compensation: ${cp.estimatedSalary || "Varies"}`
                ),
              });
            }

            if (Array.isArray(d.roadmap) && d.roadmap.length) {
              sections.push({
                heading: "Action Roadmap",
                lines: d.roadmap.map(
                  (r) =>
                    `${r.phase} (${r.timeline}): ${r.focus} | Milestones: ${(r.deliverables || []).join("; ")}`
                ),
              });
            }

            if (d.ssGuide?.examRequirements) {
              const ex = d.ssGuide.examRequirements;
              sections.push({
                heading: "WAEC / NECO & JAMB Subject Combinations",
                lines: [
                  `WAEC/NECO (${ex.waecNeco?.minimumGrade || "C6+"}): ${(ex.waecNeco?.subjects || []).join(", ")}`,
                  `JAMB UTME (Target ${ex.jambUtme?.targetScore || 250}+): ${(ex.jambUtme?.subjects || []).join(", ")}`,
                  d.ssGuide.universities?.local?.length
                    ? `Local Universities: ${d.ssGuide.universities.local.map((u) => `${u.name} (${u.course})`).join(", ")}`
                    : "",
                  d.ssGuide.universities?.abroad?.length
                    ? `International Universities: ${d.ssGuide.universities.abroad.map((u) => `${u.name}, ${u.country}`).join(", ")}`
                    : "",
                ].filter(Boolean),
              });
            }

            if (d.undergradGuide?.portfolioProjects?.length) {
              sections.push({
                heading: "Recommended Certifications & Portfolio Projects",
                lines: [
                  ...(d.undergradGuide.certifications || []).map(
                    (c) => `Cert: ${c.name} (${c.provider}, ${c.stageTiming}, ${c.costTier})`
                  ),
                  ...d.undergradGuide.portfolioProjects.map(
                    (p) => `Project: ${p.title} - ${p.problemSolved} (${p.deliverable})`
                  ),
                ],
              });
            }

            if (d.graduateGuide?.businessIdeasFromDiscipline?.length) {
              sections.push({
                heading: "Ventures & Business Ideas From Your Discipline",
                lines: d.graduateGuide.businessIdeasFromDiscipline.map(
                  (b) =>
                    `${b.name} (${b.startupCapitalTier}): ${b.concept} | Customers: ${b.targetCustomers} | 30-Day Validation: ${b.first30DaysValidation}`
                ),
              });
            }
          }
        }
      } else if (reportId) {
        const docRef = db.collection("users").doc(userId).collection("career_reports").doc(reportId);
        const snap = await docRef.get();
        if (!snap.exists) {
          throw new HttpsError("not-found", "Career report not found");
        }
        updateRef = docRef;
        const report = snap.data() || {};
        title = report.career_title || "Career Report";
        subtitle = `Generated: ${new Date().toLocaleDateString()}`;
        if (report.detail_json && typeof report.detail_json === "object") {
          for (const [k, v] of Object.entries(report.detail_json)) {
            sections.push({
              heading: k.replace(/_/g, " "),
              lines: [typeof v === "string" ? v : JSON.stringify(v)],
            });
          }
        } else if (report.detail_text) {
          sections.push({
            heading: "Career Report",
            lines: String(report.detail_text).split("\n").filter(Boolean),
          });
        }
      } else {
        throw new HttpsError("invalid-argument", "assessmentId or reportId is required");
      }

      // Build clean multi-page wrapped PDF
      const pdfDoc = await PDFDocument.create();
      const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
      const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

      const pageWidth = 595.28; // A4
      const pageHeight = 841.89;
      const margin = 46;
      const maxWidth = pageWidth - margin * 2;

      let page = pdfDoc.addPage([pageWidth, pageHeight]);
      let cursorY = pageHeight - margin;

      const ensureSpace = (neededHeight) => {
        if (cursorY - neededHeight < margin) {
          page = pdfDoc.addPage([pageWidth, pageHeight]);
          cursorY = pageHeight - margin;
        }
      };

      const drawWrapped = (text, size, font, color, indent = 0, extraGap = 4) => {
        const lines = wrapText(text, font, size, maxWidth - indent);
        const lineHeight = size + 4.5;
        for (const line of lines) {
          ensureSpace(lineHeight);
          page.drawText(line, { x: margin + indent, y: cursorY, size, font, color });
          cursorY -= lineHeight;
        }
        cursorY -= extraGap;
      };

      // Top Accent Bar
      page.drawRectangle({
        x: 0,
        y: pageHeight - 10,
        width: pageWidth,
        height: 10,
        color: rgb(0.11, 0.45, 0.85),
      });

      drawWrapped(title, 18, fontBold, rgb(0.08, 0.12, 0.24), 0, 2);
      if (subtitle) {
        drawWrapped(subtitle, 9.5, fontRegular, rgb(0.4, 0.45, 0.55), 0, 10);
      }

      for (const sec of sections) {
        ensureSpace(26);
        cursorY -= 4;
        drawWrapped(sec.heading, 12.5, fontBold, rgb(0.11, 0.42, 0.82), 0, 3);
        for (const l of sec.lines) {
          drawWrapped(l, 10, fontRegular, rgb(0.15, 0.18, 0.24), 4, 2.5);
        }
      }

      const pdfBytes = await pdfDoc.save();
      const bucket = admin.storage().bucket();
      const targetId = assessmentId || reportId || "report";
      const filePath = `users/${userId}/career_reports/${targetId}/career_dossier_${Date.now()}.pdf`;
      const file = bucket.file(filePath);
      const token = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
      await file.save(Buffer.from(pdfBytes), {
        contentType: "application/pdf",
        metadata: { metadata: { firebaseStorageDownloadTokens: token } },
        resumable: false,
      });

      const publicUrl = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(filePath)}?alt=media&token=${token}`;

      if (updateRef) {
        await updateRef
          .set(
            { pdfUrl: publicUrl, pdfGeneratedAt: admin.firestore.FieldValue.serverTimestamp() },
            { merge: true }
          )
          .catch(() => {});
      }
      return { ok: true, pdfUrl: publicUrl };
    } catch (error) {
      if (error instanceof HttpsError) throw error;
      console.error("[exportCareerReportPdf] error:", error);
      throw new HttpsError("internal", error.message || "PDF export failed");
    }
  }
);
