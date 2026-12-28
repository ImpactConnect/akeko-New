/**
 * Akeko+ Career Intelligence Engine V2 (Node.js 22 2nd Gen Callables)
 *
 * Stage-adaptive career assessment, deep executive dossiers, full-context AI Career Coach,
 * and revocable read-only share snapshots across 4 distinct learner categories:
 *   1. jss           – Junior Secondary (JSS1–JSS3): Stream Discovery & Career Pool
 *   2. ss            – Senior Secondary (SS1–SS3 / JAMB): Pathways, Subject Combos & Universities
 *   3. undergraduate – Higher Institution: Discipline Specializations, SIWES, Projects & Positioning
 *   4. graduate      – Graduate / Pro: Positioning, Transition, Skill Sources, Certs & Discipline Ventures
 */

const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const admin = require('firebase-admin');
const crypto = require('crypto');

const OPENAI_API_KEY = defineSecret('OPENAI_API_KEY');
const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');
const {
  loadExamProviderConfig,
  loadTutorProviderConfig,
  callLLMGeneric,
} = require('./utils/aiHandler');

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();

function slugify(input) {
  return String(input || 'career')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64) || 'career';
}

function cleanAndParseJson(rawText) {
  if (!rawText || typeof rawText !== 'string') {
    throw new Error('AI returned an empty response.');
  }
  let cleaned = rawText.trim();
  if (cleaned.startsWith('```')) {
    const firstNewline = cleaned.indexOf('\n');
    cleaned =
      firstNewline !== -1
        ? cleaned.slice(firstNewline + 1)
        : cleaned.replace(/^```[a-zA-Z]*/, '');
  }
  if (cleaned.endsWith('```')) {
    cleaned = cleaned.slice(0, cleaned.lastIndexOf('```')).trim();
  }
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }
  return JSON.parse(cleaned);
}

async function resolveCareerProvider(maxTokens = 3600, temperature = 0.55) {
  try {
    const examCfg = await loadExamProviderConfig();
    if (examCfg && examCfg.apiKey) {
      return {
        providerId: (examCfg.provider || 'openai').toLowerCase(),
        apiKey: examCfg.apiKey,
        apiBase: examCfg.apiBase,
        model: examCfg.model || 'gpt-4o-mini',
        temperature,
        maxTokens,
        extraHeaders: examCfg.extraHeaders,
      };
    }
  } catch (_) {}

  const tutorCfg = await loadTutorProviderConfig();
  if (!tutorCfg || !tutorCfg.apiKey) {
    throw new HttpsError(
      'failed-precondition',
      'AI provider configuration is unavailable. Please try again shortly.'
    );
  }
  return {
    providerId: (tutorCfg.providerId || tutorCfg.provider || 'openai').toLowerCase(),
    apiKey: tutorCfg.apiKey,
    apiBase: tutorCfg.apiBase,
    model: tutorCfg.model || 'gpt-4o-mini',
    temperature,
    maxTokens,
    extraHeaders: tutorCfg.extraHeaders,
  };
}

async function loadStudentAcademicSignals(uid) {
  const [userSnap, weakSnap, cgpaSnap] = await Promise.all([
    db.collection('users').doc(uid).get().catch(() => null),
    db.collection('users').doc(uid).collection('weakness_progress').limit(40).get().catch(() => null),
    db.collection('users').doc(uid).collection('academic_records').doc('cgpa').get().catch(() => null),
  ]);

  const user = userSnap && userSnap.exists ? userSnap.data() || {} : {};
  const verifiedStrengths = [];
  const priorityWeaknesses = [];

  if (weakSnap) {
    weakSnap.docs.forEach((d) => {
      const data = d.data() || {};
      const label = `${data.subject || 'General'}: ${data.topic || data.focusLabel || ''}`.trim();
      const score = typeof data.scorePercent === 'number' ? data.scorePercent : null;
      const isStrong =
        data.classification === 'strength' ||
        data.status === 'strength' ||
        (score !== null && score >= 75);
      if (isStrong) {
        if (verifiedStrengths.length < 8) verifiedStrengths.push(label);
      } else {
        if (priorityWeaknesses.length < 8) priorityWeaknesses.push(label);
      }
    });
  }

  let cgpaSummary = null;
  if (cgpaSnap && cgpaSnap.exists) {
    const cg = cgpaSnap.data() || {};
    const courses = Array.isArray(cg.courses) ? cg.courses : [];
    cgpaSummary = {
      scale: cg.scale || 5.0,
      gpa: cg.gpa ?? cg.cgpa ?? null,
      coursesCount: courses.length,
      sampleCourses: courses.slice(0, 8).map((c) => `${c.code || c.title || ''} (${c.grade || ''})`),
    };
  }

  return { user, verifiedStrengths, priorityWeaknesses, cgpaSummary };
}

