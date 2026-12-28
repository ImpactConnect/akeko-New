import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import '../shared/admin_components.dart';
import '../shared/admin_theme.dart';

/// Executive KPI Overview powered by Firestore server-side `.count()`
/// aggregations (eliminating unbounded full-collection scans on page open).
class AdminOverviewView extends StatefulWidget {
  final ValueChanged<AdminSection>? onNavigateSection;

  const AdminOverviewView({super.key, this.onNavigateSection});

  @override
  State<AdminOverviewView> createState() => _AdminOverviewViewState();
}

class _AdminOverviewViewState extends State<AdminOverviewView> {
  final _db = FirebaseFirestore.instance;
  bool _loading = true;
  String? _error;
  DateTime? _lastSyncedAt;

  // User & Persona Counts
  int _totalUsers = 0;
  int _studentsCount = 0;
  int _parentsCount = 0;
  int _mentorsCount = 0;
  int _sponsorsCount = 0;
  int _teachersCount = 0;
  int _instAdminsCount = 0;
  int _adminsCount = 0;

  // Ecosystem Counts
  int _totalInstitutions = 0;
  int _verifiedInstitutions = 0;
  int _activeParentLinks = 0;
  int _activeSubscriptions = 0;
  int _activeOpportunities = 0;
  int _studyGroupsCount = 0;

  // Action Queues ("Needs Attention")
  int _pendingMentors = 0;
  int _pendingSubmissions = 0;
  int _openReports = 0;
  int _recentErrors = 0;
  int _feedbackCount = 0;

  @override
  void initState() {
    super.initState();
    _loadMetrics();
  }

  Future<int> _safeCount(Query<Map<String, dynamic>> query) async {
    try {
      final snap = await query.count().get();
      return snap.count ?? 0;
    } catch (_) {
      return 0;
    }
  }

