# Akeko+ Resume Builder - Development Document

This document describes the design, UI flow, data model, prompts, backend logic and deployment notes for the Resume Builder feature in Akeko+.

Goals

* Let students build tailored resumes for a target role using guided input and AI rewriting
* Produce ATS optimized resume and downloadable PDF and DOCX
* Store multiple resume versions per user and allow quick edits
* Offer cover letter, ATS score, suggestions and interactive resume chat

Audience

* Frontend devs (Flutter)
* Backend devs (Firebase Cloud Functions)
* AI engineers (prompt design and model selection)

---

# 1. Feature Overview

Core capabilities

* Guided multi-step form that collects user info needed to build a resume
* LLM-driven resume generation and optimization per job role
* Rewriting assistant to improve raw responsibilities and projects
* Multiple resume templates (ATS, Modern, One-page, Skill-based)
* Cover letter generator
* ATS scoring and gap analysis versus target role
* Export to PDF and DOCX
* Save resume versions and allow updates
* Resume chat for iterative edits

Extra capabilities

* Skill gap suggestions and recommended certifications
* Quick LinkedIn summary generator
* Auto-fill from profile data if available

---

# 2. User Journey and Screens

All screens follow the app theme: white background, primary blue #0A66C2, cards with 12px radius, consistent fonts.

Screens

1. Resume Home

* List of saved resumes
* Buttons: Create New Resume, Import from Profile
* CTA to open Resume Chat

2. Create New Resume - Choose Mode

* Quick mode: minimal prompts, fast resume
* Guided mode: multi-step with full detail

3. Guided Form Step 1: Contact & Bio

* Name, email, phone, location
* LinkedIn URL optional
* Short bio / professional summary raw input
* Hint text and example

4. Guided Form Step 2: Education

* Add entries: school, degree, field, start/end, honors, description
* Add multiple

5. Guided Form Step 3: Experience

* Add job: title, company, start/end, responsibilities free text, achievements, metrics
* Optional: Add project entries
* Help button: "Rewrite my responsibility" that opens a small rewrite modal

6. Guided Form Step 4: Skills & Tools

* Add technical skills, soft skills, languages and proficiency
* Tagging UI

7. Guided Form Step 5: Certifications & Awards

* Add certificates, link, issuing body, date

8. Guided Form Step 6: Target Role & Preferences

* Target job title(s)
* Industry or role keywords
* Seniority level: entry / mid / senior
* Preferred resume template: ATS / Modern / One-page / Skill-based

9. Review Page

* Show generated draft from LLM
* Toggle between templates
* Buttons: Edit Section, Improve Wording, Ask AI to Reword for ATS, Generate Cover Letter, Get ATS Score

10. Download / Export

* Export as PDF or DOCX
* Show saved version with timestamp

11. Resume Chat

* Chat interface where user asks the resume to be improved or tailored
* Messages include diffs, suggested rewrites, intent buttons

12. Resume Version History

* List of saved versions with preview and restore option

---

# 3. UI Interaction Details

* Each add-entry form validates fields. Phone and email required for contact.
* "Rewrite responsibility" opens a small modal: user pastes raw bullet, chooses tone (formal, concise, achievement-focused) then sends to LLM for rewrite, displays multiple rewrite options.
* On Review page user can accept rewrite or edit manually.
* Live preview shows how the resume will look in chosen template.

Accessibility

* Font sizes as defined globally
* Alt text for icons
* High contrast in dark mode

---

# 4. Firestore Data Model

Top-level collection: /resumes

```
/resumes/{resumeId}
{
  userId: string,
  title: string,
  template: "ats" | "modern" | "onepage" | "skill",
  targetRoles: ["Software Engineer", "Frontend Developer"],
  seniority: "entry" | "mid" | "senior",
  createdAt: timestamp,
  updatedAt: timestamp,
  status: "draft" | "generated" | "published",
  version: number,
  aiMetadata: {
    provider: "gemini" | "openai" | "deepseek",
    model: "gpt-4.1",
    promptVersion: "v1"
  }
}

/resumes/{resumeId}/contact (doc)
/resumes/{resumeId}/education/{eduId}
/resumes/{resumeId}/experience/{expId}
/resumes/{resumeId}/skills (doc)
/resumes/{resumeId}/certifications/{certId}
/resumes/{resumeId}/generated/{versionId}
{
  contentHtml: string,  // for preview
  contentDocxUrl: string, // storage link
  contentPdfUrl: string, // storage link
  summary: string,
  atsScore: number,
  aiResponse: {...}
}
```

Notes

* Store generated PDF and DOCX in Firebase Storage under `resumes/{userId}/{resumeId}/{version}.pdf` to reduce re-generation cost.
* Generated HTML used for preview and converting to PDF on Cloud Functions.

