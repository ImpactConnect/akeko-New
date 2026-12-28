import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'shared/admin_components.dart';
import 'shared/admin_theme.dart';
import 'overview/admin_overview_view.dart';
import 'exam_prep/exam_prep_dashboard.dart';
import 'syllabus/curriculum_templates_tab.dart';
import 'exam_prep/admin_challenges_studio_view.dart';
import 'users/users_management_view.dart';
import 'organizations/organizations_hub_view.dart';
import 'mentorship/mentor_applications_view.dart';
import 'credits/credits_management_view.dart';
import 'communications/growth_comms_hub_view.dart';
import 'community/community_moderation_hub_view.dart';
import 'ai_control/ai_control_center_view.dart';
import 'operations/operations_audit_hub_view.dart';

class AdminDashboard extends StatefulWidget {
  const AdminDashboard({super.key});

  @override
  State<AdminDashboard> createState() => _AdminDashboardState();
}

class _AdminDashboardState extends State<AdminDashboard> {
  final _db = FirebaseFirestore.instance;
  final _scaffoldKey = GlobalKey<ScaffoldState>();

  AdminSection _activeSection = AdminSection.overview;
  bool _sidebarCollapsed = false;

  // Lazy-mounted section cache so untouched workspaces don't run queries on boot,
  // while visited workspaces preserve state across tab switches.
  final Map<AdminSection, Widget> _mountedPages = {};

  // Live pending queue badges fetched via lightweight .count() aggregations
  Map<AdminSection, int> _badges = const {};

  @override
  void initState() {
    super.initState();
    _ensureMounted(AdminSection.overview);
    _refreshBadges();
  }

  void _ensureMounted(AdminSection section) {
    _mountedPages.putIfAbsent(section, () => _buildSectionPage(section));
  }

  Widget _buildSectionPage(AdminSection section) {
    return switch (section) {
      AdminSection.overview => AdminOverviewView(onNavigateSection: _selectSection),
      AdminSection.examBank => const ExamPrepDashboard(),
      AdminSection.curriculum => const CurriculumTemplatesTab(showPageHeader: true),
      AdminSection.challenges => const AdminChallengesStudioView(),
      AdminSection.users => const UsersManagementView(),
      AdminSection.organizations => const OrganizationsHubView(),
      AdminSection.mentorship => const MentorApplicationsView(),
      AdminSection.monetization => const CreditsManagementView(),
      AdminSection.growthComms => const GrowthCommsHubView(),
      AdminSection.community => const CommunityModerationHubView(),
      AdminSection.aiControl => const AiControlCenterView(),
      AdminSection.operations => const OperationsAuditHubView(),
    };
  }

  void _selectSection(AdminSection section) {
    setState(() {
      _ensureMounted(section);
      _activeSection = section;
    });
    if (_scaffoldKey.currentState?.isDrawerOpen == true) {
      Navigator.of(context).pop();
    }
  }

  Future<int> _safeCount(Query<Map<String, dynamic>> query) async {
    try {
      final snap = await query.count().get();
      return snap.count ?? 0;
    } catch (_) {
      return 0;
    }
  }

  Future<void> _refreshBadges() async {
    final counts = await Future.wait<int>([
      _safeCount(_db.collection('question_submissions').where('status', isEqualTo: 'pending')),
      _safeCount(_db.collection('mentor_applications').where('status', isEqualTo: 'pending')),
      _safeCount(_db.collection('moderation_reports').where('status', isEqualTo: 'pending')),
    ]);
    if (!mounted) return;
    setState(() {
      _badges = {
        AdminSection.examBank: counts[0],
        AdminSection.mentorship: counts[1],
        AdminSection.community: counts[2],
      };
    });
  }

