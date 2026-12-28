const functions = require('firebase-functions');
const admin = require('firebase-admin');
const { getResumeProviderConfig, callLLMGeneric } = require('./utils/aiHandler');
const { verifyBearerToken, isAdminUser } = require('./utils/httpAuthGuard');

// Strategic Audit Logic
function analyzeResumeForStrategy(resumeData) {
    let score = 100;
    const findings = [];

    // 1. Leadership Check
    const leadershipKeywords = ['led', 'managed', 'mentored', 'architected', 'spearheaded', 'directed'];
    const experience = resumeData.experience || [];
    const expText = experience.map(e => (e.responsibilities || '') + (e.achievements || '')).join(' ').toLowerCase();

    const leadershipCount = leadershipKeywords.filter(w => expText.includes(w)).length;
    if (leadershipCount < 2) {
        score -= 15;
        findings.push({
            type: 'gap',
            icon: '⚠️',
            title: 'Leadership Gap',
            description: 'Your experience lack strong leadership verbs (e.g., Led, Architected).',
            action: { id: 'fix_leadership', label: 'Fix Leadership Verbs' }
        });
    }

    // 2. Metrics Check
    const metricsRegex = /\d+%|\$\d+|\d+x/g;
    const metricsCount = (expText.match(metricsRegex) || []).length;
    if (metricsCount < 3) {
        score -= 15;
        findings.push({
            type: 'gap',
            icon: '📉',
            title: 'Weak Impact Metrics',
            description: 'Recruiters look for numbers. add more % improved, $ saved, or time reduced.',
            action: { id: 'fix_metrics', label: 'Quantify Impact' }
        });
    }

    // 3. Keyword/Target Check (Simple heuristic)
    const targetRoles = resumeData.target?.titles || resumeData.targetRoles || [];
    if (targetRoles.length === 0) {
        score -= 10;
        findings.push({
            type: 'warning',
            icon: '🎯',
            title: 'No Target Role',
            description: 'Define a target role to help AI tailor your resume content.',
            action: { id: 'fix_target', label: 'Set Target Role' }
        });
    }

    // 4. Summary Check
    if (!resumeData.summary || resumeData.summary.length < 100) {
        score -= 10;
        findings.push({
            type: 'gap',
            icon: '📝',
            title: 'Short Summary',
            description: 'Your summary is too brief. Aim for 3-4 impactful sentences.',
            action: { id: 'fix_summary', label: 'Expand Summary' }
        });
    }

    // 5. Positive Reinforcement
    if (score > 80) {
        findings.push({
            type: 'strength',
            icon: '✅',
            title: 'Strong Profile',
            description: 'Your resume is well-structured and uses good action verbs.',
        });
    }

    return {
        score: Math.max(0, score),
        findings,
        summary: `I've audited your resume against industry standards. You scored ${Math.max(0, score)}/100.`
    };
}

// Get section content
function getSectionContent(resumeData, sectionId) {
    switch (sectionId) {
        case 'summary':
            return resumeData.summary || '';
        case 'experience':
            const exp = resumeData.experience || [];
            return exp.map((e, i) => {
                let content = `${i + 1}. ${e.title} at ${e.company} (${e.start} - ${e.end})\n\n`;
                if (e.responsibilities) content += `Responsibilities:\n${e.responsibilities}\n\n`;
                if (e.achievements) content += `Key Achievements:\n${e.achievements}\n\n`;
                if (e.metrics) content += `Metrics:\n${e.metrics}`;
                return content.trim();
            }).join('\n\n---\n\n');
        case 'education':
            const edu = resumeData.education || [];
            return edu.map((e, i) => `${i + 1}. ${e.degree} at ${e.school} (${e.start} - ${e.end})`).join('\n\n');
        case 'skills':
            const skills = resumeData.skills || {};
            const parts = [];
            if (skills.technical?.length) parts.push(`Technical: ${skills.technical.join(', ')}`);
            if (skills.soft?.length) parts.push(`Soft: ${skills.soft.join(', ')}`);
            if (skills.languages?.length) parts.push(`Languages: ${skills.languages.join(', ')}`);
            return parts.join('\n\n');
        case 'target':
            const roles = resumeData.target?.titles || resumeData.targetRoles || [];
            return `Target Roles: ${roles.join(', ')}`;
        default:
            return '';
    }
}

// Get section title
function getSectionTitle(sectionId) {
    const titles = {
        summary: 'Professional Summary',
        experience: 'Work Experience',
        education: 'Education',
        skills: 'Skills',
        target: 'Target Role'
    };
    return titles[sectionId] || 'Content';
}

