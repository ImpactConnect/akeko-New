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
                                fontSize: 16, // Slightly smaller to match other headers
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                            const SizedBox(width: 8),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                              decoration: BoxDecoration(
                                color: Theme.of(context).colorScheme.primary,
                                borderRadius: BorderRadius.circular(12),
                              ),
                              child: Text(
                                '${activeSessions.length}',
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 12,
                                  fontWeight: FontWeight.bold,
                                ),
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
                  
                  // Single Session Card
                  if (activeSessions.isNotEmpty) ...[
                     Builder(
                       builder: (context) {
                         // Build the single most relevant session (first one due to sorting/filtering)
                         final doc = activeSessions.first;
                         final data = doc.data() as Map<String, dynamic>;
                         // Fetch info logic... (simplified here for single card)
                         
                         // For student view, fetch mentor name
                         if (!isMentor) {
                            final mentorId = data['mentorId'] as String?;
                             return FutureBuilder<DocumentSnapshot>(
                              future: mentorId != null 
                                  ? FirebaseFirestore.instance.collection('users').doc(mentorId).get()
                                  : null,
                              builder: (context, snapshot) {
                                String mentorName = data['mentorName'] ?? 'Mentor';
                                if (snapshot.hasData && snapshot.data!.exists) {
                                  final userData = snapshot.data!.data() as Map<String, dynamic>?;
                                  mentorName = userData?['name'] ?? userData?['displayName'] ?? mentorName;
                                }
                                final updatedData = Map<String, dynamic>.from(data);
                                updatedData['mentorName'] = mentorName;
                                return _buildSingleSessionCard(context, doc, updatedData, isMentor);
                              },
                             );
                         } 

                         if (isMentor) {
                            final studentId = data['studentId'] as String?;
                             return FutureBuilder<DocumentSnapshot>(
                              future: studentId != null 
                                  ? FirebaseFirestore.instance.collection('users').doc(studentId).get()
                                  : null,
                              builder: (context, snapshot) {
                                String studentName = data['studentName'] ?? 'Student';
                                if (snapshot.hasData && snapshot.data!.exists) {
                                  final userData = snapshot.data!.data() as Map<String, dynamic>?;
                                  studentName = userData?['name'] ?? userData?['displayName'] ?? studentName;
                                }
                                final updatedData = Map<String, dynamic>.from(data);
                                updatedData['studentName'] = studentName;
                                return _buildSingleSessionCard(context, doc, updatedData, isMentor);
                              },
                             );
                         } 
                         return _buildSingleSessionCard(context, doc, data, isMentor);
                       }
                     ),
                  ] else 
                    const SizedBox(height: 100, child: Center(child: Text('No upcoming sessions'))),
                ],
              ),
            );
          },
        );
      },
    );
  }

  Widget _buildSingleSessionCard(BuildContext context, DocumentSnapshot doc, Map<String, dynamic> data, bool isMentor) {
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

    Color statusColor = isHappeningNow ? Colors.green : Theme.of(context).colorScheme.primary;
    String statusText = isHappeningNow ? 'IN PROGRESS' : 'SCHEDULED';
    if (status == 'pending_approval') {
      statusColor = Colors.orange;
      statusText = 'PENDING APPROVAL';
    }
    
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Container(
      width: double.infinity,
      margin: const EdgeInsets.symmetric(horizontal: 16),
      child: Card(
        elevation: isDark ? 2 : 1,
        shadowColor: statusColor.withOpacity(0.2),
        color: isDark ? const Color(0xFF2A2A40) : Colors.white,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: isDark ? BorderSide.none : BorderSide(color: Colors.grey.shade200),
        ),
        child: InkWell(
          onTap: () {
             // Navigation logic reused
             _navigateToSession(context, doc, data, isMentor, otherUserName);
          },
          borderRadius: BorderRadius.circular(16),
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Top Row: Status & Time
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                      decoration: BoxDecoration(
                        color: statusColor.withOpacity(0.1),
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Text(
                        statusText,
                        style: TextStyle(
                          color: statusColor,
                          fontSize: 11,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ),
                    const Spacer(),
                    Icon(Icons.access_time_rounded, size: 14, color: Colors.grey[600]),
                    const SizedBox(width: 4),
                    Text(
                      '${DateFormat('MMM dd, HH:mm').format(scheduledAt)} • ${durationMinutes}min',
                      style: TextStyle(
                        color: Colors.grey[600],
                        fontSize: 12,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                  ],
                ),
                
                const SizedBox(height: 12),
                
                // Goal
                Text(
                  goal,
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.bold,
                    color: isDark ? Colors.white : Colors.black87,
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                
                const SizedBox(height: 8),
                
                // User & Action Layout
                Row(
                  children: [
                    // Avatar/User info
                    CircleAvatar(
                      radius: 12,
                      backgroundColor: Colors.grey[300],
                      child: Text(otherUserName.substring(0, 1).toUpperCase(), style: const TextStyle(fontSize: 10, color: Colors.black)),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        otherUserName,
                        style: TextStyle(
                          color: Colors.grey[600],
                          fontSize: 13,
                          fontWeight: FontWeight.w500
                        ),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                    
                    // Action Button (Join/Review)
                    if (status == 'pending_approval' && isMentor)
                       _buildActionButton(context, 'Review', Colors.orange, () => _navigateToSession(context, doc, data, isMentor, otherUserName))
                    else if (isHappeningNow || status == 'scheduled') // Allow joining if scheduled (approved)
                       _buildActionButton(context, 'Join Session', Colors.green, () => _navigateToSession(context, doc, data, isMentor, otherUserName))
                    else
                       // Minimal 'View' icon for upcoming
                       Container(
                         padding: const EdgeInsets.all(6),
                         decoration: BoxDecoration(
                           color: Colors.grey.withOpacity(0.1),
                           shape: BoxShape.circle,
                         ),
                         child: const Icon(Icons.arrow_forward, size: 16, color: Colors.grey),
                       ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildActionButton(BuildContext context, String label, Color color, VoidCallback onTap) {
    return SizedBox(
      height: 32,
      child: ElevatedButton(
        onPressed: onTap,
        style: ElevatedButton.styleFrom(
          backgroundColor: color,
          foregroundColor: Colors.white,
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 0),
          elevation: 0,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
        ),
        child: Text(label, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
      ),
    );
  }

  void _navigateToSession(BuildContext context, DocumentSnapshot doc, Map<String, dynamic> data, bool isMentor, String otherUserName) async {
      // Re-implement or reuse navigation logic
      // For brevity, I'll copy the logic from the previous _buildSessionCard onTap, simplified
      final status = data['status'];
       if (status == 'pending_approval' && isMentor) {
           // ... logic for approval screen ...
            // Simply push to approval screen, assumign we can fetch student name or pass it
              Navigator.push(context, MaterialPageRoute(builder: (_) => SessionApprovalScreen(
                session: MentorshipSession.fromFirestore(doc),
                studentName: otherUserName,
              )));
       } else {
             Navigator.push(context, MaterialPageRoute(builder: (_) => SessionRoomScreen(
                sessionId: doc.id,
                mentorshipId: data['mentorshipId'] ?? '',
                isMentor: isMentor,
             )));
       }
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
