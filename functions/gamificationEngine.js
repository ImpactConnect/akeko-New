/**
 * Akeko+ Gamified Learning Engine (Phase 2 & Phase 3)
 *
 * Node.js 22 (2nd Gen) Cloud Functions:
 *  1. generateGamifiedActivity  – Level-calibrated cached AI mini-games:
 *       - two_truths_trap (JSS / SS: 2 Truths & 1 Exam Trap, cached per topic)
 *       - debug_derivation (Undergraduate / SS: 5-step flawed derivation or code block, cached)
 *       - interview_hot_seat (Graduate / Final-Year: rapid-fire STAR or technical interview prompt)
 *  2. evaluateGamifiedResponse  – Active recall & simulation evaluator:
 *       - feynman_teach (SS / Undergrad: grades Clarity, Accuracy, Completeness + Feynman Seal)
 *       - debug_fix (Undergrad: grades faulty-step identification + explanation)
 *       - interview_hot_seat (Graduate: grades Clarity, Impact Metrics, STAR Structure + Skill Seal)
 *  3. getWeeklyLeagueBoard      – Safe opt-in Weekly Leagues scoped by School, Sponsor, or Grade Bracket.
 *  4. getSchoolHonorRoll        – Institution & Sponsor Most-Improved Honor Roll aggregator.
 */

const crypto = require('crypto');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const admin = require('firebase-admin');
const { loadTutorProviderConfig, callLLMGeneric } = require('./utils/aiHandler');

const OPENAI_API_KEY = defineSecret('OPENAI_API_KEY');
const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();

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
    temperature: 0.4,
    maxTokens: 2800,
    extraHeaders: tutorCfg.extraHeaders,
  };
}

function getIsoWeekKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function resolveLeagueTier(weeklyXp) {
  if (weeklyXp >= 800) return { tier: 'Akeko Scholar', nextTierXp: null };
  if (weeklyXp >= 500) return { tier: 'Emerald', nextTierXp: 800 };
  if (weeklyXp >= 280) return { tier: 'Gold', nextTierXp: 500 };
  if (weeklyXp >= 120) return { tier: 'Silver', nextTierXp: 280 };
  return { tier: 'Bronze', nextTierXp: 120 };
}

function buildCacheKey(mode, parts) {
  const normalized = [mode, ...parts.map((p) => String(p || '').trim().toLowerCase())].join('|');
  return crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 32);
}

/**
 * 1. generateGamifiedActivity
 */
