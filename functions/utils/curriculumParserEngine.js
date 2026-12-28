/**
 * Lossless Section-Aware Map-Reduce Curriculum Parser & Coverage Auditor
 *
 * Solves single-shot LLM compression/truncation on official JAMB/WAEC/NECO/NERDC/NUC
 * syllabuses and schemes of work by:
 *   1. Deterministically splitting source text along structural section boundaries.
 *   2. Batching 1–3 sections per chunk and parsing chunks in parallel (concurrency cap 3)
 *      with generous per-chunk output token budgets (8192 tokens) & strict JSON mode.
 *   3. Enforcing zero-omission atomization (every (a)/(b)/(c) item -> atomic topic;
 *      dense comma-separated concept lists -> subtopics[] + smart splitting; verbatim objectives).
 *   4. Auditing source coverage deterministically and automatically running a targeted
 *      Gap-Recovery pass whenever coverage drops below 92% or key items are missed.
 */

const STOPWORDS = new Set([
  'the', 'of', 'and', 'in', 'to', 'a', 'an', 'for', 'with', 'on', 'at', 'by', 'from',
  'as', 'is', 'are', 'be', 'or', 'that', 'this', 'these', 'those', 'into', 'their',
  'between', 'among', 'about', 'using', 'used', 'each', 'all', 'its', 'it', 'they',
  'candidates', 'candidate', 'students', 'student', 'learners', 'learner', 'should',
  'able', 'must', 'will', 'can', 'may', 'basic', 'simple', 'general', 'various',
  'different', 'following', 'given', 'explain', 'describe', 'define', 'state', 'list',
  'identify', 'distinguish', 'differentiate', 'specify', 'apply', 'discuss', 'outline',
  'demonstrate', 'understand', 'know', 'determine', 'calculate', 'solve', 'compare',
  'contrast', 'relate', 'mention', 'give', 'write', 'show', 'draw', 'label', 'use',
  'topics', 'topic', 'objectives', 'objective', 'content', 'notes', 'contents', 'week',
  'unit', 'module', 'section', 'chapter', 'part', 'theme',
]);

const TOP_SECTION_RE =
  /^(?:(?:#{1,3}\s+)|(?:(?:WEEK|UNIT|MODULE|SECTION|CHAPTER|PART|THEME|TERM)\s+\d+\b[\s:.\-–—]*)|(?:\d{1,2}\.\s+[A-Z]))/;

const LETTERED_ITEM_RE = /^\s*(?:\(([a-z])\)|([a-z])\)|\b([a-z])\.\s+)(.+)$/i;
const ROMAN_OBJECTIVE_RE =
  /^\s*(?:\(([ivx]{1,5})\)|([ivx]{1,5})\)|\b([ivx]{1,5})\.\s+)(.+)$/i;
const BULLET_ITEM_RE = /^\s*(?:[-•*▪●◦])\s+(.+)$/;

function normalizeTextForMatch(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractMeaningfulTokens(str) {
  return normalizeTextForMatch(str)
    .split(' ')
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
}

function isTopLevelSectionStart(line, prevLine) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 160) return false;

  // Markdown headings
  if (/^#{1,3}\s+\S/.test(trimmed)) return true;

  // Explicit structural markers: Week 1, Unit 2, Module 3, Section 4, Chapter 5, Theme 1
  if (/^(?:WEEK|UNIT|MODULE|SECTION|CHAPTER|PART|THEME)\s+\d+\b/i.test(trimmed)) {
    return true;
  }

  // Numbered major section: "1. Separation of mixtures..." or "12. Organic Chemistry"
  // Avoid triggering on sub-numbering like "1.1 ..." or short numeric table cells
  if (/^\d{1,2}\.\s+[A-Za-z]/.test(trimmed)) {
    // Reject obvious sentences or sub-objectives that end with semicolon
    if (trimmed.endsWith(';')) return false;
    // Strong signal if previous line was blank, or if text has >= 2 words
    const words = trimmed.replace(/^\d{1,2}\.\s+/, '').split(/\s+/).filter(Boolean);
    if (words.length >= 1 && (!prevLine || prevLine.trim() === '' || trimmed.length <= 110)) {
      return true;
    }
  }

  return false;
}

/**
 * Splits a raw pasted or extracted syllabus into logical top-level sections while
 * keeping each section's `Topics:` and `Objectives:` blocks together.
 */
