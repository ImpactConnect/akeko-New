import type {
  AcademicStream,
  AkekoUser,
  EducationLevel,
  MentorProfile,
  OpportunityItem,
} from "@/types/models";

export const COUNTRIES = [
  "Nigeria",
  "Ghana",
  "Kenya",
  "South Africa",
  "Cameroon",
  "Uganda",
  "United Kingdom",
  "United States",
  "Canada",
  "Other",
];

export const NIGERIA_STATES = [
  "Abia", "Adamawa", "Akwa Ibom", "Anambra", "Bauchi", "Bayelsa", "Benue", "Borno",
  "Cross River", "Delta", "Ebonyi", "Edo", "Ekiti", "Enugu", "FCT Abuja", "Gombe",
  "Imo", "Jigawa", "Kaduna", "Kano", "Katsina", "Kebbi", "Kogi", "Kwara", "Lagos",
  "Nasarawa", "Niger", "Ogun", "Ondo", "Osun", "Oyo", "Plateau", "Rivers", "Sokoto",
  "Taraba", "Yobe", "Zamfara",
];

export const SECONDARY_CLASSES = [
  "JSS1",
  "JSS2",
  "JSS3",
  "SS1",
  "SS2",
  "SS3",
  "JAMB / Post-Secondary Candidate",
];

export const SS_CLASSES = new Set(["SS1", "SS2", "SS3", "JAMB / Post-Secondary Candidate"]);

export const ACADEMIC_STREAMS: AcademicStream[] = [
  "Science",
  "Art",
  "Humanities",
  "Commercial",
];

export const STREAM_SUBJECT_SUGGESTIONS: Record<string, string[]> = {
  Science: [
    "English",
    "Mathematics",
    "Physics",
    "Chemistry",
    "Biology",
    "Further Mathematics",
    "Agricultural Science",
    "Computer Studies",
    "Geography",
    "Civic Education",
  ],
  Commercial: [
    "English",
    "Mathematics",
    "Economics",
    "Commerce",
    "Financial Accounting",
    "Government",
    "Civic Education",
    "Marketing",
    "Computer Studies",
  ],
  Art: [
    "English",
    "Mathematics",
    "Literature",
    "Government",
    "CRS / IRS",
    "History",
    "Visual Arts",
    "Civic Education",
    "Economics",
  ],
  Humanities: [
    "English",
    "Mathematics",
    "Government",
    "History",
    "Economics",
    "Literature",
    "Geography",
    "Civic Education",
    "Sociology",
  ],
  Junior: [
    "English",
    "Mathematics",
    "Basic Science",
    "Basic Technology",
    "Social Studies",
    "Civic Education",
    "Business Studies",
    "Computer Studies",
    "Agricultural Science",
  ],
};

export const TERTIARY_INSTITUTION_TYPES = [
  "University",
  "Polytechnic",
  "College of Education",
  "Monotechnic / Institute",
];

export const TERTIARY_LEVELS = [
  "100 Level",
  "200 Level",
  "300 Level",
  "400 Level",
  "500 Level",
  "600 Level",
  "ND 1",
  "ND 2",
  "HND 1",
  "HND 2",
];

export const TERTIARY_LOOKING_FOR = [
  "Internships / SIWES",
  "Undergraduate Scholarships",
  "Research Mentorship",
  "Tech & Skill Bootcamps",
  "Hackathons & Grants",
];

export const GRADUATE_QUALIFICATIONS = [
  "B.Sc / B.A / B.Eng / B.Tech",
  "HND",
  "MBBS / PharmD / LLB",
  "PGD / M.Sc / MBA",
  "PhD",
];

export const GRADUATE_GOALS = [
  "Land a High-Growth Job",
  "Win MSc / PhD Scholarship Abroad",
  "Career Pivot / Upskill",
  "NYSC Career Launch",
  "Build a Startup / Business",
];

export const GRADUATE_STATUSES = [
  "Employed (Full-Time)",
  "NYSC Corps Member",
  "Actively Job Seeking",
  "Freelancing / Founder",
  "Postgraduate Student",
];

export const GRADUATE_EXPERIENCE_BANDS = [
  "0 years (Fresh Graduate / NYSC)",
  "1–2 years",
  "3–5 years",
  "5+ years",
];

export type QuickActionKey =
  | "/exam-prep"
  | "/tutor"
  | "/resume"
  | "/career"
  | "/learning"
  | "/opportunities"
  | "/cgpa"
  | "/applications"
  | "/interview"
  | "/mentors";

export interface CareerDiscoveryNudge {
  id: string;
  title: string;
  message: string;
  ctaLabel: string;
  href: string;
}

export interface ExperienceTrackMeta {
  level: EducationLevel;
  subStage: string;
  badge: string;
  subtitle: string;
  priorityTitle: string;
  priorityTip: string;
  primaryCta: { label: string; href: string };
  secondaryCta: { label: string; href: string };
  sidebarPriorityHrefs: string[];
  quickActionOrder: [QuickActionKey, QuickActionKey, QuickActionKey, QuickActionKey];
}

