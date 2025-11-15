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
  int _bottomIndex = 0;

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
            // Header with cover
            Stack(
              clipBehavior: Clip.none,
              children: [
                Container(
                  height: 110,
                  width: double.infinity,
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      colors: isDark
                          ? [const Color(0xFF1E1E1E), const Color(0xFF222222)]
                          : [AppColors.primaryLightBlue, AppColors.white],
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight,
                    ),
                  ),
                ),
                Positioned(
                  left: 16,
                  right: 16,
                  top: 60,
                  child: Card(
                    elevation: 4,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(16),
                    ),
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          InkWell(
                            onTap: _onAvatarTap,
                            borderRadius: BorderRadius.circular(40),
                            child: CircleAvatar(
                              radius: 36,
                              backgroundColor: isDark
                                  ? AppColors.gray
                                  : AppColors.lightGray,
                              backgroundImage: _photoUrl != null
                                  ? NetworkImage(_photoUrl!)
                                  : null,
                              child: _photoUrl == null
                                  ? const Icon(
                                      Icons.person_outline,
                                      size: 36,
                                      color: AppColors.darkGray,
                                    )
                                  : null,
                            ),
                          ),
                          const SizedBox(height: 8),
                          Text(
                            _fullName,
                            style: Theme.of(context).textTheme.titleLarge
                                ?.copyWith(
                                  fontWeight: FontWeight.bold,
                                  color: isDark
                                      ? AppColors.white
                                      : AppColors.primaryDarkBlue,
                                ),
                          ),
                          const SizedBox(height: 4),
                          InkWell(
                            onTap: _editHeadlineDialog,
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Expanded(
                                  child: Text(
                                    (_purpose ?? '').isNotEmpty
                                        ? _purpose!
                                        : 'Add headline',
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                    style: Theme.of(context)
                                        .textTheme
                                        .bodyMedium
                                        ?.copyWith(color: AppColors.darkGray),
                                  ),
                                ),
                                IconButton(
                                  tooltip: 'Edit headline',
                                  icon: const Icon(Icons.edit_outlined),
                                  onPressed: () => _editHeadlineDialog(),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(height: 6),
                          Wrap(
                            spacing: 8,
                            runSpacing: 4,
                            crossAxisAlignment: WrapCrossAlignment.center,
                            children: [
                              Chip(
                                label: Text(
                                  _role[0].toUpperCase() + _role.substring(1),
                                ),
                                avatar: const Icon(
                                  Icons.badge_outlined,
                                  size: 18,
                                ),
                              ),
                              if (_role != 'student')
                                Chip(
                                  label: Text(
                                    _verified
                                        ? 'Verified'
                                        : 'Pending Verification',
                                  ),
                                  avatar: Icon(
                                    _verified
                                        ? Icons.verified
                                        : Icons.error_outline,
                                    color: _verified
                                        ? AppColors.successGreen
                                        : AppColors.warningYellow,
                                    size: 18,
                                  ),
                                ),
                              if (_location != null)
                                Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: const [
                                    Icon(Icons.location_on_outlined, size: 18),
                                    SizedBox(width: 4),
                                  ],
                                ),
                              if (_location != null) Text(_location!),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 180),
            const Padding(
              padding: EdgeInsets.symmetric(horizontal: 16),
              child: Divider(thickness: 0.6),
            ),
            const SizedBox(height: 12),
            // Single-page sections
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: Column(
                children: [
                  _sectionCard(
                    context,
                    'About',
                    [_bio ?? 'No bio added yet'],
                    icon: Icons.info_outline,
                    onEdit: _editAboutDialog,
                  ),
                  _sectionCard(
                    context,
                    'Interests / Skills',
                    _skills.isEmpty ? ['No skills added'] : _skills,
                    icon: Icons.star_outline,
                    onEdit: _editSkillsDialog,
                    chips: true,
                  ),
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
                  if (_role != 'student')
                    _sectionCard(
                      context,
                      _role == 'mentor' ? 'Work Experience' : 'Courses Taught',
                      ['No entries yet'],
                      icon: _role == 'mentor'
                          ? Icons.work_outline
                          : Icons.class_outlined,
                      onEdit: null,
                    ),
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
