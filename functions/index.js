const admin = require('firebase-admin');
admin.initializeApp();

exports.generateShortlist = require('./generateShortlist').generateShortlist;
exports.generateCareerDetail = require('./generateCareerDetail').generateCareerDetail;
exports.chatCareerFollowup = require('./chatCareerFollowup').chatCareerFollowup;
exports.exportCareerReportPdf = require('./exportCareerReportPdf').exportCareerReportPdf;
// AI Tutor functions
exports.generateTutorResponse = require('./generateTutorResponse').generateTutorResponse;
exports.processImageForOCR = require('./processImageForOCR').processImageForOCR;
exports.processAudioForSTT = require('./processAudioForSTT').processAudioForSTT;
exports.generateTTS = require('./generateTTS').generateTTS;
// Exam Prep AI functions
exports.examAnswerEvaluate = require('./generateExamAnswerEvaluation').examAnswerEvaluate;
exports.examExplainLike10 = require('./generateExamExplainLike10').examExplainLike10;
exports.examTeachTopic = require('./generateExamTeachTopic').examTeachTopic;
exports.examAnalyzeResults = require('./generateExamAnalyzeResults').examAnalyzeResults;
exports.examPredictCorrectAnswer = require('./generateExamPredictCorrectAnswer').examPredictCorrectAnswer;
exports.examExplainQuestion = require('./generateExamExplainQuestion').examExplainQuestion;
// RAG pipeline functions
exports.embedDocument = require('./embedDocument').embedDocument;
exports.indexVectors = require('./indexVectors').indexVectors;
exports.retrieveQuestions = require('./retrieveQuestions').retrieveQuestions;
exports.evaluateAnswerRag = require('./evaluateAnswerRag').evaluateAnswerRag;