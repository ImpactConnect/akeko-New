/**
 * Akeko+ Guided Tutor Session, Chain-of-Conversation & AI Progress Coach Engine
 *
 * Node.js 22 (2nd Gen) Cloud Functions:
 *  1. generateTutorProgressCoach – Daily-cached AI progress report & motivational coaching based on
 *                                  live streak, study goals, syllabus mastery, and tutor sessions.
 *  2. startGuidedTutorSession    – Outline-first session starter for Open Tutor (level-adapted outline)
 *                                  and Upload Note (note summary + grounded study outline).
 *  3. runTutorSessionTurn        – Full chain-of-conversation tutor engine with rolling memory summary,
 *                                  clickable outline section jumps, Tier 2 visual suggestions, and Wrap-Up Exit Ticket.
 *  4. generateTutorVisualIllustration – Tier 2 On-Demand HD Educational Illustration with shared
 *                                  `visual_library` cache (Free on cache hit), transparent credit deduction,
 *                                  and Pro daily fair-use quota.
 *  5. generateResponseExamQuestions – Contextual Direct & Applied Exam Practice + Theory Marking Scheme.
 *  6. extractStudyDocumentText   – Direct callable document/photo text extractor (PDF, DOCX, TXT, MD, Images)
 *                                  enforcing a strict 5 MB max size limit.
 */

const { onCall, HttpsError } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');
const fetch = require('node-fetch');
const pdfParse = require('pdf-parse');
const mammoth = require('mammoth');
const {
  loadTutorProviderConfig,
  callLLMGeneric,
} = require('./utils/aiHandler');
const { sendLowCreditWarning, LOW_CREDIT_WARNING } = require('./utils/creditNotifications');

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();

const LANGUAGE_LABELS = {
  en: 'English (clear, encouraging Nigerian academic style)',
  yo: 'Yoruba (natural Yoruba with standard English technical/exam terms in parentheses)',
  ig: 'Igbo (natural Igbo with standard English technical/exam terms in parentheses)',
  ha: 'Hausa (natural Hausa with standard English technical/exam terms in parentheses)',
  pidgin: 'Nigerian Pidgin (engaging, clear Nigerian Pidgin with English exam terms in parentheses)',
};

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

async function resolveProvider() {
  const tutorCfg = await loadTutorProviderConfig();
  return {
    providerId: (tutorCfg.providerId || tutorCfg.provider || 'openai').toLowerCase(),
    apiKey: tutorCfg.apiKey,
    apiBase: tutorCfg.apiBase,
    model: tutorCfg.model || 'gpt-4o-mini',
    temperature: 0.5,
    maxTokens: 2800,
    extraHeaders: tutorCfg.extraHeaders,
  };
}

function toDayKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function computeStreakDays(dayKeySet) {
  if (dayKeySet.size === 0) return 0;
  let streak = 0;
  const cursor = new Date();
  cursor.setHours(0, 0, 0, 0);

  // If no activity today yet, still count consecutive days ending yesterday
  if (!dayKeySet.has(toDayKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }

  while (dayKeySet.has(toDayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function resolveFriendlyFirstName(userData) {
  const blocked = new Set(['update', 'user', 'student', 'scholar', 'null', 'undefined', 'none']);
  const candidates = [
    userData.studentName,
    userData.displayName,
    userData.fullName,
    userData.full_name,
    userData.name,
    userData.firstName,
  ];
  for (const c of candidates) {
    const val = String(c || '').trim();
    if (!val) continue;
    const first = val.split(/\s+/)[0];
    if (first && !blocked.has(first.toLowerCase())) {
      return first;
    }
  }
  return 'Scholar';
}

function normalizeOutlineList(rawOutline) {
  if (!Array.isArray(rawOutline)) return [];
  return rawOutline.map((s, idx) => {
    const secId = String(s?.id || `sec_${idx + 1}`);
    const rawSubs = Array.isArray(s?.subTopics) ? s.subTopics : [];
    const subTopics = rawSubs
      .filter((st) => st && String(st.title || '').trim())
      .map((st, sIdx) => ({
        id: String(st.id || `${secId}_${String.fromCharCode(97 + sIdx)}`),
        title: String(st.title).trim(),
        summary: String(st.summary || '').trim(),
        completed: Boolean(st.completed),
      }));
    return {
      id: secId,
      title: String(s?.title || `Section ${idx + 1}`).trim(),
      summary: String(s?.summary || '').trim(),
      completed: Boolean(s?.completed),
      ...(subTopics.length > 0 ? { subTopics } : {}),
    };
  });
}

function extractSubTopicsMarker(rawReply) {
  if (!rawReply) return { cleanText: '', subTopics: [] };
  const markerRegex = /<!--\s*AKEKO_SUBTOPICS\s*:\s*(\[[\s\S]*?\])\s*-->/i;
  const match = rawReply.match(markerRegex);
  if (!match) {
    return { cleanText: rawReply, subTopics: [] };
  }
  const cleanText = rawReply.replace(markerRegex, '').trim();
  try {
    const arr = JSON.parse(match[1]);
    if (!Array.isArray(arr)) return { cleanText, subTopics: [] };
    const subTopics = arr
      .filter((item) => item && String(item.title || '').trim().length > 0)
      .slice(0, 6)
      .map((item) => ({
        title: String(item.title).trim().slice(0, 75),
        summary: String(item.summary || '').trim().slice(0, 140),
      }));
    return { cleanText, subTopics };
  } catch (_) {
    return { cleanText, subTopics: [] };
  }
}

function mergeSubTopicsIntoSection(section, extracted) {
  if (!Array.isArray(extracted) || extracted.length === 0) {
    return section;
  }
  const existing = Array.isArray(section.subTopics) ? section.subTopics : [];
  const merged = [...existing];
  const existingTitles = new Set(existing.map((st) => st.title.toLowerCase()));

  for (const item of extracted) {
    if (existingTitles.has(item.title.toLowerCase())) continue;
    const nextIdx = merged.length;
    const letter = String.fromCharCode(97 + (nextIdx % 26));
    merged.push({
      id: `${section.id}_${letter}${nextIdx >= 26 ? nextIdx : ''}`,
      title: item.title,
      summary: item.summary || '',
      completed: false,
    });
    existingTitles.add(item.title.toLowerCase());
  }

  return {
    ...section,
    subTopics: merged,
  };
}

// ---------------------------------------------------------------------------
// 1. generateTutorProgressCoach
// ---------------------------------------------------------------------------
exports.generateTutorProgressCoach = onCall({ timeoutSeconds: 60, memory: '256MiB' }, async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Please sign in to view your AI Progress Coach.');
  }
  const uid = request.auth.uid;
  const forceRefresh = Boolean(request.data?.forceRefresh);

  const [userSnap, sylSnap, sessSnap, goalsSnap, tasksSnap, examsSnap, cachedSnap] =
    await Promise.all([
      db.collection('users').doc(uid).get(),
      db.collection('users').doc(uid).collection('syllabuses').limit(25).get(),
      db.collection('users').doc(uid).collection('tutor_sessions').limit(40).get(),
      db.collection('studyGoals').where('userId', '==', uid).limit(20).get(),
      db.collection('users').doc(uid).collection('study_tasks').limit(120).get(),
      db.collection('exam_prep').doc('sessions').collection('items').where('user_id', '==', uid).limit(30).get(),
      db.collection('users').doc(uid).collection('tutor_coach').doc('latest').get(),
    ]);

  const userData = userSnap.data() || {};
  const firstName = resolveFriendlyFirstName(userData);
  const educationLevel = String(userData.educationLevel || 'Secondary');
  const levelDetail =
    educationLevel === 'Secondary'
      ? `${userData.currentClass || 'Secondary'}${userData.academicStream ? ` (${userData.academicStream})` : ''}`
      : educationLevel === 'Undergraduate'
        ? `${userData.currentLevel || 'Undergraduate'} · ${userData.discipline || 'University'}`
        : `Graduate · ${userData.discipline || 'Career'}`;

  // Collect activity days for real streak calculation
  const activityDays = new Set();
  const touchDate = (ts) => {
    if (!ts) return;
    const d = typeof ts.toDate === 'function' ? ts.toDate() : new Date(ts);
    if (!Number.isNaN(d.getTime())) activityDays.add(toDayKey(d));
  };

  let masteredTopics = 0;
  let totalTopics = 0;
  const activeSyllabusSummaries = [];
  sylSnap.forEach((docSnap) => {
    const s = docSnap.data() || {};
    if (s.status === 'archived') return;
    const m = Number(s.masteredTopics || 0);
    const t = Number(s.totalTopics || 0);
    masteredTopics += m;
    totalTopics += t;
    touchDate(s.updatedAt);
    activeSyllabusSummaries.push(`${s.subject || 'Subject'}: ${m}/${t} topics`);
  });

  let totalSessions = 0;
  const recentTopics = [];
  sessSnap.forEach((docSnap) => {
    totalSessions += 1;
    const s = docSnap.data() || {};
    touchDate(s.last_updated || s.last_accessed || s.created_at);
    if (recentTopics.length < 5 && (s.topic || s.subject)) {
      recentTopics.push(`${s.subject || 'Study'}${s.topic ? ` (${s.topic})` : ''}`);
    }
  });

  let activeGoalsCount = 0;
  let goalProgressSum = 0;
  goalsSnap.forEach((docSnap) => {
    const g = docSnap.data() || {};
    activeGoalsCount += 1;
    goalProgressSum += Number(g.progress || 0);
  });
  const avgGoalProgress = activeGoalsCount > 0 ? Math.round(goalProgressSum / activeGoalsCount) : 0;

  let completedTasks = 0;
  tasksSnap.forEach((docSnap) => {
    const tk = docSnap.data() || {};
    if (tk.completed === true || tk.status === 'completed') {
      completedTasks += 1;
      touchDate(tk.completedAt || tk.createdAt);
    }
  });

  let examPercentSum = 0;
  let examCount = 0;
  examsSnap.forEach((docSnap) => {
    const ex = docSnap.data() || {};
    if (ex.status === 'completed') {
      touchDate(ex.last_updated || ex.created_at);
      if (typeof ex.score === 'number' && typeof ex.total === 'number' && ex.total > 0) {
        examPercentSum += Math.round((ex.score / ex.total) * 100);
        examCount += 1;
      }
    }
  });
  const avgExamPercent = examCount > 0 ? Math.round(examPercentSum / examCount) : null;
  const streakDays = computeStreakDays(activityDays);

  const stats = {
    streakDays,
    totalSessions,
    masteredTopics,
    totalTopics,
    syllabusesCount: activeSyllabusSummaries.length,
    activeGoalsCount,
    avgGoalProgress,
    completedTasks,
    avgExamPercent,
  };

  const fingerprint = `${streakDays}_${totalSessions}_${masteredTopics}_${totalTopics}_${activeGoalsCount}_${avgGoalProgress}_${completedTasks}_${avgExamPercent ?? 'none'}`;

  // Return cached report if <12h old and fingerprint unchanged
  if (!forceRefresh && cachedSnap.exists) {
    const cached = cachedSnap.data() || {};
    const genAtMs = cached.generatedAtMs || 0;
    const ageMs = Date.now() - genAtMs;
    if (cached.fingerprint === fingerprint && ageMs < 12 * 60 * 60 * 1000 && cached.headline) {
      return {
        ok: true,
        cached: true,
        coach: {
          headline: cached.headline,
          report: cached.report,
          motivation: cached.motivation,
          nextStepLabel: cached.nextStepLabel || 'Start a 15-minute session',
          nextStepMode: cached.nextStepMode || 'syllabus',
        },
        stats,
      };
    }
  }

  let coach = {
    headline:
      streakDays > 0
        ? `Keep that ${streakDays}-day streak alive, ${firstName}!`
        : `Great time to build momentum, ${firstName}!`,
    report:
      totalSessions > 0 || masteredTopics > 0
        ? `You've completed ${totalSessions} tutor session${totalSessions === 1 ? '' : 's'} and mastered ${masteredTopics} of ${totalTopics} syllabus topics so far.`
        : `You're set up at ${levelDetail}. Starting your first structured syllabus or guided topic session today will unlock your learning streak!`,
    motivation: 'Consistency beats cramming every time — even 15 focused minutes today puts you ahead.',
    nextStepLabel: activeSyllabusSummaries.length > 0 ? 'Continue Syllabus Study' : 'Start a Guided Session',
    nextStepMode: activeSyllabusSummaries.length > 0 ? 'syllabus' : 'free_topic',
  };

  try {
    const providerCfg = await resolveProvider();
    const prompt = `You are Akeko+ AI Study Coach giving a warm, specific, motivating progress report to a student.
Student First Name: ${firstName}
Academic Level: ${levelDetail}
Current Streak: ${streakDays} day(s)
Tutor Sessions Completed: ${totalSessions}
Recent Topics Studied: ${recentTopics.length > 0 ? recentTopics.join(', ') : 'None yet'}
Syllabus Progress: ${activeSyllabusSummaries.length > 0 ? activeSyllabusSummaries.join('; ') : 'No syllabus started yet'} (${masteredTopics}/${totalTopics} topics mastered)
Study Goals: ${activeGoalsCount} active goal(s), average ${avgGoalProgress}% achieved
CBT Exam Average: ${avgExamPercent !== null ? `${avgExamPercent}% across ${examCount} exams` : 'No CBT mocks yet'}

Return EXCLUSIVELY valid JSON (no markdown fences):
{
  "headline": "Short 5-8 word punchy encouraging headline addressing ${firstName}",
  "report": "2 concise sentences analyzing their real progress so far (reference real numbers above honestly — never invent achievements they haven't done).",
  "motivation": "1 warm, energising motivational sentence tailored to Nigerian ${levelDetail} students.",
  "nextStepLabel": "Short 3-5 word action label (e.g. 'Continue Physics Week 2' or 'Start First Topic Outline')",
  "nextStepMode": "syllabus" | "free_topic" | "upload_note" | "voice"
}`;

    const raw = await callLLMGeneric(
      { ...providerCfg, temperature: 0.6, maxTokens: 450 },
      [
        { role: 'system', content: 'Return strictly valid JSON only.' },
        { role: 'user', content: prompt },
      ]
    );
    const parsed = cleanAndParseJson(raw);
    if (parsed.headline && parsed.report) {
      coach = {
        headline: String(parsed.headline).trim(),
        report: String(parsed.report).trim(),
        motivation: String(parsed.motivation || coach.motivation).trim(),
        nextStepLabel: String(parsed.nextStepLabel || coach.nextStepLabel).trim(),
        nextStepMode: ['syllabus', 'free_topic', 'upload_note', 'voice'].includes(parsed.nextStepMode)
          ? parsed.nextStepMode
          : coach.nextStepMode,
      };
    }
  } catch (err) {
    console.warn('[TutorCoach] LLM generation fallback used:', err.message);
  }

  await db
    .collection('users')
    .doc(uid)
    .collection('tutor_coach')
    .doc('latest')
    .set({
      ...coach,
      fingerprint,
      stats,
      generatedAtMs: Date.now(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

  return {
    ok: true,
    cached: false,
    coach,
    stats,
  };
});

// ---------------------------------------------------------------------------
// 2. startGuidedTutorSession (Open Tutor Outline-First & Upload Note Summary+Outline)
// ---------------------------------------------------------------------------
exports.startGuidedTutorSession = onCall({ timeoutSeconds: 120, memory: '512MiB' }, async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Please sign in to start a tutor session.');
  }
  const uid = request.auth.uid;
  const data = request.data || {};
  const mode = data.mode === 'upload_note' ? 'upload_note' : 'free_topic';
  const subject = String(data.subject || 'General Study').trim();
  const topic = String(data.topic || (mode === 'upload_note' ? data.fileName || 'Uploaded Note' : subject)).trim();
  const langCode = String(data.language || 'en').toLowerCase();
  const languageInstruction = LANGUAGE_LABELS[langCode] || LANGUAGE_LABELS.en;
  const noteText = String(data.noteText || '').trim().slice(0, 12000);
  const fileName = data.fileName ? String(data.fileName).trim() : null;
  const fileUrl = data.fileUrl ? String(data.fileUrl).trim() : null;

  if (mode === 'upload_note' && !noteText) {
    throw new HttpsError('invalid-argument', 'Please upload or paste note content first.');
  }
  if (mode === 'free_topic' && !subject) {
    throw new HttpsError('invalid-argument', 'Please enter a subject or course to study.');
  }

  // Pull accurate user academic level, name, target exams & active study goals
  const [userSnap, goalsSnap] = await Promise.all([
    db.collection('users').doc(uid).get(),
    db.collection('studyGoals').where('userId', '==', uid).limit(3).get().catch(() => ({ docs: [] })),
  ]);
  const u = userSnap.data() || {};
  const firstName = resolveFriendlyFirstName({
    studentName: data.studentName || request.auth.token?.name,
    displayName: u.displayName,
    fullName: u.fullName,
    full_name: u.full_name,
    name: u.name,
    firstName: u.firstName,
  });

  const educationLevel = String(data.educationLevel || u.educationLevel || 'Secondary');
  const computedLevel =
    String(data.level || '').trim() ||
    (educationLevel === 'Secondary'
      ? `${u.currentClass || 'SS2'}${u.academicStream ? ` (${u.academicStream})` : ''}`
      : educationLevel === 'Undergraduate'
        ? `${u.currentLevel || '100 Level'} · ${u.discipline || 'University'}`
        : `Graduate · ${u.discipline || 'Professional'}`);

  const activeGoalTitles = (goalsSnap.docs || [])
    .map((d) => String((d.data() || {}).title || (d.data() || {}).subject || '').trim())
    .filter(Boolean);
  const targetExamsList = Array.isArray(u.targetExams)
    ? u.targetExams.map((e) => String(e).trim()).filter(Boolean)
    : typeof u.targetExams === 'string' && u.targetExams.trim()
      ? [u.targetExams.trim()]
      : [];
  const defaultExamForLevel =
    educationLevel === 'Secondary'
      ? /^JSS/i.test(computedLevel)
        ? 'BECE & Junior Secondary assessments'
        : 'WAEC, NECO & JAMB UTME exams'
      : educationLevel === 'Undergraduate'
        ? 'university semester exams & GPA excellence'
        : 'professional exams & career mastery';

  const goalParts = [];
  if (activeGoalTitles.length > 0) goalParts.push(`Active Study Goals: ${activeGoalTitles.join(', ')}`);
  if (u.primaryGoal) goalParts.push(`Primary Academic Goal: ${String(u.primaryGoal).trim()}`);
  if (u.careerPathChoice) goalParts.push(`Target Career Path: ${String(u.careerPathChoice).trim()}`);
  goalParts.push(
    `Target Exams: ${targetExamsList.length > 0 ? targetExamsList.join(', ') : defaultExamForLevel}`
  );
  const studentGoalContext = goalParts.join(' | ');

  const providerCfg = await resolveProvider();

  const prompt =
    mode === 'upload_note'
      ? `You are Akeko AI, a warm, encouraging personal study tutor preparing a structured study session strictly grounded in a student's uploaded note.
Student First Name: ${firstName}
Student Level: ${computedLevel} (${educationLevel})
Student Goals & Exam Context: ${studentGoalContext}
Subject / Course: ${subject}
Document / Note Title: ${fileName || topic}
Preferred Language: ${languageInstruction}

UPLOADED STUDENT NOTE:
"""
${noteText}
"""

TASKS:
1. Write a clear, exam-focused **Note Summary** (3–5 crisp bullet points capturing the core concepts & definitions from the note).
2. Create a progressive 4 to 6 section **Study Outline** strictly derived from the note so the student can master it step-by-step.
3. Write a well-structured, easy-to-scan **Opening Welcome Message** in ${languageInstruction} using clean Markdown headings/bullets (NO dense single wall-of-text paragraph, and DO NOT start teaching Section 1 yet!):
   - Line 1 (Warm Greeting): "Hello ${firstName}! I am **Akeko AI**, your personal study tutor."
   - Section **"Why This Note Matters"**: 1–2 concise sentences connecting "${fileName || topic}" to ${firstName}'s ${computedLevel} studies, goals, and upcoming exams (${studentGoalContext}).
   - Section **"How to Start Studying"**: 3 short bullet points:
     * **Pick a Section:** Click any topic in the **Study Outline** on the left to start your first lesson.
     * **Customize Your Plan:** Click **+ Add to Outline** if you want extra sub-topics included.
     * **Ask Anything:** Type any specific area from your note in the message box below!

Return EXCLUSIVELY valid JSON (no markdown fences):
{
  "topicTitle": "Clean concise study title derived from the note",
  "noteSummary": "Markdown bulleted summary of the uploaded note",
  "outline": [
    { "id": "sec_1", "title": "Section 1 Title", "summary": "1-sentence goal of this section", "completed": false }
  ],
  "openingMessage": "Well-structured Markdown greeting with Why It Matters + 3-bullet How to Start guide (NO Section 1 lecture yet)"
}`
      : `You are Akeko AI, a warm, encouraging personal study tutor launching an Open Tutor session adapted precisely to the student's academic level and goals.
Student First Name: ${firstName}
Student Level: ${computedLevel} (${educationLevel})
Student Goals & Exam Context: ${studentGoalContext}
Subject / Course: ${subject}
Topic to Study: ${topic}
Preferred Language: ${languageInstruction}

LEVEL ADAPTATION RULES:
- If JSS1–JSS3: Use foundational, friendly language, everyday Nigerian examples, and step-by-step arithmetic/definitions.
- If SS1–SS3: Align with NERDC, WAEC, and JAMB exam standards, include key formulas and common exam traps.
- If Undergraduate / Higher Education: Use rigorous university-level derivations, formal definitions, proofs/case studies, and exam-grade problem solving.
- If Graduate / Professional: Use applied, practical, industry-level synthesis and frameworks.

TASKS:
1. Build a progressive 4 to 6 section **Study Outline** for "${topic}" (${subject}) specifically tailored to ${computedLevel}.
2. Write a well-structured, easy-to-scan **Opening Welcome Message** in ${languageInstruction} using clean Markdown headings/bullets (NO dense single wall-of-text paragraph, and DO NOT start teaching Section 1 yet!):
   - Line 1 (Warm Greeting): "Hello ${firstName}! I am **Akeko AI**, your personal study tutor."
   - Section **"Why ${topic} Matters for You"**: 1–2 concise sentences explaining why mastering **${topic}** (${subject}) boosts ${firstName}'s **${computedLevel}** studies, career/academic goals, and exam readiness (${studentGoalContext}).
   - Section **"How to Get Started"**: 3 crisp bullet points:
     * **Select a Section:** Click any section in the **Study Outline** on the left to dive in step-by-step.
     * **Add Missing Sub-Topics:** Use **+ Add to Outline** if there are extra areas under **${topic}** you want to cover.
     * **Ask Directly:** Type anything specific you want to learn about **${topic}** in the message box below!

Return EXCLUSIVELY valid JSON (no markdown fences):
{
  "topicTitle": "${topic}",
  "outline": [
    { "id": "sec_1", "title": "Section 1 Title", "summary": "1-sentence goal of this section", "completed": false }
  ],
  "openingMessage": "Well-structured Markdown greeting with Why It Matters + 3-bullet How to Start guide (NO Section 1 lecture yet)"
}`;

  const raw = await callLLMGeneric(
    { ...providerCfg, temperature: 0.45, maxTokens: 3200 },
    [
      {
        role: 'system',
        content: 'You are an expert curriculum-aware AI Tutor. Output strictly valid JSON only.',
      },
      { role: 'user', content: prompt },
    ]
  );

  let parsed;
  try {
    parsed = cleanAndParseJson(raw);
  } catch (err) {
    throw new HttpsError('internal', `Could not structure study outline: ${err.message}`);
  }

  const rawOutline = Array.isArray(parsed.outline) ? parsed.outline : [];
  const outline = rawOutline.map((s, idx) => ({
    id: String(s.id || `sec_${idx + 1}`),
    title: String(s.title || `Section ${idx + 1}`).trim(),
    summary: String(s.summary || '').trim(),
    completed: false,
  }));

  const resolvedTopic = String(parsed.topicTitle || topic).trim();
  const noteSummary = mode === 'upload_note' ? String(parsed.noteSummary || '').trim() : null;
  const openingMessage = String(
    parsed.openingMessage ||
      `Hello **${firstName}**! I am **Akeko AI**, your personal study tutor.\n\n**Why ${resolvedTopic} Matters:**\nMastering **${resolvedTopic}** in **${subject}** builds a strong foundation for your **${computedLevel}** studies and upcoming exams.\n\n**How to Get Started:**\n- **Select a Section:** Click any item in the **Study Outline** on the left to start step-by-step.\n- **Add Sub-Topics:** Click **+ Add to Outline** if there is any extra area you want covered.\n- **Ask Directly:** Type anything specific you want to explore in the message box below!`
  ).trim();

  const sessionRef = db.collection('users').doc(uid).collection('tutor_sessions').doc();
  const sessionPayload = {
    sessionId: sessionRef.id,
    mode,
    subject,
    topic: resolvedTopic,
    level: computedLevel,
    educationLevel,
    studentFirstName: firstName,
    language: langCode,
    outline,
    activeSectionId: null,
    ...(noteSummary ? { noteSummary } : {}),
    ...(noteText ? { noteText } : {}),
    ...(fileName ? { fileName } : {}),
    ...(fileUrl ? { fileUrl } : {}),
    rollingSummary: '',
    turnCount: 1,
    wrappedUp: false,
    lastMessagePreview: openingMessage.replace(/[#*`$]/g, '').slice(0, 120),
    created_at: admin.firestore.FieldValue.serverTimestamp(),
    last_accessed: admin.firestore.FieldValue.serverTimestamp(),
    last_updated: admin.firestore.FieldValue.serverTimestamp(),
  };

  await sessionRef.set(sessionPayload);
  await sessionRef.collection('messages').add({
    sender: 'assistant',
    role: 'assistant',
    content: openingMessage,
    text: openingMessage,
    isGreeting: true,
    timestamp: admin.firestore.FieldValue.serverTimestamp(),
  });

  return {
    ok: true,
    sessionId: sessionRef.id,
    session: {
      id: sessionRef.id,
      mode,
      subject,
      topic: resolvedTopic,
      level: computedLevel,
      language: langCode,
      outline,
      activeSectionId: null,
      noteSummary,
      fileName,
      fileUrl,
      wrappedUp: false,
    },
    openingMessage,
  };
});

// ---------------------------------------------------------------------------
// 3. runTutorSessionTurn (Chain of Conversation + Section Jump + Wrap-Up Exit Ticket)
// ---------------------------------------------------------------------------
exports.runTutorSessionTurn = onCall({ timeoutSeconds: 90, memory: '512MiB' }, async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Please sign in to continue your study session.');
  }
  const uid = request.auth.uid;
  const data = request.data || {};
  const sessionId = String(data.sessionId || '').trim();
  const action = String(data.action || 'chat').toLowerCase(); // 'chat' | 'jump_section' | 'wrap_up'
  const userMessage = String(data.userMessage || '').trim();
  const sectionId = data.sectionId ? String(data.sectionId).trim() : null;

  if (!sessionId) {
    throw new HttpsError('invalid-argument', 'sessionId is required.');
  }

  const sessionRef = db.collection('users').doc(uid).collection('tutor_sessions').doc(sessionId);
  const sessionSnap = await sessionRef.get();
  if (!sessionSnap.exists) {
    throw new HttpsError('not-found', 'Study session not found.');
  }

  const sess = sessionSnap.data() || {};
  const subject = String(sess.subject || 'General Study');
  const topic = String(sess.topic || subject);
  const level = String(sess.level || 'Secondary');
  const mode = String(sess.mode || 'free_topic');
  const langCode = String(data.language || sess.language || 'en').toLowerCase();
  const languageInstruction = LANGUAGE_LABELS[langCode] || LANGUAGE_LABELS.en;
  let outline = normalizeOutlineList(sess.outline);
  const noteSummary = String(sess.noteSummary || '');
  const noteText = String(sess.noteText || '');
  const rollingSummary = String(sess.rollingSummary || '');
  const turnCount = Number(sess.turnCount || 0);

  // Persistent First-Name Resolution: never fall back to "Scholar" if user has a real name
  let studentFirstName = resolveFriendlyFirstName({
    studentName: data.studentName || sess.studentFirstName || request.auth.token?.name,
  });
  if (studentFirstName === 'Scholar') {
    try {
      const userSnap = await db.collection('users').doc(uid).get();
      if (userSnap.exists) {
        const u = userSnap.data() || {};
        studentFirstName = resolveFriendlyFirstName({
          studentName: data.studentName || request.auth.token?.name,
          displayName: u.displayName,
          fullName: u.fullName,
          full_name: u.full_name,
          name: u.name,
          firstName: u.firstName,
        });
      }
    } catch (_) {}
  }

  // Fetch latest 12 exact turns from Firestore for rock-solid chain of conversation
  const msgSnap = await sessionRef
    .collection('messages')
    .orderBy('timestamp', 'desc')
    .limit(12)
    .get();

  const recentTurns = msgSnap.docs
    .reverse()
    .map((d) => {
      const m = d.data() || {};
      const sender = String(m.sender || m.role || 'assistant').toLowerCase();
      return {
        role: sender === 'user' ? 'user' : 'assistant',
        content: String(m.content || m.text || '').trim().slice(0, 2600),
      };
    })
    .filter((m) => m.content.length > 0);

  const outlineBlock =
    outline.length > 0
      ? outline
          .map((s, i) => {
            const subs = Array.isArray(s.subTopics) && s.subTopics.length > 0
              ? `\n${s.subTopics
                  .map(
                    (st, sIdx) =>
                      `   ${i + 1}${String.fromCharCode(97 + sIdx)}. [${st.completed ? 'x' : ' '}] ${st.title}${st.summary ? ` — ${st.summary}` : ''}`
                  )
                  .join('\n')}`
              : '';
            return `${i + 1}. [${s.completed ? 'x' : ' '}] ${s.title}${s.summary ? ` — ${s.summary}` : ''}${subs}`;
          })
          .join('\n')
      : 'No fixed outline.';

  const systemPrompt = `You are Akeko AI, a warm, expert tutor continuing an ongoing, stateful study session with ${studentFirstName}.
Student First Name: ${studentFirstName} (Address them warmly as "${studentFirstName}" — NEVER call them "Scholar" when their real name is known.)
Subject / Course: ${subject}
Topic: ${topic}
Student Academic Level: ${level}
Session Mode: ${mode === 'free_topic' ? 'Open Tutor' : mode}
Preferred Language: ${languageInstruction}

STUDY OUTLINE (WITH TRACKED SUB-TOPICS):
${outlineBlock}

${noteSummary ? `UPLOADED NOTE SUMMARY:\n${noteSummary}\n` : ''}
${noteText ? `UPLOADED NOTE REFERENCE EXCERPT:\n${noteText.slice(0, 5000)}\n` : ''}
${rollingSummary ? `EARLIER CONVERSATION MEMORY:\n${rollingSummary}\n` : ''}

CHAIN-OF-CONVERSATION & TEACHING RULES:
1. Always remember, reference, and build upon what ${studentFirstName} said in previous turns. Never restart from scratch or ignore prior context.
2. Match explanations strictly to ${level}.
3. Use clean Markdown and KaTeX LaTeX ($...$ / $$...$$) for formulas and calculations.
4. VISUAL DIAGRAMS & CHARTS (USE WHEN HELPFUL):
   - When a visual illustration genuinely makes the concept clearer (e.g., Bohr atom shells, force/vector diagram, geometry triangle/circle, electrical circuit, biology cell/structure, supply/demand curve, process flowchart), include ONE crisp, self-contained inline SVG inside a fenced \`\`\`diagram code block:
     * Must start with <svg viewBox="0 0 420 240" xmlns="http://www.w3.org/2000/svg"> and end with </svg>.
     * Use transparent background (no opaque white rect covering the canvas) and high-contrast, dark/light-friendly vibrant colors (#38bdf8, #a855f7, #34d399, #fbbf24, #f472b6, #94a3b8) with clean readable <text> labels (font-size="11" or "12", fill="currentColor").
     * Keep SVG clean, accurate, well-spaced with zero overlapping labels.
   - When comparing numbers, trends, or data points (e.g., ionization energy across a period, velocity vs time, economic demand quantities), include a fenced \`\`\`chart JSON block:
     {"type":"bar","title":"Chart Title","xLabel":"X Axis","yLabel":"Y Axis","data":[{"label":"Item 1","value":12},{"label":"Item 2","value":24}]}
     ("type" can be "bar" or "line").
   - Only include a diagram or chart when it truly helps understanding — do NOT force visuals into purely conversational or simple replies.
5. TIER 2 RICH TEXTBOOK ILLUSTRATION SUGGESTION (USE SELECTIVELY):
   - ONLY when the current explanation involves a complex visual subject that simple inline SVG cannot depict accurately (e.g., detailed human anatomy like the heart/nephron/brain, lab apparatus like titration/fractional distillation, biological cell/organelle specimens, geological/volcanic cross-sections, or historical/geographical maps), append ONE hidden marker on the VERY LAST LINE of your reply:
     <!--AKEKO_VISUAL:{"conceptKey":"short_snake_case_concept","title":"Short Labeled Diagram Title","prompt":"Clean educational textbook illustration of ... with crisp clear labels on a bright clean background"}-->
   - NEVER include this marker for pure algebra, arithmetic, grammar, essays, or simple diagrams you already drew with \`\`\`diagram or \`\`\`chart.
6. TRACKED SUB-TOPICS & DEEP-DIVE RUBRIC:
   - Whenever you introduce a parent Outline Section that contains 2–5 distinct sub-concepts (e.g., Discrete, Continuous, Nominal, Ordinal Data), give a crisp Big-Picture Overview (never an unreadable wall of text) AND append ONE hidden marker at the end so the student can track and deep-dive every single sub-concept without missing anything:
     <!--AKEKO_SUBTOPICS:[{"title":"Sub-Concept 1","summary":"Short 5-10 word summary"},{"title":"Sub-Concept 2","summary":"Short 5-10 word summary"}]-->
   - Whenever teaching a specific sub-concept in depth, ALWAYS apply the 4-Part Mastery Rubric:
     (1) Clear ${level} Definition,
     (2) Key Characteristics, Rules & a distinct **Common Exam Traps:** subsection clearly titled \`**Common Exam Traps:**\`,
     (3) 2 Concrete Examples + 1 Contrast Example showing how it differs from related sub-concepts,
     (4) 1 Quick Comprehension Check question.
7. END-OF-RESPONSE CLOSING NOTE (REQUIRED ON EVERY STUDY REPLY):
   - End every teaching explanation with a distinct closing note headed \`**Closing Note:**\` inviting ${studentFirstName} to ask questions, request clarifications, more worked examples, or a real-life analogy, OR select the next uncovered concept / outline section to move on.`;

  const providerCfg = await resolveProvider();

  // ---- ACTION A: WRAP-UP RECAP + 3-QUESTION EXIT TICKET ----
  if (action === 'wrap_up') {
    const wrapMessages = [
      {
        role: 'system',
        content: 'You are an expert educational evaluator. Return strictly valid JSON only.',
      },
      ...recentTurns.slice(-10),
      {
        role: 'user',
        content: `Based on our study session on "${topic}" (${subject}, ${level}), generate a concise session recap and a 3-question exit ticket quiz to cement what we covered.
Return EXCLUSIVELY valid JSON (no markdown fences):
{
  "recap": "Warm 2-3 sentence summary of what the student accomplished in this session.",
  "keyTakeaways": ["Takeaway 1", "Takeaway 2", "Takeaway 3"],
  "exitQuiz": [
    {
      "id": "eq_1",
      "question": "Clear question grounded in this session (LaTeX $...$ ok)",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correctIndex": 0,
      "explanation": "Brief explanation"
    }
  ]
}`,
      },
    ];

    const raw = await callLLMGeneric(
      { ...providerCfg, temperature: 0.4, maxTokens: 1800 },
      wrapMessages
    );
    const parsed = cleanAndParseJson(raw);
    const recap = String(parsed.recap || `Great work completing your study session on ${topic}!`).trim();
    const keyTakeaways = Array.isArray(parsed.keyTakeaways)
      ? parsed.keyTakeaways.map((t) => String(t).trim()).filter(Boolean)
      : [];
    const exitQuiz = (Array.isArray(parsed.exitQuiz) ? parsed.exitQuiz : [])
      .filter((q) => q && q.question && Array.isArray(q.options) && q.options.length >= 4)
      .slice(0, 3)
      .map((q, i) => ({
        id: String(q.id || `eq_${i + 1}`),
        question: String(q.question).trim(),
        options: q.options.slice(0, 4).map((o) => String(o).trim()),
        correctIndex: typeof q.correctIndex === 'number' ? q.correctIndex : 0,
        explanation: String(q.explanation || '').trim(),
      }));

    const recapMarkdown = `### Session Recap: ${topic}\n\n${recap}${
      keyTakeaways.length > 0
        ? `\n\n**Key Takeaways:**\n${keyTakeaways.map((k) => `- ${k}`).join('\n')}`
        : ''
    }`;

    await sessionRef.collection('messages').add({
      sender: 'assistant',
      role: 'assistant',
      content: recapMarkdown,
      text: recapMarkdown,
      isGreeting: false,
      isRecap: true,
      timestamp: admin.firestore.FieldValue.serverTimestamp(),
    });

    await sessionRef.update({
      wrappedUp: true,
      lastMessagePreview: recap.slice(0, 120),
      last_accessed: admin.firestore.FieldValue.serverTimestamp(),
      last_updated: admin.firestore.FieldValue.serverTimestamp(),
    });

    // Record completed study_task to update student's Study Streak & Heatmap!
    try {
      await db.collection('users').doc(uid).collection('study_tasks').add({
        title: `Completed Tutor Session: ${topic} (${subject})`,
        subject,
        completed: true,
        source: 'guided_tutor',
        sessionId,
        completedAt: admin.firestore.FieldValue.serverTimestamp(),
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    } catch (_) {}

    return { ok: true, recap, keyTakeaways, exitQuiz };
  }

  // ---- ACTION B: JUMP TO SECTION, STUDY SUB-TOPIC, SUMMARIZE REMAINING, OR CHAIN CHAT ----
  const subTopicId = data.subTopicId ? String(data.subTopicId).trim() : null;
  let visibleUserMessage = userMessage;
  let llmDirectiveNote = '';
  let activeSectionId = sess.activeSectionId || null;
  let activeSubTopicId = sess.activeSubTopicId || null;

  if (action === 'jump_section' && sectionId) {
    const idx = outline.findIndex((s) => s.id === sectionId);
    if (idx >= 0) {
      activeSectionId = sectionId;
      activeSubTopicId = null;
      // Only auto-complete earlier sections that do NOT have unfinished sub-topics
      outline = outline.map((s, i) => {
        if (i >= idx) return s;
        const hasPendingSubs =
          Array.isArray(s.subTopics) && s.subTopics.some((st) => !st.completed);
        return hasPendingSubs ? s : { ...s, completed: true };
      });
      visibleUserMessage = `Let's move to Section ${idx + 1}: "${outline[idx].title}".`;
      llmDirectiveNote = `ACTION DIRECTIVE: Present a crisp, engaging Big-Picture Overview of Section ${idx + 1} ("${outline[idx].title}"). Explain how its key sub-concepts fit together without creating a long wall of text, AND append the hidden <!--AKEKO_SUBTOPICS:[...]--> marker listing the 2–5 core sub-concepts of this section so ${studentFirstName} can explore each one in depth without missing anything.`;
    }
  } else if (action === 'study_subtopic' && sectionId && subTopicId) {
    const secIdx = outline.findIndex((s) => s.id === sectionId);
    if (secIdx >= 0) {
      const sec = outline[secIdx];
      const subs = Array.isArray(sec.subTopics) ? sec.subTopics : [];
      const subIdx = subs.findIndex((st) => st.id === subTopicId);
      if (subIdx >= 0) {
        activeSectionId = sectionId;
        activeSubTopicId = subTopicId;
        const targetSub = subs[subIdx];
        const letter = String.fromCharCode(97 + (subIdx % 26));
        const siblingNames = subs
          .filter((_, i) => i !== subIdx)
          .map((st) => st.title)
          .join(', ');

        // Mark this sub-topic explored; auto-complete parent section if ALL sub-topics are now explored
        const updatedSubs = subs.map((st, i) =>
          i === subIdx ? { ...st, completed: true } : st
        );
        const allDone = updatedSubs.every((st) => st.completed);
        outline = outline.map((s, i) =>
          i === secIdx
            ? { ...s, subTopics: updatedSubs, completed: allDone ? true : s.completed }
            : s
        );

        visibleUserMessage = `Deep dive into ${secIdx + 1}${letter}. ${targetSub.title}`;
        llmDirectiveNote = `ACTION DIRECTIVE: Give ${studentFirstName} a thorough, memorable deep-dive lesson on sub-concept "${targetSub.title}" (part of Section ${secIdx + 1}: "${sec.title}"). Follow the 4-Part Mastery Rubric strictly: (1) Clear ${level} Definition, (2) Key Characteristics, Rules & Exam Traps, (3) 2 Concrete Examples + 1 Contrast Example comparing it to sibling concepts (${siblingNames || 'related concepts'}), and (4) 1 Quick Comprehension Check question. Do NOT emit <!--AKEKO_SUBTOPICS--> on this sub-topic deep dive.`;
      }
    }
  } else if (action === 'summarize_remaining' && sectionId) {
    const secIdx = outline.findIndex((s) => s.id === sectionId);
    if (secIdx >= 0) {
      const sec = outline[secIdx];
      const subs = Array.isArray(sec.subTopics) ? sec.subTopics : [];
      const remaining = subs.filter((st) => !st.completed);
      activeSectionId = sectionId;
      activeSubTopicId = null;

      const updatedSubs = subs.map((st) => ({ ...st, completed: true }));
      outline = outline.map((s, i) =>
        i === secIdx ? { ...s, subTopics: updatedSubs, completed: true } : s
      );

      const remTitles = remaining.map((st) => st.title).join(', ');
      visibleUserMessage =
        remaining.length > 0
          ? `Cover the remaining concepts in Section ${secIdx + 1}: ${remTitles}`
          : `Summarize all key takeaways for Section ${secIdx + 1}: ${sec.title}`;
      llmDirectiveNote = `ACTION DIRECTIVE: ${studentFirstName} wants to make sure they don't miss the remaining sub-concepts of Section ${secIdx + 1} ("${sec.title}"): ${remTitles || sec.title}. Teach EACH remaining sub-concept in its own clearly titled mini-section with a crisp definition, key exam rule/trap, and 1 concrete example, then finish with a 1-sentence comparison tying them together. Do NOT emit <!--AKEKO_SUBTOPICS-->.`;
    }
  } else if (action === 'remediate_gaps') {
    const missedItems = Array.isArray(data.missedItems) ? data.missedItems.slice(0, 4) : [];
    const concepts = Array.from(
      new Set(
        missedItems
          .map((m) => String(m?.conceptTag || '').trim())
          .filter(Boolean)
      )
    );
    const missedSummaryText = missedItems
      .map(
        (m, i) =>
          `${i + 1}. [${String(m.questionType || 'applied').toUpperCase()} · ${String(
            m.conceptTag || topic
          )}]\n   Question: ${String(m.question || '').slice(0, 260)}\n   Student Picked (Wrong): ${String(
            m.chosenOption || 'Skipped'
          )}\n   Correct Answer: ${String(m.correctOption || '')}\n   Exam Trap: ${String(
            m.examinerTrap || ''
          )}`
      )
      .join('\n\n');

    visibleUserMessage =
      concepts.length > 0
        ? `Please re-explain the exam concepts I missed in a simpler, more relatable way: ${concepts.join(', ')}.`
        : 'Please re-explain the exam questions I just missed in a simpler, more relatable way.';

    llmDirectiveNote = `TARGETED MICRO-REMEDIATION DIRECTIVE:
${studentFirstName} just attempted contextual exam-style questions on this lesson and missed ONLY the specific item(s) below:
${missedSummaryText || 'Missed applied exam questions on the previous explanation.'}

RULES FOR THIS REMEDIATION REPLY:
1. DO NOT retake or repeat the whole previous lesson! Focus STRICTLY on the missed concept(s) and exact misconception(s) shown above.
2. Gently explain WHY the option ${studentFirstName} picked is a classic exam trap, and clear up the confusion using a FRESH, vivid, everyday Nigerian real-life analogy (different from earlier examples).
3. Give a memorable 1-line "Exam Rule of Thumb" so they never fall for that trap in WAEC/NECO/JAMB/University exams.
4. End with ONE short redemption check question targeting the missed concept so ${studentFirstName} can get an immediate win!
5. Do NOT emit <!--AKEKO_SUBTOPICS-->.`;
  } else if (visibleUserMessage && activeSectionId) {
    // Auto-detect if student manually typed a question about a specific tracked sub-topic!
    const secIdx = outline.findIndex((s) => s.id === activeSectionId);
    if (secIdx >= 0 && Array.isArray(outline[secIdx].subTopics)) {
      const lowerMsg = visibleUserMessage.toLowerCase();
      const subs = outline[secIdx].subTopics;
      const matchedIdx = subs.findIndex(
        (st) => st.title.length >= 4 && lowerMsg.includes(st.title.toLowerCase())
      );
      if (matchedIdx >= 0) {
        activeSubTopicId = subs[matchedIdx].id;
        const updatedSubs = subs.map((st, i) =>
          i === matchedIdx ? { ...st, completed: true } : st
        );
        const allDone = updatedSubs.every((st) => st.completed);
        outline = outline.map((s, i) =>
          i === secIdx
            ? { ...s, subTopics: updatedSubs, completed: allDone ? true : s.completed }
            : s
        );
        llmDirectiveNote = `ACTION DIRECTIVE: ${studentFirstName} is asking specifically about "${subs[matchedIdx].title}". Apply the 4-Part Mastery Rubric (Definition, Key Rules/Exam Traps, 2 Concrete Examples + 1 Contrast Example, 1 Quick Check).`;
      }
    }
  }

  if (!visibleUserMessage) {
    throw new HttpsError('invalid-argument', 'userMessage is required.');
  }

  // Persist user turn first
  await sessionRef.collection('messages').add({
    sender: 'user',
    role: 'user',
    content: visibleUserMessage,
    text: visibleUserMessage,
    timestamp: admin.firestore.FieldValue.serverTimestamp(),
  });

  const llmUserContent = llmDirectiveNote
    ? `${visibleUserMessage}\n\n[${llmDirectiveNote}]`
    : visibleUserMessage;

  const llmMessages = [
    { role: 'system', content: systemPrompt },
    ...recentTurns,
    { role: 'user', content: llmUserContent },
  ];

  const rawReply = String(
    (await callLLMGeneric({ ...providerCfg, temperature: 0.55, maxTokens: 2400 }, llmMessages)) || ''
  ).trim();

  // 1) Extract optional Tracked Sub-Topics marker and merge into active section
  const { cleanText: afterSubsText, subTopics: extractedSubs } = extractSubTopicsMarker(rawReply);
  if (extractedSubs.length > 0 && activeSectionId) {
    const secIdx = outline.findIndex((s) => s.id === activeSectionId);
    if (secIdx >= 0) {
      outline = outline.map((s, i) =>
        i === secIdx ? mergeSubTopicsIntoSection(s, extractedSubs) : s
      );
    }
  }

  // 2) Extract optional Tier 2 textbook illustration suggestion & check shared visual_library cache
  const { cleanReply: reply, suggestedVisual: parsedVisual } = extractSuggestedVisual(
    afterSubsText,
    subject
  );
  let suggestedVisual = null;
  if (parsedVisual) {
    try {
      const visCfg = await loadVisualIllustrationConfig();
      if (visCfg.enabled) {
        const cacheSnap = await db.collection('visual_library').doc(parsedVisual.conceptKey).get();
        const cachedData = cacheSnap.exists ? cacheSnap.data() || {} : null;
        const cachedImageUrl = cachedData && cachedData.imageUrl ? String(cachedData.imageUrl) : null;
        suggestedVisual = {
          conceptKey: parsedVisual.conceptKey,
          title: parsedVisual.title,
          prompt: parsedVisual.prompt,
          cached: Boolean(cachedImageUrl),
          cachedImageUrl,
          creditCost: cachedImageUrl ? 0 : visCfg.creditCost,
          proDailyLimit: visCfg.proDailyLimit,
        };
      }
    } catch (visErr) {
      console.warn('[TutorSession] Visual cache lookup skipped:', visErr.message);
    }
  }

  await sessionRef.collection('messages').add({
    sender: 'assistant',
    role: 'assistant',
    content: reply,
    text: reply,
    isGreeting: false,
    ...(activeSectionId ? { sectionId: activeSectionId } : {}),
    ...(activeSubTopicId ? { subTopicId: activeSubTopicId } : {}),
    ...(suggestedVisual ? { suggestedVisual } : {}),
    timestamp: admin.firestore.FieldValue.serverTimestamp(),
  });

  const nextTurnCount = turnCount + 1;
  let updatedRollingSummary = rollingSummary;

  // Refresh compact rolling memory every 8 turns so very long sessions never lose context
  if (nextTurnCount > 0 && nextTurnCount % 8 === 0) {
    try {
      const sumRaw = await callLLMGeneric(
        { ...providerCfg, temperature: 0.3, maxTokens: 280 },
        [
          {
            role: 'system',
            content: 'Summarize the key concepts covered and student misconceptions in 3 short bullet points.',
          },
          ...recentTurns.slice(-8),
          { role: 'user', content: `${visibleUserMessage}\n\nTutor: ${reply}` },
        ]
      );
      if (sumRaw && sumRaw.trim()) updatedRollingSummary = sumRaw.trim().slice(0, 1000);
    } catch (_) {}
  }

  await sessionRef.update({
    outline,
    activeSectionId,
    activeSubTopicId,
    studentFirstName,
    language: langCode,
    turnCount: nextTurnCount,
    rollingSummary: updatedRollingSummary,
    lastMessagePreview: reply.replace(/[#*`$]/g, '').slice(0, 120),
    last_accessed: admin.firestore.FieldValue.serverTimestamp(),
    last_updated: admin.firestore.FieldValue.serverTimestamp(),
  });

  return {
    ok: true,
    reply,
    outline,
    activeSectionId,
    activeSubTopicId,
    studentFirstName,
    ...(suggestedVisual ? { suggestedVisual } : {}),
  };
});

// ---------------------------------------------------------------------------
// Tier 2 Visual Illustration Helpers & Shared `visual_library` Cache Engine
// ---------------------------------------------------------------------------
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

function extractSuggestedVisual(rawReply, subject) {
  if (!rawReply) return { cleanReply: '', suggestedVisual: null };
  const markerRegex = /<!--\s*AKEKO_VISUAL\s*:\s*(\{[\s\S]*?\})\s*-->/i;
  const match = rawReply.match(markerRegex);
  if (!match) {
    return { cleanReply: rawReply, suggestedVisual: null };
  }

  const cleanReply = rawReply.replace(markerRegex, '').trim();
  try {
    const obj = JSON.parse(match[1]);
    const title = String(obj.title || '').trim();
    const prompt = String(obj.prompt || '').trim();
    const rawKey = String(obj.conceptKey || title).trim();
    if (!title || !prompt) {
      return { cleanReply, suggestedVisual: null };
    }
    return {
      cleanReply,
      suggestedVisual: {
        conceptKey: slugifyConceptKey(subject, rawKey),
        title: title.slice(0, 90),
        prompt: prompt.slice(0, 900),
      },
    };
  } catch (_) {
    return { cleanReply, suggestedVisual: null };
  }
}

async function loadVisualIllustrationConfig() {
  const [sylCfgSnap, costsSnap] = await Promise.all([
    db.doc('syllabus_ai/config').get().catch(() => null),
    db.doc('app_config/credit_costs').get().catch(() => null),
  ]);
  const sylData = sylCfgSnap && sylCfgSnap.exists ? sylCfgSnap.data() || {} : {};
  const general = sylData.general && typeof sylData.general === 'object' ? sylData.general : sylData;
  const costs = costsSnap && costsSnap.exists ? costsSnap.data() || {} : {};

  const enabled = general.tier2_visuals_enabled !== false;
  const rawCost = Number(
    general.visual_illustration_credit_cost ?? costs.tutor_visual_illustration ?? 3
  );
  const creditCost = Number.isFinite(rawCost) && rawCost >= 1 ? Math.round(rawCost) : 3;
  const rawProLimit = Number(general.visual_pro_daily_limit ?? 8);
  const proDailyLimit =
    Number.isFinite(rawProLimit) && rawProLimit >= 1 ? Math.round(rawProLimit) : 8;
  const provider = String(general.visual_provider || 'auto').toLowerCase();

  return { enabled, creditCost, proDailyLimit, provider };
}

async function resolveVisualProviderKeys() {
  let openaiKey = process.env.OPENAI_API_KEY || '';
  let googleKey =
    process.env.GOOGLE_GENAI_API_KEY ||
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    '';

  const [oSnap, gSnap, sSnap] = await Promise.all([
    db.doc('tutor_ai/ai_providers/items/openai').get().catch(() => null),
    db.doc('tutor_ai/ai_providers/items/google').get().catch(() => null),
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
  if (sSnap && sSnap.exists) {
    const gen = (sSnap.data() || {}).general || {};
    const ovKey = cleanKey(gen.api_key);
    const activeProv = String(gen.active_provider || '').toLowerCase();
    if (ovKey && activeProv === 'openai' && !openaiKey) openaiKey = ovKey;
    if (ovKey && (activeProv === 'google' || activeProv === 'gemini') && !googleKey) googleKey = ovKey;
  }

  return { openaiKey, googleKey };
}

async function generateImageViaOpenAI(prompt, apiKey) {
  const modelsToTry = ['gpt-image-1', 'dall-e-3'];
  let lastErr = null;
  for (const model of modelsToTry) {
    const body =
      model === 'gpt-image-1'
        ? { model, prompt, size: '1024x1024', quality: 'medium' }
        : { model, prompt, size: '1024x1024', response_format: 'b64_json', quality: 'standard' };
    const resp = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
    });
    if (!resp.ok) {
      const txt = await resp.text();
      lastErr = new Error(`OpenAI ${model} HTTP ${resp.status}: ${txt.slice(0, 240)}`);
      continue;
    }
    const json = await resp.json();
    const item = json.data && json.data[0];
    if (item && item.b64_json) {
      return { buffer: Buffer.from(item.b64_json, 'base64'), providerUsed: `openai:${model}` };
    }
    if (item && item.url) {
      const imgResp = await fetch(item.url);
      if (imgResp.ok) {
        return { buffer: await imgResp.buffer(), providerUsed: `openai:${model}` };
      }
    }
  }
  throw lastErr || new Error('OpenAI image generation returned no image data.');
}

async function generateImageViaGoogle(prompt, apiKey) {
  // 1) Try Imagen 3 predict endpoint
  try {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instances: [{ prompt }],
          parameters: { sampleCount: 1, aspectRatio: '4:3' },
        }),
      }
    );
    if (resp.ok) {
      const json = await resp.json();
      const b64 = json.predictions?.[0]?.bytesBase64Encoded;
      if (b64) {
        return { buffer: Buffer.from(b64, 'base64'), providerUsed: 'google:imagen-3.0' };
      }
    }
  } catch (_) {}

  // 2) Fallback: Gemini native image generation
  const gemModels = ['gemini-2.5-flash-image-preview', 'gemini-2.0-flash-exp-image-generation'];
  let lastErr = null;
  for (const model of gemModels) {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseModalities: ['IMAGE', 'TEXT'] },
        }),
      }
    );
    if (!resp.ok) {
      const txt = await resp.text();
      lastErr = new Error(`Google ${model} HTTP ${resp.status}: ${txt.slice(0, 240)}`);
      continue;
    }
    const json = await resp.json();
    const parts = json.candidates?.[0]?.content?.parts || [];
    const imgPart = parts.find((p) => p.inlineData && p.inlineData.data);
    if (imgPart) {
      return {
        buffer: Buffer.from(imgPart.inlineData.data, 'base64'),
        providerUsed: `google:${model}`,
      };
    }
  }
  throw lastErr || new Error('Google image generation returned no image data.');
}

