import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:url_launcher/url_launcher.dart';

/// Unified Akeko+ Credits, Subscriptions, Boost Packs & Quota Screen.
/// - Reads live entitlements & daily quotas from `getEffectiveSubscriptionStatus`
/// - Displays combined spendable credits (`ai_credits + org_credits`)
/// - Loads plans from `subscription_plans` (with Boost Packs & role-matched tiers)
/// - Uses server-side `initializePaystackCheckout` + `verifyPaystackPayment` (zero client secrets!)
/// - Supports `validateCheckoutPromoCode` & `redeemSponsorCode`
class AICreditPurchaseScreen extends StatefulWidget {
  const AICreditPurchaseScreen({super.key});

  @override
  State<AICreditPurchaseScreen> createState() => _AICreditPurchaseScreenState();
}

class _AICreditPurchaseScreenState extends State<AICreditPurchaseScreen>
    with SingleTickerProviderStateMixin {
  final _db = FirebaseFirestore.instance;
  final _functions = FirebaseFunctions.instance;
  final _auth = FirebaseAuth.instance;
  final _sponsorCodeCtrl = TextEditingController();
  final _promoCodeCtrl = TextEditingController();

  late TabController _tabController;

  int _personalCredits = 0;
  int _orgCredits = 0;
  int _voiceAddon = 0;
  int _hdImagesAddon = 0;
  int _hdImagesToday = 0;
  int _hdImagesDailyLimit = 2;
  int _voiceTurnsMonth = 0;
  int _voiceTurnsMonthlyLimit = 30;
  bool _isUnlimited = false;
  String _userRole = 'student';
  String _activePlanLabel = 'Free Starter';

  bool _loadingStatus = true;
  bool _loadingPlans = true;
  bool _checkingOut = false;
  bool _redeeming = false;
  bool _validatingPromo = false;

  String? _appliedPromoCode;
  int _appliedPromoPercent = 0;
  String? _pendingReference;
  String? _pendingPlanId;

  List<Map<String, dynamic>> _subscriptionPlans = [];
  List<Map<String, dynamic>> _addonPlans = [];
  List<Map<String, dynamic>> _transactions = [];

  int get _totalSpendableCredits => _personalCredits + _orgCredits;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 3, vsync: this);
    _loadAll();
  }

  @override
  void dispose() {
    _tabController.dispose();
    _sponsorCodeCtrl.dispose();
    _promoCodeCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadAll() async {
    await Future.wait([
      _loadSubscriptionStatus(),
      _loadPlans(),
      _loadTransactionHistory(),
    ]);
  }

  Future<void> _loadSubscriptionStatus() async {
    final uid = _auth.currentUser?.uid;
    if (uid == null) return;
    if (mounted) setState(() => _loadingStatus = true);

    try {
      final callable = _functions.httpsCallable(
        'getEffectiveSubscriptionStatus',
        options: HttpsCallableOptions(timeout: const Duration(seconds: 25)),
      );
      final res = await callable.call();
      final data = Map<String, dynamic>.from(res.data as Map? ?? const {});
      final wallets = Map<String, dynamic>.from(data['wallets'] as Map? ?? const {});
      final usage = Map<String, dynamic>.from(data['usage'] as Map? ?? const {});
      final quotas = Map<String, dynamic>.from(data['quotas'] as Map? ?? const {});
      final sources = (data['sources'] as List?) ?? const [];

      if (mounted) {
        setState(() {
          _userRole = (data['role'] ?? 'student').toString().toLowerCase();
          _personalCredits = (wallets['personalCredits'] as num?)?.toInt() ?? 0;
          _orgCredits = (wallets['orgCredits'] as num?)?.toInt() ?? 0;
          _voiceAddon = (wallets['voiceTurnsAddon'] as num?)?.toInt() ?? 0;
          _hdImagesAddon = (wallets['hdImagesAddon'] as num?)?.toInt() ?? 0;
          _hdImagesToday = (usage['hdImagesToday'] as num?)?.toInt() ?? 0;
          _hdImagesDailyLimit = (quotas['daily_hd_images'] as num?)?.toInt() ??
              (quotas['monthly_hd_images'] as num?)?.toInt() ??
              2;
          _voiceTurnsMonth = (usage['voiceTurnsMonth'] as num?)?.toInt() ?? 0;
          _voiceTurnsMonthlyLimit =
              (quotas['monthly_voice_turns'] as num?)?.toInt() ?? 30;
          _isUnlimited = data['fairUseUnlimitedText'] == true;
          _activePlanLabel = sources.isNotEmpty
              ? sources.first.toString()
              : (_isUnlimited ? 'Unlimited Plan' : 'Free Starter');
          _loadingStatus = false;
        });
      }
    } catch (_) {
      // Fallback to direct user doc read if callable is briefly unreachable
      try {
        final snap = await _db.collection('users').doc(uid).get();
        final d = snap.data() ?? {};
        if (mounted) {
          setState(() {
            _userRole = (d['role'] ?? 'student').toString().toLowerCase();
            _personalCredits = (d['ai_credits'] as num?)?.toInt() ?? 0;
            _orgCredits = (d['org_credits'] as num?)?.toInt() ?? 0;
            _voiceAddon = (d['voice_turns_addon'] as num?)?.toInt() ?? 0;
            _hdImagesAddon = (d['hd_images_addon'] as num?)?.toInt() ?? 0;
            _isUnlimited = d['is_unlimited'] == true || d['ai_unlimited'] == true;
            _loadingStatus = false;
          });
        }
      } catch (_) {
        if (mounted) setState(() => _loadingStatus = false);
      }
    }
  }

  String _audienceForRole(String role) {
    if (role == 'parent') return 'parent';
    if (role == 'institution_admin' || role == 'teacher') return 'institution';
    if (role == 'sponsor') return 'sponsor';
    return 'student';
  }

  Future<void> _loadPlans() async {
    if (mounted) setState(() => _loadingPlans = true);
    try {
      final snap = await _db
          .collection('subscription_plans')
          .where('active', isEqualTo: true)
          .get();

      final List<Map<String, dynamic>> raw = snap.docs
          .map((d) => {'id': d.id, ...d.data()})
          .where((p) => p['is_public'] != false)
          .toList();

      raw.sort((a, b) {
        final ta = (a['tier_level'] as num?)?.toInt() ?? 99;
        final tb = (b['tier_level'] as num?)?.toInt() ?? 99;
        if (ta != tb) return ta.compareTo(tb);
        final pa = (a['price_ngn'] ?? a['price'] ?? 0) as num;
        final pb = (b['price_ngn'] ?? b['price'] ?? 0) as num;
        return pa.compareTo(pb);
      });

      final targetAudience = _audienceForRole(_userRole);
      final subs = raw.where((p) {
        final aud = (p['audience'] ?? 'student').toString().toLowerCase();
        return aud == targetAudience || (targetAudience == 'student' && aud == 'student');
      }).toList();
      final addons = raw
          .where((p) => (p['audience'] ?? '').toString().toLowerCase() == 'addon')
          .toList();

      if (mounted) {
        setState(() {
          _subscriptionPlans = subs.isNotEmpty
              ? subs
              : raw.where((p) => (p['audience'] ?? 'student') != 'addon').toList();
          _addonPlans = addons;
          _loadingPlans = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() => _loadingPlans = false);
        _showSnackBar('Could not load plans. Pull to refresh.', isError: true);
      }
    }
  }

  Future<void> _loadTransactionHistory() async {
    final uid = _auth.currentUser?.uid;
    if (uid == null) return;
    try {
      final snap = await _db
          .collection('users')
          .doc(uid)
          .collection('transaction_history')
          .orderBy('timestamp', descending: true)
          .limit(25)
          .get();
      if (mounted) {
        setState(() {
          _transactions = snap.docs.map((d) => {'id': d.id, ...d.data()}).toList();
        });
      }
    } catch (_) {}
  }

  Future<void> _validatePromo() async {
    final code = _promoCodeCtrl.text.trim().toUpperCase();
    if (code.isEmpty) {
      setState(() {
        _appliedPromoCode = null;
        _appliedPromoPercent = 0;
      });
      return;
    }
    setState(() => _validatingPromo = true);
    try {
      final fn = _functions.httpsCallable('validateCheckoutPromoCode');
      final res = await fn.call({'code': code});
      final data = Map<String, dynamic>.from(res.data as Map? ?? const {});
      if (data['valid'] == true) {
        setState(() {
          _appliedPromoCode = code;
          _appliedPromoPercent = (data['discount_percent'] as num?)?.toInt() ?? 0;
        });
        _showSnackBar(
          'Promo $code applied ($_appliedPromoPercent% off).',
          isError: false,
        );
      } else {
        setState(() {
          _appliedPromoCode = null;
          _appliedPromoPercent = 0;
        });
        _showSnackBar(
          (data['message'] ?? 'Promo code is not valid.').toString(),
          isError: true,
        );
      }
    } catch (e) {
      _showSnackBar('Could not validate promo code.', isError: true);
    } finally {
      if (mounted) setState(() => _validatingPromo = false);
    }
  }

  Future<void> _startServerCheckout(Map<String, dynamic> plan) async {
    if (_checkingOut) return;
    final planId = (plan['id'] ?? '').toString();
    final priceNgn = (plan['price_ngn'] ?? plan['price'] ?? 0) as num;
    if (priceNgn <= 0) {
      _showSnackBar('This starter plan is already free.', isError: false);
      return;
    }

    setState(() => _checkingOut = true);
    try {
      final initFn = _functions.httpsCallable(
        'initializePaystackCheckout',
        options: HttpsCallableOptions(timeout: const Duration(seconds: 45)),
      );
      final res = await initFn.call({
        'plan_id': planId,
        if (_appliedPromoCode != null) 'promo_code': _appliedPromoCode,
      });
      final data = Map<String, dynamic>.from(res.data as Map? ?? const {});
      final authUrl = (data['authorizationUrl'] ?? data['authorization_url'] ?? '')
          .toString()
          .trim();
      final reference = (data['reference'] ?? '').toString().trim();

      if (authUrl.isEmpty || reference.isEmpty) {
        throw Exception('Checkout session could not be initialized.');
      }

      setState(() {
        _pendingReference = reference;
        _pendingPlanId = planId;
      });

      final uri = Uri.parse(authUrl);
      final launched = await launchUrl(uri, mode: LaunchMode.externalApplication);
      if (!launched) {
        throw Exception('Could not open secure Paystack checkout page.');
      }

      if (mounted) {
        _showPendingVerificationDialog(
          planName: (plan['name'] ?? 'Selected Plan').toString(),
          reference: reference,
          planId: planId,
        );
      }
    } on FirebaseFunctionsException catch (e) {
      _showSnackBar(e.message ?? 'Checkout initialization failed.', isError: true);
    } catch (e) {
      _showSnackBar(e.toString().replaceFirst('Exception: ', ''), isError: true);
    } finally {
      if (mounted) setState(() => _checkingOut = false);
    }
  }

  void _showPendingVerificationDialog({
    required String planName,
    required String reference,
    required String planId,
  }) {
    bool verifying = false;
    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => StatefulBuilder(
        builder: (dialogCtx, setDialogState) => AlertDialog(
          title: const Text('Complete Your Payment'),
          content: Text(
            'Finish paying for "$planName" in the Paystack window, then tap "I Have Paid" below to credit your account immediately.\n\nRef: $reference',
          ),
          actions: [
            TextButton(
              onPressed: verifying ? null : () => Navigator.pop(dialogCtx),
              child: const Text('Close'),
            ),
            FilledButton(
              onPressed: verifying
                  ? null
                  : () async {
                      setDialogState(() => verifying = true);
                      final ok = await _verifyPayment(reference, planId);
                      if (!dialogCtx.mounted) return;
                      if (ok) {
                        Navigator.pop(dialogCtx);
                      } else {
                        setDialogState(() => verifying = false);
                      }
                    },
              child: verifying
                  ? const SizedBox(
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        color: Colors.white,
                      ),
                    )
                  : const Text('I Have Paid — Verify'),
            ),
          ],
        ),
      ),
    );
  }

  Future<bool> _verifyPayment(String reference, String planId) async {
    try {
      final verifyFn = _functions.httpsCallable(
        'verifyPaystackPayment',
        options: HttpsCallableOptions(timeout: const Duration(seconds: 45)),
      );
      final res = await verifyFn.call({
        'reference': reference,
        'plan_id': planId,
        if (_appliedPromoCode != null) 'promo_code': _appliedPromoCode,
      });
      final data = Map<String, dynamic>.from(res.data as Map? ?? const {});
      if (mounted) {
        setState(() {
          _pendingReference = null;
          _pendingPlanId = null;
        });
      }
      await _loadAll();
      _showSnackBar(
        'Payment verified! Plan "${data['plan'] ?? ''}" activated.',
        isError: false,
      );
      return true;
    } on FirebaseFunctionsException catch (e) {
      if (e.code == 'already-exists') {
        await _loadAll();
        _showSnackBar('Payment already verified and applied to your wallet.', isError: false);
        return true;
      }
      _showSnackBar(
        e.message ?? 'Payment not confirmed yet. Complete checkout and retry.',
        isError: true,
      );
      return false;
    } catch (e) {
      _showSnackBar('Verification error: $e', isError: true);
      return false;
    }
  }

  Future<void> _redeemSponsorCode() async {
    final code = _sponsorCodeCtrl.text.trim().toUpperCase();
    if (code.isEmpty) {
      _showSnackBar('Enter a sponsor or voucher code first.', isError: true);
      return;
    }
    setState(() => _redeeming = true);
    try {
      final fn = _functions.httpsCallable('redeemSponsorCode');
      final res = await fn.call({'code': code});
      final data = Map<String, dynamic>.from(res.data as Map? ?? const {});
      _sponsorCodeCtrl.clear();
      await _loadAll();
      final added = data['credits_added'] ?? 0;
      _showSnackBar('Code redeemed! +$added AI credits added.', isError: false);
    } on FirebaseFunctionsException catch (e) {
      _showSnackBar(e.message ?? 'Could not redeem code.', isError: true);
    } catch (e) {
      _showSnackBar('Redemption error: $e', isError: true);
    } finally {
      if (mounted) setState(() => _redeeming = false);
    }
  }

  void _showSnackBar(String message, {required bool isError}) {
    if (!mounted) return;
    final colors = Theme.of(context).colorScheme;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(message),
        backgroundColor: isError ? colors.error : colors.secondary,
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  String _formatNaira(num amount) {
    if (amount <= 0) return 'Free';
    return 'NGN ${NumberFormat('#,###').format(amount)}';
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Credits & Subscriptions'),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh_rounded),
            tooltip: 'Refresh wallet',
            onPressed: _loadAll,
          ),
        ],
        bottom: TabBar(
          controller: _tabController,
          tabs: const [
            Tab(text: 'Plans'),
            Tab(text: 'Boost & Codes'),
            Tab(text: 'History'),
          ],
        ),
      ),
      body: Column(
        children: [
          _buildWalletSummaryCard(theme, colors),
          if (_pendingReference != null && _pendingPlanId != null)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
              child: Card(
                color: colors.primaryContainer,
                child: ListTile(
                  dense: true,
                  leading: Icon(Icons.receipt_long_rounded, color: colors.primary),
                  title: const Text(
                    'Pending Paystack checkout',
                    style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                  ),
                  subtitle: Text('Ref: $_pendingReference', style: const TextStyle(fontSize: 11)),
                  trailing: TextButton(
                    onPressed: () => _verifyPayment(_pendingReference!, _pendingPlanId!),
                    child: const Text('Verify'),
                  ),
                ),
              ),
            ),
          Expanded(
            child: TabBarView(
              controller: _tabController,
              children: [
                _buildPlansTab(theme, colors),
                _buildBoostAndCodesTab(theme, colors),
                _buildHistoryTab(theme, colors),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildWalletSummaryCard(ThemeData theme, ColorScheme colors) {
    return Container(
      margin: const EdgeInsets.fromLTRB(16, 12, 16, 10),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: colors.surface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: colors.outlineVariant),
      ),
      child: _loadingStatus
          ? const SizedBox(
              height: 68,
              child: Center(child: CircularProgressIndicator(strokeWidth: 2)),
            )
          : Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: colors.primary.withValues(alpha: 0.12),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Icon(Icons.bolt_rounded, color: colors.primary, size: 22),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            _isUnlimited
                                ? 'Unlimited Plan Active'
                                : '$_totalSpendableCredits Spendable AI Credits',
                            style: theme.textTheme.titleMedium?.copyWith(
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            _orgCredits > 0
                                ? 'Personal: $_personalCredits · Sponsored/School: $_orgCredits'
                                : 'Active tier: $_activePlanLabel',
                            style: theme.textTheme.bodySmall,
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    _quotaChip(
                      colors,
                      Icons.image_outlined,
                      'Diagrams Today: $_hdImagesToday/${_hdImagesDailyLimit > 0 ? _hdImagesDailyLimit : "∞"}${_hdImagesAddon > 0 ? " (+$_hdImagesAddon boost)" : ""}',
                    ),
                    _quotaChip(
                      colors,
                      Icons.mic_none_rounded,
                      'Voice Month: $_voiceTurnsMonth/${_voiceTurnsMonthlyLimit > 0 ? _voiceTurnsMonthlyLimit : "∞"}${_voiceAddon > 0 ? " (+$_voiceAddon boost)" : ""}',
                    ),
                  ],
                ),
              ],
            ),
    );
  }

  Widget _quotaChip(ColorScheme colors, IconData icon, String text) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: colors.surfaceContainerHighest,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 14, color: colors.primary),
          const SizedBox(width: 6),
          Text(
            text,
            style: TextStyle(
              fontSize: 11.5,
              fontWeight: FontWeight.w600,
              color: colors.onSurface,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildPlansTab(ThemeData theme, ColorScheme colors) {
    if (_loadingPlans) {
      return const Center(child: CircularProgressIndicator());
    }
    return RefreshIndicator(
      onRefresh: _loadAll,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
        children: [
          // Optional checkout promo bar
          Container(
            padding: const EdgeInsets.all(12),
            margin: const EdgeInsets.only(bottom: 12),
            decoration: BoxDecoration(
              color: colors.surface,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: colors.outlineVariant),
            ),
            child: Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _promoCodeCtrl,
                    textCapitalization: TextCapitalization.characters,
                    decoration: const InputDecoration(
                      hintText: 'Optional checkout promo code',
                      border: InputBorder.none,
                      isDense: true,
                    ),
                  ),
                ),
                TextButton(
                  onPressed: _validatingPromo ? null : _validatePromo,
                  child: Text(_validatingPromo ? 'Checking...' : 'Apply'),
                ),
              ],
            ),
          ),
          if (_subscriptionPlans.isEmpty)
            const Padding(
              padding: EdgeInsets.all(24),
              child: Center(child: Text('No active plans found right now.')),
            )
          else
            ..._subscriptionPlans.map((plan) => _buildPlanCard(plan, theme, colors)),
        ],
      ),
    );
  }

  Widget _buildPlanCard(
    Map<String, dynamic> plan,
    ThemeData theme,
    ColorScheme colors,
  ) {
    final name = (plan['name'] ?? 'Plan').toString();
    final desc = (plan['description'] ?? '').toString();
    final rawPrice = (plan['price_ngn'] ?? plan['price'] ?? 0) as num;
    final discountedPrice = _appliedPromoPercent > 0 && rawPrice > 0
        ? (rawPrice * (1 - _appliedPromoPercent / 100)).round()
        : rawPrice;
    final billingCycle = (plan['billing_cycle'] ?? 'monthly').toString();
    final quotas = Map<String, dynamic>.from(plan['quotas'] as Map? ?? const {});
    final monthlyCredits = (quotas['monthly_ai_credits'] ?? plan['credits'] ?? 0) as num;
    final dailyImages = (quotas['daily_hd_images'] as num?)?.toInt();
    final monthlyVoice = (quotas['monthly_voice_turns'] as num?)?.toInt();
    final isPopular = plan['is_popular'] == true || plan['popular'] == true;
    final isUnlimitedText =
        plan['fair_use_unlimited_text'] == true || plan['is_unlimited'] == true;

    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: colors.surface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: isPopular ? colors.primary : colors.outlineVariant,
          width: isPopular ? 1.8 : 1,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  name,
                  style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
                ),
              ),
              if (isPopular)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: colors.primary.withValues(alpha: 0.14),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Text(
                    'Recommended',
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: colors.primary,
                    ),
                  ),
                ),
            ],
          ),
          if (desc.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(desc, style: theme.textTheme.bodySmall),
          ],
          const SizedBox(height: 12),
          Row(
            crossAxisAlignment: CrossAxisAlignment.baseline,
            textBaseline: TextBaseline.alphabetic,
            children: [
              Text(
                _formatNaira(discountedPrice),
                style: theme.textTheme.headlineSmall?.copyWith(
                  fontWeight: FontWeight.w800,
                  color: colors.primary,
                ),
              ),
              if (rawPrice > 0) ...[
                const SizedBox(width: 6),
                Text('/ $billingCycle', style: theme.textTheme.bodySmall),
              ],
            ],
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              _quotaChip(
                colors,
                Icons.auto_awesome_outlined,
                isUnlimitedText ? 'Fair-Use Unlimited Tutor' : '$monthlyCredits AI Credits',
              ),
              if (dailyImages != null)
                _quotaChip(colors, Icons.image_outlined, '$dailyImages HD Diagrams / day'),
              if (monthlyVoice != null && monthlyVoice > 0)
                _quotaChip(colors, Icons.mic_none_rounded, '$monthlyVoice Voice Turns / mo'),
            ],
          ),
          const SizedBox(height: 14),
          SizedBox(
            width: double.infinity,
            child: FilledButton(
              onPressed: _checkingOut || rawPrice <= 0
                  ? null
                  : () => _startServerCheckout(plan),
              child: Text(
                rawPrice <= 0
                    ? 'Included Free'
                    : (_checkingOut ? 'Initializing Paystack...' : 'Subscribe with Paystack'),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildBoostAndCodesTab(ThemeData theme, ColorScheme colors) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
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
              Row(
                children: [
                  Icon(Icons.card_giftcard_rounded, color: colors.primary),
                  const SizedBox(width: 8),
                  Text(
                    'Redeem Sponsor or Voucher Code',
                    style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Text(
                'Have a scholarship sponsor cohort code or credit voucher? Enter it below to unlock credits or sponsored seats immediately.',
                style: theme.textTheme.bodySmall,
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _sponsorCodeCtrl,
                textCapitalization: TextCapitalization.characters,
                decoration: const InputDecoration(
                  labelText: 'Sponsor / Voucher Code',
                  hintText: 'e.g. SPON-ABC123',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 12),
              SizedBox(
                width: double.infinity,
                child: FilledButton(
                  onPressed: _redeeming ? null : _redeemSponsorCode,
                  child: Text(_redeeming ? 'Redeeming...' : 'Redeem Code'),
                ),
              ),
            ],
          ),
        ),
        if (_addonPlans.isNotEmpty) ...[
          const SizedBox(height: 20),
          Text(
            'One-Time Boost Packs',
            style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 8),
          ..._addonPlans.map((plan) => _buildPlanCard(plan, theme, colors)),
        ],
      ],
    );
  }

  Widget _buildHistoryTab(ThemeData theme, ColorScheme colors) {
    if (_transactions.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Text(
            'No credit or subscription transactions yet.',
            style: theme.textTheme.bodyMedium?.copyWith(color: colors.onSurfaceVariant),
          ),
        ),
      );
    }
    return ListView.separated(
      padding: const EdgeInsets.all(16),
      itemCount: _transactions.length,
      separatorBuilder: (_, __) => const SizedBox(height: 8),
      itemBuilder: (context, idx) {
        final tx = _transactions[idx];
        final amount = (tx['amount'] as num?)?.toInt() ?? 0;
        final desc = (tx['description'] ?? tx['type'] ?? 'Wallet activity').toString();
        final ts = tx['timestamp'];
        final dateStr = ts is Timestamp
            ? DateFormat('MMM d, yyyy · h:mm a').format(ts.toDate())
            : '';

        return Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: colors.surface,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: colors.outlineVariant),
          ),
          child: Row(
            children: [
              Icon(
                amount >= 0 ? Icons.add_circle_outline : Icons.remove_circle_outline,
                color: amount >= 0 ? colors.secondary : colors.error,
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      desc,
                      style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13.5),
                    ),
                    if (dateStr.isNotEmpty)
                      Text(dateStr, style: theme.textTheme.bodySmall),
                  ],
                ),
              ),
              Text(
                '${amount >= 0 ? '+' : ''}$amount',
                style: TextStyle(
                  fontWeight: FontWeight.w700,
                  color: amount >= 0 ? colors.secondary : colors.error,
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}
