import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

/// Native Scholarship, Fellowship & Job Applications Tracker synced with `users/{uid}/applications`.
class ApplicationsTrackerScreen extends StatefulWidget {
  const ApplicationsTrackerScreen({super.key});

  @override
  State<ApplicationsTrackerScreen> createState() =>
      _ApplicationsTrackerScreenState();
}

class _ApplicationsTrackerScreenState extends State<ApplicationsTrackerScreen> {
  final _db = FirebaseFirestore.instance;
  static const _statuses = ['Saved', 'In Progress', 'Submitted', 'Interview', 'Offer'];

  Future<void> _addApplicationDialog() async {
    final titleCtrl = TextEditingController();
    final orgCtrl = TextEditingController();
    final deadlineCtrl = TextEditingController();
    String status = 'Saved';

    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (dCtx, setDState) => AlertDialog(
          title: const Text('Track Application'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: titleCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Program / Role Title',
                    border: OutlineInputBorder(),
                  ),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: orgCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Organization / University',
                    border: OutlineInputBorder(),
                  ),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: deadlineCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Deadline (e.g. Oct 15, 2026)',
                    border: OutlineInputBorder(),
                  ),
                ),
                const SizedBox(height: 10),
                DropdownButtonFormField<String>(
                  value: status,
                  decoration: const InputDecoration(
                    labelText: 'Status',
                    border: OutlineInputBorder(),
                  ),
                  items: _statuses
                      .map((s) => DropdownMenuItem(value: s, child: Text(s)))
                      .toList(),
                  onChanged: (v) {
                    if (v != null) setDState(() => status = v);
                  },
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dCtx, false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(dCtx, true),
              child: const Text('Save'),
            ),
          ],
        ),
      ),
    );

    if (saved == true && titleCtrl.text.trim().isNotEmpty) {
      final uid = FirebaseAuth.instance.currentUser?.uid;
      if (uid == null) return;
      await _db.collection('users').doc(uid).collection('applications').add({
        'title': titleCtrl.text.trim(),
        'organization': orgCtrl.text.trim(),
        'deadline': deadlineCtrl.text.trim(),
        'status': status,
        'createdAt': FieldValue.serverTimestamp(),
        'updatedAt': FieldValue.serverTimestamp(),
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    final theme = Theme.of(context);
    final colors = theme.colorScheme;

    return Scaffold(
      appBar: AppBar(title: const Text('Applications Tracker')),
      body: uid == null
          ? const Center(child: Text('Sign in to track your applications.'))
          : StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
              stream: _db
                  .collection('users')
                  .doc(uid)
                  .collection('applications')
                  .orderBy('createdAt', descending: true)
                  .snapshots(),
              builder: (context, snap) {
                if (snap.connectionState == ConnectionState.waiting) {
                  return const Center(child: CircularProgressIndicator());
                }
                final docs = snap.data?.docs ?? const [];
                if (docs.isEmpty) {
                  return Center(
                    child: Padding(
                      padding: const EdgeInsets.all(24),
                      child: Text(
                        'Track your scholarship, fellowship, and job applications in one place.',
                        textAlign: TextAlign.center,
                        style: theme.textTheme.bodySmall,
                      ),
                    ),
                  );
                }
                return ListView.separated(
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 80),
                  itemCount: docs.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 10),
                  itemBuilder: (_, idx) {
                    final doc = docs[idx];
                    final d = doc.data();
                    final status = (d['status'] ?? 'Saved').toString();
                    return Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: colors.surface,
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(color: colors.outlineVariant),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  (d['title'] ?? 'Application').toString(),
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w700,
                                    fontSize: 15,
                                  ),
                                ),
                              ),
                              IconButton(
                                icon: Icon(Icons.delete_outline,
                                    size: 18, color: colors.error),
                                onPressed: () => doc.reference.delete(),
                              ),
                            ],
                          ),
                          if ((d['organization'] ?? '').toString().isNotEmpty)
                            Text(d['organization'].toString(),
                                style: theme.textTheme.bodySmall),
                          if ((d['deadline'] ?? '').toString().isNotEmpty)
                            Text('Deadline: ${d['deadline']}',
                                style: theme.textTheme.bodySmall),
                          const SizedBox(height: 8),
                          Wrap(
                            spacing: 6,
                            children: _statuses.map((s) {
                              final selected = s == status;
                              return ChoiceChip(
                                label: Text(s, style: const TextStyle(fontSize: 11.5)),
                                selected: selected,
                                visualDensity: VisualDensity.compact,
                                onSelected: (_) => doc.reference.update({
                                  'status': s,
                                  'updatedAt': FieldValue.serverTimestamp(),
                                }),
                              );
                            }).toList(),
                          ),
                        ],
                      ),
                    );
                  },
                );
              },
            ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _addApplicationDialog,
        icon: const Icon(Icons.add),
        label: const Text('Add Application'),
      ),
    );
  }
}
