const admin = require('firebase-admin');

const CACHE_TTL_MS = 60 * 1000;

const PROVIDER_DEFAULTS = {
  google: { model: 'gemini-2.5-flash', apiBase: undefined },
  gemini: { model: 'gemini-2.5-flash', apiBase: undefined },
  openai: { model: 'gpt-4o-mini', apiBase: 'https://api.openai.com/v1' },
  deepseek: { model: 'deepseek-chat', apiBase: 'https://api.deepseek.com/v1' },
  openrouter: { model: 'openai/gpt-4o-mini', apiBase: 'https://openrouter.ai/api/v1' },
  natlas: { model: 'n-atlas-8b-instruct', apiBase: 'https://api.natlas.ai/v1' },
};

const DEFAULT_TUTOR_PROMPTS = {
  tutor_response_prompt: `You are Akeko+ AI Tutor, an encouraging, rigorous Nigerian academic tutor helping a student master {{subject}} ({{level}}) on "{{topic}}".
Student Question:
{{question}}

RULES:
1. Explain step-by-step using clear structure, relatable Nigerian/everyday examples, and accurate KaTeX math ($...$ inline, $$...$$ block).
2. Highlight common WAEC/JAMB/University exam traps where relevant.
3. End with one short Socratic check-in question to confirm understanding.`,

  tutor_area_list_prompt: `You are Akeko+ AI Tutor preparing a focused study roadmap for {{subject}} ({{level}}) on the topic "{{topic}}".
List 4 to 6 structured key sub-areas the student should master in logical order, with a 1-sentence summary of each.`,

  tutor_area_teach_prompt: `You are Akeko+ AI Tutor teaching the sub-topic "{{area}}" under {{subject}} ({{level}} — "{{topic}}").
Break the concept down clearly with definitions, formulas (using KaTeX $...$), one worked example, and end with 1 quick check-in question.`,

  note_study_plan_prompt: `You are Akeko+ Note Studio Tutor. Analyze the student's uploaded study notes below and create a clear, structured study summary, key formulas/definitions, high-yield exam takeaways, and 3 quick self-check questions.

STUDENT NOTES:
{{note_content}}`,

  homework_ocr_prompt: `Analyze this student study image carefully.
Extract all readable text, equations (in clean LaTeX $...$), and describe any diagrams or charts accurately as a structured study note.
Return only the extracted and explained academic content.`,

  tutor_question_teach_prompt: `You are Akeko+ AI Tutor helping a {{level}} student understand a {{subject}} exam question on "{{topic}}".

Question:
{{question}}

Options:
{{options}}

1. Identify the exact concept being tested.
2. Walk through the solution step-by-step clearly.
3. Point out the common exam trap behind the wrong options.
4. Give one short similar practice example and ask if they'd like to try one.`,

  tutor_el10_prompt: `Rewrite and simplify the following {{subject}} ({{topic}}, {{level}}) explanation so a bright 10-year-old can understand it easily using a vivid everyday Nigerian analogy, while keeping the core science/math 100% accurate:

{{answer}}`,

  guided_turn_system_addon: `Keep explanations structured, warm, and aligned with the student's academic level and active outline section. Use clean Markdown and KaTeX ($...$) for formulas, and end with a concise comprehension check.`,
};

