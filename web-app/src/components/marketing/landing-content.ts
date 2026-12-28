import type { ComponentType } from "react";
import {
  Bot,
  Briefcase,
  CalendarClock,
  Compass,
  FileText,
  GraduationCap,
  BookOpen,
  Users,
} from "lucide-react";

export interface HeroStageData {
  indexLabel: string;
  id: string;
  tabLabel: string;
  headlinePrefix: string;
  headlineHighlight: string;
  headlineSuffix?: string;
  writeUp: string;
  primaryCtaLabel: string;
  primaryCtaHref: string;
  previewTitle: string;
  previewStatus: string;
  previewFootnote: string;
  isConceptPreview?: boolean;
  previewLanguages?: string[];
  previewRows: Array<{ label: string; detail: string; status: string; tone?: "teal" | "blue" | "violet" }>;
  metrics: Array<{ label: string; value: string; accent?: boolean }>;
}

export const HERO_STAGES: HeroStageData[] = [
  {
    indexLabel: "01",
    id: "ai-tutor",
    tabLabel: "Adaptive AI Tutor",
    headlinePrefix: "An adaptive AI tutoring platform built for",
    headlineHighlight: "Nigerian scholars",
    writeUp:
      "Master complex subjects step by step in English, Yoruba, Igbo, Hausa, or Nigerian Pidgin—with structured syllabus guidance, diagram explanations, voice tutoring, and personalized examination preparation.",
    primaryCtaLabel: "Create Free Account",
    primaryCtaHref: "/sign-up",
    previewTitle: "Adaptive AI Tutor Studio",
    previewStatus: "Voice + Syllabus",
    previewFootnote: "Adapts to your syllabus, pace, and weak topics step by step",
    previewLanguages: ["English", "Yoruba", "Igbo", "Hausa", "Pidgin"],
    previewRows: [
      {
        label: "Step 1: Guided Concept Frame",
        detail: "Breaks tough topics down using clear everyday analogies",
        status: "Adapted",
        tone: "teal",
      },
      {
        label: "Step 2: Worked Proof & Notes",
        detail: "Walks through derivations, formulas, and uploaded slides",
        status: "Interactive",
        tone: "violet",
      },
      {
        label: "Step 3: Concept Mastery Check",
        detail: "Quick recall questions built to confirm true understanding",
        status: "Ready",
        tone: "blue",
      },
    ],
    metrics: [
      { label: "Tutor languages", value: "5 Languages (EN + Local)" },
      { label: "Study inputs", value: "Notes, PDFs & Voice" },
      { label: "Privacy standard", value: "NDPR Ready", accent: true },
    ],
  },
  {
    indexLabel: "02",
    id: "exam-prep",
    tabLabel: "Examination Preparation",
    headlinePrefix: "Focused exam preparation that helps students",
    headlineHighlight: "master every paper",
    writeUp:
      "Prepare confidently for JAMB, WAEC, NECO, BECE, and university course assessments with timed practice papers, diagram-aware theory grading, and topic-level mistake tracking.",
    primaryCtaLabel: "Create Free Account",
    primaryCtaHref: "/sign-up",
    previewTitle: "Exam Preparation Companion",
    previewStatus: "4-Subject /400",
    previewFootnote: "Timed objective & theory practice synced across web and Android",
    previewRows: [
      {
        label: "Use of English",
        detail: "Comprehension, lexis & oral forms guided practice",
        status: "84% Ready",
        tone: "teal",
      },
      {
        label: "Physics & Diagrams",
        detail: "Circuit, optics & mechanics theory grading feedback",
        status: "Focus Drill",
        tone: "violet",
      },
      {
        label: "Chemistry & Organic",
        detail: "Stoichiometry tables & reaction pathways review",
        status: "79% Ready",
        tone: "blue",
      },
      {
        label: "Mistake Vault",
        detail: "Low-accuracy topics isolated for guided revision",
        status: "14 Queued",
        tone: "teal",
      },
    ],
    metrics: [
      { label: "Exams supported", value: "BECE, WAEC, NECO, JAMB, Uni" },
      { label: "Practice formats", value: "Objective & Theory" },
      { label: "Revision focus", value: "Mistake Vault & Drills", accent: true },
    ],
  },
  {
    indexLabel: "03",
    id: "academic-career",
    tabLabel: "Academic & Career Growth",
    headlinePrefix: "From academic progress to your",
    headlineHighlight: "next opportunity",
    writeUp:
      "Connect weekly study planning, ATS-ready CV creation, realistic career mapping, verified scholarships, and parent or school oversight inside one continuous platform.",
    primaryCtaLabel: "Create Free Account",
    primaryCtaHref: "/sign-up",
    previewTitle: "Academic & Career Dashboard",
    previewStatus: "Concept Preview",
    isConceptPreview: true,
    previewFootnote: "One continuous learning journey from Secondary School through early career",
    previewRows: [
      {
        label: "Adaptive Study Planner",
        detail: "Balanced weekly study blocks weighted toward weak topics",
        status: "On Track",
        tone: "teal",
      },
      {
        label: "Career & Admissions Map",
        detail: "WAEC/JAMB subject combinations & university pathways",
        status: "6 Matches",
        tone: "blue",
      },
      {
        label: "Resume & Cover Letter Studio",
        detail: "Tailor CVs from live job or scholarship links across 5 A4 layouts",
        status: "ATS Ready",
        tone: "violet",
      },
      {
        label: "Opportunities & Portals",
        detail: "Verified scholarships, SIWES placements, and family oversight",
        status: "Connected",
        tone: "teal",
      },
    ],
    metrics: [
      { label: "Resume templates", value: "5 Print A4 Layouts" },
      { label: "Connected portals", value: "Student, Parent, School" },
      { label: "Starter allowance", value: "50 Free Credits", accent: true },
    ],
  },
];

