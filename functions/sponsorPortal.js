/**
 * Akeko+ Sponsor Impact & Beneficiary Oversight Portal Engine (Gen 2 Callables)
 *
 * - getSponsorImpactDashboard : O(1) beneficiary resolution via `sponsor_codes/{code}/redemptions`,
 *                               cohort CBT readiness, utilization, and active status.
 * - broadcastSponsorMessage   : Sends in-app announcements/nudges to all or selected beneficiaries.
 */

const { onCall, HttpsError } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");

if (!admin.apps.length) {
  admin.initializeApp();
}

async function resolveSponsorCodes(db, uid) {
  const [bySponsorId, userSnap] = await Promise.all([
    db.collection("sponsor_codes").where("sponsorId", "==", uid).limit(50).get(),
    db.collection("users").doc(uid).get(),
  ]);
  const userData = userSnap.exists ? userSnap.data() || {} : {};
  const role = String(userData.role || "").toLowerCase();
  const isAllowed = role === "sponsor" || Boolean(userData.isSponsor) || role === "admin" || role === "super_admin";
  if (!isAllowed) {
    throw new HttpsError("permission-denied", "Only Sponsor accounts can access the Sponsor Impact Portal.");
  }

  const codeDocs = [...bySponsorId.docs];
  const seen = new Set(codeDocs.map((d) => d.id));

  // Also check `assignedSponsorCodes` array on user profile if Admin linked codes manually
  const assigned = Array.isArray(userData.assignedSponsorCodes)
    ? userData.assignedSponsorCodes.map((c) => String(c).trim().toUpperCase()).filter(Boolean)
    : [];
  for (const c of assigned) {
    if (seen.has(c)) continue;
    const snap = await db.collection("sponsor_codes").doc(c).get();
    if (snap.exists) {
      codeDocs.push(snap);
      seen.add(c);
    }
  }

  return { codeDocs, userData };
}

