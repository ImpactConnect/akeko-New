import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:image_picker/image_picker.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import '../../services/user_service.dart';
import '../../theme/app_colors.dart';
import '../../routes/app_routes.dart';
import '../../widgets/appbar_global.dart';
import 'dart:math' as math;

class ProfilePage extends StatefulWidget {
  const ProfilePage({super.key});

  @override
  State<ProfilePage> createState() => _ProfilePageState();
}

class _ProfilePageState extends State<ProfilePage> {
  String _fullName = 'User Name';
  String _email = '';
  String _role = 'student';
  bool _verified = false;
  String _username = 'username';
  String? _location;
  String? _bio;
  String? _photoUrl;
  String? _purpose; // short tagline under username
  List<String> _skills = [];
  String? _institution;
  String? _educationLevel;
  String? _course;
  // Extended fields for section-specific editing
  List<Map<String, dynamic>> _educations = [];
  List<Map<String, dynamic>> _licenses = [];
  List<Map<String, dynamic>> _achievements = [];
  String? _linkedIn;
  String? _website;
  String? _professionalBackground;
  Map<String, dynamic>? _opportunityPrefs; // user preference for opportunities
  List<Map<String, dynamic>> _opportunityRecs = []; // computed recommendations
  // Mentor-specific fields
  String? _experienceRange;
  String? _careerLevel;
  String? _qualification;
  List<String> _mentorshipFocus = [];
  List<String> _availableDays = [];
  String? _preferredTime;
  List<String> _communicationModes = [];
  String? _achievementsText;
  String? _gender;
  String? _dob;

  @override
  void initState() {
    super.initState();
    _loadProfileBasics();
    _loadProfileFromFirestore();
  }

  Future<void> _loadProfileBasics() async {
    final prefs = await SharedPreferences.getInstance();
    setState(() {
      _fullName = prefs.getString('prefill_full_name') ?? _fullName;
      _email = prefs.getString('prefill_email') ?? _email;
      _role = prefs.getString('user_role') ?? _role;
      _verified = prefs.getBool('verified') ?? false;
      _purpose = prefs.getString('statement_of_purpose');
      _username = _slugify(_fullName);
    });
  }

  Future<void> _loadProfileFromFirestore() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return;
    final data = await UserService().fetchUser(uid);
    if (data == null) return;
    final skillsRaw = data['skills'];
    final country = data['country'] as String?;
    final state = data['state'] as String?;
    
    // For mentors: Check if we need to fetch from mentor_applications
    Map<String, dynamic>? mentorData;
    if (_role == 'mentor') {
      bool hasMentorData = data['fieldsOfExpertise'] != null || data['expertise'] != null;
      
      if (!hasMentorData) {
        // Fetch from mentor_applications BEFORE setState
        final appDoc = await FirebaseFirestore.instance
            .collection('mentor_applications')
            .doc(uid)
            .get();
        if (appDoc.exists && appDoc.data() != null) {
          mentorData = appDoc.data()!;
        }
      }
    }
    