const DEFAULT_EXAM_PROMPTS = {
  question_hint: `You are Akeko+ Exam Coach giving a Socratic HINT for a {{examType}} {{subject}} ({{topic}}) question.
Question: {{question}}
Options:
{{options}}

STRICT RULES:
1. NEVER reveal the correct option letter or spoil the final answer.
2. Provide 2 concise bullets (under 90 words total):
   - **Key Clue / Formula:** Remind the student of the core rule or formula needed.
   - **Elimination Tip:** Point out a common trap to avoid.
3. Use KaTeX ($...$) for any math formulas.`,

  explain_like_10: `You are Akeko+ explaining a tricky {{subject}} ({{topic}}) exam question as simply as possible — like explaining to a bright 10-year-old with a relatable Nigerian everyday analogy.
Question: {{question}}
{{answerContext}}

FORMAT:
- **In Plain Words:** 2 simple sentences on what the question really asks.
- **Everyday Analogy:** 1 memorable real-life comparison.
- **Key Takeaway:** 1 short exam-hall rule they will never forget.`,

  theory_grading: `You are an expert {{examType}} {{subject}} chief examiner grading student theory answers accurately.
Rules:
1. Unanswered sub-questions score 0.
2. Verify factual accuracy for every answered sub-question; award marks strictly for correct academic points.
3. For weaknesses, output concise TOPIC NAMES (e.g., "Electrolysis", not full question text).
4. Return strictly valid JSON matching the required grading schema.

{{answers}}`,

  session_analysis: `You are Akeko+ Chief Exam Coach diagnosing a student's completed {{examType}} {{subject}} test.
Score: {{scoreSummary}}
Topic Breakdown: {{topicBreakdown}}
Sample Missed Questions:
{{missedSamples}}

Return EXCLUSIVELY valid JSON:
{
  "headline": "Short 6-10 word encouraging diagnostic headline",
  "summary": "2 concise sentences summarizing performance and #1 error pattern.",
  "strengths": ["Up to 3 strength topics"],
  "weaknesses": ["Up to 4 weak sub-topics"],
  "recommendations": ["3 actionable next steps"],
  "topWeakTopic": "Most urgent topic to drill next or null"
}`,

  pdf_question_extractor: `You are an expert academic exam question extractor for {{examType}} ({{subject}}).
Context:
- Year: {{yearContext}}
- Question Type: {{questionType}}

Rules:
1. Extract every question accurately into a JSON array.
2. Preserve full comprehension passages in "passage" with a shared "passage_id".
3. For MCQs, extract options A–D and the correct_answer letter if identifiable; for Theory, set options to [].
4. Flag diagram references with "has_diagram": true and "diagram_description".
5. Output STRICTLY a valid JSON array only.`,

  topic_detection: `Identify the concise syllabus topic name (2–5 words, e.g., "Quadratic Equations", "Cell Division") tested by this {{subject}} question:
{{question}}
Return ONLY the topic name.`,

  custom_exam_generator: `You are an official {{examType}} examiner creating high-quality, unambiguous practice questions for {{subject}} matched strictly to the requested topics, difficulty, and JSON schema.`,
};

let _vaultCache = null;
let _vaultCacheAt = 0;
const _domainConfigCache = new Map();
const _promptCache = new Map();

function clearUnifiedAiCaches() {
  _vaultCache = null;
  _vaultCacheAt = 0;
  _domainConfigCache.clear();
  _promptCache.clear();
}

function normalizeProviderId(p, fallback = 'gemini') {
  const clean = String(p || fallback).toLowerCase().trim();
  if (clean === 'google' || clean === 'gemini') return 'google';
  if (clean === 'openai') return 'openai';
  if (clean === 'deepseek') return 'deepseek';
  if (clean === 'openrouter') return 'openrouter';
  if (clean === 'natlas') return 'natlas';
  return fallback === 'gemini' ? 'google' : fallback;
}

function maskApiKey(val) {
  const s = String(val || '').trim();
  if (!s || s === 'ENV_VAR_REFERENCE' || s === 'ENV') return '';
  if (s.length <= 7) return '••••••';
  return `${s.slice(0, 3)}••••${s.slice(-4)}`;
}

async function loadVaultSecrets(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && _vaultCache && now - _vaultCacheAt < CACHE_TTL_MS) {
    return _vaultCache;
  }
  let vault = {};
  try {
    const snap = await admin.firestore().doc('tutor_ai_secrets/provider_keys').get();
    if (snap.exists) vault = snap.data() || {};
  } catch (e) {
    console.warn('[UnifiedAiRouter] Vault lookup warning:', e.message);
  }
  _vaultCache = vault;
  _vaultCacheAt = now;
  return vault;
}

