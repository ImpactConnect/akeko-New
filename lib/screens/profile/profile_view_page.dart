import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import '../../services/user_service.dart';

class ProfileViewPage extends StatefulWidget {
  final String userId;
  
  const ProfileViewPage({super.key, required this.userId});

  @override
  State<ProfileViewPage> createState() => _ProfileViewPageState();
}

class _ProfileViewPageState extends State<ProfileViewPage> {
  Map<String, dynamic>? _userData;
  Map<String, dynamic>? _viewerData;
  bool _isLoading = true;
  int _postsCount = 0;
  int _commentsCount = 0;
  
  bool get _isOwnProfile => 
      FirebaseAuth.instance.currentUser?.uid == widget.userId;

  String get _viewedRole {
    final role = (_userData?['role'] ?? 'student').toString().toLowerCase();
    return role == 'admin' ? 'mentor' : role;
  }
  String get _viewerRole {
    final role = (_viewerData?['role'] ?? 'student').toString().toLowerCase();
    return role == 'admin' ? 'mentor' : role;
  }

  @override
  void initState() {
    super.initState();
    _loadUserData();
  }

  // Fast initial load - just the main user data
  Future<void> _loadUserData() async {
    setState(() => _isLoading = true);
    
    try {
      // DEBUG: Print the userId being used
      debugPrint('ProfileViewPage: Loading user data for userId: ${widget.userId}');
      
      // Load viewed user data - this is the critical path
      final doc = await FirebaseFirestore.instance
          .collection('users')
          .doc(widget.userId)
          .get();
      
      // DEBUG: Check if document exists and print data
      debugPrint('ProfileViewPage: Document exists: ${doc.exists}');
      debugPrint('ProfileViewPage: Document data: ${doc.data()}');
      
      if (mounted) {
        setState(() {
          _userData = doc.data();
          _isLoading = false;
        });
      }
      
      // Load secondary data in background (non-blocking)
      _loadSecondaryData();
    } catch (e) {
      debugPrint('ProfileViewPage: Error loading user data: $e');
      if (mounted) {
        setState(() => _isLoading = false);
      }
    }
  }

  // Background load - stats and viewer data
  Future<void> _loadSecondaryData() async {
    // Load viewer data (current user) - for action buttons
    final currentUid = FirebaseAuth.instance.currentUser?.uid;
    if (currentUid != null && currentUid != widget.userId) {
      try {
        final viewerDoc = await FirebaseFirestore.instance
            .collection('users')
            .doc(currentUid)
            .get();
        if (mounted) {
          setState(() => _viewerData = viewerDoc.data());
        }
      } catch (_) {}
    }
    
    // Load posts count in background
    try {
      final postsQuery = await FirebaseFirestore.instance
          .collection('posts')
          .where('authorId', isEqualTo: widget.userId)
          .count()
          .get();
      
      if (mounted) {
        setState(() => _postsCount = postsQuery.count ?? 0);
      }
    } catch (_) {
      // Fail silently - stats are not critical
    }
  }

  // ==================== ROLE BADGE ====================
  Widget _buildRoleBadge(String? role, {bool light = false}) {
    if (role == null || role.isEmpty) return const SizedBox.shrink();
    
    Color backgroundColor;
    Color textColor;
    String label;
    IconData icon;

    switch (role.toLowerCase()) {
      case 'admin':
      case 'mentor':
        backgroundColor = light ? Colors.white.withOpacity(0.2) : Colors.blue.shade50;
        textColor = light ? Colors.white : Colors.blue.shade700;
        label = 'Mentor';
        icon = Icons.person;
        break;
      case 'tutor':
        backgroundColor = light ? Colors.white.withOpacity(0.2) : Colors.orange.shade50;
        textColor = light ? Colors.white : Colors.orange.shade700;
        label = 'Tutor';
        icon = Icons.school;
        break;
      case 'student':
      default:
        backgroundColor = light ? Colors.white.withOpacity(0.2) : Colors.green.shade50;
        textColor = light ? Colors.white : Colors.green.shade700;
        label = 'Student';
        icon = Icons.menu_book;
        break;
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: backgroundColor,
        borderRadius: BorderRadius.circular(12),
        border: light ? Border.all(color: Colors.white.withOpacity(0.3)) : null,
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 14, color: textColor),
          const SizedBox(width: 4),
          Text(
            label,
            style: TextStyle(
              color: textColor,
              fontSize: 12,
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
      ),
    );
  }

  // ==================== EDIT DIALOGS ====================
  Future<void> _editBio() async {
    final controller = TextEditingController(text: _userData?['bio'] ?? '');
    final result = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Edit Bio'),
        content: TextField(
          controller: controller,
          maxLines: 4,
          decoration: const InputDecoration(
            hintText: 'Tell us about yourself...',
            border: OutlineInputBorder(),
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          ElevatedButton(
            onPressed: () => Navigator.pop(ctx, controller.text),
            child: const Text('Save'),
          ),
        ],
      ),
    );
    