    setState(() {
      _fullName = (data['fullName'] as String?) ?? _fullName;
      _email = (data['email'] as String?) ?? _email;
      _role = (data['role'] as String?) ?? _role;
      _verified = (data['verified'] as bool?) ?? _verified;
      _bio = data['bio'] as String?;
      _photoUrl = data['photoUrl'] as String?;
      _purpose = data['statementOfPurpose'] as String? ?? _purpose;
      _educationLevel = data['educationLevel'] as String?;
      _institution = data['institution'] as String?;
      _course = data['course'] as String?;
      _skills = skillsRaw is List
          ? skillsRaw.map((e) => e.toString()).toList()
          : _skills;
          
      // Load Mentor Specific Data
      if (_role == 'mentor') {
        // Use mentorData if we fetched it, otherwise use data
        final sourceData = mentorData ?? data;

        // Try loading from 'expertise' map (nested structure)
        final exp = sourceData['expertise'];
        if (exp is Map) {
          _qualification = exp['qualification'] as String?;
          _experienceRange = exp['experience'] as String?;
          _careerLevel = exp['careerLevel'] as String?;
          if (exp['focus'] is List) {
            _mentorshipFocus = (exp['focus'] as List).map((e) => e.toString()).toList();
          }
        } else {
          // Fallback: Try loading from flat structure (direct fields)
          _qualification = sourceData['qualification'] as String? ?? _qualification;
          _experienceRange = sourceData['yearsOfExperience'] as String? ?? _experienceRange;
          _careerLevel = sourceData['careerLevel'] as String? ?? _careerLevel;
          if (sourceData['mentorshipFocus'] is List) {
            _mentorshipFocus = (sourceData['mentorshipFocus'] as List).map((e) => e.toString()).toList();
          }
        }
        
        // Try loading from 'availability' map (nested structure)
        final avail = sourceData['availability'];
        if (avail is Map) {
          if (avail['days'] is List) {
            _availableDays = (avail['days'] as List).map((e) => e.toString()).toList();
          }
          _preferredTime = avail['time'] as String?;
          if (avail['communication'] is List) {
            _communicationModes = (avail['communication'] as List).map((e) => e.toString()).toList();
          }
        } else {
          // Fallback: Try loading from flat structure (direct fields)
          if (sourceData['availableDays'] is List) {
            _availableDays = (sourceData['availableDays'] as List).map((e) => e.toString()).toList();
          }
          _preferredTime = sourceData['preferredTime'] as String? ?? _preferredTime;
          if (sourceData['communicationPreferences'] is List) {
            _communicationModes = (sourceData['communicationPreferences'] as List).map((e) => e.toString()).toList();
          }
        }

        // Additional flat fields
        _professionalBackground = sourceData['professionalBackground'] as String? ?? _professionalBackground;
        _linkedIn = sourceData['linkedInProfile'] as String? ?? _linkedIn;
        _achievementsText = sourceData['achievements'] as String?;
        _gender = sourceData['gender'] as String?;
        _dob = sourceData['dateOfBirth'] as String?;
        
        // Load profile image - check both photoUrl and profileImageUrl
        if (_photoUrl == null || _photoUrl!.isEmpty) {
          _photoUrl = sourceData['profileImageUrl'] as String? ?? sourceData['photoUrl'] as String?;
        }
        
        // Map 'fieldsOfExpertise' to _skills if _skills is empty
        if (_skills.isEmpty && sourceData['fieldsOfExpertise'] is List) {
          _skills = (sourceData['fieldsOfExpertise'] as List).map((e) => e.toString()).toList();
        }
      }

      // Optional extended fields
      final educRaw = data['education'];
      if (educRaw is List) {
        _educations = educRaw
            .whereType<Map<String, dynamic>>()
            .map(
              (e) => {
                'institution': e['institution'],
                'level': e['level'],
                'course': e['course'],
                'start': e['start'],
                'end': e['end'],
              },
            )
            .toList();
        // Backward-compat: display first entry on legacy fields
        if (_educations.isNotEmpty) {
          _institution =
              (_educations.first['institution'] as String?) ?? _institution;
          _educationLevel =
              (_educations.first['level'] as String?) ?? _educationLevel;
          _course = (_educations.first['course'] as String?) ?? _course;
        }
      }
      final licRaw = data['licenses'];
      if (licRaw is List) {
        _licenses = licRaw
            .whereType<Map<String, dynamic>>()
            .map(
              (e) => {
                'title': e['title'],
                'issuer': e['issuer'],
                'date': e['date'],
              },
            )
            .toList();
      }
      final achRaw = data['achievements'];
      if (achRaw is List) {
        _achievements = achRaw
            .whereType<Map<String, dynamic>>()
            .map(
              (e) => {
                'title': e['title'],
                'date': e['date'],
                'description': e['description'],
              },
            )
            .toList();
      }
      _linkedIn = data['linkedIn'] as String?;
      _website = data['website'] as String?;
      _professionalBackground = data['professionalBackground'] as String?;
      final prefsRaw = data['opportunityPreferences'];
      if (prefsRaw is Map) {
        _opportunityPrefs = {
          'country': prefsRaw['country'] is List
              ? List<String>.from(prefsRaw['country'])
              : (prefsRaw['country'] != null
                    ? [prefsRaw['country'].toString()]
                    : <String>[]),
          'level': prefsRaw['level'],
          'fundType': prefsRaw['fundType'] is List
              ? List<String>.from(prefsRaw['fundType'])
              : (prefsRaw['fundType'] != null
                    ? [prefsRaw['fundType'].toString()]
                    : <String>[]),
          'location': prefsRaw['location'] is List
              ? List<String>.from(prefsRaw['location'])
              : (prefsRaw['location'] != null
                    ? [prefsRaw['location'].toString()]
                    : <String>[]),
          // allow both single string and list for field of study
          'field': prefsRaw['field'] is List
              ? List<String>.from(prefsRaw['field'])
              : (prefsRaw['field'] != null
                    ? [prefsRaw['field'].toString()]
                    : <String>[]),
        };
      }
      _location = (state != null && country != null)
          ? '$state, $country'
          : country ?? state;
      _username = _slugify(_fullName);
    });
    await _loadOpportunityRecommendations();
  }

  String _slugify(String name) {
    final lower = name.trim().toLowerCase();
    final slug = lower
        .replaceAll(RegExp(r"[^a-z0-9\s]"), '')
        .replaceAll(RegExp(r"\s+"), '-');
    return slug.isEmpty ? 'user-${math.Random().nextInt(9999)}' : slug;
  }

  String _formatRequestDate(Timestamp timestamp) {
    final date = timestamp.toDate();
    final now = DateTime.now();
    final diff = now.difference(date);
    
    if (diff.inMinutes < 1) return 'Just now';
    if (diff.inMinutes < 60) return '${diff.inMinutes}m ago';
    if (diff.inHours < 24) return '${diff.inHours}h ago';
    if (diff.inDays < 7) return '${diff.inDays}d ago';
    if (diff.inDays < 30) return '${(diff.inDays / 7).floor()}w ago';
    return '${(diff.inDays / 30).floor()}mo ago';
  }

  Future<Map<String, dynamic>> _fetchMentorStats() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return {};
    
    try {
      // Fetch mentor profile data
      final mentorDoc = await FirebaseFirestore.instance
          .collection('users')
          .doc(uid)
          .get();
      
      final mentorData = mentorDoc.data() ?? {};
      
      // Count pending requests
      final pendingSnapshot = await FirebaseFirestore.instance
          .collection('mentorship_requests')
          .where('mentorId', isEqualTo: uid)
          .where('status', isEqualTo: 'pending')
          .get();
      
      // Count active mentees (approved requests)
      final activSnapshot = await FirebaseFirestore.instance
          .collection('mentorship_requests')
          .where('mentorId', isEqualTo: uid)
          .where('status', isEqualTo: 'approved')
          .get();
      
      return {
        'activeMentees': activSnapshot.docs.length,
        'pendingRequests': pendingSnapshot.docs.length,
        'rating': mentorData['rating'] ?? 0.0,
        'totalReviews': mentorData['totalReviews'] ?? 0,
      };
    } catch (e) {
      print('Error fetching mentor stats: $e');
      return {
        'activeMentees': 0,
        'pendingRequests': 0,
        'rating': 0.0,
        'totalReviews': 0,
      };
    }
  }

  Widget _buildStatItem({
    required IconData icon,
    required String value,
    required String label,
    required Color color,
    required bool isDark,
  }) {
    return Column(
      children: [
        Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: color.withOpacity(isDark ? 0.2 : 0.1),
            shape: BoxShape.circle,
          ),
          child: Icon(icon, color: color, size: 28),
        ),
        const SizedBox(height: 8),
        Text(
          value,
          style: TextStyle(
            fontSize: 22,
            fontWeight: FontWeight.bold,
            color: isDark ? Colors.white : Colors.black87,
          ),
        ),
        const SizedBox(height: 4),
        Text(
          label,
          style: TextStyle(
            fontSize: 12,
            color: isDark ? Colors.grey[400] : Colors.grey[600],
          ),
        ),
      ],
    );
  }

  Future<void> _loadOpportunityRecommendations() async {
    try {
      final snap = await FirebaseFirestore.instance
          .collection('opportunities')
          .where('status', isEqualTo: 'active')
          .limit(50)
          .get();
      final prefs = _opportunityPrefs ?? {};
      final prefCountries = (prefs['country'] is List)
          ? (prefs['country'] as List).map((e) => e.toString()).toList()
          : (prefs['country'] != null
                ? [prefs['country'].toString()]
                : <String>[]);
      final prefLevel = prefs['level']?.toString();
      final prefFunds = (prefs['fundType'] is List)
          ? (prefs['fundType'] as List).map((e) => e.toString()).toList()
          : (prefs['fundType'] != null
                ? [prefs['fundType'].toString()]
                : <String>[]);
      final prefLocations = (prefs['location'] is List)
          ? (prefs['location'] as List).map((e) => e.toString()).toList()
          : (prefs['location'] != null
                ? [prefs['location'].toString()]
                : <String>[]);
      final prefFields =
          (prefs['field'] as List?)?.map((e) => e.toString()).toList() ??
          <String>[];

      final scored = <Map<String, dynamic>>[];
      for (final d in snap.docs) {
        final data = d.data();
        int score = 0;
        final dataCountry = data['country']?.toString();
        final dataLevel = data['level']?.toString();
        final dataFund = data['fundType'];
        final dataLocation = data['location'];
        if (prefCountries.isNotEmpty &&
            dataCountry != null &&
            prefCountries.contains(dataCountry))
          score++;
        if (prefLevel != null && dataLevel == prefLevel) score++;
        if (prefFunds.isNotEmpty) {
          if (dataFund is String && prefFunds.contains(dataFund)) score++;
          if (dataFund is List) {
            final setFund = dataFund.map((e) => e.toString()).toSet();
            if (setFund.intersection(prefFunds.toSet()).isNotEmpty) score++;
          }
        }
        if (prefLocations.isNotEmpty) {
          if (dataLocation is String && prefLocations.contains(dataLocation))
            score++;
          if (dataLocation is List) {
            final setLoc = dataLocation.map((e) => e.toString()).toSet();
            if (setLoc.intersection(prefLocations.toSet()).isNotEmpty) score++;
          }
        }
        final field = data['field'];
        if (field is String && prefFields.contains(field)) score++;
        if (field is List) {
          final setField = field.map((e) => e.toString()).toSet();
          if (setField.intersection(prefFields.toSet()).isNotEmpty) score++;
        }
        final m = {
          'id': d.id,
          'title': data['title'],
          'organization': data['organization'] ?? data['institution'],
          'country': data['country'],
          'level': data['level'],
          'fundType': data['fundType'],
          'location': data['location'],
          'deadline': data['deadline'],
          'applicationLink': data['applicationLink'],
          'score': score,
        };
        scored.add(m);
      }
      scored.sort((a, b) => (b['score'] as int).compareTo(a['score'] as int));
      setState(() {
        _opportunityRecs = scored.take(5).toList();
      });
    } catch (_) {
      // swallow errors for now; can add logging or snackbar
    }
  }

  Future<void> _editOpportunityPreferencesDialog() async {
    final fieldController = TextEditingController(
      text: (_opportunityPrefs?['field'] is List)
          ? (_opportunityPrefs!['field'] as List).join(', ')
          : (_opportunityPrefs?['field']?.toString() ?? ''),
    );
    String? level = _opportunityPrefs?['level']?.toString();
    final Set<String> selectedCountries = {
      ...(_opportunityPrefs?['country'] is List
          ? (_opportunityPrefs!['country'] as List).map((e) => e.toString())
          : (_opportunityPrefs?['country'] != null
                ? [_opportunityPrefs!['country'].toString()]
                : <String>[])),
    }.toSet();
    final Set<String> selectedFunds = {
      ...(_opportunityPrefs?['fundType'] is List
          ? (_opportunityPrefs!['fundType'] as List).map((e) => e.toString())
          : (_opportunityPrefs?['fundType'] != null
                ? [_opportunityPrefs!['fundType'].toString()]
                : <String>[])),
    }.toSet();
    final Set<String> selectedLocations = {
      ...(_opportunityPrefs?['location'] is List
          ? (_opportunityPrefs!['location'] as List).map((e) => e.toString())
          : (_opportunityPrefs?['location'] != null
                ? [_opportunityPrefs!['location'].toString()]
                : <String>[])),
    }.toSet();

    const levels = [
      'High School',
      'Post-secondary',
      'Undergraduate',
      'Postgraduate',
      'Masters',
      'PhD',
    ];
    const funds = [
      'Fully Funded',
      'Partially Funded',
      'Tuition Only',
      'Stipend',
      'Travel Grant',
      'Grants',
    ];
    const locations = ['Local', 'Abroad'];
    final List<String> availableCountries = [
      'Ghana',
      'Nigeria',
      'Kenya',
      'South Africa',
      'USA',
      'UK',
      'Canada',
      'Germany',
      'France',
      'India',
    ];
    final TextEditingController addCountryController = TextEditingController();

    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) {
          return Padding(
            padding: EdgeInsets.only(
              bottom: MediaQuery.of(ctx).viewInsets.bottom,
              left: 16,
              right: 16,
              top: 16,
            ),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: const [
                      Icon(Icons.filter_alt_outlined),
                      SizedBox(width: 8),
                      Text('Edit Opportunity Preferences'),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Text(
                    'Preferred Countries',
                    style: Theme.of(context).textTheme.bodyLarge,
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      ...availableCountries.map(
                        (c) => FilterChip(
                          label: Text(c),
                          selected: selectedCountries.contains(c),
                          onSelected: (sel) {
                            setLocal(() {
                              if (sel) {
                                selectedCountries.add(c);
                              } else {
                                selectedCountries.remove(c);
                              }
                            });
                          },
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: addCountryController,
                          decoration: const InputDecoration(
                            labelText: 'Add country',
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      ElevatedButton.icon(
                        onPressed: () {
                          final c = addCountryController.text.trim();
                          if (c.isNotEmpty) {
                            setLocal(() {
                              selectedCountries.add(c);
                              addCountryController.clear();
                            });
                          }
                        },
                        icon: const Icon(Icons.add),
                        label: const Text('Add'),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Text('Level', style: Theme.of(context).textTheme.bodyLarge),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    children: levels
                        .map(
                          (e) => ChoiceChip(
                            label: Text(e),
                            selected: level == e,
                            onSelected: (_) => setLocal(() => level = e),
                          ),
                        )
                        .toList(),
                  ),
                  const SizedBox(height: 12),
                  Text(
                    'Fund Types',
                    style: Theme.of(context).textTheme.bodyLarge,
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: funds
                        .map(
                          (f) => FilterChip(
                            label: Text(f),
                            selected: selectedFunds.contains(f),
                            onSelected: (sel) {
                              setLocal(() {
                                if (sel) {
                                  selectedFunds.add(f);
                                } else {
                                  selectedFunds.remove(f);
                                }
                              });
                            },
                          ),
                        )
                        .toList(),
                  ),
                  const SizedBox(height: 12),
                  Text(
                    'Location',
                    style: Theme.of(context).textTheme.bodyLarge,
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    children: locations
                        .map(
                          (loc) => FilterChip(
                            label: Text(loc),
                            selected: selectedLocations.contains(loc),
                            onSelected: (sel) {
                              setLocal(() {
                                if (sel) {
                                  selectedLocations.add(loc);
                                } else {
                                  selectedLocations.remove(loc);
                                }
                              });
                            },
                          ),
                        )
                        .toList(),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: fieldController,
                    decoration: const InputDecoration(
                      labelText: 'Field of Study (comma-separated)',
                    ),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: ElevatedButton(
                          onPressed: () => Navigator.pop(ctx, true),
                          child: const Text('Save'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: OutlinedButton(
                          onPressed: () => Navigator.pop(ctx, false),
                          child: const Text('Cancel'),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                ],
              ),
            ),
          );
        },
      ),
    );
    if (saved == true) {
      final uid = FirebaseAuth.instance.currentUser?.uid;
      if (uid == null) return;
      final prefs = {
        'country': selectedCountries.isEmpty
            ? null
            : selectedCountries.toList(),
        'level': level,
        'fundType': selectedFunds.isEmpty ? null : selectedFunds.toList(),
        'location': selectedLocations.isEmpty
            ? null
            : selectedLocations.toList(),
        'field': fieldController.text
            .split(',')
            .map((e) => e.trim())
            .where((e) => e.isNotEmpty)
            .toList(),
      };
      await UserService().upsertUser(
        uid: uid,
        data: {'opportunityPreferences': prefs},
      );
      setState(() => _opportunityPrefs = prefs);
      await _loadOpportunityRecommendations();
    }
  }

  void _copyLink() {
    final link = 'https://akeko.com/user/$_username';
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text('Profile link copied to clipboard!\n$link')),
    );
  }

  Future<void> _onAvatarTap() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return;
    await showModalBottomSheet<void>(
      context: context,
      builder: (ctx) {
        return SafeArea(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              ListTile(
                leading: const Icon(Icons.image_outlined),
                title: const Text('Change Photo'),
                onTap: () async {
                  try {
                    final picker = ImagePicker();
                    final picked = await picker.pickImage(
                      source: ImageSource.gallery,
                      maxWidth: 1024,
                      imageQuality: 80,
                    );
                    if (picked == null) {
                      if (mounted) Navigator.pop(ctx);
                      return;
                    }
                    showDialog(
                      context: context,
                      barrierDismissible: false,
                      builder: (_) =>
                          const Center(child: CircularProgressIndicator()),
                    );
                    final bytes = await picked.readAsBytes();
                    final ref = FirebaseStorage.instance.ref().child(
                      'user_avatars/$uid.jpg',
                    );
                    await ref.putData(
                      bytes,
                      SettableMetadata(contentType: 'image/jpeg'),
                    );
                    final url = await ref.getDownloadURL();
                    if (mounted) Navigator.of(context).pop();
                    setState(() => _photoUrl = url);
                    await UserService().upsertUser(
                      uid: uid,
                      data: {'photoUrl': url},
                    );
                    if (mounted) Navigator.pop(ctx);
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(content: Text('Profile photo updated')),
                    );
                  } catch (e) {
                    if (mounted) Navigator.of(context).pop();
                    if (mounted) Navigator.pop(ctx);
                    ScaffoldMessenger.of(context).showSnackBar(
                      SnackBar(content: Text('Failed to update photo: $e')),
                    );
                  }
                },
              ),
              ListTile(
                leading: const Icon(Icons.delete_outline),
                title: const Text('Remove Photo'),
                onTap: () async {
                  setState(() => _photoUrl = null);
                  await UserService().upsertUser(
                    uid: uid,
                    data: {'photoUrl': null},
                  );
                  if (mounted) Navigator.pop(ctx);
                },
              ),
              const SizedBox(height: 8),
            ],
          ),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Scaffold(
      appBar: AppBar(leading: const BackButton(), title: const Text('Profile')),
      body: SingleChildScrollView(
        child: Column(
          children: [
            // Refined Gradient Hero Header
            Container(
              padding: const EdgeInsets.fromLTRB(16, 10, 16, 30),
              decoration: const BoxDecoration(
                gradient: LinearGradient(
                  colors: [
                    Color(0xFF5B21B6), // Darker purple
                    Color(0xFF4F46E5), // Indigo
                    Color(0xFF0EA5E9), // Sky Blue
                  ],
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                ),
              ),
              child: Column(
                children: [
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      // Avatar
                      GestureDetector(
                        onTap: _onAvatarTap,
                        child: Container(
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            border: Border.all(color: Colors.white, width: 3),
                            boxShadow: [
                              BoxShadow(
                                color: Colors.black.withOpacity(0.2),
                                blurRadius: 10,
                                spreadRadius: 2,
                              ),
                            ],
                          ),
                          child: CircleAvatar(
                            radius: 40,
                            backgroundColor: Colors.white,
                            backgroundImage: _photoUrl != null ? NetworkImage(_photoUrl!) : null,
                            child: _photoUrl == null
                                ? const Icon(Icons.person, size: 40, color: Color(0xFF6B46C1))
                                : null,
                          ),
                        ),
                      ),
                      const SizedBox(width: 16),
                      // Info
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const SizedBox(height: 8),
                            Text(
                              _fullName,
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 22,
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                            if (_professionalBackground != null && _professionalBackground!.isNotEmpty)
                              Padding(
                                padding: const EdgeInsets.only(top: 4),
                                child: Text(
                                  _professionalBackground!,
                                  style: TextStyle(
                                    color: Colors.white.withOpacity(0.9),
                                    fontSize: 14,
                                  ),
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ),
                            const SizedBox(height: 8),
                            Row(
                              children: [
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                  decoration: BoxDecoration(
                                    color: Colors.white.withOpacity(0.2),
                                    borderRadius: BorderRadius.circular(20),
                                    border: Border.all(color: Colors.white.withOpacity(0.3)),
                                  ),
                                  child: Row(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      const Icon(Icons.verified, color: Color(0xFF4ADE80), size: 14),
                                      const SizedBox(width: 4),
                                      Text(
                                        _role == 'mentor' ? 'Mentor' : _role == 'tutor' ? 'Tutor' : 'Student',
                                        style: const TextStyle(
                                          color: Colors.white,
                                          fontSize: 12,
                                          fontWeight: FontWeight.w600,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                if (!_verified) ...[
                                  const SizedBox(width: 8),
                                  Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                    decoration: BoxDecoration(
                                      color: Colors.amber.withOpacity(0.9),
                                      borderRadius: BorderRadius.circular(20),
                                    ),
                                    child: const Text(
                                      'Pending',
                                      style: TextStyle(
                                        color: Colors.black87,
                                        fontSize: 11,
                                        fontWeight: FontWeight.bold,
                                      ),
                                    ),
                                  ),
                                ],
                              ],
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 24),
                  // Edit Profile Button (Full Width)
                  SizedBox(
                    width: double.infinity,
                    child: OutlinedButton.icon(
                      onPressed: () {
                        // Navigate to edit profile based on role
                        String route;
                        if (_role == 'mentor') {
                          route = AppRoutes.profileMentor;
                        } else if (_role == 'tutor') {
                          route = AppRoutes.profileTutor;
                        } else {
                          route = AppRoutes.profileStudent;
                        }
                        Navigator.pushNamed(context, route);
                      },
                      icon: const Icon(Icons.edit, color: Colors.white, size: 16),
                      label: const Text(
                        'Edit Profile',
                        style: TextStyle(
                          color: Colors.white,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      style: OutlinedButton.styleFrom(
                        side: const BorderSide(color: Colors.white, width: 1.5),
                        padding: const EdgeInsets.symmetric(vertical: 12),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            // Single-page sections
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: Column(
                children: [
                  // Mentorship Requests Widget (Mentors Only)
                  if (_role == 'mentor') ...[
                    StreamBuilder<QuerySnapshot>(
                      stream: FirebaseFirestore.instance
                          .collection('mentorship_requests')
                          .where('mentorId', isEqualTo: FirebaseAuth.instance.currentUser?.uid)
                          .where('status', isEqualTo: 'pending')
                          .orderBy('createdAt', descending: true)
                          .limit(3)
                          .snapshots(),
                      builder: (context, snapshot) {
                        if (!snapshot.hasData || snapshot.connectionState == ConnectionState.waiting) {
                          return const SizedBox.shrink();
                        }
                        
                        final requests = snapshot.data!.docs;
                        if (requests.isEmpty) return const SizedBox.shrink();
                        
                        return Card(
                          elevation: 2,
                          margin: const EdgeInsets.only(bottom: 16),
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
                                  color: isDark ? Colors.deepPurple.shade900.withOpacity(0.3) : Colors.deepPurple.shade50,
                                  borderRadius: const BorderRadius.only(
                                    topLeft: Radius.circular(12),
                                    topRight: Radius.circular(12),
                                  ),
                                ),
                                child: Row(
                                  children: [
                                    const Icon(Icons.notifications_active, color: Colors.deepPurple),
                                    const SizedBox(width: 12),
                                    const Expanded(
                                      child: Text(
                                        'Mentorship Requests',
                                        style: TextStyle(
                                          fontSize: 18,
                                          fontWeight: FontWeight.bold,
                                        ),
                                      ),
                                    ),
                                    Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
                                      decoration: BoxDecoration(
                                        color: Colors.deepPurple,
                                        borderRadius: BorderRadius.circular(12),
                                      ),
                                      child: Text(
                                        '${requests.length}',
                                        style: const TextStyle(
                                          color: Colors.white,
                                          fontWeight: FontWeight.bold,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              
                              // Request Cards
                              ...requests.map((doc) {
                                final data = doc.data() as Map<String, dynamic>;
                                final studentName = data['studentName'] ?? 'Student';
                                final message = data['message'] ?? '';
                                final createdAt = data['createdAt'] as Timestamp?;
                                
                                return Container(
                                  padding: const EdgeInsets.all(16),
                                  decoration: BoxDecoration(
                                    border: Border(
                                      bottom: BorderSide(color: Colors.grey.shade200),
                                    ),
                                  ),
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Row(
                                        children: [
                                          CircleAvatar(
                                            radius: 20,
                                            backgroundColor: Colors.deepPurple.shade100,
                                            child: Text(
                                              studentName[0].toUpperCase(),
                                              style: const TextStyle(
                                                color: Colors.deepPurple,
                                                fontWeight: FontWeight.bold,
                                              ),
                                            ),
                                          ),
                                          const SizedBox(width: 12),
                                          Expanded(
                                            child: Column(
                                              crossAxisAlignment: CrossAxisAlignment.start,
                                              children: [
                                                Text(
                                                  studentName,
                                                  style: const TextStyle(
                                                    fontWeight: FontWeight.w600,
                                                    fontSize: 16,
                                                  ),
                                                ),
                                                if (createdAt != null)
                                                  Text(
                                                    _formatRequestDate(createdAt),
                                                    style: TextStyle(
                                                      fontSize: 12,
                                                      color: Colors.grey[600],
                                                    ),
                                                  ),
                                              ],
                                            ),
                                          ),
                                        ],
                                      ),
                                      if (message.isNotEmpty) ...[
                                        const SizedBox(height: 8),
                                        Text(
                                          message.length > 100
                                              ? '${message.substring(0, 100)}...'
                                              : message,
                                          style: TextStyle(
                                            fontSize: 14,
                                            color: Colors.grey[700],
                                          ),
                                        ),
                                      ],
                                    ],
                                  ),
                                );
                              }).toList(),
                              
                              // View All Button
                              Padding(
                                padding: const EdgeInsets.all(16),
                                child: SizedBox(
                                  width: double.infinity,
                                  child: OutlinedButton.icon(
                                    onPressed: () {
                                      Navigator.pushNamed(context, AppRoutes.mentorList);
                                    },
                                    icon: const Icon(Icons.arrow_forward),
                                    label: const Text('View All Requests'),
                                    style: OutlinedButton.styleFrom(
                                      padding: const EdgeInsets.symmetric(vertical: 12),
                                    ),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        );
                      },
                    ),
                  ],
                  
                  // About Section
                  _sectionCard(
                    context,
                    'About',
                    [
                      _bio ?? 'No bio added yet',
                      if (_gender != null) 'Gender: $_gender',
                      if (_dob != null) 'Date of Birth: $_dob',
                    ],
                    icon: Icons.info_outline,
                    onEdit: _editAboutDialog,
                  ),

                  // Achievements (Mentors Only)
                  if (_role == 'mentor' && _achievementsText != null && _achievementsText!.isNotEmpty)
                    _sectionCard(
                      context,
                      'Achievements',
                      [_achievementsText!],
                      icon: Icons.emoji_events_outlined,
                      onEdit: null, // Edit via main profile edit
                    ),

                  // Fields of Expertise (Mentors Only)
                  if (_role == 'mentor')
                    _sectionCard(
                      context,
                      'Fields of Expertise',
                      _skills.isEmpty ? ['No expertise listed'] : _skills,
                      icon: Icons.lightbulb_outline,
                      onEdit: _editSkillsDialog,
                      chips: true,
                    ),

                  // Mentorship Focus (Mentors Only)
                  if (_role == 'mentor')
                    _sectionCard(
                      context,
                      'Mentorship Focus',
                      _mentorshipFocus.isEmpty ? ['No focus areas listed'] : _mentorshipFocus,
                      icon: Icons.psychology_outlined,
                      onEdit: null, // Edit via main profile edit
                      chips: true,
                    ),

                  // Experience & Qualification (Mentors Only)
                  if (_role == 'mentor')
                    _sectionCard(
                      context,
                      'Experience',
                      [
                        if (_careerLevel != null) 'Career Level: $_careerLevel',
                        if (_experienceRange != null) 'Experience: $_experienceRange',
                        if (_qualification != null) 'Qualification: $_qualification',
                        if (_careerLevel == null && _experienceRange == null && _qualification == null) 'No experience details'
                      ],
                      icon: Icons.work_history_outlined,
                      onEdit: null, // Edit via main profile edit
                    ),

                  // Availability (Mentors Only)
                  if (_role == 'mentor')
                    _sectionCard(
                      context,
                      'Availability',
                      [
                        if (_availableDays.isNotEmpty) 'Days: ${_availableDays.join(", ")}',
                        if (_preferredTime != null) 'Time: $_preferredTime',
                        if (_communicationModes.isNotEmpty) 'Mode: ${_communicationModes.join(", ")}',
                        if (_availableDays.isEmpty && _preferredTime == null) 'No availability set'
                      ],
                      icon: Icons.schedule_outlined,
                      onEdit: null, // Edit via main profile edit
                    ),

                  // Interests / Skills (Non-Mentors)
                  if (_role != 'mentor')
                    _sectionCard(
                      context,
                      'Interests / Skills',
                      _skills.isEmpty ? ['No skills added'] : _skills,
                      icon: Icons.star_outline,
                      onEdit: _editSkillsDialog,
                      chips: true,
                    ),

                  // Education (Show if populated, or if mentor has no qualification listed)
                  if (_educations.isNotEmpty || (_role != 'mentor' && _qualification == null))
                    _sectionCard(
                      context,
                      'Education',
                      _educations.isNotEmpty
                          ? _educations.map((e) {
                              final inst = e['institution'] ?? '—';
                              final lvl = e['level'] ?? '—';
                              final crs = e['course'] ?? '—';
                              final st = e['start'] ?? '—';
                              final en = e['end'] ?? 'present';
                              return '$inst • $lvl • $crs • $st–$en';
                            }).toList()
                          : [
                              'Institution: ${_institution ?? '—'}',
                              'Level: ${_educationLevel ?? '—'}',
                              'Field of Study: ${_course ?? '—'}',
                            ],
                      icon: Icons.school_outlined,
                      onEdit: _editEducationDialog,
                    ),

                  // Work Experience (Non-Mentors or if populated)
                  if (_role != 'mentor')
                    _sectionCard(
                      context,
                      _role == 'mentor' ? 'Work Experience' : 'Courses Taught',
                      ['No entries yet'],
                      icon: _role == 'mentor'
                          ? Icons.work_outline
                          : Icons.class_outlined,
                      onEdit: null,
                    ),

                  // Licenses (All)
                  _sectionCard(
                    context,
                    'Licenses & Certifications',
                    _licenses.isNotEmpty
                        ? _licenses.map((e) {
                            final t = e['title'] ?? 'Untitled';
                            final i = e['issuer'] ?? '—';
                            final d = e['date'] ?? '—';
                            return '$t • $i • $d';
                          }).toList()
                        : ['None listed'],
                    icon: Icons.workspace_premium_outlined,
                    onEdit: _editLicensesDialog,
                  ),

                  // Contact (All)
                  _sectionCard(
                    context,
                    'Contact',
                    [
                      if (_email.isNotEmpty) 'Email: $_email',
                      if (_location != null) 'Location: $_location',
                      'LinkedIn: ${_linkedIn ?? '—'}',
                      'Website: ${_website ?? '—'}',
                    ],
                    icon: Icons.contact_mail_outlined,
                    onEdit: _editContactDialog,
                  ),

                  // Mentor Stats Dashboard OR Activity
                  if (_role == 'mentor')
                    FutureBuilder<Map<String, dynamic>>(
                      future: _fetchMentorStats(),
                      builder: (context, snapshot) {
                        if (snapshot.connectionState == ConnectionState.waiting) {
                          return Card(
                            elevation: 2,
                            margin: const EdgeInsets.only(bottom: 16),
                            child: const Padding(
                              padding: EdgeInsets.all(32),
                              child: Center(child: CircularProgressIndicator()),
                            ),
                          );
                        }
                        
                        final stats = snapshot.data ?? {};
                        
                        return Card(
                          elevation: 2,
                          margin: const EdgeInsets.only(bottom: 16),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Container(
                                padding: const EdgeInsets.all(16),
                                decoration: BoxDecoration(
                                  color: isDark ? Colors.blue.shade900.withOpacity(0.3) : Colors.blue.shade50,
                                  borderRadius: const BorderRadius.only(
                                    topLeft: Radius.circular(12),
                                    topRight: Radius.circular(12),
                                  ),
                                ),
                                child: Row(
                                  children: const [
                                    Icon(Icons.analytics_outlined, color: Colors.blue),
                                    SizedBox(width: 12),
                                    Text(
                                      'Mentorship Overview',
                                      style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
                                    ),
                                  ],
                                ),
                              ),
                              Padding(
                                padding: const EdgeInsets.all(16),
                                child: Row(
                                  mainAxisAlignment: MainAxisAlignment.spaceAround,
                                  children: [
                                    _buildStatItem(
                                      icon: Icons.people,
                                      value: '${stats['activeMentees'] ?? 0}',
                                      label: 'Active',
                                      color: Colors.green,
                                      isDark: isDark,
                                    ),
                                    _buildStatItem(
                                      icon: Icons.pending_actions,
                                      value: '${stats['pendingRequests'] ?? 0}',
                                      label: 'Pending',
                                      color: Colors.orange,
                                      isDark: isDark,
                                    ),
                                    _buildStatItem(
                                      icon: Icons.star,
                                      value: (stats['rating'] as num?)?.toStringAsFixed(1) ?? '0.0',
                                      label: 'Rating',
                                      color: Colors.amber,
                                      isDark: isDark,
                                    ),
                                    _buildStatItem(
                                      icon: Icons.rate_review,
                                      value: '${stats['totalReviews'] ?? 0}',
                                      label: 'Reviews',
                                      color: Colors.blue,
                                      isDark: isDark,
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        );
                      },
                    )
                  else
                    _sectionCard(
                    context,
                    'Activity',
                    [
                      'Recent Posts: No posts yet',
                      'Forums Participated: No forums yet',
                      if (_role != 'student')
                        _role == 'mentor'
                            ? 'Mentorship Connections: No activities yet'
                            : 'Classroom Sessions: No activities yet',
                      'Scholarships Saved: No scholarships yet',
                    ],
                    icon: Icons.dynamic_feed_outlined,
                    onEdit: null,
                  ),
                  // Opportunity Preferences (Students Only)
                  if (_role == 'student')
                    _sectionCard(
                    context,
                    'Opportunity Preferences',
                    (() {
                      final p = _opportunityPrefs;
                      if (p == null || p.isEmpty) return ['No preferences set'];
                      String _listOrString(dynamic v) {
                        if (v is List) {
                          final items = v
                              .map((e) => e?.toString() ?? '')
                              .where((e) => e.isNotEmpty)
                              .toList();
                          return items.isEmpty ? '—' : items.join(', ');
                        }
                        final s = v?.toString();
                        return (s == null || s.isEmpty) ? '—' : s;
                      }

                      final fields = _listOrString(p['field']);
                      final countries = _listOrString(p['country']);
                      final funds = _listOrString(p['fundType']);
                      final locations = _listOrString(p['location']);
                      final level = _listOrString(p['level']);
                      return [
                        'Fields: $fields',
                        'Level: $level',
                        'Funding: $funds',
                        'Location: $locations',
                        'Countries: $countries',
                      ];
                    })(),
                    icon: Icons.emoji_objects_outlined,
                    onEdit: _editOpportunityPreferencesDialog,
                  ),
                  // Recommended Opportunities (Students Only)
                  if (_role == 'student')
                    _sectionCard(
                    context,
                    'Recommended Opportunities',
                    (_opportunityRecs.isEmpty)
                        ? ['No recommendations yet']
                        : _opportunityRecs.map((e) {
                            final t = e['title']?.toString() ?? 'Untitled';
                            final c = e['country']?.toString();
                            final l = e['level']?.toString();
                            final d = e['deadline']?.toString();
                            final s = e['score']?.toString();
                            final parts = [t];
                            if (c != null && c.isNotEmpty) parts.add(c);
                            if (l != null && l.isNotEmpty) parts.add(l);
                            if (d != null && d.isNotEmpty) parts.add('Due $d');
                            if (s != null && s.isNotEmpty)
                              parts.add('Score $s');
                            return parts.join(' • ');
                          }).toList(),
                    icon: Icons.campaign_outlined,
                    onEdit: null,
                  ),
                  _sectionCard(
                    context,
                    'Achievements',
                    _achievements.isNotEmpty
                        ? _achievements.map((e) {
                            final t = e['title'] ?? 'Untitled';
                            final d = e['date'] ?? '—';
                            final desc = e['description'] ?? '';
                            return desc.isNotEmpty
                                ? '$t • $d — $desc'
                                : '$t • $d';
                          }).toList()
                        : ['No achievements yet'],
                    icon: Icons.emoji_events_outlined,
                    onEdit: _editAchievementsDialog,
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
      // Removed bottom navigation bar for a cleaner profile page
    );
  }

  // Removed old tab-based builders after switching to single-page layout.

  // Dialogs for section-specific editing
  Future<void> _editHeadlineDialog() async {
    final controller = TextEditingController(text: _purpose ?? '');
    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => Padding(
        padding: EdgeInsets.only(
          bottom: MediaQuery.of(ctx).viewInsets.bottom,
          left: 16,
          right: 16,
          top: 16,
        ),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: const [
                  Icon(Icons.edit_outlined),
                  SizedBox(width: 8),
                  Text('Edit Headline'),
                ],
              ),
              const SizedBox(height: 12),
              TextField(
                controller: controller,
                maxLines: 3,
                maxLength: 80,
                decoration: const InputDecoration(
                  labelText: 'Headline (short tagline under your name)',
                  hintText: 'e.g., AI/ML Engineer | Data Analyst | Educator',
                ),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: ElevatedButton(
                      onPressed: () => Navigator.pop(ctx, true),
                      child: const Text('Save'),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: OutlinedButton(
                      onPressed: () => Navigator.pop(ctx, false),
                      child: const Text('Cancel'),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
            ],
          ),
        ),
      ),
    );
    if (saved == true) {
      var newPurpose = controller.text.trim();
      if (newPurpose.length > 80) {
        newPurpose = newPurpose.substring(0, 80);
      }
      final uid = FirebaseAuth.instance.currentUser?.uid;
      if (uid != null) {
        await UserService().upsertUser(
          uid: uid,
          data: {'statementOfPurpose': newPurpose.isEmpty ? null : newPurpose},
        );
      }
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString('statement_of_purpose', newPurpose);
      setState(() => _purpose = newPurpose);
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('Headline updated')));
    }
  }

  Future<void> _editAboutDialog() async {
    final controller = TextEditingController(text: _bio ?? '');
    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) {
        return Padding(
          padding: EdgeInsets.only(
            bottom: MediaQuery.of(ctx).viewInsets.bottom,
            left: 16,
            right: 16,
            top: 16,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                children: [
                  const Icon(Icons.info_outline),
                  const SizedBox(width: 8),
                  const Text('Edit About'),
                ],
              ),
              const SizedBox(height: 12),
              TextField(
                controller: controller,
                minLines: 4,
                maxLines: 8,
                decoration: const InputDecoration(labelText: 'Bio'),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: ElevatedButton(
                      onPressed: () => Navigator.pop(ctx, true),
                      child: const Text('Save'),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: OutlinedButton(
                      onPressed: () => Navigator.pop(ctx, false),
                      child: const Text('Cancel'),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
            ],
          ),
        );
      },
    );
    if (saved == true) {
      final uid = FirebaseAuth.instance.currentUser?.uid;
      if (uid == null) return;
      final newBio = controller.text.trim();
      await UserService().upsertUser(
        uid: uid,
        data: {'bio': newBio.isEmpty ? null : newBio},
      );
      setState(() => _bio = newBio.isEmpty ? null : newBio);
    }
  }

  Future<void> _editSkillsDialog() async {
    final options = <String>[
      'Science',
      'Technology',
      'Engineering',
      'Mathematics',
      'Arts',
      'Business',
      'Finance',
      'Accounting',
      'Economics',
      'Law',
      'Education',
      'Agriculture',
      'Architecture',
      'Data Science',
      'Software Engineering',
      'Design',
      'Marketing',
      'Healthcare',
      'Languages',
      'Other',
    ];
    final selected = Set<String>.from(_skills);
    final otherController = TextEditingController();
    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) {
          return Padding(
            padding: EdgeInsets.only(
              bottom: MediaQuery.of(ctx).viewInsets.bottom,
              left: 16,
              right: 16,
              top: 16,
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Row(
                  children: const [
                    Icon(Icons.star_outline),
                    SizedBox(width: 8),
                    Text('Edit Interests / Skills'),
                  ],
                ),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: options.map((o) {
                    final isSel = selected.contains(o);
                    return FilterChip(
                      selected: isSel,
                      label: Text(o),
                      onSelected: (v) {
                        setLocal(() {
                          if (v) {
                            selected.add(o);
                          } else {
                            selected.remove(o);
                          }
                        });
                      },
                    );
                  }).toList(),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: otherController,
                  decoration: const InputDecoration(
                    labelText: 'Add custom skill or interest',
                  ),
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: ElevatedButton(
                        onPressed: () => Navigator.pop(ctx, true),
                        child: const Text('Save'),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: OutlinedButton(
                        onPressed: () => Navigator.pop(ctx, false),
                        child: const Text('Cancel'),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
              ],
            ),
          );
        },
      ),
    );
    if (saved == true) {
      if (otherController.text.trim().isNotEmpty) {
        selected.add(otherController.text.trim());
      }
      final uid = FirebaseAuth.instance.currentUser?.uid;
      if (uid == null) return;
      final list = selected.toList();
      await UserService().upsertUser(uid: uid, data: {'skills': list});
      setState(() => _skills = list);
    }
  }

  Future<void> _editEducationDialog() async {
    // Local copy for editing
    List<Map<String, String?>> rows = _educations
        .map(
          (e) => {
            'institution': (e['institution'] as String?),
            'level': (e['level'] as String?),
            'course': (e['course'] as String?),
          },
        )
        .toList();
    if (rows.isEmpty) {
      rows = [
        {
          'institution': _institution,
          'level': _educationLevel,
          'course': _course,
        },
      ];
    }
    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) {
          return Padding(
            padding: EdgeInsets.only(
              bottom: MediaQuery.of(ctx).viewInsets.bottom,
              left: 16,
              right: 16,
              top: 16,
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Row(
                  children: const [
                    Icon(Icons.school_outlined),
                    SizedBox(width: 8),
                    Text('Edit Education'),
                  ],
                ),
                const SizedBox(height: 12),
                ...List.generate(rows.length, (i) {
                  final instCtrl = TextEditingController(
                    text: rows[i]['institution'] ?? '',
                  );
                  final lvlCtrl = TextEditingController(
                    text: rows[i]['level'] ?? '',
                  );
                  final crsCtrl = TextEditingController(
                    text: rows[i]['course'] ?? '',
                  );
                  final startCtrl = TextEditingController(
                    text: rows[i]['start'] ?? '',
                  );
                  final endCtrl = TextEditingController(
                    text: rows[i]['end'] ?? '',
                  );
                  return Padding(
                    padding: const EdgeInsets.only(bottom: 12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: TextField(
                                controller: instCtrl,
                                decoration: const InputDecoration(
                                  labelText: 'Institution',
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            IconButton(
                              tooltip: 'Remove',
                              onPressed: () {
                                setLocal(() {
                                  rows.removeAt(i);
                                });
                              },
                              icon: const Icon(Icons.delete_outline),
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        TextField(
                          controller: lvlCtrl,
                          decoration: const InputDecoration(labelText: 'Level'),
                        ),
                        const SizedBox(height: 8),
                        TextField(
                          controller: crsCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Field of Study',
                          ),
                        ),
                        const SizedBox(height: 8),
                        Row(
                          children: [
                            Expanded(
                              child: TextField(
                                controller: startCtrl,
                                decoration: const InputDecoration(
                                  labelText: 'Start (YYYY-MM)',
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: TextField(
                                controller: endCtrl,
                                decoration: const InputDecoration(
                                  labelText: 'End (YYYY-MM or present)',
                                ),
                              ),
                            ),
                          ],
                        ),
                        // sync back when user types
                        Builder(
                          builder: (context) {
                            instCtrl.addListener(
                              () =>
                                  rows[i]['institution'] = instCtrl.text.trim(),
                            );
                            lvlCtrl.addListener(
                              () => rows[i]['level'] = lvlCtrl.text.trim(),
                            );
                            crsCtrl.addListener(
                              () => rows[i]['course'] = crsCtrl.text.trim(),
                            );
                            startCtrl.addListener(
                              () => rows[i]['start'] = startCtrl.text.trim(),
                            );
                            endCtrl.addListener(
                              () => rows[i]['end'] = endCtrl.text.trim(),
                            );
                            return const SizedBox.shrink();
                          },
                        ),
                      ],
                    ),
                  );
                }),
                Align(
                  alignment: Alignment.centerLeft,
                  child: TextButton.icon(
                    onPressed: () {
                      setLocal(() {
                        rows.add({
                          'institution': '',
                          'level': '',
                          'course': '',
                        });
                      });
                    },
                    icon: const Icon(Icons.add_circle_outline),
                    label: const Text('Add education record'),
                  ),
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: ElevatedButton(
                        onPressed: () => Navigator.pop(ctx, true),
                        child: const Text('Save'),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: OutlinedButton(
                        onPressed: () => Navigator.pop(ctx, false),
                        child: const Text('Cancel'),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
              ],
            ),
          );
        },
      ),
    );
    if (saved == true) {
      final uid = FirebaseAuth.instance.currentUser?.uid;
      if (uid == null) return;
      // Clean rows (remove empties)
      final cleaned = rows
          .where(
            (r) =>
                (r['institution']?.isNotEmpty ?? false) ||
                (r['level']?.isNotEmpty ?? false) ||
                (r['course']?.isNotEmpty ?? false),
          )
          .map(
            (r) => {
              'institution': r['institution'],
              'level': r['level'],
              'course': r['course'],
              'start': r['start'],
              'end': r['end'],
            },
          )
          .toList();
      await UserService().upsertUser(
        uid: uid,
        data: {
          'education': cleaned,
          if (cleaned.isNotEmpty) 'institution': cleaned.first['institution'],
          if (cleaned.isNotEmpty) 'educationLevel': cleaned.first['level'],
          if (cleaned.isNotEmpty) 'course': cleaned.first['course'],
        },
      );
      setState(() {
        _educations = cleaned;
        if (cleaned.isNotEmpty) {
          _institution = cleaned.first['institution'] as String?;
          _educationLevel = cleaned.first['level'] as String?;
          _course = cleaned.first['course'] as String?;
        }
      });
    }
  }

  Future<void> _editLicensesDialog() async {
    List<Map<String, String?>> rows = _licenses
        .map(
          (e) => {
            'title': (e['title'] as String?),
            'issuer': (e['issuer'] as String?),
          },
        )
        .toList();
    if (rows.isEmpty)
      rows = [
        {'title': '', 'issuer': ''},
      ];
    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) {
          return Padding(
            padding: EdgeInsets.only(
              bottom: MediaQuery.of(ctx).viewInsets.bottom,
              left: 16,
              right: 16,
              top: 16,
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Row(
                  children: const [
                    Icon(Icons.workspace_premium_outlined),
                    SizedBox(width: 8),
                    Text('Edit Licenses & Certifications'),
                  ],
                ),
                const SizedBox(height: 12),
                ...List.generate(rows.length, (i) {
                  final tCtrl = TextEditingController(
                    text: rows[i]['title'] ?? '',
                  );
                  final issCtrl = TextEditingController(
                    text: rows[i]['issuer'] ?? '',
                  );
                  return Padding(
                    padding: const EdgeInsets.only(bottom: 12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: TextField(
                                controller: tCtrl,
                                decoration: const InputDecoration(
                                  labelText: 'Title',
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            IconButton(
                              tooltip: 'Remove',
                              onPressed: () {
                                setLocal(() => rows.removeAt(i));
                              },
                              icon: const Icon(Icons.delete_outline),
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        TextField(
                          controller: issCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Issuer',
                          ),
                        ),
                        Builder(
                          builder: (context) {
                            tCtrl.addListener(
                              () => rows[i]['title'] = tCtrl.text.trim(),
                            );
                            issCtrl.addListener(
                              () => rows[i]['issuer'] = issCtrl.text.trim(),
                            );
                            return const SizedBox.shrink();
                          },
                        ),
                      ],
                    ),
                  );
                }),
                Align(
                  alignment: Alignment.centerLeft,
                  child: TextButton.icon(
                    onPressed: () {
                      setLocal(() => rows.add({'title': '', 'issuer': ''}));
                    },
                    icon: const Icon(Icons.add_circle_outline),
                    label: const Text('Add license or certification'),
                  ),
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: ElevatedButton(
                        onPressed: () => Navigator.pop(ctx, true),
                        child: const Text('Save'),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: OutlinedButton(
                        onPressed: () => Navigator.pop(ctx, false),
                        child: const Text('Cancel'),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
              ],
            ),
          );
        },
      ),
    );
    if (saved == true) {
      final uid = FirebaseAuth.instance.currentUser?.uid;
      if (uid == null) return;
      final cleaned = rows
          .where((r) => (r['title']?.isNotEmpty ?? false))
          .map((r) => {'title': r['title'], 'issuer': r['issuer']})
          .toList();
      await UserService().upsertUser(uid: uid, data: {'licenses': cleaned});
      setState(() => _licenses = cleaned);
    }
  }

  Future<void> _editContactDialog() async {
    final linkedCtrl = TextEditingController(text: _linkedIn ?? '');
    final webCtrl = TextEditingController(text: _website ?? '');
    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) {
        return Padding(
          padding: EdgeInsets.only(
            bottom: MediaQuery.of(ctx).viewInsets.bottom,
            left: 16,
            right: 16,
            top: 16,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                children: const [
                  Icon(Icons.contact_mail_outlined),
                  SizedBox(width: 8),
                  Text('Edit Contact'),
                ],
              ),
              const SizedBox(height: 12),
              TextField(
                controller: linkedCtrl,
                decoration: const InputDecoration(labelText: 'LinkedIn URL'),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: webCtrl,
                decoration: const InputDecoration(labelText: 'Website'),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: ElevatedButton(
                      onPressed: () => Navigator.pop(ctx, true),
                      child: const Text('Save'),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: OutlinedButton(
                      onPressed: () => Navigator.pop(ctx, false),
                      child: const Text('Cancel'),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
            ],
          ),
        );
      },
    );
    if (saved == true) {
      final uid = FirebaseAuth.instance.currentUser?.uid;
      if (uid == null) return;
      final l = linkedCtrl.text.trim();
      final w = webCtrl.text.trim();
      await UserService().upsertUser(
        uid: uid,
        data: {
          'linkedIn': l.isEmpty ? null : l,
          'website': w.isEmpty ? null : w,
        },
      );
      setState(() {
        _linkedIn = l.isEmpty ? null : l;
        _website = w.isEmpty ? null : w;
      });
    }
  }

  Future<void> _editAchievementsDialog() async {
    List<Map<String, String?>> rows = _achievements
        .map(
          (e) => {
            'title': (e['title'] as String?),
            'date': (e['date'] as String?),
            'description': (e['description'] as String?),
          },
        )
        .toList();
    if (rows.isEmpty)
      rows = [
        {'title': '', 'date': '', 'description': ''},
      ];
    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) {
          return Padding(
            padding: EdgeInsets.only(
              bottom: MediaQuery.of(ctx).viewInsets.bottom,
              left: 16,
              right: 16,
              top: 16,
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Row(
                  children: const [
                    Icon(Icons.emoji_events_outlined),
                    SizedBox(width: 8),
                    Text('Edit Achievements'),
                  ],
                ),
                const SizedBox(height: 12),
                ...List.generate(rows.length, (i) {
                  final tCtrl = TextEditingController(
                    text: rows[i]['title'] ?? '',
                  );
                  final dCtrl = TextEditingController(
                    text: rows[i]['date'] ?? '',
                  );
                  final descCtrl = TextEditingController(
                    text: rows[i]['description'] ?? '',
                  );
                  return Padding(
                    padding: const EdgeInsets.only(bottom: 12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: TextField(
                                controller: tCtrl,
                                decoration: const InputDecoration(
                                  labelText: 'Title',
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            IconButton(
                              tooltip: 'Remove',
                              onPressed: () {
                                setLocal(() => rows.removeAt(i));
                              },
                              icon: const Icon(Icons.delete_outline),
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        TextField(
                          controller: dCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Date (YYYY-MM-DD)',
                          ),
                        ),
                        const SizedBox(height: 8),
                        TextField(
                          controller: descCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Description (optional)',
                          ),
                        ),
                        Builder(
                          builder: (context) {
                            tCtrl.addListener(
                              () => rows[i]['title'] = tCtrl.text.trim(),
                            );
                            dCtrl.addListener(
                              () => rows[i]['date'] = dCtrl.text.trim(),
                            );
                            descCtrl.addListener(
                              () =>
                                  rows[i]['description'] = descCtrl.text.trim(),
                            );
                            return const SizedBox.shrink();
                          },
                        ),
                      ],
                    ),
                  );
                }),
                Align(
                  alignment: Alignment.centerLeft,
                  child: TextButton.icon(
                    onPressed: () {
                      setLocal(
                        () => rows.add({
                          'title': '',
                          'date': '',
                          'description': '',
                        }),
                      );
                    },
                    icon: const Icon(Icons.add_circle_outline),
                    label: const Text('Add achievement'),
                  ),
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: ElevatedButton(
                        onPressed: () => Navigator.pop(ctx, true),
                        child: const Text('Save'),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: OutlinedButton(
                        onPressed: () => Navigator.pop(ctx, false),
                        child: const Text('Cancel'),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
              ],
            ),
          );
        },
      ),
    );
    if (saved == true) {
      final uid = FirebaseAuth.instance.currentUser?.uid;
      if (uid == null) return;
      final cleaned = rows
          .where((r) => (r['title']?.isNotEmpty ?? false))
          .map(
            (r) => {
              'title': r['title'],
              'date': r['date'],
              'description': r['description'],
            },
          )
          .toList();
      await UserService().upsertUser(uid: uid, data: {'achievements': cleaned});
      setState(() => _achievements = cleaned);
    }
  }

  Widget _sectionCard(
    BuildContext context,
    String title,
    List<String> items, {
    IconData? icon,
    VoidCallback? onEdit,
    bool chips = false,
  }) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Card(
      elevation: 3,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      margin: const EdgeInsets.symmetric(vertical: 12),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 14, 12, 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                if (icon != null)
                  Container(
                    decoration: BoxDecoration(
                      color: isDark
                          ? const Color(0xFF2A2A2A)
                          : const Color(0xFFEFF6FF),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    padding: const EdgeInsets.all(8),
                    child: Icon(
                      icon,
                      size: 20,
                      color: isDark
                          ? AppColors.white
                          : AppColors.primaryDarkBlue,
                    ),
                  ),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    title,
                    style: Theme.of(context).textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                if (onEdit != null)
                  TextButton.icon(
                    onPressed: onEdit,
                    style: TextButton.styleFrom(
                      foregroundColor: isDark
                          ? AppColors.white
                          : AppColors.primaryDarkBlue,
                    ),
                    icon: const Icon(Icons.edit_outlined, size: 18),
                    label: const Text('Edit'),
                  ),
              ],
            ),
            const SizedBox(height: 10),
            if (chips)
              Wrap(
                spacing: 8,
                runSpacing: 6,
                children: (items.length == 1 && items[0] == 'No skills added')
                    ? [const Text('No skills added')]
                    : items
                          .map(
                            (e) => Chip(
                              label: Text(e),
                              avatar: const Icon(Icons.label_outline, size: 16),
                            ),
                          )
                          .toList(),
              )
            else
              ...items.map(
                (e) => Padding(
                  padding: const EdgeInsets.symmetric(vertical: 4),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Padding(
                        padding: EdgeInsets.only(top: 6.0),
                        child: Icon(
                          Icons.circle,
                          size: 6,
                          color: AppColors.darkGray,
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          e,
                          style: Theme.of(context).textTheme.bodyMedium,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
