const functions = require('firebase-functions');
const admin = require('firebase-admin');
const cors = require('cors')({ origin: true });
const { getResumeProviderConfig, callLLMGeneric } = require('./utils/aiHandler');

/**
 * Analyze job description for keywords and compare with resume
 */
exports.analyzeKeywords = functions.https.onRequest((req, res) => {
    cors(req, res, async () => {
        try {
            if (req.method !== 'POST') {
                return res.status(405).json({ error: 'Method not allowed' });
            }

            const { resumeId, jobDescription } = req.body || {};
            if (!resumeId || !jobDescription) {
                return res.status(400).json({ error: 'resumeId and jobDescription are required' });
            }

            const db = admin.firestore();
            const resumeDoc = await db.collection('resumes').doc(resumeId).get();

            if (!resumeDoc.exists) {
                return res.status(404).json({ error: 'Resume not found' });
            }

            const resumeData = resumeDoc.data() || {};
            const analysis = await extractAndCompareKeywords(resumeData, jobDescription);

            return res.status(200).json(analysis);
        } catch (error) {
            console.error('[analyzeKeywords] Error:', error);
            return res.status(500).json({
                error: 'Failed to analyze keywords',
                details: error.message,
            });
        }
    });
});

/**
 * Generate personalized cover letter
 */
exports.generateCoverLetter = functions.https.onRequest((req, res) => {
    cors(req, res, async () => {
        try {
            if (req.method !== 'POST') {
                return res.status(405).json({ error: 'Method not allowed' });
            }

            const {
                resumeId,
                jobTitle,
                company,
                industry,
                jobDescription,
                tone,
                companyAddress,
                candidateInfo
            } = req.body || {};

            if (!resumeId || !jobTitle || !company) {
                return res.status(400).json({
                    error: 'resumeId, jobTitle, and company are required'
                });
            }

            const db = admin.firestore();
            const resumeDoc = await db.collection('resumes').doc(resumeId).get();

            if (!resumeDoc.exists) {
                return res.status(404).json({ error: 'Resume not found' });
            }

            const resumeData = resumeDoc.data() || {};
            const coverLetter = await generateCoverLetterContent(
                resumeData,
                jobTitle,
                company,
                industry || '',
                jobDescription || '',
                tone || 'professional',
                companyAddress || {},
                candidateInfo || {}
            );

            return res.status(200).json(coverLetter);
        } catch (error) {
            console.error('[generateCoverLetter] Error:', error);
            return res.status(500).json({
                error: 'Failed to generate cover letter',
                details: error.message,
            });
        }
    });
});

// Helper: Extract keywords from job description and compare with resume
async function extractAndCompareKeywords(resumeData, jobDescription) {
    const providerCfg = await getResumeProviderConfig();

    // Extract keywords using AI
    const extractionPrompt = `You are an ATS (Applicant Tracking System) keyword expert. Analyze this job description and extract the most important keywords in three categories:

Job Description:
${jobDescription}

Return ONLY a JSON object with this exact structure (no markdown, no additional text):
{
  "technical": ["keyword1", "keyword2"],
  "soft": ["keyword1", "keyword2"],
  "industry": ["keyword1", "keyword2"]
}

Focus on:
- Technical: Programming languages, tools, frameworks, technologies
- Soft: Leadership, communication, problem-solving skills
- Industry: Domain-specific terms, methodologies, certifications`;

    const keywordsJson = await callLLMGeneric({
        providerId: providerCfg.providerId,
        apiBase: providerCfg.apiBase,
        apiKey: providerCfg.apiKey,
        model: providerCfg.model,
        temperature: 0.3,
        maxTokens: 500,
    }, [{ role: 'user', content: extractionPrompt }]);

    let extractedKeywords;
    try {
        extractedKeywords = JSON.parse(keywordsJson);
    } catch (e) {
        // Fallback basic extraction
        extractedKeywords = {
            technical: [],
            soft: [],
            industry: []
        };
    }

    // Build resume keyword list
    const resumeText = [
        resumeData.summary || '',
        JSON.stringify(resumeData.skills || {}),
        JSON.stringify(resumeData.experience || []),
        JSON.stringify(resumeData.education || [])
    ].join(' ').toLowerCase();

    // Compare
    const allJobKeywords = [
        ...(extractedKeywords.technical || []),
        ...(extractedKeywords.soft || []),
        ...(extractedKeywords.industry || [])
    ];

    const present = [];
    const missing = [];

    allJobKeywords.forEach(keyword => {
        if (resumeText.includes(keyword.toLowerCase())) {
            present.push(keyword);
        } else {
            missing.push(keyword);
        }
    });

    const matchScore = allJobKeywords.length > 0
        ? Math.round((present.length / allJobKeywords.length) * 100)
        : 0;

    // Generate suggestions for missing keywords
    const suggestions = missing.map(keyword => {
        let section = 'skills';
        let suggestionText = `Add to your skills section`;

        // Determine best section
        if ((extractedKeywords.technical || []).includes(keyword)) {
            section = 'skills';
            suggestionText = `Add "${keyword}" to your technical skills`;
        } else if ((extractedKeywords.soft || []).includes(keyword)) {
            section = 'skills';
            suggestionText = `Add "${keyword}" to your soft skills or demonstrate in experience`;
        } else {
            section = 'experience';
            suggestionText = `Mention "${keyword}" in your work experience or projects`;
        }

        return {
            keyword,
            section,
            suggestion: suggestionText,
            priority: present.length < allJobKeywords.length * 0.5 ? 'high' : 'medium'
        };
    });

    return {
        keywords: extractedKeywords,
        matching: {
            present,
            missing,
            matchScore
        },
        suggestions
    };
}

