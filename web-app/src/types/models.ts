export type UserRole =
  | "student"
  | "mentor"
  | "tutor"
  | "parent"
  | "institution_admin"
  | "teacher"
  | "admin";

export type EducationLevel = "Secondary" | "Undergraduate" | "Graduate";
export type AcademicStream = "Science" | "Art" | "Humanities" | "Commercial";
export type PreferredLanguage = "en" | "yo" | "ig" | "ha" | "pidgin";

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
  bio?: string;
  profileImage?: string;
  photoURL?: string;
  verified?: boolean;
  ai_credits: number;
  is_unlimited?: boolean;
  ai_unlimited?: boolean;
  profileCompleted?: boolean;
  onboardingCompleted?: boolean;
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
