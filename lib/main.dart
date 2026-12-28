import 'package:flutter/material.dart';
import 'package:flutter/foundation.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_app_check/firebase_app_check.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'theme/app_theme.dart';
import 'widgets/appbar_global.dart';
import 'screens/home/home_page.dart';
import 'routes/app_routes.dart';
import 'screens/study_goals/weekly_report_screen.dart';
import 'screens/credits/ai_credit_purchase_screen.dart';
import 'screens/splash/splash_screen.dart';
import 'screens/auth/welcome_screen.dart';
import 'screens/auth/sign_up_screen.dart';
import 'screens/auth/password_reset_screen.dart';
import 'screens/auth/forgot_password_screen.dart';
import 'screens/auth/email_verification_screen.dart';
import 'screens/auth/role_selection_screen.dart';
import 'screens/profile/profile_completion_student.dart';
import 'screens/profile/profile_completion_tutor.dart';
import 'screens/profile/profile_completion_mentor.dart';
import 'widgets/common/bottom_nav_global.dart';
import 'widgets/common/offline_status_banner.dart';
import 'screens/home/more_hub_screen.dart';
import 'screens/arcade/study_arcade_screen.dart';
import 'screens/career/mock_interview_screen.dart';
import 'screens/career/cgpa_tracker_screen.dart';
import 'screens/career/applications_tracker_screen.dart';
import 'screens/resume/resume_studio_v2_screen.dart';
import 'screens/parent/parent_portal_screen.dart';
import 'screens/exam_prep/exam_hub_extensions_screen.dart';
import 'screens/profile/profile_view_page.dart';
import 'screens/scholarship/opportunities_list.dart';
import 'screens/scholarship/opportunity_detail.dart';
import 'screens/browser/in_app_browser.dart';
import 'screens/home/post_detail_page.dart';
// Assessment screens
import 'screens/assessment/assessment_intro_page.dart';
import 'screens/assessment/assessment_stage_page.dart';
import 'screens/assessment/assessment_basic_info_page.dart';
import 'screens/assessment/assessment_tertiary_page.dart';
import 'screens/assessment/assessment_professional_page.dart';
import 'screens/assessment/assessment_strengths_page.dart';
import 'screens/assessment/assessment_interests_page.dart';
import 'screens/assessment/assessment_personality_page.dart';
import 'screens/assessment/assessment_aspirations_page.dart';
import 'screens/assessment/assessment_self_reflection_page.dart';
import 'screens/assessment/assessment_review_page.dart';
import 'screens/assessment/career_shortlist_screen.dart';
import 'screens/assessment/career_detail_screen.dart';
import 'screens/assessment/career_chat_screen.dart';
import 'package:provider/provider.dart';
import 'providers/theme_provider.dart';
import 'screens/settings/app_settings_screen.dart';
import 'screens/tutoring/ai_tutor_home.dart';
import 'screens/tutoring/ai_tutor_chat_page.dart';
import 'screens/tutoring/ai_tutor_note_intro.dart';
import 'screens/tutoring/ai_tutor_summary_page.dart';
// Exam Prep AI
import 'screens/exam_prep/exam_intro_page.dart';
import 'screens/exam_prep/exam_mode_selection_page.dart';
import 'screens/exam_prep/exam_subject_selection_page.dart';
import 'screens/exam_prep/exam_session_setup_page.dart';
import 'screens/exam_prep/exam_question_page.dart';
import 'screens/exam_prep/exam_summary_page.dart';
import 'screens/exam_prep/custom_method_selection_page.dart';
import 'screens/exam_prep/custom_topic_selection_page.dart';
import 'screens/exam_prep/custom_difficulty_page.dart';
import 'screens/exam_prep/upload_notes_page.dart';
import 'screens/exam_prep/note_summary_page.dart';
import 'screens/exam_prep/note_question_page.dart';
import 'screens/exam_prep/custom_course_topic_page.dart';
import 'screens/exam_prep/custom_focus_practice_page.dart';
import 'screens/exam_prep/theory_assessment_page.dart';
// Resume Builder
// Resume Builder
import 'screens/resume/resume_home_page.dart';
import 'screens/resume/resume_guided_form_page.dart';
import 'screens/resume/resume_review_page.dart';
import 'screens/resume/resume_start_page.dart';
import 'screens/resume/resume_existing_optimize_page.dart';
import 'screens/mentorship/mentor_list_screen.dart';
import 'screens/mentorship/mentor_profile_screen.dart';
import 'screens/mentorship/mentor_dashboard_screen.dart';
import 'screens/mentorship/student_mentorships_screen.dart';
import 'screens/community/community_feed_screen.dart';
import 'screens/messaging/direct_chat_screen.dart';
import 'screens/messaging/inbox_screen.dart';
import 'services/notification_service.dart';
import 'services/announcement_service.dart';
import 'widgets/announcement_dialog.dart';
import 'models/announcement_model.dart';
// Smart Learning
import 'screens/learning/smart_learning_home.dart';
import 'screens/learning/setup_plan_screen.dart';
import 'screens/learning/study_plan_detail.dart';
import 'screens/learning/weakness_areas_page.dart';
import 'screens/learning/learning_gap_detail_page.dart';
import 'models/study_plan.dart';
import 'screens/study_goals/goals_home_screen.dart';
import 'screens/study_goals/goal_detail_screen.dart';
import 'screens/legal/privacy_policy_page.dart';
import 'screens/legal/terms_of_service_page.dart';
import 'models/syllabus/syllabus.dart';
import 'screens/syllabus/syllabus_landing_page.dart';
import 'screens/syllabus/syllabus_wizard_screen.dart';
import 'screens/syllabus/syllabus_preview_screen.dart';
import 'screens/syllabus/syllabus_journey_screen.dart';
import 'screens/onboarding/onboarding_screen.dart';
import 'services/logging_service.dart';
import 'utils/logging_navigator_observer.dart';
import 'dart:async';

