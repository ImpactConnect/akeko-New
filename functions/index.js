const admin = require('firebase-admin');
admin.initializeApp();

const EXAM_ONLY = false; // process.env.DEPLOY_EXAM_ONLY === '1';
const TUTOR_TRANSLATE_ONLY = false; // process.env.DEPLOY_TUTOR_TRANSLATE_ONLY === '1';
const SMART_LEARNING_ONLY = false; // process.env.DEPLOY_SMART_LEARNING_ONLY === '1';
const VOICE_ONLY = true;

if (VOICE_ONLY) {
    exports.createVoiceSession = require('./createVoiceSession').createVoiceSession;
    exports.voiceTutorQuery = require('./voiceTutorQuery').voiceTutorQuery;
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
    exports.seedResumePrompts = require('./seedResumePrompts').seedResumePrompts;
    exports.rewriteResumeText = require('./rewriteResumeText').rewriteResumeText;
    // exports.optimizeExistingResume = require('./optimizeExistingResume').optimizeExistingResume; // Using V2 below
    exports.optimizeResumeOnSubmit = require('./optimizeResumeOnSubmit').optimizeResumeOnSubmit;
    exports.seedResumeProviders = require('./seedResumeProviders').seedResumeProviders;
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
    exports.redeemSponsorCode = require('./credits/redemption').redeemSponsorCode;
    exports.verifyPaystackPayment = require('./credits/payment').verifyPaystackPayment;

    // Carousel seeder
    exports.seedCarouselData = require('./seed_data').seedCarouselData;
    // AI Tutor functions
    exports.generateTutorResponse = require('./generateTutorResponse').generateTutorResponse;
    exports.processImageForOCR = require('./processImageForOCR').processImageForOCR;
    exports.processAudioForSTT = require('./processAudioForSTT').processAudioForSTT;
    exports.processDocumentForStudy = require('./processDocumentForStudy').processDocumentForStudy;
    exports.processTextForStudy = require('./processTextForStudy').processTextForStudy;
    exports.generateTTS = require('./generateTTS').generateTTS;
    exports.createVoiceSession = require('./createVoiceSession').createVoiceSession;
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
    // RAG pipeline functions - TEMPORARILY DISABLED DUE TO DEPENDENCY ISSUE
    // exports.embedDocument = require('./embedDocument').embedDocument;
    // exports.indexVectors = require('./indexVectors').indexVectors;
    // exports.retrieveQuestions = require('./retrieveQuestions').retrieveQuestions;
    // exports.evaluateAnswerRag = require('./evaluateAnswerRag').evaluateAnswerRag;
}



// Agora Token Generation
const { generateAgoraToken } = require('./generateAgoraToken');
exports.generateAgoraToken = generateAgoraToken;

// Simpler exam AI helpers (callable, use OPENAI_API_KEY)
exports.examHint = require('./examAIHelpers').examHint;
exports.examEvaluate = require('./examAIHelpers').examEvaluate;

// Ensure these are exported for Admin features, regardless of EXAM_ONLY flag
exports.ingestExamPdf = require('./ingestExamPdf').ingestExamPdf;
exports.fetchExamQuestions = require('./fetchExamQuestions').fetchExamQuestions;
exports.getAvailableYears = require('./getAvailableYears').getAvailableYears;
exports.examGenerateFocusAreas = require('./generateExamFocusAreas').examGenerateFocusAreas;
exports.examGenerateQuestions = require('./generateExamFocusQuestions').examGenerateQuestions;
exports.detectQuestionTopic = require('./detectQuestionTopic').detectQuestionTopic;

// Smart Learning AI functions
exports.generateStudyInsights = require('./generateStudyInsights').generateStudyInsights;
exports.seedSmartLearningPrompts = require('./seedSmartLearningPrompts').seedSmartLearningPrompts;
exports.adaptStudyPlan = require('./adaptStudyPlan').adaptStudyPlan;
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

// Theory Evaluation
exports.evaluateTheoryExam = require('./evaluateTheoryExam').evaluateTheoryExam;
exports.evaluateTheoryExamHttp = require('./evaluateTheoryExam').evaluateTheoryExamHttp;
exports.seedAppPrompts = require('./seedAppPrompts').seedAppPrompts;
exports.seedCareerPromptsHttp = require('./seed_career_ai_prompts').seedCareerPromptsHttp;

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

// ==================== ADMIN NOTIFICATIONS ====================
// Admin broadcast notification system
const adminNotifications = require('./adminNotifications');
exports.sendAdminNotification = adminNotifications.sendAdminNotification;

// ==================== OPPORTUNITY NOTIFICATIONS ====================
// Notify users when new opportunities match their preferences
const opportunityNotifications = require('./notificationsOpportunity');
exports.onOpportunityCreated = opportunityNotifications.onOpportunityCreated;

