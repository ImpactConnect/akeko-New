const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const admin = require("firebase-admin");
const { callLLMProvider, loadTutorProviderConfig } = require("./utils/aiHandler");
const { getCreditCost, checkAndDeductCredits, refundCredits } = require("./utils/creditHandler");

const OPENAI_API_KEY = defineSecret("OPENAI_API_KEY");
const GEMINI_API_KEY = defineSecret("GEMINI_API_KEY");

async function runWithCreditReservation(uid, actionKey, workFn) {
  const cost = await getCreditCost(actionKey);
  await checkAndDeductCredits(uid, cost);
  try {
    return await workFn();
  } catch (err) {
    await refundCredits(uid, cost, `Refund: ${actionKey} failed`).catch(() => {});
    throw err;
  }
}

if (!admin.apps.length) {
  admin.initializeApp();
}

function cleanJsonResponse(raw) {
  return String(raw || "")
    .replace(/```json/gi, "")
    .replace(/```/g, "")
    .trim();
}

function isSafePublicUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    !host ||
    host === "localhost" ||
    host === "0.0.0.0" ||
    host === "::" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.startsWith("fe80:") ||
    host.startsWith("fc") ||
    host.startsWith("fd") ||
    host.startsWith("::ffff:") ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    return null;
  }
  return parsed;
}

async function fetchPublicHtmlWithSafeRedirects(startUrl, signal, maxRedirects = 3) {
  let currentUrl = startUrl;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const response = await fetch(currentUrl.toString(), {
      method: "GET",
      redirect: "manual",
      signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; AkekoScholarBot/1.0; +https://akeko.app)",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });
    if (response.status >= 300 && response.status < 400) {
      const loc = response.headers.get("location");
      if (!loc) return response;
      const nextUrl = isSafePublicUrl(new URL(loc, currentUrl).toString());
      if (!nextUrl) {
        throw new Error("Blocked unsafe redirect target");
      }
      currentUrl = nextUrl;
      continue;
    }
    return response;
  }
  throw new Error("Too many redirects");
}

function extractHtmlSignals(html) {
  const jsonLdBlocks = [];
  const ldRegex = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = ldRegex.exec(html)) !== null && jsonLdBlocks.length < 4) {
    const content = m[1].trim();
    if (content && /JobPosting|EducationalOccupationalProgram|MonetaryGrant|description/i.test(content)) {
      jsonLdBlocks.push(content.slice(0, 6000));
    }
  }

  const getMeta = (nameOrProp) => {
    const re = new RegExp(
      `<meta[^>]+(?:name|property)=["']${nameOrProp}["'][^>]+content=["']([^"']+)["']`,
      "i"
    );
    const match = html.match(re);
    return match ? match[1] : "";
  };

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const pageTitle = titleMatch ? titleMatch[1].replace(/\s+/g, " ").trim() : "";
  const ogTitle = getMeta("og:title");
  const ogSite = getMeta("og:site_name");
  const ogDesc = getMeta("og:description") || getMeta("description");

  const strippedText = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
    .replace(/<footer[\s\S]*?<\/footer>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#39;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 11000);

  return {
    pageTitle,
    ogTitle,
    ogSite,
    ogDesc,
    jsonLd: jsonLdBlocks.join("\n---\n").slice(0, 8000),
    bodyText: strippedText,
  };
}

/**
 * 1. Extract structured job/scholarship/internship opening details from a public URL.
 * Gracefully reports blocked/login-walled pages without bypassing any site access controls.
 */
