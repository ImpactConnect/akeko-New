const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const admin = require("firebase-admin");
const { callLLMProvider, loadTutorProviderConfig } = require("./utils/aiHandler");

if (!admin.apps.length) {
  admin.initializeApp();
}

/**
 * AI Mock Interview Coach — supports:
 * - action: "start" (opens panel & asks Q1)
 * - action: "answer" (gives crisp coaching tip + next probing question)
 * - action: "evaluate" (returns structured 0-100 rubric JSON)
 */
exports.runMockInterviewTurn = onCall(
  { region: "us-central1", memory: "512MiB", timeoutSeconds: 60 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in required to use the AI Mock Interview Coach.");
    }

    const {
      interviewType = "Graduate Trainee",
      roleOrProgram = "Software Engineering / Analyst",
      difficulty = "Standard",
      action = "start",
      history = [],
      candidateAnswer = "",
      candidateContext = "",
    } = request.data || {};

    const modelCfg = await loadTutorProviderConfig();

    const safeHistory = Array.isArray(history)
      ? history
          .slice(-14)
          .map((m) => ({
            role: m?.role === "user" ? "user" : "assistant",
            content: String(m?.content || "").slice(0, 2000),
          }))
          .filter((m) => m.content)
      : [];

    if (action === "evaluate") {
      const transcript = safeHistory
        .map((m) => `${m.role === "user" ? "CANDIDATE" : "INTERVIEWER"}: ${m.content}`)
        .join("\n\n");

      const evalPrompt = `You are a senior interview panelist evaluating a ${interviewType} mock interview for "${roleOrProgram}" (${difficulty} difficulty).

Transcript:
${transcript}

Return ONLY valid JSON (no markdown fences) with this exact shape:
{
  "overallScore": 78,
  "communicationScore": 80,
  "clarityScore": 76,
  "domainScore": 79,
  "verdict": "Strong Hire / Competitive Shortlist",
  "strengths": ["...", "..."],
  "improvements": ["...", "..."],
  "modelAnswerTips": ["...", "..."]
}`;

      const raw = await callLLMProvider(modelCfg, [{ role: "user", content: evalPrompt }]);
      let evaluation = null;
      try {
        const match = String(raw || "").match(/\{[\s\S]*\}/);
        if (match) {
          evaluation = JSON.parse(match[0]);
        }
      } catch {
        evaluation = null;
      }

      if (!evaluation) {
        evaluation = {
          overallScore: 72,
          communicationScore: 74,
          clarityScore: 72,
          domainScore: 70,
          verdict: "Solid Attempt — Refine STAR Structure",
          strengths: [
            "Engaged thoughtfully with the panel questions.",
            "Showed relevant interest in the target role/program.",
          ],
          improvements: [
            "Quantify outcomes using concrete metrics (STAR method: Situation, Task, Action, Result).",
            "Keep answers tightly structured under 90 seconds.",
          ],
          modelAnswerTips: [
            "Lead with a 1-sentence headline answer before expanding with one specific example.",
          ],
        };
      }

      return { ok: true, evaluation };
    }

    const systemPrompt = `You are an expert, realistic, encouraging Akeko+ Interview Panelist conducting a ${interviewType} mock interview for "${roleOrProgram}" (Difficulty: ${difficulty}).
${candidateContext ? `Candidate profile context: ${String(candidateContext).slice(0, 500)}` : ""}
Rules:
- Ask ONE focused, realistic question at a time.
- When responding to an answer, briefly acknowledge what was strong and give 1 concrete coaching tip (max 2 sentences), then immediately ask the next question.
- Use STAR behavioral probes for leadership/scholarship interviews and clear practical problem-solving questions for technical interviews.
- Keep responses concise (under 140 words) so they sound natural when read aloud via voice.`;

    const messages = [{ role: "system", content: systemPrompt }, ...safeHistory];

    if (action === "start") {
      messages.push({
        role: "user",
        content: `Please welcome me briefly to this ${interviewType} interview for ${roleOrProgram} and ask Question 1.`,
      });
    } else {
      const answer = String(candidateAnswer || "").trim();
      if (!answer) {
        throw new HttpsError("invalid-argument", "Candidate answer is required.");
      }
      messages.push({ role: "user", content: answer });
    }

    const reply = await callLLMProvider(modelCfg, messages);
    return {
      ok: true,
      reply: String(reply || "").trim(),
    };
  }
);

