import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'mentorship_chat_screen.dart';
import 'session_room_screen.dart';

class MentorDashboardScreen extends StatefulWidget {
  const MentorDashboardScreen({Key? key}) : super(key: key);

  @override
  State<MentorDashboardScreen> createState() => _MentorDashboardScreenState();
}

class _MentorDashboardScreenState extends State<MentorDashboardScreen> with SingleTickerProviderStateMixin {
  late TabController _tabController;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 4, vsync: this);
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Mentor Dashboard'),
        backgroundColor: Colors.deepPurple,
        foregroundColor: Colors.white,
        bottom: TabBar(
          controller: _tabController,
          indicatorColor: Colors.white,
          labelColor: Colors.white,
          unselectedLabelColor: Colors.white70,
          isScrollable: true,
          tabs: const [
            Tab(text: 'Overview'),
            Tab(text: 'Requests'),
            Tab(text: 'Sessions'),
            Tab(text: 'Mentees'),
          ],
        ),
      ),
      body: TabBarView(
        controller: _tabController,
        children: [
          _OverviewTab(),
          _RequestsTab(),
          _SessionsTab(),
          _MenteesTab(),
        ],
      ),
    );
  }
}

class _OverviewTab extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return const Center(child: Text('Please sign in'));

    return FutureBuilder<Map<String, dynamic>>(
      future: _fetchMentorStats(user.uid),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }
        if (snapshot.hasError) {
          return Center(child: Text('Error: ${snapshot.error}'));
        }

        final stats = snapshot.data ?? {};
        final mentees = stats['totalMentees'] ?? 0;
        final sessionsCompleted = stats['sessionsCompleted'] ?? 0;
        final rating = stats['averageRating'] ?? 5.0;
        final reviews = stats['totalReviews'] ?? 0;

        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            _StatCard(title: 'Total Mentees', value: mentees.toString(), icon: Icons.people, color: Colors.blue),
            const SizedBox(height: 16),
            _StatCard(title: 'Sessions Completed', value: sessionsCompleted.toString(), icon: Icons.event_available, color: Colors.purple),
            const SizedBox(height: 16),
            _StatCard(title: 'Average Rating', value: rating.toStringAsFixed(1), icon: Icons.star, color: Colors.amber),
            const SizedBox(height: 16),
            _StatCard(title: 'Total Reviews', value: reviews.toString(), icon: Icons.rate_review, color: Colors.green),
          ],
        );
      },
    );
  }

  Future<Map<String, dynamic>> _fetchMentorStats(String mentorId) async {
    try {
      // Count total mentees (approved mentorship requests)
      final menteesSnapshot = await FirebaseFirestore.instance
          .collection('mentorship_requests')
          .where('mentorId', isEqualTo: mentorId)
          .where('status', isEqualTo: 'approved')
          .get();

      // Count completed sessions
      final sessionsSnapshot = await FirebaseFirestore.instance
          .collection('mentorshipSessions')
          .where('mentorId', isEqualTo: mentorId)
          .where('status', isEqualTo: 'completed')
          .get();

      // Get all reviews and calculate average
      final reviewsSnapshot = await FirebaseFirestore.instance
          .collection('mentor_reviews')
          .where('mentorId', isEqualTo: mentorId)
          .get();

      double avgRating = 5.0;
      if (reviewsSnapshot.docs.isNotEmpty) {
        final ratings = reviewsSnapshot.docs.map((doc) => 
          ((doc.data()['rating'] ?? 5) as num).toDouble()
        );
        avgRating = ratings.reduce((a, b) => a + b) / ratings.length;
      }

      return {
        'totalMentees': menteesSnapshot.docs.length,
        'sessionsCompleted': sessionsSnapshot.docs.length,
        'averageRating': avgRating,
        'totalReviews': reviewsSnapshot.docs.length,
      };
    } catch (e) {
      print('Error fetching mentor stats: $e');
      return {
        'totalMentees': 0,
        'sessionsCompleted': 0,
        'averageRating': 5.0,
        'totalReviews': 0,
      };
    }
  }
}

class _StatCard extends StatelessWidget {
  final String title;
  final String value;
  final IconData icon;
  final Color color;

