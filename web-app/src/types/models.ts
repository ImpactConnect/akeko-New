export type UserRole =
  | "student"
  | "mentor"
  | "tutor"
  | "parent"
  | "institution_admin"
  | "teacher"
  | "sponsor"
  | "admin";

export type EducationLevel = "Secondary" | "Undergraduate" | "Graduate";
export type AcademicStream = "Science" | "Art" | "Humanities" | "Commercial";
export type PreferredLanguage = "en" | "yo" | "ig" | "ha" | "pidgin";
export type LearningStyleId =
  | "visual_diagrams"
  | "worked_examples"
  | "everyday_analogies"
  | "socratic_guided"
  | "exam_rapid_review";
export type StudyPaceId = "bite_sized" | "balanced" | "deep_focus";

export interface StudentLearningProfile {
  learningStyle: LearningStyleId;
  studyPace: StudyPaceId;
  dailyStudyMinutes?: number;
  preferredLanguage?: PreferredLanguage | string;
  calibratedAt?: string;
}

export interface AkekoUser {
  uid: string;
  fullName: string;
  displayName?: string;
  email: string;
  role: UserRole;
  // Location
  country?: string;
  state?: string;
  city?: string;
  // Core Education Level
  educationLevel?: EducationLevel | string;
  preferredLanguage?: PreferredLanguage | string;
  dailyStudyGoalMins?: number;
  learningProfile?: StudentLearningProfile;
  // Secondary School fields
  currentClass?: string;
  academicStream?: AcademicStream | string;
  currentSubjects?: string[];
  careerPathChoice?: string;
  targetExams?: string[];
  targetExamYear?: string;
  // Higher Education (Tertiary) fields
  institution?: string;
  institutionType?: string;
  discipline?: string;
  course?: string;
  currentLevel?: string;
  currentCourses?: string[];
  specialization?: string;
  expectedGraduationYear?: string;
  lookingFor?: string[];
  // Graduate / Young Professional fields
  highestQualification?: string;
  primaryGoal?: string;
  skills?: string[];
  currentJobTitle?: string;
  currentCompany?: string;
  employmentStatus?: string;
  yearsOfExperience?: string;
  targetRole?: string;
  targetCountries?: string[];
  targetPostgradExams?: string[];
  // Meta
  phone?: string;
  bio?: string;
  profileImage?: string;
  photoURL?: string;
  verified?: boolean;
  ai_credits: number;
  org_credits?: number;
  is_unlimited?: boolean;
  ai_unlimited?: boolean;
  profileCompleted?: boolean;
  onboardingCompleted?: boolean;
  roleSelectedAtSignup?: boolean;
  isSponsor?: boolean;
  organizationName?: string;
  // Role-specific fields (Parent, School, Sponsor, Mentor)
  relationship?: string;
  wardCount?: number;
  adminTitle?: string;
  sponsorType?: string;
  targetFocus?: string;
  targetCohortSize?: number;
  jobTitle?: string;
  expertiseDomain?: string;
  yearsExperience?: number;
  notificationPreferences?: Record<string, boolean>;
  // Multi-persona links (prepared for Sections 2 & 3)
  institutionId?: string;
  classId?: string;
  managedByParentId?: string;
}

export interface OpportunityItem {
  id: string;
  title: string;
  description: string;
  organization?: string;
  institution?: string;
  country?: string;
  location?: string;
  category?: string;
  type?: string;
  degreeLevel?: string;
  level?: string;
  fundingType?: string;
  fundType?: string;
  amount?: string;
  fieldOfStudy?: string[];
  field?: string[];
  deadline?: string | { seconds: number } | null;
  applicationLink?: string;
  thumbnailUrl?: string;
  viewCount?: number;
  featured?: boolean;
  status?: string;
  createdAt?: string | null;
}

export interface MentorProfile {
  id: string;
  userId?: string;
  fullName: string;
  title?: string;
  currentJobTitle?: string;
  professionalField?: string;
  company?: string;
  bio: string;
  expertise: string[];
  fieldsOfExpertise?: string[];
  mentorshipFocus?: string[];
  yearsExperience?: number | string;
  yearsOfExperience?: number | string;
  country?: string;
  profileImage?: string;
  photoUrl?: string;
  verified?: boolean;
  status?: string;
  isActive?: boolean;
  rating?: number;
  totalReviews?: number;
  sessionsCompleted?: number;
  totalMentees?: number;
}

export interface CreditPlan {
  id: string;
  name: string;
  description?: string;
  credits: number;
  price: number;
  currency?: string;
  popular?: boolean;
  isUnlimited?: boolean;
  active?: boolean;
}

export type PlanAudience = "student" | "parent" | "institution" | "sponsor" | "addon";

export interface SubscriptionPlan {
  id: string;
  name: string;
  slug?: string;
  description?: string;
  audience: PlanAudience;
  tier_level: number;
  billing_cycle: "free" | "one_time" | "monthly" | "termly" | "annual" | string;
  validity_days: number;
  price_ngn: number;
  currency: string;
  paystack_plan_code?: string;
  fair_use_unlimited_text?: boolean;
  is_unlimited?: boolean;
  seat_config?: {
    max_student_seats: number;
    max_staff_seats?: number;
    allocation_mode?: string;
  };
  quotas?: {
    monthly_ai_credits: number;
    pool_bonus_credits?: number;
    monthly_voice_turns: number;
    daily_voice_turn_cap: number;
    monthly_hd_images: number;
    daily_hd_image_cap: number;
    daily_text_turn_fair_use?: number;
  };
  addon_grants?: {
    credits: number;
    voice_turns: number;
    hd_images: number;
    extra_seats: number;
  };
  entitlements?: Record<string, boolean>;
  display_features: string[];
  is_popular?: boolean;
  is_public?: boolean;
  active?: boolean;
  sort_order?: number;
}

export interface CoverageConnectionItem {
  type: "parent" | "school" | "sponsor";
  uid?: string;
  name: string;
  code?: string | null;
  planName: string;
  planActive: boolean;
  expiresAt?: string | null;
  weeklyAllowance?: number;
  parentCreditsAvailable?: number;
  poolCredits?: number;
  creditsAvailable?: number;
  linkType?: string;
}

export interface EffectiveSubscriptionStatus {
  ok: boolean;
  role: string;
  tierLevel: number;
  hasActivePaidPlan: boolean;
  fairUseUnlimitedText: boolean;
  sources: Array<{
    source: string;
    planId: string | null;
    planName: string;
    tierLevel: number;
    expiresAt: string | null;
  }>;
  connections?: CoverageConnectionItem[];
  entitlements: Record<string, boolean>;
  quotas: {
    monthly_ai_credits: number;
    monthly_voice_turns: number;
    daily_voice_turn_cap: number;
    monthly_hd_images: number;
    daily_hd_image_cap: number;
    daily_text_turn_fair_use: number;
  };
  wallets: {
    personalCredits: number;
    orgCredits: number;
    voiceTurnsAddon: number;
    hdImagesAddon: number;
  };
  usage: {
    dayKey: string;
    monthKey: string;
    voiceTurnsToday: number;
    voiceTurnsMonth: number;
    hdImagesToday: number;
    hdImagesMonth: number;
    textTurnsToday: number;
  };
  seatSummary: {
    label: string;
    used: number;
    limit: number;
    creditPool?: number;
    planName?: string;
  } | null;
}