exports.getSponsorImpactDashboard = onCall(
  { region: "us-central1", timeoutSeconds: 60, memory: "512MiB" },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in required.");
    }

    const db = admin.firestore();
    const uid = request.auth.uid;
    const { codeDocs } = await resolveSponsorCodes(db, uid);

    const codes = [];
    const beneficiaryMap = new Map();

    await Promise.all(
      codeDocs.map(async (cDoc) => {
        const c = cDoc.data() || {};
        const codeId = cDoc.id;
        codes.push({
          code: codeId,
          sponsorName: String(c.sponsor_name || c.sponsorName || c.description || codeId),
          creditsPerUse: Number(c.credits || 0),
          usedCount: Number(c.used_count || 0),
          maxUses: Number(c.max_uses || 0),
          active: c.active !== false,
          expiryIso: c.expiry_date?.toDate ? c.expiry_date.toDate().toISOString() : null,
        });

        const redSnap = await cDoc.ref.collection("redemptions").limit(500).get().catch(() => null);
        if (redSnap && !redSnap.empty) {
          redSnap.docs.forEach((rd) => {
            const r = rd.data() || {};
            const existing = beneficiaryMap.get(rd.id);
            const redeemedMs = r.redeemed_at?.toMillis ? r.redeemed_at.toMillis() : 0;
            if (!existing) {
              beneficiaryMap.set(rd.id, {
                uid: rd.id,
                fullName: String(r.fullName || "Scholar"),
                email: String(r.email || ""),
                educationLevel: String(r.educationLevel || ""),
                currentClass: String(r.currentClass || ""),
                codesRedeemed: [codeId],
                creditsGranted: Number(r.credits_received || c.credits || 0),
                redeemedAtMs: redeemedMs,
              });
            } else {
              if (!existing.codesRedeemed.includes(codeId)) existing.codesRedeemed.push(codeId);
              existing.creditsGranted += Number(r.credits_received || c.credits || 0);
              if (redeemedMs > existing.redeemedAtMs) existing.redeemedAtMs = redeemedMs;
            }
          });
        }
      })
    );

    const beneficiaryUids = Array.from(beneficiaryMap.keys());
    const userDocsMap = new Map();
    for (let i = 0; i < beneficiaryUids.length; i += 100) {
      const chunk = beneficiaryUids.slice(i, i + 100);
      const refs = chunk.map((id) => db.collection("users").doc(id));
      if (refs.length > 0) {
        const snaps = await db.getAll(...refs);
        snaps.forEach((s) => {
          if (s.exists) userDocsMap.set(s.id, s.data() || {});
        });
      }
    }

    const examsByUid = new Map();
    for (let i = 0; i < beneficiaryUids.length; i += 30) {
      const chunk = beneficiaryUids.slice(i, i + 30);
      if (chunk.length === 0) continue;
      const exSnap = await db
        .collection("exam_prep")
        .doc("sessions")
        .collection("items")
        .where("user_id", "in", chunk)
        .limit(600)
        .get()
        .catch(() => null);
      if (exSnap) {
        exSnap.docs.forEach((d) => {
          const ex = d.data() || {};
          const sid = String(ex.user_id || "");
          if (!sid) return;
          const arr = examsByUid.get(sid) || [];
          arr.push(ex);
          examsByUid.set(sid, arr);
        });
      }
    }

    let totalExamsCompleted = 0;
    let cohortPctSum = 0;
    let cohortScoredCount = 0;
    const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
    let activeLast7Days = 0;

    const beneficiaries = beneficiaryUids.map((bUid) => {
      const base = beneficiaryMap.get(bUid);
      const u = userDocsMap.get(bUid) || {};
      const exList = examsByUid.get(bUid) || [];

      let completedExams = 0;
      let pctSum = 0;
      let scored = 0;
      let lastActiveMs = base.redeemedAtMs || 0;

      exList.forEach((ex) => {
        const ms = ex.last_updated?.toMillis
          ? ex.last_updated.toMillis()
          : ex.created_at?.toMillis
            ? ex.created_at.toMillis()
            : 0;
        if (ms > lastActiveMs) lastActiveMs = ms;
        if (String(ex.status || "") === "completed") {
          completedExams += 1;
          const score = typeof ex.score === "number" ? ex.score : undefined;
          const total = typeof ex.total === "number" ? ex.total : undefined;
          if (score !== undefined && total !== undefined && total > 0) {
            pctSum += Math.round((score / total) * 100);
            scored += 1;
          }
        }
      });

      totalExamsCompleted += completedExams;
      const avgExamPercent = scored > 0 ? Math.round(pctSum / scored) : null;
      if (avgExamPercent !== null) {
        cohortPctSum += avgExamPercent;
        cohortScoredCount += 1;
      }
      if (lastActiveMs >= sevenDaysAgoMs) {
        activeLast7Days += 1;
      }

      return {
        ...base,
        fullName: String(u.fullName || u.displayName || base.fullName),
        email: String(u.email || base.email),
        educationLevel: String(u.educationLevel || base.educationLevel || "Student"),
        currentClass: String(u.currentClass || u.currentLevel || base.currentClass || ""),
        aiCredits: typeof u.ai_credits === "number" ? u.ai_credits : 0,
        completedExams,
        avgExamPercent,
        lastActiveMs,
      };
    });

    beneficiaries.sort((a, b) => (b.lastActiveMs || 0) - (a.lastActiveMs || 0));

    const totalSeats = codes.reduce((acc, c) => acc + c.maxUses, 0);
    const totalRedemptions = codes.reduce((acc, c) => acc + c.usedCount, 0);
    const totalCreditsDistributed = codes.reduce((acc, c) => acc + c.usedCount * c.creditsPerUse, 0);

    return {
      ok: true,
      codes,
      beneficiaries,
      summary: {
        activeCodes: codes.filter((c) => c.active).length,
        totalSeats,
        totalRedemptions,
        totalBeneficiaries: beneficiaries.length,
        activeLast7Days,
        totalExamsCompleted,
        cohortAvgPercent: cohortScoredCount > 0 ? Math.round(cohortPctSum / cohortScoredCount) : null,
        totalCreditsDistributed,
      },
    };
  }
);

