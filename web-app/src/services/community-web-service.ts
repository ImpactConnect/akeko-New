"use client";

import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import {
  callCloudFunction,
  getFirebaseDb,
  getFirebaseStorage,
} from "@/lib/firebase/client";
import type { PeerChallengeItem } from "@/services/exam-web-service";

export type StudyGroupOwnerRole = "admin" | "mentor" | "sponsor" | "institution" | "parent";
export type StudyGroupAccessMode =
  | "open"
  | "sponsor_code"
  | "sponsor_beneficiaries"
  | "invite_only"
  | "institution_class"
  | "family_private";
export type StudyGroupTargetStage = "jss" | "ss" | "undergraduate" | "graduate" | "all";

export type GroupPostKind =
  | "discussion"
  | "topic_share"
  | "tutor_recap"
  | "milestone"
  | "report_share"
  | "doubt_qa"
  | "poll"
  | "voice_note"
  | "video_link"
  | "file_share"
  | "syllabus_update"
  | "cbt_announcement"
  | "cbt_result";

export interface GroupSyllabusTopic {
  id: string;
  week: number;
  title: string;
  objectives: string[];
}

export interface GroupSyllabusData {
  title: string;
  subject: string;
  level?: string;
  topics: GroupSyllabusTopic[];
  updatedAtIso?: string;
}

export interface WebCommunityHub {
  id: string;
  name: string;
  description: string;
  category: string;
  subject: string;
  topics: string[];
  memberCount: number;
  joined?: boolean;
  memberRole?: string;
  isPrivate: boolean;
  groupType: string;
  ownerRole: StudyGroupOwnerRole;
  creatorId?: string;
  creatorName?: string;
  organizationName?: string | null;
  accessMode: StudyGroupAccessMode;
  targetStage: StudyGroupTargetStage;
  linkedSponsorCodes: string[];
  inviteCode?: string;
  inviteRevoked?: boolean;
  syllabus?: GroupSyllabusData | null;
  activeChallengeCode?: string | null;
}

export interface PollOptionItem {
  id: string;
  text: string;
  votes: number;
}

export interface WebPostComment {
  id: string;
  authorId: string;
  authorName: string;
  authorRole: string;
  text: string;
  isAiVerified?: boolean;
  createdAtText: string;
}

export interface WebCommunityPost {
  id: string;
  authorId: string;
  authorName: string;
  authorRole: string;
  text: string;
  hubId?: string;
  category?: string;
  postKind: GroupPostKind;
  attachment?: Record<string, unknown> | null;
  pollOptions?: PollOptionItem[];
  pollCorrectIndex?: number | null;
  pollExplanation?: string | null;
  userVotes?: Record<string, number>;
  verifiedAnswerCommentId?: string | null;
  likeCount: number;
  likedBy: string[];
  commentCount: number;
  createdAtText: string;
  createdAtMs: number;
}

export interface WebHubResource {
  id: string;
  title: string;
  fileName: string;
  fileUrl: string;
  mimeType: string;
  sizeBytes?: number;
  subject?: string;
  uploadedBy: string;
  uploadedByName: string;
  createdAtText: string;
}

export interface WebHubEvent {
  id: string;
  title: string;
  description?: string;
  startTimeText: string;
  startTimeMs: number;
  locationOrLink?: string;
  rsvpUids: string[];
}

export interface CoStudyPresenceItem {
  uid: string;
  name: string;
  topic: string;
  endsAtMs: number;
}

export interface GroupMemberItem {
  uid: string;
  name: string;
  role: string;
  joinedAtText: string;
}

export interface EligibleInviteeItem {
  uid: string;
  name: string;
  email: string;
  level: string;
  tag: string;
}

export interface AvailableSponsorCodeItem {
  code: string;
  sponsorName: string;
  usedCount: number;
  maxUses: number;
  active: boolean;
}

export interface GroupInvitePreview {
  id: string;
  name: string;
  description: string;
  subject: string;
  ownerRole: string;
  creatorName: string;
  organizationName?: string | null;
  targetStage: string;
  memberCount: number;
  isPrivate: boolean;
  accessMode: string;
  alreadyMember: boolean;
}

export interface WebConversation {
  id: string;
  otherUserId: string;
  otherUserName: string;
  lastMessage: string;
  unreadCount: number;
}

export interface WebDirectMessage {
  id: string;
  senderId: string;
  text: string;
  createdAtText: string;
}

function fmtShortDate(ts: unknown): string {
  const dt =
    ts && typeof ts === "object" && "toDate" in ts
      ? (ts as { toDate: () => Date }).toDate()
      : null;
  if (!dt) return "Just now";
  return new Intl.DateTimeFormat("en-NG", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(dt);
}

function parseTsMs(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === "object" && ts !== null && "toMillis" in ts) {
    return Number((ts as { toMillis: () => number }).toMillis()) || 0;
  }
  if (typeof ts === "string") {
    const ms = Date.parse(ts);
    return Number.isNaN(ms) ? 0 : ms;
  }
  return 0;
}