  Future<void> _loadMetrics() async {
    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final counts = await Future.wait<int>([
        _safeCount(_db.collection('users')),
        _safeCount(_db.collection('users').where('role', isEqualTo: 'student')),
        _safeCount(_db.collection('users').where('role', isEqualTo: 'parent')),
        _safeCount(_db.collection('users').where('role', isEqualTo: 'mentor')),
        _safeCount(_db.collection('users').where('role', isEqualTo: 'sponsor')),
        _safeCount(_db.collection('users').where('role', isEqualTo: 'teacher')),
        _safeCount(_db.collection('users').where('role', isEqualTo: 'institution_admin')),
        _safeCount(_db.collection('users').where('role', isEqualTo: 'admin')),
        _safeCount(_db.collection('institutions')),
        _safeCount(_db.collection('institutions').where('verificationStatus', isEqualTo: 'verified')),
        _safeCount(_db.collection('parent_child_links').where('status', isEqualTo: 'active')),
        _safeCount(_db.collection('subscriptions').where('status', isEqualTo: 'active')),
        _safeCount(_db.collection('opportunities').where('status', isEqualTo: 'active')),
        _safeCount(_db.collection('communityHubs')),
        _safeCount(_db.collection('mentor_applications').where('status', isEqualTo: 'pending')),
        _safeCount(_db.collection('question_submissions').where('status', isEqualTo: 'pending')),
        _safeCount(_db.collection('moderation_reports').where('status', isEqualTo: 'pending')),
        _safeCount(_db.collection('user_logs').where('type', isEqualTo: 'error')),
        _safeCount(_db.collection('feedback')),
      ]);

      if (!mounted) return;
      setState(() {
        _totalUsers = counts[0];
        _studentsCount = counts[1];
        _parentsCount = counts[2];
        _mentorsCount = counts[3];
        _sponsorsCount = counts[4];
        _teachersCount = counts[5];
        _instAdminsCount = counts[6];
        _adminsCount = counts[7];
        _totalInstitutions = counts[8];
        _verifiedInstitutions = counts[9];
        _activeParentLinks = counts[10];
        _activeSubscriptions = counts[11];
        _activeOpportunities = counts[12];
        _studyGroupsCount = counts[13];
        _pendingMentors = counts[14];
        _pendingSubmissions = counts[15];
        _openReports = counts[16];
        _recentErrors = counts[17];
        _feedbackCount = counts[18];
        _lastSyncedAt = DateTime.now();
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = 'Failed to load executive metrics: $e';
        _loading = false;
      });
    }
  }

  void _go(AdminSection section) => widget.onNavigateSection?.call(section);

  @override
  Widget build(BuildContext context) {
    final pilotInstitutions = (_totalInstitutions - _verifiedInstitutions).clamp(0, _totalInstitutions);
    final totalActionItems = _pendingMentors + _pendingSubmissions + _openReports + pilotInstitutions;

    return Column(
      children: [
        AdminPageHeader(
          title: 'Executive Overview',
          subtitle: _lastSyncedAt != null
              ? 'Server-aggregated ecosystem KPIs across Web & Mobile · Synced ${_lastSyncedAt!.hour.toString().padLeft(2, '0')}:${_lastSyncedAt!.minute.toString().padLeft(2, '0')}'
              : 'Server-aggregated ecosystem KPIs across Web & Mobile',
          actions: [
            FilledButton.icon(
              onPressed: _loading ? null : _loadMetrics,
              icon: const Icon(Icons.refresh, size: 17),
              label: const Text('Refresh Metrics'),
            ),
          ],
        ),
        Expanded(
          child: RefreshIndicator(
            onRefresh: _loadMetrics,
            child: SingleChildScrollView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.all(24),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (_error != null) ...[
                    AdminErrorBanner(message: _error!, onRetry: _loadMetrics),
                    const SizedBox(height: 16),
                  ],
                  if (_loading)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 80),
                      child: Center(child: CircularProgressIndicator()),
                    )
                  else ...[
                    // 1. Needs Attention Queue Strip
                    if (totalActionItems > 0) ...[
                      _buildAttentionStrip(context, pilotInstitutions),
                      const SizedBox(height: 24),
                    ],

                    // 2. Primary KPI Grid (Responsive LayoutBuilder)
                    LayoutBuilder(
                      builder: (context, constraints) {
                        final cols = constraints.maxWidth >= 1120
                            ? 4
                            : constraints.maxWidth >= 700
                                ? 2
                                : 1;
                        const spacing = 16.0;
                        final cardWidth = (constraints.maxWidth - (spacing * (cols - 1))) / cols;
                        return Wrap(
                          spacing: spacing,
                          runSpacing: spacing,
                          children: [
                            SizedBox(
                              width: cardWidth,
                              child: AdminKpiCard(
                                title: 'Total Platform Users',
                                value: '$_totalUsers',
                                subtitle: '$_studentsCount students · $_parentsCount parents · $_mentorsCount mentors',
                                icon: Icons.people_outline,
                                onTap: () => _go(AdminSection.users),
                              ),
                            ),
                            SizedBox(
                              width: cardWidth,
                              child: AdminKpiCard(
                                title: 'Schools & Sponsors',
                                value: '$_totalInstitutions / $_sponsorsCount',
                                subtitle: '$_verifiedInstitutions verified schools · $pilotInstitutions pilot · $_sponsorsCount sponsors',
                                icon: Icons.apartment_outlined,
                                tone: AdminBadgeTone.positive,
                                onTap: () => _go(AdminSection.organizations),
                              ),
                            ),
                            SizedBox(
                              width: cardWidth,
                              child: AdminKpiCard(
                                title: 'Active Subscriptions',
                                value: '$_activeSubscriptions',
                                subtitle: '$_activeParentLinks active family links',
                                icon: Icons.monetization_on_outlined,
                                tone: AdminBadgeTone.info,
                                onTap: () => _go(AdminSection.monetization),
                              ),
                            ),
                            SizedBox(
                              width: cardWidth,
                              child: AdminKpiCard(
                                title: 'Community & Opportunities',
                                value: '$_studyGroupsCount / $_activeOpportunities',
                                subtitle: '$_studyGroupsCount study hubs · $_activeOpportunities active opportunities',
                                icon: Icons.forum_outlined,
                                tone: AdminBadgeTone.positive,
                                onTap: () => _go(AdminSection.community),
                              ),
                            ),
                          ],
                        );
                      },
                    ),
                    const SizedBox(height: 24),

                    // 3. Responsive 2-Column Breakdown: Role Distribution + Operational Health
                    LayoutBuilder(
                      builder: (context, constraints) {
                        final wide = constraints.maxWidth >= 900;
                        final personaCard = _buildPersonaCard(context);
                        final opsCard = _buildOperationsCard(context, pilotInstitutions);
                        if (!wide) {
                          return Column(
                            children: [
                              personaCard,
                              const SizedBox(height: 16),
                              opsCard,
                            ],
                          );
                        }
                        return Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Expanded(child: personaCard),
                            const SizedBox(width: 20),
                            Expanded(child: opsCard),
                          ],
                        );
                      },
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildAttentionStrip(BuildContext context, int pilotInstitutions) {
    final cs = Theme.of(context).colorScheme;
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: AdminTheme.cardDecoration(
        context,
        borderColor: cs.primary.withValues(alpha: 0.35),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.notifications_active_outlined, size: 18, color: cs.primary),
              const SizedBox(width: 8),
              Text(
                'Needs Admin Review',
                style: Theme.of(context).textTheme.titleSmall,
              ),
            ],
          ),
          const SizedBox(height: 12),
          Wrap(
            spacing: 10,
            runSpacing: 10,
            children: [
              if (_pendingMentors > 0)
                OutlinedButton.icon(
                  onPressed: () => _go(AdminSection.mentorship),
                  icon: const Icon(Icons.verified_user_outlined, size: 16),
                  label: Text('$_pendingMentors Pending Mentor Apps'),
                ),
              if (_pendingSubmissions > 0)
                OutlinedButton.icon(
                  onPressed: () => _go(AdminSection.examBank),
                  icon: const Icon(Icons.library_add_check_outlined, size: 16),
                  label: Text('$_pendingSubmissions Question Pack Submissions'),
                ),
              if (_openReports > 0)
                OutlinedButton.icon(
                  onPressed: () => _go(AdminSection.community),
                  icon: const Icon(Icons.flag_outlined, size: 16),
                  label: Text('$_openReports Open Moderation Reports'),
                ),
              if (pilotInstitutions > 0)
                OutlinedButton.icon(
                  onPressed: () => _go(AdminSection.organizations),
                  icon: const Icon(Icons.apartment_outlined, size: 16),
                  label: Text('$pilotInstitutions Pilot Schools to Verify'),
                ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildPersonaCard(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final rows = <(String, int, IconData)>[
      ('Students', _studentsCount, Icons.school_outlined),
      ('Parents / Guardians', _parentsCount, Icons.family_restroom_outlined),
      ('Verified Mentors', _mentorsCount, Icons.verified_user_outlined),
      ('Sponsors & Foundations', _sponsorsCount, Icons.volunteer_activism_outlined),
      ('Institution Admins', _instAdminsCount, Icons.apartment_outlined),
      ('Teachers', _teachersCount, Icons.cast_for_education_outlined),
      ('Platform Admins', _adminsCount, Icons.admin_panel_settings_outlined),
    ];

    return Container(
      padding: const EdgeInsets.all(20),
      decoration: AdminTheme.cardDecoration(context),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Persona Distribution',
            style: AdminTheme.headingStyle(context, fontSize: 18),
          ),
          const SizedBox(height: 4),
          Text(
            'Live server counts across all registered Akeko+ roles.',
            style: Theme.of(context).textTheme.bodySmall,
          ),
          const SizedBox(height: 16),
          ...rows.map((row) {
            final pct = _totalUsers > 0 ? (row.$2 / _totalUsers).clamp(0.0, 1.0) : 0.0;
            return Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Icon(row.$3, size: 16, color: cs.onSurfaceVariant),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          row.$1,
                          style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                                fontWeight: FontWeight.w500,
                              ),
                        ),
                      ),
                      Text(
                        '${row.$2} (${(pct * 100).toStringAsFixed(0)}%)',
                        style: AdminTheme.monoStyle(
                          context,
                          fontSize: 12,
                          color: cs.onSurfaceVariant,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(4),
                    child: LinearProgressIndicator(
                      value: pct,
                      minHeight: 6,
                      backgroundColor: cs.surfaceContainerHighest,
                      valueColor: AlwaysStoppedAnimation(cs.primary),
                    ),
                  ),
                ],
              ),
            );
          }),
        ],
      ),
    );
  }

  Widget _buildOperationsCard(BuildContext context, int pilotInstitutions) {
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: AdminTheme.cardDecoration(context),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Operational Health & Quick Jump',
            style: AdminTheme.headingStyle(context, fontSize: 18),
          ),
          const SizedBox(height: 4),
          Text(
            'Direct shortcuts into daily operations and triage queues.',
            style: Theme.of(context).textTheme.bodySmall,
          ),
          const SizedBox(height: 16),
          _opsRow(
            context,
            label: 'Client Error Logs',
            value: '$_recentErrors',
            tone: _recentErrors > 0 ? AdminBadgeTone.danger : AdminBadgeTone.positive,
            onTap: () => _go(AdminSection.operations),
          ),
          const Divider(height: 20),
          _opsRow(
            context,
            label: 'User Feedback Submissions',
            value: '$_feedbackCount',
            tone: AdminBadgeTone.info,
            onTap: () => _go(AdminSection.operations),
          ),
          const Divider(height: 20),
          _opsRow(
            context,
            label: 'Pending Mentor Applications',
            value: '$_pendingMentors',
            tone: _pendingMentors > 0 ? AdminBadgeTone.warning : AdminBadgeTone.positive,
            onTap: () => _go(AdminSection.mentorship),
          ),
          const Divider(height: 20),
          _opsRow(
            context,
            label: 'Pending Question Packs',
            value: '$_pendingSubmissions',
            tone: _pendingSubmissions > 0 ? AdminBadgeTone.warning : AdminBadgeTone.positive,
            onTap: () => _go(AdminSection.examBank),
          ),
          const Divider(height: 20),
          _opsRow(
            context,
            label: 'Open Moderation Reports',
            value: '$_openReports',
            tone: _openReports > 0 ? AdminBadgeTone.danger : AdminBadgeTone.positive,
            onTap: () => _go(AdminSection.community),
          ),
          const SizedBox(height: 20),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              FilledButton.tonalIcon(
                onPressed: () => _go(AdminSection.aiControl),
                icon: const Icon(Icons.tune_outlined, size: 16),
                label: const Text('AI Control Center'),
              ),
              OutlinedButton.icon(
                onPressed: () => _go(AdminSection.growthComms),
                icon: const Icon(Icons.campaign_outlined, size: 16),
                label: const Text('Send Broadcast'),
              ),
              OutlinedButton.icon(
                onPressed: () => _go(AdminSection.curriculum),
                icon: const Icon(Icons.menu_book_outlined, size: 16),
                label: const Text('Curriculum Builder'),
              ),
              OutlinedButton.icon(
                onPressed: () => _go(AdminSection.challenges),
                icon: const Icon(Icons.emoji_events_outlined, size: 16),
                label: const Text('Live Challenges'),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _opsRow(
    BuildContext context, {
    required String label,
    required String value,
    required AdminBadgeTone tone,
    required VoidCallback onTap,
  }) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(8),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 4, horizontal: 4),
        child: Row(
          children: [
            Expanded(
              child: Text(
                label,
                style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                      fontWeight: FontWeight.w500,
                    ),
              ),
            ),
            AdminStatusPill(label: value, tone: tone),
            const SizedBox(width: 8),
            Icon(
              Icons.chevron_right,
              size: 18,
              color: Theme.of(context).colorScheme.onSurfaceVariant,
            ),
          ],
        ),
      ),
    );
  }
}
