import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';

/// Super-Admin view for managing registered Schools & Institutions:
/// - Verify pilot_active schools -> verified
/// - Adjust seatLimit & creditPool (protected by Firestore rules for admins only)
/// - Inspect classes/join codes, enrolled members, and CBT assignments
class InstitutionsManagementView extends StatefulWidget {
  const InstitutionsManagementView({super.key});

  @override
  State<InstitutionsManagementView> createState() =>
      _InstitutionsManagementViewState();
}

class _InstitutionsManagementViewState extends State<InstitutionsManagementView> {
  final _db = FirebaseFirestore.instance;
  final _searchCtrl = TextEditingController();
  String _searchQuery = '';
  String _statusFilter = 'All';
  String? _selectedId;
  Map<String, dynamic>? _selectedData;

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _toggleVerification(String id, Map<String, dynamic> data) async {
    final isVerified = data['verificationStatus'] == 'verified';
    final nextStatus = isVerified ? 'pilot_active' : 'verified';
    final currentSeats = (data['seatLimit'] is num) ? (data['seatLimit'] as num).toInt() : 25;
    final nextSeats = (!isVerified && currentSeats < 100) ? 100 : currentSeats;

    await _db.collection('institutions').doc(id).update({
      'verificationStatus': nextStatus,
      'seatLimit': nextSeats,
      'updatedAt': FieldValue.serverTimestamp(),
    });

    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            nextStatus == 'verified'
                ? 'Institution verified! Seat limit set to $nextSeats.'
                : 'Institution reverted to pilot_active.',
          ),
          backgroundColor: nextStatus == 'verified' ? Colors.green : Colors.orange,
        ),
      );
    }
  }

  Future<void> _showQuotaDialog(String id, Map<String, dynamic> data) async {
    final seatCtrl = TextEditingController(text: '${data['seatLimit'] ?? 25}');
    final poolCtrl = TextEditingController(text: '${data['creditPool'] ?? 0}');

    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Manage Seats & Credit Pool — ${data['name'] ?? 'School'}'),
        content: SizedBox(
          width: 400,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: seatCtrl,
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(
                  labelText: 'Student Seat Limit',
                  helperText: 'Default pilot is 25; verified schools typically 100–1000+',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 16),
              TextField(
                controller: poolCtrl,
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(
                  labelText: 'Shared Institutional AI Credit Pool',
                  helperText: 'Allocated by school admins to enrolled students',
                  border: OutlineInputBorder(),
                ),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () async {
              final seats = int.tryParse(seatCtrl.text.trim()) ?? 25;
              final pool = int.tryParse(poolCtrl.text.trim()) ?? 0;
              await _db.collection('institutions').doc(id).update({
                'seatLimit': seats,
                'creditPool': pool,
                'updatedAt': FieldValue.serverTimestamp(),
              });
              if (ctx.mounted) Navigator.pop(ctx, true);
            },
            child: const Text('Save Quotas'),
          ),
        ],
      ),
    );

    if (saved == true && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Updated school seats & credit pool.'),
          backgroundColor: Colors.green,
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Row(
        children: [
          // Left list
          Expanded(
            flex: 2,
            child: Column(
              children: [
                Container(
                  padding: const EdgeInsets.all(16),
                  color: Colors.grey.shade100,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          const Icon(Icons.apartment, size: 28, color: Colors.deepPurple),
                          const SizedBox(width: 12),
                          Text(
                            'Schools & Institutions',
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
                                hintText: 'Search school name, code, or state...',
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
                                labelText: 'Status',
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
                                DropdownMenuItem(
                                    value: 'pilot_active', child: Text('Pilot (Pending)')),
                                DropdownMenuItem(value: 'verified', child: Text('Verified')),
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
                Expanded(
                  child: StreamBuilder<QuerySnapshot>(
                    stream: _db.collection('institutions').snapshots(),
                    builder: (context, snapshot) {
                      if (snapshot.connectionState == ConnectionState.waiting) {
                        return const Center(child: CircularProgressIndicator());
                      }
                      final allDocs = snapshot.data?.docs ?? [];
                      final filtered = allDocs.where((doc) {
                        final d = doc.data() as Map<String, dynamic>;
                        final name = (d['name'] ?? '').toString().toLowerCase();
                        final code = (d['shortCode'] ?? '').toString().toLowerCase();
                        final state = (d['state'] ?? '').toString().toLowerCase();
                        final status = (d['verificationStatus'] ?? 'pilot_active').toString();

                        if (_searchQuery.isNotEmpty &&
                            !name.contains(_searchQuery) &&
                            !code.contains(_searchQuery) &&
                            !state.contains(_searchQuery)) {
                          return false;
                        }
                        if (_statusFilter != 'All' && status != _statusFilter) {
                          return false;
                        }
                        return true;
                      }).toList();

                      if (filtered.isEmpty) {
                        return Center(
                          child: Text(
                            allDocs.isEmpty
                                ? 'No schools registered yet.'
                                : 'No institutions match your filter.',
                            style: TextStyle(color: Colors.grey.shade600),
                          ),
                        );
                      }

                      return ListView.separated(
                        itemCount: filtered.length,
                        separatorBuilder: (_, _) => const Divider(height: 1),
                        itemBuilder: (context, idx) {
                          final doc = filtered[idx];
                          final d = doc.data() as Map<String, dynamic>;
                          final isSelected = _selectedId == doc.id;
                          final isVerified = d['verificationStatus'] == 'verified';

                          if (isSelected) {
                            _selectedData = d;
                          }

                          return ListTile(
                            selected: isSelected,
                            selectedTileColor: Colors.deepPurple.shade50,
                            leading: CircleAvatar(
                              backgroundColor: isVerified
                                  ? Colors.green.shade100
                                  : Colors.amber.shade100,
                              child: Icon(
                                isVerified ? Icons.verified : Icons.pending_actions,
                                color: isVerified
                                    ? Colors.green.shade800
                                    : Colors.amber.shade900,
                                size: 20,
                              ),
                            ),
                            title: Text(
                              d['name']?.toString() ?? 'Untitled School',
                              style: const TextStyle(fontWeight: FontWeight.bold),
                            ),
                            subtitle: Text(
                              '${d['institutionType'] ?? 'School'} • ${d['state'] ?? ''}, ${d['country'] ?? ''} • Seats: ${d['seatLimit'] ?? 25}',
                              style: const TextStyle(fontSize: 12),
                            ),
                            trailing: Chip(
                              label: Text(
                                d['shortCode']?.toString() ?? 'SCH',
                                style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold),
                              ),
                            ),
                            onTap: () => setState(() {
                              _selectedId = doc.id;
                              _selectedData = d;
                            }),
                          );
                        },
                      );
                    },
                  ),
                ),
              ],
            ),
          ),
          const VerticalDivider(width: 1),
          // Right Detail Pane
          Expanded(
            flex: 3,
            child: _selectedId == null || _selectedData == null
                ? Center(
                    child: Text(
                      'Select a school to verify, adjust seat limits, or inspect classes & students',
                      style: TextStyle(color: Colors.grey.shade600),
                    ),
                  )
                : _buildDetailPane(_selectedId!, _selectedData!),
          ),
        ],
      ),
    );
  }

  Widget _buildDetailPane(String instId, Map<String, dynamic> data) {
    final isVerified = data['verificationStatus'] == 'verified';

    return DefaultTabController(
      length: 3,
      child: Column(
        children: [
          Container(
            padding: const EdgeInsets.all(20),
            color: Colors.white,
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
                            data['name']?.toString() ?? 'Institution',
                            style: const TextStyle(
                              fontSize: 20,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            '${data['institutionType'] ?? ''} • ${data['city'] ?? ''}, ${data['state'] ?? ''}, ${data['country'] ?? ''}',
                            style: TextStyle(color: Colors.grey.shade700, fontSize: 13),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            'Admin: ${data['adminName'] ?? ''} (${data['adminTitle'] ?? ''}) • ${data['officialEmail'] ?? ''} • ${data['phone'] ?? ''}',
                            style: TextStyle(color: Colors.grey.shade600, fontSize: 12),
                          ),
                        ],
                      ),
                    ),
                    OutlinedButton.icon(
                      onPressed: () => _showQuotaDialog(instId, data),
                      icon: const Icon(Icons.tune, size: 18),
                      label: const Text('Seats & Pool'),
                    ),
                    const SizedBox(width: 8),
                    FilledButton.icon(
                      onPressed: () => _toggleVerification(instId, data),
                      icon: Icon(isVerified ? Icons.unpublished : Icons.verified, size: 18),
                      label: Text(isVerified ? 'Revoke Verify' : 'Verify School'),
                      style: FilledButton.styleFrom(
                        backgroundColor: isVerified ? Colors.orange : Colors.green,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                Wrap(
                  spacing: 12,
                  children: [
                    Chip(
                      label: Text('Status: ${isVerified ? 'Verified' : 'Pilot Active'}'),
                      backgroundColor:
                          isVerified ? Colors.green.shade50 : Colors.amber.shade50,
                    ),
                    Chip(label: Text('Seat Limit: ${data['seatLimit'] ?? 25}')),
                    Chip(label: Text('AI Credit Pool: ${data['creditPool'] ?? 0}')),
                    Chip(label: Text('Est. Students: ${data['estimatedStudents'] ?? 0}')),
                  ],
                ),
              ],
            ),
          ),
          const TabBar(
            labelColor: Colors.deepPurple,
            tabs: [
              Tab(text: 'Members & Students'),
              Tab(text: 'Classes & Join Codes'),
              Tab(text: 'CBT Assignments'),
            ],
          ),
          Expanded(
            child: TabBarView(
              children: [
                _buildSubcollectionList(instId, 'members', (d) {
                  return ListTile(
                    leading: CircleAvatar(
                      child: Text(
                        (d['fullName'] ?? 'U').toString().isNotEmpty
                            ? (d['fullName'] ?? 'U').toString()[0].toUpperCase()
                            : 'U',
                      ),
                    ),
                    title: Text(d['fullName']?.toString() ?? 'Member'),
                    subtitle: Text(
                      '${d['role'] ?? 'student'} • ${d['className'] ?? 'No class'} • ${d['email'] ?? ''}',
                    ),
                    trailing: Chip(
                      label: Text(d['status']?.toString() ?? 'active'),
                    ),
                  );
                }),
                _buildSubcollectionList(instId, 'classes', (d) {
                  return ListTile(
                    leading: const Icon(Icons.class_, color: Colors.deepPurple),
                    title: Text(d['name']?.toString() ?? 'Class'),
                    subtitle: Text(
                      '${d['level'] ?? ''} ${d['stream'] ?? ''} • Teacher: ${d['teacherName'] ?? ''}',
                    ),
                    trailing: SelectableText(
                      d['joinCode']?.toString() ?? '',
                      style: const TextStyle(
                        fontWeight: FontWeight.bold,
                        fontFamily: 'monospace',
                      ),
                    ),
                  );
                }),
                _buildSubcollectionList(instId, 'assignments', (d) {
                  return ListTile(
                    leading: const Icon(Icons.assignment, color: Colors.indigo),
                    title: Text(d['title']?.toString() ?? 'Assignment'),
                    subtitle: Text(
                      '${d['className'] ?? 'All'} • ${d['examType'] ?? ''} (${d['subject'] ?? ''}) • ${d['questionCount'] ?? 0} Qs',
                    ),
                    trailing: Chip(
                      label: Text('${d['targetCount'] ?? 0} students'),
                    ),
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
    String sub,
    Widget Function(Map<String, dynamic>) itemBuilder,
  ) {
    return StreamBuilder<QuerySnapshot>(
      stream: _db.collection('institutions').doc(instId).collection(sub).snapshots(),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }
        final docs = snapshot.data?.docs ?? [];
        if (docs.isEmpty) {
          return Center(
            child: Text('No $sub recorded yet.', style: TextStyle(color: Colors.grey.shade600)),
          );
        }
        return ListView.separated(
          padding: const EdgeInsets.all(12),
          itemCount: docs.length,
          separatorBuilder: (_, _) => const Divider(height: 1),
          itemBuilder: (_, i) => itemBuilder(docs[i].data() as Map<String, dynamic>),
        );
      },
    );
  }
}
