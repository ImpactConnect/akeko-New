const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const admin = require('firebase-admin');
const { callLLMGeneric } = require('./utils/aiHandler');
const {
  PROVIDER_DEFAULTS,
  DEFAULT_TUTOR_PROMPTS,
  DEFAULT_EXAM_PROMPTS,
  clearUnifiedAiCaches,
  normalizeProviderId,
  resolveAllSecretStatuses,
  loadDomainAiConfig,
  getDomainPrompt,
} = require('./utils/unifiedAiRouter');
const {
  clearVisualConfigCache,
  normalizeVisualProvider,
  normalizeDiagramStrategy,
  loadVisualAiConfig,
  generateEducationalImageBuffer,
} = require('./utils/visualModelRouter');

const OPENAI_API_KEY = defineSecret('OPENAI_API_KEY');
const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');

const DEFAULT_SUBJECTS = [
  'English Language',
  'Mathematics',
  'Further Mathematics',
  'Biology',
  'Chemistry',
  'Physics',
  'Agricultural Science',
  'Economics',
  'Government',
  'Literature in English',
  'Civic Education',
  'Commerce',
  'Financial Accounting',
  'Geography',
  'Computer Studies',
  'Data Processing',
  'History',
  'CRS',
  'IRS',
];

const DEFAULT_CREDITS = {
  tutor_chat: 1,
  tutor_visual_illustration: 3,
  voice_tutor_session: 2,
  note_summarize: 2,
  exam_hint: 1,
  exam_evaluate: 1,
  exam_teach: 1,
  exam_analyze_results: 2,
  theory_evaluate: 3,
};

async function assertAdminCaller(request) {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign in as an Admin to manage AI platform settings.');
  }
  const uid = request.auth.uid;
  const token = request.auth.token || {};
  if (token.admin === true || token.role === 'admin' || token.role === 'super_admin') {
    return uid;
  }
  const db = admin.firestore();
  const [userSnap, adminSnap] = await Promise.all([
    db.doc(`users/${uid}`).get(),
    db.doc(`admins/${uid}`).get(),
  ]);
  const role = String(userSnap.exists ? (userSnap.data()?.role || '') : '').toLowerCase();
  if (adminSnap.exists || ['admin', 'super_admin', 'superadmin', 'owner'].includes(role)) {
    return uid;
  }
  throw new HttpsError('permission-denied', 'Admin privileges are required.');
}

async function persistVaultSecrets(batch, db, secretsObj, adminUid) {
  if (!secretsObj || typeof secretsObj !== 'object') return;
  const fieldMap = {
    google: 'gemini_api_key',
    gemini: 'gemini_api_key',
    openai: 'openai_api_key',
    deepseek: 'deepseek_api_key',
    openrouter: 'openrouter_api_key',
    natlas: 'natlas_api_key',
    spitch: 'spitch_api_key',
    jalingo: 'jalingo_api_key',
  };
  const updates = {};
  for (const [k, vaultField] of Object.entries(fieldMap)) {
    const val = typeof secretsObj[k] === 'string' ? secretsObj[k].trim() : '';
    if (val === '__CLEAR__') {
      updates[vaultField] = admin.firestore.FieldValue.delete();
    } else if (val && !val.includes('••••') && val !== 'ENV_VAR_REFERENCE') {
      updates[vaultField] = val;
    }
  }
  if (Object.keys(updates).length > 0) {
    updates.updatedBy = adminUid;
    updates.updatedAt = admin.firestore.FieldValue.serverTimestamp();
    batch.set(db.doc('tutor_ai_secrets/provider_keys'), updates, { merge: true });
  }
}

