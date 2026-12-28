"use client";

import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import { callCloudFunction, getFirebaseDb } from "@/lib/firebase/client";
import {
  fetchChildProgressSnapshot,
  type ChildProgressSnapshot,
} from "@/services/parent-web-service";

export interface InstitutionProfile {
  id: string;
  name: string;
  shortCode: string;
  institutionType: string;
  country: string;
  state: string;
  city: string;
  officialEmail: string;
  phone: string;
  adminUid: string;
  adminName: string;
  adminTitle: string;
  estimatedStudents: number;
  seatLimit: number;
  verificationStatus: "pilot_active" | "verified";
  creditPool: number;
  subjects: string[];
}

export interface InstitutionClass {
  id: string;
  name: string;
  level: string;
  stream: string;
  subjects: string[];
  joinCode: string;
  teacherName: string;
}

export interface InstitutionStudentMember {
  uid: string;
  institutionId: string;
  role: "institution_admin" | "teacher" | "counselor" | "student";
  status: "active" | "paused" | "removed";
  fullName: string;
  email: string;
  classId: string;
  className: string;
  stream: string;
  educationLevel: string;
  currentSubjects: string[];
  isManagedAccount: boolean;
  monthlyCreditCap: number;
  // Hydrated live from users/{uid} & exam_prep
  aiCredits: number;
  careerPathChoice?: string;
  specialization?: string;
  discipline?: string;
  completedExams: number;
  avgExamPercent: number | null;
  lastActiveMs: number;
  isAtRisk: boolean;
  atRiskReason?: string;
  subjectAverages: Record<string, number>;
}

export interface InstitutionAssignment {
  id: string;
  title: string;
  classId: string;
  className: string;
  examType: string;
  subject: string;
  questionCount: number;
  targetCount: number;
  completedCount?: number;
  dueDateLabel: string;
  createdByName: string;
  status: string;
}

export interface SubjectReadinessRow {
  subject: string;
  avgPercent: number;
  attempts: number;
  studentsTested: number;
}

export interface InstitutionBundle {
  institution: InstitutionProfile;
  classes: InstitutionClass[];
  students: InstitutionStudentMember[];
  staff: InstitutionStudentMember[];
  assignments: InstitutionAssignment[];
  cohortAvgPercent: number | null;
  atRiskCount: number;
  totalExamsCompleted: number;
  subjectMatrix: SubjectReadinessRow[];
}