function buildAssessmentPrompts(stage, ctx) {
  const country = ctx.answers.country || ctx.user.country || 'Nigeria';
  const commonProfileBlock = JSON.stringify(
    {
      studentName: ctx.answers.fullName || ctx.user.fullName || ctx.user.displayName || 'Scholar',
      country,
      stage,
      profileEducationLevel: ctx.user.educationLevel || null,
      profileClassOrLevel: ctx.user.currentClass || ctx.user.currentLevel || null,
      profileStream: ctx.user.academicStream || null,
      profileDiscipline: ctx.user.discipline || ctx.user.course || null,
      verifiedExamStrengths: ctx.verifiedStrengths,
      verifiedExamWeaknesses: ctx.priorityWeaknesses,
      cgpaSummary: ctx.cgpaSummary,
      assessmentAnswers: ctx.answers,
    },
    null,
    2
  );

  if (stage === 'jss') {
    return {
      system: `You are Akeko+ AI Career & Stream Guidance Counselor for Junior Secondary School (JSS1–JSS3) students in ${country} and globally.
Speak in an encouraging, crystal-clear, age-appropriate tone with zero intimidating jargon.
Your mission for JSS students:
1. Determine the student's best Senior Secondary Academic Stream among: Science, Commercial, Art, Humanities — with a Primary Recommended Stream, a Backup Stream, and percentage scores for all 4 streams.
2. Provide a warm, honest "Dream Reality Check" if the student mentioned any dream career(s) (e.g., Doctor, Pilot, Lawyer, Engineer).
3. Produce a curated Career Pool of EXACTLY 6 matching careers (never fewer than 5!). Mark rank #1 with "isRecommended": true.
4. For every career, clearly specify the SS1–SS3 Subject Combination needed, what it takes in simple terms, 5-year relevance, and clubs/habits to start in JSS.
5. Include a helpful Parent Guidance Note so families can support stream choice based on strengths rather than pressure.
Return STRICTLY valid JSON matching the exact schema requested. No markdown fences.`,
      user: `Analyze this JSS student's assessment:\n${commonProfileBlock}\n\nReturn JSON with this exact shape:
{
  "careerDna": {
    "archetype": "Inspiring 2-4 word archetype title (e.g., Curious Young Builder)",
    "tagline": "1 upbeat sentence celebrating how their mind works",
    "summary": "2-3 warm sentences explaining their strengths, curiosity, and natural potential",
    "dimensions": [
      { "label": "Science & Logic", "score": 85 },
      { "label": "Creativity & Expression", "score": 72 },
      { "label": "Business & Money Smarts", "score": 68 },
      { "label": "People & Leadership", "score": 80 },
      { "label": "Hands-On Building", "score": 78 },
      { "label": "Reading & Persuasion", "score": 70 }
    ],
    "topStrengths": ["Strength 1", "Strength 2", "Strength 3"],
    "growthEdges": ["Area to grow 1", "Area to grow 2"],
    "parentNote": "2-3 supportive sentences for parents/guardians on how to nurture this child's stream choice without pressure."
  },
  "streamRecommendation": {
    "primaryStream": "Science | Commercial | Art | Humanities",
    "primaryScore": 88,
    "primaryReason": "Clear explanation linking their loved subjects, scenario answers, and talents",
    "backupStream": "Science | Commercial | Art | Humanities",
    "backupScore": 76,
    "backupReason": "Why this backup stream also keeps exciting doors open",
    "streamScores": [
      { "stream": "Science", "score": 88, "summary": "Short 1-line fit note" },
      { "stream": "Commercial", "score": 76, "summary": "Short 1-line fit note" },
      { "stream": "Art", "score": 62, "summary": "Short 1-line fit note" },
      { "stream": "Humanities", "score": 66, "summary": "Short 1-line fit note" }
    ],
    "ssSubjectsToPrepare": ["English", "Mathematics", "Subject 3", "Subject 4", "Subject 5", "Subject 6"]
  },
  "dreamRealityCheck": {
    "dreamCareer": "The student's stated dream career (or 'Exploring Options' if undecided)",
    "alignmentLevel": "Strong Match | Possible with Growth | Explore Related Paths",
    "realitySummary": "Friendly, honest explanation of what this career actually looks like day-to-day",
    "whatItTakes": "Subjects, stream, and habits needed to reach this dream",
    "encouragingAdvice": "Actionable next step for JSS right now"
  },
  "matches": [
    {
      "rank": 1,
      "isRecommended": true,
      "badge": "Recommended #1",
      "title": "Career Title",
      "category": "Field / Industry",
      "streamRequired": "Science | Commercial | Art | Humanities",
      "matchScore": 93,
      "shortSummary": "1-2 exciting, easy-to-understand sentences on what this person does.",
      "whyItFitsYou": "Specific link to this student's JSS subjects and answers.",
      "ssSubjectCombo": ["English", "Mathematics", "Physics", "Chemistry", "Biology"],
      "whatItTakes": "Concise summary of habits, years of study, and key strengths needed.",
      "relevance5YrScore": 92,
      "relevance5YrLabel": "Very High Demand (2026–2031)",
      "aiImpact": "AI-Boosted | AI-Resilient | Evolving",
      "opportunityFrequency": "Very High | High | Moderate",
      "transitionEaseScore": 8,
      "transitionEaseLabel": "Clear Path from JSS",
      "salaryRange": "Entry to Experienced range in local currency (e.g. NGN) + Global",
      "keySkills": ["Skill 1", "Skill 2", "Skill 3", "Skill 4"],
      "clubsToJoin": ["Club 1", "Club 2"]
    }
  ]
}
IMPORTANT: "matches" MUST contain EXACTLY 6 distinct careers (ranks 1..6), sorted by matchScore descending, with rank 1 marked "isRecommended": true.`,
    };
  }

  if (stage === 'ss') {
    const targetCountries = Array.isArray(ctx.answers.targetCountries) && ctx.answers.targetCountries.length
      ? ctx.answers.targetCountries.join(', ')
      : 'United Kingdom, Canada, USA';
    return {
      system: `You are Akeko+ Chief University & Career Strategist for Senior Secondary School (SS1–SS3 / JAMB / WAEC / NECO) students in ${country}.
Your guidance must be razor-sharp, practical, and accurate for ${country}'s secondary-to-university system AND international study destinations (${targetCountries}).
Requirements:
1. Respect the student's current academic stream (${ctx.answers.academicStream || ctx.user.academicStream || 'Unspecified'}) while clearly offering smart alternative/backup paths.
2. Provide EXACTLY 6 matching career paths (never fewer than 5!), with rank #1 marked "isRecommended": true and at least 1 high-potential Alternative/Backup path.
3. For EVERY career include: exact WAEC/NECO subjects, exact 4-subject JAMB UTME (or local national exam) combination + realistic target cut-off score, top universities in ${country} AND abroad (${targetCountries}), 5-year career relevance (2026–2031), AI impact, opportunity frequency, core skills, scholarships/study opportunities, and salary outlook.
4. Check if any mandatory subject for their top career is missing from their current subjects list and flag it clearly.
Return STRICTLY valid JSON matching the exact schema requested. No markdown fences.`,
      user: `Analyze this Senior Secondary student's assessment:\n${commonProfileBlock}\n\nReturn JSON with this exact shape:
{
  "careerDna": {
    "archetype": "2-4 word career archetype",
    "tagline": "1 strong sentence summarizing their academic & career edge",
    "summary": "2-3 clear sentences synthesizing their stream, subjects, strengths, and ambitions",
    "dimensions": [
      { "label": "Analytical & Quantitative", "score": 86 },
      { "label": "Communication & Persuasion", "score": 74 },
      { "label": "Technical & Digital", "score": 82 },
      { "label": "Creativity & Design", "score": 68 },
      { "label": "Leadership & Commerce", "score": 76 },
      { "label": "Research & Depth", "score": 79 }
    ],
    "topStrengths": ["Strength 1", "Strength 2", "Strength 3"],
    "growthEdges": ["Growth area 1", "Growth area 2"],
    "parentNote": "Brief note for parents on supporting university course & exam preparation."
  },
  "streamAlignmentCheck": {
    "currentStream": "${ctx.answers.academicStream || ctx.user.academicStream || 'Science'}",
    "alignmentStatus": "Well Aligned | Partial Gap | Stream Pivot Needed",
    "summary": "Direct assessment of how their current stream and subjects line up with their career goals",
    "missingCriticalSubjects": ["Any required WAEC/JAMB subject missing from their current subjects, or empty array []"]
  },
  "dreamRealityCheck": {
    "dreamCareer": "Student's dream career if mentioned (or top career)",
    "alignmentLevel": "Strong Match | Competitive — Prepare Backup | Pivot Recommended",
    "realitySummary": "Honest take on admission competitiveness, study duration, and market reality",
    "whatItTakes": "Concrete score targets and exam strategy",
    "encouragingAdvice": "Strategic next move before WAEC/JAMB"
  },
  "matches": [
    {
      "rank": 1,
      "isRecommended": true,
      "badge": "Recommended #1 | Strong Fit | Smart Backup | High-Growth Alt",
      "title": "Career / Course Path Title",
      "universityCourse": "Exact University Degree Name (e.g., B.Sc. Computer Science / MBBS / LL.B Law)",
      "category": "Industry / Sector",
      "streamRequired": "Science | Commercial | Art | Humanities",
      "matchScore": 94,
      "shortSummary": "2 crisp sentences on what this career entails and its impact.",
      "whyItFitsYou": "Specific reasoning tied to their subjects, strengths, and goals.",
      "waecSubjects": ["English", "Mathematics", "Subject 3", "Subject 4", "Subject 5"],
      "jambSubjects": ["English", "Subject 2", "Subject 3", "Subject 4"],
      "recommendedJambScore": 270,
      "localUniversities": ["Top Uni 1 in ${country}", "Top Uni 2", "Top Uni 3"],
      "abroadUniversities": ["Top Uni Abroad 1 (Country)", "Top Uni Abroad 2 (Country)"],
      "relevance5YrScore": 93,
      "relevance5YrLabel": "High Growth (2026–2031)",
      "aiImpact": "AI-Boosted | AI-Resilient | Evolving",
      "opportunityFrequency": "Very High | High | Moderate",
      "transitionEaseScore": 8,
      "transitionEaseLabel": "Direct Entry from Your Stream",
      "salaryRange": "Local entry-mid range + Global potential",
      "keySkills": ["Skill 1", "Skill 2", "Skill 3", "Skill 4"],
      "scholarships": ["Scholarship 1", "Scholarship 2"],
      "alternativePathNote": "Related fallback course if cut-offs are tight"
    }
  ]
}
IMPORTANT: "matches" MUST contain EXACTLY 6 distinct paths (ranks 1..6), sorted by matchScore descending, with rank 1 marked "isRecommended": true.`,
    };
  }

  if (stage === 'undergraduate') {
    const discipline = ctx.answers.discipline || ctx.user.discipline || ctx.user.course || 'Your Discipline';
    return {
      system: `You are Akeko+ Senior Industry & Specialization Advisor for Higher Institution students (University / Polytechnic / HND / COE) studying "${discipline}" in ${country}.
DO NOT give generic high-school career advice. Map out concrete, real-world SPECIALIZATIONS inside and closely adjacent to "${discipline}"!
Requirements:
1. Recommend EXACTLY 6 distinct specializations (never fewer than 5!) ranked by fit, with rank #1 marked "isRecommended": true.
2. Leverage their liked/high-grade courses, hated/low-grade courses, hands-on comfort, tools used, CGPA, budget, and weekly upskilling hours.
3. For EVERY specialization include: 5-year relevance score (2026–2031), AI impact, Opportunity Frequency (how often openings appear in ${country} & remote), Transition Ease score (1–10 from ${discipline}), Salary Range (Local NGN/${country} + Global Remote), core technical/soft skills, high-ROI certifications, a standout portfolio/SIWES project idea, and positioning tip.
Return STRICTLY valid JSON matching the exact schema requested. No markdown fences.`,
      user: `Analyze this Higher Institution student's assessment:\n${commonProfileBlock}\n\nReturn JSON with this exact shape:
{
  "careerDna": {
    "archetype": "2-4 word specialization archetype",
    "tagline": "1 punchy sentence highlighting their competitive edge in ${discipline}",
    "summary": "2-3 sentences mapping their coursework strengths, curiosity, and hands-on profile to market demand",
    "dimensions": [
      { "label": "Core Technical Depth", "score": 86 },
      { "label": "Applied Building & Execution", "score": 82 },
      { "label": "Analytical & Systems Thinking", "score": 88 },
      { "label": "Commercial & Product Sense", "score": 74 },
      { "label": "Research & Innovation", "score": 77 },
      { "label": "Communication & Leadership", "score": 79 }
    ],
    "topStrengths": ["Strength 1", "Strength 2", "Strength 3"],
    "growthEdges": ["Gap to close before graduation 1", "Gap 2"],
    "disciplinePositioningNote": "Specific advice on how to stand out among thousands of ${discipline} graduates in ${country} and globally."
  },
  "matches": [
    {
      "rank": 1,
      "isRecommended": true,
      "badge": "Recommended #1 | High Demand | Global Remote | Emerging Niche | Hybrid Alt",
      "title": "Specific Specialization Title inside/adjacent to ${discipline}",
      "category": "Specialization Track",
      "matchScore": 94,
      "shortSummary": "2 crisp sentences explaining this specialization and why employers pay for it.",
      "whyItFitsYou": "Direct link to their enjoyed courses, grades, tools, and style.",
      "relevance5YrScore": 95,
      "relevance5YrLabel": "Rapidly Expanding (2026–2031)",
      "aiImpact": "AI-Boosted | AI-Resilient | Evolving",
      "opportunityFrequency": "Very High (Weekly Hiring) | High (Monthly) | Selective",
      "transitionEaseScore": 9,
      "transitionEaseLabel": "Very Smooth from ${discipline}",
      "salaryRange": "Local entry-mid + Global Remote USD/mo",
      "keySkills": ["Skill 1", "Skill 2", "Skill 3", "Skill 4"],
      "topCertifications": ["Student-Friendly Cert 1", "Pro Cert 2"],
      "signatureProject": "1 concrete recruiter-ready project to build before graduation",
      "siwesInternshipTip": "Exact type of company/team to target for SIWES or vacation internships"
    }
  ]
}
IMPORTANT: "matches" MUST contain EXACTLY 6 distinct specializations (ranks 1..6), sorted by matchScore descending, with rank 1 marked "isRecommended": true.`,
    };
  }

  // Graduate / Young Professional
  const gradDiscipline = ctx.answers.discipline || ctx.user.discipline || 'Their Discipline';
  return {
    system: `You are Akeko+ Executive Career Positioning, Transition & Venture Strategist for Graduates and Young Professionals in ${country} and global remote markets.
Your client holds a background in "${gradDiscipline}" and needs sharp, no-fluff guidance on:
- Market positioning & personal brand
- Realistic career acceleration OR career transition (strictly respecting their budget, weekly hours, salary-cut tolerance, and timeline)
- Exact skills needed AND where to acquire them (filtered by budget)
- High-ROI professional certifications that boost capacity and hiring signal
- Real-world proof-of-work projects to build verifiable experience
- Practical businesses / consulting services / ventures they can start based on their discipline!
Requirements:
1. Return EXACTLY 6 distinct pathways (ranks 1..6, never fewer than 5!), with rank #1 marked "isRecommended": true.
2. Include a smart mix: their #1 Best-Fit Career Path, a Fast-Track / Bridge Role, a High-Growth Specialization or Pivot, a Global Remote / International Path, AND at least 1 Discipline-Based Business / Venture Path!
3. Every path must include 5-Year Relevance, Opportunity Frequency, Transition Ease (1–10), Estimated Timeline, Transferable Skills, Skill Gaps, Certifications, and Salary/Income Range.
Return STRICTLY valid JSON matching the exact schema requested. No markdown fences.`,
    user: `Analyze this Graduate / Professional's assessment:\n${commonProfileBlock}\n\nReturn JSON with this exact shape:
{
  "careerDna": {
    "archetype": "2-4 word executive archetype",
    "tagline": "1 sharp LinkedIn/CV positioning headline they can actually use",
    "summary": "2-3 practical sentences synthesizing their degree, transferable assets, market leverage, and fastest path to higher income/impact",
    "dimensions": [
      { "label": "Market Readiness", "score": 78 },
      { "label": "Transferable Leverage", "score": 85 },
      { "label": "Execution & Ownership", "score": 82 },
      { "label": "Technical / Domain Depth", "score": 80 },
      { "label": "Commercial & Venture Fit", "score": 76 },
      { "label": "Global Competitiveness", "score": 74 }
    ],
    "topStrengths": ["Transferable Strength 1", "Strength 2", "Strength 3"],
    "growthEdges": ["Critical Market Gap 1", "Gap 2"],
    "positioningPitch": "A ready-to-use 2-sentence elevator pitch framing their background for hiring managers or clients."
  },
  "matches": [
    {
      "rank": 1,
      "isRecommended": true,
      "badge": "Recommended #1 | Fastest Bridge | High-Growth Pivot | Global Remote | Discipline Venture",
      "pathKind": "career_growth | lateral_pivot | complete_switch | global_remote | venture_business",
      "title": "Target Role or Venture Track Title",
      "category": "Industry / Market",
      "matchScore": 93,
      "shortSummary": "2 crisp sentences on why this path fits their goals, budget, and timeline.",
      "whyItFitsYou": "How their degree, skills, and experience give them an unfair advantage here.",
      "relevance5YrScore": 92,
      "relevance5YrLabel": "Strong 5-Year Demand (2026–2031)",
      "aiImpact": "AI-Boosted | AI-Resilient | Evolving",
      "opportunityFrequency": "Very High (Weekly) | High | Steady",
      "transitionEaseScore": 8,
      "transitionEaseLabel": "Smooth 3–6 Month Transition",
      "estimatedTimeline": "e.g. 3–6 Months",
      "salaryRange": "Local currency range + Global Remote / Retainer range",
      "keySkills": ["Skill 1", "Skill 2", "Skill 3", "Skill 4"],
      "transferableSkills": ["Existing Skill 1", "Existing Skill 2"],
      "skillGaps": ["Missing Skill 1", "Missing Skill 2"],
      "topCertifications": ["High-ROI Cert 1", "Cert 2"],
      "ventureIdeaPreview": "1 lean business/freelance service idea rooted in this path & their discipline"
    }
  ]
}
IMPORTANT: "matches" MUST contain EXACTLY 6 distinct pathways (ranks 1..6), sorted by matchScore descending, with rank 1 marked "isRecommended": true.`,
  };
}

