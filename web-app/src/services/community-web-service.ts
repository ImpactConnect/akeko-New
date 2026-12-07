"use client";

import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  doc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase/client";

export interface WebCommunityHub {
  id: string;
  name: string;
  description: string;
  category: string;
  memberCount: number;
  joined?: boolean;
}

export interface WebCommunityPost {
  id: string;
  authorId: string;
  authorName: string;
  authorRole: string;
  text: string;
  hubId?: string;
  likeCount: number;
  likedBy: string[];
  commentCount: number;
  createdAtText: string;
}

export interface WebHubEvent {
  id: string;
  title: string;
  description?: string;
  startTimeText: string;
  locationOrLink?: string;
}

export async function fetchHubEvents(hubId: string): Promise<WebHubEvent[]> {
  const db = getFirebaseDb();
  const snap = await getDocs(
    query(
      collection(db, "communityHubs", hubId, "events"),
      orderBy("startTime", "asc"),
      limit(10)
    )
  );
  return snap.docs.map((d) => {
    const data = d.data();
    const dt = data.startTime?.toDate ? data.startTime.toDate() : null;
    return {
      id: d.id,
      title: String(data.title || "Hub Event"),
      description: data.description ? String(data.description) : undefined,
      startTimeText: dt
        ? new Intl.DateTimeFormat("en-NG", {
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          }).format(dt)
        : String(data.date || "Upcoming"),
      locationOrLink: data.meetingLink
        ? String(data.meetingLink)
        : data.location
          ? String(data.location)
          : undefined,
    };
  });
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

export async function fetchCommunityHubs(uid?: string): Promise<WebCommunityHub[]> {
  const db = getFirebaseDb();
  const snap = await getDocs(query(collection(db, "communityHubs"), limit(20)));
  let joinedSet = new Set<string>();
  if (uid) {
    try {
      const joinedSnap = await getDocs(collection(db, "users", uid, "joinedHubs"));
      joinedSet = new Set(joinedSnap.docs.map((d) => d.id));
    } catch {
      // ignore
    }
  }
  return snap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      name: String(data.name || data.title || "Akeko Hub"),
      description: String(data.description || ""),
      category: String(data.category || "Academic"),
      memberCount: Number(data.memberCount || data.membersCount || 0),
      joined: joinedSet.has(d.id),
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
    batch.set(userHubRef, { joinedAt: serverTimestamp() });
    batch.set(memberRef, { joinedAt: serverTimestamp(), role: "member" });
    batch.update(hubRef, { memberCount: increment(1) });
  }
  await batch.commit();
}

export function subscribePublicPosts(
  onUpdate: (posts: WebCommunityPost[]) => void,
  onError?: () => void
) {
  const db = getFirebaseDb();
  const q = query(collection(db, "posts"), orderBy("createdAt", "desc"), limit(25));
  return onSnapshot(
    q,
    (snap) => {
      const items: WebCommunityPost[] = snap.docs.map((d) => {
        const data = d.data();
        const ts = data.createdAt?.toDate ? data.createdAt.toDate() : null;
        return {
          id: d.id,
          authorId: String(data.authorId || ""),
          authorName: String(data.authorName || "Akeko Scholar"),
          authorRole: String(data.authorRole || "student"),
          text: String(data.text || ""),
          hubId: data.hubId ? String(data.hubId) : undefined,
          likeCount: Number(data.likeCount || 0),
          likedBy: Array.isArray(data.likedBy) ? data.likedBy.map(String) : [],
          commentCount: Number(data.commentCount || 0),
          createdAtText: ts
            ? new Intl.DateTimeFormat("en-NG", { month: "short", day: "numeric" }).format(ts)
            : "Just now",
        };
      });
      onUpdate(items);
    },
    () => onError?.()
  );
}

export async function publishCommunityPost(params: {
  uid: string;
  authorName: string;
  authorRole: string;
  text: string;
  hubId?: string;
}) {
  const db = getFirebaseDb();
  await addDoc(collection(db, "posts"), {
    authorId: params.uid,
    authorName: params.authorName,
    authorRole: params.authorRole,
    text: params.text,
    ...(params.hubId ? { hubId: params.hubId } : {}),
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
