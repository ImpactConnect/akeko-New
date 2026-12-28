class AppRoutes {
  // Onboarding
  static const String splash = '/onboarding/splash';
  static const String onboarding = '/onboarding/features';
  static const String welcome = '/onboarding/welcome';
  static const String signIn = '/onboarding/signin';
  static const String signUp = '/onboarding/signup';
  static const String roleSelection = '/onboarding/role';
  static const String profileStudent = '/onboarding/profile/student';
  static const String profileTutor = '/onboarding/profile/tutor';
  static const String profileMentor = '/onboarding/profile/mentor';
  static const String profilePage = '/profile/page';
  static const String passwordReset = '/auth/password-reset';
  static const String forgotPassword = '/auth/forgot-password';
  static const String emailVerification = '/auth/email-verification';
  static const String home = '/home';
  static const String profile = '/profile';
  // Settings
  static const String settings = '/settings/app';
  // Posts
  static const String postDetail = '/post/detail';
  static const String forumList = '/forum/list';
  static const String forumDetail = '/forum/detail';
  static const String createForum = '/forum/create';
  static const String mentorList = '/mentor/list';
  static const String mentorDetail = '/mentor/detail';
  static const String mentorshipRequest = '/mentor/request';
  static const String classroomList = '/classroom/list';
  static const String classroomDetail = '/classroom/detail';
  static const String createClassroom = '/classroom/create';
  static const String scholarshipList = '/scholarship/list';
  static const String scholarshipDetail = '/scholarship/detail';
  static const String inAppBrowser = '/browser/inapp';
  static const String resumeBuilder = '/resume/builder';
  static const String resumeStart = '/resume/start';
  static const String resumeGuided = '/resume/guided_form';
  static const String resumeExistingOptimize = '/resume/existing_optimize';
  static const String portfolio = '/resume/portfolio';
  static const String quizList = '/quiz/list';
  static const String quizPlay = '/quiz/play';
  static const String notification = '/notification';
  static const String chatList = '/chat/list';
  static const String chatDetail = '/chat/detail';
  // Career Assessment
  static const String careerAssessmentIntro = '/assessment/intro';
  static const String careerAssessmentStage = '/assessment/stage';
  static const String careerAssessmentBasic = '/assessment/basic';
  static const String careerAssessmentTertiary = '/assessment/tertiary';
  static const String careerAssessmentProfessional = '/assessment/professional';
  static const String careerAssessmentStrengths = '/assessment/strengths';
  static const String careerAssessmentInterests = '/assessment/interests';
  static const String careerAssessmentPersonality = '/assessment/personality';
  static const String careerAssessmentAspirations = '/assessment/aspirations';
  static const String careerAssessmentSelfReflection =
      '/assessment/self_reflection';
  static const String careerAssessmentReview = '/assessment/review';
  // AI Career Advisor
  static const String careerShortlist = '/career/shortlist';
  static const String careerDetail = '/career/detail';
  static const String careerChat = '/career/chat';
  // AI Tutor
  static const String aiTutorHome = '/tutor/home';
  static const String aiTutorChat = '/tutor/chat';
  static const String aiTutorNoteIntro = '/tutor/note_intro';
  static const String aiTutorSummary = '/tutor/summary';
  // Exam Prep AI
  static const String examPrepIntro = '/exam_prep/intro';
  static const String examPrepModeSelect = '/exam_prep/mode_select';
  static const String examPrepSubjectSelect = '/exam_prep/subject_select';
  static const String examPrepSessionSetup = '/exam_prep/session_setup';
  static const String examPrepQuestion = '/exam_prep/question';
  static const String examPrepSummary = '/exam_prep/summary';
  static const String theoryAssessment = '/exam_prep/theory_assessment';
  static const String examPrepCustomMethod = '/exam_prep/custom_method';
  static const String examPrepTopicSelect = '/exam_prep/topic_select';
  static const String examPrepCourseTopicForm = '/exam_prep/course_topic_form';
  static const String examPrepFocusPractice = '/exam_prep/focus_practice';
  static const String examPrepDifficulty = '/exam_prep/difficulty';
  static const String examPrepUploadNotes = '/exam_prep/upload_notes';
  static const String examPrepNoteSummary = '/exam_prep/note_summary';
  static const String examPrepNoteQuestions = '/exam_prep/note_questions';
  // Smart Learning
  static const String smartLearningHome = '/learning/smart_plan';
  static const String setupPlan = '/learning/setup_plan';
  static const String planDetail = '/learning/plan_detail';
  static const String weaknessAreas = '/learning/weakness_areas';
  static const String learningGapDetail = '/learning/gap_detail';
  // Community
  static const String community = '/community';
  static const String weeklyReport = '/study/weekly_report';
  // Credits
  static const String aiCreditPurchase = '/credits/purchase';
  // AI Syllabus & Learning Journey
  static const String syllabusHome = '/syllabus';
  static const String syllabusWizard = '/syllabus/wizard';
  static const String syllabusPreview = '/syllabus/preview';
  static const String syllabusJourney = '/syllabus/journey';
  // Legal
  static const String privacyPolicy = '/legal/privacy';
  static const String termsOfService = '/legal/terms';

  // Akeko+ 2.0 Web Parity Modules
  static const String moreHub = '/more';
  static const String studyArcade = '/arcade';
  static const String mockInterview = '/career/interview';
  static const String cgpaTracker = '/career/cgpa';
  static const String applicationsTracker = '/career/applications';
  static const String resumeStudioV2 = '/resume/studio-v2';
  static const String parentPortal = '/parent/portal';
  static const String examHubExtensions = '/exam_prep/extensions';
}