exports.generateGamifiedActivity = onCall(
  {
    region: 'us-central1',
    timeoutSeconds: 60,
    memory: '512MiB',
    secrets: [OPENAI_API_KEY, GEMINI_API_KEY],
  },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Please sign in to play AI mastery activities.');
    }

    const data = request.data || {};
    const mode = String(data.mode || '').trim();
    const subject = String(data.subject || 'General').trim().slice(0, 80);
    const topic = String(data.topic || 'Core Concepts').trim().slice(0, 120);
    const level = String(data.level || 'SS3').trim().slice(0, 40);
    const examFocusNotes = String(data.examFocusNotes || '').trim().slice(0, 500);
    const targetRole = String(data.targetRole || 'Software Engineer / Analyst').trim().slice(0, 100);
    const questionStyle = String(data.questionStyle || 'behavioral_star').trim();
    const forceRefresh = Boolean(data.forceRefresh);

    if (!['two_truths_trap', 'debug_derivation', 'interview_hot_seat'].includes(mode)) {
      throw new HttpsError('invalid-argument', `Unsupported gamified mode: ${mode}`);
    }

    // Check shared Firestore cache for deterministic topic activities (saves cost!)
    const isCacheable = mode === 'two_truths_trap' || mode === 'debug_derivation';
    const cacheKey = isCacheable
      ? buildCacheKey(mode, [subject, topic, level])
      : null;

    if (isCacheable && !forceRefresh && cacheKey) {
      const cacheSnap = await db.collection('gamification_activity_cache').doc(cacheKey).get().catch(() => null);
      if (cacheSnap && cacheSnap.exists) {
        const cached = cacheSnap.data() || {};
        if (cached.payload) {
          return { ok: true, cached: true, mode, payload: cached.payload };
        }
      }
    }

    const providerCfg = await resolveProvider();
    let systemPrompt = 'You are an expert academic game designer for Akeko+. Return strictly valid JSON only.';
    let userPrompt = '';

    if (mode === 'two_truths_trap') {
      userPrompt = `Create a 5-round "Spot the Exam Trap (2 Truths & 1 Lie)" challenge for a ${level} student.
Subject: ${subject}
Topic: ${topic}
${examFocusNotes ? `Exam Focus / Common Traps Context: ${examFocusNotes}` : ''}

Each round must contain exactly 3 concise, crisp statements: 2 are strictly true textbook facts, and 1 is a realistic, classic exam trap / subtle falsehood (NOT obvious nonsense).
Return STRICT JSON:
{
  "subject": "${subject}",
  "topic": "${topic}",
  "rounds": [
    {
      "id": "r1",
      "prompt": "Which statement is the exam trap?",
      "statements": ["Statement A", "Statement B", "Statement C"],
      "trapIndex": 1,
      "explanation": "Why Statement B is false and the exact correct rule."
    }
  ]
}`;
    } else if (mode === 'debug_derivation') {
      userPrompt = `Create a "Debug the Derivation / Code" mastery challenge for a ${level} student.
Subject: ${subject}
Topic: ${topic}

Design a realistic 5-step mathematical derivation, scientific/chemical mechanism, accounting calculation, OR short Python/SQL solution (choose whichever best fits ${subject}) that contains EXACTLY ONE subtle logical, algebraic, or conceptual error in one of the steps (step index 1 to 4).
Return STRICT JSON:
{
  "title": "Concise title of the problem",
  "problemStatement": "Clear statement of what is being solved or proved",
  "domainType": "math_proof | science_mechanism | code_logic | finance_calc",
  "steps": [
    { "stepNumber": 1, "content": "Step 1 work..." },
    { "stepNumber": 2, "content": "Step 2 work..." },
    { "stepNumber": 3, "content": "Step 3 work..." },
    { "stepNumber": 4, "content": "Step 4 work..." },
    { "stepNumber": 5, "content": "Step 5 conclusion..." }
  ],
  "faultyStepIndex": 2,
  "flawSummary": "Exact explanation of what went wrong in that step",
  "correctedStep": "The exact corrected version of that step"
}`;
    } else if (mode === 'interview_hot_seat') {
      userPrompt = `Generate ONE sharp, realistic 5-Minute Interview Hot-Seat question for a graduate / career candidate.
Target Role / Field: ${targetRole}
Question Style: ${questionStyle === 'technical' ? 'Applied Technical / Case Scenario' : 'Behavioral STAR (Situation, Task, Action, Result)'}
Academic / Career Level: ${level}

Return STRICT JSON:
{
  "role": "${targetRole}",
  "style": "${questionStyle}",
  "question": "Realistic interviewer question (2-3 sentences max)",
  "interviewerHint": "Brief 1-sentence tip on what top candidates highlight",
  "idealPoints": ["Key criterion 1", "Key criterion 2", "Key criterion 3"],
  "timeLimitSeconds": 300
}`;
    }

    const raw = await callLLMGeneric(
      { ...providerCfg, temperature: mode === 'interview_hot_seat' ? 0.65 : 0.3, maxTokens: 2600, jsonMode: true },
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ]
    );

    let payload;
    try {
      payload = cleanAndParseJson(raw);
    } catch (err) {
      throw new HttpsError('internal', `Could not parse AI activity JSON: ${err.message}`);
    }

    if (isCacheable && cacheKey) {
      await db
        .collection('gamification_activity_cache')
        .doc(cacheKey)
        .set({
          mode,
          subject,
          topic,
          level,
          payload,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        })
        .catch(() => {});
    }

    return { ok: true, cached: false, mode, payload };
  }
);

/**
 * 2. evaluateGamifiedResponse
 */
