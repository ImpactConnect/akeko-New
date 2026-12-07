"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { doc, serverTimestamp, setDoc } from "firebase/firestore";
import {
  GraduationCap,
  BookOpen,
  Briefcase,
  ArrowRight,
  ArrowLeft,
  Sparkles,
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
import { getFirebaseDb } from "@/lib/firebase/client";
import { joinSchoolByCode } from "@/services/institution-web-service";
import { redeemFamilyCode } from "@/services/parent-web-service";
import type { AcademicStream, EducationLevel, PreferredLanguage } from "@/types/models";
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
    highlights: "CBT Mocks · Stream Subjects · Homework AI Tutor · Career Discovery",
    icon: BookOpen,
  },
  {
    id: "Undergraduate",
    title: "Higher Education (Tertiary)",
    subtitle: "University, Polytechnic & College Students",
    highlights: "Course Note AI Tutor · Internships & SIWES · Scholarships · Resume Studio",
    icon: GraduationCap,
  },
  {
    id: "Graduate",
    title: "Graduate & Young Professional",
    subtitle: "NYSC, Job Seekers, MSc/PhD & Early Career",
    highlights: "ATS Resume Auditor · Career Pivot Advisor · Global Fellowships · Mentors",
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

export default function StudentOnboardingPage() {
  const router = useRouter();
  const { firebaseUser, profile, loading } = useAuth();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Step 1: Education Level + Location + Language
  const [educationLevel, setEducationLevel] = useState<EducationLevel>("Secondary");
  const [country, setCountry] = useState("Nigeria");
  const [stateName, setStateName] = useState("Lagos");
  const [city, setCity] = useState("");
  const [preferredLanguage, setPreferredLanguage] = useState<PreferredLanguage>("en");

  // Step 2A: Secondary
  const [currentClass, setCurrentClass] = useState("SS3");
  const [academicStream, setAcademicStream] = useState<AcademicStream>("Science");
  const [currentSubjects, setCurrentSubjects] = useState<string[]>([
    "English",
    "Mathematics",
    "Physics",
    "Chemistry",
    "Biology",
  ]);
  const [customSubject, setCustomSubject] = useState("");
  const [careerPathChoice, setCareerPathChoice] = useState("");
  const [targetExams, setTargetExams] = useState<string[]>(["JAMB", "WAEC"]);
  const [targetExamYear, setTargetExamYear] = useState(String(new Date().getFullYear()));

  // Step 2B: Higher Education (Tertiary)
  const [institution, setInstitution] = useState("");
  const [institutionType, setInstitutionType] = useState("University");
  const [discipline, setDiscipline] = useState("");
  const [currentLevel, setCurrentLevel] = useState("200 Level");
  const [currentCourses, setCurrentCourses] = useState<string[]>([]);
  const [courseInput, setCourseInput] = useState("");
  const [specialization, setSpecialization] = useState("");
  const [expectedGraduationYear, setExpectedGraduationYear] = useState("2028");
  const [lookingFor, setLookingFor] = useState<string[]>([
    "Internships / SIWES",
    "Undergraduate Scholarships",
  ]);

  // Step 2C: Graduate
  const [highestQualification, setHighestQualification] = useState("B.Sc / B.A / B.Eng / B.Tech");
  const [primaryGoal, setPrimaryGoal] = useState("Land a High-Growth Job");
  const [skills, setSkills] = useState<string[]>([]);
  const [skillInput, setSkillInput] = useState("");
  const [employmentStatus, setEmploymentStatus] = useState("Actively Job Seeking");
  const [currentJobTitle, setCurrentJobTitle] = useState("");
  const [currentCompany, setCurrentCompany] = useState("");
  const [yearsOfExperience, setYearsOfExperience] = useState("0 years (Fresh Graduate / NYSC)");
  const [targetRole, setTargetRole] = useState("");
  const [targetCountries, setTargetCountries] = useState<string[]>(["Nigeria", "United Kingdom"]);

  // Step 3: Daily Study Goal + Optional Institution / Family Invite Code
  const [dailyStudyGoalMins, setDailyStudyGoalMins] = useState(60);
  const [inviteCode, setInviteCode] = useState("");

  // Pre-fill existing profile values if returning to edit
  useEffect(() => {
    if (!profile) return;
    if (profile.educationLevel) setEducationLevel(normalizeEducationLevel(profile.educationLevel));
    if (profile.country) setCountry(profile.country);
    if (profile.state) setStateName(profile.state);
    if (profile.city) setCity(profile.city);
    if (profile.preferredLanguage) {
      setPreferredLanguage(profile.preferredLanguage as PreferredLanguage);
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
    if (educationLevel === "Secondary") {
      if (!stateName.trim() || !city.trim()) return "Please enter your state and city.";
      if (currentSubjects.length === 0) return "Please select or add at least one subject you are taking.";
    } else if (educationLevel === "Undergraduate") {
      if (!stateName.trim() || !city.trim()) return "Please enter your state and city.";
      if (!institution.trim()) return "Please enter your school / university / polytechnic name.";
      if (!discipline.trim()) return "Please enter your discipline or department.";
      if (currentCourses.length === 0) {
        return "Please add at least one course you are currently taking this semester.";
      }
    } else if (educationLevel === "Graduate") {
      if (!stateName.trim() || !city.trim()) return "Please enter your state and city.";
      if (!discipline.trim()) return "Please enter your degree discipline.";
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
      const basePayload: Record<string, unknown> = {
        educationLevel,
        country: country.trim(),
        state: stateName.trim(),
        city: city.trim(),
        preferredLanguage,
        dailyStudyGoalMins,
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

      await setDoc(doc(db, "users", firebaseUser.uid), basePayload, { merge: true });

      const cleanInvite = inviteCode.trim().toUpperCase();
      if (cleanInvite) {
        if (cleanInvite.startsWith("FAM-")) {
          await redeemFamilyCode(cleanInvite);
        } else {
          await joinSchoolByCode(cleanInvite);
        }
      }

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
        <div className="max-w-md rounded-3xl border bg-card p-8 text-center space-y-4">
          <h1 className="font-heading text-xl font-extrabold">Sign in to personalize your profile</h1>
          <p className="text-xs text-muted-foreground">
            Create an account or sign in to choose your Secondary, Higher Education, or Graduate track.
          </p>
          <div className="flex justify-center gap-3">
            <Link href="/sign-in" className="rounded-xl bg-brand px-5 py-2.5 text-xs font-bold text-white">
              Sign In
            </Link>
            <Link href="/sign-up" className="rounded-xl border px-5 py-2.5 text-xs font-bold">
              Sign Up
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background px-4 py-10">
      <div className="mx-auto max-w-3xl space-y-6">
        {/* Brand Header */}
        <div className="flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-2 font-heading text-xl font-extrabold">
            <img src="/images/logo.png" alt="Akeko+" className="h-8 w-8 rounded-lg" />
            Akeko<span className="ai-gradient-text">+</span>
          </Link>
          <span className="rounded-full bg-brand-light px-3 py-1 text-xs font-bold text-brand">
            Step {step} of 3 · Personalize Your Experience
          </span>
        </div>

        {/* Stepper */}
        <div className="grid grid-cols-3 gap-2">
          {[
            { n: 1, label: "Education Level & Location" },
            { n: 2, label: `${educationLevel} Academic Profile` },
            { n: 3, label: "Study Rhythm & Launch" },
          ].map((item) => (
            <button
              key={item.n}
              type="button"
              onClick={() => setStep(item.n as 1 | 2 | 3)}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-bold transition ${
                step === item.n
                  ? "border-brand bg-brand-light text-brand"
                  : step > item.n
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : "bg-card text-muted-foreground"
              }`}
            >
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-background text-[10px]">
                {step > item.n ? "✓" : item.n}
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

        <div className="rounded-3xl border bg-card p-6 sm:p-8 shadow-xl space-y-6">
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
                      <p className="mt-3 font-heading text-sm font-extrabold">{card.title}</p>
                      <p className="mt-1 text-[11px] font-medium text-muted-foreground">
                        {card.subtitle}
                      </p>
                      <p className="mt-3 border-t pt-2 text-[10px] leading-relaxed text-brand">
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
                    <label className="text-[11px] font-semibold text-muted-foreground">Country</label>
                    <select
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="mt-1 w-full rounded-xl border bg-background px-3 py-2.5 text-xs font-semibold outline-none focus:border-brand"
                    >
                      {COUNTRIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-muted-foreground">State / Region</label>
                    {country === "Nigeria" ? (
                      <select
                        value={stateName}
                        onChange={(e) => setStateName(e.target.value)}
                        className="mt-1 w-full rounded-xl border bg-background px-3 py-2.5 text-xs font-semibold outline-none focus:border-brand"
                      >
                        {NIGERIA_STATES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        value={stateName}
                        onChange={(e) => setStateName(e.target.value)}
                        placeholder="State / Province"
                        className="mt-1 w-full rounded-xl border bg-background px-3 py-2.5 text-xs outline-none focus:border-brand"
                      />
                    )}
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-muted-foreground">City / Town</label>
                    <input
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="e.g. Kaduna, Ikeja, Ibadan"
                      className="mt-1 w-full rounded-xl border bg-background px-3 py-2.5 text-xs outline-none focus:border-brand"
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
                      className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                        preferredLanguage === l.code
                          ? "border-cyan-500 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300"
                          : "bg-background text-muted-foreground hover:border-cyan-500/40"
                      }`}
                    >
                      {l.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Optional Institution / Family Invite Code */}
              <div className="space-y-2 border-t pt-4">
                <label className="flex items-center gap-1.5 text-xs font-bold">
                  <Building2 className="h-3.5 w-3.5 text-brand" /> Institution Class or Family Invite Code (Optional)
                </label>
                <input
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                  placeholder="e.g. QAC-SS3A (School invite) or FAM-7K9Q2 (Parent invite)"
                  className="w-full rounded-xl border bg-background px-3.5 py-2.5 font-mono text-xs uppercase outline-none focus:border-brand"
                />
                <p className="text-[11px] text-muted-foreground">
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
                      if (!isSeniorSecondary(nextClass)) {
                        setCurrentSubjects(STREAM_SUBJECT_SUGGESTIONS.Junior.slice(0, 6));
                      }
                    }}
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-sm font-semibold outline-none focus:border-brand"
                  >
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
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-sm outline-none focus:border-brand"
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
                        className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                          active
                            ? "border-brand bg-brand-light text-brand"
                            : "bg-background text-muted-foreground hover:border-brand/40"
                        }`}
                      >
                        {active ? "✓ " : "+ "}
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
                    className="flex-1 rounded-xl border bg-background px-3 py-2 text-xs outline-none focus:border-brand"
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
                <div className="space-y-2 rounded-2xl border border-amber-500/25 bg-amber-500/5 p-4">
                  <label className="flex items-center gap-1.5 text-xs font-bold">
                    <Compass className="h-4 w-4 text-amber-500" />
                    Career Path Choice (Optional)
                  </label>
                  <input
                    value={careerPathChoice}
                    onChange={(e) => setCareerPathChoice(e.target.value)}
                    placeholder="e.g. Medicine & Surgery, Software Engineering, Law, Accounting (or leave blank)"
                    className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm outline-none focus:border-brand"
                  />
                  <p className="text-[11px] text-muted-foreground">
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
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-sm outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold">Institution Type</label>
                  <select
                    value={institutionType}
                    onChange={(e) => setInstitutionType(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-sm font-semibold outline-none focus:border-brand"
                  >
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
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-sm outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold">Current Level</label>
                  <select
                    value={currentLevel}
                    onChange={(e) => setCurrentLevel(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-sm font-semibold outline-none focus:border-brand"
                  >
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
                    className="flex-1 rounded-xl border bg-background px-3 py-2 text-xs outline-none focus:border-brand"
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
                  className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm outline-none focus:border-brand"
                />
                <p className="text-[11px] text-muted-foreground">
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
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2 text-sm outline-none focus:border-brand"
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
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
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
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-sm outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold">Highest Qualification</label>
                  <select
                    value={highestQualification}
                    onChange={(e) => setHighestQualification(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-sm font-semibold outline-none focus:border-brand"
                  >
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
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-sm outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold">Primary Goal</label>
                  <select
                    value={primaryGoal}
                    onChange={(e) => setPrimaryGoal(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-sm font-semibold outline-none focus:border-brand"
                  >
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
                    className="flex-1 rounded-xl border bg-background px-3 py-2 text-xs outline-none focus:border-brand"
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
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-sm font-semibold outline-none focus:border-brand"
                  >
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
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-sm font-semibold outline-none focus:border-brand"
                  >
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
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-sm outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold">Current Organization (Optional)</label>
                  <input
                    value={currentCompany}
                    onChange={(e) => setCurrentCompany(e.target.value)}
                    placeholder="e.g. Company or PPA name"
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-sm outline-none focus:border-brand"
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
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-sm outline-none focus:border-brand"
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
                            className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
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

              <div className="grid grid-cols-3 gap-3">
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
                    <p className="mt-2 font-heading text-sm font-extrabold">{opt.label}</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">{opt.desc}</p>
                  </button>
                ))}
              </div>

              <div className="rounded-2xl border bg-background p-5 space-y-2 text-xs">
                <p className="flex items-center gap-1.5 font-heading text-sm font-bold text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" /> Your Personalized Akeko+ Track Summary
                </p>
                <p>
                  <strong>Education Level:</strong> {educationLevel} · {city ? `${city}, ` : ""}
                  {stateName}, {country}
                </p>
                {educationLevel === "Secondary" && (
                  <>
                    <p>
                      <strong>Class &amp; Stream:</strong> {currentClass}
                      {isSS ? ` (${academicStream})` : ""} · <strong>Subjects:</strong>{" "}
                      {currentSubjects.join(", ")}
                    </p>
                    {isSS && !careerPathChoice.trim() && (
                      <p className="text-amber-600 dark:text-amber-400">
                        • Career path not set yet — we&apos;ll add a Career Advisor discovery card
                        to your Dashboard.
                      </p>
                    )}
                  </>
                )}
                {educationLevel === "Undergraduate" && (
                  <>
                    <p>
                      <strong>Institution:</strong> {institution} ({currentLevel} · {discipline})
                    </p>
                    {!specialization.trim() && (
                      <p className="text-cyan-600 dark:text-cyan-400">
                        • Specialization not set yet — we&apos;ll prompt you on your Dashboard to
                        discover your specialization in {discipline} via AI Career Advisor.
                      </p>
                    )}
                  </>
                )}
                {educationLevel === "Graduate" && (
                  <p>
                    <strong>Profile:</strong> {highestQualification} in {discipline} · Goal:{" "}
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
              className="inline-flex items-center gap-1.5 rounded-xl border px-4 py-2.5 text-xs font-semibold disabled:opacity-40"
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
                className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-6 py-2.5 text-xs font-bold text-white hover:bg-brand-dark"
              >
                Continue <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={handleComplete}
                className="ai-gradient-bg inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-xs font-bold text-white shadow-md disabled:opacity-50"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {saving ? "Saving Profile..." : "Launch My Personalized Workspace"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