export interface PlatformToolCard {
  id: string;
  number: string;
  category: string;
  title: string;
  description: string;
  bullets: string[];
  image: string;
  icon: ComponentType<{ className?: string }>;
  capabilityLabel: string;
  capabilityValue: string;
  ctaLabel: string;
  ctaHref: string;
  accent: "blue" | "violet" | "teal";
  uiSnippetTitle: string;
  uiSnippetRows: Array<{ label: string; value: string }>;
}

export const PLATFORM_TOOLS: PlatformToolCard[] = [
  {
    id: "ai-tutor",
    number: "01",
    category: "Adaptive AI Tutor",
    title: "Multilingual AI Tutor & Syllabus Studio",
    description:
      "Bring textbook pages, lecture PDFs, or past diagrams for step-by-step explanations and voice tutoring in English, Yoruba, Igbo, Hausa, and Nigerian Pidgin.",
    bullets: [
      "Structured syllabus tracking from JSS1 through university level.",
      "Voice and written tutoring across five Nigerian and global languages.",
      "Practice flashcards and concept checks built from each session.",
    ],
    image: "/images/landing/tool-01-ai-tutor.webp",
    icon: Bot,
    capabilityLabel: "Spoken & Written",
    capabilityValue: "5 Languages",
    ctaLabel: "Open AI Tutor",
    ctaHref: "/sign-up",
    accent: "violet",
    uiSnippetTitle: "Active Syllabus Step",
    uiSnippetRows: [
      { label: "Electrolysis & Faraday's Laws", value: "3/4 Steps" },
      { label: "Voice Language", value: "English / Yoruba" },
    ],
  },
  {
    id: "exam-prep",
    number: "02",
    category: "Exam Preparation",
    title: "Guided Exam Preparation & Paper Grading",
    description:
      "Assist students with JAMB, WAEC, NECO, BECE, and university course preparation using timed practice papers, diagram-aware theory grading, and topic-level mistake tracking.",
    bullets: [
      "Four-subject UTME practice marathon scored out of 400 with real past papers.",
      "Custom practice tests generated directly from uploaded lecture notes.",
      "Mistake tracking for low-accuracy syllabus topics and targeted revision.",
    ],
    image: "/images/landing/tool-02-exam-prep.webp",
    icon: GraduationCap,
    capabilityLabel: "Supported Exams",
    capabilityValue: "BECE, WAEC, NECO, JAMB & Uni",
    ctaLabel: "Explore Exam Prep",
    ctaHref: "/sign-up",
    accent: "blue",
    uiSnippetTitle: "Mock Readiness Ledger",
    uiSnippetRows: [
      { label: "UTME 4-Subject Marathon", value: "Scored /400" },
      { label: "Mistake Vault Remediation", value: "Topic-Targeted" },
    ],
  },
  {
    id: "study-planner",
    number: "03",
    category: "Study Planning",
    title: "Adaptive Study Planner",
    description:
      "Turn upcoming exam dates and weak subjects into balanced weekly study blocks with Pomodoro timers, exam crunch mode, and automatic rescheduling.",
    bullets: [
      "Weekly study timetables weighted toward low-scoring topics.",
      "Focus timer, streak tracking and overdue task rebalancing.",
      "Printable weekly PDF progress summaries for parents and students.",
    ],
    image: "/images/landing/tool-03-study-planner.webp",
    icon: CalendarClock,
    capabilityLabel: "Weekly Rhythm",
    capabilityValue: "Auto-Rebalancing",
    ctaLabel: "Build Study Plan",
    ctaHref: "/sign-up",
    accent: "teal",
    uiSnippetTitle: "Adaptive Weekly Schedule",
    uiSnippetRows: [
      { label: "Pomodoro Focus Block", value: "25m Sprint" },
      { label: "Exam Crunch Allocation", value: "Auto-Weighted" },
    ],
  },
  {
    id: "resume-studio",
    number: "04",
    category: "Career Documents",
    title: "Resume, Cover Letter & Positioning Studio",
    description:
      "Draft ATS-ready CVs from scratch, tighten uploaded PDFs, or paste a live job or scholarship URL for targeted tailoring across five A4 layouts.",
    bullets: [
      "Five clean A4 print templates across academic, SIWES and executive tracks.",
      "Live job-link extraction and ATS keyword scoring against the role.",
      "Editable cover letters, statements of purpose and instant PDF print.",
    ],
    image: "/images/landing/tool-04-resume-studio.webp",
    icon: FileText,
    capabilityLabel: "Print Templates",
    capabilityValue: "5 Clean A4 Layouts",
    ctaLabel: "Open Resume Studio",
    ctaHref: "/sign-up",
    accent: "blue",
    uiSnippetTitle: "Role Tailoring Preview",
    uiSnippetRows: [
      { label: "Live Job URL Extraction", value: "Keyword Matched" },
      { label: "PDF Export Format", value: "A4 Print Ready" },
    ],
  },
  {
    id: "career-pathways",
    number: "05",
    category: "Career Pathways",
    title: "Career Mapping & Scholarship Directory",
    description:
      "Compare realistic career paths with exact WAEC and JAMB subject combinations, five-year industry outlook, and verified scholarship or internship openings.",
    bullets: [
      "Stage-specific assessments from JSS subject streaming to graduates.",
      "Exact course cutoffs, university matching and skill benchmarks.",
      "Verified scholarships, fellowships and SIWES industrial placements.",
    ],
    image: "/images/landing/tool-05-career-pathways.webp",
    icon: Compass,
    capabilityLabel: "Guidance Scope",
    capabilityValue: "Subjects to Funding",
    ctaLabel: "Map Your Career",
    ctaHref: "/sign-up",
    accent: "violet",
    uiSnippetTitle: "Pathway & Funding Match",
    uiSnippetRows: [
      { label: "Subject Combination Fit", value: "WAEC & JAMB" },
      { label: "Scholarships & SIWES", value: "Verified Listings" },
    ],
  },
  {
    id: "shared-progress",
    number: "06",
    category: "Shared Progress",
    title: "Study Groups, Parent & School Portals",
    description:
      "Practise alongside peers in moderated study hubs while parents and school coordinators monitor progress, assign term exams, and manage credits.",
    bullets: [
      "Group mock challenges with instant post-exam review.",
      "Parent portal with linked child guardrails and weekly progress reports.",
      "School portal for class rosters, schemes of work and cohort analytics.",
    ],
    image: "/images/landing/tool-06-portals-community.webp",
    icon: Users,
    capabilityLabel: "Connected Portals",
    capabilityValue: "Students, Families & Schools",
    ctaLabel: "Explore Portals",
    ctaHref: "/sign-up",
    accent: "teal",
    uiSnippetTitle: "Shared Accountability",
    uiSnippetRows: [
      { label: "Parent Oversight Hub", value: "Weekly PDF Reports" },
      { label: "School Cohort Studio", value: "Schemes & Term Exams" },
    ],
  },
];

