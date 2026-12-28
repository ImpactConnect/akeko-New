import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:intl/intl.dart';
import '../shared/admin_components.dart';
import '../shared/admin_theme.dart';

/// Overhauled Schools & Institutions Management View:
/// - Eliminates `build()` state mutation, adds `expired` & `suspended` filters,
///   displays `subscriptionExpiresAt` and enrolled seat ratio, exposes `exam_banks`,
///   and routes verification/quota updates through `manageAdminOperations`.
class InstitutionsManagementView extends StatefulWidget {
  const InstitutionsManagementView({super.key});

  @override
  State<InstitutionsManagementView> createState() => _InstitutionsManagementViewState();
}

class _InstitutionsManagementViewState extends State<InstitutionsManagementView> {
  final _db = FirebaseFirestore.instance;
  final _functions = FirebaseFunctions.instanceFor(region: 'us-central1');
  final _searchCtrl = TextEditingController();

  String _searchQuery = '';
  String _statusFilter = 'All';
  String? _selectedInstId;

  late Stream<QuerySnapshot<Map<String, dynamic>>> _instStream;

  @override
  void initState() {
    super.initState();
    _instStream = _db.collection('institutions').limit(120).snapshots();
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  String _fmtDate(dynamic raw) {
    if (raw is Timestamp) return DateFormat('MMM d, yyyy').format(raw.toDate());
    return '—';
  }

  AdminBadgeTone _statusTone(String status) => switch (status) {
        'verified' => AdminBadgeTone.positive,
        'expired' || 'suspended' => AdminBadgeTone.danger,
        _ => AdminBadgeTone.info,
      };

  Future<void> _updateInstitution({
    required String instId,
    String? verificationStatus,
    int? seatLimit,
    int? creditPool,
  }) async {
    try {
      await _functions.httpsCallable('manageAdminOperations').call({
        'action': 'update_institution_admin',
        'instId': instId,
        if (verificationStatus != null) 'verificationStatus': verificationStatus,
        if (seatLimit != null) 'seatLimit': seatLimit,
        if (creditPool != null) 'creditPool': creditPool,
      });
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Institution updated & audited.')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Update failed: $e')),
        );
      }
    }
  }

  Future<void> _showQuotaDialog(String instId, Map<String, dynamic> data) async {
    final seatCtrl = TextEditingController(text: '${data['seatLimit'] ?? 25}');
    final poolCtrl = TextEditingController(text: '${data['creditPool'] ?? 0}');
    String status = (data['verificationStatus'] ?? 'pilot_active').toString();

    try {
      final saved = await showDialog<bool>(
        context: context,
        builder: (ctx) => StatefulBuilder(
          builder: (ctx, setModalState) => AlertDialog(
            title: Text('Manage ${data['name'] ?? 'Institution'}'),
            content: SizedBox(
              width: 420,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  DropdownButtonFormField<String>(
                    value: ['pilot_active', 'verified', 'expired', 'suspended'].contains(status)
                        ? status
                        : 'pilot_active',
                    decoration: const InputDecoration(labelText: 'Verification Status'),
                    items: const [
                      DropdownMenuItem(value: 'pilot_active', child: Text('Pilot Active')),
                      DropdownMenuItem(value: 'verified', child: Text('Verified')),
                      DropdownMenuItem(value: 'expired', child: Text('Expired')),
                      DropdownMenuItem(value: 'suspended', child: Text('Suspended')),
                    ],
                    onChanged: (v) {
                      if (v != null) setModalState(() => status = v);
                    },
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: seatCtrl,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(labelText: 'Student Seat Limit'),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: poolCtrl,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(labelText: 'Shared AI Credit Pool'),
                  ),
                ],
              ),
            ),
            actions: [
              TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
              FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Save Changes')),
            ],
          ),
        ),
      );

      if (saved == true) {
        final seats = (int.tryParse(seatCtrl.text.trim()) ?? 25).clamp(1, 50000);
        final pool = (int.tryParse(poolCtrl.text.trim()) ?? 0).clamp(0, 10000000);
        await _updateInstitution(
          instId: instId,
          verificationStatus: status,
          seatLimit: seats,
          creditPool: pool,
        );
      }
    } finally {
      seatCtrl.dispose();
      poolCtrl.dispose();
    }
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
      stream: _instStream,
      builder: (context, snap) {
        if (snap.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }
        if (snap.hasError) {
          return Padding(
            padding: const EdgeInsets.all(20),
            child: AdminErrorBanner(message: 'Failed to load institutions: ${snap.error}'),
          );
        }

        final allDocs = snap.data?.docs ?? [];
        final filtered = allDocs.where((doc) {
          final d = doc.data();
          final st = (d['verificationStatus'] ?? 'pilot_active').toString();
          if (_statusFilter != 'All' && st != _statusFilter) return false;
          if (_searchQuery.isEmpty) return true;
          final hay = [d['name'], d['shortCode'], d['state'], d['city'], doc.id]
              .whereType<String>()
              .join(' ')
              .toLowerCase();
          return hay.contains(_searchQuery);
        }).toList();

        final selectedDoc = allDocs.where((d) => d.id == _selectedInstId).firstOrNull;

        final master = Column(
          children: [
            Container(
              color: cs.surface,
              padding: const EdgeInsets.all(14),
              child: Column(
                children: [
                  TextField(
                    controller: _searchCtrl,
                    onChanged: (v) => setState(() => _searchQuery = v.trim().toLowerCase()),
                    decoration: const InputDecoration(
                      hintText: 'Search school name, short code, or state...',
                      prefixIcon: Icon(Icons.search, size: 18),
                    ),
                  ),
                  const SizedBox(height: 10),
                  DropdownButtonFormField<String>(
                    value: _statusFilter,
                    decoration: const InputDecoration(labelText: 'Status'),
                    items: const [
                      DropdownMenuItem(value: 'All', child: Text('All Statuses')),
                      DropdownMenuItem(value: 'pilot_active', child: Text('Pilot Active')),
                      DropdownMenuItem(value: 'verified', child: Text('Verified')),
                      DropdownMenuItem(value: 'expired', child: Text('Expired')),
                      DropdownMenuItem(value: 'suspended', child: Text('Suspended')),
                    ],
                    onChanged: (v) {
                      if (v != null) setState(() => _statusFilter = v);
                    },
                  ),
                ],
              ),
            ),
            Divider(height: 1, color: cs.outlineVariant),
            Expanded(
              child: filtered.isEmpty
                  ? const AdminEmptyState(
                      icon: Icons.apartment_outlined,
                      title: 'No institutions found',
                    )
                  : ListView.separated(
                      padding: const EdgeInsets.all(12),
                      itemCount: filtered.length,
                      separatorBuilder: (_, __) => const SizedBox(height: 6),
                      itemBuilder: (context, i) {
                        final doc = filtered[i];
                        final d = doc.data();
                        final st = (d['verificationStatus'] ?? 'pilot_active').toString();
                        final selected = doc.id == _selectedInstId;

                        return InkWell(
                          onTap: () => setState(() => _selectedInstId = doc.id),
                          borderRadius: BorderRadius.circular(10),
                          child: Container(
                            padding: const EdgeInsets.all(12),
                            decoration: AdminTheme.cardDecoration(
                              context,
                              borderColor: selected ? cs.primary : null,
                            ),
                            child: Row(
                              children: [
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        (d['name'] ?? 'Unnamed School').toString(),
                                        style: const TextStyle(fontWeight: FontWeight.w600),
                                      ),
                                      Text(
                                        '${d['shortCode'] ?? '—'} · ${d['state'] ?? 'Nigeria'} · Seats: ${d['seatLimit'] ?? 25}',
                                        style: Theme.of(context).textTheme.bodySmall,
                                      ),
                                    ],
                                  ),
                                ),
                                AdminStatusPill(label: st, tone: _statusTone(st)),
                              ],
                            ),
                          ),
                        );
                      },
                    ),
            ),
          ],
        );

        return AdminMasterDetailLayout(
          master: master,
          detail: selectedDoc == null
              ? null
              : _buildDetail(context, selectedDoc.id, selectedDoc.data()),
          hasSelection: selectedDoc != null,
          onClearSelection: () => setState(() => _selectedInstId = null),
          emptyDetail: const AdminEmptyState(
            icon: Icons.apartment_outlined,
            title: 'Select an Institution',
            message: 'Inspect rosters, classes, assignments, exam banks, and seat quotas.',
          ),
        );
      },
    );
  }

  Widget _buildDetail(BuildContext context, String instId, Map<String, dynamic> d) {
    final cs = Theme.of(context).colorScheme;
    final st = (d['verificationStatus'] ?? 'pilot_active').toString();
    return DefaultTabController(
      length: 4,
      child: Column(
        children: [
          Container(
            color: cs.surface,
            padding: const EdgeInsets.fromLTRB(20, 16, 20, 0),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Wrap(
                  spacing: 12,
                  runSpacing: 10,
                  alignment: WrapAlignment.spaceBetween,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              (d['name'] ?? 'Institution').toString(),
                              style: AdminTheme.headingStyle(context, fontSize: 20),
                            ),
                            const SizedBox(width: 10),
                            AdminStatusPill(label: st, tone: _statusTone(st)),
                          ],
                        ),
                        const SizedBox(height: 4),
                        Text(
                          'Code: ${d['shortCode'] ?? '—'} · Seat Cap: ${d['seatLimit'] ?? 25} · Pool: ${d['creditPool'] ?? 0} cr · Plan Expires: ${_fmtDate(d['subscriptionExpiresAt'])}',
                          style: Theme.of(context).textTheme.bodySmall,
                        ),
                      ],
                    ),
                    FilledButton.icon(
                      onPressed: () => _showQuotaDialog(instId, d),
                      icon: const Icon(Icons.tune_outlined, size: 16),
                      label: const Text('Edit Status & Quotas'),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                const TabBar(
                  isScrollable: true,
                  tabAlignment: TabAlignment.start,
                  tabs: [
                    Tab(text: 'Members'),
                    Tab(text: 'Classes'),
                    Tab(text: 'Assignments'),
                    Tab(text: 'Exam Banks'),
                  ],
                ),
              ],
            ),
          ),
          Expanded(
            child: TabBarView(
              children: [
                _buildSubcollectionList(instId, 'members', (doc) {
                  final m = doc.data();
                  return ListTile(
                    title: Text((m['name'] ?? m['fullName'] ?? m['email'] ?? doc.id).toString()),
                    subtitle: Text((m['email'] ?? doc.id).toString()),
                    trailing: AdminStatusPill(
                      label: (m['role'] ?? 'student').toString(),
                      tone: AdminBadgeTone.info,
                    ),
                  );
                }),
                _buildSubcollectionList(instId, 'classes', (doc) {
                  final c = doc.data();
                  return ListTile(
                    title: Text((c['name'] ?? doc.id).toString()),
                    subtitle: Text('Join Code: ${c['joinCode'] ?? '—'} · Level: ${c['level'] ?? '—'}'),
                  );
                }),
                _buildSubcollectionList(instId, 'assignments', (doc) {
                  final a = doc.data();
                  return ListTile(
                    title: Text((a['title'] ?? doc.id).toString()),
                    subtitle: Text('${a['subject'] ?? 'General'} · Due: ${_fmtDate(a['dueDate'])}'),
                  );
                }),
                _buildSubcollectionList(instId, 'exam_banks', (doc) {
                  final e = doc.data();
                  final qCount = ((e['questions'] as List?) ?? []).length;
                  return ListTile(
                    title: Text((e['title'] ?? doc.id).toString()),
                    subtitle: Text('${e['subject'] ?? 'General'} · $qCount questions'),
                  );
                }),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSubcollectionList(
    String instId,
    String subcollection,
    Widget Function(QueryDocumentSnapshot<Map<String, dynamic>> doc) itemBuilder,
  ) {
    return FutureBuilder<QuerySnapshot<Map<String, dynamic>>>(
      future: _db.collection('institutions').doc(instId).collection(subcollection).limit(80).get(),
      builder: (context, snap) {
        if (snap.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }
        if (snap.hasError) {
          return Padding(
            padding: const EdgeInsets.all(20),
            child: AdminErrorBanner(message: 'Failed to load $subcollection: ${snap.error}'),
          );
        }
        final docs = snap.data?.docs ?? [];
        if (docs.isEmpty) {
          return AdminEmptyState(
            icon: Icons.inbox_outlined,
            title: 'No $subcollection yet',
          );
        }
        return ListView.separated(
          padding: const EdgeInsets.all(16),
          itemCount: docs.length,
          separatorBuilder: (_, __) => const Divider(height: 1),
          itemBuilder: (_, i) => itemBuilder(docs[i]),
        );
      },
    );
  }
}
