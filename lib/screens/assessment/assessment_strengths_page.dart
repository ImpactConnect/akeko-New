import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import '../../services/career_assessment_service.dart';
import '../../routes/app_routes.dart';
import '../../widgets/common/toolkits_sheet.dart';

class AssessmentStrengthsPage extends StatefulWidget {
  final String assessmentId;
  const AssessmentStrengthsPage({super.key, required this.assessmentId});

  @override
  State<AssessmentStrengthsPage> createState() =>
      _AssessmentStrengthsPageState();
}

class _AssessmentStrengthsPageState extends State<AssessmentStrengthsPage> {
  final strengths = <String>{};
  final skills = <String>{};
  String? problemSolving;
  String? techComfort;
  String? numbersLogic;
  String? creativePreference;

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
        final s = (data['strengths'] as List?)?.cast<String>() ?? const [];
        final sk = (data['skills'] as List?)?.cast<String>() ?? const [];
        strengths
          ..clear()
          ..addAll(s);
        skills
          ..clear()
          ..addAll(sk);
        problemSolving = data['problem_solving_style'] as String?;
        techComfort = data['tech_comfort'] as String?;
        numbersLogic = data['numbers_logic_enjoyment'] as String?;
        creativePreference = data['creative_preference'] as String?;
      });
    } catch (_) {
      // Ignore load errors; page will start empty
    }
  }

  Future<void> _save() async {
    final uid = FirebaseAuth.instance.currentUser!.uid;
    await CareerAssessmentService().saveSection(
      uid: uid,
      assessmentId: widget.assessmentId,
      data: {
        'strengths': strengths.toList(),
        'skills': skills.toList(),
        'problem_solving_style': problemSolving,
        'tech_comfort': techComfort,
        'numbers_logic_enjoyment': numbersLogic,
        'creative_preference': creativePreference,
      },
    );
  }

  Future<void> _next() async {
    try {
      await _save().timeout(const Duration(seconds: 3));
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Saved locally. Will sync when online or permitted.'),
          ),
        );
      }
    } finally {
      if (mounted) {
        Navigator.pushNamed(
          context,
          AppRoutes.careerAssessmentInterests,
          arguments: {'assessmentId': widget.assessmentId},
        );
      }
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
    } finally {
      if (mounted) {
        Navigator.pushNamed(
          context,
          AppRoutes.careerAssessmentBasic,
          arguments: {'assessmentId': widget.assessmentId},
        );
      }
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
          'Section B — Strengths & Skills',
          softWrap: true,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
        ),
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          _ProgressHeader(
            label: 'Section B — Strengths & Skills',
            completedSections: 1,
            totalSections: 6,
          ),
          const SizedBox(height: 12),
          _chips('Which describes you best?', const [
            'Analytical thinker',
            'Creative',
            'Organized',
            'Social',
            'Problem-solver',
            'Persuasive',
            'Empathetic',
          ], strengths),
          const SizedBox(height: 12),
          _chips('Strongest skills', const [
            'Writing',
            'Drawing',
            'Speaking',
            'Programming',
            'Leadership',
            'Teamwork',
            'Research',
            'Critical Thinking',
          ], skills),
          const SizedBox(height: 12),
          _radios(
            'How do you like to solve problems?',
            const [
              'By analyzing data',
              'By discussing with others',
              'By trying ideas',
              'By following instructions',
            ],
            problemSolving,
            (v) => setState(() => problemSolving = v),
          ),
          const SizedBox(height: 12),
          _radios(
            'Comfort with technology and computers?',
            const ['Yes', 'No', 'A little'],
            techComfort,
            (v) => setState(() => techComfort = v),
          ),
          const SizedBox(height: 12),
          _radios(
            'Enjoy working with numbers and logic?',
            const ['Yes', 'No', 'Sometimes'],
            numbersLogic,
            (v) => setState(() => numbersLogic = v),
          ),
          const SizedBox(height: 12),
          _radios(
            'Prefer creative tasks?',
            const ['Yes', 'No', 'Sometimes'],
            creativePreference,
            (v) => setState(() => creativePreference = v),
          ),
          const SizedBox(height: 80),
        ],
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
