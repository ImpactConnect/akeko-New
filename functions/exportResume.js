const functions = require('firebase-functions');
const admin = require('firebase-admin');
const cors = require('cors')({ origin: true });
const { verifyBearerToken, isAdminUser } = require('./utils/httpAuthGuard');
const {
  BorderStyle,
  Document,
  Packer,
  Paragraph,
  TextRun,
} = require('docx');

function sectionHeading(label) {
  return new Paragraph({
    spacing: { before: 240, after: 80 },
    border: {
      bottom: { style: BorderStyle.SINGLE, size: 6, color: 'CBD5E1' },
    },
    children: [
      new TextRun({
        text: label.toUpperCase(),
        bold: true,
        size: 20,
        color: '0077B5',
      }),
    ],
  });
}

function splitBullets(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x || '').replace(/^[•\-*]\s*/, '').trim()).filter(Boolean);
  }
  return String(raw)
    .split(/\r?\n/)
    .map((line) => line.replace(/^[•\-*]\s*/, '').trim())
    .filter(Boolean);
}

exports.exportResume = functions.https.onRequest((req, res) => {
  cors(req, res, async () => {
    try {
      if (req.method !== 'POST') return res.status(405).send('Method Not Allowed');
      const decoded = await verifyBearerToken(req, res);
      if (!decoded) return;

      const { resumeId, format } = req.body || {};
      if (!resumeId || typeof resumeId !== 'string') {
        return res.status(400).json({ error: 'resumeId required' });
      }
      const fmt = (format || 'docx').toLowerCase();

      const db = admin.firestore();
      const resumeRef = db.collection('resumes').doc(resumeId);
      const snap = await resumeRef.get();
      if (!snap.exists) return res.status(404).json({ error: 'resume not found' });
      const resume = snap.data() || {};
      const ownerUid = resume.userId || resume.uid || null;
      if (ownerUid !== decoded.uid && resume.isPublic !== true && !(await isAdminUser(decoded, db))) {
        return res.status(403).json({ error: 'Forbidden' });
      }

      if (fmt !== 'docx') {
        return res.status(400).json({ error: `Unsupported format: ${fmt}` });
      }

      const contact = resume.contactInfo || {};
      const fullName = String(resume.fullName || resume.title || 'Candidate Resume');
      const headline = String(resume.headline || '');
      const contactLine = [
        resume.email || contact.email,
        resume.phone || contact.phone,
        resume.location || contact.location,
        resume.linkedin || contact.linkedin,
        resume.portfolioUrl || contact.portfolio,
      ]
        .filter(Boolean)
        .join('  |  ');

      const paragraphs = [];

      // Header
      paragraphs.push(
        new Paragraph({
          spacing: { after: 60 },
          children: [new TextRun({ text: fullName, bold: true, size: 36, color: '0F172A' })],
        })
      );
      if (headline) {
        paragraphs.push(
          new Paragraph({
            spacing: { after: 60 },
            children: [new TextRun({ text: headline, bold: true, size: 22, color: '0077B5' })],
          })
        );
      }
      if (contactLine) {
        paragraphs.push(
          new Paragraph({
            spacing: { after: 140 },
            children: [new TextRun({ text: contactLine, size: 19, color: '475569' })],
          })
        );
      }

      // Summary
      const summary = String(resume.summary || '').trim();
      if (summary) {
        paragraphs.push(sectionHeading('Professional Summary'));
        paragraphs.push(
          new Paragraph({
            spacing: { after: 120 },
            children: [new TextRun({ text: summary, size: 20, color: '1E293B' })],
          })
        );
      }

      // Experience
      const experience = Array.isArray(resume.experience) ? resume.experience : [];
      if (experience.length > 0) {
        paragraphs.push(sectionHeading('Experience'));
        experience.forEach((exp) => {
          const role = String(exp.title || exp.role || '').trim();
          const company = String(exp.company || exp.organization || '').trim();
          const period = String(exp.period || exp.dates || '').trim();
          if (role || company) {
            paragraphs.push(
              new Paragraph({
                spacing: { before: 120, after: 40 },
                children: [
                  new TextRun({ text: role, bold: true, size: 21, color: '0F172A' }),
                  ...(company
                    ? [new TextRun({ text: ` — ${company}`, bold: true, size: 21, color: '475569' })]
                    : []),
                  ...(period
                    ? [new TextRun({ text: `   (${period})`, italics: true, size: 19, color: '64748B' })]
                    : []),
                ],
              })
            );
          }
          const bullets = splitBullets(exp.bullets || exp.achievements || exp.responsibilities);
          bullets.forEach((b) => {
            paragraphs.push(
              new Paragraph({
                bullet: { level: 0 },
                spacing: { after: 40 },
                children: [new TextRun({ text: b, size: 20, color: '1E293B' })],
              })
            );
          });
        });
      }

      // Projects
      const projects = Array.isArray(resume.projects) ? resume.projects : [];
      if (projects.length > 0) {
        paragraphs.push(sectionHeading('Projects & Portfolio'));
        projects.forEach((proj) => {
          const name = String(proj.name || proj.title || '').trim();
          const tech = String(proj.technologies || '').trim();
          const link = String(proj.link || proj.url || '').trim();
          if (name) {
            paragraphs.push(
              new Paragraph({
                spacing: { before: 100, after: 40 },
                children: [
                  new TextRun({ text: name, bold: true, size: 21, color: '0F172A' }),
                  ...(tech ? [new TextRun({ text: `  [${tech}]`, size: 19, color: '0077B5' })] : []),
                  ...(link ? [new TextRun({ text: `  ·  ${link}`, size: 18, color: '64748B' })] : []),
                ],
              })
            );
          }
          splitBullets(proj.description || proj.bullets).forEach((b) => {
            paragraphs.push(
              new Paragraph({
                bullet: { level: 0 },
                spacing: { after: 40 },
                children: [new TextRun({ text: b, size: 20, color: '1E293B' })],
              })
            );
          });
        });
      }

      // Education
      const education = Array.isArray(resume.education) ? resume.education : [];
      if (education.length > 0) {
        paragraphs.push(sectionHeading('Education'));
        education.forEach((edu) => {
          const degree = String(edu.degree || edu.program || '').trim();
          const inst = String(edu.institution || edu.school || '').trim();
          const year = String(edu.year || edu.graduationYear || '').trim();
          const gpa = String(edu.gpa || '').trim();
          paragraphs.push(
            new Paragraph({
              spacing: { before: 80, after: 20 },
              children: [
                new TextRun({ text: degree, bold: true, size: 21, color: '0F172A' }),
                ...(year ? [new TextRun({ text: `   (${year})`, size: 19, color: '64748B' })] : []),
              ],
            })
          );
          if (inst || gpa) {
            paragraphs.push(
              new Paragraph({
                spacing: { after: 60 },
                children: [
                  new TextRun({
                    text: [inst, gpa].filter(Boolean).join(' · '),
                    size: 20,
                    color: '475569',
                  }),
                ],
              })
            );
          }
        });
      }

      // Skills (flat or categorized)
      const rawSkills = resume.skills;
      const techSkills = Array.isArray(rawSkills)
        ? rawSkills.filter(Boolean).map(String)
        : Array.isArray(rawSkills?.technical)
          ? rawSkills.technical.map(String)
          : [];
      const softSkills = Array.isArray(resume.softSkills)
        ? resume.softSkills.filter(Boolean).map(String)
        : Array.isArray(rawSkills?.soft)
          ? rawSkills.soft.map(String)
          : [];
      const languages = Array.isArray(resume.languages)
        ? resume.languages.filter(Boolean).map(String)
        : Array.isArray(rawSkills?.languages)
          ? rawSkills.languages.map(String)
          : [];

      if (techSkills.length > 0 || softSkills.length > 0 || languages.length > 0) {
        paragraphs.push(sectionHeading('Core Skills & Tools'));
        if (techSkills.length > 0) {
          paragraphs.push(
            new Paragraph({
              spacing: { after: 40 },
              children: [
                new TextRun({ text: 'Technical & Tools: ', bold: true, size: 20 }),
                new TextRun({ text: techSkills.join(', '), size: 20, color: '1E293B' }),
              ],
            })
          );
        }
        if (softSkills.length > 0) {
          paragraphs.push(
            new Paragraph({
              spacing: { after: 40 },
              children: [
                new TextRun({ text: 'Core Competencies: ', bold: true, size: 20 }),
                new TextRun({ text: softSkills.join(', '), size: 20, color: '1E293B' }),
              ],
            })
          );
        }
        if (languages.length > 0) {
          paragraphs.push(
            new Paragraph({
              spacing: { after: 40 },
              children: [
                new TextRun({ text: 'Languages: ', bold: true, size: 20 }),
                new TextRun({ text: languages.join(', '), size: 20, color: '1E293B' }),
              ],
            })
          );
        }
      }

      // Certifications
      const certs = Array.isArray(resume.certifications) ? resume.certifications : [];
      if (certs.length > 0) {
        paragraphs.push(sectionHeading('Certifications & Licenses'));
        certs.forEach((c) => {
          const line = [c.name, c.issuer, c.date].filter(Boolean).join(' · ');
          if (line) {
            paragraphs.push(
              new Paragraph({
                bullet: { level: 0 },
                spacing: { after: 40 },
                children: [new TextRun({ text: line, size: 20, color: '1E293B' })],
              })
            );
          }
        });
      }

      // Achievements & Leadership
      const achievements = (Array.isArray(resume.achievements) ? resume.achievements : [])
        .map((a) => String(a || '').trim())
        .filter(Boolean);
      if (achievements.length > 0) {
        paragraphs.push(sectionHeading('Achievements & Leadership'));
        achievements.forEach((a) => {
          paragraphs.push(
            new Paragraph({
              bullet: { level: 0 },
              spacing: { after: 40 },
              children: [new TextRun({ text: a, size: 20, color: '1E293B' })],
            })
          );
        });
      }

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
    } catch (err) {
      console.error('[exportResume] Error', err);
      return res.status(500).json({ error: String((err && err.message) || err) });
    }
  });
});