/**
 * Converts a YouTube, Vimeo, or Loom link into an inline-embeddable iframe URL.
 */
export function resolveEmbeddableVideoUrl(rawUrl: string): {
  provider: "youtube" | "vimeo" | "loom" | "link";
  embedUrl: string;
  originalUrl: string;
} | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  let url: URL;
  try {
    url = new URL(trimmed.startsWith("http") ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();

  if (host.includes("youtube.com") || host.includes("youtu.be")) {
    let vid = "";
    if (host.includes("youtu.be")) {
      vid = url.pathname.replace(/^\//, "").split("/")[0];
    } else if (url.pathname.startsWith("/shorts/")) {
      vid = url.pathname.split("/")[2] || "";
    } else if (url.pathname.startsWith("/embed/")) {
      vid = url.pathname.split("/")[2] || "";
    } else {
      vid = url.searchParams.get("v") || "";
    }
    if (vid) {
      return {
        provider: "youtube",
        embedUrl: `https://www.youtube.com/embed/${vid}`,
        originalUrl: url.toString(),
      };
    }
  }

  if (host.includes("vimeo.com")) {
    const match = url.pathname.match(/\/(\d+)/);
    if (match?.[1]) {
      return {
        provider: "vimeo",
        embedUrl: `https://player.vimeo.com/video/${match[1]}`,
        originalUrl: url.toString(),
      };
    }
  }

  if (host.includes("loom.com")) {
    const match = url.pathname.match(/\/share\/([a-zA-Z0-9]+)/);
    if (match?.[1]) {
      return {
        provider: "loom",
        embedUrl: `https://www.loom.com/embed/${match[1]}`,
        originalUrl: url.toString(),
      };
    }
  }

  return {
    provider: "link",
    embedUrl: url.toString(),
    originalUrl: url.toString(),
  };
}

function normalizePostDoc(id: string, data: Record<string, unknown>): WebCommunityPost {
  const rawPoll = Array.isArray(data.pollOptions)
    ? (data.pollOptions as Array<Record<string, unknown>>).map((o, idx) => ({
        id: String(o.id || `opt_${idx}`),
        text: String(o.text || o.label || ""),
        votes: Number(o.votes || 0),
      }))
    : undefined;

  return {
    id,
    authorId: String(data.authorId || ""),
    authorName: String(data.authorName || "Akeko Scholar"),
    authorRole: String(data.authorRole || "student"),
    text: String(data.text || ""),
    hubId: data.hubId ? String(data.hubId) : undefined,
    category: data.category ? String(data.category) : undefined,
    postKind: (data.postKind as GroupPostKind) || "discussion",
    attachment: (data.attachment as Record<string, unknown> | null) || null,
    pollOptions: rawPoll,
    pollCorrectIndex:
      typeof data.pollCorrectIndex === "number" ? data.pollCorrectIndex : null,
    pollExplanation: data.pollExplanation ? String(data.pollExplanation) : null,
    userVotes: (data.userVotes as Record<string, number>) || {},
    verifiedAnswerCommentId: data.verifiedAnswerCommentId
      ? String(data.verifiedAnswerCommentId)
      : null,
    likeCount: Number(data.likeCount || 0),
    likedBy: Array.isArray(data.likedBy) ? data.likedBy.map(String) : [],
    commentCount: Number(data.commentCount || 0),
    createdAtText: fmtShortDate(data.createdAt),
    createdAtMs: parseTsMs(data.createdAt),
  };
}

// =========================================================================
// STUDY GROUPS FETCH & MEMBERSHIP
// =========================================================================
export async function fetchCommunityHubs(uid?: string): Promise<WebCommunityHub[]> {
  const db = getFirebaseDb();
  const snap = await getDocs(query(collection(db, "communityHubs"), limit(50)));
  const joinedMap = new Map<string, string>();
  if (uid) {
    try {
      const joinedSnap = await getDocs(
        query(collection(db, "users", uid, "joinedHubs"), limit(50))
      );
      joinedSnap.docs.forEach((d) => {
        joinedMap.set(d.id, String(d.data()?.role || "member"));
      });
    } catch {
      // ignore
    }
  }
  return snap.docs.map((d) => {
    const data = d.data() || {};
    const ownerRoleRaw = String(data.ownerRole || "admin").toLowerCase();
    const ownerRole: StudyGroupOwnerRole =
      ownerRoleRaw === "sponsor" ||
      ownerRoleRaw === "mentor" ||
      ownerRoleRaw === "institution" ||
      ownerRoleRaw === "parent"
        ? ownerRoleRaw
        : "admin";
    const isPrivate = Boolean(data.isPrivate);
    const accessMode: StudyGroupAccessMode =
      (data.accessMode as StudyGroupAccessMode) || (isPrivate ? "invite_only" : "open");
    const targetStage: StudyGroupTargetStage =
      (["jss", "ss", "undergraduate", "graduate", "all"].includes(
        String(data.targetStage || "")
      )
        ? String(data.targetStage)
        : "all") as StudyGroupTargetStage;

    return {
      id: d.id,
      name: String(data.name || data.title || "Akeko Study Group"),
      description: String(data.description || ""),
      category: String(data.category || data.subject || "Academic"),
      subject: String(data.subject || data.category || "General Studies"),
      topics: Array.isArray(data.topics) ? data.topics.map(String) : [],
      memberCount: Number(data.memberCount || data.membersCount || 0),
      joined: joinedMap.has(d.id) || (Boolean(uid) && data.creatorId === uid),
      memberRole:
        data.creatorId === uid ? "admin" : joinedMap.get(d.id) || undefined,
      isPrivate,
      groupType: String(data.groupType || "study_group"),
      ownerRole,
      creatorId: data.creatorId ? String(data.creatorId) : undefined,
      creatorName: data.creatorName ? String(data.creatorName) : undefined,
      organizationName: data.organizationName ? String(data.organizationName) : null,
      accessMode,
      targetStage,
      linkedSponsorCodes: Array.isArray(data.linkedSponsorCodes)
        ? data.linkedSponsorCodes.map(String)
        : [],
      inviteCode: data.inviteCode ? String(data.inviteCode) : undefined,
      inviteRevoked: Boolean(data.inviteRevoked),
      syllabus: (data.syllabus as GroupSyllabusData | null) || null,
      activeChallengeCode: data.activeChallengeCode
        ? String(data.activeChallengeCode)
        : null,
    };
  });
}

export async function toggleJoinHub(uid: string, hubId: string, currentlyJoined: boolean) {
  const db = getFirebaseDb();
  const batch = writeBatch(db);
  const userHubRef = doc(db, "users", uid, "joinedHubs", hubId);
  const hubRef = doc(db, "communityHubs", hubId);
  const memberRef = doc(db, "communityHubs", hubId, "members", uid);

  if (currentlyJoined) {
    batch.delete(userHubRef);
    batch.delete(memberRef);
    batch.update(hubRef, { memberCount: increment(-1) });
  } else {
    batch.set(userHubRef, { hubId, joinedAt: serverTimestamp(), role: "member" });
    batch.set(memberRef, { uid, joinedAt: serverTimestamp(), role: "member" });
    batch.update(hubRef, { memberCount: increment(1) });
  }
  await batch.commit();
}

export async function fetchUserRedeemedSponsorCodes(uid: string): Promise<string[]> {
  const db = getFirebaseDb();
  const snap = await getDocs(
    query(collection(db, "users", uid, "redeemed_codes"), limit(50))
  ).catch(() => null);
  if (!snap) return [];
  return snap.docs.map((d) => d.id.toUpperCase());
}

// =========================================================================
// ENCLOSED STUDY GROUP STREAM (PRIVATE-SAFE — NEVER LEAKS TO PUBLIC FEED!)
// =========================================================================
export function subscribeGroupPosts(
  hubId: string,
  onUpdate: (posts: WebCommunityPost[]) => void,
  onError?: (err?: unknown) => void
) {
  const db = getFirebaseDb();
  const q = query(
    collection(db, "communityHubs", hubId, "posts"),
    orderBy("createdAt", "desc"),
    limit(40)
  );
  return onSnapshot(
    q,
    (snap) => {
      onUpdate(
        snap.docs.map((d) => normalizePostDoc(d.id, d.data() as Record<string, unknown>))
      );
    },
    (err) => onError?.(err)
  );
}

export async function publishGroupPost(params: {
  hubId: string;
  uid: string;
  authorName: string;
  authorRole: string;
  postKind: GroupPostKind;
  text: string;
  attachment?: Record<string, unknown> | null;
  pollOptions?: string[];
  pollCorrectIndex?: number | null;
  pollExplanation?: string;
}): Promise<string> {
  const db = getFirebaseDb();
  const pollArr =
    params.postKind === "poll" && Array.isArray(params.pollOptions)
      ? params.pollOptions
          .map((o) => o.trim())
          .filter(Boolean)
          .map((text, idx) => ({ id: `opt_${idx}`, text, votes: 0 }))
      : undefined;

  const docRef = await addDoc(collection(db, "communityHubs", params.hubId, "posts"), {
    hubId: params.hubId,
    authorId: params.uid,
    authorName: params.authorName,
    authorRole: params.authorRole,
    postKind: params.postKind,
    text: params.text.trim(),
    ...(params.attachment ? { attachment: params.attachment } : {}),
    ...(pollArr ? { pollOptions: pollArr, userVotes: {} } : {}),
    ...(typeof params.pollCorrectIndex === "number"
      ? { pollCorrectIndex: params.pollCorrectIndex }
      : {}),
    ...(params.pollExplanation?.trim()
      ? { pollExplanation: params.pollExplanation.trim() }
      : {}),
    likeCount: 0,
    likedBy: [],
    commentCount: 0,
    createdAt: serverTimestamp(),
  });
  return docRef.id;
}

export async function toggleLikeGroupPost(
  hubId: string,
  postId: string,
  uid: string,
  currentlyLiked: boolean
) {
  const db = getFirebaseDb();
  await updateDoc(doc(db, "communityHubs", hubId, "posts", postId), {
    likedBy: currentlyLiked ? arrayRemove(uid) : arrayUnion(uid),
    likeCount: increment(currentlyLiked ? -1 : 1),
  });
}

export async function voteOnPoll(params: {
  hubId?: string;
  postId: string;
  uid: string;
  optionIndex: number;
  currentOptions: PollOptionItem[];
  currentUserVotes: Record<string, number>;
}) {
  if (params.currentUserVotes[params.uid] !== undefined) return;
  const db = getFirebaseDb();
  const nextOptions = params.currentOptions.map((opt, idx) =>
    idx === params.optionIndex ? { ...opt, votes: opt.votes + 1 } : opt
  );
  const nextUserVotes = { ...params.currentUserVotes, [params.uid]: params.optionIndex };
  const postRef = params.hubId
    ? doc(db, "communityHubs", params.hubId, "posts", params.postId)
    : doc(db, "posts", params.postId);

  await updateDoc(postRef, {
    pollOptions: nextOptions,
    userVotes: nextUserVotes,
  });
}

export async function fetchPostComments(
  postId: string,
  hubId?: string
): Promise<WebPostComment[]> {
  const db = getFirebaseDb();
  const colRef = hubId
    ? collection(db, "communityHubs", hubId, "posts", postId, "comments")
    : collection(db, "posts", postId, "comments");
  const snap = await getDocs(query(colRef, orderBy("createdAt", "asc"), limit(40))).catch(
    () => null
  );
  if (!snap) return [];
  return snap.docs.map((d) => {
    const data = d.data() || {};
    return {
      id: d.id,
      authorId: String(data.authorId || ""),
      authorName: String(data.authorName || "Scholar"),
      authorRole: String(data.authorRole || "student"),
      text: String(data.text || ""),
      isAiVerified: Boolean(data.isAiVerified),
      createdAtText: fmtShortDate(data.createdAt),
    };
  });
}

export async function addPostComment(params: {
  postId: string;
  hubId?: string;
  uid: string;
  authorName: string;
  authorRole: string;
  text: string;
}): Promise<WebPostComment> {
  const db = getFirebaseDb();
  const colRef = params.hubId
    ? collection(db, "communityHubs", params.hubId, "posts", params.postId, "comments")
    : collection(db, "posts", params.postId, "comments");
  const postRef = params.hubId
    ? doc(db, "communityHubs", params.hubId, "posts", params.postId)
    : doc(db, "posts", params.postId);

  const cRef = await addDoc(colRef, {
    authorId: params.uid,
    authorName: params.authorName,
    authorRole: params.authorRole,
    text: params.text.trim(),
    createdAt: serverTimestamp(),
  });
  await updateDoc(postRef, { commentCount: increment(1) }).catch(() => {});

  return {
    id: cRef.id,
    authorId: params.uid,
    authorName: params.authorName,
    authorRole: params.authorRole,
    text: params.text.trim(),
    createdAtText: "Just now",
  };
}

export async function markDoubtVerifiedAnswer(
  hubId: string,
  postId: string,
  commentId: string
) {
  const db = getFirebaseDb();
  await updateDoc(doc(db, "communityHubs", hubId, "posts", postId), {
    verifiedAnswerCommentId: commentId,
  });
}

// =========================================================================
// VOICE NOTES & IN-GROUP READABLE FILES (FIREBASE STORAGE)
// =========================================================================
export async function uploadGroupVoiceNote(params: {
  hubId: string;
  uid: string;
  blob: Blob;
  durationSec: number;
}): Promise<{ audioUrl: string; durationSec: number; mimeType: string }> {
  const storage = getFirebaseStorage();
  const ext = params.blob.type.includes("mp4") ? "m4a" : "webm";
  const path = `community_hubs/${params.hubId}/voice/${params.uid}_${Date.now()}.${ext}`;
  const sRef = ref(storage, path);
  await uploadBytes(sRef, params.blob, { contentType: params.blob.type || "audio/webm" });
  const audioUrl = await getDownloadURL(sRef);
  return {
    audioUrl,
    durationSec: params.durationSec,
    mimeType: params.blob.type || "audio/webm",
  };
}

export async function uploadGroupStudyFile(params: {
  hubId: string;
  uid: string;
  uploaderName: string;
  title: string;
  subject?: string;
  file: File;
}): Promise<WebHubResource> {
  if (params.file.size > 10 * 1024 * 1024) {
    throw new Error("File must be 10 MB or smaller.");
  }
  const storage = getFirebaseStorage();
  const safeName = `${Date.now()}_${params.file.name.replace(/[^a-zA-Z0-9._-]+/g, "_")}`;
  const path = `community_hubs/${params.hubId}/files/${safeName}`;
  const sRef = ref(storage, path);
  await uploadBytes(sRef, params.file, {
    contentType: params.file.type || "application/octet-stream",
  });
  const fileUrl = await getDownloadURL(sRef);

  const db = getFirebaseDb();
  const resRef = await addDoc(collection(db, "communityHubs", params.hubId, "resources"), {
    title: params.title.trim() || params.file.name,
    fileName: params.file.name,
    fileUrl,
    mimeType: params.file.type || "application/octet-stream",
    sizeBytes: params.file.size,
    subject: params.subject || "Study Notes",
    uploadedBy: params.uid,
    uploadedByName: params.uploaderName,
    createdAt: serverTimestamp(),
  });

  return {
    id: resRef.id,
    title: params.title.trim() || params.file.name,
    fileName: params.file.name,
    fileUrl,
    mimeType: params.file.type || "application/octet-stream",
    sizeBytes: params.file.size,
    subject: params.subject || "Study Notes",
    uploadedBy: params.uid,
    uploadedByName: params.uploaderName,
    createdAtText: "Just now",
  };
}

export async function fetchGroupResources(hubId: string): Promise<WebHubResource[]> {
  const db = getFirebaseDb();
  const snap = await getDocs(
    query(
      collection(db, "communityHubs", hubId, "resources"),
      orderBy("createdAt", "desc"),
      limit(40)
    )
  ).catch(() => null);
  if (!snap) return [];
  return snap.docs.map((d) => {
    const data = d.data() || {};
    return {
      id: d.id,
      title: String(data.title || data.fileName || "Study File"),
      fileName: String(data.fileName || "file"),
      fileUrl: String(data.fileUrl || data.url || ""),
      mimeType: String(data.mimeType || "application/pdf"),
      sizeBytes: typeof data.sizeBytes === "number" ? data.sizeBytes : undefined,
      subject: data.subject ? String(data.subject) : undefined,
      uploadedBy: String(data.uploadedBy || ""),
      uploadedByName: String(data.uploadedByName || "Member"),
      createdAtText: fmtShortDate(data.createdAt),
    };
  });
}

// =========================================================================
// GROUP EVENTS, CO-STUDY ROOM, SPRINT PROGRESS, CBT TESTS & MEMBERS
// =========================================================================
export async function fetchHubEvents(hubId: string): Promise<WebHubEvent[]> {
  const db = getFirebaseDb();
  const snap = await getDocs(
    query(
      collection(db, "communityHubs", hubId, "events"),
      orderBy("startTime", "asc"),
      limit(15)
    )
  ).catch(() => null);
  if (!snap) return [];
  return snap.docs.map((d) => {
    const data = d.data() || {};
    const dt = data.startTime?.toDate ? data.startTime.toDate() : null;
    return {
      id: d.id,
      title: String(data.title || "Study Session"),
      description: data.description ? String(data.description) : undefined,
      startTimeText: dt
        ? new Intl.DateTimeFormat("en-NG", {
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          }).format(dt)
        : String(data.date || "Upcoming"),
      startTimeMs: dt ? dt.getTime() : 0,
      locationOrLink: data.meetingLink
        ? String(data.meetingLink)
        : data.location
          ? String(data.location)
          : undefined,
      rsvpUids: Array.isArray(data.rsvpUids) ? data.rsvpUids.map(String) : [],
    };
  });
}

export async function createHubEvent(params: {
  hubId: string;
  organizerId: string;
  title: string;
  description?: string;
  startIso: string;
  meetingLink?: string;
}) {
  const db = getFirebaseDb();
  const dt = new Date(params.startIso);
  await addDoc(collection(db, "communityHubs", params.hubId, "events"), {
    organizerId: params.organizerId,
    title: params.title.trim(),
    description: params.description?.trim() || "",
    startTime: Timestamp.fromDate(Number.isNaN(dt.getTime()) ? new Date() : dt),
    meetingLink: params.meetingLink?.trim() || "",
    rsvpUids: [params.organizerId],
    createdAt: serverTimestamp(),
  });
}

export async function rsvpHubEvent(hubId: string, eventId: string, uid: string) {
  const db = getFirebaseDb();
  await updateDoc(doc(db, "communityHubs", hubId, "events", eventId), {
    rsvpUids: arrayUnion(uid),
  });
}

export async function fetchGroupCbtTests(hubId: string): Promise<PeerChallengeItem[]> {
  const db = getFirebaseDb();
  const snap = await getDocs(
    query(collection(db, "exam_challenges"), where("groupId", "==", hubId), limit(25))
  ).catch(() => null);
  if (!snap) return [];

  const list: PeerChallengeItem[] = snap.docs.map((d) => {
    const data = d.data() || {};
    const entriesObj = (data.entries as Record<string, Record<string, unknown>>) || {};
    const entries = Object.values(entriesObj)
      .map((e) => ({
        uid: String(e.uid || ""),
        name: String(e.name || "Scholar"),
        score: Number(e.score || 0),
        total: Number(e.total || 1),
        scorePercent: Number(e.scorePercent || 0),
        elapsedSeconds: Number(e.elapsedSeconds || 0),
        tabSwitches: Number(e.tabSwitches || 0),
      }))
      .sort((a, b) => b.scorePercent - a.scorePercent || a.elapsedSeconds - b.elapsedSeconds);

    const rulesRaw = (data.rules as Record<string, unknown>) || {};
    return {
      code: String(data.code || d.id),
      title: String(data.title || "Timed Group CBT"),
      subject: String(data.subject || "General"),
      examType: String(data.examType || "GROUP CBT"),
      durationMinutes: Number(data.durationMinutes || 15),
      questionCount: Number(data.questionCount || 10),
      questions: [],
      creatorUid: String(data.creatorUid || ""),
      creatorName: String(data.creatorName || "Leader"),
      sourceType: "institution",
      sourceId: hubId,
      sourceLabel: String(data.groupName || "Study Group"),
      status: (data.status as "active" | "paused" | "closed") || "active",
      availableFromMs: parseTsMs(data.availableFrom),
      availableUntilMs: parseTsMs(data.availableUntil),
      targetScope: "selected",
      targetLabel: String(data.targetLabel || "Study Group"),
      targetUids: Array.isArray(data.targetUids) ? data.targetUids.map(String) : [],
      invitedCount: Number(data.invitedCount || 0),
      allowPublicCodeJoin: false,
      rules: {
        pacingMode: rulesRaw.pacingMode === "practice" ? "practice" : "timed_cbt",
        allowAiTools: Boolean(rulesRaw.allowAiTools),
        maxAttempts: Number(rulesRaw.maxAttempts || 1),
        shuffleQuestions: rulesRaw.shuffleQuestions !== false,
        shuffleOptions: rulesRaw.shuffleOptions !== false,
        enforceFocusMode: Boolean(rulesRaw.enforceFocusMode),
        lockNavigation: Boolean(rulesRaw.lockNavigation),
        showInstantFeedback: Boolean(rulesRaw.showInstantFeedback),
        leaderboardVisibility:
          rulesRaw.leaderboardVisibility === "after_window" ||
          rulesRaw.leaderboardVisibility === "coordinator_only"
            ? rulesRaw.leaderboardVisibility
            : "live",
      },
      activeParticipants: {},
      entries,
      createdAtMs: parseTsMs(data.createdAt),
    };
  });

  list.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
  return list;
}

export async function fetchGroupMembers(hubId: string): Promise<GroupMemberItem[]> {
  const db = getFirebaseDb();
  const snap = await getDocs(
    query(collection(db, "communityHubs", hubId, "members"), limit(80))
  ).catch(() => null);
  if (!snap) return [];

  const list = await Promise.all(
    snap.docs.map(async (d) => {
      const data = d.data() || {};
      let name = data.name ? String(data.name) : "";
      if (!name) {
        const uSnap = await getDoc(doc(db, "users", d.id)).catch(() => null);
        const u = uSnap?.data() || {};
        name = String(u.fullName || u.displayName || "Akeko Scholar");
      }
      return {
        uid: d.id,
        name,
        role: String(data.role || "member"),
        joinedAtText: fmtShortDate(data.joinedAt),
      };
    })
  );
  return list;
}

export function subscribeCoStudyPresence(
  hubId: string,
  onUpdate: (activePeers: CoStudyPresenceItem[]) => void
) {
  const db = getFirebaseDb();
  return onSnapshot(
    collection(db, "communityHubs", hubId, "co_study_presence"),
    (snap) => {
      const now = Date.now();
      const active: CoStudyPresenceItem[] = [];
      snap.docs.forEach((d) => {
        const data = d.data() || {};
        const endsAtMs = Number(data.endsAtMs || 0);
        if (endsAtMs > now) {
          active.push({
            uid: d.id,
            name: String(data.name || "Scholar"),
            topic: String(data.topic || "Focused Study"),
            endsAtMs,
          });
        }
      });
      onUpdate(active);
    },
    () => onUpdate([])
  );
}

export async function setCoStudyPresence(params: {
  hubId: string;
  uid: string;
  name: string;
  topic: string;
  durationMinutes: number;
  active: boolean;
}) {
  const db = getFirebaseDb();
  const refDoc = doc(db, "communityHubs", params.hubId, "co_study_presence", params.uid);
  if (!params.active) {
    await deleteDoc(refDoc).catch(() => {});
    return;
  }
  await setDoc(refDoc, {
    uid: params.uid,
    name: params.name,
    topic: params.topic.trim() || "Focused Study",
    endsAtMs: Date.now() + params.durationMinutes * 60 * 1000,
    updatedAt: serverTimestamp(),
  });
}

export async function fetchGroupSprintProgress(
  hubId: string
): Promise<Record<string, Record<string, boolean>>> {
  const db = getFirebaseDb();
  const snap = await getDocs(
    query(collection(db, "communityHubs", hubId, "sprint_progress"), limit(150))
  ).catch(() => null);
  const map: Record<string, Record<string, boolean>> = {};
  if (snap) {
    snap.docs.forEach((d) => {
      const completed = (d.data()?.completedTopics as Record<string, boolean>) || {};
      map[d.id] = completed;
    });
  }
  return map;
}

export async function toggleGroupSyllabusTopicDone(params: {
  hubId: string;
  uid: string;
  topicId: string;
  completed: boolean;
}) {
  const db = getFirebaseDb();
  await setDoc(
    doc(db, "communityHubs", params.hubId, "sprint_progress", params.uid),
    {
      completedTopics: { [params.topicId]: params.completed },
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

/**
 * Clones a Study Group's Syllabus directly into the student's personal AI Tutor Syllabuses (`users/{uid}/syllabuses`).
 */
export async function adoptGroupSyllabusToStudent(params: {
  uid: string;
  hubId: string;
  hubName: string;
  syllabus: GroupSyllabusData;
}): Promise<string> {
  const db = getFirebaseDb();
  const docId = `grp_${params.hubId}`.slice(0, 64);
  await setDoc(
    doc(db, "users", params.uid, "syllabuses", docId),
    {
      title: `${params.syllabus.title} (${params.hubName})`,
      subject: params.syllabus.subject,
      examType: "Study Group",
      level: params.syllabus.level || "Study Group",
      sourceType: "school_term",
      sourceGroupId: params.hubId,
      sourceGroupName: params.hubName,
      strictSequential: false,
      modules: [
        {
          id: "mod_1",
          title: params.syllabus.title,
          order: 1,
          topics: params.syllabus.topics.map((t, idx) => ({
            id: t.id || `t_${idx + 1}`,
            title: t.title,
            order: idx + 1,
            weekNumber: t.week || idx + 1,
            objectives: t.objectives || [],
            status: idx === 0 ? "ready" : "not_started",
          })),
        },
      ],
      masteredCount: 0,
      totalTopics: params.syllabus.topics.length,
      progressPercent: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  return docId;
}

// =========================================================================
// STUDY GROUPS ENGINE CLOUD FUNCTION CALLERS
// =========================================================================
export async function callCreateStudyGroup(payload: {
  name: string;
  description: string;
  subject: string;
  topics?: string[];
  groupType?: "study_group" | "reading_group" | "cohort";
  asRole?: StudyGroupOwnerRole;
  accessMode: StudyGroupAccessMode;
  targetStage: StudyGroupTargetStage;
  organizationName?: string;
  linkedSponsorCodes?: string[];
  autoEnrollAllBeneficiaries?: boolean;
  autoEnrollChildren?: boolean;
  autoEnrollClass?: boolean;
  institutionId?: string;
  classId?: string;
  invitedUids?: string[];
}): Promise<{
  ok: boolean;
  hubId: string;
  inviteCode: string;
  invitePath: string;
  enrolledCount: number;
}> {
  const fn = callCloudFunction<
    typeof payload,
    { ok: boolean; hubId: string; inviteCode: string; invitePath: string; enrolledCount: number }
  >("createStudyGroup");
  const res = await fn(payload);
  return res.data;
}

export async function callJoinStudyGroupByCode(payload: {
  code?: string;
  hubId?: string;
}): Promise<{ ok: boolean; hubId: string; hubName: string; alreadyMember: boolean }> {
  const fn = callCloudFunction<
    typeof payload,
    { ok: boolean; hubId: string; hubName: string; alreadyMember: boolean }
  >("joinStudyGroupByCode");
  const res = await fn(payload);
  return res.data;
}

export async function callManageStudyGroup<TRes = Record<string, unknown>>(
  payload: Record<string, unknown>
): Promise<TRes> {
  const fn = callCloudFunction<Record<string, unknown>, TRes>("manageStudyGroup");
  const res = await fn(payload);
  return res.data;
}

export async function callVerifyGroupDoubtWithAI(payload: {
  hubId: string;
  postId: string;
}): Promise<{ ok: boolean; commentId: string; text: string }> {
  const fn = callCloudFunction<
    typeof payload,
    { ok: boolean; commentId: string; text: string }
  >("verifyGroupDoubtWithAI");
  const res = await fn(payload);
  return res.data;
}

export async function callGetStudyGroupInvitePreview(
  code: string
): Promise<{ ok: boolean; group: GroupInvitePreview }> {
  const fn = callCloudFunction<{ code: string }, { ok: boolean; group: GroupInvitePreview }>(
    "getStudyGroupInvitePreview"
  );
  const res = await fn({ code });
  return res.data;
}

// =========================================================================
// SECONDARY GENERAL EDUCATIVE FEED (LIKES, COMMENTS, POLLS, BOOKMARKS)
// =========================================================================
export function subscribePublicPosts(
  onUpdate: (posts: WebCommunityPost[]) => void,
  onError?: () => void
) {
  const db = getFirebaseDb();
  const q = query(collection(db, "posts"), orderBy("createdAt", "desc"), limit(35));
  return onSnapshot(
    q,
    (snap) => {
      onUpdate(
        snap.docs.map((d) => normalizePostDoc(d.id, d.data() as Record<string, unknown>))
      );
    },
    () => onError?.()
  );
}

export async function publishCommunityPost(params: {
  uid: string;
  authorName: string;
  authorRole: string;
  text: string;
  category?: string;
  postKind?: GroupPostKind;
  pollOptions?: string[];
  pollCorrectIndex?: number | null;
  pollExplanation?: string;
}) {
  const db = getFirebaseDb();
  const pollArr =
    params.postKind === "poll" && Array.isArray(params.pollOptions)
      ? params.pollOptions
          .map((o) => o.trim())
          .filter(Boolean)
          .map((text, idx) => ({ id: `opt_${idx}`, text, votes: 0 }))
      : undefined;

  await addDoc(collection(db, "posts"), {
    authorId: params.uid,
    authorName: params.authorName,
    authorRole: params.authorRole,
    text: params.text.trim(),
    category: params.category || "Study Tips",
    postKind: params.postKind || "discussion",
    ...(pollArr ? { pollOptions: pollArr, userVotes: {} } : {}),
    ...(typeof params.pollCorrectIndex === "number"
      ? { pollCorrectIndex: params.pollCorrectIndex }
      : {}),
    ...(params.pollExplanation?.trim()
      ? { pollExplanation: params.pollExplanation.trim() }
      : {}),
    likeCount: 0,
    likedBy: [],
    commentCount: 0,
    repostCount: 0,
    visibility: "public",
    createdAt: serverTimestamp(),
  });
}

export async function toggleLikePost(postId: string, uid: string, currentlyLiked: boolean) {
  const db = getFirebaseDb();
  await updateDoc(doc(db, "posts", postId), {
    likedBy: currentlyLiked ? arrayRemove(uid) : arrayUnion(uid),
    likeCount: increment(currentlyLiked ? -1 : 1),
  });
}

export async function fetchSavedPostIds(uid: string): Promise<string[]> {
  const db = getFirebaseDb();
  const snap = await getDocs(
    query(collection(db, "users", uid, "savedPosts"), limit(100))
  ).catch(() => null);
  return snap ? snap.docs.map((d) => d.id) : [];
}

export async function toggleSavePost(uid: string, postId: string, currentlySaved: boolean) {
  const db = getFirebaseDb();
  const refDoc = doc(db, "users", uid, "savedPosts", postId);
  if (currentlySaved) {
    await deleteDoc(refDoc);
  } else {
    await setDoc(refDoc, { postId, savedAt: serverTimestamp() });
  }
}

// =========================================================================
// DIRECT MESSAGES (PRESERVED FOR /messages)
// =========================================================================
export function subscribeConversations(
  uid: string,
  onUpdate: (items: WebConversation[]) => void
) {
  const db = getFirebaseDb();
  const q = query(
    collection(db, "conversations"),
    where("participants", "array-contains", uid),
    orderBy("lastMessageAt", "desc"),
    limit(30)
  );
  return onSnapshot(q, (snap) => {
    const list: WebConversation[] = snap.docs.map((d) => {
      const data = d.data();
      const participants = Array.isArray(data.participants) ? data.participants.map(String) : [];
      const otherUserId = participants.find((p) => p !== uid) || "";
      const names = (data.participantNames as Record<string, string>) || {};
      const unread = (data.unreadCount as Record<string, number>) || {};
      return {
        id: d.id,
        otherUserId,
        otherUserName: names[otherUserId] || "Akeko Member",
        lastMessage: String(data.lastMessage || ""),
        unreadCount: Number(unread[uid] || 0),
      };
    });
    onUpdate(list);
  });
}

export function subscribeDirectMessages(
  conversationId: string,
  onUpdate: (msgs: WebDirectMessage[]) => void
) {
  const db = getFirebaseDb();
  const q = query(
    collection(db, "conversations", conversationId, "messages"),
    orderBy("timestamp", "asc"),
    limit(100)
  );
  return onSnapshot(q, (snap) => {
    const msgs: WebDirectMessage[] = snap.docs.map((d) => {
      const data = d.data();
      const ts = data.timestamp?.toDate
        ? data.timestamp.toDate()
        : data.createdAt?.toDate
          ? data.createdAt.toDate()
          : null;
      return {
        id: d.id,
        senderId: String(data.senderId || ""),
        text: String(data.text || ""),
        createdAtText: ts
          ? new Intl.DateTimeFormat("en-NG", { hour: "2-digit", minute: "2-digit" }).format(ts)
          : "",
      };
    });
    onUpdate(msgs);
  });
}

export async function sendDirectMessage(params: {
  conversationId: string;
  senderId: string;
  otherUserId: string;
  text: string;
}) {
  const db = getFirebaseDb();
  await addDoc(collection(db, "conversations", params.conversationId, "messages"), {
    senderId: params.senderId,
    text: params.text,
    timestamp: serverTimestamp(),
    createdAt: serverTimestamp(),
  });
  await setDoc(
    doc(db, "conversations", params.conversationId),
    {
      lastMessage: params.text,
      lastMessageAt: serverTimestamp(),
      [`unreadCount.${params.otherUserId}`]: increment(1),
    },
    { merge: true }
  );
}
