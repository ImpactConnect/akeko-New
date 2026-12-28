const admin = require('firebase-admin');
const fetch = require('node-fetch');
let functionsConfig = {};
try {
  // Access Firebase Functions runtime config when available
  functionsConfig = require('firebase-functions').config() || {};
} catch (e) {
  functionsConfig = {};
}

// Generic utilities used by career advisor remain intact

// Career advisor: resolve active provider and load its config from career_ai/ai_providers/items/{provider}
function resolveApiKey(providerId, initialKey) {
  const prov = (providerId || 'openai').toLowerCase();
  let key = initialKey || '';
  if (!key || key === 'ENV_VAR_REFERENCE' || key === 'ENV') {
    if (prov === 'openai') {
      key = process.env.OPENAI_API_KEY || functionsConfig.openai?.api_key || functionsConfig.openai?.key || '';
    } else if (prov === 'google' || prov === 'gemini') {
      key = process.env.GOOGLE_GENAI_API_KEY || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || functionsConfig.google?.genai_api_key || functionsConfig.gemini?.api_key || functionsConfig.google?.api_key || '';
    } else if (prov === 'deepseek') {
      key = process.env.DEEPSEEK_API_KEY || functionsConfig.deepseek?.api_key || '';
    } else if (prov === 'openrouter') {
      key = process.env.OPENROUTER_API_KEY || functionsConfig.openrouter?.api_key || '';
    } else if (prov === 'natlas') {
      key = process.env.NATLAS_API_KEY || process.env.N_ATLAS_API_KEY || functionsConfig.natlas?.api_key || functionsConfig.natlas?.key || '';
    }
  }
  return key;
}

async function getAIConfig(provider) {
  const db = admin.firestore();
  // If provider not specified, get active provider
  if (!provider) {
    const activeSnap = await db.collection('career_ai').doc('model_config').collection('items').doc('active_provider').get();
    provider = activeSnap.exists ? activeSnap.data()?.provider : 'openai';
  }
  const provSnap = await db.collection('career_ai').doc('ai_providers').collection('items').doc(provider).get();
  if (!provSnap.exists) throw new Error(`Career provider config missing: ${provider}`);
  const d = provSnap.data() || {};
  const resolvedKey = resolveApiKey(provider, d.apiKey || d.api_key || '');
  return {
    provider,
    apiKey: resolvedKey,
    apiBase: d.apiBase || d.base_url || undefined,
    model: d.model || 'gpt-4o-mini',
    temperature: d.temperature ?? 0.7,
    maxTokens: d.maxTokens ?? d.max_tokens ?? 1200,
    topP: d.top_p ?? undefined,
    extraHeaders: d.extra_headers || undefined,
  };
}

// Career advisor: prefer career_ai prompts, fallback to app_config then legacy /prompts
async function getPromptTemplate(type) {
  const careerPath = `career_ai/ai_prompts/items/${type}`;
  const careerDoc = await admin.firestore().doc(careerPath).get();
  if (careerDoc.exists) {
    const d = careerDoc.data() || {};
    return { ...d, template: d.template || d.content || '' };
  }
  throw new Error('Prompt template not found in career_ai');
}

function fillTemplate(template, variables) {
  let filled = template;
  for (const [key, value] of Object.entries(variables)) {
    const placeholder = `{{${key}}}`;
    filled = filled.replaceAll(placeholder, typeof value === 'string' ? value : JSON.stringify(value, null, 2));
  }
  return filled;
}

