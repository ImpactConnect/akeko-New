const admin = require('firebase-admin');
admin.initializeApp();

const EXAM_ONLY = process.env.DEPLOY_EXAM_ONLY === '1';
const TUTOR_TRANSLATE_ONLY = process.env.DEPLOY_TUTOR_TRANSLATE_ONLY === '1';
const SMART_LEARNING_ONLY = process.env.DEPLOY_SMART_LEARNING_ONLY === '1';
const VOICE_ONLY = process.env.DEPLOY_VOICE_ONLY === '1';

if (VOICE_ONLY) {
    exports.createVoiceSession = require('./createVoiceSession').createVoiceSession;
    exports.voiceTutorQuery = require('./voiceTutorQuery').voiceTutorQuery;
    exports.manageVoiceEngineConfig = require('./voiceAdminEngine').manageVoiceEngineConfig;
    exports.generateTTS = require('./generateTTS').generateTTS;
    exports.examExplainQuestion = require('./generateExamExplainQuestion').examExplainQuestion;
    exports.examExplainLike10 = require('./generateExamExplainLike10').examExplainLike10;
} else if (EXAM_ONLY) {
    // Export ONLY the two exam endpoints to avoid secret manager requirements during targeted deploys
    exports.examGenerateQuestions = require('./generateExamFocusQuestions').examGenerateQuestions;
    exports.examGenerateFocusAreas = require('./generateExamFocusAreas').examGenerateFocusAreas;
    exports.examSummarizeNotes = require('./examSummarizeNotes').examSummarizeNotes;
    exports.ingestExamPdf = require('./ingestExamPdf').ingestExamPdf;
    exports.fetchExamQuestions = require('./fetchExamQuestions').fetchExamQuestions;
} else if (TUTOR_TRANSLATE_ONLY) {
    // Export ONLY translateText to avoid prompts for other secrets during targeted deploy
    exports.translateText = require('./translateText').translateText;
} else if (SMART_LEARNING_ONLY) {
    // Export ONLY Smart Learning AI functions for targeted deployment
    exports.generateStudyInsights = require('./generateStudyInsights').generateStudyInsights;
    exports.adaptStudyPlan = require('./adaptStudyPlan').adaptStudyPlan;
exports.adaptStudyGoalOnTaskUpdate = require('./adaptStudyPlan').adaptStudyGoalOnTaskUpdate;
    exports.generateTaskRecommendation = require('./generateTaskRecommendation').generateTaskRecommendation;
} else {
    exports.generateShortlist = require('./generateShortlist').generateShortlist;
    exports.generateCareerDetail = require('./generateCareerDetail').generateCareerDetail;
    exports.chatCareerFollowup = require('./chatCareerFollowup').chatCareerFollowup;
    // New separate flows
    exports.generateTertiaryShortlist = require('./generateTertiaryShortlist').generateTertiaryShortlist;
    exports.generateProfessionalShortlist = require('./generateProfessionalShortlist').generateProfessionalShortlist;
    exports.generateTertiaryCareerDetail = require('./generateTertiaryCareerDetail').generateTertiaryCareerDetail;
    exports.generateProfessionalCareerDetail = require('./generateProfessionalCareerDetail').generateProfessionalCareerDetail;

    exports.exportCareerReportPdf = require('./exportCareerReportPdf').exportCareerReportPdf;
    // Resume Builder functions - RESTORED
    exports.generateResume = require('./generateResume').generateResume;
    exports.calculateAtsScore = require('./calculateAtsScore').calculateAtsScore;
    exports.exportResume = require('./exportResume').exportResume;
    // Seeders intentionally disabled in production exports (seedResumePrompts, seedResumeProviders, seedCarouselData)
    exports.rewriteResumeText = require('./rewriteResumeText').rewriteResumeText;
    // exports.optimizeExistingResume = require('./optimizeExistingResume').optimizeExistingResume; // Using V2 below
    exports.optimizeResumeOnSubmit = require('./optimizeResumeOnSubmit').optimizeResumeOnSubmit;
    exports.resumeChat = require('./resumeChat').resumeChat;

    // Resume Auditor V2
    exports.analyzeResumeVsJob = require('./resumeAuditor').analyzeResumeVsJob;
    exports.optimizeResumeSection = require('./resumeAuditor').optimizeResumeSection;
    exports.applyOptimization = require('./resumeAuditor').applyOptimization;

    // Resume Enhancements
    exports.analyzeKeywords = require('./resumeEnhancements').analyzeKeywords;
    exports.generateCoverLetter = require('./resumeEnhancements').generateCoverLetter;

    // Resume Optimizer
    exports.optimizeExistingResume = require('./resumeOptimizer').optimizeExistingResume;

    // Credit Management
    const creditsPayment = require('./credits/payment');
    const subscriptionLifecycle = require('./credits/subscriptionLifecycle');
    const creditsRedemption = require('./credits/redemption');
    exports.redeemSponsorCode = creditsRedemption.redeemSponsorCode;
    exports.validateCheckoutPromoCode = creditsRedemption.validateCheckoutPromoCode;
    exports.initializePaystackCheckout = creditsPayment.initializePaystackCheckout;
    exports.verifyPaystackPayment = creditsPayment.verifyPaystackPayment;
    exports.paystackWebhook = creditsPayment.paystackWebhook;
    exports.grantAdminSubscription = subscriptionLifecycle.grantAdminSubscription;
    exports.getEffectiveSubscriptionStatus = subscriptionLifecycle.getEffectiveSubscriptionStatus;
    exports.reconcileExpiredSubscriptions = subscriptionLifecycle.reconcileExpiredSubscriptions;
    exports.adjustUserWalletAdmin = subscriptionLifecycle.adjustUserWalletAdmin;

    // AI Tutor functions
    exports.generateTutorResponse = require('./generateTutorResponse').generateTutorResponse;
    exports.processImageForOCR = require('./processImageForOCR').processImageForOCR;
    exports.processDocumentForStudy = require('./processDocumentForStudy').processDocumentForStudy;
    exports.processTextForStudy = require('./processTextForStudy').processTextForStudy;
    exports.generateTTS = require('./generateTTS').generateTTS;
    exports.createVoiceSession = require('./createVoiceSession').createVoiceSession;
    exports.voiceTutorQuery = require('./voiceTutorQuery').voiceTutorQuery;
    exports.manageVoiceEngineConfig = require('./voiceAdminEngine').manageVoiceEngineConfig;
    exports.manageAiPlatformConfig = require('./aiAdminControlEngine').manageAiPlatformConfig;
    exports.translateText = require('./translateText').translateText;
    // Note Summary (comprehensive, different from exam prep)
    exports.summarizeNote = require('./summarizeNote').summarizeNote;
    // // Tutor speech prompt/settings seeders
    // exports.seedTutorSpeechPrompt = require('./seedTutorSpeechPrompt').seedTutorSpeechPrompt;
    // exports.seedTutorSpeechSettings = require('./seedTutorSpeechSettings').seedTutorSpeechSettings;
    // exports.seedTutorTTSProviders = require('./seedTutorTTSProviders').seedTutorTTSProviders;
    // exports.seedNoteStudyPrompt = require('./seedNoteStudyPrompt').seedNoteStudyPrompt;
    // Exam Prep AI functions
    exports.examAnswerEvaluate = require('./generateExamAnswerEvaluation').examAnswerEvaluate;
    exports.examExplainLike10 = require('./generateExamExplainLike10').examExplainLike10;
    exports.examTeachTopic = require('./generateExamTeachTopic').examTeachTopic;
    exports.examAnalyzeResults = require('./generateExamAnalyzeResults').examAnalyzeResults;
    exports.examPredictCorrectAnswer = require('./generateExamPredictCorrectAnswer').examPredictCorrectAnswer;
    exports.examExplainQuestion = require('./generateExamExplainQuestion').examExplainQuestion;
    exports.examGenerateQuestions = require('./generateExamFocusQuestions').examGenerateQuestions;
    exports.examGenerateFocusAreas = require('./generateExamFocusAreas').examGenerateFocusAreas;
    exports.examSummarizeNotes = require('./examSummarizeNotes').examSummarizeNotes;
    exports.ingestExamPdf = require('./ingestExamPdf').ingestExamPdf;
    exports.fetchExamQuestions = require('./fetchExamQuestions').fetchExamQuestions;
    // RAG pipeline functions (Firestore Native Vector Search)
    exports.embedDocument = require('./embedDocument').embedDocument;
    exports.retrieveQuestions = require('./retrieveQuestions').retrieveQuestions;
    exports.evaluateAnswerRag = require('./evaluateAnswerRag').evaluateAnswerRag;
}



