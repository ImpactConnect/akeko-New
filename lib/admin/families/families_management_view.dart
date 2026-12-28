import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:intl/intl.dart';
import '../shared/admin_components.dart';
import '../shared/admin_theme.dart';

/// Overhauled Families Management View:
/// - Mirrors guardrail edits (`restrictCommunityDm`, `examFocusMode`, `accountPaused`)
///   to BOTH `parent_child_links` AND `users/{childUid}.parentGuardrails` via
///   `manageAdminOperations('update_child_guardrails')`
/// - Fixes expired 24-hour family invite codes labeling + adds Revoke action + search/filter on Tab 2
/// - Bounded streams cached in `initState` (no rebuild thrashing)
class FamiliesManagementView extends StatefulWidget {
  const FamiliesManagementView({super.key});

  @override
  State<FamiliesManagementView> createState() => _FamiliesManagementViewState();
}

class _FamiliesManagementViewState extends State<FamiliesManagementView>
    with SingleTickerProviderStateMixin {
  final _db = FirebaseFirestore.instance;
  final _functions = FirebaseFunctions.instanceFor(region: 'us-central1');
  late final TabController _tabCtrl;
  final _searchCtrl = TextEditingController();

  String _searchQuery = '';
  String _statusFilter = 'All';

  late Stream<QuerySnapshot<Map<String, dynamic>>> _linksStream;
  late Stream<QuerySnapshot<Map<String, dynamic>>> _codesStream;

  @override
  void initState() {
    super.initState();
    _tabCtrl = TabController(length: 2, vsync: this);
    _initStreams();
  }

  void _initStreams() {
    _linksStream = _db.collection('parent_child_links').limit(120).snapshots();
    _codesStream = _db.collection('family_invite_codes').limit(120).snapshots();
  }

  @override
  void dispose() {
    _tabCtrl.dispose();
    _searchCtrl.dispose();
    super.dispose();
  }

  String _fmtDate(dynamic raw) {
    if (raw is Timestamp) return DateFormat('MMM d, yyyy HH:mm').format(raw.toDate());
    return '—';
  }

  Future<void> _editGuardrails(String linkId, Map<String, dynamic> data) async {
    final allowanceCtrl = TextEditingController(
      text: '${data['weeklyCreditAllowance'] ?? 100}',
    );
    final perms = (data['permissions'] as Map?) ?? {};
    final guardrails = (data['guardrails'] as Map?) ?? {};
    bool restrictDm = guardrails['restrictCommunityDm'] == true || perms['restrictCommunityDm'] == true;
    bool examFocus = guardrails['examFocusMode'] == true || perms['examFocusMode'] == true;
    bool paused = guardrails['accountPaused'] == true || perms['accountPaused'] == true;

    try {
      final saved = await showDialog<bool>(
        context: context,
        builder: (ctx) => StatefulBuilder(
          builder: (ctx, setModalState) => AlertDialog(
            title: Text('Guardrails — ${data['childName'] ?? 'Scholar'}'),
            content: SizedBox(
              width: 440,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    'Changes mirror automatically to users/{childUid}.parentGuardrails so Firestore rules enforce DM restrictions immediately.',
                    style: Theme.of(ctx).textTheme.bodySmall,
                  ),
                  const SizedBox(height: 14),
                  TextField(
                    controller: allowanceCtrl,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(
                      labelText: 'Weekly Credit Allowance',
                    ),
                  ),
                  const SizedBox(height: 8),
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    title: const Text('Restrict Community Direct Messages'),
                    value: restrictDm,
                    onChanged: (v) => setModalState(() => restrictDm = v),
                  ),
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    title: const Text('Exam Focus Mode'),
                    value: examFocus,
                    onChanged: (v) => setModalState(() => examFocus = v),
                  ),
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    title: const Text('Pause Child Account'),
                    value: paused,
                    onChanged: (v) => setModalState(() => paused = v),
                  ),
                ],
              ),
            ),
            actions: [
              TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
              FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Save Guardrails')),
            ],
          ),
        ),
      );

      if (saved == true) {
        final allowance = int.tryParse(allowanceCtrl.text.trim()) ?? 100;
        await _functions.httpsCallable('manageAdminOperations').call({
          'action': 'update_child_guardrails',
          'linkId': linkId,
          'weeklyCreditAllowance': allowance.clamp(0, 100000),
          'restrictCommunityDm': restrictDm,
          'examFocusMode': examFocus,
          'accountPaused': paused,
        });
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Guardrails updated & mirrored to child account.')),
          );
        }
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to save guardrails: $e')),
        );
      }
    } finally {
      allowanceCtrl.dispose();
    }
  }

  Future<void> _toggleLinkStatus(String linkId, String currentStatus) async {
    final next = currentStatus == 'active' ? 'revoked' : 'active';
    final ok = await showAdminConfirmDialog(
      context,
      title: next == 'revoked' ? 'Revoke Parent-Child Link?' : 'Restore Parent-Child Link?',
      message: next == 'revoked'
          ? 'Revoking this link will remove parent oversight access until re-linked.'
          : 'This will restore active parent oversight for this child.',
      confirmLabel: next == 'revoked' ? 'Revoke' : 'Restore',
      destructive: next == 'revoked',
    );
    if (!ok) return;

    try {
      await _db.collection('parent_child_links').doc(linkId).update({
        'status': next,
        'updatedAt': FieldValue.serverTimestamp(),
      });
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Status update failed: $e')),
        );
      }
    }
  }

  Future<void> _revokeInviteCode(String codeId) async {
    final ok = await showAdminConfirmDialog(
      context,
      title: 'Revoke Invite Code $codeId?',
      message: 'This permanently removes the family invite code so it can no longer be redeemed.',
      confirmLabel: 'Revoke Code',
      destructive: true,
    );
    if (!ok) return;

    try {
      await _functions.httpsCallable('manageAdminOperations').call({
        'action': 'revoke_family_invite_code',
        'codeId': codeId,
      });
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Revoked invite code $codeId.')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to revoke invite code: $e')),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Column(
      children: [
        Container(
          color: cs.surface,
          padding: const EdgeInsets.fromLTRB(20, 12, 20, 0),
          child: Column(
            children: [
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _searchCtrl,
                      onChanged: (v) => setState(() => _searchQuery = v.trim().toLowerCase()),
                      decoration: const InputDecoration(
                        hintText: 'Search parent, child name, UID, or family invite code...',
                        prefixIcon: Icon(Icons.search, size: 18),
                      ),
                    ),
                  ),
                  const SizedBox(width: 12),
                  SizedBox(
                    width: 160,
                    child: DropdownButtonFormField<String>(
                      value: _statusFilter,
                      decoration: const InputDecoration(labelText: 'Status'),
                      items: const ['All', 'active', 'revoked']
                          .map((s) => DropdownMenuItem(value: s, child: Text(s.toUpperCase())))
                          .toList(),
                      onChanged: (v) {
                        if (v != null) setState(() => _statusFilter = v);
                      },
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Align(
                alignment: Alignment.centerLeft,
                child: TabBar(
                  controller: _tabCtrl,
                  isScrollable: true,
                  tabAlignment: TabAlignment.start,
                  tabs: const [
                    Tab(text: 'Parent-Child Links & Guardrails'),
                    Tab(text: 'Family Invite Codes'),
                  ],
                ),
              ),
            ],
          ),
        ),
        Expanded(
          child: TabBarView(
            controller: _tabCtrl,
            children: [
              _buildLinksTab(),
              _buildInviteCodesTab(),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildLinksTab() {
    return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
      stream: _linksStream,
      builder: (context, snap) {
        if (snap.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }
        if (snap.hasError) {
          return Padding(
            padding: const EdgeInsets.all(20),
            child: AdminErrorBanner(message: 'Failed to load family links: ${snap.error}'),
          );
        }
        final docs = (snap.data?.docs ?? []).where((doc) {
          final d = doc.data();
          final st = (d['status'] ?? 'active').toString();
          if (_statusFilter != 'All' && st != _statusFilter) return false;
          if (_searchQuery.isEmpty) return true;
          final hay = [d['parentName'], d['parentEmail'], d['childName'], d['parentUid'], d['childUid']]
              .whereType<String>()
              .join(' ')
              .toLowerCase();
          return hay.contains(_searchQuery);
        }).toList();

        if (docs.isEmpty) {
          return const AdminEmptyState(
            icon: Icons.family_restroom_outlined,
            title: 'No parent-child links found',
          );
        }

        return ListView.separated(
          padding: const EdgeInsets.all(20),
          itemCount: docs.length,
          separatorBuilder: (_, __) => const SizedBox(height: 10),
          itemBuilder: (context, i) {
            final doc = docs[i];
            final d = doc.data();
            final status = (d['status'] ?? 'active').toString();
            final perms = (d['permissions'] as Map?) ?? {};
            final guard = (d['guardrails'] as Map?) ?? {};
            final dmRestricted = guard['restrictCommunityDm'] == true || perms['restrictCommunityDm'] == true;
            final linkType = (d['linkType'] ?? 'linked').toString();

            return Container(
              padding: const EdgeInsets.all(16),
              decoration: AdminTheme.cardDecoration(context),
              child: Wrap(
                spacing: 16,
                runSpacing: 12,
                alignment: WrapAlignment.spaceBetween,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Wrap(
                        spacing: 8,
                        runSpacing: 6,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          Text(
                            '${d['parentName'] ?? d['parentUid']} → ${d['childName'] ?? d['childUid']}',
                            style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15),
                          ),
                          AdminStatusPill(
                            label: status,
                            tone: status == 'active' ? AdminBadgeTone.positive : AdminBadgeTone.neutral,
                          ),
                          AdminStatusPill(label: linkType, tone: AdminBadgeTone.info),
                          if (dmRestricted)
                            const AdminStatusPill(
                              label: 'DM Restricted',
                              tone: AdminBadgeTone.warning,
                              icon: Icons.shield_outlined,
                            ),
                        ],
                      ),
                      const SizedBox(height: 4),
                      Text(
                        'Weekly Allowance: ${d['weeklyCreditAllowance'] ?? 100} cr · Updated: ${_fmtDate(d['updatedAt'] ?? d['createdAt'])}',
                        style: Theme.of(context).textTheme.bodySmall,
                      ),
                    ],
                  ),
                  Wrap(
                    spacing: 8,
                    children: [
                      OutlinedButton.icon(
                        onPressed: () => _editGuardrails(doc.id, d),
                        icon: const Icon(Icons.tune_outlined, size: 16),
                        label: const Text('Guardrails'),
                      ),
                      TextButton(
                        onPressed: () => _toggleLinkStatus(doc.id, status),
                        child: Text(status == 'active' ? 'Revoke' : 'Restore'),
                      ),
                    ],
                  ),
                ],
              ),
            );
          },
        );
      },
    );
  }

  Widget _buildInviteCodesTab() {
    return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
      stream: _codesStream,
      builder: (context, snap) {
        if (snap.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }
        if (snap.hasError) {
          return Padding(
            padding: const EdgeInsets.all(20),
            child: AdminErrorBanner(message: 'Failed to load invite codes: ${snap.error}'),
          );
        }
        final now = DateTime.now();
        final docs = (snap.data?.docs ?? []).where((doc) {
          final d = doc.data();
          final used = d['used'] == true;
          final expiresTs = d['expiresAt'] as Timestamp?;
          final expired = expiresTs != null && expiresTs.toDate().isBefore(now);
          final computed = used ? 'used' : (expired ? 'expired' : 'active');
          if (_statusFilter == 'active' && computed != 'active') return false;
          if (_statusFilter == 'revoked' && computed == 'active') return false;
          if (_searchQuery.isEmpty) return true;
          return '${doc.id} ${d['parentName'] ?? ''} ${d['parentUid'] ?? ''}'
              .toLowerCase()
              .contains(_searchQuery);
        }).toList();

        if (docs.isEmpty) {
          return const AdminEmptyState(
            icon: Icons.vpn_key_outlined,
            title: 'No family invite codes found',
          );
        }

        return ListView.separated(
          padding: const EdgeInsets.all(20),
          itemCount: docs.length,
          separatorBuilder: (_, __) => const SizedBox(height: 10),
          itemBuilder: (context, i) {
            final doc = docs[i];
            final d = doc.data();
            final used = d['used'] == true;
            final expiresTs = d['expiresAt'] as Timestamp?;
            final expired = expiresTs != null && expiresTs.toDate().isBefore(now);

            final (label, tone) = used
                ? ('USED', AdminBadgeTone.neutral)
                : expired
                    ? ('EXPIRED', AdminBadgeTone.danger)
                    : ('ACTIVE', AdminBadgeTone.positive);

            return Container(
              padding: const EdgeInsets.all(14),
              decoration: AdminTheme.cardDecoration(context),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Text(doc.id, style: AdminTheme.monoStyle(context, fontSize: 15)),
                            const SizedBox(width: 10),
                            AdminStatusPill(label: label, tone: tone),
                          ],
                        ),
                        const SizedBox(height: 4),
                        Text(
                          'Parent: ${d['parentName'] ?? d['parentUid']} · Expires: ${_fmtDate(d['expiresAt'])}',
                          style: Theme.of(context).textTheme.bodySmall,
                        ),
                      ],
                    ),
                  ),
                  TextButton.icon(
                    onPressed: () => _revokeInviteCode(doc.id),
                    icon: Icon(Icons.delete_outline, size: 16, color: AdminTheme.dangerColor(context)),
                    label: Text(
                      'Revoke',
                      style: TextStyle(color: AdminTheme.dangerColor(context)),
                    ),
                  ),
                ],
              ),
            );
          },
        );
      },
    );
  }
}
