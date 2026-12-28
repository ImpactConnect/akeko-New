/**
 * Akeko+ Dedicated Visual & Diagram Model Router
 *
 * Allows Admins to choose ANY visual/diagram provider (Google Gemini/Imagen,
 * OpenAI Images, or OpenRouter Multimodal) and ANY model identifier without
 * hardcoding a locked model. Used by both Guided Tutor and Syllabus Study.
 */

const path = require('path');
const admin = require('firebase-admin');
const { resolveAllSecretStatuses } = require('./unifiedAiRouter');
const { fetchOpenAccessAtlasImage, matchOpenAccessAtlasEntry } = require('./openAccessDiagramAtlas');

const VISUAL_PROVIDER_FALLBACK_MODELS = {
  google: 'gemini-2.5-flash-image',
  openai: 'gpt-image-2.5-flare',
  openrouter: 'google/gemini-2.5-flash-image',
};

function getFetch() {
  return require('node-fetch');
}

const CACHE_TTL_MS = 60 * 1000;
let _visualCfgCache = null;
let _visualCfgCacheAt = 0;

function clearVisualConfigCache() {
  _visualCfgCache = null;
  _visualCfgCacheAt = 0;
}

function normalizeVisualProvider(raw, allowNone = false) {
  const clean = String(raw || '').toLowerCase().trim();
  if (allowNone && (clean === 'none' || clean === '' || clean === 'off')) return 'none';
  if (clean === 'google' || clean === 'gemini' || clean === 'imagen') return 'google';
  if (clean === 'openai') return 'openai';
  if (clean === 'openrouter') return 'openrouter';
  if (clean === 'auto') return 'auto';
  return allowNone ? 'none' : 'google';
}

function normalizeDiagramStrategy(raw) {
  const clean = String(raw || '').toLowerCase().trim();
  if (clean === 'visual_model_first' || clean === 'hybrid' || clean === 'svg_only') {
    return clean;
  }
  return 'visual_model_first';
}

function normalizeDiagramMode(raw) {
  const clean = String(raw || '').toLowerCase().trim();
  if (clean === 'off' || clean === 'none' || clean === 'text_only') return 'off';
  if (clean === 'expand_on_view' || clean === 'ask') return 'expand_on_view';
  return 'auto_expand';
}

/**
 * Splits markdown into logical top-level blocks (preserving fenced code blocks)
 * so we can compute a mobile-safe `afterBlockIndex` for inline diagram placement
 * without injecting raw sentinel tokens into `content`.
 */
function splitMarkdownBlocks(markdown) {
  const lines = String(markdown || '').replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let buf = [];
  let inFence = false;

  const flush = () => {
    const joined = buf.join('\n').trim();
    if (joined) blocks.push(joined);
    buf = [];
  };

  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      buf.push(line);
      continue;
    }
    if (!inFence && line.trim() === '') {
      flush();
    } else {
      buf.push(line);
    }
  }
  flush();
  return blocks;
}

/**
 * Computes the inline block anchor where the expandable diagram bar should sit
 * inside the response (0-based block index after which the diagram renders).
 * If the marker was at the very end (or synthesized), places it right before
 * "Common Exam Traps" or "Closing Note" so the diagram sits inside the lesson body.
 */
function computeVisualPlacement(cleanReply, rawTextBeforeMarker = null) {
  const blocks = splitMarkdownBlocks(cleanReply);
  if (blocks.length === 0) return { afterBlockIndex: 0 };

  if (typeof rawTextBeforeMarker === 'string') {
    const beforeBlocks = splitMarkdownBlocks(rawTextBeforeMarker);
    // If LLM placed marker meaningfully inside the lesson (not at the very end)
    if (beforeBlocks.length > 0 && beforeBlocks.length < blocks.length) {
      return { afterBlockIndex: beforeBlocks.length - 1 };
    }
  }

  // Place cleanly right before "Common Exam Traps" or "Closing Note"
  const trapIdx = blocks.findIndex((b) =>
    /(?:^|\n)\s*(?:#{1,4}\s*)?(?:\*\*)?(?:common\s+exam\s+traps|exam\s+traps|closing\s+note)\b/i.test(b)
  );
  if (trapIdx > 0) {
    return { afterBlockIndex: trapIdx - 1 };
  }

  return { afterBlockIndex: Math.max(0, blocks.length - 1) };
}

function slugifyConceptKey(subject, rawKey) {
  const cleanSubj = String(subject || 'general')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);
  const cleanKey = String(rawKey || 'illustration')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 52);
  if (!cleanKey) return `${cleanSubj || 'general'}_diagram`;
  if (cleanSubj && !cleanKey.startsWith(`${cleanSubj}_`)) {
    return `${cleanSubj}_${cleanKey}`.slice(0, 80);
  }
  return cleanKey.slice(0, 80);
}

/**
 * Extracts and strips ALL `<!--AKEKO_VISUAL:{...}-->` markers (up to 3 per response)
 * from an LLM reply while recording each diagram's exact inline `afterBlockIndex`.
 */
function extractAllSuggestedVisuals(rawReply, subject, maxVisuals = 3) {
  if (!rawReply || typeof rawReply !== 'string') {
    return { cleanReply: String(rawReply || ''), suggestedVisuals: [] };
  }

  const markerRegex = /<!--\s*AKEKO_VISUAL\s*:\s*(\{[\s\S]*?\})\s*-->/gi;
  const matches = [];
  let m;
  while ((m = markerRegex.exec(rawReply)) !== null) {
    matches.push({ full: m[0], jsonStr: m[1], index: m.index });
  }

  if (matches.length === 0) {
    return { cleanReply: rawReply, suggestedVisuals: [] };
  }

  // Build clean reply incrementally so each diagram's `beforeClean` reflects
  // the final clean Markdown (with earlier markers already removed).
  let cleanReply = '';
  let lastPos = 0;
  const parsedItems = [];
  const seenKeys = new Set();

  for (const item of matches) {
    cleanReply += rawReply.slice(lastPos, item.index);
    const cleanBefore = cleanReply;
    lastPos = item.index + item.full.length;

    if (parsedItems.length >= maxVisuals) continue;
    try {
      const obj = JSON.parse(item.jsonStr);
      const title = String(obj.title || '').trim();
      const prompt = String(obj.prompt || '').trim();
      const rawKey = String(obj.conceptKey || title).trim();
      if (!title || !prompt) continue;
      const conceptKey = slugifyConceptKey(subject, rawKey);
      if (seenKeys.has(conceptKey)) continue;
      seenKeys.add(conceptKey);
      parsedItems.push({
        conceptKey,
        title: title.slice(0, 90),
        prompt: prompt.slice(0, 950),
        rawBeforeMarker: cleanBefore,
      });
    } catch (_) {
      // Ignore malformed marker JSON
    }
  }
  cleanReply += rawReply.slice(lastPos);
  cleanReply = cleanReply.replace(/\n{3,}/g, '\n\n').trim();

  const suggestedVisuals = parsedItems.map(({ rawBeforeMarker, ...vis }) => ({
    ...vis,
    visualPlacement: computeVisualPlacement(cleanReply, rawBeforeMarker),
  }));

  return { cleanReply, suggestedVisuals };
}

