import 'package:flutter/material.dart';
import '../../models/syllabus/syllabus.dart';
import '../../models/syllabus/syllabus_module.dart';
import '../../models/syllabus/syllabus_topic.dart';
import '../../routes/app_routes.dart';
import '../../services/syllabus_service.dart';
import '../../theme/app_colors.dart';

class SyllabusPreviewScreen extends StatefulWidget {
  final Syllabus initialSyllabus;

  const SyllabusPreviewScreen({
    super.key,
    required this.initialSyllabus,
  });

  @override
  State<SyllabusPreviewScreen> createState() => _SyllabusPreviewScreenState();
}

class _SyllabusPreviewScreenState extends State<SyllabusPreviewScreen> {
  final SyllabusService _syllabusService = SyllabusService();
  late Syllabus _syllabus;
  bool _isSaving = false;

  // Set of deselected topic IDs (topics student chooses to skip/exclude)
  final Set<String> _excludedTopicIds = {};

  @override
  void initState() {
    super.initState();
    _syllabus = widget.initialSyllabus;
  }

  // Count active included topics
  int get _selectedTopicsCount {
    int count = 0;
    for (final m in _syllabus.modules) {
      for (final t in m.topics) {
        if (!_excludedTopicIds.contains(t.id)) count++;
      }
    }
    return count;
  }

  // Total estimated hours of included topics
  int get _selectedEstimatedHours {
    int hours = 0;
    for (final m in _syllabus.modules) {
      for (final t in m.topics) {
        if (!_excludedTopicIds.contains(t.id)) {
          hours += t.estimatedHours;
        }
      }
    }
    return hours > 0 ? hours : _syllabus.estimatedTotalHours;
  }

  void _toggleTopicSelection(String topicId) {
    setState(() {
      if (_excludedTopicIds.contains(topicId)) {
        _excludedTopicIds.remove(topicId);
      } else {
        _excludedTopicIds.add(topicId);
      }
    });
  }

  Future<void> _startLearningJourney() async {
    setState(() => _isSaving = true);
    try {
      // Filter modules and topics according to user preferences
      List<SyllabusModule> prunedModules = [];
      bool firstTopicAssigned = false;

      for (final mod in _syllabus.modules) {
        final remainingTopics = mod.topics
            .where((t) => !_excludedTopicIds.contains(t.id))
            .map((t) {
              if (!firstTopicAssigned) {
                firstTopicAssigned = true;
                return t.copyWith(status: TopicStatus.ready);
              }
              return t.copyWith(status: TopicStatus.locked);
            })
            .toList();

        if (remainingTopics.isNotEmpty) {
          prunedModules.add(mod.copyWith(
            topics: remainingTopics,
            estimatedHours: remainingTopics.fold<int>(0, (sum, t) => sum + t.estimatedHours),
          ));
        }
      }

      int finalTotalTopics = 0;
      for (final m in prunedModules) {
        finalTotalTopics += m.totalTopics;
      }

      final finalSyllabus = _syllabus.copyWith(
        modules: prunedModules,
        totalTopics: finalTotalTopics,
        estimatedTotalHours: _selectedEstimatedHours,
        status: SyllabusStatus.active,
      );

      // Save to Firestore
      await _syllabusService.saveUserSyllabus(finalSyllabus);

      if (!mounted) return;

      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Syllabus created! Starting your learning journey...'),
          backgroundColor: Color(0xFF0A66C2),
          behavior: SnackBarBehavior.floating,
        ),
      );