export interface RegistrationCompletenessResult {
  complete: boolean;
  hasEducationLevel: boolean;
  normalizedLevel: EducationLevel;
  missingLabels: string[];
}

export function normalizeEducationLevel(raw?: string): EducationLevel {
  const val = (raw || "").toLowerCase();
  if (val.includes("second") || val.includes("high") || val.includes("ss") || val.includes("jss")) {
    return "Secondary";
  }
  if (val.includes("grad") && !val.includes("undergrad")) {
    return "Graduate";
  }
  if (val.includes("undergrad") || val.includes("terti") || val.includes("univ") || val.includes("poly")) {
    return "Undergraduate";
  }
  return "Secondary";
}

export function isSeniorSecondary(currentClass?: string): boolean {
  return Boolean(currentClass && SS_CLASSES.has(currentClass));
}

export type ExamTrackSegment = "jss" | "ss" | "higher_ed";

export interface ExamTrackProfile {
  segment: ExamTrackSegment;
  navLabel: string;
  navBadge: string;
  hubTitleSuffix: string;
  hubSubtitle: string;
  dashboardActionTitle: string;
  dashboardActionSubtitle: string;
  allowedNationalBoards: string[];
  showJambMarathon: boolean;
  showNationalPastQuestions: boolean;
  pastQuestionsCardTitle: string;
  pastQuestionsCardDesc: string;
  customExamCardTitle: string;
  customExamCardDesc: string;
  examinerBadge: string;
  examinerDescription: string;
  gradeForecastTitle: string;
  recentEmptyCopy: string;
}

/**
 * Strictly segments Exam Prep, Dashboard, and Sidebar experience between:
 *  - Junior Secondary (JSS1–JSS3): BECE, School/Class tests, Syllabus & Foundation — ZERO JAMB/WAEC/NECO!
 *  - Senior Secondary (SS1–SS3 / Candidate): JAMB, WAEC, NECO, 4-Subject JAMB /400 Marathon
 *  - Higher Institution (Undergraduate / Graduate): Course & Lecture-Note Exams, Semester Syllabuses, GPA protection — ZERO JAMB/WAEC/NECO!
 */
export function getExamTrackProfile(profile: AkekoUser | null | undefined): ExamTrackProfile {
  const level = profile?.educationLevel
    ? normalizeEducationLevel(profile.educationLevel)
    : "Secondary";

  if (level === "Undergraduate" || level === "Graduate") {
    const isGrad = level === "Graduate";
    return {
      segment: "higher_ed",
      navLabel: isGrad ? "Assessment Prep" : "Course Exams",
      navBadge: "EXAMS",
      hubTitleSuffix: isGrad ? "Assessment & Exam Studio" : "University Exam Studio",
      hubSubtitle:
        "Generate semester course mocks from lecture notes, test your course outlines, drill weak topics, and forecast your GPA standing.",
      dashboardActionTitle: isGrad ? "Assessment & Aptitude Prep" : "Course Mock & Note Exams",
      dashboardActionSubtitle: isGrad
        ? "Practice postgraduate, aptitude & professional assessments"
        : "Generate semester MCQ & Theory exams from lecture notes & course outlines",
      allowedNationalBoards: ["UNIVERSITY", "POSTGRADUATE", "IELTS", "GRE", "GMAT", "ICAN", "PROFESSIONAL"],
      showJambMarathon: false,
      showNationalPastQuestions: false,
      pastQuestionsCardTitle: "Department & Professional Banks",
      pastQuestionsCardDesc:
        "Practice uploaded faculty/school past questions or configured professional exam banks.",
      customExamCardTitle: isGrad ? "Custom / Document Exam Builder" : "Course & Lecture-Note Exam",
      customExamCardDesc:
        "Upload lecture slides/notes (max 5 MB) or pick your courses & topics for MCQ or multi-part Theory mocks.",
      examinerBadge: "Akeko+ University Exam Coach · 24/7",
      examinerDescription:
        "I build rigorous semester exams directly from your lecture notes and course outlines, grade multi-part theory answers against rubrics, run adaptive diagnostics, and track your exact topic strengths & gaps to protect your GPA.",
      gradeForecastTitle: isGrad ? "Projected Assessment Band" : "Projected Semester GPA Standing",
      recentEmptyCopy:
        "No course exams or mock assessments recorded yet. Build your first note-based or syllabus test to track mastery.",
    };
  }

  const cls = (profile?.currentClass || "").trim();
  const isJunior = /^JSS/i.test(cls);

  if (isJunior) {
    return {
      segment: "jss",
      navLabel: "Exam & Quiz Prep",
      navBadge: "BECE",
      hubTitleSuffix: "Junior Exam & Quiz Studio",
      hubSubtitle:
        "Prepare calmly for BECE and class term tests with school past questions, syllabus checks, and guided practice.",
      dashboardActionTitle: "BECE & Class Quiz Prep",
      dashboardActionSubtitle: "Term practice tests, BECE past questions & syllabus checks",
      allowedNationalBoards: ["BECE", "JUNIOR WAEC", "NECO BECE", "JSCE"],
      showJambMarathon: false,
      showNationalPastQuestions: true,
      pastQuestionsCardTitle: "BECE & School Past Questions",
      pastQuestionsCardDesc:
        "Practice BECE, Junior Secondary school papers, and parent-assigned quizzes by subject & term.",
      customExamCardTitle: "Custom Topic & Class Quiz",
      customExamCardDesc:
        "Pick any Junior Secondary subject & topic, MCQ or Theory, timed or untimed, or upload class notes.",
      examinerBadge: "Akeko+ Junior Exam Coach · 24/7",
      examinerDescription:
        "I help you master your Junior Secondary subjects and prepare for BECE and term exams — with step-by-step practice feedback, 1-retry guidance, syllabus mastery tests, and clear strength & weakness reports.",
      gradeForecastTitle: "Projected BECE Standing",
      recentEmptyCopy:
        "No class quizzes or BECE practice tests recorded yet. Start a gentle practice session to track your progress.",
    };
  }

  return {
    segment: "ss",
    navLabel: "Exam Prep CBT",
    navBadge: "CBT",
    hubTitleSuffix: "Exam Prep Studio",
    hubSubtitle:
      "Practice authentic JAMB, WAEC & NECO past questions, 4-subject UTME /400 marathons, school tests, and syllabus mastery checks.",
    dashboardActionTitle: "Launch JAMB / WAEC CBT",
    dashboardActionSubtitle: "Timed single-subject & 4-subject /400 UTME Marathon",
    allowedNationalBoards: ["JAMB", "WAEC", "NECO", "POST-UTME", "GCE", "NABTEB"],
    showJambMarathon: true,
    showNationalPastQuestions: true,
    pastQuestionsCardTitle: "Past Questions CBT",
    pastQuestionsCardDesc:
      "JAMB, WAEC, NECO, plus School & Family banks. Choose board, subject & valid year.",
    customExamCardTitle: "Custom Practice Exam",
    customExamCardDesc:
      "Pick subject & topics, MCQ/Theory, count, timed or not, AI tools on/off, or upload notes.",
    examinerBadge: "Akeko+ AI Chief Examiner · On Duty 24/7",
    examinerDescription:
      "I drill you with real JAMB, WAEC & NECO past questions, simulate the full 4-subject JAMB /400 marathon, test your syllabus coverage, target weak topics, and build custom exams from your notes — then forecast your exam grade.",
    gradeForecastTitle: "Projected WAEC / UTME Standing",
    recentEmptyCopy:
      "No CBT or Exam Prep sessions recorded yet. Start a practice session to track your readiness.",
  };
}

