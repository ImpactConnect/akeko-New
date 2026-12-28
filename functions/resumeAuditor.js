const functions = require('firebase-functions');
const admin = require('firebase-admin');
const cors = require('cors')({ origin: true });
const { getResumeProviderConfig, callLLMGeneric } = require('./utils/aiHandler');
const { verifyBearerToken, isAdminUser } = require('./utils/httpAuthGuard');

const SAFE_RESUME_SECTIONS = new Set([
    'summary',
    'headline',
    'experience',
    'education',
    'skills',
    'projects',
    'certifications',
    'achievements',
    'languages',
    'awards',
]);

/**
 * Analyze resume against job requirements
 * Returns score and actionable feedback
 */
exports.analyzeResumeVsJob = functions.https.onRequest((req, res) => {
    cors(req, res, async () => {
        try {
            if (req.method !== 'POST') {
                return res.status(405).json({ error: 'Method not allowed' });
            }

            const decoded = await verifyBearerToken(req, res);
            if (!decoded) return;

            const { resumeId } = req.body || {};
            if (!resumeId) {
                return res.status(400).json({ error: 'resumeId is required' });
            }

            const db = admin.firestore();
            const resumeDoc = await db.collection('resumes').doc(resumeId).get();

            if (!resumeDoc.exists) {
                return res.status(404).json({ error: 'Resume not found' });
            }

            const resumeData = resumeDoc.data() || {};
            const ownerId = resumeData.userId || resumeData.uid;
            if (ownerId && ownerId !== decoded.uid && !(await isAdminUser(decoded, db))) {
                return res.status(403).json({ error: 'You do not have permission to audit this resume.' });
            }

            // AI Token System: Deduct 5 Credits from the authenticated owner (with refund on failure)
            const { checkAndDeductCredits, refundCredits } = require('./utils/creditHandler');
            const billUid = decoded.uid;
            let deducted = false;
            try {
                await checkAndDeductCredits(billUid, 5);
                deducted = true;
            } catch (creditErr) {
                if (creditErr.code === 'resource-exhausted') {
                    return res.status(402).json({ error: creditErr.message, code: 'resource-exhausted' });
                }
                return res.status(500).json({ error: 'Credit check failed', details: creditErr.message });
            }

            let analysis;
            try {
                analysis = await analyzeResume(resumeData);
            } catch (err) {
                if (deducted) await refundCredits(billUid, 5).catch(() => {});
                throw err;
            }

            return res.status(200).json(analysis);
        } catch (error) {
            console.error('[analyzeResumeVsJob] Error:', error);
            return res.status(500).json({
                error: 'Failed to analyze resume',
                details: error.message,
            });
        }
    });
});

/**
 * Generate AI-optimized content for a section
 */
exports.optimizeResumeSection = functions.https.onRequest((req, res) => {
    cors(req, res, async () => {
        try {
            if (req.method !== 'POST') {
                return res.status(405).json({ error: 'Method not allowed' });
            }

            const decoded = await verifyBearerToken(req, res);
            if (!decoded) return;

            const { resumeId, section, feedbackId } = req.body || {};

            if (!resumeId || !section || !feedbackId) {
                return res.status(400).json({ error: 'resumeId, section, and feedbackId are required' });
            }

            const db = admin.firestore();
            const resumeDoc = await db.collection('resumes').doc(resumeId).get();

            if (!resumeDoc.exists) {
                return res.status(404).json({ error: 'Resume not found' });
            }

            const resumeData = resumeDoc.data() || {};
            const ownerId = resumeData.userId || resumeData.uid;
            if (ownerId && ownerId !== decoded.uid && !(await isAdminUser(decoded, db))) {
                return res.status(403).json({ error: 'You do not have permission to optimize this resume.' });
            }
            const optimized = await generateOptimization(resumeData, section, feedbackId);

            return res.status(200).json(optimized);
        } catch (error) {
            console.error('[optimizeResumeSection] Error:', error);
            return res.status(500).json({
                error: 'Failed to optimize section',
                details: error.message,
            });
        }
    });
});