exports.extractJobPostingFromUrl = onCall(
  { region: "us-central1", memory: "512MiB", timeoutSeconds: 45, secrets: [OPENAI_API_KEY, GEMINI_API_KEY] },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in required to extract job links.");
    }

    const rawUrl = String(request.data?.url || "").trim();
    const parsedUrl = isSafePublicUrl(rawUrl);
    if (!parsedUrl) {
      throw new HttpsError("invalid-argument", "Please paste a valid public http(s) job or scholarship link.");
    }

    let html = "";
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      const response = await fetchPublicHtmlWithSafeRedirects(parsedUrl, controller.signal);
      clearTimeout(timer);

      if (response.status === 401 || response.status === 403 || response.status === 429) {
        return {
          ok: false,
          blocked: true,
          message:
            "This site restricts automated previews or requires sign-in (common on LinkedIn, Workday, or private portals). Copy and paste the job description text below and AI will tailor your CV immediately!",
        };
      }
      if (!response.ok) {
        return {
          ok: false,
          blocked: true,
          message: `Could not fetch that link (HTTP ${response.status}). Copy and paste the job text below instead.`,
        };
      }
      html = await response.text();
    } catch (err) {
      return {
        ok: false,
        blocked: true,
        message:
          "That link timed out or could not be fetched directly. Copy and paste the job description text below and AI will extract & tailor your CV immediately.",
      };
    }

    const signals = extractHtmlSignals(html);
    const combinedLen = signals.jsonLd.length + signals.bodyText.length;
    if (
      combinedLen < 220 ||
      /verify you are human|captcha|access denied|sign in to view|authwall/i.test(
        `${signals.pageTitle} ${signals.bodyText.slice(0, 600)}`
      )
    ) {
      return {
        ok: false,
        blocked: true,
        message:
          "This page appears to require sign-in or interactive loading before showing the full posting. Paste the job description text below so AI can tailor your CV accurately.",
      };
    }

    const modelCfg = await loadTutorProviderConfig();
    const prompt = `Extract structured opening details from this web page for a job, internship, scholarship, or fellowship posting.

SOURCE URL: ${parsedUrl.toString()}
PAGE TITLE: ${signals.pageTitle}
OG TITLE: ${signals.ogTitle}
OG SITE: ${signals.ogSite}
META DESCRIPTION: ${signals.ogDesc}
${signals.jsonLd ? `\nJSON-LD DATA:\n${signals.jsonLd}\n` : ""}
PAGE TEXT:
${signals.bodyText}

Return ONLY valid JSON (no markdown fences) with this exact shape:
{
  "jobTitle": "Exact Role or Scholarship Title",
  "company": "Organization or Sponsor Name",
  "location": "City/Country or Remote",
  "opportunityType": "job | internship | scholarship | fellowship",
  "seniority": "Student / Intern / Entry-Level / Mid-Level / Senior / Postgraduate",
  "deadline": "Application deadline if mentioned, else empty string",
  "requiredSkills": ["skill 1", "skill 2", "..."],
  "preferredSkills": ["nice-to-have 1", "..."],
  "keyResponsibilities": ["bullet 1", "bullet 2", "..."],
  "qualifications": ["requirement 1", "requirement 2", "..."],
  "cleanJobDescription": "Clean, comprehensive 150-350 word summary of role requirements, responsibilities, and desired qualifications suitable for ATS keyword matching and CV tailoring."
}`;

    const raw = await runWithCreditReservation(request.auth.uid, "resume_extract_url", () =>
      callLLMProvider(modelCfg, [
        { role: "system", content: "You extract factual job/scholarship details as strict JSON only." },
        { role: "user", content: prompt },
      ])
    );

    let extracted;
    try {
      extracted = JSON.parse(cleanJsonResponse(raw));
    } catch {
      return {
        ok: false,
        blocked: true,
        message:
          "We fetched the page but could not reliably parse the posting structure. Please paste the job description text below.",
      };
    }

    return {
      ok: true,
      blocked: false,
      sourceUrl: parsedUrl.toString(),
      extracted: {
        jobTitle: String(extracted.jobTitle || signals.ogTitle || signals.pageTitle || ""),
        company: String(extracted.company || signals.ogSite || parsedUrl.hostname),
        location: String(extracted.location || ""),
        opportunityType: String(extracted.opportunityType || "job"),
        seniority: String(extracted.seniority || ""),
        deadline: String(extracted.deadline || ""),
        requiredSkills: Array.isArray(extracted.requiredSkills)
          ? extracted.requiredSkills.slice(0, 15).map(String)
          : [],
        preferredSkills: Array.isArray(extracted.preferredSkills)
          ? extracted.preferredSkills.slice(0, 10).map(String)
          : [],
        keyResponsibilities: Array.isArray(extracted.keyResponsibilities)
          ? extracted.keyResponsibilities.slice(0, 8).map(String)
          : [],
        qualifications: Array.isArray(extracted.qualifications)
          ? extracted.qualifications.slice(0, 8).map(String)
          : [],
        cleanJobDescription: String(extracted.cleanJobDescription || signals.ogDesc || ""),
      },
    };
  }
);

/**
 * 2. Create a truthful, ATS-tailored copy of the candidate's CV for a specific job/scholarship opening.
 */