export function projectExamStanding(
  segment: ExamTrackSegment,
  avgPercent: number | null
): { grade: string; sublabel: string; tone: "emerald" | "amber" | "rose" | "muted" } {
  if (avgPercent === null) {
    return { grade: "—", sublabel: "Take 1 exam to forecast", tone: "muted" };
  }
  if (segment === "higher_ed") {
    if (avgPercent >= 70) return { grade: "A · 4.5–5.0", sublabel: "First Class Trajectory", tone: "emerald" };
    if (avgPercent >= 60) return { grade: "B · 3.5–4.4", sublabel: "2:1 Upper Trajectory", tone: "emerald" };
    if (avgPercent >= 50) return { grade: "C · 2.5–3.4", sublabel: "2:2 Trajectory · Push 60%+", tone: "amber" };
    return { grade: "D/E · < 2.5", sublabel: "At-Risk · Drill Weak Courses", tone: "rose" };
  }
  if (segment === "jss") {
    if (avgPercent >= 75) return { grade: "Distinction (A)", sublabel: "BECE Honors Ready", tone: "emerald" };
    if (avgPercent >= 60) return { grade: "Credit (B/C)", sublabel: "Solid Foundation", tone: "emerald" };
    if (avgPercent >= 45) return { grade: "Pass (P)", sublabel: "Keep Drilling Core Topics", tone: "amber" };
    return { grade: "Needs Support", sublabel: "Start Guided AI Tutor Review", tone: "rose" };
  }
  // Senior Secondary (WAEC Grade + Projected UTME /400)
  const utmeEst = Math.min(395, Math.max(120, Math.round(avgPercent * 3.8 + 15)));
  if (avgPercent >= 75) return { grade: `A1 · ~${utmeEst}/400`, sublabel: "Merit Admission Ready", tone: "emerald" };
  if (avgPercent >= 65) return { grade: `B2/B3 · ~${utmeEst}/400`, sublabel: "Competitive Standing", tone: "emerald" };
  if (avgPercent >= 50) return { grade: `C4–C6 · ~${utmeEst}/400`, sublabel: "Credit Pass · Push 75%+", tone: "amber" };
  return { grade: `D7/F9 · ~${utmeEst}/400`, sublabel: "Priority Remediation Needed", tone: "rose" };
}

export interface StudyPlannerTrackProfile {
  segment: "jss" | "ss" | "undergraduate" | "graduate";
  badge: string;
  headline: string;
  subtitle: string;
  goalTypeOptions: string[];
  defaultGoalType: string;
  defaultFocusMinutes: number;
  subjectLabel: string;
  subjectPlaceholder: string;
  goalTitlePlaceholder: string;
}

