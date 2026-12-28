import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import '../../models/syllabus/syllabus.dart';
import '../../models/syllabus/syllabus_module.dart';
import '../../models/syllabus/syllabus_topic.dart';
import '../../models/syllabus/syllabus_config.dart';
import '../../routes/app_routes.dart';
import '../../services/syllabus_service.dart';
import '../../theme/app_colors.dart';
import '../../widgets/syllabus/topic_action_bottom_sheet.dart';
import '../../widgets/syllabus/add_syllabus_sheet.dart';
import 'flashcards_review_screen.dart';

class SyllabusJourneyScreen extends StatefulWidget {
  final String? syllabusId;

  const SyllabusJourneyScreen({super.key, this.syllabusId});

  @override
  State<SyllabusJourneyScreen> createState() => _SyllabusJourneyScreenState();
}

class _SyllabusJourneyScreenState extends State<SyllabusJourneyScreen> {
  final SyllabusService _syllabusService = SyllabusService();
  final String? _userId = FirebaseAuth.instance.currentUser?.uid;
  bool _questView = true; // true = Quest Path (stars + Unit Boss), false = Compact List
  bool _syncingPlanner = false;

  Future<void> _syncToPlanner(Syllabus syllabus) async {
    if (_userId == null || _syncingPlanner) return;
    setState(() => _syncingPlanner = true);
    try {
      final count = await _syllabusService.syncSyllabusToStudyPlanner(
        userId: _userId,
        syllabus: syllabus,
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            count > 0
                ? 'Synced $count topics to your Study Planner!'
                : 'All topics in this syllabus are already mastered!',
          ),
          backgroundColor: const Color(0xFF059669),
        ),
      );
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not sync to Study Planner: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _syncingPlanner = false);
    }
  }

  Future<void> _confirmDeleteSyllabus(Syllabus syllabus) async {
    if (_userId == null) return;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete Syllabus?'),
        content: Text(
          'Delete "${syllabus.subject}"? Your saved progress for this syllabus will be removed.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: FilledButton.styleFrom(backgroundColor: Colors.red),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (ok == true) {
      await _syllabusService.deleteSyllabus(_userId, syllabus.id);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Syllabus deleted')),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    if (_userId == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('Learning Journey')),
        body: Center(
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              const Icon(Icons.lock_outline, size: 48, color: Colors.grey),
              const SizedBox(height: 16),
              const Text('Please sign in to view your syllabus journey.'),
              const SizedBox(height: 16),
              ElevatedButton(
                onPressed: () => Navigator.pushNamed(context, AppRoutes.signIn),
                child: const Text('Sign In'),
              ),
            ],
          ),
        ),
      );
    }

    return StreamBuilder<SyllabusConfig>(
      stream: _syllabusService.streamAdminConfig(),
      builder: (context, configSnap) {
        final config = configSnap.data ?? SyllabusConfig.defaultConfig();

        return StreamBuilder<List<Syllabus>>(
          stream: _syllabusService.streamUserSyllabuses(_userId),
          builder: (context, snapshot) {
            if (snapshot.connectionState == ConnectionState.waiting) {
              return const Scaffold(body: Center(child: CircularProgressIndicator()));
            }

            final syllabuses = snapshot.data ?? [];
            if (syllabuses.isEmpty) {
              return _buildEmptyState(context, isDark);
            }

            // Find matching syllabus or pick the first active one
            Syllabus? syllabus;
            if (widget.syllabusId != null) {
              syllabus = syllabuses.firstWhere(
                (s) => s.id == widget.syllabusId,
                orElse: () => syllabuses.first,
              );
            } else {
              syllabus = syllabuses.firstWhere(
                (s) => s.status == SyllabusStatus.active,
                orElse: () => syllabuses.first,
              );
            }

            return Scaffold(
              backgroundColor: isDark ? AppColors.darkSurface : const Color(0xFFF8FAFC),
              appBar: AppBar(
                elevation: 0,
                backgroundColor: isDark ? AppColors.darkSurface : Colors.white,
                title: Text(
                  syllabus.subject,
                  style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
                ),
                actions: [
                  IconButton(
                    icon: const Icon(Icons.add_circle_outline_rounded),
                    tooltip: 'Add / Paste Syllabus or Official Template',
                    onPressed: () => AddSyllabusSheet.show(
                      context,
                      onCreated: () {
                        if (mounted) setState(() {});
                      },
                    ),
                  ),
                  StreamBuilder<List<Map<String, dynamic>>>(
                    stream: _syllabusService.streamFlashcards(_userId),
                    builder: (ctx, fSnap) {
                      final decks = fSnap.data ?? const [];
                      final dueCount = decks.where((d) {
                        final raw = d['nextReviewAt'];
                        if (raw == null) return true;
                        final dt = raw is Timestamp
                            ? raw.toDate()
                            : DateTime.tryParse(raw.toString());
                        return dt == null || !dt.isAfter(DateTime.now());
                      }).length;
                      return IconButton(
                        icon: Badge(
                          isLabelVisible: dueCount > 0,
                          label: Text('$dueCount'),
                          child: const Icon(Icons.style_outlined),
                        ),
                        tooltip: 'Spaced-Repetition Flashcards',
                        onPressed: () {
                          Navigator.push(
                            context,
                            MaterialPageRoute(
                              builder: (_) => const FlashcardsReviewScreen(),
                            ),
                          );
                        },
                      );
                    },
                  ),
                  PopupMenuButton<String>(
                    tooltip: 'Syllabus options',
                    onSelected: (val) {
                      if (val == 'switch') {
                        _showSwitchSyllabusSheet(
                          context,
                          syllabuses,
                          syllabus!.id,
                          isDark,
                        );
                      } else if (val == 'sync') {
                        _syncToPlanner(syllabus!);
                      } else if (val == 'details') {
                        _showSyllabusDetailsDialog(context, syllabus!, isDark);
                      } else if (val == 'delete') {
                        _confirmDeleteSyllabus(syllabus!);
                      }
                    },
                    itemBuilder: (_) => [
                      const PopupMenuItem(
                        value: 'switch',
                        child: ListTile(
                          dense: true,
                          contentPadding: EdgeInsets.zero,
                          leading: Icon(Icons.swap_horiz_rounded, size: 19),
                          title: Text('Switch Syllabus'),
                        ),
                      ),
                      PopupMenuItem(
                        value: 'sync',
                        enabled: !_syncingPlanner,
                        child: const ListTile(
                          dense: true,
                          contentPadding: EdgeInsets.zero,
                          leading: Icon(Icons.calendar_month_outlined, size: 19),
                          title: Text('Sync to Study Planner'),
                        ),
                      ),
                      const PopupMenuItem(
                        value: 'details',
                        child: ListTile(
                          dense: true,
                          contentPadding: EdgeInsets.zero,
                          leading: Icon(Icons.tune_rounded, size: 19),
                          title: Text('Syllabus Details'),
                        ),
                      ),
                      if (syllabus!.sourceType != 'school_term' &&
                          syllabus.sourceType != 'parent_plan' &&
                          syllabus.sourceType != 'sponsor_plan')
                        const PopupMenuItem(
                          value: 'delete',
                          child: ListTile(
                            dense: true,
                            contentPadding: EdgeInsets.zero,
                            leading: Icon(
                              Icons.delete_outline,
                              size: 19,
                              color: Colors.red,
                            ),
                            title: Text(
                              'Delete Syllabus',
                              style: TextStyle(color: Colors.red),
                            ),
                          ),
                        ),
                    ],
                  ),
                ],
              ),
              body: RefreshIndicator(
                onRefresh: () async {
                  setState(() {});
                },
                child: SingleChildScrollView(
                  padding: const EdgeInsets.fromLTRB(18, 14, 18, 48),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      _buildHeroJourneyCard(syllabus, isDark),
                      _buildPacingBanner(syllabus, isDark),
                      _buildRevisionRadarBanner(syllabus, isDark),
                      const SizedBox(height: 16),
                      Row(
                        children: [
                          Text(
                            'Study Roadmap',
                            style: theme.textTheme.titleMedium?.copyWith(
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          const Spacer(),
                          SegmentedButton<bool>(
                            segments: const [
                              ButtonSegment(
                                value: true,
                                label: Text('Quest'),
                                icon: Icon(Icons.route_rounded, size: 15),
                              ),
                              ButtonSegment(
                                value: false,
                                label: Text('List'),
                                icon: Icon(Icons.view_list_rounded, size: 15),
                              ),
                            ],
                            selected: {_questView},
                            onSelectionChanged: (s) =>
                                setState(() => _questView = s.first),
                            style: const ButtonStyle(
                              visualDensity: VisualDensity.compact,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      _buildRoadmapPathway(syllabus, config, isDark),
                    ],
                  ),
                ),
              ),
            );
          },
        );
      },
    );
  }

  // ========================== HERO PROGRESS CARD ==========================

  Widget _buildHeroJourneyCard(Syllabus syllabus, bool isDark) {
    final daysRemaining = syllabus.remainingDaysToExam;
    final isCompleted = syllabus.status == SyllabusStatus.completed || syllabus.overallProgress >= 1.0;

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: isCompleted ? const Color(0xFF0F766E) : const Color(0xFF005A9C),
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Left: Info & Badges
              Expanded(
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
                            (syllabus.term ?? syllabus.examType).toUpperCase(),
                            style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 12),
                          ),
                        ),
                        const SizedBox(width: 6),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                          decoration: BoxDecoration(
                            color: Colors.black.withAlpha(45),
                            borderRadius: BorderRadius.circular(6),
                          ),
                          child: Text(
                            syllabus.sourceLabel,
                            style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w600, fontSize: 12),
                          ),
                        ),
                        const SizedBox(width: 8),
                        if (daysRemaining != null && daysRemaining > 0)
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                            decoration: BoxDecoration(
                              color: Color(0xFF005A9C).withAlpha(220),
                              borderRadius: BorderRadius.circular(6),
                            ),
                            child: Text(
                              '$daysRemaining days left',
                              style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 12),
                            ),
                          ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    Text(
                      syllabus.subject,
                      style: const TextStyle(fontSize: 22, fontWeight: FontWeight.bold, color: Colors.white),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      '${syllabus.modules.length} Modules • ${syllabus.totalTopics} Topics',
                      style: TextStyle(fontSize: 12, color: Colors.white.withAlpha(200)),
                    ),
                  ],
                ),
              ),

              // Right: Mastery Ring
              Column(
                children: [
                  SizedBox(
                    width: 72,
                    height: 72,
                    child: Stack(
                      alignment: Alignment.center,
                      children: [
                        CircularProgressIndicator(
                          value: syllabus.overallProgress,
                          strokeWidth: 7,
                          backgroundColor: Colors.white.withAlpha(40),
                          valueColor: const AlwaysStoppedAnimation<Color>(Colors.white),
                        ),
                        Text(
                          '${syllabus.progressPercentage}%',
                          style: const TextStyle(
                            color: Colors.white,
                            fontWeight: FontWeight.bold,
                            fontSize: 15,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    '${syllabus.masteredTopics}/${syllabus.totalTopics} Mastered',
                    style: TextStyle(color: Colors.white.withAlpha(220), fontSize: 12, fontWeight: FontWeight.w600),
                  ),
                ],
              ),
            ],
          ),
          const Divider(height: 24, color: Colors.white24),

          // Bottom Strip: Streak & Next Topic
          Row(
            children: [
              const Text('🔥 ', style: TextStyle(fontSize: 14)),
              const Text(
                'Keep up your study momentum',
                style: TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w600),
              ),
              const Spacer(),
              if (syllabus.currentActiveTopic != null)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(
                    color: Colors.white.withAlpha(40),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(Icons.bolt, color: Color(0xFF005A9C), size: 14),
                      const SizedBox(width: 4),
                      Text(
                        'Up Next: ${syllabus.currentActiveTopic!.title}',
                        style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w600),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ],
                  ),
                ),
            ],
          ),
        ],
      ),
    );
  }

  // ========================== DYNAMIC PACING BANNER ==========================

  Widget _buildPacingBanner(Syllabus syllabus, bool isDark) {
    final recommendation = syllabus.pacingRecommendation;
    if (recommendation == null) return const SizedBox.shrink();

    Color accentColor;
    Color bgColor;
    IconData icon;
    String title;

    switch (recommendation.status) {
      case PacingStatus.critical:
        accentColor = const Color(0xFFEF4444); // Red
        bgColor = isDark ? const Color(0xFF450A0A).withAlpha(180) : const Color(0xFFFEF2F2);
        icon = Icons.local_fire_department_rounded;
        title = 'Exam Rush Pacing';
        break;
      case PacingStatus.behindSchedule:
        accentColor = const Color(0xFFF59E0B); // Amber
        bgColor = isDark ? const Color(0xFF451A03).withAlpha(180) : const Color(0xFFFFFBEB);
        icon = Icons.trending_up_rounded;
        title = 'Pacing Recalibration';
        break;
      case PacingStatus.aheadOfSchedule:
        accentColor = const Color(0xFF10B981); // Emerald
        bgColor = isDark ? const Color(0xFF064E3B).withAlpha(180) : const Color(0xFFECFDF5);
        icon = Icons.rocket_launch_rounded;
        title = 'Ahead of Schedule';
        break;
      case PacingStatus.onTrack:
        accentColor = const Color(0xFF3B82F6); // Blue
        bgColor = isDark ? const Color(0xFF172554).withAlpha(180) : const Color(0xFFEFF6FF);
        icon = Icons.check_circle_outline_rounded;
        title = 'Optimal Pace';
        break;
    }

    return Container(
      width: double.infinity,
      margin: const EdgeInsets.only(top: 14),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 13),
      decoration: BoxDecoration(
        color: bgColor,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: accentColor.withAlpha(90), width: 1.2),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            padding: const EdgeInsets.all(7),
            decoration: BoxDecoration(
              color: accentColor.withAlpha(40),
              borderRadius: BorderRadius.circular(10),
            ),
            child: Icon(icon, color: accentColor, size: 20),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Text(
                      title,
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.bold,
                        color: accentColor,
                      ),
                    ),
                    const Spacer(),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                      decoration: BoxDecoration(
                        color: accentColor.withAlpha(30),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Text(
                        'Target: ${recommendation.recommendedTopicsPerWeek}/wk',
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          color: accentColor,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                Text(
                  recommendation.message,
                  style: TextStyle(
                    fontSize: 12,
                    height: 1.35,
                    color: isDark ? const Color(0xFFE2E8F0) : const Color(0xFF334155),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  // ========================== REVISION RADAR BANNER ==========================

  Widget _buildRevisionRadarBanner(Syllabus syllabus, bool isDark) {
    final revisionTopics = syllabus.needsRevisionTopics;
    if (revisionTopics.isEmpty) return const SizedBox.shrink();

    return Container(
      width: double.infinity,
      margin: const EdgeInsets.only(top: 10),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF311042).withAlpha(180) : const Color(0xFFFAF5FF),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: const Color(0xFFA855F7).withAlpha(90), width: 1.2),
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(6),
            decoration: BoxDecoration(
              color: const Color(0xFFA855F7).withAlpha(30),
              borderRadius: BorderRadius.circular(10),
            ),
            child: const Icon(Icons.radar_rounded, color: Color(0xFFA855F7), size: 18),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Radar Alert: Topics Needing Revision',
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.bold,
                    color: Color(0xFFA855F7),
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  '${revisionTopics.length} topic${revisionTopics.length == 1 ? "" : "s"} flagged below your mastery pass mark. Tap on them to have AI Tutor explain your mistakes.',
                  style: TextStyle(
                    fontSize: 12,
                    height: 1.3,
                    color: isDark ? const Color(0xFFE9D5FF) : const Color(0xFF581C87),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  // ========================== ROADMAP PATHWAY ==========================

  Widget _buildRoadmapPathway(Syllabus syllabus, SyllabusConfig config, bool isDark) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            const Icon(Icons.alt_route_rounded, color: AppColors.primaryBlue, size: 20),
            const SizedBox(width: 8),
            const Text(
              'Your Learning Pathway',
              style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
            ),
            const Spacer(),
            Text(
              'Tap an unlocked node to study',
              style: TextStyle(fontSize: 12, color: isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B)),
            ),
          ],
        ),
        const SizedBox(height: 16),

        // List each module with its sequential topic nodes
        ...syllabus.modules.map((mod) => _buildModuleSection(syllabus, mod, config, isDark)),
      ],
    );
  }

  Widget _buildModuleSection(
    Syllabus syllabus,
    SyllabusModule module,
    SyllabusConfig config,
    bool isDark,
  ) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // Module Title Banner
        Container(
          margin: const EdgeInsets.only(top: 10, bottom: 12),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
          decoration: BoxDecoration(
            color: isDark ? const Color(0xFF1E293B) : const Color(0xFFE2E8F0),
            borderRadius: BorderRadius.circular(8),
          ),
          child: Row(
            children: [
              Text(
                'MODULE ${module.order}: ${module.title.toUpperCase()}',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.bold,
                  color: isDark ? Colors.white : const Color(0xFF334155),
                  letterSpacing: 0.5,
                ),
              ),
              const Spacer(),
              Text(
                '${module.masteredTopics}/${module.totalTopics} Mastered',
                style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: AppColors.primaryBlue),
              ),
            ],
          ),
        ),

        // Sequential nodes (Quest Path) OR Compact List view
        if (!_questView)
          ...List.generate(module.topics.length, (idx) {
            final topic = module.topics[idx];
            final isLastInModule = idx == module.topics.length - 1;
            return Card(
              margin: const EdgeInsets.only(bottom: 8),
              child: ListTile(
                onTap: () => _handleNodeTap(syllabus, module, topic, config),
                leading: Icon(
                  topic.isMastered
                      ? Icons.check_circle_rounded
                      : topic.isLocked
                          ? Icons.lock_outline_rounded
                          : Icons.play_circle_outline_rounded,
                  color: topic.isMastered
                      ? const Color(0xFF059669)
                      : topic.isLocked
                          ? Colors.grey
                          : AppColors.primaryBlue,
                ),
                title: Text(
                  topic.title,
                  style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600),
                ),
                subtitle: Text(
                  [
                    if (topic.weekNumber != null) 'Week ${topic.weekNumber}',
                    if (isLastInModule) 'Unit Boss Checkpoint',
                    if (topic.isMastered) '${'★' * topic.questStars} Mastered',
                  ].join(' · '),
                  style: const TextStyle(fontSize: 11.5),
                ),
                trailing: topic.mockScore != null
                    ? Text(
                        '${topic.mockScore}%',
                        style: const TextStyle(fontWeight: FontWeight.bold),
                      )
                    : const Icon(Icons.chevron_right_rounded, size: 18),
              ),
            );
          })
        else
          ...List.generate(module.topics.length, (idx) {
            final topic = module.topics[idx];
            final isLastInModule = idx == module.topics.length - 1;
            return Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (isLastInModule || topic.questStars > 0)
                  Padding(
                    padding: const EdgeInsets.only(left: 56, bottom: 4),
                    child: Row(
                      children: [
                        if (isLastInModule)
                          Container(
                            margin: const EdgeInsets.only(right: 6),
                            padding: const EdgeInsets.symmetric(
                              horizontal: 7,
                              vertical: 2,
                            ),
                            decoration: BoxDecoration(
                              color: const Color(0xFF7C3AED).withValues(alpha: 0.14),
                              borderRadius: BorderRadius.circular(999),
                            ),
                            child: const Text(
                              'UNIT BOSS CHECKPOINT',
                              style: TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.w800,
                                color: Color(0xFF7C3AED),
                              ),
                            ),
                          ),
                        if (topic.questStars > 0)
                          Text(
                            '★' * topic.questStars + '☆' * (3 - topic.questStars),
                            style: const TextStyle(
                              fontSize: 13,
                              color: Color(0xFFD97706),
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                      ],
                    ),
                  ),
                _buildNodeItem(
                  syllabus,
                  module,
                  topic,
                  isLastInModule,
                  config,
                  isDark,
                ),
              ],
            );
          }),
      ],
    );
  }

  Widget _buildNodeItem(
    Syllabus syllabus,
    SyllabusModule module,
    SyllabusTopic topic,
    bool isLastInModule,
    SyllabusConfig config,
    bool isDark,
  ) {
    final isLocked = topic.isLocked;
    final isMastered = topic.isMastered;
    final isNeedsRevision = topic.needsRevision;
    final isCurrent = topic.isReady || topic.isInProgress;

    // Node icon & color
    Color nodeBg;
    Color nodeBorder;
    Widget nodeIcon;

    if (isMastered) {
      nodeBg = const Color(0xFF10B981);
      nodeBorder = const Color(0xFF059669);
      nodeIcon = const Icon(Icons.check_rounded, color: Colors.white, size: 24);
    } else if (isNeedsRevision) {
      nodeBg = isDark ? const Color(0xFF1E293B) : Color(0xFF005A9C);
      nodeBorder = const Color(0xFFF59E0B);
      nodeIcon = const Icon(Icons.refresh_rounded, color: Color(0xFFF59E0B), size: 22);
    } else if (isCurrent) {
      nodeBg = AppColors.primaryBlue;
      nodeBorder = AppColors.primaryBlue;
      nodeIcon = const Icon(Icons.play_arrow_rounded, color: Colors.white, size: 26);
    } else {
      // Locked
      nodeBg = isDark ? const Color(0xFF1E293B) : const Color(0xFFF1F5F9);
      nodeBorder = const Color(0xFFCBD5E1);
      nodeIcon = const Icon(Icons.lock_outline_rounded, color: Color(0xFF94A3B8), size: 20);
    }

    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Left: The Node circle and connecting vertical line
          SizedBox(
            width: 52,
            child: Column(
              children: [
                // Node Circle
                GestureDetector(
                  onTap: () => _handleNodeTap(syllabus, module, topic, config),
                  child: Container(
                    width: 48,
                    height: 48,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: nodeBg,
                      border: Border.all(color: nodeBorder, width: isCurrent ? 3 : 2),
                      boxShadow: isCurrent
                          ? [
                              BoxShadow(
                                color: AppColors.primaryBlue.withAlpha(120),
                                blurRadius: 10,
                                spreadRadius: 2,
                              ),
                            ]
                          : null,
                    ),
                    child: Center(child: nodeIcon),
                  ),
                ),

                // Connecting Track Line
                if (!isLastInModule)
                  Expanded(
                    child: Container(
                      width: 3,
                      margin: const EdgeInsets.symmetric(vertical: 4),
                      decoration: BoxDecoration(
                        color: isMastered
                            ? const Color(0xFF10B981)
                            : (isDark ? const Color(0xFF334155) : const Color(0xFFCBD5E1)),
                        borderRadius: BorderRadius.circular(2),
                      ),
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(width: 14),

          // Right: Topic Card
          Expanded(
            child: Container(
              margin: const EdgeInsets.only(bottom: 16),
              decoration: BoxDecoration(
                color: isDark ? AppColors.darkSurface : Colors.white,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(
                  color: isCurrent
                      ? AppColors.primaryBlue.withAlpha(120)
                      : (isDark ? const Color(0xFF334155) : const Color(0xFFE2E8F0)),
                  width: isCurrent ? 1.5 : 1,
                ),
                boxShadow: const [
                  BoxShadow(color: Color(0x06000000), blurRadius: 6, offset: Offset(0, 2)),
                ],
              ),
              child: Material(
                color: Colors.transparent,
                child: InkWell(
                  onTap: () => _handleNodeTap(syllabus, module, topic, config),
                  borderRadius: BorderRadius.circular(12),
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        // Top badges row
                        Row(
                          children: [
                            if (isCurrent)
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                                margin: const EdgeInsets.only(right: 6),
                                decoration: BoxDecoration(
                                  color: AppColors.primaryBlue.withAlpha(25),
                                  borderRadius: BorderRadius.circular(4),
                                ),
                                child: const Text(
                                  '⚡ START HERE',
                                  style: TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.bold,
                                    color: AppColors.primaryBlue,
                                  ),
                                ),
                              ),
                            if (topic.isHighYield)
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                margin: const EdgeInsets.only(right: 6),
                                decoration: BoxDecoration(
                                  color: Color(0xFF005A9C).withAlpha(25),
                                  borderRadius: BorderRadius.circular(4),
                                ),
                                child: const Text(
                                  '🔥 High-Yield',
                                  style: TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.bold,
                                    color: Colors.deepOrange,
                                  ),
                                ),
                              ),
                            const Spacer(),
                            if (isMastered && topic.mockScore != null)
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                decoration: BoxDecoration(
                                  color: Colors.green.withAlpha(25),
                                  borderRadius: BorderRadius.circular(4),
                                ),
                                child: Text(
                                  '${topic.mockScore}% Score',
                                  style: TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.bold,
                                    color: Colors.green.shade800,
                                  ),
                                ),
                              ),
                          ],
                        ),
                        const SizedBox(height: 6),

                        // Title
                        Text(
                          topic.title,
                          style: TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.bold,
                            color: isLocked
                                ? (isDark ? Colors.white38 : const Color(0xFF94A3B8))
                                : (isDark ? Colors.white : const Color(0xFF1E293B)),
                          ),
                        ),
                        const SizedBox(height: 4),

                        // Objectives summary
                        Text(
                          '${topic.objectives.length} objectives • ~${topic.estimatedHours} hrs study',
                          style: TextStyle(
                            fontSize: 12,
                            color: isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B),
                          ),
                        ),
                      ],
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

  void _handleNodeTap(
    Syllabus syllabus,
    SyllabusModule module,
    SyllabusTopic topic,
    SyllabusConfig config,
  ) {
    if (topic.isLocked) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('🔒 This topic is locked. Master the previous topic to unlock!'),
          behavior: SnackBarBehavior.floating,
          duration: Duration(seconds: 2),
        ),
      );
      return;
    }

    TopicActionBottomSheet.show(
      context: context,
      syllabus: syllabus,
      module: module,
      topic: topic,
      config: config,
      onTopicUpdated: (newStatus, score) {
        setState(() {});
        if (newStatus == TopicStatus.mastered) {
          _showMasteryCelebration(topic.title, score);
        } else if (newStatus == TopicStatus.needsRevision) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text('⚠️ "${topic.title}" needs revision (${score ?? 0}%). Review with AI Tutor and retake!'),
              behavior: SnackBarBehavior.floating,
              duration: const Duration(seconds: 4),
            ),
          );
        }
      },
    );
  }

  void _showMasteryCelebration(String topicTitle, int? score) {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: Color(0xFF005A9C).withAlpha(30),
                shape: BoxShape.circle,
              ),
              child: const Icon(Icons.emoji_events_rounded, color: Color(0xFF005A9C), size: 48),
            ),
            const SizedBox(height: 16),
            const Text(
              '🎉 Topic Mastered!',
              style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 8),
            Text(
              'You scored ${score ?? 100}% on "$topicTitle"!\nThe next topic on your roadmap is now unlocked.',
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 13, height: 1.4, color: Color(0xFF64748B)),
            ),
            const SizedBox(height: 20),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton(
                onPressed: () => Navigator.pop(ctx),
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppColors.primaryBlue,
                  foregroundColor: Colors.white,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                  padding: const EdgeInsets.symmetric(vertical: 12),
                ),
                child: const Text('Continue Learning Journey 🚀', style: TextStyle(fontWeight: FontWeight.bold)),
              ),
            ),
          ],
        ),
      ),
    );
  }

  void _showSwitchSyllabusSheet(
    BuildContext context,
    List<Syllabus> syllabuses,
    String activeId,
    bool isDark,
  ) {
    showModalBottomSheet(
      context: context,
      backgroundColor: isDark ? AppColors.darkSurface : Colors.white,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (ctx) {
        return Padding(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Switch Syllabus', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
              const SizedBox(height: 14),
              ...syllabuses.map((s) {
                final isSelected = s.id == activeId;
                return ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: Container(
                    padding: const EdgeInsets.all(8),
                    decoration: BoxDecoration(
                      color: AppColors.primaryBlue.withAlpha(20),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: const Icon(Icons.school_rounded, color: AppColors.primaryBlue, size: 20),
                  ),
                  title: Text(
                    s.courseCode != null && s.courseCode!.isNotEmpty
                        ? '${s.courseCode} · ${s.subject}'
                        : s.subject,
                    style: const TextStyle(fontWeight: FontWeight.bold),
                  ),
                  subtitle: Text('${s.sourceLabel} • ${s.term ?? s.examType} • ${s.progressPercentage}% Mastered'),
                  trailing: isSelected ? const Icon(Icons.check, color: AppColors.primaryBlue) : null,
                  onTap: () {
                    Navigator.pop(ctx);
                    Navigator.pushReplacementNamed(context, AppRoutes.syllabusJourney, arguments: s.id);
                  },
                );
              }),
              const SizedBox(height: 12),
              SizedBox(
                width: double.infinity,
                child: OutlinedButton.icon(
                  onPressed: () {
                    Navigator.pop(ctx);
                    AddSyllabusSheet.show(
                      context,
                      onCreated: () {
                        if (mounted) setState(() {});
                      },
                    );
                  },
                  icon: const Icon(Icons.add),
                  label: const Text('Add / Paste Syllabus or Official Template'),
                ),
              ),
            ],
          ),
        );
      },
    );
  }

  void _showSyllabusDetailsDialog(BuildContext context, Syllabus syllabus, bool isDark) {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(syllabus.subject),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Exam Standard: ${syllabus.examType}'),
            const SizedBox(height: 4),
            Text('Academic Level: ${syllabus.level}'),
            const SizedBox(height: 4),
            Text('Total Modules: ${syllabus.modules.length}'),
            const SizedBox(height: 4),
            Text('Total Topics: ${syllabus.totalTopics}'),
            const SizedBox(height: 4),
            Text('Mastered Topics: ${syllabus.masteredTopics}'),
            const SizedBox(height: 4),
            Text('Est. Total Study Hours: ~${syllabus.estimatedTotalHours} hrs'),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Close')),
        ],
      ),
    );
  }

  Widget _buildEmptyState(BuildContext context, bool isDark) {
    return Scaffold(
      appBar: AppBar(title: const Text('Learning Journey')),
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              const Icon(Icons.account_tree_outlined, size: 64, color: AppColors.primaryBlue),
              const SizedBox(height: 16),
              const Text('No Active Syllabus Found', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
              const SizedBox(height: 8),
              const Text('Generate an AI syllabus roadmap to start following your journey topic by topic.'),
              const SizedBox(height: 24),
              ElevatedButton.icon(
                onPressed: () => AddSyllabusSheet.show(
                  context,
                  onCreated: () {
                    if (mounted) setState(() {});
                  },
                ),
                icon: const Icon(Icons.menu_book_rounded, size: 18),
                label: const Text('Build / Paste Scheme or Official Template'),
              ),
              const SizedBox(height: 10),
              TextButton(
                onPressed: () => Navigator.pushReplacementNamed(context, AppRoutes.syllabusWizard),
                child: const Text('Or open classic Syllabus Wizard'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
