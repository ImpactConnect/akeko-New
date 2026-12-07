import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:intl/intl.dart';

/// Super-Admin view for auditing and managing Parent-Child Family Links
/// (`parent_child_links`) and 24-hour family invite codes (`family_invite_codes`).
class FamiliesManagementView extends StatefulWidget {
  const FamiliesManagementView({super.key});

  @override
  State<FamiliesManagementView> createState() => _FamiliesManagementViewState();
}

class _FamiliesManagementViewState extends State<FamiliesManagementView> {
  final _db = FirebaseFirestore.instance;
  final _searchCtrl = TextEditingController();
  String _searchQuery = '';
  String _statusFilter = 'All';

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _toggleLinkStatus(String linkId, String currentStatus) async {
    final nextStatus = currentStatus == 'active' ? 'revoked' : 'active';
    await _db.collection('parent_child_links').doc(linkId).update({
      'status': nextStatus,
      'updatedAt': FieldValue.serverTimestamp(),
    });
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Parent-child link marked $nextStatus.'),
          backgroundColor: nextStatus == 'active' ? Colors.green : Colors.orange,
        ),
      );
    }
  }

  Future<void> _editAllowance(String linkId, Map<String, dynamic> data) async {
    final ctrl = TextEditingController(text: '${data['weeklyCreditAllowance'] ?? 50}');
    final perms = Map<String, dynamic>.from(data['permissions'] as Map? ?? {});
    bool restrictDm = perms['restrictCommunityDm'] == true;

    await showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: Text('Guardrails — ${data['childName'] ?? 'Child'}'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: ctrl,
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(
                  labelText: 'Weekly AI Credit Allowance',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 12),
              SwitchListTile(
                title: const Text('Restrict Community DMs'),
                value: restrictDm,
                onChanged: (v) => setDialogState(() => restrictDm = v),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () async {
                perms['restrictCommunityDm'] = restrictDm;
                await _db.collection('parent_child_links').doc(linkId).update({
                  'weeklyCreditAllowance': int.tryParse(ctrl.text.trim()) ?? 50,
                  'permissions': perms,
                  'updatedAt': FieldValue.serverTimestamp(),
                });
                if (ctx.mounted) Navigator.pop(ctx);
              },
              child: const Text('Save'),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: 2,
      child: Scaffold(
        body: Column(
          children: [
            Container(
              padding: const EdgeInsets.all(16),
              color: Colors.grey.shade100,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      const Icon(Icons.family_restroom, size: 28, color: Colors.deepPurple),
                      const SizedBox(width: 12),
                      Text(
                        'Families & Parent-Child Links',
                        style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                              fontWeight: FontWeight.bold,
                            ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        flex: 2,
                        child: TextField(
                          controller: _searchCtrl,
                          decoration: InputDecoration(
                            hintText: 'Search by parent name, child name, or email...',
                            prefixIcon: const Icon(Icons.search),
                            border: OutlineInputBorder(
                              borderRadius: BorderRadius.circular(8),
                            ),
                            filled: true,
                            fillColor: Colors.white,
                            contentPadding:
                                const EdgeInsets.symmetric(horizontal: 12),
                          ),
                          onChanged: (v) =>
                              setState(() => _searchQuery = v.toLowerCase()),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          initialValue: _statusFilter,
                          decoration: InputDecoration(
                            labelText: 'Link Status',
                            border: OutlineInputBorder(
                              borderRadius: BorderRadius.circular(8),
                            ),
                            filled: true,
                            fillColor: Colors.white,
                            contentPadding:
                                const EdgeInsets.symmetric(horizontal: 12),
                          ),
                          items: const [
                            DropdownMenuItem(value: 'All', child: Text('All')),
                            DropdownMenuItem(value: 'active', child: Text('Active')),
                            DropdownMenuItem(value: 'revoked', child: Text('Revoked')),
                          ],
                          onChanged: (v) =>
                              setState(() => _statusFilter = v ?? 'All'),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const TabBar(
              labelColor: Colors.deepPurple,
              tabs: [
                Tab(text: 'Parent-Child Links'),
                Tab(text: '24-Hour Family Invite Codes'),
              ],
            ),
            Expanded(
              child: TabBarView(
                children: [
                  _buildLinksTab(),
                  _buildInviteCodesTab(),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildLinksTab() {
    return StreamBuilder<QuerySnapshot>(
      stream: _db.collection('parent_child_links').snapshots(),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }
        final docs = (snapshot.data?.docs ?? []).where((doc) {
          final d = doc.data() as Map<String, dynamic>;
          final p = (d['parentName'] ?? '').toString().toLowerCase();
          final c = (d['childName'] ?? '').toString().toLowerCase();
          final email = (d['childEmail'] ?? '').toString().toLowerCase();
          final status = (d['status'] ?? 'active').toString();

          if (_searchQuery.isNotEmpty &&
              !p.contains(_searchQuery) &&
              !c.contains(_searchQuery) &&
              !email.contains(_searchQuery)) {
            return false;
          }
          if (_statusFilter != 'All' && status != _statusFilter) {
            return false;
          }
          return true;
        }).toList();

        if (docs.isEmpty) {
          return Center(
            child: Text(
              'No parent-child links found.',
              style: TextStyle(color: Colors.grey.shade600),
            ),
          );
        }

        return ListView.separated(
          padding: const EdgeInsets.all(16),
          itemCount: docs.length,
          separatorBuilder: (_, _) => const SizedBox(height: 8),
          itemBuilder: (_, i) {
            final doc = docs[i];
            final d = doc.data() as Map<String, dynamic>;
            final status = (d['status'] ?? 'active').toString();
            final linkType = (d['linkType'] ?? 'linked').toString();
            final perms = (d['permissions'] as Map?) ?? {};
            final dmRestricted = perms['restrictCommunityDm'] == true;

            return Card(
              child: ListTile(
                leading: CircleAvatar(
                  backgroundColor: status == 'active'
                      ? Colors.teal.shade100
                      : Colors.grey.shade200,
                  child: Icon(
                    linkType == 'managed' ? Icons.key : Icons.link,
                    color: status == 'active' ? Colors.teal.shade800 : Colors.grey,
                  ),
                ),
                title: Text(
                  '${d['parentName'] ?? 'Parent'}  →  ${d['childName'] ?? 'Child'}',
                  style: const TextStyle(fontWeight: FontWeight.bold),
                ),
                subtitle: Text(
                  '${d['currentClass'] ?? d['educationLevel'] ?? 'Student'} • Type: $linkType • Weekly Cap: ${d['weeklyCreditAllowance'] ?? 50} • DM Restricted: ${dmRestricted ? 'Yes' : 'No'}',
                  style: const TextStyle(fontSize: 12),
                ),
                trailing: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Chip(
                      label: Text(status.toUpperCase(), style: const TextStyle(fontSize: 11)),
                      backgroundColor: status == 'active'
                          ? Colors.green.shade50
                          : Colors.red.shade50,
                    ),
                    const SizedBox(width: 6),
                    IconButton(
                      tooltip: 'Edit Guardrails',
                      icon: const Icon(Icons.shield_outlined),
                      onPressed: () => _editAllowance(doc.id, d),
                    ),
                    IconButton(
                      tooltip: status == 'active' ? 'Revoke Link' : 'Reactivate Link',
                      icon: Icon(
                        status == 'active' ? Icons.link_off : Icons.restore,
                        color: status == 'active' ? Colors.red : Colors.green,
                      ),
                      onPressed: () => _toggleLinkStatus(doc.id, status),
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    );
  }

  Widget _buildInviteCodesTab() {
    return StreamBuilder<QuerySnapshot>(
      stream: _db.collection('family_invite_codes').snapshots(),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }
        final docs = snapshot.data?.docs ?? [];
        if (docs.isEmpty) {
          return Center(
            child: Text(
              'No family invite codes generated yet.',
              style: TextStyle(color: Colors.grey.shade600),
            ),
          );
        }

        return ListView.separated(
          padding: const EdgeInsets.all(16),
          itemCount: docs.length,
          separatorBuilder: (_, _) => const SizedBox(height: 8),
          itemBuilder: (_, i) {
            final doc = docs[i];
            final d = doc.data() as Map<String, dynamic>;
            final used = d['used'] == true;
            final exp = (d['expiresAt'] as Timestamp?)?.toDate();
            final expLabel = exp != null ? DateFormat('MMM d, y HH:mm').format(exp) : 'N/A';

            return Card(
              child: ListTile(
                leading: const Icon(Icons.qr_code_2, color: Colors.deepPurple),
                title: SelectableText(
                  d['code']?.toString() ?? doc.id,
                  style: const TextStyle(
                    fontWeight: FontWeight.bold,
                    fontFamily: 'monospace',
                  ),
                ),
                subtitle: Text(
                  'Parent: ${d['parentName'] ?? 'Parent'} • Expires: $expLabel',
                ),
                trailing: Chip(
                  label: Text(used ? 'USED' : 'ACTIVE'),
                  backgroundColor: used ? Colors.grey.shade200 : Colors.green.shade50,
                ),
              ),
            );
          },
        );
      },
    );
  }
}