function buildDossierPrompts(stage, assessment, careerTitle, matchCard) {
  const answers = assessment.answers || {};
  const country = answers.country || assessment.country || 'Nigeria';
  const contextJson = JSON.stringify(
    {
      stage,
      country,
      answers,
      careerDna: assessment.result?.careerDna || null,
      selectedMatchCard: matchCard || { title: careerTitle },
    },
    null,
    2
  );

  const sharedShape = `
  "careerTitle": "${careerTitle}",
  "overview": "Crisp 3-4 sentence executive overview of what this path entails and why it matters right now.",
  "whyFitsYou": ["Specific personalized reason 1", "Specific personalized reason 2", "Specific personalized reason 3"],
  "dayInTheLife": ["Concrete daily/weekly responsibility 1", "Responsibility 2", "Responsibility 3", "Responsibility 4"],
  "fiveYearOutlook": {
    "score": 90,
    "trendLabel": "High Growth / Resilient / Transforming (2026–2031)",
    "aiImpact": "Clear 2-sentence explanation of how AI impacts this role over the next 5 years and how to stay ahead",
    "drivers": ["Demand driver 1", "Demand driver 2", "Demand driver 3"],
    "risks": ["Market risk 1", "Risk 2"]
  },
  "opportunityFrequency": {
    "rating": "Very High | High | Moderate | Competitive Niche",
    "explanation": "Honest explanation of how often openings/contracts appear in ${country} and globally",
    "channels": ["Hiring channel / platform / body 1", "Channel 2", "Channel 3"]
  },
  "transitionEase": {
    "score": 8,
    "label": "Easy | Moderate | Challenging",
    "timeline": "Realistic timeframe (e.g., 3–6 months or 4-year degree path)",
    "explanation": "Why the transition/entry difficulty is rated this way for this specific user"
  },
  "salaryOutlook": {
    "localEntry": "Realistic entry range in ${country} currency",
    "localMid": "Realistic mid-level range in ${country} currency",
    "localSenior": "Realistic senior range in ${country} currency",
    "globalRemote": "Global/remote USD or GBP equivalent range",
    "note": "Key factor that pushes pay from bottom to top quartile"
  },
  "skillsNeeded": {
    "technical": ["Core Skill 1", "Core Skill 2", "Core Skill 3", "Core Skill 4"],
    "soft": ["Soft Skill 1", "Soft Skill 2", "Soft Skill 3"],
    "tools": ["Tool/Software 1", "Tool 2", "Tool 3"],
    "whereToLearn": [
      { "skill": "Skill Name", "resource": "Specific Course / Syllabus / Program Name", "platform": "Coursera / ALX / YouTube / FreeCodeCamp / Local Body", "costTier": "Free | Financial Aid | Affordable | Paid" }
    ]
  },
  "roadmap": [
    { "id": "phase_1", "phase": "Phase 1 Title", "timeline": "Immediate / First 30-90 Days", "focus": "Clear summary", "deliverables": ["Actionable milestone 1", "Actionable milestone 2", "Actionable milestone 3"] },
    { "id": "phase_2", "phase": "Phase 2 Title", "timeline": "Medium Term", "focus": "Clear summary", "deliverables": ["Actionable milestone 1", "Actionable milestone 2", "Actionable milestone 3"] },
    { "id": "phase_3", "phase": "Phase 3 Title", "timeline": "Launch & Scale", "focus": "Clear summary", "deliverables": ["Actionable milestone 1", "Actionable milestone 2", "Actionable milestone 3"] }
  ],
  "careerProgression": [
    {
      "stageNumber": 1,
      "stageTitle": "Stage 1: Education & Foundation",
      "roleTitle": "Relevant Student / Trainee / Certification Stage",
      "yearsRequired": "e.g. 1–4 Years (tailored realistically to the user's current stage ${stage})",
      "cumulativeTimeline": "e.g. Years 0–4",
      "keyFocus": "Core knowledge, exam/degree requirements, and initial portfolio proof",
      "milestoneUnlock": "Key credential or milestone to advance to Stage 2",
      "estimatedSalary": "Internship / Stipend or Entry prep"
    },
    {
      "stageNumber": 2,
      "stageTitle": "Stage 2: Entry / Junior Level",
      "roleTitle": "Typical Entry-Level Job Title",
      "yearsRequired": "1–2 Years",
      "cumulativeTimeline": "e.g. Years 4–6",
      "keyFocus": "Executing real deliverables, shipping production work, learning team workflows",
      "milestoneUnlock": "Consistent independent delivery & measurable portfolio wins",
      "estimatedSalary": "Realistic entry range in ${country}"
    },
    {
      "stageNumber": 3,
      "stageTitle": "Stage 3: Mid-Level Specialist",
      "roleTitle": "Typical Mid-Level Job Title",
      "yearsRequired": "2–3 Years",
      "cumulativeTimeline": "e.g. Years 6–9",
      "keyFocus": "Owning projects end-to-end, deeper specialization, mentoring juniors",
      "milestoneUnlock": "Professional certification / major project impact",
      "estimatedSalary": "Realistic mid-level range"
    },
    {
      "stageNumber": 4,
      "stageTitle": "Stage 4: Senior / Lead",
      "roleTitle": "Typical Senior / Team Lead Title",
      "yearsRequired": "3–4 Years",
      "cumulativeTimeline": "e.g. Years 9–13",
      "keyFocus": "Architecture, strategy, cross-functional leadership, high-stakes decisions",
      "milestoneUnlock": "Track record leading teams or high-revenue initiatives",
      "estimatedSalary": "Realistic senior / global remote range"
    },
    {
      "stageNumber": 5,
      "stageTitle": "Stage 5: Executive / Principal / Founder",
      "roleTitle": "Director / Principal / Consultant / Founder",
      "yearsRequired": "5+ Years (Ongoing Mastery)",
      "cumulativeTimeline": "Year 13+",
      "keyFocus": "Industry leadership, executive strategy, consulting firm, or venture building",
      "milestoneUnlock": "Board / C-suite / independent practice",
      "estimatedSalary": "Top-tier local & global executive compensation"
    }
  ],
  "challengesAndRisks": [
    { "challenge": "Real-world obstacle 1", "mitigation": "Concrete way to beat it" },
    { "challenge": "Real-world obstacle 2", "mitigation": "Concrete way to beat it" }
  ],
  "positioningPlaybook": ["Concrete positioning move 1", "Concrete positioning move 2", "Concrete positioning move 3", "Concrete positioning move 4"]`;

  if (stage === 'jss') {
    return {
      system: `You are Akeko+ AI Counselor building an inspiring, crystal-clear JSS Career Exploration Dossier for "${careerTitle}" in ${country}. Keep language warm, practical, and easy for a JSS student and their parents to read together. Return STRICTLY valid JSON. No markdown fences.`,
      user: `Student context:\n${contextJson}\n\nReturn JSON with:\n{${sharedShape},
  "jssGuide": {
    "recommendedStream": "Science | Commercial | Art | Humanities",
    "ssSubjectCombination": {
      "core": ["English Language", "Mathematics", "Civic Education"],
      "streamSubjects": ["Core Stream Subject 1", "Subject 2", "Subject 3"],
      "recommendedElectives": ["Helpful Elective 1", "Elective 2"]
    },
    "whatItTakesToSucceed": ["Habit / Academic expectation 1", "Expectation 2", "Expectation 3"],
    "schoolClubsAndCompetitions": ["School Club / Olympiad / Competition 1", "Club 2", "Club 3"],
    "funMiniProjectsNow": ["Beginner JSS mini-project 1", "Mini-project 2"],
    "pathwayChain": ["JSS1–JSS3 Foundation", "SS1–SS3 (Stream)", "University / Poly Course", "Entry Role", "Senior Career"],
    "parentNote": "Warm, factual guidance for parents on subjects, tutoring support, and keeping options healthy."
  }
}`,
    };
  }

  if (stage === 'ss') {
    const targetCountries = Array.isArray(answers.targetCountries) && answers.targetCountries.length
      ? answers.targetCountries.join(', ')
      : 'UK, Canada, USA';
    return {
      system: `You are Akeko+ Chief Admissions & Career Strategist building a comprehensive Senior Secondary Executive Dossier for "${careerTitle}" for a student in ${country} considering local universities and abroad (${targetCountries}). Be 100% accurate on WAEC/NECO & JAMB combinations and university programs. Return STRICTLY valid JSON. No markdown fences.`,
      user: `Student context:\n${contextJson}\n\nReturn JSON with:\n{${sharedShape},
  "ssGuide": {
    "examRequirements": {
      "waecNeco": {
        "subjects": ["English Language", "Mathematics", "Subject 3", "Subject 4", "Subject 5"],
        "minimumGrade": "C6 (B3+ recommended for competitive schools)",
        "creditsNeeded": 5
      },
      "jambUtme": {
        "subjects": ["Use of English", "Subject 2", "Subject 3", "Subject 4"],
        "targetScore": 270,
        "note": "Cut-off guidance for federal vs state/private universities"
      },
      "prioritySubjects": [
        { "subject": "Subject 1", "whyImportant": "Exact reason this subject is non-negotiable" },
        { "subject": "Subject 2", "whyImportant": "Exact reason" },
        { "subject": "Subject 3", "whyImportant": "Exact reason" }
      ]
    },
    "universities": {
      "local": [
        { "name": "Top Accredited University 1 in ${country}", "course": "Exact Degree Title", "competitiveness": "Very High | High | Moderate" },
        { "name": "University 2", "course": "Exact Degree Title", "competitiveness": "High" },
        { "name": "University 3", "course": "Exact Degree Title", "competitiveness": "Moderate" },
        { "name": "University 4", "course": "Exact Degree Title", "competitiveness": "Moderate" }
      ],
      "abroad": [
        { "name": "Reputable International University 1", "country": "Target Country", "entryRequirement": "WAEC + Foundation / SAT / IELTS / A-Levels" },
        { "name": "International University 2", "country": "Target Country", "entryRequirement": "Entry pathway" },
        { "name": "International University 3", "country": "Target Country", "entryRequirement": "Entry pathway" }
      ]
    },
    "alternativeRelatedCourses": [
      { "course": "Related Course 1", "whyGoodBackup": "Keeps same career door open with lower admission bottleneck" },
      { "course": "Related Course 2", "whyGoodBackup": "Strong adjacent pathway" }
    ],
    "studyOpportunitiesAndScholarships": [
      { "name": "Scholarship / Grant / Competition Name 1", "coverage": "Full/Partial tuition or stipend", "eligibility": "Who qualifies and when to apply" },
      { "name": "Opportunity 2", "coverage": "Coverage", "eligibility": "Eligibility" },
      { "name": "Opportunity 3", "coverage": "Coverage", "eligibility": "Eligibility" }
    ]
  }
}`,
    };
  }

  if (stage === 'undergraduate') {
    return {
      system: `You are Akeko+ Senior Industry Mentor building a deep Specialization & Campus Positioning Dossier for "${careerTitle}" for a Higher Institution student in ${country}. Give ultra-practical advice: exact certifications, portfolio projects that actually impress recruiters, SIWES/internship targeting, and campus-to-career positioning. Return STRICTLY valid JSON. No markdown fences.`,
      user: `Student context:\n${contextJson}\n\nReturn JSON with:\n{${sharedShape},
  "undergradGuide": {
    "academicFocus": {
      "keyModules": ["Core university course/module 1", "Module 2", "Module 3"],
      "mustMasterTopics": ["Foundational topic 1", "Topic 2", "Topic 3"],
      "gradeAdvice": "Honest take on how much CGPA matters in this specialization vs portfolio/projects"
    },
    "certifications": [
      { "name": "Student/Entry Cert 1", "provider": "Provider", "stageTiming": "Now (in school)", "costTier": "Free / Student Discount / Paid", "roiNote": "Why recruiters care" },
      { "name": "Pro Cert 2", "provider": "Provider", "stageTiming": "Final Year / NYSC", "costTier": "Moderate / Paid", "roiNote": "Salary & hiring lift" },
      { "name": "Advanced Cert 3", "provider": "Provider", "stageTiming": "1–2 Years Post-Grad", "costTier": "Paid", "roiNote": "Senior credibility" }
    ],
    "portfolioProjects": [
      { "title": "Concrete Portfolio Project 1", "problemSolved": "Real local/global problem solved", "techOrMethod": "Stack / tools / methodology", "deliverable": "GitHub / Live Demo / Case Study / Report" },
      { "title": "Portfolio Project 2", "problemSolved": "Real problem", "techOrMethod": "Stack/Method", "deliverable": "Deliverable" },
      { "title": "Capstone / Final Year Project Idea", "problemSolved": "High-impact thesis/capstone idea", "techOrMethod": "Stack/Method", "deliverable": "Deliverable" }
    ],
    "siwesAndInternships": {
      "targetOrganizations": ["Company/Org Type 1", "Type 2", "Type 3"],
      "howToLandIt": ["Step 1", "Step 2", "Step 3"]
    },
    "jobPositioningChecklist": ["LinkedIn / GitHub / Portfolio move 1", "Move 2", "Move 3", "Move 4"],
    "progressionLadder": {
      "entry": ["Entry Role 1", "Entry Role 2"],
      "mid": ["Mid Role 1", "Mid Role 2"],
      "senior": ["Senior/Lead Role 1", "Executive/Architect Role 2"]
    }
  }
}`,
    };
  }

  // Graduate
  return {
    system: `You are Akeko+ Executive Career Strategist & Venture Advisor building a deep Graduate Positioning, Transition & Business Dossier for "${careerTitle}" in ${country} and global markets. Include concrete places to acquire skills (matching their budget), high-ROI certifications, portfolio/experience projects, AND practical businesses they can start based on their discipline. Return STRICTLY valid JSON. No markdown fences.`,
    user: `Graduate context:\n${contextJson}\n\nReturn JSON with:\n{${sharedShape},
  "graduateGuide": {
    "positioningStrategy": {
      "cvHeadline": "Compelling CV / LinkedIn headline tailored to their background",
      "valuePitch": "3-sentence personal positioning pitch for recruiters, hiring managers, or clients",
      "targetEmployerTiers": ["Employer Tier / Sector 1", "Tier 2", "Global Remote Segment 3"],
      "networkingChannels": ["Community / Association / Event 1", "Channel 2", "Channel 3"]
    },
    "transitionPlan": {
      "transferableStrengths": ["Transferable Strength 1", "Strength 2", "Strength 3"],
      "criticalGaps": ["Critical Gap 1", "Gap 2", "Gap 3"],
      "bridgeRoles": ["Bridge / Stepping-Stone Role 1", "Bridge Role 2"]
    },
    "certifications": [
      { "name": "High-ROI Bridge Cert 1", "provider": "Provider", "costTier": "Free / Financial Aid / Affordable / Paid", "hiringImpact": "High — directly boosts shortlist rate", "skipWarning": "Optional note on overhyped certs to avoid" },
      { "name": "Capacity-Boosting Cert 2", "provider": "Provider", "costTier": "Cost tier", "hiringImpact": "Impact note" },
      { "name": "Senior / Global Cert 3", "provider": "Provider", "costTier": "Cost tier", "hiringImpact": "Impact note" }
    ],
    "experienceProjects": [
      { "title": "Proof-of-Work Project 1", "scope": "What to build/execute in 2–4 weeks", "businessOutcome": "Quantifiable metric to put on CV", "portfolioFormat": "Case Study / Live App / Audit Deck / Whitepaper" },
      { "title": "Proof-of-Work Project 2", "scope": "Scope", "businessOutcome": "Outcome", "portfolioFormat": "Format" },
      { "title": "Freelance / Consulting / NGO Pilot", "scope": "Real client or volunteer engagement", "businessOutcome": "Verifiable testimonial & revenue/impact", "portfolioFormat": "Portfolio proof" }
    ],
    "businessIdeasFromDiscipline": [
      {
        "name": "Lean Venture / Service Idea 1",
        "concept": "Clear description of the business rooted in their discipline",
        "targetCustomers": "Who pays for this in ${country} or globally",
        "startupCapitalTier": "Bootstrap (Under ₦100k / $100) | Lean (₦100k–₦500k) | Growth",
        "first30DaysValidation": "Exact step to get first 3 paying customers before spending big",
        "revenueModel": "Retainer / Project Fee / Subscription / Margin"
      },
      {
        "name": "Lean Venture / Product Idea 2",
        "concept": "Description",
        "targetCustomers": "Target market",
        "startupCapitalTier": "Capital tier",
        "first30DaysValidation": "30-day validation step",
        "revenueModel": "Revenue model"
      },
      {
        "name": "Scalable Digital / Consulting Venture 3",
        "concept": "Description",
        "targetCustomers": "Target market",
        "startupCapitalTier": "Capital tier",
        "first30DaysValidation": "30-day validation step",
        "revenueModel": "Revenue model"
      }
    ],
    "whereToAcquireSkills": [
      { "skill": "Critical Skill 1", "platform": "Platform (Coursera/ALX/AWS/Google/Udemy/Local Institute)", "courseName": "Exact Course or Track", "costTier": "Free / Financial Aid / Affordable / Paid", "duration": "e.g. 4–6 weeks" },
      { "skill": "Critical Skill 2", "platform": "Platform", "courseName": "Exact Course", "costTier": "Cost tier", "duration": "Duration" },
      { "skill": "Critical Skill 3", "platform": "Platform", "courseName": "Exact Course", "costTier": "Cost tier", "duration": "Duration" },
      { "skill": "Critical Skill 4", "platform": "Platform", "courseName": "Exact Course", "costTier": "Cost tier", "duration": "Duration" }
    ]
  }
}`,
  };
}

