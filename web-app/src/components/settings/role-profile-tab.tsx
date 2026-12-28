"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Loader2,
  Plus,
  Save,
  X,
} from "lucide-react";
import {
  ACADEMIC_STREAMS,
  GRADUATE_EXPERIENCE_BANDS,
  GRADUATE_GOALS,
  GRADUATE_QUALIFICATIONS,
  GRADUATE_STATUSES,
  SECONDARY_CLASSES,
  STREAM_SUBJECT_SUGGESTIONS,
  TERTIARY_INSTITUTION_TYPES,
  TERTIARY_LEVELS,
  TERTIARY_LOOKING_FOR,
  isSeniorSecondary,
  normalizeEducationLevel,
} from "@/config/experience-tracks";
import { saveUserProfileSection } from "@/services/profile-web-service";
import type { AkekoUser } from "@/types/models";

interface RoleProfileTabProps {
  uid: string;
  profile: AkekoUser | null;
}

const SECONDARY_EXAM_OPTIONS = [
  "WAEC (WASSCE)",
  "JAMB (UTME)",
  "NECO",
  "BECE",
  "GCE",
  "IGCSE",
  "SAT",
];

const POSTGRAD_EXAM_OPTIONS = ["IELTS", "TOEFL", "GRE", "GMAT", "ICAN", "ACCA", "PMP"];

const PARENT_RELATIONSHIPS = [
  "Mother",
  "Father",
  "Guardian",
  "Older Sibling",
  "Sponsor / Relative",
  "Other",
];

const SCHOOL_TYPES = [
  "Secondary School",
  "Tutorial Center",
  "Primary & Secondary School",
  "University / Polytechnic",
  "Exam Prep Academy",
];

const SPONSOR_TYPES = [
  "Foundation / NGO",
  "Corporate CSR",
  "Government / Scholarship Board",
  "Community / Alumni Association",
  "Individual Philanthropist",
];

const MENTOR_DOMAINS = [
  "Software & Technology",
  "Medicine & Healthcare",
  "Engineering",
  "Law & Policy",
  "Finance & Business",
  "Sciences & Research",
  "Creative Arts & Media",
  "Education & Academia",
];

function ChipListEditor({
  label,
  values,
  suggestions,
  onChange,
}: {
  label: string;
  values: string[];
  suggestions?: string[];
  onChange: (next: string[]) => void;
}) {
  const [draft, setDraft] = useState("");

  const addItem = (raw: string) => {
    const clean = raw.trim();
    if (!clean) return;
    if (values.some((v) => v.toLowerCase() === clean.toLowerCase())) return;
    onChange([...values, clean]);
    setDraft("");
  };

  const toggleItem = (item: string) => {
    const exists = values.some((v) => v.toLowerCase() === item.toLowerCase());
    if (exists) {
      onChange(values.filter((v) => v.toLowerCase() !== item.toLowerCase()));
    } else {
      onChange([...values, item]);
    }
  };

  return (
    <div className="space-y-2.5">
      <label className="block text-xs font-semibold text-foreground">{label}</label>

      {values.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {values.map((item) => (
            <span
              key={item}
              className="inline-flex items-center gap-1 rounded-full border border-brand/30 bg-brand-light px-2.5 py-1 text-xs font-medium text-brand dark:text-[#58b4ff]"
            >
              {item}
              <button
                type="button"
                onClick={() => onChange(values.filter((v) => v !== item))}
                aria-label={`Remove ${item}`}
                className="rounded-full p-0.5 hover:bg-brand/15"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {suggestions && suggestions.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {suggestions
            .filter((s) => !values.some((v) => v.toLowerCase() === s.toLowerCase()))
            .map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => toggleItem(item)}
                className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/50 px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-brand hover:text-foreground"
              >
                <Plus className="h-3 w-3" />
                {item}
              </button>
            ))}
        </div>
      )}

      <div className="flex gap-2">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addItem(draft);
            }
          }}
          className="h-10 flex-1 rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none transition-colors focus:border-brand"
        />
        <button
          type="button"
          onClick={() => addItem(draft)}
          className="inline-flex h-10 items-center gap-1 rounded-lg border border-border bg-muted px-3 text-xs font-semibold text-foreground hover:border-brand"
        >
          <Plus className="h-3.5 w-3.5" />
          Add
        </button>
      </div>
    </div>
  );
}