exports.tailorResumeForOpening = onCall(
  { region: "us-central1", memory: "512MiB", timeoutSeconds: 60, secrets: [OPENAI_API_KEY, GEMINI_API_KEY] },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in required to tailor your resume.");
    }

    const {
      resume = {},
      jobTitle = "",
      company = "",
      jobDescription = "",
      opportunityType = "job",
      sourceUrl = "",
    } = request.data || {};

    if (!jobTitle && !jobDescription) {
      throw new HttpsError("invalid-argument", "Provide a target job title or job description.");
    }

    const modelCfg = await loadTutorProviderConfig();
    const prompt = `You are an elite Executive Career Coach and ATS Resume Strategist.
Tailor the candidate's existing resume for this specific ${opportunityType} opening WITHOUT EVER fabricating fake companies, fake degrees, or fake jobs.
You MAY reframe existing experience, project bullets, summary, headline, and skills ordering using the STAR/XYZ formula and truthful matching keywords from the opening.

TARGET OPENING:
- Title: ${jobTitle}
- Organization: ${company}
- Type: ${opportunityType}
${sourceUrl ? `- URL: ${sourceUrl}` : ""}
- Description & Requirements:
${String(jobDescription).slice(0, 4500)}

CANDIDATE'S CURRENT RESUME (TRUTH SOURCE):
${JSON.stringify(
      {
        fullName: resume.fullName,
        headline: resume.headline,
        summary: resume.summary,
        experience: resume.experience || [],
        projects: resume.projects || [],
        education: resume.education || [],
        skills: resume.skills || [],
        softSkills: resume.softSkills || [],
        certifications: resume.certifications || [],
        achievements: resume.achievements || [],
      },
      null,
      2
    )}

Return ONLY valid JSON (no markdown fences) with this exact shape:
{
  "headline": "Sharp tailored headline aligned to the opening",
  "summary": "Compelling 3-sentence tailored summary emphasizing candidate's truthful alignment & measurable strengths",
  "experience": [
    {
      "id": "keep original id",
      "title": "original title",
      "company": "original company",
      "period": "original period",
      "bullets": "• Action verb + measurable impact tailored to target keywords\\n• Second crisp STAR bullet"
    }
  ],
  "projects": [
    {
      "id": "keep original id",
      "name": "original project name",
      "technologies": "tech/tools",
      "link": "original link",
      "description": "• Tailored outcome-driven project bullet"
    }
  ],
  "skills": ["most relevant truthful technical/domain skills ordered first"],
  "softSkills": ["relevant core competencies"],
  "achievements": ["refined high-impact achievements"],
  "projectedAtsScore": 88,
  "matchedKeywords": ["keyword 1", "keyword 2"],
  "missingSkillGaps": ["genuine skill in JD the candidate should learn or add if truthful"],
  "tailoringNotes": [
    "Rewrote headline & summary to spotlight ...",
    "Reordered skills to prioritize ...",
    "Strengthened experience bullets with action verbs and role keywords"
  ]
}`;

    const tailored = await runWithCreditReservation(request.auth.uid, "resume_tailor", async () => {
      const raw = await callLLMProvider(modelCfg, [
        {
          role: "system",
          content:
            "You output strict JSON only. Never invent fictional jobs, companies, or degrees.",
        },
        { role: "user", content: prompt },
      ]);
      try {
        return JSON.parse(cleanJsonResponse(raw));
      } catch {
        throw new HttpsError("internal", "Could not parse tailored resume output. Please try again.");
      }
    });

    return {
      ok: true,
      tailored: {
        headline: String(tailored.headline || resume.headline || ""),
        summary: String(tailored.summary || resume.summary || ""),
        experience: Array.isArray(tailored.experience)
          ? tailored.experience.map((e, i) => ({
              id: String(e.id || `exp-${i}`),
              title: String(e.title || ""),
              company: String(e.company || ""),
              period: String(e.period || ""),
              bullets: Array.isArray(e.bullets)
                ? e.bullets.map((b) => `• ${String(b).replace(/^[•\-*]\s*/, "")}`).join("\n")
                : String(e.bullets || ""),
            }))
          : resume.experience || [],
        projects: Array.isArray(tailored.projects)
          ? tailored.projects.map((p, i) => ({
              id: String(p.id || `proj-${i}`),
              name: String(p.name || ""),
              technologies: String(p.technologies || ""),
              link: String(p.link || ""),
              description: String(p.description || ""),
            }))
          : resume.projects || [],
        skills: Array.isArray(tailored.skills)
          ? tailored.skills.map(String).filter(Boolean)
          : resume.skills || [],
        softSkills: Array.isArray(tailored.softSkills)
          ? tailored.softSkills.map(String).filter(Boolean)
          : resume.softSkills || [],
        achievements: Array.isArray(tailored.achievements)
          ? tailored.achievements.map(String).filter(Boolean)
          : resume.achievements || [],
        projectedAtsScore: Math.max(
          50,
          Math.min(99, Number(tailored.projectedAtsScore || 85))
        ),
        matchedKeywords: Array.isArray(tailored.matchedKeywords)
          ? tailored.matchedKeywords.map(String)
          : [],
        missingSkillGaps: Array.isArray(tailored.missingSkillGaps)
          ? tailored.missingSkillGaps.map(String)
          : [],
        tailoringNotes: Array.isArray(tailored.tailoringNotes)
          ? tailored.tailoringNotes.map(String)
          : [],
      },
    };
  }
);

/**
 * 3. Parse an uploaded PDF/DOCX extracted text or pasted resume into structured WebResumeDocument
 * fields, with optional optimization for a target role.
 */
