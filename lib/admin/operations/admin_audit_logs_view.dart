import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:intl/intl.dart';
import '../shared/admin_components.dart';
import '../shared/admin_theme.dart';

/// Read-only chronological Admin Audit Trail viewer (`admin_audit_logs`),
/// showing all server-audited credit adjustments, subscription grants,
/// role changes, mentor approvals, and broadcasts.
class AdminAuditLogsView extends StatefulWidget {
  const AdminAuditLogsView({super.key});

  @override
  State<AdminAuditLogsView> createState() => _AdminAuditLogsViewState();
}

class _AdminAuditLogsViewState extends State<AdminAuditLogsView> {
  final _db = FirebaseFirestore.instance;
  final _searchCtrl = TextEditingController();
  String _search = '';
  int _limit = 50;
  late Stream<QuerySnapshot<Map<String, dynamic>>> _stream;

  @override
  void initState() {
    super.initState();
    _initStream();
  }

  void _initStream() {
    _stream = _db
        .collection('admin_audit_logs')
        .orderBy('timestamp', descending: true)
        .limit(_limit)
        .snapshots();
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  String _fmtTimestamp(dynamic ts) {
    if (ts is Timestamp) {
      return DateFormat('yyyy-MM-dd HH:mm:ss').format(ts.toDate());
    }
    if (ts is String && ts.isNotEmpty) return ts;
    return '—';
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Column(
      children: [
        Container(
          color: cs.surface,
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
          child: Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _searchCtrl,
                  onChanged: (v) => setState(() => _search = v.trim().toLowerCase()),
                  decoration: InputDecoration(
                    hintText: 'Filter audit logs by action, admin UID, target UID, or reason...',
                    prefixIcon: const Icon(Icons.search, size: 18),
                    suffixIcon: _search.isNotEmpty
                        ? IconButton(
                            icon: const Icon(Icons.clear, size: 16),
                            onPressed: () {
                              _searchCtrl.clear();
                              setState(() => _search = '');
                            },
                          )
                        : null,
                  ),
                ),
              ),
              const SizedBox(width: 12),
              OutlinedButton.icon(
                onPressed: () => setState(_initStream),
                icon: const Icon(Icons.refresh, size: 16),
                label: const Text('Refresh'),
              ),
            ],
          ),
        ),
        Divider(height: 1, color: cs.outlineVariant),
        Expanded(
          child: StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
            stream: _stream,
            builder: (context, snap) {
              if (snap.connectionState == ConnectionState.waiting) {
                return const Center(child: CircularProgressIndicator());
              }
              if (snap.hasError) {
                return Padding(
                  padding: const EdgeInsets.all(20),
                  child: AdminErrorBanner(
                    message: 'Could not read admin_audit_logs: ${snap.error}',
                    onRetry: () => setState(_initStream),
                  ),
                );
              }

              final allDocs = snap.data?.docs ?? [];
              final docs = allDocs.where((doc) {
                if (_search.isEmpty) return true;
                return doc.data().toString().toLowerCase().contains(_search);
              }).toList();

              if (docs.isEmpty) {
                return const AdminEmptyState(
                  icon: Icons.history_outlined,
                  title: 'No audit events recorded',
                  message: 'Audited Cloud Function actions (credit grants, role changes, mentor approvals) will appear here.',
                );
              }

              return ListView.separated(
                padding: const EdgeInsets.all(20),
                itemCount: docs.length + (allDocs.length >= _limit ? 1 : 0),
                separatorBuilder: (_, __) => const SizedBox(height: 8),
                itemBuilder: (context, i) {
                  if (i == docs.length) {
                    return Center(
                      child: Padding(
                        padding: const EdgeInsets.symmetric(vertical: 12),
                        child: OutlinedButton(
                          onPressed: () => setState(() {
                            _limit += 50;
                            _initStream();
                          }),
                          child: const Text('Load 50 More Events'),
                        ),
                      ),
                    );
                  }

                  final d = docs[i].data();
                  final action = (d['action'] ?? d['type'] ?? 'admin_action').toString();
                  final adminUid = (d['adminUid'] ?? d['performedBy'] ?? 'system').toString();
                  final targetUid = (d['targetUid'] ?? d['ownerUid'] ?? d['userId'] ?? '').toString();
                  final reason = (d['reason'] ?? d['note'] ?? d['summary'] ?? '').toString();

                  return Container(
                    padding: const EdgeInsets.all(14),
                    decoration: AdminTheme.cardDecoration(context),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            AdminStatusPill(label: action, tone: AdminBadgeTone.info),
                            const Spacer(),
                            Text(
                              _fmtTimestamp(d['timestamp'] ?? d['createdAt']),
                              style: AdminTheme.monoStyle(
                                context,
                                fontSize: 12,
                                color: cs.onSurfaceVariant,
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        Wrap(
                          spacing: 16,
                          runSpacing: 4,
                          children: [
                            Text(
                              'Admin: $adminUid',
                              style: AdminTheme.monoStyle(context, fontSize: 12),
                            ),
                            if (targetUid.isNotEmpty)
                              Text(
                                'Target: $targetUid',
                                style: AdminTheme.monoStyle(
                                  context,
                                  fontSize: 12,
                                  color: cs.primary,
                                ),
                              ),
                          ],
                        ),
                        if (reason.isNotEmpty) ...[
                          const SizedBox(height: 6),
                          Text(reason, style: Theme.of(context).textTheme.bodySmall),
                        ],
                      ],
                    ),
                  );
                },
              );
            },
          ),
        ),
      ],
    );
  }
}
