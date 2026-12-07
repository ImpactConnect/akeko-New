"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { collection, doc, onSnapshot } from "firebase/firestore";
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  Flame,
  Link2,
  Loader2,
  Lock,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Trophy,
  UserPlus,
  Users,
  XCircle,
} from "lucide-react";
import { getFirebaseDb } from "@/lib/firebase/client";
import type {
  InstitutionClass,
  InstitutionStudentMember,
} from "@/services/institution-web-service";
import {
  callCreatePeerChallenge,
  callFetchAdminChallengeTargets,
  callGenerateCustomExam,
  callManagePeerChallenge,
  fetchCoordinatorChallenges,
  fetchExamConfigMap,
  loadRealExamQuestions,
  normalizeChallengeDoc,
  type AdminChallengeTargetData,
  type ExamConfigMap,
  type PeerChallengeItem,
  type ScopedExamBank,
} from "@/services/exam-web-service";
import type { ChallengeRules, ExamQuestionItem } from "@/stores/use-exam-session-store";

interface ChallengeCommandStudioProps {
  mode: "institution" | "admin";
  uid: string;
  institutionId?: string;
  institutionName?: string;
  classes?: InstitutionClass[];
  students?: InstitutionStudentMember[];
  banks?: ScopedExamBank[];
}