exports.broadcastSponsorMessage = onCall(
  { region: "us-central1", timeoutSeconds: 60 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in required.");
    }
    const db = admin.firestore();
    const uid = request.auth.uid;
    const { title, body, targetUids } = request.data || {};
    const cleanTitle = typeof title === "string" ? title.trim() : "";
    const cleanBody = typeof body === "string" ? body.trim() : "";
    if (!cleanTitle || !cleanBody) {
      throw new HttpsError("invalid-argument", "title and body are required.");
    }

    const { codeDocs, userData } = await resolveSponsorCodes(db, uid);
    const allowedUids = new Set();
    await Promise.all(
      codeDocs.map(async (cDoc) => {
        const snap = await cDoc.ref.collection("redemptions").limit(500).get().catch(() => null);
        if (snap) snap.docs.forEach((d) => allowedUids.add(d.id));
      })
    );

    const requested =
      Array.isArray(targetUids) && targetUids.length > 0
        ? targetUids.map(String).filter((id) => allowedUids.has(id))
        : Array.from(allowedUids);

    if (requested.length === 0) {
      return { ok: true, sentCount: 0 };
    }

    const sponsorName = String(userData.fullName || userData.displayName || "Your Sponsor");
    for (let i = 0; i < requested.length; i += 250) {
      const chunk = requested.slice(i, i + 250);
      const batch = db.batch();
      chunk.forEach((studentUid) => {
        const ref = db.collection("notifications").doc();
        batch.set(ref, {
          userId: studentUid,
          title: `${sponsorName}: ${cleanTitle}`,
          body: cleanBody,
          type: "sponsor_announcement",
          route: "/community",
          read: false,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      });
      await batch.commit();
    }

    return { ok: true, sentCount: requested.length };
  }
);

exports.getSponsorBeneficiaryWeaknesses = onCall(
  { region: "us-central1", timeoutSeconds: 30 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in required.");
    }
    const studentUid = String(request.data?.studentUid || "").trim();
    if (!studentUid) {
      throw new HttpsError("invalid-argument", "studentUid is required.");
    }

    const db = admin.firestore();
    const uid = request.auth.uid;
    const { codeDocs } = await resolveSponsorCodes(db, uid);

    let isBeneficiary = false;
    for (const cDoc of codeDocs) {
      const redSnap = await cDoc.ref.collection("redemptions").doc(studentUid).get();
      if (redSnap.exists) {
        isBeneficiary = true;
        break;
      }
    }
    if (!isBeneficiary) {
      throw new HttpsError("permission-denied", "Student is not a verified beneficiary of your sponsor codes.");
    }

    const snap = await db
      .collection("users")
      .doc(studentUid)
      .collection("weakness_progress")
      .limit(100)
      .get();

    const weaknesses = [];
    const strengths = [];

    snap.docs.forEach((docSnap) => {
      const d = docSnap.data() || {};
      const subject = String(d.subject || "General");
      const topic = String(d.topic || docSnap.id);
      const scorePercent =
        typeof d.scorePercent === "number"
          ? Math.round(d.scorePercent)
          : typeof d.ewmaAccuracy === "number"
            ? Math.round(d.ewmaAccuracy)
            : typeof d.masteryPercent === "number"
              ? Math.round(d.masteryPercent)
              : typeof d.lastScorePercent === "number"
                ? Math.round(d.lastScorePercent)
                : typeof d.accuracy === "number"
                  ? Math.round(d.accuracy)
                  : 0;
      const item = { subject, topic, scorePercent };
      if (scorePercent < 65) {
        weaknesses.push(item);
      } else {
        strengths.push(item);
      }
    });

    weaknesses.sort((a, b) => a.scorePercent - b.scorePercent);
    strengths.sort((a, b) => b.scorePercent - a.scorePercent);

    return { ok: true, weaknesses, strengths };
  }
);

/**
 * Paid Sponsor self-service cohort code generator.
 * Creates a `sponsored_seat` code capped by the Sponsor's remaining paid `maxBeneficiaries` seats.
 */