export async function fetchInstitutionBundle(
  institutionId: string
): Promise<InstitutionBundle | null> {
  // Fast server-side aggregated path (eliminates client-side N+1 read storm)
  try {
    const fn = callCloudFunction<
      { institutionId: string },
      {
        ok: boolean;
        institution: InstitutionProfile;
        classes: InstitutionClass[];
        students: InstitutionStudentMember[];
        staff: InstitutionStudentMember[];
        assignments: Array<InstitutionAssignment & { dueDateIso?: string | null }>;
        cohortAvgPercent: number | null;
        atRiskCount: number;
        totalExamsCompleted: number;
        subjectMatrix: SubjectReadinessRow[];
      }
    >("getInstitutionCohortSummary");
    const res = await fn({ institutionId });
    if (res.data?.ok && res.data.institution) {
      return {
        ...res.data,
        institution: {
          ...res.data.institution,
          subjects: Array.isArray(res.data.institution.subjects)
            ? res.data.institution.subjects.map(String)
            : [],
        },
        assignments: (res.data.assignments || []).map((a) => ({
          ...a,
          dueDateLabel: a.dueDateIso
            ? new Intl.DateTimeFormat("en-NG", {
                month: "short",
                day: "numeric",
                year: "numeric",
              }).format(new Date(a.dueDateIso))
            : "No due date",
        })),
      };
    }
  } catch {
    // Fallback to direct Firestore hydration if callable is not yet deployed
  }

  const db = getFirebaseDb();
  const instRef = doc(db, "institutions", institutionId);

  const [instSnap, classesSnap, membersSnap, assignSnap] = await Promise.all([
    getDoc(instRef),
    getDocs(query(collection(db, "institutions", institutionId, "classes"), limit(100))),
    getDocs(query(collection(db, "institutions", institutionId, "members"), limit(250))),
    getDocs(query(collection(db, "institutions", institutionId, "assignments"), limit(100))),
  ]);

  if (!instSnap.exists()) return null;

  const rawInst = instSnap.data() || {};
  const institution: InstitutionProfile = {
    id: instSnap.id,
    name: String(rawInst.name || "School Portal"),
    shortCode: String(rawInst.shortCode || "SCH"),
    institutionType: String(rawInst.institutionType || "Secondary School"),
    country: String(rawInst.country || "Nigeria"),
    state: String(rawInst.state || ""),
    city: String(rawInst.city || ""),
    officialEmail: String(rawInst.officialEmail || ""),
    phone: String(rawInst.phone || ""),
    adminUid: String(rawInst.adminUid || ""),
    adminName: String(rawInst.adminName || "Admin"),
    adminTitle: String(rawInst.adminTitle || "Coordinator"),
    estimatedStudents: Number(rawInst.estimatedStudents || 0),
    seatLimit: Number(rawInst.seatLimit || 25),
    verificationStatus:
      rawInst.verificationStatus === "verified" ? "verified" : "pilot_active",
    creditPool: Number(rawInst.creditPool || 0),
    subjects: Array.isArray(rawInst.subjects) ? rawInst.subjects.map(String) : [],
  };

  const classes: InstitutionClass[] = classesSnap.docs
    .map((d) => {
      const c = d.data();
      return {
        id: d.id,
        name: String(c.name || "Untitled Class"),
        level: String(c.level || ""),
        stream: String(c.stream || ""),
        subjects: Array.isArray(c.subjects) ? c.subjects.map(String) : [],
        joinCode: String(c.joinCode || ""),
        teacherName: String(c.teacherName || ""),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const assignments: InstitutionAssignment[] = assignSnap.docs
    .map((d) => {
      const a = d.data();
      const dueDt: Date | null = a.dueDate?.toDate ? a.dueDate.toDate() : null;
      return {
        id: d.id,
        title: String(a.title || "Assigned Mock"),
        classId: String(a.classId || "all"),
        className: String(a.className || "All Classes"),
        examType: String(a.examType || "JAMB"),
        subject: String(a.subject || ""),
        questionCount: Number(a.questionCount || 40),
        targetCount: Number(a.targetCount || 0),
        dueDateLabel: dueDt
          ? new Intl.DateTimeFormat("en-NG", {
              month: "short",
              day: "numeric",
              year: "numeric",
            }).format(dueDt)
          : "No due date",
        createdByName: String(a.createdByName || "Staff"),
        status: String(a.status || "active"),
      };
    })
    .reverse();

  const rawMembers = membersSnap.docs
    .map((d) => ({ id: d.id, data: d.data() }))
    .filter((m) => String(m.data.status || "active") !== "removed");

  const staff: InstitutionStudentMember[] = [];
  const rawStudentDocs = rawMembers.filter((m) => {
    const role = String(m.data.role || "student");
    if (role !== "student") {
      staff.push({
        uid: m.id,
        institutionId,
        role: role as InstitutionStudentMember["role"],
        status: (m.data.status === "paused" ? "paused" : "active"),
        fullName: String(m.data.fullName || "Staff"),
        email: String(m.data.email || ""),
        classId: String(m.data.classId || ""),
        className: String(m.data.className || ""),
        stream: "",
        educationLevel: "",
        currentSubjects: [],
        isManagedAccount: false,
        monthlyCreditCap: 0,
        aiCredits: 0,
        completedExams: 0,
        avgExamPercent: null,
        lastActiveMs: 0,
        isAtRisk: false,
        subjectAverages: {},
      });
      return false;
    }
    return true;
  });

  const fiveDaysAgoMs = Date.now() - 5 * 24 * 60 * 60 * 1000;
  const cohortSubjectStats = new Map<
    string,
    { sumPercent: number; attempts: number; studentSet: Set<string> }
  >();
  let totalExamsCompleted = 0;
  let cohortPercentSum = 0;
  let cohortStudentsWithScores = 0;

  // Hydrate students with live users/{uid} + exam_prep/sessions/items
  const students = await Promise.all(
    rawStudentDocs.map(async ({ id: uid, data: m }): Promise<InstitutionStudentMember> => {
      const [userRes, examsRes] = await Promise.allSettled([
        getDoc(doc(db, "users", uid)),
        getDocs(
          query(
            collection(db, "exam_prep", "sessions", "items"),
            where("user_id", "==", uid),
            limit(35)
          )
        ),
      ]);

      const u =
        userRes.status === "fulfilled" && userRes.value.exists()
          ? (userRes.value.data() as Record<string, unknown>)
          : {};

      let completedExams = 0;
      let percentSum = 0;
      let scoredCount = 0;
      let lastActiveMs = 0;
      const perSub = new Map<string, { sum: number; count: number }>();

      if (examsRes.status === "fulfilled") {
        examsRes.value.docs.forEach((ed) => {
          const ex = ed.data();
          const dt: Date | null = ex.last_updated?.toDate
            ? ex.last_updated.toDate()
            : ex.created_at?.toDate
              ? ex.created_at.toDate()
              : null;
          if (dt && dt.getTime() > lastActiveMs) {
            lastActiveMs = dt.getTime();
          }

          if (String(ex.status || "") === "completed") {
            completedExams += 1;
            const score = typeof ex.score === "number" ? ex.score : undefined;
            const total = typeof ex.total === "number" ? ex.total : undefined;
            if (score !== undefined && total !== undefined && total > 0) {
              const pct = Math.round((score / total) * 100);
              percentSum += pct;
              scoredCount += 1;

              const sub = String(ex.subject || "General");
              const prevSub = perSub.get(sub) || { sum: 0, count: 0 };
              perSub.set(sub, { sum: prevSub.sum + pct, count: prevSub.count + 1 });

              const cPrev = cohortSubjectStats.get(sub) || {
                sumPercent: 0,
                attempts: 0,
                studentSet: new Set<string>(),
              };
              cPrev.sumPercent += pct;
              cPrev.attempts += 1;
              cPrev.studentSet.add(uid);
              cohortSubjectStats.set(sub, cPrev);
            }
          }
        });
      }

      totalExamsCompleted += completedExams;
      const avgExamPercent = scoredCount > 0 ? Math.round(percentSum / scoredCount) : null;
      if (avgExamPercent !== null) {
        cohortPercentSum += avgExamPercent;
        cohortStudentsWithScores += 1;
      }

      const subjectAverages: Record<string, number> = {};
      perSub.forEach((v, k) => {
        subjectAverages[k] = Math.round(v.sum / v.count);
      });

      let isAtRisk = false;
      let atRiskReason: string | undefined;
      if (avgExamPercent !== null && avgExamPercent < 50) {
        isAtRisk = true;
        atRiskReason = `CBT average ${avgExamPercent}% (< 50%)`;
      } else if (lastActiveMs > 0 && lastActiveMs < fiveDaysAgoMs) {
        isAtRisk = true;
        atRiskReason = "Inactive for 5+ days";
      } else if (completedExams === 0) {
        isAtRisk = true;
        atRiskReason = "No CBT mock completed yet";
      }

      const resolvedClass = classes.find((c) => c.id === String(m.classId || ""));

      return {
        uid,
        institutionId,
        role: "student",
        status: m.status === "paused" ? "paused" : "active",
        fullName: String(u.fullName || u.displayName || m.fullName || "Student"),
        email: String(u.email || m.email || ""),
        classId: String(m.classId || ""),
        className: resolvedClass?.name || String(m.className || "Unassigned"),
        stream: String(u.academicStream || m.stream || resolvedClass?.stream || ""),
        educationLevel: String(u.educationLevel || m.educationLevel || "Secondary"),
        currentSubjects: Array.isArray(u.currentSubjects)
          ? u.currentSubjects.map(String)
          : Array.isArray(m.currentSubjects)
            ? m.currentSubjects.map(String)
            : [],
        isManagedAccount: Boolean(m.isManagedAccount || u.isManagedAccount),
        monthlyCreditCap: Number(m.monthlyCreditCap || 50),
        aiCredits: typeof u.ai_credits === "number" ? u.ai_credits : 0,
        careerPathChoice: u.careerPathChoice ? String(u.careerPathChoice) : undefined,
        specialization: u.specialization ? String(u.specialization) : undefined,
        discipline: u.discipline ? String(u.discipline) : undefined,
        completedExams,
        avgExamPercent,
        lastActiveMs,
        isAtRisk,
        atRiskReason,
        subjectAverages,
      };
    })
  );

  students.sort((a, b) => a.fullName.localeCompare(b.fullName));

  const subjectMatrix: SubjectReadinessRow[] = Array.from(cohortSubjectStats.entries())
    .map(([subject, s]) => ({
      subject,
      avgPercent: Math.round(s.sumPercent / s.attempts),
      attempts: s.attempts,
      studentsTested: s.studentSet.size,
    }))
    .sort((a, b) => a.avgPercent - b.avgPercent);

  return {
    institution,
    classes,
    students,
    staff,
    assignments,
    cohortAvgPercent:
      cohortStudentsWithScores > 0
        ? Math.round(cohortPercentSum / cohortStudentsWithScores)
        : null,
    atRiskCount: students.filter((s) => s.isAtRisk && s.status === "active").length,
    totalExamsCompleted,
    subjectMatrix,
  };
}

export async function fetchStudentDetailSnapshot(
  studentUid: string
): Promise<ChildProgressSnapshot> {
  return fetchChildProgressSnapshot(studentUid);
}

export async function updateStudentMember(
  institutionId: string,
  studentUid: string,
  updates: {
    classId?: string;
    className?: string;
    stream?: string;
    status?: "active" | "paused" | "removed";
    monthlyCreditCap?: number;
  }
): Promise<void> {
  try {
    const fn = callCloudFunction<
      { institutionId: string; memberUid: string } & typeof updates,
      { ok: boolean }
    >("manageInstitutionMember");
    await fn({ institutionId, memberUid: studentUid, ...updates });
    return;
  } catch {
    // Fallback to direct member update
  }

  const db = getFirebaseDb();
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.classId !== undefined) payload.classId = updates.classId;
  if (updates.className !== undefined) payload.className = updates.className;
  if (updates.stream !== undefined) payload.stream = updates.stream;
  if (updates.status !== undefined) payload.status = updates.status;
  if (updates.monthlyCreditCap !== undefined) {
    payload.monthlyCreditCap = updates.monthlyCreditCap;
  }

  await updateDoc(doc(db, "institutions", institutionId, "members", studentUid), payload);
}

export async function inviteSchoolStaff(payload: {
  institutionId: string;
  fullName: string;
  email: string;
  role: "teacher" | "counselor" | "institution_admin";
  classId?: string;
  title?: string;
}): Promise<{
  ok: boolean;
  staffUid: string;
  fullName: string;
  email: string;
  role: string;
  generatedPassword: string | null;
}> {
  const fn = callCloudFunction<
    typeof payload,
    {
      ok: boolean;
      staffUid: string;
      fullName: string;
      email: string;
      role: string;
      generatedPassword: string | null;
    }
  >("inviteInstitutionStaff");
  const res = await fn(payload);
  return res.data;
}

export async function resetSchoolStudentPassword(
  institutionId: string,
  studentUid: string,
  newPassword?: string
): Promise<{ ok: boolean; studentUid: string; newPassword: string }> {
  const fn = callCloudFunction<
    { institutionId: string; studentUid: string; newPassword?: string },
    { ok: boolean; studentUid: string; newPassword: string }
  >("resetInstitutionStudentPassword");
  const res = await fn({ institutionId, studentUid, ...(newPassword ? { newPassword } : {}) });
  return res.data;
}

export function buildCohortScoreCsv(
  institutionName: string,
  students: InstitutionStudentMember[]
): string {
  const esc = (v: string | number) => {
    const str = String(v ?? "");
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const header = [
    "School",
    "Student Name",
    "Email / Login",
    "Class",
    "Stream",
    "Career Path / Specialization",
    "Status",
    "Completed CBT Mocks",
    "Average CBT Score (%)",
    "AI Credits",
    "At-Risk Flag",
  ];
  const rows = students.map((s) => [
    institutionName,
    s.fullName,
    s.email,
    s.className,
    s.stream,
    s.careerPathChoice || s.specialization || "Not selected",
    s.status,
    s.completedExams,
    s.avgExamPercent !== null ? `${s.avgExamPercent}%` : "N/A",
    s.aiCredits,
    s.isAtRisk ? s.atRiskReason || "At Risk" : "On Track",
  ]);

  return [header, ...rows].map((r) => r.map(esc).join(",")).join("\n");
}

// ==================== CLOUD FUNCTION WRAPPERS ====================

export interface RegisterInstitutionPayload {
  name: string;
  shortCode?: string;
  institutionType: string;
  country: string;
  state: string;
  city: string;
  officialEmail: string;
  phone: string;
  adminTitle: string;
  estimatedStudents: number;
  initialClassName?: string;
  initialClassLevel?: string;
  initialClassStream?: string;
}

export interface RegisterInstitutionResponse {
  ok: boolean;
  institutionId: string;
  shortCode: string;
  initialJoinCode?: string | null;
}

export async function registerInstitutionAccount(
  payload: RegisterInstitutionPayload
): Promise<RegisterInstitutionResponse> {
  const fn = callCloudFunction<RegisterInstitutionPayload, RegisterInstitutionResponse>(
    "registerInstitution"
  );
  const res = await fn(payload);
  return res.data;
}

export interface CreateClassPayload {
  institutionId: string;
  name: string;
  level: string;
  stream: string;
  subjects: string[];
  teacherName: string;
}

export interface CreateClassResponse {
  ok: boolean;
  classId: string;
  joinCode: string;
}

export async function createSchoolClass(
  payload: CreateClassPayload
): Promise<CreateClassResponse> {
  const fn = callCloudFunction<CreateClassPayload, CreateClassResponse>(
    "createInstitutionClass"
  );
  const res = await fn(payload);
  return res.data;
}

export interface EnrollStudentInput {
  fullName: string;
  emailOrUsername?: string;
  pinPassword?: string;
  educationLevel?: string;
  currentClass?: string;
  currentLevel?: string;
  academicStream?: string;
  currentSubjects?: string[];
  discipline?: string;
  currentCourses?: string[];
  careerPathChoice?: string;
  specialization?: string;
  state?: string;
  city?: string;
}

export interface ProvisionedStudentSlip {
  uid: string;
  fullName: string;
  username?: string | null;
  loginEmail: string;
  pinPassword: string;
  className: string;
}

export interface EnrollStudentsResponse {
  ok: boolean;
  provisioned: ProvisionedStudentSlip[];
  errors: Array<{ fullName: string; error: string }>;
}

export async function enrollSchoolStudents(payload: {
  institutionId: string;
  classId: string;
  students: EnrollStudentInput[];
}): Promise<EnrollStudentsResponse> {
  const fn = callCloudFunction<typeof payload, EnrollStudentsResponse>(
    "enrollInstitutionStudents"
  );
  const res = await fn(payload);
  return res.data;
}

export interface JoinInstitutionResponse {
  ok: boolean;
  institutionId: string;
  institutionName: string;
  className: string;
}

export async function joinSchoolByCode(code: string): Promise<JoinInstitutionResponse> {
  const fn = callCloudFunction<{ code: string }, JoinInstitutionResponse>(
    "joinInstitutionByCode"
  );
  const res = await fn({ code: code.trim().toUpperCase() });
  return res.data;
}

export interface BroadcastAssignmentPayload {
  institutionId: string;
  classId: string;
  targetStudentUid?: string;
  title: string;
  examType: string;
  subject: string;
  questionCount: number;
  dueDateIso: string;
}

export interface BroadcastAssignmentResponse {
  ok: boolean;
  assignmentId: string;
  assignedCount: number;
}

export async function broadcastInstitutionTask(
  payload: BroadcastAssignmentPayload
): Promise<BroadcastAssignmentResponse> {
  const fn = callCloudFunction<BroadcastAssignmentPayload, BroadcastAssignmentResponse>(
    "assignInstitutionTask"
  );
  const res = await fn(payload);
  return res.data;
}

export async function allocateInstitutionCredits(
  institutionId: string,
  studentUid: string,
  amount: number
): Promise<{ ok: boolean; creditPool: number; studentBalance: number }> {
  const fn = callCloudFunction<
    { institutionId: string; studentUid: string; amount: number },
    { ok: boolean; creditPool: number; studentBalance: number }
  >("transferInstitutionCredits");
  const res = await fn({ institutionId, studentUid, amount });
  return res.data;
}

export async function saveInstitutionSubjects(
  institutionId: string,
  subjects: string[]
): Promise<string[]> {
  const clean = Array.from(
    new Set(subjects.map((s) => s.trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));
  const db = getFirebaseDb();
  await updateDoc(doc(db, "institutions", institutionId), {
    subjects: clean,
    updatedAt: serverTimestamp(),
  });
  return clean;
}

export async function updateSchoolClassSubjects(
  institutionId: string,
  classId: string,
  subjects: string[]
): Promise<string[]> {
  const clean = Array.from(
    new Set(subjects.map((s) => s.trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));
  const db = getFirebaseDb();
  await updateDoc(doc(db, "institutions", institutionId, "classes", classId), {
    subjects: clean,
    updatedAt: serverTimestamp(),
  });
  return clean;
}
