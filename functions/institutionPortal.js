const crypto = require("crypto");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");

function sanitizeCode(str, fallback = "SCH", maxLen = 5) {
  const cleaned = String(str || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, maxLen);
  return cleaned || fallback;
}

function randomAlphaNum(len = 4) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(len);
  let out = "";
  for (let i = 0; i < len; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

function generatePin(len = 6) {
  const digits = "23456789";
  const bytes = crypto.randomBytes(len);
  let out = "";
  for (let i = 0; i < len; i++) {
    out += digits[bytes[i] % digits.length];
  }
  return out;
}

function normalizeUsername(raw) {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "")
    .replace(/^[._-]+|[._-]+$/g, "")
    .slice(0, 24);
}

async function assertInstitutionStaff(db, instId, uid) {
  const instRef = db.collection("institutions").doc(instId);
  const [instSnap, memberSnap, userSnap] = await Promise.all([
    instRef.get(),
    instRef.collection("members").doc(uid).get(),
    db.collection("users").doc(uid).get(),
  ]);

  if (!instSnap.exists) {
    throw new HttpsError("not-found", "Institution not found.");
  }

  const instData = instSnap.data() || {};
  const memberData = memberSnap.exists ? memberSnap.data() : null;
  const userRole = String(userSnap.data()?.role || "").toLowerCase();

  const isGlobalAdmin = userRole === "admin" || userRole === "super_admin";
  const isOwner = instData.adminUid === uid;
  const isStaffMember =
    memberData &&
    memberData.status === "active" &&
    ["institution_admin", "teacher", "counselor"].includes(String(memberData.role || ""));

  if (!isGlobalAdmin && !isOwner && !isStaffMember) {
    throw new HttpsError(
      "permission-denied",
      "Only authorized staff of this institution can perform this action."
    );
  }

  return { instRef, instData, memberData, userData: userSnap.data() || {} };
}

/**
 * Registers a new School / Institution with instant Pilot Access (25 student seats, 200 pilot credits)
 * and optionally provisions an initial class with a join code.
 */