Future<void> main() async {
  runZonedGuarded(
    () async {
      WidgetsFlutterBinding.ensureInitialized();
      await Firebase.initializeApp();

      // Initialize logging service for error tracking
      await LoggingService().initialize();

      // Set up global Flutter error handler
      FlutterError.onError = (FlutterErrorDetails details) {
        FlutterError.presentError(details);
        LoggingService.onFlutterError(details);
      };

      // Enable App Check with platform-specific providers
      try {
        if (!kIsWeb) {
          await FirebaseAppCheck.instance.activate(
            androidProvider: kDebugMode
                ? AndroidProvider.debug
                : AndroidProvider.playIntegrity,
            appleProvider: AppleProvider.debug,
          );
        }
      } catch (e) {
        if (kDebugMode) {
          debugPrint('App Check activation error: $e');
        }
      }

      // Enable Firestore offline persistence & cache
      try {
        FirebaseFirestore.instance.settings = const Settings(
          persistenceEnabled: true,
          cacheSizeBytes: Settings.CACHE_SIZE_UNLIMITED,
        );
      } catch (e) {
        if (kDebugMode) {
          debugPrint('Firestore settings initialization error: $e');
        }
      }

      // Ensure persistent auth on web
      if (kIsWeb) {
        try {
          await FirebaseAuth.instance.setPersistence(Persistence.LOCAL);
        } catch (_) {}
      }

      runApp(const MyApp());
    },
    (error, stack) {
      LoggingService.onAsyncError(error, stack);
    },
  );
}

class MyApp extends StatelessWidget {
  const MyApp({super.key});