export function getStudyPlannerTrack(
  profile: AkekoUser | null | undefined
): StudyPlannerTrackProfile {
  const level = profile?.educationLevel
    ? normalizeEducationLevel(profile.educationLevel)
    : "Secondary";

  if (level === "Graduate") {
    return {
      segment: "graduate",
      badge: "Certification & Career Skill Planner",
      headline: "Build Daily Career & Certification Momentum",
      subtitle:
        "Turn your career roadmap, interview prep, and professional certifications into focused daily sprints.",
      goalTypeOptions: [
        "Career Upskilling",
        "IELTS / TOEFL",
        "GRE / GMAT",
        "ICAN / Professional Cert",
        "Interview Prep",
        "Postgraduate Exam",
      ],
      defaultGoalType: "Career Upskilling",
      defaultFocusMinutes: 30,
      subjectLabel: "Skill / Certification Track",
      subjectPlaceholder: "e.g. Data Analytics, IELTS Writing, Product Management",
      goalTitlePlaceholder: "e.g. Complete IELTS Writing Band 8 Sprint",
    };
  }

  if (level === "Undergraduate") {
    return {
      segment: "undergraduate",
      badge: "Semester Coursework & GPA Planner",
      headline: "Protect Your CGPA with Structured Study Blocks",
      subtitle:
        "Balance high-credit-unit courses, lecture-note revisions, and semester exam milestones on schedule.",
      goalTypeOptions: [
        "Semester Exam",
        "Continuous Assessment (CA)",
        "Course Mastery",
        "Project / Thesis Sprint",
        "Professional Cert",
      ],
      defaultGoalType: "Semester Exam",
      defaultFocusMinutes: 45,
      subjectLabel: "Course Code / Title",
      subjectPlaceholder: "e.g. CSC 201 Data Structures, MTH 102",
      goalTitlePlaceholder: "e.g. Ace CSC 201 & MTH 102 First Semester Exams",
    };
  }

  const isJunior = /^JSS/i.test((profile?.currentClass || "").trim());
  if (isJunior) {
    return {
      segment: "jss",
      badge: "Junior Secondary & BECE Study Planner",
      headline: "Stay Ahead on Class Topics & BECE Prep",
      subtitle:
        "Short, encouraging 20-minute study blocks synced with your school tests, syllabus, and weak topics.",
      goalTypeOptions: [
        "BECE / Junior WAEC",
        "Term Exam",
        "Mid-Term Test",
        "Subject Foundation",
      ],
      defaultGoalType: "Term Exam",
      defaultFocusMinutes: 20,
      subjectLabel: "Subject",
      subjectPlaceholder: "e.g. Mathematics, Basic Science, English",
      goalTitlePlaceholder: "e.g. Master JSS3 Basic Science for Term Exam",
    };
  }

  return {
    segment: "ss",
    badge: "WAEC / JAMB Study Command Center",
    headline: "Master Every High-Yield Topic on Schedule",
    subtitle:
      "Auto-syncs your CBT weaknesses, Mistake Vault, assigned school exams, and syllabus into one daily plan.",
    goalTypeOptions: ["JAMB", "WAEC", "NECO", "POST-UTME", "School Mock"],
    defaultGoalType: profile?.targetExams?.[0] || "JAMB",
    defaultFocusMinutes: 25,
    subjectLabel: "Subject",
    subjectPlaceholder: "e.g. Physics, Mathematics, Biology",
    goalTitlePlaceholder: "e.g. Hit 300+ in JAMB Science Subjects",
  };
}

/**
 * Checks whether an existing or new student account has all required registration details
 * for their current Education Level. Existing accounts created prior to this update
 * are flagged until they complete the missing fields.
 */