function splitIntoSyllabusSections(rawText) {
  const text = String(rawText || '').replace(/\r\n/g, '\n').trim();
  if (!text) return [];

  const lines = text.split('\n');
  const sections = [];
  let currentLines = [];
  let currentHeading = '';

  const flush = () => {
    const joined = currentLines.join('\n').trim();
    if (!joined) return;
    sections.push({
      heading: currentHeading || joined.split('\n')[0].trim().slice(0, 120),
      text: joined,
    });
    currentLines = [];
    currentHeading = '';
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const prevLine = i > 0 ? lines[i - 1] : '';
    if (isTopLevelSectionStart(line, prevLine)) {
      // Only flush if current buffer already has substantial content (avoid splitting a lonely preamble line)
      const currentJoined = currentLines.join('\n').trim();
      if (currentJoined.length >= 40) {
        flush();
        currentHeading = line.trim();
        currentLines.push(line);
      } else if (currentJoined.length > 0 && sections.length === 0) {
        // Keep short title preamble attached to first section
        currentHeading = line.trim();
        currentLines.push(line);
      } else {
        currentHeading = line.trim();
        currentLines.push(line);
      }
    } else {
      currentLines.push(line);
    }
  }
  flush();

  if (sections.length === 0) {
    return [{ heading: 'Full Syllabus', text }];
  }

  return sections;
}

/**
 * Splits an oversized single section cleanly along paragraph/line boundaries,
 * repeating its heading so every sub-chunk stays context-grounded.
 */
function splitOversizedSection(section, maxChars = 5200) {
  if (section.text.length <= maxChars) return [section];
  const lines = section.text.split('\n');
  const parts = [];
  let buf = [];
  let bufLen = 0;

  for (const line of lines) {
    if (bufLen + line.length + 1 > maxChars && buf.length > 0) {
      parts.push({
        heading: section.heading,
        text: (parts.length > 0 ? `${section.heading} (continued)\n` : '') + buf.join('\n'),
      });
      buf = [];
      bufLen = 0;
    }
    buf.push(line);
    bufLen += line.length + 1;
  }
  if (buf.length > 0) {
    parts.push({
      heading: section.heading,
      text: (parts.length > 0 ? `${section.heading} (continued)\n` : '') + buf.join('\n'),
    });
  }
  return parts;
}

/**
 * Groups parsed sections into balanced LLM chunks.
 * Dense syllabuses (with Objectives / comma-enumerated subtopics) batch at most 2 sections
 * per chunk so every module receives generous output token space.
 */
function batchSectionsIntoChunks(rawText, options = {}) {
  const maxChunkChars = options.maxChunkChars || 4800;
  const sections = splitIntoSyllabusSections(rawText);
  const expandedSections = [];
  for (const sec of sections) {
    expandedSections.push(...splitOversizedSection(sec, maxChunkChars + 600));
  }

  const hasDenseStructure =
    /\bobjectives?\s*:/i.test(rawText) ||
    /\([a-e]\)\s+/i.test(rawText) ||
    /\([ivx]{1,4}\)\s+/i.test(rawText);

  const maxSectionsPerChunk = options.maxSectionsPerChunk || (hasDenseStructure ? 2 : 3);

  // Fast single-pass shortcut for short, compact inputs
  if (rawText.length <= 4200 && expandedSections.length <= maxSectionsPerChunk) {
    return {
      sections: expandedSections,
      chunks: [
        {
          chunkIndex: 0,
          sections: expandedSections,
          text: rawText.trim(),
        },
      ],
    };
  }

  const chunks = [];
  let curSections = [];
  let curLen = 0;

  for (const sec of expandedSections) {
    const secLen = sec.text.length;
    if (
      curSections.length > 0 &&
      (curLen + secLen + 2 > maxChunkChars || curSections.length >= maxSectionsPerChunk)
    ) {
      chunks.push({
        chunkIndex: chunks.length,
        sections: curSections,
        text: curSections.map((s) => s.text).join('\n\n'),
      });
      curSections = [];
      curLen = 0;
    }
    curSections.push(sec);
    curLen += secLen + 2;
  }

  if (curSections.length > 0) {
    chunks.push({
      chunkIndex: chunks.length,
      sections: curSections,
      text: curSections.map((s) => s.text).join('\n\n'),
    });
  }

  return { sections: expandedSections, chunks };
}

/**
 * Extracts concrete structural signals (headings, lettered topics, comma-enumerated concepts,
 * and numbered/roman objectives) from source syllabus text for completeness auditing.
 */
