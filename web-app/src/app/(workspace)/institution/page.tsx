"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Award,
  BarChart3,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  ClipboardList,
  Coins,
  Copy,
  Download,
  Flame,
  GraduationCap,
  Layers,
  Loader2,
  PauseCircle,
  PlayCircle,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Upload,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/components/providers/app-providers";
import {
  ACADEMIC_STREAMS,
  COUNTRIES,
  isSeniorSecondary,
  NIGERIA_STATES,
  SECONDARY_CLASSES,
  STREAM_SUBJECT_SUGGESTIONS,
  TERTIARY_LEVELS,
} from "@/config/experience-tracks";
import { InstitutionCurriculumPanel } from "@/components/institution/institution-curriculum-panel";
import { InstitutionExamManager } from "@/components/institution/institution-exam-manager";
import {
  fetchStudentStrengthsAndWeaknesses,
  type StudentStrengthWeaknessProfile,
} from "@/services/exam-web-service";
import type { ChildProgressSnapshot } from "@/services/parent-web-service";
import {
  allocateInstitutionCredits,
  broadcastInstitutionTask,
  buildCohortScoreCsv,
  createSchoolClass,
  enrollSchoolStudents,
  fetchInstitutionBundle,
  fetchStudentDetailSnapshot,
  registerInstitutionAccount,
  updateStudentMember,
  type EnrollStudentInput,
  type InstitutionBundle,
  type InstitutionStudentMember,
  type ProvisionedStudentSlip,
} from "@/services/institution-web-service";

const HEATMAP_COLORS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: "bg-slate-100",
  1: "bg-emerald-200",
  2: "bg-emerald-400",
  3: "bg-emerald-600",
  4: "bg-emerald-800",
};

const INSTITUTION_TYPES = [
  "Secondary School",
  "University / Faculty",
  "WAEC/JAMB Tutorial Center",
  "Scholarship NGO / Foundation",
];

const ADMIN_TITLES = [
  "Principal",
  "Vice Principal",
  "ICT / Exam Coordinator",
  "Head of Department (HOD)",
  "Guidance Counselor",
  "Director / Founder",
];

type PortalTab = "overview" | "curriculum" | "students" | "assignments" | "classes";

