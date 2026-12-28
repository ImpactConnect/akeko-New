const { onRequest } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const admin = require('firebase-admin');
const pdfParse = require('pdf-parse');
const mammoth = require('mammoth');
const {
    loadTutorProviderConfig,
    callLLMGeneric,
} = require('./utils/aiHandler');
const { verifyVoiceRequestAuth } = require('./utils/voiceEngineUtils');
const { tryParseJsonFromText } = require('./utils/examHelpers');

const OPENAI_API_KEY = defineSecret('OPENAI_API_KEY');
const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');

function toProviderCfg(modelCfg) {
    const provider = (modelCfg.provider || 'openai').toLowerCase();
    return {
        providerId: provider,
        apiBase:
            modelCfg.apiBase ||
            (provider === 'openrouter'
                ? 'https://openrouter.ai/api/v1'
                : 'https://api.openai.com/v1'),
        apiKey: modelCfg.apiKey,
        model: modelCfg.model,
        temperature: modelCfg.temperature ?? 0.3,
        maxTokens: modelCfg.maxTokens ?? 8192,
    };
}

function sanitizeText(text) {
    return (text || '')
        .replace(/\r/g, ' ')
        .replace(/\t/g, ' ')
        .replace(/ +/g, ' ')
        .replace(/\n{2,}/g, '\n')
        .trim();
}

const MAX_NOTE_BYTES = 5 * 1024 * 1024;

function extractOwnedStoragePath(fileUrl, authUid) {
    if (!fileUrl || typeof fileUrl !== 'string' || !fileUrl.includes('/o/')) {
        throw new Error('Only user-uploaded Firebase Storage files are allowed.');
    }
    const rawPath = decodeURIComponent(fileUrl.split('/o/')[1].split('?')[0]);
    if (!rawPath || rawPath.includes('..') || !rawPath.startsWith(`users/${authUid}/`)) {
        const err = new Error('Permission denied: you may only summarize your own uploaded files.');
        err.status = 403;
        throw err;
    }
    return rawPath;
}

async function extractTextFromFile(fileName, base64, fileUrl, authUid) {
    let effectiveFileName = fileName || '';

    // If fileName doesn't have extension but fileUrl does, extract from URL
    if (effectiveFileName && !effectiveFileName.match(/\.(pdf|docx|txt)$/i) && fileUrl) {
        try {
            const urlPath = decodeURIComponent(fileUrl.split('?')[0]);
            const urlFileName = urlPath.substring(urlPath.lastIndexOf('/') + 1);
            if (urlFileName.match(/\.(pdf|docx|txt)$/i)) {
                const extension = urlFileName.match(/\.(pdf|docx|txt)$/i)[0];
                effectiveFileName = fileName + extension;
                console.log(`[SummarizeNote] Added extension from URL: ${effectiveFileName}`);
            }
        } catch (e) {
            console.log('[SummarizeNote] Could not extract extension from URL:', e.message);
        }
    }

    const lower = effectiveFileName.toLowerCase();
    let buf;

    if (base64) {
        buf = Buffer.from(base64, 'base64');
        if (buf.length > MAX_NOTE_BYTES) {
            throw new Error('Document exceeds the 5 MB size limit.');
        }
    } else if (fileUrl) {
        const filePath = extractOwnedStoragePath(fileUrl, authUid);
        const bucket = admin.storage().bucket();
        const file = bucket.file(filePath);
        const [meta] = await file.getMetadata();
        if (Number(meta.size || 0) > MAX_NOTE_BYTES) {
            throw new Error('Document exceeds the 5 MB size limit.');
        }
        const [fileBuffer] = await file.download();
        buf = fileBuffer;
    } else {
        throw new Error('No file data provided');
    }

    if (lower.endsWith('.pdf')) {
        const pdfData = await pdfParse(buf);
        return sanitizeText(pdfData.text);
    } else if (lower.endsWith('.docx')) {
        const result = await mammoth.extractRawText({ buffer: buf });
        return sanitizeText(result.value);
    } else if (lower.endsWith('.txt')) {
        return sanitizeText(buf.toString('utf-8'));
    } else {
        throw new Error('Unsupported file type. Use PDF, DOCX, or TXT.');
    }
}