/**
 * Apply optimization and recalculate score
 */
exports.applyOptimization = functions.https.onRequest((req, res) => {
    cors(req, res, async () => {
        try {
            if (req.method !== 'POST') {
                return res.status(405).json({ error: 'Method not allowed' });
            }

            const decoded = await verifyBearerToken(req, res);
            if (!decoded) return;

            const { resumeId, section, newContent } = req.body || {};

            if (!resumeId || !section || newContent === undefined) {
                return res.status(400).json({ error: 'resumeId, section, and newContent are required' });
            }
            if (!SAFE_RESUME_SECTIONS.has(String(section))) {
                return res.status(400).json({ error: 'Unsupported resume section.' });
            }

            const db = admin.firestore();
            const resumeRef = db.collection('resumes').doc(resumeId);
            const resumeDoc = await resumeRef.get();

            if (!resumeDoc.exists) {
                return res.status(404).json({ error: 'Resume not found' });
            }
            const ownerId = resumeDoc.data()?.userId || resumeDoc.data()?.uid;
            if (ownerId && ownerId !== decoded.uid && !(await isAdminUser(decoded, db))) {
                return res.status(403).json({ error: 'You do not have permission to modify this resume.' });
            }

            // Update the resume
            const updateData = {};
            updateData[section] = newContent;
            await resumeRef.update(updateData);

            // Recalculate score
            const updatedDoc = await resumeRef.get();
            const updatedData = updatedDoc.data() || {};
            const analysis = await analyzeResume(updatedData);

            return res.status(200).json({
                success: true,
                newScore: analysis.score,
                newFeedback: analysis.feedback,
            });
        } catch (error) {
            console.error('[applyOptimization] Error:', error);
            return res.status(500).json({
                error: 'Failed to apply optimization',
                details: error.message,
            });
        }
    });
});

