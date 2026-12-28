"use client";

import { updateProfile } from "firebase/auth";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import {
  callCloudFunction,
  getFirebaseAuth,
  getFirebaseDb,
  getFirebaseStorage,
} from "@/lib/firebase/client";

const ALLOWED_AVATAR_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
]);
const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB

const PROTECTED_USER_KEYS = new Set([
  "ai_credits",
  "is_unlimited",
  "ai_unlimited",
  "verified",
  "isAdmin",
  "role",
]);

export interface InstitutionSyncPayload {
  institutionId?: string;
  name?: string;
  institutionType?: string;
  phone?: string;
  country?: string;
  state?: string;
  city?: string;
}

export async function uploadProfileAvatar(uid: string, file: File): Promise<string> {
  if (!ALLOWED_AVATAR_TYPES.has(file.type.toLowerCase())) {
    throw new Error("Please select a JPG, PNG, WebP, or GIF image.");
  }
  if (file.size > MAX_AVATAR_BYTES) {
    throw new Error("Profile photo must be smaller than 5 MB.");
  }

  const storage = getFirebaseStorage();
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-60);
  const storagePath = `user_avatars/avatar_${uid}_${Date.now()}_${safeName}`;
  const storageRef = ref(storage, storagePath);

  await uploadBytes(storageRef, file, {
    contentType: file.type || "image/jpeg",
    cacheControl: "public,max-age=31536000",
  });
  const downloadUrl = await getDownloadURL(storageRef);

  const db = getFirebaseDb();
  await setDoc(
    doc(db, "users", uid),
    {
      profileImage: downloadUrl,
      photoURL: downloadUrl,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  const auth = getFirebaseAuth();
  if (auth.currentUser && auth.currentUser.uid === uid) {
    try {
      await updateProfile(auth.currentUser, { photoURL: downloadUrl });
    } catch {
      // Non-fatal: Firestore profileImage is already updated
    }
  }

  return downloadUrl;
}

export async function removeProfileAvatar(uid: string): Promise<void> {
  const db = getFirebaseDb();
  await setDoc(
    doc(db, "users", uid),
    {
      profileImage: "",
      photoURL: "",
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  const auth = getFirebaseAuth();
  if (auth.currentUser && auth.currentUser.uid === uid) {
    try {
      await updateProfile(auth.currentUser, { photoURL: "" });
    } catch {
      // Non-fatal
    }
  }
}

export async function saveUserProfileSection(
  uid: string,
  updates: Record<string, unknown>,
  institutionSync?: InstitutionSyncPayload
): Promise<void> {
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(updates)) {
    if (value === undefined || PROTECTED_USER_KEYS.has(key)) continue;
    sanitized[key] = value;
  }

  const db = getFirebaseDb();
  await setDoc(
    doc(db, "users", uid),
    {
      ...sanitized,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  if (typeof sanitized.fullName === "string" && sanitized.fullName.trim()) {
    const auth = getFirebaseAuth();
    if (auth.currentUser && auth.currentUser.uid === uid) {
      try {
        await updateProfile(auth.currentUser, {
          displayName: sanitized.fullName.trim(),
        });
      } catch {
        // Non-fatal
      }
    }
  }

  if (institutionSync?.institutionId) {
    const instUpdates: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (institutionSync.name?.trim()) instUpdates.name = institutionSync.name.trim();
    if (institutionSync.institutionType?.trim()) {
      instUpdates.institutionType = institutionSync.institutionType.trim();
    }
    if (institutionSync.phone !== undefined) instUpdates.phone = institutionSync.phone.trim();
    if (institutionSync.country !== undefined) instUpdates.country = institutionSync.country.trim();
    if (institutionSync.state !== undefined) instUpdates.state = institutionSync.state.trim();
    if (institutionSync.city !== undefined) instUpdates.city = institutionSync.city.trim();

    if (Object.keys(instUpdates).length > 1) {
      try {
        await updateDoc(doc(db, "institutions", institutionSync.institutionId), instUpdates);
      } catch {
        // Non-fatal if caller is not institution staff with edit rights
      }
    }
  }
}

export async function exportUserNdprData(uid: string): Promise<Record<string, unknown>> {
  const db = getFirebaseDb();

  const [userRes, resumesRes, plansRes, linksAsChildRes, linksAsParentRes] =
    await Promise.allSettled([
      getDoc(doc(db, "users", uid)),
      getDocs(query(collection(db, "resumes"), where("userId", "==", uid))),
      getDocs(query(collection(db, "study_plans"), where("userId", "==", uid))),
      getDocs(query(collection(db, "parent_child_links"), where("childUid", "==", uid))),
      getDocs(query(collection(db, "parent_child_links"), where("parentUid", "==", uid))),
    ]);

  const serializeDocs = (
    settled: PromiseSettledResult<{ docs: Array<{ id: string; data: () => Record<string, unknown> }> }>
  ) =>
    settled.status === "fulfilled"
      ? settled.value.docs.map((d) => ({ id: d.id, ...d.data() }))
      : [];

  return {
    exportedAt: new Date().toISOString(),
    standard: "NDPR Data Portability Export (Akeko+)",
    uid,
    profile:
      userRes.status === "fulfilled" && userRes.value.exists() ? userRes.value.data() : null,
    resumes: serializeDocs(resumesRes),
    studyPlans: serializeDocs(plansRes),
    familyLinks: [
      ...serializeDocs(linksAsChildRes),
      ...serializeDocs(linksAsParentRes),
    ],
  };
}

export async function deleteOwnUserAccount(
  confirmation: string,
  reason?: string
): Promise<{ ok: boolean }> {
  const fn = callCloudFunction<
    { confirmation: string; reason?: string },
    { ok: boolean }
  >("deleteOwnAccount");
  const result = await fn({ confirmation, reason });
  return result.data;
}