function extractSourceSignals(rawText) {
  const text = String(rawText || '').replace(/\r\n/g, '\n');
  const lines = text.split('\n');
  const signals = [];
  let currentSection = 'General';
  let inObjectivesBlock = false;
  let pendingEnumeratedText = '';

  const flushEnumeration = () => {
    if (!pendingEnumeratedText) return;
    const colonIdx = pendingEnumeratedText.indexOf(':');
    if (colonIdx !== -1) {
      const listPart = pendingEnumeratedText.slice(colonIdx + 1).replace(/\.$/, '').trim();
      const parts = listPart
        .split(/[,;]+/)
        .map((p) => p.replace(/^and\s+/i, '').trim())
        .filter((p) => p.length >= 3 && p.length <= 80);
      if (parts.length >= 3) {
        for (const item of parts) {
          signals.push({
            kind: 'concept',
            section: currentSection,
            text: item,
          });
        }
      }
    }
    pendingEnumeratedText = '';
  };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed) {
      flushEnumeration();
      continue;
    }

    if (/^objectives?\s*:?$/i.test(trimmed) || /^candidates?\s+should\s+be\s+able\s+to/i.test(trimmed)) {
      flushEnumeration();
      inObjectivesBlock = true;
      continue;
    }
    if (/^topics?\s*:?$/i.test(trimmed) || /^contents?\s*:?$/i.test(trimmed)) {
      flushEnumeration();
      inObjectivesBlock = false;
      continue;
    }

    const prevLine = i > 0 ? lines[i - 1] : '';
    if (isTopLevelSectionStart(raw, prevLine)) {
      flushEnumeration();
      inObjectivesBlock = false;
      currentSection = trimmed.replace(/^#{1,3}\s+/, '').trim();
      signals.push({
        kind: 'section',
        section: currentSection,
        text: currentSection.replace(/^\d{1,2}\.\s+/, '').trim(),
      });
      continue;
    }

    const romanMatch = trimmed.match(ROMAN_OBJECTIVE_RE);
    if (romanMatch && (inObjectivesBlock || /^\([ivx]{1,5}\)/i.test(trimmed))) {
      flushEnumeration();
      const objText = (romanMatch[4] || '').replace(/[;.]$/, '').trim();
      if (objText.length >= 8) {
        signals.push({
          kind: 'objective',
          section: currentSection,
          text: objText,
        });
      }
      continue;
    }

    const letterMatch = trimmed.match(LETTERED_ITEM_RE);
    if (letterMatch && !inObjectivesBlock) {
      flushEnumeration();
      const itemText = (letterMatch[4] || '').trim();
      if (itemText.length >= 3) {
        const shortLabel = itemText.includes(':')
          ? itemText.slice(0, itemText.indexOf(':')).trim()
          : itemText.replace(/[;.]$/, '').trim();
        signals.push({
          kind: 'topic',
          section: currentSection,
          text: shortLabel,
          fullText: itemText,
        });
        if (itemText.includes(':')) {
          pendingEnumeratedText = itemText;
        }
      }
      continue;
    }

    // Continuation line of an enumerated list like "(e) Separation processes: evaporation, ...\n paper and column chromatography, ..."
    if (pendingEnumeratedText && !trimmed.match(BULLET_ITEM_RE)) {
      pendingEnumeratedText += ' ' + trimmed;
      continue;
    }

    const bulletMatch = trimmed.match(BULLET_ITEM_RE);
    if (bulletMatch) {
      flushEnumeration();
      const bText = bulletMatch[1].replace(/[;.]$/, '').trim();
      if (bText.length >= 4) {
        signals.push({
          kind: inObjectivesBlock ? 'objective' : 'topic',
          section: currentSection,
          text: bText,
        });
        if (!inObjectivesBlock && bText.includes(':')) {
          pendingEnumeratedText = bText;
        }
      }
      continue;
    }
  }
  flushEnumeration();

  // Deduplicate identical normalized signals
  const seen = new Set();
  return signals.filter((s) => {
    const key = `${s.kind}::${normalizeTextForMatch(s.text)}`;
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Checks whether a single source signal is faithfully represented inside the parsed syllabus tree.
 */
function isSignalCovered(signal, haystackNormalized, haystackTokenSet) {
  const norm = normalizeTextForMatch(signal.text);
  if (!norm) return true;
  if (haystackNormalized.includes(norm)) return true;

  const tokens = extractMeaningfulTokens(signal.text);
  if (tokens.length === 0) return true;

  let hits = 0;
  for (const tok of tokens) {
    if (haystackTokenSet.has(tok)) {
      hits += 1;
      continue;
    }
    // Stem/prefix tolerance (e.g. "crystallization" vs "crystallisation" or "distillation" vs "distilling")
    const stem = tok.length >= 6 ? tok.slice(0, Math.min(tok.length - 1, 6)) : tok;
    if (stem.length >= 5 && haystackNormalized.includes(stem)) {
      hits += 1;
    }
  }

  const threshold = tokens.length <= 2 ? 0.5 : 0.62;
  return hits / tokens.length >= threshold;
}

/**
 * Runs a deterministic completeness audit comparing raw source text against generated modules.
 */
function auditSyllabusCoverage(rawText, modules) {
  const safeModules = Array.isArray(modules) ? modules : [];
  const pieces = [];
  let topicsCreated = 0;
  let subtopicsCaptured = 0;
  let objectivesCaptured = 0;

  for (const mod of safeModules) {
    pieces.push(mod.title || '');
    const topics = Array.isArray(mod.topics) ? mod.topics : [];
    for (const top of topics) {
      topicsCreated += 1;
      pieces.push(top.title || '');
      if (top.highYieldNote) pieces.push(top.highYieldNote);
      if (top.examFocusNotes) pieces.push(top.examFocusNotes);
      if (Array.isArray(top.subtopics)) {
        subtopicsCaptured += top.subtopics.length;
        pieces.push(...top.subtopics);
      }
      if (Array.isArray(top.objectives)) {
        objectivesCaptured += top.objectives.length;
        pieces.push(...top.objectives);
      }
      if (Array.isArray(top.learningSteps)) {
        pieces.push(...top.learningSteps);
      }
    }
  }

  const haystackNormalized = normalizeTextForMatch(pieces.join(' '));
  const haystackTokenSet = new Set(haystackNormalized.split(' ').filter(Boolean));

  const signals = extractSourceSignals(rawText);
  const sourceSectionsDetected = signals.filter((s) => s.kind === 'section').length;

  if (signals.length === 0) {
    return {
      coveragePercent: 100,
      sourceSignalsTotal: 0,
      sourceSignalsMatched: 0,
      sourceSectionsDetected: Math.max(1, safeModules.length),
      modulesCreated: safeModules.length,
      topicsCreated,
      subtopicsCaptured,
      objectivesCaptured,
      recoveredItemsCount: 0,
      missingSignals: [],
    };
  }

  const missingSignals = [];
  let matched = 0;
  for (const sig of signals) {
    if (isSignalCovered(sig, haystackNormalized, haystackTokenSet)) {
      matched += 1;
    } else {
      missingSignals.push({
        kind: sig.kind,
        section: sig.section,
        text: sig.text,
      });
    }
  }

  const coveragePercent = Math.round((matched / signals.length) * 100);
  return {
    coveragePercent,
    sourceSignalsTotal: signals.length,
    sourceSignalsMatched: matched,
    sourceSectionsDetected: sourceSectionsDetected || safeModules.length,
    modulesCreated: safeModules.length,
    topicsCreated,
    subtopicsCaptured,
    objectivesCaptured,
    recoveredItemsCount: 0,
    missingSignals: missingSignals.slice(0, 40),
  };
}

function buildChunkStructuringPrompt({
  chunkText,
  chunkIndex,
  totalChunks,
  subject,
  courseCode,
  educationLevel,
  level,
  term,
  examType,
  weeklyHours,
}) {
  return `You are a precision Nigerian Academic Curriculum Architect (NERDC / WAEC / JAMB UTME / NECO / NUC).
You are processing PART ${chunkIndex + 1} of ${totalChunks} of a source syllabus/scheme of work.

TARGET CONTEXT:
- Subject / Course: ${subject}${courseCode ? ` (${courseCode})` : ''}
- Education Level: ${educationLevel}
- Class / Level: ${level}
- Term / Exam Focus: ${term || examType}
- Weekly Study Pace: ${weeklyHours} hours/week

SOURCE SYLLABUS EXCERPT (PART ${chunkIndex + 1} OF ${totalChunks}):
"""
${chunkText}
"""

CRITICAL ZERO-OMISSION RULES (MANDATORY — VIOLATION CAUSES FAILURE):
1. NEVER SUMMARIZE AWAY OR DROP ANY SYLLABUS ITEM:
   - Every numbered section / unit / week / chapter in the excerpt MUST become its own module (preserve original section title & order).
   - Every lettered item ((a), (b), (c), (d), (e)...), bullet point, or distinct sub-heading MUST become its OWN atomic study topic. NEVER merge two distinct lettered topics (e.g., never combine "Boiling and melting points" or "Elements, compounds and mixtures" or "Chemical and physical changes" into "Pure and Impure Substances").
2. PRESERVE EVERY ENUMERATED SUB-CONCEPT & TECHNIQUE (100% FIDELITY):
   - Whenever a source line lists specific methods, laws, compounds, formulas, or processes (e.g., "evaporation, simple and fractional distillation, sublimation, filtration, crystallization, paper and column chromatography, simple and fractional crystallization, magnetization, decantation"), EVERY SINGLE ONE MUST appear explicitly in the topic's "subtopics" array.
   - DENSE-TOPIC AUTO-SPLIT: If a single lettered item enumerates 6 or more distinct processes/concepts, split it cleanly into 2 focused, study-ready topics (e.g., "Separation Processes: Thermal & Phase-Change Methods" and "Separation Processes: Mechanical, Magnetic & Chromatographic Methods") so a student can study them thoroughly without cognitive overload — while preserving 100% of the named items across their "subtopics" arrays!
3. PRESERVE VERBATIM EXAM OBJECTIVES:
   - Whenever the source includes "Objectives:" / "Candidates should be able to:" / (i), (ii), (iii)..., map EVERY SINGLE objective verbatim (cleanly formatted) to its matching topic(s) in "objectives". Do NOT drop any objective.
   - If the source has no explicit objectives, write 2–4 concrete, measurable exam objectives per topic.
4. BUILD A WORKABLE STUDY ROADMAP FOR EACH TOPIC:
   - Provide 3–4 progressive "learningSteps" ordered from foundational intuition -> core principles/equations -> worked examples/comparisons -> exam-style drills.
   - Provide a concise "examFocusNotes" string highlighting key formulas, distinctions, or common exam traps tested in ${examType || term || 'exams'}.
   - Flag high-frequency exam topics with "isHighYield": true and a specific "highYieldNote".

OUTPUT FORMAT:
Return EXCLUSIVELY a single valid JSON object (no markdown fences, no commentary):
{
  "subject": "${subject}",
  "overview": "Concise 1-2 sentence overview covering this syllabus.",
  "modules": [
    {
      "id": "mod_1",
      "title": "Exact Section / Module Title",
      "order": 1,
      "estimatedHours": 8,
      "topics": [
        {
          "id": "top_1_1",
          "title": "Specific Atomic Topic Title",
          "order": 1,
          "weekNumber": 1,
          "isHighYield": true,
          "highYieldNote": "Why examiners frequently test this",
          "estimatedHours": 2,
          "subtopics": [
            "Specific named sub-concept / method / law 1",
            "Specific named sub-concept / method / law 2"
          ],
          "objectives": [
            "Verbatim or concrete measurable exam objective 1",
            "Verbatim or concrete measurable exam objective 2"
          ],
          "learningSteps": [
            "Step 1: Foundational concept & everyday intuition",
            "Step 2: Core principles, distinctions, or equations",
            "Step 3: Guided step-by-step worked examples",
            "Step 4: Exam-style drills & application"
          ],
          "examFocusNotes": "Key distinction, formula, or common exam trap to watch out for."
        }
      ]
    }
  ]
}`;
}

function buildGapRecoveryPrompt({
  subject,
  level,
  examType,
  modules,
  missingSignals,
  sourceExcerpt,
}) {
  const existingSummary = modules
    .map((m, idx) => {
      const tTitles = (m.topics || []).map((t) => t.title).join('; ');
      return `Module ${idx}: "${m.title}" -> Topics: [${tTitles}]`;
    })
    .join('\n');

  const missingList = missingSignals
    .map((s, idx) => `${idx + 1}. [${s.kind.toUpperCase()} | Section: ${s.section}] ${s.text}`)
    .join('\n');

  return `You are a Curriculum Completeness Auditor for ${subject} (${level} - ${examType}).
Our first parsing pass accidentally missed several items from the source syllabus. Your job is to recover 100% of those missing items without duplicating existing topics.

EXISTING MODULES:
${existingSummary}

MISSING SOURCE ITEMS THAT MUST BE RECOVERED:
${missingList}

RELEVANT SOURCE CONTEXT:
"""
${sourceExcerpt.slice(0, 12000)}
"""

INSTRUCTIONS:
- For each missing TOPIC or SECTION, create a complete topic object (with title, subtopics, objectives, learningSteps, examFocusNotes, estimatedHours, isHighYield) and specify "targetModuleIndex" (0-based index into EXISTING MODULES above, or -1 to append a new module with "newModuleTitle").
- For each missing CONCEPT or OBJECTIVE that belongs inside an already-existing topic, list it under "topicPatches" with "moduleIndex", "topicTitleMatch", "addSubtopics", and "addObjectives".

Return EXCLUSIVELY a valid JSON object:
{
  "addedTopics": [
    {
      "targetModuleIndex": 0,
      "newModuleTitle": null,
      "topic": {
        "title": "Recovered Atomic Topic Title",
        "isHighYield": true,
        "highYieldNote": "Frequently tested in exams",
        "estimatedHours": 2,
        "subtopics": ["Named sub-concept 1", "Named sub-concept 2"],
        "objectives": ["Verbatim missing objective"],
        "learningSteps": ["Step 1...", "Step 2...", "Step 3..."],
        "examFocusNotes": "Key distinction or exam trap"
      }
    }
  ],
  "topicPatches": [
    {
      "moduleIndex": 0,
      "topicTitleMatch": "Existing Topic Title",
      "addSubtopics": ["Missing named process 1"],
      "addObjectives": ["Missing verbatim objective 1"]
    }
  ]
}`;
}

async function runWithConcurrency(items, concurrency, workerFn) {
  const results = new Array(items.length);
  let nextIdx = 0;

  async function runner() {
    while (true) {
      const current = nextIdx++;
      if (current >= items.length) break;
      results[current] = await workerFn(items[current], current);
    }
  }

  const poolSize = Math.min(Math.max(1, concurrency), items.length);
  await Promise.all(Array.from({ length: poolSize }, () => runner()));
  return results;
}

function mergeModuleLists(chunkResults) {
  const merged = [];
  let detectedSubject = '';
  const overviews = [];

  for (const res of chunkResults) {
    if (!res) continue;
    if (!detectedSubject && res.subject) detectedSubject = String(res.subject).trim();
    if (res.overview) overviews.push(String(res.overview).trim());

    const mods = Array.isArray(res.modules) ? res.modules : [];
    for (const mod of mods) {
      if (!mod || !Array.isArray(mod.topics) || mod.topics.length === 0) continue;
      const cleanTitle = String(mod.title || '').replace(/\s*\(continued\)\s*$/i, '').trim();
      const normTitle = normalizeTextForMatch(cleanTitle);
      const prev = merged[merged.length - 1];

      // Merge continuation chunks of the same oversized section
      if (prev && normalizeTextForMatch(prev.title) === normTitle) {
        prev.topics.push(...mod.topics);
      } else {
        merged.push({
          ...mod,
          title: cleanTitle || `Module ${merged.length + 1}`,
          topics: [...mod.topics],
        });
      }
    }
  }

  return {
    subject: detectedSubject,
    overview: overviews[0] || '',
    modules: merged,
  };
}

function applyGapRecovery(modules, recoveryData) {
  if (!recoveryData || typeof recoveryData !== 'object') return 0;
  let recoveredCount = 0;

  // 1. Apply patches to existing topics first
  const patches = Array.isArray(recoveryData.topicPatches) ? recoveryData.topicPatches : [];
  for (const patch of patches) {
    const mIdx = Number(patch.moduleIndex);
    if (!Number.isInteger(mIdx) || mIdx < 0 || mIdx >= modules.length) continue;
    const mod = modules[mIdx];
    const topics = Array.isArray(mod.topics) ? mod.topics : [];
    const targetNorm = normalizeTextForMatch(patch.topicTitleMatch || '');
    const targetTopic =
      topics.find((t) => normalizeTextForMatch(t.title) === targetNorm) ||
      topics.find((t) => normalizeTextForMatch(t.title).includes(targetNorm) && targetNorm.length >= 4) ||
      topics[topics.length - 1];

    if (!targetTopic) continue;

    if (Array.isArray(patch.addSubtopics)) {
      if (!Array.isArray(targetTopic.subtopics)) targetTopic.subtopics = [];
      const existingSet = new Set(targetTopic.subtopics.map(normalizeTextForMatch));
      for (const s of patch.addSubtopics) {
        const clean = String(s || '').trim();
        if (clean && !existingSet.has(normalizeTextForMatch(clean))) {
          targetTopic.subtopics.push(clean);
          existingSet.add(normalizeTextForMatch(clean));
          recoveredCount += 1;
        }
      }
    }

    if (Array.isArray(patch.addObjectives)) {
      if (!Array.isArray(targetTopic.objectives)) targetTopic.objectives = [];
      const existingSet = new Set(targetTopic.objectives.map(normalizeTextForMatch));
      for (const o of patch.addObjectives) {
        const clean = String(o || '').trim();
        if (clean && !existingSet.has(normalizeTextForMatch(clean))) {
          targetTopic.objectives.push(clean);
          existingSet.add(normalizeTextForMatch(clean));
          recoveredCount += 1;
        }
      }
    }
  }

  // 2. Append missing atomic topics to target modules (or create new module)
  const additions = Array.isArray(recoveryData.addedTopics) ? recoveryData.addedTopics : [];
  for (const add of additions) {
    if (!add || !add.topic || !add.topic.title) continue;
    const mIdx = Number(add.targetModuleIndex);
    if (Number.isInteger(mIdx) && mIdx >= 0 && mIdx < modules.length) {
      const mod = modules[mIdx];
      const existingTitles = new Set((mod.topics || []).map((t) => normalizeTextForMatch(t.title)));
      if (!existingTitles.has(normalizeTextForMatch(add.topic.title))) {
        mod.topics.push(add.topic);
        recoveredCount += 1;
      }
    } else {
      modules.push({
        id: `mod_${modules.length + 1}`,
        title: String(add.newModuleTitle || `Module ${modules.length + 1}`).trim(),
        order: modules.length + 1,
        topics: [add.topic],
      });
      recoveredCount += 1;
    }
  }

  return recoveredCount;
}

/**
 * Full Lossless Map-Reduce Parser Orchestrator.
 */
async function parseSyllabusWithMapReduce({
  providerCfg,
  callLLM,
  cleanAndParseJson,
  schemeText,
  subject,
  courseCode,
  examType,
  level,
  term,
  educationLevel,
  weeklyHours,
}) {
  const { chunks } = batchSectionsIntoChunks(schemeText);
  const totalChunks = chunks.length;

  const parseSingleChunk = async (chunk) => {
    const prompt = buildChunkStructuringPrompt({
      chunkText: chunk.text,
      chunkIndex: chunk.chunkIndex,
      totalChunks,
      subject,
      courseCode,
      educationLevel,
      level,
      term,
      examType,
      weeklyHours,
    });

    let lastErr = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const raw = await callLLM(
          {
            ...providerCfg,
            temperature: attempt === 0 ? 0.2 : 0.1,
            maxTokens: 8192,
            jsonMode: true,
          },
          [
            {
              role: 'system',
              content:
                'You are a lossless academic curriculum structuring engine. Preserve EVERY topic, sub-concept, enumerated method, and exam objective from the source text. Return strictly valid JSON only.',
            },
            { role: 'user', content: prompt },
          ]
        );
        return cleanAndParseJson(raw);
      } catch (err) {
        lastErr = err;
        console.warn(`[CurriculumParser] Chunk ${chunk.chunkIndex + 1}/${totalChunks} attempt ${attempt + 1} failed:`, err.message);
      }
    }
    throw lastErr || new Error(`Chunk ${chunk.chunkIndex + 1} failed to parse.`);
  };

  const chunkResults = await runWithConcurrency(chunks, 3, parseSingleChunk);
  const merged = mergeModuleLists(chunkResults);

  if (merged.modules.length === 0) {
    throw new Error('Curriculum parsing returned no modules.');
  }

  // Deterministic completeness audit
  let coverageReport = auditSyllabusCoverage(schemeText, merged.modules);
  let recoveredItemsCount = 0;

  // Automatic Gap-Recovery Pass if coverage < 92% or any section/topic was dropped
  const hasCriticalMissing =
    coverageReport.coveragePercent < 92 ||
    coverageReport.missingSignals.some((s) => s.kind === 'section' || s.kind === 'topic');

  if (hasCriticalMissing && coverageReport.missingSignals.length > 0) {
    try {
      const recoveryPrompt = buildGapRecoveryPrompt({
        subject: merged.subject || subject,
        level,
        examType: term || examType,
        modules: merged.modules,
        missingSignals: coverageReport.missingSignals.slice(0, 30),
        sourceExcerpt: schemeText,
      });

      const recoveryRaw = await callLLM(
        {
          ...providerCfg,
          temperature: 0.15,
          maxTokens: 6000,
          jsonMode: true,
        },
        [
          {
            role: 'system',
            content: 'You are a curriculum gap-recovery engine. Return strictly valid JSON only.',
          },
          { role: 'user', content: recoveryPrompt },
        ]
      );

      const recoveryJson = cleanAndParseJson(recoveryRaw);
      recoveredItemsCount = applyGapRecovery(merged.modules, recoveryJson);
      coverageReport = auditSyllabusCoverage(schemeText, merged.modules);
      coverageReport.recoveredItemsCount = recoveredItemsCount;
    } catch (recErr) {
      console.warn('[CurriculumParser] Gap-recovery pass skipped due to error:', recErr.message);
    }
  }

  return {
    parsed: {
      subject: merged.subject || subject,
      examType,
      level,
      term: term || examType,
      overview:
        merged.overview ||
        `Comprehensive, exam-aligned learning roadmap for ${merged.subject || subject} (${term || examType}).`,
      modules: merged.modules,
    },
    coverageReport: {
      ...coverageReport,
      chunksProcessed: totalChunks,
      recoveredItemsCount,
    },
  };
}