export const FALLING_PILL_LABELS = [
  "AI Tutor",
  "Adaptive Learning",
  "Learning DNA",
  "JAMB /400 Marathon",
  "WAEC Prep",
  "NECO CBT",
  "BECE Prep",
  "Voice Tutor",
  "English",
  "Yoruba",
  "Igbo",
  "Hausa",
  "Nigerian Pidgin",
  "Syllabus Studio",
  "Scheme of Work",
  "Prerequisite Rescue",
  "Mistake Vault",
  "Weakness Radar",
  "Root-Cause Diagnosis",
  "Study Arcade",
  "40s Speed Blitz",
  "3-Heart Boss Fight",
  "Concept Match-Up",
  "2 Truths & 1 Trap",
  "Feynman Teach-AI",
  "Debug Derivation",
  "Interview Hot-Seat",
  "SM-2 Flashcards",
  "Spaced Repetition",
  "Adaptive Study Planner",
  "Pomodoro Timer",
  "Exam Crunch Mode",
  "Smart Adaptive Mix",
  "Diagram Theory Grading",
  "Custom Note Exams",
  "Weekly Leagues",
  "Mastery XP",
  "Streak Freeze",
  "Verifiable Skill Seals",
  "ATS Resume Builder",
  "Live Job-Link Tailor",
  "Cover Letter Studio",
  "5 A4 Templates",
  "Statement of Purpose",
  "Career Mapping",
  "WAEC Combos",
  "JAMB Cutoffs",
  "CGPA Forecaster",
  "Scholarships",
  "SIWES Placements",
  "Study Groups",
  "Co-op Quests",
  "Parent Portal",
  "Family Rewards",
  "School Honor Roll",
  "NDPR Protected",
] as const;

