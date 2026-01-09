import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:intl/intl.dart';
import '../../models/mentorship_session.dart';
import '../../screens/mentorship/session_room_screen.dart';
import '../../screens/mentorship/session_details_screen.dart';
import '../../screens/mentorship/session_approval_screen.dart';
import '../../screens/mentorship/student_mentorships_screen.dart';
import '../../screens/mentorship/mentor_dashboard_screen.dart';

class MentorshipSessionsWidget extends StatelessWidget {
  const MentorshipSessionsWidget({Key? key}) : super(key: key);

  @override
  Widget build(BuildContext context) {
    final currentUser = FirebaseAuth.instance.currentUser;
    if (currentUser == null) return const SizedBox.shrink();

    return StreamBuilder<DocumentSnapshot>(
      stream: FirebaseFirestore.instance
          .collection('users')
          .doc(currentUser.uid)
          .snapshots(),
      builder: (context, userSnapshot) {
        if (!userSnapshot.hasData) return const SizedBox.shrink();
        
        final userData = userSnapshot.data!.data() as Map<String, dynamic>?;
        final userRole = userData?['role'] ?? 'student';
        final isMentor = userRole == 'mentor';

        return StreamBuilder<QuerySnapshot>(
          stream: FirebaseFirestore.instance
              .collection('mentorshipSessions')
              .where(isMentor ? 'mentorId' : 'studentId', isEqualTo: currentUser.uid)
              .orderBy('scheduledAt', descending: true) // CHANGED: Get newest first to catch pending_approval
              .limit(20) // INCREASED: To ensure we get pending sessions
              .snapshots(),
          builder: (context, snapshot) {
            if (snapshot.connectionState == ConnectionState.waiting) {
              return const SizedBox.shrink();
            }

            if (!snapshot.hasData || snapshot.data!.docs.isEmpty) {
              // Hide section entirely when no sessions
              return const SizedBox.shrink();
            }

            // DEBUG: Log what we received
            debugPrint('[MentorshipWidget] User role: $userRole, isMentor: $isMentor');
            debugPrint('[MentorshipWidget] Total docs received: ${snapshot.data!.docs.length}');
            for (final doc in snapshot.data!.docs) {
              final d = doc.data() as Map<String, dynamic>;
              debugPrint('[MentorshipWidget] Session ${doc.id}: status=${d['status']}, mentorId=${d['mentorId']}, studentId=${d['studentId']}');
            }

            // Filter out completed and cancelled sessions on client side
            final now = DateTime.now();
            final activeSessions = snapshot.data!.docs.where((doc) {
              final data = doc.data() as Map<String, dynamic>;
              final status = data['status'] ?? '';
              
              // DEBUG: Log each session being evaluated
              debugPrint('[MentorshipWidget] Evaluating session ${doc.id}: status=$status');
              
              // Exclude completed and cancelled
              if (status == 'completed' || status == 'cancelled') {
                debugPrint('[MentorshipWidget] Excluding ${doc.id}: completed/cancelled');
                return false;
              }
              
              // ALWAYS include pending_approval sessions (mentors need to review them)
              if (status == 'pending_approval') {
                debugPrint('[MentorshipWidget] Including ${doc.id}: pending_approval');
                return true;
              }
              
              // For scheduled/in_progress sessions, check if session time hasn't passed
              final scheduledAt = (data['scheduledAt'] as Timestamp).toDate();
              final durationMinutes = data['durationMinutes'] ?? 60;
              final sessionEndTime = scheduledAt.add(Duration(minutes: durationMinutes));
              
              final include = now.isBefore(sessionEndTime);
              debugPrint('[MentorshipWidget] Session ${doc.id}: scheduledAt=$scheduledAt, endTime=$sessionEndTime, include=$include');
              return include;
            }).toList();

            debugPrint('[MentorshipWidget] Active sessions after filter: ${activeSessions.length}');

            if (activeSessions.isEmpty) {
              // Hide section entirely when no active sessions
              debugPrint('[MentorshipWidget] No active sessions, hiding widget');
              return const SizedBox.shrink();
            }
            
            return Container(
              margin: const EdgeInsets.symmetric(vertical: 12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // Header
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.all(8),
                              decoration: BoxDecoration(
                                color: Theme.of(context).colorScheme.primary.withAlpha(25),
                                borderRadius: BorderRadius.circular(10),
                              ),
                              child: Icon(
                                Icons.calendar_today,
                                color: Theme.of(context).colorScheme.primary,
                                size: 20,
                              ),
                            ),
                            const SizedBox(width: 12),
                            const Text(
                              'Upcoming Sessions',
                              style: TextStyle(
                                fontSize: 18,
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                          ],
                        ),
                        TextButton(
                          onPressed: () {
                            Navigator.push(
                              context,
                              MaterialPageRoute(
                                builder: (_) => isMentor 
                                  ? const MentorDashboardScreen()
                                  : const StudentMentorshipsScreen(),
                              ),
                            );
                          },
                          child: Text(
                            'View All',
                            style: TextStyle(
                              color: Theme.of(context).colorScheme.primary,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 12),
                  
                  // Horizontal scrollable sessions
                  SizedBox(
                    height: 210, // Increased from 200 to fix overflow
                    child: ListView.builder(
                      scrollDirection: Axis.horizontal,
                      padding: const EdgeInsets.symmetric(horizontal: 16),
                      itemCount: activeSessions.length,
                      itemBuilder: (context, index) {
                        final doc = activeSessions[index];
                        final data = doc.data() as Map<String, dynamic>;
                        final isMentorView = isMentor;
                        
                        // For mentor view, fetch student name
                        if (isMentorView) {
                          final studentId = data['studentId'] as String?;
                          
                          return FutureBuilder<DocumentSnapshot>(
                            future: studentId != null 
                                ? FirebaseFirestore.instance.collection('users').doc(studentId).get()
                                : null,
                            builder: (context, snapshot) {
                              // While loading, show a shimmer placeholder
                              if (snapshot.connectionState == ConnectionState.waiting) {
                                // Show card with loading shimmer for name
                                final updatedData = Map<String, dynamic>.from(data);
                                updatedData['studentName'] = '...'; // Brief loading indicator
                                updatedData['_isLoading'] = true;
                                return _buildSessionCard(context, doc, updatedData, isMentor);
                              }
                              
                              String studentName = data['studentName'] ?? 'Student';
                              
                              if (snapshot.hasData && snapshot.data!.exists) {
                                final userData = snapshot.data!.data() as Map<String, dynamic>?;
                                
                                // Try multiple possible field names
                                studentName = userData?['name'] ?? 
                                             userData?['displayName'] ?? 
                                             userData?['fullName'] ?? 
                                             userData?['userName'] ??
                                             userData?['full_name'] ??
                                             studentName;
                              }
                              
                              // Update data with fetched name
                              final updatedData = Map<String, dynamic>.from(data);
                              updatedData['studentName'] = studentName;
                              return _buildSessionCard(context, doc, updatedData, isMentor);
                            },
                          );
                        }
                        
                        return _buildSessionCard(context, doc, data, isMentor);
                      },
                    ),
                  ),
                ],
              ),
            );
          },
        );
      },
    );
  }