  // This widget is the root of your application.
  @override
  Widget build(BuildContext context) {
    return ChangeNotifierProvider(
      create: (_) => ThemeProvider(),
      child: Builder(
        builder: (context) => MaterialApp(
          navigatorKey:
              navigatorKey, // Global navigator key for notification routing
          navigatorObservers: [LoggingNavigatorObserver()],
          title: 'Akeko+',
          theme: AppTheme.light,
          darkTheme: AppTheme.dark,
          themeMode: context.watch<ThemeProvider>().mode,
          builder: (context, child) => OfflineStatusBanner(
            child: child ?? const SizedBox.shrink(),
          ),
          initialRoute: AppRoutes.splash,
          routes: {
            AppRoutes.splash: (_) => const SplashScreen(),
            AppRoutes.welcome: (_) => const WelcomeScreen(),
            // Map signIn route to WelcomeScreen to unify UX
            AppRoutes.signIn: (_) => const WelcomeScreen(),
            AppRoutes.signUp: (_) => const SignUpScreen(),
            AppRoutes.roleSelection: (_) => const RoleSelectionScreen(),
            AppRoutes.profileStudent: (_) => const ProfileCompletionStudent(),
            AppRoutes.profileTutor: (_) => const ProfileCompletionTutor(),
            AppRoutes.profileMentor: (_) => const ProfileCompletionMentor(),
            // ProfilePage removed - use ProfileViewPage instead via /profile/view
            AppRoutes.passwordReset: (_) => const PasswordResetScreen(),
            AppRoutes.forgotPassword: (_) => const ForgotPasswordScreen(),
            AppRoutes.emailVerification: (_) => const EmailVerificationScreen(),
            AppRoutes.home: (_) => const MyHomePage(title: 'Akeko+'),
            AppRoutes.scholarshipList: (_) => const OpportunitiesListScreen(),
            AppRoutes.scholarshipDetail: (_) => const OpportunityDetailScreen(),
            AppRoutes.inAppBrowser: (_) => const InAppBrowserScreen(),
            AppRoutes.postDetail: (_) => const PostDetailPage(),
            AppRoutes.settings: (_) => const AppSettingsScreen(),
            // AI Tutor
            AppRoutes.aiTutorHome: (_) => const AITutorHomePage(),
            AppRoutes.aiTutorNoteIntro: (_) => const AITutorNoteIntroPage(),
            // Entry route without args
            AppRoutes.careerAssessmentIntro: (_) => const AssessmentIntroPage(),
            // Exam Prep AI static routes
            AppRoutes.examPrepIntro: (_) => const ExamPrepIntroPage(),
            AppRoutes.examPrepModeSelect: (_) =>
                const ExamPrepModeSelectionPage(),
            AppRoutes.examPrepCustomMethod: (_) =>
                const ExamPrepCustomMethodSelectionPage(),
            AppRoutes.examPrepTopicSelect: (_) =>
                const ExamPrepCustomTopicSelectionPage(),
            AppRoutes.examPrepCourseTopicForm: (_) =>
                const ExamPrepCourseTopicFormPage(),
            AppRoutes.examPrepDifficulty: (_) =>
                const ExamPrepCustomDifficultyPage(),
            AppRoutes.examPrepUploadNotes: (_) =>
                const ExamPrepUploadNotesPage(),
            AppRoutes.examPrepNoteSummary: (_) =>
                const ExamPrepNoteSummaryPage(),
            AppRoutes.examPrepNoteQuestions: (_) =>
                const ExamPrepNoteQuestionPage(),
            // Static mapping for shortlist/detail when no args are needed
            // Resume Builder
            AppRoutes.resumeBuilder: (_) => const ResumeHomePage(),
            AppRoutes.resumeStart: (_) => const ResumeStartPage(),
            // AppRoutes.resumeGuided: (_) => const ResumeGuidedFormPage(),
            AppRoutes.resumeExistingOptimize: (_) =>
                const ResumeExistingOptimizePage(),
            // Mentorship
            AppRoutes.mentorList: (_) => const MentorListScreen(),
            '/mentor/dashboard': (_) => const MentorDashboardScreen(),
            '/my-mentors': (_) => const StudentMentorshipsScreen(),
            '/settings': (_) => const AppSettingsScreen(),
            // Community
            AppRoutes.community: (_) => const CommunityFeedScreen(),
            // Smart Learning - Weekly Report
            AppRoutes.weeklyReport: (context) {
              final args =
                  ModalRoute.of(context)!.settings.arguments
                      as Map<String, dynamic>;
              return WeeklyReportScreen(
                goalId: args['goalId'],
                weekId: args['weekId'],
              );
            },
            // Credits
            AppRoutes.aiCreditPurchase: (_) => const AICreditPurchaseScreen(),
            // Smart Learning
            AppRoutes.smartLearningHome: (_) => const SmartLearningHome(),
            // Study Goals (new)
            '/study-goals': (_) => const GoalsHomeScreen(),
            // AI Syllabus Journey
            AppRoutes.syllabusHome: (_) => const SyllabusLandingPage(),
            AppRoutes.syllabusWizard: (_) => const SyllabusWizardScreen(),
            AppRoutes.syllabusJourney: (context) => SyllabusJourneyScreen(
                  syllabusId: ModalRoute.of(context)?.settings.arguments as String?,
                ),
            // Legal
            AppRoutes.privacyPolicy: (_) => const PrivacyPolicyPage(),
            AppRoutes.termsOfService: (_) => const TermsOfServicePage(),
            // Akeko+ 2.0 Web Parity Modules
            AppRoutes.moreHub: (_) => const MoreHubScreen(),
            AppRoutes.studyArcade: (_) => const StudyArcadeScreen(),
            AppRoutes.mockInterview: (_) => const MockInterviewScreen(),
            AppRoutes.cgpaTracker: (_) => const CgpaTrackerScreen(),
            AppRoutes.applicationsTracker: (_) => const ApplicationsTrackerScreen(),
            AppRoutes.resumeStudioV2: (_) => const ResumeStudioV2Screen(),
            AppRoutes.parentPortal: (_) => const ParentPortalScreen(),
            AppRoutes.examHubExtensions: (_) => const ExamHubExtensionsScreen(),
          },
          onGenerateRoute: (settings) {
            // Handle task notification navigation
            if (settings.name == '/study-goals/task') {
              final args = settings.arguments as Map<String, dynamic>?;
              if (args != null) {
                final goalId = args['goalId'] as String;
                // Navigate to goal detail which will show the task
                return MaterialPageRoute(
                  builder: (_) => GoalDetailScreen(goalId: goalId),
                );
              }
            }

            // Handle syllabus preview route with Syllabus object argument
            if (settings.name == AppRoutes.syllabusPreview) {
              final syllabus = settings.arguments as Syllabus;
              return MaterialPageRoute(
                builder: (_) => SyllabusPreviewScreen(initialSyllabus: syllabus),
              );
            }

            if (settings.name == AppRoutes.syllabusJourney) {
              final syllabusId = settings.arguments as String?;
              return MaterialPageRoute(
                builder: (_) => SyllabusJourneyScreen(syllabusId: syllabusId),
              );
            }

            // Handle routes with non-Map arguments first
            if (settings.name == '/profile/view') {
              if (kDebugMode) {
                debugPrint(
                  '🟢🟢🟢 ROUTING TO: ProfileViewPage (NEW DESIGN) via /profile/view',
                );
              }
              final userId = settings.arguments as String?;
              if (kDebugMode) {
                debugPrint('🟢 userId argument: $userId');
                debugPrint('🟢 Stack trace: ${StackTrace.current}');
              }
              if (userId == null) return null;
              return MaterialPageRoute(
                builder: (_) => ProfileViewPage(userId: userId),
              );
            }

            // DM routes
            if (settings.name == '/dm/chat') {
              final args = settings.arguments as Map<String, dynamic>?;
              if (args == null) return null;
              return MaterialPageRoute(
                builder: (_) => DirectChatScreen(
                  otherUserId: args['otherUserId'] as String,
                  otherUserName: args['otherUserName'] as String? ?? 'User',
                ),
              );
            }

            if (settings.name == '/dm/inbox') {
              return MaterialPageRoute(builder: (_) => const InboxScreen());
            }

            final args = settings.arguments as Map<String, dynamic>?;
            switch (settings.name) {
              case AppRoutes.onboarding:
                return MaterialPageRoute(
                  builder: (_) => const OnboardingScreen(),
                );
              case AppRoutes.portfolio:
                final resumeId = args?['resumeId'] as String?;
                return MaterialPageRoute(
                  builder: (_) => ResumeReviewPage(resumeId: resumeId ?? ''),
                );
              case AppRoutes.resumeGuided:
                final resumeId = args?['resumeId'] as String?;
                final initialData =
                    args?['initialData'] as Map<String, dynamic>?;
                return MaterialPageRoute(
                  builder: (_) => ResumeGuidedFormPage(
                    resumeId: resumeId,
                    initialData: initialData,
                  ),
                );
              case AppRoutes.aiTutorChat:
                final sessionId = args?['sessionId'] as String?;
                final subject = args?['subject'] as String?;
                final level = args?['level'] as String?;
                final topic = args?['topic'] as String?;
                final fileName = args?['fileName'] as String?;
                // Image analysis mode parameters
                final imageUrl = args?['imageUrl'] as String?;
                final extractedText = args?['extractedText'] as String?;
                final mode = args?['mode'] as String?;
                final examType = args?['examType'] as String?;
                final moduleTitle = args?['moduleTitle'] as String?;
                final syllabusObjectivesRaw = args?['syllabusObjectives'] as List?;
                final syllabusObjectives = syllabusObjectivesRaw?.map((e) => e.toString()).toList();
                final source = args?['source'] as String?;
                final initialStudyContext = args?['initialStudyContext'] as String?;
                return MaterialPageRoute(
                  builder: (_) => AITutorChatPage(
                    sessionId: sessionId ?? '',
                    subject: subject ?? 'Subject',
                    level: level ?? 'Level',
                    topic: topic ?? '',
                    fileName: fileName,
                    imageUrl: imageUrl,
                    extractedText: extractedText,
                    mode: mode,
                    examType: examType,
                    moduleTitle: moduleTitle,
                    syllabusObjectives: syllabusObjectives,
                    source: source,
                    initialStudyContext: initialStudyContext,
                  ),
                );
              case AppRoutes.aiTutorSummary:
                final sessionId = args?['sessionId'] as String?;
                final noteText = args?['noteText'] as String?;
                final fileName = args?['fileName'] as String?;
                final fileUrl = args?['fileUrl'] as String?;
                return MaterialPageRoute(
                  builder: (_) => AITutorSummaryPage(
                    sessionId: sessionId ?? '',
                    noteText: noteText ?? '',
                    fileName: fileName ?? 'Your Note',
                    fileUrl: fileUrl,
                  ),
                );
              case AppRoutes.careerAssessmentBasic:
                final id = args?['assessmentId'] as String?;
                return MaterialPageRoute(
                  builder: (_) =>
                      AssessmentBasicInfoPage(assessmentId: id ?? ''),
                );
              case AppRoutes.careerAssessmentStage:
                final id = args?['assessmentId'] as String?;
                return MaterialPageRoute(
                  builder: (_) => AssessmentStagePage(assessmentId: id ?? ''),
                );
              case AppRoutes.careerAssessmentTertiary:
                final id = args?['assessmentId'] as String?;
                return MaterialPageRoute(
                  builder: (_) =>
                      AssessmentTertiaryPage(assessmentId: id ?? ''),
                );
              case AppRoutes.careerAssessmentProfessional:
                final id = args?['assessmentId'] as String?;
                return MaterialPageRoute(
                  builder: (_) =>
                      AssessmentProfessionalPage(assessmentId: id ?? ''),
                );
              case AppRoutes.careerAssessmentStrengths:
                final id = args?['assessmentId'] as String?;
                return MaterialPageRoute(
                  builder: (_) =>
                      AssessmentStrengthsPage(assessmentId: id ?? ''),
                );
              case AppRoutes.careerAssessmentInterests:
                final id = args?['assessmentId'] as String?;
                return MaterialPageRoute(
                  builder: (_) =>
                      AssessmentInterestsPage(assessmentId: id ?? ''),
                );
              case AppRoutes.careerAssessmentPersonality:
                final id = args?['assessmentId'] as String?;
                return MaterialPageRoute(
                  builder: (_) =>
                      AssessmentPersonalityPage(assessmentId: id ?? ''),
                );
              case AppRoutes.careerAssessmentAspirations:
                final id = args?['assessmentId'] as String?;
                return MaterialPageRoute(
                  builder: (_) =>
                      AssessmentAspirationsPage(assessmentId: id ?? ''),
                );
              case AppRoutes.careerAssessmentSelfReflection:
                final id = args?['assessmentId'] as String?;
                return MaterialPageRoute(
                  builder: (_) =>
                      AssessmentSelfReflectionPage(assessmentId: id ?? ''),
                );
              case AppRoutes.careerAssessmentReview:
                final id = args?['assessmentId'] as String?;
                return MaterialPageRoute(
                  builder: (_) => AssessmentReviewPage(assessmentId: id ?? ''),
                );
              // Exam Prep AI with args
              case AppRoutes.examPrepSubjectSelect:
                final exam = args?['exam'] as String? ?? 'Exam';
                return MaterialPageRoute(
                  builder: (_) => ExamPrepSubjectSelectionPage(exam: exam),
                );
              case AppRoutes.examPrepSessionSetup:
                final exam = args?['exam'] as String? ?? 'Exam';
                final subject = args?['subject'] as String? ?? 'Subject';
                return MaterialPageRoute(
                  builder: (_) =>
                      ExamPrepSessionSetupPage(exam: exam, subject: subject),
                );
              case AppRoutes.examPrepQuestion:
                final exam = args?['exam'] as String? ?? 'Exam';
                final subject = args?['subject'] as String? ?? 'Subject';
                final count = args?['questionCount'] as int? ?? 10;
                final mode = args?['mode'] as String? ?? 'Practice';
                final questionType = args?['questionType'] as String?;
                final sessionId = args?['sessionId'] as String?;
                final year = args?['year'] as String?;
                final durationMinutes = args?['durationMinutes'] as int?;
                final providedQuestions = args?['questions'] as List<dynamic>?;

                // Resume parameters
                final startIndex = args?['startIndex'] as int?;
                final remainingSeconds = args?['remaining_seconds'] as int?;
                final answeredIndicesRaw = args?['answered_indices'] as List?;
                final answeredIndices = answeredIndicesRaw?.cast<int>();
                final correctCount = args?['correct_count'] as int?;
                final savedAnswersRaw = args?['savedAnswers'] as List?;
                final savedAnswers = savedAnswersRaw
                    ?.map((e) => Map<String, dynamic>.from(e as Map))
                    .toList();

                // Syllabus parameters
                final syllabusId = args?['syllabusId'] as String?;
                final topicId = args?['topicId'] as String?;
                final topic = args?['topic'] as String?;
                final topicObjectivesRaw = args?['topicObjectives'] as List?;
                final topicObjectives = topicObjectivesRaw?.map((e) => e.toString()).toList();
                final passMarkPercentage = args?['passMarkPercentage'] as int?;

                return MaterialPageRoute(
                  builder: (_) => ExamPrepQuestionPage(
                    exam: exam,
                    subject: subject,
                    questionCount: count,
                    mode: mode,
                    questionType: questionType,
                    sessionId: sessionId,
                    year: year,
                    durationMinutes: durationMinutes,
                    questions: providedQuestions
                        ?.map((e) => Map<String, dynamic>.from(e as Map))
                        .toList(),
                    // Resume parameters
                    startIndex: startIndex,
                    remainingSeconds: remainingSeconds,
                    answeredIndices: answeredIndices,
                    correctCount: correctCount,
                    savedAnswers: savedAnswers,
                    // Syllabus parameters
                    syllabusId: syllabusId,
                    topicId: topicId,
                    topic: topic,
                    topicObjectives: topicObjectives,
                    passMarkPercentage: passMarkPercentage,
                  ),
                );
              case AppRoutes.examPrepFocusPractice:
                final course = args?['course'] as String? ?? 'Course';
                final topics = args?['topics'] as String? ?? 'Topics';
                return MaterialPageRoute(
                  builder: (_) =>
                      ExamPrepFocusPracticePage(course: course, topics: topics),
                );
              case AppRoutes.examPrepSummary:
                return MaterialPageRoute(
                  builder: (_) => const ExamPrepSummaryPage(),
                  settings: settings,
                );
              case AppRoutes.theoryAssessment:
                return MaterialPageRoute(
                  builder: (_) => const TheoryAssessmentPage(),
                  settings: settings,
                );
              case AppRoutes.careerShortlist:
                final id = args?['assessmentId'] as String?;
                return MaterialPageRoute(
                  builder: (_) => CareerShortlistScreen(assessmentId: id ?? ''),
                );
              case AppRoutes.careerDetail:
                final assessmentId = args?['assessmentId'] as String?;
                final careerTitle = args?['careerTitle'] as String?;
                final type = args?['type'] as String?;
                return MaterialPageRoute(
                  builder: (_) => CareerDetailScreen(
                    assessmentId: assessmentId ?? '',
                    careerTitle: careerTitle ?? 'Career Detail',
                    type: type,
                  ),
                );
              case AppRoutes.careerChat:
                final chatId = args?['chatId'] as String?;
                final reportId = args?['reportId'] as String?;
                final careerTitle = args?['careerTitle'] as String?;
                final type = args?['type'] as String?;
                final assessmentId = args?['assessmentId'] as String?;
                return MaterialPageRoute(
                  builder: (_) => CareerChatScreen(
                    chatId: chatId ?? '',
                    reportId: reportId ?? '',
                    careerTitle: careerTitle ?? 'Ask AI',
                    type: type,
                    assessmentId: assessmentId,
                  ),
                );
              case AppRoutes.planDetail:
                final planId = args?['planId'] as String?;
                return MaterialPageRoute(
                  builder: (_) => StudyPlanDetailScreen(planId: planId ?? ''),
                );
              case AppRoutes.setupPlan:
                final plan = args?['plan'] as StudyPlan?;
                return MaterialPageRoute(
                  builder: (_) => SetupPlanScreen(planToEdit: plan),
                );
              case AppRoutes.weaknessAreas:
                return MaterialPageRoute(
                  builder: (_) => const WeaknessAreasPage(),
                );
              case AppRoutes.learningGapDetail:
                final weakness = args?['weakness'];
                if (weakness == null) {
                  return MaterialPageRoute(
                    builder: (_) => const Scaffold(
                      body: Center(child: Text('No weakness data provided')),
                    ),
                  );
                }
                return MaterialPageRoute(
                  builder: (_) => LearningGapDetailPage(weakness: weakness),
                );
              case '/mentor/profile': // Using string literal as AppRoutes.mentorDetail might be named differently
                try {
                  if (kDebugMode) {
                    debugPrint('=== ROUTE HANDLER DEBUG: /mentor/profile ===');
                    debugPrint('args type: ${settings.arguments?.runtimeType}');
                    debugPrint('args: ${settings.arguments}');
                  }
                  final mentorId = args?['mentorId'] as String?;
                  final mentorData =
                      args?['mentorData'] as Map<String, dynamic>?;
                  if (kDebugMode) {
                    debugPrint('mentorId: $mentorId');
                    debugPrint('mentorData keys: ${mentorData?.keys.toList()}');
                    debugPrint('Creating MentorProfileScreen...');
                  }
                  return MaterialPageRoute(
                    builder: (_) {
                      if (kDebugMode) {
                        debugPrint('Building MentorProfileScreen widget...');
                      }
                      return MentorProfileScreen(
                        mentorId: mentorId ?? '',
                        mentorData: mentorData ?? {},
                      );
                    },
                  );
                } catch (e, stackTrace) {
                  if (kDebugMode) {
                    debugPrint('=== ROUTE HANDLER ERROR: /mentor/profile ===');
                    debugPrint('Error: $e');
                    debugPrint('StackTrace: $stackTrace');
                  }
                  rethrow;
                }
            }
            return null;
          },
          onUnknownRoute: (settings) {
            return MaterialPageRoute(
              settings: settings,
              builder: (ctx) {
                final theme = Theme.of(ctx);
                return Scaffold(
                  appBar: AppBar(title: const Text('Page Not Found')),
                  body: Center(
                    child: Padding(
                      padding: const EdgeInsets.all(24),
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 420),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              '404',
                              style: theme.textTheme.labelLarge?.copyWith(
                                color: theme.colorScheme.primary,
                              ),
                            ),
                            const SizedBox(height: 8),
                            Text(
                              'This page could not be found.',
                              textAlign: TextAlign.center,
                              style: theme.textTheme.headlineSmall,
                            ),
                            const SizedBox(height: 12),
                            Text(
                              'The route "${settings.name ?? ''}" does not exist or may have moved.',
                              textAlign: TextAlign.center,
                              style: theme.textTheme.bodyMedium?.copyWith(
                                color: theme.colorScheme.onSurfaceVariant,
                              ),
                            ),
                            const SizedBox(height: 24),
                            ElevatedButton(
                              onPressed: () => Navigator.of(ctx).pushNamedAndRemoveUntil(
                                AppRoutes.home,
                                (route) => false,
                              ),
                              child: const Text('Return to Home'),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                );
              },
            );
          },
        ),
      ),
    );
  }
}

class MyHomePage extends StatefulWidget {
  const MyHomePage({super.key, required this.title});

