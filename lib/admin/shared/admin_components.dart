import 'package:flutter/material.dart';
import 'admin_theme.dart';

/// Canonical workspace identifiers replacing brittle integer sidebar indices.
enum AdminSection {
  overview,
  examBank,
  curriculum,
  challenges,
  users,
  organizations,
  mentorship,
  monetization,
  growthComms,
  community,
  aiControl,
  operations,
}

extension AdminSectionMeta on AdminSection {
  String get label => switch (this) {
        AdminSection.overview => 'Overview',
        AdminSection.examBank => 'Exam Bank',
        AdminSection.curriculum => 'Curriculum Builder',
        AdminSection.challenges => 'Live Challenges',
        AdminSection.users => 'Users (360°)',
        AdminSection.organizations => 'Schools, Families & Sponsors',
        AdminSection.mentorship => 'Mentorship',
        AdminSection.monetization => 'Monetization & Credits',
        AdminSection.growthComms => 'Opportunities & Comms',
        AdminSection.community => 'Community & Moderation',
        AdminSection.aiControl => 'AI Control Center',
        AdminSection.operations => 'Support, Logs & Audit',
      };

  String get shortLabel => switch (this) {
        AdminSection.overview => 'Overview',
        AdminSection.examBank => 'Exam Bank',
        AdminSection.curriculum => 'Curriculum',
        AdminSection.challenges => 'Challenges',
        AdminSection.users => 'Users',
        AdminSection.organizations => 'Organizations',
        AdminSection.mentorship => 'Mentorship',
        AdminSection.monetization => 'Monetization',
        AdminSection.growthComms => 'Opps & Comms',
        AdminSection.community => 'Community',
        AdminSection.aiControl => 'AI Control',
        AdminSection.operations => 'Ops & Audit',
      };

  String get groupName => switch (this) {
        AdminSection.overview => 'Command',
        AdminSection.examBank ||
        AdminSection.curriculum ||
        AdminSection.challenges =>
          'Academics',
        AdminSection.users ||
        AdminSection.organizations ||
        AdminSection.mentorship =>
          'Ecosystem',
        AdminSection.monetization ||
        AdminSection.growthComms ||
        AdminSection.community ||
        AdminSection.aiControl ||
        AdminSection.operations =>
          'Platform & Ops',
      };

  IconData get icon => switch (this) {
        AdminSection.overview => Icons.space_dashboard_outlined,
        AdminSection.examBank => Icons.library_books_outlined,
        AdminSection.curriculum => Icons.menu_book_outlined,
        AdminSection.challenges => Icons.emoji_events_outlined,
        AdminSection.users => Icons.people_outline,
        AdminSection.organizations => Icons.apartment_outlined,
        AdminSection.mentorship => Icons.verified_user_outlined,
        AdminSection.monetization => Icons.monetization_on_outlined,
        AdminSection.growthComms => Icons.campaign_outlined,
        AdminSection.community => Icons.forum_outlined,
        AdminSection.aiControl => Icons.tune_outlined,
        AdminSection.operations => Icons.fact_check_outlined,
      };
}

/// Consistent desktop page header bar used across all admin workspaces.
class AdminPageHeader extends StatelessWidget {
  final String title;
  final String? subtitle;
  final List<Widget> actions;
  final Widget? leading;
  final Widget? bottom;

  const AdminPageHeader({
    super.key,
    required this.title,
    this.subtitle,
    this.actions = const [],
    this.leading,
    this.bottom,
  });

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Container(
      width: double.infinity,
      decoration: BoxDecoration(
        color: cs.surface,
        border: Border(bottom: BorderSide(color: cs.outlineVariant, width: 1)),
      ),
      padding: const EdgeInsets.fromLTRB(24, 18, 24, 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          LayoutBuilder(
            builder: (context, constraints) {
              final narrow = constraints.maxWidth < 760;
              final titleBlock = Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (leading != null) ...[
                    leading!,
                    const SizedBox(width: 12),
                  ],
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          title,
                          style: AdminTheme.headingStyle(context, fontSize: 22),
                        ),
                        if (subtitle != null && subtitle!.isNotEmpty) ...[
                          const SizedBox(height: 3),
                          Text(
                            subtitle!,
                            style: Theme.of(context).textTheme.bodySmall,
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
              );

              if (narrow) {
                return Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    titleBlock,
                    if (actions.isNotEmpty) ...[
                      const SizedBox(height: 12),
                      Wrap(spacing: 8, runSpacing: 8, children: actions),
                    ],
                  ],
                );
              }

              return Row(
                crossAxisAlignment: CrossAxisAlignment.center,
                children: [
                  Expanded(child: titleBlock),
                  if (actions.isNotEmpty) ...[
                    const SizedBox(width: 16),
                    Wrap(spacing: 8, runSpacing: 8, children: actions),
                  ],
                ],
              );
            },
          ),
          if (bottom != null) ...[
            const SizedBox(height: 12),
            bottom!,
          ] else
            const SizedBox(height: 16),
        ],
      ),
    );
  }
}

