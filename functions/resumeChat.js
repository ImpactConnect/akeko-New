const functions = require('firebase-functions');
const admin = require('firebase-admin');
const { getResumeProviderConfig, getResumePrompt, fillTemplate, callLLMGeneric } = require('./utils/aiHandler');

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

        // 2. Save user message to Firestore
        const userMessageRef = resumeRef.collection('chat').doc();
        await userMessageRef.set({
            role: 'user',
            content: message,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        // 3. Load recent chat history (last 10 messages for context)
        const chatHistory = await resumeRef
            .collection('chat')
            .orderBy('createdAt', 'desc')
            .limit(10)
            .get();

        const recentMessages = chatHistory.docs
            .reverse()
            .map(doc => {
                const data = doc.data();
                return { role: data.role, content: data.content };
            });

        // 4. Load AI provider config
        const providerCfg = await getResumeProviderConfig();

        // 5. Load chat prompt template
        let promptTemplate;
        try {
            const promptDoc = await getResumePrompt('resume_chat_v1');
            promptTemplate = promptDoc.content;
        } catch (e) {
            // Fallback to inline prompt if template doesn't exist
            console.log('Using fallback prompt template');
            promptTemplate = `You are an expert resume coach helping a user build their professional resume.

RESUME CONTEXT:
- Target Roles: {{targetRoles}}
- Summary: {{summary}}
- Experience Count: {{experienceCount}}
- Skills: {{skills}}
- Target Level: {{targetLevel}}

CONVERSATION HISTORY:
{{chatHistory}}

USER QUESTION:
{{userMessage}}

Provide helpful, specific advice to improve their resume. Focus on:
- ATS optimization
- Quantifiable achievements
- Industry-specific keywords
- Professional tone
- Action verbs

Keep responses concise and actionable.`;
        }

        // 6. Build context variables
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

        // Format chat history
        const chatHistoryText = recentMessages
            .map(m => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
            .join('\n\n');

        const variables = {
            targetRoles: Array.isArray(targetRoles) ? targetRoles.join(', ') : targetRoles,
            summary: resumeData.summary || 'Not provided',
            experienceCount: experienceList.length,
            skills: skillsText || 'Not provided',
            targetLevel: resumeData.target?.seniority || resumeData.seniority || 'Not specified',
            chatHistory: chatHistoryText || 'No previous messages',
            userMessage: message,
        };

        // 7. Fill template
        const prompt = fillTemplate(promptTemplate, variables);

        // 8. Build messages for LLM
        const messages = [
            { role: 'system', content: 'You are Akeko+, a professional resume coach assistant.' },
            { role: 'user', content: prompt },
        ];

        // 9. Call AI
        const aiResponse = await callLLMGeneric({
            providerId: providerCfg.providerId || providerCfg.provider,
            apiBase: providerCfg.apiBase,
            apiKey: providerCfg.apiKey,
            model: providerCfg.model,
            temperature: 0.7,
            maxTokens: 1024,
        }, messages);

        // 10. Save assistant response
        const assistantMessageRef = resumeRef.collection('chat').doc();
        await assistantMessageRef.set({
            role: 'assistant',
            content: aiResponse,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            metadata: {
                model: providerCfg.model,
                provider: providerCfg.providerId || providerCfg.provider,
            }
        });

        // 11. Return success
        return res.status(200).json({
            success: true,
            response: aiResponse,
            messageId: assistantMessageRef.id,
        });

    } catch (error) {
        console.error('[resumeChat] Error:', error);
        return res.status(500).json({
            error: 'Failed to process chat message',
            details: error.message,
        });
    }
});