    if (result != null) {
      await UserService().upsertUser(uid: widget.userId, data: {'bio': result});
      _loadUserData();
    }
  }

  Future<void> _editSkills() async {
    final currentSkills = (_userData?['skills'] as List?)?.map((e) => e.toString()).toList() ?? [];
    final controller = TextEditingController(text: currentSkills.join(', '));
    
    final result = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(_viewedRole == 'mentor' ? 'Edit Expertise' : 
                    _viewedRole == 'tutor' ? 'Edit Subjects' : 'Edit Skills'),
        content: TextField(
          controller: controller,
          maxLines: 3,
          decoration: InputDecoration(
            hintText: _viewedRole == 'mentor' 
                ? 'Enter expertise areas separated by commas...'
                : _viewedRole == 'tutor'
                    ? 'Enter subjects you teach separated by commas...'
                    : 'Enter skills separated by commas...',
            border: const OutlineInputBorder(),
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          ElevatedButton(
            onPressed: () => Navigator.pop(ctx, controller.text),
            child: const Text('Save'),
          ),
        ],
      ),
    );
    
    if (result != null) {
      final skills = result.split(',').map((s) => s.trim()).where((s) => s.isNotEmpty).toList();
      await UserService().upsertUser(uid: widget.userId, data: {'skills': skills});
      _loadUserData();
    }
  }

  Future<void> _editDetails() async {
    final institutionController = TextEditingController(text: _userData?['institution'] ?? '');
    final courseController = TextEditingController(text: _userData?['course'] ?? '');
    final companyController = TextEditingController(text: _userData?['company'] ?? '');
    final titleController = TextEditingController(text: _userData?['jobTitle'] ?? '');
    
    final result = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Edit Details'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (_viewedRole == 'mentor') ...[
                TextField(
                  controller: companyController,
                  decoration: const InputDecoration(labelText: 'Company/Organization'),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: titleController,
                  decoration: const InputDecoration(labelText: 'Job Title'),
                ),
              ] else ...[
                TextField(
                  controller: institutionController,
                  decoration: const InputDecoration(labelText: 'Institution'),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: courseController,
                  decoration: const InputDecoration(labelText: 'Course/Program'),
                ),
              ],
            ],
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          ElevatedButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Save'),
          ),
        ],
      ),
    );
    
    if (result == true) {
      final data = _viewedRole == 'mentor' 
          ? {'company': companyController.text.trim(), 'jobTitle': titleController.text.trim()}
          : {'institution': institutionController.text.trim(), 'course': courseController.text.trim()};
      await UserService().upsertUser(uid: widget.userId, data: data);
      _loadUserData();
    }
  }

  // ==================== SECTION BUILDERS ====================
  Widget _buildSection({
    required String title,
    required Widget content,
    VoidCallback? onEdit,
    IconData? icon,
  }) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final cardColor = isDark ? const Color(0xFF1E1E1E) : Colors.white;
    final shadowColor = isDark ? Colors.black.withOpacity(0.3) : Colors.grey.withOpacity(0.08);
    
    return Container(
      margin: const EdgeInsets.only(bottom: 16),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: cardColor,
        borderRadius: BorderRadius.circular(16),
        boxShadow: [BoxShadow(color: shadowColor, blurRadius: 8, offset: const Offset(0, 2))],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              if (icon != null) ...[
                Icon(icon, size: 20, color: Theme.of(context).primaryColor),
                const SizedBox(width: 10),
              ],
              Expanded(
                child: Text(title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
              ),
              if (onEdit != null && _isOwnProfile)
                TextButton.icon(
                  onPressed: onEdit,
                  icon: const Icon(Icons.edit, size: 16),
                  label: const Text('Edit'),
                  style: TextButton.styleFrom(foregroundColor: Theme.of(context).primaryColor),
                ),
            ],
          ),
          const SizedBox(height: 12),
          content,
        ],
      ),
    );
  }

  Widget _buildDetailRow(IconData icon, String label, String value) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(
              color: Theme.of(context).primaryColor.withOpacity(0.1),
              borderRadius: BorderRadius.circular(8),
            ),
            child: Icon(icon, size: 18, color: Theme.of(context).primaryColor),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(label, style: TextStyle(fontSize: 11, color: Colors.grey[500])),
                Text(value, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500)),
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
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: isDark ? color.withOpacity(0.2) : color.withOpacity(0.1),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        children: [
          Icon(icon, color: color, size: 28),
          const SizedBox(height: 8),
          Text(
            value,
            style: TextStyle(fontSize: 24, fontWeight: FontWeight.bold, color: color),
          ),
          const SizedBox(height: 4),
          Text(label, style: TextStyle(fontSize: 12, color: Colors.grey[600])),
        ],
      ),
    );
  }

  Widget _buildSkillChip(String skill, Color color) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
      decoration: BoxDecoration(
        color: isDark ? color.withOpacity(0.3) : color.withOpacity(0.1),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Text(skill, style: TextStyle(color: color, fontSize: 13)),
    );
  }

  // ==================== ROLE-SPECIFIC CONTENT ====================
  Widget _buildRoleSpecificStats() {
    final role = _viewedRole;
    
    if (role == 'mentor') {
      final menteeCount = _userData?['menteeCount'] ?? 0;
      final rating = (_userData?['mentorRating'] ?? 0.0).toDouble();
      final sessionsCount = _userData?['sessionsCompleted'] ?? 0;
      
      return _buildSection(
        title: 'Mentorship Stats',
        icon: Icons.bar_chart,
        content: Row(
          children: [
            Expanded(child: _buildStatCard('Mentees', '$menteeCount', Icons.people, Colors.blue)),
            const SizedBox(width: 12),
            Expanded(child: _buildStatCard('Rating', rating > 0 ? rating.toStringAsFixed(1) : '--', Icons.star, Colors.amber)),
            const SizedBox(width: 12),
            Expanded(child: _buildStatCard('Sessions', '$sessionsCount', Icons.videocam, Colors.green)),
          ],
        ),
      );
    } else if (role == 'tutor') {
      final studentsHelped = _userData?['studentsHelped'] ?? 0;
      final rating = (_userData?['tutorRating'] ?? 0.0).toDouble();
      final sessionsCount = _userData?['sessionsCompleted'] ?? 0;
      
      return _buildSection(
        title: 'Tutoring Stats',
        icon: Icons.bar_chart,
        content: Row(
          children: [
            Expanded(child: _buildStatCard('Students', '$studentsHelped', Icons.school, Colors.orange)),
            const SizedBox(width: 12),
            Expanded(child: _buildStatCard('Rating', rating > 0 ? rating.toStringAsFixed(1) : '--', Icons.star, Colors.amber)),
            const SizedBox(width: 12),
            Expanded(child: _buildStatCard('Sessions', '$sessionsCount', Icons.schedule, Colors.purple)),
          ],
        ),
      );
    } else {
      // Student stats
      return _buildSection(
        title: 'Activity',
        icon: Icons.bar_chart,
        content: Row(
          children: [
            Expanded(child: _buildStatCard('Posts', '$_postsCount', Icons.article, Colors.green)),
            const SizedBox(width: 12),
            Expanded(child: _buildStatCard('Comments', '$_commentsCount', Icons.chat, Colors.blue)),
          ],
        ),
      );
    }
  }

  Widget _buildAvailabilitySection() {
    final role = _viewedRole;
    if (role != 'mentor' && role != 'tutor') return const SizedBox.shrink();
    
    // Only show to students or own profile
    if (!_isOwnProfile && _viewerRole != 'student') return const SizedBox.shrink();
    
    final isOpen = role == 'mentor' 
        ? (_userData?['openForMentorship'] ?? false)
        : (_userData?['openForTutoring'] ?? false);
    
    return _buildSection(
      title: 'Availability',
      icon: Icons.event_available,
      content: Row(
        children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            decoration: BoxDecoration(
              color: isOpen ? Colors.green.shade50 : Colors.grey.shade100,
              borderRadius: BorderRadius.circular(20),
              border: Border.all(color: isOpen ? Colors.green : Colors.grey.shade300),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  isOpen ? Icons.check_circle : Icons.cancel,
                  size: 18,
                  color: isOpen ? Colors.green : Colors.grey,
                ),
                const SizedBox(width: 8),
                Text(
                  isOpen 
                      ? (role == 'mentor' ? 'Open for Mentorship' : 'Available for Tutoring')
                      : 'Currently Unavailable',
                  style: TextStyle(
                    color: isOpen ? Colors.green.shade700 : Colors.grey.shade600,
                    fontWeight: FontWeight.w500,
                  ),
                ),
              ],
            ),
          ),
          if (_isOwnProfile) ...[
            const Spacer(),
            Switch(
              value: isOpen,
              onChanged: (val) async {
                final field = role == 'mentor' ? 'openForMentorship' : 'openForTutoring';
                await UserService().upsertUser(uid: widget.userId, data: {field: val});
                _loadUserData();
              },
            ),
          ],
        ],
      ),
    );
  }

  // ==================== MENTOR FOCUS AREAS ====================
  static const List<String> _mentorFocusOptions = [
    'Career Development',
    'Scholarship Applications',
    'Exam Preparation',
    'Study Abroad',
    'Skill Development',
    'Entrepreneurship',
    'Academic Research',
    'Interview Prep',
    'Resume Building',
    'Networking',
  ];

  Widget _buildMentorFocusSection() {
    if (_viewedRole != 'mentor') return const SizedBox.shrink();
    
    final focusRaw = _userData?['mentorshipFocus'];
    List<String> focusAreas = [];
    if (focusRaw is List) {
      focusAreas = focusRaw.map((e) => e.toString()).toList();
    }
    
    final isDark = Theme.of(context).brightness == Brightness.dark;
    
    return _buildSection(
      title: 'Areas of Focus',
      icon: Icons.track_changes,
      onEdit: _editMentorFocus,
      content: focusAreas.isNotEmpty
          ? Wrap(
              spacing: 8,
              runSpacing: 8,
              children: focusAreas.map((area) => Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                decoration: BoxDecoration(
                  color: isDark ? Colors.blue.shade900.withOpacity(0.3) : Colors.blue.shade50,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: Colors.blue.shade300),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(Icons.check_circle, size: 14, color: Colors.blue.shade600),
                    const SizedBox(width: 6),
                    Text(area, style: TextStyle(color: Colors.blue.shade700, fontSize: 13)),
                  ],
                ),
              )).toList(),
            )
          : Text('• No focus areas specified', style: TextStyle(color: Colors.grey[500], fontSize: 14)),
    );
  }

  Future<void> _editMentorFocus() async {
    final currentItems = (_userData?['mentorshipFocus'] as List?)?.map((e) => e.toString()).toList() ?? [];
    final selectedItems = Set<String>.from(currentItems);
    
    final result = await showDialog<Set<String>>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: const Text('Mentorship Focus Areas'),
          content: SizedBox(
            width: double.maxFinite,
            child: SingleChildScrollView(
              child: Wrap(
                spacing: 8,
                runSpacing: 8,
                children: _mentorFocusOptions.map((option) {
                  final isSelected = selectedItems.contains(option);
                  return FilterChip(
                    label: Text(option, style: const TextStyle(fontSize: 12)),
                    selected: isSelected,
                    onSelected: (selected) {
                      setDialogState(() {
                        if (selected) selectedItems.add(option);
                        else selectedItems.remove(option);
                      });
                    },
                    selectedColor: Colors.blue.shade100,
                    checkmarkColor: Colors.blue.shade700,
                  );
                }).toList(),
              ),
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            ElevatedButton(onPressed: () => Navigator.pop(ctx, selectedItems), child: const Text('Save')),
          ],
        ),
      ),
    );
    
    if (result != null) {
      await UserService().upsertUser(uid: widget.userId, data: {'mentorshipFocus': result.toList()});
      _loadUserData();
    }
  }

  // ==================== MENTOR AVAILABILITY SCHEDULE ====================
  Widget _buildAvailabilityScheduleSection() {
    if (_viewedRole != 'mentor' && _viewedRole != 'tutor') return const SizedBox.shrink();
    
    // Check both availabilitySchedule (new format) and registration fields (old format)
    final availRaw = _userData?['availabilitySchedule'];
    Map<String, dynamic> schedule = {};
    if (availRaw is Map) {
      schedule = Map<String, dynamic>.from(availRaw);
    }
    
    // Get days from either source
    List<String> days = (schedule['days'] as List?)?.map((e) => e.toString()).toList() ?? [];
    if (days.isEmpty) {
      // Fallback to registration field
      final regDays = _userData?['availableDays'];
      if (regDays is List) days = regDays.map((e) => e.toString()).toList();
    }
    
    // Get time slot from either source
    String timeSlot = schedule['timeSlot'] as String? ?? '';
    if (timeSlot.isEmpty) {
      // Fallback to registration field
      timeSlot = _userData?['preferredTime'] as String? ?? '';
    }
    
    // Get communication modes from either source
    List<String> modes = (schedule['communicationModes'] as List?)?.map((e) => e.toString()).toList() ?? [];
    if (modes.isEmpty) {
      // Fallback to registration field
      final regModes = _userData?['communicationPreferences'];
      if (regModes is List) modes = regModes.map((e) => e.toString()).toList();
    }
    
    final isDark = Theme.of(context).brightness == Brightness.dark;
    
    return _buildSection(
      title: 'Availability Schedule',
      icon: Icons.schedule,
      onEdit: _editAvailabilitySchedule,
      content: days.isNotEmpty || timeSlot.isNotEmpty || modes.isNotEmpty
          ? Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (days.isNotEmpty) ...[
                  Text('Days:', style: TextStyle(fontSize: 12, color: Colors.grey[600])),
                  const SizedBox(height: 4),
                  Wrap(
                    spacing: 6,
                    children: days.map((d) => Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                      decoration: BoxDecoration(
                        color: isDark ? Colors.green.shade900.withOpacity(0.3) : Colors.green.shade50,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Text(d, style: TextStyle(fontSize: 12, color: Colors.green.shade700)),
                    )).toList(),
                  ),
                ],
                if (timeSlot.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Icon(Icons.access_time, size: 16, color: Colors.grey[600]),
                      const SizedBox(width: 6),
                      Text(timeSlot, style: TextStyle(fontSize: 13, color: isDark ? Colors.white70 : Colors.black87)),
                    ],
                  ),
                ],
                if (modes.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 6,
                    children: modes.map((m) => Chip(
                      label: Text(m, style: const TextStyle(fontSize: 11)),
                      avatar: Icon(_getCommunicationIcon(m), size: 14),
                      visualDensity: VisualDensity.compact,
                      backgroundColor: isDark ? Colors.grey[800] : Colors.grey[100],
                    )).toList(),
                  ),
                ],
              ],
            )
          : Text('• No schedule set', style: TextStyle(color: Colors.grey[500], fontSize: 14)),
    );
  }

  IconData _getCommunicationIcon(String mode) {
    switch (mode.toLowerCase()) {
      case 'video call': return Icons.videocam;
      case 'voice call': return Icons.phone;
      case 'chat': return Icons.chat;
      case 'in-person': return Icons.people;
      default: return Icons.message;
    }
  }

  Future<void> _editAvailabilitySchedule() async {
    final availRaw = _userData?['availabilitySchedule'];
    Map<String, dynamic> schedule = {};
    if (availRaw is Map) schedule = Map<String, dynamic>.from(availRaw);
    
    final allDays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    final allModes = ['Video Call', 'Voice Call', 'Chat', 'In-Person'];
    final timeSlots = ['Morning (8AM-12PM)', 'Afternoon (12PM-5PM)', 'Evening (5PM-9PM)', 'Flexible'];
    
    final selectedDays = Set<String>.from((schedule['days'] as List?)?.map((e) => e.toString()) ?? []);
    String selectedTime = schedule['timeSlot'] as String? ?? '';
    final selectedModes = Set<String>.from((schedule['communicationModes'] as List?)?.map((e) => e.toString()) ?? []);
    
    final result = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: const Text('Availability Schedule'),
          content: SizedBox(
            width: double.maxFinite,
            child: SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Text('Available Days:', style: TextStyle(fontWeight: FontWeight.w600)),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: allDays.map((day) {
                      final isSelected = selectedDays.contains(day);
                      return FilterChip(
                        label: Text(day.substring(0, 3), style: const TextStyle(fontSize: 11)),
                        selected: isSelected,
                        onSelected: (s) => setDialogState(() => s ? selectedDays.add(day) : selectedDays.remove(day)),
                        selectedColor: Colors.green.shade100,
                      );
                    }).toList(),
                  ),
                  const SizedBox(height: 16),
                  const Text('Preferred Time:', style: TextStyle(fontWeight: FontWeight.w600)),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: timeSlots.map((time) {
                      final isSelected = selectedTime == time;
                      return ChoiceChip(
                        label: Text(time, style: const TextStyle(fontSize: 11)),
                        selected: isSelected,
                        onSelected: (s) => setDialogState(() => selectedTime = s ? time : ''),
                        selectedColor: Colors.blue.shade100,
                      );
                    }).toList(),
                  ),
                  const SizedBox(height: 16),
                  const Text('Communication Modes:', style: TextStyle(fontWeight: FontWeight.w600)),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 6,
                    children: allModes.map((mode) {
                      final isSelected = selectedModes.contains(mode);
                      return FilterChip(
                        label: Text(mode, style: const TextStyle(fontSize: 11)),
                        selected: isSelected,
                        onSelected: (s) => setDialogState(() => s ? selectedModes.add(mode) : selectedModes.remove(mode)),
                        selectedColor: Colors.purple.shade100,
                      );
                    }).toList(),
                  ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            ElevatedButton(
              onPressed: () => Navigator.pop(ctx, {
                'days': selectedDays.toList(),
                'timeSlot': selectedTime,
                'communicationModes': selectedModes.toList(),
              }),
              child: const Text('Save'),
            ),
          ],
        ),
      ),
    );
    
    if (result != null) {
      await UserService().upsertUser(uid: widget.userId, data: {'availabilitySchedule': result});
      _loadUserData();
    }
  }

  // ==================== MENTOR EXPERIENCE & QUALIFICATIONS ====================
  Widget _buildExperienceSection() {
    if (_viewedRole != 'mentor') return const SizedBox.shrink();
    
    final yearsExp = _userData?['yearsOfExperience'] as String? ?? '';
    final qualification = _userData?['qualification'] as String? ?? '';
    final careerLevel = _userData?['careerLevel'] as String? ?? '';
    
    final isDark = Theme.of(context).brightness == Brightness.dark;
    
    return _buildSection(
      title: 'Experience & Qualifications',
      icon: Icons.workspace_premium,
      onEdit: _editExperience,
      content: (yearsExp.isNotEmpty || qualification.isNotEmpty || careerLevel.isNotEmpty)
          ? Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (yearsExp.isNotEmpty)
                  _buildDetailRow(Icons.timeline, 'Years of Experience', yearsExp),
                if (careerLevel.isNotEmpty)
                  _buildDetailRow(Icons.trending_up, 'Career Level', careerLevel),
                if (qualification.isNotEmpty)
                  _buildDetailRow(Icons.school, 'Qualification', qualification),
              ],
            )
          : Text('• No experience details added', style: TextStyle(color: Colors.grey[500], fontSize: 14)),
    );
  }

  Future<void> _editExperience() async {
    final expOptions = ['0-2 years', '3-5 years', '5-10 years', '10+ years'];
    final levelOptions = ['Entry Level', 'Mid Level', 'Senior', 'Lead/Manager', 'Executive'];
    
    String selectedExp = _userData?['yearsOfExperience'] as String? ?? '';
    String selectedLevel = _userData?['careerLevel'] as String? ?? '';
    final qualController = TextEditingController(text: _userData?['qualification'] as String? ?? '');
    
    final result = await showDialog<Map<String, String>>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: const Text('Experience & Qualifications'),
          content: SizedBox(
            width: double.maxFinite,
            child: SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Text('Years of Experience:', style: TextStyle(fontWeight: FontWeight.w600)),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    children: expOptions.map((exp) => ChoiceChip(
                      label: Text(exp, style: const TextStyle(fontSize: 12)),
                      selected: selectedExp == exp,
                      onSelected: (s) => setDialogState(() => selectedExp = s ? exp : ''),
                    )).toList(),
                  ),
                  const SizedBox(height: 16),
                  const Text('Career Level:', style: TextStyle(fontWeight: FontWeight.w600)),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: levelOptions.map((level) => ChoiceChip(
                      label: Text(level, style: const TextStyle(fontSize: 12)),
                      selected: selectedLevel == level,
                      onSelected: (s) => setDialogState(() => selectedLevel = s ? level : ''),
                    )).toList(),
                  ),
                  const SizedBox(height: 16),
                  const Text('Highest Qualification:', style: TextStyle(fontWeight: FontWeight.w600)),
                  TextField(
                    controller: qualController,
                    decoration: const InputDecoration(hintText: 'e.g., MBA, PhD, B.Sc'),
                  ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            ElevatedButton(
              onPressed: () => Navigator.pop(ctx, {
                'yearsOfExperience': selectedExp,
                'careerLevel': selectedLevel,
                'qualification': qualController.text.trim(),
              }),
              child: const Text('Save'),
            ),
          ],
        ),
      ),
    );
    
    if (result != null) {
      await UserService().upsertUser(uid: widget.userId, data: result);
      _loadUserData();
    }
  }

  // ==================== MENTOR REVIEWS & TESTIMONIALS ====================
  Widget _buildReviewsSection() {
    if (_viewedRole != 'mentor') return const SizedBox.shrink();
    
    final isDark = Theme.of(context).brightness == Brightness.dark;
    
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF1E1E1E) : Colors.white,
        borderRadius: BorderRadius.circular(16),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(isDark ? 0.3 : 0.05),
            blurRadius: 10,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.rate_review, color: Colors.amber.shade600, size: 20),
              const SizedBox(width: 8),
              const Text('Reviews', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
              const Spacer(),
              if (!_isOwnProfile)
                TextButton.icon(
                  onPressed: () => _writeReview(),
                  icon: const Icon(Icons.edit, size: 16),
                  label: const Text('Write Review'),
                ),
            ],
          ),
          const SizedBox(height: 12),
          SizedBox(
            height: 150,
            child: StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
              stream: FirebaseFirestore.instance
                  .collection('mentor_reviews')
                  .where('mentorId', isEqualTo: widget.userId)
                  .orderBy('createdAt', descending: true)
                  .limit(5)
                  .snapshots(),
              builder: (context, snapshot) {
                if (snapshot.connectionState == ConnectionState.waiting) {
                  return const Center(child: CircularProgressIndicator());
                }
                
                final reviews = snapshot.data?.docs ?? [];
                if (reviews.isEmpty) {
                  return Center(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(Icons.star_border, size: 40, color: Colors.grey[400]),
                        const SizedBox(height: 8),
                        Text('No reviews yet', style: TextStyle(color: Colors.grey[500])),
                      ],
                    ),
                  );
                }
                
                return ListView.builder(
                  scrollDirection: Axis.horizontal,
                  itemCount: reviews.length,
                  itemBuilder: (context, index) {
                    final review = reviews[index].data();
                    final rating = (review['rating'] ?? 0).toDouble();
                    final text = review['text'] as String? ?? '';
                    final studentName = review['studentName'] as String? ?? 'Anonymous';
                    
                    return Container(
                      width: 220,
                      margin: const EdgeInsets.only(right: 12),
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: isDark ? Colors.grey[850] : Colors.amber.shade50,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: Colors.amber.shade200),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              ...List.generate(5, (i) => Icon(
                                i < rating ? Icons.star : Icons.star_border,
                                size: 16,
                                color: Colors.amber.shade600,
                              )),
                            ],
                          ),
                          const SizedBox(height: 8),
                          Expanded(
                            child: Text(
                              text.isNotEmpty ? '"$text"' : 'No comment',
                              style: TextStyle(fontSize: 13, color: isDark ? Colors.white70 : Colors.black87, fontStyle: FontStyle.italic),
                              maxLines: 4,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                          const SizedBox(height: 8),
                          Text(
                            '- $studentName',
                            style: TextStyle(fontSize: 12, color: Colors.grey[600], fontWeight: FontWeight.w500),
                          ),
                        ],
                      ),
                    );
                  },
                );
              },
            ),
          ),
        ],
      ),
    );
  }

  Future<void> _writeReview() async {
    final currentUserId = FirebaseAuth.instance.currentUser?.uid;
    if (currentUserId == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please sign in to write a review')),
      );
      return;
    }
    
    double rating = 5;
    final textController = TextEditingController();
    
    final result = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: const Text('Write a Review'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text('How would you rate this mentor?'),
              const SizedBox(height: 12),
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: List.generate(5, (i) => IconButton(
                  icon: Icon(i < rating ? Icons.star : Icons.star_border, color: Colors.amber, size: 32),
                  onPressed: () => setDialogState(() => rating = (i + 1).toDouble()),
                )),
              ),
              const SizedBox(height: 16),
              TextField(
                controller: textController,
                decoration: const InputDecoration(
                  labelText: 'Your review (optional)',
                  hintText: 'Share your experience...',
                  border: OutlineInputBorder(),
                ),
                maxLines: 3,
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            ElevatedButton(
              onPressed: () => Navigator.pop(ctx, {'rating': rating, 'text': textController.text.trim()}),
              child: const Text('Submit'),
            ),
          ],
        ),
      ),
    );
    
    if (result != null) {
      // Get current user's name
      final userDoc = await FirebaseFirestore.instance.collection('users').doc(currentUserId).get();
      final studentName = userDoc.data()?['fullName'] ?? 'Anonymous';
      
      await FirebaseFirestore.instance.collection('mentor_reviews').add({
        'mentorId': widget.userId,
        'studentId': currentUserId,
        'studentName': studentName,
        'rating': result['rating'],
        'text': result['text'],
        'createdAt': FieldValue.serverTimestamp(),
      });
      
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Review submitted! Thank you.')),
        );
      }
    }
  }

  // ==================== LOOKING FOR SECTION ====================
  static const List<String> _opportunityOptions = [
    'Scholarship',
    'Internship',
    'Fellowship',
    'Job',
    'Mentorship',
    'Tutoring',
  ];

  Widget _buildLookingForSection() {
    final lookingForRaw = _userData?['lookingFor'];
    List<String> lookingFor = [];
    if (lookingForRaw is List) {
      lookingFor = lookingForRaw.map((e) => e.toString()).toList();
    }
    
    final isDark = Theme.of(context).brightness == Brightness.dark;
    
    return _buildSection(
      title: 'Looking For',
      icon: Icons.search,
      onEdit: _editLookingFor,
      content: lookingFor.isNotEmpty
          ? Wrap(
              spacing: 8,
              runSpacing: 8,
              children: lookingFor.map((item) => Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                decoration: BoxDecoration(
                  color: isDark ? Colors.purple.shade900.withOpacity(0.3) : Colors.purple.shade50,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: Colors.purple.shade200),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(_getOpportunityIcon(item), size: 16, color: Colors.purple.shade600),
                    const SizedBox(width: 6),
                    Text(item, style: TextStyle(color: Colors.purple.shade700, fontSize: 13)),
                  ],
                ),
              )).toList(),
            )
          : Text(
              '• Not specified',
              style: TextStyle(color: Colors.grey[500], fontSize: 14),
            ),
    );
  }

  IconData _getOpportunityIcon(String item) {
    switch (item.toLowerCase()) {
      case 'scholarship': return Icons.school;
      case 'internship': return Icons.work;
      case 'fellowship': return Icons.card_giftcard;
      case 'job': return Icons.business_center;
      case 'mentorship': return Icons.handshake;
      case 'tutoring': return Icons.menu_book;
      default: return Icons.star;
    }
  }

  Future<void> _editLookingFor() async {
    final currentItems = (_userData?['lookingFor'] as List?)?.map((e) => e.toString()).toList() ?? [];
    final selectedItems = Set<String>.from(currentItems);
    
    final result = await showDialog<Set<String>>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: const Text('What are you looking for?'),
          content: SizedBox(
            width: double.maxFinite,
            child: Wrap(
              spacing: 8,
              runSpacing: 8,
              children: _opportunityOptions.map((option) {
                final isSelected = selectedItems.contains(option);
                return FilterChip(
                  label: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(_getOpportunityIcon(option), size: 16),
                      const SizedBox(width: 6),
                      Text(option),
                    ],
                  ),
                  selected: isSelected,
                  onSelected: (selected) {
                    setDialogState(() {
                      if (selected) {
                        selectedItems.add(option);
                      } else {
                        selectedItems.remove(option);
                      }
                    });
                  },
                  selectedColor: Colors.purple.shade100,
                  checkmarkColor: Colors.purple.shade700,
                );
              }).toList(),
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            ElevatedButton(
              onPressed: () => Navigator.pop(ctx, selectedItems),
              child: const Text('Save'),
            ),
          ],
        ),
      ),
    );
    
    if (result != null) {
      await UserService().upsertUser(uid: widget.userId, data: {'lookingFor': result.toList()});
      _loadUserData();
    }
  }

  // ==================== CERTIFICATIONS SECTION ====================
  Widget _buildCertificationsSection() {
    if (_viewedRole != 'student') return const SizedBox.shrink();
    
    final certsRaw = _userData?['certifications'];
    List<Map<String, dynamic>> certs = [];
    if (certsRaw is List) {
      certs = certsRaw.map((e) => Map<String, dynamic>.from(e as Map)).toList();
    }
    
    final isDark = Theme.of(context).brightness == Brightness.dark;
    
    return _buildSection(
      title: 'Certifications',
      icon: Icons.verified_user,
      onEdit: _editCertifications,
      content: certs.isNotEmpty
          ? Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: certs.map((cert) => Container(
                margin: const EdgeInsets.only(bottom: 8),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: isDark ? Colors.teal.shade900.withOpacity(0.3) : Colors.teal.shade50,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: Colors.teal.shade200),
                ),
                child: Row(
                  children: [
                    Icon(Icons.card_membership, color: Colors.teal.shade600, size: 24),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(cert['name'] ?? '', style: TextStyle(fontWeight: FontWeight.w600, color: isDark ? Colors.white : Colors.black87)),
                          if (cert['issuer']?.isNotEmpty == true)
                            Text(cert['issuer'], style: TextStyle(fontSize: 12, color: Colors.grey[600])),
                        ],
                      ),
                    ),
                    if (cert['date']?.isNotEmpty == true)
                      Text(cert['date'], style: TextStyle(fontSize: 11, color: Colors.grey[500])),
                  ],
                ),
              )).toList(),
            )
          : Text('• No certifications added', style: TextStyle(color: Colors.grey[500], fontSize: 14)),
    );
  }

  Future<void> _editCertifications() async {
    final certsRaw = _userData?['certifications'];
    List<Map<String, dynamic>> certs = [];
    if (certsRaw is List) {
      certs = certsRaw.map((e) => Map<String, dynamic>.from(e as Map)).toList();
    }
    
    final nameController = TextEditingController();
    final issuerController = TextEditingController();
    final dateController = TextEditingController();
    
    final result = await showDialog<List<Map<String, dynamic>>>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: const Text('Certifications'),
          content: SizedBox(
            width: double.maxFinite,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (certs.isNotEmpty)
                  ...certs.asMap().entries.map((entry) => ListTile(
                    dense: true,
                    title: Text(entry.value['name'] ?? ''),
                    subtitle: Text(entry.value['issuer'] ?? ''),
                    trailing: IconButton(
                      icon: const Icon(Icons.delete, size: 20),
                      onPressed: () => setDialogState(() => certs.removeAt(entry.key)),
                    ),
                  )),
                const Divider(),
                TextField(controller: nameController, decoration: const InputDecoration(labelText: 'Certificate Name')),
                TextField(controller: issuerController, decoration: const InputDecoration(labelText: 'Issuing Organization')),
                TextField(controller: dateController, decoration: const InputDecoration(labelText: 'Date (e.g., 2023)')),
                const SizedBox(height: 8),
                TextButton.icon(
                  onPressed: () {
                    if (nameController.text.trim().isNotEmpty) {
                      setDialogState(() {
                        certs.add({
                          'name': nameController.text.trim(),
                          'issuer': issuerController.text.trim(),
                          'date': dateController.text.trim(),
                        });
                        nameController.clear();
                        issuerController.clear();
                        dateController.clear();
                      });
                    }
                  },
                  icon: const Icon(Icons.add),
                  label: const Text('Add Certificate'),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            ElevatedButton(onPressed: () => Navigator.pop(ctx, certs), child: const Text('Save')),
          ],
        ),
      ),
    );
    
    if (result != null) {
      await UserService().upsertUser(uid: widget.userId, data: {'certifications': result});
      _loadUserData();
    }
  }

  // ==================== ACHIEVEMENTS SECTION ====================
  Widget _buildAchievementsSection() {
    if (_viewedRole != 'student') return const SizedBox.shrink();
    
    final achievementsRaw = _userData?['achievements'];
    List<Map<String, dynamic>> achievements = [];
    if (achievementsRaw is List) {
      achievements = achievementsRaw.map((e) => Map<String, dynamic>.from(e as Map)).toList();
    }
    
    final isDark = Theme.of(context).brightness == Brightness.dark;
    
    return _buildSection(
      title: 'Achievements',
      icon: Icons.emoji_events,
      onEdit: _editAchievements,
      content: achievements.isNotEmpty
          ? Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: achievements.map((a) => Container(
                margin: const EdgeInsets.only(bottom: 8),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: isDark ? Colors.amber.shade900.withOpacity(0.3) : Colors.amber.shade50,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: Colors.amber.shade200),
                ),
                child: Row(
                  children: [
                    Icon(Icons.star, color: Colors.amber.shade600, size: 24),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(a['title'] ?? '', style: TextStyle(fontWeight: FontWeight.w600, color: isDark ? Colors.white : Colors.black87)),
                          if (a['description']?.isNotEmpty == true)
                            Text(a['description'], style: TextStyle(fontSize: 12, color: Colors.grey[600])),
                        ],
                      ),
                    ),
                    if (a['date']?.isNotEmpty == true)
                      Text(a['date'], style: TextStyle(fontSize: 11, color: Colors.grey[500])),
                  ],
                ),
              )).toList(),
            )
          : Text('• No achievements added', style: TextStyle(color: Colors.grey[500], fontSize: 14)),
    );
  }

  Future<void> _editAchievements() async {
    final achievementsRaw = _userData?['achievements'];
    List<Map<String, dynamic>> achievements = [];
    if (achievementsRaw is List) {
      achievements = achievementsRaw.map((e) => Map<String, dynamic>.from(e as Map)).toList();
    }
    
    final titleController = TextEditingController();
    final descController = TextEditingController();
    final dateController = TextEditingController();
    
    final result = await showDialog<List<Map<String, dynamic>>>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: const Text('Achievements'),
          content: SizedBox(
            width: double.maxFinite,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (achievements.isNotEmpty)
                  ...achievements.asMap().entries.map((entry) => ListTile(
                    dense: true,
                    title: Text(entry.value['title'] ?? ''),
                    subtitle: Text(entry.value['description'] ?? ''),
                    trailing: IconButton(
                      icon: const Icon(Icons.delete, size: 20),
                      onPressed: () => setDialogState(() => achievements.removeAt(entry.key)),
                    ),
                  )),
                const Divider(),
                TextField(controller: titleController, decoration: const InputDecoration(labelText: 'Achievement Title')),
                TextField(controller: descController, decoration: const InputDecoration(labelText: 'Description (optional)')),
                TextField(controller: dateController, decoration: const InputDecoration(labelText: 'Year (e.g., 2023)')),
                const SizedBox(height: 8),
                TextButton.icon(
                  onPressed: () {
                    if (titleController.text.trim().isNotEmpty) {
                      setDialogState(() {
                        achievements.add({
                          'title': titleController.text.trim(),
                          'description': descController.text.trim(),
                          'date': dateController.text.trim(),
                        });
                        titleController.clear();
                        descController.clear();
                        dateController.clear();
                      });
                    }
                  },
                  icon: const Icon(Icons.add),
                  label: const Text('Add Achievement'),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            ElevatedButton(onPressed: () => Navigator.pop(ctx, achievements), child: const Text('Save')),
          ],
        ),
      ),
    );
    
    if (result != null) {
      await UserService().upsertUser(uid: widget.userId, data: {'achievements': result});
      _loadUserData();
    }
  }

  // ==================== SCHOLARSHIP PREFERENCES ====================
  static const List<String> _scholarshipOptions = [
    'Full-Funded Scholarship',
    'Partial Scholarship',
    'Local Scholarship',
    'Abroad Scholarship',
    'Student Grant',
    'Tuition Waiver',
    'Research Grant',
    'Fellowship',
    'Work-Study Program',
    'Sports Scholarship',
    'Merit-Based Scholarship',
    'Need-Based Scholarship',
  ];

  Widget _buildScholarshipPreferencesSection() {
    if (_viewedRole != 'student') return const SizedBox.shrink();
    
    final prefsRaw = _userData?['scholarshipPreferences'];
    List<String> prefs = [];
    if (prefsRaw is List) {
      prefs = prefsRaw.map((e) => e.toString()).toList();
    }
    
    final isDark = Theme.of(context).brightness == Brightness.dark;
    
    return _buildSection(
      title: 'Scholarship Preferences',
      icon: Icons.school_outlined,
      onEdit: _editScholarshipPreferences,
      content: prefs.isNotEmpty
          ? Wrap(
              spacing: 8,
              runSpacing: 8,
              children: prefs.map((p) => Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                decoration: BoxDecoration(
                  color: isDark ? Colors.blue.shade900.withOpacity(0.3) : Colors.blue.shade50,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: Colors.blue.shade200),
                ),
                child: Text(p, style: TextStyle(color: Colors.blue.shade700, fontSize: 12)),
              )).toList(),
            )
          : Text('• No preferences set', style: TextStyle(color: Colors.grey[500], fontSize: 14)),
    );
  }

  Future<void> _editScholarshipPreferences() async {
    final currentItems = (_userData?['scholarshipPreferences'] as List?)?.map((e) => e.toString()).toList() ?? [];
    final selectedItems = Set<String>.from(currentItems);
    
    final result = await showDialog<Set<String>>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: const Text('Scholarship Preferences'),
          content: SizedBox(
            width: double.maxFinite,
            child: SingleChildScrollView(
              child: Wrap(
                spacing: 8,
                runSpacing: 8,
                children: _scholarshipOptions.map((option) {
                  final isSelected = selectedItems.contains(option);
                  return FilterChip(
                    label: Text(option, style: const TextStyle(fontSize: 12)),
                    selected: isSelected,
                    onSelected: (selected) {
                      setDialogState(() {
                        if (selected) selectedItems.add(option);
                        else selectedItems.remove(option);
                      });
                    },
                    selectedColor: Colors.blue.shade100,
                    checkmarkColor: Colors.blue.shade700,
                  );
                }).toList(),
              ),
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            ElevatedButton(onPressed: () => Navigator.pop(ctx, selectedItems), child: const Text('Save')),
          ],
        ),
      ),
    );
    
    if (result != null) {
      await UserService().upsertUser(uid: widget.userId, data: {'scholarshipPreferences': result.toList()});
      _loadUserData();
    }
  }

  // ==================== MENTORSHIP PREFERENCES ====================
  static const List<String> _mentorshipTypeOptions = [
    'Career Mentorship',
    'Scholarship Mentorship',
    'Exam Mentorship',
    'Skill Mentorship',
    'Academic Mentorship',
    'Entrepreneurship Mentorship',
    'Research Mentorship',
    'Study Abroad Mentorship',
  ];

  static const List<String> _examTypeOptions = [
    'WAEC', 'JAMB', 'NECO', 'GRE', 'GMAT', 'TOEFL', 'IELTS', 'SAT', 'ACT', 'LSAT', 'MCAT',
  ];

  Widget _buildMentorshipPreferencesSection() {
    if (_viewedRole != 'student') return const SizedBox.shrink();
    
    final prefsRaw = _userData?['mentorshipPreferences'];
    Map<String, dynamic> prefs = {};
    if (prefsRaw is Map) {
      prefs = Map<String, dynamic>.from(prefsRaw);
    }
    
    final types = (prefs['types'] as List?)?.map((e) => e.toString()).toList() ?? [];
    final examTypes = (prefs['examTypes'] as List?)?.map((e) => e.toString()).toList() ?? [];
    final skillAreas = (prefs['skillAreas'] as List?)?.map((e) => e.toString()).toList() ?? [];
    
    final isDark = Theme.of(context).brightness == Brightness.dark;
    
    return _buildSection(
      title: 'Mentorship Preferences',
      icon: Icons.people_outline,
      onEdit: _editMentorshipPreferences,
      content: types.isNotEmpty || examTypes.isNotEmpty || skillAreas.isNotEmpty
          ? Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (types.isNotEmpty)
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: types.map((t) => Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                      decoration: BoxDecoration(
                        color: isDark ? Colors.green.shade900.withOpacity(0.3) : Colors.green.shade50,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: Colors.green.shade200),
                      ),
                      child: Text(t, style: TextStyle(color: Colors.green.shade700, fontSize: 12)),
                    )).toList(),
                  ),
                if (examTypes.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 6,
                    children: [
                      Text('Exams: ', style: TextStyle(fontSize: 12, color: Colors.grey[600])),
                      ...examTypes.map((e) => Chip(
                        label: Text(e, style: const TextStyle(fontSize: 11)),
                        backgroundColor: Colors.orange.shade100,
                        visualDensity: VisualDensity.compact,
                        padding: EdgeInsets.zero,
                      )),
                    ],
                  ),
                ],
                if (skillAreas.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 6,
                    children: [
                      Text('Skills: ', style: TextStyle(fontSize: 12, color: Colors.grey[600])),
                      ...skillAreas.map((s) => Chip(
                        label: Text(s, style: const TextStyle(fontSize: 11)),
                        backgroundColor: Colors.purple.shade100,
                        visualDensity: VisualDensity.compact,
                        padding: EdgeInsets.zero,
                      )),
                    ],
                  ),
                ],
              ],
            )
          : Text('• No preferences set', style: TextStyle(color: Colors.grey[500], fontSize: 14)),
    );
  }

  Future<void> _editMentorshipPreferences() async {
    final prefsRaw = _userData?['mentorshipPreferences'];
    Map<String, dynamic> prefs = {};
    if (prefsRaw is Map) prefs = Map<String, dynamic>.from(prefsRaw);
    
    final selectedTypes = Set<String>.from((prefs['types'] as List?)?.map((e) => e.toString()) ?? []);
    final selectedExamTypes = Set<String>.from((prefs['examTypes'] as List?)?.map((e) => e.toString()) ?? []);
    final skillAreasController = TextEditingController(
      text: (prefs['skillAreas'] as List?)?.join(', ') ?? '',
    );
    
    final result = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: const Text('Mentorship Preferences'),
          content: SizedBox(
            width: double.maxFinite,
            child: SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Text('Mentorship Types:', style: TextStyle(fontWeight: FontWeight.w600)),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: _mentorshipTypeOptions.map((option) {
                      final isSelected = selectedTypes.contains(option);
                      return FilterChip(
                        label: Text(option, style: const TextStyle(fontSize: 11)),
                        selected: isSelected,
                        onSelected: (selected) {
                          setDialogState(() {
                            if (selected) selectedTypes.add(option);
                            else selectedTypes.remove(option);
                          });
                        },
                        selectedColor: Colors.green.shade100,
                      );
                    }).toList(),
                  ),
                  if (selectedTypes.contains('Exam Mentorship')) ...[
                    const SizedBox(height: 16),
                    const Text('Exam Types:', style: TextStyle(fontWeight: FontWeight.w600)),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 6,
                      runSpacing: 6,
                      children: _examTypeOptions.map((exam) {
                        final isSelected = selectedExamTypes.contains(exam);
                        return FilterChip(
                          label: Text(exam, style: const TextStyle(fontSize: 10)),
                          selected: isSelected,
                          onSelected: (selected) {
                            setDialogState(() {
                              if (selected) selectedExamTypes.add(exam);
                              else selectedExamTypes.remove(exam);
                            });
                          },
                          selectedColor: Colors.orange.shade100,
                          visualDensity: VisualDensity.compact,
                        );
                      }).toList(),
                    ),
                  ],
                  if (selectedTypes.contains('Skill Mentorship')) ...[
                    const SizedBox(height: 16),
                    const Text('Skill Areas:', style: TextStyle(fontWeight: FontWeight.w600)),
                    TextField(
                      controller: skillAreasController,
                      decoration: const InputDecoration(
                        hintText: 'e.g., Python, Data Science, UI/UX',
                        helperText: 'Separate with commas',
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            ElevatedButton(
              onPressed: () {
                final skillAreas = skillAreasController.text
                    .split(',')
                    .map((s) => s.trim())
                    .where((s) => s.isNotEmpty)
                    .toList();
                Navigator.pop(ctx, {
                  'types': selectedTypes.toList(),
                  'examTypes': selectedExamTypes.toList(),
                  'skillAreas': skillAreas,
                });
              },
              child: const Text('Save'),
            ),
          ],
        ),
      ),
    );
    
    if (result != null) {
      await UserService().upsertUser(uid: widget.userId, data: {'mentorshipPreferences': result});
      _loadUserData();
    }
  }

  // ==================== RECOMMENDED MENTORS ====================
  Widget _buildRecommendedMentorsSection() {
    if (!_isOwnProfile || _viewedRole != 'student') return const SizedBox.shrink();
    
    // Get user's mentorship preferences for matching
    final prefsRaw = _userData?['mentorshipPreferences'];
    Map<String, dynamic> prefs = {};
    if (prefsRaw is Map) {
      prefs = Map<String, dynamic>.from(prefsRaw);
    }
    final prefTypes = (prefs['types'] as List?)?.map((e) => e.toString()).toList() ?? [];
    final prefSkills = (prefs['skillAreas'] as List?)?.map((e) => e.toString()).toList() ?? [];
    
    if (prefTypes.isEmpty) return const SizedBox.shrink();
    
    final isDark = Theme.of(context).brightness == Brightness.dark;
    
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF1E1E1E) : Colors.white,
        borderRadius: BorderRadius.circular(16),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(isDark ? 0.3 : 0.05),
            blurRadius: 10,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.recommend, color: Colors.blue.shade600, size: 22),
              const SizedBox(width: 8),
              const Text('Recommended Mentors', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
              const Spacer(),
              TextButton(
                onPressed: () => Navigator.pushNamed(context, '/mentor/list'),
                child: const Text('See all'),
              ),
            ],
          ),
          const SizedBox(height: 12),
          SizedBox(
            height: 140,
            child: StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
              stream: FirebaseFirestore.instance
                  .collection('users')
                  .where('role', isEqualTo: 'mentor')
                  .where('openForMentorship', isEqualTo: true)
                  .limit(5)
                  .snapshots(),
              builder: (context, snapshot) {
                if (snapshot.connectionState == ConnectionState.waiting) {
                  return const Center(child: CircularProgressIndicator());
                }
                
                final mentors = snapshot.data?.docs ?? [];
                if (mentors.isEmpty) {
                  return Center(
                    child: Text('No mentors available', style: TextStyle(color: Colors.grey[500])),
                  );
                }
                
                // Sort by relevance (matching skills/focus)
                final sortedMentors = mentors.toList()..sort((a, b) {
                  int scoreA = _calculateMentorScore(a.data(), prefTypes, prefSkills);
                  int scoreB = _calculateMentorScore(b.data(), prefTypes, prefSkills);
                  return scoreB.compareTo(scoreA);
                });
                
                return ListView.builder(
                  scrollDirection: Axis.horizontal,
                  itemCount: sortedMentors.length,
                  itemBuilder: (context, index) {
                    final mentor = sortedMentors[index].data();
                    final mentorId = sortedMentors[index].id;
                    final name = mentor['fullName'] ?? 'Mentor';
                    final photoUrl = mentor['photoUrl'] as String?;
                    final initial = name.isNotEmpty ? name[0].toUpperCase() : 'M';
                    final company = mentor['company'] as String? ?? '';
                    final jobTitle = mentor['jobTitle'] as String? ?? '';
                    final rating = (mentor['mentorRating'] ?? 0.0).toDouble();
                    
                    return GestureDetector(
                      onTap: () => Navigator.pushNamed(context, '/profile/view', arguments: mentorId),
                      child: Container(
                        width: 130,
                        margin: const EdgeInsets.only(right: 12),
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: isDark ? Colors.grey[850] : Colors.blue.shade50,
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: Colors.blue.shade200),
                        ),
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            CircleAvatar(
                              radius: 26,
                              backgroundImage: photoUrl != null ? NetworkImage(photoUrl) : null,
                              backgroundColor: Colors.blue.shade100,
                              child: photoUrl == null ? Text(initial, style: TextStyle(fontWeight: FontWeight.bold, color: Colors.blue.shade700)) : null,
                            ),
                            const SizedBox(height: 8),
                            Text(
                              name,
                              style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              textAlign: TextAlign.center,
                            ),
                            if (jobTitle.isNotEmpty || company.isNotEmpty)
                              Text(
                                jobTitle.isNotEmpty ? jobTitle : company,
                                style: TextStyle(fontSize: 10, color: Colors.grey[600]),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                              ),
                            if (rating > 0) ...[
                              const SizedBox(height: 4),
                              Row(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  Icon(Icons.star, size: 12, color: Colors.amber.shade600),
                                  const SizedBox(width: 2),
                                  Text(rating.toStringAsFixed(1), style: const TextStyle(fontSize: 11)),
                                ],
                              ),
                            ],
                          ],
                        ),
                      ),
                    );
                  },
                );
              },
            ),
          ),
        ],
      ),
    );
  }

  int _calculateMentorScore(Map<String, dynamic> mentor, List<String> prefTypes, List<String> prefSkills) {
    var total = 0;
    
    // Check mentorship focus match
    final focusRaw = mentor['mentorshipFocus'];
    if (focusRaw is List) {
      for (final focus in focusRaw) {
        if (prefTypes.any((t) => t.toLowerCase().contains(focus.toString().toLowerCase()))) {
          total = total + 10;
        }
      }
    }
    
    // Check skills match
    final skillsRaw = mentor['skills'];
    if (skillsRaw is List) {
      for (final skill in skillsRaw) {
        if (prefSkills.any((s) => s.toLowerCase() == skill.toString().toLowerCase())) {
          total = total + 5;
        }
      }
    }
    
    // Bonus for rating
    final rating = mentor['mentorRating'];
    if (rating != null && rating is num) {
      total = total + (rating.toDouble() * 2).round();
    }
    
    return total;
  }

  // ==================== ACTION BUTTONS ====================
  Widget _buildActionButtons() {
    if (_isOwnProfile) return const SizedBox.shrink();
    
    final viewedRole = _viewedRole;
    final viewerRole = _viewerRole;
    
    List<Widget> buttons = [];
    
    // Primary action based on viewer → viewed role
    if (viewerRole == 'student') {
      if (viewedRole == 'mentor') {
        buttons.add(_buildPrimaryActionButton(
          'Request Mentorship',
          Icons.handshake,
          Colors.blue,
          () => _requestMentorship(),
        ));
      } else if (viewedRole == 'tutor') {
        buttons.add(_buildPrimaryActionButton(
          'Book Session',
          Icons.calendar_today,
          Colors.orange,
          () => _bookSession(),
        ));
      }
    }
    
    // Message button for everyone
    buttons.add(_buildSecondaryActionButton(
      'Message',
      Icons.message,
      () => _startConversation(),
    ));
    
    // Save/Connect button
    if (viewedRole == 'mentor' || viewedRole == 'tutor') {
      buttons.add(_buildSecondaryActionButton(
        'Save',
        Icons.bookmark_border,
        () => _saveProfile(),
      ));
    } else {
      buttons.add(_buildSecondaryActionButton(
        'Connect',
        Icons.person_add,
        () => _sendConnection(),
      ));
    }
    
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      child: Column(
        children: [
          if (buttons.isNotEmpty && buttons[0] is! SizedBox)
            buttons[0],
          const SizedBox(height: 12),
          Row(
            children: [
              if (buttons.length > 1) Expanded(child: buttons[1]),
              if (buttons.length > 2) ...[
                const SizedBox(width: 12),
                Expanded(child: buttons[2]),
              ],
            ],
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

  Widget _buildSecondaryActionButton(String label, IconData icon, VoidCallback onTap) {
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

  // Placeholder action methods
  void _requestMentorship() {
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Mentorship request sent!')),
    );
  }

  void _bookSession() {
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Booking feature coming soon!')),
    );
  }

  Future<void> _startConversation() async {
    final currentUserId = FirebaseAuth.instance.currentUser?.uid;
    if (currentUserId == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please sign in to send messages')),
      );
      return;
    }
    
    // Navigate to DM screen with both user IDs
    Navigator.pushNamed(
      context, 
      '/dm/chat',
      arguments: {
        'otherUserId': widget.userId,
        'otherUserName': _userData?['fullName'] ?? 'User',
      },
    );
  }

  void _saveProfile() {
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Profile saved!')),
    );
  }

  void _sendConnection() {
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Connection request sent!')),
    );
  }

  // ==================== BUILD METHOD ====================
  @override
  Widget build(BuildContext context) {
    if (_isLoading) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }
    
    if (_userData == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('Profile')),
        body: Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.person_off, size: 64, color: Colors.grey[400]),
              const SizedBox(height: 16),
              Text('User not found', style: TextStyle(fontSize: 18, color: Colors.grey[600])),
            ],
          ),
        ),
      );
    }
    
    final data = _userData!;
    // Fallback to Firebase Auth displayName if fullName not in Firestore
    String fullName = (data['fullName'] ?? '').toString();
    if (fullName.isEmpty) {
      fullName = FirebaseAuth.instance.currentUser?.displayName ?? 'Unknown User';
    }
    final role = data['role'] as String?;
    final bio = data['bio'] as String?;
    final photoUrl = data['photoUrl'] as String?;
    final initial = fullName.isNotEmpty ? fullName[0].toUpperCase() : 'U';
    // Verified if explicitly verified OR if mentor/admin role (approved by admin)
    final rawRole = (data['role'] ?? 'student').toString().toLowerCase();
    final verified = data['verified'] == true || 
                     data['isVerified'] == true || 
                     rawRole == 'mentor' || 
                     rawRole == 'admin';
    
    // Role-specific fields
    final institution = data['institution'] as String?;
    final course = data['course'] as String?;
    final educationLevel = data['educationLevel'] as String?;
    final company = data['company'] as String?;
    final jobTitle = data['jobTitle'] as String?;
    final country = data['country'] as String?;
    final state = data['state'] as String?;
    final location = [state, country].where((e) => e != null && e.isNotEmpty).join(', ');
    
    // Skills/Expertise - check both 'skills' and 'fieldsOfExpertise' (mentor registration field)
    List<String> skills = [];
    final skillsRaw = data['skills'];
    if (skillsRaw is List) {
      skills = skillsRaw.map((e) => e.toString()).toList();
    }
    // Merge fieldsOfExpertise (from mentor registration)
    final expertiseRaw = data['fieldsOfExpertise'];
    if (expertiseRaw is List) {
      for (final exp in expertiseRaw) {
        final expStr = exp.toString();
        if (!skills.contains(expStr)) skills.add(expStr);
      }
    }
    
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final scaffoldBg = isDark ? const Color(0xFF121212) : Colors.grey[100];
    
    // Role-specific color (admin is mapped to mentor in _viewedRole getter)
    Color roleColor;
    switch (_viewedRole) {
      case 'mentor':
        roleColor = Colors.blue;
        break;
      case 'tutor':
        roleColor = Colors.orange;
        break;
      default:
        roleColor = Colors.green;
    }

    return Scaffold(
      backgroundColor: scaffoldBg,
      body: CustomScrollView(
        slivers: [
          // Header with gradient
          SliverToBoxAdapter(
            child: Container(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: [roleColor, roleColor.withOpacity(0.7)],
                ),
              ),
              child: SafeArea(
                bottom: false,
                child: Column(
                  children: [
                    // App bar row
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                      child: Row(
                        children: [
                          IconButton(
                            icon: const Icon(Icons.arrow_back, color: Colors.white),
                            onPressed: () => Navigator.pop(context),
                          ),
                          const Expanded(
                            child: Text(
                              'Profile',
                              style: TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w600),
                            ),
                          ),
                          if (_isOwnProfile) ...[
                            IconButton(
                              icon: const Icon(Icons.inbox, color: Colors.white),
                              onPressed: () => Navigator.pushNamed(context, '/dm/inbox'),
                            ),
                            IconButton(
                              icon: const Icon(Icons.settings, color: Colors.white),
                              onPressed: () => Navigator.pushNamed(context, '/settings'),
                            ),
                          ],
                        ],
                      ),
                    ),
                    
                    // Profile info row
                    Padding(
                      padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
                      child: Row(
                        children: [
                          // Avatar with border
                          Container(
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              border: Border.all(color: Colors.white.withOpacity(0.3), width: 3),
                            ),
                            child: CircleAvatar(
                              radius: 40,
                              backgroundColor: Colors.white,
                              backgroundImage: photoUrl != null ? NetworkImage(photoUrl) : null,
                              child: photoUrl == null
                                  ? Text(
                                      initial,
                                      style: TextStyle(fontSize: 28, fontWeight: FontWeight.bold, color: roleColor),
                                    )
                                  : null,
                            ),
                          ),
                          const SizedBox(width: 16),
                          
                          // Name and badges
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  fullName,
                                  style: const TextStyle(fontSize: 22, fontWeight: FontWeight.bold, color: Colors.white),
                                ),
                                const SizedBox(height: 8),
                                Row(
                                  children: [
                                    _buildRoleBadge(role, light: true),
                                    if (verified) ...[
                                      const SizedBox(width: 8),
                                      Container(
                                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                                        decoration: BoxDecoration(
                                          color: Colors.white.withOpacity(0.2),
                                          borderRadius: BorderRadius.circular(12),
                                        ),
                                        child: const Row(
                                          mainAxisSize: MainAxisSize.min,
                                          children: [
                                            Icon(Icons.verified, size: 14, color: Colors.white),
                                            SizedBox(width: 4),
                                            Text('Verified', style: TextStyle(color: Colors.white, fontSize: 11)),
                                          ],
                                        ),
                                      ),
                                    ],
                                  ],
                                ),
                                if (_viewedRole == 'mentor' && (company?.isNotEmpty == true || jobTitle?.isNotEmpty == true)) ...[
                                  const SizedBox(height: 6),
                                  Text(
                                    [jobTitle, company].where((e) => e != null && e.isNotEmpty).join(' at '),
                                    style: TextStyle(color: Colors.white.withOpacity(0.9), fontSize: 13),
                                  ),
                                ] else if (institution?.isNotEmpty == true) ...[
                                  const SizedBox(height: 6),
                                  Text(
                                    [course, institution].where((e) => e != null && e.isNotEmpty).join(' • '),
                                    style: TextStyle(color: Colors.white.withOpacity(0.9), fontSize: 13),
                                  ),
                                ],
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                    
                    // Edit Profile button (only for own profile)
                    if (_isOwnProfile)
                      Padding(
                        padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
                        child: SizedBox(
                          width: double.infinity,
                          child: ElevatedButton.icon(
                            onPressed: () {
                              // Navigate to role-specific edit form
                              final rawRole = (_userData?['role'] ?? 'student').toString().toLowerCase();
                              if (rawRole == 'mentor' || rawRole == 'admin') {
                                Navigator.pushNamed(context, '/onboarding/profile/mentor');
                              } else if (rawRole == 'tutor') {
                                Navigator.pushNamed(context, '/onboarding/profile/tutor');
                              } else {
                                Navigator.pushNamed(context, '/onboarding/profile/student');
                              }
                            },
                            icon: const Icon(Icons.edit, size: 18),
                            label: const Text('Edit Profile'),
                            style: ElevatedButton.styleFrom(
                              backgroundColor: Colors.white,
                              foregroundColor: roleColor,
                              padding: const EdgeInsets.symmetric(vertical: 12),
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                            ),
                          ),
                        ),
                      ),
                  ],
                ),
              ),
            ),
          ),
          
          // Action buttons for non-own profiles
          if (!_isOwnProfile)
            SliverToBoxAdapter(child: _buildActionButtons()),
          
          // Content sections
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // About section
                  _buildSection(
                    title: 'About',
                    icon: Icons.info_outline,
                    onEdit: _editBio,
                    content: Text(
                      (bio?.isNotEmpty == true) ? bio! : '• No bio added yet',
                      style: TextStyle(
                        fontSize: 14,
                        height: 1.5,
                        color: (bio?.isNotEmpty == true) 
                            ? (isDark ? Colors.white70 : Colors.black87) 
                            : Colors.grey[500],
                      ),
                    ),
                  ),
                  
                  // Role-specific stats
                  _buildRoleSpecificStats(),
                  
                  // Availability (for mentors/tutors, visible to students)
                  _buildAvailabilitySection(),
                  
                  // Mentor-specific sections
                  _buildMentorFocusSection(),
                  _buildAvailabilityScheduleSection(),
                  _buildExperienceSection(),
                  _buildReviewsSection(),
                  
                  // Details section
                  _buildSection(
                    title: 'Details',
                    icon: Icons.badge_outlined,
                    onEdit: _editDetails,
                    content: Column(
                      children: [
                        if (_viewedRole == 'mentor') ...[
                          if (company?.isNotEmpty == true)
                            _buildDetailRow(Icons.business, 'Company', company!),
                          if (jobTitle?.isNotEmpty == true)
                            _buildDetailRow(Icons.work, 'Title', jobTitle!),
                        ] else ...[
                          if (institution?.isNotEmpty == true)
                            _buildDetailRow(Icons.school, 'Institution', institution!),
                          if (course?.isNotEmpty == true)
                            _buildDetailRow(Icons.menu_book, 'Course', course!),
                          if (educationLevel?.isNotEmpty == true)
                            _buildDetailRow(Icons.grade, 'Level', educationLevel!),
                        ],
                        if (location.isNotEmpty)
                          _buildDetailRow(Icons.location_on, 'Location', location),
                        if ((institution?.isEmpty ?? true) && 
                            (course?.isEmpty ?? true) && 
                            (company?.isEmpty ?? true) &&
                            location.isEmpty)
                          Text('• No details added yet', style: TextStyle(color: Colors.grey[500], fontSize: 14)),
                      ],
                    ),
                  ),
                  
                  // Skills/Expertise/Subjects section
                  _buildSection(
                    title: _viewedRole == 'mentor' ? 'Expertise' : 
                           _viewedRole == 'tutor' ? 'Subjects' : 'Skills & Interests',
                    icon: Icons.lightbulb_outline,
                    onEdit: _editSkills,
                    content: skills.isNotEmpty
                        ? Wrap(
                            spacing: 8,
                            runSpacing: 8,
                            children: skills.map((skill) => _buildSkillChip(skill, roleColor)).toList(),
                          )
                        : Text(
                            _viewedRole == 'mentor' ? '• No expertise listed' :
                            _viewedRole == 'tutor' ? '• No subjects listed' : '• No skills listed',
                            style: TextStyle(color: Colors.grey[500], fontSize: 14),
                          ),
                  ),
                  
                  // Looking For section (opportunities)
                  _buildLookingForSection(),
                  
                  // Student-specific preference sections
                  _buildCertificationsSection(),
                  _buildAchievementsSection(),
                  _buildScholarshipPreferencesSection(),
                  _buildMentorshipPreferencesSection(),
                  
                  // Recommended mentors (only for own student profile with preferences)
                  _buildRecommendedMentorsSection(),
                  
                  const SizedBox(height: 20),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