/**
 * Backwards-compatible single-visual extractor.
 */
function extractSuggestedVisual(rawReply, subject) {
  const { cleanReply, suggestedVisuals } = extractAllSuggestedVisuals(rawReply, subject, 1);
  const first = suggestedVisuals[0] || null;
  if (!first) return { cleanReply, suggestedVisual: null, rawBeforeMarker: null };
  const { visualPlacement: _vp, ...rest } = first;
  return { cleanReply, suggestedVisual: rest, visualPlacement: first.visualPlacement };
}

/**
 * Loads the Admin-configured Visual / Diagram model settings from Firestore.
 * Primary doc: `tutor_ai/model_config/items/visual_engine`
 * Backwards-compatible fallbacks: `syllabus_ai/config` and `app_config/credit_costs`.
 */
async function loadVisualAiConfig(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && _visualCfgCache && now - _visualCfgCacheAt < CACHE_TTL_MS) {
    return _visualCfgCache;
  }

  const db = admin.firestore();
  const [visSnap, legacyVisSnap, sylSnap, costsSnap, statuses] = await Promise.all([
    db.doc('tutor_ai/model_config/items/visual_engine').get().catch(() => null),
    db.doc('tutor_ai/visual_settings').get().catch(() => null),
    db.doc('syllabus_ai/config').get().catch(() => null),
    db.doc('app_config/credit_costs').get().catch(() => null),
    resolveAllSecretStatuses(forceRefresh).catch(() => ({})),
  ]);

  const legacyVis = legacyVisSnap && legacyVisSnap.exists ? legacyVisSnap.data() || {} : {};
  const visData = {
    ...legacyVis,
    ...(visSnap && visSnap.exists ? visSnap.data() || {} : {}),
  };
  const sylData = sylSnap && sylSnap.exists ? sylSnap.data() || {} : {};
  const sylGen = sylData.general && typeof sylData.general === 'object' ? sylData.general : sylData;
  const costs = costsSnap && costsSnap.exists ? costsSnap.data() || {} : {};

  // Choose sensible default provider only if admin hasn't explicitly configured one yet
  const defaultProv = statuses.google?.configured
    ? 'google'
    : statuses.openai?.configured
      ? 'openai'
      : 'google';

  const rawProvider = visData.provider ?? sylGen.visual_provider ?? defaultProv;
  let provider = normalizeVisualProvider(rawProvider, false);
  if (provider === 'auto') {
    provider = defaultProv;
  }

  const rawFallbackProv =
    visData.fallbackProvider ??
    visData.fallback_provider ??
    (provider === 'google' ? 'openai' : 'google');
  const fallbackProvider = normalizeVisualProvider(rawFallbackProv, true);

  // Admin-configured model string (falls back to blank/provider default only when unset)
  const model = String(visData.model || sylGen.visual_model || '').trim();
  const fallbackModel = String(
    visData.fallbackModel || visData.fallback_model || sylGen.visual_fallback_model || ''
  ).trim();

  const enabled =
    visData.enabled !== undefined
      ? visData.enabled !== false
      : sylGen.tier2_visuals_enabled !== false;

  const autoFailover =
    visData.autoFailover !== undefined
      ? visData.autoFailover !== false
      : visData.auto_failover !== false;

  const diagramStrategy = normalizeDiagramStrategy(
    visData.diagramStrategy || visData.diagram_strategy || 'visual_model_first'
  );

  const autoShowCached =
    visData.autoShowCached !== undefined
      ? visData.autoShowCached !== false
      : visData.auto_show_cached !== false;

  const rawCost = Number(
    visData.creditCost ??
      visData.credit_cost ??
      sylGen.visual_illustration_credit_cost ??
      costs.tutor_visual_illustration ??
      3
  );
  const creditCost = Number.isFinite(rawCost) && rawCost >= 0 ? Math.round(rawCost) : 3;

  const rawProLimit = Number(
    visData.proDailyLimit ?? visData.pro_daily_limit ?? sylGen.visual_pro_daily_limit ?? 8
  );
  const proDailyLimit =
    Number.isFinite(rawProLimit) && rawProLimit >= 1 ? Math.round(rawProLimit) : 8;

  const config = {
    enabled,
    provider,
    model,
    fallbackProvider,
    fallbackModel,
    autoFailover,
    diagramStrategy,
    autoShowCached,
    creditCost,
    proDailyLimit,
  };

  _visualCfgCache = config;
  _visualCfgCacheAt = now;
  return config;
}

/**
 * Returns prompt instructions telling the text tutor how to handle diagrams
 * based on the Admin-selected `diagramStrategy` AND the student's session `diagramMode`.
 */