exports.manageAiPlatformConfig = onCall({
  timeoutSeconds: 90,
  memory: '256MiB',
  secrets: [OPENAI_API_KEY, GEMINI_API_KEY],
}, async (request) => {
  const adminUid = await assertAdminCaller(request);
  const data = request.data || {};
  const action = String(data.action || 'getPlatformAiConfig');
  const db = admin.firestore();

  // ── 1. GET FULL TUTOR + EXAM PREP + VECTOR + CREDIT + VAULT SNAPSHOT ─────
  if (action === 'getPlatformAiConfig') {
    const [
      tutorConfig,
      visualConfig,
      examConfig,
      secretStatuses,
      subjectsSnap,
      creditsSnap,
      vectorSnap,
      backfillSnap,
      logsSnap,
    ] = await Promise.all([
      loadDomainAiConfig('tutor', true),
      loadVisualAiConfig(true),
      loadDomainAiConfig('exam_prep', true),
      resolveAllSecretStatuses(true),
      db.doc('app_config/tutor_subjects').get().catch(() => null),
      db.doc('app_config/credit_costs').get().catch(() => null),
      db.doc('app_config/vector_settings').get().catch(() => null),
      db.doc('scheduler_state/vectorBackfill').get().catch(() => null),
      db.collection('ai_logs').orderBy('timestamp', 'desc').limit(60).get().catch(() =>
        db.collection('ai_logs').limit(60).get().catch(() => null)
      ),
    ]);

    const tutorPrompts = {};
    await Promise.all(
      Object.keys(DEFAULT_TUTOR_PROMPTS).map(async (pid) => {
        tutorPrompts[pid] = await getDomainPrompt('tutor', pid);
      })
    );

    const examPrompts = {};
    await Promise.all(
      Object.keys(DEFAULT_EXAM_PROMPTS).map(async (pid) => {
        examPrompts[pid] = await getDomainPrompt('exam_prep', pid);
      })
    );

    const subjects =
      subjectsSnap && subjectsSnap.exists && Array.isArray(subjectsSnap.data()?.subjects)
        ? subjectsSnap.data().subjects
        : DEFAULT_SUBJECTS;

    const rawCredits = creditsSnap && creditsSnap.exists ? (creditsSnap.data() || {}) : {};
    const creditCosts = { ...DEFAULT_CREDITS };
    for (const k of Object.keys(DEFAULT_CREDITS)) {
      if (Number.isFinite(Number(rawCredits[k]))) creditCosts[k] = Number(rawCredits[k]);
    }

    const rawVec = vectorSnap && vectorSnap.exists ? (vectorSnap.data() || {}) : {};
    const vectorSettings = {
      mode: ['legacy', 'shadow', 'firestore_native'].includes(rawVec.mode) ? rawVec.mode : 'shadow',
      default_limit: Number.isFinite(Number(rawVec.default_limit)) ? Number(rawVec.default_limit) : 5,
      fallback_on_error: rawVec.fallback_on_error !== false,
    };

    const backfillState = backfillSnap && backfillSnap.exists ? (backfillSnap.data() || {}) : {};

    const logs = [];
    let tutorErrors = 0;
    let examErrors = 0;
    let failovers = 0;
    if (logsSnap) {
      logsSnap.forEach((doc) => {
        const d = doc.data() || {};
        logs.push({ id: doc.id, ...d });
        const fn = String(d.function || d.domain || '').toLowerCase();
        const isErr = Boolean(d.error) || String(d.step || '').includes('error');
        if (String(d.step || '').includes('failover')) failovers++;
        if (isErr && (fn.includes('tutor') || d.domain === 'tutor')) tutorErrors++;
        if (isErr && (fn.includes('exam') || fn.includes('theory') || d.domain === 'exam_prep')) examErrors++;
      });
      logs.sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')));
    }

    const maskedSecrets = {};
    for (const [k, info] of Object.entries(secretStatuses)) {
      maskedSecrets[k] = {
        configured: info.configured,
        source: info.source,
        masked: info.masked,
      };
    }

    // Remove raw apiKey fields before returning to Admin client
    const safeTutorConfig = { ...tutorConfig };
    delete safeTutorConfig.apiKey;
    const safeExamConfig = { ...examConfig };
    delete safeExamConfig.apiKey;
    delete safeExamConfig.pdfExtractionApiKey;

    return {
      ok: true,
      tutorConfig: safeTutorConfig,
      visualConfig,
      tutorPrompts,
      tutorSubjects: subjects,
      examConfig: safeExamConfig,
      examPrompts,
      vectorSettings,
      backfillState,
      creditCosts,
      secretStatus: maskedSecrets,
      telemetry: {
        tutorErrors,
        examErrors,
        failovers,
        recentLogs: logs.slice(0, 25),
      },
    };
  }

  // ── 2. SAVE CORE TUTOR AI CONFIG, PROMPTS, SUBJECTS & CREDITS ────────────
  if (action === 'saveTutorAiConfig') {
    const cfg = data.config || {};
    const prompts = data.prompts || {};
    const subjects = Array.isArray(data.subjects) ? data.subjects.map((s) => String(s).trim()).filter(Boolean) : null;
    const credits = data.creditCosts || {};

    const providerId = normalizeProviderId(cfg.providerId || cfg.provider || 'google', 'google');
    const fallbackProvider = normalizeProviderId(
      cfg.fallbackProvider || (providerId === 'google' ? 'openai' : 'google'),
      'openai'
    );
    const defMeta = PROVIDER_DEFAULTS[providerId] || PROVIDER_DEFAULTS.google;
    const model = String(cfg.model || defMeta.model).trim();
    const temperature = Math.max(0, Math.min(1.2, Number(cfg.temperature ?? 0.5)));
    const maxTokens = Math.max(256, Math.min(8192, Number(cfg.maxTokens ?? 2400)));

    const batch = db.batch();

    batch.set(db.doc('tutor_ai/model_config/items/active_provider'), {
      provider: providerId,
      fallback_provider: fallbackProvider,
      updatedBy: adminUid,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });

    batch.set(db.doc('tutor_ai/model_config/items/settings'), {
      active_provider: providerId,
      fallback_provider: fallbackProvider,
      auto_failover: cfg.autoFailover !== false,
      model,
      temperature,
      max_tokens: maxTokens,
      enable_response_cache: cfg.enableResponseCache !== false,
      enable_guided_outline: cfg.enableGuidedOutline !== false,
      enable_note_upload: cfg.enableNoteUpload !== false,
      enable_homework_ocr: cfg.enableHomeworkOcr !== false,
      enable_progress_coach: cfg.enableProgressCoach !== false,
      updatedBy: adminUid,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });

    batch.set(db.doc(`tutor_ai/ai_providers/items/${providerId}`), {
      id: providerId,
      provider: providerId,
      model,
      temperature,
      maxTokens,
      max_tokens: maxTokens,
      apiBase: cfg.apiBase || defMeta.apiBase || null,
      apiKey: 'ENV_VAR_REFERENCE',
      api_key: 'ENV_VAR_REFERENCE',
      updatedBy: adminUid,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });

    for (const [pid, text] of Object.entries(prompts)) {
      if (typeof text === 'string' && text.trim().length > 10) {
        batch.set(db.doc(`tutor_ai/ai_prompts/items/${pid}`), {
          id: pid,
          content: text.trim(),
          template: text.trim(),
          updatedBy: adminUid,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true });
      }
    }

    if (subjects && subjects.length > 0) {
      batch.set(db.doc('app_config/tutor_subjects'), {
        subjects,
        updatedBy: adminUid,
        updated_at: admin.firestore.FieldValue.serverTimestamp(),
      }, { merge: true });
    }

    const creditUpdates = {};
    for (const k of ['tutor_chat', 'note_summarize', 'tutor_visual_illustration', 'voice_tutor_session']) {
      if (Number.isFinite(Number(credits[k]))) {
        creditUpdates[k] = Math.max(0, Math.min(50, Number(credits[k])));
      }
    }
    if (Object.keys(creditUpdates).length > 0) {
      creditUpdates.updated_at = admin.firestore.FieldValue.serverTimestamp();
      batch.set(db.doc('app_config/credit_costs'), creditUpdates, { merge: true });
    }

    // Save Dedicated Visual / Diagram Model Config (Admin chooses provider + model freely)
    if (data.visualConfig && typeof data.visualConfig === 'object') {
      const vc = data.visualConfig;
      const visProvider = normalizeVisualProvider(vc.provider || 'google', false);
      const visFallbackProvider = normalizeVisualProvider(vc.fallbackProvider || 'none', true);
      const visModel = String(vc.model || '').trim();
      const visFallbackModel = String(vc.fallbackModel || '').trim();
      const visEnabled = vc.enabled !== false;
      const visAutoFailover = vc.autoFailover !== false;
      const visStrategy = normalizeDiagramStrategy(vc.diagramStrategy || 'visual_model_first');
      const visAutoShowCached = vc.autoShowCached !== false;
      const visCreditCost = Math.max(
        0,
        Math.min(50, Number(vc.creditCost ?? creditUpdates.tutor_visual_illustration ?? 3))
      );
      const visProLimit = Math.max(1, Math.min(50, Number(vc.proDailyLimit ?? 8)));

      batch.set(db.doc('tutor_ai/model_config/items/visual_engine'), {
        enabled: visEnabled,
        provider: visProvider,
        model: visModel,
        fallbackProvider: visFallbackProvider,
        fallbackModel: visFallbackModel,
        autoFailover: visAutoFailover,
        diagramStrategy: visStrategy,
        autoShowCached: visAutoShowCached,
        creditCost: visCreditCost,
        proDailyLimit: visProLimit,
        updatedBy: adminUid,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      }, { merge: true });

      // Mirror non-secret flags to syllabus_ai/config & syllabus_ai/public_status for unified UI
      batch.set(db.doc('syllabus_ai/config'), {
        general: {
          tier2_visuals_enabled: visEnabled,
          visual_provider: visProvider,
          visual_model: visModel,
          visual_fallback_model: visFallbackModel,
          visual_illustration_credit_cost: visCreditCost,
          visual_pro_daily_limit: visProLimit,
        },
      }, { merge: true });
      batch.set(db.doc('syllabus_ai/public_status'), {
        tier2_visuals_enabled: visEnabled,
        visual_illustration_credit_cost: visCreditCost,
        visual_pro_daily_limit: visProLimit,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      }, { merge: true });
    }

    await persistVaultSecrets(batch, db, data.secrets, adminUid);
    await batch.commit();
    clearUnifiedAiCaches();
    clearVisualConfigCache();
    return { ok: true };
  }

  // ── 3. SAVE EXAM PREP AI CONFIG, PROMPTS, RAG VECTOR SETTINGS & CREDITS ──
  if (action === 'saveExamPrepAiConfig') {
    const cfg = data.config || {};
    const prompts = data.prompts || {};
    const vec = data.vectorSettings || {};
    const credits = data.creditCosts || {};

    const providerId = normalizeProviderId(cfg.providerId || cfg.provider || 'google', 'google');
    const fallbackProvider = normalizeProviderId(
      cfg.fallbackProvider || (providerId === 'google' ? 'openai' : 'google'),
      'openai'
    );
    const defMeta = PROVIDER_DEFAULTS[providerId] || PROVIDER_DEFAULTS.google;
    const model = String(cfg.model || defMeta.model).trim();
    const temperature = Math.max(0, Math.min(1.2, Number(cfg.temperature ?? 0.4)));
    const maxTokens = Math.max(256, Math.min(16000, Number(cfg.maxTokens ?? 2800)));

    const pdfProvider = normalizeProviderId(cfg.pdfExtractionProvider || providerId, providerId);
    const pdfDefMeta = PROVIDER_DEFAULTS[pdfProvider] || PROVIDER_DEFAULTS.openai;
    const pdfModel = String(cfg.pdfExtractionModel || pdfDefMeta.model).trim();

    const batch = db.batch();

    batch.set(db.doc('exam_prep/config'), {
      active_provider: providerId,
      fallback_provider: fallbackProvider,
      model,
      pdf_extraction_provider: pdfProvider,
      pdf_extraction_model: pdfModel,
      updatedBy: adminUid,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });

    batch.set(db.doc('exam_prep/ai_settings'), {
      auto_failover: cfg.autoFailover !== false,
      temperature,
      max_tokens: maxTokens,
      pdf_extraction_provider: pdfProvider,
      pdf_extraction_model: pdfModel,
      theory_grading_strictness: String(cfg.theoryGradingStrictness || 'standard'),
      enable_hints: cfg.enableHints !== false,
      enable_eli10: cfg.enableEli10 !== false,
      enable_diagnosis: cfg.enableDiagnosis !== false,
      enable_custom_mock: cfg.enableCustomMock !== false,
      updatedBy: adminUid,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });

    batch.set(db.doc(`exam_prep/ai_providers/items/${providerId}`), {
      id: providerId,
      provider: providerId,
      model,
      temperature,
      maxTokens,
      max_tokens: maxTokens,
      apiBase: cfg.apiBase || defMeta.apiBase || null,
      apiKey: 'ENV_VAR_REFERENCE',
      api_key: 'ENV_VAR_REFERENCE',
      updatedBy: adminUid,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });

    batch.set(db.doc('exam_prep/public_status'), {
      enable_hints: cfg.enableHints !== false,
      enable_eli10: cfg.enableEli10 !== false,
      enable_diagnosis: cfg.enableDiagnosis !== false,
      enable_custom_mock: cfg.enableCustomMock !== false,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });

    for (const [pid, text] of Object.entries(prompts)) {
      if (typeof text === 'string' && text.trim().length > 10) {
        batch.set(db.doc(`exam_prep/system_prompts/items/${pid}`), {
          id: pid,
          template: text.trim(),
          content: text.trim(),
          updatedBy: adminUid,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true });
      }
    }

    if (vec && typeof vec === 'object' && Object.keys(vec).length > 0) {
      batch.set(db.doc('app_config/vector_settings'), {
        mode: ['legacy', 'shadow', 'firestore_native'].includes(vec.mode) ? vec.mode : 'shadow',
        default_limit: Math.max(1, Math.min(20, Number(vec.default_limit ?? 5))),
        fallback_on_error: vec.fallback_on_error !== false,
        updatedBy: adminUid,
        updated_at: admin.firestore.FieldValue.serverTimestamp(),
      }, { merge: true });
    }

    const creditUpdates = {};
    for (const k of ['exam_hint', 'exam_evaluate', 'exam_teach', 'exam_analyze_results', 'theory_evaluate']) {
      if (Number.isFinite(Number(credits[k]))) {
        creditUpdates[k] = Math.max(0, Math.min(50, Number(credits[k])));
      }
    }
    if (Object.keys(creditUpdates).length > 0) {
      creditUpdates.updated_at = admin.firestore.FieldValue.serverTimestamp();
      batch.set(db.doc('app_config/credit_costs'), creditUpdates, { merge: true });
    }

    await persistVaultSecrets(batch, db, data.secrets, adminUid);
    await batch.commit();
    clearUnifiedAiCaches();
    return { ok: true };
  }

  // ── 4. SAVE SYLLABUS PUBLIC STATUS + ROTATE VAULT KEY SAFELY ─────────────
  if (action === 'saveSyllabusSecuritySync') {
    const pub = data.publicStatus || {};
    const batch = db.batch();
    batch.set(db.doc('syllabus_ai/public_status'), {
      ...pub,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
    // Scrub any legacy plaintext api_key from syllabus_ai/config & syllabus_ai/general
    batch.set(db.doc('syllabus_ai/config'), {
      api_key: admin.firestore.FieldValue.delete(),
      apiKey: admin.firestore.FieldValue.delete(),
      general: { api_key: admin.firestore.FieldValue.delete() },
    }, { merge: true });
    batch.set(db.doc('syllabus_ai/general'), {
      api_key: admin.firestore.FieldValue.delete(),
      apiKey: admin.firestore.FieldValue.delete(),
    }, { merge: true });

    await persistVaultSecrets(batch, db, data.secrets, adminUid);
    await batch.commit();
    clearUnifiedAiCaches();
    return { ok: true };
  }

  // ── 5. LIVE PROMPT & PROVIDER PLAYGROUND TEST BENCH ──────────────────────
  if (action === 'testAiPrompt') {
    const providerId = normalizeProviderId(data.providerId || 'google', 'google');
    const defMeta = PROVIDER_DEFAULTS[providerId] || PROVIDER_DEFAULTS.google;
    const model = String(data.model || defMeta.model).trim();
    const temperature = Number.isFinite(Number(data.temperature)) ? Number(data.temperature) : 0.4;
    const maxTokens = Math.min(1200, Math.max(120, Number(data.maxTokens || 500)));
    const systemPrompt = String(data.systemPrompt || 'You are Akeko+ AI academic assistant.').trim();
    const userPrompt = String(data.userPrompt || 'Explain photosynthesis briefly for an SS2 Biology student.').trim();

    const statuses = await resolveAllSecretStatuses(true);
    const apiKey = statuses[providerId]?.key || '';
    if (!apiKey) {
      return {
        ok: false,
        latencyMs: 0,
        providerUsed: providerId,
        modelUsed: model,
        output: `Missing API key for ${providerId.toUpperCase()}. Add it in the Server API Key Vault first.`,
      };
    }

    const t0 = Date.now();
    try {
      const output = await callLLMGeneric({
        providerId,
        apiKey,
        apiBase: defMeta.apiBase,
        model,
        temperature,
        maxTokens,
      }, [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ]);
      return {
        ok: true,
        latencyMs: Date.now() - t0,
        providerUsed: providerId,
        modelUsed: model,
        output: String(output || '').trim(),
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - t0,
        providerUsed: providerId,
        modelUsed: model,
        output: err.message || 'Provider test failed',
      };
    }
  }

  // ── 6. LIVE VISUAL / DIAGRAM MODEL TEST BENCH ────────────────────────────
  if (action === 'testVisualModel') {
    const provider = normalizeVisualProvider(data.provider || 'google', false);
    const model = String(data.model || '').trim();
    const prompt = String(
      data.prompt ||
        'Clean textbook Venn diagram of Set D: draw one large labeled blue oval "Set D" clearly enclosing three neatly spaced colored badges inside it labeled "red", "blue", and "green", and place one badge labeled "yellow" clearly OUTSIDE the oval.'
    ).trim();

    if (!model) {
      return {
        ok: false,
        latencyMs: 0,
        providerUsed: provider,
        error: 'Enter a Visual/Diagram model identifier before running a live test.',
      };
    }

    const t0 = Date.now();
    try {
      const result = await generateEducationalImageBuffer(prompt, {
        provider,
        model,
        fallbackProvider: 'none',
        fallbackModel: '',
        autoFailover: false,
      });
      return {
        ok: true,
        latencyMs: Date.now() - t0,
        providerUsed: result.providerUsed,
        mimeType: result.mimeType || 'image/png',
        imageBase64: result.buffer.toString('base64'),
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - t0,
        providerUsed: `${provider}:${model}`,
        error: err.message || 'Visual model test failed.',
      };
    }
  }

  // ── 7. CLEAR TUTOR RESPONSE CACHE ────────────────────────────────────────
  if (action === 'clearTutorCache') {
    const snap = await db.collection('tutor_cache').limit(200).get();
    if (snap.empty) return { ok: true, deleted: 0 };
    const batch = db.batch();
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    return { ok: true, deleted: snap.size };
  }

  throw new HttpsError('invalid-argument', `Unsupported action: ${action}`);
});
