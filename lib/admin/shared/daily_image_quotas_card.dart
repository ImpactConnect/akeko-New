import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';

/// Shared Admin control panel for configuring daily image generation quotas
/// across Free Tier, Legacy Unlimited Pro, and every created Subscription Plan.
/// Embedded in both Monetization -> Subscription Plans and AI Control -> Core Tutor AI.
class DailyImageQuotasCard extends StatefulWidget {
  const DailyImageQuotasCard({
    super.key,
    this.onSaved,
  });

  final VoidCallback? onSaved;

  @override
  State<DailyImageQuotasCard> createState() => _DailyImageQuotasCardState();
}

class _DailyImageQuotasCardState extends State<DailyImageQuotasCard> {
  final _db = FirebaseFirestore.instance;
  final _freeCapCtrl = TextEditingController(text: '2');
  final _legacyProCapCtrl = TextEditingController(text: '5');
  final Map<String, TextEditingController> _planCapCtrls = {};

  List<Map<String, dynamic>> _plans = [];
  bool _loading = true;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _freeCapCtrl.dispose();
    _legacyProCapCtrl.dispose();
    for (final c in _planCapCtrls.values) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final monFuture = _db.collection('app_config').doc('monetization_settings').get();
      final plansFuture = _db.collection('subscription_plans').get();
      final monSnap = await monFuture;
      final plansSnap = await plansFuture;

      final monData = monSnap.data() ?? <String, dynamic>{};
      _freeCapCtrl.text = ((monData['free_daily_hd_image_cap'] as num?)?.toInt() ?? 2).toString();
      _legacyProCapCtrl.text =
          ((monData['unlimited_daily_hd_image_cap'] as num?)?.toInt() ?? 5).toString();

      final plans = plansSnap.docs
          .map((d) => <String, dynamic>{'id': d.id, ...d.data()})
          .where((p) => (p['audience'] ?? 'student') != 'addon')
          .toList();
      plans.sort((a, b) {
        final oa = (a['sort_order'] as num?)?.toInt() ?? 100;
        final ob = (b['sort_order'] as num?)?.toInt() ?? 100;
        if (oa != ob) return oa.compareTo(ob);
        return ((a['price_ngn'] ?? a['price'] ?? 0) as num)
            .compareTo((b['price_ngn'] ?? b['price'] ?? 0) as num);
      });

      for (final c in _planCapCtrls.values) {
        c.dispose();
      }
      _planCapCtrls.clear();
      for (final p in plans) {
        final id = p['id'] as String;
        final quotas = (p['quotas'] as Map<String, dynamic>?) ?? {};
        final cap = (quotas['daily_hd_image_cap'] as num?)?.toInt() ?? 0;
        _planCapCtrls[id] = TextEditingController(text: cap.toString());
      }

      if (mounted) {
        setState(() {
          _plans = plans;
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) setState(() => _loading = false);
      _snack('Could not load daily image quotas: $e', isError: true);
    }
  }

