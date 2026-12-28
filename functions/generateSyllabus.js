/**
 * Cloud Function: generateSyllabus
 * 
 * Generates an AI-powered structured academic syllabus and learning journey
 * using the provider configured in the Admin Panel (syllabus_ai or tutor_ai).
 */

const { onRequest } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const admin = require('firebase-admin');
const {
    loadTutorProviderConfig,
    callLLMGeneric,
} = require('./utils/aiHandler');
const {
    resolveLlmApiKey,
    normalizeProviderId,
} = require('./utils/unifiedAiRouter');

const OPENAI_API_KEY = defineSecret('OPENAI_API_KEY');
const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');

if (!admin.apps.length) {
    admin.initializeApp();
}
const db = admin.firestore();

// Default pedagogical prompt template in case Firestore is not yet seeded
const DEFAULT_SYLLABUS_PROMPT = `You are an elite academic curriculum designer and exam preparation specialist for {{exam_type}} at the {{level}} level.
Your goal is to generate a comprehensive, progressive, and highly structured syllabus and learning roadmap for {{subject}}.

Target Exam: {{exam_type}}
Academic Level: {{level}}
Subject: {{subject}}
Target Exam Date: {{target_date}}
Weekly Study Availability: {{weekly_hours}} hours/week
{{additional_context}}

CURRICULUM SPECIFICATIONS:
1. Divide the complete course into 4 to 8 sequential modules of increasing complexity.
2. Each module must contain 3 to 6 atomic, focused topics.
3. For each topic:
   - Provide 2 to 4 concrete, actionable learning objectives aligned with official {{exam_type}} guidelines.
   - Accurately assess if the topic is "high-yield" (frequently tested in past {{exam_type}} examinations). Set "isHighYield" to true or false.
   - If high-yield, include a concise "highYieldNote" (e.g., "Appears in ~18% of past JAMB exams; master coordinate geometry formulas").
   - Provide realistic "estimatedHours" (integer) needed for an average student to master the topic.
4. Arrange topics in strict pedagogical order (prerequisite concepts first, advanced synthesis later).

OUTPUT FORMAT:
Respond EXCLUSIVELY with a valid JSON object matching the schema below. Do NOT output markdown code fences, preambles, or postscripts.
{
  "subject": "{{subject}}",
  "examType": "{{exam_type}}",
  "level": "{{level}}",
  "estimatedTotalHours": 36,
  "overview": "A comprehensive roadmap to master {{subject}} for {{exam_type}}.",
  "modules": [
    {
      "id": "mod_1",
      "title": "Module 1: Title Here",
      "order": 1,
      "estimatedHours": 8,
      "topics": [
        {
          "id": "top_1_1",
          "title": "Topic Name",
          "order": 1,
          "isHighYield": true,
          "highYieldNote": "Frequently tested in past papers",
          "estimatedHours": 2,
          "objectives": [
            "Explain core definitions and principles",
            "Solve standard past examination problems"
          ]
        }
      ]
    }
  ]
}`;

/**
 * Extracts and cleans JSON from LLM output string
 */