exports.parseAndOptimizeUploadedResume = onCall(
  { region: "us-central1", memory: "512MiB", timeoutSeconds: 60, secrets: [OPENAI_API_KEY, GEMINI_API_KEY] },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in required to import a resume.");
    }

    const {
      resumeText = "",
      targetRole = "",
      targetCompany = "",
      jobDescription = "",
      optimizeBullets = true,
    } = request.data || {};

    const cleanText = String(resumeText || "").trim();
    if (cleanText.length < 40) {
      throw new HttpsError(
        "invalid-argument",
        "Resume text is too short. Upload a readable PDF/DOCX or paste your CV text."
      );
    }

    const modelCfg = await loadTutorProviderConfig();
    const prompt = `Parse this candidate's existing resume text into a clean, structured JSON object.${
      optimizeBullets
        ? ` Also polish grammar and strengthen experience/project bullets with crisp STAR action verbs${
            targetRole ? ` oriented toward "${targetRole}"${targetCompany ? ` at ${targetCompany}` : ""}` : ""
          } without fabricating any facts.`
        : " Preserve facts faithfully."
    }

${jobDescription ? `TARGET JOB DESCRIPTION:\n${String(jobDescription).slice(0, 2500)}\n` : ""}
RAW RESUME TEXT:
${cleanText.slice(0, 11000)}

Return ONLY valid JSON (no markdown fences) matching this exact shape:
{
  "fullName": "",
  "headline": "",
  "email": "",
  "phone": "",
  "location": "",
  "linkedin": "",
  "portfolioUrl": "",
  "summary": "",
  "experience": [
    { "id": "exp-1", "title": "", "company": "", "period": "", "bullets": "• Bullet 1\\n• Bullet 2" }
  ],
  "projects": [
    { "id": "proj-1", "name": "", "technologies": "", "link": "", "description": "• Outcome" }
  ],
  "education": [
    { "id": "edu-1", "degree": "", "institution": "", "year": "", "gpa": "" }
  ],
  "skills": ["Technical or domain skill 1"],
  "softSkills": ["Leadership", "Communication"],
  "languages": ["English"],
  "certifications": [
    { "id": "cert-1", "name": "", "issuer": "", "date": "" }
  ],
  "achievements": ["Award or leadership highlight"],
  "importSummary": "1-2 sentence note on what was extracted and improved."
}`;

    const parsed = await runWithCreditReservation(request.auth.uid, "resume_optimize", async () => {
      const raw = await callLLMProvider(modelCfg, [
        { role: "system", content: "You are a precision resume parser. Return strict JSON only." },
        { role: "user", content: prompt },
      ]);
      try {
        return JSON.parse(cleanJsonResponse(raw));
      } catch {
        throw new HttpsError("internal", "Failed to parse uploaded resume structure. Please try again.");
      }
    });

    return {
      ok: true,
      parsed: {
        fullName: String(parsed.fullName || ""),
        headline: String(parsed.headline || ""),
        email: String(parsed.email || ""),
        phone: String(parsed.phone || ""),
        location: String(parsed.location || ""),
        linkedin: String(parsed.linkedin || ""),
        portfolioUrl: String(parsed.portfolioUrl || ""),
        summary: String(parsed.summary || ""),
        experience: Array.isArray(parsed.experience)
          ? parsed.experience.map((e, i) => ({
              id: String(e.id || `exp-${i + 1}`),
              title: String(e.title || ""),
              company: String(e.company || ""),
              period: String(e.period || ""),
              bullets: Array.isArray(e.bullets)
                ? e.bullets.map((b) => `• ${String(b).replace(/^[•\-*]\s*/, "")}`).join("\n")
                : String(e.bullets || ""),
            }))
          : [],
        projects: Array.isArray(parsed.projects)
          ? parsed.projects.map((p, i) => ({
              id: String(p.id || `proj-${i + 1}`),
              name: String(p.name || ""),
              technologies: String(p.technologies || ""),
              link: String(p.link || ""),
              description: String(p.description || ""),
            }))
          : [],
        education: Array.isArray(parsed.education)
          ? parsed.education.map((ed, i) => ({
              id: String(ed.id || `edu-${i + 1}`),
              degree: String(ed.degree || ""),
              institution: String(ed.institution || ""),
              year: String(ed.year || ""),
              gpa: String(ed.gpa || ""),
            }))
          : [],
        skills: Array.isArray(parsed.skills) ? parsed.skills.map(String).filter(Boolean) : [],
        softSkills: Array.isArray(parsed.softSkills)
          ? parsed.softSkills.map(String).filter(Boolean)
          : [],
        languages: Array.isArray(parsed.languages)
          ? parsed.languages.map(String).filter(Boolean)
          : [],
        certifications: Array.isArray(parsed.certifications)
          ? parsed.certifications.map((c, i) => ({
              id: String(c.id || `cert-${i + 1}`),
              name: String(c.name || ""),
              issuer: String(c.issuer || ""),
              date: String(c.date || ""),
            }))
          : [],
        achievements: Array.isArray(parsed.achievements)
          ? parsed.achievements.map(String).filter(Boolean)
          : [],
        importSummary: String(
          parsed.importSummary || "Extracted and structured your CV into editable sections."
        ),
      },
    };
  }
);

/**
 * 4. Generate complete Candidate Positioning Kit:
 * Cover Letter, Scholarship/Fellowship SOP, LinkedIn Headline + About, Cold Recruiter Pitch & 30s Elevator Script.
 */
