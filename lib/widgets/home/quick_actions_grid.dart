import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';
import 'section_header.dart';

/// Responsive, overflow-safe Quick Actions grid adapting cleanly across
/// compact phones, large phones, and tablets.
class QuickActionsGrid extends StatelessWidget {
  const QuickActionsGrid({super.key});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;

    final actions = [
      _ActionItem(
        icon: Icons.account_tree_outlined,
        label: 'Syllabus Path',
        subtitle: 'Guided roadmap',
        accent: colors.primary,
        onTap: () => Navigator.pushNamed(context, AppRoutes.syllabusHome),
      ),
      _ActionItem(
        icon: Icons.event_note_outlined,
        label: 'Study Planner',
        subtitle: 'Adaptive tasks',
        accent: colors.secondary,
        onTap: () => Navigator.pushNamed(context, '/study-goals'),
      ),
      _ActionItem(
        icon: Icons.sports_esports_outlined,
        label: 'Study Arcade',
        subtitle: 'Leagues & XP',
        accent: colors.primary,
        onTap: () => Navigator.pushNamed(context, AppRoutes.studyArcade),
      ),
      _ActionItem(
        icon: Icons.description_outlined,
        label: 'Resume Studio',
        subtitle: 'ATS CV & V2 AI',
        accent: colors.secondary,
        onTap: () => Navigator.pushNamed(context, AppRoutes.resumeStudioV2),
      ),
      _ActionItem(
        icon: Icons.record_voice_over_outlined,
        label: 'Mock Interview',
        subtitle: 'AI coach',
        accent: colors.primary,
        onTap: () => Navigator.pushNamed(context, AppRoutes.mockInterview),
      ),
      _ActionItem(
        icon: Icons.groups_outlined,
        label: 'Study Groups',
        subtitle: 'Peer Q&A & CBT',
        accent: colors.secondary,
        onTap: () => Navigator.pushNamed(context, AppRoutes.community),
      ),
    ];

    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SectionHeader(
            title: 'Quick Tools',
            icon: Icons.grid_view_rounded,
            iconColor: colors.primary,
            iconBgColor: colors.primary.withAlpha(24),
          ),
          LayoutBuilder(
            builder: (context, constraints) {
              final cols = constraints.maxWidth >= 600 ? 3 : 2;
              return GridView.builder(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                padding: const EdgeInsets.symmetric(horizontal: 16),
                gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                  crossAxisCount: cols,
                  mainAxisSpacing: 10,
                  crossAxisSpacing: 10,
                  mainAxisExtent: 82,
                ),
                itemCount: actions.length,
                itemBuilder: (context, index) => _QuickActionTile(item: actions[index]),
              );
            },
          ),
        ],
      ),
    );
  }
}

class _ActionItem {
  final IconData icon;
  final String label;
  final String subtitle;
  final Color accent;
  final VoidCallback onTap;

  const _ActionItem({
    required this.icon,
    required this.label,
    required this.subtitle,
    required this.accent,
    required this.onTap,
  });
}

class _QuickActionTile extends StatelessWidget {
  final _ActionItem item;

  const _QuickActionTile({required this.item});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;

    return Material(
      color: colors.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: BorderSide(color: colors.outlineVariant),
      ),
      child: InkWell(
        onTap: item.onTap,
        borderRadius: BorderRadius.circular(14),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
          child: Row(
            children: [
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  color: item.accent.withAlpha(22),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(item.icon, size: 20, color: item.accent),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      item.label,
                      style: theme.textTheme.labelLarge?.copyWith(fontSize: 13),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    const SizedBox(height: 2),
                    Text(
                      item.subtitle,
                      style: theme.textTheme.bodySmall?.copyWith(fontSize: 11.5),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