// Agora & 100ms Token Generation (Web + Mobile)
const { generateAgoraToken } = require('./generateAgoraToken');
exports.generateAgoraToken = generateAgoraToken;
exports.generate100msToken = require('./generate100msToken').generate100msToken;

// Simpler exam AI helpers (callable, use OPENAI_API_KEY)
exports.examHint = require('./examAIHelpers').examHint;
exports.examEvaluate = require('./examAIHelpers').examEvaluate;

// Ensure these are exported for Admin features, regardless of EXAM_ONLY flag
exports.ingestExamPdf = require('./ingestExamPdf').ingestExamPdf;
exports.manageExamBankAdmin = require('./ingestExamPdf').manageExamBankAdmin;
exports.fetchExamQuestions = require('./fetchExamQuestions').fetchExamQuestions;
exports.getAvailableYears = require('./getAvailableYears').getAvailableYears;
exports.syncQuestionVector = require('./syncQuestionVectors').syncQuestionVector;
exports.examGenerateFocusAreas = require('./generateExamFocusAreas').examGenerateFocusAreas;
exports.examGenerateQuestions = require('./generateExamFocusQuestions').examGenerateQuestions;
exports.detectQuestionTopic = require('./detectQuestionTopic').detectQuestionTopic;

// Smart Learning AI functions
exports.generateStudyInsights = require('./generateStudyInsights').generateStudyInsights;
exports.adaptStudyPlan = require('./adaptStudyPlan').adaptStudyPlan;
exports.adaptStudyGoalOnTaskUpdate = require('./adaptStudyPlan').adaptStudyGoalOnTaskUpdate;
exports.generateTaskRecommendation = require('./generateTaskRecommendation').generateTaskRecommendation;
exports.updateAccountabilityOnTaskChange = require('./updateAccountability').updateAccountabilityOnTaskChange;