  // This widget is the home page of your application. It is stateful, meaning
  // that it has a State object (defined below) that contains fields that affect
  // how it looks.

  // This class is the configuration for the state. It holds the values (in this
  // case the title) provided by the parent (in this case the App widget) and
  // used by the build method of the State. Fields in a Widget subclass are
  // always marked "final".

  final String title;

  @override
  State<MyHomePage> createState() => _MyHomePageState();
}

class _MyHomePageState extends State<MyHomePage> {
  int _selectedTab = 0;

  @override
  void initState() {
    super.initState();
    // Initialize Notifications
    NotificationService().initialize(context);

    // Check for Announcements
    WidgetsBinding.instance.addPostFrameCallback((_) => _checkAnnouncements());
  }

  Future<void> _checkAnnouncements() async {
    final announcement = await AnnouncementService().getActiveAnnouncement();
    if (announcement != null && mounted) {
      showDialog(
        context: context,
        barrierDismissible:
            announcement.priority != AnnouncementPriority.critical,
        builder: (context) =>
            AnnouncementDialog(announcement: announcement, onDismiss: () {}),
      );
    }
  }

  void _onSelectTab(int index) {
    if (index == _selectedTab) return;
    setState(() => _selectedTab = index);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: _selectedTab == 0 ? const AppbarGlobal() : null,
      body: IndexedStack(
        index: _selectedTab,
        children: const [
          HomePageBody(),
          AITutorHomePage(embeddedInShell: true),
          GoalsHomeScreen(),
          ExamPrepIntroPage(embeddedInShell: true),
          MoreHubScreen(),
        ],
      ),
      bottomNavigationBar: BottomNavGlobal(
        currentIndex: _selectedTab,
        onTabSelected: _onSelectTab,
      ),
    );
  }
}