export function getRegistrationCompleteness(
  profile: AkekoUser | null
): RegistrationCompletenessResult {
  if (!profile) {
    return {
      complete: true,
      hasEducationLevel: true,
      normalizedLevel: "Secondary",
      missingLabels: [],
    };
  }

  const normalizedRole = String(profile.role || "").toLowerCase();
  if (["admin", "super_admin", "superadmin", "owner"].includes(normalizedRole)) {
    return {
      complete: true,
      hasEducationLevel: true,
      normalizedLevel: "Secondary",
      missingLabels: [],
    };
  }

  if (normalizedRole !== "student") {
    const needsRoleOnboarding =
      profile.onboardingCompleted === false || profile.roleSelectedAtSignup === false;
    return {
      complete: !needsRoleOnboarding,
      hasEducationLevel: true,
      normalizedLevel: "Secondary",
      missingLabels: needsRoleOnboarding ? ["Complete Profile Setup"] : [],
    };
  }

  const hasEducationLevel = Boolean(profile.educationLevel?.trim());
  const level = hasEducationLevel
    ? normalizeEducationLevel(profile.educationLevel)
    : "Secondary";
  const missingLabels: string[] = [];

  if (!hasEducationLevel) {
    missingLabels.push("Education Level");
  }
  if (!profile.country?.trim()) missingLabels.push("Country");
  if (!profile.state?.trim()) missingLabels.push("State / Region");
  if (!profile.city?.trim()) missingLabels.push("City");

  if (hasEducationLevel) {
    if (level === "Secondary") {
      if (!profile.currentClass?.trim()) missingLabels.push("Current Class");
      if (isSeniorSecondary(profile.currentClass) && !profile.academicStream?.trim()) {
        missingLabels.push("Academic Stream (Science / Art / Humanities / Commercial)");
      }
      if (!profile.currentSubjects || profile.currentSubjects.length === 0) {
        missingLabels.push("Current Subjects");
      }
    } else if (level === "Undergraduate") {
      if (!profile.institution?.trim()) missingLabels.push("School / Institution Name");
      if (!profile.discipline?.trim() && !profile.course?.trim()) {
        missingLabels.push("Discipline / Department");
      }
      if (!profile.currentLevel?.trim()) missingLabels.push("Current Level");
      if (!profile.currentCourses || profile.currentCourses.length === 0) {
        missingLabels.push("Courses Currently Taking");
      }
    } else if (level === "Graduate") {
      if (!profile.discipline?.trim() && !profile.course?.trim()) {
        missingLabels.push("Degree Discipline");
      }
      if (!profile.highestQualification?.trim()) missingLabels.push("Highest Qualification");
      if (!profile.primaryGoal?.trim()) missingLabels.push("Primary Career / Study Goal");
      if (!profile.skills || profile.skills.length === 0) {
        missingLabels.push("Key Skills");
      }
    }
  }

  return {
    complete: missingLabels.length === 0,
    hasEducationLevel,
    normalizedLevel: level,
    missingLabels,
  };
}

export function getCareerDiscoveryNudge(profile: AkekoUser | null): CareerDiscoveryNudge | null {
  if (!profile || profile.role !== "student" || !profile.educationLevel) return null;
  const level = normalizeEducationLevel(profile.educationLevel);

  if (level === "Secondary" && isSeniorSecondary(profile.currentClass) && !profile.careerPathChoice?.trim()) {
    const streamLabel = profile.academicStream ? `${profile.academicStream} ` : "";
    return {
      id: "nudge-ss-career",
      title: "Discover Your Career Path",
      message: `You haven't selected a career path yet. Use the Akeko+ AI Career Advisor to match your ${streamLabel}subject combination to high-growth university courses and careers.`,
      ctaLabel: "Launch Career Advisor",
      href: "/career",
    };
  }

  if (level === "Undergraduate" && !profile.specialization?.trim()) {
    const disc = profile.discipline || profile.course || "your discipline";
    return {
      id: "nudge-tertiary-spec",
      title: `Discover Your Specialization in ${disc}`,
      message: `You haven't picked an area of specialization yet. Run the AI Career Advisor to explore high-demand specializations, skills, and internships within ${disc}.`,
      ctaLabel: "Explore Specializations",
      href: "/career",
    };
  }

  return null;
}