// Learning Gap AI function
exports.generateLearningGapAnalysis = require('./generateLearningGapAnalysis').generateLearningGapAnalysis;

// AI Syllabus Generator & Learning Journey
exports.generateSyllabus = require('./generateSyllabus').generateSyllabus;

// ==================== PHASE 1 PUSH NOTIFICATIONS ====================
// Mentorship & Chat notifications using subcollection tokens (multi-device support)
const notificationsPhase1 = require('./notificationsPhase1');
exports.onMentorshipRequestCreated = notificationsPhase1.onMentorshipRequestCreated;
exports.onMentorshipRequestUpdated = notificationsPhase1.onMentorshipRequestUpdated;
exports.onMentorshipSessionCreated = notificationsPhase1.onMentorshipSessionCreated;
exports.onMentorshipSessionUpdated = notificationsPhase1.onMentorshipSessionUpdated;
exports.sessionReminder = notificationsPhase1.sessionReminder;
exports.onNewChatMessage = notificationsPhase1.onNewChatMessage;

// User Management Triggers
const userTriggers = require('./userTriggers');
exports.onUserCreated = userTriggers.onUserCreated;

// Admin Tools
const adminTools = require('./adminTools');
exports.migrateUsersToCredits = adminTools.migrateUsersToCredits;
exports.backfillQuestionVectors = require('./backfillQuestionVectors').backfillQuestionVectors;
exports.verifyVectorBackfill = require('./verifyVectorBackfill').verifyVectorBackfill;

// Theory Evaluation
exports.evaluateTheoryExam = require('./evaluateTheoryExam').evaluateTheoryExam;
exports.evaluateTheoryExamHttp = require('./evaluateTheoryExam').evaluateTheoryExamHttp;

// ==================== SMART LEARNING NOTIFICATIONS ====================
// Scheduled notifications for study reminders, daily digest, and exam countdown
const smartLearningNotifications = require('./notificationsSmartLearning');
exports.studyTaskReminder = smartLearningNotifications.studyTaskReminder;
exports.dailyStudyDigest = smartLearningNotifications.dailyStudyDigest;
exports.examCountdownReminder = smartLearningNotifications.examCountdownReminder;
exports.weaknessNudge = smartLearningNotifications.weaknessNudge;

// ==================== STUDY GOALS AI ====================
// AI features for goal analysis, progress tracking, and weekly reports
const studyGoalsAI = require('./studyGoalsAI');
exports.analyzeStudyGoal = studyGoalsAI.analyzeStudyGoal;
exports.trackGoalProgress = studyGoalsAI.trackGoalProgress;
exports.generateWeeklyGoalReport = studyGoalsAI.generateWeeklyGoalReport;
exports.goalTaskReminder = studyGoalsAI.goalTaskReminder;
exports.getStudyGoalsCoachInsight = studyGoalsAI.getStudyGoalsCoachInsight;
exports.getGoalDetailCoachInsight = studyGoalsAI.getGoalDetailCoachInsight;
exports.generateAdaptiveStudySchedule = studyGoalsAI.generateAdaptiveStudySchedule;
exports.rebalanceOverdueStudyTasks = studyGoalsAI.rebalanceOverdueStudyTasks;
exports.activateExamCrunchMode = studyGoalsAI.activateExamCrunchMode;

