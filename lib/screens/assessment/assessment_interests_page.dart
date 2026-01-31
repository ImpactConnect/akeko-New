import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import '../../services/career_assessment_service.dart';
import '../../routes/app_routes.dart';
import '../../widgets/common/toolkits_sheet.dart';

class AssessmentInterestsPage extends StatefulWidget {
  final String assessmentId;
  const AssessmentInterestsPage({super.key, required this.assessmentId});

  @override
  State<AssessmentInterestsPage> createState() =>
      _AssessmentInterestsPageState();
}

class _AssessmentInterestsPageState extends State<AssessmentInterestsPage> {
  final activities = <String>{};
  String? environment;
  String? workWith;
  String? careerValue;
  String? learningStyle;
  String? travelAbroad;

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
        activities
          ..clear()
          ..addAll(((data['activities'] as List?)?.cast<String>()) ?? const []);
        environment = data['environment_preference'] as String?;
        workWith = data['work_preference'] as String?;
        careerValue = data['career_value'] as String?;
        learningStyle = data['learning_style'] as String?;
        travelAbroad = data['travel_abroad_preference'] as String?;
      });
    } catch (_) {}
  }

  Future<void> _save() async {
    final uid = FirebaseAuth.instance.currentUser!.uid;
    await CareerAssessmentService().saveSection(
      uid: uid,
      assessmentId: widget.assessmentId,
      data: {
        'activities': activities.toList(),
        'environment_preference': environment,
        'work_preference': workWith,
        'career_value': careerValue,
        'learning_style': learningStyle,
        'travel_abroad_preference': travelAbroad,
      },
    );
  }

  Future<void> _next() async {
    try {
      await _save().timeout(const Duration(seconds: 3));
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Saved locally. Will sync soon.')),
        );
      }
    }
    if (mounted) {
      Navigator.pushNamed(
        context,
        AppRoutes.careerAssessmentPersonality,
        arguments: {'assessmentId': widget.assessmentId},
      );
    }
  }

  Future<void> _back() async {
    try {
      await _save().timeout(const Duration(seconds: 3));
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Saved locally. Will sync soon.')),
        );
      }
    }
    if (mounted) {
      Navigator.pushNamed(
        context,
        AppRoutes.careerAssessmentStrengths,
        arguments: {'assessmentId': widget.assessmentId},
      );
    }
  }

  Widget _chips(String title, List<String> options, Set<String> target) {
    return Card(
      elevation: 1,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(title, style: const TextStyle(fontWeight: FontWeight.w600)),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 4,
              children: options.map((o) {
                final selected = target.contains(o);
                return FilterChip(
                  label: Text(o),
                  selected: selected,
                  onSelected: (_) => setState(() {
                    if (selected) {
                      target.remove(o);
                    } else {
                      target.add(o);
                    }
                  }),
                );
              }).toList(),
            ),
          ],
        ),
      ),
    );
  }

  Widget _radios(
    String title,
    List<String> options,
    String? value,
    void Function(String?) onChanged,
  ) {
    return Card(
      elevation: 1,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      child: Padding(
        padding: const EdgeInsets.all(8),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
              child: Text(
                title,
                style: const TextStyle(fontWeight: FontWeight.w600),
              ),
            ),
            ...options.map(
              (o) => RadioListTile<String>(
                value: o,
                groupValue: value,
                title: Text(o),
                onChanged: onChanged,
              ),
            ),
          ],
        ),
      ),
    );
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
          'Section C — Interests & Preferences',
          softWrap: true,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
        ),
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          _ProgressHeader(
            label: 'Section C — Interests & Preferences',
            completedSections: 2,
            totalSections: 6,
          ),
          const SizedBox(height: 12),
          _chips('Activities you enjoy most', const [
            'Solving puzzles',
            'Teaching',
            'Designing',
            'Writing',
            'Helping',
            'Building',
            'Selling',
            'Leading',
          ], activities),
          const SizedBox(height: 12),
          _radios(
            'Preferred environment',
            const [
              'Office',
              'Outdoors',
              'Lab',
              'Stage',
              'Workshop',
              'Classroom',
            ],
            environment,
            (v) => setState(() => environment = v),
          ),
          const SizedBox(height: 12),
          _radios(
            'Prefer working with…',
            const ['People', 'Data', 'Tools', 'All'],
            workWith,
            (v) => setState(() => workWith = v),
          ),
          const SizedBox(height: 12),
          _radios(
            'What do you value most in a career?',
            const [
              'Creativity',
              'Stability',
              'Helping others',
              'Earning potential',
              'Leadership',
              'Recognition',
            ],
            careerValue,
            (v) => setState(() => careerValue = v),
          ),
          const SizedBox(height: 12),
          _radios(
            'Preferred learning style',
            const ['Visual', 'Reading', 'Practicing', 'Listening'],
            learningStyle,
            (v) => setState(() => learningStyle = v),
          ),
          const SizedBox(height: 12),
          _radios(
            'Travel or work abroad someday?',
            const ['Yes', 'No', 'Maybe'],
            travelAbroad,
            (v) => setState(() => travelAbroad = v),
          ),
          const SizedBox(height: 80),
        ],
      ),
      // Keep section navigation bottom sheet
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