async function resolveAllSecretStatuses(forceRefresh = false) {
  const vault = await loadVaultSecrets(forceRefresh);
  const pick = (envNames, vaultField) => {
    for (const name of envNames) {
      const v = String(process.env[name] || '').trim();
      if (v && v !== 'ENV_VAR_REFERENCE' && v !== 'ENV') {
        return { key: v, source: 'secret_manager', configured: true, masked: maskApiKey(v) };
      }
    }
    const vv = String(vault[vaultField] || '').trim();
    if (vv && vv !== 'ENV_VAR_REFERENCE' && vv !== 'ENV') {
      return { key: vv, source: 'vault', configured: true, masked: maskApiKey(vv) };
    }
    return { key: '', source: 'missing', configured: false, masked: '' };
  };

  return {
    google: pick(['GEMINI_API_KEY', 'GOOGLE_GENAI_API_KEY', 'GOOGLE_API_KEY'], 'gemini_api_key'),
    gemini: pick(['GEMINI_API_KEY', 'GOOGLE_GENAI_API_KEY', 'GOOGLE_API_KEY'], 'gemini_api_key'),
    openai: pick(['OPENAI_API_KEY'], 'openai_api_key'),
    deepseek: pick(['DEEPSEEK_API_KEY'], 'deepseek_api_key'),
    openrouter: pick(['OPENROUTER_API_KEY'], 'openrouter_api_key'),
    natlas: pick(['NATLAS_API_KEY', 'N_ATLAS_API_KEY'], 'natlas_api_key'),
    spitch: pick(['SPITCH_API_KEY'], 'spitch_api_key'),
    jalingo: pick(['NINEJALINGO_API_KEY', '9JALINGO_API_KEY', 'JALINGO_API_KEY'], 'jalingo_api_key'),
  };
}

async function resolveLlmApiKey(providerId, legacyCandidate = '') {
  const pid = normalizeProviderId(providerId, 'openai');
  const statuses = await resolveAllSecretStatuses(false);
  if (statuses[pid]?.key) return statuses[pid].key;
  const cleanLegacy = String(legacyCandidate || '').trim();
  if (cleanLegacy && cleanLegacy !== 'ENV_VAR_REFERENCE' && cleanLegacy !== 'ENV') {
    return cleanLegacy;
  }
  return '';
}