exports.generateCandidatePositioningKit = onCall(
  { region: "us-central1", memory: "512MiB", timeoutSeconds: 60, secrets: [OPENAI_API_KEY, GEMINI_API_KEY] },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in required to generate your positioning kit.");
    }

    const {
      resume = {},
      jobTitle = "",
      company = "",
      jobDescription = "",
      opportunityType = "job",
      tone = "professional",
    } = request.data || {};

    const modelCfg = await loadTutorProviderConfig();
    const prompt = `You are a top Career Positioning Strategist & Scholarship Admissions Advisor.
Based strictly on this candidate's resume and target opening, generate a cohesive 4-part Opportunity Positioning Kit in a "${tone}" tone.

TARGET OPENING:
- Role / Program: ${jobTitle || resume.targetJobTitle || resume.headline || "Target Opportunity"}
- Organization / Institution: ${company || resume.targetCompany || "Hiring / Admissions Committee"}
- Opportunity Type: ${opportunityType}
- Description: ${String(jobDescription || resume.targetJobDescription || "").slice(0, 3000)}

CANDIDATE RESUME:
${JSON.stringify(
      {
        fullName: resume.fullName,
        headline: resume.headline,
        summary: resume.summary,
        experience: resume.experience || [],
        projects: resume.projects || [],
        education: resume.education || [],
        skills: resume.skills || [],
        achievements: resume.achievements || [],
      },
      null,
      2
    )}

Return ONLY valid JSON (no markdown fences) with this exact shape:
{
  "coverLetter": "Complete 3-4 paragraph tailored cover letter referencing real achievements from the resume.",
  "statementOfPurpose": "Compelling 3-paragraph Scholarship / Fellowship / Admissions Statement of Purpose connecting academic background, projects/impact, and 5-year vision.",
  "linkedinHeadline": "SEO-rich 180-character max LinkedIn headline (Role | Top Skills | Impact focus).",
  "linkedinAbout": "Engaging first-person 2-3 paragraph LinkedIn About section.",
  "coldOutreachMessage": "Crisp 4-sentence LinkedIn DM / cold email to a hiring manager, recruiter, or scholarship coordinator.",
  "elevatorPitch": "Natural 30-second spoken pitch for interviews and networking."
}`;

    const kit = await runWithCreditReservation(request.auth.uid, "resume_positioning", async () => {
      const raw = await callLLMProvider(modelCfg, [
        { role: "system", content: "Return strict JSON only with no markdown fences." },
        { role: "user", content: prompt },
      ]);
      try {
        return JSON.parse(cleanJsonResponse(raw));
      } catch {
        throw new HttpsError("internal", "Could not generate positioning kit. Please try again.");
      }
    });

    return {
      ok: true,
      kit: {
        coverLetter: String(kit.coverLetter || ""),
        statementOfPurpose: String(kit.statementOfPurpose || ""),
        linkedinHeadline: String(kit.linkedinHeadline || ""),
        linkedinAbout: String(kit.linkedinAbout || ""),
        coldOutreachMessage: String(kit.coldOutreachMessage || ""),
        elevatorPitch: String(kit.elevatorPitch || ""),
      },
    };
  }
);

/**
 * 5. Resume-aware AI Coach chat for Resume Studio dialog.
 */
exports.chatResumeCoachV2 = onCall(
  { region: "us-central1", memory: "512MiB", timeoutSeconds: 45, secrets: [OPENAI_API_KEY, GEMINI_API_KEY] },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in required to chat with the AI Resume Coach.");
    }

    const { resume = {}, message = "", history = [], stageLabel = "" } = request.data || {};
    const cleanMsg = String(message || "").trim();
    if (!cleanMsg) {
      throw new HttpsError("invalid-argument", "Message cannot be empty.");
    }

    const modelCfg = await loadTutorProviderConfig();
    const systemPrompt = `You are Akeko+'s Senior Recruiter & Resume Coach helping a candidate (${stageLabel || "Scholar"}) position themselves for jobs, internships, scholarships, and fellowships.
You have their live resume right in front of you:
${JSON.stringify(
      {
        fullName: resume.fullName,
        headline: resume.headline,
        targetJobTitle: resume.targetJobTitle,
        targetCompany: resume.targetCompany,
        summary: resume.summary,
        experience: resume.experience || [],
        projects: resume.projects || [],
        education: resume.education || [],
        skills: resume.skills || [],
        achievements: resume.achievements || [],
      },
      null,
      2
    )}
Give concise, specific, actionable advice quoting their actual bullets, projects, or gaps. When suggesting rewritten bullets, give ready-to-copy STAR/XYZ bullets.`;

    const safeHistory = Array.isArray(history)
      ? history.slice(-10).map((m) => ({
          role: m?.role === "user" ? "user" : "assistant",
          content: String(m?.content || "").slice(0, 1500),
        }))
      : [];

    const reply = await runWithCreditReservation(request.auth.uid, "resume_chat", () =>
      callLLMProvider(modelCfg, [
        { role: "system", content: systemPrompt },
        ...safeHistory,
        { role: "user", content: cleanMsg },
      ])
    );

    return { ok: true, reply: String(reply || "").trim() };
  }
);

