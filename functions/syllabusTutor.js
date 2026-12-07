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
const admin = require('firebase-admin');
const {
  loadTutorProviderConfig,
  callLLMGeneric,
} = require('./utils/aiHandler');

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

Return EXCLUSIVELY a valid JSON object matching this exact schema (no markdown fences, no commentary):
{
  "questions": [
    {
      "question": "Clear question text (use LaTeX $...$ for math where needed)",
      "options": ["Option A text", "Option B text", "Option C text", "Option D text"],
      "correctIndex": 0,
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
      const key = general.api_key || data.apiKey || '';
      const prov = general.active_provider || general.provider || '';
      if (prov && key) {
        syllabusConfigProvider = {
          providerId: String(prov).toLowerCase(),
          apiKey: String(key),
          apiBase: general.api_base || general.apiBase || undefined,
          model: general.model || (String(prov).toLowerCase().includes('google') ? 'gemini-2.5-flash' : 'gpt-4o-mini'),
          temperature: general.temperature ?? 0.5,
          maxTokens: general.max_tokens ?? 3500,
        };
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

  const modules = rawModules.map((mod, mIdx) => {
    const modOrder = Number(mod.order) || mIdx + 1;
    const modId = String(mod.id || `mod_${modOrder}`).trim();
    const rawTopics = Array.isArray(mod.topics) ? mod.topics : [];

    const topics = rawTopics.map((top, tIdx) => {
      totalTopics += 1;
      const topOrder = Number(top.order) || tIdx + 1;
      const topId = String(top.id || `top_${modOrder}_${topOrder}`).trim();
      const isFirst = mIdx === 0 && tIdx === 0;
      if (isFirst) {
        firstModuleId = modId;
        firstTopicId = topId;
      }

      const weekNum = Number(top.weekNumber || top.week) || runningWeek;
      runningWeek = Math.max(runningWeek, weekNum) + (tIdx % 2 === 1 ? 1 : 0);
      const isHighYield = Boolean(top.isHighYield);
      const objectives = Array.isArray(top.objectives)
        ? top.objectives.map((o) => String(o).trim()).filter(Boolean)
        : [];
      const learningSteps = Array.isArray(top.learningSteps)
        ? top.learningSteps.map((s) => String(s).trim()).filter(Boolean)
        : [];
      const hours = Math.max(1, Number(top.estimatedHours) || 2);

      return {
        id: topId,
        title: String(top.title || `Topic ${topOrder}`).trim(),
        order: topOrder,
        weekNumber: weekNum,
        isHighYield,
        highYieldNote: isHighYield ? String(top.highYieldNote || 'Frequently tested concept').trim() : null,
        estimatedHours: hours,
        objectives: objectives.length > 0 ? objectives : ['Understand core principles and solve standard questions'],
        learningSteps:
          learningSteps.length > 0
            ? learningSteps
            : [
                `Grasp core definitions and intuition behind ${String(top.title || `Topic ${topOrder}`).trim()}`,
                'Walk through worked step-by-step examples and formulas',
                'Apply the concept to standard exam questions and check mastery',
              ],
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

  return {
    subject: String(raw.subject || meta.subject).trim(),
    examType: String(raw.examType || meta.examType || 'Term Curriculum').trim(),
    level: String(raw.level || meta.level || 'Secondary').trim(),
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

  const modules = (Array.isArray(syllabusData.modules) ? syllabusData.modules : []).map((mod, mIdx) => {
    const modId = String(mod.id || `mod_${mIdx + 1}`);
    const topics = (Array.isArray(mod.topics) ? mod.topics : []).map((top, tIdx) => {
      totalTopics += 1;
      const topId = String(top.id || `top_${mIdx + 1}_${tIdx + 1}`);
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
exports.parseSchemeOfWork = onCall({ timeoutSeconds: 120, memory: '512MiB' }, async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Please sign in to create or scan a syllabus.');
  }
  const uid = request.auth.uid;
  const data = request.data || {};

  const subject = String(data.subject || '').trim();
  if (!subject) {
    throw new HttpsError('invalid-argument', 'Subject or course title is required.');
  }

  const examType = String(data.examType || 'Term Curriculum').trim();
  const level = String(data.level || 'SS2').trim();
  const term = String(data.term || '').trim();
  const educationLevel = String(data.educationLevel || 'Secondary').trim();
  const schemeText = String(data.schemeText || '').trim().slice(0, 12000);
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
    if (!adminUser && !staffUser) {
      throw new HttpsError('permission-denied', 'Only admins or verified school staff can publish curriculum templates.');
    }
  }

  const { providerCfg } = await resolveSyllabusLLMConfig();

  const sourceInstructions = schemeText
    ? `SOURCE SCHEME OF WORK / COURSE OUTLINE PROVIDED BY USER:\n"""\n${schemeText}\n"""\nIMPORTANT EXPANSION INSTRUCTIONS:\n1. Faithfully capture EVERY week, unit, and topic submitted by the student/teacher in order.\n2. Do NOT merely echo bare bullet lines — actively EXPAND each submitted topic into a full, workable learning path tailored to "${level}" (${educationLevel}):\n   - Break each topic down into 3 to 4 gradual, bite-sized "learningSteps" ordered from foundational intuition -> core concept/formula -> guided worked example -> exam-style application.\n   - Infer 2 to 4 clear measurable "objectives".\n   - Flag exam high-yield topics with a concise "highYieldNote".`
    : `No raw scheme text was pasted. Design an authoritative, official Nigerian curriculum (${educationLevel === 'Undergraduate' ? 'NUC University Course Syllabus' : 'NERDC / WAEC / JAMB aligned Scheme of Work'}) for "${subject}" at level "${level}"${term ? ` (${term})` : ''}, organized into 3 to 6 progressive modules with 3 to 5 atomic topics per module. For EVERY topic, break it into 3 to 4 gradual "learningSteps" from foundational intuition to exam mastery.`;

  const prompt = `You are an elite curriculum architect for Nigerian secondary schools (NERDC/WAEC/JAMB/NECO) and universities (NUC).
Build a structured, sequential study syllabus for:
- Subject / Course: ${subject}${courseCode ? ` (${courseCode})` : ''}
- Education Level: ${educationLevel}
- Class / Level: ${level}
- Term / Exam Focus: ${term || examType}
- Weekly Study Availability: ${weeklyHours} hours/week

${sourceInstructions}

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
          "objectives": [
            "Concrete measurable objective 1",
            "Concrete measurable objective 2"
          ],
          "learningSteps": [
            "Step 1: Foundational concept & everyday intuition",
            "Step 2: Core principles, rules, or formulas",
            "Step 3: Guided step-by-step worked example",
            "Step 4: Practice drills & exam application"
          ]
        }
      ]
    }
  ]
}`;

  const rawText = await callLLMGeneric(
    { ...providerCfg, temperature: 0.35, maxTokens: 3800 },
    [
      {
        role: 'system',
        content: 'You are a curriculum structuring engine. Return strictly valid JSON only.',
      },
      { role: 'user', content: prompt },
    ]
  );

  let parsed;
  try {
    parsed = cleanAndParseJson(rawText);
  } catch (err) {
    throw new HttpsError('internal', `Could not parse structured curriculum from AI: ${err.message}`);
  }

  const normalized = normalizeSyllabusTree(parsed, {
    subject,
    examType,
    level,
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
    const scope = institutionId ? 'institution' : adminUser ? 'official' : 'custom';
    const tmplRef = await db.collection('curriculum_templates').add({
      ...normalized,
      scope,
      institutionId: institutionId || null,
      createdByUid: uid,
      createdByName: creatorName,
      createdByRole: adminUser ? 'admin' : 'institution',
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
    syllabus: {
      id: syllabusId || templateId || 'generated',
      ...normalized,
    },
  };
});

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
      const classStudentsSnap = await db
        .collection('institutions')
        .doc(institutionId)
        .collection('students')
        .where('classId', '==', classId)
        .get();
      classStudentsSnap.forEach((docSnap) => {
        const sd = docSnap.data() || {};
        const sid = sd.uid || sd.studentUid || docSnap.id;
        if (sid) uidSet.add(sid);
      });
    }

    if (uidSet.size === 0 && classId !== 'all') {
      const userMatches = await db
        .collection('users')
        .where('institutionId', '==', institutionId)
        .where('institutionClassId', '==', classId)
        .get();
      userMatches.forEach((docSnap) => uidSet.add(docSnap.id));
    }

    targetStudentUids = Array.from(uidSet);
    sourceType = 'school_term';
    assignedByRole = 'institution';
  } else {
    throw new HttpsError('invalid-argument', 'Invalid targetType. Use self, child, student, or class.');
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
  const batch = db.batch();

  for (const studentUid of targetStudentUids) {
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
      const notifRef = db.collection('users').doc(studentUid).collection('notifications').doc();
      batch.set(notifRef, {
        title: `New ${baseClone.subject} Syllabus Assigned`,
        body: `${actorName} assigned "${baseClone.subject}${baseClone.term ? ` · ${baseClone.term}` : ''}" to your AI Tutor Syllabus Study Path.`,
        type: 'syllabus_assigned',
        read: false,
        syllabusId: newRef.id,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    }
  }

  await batch.commit();

  return {
    ok: true,
    assignedCount: targetStudentUids.length,
    syllabusIds,
  };
});

// ---------------------------------------------------------------------------
// 3. syllabusTopicTutor
// ---------------------------------------------------------------------------
exports.syllabusTopicTutor = onCall({ timeoutSeconds: 90, memory: '512MiB' }, async (request) => {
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

  const langCode = String(data.language || 'en').toLowerCase();
  const languageInstruction = LANGUAGE_LABELS[langCode] || LANGUAGE_LABELS.en;
  const action = String(data.action || 'teach').toLowerCase();
  const history = Array.isArray(data.history) ? data.history.slice(-10) : [];
  const userMessage = String(data.userMessage || '').trim();
  const missedConcepts = Array.isArray(data.missedConcepts) ? data.missedConcepts : [];

  const { providerCfg, topicTutorPrompt } = await resolveSyllabusLLMConfig();

  const systemPrompt = String(topicTutorPrompt || DEFAULT_TOPIC_TUTOR_PROMPT)
    .replaceAll('{{subject}}', subject)
    .replaceAll('{{exam_type}}', examType)
    .replaceAll('{{level}}', level)
    .replaceAll('{{module_title}}', moduleTitle)
    .replaceAll('{{topic_title}}', topicTitle)
    .replaceAll('{{objectives}}', objectives)
    .replaceAll('{{language_instruction}}', languageInstruction)
    .replaceAll('{{language}}', languageInstruction);

  const messages = [
    {
      role: 'system',
      content: `${systemPrompt}\n\nImportant: Always respond in ${languageInstruction}. Use KaTeX math ($...$ / $$...$$) where relevant.`,
    },
  ];

  for (const turn of history) {
    if (!turn || !turn.content) continue;
    messages.push({
      role: turn.role === 'assistant' || turn.sender === 'assistant' ? 'assistant' : 'user',
      content: String(turn.content).slice(0, 3000),
    });
  }

  if (action === 'teach') {
    messages.push({
      role: 'user',
      content: `Please teach me the topic "${topicTitle}" under "${moduleTitle}" (${subject} - ${level}).
Structure the lesson clearly into:
1. **Intuitive Overview** (why it matters & real-world Nigerian example)
2. **Core Concepts & Formulas** (aligned with the learning objectives)
3. **Worked Step-by-Step Example**
4. **Quick Check-In Question** for me to try right now.`,
    });
  } else if (action === 'remediate') {
    const gapSummary = missedConcepts.length > 0
      ? missedConcepts.map((c) => `- ${String(c)}`).join('\n')
      : `- General misconceptions on ${topicTitle}`;
    messages.push({
      role: 'user',
      content: `I just attempted the Mastery Quiz for "${topicTitle}" and missed these specific areas:\n${gapSummary}\n\nPlease give me a focused, encouraging **Remedial Micro-Lesson** targeting ONLY those weak points using a simpler analogy, a worked fix-it example, and 1 quick confidence-builder question before I retake the checkpoint.`,
    });
  } else if (action === 'prerequisite_rescue') {
    messages.push({
      role: 'user',
      content: `I'm feeling lost on "${topicTitle}" (${subject} - ${level}). Please run a **Prerequisite Rescue** bridge lesson!
Structure it clearly into:
1. **The 2 Foundation Concepts Needed First** (from earlier classes/topics that unlock "${topicTitle}")
2. **2-Minute Crash Refresher** (explained with a super simple everyday Nigerian analogy & clear worked mini-example)
3. **How It Connects Back to "${topicTitle}"** (1 clear bridging step so the current topic clicks!)
4. **1 Warm-Up Check Question** so I know I'm ready to jump back in.`,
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

  const reply = await callLLMGeneric(
    { ...providerCfg, temperature: 0.55, maxTokens: 2200 },
    messages
  );

  return {
    ok: true,
    reply: String(reply || '').trim(),
    provider: providerCfg.providerId,
    model: providerCfg.model,
  };
});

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
  if (typeof docData.correctIndex === 'number' && docData.correctIndex >= 0 && docData.correctIndex <= 3) {
    return docData.correctIndex;
  }
  const ans = String(docData.correct_answer || docData.correctAnswer || docData.answer || '').trim();
  const upper = ans.toUpperCase();
  if (upper === 'A' || upper === 'OPTION A') return 0;
  if (upper === 'B' || upper === 'OPTION B') return 1;
  if (upper === 'C' || upper === 'OPTION C') return 2;
  if (upper === 'D' || upper === 'OPTION D') return 3;
  const exactIdx = options.findIndex((o) => o.toLowerCase() === ans.toLowerCase());
  return exactIdx >= 0 ? exactIdx : 0;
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
            candidates.push({
              score,
              id: `pq_${docSnap.id}`,
              question: qText,
              options,
              correctIndex: resolveCorrectIndex(d, options),
              explanation: String(d.explanation || 'Verified Akeko past examination question.').trim(),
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

exports.generateTopicMasteryQuiz = onCall({ timeoutSeconds: 90, memory: '512MiB' }, async (request) => {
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
  const count = Math.min(8, Math.max(3, Number(data.count) || 5));

  const { providerCfg, passMarkPercentage, generateQuizPrompt } = await resolveSyllabusLLMConfig();

  // Step 1: Pull up to 2-3 verified past questions matching the topic keywords
  const maxPast = Math.min(3, Math.floor(count * 0.6));
  const realPastQuestions = await fetchMatchingPastQuestions(examType, subject, topicTitle, objectives, maxPast);
  const remaining = Math.max(0, count - realPastQuestions.length);

  let aiQuestions = [];
  if (remaining > 0) {
    const objText = objectives.length > 0 ? objectives.map((o) => `- ${o}`).join('\n') : `- Core concepts of ${topicTitle}`;
    const prompt = String(generateQuizPrompt || DEFAULT_QUIZ_PROMPT)
      .replaceAll('{{exam_type}}', examType)
      .replaceAll('{{level}}', level)
      .replaceAll('{{subject}}', subject)
      .replaceAll('{{module_title}}', moduleTitle)
      .replaceAll('{{topic_title}}', topicTitle)
      .replaceAll('{{objectives}}', objText)
      .replaceAll('{{count}}', String(remaining));

    const raw = await callLLMGeneric(
      { ...providerCfg, temperature: 0.4, maxTokens: 2500 },
      [
        {
          role: 'system',
          content: 'You are an exam assessment generator. Output strictly valid JSON with a "questions" array.',
        },
        { role: 'user', content: prompt },
      ]
    );

    const parsed = cleanAndParseJson(raw);
    const list = Array.isArray(parsed.questions) ? parsed.questions : Array.isArray(parsed) ? parsed : [];
    aiQuestions = list
      .filter((q) => q && q.question && Array.isArray(q.options) && q.options.length >= 4)
      .slice(0, remaining)
      .map((q, idx) => ({
        id: `ai_q_${Date.now()}_${idx}`,
        question: String(q.question).trim(),
        options: q.options.slice(0, 4).map((o) => String(o).trim()),
        correctIndex:
          typeof q.correctIndex === 'number' && q.correctIndex >= 0 && q.correctIndex <= 3
            ? q.correctIndex
            : 0,
        explanation: String(q.explanation || 'Review the topic formula and learning objectives.').trim(),
        conceptTag: String(q.conceptTag || topicTitle).trim(),
        source: 'ai',
        examBadge: `${examType} Practice`,
      }));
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
