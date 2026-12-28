/**
 * examContextBuilder.js
 * Builds multimodal, chain-aware context packets and executes group-aware
 * batch AI answer evaluation for answer-key-free past questions (diagrams,
 * tables, chemical equations, comprehension/cloze passages, and chained siblings).
 */

const admin = require('firebase-admin');
const { callLLMGeneric } = require('./aiHandler');
const { tryParseJsonFromText } = require('./examHelpers');
const {
  OPTION_LETTERS,
  stripOptionPrefix,
  resolveOptionalAnswerKey,
  detectClozePassage,
  computeContextHash,
} = require('./questionIngestNormalizer');

/**
 * Formats preceding context (shared passage/cloze, instruction/table/equation,
 * diagram note, and preceding sibling questions in a chain) into a crisp academic block.
 */
function formatQuestionContextBlock(ctx = {}) {
  const lines = [];
  const stimulusTitle = String(ctx.stimulusTitle || ctx.stimulus_title || '').trim();
  const stimulusType = String(ctx.stimulusType || ctx.stimulus_type || '').trim().toLowerCase();
  const passage = String(ctx.passage || ctx.passage_text || '').trim();
  const instruction = String(
    ctx.instruction || ctx.context || ctx.instruction_text || ctx.section_text || ''
  ).trim();
  const mediaUrl = String(ctx.mediaUrl || ctx.media_url || ctx.imageUrl || ctx.image_url || '').trim();
  const mediaAlt = String(ctx.mediaAlt || ctx.media_alt || ctx.diagram_description || '').trim();
  const chainMode = String(ctx.chainMode || ctx.chain_mode || '').trim().toLowerCase();
  const dependsOn = Array.isArray(ctx.dependsOnQuestions || ctx.depends_on_questions)
    ? (ctx.dependsOnQuestions || ctx.depends_on_questions)
    : [];
  const qNum = ctx.questionNumber || ctx.question_number || null;
  const precedingChain = Array.isArray(ctx.precedingChain || ctx.preceding_chain)
    ? (ctx.precedingChain || ctx.preceding_chain)
    : [];

  if (stimulusTitle) {
    lines.push(
      `[SHARED EXHIBIT: ${stimulusTitle}${chainMode ? ` (${chainMode})` : ''}]`
    );
  }

  if (passage) {
    const isCloze = stimulusType === 'cloze' || chainMode === 'cloze_blanks' || detectClozePassage(passage);
    if (isCloze && qNum) {
      lines.push(
        `Shared Cloze / Register Passage (Focus on numbered blank/gap #${qNum} inside the passage):\n"""\n${passage}\n"""`
      );
    } else {
      lines.push(`Reference Passage / Extract:\n"""\n${passage}\n"""`);
    }
  }

  if (instruction && instruction !== passage) {
    lines.push(`Instruction / Table / Setup Context:\n${instruction}`);
  }

  if (mediaUrl) {
    lines.push(
      `[VISUAL DIAGRAM ATTACHED]: Carefully inspect labels, axes, arrows, numerals (I, II, III, IV), circuits, or structures in the attached image before determining the answer.${mediaAlt ? `\nDiagram Description / Accessibility Note: ${mediaAlt}` : ''}`
    );
  } else if (mediaAlt) {
    lines.push(`[DIAGRAM NOTE]: ${mediaAlt}`);
  }

  if (dependsOn.length > 0) {
    lines.push(
      `[SEQUENTIAL DEPENDENCY]: This question explicitly builds upon the result/context of earlier question(s): Q#${dependsOn.join(', Q#')}.`
    );
  }

  if (precedingChain.length > 0) {
    const formattedSiblings = precedingChain
      .slice(-5)
      .map((sib, idx) => {
        const sNum = sib.questionNumber || sib.question_number || idx + 1;
        const sText = String(sib.question || sib.question_text || '').trim();
        const sInst = String(sib.instruction || '').trim();
        const sOpts = Array.isArray(sib.options) && sib.options.length > 0
          ? ` | Options: ${sib.options.map((o, oi) => `${OPTION_LETTERS[oi]}. ${stripOptionPrefix(o)}`).join('; ')}`
          : '';
        const sAns = sib.resolvedAnswer || sib.correctAnswer || sib.studentAnswer
          ? ` | Prior Context Answer: ${sib.resolvedAnswer || sib.correctAnswer || sib.studentAnswer}`
          : '';
        return `  - Q#${sNum}${sInst && sInst !== instruction ? ` [${sInst}]` : ''}: ${sText}${sOpts}${sAns}`;
      })
      .join('\n');
    lines.push(`Preceding Chained Questions in this Group:\n${formattedSiblings}`);
  }

  return lines.join('\n\n');
}