function buildVisualPromptDirective(visCfg, options = {}) {
  const strategy = visCfg?.diagramStrategy || 'visual_model_first';
  const enabled = visCfg?.enabled !== false;
  const diagramMode = normalizeDiagramMode(options.diagramMode);

  if (diagramMode === 'off') {
    return `VISUAL DIAGRAMS (DISABLED FOR THIS SESSION BY STUDENT PREFERENCE):
- The student chose Text & Tables Only mode for this session.
- NEVER write raw \`<svg>\`, \`\`\`diagram, \`\`\`svg, Markdown image links \`![...](...)\`, OR \`<!--AKEKO_VISUAL:...-->\` markers.
- Do NOT promise or say "Here is a diagram below". Instead, explain spatial/structural relationships clearly using structured Markdown tables, numbered pathways, and KaTeX equations.`;
  }

  if (!enabled || strategy === 'svg_only') {
    return `VISUAL DIAGRAMS & CHARTS:
- For numerical comparisons, trends, or distributions, include a fenced \`\`\`chart JSON block:
  {"type":"bar","title":"Chart Title","xLabel":"X Axis","yLabel":"Y Axis","data":[{"label":"Item 1","value":12},{"label":"Item 2","value":24}]}
- For simple conceptual diagrams, include ONE clean self-contained inline SVG inside a fenced \`\`\`diagram code block (viewBox="0 0 460 230", zero overlapping text, shapes clearly enclosing their labels).`;
  }

  if (strategy === 'hybrid') {
    return `VISUAL DIAGRAMS, CHARTS & DEDICATED ILLUSTRATION MODEL:
- NEVER write fake Markdown image tags like \`![Diagram](https://...)\`.
- For numerical data/graphs, use a fenced \`\`\`chart JSON block (type "bar" or "line").
- For ANY spatial, mathematical, scientific, or labeled diagram (Venn/set diagrams, geometry, physics circuits/optics, chemical apparatus/molecules, biology cells/anatomy, geography diagrams), DO NOT draw raw SVG — proactively place ONE hidden marker inline right where the diagram belongs in your explanation so Akeko+'s dedicated Visual Model renders an accurate textbook figure without waiting for the student to ask:
  <!--AKEKO_VISUAL:{"conceptKey":"short_snake_case_concept","title":"Clear Labeled Diagram Title","prompt":"Clean educational textbook diagram of ... Explicitly specify spatial relationships (what is inside vs outside, connected arrows, exact short English labels) on a clean white studio background."}-->`;
  }

  // Default: 'visual_model_first' (prevents inaccurate LLM-guessed SVG coordinates!)
  return `VISUAL DIAGRAMS, CHARTS & DEDICATED ILLUSTRATION MODEL (STRICT):
- NEVER write raw \`<svg>\`, \`\`\`diagram, or \`\`\`svg code blocks! Raw SVG coordinates guessed in text produce crude boxes and misaligned labels.
- NEVER write Markdown image tags like \`![Diagram](https://...)\` — you cannot host images and external URLs break into empty image icons.
- For numerical data, comparisons, or trends, use a fenced \`\`\`chart JSON block:
  {"type":"bar","title":"Chart Title","xLabel":"X Axis","yLabel":"Y Axis","data":[{"label":"Item 1","value":12},{"label":"Item 2","value":24}]}
- PROACTIVE CURRICULUM DIAGRAMS (MANDATORY — DO NOT WAIT FOR THE STUDENT TO ASK):
  Whenever you teach a concept where a textbook diagram makes the lesson complete (human/plant anatomy & organ systems, reproductive/digestive/circulatory/nervous/excretory systems, cells & organelles, mitosis/meiosis, sets & Venn diagrams, geometric figures & graphs, physics circuits/forces/ray optics/waves, chemical apparatus/titration/bonding/electrolysis, geography landforms/maps, engineering/CS architectures), ALWAYS proactively place 1 to 3 hidden markers inline right after you introduce each distinct structure or stage (and before your Common Exam Traps section) so Akeko+ renders crisp textbook figures directly inside the lesson (use 2–3 markers when comparing multiple structures or multi-stage processes, e.g. Male vs Female system, Mitosis vs Meiosis, Series vs Parallel circuits):
  <!--AKEKO_VISUAL:{"conceptKey":"short_snake_case_concept","title":"Short Labeled Diagram Title","prompt":"Clean, scientifically accurate high-school/university textbook illustration (e.g. labeled sagittal anatomical cross-section, geometric figure, or Venn diagram) with crisp pointer lines, clear legible English labels, exact spatial relationships, and a pure white background."}-->`;
}

/**
 * Strips legacy raw SVG / ```diagram blocks from past conversation history when
 * `visual_model_first` is active so the LLM never imitates old stick-figure SVGs
 * from earlier turns in an existing session.
 */
function stripHistoricalRawDiagrams(text, visCfg) {
  const s = String(text || '');
  if (!s || visCfg?.enabled === false || visCfg?.diagramStrategy !== 'visual_model_first') {
    return s;
  }
  return s
    .replace(/```\s*(?:diagram|svg)\b[\s\S]*?```/gi, '[Previous diagram rendered separately]')
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, '[Previous diagram rendered separately]')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, '[Previous diagram rendered separately]');
}

const EXPLICIT_DIAGRAM_REQUEST_RE =
  /\b(diagram|illustrat(?:e|ion)|draw\s+(?:a|me|the)?|sketch|label(?:ed|led)?\s+(?:diagram|figure|drawing|organ|structure|system)|visual\s+aid|cross[-\s]?section|picture\s+of|show\s+me\s+(?:a\s+)?(?:diagram|visual|picture|figure))\b/i;

const VISUALLY_ESSENTIAL_TOPIC_RE =
  /\b(reproductive\s+system|male\s+reproductive|female\s+reproductive|gametogenesis|spermatogenesis|oogenesis|fertiliz(?:ation|ed)|fertilis(?:ation|ed)|menstrual\s+cycle|embryonic|heart|circulatory|respiratory|digestive|excretory|kidney|nephron|nervous\s+system|neuron|reflex\s+arc|brain|eye\s+anatomy|human\s+eye|ear\s+anatomy|human\s+ear|skin\s+structure|skeleton|skeletal|cell\s+structure|plant\s+cell|animal\s+cell|mitosis|meiosis|photosynthesis|flower\s+structure|pollination|ecosystem|food\s+web|venn\s+diagram|elements\s+of\s+a\s+set|set\s+operations|sets\b|triangle|circle\s+theorem|geometry|trigonometry|coordinate\s+geometry|quadratic\s+graph|vectors?\b|electric\s+circuit|ohms?\s+law|ray\s+diagram|optics|lens|refraction|reflection|magnetic\s+field|electromagnet|wave\s+motion|free[-\s]?body|pulley|simple\s+machine|electrolysis|titration|distillation|atomic\s+structure|chemical\s+bonding|covalent|ionic\s+bond|molecular\s+geometry|organic\s+chemistry|benzene|hydrocarbon|tectonic|volcano|rock\s+cycle|water\s+cycle|river\s+profile|soil\s+profile|binary\s+tree|linked\s+list|network\s+topology|cpu\s+architecture)\b/i;

const TEACHING_ACTIONS_FOR_AUTO_VISUAL = new Set([
  'study_subtopic',
  'teach',
  'teach_step',
  'teach_subtopic',
]);

/**
 * Server-side visual enforcement:
 * 1. Extracts any `<!--AKEKO_VISUAL:{...}-->` marker cleanly and computes its inline `visualPlacement`.
 * 2. When `diagramMode === 'off'`, strips any forbidden visuals/markers and returns `suggestedVisual: null`.
 * 3. When `visual_model_first` is active, strictly strips any disobedient raw
 *    ` ```diagram ` / ` ```svg ` / `<svg>` blocks AND hallucinated Markdown image
 *    tags `![alt](url)` so students NEVER see stick-figure SVGs or broken icons.
 * 4. Automatically synthesizes `suggestedVisual` if:
 *    - a forbidden SVG/fake image was stripped, OR
 *    - the student explicitly requested a diagram, OR
 *    - it is a teaching turn on a visually essential curriculum concept and the LLM forgot the marker!
 */
