const crypto = require("crypto");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");

function generateShortCode(prefix = "FAM") {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let suffix = "";
  const bytes = crypto.randomBytes(5);
  for (let i = 0; i < 5; i++) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `${prefix}-${suffix}`;
}

function generateReadablePassword(prefix = "Akeko") {
  const digits = "23456789";
  const bytes = crypto.randomBytes(6);
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += digits[bytes[i] % digits.length];
  }
  return `${prefix}-${code}`;
}

function normalizeUsername(raw) {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "")
    .replace(/^[._-]+|[._-]+$/g, "")
    .slice(0, 24);
}

/**
 * Public login helper: resolves a Student or Child username (without `@`)
 * to their backing Firebase Auth login email without exposing user profiles.
 */
exports.resolveLoginIdentifier = onCall(
  { region: "us-central1", timeoutSeconds: 15 },
  async (request) => {
    const raw = typeof request.data?.identifier === "string" ? request.data.identifier.trim() : "";
    if (!raw) {
      throw new HttpsError("invalid-argument", "Enter your email address or username.");
    }
    if (raw.includes("@")) {
      return { ok: true, email: raw.toLowerCase() };
    }
    const uname = normalizeUsername(raw);
    if (!uname) {
      throw new HttpsError("invalid-argument", "Invalid username format.");
    }
    const snap = await admin.firestore().collection("username_directory").doc(uname).get();
    if (!snap.exists || !snap.data()?.email) {
      throw new HttpsError(
        "not-found",
        "No student or child account matches that username. Check spelling or sign in with your full email."
      );
    }
    return { ok: true, email: String(snap.data().email) };
  }
);

/**
 * Create a managed child account (Auth user + username lookup + complete v2 Firestore profile
 * + parent_child_links) with either a simple username or email and auto-generated password.
 */