---

# 5. Prompt Templates

All prompts stored in Firestore `exam_prep/system_prompts` or a separate `resume_prompts` collection.

## Root system prompt for resume generation

```
You are an expert career coach and resume writer. Use the user provided information to craft a concise, ATS-friendly resume. Output JSON with sections: header, summary, education[], experience[], skills[], certifications[], optional: projects[]. Tailor language to the target role: {{targetRole}}. Use action verbs and quantify achievements where possible. Keep length to one page for entry level, two pages for senior.
```

## Prompt: Rewrite Responsibility

```
Rewrite the following raw bullet to be concise and achievement-oriented. Use metrics if applicable. Tone: {{tone}}. Input: {{rawText}}. Output a single-line bullet.
```

## Prompt: ATS Optimization

```
Analyze the resume and target role, return an ATS score 0-100 and list missing keywords and suggested edits. Provide a short plan to improve the score.
```

## Prompt: Cover Letter Generator

```
Write a 3-paragraph cover letter for the target role {{targetRole}} using resume highlights: {{highlights}}. Tone: professional and confident. Keep format: Intro, Value proposition, Closing.
```

## Prompt: Skill Gap Analysis

```
Compare the user's skills to job role requirements and list missing skills and recommended certifications or projects with short action steps.
```

## Prompt: Short LinkedIn Summary

```
Write a 2-sentence LinkedIn summary reflecting the user's profile and target role.
```

---

# 6. Backend Logic and Cloud Functions

Key responsibilities for functions

* Generate resume HTML and DOCX and PDF
* Call LLM for generation and rewriting
* ATS scoring and keyword analysis
* Save generated assets to Storage
* Handle versioning and caching

Example functions list

1. generateResume(resumeId, options)
2. rewriteBullet(rawText, tone)
3. generateCoverLetter(resumeId)
4. calculateAtsScore(resumeId, targetRole)
5. exportResume(resumeId, format)
6. resumeChat(sessionId, message)

Flow: generateResume

1. Load user resume data from Firestore
2. Fetch prompt templates and provider settings
3. Build prompt and call LLM
4. Parse LLM JSON output
5. Render HTML templates using the JSON
6. Convert HTML to PDF and DOCX via LibreOffice headless or a Node library like docx and puppeteer
7. Store files in Firebase Storage and save generated doc entry in Firestore

Security

* All functions validate auth and check resume ownership
* Use Firebase Functions secrets for API keys

---

# 7. PDF and DOCX Generation Options

Options to convert HTML to PDF and DOCX

* Use Puppeteer to render HTML and export PDF
* Use docx library to programmatically build .docx
* Use LibreOffice in Cloud Run to convert HTML to DOCX if complex styling required

Caching

* Save PDF/DOCX to Storage and store URL in Firestore
* If user requests same version, return stored file

---

# 8. Model Selection and Cost Optimization

* Use DeepSeek or Gemini for frequent rewrite and scoring calls to save costs
* Use higher-quality models (OpenAI/Gemini-pro) for final resume generation or cover letter if needed
* Cache outputs and reuse where possible
* Track token usage per resume generation and set soft limits

---

# 9. Security and Privacy

* Resumes contain personal data. Apply strict Firestore rules
* Only resume owner and admins can read/write
* Secure Storage buckets with proper IAM
* Encrypt sensitive fields if required
* Add a user consent step for saving personal data

Example Firestore rule snippet

```
match /resumes/{resumeId} {
  allow read, write: if request.auth.uid == resource.data.userId;
}
```

---

# 10. QA and Testing

* Unit tests for prompt builders and parsing
* Integration tests for Cloud Functions using emulator
* Security test for Firestore rules
* Manual QA for PDF/DOCX styling across devices

---

# 11. UX and Edge Cases

* If user has no experience, prompt LLM to create project based achievements based on coursework
* Allow user to remove or hide personal contact fields in shared resumes
* Provide a "private" toggle for resumes not meant for public

---

# 12. Roadmap and MVP

MVP scope

* Guided form with Generate Resume using LLM
* Save resume to Firestore
* Export PDF and DOCX
* Basic ATS scoring

Phase 2

* Resume chat and iterative rewriting
* Multiple templates and design options
* Cover letter and LinkedIn summary
* Skill gap analysis and certification suggestions

Phase 3

* Integrate automated role matching to scholarship and mentor features
* Resume sharing and apply via platform

---

# 13. Developer Handoff Notes

* Provide frontend with API endpoints and example payloads
* Provide sample prompt responses for parsing tests
* Document expected JSON schema returned by LLM

---

# End of Document

If you want I can now add the Firestore rules, full Cloud Functions code templates for resume operations, or the exact HTML templates for each resume style. Tell me which next.
