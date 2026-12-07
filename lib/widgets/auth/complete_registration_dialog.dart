import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

/// Mandatory blocking dialog for mobile students (including Google Auth & legacy users)
/// whose Firestore `users/{uid}` doc is missing v2 academic/location profile fields.
/// Also lets students optionally redeem a School Class Join Code or Parent `FAM-` Invite Code.
class CompleteRegistrationDialog extends StatefulWidget {
  final String uid;
  final Map<String, dynamic> existingData;

  const CompleteRegistrationDialog({
    super.key,
    required this.uid,
    required this.existingData,
  });

  static bool _isShowing = false;

  static bool needsCompletion(Map<String, dynamic> d) {
    final role = (d['role'] ?? 'student').toString().toLowerCase();
    if (role != 'student') return false;

    final state = (d['state'] ?? '').toString().trim();
    final city = (d['city'] ?? '').toString().trim();
    if (state.isEmpty || city.isEmpty) return true;

    final ed = (d['educationLevel'] ?? '').toString().trim();
    if (ed.isEmpty) return true;

    if (ed == 'Secondary') {
      final cls = (d['currentClass'] ?? '').toString().trim();
      final subjs = (d['currentSubjects'] as List<dynamic>?) ?? const [];
      if (cls.isEmpty || subjs.isEmpty) return true;
    } else if (ed == 'Undergraduate') {
      final inst = (d['institution'] ?? '').toString().trim();
      final disc = (d['discipline'] ?? '').toString().trim();
      final lvl = (d['currentLevel'] ?? '').toString().trim();
      if (inst.isEmpty || disc.isEmpty || lvl.isEmpty) return true;
    } else if (ed == 'Graduate') {
      final disc = (d['discipline'] ?? '').toString().trim();
      final goal = (d['primaryGoal'] ?? '').toString().trim();
      if (disc.isEmpty || goal.isEmpty) return true;
    }
    return false;
  }

  static Future<void> checkAndShow(BuildContext context) async {
    if (_isShowing) return;
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;

    try {
      final snap = await FirebaseFirestore.instance.collection('users').doc(user.uid).get();
      if (!snap.exists || snap.data() == null) return;
      final data = snap.data()!;
      if (!needsCompletion(data)) return;
      if (!context.mounted) return;

      _isShowing = true;
      await showDialog<void>(
        context: context,
        barrierDismissible: false,
        builder: (_) => PopScope(
          canPop: false,
          child: CompleteRegistrationDialog(uid: user.uid, existingData: data),
        ),
      );
    } catch (_) {
      // Non-blocking on transient network issues
    } finally {
      _isShowing = false;
    }
  }

  @override
  State<CompleteRegistrationDialog> createState() => _CompleteRegistrationDialogState();
}

class _CompleteRegistrationDialogState extends State<CompleteRegistrationDialog> {
  final _formKey = GlobalKey<FormState>();
  late String _educationLevel;
  late String _state;
  late String _currentClass;
  late String _academicStream;
  late String _currentLevel;
  late String _primaryGoal;

  late TextEditingController _cityCtrl;
  late TextEditingController _institutionCtrl;
  late TextEditingController _disciplineCtrl;
  late TextEditingController _coursesCtrl;
  late TextEditingController _skillsCtrl;
  late TextEditingController _inviteCodeCtrl;

  late Set<String> _selectedSubjects;
  bool _saving = false;
  String? _errorText;

  static const List<String> _states = [
    'Lagos',
    'Abuja (FCT)',
    'Oyo',
    'Ogun',
    'Rivers',
    'Kano',
    'Enugu',
    'Anambra',
    'Kaduna',
    'Delta',
    'Edo',
    'Ondo',
    'Osun',
    'Kwara',
    'Abia',
    'Akwa Ibom',
    'Imo',
    'Cross River',
    'Plateau',
    'Other',
  ];

  static const List<String> _secondaryClasses = [
    'JSS1',
    'JSS2',
    'JSS3',
    'SS1',
    'SS2',
    'SS3',
  ];

  static const List<String> _streams = ['Science', 'Arts', 'Commercial'];

