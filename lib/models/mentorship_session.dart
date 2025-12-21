import 'package:cloud_firestore/cloud_firestore.dart';

class MentorshipSession {
  final String id;
  final String mentorshipId;
  final String mentorId;
  final String studentId;
  final DateTime scheduledAt;
  final int durationMinutes; // 30, 60, 90, 120
  final String status; // 'scheduled', 'in_progress', 'completed', 'cancelled'
  
  // Pre-session preparation
  final String goal;
  final String challenges;
  final List<String> questions;
  
  // During session
  final String sharedNotes;
  final List<String> resourceUrls;
  
  // Post-session
  final String summary;
  final DateTime? completedAt;
  final int? studentRating; // 1-5
  final int? mentorRating; // 1-5
  final DateTime createdAt;
  final DateTime updatedAt;

  MentorshipSession({
    required this.id,
    required this.mentorshipId,
    required this.mentorId,
    required this.studentId,
    required this.scheduledAt,
    this.durationMinutes = 60,
    this.status = 'scheduled',
    this.goal = '',
    this.challenges = '',
    this.questions = const [],
    this.sharedNotes = '',
    this.resourceUrls = const [],
    this.summary = '',
    this.completedAt,
    this.studentRating,
    this.mentorRating,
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
      challenges: data['challenges'] ?? '',
      questions: List<String>.from(data['questions'] ?? []),
      sharedNotes: data['sharedNotes'] ?? '',
      resourceUrls: List<String>.from(data['resourceUrls'] ?? []),
      summary: data['summary'] ?? '',
      completedAt: data['completedAt'] != null 
          ? (data['completedAt'] as Timestamp).toDate() 
          : null,
      studentRating: data['studentRating'],
      mentorRating: data['mentorRating'],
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
      'challenges': challenges,
      'questions': questions,
      'sharedNotes': sharedNotes,
      'resourceUrls': resourceUrls,
      'summary': summary,
      'completedAt': completedAt != null ? Timestamp.fromDate(completedAt!) : null,
      'studentRating': studentRating,
      'mentorRating': mentorRating,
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