  Future<void> _saveAll() async {
    setState(() => _saving = true);
    try {
      final batch = _db.batch();
      final freeVal = int.tryParse(_freeCapCtrl.text.trim());
      final legacyVal = int.tryParse(_legacyProCapCtrl.text.trim());

      batch.set(
        _db.collection('app_config').doc('monetization_settings'),
        {
          'free_daily_hd_image_cap': (freeVal != null && freeVal >= 0) ? freeVal : 0,
          'unlimited_daily_hd_image_cap': (legacyVal != null && legacyVal >= 0) ? legacyVal : 0,
          'updatedAt': FieldValue.serverTimestamp(),
        },
        SetOptions(merge: true),
      );

      for (final p in _plans) {
        final id = p['id'] as String;
        final parsed = int.tryParse(_planCapCtrls[id]?.text.trim() ?? '');
        final safeCap = (parsed != null && parsed >= 0) ? parsed : 0;
        batch.set(
          _db.collection('subscription_plans').doc(id),
          {
            'quotas': {'daily_hd_image_cap': safeCap},
            'updated_at': FieldValue.serverTimestamp(),
          },
          SetOptions(merge: true),
        );
      }

      await batch.commit();
      await _load();
      widget.onSaved?.call();
      _snack('Saved daily image generation limits for all plans.');
    } catch (e) {
      _snack('Failed to save daily image limits: $e', isError: true);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  void _snack(String msg, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).clearSnackBars();
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        behavior: SnackBarBehavior.floating,
        margin: const EdgeInsets.all(16),
        content: Text(msg),
        backgroundColor: isError ? Colors.red.shade700 : Colors.green.shade700,
      ),
    );
  }

  Widget _quotaRow({
    required String title,
    required String subtitle,
    required TextEditingController controller,
    String? badge,
  }) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      decoration: BoxDecoration(
        color: Colors.grey.shade50,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: Colors.grey.shade300),
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Wrap(
                  spacing: 8,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Text(
                      title,
                      style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                    ),
                    if (badge != null)
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                        decoration: BoxDecoration(
                          color: Colors.blue.shade50,
                          borderRadius: BorderRadius.circular(6),
                        ),
                        child: Text(
                          badge,
                          style: TextStyle(
                            fontSize: 10.5,
                            fontWeight: FontWeight.bold,
                            color: Colors.blue.shade800,
                          ),
                        ),
                      ),
                  ],
                ),
                const SizedBox(height: 2),
                Text(
                  subtitle,
                  style: TextStyle(fontSize: 11.5, color: Colors.grey.shade700),
                ),
              ],
            ),
          ),
          const SizedBox(width: 12),
          SizedBox(
            width: 155,
            child: TextField(
              controller: controller,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(
                labelText: 'Images / Day',
                helperText: '0 = Unlimited',
                isDense: true,
                filled: true,
                fillColor: Colors.white,
                border: OutlineInputBorder(),
              ),
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: Colors.indigo.shade200),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.image_search_outlined, color: Colors.indigo.shade700, size: 20),
              const SizedBox(width: 8),
              const Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Daily Image Generation Quotas (Free Tier & Each Subscription Plan)',
                      style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                    ),
                    SizedBox(height: 2),
                    Text(
                      'Set how many new diagrams each tier can generate per day (0 = Unlimited). Exceeding this prompts users to upgrade or wait until tomorrow.',
                      style: TextStyle(fontSize: 11.5, color: Colors.black54),
                    ),
                  ],
                ),
              ),
              IconButton(
                tooltip: 'Reload quotas',
                onPressed: _loading ? null : _load,
                icon: const Icon(Icons.refresh, size: 18),
              ),
              const SizedBox(width: 6),
              FilledButton.icon(
                onPressed: (_loading || _saving) ? null : _saveAll,
                icon: _saving
                    ? const SizedBox(
                        width: 14,
                        height: 14,
                        child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                      )
                    : const Icon(Icons.save_outlined, size: 16),
                label: Text(_saving ? 'Saving...' : 'Save Image Quotas'),
              ),
            ],
          ),
          const SizedBox(height: 14),
          if (_loading)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 20),
              child: Center(child: CircularProgressIndicator()),
            )
          else
            Column(
              children: [
                _quotaRow(
                  title: 'Free Tier (Users Without Active Subscription)',
                  subtitle: 'Applies to free accounts & pay-as-you-go credit wallets unless overridden by a Free Plan.',
                  badge: 'Default Free',
                  controller: _freeCapCtrl,
                ),
                const SizedBox(height: 8),
                _quotaRow(
                  title: 'Legacy Unlimited Pro (is_unlimited flag)',
                  subtitle: 'Applies to grandfathered Unlimited Pro accounts without an active planId.',
                  badge: 'Legacy Pro',
                  controller: _legacyProCapCtrl,
                ),
                if (_plans.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Align(
                    alignment: Alignment.centerLeft,
                    child: Text(
                      'Published & Draft Subscription Plans (${_plans.length})',
                      style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 12.5),
                    ),
                  ),
                  const SizedBox(height: 8),
                  ..._plans.map((p) {
                    final id = p['id'] as String;
                    final quotas = (p['quotas'] as Map<String, dynamic>?) ?? {};
                    final aud = (p['audience'] ?? 'student').toString().toUpperCase();
                    final monthlyImg = (quotas['monthly_hd_images'] as num?)?.toInt() ?? 0;
                    final price = (p['price_ngn'] ?? p['price'] ?? 0) as num;
                    return Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: _quotaRow(
                        title: p['name']?.toString() ?? 'Untitled Plan',
                        subtitle:
                            '₦$price · Monthly allowance: $monthlyImg img/mo · ${p['active'] == false ? 'Inactive' : 'Active'}',
                        badge: aud,
                        controller: _planCapCtrls[id]!,
                      ),
                    );
                  }),
                ],
              ],
            ),
        ],
      ),
    );
  }
}
