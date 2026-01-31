const admin = require('firebase-admin');
admin.initializeApp();

// Standalone notification functions deployment
const mentorshipNotifications = require('./mentorshipNotifications');

exports.onMentorshipRequestCreated = mentorshipNotifications.onMentorshipRequestCreated;
exports.onMentorshipRequestApproved = mentorshipNotifications.onMentorshipRequestApproved;
exports.onNewChatMessage = mentorshipNotifications.onNewChatMessage;
exports.onNewReview = mentorshipNotifications.onNewReview;