export function getExperienceTrack(profile: AkekoUser | null): ExperienceTrackMeta {
  const level = profile?.educationLevel
    ? normalizeEducationLevel(profile.educationLevel)
    : "Secondary";

  if (level === "Secondary") {
    const cls = profile?.currentClass || "High School";
    const isJunior = cls.startsWith("JSS");
    const stream = profile?.academicStream ? ` · ${profile.academicStream}` : "";

    if (isJunior) {
      return {
        level: "Secondary",
        subStage: "Junior Foundation",
        badge: `${cls} · Foundation Track`,
        subtitle:
          profile?.currentSubjects && profile.currentSubjects.length > 0
            ? `Homework & BECE prep tailored to ${profile.currentSubjects.slice(0, 4).join(", ")}${
                profile.currentSubjects.length > 4 ? "…" : ""
              }.`
            : "Focused on core foundations, daily homework AI tutoring, and BECE readiness.",
        priorityTitle: "BECE & Core Subject Mastery",
        priorityTip:
          "Build strong fundamentals early with step-by-step AI Tutor explanations and weekly study checklists.",
        primaryCta: { label: "Study with AI Tutor", href: "/tutor" },
        secondaryCta: { label: "Open Study Plan", href: "/learning" },
        sidebarPriorityHrefs: [
          "/dashboard",
          "/tutor",
          "/learning",
          "/exam-prep",
          "/weaknesses",
          "/arcade",
          "/career",
          "/opportunities",
          "/community",
          "/messages",
        ],
        quickActionOrder: ["/tutor", "/learning", "/exam-prep", "/career"],
      };
    }

    return {
      level: "Secondary",
      subStage: "High School / UTME",
      badge: `${cls}${stream}`,
      subtitle:
        profile?.currentSubjects && profile.currentSubjects.length > 0
          ? `Tailored to your ${profile.currentSubjects.length} subjects (${profile.currentSubjects
              .slice(0, 4)
              .join(", ")}${profile.currentSubjects.length > 4 ? "…" : ""}).`
          : "Focused on WAEC, JAMB & NECO CBT mastery, syllabus goals, and homework tutoring.",
      priorityTitle: `${(profile?.targetExams || ["JAMB", "WAEC"]).join(" / ")} Exam Readiness`,
      priorityTip: profile?.careerPathChoice
        ? `Target Career: ${profile.careerPathChoice} — practice your 4-subject UTME Marathon weekly.`
        : "Practice your exact stream subjects in timed CBT and discover your best university course.",
      primaryCta: { label: "Start CBT Mock", href: "/exam-prep" },
      secondaryCta: { label: "Study with AI Tutor", href: "/tutor" },
      sidebarPriorityHrefs: [
        "/dashboard",
        "/tutor",
        "/learning",
        "/exam-prep",
        "/weaknesses",
        "/arcade",
        "/career",
        "/opportunities",
        "/resume",
        "/community",
        "/messages",
      ],
      quickActionOrder: ["/exam-prep", "/tutor", "/learning", "/career"],
    };
  }

  if (level === "Undergraduate") {
    const lvl = profile?.currentLevel || "Undergraduate";
    const disc = profile?.discipline || profile?.course || "Higher Education";
    const isFinalYear = /400|500|600|hnd 2/i.test(lvl);
    const isMidLevel = /300|nd 2|hnd 1/i.test(lvl);

    const subStage = isFinalYear
      ? "Final Year & NYSC / Graduate Launch"
      : isMidLevel
        ? "SIWES, Internships & Specialization"
        : "GPA Foundation & Coursework";

    return {
      level: "Undergraduate",
      subStage,
      badge: `${lvl} · ${disc}`,
      subtitle: profile?.institution
        ? `${profile.institution}${profile.specialization ? ` · Specialization: ${profile.specialization}` : ""}`
        : "Built for lecture note synthesis, CGPA forecasting, internships, scholarships, and career positioning.",
      priorityTitle: subStage,
      priorityTip: isFinalYear
        ? "Finalize your CV in Resume Studio, line up graduate fellowships in App Tracker, and practice mock panels."
        : isMidLevel
          ? "Protect your CGPA, target SIWES/internship placements, and lock in your specialization."
          : "Master semester courses with the Note AI Tutor and forecast your 5.0/4.0 CGPA early.",
      primaryCta: isFinalYear
        ? { label: "Open Resume Studio", href: "/resume" }
        : { label: "Open Note & AI Tutor", href: "/tutor" },
      secondaryCta: isMidLevel || isFinalYear
        ? { label: "Internships & Grants", href: "/opportunities" }
        : { label: "CGPA Forecaster", href: "/cgpa" },
      sidebarPriorityHrefs: isFinalYear
        ? [
            "/dashboard",
            "/tutor",
            "/learning",
            "/exam-prep",
            "/weaknesses",
          "/arcade",
            "/cgpa",
            "/career",
            "/opportunities",
            "/resume",
            "/interview",
            "/community",
            "/messages",
          ]
        : [
            "/dashboard",
            "/tutor",
            "/learning",
            "/exam-prep",
            "/weaknesses",
          "/arcade",
            "/cgpa",
            "/career",
            "/opportunities",
            "/resume",
            "/interview",
            "/community",
            "/messages",
          ],
      quickActionOrder: isFinalYear
        ? ["/resume", "/interview", "/opportunities", "/cgpa"]
        : isMidLevel
          ? ["/opportunities", "/cgpa", "/resume", "/tutor"]
          : ["/tutor", "/cgpa", "/learning", "/opportunities"],
    };
  }

  // Graduate / Young Professional
  const spec = profile?.specialization || profile?.discipline || "Graduate Track";
  const goal = (profile?.primaryGoal || "").toLowerCase();
  const isScholarshipFocus = goal.includes("scholarship") || goal.includes("msc") || goal.includes("phd");
  const isJobFocus = !isScholarshipFocus;

  return {
    level: "Graduate",
    subStage: isScholarshipFocus ? "Global Scholarship & Fellowship Hunt" : "Career Growth & Role Launch",
    badge: `Graduate · ${spec}`,
    subtitle: profile?.primaryGoal
      ? `Goal: ${profile.primaryGoal}${profile.targetRole ? ` · Target: ${profile.targetRole}` : ""}`
      : "Optimized for ATS resume audits, global MSc/PhD fellowships, career growth, and industry mentorship.",
    priorityTitle: isScholarshipFocus
      ? "Global MSc / PhD Application Engine"
      : "Job-Ready ATS & Interview Acceleration",
    priorityTip: isScholarshipFocus
      ? `Target countries: ${(profile?.targetCountries || ["Global"]).join(", ")} — pair Scholarship Opportunities with App Tracker & Panel Prep.`
      : `Tailored for ${profile?.targetRole || spec} — optimize your ATS match score and drill realistic panel interviews.`,
    primaryCta: isScholarshipFocus
      ? { label: "Browse Fellowships", href: "/opportunities" }
      : { label: "Open ATS Resume Studio", href: "/resume" },
    secondaryCta: isScholarshipFocus
      ? { label: "AI Mock Interview", href: "/interview" }
      : { label: "AI Mock Interview", href: "/interview" },
    sidebarPriorityHrefs: isScholarshipFocus
      ? [
          "/dashboard",
          "/opportunities",
          "/career",
          "/resume",
          "/interview",
          "/tutor",
          "/learning",
          "/exam-prep",
          "/weaknesses",
          "/arcade",
          "/cgpa",
          "/community",
          "/messages",
        ]
      : [
          "/dashboard",
          "/career",
          "/resume",
          "/interview",
          "/opportunities",
          "/tutor",
          "/learning",
          "/exam-prep",
          "/weaknesses",
          "/arcade",
          "/cgpa",
          "/community",
          "/messages",
        ],
    quickActionOrder: isJobFocus
      ? ["/resume", "/interview", "/career", "/opportunities"]
      : ["/opportunities", "/interview", "/resume", "/career"],
  };
}