async function callLLM(providerConfig, prompt) {
  // NOTE: Do not inject hardcoded system instructions here. The caller must provide any
  // required system-level guidance using the prompt/template stored in Firestore.
  const body = {
    model: providerConfig.model,
    temperature: providerConfig.temperature,
    max_tokens: providerConfig.maxTokens,
    messages: [
      { role: 'user', content: prompt }
    ]
  };

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${providerConfig.apiKey}`
    },
    signal: AbortSignal.timeout(60000),
    body: JSON.stringify(body)
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`LLM HTTP ${response.status}: ${text}`);
  }

  const data = await response.json();
  return data.choices?.[0]?.message?.content || '';
}

// Career-specific provider-agnostic call using resolved config from career_ai
async function callLLMCareer(config, promptOrMessages) {
  let messages;
  if (typeof promptOrMessages === 'string') {
    // Do not add hard-coded system text; use the prompt's content from Firestore instead.
    messages = [{ role: 'user', content: promptOrMessages }];
  } else {
    messages = promptOrMessages;
  }
  const providerCfg = {
    providerId: (config.provider || 'openai').toLowerCase(),
    apiBase: config.apiBase || (config.provider === 'openrouter' ? 'https://openrouter.ai/api/v1' : 'https://api.openai.com/v1'),
    apiKey: config.apiKey,
    model: config.model,
    temperature: config.temperature ?? 0.7,
    maxTokens: config.maxTokens ?? 1200,
  };
  return callLLMGeneric(providerCfg, messages);
}

// ===== Exam Prep helpers (exam_prep) =====
// Load active provider from exam_prep/config
async function loadExamActiveProvider() {
  const doc = await admin.firestore().doc('exam_prep/config').get();
  return doc.exists ? ((doc.data() || {}).active_provider || 'openai') : 'openai';
}

// Load provider config from exam_prep/ai_providers/items/{provider} (with safe defaults + vault key fallback)
async function loadExamProviderConfig(providerId) {
  const { loadDomainAiConfig, resolveLlmApiKey, PROVIDER_DEFAULTS, normalizeProviderId } = require('./unifiedAiRouter');
  if (!providerId) {
    const cfg = await loadDomainAiConfig('exam_prep');
    return {
      provider: cfg.providerId,
      providerId: cfg.providerId,
      apiKey: cfg.apiKey,
      apiBase: cfg.apiBase,
      model: cfg.model,
      temperature: cfg.temperature,
      maxTokens: cfg.maxTokens,
      extraHeaders: cfg.extraHeaders,
    };
  }
  const pid = normalizeProviderId(providerId, 'openai');
  const doc = await admin.firestore().doc(`exam_prep/ai_providers/items/${pid}`).get().catch(() => null);
  const d = doc && doc.exists ? (doc.data() || {}) : {};
  const resolvedKey = await resolveLlmApiKey(pid, resolveApiKey(pid, d.apiKey || d.api_key || ''));
  const defMeta = PROVIDER_DEFAULTS[pid] || PROVIDER_DEFAULTS.openai;
  return {
    provider: pid,
    providerId: pid,
    apiKey: resolvedKey,
    apiBase: d.apiBase || d.base_url || defMeta.apiBase,
    model: d.model || defMeta.model,
    temperature: d.temperature ?? 0.4,
    maxTokens: d.maxTokens ?? d.max_tokens ?? 2400,
    extraHeaders: d.extra_headers || d.extraHeaders || undefined,
  };
}

// Exam Prep system prompts from exam_prep/system_prompts/items/{promptId} (with safe built-in defaults)
async function getExamPrompt(promptId) {
  const { getDomainPrompt } = require('./unifiedAiRouter');
  const content = await getDomainPrompt('exam_prep', promptId);
  if (!content) {
    const doc = await admin.firestore().doc(`exam_prep/system_prompts/items/${promptId}`).get();
    if (!doc.exists) return { id: promptId, content: '' };
    const d = doc.data() || {};
    return { id: d.id || promptId, content: d.template || d.content || '' };
  }
  return { id: promptId, content };
}

// Exam Prep settings from exam_prep/ai_settings
async function getExamSettings() {
  const doc = await admin.firestore().doc('exam_prep/ai_settings').get();
  return doc.exists ? (doc.data() || {}) : {};
}

// ===== Tutor-specific helpers (tutor_ai) =====

// Load active provider from tutor_ai/model_config/items/active_provider
async function loadTutorActiveProvider() {
  const doc = await admin.firestore().doc('tutor_ai/model_config/items/active_provider').get();
  return doc.exists ? (doc.data() || {}) : { provider: 'openai' };
}

// Load provider config from tutor_ai/ai_providers/items/{provider} (with safe defaults + vault key fallback)
async function loadTutorProviderConfig(providerId) {
  const { loadDomainAiConfig, resolveLlmApiKey, PROVIDER_DEFAULTS, normalizeProviderId } = require('./unifiedAiRouter');
  if (!providerId) {
    const cfg = await loadDomainAiConfig('tutor');
    return {
      provider: cfg.providerId,
      providerId: cfg.providerId,
      apiKey: cfg.apiKey,
      apiBase: cfg.apiBase,
      model: cfg.model,
      temperature: cfg.temperature,
      maxTokens: cfg.maxTokens,
      extraHeaders: cfg.extraHeaders,
    };
  }
  const pid = normalizeProviderId(providerId, 'openai');
  const doc = await admin.firestore().doc(`tutor_ai/ai_providers/items/${pid}`).get().catch(() => null);
  const d = doc && doc.exists ? (doc.data() || {}) : {};
  const resolvedKey = await resolveLlmApiKey(pid, resolveApiKey(pid, d.apiKey || d.api_key || ''));
  const defMeta = PROVIDER_DEFAULTS[pid] || PROVIDER_DEFAULTS.openai;
  return {
    provider: pid,
    providerId: pid,
    apiKey: resolvedKey,
    apiBase: d.apiBase || d.base_url || defMeta.apiBase,
    model: d.model || defMeta.model,
    temperature: d.temperature ?? 0.5,
    maxTokens: d.maxTokens ?? d.max_tokens ?? 2400,
    extraHeaders: d.extra_headers || d.extraHeaders || undefined,
  };
}

// Tutor prompts from tutor_ai/ai_prompts/items/{promptId} (with safe built-in defaults)
async function getTutorAIPrompt(promptId) {
  const { getDomainPrompt } = require('./unifiedAiRouter');
  const content = await getDomainPrompt('tutor', promptId);
  if (content) return { id: promptId, content };
  const path = `tutor_ai/ai_prompts/items/${promptId}`;
  const doc = await admin.firestore().doc(path).get();
  if (!doc.exists) throw new Error(`Tutor AI prompt not found: ${promptId}`);
  const d = doc.data() || {};
  return { id: d.id || promptId, content: d.content || d.template || '' };
}

// Tutor global settings from tutor_ai/model_config/items/settings (fallback to legacy tutor_settings)
async function getTutorSettings() {
  const doc = await admin.firestore().doc('tutor_ai/model_config/items/settings').get();
  if (doc.exists) return doc.data();
  // Fallback legacy
  const legacy = await admin.firestore().collection('tutor_settings').doc('default').get();
  if (legacy.exists) return legacy.data();
  return { enable_ocr: true, enable_stt: true, enable_tts: true, default_voice_language: 'en', default_voice_name: 'en-US-Wavenet-F' };
}

// Legacy prompt support if needed
async function getTutorPrompt(promptId) {
  const doc = await admin.firestore().collection('prompts_tutor').doc(promptId).get();
  if (!doc.exists) throw new Error(`Tutor prompt not found: ${promptId}`);
  return doc.data();
}

function fillTemplateLoose(template, variables) {
  let filled = template;
  for (const [key, value] of Object.entries(variables)) {
    const placeholder = `{{${key}}}`;
    filled = filled.replaceAll(placeholder, typeof value === 'string' ? value : JSON.stringify(value, null, 2));
  }
  return filled;
}

// Provider-agnostic chat completion across OpenAI/OpenRouter/DeepSeek (OpenAI-compatible)
async function callLLMGeneric(providerCfg, messages, overrides = {}) {
  console.log(`[LLMGeneric] provider=${providerCfg.providerId} model=${overrides.model || providerCfg.model}`);
  const model = overrides.model || providerCfg.model;
  const temperature = overrides.temperature ?? providerCfg.temperature ?? 0.7;
  const max_tokens = overrides.maxTokens ?? providerCfg.maxTokens ?? 1200;
  let provider = (providerCfg.providerId || 'openai').toLowerCase();

  // Auto-upgrade text-only providers (deepseek / natlas) when multimodal image_url blocks are present
  const hasVisionContent = Array.isArray(messages) && messages.some(
    (m) => Array.isArray(m?.content) && m.content.some((part) => part?.type === 'image_url')
  );
  if (hasVisionContent && (provider === 'deepseek' || provider === 'natlas')) {
    const geminiKey = resolveApiKey('google', '');
    const openaiKey = resolveApiKey('openai', '');
    if (geminiKey) {
      console.log(`[LLMGeneric] Vision input detected on ${provider}; routing to google/gemini-2.5-flash`);
      return callLLMGeneric(
        { ...providerCfg, providerId: 'google', apiKey: geminiKey, model: 'gemini-2.5-flash' },
        messages,
        { ...overrides, model: undefined }
      );
    }
    if (openaiKey) {
      console.log(`[LLMGeneric] Vision input detected on ${provider}; routing to openai/gpt-4o-mini`);
      return callLLMGeneric(
        {
          ...providerCfg,
          providerId: 'openai',
          apiBase: 'https://api.openai.com/v1',
          apiKey: openaiKey,
          model: 'gpt-4o-mini',
        },
        messages,
        { ...overrides, model: undefined }
      );
    }
  }

  // Branch: Google Gemini (Generative Language API)
  if (provider === 'google' || provider === 'gemini') {
    const apiKey = providerCfg.apiKey;
    if (!apiKey) throw new Error('Google/Gemini API key missing');

    // Convert OpenAI-style messages -> Gemini contents
    let systemText = '';
    const contents = [];
    for (const m of messages || []) {
      const role = (m.role || 'user').toLowerCase();

      // Helper to process content (string or array)
      const parts = [];
      if (typeof m.content === 'string') {
        if (m.content) parts.push({ text: m.content });
      } else if (Array.isArray(m.content)) {
        for (const item of m.content) {
          if (item.type === 'text') {
            parts.push({ text: item.text || '' });
          } else if (item.type === 'image_url') {
            const url = String(item.image_url?.url || item.image_url || '').trim();
            if (url) {
              if (url.startsWith('data:image/')) {
                const match = url.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/);
                if (match) {
                  parts.push({ inlineData: { mimeType: match[1], data: match[2].trim() } });
                }
              } else {
                const { isSafePublicHttpUrl } = require('./questionIngestNormalizer');
                if (!isSafePublicHttpUrl(url)) {
                  console.warn(`[LLMGeneric] Blocked unsafe image_url for Gemini: ${url.slice(0, 80)}`);
                  parts.push({ text: '[Image URL blocked by security policy]' });
                } else {
                  try {
                    // Fetch public image for inline data (Gemini prefers base64)
                    const imgResp = await fetch(url, { signal: AbortSignal.timeout(20000) });
                    if (imgResp.ok) {
                      const buf = await imgResp.buffer();
                      const b64 = buf.toString('base64');
                      const mime = (imgResp.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
                      parts.push({ inlineData: { mimeType: mime, data: b64 } });
                    } else {
                      console.error(`[LLMGeneric] Failed to fetch image for Gemini: ${imgResp.status}`);
                      parts.push({ text: `[Image unavailable (${imgResp.status})]` });
                    }
                  } catch (e) {
                    console.error(`[LLMGeneric] Image fetch error: ${e.message}`);
                    parts.push({ text: `[Image fetch warning: ${e.message}]` });
                  }
                }
              }
            }
          }
        }
      }

      if (role === 'system') {
        // System message: append text parts to systemText buffer
        const textPart = parts.map(p => p.text).join('\n');
        systemText += `${textPart}\n`;
        continue;
      }

      if (role === 'user') {
        // Prepend accumulated system text to the first user text part
        if (systemText) {
          const firstTextIdx = parts.findIndex(p => p.text);
          if (firstTextIdx >= 0) {
            parts[firstTextIdx].text = `${systemText.trim()}\n\n${parts[firstTextIdx].text}`;
          } else {
            // No text part? Prepend a new one
            parts.unshift({ text: systemText.trim() });
          }
          systemText = '';
        }
        contents.push({ role: 'user', parts });
      } else if (role === 'assistant') {
        contents.push({ role: 'model', parts });
      } else {
        contents.push({ role: 'user', parts });
      }
    }
    if (contents.length === 0) {
      const text = systemText || '';
      contents.push({ role: 'user', parts: [{ text }] });
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
    const generationConfig = {
      temperature,
      maxOutputTokens: max_tokens,
    };
    if (overrides.jsonMode || providerCfg.jsonMode) {
      generationConfig.responseMimeType = 'application/json';
    }
    const body = {
      contents,
      generationConfig,
    };

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(60000),
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`LLM (gemini) HTTP ${response.status}: ${text}`);
    }
    const data = await response.json();
    const cand = data.candidates?.[0];
    let out = '';
    if (cand?.content?.parts?.length) {
      out = cand.content.parts.map((p) => p.text || '').filter(Boolean).join('\n');
    } else {
      out = cand?.output_text || '';
    }
    return (out || '').trim();
  }

  // Default: OpenAI-compatible providers (OpenAI, OpenRouter, DeepSeek, N-ATLAS)
  const apiBase = providerCfg.apiBase || 'https://api.openai.com/v1';
  const wantJsonMode = Boolean(overrides.jsonMode || providerCfg.jsonMode);
  const body = {
    model,
    temperature,
    max_tokens,
    messages,
    ...(wantJsonMode && ['openai', 'deepseek', 'openrouter'].includes(provider)
      ? { response_format: { type: 'json_object' } }
      : {}),
  };
  const url = `${apiBase}/chat/completions`;
  const extraHeaders = providerCfg.extraHeaders || providerCfg.extra_headers || {};
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${providerCfg.apiKey}`,
      ...extraHeaders,
    },
    signal: AbortSignal.timeout(60000),
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`LLM (${providerCfg.providerId || 'openai'}) HTTP ${response.status}: ${text}`);
  }
  const data = await response.json();
  return data.choices?.[0]?.message?.content || '';
}