export function RoleProfileTab({ uid, profile }: RoleProfileTabProps) {
  const roleKey = String(profile?.role || "student").toLowerCase();
  const isStudent = roleKey === "student";
  const isParent = roleKey === "parent";
  const isSchoolStaff = roleKey === "institution_admin" || roleKey === "teacher";
  const isSponsor = roleKey === "sponsor";
  const isMentor = roleKey === "mentor";

  const studentLevel = normalizeEducationLevel(profile?.educationLevel);

  // Student — Secondary
  const [currentClass, setCurrentClass] = useState("");
  const [academicStream, setAcademicStream] = useState("");
  const [currentSubjects, setCurrentSubjects] = useState<string[]>([]);
  const [targetExams, setTargetExams] = useState<string[]>([]);
  const [targetExamYear, setTargetExamYear] = useState("");
  const [careerPathChoice, setCareerPathChoice] = useState("");

  // Student — Undergraduate
  const [institution, setInstitution] = useState("");
  const [institutionType, setInstitutionType] = useState("");
  const [course, setCourse] = useState("");
  const [currentLevel, setCurrentLevel] = useState("");
  const [specialization, setSpecialization] = useState("");
  const [expectedGraduationYear, setExpectedGraduationYear] = useState("");
  const [currentCourses, setCurrentCourses] = useState<string[]>([]);
  const [lookingFor, setLookingFor] = useState<string[]>([]);

  // Student — Graduate
  const [highestQualification, setHighestQualification] = useState("");
  const [primaryGoal, setPrimaryGoal] = useState("");
  const [employmentStatus, setEmploymentStatus] = useState("");
  const [currentJobTitle, setCurrentJobTitle] = useState("");
  const [currentCompany, setCurrentCompany] = useState("");
  const [yearsOfExperience, setYearsOfExperience] = useState("");
  const [targetRole, setTargetRole] = useState("");
  const [skills, setSkills] = useState<string[]>([]);
  const [targetCountries, setTargetCountries] = useState<string[]>([]);
  const [targetPostgradExams, setTargetPostgradExams] = useState<string[]>([]);

  // Parent
  const [relationship, setRelationship] = useState("");
  const [wardCount, setWardCount] = useState("");

  // School / Institution
  const [adminTitle, setAdminTitle] = useState("");

  // Sponsor
  const [organizationName, setOrganizationName] = useState("");
  const [sponsorType, setSponsorType] = useState("");
  const [targetFocus, setTargetFocus] = useState("");
  const [targetCohortSize, setTargetCohortSize] = useState("");

  // Mentor
  const [jobTitle, setJobTitle] = useState("");
  const [expertiseDomain, setExpertiseDomain] = useState("");
  const [yearsExperience, setYearsExperience] = useState("");

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!profile) return;
    // Secondary
    setCurrentClass(profile.currentClass || "");
    setAcademicStream(profile.academicStream || "");
    setCurrentSubjects(profile.currentSubjects || []);
    setTargetExams(profile.targetExams || []);
    setTargetExamYear(profile.targetExamYear || "");
    setCareerPathChoice(profile.careerPathChoice || "");
    // Undergraduate / School shared
    setInstitution(profile.institution || "");
    setInstitutionType(profile.institutionType || "");
    setCourse(profile.course || profile.discipline || "");
    setCurrentLevel(profile.currentLevel || "");
    setSpecialization(profile.specialization || "");
    setExpectedGraduationYear(profile.expectedGraduationYear || "");
    setCurrentCourses(profile.currentCourses || []);
    setLookingFor(profile.lookingFor || []);
    // Graduate
    setHighestQualification(profile.highestQualification || "");
    setPrimaryGoal(profile.primaryGoal || "");
    setEmploymentStatus(profile.employmentStatus || "");
    setCurrentJobTitle(profile.currentJobTitle || "");
    setCurrentCompany(profile.currentCompany || "");
    setYearsOfExperience(profile.yearsOfExperience || "");
    setTargetRole(profile.targetRole || "");
    setSkills(profile.skills || []);
    setTargetCountries(profile.targetCountries || []);
    setTargetPostgradExams(profile.targetPostgradExams || []);
    // Parent
    setRelationship(profile.relationship || "");
    setWardCount(profile.wardCount ? String(profile.wardCount) : "");
    // School
    setAdminTitle(profile.adminTitle || "");
    // Sponsor / Mentor
    setOrganizationName(profile.organizationName || "");
    setSponsorType(profile.sponsorType || "");
    setTargetFocus(profile.targetFocus || "");
    setTargetCohortSize(
      profile.targetCohortSize ? String(profile.targetCohortSize) : ""
    );
    setJobTitle(profile.jobTitle || "");
    setExpertiseDomain(profile.expertiseDomain || "");
    setYearsExperience(
      profile.yearsExperience !== undefined ? String(profile.yearsExperience) : ""
    );
  }, [profile]);

  const sectionHeading = isStudent
    ? "Academic Profile"
    : isParent
      ? "Family Profile"
      : isSchoolStaff
        ? "School Profile"
        : isSponsor
          ? "Sponsor Profile"
          : isMentor
            ? "Mentor Profile"
            : "Role Profile";

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    try {
      if (isStudent) {
        if (studentLevel === "Secondary") {
          await saveUserProfileSection(uid, {
            currentClass: currentClass.trim(),
            academicStream: isSeniorSecondary(currentClass) ? academicStream.trim() : "",
            currentSubjects,
            targetExams,
            targetExamYear: targetExamYear.trim(),
            careerPathChoice: careerPathChoice.trim(),
          });
        } else if (studentLevel === "Graduate") {
          await saveUserProfileSection(uid, {
            highestQualification: highestQualification.trim(),
            primaryGoal: primaryGoal.trim(),
            employmentStatus: employmentStatus.trim(),
            currentJobTitle: currentJobTitle.trim(),
            currentCompany: currentCompany.trim(),
            yearsOfExperience: yearsOfExperience.trim(),
            targetRole: targetRole.trim(),
            skills,
            targetCountries,
            targetPostgradExams,
          });
        } else {
          await saveUserProfileSection(uid, {
            institution: institution.trim(),
            institutionType: institutionType.trim(),
            course: course.trim(),
            discipline: course.trim(),
            currentLevel: currentLevel.trim(),
            specialization: specialization.trim(),
            expectedGraduationYear: expectedGraduationYear.trim(),
            currentCourses,
            lookingFor,
          });
        }
      } else if (isParent) {
        await saveUserProfileSection(uid, {
          relationship: relationship.trim(),
          wardCount: wardCount ? Math.max(1, Number(wardCount)) : 1,
        });
      } else if (isSchoolStaff) {
        await saveUserProfileSection(
          uid,
          {
            institution: institution.trim(),
            institutionType: institutionType.trim(),
            adminTitle: adminTitle.trim(),
          },
          profile?.institutionId
            ? {
                institutionId: profile.institutionId,
                name: institution.trim(),
                institutionType: institutionType.trim(),
              }
            : undefined
        );
      } else if (isSponsor) {
        await saveUserProfileSection(uid, {
          organizationName: organizationName.trim(),
          sponsorType: sponsorType.trim(),
          targetFocus: targetFocus.trim(),
          targetCohortSize: targetCohortSize
            ? Math.max(1, Number(targetCohortSize))
            : undefined,
        });
      } else if (isMentor) {
        await saveUserProfileSection(uid, {
          jobTitle: jobTitle.trim(),
          organizationName: organizationName.trim(),
          expertiseDomain: expertiseDomain.trim(),
          yearsExperience: yearsExperience
            ? Math.max(0, Number(yearsExperience))
            : 0,
        });
      }

      setFeedback({ type: "ok", text: `${sectionHeading} updated.` });
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Could not save profile updates.",
      });
    } finally {
      setSaving(false);
    }
  };

  const subjectSuggestions = isSeniorSecondary(currentClass)
    ? STREAM_SUBJECT_SUGGESTIONS[academicStream] || STREAM_SUBJECT_SUGGESTIONS.Science
    : STREAM_SUBJECT_SUGGESTIONS.Junior;

  return (
    <form
      onSubmit={handleSave}
      className="space-y-6 rounded-xl border border-border bg-card p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-heading text-lg font-semibold text-foreground">
          {sectionHeading}
        </h2>
        {isStudent && (
          <Link
            href="/onboarding"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/60 px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-brand hover:text-brand dark:hover:text-[#58b4ff]"
          >
            <span>Switch Education Stage</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>

      {/* STUDENT — SECONDARY */}
      {isStudent && studentLevel === "Secondary" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-foreground">
                Current Class
              </label>
              <select
                value={currentClass}
                onChange={(e) => setCurrentClass(e.target.value)}
                className="h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-brand"
              >
                <option value="">Select class</option>
                {SECONDARY_CLASSES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            {isSeniorSecondary(currentClass) && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-foreground">
                  Academic Stream
                </label>
                <select
                  value={academicStream}
                  onChange={(e) => setAcademicStream(e.target.value)}
                  className="h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-brand"
                >
                  <option value="">Select stream</option>
                  {ACADEMIC_STREAMS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-foreground">
                Target Exam Year
              </label>
              <input
                type="text"
                value={targetExamYear}
                onChange={(e) => setTargetExamYear(e.target.value)}
                className="h-11 w-full rounded-lg border border-border bg-background px-3.5 text-sm text-foreground outline-none focus:border-brand"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-foreground">
                Career Interest
              </label>
              <input
                type="text"
                value={careerPathChoice}
                onChange={(e) => setCareerPathChoice(e.target.value)}
                className="h-11 w-full rounded-lg border border-border bg-background px-3.5 text-sm text-foreground outline-none focus:border-brand"
              />
            </div>
          </div>

          <ChipListEditor
            label="Subjects"
            values={currentSubjects}
            suggestions={subjectSuggestions}
            onChange={setCurrentSubjects}
          />

          <ChipListEditor
            label="Target Examinations"
            values={targetExams}
            suggestions={SECONDARY_EXAM_OPTIONS}
            onChange={setTargetExams}
          />
        </div>
      )}

      {/* STUDENT — UNDERGRADUATE / TERTIARY */}
      {isStudent && studentLevel === "Undergraduate" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-foreground">
                Institution / University
              </label>
              <input
                type="text"
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                className="h-11 w-full rounded-lg border border-border bg-background px-3.5 text-sm text-foreground outline-none focus:border-brand"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-foreground">
                Institution Type
              </label>
              <select
                value={institutionType}
                onChange={(e) => setInstitutionType(e.target.value)}
                className="h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-brand"
              >
                <option value="">Select type</option>
                {TERTIARY_INSTITUTION_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-foreground">
                Course / Discipline
              </label>
              <input
                type="text"
                value={course}
                onChange={(e) => setCourse(e.target.value)}
                className="h-11 w-full rounded-lg border border-border bg-background px-3.5 text-sm text-foreground outline-none focus:border-brand"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-foreground">
                Current Level
              </label>
              <select
                value={currentLevel}
                onChange={(e) => setCurrentLevel(e.target.value)}
                className="h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-brand"
              >
                <option value="">Select level</option>
                {TERTIARY_LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-foreground">
                Specialization
              </label>
              <input
                type="text"
                value={specialization}
                onChange={(e) => setSpecialization(e.target.value)}
                className="h-11 w-full rounded-lg border border-border bg-background px-3.5 text-sm text-foreground outline-none focus:border-brand"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-foreground">
                Expected Graduation Year
              </label>
              <input
                type="text"
                value={expectedGraduationYear}
                onChange={(e) => setExpectedGraduationYear(e.target.value)}
                className="h-11 w-full rounded-lg border border-border bg-background px-3.5 text-sm text-foreground outline-none focus:border-brand"
              />
            </div>
          </div>

          <ChipListEditor
            label="Current Courses"
            values={currentCourses}
            onChange={setCurrentCourses}
          />

          <ChipListEditor
            label="Opportunities Interested In"
            values={lookingFor}
            suggestions={TERTIARY_LOOKING_FOR}
            onChange={setLookingFor}
          />
        </div>
      )}

      {/* STUDENT — GRADUATE */}
      {isStudent && studentLevel === "Graduate" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-foreground">
                Highest Qualification
              </label>
              <select
                value={highestQualification}
                onChange={(e) => setHighestQualification(e.target.value)}
                className="h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-brand"
              >
                <option value="">Select qualification</option>
                {GRADUATE_QUALIFICATIONS.map((q) => (
                  <option key={q} value={q}>
                    {q}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-foreground">
                Primary Goal
              </label>
              <select
                value={primaryGoal}
                onChange={(e) => setPrimaryGoal(e.target.value)}
                className="h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-brand"
              >
                <option value="">Select goal</option>
                {GRADUATE_GOALS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-foreground">
                Employment Status
              </label>
              <select
                value={employmentStatus}
                onChange={(e) => setEmploymentStatus(e.target.value)}
                className="h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-brand"
              >
                <option value="">Select status</option>
                {GRADUATE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-foreground">
                Experience Level
              </label>
              <select
                value={yearsOfExperience}
                onChange={(e) => setYearsOfExperience(e.target.value)}
                className="h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-brand"
              >
                <option value="">Select experience</option>
                {GRADUATE_EXPERIENCE_BANDS.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-foreground">
                Current Job Title
              </label>
              <input
                type="text"
                value={currentJobTitle}
                onChange={(e) => setCurrentJobTitle(e.target.value)}
                className="h-11 w-full rounded-lg border border-border bg-background px-3.5 text-sm text-foreground outline-none focus:border-brand"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-foreground">
                Current Organization
              </label>
              <input
                type="text"
                value={currentCompany}
                onChange={(e) => setCurrentCompany(e.target.value)}
                className="h-11 w-full rounded-lg border border-border bg-background px-3.5 text-sm text-foreground outline-none focus:border-brand"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-foreground">
                Target Role
              </label>
              <input
                type="text"
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                className="h-11 w-full rounded-lg border border-border bg-background px-3.5 text-sm text-foreground outline-none focus:border-brand"
              />
            </div>
          </div>

          <ChipListEditor label="Skills" values={skills} onChange={setSkills} />

          <ChipListEditor
            label="Target Postgraduate / Professional Exams"
            values={targetPostgradExams}
            suggestions={POSTGRAD_EXAM_OPTIONS}
            onChange={setTargetPostgradExams}
          />

          <ChipListEditor
            label="Target Countries"
            values={targetCountries}
            onChange={setTargetCountries}
          />
        </div>
      )}

      {/* PARENT / GUARDIAN */}
      {isParent && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-foreground">
              Relationship to Student(s)
            </label>
            <select
              value={relationship}
              onChange={(e) => setRelationship(e.target.value)}
              className="h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-brand"
            >
              <option value="">Select relationship</option>
              {PARENT_RELATIONSHIPS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-foreground">
              Number of Wards
            </label>
            <input
              type="number"
              min={1}
              max={20}
              value={wardCount}
              onChange={(e) => setWardCount(e.target.value)}
              className="h-11 w-full rounded-lg border border-border bg-background px-3.5 text-sm text-foreground outline-none focus:border-brand"
            />
          </div>
        </div>
      )}

      {/* SCHOOL / INSTITUTION STAFF */}
      {isSchoolStaff && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold text-foreground">
              School / Institution Name
            </label>
            <input
              type="text"
              value={institution}
              onChange={(e) => setInstitution(e.target.value)}
              className="h-11 w-full rounded-lg border border-border bg-background px-3.5 text-sm text-foreground outline-none focus:border-brand"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-foreground">
              Institution Type
            </label>
            <select
              value={institutionType}
              onChange={(e) => setInstitutionType(e.target.value)}
              className="h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-brand"
            >
              <option value="">Select institution type</option>
              {SCHOOL_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-foreground">
              Administrative Title
            </label>
            <input
              type="text"
              value={adminTitle}
              onChange={(e) => setAdminTitle(e.target.value)}
              className="h-11 w-full rounded-lg border border-border bg-background px-3.5 text-sm text-foreground outline-none focus:border-brand"
            />
          </div>
        </div>
      )}

      {/* SPONSOR / FOUNDATION */}
      {isSponsor && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold text-foreground">
              Organization / Foundation Name
            </label>
            <input
              type="text"
              value={organizationName}
              onChange={(e) => setOrganizationName(e.target.value)}
              className="h-11 w-full rounded-lg border border-border bg-background px-3.5 text-sm text-foreground outline-none focus:border-brand"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-foreground">
              Sponsor Category
            </label>
            <select
              value={sponsorType}
              onChange={(e) => setSponsorType(e.target.value)}
              className="h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-brand"
            >
              <option value="">Select category</option>
              {SPONSOR_TYPES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-foreground">
              Target Cohort Size
            </label>
            <input
              type="number"
              min={1}
              value={targetCohortSize}
              onChange={(e) => setTargetCohortSize(e.target.value)}
              className="h-11 w-full rounded-lg border border-border bg-background px-3.5 text-sm text-foreground outline-none focus:border-brand"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold text-foreground">
              Sponsorship Focus
            </label>
            <input
              type="text"
              value={targetFocus}
              onChange={(e) => setTargetFocus(e.target.value)}
              className="h-11 w-full rounded-lg border border-border bg-background px-3.5 text-sm text-foreground outline-none focus:border-brand"
            />
          </div>
        </div>
      )}

      {/* MENTOR */}
      {isMentor && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-foreground">
              Job Title / Headline
            </label>
            <input
              type="text"
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              className="h-11 w-full rounded-lg border border-border bg-background px-3.5 text-sm text-foreground outline-none focus:border-brand"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-foreground">
              Organization / Company
            </label>
            <input
              type="text"
              value={organizationName}
              onChange={(e) => setOrganizationName(e.target.value)}
              className="h-11 w-full rounded-lg border border-border bg-background px-3.5 text-sm text-foreground outline-none focus:border-brand"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-foreground">
              Expertise Domain
            </label>
            <select
              value={expertiseDomain}
              onChange={(e) => setExpertiseDomain(e.target.value)}
              className="h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-brand"
            >
              <option value="">Select domain</option>
              {MENTOR_DOMAINS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-foreground">
              Years of Experience
            </label>
            <input
              type="number"
              min={0}
              max={60}
              value={yearsExperience}
              onChange={(e) => setYearsExperience(e.target.value)}
              className="h-11 w-full rounded-lg border border-border bg-background px-3.5 text-sm text-foreground outline-none focus:border-brand"
            />
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-lg px-3.5 py-2.5 text-xs font-medium ${
            feedback.type === "ok"
              ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              : "bg-red-500/10 text-red-700 dark:text-red-300"
          }`}
        >
          {feedback.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-dark disabled:opacity-60"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          {saving ? "Saving..." : "Save Profile"}
        </button>
      </div>
    </form>
  );
}
