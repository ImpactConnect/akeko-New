"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Award,
  BookOpen,
  Bot,
  Calendar,
  Check,
  CheckCircle2,
  CheckSquare,
  Clock,
  Copy,
  FileText,
  Flame,
  HelpCircle,
  KeyRound,
  Loader2,
  Mic,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Send,
  Layers,
  Square,
  StopCircle,
  Timer,
  Trophy,
  Upload,
  Users,
  Video,
  X,
} from "lucide-react";
import {
  adoptGroupSyllabusToStudent,
  callManageStudyGroup,
  createHubEvent,
  fetchGroupCbtTests,
  fetchGroupMembers,
  fetchGroupResources,
  fetchGroupSprintProgress,
  fetchHubEvents,
  publishGroupPost,
  rsvpHubEvent,
  setCoStudyPresence,
  subscribeCoStudyPresence,
  subscribeGroupPosts,
  toggleGroupSyllabusTopicDone,
  toggleLikeGroupPost,
  uploadGroupStudyFile,
  uploadGroupVoiceNote,
  type CoStudyPresenceItem,
  type EligibleInviteeItem,
  type GroupMemberItem,
  type GroupPostKind,
  type GroupSyllabusData,
  type WebCommunityHub,
  type WebCommunityPost,
  type WebHubEvent,
  type WebHubResource,
} from "@/services/community-web-service";
import { parseSchemeOfWorkCall } from "@/services/syllabus-tutor-web-service";
import { logStandaloneFocusSession } from "@/services/learning-web-service";
import type { PeerChallengeItem } from "@/services/exam-web-service";
import type { AkekoUser } from "@/types/models";
import { GroupPostCard } from "@/components/community/group-post-card";
import { GroupCoopQuestBanner } from "@/components/community/group-coop-quest-banner";

interface StudyGroupRoomProps {
  hub: WebCommunityHub;
  uid: string;
  profile: AkekoUser | null;
  onBack: () => void;
  onHubUpdated: (patch: Partial<WebCommunityHub>) => void;
}

type RoomTab = "stream" | "cbt" | "syllabus" | "costudy" | "vault";