  Future<void> _openQuickJump() async {
    final queryCtrl = TextEditingController();
    try {
      final chosen = await showDialog<AdminSection>(
        context: context,
        builder: (ctx) {
          return StatefulBuilder(
            builder: (ctx, setModalState) {
              final q = queryCtrl.text.trim().toLowerCase();
              final matches = AdminSection.values.where((s) {
                if (q.isEmpty) return true;
                return s.label.toLowerCase().contains(q) ||
                    s.groupName.toLowerCase().contains(q);
              }).toList();

              return AlertDialog(
                titlePadding: const EdgeInsets.fromLTRB(20, 18, 20, 8),
                contentPadding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
                title: TextField(
                  controller: queryCtrl,
                  autofocus: true,
                  onChanged: (_) => setModalState(() {}),
                  decoration: const InputDecoration(
                    hintText: 'Jump to workspace (e.g. Exam Bank, Sponsors, AI Control, Audit)...',
                    prefixIcon: Icon(Icons.search, size: 18),
                  ),
                ),
                content: SizedBox(
                  width: 480,
                  height: 360,
                  child: ListView.builder(
                    itemCount: matches.length,
                    itemBuilder: (_, i) {
                      final s = matches[i];
                      final badge = _badges[s] ?? 0;
                      return ListTile(
                        leading: Icon(s.icon, size: 20),
                        title: Text(s.label),
                        subtitle: Text(s.groupName, style: Theme.of(ctx).textTheme.bodySmall),
                        trailing: badge > 0
                            ? AdminStatusPill(label: '$badge pending', tone: AdminBadgeTone.warning)
                            : const Icon(Icons.chevron_right, size: 18),
                        onTap: () => Navigator.pop(ctx, s),
                      );
                    },
                  ),
                ),
              );
            },
          );
        },
      );
      if (chosen != null) _selectSection(chosen);
    } finally {
      queryCtrl.dispose();
    }
  }