enum AdminBadgeTone { info, positive, warning, danger, neutral }

class AdminStatusPill extends StatelessWidget {
  final String label;
  final AdminBadgeTone tone;
  final IconData? icon;

  const AdminStatusPill({
    super.key,
    required this.label,
    this.tone = AdminBadgeTone.neutral,
    this.icon,
  });

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final isDark = Theme.of(context).brightness == Brightness.dark;

    final Color fg = switch (tone) {
      AdminBadgeTone.info => cs.primary,
      AdminBadgeTone.positive => AdminTheme.positiveColor(context),
      AdminBadgeTone.warning => cs.primary,
      AdminBadgeTone.danger => AdminTheme.dangerColor(context),
      AdminBadgeTone.neutral => cs.onSurfaceVariant,
    };

    final Color bg = switch (tone) {
      AdminBadgeTone.neutral => cs.surfaceContainerHighest,
      _ => fg.withValues(alpha: isDark ? 0.18 : 0.10),
    };

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(6),
        border: Border.all(
          color: tone == AdminBadgeTone.neutral
              ? cs.outlineVariant
              : fg.withValues(alpha: 0.28),
        ),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, size: 13, color: fg),
            const SizedBox(width: 5),
          ],
          Text(
            label,
            style: TextStyle(
              fontFamily: AdminTheme.bodyFont,
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: fg,
            ),
          ),
        ],
      ),
    );
  }
}

/// Crisp architectural KPI tile with tabular mono numerals.
class AdminKpiCard extends StatelessWidget {
  final String title;
  final String value;
  final String? subtitle;
  final IconData icon;
  final AdminBadgeTone tone;
  final VoidCallback? onTap;

  const AdminKpiCard({
    super.key,
    required this.title,
    required this.value,
    this.subtitle,
    required this.icon,
    this.tone = AdminBadgeTone.info,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final accent = switch (tone) {
      AdminBadgeTone.positive => AdminTheme.positiveColor(context),
      AdminBadgeTone.danger => AdminTheme.dangerColor(context),
      AdminBadgeTone.neutral => cs.onSurfaceVariant,
      _ => cs.primary,
    };

    final content = Container(
      padding: const EdgeInsets.all(18),
      decoration: AdminTheme.cardDecoration(context),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  title,
                  style: Theme.of(context).textTheme.labelMedium,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
              Container(
                width: 34,
                height: 34,
                decoration: BoxDecoration(
                  color: accent.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Icon(icon, size: 18, color: accent),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            value,
            style: AdminTheme.monoStyle(
              context,
              fontSize: 26,
              fontWeight: FontWeight.w700,
            ),
          ),
          if (subtitle != null && subtitle!.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(
              subtitle!,
              style: Theme.of(context).textTheme.bodySmall,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
            ),
          ],
        ],
      ),
    );

    if (onTap == null) return content;
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: content,
      ),
    );
  }
}

/// Responsive master-detail layout: split 2-column on wide desktop (>= 1020px),
/// single-pane master OR detail with back header on narrow screens.
class AdminMasterDetailLayout extends StatelessWidget {
  final Widget master;
  final Widget? detail;
  final Widget emptyDetail;
  final bool hasSelection;
  final VoidCallback? onClearSelection;
  final int masterFlex;
  final int detailFlex;

  const AdminMasterDetailLayout({
    super.key,
    required this.master,
    required this.detail,
    required this.emptyDetail,
    required this.hasSelection,
    this.onClearSelection,
    this.masterFlex = 2,
    this.detailFlex = 3,
  });

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return LayoutBuilder(
      builder: (context, constraints) {
        final isWide = constraints.maxWidth >= 1020;
        if (isWide) {
          return Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Expanded(flex: masterFlex, child: master),
              VerticalDivider(width: 1, thickness: 1, color: cs.outlineVariant),
              Expanded(
                flex: detailFlex,
                child: hasSelection && detail != null ? detail! : emptyDetail,
              ),
            ],
          );
        }

        if (hasSelection && detail != null) {
          return Column(
            children: [
              Container(
                color: cs.surface,
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                child: Row(
                  children: [
                    TextButton.icon(
                      onPressed: onClearSelection,
                      icon: const Icon(Icons.arrow_back, size: 18),
                      label: const Text('Back to list'),
                    ),
                  ],
                ),
              ),
              Divider(height: 1, color: cs.outlineVariant),
              Expanded(child: detail!),
            ],
          );
        }
        return master;
      },
    );
  }
}

