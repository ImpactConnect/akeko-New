"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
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
  Edit3,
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
  Compass,
  Trash2,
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
import { CurriculumManagementStudio } from "@/components/shared/curriculum-management-studio";
import { ExamManagementStudio } from "@/components/shared/exam-management-studio";
import { SchoolHonorRollPanel } from "@/components/institution/school-honor-roll-panel";
import { AdaptiveRootCauseSummary } from "@/components/shared/adaptive-root-cause-summary";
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
  inviteSchoolStaff,
  registerInstitutionAccount,
  resetSchoolStudentPassword,
  updateSchoolClassSubjects,
  updateStudentMember,
  type EnrollStudentInput,
  type InstitutionBundle,
  type InstitutionStudentMember,
  type ProvisionedStudentSlip,
} from "@/services/institution-web-service";

const HEATMAP_COLORS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: "bg-muted",
  1: "bg-emerald-500/30",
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

export type InstitutionSection = "overview" | "curriculum" | "students" | "assignments" | "classes";

export function InstitutionWorkspace({ section = "overview" }: { section?: InstitutionSection }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { firebaseUser, profile, loading: authLoading } = useAuth();

  const [bundle, setBundle] = useState<InstitutionBundle | null>(null);
  const [loadingBundle, setLoadingBundle] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const activeTab = section;
  const [selectedClassId, setSelectedClassId] = useState<string>(() => searchParams?.get("classId") || "all");
  const [studentSearch, setStudentSearch] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Selected individual student drill-down & class profile drill-down
  const [inspectedClassId, setInspectedClassId] = useState<string | null>(null);
  const [classStudentSearch, setClassStudentSearch] = useState("");
  const [editingSubjectOldName, setEditingSubjectOldName] = useState<string | null>(null);
  const [showAssignExistingModal, setShowAssignExistingModal] = useState(false);
  const [existingStudentSearch, setExistingStudentSearch] = useState("");
  const [inspectedStudentUid, setInspectedStudentUid] = useState<string | null>(null);
  const [studentSnapshot, setStudentSnapshot] = useState<ChildProgressSnapshot | null>(null);
  const [studentSW, setStudentSW] = useState<StudentStrengthWeaknessProfile | null>(null);
  const [preselectExamTarget, setPreselectExamTarget] = useState<{
    uid: string;
    subject: string;
    title: string;
  } | null>(() => {
    const uid = searchParams?.get("studentUid");
    if (!uid) return null;
    return {
      uid,
      subject: searchParams?.get("subject") || "Mathematics",
      title: searchParams?.get("title") || "Targeted Practice Exam",
    };
  });
  const [loadingStudentSnap, setLoadingStudentSnap] = useState(false);
  const [studentActionMsg, setStudentActionMsg] = useState<string | null>(null);
  const [creditGrantAmt, setCreditGrantAmt] = useState(25);
  const [grantingCredits, setGrantingCredits] = useState(false);
  const [updatingMember, setUpdatingMember] = useState(false);
  const [resettingStudentPin, setResettingStudentPin] = useState(false);
  const [resetStudentPinVal, setResetStudentPinVal] = useState<string | null>(null);

  // Staff Invite Modal state
  const [showStaffModal, setShowStaffModal] = useState(false);
  const [staffName, setStaffName] = useState("");
  const [staffEmail, setStaffEmail] = useState("");
  const [staffRole, setStaffRole] = useState<"teacher" | "counselor" | "institution_admin">("teacher");
  const [staffClassId, setStaffClassId] = useState("");
  const [invitingStaff, setInvitingStaff] = useState(false);
  const [staffInviteResult, setStaffInviteResult] = useState<{
    fullName: string;
    email: string;
    generatedPassword: string | null;
  } | null>(null);
  const [staffInviteErr, setStaffInviteErr] = useState<string | null>(null);

  // Registration Wizard state (when institution_admin has no institutionId yet — zero pre-filled values)
  const [regName, setRegName] = useState("");
  const [regShortCode, setRegShortCode] = useState("");
  const [regType, setRegType] = useState("");
  const [regCountry, setRegCountry] = useState("");
  const [regState, setRegState] = useState("");
  const [regCity, setRegCity] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPhone, setRegPhone] = useState("");
  const [regAdminTitle, setRegAdminTitle] = useState("");
  const [regEstStudents, setRegEstStudents] = useState("");
  const [regInitialClass, setRegInitialClass] = useState("");
  const [regInitialLevel, setRegInitialLevel] = useState("");
  const [regInitialStream, setRegInitialStream] = useState("");
  const [registering, setRegistering] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);

  // New Class Modal
  const [showClassModal, setShowClassModal] = useState(false);
  const [newClassName, setNewClassName] = useState("");
  const [newClassLevel, setNewClassLevel] = useState("");
  const [newClassStream, setNewClassStream] = useState("");
  const [newClassTeacher, setNewClassTeacher] = useState("");
  const [newClassSubjects, setNewClassSubjects] = useState<string[]>([]);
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
  const [singleClassLevel, setSingleClassLevel] = useState("");
  const [singleStream, setSingleStream] = useState("");
  const [singleSubjects, setSingleSubjects] = useState<string[]>([]);
  const [singleDiscipline, setSingleDiscipline] = useState("");
  const [singleCoursesText, setSingleCoursesText] = useState("");
  const [singleCareerOrSpec, setSingleCareerOrSpec] = useState("");
  const [bulkText, setBulkText] = useState("");
  const [enrolling, setEnrolling] = useState(false);
  const [enrollErr, setEnrollErr] = useState<string | null>(null);
  const [provisionedSlips, setProvisionedSlips] = useState<ProvisionedStudentSlip[]>([]);

  // Broadcast Assignment modal
  const [showStudyTargetModal, setShowStudyTargetModal] = useState(false);
  const [assignTitle, setAssignTitle] = useState("");
  const [assignClassId, setAssignClassId] = useState("all");
  const [assignExamType, setAssignExamType] = useState("");
  const [assignSubject, setAssignSubject] = useState("");
  const [assignCount, setAssignCount] = useState(40);
  const [assignDueDate, setAssignDueDate] = useState("");
  const [assigning, setAssigning] = useState(false);
  const [assignNotice, setAssignNotice] = useState<string | null>(null);

  // School Subjects Catalog modal
  const [showSubjectModal, setShowSubjectModal] = useState(false);
  const [newSubjectInput, setNewSubjectInput] = useState("");
  const [savingSubjects, setSavingSubjects] = useState(false);
  const [subjectNotice, setSubjectNotice] = useState<string | null>(null);

  const isStaffRole =
    profile?.role === "institution_admin" ||
    profile?.role === "teacher";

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

  const inspectedClass = useMemo(
    () => bundle?.classes.find((c) => c.id === inspectedClassId) || null,
    [bundle?.classes, inspectedClassId]
  );

  const inspectedClassStudents = useMemo(() => {
    if (!bundle || !inspectedClass) return [];
    const q = classStudentSearch.trim().toLowerCase();
    return bundle.students.filter((s) => {
      if (s.classId !== inspectedClass.id) return false;
      if (!q) return true;
      return s.fullName.toLowerCase().includes(q) || s.email.toLowerCase().includes(q);
    });
  }, [bundle, inspectedClass, classStudentSearch]);

  const otherClassStudents = useMemo(() => {
    if (!bundle || !inspectedClass) return [];
    const q = existingStudentSearch.trim().toLowerCase();
    return bundle.students.filter((s) => {
      if (s.classId === inspectedClass.id) return false;
      if (!q) return true;
      return (
        s.fullName.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.className.toLowerCase().includes(q)
      );
    });
  }, [bundle, inspectedClass, existingStudentSearch]);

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
    const base = isSeniorSecondary(newClassLevel)
      ? STREAM_SUBJECT_SUGGESTIONS[newClassStream] || STREAM_SUBJECT_SUGGESTIONS.Science
      : SECONDARY_CLASSES.includes(newClassLevel)
        ? STREAM_SUBJECT_SUGGESTIONS.Junior
        : [];
    const fromClasses = (bundle?.classes || []).flatMap((c) => c.subjects || []);
    return Array.from(new Set([...fromClasses, ...base])).sort((a, b) => a.localeCompare(b));
  }, [newClassLevel, newClassStream, bundle?.classes]);

  async function handleSaveClassSubjects(classId: string, nextList: string[], message: string) {
    if (!bundle) return;
    setSavingSubjects(true);
    setSubjectNotice(null);
    try {
      await updateSchoolClassSubjects(bundle.institution.id, classId, nextList);
      setSubjectNotice(message);
      await loadBundle(bundle.institution.id);
    } catch (err) {
      setSubjectNotice(err instanceof Error ? err.message : "Could not update class subjects.");
    } finally {
      setSavingSubjects(false);
    }
  }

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
        institutionType: regType || "Secondary School",
        country: regCountry || "Nigeria",
        state: regState,
        city: regCity.trim(),
        officialEmail: regEmail.trim(),
        phone: regPhone.trim(),
        adminTitle: regAdminTitle || "Principal",
        estimatedStudents: Number(regEstStudents) || 50,
        initialClassName: regInitialClass.trim() || undefined,
        initialClassLevel: regInitialLevel || undefined,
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
        examType: assignExamType || "School Exam",
        subject: assignSubject.trim(),
        questionCount: Number(assignCount) || 40,
        dueDateIso: assignDueDate || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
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
      <div className="mx-auto max-w-xl rounded-2xl border border-border bg-card p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-700">
          <Building2 className="h-6 w-6" />
        </div>
        <h1 className="text-xl font-bold text-foreground">School &amp; Institution Portal</h1>
        <p className="mt-2 text-sm text-muted-foreground">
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
            className="rounded-xl border border-border bg-card px-5 py-2.5 text-sm font-semibold text-foreground/85 hover:bg-muted/40"
          >
            Register School Account
          </Link>
        </div>
      </div>
    );
  }

  if (!isStaffRole) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-border bg-card p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-light text-brand">
          <Building2 className="h-6 w-6" />
        </div>
        <h1 className="text-xl font-bold text-foreground">
          School Coordinator / Teacher Account Required
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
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
            className="rounded-xl border border-border bg-card px-5 py-2.5 text-sm font-semibold text-foreground/85 hover:bg-muted/40"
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
        <div className="rounded-2xl border border-emerald-500/30 bg-highlight p-6 text-white shadow-lg">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
            <Compass className="h-3.5 w-3.5 text-emerald-300" />
            Instant Day-1 Pilot Access · 25 Student Seats + 250 AI Credits Included
          </div>
          <h1 className="mt-3 text-2xl font-bold">Set Up Your School Workspace</h1>
          <p className="mt-1 text-sm text-emerald-100">
            Configure your school workspace in 60 seconds. Create classes, bulk-enroll students
            with printable login slips, and track WAEC/JAMB/NECO readiness immediately.
          </p>
        </div>

        <form
          onSubmit={handleRegisterInstitution}
          className="space-y-5 rounded-2xl border border-border bg-card p-6 shadow-sm"
        >
          {regError && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-600 dark:text-rose-400">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{regError}</span>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-foreground/85">
                Official Institution Name *
              </label>
              <input
                required
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                placeholder="e.g. Queens Academy, Lagos"
                className="mt-1 w-full rounded-xl border border-border px-3.5 py-2.5 text-sm text-foreground focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground/85">
                Short Code (for Join Codes)
              </label>
              <input
                maxLength={5}
                value={regShortCode}
                onChange={(e) => setRegShortCode(e.target.value.toUpperCase())}
                placeholder="e.g. QAC"
                className="mt-1 w-full rounded-xl border border-border px-3.5 py-2.5 font-mono text-sm uppercase text-foreground focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-foreground/85">
                Institution Type *
              </label>
              <select
                value={regType}
                onChange={(e) => setRegType(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border px-3 py-2.5 text-sm text-foreground"
              >
                <option value="">Select type</option>
                {INSTITUTION_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground/85">
                Your Role / Title *
              </label>
              <select
                value={regAdminTitle}
                onChange={(e) => setRegAdminTitle(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border px-3 py-2.5 text-sm text-foreground"
              >
                <option value="">Select title</option>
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
              <label className="block text-xs font-semibold text-foreground/85">Country</label>
              <select
                value={regCountry}
                onChange={(e) => setRegCountry(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border px-3 py-2.5 text-sm text-foreground"
              >
                <option value="">Select country</option>
                {COUNTRIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground/85">State / Region</label>
              {!regCountry || regCountry === "Nigeria" ? (
                <select
                  value={regState}
                  onChange={(e) => setRegState(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border px-3 py-2.5 text-sm text-foreground"
                >
                  <option value="">Select state</option>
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
                  className="mt-1 w-full rounded-xl border border-border px-3.5 py-2.5 text-sm text-foreground"
                />
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground/85">City / Town</label>
              <input
                value={regCity}
                onChange={(e) => setRegCity(e.target.value)}
                placeholder="e.g. Ikeja"
                className="mt-1 w-full rounded-xl border border-border px-3.5 py-2.5 text-sm text-foreground"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-foreground/85">Official Email</label>
              <input
                type="email"
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                placeholder="principal@school.edu.ng"
                className="mt-1 w-full rounded-xl border border-border px-3.5 py-2.5 text-sm text-foreground"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground/85">Official Phone</label>
              <input
                value={regPhone}
                onChange={(e) => setRegPhone(e.target.value)}
                placeholder="+234 800 000 0000"
                className="mt-1 w-full rounded-xl border border-border px-3.5 py-2.5 text-sm text-foreground"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground/85">
                Estimated Student Count
              </label>
              <input
                type="number"
                min={5}
                value={regEstStudents}
                onChange={(e) => setRegEstStudents(e.target.value)}
                placeholder="100"
                className="mt-1 w-full rounded-xl border border-border px-3.5 py-2.5 text-sm text-foreground"
              />
            </div>
          </div>

          {/* Optional First Class */}
          <div className="rounded-xl border border-border bg-muted/40 p-4 space-y-3">
            <div className="text-xs font-bold text-foreground">
              Create Your First Class Automatically (Optional)
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <input
                value={regInitialClass}
                onChange={(e) => setRegInitialClass(e.target.value)}
                placeholder="e.g. SS3 Science A"
                className="rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
              />
              <select
                value={regInitialLevel}
                onChange={(e) => setRegInitialLevel(e.target.value)}
                className="rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
              >
                <option value="">Select level</option>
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
                className="rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground disabled:opacity-50"
              >
                <option value="">Select stream</option>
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
            {registering ? "Launching School Workspace..." : "Launch School Workspace (Pilot Active)"}
          </button>
        </form>
      </div>
    );
  }

  if (loadingBundle || !bundle) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-2xl bg-card border border-border" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-card border border-border" />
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
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground/85 hover:bg-muted/40"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {inspectedClass
              ? `Back to ${inspectedClass.name}`
              : `Back to ${bundle.institution.name} Roster`}
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadInspectedDetail(inspectedStudent.uid)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground/85 hover:bg-muted/40"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingStudentSnap ? "animate-spin" : ""}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand/90"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Student Report
            </button>
          </div>
        </div>

        {/* Student Banner */}
        <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3.5">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-lg font-bold text-emerald-600 dark:text-emerald-300">
                {inspectedStudent.fullName.charAt(0).toUpperCase()}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-lg font-bold text-foreground">
                    {inspectedStudent.fullName}
                  </h1>
                  <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-300">
                    {inspectedStudent.className}
                    {inspectedStudent.stream ? ` · ${inspectedStudent.stream}` : ""}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      inspectedStudent.status === "paused"
                        ? "bg-brand-light text-brand"
                        : "bg-muted text-foreground/85"
                    }`}
                  >
                    {inspectedStudent.status === "paused" ? "Seat Paused" : "Active Seat"}
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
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
            <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-600 dark:text-emerald-300">
              {studentActionMsg}
            </div>
          )}
        </div>

        {/* 4 Student KPIs */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>CBT Exam Average</span>
              <Award className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-foreground">
              {loadingStudentSnap
                ? "…"
                : studentSnapshot?.avgExamScorePercent !== null &&
                    studentSnapshot?.avgExamScorePercent !== undefined
                  ? `${studentSnapshot.avgExamScorePercent}%`
                  : "—"}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {studentSnapshot?.completedExamsCount ?? inspectedStudent.completedExams} completed
              mocks
            </p>
          </div>

          <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Study Streak</span>
              <Flame className="h-4 w-4 text-brand" />
            </div>
            <div className="mt-2 text-2xl font-bold text-foreground">
              {loadingStudentSnap ? "…" : `${studentSnapshot?.currentStreak ?? 0} days`}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {studentSnapshot?.totalActivityPoints ?? 0} activity pts (14 wks)
            </p>
          </div>

          <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Syllabus Mastery</span>
              <BookOpen className="h-4 w-4 text-indigo-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-foreground">
              {loadingStudentSnap
                ? "…"
                : studentSnapshot?.syllabusMasteryPercent !== null &&
                    studentSnapshot?.syllabusMasteryPercent !== undefined
                  ? `${studentSnapshot.syllabusMasteryPercent}%`
                  : "—"}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {studentSnapshot?.syllabusesCount ?? 0} active syllabuses
            </p>
          </div>

          <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>AI Credits</span>
              <Coins className="h-4 w-4 text-brand" />
            </div>
            <div className="mt-2 text-2xl font-bold text-foreground">
              {inspectedStudent.aiCredits}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              School pool: {bundle.institution.creditPool} credits
            </p>
          </div>
        </div>

        {/* Heatmap + Subject Breakdown */}
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="rounded-2xl border border-border bg-card p-5 shadow-sm lg:col-span-2">
            <h3 className="text-sm font-bold text-foreground">14-Week Study Consistency</h3>
            <p className="text-xs text-muted-foreground">Live study tasks and CBT exam attempts.</p>
            {loadingStudentSnap || !studentSnapshot ? (
              <div className="mt-4 h-28 animate-pulse rounded-xl bg-muted" />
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

          <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <h3 className="text-sm font-bold text-foreground">Subject Performance</h3>
            {loadingStudentSnap ? (
              <div className="mt-4 h-28 animate-pulse rounded-xl bg-muted" />
            ) : studentSnapshot && studentSnapshot.subjectPerformance.length > 0 ? (
              <div className="mt-4 space-y-3">
                {studentSnapshot.subjectPerformance.slice(0, 6).map((item) => (
                  <div key={item.subject}>
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-foreground">{item.subject}</span>
                      <span className="text-muted-foreground">{item.avgPercent}%</span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
                      <div
                        className={`h-full rounded-full ${
                          item.avgPercent < 50
                            ? "bg-rose-500"
                            : item.avgPercent < 70
                              ? "bg-brand"
                              : "bg-emerald-600"
                        }`}
                        style={{ width: `${Math.min(100, item.avgPercent)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-4 rounded-xl bg-muted/40 p-4 text-center text-xs text-muted-foreground">
                No completed CBT subjects yet.
              </p>
            )}
          </div>
        </div>

        {/* Student Strengths & Weaknesses + 1-Click Set Individual Exam */}
        <div className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-foreground">
                Verified Strengths &amp; Priority Weaknesses
              </h3>
              <p className="text-xs text-muted-foreground">
                Captured automatically from {inspectedStudent.fullName}&apos;s Exam Prep &amp; AI
                Tutor sessions.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const sub =
                  studentSW?.weaknesses[0]?.subject ||
                  inspectedStudent.currentSubjects[0] ||
                  "Mathematics";
                const title = `${inspectedStudent.fullName} — Targeted Practice Exam`;
                setPreselectExamTarget({
                  uid: inspectedStudent.uid,
                  subject: sub,
                  title,
                });
                setInspectedStudentUid(null);
                router.push(
                  `/institution/assignments?studentUid=${encodeURIComponent(inspectedStudent.uid)}&subject=${encodeURIComponent(sub)}&title=${encodeURIComponent(title)}`
                );
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800 print:hidden"
            >
              <Send className="h-3.5 w-3.5" /> Set Exam for {inspectedStudent.fullName.split(" ")[0]}
            </button>
          </div>

          {studentSW && (
            <AdaptiveRootCauseSummary
              studentName={inspectedStudent.fullName}
              weaknesses={studentSW.weaknesses}
              strengths={studentSW.strengths}
            />
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 space-y-2">
              <p className="text-xs font-bold text-emerald-600 dark:text-emerald-300">
                Strengths ({studentSW?.strengths.length ?? 0})
              </p>
              {!studentSW || studentSW.strengths.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No verified strength topics yet (75%+ accuracy).
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {studentSW.strengths.slice(0, 10).map((s) => (
                    <span
                      key={s.id}
                      className="rounded-lg border border-emerald-500/30 bg-card px-2.5 py-1 text-xs font-semibold text-emerald-600 dark:text-emerald-300"
                    >
                      {s.subject}: {s.topic}
                      {typeof s.scorePercent === "number" ? ` (${s.scorePercent}%)` : ""}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 space-y-2">
              <p className="text-xs font-bold text-rose-600 dark:text-rose-300">
                Weaknesses / Gaps ({studentSW?.weaknesses.length ?? 0})
              </p>
              {!studentSW || studentSW.weaknesses.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No weak topics flagged yet.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {studentSW.weaknesses.slice(0, 6).map((w) => (
                    <div
                      key={w.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-rose-500/30/70 bg-card px-2.5 py-1.5 text-xs"
                    >
                      <span className="truncate font-semibold text-foreground">
                        {w.subject} · {w.topic}
                        {typeof w.scorePercent === "number" ? ` (${w.scorePercent}%)` : ""}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const title = `${w.subject}: ${w.topic} Remediation`;
                          setPreselectExamTarget({
                            uid: inspectedStudent.uid,
                            subject: w.subject,
                            title,
                          });
                          setInspectedStudentUid(null);
                          router.push(
                            `/institution/assignments?studentUid=${encodeURIComponent(inspectedStudent.uid)}&subject=${encodeURIComponent(w.subject)}&title=${encodeURIComponent(title)}`
                          );
                        }}
                        className="shrink-0 rounded-md bg-brand-light px-2 py-0.5 text-xs font-bold text-brand hover:bg-brand hover:text-white print:hidden"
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
          <div className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-sm print:hidden">
            <h3 className="text-sm font-bold text-foreground">
              Student Lifecycle &amp; Credit Controls
            </h3>

            {/* Move Class */}
            <div>
              <label className="block text-xs font-semibold text-foreground/85">
                Assigned Class (Promote / Reassign)
              </label>
              <select
                disabled={updatingMember}
                value={inspectedStudent.classId}
                onChange={(e) => void handleMoveStudentClass(inspectedStudent, e.target.value)}
                className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-sm text-foreground"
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
            <div className="rounded-xl border border-border bg-muted/40 p-3.5 space-y-2.5">
              <div className="text-xs font-semibold text-foreground">
                Allocate AI Credits from School Pool ({bundle.institution.creditPool} left)
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={5000}
                  value={creditGrantAmt}
                  onChange={(e) => setCreditGrantAmt(Number(e.target.value))}
                  className="w-24 rounded-lg border border-border bg-card px-2.5 py-1.5 text-sm font-semibold"
                />
                <button
                  type="button"
                  disabled={grantingCredits || creditGrantAmt <= 0}
                  onClick={() => void handleAllocateCredits(inspectedStudent)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand disabled:opacity-50"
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
              <span className="text-xs text-muted-foreground">
                Seat Status: <strong className="capitalize">{inspectedStudent.status}</strong>
              </span>
              <button
                type="button"
                disabled={updatingMember}
                onClick={() => void handleToggleSeatStatus(inspectedStudent)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3.5 py-2 text-xs font-semibold text-foreground/85 hover:bg-muted/40"
              >
                {inspectedStudent.status === "paused" ? (
                  <>
                    <PlayCircle className="h-3.5 w-3.5 text-emerald-600" /> Resume Seat
                  </>
                ) : (
                  <>
                    <PauseCircle className="h-3.5 w-3.5 text-brand" /> Pause Seat
                  </>
                )}
              </button>
              {inspectedStudent.isManagedAccount && (
                <button
                  type="button"
                  disabled={resettingStudentPin}
                  onClick={async () => {
                    setResettingStudentPin(true);
                    setResetStudentPinVal(null);
                    try {
                      const res = await resetSchoolStudentPassword(
                        bundle.institution.id,
                        inspectedStudent.uid
                      );
                      setResetStudentPinVal(res.newPassword);
                      setStudentActionMsg(`New login PIN generated for ${inspectedStudent.fullName}.`);
                    } catch (err) {
                      setStudentActionMsg(
                        err instanceof Error ? err.message : "Could not reset student PIN."
                      );
                    } finally {
                      setResettingStudentPin(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3 py-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-300 hover:bg-indigo-500/15"
                >
                  {resettingStudentPin ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  Reset Login PIN
                </button>
              )}
              {resetStudentPinVal && (
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/15 px-2.5 py-1 font-mono text-xs font-bold text-emerald-600 dark:text-emerald-300">
                  PIN: {resetStudentPinVal}
                </span>
              )}
            </div>
          </div>

          {/* Recent CBT Sessions */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <h3 className="text-sm font-bold text-foreground">Recent CBT Exam Sessions</h3>
            <div className="mt-3 space-y-2.5">
              {studentSnapshot && studentSnapshot.recentExams.length > 0 ? (
                studentSnapshot.recentExams.map((ex) => (
                  <div
                    key={ex.id}
                    className="flex items-center justify-between rounded-xl border border-border/60 bg-muted/40 p-3 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-foreground">{ex.subject}</div>
                      <div className="text-muted-foreground">
                        {ex.examType} · {ex.dateLabel}
                      </div>
                    </div>
                    <div className="font-bold text-emerald-700">
                      {ex.percent !== undefined ? `${ex.percent}% (${ex.score}/${ex.total})` : ex.status}
                    </div>
                  </div>
                ))
              ) : (
                <p className="rounded-xl bg-muted/40 p-5 text-center text-xs text-muted-foreground">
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

  const allClassSubjects = Array.from(
    new Set(bundle.classes.flatMap((c) => c.subjects || []))
  ).sort((a, b) => a.localeCompare(b));

  const pageHeading =
    activeTab === "overview"
      ? bundle.institution.name
      : activeTab === "curriculum"
        ? "Curriculum Management"
        : activeTab === "assignments"
          ? "Exams & Assessments"
          : activeTab === "students"
            ? "Students Roster"
            : inspectedClass
              ? inspectedClass.name
              : "Classes & Subjects";

  return (
    <div className="space-y-6">
      {/* Contextual Page Header (hidden inside Class Profile drill-down so the Class Profile Banner stays clean) */}
      {!(activeTab === "classes" && inspectedClass) && (
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          {activeTab === "overview" && (
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-300">
                <Building2 className="h-3.5 w-3.5" />
                {bundle.institution.institutionType}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  bundle.institution.verificationStatus === "verified"
                    ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                    : "bg-brand-light text-brand"
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {bundle.institution.verificationStatus === "verified"
                  ? "Verified Institution"
                  : `Pilot Active (${bundle.students.length}/${bundle.institution.seatLimit} seats)`}
              </span>
            </div>
          )}
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{pageHeading}</h1>
          {activeTab === "overview" && (
            <p className="mt-0.5 text-sm text-muted-foreground">
              {[bundle.institution.city, bundle.institution.state, bundle.institution.country]
                .filter(Boolean)
                .join(", ")}{" "}
              · Code: <span className="font-mono font-semibold">{bundle.institution.shortCode}</span>
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {activeTab === "overview" && (
            <div className="inline-flex items-center gap-1.5 rounded-xl border border-brand/30 bg-brand-light px-3 py-2 text-xs font-bold text-brand">
              <Coins className="h-4 w-4 text-brand" />
              {bundle.institution.creditPool} Pool Credits
            </div>
          )}
          {(activeTab === "overview" || (activeTab === "classes" && !inspectedClass)) && (
            <>
              <button
                type="button"
                onClick={() => {
                  setStaffInviteErr(null);
                  setStaffInviteResult(null);
                  setShowStaffModal(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-muted"
              >
                <Users className="h-4 w-4" />
                Invite Staff
              </button>
              <button
                type="button"
                onClick={() => {
                  setClassModalErr(null);
                  setShowClassModal(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
              >
                <Plus className="h-4 w-4" />
                New Class
              </button>
            </>
          )}
          {(activeTab === "overview" || activeTab === "students") && (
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
          )}
        </div>
      </div>
      )}

      {loadError && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-600 dark:text-rose-400">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {/* Class Filter Bar (Overview & Students only) */}
      {(activeTab === "overview" || activeTab === "students") && (
        <div className="flex items-center gap-2 overflow-x-auto rounded-2xl border border-border bg-card p-2 shadow-sm print:hidden">
          <button
            type="button"
            onClick={() => setSelectedClassId("all")}
            className={`flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              selectedClassId === "all"
                ? "bg-brand text-white"
                : "text-foreground/85 hover:bg-muted"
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
                    : "border border-border bg-muted/40 text-foreground/85 hover:bg-muted"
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
                    className={`ml-1 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-xs ${
                      active
                        ? "bg-white/20 text-white hover:bg-white/30"
                        : "bg-card text-muted-foreground hover:bg-muted"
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
      )}

      {/* 4 Live KPI Cards (Dashboard Overview ONLY so standalone pages stay uncluttered) */}
      {activeTab === "overview" && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Enrolled Students</span>
              <Users className="h-4 w-4 text-emerald-700" />
            </div>
            <div className="mt-2 text-2xl font-bold text-foreground">
              {filteredStudents.length}
              <span className="ml-1 text-xs font-normal text-muted-foreground">
                / {bundle.institution.seatLimit} seats
              </span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-emerald-600" style={{ width: `${seatPct}%` }} />
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Cohort CBT Average</span>
              <BarChart3 className="h-4 w-4 text-indigo-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-foreground">
              {bundle.cohortAvgPercent !== null ? `${bundle.cohortAvgPercent}%` : "—"}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {bundle.totalExamsCompleted} completed exams
            </p>
          </div>

          <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>At-Risk Early Warnings</span>
              <AlertTriangle className="h-4 w-4 text-brand" />
            </div>
            <div className="mt-2 text-2xl font-bold text-foreground">{atRiskStudents.length}</div>
            <p className="mt-1 text-xs text-muted-foreground">Needs teacher follow-up</p>
          </div>

          <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Active Study Targets</span>
              <ClipboardList className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-foreground">
              {bundle.assignments.length}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {bundle.classes.length} classes · {allClassSubjects.length} subjects
            </p>
          </div>
        </div>
      )}

      {/* Standalone Page Section Banner + Score CSV Action */}
      {(activeTab === "overview" || activeTab === "students") && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3 print:hidden">
          <div className="text-xs font-bold text-muted-foreground">
            {activeTab === "overview"
              ? "School Readiness & Analytics Reports"
              : `Students Roster (${filteredStudents.length})`}
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredStudents.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground/85 hover:bg-muted/40 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Export Score Sheet (CSV)
          </button>
        </div>
      )}

      {/* ==================== TAB 1.5: CURRICULUM MANAGEMENT STUDIO ==================== */}
      {activeTab === "curriculum" && firebaseUser && (
        <CurriculumManagementStudio
          mode="institution"
          actorUid={firebaseUser.uid}
          actorName={profile?.fullName || bundle.institution.adminName || "School Staff"}
          institutionId={bundle.institution.id}
          classes={bundle.classes.map((c) => ({
            id: c.id,
            name: c.name,
            level: c.level,
            subjects: c.subjects,
          }))}
          students={bundle.students.map((s) => ({
            uid: s.uid,
            fullName: s.fullName,
            level: s.educationLevel,
            classId: s.classId,
            className: s.className,
            subjects: s.currentSubjects,
          }))}
          schoolSubjects={bundle.institution.subjects}
          onRefreshParent={() => void loadBundle(bundle.institution.id)}
        />
      )}

      {/* ==================== TAB 1: COHORT READINESS OVERVIEW ==================== */}
      {activeTab === "overview" && (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Subject Readiness Matrix */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <h2 className="text-sm font-bold text-foreground">
              Subject Readiness Matrix (Class Weaknesses First)
            </h2>
            <p className="text-xs text-muted-foreground">
              Live accuracy aggregated across all enrolled students&apos; CBT exams.
            </p>

            {bundle.subjectMatrix.length > 0 ? (
              <div className="mt-4 space-y-3.5">
                {bundle.subjectMatrix.map((row) => (
                  <div key={row.subject}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-foreground">{row.subject}</span>
                      <span className="text-muted-foreground">
                        <strong>{row.avgPercent}%</strong> · {row.attempts} attempts ({row.studentsTested}{" "}
                        student{row.studentsTested === 1 ? "" : "s"})
                      </span>
                    </div>
                    <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-muted">
                      <div
                        className={`h-full rounded-full ${
                          row.avgPercent < 50
                            ? "bg-rose-500"
                            : row.avgPercent < 70
                              ? "bg-brand"
                              : "bg-emerald-600"
                        }`}
                        style={{ width: `${Math.min(100, row.avgPercent)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-4 rounded-xl bg-muted/40 p-6 text-center text-xs text-muted-foreground">
                No completed CBT mocks recorded yet. Enroll students or broadcast a mock under{" "}
                <strong>CBT Mocks &amp; Assignments</strong> to populate live cohort analytics.
              </div>
            )}
          </div>

          {/* At-Risk Early Warning Queue */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-sm font-bold text-foreground">
              <AlertTriangle className="h-4 w-4 text-brand" />
              At-Risk Early Warning Radar
            </h2>
            <p className="text-xs text-muted-foreground">
              Students who need teacher intervention, revision drills, or reminders.
            </p>

            {atRiskStudents.length > 0 ? (
              <div className="mt-4 space-y-2.5">
                {atRiskStudents.slice(0, 8).map((st) => (
                  <div
                    key={st.uid}
                    className="flex items-center justify-between gap-3 rounded-xl border border-brand/30/70 bg-brand-light p-3"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-foreground">
                        {st.fullName}
                      </div>
                      <div className="text-xs text-brand">
                        {st.className} · {st.atRiskReason}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setInspectedStudentUid(st.uid)}
                      className="shrink-0 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      Inspect
                    </button>
                  </div>
                ))}
              </div>
            ) : bundle.students.length === 0 ? (
              <div className="mt-4 rounded-xl bg-muted/40 p-6 text-center text-xs text-muted-foreground">
                No students enrolled yet. Click <strong>Enroll Students</strong> to add students
                individually, by CSV, or via Class Join Code.
              </div>
            ) : (
              <div className="mt-4 rounded-xl bg-emerald-500/10 p-6 text-center text-xs font-semibold text-emerald-600 dark:text-emerald-300">
                All active students in this view are currently on track!
              </div>
            )}
          </div>

          {bundle.institution?.id && (
            <SchoolHonorRollPanel
              institutionId={bundle.institution.id}
              institutionName={bundle.institution.name || "Institution"}
            />
          )}
        </div>
      )}

      {/* ==================== TAB 2: STUDENTS ROSTER ==================== */}
      {activeTab === "students" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-full min-w-0 flex-1 sm:min-w-[240px]">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="Search student by name, email, or class..."
                className="w-full rounded-xl border border-border bg-card py-2.5 pl-10 pr-4 text-sm text-foreground focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>

          {filteredStudents.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center">
              <Users className="mx-auto h-10 w-10 text-slate-300" />
              <h3 className="mt-3 text-sm font-bold text-foreground">No students found</h3>
              <p className="mt-1 text-xs text-muted-foreground">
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
            <div className="overflow-x-auto rounded-2xl border border-border bg-card shadow-sm">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-muted/40 text-xs font-semibold uppercase text-muted-foreground">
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
                <tbody className="divide-y divide-border/60">
                  {filteredStudents.map((st) => (
                    <tr key={st.uid} className="hover:bg-muted/40">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-foreground">{st.fullName}</div>
                        <div className="text-xs text-muted-foreground">{st.email}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-medium text-foreground">{st.className}</span>
                        {st.stream && (
                          <span className="ml-1.5 rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                            {st.stream}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {st.careerPathChoice || st.specialization ? (
                          <span className="font-medium text-foreground">
                            {st.careerPathChoice || st.specialization}
                          </span>
                        ) : (
                          <span className="text-brand">Undecided</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {st.avgExamPercent !== null ? (
                          <span
                            className={`font-bold ${
                              st.avgExamPercent >= 70
                                ? "text-emerald-700"
                                : st.avgExamPercent >= 50
                                  ? "text-brand"
                                  : "text-rose-600"
                            }`}
                          >
                            {st.avgExamPercent}% ({st.completedExams})
                          </span>
                        ) : (
                          <span className="text-muted-foreground">No mocks</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-semibold text-foreground">{st.aiCredits}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                            st.status === "paused"
                              ? "bg-brand-light text-brand"
                              : st.isAtRisk
                                ? "bg-rose-500/10 text-rose-600 dark:text-rose-400"
                                : "bg-emerald-500/10 text-emerald-700"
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
                          className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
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

      {/* ==================== TAB 3: EXAMS & ASSESSMENTS STUDIO (MODAL-DRIVEN) ==================== */}
      {activeTab === "assignments" && firebaseUser && (
        <div className="space-y-6">
          <ExamManagementStudio
            mode="institution"
            actorUid={firebaseUser.uid}
            institutionId={bundle.institution.id}
            classes={bundle.classes.map((c) => ({
              id: c.id,
              name: c.name,
              level: c.level,
              subjects: c.subjects,
            }))}
            students={bundle.students.map((s) => ({
              uid: s.uid,
              fullName: s.fullName,
              level: s.educationLevel,
              classId: s.classId,
              className: s.className,
              subjects: s.currentSubjects,
            }))}
            schoolSubjects={bundle.institution.subjects}
            extraHeaderActions={
              <button
                type="button"
                onClick={() => {
                  setAssignNotice(null);
                  setShowStudyTargetModal(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-muted"
              >
                <Send className="h-3.5 w-3.5" />
                Study Target
              </button>
            }
            onRefreshParent={() => void loadBundle(bundle.institution.id)}
          />

          {/* Published Study Targets Summary Card (Read-only list, creation in modal!) */}
          {bundle.assignments.length > 0 && (
            <div className="rounded-2xl border border-border bg-card p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-foreground">
                  Study Targets ({bundle.assignments.length})
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setAssignNotice(null);
                    setShowStudyTargetModal(true);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Study Target
                </button>
              </div>
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                {bundle.assignments.map((a) => (
                  <div
                    key={a.id}
                    className="rounded-xl border border-border bg-background p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-foreground">{a.title}</span>
                      <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-300">
                        {a.completedCount ?? 0}/{a.targetCount} done
                      </span>
                    </div>
                    <p className="mt-1 text-muted-foreground">
                      {a.className} · {a.examType}
                      {a.subject ? ` (${a.subject})` : ""} · {a.questionCount} Qs · Due{" "}
                      {a.dueDateLabel}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 4: CLASSES & CLASS PROFILE (SUBJECTS INSIDE CLASS) ==================== */}
      {activeTab === "classes" && (
        inspectedClass ? (
          /* -------------------- CLASS PROFILE DRILL-DOWN -------------------- */
          (() => {
            const allInClass = bundle.students.filter((s) => s.classId === inspectedClass.id);
            const scoredInClass = allInClass.filter((s) => s.avgExamPercent !== null);
            const classAvg =
              scoredInClass.length > 0
                ? Math.round(
                    scoredInClass.reduce((acc, s) => acc + (s.avgExamPercent || 0), 0) /
                      scoredInClass.length
                  )
                : null;
            const classAtRisk = allInClass.filter((s) => s.isAtRisk && s.status === "active").length;
            const suggestedForLevel = isSeniorSecondary(inspectedClass.level)
              ? STREAM_SUBJECT_SUGGESTIONS[inspectedClass.stream || "Science"] ||
                STREAM_SUBJECT_SUGGESTIONS.Science
              : STREAM_SUBJECT_SUGGESTIONS.Junior || [
                  "Mathematics",
                  "English Language",
                  "Basic Science",
                  "Basic Technology",
                  "Civic Education",
                  "Social Studies",
                  "Business Studies",
                  "Computer Studies",
                ];

            return (
              <div className="space-y-6">
                {/* Back & Primary Actions */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setInspectedClassId(null);
                      setSubjectNotice(null);
                      setClassStudentSearch("");
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-muted"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Back to Classes
                  </button>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingSubjectOldName(null);
                        setNewSubjectInput("");
                        setSubjectNotice(null);
                        setShowSubjectModal(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-muted"
                    >
                      <BookOpen className="h-3.5 w-3.5 text-primary" />
                      Add Subject
                    </button>
                    {otherClassStudents.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setExistingStudentSearch("");
                          setShowAssignExistingModal(true);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-muted"
                      >
                        <Users className="h-3.5 w-3.5" />
                        Add Existing Student
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        handleEnrollClassChange(inspectedClass.id);
                        setEnrollErr(null);
                        setProvisionedSlips([]);
                        setShowEnrollModal(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Enroll Student to Class
                    </button>
                  </div>
                </div>

                {/* Class Profile Banner */}
                <div className="rounded-2xl border border-border bg-card p-5">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-xl font-bold text-foreground">{inspectedClass.name}</h2>
                        <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
                          {inspectedClass.level}
                          {inspectedClass.stream ? ` · ${inspectedClass.stream}` : ""}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Class Teacher: <strong className="text-foreground">{inspectedClass.teacherName || "Staff"}</strong>
                      </p>
                    </div>

                    {inspectedClass.joinCode && (
                      <div className="flex items-center gap-3 rounded-xl border border-border bg-background px-3.5 py-2">
                        <div>
                          <div className="text-xs font-semibold uppercase text-muted-foreground">
                            Class Join Code
                          </div>
                          <div className="font-mono text-sm font-bold text-foreground">
                            {inspectedClass.joinCode}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyText(`profile-${inspectedClass.id}`, inspectedClass.joinCode)}
                          className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-semibold text-foreground hover:bg-muted"
                        >
                          {copiedKey === `profile-${inspectedClass.id}` ? (
                            <Check className="h-3.5 w-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          Copy
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Class KPIs */}
                <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                  <div className="rounded-2xl border border-border bg-card p-4">
                    <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                      <span>Class Students</span>
                      <Users className="h-4 w-4 text-emerald-600" />
                    </div>
                    <div className="mt-2 text-2xl font-bold text-foreground">{allInClass.length}</div>
                  </div>
                  <div className="rounded-2xl border border-border bg-card p-4">
                    <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                      <span>Class Subjects</span>
                      <BookOpen className="h-4 w-4 text-primary" />
                    </div>
                    <div className="mt-2 text-2xl font-bold text-foreground">
                      {inspectedClass.subjects.length}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-border bg-card p-4">
                    <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                      <span>Class CBT Average</span>
                      <BarChart3 className="h-4 w-4 text-indigo-500" />
                    </div>
                    <div className="mt-2 text-2xl font-bold text-foreground">
                      {classAvg !== null ? `${classAvg}%` : "—"}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-border bg-card p-4">
                    <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                      <span>Needs Focus</span>
                      <AlertTriangle className="h-4 w-4 text-brand" />
                    </div>
                    <div className="mt-2 text-2xl font-bold text-foreground">{classAtRisk}</div>
                  </div>
                </div>

                {/* Class Subjects Management Card */}
                <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-foreground">
                        Subjects in {inspectedClass.name} ({inspectedClass.subjects.length})
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Subjects added here are available when building curriculums and exams for this class.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {inspectedClass.subjects.length === 0 && (
                        <button
                          type="button"
                          disabled={savingSubjects}
                          onClick={() =>
                            void handleSaveClassSubjects(
                              inspectedClass.id,
                              suggestedForLevel,
                              `Loaded default ${inspectedClass.level} subjects.`
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-50"
                        >
                          <Compass className="h-3.5 w-3.5 text-primary" />
                          Load {inspectedClass.level} Subjects
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSubjectOldName(null);
                          setNewSubjectInput("");
                          setSubjectNotice(null);
                          setShowSubjectModal(true);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Subject
                      </button>
                    </div>
                  </div>

                  {subjectNotice && (
                    <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      <span>{subjectNotice}</span>
                      <button type="button" onClick={() => setSubjectNotice(null)}>
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  {inspectedClass.subjects.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border bg-background p-6 text-center text-xs text-muted-foreground">
                      No subjects added to {inspectedClass.name} yet. Click <strong>Add Subject</strong> to build this class&apos;s subject list.
                    </div>
                  ) : (
                    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                      {inspectedClass.subjects.map((sub) => (
                        <div
                          key={sub}
                          className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background px-3.5 py-2.5 text-xs font-semibold text-foreground"
                        >
                          <span className="flex items-center gap-2 truncate">
                            <BookOpen className="h-3.5 w-3.5 shrink-0 text-primary" />
                            <span className="truncate">{sub}</span>
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={savingSubjects}
                              onClick={() => {
                                setEditingSubjectOldName(sub);
                                setNewSubjectInput(sub);
                                setShowSubjectModal(true);
                              }}
                              className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                              title={`Rename ${sub}`}
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={savingSubjects}
                              onClick={() =>
                                void handleSaveClassSubjects(
                                  inspectedClass.id,
                                  inspectedClass.subjects.filter((s) => s !== sub),
                                  `Removed "${sub}" from ${inspectedClass.name}.`
                                )
                              }
                              className="rounded-lg p-1 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-500"
                              title={`Remove ${sub}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Students in Class Section */}
                <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-foreground">
                        Students in {inspectedClass.name} ({allInClass.length})
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Click any student to open their full academic performance dashboard.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {allInClass.length > 0 && (
                        <div className="relative w-full min-w-0 sm:w-auto sm:min-w-[200px]">
                          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                          <input
                            value={classStudentSearch}
                            onChange={(e) => setClassStudentSearch(e.target.value)}
                            placeholder="Search students..."
                            className="w-full rounded-xl border border-border bg-background py-1.5 pl-8 pr-3 text-xs text-foreground focus:outline-none focus:border-primary"
                          />
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          handleEnrollClassChange(inspectedClass.id);
                          setEnrollErr(null);
                          setProvisionedSlips([]);
                          setShowEnrollModal(true);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        Add Student
                      </button>
                    </div>
                  </div>

                  {inspectedClassStudents.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border bg-background p-8 text-center">
                      <Users className="mx-auto h-8 w-8 text-muted-foreground/50" />
                      <p className="mt-2 text-xs font-semibold text-foreground">
                        {allInClass.length === 0
                          ? `No students enrolled in ${inspectedClass.name} yet`
                          : "No matching students found"}
                      </p>
                      <div className="mt-4 flex flex-wrap justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            handleEnrollClassChange(inspectedClass.id);
                            setEnrollErr(null);
                            setProvisionedSlips([]);
                            setShowEnrollModal(true);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                        >
                          <UserPlus className="h-3.5 w-3.5" />
                          Enroll Student
                        </button>
                        {otherClassStudents.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setExistingStudentSearch("");
                              setShowAssignExistingModal(true);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted"
                          >
                            <Users className="h-3.5 w-3.5" />
                            Move Existing Student
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="overflow-hidden rounded-xl border border-border">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-border bg-muted/40 text-xs font-semibold uppercase text-muted-foreground">
                            <tr>
                              <th className="px-4 py-2.5">Student</th>
                              <th className="px-4 py-2.5">CBT Avg</th>
                              <th className="px-4 py-2.5">Mocks</th>
                              <th className="px-4 py-2.5">AI Credits</th>
                              <th className="px-4 py-2.5">Status</th>
                              <th className="px-4 py-2.5 text-right">Dashboard</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border bg-card">
                            {inspectedClassStudents.map((st) => (
                              <tr
                                key={st.uid}
                                onClick={() => setInspectedStudentUid(st.uid)}
                                className="cursor-pointer transition hover:bg-muted/40"
                              >
                                <td className="px-4 py-3">
                                  <div className="font-semibold text-foreground">{st.fullName}</div>
                                  <div className="text-xs text-muted-foreground">{st.email}</div>
                                </td>
                                <td className="px-4 py-3 font-bold">
                                  {st.avgExamPercent !== null ? (
                                    <span
                                      className={
                                        st.avgExamPercent >= 70
                                          ? "text-emerald-600 dark:text-emerald-400"
                                          : st.avgExamPercent >= 50
                                            ? "text-brand"
                                            : "text-rose-500"
                                      }
                                    >
                                      {st.avgExamPercent}%
                                    </span>
                                  ) : (
                                    <span className="text-muted-foreground">—</span>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-muted-foreground">{st.completedExams}</td>
                                <td className="px-4 py-3 font-semibold text-foreground">{st.aiCredits}</td>
                                <td className="px-4 py-3">
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                                      st.status === "paused"
                                        ? "bg-brand-light text-brand"
                                        : st.isAtRisk
                                          ? "bg-rose-500/10 text-rose-600 dark:text-rose-400"
                                          : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-300"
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
                                  <span className="inline-flex items-center gap-1 rounded-lg bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
                                    View Performance
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })()
        ) : (
          /* -------------------- CLASSES CARDS LIST VIEW -------------------- */
          <div className="space-y-6">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-foreground">
                  Classes &amp; Arms ({bundle.classes.length})
                </h2>
                <span className="text-xs text-muted-foreground">
                  Click any class card to manage subjects and students
                </span>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {bundle.classes.map((cls) => {
                  const count = bundle.students.filter((s) => s.classId === cls.id).length;
                  return (
                    <div
                      key={cls.id}
                      onClick={() => {
                        setInspectedClassId(cls.id);
                        setSubjectNotice(null);
                        setClassStudentSearch("");
                      }}
                      className="group flex cursor-pointer flex-col justify-between rounded-2xl border border-border bg-card p-5 transition hover:border-primary/50 hover:shadow-md"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-base font-bold text-foreground group-hover:text-primary">
                              {cls.name}
                            </h3>
                            <p className="text-xs text-muted-foreground">
                              {cls.level}
                              {cls.stream ? ` · ${cls.stream}` : ""} · Teacher: {cls.teacherName || "Staff"}
                            </p>
                          </div>
                          <span className="shrink-0 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-bold text-emerald-600 dark:text-emerald-300">
                            {count} student{count === 1 ? "" : "s"}
                          </span>
                        </div>

                        <div className="mt-3 flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                            <BookOpen className="h-3 w-3" />
                            {cls.subjects.length} subject{cls.subjects.length === 1 ? "" : "s"}
                          </span>
                          {cls.subjects.slice(0, 4).map((s) => (
                            <span
                              key={s}
                              className="rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground"
                            >
                              {s}
                            </span>
                          ))}
                          {cls.subjects.length > 4 && (
                            <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                              +{cls.subjects.length - 4}
                            </span>
                          )}
                        </div>

                        {cls.joinCode && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="mt-4 flex items-center justify-between rounded-xl border border-border bg-muted/40 px-3 py-2"
                          >
                            <div>
                              <div className="text-xs uppercase text-muted-foreground">Class Join Code</div>
                              <div className="font-mono text-sm font-bold text-foreground">
                                {cls.joinCode}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => copyText(`card-${cls.id}`, cls.joinCode)}
                              className="inline-flex items-center gap-1 rounded-lg bg-card px-2.5 py-1 text-xs font-semibold text-foreground/85 hover:bg-muted"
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

                      <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-xs font-semibold text-primary">
                        <span>Open Class Profile</span>
                        <span>Manage Students &amp; Subjects →</span>
                      </div>
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={() => {
                    setClassModalErr(null);
                    setShowClassModal(true);
                  }}
                  className="flex min-h-[190px] flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card p-6 text-muted-foreground transition hover:border-primary hover:text-primary"
                >
                  <Plus className="h-7 w-7" />
                  <span className="mt-2 text-sm font-semibold">Create New Class</span>
                </button>
              </div>
            </div>

            {/* Staff & Teachers Roster Card */}
            <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-foreground">
                  Teachers &amp; Staff ({bundle.staff.length})
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setStaffInviteErr(null);
                    setStaffInviteResult(null);
                    setShowStaffModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-bold text-white"
                >
                  <UserPlus className="h-3.5 w-3.5" /> Invite Staff
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {bundle.staff.map((st) => (
                  <div
                    key={st.uid}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background p-3.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-bold text-foreground">{st.fullName}</p>
                      <p className="truncate text-xs text-muted-foreground">{st.email}</p>
                      <p className="mt-0.5 text-xs font-semibold uppercase text-brand">
                        {st.role.replace("_", " ")} {st.className ? `· ${st.className}` : ""}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )
      )}

      {/* ==================== ADD / EDIT CLASS SUBJECT MODAL ==================== */}
      {showSubjectModal && inspectedClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-foreground">
                {editingSubjectOldName
                  ? `Rename Subject — ${inspectedClass.name}`
                  : `Add Subject to ${inspectedClass.name}`}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setShowSubjectModal(false);
                  setEditingSubjectOldName(null);
                }}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (editingSubjectOldName) {
                  const trimmed = newSubjectInput.trim();
                  if (!trimmed) return;
                  const next = inspectedClass.subjects.map((s) =>
                    s === editingSubjectOldName ? trimmed : s
                  );
                  await handleSaveClassSubjects(
                    inspectedClass.id,
                    next,
                    `Renamed "${editingSubjectOldName}" to "${trimmed}".`
                  );
                } else {
                  const items = newSubjectInput
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean);
                  if (items.length === 0) return;
                  await handleSaveClassSubjects(
                    inspectedClass.id,
                    [...inspectedClass.subjects, ...items],
                    `Added ${items.join(", ")} to ${inspectedClass.name}.`
                  );
                }
                setNewSubjectInput("");
                setEditingSubjectOldName(null);
                setShowSubjectModal(false);
              }}
              className="space-y-4"
            >
              <div>
                <label className="block text-xs font-semibold text-foreground">
                  {editingSubjectOldName ? "Subject Name *" : "Subject Name(s) *"}
                </label>
                <input
                  required
                  value={newSubjectInput}
                  onChange={(e) => setNewSubjectInput(e.target.value)}
                  placeholder={
                    editingSubjectOldName
                      ? "Enter updated subject name"
                      : "e.g. Mathematics, Physics, Data Processing"
                  }
                  className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary"
                />
                {!editingSubjectOldName && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Separate multiple subjects with commas.
                  </p>
                )}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowSubjectModal(false);
                    setEditingSubjectOldName(null);
                  }}
                  className="rounded-xl border border-border px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingSubjects || !newSubjectInput.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  {savingSubjects && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {editingSubjectOldName ? "Save Name" : "Add to Class"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== ADD EXISTING STUDENT TO CLASS MODAL ==================== */}
      {showAssignExistingModal && inspectedClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
            <div className="flex items-center justify-between border-b border-border px-6 py-4">
              <div>
                <h2 className="text-base font-bold text-foreground">
                  Add Existing Student to {inspectedClass.name}
                </h2>
                <p className="text-xs text-muted-foreground">
                  Move an already enrolled school student into this class.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAssignExistingModal(false)}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="border-b border-border px-6 py-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={existingStudentSearch}
                  onChange={(e) => setExistingStudentSearch(e.target.value)}
                  placeholder="Search students by name or current class..."
                  className="w-full rounded-xl border border-border bg-background py-2 pl-9 pr-3 text-xs text-foreground focus:outline-none focus:border-primary"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-2">
              {otherClassStudents.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  All enrolled students are already in {inspectedClass.name}.
                </p>
              ) : (
                otherClassStudents.map((st) => (
                  <div
                    key={st.uid}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-foreground">{st.fullName}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        Current: {st.className} · {st.email}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={updatingMember}
                      onClick={async () => {
                        await handleMoveStudentClass(st, inspectedClass.id);
                      }}
                      className="shrink-0 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                    >
                      Add to Class
                    </button>
                  </div>
                ))
              )}
            </div>
            <div className="flex justify-end border-t border-border px-6 py-3">
              <button
                type="button"
                onClick={() => setShowAssignExistingModal(false)}
                className="rounded-xl border border-border px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== STUDY TARGET BROADCAST MODAL ==================== */}
      {showStudyTargetModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-foreground">Broadcast Study Target</h2>
              <button
                type="button"
                onClick={() => setShowStudyTargetModal(false)}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                await handleBroadcastAssignment(e);
                setShowStudyTargetModal(false);
              }}
              className="space-y-4"
            >
              <div>
                <label className="block text-xs font-semibold text-foreground">
                  Target Title *
                </label>
                <input
                  required
                  value={assignTitle}
                  onChange={(e) => setAssignTitle(e.target.value)}
                  placeholder="e.g. Week 4 JAMB Physics Practice (40 Questions)"
                  className="mt-1 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-foreground">Target Class</label>
                  <select
                    value={assignClassId}
                    onChange={(e) => setAssignClassId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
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
                  <label className="block text-xs font-semibold text-foreground">Exam Board</label>
                  <select
                    value={assignExamType}
                    onChange={(e) => setAssignExamType(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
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
                  <label className="block text-xs font-semibold text-foreground">Subject</label>
                  <input
                    list="school-target-subjects"
                    value={assignSubject}
                    onChange={(e) => setAssignSubject(e.target.value)}
                    placeholder="e.g. Physics"
                    className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                  />
                  <datalist id="school-target-subjects">
                    {allClassSubjects.map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-foreground">Questions</label>
                  <input
                    type="number"
                    min={5}
                    max={180}
                    value={assignCount}
                    onChange={(e) => setAssignCount(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-foreground">Due Date</label>
                  <input
                    type="date"
                    value={assignDueDate}
                    onChange={(e) => setAssignDueDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                  />
                </div>
              </div>

              {assignNotice && (
                <p className="text-xs font-semibold text-emerald-600">{assignNotice}</p>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowStudyTargetModal(false)}
                  className="rounded-xl border border-border px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={assigning || !assignTitle.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-5 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  {assigning ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  Broadcast Target
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== INVITE STAFF MODAL ==================== */}
      {showStaffModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl border bg-card p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Invite Teacher / School Staff</h2>
              <button
                type="button"
                onClick={() => setShowStaffModal(false)}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {staffInviteErr && (
              <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-500">
                {staffInviteErr}
              </p>
            )}

            {staffInviteResult ? (
              <div className="space-y-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs">
                <p className="font-bold text-emerald-500">
                  {staffInviteResult.fullName} added to your school staff.
                </p>
                <p>Login Email: <strong className="font-mono">{staffInviteResult.email}</strong></p>
                {staffInviteResult.generatedPassword ? (
                  <p>
                    Temporary Password:{" "}
                    <strong className="font-mono">{staffInviteResult.generatedPassword}</strong>
                  </p>
                ) : (
                  <p className="text-muted-foreground">
                    Linked to their existing Akeko+ account.
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => setShowStaffModal(false)}
                  className="w-full rounded-xl bg-brand py-2 font-bold text-white"
                >
                  Done
                </button>
              </div>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setStaffInviteErr(null);
                  setInvitingStaff(true);
                  try {
                    const res = await inviteSchoolStaff({
                      institutionId: bundle.institution.id,
                      fullName: staffName.trim(),
                      email: staffEmail.trim(),
                      role: staffRole,
                      classId: staffClassId || undefined,
                    });
                    setStaffInviteResult({
                      fullName: res.fullName,
                      email: res.email,
                      generatedPassword: res.generatedPassword,
                    });
                    setStaffName("");
                    setStaffEmail("");
                    await loadBundle(bundle.institution.id);
                  } catch (err) {
                    setStaffInviteErr(
                      err instanceof Error ? err.message : "Could not invite staff."
                    );
                  } finally {
                    setInvitingStaff(false);
                  }
                }}
                className="space-y-3 text-xs"
              >
                <div>
                  <label className="font-bold">Full Name *</label>
                  <input
                    required
                    value={staffName}
                    onChange={(e) => setStaffName(e.target.value)}
                    placeholder="e.g. Mr. Chinedu Okafor"
                    className="mt-1 w-full rounded-xl border bg-background px-3 py-2 focus:outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="font-bold">Work Email *</label>
                  <input
                    required
                    type="email"
                    value={staffEmail}
                    onChange={(e) => setStaffEmail(e.target.value)}
                    placeholder="teacher@school.edu.ng"
                    className="mt-1 w-full rounded-xl border bg-background px-3 py-2 focus:outline-none focus:border-brand"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="font-bold">Role</label>
                    <select
                      value={staffRole}
                      onChange={(e) =>
                        setStaffRole(
                          e.target.value as "teacher" | "counselor" | "institution_admin"
                        )
                      }
                      className="mt-1 w-full rounded-xl border bg-background px-2.5 py-2"
                    >
                      <option value="teacher">Teacher</option>
                      <option value="counselor">Counselor</option>
                      <option value="institution_admin">Co-Admin</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-bold">Assign Class (Optional)</label>
                    <select
                      value={staffClassId}
                      onChange={(e) => setStaffClassId(e.target.value)}
                      className="mt-1 w-full rounded-xl border bg-background px-2.5 py-2"
                    >
                      <option value="">All Classes</option>
                      {bundle.classes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={invitingStaff}
                  className="w-full rounded-xl bg-brand py-2.5 font-bold text-white disabled:opacity-50"
                >
                  {invitingStaff ? "Adding Staff..." : "Add Staff Member"}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ==================== NEW CLASS MODAL ==================== */}
      {showClassModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-brand/50 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-card p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-foreground">Create Class &amp; Join Code</h2>
              <button
                type="button"
                onClick={() => setShowClassModal(false)}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {classModalErr && (
              <p className="mt-3 rounded-xl bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
                {classModalErr}
              </p>
            )}

            <form onSubmit={handleCreateClass} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-foreground/85">Class Name *</label>
                <input
                  required
                  value={newClassName}
                  onChange={(e) => setNewClassName(e.target.value)}
                  placeholder="e.g. SS3 Science B"
                  className="mt-1 w-full rounded-xl border border-border px-3.5 py-2 text-sm text-foreground"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-foreground/85">Level</label>
                  <select
                    value={newClassLevel}
                    onChange={(e) => setNewClassLevel(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-sm text-foreground"
                  >
                    <option value="">Select level</option>
                    {[...SECONDARY_CLASSES, ...TERTIARY_LEVELS].map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-foreground/85">
                    Class Teacher / Coordinator
                  </label>
                  <input
                    value={newClassTeacher}
                    onChange={(e) => setNewClassTeacher(e.target.value)}
                    placeholder="e.g. Mr. Okafor"
                    className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-sm text-foreground"
                  />
                </div>
              </div>

              {isSeniorSecondary(newClassLevel) && (
                <div>
                  <label className="block text-xs font-semibold text-foreground/85">Stream</label>
                  <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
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
                            ? "border-emerald-600 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300"
                            : "border-border text-foreground/85"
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
                  <label className="block text-xs font-semibold text-foreground/85">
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
                              : "border-border bg-card text-foreground/85"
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
                  className="rounded-xl border border-border px-4 py-2 text-xs font-semibold text-foreground/85"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-brand/50 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-card p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-foreground">Enroll Students</h2>
              <button
                type="button"
                onClick={() => setShowEnrollModal(false)}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {provisionedSlips.length > 0 ? (
              <div className="mt-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-600 dark:text-emerald-300">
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
                      className="rounded-xl border border-dashed border-border bg-muted/40 p-3 text-xs"
                    >
                      <div className="font-bold text-foreground">{slip.fullName}</div>
                      <div className="text-xs text-muted-foreground">
                        {bundle.institution.name} · {slip.className}
                      </div>
                      {slip.username && (
                        <div className="mt-2 font-mono text-xs text-foreground">
                          Username: <strong>{slip.username}</strong>
                        </div>
                      )}
                      <div className={`${slip.username ? "" : "mt-2 "}font-mono text-xs text-foreground`}>
                        Email: <strong>{slip.loginEmail}</strong>
                      </div>
                      <div className="font-mono text-xs text-emerald-600 dark:text-emerald-300">
                        Auto-Password: <strong>{slip.pinPassword}</strong>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setShowEnrollModal(false)}
                    className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="mt-4 grid grid-cols-1 gap-1.5 rounded-xl bg-muted p-1 sm:grid-cols-3 sm:gap-2">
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
                          ? "bg-card text-foreground shadow-xs"
                          : "text-muted-foreground"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {enrollErr && (
                  <p className="mt-3 rounded-xl bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
                    {enrollErr}
                  </p>
                )}

                {enrollTab === "code" ? (
                  <div className="mt-4 space-y-3">
                    <p className="text-xs text-muted-foreground">
                      Share a Class Join Code with students who already have an Akeko+ account.
                      They paste it in <strong>Settings → School / Institution Class</strong>.
                    </p>
                    {bundle.classes.length > 0 ? (
                      bundle.classes.map((c) => (
                        <div
                          key={c.id}
                          className="flex items-center justify-between rounded-xl border border-border bg-muted/40 px-4 py-3"
                        >
                          <div>
                            <div className="text-sm font-bold text-foreground">{c.name}</div>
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
                      <p className="rounded-xl bg-muted/40 p-4 text-xs text-muted-foreground">
                        Create a class first to generate a Class Join Code.
                      </p>
                    )}
                  </div>
                ) : (
                  <form onSubmit={handleEnrollSubmit} className="mt-4 space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-foreground/85">
                        Assign to Class
                      </label>
                      <select
                        value={enrollClassId}
                        onChange={(e) => handleEnrollClassChange(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-sm text-foreground"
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
                            <label className="block text-xs font-semibold text-foreground/85">
                              Student Full Name *
                            </label>
                            <input
                              required
                              value={singleStudentName}
                              onChange={(e) => setSingleStudentName(e.target.value)}
                              placeholder="e.g. Amina Yusuf"
                              className="mt-1 w-full rounded-xl border border-border px-3.5 py-2 text-sm text-foreground"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-foreground/85">
                              Student Email or Username
                            </label>
                            <input
                              value={singleEmailOrUsername}
                              onChange={(e) => setSingleEmailOrUsername(e.target.value)}
                              placeholder="e.g. amina.yusuf or amina@school.edu.ng"
                              className="mt-1 w-full rounded-xl border border-border px-3.5 py-2 text-sm text-foreground"
                            />
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              Leave blank to auto-generate a student username.
                            </p>
                          </div>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-3">
                          <div>
                            <label className="block text-xs font-semibold text-foreground/85">
                              Education Level
                            </label>
                            <select
                              value={singleEdLevel}
                              onChange={(e) => {
                                const lvl = e.target.value as "Secondary" | "Undergraduate";
                                setSingleEdLevel(lvl);
                                setSingleClassLevel(lvl === "Secondary" ? "SS3" : "100 Level");
                              }}
                              className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-xs font-semibold text-foreground"
                            >
                              <option value="Secondary">Secondary School</option>
                              <option value="Undergraduate">Higher Education</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-foreground/85">
                              {singleEdLevel === "Secondary" ? "Current Class" : "Current Level"}
                            </label>
                            <select
                              value={singleClassLevel}
                              onChange={(e) => setSingleClassLevel(e.target.value)}
                              className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-xs font-semibold text-foreground"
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
                            <label className="block text-xs font-semibold text-foreground/85">
                              Password (Auto-Generated)
                            </label>
                            <input
                              value={singleStudentPin}
                              onChange={(e) => setSingleStudentPin(e.target.value)}
                              placeholder="Leave blank to auto-generate"
                              className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-xs text-foreground"
                            />
                          </div>
                        </div>

                        {singleEdLevel === "Secondary" ? (
                          <>
                            {isSeniorSecondary(singleClassLevel) && (
                              <div>
                                <label className="block text-xs font-semibold text-foreground/85">
                                  Academic Stream
                                </label>
                                <div className="mt-1 grid grid-cols-2 gap-2 sm:grid-cols-4">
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
                                          ? "border-emerald-600 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300"
                                          : "border-border text-foreground/85"
                                      }`}
                                    >
                                      {st}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}

                            <div>
                              <label className="block text-xs font-semibold text-foreground/85">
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
                                      className={`rounded-lg border px-2 py-1 text-xs font-medium ${
                                        picked
                                          ? "border-emerald-600 bg-emerald-600 text-white"
                                          : "border-border bg-card text-foreground/85"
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
                              <label className="block text-xs font-semibold text-foreground/85">
                                Discipline / Department
                              </label>
                              <input
                                value={singleDiscipline}
                                onChange={(e) => setSingleDiscipline(e.target.value)}
                                placeholder="e.g. Computer Science"
                                className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-xs text-foreground"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-foreground/85">
                                Current Courses (comma-separated)
                              </label>
                              <input
                                value={singleCoursesText}
                                onChange={(e) => setSingleCoursesText(e.target.value)}
                                placeholder="e.g. CSC 201, MTH 202, PHY 204"
                                className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-xs text-foreground"
                              />
                            </div>
                          </div>
                        )}

                        <div>
                          <label className="block text-xs font-semibold text-foreground/85">
                            {singleEdLevel === "Secondary"
                              ? "Career Path Choice (optional)"
                              : "Area of Specialization (optional)"}
                          </label>
                          <input
                            value={singleCareerOrSpec}
                            onChange={(e) => setSingleCareerOrSpec(e.target.value)}
                            placeholder="Leave blank if student should discover via Career Advisor"
                            className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-xs text-foreground"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-semibold text-foreground/85">
                            Paste Student Roster (<code>Name, Email or Username, Password</code> — max 50)
                          </label>
                          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-xs font-semibold text-foreground/85 hover:bg-muted">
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
                          className="w-full rounded-xl border border-border p-3 font-mono text-xs text-foreground"
                        />
                        <p className="text-xs text-muted-foreground">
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
                        className="rounded-xl border border-border px-4 py-2 text-xs font-semibold text-foreground/85"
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
