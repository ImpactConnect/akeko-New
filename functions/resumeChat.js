const functions = require('firebase-functions');
const admin = require('firebase-admin');
const { getResumeProviderConfig, getResumePrompt, fillTemplate, callLLMGeneric } = require('./utils/aiHandler');

/**
 * Phase 2 Enhancement: Detect user intent from message
 * Returns: { type: 'question' | 'improvement' | 'analysis' | 'action', confidence: number }
 */
function detectIntent(message) {
    const msg = message.toLowerCase().trim();

    // Action requests: direct modification commands
    const actionPatterns = [
        /^(update|change|modify|edit|rewrite|fix)\s+(my|the)/,
        /^(add|include|insert)\s+/,
        /^(remove|delete)\s+/,
        /make (it|this|my)/,
    ];

    // Improvement requests: asking for better content
    const improvementPatterns = [
        /improve|enhance|better|stronger|optimize/,
        /how (can|should|do) i (make|write|improve)/,
        /suggest|recommend|advice/,
        /rewrite|rephrase/,
        /(give|show) me (examples|suggestions)/,
    ];

    // Analysis requests: asking for evaluation
    const analysisPatterns = [
        /analyze|review|evaluate|assess|check/,
        /what (do you think|are|is wrong)/,
        /is (this|my) .+ (good|strong|weak|okay)/,
        /how (does|is) (this|my)/,
        /rate|score/,
    ];

    // Check patterns in order of specificity
    for (const pattern of actionPatterns) {
        if (pattern.test(msg)) {
            return { type: 'action', confidence: 0.9 };
        }
    }

    for (const pattern of improvementPatterns) {
        if (pattern.test(msg)) {
            return { type: 'improvement', confidence: 0.8 };
        }
    }

    for (const pattern of analysisPatterns) {
        if (pattern.test(msg)) {
            return { type: 'analysis', confidence: 0.7 };
        }
    }

    // Default to question
    return { type: 'question', confidence: 0.5 };
}

/**
 * Phase 2 Enhancement: Summarize long conversation history
 */
async function summarizeHistory(messages, providerCfg) {
    if (messages.length <= 6) {
        // No need to summarize short conversations
        return messages.map(m => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`).join('\n\n');
    }

    // Keep last 3 messages in full, summarize the rest
    const recentMessages = messages.slice(-3);
    const olderMessages = messages.slice(0, -3);

    const olderText = olderMessages
        .map(m => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
        .join('\n\n');

    try {
        // Use AI to create a concise summary of older messages
        const summaryPrompt = `Summarize this conversation history in 2-3 sentences, focusing on key topics discussed:\n\n${olderText}`;

        const summary = await callLLMGeneric({
            providerId: providerCfg.providerId || providerCfg.provider,
            apiBase: providerCfg.apiBase,
            apiKey: providerCfg.apiKey,
            model: providerCfg.model,
            temperature: 0.3,
            maxTokens: 150,
        }, [{ role: 'user', content: summaryPrompt }]);

        // Combine summary with recent messages
        const recentText = recentMessages
            .map(m => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
            .join('\n\n');

        return `EARLIER CONVERSATION (summarized):\n${summary}\n\nRECENT MESSAGES:\n${recentText}`;

    } catch (error) {
        console.error('Failed to summarize history:', error);
        // Fallback to showing all messages if summarization fails
        return messages.map(m => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`).join('\n\n');
    }
}

/**
 * Phase 2 Enhancement: Analyze resume for common issues
 */
function analyzeResume(resumeData) {
    const issues = [];
    const suggestions = [];

    // Check summary
    if (!resumeData.summary || resumeData.summary.length < 50) {
        issues.push('Summary is missing or too short');
        suggestions.push('Add a compelling professional summary (100-150 words)');
    }

    // Check experience
    const experience = resumeData.experience || [];
    if (experience.length === 0) {
        issues.push('No work experience listed');
    } else {
        experience.forEach((exp, index) => {
            if (!exp.achievements && !exp.metrics) {
                suggestions.push(`Add achievements or metrics to experience #${index + 1} (${exp.title})`);
            }
            if (exp.responsibilities && exp.responsibilities.length < 50) {
                suggestions.push(`Expand responsibilities for ${exp.title}`);
            }
        });
    }

    // Check skills
    const skills = resumeData.skills || {};
    const totalSkills = (skills.technical?.length || 0) + (skills.soft?.length || 0);
    if (totalSkills < 5) {
        issues.push('Too few skills listed');
        suggestions.push('Add more relevant skills (aim for 8-12 total)');
    }

    // Check target roles
    const targetRoles = resumeData.target?.titles || resumeData.targetRoles || [];
    if (targetRoles.length === 0) {
        issues.push('No target roles specified');
        suggestions.push('Specify your target job titles for better AI guidance');
    }

    return {
        score: Math.max(0, 100 - (issues.length * 15) - (suggestions.length * 5)),
        issues,
        suggestions,
        strengths: []  // Could be expanded in future
    };
}