exports.evaluateGamifiedResponse = onCall(
  {
    region: 'us-central1',
    timeoutSeconds: 60,
    memory: '512MiB',
    secrets: [OPENAI_API_KEY, GEMINI_API_KEY],
  },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Please sign in to evaluate your response.');
    }

    const data = request.data || {};
    const mode = String(data.mode || '').trim();
    const level = String(data.level || 'Undergraduate').trim();

    if (!['feynman_teach', 'debug_fix', 'interview_hot_seat'].includes(mode)) {
      throw new HttpsError('invalid-argument', `Unsupported evaluation mode: ${mode}`);
    }

    const providerCfg = await resolveProvider();
    let userPrompt = '';

    if (mode === 'feynman_teach') {
      const subject = String(data.subject || 'General').trim();
      const topic = String(data.topic || '').trim();
      const explanation = String(data.studentExplanation || '').trim().slice(0, 3000);
      if (explanation.length < 15) {
        throw new HttpsError('invalid-argument', 'Please write a fuller explanation (at least 15 characters) before submitting.');
      }

      userPrompt = `You are playing the role of an eager junior student in "Feynman Teach-the-AI Mode", while internally grading like a senior examiner for ${level} (${subject}).
Topic the student is teaching you: "${topic}"

Student's Explanation:
"""
${explanation}
"""

Grade rigorously on:
1. Clarity (0-100): Simple, well-structured, jargon explained cleanly.
2. Accuracy (0-100): Factually and conceptually sound with no misconceptions.
3. Completeness (0-100): Covers essential mechanisms, conditions, or examples expected at ${level}.

Return STRICT JSON:
{
  "clarityScore": 82,
  "accuracyScore": 85,
  "completenessScore": 78,
  "overallScore": 82,
  "feynmanSealEarned": true,
  "juniorReaction": "Warm 2-sentence reaction as the curious junior learner summarizing what clicked.",
  "strengths": ["What the student explained well..."],
  "missingNuances": ["Specific nuance, edge case, or formula left out..."],
  "followUpQuestion": "One sharp follow-up question to push their mastery even deeper."
}`;
    } else if (mode === 'debug_fix') {
      const title = String(data.title || '').trim();
      const steps = Array.isArray(data.steps) ? data.steps : [];
      const faultyStepIndex = Number(data.faultyStepIndex ?? -1);
      const selectedStepIndex = Number(data.selectedStepIndex ?? -1);
      const studentFix = String(data.studentFix || '').trim().slice(0, 1500);
      const flawSummary = String(data.flawSummary || '').trim();
      const correctedStep = String(data.correctedStep || '').trim();

      const stepMatched = selectedStepIndex === faultyStepIndex;

      userPrompt = `Evaluate a ${level} student's debugging answer for "${title}".
Steps shown:
${steps.map((s, i) => `Step ${i + 1}: ${s.content}`).join('\n')}

Actual faulty step: Step ${faultyStepIndex + 1}
Canonical flaw: ${flawSummary}
Canonical fix: ${correctedStep}

Student picked: Step ${selectedStepIndex + 1} (${stepMatched ? 'CORRECT STEP' : 'WRONG STEP'})
Student's fix explanation: "${studentFix}"

Return STRICT JSON:
{
  "stepMatched": ${stepMatched},
  "fixAccuracyScore": 0-100,
  "overallScore": 0-100,
  "passed": true/false,
  "feedback": "Concise 2-3 sentence critique of their diagnosis and fix.",
  "canonicalFix": "${correctedStep.replace(/"/g, '\\"')}"
}`;
    } else if (mode === 'interview_hot_seat') {
      const role = String(data.targetRole || 'Candidate').trim();
      const question = String(data.question || '').trim();
      const answer = String(data.studentAnswer || '').trim().slice(0, 3000);
      if (answer.length < 20) {
        throw new HttpsError('invalid-argument', 'Please provide a fuller interview answer before grading.');
      }

      userPrompt = `You are a hiring panel bar-raiser grading a 5-Minute Interview Hot-Seat answer for a ${role} role.
Question: "${question}"
Candidate Answer:
"""
${answer}
"""

Grade strictly (0-100 each) on:
1. clarityScore: Crisp structure, concise delivery, no rambling.
2. impactScore: Quantified results, concrete actions, ownership ("I" vs vague "we").
3. structureScore: Clear STAR framing or sound technical reasoning & tradeoffs.

Award "skillSealEarned": true ONLY if overallScore >= 85.
Return STRICT JSON:
{
  "clarityScore": 84,
  "impactScore": 76,
  "structureScore": 88,
  "overallScore": 83,
  "skillSealEarned": false,
  "verdict": "Strong Hire / Hire / Needs Polish",
  "whatWorked": ["Strength 1", "Strength 2"],
  "gapsToFix": ["Gap 1", "Gap 2"],
  "upgradedSampleResponse": "A tighter, metric-backed 4-sentence executive upgrade of their answer."
}`;
    }

    const raw = await callLLMGeneric(
      { ...providerCfg, temperature: 0.25, maxTokens: 1800, jsonMode: true },
      [
        { role: 'system', content: 'You are a fair, rigorous academic and career evaluator. Return strictly valid JSON only.' },
        { role: 'user', content: userPrompt },
      ]
    );

    let evaluation;
    try {
      evaluation = cleanAndParseJson(raw);
    } catch (err) {
      throw new HttpsError('internal', `Could not parse AI evaluation: ${err.message}`);
    }

    return { ok: true, mode, evaluation };
  }
);

