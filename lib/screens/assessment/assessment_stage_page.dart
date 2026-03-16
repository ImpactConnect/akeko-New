import 'package:flutter/material.dart';
import '../../services/career_assessment_service.dart';
import '../../routes/app_routes.dart';
import 'package:firebase_auth/firebase_auth.dart';

/// Life Stage Selection Screen
/// This is the first step after the Intro page.
/// The user selects their current life stage, which determines
/// which assessment flow they will follow.
class AssessmentStagePage extends StatefulWidget {
  final String assessmentId;
  const AssessmentStagePage({super.key, required this.assessmentId});

  @override
  State<AssessmentStagePage> createState() => _AssessmentStagePageState();
}

class _AssessmentStagePageState extends State<AssessmentStagePage> {
  String? _selectedStage;
  String? _initialStage; // Track initial stage to detect changes
  bool _saving = false;

  static const _stages = [
    _StageOption(
      id: 'secondary',
      title: 'Discover Your Ideal Career Path',
      subtitle: 'Map your future based on your academic potential',
      icon: Icons.school_outlined,
      color: Colors.blue,
    ),
    _StageOption(
      id: 'tertiary',
      title: 'Find Your Specialization',
      subtitle: 'Discover the perfect niche within your course of study',
      icon: Icons.account_balance_outlined,
      color: Colors.purple,
    ),
    // TODO: Re-enable the Professional Career Switch assessment when the expanded logic is ready
    // _StageOption(
    //   id: 'professional',
    //   title: 'Plan Your Career Switch',
    //   subtitle: 'Transition into a new field tailored to your skills',
    //   icon: Icons.work_outline,
    //   color: Colors.teal,
    // ),
  ];

  @override
  void initState() {
    super.initState();
    _loadSaved();
  }

