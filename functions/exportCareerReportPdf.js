const { onCall, HttpsError } = require("firebase-functions/v2/https");
const admin = require('firebase-admin');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

exports.exportCareerReportPdf = onCall(
  {
    region: "us-central1",
    timeoutSeconds: 60,
  },
  async (request) => {
    try {
      const { userId, reportId } = request.data || {};
      if (!userId || !reportId) {
        throw new HttpsError('invalid-argument', 'userId and reportId are required');
      }
      if (!request.auth || request.auth.uid !== userId) {
        throw new HttpsError('unauthenticated', 'Must be authenticated as the owner');
      }

      const db = admin.firestore();
      const docRef = db.collection('users').doc(userId).collection('career_reports').doc(reportId);
      const snap = await docRef.get();
      if (!snap.exists) {
        throw new HttpsError('not-found', 'Career report not found');
      }
      const report = snap.data() || {};
      const careerTitle = report.career_title || 'Career Report';
      const detailJson = report.detail_json || null;
      const detailText = report.detail_text || '';

      // Build PDF
      const pdfDoc = await PDFDocument.create();
      const page = pdfDoc.addPage();
      const { width, height } = page.getSize();
      const margin = 40;
      const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

      let cursorY = height - margin;
      const drawLine = (text, size = 12, color = rgb(0, 0, 0)) => {
        const wrapped = Array.isArray(text) ? text : [text];
        for (const t of wrapped) {
          if (!t || typeof t !== 'string') continue;
          page.drawText(t, { x: margin, y: cursorY, size, font, color });
          cursorY -= size + 6;
          if (cursorY < margin) {
            const p = pdfDoc.addPage();
            cursorY = p.getSize().height - margin;
          }
        }
      };

      // Header
      drawLine(careerTitle, 18);
      drawLine(`Generated: ${new Date().toLocaleString()}`, 10, rgb(0.4, 0.4, 0.4));
      cursorY -= 6;

      if (detailJson && typeof detailJson === 'object') {
        for (const [section, value] of Object.entries(detailJson)) {
          drawLine(section, 14, rgb(0.1, 0.1, 0.5));
          if (typeof value === 'string') {
            drawLine(value, 12);
          } else if (Array.isArray(value)) {
            for (const item of value) drawLine(`• ${item}`, 12);
          } else if (typeof value === 'object' && value) {
            for (const [k, v] of Object.entries(value)) {
              drawLine(`${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`, 12);
            }
          } else {
            drawLine(String(value), 12);
          }
          cursorY -= 6;
        }
      } else if (detailText) {
        const lines = detailText.split('\n').map((s) => s.trim()).filter(Boolean);
        for (const line of lines) drawLine(line, 12);
      } else {
        drawLine('No detailed report content available.', 12);
      }

      const pdfBytes = await pdfDoc.save();

      // Upload to Storage with download token
      const bucket = admin.storage().bucket();
      const filePath = `users/${userId}/career_reports/${reportId}/report_${Date.now()}.pdf`;
      const file = bucket.file(filePath);
      const token = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
      await file.save(Buffer.from(pdfBytes), {
        contentType: 'application/pdf',
        metadata: { metadata: { firebaseStorageDownloadTokens: token } },
        resumable: false,
      });

      const publicUrl = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(filePath)}?alt=media&token=${token}`;

      await docRef.set({ pdfUrl: publicUrl, pdfGeneratedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
      return { pdfUrl: publicUrl };
    } catch (error) {
      if (error instanceof HttpsError) throw error;
      await admin.firestore().collection('ai_logs').add({
        function: 'exportCareerReportPdf',
        error: error.message,
        timestamp: new Date().toISOString(),
        input: request.data || null,
      });
      throw new HttpsError('internal', 'PDF export failed');
    }
  }
);