/**
 * 3. getWeeklyLeagueBoard
 * Safe, opt-in Weekly Leagues scoped by school, sponsor cohort, or education grade bracket.
 */
exports.getWeeklyLeagueBoard = onCall(
  {
    region: 'us-central1',
    timeoutSeconds: 30,
    memory: '256MiB',
  },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Please sign in to view Weekly Leagues.');
    }

    const uid = request.auth.uid;
    const data = request.data || {};
    const requestedScope = String(data.scope || 'grade').trim().toLowerCase(); // 'school' | 'sponsor' | 'grade'
    const weekKey = getIsoWeekKey();

    const userSnap = await db.collection('users').doc(uid).get();
    const userData = userSnap.exists ? userSnap.data() || {} : {};
    const gradeBracket = String(
      userData.currentClass || userData.currentLevel || userData.educationLevel || 'Secondary'
    ).trim();
    const institutionId = String(userData.institutionId || '').trim();
    const sponsorId = String(userData.sponsorId || userData.linkedSponsorId || '').trim();

    let effectiveScope = requestedScope;
    if (effectiveScope === 'school' && !institutionId) effectiveScope = 'grade';
    if (effectiveScope === 'sponsor' && !sponsorId) effectiveScope = 'grade';

    const entriesCol = db.collection('weekly_leagues').doc(weekKey).collection('entries');
    let q = entriesCol.where('optedIn', '==', true);

    if (effectiveScope === 'school' && institutionId) {
      q = q.where('institutionId', '==', institutionId);
    } else if (effectiveScope === 'sponsor' && sponsorId) {
      q = q.where('sponsorId', '==', sponsorId);
    } else {
      q = q.where('gradeBracket', '==', gradeBracket);
    }

    const snap = await q.limit(120).get();
    const list = snap.docs.map((d) => {
      const row = d.data() || {};
      const weeklyXp = Math.max(0, Number(row.weeklyXp || 0));
      return {
        uid: d.id,
        displayName: String(row.displayName || 'Akeko Scholar'),
        gradeBracket: String(row.gradeBracket || gradeBracket),
        weeklyXp,
        streak: Math.max(0, Number(row.streak || 0)),
        level: Math.max(1, Number(row.level || 1)),
        tier: resolveLeagueTier(weeklyXp).tier,
        isCurrentUser: d.id === uid,
      };
    });

    list.sort((a, b) => b.weeklyXp - a.weeklyXp || b.streak - a.streak);

    const ranked = list.map((item, idx) => ({
      ...item,
      rank: idx + 1,
      zone: idx < 5 ? 'promotion' : 'safe',
    }));

    const myEntry = ranked.find((r) => r.uid === uid) || null;
    const tierInfo = resolveLeagueTier(myEntry?.weeklyXp || 0);

    return {
      ok: true,
      weekKey,
      scope: effectiveScope,
      scopeLabel:
        effectiveScope === 'school'
          ? 'My School League'
          : effectiveScope === 'sponsor'
            ? 'My Sponsor Cohort'
            : `${gradeBracket} Grade Bracket`,
      hasSchool: Boolean(institutionId),
      hasSponsor: Boolean(sponsorId),
      myStanding: myEntry,
      myTier: tierInfo.tier,
      nextTierXp: tierInfo.nextTierXp,
      leaderboard: ranked.slice(0, 25),
      totalParticipants: ranked.length,
    };
  }
);

