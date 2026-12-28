"use client";

import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Compass,
  Loader2,
  Plus,
  Layers,
  Target,
} from "lucide-react";
import {
  ACADEMIC_STREAMS,
  COUNTRIES,
  GRADUATE_EXPERIENCE_BANDS,
  GRADUATE_QUALIFICATIONS,
  GRADUATE_STATUSES,
  STREAM_SUBJECT_SUGGESTIONS,
  TERTIARY_INSTITUTION_TYPES,
  TERTIARY_LEVELS,
  type CareerTrackStage,
} from "@/config/experience-tracks";
import type { AkekoUser } from "@/types/models";
import type { StudentWeaknessItem } from "@/services/exam-web-service";
import type { CgpaRecord } from "@/services/powerups-web-service";

interface StageAssessmentWizardProps {
  stage: CareerTrackStage;
  profile: AkekoUser | null;
  examStrengths: StudentWeaknessItem[];
  examWeaknesses: StudentWeaknessItem[];
  cgpaRecord: CgpaRecord | null;
  submitting: boolean;
  onCancel?: () => void;
  onSubmit: (stage: CareerTrackStage, answers: Record<string, unknown>) => Promise<void>;
}

const OTHER_KEY = "Others";

const JSS_DREAM_CAREERS = [
  "Doctor / Surgeon",
  "Pilot / Aviation",
  "Engineer",
  "Lawyer / Judge",
  "Software Developer / AI",
  "Accountant / Banker",
  "Architect / Designer",
  "Entrepreneur / CEO",
  "Scientist / Researcher",
  "Filmmaker / Journalist",
  "Diplomat / Politician",
  "Teacher / Professor",
  "I'm Not Sure Yet!",
];

const JSS_SUBJECTS = [
  "English Language",
  "Mathematics",
  "Basic Science",
  "Basic Technology",
  "Business Studies",
  "Social Studies",
  "Civic Education",
  "Computer Studies",
  "Agricultural Science",
  "Creative & Cultural Arts",
];

const JSS_SCENARIOS = [
  {
    id: "interhouse",
    question: "Your school is planning Inter-House Sports. Which role excites you most?",
    options: [
      { label: "Building the scoreboard app or fixing sound/equipment", tag: "Science & Tech" },
      { label: "Managing ticket sales, snacks & team budget", tag: "Commercial" },
      { label: "Designing posters, writing announcements & hosting", tag: "Art & Media" },
      { label: "Setting fair rules, organizing teams & settling disputes", tag: "Humanities & Law" },
    ],
  },
  {
    id: "free_afternoon",
    question: "On a free Saturday afternoon, what sounds most fun?",
    options: [
      { label: "Doing science experiments, coding, or taking gadgets apart", tag: "Science & Tech" },
      { label: "Selling something creative or planning a mini business", tag: "Commercial" },
      { label: "Drawing, shooting videos, acting, or writing a short story", tag: "Art & Media" },
      { label: "Reading history, debating world news, or helping people solve issues", tag: "Humanities & Law" },
    ],
  },
  {
    id: "puzzle_type",
    question: "Which school assignment gives you the biggest smile when you solve it?",
    options: [
      { label: "Cracking a tricky Math or Science formula", tag: "Science & Tech" },
      { label: "Calculating profit, loss, and smart money choices", tag: "Commercial" },
      { label: "Presenting a story, poem, artwork, or speech", tag: "Art & Media" },
      { label: "Arguing a point in Debate Club or explaining why events happened", tag: "Humanities & Law" },
    ],
  },
];

const JSS_TALENTS = [
  "Solving Math & Logic Puzzles",
  "Building & Fixing Things",
  "Debating & Persuading People",
  "Writing Stories & Essays",
  "Drawing, Music & Visual Design",
  "Buying, Selling & Managing Money",
  "Helping Sick People or Animals",
  "Computers, Games & Coding",
  "Leading Clubs & Organizing Friends",
];

const JSS_LEARNING_STYLES = [
  "Hands-on examples, visuals, and step-by-step practice",
  "Reading deeply, writing notes, and researching",
  "Group discussions, debates, and teaching friends",
  "Watching videos, experimenting, and building projects",
];

const SS_TARGET_COUNTRIES = [
  "Study Locally Only",
  "United Kingdom",
  "Canada",
  "United States",
  "Germany / Europe",
  "Ghana / South Africa",
  "Australia",
];

const SS_INDUSTRIES = [
  "Medicine, Pharmacy & Health",
  "Software, AI & Data",
  "Engineering & Renewable Energy",
  "Finance, Banking & Accounting",
  "Law, Diplomacy & Governance",
  "Architecture & Urban Design",
  "Media, Film, Branding & Communications",
  "Business, Economics & Startups",
  "Agriculture, Climate & Food Science",
  "Education, Psychology & Research",
];

const SS_FUNDING_PLANS = [
  "Federal / Public University or Scholarship-Funded Abroad",
  "State or Private University Locally",
  "Can Fund Studying Abroad Directly",
  "Need Full Scholarships / Grants Locally or Abroad",
];

const SS_BACKUP_OPTIONS = [
  "Yes — show me smart backup courses if cut-offs are competitive",
  "Only interested in my #1 target course & closely linked paths",
];

const UG_EXPOSURE_OPTIONS = [
  "SIWES / Industrial Training",
  "Paid or Unpaid Internship",
  "Personal / GitHub / Portfolio Projects",
  "Departmental / Campus Tech or Business Club",
  "Academic Lab / Research Assistant",
  "Freelance or Campus Side Business",
  "None yet — ready to start!",
];

const UG_PATHWAYS = [
  "High-Growth Industry Job (Local)",
  "Global Remote Tech / Knowledge Role",
  "MSc / PhD Scholarship Abroad",
  "Startup Founder / Consulting Business",
  "Corporate Management Trainee (Banking / Oil & Gas / FMCG)",
  "Public Policy / Civil Service / Academia",
];

const GRAD_TRANSITION_MODES = [
  "Accelerate in My Current Field (Higher Pay / Promotion)",
  "Lateral Pivot (Leverage Transferable Skills into Adjacent Role)",
  "Complete Career Switch (Enter a Brand New Industry)",
  "Build a Business / Consulting Venture From My Discipline",
  "Land a Global Remote Role or MSc/PhD Abroad",
];

const GRAD_VENTURE_INTERESTS = [
  "Consulting / Freelance Agency",
  "Digital Product / Tech / SaaS",
  "Local Service or Trade Business",
  "Coaching, Content & Education",
  "AgriTech / Health / Engineering Venture",
  "Focused on Employment First (Show Light Side Ideas)",
];

function toggleArray(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
}

function resolveMultiWithOther(list: string[], customText: string): string[] {
  const cleaned = list.filter((x) => x !== OTHER_KEY);
  const extras = customText
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return list.includes(OTHER_KEY) ? [...cleaned, ...extras] : cleaned;
}

function resolveSingleWithOther(selected: string, customText: string): string {
  if (selected === OTHER_KEY) {
    return customText.trim() || "Other (Custom)";
  }
  return selected;
}