class AdminEmptyState extends StatelessWidget {
  final IconData icon;
  final String title;
  final String? message;
  final Widget? action;

  const AdminEmptyState({
    super.key,
    required this.icon,
    required this.title,
    this.message,
    this.action,
  });

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(32),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 400),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: 52,
                height: 52,
                decoration: BoxDecoration(
                  color: cs.surfaceContainerHighest,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: cs.outlineVariant),
                ),
                child: Icon(icon, size: 26, color: cs.onSurfaceVariant),
              ),
              const SizedBox(height: 14),
              Text(
                title,
                style: Theme.of(context).textTheme.titleMedium,
                textAlign: TextAlign.center,
              ),
              if (message != null) ...[
                const SizedBox(height: 6),
                Text(
                  message!,
                  style: Theme.of(context).textTheme.bodySmall,
                  textAlign: TextAlign.center,
                ),
              ],
              if (action != null) ...[
                const SizedBox(height: 16),
                action!,
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class AdminErrorBanner extends StatelessWidget {
  final String message;
  final VoidCallback? onRetry;

  const AdminErrorBanner({
    super.key,
    required this.message,
    this.onRetry,
  });

  @override
  Widget build(BuildContext context) {
    final danger = AdminTheme.dangerColor(context);
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        color: danger.withValues(alpha: 0.10),
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: danger.withValues(alpha: 0.35)),
      ),
      child: Row(
        children: [
          Icon(Icons.error_outline, size: 18, color: danger),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              message,
              style: TextStyle(fontSize: 13, color: danger),
            ),
          ),
          if (onRetry != null) ...[
            const SizedBox(width: 10),
            TextButton(onPressed: onRetry, child: const Text('Retry')),
          ],
        ],
      ),
    );
  }
}

/// Safe confirmation dialog with optional typed-phrase verification for destructive ops.
Future<bool> showAdminConfirmDialog(
  BuildContext context, {
  required String title,
  required String message,
  String confirmLabel = 'Confirm',
  bool destructive = false,
  String? requireTypedWord,
}) async {
  final ctrl = TextEditingController();
  try {
    final result = await showDialog<bool>(
      context: context,
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setModalState) {
            final canConfirm = requireTypedWord == null ||
                ctrl.text.trim().toLowerCase() ==
                    requireTypedWord.trim().toLowerCase();
            final danger = AdminTheme.dangerColor(ctx);
            return AlertDialog(
              title: Text(title),
              content: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 440),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(message, style: Theme.of(ctx).textTheme.bodyMedium),
                    if (requireTypedWord != null) ...[
                      const SizedBox(height: 16),
                      Text(
                        'Type "$requireTypedWord" to confirm:',
                        style: Theme.of(ctx).textTheme.labelMedium,
                      ),
                      const SizedBox(height: 8),
                      TextField(
                        controller: ctrl,
                        autofocus: true,
                        onChanged: (_) => setModalState(() {}),
                        decoration: InputDecoration(hintText: requireTypedWord),
                      ),
                    ],
                  ],
                ),
              ),
              actions: [
                TextButton(
                  onPressed: () => Navigator.pop(ctx, false),
                  child: const Text('Cancel'),
                ),
                FilledButton(
                  onPressed: canConfirm ? () => Navigator.pop(ctx, true) : null,
                  style: destructive
                      ? FilledButton.styleFrom(
                          backgroundColor: danger,
                          foregroundColor: Colors.white,
                        )
                      : null,
                  child: Text(confirmLabel),
                ),
              ],
            );
          },
        );
      },
    );
    return result == true;
  } finally {
    ctrl.dispose();
  }
}

/// Single canonical list of Akeko+ deep-link routes shared by Notifications,
/// Announcements, and Home Carousel.
class AdminAppRoutes {
  static const List<(String route, String label)> destinations = [
    ('', 'None (Open Dashboard / Home)'),
    ('/exam-prep', 'Exam Prep & CBT Workbench'),
    ('/tutor', 'AI Tutor & Note Studio'),
    ('/learning', 'Study Planner & Goals'),
    ('/career', 'AI Career Advisor'),
    ('/resume', 'ATS Resume Studio'),
    ('/interview', 'AI Mock Interview Room'),
    ('/opportunities', 'Scholarships & Opportunities'),
    ('/mentorship', 'Verified Mentors Directory'),
    ('/community', 'Study Groups & Community'),
    ('/cgpa', 'University CGPA Forecaster'),
    ('/credits', 'AI Credits & Subscriptions'),
    ('/settings', 'Profile & Settings'),
  ];
}
