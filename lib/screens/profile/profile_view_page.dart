import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import '../../services/user_service.dart';
import '../mentorship/student_mentorships_screen.dart';
import '../mentorship/mentorship_chat_screen.dart';
import '../mentorship/session_booking_screen.dart';
import '../../widgets/common/gradient_scaffold.dart';
import '../../theme/app_colors.dart';

class ProfileViewPage extends StatefulWidget {
  final String userId;

  const ProfileViewPage({super.key, required this.userId});

  @override
  State<ProfileViewPage> createState() => _ProfileViewPageState();
}

class _ProfileViewPageState extends State<ProfileViewPage>
    with SingleTickerProviderStateMixin {
  Map<String, dynamic>? _userData;
  Map<String, dynamic>? _viewerData;
  bool _isLoading = true;
  int _postsCount = 0;
  int _commentsCount = 0;
  late TabController _tabController;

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
    _tabController = TabController(length: 2, vsync: this);
    _loadUserData();
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  // Fast initial load - just the main user data
  Future<void> _loadUserData() async {
    setState(() => _isLoading = true);

    try {
      // DEBUG: Print the userId being used
      debugPrint(
        'ProfileViewPage: Loading user data for userId: ${widget.userId}',
      );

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
        backgroundColor = light
            ? Colors.white.withOpacity(0.2)
            : Colors.blue.shade50;
        textColor = light ? Colors.white : Colors.blue.shade700;
        label = 'Mentor';
        icon = Icons.person;
        break;
      case 'tutor':
        backgroundColor = light
            ? Colors.white.withOpacity(0.2)
            : Colors.orange.shade50;
        textColor = light ? Colors.white : Colors.orange.shade700;
        label = 'Tutor';
        icon = Icons.school;
        break;
      case 'student':
      default:
        backgroundColor = light
            ? Colors.white.withOpacity(0.2)
            : Colors.green.shade50;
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
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Cancel'),
          ),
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
    final currentSkills =
        (_userData?['skills'] as List?)?.map((e) => e.toString()).toList() ??
        [];
    final selectedSkills = Set<String>.from(currentSkills);

    // Same skill options as onboarding form
    const skillOptions = [
      'Science',
      'Technology',
      'Engineering',
      'Mathematics',
      'Arts',
      'Humanities',
      'Medicine',
      'Nursing',
      'Pharmacy',
      'Business',
      'Finance',
      'Accounting',
      'Economics',
      'Law',
      'Education',
      'Agriculture',
      'Architecture',
      'Environmental Science',
      'Social Sciences',
      'Sports',
      'Music',
      'Languages',
      'Other',
    ];

    final result = await showDialog<Set<String>>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setState) => AlertDialog(
          title: Text(
            _viewedRole == 'mentor'
                ? 'Edit Expertise'
                : _viewedRole == 'tutor'
                ? 'Edit Subjects'
                : 'Edit Skills/Interests',
          ),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Select your areas of interest:'),
                const SizedBox(height: 16),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: skillOptions.map((skill) {
                    final selected = selectedSkills.contains(skill);
                    return FilterChip(
                      selected: selected,
                      label: Text(skill),
                      onSelected: (sel) {
                        setState(() {
                          if (sel) {
                            selectedSkills.add(skill);
                          } else {
                            selectedSkills.remove(skill);
                          }
                        });
                      },
                    );
                  }).toList(),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Cancel'),
            ),
            ElevatedButton(
              onPressed: () => Navigator.pop(ctx, selectedSkills),
              child: const Text('Save'),
            ),
          ],
        ),
      ),
    );

    if (result != null) {
      await UserService().upsertUser(
        uid: widget.userId,
        data: {'skills': result.toList()},
      );
      _loadUserData();
    }
  }

  Future<void> _editDetails() async {
    final institutionController = TextEditingController(
      text: _userData?['institution'] ?? '',
    );
    final courseController = TextEditingController(
      text: _userData?['course'] ?? '',
    );
    final companyController = TextEditingController(
      text: _userData?['company'] ?? '',
    );
    final titleController = TextEditingController(
      text: _userData?['jobTitle'] ?? '',
    );
    final stateController = TextEditingController(
      text: _userData?['state'] ?? '',
    );

    // Pre-fill values
    String? educationLevel = _userData?['educationLevel'] as String?;
    String? gender = _userData?['gender'] as String?;
    String? country = _userData?['country'] as String?;

    const educationLevels = ['Secondary', 'Undergraduate', 'Graduate'];
    const genders = ['Male', 'Female', 'Prefer not to say'];
    const countries = [
      'Nigeria',
      'Ghana',
      'Kenya',
      'South Africa',
      'United States',
      'Canada',
      'United Kingdom',
      'Germany',
      'France',
      'India',
      'China',
    ];

    final result = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setState) => AlertDialog(
          title: const Text('Edit Details'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (_viewedRole == 'mentor') ...[
                  TextField(
                    controller: companyController,
                    decoration: const InputDecoration(
                      labelText: 'Company/Organization',
                      prefixIcon: Icon(Icons.business),
                    ),
                  ),
                  const SizedBox(height: 16),
                  TextField(
                    controller: titleController,
                    decoration: const InputDecoration(
                      labelText: 'Job Title',
                      prefixIcon: Icon(Icons.work),
                    ),
                  ),
                ] else ...[
                  // Education Details
                  DropdownButtonFormField<String>(
                    decoration: const InputDecoration(
                      labelText: 'Education Level',
                      prefixIcon: Icon(Icons.school),
                    ),
                    value: educationLevel,
                    items: educationLevels
                        .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                        .toList(),
                    onChanged: (v) => setState(() => educationLevel = v),
                  ),
                  const SizedBox(height: 16),
                  TextField(
                    controller: institutionController,
                    decoration: const InputDecoration(
                      labelText: 'Institution',
                      prefixIcon: Icon(Icons.account_balance),
                      hintText: 'University or School name',
                    ),
                  ),
                  const SizedBox(height: 16),
                  TextField(
                    controller: courseController,
                    decoration: const InputDecoration(
                      labelText: 'Course of Study',
                      prefixIcon: Icon(Icons.menu_book),
                      hintText: 'Major or field of study',
                    ),
                  ),
                  const SizedBox(height: 16),
                  // Location
                  DropdownButtonFormField<String>(
                    decoration: const InputDecoration(
                      labelText: 'Country',
                      prefixIcon: Icon(Icons.public),
                    ),
                    value: country,
                    items: countries
                        .map((c) => DropdownMenuItem(value: c, child: Text(c)))
                        .toList(),
                    onChanged: (v) => setState(() => country = v),
                  ),
                  const SizedBox(height: 16),
                  TextField(
                    controller: stateController,
                    decoration: const InputDecoration(
                      labelText: 'State / City',
                      prefixIcon: Icon(Icons.location_city),
                    ),
                  ),
                  const SizedBox(height: 16),
                  // Gender
                  DropdownButtonFormField<String>(
                    decoration: const InputDecoration(
                      labelText: 'Gender',
                      prefixIcon: Icon(Icons.wc),
                    ),
                    value: gender,
                    items: genders
                        .map((g) => DropdownMenuItem(value: g, child: Text(g)))
                        .toList(),
                    onChanged: (v) => setState(() => gender = v),
                  ),
                ],
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Cancel'),
            ),
            ElevatedButton(
              onPressed: () => Navigator.pop(ctx, {
                if (_viewedRole == 'mentor') ...{
                  'company': companyController.text.trim(),
                  'jobTitle': titleController.text.trim(),
                } else ...{
                  'educationLevel': educationLevel,
                  'institution': institutionController.text.trim(),
                  'course': courseController.text.trim(),
                  'country': country,
                  'state': stateController.text.trim(),
                  'gender': gender,
                },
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

  Widget _buildMyMentorsSection() {
    if (!_isOwnProfile || _viewedRole != 'student')
      return const SizedBox.shrink();

    return StreamBuilder<QuerySnapshot>(
      stream: FirebaseFirestore.instance
          .collection('mentorship_requests')
          .where('studentId', isEqualTo: widget.userId)
          .where('status', isEqualTo: 'approved')
          .snapshots(),
      builder: (context, snapshot) {
        if (!snapshot.hasData ||
            snapshot.connectionState == ConnectionState.waiting) {
          return const SizedBox.shrink();
        }

        final mentorships = snapshot.data!.docs;
        if (mentorships.isEmpty) return const SizedBox.shrink();

        final isDark = Theme.of(context).brightness == Brightness.dark;
        final cardColor = isDark ? AppColors.darkCardBg : Colors.white;

        return Card(
          elevation: 2,
          margin: const EdgeInsets.only(bottom: 16),
          color: cardColor,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Header
              InkWell(
                onTap: () {
                  // Navigate to full StudentMentorshipsScreen with tabs
                  Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) => const StudentMentorshipsScreen(),
                    ),
                  );
                },
                child: Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: isDark
                        ? Colors.blue.shade900.withOpacity(0.3)
                        : Colors.blue.shade50,
                    borderRadius: const BorderRadius.only(
                      topLeft: Radius.circular(12),
                      topRight: Radius.circular(12),
                    ),
                  ),
                  child: Row(
                    children: [
                      const Icon(Icons.people, color: Colors.blue, size: 22),
                      const SizedBox(width: 12),
                      const Expanded(
                        child: Text(
                          'My Mentors',
                          style: TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 10,
                          vertical: 4,
                        ),
                        decoration: BoxDecoration(
                          color: Colors.blue,
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Text(
                          '${mentorships.length}',
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 12,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      const Icon(
                        Icons.chevron_right,
                        color: Colors.blue,
                        size: 20,
                      ),
                    ],
                  ),
                ),
              ),

              // Mentor Cards
              ...mentorships.map((doc) {
                final data = doc.data() as Map<String, dynamic>;
                final mentorId = data['mentorId'] as String?;

                if (mentorId == null) return const SizedBox.shrink();

                return FutureBuilder<DocumentSnapshot>(
                  future: FirebaseFirestore.instance
                      .collection('mentors')
                      .doc(mentorId)
                      .get(),
                  builder: (context, mentorSnapshot) {
                    if (!mentorSnapshot.hasData) {
                      return const Padding(
                        padding: EdgeInsets.all(16.0),
                        child: Center(child: CircularProgressIndicator()),
                      );
                    }

                    final mentorData =
                        mentorSnapshot.data!.data() as Map<String, dynamic>?;
                    if (mentorData == null) return const SizedBox.shrink();

                    final mentorName = mentorData['fullName'] ?? 'Mentor';
                    final jobTitle = mentorData['currentJobTitle'] ?? '';
                    final company = mentorData['currentCompany'] ?? '';
                    final photoUrl = mentorData['photoUrl'] as String?;
                    final initial = mentorName.isNotEmpty
                        ? mentorName[0].toUpperCase()
                        : 'M';

                    return InkWell(
                      onTap: () {
                        Navigator.pushNamed(
                          context,
                          '/mentor/profile',
                          arguments: {
                            'mentorId': mentorId,
                            'mentorData': mentorData,
                          },
                        );
                      },
                      child: Container(
                        padding: const EdgeInsets.all(16),
                        decoration: BoxDecoration(
                          border: Border(
                            bottom: BorderSide(
                              color: isDark
                                  ? Colors.grey.shade800
                                  : Colors.grey.shade200,
                            ),
                          ),
                        ),
                        child: Row(
                          children: [
                            CircleAvatar(
                              radius: 26,
                              backgroundColor: Colors.blue.shade100,
                              backgroundImage: photoUrl != null
                                  ? NetworkImage(photoUrl)
                                  : null,
                              child: photoUrl == null
                                  ? Text(
                                      initial,
                                      style: TextStyle(
                                        fontSize: 18,
                                        fontWeight: FontWeight.bold,
                                        color: Colors.blue.shade900,
                                      ),
                                    )
                                  : null,
                            ),
                            const SizedBox(width: 16),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    mentorName,
                                    style: TextStyle(
                                      fontWeight: FontWeight.bold,
                                      fontSize: 15,
                                      color: isDark
                                          ? Colors.white
                                          : Colors.black87,
                                    ),
                                  ),
                                  if (jobTitle.isNotEmpty)
                                    Text(
                                      company.isNotEmpty
                                          ? '$jobTitle at $company'
                                          : jobTitle,
                                      style: TextStyle(
                                        fontSize: 13,
                                        color: Colors.grey[600],
                                      ),
                                    ),
                                ],
                              ),
                            ),
                            Icon(Icons.chevron_right, color: Colors.grey[400]),
                          ],
                        ),
                      ),
                    );
                  },
                );
              }).toList(),
            ],
          ),
        );
      },
    );
  }

  // ==================== VOICE TUTOR PREFERENCES ====================
  Widget _buildVoiceTutorPreferencesSection() {
    if (!_isOwnProfile || _viewedRole != 'student') return const SizedBox.shrink();

    final rawLang = _userData?['preferred_voice_language'] as String? ??
        _userData?['preferred_voice_language_code'] as String? ?? 'en';
    final rawVoice = _userData?['preferred_voice'] as String? ?? 'female_01';

    String langDisplay;
    String langFlag;
    if (rawLang.startsWith('yo')) {
      langDisplay = 'Yorùbá (yo-NG)';
      langFlag = '🇳🇬';
    } else if (rawLang.startsWith('ha')) {
      langDisplay = 'Hausa (ha-NG)';
      langFlag = '🇳🇬';
    } else if (rawLang.startsWith('ig')) {
      langDisplay = 'Igbo (ig-NG)';
      langFlag = '🇳🇬';
    } else if (rawLang.startsWith('pcm') || rawLang.contains('pidgin')) {
      langDisplay = 'Nigerian Pidgin (pcm-NG)';
      langFlag = '🇳🇬';
    } else {
      langDisplay = 'Nigerian English (en-NG)';
      langFlag = '🇺🇸';
    }

    final voiceDisplay = rawVoice.toLowerCase().contains('male') ? 'Male Teacher' : 'Female Teacher';
    final voiceIcon = rawVoice.toLowerCase().contains('male') ? Icons.face : Icons.face_3;

    return _buildSection(
      title: 'Voice Tutor Preferences',
      icon: Icons.record_voice_over_rounded,
      onEdit: _editVoiceTutorPreferences,
      content: Column(
        children: [
          _buildDetailRow(
            Icons.translate_rounded,
            'Language',
            '$langFlag  $langDisplay',
          ),
          _buildDetailRow(
            voiceIcon,
            'Persona',
            voiceDisplay,
          ),
        ],
      ),
    );
  }

  void _editVoiceTutorPreferences() {
    final rawLang = _userData?['preferred_voice_language'] as String? ??
        _userData?['preferred_voice_language_code'] as String? ?? 'en';
    String currentLang = 'en';
    if (rawLang.startsWith('yo')) {
      currentLang = 'yo';
    } else if (rawLang.startsWith('ha')) {
      currentLang = 'ha';
    } else if (rawLang.startsWith('ig')) {
      currentLang = 'ig';
    } else if (rawLang.startsWith('pcm') || rawLang.contains('pidgin')) {
      currentLang = 'pidgin';
    }

    String currentVoice = _userData?['preferred_voice'] as String? ?? 'female_01';

    final langs = {
      'en': ('English', '🇺🇸', 'en-NG'),
      'yo': ('Yorùbá', '🇳🇬', 'yo-NG'),
      'ha': ('Hausa', '🇳🇬', 'ha-NG'),
      'ig': ('Igbo', '🇳🇬', 'ig-NG'),
      'pidgin': ('Nigerian Pidgin', '🇳🇬', 'pcm-NG'),
    };

    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Row(
            children: [
              Icon(Icons.record_voice_over_rounded, color: AppColors.primaryBlue),
              SizedBox(width: 10),
              Text('Voice Preferences', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
            ],
          ),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Preferred Language', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13)),
                const SizedBox(height: 8),
                ...langs.entries.map((e) {
                  final (name, flag, bcp) = e.value;
                  return RadioListTile<String>(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    value: e.key,
                    groupValue: currentLang,
                    title: Text('$flag $name ($bcp)', style: const TextStyle(fontSize: 14)),
                    onChanged: (val) {
                      if (val != null) setDialogState(() => currentLang = val);
                    },
                  );
                }),
                const SizedBox(height: 14),
                const Text('Voice Persona', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13)),
                const SizedBox(height: 8),
                RadioListTile<String>(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  value: 'female_01',
                  groupValue: currentVoice.contains('male') ? 'male_01' : 'female_01',
                  title: const Row(
                    children: [
                      Icon(Icons.face_3, size: 18),
                      SizedBox(width: 8),
                      Text('Female Teacher', style: TextStyle(fontSize: 14)),
                    ],
                  ),
                  onChanged: (val) {
                    if (val != null) setDialogState(() => currentVoice = val);
                  },
                ),
                RadioListTile<String>(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  value: 'male_01',
                  groupValue: currentVoice.contains('male') ? 'male_01' : 'female_01',
                  title: const Row(
                    children: [
                      Icon(Icons.face, size: 18),
                      SizedBox(width: 8),
                      Text('Male Teacher', style: TextStyle(fontSize: 14)),
                    ],
                  ),
                  onChanged: (val) {
                    if (val != null) setDialogState(() => currentVoice = val);
                  },
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Cancel'),
            ),
            ElevatedButton(
              onPressed: () async {
                Navigator.pop(ctx);
                final bcpMap = {'yo': 'yo-NG', 'ha': 'ha-NG', 'ig': 'ig-NG', 'pidgin': 'pcm-NG', 'en': 'en-NG'};
                final bcp = bcpMap[currentLang] ?? 'en-NG';
                await FirebaseFirestore.instance.collection('users').doc(widget.userId).set({
                  'preferred_voice_language': bcp,
                  'preferred_voice_language_code': currentLang,
                  'preferred_voice': currentVoice,
                  'updatedAt': FieldValue.serverTimestamp(),
                }, SetOptions(merge: true));

                setState(() {
                  _userData?['preferred_voice_language'] = bcp;
                  _userData?['preferred_voice_language_code'] = currentLang;
                  _userData?['preferred_voice'] = currentVoice;
                });

                if (mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(content: Text('Voice tutor preferences updated!')),
                  );
                }
              },
              child: const Text('Save'),
            ),
          ],
        ),
      ),
    );
  }

  // ==================== SECTION BUILDERS ====================
  Widget _buildSection({
    required String title,
    required Widget content,
    VoidCallback? onEdit,
    IconData? icon,
  }) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final cardColor = isDark ? AppColors.darkCardBg : Colors.white;
    final shadowColor = isDark
        ? Colors.black.withOpacity(0.3)
        : Colors.grey.withOpacity(0.08);

    return Container(
      margin: const EdgeInsets.only(bottom: 16),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: cardColor,
        borderRadius: BorderRadius.circular(16),
        boxShadow: [
          BoxShadow(
            color: shadowColor,
            blurRadius: 8,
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
                Icon(icon, size: 20, color: Theme.of(context).primaryColor),
                const SizedBox(width: 10),
              ],
              Expanded(
                child: Text(
                  title,
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ),
              if (onEdit != null && _isOwnProfile)
                TextButton.icon(
                  onPressed: onEdit,
                  icon: const Icon(Icons.edit, size: 16),
                  label: const Text('Edit'),
                  style: TextButton.styleFrom(
                    foregroundColor: Theme.of(context).primaryColor,
                  ),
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
                Text(
                  label,
                  style: TextStyle(fontSize: 11, color: Colors.grey[500]),
                ),
                Text(
                  value,
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w500,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildStatCard(
    String label,
    String value,
    IconData icon,
    Color color,
  ) {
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
            style: TextStyle(
              fontSize: 24,
              fontWeight: FontWeight.bold,
              color: color,
            ),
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
      return FutureBuilder<Map<String, dynamic>>(
        future: _getMentorshipStats(),
        builder: (context, snapshot) {
          if (!snapshot.hasData) {
            return _buildSection(
              title: 'Mentorship Stats',
              icon: Icons.bar_chart,
              content: const Center(child: CircularProgressIndicator()),
            );
          }

          final stats = snapshot.data!;
          final menteeCount = stats['mentees'] ?? 0;
          final rating = stats['rating'] ?? 0.0;
          final sessionsCount = stats['sessions'] ?? 0;

          return _buildSection(
            title: 'Mentorship Stats',
            icon: Icons.bar_chart,
            content: Row(
              children: [
                Expanded(
                  child: _buildStatCard(
                    'Rating',
                    rating > 0 ? rating.toStringAsFixed(1) : '5.0',
                    Icons.star,
                    Colors.amber,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: _buildStatCard(
                    'Mentees',
                    '$menteeCount',
                    Icons.people,
                    Colors.blue,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: _buildStatCard(
                    'Sessions',
                    '$sessionsCount',
                    Icons.schedule,
                    Colors.purple,
                  ),
                ),
              ],
            ),
          );
        },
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
            Expanded(
              child: _buildStatCard(
                'Students',
                '$studentsHelped',
                Icons.school,
                Colors.orange,
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: _buildStatCard(
                'Rating',
                rating > 0 ? rating.toStringAsFixed(1) : '--',
                Icons.star,
                Colors.amber,
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: _buildStatCard(
                'Sessions',
                '$sessionsCount',
                Icons.schedule,
                Colors.purple,
              ),
            ),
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
            Expanded(
              child: _buildStatCard(
                'Posts',
                '$_postsCount',
                Icons.article,
                Colors.green,
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: _buildStatCard(
                'Comments',
                '$_commentsCount',
                Icons.chat,
                Colors.blue,
              ),
            ),
          ],
        ),
      );
    }
  }

  Widget _buildAvailabilitySection() {
    final role = _viewedRole;
    if (role != 'mentor' && role != 'tutor') return const SizedBox.shrink();

    // Only show to students or own profile
    if (!_isOwnProfile && _viewerRole != 'student')
      return const SizedBox.shrink();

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
              border: Border.all(
                color: isOpen ? Colors.green : Colors.grey.shade300,
              ),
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
                      ? (role == 'mentor'
                            ? 'Open for Mentorship'
                            : 'Available for Tutoring')
                      : 'Currently Unavailable',
                  style: TextStyle(
                    color: isOpen
                        ? Colors.green.shade700
                        : Colors.grey.shade600,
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
                final field = role == 'mentor'
                    ? 'openForMentorship'
                    : 'openForTutoring';
                await UserService().upsertUser(
                  uid: widget.userId,
                  data: {field: val},
                );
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
              children: focusAreas
                  .map(
                    (area) => Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 6,
                      ),
                      decoration: BoxDecoration(
                        color: isDark
                            ? Colors.blue.shade900.withOpacity(0.3)
                            : Colors.blue.shade50,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: Colors.blue.shade300),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            Icons.check_circle,
                            size: 14,
                            color: Colors.blue.shade600,
                          ),
                          const SizedBox(width: 6),
                          Text(
                            area,
                            style: TextStyle(
                              color: Colors.blue.shade700,
                              fontSize: 13,
                            ),
                          ),
                        ],
                      ),
                    ),
                  )
                  .toList(),
            )
          : Text(
              '• No focus areas specified',
              style: TextStyle(color: Colors.grey[500], fontSize: 14),
            ),
    );
  }

  Future<void> _editMentorFocus() async {
    final currentItems =
        (_userData?['mentorshipFocus'] as List?)
            ?.map((e) => e.toString())
            .toList() ??
        [];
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
                        if (selected)
                          selectedItems.add(option);
                        else
                          selectedItems.remove(option);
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
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Cancel'),
            ),
            ElevatedButton(
              onPressed: () => Navigator.pop(ctx, selectedItems),
              child: const Text('Save'),
            ),
          ],
        ),
      ),
    );

    if (result != null) {
      await UserService().upsertUser(
        uid: widget.userId,
        data: {'mentorshipFocus': result.toList()},
      );
      _loadUserData();
    }
  }

  // ==================== MENTOR AVAILABILITY SCHEDULE ====================
  Widget _buildAvailabilityScheduleSection() {
    if (_viewedRole != 'mentor' && _viewedRole != 'tutor')
      return const SizedBox.shrink();

    // Check both availabilitySchedule (new format) and registration fields (old format)
    final availRaw = _userData?['availabilitySchedule'];
    Map<String, dynamic> schedule = {};
    if (availRaw is Map) {
      schedule = Map<String, dynamic>.from(availRaw);
    }

    // Get days from either source
    List<String> days =
        (schedule['days'] as List?)?.map((e) => e.toString()).toList() ?? [];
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
    List<String> modes =
        (schedule['communicationModes'] as List?)
            ?.map((e) => e.toString())
            .toList() ??
        [];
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
                  Text(
                    'Days:',
                    style: TextStyle(fontSize: 12, color: Colors.grey[600]),
                  ),
                  const SizedBox(height: 4),
                  Wrap(
                    spacing: 6,
                    children: days
                        .map(
                          (d) => Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 10,
                              vertical: 4,
                            ),
                            decoration: BoxDecoration(
                              color: isDark
                                  ? Colors.green.shade900.withOpacity(0.3)
                                  : Colors.green.shade50,
                              borderRadius: BorderRadius.circular(12),
                            ),
                            child: Text(
                              d,
                              style: TextStyle(
                                fontSize: 12,
                                color: Colors.green.shade700,
                              ),
                            ),
                          ),
                        )
                        .toList(),
                  ),
                ],
                if (timeSlot.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Icon(
                        Icons.access_time,
                        size: 16,
                        color: Colors.grey[600],
                      ),
                      const SizedBox(width: 6),
                      Text(
                        timeSlot,
                        style: TextStyle(
                          fontSize: 13,
                          color: isDark ? Colors.white70 : Colors.black87,
                        ),
                      ),
                    ],
                  ),
                ],
                if (modes.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 6,
                    children: modes
                        .map(
                          (m) => Chip(
                            label: Text(
                              m,
                              style: const TextStyle(fontSize: 11),
                            ),
                            avatar: Icon(_getCommunicationIcon(m), size: 14),
                            visualDensity: VisualDensity.compact,
                            backgroundColor: isDark
                                ? Colors.grey[800]
                                : Colors.grey[100],
                          ),
                        )
                        .toList(),
                  ),
                ],
              ],
            )
          : Text(
              '• No schedule set',
              style: TextStyle(color: Colors.grey[500], fontSize: 14),
            ),
    );
  }

  IconData _getCommunicationIcon(String mode) {
    switch (mode.toLowerCase()) {
      case 'video call':
        return Icons.videocam;
      case 'voice call':
        return Icons.phone;
      case 'chat':
        return Icons.chat;
      case 'in-person':
        return Icons.people;
      default:
        return Icons.message;
    }
  }

  Future<void> _editAvailabilitySchedule() async {
    final availRaw = _userData?['availabilitySchedule'];
    Map<String, dynamic> schedule = {};
    if (availRaw is Map) schedule = Map<String, dynamic>.from(availRaw);

    final allDays = [
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
      'Sunday',
    ];
    final allModes = ['Video Call', 'Voice Call', 'Chat', 'In-Person'];
    final timeSlots = [
      'Morning (8AM-12PM)',
      'Afternoon (12PM-5PM)',
      'Evening (5PM-9PM)',
      'Flexible',
    ];

    final selectedDays = Set<String>.from(
      (schedule['days'] as List?)?.map((e) => e.toString()) ?? [],
    );
    String selectedTime = schedule['timeSlot'] as String? ?? '';
    final selectedModes = Set<String>.from(
      (schedule['communicationModes'] as List?)?.map((e) => e.toString()) ?? [],
    );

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
                  const Text(
                    'Available Days:',
                    style: TextStyle(fontWeight: FontWeight.w600),
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: allDays.map((day) {
                      final isSelected = selectedDays.contains(day);
                      return FilterChip(
                        label: Text(
                          day.substring(0, 3),
                          style: const TextStyle(fontSize: 11),
                        ),
                        selected: isSelected,
                        onSelected: (s) => setDialogState(
                          () => s
                              ? selectedDays.add(day)
                              : selectedDays.remove(day),
                        ),
                        selectedColor: Colors.green.shade100,
                      );
                    }).toList(),
                  ),
                  const SizedBox(height: 16),
                  const Text(
                    'Preferred Time:',
                    style: TextStyle(fontWeight: FontWeight.w600),
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: timeSlots.map((time) {
                      final isSelected = selectedTime == time;
                      return ChoiceChip(
                        label: Text(time, style: const TextStyle(fontSize: 11)),
                        selected: isSelected,
                        onSelected: (s) =>
                            setDialogState(() => selectedTime = s ? time : ''),
                        selectedColor: Colors.blue.shade100,
                      );
                    }).toList(),
                  ),
                  const SizedBox(height: 16),
                  const Text(
                    'Communication Modes:',
                    style: TextStyle(fontWeight: FontWeight.w600),
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 6,
                    children: allModes.map((mode) {
                      final isSelected = selectedModes.contains(mode);
                      return FilterChip(
                        label: Text(mode, style: const TextStyle(fontSize: 11)),
                        selected: isSelected,
                        onSelected: (s) => setDialogState(
                          () => s
                              ? selectedModes.add(mode)
                              : selectedModes.remove(mode),
                        ),
                        selectedColor: Colors.purple.shade100,
                      );
                    }).toList(),
                  ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Cancel'),
            ),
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
      await UserService().upsertUser(
        uid: widget.userId,
        data: {'availabilitySchedule': result},
      );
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
      content:
          (yearsExp.isNotEmpty ||
              qualification.isNotEmpty ||
              careerLevel.isNotEmpty)
          ? Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (yearsExp.isNotEmpty)
                  _buildDetailRow(
                    Icons.timeline,
                    'Years of Experience',
                    yearsExp,
                  ),
                if (careerLevel.isNotEmpty)
                  _buildDetailRow(
                    Icons.trending_up,
                    'Career Level',
                    careerLevel,
                  ),
                if (qualification.isNotEmpty)
                  _buildDetailRow(Icons.school, 'Qualification', qualification),
              ],
            )
          : Text(
              '• No experience details added',
              style: TextStyle(color: Colors.grey[500], fontSize: 14),
            ),
    );
  }

  Future<void> _editExperience() async {
    final expOptions = ['0-2 years', '3-5 years', '5-10 years', '10+ years'];
    final levelOptions = [
      'Entry Level',
      'Mid Level',
      'Senior',
      'Lead/Manager',
      'Executive',
    ];

    String selectedExp = _userData?['yearsOfExperience'] as String? ?? '';
    String selectedLevel = _userData?['careerLevel'] as String? ?? '';
    final qualController = TextEditingController(
      text: _userData?['qualification'] as String? ?? '',
    );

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
                  const Text(
                    'Years of Experience:',
                    style: TextStyle(fontWeight: FontWeight.w600),
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    children: expOptions
                        .map(
                          (exp) => ChoiceChip(
                            label: Text(
                              exp,
                              style: const TextStyle(fontSize: 12),
                            ),
                            selected: selectedExp == exp,
                            onSelected: (s) => setDialogState(
                              () => selectedExp = s ? exp : '',
                            ),
                          ),
                        )
                        .toList(),
                  ),
                  const SizedBox(height: 16),
                  const Text(
                    'Career Level:',
                    style: TextStyle(fontWeight: FontWeight.w600),
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: levelOptions
                        .map(
                          (level) => ChoiceChip(
                            label: Text(
                              level,
                              style: const TextStyle(fontSize: 12),
                            ),
                            selected: selectedLevel == level,
                            onSelected: (s) => setDialogState(
                              () => selectedLevel = s ? level : '',
                            ),
                          ),
                        )
                        .toList(),
                  ),
                  const SizedBox(height: 16),
                  const Text(
                    'Highest Qualification:',
                    style: TextStyle(fontWeight: FontWeight.w600),
                  ),
                  TextField(
                    controller: qualController,
                    decoration: const InputDecoration(
                      hintText: 'e.g., MBA, PhD, B.Sc',
                    ),
                  ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Cancel'),
            ),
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
        color: isDark ? AppColors.darkCardBg : Colors.white,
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
              const Text(
                'Reviews',
                style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
              ),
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
                        Icon(
                          Icons.star_border,
                          size: 40,
                          color: Colors.grey[400],
                        ),
                        const SizedBox(height: 8),
                        Text(
                          'No reviews yet',
                          style: TextStyle(color: Colors.grey[500]),
                        ),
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
                    final studentName =
                        review['studentName'] as String? ?? 'Anonymous';

                    return Container(
                      width: 220,
                      margin: const EdgeInsets.only(right: 12),
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: isDark
                            ? AppColors.darkCardBg
                            : Colors.amber.shade50,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: Colors.amber.shade200),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              ...List.generate(
                                5,
                                (i) => Icon(
                                  i < rating ? Icons.star : Icons.star_border,
                                  size: 16,
                                  color: Colors.amber.shade600,
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          Expanded(
                            child: Text(
                              text.isNotEmpty ? '"$text"' : 'No comment',
                              style: TextStyle(
                                fontSize: 13,
                                color: isDark ? Colors.white70 : Colors.black87,
                                fontStyle: FontStyle.italic,
                              ),
                              maxLines: 4,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                          const SizedBox(height: 8),
                          Text(
                            '- $studentName',
                            style: TextStyle(
                              fontSize: 12,
                              color: Colors.grey[600],
                              fontWeight: FontWeight.w500,
                            ),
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
                children: List.generate(
                  5,
                  (i) => IconButton(
                    icon: Icon(
                      i < rating ? Icons.star : Icons.star_border,
                      color: Colors.amber,
                      size: 32,
                    ),
                    onPressed: () =>
                        setDialogState(() => rating = (i + 1).toDouble()),
                  ),
                ),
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
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Cancel'),
            ),
            ElevatedButton(
              onPressed: () => Navigator.pop(ctx, {
                'rating': rating,
                'text': textController.text.trim(),
              }),
              child: const Text('Submit'),
            ),
          ],
        ),
      ),
    );

    if (result != null) {
      // Get current user's name
      final userDoc = await FirebaseFirestore.instance
          .collection('users')
          .doc(currentUserId)
          .get();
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
              children: lookingFor
                  .map(
                    (item) => Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 6,
                      ),
                      decoration: BoxDecoration(
                        color: isDark
                            ? Colors.purple.shade900.withOpacity(0.3)
                            : Colors.purple.shade50,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: Colors.purple.shade200),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            _getOpportunityIcon(item),
                            size: 16,
                            color: Colors.purple.shade600,
                          ),
                          const SizedBox(width: 6),
                          Text(
                            item,
                            style: TextStyle(
                              color: Colors.purple.shade700,
                              fontSize: 13,
                            ),
                          ),
                        ],
                      ),
                    ),
                  )
                  .toList(),
            )
          : Text(
              '• Not specified',
              style: TextStyle(color: Colors.grey[500], fontSize: 14),
            ),
    );
  }

  IconData _getOpportunityIcon(String item) {
    switch (item.toLowerCase()) {
      case 'scholarship':
        return Icons.school;
      case 'internship':
        return Icons.work;
      case 'fellowship':
        return Icons.card_giftcard;
      case 'job':
        return Icons.business_center;
      case 'mentorship':
        return Icons.handshake;
      case 'tutoring':
        return Icons.menu_book;
      default:
        return Icons.star;
    }
  }

  Future<void> _editLookingFor() async {
    final currentItems =
        (_userData?['lookingFor'] as List?)
            ?.map((e) => e.toString())
            .toList() ??
        [];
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
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Cancel'),
            ),
            ElevatedButton(
              onPressed: () => Navigator.pop(ctx, selectedItems),
              child: const Text('Save'),
            ),
          ],
        ),
      ),
    );

    if (result != null) {
      await UserService().upsertUser(
        uid: widget.userId,
        data: {'lookingFor': result.toList()},
      );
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
              children: certs
                  .map(
                    (cert) => Container(
                      margin: const EdgeInsets.only(bottom: 8),
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: isDark
                            ? Colors.teal.shade900.withOpacity(0.3)
                            : Colors.teal.shade50,
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: Colors.teal.shade200),
                      ),
                      child: Row(
                        children: [
                          Icon(
                            Icons.card_membership,
                            color: Colors.teal.shade600,
                            size: 24,
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  cert['name'] ?? '',
                                  style: TextStyle(
                                    fontWeight: FontWeight.w600,
                                    color: isDark
                                        ? Colors.white
                                        : Colors.black87,
                                  ),
                                ),
                                if (cert['issuer']?.isNotEmpty == true)
                                  Text(
                                    cert['issuer'],
                                    style: TextStyle(
                                      fontSize: 12,
                                      color: Colors.grey[600],
                                    ),
                                  ),
                              ],
                            ),
                          ),
                          if (cert['date']?.isNotEmpty == true)
                            Text(
                              cert['date'],
                              style: TextStyle(
                                fontSize: 11,
                                color: Colors.grey[500],
                              ),
                            ),
                        ],
                      ),
                    ),
                  )
                  .toList(),
            )
          : Text(
              '• No certifications added',
              style: TextStyle(color: Colors.grey[500], fontSize: 14),
            ),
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
                  ...certs.asMap().entries.map(
                    (entry) => ListTile(
                      dense: true,
                      title: Text(entry.value['name'] ?? ''),
                      subtitle: Text(entry.value['issuer'] ?? ''),
                      trailing: IconButton(
                        icon: const Icon(Icons.delete, size: 20),
                        onPressed: () =>
                            setDialogState(() => certs.removeAt(entry.key)),
                      ),
                    ),
                  ),
                const Divider(),
                TextField(
                  controller: nameController,
                  decoration: const InputDecoration(
                    labelText: 'Certificate Name',
                  ),
                ),
                TextField(
                  controller: issuerController,
                  decoration: const InputDecoration(
                    labelText: 'Issuing Organization',
                  ),
                ),
                TextField(
                  controller: dateController,
                  decoration: const InputDecoration(
                    labelText: 'Date (e.g., 2023)',
                  ),
                ),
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
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Cancel'),
            ),
            ElevatedButton(
              onPressed: () => Navigator.pop(ctx, certs),
              child: const Text('Save'),
            ),
          ],
        ),
      ),
    );

    if (result != null) {
      await UserService().upsertUser(
        uid: widget.userId,
        data: {'certifications': result},
      );
      _loadUserData();
    }
  }

  // ==================== ACHIEVEMENTS SECTION ====================
  Widget _buildAchievementsSection() {
    if (_viewedRole != 'student') return const SizedBox.shrink();

    final achievementsRaw = _userData?['achievements'];
    List<Map<String, dynamic>> achievements = [];
    if (achievementsRaw is List) {
      achievements = achievementsRaw
          .map((e) => Map<String, dynamic>.from(e as Map))
          .toList();
    }

    final isDark = Theme.of(context).brightness == Brightness.dark;

    return _buildSection(
      title: 'Achievements',
      icon: Icons.emoji_events,
      onEdit: _editAchievements,
      content: achievements.isNotEmpty
          ? Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: achievements
                  .map(
                    (a) => Container(
                      margin: const EdgeInsets.only(bottom: 8),
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: isDark
                            ? Colors.amber.shade900.withOpacity(0.3)
                            : Colors.amber.shade50,
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: Colors.amber.shade200),
                      ),
                      child: Row(
                        children: [
                          Icon(
                            Icons.star,
                            color: Colors.amber.shade600,
                            size: 24,
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  a['title'] ?? '',
                                  style: TextStyle(
                                    fontWeight: FontWeight.w600,
                                    color: isDark
                                        ? Colors.white
                                        : Colors.black87,
                                  ),
                                ),
                                if (a['description']?.isNotEmpty == true)
                                  Text(
                                    a['description'],
                                    style: TextStyle(
                                      fontSize: 12,
                                      color: Colors.grey[600],
                                    ),
                                  ),
                              ],
                            ),
                          ),
                          if (a['date']?.isNotEmpty == true)
                            Text(
                              a['date'],
                              style: TextStyle(
                                fontSize: 11,
                                color: Colors.grey[500],
                              ),
                            ),
                        ],
                      ),
                    ),
                  )
                  .toList(),
            )
          : Text(
              '• No achievements added',
              style: TextStyle(color: Colors.grey[500], fontSize: 14),
            ),
    );
  }

  Future<void> _editAchievements() async {
    final achievementsRaw = _userData?['achievements'];
    List<Map<String, dynamic>> achievements = [];
    if (achievementsRaw is List) {
      achievements = achievementsRaw
          .map((e) => Map<String, dynamic>.from(e as Map))
          .toList();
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
                  ...achievements.asMap().entries.map(
                    (entry) => ListTile(
                      dense: true,
                      title: Text(entry.value['title'] ?? ''),
                      subtitle: Text(entry.value['description'] ?? ''),
                      trailing: IconButton(
                        icon: const Icon(Icons.delete, size: 20),
                        onPressed: () => setDialogState(
                          () => achievements.removeAt(entry.key),
                        ),
                      ),
                    ),
                  ),
                const Divider(),
                TextField(
                  controller: titleController,
                  decoration: const InputDecoration(
                    labelText: 'Achievement Title',
                  ),
                ),
                TextField(
                  controller: descController,
                  decoration: const InputDecoration(
                    labelText: 'Description (optional)',
                  ),
                ),
                TextField(
                  controller: dateController,
                  decoration: const InputDecoration(
                    labelText: 'Year (e.g., 2023)',
                  ),
                ),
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
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Cancel'),
            ),
            ElevatedButton(
              onPressed: () => Navigator.pop(ctx, achievements),
              child: const Text('Save'),
            ),
          ],
        ),
      ),
    );

    if (result != null) {
      await UserService().upsertUser(
        uid: widget.userId,
        data: {'achievements': result},
      );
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
    'WAEC',
    'JAMB',
    'NECO',
    'GRE',
    'GMAT',
    'TOEFL',
    'IELTS',
    'SAT',
    'ACT',
    'LSAT',
    'MCAT',
  ];

  Widget _buildMentorshipPreferencesSection() {
    if (_viewedRole != 'student') return const SizedBox.shrink();

    // Read opportunityPreferences from Firestore
    final prefsRaw = _userData?['opportunityPreferences'];
    Map<String, dynamic> prefs = {};
    if (prefsRaw is Map) {
      prefs = Map<String, dynamic>.from(prefsRaw);
    }

    // Extract preference fields
    final countries =
        (prefs['country'] as List?)?.map((e) => e.toString()).toList() ?? [];
    final fundTypes =
        (prefs['fundType'] as List?)?.map((e) => e.toString()).toList() ?? [];
    final level = prefs['level'] as String?;
    final locations =
        (prefs['location'] as List?)?.map((e) => e.toString()).toList() ?? [];
    final fields =
        (prefs['field'] as List?)?.map((e) => e.toString()).toList() ?? [];

    final isDark = Theme.of(context).brightness == Brightness.dark;

    return _buildSection(
      title: 'Opportunity Preferences', // Renamed from Scholarship Preferences
      icon: Icons.settings_suggest,
      onEdit: _editOpportunityPreferences,
      content:
          countries.isNotEmpty ||
              fundTypes.isNotEmpty ||
              level != null ||
              locations.isNotEmpty ||
              fields.isNotEmpty
          ? Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Preferred Countries
                if (countries.isNotEmpty) ...[
                  Row(
                    children: [
                      Icon(Icons.public, size: 16, color: Colors.grey[600]),
                      const SizedBox(width: 6),
                      Text(
                        'Countries: ',
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                          color: isDark ? Colors.white : Colors.black87,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: countries
                        .map(
                          (c) => Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 10,
                              vertical: 5,
                            ),
                            decoration: BoxDecoration(
                              color: isDark
                                  ? Colors.blue.shade900.withOpacity(0.3)
                                  : Colors.blue.shade50,
                              borderRadius: BorderRadius.circular(16),
                              border: Border.all(color: Colors.blue.shade200),
                            ),
                            child: Text(
                              c,
                              style: TextStyle(
                                color: Colors.blue.shade700,
                                fontSize: 12,
                              ),
                            ),
                          ),
                        )
                        .toList(),
                  ),
                  const SizedBox(height: 12),
                ],

                // Fund Types
                if (fundTypes.isNotEmpty) ...[
                  Row(
                    children: [
                      Icon(
                        Icons.monetization_on,
                        size: 16,
                        color: Colors.grey[600],
                      ),
                      const SizedBox(width: 6),
                      Text(
                        'Funding: ',
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                          color: isDark ? Colors.white : Colors.black87,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: fundTypes
                        .map(
                          (f) => Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 10,
                              vertical: 5,
                            ),
                            decoration: BoxDecoration(
                              color: isDark
                                  ? Colors.green.shade900.withOpacity(0.3)
                                  : Colors.green.shade50,
                              borderRadius: BorderRadius.circular(16),
                              border: Border.all(color: Colors.green.shade200),
                            ),
                            child: Text(
                              f,
                              style: TextStyle(
                                color: Colors.green.shade700,
                                fontSize: 12,
                              ),
                            ),
                          ),
                        )
                        .toList(),
                  ),
                  const SizedBox(height: 12),
                ],

                // Education Level
                if (level != null) ...[
                  _buildDetailRow(Icons.school, 'Education Level', level),
                  const SizedBox(height: 8),
                ],

                // Location Preferences (Local/Abroad)
                if (locations.isNotEmpty) ...[
                  Row(
                    children: [
                      Icon(
                        Icons.flight_takeoff,
                        size: 16,
                        color: Colors.grey[600],
                      ),
                      const SizedBox(width: 6),
                      Text(
                        'Location Preference: ',
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                          color: isDark ? Colors.white : Colors.black87,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: locations
                        .map(
                          (l) => Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 10,
                              vertical: 5,
                            ),
                            decoration: BoxDecoration(
                              color: isDark
                                  ? Colors.orange.shade900.withOpacity(0.3)
                                  : Colors.orange.shade50,
                              borderRadius: BorderRadius.circular(16),
                              border: Border.all(color: Colors.orange.shade200),
                            ),
                            child: Text(
                              l,
                              style: TextStyle(
                                color: Colors.orange.shade700,
                                fontSize: 12,
                              ),
                            ),
                          ),
                        )
                        .toList(),
                  ),
                  const SizedBox(height: 12),
                ],

                // Fields of Interest
                if (fields.isNotEmpty) ...[
                  Row(
                    children: [
                      Icon(Icons.interests, size: 16, color: Colors.grey[600]),
                      const SizedBox(width: 6),
                      Text(
                        'Fields: ',
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                          color: isDark ? Colors.white : Colors.black87,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: fields
                        .map(
                          (field) => Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 10,
                              vertical: 5,
                            ),
                            decoration: BoxDecoration(
                              color: isDark
                                  ? Colors.purple.shade900.withOpacity(0.3)
                                  : Colors.purple.shade50,
                              borderRadius: BorderRadius.circular(16),
                              border: Border.all(color: Colors.purple.shade200),
                            ),
                            child: Text(
                              field,
                              style: TextStyle(
                                color: Colors.purple.shade700,
                                fontSize: 12,
                              ),
                            ),
                          ),
                        )
                        .toList(),
                  ),
                ],
              ],
            )
          : Text(
              '• No preferences set',
              style: TextStyle(color: Colors.grey[500], fontSize: 14),
            ),
    );
  }

  Future<void> _editMentorshipPreferences() async {
    final prefsRaw = _userData?['mentorshipPreferences'];
    Map<String, dynamic> prefs = {};
    if (prefsRaw is Map) prefs = Map<String, dynamic>.from(prefsRaw);

    final selectedTypes = Set<String>.from(
      (prefs['types'] as List?)?.map((e) => e.toString()) ?? [],
    );
    final selectedExamTypes = Set<String>.from(
      (prefs['examTypes'] as List?)?.map((e) => e.toString()) ?? [],
    );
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
                  const Text(
                    'Mentorship Types:',
                    style: TextStyle(fontWeight: FontWeight.w600),
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: _mentorshipTypeOptions.map((option) {
                      final isSelected = selectedTypes.contains(option);
                      return FilterChip(
                        label: Text(
                          option,
                          style: const TextStyle(fontSize: 11),
                        ),
                        selected: isSelected,
                        onSelected: (selected) {
                          setDialogState(() {
                            if (selected)
                              selectedTypes.add(option);
                            else
                              selectedTypes.remove(option);
                          });
                        },
                        selectedColor: Colors.green.shade100,
                      );
                    }).toList(),
                  ),
                  if (selectedTypes.contains('Exam Mentorship')) ...[
                    const SizedBox(height: 16),
                    const Text(
                      'Exam Types:',
                      style: TextStyle(fontWeight: FontWeight.w600),
                    ),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 6,
                      runSpacing: 6,
                      children: _examTypeOptions.map((exam) {
                        final isSelected = selectedExamTypes.contains(exam);
                        return FilterChip(
                          label: Text(
                            exam,
                            style: const TextStyle(fontSize: 10),
                          ),
                          selected: isSelected,
                          onSelected: (selected) {
                            setDialogState(() {
                              if (selected)
                                selectedExamTypes.add(exam);
                              else
                                selectedExamTypes.remove(exam);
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
                    const Text(
                      'Skill Areas:',
                      style: TextStyle(fontWeight: FontWeight.w600),
                    ),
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
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Cancel'),
            ),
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
      await UserService().upsertUser(
        uid: widget.userId,
        data: {'mentorshipPreferences': result},
      );
      _loadUserData();
    }
  }

  // Edit opportunity preferences (reads from opportunityPreferences field)
  Future<void> _editOpportunityPreferences() async {
    final prefsRaw = _userData?['opportunityPreferences'];
    Map<String, dynamic> prefs = {};
    if (prefsRaw is Map) {
      prefs = Map<String, dynamic>.from(prefsRaw);
    }

    // Extract current values
    final selectedCountries = Set<String>.from(
      (prefs['country'] as List?)?.map((e) => e.toString()) ?? [],
    );
    final selectedFundTypes = Set<String>.from(
      (prefs['fundType'] as List?)?.map((e) => e.toString()) ?? [],
    );
    String? educationLevel = prefs['level'] as String?;
    final selectedLocations = Set<String>.from(
      (prefs['location'] as List?)?.map((e) => e.toString()) ?? [],
    );
    final selectedFields = Set<String>.from(
      (prefs['field'] as List?)?.map((e) => e.toString()) ?? [],
    );

    // Options
    const countryOptions = [
      'Nigeria',
      'Ghana',
      'Kenya',
      'South Africa',
      'UK',
      'USA',
      'Canada',
      'Germany',
      'France',
    ];
    const fundTypeOptions = [
      'Fully Funded',
      'Partially Funded',
      'Self-Funded',
      'Loan-Based',
    ];
    const educationLevels = [
      'Secondary',
      'Undergraduate',
      'Graduate',
      'Postgraduate',
    ];
    const locationOptions = ['Local', 'Abroad', 'Hybrid'];
    const fieldOptions = [
      'Science',
      'Technology',
      'Engineering',
      'Mathematics',
      'Arts',
      'Business',
      'Medicine',
      'Law',
      'Education',
    ];

    final result = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Edit Opportunity Preferences'),
          content: SizedBox(
            width: double.maxFinite,
            child: SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  // Preferred Countries
                  const Text(
                    'Preferred Countries:',
                    style: TextStyle(fontWeight: FontWeight.w600),
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: countryOptions.map((country) {
                      final selected = selectedCountries.contains(country);
                      return FilterChip(
                        label: Text(
                          country,
                          style: const TextStyle(fontSize: 11),
                        ),
                        selected: selected,
                        onSelected: (sel) {
                          setDialogState(() {
                            if (sel)
                              selectedCountries.add(country);
                            else
                              selectedCountries.remove(country);
                          });
                        },
                        selectedColor: Colors.blue.shade100,
                      );
                    }).toList(),
                  ),
                  const SizedBox(height: 16),

                  // Fund Types
                  const Text(
                    'Funding Types:',
                    style: TextStyle(fontWeight: FontWeight.w600),
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: fundTypeOptions.map((fund) {
                      final selected = selectedFundTypes.contains(fund);
                      return FilterChip(
                        label: Text(fund, style: const TextStyle(fontSize: 11)),
                        selected: selected,
                        onSelected: (sel) {
                          setDialogState(() {
                            if (sel)
                              selectedFundTypes.add(fund);
                            else
                              selectedFundTypes.remove(fund);
                          });
                        },
                        selectedColor: Colors.green.shade100,
                      );
                    }).toList(),
                  ),
                  const SizedBox(height: 16),

                  // Education Level
                  DropdownButtonFormField<String>(
                    decoration: const InputDecoration(
                      labelText: 'Education Level',
                      prefixIcon: Icon(Icons.school),
                    ),
                    value: educationLevel,
                    items: educationLevels
                        .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                        .toList(),
                    onChanged: (v) => setDialogState(() => educationLevel = v),
                  ),
                  const SizedBox(height: 16),

                  // Location Preferences
                  const Text(
                    'Location Preference:',
                    style: TextStyle(fontWeight: FontWeight.w600),
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: locationOptions.map((loc) {
                      final selected = selectedLocations.contains(loc);
                      return FilterChip(
                        label: Text(loc, style: const TextStyle(fontSize: 11)),
                        selected: selected,
                        onSelected: (sel) {
                          setDialogState(() {
                            if (sel)
                              selectedLocations.add(loc);
                            else
                              selectedLocations.remove(loc);
                          });
                        },
                        selectedColor: Colors.orange.shade100,
                      );
                    }).toList(),
                  ),
                  const SizedBox(height: 16),

                  // Fields of Interest
                  const Text(
                    'Fields of Interest:',
                    style: TextStyle(fontWeight: FontWeight.w600),
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: fieldOptions.map((field) {
                      final selected = selectedFields.contains(field);
                      return FilterChip(
                        label: Text(
                          field,
                          style: const TextStyle(fontSize: 11),
                        ),
                        selected: selected,
                        onSelected: (sel) {
                          setDialogState(() {
                            if (sel)
                              selectedFields.add(field);
                            else
                              selectedFields.remove(field);
                          });
                        },
                        selectedColor: Colors.purple.shade100,
                      );
                    }).toList(),
                  ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Cancel'),
            ),
            ElevatedButton(
              onPressed: () => Navigator.pop(ctx, {
                'country': selectedCountries.toList(),
                'fundType': selectedFundTypes.toList(),
                'level': educationLevel,
                'location': selectedLocations.toList(),
                'field': selectedFields.toList(),
              }),
              child: const Text('Save'),
            ),
          ],
        ),
      ),
    );

    if (result != null) {
      await UserService().upsertUser(
        uid: widget.userId,
        data: {'opportunityPreferences': result},
      );
      _loadUserData();
    }
  }

  // ==================== RECOMMENDED MENTORS ====================
  Widget _buildRecommendedMentorsSection() {
    if (!_isOwnProfile || _viewedRole != 'student')
      return const SizedBox.shrink();

    // Get user's mentorship preferences for matching
    final prefsRaw = _userData?['mentorshipPreferences'];
    Map<String, dynamic> prefs = {};
    if (prefsRaw is Map) {
      prefs = Map<String, dynamic>.from(prefsRaw);
    }
    final prefTypes =
        (prefs['types'] as List?)?.map((e) => e.toString()).toList() ?? [];
    final prefSkills =
        (prefs['skillAreas'] as List?)?.map((e) => e.toString()).toList() ?? [];

    if (prefTypes.isEmpty) return const SizedBox.shrink();

    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: isDark ? AppColors.darkCardBg : Colors.white,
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
              const Text(
                'Recommended Mentors',
                style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
              ),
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
                    child: Text(
                      'No mentors available',
                      style: TextStyle(color: Colors.grey[500]),
                    ),
                  );
                }

                // Sort by relevance (matching skills/focus)
                final sortedMentors = mentors.toList()
                  ..sort((a, b) {
                    int scoreA = _calculateMentorScore(
                      a.data(),
                      prefTypes,
                      prefSkills,
                    );
                    int scoreB = _calculateMentorScore(
                      b.data(),
                      prefTypes,
                      prefSkills,
                    );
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
                    final initial = name.isNotEmpty
                        ? name[0].toUpperCase()
                        : 'M';
                    final company = mentor['company'] as String? ?? '';
                    final jobTitle = mentor['jobTitle'] as String? ?? '';
                    final rating = (mentor['mentorRating'] ?? 0.0).toDouble();

                    return GestureDetector(
                      onTap: () => Navigator.pushNamed(
                        context,
                        '/profile/view',
                        arguments: mentorId,
                      ),
                      child: Container(
                        width: 130,
                        margin: const EdgeInsets.only(right: 12),
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: isDark
                              ? AppColors.darkCardBg
                              : Colors.blue.shade50,
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: Colors.blue.shade200),
                        ),
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            CircleAvatar(
                              radius: 26,
                              backgroundImage: photoUrl != null
                                  ? NetworkImage(photoUrl)
                                  : null,
                              backgroundColor: Colors.blue.shade100,
                              child: photoUrl == null
                                  ? Text(
                                      initial,
                                      style: TextStyle(
                                        fontWeight: FontWeight.bold,
                                        color: Colors.blue.shade700,
                                      ),
                                    )
                                  : null,
                            ),
                            const SizedBox(height: 8),
                            Text(
                              name,
                              style: const TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w600,
                              ),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              textAlign: TextAlign.center,
                            ),
                            if (jobTitle.isNotEmpty || company.isNotEmpty)
                              Text(
                                jobTitle.isNotEmpty ? jobTitle : company,
                                style: TextStyle(
                                  fontSize: 10,
                                  color: Colors.grey[600],
                                ),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                              ),
                            if (rating > 0) ...[
                              const SizedBox(height: 4),
                              Row(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  Icon(
                                    Icons.star,
                                    size: 12,
                                    color: Colors.amber.shade600,
                                  ),
                                  const SizedBox(width: 2),
                                  Text(
                                    rating.toStringAsFixed(1),
                                    style: const TextStyle(fontSize: 11),
                                  ),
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

  int _calculateMentorScore(
    Map<String, dynamic> mentor,
    List<String> prefTypes,
    List<String> prefSkills,
  ) {
    var total = 0;

    // Check mentorship focus match
    final focusRaw = mentor['mentorshipFocus'];
    if (focusRaw is List) {
      for (final focus in focusRaw) {
        if (prefTypes.any(
          (t) => t.toLowerCase().contains(focus.toString().toLowerCase()),
        )) {
          total = total + 10;
        }
      }
    }

    // Check skills match
    final skillsRaw = mentor['skills'];
    if (skillsRaw is List) {
      for (final skill in skillsRaw) {
        if (prefSkills.any(
          (s) => s.toLowerCase() == skill.toString().toLowerCase(),
        )) {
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

    // Check if there's a mentorship relationship (mentor viewing student)
    if (viewerRole == 'mentor' && viewedRole == 'student') {
      return FutureBuilder<QuerySnapshot>(
        future: FirebaseFirestore.instance
            .collection('mentorship_requests')
            .where(
              'mentorId',
              isEqualTo: FirebaseAuth.instance.currentUser?.uid,
            )
            .where('studentId', isEqualTo: widget.userId)
            .where('status', isEqualTo: 'approved')
            .limit(1)
            .get(),
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const Padding(
              padding: EdgeInsets.all(16),
              child: Center(child: CircularProgressIndicator()),
            );
          }

          // If mentorship exists, show mentorship-specific buttons
          if (snapshot.hasData && snapshot.data!.docs.isNotEmpty) {
            return Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              child: Column(
                children: [
                  // "Our Mentorship" badge
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 10,
                    ),
                    decoration: BoxDecoration(
                      color: Colors.blue.withOpacity(0.1),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: Colors.blue.withOpacity(0.3)),
                    ),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(Icons.handshake, color: Colors.blue, size: 18),
                        const SizedBox(width: 8),
                        Text(
                          'Active Mentorship',
                          style: TextStyle(
                            color: Colors.blue[700],
                            fontWeight: FontWeight.bold,
                            fontSize: 15,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 12),
                  // Action buttons row
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: () => _startConversation(),
                          icon: const Icon(Icons.chat_bubble_outline, size: 18),
                          label: const Text('Chat'),
                          style: OutlinedButton.styleFrom(
                            foregroundColor: Colors.blue,
                            padding: const EdgeInsets.symmetric(vertical: 14),
                            side: BorderSide(color: Colors.blue.shade300),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(8),
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      // Only show Schedule button to students, not mentors
                      if (_viewerRole == 'student')
                        Expanded(
                          child: FilledButton.icon(
                            onPressed: () => _bookSession(),
                            icon: const Icon(Icons.calendar_today, size: 18),
                            label: const Text('Schedule'),
                            style: FilledButton.styleFrom(
                              backgroundColor: Colors.blue,
                              padding: const EdgeInsets.symmetric(vertical: 14),
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(8),
                              ),
                            ),
                          ),
                        ),
                    ],
                  ),
                ],
              ),
            );
          }

          // No mentorship relationship - show default buttons
          return _buildDefaultActionButtons();
        },
      );
    }

    // For all other cases, show default buttons
    return _buildDefaultActionButtons();
  }

  Widget _buildDefaultActionButtons() {
    final viewedRole = _viewedRole;
    final viewerRole = _viewerRole;

    List<Widget> buttons = [];

    // Primary action based on viewer → viewed role
    if (viewerRole == 'student') {
      if (viewedRole == 'mentor') {
        buttons.add(
          _buildPrimaryActionButton(
            'Request Mentorship',
            Icons.handshake,
            Colors.blue,
            () => _requestMentorship(),
          ),
        );
      } else if (viewedRole == 'tutor') {
        buttons.add(
          _buildPrimaryActionButton(
            'Book Session',
            Icons.calendar_today,
            Colors.orange,
            () => _bookSession(),
          ),
        );
      }
    }

    // Message button for everyone
    buttons.add(
      _buildSecondaryActionButton(
        'Message',
        Icons.message,
        () => _startConversation(),
      ),
    );

    // Save/Connect button
    if (viewedRole == 'mentor' || viewedRole == 'tutor') {
      buttons.add(
        _buildSecondaryActionButton(
          'Save',
          Icons.bookmark_border,
          () => _saveProfile(),
        ),
      );
    } else {
      buttons.add(
        _buildSecondaryActionButton(
          'Connect',
          Icons.person_add,
          () => _sendConnection(),
        ),
      );
    }

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      child: Column(
        children: [
          if (buttons.isNotEmpty && buttons[0] is! SizedBox) buttons[0],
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

  Widget _buildPrimaryActionButton(
    String label,
    IconData icon,
    Color color,
    VoidCallback onTap,
  ) {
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
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
          ),
        ),
      ),
    );
  }

  Widget _buildSecondaryActionButton(
    String label,
    IconData icon,
    VoidCallback onTap,
  ) {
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
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(const SnackBar(content: Text('Mentorship request sent!')));
  }

  Future<void> _bookSession() async {
    final currentUserId = FirebaseAuth.instance.currentUser?.uid;
    if (currentUserId == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please sign in to book a session')),
      );
      return;
    }

    // Find the mentorship relationship
    try {
      final mentorshipQuery = await FirebaseFirestore.instance
          .collection('mentorship_requests')
          .where('mentorId', isEqualTo: currentUserId)
          .where('studentId', isEqualTo: widget.userId)
          .where('status', isEqualTo: 'approved')
          .limit(1)
          .get();

      if (mentorshipQuery.docs.isEmpty) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('No active mentorship found')),
        );
        return;
      }

      final mentorshipId = mentorshipQuery.docs.first.id;

      // Navigate to session booking screen
      final currentUserData = await FirebaseFirestore.instance
          .collection('users')
          .doc(currentUserId)
          .get();
      final mentorName = currentUserData.data()?['fullName'] ?? 'Mentor';

      Navigator.push(
        context,
        MaterialPageRoute(
          builder: (_) => SessionBookingScreen(
            mentorId: currentUserId,
            mentorshipId: mentorshipId,
            mentorName: mentorName,
          ),
        ),
      );
    } catch (e) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Error: $e')));
    }
  }

  Future<void> _startConversation() async {
    final currentUserId = FirebaseAuth.instance.currentUser?.uid;
    if (currentUserId == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please sign in to send messages')),
      );
      return;
    }

    // Check if there's a mentorship relationship
    try {
      final mentorshipQuery = await FirebaseFirestore.instance
          .collection('mentorship_requests')
          .where('mentorId', isEqualTo: currentUserId)
          .where('studentId', isEqualTo: widget.userId)
          .where('status', isEqualTo: 'approved')
          .limit(1)
          .get();

      if (mentorshipQuery.docs.isNotEmpty) {
        final mentorshipId = mentorshipQuery.docs.first.id;

        // Navigate to mentorship chat screen
        Navigator.push(
          context,
          MaterialPageRoute(
            builder: (_) => MentorshipChatScreen(
              mentorshipId: mentorshipId,
              otherUserName: _userData?['fullName'] ?? 'Student',
              otherUserId: widget.userId,
            ),
          ),
        );
      } else {
        // Fallback to DM screen
        Navigator.pushNamed(
          context,
          '/dm/chat',
          arguments: {
            'otherUserId': widget.userId,
            'otherUserName': _userData?['fullName'] ?? 'User',
          },
        );
      }
    } catch (e) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Error: $e')));
    }
  }

  void _saveProfile() {
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(const SnackBar(content: Text('Profile saved!')));
  }

  void _sendConnection() {
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(const SnackBar(content: Text('Connection request sent!')));
  }

  // ==================== BUILD METHOD ====================
  @override
  Widget build(BuildContext context) {
    if (_isLoading) {
      return const GradientScaffold(
        body: Center(child: CircularProgressIndicator()),
      );
    }

    if (_userData == null) {
      return GradientScaffold(
        appBar: AppBar(title: const Text('Profile')),
        body: Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.person_off, size: 64, color: Colors.grey[400]),
              const SizedBox(height: 16),
              Text(
                'User not found',
                style: TextStyle(fontSize: 18, color: Colors.grey[600]),
              ),
            ],
          ),
        ),
      );
    }

    final data = _userData!;
    // Fallback to Firebase Auth displayName if fullName not in Firestore
    String fullName = (data['fullName'] ?? '').toString();
    if (fullName.isEmpty) {
      fullName =
          FirebaseAuth.instance.currentUser?.displayName ?? 'Unknown User';
    }
    final role = data['role'] as String?;
    final bio = data['bio'] as String?;
    final photoUrl = (data['photoUrl'] ?? data['profileImageUrl']) as String?;
    final initial = fullName.isNotEmpty ? fullName[0].toUpperCase() : 'U';
    // Verified if explicitly verified OR if mentor/admin role (approved by admin)
    final rawRole = (data['role'] ?? 'student').toString().toLowerCase();
    final verified =
        data['verified'] == true ||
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
    final gender = data['gender'] as String?;
    final location = [
      state,
      country,
    ].where((e) => e != null && e.isNotEmpty).join(', ');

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

    return GradientScaffold(
      appBar: AppBar(
        title: const Text('Profile'),
        backgroundColor: Colors.transparent,
        elevation: 0,
        actions: _isOwnProfile
            ? [
                IconButton(
                  icon: const Icon(Icons.edit_outlined),
                  onPressed: () {
                    Navigator.pushNamed(
                      context,
                      '/onboarding/profile/student',
                    ).then((_) {
                      setState(() {
                        _isLoading = true;
                      });
                      _loadUserData();
                    });
                  },
                  tooltip: 'Edit Profile',
                ),
                IconButton(
                  icon: const Icon(Icons.inbox),
                  onPressed: () => Navigator.pushNamed(context, '/dm/inbox'),
                ),
              ]
            : null,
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
                  // Avatar with camera badge for own profile
                  GestureDetector(
                    onTap: _isOwnProfile
                        ? () async {
                            final option = await showModalBottomSheet<String>(
                              context: context,
                              builder: (ctx) {
                                return SafeArea(
                                  child: Column(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      ListTile(
                                        leading: const Icon(Icons.camera_alt),
                                        title: const Text('Take Photo'),
                                        onTap: () =>
                                            Navigator.pop(ctx, 'camera'),
                                      ),
                                      ListTile(
                                        leading: const Icon(
                                          Icons.photo_library,
                                        ),
                                        title: const Text(
                                          'Choose from Gallery',
                                        ),
                                        onTap: () =>
                                            Navigator.pop(ctx, 'gallery'),
                                      ),
                                      if (photoUrl != null)
                                        ListTile(
                                          leading: const Icon(Icons.delete),
                                          title: const Text('Remove Photo'),
                                          onTap: () =>
                                              Navigator.pop(ctx, 'remove'),
                                        ),
                                      const SizedBox(height: 8),
                                    ],
                                  ),
                                );
                              },
                            );

                            if (option == null) return;

                            try {
                              if (option == 'remove') {
                                await UserService().upsertUser(
                                  uid: widget.userId,
                                  data: {'photoUrl': null},
                                );
                                setState(() {
                                  _isLoading = true;
                                });
                                await _loadUserData();
                                if (mounted) {
                                  ScaffoldMessenger.of(context).showSnackBar(
                                    const SnackBar(
                                      content: Text('Profile photo removed'),
                                    ),
                                  );
                                }
                                return;
                              }

                              final picker = ImagePicker();
                              final XFile? image = await picker.pickImage(
                                source: option == 'camera'
                                    ? ImageSource.camera
                                    : ImageSource.gallery,
                                maxWidth: 1024,
                                maxHeight: 1024,
                                imageQuality: 85,
                              );

                              if (image == null) return;

                              if (mounted) {
                                showDialog(
                                  context: context,
                                  barrierDismissible: false,
                                  builder: (_) => const Center(
                                    child: CircularProgressIndicator(),
                                  ),
                                );
                              }

                              final bytes = await image.readAsBytes();
                              final ref = FirebaseStorage.instance.ref().child(
                                'profile_pictures/${widget.userId}_${DateTime.now().millisecondsSinceEpoch}.jpg',
                              );
                              await ref.putData(
                                bytes,
                                SettableMetadata(contentType: 'image/jpeg'),
                              );
                              final downloadUrl = await ref.getDownloadURL();

                              await UserService().upsertUser(
                                uid: widget.userId,
                                data: {'photoUrl': downloadUrl},
                              );

                              if (mounted) Navigator.of(context).pop();
                              setState(() {
                                _isLoading = true;
                              });
                              await _loadUserData();

                              if (mounted) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(
                                    content: Text(
                                      'Profile photo updated successfully!',
                                    ),
                                  ),
                                );
                              }
                            } catch (e) {
                              if (mounted && Navigator.of(context).canPop()) {
                                Navigator.of(context).pop();
                              }
                              if (mounted) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  SnackBar(
                                    content: Text('Failed to update photo: $e'),
                                  ),
                                );
                              }
                            }
                          }
                        : null,
                    child: Stack(
                      children: [
                        Container(
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            border: Border.all(
                              color: roleColor.withOpacity(0.3),
                              width: 3,
                            ),
                          ),
                          child: CircleAvatar(
                            radius: 40,
                            backgroundColor: roleColor.withOpacity(0.1),
                            backgroundImage: photoUrl != null
                                ? NetworkImage(photoUrl)
                                : null,
                            child: photoUrl == null
                                ? Text(
                                    initial,
                                    style: TextStyle(
                                      fontSize: 28,
                                      fontWeight: FontWeight.bold,
                                      color: roleColor,
                                    ),
                                  )
                                : null,
                          ),
                        ),
                        if (_isOwnProfile)
                          Positioned(
                            bottom: 0,
                            right: 0,
                            child: Container(
                              padding: const EdgeInsets.all(6),
                              decoration: BoxDecoration(
                                color: roleColor,
                                shape: BoxShape.circle,
                                border: Border.all(
                                  color: isDark
                                      ? AppColors.darkCardBg
                                      : Colors.white,
                                  width: 2,
                                ),
                              ),
                              child: const Icon(
                                Icons.camera_alt,
                                size: 14,
                                color: Colors.white,
                              ),
                            ),
                          ),
                      ],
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
                          style: TextStyle(
                            fontSize: 20,
                            fontWeight: FontWeight.bold,
                            color: isDark ? Colors.white : Colors.black87,
                          ),
                        ),
                        const SizedBox(height: 8),
                        Row(
                          children: [
                            _buildRoleBadge(role, light: false),
                            if (verified) ...[
                              const SizedBox(width: 8),
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 8,
                                  vertical: 4,
                                ),
                                decoration: BoxDecoration(
                                  color: Colors.green.withOpacity(0.1),
                                  borderRadius: BorderRadius.circular(12),
                                ),
                                child: Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Icon(
                                      Icons.verified,
                                      size: 14,
                                      color: Colors.green[700],
                                    ),
                                    const SizedBox(width: 4),
                                    Text(
                                      'Verified',
                                      style: TextStyle(
                                        color: Colors.green[700],
                                        fontSize: 11,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ],
                        ),
                        if (country != null || state != null) ...[
                          const SizedBox(height: 6),
                          Row(
                            children: [
                              Icon(
                                Icons.location_on,
                                size: 14,
                                color: Colors.grey[600],
                              ),
                              const SizedBox(width: 4),
                              Text(
                                [state, country]
                                    .where((e) => e != null && e.isNotEmpty)
                                    .join(', '),
                                style: TextStyle(
                                  color: Colors.grey[600],
                                  fontSize: 13,
                                ),
                              ),
                            ],
                          ),
                        ],
                        if (_viewedRole == 'mentor' &&
                            (company?.isNotEmpty == true ||
                                jobTitle?.isNotEmpty == true)) ...[
                          const SizedBox(height: 6),
                          Text(
                            [jobTitle, company]
                                .where((e) => e != null && e.isNotEmpty)
                                .join(' at '),
                            style: TextStyle(
                              color: Colors.grey[600],
                              fontSize: 13,
                            ),
                          ),
                        ] else if (institution?.isNotEmpty == true) ...[
                          const SizedBox(height: 6),
                          Text(
                            [course, institution]
                                .where((e) => e != null && e.isNotEmpty)
                                .join(' • '),
                            style: TextStyle(
                              color: Colors.grey[600],
                              fontSize: 13,
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),

          // Action buttons for non-own profiles
          if (!_isOwnProfile) SliverToBoxAdapter(child: _buildActionButtons()),

          // TabBar
          SliverToBoxAdapter(
            child: Container(
              color: isDark ? AppColors.darkGradientBottom : Colors.grey[100],
              child: TabBar(
                controller: _tabController,
                labelColor: isDark ? Colors.white : Colors.black87,
                unselectedLabelColor: Colors.grey,
                indicatorColor: roleColor,
                indicatorWeight: 3,
                tabs: const [
                  Tab(text: 'Profile'),
                  Tab(text: 'Activities'),
                ],
              ),
            ),
          ),

          // TabBarView content in Sliver
          SliverFillRemaining(
            child: TabBarView(
              controller: _tabController,
              children: [
                // Profile Tab - all existing content
                SingleChildScrollView(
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
                            (bio?.isNotEmpty == true)
                                ? bio!
                                : '• No bio added yet',
                            style: TextStyle(
                              fontSize: 14,
                              height: 1.5,
                              color: (bio?.isNotEmpty == true)
                                  ? (isDark ? Colors.white70 : Colors.black87)
                                  : Colors.grey[500],
                            ),
                          ),
                        ),

                        // My Mentors Section (Students Only - Own Profile)
                        _buildMyMentorsSection(),

                        // Voice Tutor Preferences (Students Only - Own Profile)
                        _buildVoiceTutorPreferencesSection(),

                        // My Mentees Section (Mentors Only - Own Profile)
                        _buildMyMenteesSection(),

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
                                  _buildDetailRow(
                                    Icons.business,
                                    'Company',
                                    company!,
                                  ),
                                if (jobTitle?.isNotEmpty == true)
                                  _buildDetailRow(
                                    Icons.work,
                                    'Title',
                                    jobTitle!,
                                  ),
                              ] else ...[
                                if (institution?.isNotEmpty == true)
                                  _buildDetailRow(
                                    Icons.school,
                                    'Institution',
                                    institution!,
                                  ),
                                if (course?.isNotEmpty == true)
                                  _buildDetailRow(
                                    Icons.menu_book,
                                    'Course',
                                    course!,
                                  ),
                                if (educationLevel?.isNotEmpty == true)
                                  _buildDetailRow(
                                    Icons.grade,
                                    'Level',
                                    educationLevel!,
                                  ),
                                if (gender?.isNotEmpty == true)
                                  _buildDetailRow(Icons.wc, 'Gender', gender!),
                                if (country != null || state != null)
                                  _buildDetailRow(
                                    Icons.location_on,
                                    'Location',
                                    [state, country]
                                        .where((e) => e != null && e.isNotEmpty)
                                        .join(', '),
                                  ),
                              ],
                              if ((institution?.isEmpty ?? true) &&
                                  (company?.isEmpty ?? true) &&
                                  (gender?.isEmpty ?? true))
                                Padding(
                                  padding: const EdgeInsets.symmetric(
                                    vertical: 16,
                                  ),
                                  child: Text(
                                    'No details yet',
                                    style: TextStyle(color: Colors.grey[400]),
                                  ),
                                ),
                            ],
                          ),
                        ),

                        // Skills/Expertise/Subjects section
                        _buildSection(
                          title: _viewedRole == 'mentor'
                              ? 'Expertise'
                              : _viewedRole == 'tutor'
                              ? 'Subjects'
                              : 'Skills & Interests',
                          icon: Icons.lightbulb_outline,
                          onEdit: _editSkills,
                          content: skills.isNotEmpty
                              ? Wrap(
                                  spacing: 8,
                                  runSpacing: 8,
                                  children: skills
                                      .map(
                                        (skill) =>
                                            _buildSkillChip(skill, roleColor),
                                      )
                                      .toList(),
                                )
                              : Text(
                                  _viewedRole == 'mentor'
                                      ? '• No expertise listed'
                                      : _viewedRole == 'tutor'
                                      ? '• No subjects listed'
                                      : '• No skills listed',
                                  style: TextStyle(
                                    color: Colors.grey[500],
                                    fontSize: 14,
                                  ),
                                ),
                        ),

                        // Looking For section (opportunities)
                        _buildLookingForSection(),

                        // Student-specific preference sections
                        _buildCertificationsSection(),
                        _buildAchievementsSection(),
                        _buildMentorshipPreferencesSection(),

                        // Recommended mentors (only for own student profile with preferences)
                        _buildRecommendedMentorsSection(),

                        const SizedBox(height: 20),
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

  // ==================== ACTIVITIES TAB ====================
  Widget _buildActivitiesTab() {
    return StreamBuilder<QuerySnapshot>(
      stream: FirebaseFirestore.instance
          .collection('posts')
          .where('authorId', isEqualTo: widget.userId)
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
                  Icon(
                    Icons.article_outlined,
                    size: 64,
                    color: Colors.grey[400],
                  ),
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
        final isDark = Theme.of(context).brightness == Brightness.dark;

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
                color: isDark ? AppColors.darkCardBg : Colors.white,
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
                        Icon(
                          Icons.how_to_vote,
                          size: 14,
                          color: Colors.grey[600],
                        ),
                        const SizedBox(width: 4),
                        Text(
                          '${(data['pollOptions'] as List?)?.length ?? 0} options',
                          style: TextStyle(
                            fontSize: 12,
                            color: Colors.grey[600],
                          ),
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
                        Icon(
                          Icons.help_outline,
                          size: 14,
                          color: Colors.grey[600],
                        ),
                        const SizedBox(width: 4),
                        Text(
                          '${(data['quizOptions'] as List?)?.length ?? 0} options',
                          style: TextStyle(
                            fontSize: 12,
                            color: Colors.grey[600],
                          ),
                        ),
                      ],
                    ),
                  ] else if (text.isNotEmpty) ...[
                    // Regular text content
                    Text(
                      text,
                      style: TextStyle(
                        fontSize: 14,
                        color: isDark
                            ? Colors.grey.shade300
                            : Colors.grey.shade700,
                        height: 1.5,
                      ),
                      maxLines: 4,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ],

                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Icon(
                        Icons.favorite_border,
                        size: 16,
                        color: Colors.grey[600],
                      ),
                      const SizedBox(width: 4),
                      Text(
                        '$likesCount',
                        style: TextStyle(fontSize: 12, color: Colors.grey[600]),
                      ),
                      const SizedBox(width: 16),
                      Icon(
                        Icons.comment_outlined,
                        size: 16,
                        color: Colors.grey[600],
                      ),
                      const SizedBox(width: 4),
                      Text(
                        '$commentsCount',
                        style: TextStyle(fontSize: 12, color: Colors.grey[600]),
                      ),
                      const Spacer(),
                      if (createdAt != null)
                        Text(
                          _formatPostDate(createdAt.toDate()),
                          style: TextStyle(
                            fontSize: 11,
                            color: Colors.grey[500],
                          ),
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

  String _formatPostDate(DateTime date) {
    final now = DateTime.now();
    final diff = now.difference(date);

    if (diff.inDays > 365) return '${(diff.inDays / 365).floor()}y ago';
    if (diff.inDays > 30) return '${(diff.inDays / 30).floor()}mo ago';
    if (diff.inDays > 0) return '${diff.inDays}d ago';
    if (diff.inHours > 0) return '${diff.inHours}h ago';
    if (diff.inMinutes > 0) return '${diff.inMinutes}m ago';
    return 'Just now';
  }

  Future<Map<String, dynamic>> _getMentorshipStats() async {
    try {
      final userId = widget.userId;

      // Count mentees
      final menteesSnapshot = await FirebaseFirestore.instance
          .collection('mentorship_requests')
          .where('mentorId', isEqualTo: userId)
          .where('status', isEqualTo: 'approved')
          .get();

      // Count completed sessions
      final sessionsSnapshot = await FirebaseFirestore.instance
          .collection('mentorshipSessions')
          .where('mentorId', isEqualTo: userId)
          .where('status', isEqualTo: 'completed')
          .get();

      // Calculate average rating from reviews
      final reviewsSnapshot = await FirebaseFirestore.instance
          .collection('mentor_reviews')
          .where('mentorId', isEqualTo: userId)
          .get();

      double avgRating = 5.0; // Default 5.0 if no reviews
      if (reviewsSnapshot.docs.isNotEmpty) {
        final ratings = reviewsSnapshot.docs.map(
          (doc) => ((doc.data()['rating'] ?? 5) as num).toDouble(),
        );
        avgRating = ratings.reduce((a, b) => a + b) / ratings.length;
      }

      return {
        'mentees': menteesSnapshot.docs.length,
        'sessions': sessionsSnapshot.docs.length,
        'rating': avgRating,
      };
    } catch (e) {
      return {'mentees': 0, 'sessions': 0, 'rating': 5.0};
    }
  }

  // ==================== MY MENTEES SECTION (MENTOR PROFILE) ====================
  Widget _buildMyMenteesSection() {
    if (!_isOwnProfile || _viewedRole != 'mentor')
      return const SizedBox.shrink();

    return StreamBuilder<QuerySnapshot>(
      stream: FirebaseFirestore.instance
          .collection('mentorship_requests')
          .where('mentorId', isEqualTo: widget.userId)
          .where('status', isEqualTo: 'approved')
          .snapshots(),
      builder: (context, snapshot) {
        if (!snapshot.hasData ||
            snapshot.connectionState == ConnectionState.waiting) {
          return const SizedBox.shrink();
        }

        final mentees = snapshot.data!.docs;
        if (mentees.isEmpty) return const SizedBox.shrink();

        final isDark = Theme.of(context).brightness == Brightness.dark;
        final cardColor = isDark ? AppColors.darkCardBg : Colors.white;

        return Card(
          elevation: 2,
          margin: const EdgeInsets.only(bottom: 16),
          color: cardColor,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Header
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: isDark
                      ? Colors.blue.shade900.withOpacity(0.3)
                      : Colors.blue.shade50,
                  borderRadius: const BorderRadius.only(
                    topLeft: Radius.circular(12),
                    topRight: Radius.circular(12),
                  ),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.people, color: Colors.blue, size: 22),
                    const SizedBox(width: 12),
                    const Expanded(
                      child: Text(
                        'My Mentees',
                        style: TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: Colors.blue,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Text(
                        '${mentees.length}',
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 12,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ),
                  ],
                ),
              ),

              // Mentee Cards
              ...mentees.map((doc) {
                final data = doc.data() as Map<String, dynamic>;
                final studentId = data['studentId'] as String?;

                if (studentId == null) return const SizedBox.shrink();

                return FutureBuilder<DocumentSnapshot>(
                  future: FirebaseFirestore.instance
                      .collection('users')
                      .doc(studentId)
                      .get(),
                  builder: (context, studentSnapshot) {
                    if (!studentSnapshot.hasData) {
                      return const Padding(
                        padding: EdgeInsets.all(16.0),
                        child: Center(child: CircularProgressIndicator()),
                      );
                    }

                    final studentData =
                        studentSnapshot.data!.data() as Map<String, dynamic>?;
                    if (studentData == null) return const SizedBox.shrink();

                    final studentName = studentData['fullName'] ?? 'Mentee';
                    final institution = studentData['institution'] ?? '';
                    final course = studentData['course'] ?? '';
                    final photoUrl = studentData['photoUrl'] as String?;
                    final initial = studentName.isNotEmpty
                        ? studentName[0].toUpperCase()
                        : 'M';

                    return InkWell(
                      onTap: () {
                        Navigator.pushNamed(
                          context,
                          '/profile',
                          arguments: studentId,
                        );
                      },
                      child: Container(
                        padding: const EdgeInsets.all(16),
                        decoration: BoxDecoration(
                          border: Border(
                            bottom: BorderSide(
                              color: isDark
                                  ? Colors.grey.shade800
                                  : Colors.grey.shade200,
                            ),
                          ),
                        ),
                        child: Row(
                          children: [
                            CircleAvatar(
                              radius: 26,
                              backgroundColor: Colors.green.shade100,
                              backgroundImage: photoUrl != null
                                  ? NetworkImage(photoUrl)
                                  : null,
                              child: photoUrl == null
                                  ? Text(
                                      initial,
                                      style: TextStyle(
                                        fontSize: 18,
                                        fontWeight: FontWeight.bold,
                                        color: Colors.green.shade900,
                                      ),
                                    )
                                  : null,
                            ),
                            const SizedBox(width: 16),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    studentName,
                                    style: TextStyle(
                                      fontWeight: FontWeight.bold,
                                      fontSize: 15,
                                      color: isDark
                                          ? Colors.white
                                          : Colors.black87,
                                    ),
                                  ),
                                  if (course.isNotEmpty ||
                                      institution.isNotEmpty)
                                    Text(
                                      [
                                        course,
                                        institution,
                                      ].where((e) => e.isNotEmpty).join(' • '),
                                      style: TextStyle(
                                        fontSize: 13,
                                        color: Colors.grey[600],
                                      ),
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                ],
                              ),
                            ),
                            Icon(Icons.chevron_right, color: Colors.grey[400]),
                          ],
                        ),
                      ),
                    );
                  },
                );
              }).toList(),
            ],
          ),
        );
      },
    );
  }
}