/**
 * Wraps a user prompt string and 0..N image URLs into an OpenAI/Gemini-compatible
 * multimodal user message object.
 */
function buildMultimodalUserMessage(promptText, imageUrls = []) {
  const validUrls = Array.from(
    new Set(
      (Array.isArray(imageUrls) ? imageUrls : [imageUrls])
        .map((u) => String(u || '').trim())
        .filter((u) => u.startsWith('https://') || u.startsWith('http://') || u.startsWith('data:image/'))
    )
  ).slice(0, 6);

  if (validUrls.length === 0) {
    return { role: 'user', content: promptText };
  }

  return {
    role: 'user',
    content: [
      { type: 'text', text: promptText },
      ...validUrls.map((url) => ({
        type: 'image_url',
        image_url: { url, detail: 'high' },
      })),
    ],
  };
}

/**
 * Evaluates an entire batch of MCQ exam questions (Timed CBT or 4-Subject JAMB Marathon),
 * keeping chained/stimulus questions (shared diagram, table, comprehension/cloze passage)
 * TOGETHER in the same LLM prompt so preceding context is 100% preserved.
 *
 * Honors verified cached answers (`correct_answer` or matching `ai_resolved_answer` + `ai_context_hash`)
 * and writes back newly resolved answers non-blockingly when Firestore coordinates are present.
 */
