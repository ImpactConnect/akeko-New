const crypto = require("crypto");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const { getMonetizationSettings } = require("./utils/monetizationConfig");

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

    const monCfg = await getMonetizationSettings(db);
    const pilotSeats = Math.max(1, Number(monCfg.school_pilot_seat_limit || 25));
    const pilotPool = Math.max(0, Number(monCfg.school_pilot_credit_pool || 250));
    const pilotDays = Math.max(1, Number(monCfg.school_pilot_validity_days || 30));
    const pilotExpiresTs = admin.firestore.Timestamp.fromDate(
      new Date(Date.now() + pilotDays * 24 * 60 * 60 * 1000)
    );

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
      seatLimit: pilotSeats,
      verificationStatus: "pilot_active",
      creditPool: pilotPool,
      subscriptionExpiresAt: pilotExpiresTs,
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

    const monCfg = await getMonetizationSettings(db);
    const enrolledBonusCredits = Math.max(
      0,
      Number(monCfg.school_enrolled_student_bonus_credits ?? 30)
    );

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
          emailVerified: loginEmail.endsWith(".akeko.app"),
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
            ai_credits: enrolledBonusCredits,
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

        try {
          await batch.commit();
        } catch (commitErr) {
          await admin.auth().deleteUser(studentUid).catch(() => {});
          throw commitErr;
        }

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
    const codeRef = db.collection("institution_join_codes").doc(rawCode);
    const codeSnap = await codeRef.get();
    if (!codeSnap.exists || codeSnap.data()?.active === false) {
      throw new HttpsError("not-found", "Invalid or inactive school class join code.");
    }

    const codeData = codeSnap.data();
    const instId = codeData.institutionId;
    const instRef = db.collection("institutions").doc(instId);
    const userRef = db.collection("users").doc(uid);

    const joinResult = await db.runTransaction(async (tx) => {
      const [instSnap, userSnap, existingMembersSnap] = await Promise.all([
        tx.get(instRef),
        tx.get(userRef),
        tx.get(instRef.collection("members").where("role", "==", "student")),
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
      tx.set(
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

      tx.set(
        userRef,
        {
          institutionId: instId,
          institution: instData.name || codeData.institutionName || "",
          classId: codeData.classId || "",
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      return {
        ok: true,
        institutionId: instId,
        institutionName: instData.name || codeData.institutionName || "School",
        className: codeData.className || "",
      };
    });

    return joinResult;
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
      const targetMemberSnap = await instRef.collection("members").doc(String(targetStudentUid)).get();
      if (!targetMemberSnap.exists || targetMemberSnap.data()?.status !== "active") {
        throw new HttpsError(
          "permission-denied",
          "Target student is not an active member of this institution."
        );
      }
      targetUids = [String(targetStudentUid)];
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

    // Fan out to studyGoals + in-app notifications in safe chunks (up to 200 students per batch)
    const CHUNK_SIZE = 200;
    for (let i = 0; i < targetUids.length; i += CHUNK_SIZE) {
      const chunk = targetUids.slice(i, i + CHUNK_SIZE);
      const chunkBatch = i === 0 ? batch : db.batch();
      chunk.forEach((studentUid) => {
        const goalRef = db.collection("studyGoals").doc();
        chunkBatch.set(goalRef, {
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
        const notifRef = db.collection("notifications").doc();
        chunkBatch.set(notifRef, {
          userId: studentUid,
          title: `New Assignment from ${instData.name || "School"}`,
          body: `${cleanTitle}${subject ? ` (${subject})` : ""} — assigned by ${creatorName}.`,
          type: "institution_assignment",
          route: "/learning",
          read: false,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      });
      await chunkBatch.commit();
    }
    if (targetUids.length === 0) {
      await batch.commit();
    }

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
      if (String(memberSnap.data()?.status || "active") !== "active") {
        throw new HttpsError(
          "failed-precondition",
          "Cannot transfer credits to a paused or removed student record."
        );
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

/**
 * Invites or provisions a Teacher, Counselor, or Co-Admin staff member for an institution.
 * If an Auth user with that email already exists, links them; otherwise creates a managed staff login.
 */
exports.inviteInstitutionStaff = onCall(
  { region: "us-central1", timeoutSeconds: 60 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in required.");
    }
    const {
      institutionId,
      fullName,
      email,
      role = "teacher",
      classId = "",
      title = "",
    } = request.data || {};

    const cleanName = typeof fullName === "string" ? fullName.trim() : "";
    const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    const staffRole = ["teacher", "counselor", "institution_admin"].includes(String(role))
      ? String(role)
      : "teacher";

    if (!institutionId || cleanName.length < 2 || !cleanEmail.includes("@")) {
      throw new HttpsError("invalid-argument", "Provide institutionId, fullName, and a valid email.");
    }

    const db = admin.firestore();
    const { instRef, instData } = await assertInstitutionStaff(db, institutionId, request.auth.uid);

    // Only the primary institution owner or an active institution_admin can invite staff
    const isOwner = instData.adminUid === request.auth.uid;
    if (!isOwner) {
      const callerMemSnap = await instRef.collection("members").doc(request.auth.uid).get();
      const callerRole = String(callerMemSnap.data()?.role || "");
      const callerStatus = String(callerMemSnap.data()?.status || "");
      if (!callerMemSnap.exists || callerStatus !== "active" || callerRole !== "institution_admin") {
        throw new HttpsError(
          "permission-denied",
          "Only an Institution Admin can invite or provision staff accounts."
        );
      }
    }

    let className = "";
    if (classId) {
      const cSnap = await instRef.collection("classes").doc(String(classId)).get();
      if (cSnap.exists) className = String(cSnap.data()?.name || "");
    }

    let staffUid = "";
    let generatedPassword = null;
    let existingAuthUser = null;
    try {
      existingAuthUser = await admin.auth().getUserByEmail(cleanEmail);
      staffUid = existingAuthUser.uid;
    } catch {
      existingAuthUser = null;
    }

    if (existingAuthUser) {
      // NEVER unilaterally overwrite an existing user's role or institutionId!
      const [existingUserSnap, existingAdminSnap] = await Promise.all([
        db.collection("users").doc(staffUid).get(),
        db.collection("admins").doc(staffUid).get(),
      ]);
      const existingUser = existingUserSnap.exists ? existingUserSnap.data() || {} : {};
      const existingRole = String(existingUser.role || "").toLowerCase();
      const isPlatformAdmin =
        existingAdminSnap.exists ||
        existingUser.isAdmin === true ||
        ["admin", "super_admin", "superadmin", "owner"].includes(existingRole) ||
        existingAuthUser.customClaims?.admin === true;

      if (isPlatformAdmin) {
        throw new HttpsError(
          "permission-denied",
          "Platform administrator accounts cannot be modified through institution staff invites."
        );
      }

      const existingInstId = String(existingUser.institutionId || "").trim();
      if (existingInstId && existingInstId !== institutionId) {
        throw new HttpsError(
          "failed-precondition",
          "This user is already affiliated with another institution."
        );
      }

      // Create a consent-gated pending invitation instead of mutating users/{staffUid}
      await instRef.collection("staff_invites").doc(staffUid).set(
        {
          uid: staffUid,
          institutionId,
          institutionName: instData.name || "",
          invitedByUid: request.auth.uid,
          role: staffRole,
          fullName: cleanName,
          email: cleanEmail,
          classId: classId || "",
          className,
          title: String(
            title ||
              (staffRole === "teacher"
                ? "Subject Teacher"
                : staffRole === "counselor"
                  ? "Guidance Counselor"
                  : "Co-Admin")
          ).trim(),
          status: "pending",
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      await db.collection("notifications").add({
        userId: staffUid,
        type: "institution_staff_invite",
        title: `Staff Invite from ${instData.name || "School"}`,
        body: `You were invited to join ${instData.name || "an institution"} as ${staffRole.replace("_", " ")}.`,
        route: "/settings",
        read: false,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      return {
        ok: true,
        pendingConsent: true,
        staffUid,
        fullName: cleanName,
        email: cleanEmail,
        role: staffRole,
        generatedPassword: null,
        message: "Invitation sent. Existing account holders must accept before their role changes.",
      };
    }

    const prefix = sanitizeCode(instData.shortCode || instData.name, "STF", 4);
    generatedPassword = `${prefix}-${generatePin(6)}`;
    const isSyntheticDomain = cleanEmail.endsWith(".akeko.app");
    const created = await admin.auth().createUser({
      email: cleanEmail,
      password: generatedPassword,
      displayName: cleanName,
      emailVerified: isSyntheticDomain,
    });
    staffUid = created.uid;

    const batch = db.batch();
    batch.set(
      instRef.collection("members").doc(staffUid),
      {
        uid: staffUid,
        institutionId,
        role: staffRole,
        status: "active",
        fullName: cleanName,
        email: cleanEmail,
        classId: classId || "",
        className,
        title: String(title || (staffRole === "teacher" ? "Subject Teacher" : staffRole === "counselor" ? "Guidance Counselor" : "Co-Admin")).trim(),
        enrolledAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    batch.set(
      db.collection("users").doc(staffUid),
      {
        fullName: cleanName,
        displayName: cleanName,
        email: cleanEmail,
        role: staffRole === "counselor" ? "teacher" : staffRole,
        institutionId,
        institution: instData.name || "",
        onboardingCompleted: true,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    await batch.commit();

    return {
      ok: true,
      staffUid,
      fullName: cleanName,
      email: cleanEmail,
      role: staffRole,
      generatedPassword,
    };
  }
);

/**
 * Updates an enrolled student or staff member (class transfer, pause, resume, remove, credit cap)
 * AND keeps `users/{uid}` in sync (clearing `institutionId` & `classId` when removed so
 * removed students are cleanly decoupled from Firestore rules).
 */
exports.manageInstitutionMember = onCall(
  { region: "us-central1", timeoutSeconds: 30 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in required.");
    }
    const {
      institutionId,
      memberUid,
      classId,
      className,
      stream,
      status,
      monthlyCreditCap,
    } = request.data || {};

    if (!institutionId || !memberUid) {
      throw new HttpsError("invalid-argument", "institutionId and memberUid are required.");
    }

    const db = admin.firestore();
    const { instRef, instData } = await assertInstitutionStaff(db, institutionId, request.auth.uid);

    if (memberUid === instData.adminUid && (status === "removed" || status === "paused")) {
      throw new HttpsError("failed-precondition", "Cannot pause or remove the primary institution owner.");
    }

    const memRef = instRef.collection("members").doc(String(memberUid));
    const targetMemSnap = await memRef.get();
    const targetRole = String(targetMemSnap.data()?.role || "student");
    if (targetRole !== "student" && request.auth.uid !== instData.adminUid) {
      const callerMemSnap = await instRef.collection("members").doc(request.auth.uid).get();
      if (String(callerMemSnap.data()?.role || "") !== "institution_admin") {
        throw new HttpsError(
          "permission-denied",
          "Only an Institution Admin can modify staff members."
        );
      }
    }
    const userRef = db.collection("users").doc(String(memberUid));
    const memPatch = { updatedAt: admin.firestore.FieldValue.serverTimestamp() };
    const userPatch = { updatedAt: admin.firestore.FieldValue.serverTimestamp() };

    if (classId !== undefined) {
      memPatch.classId = String(classId);
      userPatch.classId = String(classId);
    }
    if (className !== undefined) memPatch.className = String(className);
    if (stream !== undefined) {
      memPatch.stream = String(stream);
      userPatch.academicStream = String(stream);
    }
    if (monthlyCreditCap !== undefined) {
      memPatch.monthlyCreditCap = Math.max(0, Math.min(5000, Math.floor(Number(monthlyCreditCap) || 0)));
    }
    if (status && ["active", "paused", "removed"].includes(String(status))) {
      memPatch.status = String(status);
      if (status === "removed") {
        userPatch.institutionId = admin.firestore.FieldValue.delete();
        userPatch.classId = admin.firestore.FieldValue.delete();
      }
    }

    const batch = db.batch();
    batch.update(memRef, memPatch);
    batch.set(userRef, userPatch, { merge: true });
    await batch.commit();

    return { ok: true, memberUid, status: memPatch.status || null };
  }
);

/**
 * Resets the login PIN/password for a school-provisioned managed student account.
 */
exports.resetInstitutionStudentPassword = onCall(
  { region: "us-central1", timeoutSeconds: 30 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in required.");
    }
    const { institutionId, studentUid, newPassword } = request.data || {};
    if (!institutionId || !studentUid) {
      throw new HttpsError("invalid-argument", "institutionId and studentUid are required.");
    }

    const db = admin.firestore();
    const { instRef, instData } = await assertInstitutionStaff(db, institutionId, request.auth.uid);

    const memSnap = await instRef.collection("members").doc(String(studentUid)).get();
    if (!memSnap.exists || memSnap.data()?.isManagedAccount !== true) {
      throw new HttpsError(
        "permission-denied",
        "Password reset is only available for school-managed student accounts."
      );
    }

    const prefix = sanitizeCode(instData.shortCode || instData.name, "AKE", 4);
    const rawNew = typeof newPassword === "string" ? newPassword.trim() : "";
    const finalPassword = rawNew.length >= 6 ? rawNew : `${prefix}-${generatePin(6)}`;

    await admin.auth().updateUser(String(studentUid), { password: finalPassword });
    return { ok: true, studentUid, newPassword: finalPassword };
  }
);

/**
 * Server-side Institution Cohort Summary & Assignment Completion Aggregator.
 * Eliminates the client-side N+1 read storm for schools with large student rosters.
 */
exports.getInstitutionCohortSummary = onCall(
  { region: "us-central1", timeoutSeconds: 60, memory: "512MiB" },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in required.");
    }
    const institutionId = String(request.data?.institutionId || "").trim();
    if (!institutionId) {
      throw new HttpsError("invalid-argument", "institutionId is required.");
    }

    const db = admin.firestore();
    const { instRef, instData } = await assertInstitutionStaff(db, institutionId, request.auth.uid);

    const [classesSnap, membersSnap, assignSnap] = await Promise.all([
      instRef.collection("classes").get(),
      instRef.collection("members").get(),
      instRef.collection("assignments").get(),
    ]);

    const classes = classesSnap.docs
      .map((d) => {
        const c = d.data() || {};
        return {
          id: d.id,
          name: String(c.name || "Untitled Class"),
          level: String(c.level || ""),
          stream: String(c.stream || ""),
          subjects: Array.isArray(c.subjects) ? c.subjects.map(String) : [],
          joinCode: String(c.joinCode || ""),
          teacherName: String(c.teacherName || ""),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    const classMap = new Map(classes.map((c) => [c.id, c]));
    const activeMembers = membersSnap.docs
      .map((d) => ({ id: d.id, data: d.data() || {} }))
      .filter((m) => String(m.data.status || "active") !== "removed");

    const staff = [];
    const studentMembers = [];
    for (const m of activeMembers) {
      const role = String(m.data.role || "student");
      if (role !== "student") {
        staff.push({
          uid: m.id,
          institutionId,
          role,
          status: m.data.status === "paused" ? "paused" : "active",
          fullName: String(m.data.fullName || "Staff"),
          email: String(m.data.email || ""),
          classId: String(m.data.classId || ""),
          className: String(m.data.className || ""),
          title: String(m.data.title || ""),
        });
      } else {
        studentMembers.push(m);
      }
    }

    const studentUids = studentMembers.map((s) => s.id);
    const userDocsMap = new Map();
    // Batch-fetch users using getAll in chunks of 100
    for (let i = 0; i < studentUids.length; i += 100) {
      const chunk = studentUids.slice(i, i + 100);
      const refs = chunk.map((id) => db.collection("users").doc(id));
      if (refs.length > 0) {
        const snaps = await db.getAll(...refs);
        snaps.forEach((s) => {
          if (s.exists) userDocsMap.set(s.id, s.data() || {});
        });
      }
    }

    // Batch-fetch exam sessions using `in` queries of 30 UIDs (instead of 1 query per student)
    const examsByUid = new Map();
    for (let i = 0; i < studentUids.length; i += 30) {
      const chunk = studentUids.slice(i, i + 30);
      if (chunk.length === 0) continue;
      const snap = await db
        .collection("exam_prep")
        .doc("sessions")
        .collection("items")
        .where("user_id", "in", chunk)
        .limit(600)
        .get()
        .catch(() => null);
      if (snap) {
        snap.docs.forEach((d) => {
          const ex = d.data() || {};
          const uid = String(ex.user_id || "");
          if (!uid) return;
          const arr = examsByUid.get(uid) || [];
          arr.push(ex);
          examsByUid.set(uid, arr);
        });
      }
    }

    // Fetch assignment completion counts from studyGoals
    const assignIds = assignSnap.docs.map((d) => d.id);
    const completedByAssignId = new Map();
    for (let i = 0; i < assignIds.length; i += 30) {
      const chunk = assignIds.slice(i, i + 30);
      if (chunk.length === 0) continue;
      const gSnap = await db
        .collection("studyGoals")
        .where("assignmentId", "in", chunk)
        .limit(800)
        .get()
        .catch(() => null);
      if (gSnap) {
        gSnap.docs.forEach((gd) => {
          const g = gd.data() || {};
          const aid = String(g.assignmentId || "");
          if (!aid) return;
          if (g.status === "completed" || Number(g.progress || 0) >= 100) {
            completedByAssignId.set(aid, (completedByAssignId.get(aid) || 0) + 1);
          }
        });
      }
    }

    const fiveDaysAgoMs = Date.now() - 5 * 24 * 60 * 60 * 1000;
    const cohortSubjectStats = new Map();
    let totalExamsCompleted = 0;
    let cohortPercentSum = 0;
    let cohortStudentsWithScores = 0;

    const students = studentMembers.map(({ id: uid, data: m }) => {
      const u = userDocsMap.get(uid) || {};
      const exList = examsByUid.get(uid) || [];

      let completedExams = 0;
      let percentSum = 0;
      let scoredCount = 0;
      let lastActiveMs = 0;
      const perSub = new Map();

      exList.forEach((ex) => {
        const dt = ex.last_updated?.toMillis
          ? ex.last_updated.toMillis()
          : ex.created_at?.toMillis
            ? ex.created_at.toMillis()
            : 0;
        if (dt > lastActiveMs) lastActiveMs = dt;
        if (String(ex.status || "") === "completed") {
          completedExams += 1;
          const score = typeof ex.score === "number" ? ex.score : undefined;
          const total = typeof ex.total === "number" ? ex.total : undefined;
          if (score !== undefined && total !== undefined && total > 0) {
            const pct = Math.round((score / total) * 100);
            percentSum += pct;
            scoredCount += 1;
            const sub = String(ex.subject || "General");
            const prevSub = perSub.get(sub) || { sum: 0, count: 0 };
            perSub.set(sub, { sum: prevSub.sum + pct, count: prevSub.count + 1 });

            const cPrev = cohortSubjectStats.get(sub) || {
              sumPercent: 0,
              attempts: 0,
              studentSet: new Set(),
            };
            cPrev.sumPercent += pct;
            cPrev.attempts += 1;
            cPrev.studentSet.add(uid);
            cohortSubjectStats.set(sub, cPrev);
          }
        }
      });

      totalExamsCompleted += completedExams;
      const avgExamPercent = scoredCount > 0 ? Math.round(percentSum / scoredCount) : null;
      if (avgExamPercent !== null) {
        cohortPercentSum += avgExamPercent;
        cohortStudentsWithScores += 1;
      }

      const subjectAverages = {};
      perSub.forEach((v, k) => {
        subjectAverages[k] = Math.round(v.sum / v.count);
      });

      let isAtRisk = false;
      let atRiskReason;
      if (avgExamPercent !== null && avgExamPercent < 50) {
        isAtRisk = true;
        atRiskReason = `CBT average ${avgExamPercent}% (< 50%)`;
      } else if (lastActiveMs > 0 && lastActiveMs < fiveDaysAgoMs) {
        isAtRisk = true;
        atRiskReason = "Inactive for 5+ days";
      } else if (completedExams === 0) {
        isAtRisk = true;
        atRiskReason = "No CBT mock completed yet";
      }

      const cls = classMap.get(String(m.classId || ""));
      return {
        uid,
        institutionId,
        role: "student",
        status: m.status === "paused" ? "paused" : "active",
        fullName: String(u.fullName || u.displayName || m.fullName || "Student"),
        email: String(u.email || m.email || ""),
        classId: String(m.classId || ""),
        className: cls?.name || String(m.className || "Unassigned"),
        stream: String(u.academicStream || m.stream || cls?.stream || ""),
        educationLevel: String(u.educationLevel || m.educationLevel || "Secondary"),
        currentSubjects: Array.isArray(u.currentSubjects)
          ? u.currentSubjects.map(String)
          : Array.isArray(m.currentSubjects)
            ? m.currentSubjects.map(String)
            : [],
        isManagedAccount: Boolean(m.isManagedAccount || u.isManagedAccount),
        monthlyCreditCap: Number(m.monthlyCreditCap || 50),
        aiCredits: typeof u.ai_credits === "number" ? u.ai_credits : 0,
        careerPathChoice: u.careerPathChoice ? String(u.careerPathChoice) : undefined,
        specialization: u.specialization ? String(u.specialization) : undefined,
        discipline: u.discipline ? String(u.discipline) : undefined,
        completedExams,
        avgExamPercent,
        lastActiveMs,
        isAtRisk,
        atRiskReason,
        subjectAverages,
      };
    });

    students.sort((a, b) => a.fullName.localeCompare(b.fullName));

    const assignments = assignSnap.docs
      .map((d) => {
        const a = d.data() || {};
        const dueMs = a.dueDate?.toMillis ? a.dueDate.toMillis() : 0;
        return {
          id: d.id,
          title: String(a.title || "Assigned Mock"),
          classId: String(a.classId || "all"),
          className: String(a.className || "All Classes"),
          examType: String(a.examType || "JAMB"),
          subject: String(a.subject || ""),
          questionCount: Number(a.questionCount || 40),
          targetCount: Number(a.targetCount || 0),
          completedCount: completedByAssignId.get(d.id) || 0,
          dueDateIso: dueMs ? new Date(dueMs).toISOString() : null,
          createdByName: String(a.createdByName || "Staff"),
          status: String(a.status || "active"),
        };
      })
      .reverse();

    const subjectMatrix = Array.from(cohortSubjectStats.entries())
      .map(([subject, s]) => ({
        subject,
        avgPercent: Math.round(s.sumPercent / s.attempts),
        attempts: s.attempts,
        studentsTested: s.studentSet.size,
      }))
      .sort((a, b) => a.avgPercent - b.avgPercent);

    return {
      ok: true,
      institution: {
        id: instRef.id,
        name: String(instData.name || "School Portal"),
        shortCode: String(instData.shortCode || "SCH"),
        institutionType: String(instData.institutionType || "Secondary School"),
        country: String(instData.country || "Nigeria"),
        state: String(instData.state || ""),
        city: String(instData.city || ""),
        officialEmail: String(instData.officialEmail || ""),
        phone: String(instData.phone || ""),
        adminUid: String(instData.adminUid || ""),
        adminName: String(instData.adminName || "Admin"),
        adminTitle: String(instData.adminTitle || "Coordinator"),
        estimatedStudents: Number(instData.estimatedStudents || 0),
        seatLimit: Number(instData.seatLimit || 25),
        verificationStatus: instData.verificationStatus === "verified" ? "verified" : "pilot_active",
        creditPool: Number(instData.creditPool || 0),
        subjects: Array.isArray(instData.subjects) ? instData.subjects.map(String) : [],
      },
      classes,
      students,
      staff,
      assignments,
      cohortAvgPercent:
        cohortStudentsWithScores > 0 ? Math.round(cohortPercentSum / cohortStudentsWithScores) : null,
      atRiskCount: students.filter((s) => s.isAtRisk && s.status === "active").length,
      totalExamsCompleted,
      subjectMatrix,
    };
  }
);
