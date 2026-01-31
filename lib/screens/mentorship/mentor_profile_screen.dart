import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'dart:io';
import 'mentor_profile_edit_screen.dart';
import 'session_booking_screen.dart';
import 'mentorship_chat_screen.dart';
import 'rate_mentor_screen.dart';
import 'student_mentorships_screen.dart';
import 'mentor_dashboard_screen.dart';
import '../../services/user_service.dart';
import '../../theme/app_colors.dart';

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

class _MentorProfileScreenState extends State<MentorProfileScreen> with SingleTickerProviderStateMixin {
  Map<String, dynamic>? _viewerData;
  String? _mentorshipStatus; // null, 'pending', 'approved', 'rejected'
  bool _isLoadingStatus = true;
  late TabController _tabController;

  bool get _isOwnProfile =>
      FirebaseAuth.instance.currentUser?.uid == widget.mentorId;

  String get _viewerRole {
    final role = (_viewerData?['role'] ?? 'student').toString().toLowerCase();
    return role == 'admin' ? 'mentor' : role;
  }

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);
    _loadSecondaryData();
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  Future<void> _loadSecondaryData() async {
    final currentUid = FirebaseAuth.instance.currentUser?.uid;
    if (currentUid == null || currentUid == widget.mentorId) {
      setState(() => _isLoadingStatus = false);
      return;
    }

    try {
      // Load viewer data
      final viewerDoc = await FirebaseFirestore.instance
          .collection('users')
          .doc(currentUid)
          .get();
      if (mounted) {
        setState(() => _viewerData = viewerDoc.data());
      }

      // Check mentorship request status
      final requestQuery = await FirebaseFirestore.instance
          .collection('mentorship_requests')
          .where('studentId', isEqualTo: currentUid)
          .where('mentorId', isEqualTo: widget.mentorId)
          .limit(1)
          .get();

      if (mounted) {
        setState(() {
          if (requestQuery.docs.isNotEmpty) {
            _mentorshipStatus = requestQuery.docs.first.data()['status'] as String?;
          }
          _isLoadingStatus = false;
        });
      }
    } catch (e) {
debugPrint('Error loading status: $e');
      if (mounted) setState(() => _isLoadingStatus = false);
    }
  }

  Widget _buildRoleBadge({bool light = false}) {
    final verified = widget.mentorData['status'] == 'approved' ||
        widget.mentorData['verified'] == true;

    if (!verified) return const SizedBox.shrink();

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: light ? Colors.white.withOpacity(0.2) : Colors.blue.shade50,
        borderRadius: BorderRadius.circular(12),
        border: light ? Border.all(color: Colors.white.withOpacity(0.3)) : null,
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(Icons.verified, size: 14, color: light ? Colors.white : Colors.blue.shade700),
          const SizedBox(width: 4),
          Text(
            'Verified Mentor',
            style: TextStyle(
              color: light ? Colors.white : Colors.blue.shade700,
              fontSize: 12,
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildPrimaryActionButton(String label, IconData icon, Color color, VoidCallback onTap) {
    return SizedBox(
      width: double.infinity,
      child: ElevatedButton.icon(
        onPressed: onTap,
        icon: Icon(icon),
        label: Text(label),
        style: ElevatedButton.styleFrom(
          backgroundColor: color,
          foregroundColor: Colors.white,
          padding: const EdgeInsets.symmetric(vertical: 14),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
        ),
      ),
    );
  }

  Widget _buildSecondaryActionButton(String label, IconData icon, VoidCallback? onTap) {
    return OutlinedButton.icon(
      onPressed: onTap,
      icon: Icon(icon, size: 18),
      label: Text(label),
      style: OutlinedButton.styleFrom(
        padding: const EdgeInsets.symmetric(vertical: 12),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
    );
  }

  Widget _buildTertiaryActionButton(String label, IconData icon, VoidCallback? onTap) {
    return OutlinedButton.icon(
      onPressed: onTap,
      icon: Icon(icon, size: 18),
      label: Text(label),
      style: OutlinedButton.styleFrom(
        foregroundColor: Colors.deepPurple,
        side: const BorderSide(color: Colors.deepPurple),
        padding: const EdgeInsets.symmetric(vertical: 12),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
    );
  }

  Widget _buildActionButtons() {
    if (_isOwnProfile) return const SizedBox.shrink();
    if (_isLoadingStatus) {
      return const Padding(
        padding: EdgeInsets.all(20),
        child: Center(child: CircularProgressIndicator()),
      );
    }

    final viewerRole = _viewerRole;

    // Only show actions if viewer is a student
    if (viewerRole != 'student') return const SizedBox.shrink();

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      child: Column(
        children: [
          // Status Badge
          _buildStatusBadge(),
          
          // Modern Action Buttons (only for approved)
          if (_mentorshipStatus == 'approved') ...[
            const SizedBox(height: 16),
            _buildModernActionChips(),
          ],
        ],
      ),
    );
  }

  Widget _buildStatusBadge() {
    Color bgColor;
    Color textColor;
    IconData icon;
    String label;
    VoidCallback? onTap;

    switch (_mentorshipStatus) {
      case null:
        bgColor = Colors.blue;
        textColor = Colors.white;
        icon = Icons.handshake;
        label = 'Request Mentorship';
        onTap = _requestMentorship;
        break;
      case 'pending':
        bgColor = Colors.orange.shade100;
        textColor = Colors.orange.shade900;
        icon = Icons.hourglass_empty;
        label = 'Request Pending';
        onTap = null;
        break;
      case 'approved':
        bgColor = Color(0xFF4CAF50);
        textColor = Colors.white;
        icon = Icons.check_circle;
        label = 'Connected';
        onTap = null;
        break;
      default: // rejected
        bgColor = Colors.blue;
        textColor = Colors.white;
        icon = Icons.refresh;
        label = 'Request Again';
        onTap = _requestMentorship;
    }

    return Material(
      color: bgColor,
      elevation: 0,
      borderRadius: BorderRadius.circular(12),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 20),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icon, color: textColor, size: 20),
              const SizedBox(width: 8),
              Text(
                label,
                style: TextStyle(
                  color: textColor,
                  fontSize: 16,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildModernActionChips() {
    return Row(
      children: [
        Expanded(
          child: _buildActionChip(
            'Chat',
            Icons.chat_bubble_outline,
            Colors.deepPurple,
            _startConversation,
          ),
        ),
        const SizedBox(width: 12),
        // Only show Schedule button to students, not mentors
        if (_viewerRole == 'student')
          Expanded(
            child: _buildActionChip(
              'Schedule',
              Icons.calendar_today,
              Colors.blue,
              _scheduleSession,
            ),
          ),
        if (_viewerRole == 'student') const SizedBox(width: 12),
        Expanded(
          child: _buildActionChip(
            'Sessions',
            Icons.event_note,
            Colors.green,
            () {
              Navigator.push(
                context,
                MaterialPageRoute(
                  builder: (_) => const StudentMentorshipsScreen(),
                ),
              );
            },
          ),
        ),
      ],
    );
  }

  Widget _buildActionChip(String label, IconData icon, Color color, VoidCallback onTap) {
    return Material(
      color: color.withOpacity(0.1),
      borderRadius: BorderRadius.circular(12),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 12),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(icon, color: color, size: 22),
              const SizedBox(height: 6),
              Text(
                label,
                style: TextStyle(
                  color: color,
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _requestMentorship() async {
    final currentUser = FirebaseAuth.instance.currentUser;
    if (currentUser == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please sign in to request mentorship')),
      );
      return;
    }

    try {
      await FirebaseFirestore.instance.collection('mentorship_requests').add({
        'studentId': currentUser.uid,
        'mentorId': widget.mentorId,
        'mentorName': widget.mentorData['fullName'],
        'studentName': currentUser.displayName ?? 'Student',
        'message': 'I would like to connect with you as my mentor.',
        'status': 'pending',
        'createdAt': FieldValue.serverTimestamp(),
      });

      setState(() => _mentorshipStatus = 'pending');

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Request sent! Wait for mentor approval'), backgroundColor: Colors.green),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error: $e')),
        );
      }
    }
  }

  Future<void> _startConversation() async {
    try {
      final currentUser = FirebaseAuth.instance.currentUser;
      if (currentUser == null) return;

      // Find the approved mentorship request to get the mentorshipId
      final requestQuery = await FirebaseFirestore.instance
          .collection('mentorship_requests')
          .where('studentId', isEqualTo: currentUser.uid)
          .where('mentorId', isEqualTo: widget.mentorId)
          .where('status', isEqualTo: 'approved')
          .limit(1)
          .get();

      if (requestQuery.docs.isEmpty) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Mentorship not found')),
          );
        }
        return;
      }

      // Get the mentorship request document
      final requestDoc = requestQuery.docs.first;
      final requestId = requestDoc.id;
      
      if (mounted) {
        Navigator.push(
          context,
          MaterialPageRoute(
            builder: (_) => MentorshipChatScreen(
              mentorshipId: requestId, // Use the request ID as mentorship ID
              otherUserName: widget.mentorData['fullName'] ?? 'Mentor',
              otherUserId: widget.mentorId,
            ),
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error opening chat: $e')),
        );
      }
    }
  }

  Future<void> _scheduleSession() async {
    try {
      final currentUser = FirebaseAuth.instance.currentUser;
      if (currentUser == null) return;

      // Find the approved mentorship request
      final requestQuery = await FirebaseFirestore.instance
          .collection('mentorship_requests')
          .where('studentId', isEqualTo: currentUser.uid)
          .where('mentorId', isEqualTo: widget.mentorId)
          .where('status', isEqualTo: 'approved')
          .limit(1)
          .get();

      if (requestQuery.docs.isEmpty) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Mentorship not found')),
          );
        }
        return;
      }

      final requestDoc = requestQuery.docs.first;
      final requestId = requestDoc.id;
      
      if (mounted) {
        Navigator.push(
          context,
          MaterialPageRoute(
            builder: (_) => SessionBookingScreen(
              mentorshipId: requestId, // Use the request ID
              mentorId: widget.mentorId,
              mentorName: widget.mentorData['fullName'] ?? 'Mentor',
            ),
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error opening scheduler: $e')),
        );
      }
    }
  }

  Future<void> _pickAndUploadProfilePicture() async {
    final ImagePicker picker = ImagePicker();
    
    // Show bottom sheet to choose source
    final source = await showModalBottomSheet<ImageSource>(
      context: context,
      builder: (BuildContext context) {
        final isDark = Theme.of(context).brightness == Brightness.dark;
        return Container(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                'Choose Profile Picture',
                style: TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.bold,
                  color: isDark ? Colors.white : Colors.black87,
                ),
              ),
              const SizedBox(height: 20),
              ListTile(
                leading: const Icon(Icons.camera_alt, color: Colors.blue),
                title: const Text('Take Photo'),
                onTap: () => Navigator.pop(context, ImageSource.camera),
              ),
              ListTile(
                leading: const Icon(Icons.photo_library, color: Colors.blue),
                title: const Text('Choose from Gallery'),
                onTap: () => Navigator.pop(context, ImageSource.gallery),
              ),
              const SizedBox(height: 10),
            ],
          ),
        );
      },
    );

    if (source == null) return;

    try {
      final XFile? pickedFile = await picker.pickImage(
        source: source,
        maxWidth: 800,
        maxHeight: 800,
        imageQuality: 85,
      );

      if (pickedFile == null) return;

      // Show loading
      if (!mounted) return;
      showDialog(
        context: context,
        barrierDismissible: false,
        builder: (_) => const Center(child: CircularProgressIndicator()),
      );

      // Upload to Firebase Storage
      final File imageFile = File(pickedFile.path);
      final String fileName = 'mentor_${widget.mentorId}_${DateTime.now().millisecondsSinceEpoch}.jpg';
      final Reference storageRef = FirebaseStorage.instance.ref().child('profile_pictures/$fileName');
      
      final UploadTask uploadTask = storageRef.putFile(imageFile);
      final TaskSnapshot snapshot = await uploadTask;
      final String downloadUrl = await snapshot.ref.getDownloadURL();

      // Update Firestore
      await Future.wait([
        FirebaseFirestore.instance.collection('users').doc(widget.mentorId).update({
          'photoUrl': downloadUrl,
          'updatedAt': FieldValue.serverTimestamp(),
        }),
        FirebaseFirestore.instance.collection('mentors').doc(widget.mentorId).update({
          'photoUrl': downloadUrl,
          'updatedAt': FieldValue.serverTimestamp(),
        }),
      ]);

      if (!mounted) return;
      Navigator.pop(context); // Close loading dialog
      
      // Update widget data with new photoUrl
      widget.mentorData['photoUrl'] = downloadUrl;
      widget.mentorData['updatedAt'] = Timestamp.now();
      
      setState(() {}); // Refresh to show new image
      
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Profile picture updated successfully!')),
      );
    } catch (e) {
      if (!mounted) return;
      Navigator.pop(context); // Close loading dialog if open
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Error uploading picture: $e')),
      );
    }
  }

  Widget _buildSection({
    required String title,
    required Widget content,
    IconData? icon,
    VoidCallback? onEdit, // Add edit callback
  }) {
    return Container(
      margin: const EdgeInsets.only(bottom: 16),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Theme.of(context).cardColor,
        borderRadius: BorderRadius.circular(12),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.05),
            blurRadius: 4,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              if (icon != null) ...[
                Icon(icon, size: 20, color: Colors.blue),
                const SizedBox(width: 8),
              ],
              Text(
                title,
                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
              ),
              if (onEdit != null && _isOwnProfile) ...[
                const Spacer(),
                IconButton(
                  icon: const Icon(Icons.edit, size: 18, color: Colors.blue),
                  onPressed: onEdit,
                  padding: EdgeInsets.zero,
                  constraints: const BoxConstraints(),
                ),
              ],
            ],
          ),
          const SizedBox(height: 12),
          content,
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final data = widget.mentorData;
    final fullName = data['fullName'] ?? 'Mentor';
    final bio = data['bio'] ?? '';
    final photoUrl = data['photoUrl'];
    final initial = fullName.isNotEmpty ? fullName[0].toUpperCase() : 'M';

    // Professional info
    final jobTitle = data['currentJobTitle'] ?? '';
    final company = data['currentCompany'] ?? '';
    final professionalBg = data['professionalBackground'] ?? '';
    final linkedIn = data['linkedInProfile'] ?? '';
    
    // Skills/Expertise
    List<String> skills = [];
    final skillsRaw = data['skills'] ?? data['fieldsOfExpertise'];
    if (skillsRaw is List) {
      skills = skillsRaw.map((e) => e.toString()).toList();
    }

    final focus = (data['mentorshipFocus'] as List?)?.map((e) => e.toString()).toList() ?? [];
    final rating = (data['rating'] as num?)?.toDouble() ?? 5.0;
    final menteeCount = data['totalMentees'] ?? 0;
    final sessionsCount = data['sessionsCompleted'] ?? 0;
    final experience = data['yearsOfExperience'] ?? 'N/A';
    final qualification = data['qualification'] ?? '';
    final careerLevel = data['careerLevel'] ?? '';
    
    // Availability
    final availableDays = (data['availableDays'] as List?)?.map((e) => e.toString()).toList() ?? [];
    final preferredTime = data['preferredTime'] ?? '';
    final communicationPrefs = (data['communicationPreferences'] as List?)?.map((e) => e.toString()).toList() ?? [];
    final achievements = data['achievements'] ?? '';

    final isDark = Theme.of(context).brightness == Brightness.dark;
    final scaffoldBg = isDark ? AppColors.darkGradientBottom : Colors.grey[100];

    return Scaffold(
      backgroundColor: scaffoldBg,
      appBar: AppBar(
        title: Text(_isOwnProfile ? 'My Profile' : 'Mentor Profile'),
        backgroundColor: Colors.transparent,
        elevation: 0,
        actions: _isOwnProfile ? [
          IconButton(
            icon: const Icon(Icons.edit),
            onPressed: () async {
              final result = await Navigator.push(
                context,
                MaterialPageRoute(
                  builder: (_) => MentorProfileEditScreen(
                    mentorId: widget.mentorId,
                    mentorData: widget.mentorData,
                  ),
                ),
              );
              if (result == true) {
                setState(() {});
              }
            },
          ),
        ] : null,
      ),
      body: CustomScrollView(
        slivers: [
          // Profile Header Card
          SliverToBoxAdapter(
            child: Container(
              margin: const EdgeInsets.all(16),
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                color: isDark ? AppColors.darkCardBg : Colors.white,
                borderRadius: BorderRadius.circular(16),
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withOpacity(isDark ? 0.3 : 0.1),
                    blurRadius: 8,
                    offset: const Offset(0, 2),
                  ),
                ],
              ),
              child: Row(
                children: [
                  // Avatar (clickable for own profile)
                  GestureDetector(
                    onTap: _isOwnProfile ? _pickAndUploadProfilePicture : null,
                    child: Stack(
                      children: [
                        Container(
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            border: Border.all(color: Colors.blue.withOpacity(0.3), width: 3),
                          ),
                          child: CircleAvatar(
                            radius: 40,
                            backgroundColor: Colors.blue.withOpacity(0.1),
                            backgroundImage: photoUrl != null ? NetworkImage(photoUrl) : null,
                            child: photoUrl == null
                                ? Text(initial, style: const TextStyle(fontSize: 32, fontWeight: FontWeight.bold, color: Colors.blue))
                                : null,
                          ),
                        ),
                        if (_isOwnProfile)
                          Positioned(
                            bottom: 0,
                            right: 0,
                            child: Container(
                              padding: const EdgeInsets.all(4),
                              decoration: BoxDecoration(
                                color: Colors.blue,
                                shape: BoxShape.circle,
                                border: Border.all(color: isDark ? AppColors.darkCardBg : Colors.white, width: 2),
                              ),
                              child: const Icon(Icons.camera_alt, size: 16, color: Colors.white),
                            ),
                          ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 16),
                  // Name & badge
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          fullName,
                          style: TextStyle(
                            fontSize: 22,
                            fontWeight: FontWeight.bold,
                            color: isDark ? Colors.white : Colors.black87,
                          ),
                        ),
                        if (jobTitle.isNotEmpty)
                          Text(
                            jobTitle,
                            style: TextStyle(fontSize: 14, color: Colors.grey[600]),
                          )
                        else if (professionalBg.isNotEmpty)
                          Text(
                            professionalBg.length > 50 ? '${professionalBg.substring(0, 50)}...' : professionalBg,
                            style: TextStyle(fontSize: 14, color: Colors.grey[600]),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          )
                        else if (qualification.isNotEmpty)
                          Text(
                            qualification,
                            style: TextStyle(fontSize: 14, color: Colors.grey[600]),
                          ),
                        if (company.isNotEmpty)
                          Text(
                            company,
                            style: TextStyle(fontSize: 13, color: Colors.grey[600]),
                          ),
                        const SizedBox(height: 6),
                        _buildRoleBadge(light: false),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),

          // Action buttons
          SliverToBoxAdapter(child: _buildActionButtons()),

          // Pending Requests (only for mentor viewing own profile)
          if (_isOwnProfile)
            SliverToBoxAdapter(child: _buildPendingRequestsSection()),

          // Mentee List (only for mentor viewing own profile)
          if (_isOwnProfile)
            SliverToBoxAdapter(child: _buildMenteeListSection()),

          // TabBar
          SliverToBoxAdapter(
            child: Container(
              color: isDark ? AppColors.darkGradientBottom : Colors.grey[100],
              child: TabBar(
                controller: _tabController,
                labelColor: isDark ? Colors.white : Colors.black87,
                unselectedLabelColor: Colors.grey,
                indicatorColor: Colors.blue,
                indicatorWeight: 3,
                tabs: const [
                  Tab(text: 'Profile'),
                  Tab(text: 'Activities'),
                ],
              ),
            ),
          ),

          // TabBarView content
          SliverFillRemaining(
            child: TabBarView(
              controller: _tabController,
              children: [
                // Profile Tab
                SingleChildScrollView(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        // Stats
                        _buildSection(
                          title: 'Mentorship Stats',
                          icon: Icons.bar_chart,
                          content: Row(
                            children: [
                              Expanded(
                                child: _buildStatCard('Rating', rating.toStringAsFixed(1), Icons.star, Colors.amber),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: _buildStatCard('Mentees', '$menteeCount', Icons.people, Colors.blue),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: _buildStatCard('Sessions', '$sessionsCount', Icons.schedule, Colors.purple),
                      ),
                    ],
                  ),
                ),

                // Professional Details
                if (qualification.isNotEmpty || careerLevel.isNotEmpty || experience.toString() != 'N/A')
                  _buildSection(
                    title: 'Professional Details',
                    icon: Icons.work_outline,
                    content: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        if (qualification.isNotEmpty)
                          _buildDetailRow(Icons.school, 'Qualification', qualification),
                        if (careerLevel.isNotEmpty)
                          _buildDetailRow(Icons.trending_up, 'Career Level', careerLevel),
                        if (experience.toString() != 'N/A')
                          _buildDetailRow(Icons.access_time, 'Experience', '$experience years'),
                        if (linkedIn.isNotEmpty)
                          InkWell(
                            onTap: () async {
                              final url = linkedIn.startsWith('http') ? linkedIn : 'https://$linkedIn';
                              // TODO: Launch URL
                              ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(content: Text('LinkedIn: $url')),
                              );
                            },
                            child: Padding(
                              padding: const EdgeInsets.symmetric(vertical: 8),
                              child: Row(
                                children: [
                                  Icon(Icons.link, size: 20, color: Colors.blue.shade700),
                                  const SizedBox(width: 12),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text('LinkedIn', style: TextStyle(fontSize: 12, color: Colors.grey[600])),
                                        Text(
                                          'View Profile',
                                          style: TextStyle(fontSize: 14, color: Colors.blue.shade700, decoration: TextDecoration.underline),
                                        ),
                                      ],
                                    ),
                                  ),
                                  Icon(Icons.open_in_new, size: 16, color: Colors.grey[400]),
                                ],
                              ),
                            ),
                          ),
                      ],
                    ),
                  ),

                // Bio
                if (bio.isNotEmpty)
                  _buildSection(
                    title: 'About',
                    icon: Icons.info_outline,
                    content: Text(bio, style: const TextStyle(height: 1.5)),
                    onEdit: () async {
                      final result = await Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => MentorProfileEditScreen(
                            mentorId: widget.mentorId,
                            mentorData: widget.mentorData,
                            focusSection: 'About',
                          ),
                        ),
                      );
                      if (result == true) setState(() {});
                    },
                  ),

                // Professional Background
                if (professionalBg.isNotEmpty)
                  _buildSection(
                    title: 'Professional Background',
                    icon: Icons.business_center,
                    content: Text(professionalBg, style: const TextStyle(height: 1.5)),
                    onEdit: () async {
                      final result = await Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => MentorProfileEditScreen(
                            mentorId: widget.mentorId,
                            mentorData: widget.mentorData,
                            focusSection: 'Professional Background',
                          ),
                        ),
                      );
                      if (result == true) setState(() {});
                    },
                  ),

                // Expertise
                if (skills.isNotEmpty)
                  _buildSection(
                    title: 'Expertise',
                    icon: Icons.lightbulb_outline,
                    content: Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: skills
                          .map((s) => Chip(
                                label: Text(s, style: const TextStyle(fontSize: 12)),
                                backgroundColor: isDark ? AppColors.darkCardBg : Colors.blue.shade50,
                              ))
                          .toList(),
                    ),
                    onEdit: () async {
                      final result = await Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => MentorProfileEditScreen(
                            mentorId: widget.mentorId,
                            mentorData: widget.mentorData,
                            focusSection: 'Expertise',
                          ),
                        ),
                      );
                      if (result == true) setState(() {});
                    },
                  ),

                // Focus Areas
                if (focus.isNotEmpty)
                  _buildSection(
                    title: 'Mentorship Focus',
                    icon: Icons.track_changes,
                    content: Column(
                      children: focus
                          .map((f) => Padding(
                                padding: const EdgeInsets.only(bottom: 8),
                                child: Row(
                                  children: [
                                    const Icon(Icons.check_circle, color: Colors.green, size: 18),
                                    const SizedBox(width: 8),
                                    Expanded(child: Text(f)),
                                  ],
                                ),
                              ))
                          .toList(),
                    ),
                    onEdit: () async {
                      final result = await Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => MentorProfileEditScreen(
                            mentorId: widget.mentorId,
                            mentorData: widget.mentorData,
                            focusSection: 'Mentorship Focus',
                          ),
                        ),
                      );
                      if (result == true) setState(() {});
                    },
                  ),

                // Availability
                if (availableDays.isNotEmpty || preferredTime.isNotEmpty)
                  _buildSection(
                    title: 'Availability',
                    icon: Icons.calendar_today,
                    content: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        if (availableDays.isNotEmpty) ...[
                          Text('Available Days:', style: TextStyle(fontSize: 12, color: Colors.grey[600], fontWeight: FontWeight.bold)),
                          const SizedBox(height: 6),
                          Wrap(
                            spacing: 6,
                            runSpacing: 6,
                            children: availableDays.map((day) => Container(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                              decoration: BoxDecoration(
                                color: isDark ? AppColors.darkCardBg : Colors.green.shade50,
                                borderRadius: BorderRadius.circular(8),
                                border: Border.all(color: Colors.green.shade200),
                              ),
                              child: Text(day, style: TextStyle(fontSize: 11, color: Colors.green.shade700)),
                            )).toList(),
                          ),
                          const SizedBox(height: 12),
                        ],
                        if (preferredTime.isNotEmpty)
                          _buildDetailRow(Icons.access_time, 'Preferred Time', preferredTime),
                      ],
                    ),
                    onEdit: () async {
                      final result = await Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => MentorProfileEditScreen(
                            mentorId: widget.mentorId,
                            mentorData: widget.mentorData,
                            focusSection: 'Availability',
                          ),
                        ),
                      );
                      if (result == true) setState(() {});
                    },
                  ),

                // Communication Preferences
                if (communicationPrefs.isNotEmpty)
                  _buildSection(
                    title: 'Communication Preferences',
                    icon: Icons.chat_bubble_outline,
                    content: Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: communicationPrefs.map((pref) {
                        IconData icon;
                        switch (pref.toLowerCase()) {
                          case 'video':
                          case 'video call':
                            icon = Icons.videocam;
                            break;
                          case 'audio':
                          case 'voice call':
                            icon = Icons.phone;
                            break;
                          case 'text':
                          case 'chat':
                            icon = Icons.message;
                            break;
                          default:
                            icon = Icons.chat;
                        }
                        return Chip(
                          avatar: Icon(icon, size: 16, color: Colors.purple.shade700),
                          label: Text(pref, style: const TextStyle(fontSize: 12)),
                          backgroundColor: isDark ? AppColors.darkCardBg : Colors.purple.shade50,
                        );
                      }).toList(),
                    ),
                    onEdit: () async {
                      final result = await Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => MentorProfileEditScreen(
                            mentorId: widget.mentorId,
                            mentorData: widget.mentorData,
                            focusSection: 'Communication Preferences',
                          ),
                        ),
                      );
                      if (result == true) setState(() {});
                    },
                  ),

                // Achievements
                if (achievements.isNotEmpty)
                  _buildSection(
                    title: 'Achievements',
                    icon: Icons.emoji_events,
                    content: Text(achievements, style: const TextStyle(height: 1.5)),
                    onEdit: () async {
                      final result = await Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => MentorProfileEditScreen(
                            mentorId: widget.mentorId,
                            mentorData: widget.mentorData,
                            focusSection: 'Achievements',
                          ),
                        ),
                      );
                      if (result == true) setState(() {});
                    },
                  ),

                // Reviews Section
                _buildReviewsSection(),

                // Posts Section (keeping the old one for Profile tab)
                _buildPostsSection(),

                const SizedBox(height: 40),
              ],
            ),
          ),
        ),
                
        // Activities Tab
        _buildActivitiesTab(),
      ],
    ),
  ),
        ],
      ),
    );
  }

  Widget _buildDetailRow(IconData icon, String label, String value) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 20, color: Colors.blue.shade700),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(label, style: TextStyle(fontSize: 12, color: Colors.grey[600])),
                const SizedBox(height: 2),
                Text(value, style: const TextStyle(fontSize: 14)),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildStatCard(String label, String value, IconData icon, Color color) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: isDark ? color.withOpacity(0.2) : color.withOpacity(0.1),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        children: [
          Icon(icon, color: color, size: 24),
          const SizedBox(height: 4),
          Text(
            value,
            style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold, color: color),
          ),
          const SizedBox(height: 2),
          Text(label, style: TextStyle(fontSize: 10, color: Colors.grey[600])),
        ],
      ),
    );
  }

  Widget _buildReviewsSection() {
    return StreamBuilder<QuerySnapshot>(
      stream: FirebaseFirestore.instance
          .collection('mentor_reviews')
          .where('mentorId', isEqualTo: widget.mentorId)
          .orderBy('createdAt', descending: true)
          .limit(10)
          .snapshots(),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return _buildSection(
            title: 'Reviews',
            icon: Icons.rate_review,
            content: const Center(child: CircularProgressIndicator()),
          );
        }

        if (!snapshot.hasData || snapshot.data!.docs.isEmpty) {
          return _buildSection(
            title: 'Reviews',
            icon: Icons.rate_review,
            content: Text(
              'No reviews yet',
              style: TextStyle(color: Colors.grey[600], fontSize: 14),
            ),
          );
        }

        final reviews = snapshot.data!.docs;
        
        return _buildSection(
          title: 'Reviews (${reviews.length})',
          icon: Icons.rate_review,
          content: Column(
            children: reviews.map((doc) {
              final reviewData = doc.data() as Map<String, dynamic>;
              final studentName = reviewData['studentName'] ?? 'Anonymous';
              final rating = (reviewData['rating'] as num?)?.toDouble() ?? 5.0;
              final reviewText = reviewData['text'] ?? '';
              final createdAt = reviewData['createdAt'] as Timestamp?;
              
              return Container(
                margin: const EdgeInsets.only(bottom: 12),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.grey.shade50,
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: Colors.grey.shade200),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        CircleAvatar(
                          radius: 16,
                          backgroundColor: Colors.blue.shade100,
                          child: Text(
                            studentName[0].toUpperCase(),
                            style: TextStyle(color: Colors.blue.shade700, fontSize: 14, fontWeight: FontWeight.bold),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                studentName,
                                style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                              ),
                              if (createdAt != null)
                                Text(
                                  _formatDate(createdAt),
                                  style: TextStyle(fontSize: 11, color: Colors.grey[600]),
                                ),
                            ],
                          ),
                        ),
                        Row(
                          children: List.generate(5, (index) {
                            return Icon(
                              index < rating.round() ? Icons.star : Icons.star_border,
                              color: Colors.amber,
                              size: 16,
                            );
                          }),
                        ),
                      ],
                    ),
                    if (reviewText.isNotEmpty) ...[
                      const SizedBox(height: 8),
                      Text(
                        reviewText,
                        style: const TextStyle(fontSize: 13, height: 1.4),
                      ),
                    ],
                  ],
                ),
              );
            }).toList(),
          ),
        );
      },
    );
  }

  Widget _buildPendingRequestsSection() {
    print('=== Building Pending Requests Section ===');
    print('_isOwnProfile: $_isOwnProfile');
    print('mentorId: ${widget.mentorId}');
    print('currentUserId: ${FirebaseAuth.instance.currentUser?.uid}');
    
    return StreamBuilder<QuerySnapshot>(
      stream: FirebaseFirestore.instance
          .collection('mentorship_requests')
          .where('mentorId', isEqualTo: widget.mentorId)
          .where('status', isEqualTo: 'pending')
          .orderBy('createdAt', descending: true)
          .snapshots(),
      builder: (context, snapshot) {
        print('>>> REQUESTS STREAMBUILDER <<<');
        print('Connection state: ${snapshot.connectionState}');
        print('Has data: ${snapshot.hasData}');
        print('Has error: ${snapshot.hasError}');
        if (snapshot.hasError) {
          print('Error: ${snapshot.error}');
        }
        if (snapshot.hasData) {
          print('Docs count: ${snapshot.data!.docs.length}');
          if (snapshot.data!.docs.isNotEmpty) {
            print('First doc data: ${snapshot.data!.docs.first.data()}');
          } else {
            // Debug: Check if ANY requests exist for this mentor (any status)
            FirebaseFirestore.instance
                .collection('mentorship_requests')
                .where('mentorId', isEqualTo: widget.mentorId)
                .get()
                .then((anyRequests) {
              print('>>> Total requests (any status) for this mentorId: ${anyRequests.docs.length}');
              if (anyRequests.docs.isNotEmpty) {
                print('>>> Sample request: ${anyRequests.docs.first.data()}');
              }
            });
          }
        }
        
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const SizedBox.shrink();
        }

        if (!snapshot.hasData || snapshot.data!.docs.isEmpty) {
          print('>>> No pending requests found');
          return const SizedBox.shrink();
        }

        final requests = snapshot.data!.docs;
        final isDark = Theme.of(context).brightness == Brightness.dark;

        return ListView.separated(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          padding: const EdgeInsets.symmetric(vertical: 8),
          itemCount: requests.length,
          separatorBuilder: (_, __) => Divider(
            height: 1,
            color: isDark ? Colors.grey.shade800 : Colors.grey.shade200,
          ),
          itemBuilder: (context, index) {
            final doc = requests[index];
            final data = doc.data() as Map<String, dynamic>;
            final studentId = data['studentId'] ?? '';
            final studentName = data['studentName'] ?? 'Unknown Student';
            final message = data['message'] ?? '';
            final createdAt = data['createdAt'] as Timestamp?;
            final initial = studentName.isNotEmpty ? studentName[0].toUpperCase() : 'S';

            return InkWell(
              onTap: () {
                Navigator.pushNamed(
                  context,
                  '/profile/view',
                  arguments: studentId,
                );
              },
              child: Container(
                color: isDark ? AppColors.darkCardBg : Colors.white,
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                child: Row(
                  children: [
                    // Avatar
                    CircleAvatar(
                      radius: 28,
                      backgroundColor: isDark ? Colors.blue.shade900 : Colors.blue.shade100,
                      child: Text(
                        initial,
                        style: TextStyle(
                          color: isDark ? Colors.blue.shade200 : Colors.blue.shade700,
                          fontSize: 18,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ),
                    const SizedBox(width: 12),
                    // Content
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            studentName,
                            style: TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.w600,
                              color: isDark ? Colors.white : Colors.black87,
                            ),
                          ),
                          const SizedBox(height: 2),
                          if (message.isNotEmpty)
                            Text(
                              message,
                              style: TextStyle(
                                fontSize: 14,
                                color: isDark ? Colors.grey.shade400 : Colors.grey.shade700,
                              ),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            )
                          else
                            Text(
                              'Mentorship request',
                              style: TextStyle(
                                fontSize: 14,
                                color: isDark ? Colors.grey.shade500 : Colors.grey.shade600,
                              ),
                            ),
                          const SizedBox(height: 2),
                          Text(
                            createdAt != null ? _formatDate(createdAt) : '',
                            style: TextStyle(
                              fontSize: 12,
                              color: isDark ? Colors.grey.shade500 : Colors.grey.shade600,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 12),
                    // Action buttons - circular icons
                    Row(
                      children: [
                        // Decline button
                        InkWell(
                          onTap: () => _handleRequest(doc.id, 'rejected'),
                          borderRadius: BorderRadius.circular(24),
                          child: Container(
                            width: 44,
                            height: 44,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              border: Border.all(
                                color: isDark ? Colors.grey.shade700 : Colors.grey.shade400,
                                width: 1.5,
                              ),
                            ),
                            child: Icon(
                              Icons.close,
                              color: isDark ? Colors.grey.shade400 : Colors.grey.shade700,
                              size: 22,
                            ),
                          ),
                        ),
                        const SizedBox(width: 12),
                        // Accept button
                        InkWell(
                          onTap: () => _handleRequest(doc.id, 'approved'),
                          borderRadius: BorderRadius.circular(24),
                          child: Container(
                            width: 44,
                            height: 44,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              border: Border.all(
                                color: isDark ? Colors.blue.shade400 : Colors.blue.shade600,
                                width: 1.5,
                              ),
                            ),
                            child: Icon(
                              Icons.check,
                              color: isDark ? Colors.blue.shade400 : Colors.blue.shade600,
                              size: 22,
                            ),
                          ),
                        ),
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

  Future<void> _handleRequest(String requestId, String status) async {
    try {
      await FirebaseFirestore.instance
          .collection('mentorship_requests')
          .doc(requestId)
          .update({'status': status});

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(status == 'approved' ? 'Request accepted!' : 'Request declined'),
            backgroundColor: status == 'approved' ? Colors.green : Colors.orange,
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error: $e')),
        );
      }
    }
  }

  Widget _buildMenteeListSection() {
    print('=== Building Mentee List Section ===');
    print('_isOwnProfile: $_isOwnProfile');
    print('mentorId: ${widget.mentorId}');
    
    return StreamBuilder<QuerySnapshot>(
      stream: FirebaseFirestore.instance
          .collection('mentorship_requests')
          .where('mentorId', isEqualTo: widget.mentorId)
          .where('status', isEqualTo: 'approved')
          .snapshots(),
      builder: (context, snapshot) {
        print('>>> MENTEE LIST STREAMBUILDER <<<');
        print('Connection state: ${snapshot.connectionState}');
        print('Has data: ${snapshot.hasData}');
        print('Has error: ${snapshot.hasError}');
        if (snapshot.hasError) {
          print('Error: ${snapshot.error}');
        }
        if (snapshot.hasData) {
          print('Mentee docs count: ${snapshot.data!.docs.length}');
          if (snapshot.data!.docs.isNotEmpty) {
            print('First mentee data: ${snapshot.data!.docs.first.data()}');
          }
        }
        
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const SizedBox.shrink();
        }

        if (!snapshot.hasData || snapshot.data!.docs.isEmpty) {
          print('>>> No approved mentees found');
          return const SizedBox.shrink();
        }

        final mentees = snapshot.data!.docs;
        final isDark = Theme.of(context).brightness == Brightness.dark;
        final displayMentees = mentees.take(3).toList(); // Show only 3
        final hasMore = mentees.length > 3;

        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Header (Tappable)
            InkWell(
              onTap: () {
                Navigator.push(
                  context,
                  MaterialPageRoute(
                    builder: (_) => const MentorDashboardScreen(),
                  ),
                );
              },
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
                child: Row(
                  children: [
                    Icon(Icons.people, color: isDark ? Colors.blue.shade400 : Colors.blue.shade700, size: 20),
                    const SizedBox(width: 8),
                    Text(
                      'My Mentees',
                      style: TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.bold,
                        color: isDark ? Colors.white : Colors.black87,
                      ),
                    ),
                    const SizedBox(width: 8),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                      decoration: BoxDecoration(
                        color: isDark ? Colors.blue.shade900 : Colors.blue.shade50,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Text(
                        '${mentees.length}',
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.bold,
                          color: isDark ? Colors.blue.shade200 : Colors.blue.shade700,
                        ),
                      ),
                    ),
                    const Spacer(),
                    Icon(Icons.chevron_right, color: isDark ? Colors.blue.shade400 : Colors.blue.shade700, size: 20),
                  ],
                ),
              ),
            ),
            // Mentee List (max 3)
            ListView.separated(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              padding: const EdgeInsets.symmetric(vertical: 8),
              itemCount: displayMentees.length,
              separatorBuilder: (_, __) => Divider(
                height: 1,
                color: isDark ? Colors.grey.shade800 : Colors.grey.shade200,
              ),
              itemBuilder: (context, index) {
                final doc = displayMentees[index];
                final data = doc.data() as Map<String, dynamic>;
                final studentId = data['studentId'] ?? '';
                final studentName = data['studentName'] ?? 'Unknown Student';
                final updatedAt = data['updatedAt'] as Timestamp?;
                final initial = studentName.isNotEmpty ? studentName[0].toUpperCase() : 'S';

                return InkWell(
                  onTap: () {
                    Navigator.pushNamed(
                      context,
                      '/profile/view',
                      arguments: studentId,
                    );
                  },
                  child: Container(
                    color: isDark ? const Color(0xFF1E1E1E) : Colors.white,
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                    child: Row(
                      children: [
                        // Avatar
                        CircleAvatar(
                          radius: 24,
                          backgroundColor: isDark ? Colors.green.shade900 : Colors.green.shade100,
                          child: Text(
                            initial,
                            style: TextStyle(
                              color: isDark ? Colors.green.shade200 : Colors.green.shade700,
                              fontSize: 16,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                        ),
                        const SizedBox(width: 12),
                        // Content
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                studentName,
                                style: TextStyle(
                                  fontSize: 15,
                                  fontWeight: FontWeight.w600,
                                  color: isDark ? Colors.white : Colors.black87,
                                ),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                updatedAt != null ? 'Accepted ${_formatDate(updatedAt)}' : 'Mentee',
                                style: TextStyle(
                                  fontSize: 13,
                                  color: isDark ? Colors.grey.shade500 : Colors.grey.shade600,
                                ),
                              ),
                            ],
                          ),
                        ),
                        Icon(
                          Icons.chevron_right,
                          color: isDark ? Colors.grey.shade600 : Colors.grey.shade400,
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
            // View All Button
            if (hasMore)
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
                child: SizedBox(
                  width: double.infinity,
                  child: OutlinedButton.icon(
                    onPressed: () {
                      Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => const MentorDashboardScreen(),
                        ),
                      );
                    },
                    icon: Icon(Icons.group, color: isDark ? Colors.blue.shade400 : Colors.blue.shade700),
                    label: Text(
                      'View All Mentees (${mentees.length})',
                      style: TextStyle(color: isDark ? Colors.blue.shade400 : Colors.blue.shade700),
                    ),
                    style: OutlinedButton.styleFrom(
                      side: BorderSide(color: isDark ? Colors.blue.shade400 : Colors.blue.shade700),
                      padding: const EdgeInsets.symmetric(vertical: 12),
                    ),
                  ),
                ),
              ),
          ],
        );
      },
    );
  }

  Widget _buildPostsSection() {
    return StreamBuilder<QuerySnapshot>(
      stream: FirebaseFirestore.instance
          .collection('posts')
          .where('authorId', isEqualTo: widget.mentorId)
          .orderBy('createdAt', descending: true)
          .limit(10)
          .snapshots(),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return _buildSection(
            title: 'Posts',
            icon: Icons.article,
            content: const Center(child: CircularProgressIndicator()),
          );
        }

        if (!snapshot.hasData || snapshot.data!.docs.isEmpty) {
          return _buildSection(
            title: 'Posts',
            icon: Icons.article,
            content: Text(
              'No posts yet',
              style: TextStyle(color: Colors.grey[600], fontSize: 14),
            ),
          );
        }

        final posts = snapshot.data!.docs;
        final isDark = Theme.of(context).brightness == Brightness.dark;

        return _buildSection(
          title: 'Posts (${posts.length})',
          icon: Icons.article,
          content: Column(
            children: posts.map((doc) {
              final postData = doc.data() as Map<String, dynamic>;
              final content = postData['content'] ?? '';
              final createdAt = postData['createdAt'] as Timestamp?;
              final likesCount = (postData['likes'] as List?)?.length ?? 0;
              final commentsCount = postData['commentsCount'] ?? 0;

              return InkWell(
                onTap: () {
                  // Navigate to post detail
                  Navigator.pushNamed(
                    context,
                    '/post/detail',
                    arguments: {'postId': doc.id},
                  );
                },
                child: Container(
                  margin: const EdgeInsets.only(bottom: 12),
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: isDark ? Colors.grey.shade900 : Colors.grey.shade50,
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(color: isDark ? Colors.grey.shade700 : Colors.grey.shade200),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        content,
                        style: TextStyle(
                          fontSize: 14,
                          color: isDark ? Colors.white : Colors.black87,
                          height: 1.4,
                        ),
                        maxLines: 3,
                        overflow: TextOverflow.ellipsis,
                      ),
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          Icon(Icons.favorite_border, size: 16, color: Colors.grey[600]),
                          const SizedBox(width: 4),
                          Text(
                            '$likesCount',
                            style: TextStyle(fontSize: 12, color: Colors.grey[600]),
                          ),
                          const SizedBox(width: 16),
                          Icon(Icons.comment_outlined, size: 16, color: Colors.grey[600]),
                          const SizedBox(width: 4),
                          Text(
                            '$commentsCount',
                            style: TextStyle(fontSize: 12, color: Colors.grey[600]),
                          ),
                          const Spacer(),
                          if (createdAt != null)
                            Text(
                              _formatDate(createdAt),
                              style: TextStyle(fontSize: 11, color: Colors.grey[600]),
                            ),
                        ],
                      ),
                    ],
                  ),
                ),
              );
            }).toList(),
        ),
      );
    },
  );
}