exports.createSponsorCohortCode = onCall(
  { region: "us-central1", timeoutSeconds: 30 },
  async (request) => {
    if (!request.auth?.uid) {
      throw new HttpsError("unauthenticated", "Sign in required.");
    }

    const db = admin.firestore();
    const uid = request.auth.uid;
    const requestedSeats = Math.floor(Number(request.data?.maxUses || 0));
    if (!Number.isFinite(requestedSeats) || requestedSeats < 1) {
      throw new HttpsError("invalid-argument", "Specify at least 1 seat for this cohort code.");
    }

    const customCodeRaw =
      typeof request.data?.code === "string"
        ? request.data.code.trim().toUpperCase().replace(/[^A-Z0-9_-]+/g, "").slice(0, 20)
        : "";
    const crypto = require("crypto");
    const randomSuffix = crypto.randomBytes(3).toString("hex").toUpperCase();
    const finalCode = customCodeRaw.length >= 4 ? customCodeRaw : `SPON-${randomSuffix}`;

    const userRef = db.collection("users").doc(uid);
    const codeRef = db.collection("sponsor_codes").doc(finalCode);
    const ownedCodesQuery = db.collection("sponsor_codes").where("sponsorId", "==", uid);

    const txResult = await db.runTransaction(async (tx) => {
      const [userSnap, ownedSnap, existingCodeSnap] = await Promise.all([
        tx.get(userRef),
        tx.get(ownedCodesQuery),
        tx.get(codeRef),
      ]);

      const userData = userSnap.data() || {};
      const activeSub = userData.activeSubscription || null;
      const role = String(userData.role || "").toLowerCase();
      const isAdmin = role === "admin" || role === "super_admin";

      const maxBeneficiaries = Number(
        userData.maxBeneficiaries || activeSub?.seatLimit || 0
      );
      const subExpiresMs = activeSub?.expiresAt?.toMillis ? activeSub.expiresAt.toMillis() : 0;
      const subActive =
        isAdmin || (activeSub?.status === "active" && (subExpiresMs === 0 || subExpiresMs > Date.now()));

      if (!subActive || (!isAdmin && maxBeneficiaries <= 0)) {
        throw new HttpsError(
          "failed-precondition",
          "Activate a Sponsor Subscription Plan first to generate Sponsored Cohort Codes."
        );
      }

      if (existingCodeSnap.exists) {
        throw new HttpsError("already-exists", `Code "${finalCode}" is already taken. Choose another code.`);
      }

      let allocatedSeats = 0;
      ownedSnap.docs.forEach((docSnap) => {
        const d = docSnap.data() || {};
        if (d.active !== false) {
          allocatedSeats += Number(d.max_uses || 0);
        }
      });

      const remainingSeats = isAdmin ? 10000 : Math.max(0, maxBeneficiaries - allocatedSeats);
      if (!isAdmin && requestedSeats > remainingSeats) {
        throw new HttpsError(
          "resource-exhausted",
          `Only ${remainingSeats} unallocated beneficiary seat(s) remain on your plan (${allocatedSeats}/${maxBeneficiaries} allocated). Upgrade your Sponsor plan for more seats.`
        );
      }

      const sponsorName = String(
        request.data?.cohortName ||
          userData.organizationName ||
          userData.fullName ||
          "Akeko+ Sponsor"
      ).trim();
      const description = String(request.data?.description || "").trim().slice(0, 200);
      const planSnapshot = activeSub?.planSnapshot || null;
      const seatCredits = Number(planSnapshot?.quotas?.monthly_ai_credits || 250);
      const seatVoice = Number(planSnapshot?.quotas?.monthly_voice_turns || 30);
      const seatImages = Number(planSnapshot?.quotas?.monthly_hd_images || 8);

      tx.set(codeRef, {
        code_type: "sponsored_seat",
        sponsorId: uid,
        sponsor_name: sponsorName,
        description,
        credits: seatCredits,
        voice_turns: seatVoice,
        hd_images: seatImages,
        max_uses: requestedSeats,
        used_count: 0,
        active: true,
        plan_id: activeSub?.planId || null,
        planSnapshot,
        seat_expires_at: activeSub?.expiresAt || null,
        expiry_date: activeSub?.expiresAt || null,
        created_at: admin.firestore.FieldValue.serverTimestamp(),
        updated_at: admin.firestore.FieldValue.serverTimestamp(),
      });

      return {
        ok: true,
        code: finalCode,
        maxUses: requestedSeats,
        remainingUnallocatedSeats: Math.max(0, remainingSeats - requestedSeats),
      };
    });

    return txResult;
  }
);