// High-level provider switch using config.provider field with auto-failover
async function callLLMProvider(config, messagesOrPrompt) {
  // Accept either a string prompt or messages array; convert to OpenAI messages
  let messages;
  if (typeof messagesOrPrompt === 'string') {
    // Avoid injecting hardcoded system message here. Firestore prompt templates should
    // include any system-level guidance needed.
    messages = [{ role: 'user', content: messagesOrPrompt }];
  } else {
    messages = messagesOrPrompt;
  }

  const provider = (config.provider || 'openai').toLowerCase();
  const defaultBase = provider === 'openrouter'
    ? 'https://openrouter.ai/api/v1'
    : (provider === 'natlas' ? 'https://api.natlas.ai/v1' : 'https://api.openai.com/v1');

  // Map config into callLLMGeneric-compatible shape
  const providerCfg = {
    providerId: provider,
    apiBase: config.apiBase || defaultBase,
    apiKey: config.apiKey,
    model: config.model,
    temperature: config.temperature ?? 0.7,
    maxTokens: config.maxTokens ?? 1200,
    extraHeaders: config.extraHeaders || config.extra_headers || undefined,
  };

  try {
    return await callLLMGeneric(providerCfg, messages);
  } catch (primaryErr) {
    // Resilient failover: If N-ATLAS fails, fail over to OpenAI gpt-4o-mini
    if (provider === 'natlas') {
      let oaiKey = process.env.OPENAI_API_KEY || '';
      if (!oaiKey) {
        try {
          const oaiDoc = await admin.firestore().doc('tutor_ai/ai_providers/items/openai').get();
          if (oaiDoc.exists) {
            oaiKey = resolveApiKey('openai', oaiDoc.data()?.apiKey || oaiDoc.data()?.api_key || '');
          }
          if (!oaiKey) {
            const vsDoc = await admin.firestore().doc('tutor_ai/voice_settings').get();
            if (vsDoc.exists) {
              oaiKey = resolveApiKey('openai', vsDoc.data()?.openai?.api_key || '');
            }
          }
        } catch (_) {}
      }
      if (oaiKey) {
        console.warn(`[callLLMProvider] N-ATLAS failed (${primaryErr.message}), auto-failing over to OpenAI gpt-4o-mini`);
        try {
          await admin.firestore().collection('ai_logs').add({
            function: 'callLLMProvider',
            step: 'auto_failover',
            from: 'natlas',
            to: 'openai',
            error: primaryErr.message,
            timestamp: new Date().toISOString(),
          });
        } catch (_) {}
        const fallbackCfg = {
          providerId: 'openai',
          apiBase: 'https://api.openai.com/v1',
          apiKey: oaiKey,
          model: 'gpt-4o-mini',
          temperature: config.temperature ?? 0.7,
          maxTokens: config.maxTokens ?? 1200,
        };
        return await callLLMGeneric(fallbackCfg, messages);
      }
    }
    throw primaryErr;
  }
}

