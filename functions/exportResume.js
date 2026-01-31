const functions = require('firebase-functions');
const admin = require('firebase-admin');
const { Document, Packer, Paragraph, TextRun } = require('docx');

exports.exportResume = functions.https.onRequest(async (req, res) => {
  try {
    if (req.method !== 'POST') return res.status(405).send('Method Not Allowed');
    const { resumeId, format } = req.body || {};
    if (!resumeId) return res.status(400).json({ error: 'resumeId required' });
    const fmt = (format || 'docx').toLowerCase();

    const db = admin.firestore();
    const resumeRef = db.collection('resumes').doc(resumeId);
    const doc = await resumeRef.get();
    if (!doc.exists) return res.status(404).json({ error: 'resume not found' });
    const resume = doc.data() || {};

    // Load latest generated content
    const genDoc = await resumeRef.collection('generated').doc('latest').get();
    const payload = genDoc.exists ? (genDoc.data() || {}).payload : null;

    if (fmt === 'docx') {
      const title = resume.title || 'Resume';
      const summary = (resume.summary || payload?.summary || payload?.text || '') + '';
      const skills = Array.isArray(resume.skills) ? resume.skills.join(', ') : '';
      const paragraphs = [];
      paragraphs.push(new Paragraph({ children: [new TextRun({ text: title, bold: true, size: 28 })] }));
      if (summary) paragraphs.push(new Paragraph(summary));
      if (skills) paragraphs.push(new Paragraph(`Skills: ${skills}`));

      const docx = new Document({ sections: [{ properties: {}, children: paragraphs }] });
      const buffer = await Packer.toBuffer(docx);

      const bucket = admin.storage().bucket();
      const path = `resumes/${resume.userId || 'unknown'}/${resumeId}/resume_${Date.now()}.docx`;
      const file = bucket.file(path);
      const token = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
      await file.save(buffer, {
        contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        metadata: { metadata: { firebaseStorageDownloadTokens: token } },
        resumable: false,
      });
      const publicUrl = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
      return res.status(200).json({ ok: true, url: publicUrl });
    }

    return res.status(400).json({ error: `Unsupported format: ${fmt}` });
  } catch (err) {
    console.error('[exportResume] Error', err);
    return res.status(500).json({ error: String(err && err.message || err) });
  }
});