/**
 * Scores an opportunity against the user's education level, discipline, skills & country
 * so signed-in students see the most relevant grants/jobs/internships first.
 */
export function scoreOpportunityForUser(
  opp: OpportunityItem,
  profile: AkekoUser | null
): number {
  if (!profile || !profile.educationLevel) return 0;
  const level = normalizeEducationLevel(profile.educationLevel);
  let score = 0;

  const haystack = [
    opp.title,
    opp.description,
    opp.level || opp.degreeLevel || "",
    opp.type || opp.category || "",
    opp.fundType || opp.fundingType || "",
    ...(opp.field || opp.fieldOfStudy || []),
  ]
    .join(" ")
    .toLowerCase();

  if (level === "Secondary") {
    if (/(secondary|high school|jamb|waec|ss1|ss2|ss3|teen|pre-university|undergrad)/.test(haystack)) {
      score += 4;
    }
    if (/(phd|postdoc|master|msc|mba|experienced|senior executive)/.test(haystack)) {
      score -= 3;
    }
  } else if (level === "Undergraduate") {
    if (/(undergrad|bachelor|siwes|intern|university|polytechnic|student|fellowship)/.test(haystack)) {
      score += 4;
    }
    if (/(phd|senior manager)/.test(haystack)) {
      score -= 2;
    }
    (profile.lookingFor || []).forEach((item) => {
      if (item.toLowerCase().includes("intern") && haystack.includes("intern")) score += 3;
      if (item.toLowerCase().includes("scholar") && haystack.includes("scholar")) score += 3;
      if (item.toLowerCase().includes("grant") && haystack.includes("grant")) score += 2;
    });
  } else {
    if (/(graduate|postgrad|master|msc|phd|nysc|fellowship|trainee|full-time|career)/.test(haystack)) {
      score += 4;
    }
    if ((profile.primaryGoal || "").toLowerCase().includes("scholarship") && /(scholar|fellow|msc|phd)/.test(haystack)) {
      score += 3;
    }
    if ((profile.primaryGoal || "").toLowerCase().includes("job") && /(job|trainee|intern|graduate role|employment)/.test(haystack)) {
      score += 3;
    }
  }

  // Match discipline, career path, specialization, or stream
  const keywords = [
    profile.discipline,
    profile.specialization,
    profile.careerPathChoice,
    profile.academicStream,
    profile.targetRole,
    ...(profile.skills || []).slice(0, 5),
    ...(profile.currentSubjects || []).slice(0, 4),
  ]
    .filter((v): v is string => Boolean(v && v.trim().length > 2))
    .map((v) => v.toLowerCase());

  keywords.forEach((kw) => {
    if (haystack.includes(kw)) score += 3;
  });

  // Country match
  const oppCountry = (opp.country || opp.location || "").toLowerCase();
  if (
    oppCountry &&
    (oppCountry.includes((profile.country || "").toLowerCase()) ||
      oppCountry.includes("global") ||
      oppCountry.includes("remote") ||
      (profile.targetCountries || []).some((c) => oppCountry.includes(c.toLowerCase())))
  ) {
    score += 2;
  }

  return score;
}

/**
 * Scores a mentor against the student's field, stream, career path, or specialization.
 */
export function scoreMentorForUser(
  mentor: MentorProfile,
  profile: AkekoUser | null
): number {
  if (!profile || !profile.educationLevel) return 0;
  let score = 0;

  const haystack = [
    mentor.title || "",
    mentor.currentJobTitle || "",
    mentor.professionalField || "",
    mentor.company || "",
    mentor.bio || "",
    ...(mentor.fieldsOfExpertise || []),
    ...(mentor.expertise || []),
    ...(mentor.mentorshipFocus || []),
  ]
    .join(" ")
    .toLowerCase();

  const keywords = [
    profile.careerPathChoice,
    profile.specialization,
    profile.discipline,
    profile.academicStream,
    profile.targetRole,
    ...(profile.skills || []).slice(0, 5),
    ...(profile.currentSubjects || []).slice(0, 4),
  ]
    .filter((v): v is string => Boolean(v && v.trim().length > 2))
    .map((v) => v.toLowerCase());

  keywords.forEach((kw) => {
    if (haystack.includes(kw)) score += 3;
  });

  if (
    profile.country &&
    mentor.country &&
    mentor.country.toLowerCase().includes(profile.country.toLowerCase())
  ) {
    score += 1;
  }

  return score;
}