export default function InstitutionPortalPage() {
  const { firebaseUser, profile, loading: authLoading } = useAuth();

  const [bundle, setBundle] = useState<InstitutionBundle | null>(null);
  const [loadingBundle, setLoadingBundle] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<PortalTab>("overview");
  const [selectedClassId, setSelectedClassId] = useState<string>("all");
  const [studentSearch, setStudentSearch] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Selected individual student drill-down
  const [inspectedStudentUid, setInspectedStudentUid] = useState<string | null>(null);
  const [studentSnapshot, setStudentSnapshot] = useState<ChildProgressSnapshot | null>(null);
  const [studentSW, setStudentSW] = useState<StudentStrengthWeaknessProfile | null>(null);
  const [preselectExamTarget, setPreselectExamTarget] = useState<{
    uid: string;
    subject: string;
    title: string;
  } | null>(null);
  const [loadingStudentSnap, setLoadingStudentSnap] = useState(false);
  const [studentActionMsg, setStudentActionMsg] = useState<string | null>(null);
  const [creditGrantAmt, setCreditGrantAmt] = useState(25);
  const [grantingCredits, setGrantingCredits] = useState(false);
  const [updatingMember, setUpdatingMember] = useState(false);

  // Registration Wizard state (when institution_admin has no institutionId yet)
  const [regName, setRegName] = useState("");
  const [regShortCode, setRegShortCode] = useState("");
  const [regType, setRegType] = useState("Secondary School");
  const [regCountry, setRegCountry] = useState("Nigeria");
  const [regState, setRegState] = useState("Lagos");
  const [regCity, setRegCity] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPhone, setRegPhone] = useState("");
  const [regAdminTitle, setRegAdminTitle] = useState("Principal");
  const [regEstStudents, setRegEstStudents] = useState(120);
  const [regInitialClass, setRegInitialClass] = useState("SS3 Science A");
  const [regInitialLevel, setRegInitialLevel] = useState("SS3");
  const [regInitialStream, setRegInitialStream] = useState("Science");
  const [registering, setRegistering] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);

  // New Class Modal
  const [showClassModal, setShowClassModal] = useState(false);
  const [newClassName, setNewClassName] = useState("");
  const [newClassLevel, setNewClassLevel] = useState("SS3");
  const [newClassStream, setNewClassStream] = useState("Science");
  const [newClassTeacher, setNewClassTeacher] = useState("");
  const [newClassSubjects, setNewClassSubjects] = useState<string[]>([
    "English",
    "Mathematics",
    "Physics",
    "Chemistry",
  ]);
  const [creatingClass, setCreatingClass] = useState(false);
  const [classModalErr, setClassModalErr] = useState<string | null>(null);

  // Enroll Students Modal
  const [showEnrollModal, setShowEnrollModal] = useState(false);
  const [enrollTab, setEnrollTab] = useState<"single" | "bulk" | "code">("single");
  const [enrollClassId, setEnrollClassId] = useState("");
  const [singleStudentName, setSingleStudentName] = useState("");
  const [singleEmailOrUsername, setSingleEmailOrUsername] = useState("");
  const [singleStudentPin, setSingleStudentPin] = useState("");
  const [singleEdLevel, setSingleEdLevel] = useState<"Secondary" | "Undergraduate">("Secondary");
  const [singleClassLevel, setSingleClassLevel] = useState("SS3");
  const [singleStream, setSingleStream] = useState("Science");
  const [singleSubjects, setSingleSubjects] = useState<string[]>([
    "English",
    "Mathematics",
    "Physics",
    "Chemistry",
  ]);
  const [singleDiscipline, setSingleDiscipline] = useState("");
  const [singleCoursesText, setSingleCoursesText] = useState("");
  const [singleCareerOrSpec, setSingleCareerOrSpec] = useState("");
  const [bulkText, setBulkText] = useState("");
  const [enrolling, setEnrolling] = useState(false);
  const [enrollErr, setEnrollErr] = useState<string | null>(null);
  const [provisionedSlips, setProvisionedSlips] = useState<ProvisionedStudentSlip[]>([]);

  // Broadcast Assignment form
  const [assignTitle, setAssignTitle] = useState("");
  const [assignClassId, setAssignClassId] = useState("all");
  const [assignExamType, setAssignExamType] = useState("JAMB");
  const [assignSubject, setAssignSubject] = useState("Mathematics");
  const [assignCount, setAssignCount] = useState(40);
  const [assignDueDate, setAssignDueDate] = useState(() => {
    const dt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    return dt.toISOString().slice(0, 10);
  });
  const [assigning, setAssigning] = useState(false);
  const [assignNotice, setAssignNotice] = useState<string | null>(null);

  const isStaffRole =
    profile?.role === "institution_admin" ||
    profile?.role === "teacher" ||
    profile?.role === "admin";

  useEffect(() => {
    if (profile?.email && !regEmail) {
      setRegEmail(profile.email);
    }
  }, [profile?.email, regEmail]);

  const loadBundle = useCallback(async (instId: string) => {
    setLoadingBundle(true);
    setLoadError(null);
    try {
      const data = await fetchInstitutionBundle(instId);
      setBundle(data);
      if (data && data.classes.length > 0) {
        setEnrollClassId((prev) => prev || data.classes[0].id);
      }
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Could not load institution workspace."
      );
    } finally {
      setLoadingBundle(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && firebaseUser && isStaffRole && profile?.institutionId) {
      void loadBundle(profile.institutionId);
    } else if (!authLoading) {
      setLoadingBundle(false);
    }
  }, [authLoading, firebaseUser, isStaffRole, profile?.institutionId, loadBundle]);

  const inspectedStudent = useMemo(
    () => bundle?.students.find((s) => s.uid === inspectedStudentUid) || null,
    [bundle?.students, inspectedStudentUid]
  );

  const loadInspectedDetail = useCallback(async (uid: string) => {
    setLoadingStudentSnap(true);
    try {
      const [snap, sw] = await Promise.all([
        fetchStudentDetailSnapshot(uid),
        fetchStudentStrengthsAndWeaknesses(uid),
      ]);
      setStudentSnapshot(snap);
      setStudentSW(sw);
    } catch {
      setStudentSnapshot(null);
      setStudentSW(null);
    } finally {
      setLoadingStudentSnap(false);
    }
  }, []);

  useEffect(() => {
    if (inspectedStudentUid) {
      setStudentActionMsg(null);
      void loadInspectedDetail(inspectedStudentUid);
    } else {
      setStudentSnapshot(null);
      setStudentSW(null);
    }
  }, [inspectedStudentUid, loadInspectedDetail]);

  const filteredStudents = useMemo(() => {
    if (!bundle) return [];
    const q = studentSearch.trim().toLowerCase();
    return bundle.students.filter((s) => {
      if (selectedClassId !== "all" && s.classId !== selectedClassId) return false;
      if (
        q &&
        !s.fullName.toLowerCase().includes(q) &&
        !s.email.toLowerCase().includes(q) &&
        !s.className.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [bundle, selectedClassId, studentSearch]);

  const atRiskStudents = useMemo(
    () => filteredStudents.filter((s) => s.isAtRisk && s.status === "active"),
    [filteredStudents]
  );

  const classSubjectPool = useMemo(() => {
    if (isSeniorSecondary(newClassLevel)) {
      return STREAM_SUBJECT_SUGGESTIONS[newClassStream] || STREAM_SUBJECT_SUGGESTIONS.Science;
    }
    if (SECONDARY_CLASSES.includes(newClassLevel)) {
      return STREAM_SUBJECT_SUGGESTIONS.Junior;
    }
    return [];
  }, [newClassLevel, newClassStream]);

  async function copyText(key: string, val: string) {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Clipboard unavailable
    }
  }

  function handleExportCsv() {
    if (!bundle) return;
    const csv = buildCohortScoreCsv(bundle.institution.name, filteredStudents);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${bundle.institution.shortCode || "akeko"}-cohort-scores.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleRegisterInstitution(e: React.FormEvent) {
    e.preventDefault();
    setRegError(null);
    if (regName.trim().length < 3) {
      setRegError("Enter your official school / institution name.");
      return;
    }
    setRegistering(true);
    try {
      const res = await registerInstitutionAccount({
        name: regName.trim(),
        shortCode: regShortCode.trim() || undefined,
        institutionType: regType,
        country: regCountry,
        state: regState,
        city: regCity.trim(),
        officialEmail: regEmail.trim(),
        phone: regPhone.trim(),
        adminTitle: regAdminTitle,
        estimatedStudents: Number(regEstStudents) || 50,
        initialClassName: regInitialClass.trim() || undefined,
        initialClassLevel: regInitialLevel,
        initialClassStream: isSeniorSecondary(regInitialLevel) ? regInitialStream : "",
      });
      await loadBundle(res.institutionId);
    } catch (err) {
      setRegError(
        err instanceof Error
          ? err.message
          : "Could not register institution. Ensure Institution Cloud Functions are deployed."
      );
    } finally {
      setRegistering(false);
    }
  }

  async function handleCreateClass(e: React.FormEvent) {
    e.preventDefault();
    if (!bundle || !newClassName.trim()) return;
    setClassModalErr(null);
    setCreatingClass(true);
    try {
      await createSchoolClass({
        institutionId: bundle.institution.id,
        name: newClassName.trim(),
        level: newClassLevel,
        stream: isSeniorSecondary(newClassLevel) ? newClassStream : "",
        subjects: newClassSubjects,
        teacherName: newClassTeacher.trim(),
      });
      setNewClassName("");
      setNewClassTeacher("");
      setShowClassModal(false);
      await loadBundle(bundle.institution.id);
    } catch (err) {
      setClassModalErr(err instanceof Error ? err.message : "Could not create class.");
    } finally {
      setCreatingClass(false);
    }
  }

  function parseBulkLines(text: string): EnrollStudentInput[] {
    return text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .filter((line, idx) => !(idx === 0 && line.toLowerCase().startsWith("full name")))
      .map((line) => {
        const parts = line.split(",").map((p) => p.trim());
        const second = parts[1] || "";
        const third = parts[2] || "";
        return {
          fullName: parts[0] || "",
          emailOrUsername: second || undefined,
          pinPassword: third && third.length >= 6 ? third : undefined,
        };
      })
      .filter((s) => s.fullName.length >= 2);
  }

  function handleCsvFilePick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setBulkText(String(reader.result || ""));
    };
    reader.readAsText(file);
  }

  function handleEnrollClassChange(classId: string) {
    setEnrollClassId(classId);
    const cls = bundle?.classes.find((c) => c.id === classId);
    if (!cls) return;
    if (TERTIARY_LEVELS.includes(cls.level)) {
      setSingleEdLevel("Undergraduate");
      setSingleClassLevel(cls.level);
    } else if (cls.level) {
      setSingleEdLevel("Secondary");
      setSingleClassLevel(cls.level);
    }
    if (cls.stream) setSingleStream(cls.stream);
    if (cls.subjects.length > 0) setSingleSubjects(cls.subjects);
  }

  async function handleEnrollSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!bundle) return;
    setEnrollErr(null);

    const parsedCourses = singleCoursesText
      .split(",")
      .map((c) => c.trim())
      .filter(Boolean);

    const studentsToCreate: EnrollStudentInput[] =
      enrollTab === "single"
        ? singleStudentName.trim().length >= 2
          ? [
              {
                fullName: singleStudentName.trim(),
                emailOrUsername: singleEmailOrUsername.trim() || undefined,
                pinPassword:
                  singleStudentPin.trim().length >= 6 ? singleStudentPin.trim() : undefined,
                educationLevel: singleEdLevel,
                currentClass: singleEdLevel === "Secondary" ? singleClassLevel : undefined,
                currentLevel: singleEdLevel === "Undergraduate" ? singleClassLevel : undefined,
                academicStream:
                  singleEdLevel === "Secondary" && isSeniorSecondary(singleClassLevel)
                    ? singleStream
                    : "",
                currentSubjects: singleEdLevel === "Secondary" ? singleSubjects : [],
                discipline: singleEdLevel === "Undergraduate" ? singleDiscipline.trim() : "",
                currentCourses: singleEdLevel === "Undergraduate" ? parsedCourses : [],
                careerPathChoice:
                  singleEdLevel === "Secondary" ? singleCareerOrSpec.trim() : "",
                specialization:
                  singleEdLevel === "Undergraduate" ? singleCareerOrSpec.trim() : "",
                state: bundle.institution.state,
                city: bundle.institution.city,
              },
            ]
          : []
        : parseBulkLines(bulkText);

    if (studentsToCreate.length === 0) {
      setEnrollErr("Add at least one valid student name.");
      return;
    }

    setEnrolling(true);
    try {
      const res = await enrollSchoolStudents({
        institutionId: bundle.institution.id,
        classId: enrollClassId,
        students: studentsToCreate,
      });
      setProvisionedSlips(res.provisioned || []);
      setSingleStudentName("");
      setSingleEmailOrUsername("");
      setSingleStudentPin("");
      setSingleCareerOrSpec("");
      setBulkText("");
      if (res.errors?.length) {
        setEnrollErr(
          `${res.provisioned.length} enrolled; ${res.errors.length} skipped (${res.errors[0].error}).`
        );
      }
      await loadBundle(bundle.institution.id);
    } catch (err) {
      setEnrollErr(err instanceof Error ? err.message : "Failed to enroll students.");
    } finally {
      setEnrolling(false);
    }
  }

  async function handleBroadcastAssignment(e: React.FormEvent) {
    e.preventDefault();
    if (!bundle || !assignTitle.trim()) return;
    setAssigning(true);
    setAssignNotice(null);
    try {
      const res = await broadcastInstitutionTask({
        institutionId: bundle.institution.id,
        classId: assignClassId,
        title: assignTitle.trim(),
        examType: assignExamType,
        subject: assignSubject.trim(),
        questionCount: Number(assignCount) || 40,
        dueDateIso: assignDueDate,
      });
      setAssignTitle("");
      setAssignNotice(
        `Assigned to ${res.assignedCount} active student${res.assignedCount === 1 ? "" : "s"}.`
      );
      await loadBundle(bundle.institution.id);
    } catch (err) {
      setAssignNotice(err instanceof Error ? err.message : "Failed to broadcast assignment.");
    } finally {
      setAssigning(false);
    }
  }

  async function handleMoveStudentClass(student: InstitutionStudentMember, newClassId: string) {
    if (!bundle) return;
    setUpdatingMember(true);
    setStudentActionMsg(null);
    try {
      const targetClass = bundle.classes.find((c) => c.id === newClassId);
      await updateStudentMember(bundle.institution.id, student.uid, {
        classId: newClassId,
        className: targetClass?.name || "Unassigned",
        stream: targetClass?.stream || student.stream,
      });
      setStudentActionMsg(`Moved ${student.fullName} to ${targetClass?.name || "Unassigned"}.`);
      await loadBundle(bundle.institution.id);
    } catch (err) {
      setStudentActionMsg(err instanceof Error ? err.message : "Could not move student.");
    } finally {
      setUpdatingMember(false);
    }
  }

  async function handleToggleSeatStatus(student: InstitutionStudentMember) {
    if (!bundle) return;
    setUpdatingMember(true);
    setStudentActionMsg(null);
    const nextStatus = student.status === "paused" ? "active" : "paused";
    try {
      await updateStudentMember(bundle.institution.id, student.uid, { status: nextStatus });
      setStudentActionMsg(
        nextStatus === "paused" ? "Student seat paused." : "Student seat reactivated."
      );
      await loadBundle(bundle.institution.id);
    } catch (err) {
      setStudentActionMsg(err instanceof Error ? err.message : "Could not update seat status.");
    } finally {
      setUpdatingMember(false);
    }
  }

  async function handleAllocateCredits(student: InstitutionStudentMember) {
    if (!bundle || creditGrantAmt <= 0) return;
    setGrantingCredits(true);
    setStudentActionMsg(null);
    try {
      const res = await allocateInstitutionCredits(
        bundle.institution.id,
        student.uid,
        creditGrantAmt
      );
      setStudentActionMsg(
        `Allocated ${creditGrantAmt} AI credits to ${student.fullName} (new balance: ${res.studentBalance}).`
      );
      await loadBundle(bundle.institution.id);
    } catch (err) {
      setStudentActionMsg(err instanceof Error ? err.message : "Credit allocation failed.");
    } finally {
      setGrantingCredits(false);
    }
  }

  if (authLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
          <Building2 className="h-6 w-6" />
        </div>
        <h1 className="text-xl font-bold text-slate-900">School &amp; Institution Portal</h1>
        <p className="mt-2 text-sm text-slate-600">
          Register your secondary school, university department, or tutorial center to organize
          classes, bulk-enroll students, track cohort readiness, and broadcast CBT mocks.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            href="/sign-in"
            className="rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
          >
            Sign In
          </Link>
          <Link
            href="/sign-up"
            className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Register School Account
          </Link>
        </div>
      </div>
    );
  }

  if (!isStaffRole) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
          <Building2 className="h-6 w-6" />
        </div>
        <h1 className="text-xl font-bold text-slate-900">
          School Coordinator / Teacher Account Required
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          You are signed in as a <strong className="capitalize">{profile?.role || "student"}</strong>.
          If your school gave you a Class Join Code (e.g. <span className="font-mono font-semibold">QAC-SS3A</span>),
          enter it in Settings to join your class.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            href="/settings"
            className="rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
          >
            Join School Class in Settings
          </Link>
          <Link
            href="/dashboard"
            className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  /* ==================== INSTITUTION REGISTRATION WIZARD (DAY-1 PILOT) ==================== */
  if (!loadingBundle && !bundle) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-900 via-emerald-800 to-slate-900 p-6 text-white shadow-lg">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
            <Sparkles className="h-3.5 w-3.5 text-emerald-300" />
            Instant Day-1 Pilot Access · 25 Student Seats + 250 AI Credits Included
          </div>
          <h1 className="mt-3 text-2xl font-bold">Set Up Your School / Institution Portal</h1>
          <p className="mt-1 text-sm text-emerald-100">
            Configure your school workspace in 60 seconds. Create classes, bulk-enroll students
            with printable login slips, and track WAEC/JAMB/NECO readiness immediately.
          </p>
        </div>

        <form
          onSubmit={handleRegisterInstitution}
          className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
        >
          {regError && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{regError}</span>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700">
                Official Institution Name *
              </label>
              <input
                required
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                placeholder="e.g. Queens Academy, Lagos"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Short Code (for Join Codes)
              </label>
              <input
                maxLength={5}
                value={regShortCode}
                onChange={(e) => setRegShortCode(e.target.value.toUpperCase())}
                placeholder="e.g. QAC"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 font-mono text-sm uppercase text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Institution Type *
              </label>
              <select
                value={regType}
                onChange={(e) => setRegType(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900"
              >
                {INSTITUTION_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Your Role / Title *
              </label>
              <select
                value={regAdminTitle}
                onChange={(e) => setRegAdminTitle(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900"
              >
                {ADMIN_TITLES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Country</label>
              <select
                value={regCountry}
                onChange={(e) => setRegCountry(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900"
              >
                {COUNTRIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">State / Region</label>
              {regCountry === "Nigeria" ? (
                <select
                  value={regState}
                  onChange={(e) => setRegState(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900"
                >
                  {NIGERIA_STATES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  value={regState}
                  onChange={(e) => setRegState(e.target.value)}
                  placeholder="State / Province"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900"
                />
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">City / Town</label>
              <input
                value={regCity}
                onChange={(e) => setRegCity(e.target.value)}
                placeholder="e.g. Ikeja"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Official Email</label>
              <input
                type="email"
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                placeholder="principal@school.edu.ng"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Official Phone</label>
              <input
                value={regPhone}
                onChange={(e) => setRegPhone(e.target.value)}
                placeholder="+234 800 000 0000"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Estimated Student Count
              </label>
              <input
                type="number"
                min={5}
                value={regEstStudents}
                onChange={(e) => setRegEstStudents(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900"
              />
            </div>
          </div>

          {/* Optional First Class */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
            <div className="text-xs font-bold text-slate-800">
              Create Your First Class Automatically (Optional)
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <input
                value={regInitialClass}
                onChange={(e) => setRegInitialClass(e.target.value)}
                placeholder="e.g. SS3 Science A"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
              />
              <select
                value={regInitialLevel}
                onChange={(e) => setRegInitialLevel(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
              >
                {[...SECONDARY_CLASSES, ...TERTIARY_LEVELS].map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
              <select
                value={regInitialStream}
                onChange={(e) => setRegInitialStream(e.target.value)}
                disabled={!isSeniorSecondary(regInitialLevel)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 disabled:opacity-50"
              >
                {ACADEMIC_STREAMS.map((st) => (
                  <option key={st} value={st}>
                    {st} Stream
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={registering}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 py-3 text-sm font-bold text-white shadow-sm hover:bg-emerald-800 disabled:opacity-50"
          >
            {registering ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Building2 className="h-4 w-4" />
            )}
            {registering ? "Launching School Workspace..." : "Launch School Portal (Pilot Active)"}
          </button>
        </form>
      </div>
    );
  }

  if (loadingBundle || !bundle) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-2xl bg-white border border-slate-200" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-white border border-slate-200" />
          ))}
        </div>
      </div>
    );
  }

  /* ==================== INDIVIDUAL STUDENT DRILL-DOWN VIEW ==================== */
  if (inspectedStudent) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <button
            type="button"
            onClick={() => setInspectedStudentUid(null)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to {bundle.institution.name} Roster
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadInspectedDetail(inspectedStudent.uid)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingStudentSnap ? "animate-spin" : ""}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Student Report
            </button>
          </div>
        </div>

        {/* Student Banner */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3.5">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-lg font-bold text-emerald-800">
                {inspectedStudent.fullName.charAt(0).toUpperCase()}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-lg font-bold text-slate-900">
                    {inspectedStudent.fullName}
                  </h1>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                    {inspectedStudent.className}
                    {inspectedStudent.stream ? ` · ${inspectedStudent.stream}` : ""}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      inspectedStudent.status === "paused"
                        ? "bg-amber-100 text-amber-800"
                        : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {inspectedStudent.status === "paused" ? "Seat Paused" : "Active Seat"}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  {inspectedStudent.email} · Career Path:{" "}
                  <strong>
                    {inspectedStudent.careerPathChoice ||
                      inspectedStudent.specialization ||
                      "Not selected yet"}
                  </strong>
                </p>
              </div>
            </div>
          </div>

          {studentActionMsg && (
            <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800">
              {studentActionMsg}
            </div>
          )}
        </div>

        {/* 4 Student KPIs */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>CBT Exam Average</span>
              <Award className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">
              {loadingStudentSnap
                ? "…"
                : studentSnapshot?.avgExamScorePercent !== null &&
                    studentSnapshot?.avgExamScorePercent !== undefined
                  ? `${studentSnapshot.avgExamScorePercent}%`
                  : "—"}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {studentSnapshot?.completedExamsCount ?? inspectedStudent.completedExams} completed
              mocks
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Study Streak</span>
              <Flame className="h-4 w-4 text-orange-500" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">
              {loadingStudentSnap ? "…" : `${studentSnapshot?.currentStreak ?? 0} days`}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {studentSnapshot?.totalActivityPoints ?? 0} activity pts (14 wks)
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Syllabus Mastery</span>
              <BookOpen className="h-4 w-4 text-indigo-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">
              {loadingStudentSnap
                ? "…"
                : studentSnapshot?.syllabusMasteryPercent !== null &&
                    studentSnapshot?.syllabusMasteryPercent !== undefined
                  ? `${studentSnapshot.syllabusMasteryPercent}%`
                  : "—"}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {studentSnapshot?.syllabusesCount ?? 0} active syllabuses
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>AI Credits</span>
              <Coins className="h-4 w-4 text-amber-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">
              {inspectedStudent.aiCredits}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              School pool: {bundle.institution.creditPool} credits
            </p>
          </div>
        </div>

        {/* Heatmap + Subject Breakdown */}
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
            <h3 className="text-sm font-bold text-slate-900">14-Week Study Consistency</h3>
            <p className="text-xs text-slate-500">Live study tasks and CBT exam attempts.</p>
            {loadingStudentSnap || !studentSnapshot ? (
              <div className="mt-4 h-28 animate-pulse rounded-xl bg-slate-100" />
            ) : (
              <div className="mt-4 overflow-x-auto pb-1">
                <div className="grid min-w-[540px] grid-flow-col grid-rows-7 gap-1.5">
                  {studentSnapshot.heatmapDays.map((day) => (
                    <div
                      key={day.dateKey}
                      title={`${day.dateKey}: ${day.count} pts`}
                      className={`h-3.5 w-3.5 rounded-[3px] ${HEATMAP_COLORS[day.level]}`}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900">Subject Performance</h3>
            {loadingStudentSnap ? (
              <div className="mt-4 h-28 animate-pulse rounded-xl bg-slate-100" />
            ) : studentSnapshot && studentSnapshot.subjectPerformance.length > 0 ? (
              <div className="mt-4 space-y-3">
                {studentSnapshot.subjectPerformance.slice(0, 6).map((item) => (
                  <div key={item.subject}>
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-slate-800">{item.subject}</span>
                      <span className="text-slate-600">{item.avgPercent}%</span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full ${
                          item.avgPercent < 50
                            ? "bg-rose-500"
                            : item.avgPercent < 70
                              ? "bg-amber-500"
                              : "bg-emerald-600"
                        }`}
                        style={{ width: `${Math.min(100, item.avgPercent)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-4 rounded-xl bg-slate-50 p-4 text-center text-xs text-slate-500">
                No completed CBT subjects yet.
              </p>
            )}
          </div>
        </div>

        {/* Student Strengths & Weaknesses + 1-Click Set Individual Exam */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Verified Strengths &amp; Priority Weaknesses
              </h3>
              <p className="text-xs text-slate-500">
                Captured automatically from {inspectedStudent.fullName}&apos;s Exam Prep &amp; AI
                Tutor sessions.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setPreselectExamTarget({
                  uid: inspectedStudent.uid,
                  subject:
                    studentSW?.weaknesses[0]?.subject ||
                    inspectedStudent.currentSubjects[0] ||
                    "Mathematics",
                  title: `${inspectedStudent.fullName} — Targeted Practice Exam`,
                });
                setInspectedStudentUid(null);
                setActiveTab("assignments");
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800 print:hidden"
            >
              <Send className="h-3.5 w-3.5" /> Set Exam for {inspectedStudent.fullName.split(" ")[0]}
            </button>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 space-y-2">
              <p className="text-xs font-bold text-emerald-800">
                Strengths ({studentSW?.strengths.length ?? 0})
              </p>
              {!studentSW || studentSW.strengths.length === 0 ? (
                <p className="text-[11px] text-slate-500">
                  No verified strength topics yet (75%+ accuracy).
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {studentSW.strengths.slice(0, 10).map((s) => (
                    <span
                      key={s.id}
                      className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-900"
                    >
                      {s.subject}: {s.topic}
                      {typeof s.scorePercent === "number" ? ` (${s.scorePercent}%)` : ""}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-3.5 space-y-2">
              <p className="text-xs font-bold text-rose-800">
                Weaknesses / Gaps ({studentSW?.weaknesses.length ?? 0})
              </p>
              {!studentSW || studentSW.weaknesses.length === 0 ? (
                <p className="text-[11px] text-slate-500">
                  No weak topics flagged yet.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {studentSW.weaknesses.slice(0, 6).map((w) => (
                    <div
                      key={w.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-rose-200/70 bg-white px-2.5 py-1.5 text-[11px]"
                    >
                      <span className="truncate font-semibold text-slate-800">
                        {w.subject} · {w.topic}
                        {typeof w.scorePercent === "number" ? ` (${w.scorePercent}%)` : ""}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setPreselectExamTarget({
                            uid: inspectedStudent.uid,
                            subject: w.subject,
                            title: `${w.subject}: ${w.topic} Remediation`,
                          });
                          setInspectedStudentUid(null);
                          setActiveTab("assignments");
                        }}
                        className="shrink-0 rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 hover:bg-amber-600 hover:text-white print:hidden"
                      >
                        Assign Exam →
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* School Lifecycle Controls + Recent Exams */}
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm print:hidden">
            <h3 className="text-sm font-bold text-slate-900">
              Student Lifecycle &amp; Credit Controls
            </h3>

            {/* Move Class */}
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Assigned Class (Promote / Reassign)
              </label>
              <select
                disabled={updatingMember}
                value={inspectedStudent.classId}
                onChange={(e) => void handleMoveStudentClass(inspectedStudent, e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
              >
                <option value="">Unassigned</option>
                {bundle.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.level}
                    {c.stream ? ` · ${c.stream}` : ""})
                  </option>
                ))}
              </select>
            </div>

            {/* Allocate School Credits */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
              <div className="text-xs font-semibold text-slate-800">
                Allocate AI Credits from School Pool ({bundle.institution.creditPool} left)
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={5000}
                  value={creditGrantAmt}
                  onChange={(e) => setCreditGrantAmt(Number(e.target.value))}
                  className="w-24 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-semibold"
                />
                <button
                  type="button"
                  disabled={grantingCredits || creditGrantAmt <= 0}
                  onClick={() => void handleAllocateCredits(inspectedStudent)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  {grantingCredits ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Coins className="h-3.5 w-3.5" />
                  )}
                  Send Credits
                </button>
              </div>
            </div>

            {/* Pause/Resume Seat */}
            <div className="flex items-center justify-between pt-1">
              <span className="text-xs text-slate-600">
                Seat Status: <strong className="capitalize">{inspectedStudent.status}</strong>
              </span>
              <button
                type="button"
                disabled={updatingMember}
                onClick={() => void handleToggleSeatStatus(inspectedStudent)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {inspectedStudent.status === "paused" ? (
                  <>
                    <PlayCircle className="h-3.5 w-3.5 text-emerald-600" /> Resume Seat
                  </>
                ) : (
                  <>
                    <PauseCircle className="h-3.5 w-3.5 text-amber-600" /> Pause Seat
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Recent CBT Sessions */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900">Recent CBT Exam Sessions</h3>
            <div className="mt-3 space-y-2.5">
              {studentSnapshot && studentSnapshot.recentExams.length > 0 ? (
                studentSnapshot.recentExams.map((ex) => (
                  <div
                    key={ex.id}
                    className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-slate-900">{ex.subject}</div>
                      <div className="text-slate-500">
                        {ex.examType} · {ex.dateLabel}
                      </div>
                    </div>
                    <div className="font-bold text-emerald-700">
                      {ex.percent !== undefined ? `${ex.percent}% (${ex.score}/${ex.total})` : ex.status}
                    </div>
                  </div>
                ))
              ) : (
                <p className="rounded-xl bg-slate-50 p-5 text-center text-xs text-slate-500">
                  No CBT sessions recorded yet.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* ==================== MAIN INSTITUTION COMMAND CENTER ==================== */
  const seatPct = Math.min(
    100,
    Math.round((bundle.students.length / Math.max(1, bundle.institution.seatLimit)) * 100)
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
              <Building2 className="h-3.5 w-3.5" />
              {bundle.institution.institutionType}
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                bundle.institution.verificationStatus === "verified"
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {bundle.institution.verificationStatus === "verified"
                ? "Verified Institution"
                : `Pilot Active (${bundle.students.length}/${bundle.institution.seatLimit} seats)`}
            </span>
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
            {bundle.institution.name}
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            {[bundle.institution.city, bundle.institution.state, bundle.institution.country]
              .filter(Boolean)
              .join(", ")}{" "}
            · Code: <span className="font-mono font-semibold">{bundle.institution.shortCode}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 print:hidden">
          <div className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-900">
            <Coins className="h-4 w-4 text-amber-600" />
            {bundle.institution.creditPool} Pool Credits
          </div>
          <button
            type="button"
            onClick={() => {
              setClassModalErr(null);
              setShowClassModal(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-4 w-4" />
            New Class
          </button>
          <button
            type="button"
            onClick={() => {
              setEnrollErr(null);
              setProvisionedSlips([]);
              setShowEnrollModal(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-800"
          >
            <UserPlus className="h-4 w-4" />
            Enroll Students
          </button>
        </div>
      </div>

      {loadError && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {/* Class Filter Bar */}
      <div className="flex items-center gap-2 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-sm print:hidden">
        <button
          type="button"
          onClick={() => setSelectedClassId("all")}
          className={`flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
            selectedClassId === "all"
              ? "bg-slate-900 text-white"
              : "text-slate-700 hover:bg-slate-100"
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          All Classes ({bundle.students.length})
        </button>

        {bundle.classes.map((cls) => {
          const count = bundle.students.filter((s) => s.classId === cls.id).length;
          const active = selectedClassId === cls.id;
          return (
            <div
              key={cls.id}
              className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                active
                  ? "bg-emerald-700 text-white"
                  : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              <button type="button" onClick={() => setSelectedClassId(cls.id)}>
                {cls.name} ({count})
              </button>
              {cls.joinCode && (
                <button
                  type="button"
                  onClick={() => copyText(`cls-${cls.id}`, cls.joinCode)}
                  title={`Copy join code ${cls.joinCode}`}
                  className={`ml-1 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-[10px] ${
                    active
                      ? "bg-white/20 text-white hover:bg-white/30"
                      : "bg-white text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {copiedKey === `cls-${cls.id}` ? (
                    <Check className="h-3 w-3" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  {cls.joinCode}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* 4 Live KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Enrolled Students</span>
            <Users className="h-4 w-4 text-emerald-700" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {filteredStudents.length}
            <span className="ml-1 text-xs font-normal text-slate-500">
              / {bundle.institution.seatLimit} seats
            </span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-emerald-600" style={{ width: `${seatPct}%` }} />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Cohort CBT Average</span>
            <BarChart3 className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {bundle.cohortAvgPercent !== null ? `${bundle.cohortAvgPercent}%` : "—"}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {bundle.totalExamsCompleted} total completed mocks
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>At-Risk Early Warnings</span>
            <AlertTriangle className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{atRiskStudents.length}</div>
          <p className="mt-1 text-xs text-slate-500">
            Score &lt; 50%, inactive 5+ days, or 0 mocks
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Active CBT Assignments</span>
            <ClipboardList className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {bundle.assignments.length}
          </div>
          <p className="mt-1 text-xs text-slate-500">Synced directly to student dashboards</p>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-2 print:hidden">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "overview", label: "Cohort Readiness", icon: BarChart3 },
              { id: "curriculum", label: "Curriculum & Pacing", icon: BookOpen },
              { id: "students", label: `Students Roster (${filteredStudents.length})`, icon: Users },
              { id: "assignments", label: "CBT Mocks & Assignments", icon: ClipboardList },
              { id: "classes", label: `Classes (${bundle.classes.length})`, icon: GraduationCap },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  active
                    ? "bg-emerald-700 text-white shadow-xs"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={filteredStudents.length === 0}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
        >
          <Download className="h-3.5 w-3.5" />
          Export Score Sheet (CSV)
        </button>
      </div>

      {/* ==================== TAB 1.5: TERM CURRICULUM & PACING RADAR ==================== */}
      {activeTab === "curriculum" && (
        <InstitutionCurriculumPanel
          institutionId={bundle.institution.id}
          classes={bundle.classes}
          students={bundle.students}
          selectedClassId={selectedClassId}
          onInspectStudent={(uid) => setInspectedStudentUid(uid)}
        />
      )}

      {/* ==================== TAB 1: COHORT READINESS OVERVIEW ==================== */}
      {activeTab === "overview" && (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Subject Readiness Matrix */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900">
              Subject Readiness Matrix (Class Weaknesses First)
            </h2>
            <p className="text-xs text-slate-500">
              Live accuracy aggregated across all enrolled students&apos; CBT exams.
            </p>

            {bundle.subjectMatrix.length > 0 ? (
              <div className="mt-4 space-y-3.5">
                {bundle.subjectMatrix.map((row) => (
                  <div key={row.subject}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-900">{row.subject}</span>
                      <span className="text-slate-600">
                        <strong>{row.avgPercent}%</strong> · {row.attempts} attempts ({row.studentsTested}{" "}
                        student{row.studentsTested === 1 ? "" : "s"})
                      </span>
                    </div>
                    <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full ${
                          row.avgPercent < 50
                            ? "bg-rose-500"
                            : row.avgPercent < 70
                              ? "bg-amber-500"
                              : "bg-emerald-600"
                        }`}
                        style={{ width: `${Math.min(100, row.avgPercent)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-4 rounded-xl bg-slate-50 p-6 text-center text-xs text-slate-500">
                No completed CBT mocks recorded yet. Enroll students or broadcast a mock under{" "}
                <strong>CBT Mocks &amp; Assignments</strong> to populate live cohort analytics.
              </div>
            )}
          </div>

          {/* At-Risk Early Warning Queue */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              At-Risk Early Warning Radar
            </h2>
            <p className="text-xs text-slate-500">
              Students who need teacher intervention, revision drills, or reminders.
            </p>

            {atRiskStudents.length > 0 ? (
              <div className="mt-4 space-y-2.5">
                {atRiskStudents.slice(0, 8).map((st) => (
                  <div
                    key={st.uid}
                    className="flex items-center justify-between gap-3 rounded-xl border border-amber-200/70 bg-amber-50/40 p-3"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-slate-900">
                        {st.fullName}
                      </div>
                      <div className="text-xs text-amber-800">
                        {st.className} · {st.atRiskReason}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setInspectedStudentUid(st.uid)}
                      className="shrink-0 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      Inspect
                    </button>
                  </div>
                ))}
              </div>
            ) : bundle.students.length === 0 ? (
              <div className="mt-4 rounded-xl bg-slate-50 p-6 text-center text-xs text-slate-500">
                No students enrolled yet. Click <strong>Enroll Students</strong> to add students
                individually, by CSV, or via Class Join Code.
              </div>
            ) : (
              <div className="mt-4 rounded-xl bg-emerald-50 p-6 text-center text-xs font-semibold text-emerald-800">
                All active students in this view are currently on track!
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 2: STUDENTS ROSTER ==================== */}
      {activeTab === "students" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="Search student by name, email, or class..."
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>

          {filteredStudents.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
              <Users className="mx-auto h-10 w-10 text-slate-300" />
              <h3 className="mt-3 text-sm font-bold text-slate-900">No students found</h3>
              <p className="mt-1 text-xs text-slate-500">
                Add students via single add, bulk CSV upload, or share a Class Join Code.
              </p>
              <button
                type="button"
                onClick={() => {
                  setProvisionedSlips([]);
                  setShowEnrollModal(true);
                }}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                <UserPlus className="h-4 w-4" />
                Enroll Students
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Class / Stream</th>
                    <th className="px-4 py-3">Career Path (Counselor)</th>
                    <th className="px-4 py-3">CBT Avg</th>
                    <th className="px-4 py-3">AI Credits</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStudents.map((st) => (
                    <tr key={st.uid} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{st.fullName}</div>
                        <div className="text-[11px] text-slate-500">{st.email}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-medium text-slate-800">{st.className}</span>
                        {st.stream && (
                          <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                            {st.stream}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {st.careerPathChoice || st.specialization ? (
                          <span className="font-medium text-slate-800">
                            {st.careerPathChoice || st.specialization}
                          </span>
                        ) : (
                          <span className="text-amber-700">Undecided</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {st.avgExamPercent !== null ? (
                          <span
                            className={`font-bold ${
                              st.avgExamPercent >= 70
                                ? "text-emerald-700"
                                : st.avgExamPercent >= 50
                                  ? "text-amber-700"
                                  : "text-rose-600"
                            }`}
                          >
                            {st.avgExamPercent}% ({st.completedExams})
                          </span>
                        ) : (
                          <span className="text-slate-400">No mocks</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-800">{st.aiCredits}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            st.status === "paused"
                              ? "bg-amber-100 text-amber-800"
                              : st.isAtRisk
                                ? "bg-rose-50 text-rose-700"
                                : "bg-emerald-50 text-emerald-700"
                          }`}
                        >
                          {st.status === "paused"
                            ? "Paused"
                            : st.isAtRisk
                              ? "Needs Focus"
                              : "On Track"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setInspectedStudentUid(st.uid)}
                          className="rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700"
                        >
                          Monitor &amp; Manage
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 3: CBT MOCKS, SCHOOL EXAM BANKS & SCHEDULED EXAMS ==================== */}
      {activeTab === "assignments" && firebaseUser && (
        <div className="space-y-8">
          <InstitutionExamManager
            uid={firebaseUser.uid}
            institutionId={bundle.institution.id}
            classes={bundle.classes}
            students={bundle.students}
            preselectStudentUid={preselectExamTarget?.uid || null}
            preselectSubject={preselectExamTarget?.subject || null}
            preselectTitle={preselectExamTarget?.title || null}
          />

          <div className="border-t border-slate-200 pt-6">
            <h3 className="mb-4 text-xs font-bold uppercase tracking-wider text-slate-500">
              Quick Study Goal Broadcasts
            </h3>
            <div className="grid gap-6 lg:grid-cols-2">
          <form
            onSubmit={handleBroadcastAssignment}
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Broadcast CBT Mock / Study Target
              </h2>
              <p className="text-xs text-slate-500">
                Pushes a live study target to every active student in the selected class.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Assignment Title *
              </label>
              <input
                required
                value={assignTitle}
                onChange={(e) => setAssignTitle(e.target.value)}
                placeholder="e.g. Week 4 JAMB Physics Mock (40 Questions)"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Target Class</label>
                <select
                  value={assignClassId}
                  onChange={(e) => setAssignClassId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
                >
                  <option value="all">All Active Students ({bundle.students.length})</option>
                  {bundle.classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Exam Board</label>
                <select
                  value={assignExamType}
                  onChange={(e) => setAssignExamType(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
                >
                  <option value="JAMB">JAMB</option>
                  <option value="WAEC">WAEC</option>
                  <option value="NECO">NECO</option>
                  <option value="School Exam">School Internal Exam</option>
                </select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Subject</label>
                <input
                  value={assignSubject}
                  onChange={(e) => setAssignSubject(e.target.value)}
                  placeholder="e.g. Physics"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Questions</label>
                <input
                  type="number"
                  min={5}
                  max={180}
                  value={assignCount}
                  onChange={(e) => setAssignCount(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Due Date</label>
                <input
                  type="date"
                  value={assignDueDate}
                  onChange={(e) => setAssignDueDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
                />
              </div>
            </div>

            {assignNotice && (
              <p className="text-xs font-semibold text-emerald-700">{assignNotice}</p>
            )}

            <button
              type="submit"
              disabled={assigning || !assignTitle.trim()}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              {assigning ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              Broadcast to Students
            </button>
          </form>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900">Published School Assignments</h2>
            <div className="mt-4 space-y-2.5">
              {bundle.assignments.length > 0 ? (
                bundle.assignments.map((a) => (
                  <div
                    key={a.id}
                    className="rounded-xl border border-slate-100 bg-slate-50 p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">{a.title}</span>
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                        {a.targetCount} students
                      </span>
                    </div>
                    <p className="mt-1 text-slate-500">
                      {a.className} · {a.examType}
                      {a.subject ? ` (${a.subject})` : ""} · {a.questionCount} Qs · Due{" "}
                      {a.dueDateLabel}
                    </p>
                  </div>
                ))
              ) : (
                <p className="rounded-xl bg-slate-50 p-6 text-center text-xs text-slate-500">
                  No assignments broadcast yet.
                </p>
              )}
            </div>
          </div>
        </div>
        </div>
        </div>
      )}

      {/* ==================== TAB 4: CLASSES ==================== */}
      {activeTab === "classes" && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {bundle.classes.map((cls) => {
            const count = bundle.students.filter((s) => s.classId === cls.id).length;
            return (
              <div
                key={cls.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-slate-900">{cls.name}</h3>
                      <p className="text-xs text-slate-500">
                        {cls.level}
                        {cls.stream ? ` · ${cls.stream}` : ""} · Teacher: {cls.teacherName || "Staff"}
                      </p>
                    </div>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                      {count} student{count === 1 ? "" : "s"}
                    </span>
                  </div>

                  {cls.joinCode && (
                    <div className="mt-4 flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                      <div>
                        <div className="text-[10px] uppercase text-slate-400">Class Join Code</div>
                        <div className="font-mono text-sm font-bold text-slate-900">
                          {cls.joinCode}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyText(`card-${cls.id}`, cls.joinCode)}
                        className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-100"
                      >
                        {copiedKey === `card-${cls.id}` ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        Copy
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedClassId(cls.id);
                    setActiveTab("students");
                  }}
                  className="mt-4 w-full rounded-xl border border-slate-200 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  View Class Roster
                </button>
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => {
              setClassModalErr(null);
              setShowClassModal(true);
            }}
            className="flex min-h-[168px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-slate-500 hover:border-emerald-500 hover:text-emerald-700"
          >
            <Plus className="h-7 w-7" />
            <span className="mt-2 text-sm font-semibold">Create New Class</span>
          </button>
        </div>
      )}

      {/* ==================== NEW CLASS MODAL ==================== */}
      {showClassModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Create Class &amp; Join Code</h2>
              <button
                type="button"
                onClick={() => setShowClassModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {classModalErr && (
              <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {classModalErr}
              </p>
            )}

            <form onSubmit={handleCreateClass} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Class Name *</label>
                <input
                  required
                  value={newClassName}
                  onChange={(e) => setNewClassName(e.target.value)}
                  placeholder="e.g. SS3 Science B"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Level</label>
                  <select
                    value={newClassLevel}
                    onChange={(e) => setNewClassLevel(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
                  >
                    {[...SECONDARY_CLASSES, ...TERTIARY_LEVELS].map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Class Teacher / Coordinator
                  </label>
                  <input
                    value={newClassTeacher}
                    onChange={(e) => setNewClassTeacher(e.target.value)}
                    placeholder="e.g. Mr. Okafor"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
              </div>

              {isSeniorSecondary(newClassLevel) && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Stream</label>
                  <div className="mt-1.5 grid grid-cols-4 gap-2">
                    {ACADEMIC_STREAMS.map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => {
                          setNewClassStream(st);
                          setNewClassSubjects(
                            (STREAM_SUBJECT_SUGGESTIONS[st] || []).slice(0, 5)
                          );
                        }}
                        className={`rounded-xl border py-2 text-xs font-semibold ${
                          newClassStream === st
                            ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                            : "border-slate-200 text-slate-700"
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {classSubjectPool.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Default Class Subjects ({newClassSubjects.length})
                  </label>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {classSubjectPool.map((sub) => {
                      const picked = newClassSubjects.includes(sub);
                      return (
                        <button
                          key={sub}
                          type="button"
                          onClick={() =>
                            setNewClassSubjects((prev) =>
                              prev.includes(sub)
                                ? prev.filter((x) => x !== sub)
                                : [...prev, sub]
                            )
                          }
                          className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                            picked
                              ? "border-emerald-600 bg-emerald-600 text-white"
                              : "border-slate-200 bg-white text-slate-700"
                          }`}
                        >
                          {sub}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowClassModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingClass}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  {creatingClass && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Create Class
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== ENROLL STUDENTS MODAL (SINGLE / BULK CSV / CODE) ==================== */}
      {showEnrollModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Enroll Students</h2>
              <button
                type="button"
                onClick={() => setShowEnrollModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {provisionedSlips.length > 0 ? (
              <div className="mt-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
                    <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                    {provisionedSlips.length} student account
                    {provisionedSlips.length === 1 ? "" : "s"} created! Print these login slips:
                  </div>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Print Login Slips
                  </button>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  {provisionedSlips.map((slip) => (
                    <div
                      key={slip.uid}
                      className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3 text-xs"
                    >
                      <div className="font-bold text-slate-900">{slip.fullName}</div>
                      <div className="text-[11px] text-slate-500">
                        {bundle.institution.name} · {slip.className}
                      </div>
                      {slip.username && (
                        <div className="mt-2 font-mono text-[11px] text-slate-800">
                          Username: <strong>{slip.username}</strong>
                        </div>
                      )}
                      <div className={`${slip.username ? "" : "mt-2 "}font-mono text-[11px] text-slate-800`}>
                        Email: <strong>{slip.loginEmail}</strong>
                      </div>
                      <div className="font-mono text-[11px] text-emerald-800">
                        Auto-Password: <strong>{slip.pinPassword}</strong>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setShowEnrollModal(false)}
                    className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-100 p-1">
                  {(
                    [
                      { id: "single", label: "Single Student" },
                      { id: "bulk", label: "Bulk CSV Roster" },
                      { id: "code", label: "Class Join Codes" },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setEnrollTab(t.id);
                        setEnrollErr(null);
                      }}
                      className={`rounded-lg py-2 text-xs font-semibold ${
                        enrollTab === t.id
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-600"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {enrollErr && (
                  <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700">
                    {enrollErr}
                  </p>
                )}

                {enrollTab === "code" ? (
                  <div className="mt-4 space-y-3">
                    <p className="text-xs text-slate-600">
                      Share a Class Join Code with students who already have an Akeko+ account.
                      They paste it in <strong>Settings → School / Institution Class</strong>.
                    </p>
                    {bundle.classes.length > 0 ? (
                      bundle.classes.map((c) => (
                        <div
                          key={c.id}
                          className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3"
                        >
                          <div>
                            <div className="text-sm font-bold text-slate-900">{c.name}</div>
                            <div className="font-mono text-xs text-emerald-700">{c.joinCode}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => copyText(`modal-${c.id}`, c.joinCode)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white"
                          >
                            {copiedKey === `modal-${c.id}` ? (
                              <Check className="h-3.5 w-3.5" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                            Copy Code
                          </button>
                        </div>
                      ))
                    ) : (
                      <p className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500">
                        Create a class first to generate a Class Join Code.
                      </p>
                    )}
                  </div>
                ) : (
                  <form onSubmit={handleEnrollSubmit} className="mt-4 space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        Assign to Class
                      </label>
                      <select
                        value={enrollClassId}
                        onChange={(e) => handleEnrollClassChange(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
                      >
                        <option value="">No specific class</option>
                        {bundle.classes.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} ({c.level}
                            {c.stream ? ` · ${c.stream}` : ""})
                          </option>
                        ))}
                      </select>
                    </div>

                    {enrollTab === "single" ? (
                      <div className="space-y-3.5">
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700">
                              Student Full Name *
                            </label>
                            <input
                              required
                              value={singleStudentName}
                              onChange={(e) => setSingleStudentName(e.target.value)}
                              placeholder="e.g. Amina Yusuf"
                              className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700">
                              Student Email or Username
                            </label>
                            <input
                              value={singleEmailOrUsername}
                              onChange={(e) => setSingleEmailOrUsername(e.target.value)}
                              placeholder="e.g. amina.yusuf or amina@school.edu.ng"
                              className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900"
                            />
                            <p className="mt-0.5 text-[10px] text-slate-500">
                              Leave blank to auto-generate a student username.
                            </p>
                          </div>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-3">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700">
                              Education Level
                            </label>
                            <select
                              value={singleEdLevel}
                              onChange={(e) => {
                                const lvl = e.target.value as "Secondary" | "Undergraduate";
                                setSingleEdLevel(lvl);
                                setSingleClassLevel(lvl === "Secondary" ? "SS3" : "100 Level");
                              }}
                              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900"
                            >
                              <option value="Secondary">Secondary School</option>
                              <option value="Undergraduate">Higher Education</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700">
                              {singleEdLevel === "Secondary" ? "Current Class" : "Current Level"}
                            </label>
                            <select
                              value={singleClassLevel}
                              onChange={(e) => setSingleClassLevel(e.target.value)}
                              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900"
                            >
                              {(singleEdLevel === "Secondary"
                                ? SECONDARY_CLASSES
                                : TERTIARY_LEVELS
                              ).map((lv) => (
                                <option key={lv} value={lv}>
                                  {lv}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700">
                              Password (Auto-Generated)
                            </label>
                            <input
                              value={singleStudentPin}
                              onChange={(e) => setSingleStudentPin(e.target.value)}
                              placeholder="Leave blank to auto-generate"
                              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
                            />
                          </div>
                        </div>

                        {singleEdLevel === "Secondary" ? (
                          <>
                            {isSeniorSecondary(singleClassLevel) && (
                              <div>
                                <label className="block text-xs font-semibold text-slate-700">
                                  Academic Stream
                                </label>
                                <div className="mt-1 grid grid-cols-4 gap-2">
                                  {ACADEMIC_STREAMS.map((st) => (
                                    <button
                                      key={st}
                                      type="button"
                                      onClick={() => {
                                        setSingleStream(st);
                                        setSingleSubjects(
                                          (STREAM_SUBJECT_SUGGESTIONS[st] || []).slice(0, 5)
                                        );
                                      }}
                                      className={`rounded-xl border py-1.5 text-xs font-semibold ${
                                        singleStream === st
                                          ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                                          : "border-slate-200 text-slate-700"
                                      }`}
                                    >
                                      {st}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}

                            <div>
                              <label className="block text-xs font-semibold text-slate-700">
                                Student Subjects ({singleSubjects.length} selected)
                              </label>
                              <div className="mt-1 flex flex-wrap gap-1.5">
                                {(isSeniorSecondary(singleClassLevel)
                                  ? STREAM_SUBJECT_SUGGESTIONS[singleStream] ||
                                    STREAM_SUBJECT_SUGGESTIONS.Science
                                  : STREAM_SUBJECT_SUGGESTIONS.Junior
                                ).map((sub) => {
                                  const picked = singleSubjects.includes(sub);
                                  return (
                                    <button
                                      key={sub}
                                      type="button"
                                      onClick={() =>
                                        setSingleSubjects((prev) =>
                                          prev.includes(sub)
                                            ? prev.filter((x) => x !== sub)
                                            : [...prev, sub]
                                        )
                                      }
                                      className={`rounded-lg border px-2 py-1 text-[11px] font-medium ${
                                        picked
                                          ? "border-emerald-600 bg-emerald-600 text-white"
                                          : "border-slate-200 bg-white text-slate-700"
                                      }`}
                                    >
                                      {sub}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          </>
                        ) : (
                          <div className="grid gap-3 sm:grid-cols-2">
                            <div>
                              <label className="block text-xs font-semibold text-slate-700">
                                Discipline / Department
                              </label>
                              <input
                                value={singleDiscipline}
                                onChange={(e) => setSingleDiscipline(e.target.value)}
                                placeholder="e.g. Computer Science"
                                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-slate-700">
                                Current Courses (comma-separated)
                              </label>
                              <input
                                value={singleCoursesText}
                                onChange={(e) => setSingleCoursesText(e.target.value)}
                                placeholder="e.g. CSC 201, MTH 202, PHY 204"
                                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
                              />
                            </div>
                          </div>
                        )}

                        <div>
                          <label className="block text-xs font-semibold text-slate-700">
                            {singleEdLevel === "Secondary"
                              ? "Career Path Choice (optional)"
                              : "Area of Specialization (optional)"}
                          </label>
                          <input
                            value={singleCareerOrSpec}
                            onChange={(e) => setSingleCareerOrSpec(e.target.value)}
                            placeholder="Leave blank if student should discover via Career Advisor"
                            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-semibold text-slate-700">
                            Paste Student Roster (<code>Name, Email or Username, Password</code> — max 50)
                          </label>
                          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                            <Upload className="h-3.5 w-3.5" />
                            Load .CSV
                            <input
                              type="file"
                              accept=".csv,.txt"
                              onChange={handleCsvFilePick}
                              className="hidden"
                            />
                          </label>
                        </div>
                        <textarea
                          rows={6}
                          value={bulkText}
                          onChange={(e) => setBulkText(e.target.value)}
                          placeholder={"Amina Yusuf, amina.yusuf\nChidi Okafor, chidi@school.edu.ng\nBola Adeyemi"}
                          className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs text-slate-900"
                        />
                        <p className="text-[11px] text-slate-500">
                          Detected {parseBulkLines(bulkText).length} student
                          {parseBulkLines(bulkText).length === 1 ? "" : "s"}. Passwords are
                          auto-generated for any row without a password and returned on printable
                          login slips.
                        </p>
                      </div>
                    )}

                    <div className="flex justify-end gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setShowEnrollModal(false)}
                        className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={enrolling}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                      >
                        {enrolling && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        Provision &amp; Generate Login Slips
                      </button>
                    </div>
                  </form>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
