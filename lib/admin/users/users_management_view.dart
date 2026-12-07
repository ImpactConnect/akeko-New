import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:intl/intl.dart';

/// Admin view for managing users and viewing their activities
class UsersManagementView extends StatefulWidget {
  const UsersManagementView({super.key});

  @override
  State<UsersManagementView> createState() => _UsersManagementViewState();
}

class _UsersManagementViewState extends State<UsersManagementView> {
  final _db = FirebaseFirestore.instance;
  final _searchController = TextEditingController();
  String _searchQuery = '';
  String? _roleFilter;
  String? _educationFilter;
  String? _selectedUserId;
  Map<String, dynamic>? _selectedUserData;
  Map<String, dynamic>? _selectedMentorData; // Mentor profile from mentors collection
  bool _loadingMentorData = false;

  final List<String> _roles = [
    'All',
    'student',
    'parent',
    'institution_admin',
    'teacher',
    'mentor',
    'admin',
  ];

  final List<String> _educationFilters = [
    'All',
    'Secondary',
    'Undergraduate',
    'Graduate',
    'Incomplete',
  ];

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Row(
        children: [
          // Users list panel
          Expanded(
            flex: 2,
            child: Column(
              children: [
                // Header
                Container(
                  padding: const EdgeInsets.all(16),
                  color: Colors.grey.shade100,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          const Icon(Icons.people, size: 28, color: Colors.deepPurple),
                          const SizedBox(width: 12),
                          Text(
                            'Users Management',
                            style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                                  fontWeight: FontWeight.bold,
                                ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 16),
                      Row(
                        children: [
                          Expanded(
                            flex: 2,
                            child: TextField(
                              controller: _searchController,
                              decoration: InputDecoration(
                                hintText: 'Search by name or email...',
                                prefixIcon: const Icon(Icons.search),
                                border: OutlineInputBorder(
                                  borderRadius: BorderRadius.circular(8),
                                ),
                                filled: true,
                                fillColor: Colors.white,
                                contentPadding: const EdgeInsets.symmetric(horizontal: 12),
                              ),
                              onChanged: (val) => setState(() => _searchQuery = val.toLowerCase()),
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: DropdownButtonFormField<String>(
                              value: _roleFilter,
                              decoration: InputDecoration(
                                labelText: 'Role',
                                border: OutlineInputBorder(
                                  borderRadius: BorderRadius.circular(8),
                                ),
                                filled: true,
                                fillColor: Colors.white,
                                contentPadding: const EdgeInsets.symmetric(horizontal: 12),
                              ),
                              items: _roles.map((role) {
                                return DropdownMenuItem(
                                  value: role == 'All' ? null : role,
                                  child: Text(role.replaceAll('_', ' ').capitalize()),
                                );
                              }).toList(),
                              onChanged: (val) => setState(() => _roleFilter = val),
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: DropdownButtonFormField<String>(
                              value: _educationFilter,
                              decoration: InputDecoration(
                                labelText: 'Track / Stage',
                                border: OutlineInputBorder(
                                  borderRadius: BorderRadius.circular(8),
                                ),
                                filled: true,
                                fillColor: Colors.white,
                                contentPadding: const EdgeInsets.symmetric(horizontal: 12),
                              ),
                              items: _educationFilters.map((ed) {
                                return DropdownMenuItem(
                                  value: ed == 'All' ? null : ed,
                                  child: Text(ed),
                                );
                              }).toList(),
                              onChanged: (val) => setState(() => _educationFilter = val),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                // Users list
                Expanded(
                  child: StreamBuilder<QuerySnapshot>(
                    stream: _db.collection('users').snapshots(),
                    builder: (context, snapshot) {
                      if (snapshot.connectionState == ConnectionState.waiting) {
                        return const Center(child: CircularProgressIndicator());
                      }
                      if (!snapshot.hasData || snapshot.data!.docs.isEmpty) {
                        return Center(
                          child: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              Icon(Icons.people_outline, size: 64, color: Colors.grey.shade400),
                              const SizedBox(height: 16),
                              Text(
                                'No users found',
                                style: TextStyle(fontSize: 18, color: Colors.grey.shade600),
                              ),
                            ],
                          ),
                        );
                      }

                      // Filter users
                      var docs = snapshot.data!.docs.where((doc) {
                        final data = doc.data() as Map<String, dynamic>;
                        final name = (data['fullName'] ?? data['displayName'] ?? '').toString().toLowerCase();
                        final email = (data['email'] ?? '').toString().toLowerCase();
                        final role = data['role']?.toString() ?? 'student';

                        // Search filter
                        if (_searchQuery.isNotEmpty &&
                            !name.contains(_searchQuery) &&
                            !email.contains(_searchQuery)) {
                          return false;
                        }

                        // Role filter
                        if (_roleFilter != null && role != _roleFilter) {
                          return false;
                        }

                        // Education / Track filter
                        if (_educationFilter != null) {
                          final edRaw = (data['educationLevel'] ?? '').toString().toLowerCase();
                          final stateVal = (data['state'] ?? '').toString().trim();
                          final cityVal = (data['city'] ?? '').toString().trim();
                          if (_educationFilter == 'Incomplete') {
                            if (role != 'student') return false;
                            final isLegacyIncomplete =
                                edRaw.isEmpty || stateVal.isEmpty || cityVal.isEmpty;
                            if (!isLegacyIncomplete) return false;
                          } else {
                            if (!edRaw.contains(_educationFilter!.toLowerCase())) {
                              return false;
                            }
                          }
                        }

                        return true;
                      }).toList();

                      return Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Padding(
                            padding: const EdgeInsets.all(16),
                            child: Text(
                              '${docs.length} users',
                              style: TextStyle(color: Colors.grey.shade600),
                            ),
                          ),
                          Expanded(
                            child: ListView.builder(
                              padding: const EdgeInsets.symmetric(horizontal: 16),
                              itemCount: docs.length,
                              itemBuilder: (context, index) {
                                final doc = docs[index];
                                final data = doc.data() as Map<String, dynamic>;
                                return _buildUserListItem(doc.id, data);
                              },
                            ),
                          ),
                        ],
                      );
                    },
                  ),
                ),
              ],
            ),
          ),
          const VerticalDivider(width: 1),
          // User details panel
          Expanded(
            flex: 3,
            child: _selectedUserId == null
                ? Center(
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(Icons.person_search, size: 80, color: Colors.grey.shade300),
                        const SizedBox(height: 16),
                        Text(
                          'Select a user to view details',
                          style: TextStyle(fontSize: 18, color: Colors.grey.shade500),
                        ),
                      ],
                    ),
                  )
                : _buildUserDetailsPanel(),
          ),
        ],
      ),
    );
  }

  Widget _buildUserListItem(String id, Map<String, dynamic> data) {
    final name = data['fullName']?.toString() ?? data['displayName']?.toString() ?? 'Unknown';
    final email = data['email']?.toString() ?? '';
    final role = data['role']?.toString() ?? 'student';
    final profileImage = data['profileImage']?.toString() ?? data['photoURL']?.toString();
    final isSelected = _selectedUserId == id;
    final createdAt = data['createdAt'];
    String joinedStr = '';
    if (createdAt != null) {
      final date = createdAt is Timestamp ? createdAt.toDate() : DateTime.tryParse(createdAt.toString());
      if (date != null) {
        joinedStr = 'Joined ${DateFormat('MMM dd, yyyy').format(date)}';
      }
    }

    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      elevation: isSelected ? 3 : 1,
      color: isSelected ? Colors.deepPurple.shade50 : null,
      child: InkWell(
        onTap: () => _selectUser(id, data),
        borderRadius: BorderRadius.circular(8),
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Row(
            children: [
              CircleAvatar(
                radius: 24,
                backgroundColor: Colors.grey.shade200,
                backgroundImage: profileImage != null && profileImage.isNotEmpty
                    ? NetworkImage(profileImage)
                    : null,
                onBackgroundImageError: profileImage != null && profileImage.isNotEmpty
                    ? (_, __) {}
                    : null,
                child: profileImage == null || profileImage.isEmpty
                    ? Text(name.isNotEmpty ? name[0].toUpperCase() : '?')
                    : null,
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      name,
                      style: const TextStyle(fontWeight: FontWeight.bold),
                      overflow: TextOverflow.ellipsis,
                    ),
                    Text(
                      email,
                      style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
                      overflow: TextOverflow.ellipsis,
                    ),
                    if (joinedStr.isNotEmpty)
                      Text(
                        joinedStr,
                        style: TextStyle(fontSize: 11, color: Colors.grey.shade500),
                      ),
                  ],
                ),
              ),
              _roleChip(role),
              const SizedBox(width: 8),
              _buildAccessChip(data),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildAccessChip(Map<String, dynamic> data) {
    final isUnlimited = data['ai_unlimited'] == true;
    final credits = data['ai_credits'] ?? 0;
    
    if (isUnlimited) {
      return Container(
        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
        decoration: BoxDecoration(
          color: Colors.purple.shade100,
          borderRadius: BorderRadius.circular(4),
        ),
        child: const Text('∞', style: TextStyle(color: Colors.purple, fontWeight: FontWeight.bold)),
      );
    }
    
    // Warn if low credits
    final isLow = credits < 10;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
      decoration: BoxDecoration(
        color: isLow ? Colors.red.shade50 : Colors.blue.shade50,
        borderRadius: BorderRadius.circular(4),
        border: Border.all(color: isLow ? Colors.red.shade200 : Colors.blue.shade200),
      ),
      child: Text(
        '$credits Cr',
        style: TextStyle(
          fontSize: 10, 
          color: isLow ? Colors.red : Colors.blue.shade700,
          fontWeight: FontWeight.w600
        ),
      ),
    );
  }

  Widget _roleChip(String role) {
    Color color;
    switch (role.toLowerCase()) {
      case 'admin':
        color = Colors.red;
        break;
      case 'mentor':
        color = Colors.blue;
        break;
      default:
        color = Colors.green;
    }
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: color.withOpacity(0.1),
        borderRadius: BorderRadius.circular(4),
        border: Border.all(color: color.withOpacity(0.5)),
      ),
      child: Text(
        role.capitalize(),
        style: TextStyle(fontSize: 11, color: color, fontWeight: FontWeight.bold),
      ),
    );
  }

  Widget _buildUserDetailsPanel() {
    final data = _selectedUserData!;
    final name = data['fullName']?.toString() ?? data['displayName']?.toString() ?? 'Unknown';
    final email = data['email']?.toString() ?? '';
    final role = data['role']?.toString() ?? 'student';
    final profileImage = data['profileImage']?.toString() ?? data['photoURL']?.toString();
    final verified = data['verified'] == true;

    return DefaultTabController(
      length: 3,
      child: Column(
        children: [
          // User header
          Container(
            padding: const EdgeInsets.all(20),
            color: Colors.grey.shade50,
            child: Row(
              children: [
              CircleAvatar(
                  radius: 40,
                  backgroundColor: Colors.grey.shade200,
                  backgroundImage: profileImage != null && profileImage.isNotEmpty
                      ? NetworkImage(profileImage)
                      : null,
                  onBackgroundImageError: profileImage != null && profileImage.isNotEmpty
                      ? (_, __) {}
                      : null,
                  child: profileImage == null || profileImage.isEmpty
                      ? Text(name.isNotEmpty ? name[0].toUpperCase() : '?', style: const TextStyle(fontSize: 32))
                      : null,
                ),
                const SizedBox(width: 20),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Flexible(
                            child: Text(
                              name,
                              style: const TextStyle(fontSize: 24, fontWeight: FontWeight.bold),
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                          if (verified) ...[
                            const SizedBox(width: 8),
                            const Icon(Icons.verified, color: Colors.blue, size: 20),
                          ],
                        ],
                      ),
                      Text(email, style: TextStyle(color: Colors.grey.shade700)),
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          _roleChip(role),
                          const SizedBox(width: 12),
                          if (data['institution'] != null)
                            Flexible(
                              child: Text(
                                data['institution'].toString(),
                                style: TextStyle(color: Colors.grey.shade600),
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                            const SizedBox(width: 8),
                            _buildAccessChip(data), // Reuse the chip
                        ],
                      ),
                    ],
                  ),
                ),
                // Actions
                PopupMenuButton<String>(
                  icon: const Icon(Icons.more_vert),
                  onSelected: (action) => _handleUserAction(action),
                  itemBuilder: (context) => [
                    PopupMenuItem(
                      value: 'toggle_role',
                      child: Row(
                        children: [
                          Icon(role == 'admin' ? Icons.person : Icons.admin_panel_settings),
                          const SizedBox(width: 8),
                          Text(role == 'admin' ? 'Demote from Admin' : 'Promote to Admin'),
                        ],
                      ),
                    ),
                    PopupMenuItem(
                      value: 'toggle_verified',
                      child: Row(
                        children: [
                          Icon(verified ? Icons.cancel : Icons.verified),
                          const SizedBox(width: 8),
                          Text(verified ? 'Remove Verification' : 'Verify User'),
                        ],
                      ),
                    ),
                    const PopupMenuItem(
                      value: 'manage_access',
                      child: Row(
                        children: [
                          Icon(Icons.token, color: Colors.deepPurple),
                          SizedBox(width: 8),
                          Text('Manage AI Access'),
                        ],
                      ),
                    ),
                    const PopupMenuDivider(),
                    const PopupMenuItem(
                      value: 'delete',
                      child: Row(
                        children: [
                          Icon(Icons.delete, color: Colors.red),
                          SizedBox(width: 8),
                          Text('Delete User', style: TextStyle(color: Colors.red)),
                        ],
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          // Tabs
          const TabBar(
            labelColor: Colors.deepPurple,
            tabs: [
              Tab(text: 'Profile', icon: Icon(Icons.person)),
              Tab(text: 'Activities', icon: Icon(Icons.timeline)),
              Tab(text: 'Sessions', icon: Icon(Icons.school)),
            ],
          ),
          // Tab content
          Expanded(
            child: TabBarView(
              children: [
                _buildProfileTab(data),
                _buildActivitiesTab(),
                _buildSessionsTab(),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildProfileTab(Map<String, dynamic> data) {
    // Merge mentor data if available
    final mergedData = {...data};
    if (_selectedMentorData != null) {
      mergedData.addAll(_selectedMentorData!);
    }
    
    final role = data['role']?.toString() ?? 'student';
    final isMentor = role == 'mentor';
    
    if (_loadingMentorData) {
      return const Center(child: CircularProgressIndicator());
    }
    
    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _sectionTitle('Personal & Location Details'),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                children: [
                  _infoRow('Gender', mergedData['gender']),
                  _infoRow('Country', mergedData['country']),
                  _infoRow('State', mergedData['state']),
                  _infoRow('City', mergedData['city']),
                  _infoRow('Preferred AI Language', mergedData['preferredLanguage']),
                  _infoRow(
                    'Daily Study Goal',
                    mergedData['dailyStudyGoalMins'] != null
                        ? '${mergedData['dailyStudyGoalMins']} mins/day'
                        : null,
                  ),
                  _infoRow(
                    'Registration Schema',
                    mergedData['registrationSchemaVersion'] != null
                        ? 'v${mergedData['registrationSchemaVersion']} (Complete)'
                        : 'Legacy (Enforced on next login)',
                  ),
                  _infoRow('Date of Birth', mergedData['dateOfBirth']),
                ],
              ),
            ),
          ),
          const SizedBox(height: 20),
          _sectionTitle('Education & Life-Stage Track'),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  _infoRow('Education Level', mergedData['educationLevel'] ?? mergedData['careerLevel']),
                  _infoRow('Current Class (Secondary)', mergedData['currentClass']),
                  _infoRow('Academic Stream', mergedData['academicStream']),
                  _infoRow('Career Path Choice', mergedData['careerPathChoice']),
                  _infoRow('Institution', mergedData['institution']),
                  _infoRow('Institution Type', mergedData['institutionType']),
                  _infoRow('Discipline / Course', mergedData['discipline'] ?? mergedData['course']),
                  _infoRow('Current Level (Tertiary)', mergedData['currentLevel']),
                  _infoRow('Area of Specialization', mergedData['specialization']),
                  _infoRow('Highest Qualification', mergedData['highestQualification'] ?? mergedData['qualification']),
                  _infoRow('Primary Goal (Graduate)', mergedData['primaryGoal']),
                  _infoRow('Employment Status', mergedData['employmentStatus']),
                  _infoRow('Current Role / Company', [
                    if (mergedData['currentJobTitle'] != null && mergedData['currentJobTitle'].toString().isNotEmpty)
                      mergedData['currentJobTitle'].toString(),
                    if (mergedData['currentCompany'] != null && mergedData['currentCompany'].toString().isNotEmpty)
                      mergedData['currentCompany'].toString(),
                  ].join(' @ ')),
                  _infoRow('Target Next Role', mergedData['targetRole']),
                  _infoRow('Linked School ID', mergedData['institutionId']),
                  _infoRow('Managed By Parent ID', mergedData['managedByParentId']),
                ],
              ),
            ),
          ),
          if ((mergedData['currentSubjects'] as List?)?.isNotEmpty == true) ...[
            const SizedBox(height: 16),
            _sectionTitle('Registered Subjects (Secondary)'),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: (mergedData['currentSubjects'] as List)
                  .map((s) => Chip(label: Text(s.toString())))
                  .toList(),
            ),
          ],
          if ((mergedData['currentCourses'] as List?)?.isNotEmpty == true) ...[
            const SizedBox(height: 16),
            _sectionTitle('Current Semester Courses (Tertiary)'),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: (mergedData['currentCourses'] as List)
                  .map((s) => Chip(label: Text(s.toString())))
                  .toList(),
            ),
          ],
          if ((mergedData['skills'] as List?)?.isNotEmpty == true) ...[
            const SizedBox(height: 16),
            _sectionTitle('Skills'),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: (mergedData['skills'] as List)
                  .map((s) => Chip(label: Text(s.toString())))
                  .toList(),
            ),
          ],
          if (_selectedUserId != null && role == 'student') ...[
            const SizedBox(height: 16),
            OutlinedButton.icon(
              onPressed: () async {
                await _db.collection('users').doc(_selectedUserId!).update({
                  'state': '',
                  'city': '',
                  'onboardingCompleted': false,
                  'registrationSchemaVersion': FieldValue.delete(),
                });
                if (mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(
                      content: Text(
                        'User flagged to re-verify registration details on next login.',
                      ),
                    ),
                  );
                }
              },
              icon: const Icon(Icons.refresh, size: 16),
              label: const Text('Prompt User to Re-Complete Registration'),
            ),
          ],
          const SizedBox(height: 20),
          
          // Mentor-specific sections
          if (isMentor && _selectedMentorData != null) ...[
            _sectionTitle('Mentor Profile'),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  children: [
                    _infoRow('Experience', _selectedMentorData!['experienceRange']),
                    _infoRow('Rating', _selectedMentorData!['rating']?.toString()),
                    _infoRow('Total Mentees', _selectedMentorData!['totalMentees']?.toString()),
                    _infoRow('Sessions Completed', _selectedMentorData!['sessionsCompleted']?.toString()),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 20),
            if (_selectedMentorData!['expertise'] != null) ...[
              _sectionTitle('Areas of Expertise'),
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: (_selectedMentorData!['expertise'] as List? ?? [])
                        .map((s) => Chip(
                              label: Text(s.toString()),
                              backgroundColor: Colors.blue.shade50,
                            ))
                        .toList(),
                  ),
                ),
              ),
              const SizedBox(height: 20),
            ],
            if (_selectedMentorData!['mentorshipFocus'] != null) ...[
              _sectionTitle('Mentorship Focus'),
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: (_selectedMentorData!['mentorshipFocus'] as List? ?? [])
                        .map((s) => Chip(
                              label: Text(s.toString()),
                              backgroundColor: Colors.purple.shade50,
                            ))
                        .toList(),
                  ),
                ),
              ),
              const SizedBox(height: 20),
            ],
          ],
          
          if (mergedData['bio'] != null && mergedData['bio'].toString().isNotEmpty) ...[
            _sectionTitle('Bio'),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Text(mergedData['bio'].toString()),
              ),
            ),
            const SizedBox(height: 20),
          ],
          if (mergedData['achievements'] != null && mergedData['achievements'].toString().isNotEmpty) ...[
            _sectionTitle('Achievements'),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Text(mergedData['achievements'].toString()),
              ),
            ),
            const SizedBox(height: 20),
          ],
          if (mergedData['skills'] != null && mergedData['skills'] is List && (mergedData['skills'] as List).isNotEmpty) ...[
            _sectionTitle('Skills'),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: (mergedData['skills'] as List)
                      .map((s) => Chip(label: Text(s.toString())))
                      .toList(),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }

  Future<void> _selectUser(String id, Map<String, dynamic> data) async {
    setState(() {
      _selectedUserId = id;
      _selectedUserData = data;
      _selectedMentorData = null;
      _loadingMentorData = data['role'] == 'mentor';
    });
    
    // Load mentor profile if this is a mentor
    if (data['role'] == 'mentor') {
      try {
        // Try to find mentor by mentorId field or userId
        final mentorId = data['mentorId']?.toString() ?? id;
        var mentorDoc = await _db.collection('mentors').doc(mentorId).get();
        
        if (!mentorDoc.exists) {
          // Try querying by userId
          final query = await _db.collection('mentors')
              .where('userId', isEqualTo: id)
              .limit(1)
              .get();
          if (query.docs.isNotEmpty) {
            mentorDoc = query.docs.first;
          }
        }
        
        if (mentorDoc.exists && mounted) {
          setState(() {
            _selectedMentorData = mentorDoc.data();
            _loadingMentorData = false;
          });
        } else if (mounted) {
          setState(() => _loadingMentorData = false);
        }
      } catch (e) {
        if (mounted) {
          setState(() => _loadingMentorData = false);
        }
      }
    }
  }

  Widget _buildActivitiesTab() {
    return FutureBuilder<List<Map<String, dynamic>>>(
      future: _fetchUserActivities(),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }

        if (snapshot.hasError) {
          return Center(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(Icons.error_outline, size: 64, color: Colors.red.shade300),
                const SizedBox(height: 16),
                Text(
                  'Error loading activities',
                  style: TextStyle(color: Colors.grey.shade500),
                ),
                const SizedBox(height: 8),
                Text(
                  snapshot.error.toString(),
                  style: TextStyle(fontSize: 12, color: Colors.grey.shade400),
                  textAlign: TextAlign.center,
                ),
              ],
            ),
          );
        }

        final activities = snapshot.data ?? [];

        if (activities.isEmpty) {
          return Center(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(Icons.history, size: 64, color: Colors.grey.shade300),
                const SizedBox(height: 16),
                Text(
                  'No activities recorded',
                  style: TextStyle(color: Colors.grey.shade500),
                ),
              ],
            ),
          );
        }

        return ListView.builder(
          padding: const EdgeInsets.all(16),
          itemCount: activities.length,
          itemBuilder: (context, index) {
            final activity = activities[index];
            return _buildActivityItem(
              icon: activity['icon'] as IconData,
              iconColor: activity['color'] as Color,
              title: activity['title'] as String,
              subtitle: activity['subtitle'] as String,
              timestamp: activity['timestamp'],
            );
          },
        );
      },
    );
  }

  Future<List<Map<String, dynamic>>> _fetchUserActivities() async {
    if (_selectedUserId == null) {
      print('🔍 [Activities] No user selected');
      return [];
    }
    
    print('🔍 [Activities] Fetching for user: $_selectedUserId');
    List<Map<String, dynamic>> activities = [];
    
    try {
      // Fetch career assessments
      print('🔍 [Activities] Querying career_assessments...');
      final careerDocs = await _db
          .collection('users')
          .doc(_selectedUserId)
          .collection('career_assessments')
          .limit(10)
          .get();
      
      print('🔍 [Activities] Found ${careerDocs.docs.length} career assessments');
      for (var doc in careerDocs.docs) {
        final data = doc.data();
        print('🔍 [Activities] Career doc: ${doc.id} -> $data');
        activities.add({
          'icon': Icons.psychology,
          'color': Colors.orange,
          'title': 'Career Assessment',
          'subtitle': data['careerPath']?.toString() ?? 'Assessment completed',
          'timestamp': data['createdAt'] ?? data['created_at'],
        });
      }
    } catch (e) {
      print('❌ [Activities] Error fetching career_assessments: $e');
    }
    
    try {
      // Fetch saved opportunities
      print('🔍 [Activities] Querying saved_opportunities...');
      final savedDocs = await _db
          .collection('users')
          .doc(_selectedUserId)
          .collection('saved_opportunities')
          .limit(10)
          .get();
      
      print('🔍 [Activities] Found ${savedDocs.docs.length} saved opportunities');
      for (var doc in savedDocs.docs) {
        final data = doc.data();
        print('🔍 [Activities] Saved opp doc: ${doc.id} -> $data');
        activities.add({
          'icon': Icons.bookmark,
          'color': Colors.blue,
          'title': 'Saved Opportunity',
          'subtitle': data['title']?.toString() ?? 'Opportunity saved',
          'timestamp': data['savedAt'] ?? data['createdAt'],
        });
      }
    } catch (e) {
      print('❌ [Activities] Error fetching saved_opportunities: $e');
    }
    
    // Sort by timestamp (newest first)
    activities.sort((a, b) {
      final aTime = a['timestamp'];
      final bTime = b['timestamp'];
      if (aTime == null && bTime == null) return 0;
      if (aTime == null) return 1;
      if (bTime == null) return -1;
      final aDate = aTime is Timestamp ? aTime.toDate() : DateTime.tryParse(aTime.toString());
      final bDate = bTime is Timestamp ? bTime.toDate() : DateTime.tryParse(bTime.toString());
      if (aDate == null || bDate == null) return 0;
      return bDate.compareTo(aDate);
    });
    
    print('🔍 [Activities] Total activities found: ${activities.length}');
    return activities;
  }

  Widget _buildSessionsTab() {
    return FutureBuilder<List<Map<String, dynamic>>>(
      future: _fetchUserSessions(),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }

        if (snapshot.hasError) {
          return Center(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(Icons.error_outline, size: 64, color: Colors.red.shade300),
                const SizedBox(height: 16),
                Text(
                  'Error loading sessions',
                  style: TextStyle(color: Colors.grey.shade500),
                ),
                const SizedBox(height: 8),
                Text(
                  snapshot.error.toString(),
                  style: TextStyle(fontSize: 12, color: Colors.grey.shade400),
                  textAlign: TextAlign.center,
                ),
              ],
            ),
          );
        }

        final sessions = snapshot.data ?? [];

        if (sessions.isEmpty) {
          return Center(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(Icons.school_outlined, size: 64, color: Colors.grey.shade300),
                const SizedBox(height: 16),
                Text(
                  'No tutoring sessions found',
                  style: TextStyle(color: Colors.grey.shade500),
                ),
              ],
            ),
          );
        }

        return ListView.builder(
          padding: const EdgeInsets.all(16),
          itemCount: sessions.length,
          itemBuilder: (context, index) {
            return _buildSessionItem(sessions[index]);
          },
        );
      },
    );
  }

  Future<List<Map<String, dynamic>>> _fetchUserSessions() async {
    if (_selectedUserId == null) {
      print('🔍 [Sessions] No user selected');
      return [];
    }
    
    print('🔍 [Sessions] Fetching for user: $_selectedUserId');
    List<Map<String, dynamic>> sessions = [];
    
    try {
      print('🔍 [Sessions] Querying tutor_sessions...');
      final sessionDocs = await _db
          .collection('users')
          .doc(_selectedUserId)
          .collection('tutor_sessions')
          .limit(20)
          .get();
      
      print('🔍 [Sessions] Found ${sessionDocs.docs.length} sessions');
      for (var doc in sessionDocs.docs) {
        final data = doc.data();
        print('🔍 [Sessions] Session doc: ${doc.id} -> ${data.keys.toList()}');
        sessions.add(data);
      }
    } catch (e) {
      print('❌ [Sessions] Error fetching tutor_sessions: $e');
    }
    
    print('🔍 [Sessions] Total sessions: ${sessions.length}');
    return sessions;
  }

  Widget _buildActivityItem({
    required IconData icon,
    required Color iconColor,
    required String title,
    required String subtitle,
    dynamic timestamp,
  }) {
    String timeStr = '';
    if (timestamp != null) {
      final date = timestamp is Timestamp ? timestamp.toDate() : DateTime.tryParse(timestamp.toString());
      if (date != null) {
        timeStr = DateFormat('MMM dd, yyyy HH:mm').format(date);
      }
    }

    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: ListTile(
        leading: CircleAvatar(
          backgroundColor: iconColor.withOpacity(0.1),
          child: Icon(icon, color: iconColor),
        ),
        title: Text(title),
        subtitle: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(subtitle),
            if (timeStr.isNotEmpty)
              Text(timeStr, style: TextStyle(fontSize: 11, color: Colors.grey.shade500)),
          ],
        ),
      ),
    );
  }

  Widget _buildSessionItem(Map<String, dynamic> data) {
    final subject = data['subject']?.toString() ?? 'Unknown Subject';
    final topic = data['topic']?.toString() ?? '';
    final mode = data['mode']?.toString() ?? 'chat';
    final createdAt = data['created_at'] ?? data['createdAt'];
    String timeStr = '';
    if (createdAt != null) {
      final date = createdAt is Timestamp ? createdAt.toDate() : DateTime.tryParse(createdAt.toString());
      if (date != null) {
        timeStr = DateFormat('MMM dd, yyyy HH:mm').format(date);
      }
    }

    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: ListTile(
        leading: CircleAvatar(
          backgroundColor: Colors.deepPurple.shade50,
          child: Icon(
            mode == 'voice' ? Icons.mic : Icons.chat,
            color: Colors.deepPurple,
          ),
        ),
        title: Text(subject),
        subtitle: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (topic.isNotEmpty) Text(topic),
            if (timeStr.isNotEmpty)
              Text(timeStr, style: TextStyle(fontSize: 11, color: Colors.grey.shade500)),
          ],
        ),
        trailing: Text(
          mode.capitalize(),
          style: TextStyle(color: Colors.grey.shade600, fontSize: 12),
        ),
      ),
    );
  }

  Widget _sectionTitle(String title) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Text(
        title,
        style: const TextStyle(
          fontSize: 16,
          fontWeight: FontWeight.bold,
          color: Colors.deepPurple,
        ),
      ),
    );
  }

  Widget _infoRow(String label, dynamic value) {
    if (value == null || (value is String && value.isEmpty)) {
      return const SizedBox.shrink();
    }
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 140,
            child: Text(
              label,
              style: TextStyle(color: Colors.grey.shade600),
            ),
          ),
          Expanded(
            child: Text(
              value.toString(),
              style: const TextStyle(fontWeight: FontWeight.w500),
            ),
          ),
        ],
      ),
    );
  }

  Future<void> _handleUserAction(String action) async {
    if (_selectedUserId == null) return;

    switch (action) {
      case 'manage_access':
        await showDialog(
          context: context,
          builder: (ctx) => _ManageAccessDialog(
            userId: _selectedUserId!,
            userName: _selectedUserData!['fullName'] ?? _selectedUserData!['displayName'] ?? 'User',
            userData: _selectedUserData!,
          ),
        );
        
        // Refresh user data to show updated values
        final updatedDoc = await _db.collection('users').doc(_selectedUserId).get();
        if (updatedDoc.exists && mounted) {
          setState(() {
            _selectedUserData = updatedDoc.data();
          });
        }
        break;

      case 'toggle_role':
        final currentRole = _selectedUserData?['role']?.toString() ?? 'student';
        final newRole = currentRole == 'admin' ? 'student' : 'admin';
        final confirmed = await _confirmDialog(
          title: 'Change User Role',
          content: 'Are you sure you want to change this user\'s role to $newRole?',
        );
        if (confirmed) {
          await _db.collection('users').doc(_selectedUserId).update({'role': newRole});
          setState(() {
            _selectedUserData?['role'] = newRole;
          });
          _showSnackBar('User role updated to $newRole');
        }
        break;

      case 'toggle_verified':
        final currentVerified = _selectedUserData?['verified'] == true;
        final newVerified = !currentVerified;
        await _db.collection('users').doc(_selectedUserId).update({'verified': newVerified});
        setState(() {
          _selectedUserData?['verified'] = newVerified;
        });
        _showSnackBar(newVerified ? 'User verified' : 'User verification removed');
        break;

      case 'delete':
        final confirmed = await _confirmDialog(
          title: 'Delete User',
          content: 'Are you sure you want to delete this user? This action cannot be undone.',
          isDestructive: true,
        );
        if (confirmed) {
          await _db.collection('users').doc(_selectedUserId).delete();
          setState(() {
            _selectedUserId = null;
            _selectedUserData = null;
          });
          _showSnackBar('User deleted');
        }
        break;
    }
  }

  Future<bool> _confirmDialog({
    required String title,
    required String content,
    bool isDestructive = false,
  }) async {
    final result = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(title),
        content: Text(content),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: isDestructive ? Colors.red : Colors.deepPurple,
            ),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Confirm'),
          ),
        ],
      ),
    );
    return result ?? false;
  }

  void _showSnackBar(String message) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(message)),
    );
  }
}