  Widget _buildSessionCard(BuildContext context, DocumentSnapshot doc, Map<String, dynamic> data, bool isMentor) {
    final scheduledAt = (data['scheduledAt'] as Timestamp).toDate();
    final goal = data['goal'] ?? 'Session';
    final otherUserName = isMentor 
        ? (data['studentName'] ?? 'Student')
        : (data['mentorName'] ?? 'Mentor');
    final status = data['status'] ?? 'scheduled';
    final durationMinutes = data['durationMinutes'] ?? 60;
    final mentorshipId = data['mentorshipId'] ?? '';

    // Check if session is happening now
    final now = DateTime.now();
    final sessionEndTime = scheduledAt.add(Duration(minutes: durationMinutes));
    final isHappeningNow = now.isAfter(scheduledAt) && now.isBefore(sessionEndTime);
    final isUpcoming = now.isBefore(scheduledAt);

    Color statusColor = isHappeningNow ? Colors.green : Theme.of(context).colorScheme.primary;
    String statusText = isHappeningNow ? 'IN PROGRESS' : 'SCHEDULED';
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Container(
      width: 280,
      margin: const EdgeInsets.only(right: 12),
      child: Card(
        elevation: isDark ? 4 : 3,
        shadowColor: statusColor.withAlpha(isDark ? 60 : 40),
        color: isDark ? const Color(0xFF2A2A40) : Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        child: InkWell(
          onTap: () async {
            // Debug logging
            print('🔍 Card tapped - Status: "$status", isMentor: $isMentor, sessionId: ${doc.id}');
            print('🔍 Checking condition: status == "pending_approval" && isMentor');
            print('🔍 Result: ${status == 'pending_approval'} && $isMentor = ${status == 'pending_approval' && isMentor}');
            
            // For pending approval - navigate to SessionApprovalScreen (mentor view)
            if (status == 'pending_approval' && isMentor) {
              print('✅ Navigating to SessionApprovalScreen (Review Page)');
              
              // Fetch actual student name from Firestore
              String studentName = otherUserName;
              try {
                final studentId = data['studentId'];
                if (studentId != null) {
                  final userDoc = await FirebaseFirestore.instance
                      .collection('users')
                      .doc(studentId)
                      .get();
                  if (userDoc.exists) {
                    studentName = userDoc.data()?['name'] ?? otherUserName;
                  }
                }
              } catch (e) {
                print('Error fetching student name: $e');
              }
              
              if (!context.mounted) return;
              
              Navigator.push(
                context,
                MaterialPageRoute(
                  builder: (_) => SessionApprovalScreen(
                    session: MentorshipSession(
                      id: doc.id,
                      mentorshipId: mentorshipId,
                      mentorId: data['mentorId'] ?? '',
                      studentId: data['studentId'] ?? '',
                      scheduledAt: scheduledAt,
                      durationMinutes: durationMinutes,
                      status: status,
                      goal: goal,
                      agenda: data['agenda'] ?? '',
                      learningObjectives: List<String>.from(data['learningObjectives'] ?? []),
                      challenges: data['challenges'] ?? '',
                      questions: List<String>.from(data['questions'] ?? []),
                      sharedNotes: data['sharedNotes'] ?? '',
                      resourceUrls: List<String>.from(data['resourceUrls'] ?? []),
                      summary: data['summary'] ?? '',
                      completedAt: data['completedAt'] != null 
                          ? (data['completedAt'] as Timestamp).toDate() 
                          : null,
                      createdAt: (data['createdAt'] as Timestamp).toDate(),
                      updatedAt: (data['updatedAt'] as Timestamp).toDate(),
                      mentorComment: data['mentorComment'] ?? '',
                      requestChangesReason: data['requestChangesReason'],
                      reviewedAt: data['reviewedAt'] != null 
                          ? (data['reviewedAt'] as Timestamp).toDate() 
                          : null,
                      reviewedBy: data['reviewedBy'],
                      requiresStudentResponse: data['requiresStudentResponse'] ?? false,
                    ),
                    studentName: studentName, // Use fetched name
                  ),
                ),
              );
            } else {
              print('❌ Navigating to SessionRoomScreen (Normal Flow)');
              // For all other sessions - navigate to SessionRoomScreen
              Navigator.push(
                context,
                MaterialPageRoute(
                  builder: (_) => SessionRoomScreen(
                    sessionId: doc.id,
                    mentorshipId: mentorshipId,
                    isMentor: isMentor,
                  ),
                ),
              );
            }
          },
          borderRadius: BorderRadius.circular(16),
          child: Padding(
            padding: const EdgeInsets.all(14), // Reduced from 16
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Status badge and date
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                      decoration: BoxDecoration(
                        color: statusColor,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Text(
                        statusText,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 10,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ),
                    Text(
                      DateFormat('MMM dd').format(scheduledAt),
                      style: TextStyle(
                        color: Colors.grey[600],
                        fontSize: 12,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10), // Reduced from 12
                
                // Session goal
                Text(
                  goal,
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.bold,
                  ),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                ),
                const SizedBox(height: 6), // Reduced from 8
                
                // Other user name
                Row(
                  children: [
                    Icon(Icons.person, size: 16, color: Colors.grey[600]),
                    const SizedBox(width: 4),
                    Flexible(
                      child: Text(
                        otherUserName,
                        style: TextStyle(
                          color: Colors.grey[600],
                          fontSize: 13,
                        ),
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 6), // Reduced from 8
                
                // Time
                Row(
                  children: [
                    Icon(Icons.access_time, size: 16, color: Colors.grey[600]),
                    const SizedBox(width: 4),
                    Text(
                      DateFormat('HH:mm').format(scheduledAt),
                      style: TextStyle(
                        color: Colors.grey[600],
                        fontSize: 13,
                      ),
                    ),
                    const SizedBox(width: 8),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                      decoration: BoxDecoration(
                        color: Colors.grey[200],
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Text(
                        '$durationMinutes min',
                        style: TextStyle(
                          color: Colors.grey[700],
                          fontSize: 11,
                        ),
                      ),
                    ),
                  ],
                ),
                const Spacer(),
                
                // Action button - changes based on status and user role
                SizedBox(
                  width: double.infinity,
                  child: () {
                    // For pending approval sessions - show Review button (mentor only)
                    if (status == 'pending_approval' && isMentor) {
                      return ElevatedButton.icon(
                        onPressed: () async {
                          // Fetch actual student name from Firestore
                          String studentName = otherUserName;
                          try {
                            final studentId = data['studentId'];
                            if (studentId != null) {
                              final userDoc = await FirebaseFirestore.instance
                                  .collection('users')
                                  .doc(studentId)
                                  .get();
                              if (userDoc.exists) {
                                studentName = userDoc.data()?['name'] ?? otherUserName;
                              }
                            }
                          } catch (e) {
                            print('Error fetching student name: $e');
                          }
                          
                          if (!context.mounted) return;
                          
                          Navigator.push(
                            context,
                            MaterialPageRoute(
                              builder: (_) => SessionApprovalScreen(
                                session: MentorshipSession(
                                  id: doc.id,
                                  mentorshipId: mentorshipId,
                                  mentorId: data['mentorId'] ?? '',
                                  studentId: data['studentId'] ?? '',
                                  scheduledAt: scheduledAt,
                                  durationMinutes: durationMinutes,
                                  status: status,
                                  goal: goal,
                                  agenda: data['agenda'] ?? '',
                                  learningObjectives: List<String>.from(data['learningObjectives'] ?? []),
                                  challenges: data['challenges'] ?? '',
                                  questions: List<String>.from(data['questions'] ?? []),
                                  sharedNotes: data['sharedNotes'] ?? '',
                                  resourceUrls: List<String>.from(data['resourceUrls'] ?? []),
                                  summary: data['summary'] ?? '',
                                  completedAt: data['completedAt'] != null 
                                      ? (data['completedAt'] as Timestamp).toDate() 
                                      : null,
                                  createdAt: (data['createdAt'] as Timestamp).toDate(),
                                  updatedAt: (data['updatedAt'] as Timestamp).toDate(),
                                  mentorComment: data['mentorComment'] ?? '',
                                  requestChangesReason: data['requestChangesReason'],
                                  reviewedAt: data['reviewedAt'] != null 
                                      ? (data['reviewedAt'] as Timestamp).toDate() 
                                      : null,
                                  reviewedBy: data['reviewedBy'],
                                  requiresStudentResponse: data['requiresStudentResponse'] ?? false,
                                ),
                                studentName: studentName, // Use fetched name
                              ),
                            ),
                          );
                        },
                        style: ElevatedButton.styleFrom(
                          backgroundColor: Colors.orange,
                          foregroundColor: Colors.white,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(12),
                          ),
                          padding: const EdgeInsets.symmetric(vertical: 8),
                        ),
                        icon: const Icon(Icons.rate_review, size: 16),
                        label: const Text(
                          'Review',
                          style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                        ),
                      );
                    }
                    
                    // For sessions happening now - enable Join button
                    if (isHappeningNow) {
                      return ElevatedButton(
                        onPressed: () {
                          Navigator.push(
                            context,
                            MaterialPageRoute(
                              builder: (_) => SessionRoomScreen(
                                sessionId: doc.id,
                                mentorshipId: mentorshipId,
                                isMentor: isMentor,
                              ),
                            ),
                          );
                        },
                        style: ElevatedButton.styleFrom(
                          backgroundColor: Colors.green,
                          foregroundColor: Colors.white,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(12),
                          ),
                          padding: const EdgeInsets.symmetric(vertical: 8),
                        ),
                        child: const Text(
                          'Join Now',
                          style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                        ),
                      );
                    }
                    
                    // For upcoming sessions - disabled button
                    return ElevatedButton(
                      onPressed: null,
                      style: ElevatedButton.styleFrom(
                        backgroundColor: Colors.grey,
                        foregroundColor: Colors.white,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                        padding: const EdgeInsets.symmetric(vertical: 8),
                      ),
                      child: const Text(
                        'Upcoming',
                        style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                      ),
                    );
                  }(),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildEmptyState(BuildContext context, bool isMentor) {
    return Container(
      margin: const EdgeInsets.all(16),
      padding: const EdgeInsets.all(24),
      decoration: BoxDecoration(
        color: Colors.grey[100],
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        children: [
          Icon(Icons.calendar_today_outlined, size: 48, color: Colors.grey[400]),
          const SizedBox(height: 12),
          const Text(
            'No upcoming sessions',
            style: TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.w600,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            isMentor 
                ? 'Your scheduled sessions will appear here'
                : 'Book a session with your mentor to get started',
            style: TextStyle(color: Colors.grey[600], fontSize: 13),
            textAlign: TextAlign.center,
          ),
          if (!isMentor) ...[
            const SizedBox(height: 16),
            ElevatedButton(
              onPressed: () {
                Navigator.push(
                  context,
                  MaterialPageRoute(
                    builder: (_) => const StudentMentorshipsScreen(),
                  ),
                );
              },
              style: ElevatedButton.styleFrom(
                backgroundColor: Colors.deepPurple,
                foregroundColor: Colors.white,
              ),
              child: const Text('View Mentorships'),
            ),
          ],
        ],
      ),
    );
  }
}
