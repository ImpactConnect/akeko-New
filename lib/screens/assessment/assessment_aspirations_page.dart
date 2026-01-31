import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import '../../services/career_assessment_service.dart';
import '../../routes/app_routes.dart';
import '../../widgets/common/toolkits_sheet.dart';

class AssessmentAspirationsPage extends StatefulWidget {
  final String assessmentId;
  const AssessmentAspirationsPage({super.key, required this.assessmentId});

  @override
  State<AssessmentAspirationsPage> createState() =>
      _AssessmentAspirationsPageState();
}

class _AssessmentAspirationsPageState extends State<AssessmentAspirationsPage> {
  final admiredFields = <String>{};
  final _dreamJobCtrl = TextEditingController();
  final _impactCtrl = TextEditingController();
  String? higherEduAbroad;
  String? entrepreneurship;

  @override
  void dispose() {
    _dreamJobCtrl.dispose();
    _impactCtrl.dispose();
    super.dispose();
  }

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
        _dreamJobCtrl.text = (data['dream_job'] as String?) ?? '';
        _impactCtrl.text = (data['impact'] as String?) ?? '';
        admiredFields
          ..clear()
          ..addAll(
            ((data['admired_fields'] as List?)?.cast<String>()) ?? const [],
          );
        higherEduAbroad = data['higher_education_abroad'] as String?;
        entrepreneurship = data['entrepreneurship_interest'] as String?;
      });
    } catch (_) {}
  }

  Future<void> _save() async {
    final uid = FirebaseAuth.instance.currentUser!.uid;
    await CareerAssessmentService().saveSection(
      uid: uid,
      assessmentId: widget.assessmentId,
      data: {
        'dream_job': _dreamJobCtrl.text.trim(),
        'impact': _impactCtrl.text.trim(),
        'admired_fields': admiredFields.toList(),
        'higher_education_abroad': higherEduAbroad,
        'entrepreneurship_interest': entrepreneurship,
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
        AppRoutes.careerAssessmentSelfReflection,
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
        AppRoutes.careerAssessmentPersonality,
        arguments: {'assessmentId': widget.assessmentId},
      );
    }
  }

  Widget _chips(String title, List<String> options, Set<String> target) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(title, style: const TextStyle(fontWeight: FontWeight.bold)),
        Wrap(
          spacing: 8,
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
    );
  }

  Widget _radios(
    String title,
    List<String> options,
    String? value,
    void Function(String?) onChanged,
  ) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(title, style: const TextStyle(fontWeight: FontWeight.bold)),
        ...options.map(
          (o) => RadioListTile<String>(
            value: o,
            groupValue: value,
            title: Text(o),
            onChanged: onChanged,
          ),
        ),
      ],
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
          'Section E — Future Aspirations',
          softWrap: true,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
        ),
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          _ProgressHeader(
            label: 'Section E — Future Aspirations',
            completedSections: 4,
            totalSections: 6,
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _dreamJobCtrl,
            decoration: const InputDecoration(labelText: 'Dream job'),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _impactCtrl,
            decoration: const InputDecoration(
              labelText: 'Impact you want to make',
            ),
            minLines: 2,
            maxLines: 4,
          ),
          const SizedBox(height: 12),
          _chips('Career fields you admire', const [
            'Technology',
            'Medicine',
            'Business',
            'Law',
            'Design',
            'Education',
            'Media',
            'Agriculture',
            'Science',
            'Engineering',
          ], admiredFields),
          const SizedBox(height: 12),
          _radios(
            'Plan to pursue higher education abroad?',
            const ['Yes', 'No', 'Not sure'],
            higherEduAbroad,
            (v) => setState(() => higherEduAbroad = v),
          ),
          const SizedBox(height: 12),
          _radios(
            'Career to involve entrepreneurship?',
            const ['Yes', 'No', 'Maybe'],
            entrepreneurship,
            (v) => setState(() => entrepreneurship = v),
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