// ==================== ADMIN NOTIFICATIONS ====================
// Admin broadcast notification system
const adminNotifications = require('./adminNotifications');
exports.sendAdminNotification = adminNotifications.sendAdminNotification;

// ==================== OPPORTUNITY NOTIFICATIONS ====================
// Notify users when new opportunities match their preferences
const opportunityNotifications = require('./notificationsOpportunity');
exports.onOpportunityCreated = opportunityNotifications.onOpportunityCreated;

// ==================== PARENT / GUARDIAN PORTAL ====================
const parentPortal = require('./parentPortal');
exports.resolveLoginIdentifier = parentPortal.resolveLoginIdentifier;
exports.createManagedChildAccount = parentPortal.createManagedChildAccount;
exports.resetManagedChildPassword = parentPortal.resetManagedChildPassword;
exports.createFamilyInviteCode = parentPortal.createFamilyInviteCode;
exports.redeemFamilyInviteCode = parentPortal.redeemFamilyInviteCode;
exports.transferFamilyCredits = parentPortal.transferFamilyCredits;
exports.updateChildGuardrails = parentPortal.updateChildGuardrails;
exports.updateManagedChildProfile = parentPortal.updateManagedChildProfile;
exports.assignParentStudyGoal = parentPortal.assignParentStudyGoal;
exports.getParentChildActivitySummary = parentPortal.getParentChildActivitySummary;

// ==================== SCHOOL / INSTITUTION PORTAL ====================
const institutionPortal = require('./institutionPortal');
exports.registerInstitution = institutionPortal.registerInstitution;
exports.createInstitutionClass = institutionPortal.createInstitutionClass;
exports.enrollInstitutionStudents = institutionPortal.enrollInstitutionStudents;
exports.joinInstitutionByCode = institutionPortal.joinInstitutionByCode;
exports.assignInstitutionTask = institutionPortal.assignInstitutionTask;
exports.transferInstitutionCredits = institutionPortal.transferInstitutionCredits;
exports.inviteInstitutionStaff = institutionPortal.inviteInstitutionStaff;
exports.manageInstitutionMember = institutionPortal.manageInstitutionMember;
exports.resetInstitutionStudentPassword = institutionPortal.resetInstitutionStudentPassword;
exports.getInstitutionCohortSummary = institutionPortal.getInstitutionCohortSummary;

// ==================== SPONSOR IMPACT PORTAL ====================
const sponsorPortal = require('./sponsorPortal');
exports.getSponsorImpactDashboard = sponsorPortal.getSponsorImpactDashboard;
exports.broadcastSponsorMessage = sponsorPortal.broadcastSponsorMessage;
exports.getSponsorBeneficiaryWeaknesses = sponsorPortal.getSponsorBeneficiaryWeaknesses;
exports.createSponsorCohortCode = sponsorPortal.createSponsorCohortCode;

// ==================== HOLISTIC POWER-UPS ====================
const powerUps = require('./powerUps');
exports.runMockInterviewTurn = powerUps.runMockInterviewTurn;
exports.generateParentWeeklyDigest = powerUps.generateParentWeeklyDigest;
exports.sendScheduledWeeklyParentDigest = powerUps.sendScheduledWeeklyParentDigest;
exports.generateStudentProgressReport = powerUps.generateStudentProgressReport;

// ==================== SYLLABUS & CURRICULUM AI TUTOR ====================
const syllabusTutor = require('./syllabusTutor');
exports.parseSchemeOfWork = syllabusTutor.parseSchemeOfWork;
exports.assignCurriculumToStudents = syllabusTutor.assignCurriculumToStudents;
exports.syllabusTopicTutor = syllabusTutor.syllabusTopicTutor;
exports.generateTopicMasteryQuiz = syllabusTutor.generateTopicMasteryQuiz;
exports.syncTemplateEditsToStudents = syllabusTutor.syncTemplateEditsToStudents;
exports.diagnoseWeaknessTopic = syllabusTutor.diagnoseWeaknessTopic;

// ==================== GUIDED TUTOR SESSIONS & PROGRESS COACH ====================
const tutorSessionEngine = require('./tutorSessionEngine');
exports.generateTutorProgressCoach = tutorSessionEngine.generateTutorProgressCoach;
exports.startGuidedTutorSession = tutorSessionEngine.startGuidedTutorSession;
exports.runTutorSessionTurn = tutorSessionEngine.runTutorSessionTurn;
exports.generateTutorVisualIllustration = tutorSessionEngine.generateTutorVisualIllustration;
exports.generateResponseExamQuestions = tutorSessionEngine.generateResponseExamQuestions;
exports.extractStudyDocumentText = tutorSessionEngine.extractStudyDocumentText;

