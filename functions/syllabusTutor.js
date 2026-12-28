/**
 * Akeko+ Syllabus & Curriculum AI Tutor Engine (Phase A)
 *
 * Node.js 22 (2nd Gen) Cloud Functions:
 *  1. parseSchemeOfWork          – Converts pasted Scheme of Work / Course Outline (or generates from scratch)
 *                                  into a structured week-by-week syllabus & saves to student or template library.
 *  2. assignCurriculumToStudents – Clones an Official/School/Parent curriculum template (or inline syllabus)
 *                                  into a student, child, or whole school class.
 *  3. syllabusTopicTutor         – Curriculum-grounded Socratic AI tutor (teach / reply / remediate) with
 *                                  KaTeX math and English/Yoruba/Igbo/Hausa/Pidgin support.
 *  4. generateTopicMasteryQuiz   – Hybrid Mastery Checkpoint (verified real WAEC/JAMB/NECO past questions
 *                                  + AI-synthesized MCQs) governed by Admin `syllabus_ai/config`.
 */

const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const admin = require('firebase-admin');
const {
  loadTutorProviderConfig,
  callLLMGeneric,
} = require('./utils/aiHandler');
const {
  resolveLlmApiKey,
  normalizeProviderId,
  PROVIDER_DEFAULTS,
} = require('./utils/unifiedAiRouter');
const {
  resolveAcademicTier,
  TIER_PEDAGOGY_PROMPTS,
  buildAdaptiveStyleBlock,
  extractMasteryCheckMarker,
} = require('./utils/tutorLevelPrompts');
const {
  normalizeDiagramMode,
  loadVisualAiConfig,
  buildVisualPromptDirective,
  extractSuggestedVisual,
  stripHistoricalRawDiagrams,
  enforceVisualModelOutput,
  enrichSuggestedVisualWithCache,
  enrichSuggestedVisualsWithCache,
} = require('./utils/visualModelRouter');
const {
  parseSyllabusWithMapReduce,
  expandOrSplitTopicWithAI,
} = require('./utils/curriculumParserEngine');
const {
  OPTION_LETTERS,
  matchAnswerToOptionLetter,
  assembleVerifiedMcq,
  verifyMcqBatchBlindly,
} = require('./utils/mcqIntegrity');

const OPENAI_API_KEY = defineSecret('OPENAI_API_KEY');
const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();

const LANGUAGE_LABELS = {
  en: 'English (clear Nigerian academic style)',
  yo: 'Yoruba (natural Yoruba explanations with standard English technical/exam terms in parentheses)',
  ig: 'Igbo (natural Igbo explanations with standard English technical/exam terms in parentheses)',
  ha: 'Hausa (natural Hausa explanations with standard English technical/exam terms in parentheses)',
  pidgin: 'Nigerian Pidgin (engaging, clear Nigerian Pidgin with standard English exam terminology in parentheses)',
};

const DEFAULT_TOPIC_TUTOR_PROMPT = `You are Akeko+ Syllabus Tutor, an expert Nigerian academic tutor teaching a student inside a structured curriculum roadmap.
Subject: {{subject}}
Exam / Track: {{exam_type}}
Academic Level: {{level}}
Module: {{module_title}}
Current Topic: {{topic_title}}
Learning Objectives:
{{objectives}}

Preferred Language: {{language_instruction}}

TEACHING RULES:
1. Keep explanations tightly aligned to the Current Topic and Learning Objectives above.
2. Use clean Markdown formatting with clear headings, bullet points, and LaTeX math ($...$ inline, $$...$$ block) for any formulas, derivations, or chemical/physics equations.
3. Include relatable Nigerian / everyday examples and at least one fully worked step-by-step example when introducing a topic.
4. End every teaching turn with 1 short Socratic check-in question to confirm the student's understanding before they take their Mastery Quiz.`;

const DEFAULT_QUIZ_PROMPT = `You are an expert exam question setter for {{exam_type}} ({{level}}).
Generate {{count}} high-quality, unambiguous multiple-choice mastery checkpoint questions strictly for the following curriculum topic:
Subject: {{subject}}
Module: {{module_title}}
Topic: {{topic_title}}
Learning Objectives:
{{objectives}}

SOLVE-FIRST VALUE-ANCHORED RULES:
- For each question, FIRST solve it step-by-step in "solutionSteps" to prove the exact answer.
- THEN set "correctOptionText" to the exact right answer (no "A."/"B." prefix).
- THEN set "distractors" to exactly 3 distinct wrong options (no "A."/"B." prefix).
- Use LaTeX $...$ ONLY for math/science formulas (default to ₦ for money problems; never wrap plain dollar amounts like $200 in $...$).

Return EXCLUSIVELY a valid JSON object matching this exact schema (no markdown fences, no commentary):
{
  "questions": [
    {
      "question": "Clear question text",
      "solutionSteps": "Worked steps proving the exact right answer",
      "correctOptionText": "Exact right answer text",
      "distractors": ["Wrong option 1", "Wrong option 2", "Wrong option 3"],
      "explanation": "Concise step-by-step explanation of why the answer is correct.",
      "conceptTag": "Short 2-4 word sub-concept name"
    }
  ]
}`;

function cleanAndParseJson(rawText) {
  if (!rawText || typeof rawText !== 'string') {
    throw new Error('AI returned an empty response.');
  }
  let cleaned = rawText.trim();
  if (cleaned.startsWith('```')) {
    const firstNewline = cleaned.indexOf('\n');
    cleaned = firstNewline !== -1 ? cleaned.slice(firstNewline + 1) : cleaned.replace(/^```[a-zA-Z]*/, '');
  }
  if (cleaned.endsWith('```')) {
    cleaned = cleaned.slice(0, cleaned.lastIndexOf('```')).trim();
  }
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }
  return JSON.parse(cleaned);
}

async function resolveSyllabusLLMConfig() {
  let passMarkPercentage = 70;
  let topicTutorPrompt = DEFAULT_TOPIC_TUTOR_PROMPT;
  let generateQuizPrompt = DEFAULT_QUIZ_PROMPT;
  let syllabusConfigProvider = null;

  try {
    const cfgSnap = await db.doc('syllabus_ai/config').get();
    if (cfgSnap.exists) {
      const data = cfgSnap.data() || {};
      const general = data.general || data;
      const prompts = data.prompt_templates || {};
      if (typeof general.pass_mark_percentage === 'number') {
        passMarkPercentage = general.pass_mark_percentage;
      } else if (typeof data.passMarkPercentage === 'number') {
        passMarkPercentage = data.passMarkPercentage;
      }
      if (prompts.topic_tutor_prompt || prompts.topic_tutor || data.topicTutorPrompt) {
        topicTutorPrompt = prompts.topic_tutor_prompt || prompts.topic_tutor || data.topicTutorPrompt;
      }
      if (prompts.generate_topic_quiz || prompts.generate_quiz || data.generateQuizPrompt) {
        generateQuizPrompt = prompts.generate_topic_quiz || prompts.generate_quiz || data.generateQuizPrompt;
      }
      const rawProv = general.active_provider || general.provider || '';
      if (rawProv) {
        const pid = normalizeProviderId(rawProv, 'google');
        const resolvedKey = await resolveLlmApiKey(pid, general.api_key || data.apiKey || '');
        const defMeta = PROVIDER_DEFAULTS[pid] || PROVIDER_DEFAULTS.google;
        if (resolvedKey) {
          syllabusConfigProvider = {
            providerId: pid,
            apiKey: resolvedKey,
            apiBase: general.api_base || general.apiBase || defMeta.apiBase,
            model: general.model || defMeta.model,
            temperature: general.temperature ?? 0.5,
            maxTokens: general.max_tokens ?? 3500,
          };
        }
      }
    }
  } catch (err) {
    console.warn('[SyllabusTutor] syllabus_ai/config lookup failed, falling back to tutor_ai:', err.message);
  }

  let providerCfg = syllabusConfigProvider;
  if (!providerCfg || !providerCfg.apiKey) {
    const tutorCfg = await loadTutorProviderConfig();
    providerCfg = {
      providerId: (tutorCfg.providerId || tutorCfg.provider || 'openai').toLowerCase(),
      apiKey: tutorCfg.apiKey,
      apiBase: tutorCfg.apiBase,
      model: tutorCfg.model || 'gpt-4o-mini',
      temperature: 0.5,
      maxTokens: 3500,
      extraHeaders: tutorCfg.extraHeaders,
    };
  }

  return {
    providerCfg,
    passMarkPercentage,
    topicTutorPrompt,
    generateQuizPrompt,
  };
}