// Helper: Analyze resume and generate score + feedback
async function analyzeResume(resumeData) {
    let score = 100;
    const feedback = [];
    const target = resumeData.target || {};
    const targetRole =
        resumeData.targetJobTitle ||
        (target.titles || [])[0] ||
        resumeData.headline ||
        'your target role';

    // --- Hardcoded Basic Checks (Fast & Deterministic; supports both Web & Mobile schemas) ---

    // 1. Check Skills (supports flat string[] OR { technical, soft, languages })
    const rawSkills = resumeData.skills;
    const allSkills = Array.isArray(rawSkills)
        ? rawSkills.filter(Boolean).map(String)
        : [
            ...((rawSkills && rawSkills.technical) || []),
            ...((rawSkills && rawSkills.soft) || []),
            ...((rawSkills && rawSkills.languages) || []),
            ...(Array.isArray(resumeData.softSkills) ? resumeData.softSkills : []),
        ].filter(Boolean).map(String);

    if (allSkills.length < 5) {
        score -= 15;
        feedback.push({
            id: 'missing_skills',
            category: 'Skills',
            title: 'Limited skill set',
            description: `For ${targetRole} roles, consider adding more relevant skills. Aim for at least 6-10 key technical and transferable skills.`,
            priority: 'high',
            section: 'skills'
        });
    }

    // 2. Check Experience & Projects
    const experience = Array.isArray(resumeData.experience) ? resumeData.experience : [];
    const projects = Array.isArray(resumeData.projects) ? resumeData.projects : [];
    const extractItemText = (e) => {
        const bullets = Array.isArray(e.bullets)
            ? e.bullets.join(' ')
            : (e.bullets || '');
        const ach = Array.isArray(e.achievements)
            ? e.achievements.join(' ')
            : (e.achievements || '');
        return `${e.responsibilities || ''} ${ach} ${e.metrics || ''} ${bullets} ${e.description || ''}`;
    };

    if (experience.length === 0 && projects.length === 0) {
        score -= 20;
        feedback.push({
            id: 'no_experience',
            category: 'Experience',
            title: 'No experience or projects listed',
            description: 'Add work history, internships, campus leadership, or portfolio projects with clear outcomes.',
            priority: 'high',
            section: 'experience'
        });
    } else {
        const expText = [...experience, ...projects].map(extractItemText).join(' ');

        const hasMetrics = /\d+%|\$\d+|₦\d+|\d+\+|\d+x|\d+\s*(users|students|clients|hours|days|projects|screens|teams)|increased|reduced|improved|grew|saved/i.test(expText);
        if (!hasMetrics) {
            score -= 15;
            feedback.push({
                id: 'weak_metrics',
                category: 'Experience',
                title: 'Missing quantifiable achievements',
                description: 'Include measurable results with concrete numbers, percentages, or scope (e.g., "Served 2,500+ learners", "Reduced load time by 38%").',
                priority: 'high',
                section: 'experience'
            });
        }

        const hasActionVerbs = /led|managed|developed|designed|implemented|architected|spearheaded|engineered|built|created|launched|optimized|collaborated|analyzed|organized|coordinated/i.test(expText);
        if (!hasActionVerbs) {
            score -= 10;
            feedback.push({
                id: 'weak_verbs',
                category: 'Experience',
                title: 'Weak action verbs',
                description: 'Start bullets with strong action verbs like "Engineered", "Led", "Architected", "Optimized", or "Spearheaded" to show ownership.',
                priority: 'medium',
                section: 'experience'
            });
        }
    }

    // 3. Check Summary
    const summary = String(resumeData.summary || '').trim();
    if (!summary || summary.length < 80) {
        score -= 10;
        feedback.push({
            id: 'weak_summary',
            category: 'Summary',
            title: 'Professional summary too brief',
            description: 'Write 2-4 crisp sentences highlighting your focus area, top strengths, and target opportunity.',
            priority: 'medium',
            section: 'summary'
        });
    }

    // 4. Check Education
    const education = Array.isArray(resumeData.education) ? resumeData.education : [];
    if (education.length === 0) {
        score -= 10;
        feedback.push({
            id: 'no_education',
            category: 'Education',
            title: 'No education listed',
            description: 'Add your school, degree/class level, graduation year, and honours/CGPA if strong.',
            priority: 'medium',
            section: 'education'
        });
    }

    // --- AI Enhanced Analysis (ATS, Keywords, Recommendations) ---
    let atsScore = 0;
    let keywords = { found: [], missing: [] };
    let recommendations = [];

    try {
        const providerCfg = await getResumeProviderConfig();
        const jdSnippet = String(resumeData.targetJobDescription || resumeData.jobDescription || '').slice(0, 2200);
        const prompt = `Analyze this resume for the role/opportunity of "${targetRole}".
${jdSnippet ? `\nTarget Job/Opportunity Description:\n${jdSnippet}\n` : ''}
Resume Data:
${JSON.stringify({
            headline: resumeData.headline || '',
            skills: allSkills,
            experience: experience.map(e => `${e.title || ''} at ${e.company || ''}: ${extractItemText(e).slice(0, 250)}`),
            projects: projects.map(p => `${p.name || p.title || ''}: ${p.description || ''}`),
            education: education.map(ed => `${ed.degree || ''} at ${ed.institution || ed.school || ''}`),
            summary,
        }, null, 2)}

Provide a JSON response with:
1. "atsScore" (0-100 integer): Estimate ATS compatibility and role-fit based on structure, quantified impact, and keyword relevance.
2. "keywords": { "found": ["list of 4-8 detected relevant keywords"], "missing": ["list of 4-8 critical missing keywords for this role"] }
3. "recommendations": List of objects { "category": "ATS"|"Content"|"Skills"|"Format", "items": ["actionable tip 1", "actionable tip 2"] }

Return ONLY valid JSON.`;

        const aiResponse = await callLLMGeneric({
            providerId: providerCfg.providerId,
            apiBase: providerCfg.apiBase,
            apiKey: providerCfg.apiKey,
            model: providerCfg.model,
            temperature: 0.3,
            maxTokens: 800,
        }, [{ role: 'user', content: prompt }]);

        // Parse AI response
        try {
            // clean up markdown json if present
            const cleanJson = aiResponse.replace(/```json/g, '').replace(/```/g, '').trim();
            const aiData = JSON.parse(cleanJson);

            atsScore = aiData.atsScore || 75;
            keywords = aiData.keywords || { found: [], missing: [] };
            recommendations = aiData.recommendations || [];

            // Adjust overall score with AI insight (weighted average)
            // Hardcoded checks account for 60%, AI score for 40% (implicitly via ATS score influence check)
            // Or just keep them separate. Let's keep distinct scores as per UI plan.

        } catch (e) {
            console.error('Failed to parse AI analysis result:', e);
            // Fallbacks
            atsScore = score + 5; // correlation
            keywords = { found: allSkills.slice(0, 5), missing: [] };
        }

    } catch (e) {
        console.error('AI Analysis failed:', e);
        // Fallback if AI fails
        atsScore = score;
    }

    // 6. Positive feedback if score is good
    if (score >= 80) {
        feedback.push({
            id: 'strong_profile',
            category: 'Overall',
            title: 'Strong resume profile',
            description: 'Your resume demonstrates good structure and clear achievements. Keep refining based on specific job requirements.',
            priority: 'low',
            section: null
        });
    }

    const finalScore = Math.max(0, Math.min(100, Math.round(score * 0.5 + atsScore * 0.5)));
    return {
        score: finalScore,
        overallScore: finalScore,
        atsScore: Math.max(0, Math.min(100, atsScore)),
        feedback,
        keywords,
        recommendations,
        summary: `Your resume scored ${finalScore}/100. ${feedback.length > 0 ? 'Focus on the areas below to improve your chances.' : 'Strong structure and keyword alignment!'}`
    };
}

