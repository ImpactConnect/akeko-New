/**
 * questionIngestNormalizer.js
 * Canonical answer-key-free question normalizer, multi-question chain & stimulus
 * detector, deterministic content/context hasher, external diagram re-hoster,
 * and safe chunked Firestore writer.
 */

const crypto = require('crypto');
const admin = require('firebase-admin');
const fetch = require('node-fetch');

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E'];

function sha256Hex(input) {
  return crypto.createHash('sha256').update(String(input || ''), 'utf8').digest('hex');
}

/**
 * Strips leading option labels like "A. ", "A.", "B) ", "C: ", "D - " without
 * mangling ordinary words starting with A-E (e.g., "A plant...", "A-level").
 */
function stripOptionPrefix(opt) {
  return String(opt ?? '')
    .trim()
    .replace(/^[A-Ea-e]\s*[.):]\s*/, '')
    .replace(/^[A-Ea-e]\s+-\s+/, '')
    .trim();
}

/**
 * Checks whether an HTTP(S) URL is safe from SSRF (no loopback/private/metadata IPs).
 */
function isSafePublicHttpUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch (_) {
    return false;
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
  if (
    host === 'localhost' ||
    host === '::1' ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(host)
  ) {
    return false;
  }
  return true;
}

function isAlreadyHostedInFirebase(url) {
  const s = String(url || '').toLowerCase();
  return (
    s.includes('firebasestorage.googleapis.com') ||
    s.includes('storage.googleapis.com') ||
    s.includes('.firebasestorage.app')
  );
}

/**
 * Resolves an optional MCQ answer key ("B", "B. Abuja", or "Abuja") against clean options.
 * Returns "" (empty) when omitted — NEVER defaults to "A".
 */
function resolveOptionalAnswerKey(rawAnswer, cleanOptions, isTheory) {
  if (rawAnswer === undefined || rawAnswer === null) return null;
  const raw = String(rawAnswer).trim();
  if (!raw) return null;
  if (isTheory) return raw;

  // 1. Exact single option letter A-E
  const upper = raw.toUpperCase();
  if (/^[A-E]$/.test(upper)) {
    const idx = upper.charCodeAt(0) - 65;
    return idx < cleanOptions.length ? upper : upper;
  }

  // 2. Prefixed option string like "B. Abuja" or "Option C"
  const optionWordMatch = upper.match(/^(?:OPTION\s+)?([A-E])(?:[.):\s]|$)/);
  if (optionWordMatch && raw.length <= 4) {
    return optionWordMatch[1];
  }
  const leadPrefixMatch = raw.match(/^([A-Ea-e])\s*[.):]\s*(.+)$/);
  if (leadPrefixMatch) {
    const letter = leadPrefixMatch[1].toUpperCase();
    const idx = letter.charCodeAt(0) - 65;
    if (idx >= 0 && idx < cleanOptions.length) return letter;
  }

  // 3. Full option text match (case-insensitive, stripped)
  const strippedTarget = stripOptionPrefix(raw).toLowerCase();
  if (strippedTarget && Array.isArray(cleanOptions)) {
    const matchIdx = cleanOptions.findIndex(
      (o) => stripOptionPrefix(o).toLowerCase() === strippedTarget
    );
    if (matchIdx >= 0 && matchIdx < OPTION_LETTERS.length) {
      return OPTION_LETTERS[matchIdx];
    }
  }

  return null;
}

/**
 * Normalizes Theory sub-questions from any supported input shape:
 * - `sub_questions: [{ id, label, text, image_url, answer, max_marks }]`
 * - `subQuestions: [{ id, label, prompt, maxMarks, markingPoints }]`
 * - Scraper `questions: [{ part: "a", text: "..." }]`
 */
function normalizeSubQuestions(rawItem, questionNumber) {
  const rawList = Array.isArray(rawItem.sub_questions)
    ? rawItem.sub_questions
    : Array.isArray(rawItem.subQuestions)
      ? rawItem.subQuestions
      : Array.isArray(rawItem.questions)
        ? rawItem.questions
        : [];

  if (rawList.length === 0) return [];

  const qPrefix = questionNumber ? String(questionNumber) : '';
  return rawList
    .filter((sq) => sq && typeof sq === 'object')
    .map((sq, idx) => {
      const rawPart = String(sq.label || sq.part || String.fromCharCode(97 + idx)).trim();
      const label =
        qPrefix && /^[a-z]$/i.test(rawPart) ? `${qPrefix}${rawPart.toLowerCase()}` : rawPart;
      const text = String(sq.text || sq.prompt || sq.question || '').trim();
      const mediaUrl = sq.media_url || sq.image_url || sq.imageUrl || null;
      const maxMarks = Number(sq.max_marks || sq.maxMarks || 5) || 5;
      const markingPoints = Array.isArray(sq.markingPoints || sq.marking_points)
        ? (sq.markingPoints || sq.marking_points).map((m) => String(m).trim()).filter(Boolean)
        : [];
      const modelAnswer = sq.answer ? String(sq.answer).trim() : null;

      return {
        id: String(sq.id || label || `part_${idx + 1}`),
        label,
        text,
        media_url: mediaUrl ? String(mediaUrl).trim() : null,
        image_url: mediaUrl ? String(mediaUrl).trim() : null,
        max_marks: maxMarks,
        ...(markingPoints.length > 0 ? { marking_points: markingPoints } : {}),
        ...(modelAnswer ? { answer: modelAnswer } : {}),
      };
    })
    .filter((sq) => Boolean(sq.text || sq.media_url));
}