      // Navigate to Roadmap Journey screen or pop back to landing
      Navigator.pushReplacementNamed(
        context,
        AppRoutes.syllabusJourney,
        arguments: finalSyllabus.id,
      );
    } catch (e) {
      debugPrint('[SyllabusPreview] Error saving syllabus: $e');
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to save syllabus: $e'), backgroundColor: Colors.red),
        );
      }
    } finally {
      if (mounted) {
        setState(() => _isSaving = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    return Scaffold(
      backgroundColor: isDark ? AppColors.darkSurface : const Color(0xFFF8FAFC),
      appBar: AppBar(
        elevation: 0,
        backgroundColor: isDark ? AppColors.darkSurface : Colors.white,
        title: const Text(
          'Curriculum Preview',
          style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
        ),
        actions: [
          TextButton(
            onPressed: _isSaving ? null : _startLearningJourney,
            child: const Text('Start Now', style: TextStyle(fontWeight: FontWeight.bold, color: AppColors.primaryBlue)),
          ),
        ],
      ),
      body: SafeArea(
        child: Column(
          children: [
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(18),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    _buildHeroHeaderCard(isDark),
                    const SizedBox(height: 18),
                    _buildOverviewCard(isDark),
                    const SizedBox(height: 22),
                    Row(
                      children: [
                        const Text(
                          'Modules & Topics',
                          style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
                        ),
                        const Spacer(),
                        Text(
                          'Uncheck topics you already know',
                          style: TextStyle(fontSize: 11, color: isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B)),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    ..._syllabus.modules.map((mod) => _buildModuleAccordion(mod, isDark)),
                  ],
                ),
              ),
            ),
            _buildBottomBar(isDark),
          ],
        ),
      ),
    );
  }

  Widget _buildHeroHeaderCard(bool isDark) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [Color(0xFF0A66C2), Color(0xFF004182)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(16),
        boxShadow: const [
          BoxShadow(color: Color(0x200A66C2), blurRadius: 10, offset: Offset(0, 4)),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(
                  color: Colors.white.withAlpha(50),
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Text(
                  _syllabus.examType.toUpperCase(),
                  style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 11),
                ),
              ),
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: Colors.white.withAlpha(35),
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Text(
                  _syllabus.level,
                  style: const TextStyle(color: Colors.white, fontSize: 11),
                ),
              ),
              const Spacer(),
              if (_syllabus.remainingDaysToExam != null)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: Colors.orange.withAlpha(200),
                    borderRadius: BorderRadius.circular(6),
                  ),
                  child: Text(
                    '${_syllabus.remainingDaysToExam} days left',
                    style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 11),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 14),
          Text(
            _syllabus.subject,
            style: const TextStyle(fontSize: 24, fontWeight: FontWeight.bold, color: Colors.white),
          ),
          const SizedBox(height: 14),
          Row(
            children: [
              _buildWhiteMetricBadge('${_syllabus.modules.length} Modules'),
              const SizedBox(width: 8),
              _buildWhiteMetricBadge('$_selectedTopicsCount Topics'),
              const SizedBox(width: 8),
              _buildWhiteMetricBadge('~$_selectedEstimatedHours Hours'),
              const SizedBox(width: 8),
              _buildWhiteMetricBadge('${_syllabus.highYieldTopicsCount} High-Yield 🔥'),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildWhiteMetricBadge(String label) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: Colors.white.withAlpha(35),
        borderRadius: BorderRadius.circular(6),
      ),
      child: Text(
        label,
        style: const TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.w600),
      ),
    );
  }

  Widget _buildOverviewCard(bool isDark) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF1E293B) : Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: isDark ? const Color(0xFF334155) : const Color(0xFFE2E8F0)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Icon(Icons.info_outline, size: 20, color: AppColors.primaryBlue),
          const SizedBox(width: 12),
          Expanded(
            child: Text(
              _syllabus.overview ??
                  'This roadmap is organized into logical progression modules with checkpoints to verify exam mastery.',
              style: TextStyle(
                fontSize: 13,
                height: 1.4,
                color: isDark ? const Color(0xFFCBD5E1) : const Color(0xFF334155),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildModuleAccordion(SyllabusModule module, bool isDark) {
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF1E293B) : Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: isDark ? const Color(0xFF334155) : const Color(0xFFE2E8F0)),
      ),
      child: Theme(
        data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
        child: ExpansionTile(
          initiallyExpanded: module.order == 1,
          leading: Container(
            width: 32,
            height: 32,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: AppColors.primaryBlue.withAlpha(20),
              shape: BoxShape.circle,
            ),
            child: Text(
              '${module.order}',
              style: const TextStyle(fontWeight: FontWeight.bold, color: AppColors.primaryBlue, fontSize: 13),
            ),
          ),
          title: Text(
            module.title,
            style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
          ),
          subtitle: Text(
            '${module.topics.length} topics • ~${module.estimatedHours} hrs',
            style: TextStyle(fontSize: 11, color: isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B)),
          ),
          children: module.topics.map((topic) => _buildTopicTile(topic, isDark)).toList(),
        ),
      ),
    );
  }

  Widget _buildTopicTile(SyllabusTopic topic, bool isDark) {
    final isIncluded = !_excludedTopicIds.contains(topic.id);

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
      decoration: BoxDecoration(
        border: Border(
          top: BorderSide(
            color: isDark ? const Color(0xFF334155) : const Color(0xFFF1F5F9),
          ),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Checkbox(
                value: isIncluded,
                activeColor: AppColors.primaryBlue,
                onChanged: (_) => _toggleTopicSelection(topic.id),
              ),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            topic.title,
                            style: TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w600,
                              decoration: isIncluded ? null : TextDecoration.lineThrough,
                              color: isIncluded
                                  ? (isDark ? Colors.white : const Color(0xFF1E293B))
                                  : Colors.grey,
                            ),
                          ),
                        ),
                        if (topic.isHighYield)
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                            decoration: BoxDecoration(
                              color: Colors.orange.withAlpha(25),
                              borderRadius: BorderRadius.circular(4),
                              border: Border.all(color: Colors.orange.shade300),
                            ),
                            child: const Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Text('🔥 ', style: TextStyle(fontSize: 9)),
                                Text(
                                  'High-Yield',
                                  style: TextStyle(
                                    fontSize: 9,
                                    fontWeight: FontWeight.bold,
                                    color: Colors.deepOrange,
                                  ),
                                ),
                              ],
                            ),
                          ),
                      ],
                    ),
                    const SizedBox(height: 2),
                    Text(
                      '~${topic.estimatedHours} hrs study • ${topic.objectives.length} objectives',
                      style: TextStyle(
                        fontSize: 11,
                        color: isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          if (isIncluded && topic.objectives.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(left: 48, top: 4, bottom: 4),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: topic.objectives.map((obj) {
                  return Padding(
                    padding: const EdgeInsets.only(bottom: 2),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text('• ', style: TextStyle(color: AppColors.primaryBlue, fontSize: 12)),
                        Expanded(
                          child: Text(
                            obj,
                            style: TextStyle(
                              fontSize: 11,
                              color: isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B),
                            ),
                          ),
                        ),
                      ],
                    ),
                  );
                }).toList(),
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildBottomBar(bool isDark) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF1E293B) : Colors.white,
        border: Border(
          top: BorderSide(
            color: isDark ? const Color(0xFF334155) : const Color(0xFFE2E8F0),
          ),
        ),
        boxShadow: const [
          BoxShadow(color: Color(0x08000000), blurRadius: 8, offset: Offset(0, -3)),
        ],
      ),
      child: Row(
        children: [
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                '$_selectedTopicsCount Topics Selected',
                style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
              ),
              Text(
                'Est. $_selectedEstimatedHours Study Hours',
                style: TextStyle(fontSize: 11, color: isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B)),
              ),
            ],
          ),
          const Spacer(),
          ElevatedButton.icon(
            onPressed: _isSaving ? null : _startLearningJourney,
            icon: _isSaving
                ? const SizedBox(
                    width: 16,
                    height: 16,
                    child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                  )
                : const Icon(Icons.rocket_launch_rounded, size: 18),
            label: Text(_isSaving ? 'Saving...' : 'Start Learning Journey'),
            style: ElevatedButton.styleFrom(
              backgroundColor: AppColors.primaryBlue,
              foregroundColor: Colors.white,
              padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 14),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
            ),
          ),
        ],
      ),
    );
  }
}