  const _StatCard({required this.title, required this.value, required this.icon, required this.color});

  @override
  Widget build(BuildContext context) {
    return Card(
      elevation: 2,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Row(
          children: [
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(color: color.withOpacity(0.1), shape: BoxShape.circle),
              child: Icon(icon, color: color, size: 32),
            ),
            const SizedBox(width: 20),
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(value, style: const TextStyle(fontSize: 24, fontWeight: FontWeight.bold)),
                Text(title, style: TextStyle(fontSize: 14, color: Colors.grey[600])),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _RequestsTab extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return const Center(child: Text('Please sign in'));

    return StreamBuilder<QuerySnapshot>(
      stream: FirebaseFirestore.instance
          .collection('mentorship_requests')
          .where('mentorId', isEqualTo: user.uid)
          .where('status', isEqualTo: 'pending')
          .orderBy('createdAt', descending: true)
          .snapshots(),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }
        if (!snapshot.hasData || snapshot.data!.docs.isEmpty) {
          return Center(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(Icons.inbox, size: 64, color: Colors.grey[300]),
                const SizedBox(height: 16),
                Text('No pending requests', style: TextStyle(color: Colors.grey[500], fontSize: 16)),
              ],
            ),
          );
        }

        return ListView.builder(
          padding: const EdgeInsets.all(16),
          itemCount: snapshot.data!.docs.length,
          itemBuilder: (context, index) {
            final doc = snapshot.data!.docs[index];
            final data = doc.data() as Map<String, dynamic>;
            return Card(
              margin: const EdgeInsets.only(bottom: 16),
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        CircleAvatar(child: Text((data['studentName'] ?? 'S')[0].toUpperCase())),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(data['studentName'] ?? 'Unknown Student', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                              Text('Sent request', style: TextStyle(color: Colors.grey[600], fontSize: 12)),
                            ],
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    Text(data['message'] ?? 'No message provided'),
                    const SizedBox(height: 16),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.end,
                      children: [
                        OutlinedButton(onPressed: () => _handleRequest(context, doc.id, false), child: const Text('Decline')),
                        const SizedBox(width: 12),
                        FilledButton(onPressed: () => _handleRequest(context, doc.id, true), child: const Text('Accept')),
                      ],
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    );
  }

  Future<void> _handleRequest(BuildContext context, String requestId, bool accept) async {
    try {
      final firestore = FirebaseFirestore.instance;
      final batch = firestore.batch();
      final requestRef = firestore.collection('mentorship_requests').doc(requestId);
      
      batch.update(requestRef, {'status': accept ? 'approved' : 'rejected', 'reviewedAt': FieldValue.serverTimestamp()});

      if (accept) {
        final requestDoc = await requestRef.get();
        final requestData = requestDoc.data() as Map<String, dynamic>;
        
        final mentorshipRef = firestore.collection('mentorships').doc(requestId);
        batch.set(mentorshipRef, {
          'studentId': requestData['studentId'],
          'mentorId': requestData['mentorId'],
          'studentName': requestData['studentName'],
          'mentorName': requestData['mentorName'],
          'status': 'active',
          'createdAt': FieldValue.serverTimestamp(),
          'lastMessage': null,
          'lastMessageTime': null,
        });

        final user = FirebaseAuth.instance.currentUser;
        if (user != null) {
          batch.update(firestore.collection('mentors').doc(user.uid), {'totalMentees': FieldValue.increment(1)});
        }
      }

      await batch.commit();
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(accept ? 'Request accepted' : 'Request declined')));
    } catch (e) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Error: $e')));
    }
  }
}