async function computeParentWeeklyDigest(db, parentUid, parentName = "Parent") {
  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const weekId = `${now.getUTCFullYear()}-W${String(
    Math.ceil(
      ((now.getTime() - Date.UTC(now.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7
    )
  ).padStart(2, "0")}`;

  const linksSnap = await db
    .collection("parent_child_links")
    .where("parentUid", "==", parentUid)
    .get();

  const activeLinks = linksSnap.docs
    .map((d) => d.data())
    .filter((l) => l.status === "active");

  const childrenSummaries = [];

  for (const link of activeLinks) {
    const childUid = link.childUid;
    const [userSnap, examsSnap, tasksSnap, goalsSnap] = await Promise.all([
      db.collection("users").doc(childUid).get(),
      db
        .collection("exam_prep")
        .doc("sessions")
        .collection("items")
        .where("user_id", "==", childUid)
        .limit(40)
        .get(),
      db.collection("study_tasks").where("userId", "==", childUid).limit(80).get(),
      db.collection("studyGoals").where("userId", "==", childUid).limit(10).get(),
    ]);

    const u = userSnap.data() || {};
    const childName = String(u.fullName || u.displayName || link.childName || "Student");
    let mocksThisWeek = 0;
    let pctSum = 0;
    let scoredCount = 0;
    const subMap = new Map();

    examsSnap.docs.forEach((d) => {
      const ex = d.data();
      const dt = ex.last_updated?.toDate
        ? ex.last_updated.toDate()
        : ex.created_at?.toDate
          ? ex.created_at.toDate()
          : null;
      if (String(ex.status || "") === "completed" && dt && dt >= weekAgo) {
        mocksThisWeek += 1;
        if (typeof ex.score === "number" && typeof ex.total === "number" && ex.total > 0) {
          const pct = Math.round((ex.score / ex.total) * 100);
          pctSum += pct;
          scoredCount += 1;
          const sub = String(ex.subject || "General");
          const prev = subMap.get(sub) || { sum: 0, count: 0 };
          subMap.set(sub, { sum: prev.sum + pct, count: prev.count + 1 });
        }
      }
    });

    let tasksThisWeek = 0;
    tasksSnap.docs.forEach((d) => {
      const t = d.data();
      const dt = t.completedAt?.toDate ? t.completedAt.toDate() : null;
      if (String(t.status || "") === "completed" && dt && dt >= weekAgo) {
        tasksThisWeek += 1;
      }
    });

    const activeGoals = goalsSnap.docs.filter((d) => d.data()?.status === "active").length;
    const avgPercent = scoredCount > 0 ? Math.round(pctSum / scoredCount) : null;

    let focusSubject = null;
    let lowestPct = 101;
    subMap.forEach((v, sub) => {
      const avg = Math.round(v.sum / v.count);
      if (avg < lowestPct) {
        lowestPct = avg;
        focusSubject = `${sub} (${avg}%)`;
      }
    });

    childrenSummaries.push({
      childUid,
      childName,
      classLabel: String(u.currentClass || u.currentLevel || u.educationLevel || "Student"),
      mocksThisWeek,
      avgPercent,
      tasksThisWeek,
      activeGoals,
      focusSubject,
      aiCreditsRemaining: Number(u.ai_credits || 0),
    });
  }

  const lines = [
    `*Akeko+ Weekly Family Study Digest (${weekId})*`,
    `Hello ${parentName}, here is your children's academic summary for the past 7 days:`,
    "",
  ];

  if (childrenSummaries.length === 0) {
    lines.push("No active linked children found yet.");
  } else {
    childrenSummaries.forEach((c) => {
      lines.push(`*${c.childName}* (${c.classLabel})`);
      lines.push(
        `• CBT Mocks Completed: ${c.mocksThisWeek}${c.avgPercent !== null ? ` (Avg: ${c.avgPercent}%)` : ""}`
      );
      lines.push(`• Study Tasks Completed: ${c.tasksThisWeek} | Active Goals: ${c.activeGoals}`);
      if (c.focusSubject) {
        lines.push(`• Recommended Revision Focus: ${c.focusSubject}`);
      }
      lines.push(`• AI Credits Balance: ${c.aiCreditsRemaining}`);
      lines.push("");
    });
  }

  lines.push("Open your Parent Portal on Akeko+ to assign next week's study goals.");
  const whatsappText = lines.join("\n");

  const digestPayload = {
    weekId,
    generatedAtIso: now.toISOString(),
    childrenCount: childrenSummaries.length,
    children: childrenSummaries,
    whatsappText,
  };

  await db
    .collection("users")
    .doc(parentUid)
    .collection("weekly_digests")
    .doc(weekId)
    .set(
      {
        ...digestPayload,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

  return digestPayload;
}

/**
 * On-demand Weekly Parent Digest callable from `/parent`.
 */
exports.generateParentWeeklyDigest = onCall(
  { region: "us-central1", timeoutSeconds: 60 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in required.");
    }
    const db = admin.firestore();
    const parentUid = request.auth.uid;
    const parentSnap = await db.collection("users").doc(parentUid).get();
    const parentData = parentSnap.data() || {};
    const digest = await computeParentWeeklyDigest(
      db,
      parentUid,
      String(parentData.fullName || parentData.displayName || "Parent")
    );
    return { ok: true, digest };
  }
);

/**
 * Automated Sunday Evening Weekly Parent Digest (18:00 WAT / Africa/Lagos).
 */
exports.sendScheduledWeeklyParentDigest = onSchedule(
  {
    schedule: "0 18 * * 0",
    timeZone: "Africa/Lagos",
    region: "us-central1",
    timeoutSeconds: 180,
  },
  async () => {
    const db = admin.firestore();
    const linksSnap = await db
      .collection("parent_child_links")
      .where("status", "==", "active")
      .get();

    const parentMap = new Map();
    linksSnap.docs.forEach((d) => {
      const data = d.data();
      if (data.parentUid && !parentMap.has(data.parentUid)) {
        parentMap.set(data.parentUid, data.parentName || "Parent");
      }
    });

    for (const [parentUid, parentName] of parentMap.entries()) {
      try {
        const digest = await computeParentWeeklyDigest(db, parentUid, parentName);
        await db.collection("notifications").add({
          userId: parentUid,
          title: `Weekly Family Study Digest (${digest.weekId})`,
          body: `Your 7-day CBT readiness and study consistency summary for ${digest.childrenCount} child${digest.childrenCount === 1 ? "" : "ren"} is ready.`,
          type: "weekly_parent_digest",
          read: false,
          route: "/parent",
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      } catch (err) {
        console.error(`Failed weekly digest for parent ${parentUid}:`, err);
      }
    }
  }
);