  Future<void> _logout() async {
    final confirmed = await showAdminConfirmDialog(
      context,
      title: 'Sign Out of Admin Console',
      message: 'Are you sure you want to end your current administrator session?',
      confirmLabel: 'Sign Out',
      destructive: true,
    );
    if (confirmed) {
      await FirebaseAuth.instance.signOut();
    }
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final currentUser = FirebaseAuth.instance.currentUser;
    final sections = AdminSection.values;
    final activeIdx = sections.indexOf(_activeSection);

    return CallbackShortcuts(
      bindings: {
        const SingleActivator(LogicalKeyboardKey.keyK, meta: true): _openQuickJump,
        const SingleActivator(LogicalKeyboardKey.keyK, control: true): _openQuickJump,
      },
      child: Focus(
        autofocus: true,
        child: LayoutBuilder(
          builder: (context, constraints) {
            final isDesktop = constraints.maxWidth >= 960;

            return Scaffold(
              key: _scaffoldKey,
              drawer: isDesktop
                  ? null
                  : Drawer(
                      width: 264,
                      backgroundColor: AdminTheme.sidebarBg(context),
                      child: _buildSidebar(context, collapsed: false, currentUser: currentUser),
                    ),
              body: Row(
                children: [
                  if (isDesktop)
                    AnimatedContainer(
                      duration: const Duration(milliseconds: 160),
                      width: _sidebarCollapsed ? 76 : 248,
                      color: AdminTheme.sidebarBg(context),
                      child: _buildSidebar(
                        context,
                        collapsed: _sidebarCollapsed,
                        currentUser: currentUser,
                      ),
                    ),
                  Expanded(
                    child: Column(
                      children: [
                        // Global Top Utility Bar
                        Container(
                          height: 54,
                          padding: const EdgeInsets.symmetric(horizontal: 16),
                          decoration: BoxDecoration(
                            color: cs.surface,
                            border: Border(
                              bottom: BorderSide(color: cs.outlineVariant, width: 1),
                            ),
                          ),
                          child: Row(
                            children: [
                              if (!isDesktop)
                                IconButton(
                                  tooltip: 'Open navigation menu',
                                  onPressed: () => _scaffoldKey.currentState?.openDrawer(),
                                  icon: const Icon(Icons.menu),
                                )
                              else
                                IconButton(
                                  tooltip: _sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar',
                                  onPressed: () =>
                                      setState(() => _sidebarCollapsed = !_sidebarCollapsed),
                                  icon: Icon(
                                    _sidebarCollapsed
                                        ? Icons.menu_open_rounded
                                        : Icons.chevron_left_rounded,
                                  ),
                                ),
                              const SizedBox(width: 8),
                              Text(
                                _activeSection.groupName,
                                style: Theme.of(context).textTheme.bodySmall,
                              ),
                              Padding(
                                padding: const EdgeInsets.symmetric(horizontal: 6),
                                child: Icon(
                                  Icons.chevron_right,
                                  size: 15,
                                  color: cs.onSurfaceVariant,
                                ),
                              ),
                              Expanded(
                                child: Text(
                                  _activeSection.label,
                                  style: Theme.of(context).textTheme.titleSmall,
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ),
                              // Quick Jump Button
                              OutlinedButton.icon(
                                onPressed: _openQuickJump,
                                icon: const Icon(Icons.search, size: 16),
                                label: Text(isDesktop ? 'Quick Jump  ⌘K' : 'Jump'),
                                style: OutlinedButton.styleFrom(
                                  minimumSize: const Size(44, 36),
                                  padding: const EdgeInsets.symmetric(horizontal: 12),
                                ),
                              ),
                              const SizedBox(width: 8),
                              IconButton(
                                tooltip: 'Refresh pending badges',
                                onPressed: _refreshBadges,
                                icon: const Icon(Icons.sync, size: 19),
                              ),
                              ValueListenableBuilder<ThemeMode>(
                                valueListenable: AdminThemeController.instance,
                                builder: (context, mode, _) {
                                  final isDark = mode == ThemeMode.dark;
                                  return IconButton(
                                    tooltip: isDark ? 'Switch to light mode' : 'Switch to dark mode',
                                    onPressed: () => AdminThemeController.instance.toggle(),
                                    icon: Icon(
                                      isDark
                                          ? Icons.light_mode_outlined
                                          : Icons.dark_mode_outlined,
                                      size: 19,
                                    ),
                                  );
                                },
                              ),
                            ],
                          ),
                        ),
                        // Workspace Content (Lazy-cached IndexedStack)
                        Expanded(
                          child: IndexedStack(
                            index: activeIdx,
                            children: sections.map((s) {
                              return _mountedPages[s] ?? const SizedBox.shrink();
                            }).toList(),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            );
          },
        ),
      ),
    );
  }

  Widget _buildSidebar(
    BuildContext context, {
    required bool collapsed,
    required User? currentUser,
  }) {
    const groups = ['Command', 'Academics', 'Ecosystem', 'Platform & Ops'];
    final emailName = currentUser?.email?.split('@').first ?? 'Admin';

    return SafeArea(
      child: Column(
        children: [
          // Brand Header
          Padding(
            padding: EdgeInsets.symmetric(
              horizontal: collapsed ? 12 : 18,
              vertical: 16,
            ),
            child: Row(
              mainAxisAlignment:
                  collapsed ? MainAxisAlignment.center : MainAxisAlignment.start,
              children: [
                Container(
                  width: 36,
                  height: 36,
                  decoration: BoxDecoration(
                    color: const Color(0xFF0A6BB5),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: const Icon(
                    Icons.admin_panel_settings_outlined,
                    color: Colors.white,
                    size: 20,
                  ),
                ),
                if (!collapsed) ...[
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Akeko+ Admin',
                          style: TextStyle(
                            fontFamily: AdminTheme.headingFont,
                            color: Colors.white,
                            fontSize: 17,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        Text(
                          emailName,
                          style: const TextStyle(
                            color: Color(0xFF9FB0C7),
                            fontSize: 12,
                          ),
                          overflow: TextOverflow.ellipsis,
                        ),
                      ],
                    ),
                  ),
                ],
              ],
            ),
          ),
          const Divider(height: 1, color: Color(0xFF1D2C42)),

          // Grouped Destinations
          Expanded(
            child: ListView(
              padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 10),
              children: [
                for (final group in groups) ...[
                  if (!collapsed)
                    Padding(
                      padding: const EdgeInsets.fromLTRB(10, 12, 10, 6),
                      child: Text(
                        group,
                        style: const TextStyle(
                          color: Color(0xFF7B90AD),
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    )
                  else
                    const SizedBox(height: 8),
                  ...AdminSection.values
                      .where((s) => s.groupName == group)
                      .map((section) {
                    final selected = _activeSection == section;
                    final badge = _badges[section] ?? 0;

                    return Padding(
                      padding: const EdgeInsets.only(bottom: 3),
                      child: Tooltip(
                        message: collapsed ? section.label : '',
                        child: InkWell(
                          onTap: () => _selectSection(section),
                          borderRadius: BorderRadius.circular(8),
                          child: Container(
                            height: 42,
                            padding: EdgeInsets.symmetric(
                              horizontal: collapsed ? 0 : 12,
                            ),
                            decoration: BoxDecoration(
                              color: selected
                                  ? const Color(0xFF0A6BB5)
                                  : Colors.transparent,
                              borderRadius: BorderRadius.circular(8),
                            ),
                            child: Row(
                              mainAxisAlignment: collapsed
                                  ? MainAxisAlignment.center
                                  : MainAxisAlignment.start,
                              children: [
                                Stack(
                                  clipBehavior: Clip.none,
                                  children: [
                                    Icon(
                                      section.icon,
                                      size: 19,
                                      color: selected
                                          ? Colors.white
                                          : const Color(0xFFBFD0E5),
                                    ),
                                    if (collapsed && badge > 0)
                                      Positioned(
                                        right: -5,
                                        top: -4,
                                        child: Container(
                                          width: 8,
                                          height: 8,
                                          decoration: const BoxDecoration(
                                            color: Color(0xFF58B4FF),
                                            shape: BoxShape.circle,
                                          ),
                                        ),
                                      ),
                                  ],
                                ),
                                if (!collapsed) ...[
                                  const SizedBox(width: 11),
                                  Expanded(
                                    child: Text(
                                      section.shortLabel,
                                      style: TextStyle(
                                        color: selected
                                            ? Colors.white
                                            : const Color(0xFFD5E1F0),
                                        fontSize: 13,
                                        fontWeight: selected
                                            ? FontWeight.w600
                                            : FontWeight.w500,
                                      ),
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                  ),
                                  if (badge > 0)
                                    Container(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 7,
                                        vertical: 2,
                                      ),
                                      decoration: BoxDecoration(
                                        color: selected
                                            ? Colors.white.withValues(alpha: 0.22)
                                            : const Color(0xFF1E324D),
                                        borderRadius: BorderRadius.circular(10),
                                      ),
                                      child: Text(
                                        badge > 99 ? '99+' : '$badge',
                                        style: const TextStyle(
                                          fontFamily: AdminTheme.monoFont,
                                          color: Colors.white,
                                          fontSize: 11,
                                          fontWeight: FontWeight.w600,
                                        ),
                                      ),
                                    ),
                                ],
                              ],
                            ),
                          ),
                        ),
                      ),
                    );
                  }),
                ],
              ],
            ),
          ),

          // Footer Sign Out
          const Divider(height: 1, color: Color(0xFF1D2C42)),
          Padding(
            padding: const EdgeInsets.all(10),
            child: InkWell(
              onTap: _logout,
              borderRadius: BorderRadius.circular(8),
              child: Container(
                height: 42,
                padding: EdgeInsets.symmetric(horizontal: collapsed ? 0 : 12),
                child: Row(
                  mainAxisAlignment: collapsed
                      ? MainAxisAlignment.center
                      : MainAxisAlignment.start,
                  children: [
                    const Icon(Icons.logout, size: 18, color: Color(0xFF9FB0C7)),
                    if (!collapsed) ...[
                      const SizedBox(width: 10),
                      const Text(
                        'Sign Out',
                        style: TextStyle(
                          color: Color(0xFFBFD0E5),
                          fontSize: 13,
                          fontWeight: FontWeight.w500,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
