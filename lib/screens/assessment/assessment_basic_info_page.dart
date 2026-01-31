import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import '../../services/career_assessment_service.dart';
import '../../routes/app_routes.dart';
import '../../widgets/common/toolkits_sheet.dart';

class AssessmentBasicInfoPage extends StatefulWidget {
  final String assessmentId;
  const AssessmentBasicInfoPage({super.key, required this.assessmentId});

  @override
  State<AssessmentBasicInfoPage> createState() =>
      _AssessmentBasicInfoPageState();
}

class _AssessmentBasicInfoPageState extends State<AssessmentBasicInfoPage> {
  final _formKey = GlobalKey<FormState>();

  // Core fields
  String? country;
  String? educationLevel;
  String? classLevel;
  String? fieldOfStudy;
  String? course;
  double performanceLevel = 5;

  static const List<String> _countryOptions = [
    'Nigeria',
    'Ghana',
    'Kenya',
    'South Africa',
    'Egypt',
    'Tanzania',
    'Uganda',
    'Rwanda',
    'Cameroon',
    'Other',
  ];

  // "Other" inputs
  final _educationOtherCtrl = TextEditingController();
  final _classOtherCtrl = TextEditingController();
  final _fieldOtherCtrl = TextEditingController();

  // Multi-select subjects
  final _bestSubjects = <String>{};
  final _challengingSubjects = <String>{};
  final _bestOtherCtrl = TextEditingController();
  final _challengingOtherCtrl = TextEditingController();

  static const List<String> _subjectOptions = [
    'Mathematics',
    'English',
    'Biology',
    'Chemistry',
    'Physics',
    'Economics',
    'Accounting',
    'Government',
    'Literature',
    'Computer Science',
    'History',
    'Geography',
    'Civic Education',
    'Agric Science',
    'Business Studies',
    'Art & Design',
  ];

  @override
  void initState() {
    super.initState();
    _loadInitial();
  }