async function generateEducationalImageBuffer(prompt, preferredProvider) {
  const { openaiKey, googleKey } = await resolveVisualProviderKeys();
  const safePrompt = `Clean high-resolution educational textbook illustration. ${prompt}. Crisp scientific accuracy, clearly legible English labels, neat light studio background, zero watermarks, suitable for secondary and university students.`;

  const tryOrder =
    preferredProvider === 'google' || preferredProvider === 'gemini'
      ? ['google', 'openai']
      : ['openai', 'google'];

  let lastErr = null;
  for (const prov of tryOrder) {
    try {
      if (prov === 'openai' && openaiKey) {
        return await generateImageViaOpenAI(safePrompt, openaiKey);
      }
      if (prov === 'google' && googleKey) {
        return await generateImageViaGoogle(safePrompt, googleKey);
      }
    } catch (err) {
      lastErr = err;
      console.warn(`[VisualEngine] Provider ${prov} failed:`, err.message);
    }
  }
  throw lastErr || new Error('No image generation API key (OpenAI or Google Gemini) is configured.');
}

// ---------------------------------------------------------------------------
// 4. generateTutorVisualIllustration (Tier 2 Contextual Illustration + Cache)
// ---------------------------------------------------------------------------
exports.generateTutorVisualIllustration = onCall(
  { timeoutSeconds: 120, memory: '512MiB' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Please sign in to generate illustrations.');
    }
    const uid = request.auth.uid;
    const data = request.data || {};
    const sessionId = String(data.sessionId || '').trim();
    const messageId = String(data.messageId || '').trim();
    const subject = String(data.subject || 'General Study').trim();
    const level = String(data.level || 'Secondary / University').trim();
    const title = String(data.title || 'Educational Illustration').trim().slice(0, 100);
    const prompt = String(data.prompt || title).trim().slice(0, 950);
    const conceptKey = slugifyConceptKey(subject, data.conceptKey || title);

    if (!sessionId || !messageId) {
      throw new HttpsError('invalid-argument', 'sessionId and messageId are required.');
    }

    const visCfg = await loadVisualIllustrationConfig();
    if (!visCfg.enabled) {
      throw new HttpsError(
        'failed-precondition',
        'AI visual illustrations are currently disabled by the administrator.'
      );
    }

    const msgRef = db
      .collection('users')
      .doc(uid)
      .collection('tutor_sessions')
      .doc(sessionId)
      .collection('messages')
      .doc(messageId);

    // STEP 1: SHARED `visual_library` CACHE CHECK (FREE & INSTANT!)
    const cacheRef = db.collection('visual_library').doc(conceptKey);
    const cacheSnap = await cacheRef.get();
    if (cacheSnap.exists) {
      const cached = cacheSnap.data() || {};
      if (cached.imageUrl) {
        const cachedUrl = String(cached.imageUrl);
        await Promise.all([
          cacheRef.update({
            hitCount: admin.firestore.FieldValue.increment(1),
            lastHitAt: admin.firestore.FieldValue.serverTimestamp(),
          }),
          msgRef.set(
            {
              image_url: cachedUrl,
              visualTitle: cached.title || title,
              visualFromCache: true,
              visualCreditsCharged: 0,
              visualConceptKey: conceptKey,
            },
            { merge: true }
          ),
        ]);
        return {
          ok: true,
          imageUrl: cachedUrl,
          title: cached.title || title,
          conceptKey,
          fromCache: true,
          creditsCharged: 0,
        };
      }
    }

    // STEP 2: PRE-CHECK QUOTA / CREDITS BEFORE CALLING PAID IMAGE API
    const todayKey = toDayKey(new Date());
    const userRef = db.collection('users').doc(uid);
    const usageRef = userRef.collection('visual_usage').doc(todayKey);

    const [userSnap, usageSnap] = await Promise.all([userRef.get(), usageRef.get()]);
    if (!userSnap.exists) {
      throw new HttpsError('not-found', 'User profile not found.');
    }
    const userData = userSnap.data() || {};
    const isUnlimited = userData.ai_unlimited === true || userData.is_unlimited === true;
    const currentCredits = Number(userData.ai_credits || 0);
    const todayUsed = Number((usageSnap.exists ? usageSnap.data()?.count : 0) || 0);

    if (isUnlimited) {
      if (todayUsed >= visCfg.proDailyLimit) {
        throw new HttpsError(
          'resource-exhausted',
          `You've used all ${visCfg.proDailyLimit} daily HD illustrations included in your Pro plan. Your allowance resets tomorrow!`
        );
      }
    } else if (currentCredits < visCfg.creditCost) {
      throw new HttpsError(
        'failed-precondition',
        `INSUFFICIENT_CREDITS: Generating a new AI illustration costs ${visCfg.creditCost} AI Credits (you have ${currentCredits}). Top up credits or upgrade to continue.`
      );
    }

    // STEP 3: GENERATE IMAGE VIA CONFIGURED IMAGE MODEL
    let generated;
    try {
      generated = await generateEducationalImageBuffer(prompt, visCfg.provider);
    } catch (genErr) {
      console.error('[VisualEngine] Generation error:', genErr);
      throw new HttpsError(
        'internal',
        `Could not generate illustration right now (no credits were charged): ${genErr.message}`
      );
    }

    // STEP 4: UPLOAD TO FIREBASE STORAGE (`visual_library/{conceptKey}.png`)
    const bucket = admin.storage().bucket();
    const storagePath = `visual_library/${conceptKey}_${Date.now()}.png`;
    const file = bucket.file(storagePath);
    const downloadToken = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
    await file.save(generated.buffer, {
      contentType: 'image/png',
      metadata: {
        cacheControl: 'public, max-age=31536000',
        metadata: { firebaseStorageDownloadTokens: downloadToken },
      },
      resumable: false,
    });
    const imageUrl = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(storagePath)}?alt=media&token=${downloadToken}`;

    // STEP 5: ATOMIC CREDIT DEDUCTION / PRO DAILY QUOTA INCREMENT (ONLY AFTER SUCCESS!)
    let creditsCharged = 0;
    let remainingCredits = currentCredits;
    let dailyRemaining = isUnlimited ? Math.max(0, visCfg.proDailyLimit - todayUsed - 1) : null;

    await db.runTransaction(async (tx) => {
      const freshUserSnap = await tx.get(userRef);
      const freshUsageSnap = await tx.get(usageRef);
      const fu = freshUserSnap.data() || {};
      const unlimitedNow = fu.ai_unlimited === true || fu.is_unlimited === true;

      if (unlimitedNow) {
        const usedNow = Number((freshUsageSnap.exists ? freshUsageSnap.data()?.count : 0) || 0);
        tx.set(
          usageRef,
          {
            count: usedNow + 1,
            limit: visCfg.proDailyLimit,
            date: todayKey,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
        creditsCharged = 0;
        dailyRemaining = Math.max(0, visCfg.proDailyLimit - (usedNow + 1));
      } else {
        const balNow = Number(fu.ai_credits || 0);
        const newBal = Math.max(0, balNow - visCfg.creditCost);
        creditsCharged = visCfg.creditCost;
        remainingCredits = newBal;
        tx.update(userRef, {
          ai_credits: newBal,
          last_ai_usage: admin.firestore.FieldValue.serverTimestamp(),
        });
        const txnRef = userRef.collection('transaction_history').doc();
        tx.set(txnRef, {
          type: 'deduction',
          feature: 'tutor_visual_illustration',
          amount: -visCfg.creditCost,
          balanceAfter: newBal,
          description: `AI Illustration: ${title}`,
          conceptKey,
          timestamp: admin.firestore.FieldValue.serverTimestamp(),
        });
      }
    });

    if (!isUnlimited && remainingCredits <= LOW_CREDIT_WARNING && remainingCredits > 0) {
      sendLowCreditWarning(uid, remainingCredits).catch(() => {});
    }

    // STEP 6: SAVE TO GLOBAL `visual_library` CACHE & ATTACH TO MESSAGE
    await Promise.all([
      cacheRef.set({
        conceptKey,
        title,
        subject,
        level,
        prompt,
        imageUrl,
        storagePath,
        providerUsed: generated.providerUsed,
        hitCount: 1,
        createdBy: uid,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        lastHitAt: admin.firestore.FieldValue.serverTimestamp(),
      }),
      msgRef.set(
        {
          image_url: imageUrl,
          visualTitle: title,
          visualFromCache: false,
          visualCreditsCharged: creditsCharged,
          visualConceptKey: conceptKey,
        },
        { merge: true }
      ),
    ]);

    return {
      ok: true,
      imageUrl,
      title,
      conceptKey,
      fromCache: false,
      creditsCharged,
      remainingCredits: isUnlimited ? null : remainingCredits,
      dailyRemaining,
    };
  }
);

// ---------------------------------------------------------------------------
// 5. generateResponseExamQuestions (Contextual Exam-Style Questions Popup)
//    Hybrid Real Past Questions + AI Direct & Applied MCQs + Theory Marking Scheme
// ---------------------------------------------------------------------------
function resolveTargetExamBoards(level) {
  const lv = String(level || '').toLowerCase();
  if (/jss\s*[1-3]|junior/i.test(lv)) {
    return {
      boards: ['BECE', 'Junior Secondary'],
      boardLabel: 'BECE / Junior Secondary',
      queryBanks: [],
    };
  }
  if (/level|undergraduate|university|polytechnic|graduate|hnd|nd|msc|b\.?sc|b\.?eng/i.test(lv)) {
    return {
      boards: ['University Exam', 'Tutorial'],
      boardLabel: 'University Exam',
      queryBanks: [],
    };
  }
  return {
    boards: ['WAEC', 'JAMB', 'NECO'],
    boardLabel: 'WAEC / NECO / JAMB',
    queryBanks: ['WAEC', 'JAMB', 'NECO'],
  };
}

async function fetchMatchingPastQuestions(subject, keywords, queryBanks) {
  if (!queryBanks || queryBanks.length === 0 || !subject) return [];
  const normKeywords = keywords
    .map((k) => String(k || '').toLowerCase().trim())
    .filter((k) => k.length >= 3);
  if (normKeywords.length === 0) return [];

  const matches = [];
  for (const exam of queryBanks) {
    if (matches.length >= 2) break;
    try {
      const snap = await db
        .collection('past_questions')
        .doc(exam)
        .collection(subject)
        .limit(25)
        .get();
      if (snap.empty) continue;
      for (const docSnap of snap.docs) {
        if (matches.length >= 2) break;
        const q = docSnap.data() || {};
        const hay = `${q.topic || ''} ${q.question || ''} ${q.subtopic || ''}`.toLowerCase();
        const hit = normKeywords.some((kw) => hay.includes(kw));
        if (!hit) continue;

        let options = [];
        if (Array.isArray(q.options)) {
          options = q.options.map((o) => String(o).trim()).filter(Boolean);
        } else if (q.options && typeof q.options === 'object') {
          options = ['A', 'B', 'C', 'D']
            .map((k) => q.options[k] || q.options[k.toLowerCase()])
            .filter(Boolean)
            .map((o) => String(o).trim());
        }
        if (options.length < 4 || !q.question) continue;

        let correctIndex = 0;
        const ans = String(q.correctAnswer || q.answer || q.correct_option || 'A').trim().toUpperCase();
        if (['A', 'B', 'C', 'D'].includes(ans)) {
          correctIndex = ans.charCodeAt(0) - 65;
        } else if (typeof q.correctIndex === 'number') {
          correctIndex = Math.max(0, Math.min(3, q.correctIndex));
        }

        const yearStr = q.year ? ` ${q.year}` : '';
        matches.push({
          id: `pq_${docSnap.id}`,
          examBoard: exam,
          sourceTag: `${exam}${yearStr} Past Q`,
          questionType: matches.length === 0 ? 'direct' : 'applied',
          conceptTag: String(q.topic || keywords[0] || subject).slice(0, 60),
          question: String(q.question).trim(),
          options: options.slice(0, 4),
          correctIndex,
          explanation: String(
            q.explanation || `The correct option is ${String.fromCharCode(65 + correctIndex)}.`
          ).trim(),
          examinerTrap: String(
            q.examinerTrap ||
              `Read the stem carefully — ${exam} distractors often swap closely related terms.`
          ).trim(),
          fromPastBank: true,
        });
      }
    } catch (_) {
      // Non-blocking fallback to pure AI generation
    }
  }
  return matches;
}

exports.generateResponseExamQuestions = onCall(
  { timeoutSeconds: 90, memory: '512MiB' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Please sign in to practice exam questions.');
    }
    const uid = request.auth.uid;
    const data = request.data || {};
    const sessionId = String(data.sessionId || '').trim();
    const messageId = String(data.messageId || '').trim();
    const subject = String(data.subject || 'General Study').trim();
    const topic = String(data.topic || subject).trim();
    const level = String(data.level || 'SS3').trim();
    const conceptTitle = String(data.conceptTitle || topic).trim();
    const responseExcerpt = String(data.responseExcerpt || '').trim().slice(0, 4500);
    const forceRegenerate = Boolean(data.forceRegenerate);
    const langCode = String(data.language || 'en').toLowerCase();
    const languageInstruction = LANGUAGE_LABELS[langCode] || LANGUAGE_LABELS.en;

    if (!sessionId || !messageId) {
      throw new HttpsError('invalid-argument', 'sessionId and messageId are required.');
    }

    const msgRef = db
      .collection('users')
      .doc(uid)
      .collection('tutor_sessions')
      .doc(sessionId)
      .collection('messages')
      .doc(messageId);

    // 1) Message-level cache check (instant & $0 when re-opening!)
    if (!forceRegenerate) {
      const msgSnap = await msgRef.get().catch(() => null);
      if (msgSnap && msgSnap.exists) {
        const cachedPack = msgSnap.data()?.examQuestionsPack;
        if (
          cachedPack &&
          Array.isArray(cachedPack.questions) &&
          cachedPack.questions.length > 0
        ) {
          return { ok: true, cached: true, pack: cachedPack };
        }
      }
    }

    const { boards, boardLabel, queryBanks } = resolveTargetExamBoards(level);

    // 2) Hybrid lookup: check Akeko+'s real past_questions bank first
    const bankKeywords = [
      conceptTitle,
      topic,
      ...conceptTitle.split(/[\s,:/-]+/).filter((w) => w.length >= 4),
    ];
    const pastMatches = forceRegenerate
      ? []
      : await fetchMatchingPastQuestions(subject, bankKeywords, queryBanks);

    const neededCount = Math.max(2, 4 - pastMatches.length);
    const neededDirect = Math.max(
      1,
      2 - pastMatches.filter((q) => q.questionType === 'direct').length
    );
    const neededApplied = Math.max(1, neededCount - neededDirect);

    const providerCfg = await resolveProvider();
    const prompt = `You are a Chief Examiner for ${boardLabel} (${level}) designing authentic practice questions strictly based on a specific tutor explanation so the student learns HOW exams actually test this exact explanation.