export interface LearningStageCardData {
  id: string;
  title: string;
  audience: string;
  description: string;
  image: string;
  fallbackImage: string;
  icon: ComponentType<{ className?: string }>;
  href: string;
}

export const LEARNING_STAGE_CARDS: LearningStageCardData[] = [
  {
    id: "secondary-school",
    title: "Secondary School",
    audience: "JSS1 to SS3 & UTME candidates",
    description:
      "Structured examination preparation, syllabus learning, homework guidance, and subject support across BECE, WAEC, NECO, and JAMB.",
    image: "/images/study.webp",
    fallbackImage: "/images/study.webp",
    icon: GraduationCap,
    href: "/sign-up",
  },
  {
    id: "university",
    title: "University",
    audience: "Undergraduate & tertiary learners",
    description:
      "Semester coursework tutoring, lecture-handout practice papers, CGPA forecasting, and structured academic support from 100L to final year.",
    image: "/images/homework.webp",
    fallbackImage: "/images/homework.webp",
    icon: BookOpen,
    href: "/sign-up",
  },
  {
    id: "graduates",
    title: "Graduates",
    audience: "Job seekers & postgraduate applicants",
    description:
      "ATS-ready CVs, cover letters, mock interview rooms, realistic career pathways, and verified scholarship or fellowship opportunities.",
    image: "/images/opportunity.webp",
    fallbackImage: "/images/opportunity.webp",
    icon: Briefcase,
    href: "/sign-up",
  },
];

export interface StudentTestimonial {
  name: string;
  initials: string;
  role: string;
  location: string;
  stage: "JAMB / WAEC" | "University" | "Graduate" | "Parent";
  outcome: string;
  quote: string;
}

export const PRESERVED_TESTIMONIALS: StudentTestimonial[] = [
  {
    name: "Chidinma Okafor",
    initials: "CO",
    role: "SS3 Science Candidate",
    location: "Enugu",
    stage: "JAMB / WAEC",
    outcome: "UTME Mock 215 to 308",
    quote:
      "The 4-subject JAMB marathon felt just like the real exam room. Two weeks of drilling my weak topics in Physics and Organic Chemistry moved my practice scores from 215 to 308.",
  },
  {
    name: "Ibrahim Musa",
    initials: "IM",
    role: "300L Electrical Engineering",
    location: "ABU Zaria",
    stage: "University",
    outcome: "First-Class Semester Pace",
    quote:
      "Uploading my 90-page thermodynamics handout and working through each derivation step by step helped me stay ahead before semester finals.",
  },
  {
    name: "Toluwanimi Adeyemi",
    initials: "TA",
    role: "Final Year Computer Science",
    location: "UNILAG",
    stage: "University",
    outcome: "2 SIWES Interviews",
    quote:
      "Pasting a SIWES engineering role link into the Resume Studio gave me a clean tailored CV and cover letter in minutes. I got two interviews the next week.",
  },
  {
    name: "Zainab Abdullahi",
    initials: "ZA",
    role: "SS2 Commercial Student",
    location: "Kaduna",
    stage: "JAMB / WAEC",
    outcome: "28-Day Study Streak",
    quote:
      "Having Financial Accounting explained in Hausa whenever a double-entry rule feels unclear kept my study streak going for 28 days straight.",
  },
  {
    name: "David Eze",
    initials: "DE",
    role: "Graduate Trainee Analyst",
    location: "Lagos",
    stage: "Graduate",
    outcome: "Landed Analyst Offer",
    quote:
      "The fine-tune review rewrote my NYSC bullets into specific, measurable points, and the mock interview panel helped me tighten my answers.",
  },
  {
    name: "Mrs. Funke Balogun",
    initials: "FB",
    role: "Parent of Two Scholars",
    location: "Abuja",
    stage: "Parent",
    outcome: "Weekly WAEC & BECE Reports",
    quote:
      "I no longer guess how ready my children are for WAEC and BECE. The weekly report lists their exact strong subjects, weak topics, and study hours.",
  },
  {
    name: "Amina Bello",
    initials: "AB",
    role: "MSc Public Health Applicant",
    location: "Kano",
    stage: "Graduate",
    outcome: "Shortlisted for Fellowship",
    quote:
      "Using the scholarship directory alongside the statement-of-purpose editor saved weeks of guesswork and helped me organize three fully funded applications.",
  },
  {
    name: "Mr. Emeka Nwosu",
    initials: "EN",
    role: "Vice Principal (Academics)",
    location: "Port Harcourt",
    stage: "Parent",
    outcome: "SS3 Cohort Exam Tracking",
    quote:
      "Publishing timed mock papers for our SS3 arms lets every subject teacher spot topic gaps across the entire cohort before WAEC registration closes.",
  },
];