/**
 * 4. getSchoolHonorRoll
 * Aggregates linked students' weekly XP, streaks, and weakness mastery delta
 * for Institution Admins / Teachers / Sponsors to celebrate Most-Improved learners.
 */
exports.getSchoolHonorRoll = onCall(
  {
    region: 'us-central1',
    timeoutSeconds: 30,
    memory: '256MiB',
  },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Authentication required.');
    }

    const callerUid = request.auth.uid;
    const data = request.data || {};
    const institutionId = String(data.institutionId || '').trim();
    const classId = String(data.classId || '').trim();

    if (!institutionId) {
      throw new HttpsError('invalid-argument', 'institutionId is required.');
    }

    // Verify caller belongs to institution or is admin
    const callerSnap = await db.collection('users').doc(callerUid).get();
    const callerData = callerSnap.exists ? callerSnap.data() || {} : {};
    const role = String(callerData.role || '').toLowerCase();
    const isAllowed =
      role === 'admin' ||
      callerData.institutionId === institutionId ||
      callerUid === institutionId;
    if (!isAllowed) {
      throw new HttpsError('permission-denied', 'Not authorized to view this institution honor roll.');
    }

    const membersSnap = await db
      .collection('institutions')
      .doc(institutionId)
      .collection('members')
      .where('role', '==', 'student')
      .limit(120)
      .get();

    const students = membersSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() || {}) }))
      .filter((s) => s.status !== 'removed' && s.status !== 'paused')
      .filter((s) => !classId || s.classId === classId);

    const weekKey = getIsoWeekKey();
    const honorEntries = await Promise.all(
      students.slice(0, 60).map(async (st) => {
        const stUid = String(st.uid || st.studentUid || st.id);
        const [gamSnap, weekSnap, weakSnap] = await Promise.all([
          db.doc(`users/${stUid}/gamification/profile`).get().catch(() => null),
          db.doc(`weekly_leagues/${weekKey}/entries/${stUid}`).get().catch(() => null),
          db.collection(`users/${stUid}/weakness_progress`).limit(25).get().catch(() => null),
        ]);

        const gam = gamSnap && gamSnap.exists ? gamSnap.data() || {} : {};
        const week = weekSnap && weekSnap.exists ? weekSnap.data() || {} : {};
        let positiveDeltaSum = 0;
        let masteredCount = 0;

        if (weakSnap && !weakSnap.empty) {
          weakSnap.forEach((wd) => {
            const w = wd.data() || {};
            if (w.classification === 'strength' || w.status === 'mastered') {
              masteredCount += 1;
            }
            if (Array.isArray(w.history) && w.history.length >= 2) {
              const first = Number(w.history[0]?.scorePercent || 0);
              const last = Number(w.history[w.history.length - 1]?.scorePercent || 0);
              if (last > first) positiveDeltaSum += last - first;
            }
          });
        }

        const totalXp = Number(gam.xp || 0);
        const weeklyXp = Number(week.weeklyXp || gam.dailyXp || 0);
        const streak = Number(gam.currentStreak || 0);
        const improvementScore = Math.round(positiveDeltaSum * 1.5 + masteredCount * 20 + weeklyXp * 0.5 + streak * 8);

        return {
          uid: stUid,
          fullName: String(st.fullName || st.name || 'Student'),
          className: String(st.className || st.level || 'General'),
          totalXp,
          weeklyXp,
          streak,
          masteredTopics: masteredCount,
          weaknessGainPoints: Math.round(positiveDeltaSum),
          improvementScore,
          tier: resolveLeagueTier(weeklyXp).tier,
        };
      })
    );

    const mostImproved = [...honorEntries]
      .sort((a, b) => b.improvementScore - a.improvementScore || b.weeklyXp - a.weeklyXp)
      .slice(0, 10);

    const topXp = [...honorEntries]
      .sort((a, b) => b.weeklyXp - a.weeklyXp || b.totalXp - a.totalXp)
      .slice(0, 10);

    return {
      ok: true,
      weekKey,
      totalEvaluated: honorEntries.length,
      mostImproved,
      topXp,
    };
  }
);