/**
 * 6. AI-Powered Resume Creation From Scratch:
 * Turns casual/raw candidate notes + Akeko+ profile into a complete, ATS-structured,
 * STAR-formatted first draft (zero blank-page friction, zero fabricated facts).
 */
exports.generateAiResumeFromScratch = onCall(
  { region: "us-central1", memory: "512MiB", timeoutSeconds: 60, secrets: [OPENAI_API_KEY, GEMINI_API_KEY] },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in required to generate an AI resume.");
    }

    const {
      fullName = "",
      email = "",
      phone = "",
      location = "",
      linkedin = "",
      portfolioUrl = "",
      stageLabel = "",
      documentMode = "job",
      targetRole = "",
      targetCompany = "",
      experienceLevel = "intern_entry",
      rawBackgroundNotes = "",
      educationSummary = "",
      existingSkills = [],
      jobDescription = "",
    } = request.data || {};

    const notesClean = String(rawBackgroundNotes || "").trim();
    const eduClean = String(educationSummary || "").trim();
    if (!notesClean && !eduClean && (!Array.isArray(existingSkills) || existingSkills.length === 0)) {
      throw new HttpsError(
        "invalid-argument",
        "Tell the AI a little about your school, projects, roles, or skills to generate your draft."
      );
    }

    const modelCfg = await loadTutorProviderConfig();
    const prompt = `You are Akeko+'s Senior Career Strategist & ATS Resume Architect.
Create a complete, high-impact, truthfully structured resume from the candidate's raw notes and profile details.

CANDIDATE PROFILE:
- Name: ${fullName}
- Email: ${email} | Phone: ${phone} | Location: ${location}
- LinkedIn: ${linkedin} | Portfolio: ${portfolioUrl}
- Academic / Career Stage: ${stageLabel}
- Resume Purpose Mode: ${documentMode} (${documentMode === "scholarship" ? "Scholarship / Academic Admissions" : documentMode === "internship" ? "SIWES / Internship" : "Job / Graduate Application"})
- Experience Level: ${experienceLevel}
- Target Role / Program: ${targetRole || "Strong general alignment with candidate background"}
- Target Organization / Sponsor: ${targetCompany || "Not specified"}
- Education Context: ${eduClean || "Infer only from notes if mentioned"}
- Seeded Skills: ${Array.isArray(existingSkills) ? existingSkills.join(", ") : ""}

CANDIDATE'S RAW NOTES / BRAIN DUMP:
${notesClean || "Use the education context and skills above to craft a clean academic/early-career CV."}

${jobDescription ? `TARGET POSTING DESCRIPTION:\n${String(jobDescription).slice(0, 2500)}\n` : ""}

CRITICAL RULES:
1. NEVER invent fake employers, fake degrees, fake certifications, or fabricated percentage metrics. If a bullet needs a specific number the user didn't provide, write a strong action-oriented bullet without lying (or note in coachingTips where adding their real number boosts impact).
2. Elevate casual notes into executive, recruiter-ready STAR/XYZ bullets starting with strong past/present action verbs.
3. For students with no formal work experience, elevate projects, coursework, competitions, and campus/community leadership cleanly.
4. Keep summary to 3 crisp, compelling sentences tailored to "${targetRole || documentMode}".

Return ONLY valid JSON (no markdown fences) matching this exact shape:
{
  "headline": "Crisp 5-10 word positioning headline",
  "summary": "3-sentence impactful summary tailored to candidate's stage and goal",
  "experience": [
    {
      "id": "exp-1",
      "title": "Role / Leadership Title",
      "company": "Organization / Club / Company",
      "period": "Dates or Year",
      "bullets": "• Action verb + clear outcome\\n• Second STAR bullet"
    }
  ],
  "projects": [
    {
      "id": "proj-1",
      "name": "Project Title",
      "technologies": "Tools / Stack",
      "link": "",
      "description": "• Problem solved and outcome"
    }
  ],
  "education": [
    {
      "id": "edu-1",
      "degree": "Degree / Certificate / Class",
      "institution": "School / University",
      "year": "Year or Expected Year",
      "gpa": "CGPA / Honours if provided, else empty"
    }
  ],
  "skills": ["Technical or Domain Skill 1", "Skill 2"],
  "softSkills": ["Core Competency 1", "Competency 2"],
  "languages": ["English"],
  "certifications": [
    { "id": "cert-1", "name": "Cert Name if mentioned", "issuer": "Issuer", "date": "Year" }
  ],
  "achievements": ["Award or leadership milestone"],
  "estimatedAtsScore": 84,
  "coachingTips": [
    "Tip 1: e.g. Add your exact team size or user count to bullet 2 under ...",
    "Tip 2: ..."
  ]
}`;

    const gen = await runWithCreditReservation(request.auth.uid, "resume_scratch", async () => {
      const raw = await callLLMProvider(modelCfg, [
        {
          role: "system",
          content: "You output strict JSON only. Transform rough candidate notes into truthful, recruiter-ready resume copy.",
        },
        { role: "user", content: prompt },
      ]);
      try {
        return JSON.parse(cleanJsonResponse(raw));
      } catch {
        throw new HttpsError("internal", "Could not parse AI-generated resume. Please try again.");
      }
    });

    return {
      ok: true,
      generated: {
        headline: String(gen.headline || ""),
        summary: String(gen.summary || ""),
        experience: Array.isArray(gen.experience)
          ? gen.experience.map((e, i) => ({
              id: String(e.id || `exp-${i + 1}`),
              title: String(e.title || ""),
              company: String(e.company || ""),
              period: String(e.period || ""),
              bullets: Array.isArray(e.bullets)
                ? e.bullets.map((b) => `• ${String(b).replace(/^[•\-*]\s*/, "")}`).join("\n")
                : String(e.bullets || ""),
            }))
          : [],
        projects: Array.isArray(gen.projects)
          ? gen.projects.map((p, i) => ({
              id: String(p.id || `proj-${i + 1}`),
              name: String(p.name || ""),
              technologies: String(p.technologies || ""),
              link: String(p.link || ""),
              description: String(p.description || ""),
            }))
          : [],
        education: Array.isArray(gen.education)
          ? gen.education.map((ed, i) => ({
              id: String(ed.id || `edu-${i + 1}`),
              degree: String(ed.degree || ""),
              institution: String(ed.institution || ""),
              year: String(ed.year || ""),
              gpa: String(ed.gpa || ""),
            }))
          : [],
        skills: Array.isArray(gen.skills) ? gen.skills.map(String).filter(Boolean) : [],
        softSkills: Array.isArray(gen.softSkills)
          ? gen.softSkills.map(String).filter(Boolean)
          : [],
        languages:
          Array.isArray(gen.languages) && gen.languages.length > 0
            ? gen.languages.map(String).filter(Boolean)
            : ["English"],
        certifications: Array.isArray(gen.certifications)
          ? gen.certifications
              .filter((c) => c && c.name)
              .map((c, i) => ({
                id: String(c.id || `cert-${i + 1}`),
                name: String(c.name || ""),
                issuer: String(c.issuer || ""),
                date: String(c.date || ""),
              }))
          : [],
        achievements: Array.isArray(gen.achievements)
          ? gen.achievements.map(String).filter(Boolean)
          : [],
        estimatedAtsScore: Math.max(60, Math.min(96, Number(gen.estimatedAtsScore || 82))),
        coachingTips: Array.isArray(gen.coachingTips)
          ? gen.coachingTips.map(String).filter(Boolean)
          : [],
      },
    };
  }
);