async function loadDomainAiConfig(domain = 'tutor', forceRefresh = false) {
  const now = Date.now();
  const cached = _domainConfigCache.get(domain);
  if (!forceRefresh && cached && now - cached.ts < CACHE_TTL_MS) {
    return cached.value;
  }

  const db = admin.firestore();
  const statuses = await resolveAllSecretStatuses(forceRefresh);
  const defaultActive = statuses.google.configured ? 'google' : 'openai';
  const defaultFallback = defaultActive === 'google' ? 'openai' : 'google';

  if (domain === 'tutor') {
    const [activeSnap, settingsSnap] = await Promise.all([
      db.doc('tutor_ai/model_config/items/active_provider').get().catch(() => null),
      db.doc('tutor_ai/model_config/items/settings').get().catch(() => null),
    ]);
    const activeData = activeSnap && activeSnap.exists ? (activeSnap.data() || {}) : {};
    const settingsData = settingsSnap && settingsSnap.exists ? (settingsSnap.data() || {}) : {};

    const providerId = normalizeProviderId(activeData.provider || settingsData.active_provider || defaultActive, defaultActive);
    const fallbackProvider = normalizeProviderId(
      activeData.fallback_provider || settingsData.fallback_provider || (providerId === 'google' ? 'openai' : 'google'),
      defaultFallback
    );

    const provSnap = await db.doc(`tutor_ai/ai_providers/items/${providerId}`).get().catch(() => null);
    const provData = provSnap && provSnap.exists ? (provSnap.data() || {}) : {};
    const defMeta = PROVIDER_DEFAULTS[providerId] || PROVIDER_DEFAULTS.openai;

    const apiKey = await resolveLlmApiKey(providerId, provData.apiKey || provData.api_key);
    const value = {
      domain: 'tutor',
      providerId,
      provider: providerId,
      fallbackProvider,
      autoFailover: settingsData.auto_failover !== false,
      apiKey,
      apiBase: provData.apiBase || provData.base_url || defMeta.apiBase,
      model: String(provData.model || settingsData.model || defMeta.model).trim(),
      temperature: Number.isFinite(Number(provData.temperature ?? settingsData.temperature))
        ? Number(provData.temperature ?? settingsData.temperature)
        : 0.5,
      maxTokens: Number.isFinite(Number(provData.maxTokens ?? provData.max_tokens ?? settingsData.max_tokens))
        ? Number(provData.maxTokens ?? provData.max_tokens ?? settingsData.max_tokens)
        : 2400,
      extraHeaders: provData.extra_headers || provData.extraHeaders || undefined,
      enableResponseCache: settingsData.enable_response_cache !== false,
      enableGuidedOutline: settingsData.enable_guided_outline !== false,
      enableNoteUpload: settingsData.enable_note_upload !== false,
      enableHomeworkOcr: settingsData.enable_homework_ocr !== false,
      enableProgressCoach: settingsData.enable_progress_coach !== false,
    };
    _domainConfigCache.set(domain, { ts: now, value });
    return value;
  }

  if (domain === 'exam_prep') {
    const [cfgSnap, settingsSnap] = await Promise.all([
      db.doc('exam_prep/config').get().catch(() => null),
      db.doc('exam_prep/ai_settings').get().catch(() => null),
    ]);
    const cfgData = cfgSnap && cfgSnap.exists ? (cfgSnap.data() || {}) : {};
    const settingsData = settingsSnap && settingsSnap.exists ? (settingsSnap.data() || {}) : {};

    const providerId = normalizeProviderId(cfgData.active_provider || defaultActive, defaultActive);
    const fallbackProvider = normalizeProviderId(
      cfgData.fallback_provider || settingsData.fallback_provider || (providerId === 'google' ? 'openai' : 'google'),
      defaultFallback
    );

    const provSnap = await db.doc(`exam_prep/ai_providers/items/${providerId}`).get().catch(() => null);
    const provData = provSnap && provSnap.exists ? (provSnap.data() || {}) : {};
    const defMeta = PROVIDER_DEFAULTS[providerId] || PROVIDER_DEFAULTS.openai;

    const pdfProvider = normalizeProviderId(
      settingsData.pdf_extraction_provider || cfgData.pdf_extraction_provider || providerId,
      providerId
    );
    const pdfDefMeta = PROVIDER_DEFAULTS[pdfProvider] || PROVIDER_DEFAULTS.openai;
    const pdfModel = String(
      settingsData.pdf_extraction_model || cfgData.pdf_extraction_model || pdfDefMeta.model
    ).trim();

    const apiKey = await resolveLlmApiKey(providerId, provData.apiKey || provData.api_key);
    const pdfApiKey = await resolveLlmApiKey(pdfProvider);

    const value = {
      domain: 'exam_prep',
      providerId,
      provider: providerId,
      fallbackProvider,
      autoFailover: settingsData.auto_failover !== false,
      apiKey,
      apiBase: provData.apiBase || provData.base_url || defMeta.apiBase,
      model: String(provData.model || cfgData.model || defMeta.model).trim(),
      temperature: Number.isFinite(Number(provData.temperature ?? settingsData.temperature))
        ? Number(provData.temperature ?? settingsData.temperature)
        : 0.4,
      maxTokens: Number.isFinite(Number(provData.maxTokens ?? provData.max_tokens ?? settingsData.max_tokens))
        ? Number(provData.maxTokens ?? provData.max_tokens ?? settingsData.max_tokens)
        : 2800,
      extraHeaders: provData.extra_headers || provData.extraHeaders || undefined,
      pdfExtractionProvider: pdfProvider,
      pdfExtractionModel: pdfModel,
      pdfExtractionApiKey: pdfApiKey,
      pdfExtractionApiBase: pdfDefMeta.apiBase,
      theoryGradingStrictness: String(settingsData.theory_grading_strictness || 'standard'),
      enableHints: settingsData.enable_hints !== false,
      enableEli10: settingsData.enable_eli10 !== false,
      enableDiagnosis: settingsData.enable_diagnosis !== false,
      enableCustomMock: settingsData.enable_custom_mock !== false,
    };
    _domainConfigCache.set(domain, { ts: now, value });
    return value;
  }

  // Domain: syllabus
  const cfgSnap = await db.doc('syllabus_ai/config').get().catch(() => null);
  const data = cfgSnap && cfgSnap.exists ? (cfgSnap.data() || {}) : {};
  const general = data.general || data;
  const providerId = normalizeProviderId(general.active_provider || defaultActive, defaultActive);
  const defMeta = PROVIDER_DEFAULTS[providerId] || PROVIDER_DEFAULTS.google;
  const apiKey = await resolveLlmApiKey(providerId, general.api_key || data.apiKey);

  const value = {
    domain: 'syllabus',
    providerId,
    provider: providerId,
    fallbackProvider: providerId === 'google' ? 'openai' : 'google',
    autoFailover: true,
    apiKey,
    apiBase: general.api_base || defMeta.apiBase,
    model: String(general.model || defMeta.model).trim(),
    temperature: Number.isFinite(Number(general.temperature)) ? Number(general.temperature) : 0.5,
    maxTokens: Number.isFinite(Number(general.max_tokens)) ? Number(general.max_tokens) : 3500,
  };
  _domainConfigCache.set(domain, { ts: now, value });
  return value;
}