function enforceVisualModelOutput(
  rawReply,
  {
    visCfg,
    subject = 'General',
    topic = '',
    subTopicTitle = '',
    userMessage = '',
    diagramMode = 'auto_expand',
    action = 'chat',
  } = {}
) {
  const mode = normalizeDiagramMode(diagramMode);
  const extracted = extractAllSuggestedVisuals(rawReply, subject, 3);
  let cleanReply = extracted.cleanReply;
  let suggestedVisuals = extracted.suggestedVisuals;

  const enforceVisualFirst =
    visCfg?.enabled !== false &&
    normalizeDiagramStrategy(visCfg?.diagramStrategy) === 'visual_model_first';

  // Even when diagramMode === 'off', still strip any raw SVGs/fake images under visual_model_first
  if (mode === 'off') {
    if (enforceVisualFirst) {
      cleanReply = cleanReply
        .replace(/```\s*(?:diagram|svg)\b[\s\S]*?```/gi, '')
        .replace(/<svg\b[\s\S]*?<\/svg>/gi, '')
        .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    }
    return { cleanReply, suggestedVisual: null, suggestedVisuals: [], visualPlacement: null };
  }

  if (!enforceVisualFirst) {
    const first = suggestedVisuals[0] || null;
    return {
      cleanReply,
      suggestedVisual: first,
      suggestedVisuals,
      visualPlacement: first?.visualPlacement || null,
    };
  }

  let strippedForbiddenVisual = false;
  let capturedHintTitle = '';
  let rawBeforeFallback = null;

  // 1. Strip raw ```diagram and ```svg fenced blocks
  const fencedMatch = cleanReply.match(/```\s*(?:diagram|svg)\b[\s\S]*?```/i);
  if (fencedMatch) {
    strippedForbiddenVisual = true;
    if (!rawBeforeFallback && typeof fencedMatch.index === 'number') {
      rawBeforeFallback = cleanReply.slice(0, fencedMatch.index);
    }
    cleanReply = cleanReply.replace(/```\s*(?:diagram|svg)\b[\s\S]*?```/gi, '');
  }

  // 2. Strip bare inline <svg>...</svg> blocks
  const svgMatch = cleanReply.match(/<svg\b[\s\S]*?<\/svg>/i);
  if (svgMatch) {
    strippedForbiddenVisual = true;
    if (!rawBeforeFallback && typeof svgMatch.index === 'number') {
      rawBeforeFallback = cleanReply.slice(0, svgMatch.index);
    }
    cleanReply = cleanReply.replace(/<svg\b[\s\S]*?<\/svg>/gi, '');
  }

  // 3. Strip hallucinated external/broken Markdown images `![Alt](url)`
  cleanReply = cleanReply.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (full, alt, _url, offset) => {
    strippedForbiddenVisual = true;
    if (!rawBeforeFallback && typeof offset === 'number') {
      rawBeforeFallback = cleanReply.slice(0, offset);
    }
    if (!capturedHintTitle && alt && String(alt).trim().length >= 3) {
      capturedHintTitle = String(alt).trim();
    }
    return '';
  });

  if (strippedForbiddenVisual) {
    cleanReply = cleanReply.replace(/\n{3,}/g, '\n\n').trim();
  }

  // 4. Synthesize a visual if the LLM forgot markers after we stripped a forbidden
  //    SVG/fake image, OR student explicitly asked, OR this is a teaching turn on
  //    a visually essential curriculum concept!
  const studentAskedForDiagram = EXPLICIT_DIAGRAM_REQUEST_RE.test(String(userMessage || ''));
  const isTeachingTurn = TEACHING_ACTIONS_FOR_AUTO_VISUAL.has(String(action || '').toLowerCase());
  const visualTopicText = `${subTopicTitle || ''} ${topic || ''}`.trim();
  const isVisuallyEssentialLesson =
    isTeachingTurn && VISUALLY_ESSENTIAL_TOPIC_RE.test(visualTopicText);

  if (
    suggestedVisuals.length === 0 &&
    (strippedForbiddenVisual || studentAskedForDiagram || isVisuallyEssentialLesson)
  ) {
    const cleanSub = String(subTopicTitle || '').trim();
    const cleanTopic = String(topic || '').trim();
    const cleanUser = String(userMessage || '').trim();
    const titleBase =
      capturedHintTitle ||
      cleanSub ||
      (studentAskedForDiagram && cleanUser.length <= 80
        ? cleanUser.replace(/^(please\s+|can you\s+|could you\s+)?(create|draw|give me|show me|make)\s+(a\s+)?(label(?:ed|led)?\s+)?(diagram|illustration|picture|figure)\s+(of\s+)?(a\s+|an\s+|the\s+)?/i, '').trim()
        : '') ||
      cleanTopic ||
      `${subject} Diagram`;

    const normalizedTitle = titleBase
      ? titleBase.charAt(0).toUpperCase() + titleBase.slice(1)
      : `${subject} Labeled Diagram`;

    const promptContext = [
      normalizedTitle,
      cleanSub && !normalizedTitle.toLowerCase().includes(cleanSub.toLowerCase()) ? cleanSub : '',
      cleanTopic && !normalizedTitle.toLowerCase().includes(cleanTopic.toLowerCase()) ? `(${cleanTopic})` : '',
      studentAskedForDiagram && cleanUser ? `Student request: ${cleanUser.slice(0, 180)}` : '',
    ]
      .filter(Boolean)
      .join(' — ');

    suggestedVisuals = [
      {
        conceptKey: slugifyConceptKey(subject, normalizedTitle),
        title: normalizedTitle.slice(0, 90),
        prompt: `Clean, scientifically accurate labeled educational textbook diagram of ${promptContext} for ${subject} students, with crisp pointer lines, clear legible English labels, exact spatial alignment, and a pure white studio background.`.slice(
          0,
          950
        ),
        visualPlacement: computeVisualPlacement(cleanReply, rawBeforeFallback),
      },
    ];
  }

  const first = suggestedVisuals[0] || null;
  return {
    cleanReply,
    suggestedVisual: first,
    suggestedVisuals,
    visualPlacement: first?.visualPlacement || null,
  };
}

