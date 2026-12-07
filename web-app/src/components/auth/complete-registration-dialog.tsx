"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { doc, serverTimestamp, setDoc } from "firebase/firestore";
import {
  AlertTriangle,
  BookOpen,
  Briefcase,
  CheckCircle2,
  Compass,
  GraduationCap,
  Loader2,
  LogOut,
  MapPin,
  Plus,
  Sparkles,
  X,
  Building2,
} from "lucide-react";
import { getFirebaseDb } from "@/lib/firebase/client";
import { joinSchoolByCode } from "@/services/institution-web-service";
import { redeemFamilyCode } from "@/services/parent-web-service";
import type {
  AcademicStream,
  AkekoUser,
  EducationLevel,
  PreferredLanguage,
} from "@/types/models";
import {
  ACADEMIC_STREAMS,
  COUNTRIES,
  getRegistrationCompleteness,
  GRADUATE_EXPERIENCE_BANDS,
  GRADUATE_GOALS,
  GRADUATE_QUALIFICATIONS,
  GRADUATE_STATUSES,
  isSeniorSecondary,
  NIGERIA_STATES,
  SECONDARY_CLASSES,
  STREAM_SUBJECT_SUGGESTIONS,
  TERTIARY_INSTITUTION_TYPES,
  TERTIARY_LEVELS,
  TERTIARY_LOOKING_FOR,
} from "@/config/experience-tracks";

const EXEMPT_PATH_PREFIXES = ["/sign-in", "/sign-up", "/onboarding", "/p/"];

const LANGUAGES: Array<{ code: PreferredLanguage; label: string }> = [
  { code: "en", label: "English" },
  { code: "yo", label: "Yoruba" },
  { code: "ig", label: "Igbo" },
  { code: "ha", label: "Hausa" },
  { code: "pidgin", label: "Pidgin" },
];

