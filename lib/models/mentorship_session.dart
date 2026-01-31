import 'package:cloud_firestore/cloud_firestore.dart';

class MentorshipSession {
  final String id;
  final String mentorshipId;
  final String mentorId;
  final String studentId;
  final DateTime scheduledAt;
  final int durationMinutes; // 30, 60, 90, 120
  final String status; // 'pending_approval', 'scheduled', 'in_progress', 'completed', 'cancelled', 'changes_requested'
  
  // Pre-session preparation
  final String goal;
  final String agenda; // NEW: Detailed session agenda
  final List<String> learningObjectives; // NEW: Session learning goals
  final String challenges;
  final List<String> questions;
  
  // Approval workflow (NEW)
  final String mentorComment; // Mentor's feedback during approval
  final String? requestChangesReason; // Why mentor requested changes
  final DateTime? reviewedAt; // When mentor reviewed the request
  final String? reviewedBy; // Mentor ID who reviewed
  final bool requiresStudentResponse; // If student needs to update request
  
  // During session
  final String sharedNotes;
  final List<String> resourceUrls;
  
  // Voice call metadata
  final String? callId; // NEW: Agora channel ID
  final DateTime? callStartedAt; // NEW: When call started
  final DateTime? callEndedAt; // NEW: When call ended
  final int? callDurationSeconds; // NEW: Total call duration
  
  // Post-session
  final String summary;
  final DateTime? completedAt;
  final int? studentRating; // 1-5
  final int? mentorRating; // 1-5
  
  // Collaborative editing tracking
  final DateTime? agendaLastUpdatedAt; // NEW
  final String? agendaLastUpdatedBy; // NEW: userId
  final DateTime? notesLastUpdatedAt; // NEW
  final String? notesLastUpdatedBy; // NEW: userId
  
  final DateTime createdAt;
  final DateTime updatedAt;

  MentorshipSession({
    required this.id,
    required this.mentorshipId,
    required this.mentorId,
    required this.studentId,
    required this.scheduledAt,
    this.durationMinutes = 60,
    this.status = 'pending_approval', // Changed default to require approval
    this.goal = '',
    this.agenda = '', // NEW
    this.learningObjectives = const [], // NEW
    this.challenges = '',
    this.questions = const [],
    this.mentorComment = '', // NEW
    this.requestChangesReason, // NEW
    this.reviewedAt, // NEW
    this.reviewedBy, // NEW
    this.requiresStudentResponse = false, // NEW
    this.sharedNotes = '',
    this.resourceUrls = const [],
    this.callId, // NEW
    this.callStartedAt, // NEW
    this.callEndedAt, // NEW
    this.callDurationSeconds, // NEW
    this.summary = '',
    this.completedAt,
    this.studentRating,
    this.mentorRating,
    this.agendaLastUpdatedAt, // NEW
    this.agendaLastUpdatedBy, // NEW
    this.notesLastUpdatedAt, // NEW
    this.notesLastUpdatedBy, // NEW
    DateTime? createdAt,
    DateTime? updatedAt,
  })  : createdAt = createdAt ?? DateTime.now(),
        updatedAt = updatedAt ?? DateTime.now();

  // From Firestore
  factory MentorshipSession.fromFirestore(DocumentSnapshot doc) {
    final data = doc.data() as Map<String, dynamic>;
    return MentorshipSession(
      id: doc.id,
      mentorshipId: data['mentorshipId'] ?? '',
      mentorId: data['mentorId'] ?? '',
      studentId: data['studentId'] ?? '',
      scheduledAt: (data['scheduledAt'] as Timestamp).toDate(),
      durationMinutes: data['durationMinutes'] ?? 60,
      status: data['status'] ?? 'scheduled',
      goal: data['goal'] ?? '',
      agenda: data['agenda'] ?? '',
      learningObjectives: List<String>.from(data['learningObjectives'] ?? []),
      challenges: data['challenges'] ?? '',
      questions: List<String>.from(data['questions'] ?? []),
      mentorComment: data['mentorComment'] ?? '',
      requestChangesReason: data['requestChangesReason'],
      reviewedAt: data['reviewedAt'] != null ? (data['reviewedAt'] as Timestamp).toDate() : null,
      reviewedBy: data['reviewedBy'],
      requiresStudentResponse: data['requiresStudentResponse'] ?? false,
      sharedNotes: data['sharedNotes'] ?? '',
      resourceUrls: List<String>.from(data['resourceUrls'] ?? []),
      callId: data['callId'],
      callStartedAt: data['callStartedAt'] != null ? (data['callStartedAt'] as Timestamp).toDate() : null,
      callEndedAt: data['callEndedAt'] != null ? (data['callEndedAt'] as Timestamp).toDate() : null,
      callDurationSeconds: data['callDurationSeconds'],
      summary: data['summary'] ?? '',
      completedAt: data['completedAt'] != null  ? (data['completedAt'] as Timestamp).toDate() : null,
      studentRating: data['studentRating'],
      mentorRating: data['mentorRating'],
      agendaLastUpdatedAt: data['agendaLastUpdatedAt'] != null ? (data['agendaLastUpdatedAt'] as Timestamp).toDate() : null,
      agendaLastUpdatedBy: data['agendaLastUpdatedBy'],
       notesLastUpdatedAt: data['notesLastUpdatedAt'] != null ? (data['notesLastUpdatedAt'] as Timestamp).toDate() : null,
      notesLastUpdatedBy: data['notesLastUpdatedBy'],
      createdAt: (data['createdAt'] as Timestamp?)?.toDate() ?? DateTime.now(),
      updatedAt: (data['updatedAt'] as Timestamp?)?.toDate() ?? DateTime.now(),
    );
  }