// ==================== UNIFIED EXAM PREP AI ENGINE ====================
const examPrepEngine = require('./examPrepEngine');
exports.examPrepAssistant = examPrepEngine.examPrepAssistant;
exports.saveScopedExamBank = examPrepEngine.saveScopedExamBank;
exports.publishScheduledExam = examPrepEngine.publishScheduledExam;
exports.recordScheduledExamSubmission = examPrepEngine.recordScheduledExamSubmission;
exports.createPeerChallenge = examPrepEngine.createPeerChallenge;
exports.startPeerChallengeAttempt = examPrepEngine.startPeerChallengeAttempt;
exports.submitPeerChallengeScore = examPrepEngine.submitPeerChallengeScore;
exports.managePeerChallenge = examPrepEngine.managePeerChallenge;
exports.fetchAdminChallengeTargets = examPrepEngine.fetchAdminChallengeTargets;
exports.submitSponsorQuestionPack = examPrepEngine.submitSponsorQuestionPack;

// ==================== CAREER INTELLIGENCE ENGINE V2 ====================
const careerAdvisorEngine = require('./careerAdvisorEngine');
exports.runCareerAssessmentV2 = careerAdvisorEngine.runCareerAssessmentV2;
exports.generateCareerDossierV2 = careerAdvisorEngine.generateCareerDossierV2;
exports.chatCareerCoachV2 = careerAdvisorEngine.chatCareerCoachV2;
exports.createCareerShareSnapshot = careerAdvisorEngine.createCareerShareSnapshot;
exports.getSharedCareerReport = careerAdvisorEngine.getSharedCareerReport;

// ==================== STUDY GROUPS & COMMUNITY ENGINE ====================
const studyGroupsEngine = require('./studyGroupsEngine');
exports.createStudyGroup = studyGroupsEngine.createStudyGroup;
exports.joinStudyGroupByCode = studyGroupsEngine.joinStudyGroupByCode;
exports.manageStudyGroup = studyGroupsEngine.manageStudyGroup;
exports.verifyGroupDoubtWithAI = studyGroupsEngine.verifyGroupDoubtWithAI;
exports.getStudyGroupInvitePreview = studyGroupsEngine.getStudyGroupInvitePreview;

// ==================== RESUME STUDIO V2 & OPPORTUNITY POSITIONING ENGINE ====================
const resumeStudioV2 = require('./resumeStudioV2');
exports.extractJobPostingFromUrl = resumeStudioV2.extractJobPostingFromUrl;
exports.tailorResumeForOpening = resumeStudioV2.tailorResumeForOpening;
exports.parseAndOptimizeUploadedResume = resumeStudioV2.parseAndOptimizeUploadedResume;
exports.generateCandidatePositioningKit = resumeStudioV2.generateCandidatePositioningKit;
exports.chatResumeCoachV2 = resumeStudioV2.chatResumeCoachV2;
exports.generateAiResumeFromScratch = resumeStudioV2.generateAiResumeFromScratch;
exports.finetuneEntireResumeDraft = resumeStudioV2.finetuneEntireResumeDraft;

// ==================== USER ACCOUNT MANAGEMENT (NDPR) ====================
const userAccountManagement = require('./userAccountManagement');
exports.deleteOwnAccount = userAccountManagement.deleteOwnAccount;

// ==================== UNIFIED AUDITED ADMIN OPERATIONS ====================
const adminManagement = require('./adminManagement');
exports.manageAdminOperations = adminManagement.manageAdminOperations;

// ==================== COMPLIANT EXAM ACQUISITION & STAGING STUDIO ====================
const harvestExamSource = require('./harvestExamSource');
exports.harvestExamSource = harvestExamSource.harvestExamSource;

// ==================== GAMIFIED LEARNING ENGINE (PHASE 2 & 3) ====================
const gamificationEngine = require('./gamificationEngine');
exports.generateGamifiedActivity = gamificationEngine.generateGamifiedActivity;
exports.evaluateGamifiedResponse = gamificationEngine.evaluateGamifiedResponse;
exports.getWeeklyLeagueBoard = gamificationEngine.getWeeklyLeagueBoard;
exports.getSchoolHonorRoll = gamificationEngine.getSchoolHonorRoll;




