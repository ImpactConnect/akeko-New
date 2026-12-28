const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const admin = require("firebase-admin");
const { callLLMProvider, loadTutorProviderConfig } = require("./utils/aiHandler");

const OPENAI_API_KEY = defineSecret("OPENAI_API_KEY");
const GEMINI_API_KEY = defineSecret("GEMINI_API_KEY");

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
  { region: "us-central1", memory: "512MiB", timeoutSeconds: 60, secrets: [OPENAI_API_KEY, GEMINI_API_KEY] },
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

/**
 * Generates an executive AI Student Progress Report (Weekly 7d or Monthly 30d)
 * synthesizing live telemetry across Exam Prep, AI Tutor, Study Planner, Study Groups,
 * Career Advisor, CGPA, Resume Studio, Mock Interviews, and Applications.
 */
exports.generateStudentProgressReport = onCall(
  { region: "us-central1", memory: "512MiB", timeoutSeconds: 60, secrets: [OPENAI_API_KEY, GEMINI_API_KEY] },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in required to generate your progress report.");
    }

    const uid = request.auth.uid;
    const {
      periodDays = 7,
      segment = "ss",
      studentName = "Scholar",
      stageLabel = "Secondary",
      metrics = {},
    } = request.data || {};

    const safePeriod = periodDays === 30 ? 30 : 7;
    const periodWord = safePeriod === 30 ? "Monthly (30-Day)" : "Weekly (7-Day)";
    const modelCfg = await loadTutorProviderConfig();

    const m = {
      studyMinutes: Number(metrics.studyMinutes || 0),
      dailyStudyGoalMins: Number(metrics.dailyStudyGoalMins || 30),
      tasksCompleted: Number(metrics.tasksCompleted || 0),
      overdueTasks: Number(metrics.overdueTasks || 0),
      activeDays: Number(metrics.activeDays || 0),
      currentStreak: Number(metrics.currentStreak || 0),
      examsCompleted: Number(metrics.examsCompleted || 0),
      examAveragePercent:
        typeof metrics.examAveragePercent === "number" ? metrics.examAveragePercent : null,
      examTrendDelta: typeof metrics.examTrendDelta === "number" ? metrics.examTrendDelta : null,
      tutorSessionsCount: Number(metrics.tutorSessionsCount || 0),
      syllabusPercent:
        typeof metrics.syllabusPercent === "number" ? metrics.syllabusPercent : null,
      mistakeVaultCount: Number(metrics.mistakeVaultCount || 0),
      groupCbtsCompleted: Number(metrics.groupCbtsCompleted || 0),
      topStrengths: Array.isArray(metrics.topStrengths)
        ? metrics.topStrengths.slice(0, 5).map(String)
        : [],
      topWeaknesses: Array.isArray(metrics.topWeaknesses)
        ? metrics.topWeaknesses.slice(0, 5).map(String)
        : [],
      careerMatchTitle: metrics.careerMatchTitle ? String(metrics.careerMatchTitle) : null,
      cgpaSummary: metrics.cgpaSummary ? String(metrics.cgpaSummary) : null,
      atsScore: typeof metrics.atsScore === "number" ? metrics.atsScore : null,
      interviewScore: typeof metrics.interviewScore === "number" ? metrics.interviewScore : null,
      activeApplications: Number(metrics.activeApplications || 0),
    };

    const prompt = `You are Akeko+'s Lead Academic & Career Success Coach writing an encouraging, data-backed ${periodWord} Progress Report for ${studentName} (${stageLabel}, segment: ${segment}).

LIVE TELEMETRY (use ONLY these exact numbers — never invent scores):
- Focused Study Minutes: ${m.studyMinutes} mins (Daily goal: ${m.dailyStudyGoalMins} mins, Active days: ${m.activeDays}/${safePeriod}, Current streak: ${m.currentStreak} days)
- Study Planner Tasks Completed: ${m.tasksCompleted} (Overdue: ${m.overdueTasks})
- CBT Exams Completed: ${m.examsCompleted}, Average Accuracy: ${m.examAveragePercent !== null ? `${m.examAveragePercent}%` : "No exams yet"}${m.examTrendDelta !== null ? ` (Trend: ${m.examTrendDelta > 0 ? "+" : ""}${m.examTrendDelta}%)` : ""}
- AI Tutor Sessions: ${m.tutorSessionsCount}, Syllabus Coverage: ${m.syllabusPercent !== null ? `${m.syllabusPercent}%` : "Not started"}
- Mistake Vault Unreviewed: ${m.mistakeVaultCount}
- Study Group Timed CBTs Completed: ${m.groupCbtsCompleted}
- Top Strengths: ${m.topStrengths.join(", ") || "Building baseline"}
- Priority Weaknesses: ${m.topWeaknesses.join(", ") || "None flagged yet"}
- Career Match: ${m.careerMatchTitle || "Assessment not yet taken"}
- Higher-Ed / Career Extras: CGPA=${m.cgpaSummary || "N/A"}, Resume ATS=${m.atsScore !== null ? `${m.atsScore}/100` : "N/A"}, Mock Interview=${m.interviewScore !== null ? `${m.interviewScore}/100` : "N/A"}, Active Applications=${m.activeApplications}

Tone guidelines by segment:
- jss: Warm, encouraging, curiosity-building, clear for both student and parent.
- ss: Focused on WAEC/JAMB score growth, weak-topic remediation, and university readiness.
- undergraduate: Focused on CGPA protection, semester course mastery, specialization, and SIWES/scholarships.
- graduate: Executive, focused on ATS resume impact, interview sharpness, applications, and certification momentum.

Return ONLY valid JSON (no markdown fences) with this exact shape:
{
  "headline": "Short 6-10 word performance headline",
  "readinessVerdict": "e.g. Strong Upward Momentum / Needs Targeted Focus / Fresh Launch",
  "executiveSummary": "2-3 crisp sentences summarizing real progress across all tools used.",
  "keyWins": ["Concrete win 1", "Concrete win 2", "Concrete win 3"],
  "priorityFocusAreas": ["Specific actionable improvement 1", "Specific actionable improvement 2"],
  "nextWeekPlan": ["Step 1 for next 7 days", "Step 2 for next 7 days", "Step 3 for next 7 days"],
  "parentOrMentorNote": "1-2 sentences tailored for a parent, sponsor, or mentor reviewing this report."
}`;

    let report = null;
    try {
      const raw = await callLLMProvider(modelCfg, [
        { role: "system", content: "You output strict JSON only with no markdown fences." },
        { role: "user", content: prompt },
      ]);
      const cleaned = String(raw || "")
        .replace(/```json/gi, "")
        .replace(/```/g, "")
        .trim();
      const parsed = JSON.parse(cleaned);
      report = {
        headline: String(parsed.headline || `${periodWord} Learning Progress Summary`),
        readinessVerdict: String(parsed.readinessVerdict || "Active Progress"),
        executiveSummary: String(parsed.executiveSummary || ""),
        keyWins: Array.isArray(parsed.keyWins) ? parsed.keyWins.slice(0, 4).map(String) : [],
        priorityFocusAreas: Array.isArray(parsed.priorityFocusAreas)
          ? parsed.priorityFocusAreas.slice(0, 4).map(String)
          : [],
        nextWeekPlan: Array.isArray(parsed.nextWeekPlan)
          ? parsed.nextWeekPlan.slice(0, 4).map(String)
          : [],
        parentOrMentorNote: String(parsed.parentOrMentorNote || ""),
        generatedAtIso: new Date().toISOString(),
      };
    } catch (err) {
      console.warn("generateStudentProgressReport LLM fallback:", err?.message || err);
      report = {
        headline: `${periodWord} Progress Snapshot for ${studentName}`,
        readinessVerdict:
          m.examAveragePercent !== null && m.examAveragePercent >= 70
            ? "Strong Momentum"
            : m.activeDays >= 3
              ? "Building Consistency"
              : "Ready to Accelerate",
        executiveSummary: `Over the last ${safePeriod} days, ${studentName} logged ${m.studyMinutes} focused study minutes across ${m.activeDays} active day(s), completed ${m.tasksCompleted} study task(s), and finished ${m.examsCompleted} CBT mock(s)${m.examAveragePercent !== null ? ` with an average accuracy of ${m.examAveragePercent}%` : ""}.`,
        keyWins: [
          `Maintained a ${m.currentStreak}-day study streak across Akeko+.`,
          m.topStrengths.length > 0
            ? `Demonstrated solid mastery in ${m.topStrengths.slice(0, 2).join(" & ")}.`
            : `Completed ${m.tutorSessionsCount} interactive AI Tutor session(s).`,
          m.careerMatchTitle
            ? `Aligned study effort toward top career match: ${m.careerMatchTitle}.`
            : `Completed ${m.groupCbtsCompleted} Study Group timed CBT test(s).`,
        ],
        priorityFocusAreas: [
          m.topWeaknesses.length > 0
            ? `Target weak topics first: ${m.topWeaknesses.slice(0, 2).join(", ")}.`
            : "Complete at least 2 timed CBT practice mocks to unlock weakness radar insights.",
          m.overdueTasks > 0
            ? `Rebalance ${m.overdueTasks} overdue Study Planner task(s) to restore daily rhythm.`
            : m.mistakeVaultCount > 0
              ? `Review ${m.mistakeVaultCount} saved Mistake Vault question(s) to convert misses into marks.`
              : `Aim for ${m.dailyStudyGoalMins} focused study minutes daily.`,
        ],
        nextWeekPlan: [
          `Hit ${m.dailyStudyGoalMins} minutes/day in Study Planner for at least 5 days.`,
          m.topWeaknesses[0]
            ? `Run a 15-minute AI Tutor review + weakness drill on ${m.topWeaknesses[0]}.`
            : "Complete one timed CBT or AI Tutor syllabus topic checkpoint.",
          m.careerMatchTitle
            ? `Advance one roadmap milestone under ${m.careerMatchTitle}.`
            : "Complete your Career Advisor blueprint to lock in subject/skill priorities.",
        ],
        parentOrMentorNote: `${studentName} was active ${m.activeDays} out of the last ${safePeriod} days${m.examAveragePercent !== null ? ` with a ${m.examAveragePercent}% CBT average` : ""}. Consistent short daily blocks and reviewing flagged weak topics will yield the fastest gains next week.`,
        generatedAtIso: new Date().toISOString(),
      };
    }

    try {
      const db = admin.firestore();
      await db
        .collection("users")
        .doc(uid)
        .collection("progress_reports")
        .doc(`${safePeriod}d_latest`)
        .set(
          {
            periodDays: safePeriod,
            segment,
            metrics: m,
            report,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
    } catch (persistErr) {
      console.warn("Could not persist student progress report:", persistErr?.message || persistErr);
    }

    return { ok: true, report };
  }
);