exports.summarizeNote = onRequest({
    cors: true,
    invoker: 'public',
    timeoutSeconds: 300,
    secrets: [OPENAI_API_KEY, GEMINI_API_KEY],
}, async (req, res) => {
    try {
        const authInfo = await verifyVoiceRequestAuth(req, req.body?.uid);
        const { file_url, file_name, file_data } = req.body;

        if (!file_url && !file_data) {
            return res.status(400).json({
                success: false,
                error: 'file_url or file_data is required'
            });
        }

        console.log(`[SummarizeNote] Processing: ${file_name}`);

        // Extract text from file (owner-scoped Storage download only)
        const noteText = await extractTextFromFile(file_name, file_data, file_url, authInfo.uid);
        console.log(`[SummarizeNote] Extracted ${noteText.length} characters`);

        // Load Tutor AI config (aligned with Tutor Studio)
        const modelCfg = await loadTutorProviderConfig();
        const aiCfg = toProviderCfg(modelCfg);

        // Try to load prompt template from Firestore
        let promptTemplate;
        try {
            const db = admin.firestore();
            const promptDoc = await db.collection('ai_prompts').doc('note_summary').get();

            if (promptDoc.exists && promptDoc.data().prompt_template) {
                promptTemplate = promptDoc.data().prompt_template;
                console.log('[SummarizeNote] Using Firestore prompt template');
            } else {
                console.log('[SummarizeNote] Firestore prompt not found, using fallback');
                throw new Error('Prompt not found');
            }
        } catch (error) {
            console.log('[SummarizeNote] Error loading Firestore prompt:', error.message);
            // Use comprehensive fallback prompt
            promptTemplate = `You are an expert note summarizer. Create a comprehensive, well-structured summary in markdown format.

CRITICAL: Output ONLY the markdown content directly. Do NOT wrap it in code blocks (no \`\`\`markdown).

Use ## for main topics, ### for subtopics, bullet points for lists, and tables when comparing information.

Cover all major sections comprehensively. Target 20-30% of original content length.

DOCUMENT:
{noteText}

Create a comprehensive summary with proper markdown formatting (output markdown directly, no code blocks):`;
        }

        // Replace placeholder with actual note text
        const prompt = promptTemplate.replace('{noteText}', noteText);

        // Convert to messages format for callLLMGeneric
        const messages = [{ role: 'user', content: prompt }];

        const summary = await callLLMGeneric(aiCfg, messages);
        console.log(`[SummarizeNote] Generated summary of ${summary.length} characters`);

        // Extract key insights (top-level points)
        const insightsPrompt = `Based on this summary, extract 5-7 high-level key takeaways or main insights.

Summary:
${summary}

Return ONLY a JSON array of strings (no markdown, no formatting), for example:
["Insight 1", "Insight 2", "Insight 3"]`;

        let insights = [];
        try {
            const insightsMessages = [{ role: 'user', content: insightsPrompt }];
            const insightsText = await callLLMGeneric(aiCfg, insightsMessages);
            const parsedInsights = tryParseJsonFromText(insightsText);
            insights = Array.isArray(parsedInsights) ? parsedInsights : [];
        } catch (e) {
            console.error('[SummarizeNote] Failed to parse insights:', e);
        }

        if (!insights || insights.length === 0) {
            const headers = summary.match(/^##\s+(.+)$/gm) || [];
            insights = headers.map(h => h.replace(/^##\s+/, '')).slice(0, 5);
            if (insights.length === 0) {
                insights = ['Summary generated successfully'];
            }
        }

        // Extract 3-5 specific focus areas for exam prep and study
        const focusAreasPrompt = `Based on this document summary, identify 3-5 specific key topics or focus areas that a student should concentrate on for study and exam preparation.
Summary:
${summary.slice(0, 3000)}

Return ONLY a JSON array of 3 to 5 topic strings (no markdown, no extra commentary), for example:
["Topic 1", "Topic 2", "Topic 3"]`;

        let focusAreas = [];
        try {
            const focusMessages = [{ role: 'user', content: focusAreasPrompt }];
            const focusRaw = await callLLMGeneric(aiCfg, focusMessages);
            const parsedFocus = tryParseJsonFromText(focusRaw);
            focusAreas = Array.isArray(parsedFocus) ? parsedFocus : [];
        } catch (fErr) {
            console.error('[SummarizeNote] Failed to parse focus areas:', fErr);
        }

        if (!focusAreas || focusAreas.length === 0) {
            focusAreas = insights.slice(0, 4).map(i => i.split(':')[0].trim() || i);
        }

        return res.json({
            success: true,
            summary: summary,
            insights: insights,
            focus_areas: focusAreas,
            message: 'Note summarized successfully'
        });

    } catch (error) {
        console.error('[SummarizeNote] Error:', error);
        return res.status(500).json({
            success: false,
            error: error.message
        });
    }
});