function detectMarkdownTable(text) {
  const s = String(text || '');
  return /\|.+\|\s*\n\s*\|[\s:\-|]+\|/.test(s) || (s.match(/\|/g) || []).length >= 4;
}

function detectClozePassage(text) {
  const s = String(text || '');
  return /(?:_{2,}|-{2,})\s*\d{1,3}\s*(?:_{2,}|-{2,})|\(\s*\d{1,3}\s*\)\s*_{2,}|\[\s*\d{1,3}\s*\]/.test(
    s
  );
}

/**
 * Extracts explicit question number ranges from instruction/passage/question text,
 * e.g. "Use the diagram above to answer questions 11 - 14" or "Questions 6 to 10".
 */
function parseExplicitQuestionRange(...texts) {
  const combined = texts.filter(Boolean).join('\n');
  if (!combined) return null;

  const rangeRegex =
    /\bquestions?\s+(\d{1,3})\s*(?:[-–—]|to|through|and)\s*(\d{1,3})\b/i;
  const m = combined.match(rangeRegex);
  if (m) {
    const start = parseInt(m[1], 10);
    const end = parseInt(m[2], 10);
    if (!Number.isNaN(start) && !Number.isNaN(end) && end >= start && end - start <= 25) {
      return [start, end];
    }
  }
  return null;
}

/**
 * Detects if a question text or instruction refers backward to a preceding diagram,
 * table, passage, equation, experiment, or question number.
 */
function detectBackwardContextReference(questionText, instruction) {
  const combined = `${instruction || ''} ${questionText || ''}`.trim();
  if (!combined) return null;

  const explicitPrevQ = combined.match(/\b(?:in|from)\s+question\s+(\d{1,3})\b/i);
  if (explicitPrevQ) {
    return { type: 'question_ref', refNumber: parseInt(explicitPrevQ[1], 10) };
  }

  const abovePattern =
    /\b(?:the\s+)?(?:diagram|figure|fig\.?|graph|table|chart|circuit|equation|reaction|setup|experimental\s+setup|illustration|structure|map|extract|poem|passage|information|data)\s+(?:shown\s+)?above\b/i;
  if (abovePattern.test(combined)) {
    return { type: 'above_ref' };
  }

  return null;
}

function computeContextHash(q) {
  return sha256Hex(
    JSON.stringify({
      q: q.question_text || '',
      opts: q.options || [],
      inst: q.instruction || '',
      pass: q.passage || '',
      media: q.media_url || '',
      alt: q.media_alt || '',
      stim: q.stimulus_id || '',
      deps: Array.isArray(q.depends_on_questions) ? q.depends_on_questions : [],
      subs: (q.sub_questions || []).map((s) => ({ l: s.label, t: s.text, m: s.media_url })),
    })
  );
}

