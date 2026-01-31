import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import '../../services/career_assessment_service.dart';
import '../../routes/app_routes.dart';
import '../../widgets/common/toolkits_sheet.dart';

class AssessmentSelfReflectionPage extends StatefulWidget {
  final String assessmentId;
  const AssessmentSelfReflectionPage({super.key, required this.assessmentId});

  @override
  State<AssessmentSelfReflectionPage> createState() =>
      _AssessmentSelfReflectionPageState();
}

class _AssessmentSelfReflectionPageState
    extends State<AssessmentSelfReflectionPage> {
  double creativity = 5;
  double leadership = 5;
  double communication = 5;
  double problemSolving = 5;
  String? confidence;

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
      final ratings = Map<String, dynamic>.from(
        (data['ratings'] as Map?) ?? const {},
      );
      setState(() {
        creativity = ((ratings['creativity'] as num?) ?? 5).toDouble();
        leadership = ((ratings['leadership'] as num?) ?? 5).toDouble();
        communication = ((ratings['communication'] as num?) ?? 5).toDouble();
        problemSolving = ((ratings['problem_solving'] as num?) ?? 5).toDouble();
        confidence = data['confidence_level'] as String?;
      });
    } catch (_) {}
  }

  Future<void> _save() async {
    final uid = FirebaseAuth.instance.currentUser!.uid;
    await CareerAssessmentService().saveSection(
      uid: uid,
      assessmentId: widget.assessmentId,
      data: {
        'ratings': {
          'creativity': creativity.round(),
          'leadership': leadership.round(),
          'communication': communication.round(),
          'problem_solving': problemSolving.round(),
        },
        'confidence_level': confidence,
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
        AppRoutes.careerAssessmentReview,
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
        AppRoutes.careerAssessmentAspirations,
        arguments: {'assessmentId': widget.assessmentId},
      );
    }
  }

  Widget _slider(String title, double value, void Function(double) onChanged) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(title),
        Slider(
          value: value,
          min: 1,
          max: 10,
          divisions: 9,
          label: value.round().toString(),
          onChanged: onChanged,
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
          'Section F — Self-Reflection & Rating',
          softWrap: true,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
        ),
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          _ProgressHeader(
            label: 'Section F — Self-Reflection & Rating',
            completedSections: 5,
            totalSections: 6,
          ),
          const SizedBox(height: 12),
          _slider(
            'Creativity level (1–10)',
            creativity,
            (v) => setState(() => creativity = v),
          ),
          _slider(
            'Leadership ability (1–10)',
            leadership,
            (v) => setState(() => leadership = v),
          ),
          _slider(
            'Communication skills (1–10)',
            communication,
            (v) => setState(() => communication = v),
          ),
          _slider(
            'Problem-solving ability (1–10)',
            problemSolving,
            (v) => setState(() => problemSolving = v),
          ),
          const SizedBox(height: 12),
          const Text('Confidence about career direction'),
          ...['Very Confident', 'Unsure', 'Totally Lost'].map(
            (o) => RadioListTile<String>(
              value: o,
              groupValue: confidence,
              title: Text(o),
              onChanged: (v) => setState(() => confidence = v),
            ),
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