async function evaluateExamBatchWithContext({
  db,
  providerCfg,
  examType = 'Exam',
  defaultSubject = 'General',
  items = [],
  persistCache = true,
}) {
  if (!Array.isArray(items) || items.length === 0) {
    return { results: [], resolvedByAiCount: 0 };
  }

  // 1. Normalize items and check if any already carry a valid answer key / valid context-hashed AI cache
  const normalizedItems = items.map((raw, idx) => {
    const id = String(raw.id || `q_${idx + 1}`);
    const firestoreDocId = String(raw.firestoreDocId || raw.docId || '').trim() || null;
    const subject = String(raw.subject || defaultSubject || 'General').trim();
    const qNum = Number(raw.questionNumber ?? raw.question_number ?? idx + 1) || idx + 1;
    const question = String(raw.question || raw.question_text || '').trim();
    const options = Array.isArray(raw.options)
      ? raw.options.slice(0, 5).map((o) => stripOptionPrefix(o))
      : [];
    const instruction = String(raw.instruction || raw.context || '').trim();
    const passage = String(raw.passage || raw.passage_text || '').trim();
    const mediaUrl = String(raw.mediaUrl || raw.media_url || raw.imageUrl || raw.image_url || '').trim();
    const stimulusId = String(raw.stimulusId || raw.stimulus_id || raw.passageId || raw.passage_id || '').trim() || null;
    const stimulusType = String(raw.stimulusType || raw.stimulus_type || '').trim() || null;
    const stimulusTitle = String(raw.stimulusTitle || raw.stimulus_title || '').trim() || null;
    const groupOrder = Number(raw.groupOrder ?? raw.group_order ?? qNum) || qNum;
    const precedingChain = Array.isArray(raw.precedingChain || raw.preceding_chain)
      ? (raw.precedingChain || raw.preceding_chain)
      : [];

    // Normalize student's chosen answer into option letter A-E when possible
    let chosenLetter = '';
    const rawChosen = String(raw.chosenLetter ?? raw.studentAnswer ?? raw.student_answer ?? '').trim();
    if (rawChosen) {
      chosenLetter = resolveOptionalAnswerKey(rawChosen, options, false) || rawChosen.toUpperCase().charAt(0);
      if (!/^[A-E]$/.test(chosenLetter)) chosenLetter = '';
    }

    const currentContextHash = computeContextHash({
      question_text: question,
      options,
      instruction,
      passage,
      media_url: mediaUrl,
      stimulus_id: stimulusId,
      sub_questions: [],
    });

    // Check explicit admin answer key first, then context-hash-verified AI cache
    let preResolvedLetter = resolveOptionalAnswerKey(
      raw.correctAnswer ?? raw.correct_answer ?? raw.correct_option,
      options,
      false
    );
    let preExplanation = String(raw.explanation || '').trim();
    let preTopic = String(raw.topic || '').trim();

    if (!preResolvedLetter && raw.ai_resolved_answer) {
      const cachedHash = String(raw.ai_context_hash || raw.context_hash || '');
      if (!cachedHash || cachedHash === currentContextHash) {
        preResolvedLetter = resolveOptionalAnswerKey(raw.ai_resolved_answer, options, false);
        if (!preExplanation && raw.ai_explanation) preExplanation = String(raw.ai_explanation).trim();
        if ((!preTopic || preTopic.toLowerCase() === 'general') && raw.ai_topic) {
          preTopic = String(raw.ai_topic).trim();
        }
      }
    }

    return {
      idx,
      id,
      firestoreDocId,
      examType: String(raw.examType || examType || 'Exam').trim(),
      subject,
      questionNumber: qNum,
      question,
      options,
      instruction,
      passage,
      mediaUrl,
      stimulusId,
      stimulusType,
      stimulusTitle,
      groupOrder,
      precedingChain,
      chosenLetter,
      currentContextHash,
      resolvedLetter: preResolvedLetter || '',
      explanation: preExplanation,
      topic: preTopic && preTopic.toLowerCase() !== 'general' ? preTopic : '',
      timeSpentSec: typeof raw.timeSpentSec === 'number' ? raw.timeSpentSec : undefined,
      attempts: typeof raw.attempts === 'number' ? raw.attempts : 1,
    };
  });

  // 2. Partition unresolved items into Context-Intact Groups:
  //    - Every shared `stimulusId` forms one intact group (sorted by `groupOrder`/`questionNumber`)
  //    - Standalone questions in the same subject are packed into batches of up to 10 (max 4 images per call)
  const unresolved = normalizedItems.filter((it) => !it.resolvedLetter && it.options.length >= 2);
  const batches = [];

  if (unresolved.length > 0) {
    const stimGroups = new Map();
    const standalonesBySubject = new Map();

    for (const it of unresolved) {
      if (it.stimulusId) {
        const gKey = `${it.subject}::${it.stimulusId}`;
        if (!stimGroups.has(gKey)) {
          // Include ALL siblings from the session sharing this stimulusId (even already-resolved ones as context!)
          const allSiblings = normalizedItems
            .filter((x) => x.subject === it.subject && x.stimulusId === it.stimulusId)
            .sort((a, b) => a.groupOrder - b.groupOrder || a.questionNumber - b.questionNumber);
          stimGroups.set(gKey, {
            kind: 'stimulus_chain',
            subject: it.subject,
            members: allSiblings,
          });
        }
      } else {
        if (!standalonesBySubject.has(it.subject)) standalonesBySubject.set(it.subject, []);
        standalonesBySubject.get(it.subject).push(it);
      }
    }

    for (const grp of stimGroups.values()) {
      batches.push(grp);
    }

    for (const [sub, list] of standalonesBySubject.entries()) {
      let currentChunk = [];
      let currentImageCount = 0;
      for (const it of list) {
        const hasImg = Boolean(it.mediaUrl);
        if (
          currentChunk.length >= 10 ||
          (hasImg && currentImageCount >= 4 && currentChunk.length > 0)
        ) {
          batches.push({ kind: 'standalone_pack', subject: sub, members: currentChunk });
          currentChunk = [];
          currentImageCount = 0;
        }
        currentChunk.push(it);
        if (hasImg) currentImageCount += 1;
      }
      if (currentChunk.length > 0) {
        batches.push({ kind: 'standalone_pack', subject: sub, members: currentChunk });
      }
    }
  }

  // 3. Solve batches with bounded concurrency (4 parallel multimodal calls)
  let resolvedByAiCount = 0;
  const newlyResolvedForCache = [];

  const solveSingleBatch = async (batchGroup) => {
    const { kind, subject, members } = batchGroup;
    const imageUrls = [];

    let sharedHeader = '';
    if (kind === 'stimulus_chain' && members.length > 0) {
      const anchor =
        members.find((m) => m.passage || m.mediaUrl || m.instruction) || members[0];
      sharedHeader = formatQuestionContextBlock({
        stimulusTitle: anchor.stimulusTitle || `Chained ${subject} Exhibit`,
        stimulusType: anchor.stimulusType,
        passage: anchor.passage,
        instruction: anchor.instruction,
        mediaUrl: anchor.mediaUrl,
      });
      if (anchor.mediaUrl) imageUrls.push(anchor.mediaUrl);
    }

    const questionsBlock = members
      .map((m, pos) => {
        let imgTag = '';
        if (m.mediaUrl) {
          if (!imageUrls.includes(m.mediaUrl)) imageUrls.push(m.mediaUrl);
          const imgIdx = imageUrls.indexOf(m.mediaUrl) + 1;
          imgTag = `\n[Refer to Attached Image #${imgIdx}]`;
        }
        const localCtx =
          kind !== 'stimulus_chain'
            ? formatQuestionContextBlock({
                passage: m.passage,
                instruction: m.instruction,
                mediaUrl: m.mediaUrl,
                questionNumber: m.questionNumber,
                stimulusType: m.stimulusType,
                precedingChain: m.precedingChain,
              })
            : m.instruction && sharedHeader && !sharedHeader.includes(m.instruction)
              ? `Additional Instruction: ${m.instruction}`
              : '';

        const optsText = m.options
          .map((o, oi) => `  ${OPTION_LETTERS[oi]}. ${o}`)
          .join('\n');

        return `--- ITEM ${pos + 1} [id: "${m.id}" | Paper Q#${m.questionNumber}] ---${imgTag}
${localCtx ? `${localCtx}\n` : ''}Question: ${m.question}
Options:
${optsText}
Student Selected: ${m.chosenLetter || 'Unanswered'}`;
      })
      .join('\n\n');

    const prompt = `You are Akeko+ Chief ${examType} ${subject} Examiner evaluating ${members.length} exam question(s).
${sharedHeader ? `\n=== SHARED PRECEDING CONTEXT FOR ALL QUESTIONS IN THIS CHAIN ===\n${sharedHeader}\n================================================================\n` : ''}
CRITICAL EXAMINER INSTRUCTIONS:
1. Carefully use ALL preceding context (attached diagrams/graphs/circuits, tables, chemical equations, comprehension/cloze passages, and earlier chained questions in the group) to deduce the single factually accurate option letter for each item.
2. For numbered Cloze / Register passages, match each Paper Q# strictly to its corresponding numbered gap in the passage.
3. Never guess blindly: solve math/physics/chemistry equations step-by-step internally, then output a concise, high-yield 1–2 sentence "explanation" (using KaTeX $...$ for formulas) and a specific 2–5 word curriculum "topic" (never "General").

QUESTIONS TO EVALUATE:
${questionsBlock}

Return EXCLUSIVELY valid JSON (no markdown fences):
{
  "answers": [
    {
      "id": "exact_item_id",
      "correctLetter": "A",
      "topic": "Specific Curriculum Topic",
      "explanation": "Clear explanation grounded in the passage/diagram/table/rule."
    }
  ]
}`;

    const userMsg = buildMultimodalUserMessage(prompt, imageUrls);
    const rawResp = await callLLMGeneric(
      {
        ...providerCfg,
        temperature: 0.15,
        maxTokens: Math.min(4200, 450 + members.length * 260),
      },
      [
        {
          role: 'system',
          content:
            'You are an authoritative academic exam grader with multimodal vision and chain-context reasoning. Output strictly valid JSON only.',
        },
        userMsg,
      ]
    );

    const parsed = tryParseJsonFromText(rawResp, null);
    const ansList = Array.isArray(parsed)
      ? parsed
      : parsed && Array.isArray(parsed.answers)
        ? parsed.answers
        : [];

    const byId = new Map();
    ansList.forEach((a) => {
      if (a && a.id) byId.set(String(a.id), a);
    });

    members.forEach((m, idx) => {
      if (m.resolvedLetter) return; // Keep existing verified answer
      const match = byId.get(m.id) || ansList[idx];
      if (!match) return;
      const resolved = resolveOptionalAnswerKey(
        match.correctLetter || match.correct_answer || match.answer,
        m.options,
        false
      );
      if (resolved) {
        m.resolvedLetter = resolved;
        if (match.explanation) m.explanation = String(match.explanation).trim();
        if (match.topic && String(match.topic).trim().toLowerCase() !== 'general') {
          m.topic = String(match.topic).trim();
        }
        resolvedByAiCount += 1;
        newlyResolvedForCache.push(m);
      }
    });
  };

  const CONCURRENCY = 4;
  for (let i = 0; i < batches.length; i += CONCURRENCY) {
    const slice = batches.slice(i, i + CONCURRENCY);
    await Promise.all(
      slice.map((b) =>
        solveSingleBatch(b).catch((err) => {
          console.warn(`[evaluateExamBatchWithContext] Batch solve warning (${b.subject}):`, err.message);
        })
      )
    );
  }

  // 4. Persist invalidation-safe AI resolution cache to Firestore when coordinates are valid
  if (persistCache && db && newlyResolvedForCache.length > 0) {
    try {
      let cacheBatch = db.batch();
      let ops = 0;
      for (const m of newlyResolvedForCache) {
        // Derive raw Firestore doc ID (strip subject prefix like "Biology__abc123" if added by Marathon)
        const rawDocId = m.firestoreDocId
          ? m.firestoreDocId
          : m.id.includes('__')
            ? m.id.split('__').pop()
            : m.id;
        if (
          !rawDocId ||
          rawDocId.startsWith('q_') ||
          rawDocId.startsWith('q-') ||
          rawDocId.startsWith('cq_') ||
          rawDocId.startsWith('bank_') ||
          rawDocId.startsWith('diag_') ||
          !m.examType ||
          !m.subject ||
          ['CUSTOM', 'DRILL', 'SYLLABUS', 'ASSIGNED'].includes(m.examType.toUpperCase())
        ) {
          continue;
        }

        const docRef = db
          .collection('past_questions')
          .doc(m.examType)
          .collection(m.subject)
          .doc(rawDocId);

        // Use update() inside individual try or set-merge ONLY if doc exists;
        // to avoid creating phantom docs if ID was synthetic, check/update safely:
        cacheBatch.update(docRef, {
          ai_resolved_answer: m.resolvedLetter,
          ai_explanation: m.explanation || null,
          ...(m.topic ? { ai_topic: m.topic } : {}),
          ai_context_hash: m.currentContextHash,
          ai_evaluated_at: admin.firestore.FieldValue.serverTimestamp(),
        });
        ops += 1;
        if (ops >= 350) {
          await cacheBatch.commit().catch(() => {});
          cacheBatch = db.batch();
          ops = 0;
        }
      }
      if (ops > 0) {
        await cacheBatch.commit().catch(() => {});
      }
    } catch (cacheErr) {
      console.warn('[evaluateExamBatchWithContext] Non-blocking AI cache write skipped:', cacheErr.message);
    }
  }

  // 5. Build final graded results in original order
  const results = normalizedItems.map((m) => {
    const isCorrect = Boolean(m.resolvedLetter && m.chosenLetter && m.chosenLetter === m.resolvedLetter);
    return {
      id: m.id,
      subject: m.subject,
      questionNumber: m.questionNumber,
      question: m.question,
      options: m.options,
      chosenLetter: m.chosenLetter || null,
      correctAnswer: m.resolvedLetter || '',
      isCorrect,
      topic: m.topic || m.subject,
      explanation:
        m.explanation ||
        (m.resolvedLetter
          ? `The verified answer is Option ${m.resolvedLetter}.`
          : 'Could not verify answer key at this moment.'),
      timeSpentSec: m.timeSpentSec,
      attempts: m.attempts,
    };
  });

  return {
    results,
    resolvedByAiCount,
  };
}

module.exports = {
  formatQuestionContextBlock,
  buildMultimodalUserMessage,
  evaluateExamBatchWithContext,
};