  // To Firestore
  Map<String, dynamic> toFirestore() {
    return {
      'mentorshipId': mentorshipId,
      'mentorId': mentorId,
      'studentId': studentId,
      'scheduledAt': Timestamp.fromDate(scheduledAt),
      'durationMinutes': durationMinutes,
      'status': status,
      'goal': goal,
      'agenda': agenda,
      'learningObjectives': learningObjectives,
      'challenges': challenges,
      'questions': questions,
      'mentorComment': mentorComment,
      'requestChangesReason': requestChangesReason,
      'reviewedAt': reviewedAt != null ? Timestamp.fromDate(reviewedAt!) : null,
      'reviewedBy': reviewedBy,
      'requiresStudentResponse': requiresStudentResponse,
      'sharedNotes': sharedNotes,
      'resourceUrls': resourceUrls,
      'callId': callId,
      'callStartedAt': callStartedAt != null ? Timestamp.fromDate(callStartedAt!) : null,
      'callEndedAt': callEndedAt != null ? Timestamp.fromDate(callEndedAt!) : null,
      'callDurationSeconds': callDurationSeconds,
      'summary': summary,
      'completedAt': completedAt != null ? Timestamp.fromDate(completedAt!) : null,
      'studentRating': studentRating,
      'mentorRating': mentorRating,
      'agendaLastUpdatedAt': agendaLastUpdatedAt != null ? Timestamp.fromDate(agendaLastUpdatedAt!) : null,
      'agendaLastUpdatedBy': agendaLastUpdatedBy,
      'notesLastUpdatedAt': notesLastUpdatedAt != null ? Timestamp.fromDate(notesLastUpdatedAt!) : null,
      'notesLastUpdatedBy': notesLastUpdatedBy,
      'createdAt': Timestamp.fromDate(createdAt),
      'updatedAt': Timestamp.fromDate(DateTime.now()),
    };
  }

  // Copy with
  MentorshipSession copyWith({
    String? id,
    String? mentorshipId,
    String? mentorId,
    String? studentId,
    DateTime? scheduledAt,
    int? durationMinutes,
    String? status,
    String? goal,
    String? challenges,
    List<String>? questions,
    String? sharedNotes,
    List<String>? resourceUrls,
    String? summary,
    DateTime? completedAt,
    int? studentRating,
    int? mentorRating,
  }) {
    return MentorshipSession(
      id: id ?? this.id,
      mentorshipId: mentorshipId ?? this.mentorshipId,
      mentorId: mentorId ?? this.mentorId,
      studentId: studentId ?? this.studentId,
      scheduledAt: scheduledAt ?? this.scheduledAt,
      durationMinutes: durationMinutes ?? this.durationMinutes,
      status: status ?? this.status,
      goal: goal ?? this.goal,
      challenges: challenges ?? this.challenges,
      questions: questions ?? this.questions,
      sharedNotes: sharedNotes ?? this.sharedNotes,
      resourceUrls: resourceUrls ?? this.resourceUrls,
      summary: summary ?? this.summary,
      completedAt: completedAt ?? this.completedAt,
      studentRating: studentRating ?? this.studentRating,
      mentorRating: mentorRating ?? this.mentorRating,
      createdAt: createdAt,
      updatedAt: DateTime.now(),
    );
  }

  // Helper getters
  bool get isScheduled => status == 'scheduled';
  bool get isInProgress => status == 'in_progress';
  bool get isCompleted => status == 'completed';
  bool get isCancelled => status == 'cancelled';
  bool get isPast => DateTime.now().isAfter(scheduledAt.add(Duration(minutes: durationMinutes)));
  bool get isToday {
    final now = DateTime.now();
    return scheduledAt.year == now.year &&
           scheduledAt.month == now.month &&
           scheduledAt.day == now.day;
  }
}