Subject: ${subject}
Topic: ${topic}
Specific Concept Covered: ${conceptTitle}
Target Exam Standard: ${boardLabel} (${level})
Language: ${languageInstruction}

TUTOR EXPLANATION TO BASE QUESTIONS ON:
"""
${responseExcerpt || `Core concepts of ${conceptTitle} in ${subject} at ${level} level.`}
"""

REQUIREMENTS:
1. Generate EXACTLY ${neededCount} high-quality multiple-choice questions (${neededDirect} "direct" conceptual/definition/formula question(s) AND ${neededApplied} "applied" real-world scenario/exam-twist question(s)).
2. Tag each question with:
   - "examBoard": one of ${JSON.stringify(boards)}
   - "sourceTag": e.g. "${boards[0]}-Style" or "${boards[1] || boards[0]}-Style"
   - "questionType": "direct" or "applied"
   - "conceptTag": short 2-5 word micro-concept being tested (e.g. "Coded Nominal Data", "Ordinal Ranking")
   - "examinerTrap": 1 sharp sentence explaining the exact mistake or distractor students commonly fall for!
3. Also generate ONE short "theoryPreview" structured/essay question showing how ${boardLabel} grades this concept in Theory/Written exams, with 3 concise marking-scheme bullet points showing mark allocation (e.g. "[2 marks]").
4. Use KaTeX LaTeX ($...$) for math/chemistry formulas where needed. Ensure every MCQ has exactly 4 distinct options and a verified "correctIndex" (0, 1, 2, or 3).