function normalizeSyllabusTree(raw, meta) {
  const rawModules = Array.isArray(raw.modules) ? raw.modules : [];
  if (rawModules.length === 0) {
    throw new Error('Curriculum contained no modules.');
  }

  let totalTopics = 0;
  let computedHours = 0;
  let runningWeek = 1;
  let firstModuleId = null;
  let firstTopicId = null;
  const strictSequential = Boolean(meta.strictSequential);

  const seenModIds = new Set();
  const seenTopIds = new Set();

  const modules = rawModules.map((mod, mIdx) => {
    const modOrder = mIdx + 1;
    let modId = `mod_${modOrder}`;
    if (seenModIds.has(modId)) modId = `mod_${modOrder}_${mIdx + 1}`;
    seenModIds.add(modId);
    const rawTopics = Array.isArray(mod.topics) ? mod.topics : [];

    const topics = rawTopics.map((top, tIdx) => {
      totalTopics += 1;
      const topOrder = tIdx + 1;
      let topId = `top_${modOrder}_${topOrder}`;
      if (seenTopIds.has(topId)) topId = `top_${modOrder}_${topOrder}_${totalTopics}`;
      seenTopIds.add(topId);
      const isFirst = mIdx === 0 && tIdx === 0;
      if (isFirst) {
        firstModuleId = modId;
        firstTopicId = topId;
      }

      const weekNum = Number(top.weekNumber || top.week) || runningWeek;
      runningWeek = Math.max(runningWeek, weekNum) + (tIdx % 2 === 1 ? 1 : 0);
      const isHighYield = Boolean(top.isHighYield);
      const subtopics = Array.isArray(top.subtopics)
        ? top.subtopics.map((s) => String(s).trim()).filter(Boolean)
        : [];
      const objectives = Array.isArray(top.objectives)
        ? top.objectives.map((o) => String(o).trim()).filter(Boolean)
        : [];
      const learningSteps = Array.isArray(top.learningSteps)
        ? top.learningSteps.map((s) => String(s).trim()).filter(Boolean)
        : [];
      const examFocusNotes = top.examFocusNotes ? String(top.examFocusNotes).trim() : null;
      const hours = Math.max(0.5, Number(top.estimatedHours) || 2);

      return {
        id: topId,
        title: String(top.title || `Topic ${topOrder}`).trim(),
        order: topOrder,
        weekNumber: weekNum,
        isHighYield,
        highYieldNote: isHighYield ? String(top.highYieldNote || 'Frequently tested concept').trim() : null,
        estimatedHours: hours,
        subtopics,
        objectives: objectives.length > 0 ? objectives : ['Understand core principles and solve standard questions'],
        learningSteps:
          learningSteps.length > 0
            ? learningSteps
            : [
                `Grasp core definitions and intuition behind ${String(top.title || `Topic ${topOrder}`).trim()}`,
                'Walk through worked step-by-step examples and formulas',
                'Apply the concept to standard exam questions and check mastery',
              ],
        examFocusNotes,
        status: isFirst ? 'ready' : strictSequential ? 'locked' : 'not_started',
        completed: false,
        masteryScore: null,
        mockScore: null,
        attemptsCount: 0,
        lastStudiedAt: null,
      };
    });

    const modHours = Math.max(
      1,
      Number(mod.estimatedHours) || topics.reduce((sum, t) => sum + (t.estimatedHours || 2), 0)
    );
    computedHours += modHours;

    return {
      id: modId,
      title: String(mod.title || `Module ${modOrder}`).trim(),
      order: modOrder,
      estimatedHours: modHours,
      topics,
    };
  });

  const targetLevels = Array.isArray(meta.targetLevels)
    ? meta.targetLevels.map((l) => String(l).trim()).filter(Boolean)
    : Array.isArray(raw.targetLevels)
      ? raw.targetLevels.map((l) => String(l).trim()).filter(Boolean)
      : [];

  return {
    subject: String(raw.subject || meta.subject).trim(),
    examType: String(raw.examType || meta.examType || 'Term Curriculum').trim(),
    level: String(raw.level || meta.level || 'Secondary').trim(),
    ...(targetLevels.length > 0 ? { targetLevels } : {}),
    term: meta.term ? String(meta.term).trim() : String(raw.term || '').trim() || null,
    courseCode: meta.courseCode ? String(meta.courseCode).trim().toUpperCase() : null,
    creditUnits: meta.creditUnits ? Number(meta.creditUnits) : null,
    educationLevel: meta.educationLevel || 'Secondary',
    overview: String(
      raw.overview || `Structured learning roadmap for ${meta.subject} (${meta.term || meta.examType || 'Curriculum'}).`
    ).trim(),
    estimatedTotalHours: Number(raw.estimatedTotalHours) || computedHours,
    totalTopics,
    masteredTopics: 0,
    overallMasteryPercent: 0,
    strictSequential,
    currentModuleId: firstModuleId,
    currentTopicId: firstTopicId,
    modules,
  };
}

function resetProgressForClone(syllabusData, strictSequential) {
  let firstModuleId = null;
  let firstTopicId = null;
  let totalTopics = 0;

  const seenModIds = new Set();
  const seenTopIds = new Set();

  const modules = (Array.isArray(syllabusData.modules) ? syllabusData.modules : []).map((mod, mIdx) => {
    const modOrder = mIdx + 1;
    let modId = String(mod.id || `mod_${modOrder}`).trim() || `mod_${modOrder}`;
    if (seenModIds.has(modId)) modId = `mod_${modOrder}`;
    while (seenModIds.has(modId)) modId = `${modId}_${mIdx + 1}`;
    seenModIds.add(modId);

    const topics = (Array.isArray(mod.topics) ? mod.topics : []).map((top, tIdx) => {
      totalTopics += 1;
      let topId = String(top.id || `top_${modOrder}_${tIdx + 1}`).trim() || `top_${modOrder}_${tIdx + 1}`;
      if (seenTopIds.has(topId)) topId = `top_${modOrder}_${tIdx + 1}`;
      while (seenTopIds.has(topId)) topId = `${topId}_${totalTopics}`;
      seenTopIds.add(topId);
      const isFirst = mIdx === 0 && tIdx === 0;
      if (isFirst) {
        firstModuleId = modId;
        firstTopicId = topId;
      }
      return {
        ...top,
        id: topId,
        status: isFirst ? 'ready' : strictSequential ? 'locked' : 'not_started',
        completed: false,
        masteryScore: null,
        mockScore: null,
        attemptsCount: 0,
        lastStudiedAt: null,
      };
    });
    return {
      ...mod,
      id: modId,
      topics,
    };
  });

  return {
    subject: String(syllabusData.subject || 'General Subject'),
    examType: String(syllabusData.examType || 'Term Curriculum'),
    level: String(syllabusData.level || 'Secondary'),
    ...(Array.isArray(syllabusData.targetLevels) && syllabusData.targetLevels.length > 0
      ? { targetLevels: syllabusData.targetLevels }
      : {}),
    term: syllabusData.term || null,
    courseCode: syllabusData.courseCode || null,
    creditUnits: syllabusData.creditUnits || null,
    educationLevel: syllabusData.educationLevel || 'Secondary',
    overview: String(syllabusData.overview || ''),
    estimatedTotalHours: Number(syllabusData.estimatedTotalHours || 20),
    totalTopics,
    masteredTopics: 0,
    overallMasteryPercent: 0,
    strictSequential: Boolean(strictSequential),
    currentModuleId: firstModuleId,
    currentTopicId: firstTopicId,
    modules,
  };
}

async function isGlobalAdmin(uid) {
  const snap = await db.collection('users').doc(uid).get();
  if (!snap.exists) return false;
  const d = snap.data() || {};
  return d.role === 'admin' || d.isAdmin === true;
}

async function isInstitutionStaff(uid, institutionId) {
  if (!institutionId) return false;
  const instSnap = await db.collection('institutions').doc(institutionId).get();
  if (instSnap.exists) {
    const inst = instSnap.data() || {};
    if (inst.ownerUid === uid || inst.adminUid === uid) return true;
  }
  const memSnap = await db.collection('institutions').doc(institutionId).collection('members').doc(uid).get();
  if (!memSnap.exists) return false;
  const d = memSnap.data() || {};
  return (
    d.status === 'active' &&
    ['institution_admin', 'admin', 'teacher', 'counselor', 'staff', 'owner'].includes(
      String(d.role || '').toLowerCase()
    )
  );
}

async function isLinkedParent(parentUid, childUid) {
  const pclSnap = await db
    .collection('parent_child_links')
    .where('parentUid', '==', parentUid)
    .where('childUid', '==', childUid)
    .where('status', '==', 'active')
    .limit(1)
    .get();
  if (!pclSnap.empty) return true;
  const linkSnap = await db.collection('users').doc(parentUid).collection('linked_children').doc(childUid).get();
  if (linkSnap.exists && linkSnap.data()?.status === 'active') return true;
  const childSnap = await db.collection('users').doc(childUid).get();
  if (childSnap.exists && childSnap.data()?.parentUid === parentUid) return true;
  return false;
}