exports.resumeChat = functions.https.onRequest(async (req, res) => {
    try {
        if (req.method !== 'POST') {
            return res.status(405).json({ error: 'Method not allowed' });
        }

        const decoded = await verifyBearerToken(req, res);
        if (!decoded) return;

        const { resumeId, message } = req.body || {};

        if (!resumeId || typeof resumeId !== 'string' || !message) {
            return res.status(400).json({ error: 'resumeId and message are required' });
        }

        const db = admin.firestore();
        const resumeRef = db.collection('resumes').doc(resumeId);
        const resumeDoc = await resumeRef.get();

        if (!resumeDoc.exists) {
            return res.status(404).json({ error: 'Resume not found' });
        }

        const resumeData = resumeDoc.data() || {};
        const ownerUid = resumeData.userId || resumeData.uid || null;
        if (ownerUid !== decoded.uid && !(await isAdminUser(decoded, db))) {
            return res.status(403).json({ error: 'Forbidden' });
        }

        // Handle special init message
        if (message === '__init__') {
            // Strategic Audit - send gap analysis report
            const auditReport = analyzeResumeForStrategy(resumeData);

            const initMessage = {
                role: 'assistant',
                type: 'audit_report',
                content: auditReport.summary,
                metadata: {
                    score: auditReport.score,
                    findings: auditReport.findings
                },
                createdAt: admin.firestore.FieldValue.serverTimestamp()
            };

            await resumeRef.collection('audit_chat').add(initMessage);
            return res.status(200).json({ success: true });
        }

        // Only save user message if it's not an action command
        const isActionCommand = message.startsWith('view_section:') ||
            message.startsWith('finetune:') ||
            message.startsWith('manual_edit:') ||
            message.startsWith('fix_');

        if (!isActionCommand) {
            await resumeRef.collection('audit_chat').add({
                role: 'user',
                type: 'text',
                content: message,
                createdAt: admin.firestore.FieldValue.serverTimestamp()
            });
        }

        // Parse message for actions
        let responseMessage;

        if (message.startsWith('view_section:')) {
            // Handle section view request
            const sectionId = message.split(':')[1];
            const content = getSectionContent(resumeData, sectionId);
            const sectionTitle = getSectionTitle(sectionId);

            const buttons = sectionId === 'target'
                ? [{ id: 'edit', label: '✏️ Edit Myself', action: 'edit_manual' }]
                : [
                    { id: 'edit', label: '✏️ Edit Myself', action: 'edit_manual' },
                    { id: 'finetune', label: '✨ AI Fine-tune', action: 'finetune' }
                ];

            responseMessage = {
                role: 'assistant',
                type: 'section_content',
                content,
                metadata: {
                    section: sectionId,
                    section_title: sectionTitle,
                    buttons
                },
                createdAt: admin.firestore.FieldValue.serverTimestamp()
            };

        } else if (message.startsWith('finetune:')) {
            // Handle AI fine-tune request
            const sectionId = message.split(':')[1];
            const content = getSectionContent(resumeData, sectionId);
            const sectionTitle = getSectionTitle(sectionId);

            // Get AI provider
            const providerCfg = await getResumeProviderConfig();

            // Call LLM to improve content
            const prompt = `You are an expert resume writer. Improve the following ${sectionTitle} section to be more impactful, quantifiable, and ATS-friendly. Keep it concise and professional.\n\nCurrent content:\n${content}\n\nProvide only the improved version without explanations.`;

            const improved = await callLLMGeneric({
                providerId: providerCfg.providerId || providerCfg.provider,
                apiBase: providerCfg.apiBase,
                apiKey: providerCfg.apiKey,
                model: providerCfg.model,
                temperature: 0.7,
                maxTokens: 512,
            }, [{ role: 'user', content: prompt }]);

            responseMessage = {
                role: 'assistant',
                type: 'text',
                content: `Here's an improved version of your ${sectionTitle}:\n\n${improved}\n\nWould you like to use this version?`,
                metadata: {
                    section: sectionId,
                    improved_content: improved
                },
                createdAt: admin.firestore.FieldValue.serverTimestamp()
            };

        } else if (message.startsWith('fix_')) {
            // Handle specific fix actions from audit report
            console.log('🔵 [BACKEND] Received fix action:', message);
            const actionId = message;
            const providerCfg = await getResumeProviderConfig();
            let prompt = '';

            if (actionId === 'fix_leadership') {
                const experience = getSectionContent(resumeData, 'experience');
                console.log('🔵 [BACKEND] Processing fix_leadership, experience length:', experience.length);
                prompt = `Rewrite the following work experience to emphasize LEADERSHIP and OWNERSHIP. 
            Use strong verbs like "Spearheaded", "Orchestrated", "Directed", "Mentored". 
            Do not invent facts, but rephrase existing points to sound more senior.
            
            Experience:\n${experience}`;
            } else if (actionId === 'fix_metrics') {
                const experience = getSectionContent(resumeData, 'experience');
                console.log('🔵 [BACKEND] Processing fix_metrics, experience length:', experience.length);
                prompt = `Rewrite the following experience to emphasize IMPACT and METRICS. 
            Where exact numbers are missing, suggest where they could be added (e.g., "improved performance by [X]%").
            Highlight any existing numbers.
            
            Experience:\n${experience}`;
            } else if (actionId === 'fix_summary') {
                const summary = getSectionContent(resumeData, 'summary') || 'No summary provided.';
                console.log('🔵 [BACKEND] Processing fix_summary, summary length:', summary.length);
                prompt = `Rewrite the following professional summary to be more IMPACTFUL and STRATEGIC. 
            It should be 3-4 sentences long, highlighting specific expertise and career goals.
            
            Current Summary:\n${summary}`;
            } else if (actionId === 'fix_target') {
                console.log('🔵 [BACKEND] Processing fix_target');
                prompt = `The user needs to set a target role. Explain why this is important for ATS optimization and ask them what job title they are aiming for.`;
            }

            console.log('🔵 [BACKEND] Calling LLM with prompt length:', prompt.length);
            const response = await callLLMGeneric({
                providerId: providerCfg.providerId || providerCfg.provider,
                apiBase: providerCfg.apiBase,
                apiKey: providerCfg.apiKey,
                model: providerCfg.model,
                temperature: 0.7,
                maxTokens: 600,
            }, [{ role: 'user', content: prompt }]);
            console.log('✅ [BACKEND] LLM response received, length:', response.length);

            // Determine which section to update based on fix type
            let targetSection = '';
            if (actionId === 'fix_leadership' || actionId === 'fix_metrics') {
                targetSection = 'experience';
            } else if (actionId === 'fix_summary') {
                targetSection = 'summary';
            }

            responseMessage = {
                role: 'assistant',
                type: 'suggestion',
                content: `Here's an improved version:\n\n${response}`,
                metadata: {
                    improved_content: response,
                    section: targetSection,
                    fix_type: actionId,
                },
                createdAt: admin.firestore.FieldValue.serverTimestamp()
            };
            console.log('🔵 [BACKEND] Response message prepared, type:', responseMessage.type);

        } else if (message.startsWith('manual_edit:')) {
            // Handle manual edit
            const parts = message.split(':');
            const sectionId = parts[1];
            const newContent = parts.slice(2).join(':').trim();

            // Update resume data
            const updateData = {};
            updateData[sectionId] = newContent;
            await resumeRef.update(updateData);

            responseMessage = {
                role: 'assistant',
                type: 'text',
                content: `✅ Your ${getSectionTitle(sectionId)} has been updated successfully!`,
                createdAt: admin.firestore.FieldValue.serverTimestamp()
            };

        } else {
            // Regular chat - basic LLM response
            const providerCfg = await getResumeProviderConfig();

            const prompt = `You are a helpful resume assistant. The user asked: "${message}"\n\nProvide helpful, concise advice about their resume.`;

            const response = await callLLMGeneric({
                providerId: providerCfg.providerId || providerCfg.provider,
                apiBase: providerCfg.apiBase,
                apiKey: providerCfg.apiKey,
                model: providerCfg.model,
                temperature: 0.7,
                maxTokens: 300,
            }, [{ role: 'user', content: prompt }]);

            responseMessage = {
                role: 'assistant',
                type: 'text',
                content: response,
                createdAt: admin.firestore.FieldValue.serverTimestamp()
            };
        }

        // Save assistant response
        console.log('🔵 [BACKEND] Saving response to audit_chat, type:', responseMessage?.type);
        await resumeRef.collection('audit_chat').add(responseMessage);
        console.log('✅ [BACKEND] Response saved successfully');

        return res.status(200).json({ success: true });

    } catch (error) {
        console.error('[resumeChat] Error:', error);
        return res.status(500).json({
            error: 'Failed to process chat message',
            details: error.message,
        });
    }
});