// =========================================================================
// 1. runCareerAssessmentV2
// =========================================================================
exports.runCareerAssessmentV2 = onCall(
  { region: 'us-central1', timeoutSeconds: 120, memory: '512MiB', secrets: [OPENAI_API_KEY, GEMINI_API_KEY] },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Please sign in to run a Career Assessment.');
    }
    const uid = request.auth.uid;
    const { stage: rawStage, answers = {} } = request.data || {};
    const validStages = new Set(['jss', 'ss', 'undergraduate', 'graduate']);
    const stage = validStages.has(String(rawStage || '').toLowerCase())
      ? String(rawStage).toLowerCase()
      : 'ss';

    try {
      const signals = await loadStudentAcademicSignals(uid);
      const { system, user } = buildAssessmentPrompts(stage, {
        ...signals,
        answers,
      });

      const providerCfg = await resolveCareerProvider(3800, 0.55);
      const raw = await callLLMGeneric(providerCfg, [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ]);

      const parsed = cleanAndParseJson(raw);
      const rawMatches = Array.isArray(parsed.matches) ? parsed.matches : [];
      if (rawMatches.length < 3) {
        throw new Error('AI returned too few career matches. Please retry.');
      }

      const matches = rawMatches.slice(0, 6).map((m, idx) => ({
        ...m,
        rank: idx + 1,
        slug: slugify(m.title || `path_${idx + 1}`),
        isRecommended: idx === 0,
        badge: idx === 0 ? 'Recommended #1' : m.badge || (idx <= 2 ? 'Strong Fit' : 'Great Alternative'),
        matchScore: Math.max(55, Math.min(99, Number(m.matchScore ?? m.score ?? (94 - idx * 4)) || 85)),
        relevance5YrScore: Math.max(50, Math.min(99, Number(m.relevance5YrScore ?? 85) || 85)),
        transitionEaseScore: Math.max(1, Math.min(10, Number(m.transitionEaseScore ?? 7) || 7)),
      }));

      const result = {
        ...parsed,
        matches,
      };

      const assessRef = db.collection('users').doc(uid).collection('career_assessments').doc();
      const country = String(answers.country || signals.user.country || 'Nigeria');
      const topMatch = matches[0];

      const docPayload = {
        assessmentId: assessRef.id,
        userId: uid,
        version: 2,
        stage,
        country,
        status: 'completed',
        answers,
        result,
        topRecommendationTitle: topMatch?.title || 'Career Path',
        topRecommendationSlug: topMatch?.slug || 'career',
        topRecommendationScore: topMatch?.matchScore || 90,
        recommendedStream: result.streamRecommendation?.primaryStream || null,
        archetype: result.careerDna?.archetype || null,
        exploredDossiers: [],
        roadmapProgress: {},
        sourceModel: providerCfg.model,
        submittedAt: admin.firestore.FieldValue.serverTimestamp(),
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      };

      await assessRef.set(docPayload);

      // Sync concise career summary onto user doc for Parent Portal & Dashboard visibility
      await db
        .collection('users')
        .doc(uid)
        .set(
          {
            latestCareerSummary: {
              assessmentId: assessRef.id,
              stage,
              archetype: result.careerDna?.archetype || '',
              topMatchTitle: topMatch?.title || '',
              topMatchScore: topMatch?.matchScore || 90,
              recommendedStream: result.streamRecommendation?.primaryStream || null,
              backupStream: result.streamRecommendation?.backupStream || null,
              matchCount: matches.length,
              updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            },
          },
          { merge: true }
        )
        .catch(() => {});

      return {
        ok: true,
        assessmentId: assessRef.id,
        stage,
        country,
        result,
      };
    } catch (err) {
      if (err instanceof HttpsError) throw err;
      console.error('[runCareerAssessmentV2] error:', err);
      await db.collection('ai_logs').add({
        function: 'runCareerAssessmentV2',
        uid,
        stage,
        error: err.message || String(err),
        timestamp: new Date().toISOString(),
      }).catch(() => {});
      throw new HttpsError('internal', err.message || 'Career assessment analysis failed.');
    }
  }
);