function cleanAndParseJson(rawText) {
    if (!rawText || typeof rawText !== 'string') {
        throw new Error('LLM returned empty or non-string response');
    }

    let cleaned = rawText.trim();

    // Strip markdown code fences if present (```json ... ``` or ``` ...)
    if (cleaned.startsWith('```')) {
        const firstLineEnd = cleaned.indexOf('\n');
        if (firstLineEnd !== -1) {
            cleaned = cleaned.substring(firstLineEnd + 1);
        } else {
            cleaned = cleaned.replace(/^```[a-zA-Z]*/, '');
        }
    }
    if (cleaned.endsWith('```')) {
        cleaned = cleaned.substring(0, cleaned.lastIndexOf('```')).trim();
    }

    // Locate the outer JSON braces
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
        cleaned = cleaned.substring(firstBrace, lastBrace + 1);
    }

    try {
        return JSON.parse(cleaned);
    } catch (parseError) {
        console.error('[GenerateSyllabus] JSON Parse Error. Raw response snippet:', rawText.slice(0, 500));
        throw new Error(`Failed to parse syllabus JSON from model: ${parseError.message}`);
    }
}

/**
 * Validates and normalizes syllabus structure
 */
function normalizeSyllabus(rawSyllabus, subject, examType, level) {
    const modules = Array.isArray(rawSyllabus.modules) ? rawSyllabus.modules : [];
    if (modules.length === 0) {
        throw new Error('Generated syllabus contains no modules');
    }

    let totalTopics = 0;
    let computedHours = 0;

    const normalizedModules = modules.map((mod, modIdx) => {
        const modOrder = mod.order || (modIdx + 1);
        const modId = mod.id || `mod_${modOrder}`;
        const rawTopics = Array.isArray(mod.topics) ? mod.topics : [];

        const normalizedTopics = rawTopics.map((top, topIdx) => {
            totalTopics++;
            const topOrder = top.order || (topIdx + 1);
            const topId = top.id || `top_${modOrder}_${topOrder}`;
            const isHighYield = Boolean(top.isHighYield);
            const objectives = Array.isArray(top.objectives)
                ? top.objectives.map(o => String(o).trim()).filter(Boolean)
                : [];

            return {
                id: topId,
                title: String(top.title || `Topic ${topOrder}`).trim(),
                order: topOrder,
                isHighYield,
                highYieldNote: isHighYield ? (top.highYieldNote || 'Frequently tested') : null,
                estimatedHours: Number(top.estimatedHours) || 2,
                objectives: objectives.length > 0 ? objectives : ['Master key exam concepts for this topic'],
                status: (modIdx === 0 && topIdx === 0) ? 'ready' : 'locked',
                mockScore: null,
                lastStudiedAt: null,
            };
        });

        const modHours = Number(mod.estimatedHours) || (normalizedTopics.length * 2);
        computedHours += modHours;

        return {
            id: modId,
            title: String(mod.title || `Module ${modOrder}`).trim(),
            order: modOrder,
            estimatedHours: modHours,
            topics: normalizedTopics,
        };
    });

    return {
        subject: String(rawSyllabus.subject || subject).trim(),
        examType: String(rawSyllabus.examType || examType).trim(),
        level: String(rawSyllabus.level || level).trim(),
        overview: String(rawSyllabus.overview || `Complete learning roadmap for ${subject} (${examType})`).trim(),
        estimatedTotalHours: Number(rawSyllabus.estimatedTotalHours) || computedHours,
        totalTopics,
        masteredTopics: 0,
        modules: normalizedModules,
    };
}

/**
 * Loads syllabus AI configuration from Firestore with fallback to tutor_ai
 */
async function loadSyllabusAIConfig() {
    try {
        // Try syllabus_ai/config first
        const configDoc = await db.doc('syllabus_ai/config').get();
        if (configDoc.exists) {
            const data = configDoc.data() || {};
            const general = data.general || data;
            const promptTemplates = data.prompt_templates || {};

            if (general.active_provider || general.provider) {
                const provider = normalizeProviderId(general.active_provider || general.provider || 'google');
                const resolvedKey = await resolveLlmApiKey(provider, general.api_key || '');
                return {
                    provider,
                    model: general.model || ((provider === 'google' || provider === 'gemini') ? 'gemini-2.5-flash' : 'gpt-4o-mini'),
                    temperature: general.temperature ?? 0.5,
                    maxTokens: general.max_tokens ?? 3500,
                    apiKey: resolvedKey,
                    promptTemplate: promptTemplates.generate_syllabus || DEFAULT_SYLLABUS_PROMPT,
                    supportedExams: general.supported_exams || [
                        'JAMB', 'WAEC', 'NECO', 'POST-UTME', 'GCE', 'IGCSE', 'SAT', 'University / Custom'
                    ],
                    passMarkPercentage: general.pass_mark_percentage ?? 70,
                    defaultMockQuestionsCount: general.default_mock_questions_count ?? 10,
                };
            }
        }
    } catch (e) {
        console.warn('[GenerateSyllabus] Could not load syllabus_ai/config, falling back to tutor config:', e.message);
    }

    // Fallback: inherit active tutor_ai configuration
    try {
        const tutorConfig = await loadTutorProviderConfig();
        return {
            provider: tutorConfig.provider,
            model: tutorConfig.model || 'gemini-2.5-flash',
            temperature: 0.5,
            maxTokens: 3500,
            apiKey: tutorConfig.apiKey,
            apiBase: tutorConfig.apiBase,
            promptTemplate: DEFAULT_SYLLABUS_PROMPT,
            supportedExams: [
                'JAMB', 'WAEC', 'NECO', 'POST-UTME', 'GCE', 'IGCSE', 'SAT', 'University / Custom'
            ],
            passMarkPercentage: 70,
            defaultMockQuestionsCount: 10,
        };
    } catch (e) {
        console.error('[GenerateSyllabus] Error loading tutor fallback config:', e.message);
        // Default minimal fallback
        return {
            provider: 'google',
            model: 'gemini-2.5-flash',
            temperature: 0.5,
            maxTokens: 3500,
            promptTemplate: DEFAULT_SYLLABUS_PROMPT,
            supportedExams: [
                'JAMB', 'WAEC', 'NECO', 'POST-UTME', 'GCE', 'IGCSE', 'SAT', 'University / Custom'
            ],
            passMarkPercentage: 70,
            defaultMockQuestionsCount: 10,
        };
    }
}

/**
 * Main HTTP Cloud Function: generateSyllabus
 */
exports.generateSyllabus = onRequest({
    region: 'us-central1',
    timeoutSeconds: 120,
    memory: '512MiB',
    secrets: [OPENAI_API_KEY, GEMINI_API_KEY],
}, async (req, res) => {
    // Enable CORS for cross-origin client apps
    res.set('Access-Control-Allow-Origin', '*');
    if (req.method === 'OPTIONS') {
        res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
        res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
        return res.status(204).send('');
    }

    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method Not Allowed' });
    }

    const { verifyBearerToken } = require('./utils/httpAuthGuard');
    const decoded = await verifyBearerToken(req, res);
    if (!decoded) return;

    try {
        const {
            examType = 'JAMB',
            level = 'Senior Secondary',
            subject,
            targetExamDate,
            weeklyHours = 6,
            additionalNotes = '',
            documentText = '',
        } = req.body || {};

        if (!subject || typeof subject !== 'string' || !subject.trim()) {
            return res.status(400).json({ error: 'Subject is required' });
        }

        console.log(`[GenerateSyllabus] Generating syllabus for subject="${subject}", exam="${examType}", level="${level}"`);

        // 1. Load Admin configuration
        const aiConfig = await loadSyllabusAIConfig();

        // 2. Build additional context (including OCR text if user uploaded syllabus/scheme)
        let additionalContext = '';
        if (additionalNotes && additionalNotes.trim()) {
            additionalContext += `\nStudent Notes & Target Focus: ${additionalNotes.trim()}\n`;
        }
        if (documentText && documentText.trim()) {
            additionalContext += `\nUploaded Syllabus / Scheme of Work Reference:\n"""\n${documentText.trim().slice(0, 4000)}\n"""\nPlease align modules and topics closely with this provided curriculum.\n`;
        }

        // 3. Fill the prompt template
        let prompt = aiConfig.promptTemplate || DEFAULT_SYLLABUS_PROMPT;
        prompt = prompt
            .replaceAll('{{exam_type}}', examType)
            .replaceAll('{{level}}', level)
            .replaceAll('{{subject}}', subject)
            .replaceAll('{{target_date}}', targetExamDate || 'Not specified')
            .replaceAll('{{weekly_hours}}', String(weeklyHours))
            .replaceAll('{{additional_context}}', additionalContext);

        const messages = [
            {
                role: 'system',
                content: 'You are an expert exam curriculum designer. You always return output strictly as valid JSON without markdown wrapping.'
            },
            {
                role: 'user',
                content: prompt
            }
        ];

        // 4. Call the LLM provider
        console.log(`[GenerateSyllabus] Invoking LLM provider="${aiConfig.provider}", model="${aiConfig.model}"`);
        const providerCfg = {
            providerId: aiConfig.provider,
            apiKey: aiConfig.apiKey,
            apiBase: aiConfig.apiBase,
            model: aiConfig.model,
            temperature: aiConfig.temperature,
            maxTokens: aiConfig.maxTokens,
        };

        const rawResponse = await callLLMGeneric(providerCfg, messages);
        console.log(`[GenerateSyllabus] LLM response received, length=${rawResponse ? rawResponse.length : 0}`);

        // 5. Clean, parse, and normalize syllabus JSON
        const parsedJson = cleanAndParseJson(rawResponse);
        const normalizedSyllabus = normalizeSyllabus(parsedJson, subject, examType, level);

        return res.status(200).json({
            success: true,
            syllabus: normalizedSyllabus,
            provider: aiConfig.provider,
            model: aiConfig.model,
        });

    } catch (err) {
        console.error('[GenerateSyllabus] Error:', err);
        return res.status(500).json({
            success: false,
            error: err.message || 'Internal error generating syllabus',
        });
    }
});
