const { onCall, HttpsError } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");

/**
 * Helper to delete query results in safe <= 400-doc batches.
 */
async function deleteQueryInBatches(db, queryRef) {
  let deleted = 0;
  for (let page = 0; page < 25; page++) {
    const snap = await queryRef.limit(400).get();
    if (snap.empty) break;
    const batch = db.batch();
    snap.docs.forEach((docSnap) => batch.delete(docSnap.ref));
    await batch.commit();
    deleted += snap.size;
    if (snap.size < 400) break;
  }
  return deleted;
}

/**
 * Self-service NDPR / NDPA Right-to-Erasure account deletion.
 * Verifies caller identity, recursively purges `users/{uid}` and all subcollections,
 * removes user-owned top-level records (resumes, public profile, username reservation,
 * family links, study plans/tasks/goals, notifications, institution membership),
 * deletes user-owned Cloud Storage files, writes a minimal non-PII deletion audit record,
 * and removes the Firebase Auth user.
 */
exports.deleteOwnAccount = onCall(
  { region: "us-central1", timeoutSeconds: 180, memory: "512MiB" },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError("unauthenticated", "Sign in before deleting your account.");
    }

    const confirmation = String(request.data?.confirmation || "").trim();
    if (confirmation !== "DELETE") {
      throw new HttpsError(
        "invalid-argument",
        'Type "DELETE" to permanently confirm account deletion.'
      );
    }

    const reason =
      typeof request.data?.reason === "string"
        ? request.data.reason.trim().slice(0, 300)
        : "";

    const db = admin.firestore();
    const userRef = db.collection("users").doc(uid);
    const userSnap = await userRef.get();
    const userData = userSnap.exists ? userSnap.data() || {} : {};
    const role = String(userData.role || "student").toLowerCase();

    // Prevent accidental deletion of platform admin accounts via self-service
    if (role === "admin" || role === "super_admin" || userData.isAdmin === true) {
      throw new HttpsError(
        "permission-denied",
        "Admin accounts cannot be deleted from self-service settings."
      );
    }

    // 1. Write minimal non-PII NDPR erasure audit log
    const auditRef = db.collection("account_deletion_logs").doc(`${uid.slice(0, 8)}_${Date.now()}`);
    await auditRef.set({
      uidHash: uid.slice(0, 8),
      role,
      reason,
      deletedAt: admin.firestore.FieldValue.serverTimestamp(),
      source: "self_service_ndpr",
    });

    // 2. Delete top-level user-owned documents & links in safe batches
    await Promise.all([
      deleteQueryInBatches(db, db.collection("parent_child_links").where("childUid", "==", uid)),
      deleteQueryInBatches(db, db.collection("parent_child_links").where("parentUid", "==", uid)),
      deleteQueryInBatches(db, db.collection("resumes").where("userId", "==", uid)),
      deleteQueryInBatches(db, db.collection("notifications").where("userId", "==", uid)),
      deleteQueryInBatches(db, db.collection("study_plans").where("userId", "==", uid)),
      deleteQueryInBatches(db, db.collection("study_tasks").where("userId", "==", uid)),
      deleteQueryInBatches(db, db.collection("studyGoals").where("userId", "==", uid)),
      db.collection("public_profiles").doc(uid).delete().catch(() => {}),
      userData.username
        ? db.collection("username_directory").doc(String(userData.username).toLowerCase()).delete().catch(() => {})
        : Promise.resolve(),
      userData.institutionId
        ? db
            .collection("institutions")
            .doc(String(userData.institutionId))
            .collection("members")
            .doc(uid)
            .delete()
            .catch(() => {})
        : Promise.resolve(),
    ]);

    // 3. Recursively delete users/{uid} and ALL nested subcollections (sessions, syllabuses, weaknesses, etc.)
    if (typeof db.recursiveDelete === "function") {
      await db.recursiveDelete(userRef);
    } else if (userSnap.exists) {
      await userRef.delete();
    }

    // 4. Best-effort deletion of user-owned Cloud Storage prefixes
    try {
      const bucket = admin.storage().bucket();
      const prefixes = [
        `users/${uid}/`,
        `resumes/${uid}/`,
        `posts/${uid}/`,
        `profile_pictures/resume_${uid}_`,
        `user_avatars/avatar_${uid}_`,
      ];
      await Promise.all(
        prefixes.map((prefix) => bucket.deleteFiles({ prefix, force: true }).catch(() => {}))
      );
    } catch (storageErr) {
      console.warn("[deleteOwnAccount] Non-fatal Storage cleanup warning:", storageErr.message);
    }

    // 5. Delete Firebase Auth record last
    try {
      await admin.auth().deleteUser(uid);
    } catch (err) {
      if (err?.code !== "auth/user-not-found") {
        throw new HttpsError(
          "internal",
          "Profile removed, but auth account deletion failed. Please contact support."
        );
      }
    }

    return { ok: true, erasureComplete: true };
  }
);