// ==================== SESSIONS TAB ====================
class _SessionsTab extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return const Center(child: Text('Please sign in'));

    return StreamBuilder<QuerySnapshot>(
      stream: FirebaseFirestore.instance
          .collection('mentorshipSessions')
          .where('mentorId', isEqualTo: user.uid)
          .orderBy('scheduledAt', descending: false)
          .snapshots(),
      builder: (context, snapshot) {
        print('=== SESSIONS TAB ===');
        print('Connection state: ${snapshot.connectionState}');
        print('Has data: ${snapshot.hasData}');
        print('Has error: ${snapshot.hasError}');
        if (snapshot.hasError) {
          print('Error: ${snapshot.error}');
        }
        
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }
        if (!snapshot.hasData || snapshot.data!.docs.isEmpty) {
          print('No sessions found');
          return Center(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(Icons.calendar_today, size: 64, color: Colors.grey[300]),
                const SizedBox(height: 16),
                Text('No sessions scheduled', style: TextStyle(color: Colors.grey[500], fontSize: 16)),
              ],
            ),
          );
        }

        final docs = snapshot.data!.docs;
        print('Total docs found: ${docs.length}');
        
        // Print all session statuses for debugging
        for (var doc in docs) {
          final data = doc.data() as Map<String, dynamic>;
          print('Session ${doc.id}: status=${data['status']}, scheduledAt=${data['scheduledAt']}');
        }
        
        // Filter sessions - include 'scheduled', 'pending', 'confirmed', 'in_progress' as upcoming
        final upcoming = docs.where((d) {
          final status = (d.data() as Map<String, dynamic>)['status'];
          return status == 'scheduled' || status == 'pending' || status == 'confirmed' || status == 'in_progress';
        }).toList();
        
        // Completed sessions
        final completed = docs.where((d) {
          final status = (d.data() as Map<String, dynamic>)['status'];
          return status == 'completed';
        }).toList();
        
        print('Upcoming: ${upcoming.length}, Completed: ${completed.length}');

        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            if (upcoming.isNotEmpty) ...[
              Text('Upcoming Sessions', style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold)),
              const SizedBox(height: 12),
              ...upcoming.map((doc) => _buildSessionCard(context, doc, true)),
              const SizedBox(height: 24),
            ],
            if (completed.isNotEmpty) ...[
              Text('Completed Sessions', style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold, color: Colors.grey)),
              const SizedBox(height: 12),
              ...completed.map((doc) => _buildSessionCard(context, doc, false)),
            ],
          ],
        );
      },
    );
  }

  Widget _buildSessionCard(BuildContext context, DocumentSnapshot doc, bool isUpcoming) {
    final data = doc.data() as Map<String, dynamic>;
    final scheduledAt = (data['scheduledAt'] as Timestamp).toDate();
    final studentId = data['studentId'];
    final mentorshipId = data['mentorshipId'] ?? '';
    final goal = data['goal'] ?? '';

    // Fetch student name from users collection
    return FutureBuilder<DocumentSnapshot>(
      future: FirebaseFirestore.instance.collection('users').doc(studentId).get(),
      builder: (context, snapshot) {
        final studentData = snapshot.hasData && snapshot.data!.exists
            ? snapshot.data!.data() as Map<String, dynamic>?
            : null;
        final studentName = studentData?['fullName'] ?? data['studentName'] ?? 'Student';

        return Card(
          margin: const EdgeInsets.only(bottom: 12),
          color: isUpcoming ? null : Colors.grey[100],
          child: InkWell(
            onTap: () {
              Navigator.push(
                context,
                MaterialPageRoute(
                  builder: (context) => SessionRoomScreen(
                    sessionId: doc.id,
                    mentorshipId: mentorshipId,
                    isMentor: true,
                  ),
                ),
              );
            },
            borderRadius: BorderRadius.circular(12),
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      CircleAvatar(
                        radius: 24,
                        backgroundColor: isUpcoming ? Colors.deepPurple.shade100 : Colors.grey.shade300,
                        child: Text(studentName[0].toUpperCase()),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              studentName,
                              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                            ),
                            Text(
                              '${scheduledAt.day}/${scheduledAt.month}/${scheduledAt.year} at ${scheduledAt.hour}:${scheduledAt.minute.toString().padLeft(2, '0')}',
                              style: TextStyle(color: Colors.grey[600], fontSize: 13),
                            ),
                          ],
                        ),
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                        decoration: BoxDecoration(
                          color: isUpcoming ? Colors.green.shade100 : Colors.grey.shade300,
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Text(
                          isUpcoming ? 'Upcoming' : 'Completed',
                          style: TextStyle(
                            fontSize: 11,
                            color: isUpcoming ? Colors.green.shade700 : Colors.grey.shade700,
                          ),
                        ),
                      ),
                    ],
                  ),
                  if (goal.isNotEmpty) ...[
                    const SizedBox(height: 12),
                    Text('Goal: $goal', style: TextStyle(fontSize: 13, color: Colors.grey[700])),
                  ],
                  if (isUpcoming) ...[
                    const SizedBox(height: 12),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.end,
                      children: [
                        OutlinedButton.icon(
                          onPressed: () => _cancelSession(context, doc.id),
                          icon: const Icon(Icons.cancel, size: 16),
                          label: const Text('Cancel'),
                          style: OutlinedButton.styleFrom(foregroundColor: Colors.red),
                        ),
                        const SizedBox(width: 8),
                        ElevatedButton.icon(
                          onPressed: () {
                            Navigator.push(
                              context,
                              MaterialPageRoute(
                                builder: (_) => SessionRoomScreen(
                                  sessionId: doc.id,
                                  mentorshipId: mentorshipId,
                                  isMentor: true,
                                ),
                              ),
                            );
                          },
                          icon: const Icon(Icons.meeting_room, size: 16),
                          label: const Text('Open Session'),
                          style: ElevatedButton.styleFrom(backgroundColor: Colors.deepPurple),
                        ),
                      ],
                    ),
                  ],
                ],
              ),
            ),
          ),
        );
      },
    );
  }

  Future<void> _markComplete(BuildContext context, String sessionId) async {
    try {
      final user = FirebaseAuth.instance.currentUser;
      final batch = FirebaseFirestore.instance.batch();
      
      batch.update(FirebaseFirestore.instance.collection('mentorshipSessions').doc(sessionId), {'status': 'completed', 'completedAt': FieldValue.serverTimestamp()});
      
      if (user != null) {
        batch.update(FirebaseFirestore.instance.collection('mentors').doc(user.uid), {'sessionsCompleted': FieldValue.increment(1)});
      }
      
      await batch.commit();
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Session marked as complete'), backgroundColor: Colors.green));
    } catch (e) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Error: $e')));
    }
  }

  Future<void> _cancelSession(BuildContext context, String sessionId) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Cancel Session?'),
        content: const Text('Are you sure you want to cancel this session?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('No')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Yes, Cancel')),
        ],
      ),
    );
    
    if (confirm == true) {
      try {
        await FirebaseFirestore.instance.collection('mentorshipSessions').doc(sessionId).update({'status': 'cancelled'});
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Session cancelled')));
      } catch (e) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Error: $e')));
      }
    }
  }
}