// Google Vision OCR via HTTP API (expects public URL)
async function visionExtractText(imageUrl, apiKey) {
  if (!apiKey) throw new Error('Vision API key missing');

  // Fetch image bytes then send to Vision API as base64
  const imgResp = await fetch(imageUrl);
  if (!imgResp.ok) throw new Error(`Fetch image failed: ${imgResp.status}`);
  const imgBuf = await imgResp.buffer();
  const imgB64 = imgBuf.toString('base64');

  const visionResp = await fetch(`https://vision.googleapis.com/v1/images:annotate?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      requests: [{
        image: { content: imgB64 },
        features: [{ type: 'TEXT_DETECTION' }],
      }],
    }),
  });

  if (!visionResp.ok) {
    const text = await visionResp.text();
    throw new Error(`Vision HTTP ${visionResp.status}: ${text}`);
  }
  const data = await visionResp.json();
  const full = data.responses?.[0]?.fullTextAnnotation?.text || '';
  return full.trim();
}

// Google Speech-to-Text via HTTP API (expects public URL)
async function speechToTextFromUrl(audioUrl, apiKey, languageCode = 'en-US') {
  if (!apiKey) throw new Error('Speech API key missing');
  const aResp = await fetch(audioUrl);
  if (!aResp.ok) throw new Error(`Fetch audio failed: ${aResp.status}`);
  const aBuf = await aResp.buffer();
  const aB64 = aBuf.toString('base64');

  const speechResp = await fetch(`https://speech.googleapis.com/v1/speech:recognize?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      config: { languageCode },
      audio: { content: aB64 },
    }),
  });
  if (!speechResp.ok) {
    const text = await speechResp.text();
    throw new Error(`Speech HTTP ${speechResp.status}: ${text}`);
  }
  const data = await speechResp.json();
  const transcript = data.results?.[0]?.alternatives?.[0]?.transcript || '';
  return transcript.trim();
}