/**
 * 7. Holistic AI Review, Fine-Tune & Regenerate for Final Drafted Copy:
 * Critiques the full drafted CV and regenerates upgraded phrasing across Headline, Summary,
 * Experience, Projects, Skills & Achievements with section-by-section change explanations.
 */
exports.finetuneEntireResumeDraft = onCall(
  { region: "us-central1", memory: "512MiB", timeoutSeconds: 60, secrets: [OPENAI_API_KEY, GEMINI_API_KEY] },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in required to fine-tune your resume.");
    }

    const {
      resume = {},
      focusPreset = "recruiter_polish",
      customInstruction = "",
      targetRole = "",
      targetCompany = "",
      jobDescription = "",
    } = request.data || {};

    const presetDirectives = {
      recruiter_polish:
        "Elevate grammar, clarity, parallel tense, and executive authority across every section. Eliminate passive phrasing ('responsible for', 'helped with') and replace with crisp active verbs.",
      quantify_impact:
        "Restructure every experience and project bullet around outcome and scale using STAR/XYZ framing. Preserve real numbers strictly; where metrics are missing, sharpen scope/deliverables without inventing fake percentages.",
      ats_keywords:
        "Maximize ATS keyword alignment for the target role/JD across headline, summary, skills ordering, and bullets without keyword stuffing.",
      executive_tight:
        "Tighten wordy paragraphs and bullets into ultra-concise, scannable 1-page recruiter copy — every word must earn its space.",
      scholarship_focus:
        "Reframe academic achievements, leadership, community impact, and research/project outcomes to resonate with scholarship, fellowship, and admissions panels.",
      custom:
        "Follow the candidate's custom refinement instruction carefully while preserving factual integrity.",
    };

    const directive = presetDirectives[focusPreset] || presetDirectives.recruiter_polish;
    const modelCfg = await loadTutorProviderConfig();

    const prompt = `You are Akeko+'s Lead Executive Resume Editor reviewing a candidate's FINAL DRAFTED RESUME before they export it to PDF and apply.

REFINEMENT GOAL:
- Focus Mode: ${focusPreset}
- Editorial Directive: ${directive}
${customInstruction ? `- Candidate's Custom Request: ${String(customInstruction).slice(0, 600)}` : ""}
- Target Role / Scholarship: ${targetRole || resume.targetJobTitle || resume.headline || "General Competitive Applications"}
${targetCompany || resume.targetCompany ? `- Target Organization: ${targetCompany || resume.targetCompany}` : ""}
${jobDescription || resume.targetJobDescription ? `- Target Posting Snippet:\n${String(jobDescription || resume.targetJobDescription).slice(0, 2200)}` : ""}

