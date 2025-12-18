import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:share_plus/share_plus.dart';

class MentorProfileScreen extends StatefulWidget {
  final String mentorId;
  final Map<String, dynamic> mentorData;

  const MentorProfileScreen({
    Key? key,
    required this.mentorId,
    required this.mentorData,
  }) : super(key: key);

  @override
  State<MentorProfileScreen> createState() => _MentorProfileScreenState();
}

class _MentorProfileScreenState extends State<MentorProfileScreen> {
  bool _isSaved = false;

  @override
  void initState() {
    super.initState();
    _checkSavedStatus();
  }

  Future<void> _checkSavedStatus() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return;

    try {
      final doc = await FirebaseFirestore.instance
          .collection('users')
          .doc(uid)
          .collection('saved_mentors')
          .doc(widget.mentorId)
          .get();
      
      if (mounted) {
        setState(() => _isSaved = doc.exists);
      }
    } catch (e) {
      print('Error checking saved status: $e');
    }
  }

  Future<void> _toggleSave() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please sign in to save mentors')),
      );
      return;
    }

    try {
      final docRef = FirebaseFirestore.instance
          .collection('users')
          .doc(uid)
          .collection('saved_mentors')
          .doc(widget.mentorId);

      if (_isSaved) {
        await docRef.delete();
        if (mounted) {
          setState(() => _isSaved = false);
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Removed from saved mentors')),
          );
        }
      } else {
        await docRef.set({
          'mentorId': widget.mentorId,
          'mentorName': widget.mentorData['fullName'],
          'savedAt': FieldValue.serverTimestamp(),
        });
        if (mounted) {
          setState(() => _isSaved = true);
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text('Saved to your mentors list'),
              backgroundColor: Colors.green,
            ),
          );
        }
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error: $e')),
        );
      }
    }
  }

  void _shareProfile() {
    final mentorName = widget.mentorData['fullName'] ?? 'this mentor';
    final expertise = (widget.mentorData['expertise'] as List?)?.join(', ') ?? '';
    
    Share.share(
      'Check out $mentorName on Akeko! '
      '${expertise.isNotEmpty ? "Expert in: $expertise. " : ""}'
      'Connect with them for mentorship guidance.',
      subject: 'Mentor Recommendation: $mentorName',
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Mentor Profile'),
        actions: [
          IconButton(
            icon: Icon(_isSaved ? Icons.bookmark : Icons.bookmark_border),
            onPressed: _toggleSave,
            tooltip: _isSaved ? 'Remove from saved' : 'Save mentor',
          ),
          IconButton(
            icon: const Icon(Icons.share),
            onPressed: _shareProfile,
            tooltip: 'Share profile',
          ),
        ],
      ),
      body: CustomScrollView(
        slivers: [
          // Modern Gradient Header
          SliverAppBar(
            expandedHeight: 280,
            pinned: true,
            flexibleSpace: FlexibleSpaceBar(
              background: Container(
                decoration: const BoxDecoration(
                  gradient: LinearGradient(
                    colors: [
                      Color(0xFF6B46C1), // Deep purple
                      Color(0xFF4F46E5), // Indigo  
                      Color(0xFF06B6D4), // Cyan
                    ],
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                  ),
                ),
                child: Center(
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 20),
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const SizedBox(height: 30),
                      // Avatar with glow effect
                      Container(
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          boxShadow: [
                            BoxShadow(
                              color: Colors.white.withOpacity(0.3),
                              blurRadius: 20,
                              spreadRadius: 5,
                            ),
                          ],
                        ),
                        child: Stack(
                          children: [
                            CircleAvatar(
                              radius: 60,
                              backgroundColor: Colors.white,
                              backgroundImage: widget.mentorData['profilePicture'] != null
                                  ? NetworkImage(widget.mentorData['profilePicture'])
                                  : null,
                              child: widget.mentorData['profilePicture'] == null
                                  ? const Icon(Icons.person, size: 60, color: Color(0xFF6B46C1))
                                  : null,
                            ),
                            // Floating verified badge
                            if (widget.mentorData['verified'] == true || widget.mentorData['status'] == 'approved')
                              Positioned(
                                bottom: 2,
                                right: 2,
                                child: Container(
                                  padding: const EdgeInsets.all(6),
                                  decoration: BoxDecoration(
                                    gradient: const LinearGradient(
                                      colors: [Color(0xFF10B981), Color(0xFF059669)],
                                    ),
                                    shape: BoxShape.circle,
                                    border: Border.all(color: Colors.white, width: 3),
                                    boxShadow: [
                                      BoxShadow(
                                        color: Color(0xFF10B981).withOpacity(0.5),
                                        blurRadius: 8,
                                      ),
                                    ],
                                  ),
                                  child: const Icon(
                                    Icons.verified,
                                    color: Colors.white,
                                    size: 20,
                                  ),
                                ),
                              ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 16),
                      // Name with enhanced typography
                      Text(
                        widget.mentorData['fullName'] ?? 'Mentor',
                        style: const TextStyle(
                          fontSize: 28,
                          fontWeight: FontWeight.bold,
                          color: Colors.white,
                          letterSpacing: 0.5,
                        ),
                        textAlign: TextAlign.center,
                      ),
                      const SizedBox(height: 8),
                      // Professional background
                      if (widget.mentorData['professionalBackground'] != null)
                        Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 32),
                          child: Text(
                            widget.mentorData['professionalBackground'],
                            style: TextStyle(
                              fontSize: 15,
                              color: Colors.white.withOpacity(0.9),
                              height: 1.4,
                            ),
                            textAlign: TextAlign.center,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      const SizedBox(height: 12),
                      // Metadata with icons
                      Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Icon(Icons.location_on, size: 16, color: Colors.white.withOpacity(0.8)),
                          const SizedBox(width: 4),
                          Text(
                            widget.mentorData['careerLevel'] ?? 'Professional',
                            style: TextStyle(
                              fontSize: 13,
                              color: Colors.white.withOpacity(0.8),
                            ),
                          ),
                          const SizedBox(width: 16),
                          Icon(Icons.work_outline, size: 16, color: Colors.white.withOpacity(0.8)),
                          const SizedBox(width: 4),
                          Text(
                            '${widget.mentorData['experienceRange'] ?? 'N/A'} years',
                            style: TextStyle(
                              fontSize: 13,
                              color: Colors.white.withOpacity(0.8),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                    ),
                  ),
                ),
              ),
            ),
          ),
          
          // Profile Content
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.all(20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // Colorful Gradient Stats Cards
                  Row(
                    children: [
                      Expanded(
                        child: Container(
                          padding: const EdgeInsets.all(16),
                          decoration: BoxDecoration(
                            gradient: const LinearGradient(
                              colors: [Color(0xFFF59E0B), Color(0xFFF97316)],
                              begin: Alignment.topLeft,
                              end: Alignment.bottomRight,
                            ),
                            borderRadius: BorderRadius.circular(16),
                            boxShadow: [
                              BoxShadow(
                                color: const Color(0xFFF59E0B).withOpacity(0.3),
                                blurRadius: 8,
                                offset: const Offset(0, 4),
                              ),
                            ],
                          ),
                          child: Column(
                            children: [
                              const Icon(Icons.star_rounded, color: Colors.white, size: 32),
                              const SizedBox(height: 8),
                              Text(
                                (widget.mentorData['rating'] as num?)?.toStringAsFixed(1) ?? '5.0',
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 24,
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                              const SizedBox(height: 4),
                              const Text(
                                'Rating',
                                style: TextStyle(
                                  color: Colors.white70,
                                  fontSize: 12,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Container(
                          padding: const EdgeInsets.all(16),
                          decoration: BoxDecoration(
                            gradient: const LinearGradient(
                              colors: [Color(0xFF10B981), Color(0xFF06B6D4)],
                              begin: Alignment.topLeft,
                              end: Alignment.bottomRight,
                            ),
                            borderRadius: BorderRadius.circular(16),
                            boxShadow: [
                              BoxShadow(
                                color: const Color(0xFF10B981).withOpacity(0.3),
                                blurRadius: 8,
                                offset: const Offset(0, 4),
                              ),
                            ],
                          ),
                          child: Column(
                            children: [
                              const Icon(Icons.people_rounded, color: Colors.white, size: 32),
                              const SizedBox(height: 8),
                              Text(
                                '${widget.mentorData['totalMentees'] ?? 0}',
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 24,
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                              const SizedBox(height: 4),
                              const Text(
                                'Mentees',
                                style: TextStyle(
                                  color: Colors.white70,
                                  fontSize: 12,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Container(
                          padding: const EdgeInsets.all(16),
                          decoration: BoxDecoration(
                            gradient: const LinearGradient(
                              colors: [Color(0xFF6B46C1), Color(0xFF8B5CF6)],
                              begin: Alignment.topLeft,
                              end: Alignment.bottomRight,
                            ),
                            borderRadius: BorderRadius.circular(16),
                            boxShadow: [
                              BoxShadow(
                                color: const Color(0xFF6B46C1).withOpacity(0.3),
                                blurRadius: 8,
                                offset: const Offset(0, 4),
                              ),
                            ],
                          ),
                          child: Column(
                            children: [
                              const Icon(Icons.rate_review_rounded, color: Colors.white, size: 32),
                              const SizedBox(height: 8),
                              Text(
                                '${widget.mentorData['totalReviews'] ?? 0}',
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 24,
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                              const SizedBox(height: 4),
                              const Text(
                                'Reviews',
                                style: TextStyle(
                                  color: Colors.white70,
                                  fontSize: 12,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 24),
                  
                  // Bio Section
                  if (widget.mentorData['bio'] != null) ...[
                    _SectionTitle('About'),
                    const SizedBox(height: 8),
                    Text(
                      widget.mentorData['bio'],
                      style: TextStyle(fontSize: 15, color: Colors.grey[800], height: 1.5),
                    ),
                    const SizedBox(height: 24),
                  ],
                  
                  // Professional Background
                  if (widget.mentorData['professionalBackground'] != null) ...[
                    _SectionTitle('Professional Background'),
                    const SizedBox(height: 8),
                    Text(
                      widget.mentorData['professionalBackground'],
                      style: TextStyle(fontSize: 15, color: Colors.grey[800], height: 1.5),
                    ),
                    const SizedBox(height: 24),
                  ],
                  
                  // Expertise
                  if (widget.mentorData['expertise'] != null && (widget.mentorData['expertise'] as List).isNotEmpty) ...[
                    _SectionTitle('Areas of Expertise'),
                    const SizedBox(height: 12),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: (widget.mentorData['expertise'] as List).map((skill) => 
                        Chip(
                          label: Text(skill.toString()),
                          backgroundColor: Colors.deepPurple[50],
                          labelStyle: TextStyle(color: Colors.deepPurple[700]),
                        )
                      ).toList(),
                    ),
                    const SizedBox(height: 24),
                  ],
                  
                  // Mentorship Focus
                  if (widget.mentorData['mentorshipFocus'] != null && (widget.mentorData['mentorshipFocus'] as List).isNotEmpty) ...[
                    _SectionTitle('Mentorship Focus'),
                    const SizedBox(height: 12),
                    ...(widget.mentorData['mentorshipFocus'] as List).map((focus) => 
                      Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: Row(
                          children: [
                            const Icon(Icons.check_circle, color: Colors.green, size: 20),
                            const SizedBox(width: 8),
                            Text(focus.toString(), style: const TextStyle(fontSize: 15)),
                          ],
                        ),
                      )
                    ),
                    const SizedBox(height: 24),
                  ],
                  
                  // Achievements
                  if (widget.mentorData['achievements'] != null) ...[
                    _SectionTitle('Achievements'),
                    const SizedBox(height: 8),
                    Text(
                      widget.mentorData['achievements'],
                      style: TextStyle(fontSize: 15, color: Colors.grey[800], height: 1.5),
                    ),
                    const SizedBox(height: 24),
                  ],
                  
                  // Qualifications
                  if (widget.mentorData['qualification'] != null) ...[
                    _SectionTitle('Qualification'),
                    const SizedBox(height: 8),
                    Text(
                      widget.mentorData['qualification'],
                      style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w500),
                    ),
                    const SizedBox(height: 24),
                  ],
                  
                  // Availability
                  _SectionTitle('Availability'),
                  const SizedBox(height: 12),
                  if (widget.mentorData['availableDays'] != null)
                    Wrap(
                      spacing: 6,
                      runSpacing: 6,
                      children: (widget.mentorData['availableDays'] as List).map((day) => 
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                          decoration: BoxDecoration(
                            color: Colors.blue[50],
                            borderRadius: BorderRadius.circular(16),
                          ),
                          child: Text(
                            day.toString(),
                            style: TextStyle(fontSize: 13, color: Colors.blue[700]),
                          ),
                        )
                      ).toList(),
                    ),
                  const SizedBox(height: 8),
                  Text(
                    'Preferred Time: ${widget.mentorData['preferredTime'] ?? 'Flexible'}',
                    style: TextStyle(color: Colors.grey[600]),
                  ),
                  const SizedBox(height: 24),
                  
                  // Communication Preferences
                  if (widget.mentorData['communicationPreferences'] != null) ...[
                    _SectionTitle('Communication Modes'),
                    const SizedBox(height: 12),
                    Wrap(
                      spacing: 8,
                      children: (widget.mentorData['communicationPreferences'] as List).map((mode) => 
                        Chip(
                          avatar: Icon(
                            mode == 'Text Chat' ? Icons.chat_bubble :
                            mode == 'Voice Notes' ? Icons.mic :
                            Icons.videocam,
                            size: 18,
                          ),
                          label: Text(mode.toString()),
                        )
                      ).toList(),
                    ),
                    const SizedBox(height: 24),
                  ],
                  
                  // LinkedIn (if available)
                  if (widget.mentorData['linkedIn'] != null && widget.mentorData['linkedIn'].toString().isNotEmpty) ...[
                    _SectionTitle('Connect'),
                    const SizedBox(height: 8),
                    InkWell(
                      onTap: () => _launchLinkedIn(widget.mentorData['linkedIn']),
                      child: Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: Colors.blue.shade50,
                          borderRadius: BorderRadius.circular(8),
                          border: Border.all(color: Colors.blue.shade200),
                        ),
                        child: Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.all(8),
                              decoration: const BoxDecoration(
                                color: Color(0xFF0077B5), // LinkedIn blue
                                shape: BoxShape.circle,
                              ),
                              child: const Icon(Icons.link, color: Colors.white, size: 20),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  const Text(
                                    'LinkedIn Profile',
                                    style: TextStyle(
                                      fontWeight: FontWeight.w600,
                                      fontSize: 14,
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    widget.mentorData['linkedIn'],
                                    style: TextStyle(
                                      color: Colors.grey[600],
                                      fontSize: 12,
                                    ),
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ],
                              ),
                            ),
                            Icon(Icons.open_in_new, color: Colors.blue.shade700, size: 20),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 32),
                  ],
                  
                  // Reviews Section
                  _SectionTitle('Reviews'),
                  const SizedBox(height: 12),
                  StreamBuilder<QuerySnapshot>(
                    stream: FirebaseFirestore.instance
                        .collection('mentor_reviews')
                        .where('mentorId', isEqualTo: widget.mentorId)
                        .orderBy('createdAt', descending: true)
                        .limit(5)
                        .snapshots(),
                    builder: (context, snapshot) {
                      if (snapshot.connectionState == ConnectionState.waiting) {
                        return const Center(child: CircularProgressIndicator());
                      }

                      if (!snapshot.hasData || snapshot.data!.docs.isEmpty) {
                        return Container(
                          padding: const EdgeInsets.all(16),
                          decoration: BoxDecoration(
                            color: Colors.grey[100],
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: const Center(
                            child: Text('No reviews yet'),
                          ),
                        );
                      }

                      return Column(
                        children: snapshot.data!.docs.map((doc) {
                          final data = doc.data() as Map<String, dynamic>;
                          final rating = data['rating'] ?? 0;
                          final review = data['review'] ?? '';
                          final timestamp = data['createdAt'] as Timestamp?;

                          return Card(
                            margin: const EdgeInsets.only(bottom: 12),
                            child: Padding(
                              padding: const EdgeInsets.all(16),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      ...List.generate(5, (index) {
                                        return Icon(
                                          index < rating ? Icons.star : Icons.star_border,
                                          color: Colors.amber,
                                          size: 20,
                                        );
                                      }),
                                      const Spacer(),
                                      if (timestamp != null)
                                        Text(
                                          _formatDate(timestamp),
                                          style: TextStyle(
                                            fontSize: 12,
                                            color: Colors.grey[600],
                                          ),
                                        ),
                                    ],
                                  ),
                                  if (review.isNotEmpty) ...[
                                    const SizedBox(height: 8),
                                    Text(
                                      review,
                                      style: TextStyle(color: Colors.grey[800]),
                                    ),
                                  ],
                                  const SizedBox(height: 8),
                                  Row(
                                    children: [
                                      if (data['helpful'] == true)
                                        const Chip(
                                          label: Text('Helpful', style: TextStyle(fontSize: 11)),
                                          backgroundColor: Colors.green,
                                          labelStyle: TextStyle(color: Colors.white),
                                          visualDensity: VisualDensity.compact,
                                        ),
                                      const SizedBox(width: 8),
                                      if (data['wouldRecommend'] == true)
                                        const Chip(
                                          label: Text('Recommends', style: TextStyle(fontSize: 11)),
                                          backgroundColor: Colors.blue,
                                          labelStyle: TextStyle(color: Colors.white),
                                          visualDensity: VisualDensity.compact,
                                        ),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          );
                        }).toList(),
                      );
                    },
                  ),
                  const SizedBox(height: 24),
                  
                  
                  // Enhanced Action Buttons
                  Row(
                    children: [
                      Expanded(
                        child: Container(
                          height: 56,
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(16),
                            border: Border.all(
                              color: const Color(0xFF6B46C1),
                              width: 2,
                            ),
                          ),
                          child: OutlinedButton.icon(
                            onPressed: _showScheduleDialog,
                            icon: const Icon(Icons.calendar_today, size: 18),
                            label: const Text(
                              'Schedule',
                              style: TextStyle(
                                fontSize: 15,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                            style: OutlinedButton.styleFrom(
                              foregroundColor: const Color(0xFF6B46C1),
                              side: BorderSide.none,
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(16),
                              ),
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        flex: 2,
                        child: Container(
                          height: 56,
                          decoration: BoxDecoration(
                            gradient: const LinearGradient(
                              colors: [Color(0xFF6B46C1), Color(0xFF4F46E5)],
                            ),
                            borderRadius: BorderRadius.circular(16),
                            boxShadow: [
                              BoxShadow(
                                color: const Color(0xFF6B46C1).withOpacity(0.4),
                                blurRadius: 12,
                                offset: const Offset(0, 6),
                              ),
                            ],
                          ),
                          child: ElevatedButton.icon(
                            onPressed: () => _requestMentorship(context),
                            icon: const Icon(Icons.send_rounded, size: 20),
                            label: const Text(
                              'Request Mentorship',
                              style: TextStyle(
                                fontSize: 16,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                            style: ElevatedButton.styleFrom(
                              backgroundColor: Colors.transparent,
                              foregroundColor: Colors.white,
                              elevation: 0,
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(16),
                              ),
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 32),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Future<void> _requestMentorship(BuildContext context) async {
    final currentUser = FirebaseAuth.instance.currentUser;
    
    if (currentUser == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please sign in to request mentorship')),
      );
      return;
    }

    // Check if already requested or connected
    final existingRequest = await FirebaseFirestore.instance
        .collection('mentorship_requests')
        .where('studentId', isEqualTo: currentUser.uid)
        .where('mentorId', isEqualTo: widget.mentorId)
        .get();

    if (existingRequest.docs.isNotEmpty) {
      final status = existingRequest.docs.first.data()['status'];
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            status == 'pending'
                ? 'You already sent a request to this mentor'
                : status == 'approved'
                ? 'You are already connected with this mentor'
                : 'Your previous request was declined',
          ),
        ),
      );
      return;
    }

    // Show request dialog
    final message = await showDialog<String>(
      context: context,
      builder: (context) => _RequestDialog(),
    );

    if (message == null) return; // User cancelled

    // Create mentorship request
    try {
      await FirebaseFirestore.instance.collection('mentorship_requests').add({
        'studentId': currentUser.uid,
        'mentorId': widget.mentorId,
        'mentorName': widget.mentorData['fullName'],
        'studentName': currentUser.displayName ?? 'Student',
        'message': message,
        'status': 'pending',
        'createdAt': FieldValue.serverTimestamp(),
      });

      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Request sent! Wait for mentor approval'),
            backgroundColor: Colors.green,
          ),
        );
        Navigator.pop(context); // Go back to list
      }
    } catch (e) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to send request: $e')),
        );
      }
    }
  }

  void _showScheduleDialog() {
    showDialog(
      context: context,
      builder: (_) => AlertDialog(
        title: const Text('Schedule Consultation'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Connect with ${widget.mentorData['fullName']} by sending a mentorship request.',
              style: const TextStyle(fontSize: 14),
            ),
            const SizedBox(height: 16),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: Colors.blue.shade50,
                borderRadius: BorderRadius.circular(8),
              ),
              child: Row(
                children: [
                  Icon(Icons.info_outline, color: Colors.blue.shade700, size: 20),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      'Once approved, you can arrange meeting times via chat',
                      style: TextStyle(fontSize: 12, color: Colors.blue.shade700),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () {
              Navigator.pop(context);
              _requestMentorship(context);
            },
            style: ElevatedButton.styleFrom(
              backgroundColor: Colors.deepPurple,
            ),
            child: const Text('Send Request'),
          ),
        ],
      ),
    );
  }

  Future<void> _launchLinkedIn(String url) async {
    try {
      // Ensure URL has protocol
      String linkedInUrl = url;
      if (!url.startsWith('http://') && !url.startsWith('https://')) {
        linkedInUrl = 'https://$url';
      }
      
      final uri = Uri.parse(linkedInUrl);
      if (await canLaunchUrl(uri)) {
        await launchUrl(uri, mode: LaunchMode.externalApplication);
      } else {
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Could not open LinkedIn profile')),
        );
      }
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Error opening link: $e')),
      );
    }
  }

  String _formatDate(Timestamp timestamp) {
    final date = timestamp.toDate();
    final now = DateTime.now();
    final diff = now.difference(date).inDays;
    
    if (diff == 0) return 'Today';
    if (diff == 1) return 'Yesterday';
    if (diff < 7) return '$diff days ago';
    if (diff < 30) return '${(diff / 7).floor()} weeks ago';
    return '${(diff / 30).floor()} months ago';
  }
}

class _SectionTitle extends StatelessWidget {
  final String title;
  
  const _SectionTitle(this.title);

  @override
  Widget build(BuildContext context) {
    return Text(
      title,
      style: const TextStyle(
        fontSize: 20,
        fontWeight: FontWeight.bold,
        color: Colors.deepPurple,
      ),
    );
  }
}

class _StatCard extends StatelessWidget {
  final IconData icon;
  final String value;
  final String label;

  const _StatCard({
    required this.icon,
    required this.value,
    required this.label,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.06),
            blurRadius: 10,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        children: [
          Icon(icon, color: Colors.deepPurple, size: 28),
          const SizedBox(height: 8),
          Text(
            value,
            style: const TextStyle(
              fontSize: 22,
              fontWeight: FontWeight.bold,
              color: Colors.deepPurple,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            label,
            style: TextStyle(fontSize: 12, color: Colors.grey[600]),
          ),
        ],
      ),
    );
  }
}

class _RequestDialog extends StatefulWidget {
  @override
  State<_RequestDialog> createState() => _RequestDialogState();
}

class _RequestDialogState extends State<_RequestDialog> {
  final _messageController = TextEditingController();

  @override
  void dispose() {
    _messageController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Request Mentorship'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Text('Introduce yourself and explain why you\'d like this mentor\'s guidance:'),
          const SizedBox(height: 16),
          TextField(
            controller: _messageController,
            decoration: const InputDecoration(
              hintText: 'Write your message...',
              border: OutlineInputBorder(),
            ),
            maxLines: 5,
            maxLength: 500,
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Cancel'),
        ),
        ElevatedButton(
          onPressed: () {
            if (_messageController.text.trim().isEmpty) {
              ScaffoldMessenger.of(context).showSnackBar(
                const SnackBar(content: Text('Please write a message')),
              );
              return;
            }
            Navigator.pop(context, _messageController.text.trim());
          },
          style: ElevatedButton.styleFrom(backgroundColor: Colors.deepPurple),
          child: const Text('Send Request'),
        ),
      ],
    );
  }
}