class _MenteesTab extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return const Center(child: Text('Please sign in'));

    return StreamBuilder<QuerySnapshot>(
      stream: FirebaseFirestore.instance
          .collection('mentorship_requests')
          .where('mentorId', isEqualTo: user.uid)
          .where('status', isEqualTo: 'approved')
          .orderBy('createdAt', descending: true)
          .snapshots(),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }
        if (!snapshot.hasData || snapshot.data!.docs.isEmpty) {
          return Center(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(Icons.people_outline, size: 64, color: Colors.grey[300]),
                const SizedBox(height: 16),
                Text('No active mentees yet', style: TextStyle(color: Colors.grey[500], fontSize: 16)),
              ],
            ),
          );
        }

        return ListView.builder(
          padding: const EdgeInsets.all(16),
          itemCount: snapshot.data!.docs.length,
          itemBuilder: (context, index) {
            final doc = snapshot.data!.docs[index];
            final data = doc.data() as Map<String, dynamic>;
            return Card(
              child: ListTile(
                leading: CircleAvatar(child: Text((data['studentName'] ?? 'S')[0].toUpperCase())),
                title: Text(data['studentName'] ?? 'Unknown Student'),
                subtitle: const Text('Active Mentee'),
                trailing: IconButton(
                  icon: const Icon(Icons.chat_bubble_outline),
                  onPressed: () {
                    Navigator.push(context, MaterialPageRoute(
                      builder: (_) => MentorshipChatScreen(
                        mentorshipId: doc.id,
                        otherUserName: data['studentName'] ?? 'Student',
                        otherUserId: data['studentId'],
                      ),
                    ));
                  },
                ),
              ),
            );
          },
        );
      },
    );
  }
}