  Future<void> _loadInitial() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return;
    try {
      final data = await CareerAssessmentService().getAssessment(
        uid: uid,
        assessmentId: widget.assessmentId,
      );
      if (!mounted || data == null) return;
      setState(() {
        country = data['country'] as String?;
        educationLevel = data['education_level'] as String?;
        classLevel = data['class_level'] as String?;
        fieldOfStudy = data['field_of_study'] as String?;
        course = data['course'] as String?;
        final perf = data['performance_level'] as num?;
        if (perf != null) performanceLevel = perf.toDouble();
        _bestSubjects
          ..clear()
          ..addAll(
            ((data['best_subjects'] as List?)?.cast<String>()) ?? const [],
          );
        _challengingSubjects
          ..clear()
          ..addAll(
            ((data['challenging_subjects'] as List?)?.cast<String>()) ??
                const [],
          );
        // If stored values were "Other" fields, prefill controllers
        if (educationLevel == 'Other') {
          _educationOtherCtrl.text = data['education_level'] as String? ?? '';
        }
        if (classLevel == 'Other') {
          _classOtherCtrl.text = data['class_level'] as String? ?? '';
        }
        if (fieldOfStudy == 'Others') {
          _fieldOtherCtrl.text = data['field_of_study'] as String? ?? '';
        }
      });
    } catch (_) {}
  }

  Future<void> _save() async {
    // Resolve "Other" values
    final resolvedEducation = (educationLevel == 'Other')
        ? _educationOtherCtrl.text.trim()
        : educationLevel;
    final resolvedClass = (classLevel == 'Other')
        ? _classOtherCtrl.text.trim()
        : classLevel;
    final resolvedField = (fieldOfStudy == 'Others')
        ? _fieldOtherCtrl.text.trim()
        : fieldOfStudy;

    // Include any custom subjects typed in
    _addCustomToSet(_bestOtherCtrl, _bestSubjects);
    _addCustomToSet(_challengingOtherCtrl, _challengingSubjects);

    final uid = FirebaseAuth.instance.currentUser!.uid;
    await CareerAssessmentService().saveSection(
      uid: uid,
      assessmentId: widget.assessmentId,
      data: {
        'country': country,
        'education_level': resolvedEducation,
        'class_level': resolvedClass,
        'field_of_study': resolvedField,
        'course': (course ?? '').trim().isEmpty ? null : course!.trim(),
        'performance_level': performanceLevel.round(),
        'best_subjects': _bestSubjects.toList(),
        'challenging_subjects': _challengingSubjects.toList(),
      },
    );
  }

  @override
  void dispose() {
    _educationOtherCtrl.dispose();
    _classOtherCtrl.dispose();
    _fieldOtherCtrl.dispose();
    _bestOtherCtrl.dispose();
    _challengingOtherCtrl.dispose();
    super.dispose();
  }

  void _addCustomToSet(TextEditingController ctrl, Set<String> target) {
    final text = ctrl.text.trim();
    if (text.isEmpty) return;
    for (final part in text.split(',')) {
      final v = part.trim();
      if (v.isNotEmpty) target.add(v);
    }
    ctrl.clear();
    setState(() {});
  }

  Future<void> _next() async {
    if (!_formKey.currentState!.validate()) return;
    _formKey.currentState!.save();
    try {
      await _save().timeout(const Duration(seconds: 3));
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Saved locally; will sync when online.'),
          ),
        );
      }
    } finally {
      if (mounted) {
        Navigator.pushNamed(
          context,
          AppRoutes.careerAssessmentStrengths,
          arguments: {'assessmentId': widget.assessmentId},
        );
      }
    }
  }

  Future<void> _back() async {
    if (!_formKey.currentState!.validate()) {
      // Even if invalid, allow going back but try saving whatever is present
    } else {
      _formKey.currentState!.save();
    }
    try {
      await _save().timeout(const Duration(seconds: 3));
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Saved locally; will sync when online.'),
          ),
        );
      }
    }
    if (mounted) {
      Navigator.pushNamed(context, AppRoutes.careerAssessmentIntro);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        toolbarHeight: 64,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back),
          onPressed: _back,
        ),
        title: const Text(
          'Section A — Basic Information',
          softWrap: true,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
        ),
      ),
      body: Form(
        key: _formKey,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            _ProgressHeader(
              label: 'Section A — Basic Information',
              completedSections: 0,
              totalSections: 6,
            ),
            const SizedBox(height: 12),
            Card(
              elevation: 1,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(16),
              ),
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  children: [
                    DropdownButtonFormField<String>(
                      value: country,
                      decoration: const InputDecoration(
                        labelText: 'Country',
                        border: OutlineInputBorder(),
                        filled: true,
                      ),
                      items: _countryOptions
                          .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                          .toList(),
                      onChanged: (v) => setState(() => country = v),
                      validator: (v) => v == null ? 'Select country' : null,
                    ),
                    const SizedBox(height: 12),
                    DropdownButtonFormField<String>(
                      value: educationLevel,
                      decoration: const InputDecoration(
                        labelText: 'Education Level',
                        border: OutlineInputBorder(),
                        filled: true,
                      ),
                      items:
                          const [
                                'Secondary',
                                'University',
                                'College',
                                'Graduate',
                                'Other',
                              ]
                              .map(
                                (e) =>
                                    DropdownMenuItem(value: e, child: Text(e)),
                              )
                              .toList(),
                      onChanged: (v) => setState(() => educationLevel = v),
                      validator: (v) => v == null ? 'Select level' : null,
                    ),
                    if (educationLevel == 'Other') ...[
                      const SizedBox(height: 12),
                      TextFormField(
                        controller: _educationOtherCtrl,
                        decoration: const InputDecoration(
                          labelText: 'Enter education level',
                          border: OutlineInputBorder(),
                          filled: true,
                        ),
                        validator: (_) =>
                            (educationLevel == 'Other' &&
                                _educationOtherCtrl.text.trim().isEmpty)
                            ? 'Please specify your education level'
                            : null,
                      ),
                    ],
                    const SizedBox(height: 12),
                    DropdownButtonFormField<String>(
                      decoration: const InputDecoration(
                        labelText: 'Class / Level',
                        border: OutlineInputBorder(),
                        filled: true,
                      ),
                      items:
                          const [
                                'JSS1',
                                'JSS2',
                                'JSS3',
                                'SS1',
                                'SS2',
                                'SS3',
                                '100L',
                                '200L',
                                '300L',
                                '400L',
                                'Graduate',
                                'Other',
                              ]
                              .map(
                                (e) =>
                                    DropdownMenuItem(value: e, child: Text(e)),
                              )
                              .toList(),
                      onChanged: (v) => setState(() => classLevel = v),
                      validator: (v) => v == null ? 'Select class' : null,
                    ),
                    if (classLevel == 'Other') ...[
                      const SizedBox(height: 12),
                      TextFormField(
                        controller: _classOtherCtrl,
                        decoration: const InputDecoration(
                          labelText: 'Enter class / level',
                          border: OutlineInputBorder(),
                          filled: true,
                        ),
                        validator: (_) =>
                            (classLevel == 'Other' &&
                                _classOtherCtrl.text.trim().isEmpty)
                            ? 'Please specify your class / level'
                            : null,
                      ),
                    ],
                    const SizedBox(height: 12),
                    DropdownButtonFormField<String>(
                      decoration: const InputDecoration(
                        labelText: 'Field of Study',
                        border: OutlineInputBorder(),
                        filled: true,
                      ),
                      items:
                          const [
                                'Science',
                                'Art',
                                'Commercial',
                                'Engineering',
                                'Social Science',
                                'Medical',
                                'Others',
                              ]
                              .map(
                                (e) =>
                                    DropdownMenuItem(value: e, child: Text(e)),
                              )
                              .toList(),
                      onChanged: (v) => setState(() => fieldOfStudy = v),
                      validator: (v) => v == null ? 'Select field' : null,
                    ),
                    if (fieldOfStudy == 'Others') ...[
                      const SizedBox(height: 12),
                      TextFormField(
                        controller: _fieldOtherCtrl,
                        decoration: const InputDecoration(
                          labelText: 'Enter other field of study',
                          border: OutlineInputBorder(),
                          filled: true,
                        ),
                        validator: (_) =>
                            (fieldOfStudy == 'Others' &&
                                _fieldOtherCtrl.text.trim().isEmpty)
                            ? 'Please specify your field of study'
                            : null,
                      ),
                    ],
                    const SizedBox(height: 12),
                    TextFormField(
                      decoration: const InputDecoration(
                        labelText: 'Course (if applicable)',
                        border: OutlineInputBorder(),
                        filled: true,
                      ),
                      onSaved: (v) =>
                          course = (v ?? '').trim().isEmpty ? null : v!.trim(),
                    ),
                    const SizedBox(height: 16),
                    Align(
                      alignment: Alignment.centerLeft,
                      child: Text(
                        'How would you rate your overall academic performance (1–10)?  ${performanceLevel.round()}',
                        style: const TextStyle(fontWeight: FontWeight.w600),
                      ),
                    ),
                    Slider(
                      value: performanceLevel,
                      min: 1,
                      max: 10,
                      divisions: 9,
                      label: performanceLevel.round().toString(),
                      onChanged: (v) => setState(() => performanceLevel = v),
                    ),
                  ],
                ),
              ),
            ),

            const SizedBox(height: 12),
            Card(
              elevation: 1,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(16),
              ),
              child: ExpansionTile(
                title: const Text(
                  'Best subjects/courses',
                  style: TextStyle(fontWeight: FontWeight.w600),
                ),
                childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                children: [
                  Wrap(
                    spacing: 8,
                    runSpacing: 4,
                    children: _subjectOptions
                        .map(
                          (s) => FilterChip(
                            label: Text(s),
                            selected: _bestSubjects.contains(s),
                            onSelected: (sel) => setState(() {
                              if (sel) {
                                _bestSubjects.add(s);
                              } else {
                                _bestSubjects.remove(s);
                              }
                            }),
                          ),
                        )
                        .toList(),
                  ),
                  const SizedBox(height: 8),
                  TextFormField(
                    controller: _bestOtherCtrl,
                    decoration: const InputDecoration(
                      labelText:
                          'Other best subjects (comma separated, optional)',
                      border: OutlineInputBorder(),
                      filled: true,
                    ),
                    onFieldSubmitted: (_) =>
                        _addCustomToSet(_bestOtherCtrl, _bestSubjects),
                  ),
                ],
              ),
            ),

            const SizedBox(height: 12),
            Card(
              elevation: 1,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(16),
              ),
              child: ExpansionTile(
                title: const Text(
                  'Challenging subjects/courses',
                  style: TextStyle(fontWeight: FontWeight.w600),
                ),
                childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                children: [
                  Wrap(
                    spacing: 8,
                    runSpacing: 4,
                    children: _subjectOptions
                        .map(
                          (s) => FilterChip(
                            label: Text(s),
                            selected: _challengingSubjects.contains(s),
                            onSelected: (sel) => setState(() {
                              if (sel) {
                                _challengingSubjects.add(s);
                              } else {
                                _challengingSubjects.remove(s);
                              }
                            }),
                          ),
                        )
                        .toList(),
                  ),
                  const SizedBox(height: 8),
                  TextFormField(
                    controller: _challengingOtherCtrl,
                    decoration: const InputDecoration(
                      labelText:
                          'Other challenging subjects (comma separated, optional)',
                      border: OutlineInputBorder(),
                      filled: true,
                    ),
                    onFieldSubmitted: (_) => _addCustomToSet(
                      _challengingOtherCtrl,
                      _challengingSubjects,
                    ),
                  ),
                ],
              ),
            ),

            const SizedBox(height: 80),
          ],
        ),
      ),
      bottomSheet: SafeArea(
        top: false,
        child: Container(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
          decoration: BoxDecoration(
            color: Theme.of(context).scaffoldBackgroundColor,
            boxShadow: const [
              BoxShadow(
                blurRadius: 6,
                color: Colors.black12,
                offset: Offset(0, -2),
              ),
            ],
          ),
          child: Row(
            children: [
              Expanded(
                child: OutlinedButton(
                  onPressed: _back,
                  child: const Text('Back'),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: ElevatedButton(
                  onPressed: _next,
                  child: const Text('Next'),
                ),
              ),
            ],
          ),
        ),
      ),
      // No global bottom bar on this screen
    );
  }
}

class _ProgressHeader extends StatelessWidget {
  final String label;
  final int completedSections;
  final int totalSections;
  const _ProgressHeader({
    required this.label,
    required this.completedSections,
    required this.totalSections,
  });

  @override
  Widget build(BuildContext context) {
    final fraction = (completedSections / totalSections).clamp(0.0, 1.0);
    final covered = (fraction * 100).round();
    final remaining = 100 - covered;
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: theme.textTheme.titleMedium),
        const SizedBox(height: 8),
        ClipRRect(
          borderRadius: BorderRadius.circular(8),
          child: LinearProgressIndicator(value: fraction, minHeight: 8),
        ),
        const SizedBox(height: 6),
        Text(
          '$covered% completed • $remaining% remaining',
          style: theme.textTheme.bodySmall,
        ),
      ],
    );
  }
}