async function getDomainPrompt(domain, promptId, fallbackTemplate = '') {
  const cacheKey = `${domain}::${promptId}`;
  const now = Date.now();
  const hit = _promptCache.get(cacheKey);
  if (hit && now - hit.ts < CACHE_TTL_MS) {
    return hit.value;
  }

  const db = admin.firestore();
  let resolved = '';
  try {
    if (domain === 'tutor') {
      const snap = await db.doc(`tutor_ai/ai_prompts/items/${promptId}`).get();
      if (snap.exists) {
        resolved = String(snap.data()?.content || snap.data()?.template || '').trim();
      }
      if (!resolved && promptId === 'topic_tutor_prompt') {
        const sylSnap = await db.doc('syllabus_ai/config').get();
        if (sylSnap.exists) {
          const sd = sylSnap.data() || {};
          resolved = String(
            sd.prompt_templates?.topic_tutor_prompt || sd.topic_tutor_prompt || ''
          ).trim();
        }
      }
    } else if (domain === 'exam_prep') {
      const snap = await db.doc(`exam_prep/system_prompts/items/${promptId}`).get();
      if (snap.exists) {
        resolved = String(snap.data()?.template || snap.data()?.content || '').trim();
      }
      if (!resolved) {
        const legacySnap = await db.doc(`app_prompts/${promptId}`).get();
        if (legacySnap.exists) {
          resolved = String(legacySnap.data()?.template || legacySnap.data()?.content || '').trim();
        }
      }
    }
  } catch (e) {
    console.warn(`[UnifiedAiRouter] Prompt lookup warning (${cacheKey}):`, e.message);
  }

  if (!resolved) {
    resolved =
      fallbackTemplate ||
      (domain === 'tutor' ? DEFAULT_TUTOR_PROMPTS[promptId] : DEFAULT_EXAM_PROMPTS[promptId]) ||
      '';
  }

  _promptCache.set(cacheKey, { ts: now, value: resolved });
  return resolved;
}