export function StageAssessmentWizard({
  stage,
  profile,
  examStrengths,
  examWeaknesses,
  cgpaRecord,
  submitting,
  onCancel,
  onSubmit,
}: StageAssessmentWizardProps) {
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const fullName = profile?.fullName || profile?.displayName || "Akeko Scholar";

  // ── Shared Country ──
  const [country, setCountry] = useState(profile?.country || "Nigeria");
  const [customCountry, setCustomCountry] = useState("");

  // ── JSS State ──
  const [jssClass, setJssClass] = useState(
    profile?.currentClass && profile.currentClass.startsWith("JSS")
      ? profile.currentClass
      : "JSS3"
  );
  const [jssDreamCareers, setJssDreamCareers] = useState<string[]>([]);
  const [jssCustomDream, setJssCustomDream] = useState("");
  const [jssSubjectRatings, setJssSubjectRatings] = useState<
    Record<string, "love" | "good" | "tough">
  >({
    "English Language": "good",
    Mathematics: "good",
    "Basic Science": "good",
  });
  const [jssScenarioPicks, setJssScenarioPicks] = useState<Record<string, string>>({});
  const [jssScenarioOther, setJssScenarioOther] = useState<Record<string, string>>({});
  const [jssTalents, setJssTalents] = useState<string[]>([]);
  const [jssOtherTalent, setJssOtherTalent] = useState("");
  const [jssLearningStyle, setJssLearningStyle] = useState(JSS_LEARNING_STYLES[0]);
  const [jssOtherLearningStyle, setJssOtherLearningStyle] = useState("");
  const [jssNote, setJssNote] = useState("");

  // ── SS State ──
  const [ssClass, setSsClass] = useState(
    profile?.currentClass && !profile.currentClass.startsWith("JSS")
      ? profile.currentClass
      : "SS2"
  );
  const [ssStream, setSsStream] = useState<string>(profile?.academicStream || "Science");
  const [ssTargetCountries, setSsTargetCountries] = useState<string[]>(["United Kingdom", "Canada"]);
  const [ssOtherTargetCountry, setSsOtherTargetCountry] = useState("");
  const [ssExamYear, setSsExamYear] = useState(profile?.targetExamYear || "2027");
  const [ssSubjects, setSsSubjects] = useState<string[]>(
    profile?.currentSubjects && profile.currentSubjects.length > 0
      ? profile.currentSubjects
      : STREAM_SUBJECT_SUGGESTIONS[profile?.academicStream || "Science"]?.slice(0, 7) || [
          "English",
          "Mathematics",
          "Physics",
          "Chemistry",
          "Biology",
        ]
  );
  const [ssShowOtherSubject, setSsShowOtherSubject] = useState(false);
  const [ssCustomSubject, setSsCustomSubject] = useState("");
  const [ssStrongSubjects, setSsStrongSubjects] = useState<string[]>(
    Array.from(new Set(examStrengths.map((s) => s.subject))).slice(0, 4)
  );
  const [ssWeakSubjects, setSsWeakSubjects] = useState<string[]>(
    Array.from(new Set(examWeaknesses.map((w) => w.subject))).slice(0, 4)
  );
  const [ssIndustries, setSsIndustries] = useState<string[]>([]);
  const [ssOtherIndustry, setSsOtherIndustry] = useState("");
  const [ssDreamCareer, setSsDreamCareer] = useState(profile?.careerPathChoice || "");
  const [ssFundingPlan, setSsFundingPlan] = useState(SS_FUNDING_PLANS[0]);
  const [ssOtherFundingPlan, setSsOtherFundingPlan] = useState("");
  const [ssBackupOpenness, setSsBackupOpenness] = useState(SS_BACKUP_OPTIONS[0]);
  const [ssOtherBackupOpenness, setSsOtherBackupOpenness] = useState("");
  const [ssNote, setSsNote] = useState("");

  // ── Undergraduate State ──
  const [ugInstitution, setUgInstitution] = useState(profile?.institution || "");
  const [ugInstType, setUgInstType] = useState(profile?.institutionType || "University");
  const [ugDiscipline, setUgDiscipline] = useState(
    profile?.discipline || profile?.course || ""
  );
  const [ugLevel, setUgLevel] = useState(profile?.currentLevel || "300 Level");
  const [ugCgpaBand, setUgCgpaBand] = useState(() => {
    if (cgpaRecord && typeof cgpaRecord.priorCgpa === "number" && cgpaRecord.priorCgpa > 0) {
      return `${cgpaRecord.priorCgpa.toFixed(2)} / ${cgpaRecord.scale}`;
    }
    return "Second Class Upper (3.50 – 4.49 / 5.0)";
  });
  const [ugLovedCourses, setUgLovedCourses] = useState(
    profile?.currentCourses?.slice(0, 3).join(", ") || ""
  );
  const [ugHatedCourses, setUgHatedCourses] = useState("");
  const [ugTools, setUgTools] = useState((profile?.skills || []).join(", "));
  const [ugExposure, setUgExposure] = useState<string[]>([]);
  const [ugOtherExposure, setUgOtherExposure] = useState("");
  const [ugPracticalScore, setUgPracticalScore] = useState(7);
  const [ugPathway, setUgPathway] = useState(UG_PATHWAYS[0]);
  const [ugOtherPathway, setUgOtherPathway] = useState("");
  const [ugHoursPerWeek, setUgHoursPerWeek] = useState("6–10 hours / week");
  const [ugBudget, setUgBudget] = useState("Free & Student-Discount Only");
  const [ugCuriosity, setUgCuriosity] = useState("");

  // ── Graduate State ──
  const [gradQual, setGradQual] = useState(
    profile?.highestQualification || GRADUATE_QUALIFICATIONS[0]
  );
  const [gradDiscipline, setGradDiscipline] = useState(profile?.discipline || "");
  const [gradStatus, setGradStatus] = useState(
    profile?.employmentStatus || GRADUATE_STATUSES[1]
  );
  const [gradCurrentRole, setGradCurrentRole] = useState(profile?.currentJobTitle || "");
  const [gradYearsExp, setGradYearsExp] = useState(
    profile?.yearsOfExperience || GRADUATE_EXPERIENCE_BANDS[0]
  );
  const [gradRemotePref, setGradRemotePref] = useState("Open to Hybrid, Local & Global Remote");
  const [gradCoreSkills, setGradCoreSkills] = useState((profile?.skills || []).join(", "));
  const [gradTools, setGradTools] = useState("");
  const [gradBiggestWin, setGradBiggestWin] = useState("");
  const [gradTransitionMode, setGradTransitionMode] = useState(GRAD_TRANSITION_MODES[0]);
  const [gradOtherTransitionMode, setGradOtherTransitionMode] = useState("");
  const [gradTargetRole, setGradTargetRole] = useState(profile?.targetRole || "");
  const [gradPainPoints, setGradPainPoints] = useState("");
  const [gradHoursPerWeek, setGradHoursPerWeek] = useState("8–12 hours / week");
  const [gradBudget, setGradBudget] = useState("Under ₦100,000 / Free Financial Aid");
  const [gradTimeline, setGradTimeline] = useState("3–6 Months");
  const [gradSalaryFlex, setGradSalaryFlex] = useState(
    "Open to a strategic bridge role if growth is fast"
  );
  const [gradVentureInterests, setGradVentureInterests] = useState<string[]>([
    "Consulting / Freelance Agency",
  ]);
  const [gradOtherVenture, setGradOtherVenture] = useState("");
  const [gradCapitalTier, setGradCapitalTier] = useState("Bootstrap (Under ₦100k / $100)");
  const [gradVision, setGradVision] = useState(profile?.primaryGoal || "");

  const stepLabels: Record<CareerTrackStage, string[]> = {
    jss: [
      "Class & Dreams",
      "JSS Subjects",
      "Thinking Scenarios",
      "Talents & Hobbies",
      "Style & Analyze",
    ],
    ss: [
      "Stream & Countries",
      "Subjects & Grades",
      "Interests & Dream",
      "Funding & Backups",
      "Goals & Analyze",
    ],
    undergraduate: [
      "Degree & CGPA",
      "Course Affinity",
      "Hands-On & Tools",
      "Pathway & Budget",
      "Doubts & Analyze",
    ],
    graduate: [
      "Background & Status",
      "Skills & Wins",
      "Positioning & Pivot",
      "Time, Budget & Risk",
      "Ventures & Analyze",
    ],
  };

  const resolvedCountry = country === "Other" ? customCountry.trim() || "Nigeria" : country;

  const handleFinish = async () => {
    if (stage === "jss") {
      const lovedSubjects = Object.entries(jssSubjectRatings)
        .filter(([, v]) => v === "love")
        .map(([k]) => k);
      const goodSubjects = Object.entries(jssSubjectRatings)
        .filter(([, v]) => v === "good")
        .map(([k]) => k);
      const toughSubjects = Object.entries(jssSubjectRatings)
        .filter(([, v]) => v === "tough")
        .map(([k]) => k);

      const resolvedScenarios: Record<string, string> = {};
      Object.entries(jssScenarioPicks).forEach(([k, v]) => {
        resolvedScenarios[k] = v === OTHER_KEY ? jssScenarioOther[k]?.trim() || "Other" : v;
      });

      await onSubmit("jss", {
        fullName,
        country: resolvedCountry,
        currentClass: jssClass,
        dreamCareers: resolveMultiWithOther(jssDreamCareers, jssCustomDream),
        lovedSubjects,
        goodSubjects,
        toughSubjects,
        scenarioChoices: resolvedScenarios,
        talentsAndHobbies: resolveMultiWithOther(jssTalents, jssOtherTalent),
        learningStyle: resolveSingleWithOther(jssLearningStyle, jssOtherLearningStyle),
        personalQuestionOrNote: jssNote.trim(),
      });
      return;
    }

    if (stage === "ss") {
      await onSubmit("ss", {
        fullName,
        country: resolvedCountry,
        currentClass: ssClass,
        academicStream: ssStream,
        targetCountries: resolveMultiWithOther(ssTargetCountries, ssOtherTargetCountry),
        targetExamYear: ssExamYear,
        currentSubjects: ssSubjects,
        strongestSubjects: ssStrongSubjects,
        challengingSubjects: ssWeakSubjects,
        industriesOfInterest: resolveMultiWithOther(ssIndustries, ssOtherIndustry),
        dreamCareer: ssDreamCareer.trim(),
        fundingPlan: resolveSingleWithOther(ssFundingPlan, ssOtherFundingPlan),
        openToBackupCourses: resolveSingleWithOther(ssBackupOpenness, ssOtherBackupOpenness),
        personalGoalsAndDilemmas: ssNote.trim(),
      });
      return;
    }

    if (stage === "undergraduate") {
      await onSubmit("undergraduate", {
        fullName,
        country: resolvedCountry,
        institution: ugInstitution.trim() || "Higher Institution",
        institutionType: ugInstType,
        discipline: ugDiscipline.trim() || "General Studies",
        currentLevel: ugLevel,
        cgpaBand: ugCgpaBand,
        enjoyedAndHighGradeCourses: ugLovedCourses.trim(),
        dislikedOrToughCourses: ugHatedCourses.trim(),
        toolsAndSoftwareUsed: ugTools.trim(),
        practicalExposure: resolveMultiWithOther(ugExposure, ugOtherExposure),
        handsOnVsTheoryScore: ugPracticalScore,
        preferredPostGradPathway: resolveSingleWithOther(ugPathway, ugOtherPathway),
        weeklyUpskillingHours: ugHoursPerWeek,
        trainingBudget: ugBudget,
        curiositiesAndUncertainties: ugCuriosity.trim(),
      });
      return;
    }

    await onSubmit("graduate", {
      fullName,
      country: resolvedCountry,
      highestQualification: gradQual,
      discipline: gradDiscipline.trim() || "General Discipline",
      employmentStatus: gradStatus,
      currentOrRecentRole: gradCurrentRole.trim() || "Fresh Graduate",
      yearsOfExperience: gradYearsExp,
      remoteAndRelocationPreference: gradRemotePref,
      coreSkills: gradCoreSkills.trim(),
      toolsMastered: gradTools.trim(),
      biggestWorkOrProjectWin: gradBiggestWin.trim(),
      transitionMode: resolveSingleWithOther(gradTransitionMode, gradOtherTransitionMode),
      targetRoleIdea: gradTargetRole.trim() || "Open to AI recommendations",
      currentPainPoints: gradPainPoints.trim(),
      weeklyLearningHours: gradHoursPerWeek,
      trainingBudget: gradBudget,
      targetTimeline: gradTimeline,
      bridgeRoleAndSalaryFlexibility: gradSalaryFlex,
      ventureInterests: resolveMultiWithOther(gradVentureInterests, gradOtherVenture),
      startupCapitalTier: gradCapitalTier,
      fiveYearVision: gradVision.trim(),
    });
  };

  const labels = stepLabels[stage];
  const ssSuggestedForStream =
    STREAM_SUBJECT_SUGGESTIONS[ssStream] || STREAM_SUBJECT_SUGGESTIONS.Science;

  return (
    <div className="w-full overflow-x-hidden rounded-xl border bg-card p-5 sm:p-7 space-y-6 shadow-sm">
      {/* Stepper Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pr-10">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-light px-3 py-1 text-xs font-extrabold text-brand">
            <Compass className="h-3.5 w-3.5" />
            Step {step} of 5 · {labels[step - 1]}
          </span>
          <h2 className="mt-1.5 font-heading text-lg font-extrabold sm:text-xl">
            {stage === "jss"
              ? "Junior Secondary Stream & Career Discovery"
              : stage === "ss"
                ? "Senior Secondary Career & University Assessment"
                : stage === "undergraduate"
                  ? "Higher Institution Specialization Diagnostic"
                  : "Graduate Positioning, Transition & Venture Assessment"}
          </h2>
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border bg-background px-3.5 py-2 text-xs font-bold hover:border-brand"
          >
            Back
          </button>
        )}
      </div>

      {/* Progress Pills */}
      <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
        {labels.map((lbl, idx) => {
          const n = (idx + 1) as 1 | 2 | 3 | 4 | 5;
          const active = step === n;
          const done = step > n;
          return (
            <button
              key={lbl}
              type="button"
              onClick={() => setStep(n)}
              className={`flex min-w-0 items-center gap-1.5 rounded-xl border px-2 py-2 text-left text-xs font-bold transition ${
                active
                  ? "border-brand bg-brand-light text-brand"
                  : done
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : "bg-background text-muted-foreground hover:border-brand/40"
              }`}
            >
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-card text-xs">
                {done ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> : n}
              </span>
              <span className="hidden truncate md:inline">{lbl}</span>
            </button>
          );
        })}
      </div>

      {/* ======================== TRACK 1: JSS ======================== */}
      {stage === "jss" && (
        <div className="space-y-5">
          {step === 1 && (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-bold">Your Current JSS Class</label>
                  <div className="mt-1.5 flex gap-2">
                    {["JSS1", "JSS2", "JSS3"].map((cls) => (
                      <button
                        key={cls}
                        type="button"
                        onClick={() => setJssClass(cls)}
                        className={`flex-1 rounded-xl border py-2.5 text-xs font-bold transition ${
                          jssClass === cls
                            ? "border-brand bg-brand text-white"
                            : "bg-background hover:border-brand/40"
                        }`}
                      >
                        {cls}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="text-xs font-bold">Your Country</label>
                  <select
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-xs font-semibold focus:outline-none focus:border-brand"
                  >
                    {COUNTRIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  {country === "Other" && (
                    <input
                      value={customCountry}
                      onChange={(e) => setCustomCountry(e.target.value)}
                      placeholder="Enter your country..."
                      className="mt-2 w-full rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                    />
                  )}
                </div>
              </div>

              <div>
                <p className="text-xs font-bold">
                  Have you ever dreamed of becoming any of these? (Pick 1–3, or choose &quot;Others&quot;)
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  We&apos;ll give you an honest, friendly Dream Reality Check and show what stream &amp; subjects it takes.
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {[...JSS_DREAM_CAREERS, OTHER_KEY].map((d) => {
                    const active = jssDreamCareers.includes(d);
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setJssDreamCareers((prev) => toggleArray(prev, d))}
                        className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                          active
                            ? "border-brand bg-brand text-white"
                            : "bg-background text-muted-foreground hover:border-brand/50"
                        }`}
                      >
                        {d === OTHER_KEY ? "+ Others (Specify)" : d}
                      </button>
                    );
                  })}
                </div>
                {jssDreamCareers.includes(OTHER_KEY) && (
                  <input
                    value={jssCustomDream}
                    onChange={(e) => setJssCustomDream(e.target.value)}
                    placeholder="Type your dream career(s), e.g., Robotics Engineer, Chef, Football Analyst..."
                    className="mt-3 w-full rounded-xl border border-brand/50 bg-background px-3.5 py-2.5 text-xs focus:outline-none focus:border-brand"
                  />
                )}
              </div>
            </>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <div>
                <p className="text-xs font-bold">How do you feel about each JSS subject?</p>
                <p className="text-xs text-muted-foreground">
                  Be honest! This helps us find whether Science, Commercial, Art, or Humanities fits you naturally.
                </p>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {JSS_SUBJECTS.map((subj) => {
                  const val = jssSubjectRatings[subj] || "good";
                  return (
                    <div
                      key={subj}
                      className="flex items-center justify-between gap-2 rounded-2xl border bg-background px-3.5 py-2.5"
                    >
                      <span className="text-xs font-bold">{subj}</span>
                      <div className="flex gap-1 shrink-0">
                        {(
                          [
                            { id: "love", label: "Love it", cls: "bg-emerald-600 text-white border-emerald-600" },
                            { id: "good", label: "Okay", cls: "bg-brand text-white border-brand" },
                            { id: "tough", label: "Tough", cls: "bg-brand text-white border-brand" },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              setJssSubjectRatings((prev) => ({ ...prev, [subj]: opt.id }))
                            }
                            className={`rounded-lg border px-2 py-1 text-xs font-bold transition ${
                              val === opt.id
                                ? opt.cls
                                : "bg-card text-muted-foreground hover:border-brand/40"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <p className="text-xs font-bold">
                Quick Fun Scenarios — Pick what sounds MOST like you!
              </p>
              {JSS_SCENARIOS.map((sc) => (
                <div key={sc.id} className="space-y-2 rounded-2xl border bg-background p-4">
                  <p className="text-xs font-extrabold">{sc.question}</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {[...sc.options, { label: OTHER_KEY, tag: "Custom" }].map((opt) => {
                      const picked = jssScenarioPicks[sc.id] === opt.label;
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() =>
                            setJssScenarioPicks((prev) => ({ ...prev, [sc.id]: opt.label }))
                          }
                          className={`rounded-xl border p-3 text-left text-xs font-semibold transition ${
                            picked
                              ? "border-brand bg-brand-light text-brand"
                              : "bg-card text-muted-foreground hover:border-brand/40"
                          }`}
                        >
                          {opt.label === OTHER_KEY ? "Others (Describe what you'd do)" : opt.label}
                        </button>
                      );
                    })}
                  </div>
                  {jssScenarioPicks[sc.id] === OTHER_KEY && (
                    <input
                      value={jssScenarioOther[sc.id] || ""}
                      onChange={(e) =>
                        setJssScenarioOther((prev) => ({ ...prev, [sc.id]: e.target.value }))
                      }
                      placeholder="Tell us what you would prefer to do..."
                      className="mt-2 w-full rounded-xl border border-brand/50 bg-card px-3 py-2 text-xs focus:outline-none focus:border-brand"
                    />
                  )}
                </div>
              ))}
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <p className="text-xs font-bold">
                Which activities &amp; natural talents feel easiest or most exciting to you? ({jssTalents.length} selected)
              </p>
              <div className="flex flex-wrap gap-2">
                {[...JSS_TALENTS, OTHER_KEY].map((t) => {
                  const active = jssTalents.includes(t);
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setJssTalents((prev) => toggleArray(prev, t))}
                      className={`rounded-full border px-3.5 py-2 text-xs font-semibold transition ${
                        active
                          ? "border-brand bg-brand text-white"
                          : "bg-background text-muted-foreground hover:border-brand/50"
                      }`}
                    >
                      {t === OTHER_KEY ? "+ Others (Specify)" : t}
                    </button>
                  );
                })}
              </div>
              {jssTalents.includes(OTHER_KEY) && (
                <input
                  value={jssOtherTalent}
                  onChange={(e) => setJssOtherTalent(e.target.value)}
                  placeholder="Enter other talents or hobbies (comma-separated)..."
                  className="w-full rounded-xl border border-brand/50 bg-background px-3.5 py-2.5 text-xs focus:outline-none focus:border-brand"
                />
              )}
            </div>
          )}

          {step === 5 && (
            <div className="space-y-4">
              <div>
                <label className="text-xs font-bold">How do you learn new things best?</label>
                <div className="mt-2 grid gap-2.5 sm:grid-cols-2">
                  {[...JSS_LEARNING_STYLES, OTHER_KEY].map((ls) => (
                    <button
                      key={ls}
                      type="button"
                      onClick={() => setJssLearningStyle(ls)}
                      className={`rounded-xl border p-3 text-left text-xs font-semibold transition ${
                        jssLearningStyle === ls
                          ? "border-brand bg-brand-light text-brand"
                          : "bg-background hover:border-brand/40"
                      }`}
                    >
                      {ls === OTHER_KEY ? "Others (Describe your learning style)" : ls}
                    </button>
                  ))}
                </div>
                {jssLearningStyle === OTHER_KEY && (
                  <input
                    value={jssOtherLearningStyle}
                    onChange={(e) => setJssOtherLearningStyle(e.target.value)}
                    placeholder="Describe how you learn best..."
                    className="mt-2.5 w-full rounded-xl border border-brand/50 bg-background px-3.5 py-2.5 text-xs focus:outline-none focus:border-brand"
                  />
                )}
              </div>
              <div>
                <label className="text-xs font-bold">
                  Anything else you want your AI Counselor to know? (Optional)
                </label>
                <textarea
                  rows={3}
                  value={jssNote}
                  onChange={(e) => setJssNote(e.target.value)}
                  placeholder="e.g., My dad wants me to pick Science, but I really enjoy Business Studies and Computer Studies..."
                  className="mt-1.5 w-full rounded-xl border bg-background p-3 text-xs focus:outline-none focus:border-brand"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* ======================== TRACK 2: SS ======================== */}
      {stage === "ss" && (
        <div className="space-y-5">
          {step === 1 && (
            <>
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="text-xs font-bold">Current Class</label>
                  <select
                    value={ssClass}
                    onChange={(e) => setSsClass(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-xs font-semibold focus:outline-none focus:border-brand"
                  >
                    {["SS1", "SS2", "SS3", "JAMB / Post-Secondary Candidate"].map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold">Current Academic Stream</label>
                  <select
                    value={ssStream}
                    onChange={(e) => {
                      const next = e.target.value;
                      setSsStream(next);
                      const defaults = STREAM_SUBJECT_SUGGESTIONS[next];
                      if (defaults) setSsSubjects(defaults.slice(0, 7));
                    }}
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-xs font-semibold focus:outline-none focus:border-brand"
                  >
                    {ACADEMIC_STREAMS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold">Home Country &amp; Exam Year</label>
                  <div className="mt-1.5 flex gap-2">
                    <select
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="min-w-0 flex-1 rounded-xl border bg-background px-2.5 py-2.5 text-xs font-semibold focus:outline-none focus:border-brand"
                    >
                      {COUNTRIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <input
                      value={ssExamYear}
                      onChange={(e) => setSsExamYear(e.target.value)}
                      className="w-20 shrink-0 rounded-xl border bg-background px-2.5 py-2.5 text-xs font-semibold focus:outline-none focus:border-brand"
                      placeholder="2027"
                    />
                  </div>
                  {country === "Other" && (
                    <input
                      value={customCountry}
                      onChange={(e) => setCustomCountry(e.target.value)}
                      placeholder="Enter your country..."
                      className="mt-2 w-full rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                    />
                  )}
                </div>
              </div>

              <div>
                <p className="text-xs font-bold">
                  Where would you consider attending university? (We&apos;ll map BOTH local &amp; international universities)
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {[...SS_TARGET_COUNTRIES, OTHER_KEY].map((tc) => {
                    const active = ssTargetCountries.includes(tc);
                    return (
                      <button
                        key={tc}
                        type="button"
                        onClick={() => setSsTargetCountries((prev) => toggleArray(prev, tc))}
                        className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                          active
                            ? "border-brand bg-brand text-white"
                            : "bg-background text-muted-foreground hover:border-brand/50"
                        }`}
                      >
                        {tc === OTHER_KEY ? "+ Others (Specify)" : tc}
                      </button>
                    );
                  })}
                </div>
                {ssTargetCountries.includes(OTHER_KEY) && (
                  <input
                    value={ssOtherTargetCountry}
                    onChange={(e) => setSsOtherTargetCountry(e.target.value)}
                    placeholder="Enter other destination country/countries (e.g., Netherlands, UAE, Malaysia)..."
                    className="mt-2.5 w-full rounded-xl border border-brand/50 bg-background px-3.5 py-2.5 text-xs focus:outline-none focus:border-brand"
                  />
                )}
              </div>
            </>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div>
                <p className="text-xs font-bold">
                  Your Registered SS Subjects ({ssSubjects.length}) — We&apos;ll validate your WAEC &amp; JAMB eligibility!
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {Array.from(new Set([...ssSuggestedForStream, ...ssSubjects])).map((subj) => {
                    const active = ssSubjects.includes(subj);
                    return (
                      <button
                        key={subj}
                        type="button"
                        onClick={() => setSsSubjects((prev) => toggleArray(prev, subj))}
                        className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                          active
                            ? "border-brand bg-brand text-white"
                            : "bg-background text-muted-foreground hover:border-brand/50"
                        }`}
                      >
                        {subj}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setSsShowOtherSubject((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                      ssShowOtherSubject
                        ? "border-brand bg-brand-light text-brand"
                        : "bg-background text-muted-foreground hover:border-brand/50"
                    }`}
                  >
                    <Plus className="h-3 w-3" /> Others (Add Subject)
                  </button>
                </div>
                {ssShowOtherSubject && (
                  <div className="mt-2.5 flex gap-2 max-w-md">
                    <input
                      value={ssCustomSubject}
                      onChange={(e) => setSsCustomSubject(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          const clean = ssCustomSubject.trim();
                          if (clean && !ssSubjects.includes(clean)) {
                            setSsSubjects((prev) => [...prev, clean]);
                            setSsCustomSubject("");
                          }
                        }
                      }}
                      placeholder="Enter subject (e.g., Technical Drawing, French, Catering)..."
                      className="flex-1 rounded-xl border border-brand/50 bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const clean = ssCustomSubject.trim();
                        if (clean && !ssSubjects.includes(clean)) {
                          setSsSubjects((prev) => [...prev, clean]);
                          setSsCustomSubject("");
                        }
                      }}
                      className="rounded-xl bg-brand px-3.5 py-2 text-xs font-bold text-white"
                    >
                      + Add
                    </button>
                  </div>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-2xl border bg-background p-4">
                  <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                    Your Strongest Subjects
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {ssSubjects.map((s) => {
                      const active = ssStrongSubjects.includes(s);
                      return (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setSsStrongSubjects((prev) => toggleArray(prev, s))}
                          className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                            active
                              ? "border-emerald-600 bg-emerald-600 text-white"
                              : "bg-card text-muted-foreground"
                          }`}
                        >
                          {s}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="rounded-2xl border bg-background p-4">
                  <p className="text-xs font-bold text-brand">
                    Subjects You Find Challenging
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {ssSubjects.map((s) => {
                      const active = ssWeakSubjects.includes(s);
                      return (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setSsWeakSubjects((prev) => toggleArray(prev, s))}
                          className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                            active
                              ? "border-brand bg-brand text-white"
                              : "bg-card text-muted-foreground"
                          }`}
                        >
                          {s}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div>
                <p className="text-xs font-bold">
                  Industries &amp; Career Worlds That Excite You ({ssIndustries.length} selected)
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {[...SS_INDUSTRIES, OTHER_KEY].map((ind) => {
                    const active = ssIndustries.includes(ind);
                    return (
                      <button
                        key={ind}
                        type="button"
                        onClick={() => setSsIndustries((prev) => toggleArray(prev, ind))}
                        className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                          active
                            ? "border-cyan-500 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300"
                            : "bg-background text-muted-foreground hover:border-cyan-500/40"
                        }`}
                      >
                        {ind === OTHER_KEY ? "+ Others (Specify)" : ind}
                      </button>
                    );
                  })}
                </div>
                {ssIndustries.includes(OTHER_KEY) && (
                  <input
                    value={ssOtherIndustry}
                    onChange={(e) => setSsOtherIndustry(e.target.value)}
                    placeholder="Type other industry or career world (e.g., Aviation, Sports Management, Fashion Tech)..."
                    className="mt-2.5 w-full rounded-xl border border-cyan-500/50 bg-background px-3.5 py-2.5 text-xs focus:outline-none focus:border-cyan-500"
                  />
                )}
              </div>

              <div>
                <label className="text-xs font-bold">
                  Specific Career or Course Already on Your Mind (Optional)
                </label>
                <input
                  value={ssDreamCareer}
                  onChange={(e) => setSsDreamCareer(e.target.value)}
                  placeholder="e.g., Computer Science, Medicine, Corporate Law, Chartered Accounting, Architecture..."
                  className="mt-1.5 w-full rounded-xl border bg-background px-3.5 py-2.5 text-xs focus:outline-none focus:border-brand"
                />
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <div>
                <label className="text-xs font-bold">University Tuition / Funding Reality</label>
                <div className="mt-2 grid gap-2.5 sm:grid-cols-2">
                  {[...SS_FUNDING_PLANS, OTHER_KEY].map((fp) => (
                    <button
                      key={fp}
                      type="button"
                      onClick={() => setSsFundingPlan(fp)}
                      className={`rounded-xl border p-3 text-left text-xs font-semibold transition ${
                        ssFundingPlan === fp
                          ? "border-brand bg-brand-light text-brand"
                          : "bg-background hover:border-brand/40"
                      }`}
                    >
                      {fp === OTHER_KEY ? "Others (Specify your funding plan)" : fp}
                    </button>
                  ))}
                </div>
                {ssFundingPlan === OTHER_KEY && (
                  <input
                    value={ssOtherFundingPlan}
                    onChange={(e) => setSsOtherFundingPlan(e.target.value)}
                    placeholder="Describe your university funding situation..."
                    className="mt-2 w-full rounded-xl border border-brand/50 bg-background px-3.5 py-2.5 text-xs focus:outline-none focus:border-brand"
                  />
                )}
              </div>

              <div>
                <label className="text-xs font-bold">
                  Openness to Smart Alternative / Backup Courses
                </label>
                <div className="mt-2 grid gap-2.5 sm:grid-cols-2">
                  {[...SS_BACKUP_OPTIONS, OTHER_KEY].map((bo) => (
                    <button
                      key={bo}
                      type="button"
                      onClick={() => setSsBackupOpenness(bo)}
                      className={`rounded-xl border p-3 text-left text-xs font-semibold transition ${
                        ssBackupOpenness === bo
                          ? "border-brand bg-brand-light text-brand"
                          : "bg-background hover:border-brand/40"
                      }`}
                    >
                      {bo === OTHER_KEY ? "Others (Specify preference)" : bo}
                    </button>
                  ))}
                </div>
                {ssBackupOpenness === OTHER_KEY && (
                  <input
                    value={ssOtherBackupOpenness}
                    onChange={(e) => setSsOtherBackupOpenness(e.target.value)}
                    placeholder="Specify your backup course preference..."
                    className="mt-2 w-full rounded-xl border border-brand/50 bg-background px-3.5 py-2.5 text-xs focus:outline-none focus:border-brand"
                  />
                )}
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-4">
              <div>
                <label className="text-xs font-bold">
                  Personal Goals, Worries, or Parent Expectations (Optional)
                </label>
                <textarea
                  rows={4}
                  value={ssNote}
                  onChange={(e) => setSsNote(e.target.value)}
                  placeholder="e.g., I want a course with high 5-year demand globally, strong scholarship chances, and good remote income potential..."
                  className="mt-1.5 w-full rounded-xl border bg-background p-3.5 text-xs focus:outline-none focus:border-brand"
                />
              </div>
              {examStrengths.length > 0 && (
                <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 px-4 py-3 text-xs">
                  <p className="font-bold text-emerald-700 dark:text-emerald-300">
                    Synced with your live Akeko+ Exam Prep Mastery!
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    We automatically include your verified Exam Prep strengths &amp; weaknesses so your career &amp; subject recommendations stay grounded in real performance.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ======================== TRACK 3: UNDERGRADUATE ======================== */}
      {stage === "undergraduate" && (
        <div className="space-y-5">
          {step === 1 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="text-xs font-bold">Your Course / Discipline *</label>
                <input
                  value={ugDiscipline}
                  onChange={(e) => setUgDiscipline(e.target.value)}
                  placeholder="e.g., Computer Science, Mechanical Engineering, Economics, Law, Biochemistry"
                  className="mt-1.5 w-full rounded-xl border bg-background px-3.5 py-2.5 text-xs focus:outline-none focus:border-brand"
                />
              </div>
              <div>
                <label className="text-xs font-bold">Institution Name</label>
                <input
                  value={ugInstitution}
                  onChange={(e) => setUgInstitution(e.target.value)}
                  placeholder="e.g., University of Lagos, OAU, FUTA, Yabatech"
                  className="mt-1.5 w-full rounded-xl border bg-background px-3.5 py-2.5 text-xs focus:outline-none focus:border-brand"
                />
              </div>
              <div>
                <label className="text-xs font-bold">Institution Type &amp; Level</label>
                <div className="mt-1.5 flex gap-2">
                  <select
                    value={ugInstType}
                    onChange={(e) => setUgInstType(e.target.value)}
                    className="min-w-0 flex-1 rounded-xl border bg-background px-2.5 py-2.5 text-xs font-semibold focus:outline-none focus:border-brand"
                  >
                    {TERTIARY_INSTITUTION_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                  <select
                    value={ugLevel}
                    onChange={(e) => setUgLevel(e.target.value)}
                    className="min-w-0 flex-1 rounded-xl border bg-background px-2.5 py-2.5 text-xs font-semibold focus:outline-none focus:border-brand"
                  >
                    {TERTIARY_LEVELS.map((lv) => (
                      <option key={lv} value={lv}>
                        {lv}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="text-xs font-bold">Current CGPA Range &amp; Country</label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    value={ugCgpaBand}
                    onChange={(e) => setUgCgpaBand(e.target.value)}
                    className="min-w-0 flex-1 rounded-xl border bg-background px-3 py-2.5 text-xs focus:outline-none focus:border-brand"
                  />
                  <select
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="w-32 shrink-0 rounded-xl border bg-background px-2.5 py-2.5 text-xs font-semibold focus:outline-none focus:border-brand"
                  >
                    {COUNTRIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                {country === "Other" && (
                  <input
                    value={customCountry}
                    onChange={(e) => setCustomCountry(e.target.value)}
                    placeholder="Enter your country..."
                    className="mt-2 w-full rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                  />
                )}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div>
                <label className="text-xs font-bold">
                  Modules / Courses You Enjoyed &amp; Scored High In
                </label>
                <textarea
                  rows={2}
                  value={ugLovedCourses}
                  onChange={(e) => setUgLovedCourses(e.target.value)}
                  placeholder="e.g., Data Structures, Database Systems, Statistics, Software Engineering, Circuit Design..."
                  className="mt-1.5 w-full rounded-xl border bg-background p-3 text-xs focus:outline-none focus:border-brand"
                />
              </div>
              <div>
                <label className="text-xs font-bold">
                  Courses / Topics You Disliked or Found Draining
                </label>
                <textarea
                  rows={2}
                  value={ugHatedCourses}
                  onChange={(e) => setUgHatedCourses(e.target.value)}
                  placeholder="e.g., Pure Abstract Proofs, Hardware Assembly, Memorizing Heavy Theory..."
                  className="mt-1.5 w-full rounded-xl border bg-background p-3 text-xs focus:outline-none focus:border-brand"
                />
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div>
                <label className="text-xs font-bold">
                  Tools, Languages, Software or Lab Equipment You&apos;ve Touched
                </label>
                <input
                  value={ugTools}
                  onChange={(e) => setUgTools(e.target.value)}
                  placeholder="e.g., Python, Excel, AutoCAD, Figma, SQL, React, SPSS, MATLAB, Clinical Lab Tools..."
                  className="mt-1.5 w-full rounded-xl border bg-background px-3.5 py-2.5 text-xs focus:outline-none focus:border-brand"
                />
              </div>
              <div>
                <p className="text-xs font-bold">Practical Experience So Far</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {[...UG_EXPOSURE_OPTIONS, OTHER_KEY].map((ex) => {
                    const active = ugExposure.includes(ex);
                    return (
                      <button
                        key={ex}
                        type="button"
                        onClick={() => setUgExposure((prev) => toggleArray(prev, ex))}
                        className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                          active
                            ? "border-brand bg-brand text-white"
                            : "bg-background text-muted-foreground hover:border-brand/50"
                        }`}
                      >
                        {ex === OTHER_KEY ? "+ Others (Specify)" : ex}
                      </button>
                    );
                  })}
                </div>
                {ugExposure.includes(OTHER_KEY) && (
                  <input
                    value={ugOtherExposure}
                    onChange={(e) => setUgOtherExposure(e.target.value)}
                    placeholder="Describe your other practical experience (e.g., Hackathon, NGO volunteering)..."
                    className="mt-2.5 w-full rounded-xl border border-brand/50 bg-background px-3.5 py-2.5 text-xs focus:outline-none focus:border-brand"
                  />
                )}
              </div>
              <div>
                <div className="flex items-center justify-between text-xs font-bold">
                  <span>Work Preference: Pure Theory / Research (1) vs. Hands-On Building (10)</span>
                  <span className="rounded-md bg-brand-light px-2 py-0.5 text-brand">
                    {ugPracticalScore} / 10
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={10}
                  value={ugPracticalScore}
                  onChange={(e) => setUgPracticalScore(Number(e.target.value))}
                  className="mt-2 w-full accent-brand"
                />
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <div>
                <p className="text-xs font-bold">Primary Post-Graduation Direction</p>
                <div className="mt-2 grid gap-2.5 sm:grid-cols-2">
                  {[...UG_PATHWAYS, OTHER_KEY].map((pw) => (
                    <button
                      key={pw}
                      type="button"
                      onClick={() => setUgPathway(pw)}
                      className={`rounded-xl border p-3 text-left text-xs font-semibold transition ${
                        ugPathway === pw
                          ? "border-brand bg-brand-light text-brand"
                          : "bg-background hover:border-brand/40"
                      }`}
                    >
                      {pw === OTHER_KEY ? "Others (Specify your direction)" : pw}
                    </button>
                  ))}
                </div>
                {ugPathway === OTHER_KEY && (
                  <input
                    value={ugOtherPathway}
                    onChange={(e) => setUgOtherPathway(e.target.value)}
                    placeholder="Describe your preferred post-graduation path..."
                    className="mt-2.5 w-full rounded-xl border border-brand/50 bg-background px-3.5 py-2.5 text-xs focus:outline-none focus:border-brand"
                  />
                )}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-bold">Weekly Upskilling Time Outside Lectures</label>
                  <select
                    value={ugHoursPerWeek}
                    onChange={(e) => setUgHoursPerWeek(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-xs font-semibold focus:outline-none focus:border-brand"
                  >
                    {["3–5 hours / week", "6–10 hours / week", "11–18 hours / week", "20+ hours / week"].map(
                      (h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      )
                    )}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold">Certification &amp; Course Budget</label>
                  <select
                    value={ugBudget}
                    onChange={(e) => setUgBudget(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-xs font-semibold focus:outline-none focus:border-brand"
                  >
                    {[
                      "Free & Student-Discount Only",
                      "Low Budget (Under ₦50,000 / $35)",
                      "Moderate (₦50k – ₦200k)",
                      "Flexible for High-ROI Certifications",
                    ].map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-4">
              <div>
                <label className="text-xs font-bold">
                  Specializations You&apos;re Curious About — or Biggest Campus-to-Job Worry
                </label>
                <textarea
                  rows={4}
                  value={ugCuriosity}
                  onChange={(e) => setUgCuriosity(e.target.value)}
                  placeholder="e.g., I'm torn between Cybersecurity, Cloud DevOps, and AI Engineering — I want strong SIWES options and high global demand in 5 years..."
                  className="mt-1.5 w-full rounded-xl border bg-background p-3.5 text-xs focus:outline-none focus:border-brand"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* ======================== TRACK 4: GRADUATE ======================== */}
      {stage === "graduate" && (
        <div className="space-y-5">
          {step === 1 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="text-xs font-bold">Discipline / Degree Field *</label>
                <input
                  value={gradDiscipline}
                  onChange={(e) => setGradDiscipline(e.target.value)}
                  placeholder="e.g., Economics, Electrical Engineering, Mass Comm, Microbiology, Computer Science"
                  className="mt-1.5 w-full rounded-xl border bg-background px-3.5 py-2.5 text-xs focus:outline-none focus:border-brand"
                />
              </div>
              <div>
                <label className="text-xs font-bold">Highest Qualification</label>
                <select
                  value={gradQual}
                  onChange={(e) => setGradQual(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-xs font-semibold focus:outline-none focus:border-brand"
                >
                  {GRADUATE_QUALIFICATIONS.map((q) => (
                    <option key={q} value={q}>
                      {q}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold">Current Status &amp; Experience</label>
                <div className="mt-1.5 flex gap-2">
                  <select
                    value={gradStatus}
                    onChange={(e) => setGradStatus(e.target.value)}
                    className="min-w-0 flex-1 rounded-xl border bg-background px-2.5 py-2.5 text-xs font-semibold focus:outline-none focus:border-brand"
                  >
                    {GRADUATE_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <select
                    value={gradYearsExp}
                    onChange={(e) => setGradYearsExp(e.target.value)}
                    className="min-w-0 flex-1 rounded-xl border bg-background px-2.5 py-2.5 text-xs font-semibold focus:outline-none focus:border-brand"
                  >
                    {GRADUATE_EXPERIENCE_BANDS.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="text-xs font-bold">Current / Most Recent Role &amp; Country</label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    value={gradCurrentRole}
                    onChange={(e) => setGradCurrentRole(e.target.value)}
                    placeholder="e.g., Operations Officer, NYSC Intern, Analyst"
                    className="min-w-0 flex-1 rounded-xl border bg-background px-3 py-2.5 text-xs focus:outline-none focus:border-brand"
                  />
                  <select
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="w-32 shrink-0 rounded-xl border bg-background px-2.5 py-2.5 text-xs font-semibold focus:outline-none focus:border-brand"
                  >
                    {COUNTRIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                {country === "Other" && (
                  <input
                    value={customCountry}
                    onChange={(e) => setCustomCountry(e.target.value)}
                    placeholder="Enter your country..."
                    className="mt-2 w-full rounded-xl border bg-background px-3 py-2 text-xs focus:outline-none focus:border-brand"
                  />
                )}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div>
                <label className="text-xs font-bold">Core Domain &amp; Transferable Skills</label>
                <input
                  value={gradCoreSkills}
                  onChange={(e) => setGradCoreSkills(e.target.value)}
                  placeholder="e.g., Data Analysis, Project Coordination, Financial Modeling, Client Sales, Writing, Python..."
                  className="mt-1.5 w-full rounded-xl border bg-background px-3.5 py-2.5 text-xs focus:outline-none focus:border-brand"
                />
              </div>
              <div>
                <label className="text-xs font-bold">Tools &amp; Software You Already Use</label>
                <input
                  value={gradTools}
                  onChange={(e) => setGradTools(e.target.value)}
                  placeholder="e.g., Excel, Power BI, SQL, Figma, Notion, Canva, SAP, QuickBooks, AWS..."
                  className="mt-1.5 w-full rounded-xl border bg-background px-3.5 py-2.5 text-xs focus:outline-none focus:border-brand"
                />
              </div>
              <div>
                <label className="text-xs font-bold">
                  Biggest Work, NYSC, or Final-Year Project Win (Helps Craft Your Positioning Pitch)
                </label>
                <textarea
                  rows={2}
                  value={gradBiggestWin}
                  onChange={(e) => setGradBiggestWin(e.target.value)}
                  placeholder="e.g., Automated weekly inventory reporting using Excel saving 6 hours/week..."
                  className="mt-1.5 w-full rounded-xl border bg-background p-3 text-xs focus:outline-none focus:border-brand"
                />
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div>
                <p className="text-xs font-bold">Primary Career Positioning / Transition Mode</p>
                <div className="mt-2 grid gap-2">
                  {[...GRAD_TRANSITION_MODES, OTHER_KEY].map((tm) => (
                    <button
                      key={tm}
                      type="button"
                      onClick={() => setGradTransitionMode(tm)}
                      className={`rounded-xl border p-3 text-left text-xs font-semibold transition ${
                        gradTransitionMode === tm
                          ? "border-brand bg-brand-light text-brand"
                          : "bg-background hover:border-brand/40"
                      }`}
                    >
                      {tm === OTHER_KEY ? "Others (Describe your career transition goal)" : tm}
                    </button>
                  ))}
                </div>
                {gradTransitionMode === OTHER_KEY && (
                  <input
                    value={gradOtherTransitionMode}
                    onChange={(e) => setGradOtherTransitionMode(e.target.value)}
                    placeholder="Describe your exact transition or positioning goal..."
                    className="mt-2 w-full rounded-xl border border-brand/50 bg-background px-3.5 py-2.5 text-xs focus:outline-none focus:border-brand"
                  />
                )}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-bold">Target Role / Industry Idea (Optional)</label>
                  <input
                    value={gradTargetRole}
                    onChange={(e) => setGradTargetRole(e.target.value)}
                    placeholder="e.g., Product Manager, Data Analyst, Supply Chain Consultant..."
                    className="mt-1.5 w-full rounded-xl border bg-background px-3.5 py-2.5 text-xs focus:outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold">Work Location Preference</label>
                  <select
                    value={gradRemotePref}
                    onChange={(e) => setGradRemotePref(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-xs font-semibold focus:outline-none focus:border-brand"
                  >
                    {[
                      "Open to Hybrid, Local & Global Remote",
                      "Global Remote Only (USD / GBP / EUR)",
                      "Local On-Site / Hybrid",
                      "Willing to Relocate Abroad (Study / Skilled Visa)",
                    ].map((rp) => (
                      <option key={rp} value={rp}>
                        {rp}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="text-xs font-bold">Current Career Frustrations / Blockers</label>
                <input
                  value={gradPainPoints}
                  onChange={(e) => setGradPainPoints(e.target.value)}
                  placeholder="e.g., Applying to 50+ jobs with no callbacks, low pay ceiling, lack of verifiable portfolio..."
                  className="mt-1.5 w-full rounded-xl border bg-background px-3.5 py-2.5 text-xs focus:outline-none focus:border-brand"
                />
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="text-xs font-bold">Weekly Learning / Project Hours</label>
                <select
                  value={gradHoursPerWeek}
                  onChange={(e) => setGradHoursPerWeek(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-xs font-semibold focus:outline-none focus:border-brand"
                >
                  {["4–7 hours / week", "8–12 hours / week", "15–20 hours / week", "Full-Time (25+ hrs/wk)"].map(
                    (h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold">Training &amp; Certification Budget</label>
                <select
                  value={gradBudget}
                  onChange={(e) => setGradBudget(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-xs font-semibold focus:outline-none focus:border-brand"
                >
                  {[
                    "₦0 — Free & Financial Aid Only",
                    "Under ₦100,000 / Free Financial Aid",
                    "₦100,000 – ₦400,000",
                    "Flexible for Top Global Certifications",
                  ].map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold">Target Transition / Launch Timeline</label>
                <select
                  value={gradTimeline}
                  onChange={(e) => setGradTimeline(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-xs font-semibold focus:outline-none focus:border-brand"
                >
                  {["Fast (1–3 Months)", "3–6 Months", "6–12 Months", "12+ Months Strategic Pivot"].map(
                    (t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold">Bridge Role &amp; Salary Flexibility</label>
                <select
                  value={gradSalaryFlex}
                  onChange={(e) => setGradSalaryFlex(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-xs font-semibold focus:outline-none focus:border-brand"
                >
                  {[
                    "Open to a strategic bridge role if growth is fast",
                    "Cannot take a salary cut — need lateral or upward move",
                    "Fresh graduate — ready for entry-level or trainee roles",
                  ].map((sf) => (
                    <option key={sf} value={sf}>
                      {sf}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-4">
              <div>
                <p className="text-xs font-bold">
                  Businesses / Ventures You&apos;d Consider Starting From Your Discipline
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {[...GRAD_VENTURE_INTERESTS, OTHER_KEY].map((vi) => {
                    const active = gradVentureInterests.includes(vi);
                    return (
                      <button
                        key={vi}
                        type="button"
                        onClick={() => setGradVentureInterests((prev) => toggleArray(prev, vi))}
                        className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                          active
                            ? "border-emerald-600 bg-emerald-600 text-white"
                            : "bg-background text-muted-foreground hover:border-emerald-500/40"
                        }`}
                      >
                        {vi === OTHER_KEY ? "+ Others (Specify)" : vi}
                      </button>
                    );
                  })}
                </div>
                {gradVentureInterests.includes(OTHER_KEY) && (
                  <input
                    value={gradOtherVenture}
                    onChange={(e) => setGradOtherVenture(e.target.value)}
                    placeholder="Type other business or venture ideas you're interested in..."
                    className="mt-2.5 w-full rounded-xl border border-emerald-500/50 bg-background px-3.5 py-2.5 text-xs focus:outline-none focus:border-emerald-500"
                  />
                )}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-bold">Available Business Startup Capital Tier</label>
                  <select
                    value={gradCapitalTier}
                    onChange={(e) => setGradCapitalTier(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2.5 text-xs font-semibold focus:outline-none focus:border-brand"
                  >
                    {[
                      "Bootstrap (Under ₦100k / $100 — Skills First)",
                      "Lean Launch (₦100k – ₦500k)",
                      "Seed Capital (₦500k – ₦2M+)",
                    ].map((ct) => (
                      <option key={ct} value={ct}>
                        {ct}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold">5-Year Career &amp; Income Vision</label>
                  <input
                    value={gradVision}
                    onChange={(e) => setGradVision(e.target.value)}
                    placeholder="e.g., Earn $3k+/mo remotely or grow an independent consulting firm..."
                    className="mt-1.5 w-full rounded-xl border bg-background px-3.5 py-2.5 text-xs focus:outline-none focus:border-brand"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Footer Navigation */}
      <div className="flex items-center justify-between gap-3 border-t pt-4">
        <button
          type="button"
          disabled={step === 1 || submitting}
          onClick={() => setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4 | 5) : s))}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border bg-background px-4 py-2 text-xs font-bold disabled:opacity-40"
        >
          <ArrowLeft className="h-4 w-4" /> Back
        </button>

        {step < 5 ? (
          <button
            type="button"
            onClick={() => setStep((s) => ((s + 1) as 1 | 2 | 3 | 4 | 5))}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-brand px-5 py-2.5 text-xs font-bold text-white hover:bg-brand-dark"
          >
            Continue <ArrowRight className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleFinish()}
            className="bg-brand hover:bg-brand-dark transition-colors inline-flex shrink-0 items-center gap-2 rounded-xl px-6 py-2.5 text-xs font-extrabold text-white shadow-md disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Layers className="h-4 w-4" />
            )}
            {submitting ? "Generating 6 Matched Paths & Career DNA..." : "Generate My Career Report"}
          </button>
        )}
      </div>

      {submitting && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-brand/25 bg-brand-light/40 px-4 py-3 text-xs">
          <Target className="h-4 w-4 shrink-0 text-brand" />
          <span>
            Analyzing your {stage.toUpperCase()} profile, live academic signals, 5-year market outlook, and building 6 ranked recommendations...
          </span>
        </div>
      )}
    </div>
  );
}