/**
 * Generates a richer breakdown or splits a single broad topic into focused sub-topics on demand.
 */
async function expandOrSplitTopicWithAI({
  providerCfg,
  callLLM,
  cleanAndParseJson,
  subject,
  level,
  examType,
  moduleTitle,
  topic,
  mode = 'deepen', // 'deepen' | 'split'
}) {
  const existingSubs = Array.isArray(topic.subtopics) ? topic.subtopics.join(', ') : '';
  const existingObjs = Array.isArray(topic.objectives) ? topic.objectives.join('; ') : '';

  const prompt =
    mode === 'split'
      ? `Split the dense curriculum topic "${topic.title}" (under Module "${moduleTitle}" of ${subject}, ${level}, ${examType}) into 2 to 3 focused, bite-sized atomic study topics so a student can master every concept thoroughly without overload.
Existing subtopics: ${existingSubs || 'None'}
Existing objectives: ${existingObjs || 'None'}

Preserve ALL existing subtopics and objectives across the resulting topics, and enrich each with complete subtopics[], objectives[], learningSteps[], and examFocusNotes.
Return EXCLUSIVELY valid JSON:
{
  "topics": [
    {
      "title": "Focused Topic Title",
      "estimatedHours": 2,
      "isHighYield": true,
      "highYieldNote": "Why tested",
      "subtopics": ["Sub-concept 1", "Sub-concept 2"],
      "objectives": ["Measurable objective 1", "Measurable objective 2"],
      "learningSteps": ["Step 1...", "Step 2...", "Step 3...", "Step 4..."],
      "examFocusNotes": "Key distinction or formula"
    }
  ]
}`
      : `Deepen and enrich the curriculum topic "${topic.title}" (under Module "${moduleTitle}" of ${subject}, ${level}, ${examType}) into a complete, exam-ready study breakdown.
Existing subtopics: ${existingSubs || 'None'}
Existing objectives: ${existingObjs || 'None'}

Preserve all existing subtopics and objectives, add any essential sub-concepts a ${level} student MUST study to pass ${examType}, and provide 4 clear progressive learningSteps + concise examFocusNotes.
Return EXCLUSIVELY valid JSON:
{
  "topics": [
    {
      "title": "${topic.title}",
      "estimatedHours": ${Number(topic.estimatedHours) || 2},
      "isHighYield": ${Boolean(topic.isHighYield)},
      "highYieldNote": "Specific exam relevance",
      "subtopics": ["Sub-concept 1", "Sub-concept 2", "..."],
      "objectives": ["Objective 1", "Objective 2", "..."],
      "learningSteps": ["Step 1...", "Step 2...", "Step 3...", "Step 4..."],
      "examFocusNotes": "Key formulas, distinctions, or exam traps"
    }
  ]
}`;

  const raw = await callLLM(
    { ...providerCfg, temperature: 0.25, maxTokens: 3500, jsonMode: true },
    [
      {
        role: 'system',
        content: 'You are an expert Nigerian academic curriculum architect. Return strictly valid JSON only.',
      },
      { role: 'user', content: prompt },
    ]
  );

  const parsed = cleanAndParseJson(raw);
  return Array.isArray(parsed.topics) ? parsed.topics : [];
}

module.exports = {
  splitIntoSyllabusSections,
  batchSectionsIntoChunks,
  extractSourceSignals,
  auditSyllabusCoverage,
  parseSyllabusWithMapReduce,
  expandOrSplitTopicWithAI,
};