String _formatDate(Timestamp timestamp) {
  final date = timestamp.toDate();
  final now = DateTime.now();
  final diff = now.difference(date);
  
  if (diff.inDays > 365) return '${(diff.inDays / 365).floor()}y ago';
  if (diff.inDays > 30) return '${(diff.inDays / 30).floor()}mo ago';
  if (diff.inDays > 0) return '${diff.inDays}d ago';
  if (diff.inHours > 0) return '${diff.inHours}h ago';
  if (diff.inMinutes > 0) return '${diff.inMinutes}m ago';
  return 'Just now';
}

// Activities Tab
Widget _buildActivitiesTab() {
  final isDark = Theme.of(context).brightness == Brightness.dark;
  
  return StreamBuilder<QuerySnapshot>(
    stream: FirebaseFirestore.instance
        .collection('posts')
        .where('authorId', isEqualTo: widget.mentorId)
        .orderBy('createdAt', descending: true)
        .limit(20)
        .snapshots(),
    builder: (context, snapshot) {
      if (snapshot.connectionState == ConnectionState.waiting) {
        return const Center(child: CircularProgressIndicator());
      }

      if (!snapshot.hasData || snapshot.data!.docs.isEmpty) {
        return Center(
          child: Padding(
            padding: const EdgeInsets.all(32),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(Icons.article_outlined, size: 64, color: Colors.grey[400]),
                const SizedBox(height: 16),
                Text(
                  _isOwnProfile ? 'No posts yet' : 'No posts to show',
                  style: TextStyle(fontSize: 16, color: Colors.grey[600]),
                ),
                if (_isOwnProfile) ...[
                  const SizedBox(height: 8),
                  Text(
                    'Share your knowledge with the community',
                    style: TextStyle(fontSize: 14, color: Colors.grey[500]),
                    textAlign: TextAlign.center,
                  ),
                ],
              ],
            ),
          ),
        );
      }

      final posts = snapshot.data!.docs;

      return ListView.separated(
        padding: const EdgeInsets.all(16),
        itemCount: posts.length,
        separatorBuilder: (_, __) => const SizedBox(height: 12),
        itemBuilder: (context, index) {
          final post = posts[index];
          final data = post.data() as Map<String, dynamic>;
          
          final text = data['text'] as String? ?? '';
          final postType = data['postType'] as String? ?? 'text';
          final imageUrl = data['imageUrl'] as String?;
          final createdAt = data['createdAt'] as Timestamp?;
          final likesCount = data['likeCount'] as int? ?? 0;
          final commentsCount = data['commentCount'] as int? ?? 0;
          
          // Get type-specific info
          IconData typeIcon;
          String typeLabel;
          Color typeColor;
          
          switch (postType) {
            case 'image':
              typeIcon = Icons.image;
              typeLabel = 'Photo';
              typeColor = Colors.purple;
              break;
            case 'poll':
              typeIcon = Icons.poll;
              typeLabel = 'Poll';
              typeColor = Colors.blue;
              break;
            case 'quiz':
              typeIcon = Icons.quiz;
              typeLabel = 'Quiz';
              typeColor = Colors.orange;
              break;
            default:
              typeIcon = Icons.article;
              typeLabel = 'Post';
              typeColor = Colors.green;
          }
          
          return Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: isDark ? const Color(0xFF1E1E1E) : Colors.white,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(
                color: isDark ? Colors.grey.shade800 : Colors.grey.shade200,
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Post type badge
                Row(
                  children: [
                    Icon(typeIcon, size: 16, color: typeColor),
                    const SizedBox(width: 6),
                    Text(
                      typeLabel,
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: typeColor,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                
                // Image preview for image posts
                if (postType == 'image' && imageUrl != null) ...[
                  ClipRRect(
                    borderRadius: BorderRadius.circular(8),
                    child: Image.network(
                      imageUrl,
                      width: double.infinity,
                      height: 150,
                      fit: BoxFit.cover,
                      errorBuilder: (_, __, ___) => Container(
                        height: 150,
                        color: Colors.grey.shade300,
                        child: const Icon(Icons.broken_image, size: 40),
                      ),
                    ),
                  ),
                  if (text.isNotEmpty) const SizedBox(height: 12),
                ],
                
                // Poll question for polls
                if (postType == 'poll' && data['pollQuestion'] != null) ...[
                  Text(
                    data['pollQuestion'],
                    style: TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w600,
                      color: isDark ? Colors.white : Colors.black87,
                    ),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Icon(Icons.how_to_vote, size: 14, color: Colors.grey[600]),
                      const SizedBox(width: 4),
                      Text(
                        '${(data['pollOptions'] as List?)?.length ?? 0} options',
                        style: TextStyle(fontSize: 12, color: Colors.grey[600]),
                      ),
                    ],
                  ),
                ] else if (postType == 'quiz' && text.isNotEmpty) ...[
                  // Quiz question
                  Text(
                    text,
                    style: TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w600,
                      color: isDark ? Colors.white : Colors.black87,
                    ),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Icon(Icons.help_outline, size: 14, color: Colors.grey[600]),
                      const SizedBox(width: 4),
                      Text(
                        '${(data['quizOptions'] as List?)?.length ?? 0} options',
                        style: TextStyle(fontSize: 12, color: Colors.grey[600]),
                      ),
                    ],
                  ),
                ] else if (text.isNotEmpty) ...[
                  // Regular text content
                  Text(
                    text,
                    style: TextStyle(
                      fontSize: 14,
                      color: isDark ? Colors.grey.shade300 : Colors.grey.shade700,
                      height: 1.5,
                    ),
                    maxLines: 4,
                    overflow: TextOverflow.ellipsis,
                  ),
                ],
                
                const SizedBox(height: 12),
                Row(
                  children: [
                    Icon(Icons.favorite_border, size: 16, color: Colors.grey[600]),
                    const SizedBox(width: 4),
                    Text(
                      '$likesCount',
                      style: TextStyle(fontSize: 12, color: Colors.grey[600]),
                    ),
                    const SizedBox(width: 16),
                    Icon(Icons.comment_outlined, size: 16, color: Colors.grey[600]),
                    const SizedBox(width: 4),
                    Text(
                      '$commentsCount',
                      style: TextStyle(fontSize: 12, color: Colors.grey[600]),
                    ),
                    const Spacer(),
                    if (createdAt != null)
                      Text(
                        _formatDate(createdAt),
                        style: TextStyle(fontSize: 11, color: Colors.grey[500]),
                      ),
                  ],
                ),
              ],
            ),
          );
        },
      );
    },
  );
}
}
