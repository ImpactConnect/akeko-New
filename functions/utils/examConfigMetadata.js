/**
 * examConfigMetadata.js
 * Maintains lightweight per-subject metadata (`subjectMeta`) and segment routing
 * (`targetSegments`, `isActive`) on `exam_config/{examType}` so year listing,
 * subject availability checks, and admin year-cards execute in O(1) Firestore reads.
 */

const admin = require('firebase-admin');

const JSS_BOARDS = ['BECE', 'JSCE', 'JUNIOR'];
const HIGHER_ED_BOARDS = [
  'UNIVERSITY',
  'POSTGRADUATE',
  'IELTS',
  'GRE',
  'GMAT',
  'ICAN',
  'PROFESSIONAL',
];
const SS_BOARDS = ['JAMB', 'WAEC', 'NECO', 'POST-UTME', 'GCE', 'NABTEB', 'IJMB', 'JUPEB'];

function inferTargetSegments(examType) {
  const up = String(examType || '').trim().toUpperCase();
  if (!up) return ['ss'];
  if (JSS_BOARDS.some((b) => up === b || up.includes(b))) return ['jss'];
  if (HIGHER_ED_BOARDS.some((b) => up === b || up.includes(b))) return ['higher_ed'];
  if (SS_BOARDS.some((b) => up === b || up.includes(b))) return ['ss'];
  // Custom admin-created exam boards default to visible across segments unless restricted
  return ['jss', 'ss', 'higher_ed'];
}

function isReservedPastQuestionDocId(docId) {
  const id = String(docId || '');
  return !id || id === 'passages' || id === 'stimuli' || id.startsWith('_');
}

/**
 * Scans `past_questions/{examType}/{subject}` once and atomically updates
 * `exam_config/{examType}.subjectMeta.{subject}` + ensures `subject` is registered.
 */
async function syncSubjectMetadata(db, examType, subject, options = {}) {
  const cleanExam = String(examType || '').trim();
  const cleanSubject = String(subject || '').trim();
  if (!cleanExam || !cleanSubject) {
    return { years: [], mcqCount: 0, theoryCount: 0, totalCount: 0 };
  }

  const colRef = db.collection('past_questions').doc(cleanExam).collection(cleanSubject);
  const snapshot = await colRef.get();

  const yearsSet = new Set();
  const yearCounts = {};
  const theoryYearCounts = {};
  let mcqCount = 0;
  let theoryCount = 0;
  let chainedCount = 0;
  let diagramCount = 0;

  for (const doc of snapshot.docs) {
    if (isReservedPastQuestionDocId(doc.id)) continue;
    const data = doc.data() || {};
    const hasQuestion =
      Boolean(String(data.question_text || data.question || '').trim()) ||
      (Array.isArray(data.sub_questions) && data.sub_questions.length > 0);
    if (!hasQuestion) continue;

    const rawType = String(data.type || '').trim().toLowerCase();
    const opts = Array.isArray(data.options) ? data.options : [];
    const isTheory = rawType === 'theory' || rawType === 'essay' || (rawType !== 'mcq' && opts.length === 0);
    if (isTheory) {
      theoryCount += 1;
    } else {
      mcqCount += 1;
    }

    if (data.year !== undefined && data.year !== null && String(data.year).trim() !== '') {
      const yk = String(data.year).trim();
      yearsSet.add(yk);
      yearCounts[yk] = (yearCounts[yk] || 0) + 1;
      if (isTheory) {
        theoryYearCounts[yk] = (theoryYearCounts[yk] || 0) + 1;
      }
    }

    if (data.stimulus_id || data.passage_id) chainedCount += 1;
    if (data.media_url || data.image_url || data.imageUrl) diagramCount += 1;
  }

  const sortYearsDesc = (arr) =>
    arr.sort((a, b) => {
      const na = parseInt(a, 10);
      const nb = parseInt(b, 10);
      if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return nb - na;
      return b.localeCompare(a);
    });

  const years = sortYearsDesc(Array.from(yearsSet));
  const theoryYears = sortYearsDesc(Object.keys(theoryYearCounts));

  const totalCount = mcqCount + theoryCount;
  const metaEntry = {
    years,
    yearCounts,
    theoryYears,
    theoryYearCounts,
    mcqCount,
    theoryCount,
    totalCount,
    chainedCount,
    diagramCount,
    updatedAtMs: Date.now(),
  };

  const cfgRef = db.collection('exam_config').doc(cleanExam);
  const existingSnap = await cfgRef.get().catch(() => null);
  const existingData = existingSnap && existingSnap.exists ? existingSnap.data() || {} : {};
  const existingSubjects = Array.isArray(existingData.subjects)
    ? existingData.subjects.map((s) => String(s).trim()).filter(Boolean)
    : [];

  const nextSubjectsSet = new Set(existingSubjects);
  if (options.removeSubjectIfEmpty && totalCount === 0) {
    if (options.forceRemoveSubject) {
      nextSubjectsSet.delete(cleanSubject);
    }
  } else if (options.ensureSubjectListed !== false) {
    nextSubjectsSet.add(cleanSubject);
  }

  const nextSubjectMeta = {
    ...(existingData.subjectMeta && typeof existingData.subjectMeta === 'object'
      ? existingData.subjectMeta
      : {}),
  };

  if (options.forceRemoveSubject) {
    delete nextSubjectMeta[cleanSubject];
  } else {
    nextSubjectMeta[cleanSubject] = metaEntry;
  }

  const targetSegments =
    Array.isArray(existingData.targetSegments) && existingData.targetSegments.length > 0
      ? existingData.targetSegments
      : inferTargetSegments(cleanExam);

  const nextDoc = {
    subjects: Array.from(nextSubjectsSet).sort(),
    subjectMeta: nextSubjectMeta,
    targetSegments,
    isActive: existingData.isActive !== false,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  };
  // `update()` REPLACES the subjectMeta map (a merge-set would deep-merge and
  // resurrect deleted subjects / stale yearCounts keys).
  if (existingSnap && existingSnap.exists) {
    await cfgRef.update(nextDoc);
  } else {
    await cfgRef.set(nextDoc, { merge: true });
  }

  return metaEntry;
}