/**
 * Resolves provider API keys from the shared Zero-Trust Server API Key Vault
 * (with legacy Firestore fallback for seamless backwards compatibility).
 */
async function resolveVisualProviderKeys() {
  const statuses = await resolveAllSecretStatuses(false).catch(() => ({}));
  let openaiKey = statuses.openai?.key || '';
  let googleKey = statuses.google?.key || '';
  let openrouterKey = statuses.openrouter?.key || '';

  if (openaiKey && googleKey && openrouterKey) {
    return { openaiKey, googleKey, openrouterKey };
  }

  const db = admin.firestore();
  const [oSnap, gSnap, rSnap, sSnap] = await Promise.all([
    !openaiKey ? db.doc('tutor_ai/ai_providers/items/openai').get().catch(() => null) : null,
    !googleKey ? db.doc('tutor_ai/ai_providers/items/google').get().catch(() => null) : null,
    !openrouterKey ? db.doc('tutor_ai/ai_providers/items/openrouter').get().catch(() => null) : null,
    db.doc('syllabus_ai/config').get().catch(() => null),
  ]);

  const cleanKey = (val) => {
    const s = String(val || '').trim();
    if (!s || s === 'ENV' || s === 'ENV_VAR_REFERENCE') return '';
    return s;
  };

  if (!openaiKey && oSnap && oSnap.exists) {
    const d = oSnap.data() || {};
    openaiKey = cleanKey(d.apiKey || d.api_key);
  }
  if (!googleKey && gSnap && gSnap.exists) {
    const d = gSnap.data() || {};
    googleKey = cleanKey(d.apiKey || d.api_key);
  }
  if (!openrouterKey && rSnap && rSnap.exists) {
    const d = rSnap.data() || {};
    openrouterKey = cleanKey(d.apiKey || d.api_key);
  }
  if (sSnap && sSnap.exists) {
    const gen = (sSnap.data() || {}).general || {};
    const ovKey = cleanKey(gen.api_key);
    const activeProv = String(gen.active_provider || '').toLowerCase();
    if (ovKey && activeProv === 'openai' && !openaiKey) openaiKey = ovKey;
    if (ovKey && (activeProv === 'google' || activeProv === 'gemini') && !googleKey) googleKey = ovKey;
  }

  return { openaiKey, googleKey, openrouterKey };
}

async function generateViaOpenAI(prompt, apiKey, model) {
  const targetModel = String(model || '').trim();
  if (!targetModel) {
    throw new Error('OpenAI visual model identifier is not configured in Admin AI Control.');
  }

  const runOpenAiRequest = async (modelName, fastOpts = true) => {
    const isGptImage = modelName.toLowerCase().startsWith('gpt-image');
    const body = {
      model: modelName,
      prompt,
      n: 1,
      size: '1024x1024',
    };
    if (fastOpts) {
      // GPT-Image `quality: 'low'` + JPEG cuts generation latency from ~25s to ~5-8s
      // and reduces Storage upload size by ~5x while keeping clean textbook line art.
      if (isGptImage) {
        body.quality = 'low';
        body.output_format = 'jpeg';
        body.output_compression = 85;
      } else {
        body.quality = 'standard';
      }
    }

    const fetch = getFetch();
    const resp = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: AbortSignal.timeout(45000),
      body: JSON.stringify(body),
    });
    if (!resp.ok) {
      const txt = await resp.text();
      const err = new Error(`OpenAI ${modelName} HTTP ${resp.status}: ${txt.slice(0, 260)}`);
      err.httpStatus = resp.status;
      err.rawBody = txt;
      throw err;
    }
    const json = await resp.json();
    const item = json.data && json.data[0];
    if (item && item.b64_json) {
      return {
        buffer: Buffer.from(item.b64_json, 'base64'),
        mimeType: fastOpts && isGptImage ? 'image/jpeg' : 'image/png',
        providerUsed: `openai:${modelName}`,
      };
    }
    if (item && item.url) {
      const imgResp = await fetch(item.url);
      if (imgResp.ok) {
        return {
          buffer: await imgResp.buffer(),
          mimeType: imgResp.headers.get('content-type') || 'image/png',
          providerUsed: `openai:${modelName}`,
        };
      }
    }
    throw new Error(`OpenAI ${modelName} returned no image payload.`);
  };

  const tryOpenAiModel = async (modelName) => {
    try {
      return await runOpenAiRequest(modelName, true);
    } catch (err) {
      const lower = String(err?.rawBody || err?.message || '').toLowerCase();
      // Retry cleanly without optional fast params if a model rejects quality/output_format/output_compression
      if (
        err?.httpStatus === 400 &&
        (lower.includes('unknown_parameter') ||
          lower.includes('"quality"') ||
          lower.includes("'quality'") ||
          lower.includes('output_format') ||
          lower.includes('output_compression'))
      ) {
        return await runOpenAiRequest(modelName, false);
      }
      throw err;
    }
  };

  try {
    return await tryOpenAiModel(targetModel);
  } catch (err) {
    const msg = String(err?.rawBody || err?.message || '').toLowerCase();
    const isModelUnavailable =
      (err?.httpStatus === 400 || err?.httpStatus === 403 || err?.httpStatus === 404) &&
      (msg.includes('does not exist') ||
        msg.includes('model_not_found') ||
        msg.includes('verified') ||
        msg.includes('deprecated') ||
        msg.includes('retired') ||
        msg.includes('invalid_value'));

    if (!isModelUnavailable) {
      throw err;
    }

    const fallbackModels = ['gpt-image-2.5-flare', 'gpt-image-2.6-flare', 'dall-e-3'].filter(
      (m) => m.toLowerCase() !== targetModel.toLowerCase()
    );
    let lastErr = err;
    for (const fb of fallbackModels) {
      try {
        console.warn(
          `[VisualModelRouter] OpenAI model "${targetModel}" unavailable on this org/key; retrying with "${fb}".`
        );
        return await tryOpenAiModel(fb);
      } catch (fbErr) {
        lastErr = fbErr;
        const fbMsg = String(fbErr?.rawBody || fbErr?.message || '').toLowerCase();
        const fbUnavailable =
          (fbErr?.httpStatus === 400 || fbErr?.httpStatus === 403 || fbErr?.httpStatus === 404) &&
          (fbMsg.includes('does not exist') ||
            fbMsg.includes('model_not_found') ||
            fbMsg.includes('verified') ||
            fbMsg.includes('deprecated') ||
            fbMsg.includes('retired') ||
            fbMsg.includes('invalid_value'));
        if (!fbUnavailable) {
          throw fbErr;
        }
      }
    }
    throw lastErr;
  }
}

