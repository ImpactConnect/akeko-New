"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { doc, serverTimestamp, setDoc } from "firebase/firestore";
import {
  GraduationCap,
  BookOpen,
  Briefcase,
  ArrowRight,
  ArrowLeft,
  Check,
  Plus,
  X,
  CheckCircle2,
  Compass,
  MapPin,
  Clock,
  Loader2,
  Building2,
} from "lucide-react";
import { useAuth } from "@/components/providers/app-providers";
import { RoleProfileOnboarding } from "@/components/onboarding/role-profile-onboarding";
import { getFirebaseDb } from "@/lib/firebase/client";
import { joinSchoolByCode } from "@/services/institution-web-service";
import { redeemFamilyCode } from "@/services/parent-web-service";
import { LEARNING_STYLE_OPTIONS } from "@/services/adaptive-learning-service";
import type {
  AcademicStream,
  EducationLevel,
  LearningStyleId,
  PreferredLanguage,
  StudyPaceId,
  UserRole,
} from "@/types/models";
import {
  ACADEMIC_STREAMS,
  COUNTRIES,
  GRADUATE_EXPERIENCE_BANDS,
  GRADUATE_GOALS,
  GRADUATE_QUALIFICATIONS,
  GRADUATE_STATUSES,
  isSeniorSecondary,
  NIGERIA_STATES,
  normalizeEducationLevel,
  SECONDARY_CLASSES,
  STREAM_SUBJECT_SUGGESTIONS,
  TERTIARY_INSTITUTION_TYPES,
  TERTIARY_LEVELS,
  TERTIARY_LOOKING_FOR,
} from "@/config/experience-tracks";

const LEVEL_CARDS: Array<{
  id: EducationLevel;
  title: string;
  subtitle: string;
  highlights: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: "Secondary",
    title: "Secondary School",
    subtitle: "JSS1 – SS3 & WAEC / JAMB / NECO Candidates",
    highlights: "CBT Mocks | Stream Subjects | Homework AI Tutor | Career Discovery",
    icon: BookOpen,
  },
  {
    id: "Undergraduate",
    title: "Higher Education (Tertiary)",
    subtitle: "University, Polytechnic & College Students",
    highlights: "Course Note AI Tutor | Internships & SIWES | Scholarships | Resume Studio",
    icon: GraduationCap,
  },
  {
    id: "Graduate",
    title: "Graduate & Young Professional",
    subtitle: "NYSC, Job Seekers, MSc/PhD & Early Career",
    highlights: "ATS Resume Auditor | Career Pivot Advisor | Global Fellowships | Mentors",
    icon: Briefcase,
  },
];

const LANGUAGES: Array<{ code: PreferredLanguage; label: string }> = [
  { code: "en", label: "English" },
  { code: "yo", label: "Yoruba" },
  { code: "ig", label: "Igbo" },
  { code: "ha", label: "Hausa" },
  { code: "pidgin", label: "Nigerian Pidgin" },
];

function OnboardingContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { firebaseUser, profile, loading } = useAuth();
  const [forceStudentFlow, setForceStudentFlow] = useState(false);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Step 1: Education Level + Location + Language (start empty)
  const [educationLevel, setEducationLevel] = useState<EducationLevel>("Secondary");
  const [country, setCountry] = useState("");
  const [stateName, setStateName] = useState("");
  const [city, setCity] = useState("");
  const [preferredLanguage, setPreferredLanguage] = useState<PreferredLanguage>("en");

  // Step 2A: Secondary
  const [currentClass, setCurrentClass] = useState("");
  const [academicStream, setAcademicStream] = useState<AcademicStream>("" as AcademicStream);
  const [currentSubjects, setCurrentSubjects] = useState<string[]>([]);
  const [customSubject, setCustomSubject] = useState("");
  const [careerPathChoice, setCareerPathChoice] = useState("");
  const [targetExams, setTargetExams] = useState<string[]>([]);
  const [targetExamYear, setTargetExamYear] = useState("");

  // Step 2B: Higher Education (Tertiary)
  const [institution, setInstitution] = useState("");
  const [institutionType, setInstitutionType] = useState("");
  const [discipline, setDiscipline] = useState("");
  const [currentLevel, setCurrentLevel] = useState("");
  const [currentCourses, setCurrentCourses] = useState<string[]>([]);
  const [courseInput, setCourseInput] = useState("");
  const [specialization, setSpecialization] = useState("");
  const [expectedGraduationYear, setExpectedGraduationYear] = useState("");
  const [lookingFor, setLookingFor] = useState<string[]>([]);

  // Step 2C: Graduate
  const [highestQualification, setHighestQualification] = useState("");
  const [primaryGoal, setPrimaryGoal] = useState("");
  const [skills, setSkills] = useState<string[]>([]);
  const [skillInput, setSkillInput] = useState("");
  const [employmentStatus, setEmploymentStatus] = useState("");
  const [currentJobTitle, setCurrentJobTitle] = useState("");
  const [currentCompany, setCurrentCompany] = useState("");
  const [yearsOfExperience, setYearsOfExperience] = useState("");
  const [targetRole, setTargetRole] = useState("");
  const [targetCountries, setTargetCountries] = useState<string[]>([]);

  // Step 3: Daily Study Goal + Learning Style DNA + Optional Invite Code
  const [dailyStudyGoalMins, setDailyStudyGoalMins] = useState(60);
  const [learningStyle, setLearningStyle] = useState<LearningStyleId | "">("");
  const [inviteCode, setInviteCode] = useState("");
  const hydratedProfileUidRef = useRef<string | null>(null);

  // Pre-fill existing profile values once per user so live snapshots don't overwrite typing
  useEffect(() => {
    if (!profile || hydratedProfileUidRef.current === profile.uid) return;
    hydratedProfileUidRef.current = profile.uid;
    if (profile.educationLevel) setEducationLevel(normalizeEducationLevel(profile.educationLevel));
    if (profile.country) setCountry(profile.country);
    if (profile.state) setStateName(profile.state);
    if (profile.city) setCity(profile.city);
    if (profile.preferredLanguage) {
      setPreferredLanguage(profile.preferredLanguage as PreferredLanguage);
    }
    if (profile.learningProfile?.learningStyle) {
      setLearningStyle(profile.learningProfile.learningStyle);
    }
    if (profile.dailyStudyGoalMins) {
      setDailyStudyGoalMins(profile.dailyStudyGoalMins);
    }
    if (profile.currentClass) setCurrentClass(profile.currentClass);
    if (profile.academicStream) setAcademicStream(profile.academicStream as AcademicStream);
    if (profile.currentSubjects && profile.currentSubjects.length > 0) {
      setCurrentSubjects(profile.currentSubjects);
    }
    if (profile.careerPathChoice) setCareerPathChoice(profile.careerPathChoice);
    if (profile.targetExams && profile.targetExams.length > 0) setTargetExams(profile.targetExams);
    if (profile.targetExamYear) setTargetExamYear(profile.targetExamYear);
    if (profile.institution) setInstitution(profile.institution);
    if (profile.institutionType) setInstitutionType(profile.institutionType);
    if (profile.discipline || profile.course) setDiscipline(profile.discipline || profile.course || "");
    if (profile.currentLevel) setCurrentLevel(profile.currentLevel);
    if (profile.currentCourses && profile.currentCourses.length > 0) {
      setCurrentCourses(profile.currentCourses);
    }
    if (profile.specialization) setSpecialization(profile.specialization);
    if (profile.expectedGraduationYear) setExpectedGraduationYear(profile.expectedGraduationYear);
    if (profile.lookingFor && profile.lookingFor.length > 0) setLookingFor(profile.lookingFor);
    if (profile.highestQualification) setHighestQualification(profile.highestQualification);
    if (profile.primaryGoal) setPrimaryGoal(profile.primaryGoal);
    if (profile.skills && profile.skills.length > 0) setSkills(profile.skills);
    if (profile.employmentStatus) setEmploymentStatus(profile.employmentStatus);
    if (profile.currentJobTitle) setCurrentJobTitle(profile.currentJobTitle);
    if (profile.currentCompany) setCurrentCompany(profile.currentCompany);
    if (profile.yearsOfExperience) setYearsOfExperience(profile.yearsOfExperience);
    if (profile.targetRole) setTargetRole(profile.targetRole);
    if (profile.targetCountries && profile.targetCountries.length > 0) {
      setTargetCountries(profile.targetCountries);
    }
    if (profile.dailyStudyGoalMins) setDailyStudyGoalMins(profile.dailyStudyGoalMins);
  }, [profile]);

  const isSS = isSeniorSecondary(currentClass);
  const suggestedSubjects = isSS
    ? STREAM_SUBJECT_SUGGESTIONS[academicStream] || STREAM_SUBJECT_SUGGESTIONS.Science
    : STREAM_SUBJECT_SUGGESTIONS.Junior;

  const toggleItem = (list: string[], setList: (v: string[]) => void, item: string) => {
    setList(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  };

  const handleStreamSelect = (stream: AcademicStream) => {
    setAcademicStream(stream);
    const defaults = STREAM_SUBJECT_SUGGESTIONS[stream] || [];
    setCurrentSubjects(defaults.slice(0, 6));
  };

  const addTag = (
    raw: string,
    list: string[],
    setList: (v: string[]) => void,
    clear: () => void
  ) => {
    const cleaned = raw.trim();
    if (!cleaned) return;
    if (!list.some((x) => x.toLowerCase() === cleaned.toLowerCase())) {
      setList([...list, cleaned]);
    }
    clear();
  };

  const validateStep2 = (): string | null => {
    if (!country.trim() || !stateName.trim() || !city.trim()) {
      return "Please select your country, state, and city.";
    }
    if (educationLevel === "Secondary") {
      if (!currentClass) return "Please select your current class.";
      if (isSS && !academicStream) return "Please select your Senior Secondary academic stream.";
      if (currentSubjects.length === 0) return "Please select or add at least one subject you are taking.";
    } else if (educationLevel === "Undergraduate") {
      if (!institution.trim()) return "Please enter your school / university / polytechnic name.";
      if (!discipline.trim()) return "Please enter your discipline or department.";
      if (!currentLevel) return "Please select your current academic level (e.g. 100 Level, ND1).";
      if (currentCourses.length === 0) {
        return "Please add at least one course you are currently taking this semester.";
      }
    } else if (educationLevel === "Graduate") {
      if (!discipline.trim()) return "Please enter your degree discipline.";
      if (!highestQualification) return "Please select your highest qualification.";
      if (!primaryGoal) return "Please choose your primary post-graduation goal.";
      if (skills.length === 0) return "Please add at least one skill to personalize your career tools.";
    }
    return null;
  };

  const handleComplete = async () => {
    if (!firebaseUser) {
      router.push("/sign-in");
      return;
    }
    const validationErr = validateStep2();
    if (validationErr) {
      setError(validationErr);
      setStep(2);
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const db = getFirebaseDb();
      const derivedPace: StudyPaceId =
        dailyStudyGoalMins <= 30
          ? "bite_sized"
          : dailyStudyGoalMins >= 90
            ? "deep_focus"
            : "balanced";

      const basePayload: Record<string, unknown> = {
        educationLevel,
        country: country.trim(),
        state: stateName.trim(),
        city: city.trim(),
        preferredLanguage,
        dailyStudyGoalMins,
        learningProfile: {
          learningStyle: learningStyle || "worked_examples",
          studyPace: derivedPace,
          dailyStudyMinutes: dailyStudyGoalMins,
          preferredLanguage,
          calibratedAt: new Date().toISOString(),
        },
        onboardingCompleted: true,
        profileCompleted: true,
        registrationSchemaVersion: 2,
        updatedAt: serverTimestamp(),
      };

      if (educationLevel === "Secondary") {
        Object.assign(basePayload, {
          currentClass,
          academicStream: isSS ? academicStream : "",
          currentSubjects,
          careerPathChoice: isSS ? careerPathChoice.trim() : "",
          targetExams,
          targetExamYear,
        });
      } else if (educationLevel === "Undergraduate") {
        Object.assign(basePayload, {
          institution: institution.trim(),
          institutionType,
          discipline: discipline.trim(),
          course: discipline.trim(),
          currentLevel,
          currentCourses,
          specialization: specialization.trim(),
          expectedGraduationYear,
          lookingFor,
        });
      } else {
        Object.assign(basePayload, {
          discipline: discipline.trim(),
          course: discipline.trim(),
          highestQualification,
          specialization: specialization.trim(),
          primaryGoal,
          skills,
          employmentStatus,
          currentJobTitle: currentJobTitle.trim(),
          currentCompany: currentCompany.trim(),
          yearsOfExperience,
          targetRole: targetRole.trim(),
          targetCountries,
        });
      }

      const cleanInvite = inviteCode.trim().toUpperCase();
      if (cleanInvite) {
        if (cleanInvite.startsWith("FAM-")) {
          await redeemFamilyCode(cleanInvite);
        } else {
          await joinSchoolByCode(cleanInvite);
        }
      }

      await setDoc(doc(db, "users", firebaseUser.uid), basePayload, { merge: true });

      router.push("/dashboard");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to save onboarding profile.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-brand" />
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <div className="max-w-md rounded-xl border bg-card p-8 text-center space-y-4">
          <h1 className="font-heading text-xl font-bold">Sign in to personalize your profile</h1>
          <p className="text-xs text-muted-foreground">
            Create an account or sign in to choose your High School, Higher Education, or Graduate track.
          </p>
          <div className="flex justify-center gap-3">
            <Link href="/sign-in" className="inline-flex min-h-[44px] items-center rounded-lg bg-brand px-5 py-2.5 text-xs font-semibold text-white">
              Sign In
            </Link>
            <Link href="/sign-up" className="inline-flex min-h-[44px] items-center rounded-lg border px-5 py-2.5 text-xs font-semibold">
              Sign Up
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const roleParam = (searchParams.get("role") || "").toLowerCase();
  const chooseRoleParam = searchParams.get("chooseRole") === "1";
  const resolvedRole = (roleParam || profile?.role || "").toLowerCase() as UserRole;
  const isNonStudentRole = ["parent", "institution_admin", "teacher", "sponsor", "mentor"].includes(
    resolvedRole
  );
  const needsRoleSelection =
    !forceStudentFlow &&
    profile?.roleSelectedAtSignup !== true &&
    (chooseRoleParam || (profile && profile.roleSelectedAtSignup === false));

  if (firebaseUser && !forceStudentFlow && (needsRoleSelection || isNonStudentRole)) {
    return (
      <RoleProfileOnboarding
        uid={firebaseUser.uid}
        email={firebaseUser.email || profile?.email || ""}
        profile={profile}
        initialRole={needsRoleSelection && !roleParam ? null : resolvedRole || null}
        allowRoleChange={chooseRoleParam || profile?.roleSelectedAtSignup === false}
        onSelectStudentRole={() => setForceStudentFlow(true)}
      />
    );
  }

  return (
    <div className="min-h-screen bg-background px-4 py-10">
      <div className="mx-auto max-w-3xl space-y-6">
        {/* Brand Header */}
        <div className="flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-2 font-heading text-xl font-bold text-foreground">
            <img src="/images/logo.png" alt="Akeko+" width={32} height={32} className="h-8 w-8 rounded-lg object-contain" />
            <span>Akeko<span className="text-brand dark:text-[#58b4ff]">+</span></span>
          </Link>
          <span className="rounded-full bg-brand-light px-3 py-1 text-xs font-semibold text-brand dark:text-[#58b4ff] tabular-nums">
            Step {step} of 3
          </span>
        </div>

        {/* Stepper */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {[
            { n: 1, label: "Education Level & Location" },
            { n: 2, label: `${educationLevel} Academic Profile` },
            { n: 3, label: "Study Rhythm & Launch" },
          ].map((item) => (
            <button
              key={item.n}
              type="button"
              onClick={() => setStep(item.n as 1 | 2 | 3)}
              className={`flex min-h-[44px] items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs font-semibold transition-colors ${
                step === item.n
                  ? "border-brand bg-brand-light text-brand dark:text-[#58b4ff]"
                  : step > item.n
                    ? "border-[#0f766e]/35 bg-[#0f766e]/10 text-[#0f766e] dark:border-[#34d399]/35 dark:text-[#34d399]"
                    : "bg-card text-muted-foreground"
              }`}
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-background font-mono text-xs">
                {step > item.n ? <Check className="h-3.5 w-3.5" /> : item.n}
              </span>
              <span className="truncate">{item.label}</span>
            </button>
          ))}
        </div>

        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs font-semibold text-red-600 dark:text-red-400">
            {error}
          </div>
        )}

        <div className="rounded-xl border bg-card p-6 sm:p-8 space-y-6">
          {/* STEP 1: EDUCATION LEVEL + LOCATION + LANGUAGE */}
          {step === 1 && (
            <div className="space-y-6">
              <div>
                <h1 className="font-heading text-2xl font-extrabold">
                  Which stage best describes you right now?
                </h1>
                <p className="mt-1 text-xs text-muted-foreground">
                  Akeko+ adapts your dashboard, AI Tutor, Exam Prep, Career Advisor, and
                  Opportunities specifically for your level.
                </p>
              </div>

              <div className="grid gap-3 md:grid-cols-3">
                {LEVEL_CARDS.map((card) => {
                  const Icon = card.icon;
                  const active = educationLevel === card.id;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => setEducationLevel(card.id)}
                      className={`flex flex-col rounded-2xl border p-4 text-left transition ${
                        active
                          ? "border-brand bg-brand-light/70 ring-2 ring-brand/40"
                          : "bg-background hover:border-brand/40"
                      }`}
                    >
                      <Icon className={`h-6 w-6 ${active ? "text-brand" : "text-muted-foreground"}`} />
                      <p className="mt-3 font-heading text-sm font-bold">{card.title}</p>
                      <p className="mt-1 text-xs font-medium text-muted-foreground">
                        {card.subtitle}
                      </p>
                      <p className="mt-3 border-t pt-2 text-xs leading-relaxed text-brand">
                        {card.highlights}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Location: Country, State, City */}
              <div className="space-y-3 border-t pt-5">
                <p className="flex items-center gap-1.5 text-xs font-bold">
                  <MapPin className="h-3.5 w-3.5 text-brand" /> Your Location
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label htmlFor="onb-country" className="text-xs font-semibold text-muted-foreground">Country</label>
                    <select
                      id="onb-country"
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="mt-1 min-h-[44px] w-full rounded-lg border bg-background px-3 py-2 text-xs font-semibold focus:border-brand focus:outline-none"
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
                    <label htmlFor="onb-state" className="text-xs font-semibold text-muted-foreground">State / Region</label>
                    {!country || country === "Nigeria" ? (
                      <select
                        id="onb-state"
                        value={stateName}
                        onChange={(e) => setStateName(e.target.value)}
                        className="mt-1 min-h-[44px] w-full rounded-lg border bg-background px-3 py-2 text-xs font-semibold focus:border-brand focus:outline-none"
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
                        id="onb-state"
                        value={stateName}
                        onChange={(e) => setStateName(e.target.value)}
                        placeholder="State / Province"
                        className="mt-1 min-h-[44px] w-full rounded-lg border bg-background px-3 py-2 text-xs focus:border-brand focus:outline-none"
                      />
                    )}
                  </div>

                  <div>
                    <label htmlFor="onb-city" className="text-xs font-semibold text-muted-foreground">City / Town</label>
                    <input
                      id="onb-city"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="e.g. Kaduna, Ikeja, Ibadan"
                      className="mt-1 min-h-[44px] w-full rounded-lg border bg-background px-3 py-2 text-xs focus:border-brand focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Preferred AI Tutor Language */}
              <div className="space-y-2">
                <label className="text-xs font-bold">Preferred AI Tutor &amp; Audio Language</label>
                <div className="flex flex-wrap gap-2">
                  {LANGUAGES.map((l) => (
                    <button
                      key={l.code}
                      type="button"
                      onClick={() => setPreferredLanguage(l.code)}
                      className={`min-h-[44px] rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
                        preferredLanguage === l.code
                          ? "border-brand bg-brand-light text-brand"
                          : "bg-background text-muted-foreground hover:border-brand/50"
                      }`}
                    >
                      {l.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Optional Institution / Family Invite Code */}
              <div className="space-y-2 border-t pt-4">
                <label htmlFor="onb-invite-code" className="flex items-center gap-1.5 text-xs font-bold">
                  <Building2 className="h-3.5 w-3.5 text-brand" /> Institution Class or Family Invite Code (Optional)
                </label>
                <input
                  id="onb-invite-code"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                  placeholder="e.g. QAC-SS3A (School invite) or FAM-7K9Q2 (Parent invite)"
                  className="min-h-[44px] w-full rounded-lg border bg-background px-3.5 py-2.5 font-mono text-xs uppercase focus:border-brand focus:outline-none"
                />
                <p className="text-xs text-muted-foreground">
                  Invited by your school or parent? Paste your code here to join your class or family hub automatically.
                </p>
              </div>
            </div>
          )}

          {/* STEP 2A: SECONDARY SCHOOL PROFILE */}
          {step === 2 && educationLevel === "Secondary" && (
            <div className="space-y-5">
              <div>
                <h2 className="font-heading text-xl font-extrabold">Secondary School Details</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Akeko+ AI will tailor tutoring, CBT past questions, and daily tasks to your exact
                  class, stream, and subject combination.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-bold">Current Class</label>
                  <select
                    value={currentClass}
                    onChange={(e) => {
                      const nextClass = e.target.value;
                      setCurrentClass(nextClass);
                      if (nextClass && !isSeniorSecondary(nextClass)) {
                        setCurrentSubjects(STREAM_SUBJECT_SUGGESTIONS.Junior.slice(0, 6));
                      }
                    }}
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-sm font-semibold focus:outline-none focus:border-brand"
                  >
                    <option value="">Select class</option>
                    {SECONDARY_CLASSES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold">Target Exam Year</label>
                  <input
                    value={targetExamYear}
                    onChange={(e) => setTargetExamYear(e.target.value)}
                    placeholder="e.g. 2026"
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-sm focus:outline-none focus:border-brand"
                  />
                </div>
              </div>

              {/* Conditional SS Stream Selector */}
              {isSS && (
                <div className="space-y-2">
                  <label className="text-xs font-bold">
                    Senior Secondary Stream (Science, Art, Humanities, or Commercial)
                  </label>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {ACADEMIC_STREAMS.map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => handleStreamSelect(st)}
                        className={`rounded-xl border py-2.5 text-xs font-bold transition ${
                          academicStream === st
                            ? "border-brand bg-brand text-white"
                            : "bg-background text-muted-foreground hover:border-brand/50"
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Current Subjects Taking */}
              <div className="space-y-2.5">
                <label className="text-xs font-bold">
                  Current Subjects You Are Taking ({currentSubjects.length} selected)
                </label>
                <div className="flex flex-wrap gap-2">
                  {Array.from(new Set([...suggestedSubjects, ...currentSubjects])).map((subj) => {
                    const active = currentSubjects.includes(subj);
                    return (
                      <button
                        key={subj}
                        type="button"
                        onClick={() => toggleItem(currentSubjects, setCurrentSubjects, subj)}
                        className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                          active
                            ? "border-brand bg-brand-light text-brand"
                            : "bg-background text-muted-foreground hover:border-brand/40"
                        }`}
                      >
                        {active ? (
                          <Check className="h-3 w-3" />
                        ) : (
                          <Plus className="h-3 w-3" />
                        )}
                        {subj}
                      </button>
                    );
                  })}
                </div>
                <div className="flex gap-2">
                  <input
                    value={customSubject}
                    onChange={(e) => setCustomSubject(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addTag(customSubject, currentSubjects, setCurrentSubjects, () =>
                          setCustomSubject("")
                        );
                      }
                    }}
                    placeholder="Add another subject (e.g. Data Processing, Technical Drawing)"
                    className="flex-1 rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      addTag(customSubject, currentSubjects, setCurrentSubjects, () =>
                        setCustomSubject("")
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-xl border bg-background px-3 py-2 text-xs font-bold hover:border-brand"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add
                  </button>
                </div>
              </div>

              {/* Target Exams */}
              <div className="space-y-2">
                <label className="text-xs font-bold">Target Exams</label>
                <div className="flex flex-wrap gap-2">
                  {["JAMB", "WAEC", "NECO", "BECE", "POST-UTME"].map((ex) => {
                    const active = targetExams.includes(ex);
                    return (
                      <button
                        key={ex}
                        type="button"
                        onClick={() => toggleItem(targetExams, setTargetExams, ex)}
                        className={`rounded-xl border px-3.5 py-1.5 text-xs font-bold transition ${
                          active
                            ? "border-purple-500 bg-purple-500/15 text-purple-700 dark:text-purple-300"
                            : "bg-background text-muted-foreground"
                        }`}
                      >
                        {ex}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Optional Career Path Choice for SS Students */}
              {isSS && (
                <div className="space-y-2 rounded-xl border border-brand/25 bg-brand-light/40 p-4">
                  <label htmlFor="onb-career-choice" className="flex items-center gap-1.5 text-xs font-bold">
                    <Compass className="h-4 w-4 text-brand" />
                    Career Path Choice (Optional)
                  </label>
                  <input
                    id="onb-career-choice"
                    value={careerPathChoice}
                    onChange={(e) => setCareerPathChoice(e.target.value)}
                    placeholder="e.g. Medicine & Surgery, Software Engineering, Law, Accounting (or leave blank)"
                    className="min-h-[44px] w-full rounded-lg border bg-background px-3.5 py-2.5 text-sm focus:border-brand focus:outline-none"
                  />
                  <p className="text-xs text-muted-foreground">
                    Not decided yet? Leave this blank — Akeko+ will notify you on your dashboard to
                    take the AI Career Advisor and discover the best path for your{" "}
                    <strong>{academicStream}</strong> subjects.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* STEP 2B: HIGHER EDUCATION (TERTIARY) PROFILE */}
          {step === 2 && educationLevel === "Undergraduate" && (
            <div className="space-y-5">
              <div>
                <h2 className="font-heading text-xl font-extrabold">Higher Education Details</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Tell us your school, discipline, semester courses, and specialization so your
                  workspace adapts to university/polytechnic life.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-bold">School / University / Polytechnic Name *</label>
                  <input
                    value={institution}
                    onChange={(e) => setInstitution(e.target.value)}
                    placeholder="e.g. Ahmadu Bello University, Zaria"
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-sm focus:outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold">Institution Type</label>
                  <select
                    value={institutionType}
                    onChange={(e) => setInstitutionType(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-sm font-semibold focus:outline-none focus:border-brand"
                  >
                    <option value="">Select institution type</option>
                    {TERTIARY_INSTITUTION_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold">Discipline / Department *</label>
                  <input
                    value={discipline}
                    onChange={(e) => setDiscipline(e.target.value)}
                    placeholder="e.g. Computer Science, Mechanical Engineering, Economics"
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-sm focus:outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold">Current Level</label>
                  <select
                    value={currentLevel}
                    onChange={(e) => setCurrentLevel(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-sm font-semibold focus:outline-none focus:border-brand"
                  >
                    <option value="">Select level</option>
                    {TERTIARY_LEVELS.map((lv) => (
                      <option key={lv} value={lv}>
                        {lv}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Courses Currently Taking */}
              <div className="space-y-2">
                <label className="text-xs font-bold">
                  Courses Currently Taking This Semester ({currentCourses.length})
                </label>
                <div className="flex gap-2">
                  <input
                    value={courseInput}
                    onChange={(e) => setCourseInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addTag(courseInput, currentCourses, setCurrentCourses, () =>
                          setCourseInput("")
                        );
                      }
                    }}
                    placeholder="e.g. CSC 301 Data Structures, MTH 302 Numerical Analysis"
                    className="flex-1 rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      addTag(courseInput, currentCourses, setCurrentCourses, () =>
                        setCourseInput("")
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-xl bg-brand px-3.5 py-2 text-xs font-bold text-white"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Course
                  </button>
                </div>
                {currentCourses.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {currentCourses.map((c) => (
                      <span
                        key={c}
                        className="inline-flex items-center gap-1.5 rounded-full bg-brand-light px-3 py-1 text-xs font-semibold text-brand"
                      >
                        {c}
                        <button
                          type="button"
                          onClick={() => setCurrentCourses(currentCourses.filter((x) => x !== c))}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Area of Specialization (Optional with Nudge) */}
              <div className="space-y-2 rounded-2xl border border-cyan-500/25 bg-cyan-500/5 p-4">
                <label className="flex items-center gap-1.5 text-xs font-bold">
                  <Compass className="h-4 w-4 text-cyan-500" />
                  Area of Specialization (Optional)
                </label>
                <input
                  value={specialization}
                  onChange={(e) => setSpecialization(e.target.value)}
                  placeholder="e.g. AI / Machine Learning, Corporate Law, Structural Engineering (or leave blank)"
                  className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm focus:outline-none focus:border-brand"
                />
                <p className="text-xs text-muted-foreground">
                  Don&apos;t have a specialization yet? Leave blank and Akeko+ will prompt you on
                  your dashboard to discover specializations within{" "}
                  <strong>{discipline || "your discipline"}</strong> using the AI Career Advisor.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-bold">Expected Graduation Year</label>
                  <input
                    value={expectedGraduationYear}
                    onChange={(e) => setExpectedGraduationYear(e.target.value)}
                    placeholder="e.g. 2028"
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2 text-sm focus:outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold">Opportunities You Want First</label>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {TERTIARY_LOOKING_FOR.map((item) => {
                      const active = lookingFor.includes(item);
                      return (
                        <button
                          key={item}
                          type="button"
                          onClick={() => toggleItem(lookingFor, setLookingFor, item)}
                          className={`min-h-[36px] rounded-md border px-2.5 py-1 text-xs font-semibold ${
                            active
                              ? "border-brand bg-brand-light text-brand"
                              : "bg-background text-muted-foreground"
                          }`}
                        >
                          {item}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 2C: GRADUATE / YOUNG PROFESSIONAL PROFILE */}
          {step === 2 && educationLevel === "Graduate" && (
            <div className="space-y-5">
              <div>
                <h2 className="font-heading text-xl font-extrabold">
                  Graduate &amp; Career Profile
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  We use this to personalize your ATS Resume Studio, Global Scholarships/Jobs, and
                  Professional Career Advisor.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-bold">Discipline / Degree Field *</label>
                  <input
                    value={discipline}
                    onChange={(e) => setDiscipline(e.target.value)}
                    placeholder="e.g. Electrical Engineering, Accounting, Biochemistry"
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-sm focus:outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold">Highest Qualification</label>
                  <select
                    value={highestQualification}
                    onChange={(e) => setHighestQualification(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-sm font-semibold focus:outline-none focus:border-brand"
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
                  <label className="text-xs font-bold">Area of Specialization</label>
                  <input
                    value={specialization}
                    onChange={(e) => setSpecialization(e.target.value)}
                    placeholder="e.g. Data Analytics, Public Health, Backend Engineering"
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-sm focus:outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold">Primary Goal</label>
                  <select
                    value={primaryGoal}
                    onChange={(e) => setPrimaryGoal(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-sm font-semibold focus:outline-none focus:border-brand"
                  >
                    <option value="">Select primary goal</option>
                    {GRADUATE_GOALS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Skills Tag Builder */}
              <div className="space-y-2">
                <label className="text-xs font-bold">Your Core Skills * ({skills.length})</label>
                <div className="flex gap-2">
                  <input
                    value={skillInput}
                    onChange={(e) => setSkillInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addTag(skillInput, skills, setSkills, () => setSkillInput(""));
                      }
                    }}
                    placeholder="Type a skill and press Enter (e.g. Python, Financial Modeling, Project Management)"
                    className="flex-1 rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      addTag(skillInput, skills, setSkills, () => setSkillInput(""))
                    }
                    className="inline-flex items-center gap-1 rounded-xl bg-brand px-3.5 py-2 text-xs font-bold text-white"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add
                  </button>
                </div>
                {skills.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {skills.map((s) => (
                      <span
                        key={s}
                        className="inline-flex items-center gap-1.5 rounded-full bg-brand-light px-3 py-1 text-xs font-semibold text-brand"
                      >
                        {s}
                        <button
                          type="button"
                          onClick={() => setSkills(skills.filter((x) => x !== s))}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Current Job & Experience */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-bold">Current Status</label>
                  <select
                    value={employmentStatus}
                    onChange={(e) => setEmploymentStatus(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-sm font-semibold focus:outline-none focus:border-brand"
                  >
                    <option value="">Select status</option>
                    {GRADUATE_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold">Years of Experience</label>
                  <select
                    value={yearsOfExperience}
                    onChange={(e) => setYearsOfExperience(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-sm font-semibold focus:outline-none focus:border-brand"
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
                  <label className="text-xs font-bold">Current Job Title (Optional)</label>
                  <input
                    value={currentJobTitle}
                    onChange={(e) => setCurrentJobTitle(e.target.value)}
                    placeholder="e.g. Junior Analyst, NYSC Teacher (leave blank if none)"
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-sm focus:outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold">Current Organization (Optional)</label>
                  <input
                    value={currentCompany}
                    onChange={(e) => setCurrentCompany(e.target.value)}
                    placeholder="e.g. Company or PPA name"
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-sm focus:outline-none focus:border-brand"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-bold">Target Next Role / Program (Optional)</label>
                  <input
                    value={targetRole}
                    onChange={(e) => setTargetRole(e.target.value)}
                    placeholder="e.g. Product Manager, MSc Data Science"
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-sm focus:outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold">Target Opportunity Countries</label>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {["Nigeria", "United Kingdom", "Canada", "Germany", "United States", "Remote Global"].map(
                      (c) => {
                        const active = targetCountries.includes(c);
                        return (
                          <button
                            key={c}
                            type="button"
                            onClick={() => toggleItem(targetCountries, setTargetCountries, c)}
                            className={`min-h-[36px] rounded-md border px-2.5 py-1 text-xs font-semibold ${
                              active
                                ? "border-brand bg-brand-light text-brand"
                                : "bg-background text-muted-foreground"
                            }`}
                          >
                            {c}
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: DAILY STUDY RHYTHM & REVIEW */}
          {step === 3 && (
            <div className="space-y-6">
              <div>
                <h2 className="font-heading text-xl font-extrabold">
                  Set Your Daily Study / Career Growth Rhythm
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Helps Akeko+ calibrate your Study Goals, AI Syllabus pace, and weekly reminders.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {[
                  { mins: 30, label: "30 mins / day", desc: "Steady daily momentum" },
                  { mins: 60, label: "60 mins / day", desc: "Recommended target" },
                  { mins: 90, label: "90+ mins / day", desc: "Intensive exam / job sprint" },
                ].map((opt) => (
                  <button
                    key={opt.mins}
                    type="button"
                    onClick={() => setDailyStudyGoalMins(opt.mins)}
                    className={`rounded-2xl border p-4 text-left transition ${
                      dailyStudyGoalMins === opt.mins
                        ? "border-brand bg-brand-light/70 ring-1 ring-brand"
                        : "bg-background hover:border-brand/40"
                    }`}
                  >
                    <Clock className="h-4 w-4 text-brand" />
                    <p className="mt-2 font-heading text-sm font-bold">{opt.label}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{opt.desc}</p>
                  </button>
                ))}
              </div>

              <div className="space-y-2.5">
                <div>
                  <label className="text-xs font-bold text-foreground">
                    How Do You Learn Fastest? (Learning DNA)
                  </label>
                  <p className="text-[11px] text-muted-foreground">
                    Akeko AI automatically adapts Tutor lessons and Voice explanations to fit how you learn best.
                  </p>
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {LEARNING_STYLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setLearningStyle(opt.id)}
                      className={`rounded-xl border p-3 text-left transition ${
                        learningStyle === opt.id
                          ? "border-brand bg-brand-light/70 ring-1 ring-brand"
                          : "bg-background hover:border-brand/40"
                      }`}
                    >
                      <p className="text-xs font-bold text-foreground">{opt.label}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">{opt.description}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border bg-background p-5 space-y-2 text-xs">
                <p className="flex items-center gap-1.5 font-heading text-sm font-bold text-highlight">
                  <CheckCircle2 className="h-4 w-4" /> Your Personalized Akeko+ Track Summary
                </p>
                <p>
                  <strong>Education Level:</strong> {educationLevel} ({city ? `${city}, ` : ""}
                  {stateName}, {country})
                </p>
                {educationLevel === "Secondary" && (
                  <>
                    <p>
                      <strong>Class &amp; Stream:</strong> {currentClass}
                      {isSS ? ` (${academicStream})` : ""} — <strong>Subjects:</strong>{" "}
                      {currentSubjects.join(", ")}
                    </p>
                    {isSS && !careerPathChoice.trim() && (
                      <p className="text-brand">
                        Career path not set yet — we&apos;ll add a Career Advisor discovery card
                        to your Dashboard.
                      </p>
                    )}
                  </>
                )}
                {educationLevel === "Undergraduate" && (
                  <>
                    <p>
                      <strong>Institution:</strong> {institution} ({currentLevel}, {discipline})
                    </p>
                    {!specialization.trim() && (
                      <p className="text-brand">
                        Specialization not set yet — we&apos;ll prompt you on your Dashboard to
                        discover your specialization in {discipline} via AI Career Advisor.
                      </p>
                    )}
                  </>
                )}
                {educationLevel === "Graduate" && (
                  <p>
                    <strong>Profile:</strong> {highestQualification} in {discipline} — Goal:{" "}
                    {primaryGoal}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Footer Navigation */}
          <div className="flex items-center justify-between border-t pt-4">
            <button
              type="button"
              disabled={step === 1}
              onClick={() => {
                setError(null);
                setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3) : s));
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-4 py-2.5 text-xs font-semibold disabled:opacity-40"
            >
              <ArrowLeft className="h-4 w-4" /> Back
            </button>

            {step < 3 ? (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  if (step === 2) {
                    const err = validateStep2();
                    if (err) {
                      setError(err);
                      return;
                    }
                  }
                  setStep((s) => ((s + 1) as 1 | 2 | 3));
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-brand px-6 py-2.5 text-xs font-semibold text-white hover:bg-brand-dark"
              >
                Continue <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={handleComplete}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-brand px-6 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-brand-dark disabled:opacity-50"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                {saving ? "Saving Profile..." : "Launch My Personalized Workspace"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background">
          <Loader2 className="h-6 w-6 animate-spin text-brand" />
        </div>
      }
    >
      <OnboardingContent />
    </Suspense>
  );
}