// Helper: Generate AI optimization for a section
async function generateOptimization(resumeData, section, feedbackId) {
    const providerCfg = await getResumeProviderConfig();
    const target = resumeData.target || {};
    const targetRole =
        resumeData.targetJobTitle ||
        (target.titles || [])[0] ||
        resumeData.headline ||
        'the target role';

    let prompt = '';
    let currentContent = '';

    switch (feedbackId) {
        case 'missing_skills':
            const skills = resumeData.skills || {};
            currentContent = JSON.stringify(skills, null, 2);
            prompt = `You are a resume expert. The user is applying for: ${targetRole}

Current skills:
${currentContent}

Suggest 5-8 additional relevant skills they should add for this role. Return ONLY a comma-separated list of skills, nothing else.`;
            break;

        case 'weak_metrics':
            const exp = resumeData.experience || [];
            currentContent = JSON.stringify(exp, null, 2);
            prompt = `You are a resume expert. Rewrite the following work experience to include quantifiable achievements and metrics.

Current experience:
${currentContent}

For each role, add specific numbers, percentages, or measurable outcomes. Return the improved experience as JSON array with the same structure.`;
            break;

        case 'weak_verbs':
            const expVerbs = resumeData.experience || [];
            currentContent = JSON.stringify(expVerbs, null, 2);
            prompt = `You are a resume expert. Rewrite the following work experience using stronger action verbs (Led, Architected, Spearheaded, Implemented, etc.).

Current experience:
${currentContent}

Return the improved experience as JSON array with the same structure.`;
            break;

        case 'weak_summary':
            currentContent = resumeData.summary || '';
            prompt = `You are a resume expert. Write a compelling professional summary for someone applying to: ${targetRole}

Current summary: ${currentContent || 'None'}

Write a 3-4 sentence summary highlighting expertise, experience, and career goals. Return ONLY the summary text.`;
            break;

        default:
            throw new Error(`Unknown feedback ID: ${feedbackId}`);
    }

    const optimized = await callLLMGeneric({
        providerId: providerCfg.providerId,
        apiBase: providerCfg.apiBase,
        apiKey: providerCfg.apiKey,
        model: providerCfg.model,
        temperature: 0.7,
        maxTokens: 600,
    }, [{ role: 'user', content: prompt }]);

    return {
        optimized: optimized.trim(),
        explanation: `AI-generated suggestion for: ${feedbackId}`,
        section,
    };
}