async function generateViaGoogle(prompt, apiKey, model) {
  const targetModel = String(model || '').trim();
  if (!targetModel) {
    throw new Error('Google visual model identifier is not configured in Admin AI Control.');
  }

  const fetch = getFetch();
  const isImagen = targetModel.toLowerCase().startsWith('imagen');
  if (isImagen) {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:predict?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(45000),
        body: JSON.stringify({
          instances: [{ prompt }],
          parameters: { sampleCount: 1, aspectRatio: '4:3' },
        }),
      }
    );
    if (!resp.ok) {
      const txt = await resp.text();
      throw new Error(`Google ${targetModel} HTTP ${resp.status}: ${txt.slice(0, 260)}`);
    }
    const json = await resp.json();
    const pred = json.predictions?.[0];
    const b64 = pred?.bytesBase64Encoded;
    if (b64) {
      return {
        buffer: Buffer.from(b64, 'base64'),
        mimeType: pred?.mimeType || 'image/png',
        providerUsed: `google:${targetModel}`,
      };
    }
    throw new Error(`Google ${targetModel} returned no image prediction.`);
  }

  // Gemini native image generation (`generateContent` with IMAGE modality)
  const resp = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(45000),
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseModalities: ['IMAGE', 'TEXT'] },
      }),
    }
  );
  if (!resp.ok) {
    const txt = await resp.text();
    throw new Error(`Google ${targetModel} HTTP ${resp.status}: ${txt.slice(0, 260)}`);
  }
  const json = await resp.json();
  const parts = json.candidates?.[0]?.content?.parts || [];
  const imgPart = parts.find((p) => p.inlineData && p.inlineData.data);
  if (imgPart) {
    return {
      buffer: Buffer.from(imgPart.inlineData.data, 'base64'),
      mimeType: imgPart.inlineData.mimeType || 'image/png',
      providerUsed: `google:${targetModel}`,
    };
  }
  throw new Error(`Google ${targetModel} returned no inline image part.`);
}

async function generateViaOpenRouter(prompt, apiKey, model) {
  const targetModel = String(model || '').trim();
  if (!targetModel) {
    throw new Error('OpenRouter visual model identifier is not configured in Admin AI Control.');
  }

  const fetch = getFetch();
  const resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      'HTTP-Referer': 'https://akekoapp.web.app',
      'X-Title': 'Akeko+ Visual Tutor',
    },
    signal: AbortSignal.timeout(45000),
    body: JSON.stringify({
      model: targetModel,
      modalities: ['image', 'text'],
      messages: [{ role: 'user', content: prompt }],
    }),
  });
  if (!resp.ok) {
    const txt = await resp.text();
    throw new Error(`OpenRouter ${targetModel} HTTP ${resp.status}: ${txt.slice(0, 260)}`);
  }
  const json = await resp.json();
  const msg = json.choices?.[0]?.message || {};
  const images = Array.isArray(msg.images) ? msg.images : [];
  const firstImgUrl = images[0]?.image_url?.url || images[0]?.url || '';
  if (typeof firstImgUrl === 'string' && firstImgUrl.startsWith('data:')) {
    const m = firstImgUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (m) {
      return {
        buffer: Buffer.from(m[2], 'base64'),
        mimeType: m[1] || 'image/png',
        providerUsed: `openrouter:${targetModel}`,
      };
    }
  }
  if (typeof firstImgUrl === 'string' && /^https?:\/\//i.test(firstImgUrl)) {
    const imgResp = await fetch(firstImgUrl);
    if (imgResp.ok) {
      return {
        buffer: await imgResp.buffer(),
        mimeType: imgResp.headers.get('content-type') || 'image/png',
        providerUsed: `openrouter:${targetModel}`,
      };
    }
  }
  throw new Error(`OpenRouter ${targetModel} returned no image payload.`);
}

/**
 * Detects false-positive safety/content moderation blocks from commercial
 * image generation endpoints (e.g., OpenAI rejecting WAEC/JAMB human biology
 * anatomy diagrams with `safety_violations=[sexual]`).
 */
function isSafetyPolicyRejection(err) {
  const text = `${err?.rawBody || ''} ${err?.message || ''}`.toLowerCase();
  return (
    text.includes('safety_violations') ||
    text.includes('rejected by the safety system') ||
    text.includes('content_policy_violation') ||
    text.includes('moderation_blocked') ||
    text.includes('prohibited_content') ||
    text.includes('blocked by safety') ||
    (text.includes('safety system') && text.includes('400'))
  );
}

/**
 * Rewrites borderline non-atlas words into purely clinical textbook terminology
 * for a clean raster retry when an image moderation filter over-triggers.
 */
function sanitizeAcademicPrompt(rawPrompt) {
  let out = String(rawPrompt || '').trim();
  const replacements = [
    [/\b(explosion|explosive|blast)\b/gi, 'exothermic energy release reaction'],
    [/\b(blood|bleeding|hemorrhage)\b/gi, 'circulatory vascular fluid'],
    [/\b(dissect|dissection|cut\s+open|slice)\b/gi, 'longitudinal cross-section'],
    [/\b(naked|nude|bare\s+body)\b/gi, 'surface anatomical schematic'],
    [/\b(kill|killing|destroy|attack)\b/gi, 'neutralize'],
    [/\b(weapon|gun|bomb|warfare)\b/gi, 'historical mechanical apparatus'],
    [/\b(organ|organs)\b/gi, 'biological anatomical structure'],
  ];
  for (const [re, rep] of replacements) {
    out = out.replace(re, rep);
  }
  return out;
}

