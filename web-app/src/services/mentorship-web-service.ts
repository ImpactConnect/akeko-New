"use client";

import {
  addDoc,
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  where,
} from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase/client";

export interface WebMentorshipSession {
  id: string;
  mentorId: string;
  studentId: string;
  mentorName?: string;
  studentName?: string;
  goal: string;
  challenges?: string;
  durationMinutes: number;
  scheduledAtText: string;
  status: string;
}

export interface ApprovedMentorOption {
  id: string;
  fullName: string;
  title?: string;
  company?: string;
}

export async function fetchApprovedMentorsList(): Promise<ApprovedMentorOption[]> {
  const db = getFirebaseDb();
  const snap = await getDocs(
    query(collection(db, "mentors"), where("status", "==", "approved"), limit(50))
  );
  return snap.docs
    .map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        fullName: String(data.fullName || data.name || "Verified Mentor"),
        title: data.title ? String(data.title) : undefined,
        company: data.company ? String(data.company) : undefined,
      };
    })
    .sort((a, b) => a.fullName.localeCompare(b.fullName));
}

export async function fetchUserMentorshipSessions(
  uid: string
): Promise<WebMentorshipSession[]> {
  const db = getFirebaseDb();
  const [asStudent, asMentor] = await Promise.allSettled([
    getDocs(
      query(
        collection(db, "mentorshipSessions"),
        where("studentId", "==", uid),
        orderBy("scheduledAt", "desc"),
        limit(12)
      )
    ),
    getDocs(
      query(
        collection(db, "mentorshipSessions"),
        where("mentorId", "==", uid),
        orderBy("scheduledAt", "desc"),
        limit(12)
      )
    ),
  ]);

  const seen = new Map<string, WebMentorshipSession>();
  const collect = (res: PromiseSettledResult<Awaited<ReturnType<typeof getDocs>>>) => {
    if (res.status !== "fulfilled") return;
    res.value.docs.forEach((d) => {
      const data = d.data() as Record<string, unknown>;
      const rawTs = data.scheduledAt as { toDate?: () => Date } | undefined;
      const dt = rawTs?.toDate ? rawTs.toDate() : null;
      seen.set(d.id, {
        id: d.id,
        mentorId: String(data.mentorId || ""),
        studentId: String(data.studentId || ""),
        mentorName: data.mentorName ? String(data.mentorName) : "Verified Mentor",
        studentName: data.studentName ? String(data.studentName) : "Scholar",
        goal: String(data.goal || "Mentorship Check-in"),
        challenges: data.challenges ? String(data.challenges) : undefined,
        durationMinutes: Number(data.durationMinutes || 30),
        scheduledAtText: dt
          ? new Intl.DateTimeFormat("en-NG", {
              month: "short",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            }).format(dt)
          : "Scheduled",
        status: String(data.status || "scheduled"),
      });
    });
  };

  collect(asStudent);
  collect(asMentor);
  return Array.from(seen.values());
}

export async function bookMentorshipSession(params: {
  studentId: string;
  studentName: string;
  mentorId: string;
  mentorName: string;
  scheduledAtIso: string;
  durationMinutes: number;
  goal: string;
  challenges: string;
}): Promise<string> {
  const db = getFirebaseDb();
  const ref = await addDoc(collection(db, "mentorshipSessions"), {
    mentorshipId: `${params.mentorId}_${params.studentId}`,
    mentorId: params.mentorId,
    mentorName: params.mentorName,
    studentId: params.studentId,
    studentName: params.studentName,
    scheduledAt: Timestamp.fromDate(new Date(params.scheduledAtIso)),
    durationMinutes: params.durationMinutes,
    goal: params.goal,
    challenges: params.challenges,
    questions: [],
    status: "scheduled",
    createdAt: serverTimestamp(),
  });
  return ref.id;
}