// Google Text-to-Speech: synthesize and upload to Firebase Storage, return public URL
async function synthesizeTTSAndUpload(text, languageCode, apiKey, { uid, sessionId, voiceName = undefined }) {
  if (!apiKey) throw new Error('TTS API key missing');
  const voice = {
    languageCode: languageCode || 'en-US',
  };
  if (voiceName) voice.name = voiceName;

  const ttsResp = await fetch(`https://texttospeech.googleapis.com/v1/text:synthesize?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      input: { text },
      voice,
      audioConfig: { audioEncoding: 'MP3', speakingRate: 1.0 },
    }),
  });
  if (!ttsResp.ok) {
    const text = await ttsResp.text();
    throw new Error(`TTS HTTP ${ttsResp.status}: ${text}`);
  }
  const data = await ttsResp.json();
  const audioB64 = data.audioContent;
  const buffer = Buffer.from(audioB64, 'base64');

  const bucket = admin.storage().bucket();
  const filePath = `users/${uid}/tutor_sessions/${sessionId}/tts/tts_${Date.now()}.mp3`;
  const file = bucket.file(filePath);
  const token = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
  await file.save(buffer, {
    contentType: 'audio/mpeg',
    metadata: { metadata: { firebaseStorageDownloadTokens: token } },
    resumable: false,
  });

  const publicUrl = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(filePath)}?alt=media&token=${token}`;
  return publicUrl;
}

module.exports = {
  // career advisor exports
  getAIConfig,
  getPromptTemplate,
  fillTemplate,
  callLLM,
  callLLMCareer,
  // resume builder exports (reuse generic caller)
  loadResumeActiveProvider: async function () {
    const doc = await admin.firestore().doc('resume_ai/model_config/items/active_provider').get();
    return doc.exists ? (doc.data() || {}) : { provider: 'openai' };
  },
  getResumeProviderConfig: async function (providerId) {
    let pid = providerId;
    if (!pid) {
      const active = await module.exports.loadResumeActiveProvider();
      pid = active.provider || 'openai';
    }
    pid = pid.toLowerCase();

    const doc = await admin.firestore().doc(`resume_ai/ai_providers/items/${pid}`).get();
    if (!doc.exists) throw new Error(`Resume provider config missing: ${pid}`);
    const d = doc.data() || {};
    const resolvedKey = resolveApiKey(pid, d.apiKey || d.api_key || '');
    const defaultModel = (pid === 'google' || pid === 'gemini') ? 'gemini-2.5-flash' : 'gpt-4o-mini';
    return {
      providerId: pid,
      apiKey: resolvedKey,
      apiBase: d.apiBase || d.base_url || undefined,
      model: d.model || defaultModel,
      temperature: d.temperature ?? 0.7,
      maxTokens: d.maxTokens ?? d.max_tokens ?? 2048,
      extraHeaders: d.extra_headers || undefined,
    };
  },
  getResumePrompt: async function (promptId) {
    const doc = await admin.firestore().doc(`resume_ai/ai_prompts/items/${promptId}`).get();
    if (!doc.exists) throw new Error(`Resume prompt not found: ${promptId}`);
    const d = doc.data() || {};
    return { id: d.id || promptId, content: d.template || d.content || '' };
  },
  // exam prep exports
  loadExamActiveProvider,
  loadExamProviderConfig,
  getExamPrompt,
  getExamSettings,
  // tutor exports
  loadTutorActiveProvider,
  loadTutorProviderConfig,
  getTutorAIPrompt,
  fillTemplateLoose,
  getTutorSettings,
  // New: separate TTS settings under tutor_ai/tts_settings
  getTutorTTSSettings: async function () {
    // Preferred new path
    const doc = await admin.firestore().doc('tutor_ai/tts_settings').get();
    if (doc.exists) return doc.data() || {};
    // Backward-compatibility: fall back to model_config/items/settings.tts
    const legacyDoc = await admin.firestore().doc('tutor_ai/model_config/items/settings').get();
    if (legacyDoc.exists) {
      const d = legacyDoc.data() || {};
      // If nested tts exists, return it; otherwise map minimal fields
      if (d.tts) return d.tts;
      return {
        enabled: d.enable_tts ?? true,
        response_format: d.response_format || 'mp3',
        default_voice_map: d.default_voice_map || {
          english: 'Idera', yoruba: 'Wura', igbo: 'Chinenye', hausa: 'Umar',
        },
      };
    }
    return { enabled: true, response_format: 'mp3', default_voice_map: { english: 'Idera', yoruba: 'Wura', igbo: 'Chinenye', hausa: 'Umar' } };
  },
  getTutorPrompt,
  fillTemplateLoose,
  callLLMGeneric,
  callLLMProvider,
  visionExtractText,
  speechToTextFromUrl,
  synthesizeTTSAndUpload,
  // New: load active TTS provider for tutor_ai
  loadTutorTTSActiveProvider: async function () {
    const doc = await admin.firestore().doc('tutor_ai/tts_model_config/items/active_provider').get();
    if (doc.exists) {
      const d = doc.data() || {};
      const provider = d.provider || d.id || 'yarngpt';
      return { provider };
    }
    // Fallback default to yarngpt for local languages; override via Firestore
    return { provider: 'yarngpt' };
  },
  // New: load TTS provider config from tutor_ai/tts_providers/items/{provider}
  loadTutorTTSProviderConfig: async function (providerId) {
    const active = await module.exports.loadTutorTTSActiveProvider();
    const pid = (providerId || active.provider || 'yarngpt').toLowerCase();
    const doc = await admin.firestore().doc(`tutor_ai/tts_providers/items/${pid}`).get();
    const d = doc.exists ? (doc.data() || {}) : {};
    // Resolve API key based on provider
    let apiKey = d.apiKey || d.api_key || '';
    if (!apiKey || apiKey === 'ENV' || apiKey === 'ENV_VAR_REFERENCE') {
      if (pid === 'yarngpt') {
        apiKey = process.env.YARNGPT_API_KEY || functionsConfig?.yarngpt?.api_key || '';
      } else if (pid === 'google' || pid === 'gemini') {
        apiKey = process.env.GOOGLE_TTS_API_KEY || process.env.GOOGLE_API_KEY || functionsConfig?.google?.tts_api_key || '';
      } else if (pid === 'openai') {
        apiKey = process.env.OPENAI_API_KEY || functionsConfig?.openai?.api_key || '';
      }
    }
    const model = d.model || (pid === 'openai' ? (d.model || 'gpt-4o-mini-tts') : undefined);
    const responseFormat = (d.response_format || 'mp3').toLowerCase();
    return { provider: pid, apiKey, model, responseFormat };
  },
  // YarnGPT TTS uploader
  synthesizeYarnGPTTTSAndUpload: async function (text, yarnApiKey, { voice = 'Idera', responseFormat = 'mp3' } = {}, { uid, sessionId } = {}) {
    if (!yarnApiKey) throw new Error('YarnGPT API key missing');
    const resp = await fetch('https://yarngpt.ai/api/v1/tts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${yarnApiKey}`,
      },
      body: JSON.stringify({ text, voice, response_format: responseFormat }),
    });
    if (!resp.ok) {
      const t = await resp.text();
      throw new Error(`YarnGPT TTS HTTP ${resp.status}: ${t}`);
    }
    const buffer = await resp.buffer();

    const bucket = admin.storage().bucket();
    const ext = responseFormat === 'wav' ? 'wav' : responseFormat === 'flac' ? 'flac' : responseFormat === 'opus' ? 'opus' : 'mp3';
    const contentType = ext === 'wav' ? 'audio/wav' : ext === 'flac' ? 'audio/flac' : ext === 'opus' ? 'audio/opus' : 'audio/mpeg';
    const filePath = `users/${uid}/tutor_sessions/${sessionId}/tts/tts_${Date.now()}.${ext}`;
    const file = bucket.file(filePath);
    const token = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
    await file.save(buffer, {
      contentType,
      metadata: { metadata: { firebaseStorageDownloadTokens: token } },
      resumable: false,
    });
    const publicUrl = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(filePath)}?alt=media&token=${token}`;
    return publicUrl;
  },
  // OpenAI TTS uploader
  synthesizeOpenAITTSAndUpload: async function (text, openaiApiKey, { voice = 'alloy', model = 'gpt-4o-mini-tts', responseFormat = 'mp3' } = {}, { uid, sessionId } = {}) {
    if (!openaiApiKey) throw new Error('OpenAI API key missing');
    const apiBase = 'https://api.openai.com/v1';
    const fmt = ['mp3', 'wav', 'flac', 'opus'].includes((responseFormat || 'mp3')) ? responseFormat : 'mp3';
    const body = { model: model || 'gpt-4o-mini-tts', input: text, voice, format: fmt };
    const resp = await fetch(`${apiBase}/audio/speech`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${openaiApiKey}` },
      body: JSON.stringify(body),
    });
    if (!resp.ok) {
      const t = await resp.text();
      throw new Error(`OpenAI TTS HTTP ${resp.status}: ${t}`);
    }
    const buffer = await resp.buffer();
    const bucket = admin.storage().bucket();
    const ext = fmt;
    const contentType = ext === 'wav' ? 'audio/wav' : ext === 'flac' ? 'audio/flac' : ext === 'opus' ? 'audio/opus' : 'audio/mpeg';
    const filePath = `users/${uid}/tutor_sessions/${sessionId}/tts/tts_${Date.now()}.${ext}`;
    const file = bucket.file(filePath);
    const token = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
    await file.save(buffer, { contentType, metadata: { metadata: { firebaseStorageDownloadTokens: token } }, resumable: false });
    const publicUrl = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(filePath)}?alt=media&token=${token}`;
    return publicUrl;
  },
  // 9jaLingo TTS uploader
  synthesize9jaLingoTTSAndUpload: async function (text, apiKey, { endpoint, language = 'en', voice = 'Funke', responseFormat = 'mp3' } = {}, { uid, sessionId } = {}) {
    if (!apiKey) throw new Error('9jaLingo API key missing');
    const cleanEndpoint = (endpoint && endpoint.trim().length > 0) ? endpoint.trim() : 'https://api.9jalingo.com/v1/tts';
    const authHeader = apiKey.toLowerCase().startsWith('bearer ') ? apiKey : `Bearer ${apiKey}`;
    const payload = {
      text,
      language,
      voice,
      response_format: responseFormat,
      format: responseFormat,
    };
    const resp = await fetch(cleanEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': authHeader,
        'x-api-key': apiKey.replace(/^bearer\s+/i, ''),
        'Accept': 'audio/mpeg, audio/mp3, audio/wav, application/json, */*',
      },
      body: JSON.stringify(payload),
    });
    if (!resp.ok) {
      const t = await resp.text();
      throw new Error(`9jaLingo TTS HTTP ${resp.status}: ${t}`);
    }
    const contentType = (resp.headers.get('content-type') || '').toLowerCase();
    let buffer;
    if (contentType.includes('application/json')) {
      const json = await resp.json();
      if (json.audio_base64) {
        buffer = Buffer.from(json.audio_base64, 'base64');
      } else if (json.data && typeof json.data === 'string' && json.data.length > 50) {
        buffer = Buffer.from(json.data, 'base64');
      } else if (json.audio && typeof json.audio === 'string' && json.audio.length > 50) {
        buffer = Buffer.from(json.audio, 'base64');
      } else if (json.audio_url || json.url) {
        const fResp = await fetch(json.audio_url || json.url);
        buffer = await fResp.buffer();
      } else {
        throw new Error('9jaLingo JSON response missing audio data');
      }
    } else {
      buffer = await resp.buffer();
    }

    const bucket = admin.storage().bucket();
    const ext = responseFormat === 'wav' ? 'wav' : 'mp3';
    const cType = ext === 'wav' ? 'audio/wav' : 'audio/mpeg';
    const filePath = `users/${uid}/tutor_sessions/${sessionId}/tts/tts_${Date.now()}.${ext}`;
    const file = bucket.file(filePath);
    const token = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
    await file.save(buffer, {
      contentType: cType,
      metadata: { metadata: { firebaseStorageDownloadTokens: token } },
      resumable: false,
    });
    const publicUrl = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(filePath)}?alt=media&token=${token}`;
    return publicUrl;
  },
};