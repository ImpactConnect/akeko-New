class Constants {
  static const String appName = 'Akeko+';

  // Cloud Functions base URL per the AI Career Advisor guide
  // Example: https://us-central1-<your-project-id>.cloudfunctions.net
  static const String functionsBaseUrl =
      'https://us-central1-akeko-b7b96.cloudfunctions.net';

  // Cloud Function endpoints (HTTP) used by the AI advisor
  static const String generateShortlistEndpoint = '/generateShortlist';
  static const String generateCareerDetailEndpoint = '/generateCareerDetail';
  static const String exportCareerReportPdfEndpoint = '/exportCareerReportPdf';
  static const String chatCareerFollowupEndpoint = '/chatCareerFollowup';
  // AI Tutor endpoints
  static const String generateTutorResponseEndpoint = '/generateTutorResponse';
  static const String processImageForOcrEndpoint = '/processImageForOCR';
  static const String processAudioForSttEndpoint = '/processAudioForSTT';
  static const String processDocumentForStudyEndpoint =
      '/processDocumentForStudy';
  static const String processTextForStudyEndpoint = '/processTextForStudy';
  static const String generateTutorTtsEndpoint = '/generateTTS';
  static const String createVoiceSessionEndpoint = '/createVoiceSession';
  // Translate uses Cloud Run v2 format (full URL)
  static const String translateTextUrl = 'https://translatetext-3l5v3jaqqa-uc.a.run.app';

  // Exam Prep AI endpoints (HTTP onRequest)
  static const String examAnswerEvaluateEndpoint = '/examAnswerEvaluate';
  static const String examExplainLike10Endpoint = '/examExplainLike10';
  static const String examTeachTopicEndpoint = '/examTeachTopic';
  static const String examAnalyzeResultsEndpoint = '/examAnalyzeResults';
  static const String examPredictCorrectAnswerEndpoint =
      '/examPredictCorrectAnswer';
  static const String examExplainQuestionEndpoint = '/examExplainQuestion';
  static const String examGenerateQuestionsEndpoint = '/examGenerateQuestions';
  // Theory evaluation uses Cloud Run v2 format (full URL)
  static const String examEvaluateTheoryUrl = 'https://evaluatetheoryexamhttp-3l5v3jaqqa-uc.a.run.app';
  static const String examGenerateFocusAreasEndpoint =
      '/examGenerateFocusAreas';
  static const String examSummarizeNotesEndpoint = '/examSummarizeNotes';
  // AI Tutor Note Summary (2nd Gen Cloud Run function)
  static const String noteSummaryUrl = 'https://summarizenote-3l5v3jaqqa-uc.a.run.app';

  // Resume Builder endpoints
  static const String generateResumeEndpoint = '/generateResume';
  static const String calculateAtsScoreEndpoint = '/calculateAtsScore';
  static const String exportResumeEndpoint = '/exportResume';
  static const String rewriteResumeTextEndpoint = '/rewriteResumeText';
  static const String optimizeExistingResumeEndpoint =
      '/optimizeExistingResume';
  static const String optimizeResumeOnSubmitEndpoint =
      '/optimizeResumeOnSubmit';
  static const String resumeChatEndpoint = '/resumeChat';
  // Resume Auditor V2
  static const String analyzeResumeVsJobEndpoint = '/analyzeResumeVsJob';
  static const String optimizeResumeSectionEndpoint = '/optimizeResumeSection';
  static const String applyOptimizationEndpoint = '/applyOptimization';
  // Resume Enhancements
  static const String analyzeKeywordsEndpoint = '/analyzeKeywords';
  static const String generateCoverLetterEndpoint = '/generateCoverLetter';

  // AI Syllabus & Learning Journey
  static const String generateSyllabusEndpoint = '/generateSyllabus';
}
