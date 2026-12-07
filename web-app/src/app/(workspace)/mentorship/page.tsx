"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Users,
  Video,
  Calendar,
  Clock,
  Plus,
  CheckCircle2,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "@/components/providers/app-providers";
import { HmsSessionRoom } from "@/components/mentorship/hms-session-room";
import {
  bookMentorshipSession,
  fetchUserMentorshipSessions,
  type WebMentorshipSession,
} from "@/services/mentorship-web-service";

const DEMO_SESSIONS: WebMentorshipSession[] = [
  {
    id: "demo-session-1",
    mentorId: "mentor-adaeze",
    studentId: "demo-student",
    mentorName: "Adaeze Okonkwo (Senior Software Engineer)",
    goal: "Live Resume Review & Tech Internship Roadmap",
    durationMinutes: 45,
    scheduledAtText: "Tomorrow · 5:00 PM WAT",
    status: "scheduled",
  },
  {
    id: "demo-session-2",
    mentorId: "mentor-ibrahim",
    studentId: "demo-student",
    mentorName: "Dr. Ibrahim Musa (Chevening Scholar)",
    goal: "Chevening Leadership Essay Feedback",
    durationMinutes: 30,
    scheduledAtText: "Friday · 4:00 PM WAT",
    status: "scheduled",
  },
];

export default function MentorshipWorkspacePage() {
  const { firebaseUser, profile } = useAuth();
  const [sessions, setSessions] = useState<WebMentorshipSession[]>(DEMO_SESSIONS);
  const [activeRoom, setActiveRoom] = useState<WebMentorshipSession | null>(null);

  // Quick booking form
  const [mentorName, setMentorName] = useState("Adaeze Okonkwo");
  const [goal, setGoal] = useState("");
  const [dateTime, setDateTime] = useState("2026-12-10T17:00");
  const [duration, setDuration] = useState(30);
  const [booking, setBooking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!firebaseUser) return;
    fetchUserMentorshipSessions(firebaseUser.uid)
      .then((list) => {
        if (list.length > 0) setSessions(list);
      })
      .catch(() => {});
  }, [firebaseUser]);

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goal.trim()) return;
    setBooking(true);
    setNotice(null);

    try {
      let id = `local-${Date.now()}`;
      if (firebaseUser) {
        id = await bookMentorshipSession({
          studentId: firebaseUser.uid,
          studentName: profile?.fullName || "Scholar",
          mentorId: "mentor-directory-request",
          mentorName,
          scheduledAtIso: dateTime,
          durationMinutes: duration,
          goal: goal.trim(),
          challenges: "",
        });
      }
      setSessions((prev) => [
        {
          id,
          mentorId: "mentor-directory-request",
          studentId: firebaseUser?.uid || "guest",
          mentorName,
          goal: goal.trim(),
          durationMinutes: duration,
          scheduledAtText: new Date(dateTime).toLocaleString("en-NG", {
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          }),
          status: "scheduled",
        },
        ...prev,
      ]);
      setGoal("");
      setNotice("Mentorship session scheduled and synced to Firestore.");
    } finally {
      setBooking(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border bg-card p-6">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-light px-3 py-1 text-xs font-bold text-brand">
            <Users className="h-3.5 w-3.5" /> Live Mentorship &amp; 100ms Screen-Share Rooms
          </span>
          <h1 className="mt-2 font-heading text-2xl font-extrabold sm:text-3xl">
            1-on-1 Mentorship Hub
          </h1>
          <p className="mt-1 max-w-2xl text-xs text-muted-foreground sm:text-sm">
            Schedule coaching sessions and launch browser audio + desktop screen-sharing rooms
            authenticated via <code className="font-mono">generate100msToken</code>.
          </p>
        </div>

        <Link
          href="/mentors"
          className="rounded-xl border bg-background px-4 py-2.5 text-xs font-bold hover:border-brand"
        >
          Browse Verified Mentors →
        </Link>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {/* Active Live 100ms Room */}
      {activeRoom && (
        <HmsSessionRoom
          sessionId={activeRoom.id}
          sessionGoal={activeRoom.goal}
          onClose={() => setActiveRoom(null)}
        />
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Scheduled Sessions List (7 cols) */}
        <div className="space-y-4 lg:col-span-7">
          <h2 className="font-heading text-base font-extrabold">Your Mentorship Sessions</h2>
          {sessions.map((session) => (
            <div
              key={session.id}
              className="flex flex-col justify-between gap-4 rounded-2xl border bg-card p-5 sm:flex-row sm:items-center"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" /> {session.status}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                    <Calendar className="h-3.5 w-3.5" /> {session.scheduledAtText}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                    <Clock className="h-3.5 w-3.5" /> {session.durationMinutes}m
                  </span>
                </div>
                <h3 className="font-heading text-base font-bold">{session.goal}</h3>
                <p className="text-xs text-muted-foreground">With {session.mentorName}</p>
              </div>

              <button
                type="button"
                onClick={() => setActiveRoom(session)}
                className="ai-gradient-bg inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-sm"
              >
                <Video className="h-4 w-4" /> Join Live Room
              </button>
            </div>
          ))}
        </div>

        {/* Right Rail: Quick Session Booking Form (5 cols) */}
        <div className="rounded-2xl border bg-card p-6 lg:col-span-5 space-y-4">
          <h2 className="font-heading text-base font-extrabold">Book a New Session</h2>
          <form onSubmit={handleBook} className="space-y-3.5">
            <div>
              <label className="text-xs font-semibold">Select Verified Mentor</label>
              <select
                value={mentorName}
                onChange={(e) => setMentorName(e.target.value)}
                className="mt-1 w-full rounded-xl border bg-background px-3 py-2.5 text-xs font-semibold outline-none"
              >
                <option>Adaeze Okonkwo (Software Engineering)</option>
                <option>Dr. Ibrahim Musa (Scholarships &amp; AI)</option>
                <option>Toluwanimi Adeyemi (Product &amp; JAMB Strategy)</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold">Session Goal / Topic</label>
              <input
                required
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="e.g. Review my Software Intern Resume & Mock Interview"
                className="mt-1 w-full rounded-xl border bg-background px-3 py-2.5 text-sm outline-none focus:border-brand"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold">Date &amp; Time</label>
                <input
                  type="datetime-local"
                  value={dateTime}
                  onChange={(e) => setDateTime(e.target.value)}
                  className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-semibold">Duration</label>
                <select
                  value={duration}
                  onChange={(e) => setDuration(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs font-semibold outline-none"
                >
                  <option value={30}>30 minutes</option>
                  <option value={45}>45 minutes</option>
                  <option value={60}>60 minutes</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={booking || !goal.trim()}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-brand py-3 text-xs font-bold text-white hover:bg-brand-dark disabled:opacity-50"
            >
              <Plus className="h-4 w-4" /> {booking ? "Scheduling..." : "Schedule Mentorship Session"}
            </button>
          </form>

          <div className="rounded-xl border bg-background p-3.5 text-[11px] text-muted-foreground">
            <p className="flex items-center gap-1.5 font-bold text-foreground">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" /> Desktop Advantage: Screen Share
            </p>
            <p className="mt-1">
              Share your Akeko+ Resume Studio or code editor live during calls without installing
              Zoom or external plugins.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