export type CareerTrackStage = "jss" | "ss" | "undergraduate" | "graduate";

export interface CareerTrackProfile {
  stage: CareerTrackStage;
  badge: string;
  heroTitle: string;
  heroSubtitle: string;
  assessmentTitle: string;
  adoptCtaLabel: string;
  nextPreviewStage?: { stage: CareerTrackStage; label: string };
  coachQuickPrompts: string[];
}

export function getCareerTrackProfile(profile: AkekoUser | null): CareerTrackProfile {
  const norm = normalizeEducationLevel(profile?.educationLevel);
  if (norm === "Secondary") {
    if (!isSeniorSecondary(profile?.currentClass)) {
      return {
        stage: "jss",
        badge: `${profile?.currentClass || "JSS"} · Stream & Career Discovery`,
        heroTitle: "Discover Your Best Stream & Future Career Pool",
        heroSubtitle:
          "Find out whether Science, Commercial, Art, or Humanities fits how you think — explore 6 exciting careers, required SS1–SS3 subjects, and what it takes.",
        assessmentTitle: "JSS Stream & Curiosity Discovery",
        adoptCtaLabel: "Save as My Target Path",
        coachQuickPrompts: [
          "Explain why my #1 recommended stream fits me best",
          "Compare my #1 and #2 career matches in simple words",
          "How can I talk to my parents about choosing my SS stream?",
          "What JSS subjects and school clubs should I focus on this term?",
        ],
      };
    }

    const canPreviewUg =
      profile?.currentClass === "SS3" ||
      profile?.currentClass === "JAMB / Post-Secondary Candidate";

    return {
      stage: "ss",
      badge: `${profile?.currentClass || "High School"}${
        profile?.academicStream ? ` · ${profile.academicStream}` : ""
      } · Career & Admissions Blueprint`,
      heroTitle: "Map Your Career Path, Subject Combos & Universities",
      heroSubtitle:
        "Get 6 stream-aligned career paths (with smart backups), exact WAEC/JAMB subject combinations, local & abroad universities, 5-year career relevance, and scholarship leads.",
      assessmentTitle: "Senior Secondary Career & University Assessment",
      adoptCtaLabel: "Set as My Career Path",
      ...(canPreviewUg
        ? {
            nextPreviewStage: {
              stage: "undergraduate" as const,
              label: "Preview Higher-Ed Specializations",
            },
          }
        : {}),
      coachQuickPrompts: [
        "Compare my #1 career path with my #2 alternative option",
        "Check if I am missing any mandatory WAEC or JAMB subjects",
        "Compare studying this course locally vs abroad on a budget",
        "Give me a 90-day exam & skill plan to boost admission chances",
      ],
    };
  }

  if (norm === "Undergraduate") {
    const levelStr = (profile?.currentLevel || "").toLowerCase();
    const canPreviewGrad =
      levelStr.includes("400") ||
      levelStr.includes("500") ||
      levelStr.includes("600") ||
      levelStr.includes("hnd 2") ||
      levelStr.includes("final");

    return {
      stage: "undergraduate",
      badge: `${profile?.currentLevel || "Higher Institution"}${
        profile?.discipline || profile?.course
          ? ` · ${profile.discipline || profile.course}`
          : ""
      } · Specialization Studio`,
      heroTitle: "Pinpoint Your Discipline Specialization & Market Edge",
      heroSubtitle:
        "Explore 6 real-world specializations inside your degree — complete with 5-year relevance, opportunity frequency, certifications, portfolio projects, SIWES strategy, and salary benchmarks.",
      assessmentTitle: "Higher Institution Specialization Assessment",
      adoptCtaLabel: "Set as My Specialization",
      ...(canPreviewGrad
        ? {
            nextPreviewStage: {
              stage: "graduate" as const,
              label: "Preview Graduate Positioning Track",
            },
          }
        : {}),
      coachQuickPrompts: [
        "Compare my #1 and #2 specializations by salary & transition ease",
        "Design a 4-week portfolio project I can put on GitHub / my CV",
        "Which student certification gives the highest hiring ROI right now?",
        "How do I position for SIWES or an internship with low experience?",
      ],
    };
  }

  return {
    stage: "graduate",
    badge: `${profile?.employmentStatus || "Graduate / Pro"}${
      profile?.discipline ? ` · ${profile.discipline}` : ""
    } · Positioning & Ventures`,
    heroTitle: "Position, Transition & Build Ventures From Your Discipline",
    heroSubtitle:
      "Unlock 6 tailored pathways across career growth, smart pivots, global remote roles, and lean businesses — with where to learn skills, high-ROI certifications, and proof-of-work projects.",
    assessmentTitle: "Graduate Positioning, Transition & Venture Assessment",
    adoptCtaLabel: "Adopt Target Role / Track",
    coachQuickPrompts: [
      "Compare my #1 career track with the discipline business/venture path",
      "Help me rewrite my CV headline and 2-sentence positioning pitch",
      "Give me a 30-day validation plan for the top business idea",
      "Which free/affordable certifications will get me interviews fastest?",
    ],
  };
}
