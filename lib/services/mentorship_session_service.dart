import 'package:cloud_firestore/cloud_firestore.dart';
import '../models/mentorship_session.dart';
import '../models/action_item.dart';

class MentorshipSessionService {
  final FirebaseFirestore _firestore = FirebaseFirestore.instance;

  // Collection references
  CollectionReference get _sessionsCollection => _firestore.collection('mentorshipSessions');
  CollectionReference get _actionItemsCollection => _firestore.collection('actionItems');

  // ==================== SESSION MANAGEMENT ====================

  /// Create a new mentorship session
  Future<String> createSession({
    required String mentorshipId,
    required String mentorId,
    required String studentId,
    required DateTime scheduledAt,
    required int durationMinutes,
    required String goal,
    required String challenges,
    required List<String> questions,
  }) async {
    try {
      final session = MentorshipSession(
        id: '', // Will be set by Firestore
        mentorshipId: mentorshipId,
        mentorId: mentorId,
        studentId: studentId,
        scheduledAt: scheduledAt,
        durationMinutes: durationMinutes,
        goal: goal,
        challenges: challenges,
        questions: questions,
      );

      final docRef = await _sessionsCollection.add(session.toFirestore());
      return docRef.id;
    } catch (e) {
      throw Exception('Failed to create session: $e');
    }
  }

  /// Get a specific session
  Future<MentorshipSession?> getSession(String sessionId) async {
    try {
      final doc = await _sessionsCollection.doc(sessionId).get();
      if (!doc.exists) return null;
      return MentorshipSession.fromFirestore(doc);
    } catch (e) {
      throw Exception('Failed to get session: $e');
    }
  }

  /// Get upcoming sessions for a user (mentor or student)
  Stream<List<MentorshipSession>> getUpcomingSessions({
    String? mentorId,
    String? studentId,
  }) {
    try {
      Query query = _sessionsCollection
          .where('status', isEqualTo: 'scheduled')
          .where('scheduledAt', isGreaterThanOrEqualTo: Timestamp.now())
          .orderBy('scheduledAt', descending: false);

      if (mentorId != null) {
        query = query.where('mentorId', isEqualTo: mentorId);
      } else if (studentId != null) {
        query = query.where('studentId', isEqualTo: studentId);
      }

      return query.snapshots().map((snapshot) =>
          snapshot.docs.map((doc) => MentorshipSession.fromFirestore(doc)).toList());
    } catch (e) {
      throw Exception('Failed to get upcoming sessions: $e');
    }
  }

  /// Get past sessions for a user
  Stream<List<MentorshipSession>> getPastSessions({
    String? mentorId,
    String? studentId,
    int limit = 20,
  }) {
    try {
      Query query = _sessionsCollection
          .where('status', whereIn: ['completed', 'cancelled'])
          .orderBy('scheduledAt', descending: true)
          .limit(limit);

      if (mentorId != null) {
        query = query.where('mentorId', isEqualTo: mentorId);
      } else if (studentId != null) {
        query = query.where('studentId', isEqualTo: studentId);
      }

      return query.snapshots().map((snapshot) =>
          snapshot.docs.map((doc) => MentorshipSession.fromFirestore(doc)).toList());
    } catch (e) {
      throw Exception('Failed to get past sessions: $e');
    }
  }

  /// Get all sessions for a mentorship relationship
  Stream<List<MentorshipSession>> getSessionsForMentorship(String mentorshipId) {
    try {
      return _sessionsCollection
          .where('mentorshipId', isEqualTo: mentorshipId)
          .orderBy('scheduledAt', descending: true)
          .snapshots()
          .map((snapshot) =>
              snapshot.docs.map((doc) => MentorshipSession.fromFirestore(doc)).toList());
    } catch (e) {
      throw Exception('Failed to get mentorship sessions: $e');
    }
  }

  /// Update session
  Future<void> updateSession(String sessionId, Map<String, dynamic> updates) async {
    try {
      await _sessionsCollection.doc(sessionId).update({
        ...updates,
        'updatedAt': Timestamp.now(),
      });
    } catch (e) {
      throw Exception('Failed to update session: $e');
    }
  }

  /// Update session notes
  Future<void> updateSessionNotes(String sessionId, String notes) async {
    await updateSession(sessionId, {'sharedNotes': notes});
  }

  /// Add resource URL
  Future<void> addResource(String sessionId, String resourceUrl) async {
    try {
      await _sessionsCollection.doc(sessionId).update({
        'resourceUrls': FieldValue.arrayUnion([resourceUrl]),
        'updatedAt': Timestamp.now(),
      });
    } catch (e) {
      throw Exception('Failed to add resource: $e');
    }
  }