  static const List<String> _subjectOptions = [
    'English',
    'Mathematics',
    'Physics',
    'Chemistry',
    'Biology',
    'Economics',
    'Government',
    'Literature-in-English',
    'Financial Accounting',
    'Commerce',
    'Further Mathematics',
    'Civic Education',
    'Computer Science',
  ];

  static const List<String> _tertiaryLevels = [
    '100 Level',
    '200 Level',
    '300 Level',
    '400 Level',
    '500 Level',
    'HND / OND',
  ];

  static const List<String> _gradGoals = [
    'Job Placement',
    'Masters / PhD Scholarship',
    'Tech / Career Transition',
    'Professional Certification',
    'Startup / Entrepreneurship',
  ];

  @override
  void initState() {
    super.initState();
    final d = widget.existingData;
    final rawEd = (d['educationLevel'] ?? 'Secondary').toString();
    _educationLevel = ['Secondary', 'Undergraduate', 'Graduate'].contains(rawEd)
        ? rawEd
        : 'Secondary';

    final rawState = (d['state'] ?? 'Lagos').toString();
    _state = _states.contains(rawState) ? rawState : 'Lagos';

    final rawCls = (d['currentClass'] ?? 'SS2').toString();
    _currentClass = _secondaryClasses.contains(rawCls) ? rawCls : 'SS2';

    final rawStream = (d['academicStream'] ?? 'Science').toString();
    _academicStream = _streams.contains(rawStream) ? rawStream : 'Science';

    final rawLvl = (d['currentLevel'] ?? '100 Level').toString();
    _currentLevel = _tertiaryLevels.contains(rawLvl) ? rawLvl : '100 Level';

    final rawGoal = (d['primaryGoal'] ?? 'Job Placement').toString();
    _primaryGoal = _gradGoals.contains(rawGoal) ? rawGoal : 'Job Placement';

    _cityCtrl = TextEditingController(text: (d['city'] ?? '').toString());
    _institutionCtrl = TextEditingController(text: (d['institution'] ?? '').toString());
    _disciplineCtrl = TextEditingController(text: (d['discipline'] ?? '').toString());
    _coursesCtrl = TextEditingController(
      text: ((d['currentCourses'] as List<dynamic>?) ?? const []).join(', '),
    );
    _skillsCtrl = TextEditingController(
      text: ((d['skills'] as List<dynamic>?) ?? const []).join(', '),
    );
    _inviteCodeCtrl = TextEditingController();

    final existingSubjs = ((d['currentSubjects'] as List<dynamic>?) ?? const [])
        .map((e) => e.toString())
        .toSet();
    _selectedSubjects = existingSubjs.isNotEmpty
        ? existingSubjs
        : {'English', 'Mathematics', 'Physics', 'Chemistry'};
  }