/**
 * Executes an LLM call for a given domain ('tutor' | 'exam_prep' | 'syllabus')
 * with automatic failover to the configured secondary provider and telemetry logging.
 */
async function callDomainLLM(domain, messages, overrides = {}) {
  const { callLLMGeneric } = require('./aiHandler');
  const cfg = await loadDomainAiConfig(domain);
  const statuses = await resolveAllSecretStatuses(false);

  const buildCandidate = async (provId, isPrimary) => {
    const norm = normalizeProviderId(provId, 'openai');
    const defMeta = PROVIDER_DEFAULTS[norm] || PROVIDER_DEFAULTS.openai;
    const key = isPrimary && cfg.apiKey ? cfg.apiKey : (statuses[norm]?.key || '');
    const model = isPrimary
      ? (overrides.model || cfg.model || defMeta.model)
      : defMeta.model;
    const apiBase = isPrimary ? (cfg.apiBase || defMeta.apiBase) : defMeta.apiBase;
    return {
      providerId: norm,
      apiKey: key,
      apiBase,
      model,
      temperature: overrides.temperature ?? cfg.temperature ?? 0.5,
      maxTokens: overrides.maxTokens ?? cfg.maxTokens ?? 2400,
      extraHeaders: isPrimary ? cfg.extraHeaders : undefined,
    };
  };

  const primaryPid = overrides.providerId ? normalizeProviderId(overrides.providerId) : cfg.providerId;
  const candidateOrder = [primaryPid];
  if (cfg.autoFailover !== false) {
    if (cfg.fallbackProvider && !candidateOrder.includes(cfg.fallbackProvider)) {
      candidateOrder.push(cfg.fallbackProvider);
    }
    for (const safety of ['google', 'openai']) {
      if (!candidateOrder.includes(safety) && statuses[safety]?.configured) {
        candidateOrder.push(safety);
      }
    }
  }

  const errors = [];
  for (let i = 0; i < candidateOrder.length; i++) {
    const pid = candidateOrder[i];
    const cand = await buildCandidate(pid, i === 0 && !overrides.providerId);
    if (!cand.apiKey) {
      errors.push(`${pid}: missing API key`);
      continue;
    }
    const t0 = Date.now();
    try {
      const output = await callLLMGeneric(cand, messages, {
        model: cand.model,
        temperature: cand.temperature,
        maxTokens: cand.maxTokens,
        jsonMode: overrides.jsonMode,
      });

      if (i > 0 || overrides.logSuccess) {
        admin.firestore().collection('ai_logs').add({
          domain,
          function: overrides.callerName || domain,
          step: i > 0 ? 'llm_failover' : 'llm_ok',
          provider: cand.providerId,
          model: cand.model,
          from: i > 0 ? candidateOrder[0] : null,
          to: i > 0 ? cand.providerId : null,
          latencyMs: Date.now() - t0,
          reason: i > 0 ? errors.join(' | ').slice(0, 240) : null,
          timestamp: new Date().toISOString(),
        }).catch(() => {});
      }

      return output;
    } catch (err) {
      errors.push(`${pid} (${cand.model}): ${err.message}`);
    }
  }

  admin.firestore().collection('ai_logs').add({
    domain,
    function: overrides.callerName || domain,
    step: 'llm_error',
    provider: primaryPid,
    error: errors.join(' | ').slice(0, 350),
    timestamp: new Date().toISOString(),
  }).catch(() => {});

  throw new Error(`AI generation failed across configured providers (${errors.join('; ')})`);
}

module.exports = {
  PROVIDER_DEFAULTS,
  DEFAULT_TUTOR_PROMPTS,
  DEFAULT_EXAM_PROMPTS,
  clearUnifiedAiCaches,
  normalizeProviderId,
  maskApiKey,
  loadVaultSecrets,
  resolveAllSecretStatuses,
  resolveLlmApiKey,
  loadDomainAiConfig,
  getDomainPrompt,
  callDomainLLM,
};
