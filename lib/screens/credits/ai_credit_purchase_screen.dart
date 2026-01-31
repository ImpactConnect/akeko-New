import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter_paystack_plus/flutter_paystack_plus.dart';
import 'package:intl/intl.dart';

class AICreditPurchaseScreen extends StatefulWidget {
  const AICreditPurchaseScreen({super.key});

  @override
  State<AICreditPurchaseScreen> createState() => _AICreditPurchaseScreenState();
}

class _AICreditPurchaseScreenState extends State<AICreditPurchaseScreen> with SingleTickerProviderStateMixin {
  final _db = FirebaseFirestore.instance;
  final _functions = FirebaseFunctions.instance;
  final _auth = FirebaseAuth.instance;
  final _codeController = TextEditingController();

  late TabController _tabController;
  
  int _currentCredits = 0;
  bool _isUnlimitedPlan = false;
  bool _isLoading = false;
  bool _isRedeeming = false;
  
  List<Map<String, dynamic>> _plans = [];
  List<Map<String, dynamic>> _transactionHistory = [];

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);
    _loadUserData();
    _loadPlans();
    _loadTransactionHistory();
  }

  @override
  void dispose() {
    _tabController.dispose();
    _codeController.dispose();
    super.dispose();
  }

  Future<void> _loadUserData() async {
    final userId = _auth.currentUser?.uid;
    if (userId == null) return;

    final userDoc = await _db.collection('users').doc(userId).get();
    if (userDoc.exists) {
      setState(() {
        _currentCredits = userDoc.data()?['ai_credits'] ?? 0;
        _isUnlimitedPlan = userDoc.data()?['is_unlimited'] ?? false;
      });
    }
  }

  Future<void> _loadPlans() async {
    try {
      final plansSnapshot = await _db
          .collection('credit_plans')
          .where('active', isEqualTo: true)
          .orderBy('price')
          .get();

      setState(() {
        _plans = plansSnapshot.docs
            .map((doc) => {'id': doc.id, ...doc.data()})
            .toList();
      });
    } catch (e) {
      print('❌ Error loading credit plans: $e');
      if (mounted) {
        if (!e.toString().contains('permission-denied')) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('Error loading plans: $e'), backgroundColor: Colors.red),
          );
        }
      }
    }
  }

  Future<void> _loadTransactionHistory() async {
    final userId = _auth.currentUser?.uid;
    if (userId == null) return;

    final historySnapshot = await _db
        .collection('users')
        .doc(userId)
        .collection('transaction_history')
        .orderBy('timestamp', descending: true)
        .limit(20)
        .get();

    setState(() {
      _transactionHistory = historySnapshot.docs
          .map((doc) => {'id': doc.id, ...doc.data()})
          .toList();
    });
  }

  Future<void> _redeemCode() async {
    final code = _codeController.text.trim();
    if (code.isEmpty) {
      _showSnackBar('Please enter a code', isError: true);
      return;
    }

    setState(() => _isRedeeming = true);

    try {
      final currentUser = _auth.currentUser;
      
      if (currentUser == null) {
        _showErrorDialog('Not Signed In', 'You must be signed in to redeem a code');
        return;
      }

      final result = await _functions
          .httpsCallable('redeemSponsorCode')
          .call({
            'code': code,
            'userId': currentUser.uid,  // Include userId for App Check fallback
          });

      final data = result.data as Map<String, dynamic>;
      
      // Fetch code details for the dialog
      final codeDoc = await _db.collection('sponsor_codes').doc(code.toUpperCase()).get();
      final codeData = codeDoc.data();
      
      if (mounted) {
        _showRedemptionSuccessDialog(
          credits: data['credits_added'],
          sponsorName: codeData?['sponsor_name'],
          description: codeData?['description'],
          expiryDate: (codeData?['expiry_date'] as Timestamp?)?.toDate(),
        );
      }

      _codeController.clear();
      await _loadUserData();
      await _loadTransactionHistory();

      _showSnackBar(
        '🎉 Success! +${data['credits_added']} credits',
        isError: false,
      );
    } on FirebaseFunctionsException catch (e) {
      
      String title = 'Redemption Failed';
      String message = e.message ?? 'An unknown error occurred.';

      switch (e.code) {
        case 'not-found':
          title = 'Invalid Code';
          message = 'The code you entered does not exist. Please check and try again.';
          break;
        case 'deadline-exceeded':
          title = 'Code Expired';
          message = 'This sponsor code has expired and is no longer valid.';
          break;
        case 'resource-exhausted':
          title = 'Limit Reached';
          message = 'This code has reached its maximum usage limit.';
          break;
        case 'already-exists':
          title = 'Already Used';
          message = 'You have already redeemed this sponsor code.';
          break;
        case 'failed-precondition':
          title = 'Code Inactive';
          message = 'This code is currently not active.';
          break;
        case 'internal':
          title = 'System Error';
          message = 'A system error occurred. Please try again later.';
          break;
        case 'unavailable':
          title = 'Network Error';
          message = 'Unable to connect to the server. Please check your internet connection and try again.';
          break;
        case 'unknown':
          title = 'Connection Failed';
          message = 'Cannot reach the server. Please ensure you have a stable internet connection.';
          break;
        default:
          // Keep the original message if available, otherwise default
          if (message == 'INTERNAL') {
             message = 'An internal error occurred. Please try again.';
          }
          break;
      }
      _showErrorDialog(title, message);
    } catch (e) {
      _showSnackBar(e.toString().replaceAll('Exception: ', ''), isError: true);
    } finally {
      setState(() => _isRedeeming = false);
    }
  }

  void _showErrorDialog(String title, String message) {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(title, style: const TextStyle(fontWeight: FontWeight.bold, color: Colors.red)),
        content: Text(message),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('OK'),
          ),
        ],
      ),
    );
  }

  Future<void> _purchasePlan(Map<String, dynamic> plan) async {
    setState(() => _isLoading = true);

    try {
      final userId = _auth.currentUser?.uid;
      final userEmail = _auth.currentUser?.email ?? '';

      // Get Paystack keys from Firestore config
      final configDoc = await _db.collection('config').doc('payment').get();
      final paystackPublicKey = configDoc.data()?['paystack_public_key'] as String?;
      final paystackSecretKey = configDoc.data()?['paystack_secret_key'] as String?;

      if (paystackPublicKey == null || paystackSecretKey == null) {
        throw Exception('Payment system not configured');
      }

      // Generate unique reference
      final reference = 'akeko_${userId}_${DateTime.now().millisecondsSinceEpoch}';

      // Start Paystack transaction
      await FlutterPaystackPlus.openPaystackPopup(
        customerEmail: userEmail,
        amount: ((plan['price'] as num).toInt() * 100).toString(), // Convert to kobo
        reference: reference,
        publicKey: paystackPublicKey,
        secretKey: paystackSecretKey,
        currency: 'NGN',
        context: context,
        metadata: {
          'plan_id': plan['id'],
          'plan_name': plan['name'],
        },
        onSuccess: () async {
          // Payment successful - verify on server
          try {
            final verifyResult = await _functions
                .httpsCallable('verifyPaystackPayment')
                .call({
                  'reference': reference,
                  'plan_id': plan['id'],
                });

            final data = verifyResult.data as Map<String, dynamic>;
            
            await _loadUserData();
            await _loadTransactionHistory();

            setState(() => _isLoading = false);

            _showSnackBar(
              '✅ Payment successful! +${data['credits_added']} credits',
              isError: false,
            );
          } catch (e) {
            setState(() => _isLoading = false);
            _showSnackBar('Payment verification failed: ${e.toString()}', isError: true);
          }
        },
        onClosed: () {
          setState(() => _isLoading = false);
          _showSnackBar('Payment cancelled', isError: true);
        },
      );
    } catch (e) {
      setState(() => _isLoading = false);
      _showSnackBar(e.toString().replaceAll('Exception: ', ''), isError: true);
    }
  }

  void _showSnackBar(String message, {required bool isError}) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(message),
        backgroundColor: isError ? Colors.red : Colors.green,
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    return Scaffold(
      appBar: AppBar(
        title: const Text('AI Credits'),
        bottom: TabBar(
          controller: _tabController,
          tabs: const [
            Tab(text: 'Purchase'),
            Tab(text: 'History'),
          ],
        ),
      ),
      body: TabBarView(
        controller: _tabController,
        children: [
          _buildPurchaseTab(theme, isDark),
          _buildHistoryTab(theme, isDark),
        ],
      ),
    );
  }

  Widget _buildPurchaseTab(ThemeData theme, bool isDark) {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Balance Card
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(24),
            decoration: BoxDecoration(
              gradient: LinearGradient(
                colors: [theme.colorScheme.primary, theme.colorScheme.secondary],
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
              ),
              borderRadius: BorderRadius.circular(16),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Current Balance',
                  style: TextStyle(
                    color: Colors.white70,
                    fontSize: 14,
                  ),
                ),
                const SizedBox(height: 8),
                _isUnlimitedPlan
                    ? const Row(
                        children: [
                          Icon(Icons.all_inclusive, color: Colors.white, size: 32),
                          SizedBox(width: 8),
                          Text(
                            'Unlimited',
                            style: TextStyle(
                              color: Colors.white,
                              fontSize: 32,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                        ],
                      )
                    : Text(
                        '$_currentCredits',
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 48,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                const Text(
                  'AI Credits',
                  style: TextStyle(
                    color: Colors.white70,
                    fontSize: 14,
                  ),
                ),
              ],
            ),
          ),

          const SizedBox(height: 24),

          // Sponsor Code Section
          Text(
            'Redeem Sponsor Code',
            style: theme.textTheme.titleMedium?.copyWith(
              fontWeight: FontWeight.bold,
            ),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _codeController,
                  decoration: InputDecoration(
                    hintText: 'Enter code',
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                    filled: true,
                    fillColor: isDark ? Colors.white.withOpacity(0.05) : Colors.grey[100],
                  ),
                  textCapitalization: TextCapitalization.characters,
                ),
              ),
              const SizedBox(width: 12),
              FilledButton(
                onPressed: _isRedeeming ? null : _redeemCode,
                style: FilledButton.styleFrom(
                  padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 20),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12),
                  ),
                ),
                child: _isRedeeming
                    ? const SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Text('Redeem'),
              ),
            ],
          ),

          const SizedBox(height: 32),

          // Plans Section
          Text(
            'Purchase Credits',
            style: theme.textTheme.titleMedium?.copyWith(
              fontWeight: FontWeight.bold,
            ),
          ),
          const SizedBox(height: 12),

          if (_plans.isEmpty)
            Center(
              child: Padding(
                padding: const EdgeInsets.all(32),
                child: Column(
                  children: [
                    Icon(Icons.payment, size: 64, color: Colors.grey[400]),
                    const SizedBox(height: 16),
                    Text(
                      'No plans available',
                      style: TextStyle(color: Colors.grey[600]),
                    ),
                  ],
                ),
              ),
            )
          else
            ListView.builder(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: _plans.length,
              itemBuilder: (context, index) {
                final plan = _plans[index];
                return _buildPlanCard(plan, theme, isDark);
              },
            ),
        ],
      ),
    );
  }

  void _showRedemptionSuccessDialog({
    required int credits,
    String? sponsorName,
    String? description,
    DateTime? expiryDate,
  }) {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        contentPadding: const EdgeInsets.all(24),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.check_circle, color: Colors.green, size: 64),
            const SizedBox(height: 16),
            const Text(
              'Redemption Successful!',
              style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 24),
            _buildInfoRow('Credits Added', '+$credits', Colors.green),
            if (sponsorName != null && sponsorName.isNotEmpty)
              _buildInfoRow('Sponsor', sponsorName, Colors.deepPurple),
            if (expiryDate != null)
              _buildInfoRow('Valid Until', DateFormat('MMM d, y').format(expiryDate), Colors.orange),
            if (description != null && description.isNotEmpty) ...[
              const SizedBox(height: 16),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.grey[100],
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Note from Sponsor:',
                      style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Colors.grey),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      description,
                      style: const TextStyle(fontSize: 14, fontStyle: FontStyle.italic),
                    ),
                  ],
                ),
              ),
            ],
          ],
        ),
        actions: [
          FilledButton(
            onPressed: () => Navigator.pop(ctx),
            style: FilledButton.styleFrom(
              minimumSize: const Size(double.infinity, 45),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
            ),
            child: const Text('Awesome!'),
          ),
        ],
      ),
    );
  }

  Widget _buildInfoRow(String label, String value, Color valueColor) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: const TextStyle(color: Colors.grey)),
          Text(
            value,
            style: TextStyle(fontWeight: FontWeight.bold, color: valueColor, fontSize: 16),
          ),
        ],
      ),
    );
  }

  Widget _buildPlanCard(Map<String, dynamic> plan, ThemeData theme, bool isDark) {
    final features = (plan['features'] as List<dynamic>?)?.cast<String>() ?? [];
    final validityDays = plan['validity_days'] as int? ?? 30;

    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 24, vertical: 8),
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF1E1E2E) : Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: theme.colorScheme.primary.withOpacity(0.3),
          width: 2,
        ),
        boxShadow: [
          BoxShadow(
            color: theme.colorScheme.primary.withOpacity(0.1),
            blurRadius: 10,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Header
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              gradient: LinearGradient(
                colors: [
                  theme.colorScheme.primary,
                  theme.colorScheme.primary.withOpacity(0.8),
                ],
              ),
              borderRadius: const BorderRadius.vertical(top: Radius.circular(14)),
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      plan['name'] ?? 'Standard Plan',
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 18,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    Text(
                      '$validityDays days validity',
                      style: TextStyle(
                        color: Colors.white.withOpacity(0.8),
                        fontSize: 12,
                      ),
                    ),
                  ],
                ),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Text(
                      '₦${NumberFormat('#,##0').format(plan['price'])}',
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 24,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    Text(
                      '${plan['credits']} credits',
                      style: TextStyle(
                        color: Colors.white.withOpacity(0.8),
                        fontSize: 12,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),

          // Features List
          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'What\'s Included:',
                  style: theme.textTheme.titleSmall?.copyWith(
                    fontWeight: FontWeight.bold,
                  ),
                ),
                const SizedBox(height: 12),
                ...features.map((feature) => Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Row(
                    children: [
                      Icon(
                        Icons.check_circle,
                        color: Colors.green,
                        size: 18,
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          feature,
                          style: theme.textTheme.bodySmall,
                        ),
                      ),
                    ],
                  ),
                )),
                const SizedBox(height: 16),

                // Purchase Button
                SizedBox(
                  width: double.infinity,
                  child: FilledButton.icon(
                    onPressed: _isLoading ? null : () => _purchasePlan(plan),
                    icon: _isLoading
                        ? const SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                          )
                        : const Icon(Icons.shopping_cart),
                    label: Text(_isLoading ? 'Processing...' : 'Subscribe Now'),
                    style: FilledButton.styleFrom(
                      padding: const EdgeInsets.symmetric(vertical: 14),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(12),
                      ),
                    ),
                  ),
                ),

                // Top-up note
                const SizedBox(height: 12),
                Center(
                  child: Text(
                    'Top-up available if credits run out before expiry',
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: Colors.grey,
                      fontStyle: FontStyle.italic,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildHistoryTab(ThemeData theme, bool isDark) {
    if (_transactionHistory.isEmpty) {
      return Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(Icons.receipt_long, size: 64, color: Colors.grey[400]),
            const SizedBox(height: 16),
            Text(
              'No transactions yet',
              style: TextStyle(color: Colors.grey[600]),
            ),
          ],
        ),
      );
    }

    return ListView.builder(
      padding: const EdgeInsets.all(16),
      itemCount: _transactionHistory.length,
      itemBuilder: (context, index) {
        final transaction = _transactionHistory[index];
        return _buildHistoryItem(transaction, theme, isDark);
      },
    );
  }

  Widget _buildHistoryItem(Map<String, dynamic> transaction, ThemeData theme, bool isDark) {
    final type = transaction['type'] as String;
    final amount = transaction['amount'] as int;
    final description = transaction['description'] as String;
    final timestamp = (transaction['timestamp'] as Timestamp?)?.toDate();

    IconData icon;
    Color iconColor;
    
    switch (type) {
      case 'purchase':
        icon = Icons.shopping_cart;
        iconColor = Colors.blue;
        break;
      case 'redemption':
        icon = Icons.card_giftcard;
        iconColor = Colors.green;
        break;
      case 'bonus':
        icon = Icons.celebration;
        iconColor = Colors.orange;
        break;
      default:
        icon = Icons.attach_money;
        iconColor = Colors.grey;
    }

    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF1E1E2E) : Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(
          color: isDark ? Colors.white12 : Colors.grey[200]!,
        ),
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(
              color: iconColor.withOpacity(0.1),
              shape: BoxShape.circle,
            ),
            child: Icon(icon, color: iconColor, size: 20),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  description,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    fontWeight: FontWeight.w500,
                  ),
                ),
                if (timestamp != null)
                  Text(
                    DateFormat('MMM d, y • h:mm a').format(timestamp),
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: Colors.grey,
                    ),
                  ),
              ],
            ),
          ),
          Text(
            '+$amount',
            style: theme.textTheme.titleSmall?.copyWith(
              color: Colors.green,
              fontWeight: FontWeight.bold,
            ),
          ),
        ],
      ),
    );
  }
}