  /// Mark session as in progress
  Future<void> startSession(String sessionId) async {
    await updateSession(sessionId, {'status': 'in_progress'});
  }

  /// Complete session with summary and rating
  Future<void> completeSession(
    String sessionId, {
    required String summary,
    int? studentRating,
    int? mentorRating,
  }) async {
    await updateSession(sessionId, {
      'status': 'completed',
      'summary': summary,
      'completedAt': Timestamp.now(),
      if (studentRating != null) 'studentRating': studentRating,
      if (mentorRating != null) 'mentorRating': mentorRating,
    });
  }

  /// Cancel session
  Future<void> cancelSession(String sessionId) async {
    await updateSession(sessionId, {'status': 'cancelled'});
  }

  /// Reschedule session
  Future<void> rescheduleSession(String sessionId, DateTime newTime) async {
    await updateSession(sessionId, {
      'scheduledAt': Timestamp.fromDate(newTime),
      'status': 'scheduled',
    });
  }

  // ==================== ACTION ITEMS ====================

  /// Create action item
  Future<String> createActionItem({
    required String sessionId,
    required String title,
    String description = '',
    DateTime? dueDate,
    required String assignedTo,
    required String createdBy,
  }) async {
    try {
      final actionItem = ActionItem(
        id: '',
        sessionId: sessionId,
        title: title,
        description: description,
        dueDate: dueDate,
        assignedTo: assignedTo,
        createdBy: createdBy,
      );

      final docRef = await _actionItemsCollection.add(actionItem.toFirestore());
      return docRef.id;
    } catch (e) {
      throw Exception('Failed to create action item: $e');
    }
  }

  /// Get action items for a session
  Stream<List<ActionItem>> getSessionActionItems(String sessionId) {
    try {
      return _actionItemsCollection
          .where('sessionId', isEqualTo: sessionId)
          .orderBy('createdAt', descending: false)
          .snapshots()
          .map((snapshot) =>
              snapshot.docs.map((doc) => ActionItem.fromFirestore(doc)).toList());
    } catch (e) {
      throw Exception('Failed to get action items: $e');
    }
  }

  /// Get all action items for a user
  Stream<List<ActionItem>> getUserActionItems(String userId, {bool completedOnly = false}) {
    try {
      Query query = _actionItemsCollection.where('assignedTo', isEqualTo: userId);
      
      if (completedOnly) {
        query = query.where('isCompleted', isEqualTo: false);
      }
      
      query = query.orderBy('dueDate', descending: false);

      return query.snapshots().map((snapshot) =>
          snapshot.docs.map((doc) => ActionItem.fromFirestore(doc)).toList());
    } catch (e) {
      throw Exception('Failed to get user action items: $e');
    }
  }

  /// Update action item
  Future<void> updateActionItem(String itemId, Map<String, dynamic> updates) async {
    try {
      await _actionItemsCollection.doc(itemId).update(updates);
    } catch (e) {
      throw Exception('Failed to update action item: $e');
    }
  }

  /// Toggle action item completion
  Future<void> toggleActionItem(String itemId, bool isCompleted) async {
    await updateActionItem(itemId, {
      'isCompleted': isCompleted,
      'completedAt': isCompleted ? Timestamp.now() : null,
    });
  }

  /// Delete action item
  Future<void> deleteActionItem(String itemId) async {
    try {
      await _actionItemsCollection.doc(itemId).delete();
    } catch (e) {
      throw Exception('Failed to delete action item: $e');
    }
  }

  // ==================== STATISTICS ====================

  /// Get session statistics for a mentorship
  Future<Map<String, int>> getMentorshipStats(String mentorshipId) async {
    try {
      final snapshot = await _sessionsCollection
          .where('mentorshipId', isEqualTo: mentorshipId)
          .get();

      int total = snapshot.docs.length;
      int completed = 0;
      int cancelled = 0;
      int upcoming = 0;

      for (var doc in snapshot.docs) {
        final status = doc.get('status') as String;
        if (status == 'completed') completed++;
        else if (status == 'cancelled') cancelled++;
        else if (status == 'scheduled') upcoming++;
      }

      return {
        'total': total,
        'completed': completed,
        'cancelled': cancelled,
        'upcoming': upcoming,
      };
    } catch (e) {
      throw Exception('Failed to get mentorship stats: $e');
    }
  }
}