  @override
  void dispose() {
    _cityCtrl.dispose();
    _institutionCtrl.dispose();
    _disciplineCtrl.dispose();
    _coursesCtrl.dispose();
    _skillsCtrl.dispose();
    _inviteCodeCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    if (_educationLevel == 'Secondary' && _selectedSubjects.isEmpty) {
      setState(() => _errorText = 'Please select at least 1 subject.');
      return;
    }

    setState(() {
      _saving = true;
      _errorText = null;
    });

    try {
      final update = <String, dynamic>{
        'educationLevel': _educationLevel,
        'country': 'Nigeria',
        'state': _state,
        'city': _cityCtrl.text.trim(),
        'profileCompleted': true,
        'registrationVersion': 2,
        'updatedAt': FieldValue.serverTimestamp(),
      };

      if (_educationLevel == 'Secondary') {
        update['currentClass'] = _currentClass;
        update['academicStream'] = _academicStream;
        update['currentSubjects'] = _selectedSubjects.toList();
      } else if (_educationLevel == 'Undergraduate') {
        update['institution'] = _institutionCtrl.text.trim();
        update['discipline'] = _disciplineCtrl.text.trim();
        update['currentLevel'] = _currentLevel;
        final courses = _coursesCtrl.text
            .split(',')
            .map((e) => e.trim())
            .where((e) => e.isNotEmpty)
            .toList();
        if (courses.isNotEmpty) update['currentCourses'] = courses;
      } else {
        update['discipline'] = _disciplineCtrl.text.trim();
        update['highestQualification'] = 'B.Sc / B.Eng / HND';
        update['primaryGoal'] = _primaryGoal;
        final skills = _skillsCtrl.text
            .split(',')
            .map((e) => e.trim())
            .where((e) => e.isNotEmpty)
            .toList();
        if (skills.isNotEmpty) update['skills'] = skills;
      }

      await FirebaseFirestore.instance
          .collection('users')
          .doc(widget.uid)
          .set(update, SetOptions(merge: true));

      // Redeem optional School Join Code or Parent FAM- Invite Code
      final code = _inviteCodeCtrl.text.trim().toUpperCase();
      if (code.isNotEmpty) {
        if (code.startsWith('FAM-')) {
          final fn = FirebaseFunctions.instance.httpsCallable('redeemFamilyInviteCode');
          await fn.call({'code': code});
        } else {
          final fn = FirebaseFunctions.instance.httpsCallable('joinInstitutionByCode');
          await fn.call({'joinCode': code});
        }
      }

      if (!mounted) return;
      Navigator.pop(context);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Registration completed! Your Akeko+ experience is now personalized.'),
          backgroundColor: Color(0xFF059669),
        ),
      );
    } catch (e) {
      setState(() => _errorText = 'Could not save details: $e');
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
      title: const Row(
        children: [
          Icon(Icons.verified_user_outlined, color: Color(0xFF0A66C2)),
          SizedBox(width: 8),
          Expanded(
            child: Text(
              'Complete Your Registration',
              style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
            ),
          ),
        ],
      ),
      content: SizedBox(
        width: 440,
        child: SingleChildScrollView(
          child: Form(
            key: _formKey,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text(
                  'Tell us your current education stage so Akeko+ tailors your Syllabus AI Tutor, Exam Prep, and Career tools.',
                  style: TextStyle(fontSize: 12, color: Colors.grey),
                ),
                const SizedBox(height: 14),
                if (_errorText != null)
                  Container(
                    margin: const EdgeInsets.only(bottom: 10),
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: Colors.red.shade50,
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Text(_errorText!, style: TextStyle(fontSize: 12, color: Colors.red.shade800)),
                  ),
                DropdownButtonFormField<String>(
                  initialValue: _educationLevel,
                  decoration: const InputDecoration(
                    labelText: 'Education Stage *',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                  items: const [
                    DropdownMenuItem(value: 'Secondary', child: Text('Secondary School (JSS / SS)')),
                    DropdownMenuItem(value: 'Undergraduate', child: Text('Undergraduate / Polytechnic')),
                    DropdownMenuItem(value: 'Graduate', child: Text('Graduate / Early Career')),
                  ],
                  onChanged: (v) {
                    if (v != null) setState(() => _educationLevel = v);
                  },
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        initialValue: _state,
                        decoration: const InputDecoration(
                          labelText: 'State *',
                          border: OutlineInputBorder(),
                          isDense: true,
                        ),
                        items: _states
                            .map((s) => DropdownMenuItem(value: s, child: Text(s)))
                            .toList(),
                        onChanged: (v) {
                          if (v != null) setState(() => _state = v);
                        },
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: TextFormField(
                        controller: _cityCtrl,
                        decoration: const InputDecoration(
                          labelText: 'City / Town *',
                          border: OutlineInputBorder(),
                          isDense: true,
                        ),
                        validator: (v) => (v ?? '').trim().isEmpty ? 'Required' : null,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                if (_educationLevel == 'Secondary') ...[
                  Row(
                    children: [
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          initialValue: _currentClass,
                          decoration: const InputDecoration(
                            labelText: 'Class *',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                          items: _secondaryClasses
                              .map((c) => DropdownMenuItem(value: c, child: Text(c)))
                              .toList(),
                          onChanged: (v) {
                            if (v != null) setState(() => _currentClass = v);
                          },
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          initialValue: _academicStream,
                          decoration: const InputDecoration(
                            labelText: 'Stream',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                          items: _streams
                              .map((s) => DropdownMenuItem(value: s, child: Text(s)))
                              .toList(),
                          onChanged: (v) {
                            if (v != null) setState(() => _academicStream = v);
                          },
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  const Text('Current Subjects *', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 6,
                    runSpacing: 4,
                    children: _subjectOptions.map((subj) {
                      final picked = _selectedSubjects.contains(subj);
                      return FilterChip(
                        label: Text(subj, style: const TextStyle(fontSize: 11)),
                        selected: picked,
                        onSelected: (sel) {
                          setState(() {
                            if (sel) {
                              _selectedSubjects.add(subj);
                            } else {
                              _selectedSubjects.remove(subj);
                            }
                          });
                        },
                      );
                    }).toList(),
                  ),
                ] else if (_educationLevel == 'Undergraduate') ...[
                  TextFormField(
                    controller: _institutionCtrl,
                    decoration: const InputDecoration(
                      labelText: 'University / Polytechnic *',
                      border: OutlineInputBorder(),
                      isDense: true,
                    ),
                    validator: (v) => (v ?? '').trim().isEmpty ? 'Required' : null,
                  ),
                  const SizedBox(height: 10),
                  TextFormField(
                    controller: _disciplineCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Course / Department *',
                      hintText: 'e.g. Computer Science',
                      border: OutlineInputBorder(),
                      isDense: true,
                    ),
                    validator: (v) => (v ?? '').trim().isEmpty ? 'Required' : null,
                  ),
                  const SizedBox(height: 10),
                  DropdownButtonFormField<String>(
                    initialValue: _currentLevel,
                    decoration: const InputDecoration(
                      labelText: 'Current Level *',
                      border: OutlineInputBorder(),
                      isDense: true,
                    ),
                    items: _tertiaryLevels
                        .map((lv) => DropdownMenuItem(value: lv, child: Text(lv)))
                        .toList(),
                    onChanged: (v) {
                      if (v != null) setState(() => _currentLevel = v);
                    },
                  ),
                  const SizedBox(height: 10),
                  TextFormField(
                    controller: _coursesCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Current Semester Courses (comma-separated)',
                      hintText: 'CSC 201, MTH 201, GST 202',
                      border: OutlineInputBorder(),
                      isDense: true,
                    ),
                  ),
                ] else ...[
                  TextFormField(
                    controller: _disciplineCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Field / Discipline *',
                      border: OutlineInputBorder(),
                      isDense: true,
                    ),
                    validator: (v) => (v ?? '').trim().isEmpty ? 'Required' : null,
                  ),
                  const SizedBox(height: 10),
                  DropdownButtonFormField<String>(
                    initialValue: _primaryGoal,
                    decoration: const InputDecoration(
                      labelText: 'Primary Career Goal *',
                      border: OutlineInputBorder(),
                      isDense: true,
                    ),
                    items: _gradGoals
                        .map((g) => DropdownMenuItem(value: g, child: Text(g)))
                        .toList(),
                    onChanged: (v) {
                      if (v != null) setState(() => _primaryGoal = v);
                    },
                  ),
                  const SizedBox(height: 10),
                  TextFormField(
                    controller: _skillsCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Key Skills (comma-separated)',
                      hintText: 'Python, Data Analysis, Project Management',
                      border: OutlineInputBorder(),
                      isDense: true,
                    ),
                  ),
                ],
                const SizedBox(height: 12),
                TextFormField(
                  controller: _inviteCodeCtrl,
                  textCapitalization: TextCapitalization.characters,
                  decoration: const InputDecoration(
                    labelText: 'School / Parent Invite Code (optional)',
                    hintText: 'e.g. KCL-SS3A or FAM-84920',
                    prefixIcon: Icon(Icons.vpn_key_outlined, size: 18),
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
      actions: [
        SizedBox(
          width: double.infinity,
          child: ElevatedButton(
            onPressed: _saving ? null : _submit,
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFF0A66C2),
              foregroundColor: Colors.white,
              padding: const EdgeInsets.symmetric(vertical: 13),
            ),
            child: Text(_saving ? 'Saving Profile...' : 'Save & Continue to Akeko+'),
          ),
        ),
      ],
    );
  }
}