function computeContentHash(examType, subject, q) {
  return sha256Hex(
    [
      String(examType || '').trim().toUpperCase(),
      String(subject || '').trim().toLowerCase(),
      String(q.year || 'Unknown').trim(),
      String(q.type || 'MCQ').trim().toUpperCase(),
      String(q.question_number || 0),
      String(q.question_text || '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, ' '),
    ].join('||')
  );
}

/**
 * Normalizes an array of raw question objects, validates structural completeness
 * (WITHOUT requiring `correct_answer`), and links multi-question chains/stimuli.
 */
function normalizeAndLinkQuestions(rawList, options = {}) {
  const examType = String(options.examType || '').trim();
  const subject = String(options.subject || '').trim();
  const defaultYear = options.year ? String(options.year).trim() : null;
  const forcedType = options.questionType ? String(options.questionType).trim() : null;

  if (!Array.isArray(rawList)) {
    return {
      valid: false,
      errors: ['Input must be a JSON array of question objects.'],
      warnings: [],
      questions: [],
      stimuli: [],
    };
  }

  const errors = [];
  const warnings = [];
  const normalized = [];

  // Track auto-numbering per (year, type) bucket so mixed-year JSON uploads stay sequential per year
  const countersByBucket = new Map();

  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      errors.add ? errors.add(`Item ${i + 1}: Not a valid question object.`) : errors.push(`Item ${i + 1}: Not a valid question object.`);
      continue;
    }

    const year = String(defaultYear || item.year || 'Unknown').trim() || 'Unknown';
    const rawOpts = Array.isArray(item.options)
      ? item.options
          .map((o) => stripOptionPrefix(o))
          .filter((o) => o.length > 0)
      : [item.optionA, item.optionB, item.optionC, item.optionD, item.optionE]
          .filter((v) => v !== undefined && v !== null && String(v).trim() !== '')
          .map((v) => stripOptionPrefix(v));

    const itemTypeRaw = String(item.type || item.question_type || forcedType || '').trim().toLowerCase();
    const hasSubPartsInput =
      Array.isArray(item.sub_questions) ||
      Array.isArray(item.subQuestions) ||
      Array.isArray(item.questions);
    const isTheory =
      itemTypeRaw === 'theory' ||
      itemTypeRaw === 'essay' ||
      (itemTypeRaw !== 'mcq' && rawOpts.length === 0 && hasSubPartsInput);
    const canonicalType = isTheory ? 'Theory' : 'MCQ';

    const bucketKey = `${year}__${canonicalType}`;
    const nextSeq = (countersByBucket.get(bucketKey) || 0) + 1;

    let qNum = null;
    if (item.question_number !== undefined && item.question_number !== null && String(item.question_number).trim() !== '') {
      const parsedNum = parseInt(String(item.question_number).replace(/[^\d]/g, ''), 10);
      if (!Number.isNaN(parsedNum) && parsedNum > 0) {
        qNum = parsedNum;
      }
    }
    if (!qNum) {
      qNum = nextSeq;
    }
    countersByBucket.set(bucketKey, Math.max(nextSeq, qNum));

    const subQuestions = normalizeSubQuestions(item, qNum);
    let questionText = String(item.question_text || item.question || item.text || item.q || '').trim();
    let instruction = String(
      item.instruction || item.context || item.instruction_text || item.section_text || ''
    ).trim();
    const passage = String(item.passage || item.passage_text || '').trim();
    const mediaUrl = String(
      item.media_url || item.image_url || item.imageUrl || item.image || ''
    ).trim();

    // Scraper compatibility: if a Theory item put prompt in `instruction`/`passage` + `questions` sub-parts
    // and omitted top-level `question_text`, synthesize a clean header instead of failing validation
    if (!questionText && isTheory && subQuestions.length > 0) {
      if (instruction) {
        questionText = instruction;
        instruction = '';
      } else {
        questionText = `Answer all parts of Question ${qNum}:`;
      }
    }

    // Scraper compatibility: if questionText IS purely "Use the diagram above to answer..." and there is no separate question, keep it valid
    if (!questionText && subQuestions.length === 0) {
      errors.push(`Question ${i + 1} (Q#${qNum}): Missing question_text.`);
      continue;
    }

    if (!isTheory && rawOpts.length < 2) {
      errors.push(`Question ${i + 1} (Q#${qNum}): MCQ must include at least 2 options.`);
      continue;
    }

    const cleanOptions = isTheory ? [] : rawOpts.slice(0, 5);
    const optionalAnswer = resolveOptionalAnswerKey(
      item.correct_answer ?? item.correctAnswer ?? item.correct_option ?? item.answer,
      cleanOptions,
      isTheory
    );

    const rawTopic = String(item.topic || '').trim();
    const topic =
      rawTopic && !['general', 'unknown', 'misc'].includes(rawTopic.toLowerCase())
        ? rawTopic
        : null;
    const rawDifficulty = String(item.difficulty || '').trim().toLowerCase();
    const difficulty = ['easy', 'medium', 'hard'].includes(rawDifficulty) ? rawDifficulty : null;

    if (item.has_diagram === true && !mediaUrl) {
      warnings.push(
        `Year ${year} Q#${qNum}: PDF extractor flagged a diagram ("${item.diagram_description || 'diagram referenced'}"), but no image is attached yet.`
      );
    }

    const rawStimRef =
      item.stimulus_ref || item.stimulus_id || item.stimulusId || item.passage_id || null;
    const rawDeps = Array.isArray(item.depends_on_questions)
      ? item.depends_on_questions
          .map((n) => parseInt(String(n), 10))
          .filter((n) => Number.isFinite(n) && n > 0)
      : [];
    const mediaAlt = item.media_alt || item.diagram_description || null;

    normalized.push({
      _doc_id: item._docId ? String(item._docId) : null,
      exam_type: examType || item.exam_type || null,
      subject: subject || item.subject || null,
      year,
      type: canonicalType,
      question_number: qNum,
      question_text: questionText,
      question: questionText, // Dual-field compatibility for legacy readers
      instruction: instruction || null,
      passage: passage || null,
      section_text: passage || null,
      options: cleanOptions,
      sub_questions: subQuestions,
      media_url: mediaUrl || null,
      media_alt: mediaAlt ? String(mediaAlt).trim() : null,
      correct_answer: optionalAnswer,
      explanation: item.explanation ? String(item.explanation).trim() : null,
      topic,
      difficulty,
      has_diagram: Boolean(mediaUrl || item.has_diagram),
      diagram_description: mediaAlt ? String(mediaAlt).trim() : null,
      stimulus_id: rawStimRef ? String(rawStimRef).trim() : null,
      stimulus_type: item.stimulus_type || item.stimulusType || null,
      stimulus_title: item.stimulus_title || item.stimulusTitle || null,
      chain_mode: item.chain_mode || null,
      group_order: item.group_order || item.groupOrder || null,
      group_range: Array.isArray(item.group_range) ? item.group_range : null,
      depends_on_questions: rawDeps,
    });
  }

  // ==================== MULTI-QUESTION CHAIN & STIMULUS LINKING ====================
  const stimuliMap = new Map();

  // Pass 0: Hydrate explicit JSON v2.0 `options.stimuli[]` declarations first
  const explicitStimuli = Array.isArray(options.stimuli) ? options.stimuli : [];
  if (explicitStimuli.length > 0) {
    const stimIdRemap = new Map();
    for (let sIdx = 0; sIdx < explicitStimuli.length; sIdx++) {
      const st = explicitStimuli[sIdx];
      if (!st || typeof st !== 'object') continue;
      const rawId = String(st.id || st.ref_id || `stim_v2_${sIdx + 1}`).trim();
      const stYear = String(defaultYear || st.year || (normalized[0] && normalized[0].year) || 'Unknown').trim();
      const canonicalId = rawId.startsWith('stim_')
        ? rawId
        : `stim_${stYear}_${sha256Hex(`${stYear}:${rawId}:${st.title || ''}`).slice(0, 12)}`;
      stimIdRemap.set(rawId, canonicalId);

      const stPassage = String(st.content_markdown || st.passage || st.text || '').trim() || null;
      const stInstruction = String(st.instruction || '').trim() || null;
      const stMedia = String(st.media_url || st.image_url || '').trim() || null;
      const stMediaAlt = String(st.media_alt || '').trim() || null;
      const stType = String(
        st.stimulus_type ||
          (stPassage && detectClozePassage(stPassage)
            ? 'cloze'
            : stMedia
              ? 'diagram'
              : stInstruction && detectMarkdownTable(stInstruction)
                ? 'table'
                : 'passage')
      )
        .trim()
        .toLowerCase();
      const stChainMode = String(
        st.chain_mode || (stType === 'cloze' ? 'cloze_blanks' : 'shared_exhibit')
      )
        .trim()
        .toLowerCase();
      const assigned = Array.isArray(st.assigned_questions)
        ? st.assigned_questions
            .map((n) => parseInt(String(n), 10))
            .filter((n) => Number.isFinite(n) && n > 0)
            .sort((a, b) => a - b)
        : [];
      const rangeArr = assigned.length > 0 ? [assigned[0], assigned[assigned.length - 1]] : null;

      stimuliMap.set(canonicalId, {
        id: canonicalId,
        year: stYear,
        stimulus_type: stType,
        chain_mode: stChainMode,
        title: String(st.title || `${stType.toUpperCase()} Exhibit`).trim(),
        instruction: stInstruction,
        content_markdown: stPassage,
        passage: stPassage,
        media_url: stMedia,
        media_alt: stMediaAlt,
        assigned_questions: assigned,
        group_range: rangeArr,
      });
    }

    // Bind questions referencing explicit stimuli (by `stimulus_ref`/`stimulus_id` or `assigned_questions`)
    for (const q of normalized) {
      let targetSid = q.stimulus_id ? stimIdRemap.get(q.stimulus_id) || q.stimulus_id : null;
      if (!targetSid) {
        for (const [sid, stObj] of stimuliMap.entries()) {
          if (
            (stObj.year === q.year || stObj.year === 'Unknown') &&
            stObj.assigned_questions.includes(q.question_number)
          ) {
            targetSid = sid;
            break;
          }
        }
      }
      if (targetSid && stimuliMap.has(targetSid)) {
        const stObj = stimuliMap.get(targetSid);
        q.stimulus_id = targetSid;
        q.passage_id = targetSid;
        q.stimulus_type = stObj.stimulus_type;
        q.stimulus_title = stObj.title;
        q.chain_mode = q.chain_mode || stObj.chain_mode;
        if (!stObj.assigned_questions.includes(q.question_number)) {
          stObj.assigned_questions.push(q.question_number);
          stObj.assigned_questions.sort((a, b) => a - b);
        }
        stObj.group_range = [
          stObj.assigned_questions[0],
          stObj.assigned_questions[stObj.assigned_questions.length - 1],
        ];
        q.group_order = q.group_order || stObj.assigned_questions.indexOf(q.question_number) + 1;
        q.group_range = stObj.group_range;
        if (!q.passage && stObj.passage) {
          q.passage = stObj.passage;
          q.section_text = stObj.passage;
        }
        if (!q.instruction && stObj.instruction) {
          q.instruction = stObj.instruction;
        }
        if (!q.media_url && stObj.media_url) {
          q.media_url = stObj.media_url;
          q.has_diagram = true;
        }
        if (!q.media_alt && stObj.media_alt) {
          q.media_alt = stObj.media_alt;
        }
      }
    }
  }

  // Group by (year, type) and sort by question_number so range & sequential chains resolve accurately
  const byPartition = new Map();
  for (const q of normalized) {
    const key = `${q.year}__${q.type}`;
    if (!byPartition.has(key)) byPartition.set(key, []);
    byPartition.get(key).push(q);
  }

  for (const [, group] of byPartition.entries()) {
    group.sort((a, b) => (a.question_number || 0) - (b.question_number || 0));
    const byQNum = new Map();
    group.forEach((q) => byQNum.set(q.question_number, q));

    // Pass A: Explicit shared passages or identical shared media across >=2 questions in the same paper
    const sharedKeyBuckets = new Map();
    for (const q of group) {
      if (q.stimulus_id && !String(q.stimulus_id).startsWith('passage_1')) {
        // Respect pre-assigned deterministic stimulus_id
        continue;
      }
      const sig = q.passage && q.passage.length >= 25
        ? `passage::${q.year}::${q.passage.trim()}`
        : q.media_url
          ? `media::${q.year}::${q.media_url.trim()}`
          : null;
      if (!sig) continue;
      if (!sharedKeyBuckets.has(sig)) sharedKeyBuckets.set(sig, []);
      sharedKeyBuckets.get(sig).push(q);
    }

    for (const [sig, members] of sharedKeyBuckets.entries()) {
      const first = members[0];
      const explicitRange = parseExplicitQuestionRange(
        first.instruction,
        first.passage,
        first.question_text
      );
      if (members.length < 2 && !explicitRange) continue;

      const stimHash = sha256Hex(sig).slice(0, 12);
      const stimId = `stim_${first.year}_${stimHash}`;
      const isPassage = sig.startsWith('passage::');
      const stimType = isPassage
        ? detectClozePassage(first.passage)
          ? 'cloze'
          : 'passage'
        : detectMarkdownTable(first.instruction)
          ? 'table'
          : 'diagram';

      let targetMembers = [...members];
      if (explicitRange) {
        for (let n = explicitRange[0]; n <= explicitRange[1]; n++) {
          const cand = byQNum.get(n);
          if (cand && !targetMembers.includes(cand)) {
            targetMembers.push(cand);
          }
        }
        targetMembers.sort((a, b) => a.question_number - b.question_number);
      }

      const rangeArr = [
        targetMembers[0].question_number,
        targetMembers[targetMembers.length - 1].question_number,
      ];
      const title =
        stimType === 'cloze'
          ? `Cloze Passage (Questions ${rangeArr[0]}–${rangeArr[1]})`
          : stimType === 'passage'
            ? `Comprehension Passage (Questions ${rangeArr[0]}–${rangeArr[1]})`
            : stimType === 'table'
              ? `Reference Table (Questions ${rangeArr[0]}–${rangeArr[1]})`
              : `Shared Diagram (Questions ${rangeArr[0]}–${rangeArr[1]})`;

      stimuliMap.set(stimId, {
        id: stimId,
        year: first.year,
        stimulus_type: stimType,
        title,
        instruction: first.instruction || null,
        content_markdown: first.passage || null,
        passage: first.passage || null,
        media_url: first.media_url || null,
        assigned_questions: targetMembers.map((m) => m.question_number),
        group_range: rangeArr,
      });

      targetMembers.forEach((m, idx) => {
        m.stimulus_id = stimId;
        m.passage_id = stimId;
        m.stimulus_type = stimType;
        m.stimulus_title = title;
        m.group_order = idx + 1;
        m.group_range = rangeArr;
        if (!m.passage && first.passage) {
          m.passage = first.passage;
          m.section_text = first.passage;
        }
        if (!m.media_url && first.media_url) {
          m.media_url = first.media_url;
          m.has_diagram = true;
        }
        if (!m.instruction && first.instruction) {
          m.instruction = first.instruction;
        }
      });
    }

    // Pass B: Explicit range directives on instruction/table/diagram without duplicate passage/media
    for (const q of group) {
      const range = parseExplicitQuestionRange(q.instruction, q.passage, q.question_text);
      if (!range) continue;
      const [startN, endN] = range;
      const targetMembers = [];
      for (let n = startN; n <= endN; n++) {
        const cand = byQNum.get(n);
        if (cand) targetMembers.push(cand);
      }
      if (targetMembers.length < 2) continue;

      const anchor =
        targetMembers.find((m) => m.media_url || m.passage || m.instruction) || q;
      const stimId =
        anchor.stimulus_id ||
        `stim_${q.year}_${sha256Hex(`${q.year}:${startN}-${endN}:${anchor.instruction || anchor.passage || anchor.media_url || anchor.question_text}`).slice(0, 12)}`;
      const stimType = anchor.passage
        ? detectClozePassage(anchor.passage)
          ? 'cloze'
          : 'passage'
        : anchor.media_url
          ? 'diagram'
          : detectMarkdownTable(anchor.instruction)
            ? 'table'
            : 'chain';
      const title =
        stimType === 'diagram'
          ? `Shared Diagram (Questions ${startN}–${endN})`
          : stimType === 'table'
            ? `Shared Data / Table (Questions ${startN}–${endN})`
            : stimType === 'passage' || stimType === 'cloze'
              ? `Passage (Questions ${startN}–${endN})`
              : `Linked Context (Questions ${startN}–${endN})`;

      stimuliMap.set(stimId, {
        id: stimId,
        year: q.year,
        stimulus_type: stimType,
        title,
        instruction: anchor.instruction || null,
        content_markdown: anchor.passage || null,
        passage: anchor.passage || null,
        media_url: anchor.media_url || null,
        assigned_questions: targetMembers.map((m) => m.question_number),
        group_range: [startN, endN],
      });

      targetMembers.forEach((m, idx) => {
        m.stimulus_id = stimId;
        m.passage_id = stimId;
        m.stimulus_type = stimType;
        m.stimulus_title = title;
        m.group_order = idx + 1;
        m.group_range = [startN, endN];
        if (!m.media_url && anchor.media_url) {
          m.media_url = anchor.media_url;
          m.has_diagram = true;
        }
        if (!m.passage && anchor.passage) {
          m.passage = anchor.passage;
          m.section_text = anchor.passage;
        }
        if (!m.instruction && anchor.instruction) {
          m.instruction = anchor.instruction;
        }
      });
    }

    // Pass C: Implicit backward reference ("in the diagram above", "from question 11")
    for (let idx = 1; idx < group.length; idx++) {
      const curr = group[idx];
      const backRef = detectBackwardContextReference(curr.question_text, curr.instruction);
      if (!backRef) continue;

      let anchor = null;
      if (backRef.type === 'question_ref' && backRef.refNumber) {
        anchor = byQNum.get(backRef.refNumber) || null;
      } else if (!curr.media_url && !curr.passage) {
        // Look at immediately preceding question if it has context or belongs to a stimulus chain
        const prev = group[idx - 1];
        if (
          prev &&
          curr.question_number - prev.question_number <= 1 &&
          (prev.media_url || prev.passage || prev.instruction || prev.stimulus_id)
        ) {
          anchor = prev;
        }
      }

      if (!anchor || anchor === curr) continue;

      let stimId = anchor.stimulus_id;
      if (!stimId) {
        stimId = `stim_${anchor.year}_${sha256Hex(`${anchor.year}:${anchor.question_number}:${anchor.question_text}`).slice(0, 12)}`;
        const stimType = anchor.media_url
          ? 'diagram'
          : anchor.passage
            ? 'passage'
            : detectMarkdownTable(anchor.instruction)
              ? 'table'
              : 'chain';
        anchor.stimulus_id = stimId;
        anchor.passage_id = stimId;
        anchor.stimulus_type = stimType;
        anchor.group_order = 1;
        stimuliMap.set(stimId, {
          id: stimId,
          year: anchor.year,
          stimulus_type: stimType,
          title: `Chained Context (From Q${anchor.question_number})`,
          instruction: anchor.instruction || null,
          content_markdown: anchor.passage || null,
          passage: anchor.passage || null,
          media_url: anchor.media_url || null,
          assigned_questions: [anchor.question_number],
          group_range: [anchor.question_number, curr.question_number],
        });
      }

      const stimObj = stimuliMap.get(stimId);
      curr.stimulus_id = stimId;
      curr.passage_id = stimId;
      curr.stimulus_type = anchor.stimulus_type || 'chain';
      if (!curr.media_url && anchor.media_url) {
        curr.media_url = anchor.media_url;
        curr.has_diagram = true;
      }
      if (!curr.passage && anchor.passage) {
        curr.passage = anchor.passage;
        curr.section_text = anchor.passage;
      }
      if (!curr.instruction && anchor.instruction) {
        curr.instruction = anchor.instruction;
      }

      if (stimObj) {
        if (!stimObj.assigned_questions.includes(curr.question_number)) {
          stimObj.assigned_questions.push(curr.question_number);
          stimObj.assigned_questions.sort((a, b) => a - b);
        }
        stimObj.group_range = [
          stimObj.assigned_questions[0],
          stimObj.assigned_questions[stimObj.assigned_questions.length - 1],
        ];
        stimObj.title = `Linked Context (Questions ${stimObj.group_range[0]}–${stimObj.group_range[1]})`;
        // Refresh group_order & group_range on all linked members
        stimObj.assigned_questions.forEach((qn, pos) => {
          const member = byQNum.get(qn);
          if (member) {
            member.group_order = pos + 1;
            member.group_range = stimObj.group_range;
            member.stimulus_title = stimObj.title;
          }
        });
      }
    }
  }

  // Compute deterministic content_hash & context_hash on every question
  for (const q of normalized) {
    q.content_hash = computeContentHash(examType, subject, q);
    q.context_hash = computeContextHash(q);
  }

  return {
    valid: errors.length === 0 && normalized.length > 0,
    errors,
    warnings,
    questions: normalized,
    stimuli: Array.from(stimuliMap.values()),
  };
}