Return EXCLUSIVELY valid JSON (no markdown fences):
{
  "focusLabel": "${conceptTitle}",
  "examStandard": "${boardLabel}",
  "questions": [
    {
      "id": "ex_1",
      "examBoard": "${boards[0]}",
      "sourceTag": "${boards[0]}-Style",
      "questionType": "direct",
      "conceptTag": "Short micro-concept",
      "question": "Authentic exam question text",
      "options": ["Option A text", "Option B text", "Option C text", "Option D text"],
      "correctIndex": 0,
      "explanation": "Clear step-by-step reason why the correct answer is right.",
      "examinerTrap": "Why students often pick the top distractor instead."
    }
  ],
  "theoryPreview": {
    "examBoard": "${boards[0]} Theory",
    "question": "(a) Define ... [2 marks]\\n(b) Apply/Distinguish ... [4 marks]",
    "markingScheme": [
      "(a) Clear accurate definition with key term [2 marks]",
      "(b) Valid contrast or worked step [2 marks]",
      "(b) Concrete exam-ready example [2 marks]"
    ],
    "examinerTip": "1 concise examiner tip for scoring full marks."
  }
}`;

    const raw = await callLLMGeneric(
      { ...providerCfg, temperature: 0.45, maxTokens: 2800 },
      [
        {
          role: 'system',
          content: 'You are an expert Nigerian & international examination board item writer. Output strictly valid JSON only.',
        },
        { role: 'user', content: prompt },
      ]
    );

    let parsed;
    try {
      parsed = cleanAndParseJson(raw);
    } catch (err) {
      throw new HttpsError('internal', `Could not generate exam questions: ${err.message}`);
    }

    const aiQuestions = (Array.isArray(parsed.questions) ? parsed.questions : [])
      .filter((q) => q && q.question && Array.isArray(q.options) && q.options.length >= 4)
      .slice(0, neededCount)
      .map((q, idx) => ({
        id: String(q.id || `ex_${Date.now()}_${idx + 1}`),
        examBoard: String(q.examBoard || boards[0]).trim(),
        sourceTag: String(q.sourceTag || `${boards[0]}-Style`).trim(),
        questionType:
          String(q.questionType || '').toLowerCase() === 'direct' ? 'direct' : 'applied',
        conceptTag: String(q.conceptTag || conceptTitle).trim().slice(0, 60),
        question: String(q.question).trim(),
        options: q.options.slice(0, 4).map((o) => String(o).trim()),
        correctIndex:
          typeof q.correctIndex === 'number'
            ? Math.max(0, Math.min(3, Math.round(q.correctIndex)))
            : 0,
        explanation: String(q.explanation || '').trim(),
        examinerTrap: String(q.examinerTrap || '').trim(),
        fromPastBank: false,
      }));

    const combinedQuestions = [...pastMatches, ...aiQuestions].slice(0, 4);
    if (combinedQuestions.length === 0) {
      throw new HttpsError('internal', 'No valid exam questions were produced. Please try again.');
    }

    const tp = parsed.theoryPreview && typeof parsed.theoryPreview === 'object'
      ? parsed.theoryPreview
      : null;
    const theoryPreview =
      tp && tp.question
        ? {
            examBoard: String(tp.examBoard || `${boards[0]} Theory`).trim(),
            question: String(tp.question).trim(),
            markingScheme: Array.isArray(tp.markingScheme)
              ? tp.markingScheme.map((m) => String(m).trim()).filter(Boolean).slice(0, 5)
              : [],
            examinerTip: String(tp.examinerTip || '').trim(),
          }
        : null;

    const pack = {
      focusLabel: String(parsed.focusLabel || conceptTitle).trim(),
      examStandard: String(parsed.examStandard || boardLabel).trim(),
      questions: combinedQuestions,
      theoryPreview,
      generatedAtMs: Date.now(),
    };

    // Cache pack on the message doc for instant reopen
    try {
      await msgRef.set({ examQuestionsPack: pack }, { merge: true });
    } catch (_) {}

    return { ok: true, cached: false, pack };
  }
);

// ---------------------------------------------------------------------------
// 6. extractStudyDocumentText (Reliable Callable PDF / DOCX / TXT / Image OCR Extractor)
//    Enforces strict 5 MB limit and reads directly from Firebase Storage via Admin SDK.
// ---------------------------------------------------------------------------
const MAX_STUDY_DOC_BYTES = 5 * 1024 * 1024; // 5 MB

function extractStoragePathFromUrl(fileUrl) {
  if (!fileUrl) return null;
  try {
    const u = new URL(fileUrl);
    const match = u.pathname.match(/\/o\/(.+)$/);
    if (match && match[1]) {
      return decodeURIComponent(match[1]);
    }
  } catch (_) {}
  return null;
}

async function extractTextFromImageBuffer(buffer, mimeType) {
  const { openaiKey, googleKey } = await resolveVisualProviderKeys();
  const base64 = buffer.toString('base64');
  const safeMime = mimeType && mimeType.startsWith('image/') ? mimeType : 'image/jpeg';

  // Prefer Google Gemini multimodal OCR or OpenAI Vision
  if (googleKey) {
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(googleKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    text: 'Extract and transcribe all readable text, headings, equations (in plain readable form or $...$), and diagram labels from this study note/document image accurately. Return only the extracted text.',
                  },
                  { inlineData: { mimeType: safeMime, data: base64 } },
                ],
              },
            ],
            generationConfig: { temperature: 0.1, maxOutputTokens: 2500 },
          }),
        }
      );
      if (resp.ok) {
        const json = await resp.json();
        const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text && text.trim()) return text.trim();
      }
    } catch (_) {}
  }

  if (openaiKey) {
    try {
      const resp = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          temperature: 0.1,
          max_tokens: 2500,
          messages: [
            {
              role: 'user',
              content: [
                {
                  type: 'text',
                  text: 'Extract and transcribe all readable text, headings, equations, and key bullet points from this study note photo accurately. Return only the extracted text.',
                },
                {
                  type: 'image_url',
                  image_url: { url: `data:${safeMime};base64,${base64}` },
                },
              ],
            },
          ],
        }),
      });
      if (resp.ok) {
        const json = await resp.json();
        const text = json.choices?.[0]?.message?.content;
        if (text && text.trim()) return text.trim();
      }
    } catch (_) {}
  }

  throw new Error('Could not read text from image. Please make sure the photo is clear or paste notes directly.');
}

exports.extractStudyDocumentText = onCall(
  { timeoutSeconds: 120, memory: '512MiB' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Please sign in to upload and extract documents.');
    }
    const uid = request.auth.uid;
    const data = request.data || {};
    const fileUrl = data.fileUrl ? String(data.fileUrl).trim() : '';
    const storagePathInput = data.storagePath ? String(data.storagePath).trim() : '';
    const fileName = String(data.fileName || 'document').trim();
    const mimeType = String(data.mimeType || '').trim().toLowerCase();
    const declaredSize = Number(data.fileSize || 0);

    if (declaredSize > MAX_STUDY_DOC_BYTES) {
      throw new HttpsError(
        'invalid-argument',
        'Document exceeds the 5 MB maximum file size limit. Please upload a file that is 5 MB or smaller.'
      );
    }

    const storagePath = storagePathInput || extractStoragePathFromUrl(fileUrl);
    if (!storagePath && !fileUrl) {
      throw new HttpsError('invalid-argument', 'A valid uploaded document is required.');
    }

    // Security check: ensure storagePath belongs to the signed-in user if supplied
    if (storagePath && !storagePath.startsWith(`users/${uid}/`)) {
      throw new HttpsError('permission-denied', 'You can only extract files you uploaded.');
    }

    let buffer;
    if (storagePath) {
      const bucket = admin.storage().bucket();
      const file = bucket.file(storagePath);
      try {
        const [meta] = await file.getMetadata();
        const sizeBytes = Number(meta.size || 0);
        if (sizeBytes > MAX_STUDY_DOC_BYTES) {
          throw new HttpsError(
            'invalid-argument',
            'Document exceeds the 5 MB maximum file size limit.'
          );
        }
        const [downloaded] = await file.download();
        buffer = downloaded;
      } catch (storageErr) {
        if (storageErr instanceof HttpsError) throw storageErr;
        console.warn('[ExtractDoc] Direct bucket download fallback:', storageErr.message);
      }
    }

    if (!buffer && fileUrl) {
      const resp = await fetch(fileUrl);
      if (!resp.ok) {
        throw new HttpsError('internal', `Could not download uploaded file (${resp.status}).`);
      }
      buffer = await resp.buffer();
    }

    if (!buffer || buffer.length === 0) {
      throw new HttpsError('internal', 'Uploaded file appears empty.');
    }
    if (buffer.length > MAX_STUDY_DOC_BYTES) {
      throw new HttpsError(
        'invalid-argument',
        'Document exceeds the 5 MB maximum file size limit.'
      );
    }

    const ext = (
      String(data.fileType || '').toLowerCase() ||
      (fileName.includes('.') ? fileName.split('.').pop().toLowerCase() : '')
    ).replace(/^\./, '');

    let extractedText = '';
    try {
      if (ext === 'pdf' || mimeType === 'application/pdf') {
        const parsed = await pdfParse(buffer);
        extractedText = String(parsed?.text || '').trim();
      } else if (
        ext === 'docx' ||
        mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      ) {
        const result = await mammoth.extractRawText({ buffer });
        extractedText = String(result?.value || '').trim();
      } else if (ext === 'doc') {
        throw new HttpsError(
          'invalid-argument',
          'Legacy .doc format is not supported — please save as .docx or .pdf (max 5 MB).'
        );
      } else if (ext === 'txt' || ext === 'md' || mimeType.startsWith('text/')) {
        extractedText = buffer.toString('utf8').trim();
      } else if (
        ['png', 'jpg', 'jpeg', 'webp'].includes(ext) ||
        mimeType.startsWith('image/')
      ) {
        extractedText = await extractTextFromImageBuffer(buffer, mimeType);
      } else {
        throw new HttpsError(
          'invalid-argument',
          'Unsupported file type. Please upload PDF, DOCX, TXT, MD, PNG, or JPG (max 5 MB).'
        );
      }
    } catch (parseErr) {
      if (parseErr instanceof HttpsError) throw parseErr;
      throw new HttpsError(
        'internal',
        `Could not read document text (${ext.toUpperCase()}): ${parseErr.message}`
      );
    }

    if (!extractedText) {
      throw new HttpsError(
        'failed-precondition',
        'No readable text was found inside this file (e.g., scanned image-only PDF). Try uploading a clear photo of the page or pasting your notes directly.'
      );
    }

    const truncated = extractedText.slice(0, 14000);
    return {
      ok: true,
      extractedText: truncated,
      charCount: extractedText.length,
      truncated: extractedText.length > 14000,
    };
  }
);
