import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import '../../models/syllabus/syllabus.dart';
import '../../models/syllabus/syllabus_module.dart';
import '../../models/syllabus/syllabus_topic.dart';
import '../../models/syllabus/syllabus_config.dart';
import '../../routes/app_routes.dart';
import '../../services/syllabus_service.dart';
import '../../services/exam_ai_service.dart';
import '../../services/exam_prep_service.dart';
import '../../theme/app_colors.dart';
import '../../screens/tutoring/voice_tutor_page.dart';
import '../../screens/syllabus/syllabus_topic_tutor_screen.dart';

class TopicActionBottomSheet extends StatefulWidget {
  final Syllabus syllabus;
  final SyllabusModule module;
  final SyllabusTopic topic;
  final SyllabusConfig config;
  final Function(TopicStatus newStatus, int? score)? onTopicUpdated;

  const TopicActionBottomSheet({
    super.key,
    required this.syllabus,
    required this.module,
    required this.topic,
    required this.config,
    this.onTopicUpdated,
  });

  static Future<void> show({
    required BuildContext context,
    required Syllabus syllabus,
    required SyllabusModule module,
    required SyllabusTopic topic,
    required SyllabusConfig config,
    Function(TopicStatus newStatus, int? score)? onTopicUpdated,
  }) {
    return showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => TopicActionBottomSheet(
        syllabus: syllabus,
        module: module,
        topic: topic,
        config: config,
        onTopicUpdated: onTopicUpdated,
      ),
    );
  }

  @override
  State<TopicActionBottomSheet> createState() => _TopicActionBottomSheetState();
}

class _TopicActionBottomSheetState extends State<TopicActionBottomSheet> {
  final SyllabusService _syllabusService = SyllabusService();
  bool _isUpdating = false;

  String get _sessionId =>
      'syllabus_${widget.syllabus.id}_${widget.topic.id}'.replaceAll(RegExp(r'[^a-zA-Z0-9_]'), '_');

