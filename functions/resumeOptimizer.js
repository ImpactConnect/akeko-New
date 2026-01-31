const functions = require('firebase-functions');
const admin = require('firebase-admin');
const { getResumeProviderConfig, callLLMGeneric } = require('./utils/aiHandler');

/**
 * Extract and optimize existing resume for a new target role
 * Input: resume text, target role details
 * Output: structured, optimized resume data
 */
exports.optimizeExistingResume = functions.https.onRequest((req, res) => {
  const cors = require('cors')({ origin: true });

  cors(req, res, async () => {
    try {
      if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
      }

      const { resumeText, targetRole, template, userId } = req.body || {};

      if (!resumeText || !targetRole || !userId) {
        return res.status(400).json({
          error: 'resumeText, targetRole, and userId are required'
        });
      }

      // Phase 1: Parse existing resume into structured data
      const parsedResume = await parseResumeText(resumeText);

      // Phase 2: Optimize for target role
      const optimizedResume = await optimizeForTargetRole(
        parsedResume,
        targetRole
      );

      return res.status(200).json({
        success: true,
        resumeData: optimizedResume
      });
    } catch (error) {
      console.error('[optimizeExistingResume] Error:', error);
      return res.status(500).json({
        error: 'Failed to optimize resume',
        details: error.message
      });
    }
  });
});

/**
 * Phase 1: Parse resume text into structured format
 */
async function parseResumeText(resumeText) {
  const providerCfg = await getResumeProviderConfig();

  const prompt = `You are a resume parser. Extract structured information from this resume text.

RESUME TEXT:
${resumeText}

Extract and return a JSON object with these fields:
{
  "contact": {
    "firstName": "string",
    "lastName": "string",
    "email": "string",
    "phone": "string",
    "location": "city, state/country",
    "linkedin": "url (if present)",
    "portfolio": "url (if present)"
  },
  "summary": "professional summary/objective (if present)",
  "experience": [
    {
      "title": "job title",
      "company": "company name",
      "location": "city, state/country",
      "startDate": "MM/YYYY",
      "endDate": "MM/YYYY or Present",
      "current": boolean,
      "achievements": ["achievement 1", "achievement 2", ...]
    }
  ],
  "education": [
    {
      "degree": "degree name",
      "field": "field of study",
      "institution": "school name",
      "location": "city, state/country",
      "graduationDate": "MM/YYYY",
      "gpa": "x.xx (if present)"
    }
  ],
  "skills": {
    "technical": ["skill1", "skill2", ...],
    "soft": ["skill1", "skill2", ...],
    "languages": ["language1", "language2", ...]
  },
  "certifications": [
    {
      "name": "certification name",
      "issuer": "issuing organization",
      "date": "MM/YYYY",
      "expires": "MM/YYYY (if applicable)"
    }
  ],
  "projects": [
    {
      "name": "project name",
      "description": "brief description",
      "technologies": ["tech1", "tech2", ...],
      "url": "link (if present)"
    }
  ]
}

CRITICAL: Return ONLY valid JSON. No markdown, no explanations, just the JSON object.`;

  const response = await callLLMGeneric({
    providerId: providerCfg.providerId,
    apiBase: providerCfg.apiBase,
    apiKey: providerCfg.apiKey,
    model: providerCfg.model,
    temperature: 0.3,
    maxTokens: 2000,
  }, [{ role: 'user', content: prompt }]);

  // Parse JSON response
  const jsonMatch = response.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    throw new Error('Failed to parse resume - invalid JSON response');
  }

  return JSON.parse(jsonMatch[0]);
}

/**
 * Phase 2: Optimize resume for target role
 */
async function optimizeForTargetRole(parsedResume, targetRole) {
  const providerCfg = await getResumeProviderConfig();

  const { titles, industryKeywords, requirements, jobDescription, seniority } = targetRole;

  const prompt = `You are a professional resume optimizer. Optimize this resume for the target role.

CURRENT RESUME DATA:
${JSON.stringify(parsedResume, null, 2)}

TARGET ROLE:
- Job Titles: ${titles.join(', ')}
- Industry: ${(industryKeywords || []).join(', ')}
- Seniority: ${seniority}
- Requirements: ${requirements || 'Not specified'}
- Job Description: ${jobDescription || 'Not specified'}

OPTIMIZATION TASKS:
1. **Professional Summary**: Rewrite to target the role, highlight relevant experience and skills
2. **Experience**: 
   - Reorder experiences to prioritize relevant roles
   - Rewrite achievement bullets to:
     * Match job requirements keywords
     * Use action verbs and quantifiable metrics
     * Highlight transferable skills
     * Add relevant technologies/tools from job description
3. **Skills**:
   - Prioritize skills matching job requirements
   - Add missing relevant skills if candidate has related experience
   - Group by relevance to target role
4. **Education & Certifications**: Keep as-is unless irrelevant
5. **Projects**: Highlight projects using relevant technologies

CRITICAL RULES:
- DO NOT fabricate experience or skills
- DO NOT change dates, company names, or job titles
- ONLY enhance how existing experience is described
- Focus on relevance to target role
- Use industry-standard keywords
- Keep professional tone matching seniority level

Return the optimized resume in the SAME JSON format. Return ONLY valid JSON, no explanations.`;

  const response = await callLLMGeneric({
    providerId: providerCfg.providerId,
    apiBase: providerCfg.apiBase,
    apiKey: providerCfg.apiKey,
    model: providerCfg.model,
    temperature: 0.7,
    maxTokens: 3000,
  }, [{ role: 'user', content: prompt }]);

  // Parse JSON response
  const jsonMatch = response.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    throw new Error('Failed to optimize resume - invalid JSON response');
  }

  const optimized = JSON.parse(jsonMatch[0]);

  // Add target role info
  optimized.target = {
    titles: titles || [],
    industryKeywords: industryKeywords || [],
    requirements: requirements || '',
    jobDescription: jobDescription || '',
    seniority: seniority || 'entry'
  };

  return optimized;
}