function toDatetimeLocalValue(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}m ${String(s).padStart(2, "0")}s` : `${s}s`;
}

export function ChallengeCommandStudio({
  mode,
  institutionId,
  classes = [],
  students = [],
  banks = [],
}: ChallengeCommandStudioProps) {
  const [examConfig, setExamConfig] = useState<ExamConfigMap>({});
  const [adminTargets, setAdminTargets] = useState<AdminChallengeTargetData>({
    institutions: [],
    students: [],
  });
  const [challenges, setChallenges] = useState<PeerChallengeItem[]>([]);
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [liveChallenge, setLiveChallenge] = useState<PeerChallengeItem | null>(null);
  const [loadingList, setLoadingList] = useState(true);

  // ==================== CREATE CHALLENGE STATE ====================
  const [title, setTitle] = useState("");
  const [customInstructions, setCustomInstructions] = useState("");
  const [qSource, setQSource] = useState<"bank" | "national" | "ai">(
    mode === "institution" && banks.length > 0 ? "bank" : "national"
  );
  const [selectedBankId, setSelectedBankId] = useState(banks[0]?.id || "");
  const [board, setBoard] = useState("JAMB");
  const [subject, setSubject] = useState("Mathematics");
  const [topicInput, setTopicInput] = useState("");
  const [aiLevel, setAiLevel] = useState("SS3");
  const [qType, setQType] = useState<"MCQ" | "Theory" | "all">("MCQ");
  const [qCount, setQCount] = useState(15);

  // Dictated Rules & Exam Flow
  const [pacingMode, setPacingMode] = useState<"timed_cbt" | "practice">("timed_cbt");
  const [durationMinutes, setDurationMinutes] = useState(20);
  const [allowAiTools, setAllowAiTools] = useState(false);
  const [showInstantFeedback, setShowInstantFeedback] = useState(true);
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [shuffleOptions, setShuffleOptions] = useState(true);
  const [lockNavigation, setLockNavigation] = useState(false);
  const [enforceFocusMode, setEnforceFocusMode] = useState(true);
  const [maxAttempts, setMaxAttempts] = useState<number>(1);
  const [leaderboardVis, setLeaderboardVis] = useState<
    "live" | "after_window" | "coordinator_only"
  >("live");
  const [fromLocal, setFromLocal] = useState(() => toDatetimeLocalValue(Date.now()));
  const [untilLocal, setUntilLocal] = useState(() =>
    toDatetimeLocalValue(Date.now() + 7 * 24 * 60 * 60 * 1000)
  );

  // Audience Targeting
  const [instScope, setInstScope] = useState<"all" | "class" | "selected">("all");
  const [targetClassId, setTargetClassId] = useState(classes[0]?.id || "all");
  const [adminScope, setAdminScope] = useState<
    "segment" | "institution" | "selected" | "public_code"
  >("segment");
  const [eduFilter, setEduFilter] = useState("all");
  const [classLevelFilter, setClassLevelFilter] = useState("all");
  const [streamFilter, setStreamFilter] = useState("all");
  const [targetInstId, setTargetInstId] = useState("");
  const [selectedStudentUids, setSelectedStudentUids] = useState<string[]>([]);
  const [studentPickerQuery, setStudentPickerQuery] = useState("");
  const [allowPublicCodeJoin, setAllowPublicCodeJoin] = useState(mode === "admin");

  const [creating, setCreating] = useState(false);
  const [createMsg, setCreateMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // ==================== LIVE MONITOR / CONTROLS STATE ====================
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [monitorMsg, setMonitorMsg] = useState<string | null>(null);
  const [editRulesOpen, setEditRulesOpen] = useState(false);
  const [inviteMoreOpen, setInviteMoreOpen] = useState(false);
  const [extraInviteUids, setExtraInviteUids] = useState<string[]>([]);
  const [extraSearch, setExtraSearch] = useState("");

  const loadChallenges = useCallback(async () => {
    setLoadingList(true);
    try {
      const list = await fetchCoordinatorChallenges({
        sourceType: mode,
        sourceId: mode === "institution" ? institutionId : undefined,
      });
      setChallenges(list);
      setSelectedCode((prev) => {
        if (prev && list.some((c) => c.code === prev)) return prev;
        return list[0]?.code || null;
      });
    } finally {
      setLoadingList(false);
    }
  }, [mode, institutionId]);

  useEffect(() => {
    void loadChallenges();
    fetchExamConfigMap()
      .then((m) => setExamConfig(m))
      .catch(() => {});
    if (mode === "admin") {
      callFetchAdminChallengeTargets()
        .then((res) => {
          setAdminTargets(res);
          if (res.institutions.length > 0) {
            setTargetInstId(res.institutions[0].id);
          }
        })
        .catch(() => {});
    }
  }, [loadChallenges, mode]);

  // Real-time Firestore listener for the currently monitored challenge!
  useEffect(() => {
    if (!selectedCode) {
      setLiveChallenge(null);
      return;
    }
    const db = getFirebaseDb();
    const unsub = onSnapshot(
      doc(db, "exam_challenges", selectedCode),
      (snap) => {
        if (snap.exists()) {
          const normalized = normalizeChallengeDoc(
            snap.id,
            snap.data() as Record<string, unknown>
          );
          setLiveChallenge(normalized);
          setChallenges((prev) =>
            prev.map((c) => (c.code === normalized.code ? normalized : c))
          );
        }
      },
      () => {}
    );
    return () => unsub();
  }, [selectedCode]);

  const activeMonitored = liveChallenge || challenges.find((c) => c.code === selectedCode) || null;

  // Student directory lookup map for Participant Monitor Table
  const directoryStudents = useMemo(() => {
    if (mode === "institution") {
      return students
        .filter((s) => s.status !== "removed")
        .map((s) => ({
          uid: s.uid,
          fullName: s.fullName,
          email: s.email,
          sublabel: s.className || s.educationLevel || "Student",
        }));
    }
    return adminTargets.students.map((s) => ({
      uid: s.uid,
      fullName: s.fullName,
      email: s.email,
      sublabel: [s.currentClass || s.educationLevel, s.academicStream].filter(Boolean).join(" · "),
    }));
  }, [mode, students, adminTargets.students]);

  const studentNameByUid = useMemo(() => {
    const map = new Map<string, string>();
    directoryStudents.forEach((s) => map.set(s.uid, s.fullName));
    return map;
  }, [directoryStudents]);

  const filteredDirectoryForPicker = useMemo(() => {
    const q = studentPickerQuery.trim().toLowerCase();
    if (!q) return directoryStudents.slice(0, 60);
    return directoryStudents
      .filter(
        (s) =>
          s.fullName.toLowerCase().includes(q) ||
          s.email.toLowerCase().includes(q) ||
          s.sublabel.toLowerCase().includes(q)
      )
      .slice(0, 60);
  }, [directoryStudents, studentPickerQuery]);

  const filteredExtraInviteList = useMemo(() => {
    const existingSet = new Set(activeMonitored?.targetUids || []);
    const q = extraSearch.trim().toLowerCase();
    return directoryStudents
      .filter((s) => !existingSet.has(s.uid))
      .filter(
        (s) =>
          !q ||
          s.fullName.toLowerCase().includes(q) ||
          s.email.toLowerCase().includes(q) ||
          s.sublabel.toLowerCase().includes(q)
      )
      .slice(0, 50);
  }, [directoryStudents, activeMonitored?.targetUids, extraSearch]);

  const boardNames = useMemo(() => Object.keys(examConfig).sort(), [examConfig]);
  const boardSubjects = useMemo(() => examConfig[board] || [], [examConfig, board]);

  useEffect(() => {
    if (qSource === "national" && boardSubjects.length > 0 && !boardSubjects.includes(subject)) {
      setSubject(boardSubjects[0]);
    }
  }, [qSource, boardSubjects, subject]);

  const estimatedAudienceCount = useMemo(() => {
    if (mode === "institution") {
      const active = students.filter((s) => s.status !== "removed");
      if (instScope === "all") return active.length;
      if (instScope === "class") return active.filter((s) => s.classId === targetClassId).length;
      return selectedStudentUids.length;
    }
    if (adminScope === "selected") return selectedStudentUids.length;
    if (adminScope === "public_code") return 0;
    if (adminScope === "institution") {
      return adminTargets.students.filter((s) => s.institutionId === targetInstId).length;
    }
    return adminTargets.students.filter((u) => {
      if (eduFilter !== "all") {
        const uEdu = (u.educationLevel || "").toLowerCase();
        if (eduFilter === "jss") {
          if (!u.currentClass.toLowerCase().startsWith("jss")) return false;
        } else if (eduFilter === "ss") {
          if (!uEdu.includes("second") || u.currentClass.toLowerCase().startsWith("jss"))
            return false;
        } else if (!uEdu.includes(eduFilter)) {
          return false;
        }
      }
      if (classLevelFilter !== "all" && u.currentClass.toLowerCase() !== classLevelFilter.toLowerCase()) {
        return false;
      }
      if (streamFilter !== "all" && u.academicStream.toLowerCase() !== streamFilter.toLowerCase()) {
        return false;
      }
      return true;
    }).length;
  }, [
    mode,
    students,
    instScope,
    targetClassId,
    selectedStudentUids.length,
    adminScope,
    adminTargets.students,
    targetInstId,
    eduFilter,
    classLevelFilter,
    streamFilter,
  ]);

  const handleCreateChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateMsg(null);
    const chosenBank =
      qSource === "bank" ? banks.find((b) => b.id === selectedBankId) || null : null;
    const finalSubject = chosenBank ? chosenBank.subject : subject.trim();
    if (!title.trim() || !finalSubject) {
      setCreateMsg({ type: "err", text: "Provide a Challenge Title and Subject." });
      return;
    }
    if (
      ((mode === "institution" && instScope === "selected") ||
        (mode === "admin" && adminScope === "selected")) &&
      selectedStudentUids.length === 0
    ) {
      setCreateMsg({ type: "err", text: "Select at least one target student to invite." });
      return;
    }

    setCreating(true);
    try {
      let questions: ExamQuestionItem[] = [];
      let examTypeLabel = "CLASS CHALLENGE";

      if (chosenBank) {
        questions = chosenBank.questions.slice(0, 40);
        examTypeLabel = chosenBank.title;
      } else if (qSource === "national") {
        examTypeLabel = board;
        const res = await loadRealExamQuestions({
          examType: board,
          subject: finalSubject,
          questionType: "MCQ",
          limitCount: qCount,
        });
        questions = res.questions.filter((q) => q.type === "mcq" && q.options.length >= 2);
        if (questions.length < 3) {
          const aiRes = await callGenerateCustomExam({
            drillKind: "custom",
            subject: finalSubject,
            level: aiLevel,
            examLabel: `${board} Challenge`,
            topics: topicInput.trim() ? [topicInput.trim()] : [],
            questionType: "MCQ",
            count: qCount,
          });
          questions = aiRes.questions;
        }
      } else {
        examTypeLabel = mode === "admin" ? "AKEKO CHALLENGE" : "SCHOOL CHALLENGE";
        const res = await callGenerateCustomExam({
          drillKind: "custom",
          subject: finalSubject,
          level: aiLevel,
          examLabel: title.trim(),
          topics: topicInput
            .split(/[,;\n]+/)
            .map((t) => t.trim())
            .filter(Boolean),
          questionType: qType,
          count: qCount,
        });
        questions = res.questions;
      }

      if (questions.length < 3) {
        setCreateMsg({
          type: "err",
          text: "Need at least 3 valid questions to launch a challenge.",
        });
        return;
      }

      const rules: ChallengeRules = {
        pacingMode,
        allowAiTools,
        shuffleQuestions,
        shuffleOptions,
        lockNavigation,
        enforceFocusMode,
        showInstantFeedback: pacingMode === "practice" ? showInstantFeedback : false,
        maxAttempts,
        leaderboardVisibility: leaderboardVis,
        customInstructions: customInstructions.trim(),
      };

      const res = await callCreatePeerChallenge({
        sourceType: mode,
        institutionId:
          mode === "institution"
            ? institutionId
            : adminScope === "institution"
              ? targetInstId
              : undefined,
        bankId: chosenBank?.id || null,
        title: title.trim(),
        subject: finalSubject,
        examType: examTypeLabel,
        durationMinutes,
        questions,
        targetScope: mode === "institution" ? instScope : adminScope,
        targetClassId: mode === "institution" && instScope === "class" ? targetClassId : null,
        targetUids:
          (mode === "institution" && instScope === "selected") ||
          (mode === "admin" && adminScope === "selected")
            ? selectedStudentUids
            : undefined,
        educationLevel: mode === "admin" && adminScope === "segment" ? eduFilter : undefined,
        currentClass: mode === "admin" && adminScope === "segment" ? classLevelFilter : undefined,
        academicStream: mode === "admin" && adminScope === "segment" ? streamFilter : undefined,
        availableFromIso: new Date(fromLocal).toISOString(),
        availableUntilIso: new Date(untilLocal).toISOString(),
        allowPublicCodeJoin,
        rules,
      });

      setCreateMsg({
        type: "ok",
        text: `Challenge "${title.trim()}" is LIVE! Code: ${res.code} · Invited & notified ${
          res.targetCount ?? 0
        } student(s).`,
      });
      setTitle("");
      setSelectedCode(res.code);
      await loadChallenges();
    } catch (err) {
      setCreateMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Could not create challenge.",
      });
    } finally {
      setCreating(false);
    }
  };

  const handleCopy = (label: string, value: string) => {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedCode(label);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const handleStatusChange = async (status: "active" | "paused" | "closed") => {
    if (!activeMonitored) return;
    setActionBusy(status);
    setMonitorMsg(null);
    try {
      await callManagePeerChallenge({
        code: activeMonitored.code,
        action: "update_status",
        status,
      });
      setMonitorMsg(`Challenge status updated to ${status.toUpperCase()}.`);
    } catch (err) {
      setMonitorMsg(err instanceof Error ? err.message : "Status update failed.");
    } finally {
      setActionBusy(null);
    }
  };

  const handleRemindPending = async () => {
    if (!activeMonitored) return;
    setActionBusy("remind");
    setMonitorMsg(null);
    try {
      const res = await callManagePeerChallenge({
        code: activeMonitored.code,
        action: "remind_pending",
      });
      setMonitorMsg(
        `Sent reminder notifications to ${Number(res.remindedCount || 0)} pending student(s).`
      );
    } catch (err) {
      setMonitorMsg(err instanceof Error ? err.message : "Could not send reminders.");
    } finally {
      setActionBusy(null);
    }
  };

  const handleInviteMore = async () => {
    if (!activeMonitored || extraInviteUids.length === 0) return;
    setActionBusy("invite");
    setMonitorMsg(null);
    try {
      const res = await callManagePeerChallenge({
        code: activeMonitored.code,
        action: "invite_students",
        targetUids: extraInviteUids,
      });
      setMonitorMsg(
        `Invited & notified ${Number(res.notifiedCount || 0)} additional student(s)!`
      );
      setExtraInviteUids([]);
      setInviteMoreOpen(false);
    } catch (err) {
      setMonitorMsg(err instanceof Error ? err.message : "Could not invite students.");
    } finally {
      setActionBusy(null);
    }
  };

  const handleToggleRuleLive = async (patch: Partial<ChallengeRules>) => {
    if (!activeMonitored) return;
    setActionBusy("rules");
    setMonitorMsg(null);
    try {
      await callManagePeerChallenge({
        code: activeMonitored.code,
        action: "update_rules",
        rules: patch,
      });
      setMonitorMsg("Challenge rules updated live.");
    } catch (err) {
      setMonitorMsg(err instanceof Error ? err.message : "Failed to update rules.");
    } finally {
      setActionBusy(null);
    }
  };

  // Combine submitted entries, active in-progress joiners, and invited-pending roster
  const monitorStats = useMemo(() => {
    if (!activeMonitored) {
      return {
        rows: [] as Array<{
          uid: string;
          name: string;
          status: "submitted" | "in_progress" | "invited";
          scoreText: string;
          percent: number | null;
          elapsedText: string;
          tabSwitches: number;
          rank: number | null;
        }>,
        submittedCount: 0,
        inProgressCount: 0,
        pendingCount: 0,
        avgPercent: null as number | null,
        topPercent: null as number | null,
      };
    }

    const rows: Array<{
      uid: string;
      name: string;
      status: "submitted" | "in_progress" | "invited";
      scoreText: string;
      percent: number | null;
      elapsedText: string;
      tabSwitches: number;
      rank: number | null;
    }> = [];

    const seen = new Set<string>();
    activeMonitored.entries.forEach((e, idx) => {
      seen.add(e.uid);
      rows.push({
        uid: e.uid,
        name: e.name,
        status: "submitted",
        scoreText: `${e.score}/${e.total}`,
        percent: e.scorePercent,
        elapsedText: formatDuration(e.elapsedSeconds),
        tabSwitches: e.tabSwitches || 0,
        rank: idx + 1,
      });
    });

    Object.values(activeMonitored.activeParticipants || {}).forEach((p) => {
      if (seen.has(p.uid)) return;
      seen.add(p.uid);
      rows.push({
        uid: p.uid,
        name: p.name,
        status: "in_progress",
        scoreText: "Taking now",
        percent: null,
        elapsedText: "—",
        tabSwitches: p.tabSwitches || 0,
        rank: null,
      });
    });

    (activeMonitored.targetUids || []).forEach((tUid) => {
      if (seen.has(tUid)) return;
      seen.add(tUid);
      rows.push({
        uid: tUid,
        name: studentNameByUid.get(tUid) || `Student (${tUid.slice(0, 6)})`,
        status: "invited",
        scoreText: "Not started",
        percent: null,
        elapsedText: "—",
        tabSwitches: 0,
        rank: null,
      });
    });

    const submittedCount = activeMonitored.entries.length;
    const inProgressCount = rows.filter((r) => r.status === "in_progress").length;
    const pendingCount = rows.filter((r) => r.status === "invited").length;
    const avgPercent =
      submittedCount > 0
        ? Math.round(
            activeMonitored.entries.reduce((s, e) => s + e.scorePercent, 0) / submittedCount
          )
        : null;
    const topPercent = submittedCount > 0 ? activeMonitored.entries[0].scorePercent : null;

    return { rows, submittedCount, inProgressCount, pendingCount, avgPercent, topPercent };
  }, [activeMonitored, studentNameByUid]);

  const handleExportChallengeCsv = () => {
    if (!activeMonitored) return;
    const header = "Rank,Student,Status,Score,Percent,Time,TabSwitches";
    const lines = monitorStats.rows.map((r) =>
      [
        r.rank ?? "-",
        `"${r.name.replace(/"/g, '""')}"`,
        r.status,
        `"${r.scoreText}"`,
        r.percent !== null ? `${r.percent}%` : "-",
        r.elapsedText,
        r.tabSwitches,
      ].join(",")
    );
    const blob = new Blob([[header, ...lines].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `challenge_${activeMonitored.code}_results.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* ==================== LEFT (6 COLS): CREATE & DICTATE CHALLENGE RULES ==================== */}
      <form
        onSubmit={handleCreateChallenge}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-6"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[10.5px] font-bold text-indigo-700">
              <Swords className="h-3 w-3" />
              {mode === "admin" ? "Platform-Wide Admin Challenge" : "School Class Challenge"}
            </span>
            <h2 className="mt-1.5 text-base font-bold text-slate-900">
              Create &amp; Dictate Peer / Class Challenge
            </h2>
            <p className="text-xs text-slate-500">
              Set exam flow, anti-cheat rules, target audience, and notify students immediately.
            </p>
          </div>
        </div>

        {createMsg && (
          <div
            className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
              createMsg.type === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-rose-200 bg-rose-50 text-rose-700"
            }`}
          >
            {createMsg.type === "ok" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{createMsg.text}</span>
          </div>
        )}

        {/* 1. Title & Instructions */}
        <div className="space-y-2.5 text-xs">
          <div>
            <label className="font-semibold text-slate-700">Challenge Title *</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                mode === "admin"
                  ? "e.g. National Friday SS3 Physics Showdown"
                  : "e.g. SS3 Science Week 6 Biology Challenge"
              }
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-900"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-700">
              Rules / Instructions for Students (Optional)
            </label>
            <textarea
              rows={2}
              value={customInstructions}
              onChange={(e) => setCustomInstructions(e.target.value)}
              placeholder="e.g. Single attempt only. Do not leave the exam tab once the countdown starts."
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-900"
            />
          </div>
        </div>

        {/* 2. Question Source */}
        <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
          <p className="font-bold text-slate-800">1. Question Bank &amp; Content</p>
          <div className="flex flex-wrap gap-1.5">
            {mode === "institution" && banks.length > 0 && (
              <button
                type="button"
                onClick={() => setQSource("bank")}
                className={`rounded-lg border px-2.5 py-1.5 font-bold ${
                  qSource === "bank"
                    ? "border-indigo-600 bg-indigo-600 text-white"
                    : "border-slate-200 bg-white text-slate-700"
                }`}
              >
                School Exam Bank ({banks.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => setQSource("national")}
              className={`rounded-lg border px-2.5 py-1.5 font-bold ${
                qSource === "national"
                  ? "border-indigo-600 bg-indigo-600 text-white"
                  : "border-slate-200 bg-white text-slate-700"
              }`}
            >
              National Past Questions
            </button>
            <button
              type="button"
              onClick={() => setQSource("ai")}
              className={`rounded-lg border px-2.5 py-1.5 font-bold ${
                qSource === "ai"
                  ? "border-indigo-600 bg-indigo-600 text-white"
                  : "border-slate-200 bg-white text-slate-700"
              }`}
            >
              AI Generated Mock
            </button>
          </div>

          {qSource === "bank" && banks.length > 0 ? (
            <div>
              <label className="font-semibold text-slate-700">Select School Paper *</label>
              <select
                value={selectedBankId}
                onChange={(e) => setSelectedBankId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
              >
                {banks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title} ({b.subject} · {b.questionCount} Qs)
                  </option>
                ))}
              </select>
            </div>
          ) : qSource === "national" ? (
            <div className="grid gap-2.5 sm:grid-cols-3">
              <div>
                <label className="font-semibold text-slate-700">Board</label>
                <select
                  value={board}
                  onChange={(e) => setBoard(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-slate-900"
                >
                  {(boardNames.length > 0 ? boardNames : ["JAMB", "WAEC", "NECO"]).map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-700">Subject</label>
                <select
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-slate-900"
                >
                  {(boardSubjects.length > 0
                    ? boardSubjects
                    : ["Mathematics", "English", "Biology", "Chemistry", "Physics"]
                  ).map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-700">Questions</label>
                <select
                  value={qCount}
                  onChange={(e) => setQCount(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-slate-900"
                >
                  {[5, 10, 15, 20, 30, 40].map((c) => (
                    <option key={c} value={c}>
                      {c} Qs
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="grid gap-2.5 sm:grid-cols-3">
                <div>
                  <label className="font-semibold text-slate-700">Subject *</label>
                  <input
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="e.g. Chemistry"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-slate-900"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700">Level</label>
                  <input
                    value={aiLevel}
                    onChange={(e) => setAiLevel(e.target.value)}
                    placeholder="e.g. SS3 / JSS3"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-slate-900"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700">Count / Type</label>
                  <div className="mt-1 flex gap-1">
                    <select
                      value={qCount}
                      onChange={(e) => setQCount(Number(e.target.value))}
                      className="w-1/2 rounded-xl border border-slate-200 bg-white px-2 py-2 text-slate-900"
                    >
                      {[5, 10, 15, 20, 30].map((c) => (
                        <option key={c} value={c}>
                          {c}Q
                        </option>
                      ))}
                    </select>
                    <select
                      value={qType}
                      onChange={(e) => setQType(e.target.value as "MCQ" | "Theory" | "all")}
                      className="w-1/2 rounded-xl border border-slate-200 bg-white px-2 py-2 text-slate-900"
                    >
                      <option value="MCQ">MCQ</option>
                      <option value="Theory">Theory</option>
                      <option value="all">Mixed</option>
                    </select>
                  </div>
                </div>
              </div>
              <input
                value={topicInput}
                onChange={(e) => setTopicInput(e.target.value)}
                placeholder="Focus topics (comma-separated, optional) e.g. Electrolysis, Stoichiometry"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
              />
            </div>
          )}
        </div>

        {/* 3. Dictate Rules & Exam Flow */}
        <div className="space-y-3 rounded-xl border border-indigo-100 bg-indigo-50/40 p-3.5 text-xs">
          <div className="flex items-center gap-1.5 font-bold text-indigo-950">
            <SlidersHorizontal className="h-3.5 w-3.5 text-indigo-600" />
            <span>2. Dictate Exam Flow &amp; Competition Rules</span>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => {
                setPacingMode("timed_cbt");
                setAllowAiTools(false);
              }}
              className={`rounded-xl border p-2.5 text-left transition ${
                pacingMode === "timed_cbt"
                  ? "border-amber-500 bg-amber-50"
                  : "border-slate-200 bg-white"
              }`}
            >
              <p className="font-bold text-slate-900">Timed Competition (CBT)</p>
              <p className="text-[10.5px] text-slate-500">
                Strict countdown + tie-breaker speed ranking.
              </p>
            </button>
            <button
              type="button"
              onClick={() => setPacingMode("practice")}
              className={`rounded-xl border p-2.5 text-left transition ${
                pacingMode === "practice"
                  ? "border-emerald-600 bg-emerald-50"
                  : "border-slate-200 bg-white"
              }`}
            >
              <p className="font-bold text-slate-900">Guided Practice Challenge</p>
              <p className="text-[10.5px] text-slate-500">
                Untimed / flexible pace with coaching options.
              </p>
            </button>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-3">
            <div>
              <label className="font-semibold text-slate-700">Duration (mins)</label>
              <input
                type="number"
                min={5}
                max={180}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-slate-900"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700">Attempts Allowed</label>
              <select
                value={maxAttempts}
                onChange={(e) => setMaxAttempts(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-slate-900"
              >
                <option value={1}>1 Attempt (Strict)</option>
                <option value={2}>Up to 2 Attempts</option>
                <option value={0}>Unlimited Retakes</option>
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-700">Leaderboard</label>
              <select
                value={leaderboardVis}
                onChange={(e) =>
                  setLeaderboardVis(
                    e.target.value as "live" | "after_window" | "coordinator_only"
                  )
                }
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-slate-900"
              >
                <option value="live">Live Ranking</option>
                <option value="after_window">After Deadline</option>
                <option value="coordinator_only">Coordinator Only</option>
              </select>
            </div>
          </div>

          {/* Exam Flow Checkboxes */}
          <div className="grid gap-2 sm:grid-cols-2">
            {[
              {
                label: "Shuffle Questions",
                checked: shuffleQuestions,
                onChange: () => setShuffleQuestions((v) => !v),
              },
              {
                label: "Shuffle Answer Options",
                checked: shuffleOptions,
                onChange: () => setShuffleOptions((v) => !v),
              },
              {
                label: "Lock Backtracking (Forward Only)",
                checked: lockNavigation,
                onChange: () => setLockNavigation((v) => !v),
              },
              {
                label: "Proctored Focus + Tab Tracking",
                checked: enforceFocusMode,
                onChange: () => setEnforceFocusMode((v) => !v),
              },
              {
                label: "Allow AI Socratic Hints",
                checked: allowAiTools,
                onChange: () => setAllowAiTools((v) => !v),
              },
              ...(pacingMode === "practice"
                ? [
                    {
                      label: "Instant Answer Check & 1-Retry",
                      checked: showInstantFeedback,
                      onChange: () => setShowInstantFeedback((v) => !v),
                    },
                  ]
                : []),
            ].map((item) => (
              <label
                key={item.label}
                className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700"
              >
                <input
                  type="checkbox"
                  checked={item.checked}
                  onChange={item.onChange}
                  className="accent-indigo-600"
                />
                <span>{item.label}</span>
              </label>
            ))}
          </div>

          {/* Active Window */}
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div>
              <label className="font-semibold text-slate-700">Available From</label>
              <input
                type="datetime-local"
                value={fromLocal}
                onChange={(e) => setFromLocal(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-slate-900"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700">Available Until</label>
              <input
                type="datetime-local"
                value={untilLocal}
                onChange={(e) => setUntilLocal(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-slate-900"
              />
            </div>
          </div>
        </div>

        {/* 4. Target Audience & Invite List */}
        <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-800">
              3. Target Audience &amp; Auto-Notifications
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
              <Bell className="h-3 w-3" /> {estimatedAudienceCount} student
              {estimatedAudienceCount === 1 ? "" : "s"} notified
            </span>
          </div>

          {mode === "institution" ? (
            <div className="grid gap-2 sm:grid-cols-3">
              {[
                { id: "all", label: "All School Students" },
                { id: "class", label: "Specific Class" },
                { id: "selected", label: "Pick Students" },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setInstScope(opt.id as "all" | "class" | "selected")}
                  className={`rounded-lg border py-1.5 font-bold ${
                    instScope === opt.id
                      ? "border-emerald-600 bg-emerald-700 text-white"
                      : "border-slate-200 bg-white text-slate-700"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {[
                { id: "segment", label: "Segment (Stage / Class / Stream)" },
                { id: "institution", label: "Specific School" },
                { id: "selected", label: "Pick Specific Students" },
                { id: "public_code", label: "Code-Only (Open Invite)" },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    setAdminScope(
                      opt.id as "segment" | "institution" | "selected" | "public_code"
                    )
                  }
                  className={`rounded-lg border px-2.5 py-1.5 font-bold ${
                    adminScope === opt.id
                      ? "border-indigo-600 bg-indigo-600 text-white"
                      : "border-slate-200 bg-white text-slate-700"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {mode === "institution" && instScope === "class" && (
            <select
              value={targetClassId}
              onChange={(e) => setTargetClassId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.level})
                </option>
              ))}
            </select>
          )}

          {mode === "admin" && adminScope === "segment" && (
            <div className="grid gap-2 sm:grid-cols-3">
              <select
                value={eduFilter}
                onChange={(e) => setEduFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-slate-900"
              >
                <option value="all">All Stages</option>
                <option value="jss">Junior Sec (JSS1-3)</option>
                <option value="ss">Senior Sec (SS1-3)</option>
                <option value="undergrad">Undergraduate</option>
                <option value="grad">Graduate</option>
              </select>
              <select
                value={classLevelFilter}
                onChange={(e) => setClassLevelFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-slate-900"
              >
                <option value="all">All Classes/Levels</option>
                <option value="JSS1">JSS1</option>
                <option value="JSS2">JSS2</option>
                <option value="JSS3">JSS3</option>
                <option value="SS1">SS1</option>
                <option value="SS2">SS2</option>
                <option value="SS3">SS3</option>
                <option value="100 Level">100 Level</option>
                <option value="200 Level">200 Level</option>
                <option value="300 Level">300 Level</option>
                <option value="400 Level">400 Level</option>
              </select>
              <select
                value={streamFilter}
                onChange={(e) => setStreamFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-slate-900"
              >
                <option value="all">All Streams</option>
                <option value="Science">Science</option>
                <option value="Commercial">Commercial</option>
                <option value="Art">Art</option>
                <option value="Humanities">Humanities</option>
              </select>
            </div>
          )}

          {mode === "admin" && adminScope === "institution" && (
            <select
              value={targetInstId}
              onChange={(e) => setTargetInstId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
            >
              {adminTargets.institutions.map((inst) => (
                <option key={inst.id} value={inst.id}>
                  {inst.name} ({inst.institutionType})
                </option>
              ))}
            </select>
          )}

          {((mode === "institution" && instScope === "selected") ||
            (mode === "admin" && adminScope === "selected")) && (
            <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  value={studentPickerQuery}
                  onChange={(e) => setStudentPickerQuery(e.target.value)}
                  placeholder="Search students by name, email or class..."
                  className="w-full rounded-lg border border-slate-200 py-1.5 pl-8 pr-3 text-xs text-slate-900"
                />
              </div>
              <div className="max-h-36 space-y-1 overflow-y-auto pr-1">
                {filteredDirectoryForPicker.map((st) => {
                  const checked = selectedStudentUids.includes(st.uid);
                  return (
                    <label
                      key={st.uid}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1 hover:bg-slate-50"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedStudentUids((prev) =>
                              prev.includes(st.uid)
                                ? prev.filter((id) => id !== st.uid)
                                : [...prev, st.uid]
                            )
                          }
                          className="accent-indigo-600"
                        />
                        <span className="truncate font-semibold text-slate-800">{st.fullName}</span>
                      </div>
                      <span className="shrink-0 text-[10px] text-slate-500">{st.sublabel}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <label className="flex cursor-pointer items-center gap-2 pt-1 font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={allowPublicCodeJoin}
              onChange={() => setAllowPublicCodeJoin((v) => !v)}
              className="accent-indigo-600"
            />
            <span>
              Allow any student with the 6-char code to join (uncheck for Invite-Only strict list)
            </span>
          </label>
        </div>

        <button
          type="submit"
          disabled={creating || !title.trim()}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-40"
        >
          {creating ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-4 w-4" />
          )}
          {creating
            ? "Creating Challenge & Notifying Students..."
            : "Launch Challenge & Send Notifications"}
        </button>
      </form>

      {/* ==================== RIGHT (6 COLS): LIVE MONITOR & COORDINATOR CONTROLS ==================== */}
      <div className="space-y-4 lg:col-span-6">
        {/* Created Challenges Selector List */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Active &amp; Past Challenges ({challenges.length})
              </h2>
              <p className="text-[11px] text-slate-500">
                Select any challenge to monitor live submissions, rules, and integrity alerts.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadChallenges()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3 w-3 ${loadingList ? "animate-spin" : ""}`} /> Refresh
            </button>
          </div>

          {challenges.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-5 text-center text-xs text-slate-500">
              No challenges created yet. Launch your first challenge on the left!
            </p>
          ) : (
            <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
              {challenges.map((ch) => {
                const selected = activeMonitored?.code === ch.code;
                return (
                  <button
                    key={ch.code}
                    type="button"
                    onClick={() => setSelectedCode(ch.code)}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl border p-3 text-left text-xs transition ${
                      selected
                        ? "border-indigo-500 bg-indigo-50/70 ring-1 ring-indigo-200"
                        : "border-slate-200 bg-slate-50 hover:border-indigo-300"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-extrabold text-indigo-700">{ch.code}</span>
                        <span className="truncate font-bold text-slate-900">{ch.title}</span>
                      </div>
                      <p className="mt-0.5 text-[10.5px] text-slate-500">
                        {ch.subject} · {ch.targetLabel} · {ch.entries.length} submitted /{" "}
                        {ch.invitedCount} invited
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                        ch.status === "active"
                          ? "bg-emerald-100 text-emerald-800"
                          : ch.status === "paused"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {ch.status}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Selected Challenge Live Monitor Console */}
        {activeMonitored && (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-lg bg-indigo-600 px-2 py-0.5 font-mono text-xs font-extrabold text-white">
                    {activeMonitored.code}
                  </span>
                  <h3 className="text-sm font-bold text-slate-900">{activeMonitored.title}</h3>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  {activeMonitored.subject} · {activeMonitored.questionCount} Qs ·{" "}
                  {activeMonitored.rules.pacingMode === "practice"
                    ? "Practice"
                    : `Timed ${activeMonitored.durationMinutes}m`}{" "}
                  · {activeMonitored.allowPublicCodeJoin ? "Open Code Join" : "Invite-Only"}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleCopy("code", activeMonitored.code)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                >
                  {copiedCode === "code" ? (
                    <Check className="h-3 w-3 text-emerald-600" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  Code
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const url =
                      typeof window !== "undefined"
                        ? `${window.location.origin}/exam-prep?challenge=${activeMonitored.code}`
                        : activeMonitored.code;
                    handleCopy("link", url);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                >
                  {copiedCode === "link" ? (
                    <Check className="h-3 w-3 text-emerald-600" />
                  ) : (
                    <Link2 className="h-3 w-3" />
                  )}
                  Invite Link
                </button>
              </div>
            </div>

            {monitorMsg && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-900">
                {monitorMsg}
              </div>
            )}

            {/* Live KPI Strip */}
            <div className="grid grid-cols-4 gap-2 text-center text-xs">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                <p className="text-[10px] font-bold uppercase text-slate-500">Invited</p>
                <p className="mt-0.5 text-base font-extrabold text-slate-900">
                  {activeMonitored.invitedCount}
                </p>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5">
                <p className="text-[10px] font-bold uppercase text-amber-700">Taking Now</p>
                <p className="mt-0.5 text-base font-extrabold text-amber-800">
                  {monitorStats.inProgressCount}
                </p>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-2.5">
                <p className="text-[10px] font-bold uppercase text-emerald-700">Submitted</p>
                <p className="mt-0.5 text-base font-extrabold text-emerald-800">
                  {monitorStats.submittedCount}
                </p>
              </div>
              <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-2.5">
                <p className="text-[10px] font-bold uppercase text-indigo-700">Cohort Avg</p>
                <p className="mt-0.5 text-base font-extrabold text-indigo-900">
                  {monitorStats.avgPercent !== null ? `${monitorStats.avgPercent}%` : "—"}
                </p>
              </div>
            </div>

            {/* Active Rules Badges */}
            <div className="flex flex-wrap gap-1.5 text-[10.5px]">
              {activeMonitored.rules.shuffleQuestions && (
                <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                  <Shuffle className="h-3 w-3" /> Shuffled Qs
                </span>
              )}
              {activeMonitored.rules.lockNavigation && (
                <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
                  <Lock className="h-3 w-3" /> Forward-Only
                </span>
              )}
              {activeMonitored.rules.enforceFocusMode && (
                <span className="inline-flex items-center gap-1 rounded-md bg-indigo-100 px-2 py-0.5 font-semibold text-indigo-800">
                  <ShieldCheck className="h-3 w-3" /> Proctored Focus
                </span>
              )}
              <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                <Eye className="h-3 w-3" /> Board: {activeMonitored.rules.leaderboardVisibility}
              </span>
            </div>

            {/* Coordinator Action Toolbar */}
            <div className="flex flex-wrap items-center gap-2">
              {activeMonitored.status === "active" ? (
                <button
                  type="button"
                  disabled={Boolean(actionBusy)}
                  onClick={() => void handleStatusChange("paused")}
                  className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-[11px] font-bold text-amber-800 hover:bg-amber-100"
                >
                  <PauseCircle className="h-3.5 w-3.5" /> Pause
                </button>
              ) : activeMonitored.status === "paused" ? (
                <button
                  type="button"
                  disabled={Boolean(actionBusy)}
                  onClick={() => void handleStatusChange("active")}
                  className="inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100"
                >
                  <PlayCircle className="h-3.5 w-3.5" /> Resume
                </button>
              ) : null}

              {activeMonitored.status !== "closed" && (
                <button
                  type="button"
                  disabled={Boolean(actionBusy)}
                  onClick={() => void handleStatusChange("closed")}
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                >
                  <XCircle className="h-3.5 w-3.5" /> Close Early
                </button>
              )}

              <button
                type="button"
                onClick={() => setEditRulesOpen((v) => !v)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
              >
                <Settings2 className="h-3.5 w-3.5" /> Dictate / Edit Rules
              </button>

              <button
                type="button"
                onClick={() => setInviteMoreOpen((v) => !v)}
                className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-[11px] font-bold text-indigo-800 hover:bg-indigo-100"
              >
                <UserPlus className="h-3.5 w-3.5" /> Invite More
              </button>

              {monitorStats.pendingCount > 0 && (
                <button
                  type="button"
                  disabled={Boolean(actionBusy)}
                  onClick={() => void handleRemindPending()}
                  className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-indigo-700"
                >
                  <Bell className="h-3.5 w-3.5" /> Remind Pending ({monitorStats.pendingCount})
                </button>
              )}

              <button
                type="button"
                onClick={handleExportChallengeCsv}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" /> CSV
              </button>
            </div>

            {/* Live Rule Editor Drawer */}
            {editRulesOpen && (
              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                <p className="font-bold text-slate-800">Update Challenge Rules Live</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() =>
                      void handleToggleRuleLive({
                        lockNavigation: !activeMonitored.rules.lockNavigation,
                      })
                    }
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left font-semibold text-slate-700"
                  >
                    Forward-Only Flow:{" "}
                    <strong>{activeMonitored.rules.lockNavigation ? "ON" : "OFF"}</strong>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleToggleRuleLive({
                        allowAiTools: !activeMonitored.rules.allowAiTools,
                      })
                    }
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left font-semibold text-slate-700"
                  >
                    AI Helpers:{" "}
                    <strong>{activeMonitored.rules.allowAiTools ? "ALLOWED" : "LOCKED"}</strong>
                  </button>
                  <select
                    value={activeMonitored.rules.leaderboardVisibility}
                    onChange={(e) =>
                      void handleToggleRuleLive({
                        leaderboardVisibility: e.target.value as
                          | "live"
                          | "after_window"
                          | "coordinator_only",
                      })
                    }
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700"
                  >
                    <option value="live">Leaderboard: Live</option>
                    <option value="after_window">Leaderboard: After Window</option>
                    <option value="coordinator_only">Leaderboard: Coordinator Only</option>
                  </select>
                  <button
                    type="button"
                    onClick={async () => {
                      setActionBusy("open");
                      await callManagePeerChallenge({
                        code: activeMonitored.code,
                        action: "update_rules",
                        allowPublicCodeJoin: !activeMonitored.allowPublicCodeJoin,
                      });
                      setActionBusy(null);
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left font-semibold text-slate-700"
                  >
                    Access:{" "}
                    <strong>
                      {activeMonitored.allowPublicCodeJoin ? "Anyone w/ Code" : "Invite-Only"}
                    </strong>
                  </button>
                </div>
              </div>
            )}

            {/* Invite Additional Students Drawer */}
            {inviteMoreOpen && (
              <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3 text-xs">
                <p className="font-bold text-indigo-950">Invite Additional Students &amp; Notify</p>
                <input
                  value={extraSearch}
                  onChange={(e) => setExtraSearch(e.target.value)}
                  placeholder="Search uninvited students..."
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-900"
                />
                <div className="max-h-32 space-y-1 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2">
                  {filteredExtraInviteList.length === 0 ? (
                    <p className="text-center text-[11px] text-slate-500">
                      No additional uninvited students match your filter.
                    </p>
                  ) : (
                    filteredExtraInviteList.map((st) => (
                      <label key={st.uid} className="flex items-center gap-2 text-[11px]">
                        <input
                          type="checkbox"
                          checked={extraInviteUids.includes(st.uid)}
                          onChange={() =>
                            setExtraInviteUids((prev) =>
                              prev.includes(st.uid)
                                ? prev.filter((id) => id !== st.uid)
                                : [...prev, st.uid]
                            )
                          }
                          className="accent-indigo-600"
                        />
                        <span className="font-semibold text-slate-800">{st.fullName}</span>
                        <span className="text-slate-400">({st.sublabel})</span>
                      </label>
                    ))
                  )}
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setInviteMoreOpen(false)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1 font-bold text-slate-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={extraInviteUids.length === 0 || Boolean(actionBusy)}
                    onClick={() => void handleInviteMore()}
                    className="rounded-lg bg-indigo-600 px-3 py-1 font-bold text-white disabled:opacity-40"
                  >
                    Invite &amp; Notify ({extraInviteUids.length})
                  </button>
                </div>
              </div>
            )}

            {/* Live Participant Leaderboard & Proctoring Monitor Table */}
            <div className="overflow-hidden rounded-xl border border-slate-200">
              <div className="bg-slate-50 px-3.5 py-2 text-[11px] font-bold text-slate-700">
                Live Participant Monitor ({monitorStats.rows.length})
              </div>
              {monitorStats.rows.length === 0 ? (
                <p className="p-5 text-center text-xs text-slate-500">
                  Waiting for students to accept code{" "}
                  <span className="font-mono font-bold">{activeMonitored.code}</span>.
                </p>
              ) : (
                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 text-xs">
                  {monitorStats.rows.map((r) => (
                    <div
                      key={r.uid}
                      className="flex items-center justify-between gap-2 px-3.5 py-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-100 text-[10px] font-extrabold text-slate-700">
                          {r.rank ? `#${r.rank}` : "·"}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900">{r.name}</p>
                          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                            <span
                              className={`font-bold ${
                                r.status === "submitted"
                                  ? "text-emerald-700"
                                  : r.status === "in_progress"
                                    ? "text-amber-700"
                                    : "text-slate-500"
                              }`}
                            >
                              {r.status === "submitted"
                                ? "Submitted"
                                : r.status === "in_progress"
                                  ? "In Progress..."
                                  : "Invited (Pending)"}
                            </span>
                            {r.tabSwitches > 0 && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-rose-100 px-1.5 py-0.5 font-bold text-rose-700">
                                <ShieldAlert className="h-2.5 w-2.5" /> {r.tabSwitches} tab switch
                                {r.tabSwitches === 1 ? "" : "es"}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="shrink-0 text-right">
                        <p className="font-extrabold text-slate-900">
                          {r.percent !== null ? `${r.percent}%` : r.scoreText}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {r.percent !== null ? `${r.scoreText} · ${r.elapsedText}` : ""}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