  Future<void> _loadSaved() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return;
    try {
      final data = await CareerAssessmentService().getAssessment(
        uid: uid,
        assessmentId: widget.assessmentId,
      );
      if (!mounted || data == null) return;
      setState(() {
        _selectedStage = data['life_stage'] as String?;
        _initialStage = _selectedStage;
      });
    } catch (_) {}
  }

  Future<void> _next() async {
    if (_selectedStage == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please select your current stage')),
      );
      return;
    }

    setState(() => _saving = true);

    final uid = FirebaseAuth.instance.currentUser!.uid;
    try {
      // If stage changed, reset the assessment data to prevent mixing fields
      if (_initialStage != null && _selectedStage != _initialStage) {
        await CareerAssessmentService().resetAssessment(
          uid: uid,
          assessmentId: widget.assessmentId,
          data: {'life_stage': _selectedStage, 'uid': uid},
        );
      } else {
        await CareerAssessmentService()
            .saveSection(
              uid: uid,
              assessmentId: widget.assessmentId,
              data: {'life_stage': _selectedStage},
            )
            .timeout(const Duration(seconds: 3));
      }
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Saved locally; will sync when online.'),
          ),
        );
      }
    }

    if (!mounted) return;
    setState(() => _saving = false);

    // Route to the appropriate assessment flow based on stage
    switch (_selectedStage) {
      case 'secondary':
        Navigator.pushNamed(
          context,
          AppRoutes.careerAssessmentBasic,
          arguments: {'assessmentId': widget.assessmentId},
        );
        break;
      case 'tertiary':
        Navigator.pushNamed(
          context,
          AppRoutes.careerAssessmentTertiary,
          arguments: {'assessmentId': widget.assessmentId},
        );
        break;
      case 'professional':
        Navigator.pushNamed(
          context,
          AppRoutes.careerAssessmentProfessional,
          arguments: {'assessmentId': widget.assessmentId},
        );
        break;
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    return Scaffold(
      backgroundColor: isDark
          ? const Color(0xFF0D0D15)
          : const Color(0xFFF8F9FC),
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        title: const Text('Your Stage'),
        centerTitle: true,
      ),
      body: Column(
        children: [
          // Header
          Container(
            margin: const EdgeInsets.fromLTRB(16, 8, 16, 24),
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              gradient: LinearGradient(
                colors: [Colors.indigo.shade700, Colors.blue.shade500],
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
              ),
              borderRadius: BorderRadius.circular(20),
              boxShadow: [
                BoxShadow(
                  color: Colors.indigo.withAlpha(60),
                  blurRadius: 16,
                  offset: const Offset(0, 8),
                ),
              ],
            ),
            child: Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: Colors.white.withAlpha(30),
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: const Icon(
                    Icons.route_outlined,
                    color: Colors.white,
                    size: 28,
                  ),
                ),
                const SizedBox(width: 16),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'Where are you right now?',
                        style: TextStyle(
                          color: Colors.white,
                          fontSize: 18,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        'Your stage determines the questions we ask and the advice AI gives you',
                        style: TextStyle(
                          color: Colors.white.withAlpha(200),
                          fontSize: 13,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),

          // Stage Cards
          Expanded(
            child: ListView.separated(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              itemCount: _stages.length,
              separatorBuilder: (_, __) => const SizedBox(height: 12),
              itemBuilder: (context, i) {
                final stage = _stages[i];
                final isSelected = _selectedStage == stage.id;

                return AnimatedContainer(
                  duration: const Duration(milliseconds: 250),
                  curve: Curves.easeInOut,
                  decoration: BoxDecoration(
                    color: isSelected
                        ? stage.color.withAlpha(isDark ? 40 : 20)
                        : isDark
                        ? const Color(0xFF1A1A2E)
                        : Colors.white,
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(
                      color: isSelected ? stage.color : Colors.transparent,
                      width: 2,
                    ),
                    boxShadow: isSelected
                        ? [
                            BoxShadow(
                              color: stage.color.withAlpha(40),
                              blurRadius: 12,
                              offset: const Offset(0, 4),
                            ),
                          ]
                        : [
                            BoxShadow(
                              color: Colors.black.withAlpha(isDark ? 20 : 8),
                              blurRadius: 8,
                              offset: const Offset(0, 2),
                            ),
                          ],
                  ),
                  child: Material(
                    color: Colors.transparent,
                    child: InkWell(
                      borderRadius: BorderRadius.circular(16),
                      onTap: () => setState(() => _selectedStage = stage.id),
                      child: Padding(
                        padding: const EdgeInsets.all(20),
                        child: Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.all(14),
                              decoration: BoxDecoration(
                                color: stage.color.withAlpha(isDark ? 50 : 25),
                                borderRadius: BorderRadius.circular(14),
                              ),
                              child: Icon(
                                stage.icon,
                                color: stage.color,
                                size: 28,
                              ),
                            ),
                            const SizedBox(width: 16),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    stage.title,
                                    style: TextStyle(
                                      fontWeight: FontWeight.bold,
                                      fontSize: 16,
                                      color: isSelected ? stage.color : null,
                                    ),
                                  ),
                                  const SizedBox(height: 4),
                                  Text(
                                    stage.subtitle,
                                    style: TextStyle(
                                      fontSize: 13,
                                      color: isDark
                                          ? Colors.grey[400]
                                          : Colors.grey[600],
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            AnimatedSwitcher(
                              duration: const Duration(milliseconds: 200),
                              child: isSelected
                                  ? Icon(
                                      Icons.check_circle,
                                      color: stage.color,
                                      size: 28,
                                      key: const ValueKey('check'),
                                    )
                                  : Icon(
                                      Icons.radio_button_unchecked,
                                      color: Colors.grey[400],
                                      size: 28,
                                      key: const ValueKey('uncheck'),
                                    ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                );
              },
            ),
          ),

          // Bottom Button
          Container(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
            decoration: BoxDecoration(
              color: isDark ? const Color(0xFF1A1A2E) : Colors.white,
              borderRadius: const BorderRadius.vertical(
                top: Radius.circular(20),
              ),
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withAlpha(isDark ? 30 : 10),
                  blurRadius: 10,
                  offset: const Offset(0, -4),
                ),
              ],
            ),
            child: SafeArea(
              top: false,
              child: SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  onPressed: _saving ? null : _next,
                  style: ElevatedButton.styleFrom(
                    padding: const EdgeInsets.symmetric(vertical: 16),
                    backgroundColor: _selectedStage != null
                        ? Colors.indigo
                        : Colors.grey,
                    foregroundColor: Colors.white,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(14),
                    ),
                    elevation: _selectedStage != null ? 2 : 0,
                  ),
                  child: _saving
                      ? const SizedBox(
                          height: 20,
                          width: 20,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            valueColor: AlwaysStoppedAnimation<Color>(
                              Colors.white,
                            ),
                          ),
                        )
                      : const Text(
                          'Continue',
                          style: TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _StageOption {
  final String id;
  final String title;
  final String subtitle;
  final IconData icon;
  final Color color;

  const _StageOption({
    required this.id,
    required this.title,
    required this.subtitle,
    required this.icon,
    required this.color,
  });
}