/**
 * Applies an incremental count change to `subjectMeta[subject]` without rescanning
 * the whole collection. Falls back to a full sync when the cached entry is missing
 * or predates `yearCounts`.
 * deltas: [{ year, isTheory, chained, diagram, sign: 1 | -1 }]
 */
async function applySubjectMetaDelta(db, examType, subject, deltas = []) {
  const cleanExam = String(examType || '').trim();
  const cleanSubject = String(subject || '').trim();
  const cfgRef = db.collection('exam_config').doc(cleanExam);
  const snap = await cfgRef.get().catch(() => null);
  const cached =
    snap && snap.exists ? ((snap.data() || {}).subjectMeta || {})[cleanSubject] : null;
  if (!cached || !cached.yearCounts || typeof cached.yearCounts !== 'object') {
    return syncSubjectMetadata(db, cleanExam, cleanSubject, { ensureSubjectListed: true });
  }

  const next = {
    ...cached,
    yearCounts: { ...cached.yearCounts },
    theoryYearCounts: {
      ...(cached.theoryYearCounts && typeof cached.theoryYearCounts === 'object'
        ? cached.theoryYearCounts
        : {}),
    },
    mcqCount: cached.mcqCount || 0,
    theoryCount: cached.theoryCount || 0,
    chainedCount: cached.chainedCount || 0,
    diagramCount: cached.diagramCount || 0,
  };
  for (const d of deltas) {
    const sign = d.sign < 0 ? -1 : 1;
    const yk = String(d.year || '').trim();
    if (yk) next.yearCounts[yk] = Math.max(0, (next.yearCounts[yk] || 0) + sign);
    if (d.isTheory) {
      next.theoryCount = Math.max(0, next.theoryCount + sign);
      if (yk) next.theoryYearCounts[yk] = Math.max(0, (next.theoryYearCounts[yk] || 0) + sign);
    } else {
      next.mcqCount = Math.max(0, next.mcqCount + sign);
    }
    if (d.chained) next.chainedCount = Math.max(0, next.chainedCount + sign);
    if (d.diagram) next.diagramCount = Math.max(0, next.diagramCount + sign);
  }
  for (const k of Object.keys(next.yearCounts)) {
    if (!next.yearCounts[k]) delete next.yearCounts[k];
  }
  for (const k of Object.keys(next.theoryYearCounts)) {
    if (!next.theoryYearCounts[k]) delete next.theoryYearCounts[k];
  }
  const sortYears = (arr) =>
    arr.sort((a, b) => {
      const na = parseInt(a, 10);
      const nb = parseInt(b, 10);
      if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return nb - na;
      return b.localeCompare(a);
    });
  next.years = sortYears(Object.keys(next.yearCounts));
  next.theoryYears = sortYears(Object.keys(next.theoryYearCounts));
  next.totalCount = next.mcqCount + next.theoryCount;
  next.updatedAtMs = Date.now();

  const fullMeta = { ...((snap.data() || {}).subjectMeta || {}), [cleanSubject]: next };
  await cfgRef.update({
    subjectMeta: fullMeta,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });
  return next;
}

/**
 * Reads `subjectMeta[subject]` in 1 Firestore doc read; if missing, performs
 * a one-time sync + backfill onto `exam_config/{examType}`.
 */
async function getOrSyncSubjectMetadata(db, examType, subject) {
  const cleanExam = String(examType || '').trim();
  const cleanSubject = String(subject || '').trim();
  if (!cleanExam || !cleanSubject) {
    return { years: [], mcqCount: 0, theoryCount: 0, totalCount: 0 };
  }

  const cfgSnap = await db.collection('exam_config').doc(cleanExam).get().catch(() => null);
  if (cfgSnap && cfgSnap.exists) {
    const data = cfgSnap.data() || {};
    const cached = data.subjectMeta && data.subjectMeta[cleanSubject];
    if (
      cached &&
      Array.isArray(cached.years) &&
      ((cached.theoryCount || 0) === 0 || Array.isArray(cached.theoryYears))
    ) {
      return {
        ...cached,
        theoryYears: Array.isArray(cached.theoryYears) ? cached.theoryYears : [],
      };
    }
  }

  return syncSubjectMetadata(db, cleanExam, cleanSubject, { ensureSubjectListed: false });
}

module.exports = {
  inferTargetSegments,
  isReservedPastQuestionDocId,
  syncSubjectMetadata,
  applySubjectMetaDelta,
  getOrSyncSubjectMetadata,
};