exports.createManagedChildAccount = onCall(
  { region: "us-central1", timeoutSeconds: 60 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "You must be signed in as a parent.");
    }

    const parentUid = request.auth.uid;
    const db = admin.firestore();
    const parentSnap = await db.collection("users").doc(parentUid).get();
    const parentData = parentSnap.data() || {};
    const parentRole = String(parentData.role || "").toLowerCase();

    if (parentRole !== "parent" && parentRole !== "admin" && parentRole !== "super_admin") {
      throw new HttpsError(
        "permission-denied",
        "Only Parent / Guardian accounts can create managed child profiles."
      );
    }

    const {
      childName,
      emailOrUsername = "",
      pinPassword = "",
      educationLevel = "Secondary",
      currentClass = "SS1",
      currentLevel = "",
      academicStream = "",
      currentSubjects = [],
      discipline = "",
      currentCourses = [],
      careerPathChoice = "",
      specialization = "",
      preferredLanguage = "en",
      dailyStudyGoalMins = 60,
      country = parentData.country || "Nigeria",
      state = parentData.state || "",
      city = parentData.city || "",
      weeklyCreditAllowance = 50,
      restrictCommunityDm = true,
    } = request.data || {};

    const cleanName = typeof childName === "string" ? childName.trim() : "";
    if (!cleanName || cleanName.length < 2) {
      throw new HttpsError("invalid-argument", "Child's full name is required.");
    }

    const finalPassword =
      typeof pinPassword === "string" && pinPassword.trim().length >= 6
        ? pinPassword.trim()
        : generateReadablePassword("Akeko");

    const rawIdent = typeof emailOrUsername === "string" ? emailOrUsername.trim() : "";
    let loginEmail = "";
    let finalUsername = "";

    if (rawIdent && rawIdent.includes("@")) {
      loginEmail = rawIdent.toLowerCase();
    } else {
      const baseSlug =
        normalizeUsername(rawIdent) ||
        `${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 10) || "scholar"}.${crypto.randomBytes(2).toString("hex")}`;
      let candidate = baseSlug;
      const existingUname = await db.collection("username_directory").doc(candidate).get();
      if (existingUname.exists) {
        candidate = `${baseSlug.slice(0, 18)}.${crypto.randomBytes(2).toString("hex")}`;
      }
      finalUsername = candidate;
      loginEmail = `${candidate}@family.akeko.app`;
    }

    let childRecord;
    try {
      childRecord = await admin.auth().createUser({
        email: loginEmail,
        password: finalPassword,
        displayName: cleanName,
        emailVerified: true,
      });
    } catch (err) {
      throw new HttpsError("internal", `Could not create child account: ${err.message}`);
    }

    const childUid = childRecord.uid;
    const linkId = `${parentUid}_${childUid}`;
    const safeSubjects = Array.isArray(currentSubjects)
      ? currentSubjects.map((s) => String(s).trim()).filter(Boolean)
      : [];
    const safeCourses = Array.isArray(currentCourses)
      ? currentCourses.map((s) => String(s).trim()).filter(Boolean)
      : [];
    const isTertiary = String(educationLevel).toLowerCase().includes("undergrad");

    const batch = db.batch();
    batch.set(
      db.collection("users").doc(childUid),
      {
        fullName: cleanName,
        displayName: cleanName,
        email: loginEmail,
        username: finalUsername || null,
        role: "student",
        educationLevel,
        currentClass: isTertiary ? "" : currentClass,
        currentLevel: isTertiary ? currentLevel || currentClass || "100 Level" : "",
        academicStream: isTertiary ? "" : academicStream,
        currentSubjects: isTertiary ? [] : safeSubjects,
        discipline: isTertiary ? String(discipline || "").trim() : "",
        course: isTertiary ? String(discipline || "").trim() : "",
        currentCourses: isTertiary ? safeCourses : [],
        careerPathChoice: !isTertiary ? String(careerPathChoice || "").trim() : "",
        specialization: isTertiary ? String(specialization || "").trim() : "",
        country: String(country || "Nigeria").trim(),
        state: String(state || "").trim(),
        city: String(city || "").trim(),
        preferredLanguage: String(preferredLanguage || "en"),
        dailyStudyGoalMins: Number(dailyStudyGoalMins) || 60,
        ai_credits: 30,
        ai_unlimited: false,
        managedByParentId: parentUid,
        isManagedAccount: true,
        onboardingCompleted: true,
        profileCompleted: true,
        registrationSchemaVersion: 2,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    if (finalUsername) {
      batch.set(db.collection("username_directory").doc(finalUsername), {
        username: finalUsername,
        email: loginEmail,
        uid: childUid,
        accountType: "managed_child",
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    }

    batch.set(db.collection("parent_child_links").doc(linkId), {
      parentUid,
      parentName: parentData.fullName || parentData.displayName || "Parent",
      childUid,
      childName: cleanName,
      childEmail: loginEmail,
      childUsername: finalUsername || null,
      educationLevel,
      currentClass: isTertiary ? currentLevel || currentClass : currentClass,
      academicStream: isTertiary ? "" : academicStream,
      linkType: "managed",
      status: "active",
      weeklyCreditAllowance: Number(weeklyCreditAllowance) || 50,
      permissions: {
        viewExamScores: true,
        viewStudyActivity: true,
        assignStudyGoals: true,
        manageAiCredits: true,
        restrictCommunityDm: Boolean(restrictCommunityDm),
      },
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    await batch.commit();

    return {
      ok: true,
      childUid,
      childName: cleanName,
      username: finalUsername || null,
      loginEmail,
      password: finalPassword,
      linkId,
    };
  }
);

/**
 * Lets an active parent reset the password of their managed child account
 * (auto-generates a new readable password if `newPassword` is blank).
 */
exports.resetManagedChildPassword = onCall(
  { region: "us-central1", timeoutSeconds: 30 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in required.");
    }
    const parentUid = request.auth.uid;
    const childUid = typeof request.data?.childUid === "string" ? request.data.childUid.trim() : "";
    if (!childUid) {
      throw new HttpsError("invalid-argument", "childUid is required.");
    }

    const db = admin.firestore();
    const linkSnap = await db.collection("parent_child_links").doc(`${parentUid}_${childUid}`).get();
    if (!linkSnap.exists || linkSnap.data()?.status !== "active" || linkSnap.data()?.linkType !== "managed") {
      throw new HttpsError(
        "permission-denied",
        "You can only reset passwords for active managed child accounts."
      );
    }

    const rawNew = typeof request.data?.newPassword === "string" ? request.data.newPassword.trim() : "";
    const finalPassword = rawNew.length >= 6 ? rawNew : generateReadablePassword("Akeko");

    await admin.auth().updateUser(childUid, { password: finalPassword });

    return {
      ok: true,
      childUid,
      newPassword: finalPassword,
    };
  }
);

/**
 * Generates a 24-hour 6-character invite code so an existing Akeko+ student
 * can link their account to their Parent / Guardian.
 */
exports.createFamilyInviteCode = onCall(
  { region: "us-central1", timeoutSeconds: 30 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in required.");
    }
    const parentUid = request.auth.uid;
    const db = admin.firestore();
    const parentSnap = await db.collection("users").doc(parentUid).get();
    const parentData = parentSnap.data() || {};
    const role = String(parentData.role || "").toLowerCase();

    if (role !== "parent" && role !== "admin" && role !== "super_admin") {
      throw new HttpsError("permission-denied", "Only Parent accounts can generate family invite codes.");
    }

    const code = generateShortCode("FAM");
    const expiresAt = admin.firestore.Timestamp.fromDate(
      new Date(Date.now() + 24 * 60 * 60 * 1000)
    );

    await db.collection("family_invite_codes").doc(code).set({
      code,
      parentUid,
      parentName: parentData.fullName || parentData.displayName || "Parent",
      used: false,
      expiresAt,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    return {
      ok: true,
      code,
      expiresAtIso: expiresAt.toDate().toISOString(),
    };
  }
);

/**
 * Called by a Student to accept a Parent's family invite code (`FAM-XXXXX`)
 * and activate the parent_child_links record.
 */
exports.redeemFamilyInviteCode = onCall(
  { region: "us-central1", timeoutSeconds: 30 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in required.");
    }
    const childUid = request.auth.uid;
    const rawCode = typeof request.data?.code === "string" ? request.data.code.trim().toUpperCase() : "";
    if (!rawCode) {
      throw new HttpsError("invalid-argument", "Invite code is required.");
    }

    const db = admin.firestore();
    const codeRef = db.collection("family_invite_codes").doc(rawCode);
    const codeSnap = await codeRef.get();

    if (!codeSnap.exists) {
      throw new HttpsError("not-found", "Invalid family invite code.");
    }

    const codeData = codeSnap.data() || {};
    if (codeData.used) {
      throw new HttpsError("already-exists", "This invite code has already been used.");
    }
    if (codeData.expiresAt && codeData.expiresAt.toDate() < new Date()) {
      throw new HttpsError("deadline-exceeded", "This invite code has expired. Ask your parent to generate a new one.");
    }
    if (codeData.parentUid === childUid) {
      throw new HttpsError("failed-precondition", "You cannot link your own account as a child.");
    }

    const childSnap = await db.collection("users").doc(childUid).get();
    const childData = childSnap.data() || {};
    const linkId = `${codeData.parentUid}_${childUid}`;

    const batch = db.batch();
    batch.update(codeRef, {
      used: true,
      usedBy: childUid,
      usedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    batch.set(
      db.collection("parent_child_links").doc(linkId),
      {
        parentUid: codeData.parentUid,
        parentName: codeData.parentName || "Parent",
        childUid,
        childName: childData.fullName || childData.displayName || "Student",
        childEmail: childData.email || "",
        educationLevel: childData.educationLevel || "Secondary",
        currentClass: childData.currentClass || childData.currentLevel || "",
        academicStream: childData.academicStream || "",
        linkType: "linked",
        status: "active",
        weeklyCreditAllowance: 50,
        permissions: {
          viewExamScores: true,
          viewStudyActivity: true,
          assignStudyGoals: true,
          manageAiCredits: true,
          restrictCommunityDm: false,
        },
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    await batch.commit();

    return {
      ok: true,
      linkId,
      parentName: codeData.parentName || "Parent",
    };
  }
);

/**
 * Atomically transfers AI credits from a Parent's wallet to an active linked child.
 */
exports.transferFamilyCredits = onCall(
  { region: "us-central1", timeoutSeconds: 30 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in required.");
    }

    const parentUid = request.auth.uid;
    const childUid = typeof request.data?.childUid === "string" ? request.data.childUid.trim() : "";
    const amount = Math.floor(Number(request.data?.amount || 0));

    if (!childUid || amount <= 0 || amount > 5000) {
      throw new HttpsError("invalid-argument", "Provide a valid childUid and credit amount (1–5000).");
    }

    const db = admin.firestore();
    const linkId = `${parentUid}_${childUid}`;
    const linkRef = db.collection("parent_child_links").doc(linkId);
    const parentRef = db.collection("users").doc(parentUid);
    const childRef = db.collection("users").doc(childUid);

    const result = await db.runTransaction(async (tx) => {
      const [linkSnap, parentSnap, childSnap] = await Promise.all([
        tx.get(linkRef),
        tx.get(parentRef),
        tx.get(childRef),
      ]);

      if (!linkSnap.exists || linkSnap.data()?.status !== "active") {
        throw new HttpsError("permission-denied", "Active parent-child link not found.");
      }
      if (!parentSnap.exists || !childSnap.exists) {
        throw new HttpsError("not-found", "User wallet not found.");
      }

      const parentCredits = Number(parentSnap.data()?.ai_credits || 0);
      if (parentCredits < amount) {
        throw new HttpsError(
          "failed-precondition",
          `Insufficient balance. You have ${parentCredits} AI credits.`
        );
      }

      const childCredits = Number(childSnap.data()?.ai_credits || 0);
      tx.update(parentRef, { ai_credits: parentCredits - amount });
      tx.update(childRef, { ai_credits: childCredits + amount });

      const parentTxn = parentRef.collection("transaction_history").doc();
      tx.set(parentTxn, {
        type: "family_transfer_out",
        amount: -amount,
        description: `Transferred ${amount} AI credits to ${childSnap.data()?.fullName || "child"}`,
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
      });

      const childTxn = childRef.collection("transaction_history").doc();
      tx.set(childTxn, {
        type: "family_transfer_in",
        amount,
        description: `Received ${amount} AI credits from ${parentSnap.data()?.fullName || "parent"}`,
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
      });

      return {
        parentBalance: parentCredits - amount,
        childBalance: childCredits + amount,
      };
    });

    return { ok: true, ...result };
  }
);