exports.resumeChat = functions.https.onRequest(async (req, res) => {
    try {
        if (req.method !== 'POST') {
            return res.status(405).json({ error: 'Method not allowed' });
        }

        const { resumeId, message } = req.body || {};

        if (!resumeId || !message) {
            return res.status(400).json({ error: 'resumeId and message are required' });
        }

        const db = admin.firestore();

        // 1. Load resume data
        const resumeRef = db.collection('resumes').doc(resumeId);
        const resumeDoc = await resumeRef.get();

        if (!resumeDoc.exists) {
            return res.status(404).json({ error: 'Resume not found' });
        }

        const resumeData = resumeDoc.data() || {};

        // 2. Phase 2: Detect user intent
        const intent = detectIntent(message);
        console.log(`[resumeChat] Detected intent: ${intent.type} (confidence: ${intent.confidence})`);

        // 3. Save user message to Firestore with intent metadata
        const userMessageRef = resumeRef.collection('chat').doc();
        await userMessageRef.set({
            role: 'user',
            content: message,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            metadata: {
                intent: intent.type,
                intentConfidence: intent.confidence,
            }
        });

        // 4. Load recent chat history (increased to 15 for better context)
        const chatHistory = await resumeRef
            .collection('chat')
            .orderBy('createdAt', 'desc')
            .limit(15)
            .get();

        const recentMessages = chatHistory.docs
            .reverse()
            .map(doc => {
                const data = doc.data();
                return { role: data.role, content: data.content };
            });

        // 5. Load AI provider config
        const providerCfg = await getResumeProviderConfig();

        // 6. Phase 2: Conversation summarization for long histories
        const chatHistoryText = await summarizeHistory(recentMessages, providerCfg);

        // 7. Phase 2: Analyze resume if intent is analysis
        let analysisContext = '';
        if (intent.type === 'analysis') {
            const analysis = analyzeResume(resumeData);
            analysisContext = `\n\nRESUME ANALYSIS:
- Overall Score: ${analysis.score}/100
- Issues: ${analysis.issues.length > 0 ? analysis.issues.join('; ') : 'None'}
- Suggestions: ${analysis.suggestions.length > 0 ? analysis.suggestions.join('; ') : 'None'}`;
        }

        // 8. Load chat prompt template (with intent-specific guidance)
        let promptTemplate;
        try {
            const promptDoc = await getResumePrompt('resume_chat_v1');
            promptTemplate = promptDoc.content;
        } catch (e) {
            console.log('Using fallback prompt template');
            promptTemplate = `You are Akeko+, an expert resume coach with deep knowledge of ATS optimization, industry best practices, and professional writing.

RESUME CONTEXT:
- Target Roles: {{targetRoles}}
- Career Level: {{targetLevel}}
- Professional Summary: {{summary}}
- Work Experience: {{experienceCount}} positions
- Skills: {{skills}}

CONVERSATION HISTORY:
{{chatHistory}}

USER'S QUESTION (Intent: {{intent}}):
{{userMessage}}{{analysisContext}}

INSTRUCTIONS:
Provide helpful, specific, and actionable advice to improve their resume. 

{{intentGuidance}}

Keep responses concise and actionable.`;
        }

        // 9. Build context variables with intent-specific guidance
        const targetRoles = resumeData.target?.titles || resumeData.targetRoles || [];
        const experienceList = resumeData.experience || [];
        const skillsData = resumeData.skills || {};

        // Format skills for display
        let skillsText = '';
        if (skillsData.technical) {
            skillsText += `Technical: ${skillsData.technical.join(', ')}\n`;
        }
        if (skillsData.soft) {
            skillsText += `Soft: ${skillsData.soft.join(', ')}\n`;
        }
        if (skillsData.languages) {
            skillsText += `Languages: ${skillsData.languages.join(', ')}`;
        }

        // Intent-specific guidance for AI
        let intentGuidance = '';
        switch (intent.type) {
            case 'action':
                intentGuidance = 'The user wants to make a specific change. Provide the exact updated text they should use.';
                break;
            case 'improvement':
                intentGuidance = 'The user wants suggestions for improvement. Provide specific examples of better phrasing with before/after comparisons.';
                break;
            case 'analysis':
                intentGuidance = 'The user wants an evaluation. Provide honest feedback on strengths and areas for improvement.';
                break;
            case 'question':
                intentGuidance = 'The user has a general question. Provide clear, educational guidance.';
                break;
        }

        const variables = {
            targetRoles: Array.isArray(targetRoles) ? targetRoles.join(', ') : targetRoles,
            summary: resumeData.summary || 'Not provided',
            experienceCount: experienceList.length,
            skills: skillsText || 'Not provided',
            targetLevel: resumeData.target?.seniority || resumeData.seniority || 'Not specified',
            chatHistory: chatHistoryText,
            userMessage: message,
            intent: intent.type,
            intentGuidance,
            analysisContext,
        };

        // 10. Fill template
        const prompt = fillTemplate(promptTemplate, variables);

        // 11. Build messages for LLM
        const messages = [
            { role: 'system', content: 'You are Akeko+, a professional resume coach assistant.' },
            { role: 'user', content: prompt },
        ];

        // 12. Call AI with intent-adjusted temperature
        const temperature = intent.type === 'action' ? 0.3 : 0.7;  // Lower temp for precise actions
        const aiResponse = await callLLMGeneric({
            providerId: providerCfg.providerId || providerCfg.provider,
            apiBase: providerCfg.apiBase,
            apiKey: providerCfg.apiKey,
            model: providerCfg.model,
            temperature,
            maxTokens: 1024,
        }, messages);

        // 13. Save assistant response with enhanced metadata
        const assistantMessageRef = resumeRef.collection('chat').doc();
        await assistantMessageRef.set({
            role: 'assistant',
            content: aiResponse,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            metadata: {
                model: providerCfg.model,
                provider: providerCfg.providerId || providerCfg.provider,
                userIntent: intent.type,
                temperature,
            }
        });

        // 14. Return success with intent metadata
        return res.status(200).json({
            success: true,
            response: aiResponse,
            messageId: assistantMessageRef.id,
            metadata: {
                intent: intent.type,
                confidence: intent.confidence,
            }
        });

    } catch (error) {
        console.error('[resumeChat] Error:', error);
        return res.status(500).json({
            error: 'Failed to process chat message',
            details: error.message,
        });
    }
});