  Future<void> _launchAITutorChat() async {
    // If topic is ready, mark it as inProgress
    if (widget.topic.isReady) {
      setState(() => _isUpdating = true);
      await _syllabusService.updateTopicStatus(
        userId: widget.syllabus.userId,
        syllabusId: widget.syllabus.id,
        topicId: widget.topic.id,
        newStatus: TopicStatus.inProgress,
      );
      widget.onTopicUpdated?.call(TopicStatus.inProgress, null);
    }

    // Pre-seed session document in Firestore so generateTutorResponse recognizes syllabus context
    try {
      await FirebaseFirestore.instance
          .collection('users')
          .doc(widget.syllabus.userId)
          .collection('tutor_sessions')
          .doc(_sessionId)
          .set({
        'subject': widget.syllabus.subject,
        'level': widget.syllabus.level,
        'topic': widget.topic.title,
        'exam': widget.syllabus.examType,
        'module': widget.module.title,
        'objectives': widget.topic.objectives,
        'source': 'syllabus',
        'syllabus_id': widget.syllabus.id,
        'topic_id': widget.topic.id,
        'mode': 'syllabus_study',
        'last_updated': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));
    } catch (e) {
      debugPrint('[TopicActionBottomSheet] Failed to pre-seed session: $e');
    }

    if (!mounted) return;
    Navigator.pop(context); // Close bottom sheet

    // Navigate directly to Curriculum-Grounded Syllabus Topic Tutor (Phase A–C)
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => SyllabusTopicTutorScreen(
          syllabus: widget.syllabus,
          module: widget.module,
          topic: widget.topic,
          initialAction: 'teach',
        ),
      ),
    );
  }

  void _launchPrerequisiteRescue() {
    Navigator.pop(context);
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => SyllabusTopicTutorScreen(
          syllabus: widget.syllabus,
          module: widget.module,
          topic: widget.topic,
          initialAction: 'prerequisite_rescue',
        ),
      ),
    );
  }

  void _launchHybridMasteryQuiz() {
    Navigator.pop(context);
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => SyllabusTopicTutorScreen(
          syllabus: widget.syllabus,
          module: widget.module,
          topic: widget.topic,
          initialAction: 'quiz',
        ),
      ),
    );
  }

  Future<void> _launchVoiceTutor() async {
    if (widget.topic.isReady) {
      setState(() => _isUpdating = true);
      await _syllabusService.updateTopicStatus(
        userId: widget.syllabus.userId,
        syllabusId: widget.syllabus.id,
        topicId: widget.topic.id,
        newStatus: TopicStatus.inProgress,
      );
      widget.onTopicUpdated?.call(TopicStatus.inProgress, null);
    }

    // Pre-seed session document in Firestore
    try {
      await FirebaseFirestore.instance
          .collection('users')
          .doc(widget.syllabus.userId)
          .collection('tutor_sessions')
          .doc(_sessionId)
          .set({
        'subject': widget.syllabus.subject,
        'level': widget.syllabus.level,
        'topic': widget.topic.title,
        'exam': widget.syllabus.examType,
        'module': widget.module.title,
        'objectives': widget.topic.objectives,
        'source': 'syllabus',
        'syllabus_id': widget.syllabus.id,
        'topic_id': widget.topic.id,
        'mode': 'syllabus_voice',
        'last_updated': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));
    } catch (_) {}

    if (!mounted) return;
    Navigator.pop(context);

    final summary = 'Syllabus Topic: "${widget.topic.title}" from Module "${widget.module.title}" for ${widget.syllabus.examType} (${widget.syllabus.level}). Learning Objectives: ${widget.topic.objectives.join("; ")}.';

    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => VoiceTutorPage(
          sessionId: _sessionId,
          subject: widget.syllabus.subject,
          level: widget.syllabus.level,
          topic: widget.topic.title,
          chatSummary: summary,
        ),
      ),
    );
  }

  Future<void> _launchTopicMock() async {
    setState(() => _isUpdating = true);

    // Show loading modal
    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => const AlertDialog(
        content: Padding(
          padding: EdgeInsets.symmetric(vertical: 16),
          child: Row(
            children: [
              CircularProgressIndicator(),
              SizedBox(width: 20),
              Expanded(
                child: Text('Generating topic mock questions with AI...'),
              ),
            ],
          ),
        ),
      ),
    );

    List<Map<String, dynamic>> questions = [];
    String? examSessionId;

    try {
      final examAi = ExamAIService();
      final examPrep = ExamPrepService();

      final qResult = await examAi.generateFocusQuestions(
        course: '${widget.syllabus.examType} - ${widget.syllabus.subject}',
        topics: '${widget.topic.title}. Learning Objectives: ${widget.topic.objectives.join(", ")}',
        questionCount: widget.config.defaultMockQuestionsCount,
        questionType: 'MCQ',
      );

      final qList = qResult['questions'] as List?;
      if (qList != null && qList.isNotEmpty) {
        questions = qList.map((e) => Map<String, dynamic>.from(e as Map)).toList();
      }

      // If AI question generation returned empty, fallback to fetchExamQuestions
      if (questions.isEmpty) {
        final fallback = await examPrep.fetchExamQuestions(
          examType: widget.syllabus.examType,
          subject: widget.syllabus.subject,
          limit: widget.config.defaultMockQuestionsCount,
        );
        final fbList = fallback['questions'] as List?;
        if (fbList != null && fbList.isNotEmpty) {
          questions = fbList.map((e) => Map<String, dynamic>.from(e as Map)).toList();
        }
      }

      if (questions.isNotEmpty) {
        examSessionId = await examPrep.startSession(
          uid: widget.syllabus.userId,
          exam: widget.syllabus.examType,
          subject: '${widget.syllabus.subject} — ${widget.topic.title}',
          questionCount: questions.length,
          mode: 'Practice',
        );
        await examPrep.saveSessionData(
          sessionId: examSessionId,
          uid: widget.syllabus.userId,
          focusAreas: [widget.topic.title],
          questions: questions,
          extra: {
            'syllabus_id': widget.syllabus.id,
            'topic_id': widget.topic.id,
            'source': 'syllabus',
          },
        );
      }
    } catch (e) {
      debugPrint('[TopicMock] Question generation error: $e');
    }

    if (!mounted) return;
    Navigator.pop(context); // Dismiss loading dialog
    setState(() => _isUpdating = false);

    if (questions.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Unable to prepare quiz questions right now. Please check your connection.'),
          behavior: SnackBarBehavior.floating,
        ),
      );
      return;
    }

    Navigator.pop(context); // Close bottom sheet

    // Launch the mock exam session using AppRoutes.examPrepQuestion
    final result = await Navigator.pushNamed(
      context,
      AppRoutes.examPrepQuestion,
      arguments: {
        'exam': widget.syllabus.examType,
        'subject': widget.syllabus.subject,
        'mode': 'Exam',
        'durationMinutes': questions.length.clamp(10, 45),
        'questionCount': questions.length,
        'questionType': 'MCQ',
        'questions': questions,
        'sessionId': examSessionId,
        'syllabusId': widget.syllabus.id,
        'topicId': widget.topic.id,
        'topic': widget.topic.title,
        'topicObjectives': widget.topic.objectives,
        'passMarkPercentage': widget.config.passMarkPercentage,
      },
    );

    // If result contains score percentage
    if (result is Map && result['scorePercentage'] is num) {
      final score = (result['scorePercentage'] as num).toInt();
      final passed = result['passed'] == true || score >= widget.config.passMarkPercentage;
      final newStatus = passed ? TopicStatus.mastered : TopicStatus.needsRevision;

      await _syllabusService.updateTopicStatus(
        userId: widget.syllabus.userId,
        syllabusId: widget.syllabus.id,
        topicId: widget.topic.id,
        newStatus: newStatus,
        mockScore: score,
      );
      widget.onTopicUpdated?.call(newStatus, score);
    }
  }

  void _showQuickNotesDialog() {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Row(
          children: [
            const Icon(Icons.menu_book_rounded, color: AppColors.primaryBlue, size: 22),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                widget.topic.title,
                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
              ),
            ),
          ],
        ),
        content: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              if (widget.topic.isHighYield && widget.topic.highYieldNote != null) ...[
                Container(
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: Color(0xFF005A9C).withAlpha(25),
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(color: Color(0xFF005A9C)),
                  ),
                  child: Row(
                    children: [
                      const Text('🔥 ', style: TextStyle(fontSize: 14)),
                      Expanded(
                        child: Text(
                          widget.topic.highYieldNote!,
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                            color: Colors.deepOrange,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 14),
              ],
              const Text(
                'Key Examination Objectives:',
                style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
              ),
              const SizedBox(height: 8),
              ...widget.topic.objectives.map((obj) => Padding(
                    padding: const EdgeInsets.only(bottom: 6),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text('• ', style: TextStyle(color: AppColors.primaryBlue, fontSize: 14)),
                        Expanded(
                          child: Text(obj, style: const TextStyle(fontSize: 12, height: 1.35)),
                        ),
                      ],
                    ),
                  )),
              const SizedBox(height: 12),
              const Text(
                'Pro-Tip: Use "Study with AI Tutor" to generate detailed notes, sample calculations, and past exam tips on demand.',
                style: TextStyle(fontSize: 12, fontStyle: FontStyle.italic, color: Color(0xFF64748B)),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Close')),
          ElevatedButton(
            onPressed: () {
              Navigator.pop(ctx);
              _launchAITutorChat();
            },
            child: const Text('Ask AI Tutor'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    return Container(
      decoration: BoxDecoration(
        color: isDark ? AppColors.darkSurface : Colors.white,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
        boxShadow: const [
          BoxShadow(color: Color(0x20000000), blurRadius: 16, offset: Offset(0, -4)),
        ],
      ),
      padding: EdgeInsets.fromLTRB(20, 12, 20, MediaQuery.of(context).viewInsets.bottom + 24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Drag handle
          Center(
            child: Container(
              width: 36,
              height: 4,
              decoration: BoxDecoration(
                color: isDark ? const Color(0xFF475569) : const Color(0xFFCBD5E1),
                borderRadius: BorderRadius.circular(2),
              ),
            ),
          ),
          const SizedBox(height: 16),

          // Header Row
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      widget.module.title.toUpperCase(),
                      style: const TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.bold,
                        color: AppColors.primaryBlue,
                        letterSpacing: 0.5,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      widget.topic.title,
                      style: TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.bold,
                        color: isDark ? Colors.white : const Color(0xFF1E293B),
                      ),
                    ),
                  ],
                ),
              ),
              _buildStatusPill(isDark),
            ],
          ),
          const SizedBox(height: 14),

          // High Yield Alert if applicable
          if (widget.topic.isHighYield)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              margin: const EdgeInsets.only(bottom: 12),
              decoration: BoxDecoration(
                color: Color(0xFF005A9C).withAlpha(20),
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: Color(0xFF005A9C)),
              ),
              child: Row(
                children: [
                  const Text('🔥 ', style: TextStyle(fontSize: 14)),
                  Expanded(
                    child: Text(
                      widget.topic.highYieldNote ?? 'High-Yield Topic: Frequently tested in official exams.',
                      style: const TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: Colors.deepOrange,
                      ),
                    ),
                  ),
                ],
              ),
            ),

          // Objectives Box
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: isDark ? const Color(0xFF1E293B) : const Color(0xFFF8FAFC),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: isDark ? const Color(0xFF334155) : const Color(0xFFE2E8F0)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const Text(
                      'Learning Objectives',
                      style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold),
                    ),
                    Text(
                      '~${widget.topic.estimatedHours} hrs study',
                      style: TextStyle(
                        fontSize: 12,
                        color: isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                ...widget.topic.objectives.map((obj) => Padding(
                      padding: const EdgeInsets.only(bottom: 4),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text('• ', style: TextStyle(color: AppColors.primaryBlue, fontSize: 13)),
                          Expanded(
                            child: Text(
                              obj,
                              style: TextStyle(
                                fontSize: 12,
                                color: isDark ? const Color(0xFFCBD5E1) : const Color(0xFF334155),
                              ),
                            ),
                          ),
                        ],
                      ),
                    )),
              ],
            ),
          ),
          const SizedBox(height: 20),

          // Actions Buttons Grid/Column
          // 1. Study with AI Tutor
          SizedBox(
            width: double.infinity,
            height: 48,
            child: ElevatedButton.icon(
              onPressed: _isUpdating ? null : _launchAITutorChat,
              icon: const Icon(Icons.psychology_rounded, color: Colors.white, size: 20),
              label: const Text(
                'Study with AI Tutor',
                style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 14),
              ),
              style: ElevatedButton.styleFrom(
                backgroundColor: AppColors.primaryBlue,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
              ),
            ),
          ),
          const SizedBox(height: 10),

          // 1b. Prerequisite Rescue Bridge
          if (widget.topic.subtopics.isNotEmpty) ...[
            const SizedBox(height: 6),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: widget.topic.subtopics
                  .take(8)
                  .map(
                    (s) => Chip(
                      visualDensity: VisualDensity.compact,
                      label: Text(s, style: const TextStyle(fontSize: 11.5)),
                    ),
                  )
                  .toList(),
            ),
            const SizedBox(height: 8),
          ],
          if (widget.topic.examFocusNotes.isNotEmpty) ...[
            Container(
              width: double.infinity,
              margin: const EdgeInsets.only(bottom: 10),
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: AppColors.primaryBlue.withValues(alpha: 0.08),
                borderRadius: BorderRadius.circular(10),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Exam Focus Notes',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                      color: AppColors.primaryBlue,
                    ),
                  ),
                  const SizedBox(height: 4),
                  for (final n in widget.topic.examFocusNotes.take(3))
                    Text('• $n', style: const TextStyle(fontSize: 12)),
                ],
              ),
            ),
          ],
          SizedBox(
            width: double.infinity,
            height: 44,
            child: OutlinedButton.icon(
              onPressed: _isUpdating ? null : _launchPrerequisiteRescue,
              icon: Icon(Icons.auto_fix_high_rounded, color: Color(0xFF005A9C), size: 18),
              label: Text(
                'Prerequisite Rescue (Refresh Basics)',
                style: TextStyle(color: Color(0xFF005A9C), fontWeight: FontWeight.bold, fontSize: 13),
              ),
              style: OutlinedButton.styleFrom(
                side: BorderSide(color: Color(0xFF005A9C)),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
              ),
            ),
          ),
          const SizedBox(height: 10),

          // 2. Voice Tutor & Quick Notes
          Row(
            children: [
              if (widget.config.enableVoiceTutorShortcut)
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: _isUpdating ? null : _launchVoiceTutor,
                    icon: const Icon(Icons.mic_rounded, size: 18),
                    label: const Text('Voice Session'),
                    style: OutlinedButton.styleFrom(
                      padding: const EdgeInsets.symmetric(vertical: 12),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                    ),
                  ),
                ),
              if (widget.config.enableVoiceTutorShortcut) const SizedBox(width: 10),
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: _showQuickNotesDialog,
                  icon: const Icon(Icons.menu_book_rounded, size: 18),
                  label: const Text('Quick Notes'),
                  style: OutlinedButton.styleFrom(
                    padding: const EdgeInsets.symmetric(vertical: 12),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),

          // 3. Take Hybrid Mastery Quiz (Real Past Questions + AI)
          SizedBox(
            width: double.infinity,
            height: 46,
            child: ElevatedButton.icon(
              onPressed: _isUpdating ? null : _launchHybridMasteryQuiz,
              icon: const Icon(Icons.assignment_turned_in_rounded, size: 18),
              label: Text(
                widget.topic.isMastered ? 'Retake Mastery Quiz (5 Qs)' : 'Take Mastery Quiz (5 Qs)',
                style: const TextStyle(fontWeight: FontWeight.bold),
              ),
              style: ElevatedButton.styleFrom(
                backgroundColor: widget.topic.isMastered
                    ? Colors.teal.shade700
                    : const Color(0xFF059669),
                foregroundColor: Colors.white,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
              ),
            ),
          ),
          const SizedBox(height: 4),
          Center(
            child: TextButton(
              onPressed: _isUpdating ? null : _launchTopicMock,
              child: const Text(
                'Or launch Full Timed CBT Mock',
                style: TextStyle(fontSize: 12),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildStatusPill(bool isDark) {
    Color bg;
    Color fg;
    String label;
    IconData icon;

    switch (widget.topic.status) {
      case TopicStatus.mastered:
        bg = Colors.green.withAlpha(30);
        fg = Colors.green.shade700;
        label = widget.topic.mockScore != null ? '${widget.topic.mockScore}% Mastered' : 'Mastered';
        icon = Icons.check_circle_rounded;
        break;
      case TopicStatus.needsRevision:
        bg = Color(0xFF005A9C).withAlpha(30);
        fg = Color(0xFF005A9C);
        label = 'Needs Revision';
        icon = Icons.refresh_rounded;
        break;
      case TopicStatus.inProgress:
        bg = AppColors.primaryBlue.withAlpha(30);
        fg = AppColors.primaryBlue;
        label = 'In Progress';
        icon = Icons.play_arrow_rounded;
        break;
      case TopicStatus.ready:
        bg = AppColors.primaryBlue.withAlpha(20);
        fg = AppColors.primaryBlue;
        label = 'Ready';
        icon = Icons.bolt_rounded;
        break;
      case TopicStatus.locked:
        bg = isDark ? const Color(0xFF334155) : const Color(0xFFE2E8F0);
        fg = const Color(0xFF64748B);
        label = 'Locked';
        icon = Icons.lock_outline_rounded;
        break;
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 14, color: fg),
          const SizedBox(width: 4),
          Text(
            label,
            style: TextStyle(color: fg, fontWeight: FontWeight.bold, fontSize: 12),
          ),
        ],
      ),
    );
  }
}