extension StringExtension on String {
  String capitalize() {
    if (isEmpty) return this;
    return '${this[0].toUpperCase()}${substring(1)}';
  }
}

class _ManageAccessDialog extends StatefulWidget {
  final String userId;
  final String userName;
  final Map<String, dynamic> userData;

  const _ManageAccessDialog({
    required this.userId,
    required this.userName,
    required this.userData,
  });

  @override
  State<_ManageAccessDialog> createState() => _ManageAccessDialogState();
}

class _ManageAccessDialogState extends State<_ManageAccessDialog> {
  late bool _isUnlimited;
  late TextEditingController _creditsController;
  bool _isLoading = false;

  @override
  void initState() {
    super.initState();
    _isUnlimited = widget.userData['ai_unlimited'] == true;
    _creditsController = TextEditingController(text: (widget.userData['ai_credits'] ?? 0).toString());
  }

  @override
  void dispose() {
    _creditsController.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    setState(() => _isLoading = true);
    try {
      final updates = {
        'ai_unlimited': _isUnlimited,
        'ai_credits': int.tryParse(_creditsController.text) ?? 0,
        'updated_at': FieldValue.serverTimestamp(),
      };

      await FirebaseFirestore.instance
          .collection('users')
          .doc(widget.userId)
          .set(updates, SetOptions(merge: true));

      if (mounted) {
        Navigator.pop(context);
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Access updated successfully')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error: $e')),
        );
        setState(() => _isLoading = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text('Manage AI Access: ${widget.userName}'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SwitchListTile(
            title: const Text('Unlimited Access'),
            subtitle: const Text('Bypass all credit limits'),
            value: _isUnlimited,
            onChanged: (v) => setState(() => _isUnlimited = v),
          ),
          const SizedBox(height: 16),
          if (!_isUnlimited)
            TextField(
              controller: _creditsController,
              decoration: const InputDecoration(
                labelText: 'AI Credits Balance',
                helperText: '1 Credit = 1 Standard Request',
                border: OutlineInputBorder(),
                suffixText: 'Credits',
              ),
              keyboardType: TextInputType.number,
            ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: _isLoading ? null : _save,
          child: Text(_isLoading ? 'Saving...' : 'Save'),
        ),
      ],
    );
  }
}
