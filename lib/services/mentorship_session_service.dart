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
  Future<void> cancelSession(String sessionId, String cancelledBy, {String reason = ''}) async {
    await updateSession(sessionId, {
      'status': 'cancelled',
      'cancelledBy': cancelledBy,
      'cancelledAt': FieldValue.serverTimestamp(),
      'cancellationReason': reason,
    });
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

  // ==================== COLLABORATIVE EDITING ====================

  /// Update session agenda with collaboration tracking
  Future<void> updateAgenda({
    required String sessionId,
    required String agenda,
    required List<String> learningObjectives,
    required String updatedBy,
  }) async {
    try {
      await _sessionsCollection.doc(sessionId).update({
        'agenda': agenda,
        'learningObjectives': learningObjectives,
        'agendaLastUpdatedAt': FieldValue.serverTimestamp(),
        'agendaLastUpdatedBy': updatedBy,
      });
    } catch (e) {
      throw Exception('Failed to update agenda: $e');
    }
  }

  /// Update session notes with collaboration tracking
  Future<void> updateNotes({
    required String sessionId,
    required String notes,
    required String updatedBy,
  }) async {
    try {
      await _sessionsCollection.doc(sessionId).update({
        'sharedNotes': notes,
        'notesLastUpdatedAt': FieldValue.serverTimestamp(),
        'notesLastUpdatedBy': updatedBy,
      });
    } catch (e) {
      throw Exception('Failed to update notes: $e');
    }
  }

  // ==================== VOICE CALL MANAGEMENT ====================

  /// Start a voice call for a session
  Future<void> startCall({
    required String sessionId,
    required String callId,
    required String startedBy,
  }) async {
    try {
      await _sessionsCollection.doc(sessionId).update({
        'callId': callId,
        'callStartedAt': FieldValue.serverTimestamp(),
        'callStartedBy': startedBy,
        'status': 'in_progress',
      });
    } catch (e) {
      throw Exception('Failed to start call: $e');
    }
  }

  /// End a voice call and record duration
  Future<void> endCall(String sessionId) async {
    try {
      final session = await getSession(sessionId);
      if (session?.callStartedAt == null) {
        throw Exception('No active call found');
      }

      final duration = DateTime.now().difference(session!.callStartedAt!).inSeconds;

      await _sessionsCollection.doc(sessionId).update({
        'callEndedAt': FieldValue.serverTimestamp(),
        'callDurationSeconds': duration,
      });
    } catch (e) {
      throw Exception('Failed to end call: $e');
    }
  }

  // ==================== SESSION APPROVAL WORKFLOW ====================

  /// Get pending sessions for a mentor to review
  Stream<List<MentorshipSession>> getPendingSessions(String mentorId) {
    return _sessionsCollection
        .where('mentorId', isEqualTo: mentorId)
        .where('status', isEqualTo: 'pending_approval')
        .orderBy('createdAt', descending: true)
        .snapshots()
        .map((snapshot) => snapshot.docs
            .map((doc) => MentorshipSession.fromFirestore(doc))
            .toList());
  }

  /// Approve a session request
  Future<void> approveSession({
    required String sessionId,
    required String mentorId,
    String? mentorComment,
  }) async {
    try {
      await _sessionsCollection.doc(sessionId).update({
        'status': 'scheduled',
        'reviewedAt': FieldValue.serverTimestamp(),
        'reviewedBy': mentorId,
        'mentorComment': mentorComment ?? '',
        'requiresStudentResponse': false,
      });
    } catch (e) {
      throw Exception('Failed to approve session: $e');
    }
  }

  /// Decline a session request
  Future<void> declineSession({
    required String sessionId,
    required String mentorId,
    required String reason,
  }) async {
    try {
      await _sessionsCollection.doc(sessionId).update({
        'status': 'cancelled',
        'reviewedAt': FieldValue.serverTimestamp(),
        'reviewedBy': mentorId,
        'requestChangesReason': reason,
        'requiresStudentResponse': false,
      });
    } catch (e) {
      throw Exception('Failed to decline session: $e');
    }
  }

  /// Request changes to a session (time, agenda, etc.)
  Future<void> requestSessionChanges({
    required String sessionId,
    required String mentorId,
    required String changeReason,
    String? suggestions,
  }) async {
    try {
      final comment = suggestions != null 
          ? '$changeReason\n\nSuggestions: $suggestions'
          : changeReason;
      
      await _sessionsCollection.doc(sessionId).update({
        'status': 'changes_requested',
        'reviewedAt': FieldValue.serverTimestamp(),
        'reviewedBy': mentorId,
        'requestChangesReason': changeReason,
        'mentorComment': comment,
        'requiresStudentResponse': true,
      });
    } catch (e) {
      throw Exception('Failed to request changes: $e');
    }
  }

  /// Update session after student responds to change request
  Future<void> updateSessionAfterChanges({
    required String sessionId,
    required DateTime newScheduledAt,
    String? updatedAgenda,
    List<String>? updatedObjectives,
  }) async {
    try {
      final Map<String, dynamic> updates = {
        'scheduledAt': Timestamp.fromDate(newScheduledAt),
        'status': 'pending_approval', // Back to pending for re-review
        'requiresStudentResponse': false,
      };

      if (updatedAgenda != null) {
        updates['agenda'] = updatedAgenda;
      }
      if (updatedObjectives != null) {
        updates['learningObjectives'] = updatedObjectives;
      }

      await _sessionsCollection.doc(sessionId).update(updates);
    } catch (e) {
      throw Exception('Failed to update session: $e');
    }
  }
}
