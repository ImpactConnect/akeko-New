"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import {
  Users,
  Video,
  Calendar,
  Clock,
  Plus,
  CheckCircle2,
  ShieldCheck,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { useAuth } from "@/components/providers/app-providers";
import {
  bookMentorshipSession,
  fetchApprovedMentorsList,
  fetchUserMentorshipSessions,
  type ApprovedMentorOption,
  type WebMentorshipSession,
} from "@/services/mentorship-web-service";

const HmsSessionRoom = dynamic(
  () => import("@/components/mentorship/hms-session-room").then((m) => m.HmsSessionRoom),
  { ssr: false }
);

function MentorshipWorkspaceContent() {
  const { firebaseUser, profile } = useAuth();
  const searchParams = useSearchParams();
  const preselectedMentorId = searchParams.get("mentorId") || "";
  const preselectedMentorName = searchParams.get("mentorName") || "";

  const [sessions, setSessions] = useState<WebMentorshipSession[]>([]);
  const [mentors, setMentors] = useState<ApprovedMentorOption[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [loadingMentors, setLoadingMentors] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeRoom, setActiveRoom] = useState<WebMentorshipSession | null>(null);

  const [selectedMentorId, setSelectedMentorId] = useState(preselectedMentorId);
  const [goal, setGoal] = useState("");
  const [dateTime, setDateTime] = useState("");
  const [duration, setDuration] = useState(30);
  const [booking, setBooking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!firebaseUser) return;
    setLoadingSessions(true);
    setLoadingMentors(true);
    setLoadError(null);
    try {
      const [sessionList, mentorList] = await Promise.all([
        fetchUserMentorshipSessions(firebaseUser.uid),
        fetchApprovedMentorsList(),
      ]);
      setSessions(sessionList);
      setMentors(mentorList);
      if (preselectedMentorId && mentorList.some((m) => m.id === preselectedMentorId)) {
        setSelectedMentorId(preselectedMentorId);
      } else if (!selectedMentorId && mentorList.length > 0) {
        setSelectedMentorId(mentorList[0].id);
      }
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Could not load your mentorship sessions right now."
      );
    } finally {
      setLoadingSessions(false);
      setLoadingMentors(false);
    }
  }, [firebaseUser, preselectedMentorId, selectedMentorId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setFormError(null);

    if (!firebaseUser) {
      setFormError("Please sign in to book a mentorship session.");
      return;
    }

    const chosenMentor = mentors.find((m) => m.id === selectedMentorId);
    const resolvedMentorId = chosenMentor?.id || preselectedMentorId;
    const resolvedMentorName = chosenMentor?.fullName || preselectedMentorName;

    if (!resolvedMentorId || !resolvedMentorName) {
      setFormError("Please select a verified mentor before scheduling.");
      return;
    }
    if (!goal.trim()) {
      setFormError("Please enter a session goal or topic.");
      return;
    }
    if (!dateTime) {
      setFormError("Please choose a date and time for your session.");
      return;
    }

    const parsedDate = new Date(dateTime);
    if (Number.isNaN(parsedDate.getTime()) || parsedDate.getTime() < Date.now() - 60_000) {
      setFormError("Please choose a valid upcoming date and time.");
      return;
    }

    setBooking(true);
    try {
      const id = await bookMentorshipSession({
        studentId: firebaseUser.uid,
        studentName: profile?.fullName || "Scholar",
        mentorId: resolvedMentorId,
        mentorName: resolvedMentorName,
        scheduledAtIso: parsedDate.toISOString(),
        durationMinutes: duration,
        goal: goal.trim(),
        challenges: "",
      });

      setSessions((prev) => [
        {
          id,
          mentorId: resolvedMentorId,
          studentId: firebaseUser.uid,
          mentorName: resolvedMentorName,
          goal: goal.trim(),
          durationMinutes: duration,
          scheduledAtText: parsedDate.toLocaleString("en-NG", {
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
      setDateTime("");
      setNotice(`Mentorship session scheduled with ${resolvedMentorName}.`);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Could not schedule your session. Please try again."
      );
    } finally {
      setBooking(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[28px] border border-[#DCE2EA] bg-[radial-gradient(ellipse_at_88%_12%,rgba(56,189,248,0.16),transparent_52%),radial-gradient(ellipse_at_12%_88%,rgba(99,91,255,0.10),transparent_52%),linear-gradient(135deg,#FFFFFF_0%,#F4F8FF_100%)] p-6 shadow-[0_22px_50px_-34px_rgba(17,24,39,0.2)] dark:border-slate-800 dark:bg-[radial-gradient(ellipse_at_88%_12%,rgba(56,163,241,0.14),transparent_52%),radial-gradient(ellipse_at_12%_88%,rgba(99,91,255,0.12),transparent_52%),linear-gradient(135deg,#111b29_0%,#0f1a2d_100%)]">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DCE2EA] bg-white/90 px-3.5 py-1 text-xs font-bold text-[#0966A6] dark:border-slate-700 dark:bg-slate-900/90 dark:text-[#58b4ff]">
            <Users className="h-3.5 w-3.5" /> Live 1-on-1 Coaching Rooms
          </span>
          <h1 className="mt-2 font-heading text-2xl font-bold text-[#111827] sm:text-3xl dark:text-white">
            1-on-1 Mentorship Hub
          </h1>
          <p className="mt-1 max-w-2xl text-xs text-[#586273] sm:text-sm dark:text-slate-300">
            Schedule coaching sessions and launch live browser audio and screen-sharing rooms with verified mentors.
          </p>
        </div>

        <Link
          href="/mentors"
          className="inline-flex min-h-[42px] items-center rounded-full border border-[#DCE2EA] bg-white/95 px-5 py-2 text-xs font-semibold text-[#111827] transition-colors hover:border-[#0966A6] hover:text-[#0966A6] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
        >
          Browse Verified Mentors →
        </Link>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {loadError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs font-medium text-red-700 dark:text-red-300"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {loadError}
          </span>
          <button
            type="button"
            onClick={() => void loadData()}
            className="rounded-lg border border-red-500/30 px-3 py-1 font-semibold hover:bg-red-500/10"
          >
            Retry
          </button>
        </div>
      )}

      {activeRoom && (
        <HmsSessionRoom
          sessionId={activeRoom.id}
          sessionGoal={activeRoom.goal}
          onClose={() => setActiveRoom(null)}
        />
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <h2 className="font-heading text-base font-extrabold">Your Mentorship Sessions</h2>
          {loadingSessions ? (
            <div className="flex items-center justify-center rounded-2xl border bg-card py-12">
              <Loader2 className="h-6 w-6 animate-spin text-brand" />
            </div>
          ) : sessions.length === 0 ? (
            <div className="rounded-2xl border border-dashed bg-card p-8 text-center space-y-2">
              <Users className="mx-auto h-8 w-8 text-muted-foreground" />
              <p className="font-heading text-sm font-bold">No mentorship sessions scheduled yet</p>
              <p className="text-xs text-muted-foreground">
                Pick a verified mentor on the right or explore the{" "}
                <Link href="/mentors" className="font-semibold text-brand underline">
                  Mentors Directory
                </Link>{" "}
                to book your first 1-on-1 coaching room.
              </p>
            </div>
          ) : (
            sessions.map((session) => (
              <div
                key={session.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border bg-card p-5 sm:flex-row sm:items-center"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-bold uppercase text-emerald-700 dark:text-emerald-300">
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
                  className="bg-brand hover:bg-brand-dark transition-colors inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-sm"
                >
                  <Video className="h-4 w-4" /> Join Live Room
                </button>
              </div>
            ))
          )}
        </div>

        <div className="rounded-2xl border bg-card p-6 lg:col-span-5 space-y-4">
          <h2 className="font-heading text-base font-extrabold">Book a New Session</h2>
          {formError && (
            <div
              role="alert"
              className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300"
            >
              {formError}
            </div>
          )}
          <form onSubmit={handleBook} className="space-y-3.5">
            <div>
              <label htmlFor="mentor-select" className="text-xs font-semibold">
                Select Verified Mentor
              </label>
              <select
                id="mentor-select"
                required
                disabled={loadingMentors || mentors.length === 0}
                value={selectedMentorId}
                onChange={(e) => setSelectedMentorId(e.target.value)}
                className="mt-1 w-full rounded-xl border bg-background px-3 py-2.5 text-xs font-semibold focus:outline-none disabled:opacity-60"
              >
                {loadingMentors ? (
                  <option value="">Loading verified mentors...</option>
                ) : mentors.length === 0 ? (
                  <option value="">No approved mentors available yet</option>
                ) : (
                  <>
                    <option value="">Choose a mentor...</option>
                    {mentors.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.fullName}
                        {m.title ? ` (${m.title})` : ""}
                      </option>
                    ))}
                  </>
                )}
              </select>
            </div>

            <div>
              <label htmlFor="session-goal" className="text-xs font-semibold">
                Session Goal / Topic
              </label>
              <input
                id="session-goal"
                required
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="e.g. Review my Software Intern Resume & Mock Interview"
                className="mt-1 w-full rounded-xl border bg-background px-3 py-2.5 text-sm focus:outline-none focus:border-brand"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="session-datetime" className="text-xs font-semibold">
                  Date &amp; Time
                </label>
                <input
                  id="session-datetime"
                  type="datetime-local"
                  required
                  value={dateTime}
                  onChange={(e) => setDateTime(e.target.value)}
                  className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="session-duration" className="text-xs font-semibold">
                  Duration
                </label>
                <select
                  id="session-duration"
                  value={duration}
                  onChange={(e) => setDuration(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs font-semibold focus:outline-none"
                >
                  <option value={30}>30 minutes</option>
                  <option value={45}>45 minutes</option>
                  <option value={60}>60 minutes</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={booking || !goal.trim() || !dateTime || !selectedMentorId}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-brand py-3 text-xs font-bold text-white hover:bg-brand-dark disabled:opacity-50"
            >
              <Plus className="h-4 w-4" /> {booking ? "Scheduling..." : "Schedule Mentorship Session"}
            </button>
          </form>

          <div className="rounded-xl border bg-background p-3.5 text-xs text-muted-foreground">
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

export default function MentorshipWorkspacePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-brand" />
        </div>
      }
    >
      <MentorshipWorkspaceContent />
    </Suspense>
  );
}