// =========================================================================
// 2. generateCareerDossierV2
// =========================================================================
exports.generateCareerDossierV2 = onCall(
  { region: 'us-central1', timeoutSeconds: 120, memory: '512MiB', secrets: [OPENAI_API_KEY, GEMINI_API_KEY] },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Please sign in to generate a Career Dossier.');
    }
    const uid = request.auth.uid;
    const { assessmentId, careerSlug, careerTitle, force = false } = request.data || {};
    if (!assessmentId || !careerTitle) {
      throw new HttpsError('invalid-argument', 'assessmentId and careerTitle are required.');
    }

    const safeSlug = slugify(careerSlug || careerTitle);
    const assessRef = db.collection('users').doc(uid).collection('career_assessments').doc(assessmentId);
    const dossierRef = assessRef.collection('dossiers').doc(safeSlug);

    try {
      if (!force) {
        const cachedSnap = await dossierRef.get();
        if (cachedSnap.exists) {
          const cached = cachedSnap.data() || {};
          return {
            ok: true,
            cached: true,
            slug: safeSlug,
            dossier: cached.dossier || cached,
          };
        }
      }

      const assessSnap = await assessRef.get();
      if (!assessSnap.exists) {
        throw new HttpsError('not-found', 'Career assessment not found.');
      }
      const assessData = assessSnap.data() || {};
      const stage = assessData.stage || 'ss';
      const matches = Array.isArray(assessData.result?.matches) ? assessData.result.matches : [];
      const matchCard =
        matches.find((m) => m.slug === safeSlug || m.title === careerTitle) || null;

      const { system, user } = buildDossierPrompts(stage, assessData, careerTitle, matchCard);
      const providerCfg = await resolveCareerProvider(4000, 0.5);
      const raw = await callLLMGeneric(providerCfg, [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ]);

      const dossier = cleanAndParseJson(raw);
      dossier.careerTitle = dossier.careerTitle || careerTitle;
      dossier.slug = safeSlug;
      dossier.stage = stage;

      await dossierRef.set({
        slug: safeSlug,
        careerTitle: dossier.careerTitle,
        stage,
        assessmentId,
        dossier,
        sourceModel: providerCfg.model,
        generatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      await assessRef
        .set(
          {
            exploredDossiers: admin.firestore.FieldValue.arrayUnion(safeSlug),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        )
        .catch(() => {});

      return {
        ok: true,
        cached: false,
        slug: safeSlug,
        dossier,
      };
    } catch (err) {
      if (err instanceof HttpsError) throw err;
      console.error('[generateCareerDossierV2] error:', err);
      throw new HttpsError('internal', err.message || 'Could not generate deep career dossier.');
    }
  }
);

// =========================================================================
// 3. chatCareerCoachV2 (Full Assessment + All Matches + Dossier Context)
// =========================================================================
exports.chatCareerCoachV2 = onCall(
  { region: 'us-central1', timeoutSeconds: 90, memory: '512MiB', secrets: [OPENAI_API_KEY, GEMINI_API_KEY] },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Please sign in to chat with your AI Career Coach.');
    }
    const uid = request.auth.uid;
    const {
      chatId: incomingChatId,
      assessmentId,
      careerSlug,
      careerTitle,
      chatMode: rawChatMode,
      stage: incomingStage,
      message,
    } = request.data || {};

    const cleanMessage = String(message || '').trim();
    if (!cleanMessage) {
      throw new HttpsError('invalid-argument', 'Message cannot be empty.');
    }

    const chatMode = rawChatMode === 'general' ? 'general' : 'report';

    try {
      const userSnap = await db.collection('users').doc(uid).get().catch(() => null);
      const userProfile = userSnap && userSnap.exists ? userSnap.data() || {} : {};

      let assessData = null;
      let resolvedAssessmentId = assessmentId || null;

      if (resolvedAssessmentId) {
        const snap = await db
          .collection('users')
          .doc(uid)
          .collection('career_assessments')
          .doc(resolvedAssessmentId)
          .get();
        if (snap.exists) assessData = snap.data() || {};
      } else {
        const latestSnap = await db
          .collection('users')
          .doc(uid)
          .collection('career_assessments')
          .where('version', '==', 2)
          .limit(10)
          .get();
        if (!latestSnap.empty) {
          const sorted = latestSnap.docs.sort((a, b) => {
            const am = a.data().updatedAt?.toMillis?.() || 0;
            const bm = b.data().updatedAt?.toMillis?.() || 0;
            return bm - am;
          });
          assessData = sorted[0].data() || {};
          resolvedAssessmentId = sorted[0].id;
        }
      }

      let activeDossier = null;
      if (chatMode === 'report' && resolvedAssessmentId && careerSlug) {
        const dSnap = await db
          .collection('users')
          .doc(uid)
          .collection('career_assessments')
          .doc(resolvedAssessmentId)
          .collection('dossiers')
          .doc(slugify(careerSlug))
          .get();
        if (dSnap.exists) {
          activeDossier = dSnap.data()?.dossier || dSnap.data();
        }
      }

      const inferredProfileStage = (() => {
        const ed = String(userProfile.educationLevel || '').toLowerCase();
        const cls = String(userProfile.currentClass || '').toUpperCase();
        if (ed.includes('grad') && !ed.includes('undergrad')) return 'graduate';
        if (ed.includes('undergrad') || ed.includes('terti')) return 'undergraduate';
        if (cls.startsWith('JSS')) return 'jss';
        return 'ss';
      })();

      const stage = assessData?.stage || incomingStage || inferredProfileStage;
      const country = assessData?.country || userProfile.country || 'Nigeria';
      const matches = Array.isArray(assessData?.result?.matches)
        ? assessData.result.matches
        : [];

      const chatId =
        incomingChatId ||
        `${chatMode}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const chatRef = db.collection('users').doc(uid).collection('career_chats').doc(chatId);
      const chatSnap = await chatRef.get();
      const existingData = chatSnap.exists ? chatSnap.data() || {} : {};
      const priorMessages = Array.isArray(existingData.messages)
        ? existingData.messages.slice(-12)
        : [];

      const contextDigest = {
        chatMode,
        stage,
        country,
        studentProfile: {
          name: userProfile.fullName || userProfile.displayName || 'Scholar',
          educationLevel: userProfile.educationLevel || null,
          currentClass: userProfile.currentClass || null,
          academicStream: userProfile.academicStream || null,
          currentSubjects: userProfile.currentSubjects || [],
          discipline: userProfile.discipline || userProfile.course || null,
          currentLevel: userProfile.currentLevel || null,
          institution: userProfile.institution || null,
          employmentStatus: userProfile.employmentStatus || null,
          careerPathChoice: userProfile.careerPathChoice || null,
          specialization: userProfile.specialization || null,
          targetRole: userProfile.targetRole || null,
        },
        hasCompletedAssessment: Boolean(assessData),
        answers: assessData?.answers || {},
        careerDna: assessData?.result?.careerDna || null,
        streamRecommendation: assessData?.result?.streamRecommendation || null,
        streamAlignmentCheck: assessData?.result?.streamAlignmentCheck || null,
        dreamRealityCheck: assessData?.result?.dreamRealityCheck || null,
        allMatchedPaths: matches.map((m) => ({
          rank: m.rank,
          isRecommended: m.isRecommended,
          title: m.title,
          matchScore: m.matchScore,
          relevance5YrScore: m.relevance5YrScore,
          salaryRange: m.salaryRange,
          shortSummary: m.shortSummary,
          streamRequired: m.streamRequired,
          jambSubjects: m.jambSubjects,
        })),
        activeDossierFocused: activeDossier
          ? {
              careerTitle: activeDossier.careerTitle,
              overview: activeDossier.overview,
              fiveYearOutlook: activeDossier.fiveYearOutlook,
              salaryOutlook: activeDossier.salaryOutlook,
              skillsNeeded: activeDossier.skillsNeeded,
              roadmap: activeDossier.roadmap,
              jssGuide: activeDossier.jssGuide,
              ssGuide: activeDossier.ssGuide,
              undergradGuide: activeDossier.undergradGuide,
              graduateGuide: activeDossier.graduateGuide,
            }
          : null,
      };

      const systemPrompt = `You are the Akeko+ AI Career Coach & Personal Strategist.
You can answer ANY career, stream choice, university admission, specialization, certification, job positioning, scholarship, or entrepreneurship question tailored to this learner's stage (${stage}) and country (${country}).
${
  assessData
    ? 'You ALSO have full awareness of this student\'s completed Career Assessment, Career DNA, all 6 matched pathways, and active dossier below — weave those insights in whenever helpful!'
    : 'This student has not run a full Career Assessment yet, so answer their question thoroughly using their profile below and gently invite them to run a full assessment if they want a personalized 6-path report.'
}
Guidelines:
- Be warm, practical, honest, and structured (use clean bullet points & bold headings where helpful).
- You can compare careers, explain WAEC/JAMB/university requirements, advise on parent conversations, design 30-day starter plans, recommend free/affordable certifications, or validate discipline-based business ideas.
- Keep replies crisp and actionable (typically 150-320 words unless they ask for a deep checklist).

STUDENT CONTEXT:
${JSON.stringify(contextDigest, null, 2)}`;

      const llmMessages = [
        { role: 'system', content: systemPrompt },
        ...priorMessages.map((m) => ({
          role: m.role === 'user' ? 'user' : 'assistant',
          content: String(m.content || ''),
        })),
        { role: 'user', content: cleanMessage },
      ];

      const providerCfg = await resolveCareerProvider(1400, 0.6);
      const replyContent = await callLLMGeneric(providerCfg, llmMessages);

      const nowIso = new Date().toISOString();
      const userTurn = { role: 'user', content: cleanMessage, timestamp: nowIso };
      const assistantTurn = {
        role: 'assistant',
        content: replyContent || 'Here is tailored career guidance for you.',
        timestamp: new Date().toISOString(),
      };

      const updatedMessages = [...(Array.isArray(existingData.messages) ? existingData.messages : []), userTurn, assistantTurn];
      const shortTopic =
        cleanMessage.length > 48 ? `${cleanMessage.slice(0, 48).trim()}...` : cleanMessage;
      const threadTitle =
        existingData.title ||
        (chatMode === 'general'
          ? shortTopic
          : careerTitle
            ? `${careerTitle} · Report Coach`
            : assessData?.topRecommendationTitle
              ? `${assessData.topRecommendationTitle} · Career Strategy`
              : shortTopic);

      await chatRef.set(
        {
          id: chatId,
          userId: uid,
          chatMode,
          assessmentId: chatMode === 'report' ? resolvedAssessmentId : resolvedAssessmentId || null,
          stage,
          careerSlug: careerSlug ? slugify(careerSlug) : null,
          careerTitle:
            chatMode === 'general'
              ? null
              : careerTitle || assessData?.topRecommendationTitle || null,
          title: threadTitle,
          lastMessagePreview: cleanMessage.slice(0, 110),
          messageCount: updatedMessages.length,
          messages: updatedMessages,
          createdAt: existingData.createdAt || admin.firestore.FieldValue.serverTimestamp(),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      return {
        ok: true,
        chatId,
        chatMode,
        title: threadTitle,
        reply: assistantTurn,
      };
    } catch (err) {
      if (err instanceof HttpsError) throw err;
      console.error('[chatCareerCoachV2] error:', err);
      throw new HttpsError('internal', err.message || 'Career Coach could not respond right now.');
    }
  }
);

// =========================================================================
// 4. createCareerShareSnapshot & getSharedCareerReport
// =========================================================================
exports.createCareerShareSnapshot = onCall(
  { region: 'us-central1', timeoutSeconds: 30 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Sign in to share your Career Report.');
    }
    const uid = request.auth.uid;
    const { assessmentId, careerSlug, revoke = false } = request.data || {};
    if (!assessmentId) {
      throw new HttpsError('invalid-argument', 'assessmentId is required.');
    }

    const assessRef = db.collection('users').doc(uid).collection('career_assessments').doc(assessmentId);
    const assessSnap = await assessRef.get();
    if (!assessSnap.exists) {
      throw new HttpsError('not-found', 'Career assessment not found.');
    }
    const assess = assessSnap.data() || {};

    if (revoke) {
      if (assess.shareId) {
        await db
          .collection('shared_career_reports')
          .doc(assess.shareId)
          .set({ revoked: true, updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true })
          .catch(() => {});
        await assessRef.set({ shareId: null }, { merge: true });
      }
      return { ok: true, revoked: true };
    }

    const userSnap = await db.collection('users').doc(uid).get().catch(() => null);
    const fullName =
      assess.answers?.fullName ||
      userSnap?.data()?.fullName ||
      userSnap?.data()?.displayName ||
      'Akeko+ Scholar';
    const firstName = String(fullName).trim().split(/\s+/)[0] || 'Scholar';

    let dossier = null;
    const targetSlug = careerSlug ? slugify(careerSlug) : assess.topRecommendationSlug || null;
    if (targetSlug) {
      const dSnap = await assessRef.collection('dossiers').doc(targetSlug).get();
      if (dSnap.exists) {
        dossier = dSnap.data()?.dossier || dSnap.data();
      }
    }

    const shareId = assess.shareId || crypto.randomBytes(12).toString('hex');
    await db
      .collection('shared_career_reports')
      .doc(shareId)
      .set({
        shareId,
        ownerUid: uid,
        assessmentId,
        studentFirstName: firstName,
        stage: assess.stage || 'ss',
        country: assess.country || 'Nigeria',
        educationContext:
          assess.answers?.currentClass ||
          assess.answers?.discipline ||
          assess.answers?.currentLevel ||
          '',
        academicStream: assess.answers?.academicStream || null,
        result: assess.result || null,
        featuredDossier: dossier,
        revoked: false,
        viewCount: admin.firestore.FieldValue.increment(0),
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

    await assessRef.set({ shareId }, { merge: true });

    return {
      ok: true,
      shareId,
      sharePath: `/career/share/${shareId}`,
    };
  }
);

exports.getSharedCareerReport = onCall(
  { region: 'us-central1', timeoutSeconds: 30 },
  async (request) => {
    const shareId = String(request.data?.shareId || '').trim();
    if (!shareId || shareId.length < 10) {
      throw new HttpsError('invalid-argument', 'Invalid report link.');
    }
    const ref = db.collection('shared_career_reports').doc(shareId);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new HttpsError('not-found', 'This shared career report was not found.');
    }
    const data = snap.data() || {};
    if (data.revoked) {
      throw new HttpsError('permission-denied', 'The owner has revoked access to this career report.');
    }

    await ref
      .set({ viewCount: admin.firestore.FieldValue.increment(1) }, { merge: true })
      .catch(() => {});

    return {
      ok: true,
      report: {
        shareId: data.shareId,
        studentFirstName: data.studentFirstName || 'Akeko+ Scholar',
        stage: data.stage || 'ss',
        country: data.country || 'Nigeria',
        educationContext: data.educationContext || '',
        academicStream: data.academicStream || null,
        result: data.result || null,
        featuredDossier: data.featuredDossier || null,
        generatedAtIso: data.updatedAt?.toDate?.()?.toISOString?.() || new Date().toISOString(),
      },
    };
  }
);
