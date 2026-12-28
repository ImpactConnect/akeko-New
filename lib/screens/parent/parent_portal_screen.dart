import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

/// Akeko+ Parent & Family Companion Portal on Mobile:
/// - Lists active linked/managed children (`parent_child_links`)
/// - Generates 24h `FAM-XXXXX` invite codes (`createFamilyInviteCode`)
/// - Transfers AI credits atomically (`transferFamilyCredits`)
/// - Toggles Pause / Weekly Credit Allowance guardrails (`updateChildGuardrails`)
/// - Quick link to full Web oversight portal for Schools & Sponsors
class ParentPortalScreen extends StatefulWidget {
  const ParentPortalScreen({super.key});

  @override
  State<ParentPortalScreen> createState() => _ParentPortalScreenState();
}

class _ParentPortalScreenState extends State<ParentPortalScreen> {
  final _db = FirebaseFirestore.instance;
  final _functions = FirebaseFunctions.instance;

  bool _creatingCode = false;
  String? _latestCode;

  Future<void> _generateInviteCode() async {
    if (_creatingCode) return;
    setState(() => _creatingCode = true);
    try {
      final res = await _functions.httpsCallable('createFamilyInviteCode').call();
      final data = Map<String, dynamic>.from(res.data as Map? ?? const {});
      final code = (data['code'] ?? '').toString();
      if (mounted) {
        setState(() {
          _latestCode = code;
          _creatingCode = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() => _creatingCode = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not create invite code: $e')),
        );
      }
    }
  }

  Future<void> _transferCreditsDialog(String childUid, String childName) async {
    final amtCtrl = TextEditingController(text: '20');
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Transfer Credits to $childName'),
        content: TextField(
          controller: amtCtrl,
          keyboardType: TextInputType.number,
          decoration: const InputDecoration(
            labelText: 'AI Credits to send',
            border: OutlineInputBorder(),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Transfer'),
          ),
        ],
      ),
    );

    if (ok == true) {
      final amount = int.tryParse(amtCtrl.text.trim()) ?? 0;
      if (amount <= 0) return;
      try {
        await _functions.httpsCallable('transferFamilyCredits').call({
          'childUid': childUid,
          'amount': amount,
        });
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('Transferred $amount credits to $childName.')),
          );
        }
      } catch (e) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('Transfer failed: $e')),
          );
        }
      }
    }
  }

  Future<void> _togglePauseGuardrail(String childUid, bool paused) async {
    try {
      await _functions.httpsCallable('updateChildGuardrails').call({
        'childUid': childUid,
        'accountPaused': paused,
      });
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              paused ? 'Child AI usage paused.' : 'Child AI usage resumed.',
            ),
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Guardrail update failed: $e')),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    final theme = Theme.of(context);
    final colors = theme.colorScheme;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Family & Oversight Portal'),
        actions: [
          TextButton.icon(
            onPressed: () => launchUrl(
              Uri.parse('https://akekoapp.web.app/dashboard'),
              mode: LaunchMode.externalApplication,
            ),
            icon: const Icon(Icons.open_in_new_rounded, size: 16),
            label: const Text('Web Portal'),
          ),
        ],
      ),
      body: uid == null
          ? const Center(child: Text('Sign in to manage linked children.'))
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: colors.surface,
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(color: colors.outlineVariant),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Link a Child Account',
                        style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        'Generate a 24-hour Family Invite Code and have your child enter it in their Akeko+ account.',
                        style: theme.textTheme.bodySmall,
                      ),
                      const SizedBox(height: 12),
                      if (_latestCode != null) ...[
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                          decoration: BoxDecoration(
                            color: colors.primaryContainer,
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: Row(
                            children: [
                              Expanded(
                                child: Text(
                                  _latestCode!,
                                  style: theme.textTheme.titleLarge?.copyWith(
                                    fontFamily: 'IBMPlexMono',
                                    letterSpacing: 1.5,
                                  ),
                                ),
                              ),
                              IconButton(
                                icon: const Icon(Icons.copy_rounded),
                                tooltip: 'Copy code',
                                onPressed: () {
                                  Clipboard.setData(ClipboardData(text: _latestCode!));
                                  ScaffoldMessenger.of(context).showSnackBar(
                                    const SnackBar(content: Text('Invite code copied.')),
                                  );
                                },
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 10),
                      ],
                      FilledButton.icon(
                        onPressed: _creatingCode ? null : _generateInviteCode,
                        icon: const Icon(Icons.qr_code_2_rounded, size: 18),
                        label: Text(
                          _creatingCode ? 'Generating...' : 'Generate Family Invite Code',
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 16),
                Text(
                  'Linked Children',
                  style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 8),
                StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
                  stream: _db
                      .collection('parent_child_links')
                      .where('parentUid', isEqualTo: uid)
                      .where('status', isEqualTo: 'active')
                      .snapshots(),
                  builder: (context, snap) {
                    if (snap.connectionState == ConnectionState.waiting) {
                      return const Center(child: CircularProgressIndicator());
                    }
                    final docs = snap.data?.docs ?? const [];
                    if (docs.isEmpty) {
                      return Container(
                        padding: const EdgeInsets.all(20),
                        decoration: BoxDecoration(
                          color: colors.surface,
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: colors.outlineVariant),
                        ),
                        child: Text(
                          'No children linked yet. Generate an invite code above or manage school/sponsor cohorts on the Web Portal.',
                          style: theme.textTheme.bodySmall,
                        ),
                      );
                    }

                    return Column(
                      children: docs.map((d) {
                        final data = d.data();
                        final childUid = (data['childUid'] ?? '').toString();
                        final childName = (data['childName'] ?? 'Student').toString();
                        final level = (data['currentClass'] ?? data['educationLevel'] ?? '').toString();
                        final allowance = (data['weeklyCreditAllowance'] as num?)?.toInt() ?? 50;

                        return Container(
                          margin: const EdgeInsets.only(bottom: 10),
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: colors.surface,
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(color: colors.outlineVariant),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                childName,
                                style: const TextStyle(
                                  fontWeight: FontWeight.w700,
                                  fontSize: 15,
                                ),
                              ),
                              Text(
                                '$level · Weekly allowance: $allowance credits',
                                style: theme.textTheme.bodySmall,
                              ),
                              const SizedBox(height: 10),
                              Wrap(
                                spacing: 8,
                                runSpacing: 8,
                                children: [
                                  FilledButton.tonalIcon(
                                    onPressed: () =>
                                        _transferCreditsDialog(childUid, childName),
                                    icon: const Icon(Icons.bolt_rounded, size: 16),
                                    label: const Text('Send Credits'),
                                  ),
                                  OutlinedButton.icon(
                                    onPressed: () =>
                                        _togglePauseGuardrail(childUid, true),
                                    icon: const Icon(Icons.pause_circle_outline, size: 16),
                                    label: const Text('Pause AI'),
                                  ),
                                  OutlinedButton.icon(
                                    onPressed: () =>
                                        _togglePauseGuardrail(childUid, false),
                                    icon: const Icon(Icons.play_circle_outline, size: 16),
                                    label: const Text('Resume'),
                                  ),
                                ],
                              ),
                            ],
                          ),
                        );
                      }).toList(),
                    );
                  },
                ),
              ],
            ),
    );
  }
}
