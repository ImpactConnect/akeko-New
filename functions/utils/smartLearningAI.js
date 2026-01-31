/**
 * Smart Learning AI Helper Utilities
 * Uses the same AI provider configuration as Tutor features (admin-configurable).
 */

const admin = require('firebase-admin');
const {
    loadTutorActiveProvider,
    loadTutorProviderConfig,
    callLLMGeneric,
    fillTemplateLoose,
} = require('./aiHandler');

/**
 * Load AI provider configuration for Smart Learning
 * Uses the same settings as Tutor AI (tutor_ai/model_config)
 */
async function loadProviderConfig() {
    try {
        const activeProvider = await loadTutorActiveProvider();
        const providerId = activeProvider.provider || 'openai';
        console.log(`[SmartLearningAI] Using tutor AI provider: ${providerId}`);

        const config = await loadTutorProviderConfig(providerId);
        console.log(`[SmartLearningAI] Provider config loaded, API key present: ${!!config.apiKey}`);

        return {
            provider: config.provider || providerId,
            providerId: config.provider || providerId,
            apiKey: config.apiKey,
            apiBase: config.apiBase,
            model: config.model,
            temperature: config.temperature ?? 0.7,
            maxTokens: config.maxTokens ?? 1024,
        };
    } catch (error) {
        console.error('[SmartLearningAI] Error loading provider config:', error.message);
        throw error;
    }
}

/**
 * Load prompt template from smart_learning or fall back to tutor_ai
 */
async function getPromptTemplate(promptId) {
    // Try smart_learning prompts first
    try {
        const doc = await admin.firestore().doc(`smart_learning/ai_prompts/items/${promptId}`).get();
        if (doc.exists) {
            const d = doc.data() || {};
            console.log(`[SmartLearningAI] Prompt loaded from smart_learning: ${promptId}`);
            return d.template || d.content || '';
        }
    } catch (e) {
        console.log(`[SmartLearningAI] smart_learning prompt ${promptId} not found`);
    }

    // Fallback to tutor_ai prompts
    try {
        const doc = await admin.firestore().doc(`tutor_ai/ai_prompts/items/${promptId}`).get();
        if (doc.exists) {
            const d = doc.data() || {};
            console.log(`[SmartLearningAI] Prompt loaded from tutor_ai: ${promptId}`);
            return d.template || d.content || '';
        }
    } catch (e) {
        console.log(`[SmartLearningAI] tutor_ai prompt ${promptId} not found`);
    }

    return null;
}

/**
 * Fill template placeholders with values
 */
function fillTemplate(template, variables) {
    return fillTemplateLoose(template, variables);
}

/**
 * Call LLM using the configured provider (supports all providers: OpenAI, Gemini, DeepSeek, OpenRouter)
 */
async function callLLM(config, prompt) {
    console.log(`[SmartLearningAI] Calling LLM with provider: ${config.providerId || config.provider}`);

    const messages = [{ role: 'user', content: prompt }];

    const providerCfg = {
        providerId: config.providerId || config.provider,
        apiKey: config.apiKey,
        apiBase: config.apiBase,
        model: config.model,
        temperature: config.temperature,
        maxTokens: config.maxTokens,
    };

    const response = await callLLMGeneric(providerCfg, messages);
    console.log(`[SmartLearningAI] LLM response received, length: ${response?.length || 0}`);
    return response;
}

/**
 * Parse JSON from LLM response (handles markdown code blocks)
 */
function parseJsonResponse(text) {
    // Remove markdown code blocks if present
    let cleaned = text.trim();
    if (cleaned.startsWith('```json')) {
        cleaned = cleaned.replace(/^```json\s*/, '').replace(/\s*```$/, '');
    } else if (cleaned.startsWith('```')) {
        cleaned = cleaned.replace(/^```\s*/, '').replace(/\s*```$/, '');
    }

    try {
        return JSON.parse(cleaned);
    } catch (e) {
        console.error('[SmartLearningAI] Failed to parse JSON:', e.message);
        console.error('[SmartLearningAI] Raw text:', text.substring(0, 200));
        // Return a basic structure
        return {
            summary: text.substring(0, 200),
            strengths: [],
            focusAreas: [],
            tip: 'Keep up the good work!',
            motivationScore: 5,
        };
    }
}

// Default prompt for weekly insights (used if Firestore prompt not found)
const DEFAULT_WEEKLY_INSIGHTS_PROMPT = `You are a supportive study coach. Based on the student's weekly performance data, provide encouraging and personalized feedback.

Student Data:
- Exam: {{examType}}
- Days until exam: {{daysUntilExam}}
- Tasks completed: {{tasksCompleted}}/{{totalTasks}}
- Days studied: {{daysStudied}}
- Days missed: {{daysMissed}}
- Current streak: {{streak}} days
- Subject performance: {{subjectStats}}
- Weak subjects: {{weakSubjects}}

Respond ONLY with valid JSON (no markdown, no extra text):
{
  "summary": "2-sentence personalized summary highlighting progress",
  "strengths": ["1-2 areas where student is doing well"],
  "focusAreas": ["1-2 areas needing more attention"],
  "tip": "One specific, actionable tip for next week",
  "motivationScore": 7
}`;

module.exports = {
    loadProviderConfig,
    getPromptTemplate,
    fillTemplate,
    callLLM,
    parseJsonResponse,
    DEFAULT_WEEKLY_INSIGHTS_PROMPT,
};