exports.registerInstitution = onCall(
  { region: "us-central1", timeoutSeconds: 60 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in required to register an institution.");
    }

    const uid = request.auth.uid;
    const db = admin.firestore();
    const userRef = db.collection("users").doc(uid);
    const userSnap = await userRef.get();
    const userData = userSnap.data() || {};

    if (userData.institutionId) {
      const existingInst = await db.collection("institutions").doc(userData.institutionId).get();
      if (existingInst.exists) {
        return {
          ok: true,
          institutionId: existingInst.id,
          shortCode: existingInst.data()?.shortCode || "",
          alreadyExists: true,
        };
      }
    }

    const {
      name,
      shortCode,
      institutionType = "Secondary School",
      country = "Nigeria",
      state = "",
      city = "",
      officialEmail = userData.email || request.auth.token.email || "",
      phone = "",
      adminTitle = "Principal / Coordinator",
      estimatedStudents = 100,
      initialClassName = "",
      initialClassLevel = "SS3",
      initialClassStream = "Science",
    } = request.data || {};

    const cleanName = typeof name === "string" ? name.trim() : "";
    if (cleanName.length < 3) {
      throw new HttpsError("invalid-argument", "Institution name must be at least 3 characters.");
    }

    const initials = cleanName
      .split(/\s+/)
      .map((w) => w[0] || "")
      .join("");
    const finalShortCode = sanitizeCode(shortCode || initials, "SCH", 5);
    const instRef = db.collection("institutions").doc();
    const instId = instRef.id;
    const adminName = userData.fullName || userData.displayName || "School Admin";

    const batch = db.batch();
    batch.set(instRef, {
      name: cleanName,
      shortCode: finalShortCode,
      institutionType,
      country,
      state,
      city,
      officialEmail: String(officialEmail || "").trim(),
      phone: String(phone || "").trim(),
      adminUid: uid,
      adminName,
      adminTitle,
      estimatedStudents: Number(estimatedStudents) || 50,
      seatLimit: 25,
      verificationStatus: "pilot_active",
      creditPool: 250,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    batch.set(instRef.collection("members").doc(uid), {
      uid,
      institutionId: instId,
      role: "institution_admin",
      status: "active",
      fullName: adminName,
      email: userData.email || request.auth.token.email || "",
      title: adminTitle,
      enrolledAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    batch.set(
      userRef,
      {
        role:
          String(userData.role || "").toLowerCase() === "admin"
            ? "admin"
            : "institution_admin",
        institutionId: instId,
        institution: cleanName,
        country,
        state,
        city,
        onboardingCompleted: true,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    let initialJoinCode = null;
    if (typeof initialClassName === "string" && initialClassName.trim()) {
      const classRef = instRef.collection("classes").doc();
      const suffix = sanitizeCode(initialClassName, randomAlphaNum(4), 5);
      const joinCode = `${finalShortCode}-${suffix}`;
      initialJoinCode = joinCode;

      batch.set(classRef, {
        name: initialClassName.trim(),
        level: initialClassLevel || "SS3",
        stream: initialClassStream || "",
        subjects: [],
        joinCode,
        teacherName: adminName,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      batch.set(db.collection("institution_join_codes").doc(joinCode), {
        joinCode,
        institutionId: instId,
        institutionName: cleanName,
        classId: classRef.id,
        className: initialClassName.trim(),
        level: initialClassLevel || "SS3",
        stream: initialClassStream || "",
        subjects: [],
        active: true,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    }

    await batch.commit();

    return {
      ok: true,
      institutionId: instId,
      shortCode: finalShortCode,
      initialJoinCode,
    };
  }
);

/**
 * Creates a new class inside an institution and reserves a unique join code in `institution_join_codes`.
 */
exports.createInstitutionClass = onCall(
  { region: "us-central1", timeoutSeconds: 30 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in required.");
    }

    const {
      institutionId,
      name,
      level = "SS3",
      stream = "",
      subjects = [],
      teacherName = "",
    } = request.data || {};

    const cleanName = typeof name === "string" ? name.trim() : "";
    if (!institutionId || !cleanName) {
      throw new HttpsError("invalid-argument", "Institution ID and class name are required.");
    }

    const db = admin.firestore();
    const { instRef, instData, userData } = await assertInstitutionStaff(
      db,
      institutionId,
      request.auth.uid
    );

    const shortCode = sanitizeCode(instData.shortCode || instData.name, "SCH", 5);
    const classTag = sanitizeCode(cleanName, randomAlphaNum(4), 5);
    let joinCode = `${shortCode}-${classTag}`;

    // Ensure joinCode uniqueness
    const existingCodeSnap = await db.collection("institution_join_codes").doc(joinCode).get();
    if (existingCodeSnap.exists) {
      joinCode = `${shortCode}-${randomAlphaNum(4)}`;
    }

    const safeSubjects = Array.isArray(subjects)
      ? subjects.map((s) => String(s).trim()).filter(Boolean)
      : [];

    const classRef = instRef.collection("classes").doc();
    const batch = db.batch();
    batch.set(classRef, {
      name: cleanName,
      level: String(level || "").trim(),
      stream: String(stream || "").trim(),
      subjects: safeSubjects,
      joinCode,
      teacherName:
        String(teacherName || "").trim() ||
        userData.fullName ||
        instData.adminName ||
        "Class Teacher",
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    batch.set(db.collection("institution_join_codes").doc(joinCode), {
      joinCode,
      institutionId,
      institutionName: instData.name || "School",
      classId: classRef.id,
      className: cleanName,
      level: String(level || "").trim(),
      stream: String(stream || "").trim(),
      subjects: safeSubjects,
      active: true,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    await batch.commit();

    return {
      ok: true,
      classId: classRef.id,
      joinCode,
    };
  }
);

/**
 * Provisions 1 to 50 managed student accounts (single add or bulk CSV roster) under an institution class,
 * respecting `seatLimit` and returning printable login slips (`loginEmail` + `pinPassword`).
 */
exports.enrollInstitutionStudents = onCall(
  { region: "us-central1", timeoutSeconds: 120 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in required.");
    }

    const { institutionId, classId, students = [] } = request.data || {};
    if (!institutionId || !Array.isArray(students) || students.length === 0) {
      throw new HttpsError("invalid-argument", "Provide institutionId and at least one student.");
    }
    if (students.length > 50) {
      throw new HttpsError("invalid-argument", "Maximum 50 students per bulk upload batch.");
    }

    const db = admin.firestore();
    const { instRef, instData } = await assertInstitutionStaff(
      db,
      institutionId,
      request.auth.uid
    );

    let classData = null;
    if (classId) {
      const classSnap = await instRef.collection("classes").doc(classId).get();
      if (classSnap.exists) {
        classData = classSnap.data();
      }
    }

    // Count active student seats
    const membersSnap = await instRef
      .collection("members")
      .where("role", "==", "student")
      .get();
    const activeStudentCount = membersSnap.docs.filter(
      (d) => d.data()?.status !== "removed"
    ).length;

    const seatLimit = Number(instData.seatLimit) || 25;
    if (activeStudentCount + students.length > seatLimit) {
      throw new HttpsError(
        "failed-precondition",
        `Seat limit exceeded (${activeStudentCount}/${seatLimit} seats used). Contact Akeko+ Admin to upgrade your institutional seat plan.`
      );
    }

    const shortSlug = sanitizeCode(instData.shortCode || instData.name, "sch", 6).toLowerCase();
    const inferredEducationLevel =
      String(instData.institutionType || "").toLowerCase().includes("university")
        ? "Undergraduate"
        : "Secondary";

    const provisioned = [];
    const errors = [];

    for (const item of students) {
      const cleanName = typeof item?.fullName === "string" ? item.fullName.trim() : "";
      if (cleanName.length < 2) {
        errors.push({ fullName: cleanName || "(blank)", error: "Name too short" });
        continue;
      }

      const codePrefix = sanitizeCode(instData.shortCode || instData.name, "AKE", 4);
      const rawPin =
        typeof item?.pinPassword === "string" && item.pinPassword.trim().length >= 6
          ? item.pinPassword.trim()
          : `${codePrefix}-${generatePin(6)}`;

      const rawIdentifier =
        typeof item?.emailOrUsername === "string"
          ? item.emailOrUsername.trim()
          : typeof item?.email === "string"
            ? item.email.trim()
            : typeof item?.username === "string"
              ? item.username.trim()
              : "";

      let loginEmail = "";
      let finalUsername = "";

      if (rawIdentifier && rawIdentifier.includes("@")) {
        loginEmail = rawIdentifier.toLowerCase();
      } else {
        const baseSlug =
          normalizeUsername(rawIdentifier) ||
          `${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 10) || "student"}.${crypto.randomBytes(2).toString("hex")}`;
        let candidate = baseSlug;
        const unameSnap = await db.collection("username_directory").doc(candidate).get();
        if (unameSnap.exists) {
          candidate = `${baseSlug.slice(0, 18)}.${crypto.randomBytes(2).toString("hex")}`;
        }
        finalUsername = candidate;
        loginEmail = `${candidate}@${shortSlug}.akeko.app`;
      }

      try {
        const record = await admin.auth().createUser({
          email: loginEmail,
          password: rawPin,
          displayName: cleanName,
          emailVerified: true,
        });

        const studentUid = record.uid;
        const subjects =
          Array.isArray(item?.currentSubjects) && item.currentSubjects.length > 0
            ? item.currentSubjects.map((s) => String(s).trim()).filter(Boolean)
            : Array.isArray(classData?.subjects)
              ? classData.subjects
              : [];
        const courses =
          Array.isArray(item?.currentCourses) && item.currentCourses.length > 0
            ? item.currentCourses.map((s) => String(s).trim()).filter(Boolean)
            : [];

        const level = String(item?.currentClass || item?.currentLevel || classData?.level || "SS3");
        const stream = String(item?.academicStream || classData?.stream || "");
        const edLevel = String(item?.educationLevel || inferredEducationLevel);
        const isTertiary = edLevel.toLowerCase().includes("undergrad");

        const batch = db.batch();
        batch.set(
          db.collection("users").doc(studentUid),
          {
            fullName: cleanName,
            displayName: cleanName,
            email: loginEmail,
            username: finalUsername || null,
            role: "student",
            educationLevel: edLevel,
            currentClass: isTertiary ? "" : level,
            currentLevel: isTertiary ? level : "",
            academicStream: isTertiary ? "" : stream,
            currentSubjects: isTertiary ? [] : subjects,
            discipline: isTertiary ? String(item?.discipline || "").trim() : "",
            course: isTertiary ? String(item?.discipline || "").trim() : "",
            currentCourses: isTertiary ? courses : [],
            careerPathChoice: !isTertiary ? String(item?.careerPathChoice || "").trim() : "",
            specialization: isTertiary ? String(item?.specialization || "").trim() : "",
            institution: instData.name || "",
            institutionId,
            classId: classId || "",
            country: String(item?.country || instData.country || "Nigeria").trim(),
            state: String(item?.state || instData.state || "").trim(),
            city: String(item?.city || instData.city || "").trim(),
            preferredLanguage: String(item?.preferredLanguage || "en"),
            dailyStudyGoalMins: Number(item?.dailyStudyGoalMins) || 60,
            ai_credits: 30,
            ai_unlimited: false,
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
            uid: studentUid,
            accountType: "institution_student",
            institutionId,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
          });
        }

        batch.set(instRef.collection("members").doc(studentUid), {
          uid: studentUid,
          institutionId,
          role: "student",
          status: "active",
          fullName: cleanName,
          email: loginEmail,
          username: finalUsername || null,
          classId: classId || "",
          className: classData?.name || level,
          stream,
          educationLevel: edLevel,
          currentSubjects: isTertiary ? courses : subjects,
          isManagedAccount: true,
          monthlyCreditCap: 50,
          enrolledAt: admin.firestore.FieldValue.serverTimestamp(),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        await batch.commit();

        provisioned.push({
          uid: studentUid,
          fullName: cleanName,
          username: finalUsername || null,
          loginEmail,
          pinPassword: rawPin,
          className: classData?.name || level,
        });
      } catch (err) {
        errors.push({
          fullName: cleanName,
          error: err.message || "Failed to provision account",
        });
      }
    }

    return {
      ok: true,
      provisioned,
      errors,
    };
  }
);

/**
 * Called by an existing Akeko+ student to join an institution class via a join code (e.g. `QAC-SS3A`).
 */
exports.joinInstitutionByCode = onCall(
  { region: "us-central1", timeoutSeconds: 30 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in required.");
    }

    const uid = request.auth.uid;
    const rawCode =
      typeof request.data?.code === "string" ? request.data.code.trim().toUpperCase() : "";
    if (!rawCode) {
      throw new HttpsError("invalid-argument", "Class join code is required.");
    }

    const db = admin.firestore();
    const codeSnap = await db.collection("institution_join_codes").doc(rawCode).get();
    if (!codeSnap.exists || codeSnap.data()?.active === false) {
      throw new HttpsError("not-found", "Invalid or inactive school class join code.");
    }

    const codeData = codeSnap.data();
    const instId = codeData.institutionId;
    const instRef = db.collection("institutions").doc(instId);
    const [instSnap, userSnap, existingMembersSnap] = await Promise.all([
      instRef.get(),
      db.collection("users").doc(uid).get(),
      instRef.collection("members").where("role", "==", "student").get(),
    ]);

    if (!instSnap.exists) {
      throw new HttpsError("not-found", "Institution no longer exists.");
    }

    const instData = instSnap.data() || {};
    const alreadyMember = existingMembersSnap.docs.some((d) => d.id === uid);
    const activeCount = existingMembersSnap.docs.filter(
      (d) => d.data()?.status !== "removed"
    ).length;
    const seatLimit = Number(instData.seatLimit) || 25;

    if (!alreadyMember && activeCount >= seatLimit) {
      throw new HttpsError(
        "failed-precondition",
        "This school has reached its current student seat limit. Ask your school coordinator to expand seats."
      );
    }

    const userData = userSnap.data() || {};
    const batch = db.batch();

    batch.set(
      instRef.collection("members").doc(uid),
      {
        uid,
        institutionId: instId,
        role: "student",
        status: "active",
        fullName: userData.fullName || userData.displayName || "Student",
        email: userData.email || request.auth.token.email || "",
        classId: codeData.classId || "",
        className: codeData.className || "",
        stream: codeData.stream || userData.academicStream || "",
        educationLevel: userData.educationLevel || "Secondary",
        currentSubjects:
          Array.isArray(userData.currentSubjects) && userData.currentSubjects.length > 0
            ? userData.currentSubjects
            : codeData.subjects || [],
        isManagedAccount: false,
        monthlyCreditCap: 50,
        enrolledAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    batch.set(
      db.collection("users").doc(uid),
      {
        institutionId: instId,
        institution: instData.name || codeData.institutionName || "",
        classId: codeData.classId || "",
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    await batch.commit();

    return {
      ok: true,
      institutionId: instId,
      institutionName: instData.name || codeData.institutionName || "School",
      className: codeData.className || "",
    };
  }
);

/**
 * Assigns a CBT Mock / Study Target to an entire class (or all active students in the school, or one student)
 * and fans out `studyGoals` documents so each student sees the school assignment live on their Dashboard.
 */
exports.assignInstitutionTask = onCall(
  { region: "us-central1", timeoutSeconds: 60 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in required.");
    }

    const {
      institutionId,
      classId = "all",
      targetStudentUid = "",
      title,
      examType = "JAMB",
      subject = "",
      questionCount = 40,
      dueDateIso,
    } = request.data || {};

    const cleanTitle = typeof title === "string" ? title.trim() : "";
    if (!institutionId || !cleanTitle) {
      throw new HttpsError("invalid-argument", "Institution ID and assignment title are required.");
    }

    const db = admin.firestore();
    const { instRef, instData, userData } = await assertInstitutionStaff(
      db,
      institutionId,
      request.auth.uid
    );

    let className = "All Classes";
    if (classId && classId !== "all") {
      const cSnap = await instRef.collection("classes").doc(classId).get();
      if (cSnap.exists) {
        className = cSnap.data()?.name || classId;
      }
    }

    const parsedDue = dueDateIso ? new Date(dueDateIso) : null;
    const dueTs =
      parsedDue && !Number.isNaN(parsedDue.getTime())
        ? admin.firestore.Timestamp.fromDate(parsedDue)
        : admin.firestore.Timestamp.fromDate(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000));

    // Identify target active students
    let targetUids = [];
    if (targetStudentUid) {
      targetUids = [targetStudentUid];
      className = "Individual Assignment";
    } else {
      const membersSnap = await instRef
        .collection("members")
        .where("role", "==", "student")
        .get();
      targetUids = membersSnap.docs
        .filter((d) => {
          const data = d.data();
          if (data.status !== "active") return false;
          if (classId && classId !== "all" && data.classId !== classId) return false;
          return true;
        })
        .map((d) => d.id);
    }

    const assignRef = instRef.collection("assignments").doc();
    const creatorName = userData.fullName || instData.adminName || "School Staff";

    const batch = db.batch();
    batch.set(assignRef, {
      title: cleanTitle,
      classId: classId || "all",
      className,
      examType: String(examType || "JAMB"),
      subject: String(subject || "").trim(),
      questionCount: Number(questionCount) || 40,
      dueDate: dueTs,
      targetCount: targetUids.length,
      createdByUid: request.auth.uid,
      createdByName: creatorName,
      status: "active",
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    // Fan out to studyGoals (up to 400 in single batch)
    targetUids.slice(0, 400).forEach((studentUid) => {
      const goalRef = db.collection("studyGoals").doc();
      batch.set(goalRef, {
        userId: studentUid,
        title: cleanTitle,
        examType: String(examType || "JAMB"),
        subject: String(subject || "").trim(),
        deadline: dueTs,
        status: "active",
        progress: 0,
        completedTasksCount: 0,
        totalTasksCount: 0,
        assignedByInstitutionId: institutionId,
        assignedByInstitutionName: instData.name || "School",
        assignedByTeacherName: creatorName,
        assignmentId: assignRef.id,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    });

    await batch.commit();

    return {
      ok: true,
      assignmentId: assignRef.id,
      assignedCount: targetUids.length,
    };
  }
);

/**
 * Atomically allocates AI credits from an institution's `creditPool` to an active enrolled student.
 */
exports.transferInstitutionCredits = onCall(
  { region: "us-central1", timeoutSeconds: 30 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in required.");
    }

    const { institutionId, studentUid } = request.data || {};
    const amount = Math.floor(Number(request.data?.amount || 0));

    if (!institutionId || !studentUid || amount <= 0 || amount > 5000) {
      throw new HttpsError(
        "invalid-argument",
        "Provide institutionId, studentUid, and credit amount (1–5000)."
      );
    }

    const db = admin.firestore();
    const { instRef } = await assertInstitutionStaff(db, institutionId, request.auth.uid);

    const memberRef = instRef.collection("members").doc(studentUid);
    const studentRef = db.collection("users").doc(studentUid);

    const result = await db.runTransaction(async (tx) => {
      const [instSnap, memberSnap, studentSnap] = await Promise.all([
        tx.get(instRef),
        tx.get(memberRef),
        tx.get(studentRef),
      ]);

      if (!instSnap.exists || !memberSnap.exists || !studentSnap.exists) {
        throw new HttpsError("not-found", "Institution or student record not found.");
      }

      const pool = Number(instSnap.data()?.creditPool || 0);
      if (pool < amount) {
        throw new HttpsError(
          "failed-precondition",
          `Insufficient school credit pool (${pool} credits available).`
        );
      }

      const studentCredits = Number(studentSnap.data()?.ai_credits || 0);
      tx.update(instRef, {
        creditPool: pool - amount,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      tx.update(studentRef, { ai_credits: studentCredits + amount });

      const txnRef = studentRef.collection("transaction_history").doc();
      tx.set(txnRef, {
        type: "institution_credit_grant",
        amount,
        description: `Allocated ${amount} AI credits by ${instSnap.data()?.name || "School"}`,
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
      });

      return {
        creditPool: pool - amount,
        studentBalance: studentCredits + amount,
      };
    });

    return { ok: true, ...result };
  }
);
