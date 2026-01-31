import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import '../../services/career_assessment_service.dart';
import '../../routes/app_routes.dart';
import '../../widgets/common/toolkits_sheet.dart';

class AssessmentPersonalityPage extends StatefulWidget {
  final String assessmentId;
  const AssessmentPersonalityPage({super.key, required this.assessmentId});

  @override
  State<AssessmentPersonalityPage> createState() =>
      _AssessmentPersonalityPageState();
}

class _AssessmentPersonalityPageState extends State<AssessmentPersonalityPage> {
  String? approachNewProject;
  String? groupRole;
  String? workMode;
  String? pressureHandling;
  String? goalSetting;
  String? motivation;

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
        approachNewProject = data['approach_new_project'] as String?;
        groupRole = data['group_role'] as String?;
        workMode = data['work_mode'] as String?;
        pressureHandling = data['pressure_handling'] as String?;
        goalSetting = data['goal_setting'] as String?;
        motivation = data['motivation'] as String?;
      });
    } catch (_) {}
  }

  Future<void> _save() async {
    final uid = FirebaseAuth.instance.currentUser!.uid;
    await CareerAssessmentService().saveSection(
      uid: uid,
      assessmentId: widget.assessmentId,
      data: {
        'approach_new_project': approachNewProject,
        'group_role': groupRole,
        'work_mode': workMode,
        'pressure_handling': pressureHandling,
        'goal_setting': goalSetting,
        'motivation': motivation,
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
        AppRoutes.careerAssessmentAspirations,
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
        AppRoutes.careerAssessmentInterests,
        arguments: {'assessmentId': widget.assessmentId},
      );
    }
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
          'Section D — Personality & Work Style',
          softWrap: true,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
        ),
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          _ProgressHeader(
            label: 'Section D — Personality & Work Style',
            completedSections: 3,
            totalSections: 6,
          ),
          const SizedBox(height: 12),
          _radios(
            'When faced with a new project, you…',
            const [
              'Plan first',
              'Start immediately',
              'Wait for others',
              'Research first',
            ],
            approachNewProject,
            (v) => setState(() => approachNewProject = v),
          ),
          const SizedBox(height: 12),
          _radios(
            'In a group project, what’s your usual role?',
            const ['Leader', 'Planner', 'Helper', 'Presenter', 'Researcher'],
            groupRole,
            (v) => setState(() => groupRole = v),
          ),
          const SizedBox(height: 12),
          _radios(
            'Prefer working alone or with others?',
            const ['Alone', 'In a team', 'Depends'],
            workMode,
            (v) => setState(() => workMode = v),
          ),
          const SizedBox(height: 12),
          _radios(
            'How do you handle pressure or deadlines?',
            const [
              'Stay calm',
              'Get anxious',
              'Seek help',
              'Work best under pressure',
            ],
            pressureHandling,
            (v) => setState(() => pressureHandling = v),
          ),
          const SizedBox(height: 12),
          _radios(
            'How often do you set personal goals?',
            const ['Always', 'Sometimes', 'Rarely'],
            goalSetting,
            (v) => setState(() => goalSetting = v),
          ),
          const SizedBox(height: 12),
          _radios(
            'Biggest motivation to succeed?',
            const ['Family', 'Money', 'Passion', 'Impact', 'Recognition'],
            motivation,
            (v) => setState(() => motivation = v),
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