// Helper: Generate cover letter content
async function generateCoverLetterContent(resumeData, jobTitle, company, industry, jobDescription, tone, companyAddress, candidateInfo) {
    const providerCfg = await getResumeProviderConfig();

    const toneGuidance = {
        formal: 'Use very formal, traditional business language. Address as "Dear Hiring Manager".',
        professional: 'Use professional but warm language. Be conversational yet respectful.',
        casual: 'Use friendly, approachable language while maintaining professionalism.'
    };

    // Extract key qualifications and skills
    const technicalSkills = (resumeData.skills?.technical || []).join(', ');
    const softSkills = (resumeData.skills?.soft || []).join(', ');

    // Extract education highlights
    const education = resumeData.education || [];
    const highestDegree = education.length > 0 ? education[0].degree + ' in ' + education[0].field : '';

    // Extract top 3 experiences with achievements
    const experiences = (resumeData.experience || []).slice(0, 3).map(exp => ({
        title: exp.title,
        company: exp.company,
        achievements: exp.achievements || exp.responsibilities
    }));

    const prompt = `You are a professional cover letter writer. Create a compelling, tailored cover letter for this job application.

CANDIDATE INFORMATION:
Name: ${resumeData.fullName || resumeData.name || candidateInfo.name || '[Your Name]'}
Professional Summary: ${resumeData.summary || ''}
Highest Education: ${highestDegree}
Technical Skills: ${technicalSkills}
Soft Skills: ${softSkills}

RELEVANT EXPERIENCE:
${experiences.map((exp, i) => `${i + 1}. ${exp.title} at ${exp.company}
   Key Achievements: ${exp.achievements}`).join('\n\n')}

JOB APPLICATION:
Position: ${jobTitle}
Company: ${company}
${industry ? `Industry: ${industry}` : ''}
${jobDescription ? `Job Description: ${jobDescription}` : ''}

TONE: ${toneGuidance[tone] || toneGuidance.professional}

Write a cover letter that:
1. Opens with a strong hook showing genuine enthusiasm for the ${jobTitle} role at ${company}
2. Links 2-3 specific achievements from the candidate's experience to the job requirements
3. Highlights relevant technical and soft skills that match the role
4. Demonstrates understanding of ${company}${industry ? ` and the ${industry} industry` : ''}
5. Shows how the candidate's background makes them uniquely qualified
6. Keeps it to 3-4 paragraphs (300-400 words)
7. Ends with a clear, confident call to action

CRITICAL: Extract and weave in specific metrics, technologies, and achievements from the experience section. Be specific and quantifiable where possible.

Return ONLY the letter body text (exclude addresses and dates - those will be added separately).`;

    const coverLetterText = await callLLMGeneric({
        providerId: providerCfg.providerId,
        apiBase: providerCfg.apiBase,
        apiKey: providerCfg.apiKey,
        model: providerCfg.model,
        temperature: 0.7,
        maxTokens: 1000,
    }, [{ role: 'user', content: prompt }]);

    // Parse into sections (simple split by paragraph)
    const paragraphs = coverLetterText.trim().split('\n\n').filter(p => p.trim());

    return {
        fullText: coverLetterText.trim(),
        sections: {
            introduction: paragraphs[0] || '',
            body: paragraphs.slice(1, -1).join('\n\n') || '',
            closing: paragraphs[paragraphs.length - 1] || ''
        },
        metadata: {
            jobTitle,
            company,
            industry,
            tone,
            generatedAt: new Date().toISOString()
        }
    };
}