function sanitizeServerSvg(rawSvg) {
  if (!rawSvg || typeof rawSvg !== 'string') return null;
  const match = rawSvg.match(/<svg[\s\S]*?<\/svg>/i);
  if (!match) return null;
  let svg = match[0];
  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<image\b[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:xlink:)?href\s*=\s*(?:"\s*(?:javascript:|https?:|data:)[^"]*"|'\s*(?:javascript:|https?:|data:)[^']*')/gi, '');
  if (!/xmlns=/.test(svg)) {
    svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  if (!/viewBox=/.test(svg)) {
    svg = svg.replace('<svg', '<svg viewBox="0 0 1000 720"');
  }
  return svg;
}

function renderSvgToPngBuffer(svgString) {
  const { Resvg } = require('@resvg/resvg-js');
  const fontDir = path.join(__dirname, '..', 'assets', 'fonts');
  const regularFont = path.join(fontDir, 'KaTeX_SansSerif-Regular.ttf');
  const boldFont = path.join(fontDir, 'KaTeX_SansSerif-Bold.ttf');
  const resvg = new Resvg(svgString, {
    fitTo: { mode: 'width', value: 1200 },
    background: '#ffffff',
    font: {
      fontFiles: [regularFont, boldFont],
      loadSystemFonts: false,
      defaultFontFamily: 'KaTeX_SansSerif',
    },
  });
  return Buffer.from(resvg.render().asPng());
}

/**
 * Dedicated flagship text-LLM Scientific Vector Illustrator -> crisp PNG.
 * Invoked ONLY when raster image models reject a legitimate curriculum diagram
 * due to a safety filter false positive and no Open-Access Atlas entry matched.
 */
async function generateVectorSchematicPngBuffer(prompt, keys) {
  const fetch = getFetch();
  const sysPrompt = `You are a professional scientific & medical textbook vector illustrator.
Create a crisp, publication-grade labeled educational diagram as a single standalone SVG.
STRICT LAYOUT RULES:
1. Return ONLY raw <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 720" width="1000" height="720">...</svg> with no markdown fences and no extra prose.
2. Pure white #ffffff background rectangle, subtle rounded border, clear bold title at top (y=44, font-size=24).
3. Draw the main scientific/anatomical cross-section or schematic inside the left canvas zone (x: 50 to 620, y: 90 to 670) using smooth curved <path>, <ellipse>, <circle>, and <rect> shapes with distinct educational pastel fills and crisp #1e293b strokes.
4. Place ALL text labels neatly stacked in a dedicated right-hand column (x: 700 to 970, at least 40px vertical spacing between labels, font-size=16, font-family="KaTeX_SansSerif") so ZERO text ever overlaps shapes or other labels.
5. Connect each right-hand label to the exact corresponding structure using a crisp straight #334155 leader line (<line> or <polyline>) ending in a small filled dot (<circle r="4" fill="#1d4ed8"/>).
6. Never use <script>, <foreignObject>, <image>, or external URLs.`;

  let rawText = '';
  let engineTag = '';

  if (keys.openaiKey) {
    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${keys.openaiKey}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o',
        temperature: 0.2,
        max_tokens: 3500,
        messages: [
          { role: 'system', content: sysPrompt },
          { role: 'user', content: `Draw a clean, accurate, fully labeled textbook diagram for: ${prompt}` },
        ],
      }),
    });
    if (resp.ok) {
      const json = await resp.json();
      rawText = json.choices?.[0]?.message?.content || '';
      engineTag = 'vector_schematic:openai:gpt-4o';
    }
  }

  if (!rawText && keys.googleKey) {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(keys.googleKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: sysPrompt }] },
          contents: [{ parts: [{ text: `Draw a clean, accurate, fully labeled textbook diagram for: ${prompt}` }] }],
        }),
      }
    );
    if (resp.ok) {
      const json = await resp.json();
      rawText = (json.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('\n');
      engineTag = 'vector_schematic:google:gemini-2.5-flash';
    }
  }

  if (!rawText && keys.openrouterKey) {
    const resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${keys.openrouterKey}`,
        'HTTP-Referer': 'https://akekoapp.web.app',
        'X-Title': 'Akeko+ Visual Tutor',
      },
      body: JSON.stringify({
        model: 'openai/gpt-4o',
        temperature: 0.2,
        max_tokens: 3500,
        messages: [
          { role: 'system', content: sysPrompt },
          { role: 'user', content: `Draw a clean, accurate, fully labeled textbook diagram for: ${prompt}` },
        ],
      }),
    });
    if (resp.ok) {
      const json = await resp.json();
      rawText = json.choices?.[0]?.message?.content || '';
      engineTag = 'vector_schematic:openrouter:gpt-4o';
    }
  }

  const cleanSvg = sanitizeServerSvg(rawText);
  if (!cleanSvg) {
    throw new Error('Vector schematic fallback could not produce a valid SVG diagram.');
  }

  const pngBuffer = renderSvgToPngBuffer(cleanSvg);
  return {
    buffer: pngBuffer,
    mimeType: 'image/png',
    providerUsed: engineTag || 'vector_schematic:svg_png',
  };
}

/**
 * Generates an educational diagram/illustration using ONLY the Admin-configured
 * provider + model (with optional Admin-configured fallback provider + model),
 * plus automatic educational recovery when commercial raster image APIs throw
 * false-positive safety blocks on legitimate Biology/Anatomy/Science topics.
 */
async function generateEducationalImageBuffer(prompt, visCfgOrProvider = null) {
  const cfg =
    visCfgOrProvider && typeof visCfgOrProvider === 'object'
      ? visCfgOrProvider
      : await loadVisualAiConfig(false);

  const keys = await resolveVisualProviderKeys();
  const { openaiKey, googleKey, openrouterKey } = keys;

  // FAST PATH (~1s vs 25s): When a prompt matches our verified peer-reviewed
  // Open-Access Biology & Human Anatomy Atlas (OpenStax / Blausen Medical),
  // serve it directly instead of waiting 20+ seconds for a commercial image API
  // to reject human anatomy with `safety_violations=[sexual]`.
  if (matchOpenAccessAtlasEntry(prompt)) {
    try {
      const atlasFastHit = await fetchOpenAccessAtlasImage(prompt, getFetch());
      if (atlasFastHit && atlasFastHit.buffer) {
        console.log(
          `[VisualModelRouter] Fast-pathed peer-reviewed anatomy diagram via ${atlasFastHit.providerUsed}.`
        );
        return atlasFastHit;
      }
    } catch (fastAtlasErr) {
      console.warn('[VisualModelRouter] Fast-path atlas skipped:', fastAtlasErr.message);
    }
  }

  const safePrompt = `Clean high-resolution educational textbook diagram. ${prompt}. Crisp scientific and mathematical accuracy, exact spatial alignment, clearly legible English labels, pure white studio background, zero watermarks, suitable for secondary and university students.`;

  // Build ordered candidate list strictly from Admin configuration
  // (falls back to provider default model ONLY when Admin has not entered a model string yet)
  const candidates = [];
  const addCandidate = (prov, mod, allowDefaultModel) => {
    const normProv = normalizeVisualProvider(prov, true);
    if (normProv === 'none' || normProv === 'auto') return;
    const cleanMod =
      String(mod || '').trim() ||
      (allowDefaultModel ? VISUAL_PROVIDER_FALLBACK_MODELS[normProv] || '' : '');
    if (!cleanMod) return;
    if (candidates.some((c) => c.provider === normProv && c.model === cleanMod)) return;
    candidates.push({ provider: normProv, model: cleanMod });
  };

  addCandidate(cfg.provider, cfg.model, true);
  if (cfg.autoFailover !== false && cfg.fallbackProvider && cfg.fallbackProvider !== 'none') {
    addCandidate(cfg.fallbackProvider, cfg.fallbackModel, true);
  }

  if (candidates.length === 0) {
    throw new Error(
      'No Visual/Diagram model is configured yet. Open Admin → AI Control → Core Tutor AI and choose a Visual Provider and Model.'
    );
  }

  const runCandidate = async (cand, promptToUse) => {
    if (cand.provider === 'google') {
      if (!googleKey) throw new Error('google: missing API key');
      return await generateViaGoogle(promptToUse, googleKey, cand.model);
    }
    if (cand.provider === 'openai') {
      if (!openaiKey) throw new Error('openai: missing API key');
      return await generateViaOpenAI(promptToUse, openaiKey, cand.model);
    }
    if (cand.provider === 'openrouter') {
      if (!openrouterKey) throw new Error('openrouter: missing API key');
      return await generateViaOpenRouter(promptToUse, openrouterKey, cand.model);
    }
    throw new Error(`Unsupported visual provider: ${cand.provider}`);
  };

  const errors = [];
  let safetyRejected = false;
  let primarySafetyCand = null;

  for (const cand of candidates) {
    try {
      return await runCandidate(cand, safePrompt);
    } catch (err) {
      if (err.message === `${cand.provider}: missing API key`) {
        errors.push(err.message);
        continue;
      }
      if (isSafetyPolicyRejection(err)) {
        safetyRejected = true;
        if (!primarySafetyCand) primarySafetyCand = cand;
      }
      errors.push(`${cand.provider} (${cand.model}): ${err.message}`);
      console.warn(`[VisualModelRouter] Candidate ${cand.provider}:${cand.model} failed:`, err.message);
    }
  }

  // Educational Safety-Filter Recovery Pipeline:
  // Commercial raster models (e.g., OpenAI Images) frequently false-positive on
  // legitimate WAEC/JAMB/University Human Biology & Anatomy prompts.
  if (safetyRejected) {
    // 1. Check Verified Open-Access Biology & Human Anatomy Textbook Atlas (OpenStax / Blausen / Wikimedia CC)
    try {
      const atlasHit = await fetchOpenAccessAtlasImage(prompt, getFetch());
      if (atlasHit && atlasHit.buffer) {
        console.log(
          `[VisualModelRouter] Recovered safety-blocked educational diagram via ${atlasHit.providerUsed}.`
        );
        return atlasHit;
      }
    } catch (atlasErr) {
      console.warn('[VisualModelRouter] Open-Access Atlas lookup error:', atlasErr.message);
    }

    // 2. For borderline non-atlas prompts, try one sanitized clinical schematic retry on raster model
    const sanitizedPrompt = sanitizeAcademicPrompt(prompt);
    if (primarySafetyCand && sanitizedPrompt && sanitizedPrompt.toLowerCase() !== String(prompt || '').trim().toLowerCase()) {
      try {
        const clinicalPrompt = `Minimalist flat 2D school textbook line-art schematic diagram: ${sanitizedPrompt}. Pure white background, clean English labels, zero photorealism.`;
        return await runCandidate(primarySafetyCand, clinicalPrompt);
      } catch (retryErr) {
        console.warn('[VisualModelRouter] Clinical sanitized raster retry also blocked:', retryErr.message);
      }
    }

    // 3. Dedicated Flagship LLM Scientific Vector Illustrator -> Crisp 1200px PNG
    try {
      const vectorPng = await generateVectorSchematicPngBuffer(prompt, keys);
      if (vectorPng && vectorPng.buffer) {
        console.log(
          `[VisualModelRouter] Recovered safety-blocked educational diagram via ${vectorPng.providerUsed}.`
        );
        return vectorPng;
      }
    } catch (vecErr) {
      errors.push(`vector_schematic: ${vecErr.message}`);
      console.warn('[VisualModelRouter] Vector schematic fallback failed:', vecErr.message);
    }
  }

  throw new Error(
    `Visual generation failed (${errors.join(' | ') || 'no configured visual provider succeeded'}).`
  );
}

/**
 * Checks the global `visual_library` cache for an already-generated diagram
 * and enriches a `suggestedVisual` object with cache metadata & quota pricing.
 */
async function enrichSuggestedVisualWithCache(suggestedVisual, visCfg) {
  if (!suggestedVisual || !visCfg || visCfg.enabled === false) return null;
  const db = admin.firestore();
  let cached = false;
  let cachedImageUrl = null;
  let cachedAttribution = null;
  try {
    const cacheSnap = await db.collection('visual_library').doc(suggestedVisual.conceptKey).get();
    if (cacheSnap.exists && cacheSnap.data()?.imageUrl) {
      cached = true;
      cachedImageUrl = String(cacheSnap.data().imageUrl);
      if (cacheSnap.data()?.attribution) {
        cachedAttribution = String(cacheSnap.data().attribution);
      }
    }
  } catch (_) {}

  return {
    ...suggestedVisual,
    cached,
    ...(cachedImageUrl && visCfg.autoShowCached !== false ? { cachedImageUrl } : {}),
    ...(cachedAttribution ? { attribution: cachedAttribution } : {}),
    creditCost: cached ? 0 : visCfg.creditCost,
    proDailyLimit: visCfg.proDailyLimit,
  };
}

async function enrichSuggestedVisualsWithCache(suggestedVisuals, visCfg) {
  if (!Array.isArray(suggestedVisuals) || suggestedVisuals.length === 0 || !visCfg || visCfg.enabled === false) {
    return [];
  }
  const enriched = await Promise.all(
    suggestedVisuals.map((v) => enrichSuggestedVisualWithCache(v, visCfg))
  );
  return enriched.filter(Boolean);
}

module.exports = {
  clearVisualConfigCache,
  normalizeVisualProvider,
  normalizeDiagramStrategy,
  normalizeDiagramMode,
  splitMarkdownBlocks,
  computeVisualPlacement,
  slugifyConceptKey,
  extractSuggestedVisual,
  extractAllSuggestedVisuals,
  stripHistoricalRawDiagrams,
  enforceVisualModelOutput,
  loadVisualAiConfig,
  buildVisualPromptDirective,
  isSafetyPolicyRejection,
  sanitizeAcademicPrompt,
  renderSvgToPngBuffer,
  generateEducationalImageBuffer,
  enrichSuggestedVisualWithCache,
  enrichSuggestedVisualsWithCache,
};