export function StudyGroupRoom({
  hub,
  uid,
  profile,
  onBack,
  onHubUpdated,
}: StudyGroupRoomProps) {
  const userName = profile?.fullName || profile?.displayName || "Akeko Scholar";
  const userRole = profile?.role || "student";
  const isLeader = hub.creatorId === uid || hub.memberRole === "admin";

  const [tab, setTab] = useState<RoomTab>("stream");
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // ── Stream & Composer ──
  const [posts, setPosts] = useState<WebCommunityPost[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [composerKind, setComposerKind] = useState<GroupPostKind>("discussion");
  const [composerText, setComposerText] = useState("");
  const [topicSubject, setTopicSubject] = useState(hub.subject || "Mathematics");
  const [topicTitle, setTopicTitle] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const [pollOptions, setPollOptions] = useState<string[]>(["", "", ""]);
  const [pollIsQuiz, setPollIsQuiz] = useState(false);
  const [pollCorrectIdx, setPollCorrectIdx] = useState<number>(0);
  const [pollExplanation, setPollExplanation] = useState("");
  const [uploadTitle, setUploadTitle] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [posting, setPosting] = useState(false);

  // Voice Note Recorder
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // In-Group Document Reader Modal
  const [readerFile, setReaderFile] = useState<{
    title: string;
    fileUrl: string;
    mimeType: string;
    fileName: string;
  } | null>(null);

  // ── Timed CBT Tests ──
  const [cbtTests, setCbtTests] = useState<PeerChallengeItem[]>([]);
  const [loadingCbt, setLoadingCbt] = useState(false);
  const [showCreateCbt, setShowCreateCbt] = useState(false);
  const [cbtTitle, setCbtTitle] = useState("");
  const [cbtSubject, setCbtSubject] = useState(hub.subject || "Mathematics");
  const [cbtSource, setCbtSource] = useState<"ai_syllabus" | "past_questions">("ai_syllabus");
  const [cbtExamBoard, setCbtExamBoard] = useState("JAMB");
  const [cbtCount, setCbtCount] = useState(10);
  const [cbtDuration, setCbtDuration] = useState(15);
  const [cbtClosing, setCbtClosing] = useState(() => {
    const d = new Date(Date.now() + 3 * 86400000);
    return d.toISOString().slice(0, 16);
  });
  const [cbtPostingMode, setCbtPostingMode] = useState<"full_public" | "top10_private">(
    "full_public"
  );
  const [cbtFocusMode, setCbtFocusMode] = useState(false);
  const [creatingCbt, setCreatingCbt] = useState(false);

  // ── Group Syllabus ──
  const [sprintMap, setSprintMap] = useState<Record<string, Record<string, boolean>>>({});
  const [showSyllabusEditor, setShowSyllabusEditor] = useState(false);
  const [sylTitle, setSylTitle] = useState(hub.syllabus?.title || `${hub.name} Study Syllabus`);
  const [sylSubject, setSylSubject] = useState(hub.syllabus?.subject || hub.subject || "General");
  const [sylRawText, setSylRawText] = useState("");
  const [parsingSyl, setParsingSyl] = useState(false);
  const [savingSyl, setSavingSyl] = useState(false);
  const [adoptingSyl, setAdoptingSyl] = useState(false);

  // ── Co-Study Focus Room ──
  const [coPeers, setCoPeers] = useState<CoStudyPresenceItem[]>([]);
  const [focusMins, setFocusMins] = useState<25 | 45>(25);
  const [focusTopic, setFocusTopic] = useState(hub.subject || "Group Study");
  const [focusSecondsLeft, setFocusSecondsLeft] = useState(25 * 60);
  const [focusRunning, setFocusRunning] = useState(false);

  // ── Vault, Events & Members ──
  const [resources, setResources] = useState<WebHubResource[]>([]);
  const [events, setEvents] = useState<WebHubEvent[]>([]);
  const [members, setMembers] = useState<GroupMemberItem[]>([]);
  const [showEventForm, setShowEventForm] = useState(false);
  const [evTitle, setEvTitle] = useState("");
  const [evStart, setEvStart] = useState(() =>
    new Date(Date.now() + 86400000).toISOString().slice(0, 16)
  );
  const [evLink, setEvLink] = useState("");
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [eligibleToAdd, setEligibleToAdd] = useState<EligibleInviteeItem[]>([]);
  const [selectedAddUids, setSelectedAddUids] = useState<string[]>([]);
  const [managingMembers, setManagingMembers] = useState(false);

  // 1. Live Stream Subscription
  useEffect(() => {
    setLoadingPosts(true);
    const unsub = subscribeGroupPosts(
      hub.id,
      (list) => {
        setPosts(list);
        setLoadingPosts(false);
      },
      () => {
        setLoadingPosts(false);
      }
    );
    return () => unsub();
  }, [hub.id]);

  // 2. Live Co-Study Presence
  useEffect(() => {
    const unsub = subscribeCoStudyPresence(hub.id, setCoPeers);
    return () => unsub();
  }, [hub.id]);

  // 3. Load CBT Tests, Sprint Progress, Resources, Events, Members
  const refreshRoomExtras = useCallback(async () => {
    setLoadingCbt(true);
    try {
      const [tests, sp, resList, evList, memList] = await Promise.all([
        fetchGroupCbtTests(hub.id),
        fetchGroupSprintProgress(hub.id),
        fetchGroupResources(hub.id),
        fetchHubEvents(hub.id),
        fetchGroupMembers(hub.id),
      ]);
      setCbtTests(tests);
      setSprintMap(sp);
      setResources(resList);
      setEvents(evList);
      setMembers(memList);
    } finally {
      setLoadingCbt(false);
    }
  }, [hub.id]);

  useEffect(() => {
    void refreshRoomExtras();
  }, [refreshRoomExtras]);

  // 4. Co-Study Pomodoro countdown
  useEffect(() => {
    if (!focusRunning) return;
    const id = setInterval(() => {
      setFocusSecondsLeft((prev) => {
        if (prev <= 1) {
          setFocusRunning(false);
          void setCoStudyPresence({
            hubId: hub.id,
            uid,
            name: userName,
            topic: focusTopic,
            durationMinutes: focusMins,
            active: false,
          });
          void logStandaloneFocusSession({
            uid,
            subject: focusTopic || hub.subject,
            title: `Co-Study Room: ${focusTopic || hub.subject}`,
            durationMinutes: focusMins,
            sessionNote: `Co-Study Room session in ${hub.name}`,
          }).catch(() => {});
          setNotice(`Logged ${focusMins} verified study minutes to your Study Planner & Streak!`);
          return focusMins * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [focusRunning, focusMins, focusTopic, hub.id, hub.name, hub.subject, uid, userName]);

  // Voice Note Recording Helpers
  const startVoiceRecording = async () => {
    setErrorMsg(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      audioChunksRef.current = [];
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      mr.onstop = () => {
        const blob = new Blob(audioChunksRef.current, { type: mr.mimeType || "audio/webm" });
        setRecordedBlob(blob);
        setRecordedUrl(URL.createObjectURL(blob));
        stream.getTracks().forEach((t) => t.stop());
      };
      mediaRecorderRef.current = mr;
      mr.start();
      setRecording(true);
      setRecordSeconds(0);
      recordTimerRef.current = setInterval(() => {
        setRecordSeconds((s) => {
          if (s >= 180) {
            mr.stop();
            setRecording(false);
            if (recordTimerRef.current) clearInterval(recordTimerRef.current);
            return 180;
          }
          return s + 1;
        });
      }, 1000);
    } catch {
      setErrorMsg("Microphone permission is required to record a voice note.");
    }
  };

  const stopVoiceRecording = () => {
    if (mediaRecorderRef.current && recording) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
    }
  };

  // Publish Group Post (All 8 Modes!)
  const handlePublishGroupPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (posting) return;
    setErrorMsg(null);

    if (composerKind === "voice_note" && !recordedBlob) {
      setErrorMsg("Record a voice note first before posting.");
      return;
    }
    if (composerKind === "file_share" && !selectedFile) {
      setErrorMsg("Choose a PDF, image, or document file (up to 10 MB) to upload.");
      return;
    }
    if (composerKind === "video_link" && !videoUrl.trim()) {
      setErrorMsg("Paste a YouTube, Vimeo, or Loom video link.");
      return;
    }
    if (composerKind === "poll") {
      const validOpts = pollOptions.map((o) => o.trim()).filter(Boolean);
      if (validOpts.length < 2) {
        setErrorMsg("Enter at least 2 poll options.");
        return;
      }
    }
    if (
      !composerText.trim() &&
      composerKind !== "voice_note" &&
      composerKind !== "file_share" &&
      composerKind !== "video_link"
    ) {
      setErrorMsg("Write a message or question to share with your group.");
      return;
    }

    setPosting(true);
    try {
      let attachment: Record<string, unknown> | null = null;
      let textToSend = composerText.trim();

      if (composerKind === "topic_share") {
        attachment = { subject: topicSubject.trim() || hub.subject, topic: topicTitle.trim() };
      } else if (composerKind === "doubt_qa") {
        attachment = { subject: topicSubject.trim() || hub.subject, topic: topicTitle.trim() };
      } else if (composerKind === "voice_note" && recordedBlob) {
        const uploaded = await uploadGroupVoiceNote({
          hubId: hub.id,
          uid,
          blob: recordedBlob,
          durationSec: Math.max(1, recordSeconds),
        });
        attachment = uploaded;
        if (!textToSend) textToSend = `Shared a voice note explanation (${hub.subject}).`;
      } else if (composerKind === "video_link") {
        attachment = { videoUrl: videoUrl.trim() };
        if (!textToSend) textToSend = "Shared a study video resource with the group.";
      } else if (composerKind === "file_share" && selectedFile) {
        const resDoc = await uploadGroupStudyFile({
          hubId: hub.id,
          uid,
          uploaderName: userName,
          title: uploadTitle.trim() || selectedFile.name,
          subject: hub.subject,
          file: selectedFile,
        });
        setResources((prev) => [resDoc, ...prev]);
        attachment = {
          title: resDoc.title,
          fileName: resDoc.fileName,
          fileUrl: resDoc.fileUrl,
          mimeType: resDoc.mimeType,
          sizeBytes: resDoc.sizeBytes,
        };
        if (!textToSend) textToSend = `Uploaded readable study file: **${resDoc.title}**`;
      }

      await publishGroupPost({
        hubId: hub.id,
        uid,
        authorName: userName,
        authorRole: userRole,
        postKind: composerKind,
        text: textToSend,
        attachment,
        pollOptions: composerKind === "poll" ? pollOptions : undefined,
        pollCorrectIndex: composerKind === "poll" && pollIsQuiz ? pollCorrectIdx : null,
        pollExplanation: composerKind === "poll" && pollIsQuiz ? pollExplanation : undefined,
      });

      setComposerText("");
      setTopicTitle("");
      setVideoUrl("");
      setSelectedFile(null);
      setUploadTitle("");
      setRecordedBlob(null);
      setRecordedUrl(null);
      setPollOptions(["", "", ""]);
      setPollExplanation("");
      setComposerKind("discussion");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not publish post.");
    } finally {
      setPosting(false);
    }
  };

  // Create Timed Group CBT Test
  const handleCreateCbtTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cbtTitle.trim()) return;
    setCreatingCbt(true);
    setErrorMsg(null);
    try {
      const res = await callManageStudyGroup<{ ok: boolean; challengeCode: string }>({
        action: "create_group_cbt_test",
        hubId: hub.id,
        title: cbtTitle.trim(),
        subject: cbtSubject.trim() || hub.subject,
        sourceKind: cbtSource,
        examType: cbtExamBoard,
        questionCount: cbtCount,
        durationMinutes: cbtDuration,
        closingDateIso: new Date(cbtClosing).toISOString(),
        resultPostingMode: cbtPostingMode,
        enforceFocusMode: cbtFocusMode,
      });
      setShowCreateCbt(false);
      setCbtTitle("");
      setNotice(
        `Timed Group CBT Test launched (Code: ${res.challengeCode})! All group members have been notified.`
      );
      void refreshRoomExtras();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not create timed CBT test.");
    } finally {
      setCreatingCbt(false);
    }
  };

  // Save Group Syllabus (Manual lines OR AI-parsed Scheme of Work!)
  const handleSaveGroupSyllabus = async (useAiParser: boolean) => {
    if (!sylTitle.trim() || !sylRawText.trim()) {
      setErrorMsg("Enter a syllabus title and paste topics or your Scheme of Work.");
      return;
    }
    setErrorMsg(null);
    if (useAiParser) setParsingSyl(true);
    else setSavingSyl(true);

    try {
      let topics: Array<{ id: string; week: number; title: string; objectives: string[] }> = [];
      if (useAiParser) {
        const parsed = await parseSchemeOfWorkCall({
          schemeText: sylRawText,
          subject: sylSubject || hub.subject,
          examType: "Study Group Syllabus",
          level: hub.targetStage,
          saveToStudent: false,
        });
        const flattened = (parsed.syllabus?.modules || []).flatMap((m) => m.topics || []);
        topics = flattened.map((t, idx) => ({
          id: `t_${idx + 1}`,
          week: Number(t.weekNumber || idx + 1),
          title: t.title,
          objectives: t.objectives || [],
        }));
      } else {
        topics = sylRawText
          .split("\n")
          .map((l) => l.replace(/^[-•*\d.)\s]+/, "").trim())
          .filter(Boolean)
          .map((title, idx) => ({
            id: `t_${idx + 1}`,
            week: idx + 1,
            title,
            objectives: [],
          }));
      }

      if (topics.length === 0) {
        throw new Error("Could not extract any syllabus topics.");
      }

      const res = await callManageStudyGroup<{ ok: boolean; syllabus: GroupSyllabusData }>({
        action: "save_group_syllabus",
        hubId: hub.id,
        syllabus: {
          title: sylTitle.trim(),
          subject: sylSubject.trim() || hub.subject,
          level: hub.targetStage,
          topics,
        },
      });
      onHubUpdated({ syllabus: res.syllabus });
      setShowSyllabusEditor(false);
      setSylRawText("");
      setNotice(`Published Group Syllabus "${res.syllabus.title}" (${topics.length} topics)!`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not save group syllabus.");
    } finally {
      setParsingSyl(false);
      setSavingSyl(false);
    }
  };

  const handleAdoptSyllabus = async () => {
    if (!hub.syllabus) return;
    setAdoptingSyl(true);
    try {
      await adoptGroupSyllabusToStudent({
        uid,
        hubId: hub.id,
        hubName: hub.name,
        syllabus: hub.syllabus,
      });
      setNotice("Adopted Group Syllabus into your AI Tutor Syllabuses! Open AI Tutor → Syllabus Studio anytime.");
    } finally {
      setAdoptingSyl(false);
    }
  };

  const handleToggleSyllabusTopic = async (topicId: string) => {
    const myDone = Boolean(sprintMap[uid]?.[topicId]);
    const nextVal = !myDone;
    setSprintMap((prev) => ({
      ...prev,
      [uid]: { ...(prev[uid] || {}), [topicId]: nextVal },
    }));
    await toggleGroupSyllabusTopicDone({
      hubId: hub.id,
      uid,
      topicId,
      completed: nextVal,
    }).catch(() => {});
  };

  const handleStartFocusTimer = async () => {
    if (!focusRunning) {
      setFocusRunning(true);
      await setCoStudyPresence({
        hubId: hub.id,
        uid,
        name: userName,
        topic: focusTopic,
        durationMinutes: Math.max(1, Math.ceil(focusSecondsLeft / 60)),
        active: true,
      }).catch(() => {});
    } else {
      setFocusRunning(false);
      await setCoStudyPresence({
        hubId: hub.id,
        uid,
        name: userName,
        topic: focusTopic,
        durationMinutes: focusMins,
        active: false,
      }).catch(() => {});
    }
  };

  const handleLoadInviteesForGroup = async () => {
    setManagingMembers(true);
    try {
      const res = await callManageStudyGroup<{ invitees?: EligibleInviteeItem[] }>({
        action: "list_eligible_invitees",
        sponsorCodes: hub.linkedSponsorCodes,
        institutionId: profile?.institutionId || undefined,
      });
      const existingSet = new Set(members.map((m) => m.uid));
      setEligibleToAdd((res.invitees || []).filter((i) => !existingSet.has(i.uid)));
    } finally {
      setManagingMembers(false);
    }
  };

  const handleAddSelectedMembers = async () => {
    if (selectedAddUids.length === 0) return;
    setManagingMembers(true);
    try {
      const res = await callManageStudyGroup<{ addedCount: number }>({
        action: "add_members",
        hubId: hub.id,
        targetUids: selectedAddUids,
      });
      setSelectedAddUids([]);
      setNotice(`Added & notified ${res.addedCount} member(s)!`);
      void refreshRoomExtras();
    } finally {
      setManagingMembers(false);
    }
  };

  const inviteUrl =
    hub.inviteCode && typeof window !== "undefined"
      ? `${window.location.origin}/community/join/${hub.inviteCode}`
      : hub.inviteCode
        ? `/community/join/${hub.inviteCode}`
        : "";

  const collectiveSyllabusStats = useMemo(() => {
    const topics = hub.syllabus?.topics || [];
    if (topics.length === 0) return { avgPct: 0, perTopicCounts: {} as Record<string, number> };
    const memberCount = Math.max(1, Object.keys(sprintMap).length);
    const perTopicCounts: Record<string, number> = {};
    let totalChecks = 0;
    topics.forEach((t) => {
      let c = 0;
      Object.values(sprintMap).forEach((mMap) => {
        if (mMap[t.id]) c++;
      });
      perTopicCounts[t.id] = c;
      totalChecks += c;
    });
    const avgPct = Math.round((totalChecks / (topics.length * memberCount)) * 100);
    return { avgPct, perTopicCounts };
  }, [hub.syllabus, sprintMap]);

  return (
    <div className="space-y-5">
      {/* Top Group Room Header */}
      <div className="rounded-xl border bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-1 rounded-xl border bg-background px-3 py-1.5 text-xs font-bold hover:border-brand"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> All Study Groups
              </button>
              <span className="rounded-full bg-brand-light px-2.5 py-0.5 text-xs font-extrabold uppercase text-brand">
                {hub.ownerRole === "sponsor"
                  ? "Sponsored Cohort"
                  : hub.ownerRole === "institution"
                    ? "School / Class Group"
                    : hub.ownerRole === "parent"
                      ? "Family Study Circle"
                      : hub.ownerRole === "mentor"
                        ? "Mentor Cohort"
                        : "Official Study Group"}
              </span>
              {hub.isPrivate && (
                <span className="inline-flex items-center gap-1 rounded-full bg-brand-light px-2.5 py-0.5 text-xs font-bold text-brand">
                  <KeyRound className="h-3 w-3" /> Private / Invite-Gated
                </span>
              )}
            </div>
            <h1 className="font-heading text-xl font-extrabold sm:text-2xl">{hub.name}</h1>
            <p className="text-xs text-muted-foreground max-w-3xl">
              {hub.description || `${hub.subject} peer study & reading group`} · Hosted by{" "}
              <strong className="text-foreground">{hub.organizationName || hub.creatorName || "Akeko+"}</strong>{" "}
              · {hub.memberCount} member{hub.memberCount === 1 ? "" : "s"}
              {coPeers.length > 0 ? ` · ${coPeers.length} studying right now` : ""}
            </p>
          </div>

          {hub.inviteCode && (
            <button
              type="button"
              onClick={() => {
                if (inviteUrl) void navigator.clipboard.writeText(inviteUrl);
                setCopiedInvite(true);
                setTimeout(() => setCopiedInvite(false), 2000);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3.5 py-2 text-xs font-bold hover:border-brand"
            >
              {copiedInvite ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedInvite ? "Invite Link Copied!" : `Invite Code: ${hub.inviteCode}`}
            </button>
          )}
        </div>

        {/* 5 Room Navigation Tabs */}
        <div className="flex flex-nowrap gap-2 overflow-x-auto border-t pt-3 pb-1 sm:flex-wrap sm:pb-0">
          {(
            [
              { id: "stream", label: "Study Stream", icon: Layers },
              { id: "cbt", label: `Timed CBT Tests (${cbtTests.length})`, icon: Trophy },
              {
                id: "syllabus",
                label: `Group Syllabus${hub.syllabus ? ` (${hub.syllabus.topics.length})` : ""}`,
                icon: BookOpen,
              },
              {
                id: "costudy",
                label: `Co-Study Room${coPeers.length > 0 ? ` (${coPeers.length} live)` : ""}`,
                icon: Timer,
              },
              {
                id: "vault",
                label: `Files, Events & Members`,
                icon: Users,
              },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
                  tab === t.id
                    ? "bg-brand text-white shadow-sm"
                    : "border bg-background text-muted-foreground hover:border-brand/50"
                }`}
              >
                <Icon className="h-3.5 w-3.5" /> {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" /> {notice}
          </span>
          <button type="button" onClick={() => setNotice(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {errorMsg && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs font-semibold text-rose-800 dark:text-rose-200">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* ==================== TAB 1: STUDY STREAM ==================== */}
      {tab === "stream" && (
        <div className="grid gap-6 lg:grid-cols-12 items-start">
          <div className="space-y-5 lg:col-span-8">
            {/* Phase 3: Study Group Co-op Quest */}
            <GroupCoopQuestBanner
              hubId={hub.id}
              uid={uid}
              displayName={userName}
              canCreate={true}
            />

            {/* Multi-Mode Peer Study Composer */}
            <form onSubmit={handlePublishGroupPost} className="rounded-xl border bg-card p-5 space-y-3.5">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: "discussion", label: "Discuss", icon: Layers },
                    { id: "topic_share", label: "Topic", icon: BookOpen },
                    { id: "doubt_qa", label: "Doubt Q&A", icon: HelpCircle },
                    { id: "poll", label: "Poll / Quiz", icon: Award },
                    { id: "voice_note", label: "Voice Note", icon: Mic },
                    { id: "video_link", label: "Video Link", icon: Video },
                    { id: "file_share", label: "Readable File", icon: Upload },
                    { id: "milestone", label: "Milestone", icon: Flame },
                  ] as const
                ).map((mode) => {
                  const Icon = mode.icon;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setComposerKind(mode.id)}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-bold transition ${
                        composerKind === mode.id
                          ? "border-brand bg-brand text-white"
                          : "bg-background text-muted-foreground hover:border-brand/50"
                      }`}
                    >
                      <Icon className="h-3 w-3" /> {mode.label}
                    </button>
                  );
                })}
              </div>

              {(composerKind === "topic_share" || composerKind === "doubt_qa") && (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <input
                    value={topicSubject}
                    onChange={(e) => setTopicSubject(e.target.value)}
                    placeholder="Subject (e.g., Physics, Chemistry, English)"
                    className="rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                  />
                  <input
                    value={topicTitle}
                    onChange={(e) => setTopicTitle(e.target.value)}
                    placeholder="Topic (e.g., Electrolysis, Quadratic Equations)"
                    className="rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                  />
                </div>
              )}

              {composerKind === "video_link" && (
                <input
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  placeholder="Paste YouTube, Vimeo, or Loom link (renders inline video player)..."
                  className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-xs focus:outline-none focus:border-brand"
                />
              )}

              {composerKind === "voice_note" && (
                <div className="rounded-2xl border border-rose-500/25 bg-rose-500/5 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold">
                      <Mic className={`h-4 w-4 text-rose-500 ${recording ? "animate-pulse" : ""}`} />
                      {recording
                        ? `Recording... ${Math.floor(recordSeconds / 60)}:${String(
                            recordSeconds % 60
                          ).padStart(2, "0")} / 3:00`
                        : recordedBlob
                          ? `Voice note ready (${recordSeconds}s)`
                          : "Record a quick voice explanation (max 3 mins)"}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        recording ? stopVoiceRecording() : void startVoiceRecording()
                      }
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-extrabold text-white ${
                        recording ? "bg-rose-600" : "bg-brand"
                      }`}
                    >
                      {recording ? (
                        <>
                          <StopCircle className="h-3.5 w-3.5" /> Stop
                        </>
                      ) : (
                        <>
                          <Mic className="h-3.5 w-3.5" /> {recordedBlob ? "Re-Record" : "Start Recording"}
                        </>
                      )}
                    </button>
                  </div>
                  {recordedUrl && <audio controls src={recordedUrl} className="w-full h-9" />}
                </div>
              )}

              {composerKind === "file_share" && (
                <div className="rounded-2xl border border-sky-500/25 bg-sky-500/5 p-3.5 space-y-2.5">
                  <input
                    value={uploadTitle}
                    onChange={(e) => setUploadTitle(e.target.value)}
                    placeholder="Document Title (e.g., WAEC Organic Chemistry Summary Notes)"
                    className="w-full rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                  />
                  <input
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.doc,.docx"
                    onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                    className="block w-full text-xs text-muted-foreground file:mr-3 file:rounded-lg file:border-0 file:bg-brand file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-white"
                  />
                  <p className="text-xs text-muted-foreground">
                    PDFs &amp; images open directly inside the group&apos;s built-in reader (max 10 MB).
                  </p>
                </div>
              )}

              {composerKind === "poll" && (
                <div className="rounded-2xl border bg-background p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold">Poll Options</span>
                    <label className="flex items-center gap-1.5 text-xs font-bold text-brand">
                      <input
                        type="checkbox"
                        checked={pollIsQuiz}
                        onChange={(e) => setPollIsQuiz(e.target.checked)}
                        className="accent-brand"
                      />
                      Concept Quiz (has correct answer)
                    </label>
                  </div>
                  {pollOptions.map((opt, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      {pollIsQuiz && (
                        <input
                          type="radio"
                          name="correctPollIdx"
                          checked={pollCorrectIdx === idx}
                          onChange={() => setPollCorrectIdx(idx)}
                          title="Mark as correct answer"
                          className="accent-emerald-600"
                        />
                      )}
                      <input
                        value={opt}
                        onChange={(e) =>
                          setPollOptions((prev) =>
                            prev.map((v, i) => (i === idx ? e.target.value : v))
                          )
                        }
                        placeholder={`Option ${idx + 1}`}
                        className="flex-1 rounded-xl border bg-card px-3 py-2 text-xs focus:outline-none focus:border-brand"
                      />
                    </div>
                  ))}
                  {pollOptions.length < 4 && (
                    <button
                      type="button"
                      onClick={() => setPollOptions((prev) => [...prev, ""])}
                      className="text-xs font-bold text-brand hover:underline"
                    >
                      + Add Option
                    </button>
                  )}
                  {pollIsQuiz && (
                    <input
                      value={pollExplanation}
                      onChange={(e) => setPollExplanation(e.target.value)}
                      placeholder="Short explanation revealed after members vote..."
                      className="w-full rounded-xl border bg-card px-3 py-2 text-xs focus:outline-none focus:border-brand"
                    />
                  )}
                </div>
              )}

              <textarea
                rows={3}
                value={composerText}
                onChange={(e) => setComposerText(e.target.value)}
                placeholder={
                  composerKind === "doubt_qa"
                    ? "Post the exact question or concept you're stuck on (peers & AI Tutor can verify!)..."
                    : composerKind === "poll"
                      ? "Ask your group poll or quick concept quiz question..."
                      : composerKind === "milestone"
                        ? "Celebrate a study milestone, streak, or score jump with your group..."
                        : `Share a study note, topic insight, or update inside ${hub.name}...`
                }
                className="w-full resize-none rounded-2xl border bg-background p-3 text-xs sm:text-sm focus:outline-none focus:border-brand"
              />

              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">
                  {hub.isPrivate
                    ? "Enclosed Private Group Stream — visible only to members"
                    : "Study Group Stream"}
                </span>
                <button
                  type="submit"
                  disabled={posting}
                  className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-white disabled:opacity-50"
                >
                  {posting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                  Share to Group
                </button>
              </div>
            </form>

            {/* Posts Feed */}
            {loadingPosts ? (
              <div className="flex items-center justify-center py-12 text-xs text-muted-foreground">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-brand" /> Loading study stream...
              </div>
            ) : posts.length === 0 ? (
              <div className="rounded-xl border border-dashed bg-card p-10 text-center text-xs text-muted-foreground">
                No study posts in this group yet. Share a topic, voice note, poll, or file above!
              </div>
            ) : (
              <div className="space-y-4">
                {posts.map((p) => (
                  <GroupPostCard
                    key={p.id}
                    post={p}
                    hubId={hub.id}
                    currentUid={uid}
                    currentUserName={userName}
                    currentUserRole={userRole}
                    isLeader={isLeader}
                    onToggleLike={(post) =>
                      void toggleLikeGroupPost(
                        hub.id,
                        post.id,
                        uid,
                        post.likedBy.includes(uid)
                      )
                    }
                    onOpenFileReader={(f) => setReaderFile(f)}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Right Sidebar: Live Group Pulse */}
          <aside className="space-y-4 lg:col-span-4">
            {/* Active Timed CBT Widget */}
            <div className="rounded-xl border bg-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 font-heading text-sm font-extrabold">
                  <Trophy className="h-4 w-4 text-brand" /> Active Timed CBT Tests
                </h3>
                <button
                  type="button"
                  onClick={() => setTab("cbt")}
                  className="text-xs font-bold text-brand hover:underline"
                >
                  View All
                </button>
              </div>
              {cbtTests.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No timed CBT tests scheduled yet.
                </p>
              ) : (
                cbtTests.slice(0, 2).map((t) => (
                  <div key={t.code} className="rounded-2xl border bg-background p-3 text-xs space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-extrabold">{t.title}</p>
                      <span className="shrink-0 rounded-full bg-brand-light px-2 py-0.5 text-xs font-bold text-brand">
                        {t.durationMinutes}m
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {t.entries.length} submitted · Closes{" "}
                      {t.availableUntilMs
                        ? new Date(t.availableUntilMs).toLocaleDateString()
                        : "Open"}
                    </p>
                    <Link
                      href={`/exam-prep?challenge=${t.code}`}
                      className="block w-full rounded-xl bg-brand py-1.5 text-center text-xs font-extrabold text-white hover:bg-brand-dark"
                    >
                      Take Timed CBT →
                    </Link>
                  </div>
                ))
              )}
            </div>

            {/* Group Syllabus Snapshot */}
            <div className="rounded-xl border bg-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 font-heading text-sm font-extrabold">
                  <BookOpen className="h-4 w-4 text-brand" /> Group Syllabus Pulse
                </h3>
                <button
                  type="button"
                  onClick={() => setTab("syllabus")}
                  className="text-xs font-bold text-brand hover:underline"
                >
                  Open
                </button>
              </div>
              {hub.syllabus ? (
                <>
                  <p className="text-xs font-bold">{hub.syllabus.title}</p>
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs font-bold">
                      <span>Collective Mastery</span>
                      <span className="text-emerald-600">{collectiveSyllabusStats.avgPct}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-emerald-500"
                        style={{ width: `${collectiveSyllabusStats.avgPct}%` }}
                      />
                    </div>
                  </div>
                </>
              ) : (
                <p className="text-xs text-muted-foreground">
                  No syllabus assigned yet. {isLeader ? "Create one in the Syllabus tab!" : ""}
                </p>
              )}
            </div>

            {/* Live Co-Study Peers */}
            <div className="rounded-xl border bg-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 font-heading text-sm font-extrabold">
                  <Timer className="h-4 w-4 text-emerald-500" /> Studying Right Now ({coPeers.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setTab("costudy")}
                  className="text-xs font-bold text-brand hover:underline"
                >
                  Join Room
                </button>
              </div>
              {coPeers.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Start a 25-min Pomodoro in the Co-Study Room to inspire peers to study with you!
                </p>
              ) : (
                <div className="space-y-1.5">
                  {coPeers.slice(0, 5).map((p) => (
                    <div key={p.uid} className="flex items-center justify-between rounded-xl bg-background px-3 py-2 text-xs">
                      <span className="font-bold">{p.name}</span>
                      <span className="text-xs text-emerald-600 font-semibold truncate max-w-[130px]">
                        {p.topic}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* ==================== TAB 2: TIMED CBT TESTS & AUTO-POSTED RESULTS ==================== */}
      {tab === "cbt" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-5">
            <div>
              <h2 className="font-heading text-lg font-extrabold">
                Live Timed Group CBT Tests &amp; Results Board
              </h2>
              <p className="text-xs text-muted-foreground">
                Each student takes the timed CBT before the closing date — results automatically update the Group Leaderboard and post to the stream.
              </p>
            </div>
            {isLeader && (
              <button
                type="button"
                onClick={() => setShowCreateCbt((v) => !v)}
                className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-white"
              >
                <Plus className="h-4 w-4" /> Create Timed CBT Test
              </button>
            )}
          </div>

          {showCreateCbt && isLeader && (
            <form onSubmit={handleCreateCbtTest} className="rounded-xl border border-brand/35 bg-card p-6 space-y-4">
              <h3 className="font-heading text-base font-extrabold">Launch a Timed Group CBT Test</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-bold">Test Title *</label>
                  <input
                    required
                    value={cbtTitle}
                    onChange={(e) => setCbtTitle(e.target.value)}
                    placeholder="e.g., Week 4 Electrolysis & Gas Laws Timed CBT"
                    className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold">Subject *</label>
                  <input
                    required
                    value={cbtSubject}
                    onChange={(e) => setCbtSubject(e.target.value)}
                    className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold">Question Source</label>
                  <select
                    value={cbtSource}
                    onChange={(e) =>
                      setCbtSource(e.target.value as "ai_syllabus" | "past_questions")
                    }
                    className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs font-semibold focus:outline-none focus:border-brand"
                  >
                    <option value="ai_syllabus">AI-Generated From Group Syllabus / Subject</option>
                    <option value="past_questions">Live Past Questions Vault (JAMB/WAEC/NECO)</option>
                  </select>
                </div>
                {cbtSource === "past_questions" ? (
                  <div>
                    <label className="text-xs font-bold">Exam Board</label>
                    <select
                      value={cbtExamBoard}
                      onChange={(e) => setCbtExamBoard(e.target.value)}
                      className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs font-semibold focus:outline-none focus:border-brand"
                    >
                      <option value="JAMB">JAMB</option>
                      <option value="WAEC">WAEC</option>
                      <option value="NECO">NECO</option>
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="text-xs font-bold">Result Posting Mode</label>
                    <select
                      value={cbtPostingMode}
                      onChange={(e) =>
                        setCbtPostingMode(e.target.value as "full_public" | "top10_private")
                      }
                      className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs font-semibold focus:outline-none focus:border-brand"
                    >
                      <option value="full_public">Post Each Student&apos;s Score &amp; Rank to Group</option>
                      <option value="top10_private">Top-10 Podium Public + Private Individual Scores</option>
                    </select>
                  </div>
                )}
                <div>
                  <label className="text-xs font-bold">Questions &amp; Time Limit (Mins)</label>
                  <div className="mt-1 flex gap-2">
                    <input
                      type="number"
                      min={5}
                      max={40}
                      value={cbtCount}
                      onChange={(e) => setCbtCount(Number(e.target.value))}
                      className="w-1/2 rounded-xl border bg-background px-3 py-2 text-xs"
                    />
                    <input
                      type="number"
                      min={5}
                      max={120}
                      value={cbtDuration}
                      onChange={(e) => setCbtDuration(Number(e.target.value))}
                      className="w-1/2 rounded-xl border bg-background px-3 py-2 text-xs"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs font-bold">Closing Date &amp; Time *</label>
                  <input
                    type="datetime-local"
                    required
                    value={cbtClosing}
                    onChange={(e) => setCbtClosing(e.target.value)}
                    className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={cbtFocusMode}
                  onChange={(e) => setCbtFocusMode(e.target.checked)}
                  className="accent-brand"
                />
                Enforce Focus Proctoring (tracks tab switches during test)
              </label>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateCbt(false)}
                  className="rounded-xl border px-4 py-2 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingCbt}
                  className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-extrabold text-white disabled:opacity-50"
                >
                  {creatingCbt ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trophy className="h-3.5 w-3.5" />}
                  {creatingCbt ? "Generating Questions & Launching..." : "Launch Timed CBT Test"}
                </button>
              </div>
            </form>
          )}

          {loadingCbt ? (
            <div className="flex items-center justify-center py-12 text-xs text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-brand" /> Loading timed tests...
            </div>
          ) : cbtTests.length === 0 ? (
            <div className="rounded-xl border border-dashed bg-card p-10 text-center text-xs text-muted-foreground">
              No timed CBT tests have been created for this group yet.
            </div>
          ) : (
            <div className="space-y-4">
              {cbtTests.map((t) => {
                const isClosed =
                  t.status === "closed" ||
                  (t.availableUntilMs > 0 && t.availableUntilMs < Date.now());
                const myEntry = t.entries.find((e) => e.uid === uid);

                return (
                  <div key={t.code} className="rounded-xl border bg-card p-5 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${
                              isClosed
                                ? "bg-muted text-muted-foreground"
                                : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            }`}
                          >
                            {isClosed ? "Closed" : "Open Now"}
                          </span>
                          <span className="rounded-full bg-brand-light px-2.5 py-0.5 text-xs font-bold text-brand">
                            {t.subject} · {t.questionCount} Qs · {t.durationMinutes} mins
                          </span>
                          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                            <Clock className="h-3 w-3" /> Closes{" "}
                            {t.availableUntilMs
                              ? new Date(t.availableUntilMs).toLocaleString()
                              : "No deadline"}
                          </span>
                        </div>
                        <h3 className="mt-1.5 font-heading text-lg font-extrabold">{t.title}</h3>
                      </div>

                      {!isClosed && (
                        <Link
                          href={`/exam-prep?challenge=${t.code}`}
                          className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-white"
                        >
                          <Play className="h-3.5 w-3.5 fill-current" />
                          {myEntry ? "View / Retake CBT" : "Take Timed CBT →"}
                        </Link>
                      )}
                    </div>

                    {/* Live Posted Results Board */}
                    <div className="rounded-2xl border bg-background p-4 space-y-2.5">
                      <p className="text-xs font-extrabold">
                        Posted Group Results ({t.entries.length} submitted)
                      </p>
                      {t.entries.length === 0 ? (
                        <p className="text-xs text-muted-foreground">
                          Be the first member to complete this test and set the benchmark!
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {t.entries.slice(0, 15).map((entry, idx) => (
                            <div
                              key={entry.uid}
                              className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-xs ${
                                entry.uid === uid
                                  ? "border-brand bg-brand-light/30"
                                  : "bg-card"
                              }`}
                            >
                              <div className="flex items-center gap-2.5">
                                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-muted text-xs font-extrabold">
                                  #{idx + 1}
                                </span>
                                <span className="font-bold">
                                  {entry.name} {entry.uid === uid ? "(You)" : ""}
                                </span>
                              </div>
                              <div className="flex items-center gap-3 text-xs">
                                <span className="text-muted-foreground">
                                  {Math.floor(entry.elapsedSeconds / 60)}m{" "}
                                  {String(entry.elapsedSeconds % 60).padStart(2, "0")}s
                                </span>
                                <span className="font-extrabold text-emerald-600 dark:text-emerald-400">
                                  {entry.scorePercent}% ({entry.score}/{entry.total})
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 3: GROUP SYLLABUS ==================== */}
      {tab === "syllabus" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-5">
            <div>
              <h2 className="font-heading text-lg font-extrabold">
                {hub.syllabus ? hub.syllabus.title : "Group Study Syllabus"}
              </h2>
              <p className="text-xs text-muted-foreground">
                Study through the same structured syllabus together — check off topics as you master them or adopt the syllabus into your AI Tutor.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {hub.syllabus && (
                <button
                  type="button"
                  disabled={adoptingSyl}
                  onClick={() => void handleAdoptSyllabus()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {adoptingSyl ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BookOpen className="h-3.5 w-3.5" />}
                  Adopt to My AI Tutor
                </button>
              )}
              {isLeader && (
                <button
                  type="button"
                  onClick={() => setShowSyllabusEditor((v) => !v)}
                  className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-white"
                >
                  <Plus className="h-4 w-4" /> {hub.syllabus ? "Edit Syllabus" : "Create Group Syllabus"}
                </button>
              )}
            </div>
          </div>

          {showSyllabusEditor && isLeader && (
            <div className="rounded-xl border border-brand/35 bg-card p-6 space-y-4">
              <h3 className="font-heading text-base font-extrabold">Build Group Study Syllabus</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  value={sylTitle}
                  onChange={(e) => setSylTitle(e.target.value)}
                  placeholder="Syllabus Title (e.g., 8-Week JAMB Physics Revision Plan)"
                  className="rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                />
                <input
                  value={sylSubject}
                  onChange={(e) => setSylSubject(e.target.value)}
                  placeholder="Subject (e.g., Physics)"
                  className="rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                />
              </div>
              <textarea
                rows={5}
                value={sylRawText}
                onChange={(e) => setSylRawText(e.target.value)}
                placeholder="Paste a Scheme of Work paragraph (for AI parsing) OR list one topic per line:&#10;Week 1: Motion & Newton's Laws&#10;Week 2: Work, Energy & Power&#10;Week 3: Waves & Optics"
                className="w-full rounded-2xl border bg-background p-3 text-xs focus:outline-none focus:border-brand"
              />
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  disabled={savingSyl || parsingSyl}
                  onClick={() => void handleSaveGroupSyllabus(false)}
                  className="rounded-xl border bg-background px-4 py-2 text-xs font-bold hover:border-brand disabled:opacity-50"
                >
                  {savingSyl ? "Saving..." : "Save Line-by-Line"}
                </button>
                <button
                  type="button"
                  disabled={savingSyl || parsingSyl}
                  onClick={() => void handleSaveGroupSyllabus(true)}
                  className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-extrabold text-white disabled:opacity-50"
                >
                  {parsingSyl ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Layers className="h-3.5 w-3.5" />}
                  {parsingSyl ? "AI Parsing Scheme of Work..." : "Parse with AI & Publish"}
                </button>
              </div>
            </div>
          )}

          {!hub.syllabus ? (
            <div className="rounded-xl border border-dashed bg-card p-10 text-center text-xs text-muted-foreground">
              No Group Syllabus published yet. {isLeader ? "Click 'Create Group Syllabus' above to add one for your members!" : "Ask your group leader to publish a study syllabus."}
            </div>
          ) : (
            <div className="rounded-xl border bg-card p-6 space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span>Collective Group Mastery Progress</span>
                  <span className="text-emerald-600">{collectiveSyllabusStats.avgPct}%</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-colors"
                    style={{ width: `${collectiveSyllabusStats.avgPct}%` }}
                  />
                </div>
              </div>

              <div className="space-y-2.5">
                {hub.syllabus.topics.map((t) => {
                  const done = Boolean(sprintMap[uid]?.[t.id]);
                  const peersDone = collectiveSyllabusStats.perTopicCounts[t.id] || 0;
                  return (
                    <div
                      key={t.id}
                      className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 transition ${
                        done ? "border-emerald-500/30 bg-emerald-500/5" : "bg-background"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => void handleToggleSyllabusTopic(t.id)}
                        className="flex flex-1 items-start gap-3 text-left"
                      >
                        {done ? (
                          <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                        ) : (
                          <Square className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                        )}
                        <div>
                          <span className="text-xs font-extrabold uppercase text-brand">
                            Week {t.week} · {peersDone} member{peersDone === 1 ? "" : "s"} completed
                          </span>
                          <p className={`text-sm font-bold ${done ? "line-through opacity-75" : ""}`}>
                            {t.title}
                          </p>
                          {t.objectives?.length > 0 && (
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              {t.objectives.slice(0, 2).join(" • ")}
                            </p>
                          )}
                        </div>
                      </button>

                      <div className="flex gap-2">
                        <Link
                          href={`/tutor?openSubject=${encodeURIComponent(
                            hub.syllabus?.subject || hub.subject
                          )}&openTopic=${encodeURIComponent(t.title)}`}
                          className="inline-flex items-center gap-1 rounded-xl bg-brand px-3 py-1.5 text-xs font-extrabold text-white"
                        >
                          <Bot className="h-3.5 w-3.5" /> Study with Tutor
                        </Link>
                        <Link
                          href={`/exam-prep?drillSubject=${encodeURIComponent(
                            hub.syllabus?.subject || hub.subject
                          )}&drillTopic=${encodeURIComponent(t.title)}`}
                          className="rounded-xl border bg-card px-3 py-1.5 text-xs font-bold hover:border-brand"
                        >
                          Drill CBT
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 4: CO-STUDY FOCUS ROOM ==================== */}
      {tab === "costudy" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="rounded-xl border bg-card p-6 lg:col-span-7 text-center space-y-5">
            <div>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
                <Timer className="h-3.5 w-3.5" /> Live Co-Study Pomodoro Room
              </span>
              <h2 className="mt-2 font-heading text-xl font-extrabold">
                Study Together with {hub.name}
              </h2>
              <p className="text-xs text-muted-foreground">
                Completed focus sessions automatically update your Study Planner Daily Ring &amp; Streak!
              </p>
            </div>

            <div className="mx-auto max-w-sm space-y-3">
              <div className="flex justify-center gap-2">
                {([25, 45] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    disabled={focusRunning}
                    onClick={() => {
                      setFocusMins(m);
                      setFocusSecondsLeft(m * 60);
                    }}
                    className={`rounded-xl border px-4 py-1.5 text-xs font-bold ${
                      focusMins === m ? "border-brand bg-brand text-white" : "bg-background"
                    }`}
                  >
                    {m} Min Sprint
                  </button>
                ))}
              </div>

              <input
                value={focusTopic}
                onChange={(e) => setFocusTopic(e.target.value)}
                disabled={focusRunning}
                placeholder="What are you focusing on right now?"
                className="w-full rounded-xl border bg-background px-3.5 py-2 text-center text-xs focus:outline-none focus:border-brand"
              />

              <div className="py-4 font-mono text-5xl font-extrabold tracking-tight text-brand">
                {String(Math.floor(focusSecondsLeft / 60)).padStart(2, "0")}:
                {String(focusSecondsLeft % 60).padStart(2, "0")}
              </div>

              <div className="flex justify-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleStartFocusTimer()}
                  className="bg-brand hover:bg-brand-dark transition-colors inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-xs font-extrabold text-white shadow-md"
                >
                  {focusRunning ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 fill-current" />}
                  {focusRunning ? "Pause Focus" : "Start Studying Live"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFocusRunning(false);
                    setFocusSecondsLeft(focusMins * 60);
                  }}
                  className="rounded-xl border bg-background px-4 py-2.5 text-xs font-bold"
                >
                  Reset
                </button>
              </div>
            </div>
          </div>

          <div className="rounded-xl border bg-card p-6 lg:col-span-5 space-y-3">
            <h3 className="font-heading text-base font-extrabold">
              Peers Focusing Right Now ({coPeers.length})
            </h3>
            {coPeers.length === 0 ? (
              <p className="rounded-2xl border border-dashed bg-background p-6 text-center text-xs text-muted-foreground">
                No peers currently in a live timer. Start yours to appear live on the study desk!
              </p>
            ) : (
              <div className="space-y-2">
                {coPeers.map((p) => (
                  <div
                    key={p.uid}
                    className="flex items-center justify-between gap-2 rounded-2xl border bg-background px-4 py-3 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-highlight" />
                      <div>
                        <p className="font-bold">{p.name}</p>
                        <p className="text-xs text-muted-foreground">{p.topic}</p>
                      </div>
                    </div>
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                      Studying
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 5: VAULT, EVENTS & MEMBERS ==================== */}
      {tab === "vault" && (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left: Readable Files Vault + Events */}
          <div className="space-y-5 lg:col-span-7">
            <div className="rounded-xl border bg-card p-6 space-y-3">
              <h3 className="flex items-center gap-2 font-heading text-base font-extrabold">
                <FileText className="h-4 w-4 text-sky-500" /> Readable Study Files Vault ({resources.length})
              </h3>
              {resources.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No files uploaded yet. Use the &quot;Readable File&quot; button in the Study Stream to share PDFs, notes, or diagrams!
                </p>
              ) : (
                <div className="space-y-2">
                  {resources.map((r) => (
                    <div
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border bg-background p-3.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-bold truncate">{r.title}</p>
                        <p className="text-xs text-muted-foreground">
                          Uploaded by {r.uploadedByName} · {r.createdAtText}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setReaderFile({
                            title: r.title,
                            fileUrl: r.fileUrl,
                            mimeType: r.mimeType,
                            fileName: r.fileName,
                          })
                        }
                        className="rounded-xl bg-brand px-3 py-1.5 text-xs font-extrabold text-white"
                      >
                        Read File
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border bg-card p-6 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 font-heading text-base font-extrabold">
                  <Calendar className="h-4 w-4 text-brand" /> Study Events &amp; Revision Sessions ({events.length})
                </h3>
                {isLeader && (
                  <button
                    type="button"
                    onClick={() => setShowEventForm((v) => !v)}
                    className="rounded-xl bg-brand-light px-3 py-1 text-xs font-bold text-brand"
                  >
                    + Schedule Event
                  </button>
                )}
              </div>

              {showEventForm && isLeader && (
                <div className="rounded-2xl border bg-background p-4 space-y-2.5">
                  <input
                    value={evTitle}
                    onChange={(e) => setEvTitle(e.target.value)}
                    placeholder="Session Title (e.g., Live Saturday Physics Problem Solving)"
                    className="w-full rounded-xl border bg-card px-3 py-2 text-xs focus:outline-none focus:border-brand"
                  />
                  <div className="grid gap-2 sm:grid-cols-2">
                    <input
                      type="datetime-local"
                      value={evStart}
                      onChange={(e) => setEvStart(e.target.value)}
                      className="rounded-xl border bg-card px-3 py-2 text-xs"
                    />
                    <input
                      value={evLink}
                      onChange={(e) => setEvLink(e.target.value)}
                      placeholder="Meeting / Live Link (Optional)"
                      className="rounded-xl border bg-card px-3 py-2 text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!evTitle.trim()) return;
                      await createHubEvent({
                        hubId: hub.id,
                        organizerId: uid,
                        title: evTitle,
                        startIso: evStart,
                        meetingLink: evLink,
                      });
                      setEvTitle("");
                      setEvLink("");
                      setShowEventForm(false);
                      void refreshRoomExtras();
                    }}
                    className="rounded-xl bg-brand px-4 py-1.5 text-xs font-extrabold text-white"
                  >
                    Publish Event
                  </button>
                </div>
              )}

              {events.length === 0 ? (
                <p className="text-xs text-muted-foreground">No upcoming study sessions scheduled.</p>
              ) : (
                <div className="space-y-2">
                  {events.map((ev) => {
                    const going = ev.rsvpUids.includes(uid);
                    return (
                      <div key={ev.id} className="flex items-center justify-between gap-3 rounded-2xl border bg-background p-3.5 text-xs">
                        <div>
                          <p className="font-bold">{ev.title}</p>
                          <p className="text-xs text-muted-foreground">
                            {ev.startTimeText} · {ev.rsvpUids.length} going
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={going}
                          onClick={async () => {
                            await rsvpHubEvent(hub.id, ev.id, uid);
                            void refreshRoomExtras();
                          }}
                          className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-extrabold ${
                            going ? "bg-emerald-500/15 text-emerald-600" : "bg-brand text-white"
                          }`}
                        >
                          {going ? (
                            <>
                              <Check className="h-3 w-3" /> RSVP&apos;d
                            </>
                          ) : (
                            "RSVP"
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right: Sponsor/Leader Invite Manager & Members */}
          <div className="space-y-5 lg:col-span-5">
            {isLeader && (
              <div className="rounded-xl border border-brand/30 bg-card p-6 space-y-3.5">
                <h3 className="font-heading text-base font-extrabold">
                  Leader &amp; Sponsor Access Controls
                </h3>
                {hub.inviteCode && (
                  <div className="rounded-2xl border bg-background p-3.5 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-muted-foreground">Invite Link</span>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await callManageStudyGroup<{ inviteCode: string }>({
                            action: "rotate_invite_code",
                            hubId: hub.id,
                          });
                          onHubUpdated({ inviteCode: res.inviteCode, inviteRevoked: false });
                          setNotice(`Generated new invite code: ${res.inviteCode}`);
                        }}
                        className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline"
                      >
                        <RefreshCw className="h-3 w-3" /> Rotate Code
                      </button>
                    </div>
                    <p className="font-mono text-xs break-all text-foreground">{inviteUrl}</p>
                    {hub.linkedSponsorCodes.length > 0 && (
                      <p className="text-xs text-brand font-semibold">
                        Linked Sponsor Codes: {hub.linkedSponsorCodes.join(", ")}
                      </p>
                    )}
                  </div>
                )}

                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={managingMembers}
                    onClick={() => void handleLoadInviteesForGroup()}
                    className="w-full rounded-xl border bg-background py-2 text-xs font-bold hover:border-brand"
                  >
                    {managingMembers ? "Loading Beneficiaries..." : "Load Eligible Beneficiaries / Students to Add"}
                  </button>
                  {eligibleToAdd.length > 0 && (
                    <div className="space-y-2">
                      <div className="max-h-40 space-y-1.5 overflow-y-auto">
                        {eligibleToAdd.map((inv) => {
                          const checked = selectedAddUids.includes(inv.uid);
                          return (
                            <label
                              key={inv.uid}
                              className="flex cursor-pointer items-center justify-between rounded-xl border bg-background px-3 py-2 text-xs"
                            >
                              <span className="flex items-center gap-2 font-semibold">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    setSelectedAddUids((prev) =>
                                      checked ? prev.filter((x) => x !== inv.uid) : [...prev, inv.uid]
                                    )
                                  }
                                  className="accent-brand"
                                />
                                {inv.name}
                              </span>
                              <span className="text-xs text-muted-foreground">{inv.tag}</span>
                            </label>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        disabled={selectedAddUids.length === 0 || managingMembers}
                        onClick={() => void handleAddSelectedMembers()}
                        className="w-full rounded-xl bg-brand py-2 text-xs font-extrabold text-white disabled:opacity-50"
                      >
                        Add {selectedAddUids.length} Selected Member(s)
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="rounded-xl border bg-card p-6 space-y-3">
              <h3 className="font-heading text-base font-extrabold">
                Members ({members.length})
              </h3>
              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {members.map((m) => (
                  <div
                    key={m.uid}
                    className="flex items-center justify-between rounded-xl border bg-background px-3 py-2 text-xs"
                  >
                    <span className="font-bold">{m.name}</span>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-bold uppercase text-muted-foreground">
                      {m.role}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== IN-GROUP DOCUMENT READER MODAL ==================== */}
      {readerFile && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-3 sm:p-6">
          <div className="flex h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border bg-card shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3.5">
              <div className="min-w-0">
                <p className="text-xs font-extrabold uppercase text-brand">
                  In-Group Study File Reader
                </p>
                <h3 className="font-heading text-sm font-extrabold truncate sm:text-base">
                  {readerFile.title}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  href={`/tutor?openSubject=${encodeURIComponent(
                    hub.subject
                  )}&openTopic=${encodeURIComponent(readerFile.title)}`}
                  className="inline-flex items-center gap-1 rounded-xl bg-brand px-3 py-1.5 text-xs font-extrabold text-white"
                >
                  <Bot className="h-3.5 w-3.5" /> Study with AI Tutor
                </Link>
                <a
                  href={readerFile.fileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-xl border bg-background px-3 py-1.5 text-xs font-bold hover:border-brand"
                >
                  Download
                </a>
                <button
                  type="button"
                  onClick={() => setReaderFile(null)}
                  className="rounded-xl border bg-background p-2 text-muted-foreground hover:border-brand"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-background overflow-auto flex items-center justify-center p-2">
              {readerFile.mimeType.startsWith("image/") ? (
                <img
                  src={readerFile.fileUrl}
                  alt={readerFile.title}
                  className="max-h-full max-w-full rounded-xl object-contain"
                />
              ) : readerFile.mimeType.includes("pdf") ||
                readerFile.fileName.toLowerCase().endsWith(".pdf") ? (
                <iframe
                  src={readerFile.fileUrl}
                  title={readerFile.title}
                  className="h-full w-full rounded-xl border bg-white"
                />
              ) : (
                <div className="max-w-md text-center space-y-3 p-6">
                  <FileText className="mx-auto h-12 w-12 text-brand" />
                  <p className="text-sm font-bold">{readerFile.fileName}</p>
                  <p className="text-xs text-muted-foreground">
                    This file format opens directly in your browser or downloads cleanly for offline reading.
                  </p>
                  <a
                    href={readerFile.fileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block rounded-xl bg-brand px-5 py-2 text-xs font-extrabold text-white"
                  >
                    Open / Download Document
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