/**
 * Downloads external hotlinked images (e.g. myschool.ng) and re-hosts them into
 * Firebase Storage (`past_questions_media/{examType}/{subject}/{year}/{hash}.{ext}`)
 * so vision LLMs and Web/Mobile apps never face hotlink blocks or dead links.
 */
async function rehostExternalImages(questions, stimuli, { examType, subject }, warnings = []) {
  let bucket = null;
  try {
    bucket = admin.storage().bucket();
    if (!bucket || !bucket.name) return;
  } catch (_) {
    return;
  }

  const rehostedMap = new Map();
  const safeSeg = (s) =>
    String(s || 'general')
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .slice(0, 40);

  const rehostSingleUrl = async (rawUrl, year) => {
    const url = String(rawUrl || '').trim();
    if (!url || isAlreadyHostedInFirebase(url)) return url;
    if (rehostedMap.has(url)) return rehostedMap.get(url);
    if (!isSafePublicHttpUrl(url)) {
      warnings.push(`Skipped unsafe image URL: ${url}`);
      return null;
    }

    try {
      const resp = await fetch(url, { timeout: 12000 });
      if (!resp.ok) {
        warnings.push(`External image returned HTTP ${resp.status} (kept original URL): ${url}`);
        rehostedMap.set(url, url);
        return url;
      }
      const contentType = String(resp.headers.get('content-type') || 'image/png').split(';')[0].trim();
      if (!contentType.startsWith('image/')) {
        warnings.push(`External image URL did not return image/* (${contentType}): ${url}`);
        rehostedMap.set(url, url);
        return url;
      }
      const buf = await resp.buffer();
      if (!buf || buf.length === 0 || buf.length > 12 * 1024 * 1024) {
        rehostedMap.set(url, url);
        return url;
      }

      const ext = contentType.includes('jpeg') || contentType.includes('jpg')
        ? 'jpg'
        : contentType.includes('webp')
          ? 'webp'
          : contentType.includes('gif')
            ? 'gif'
            : 'png';
      const hash = sha256Hex(url).slice(0, 16);
      const filePath = `past_questions_media/${safeSeg(examType)}/${safeSeg(subject)}/${safeSeg(year)}/${hash}.${ext}`;
      const file = bucket.file(filePath);
      const token = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;

      await file.save(buf, {
        contentType,
        metadata: { metadata: { firebaseStorageDownloadTokens: token, sourceUrl: url } },
        resumable: false,
      });

      const firebaseUrl = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(filePath)}?alt=media&token=${token}`;
      rehostedMap.set(url, firebaseUrl);
      return firebaseUrl;
    } catch (err) {
      warnings.push(`Could not re-host external diagram (${err.message}); preserved original URL.`);
      rehostedMap.set(url, url);
      return url;
    }
  };

  for (const q of questions) {
    if (q.media_url) {
      q.media_url = await rehostSingleUrl(q.media_url, q.year);
    }
    if (Array.isArray(q.sub_questions)) {
      for (const sq of q.sub_questions) {
        if (sq.media_url) {
          const hosted = await rehostSingleUrl(sq.media_url, q.year);
          sq.media_url = hosted;
          sq.image_url = hosted;
        }
      }
    }
    q.context_hash = computeContextHash(q);
  }

  for (const st of stimuli) {
    if (st.media_url) {
      st.media_url = await rehostSingleUrl(st.media_url, st.year);
    }
  }
}

/**
 * Commits normalized questions & shared stimuli into `past_questions/{examType}/{subject}`
 * using properly re-instantiated 400-operation WriteBatches and `content_hash` deduplication.
 */
async function commitNormalizedQuestionsToFirestore(
  db,
  { examType, subject, questions, stimuli, importBatchId = null }
) {
  const createdDocIds = [];
  const colRef = db.collection('past_questions').doc(examType).collection(subject);

  // Build map of existing `content_hash` -> docId (and fallback `(year, type, question_number, question_text)`)
  // for affected years so re-uploading a paper updates in-place instead of duplicating!
  const targetYears = Array.from(new Set(questions.map((q) => String(q.year || 'Unknown')))).slice(0, 10);
  const existingByHash = new Map();

  for (const yr of targetYears) {
    try {
      const snap = await colRef.where('year', '==', yr).get();
      for (const doc of snap.docs) {
        if (doc.id === 'passages' || doc.id === 'stimuli' || doc.id.startsWith('_')) continue;
        const d = doc.data() || {};
        const h =
          d.content_hash ||
          computeContentHash(examType, subject, {
            year: d.year || yr,
            type: d.type || 'MCQ',
            question_number: d.question_number || 0,
            question_text: d.question_text || d.question || '',
          });
        existingByHash.set(h, { id: doc.id, prevContextHash: d.context_hash || null });
      }
    } catch (_) {}
  }

  let batch = db.batch();
  let opsInBatch = 0;
  let createdCount = 0;
  let updatedCount = 0;

  const flushIfNeeded = async (force = false) => {
    if (opsInBatch >= 400 || (force && opsInBatch > 0)) {
      await batch.commit();
      batch = db.batch();
      opsInBatch = 0;
    }
  };

  for (const st of stimuli || []) {
    if (!st || !st.id) continue;
    const stRef = colRef.doc('stimuli').collection('items').doc(String(st.id));
    batch.set(
      stRef,
      {
        stimulus_type: st.stimulus_type || 'passage',
        chain_mode: st.chain_mode || (st.stimulus_type === 'cloze' ? 'cloze_blanks' : 'shared_exhibit'),
        title: st.title || 'Reference Exhibit',
        instruction: st.instruction || null,
        content_markdown: st.content_markdown || st.passage || null,
        passage: st.passage || st.content_markdown || null,
        media_url: st.media_url || null,
        media_alt: st.media_alt || null,
        year: String(st.year || 'Unknown'),
        assigned_questions: Array.isArray(st.assigned_questions) ? st.assigned_questions : [],
        group_range: Array.isArray(st.group_range) ? st.group_range : null,
        updated_at: admin.firestore.FieldValue.serverTimestamp(),
        created_at: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    opsInBatch += 1;
    await flushIfNeeded(false);
  }

  for (const q of questions) {
    const match = existingByHash.get(q.content_hash);
    const docRef = match ? colRef.doc(match.id) : colRef.doc();
    const contextChanged = !match || match.prevContextHash !== q.context_hash;

    const { _doc_id: _ignoredDocId, ...cleanQ } = q;
    const payload = {
      ...cleanQ,
      exam_type: examType,
      subject,
      ...(importBatchId && !match ? { import_batch_id: importBatchId } : {}),
      updated_at: admin.firestore.FieldValue.serverTimestamp(),
      ...(match
        ? {}
        : {
            created_at: admin.firestore.FieldValue.serverTimestamp(),
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
          }),
      // If context changed on re-upload, clear any stale AI-cached answer so AI re-evaluates fresh
      ...(match && contextChanged
        ? {
            ai_resolved_answer: admin.firestore.FieldValue.delete(),
            ai_explanation: admin.firestore.FieldValue.delete(),
          }
        : {}),
    };

    batch.set(docRef, payload, { merge: true });
    if (match) {
      updatedCount += 1;
    } else {
      createdCount += 1;
      createdDocIds.push(docRef.id);
    }
    opsInBatch += 1;
    await flushIfNeeded(false);
  }

  await flushIfNeeded(true);

  return {
    totalWritten: createdCount + updatedCount,
    createdDocIds,
    createdCount,
    updatedCount,
    stimuliCount: Array.isArray(stimuli) ? stimuli.length : 0,
  };
}

/**
 * Read-only duplicate check for a staged import: how many of the normalized questions
 * already exist (same content_hash) in the live bank.
 */
async function previewDuplicateStats(db, { examType, subject, questions }) {
  const colRef = db.collection('past_questions').doc(examType).collection(subject);
  const years = Array.from(new Set(questions.map((q) => String(q.year || 'Unknown')))).slice(0, 10);
  const hashes = new Set();
  for (const yr of years) {
    try {
      const snap = await colRef.where('year', '==', yr).get();
      for (const doc of snap.docs) {
        if (doc.id === 'passages' || doc.id === 'stimuli' || doc.id.startsWith('_')) continue;
        const d = doc.data() || {};
        hashes.add(
          d.content_hash ||
            computeContentHash(examType, subject, {
              year: d.year || yr,
              type: d.type || 'MCQ',
              question_number: d.question_number || 0,
              question_text: d.question_text || d.question || '',
            })
        );
      }
    } catch (_) {}
  }
  let existing = 0;
  for (const q of questions) if (hashes.has(q.content_hash)) existing += 1;
  return { existingCount: existing, newCount: questions.length - existing };
}

/**
 * Serializes Firestore questions + stimuli into the canonical Akeko+ Exam Pack JSON v2.0 envelope.
 */
function serializeExamPackV2({ examType, subject, year = null, questions = [], stimuli = [], source = null }) {
  const cleanStimuli = (stimuli || []).map((st) => ({
    id: String(st.id || st._id || ''),
    stimulus_type: st.stimulus_type || 'passage',
    chain_mode: st.chain_mode || (st.stimulus_type === 'cloze' ? 'cloze_blanks' : 'shared_exhibit'),
    title: st.title || 'Shared Exhibit',
    instruction: st.instruction || null,
    content_markdown: st.content_markdown || st.passage || st.text || null,
    media_url: st.media_url || st.image_url || null,
    media_alt: st.media_alt || null,
    year: st.year ? String(st.year) : year ? String(year) : null,
    assigned_questions: Array.isArray(st.assigned_questions) ? st.assigned_questions : [],
  }));

  const stimSet = new Set(cleanStimuli.map((s) => s.id));

  const cleanQuestions = (questions || [])
    .slice()
    .sort((a, b) => {
      const ya = String(a.year || '');
      const yb = String(b.year || '');
      if (ya !== yb) return yb.localeCompare(ya);
      return (Number(a.question_number) || 0) - (Number(b.question_number) || 0);
    })
    .map((q) => {
      const isTheory =
        String(q.type || '').toLowerCase() === 'theory' ||
        (Array.isArray(q.sub_questions) && q.sub_questions.length > 0 && !(Array.isArray(q.options) && q.options.length >= 2));
      const sid = String(q.stimulus_id || q.passage_id || '').trim() || null;
      const hasLinkedStim = Boolean(sid && stimSet.has(sid));
      return {
        question_number: Number(q.question_number) || 1,
        ...(year ? {} : { year: q.year ? String(q.year) : null }),
        type: isTheory ? 'Theory' : 'MCQ',
        topic: q.topic || q.ai_topic || null,
        difficulty: q.difficulty || null,
        question_text: String(q.question_text || q.question || '').trim(),
        ...(isTheory
          ? {
              sub_questions: Array.isArray(q.sub_questions)
                ? q.sub_questions.map((sq) => ({
                    label: sq.label || sq.id || 'a',
                    text: sq.text || sq.prompt || '',
                    max_marks: Number(sq.max_marks || 5) || 5,
                    media_url: sq.media_url || sq.image_url || null,
                    ...(Array.isArray(sq.marking_points) && sq.marking_points.length > 0
                      ? { marking_points: sq.marking_points }
                      : {}),
                  }))
                : [],
            }
          : {
              options: Array.isArray(q.options) ? q.options.map((o) => stripOptionPrefix(o)) : [],
            }),
        instruction: hasLinkedStim ? null : q.instruction || null,
        media_url: hasLinkedStim ? null : q.media_url || q.image_url || null,
        media_alt: q.media_alt || q.diagram_description || null,
        stimulus_ref: sid,
        group_order: q.group_order || null,
        depends_on_questions: Array.isArray(q.depends_on_questions) ? q.depends_on_questions : [],
        correct_answer: q.correct_answer || null,
        explanation: q.explanation || null,
      };
    });

  return {
    schema_version: '2.0',
    pack_meta: {
      exam_type: examType,
      subject,
      year: year ? String(year) : null,
      default_type: 'MCQ',
      language: 'en',
      exported_at: new Date().toISOString(),
      source: source || { label: 'Akeko+ Exam Bank Export', url: null, license: 'internal_curated' },
    },
    stimuli: cleanStimuli,
    questions: cleanQuestions,
  };
}

module.exports = {
  previewDuplicateStats,
  serializeExamPackV2,
  OPTION_LETTERS,
  sha256Hex,
  stripOptionPrefix,
  isSafePublicHttpUrl,
  resolveOptionalAnswerKey,
  normalizeSubQuestions,
  detectMarkdownTable,
  detectClozePassage,
  parseExplicitQuestionRange,
  detectBackwardContextReference,
  computeContextHash,
  computeContentHash,
  normalizeAndLinkQuestions,
  rehostExternalImages,
  commitNormalizedQuestionsToFirestore,
};