CANDIDATE'S CURRENT DRAFTED COPY:
${JSON.stringify(
      {
        fullName: resume.fullName,
        headline: resume.headline,
        summary: resume.summary,
        experience: resume.experience || [],
        projects: resume.projects || [],
        education: resume.education || [],
        skills: resume.skills || [],
        softSkills: resume.softSkills || [],
        achievements: resume.achievements || [],
      },
      null,
      2
    )}

TASK:
1. Review the current draft honestly as a senior recruiter (scoreBefore vs improved scoreAfter 0-100).
2. Regenerate refined, noticeably stronger versions of headline, summary, experience, projects, skills, softSkills, and achievements WITHOUT inventing fake jobs, companies, or degrees.
3. Explain specifically what changed in each section (sectionNotes) so the candidate can review the diff before accepting.

Return ONLY valid JSON (no markdown fences) with this exact shape:
{
  "scoreBefore": 68,
  "scoreAfter": 89,
  "recruiterVerdict": "2 crisp sentences: honest diagnosis of the current draft and how this regenerated pass elevates it.",
  "headline": "Upgraded headline",
  "summary": "Upgraded 3-sentence summary",
  "experience": [
    {
      "id": "keep original id",
      "title": "original title",
      "company": "original company",
      "period": "original period",
      "bullets": "• Upgraded STAR bullet 1\\n• Upgraded STAR bullet 2"
    }
  ],
  "projects": [
    {
      "id": "keep original id",
      "name": "original project name",
      "technologies": "tools/stack",
      "link": "original link",
      "description": "• Upgraded outcome bullet"
    }
  ],
  "skills": ["Reordered & refined technical/domain skills"],
  "softSkills": ["Refined competencies"],
  "achievements": ["Refined high-impact achievement statements"],
  "sectionNotes": [
    { "section": "Summary", "improvement": "What was weak and how the rewrite fixed it." },
    { "section": "Experience & Projects", "improvement": "Specific bullet/verb/impact upgrades made." },
    { "section": "Skills & Keywords", "improvement": "How skills were sharpened/ordered." }
  ]
}`;

    const tuned = await runWithCreditReservation(request.auth.uid, "resume_finetune", async () => {
      const raw = await callLLMProvider(modelCfg, [
        {
          role: "system",
          content:
            "You output strict JSON only. Never invent fictional jobs, companies, or credentials.",
        },
        { role: "user", content: prompt },
      ]);
      try {
        return JSON.parse(cleanJsonResponse(raw));
      } catch {
        throw new HttpsError("internal", "Could not fine-tune resume draft. Please try again.");
      }
    });

    return {
      ok: true,
      result: {
        scoreBefore: Math.max(30, Math.min(95, Number(tuned.scoreBefore || 68))),
        scoreAfter: Math.max(55, Math.min(99, Number(tuned.scoreAfter || 88))),
        recruiterVerdict: String(tuned.recruiterVerdict || ""),
        headline: String(tuned.headline || resume.headline || ""),
        summary: String(tuned.summary || resume.summary || ""),
        experience: Array.isArray(tuned.experience)
          ? tuned.experience.map((e, i) => ({
              id: String(e.id || resume.experience?.[i]?.id || `exp-${i + 1}`),
              title: String(e.title || resume.experience?.[i]?.title || ""),
              company: String(e.company || resume.experience?.[i]?.company || ""),
              period: String(e.period || resume.experience?.[i]?.period || ""),
              bullets: Array.isArray(e.bullets)
                ? e.bullets.map((b) => `• ${String(b).replace(/^[•\-*]\s*/, "")}`).join("\n")
                : String(e.bullets || ""),
            }))
          : resume.experience || [],
        projects: Array.isArray(tuned.projects)
          ? tuned.projects.map((p, i) => ({
              id: String(p.id || resume.projects?.[i]?.id || `proj-${i + 1}`),
              name: String(p.name || resume.projects?.[i]?.name || ""),
              technologies: String(p.technologies || resume.projects?.[i]?.technologies || ""),
              link: String(p.link || resume.projects?.[i]?.link || ""),
              description: String(p.description || ""),
            }))
          : resume.projects || [],
        skills: Array.isArray(tuned.skills)
          ? tuned.skills.map(String).filter(Boolean)
          : resume.skills || [],
        softSkills: Array.isArray(tuned.softSkills)
          ? tuned.softSkills.map(String).filter(Boolean)
          : resume.softSkills || [],
        achievements: Array.isArray(tuned.achievements)
          ? tuned.achievements.map(String).filter(Boolean)
          : resume.achievements || [],
        sectionNotes: Array.isArray(tuned.sectionNotes)
          ? tuned.sectionNotes.map((n) => ({
              section: String(n.section || "Overall"),
              improvement: String(n.improvement || ""),
            }))
          : [],
      },
    };
  }
);

