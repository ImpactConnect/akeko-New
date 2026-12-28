import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:intl/intl.dart';
import '../shared/admin_components.dart';
import '../shared/admin_theme.dart';

/// First-class Admin workspace for Sponsors, Foundations & Beneficiary Cohorts.
/// Connects the Web App Sponsor Portal (`sponsorPortal.js`, `sponsor_codes`,
/// `sponsor_exams`, `users` where `role == 'sponsor'`) to Admin Operations.
class SponsorsManagementView extends StatefulWidget {
  const SponsorsManagementView({super.key});

  @override
  State<SponsorsManagementView> createState() => _SponsorsManagementViewState();
}

class _SponsorsManagementViewState extends State<SponsorsManagementView>
    with SingleTickerProviderStateMixin {
  final _db = FirebaseFirestore.instance;
  late final TabController _tabCtrl;

  String _searchQuery = '';
  final _searchCtrl = TextEditingController();

  // Cached futures/streams to avoid re-subscribing on keystroke
  late Stream<QuerySnapshot<Map<String, dynamic>>> _sponsorsStream;
  late Stream<QuerySnapshot<Map<String, dynamic>>> _codesStream;
  late Stream<QuerySnapshot<Map<String, dynamic>>> _examsStream;

  String? _selectedSponsorId;
  Map<String, dynamic>? _selectedSponsorData;

  @override
  void initState() {
    super.initState();
    _tabCtrl = TabController(length: 3, vsync: this);
    _initStreams();
  }

  void _initStreams() {
    _sponsorsStream = _db
        .collection('users')
        .where('role', isEqualTo: 'sponsor')
        .limit(100)
        .snapshots();
    _codesStream = _db
        .collection('sponsor_codes')
        .limit(150)
        .snapshots();
    _examsStream = _db
        .collection('sponsor_exams')
        .limit(100)
        .snapshots();
  }

  @override
  void dispose() {
    _tabCtrl.dispose();
    _searchCtrl.dispose();
    super.dispose();
  }

  String _fmtDate(dynamic raw) {
    if (raw is Timestamp) {
      return DateFormat('MMM d, yyyy').format(raw.toDate());
    }
    if (raw is String && raw.isNotEmpty) return raw;
    return '—';
  }

  Future<void> _showCodeRedemptionsDialog(String codeId, Map<String, dynamic> codeData) async {
    await showDialog(
      context: context,
      builder: (ctx) {
        return AlertDialog(
          title: Row(
            children: [
              Expanded(child: Text('Beneficiaries for $codeId')),
              AdminStatusPill(
                label: '${codeData['usedCount'] ?? 0} / ${codeData['maxUses'] ?? '∞'} used',
                tone: AdminBadgeTone.info,
              ),
            ],
          ),
          content: SizedBox(
            width: 560,
            height: 420,
            child: FutureBuilder<QuerySnapshot<Map<String, dynamic>>>(
              future: _db
                  .collection('sponsor_codes')
                  .doc(codeId)
                  .collection('redemptions')
                  .limit(100)
                  .get(),
              builder: (ctx, snap) {
                if (snap.connectionState == ConnectionState.waiting) {
                  return const Center(child: CircularProgressIndicator());
                }
                if (snap.hasError) {
                  return AdminErrorBanner(message: 'Failed to load redemptions: ${snap.error}');
                }
                final docs = snap.data?.docs ?? [];
                if (docs.isEmpty) {
                  return const AdminEmptyState(
                    icon: Icons.people_outline,
                    title: 'No redemptions yet',
                    message: 'Students who redeem this sponsor cohort code will appear here.',
                  );
                }
                return ListView.separated(
                  itemCount: docs.length,
                  separatorBuilder: (_, __) => const Divider(height: 1),
                  itemBuilder: (_, i) {
                    final d = docs[i].data();
                    final name = (d['studentName'] ?? d['fullName'] ?? d['email'] ?? docs[i].id).toString();
                    final email = (d['email'] ?? '').toString();
                    return ListTile(
                      dense: true,
                      leading: CircleAvatar(
                        radius: 16,
                        child: Text(name.isNotEmpty ? name[0].toUpperCase() : 'S'),
                      ),
                      title: Text(name, style: const TextStyle(fontWeight: FontWeight.w600)),
                      subtitle: Text(email.isNotEmpty ? email : docs[i].id),
                      trailing: Text(
                        _fmtDate(d['redeemedAt']),
                        style: AdminTheme.monoStyle(ctx, fontSize: 12),
                      ),
                    );
                  },
                );
              },
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Close')),
          ],
        );
      },
    );
  }

  Future<void> _editSponsorLimits(String uid, Map<String, dynamic> data) async {
    final maxBenCtrl = TextEditingController(
      text: '${data['maxBeneficiaries'] ?? 50}',
    );
    final orgCtrl = TextEditingController(
      text: (data['organizationName'] ?? data['fullName'] ?? '').toString(),
    );
    final codesCtrl = TextEditingController(
      text: ((data['assignedSponsorCodes'] as List?) ?? []).join(', '),
    );

    try {
      final saved = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Edit Sponsor Account & Cohort Codes'),
          content: SizedBox(
            width: 440,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: orgCtrl,
                  decoration: const InputDecoration(labelText: 'Organization / Foundation Name'),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: maxBenCtrl,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(labelText: 'Max Beneficiary Seats'),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: codesCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Assigned Sponsor Codes (comma-separated)',
                    hintText: 'e.g. SCHOLARS-2026, LAGOS-STEM',
                  ),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('Save Changes'),
            ),
          ],
        ),
      );

      if (saved == true) {
        final maxBen = int.tryParse(maxBenCtrl.text.trim()) ?? 50;
        final codes = codesCtrl.text
            .split(',')
            .map((e) => e.trim().toUpperCase())
            .where((e) => e.isNotEmpty)
            .toList();

        await _db.collection('users').doc(uid).set({
          'organizationName': orgCtrl.text.trim(),
          'maxBeneficiaries': maxBen.clamp(1, 100000),
          'assignedSponsorCodes': codes,
          'isSponsor': true,
          'updatedAt': FieldValue.serverTimestamp(),
        }, SetOptions(merge: true));

        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Sponsor account updated.')),
          );
        }
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Update failed: $e')),
        );
      }
    } finally {
      maxBenCtrl.dispose();
      orgCtrl.dispose();
      codesCtrl.dispose();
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
                      decoration: InputDecoration(
                        hintText: 'Search sponsors, foundation names, cohort codes, or sponsor exams...',
                        prefixIcon: const Icon(Icons.search, size: 18),
                        suffixIcon: _searchQuery.isNotEmpty
                            ? IconButton(
                                icon: const Icon(Icons.clear, size: 16),
                                onPressed: () {
                                  _searchCtrl.clear();
                                  setState(() => _searchQuery = '');
                                },
                              )
                            : null,
                      ),
                    ),
                  ),
                  const SizedBox(width: 12),
                  OutlinedButton.icon(
                    onPressed: () => setState(_initStreams),
                    icon: const Icon(Icons.refresh, size: 16),
                    label: const Text('Refresh'),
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
                    Tab(text: 'Sponsor Accounts'),
                    Tab(text: 'Cohort Codes & Beneficiaries'),
                    Tab(text: 'Sponsor Exams'),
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
              _buildSponsorAccountsTab(),
              _buildCohortCodesTab(),
              _buildSponsorExamsTab(),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildSponsorAccountsTab() {
    return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
      stream: _sponsorsStream,
      builder: (context, snap) {
        if (snap.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }
        if (snap.hasError) {
          return Padding(
            padding: const EdgeInsets.all(20),
            child: AdminErrorBanner(message: 'Failed to load sponsors: ${snap.error}'),
          );
        }
        final docs = (snap.data?.docs ?? []).where((doc) {
          if (_searchQuery.isEmpty) return true;
          final d = doc.data();
          final hay = [
            d['organizationName'],
            d['fullName'],
            d['email'],
            d['sponsorType'],
            doc.id,
          ].whereType<String>().join(' ').toLowerCase();
          return hay.contains(_searchQuery);
        }).toList();

        if (docs.isEmpty) {
          return const AdminEmptyState(
            icon: Icons.volunteer_activism_outlined,
            title: 'No sponsor accounts found',
            message: 'Users with role "sponsor" will appear here with their beneficiary quotas and cohort codes.',
          );
        }

        final selectedDoc = docs.where((d) => d.id == _selectedSponsorId).firstOrNull;
        final activeData = selectedDoc?.data() ?? _selectedSponsorData;

        final master = ListView.separated(
          padding: const EdgeInsets.all(16),
          itemCount: docs.length,
          separatorBuilder: (_, __) => const SizedBox(height: 8),
          itemBuilder: (context, i) {
            final doc = docs[i];
            final d = doc.data();
            final isSelected = doc.id == _selectedSponsorId;
            final org = (d['organizationName'] ?? d['fullName'] ?? 'Unnamed Sponsor').toString();
            final email = (d['email'] ?? '').toString();
            final maxSeats = d['maxBeneficiaries'] ?? 0;
            final codes = (d['assignedSponsorCodes'] as List?) ?? [];

            return InkWell(
              onTap: () => setState(() {
                _selectedSponsorId = doc.id;
                _selectedSponsorData = d;
              }),
              borderRadius: BorderRadius.circular(10),
              child: Container(
                padding: const EdgeInsets.all(14),
                decoration: AdminTheme.cardDecoration(
                  context,
                  borderColor: isSelected ? Theme.of(context).colorScheme.primary : null,
                ),
                child: Row(
                  children: [
                    CircleAvatar(
                      radius: 18,
                      child: Text(org.isNotEmpty ? org[0].toUpperCase() : 'S'),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(org, style: const TextStyle(fontWeight: FontWeight.w600)),
                          Text(email, style: Theme.of(context).textTheme.bodySmall),
                        ],
                      ),
                    ),
                    AdminStatusPill(
                      label: '${codes.length} codes · $maxSeats seats',
                      tone: AdminBadgeTone.info,
                    ),
                  ],
                ),
              ),
            );
          },
        );

        final detail = activeData == null || _selectedSponsorId == null
            ? null
            : SingleChildScrollView(
                padding: const EdgeInsets.all(24),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                (activeData['organizationName'] ?? activeData['fullName'] ?? 'Sponsor').toString(),
                                style: AdminTheme.headingStyle(context, fontSize: 22),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                '${activeData['email'] ?? ''} · UID: $_selectedSponsorId',
                                style: AdminTheme.monoStyle(
                                  context,
                                  fontSize: 12,
                                  color: Theme.of(context).colorScheme.onSurfaceVariant,
                                ),
                              ),
                            ],
                          ),
                        ),
                        FilledButton.icon(
                          onPressed: () => _editSponsorLimits(_selectedSponsorId!, activeData),
                          icon: const Icon(Icons.edit_outlined, size: 16),
                          label: const Text('Edit Quotas & Codes'),
                        ),
                      ],
                    ),
                    const SizedBox(height: 20),
                    Wrap(
                      spacing: 12,
                      runSpacing: 12,
                      children: [
                        SizedBox(
                          width: 200,
                          child: AdminKpiCard(
                            title: 'Beneficiary Cap',
                            value: '${activeData['maxBeneficiaries'] ?? 0}',
                            icon: Icons.groups_outlined,
                          ),
                        ),
                        SizedBox(
                          width: 200,
                          child: AdminKpiCard(
                            title: 'Org Credits',
                            value: '${activeData['org_credits'] ?? activeData['ai_credits'] ?? 0}',
                            icon: Icons.monetization_on_outlined,
                            tone: AdminBadgeTone.positive,
                          ),
                        ),
                        SizedBox(
                          width: 200,
                          child: AdminKpiCard(
                            title: 'Assigned Codes',
                            value: '${((activeData['assignedSponsorCodes'] as List?) ?? []).length}',
                            icon: Icons.confirmation_number_outlined,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 20),
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(16),
                      decoration: AdminTheme.cardDecoration(context),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('Assigned Cohort Codes', style: Theme.of(context).textTheme.titleSmall),
                          const SizedBox(height: 10),
                          if (((activeData['assignedSponsorCodes'] as List?) ?? []).isEmpty)
                            Text(
                              'No codes assigned yet. Click "Edit Quotas & Codes" to link sponsor codes.',
                              style: Theme.of(context).textTheme.bodySmall,
                            )
                          else
                            Wrap(
                              spacing: 8,
                              runSpacing: 8,
                              children: ((activeData['assignedSponsorCodes'] as List?) ?? [])
                                  .map((c) => AdminStatusPill(label: c.toString(), tone: AdminBadgeTone.info))
                                  .toList(),
                            ),
                        ],
                      ),
                    ),
                  ],
                ),
              );

        return AdminMasterDetailLayout(
          master: master,
          detail: detail,
          hasSelection: _selectedSponsorId != null,
          onClearSelection: () => setState(() {
            _selectedSponsorId = null;
            _selectedSponsorData = null;
          }),
          emptyDetail: const AdminEmptyState(
            icon: Icons.volunteer_activism_outlined,
            title: 'Select a Sponsor Account',
            message: 'Inspect beneficiary seat quotas, organization credits, and linked cohort codes.',
          ),
        );
      },
    );
  }

  Widget _buildCohortCodesTab() {
    return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
      stream: _codesStream,
      builder: (context, snap) {
        if (snap.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }
        if (snap.hasError) {
          return Padding(
            padding: const EdgeInsets.all(20),
            child: AdminErrorBanner(message: 'Failed to load sponsor codes: ${snap.error}'),
          );
        }
        final docs = (snap.data?.docs ?? []).where((doc) {
          if (_searchQuery.isEmpty) return true;
          final d = doc.data();
          final hay = [doc.id, d['sponsorName'], d['description'], d['planName']]
              .whereType<String>()
              .join(' ')
              .toLowerCase();
          return hay.contains(_searchQuery);
        }).toList();

        if (docs.isEmpty) {
          return const AdminEmptyState(
            icon: Icons.confirmation_number_outlined,
            title: 'No sponsor cohort codes found',
            message: 'Create sponsor or promo codes in Monetization & Credits.',
          );
        }

        return ListView.separated(
          padding: const EdgeInsets.all(20),
          itemCount: docs.length,
          separatorBuilder: (_, __) => const SizedBox(height: 10),
          itemBuilder: (context, i) {
            final doc = docs[i];
            final d = doc.data();
            final active = d['isActive'] != false;
            final used = d['usedCount'] ?? 0;
            final maxUses = d['maxUses'] ?? '∞';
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
                      Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(doc.id, style: AdminTheme.monoStyle(context, fontSize: 15)),
                          const SizedBox(width: 10),
                          AdminStatusPill(
                            label: active ? 'Active' : 'Inactive',
                            tone: active ? AdminBadgeTone.positive : AdminBadgeTone.neutral,
                          ),
                        ],
                      ),
                      const SizedBox(height: 4),
                      Text(
                        '${d['sponsorName'] ?? d['description'] ?? 'Sponsor Cohort'} · Credits: ${d['credits'] ?? 0} · Expires: ${_fmtDate(d['expiresAt'])}',
                        style: Theme.of(context).textTheme.bodySmall,
                      ),
                    ],
                  ),
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      AdminStatusPill(label: '$used / $maxUses redeemed', tone: AdminBadgeTone.info),
                      const SizedBox(width: 10),
                      OutlinedButton.icon(
                        onPressed: () => _showCodeRedemptionsDialog(doc.id, d),
                        icon: const Icon(Icons.people_outline, size: 16),
                        label: const Text('Beneficiaries'),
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

  Widget _buildSponsorExamsTab() {
    return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
      stream: _examsStream,
      builder: (context, snap) {
        if (snap.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }
        if (snap.hasError) {
          return Padding(
            padding: const EdgeInsets.all(20),
            child: AdminErrorBanner(message: 'Failed to load sponsor exams: ${snap.error}'),
          );
        }
        final docs = (snap.data?.docs ?? []).where((doc) {
          if (_searchQuery.isEmpty) return true;
          final d = doc.data();
          final hay = [d['title'], d['subject'], d['examType'], d['sponsorName']]
              .whereType<String>()
              .join(' ')
              .toLowerCase();
          return hay.contains(_searchQuery);
        }).toList();

        if (docs.isEmpty) {
          return const AdminEmptyState(
            icon: Icons.assignment_outlined,
            title: 'No sponsor exams published yet',
            message: 'Cohort mock exams published by sponsor foundations will appear here.',
          );
        }

        return ListView.separated(
          padding: const EdgeInsets.all(20),
          itemCount: docs.length,
          separatorBuilder: (_, __) => const SizedBox(height: 10),
          itemBuilder: (context, i) {
            final d = docs[i].data();
            final qCount = ((d['questions'] as List?) ?? []).length;
            return Container(
              padding: const EdgeInsets.all(16),
              decoration: AdminTheme.cardDecoration(context),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          (d['title'] ?? 'Untitled Sponsor Exam').toString(),
                          style: const TextStyle(fontWeight: FontWeight.w600),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          '${d['examType'] ?? 'Mock'} · ${d['subject'] ?? 'General'} · $qCount questions · Created ${_fmtDate(d['createdAt'])}',
                          style: Theme.of(context).textTheme.bodySmall,
                        ),
                      ],
                    ),
                  ),
                  AdminStatusPill(
                    label: (d['status'] ?? 'active').toString(),
                    tone: AdminBadgeTone.positive,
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