export function CompleteRegistrationDialog({
  uid,
  profile,
  onSignOut,
}: {
  uid: string;
  profile: AkekoUser;
  onSignOut: () => Promise<void>;
}) {
  const pathname = usePathname() || "";
  const completeness = useMemo(() => getRegistrationCompleteness(profile), [profile]);

  const isExemptRoute = EXEMPT_PATH_PREFIXES.some((prefix) =>
    pathname.startsWith(prefix)
  );

  // Core state
  const [educationLevel, setEducationLevel] = useState<EducationLevel>(
    completeness.normalizedLevel
  );
  const [country, setCountry] = useState("Nigeria");
  const [stateName, setStateName] = useState("");
  const [city, setCity] = useState("");
  const [preferredLanguage, setPreferredLanguage] = useState<PreferredLanguage>("en");

  // Secondary
  const [currentClass, setCurrentClass] = useState("SS3");
  const [academicStream, setAcademicStream] = useState<AcademicStream>("Science");
  const [currentSubjects, setCurrentSubjects] = useState<string[]>([
    "English",
    "Mathematics",
    "Physics",
    "Chemistry",
  ]);
  const [customSubject, setCustomSubject] = useState("");
  const [careerPathChoice, setCareerPathChoice] = useState("");
  const [targetExams, setTargetExams] = useState<string[]>(["JAMB", "WAEC"]);

  // Undergraduate / Tertiary
  const [institution, setInstitution] = useState("");
  const [institutionType, setInstitutionType] = useState("University");
  const [discipline, setDiscipline] = useState("");
  const [currentLevel, setCurrentLevel] = useState("200 Level");
  const [currentCourses, setCurrentCourses] = useState<string[]>([]);
  const [courseInput, setCourseInput] = useState("");
  const [specialization, setSpecialization] = useState("");
  const [lookingFor, setLookingFor] = useState<string[]>([
    "Internships / SIWES",
    "Undergraduate Scholarships",
  ]);

  // Graduate
  const [highestQualification, setHighestQualification] = useState(
    "B.Sc / B.A / B.Eng / B.Tech"
  );
  const [primaryGoal, setPrimaryGoal] = useState("Land a High-Growth Job");
  const [skills, setSkills] = useState<string[]>([]);
  const [skillInput, setSkillInput] = useState("");
  const [employmentStatus, setEmploymentStatus] = useState("Actively Job Seeking");
  const [currentJobTitle, setCurrentJobTitle] = useState("");
  const [currentCompany, setCurrentCompany] = useState("");
  const [yearsOfExperience, setYearsOfExperience] = useState(
    "0 years (Fresh Graduate / NYSC)"
  );
  const [targetRole, setTargetRole] = useState("");

  const [dailyStudyGoalMins, setDailyStudyGoalMins] = useState(60);
  const [inviteCode, setInviteCode] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sync any pre-existing values from Firestore profile
  useEffect(() => {
    setEducationLevel(completeness.normalizedLevel);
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
    if (profile.targetExams && profile.targetExams.length > 0) {
      setTargetExams(profile.targetExams);
    }
    if (profile.institution) setInstitution(profile.institution);
    if (profile.institutionType) setInstitutionType(profile.institutionType);
    if (profile.discipline || profile.course) {
      setDiscipline(profile.discipline || profile.course || "");
    }
    if (profile.currentLevel) setCurrentLevel(profile.currentLevel);
    if (profile.currentCourses && profile.currentCourses.length > 0) {
      setCurrentCourses(profile.currentCourses);
    }
    if (profile.specialization) setSpecialization(profile.specialization);
    if (profile.lookingFor && profile.lookingFor.length > 0) {
      setLookingFor(profile.lookingFor);
    }
    if (profile.highestQualification) setHighestQualification(profile.highestQualification);
    if (profile.primaryGoal) setPrimaryGoal(profile.primaryGoal);
    if (profile.skills && profile.skills.length > 0) setSkills(profile.skills);
    if (profile.employmentStatus) setEmploymentStatus(profile.employmentStatus);
    if (profile.currentJobTitle) setCurrentJobTitle(profile.currentJobTitle);
    if (profile.currentCompany) setCurrentCompany(profile.currentCompany);
    if (profile.yearsOfExperience) setYearsOfExperience(profile.yearsOfExperience);
    if (profile.targetRole) setTargetRole(profile.targetRole);
    if (profile.dailyStudyGoalMins) setDailyStudyGoalMins(profile.dailyStudyGoalMins);
  }, [profile, completeness.normalizedLevel]);

  if (completeness.complete || isExemptRoute) {
    return null;
  }

  const isSS = isSeniorSecondary(currentClass);
  const suggestedSubjects = isSS
    ? STREAM_SUBJECT_SUGGESTIONS[academicStream] || STREAM_SUBJECT_SUGGESTIONS.Science
    : STREAM_SUBJECT_SUGGESTIONS.Junior;

  function toggleList(list: string[], setList: (v: string[]) => void, item: string) {
    setList(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  }

  function appendTag(
    raw: string,
    list: string[],
    setList: (v: string[]) => void,
    clear: () => void
  ) {
    const cleaned = raw.trim();
    if (!cleaned) return;
    if (!list.some((x) => x.toLowerCase() === cleaned.toLowerCase())) {
      setList([...list, cleaned]);
    }
    clear();
  }

  async function handleSaveAndContinue(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!country.trim() || !stateName.trim() || !city.trim()) {
      setError("Please select your Country, State, and City.");
      return;
    }

    if (educationLevel === "Secondary") {
      if (!currentClass) {
        setError("Please select your current class.");
        return;
      }
      if (currentSubjects.length === 0) {
        setError("Please choose at least one subject you are currently taking.");
        return;
      }
    } else if (educationLevel === "Undergraduate") {
      if (!institution.trim()) {
        setError("Please enter your university, polytechnic, or college name.");
        return;
      }
      if (!discipline.trim()) {
        setError("Please enter your discipline / department.");
        return;
      }
      if (currentCourses.length === 0) {
        setError("Please add at least one course you are currently taking (e.g. CSC 201).");
        return;
      }
    } else {
      if (!discipline.trim()) {
        setError("Please enter your degree discipline.");
        return;
      }
      if (skills.length === 0) {
        setError("Please add at least one skill so we can personalize your career tools.");
        return;
      }
    }

    setSaving(true);
    try {
      const db = getFirebaseDb();
      const payload: Record<string, unknown> = {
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
        Object.assign(payload, {
          currentClass,
          academicStream: isSS ? academicStream : "",
          currentSubjects,
          careerPathChoice: isSS ? careerPathChoice.trim() : "",
          targetExams,
        });
      } else if (educationLevel === "Undergraduate") {
        Object.assign(payload, {
          institution: institution.trim(),
          institutionType,
          discipline: discipline.trim(),
          course: discipline.trim(),
          currentLevel,
          currentCourses,
          specialization: specialization.trim(),
          lookingFor,
        });
      } else {
        Object.assign(payload, {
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
        });
      }

      await setDoc(doc(db, "users", uid), payload, { merge: true });

      const cleanInvite = inviteCode.trim().toUpperCase();
      if (cleanInvite) {
        if (cleanInvite.startsWith("FAM-")) {
          await redeemFamilyCode(cleanInvite);
        } else {
          await joinSchoolByCode(cleanInvite);
        }
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not save your updated registration details."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="complete-reg-title"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-md"
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border bg-card shadow-2xl">
        {/* Top Enforcement Banner */}
        <div className="border-b bg-gradient-to-r from-brand/15 via-cyan-500/10 to-emerald-500/10 px-6 py-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-3 py-1 text-[11px] font-extrabold text-amber-800 dark:text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5" /> Action Required · Updated Akeko+ Experience
              </span>
              <h2
                id="complete-reg-title"
                className="mt-2 font-heading text-xl font-extrabold text-foreground"
              >
                Complete Your Registration Before Proceeding
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                We upgraded Akeko+ so your AI Tutor, CBT exams, opportunities, and study tools
                adapt strictly to your education stage. Complete the missing details below to
                unlock your tailored workspace.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl border bg-background px-3 py-1.5 text-[11px] font-semibold text-muted-foreground hover:text-red-500"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign out
            </button>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-foreground">Missing details:</span>
            {completeness.missingLabels.map((lbl) => (
              <span
                key={lbl}
                className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300"
              >
                {lbl}
              </span>
            ))}
          </div>
        </div>

        {/* Scrollable Form */}
        <form
          onSubmit={handleSaveAndContinue}
          className="flex-1 space-y-5 overflow-y-auto px-6 py-5"
        >
          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs font-semibold text-red-600 dark:text-red-400">
              {error}
            </div>
          )}

          {/* Education Level Selection */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-foreground">
              1. Current Education / Life Stage *
            </label>
            <div className="grid gap-2.5 sm:grid-cols-3">
              {[
                {
                  id: "Secondary" as EducationLevel,
                  label: "Secondary School",
                  sub: "JSS1–SS3 & JAMB",
                  icon: BookOpen,
                },
                {
                  id: "Undergraduate" as EducationLevel,
                  label: "Higher Education",
                  sub: "University / Poly",
                  icon: GraduationCap,
                },
                {
                  id: "Graduate" as EducationLevel,
                  label: "Graduate / Pro",
                  sub: "NYSC, Jobs, MSc/PhD",
                  icon: Briefcase,
                },
              ].map((opt) => {
                const Icon = opt.icon;
                const active = educationLevel === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setEducationLevel(opt.id)}
                    className={`rounded-2xl border p-3 text-left transition ${
                      active
                        ? "border-brand bg-brand-light/70 ring-1 ring-brand"
                        : "bg-background hover:border-brand/40"
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 ${active ? "text-brand" : "text-muted-foreground"}`}
                    />
                    <p className="mt-1.5 text-xs font-extrabold">{opt.label}</p>
                    <p className="text-[10px] text-muted-foreground">{opt.sub}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Location & Language */}
          <div className="space-y-2.5 rounded-2xl border bg-background/70 p-4">
            <p className="flex items-center gap-1.5 text-xs font-bold">
              <MapPin className="h-3.5 w-3.5 text-brand" /> 2. Location &amp; AI Tutor Language *
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="text-[11px] font-semibold">Country *</label>
                <select
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-xs font-semibold outline-none focus:border-brand"
                >
                  {COUNTRIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-semibold">State / Region *</label>
                {country === "Nigeria" ? (
                  <select
                    required
                    value={stateName}
                    onChange={(e) => setStateName(e.target.value)}
                    className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-xs font-semibold outline-none focus:border-brand"
                  >
                    <option value="">Select state...</option>
                    {NIGERIA_STATES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    required
                    value={stateName}
                    onChange={(e) => setStateName(e.target.value)}
                    placeholder="State / Province"
                    className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-xs outline-none focus:border-brand"
                  />
                )}
              </div>
              <div>
                <label className="text-[11px] font-semibold">City / Town *</label>
                <input
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="e.g. Ikeja, Abuja, Zaria"
                  className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-xs outline-none focus:border-brand"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-[11px] font-semibold text-muted-foreground">
                AI Tutor Language:
              </span>
              {LANGUAGES.map((l) => (
                <button
                  key={l.code}
                  type="button"
                  onClick={() => setPreferredLanguage(l.code)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                    preferredLanguage === l.code
                      ? "border-brand bg-brand text-white"
                      : "bg-card text-foreground"
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>
          </div>

          {/* 3A. SECONDARY FIELDS */}
          {educationLevel === "Secondary" && (
            <div className="space-y-4 rounded-2xl border bg-background/70 p-4">
              <p className="text-xs font-bold">3. Secondary School Details *</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-[11px] font-semibold">Current Class *</label>
                  <select
                    value={currentClass}
                    onChange={(e) => setCurrentClass(e.target.value)}
                    className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-xs font-semibold outline-none focus:border-brand"
                  >
                    {SECONDARY_CLASSES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-semibold">Daily Study Goal</label>
                  <select
                    value={dailyStudyGoalMins}
                    onChange={(e) => setDailyStudyGoalMins(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-xs font-semibold outline-none"
                  >
                    <option value={30}>30 mins / day</option>
                    <option value={60}>60 mins / day</option>
                    <option value={90}>90 mins / day</option>
                    <option value={120}>120 mins / day</option>
                  </select>
                </div>
              </div>

              {isSS && (
                <div>
                  <label className="text-[11px] font-semibold">
                    Senior Secondary Stream *
                  </label>
                  <div className="mt-1.5 grid grid-cols-4 gap-2">
                    {ACADEMIC_STREAMS.map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => {
                          setAcademicStream(st);
                          setCurrentSubjects(
                            (STREAM_SUBJECT_SUGGESTIONS[st] || []).slice(0, 5)
                          );
                        }}
                        className={`rounded-xl border py-2 text-xs font-bold ${
                          academicStream === st
                            ? "border-brand bg-brand-light text-brand"
                            : "bg-card text-foreground"
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="text-[11px] font-semibold">
                  Subjects Currently Taking ({currentSubjects.length} selected) *
                </label>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {suggestedSubjects.map((sub) => {
                    const active = currentSubjects.includes(sub);
                    return (
                      <button
                        key={sub}
                        type="button"
                        onClick={() => toggleList(currentSubjects, setCurrentSubjects, sub)}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                          active
                            ? "border-brand bg-brand text-white"
                            : "bg-card text-foreground"
                        }`}
                      >
                        {sub}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-2 flex gap-2">
                  <input
                    value={customSubject}
                    onChange={(e) => setCustomSubject(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        appendTag(customSubject, currentSubjects, setCurrentSubjects, () =>
                          setCustomSubject("")
                        );
                      }
                    }}
                    placeholder="Add another subject (e.g. Data Processing)..."
                    className="flex-1 rounded-xl border bg-card px-3 py-1.5 text-xs outline-none focus:border-brand"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      appendTag(customSubject, currentSubjects, setCurrentSubjects, () =>
                        setCustomSubject("")
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-xl border bg-card px-3 py-1.5 text-xs font-bold"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add
                  </button>
                </div>
              </div>

              {isSS && (
                <div>
                  <label className="text-[11px] font-semibold">
                    Intended Career Path (optional)
                  </label>
                  <input
                    value={careerPathChoice}
                    onChange={(e) => setCareerPathChoice(e.target.value)}
                    placeholder="Leave blank if undecided — we'll notify you to run the Career Advisor"
                    className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-xs outline-none focus:border-brand"
                  />
                  <p className="mt-1 flex items-center gap-1 text-[10px] text-amber-700 dark:text-amber-300">
                    <Compass className="h-3 w-3 shrink-0" />
                    Not sure yet? Leave blank and Akeko+ will guide you with the AI Career Advisor.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* 3B. HIGHER EDUCATION / TERTIARY FIELDS */}
          {educationLevel === "Undergraduate" && (
            <div className="space-y-4 rounded-2xl border bg-background/70 p-4">
              <p className="text-xs font-bold">3. Higher Education Details *</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-[11px] font-semibold">
                    University / Polytechnic / College Name *
                  </label>
                  <input
                    required
                    value={institution}
                    onChange={(e) => setInstitution(e.target.value)}
                    placeholder="e.g. University of Lagos"
                    className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-xs outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold">Institution Type</label>
                  <select
                    value={institutionType}
                    onChange={(e) => setInstitutionType(e.target.value)}
                    className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-xs font-semibold outline-none"
                  >
                    {TERTIARY_INSTITUTION_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-[11px] font-semibold">
                    Discipline / Department *
                  </label>
                  <input
                    required
                    value={discipline}
                    onChange={(e) => setDiscipline(e.target.value)}
                    placeholder="e.g. Computer Science, Mechanical Eng, Law"
                    className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-xs outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold">Current Level *</label>
                  <select
                    value={currentLevel}
                    onChange={(e) => setCurrentLevel(e.target.value)}
                    className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-xs font-semibold outline-none"
                  >
                    {TERTIARY_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold">
                  Courses Currently Taking This Semester * ({currentCourses.length} added)
                </label>
                <div className="mt-1 flex gap-2">
                  <input
                    value={courseInput}
                    onChange={(e) => setCourseInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        appendTag(courseInput, currentCourses, setCurrentCourses, () =>
                          setCourseInput("")
                        );
                      }
                    }}
                    placeholder="Type course & press Add (e.g. CSC 301 Data Structures)"
                    className="flex-1 rounded-xl border bg-card px-3 py-2 text-xs outline-none focus:border-brand"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      appendTag(courseInput, currentCourses, setCurrentCourses, () =>
                        setCourseInput("")
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-xl bg-brand px-3 py-2 text-xs font-bold text-white"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add
                  </button>
                </div>
                {currentCourses.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {currentCourses.map((c) => (
                      <span
                        key={c}
                        className="inline-flex items-center gap-1 rounded-full bg-brand-light px-2.5 py-1 text-[11px] font-bold text-brand"
                      >
                        {c}
                        <button
                          type="button"
                          onClick={() =>
                            setCurrentCourses((prev) => prev.filter((x) => x !== c))
                          }
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="text-[11px] font-semibold">
                  Area of Specialization (optional)
                </label>
                <input
                  value={specialization}
                  onChange={(e) => setSpecialization(e.target.value)}
                  placeholder="Leave blank if exploring — we'll notify you to run Career Advisor"
                  className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-xs outline-none focus:border-brand"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold">Priority Goals</label>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {TERTIARY_LOOKING_FOR.map((item) => {
                    const active = lookingFor.includes(item);
                    return (
                      <button
                        key={item}
                        type="button"
                        onClick={() => toggleList(lookingFor, setLookingFor, item)}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                          active
                            ? "border-brand bg-brand text-white"
                            : "bg-card text-foreground"
                        }`}
                      >
                        {item}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* 3C. GRADUATE FIELDS */}
          {educationLevel === "Graduate" && (
            <div className="space-y-4 rounded-2xl border bg-background/70 p-4">
              <p className="text-xs font-bold">3. Graduate &amp; Career Details *</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-[11px] font-semibold">Degree Discipline *</label>
                  <input
                    required
                    value={discipline}
                    onChange={(e) => setDiscipline(e.target.value)}
                    placeholder="e.g. Electrical Engineering, Economics"
                    className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-xs outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold">Highest Qualification *</label>
                  <select
                    value={highestQualification}
                    onChange={(e) => setHighestQualification(e.target.value)}
                    className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-xs font-semibold outline-none"
                  >
                    {GRADUATE_QUALIFICATIONS.map((q) => (
                      <option key={q} value={q}>
                        {q}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-[11px] font-semibold">Primary Goal *</label>
                  <select
                    value={primaryGoal}
                    onChange={(e) => setPrimaryGoal(e.target.value)}
                    className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-xs font-semibold outline-none"
                  >
                    {GRADUATE_GOALS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-semibold">
                    Area of Specialization
                  </label>
                  <input
                    value={specialization}
                    onChange={(e) => setSpecialization(e.target.value)}
                    placeholder="e.g. Data Analytics, Public Health"
                    className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-xs outline-none focus:border-brand"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold">
                  Key Skills * ({skills.length} added)
                </label>
                <div className="mt-1 flex gap-2">
                  <input
                    value={skillInput}
                    onChange={(e) => setSkillInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        appendTag(skillInput, skills, setSkills, () => setSkillInput(""));
                      }
                    }}
                    placeholder="Add skill & press Add (e.g. Python, Financial Modeling)"
                    className="flex-1 rounded-xl border bg-card px-3 py-2 text-xs outline-none focus:border-brand"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      appendTag(skillInput, skills, setSkills, () => setSkillInput(""))
                    }
                    className="inline-flex items-center gap-1 rounded-xl bg-brand px-3 py-2 text-xs font-bold text-white"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add
                  </button>
                </div>
                {skills.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {skills.map((s) => (
                      <span
                        key={s}
                        className="inline-flex items-center gap-1 rounded-full bg-brand-light px-2.5 py-1 text-[11px] font-bold text-brand"
                      >
                        {s}
                        <button
                          type="button"
                          onClick={() => setSkills((prev) => prev.filter((x) => x !== s))}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="text-[11px] font-semibold">Employment Status</label>
                  <select
                    value={employmentStatus}
                    onChange={(e) => setEmploymentStatus(e.target.value)}
                    className="mt-1 w-full rounded-xl border bg-card px-2.5 py-2 text-xs font-semibold outline-none"
                  >
                    {GRADUATE_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-semibold">Current Role (if any)</label>
                  <input
                    value={currentJobTitle}
                    onChange={(e) => setCurrentJobTitle(e.target.value)}
                    placeholder="e.g. Intern / Analyst"
                    className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-xs outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold">Target Next Role</label>
                  <input
                    value={targetRole}
                    onChange={(e) => setTargetRole(e.target.value)}
                    placeholder="e.g. MSc Scholar / SWE"
                    className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-xs outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-[11px] font-semibold">Experience Level</label>
                  <select
                    value={yearsOfExperience}
                    onChange={(e) => setYearsOfExperience(e.target.value)}
                    className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-xs font-semibold outline-none"
                  >
                    {GRADUATE_EXPERIENCE_BANDS.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-semibold">Current Organization</label>
                  <input
                    value={currentCompany}
                    onChange={(e) => setCurrentCompany(e.target.value)}
                    placeholder="Optional"
                    className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-xs outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Optional Institution / Family Invite Code */}
          <div className="space-y-2 rounded-2xl border bg-background/70 p-4">
            <label className="flex items-center gap-1.5 text-xs font-bold">
              <Building2 className="h-3.5 w-3.5 text-brand" /> 4. Institution / Family Invite Code
              (Optional)
            </label>
            <input
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
              placeholder="e.g. QAC-SS3A (School Class) or FAM-7K9Q2 (Parent)"
              className="w-full rounded-xl border bg-card px-3.5 py-2 font-mono text-xs uppercase outline-none focus:border-brand"
            />
            <p className="text-[11px] text-muted-foreground">
              Have a school class invite code or parent family code? Enter it here to connect
              instantly.
            </p>
          </div>

          {/* Submit Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <Sparkles className="h-3.5 w-3.5 text-brand" /> Saves immediately to your Akeko+
              profile
            </span>
            <button
              type="submit"
              disabled={saving}
              className="ai-gradient-bg inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-xs font-bold text-white shadow-md disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              {saving ? "Saving Details..." : "Save & Proceed to Updated App"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