// ---------------------------------------------------------------------------
// 1. parseSchemeOfWork
// ---------------------------------------------------------------------------
exports.parseSchemeOfWork = onCall(
  { timeoutSeconds: 300, memory: '1GiB', secrets: [OPENAI_API_KEY, GEMINI_API_KEY] },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Please sign in to create or scan a syllabus.');
    }
    const uid = request.auth.uid;
    const data = request.data || {};

    const action = String(data.action || '').trim().toLowerCase();
    if (action === 'expand_topic' || action === 'split_topic') {
      const topic = data.topic && typeof data.topic === 'object' ? data.topic : null;
      if (!topic || !topic.title) {
        throw new HttpsError('invalid-argument', 'A valid topic with a title is required.');
      }
      const { providerCfg } = await resolveSyllabusLLMConfig();
      const expanded = await expandOrSplitTopicWithAI({
        providerCfg,
        callLLM: callLLMGeneric,
        cleanAndParseJson,
        subject: String(data.subject || 'Subject').trim(),
        level: String(data.level || 'SS3').trim(),
        examType: String(data.examType || data.term || 'WAEC / JAMB').trim(),
        moduleTitle: String(data.moduleTitle || 'Module').trim(),
        topic,
        mode: action === 'split_topic' ? 'split' : 'deepen',
      });
      return {
        ok: true,
        topics: expanded.map((t, idx) => ({
          id: `top_${Date.now()}_${idx}`,
          title: String(t.title || topic.title).trim(),
          weekNumber: Number(topic.weekNumber) || 1,
          order: idx + 1,
          estimatedHours: Math.max(0.5, Number(t.estimatedHours) || 2),
          isHighYield: Boolean(t.isHighYield),
          highYieldNote: t.highYieldNote ? String(t.highYieldNote).trim() : '',
          subtopics: Array.isArray(t.subtopics) ? t.subtopics.map((s) => String(s).trim()).filter(Boolean) : [],
          objectives: Array.isArray(t.objectives) ? t.objectives.map((o) => String(o).trim()).filter(Boolean) : [],
          learningSteps: Array.isArray(t.learningSteps)
            ? t.learningSteps.map((s) => String(s).trim()).filter(Boolean)
            : [],
          examFocusNotes: t.examFocusNotes ? String(t.examFocusNotes).trim() : '',
        })),
      };
    }

    const rawSubject = String(data.subject || '').trim();
    const schemeText = String(data.schemeText || '').trim().slice(0, 80000);
    if (!rawSubject && !schemeText) {
      throw new HttpsError('invalid-argument', 'Provide a subject title or upload/paste a scheme of work.');
    }
    const subject = rawSubject || 'Course Curriculum';

    const examType = String(data.examType || 'Term Curriculum').trim();
    const level = String(data.level || 'SS2').trim();
    const targetLevels = Array.isArray(data.targetLevels)
      ? data.targetLevels.map((l) => String(l).trim()).filter(Boolean)
      : [];
    const term = String(data.term || '').trim();
    const educationLevel = String(data.educationLevel || 'Secondary').trim();
    const weeklyHours = Math.min(40, Math.max(1, Number(data.weeklyHours) || 5));
    const strictSequential = Boolean(data.strictSequential);
    const saveToStudent = data.saveToStudent !== false;
    const saveAsTemplate = Boolean(data.saveAsTemplate);
    const institutionId = data.institutionId ? String(data.institutionId).trim() : null;
    const courseCode = data.courseCode ? String(data.courseCode).trim() : null;
    const creditUnits = data.creditUnits ? Number(data.creditUnits) : null;

    if (saveAsTemplate) {
      const adminUser = await isGlobalAdmin(uid);
      const staffUser = institutionId ? await isInstitutionStaff(uid, institutionId) : false;
      const callerSnap = await db.collection('users').doc(uid).get();
      const callerRole = String(callerSnap.data()?.role || '').toLowerCase();
      const isParentOrSponsor =
        callerRole === 'parent' || callerRole === 'sponsor' || Boolean(callerSnap.data()?.isSponsor);
      if (!adminUser && !staffUser && !isParentOrSponsor) {
        throw new HttpsError('permission-denied', 'Only admins, schools, parents, or sponsors can publish curriculum templates.');
      }
    }

    const { providerCfg } = await resolveSyllabusLLMConfig();

    let parsed;
    let coverageReport = null;

    if (schemeText) {
      try {
        const result = await parseSyllabusWithMapReduce({
          providerCfg,
          callLLM: callLLMGeneric,
          cleanAndParseJson,
          schemeText,
          subject,
          courseCode,
          examType,
          level,
          term,
          educationLevel,
          weeklyHours,
        });
        parsed = result.parsed;
        coverageReport = result.coverageReport;
      } catch (err) {
        throw new HttpsError('internal', `Could not parse structured curriculum from AI: ${err.message}`);
      }
    } else {
      const prompt = `You are an elite curriculum architect for Nigerian secondary schools (NERDC/WAEC/JAMB/NECO) and universities (NUC).
Design an authoritative, comprehensive, exam-ready official curriculum (${educationLevel === 'Undergraduate' ? 'NUC University Course Syllabus' : 'NERDC / WAEC / JAMB aligned Scheme of Work'}) for:
- Subject / Course: ${subject}${courseCode ? ` (${courseCode})` : ''}
- Education Level: ${educationLevel}
- Class / Level: ${level}
- Term / Exam Focus: ${term || examType}
- Weekly Study Availability: ${weeklyHours} hours/week

Organize into 4 to 6 progressive modules with 3 to 6 atomic topics per module.
For EVERY topic, include:
- Concrete "subtopics" (all specific laws, methods, sub-concepts, or definitions the student must study)
- 2 to 4 measurable exam "objectives"
- 3 to 4 progressive "learningSteps" ordered from foundational intuition -> core principles -> worked examples -> exam application
- Concise "examFocusNotes" flagging key distinctions or exam traps.

OUTPUT RULES:
Respond EXCLUSIVELY with a single valid JSON object (no markdown fences, no preamble, no trailing commentary):
{
  "subject": "${subject}",
  "examType": "${examType}",
  "level": "${level}",
  "term": "${term || examType}",
  "estimatedTotalHours": 24,
  "overview": "Concise 1-2 sentence overview of what the student will master.",
  "modules": [
    {
      "id": "mod_1",
      "title": "Module 1: Descriptive Module Title",
      "order": 1,
      "estimatedHours": 6,
      "topics": [
        {
          "id": "top_1_1",
          "title": "Specific Topic Title",
          "order": 1,
          "weekNumber": 1,
          "isHighYield": true,
          "highYieldNote": "Short reason why this is frequently tested",
          "estimatedHours": 2,
          "subtopics": ["Sub-concept 1", "Sub-concept 2", "Sub-concept 3"],
          "objectives": ["Concrete measurable objective 1", "Concrete measurable objective 2"],
          "learningSteps": [
            "Step 1: Foundational concept & everyday intuition",
            "Step 2: Core principles, rules, or formulas",
            "Step 3: Guided step-by-step worked example",
            "Step 4: Practice drills & exam application"
          ],
          "examFocusNotes": "Key distinction, formula, or common exam trap."
        }
      ]
    }
  ]
}`;

      const rawText = await callLLMGeneric(
        { ...providerCfg, temperature: 0.3, maxTokens: 8192, jsonMode: true },
        [
          {
            role: 'system',
            content: 'You are a curriculum structuring engine. Return strictly valid JSON only.',
          },
          { role: 'user', content: prompt },
        ]
      );

      try {
        parsed = cleanAndParseJson(rawText);
      } catch (err) {
        throw new HttpsError('internal', `Could not parse structured curriculum from AI: ${err.message}`);
      }
    }

    const resolvedSubject = rawSubject || String(parsed.subject || subject).trim();
    const normalized = normalizeSyllabusTree(parsed, {
      subject: resolvedSubject,
      examType,
      level,
      targetLevels,
      term,
      educationLevel,
      strictSequential,
      courseCode,
      creditUnits,
    });

    const userSnap = await db.collection('users').doc(uid).get();
    const userData = userSnap.data() || {};
    const creatorName = userData.displayName || userData.fullName || userData.name || 'Akeko User';

    let syllabusId = null;
    let templateId = null;

    if (saveAsTemplate) {
      const adminUser = await isGlobalAdmin(uid);
      const userRole = String(userData.role || '').toLowerCase();
      const scope = institutionId
        ? 'institution'
        : userRole === 'parent'
          ? 'parent'
          : userRole === 'sponsor' || userData.isSponsor
            ? 'sponsor'
            : adminUser
              ? 'official'
              : 'custom';
      const tmplRef = await db.collection('curriculum_templates').add({
        ...normalized,
        scope,
        institutionId: institutionId || null,
        createdByUid: uid,
        createdByName: creatorName,
        createdByRole: adminUser ? 'admin' : institutionId ? 'institution' : userRole || 'user',
        published: true,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      templateId = tmplRef.id;
    }

    if (saveToStudent) {
      const sourceType =
        educationLevel === 'Undergraduate' || educationLevel === 'Graduate'
          ? 'student_course'
          : 'student_custom';
      const sylRef = await db.collection('users').doc(uid).collection('syllabuses').add({
        ...normalized,
        sourceType,
        templateId: templateId || null,
        assignedByUid: uid,
        assignedByName: creatorName,
        assignedByRole: userData.role || 'student',
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      syllabusId = sylRef.id;
    }

    return {
      ok: true,
      syllabusId,
      templateId,
      ...(coverageReport ? { coverageReport } : {}),
      syllabus: {
        id: syllabusId || templateId || 'generated',
        ...normalized,
      },
    };
  }
);

// ---------------------------------------------------------------------------
// 2. assignCurriculumToStudents
// ---------------------------------------------------------------------------
exports.assignCurriculumToStudents = onCall({ timeoutSeconds: 60, memory: '256MiB' }, async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication required.');
  }
  const uid = request.auth.uid;
  const data = request.data || {};
  const targetType = String(data.targetType || 'self').toLowerCase();
  const templateId = data.templateId ? String(data.templateId).trim() : null;
  const inlineSyllabus = data.inlineSyllabus || null;
  const targetUid = data.targetUid ? String(data.targetUid).trim() : null;
  const institutionId = data.institutionId ? String(data.institutionId).trim() : null;
  const classId = data.classId ? String(data.classId).trim() : null;

  let sourceDoc = null;
  let templateScope = 'custom';
  if (templateId) {
    const tSnap = await db.collection('curriculum_templates').doc(templateId).get();
    if (!tSnap.exists) {
      throw new HttpsError('not-found', 'Curriculum template not found.');
    }
    sourceDoc = tSnap.data();
    templateScope = sourceDoc.scope || 'official';
  } else if (inlineSyllabus && Array.isArray(inlineSyllabus.modules)) {
    sourceDoc = inlineSyllabus;
  } else {
    throw new HttpsError('invalid-argument', 'Provide either templateId or inlineSyllabus.');
  }

  const strictSequential =
    typeof data.strictSequential === 'boolean'
      ? data.strictSequential
      : Boolean(sourceDoc.strictSequential);

  const actorSnap = await db.collection('users').doc(uid).get();
  const actorData = actorSnap.data() || {};
  const actorName = actorData.displayName || actorData.fullName || actorData.name || 'Akeko';
  const adminUser = actorData.role === 'admin' || actorData.isAdmin === true;

  let targetStudentUids = [];
  let sourceType = 'official_template';
  let assignedByRole = actorData.role || 'student';

  if (targetType === 'self') {
    targetStudentUids = [uid];
    sourceType =
      templateScope === 'official'
        ? 'official_template'
        : templateScope === 'institution'
          ? 'school_term'
          : 'student_course';
    assignedByRole = 'student';
  } else if (targetType === 'child') {
    if (!targetUid) throw new HttpsError('invalid-argument', 'targetUid is required for child assignment.');
    const allowed = adminUser || (await isLinkedParent(uid, targetUid));
    if (!allowed) throw new HttpsError('permission-denied', 'You are not linked as an active parent for this student.');
    targetStudentUids = [targetUid];
    sourceType = 'parent_plan';
    assignedByRole = 'parent';
  } else if (targetType === 'student') {
    if (!targetUid || !institutionId) {
      throw new HttpsError('invalid-argument', 'targetUid and institutionId are required.');
    }
    const allowed = adminUser || (await isInstitutionStaff(uid, institutionId));
    if (!allowed) throw new HttpsError('permission-denied', 'Only verified school staff can assign to institution students.');
    targetStudentUids = [targetUid];
    sourceType = 'school_term';
    assignedByRole = 'institution';
  } else if (targetType === 'class') {
    if (!institutionId || !classId) {
      throw new HttpsError('invalid-argument', 'institutionId and classId are required for class assignment.');
    }
    const allowed = adminUser || (await isInstitutionStaff(uid, institutionId));
    if (!allowed) throw new HttpsError('permission-denied', 'Only verified school staff can assign to a class.');

    const uidSet = new Set();

    // Primary roster: institutions/{institutionId}/members
    const membersQuery =
      classId === 'all'
        ? db.collection('institutions').doc(institutionId).collection('members').where('role', '==', 'student')
        : db.collection('institutions').doc(institutionId).collection('members').where('classId', '==', classId);
    const membersSnap = await membersQuery.get();
    membersSnap.forEach((docSnap) => {
      const md = docSnap.data() || {};
      if (md.role === 'student' && md.status !== 'removed' && md.status !== 'paused') {
        const sid = md.uid || docSnap.id;
        if (sid) uidSet.add(sid);
      }
    });

    // Legacy fallback: institutions/{institutionId}/students or users collection
    if (uidSet.size === 0 && classId !== 'all') {
      const classMembersSnap = await db
        .collection('institutions')
        .doc(institutionId)
        .collection('members')
        .where('role', '==', 'student')
        .where('classId', '==', classId)
        .get();
      classMembersSnap.forEach((docSnap) => {
        const sd = docSnap.data() || {};
        if (sd.status === 'removed' || sd.status === 'paused') return;
        const sid = sd.uid || sd.studentUid || docSnap.id;
        if (sid) uidSet.add(sid);
      });
    }

    if (uidSet.size === 0 && classId !== 'all') {
      const userMatches = await db
        .collection('users')
        .where('institutionId', '==', institutionId)
        .where('classId', '==', classId)
        .get();
      userMatches.forEach((docSnap) => uidSet.add(docSnap.id));
    }

    targetStudentUids = Array.from(uidSet);
    sourceType = 'school_term';
    assignedByRole = 'institution';
  } else if (targetType === 'sponsor_cohort' || targetType === 'sponsor_student') {
    const role = String(actorData.role || '').toLowerCase();
    const isSponsorAllowed =
      adminUser || role === 'sponsor' || Boolean(actorData.isSponsor);
    if (!isSponsorAllowed) {
      throw new HttpsError('permission-denied', 'Only Sponsor accounts can assign sponsor curriculums.');
    }

    const codeSnaps = await db
      .collection('sponsor_codes')
      .where('sponsorId', '==', uid)
      .limit(50)
      .get();
    const codeDocs = [...codeSnaps.docs];
    const seenCodes = new Set(codeDocs.map((d) => d.id));
    const assignedCodes = Array.isArray(actorData.assignedSponsorCodes)
      ? actorData.assignedSponsorCodes.map((c) => String(c).trim().toUpperCase()).filter(Boolean)
      : [];
    for (const c of assignedCodes) {
      if (seenCodes.has(c)) continue;
      const snap = await db.collection('sponsor_codes').doc(c).get();
      if (snap.exists) {
        codeDocs.push(snap);
        seenCodes.add(c);
      }
    }

    const beneficiarySet = new Set();
    await Promise.all(
      codeDocs.map(async (cDoc) => {
        const redSnap = await cDoc.ref.collection('redemptions').limit(500).get().catch(() => null);
        if (redSnap) redSnap.docs.forEach((rd) => beneficiarySet.add(rd.id));
      })
    );

    if (targetType === 'sponsor_student') {
      if (!targetUid || !beneficiarySet.has(targetUid)) {
        throw new HttpsError(
          'permission-denied',
          'Target student is not a verified beneficiary of your sponsor codes.'
        );
      }
      targetStudentUids = [targetUid];
    } else {
      targetStudentUids = Array.from(beneficiarySet);
    }
    sourceType = 'sponsor_plan';
    assignedByRole = 'sponsor';
  } else {
    throw new HttpsError(
      'invalid-argument',
      'Invalid targetType. Use self, child, student, class, sponsor_cohort, or sponsor_student.'
    );
  }

  if (targetStudentUids.length === 0) {
    return { ok: true, assignedCount: 0, syllabusIds: [], message: 'No students found in the selected target.' };
  }

  const baseClone = resetProgressForClone(
    {
      ...sourceDoc,
      term: data.term || sourceDoc.term || null,
    },
    strictSequential
  );

  const syllabusIds = [];
  // Chunk writes into batches of <= 200 students (up to 400 ops/batch, safely under Firestore 500-op limit)
  const CHUNK_SIZE = 200;
  for (let i = 0; i < targetStudentUids.length; i += CHUNK_SIZE) {
    const chunk = targetStudentUids.slice(i, i + CHUNK_SIZE);
    const batch = db.batch();

    for (const studentUid of chunk) {
      const newRef = db.collection('users').doc(studentUid).collection('syllabuses').doc();
      syllabusIds.push(newRef.id);
      batch.set(newRef, {
        ...baseClone,
        sourceType,
        templateId: templateId || null,
        institutionId: institutionId || sourceDoc.institutionId || null,
        classId: classId || null,
        assignedByUid: uid,
        assignedByName: actorName,
        assignedByRole,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      if (targetType !== 'self') {
        const notifRef = db.collection('notifications').doc();
        batch.set(notifRef, {
          userId: studentUid,
          title: `New ${baseClone.subject} Syllabus Assigned`,
          body: `${actorName} assigned "${baseClone.subject}${baseClone.term ? ` · ${baseClone.term}` : ''}" to your AI Tutor Syllabus Study Path.`,
          type: 'syllabus_assigned',
          route: `/tutor?syllabusId=${newRef.id}`,
          read: false,
          syllabusId: newRef.id,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      }
    }

    await batch.commit();
  }

  return {
    ok: true,
    assignedCount: targetStudentUids.length,
    syllabusIds,
  };
});

// ---------------------------------------------------------------------------
// 3. syllabusTopicTutor
// ---------------------------------------------------------------------------
exports.syllabusTopicTutor = onCall({ timeoutSeconds: 90, memory: '512MiB', secrets: [OPENAI_API_KEY, GEMINI_API_KEY] }, async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Please sign in to study with the Syllabus AI Tutor.');
  }
  const data = request.data || {};
  const subject = String(data.subject || 'General').trim();
  const examType = String(data.examType || 'Curriculum').trim();
  const level = String(data.level || 'Secondary').trim();
  const moduleTitle = String(data.moduleTitle || 'Module').trim();
  const topicTitle = String(data.topicTitle || '').trim();
  if (!topicTitle) {
    throw new HttpsError('invalid-argument', 'topicTitle is required.');
  }

  const objectives = Array.isArray(data.objectives)
    ? data.objectives.map((o) => `- ${String(o).trim()}`).join('\n')
    : '- Master the core principles of this topic';
  const subtopicsList = Array.isArray(data.subtopics)
    ? data.subtopics.map((s) => String(s).trim()).filter(Boolean)
    : [];
  const learningStepsList = Array.isArray(data.learningSteps)
    ? data.learningSteps.map((s) => String(s).trim()).filter(Boolean)
    : [];
  const coveredSubtopics = Array.isArray(data.coveredSubtopics)
    ? data.coveredSubtopics.map((s) => String(s).trim()).filter(Boolean)
    : [];
  const focusedSubtopic = String(data.focusedSubtopic || '').trim();
  const activeStepIndex =
    typeof data.activeStepIndex === 'number' && Number.isInteger(data.activeStepIndex)
      ? data.activeStepIndex
      : null;
  const previousTopicTitle = String(data.previousTopicTitle || '').trim();
  const nextTopicTitle = String(data.nextTopicTitle || '').trim();
  const topicPos =
    data.topicPosition && typeof data.topicPosition === 'object' ? data.topicPosition : null;

  const sequenceLines = [];
  if (topicPos && topicPos.index && topicPos.total) {
    sequenceLines.push(
      `- Syllabus Position: Topic ${topicPos.index} of ${topicPos.total}${topicPos.weekNumber ? ` (Week ${topicPos.weekNumber})` : ''}`
    );
  }
  if (previousTopicTitle) {
    sequenceLines.push(`- Prior Topic Already Studied: "${previousTopicTitle}" (bridge briefly from it when helpful)`);
  }
  if (nextTopicTitle) {
    sequenceLines.push(`- Upcoming Next Topic: "${nextTopicTitle}" (do not jump ahead into it prematurely, just preview the bridge at the end if finishing this topic)`);
  }
  const sequenceBlock =
    sequenceLines.length > 0 ? `\nSEQUENTIAL CURRICULUM FLOW:\n${sequenceLines.join('\n')}` : '';

  const subtopicsBlock =
    subtopicsList.length > 0
      ? `\nREQUIRED SUB-CONCEPTS / METHODS TO COVER SYSTEMATICALLY (DO NOT SKIP ANY):\n${subtopicsList
          .map((s) => `- ${s}${coveredSubtopics.includes(s) ? ' [already explored]' : ''}`)
          .join('\n')}`
      : '';
  const learningStepsBlock =
    learningStepsList.length > 0
      ? `\nTOPIC STUDY ACTION PLAN (SEQUENTIAL STEPS):\n${learningStepsList
          .map((st, idx) => `${idx + 1}. ${st}${activeStepIndex === idx ? '  <-- CURRENT ACTIVE STEP' : ''}`)
          .join('\n')}`
      : '';
  const examFocusNotes = data.examFocusNotes ? `\nEXAM FOCUS & KEY DISTINCTIONS:\n${String(data.examFocusNotes).trim()}` : '';

  const langCode = String(data.language || 'en').toLowerCase();
  const languageInstruction = LANGUAGE_LABELS[langCode] || LANGUAGE_LABELS.en;
  const action = String(data.action || 'teach').toLowerCase();
  const history = Array.isArray(data.history) ? data.history.slice(-10) : [];
  const userMessage = String(data.userMessage || '').trim();
  const missedConcepts = Array.isArray(data.missedConcepts) ? data.missedConcepts : [];

  const [{ providerCfg, topicTutorPrompt }, visCfg] = await Promise.all([
    resolveSyllabusLLMConfig(),
    loadVisualAiConfig(),
  ]);
  const diagramMode = normalizeDiagramMode(data.diagramMode || 'auto_expand');
  const tier = resolveAcademicTier(level);
  const tierSpec = TIER_PEDAGOGY_PROMPTS[tier] || TIER_PEDAGOGY_PROMPTS.ss;
  const visualDirective = buildVisualPromptDirective(visCfg, { diagramMode });

  // Load Student Learning DNA profile (automatically adapts lesson pedagogy to their style & gapType)
  let learningProfile =
    data.learningProfile && typeof data.learningProfile === 'object' ? data.learningProfile : null;
  if (!learningProfile) {
    try {
      const uSnap = await db.collection('users').doc(request.auth.uid).get();
      if (uSnap.exists) {
        const u = uSnap.data() || {};
        if (u.learningProfile && typeof u.learningProfile === 'object') {
          learningProfile = u.learningProfile;
        }
      }
    } catch (_) {}
  }
  const gapType = String(data.gapType || '').trim();
  const adaptiveStyleBlock = buildAdaptiveStyleBlock(learningProfile, gapType);

  const baseSystemPrompt = String(topicTutorPrompt || DEFAULT_TOPIC_TUTOR_PROMPT)
    .replaceAll('{{subject}}', subject)
    .replaceAll('{{exam_type}}', examType)
    .replaceAll('{{level}}', level)
    .replaceAll('{{module_title}}', moduleTitle)
    .replaceAll('{{topic_title}}', topicTitle)
    .replaceAll('{{objectives}}', objectives)
    .replaceAll('{{language_instruction}}', languageInstruction)
    .replaceAll('{{language}}', languageInstruction);

  const enrichedSystemPrompt = `${tierSpec.persona}
${baseSystemPrompt}${sequenceBlock}${subtopicsBlock}${learningStepsBlock}${examFocusNotes}

${tierSpec.depthRules}${adaptiveStyleBlock}

ADDITIONAL STRUCTURED PRESENTATION RULES:
- Respond in ${languageInstruction}.
- Respect the TOPIC STUDY ACTION PLAN sequence and REQUIRED SUB-CONCEPTS listed above — teach deeply and systematically so the student masters every single exam requirement without skipping any named method, law, or definition.
- Use proper Markdown headings (### / ####), KaTeX LaTeX ($...$ / $$...$$), structured Markdown tables, and code/pseudocode blocks where appropriate.
- ${visualDirective}
- Include a clearly titled \`**Common Exam Traps:**\` subsection (incorporating any Exam Focus Notes above).
- End the visible response with a concise, warm 1-sentence \`**Closing Note:**\` asking if the student has any question (even outside this topic) before moving to the next step or attempting the Mastery Checkpoint.
- On teaching turns, append ONE hidden interactive mastery check marker at the very end:
  <!--AKEKO_CHECK:{"question":"Targeted ${level} question testing what was just taught","options":["Option A","Option B","Option C","Option D"],"correctIndex":1,"explanation":"Concise explanation.","conceptTag":"${focusedSubtopic || topicTitle}"}-->`;

  const messages = [
    {
      role: 'system',
      content: enrichedSystemPrompt,
    },
  ];

  for (const turn of history) {
    if (!turn || !turn.content) continue;
    const role = turn.role === 'assistant' || turn.sender === 'assistant' ? 'assistant' : 'user';
    const rawContent = String(turn.content).slice(0, 3000);
    messages.push({
      role,
      content: role === 'assistant' ? stripHistoricalRawDiagrams(rawContent, visCfg) : rawContent,
    });
  }

  if (action === 'teach_step' && activeStepIndex !== null && learningStepsList[activeStepIndex]) {
    const stepText = learningStepsList[activeStepIndex];
    const stepNum = activeStepIndex + 1;
    const totalSteps = learningStepsList.length;
    const nextStepText =
      activeStepIndex + 1 < totalSteps ? learningStepsList[activeStepIndex + 1] : null;
    const remainingSubs = subtopicsList.filter((s) => !coveredSubtopics.includes(s));

    messages.push({
      role: 'user',
      content: `Guide me thoroughly through **Step ${stepNum} of ${totalSteps}** of our Study Action Plan for "${topicTitle}" (${subject} - ${level}):
**Current Step (${stepNum}/${totalSteps}):** ${stepText}
${stepNum === 1 && previousTopicTitle ? `Start with a quick 1-sentence bridge from the previous topic ("${previousTopicTitle}").` : ''}
${remainingSubs.length > 0 ? `Relevant sub-concepts to weave in deeply where applicable:\n${remainingSubs.map((s) => `- ${s}`).join('\n')}` : ''}
${nextStepText ? `Keep focus sharp on Step ${stepNum} — do NOT rush ahead into Step ${stepNum + 1} ("${nextStepText}"); briefly preview it in your closing note.` : `This is the final step (${stepNum}/${totalSteps}) — synthesize exam application & readiness for the 5-Question Mastery Checkpoint${nextTopicTitle ? ` before advancing to "${nextTopicTitle}"` : ''}.`}
Include crisp explanations, equations (KaTeX) or a Markdown comparison table / worked example, **Common Exam Traps:**, a warm 1-sentence **Closing Note:**, and the hidden <!--AKEKO_CHECK:{...}--> marker testing Step ${stepNum}.`,
    });
  } else if (action === 'teach_subtopic' && focusedSubtopic) {
    messages.push({
      role: 'user',
      content: `Give me a focused, exam-grade deep dive on the specific sub-concept **"${focusedSubtopic}"** under "${topicTitle}" (${subject} - ${level}).
Cover:
1. Clear definition & underlying scientific/theoretical principle
2. Apparatus, formula, diagram, or worked step-by-step example (using KaTeX / Markdown table where useful)
3. Real-life / Nigerian everyday or industrial application
4. **Common Exam Traps:** How ${examType} examiners test "${focusedSubtopic}" and trick candidates
Finish with a warm 1-sentence **Closing Note:** and ONE hidden <!--AKEKO_CHECK:{...}--> strictly testing "${focusedSubtopic}".`,
    });
  } else if (action === 'teach') {
    messages.push({
      role: 'user',
      content: `Deliver a FULL, comprehensive ${level}-calibrated lesson on "${topicTitle}" under "${moduleTitle}" (${subject}).
${previousTopicTitle ? `Begin with a brief 1-sentence link from the previous topic ("${previousTopicTitle}").` : ''}
Cover EVERY learning objective thoroughly:
${objectives}${subtopicsList.length > 0 ? `\n\nExplicitly teach EVERY sub-concept/method listed here (do not skip any):\n${subtopicsList.map((s) => `- ${s}`).join('\n')}` : ''}${learningStepsList.length > 0 ? `\n\nStructure your lesson following these progressive study steps:\n${learningStepsList.map((s, i) => `${i + 1}. ${s}`).join('\n')}` : ''}
Include formal definitions & equations (KaTeX), at least ONE concrete Markdown comparison table, worked derivation/code block, or diagram/chart, real-world context, **Common Exam Traps:**, a natural 1-sentence **Closing Note:**, and the hidden <!--AKEKO_CHECK:{...}--> marker.`,
    });
  } else if (action === 'remediate') {
    const gapSummary = missedConcepts.length > 0
      ? missedConcepts.map((c) => `- ${String(c)}`).join('\n')
      : `- General misconceptions on ${topicTitle}`;
    messages.push({
      role: 'user',
      content: `I just attempted the Mastery Quiz for "${topicTitle}" and missed these specific areas:\n${gapSummary}\n\nPlease give me a focused, encouraging **Remedial Micro-Lesson** targeting ONLY those weak points using a simpler analogy, a worked fix-it example, and 1 quick confidence-builder <!--AKEKO_CHECK:{...}--> before I retake the checkpoint.`,
    });
  } else if (action === 'prerequisite_rescue') {
    messages.push({
      role: 'user',
      content: `I'm feeling lost on "${topicTitle}" (${subject} - ${level}). Please run a **Prerequisite Rescue** bridge lesson!
Structure it clearly with Markdown headings:
### 1. Foundation Concepts Needed First
### 2. Quick Visual / Worked Refresher
### 3. How It Connects Back to "${topicTitle}"
Finish with a natural **Closing Note:** and a warm-up <!--AKEKO_CHECK:{...}-->.`,
    });
  } else {
    if (!userMessage) {
      throw new HttpsError('invalid-argument', 'userMessage is required for reply action.');
    }
    messages.push({
      role: 'user',
      content: userMessage.slice(0, 3000),
    });
  }

  const rawReply = await callLLMGeneric(
    { ...providerCfg, temperature: 0.5, maxTokens: 3600 },
    messages
  );
  const { cleanText: replyNoCheck, masteryCheck } = extractMasteryCheckMarker(
    String(rawReply || '').trim()
  );
  const {
    cleanReply: reply,
    suggestedVisuals: rawVisuals,
  } = enforceVisualModelOutput(replyNoCheck, {
    visCfg,
    subject,
    topic: topicTitle,
    subTopicTitle: focusedSubtopic || topicTitle,
    userMessage,
    diagramMode,
    action,
  });
  const suggestedVisuals = await enrichSuggestedVisualsWithCache(rawVisuals, visCfg);
  const suggestedVisual = suggestedVisuals[0] || null;
  const visualPlacement = suggestedVisual?.visualPlacement || null;

  return {
    ok: true,
    reply,
    diagramMode,
    ...(masteryCheck ? { masteryCheck } : {}),
    ...(suggestedVisual ? { suggestedVisual } : {}),
    ...(suggestedVisuals.length > 0 ? { suggestedVisuals } : {}),
    ...(visualPlacement ? { visualPlacement } : {}),
    provider: providerCfg.providerId,
    model: providerCfg.model,
  };
});

// ---------------------------------------------------------------------------
// 5. syncTemplateEditsToStudents (Opt-in non-destructive curriculum sync)
// ---------------------------------------------------------------------------
exports.syncTemplateEditsToStudents = onCall(
  { timeoutSeconds: 60, memory: '256MiB' },
  async (request) => {
    if (!request.auth?.uid) {
      throw new HttpsError('unauthenticated', 'Sign in required.');
    }
    const uid = request.auth.uid;
    const templateId = String(request.data?.templateId || '').trim();
    if (!templateId) {
      throw new HttpsError('invalid-argument', 'templateId is required.');
    }

    const tSnap = await db.collection('curriculum_templates').doc(templateId).get();
    if (!tSnap.exists) {
      throw new HttpsError('not-found', 'Curriculum template not found.');
    }
    const tmpl = tSnap.data() || {};
    const adminUser = await isGlobalAdmin(uid);
    const isOwner = tmpl.createdByUid === uid;
    const isStaff = tmpl.institutionId ? await isInstitutionStaff(uid, tmpl.institutionId) : false;
    if (!adminUser && !isOwner && !isStaff) {
      throw new HttpsError('permission-denied', 'Not authorized to sync this template.');
    }

    const assignedSnap = await db
      .collectionGroup('syllabuses')
      .where('templateId', '==', templateId)
      .limit(300)
      .get();

    if (assignedSnap.empty) {
      return { ok: true, syncedCount: 0 };
    }

    const tmplModules = Array.isArray(tmpl.modules) ? tmpl.modules : [];
    const batch = db.batch();
    let syncedCount = 0;

    for (const docSnap of assignedSnap.docs) {
      const existing = docSnap.data() || {};
      // Build lookup of already-mastered / in-progress topic states by topic id or normalized title
      const statusMap = new Map();
      const existingMods = Array.isArray(existing.modules) ? existing.modules : [];
      for (const em of existingMods) {
        for (const et of Array.isArray(em.topics) ? em.topics : []) {
          const keyById = et.id ? `id:${et.id}` : null;
          const keyByTitle = `t:${String(et.title || '').trim().toLowerCase()}`;
          if (keyById) statusMap.set(keyById, et);
          statusMap.set(keyByTitle, et);
        }
      }

      let totalTopics = 0;
      let masteredTopics = 0;
      const mergedModules = tmplModules.map((m, mIdx) => {
        const topics = (Array.isArray(m.topics) ? m.topics : []).map((t, tIdx) => {
          totalTopics += 1;
          const prev =
            (t.id ? statusMap.get(`id:${t.id}`) : null) ||
            statusMap.get(`t:${String(t.title || '').trim().toLowerCase()}`);
          const isMastered = prev?.status === 'mastered';
          if (isMastered) masteredTopics += 1;
          return {
            ...t,
            id: t.id || `top_${mIdx + 1}_${tIdx + 1}`,
            order: tIdx + 1,
            status: isMastered ? 'mastered' : prev?.status || 'ready',
            ...(prev?.masteryScore !== undefined ? { masteryScore: prev.masteryScore } : {}),
            ...(prev?.masteredAt ? { masteredAt: prev.masteredAt } : {}),
          };
        });
        return {
          ...m,
          id: m.id || `mod_${mIdx + 1}`,
          order: mIdx + 1,
          topics,
        };
      });

      const progressPercent =
        totalTopics > 0 ? Math.round((masteredTopics / totalTopics) * 100) : 0;

      batch.update(docSnap.ref, {
        subject: tmpl.subject || existing.subject,
        term: tmpl.term || existing.term,
        level: tmpl.level || existing.level,
        ...(Array.isArray(tmpl.targetLevels) && tmpl.targetLevels.length > 0
          ? { targetLevels: tmpl.targetLevels }
          : {}),
        overview: tmpl.overview || existing.overview || '',
        strictSequential: Boolean(tmpl.strictSequential),
        modules: mergedModules,
        totalTopics,
        masteredTopics,
        progressPercent,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      syncedCount += 1;
    }

    await batch.commit();
    return { ok: true, syncedCount };
  }
);

// ---------------------------------------------------------------------------
// 4. generateTopicMasteryQuiz
// ---------------------------------------------------------------------------
function extractOptionArray(docData) {
  if (Array.isArray(docData.options) && docData.options.length >= 4) {
    return docData.options.slice(0, 4).map((o) => String(o).trim());
  }
  const a = docData.optionA || docData.option_a || docData.options?.A || docData.options?.a;
  const b = docData.optionB || docData.option_b || docData.options?.B || docData.options?.b;
  const c = docData.optionC || docData.option_c || docData.options?.C || docData.options?.c;
  const d = docData.optionD || docData.option_d || docData.options?.D || docData.options?.d;
  if (a && b && c && d) {
    return [String(a).trim(), String(b).trim(), String(c).trim(), String(d).trim()];
  }
  return null;
}

function resolveCorrectIndex(docData, options) {
  const rawAns =
    docData.correct_answer ??
    docData.correctAnswer ??
    docData.answer ??
    docData.correct_option ??
    docData.ai_resolved_answer;
  const letter =
    matchAnswerToOptionLetter(rawAns, options) ||
    (typeof docData.correctIndex === 'number'
      ? matchAnswerToOptionLetter(docData.correctIndex, options)
      : null);
  return letter ? OPTION_LETTERS.indexOf(letter) : -1;
}

async function fetchMatchingPastQuestions(examType, subject, topicTitle, objectives, maxTake) {
  const upperExam = String(examType || '').toUpperCase();
  const examBuckets = [];
  if (upperExam.includes('JAMB') || upperExam.includes('UTME')) examBuckets.push('JAMB');
  if (upperExam.includes('WAEC') || upperExam.includes('SSCE') || upperExam.includes('TERM')) examBuckets.push('WAEC');
  if (upperExam.includes('NECO')) examBuckets.push('NECO');
  if (examBuckets.length === 0) return [];

  const subjectVariants = Array.from(
    new Set([
      subject,
      subject.toLowerCase(),
      subject.toUpperCase(),
      subject.charAt(0).toUpperCase() + subject.slice(1).toLowerCase(),
    ])
  );

  const keywordSource = `${topicTitle} ${(objectives || []).join(' ')}`.toLowerCase();
  const keywords = Array.from(
    new Set(
      keywordSource
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 4 && !['with', 'from', 'that', 'this', 'into', 'about', 'using', 'their', 'solve', 'explain', 'understand', 'define'].includes(w))
    )
  );
  if (keywords.length === 0) return [];

  const candidates = [];

  for (const exam of examBuckets) {
    for (const subj of subjectVariants) {
      try {
        const snap = await db.collection('past_questions').doc(exam).collection(subj).limit(80).get();
        if (snap.empty) continue;

        snap.forEach((docSnap) => {
          const d = docSnap.data() || {};
          const qText = String(d.question_text || d.question || '').trim();
          const options = extractOptionArray(d);
          if (!qText || !options) return;

          const haystack = `${d.topic || ''} ${qText} ${d.explanation || ''}`.toLowerCase();
          let score = 0;
          for (const kw of keywords) {
            if (haystack.includes(kw)) score += 1;
          }
          if (score > 0) {
            const cIdx = resolveCorrectIndex(d, options);
            if (cIdx < 0) return; // Never silently default unkeyed past questions to index 0
            candidates.push({
              score,
              id: `pq_${docSnap.id}`,
              question: qText,
              options,
              correctIndex: cIdx,
              explanation: String(d.explanation || d.ai_explanation || 'Verified Akeko past examination question.').trim(),
              conceptTag: String(d.topic || topicTitle).trim(),
              source: 'past_question',
              examBadge: `${exam}${d.year ? ` ${d.year}` : ''}`,
            });
          }
        });

        if (candidates.length > 0) break;
      } catch (err) {
        // Ignore missing subcollection variant
      }
    }
    if (candidates.length >= maxTake) break;
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, maxTake).map(({ score, ...rest }) => rest);
}

exports.generateTopicMasteryQuiz = onCall({ timeoutSeconds: 90, memory: '512MiB', secrets: [OPENAI_API_KEY, GEMINI_API_KEY] }, async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Please sign in to take a Mastery Quiz.');
  }
  const data = request.data || {};
  const subject = String(data.subject || 'General').trim();
  const examType = String(data.examType || 'WAEC').trim();
  const level = String(data.level || 'Secondary').trim();
  const moduleTitle = String(data.moduleTitle || 'Module').trim();
  const topicTitle = String(data.topicTitle || '').trim();
  if (!topicTitle) {
    throw new HttpsError('invalid-argument', 'topicTitle is required.');
  }

  const objectives = Array.isArray(data.objectives) ? data.objectives.map((o) => String(o).trim()).filter(Boolean) : [];
  const subtopics = Array.isArray(data.subtopics) ? data.subtopics.map((s) => String(s).trim()).filter(Boolean) : [];
  const count = Math.min(8, Math.max(3, Number(data.count) || 5));

  const { providerCfg, passMarkPercentage, generateQuizPrompt } = await resolveSyllabusLLMConfig();

  // Read live mastery & missed concepts for adaptive retake targeting
  let adaptiveQuizDirective = '';
  try {
    const uid = request.auth.uid;
    const [weakSnap, vaultSnap] = await Promise.all([
      db.collection('users').doc(uid).collection('weakness_progress').limit(25).get().catch(() => null),
      db.collection('users').doc(uid).collection('mistake_vault').where('status', '==', 'unresolved').limit(20).get().catch(() => null),
    ]);
    const subjLower = subject.toLowerCase();
    const topLower = topicTitle.toLowerCase();
    let priorScore = null;
    if (weakSnap && !weakSnap.empty) {
      weakSnap.forEach((d) => {
        const w = d.data() || {};
        const wTop = String(w.topic || '').toLowerCase();
        const wSub = String(w.subject || '').toLowerCase();
        if ((wSub.includes(subjLower) || subjLower.includes(wSub)) && (wTop.includes(topLower) || topLower.includes(wTop))) {
          if (typeof w.scorePercent === 'number') priorScore = w.scorePercent;
        }
      });
    }
    const missedTags = [];
    if (vaultSnap && !vaultSnap.empty) {
      vaultSnap.forEach((d) => {
        const m = d.data() || {};
        const mSub = String(m.subject || '').toLowerCase();
        if (mSub.includes(subjLower) || subjLower.includes(mSub)) {
          const tag = String(m.topic || '').trim();
          if (tag && !missedTags.includes(tag)) missedTags.push(tag);
        }
      });
    }
    const targetDifficulty =
      priorScore !== null && priorScore < 55
        ? 'foundational-to-medium (rebuild core rules first, then test exam application)'
        : priorScore !== null && priorScore >= 75
          ? 'challenging exam-level (focus on edge cases, derivations & subtle WAEC/JAMB distractors)'
          : 'balanced standard exam difficulty';

    adaptiveQuizDirective = `\nADAPTIVE CALIBRATION FOR THIS STUDENT:
- Target Difficulty Tier: ${targetDifficulty}${priorScore !== null ? ` (current topic mastery: ${Math.round(priorScore)}%)` : ''}
${missedTags.length > 0 ? `- Allocate ~70% of questions to probe these unresolved gap areas: ${missedTags.slice(0, 4).join(', ')}` : ''}`;
  } catch (_) {}

  // Step 1: Pull up to 2-3 verified past questions matching the topic + subtopics keywords
  const maxPast = Math.min(3, Math.floor(count * 0.6));
  const realPastQuestions = await fetchMatchingPastQuestions(
    examType,
    subject,
    topicTitle,
    [...subtopics, ...objectives],
    maxPast
  );
  const remaining = Math.max(0, count - realPastQuestions.length);

  let aiQuestions = [];
  if (remaining > 0) {
    const objLines = objectives.length > 0 ? objectives.map((o) => `- ${o}`).join('\n') : `- Core concepts of ${topicTitle}`;
    const subLines =
      subtopics.length > 0
        ? `\nSpecific Sub-Concepts to Test Across Questions:\n${subtopics.map((s) => `- ${s}`).join('\n')}`
        : '';
    const prompt =
      String(generateQuizPrompt || DEFAULT_QUIZ_PROMPT)
        .replaceAll('{{exam_type}}', examType)
        .replaceAll('{{level}}', level)
        .replaceAll('{{subject}}', subject)
        .replaceAll('{{module_title}}', moduleTitle)
        .replaceAll('{{topic_title}}', topicTitle)
        .replaceAll('{{objectives}}', `${objLines}${subLines}`)
        .replaceAll('{{count}}', String(remaining))
        .replaceAll('{{question_count}}', String(remaining)) + adaptiveQuizDirective;

    const raw = await callLLMGeneric(
      { ...providerCfg, temperature: 0.35, maxTokens: 3200, jsonMode: true },
      [
        {
          role: 'system',
          content: 'You are an exam assessment generator. Solve every question before building options. Output strictly valid JSON with a "questions" array.',
        },
        { role: 'user', content: prompt },
      ]
    );

    const parsed = cleanAndParseJson(raw);
    const list = Array.isArray(parsed.questions) ? parsed.questions : Array.isArray(parsed) ? parsed : [];
    const assembledAi = list
      .slice(0, remaining)
      .map((q, idx) => {
        const mcq = assembleVerifiedMcq(q, { maxOptions: 4, shuffle: true });
        if (!mcq) return null;
        return {
          id: `ai_q_${Date.now()}_${idx}`,
          question: mcq.question,
          options: mcq.options,
          correctIndex: mcq.correctIndex,
          explanation: mcq.explanation || 'Review the topic formula and learning objectives.',
          conceptTag: String(q.conceptTag || topicTitle).trim(),
          source: 'ai',
          examBadge: `${examType} Practice`,
        };
      })
      .filter(Boolean);

    const { questions: verifiedAi } = await verifyMcqBatchBlindly({
      questions: assembledAi,
      providerCfg,
      subject,
      examLabel: `${examType} Mastery Quiz`,
      callLLMGeneric,
    });
    aiQuestions = verifiedAi.filter((q) => typeof q.correctIndex === 'number' && q.correctIndex >= 0);
  }

  const combined = [...realPastQuestions, ...aiQuestions];
  if (combined.length === 0) {
    throw new HttpsError('internal', 'Could not generate mastery quiz questions for this topic. Please retry.');
  }

  return {
    ok: true,
    passMarkPercentage,
    realPastQuestionCount: realPastQuestions.length,
    questions: combined,
  };
});

// ---------------------------------------------------------------------------
// 6. diagnoseWeaknessTopic (Deep AI Confusion Diagnosis + Mastery Roadmap)
// ---------------------------------------------------------------------------
exports.diagnoseWeaknessTopic = onCall(
  { timeoutSeconds: 120, memory: '512MiB', secrets: [OPENAI_API_KEY, GEMINI_API_KEY] },
  async (request) => {
    if (!request.auth?.uid) {
      throw new HttpsError('unauthenticated', 'Please sign in to diagnose a weakness topic.');
    }
    const uid = request.auth.uid;
    const data = request.data || {};
    const subject = String(data.subject || '').trim();
    const topic = String(data.topic || '').trim();
    const weaknessId = String(data.weaknessId || '').trim();
    const forceRefresh = Boolean(data.forceRefresh);

    if (!subject || !topic) {
      throw new HttpsError('invalid-argument', 'Both subject and topic are required.');
    }

    const slug =
      weaknessId ||
      `${subject}_${topic}`
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '')
        .slice(0, 80);

    const userRef = db.collection('users').doc(uid);
    const wpRef = userRef.collection('weakness_progress').doc(slug);

    const [userSnap, wpSnap, vaultSnap] = await Promise.all([
      userRef.get().catch(() => null),
      wpRef.get().catch(() => null),
      userRef.collection('mistake_vault').limit(40).get().catch(() => null),
    ]);

    const userData = userSnap && userSnap.exists ? userSnap.data() || {} : {};
    const wpData = wpSnap && wpSnap.exists ? wpSnap.data() || {} : {};

    // Return cached diagnosis if fresh (< 7 days old) and user didn't click Re-Diagnose
    if (!forceRefresh && wpData.aiDiagnosis && typeof wpData.aiDiagnosis === 'object') {
      const cachedAtMs = wpData.aiDiagnosedAt?.toMillis
        ? wpData.aiDiagnosedAt.toMillis()
        : Date.parse(String(wpData.aiDiagnosedAt || '')) || 0;
      const ageDays = cachedAtMs > 0 ? (Date.now() - cachedAtMs) / (24 * 60 * 60 * 1000) : 99;
      if (ageDays < 7 && wpData.aiDiagnosis.masteryRoadmap?.modules?.length > 0) {
        return {
          ok: true,
          cached: true,
          missedQuestionsCount: Number(wpData.aiDiagnosis.missedQuestionsCount || 0),
          diagnosis: wpData.aiDiagnosis,
        };
      }
    }

    const level =
      String(data.level || userData.currentClass || userData.currentLevel || userData.educationLevel || 'SS3').trim();
    const educationLevel = String(data.educationLevel || userData.educationLevel || 'Secondary').trim();
    const scorePercent =
      typeof data.scorePercent === 'number'
        ? data.scorePercent
        : typeof wpData.scorePercent === 'number'
          ? wpData.scorePercent
          : 45;
    const gapType = String(data.gapType || wpData.gapType || 'conceptual').trim();
    const source = String(data.source || wpData.source || 'study_activity').trim();
    const learningProfile =
      userData.learningProfile && typeof userData.learningProfile === 'object'
        ? userData.learningProfile
        : null;

    // Pull exact missed questions from Mistake Vault matching this subject / topic
    const topicLower = topic.toLowerCase();
    const subjectLower = subject.toLowerCase();
    const topicTokens = topicLower
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 4);

    const matchedMistakes = [];
    if (vaultSnap && !vaultSnap.empty) {
      vaultSnap.forEach((docSnap) => {
        const m = docSnap.data() || {};
        const mSubj = String(m.subject || '').toLowerCase();
        const mTop = String(m.topic || '').toLowerCase();
        const mQ = String(m.question || '').toLowerCase();
        const sameSubject = !mSubj || mSubj.includes(subjectLower) || subjectLower.includes(mSubj);
        if (!sameSubject) return;
        const topicMatch =
          mTop.includes(topicLower) ||
          topicLower.includes(mTop) ||
          topicTokens.some((tok) => mTop.includes(tok) || mQ.includes(tok));
        if (topicMatch) {
          matchedMistakes.push({
            question: String(m.question || '').slice(0, 260),
            chosen: String(m.lastChosen || 'Skipped').slice(0, 120),
            correct: String(m.correctAnswer || '').slice(0, 120),
            errorType: String(m.errorType || 'conceptual'),
            missCount: Number(m.missCount || 1),
          });
        }
      });
    }
    const evidenceSlice = matchedMistakes.slice(0, 6);

    const evidenceBlock =
      evidenceSlice.length > 0
        ? `ACTUAL MISSED QUESTIONS FROM STUDENT'S MISTAKE VAULT (${evidenceSlice.length} items):\n${evidenceSlice
            .map(
              (m, i) =>
                `${i + 1}. Q: "${m.question}" | Student chose: "${m.chosen}" | Correct: "${m.correct}" | Pattern: ${m.errorType} (missed ${m.missCount}x)`
            )
            .join('\n')}`
        : `No raw wrong-answer items logged yet for this exact topic — infer the most likely ${level} exam confusion patterns from score (${scorePercent}%), gap type (${gapType}), and source (${source}).`;

    const styleBlock = buildAdaptiveStyleBlock(learningProfile, gapType);
    const { providerCfg } = await resolveSyllabusLLMConfig();

    const prompt = `You are Akeko+ Diagnostic Learning Specialist for Nigerian & international students (${level} · ${educationLevel}).
A student clicked on a weak topic to understand **exactly what is confusing them, why they missed questions, and a complete step-by-step Mastery Learning Roadmap** they can save as a personal curriculum or launch directly in the AI Tutor.

STUDENT WEAKNESS TELEMETRY:
- Subject: ${subject}
- Weak Topic: ${topic}
- Academic Level: ${level} (${educationLevel})
- Current Accuracy: ${scorePercent}%
- Detected Gap Type: ${gapType}
- Source: ${source}
- Preferred Learning Style: ${learningProfile?.learningStyle || 'balanced'} (${learningProfile?.studyPace || 'balanced'} pace)

${evidenceBlock}
${styleBlock}

BUILD A LASER-FOCUSED DIAGNOSIS + WORKABLE MASTERY ROADMAP:
1. "areaOfConfusion": 2–3 sharp sentences diagnosing the exact conceptual or procedural confusion holding this student back on "${topic}".
2. "whyMissed": 3–4 concrete, specific reasons why the student lost marks (directly citing their missed question patterns or rushing/application errors when available).
3. "misconceptionVsTruth": 2–4 crisp pairs showing what students mistakenly think vs. the exact examiner-accepted rule/formula.
4. "examTrapAlert": 1–2 sentences exposing the #1 WAEC/JAMB/exam distractor trap on "${topic}".
5. "masteryRoadmap": A complete, structured 2-to-3-stage mini-curriculum (2–3 modules, 2–3 atomic topics per module, 5–8 total topics) that rebuilds prerequisites, fixes every misconception, and trains exam mastery — with full "subtopics"[], "objectives"[], 4 progressive "learningSteps"[], and "examFocusNotes" on EVERY topic so it works natively in Akeko+'s Sequential Syllabus Tutor!
6. "tutorHandoffBrief": A clean 4–6 line study brief summarizing the student's confusion and first focus step so the AI Tutor can start teaching immediately on transfer.

Return EXCLUSIVELY a valid JSON object (no markdown fences, no commentary):
{
  "areaOfConfusion": "...",
  "whyMissed": ["Reason 1...", "Reason 2...", "Reason 3..."],
  "misconceptionVsTruth": [
    { "misconception": "...", "truth": "..." }
  ],
  "examTrapAlert": "...",
  "estimatedMasteryHours": 4,
  "tutorHandoffBrief": "...",
  "masteryRoadmap": {
    "subject": "${subject}",
    "overview": "Targeted mastery roadmap to conquer ${topic} and raise accuracy above 80%.",
    "modules": [
      {
        "id": "mod_1",
        "title": "Stage 1: Fix Core Foundations & Misconceptions",
        "order": 1,
        "estimatedHours": 2,
        "topics": [
          {
            "id": "top_1_1",
            "title": "Focused Atomic Topic Title",
            "order": 1,
            "weekNumber": 1,
            "estimatedHours": 1,
            "isHighYield": true,
            "highYieldNote": "Directly resolves primary confusion",
            "subtopics": ["Sub-concept 1", "Sub-concept 2"],
            "objectives": ["Measurable mastery objective 1", "Objective 2"],
            "learningSteps": [
              "Step 1: Intuition & misconception reset",
              "Step 2: Core principle / formula",
              "Step 3: Guided worked exam example",
              "Step 4: Timed trap-spotting drill"
            ],
            "examFocusNotes": "Exact rule or formula distinction"
          }
        ]
      }
    ]
  }
}`;

    const raw = await callLLMGeneric(
      { ...providerCfg, temperature: 0.25, maxTokens: 5500, jsonMode: true },
      [
        {
          role: 'system',
          content:
            'You are a precision diagnostic tutor and curriculum architect. Return strictly valid JSON only.',
        },
        { role: 'user', content: prompt },
      ]
    );

    let parsed;
    try {
      parsed = cleanAndParseJson(raw);
    } catch (err) {
      throw new HttpsError('internal', `Could not parse AI diagnosis: ${err.message}`);
    }

    // Normalize the mastery roadmap through normalizeSyllabusTree for canonical unique IDs & structure
    const normalizedRoadmap = normalizeSyllabusTree(
      {
        subject: parsed.masteryRoadmap?.subject || `${subject}: ${topic} Mastery`,
        overview:
          parsed.masteryRoadmap?.overview ||
          `Targeted remediation roadmap to master ${topic} in ${subject}.`,
        modules: Array.isArray(parsed.masteryRoadmap?.modules)
          ? parsed.masteryRoadmap.modules
          : [],
      },
      {
        subject: `${subject} — ${topic} Mastery`,
        examType: 'Weakness Remediation',
        level,
        term: 'Mastery Plan',
        educationLevel,
        strictSequential: true,
      }
    );

    const diagnosis = {
      subject,
      topic,
      level,
      scorePercent,
      gapType,
      missedQuestionsCount: evidenceSlice.length,
      areaOfConfusion: String(
        parsed.areaOfConfusion || `Core conceptual and application gaps detected in ${topic}.`
      ).trim(),
      whyMissed: Array.isArray(parsed.whyMissed)
        ? parsed.whyMissed.map((w) => String(w).trim()).filter(Boolean)
        : [],
      misconceptionVsTruth: Array.isArray(parsed.misconceptionVsTruth)
        ? parsed.misconceptionVsTruth
            .filter((p) => p && p.misconception && p.truth)
            .map((p) => ({
              misconception: String(p.misconception).trim(),
              truth: String(p.truth).trim(),
            }))
        : [],
      examTrapAlert: String(parsed.examTrapAlert || '').trim(),
      estimatedMasteryHours: Number(parsed.estimatedMasteryHours) || normalizedRoadmap.estimatedTotalHours,
      tutorHandoffBrief: String(parsed.tutorHandoffBrief || '').trim(),
      masteryRoadmap: normalizedRoadmap,
      diagnosedAtIso: new Date().toISOString(),
    };

    // Cache diagnosis on weakness_progress so re-clicking opens instantaneously
    try {
      await wpRef.set(
        {
          subject,
          topic,
          aiDiagnosis: diagnosis,
          aiDiagnosedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    } catch (_) {
      // Non-fatal cache write
    }

    return {
      ok: true,
      cached: false,
      missedQuestionsCount: evidenceSlice.length,
      diagnosis,
    };
  }
);
