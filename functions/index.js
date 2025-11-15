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