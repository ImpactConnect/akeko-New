import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:intl/intl.dart';

class CreditsManagementView extends StatefulWidget {
  const CreditsManagementView({super.key});

  @override
  State<CreditsManagementView> createState() => _CreditsManagementViewState();
}

class _CreditsManagementViewState extends State<CreditsManagementView> with SingleTickerProviderStateMixin {
  final _db = FirebaseFirestore.instance;
  late TabController _tabController;

  List<Map<String, dynamic>> _plans = [];
  List<Map<String, dynamic>> _codes = [];

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);
    _loadData();
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  Future<void> _loadData() async {
    await Future.wait([_loadPlans(), _loadCodes()]);
  }

  Future<void> _loadPlans() async {
    try {
      debugPrint('[CreditsManagement] Loading credit plans...');
      final snapshot = await _db.collection('credit_plans').orderBy('price').get();
      debugPrint('[CreditsManagement] Loaded ${snapshot.docs.length} plans');
      
      if (mounted) {
        setState(() {
          _plans = snapshot.docs.map((doc) => {'id': doc.id, ...doc.data()}).toList();
        });
      }
    } catch (e) {
      debugPrint('[CreditsManagement] Error loading plans: $e');
      // Try without orderBy if index doesn't exist
      try {
        final snapshot = await _db.collection('credit_plans').get();
        debugPrint('[CreditsManagement] Loaded ${snapshot.docs.length} plans (no ordering)');
        
        if (mounted) {
          setState(() {
            _plans = snapshot.docs.map((doc) => {'id': doc.id, ...doc.data()}).toList();
            // Sort in memory by price
            _plans.sort((a, b) => (a['price'] ?? 0).compareTo(b['price'] ?? 0));
          });
        }
      } catch (e2) {
        debugPrint('[CreditsManagement] Error loading plans (fallback): $e2');
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('Error loading plans: $e2'), backgroundColor: Colors.red),
          );
        }
      }
    }
  }

  Future<void> _loadCodes() async {
    try {
      debugPrint('[CreditsManagement] Loading sponsor codes...');
      final snapshot = await _db.collection('sponsor_codes').orderBy('created_at', descending: true).limit(50).get();
      debugPrint('[CreditsManagement] Loaded ${snapshot.docs.length} codes');
      
      if (mounted) {
        setState(() {
          _codes = snapshot.docs.map((doc) => {'id': doc.id, ...doc.data()}).toList();
        });
      }
    } catch (e) {
      debugPrint('[CreditsManagement] Error loading codes: $e');
      // Try without orderBy if index doesn't exist
      try {
        final snapshot = await _db.collection('sponsor_codes').limit(50).get();
        debugPrint('[CreditsManagement] Loaded ${snapshot.docs.length} codes (no ordering)');
        
        if (mounted) {
          setState(() {
            _codes = snapshot.docs.map((doc) => {'id': doc.id, ...doc.data()}).toList();
            // Sort in memory by created_at if available
            _codes.sort((a, b) {
              final aTime = (a['created_at'] as Timestamp?)?.millisecondsSinceEpoch ?? 0;
              final bTime = (b['created_at'] as Timestamp?)?.millisecondsSinceEpoch ?? 0;
              return bTime.compareTo(aTime); // Descending
            });
          });
        }
      } catch (e2) {
        debugPrint('[CreditsManagement] Error loading codes (fallback): $e2');
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('Error loading codes: $e2'), backgroundColor: Colors.red),
          );
        }
      }
    }
  }

  void _showPlanDialog([Map<String, dynamic>? plan]) {
    final isEdit = plan != null;
    final nameController = TextEditingController(text: plan?['name'] ?? 'Standard Monthly');
    final priceController = TextEditingController(text: plan?['price']?.toString() ?? '1000');
    final creditsController = TextEditingController(text: plan?['credits']?.toString() ?? '2000');
    final validityController = TextEditingController(text: plan?['validity_days']?.toString() ?? '30');
    final descController = TextEditingController(text: plan?['description'] ?? 'Full access to all AI features');
    final seatsController = TextEditingController(text: plan?['seat_allowance']?.toString() ?? '1');
    String planType = plan?['plan_type']?.toString() ?? 'individual';
    bool isActive = plan?['active'] ?? true;
    
    // Default features list
    List<String> features = (plan?['features'] as List<dynamic>?)?.cast<String>() ?? [
      'AI Tutor Chat - Unlimited conversations',
      'Exam Prep AI - Past questions practice',
      'Resume Builder & ATS Scoring',
      'Cover Letter Generator',
      'Career Assessment & Guidance',
      'Assignment Help',
      'Note Summary AI',
      'Mentorship Access',
      'Study Goals & Progress Tracking',
    ];
    final featureController = TextEditingController();

    showDialog(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: Text(isEdit ? 'Edit Plan' : 'New Plan'),
          content: SizedBox(
            width: 400,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  TextField(
                    controller: nameController,
                    decoration: const InputDecoration(labelText: 'Plan Name'),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: priceController,
                          decoration: const InputDecoration(labelText: 'Price (₦)'),
                          keyboardType: TextInputType.number,
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: TextField(
                          controller: creditsController,
                          decoration: const InputDecoration(labelText: 'Credits'),
                          keyboardType: TextInputType.number,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        flex: 2,
                        child: DropdownButtonFormField<String>(
                          value: planType,
                          decoration: const InputDecoration(labelText: 'Audience / Plan Type'),
                          items: const [
                            DropdownMenuItem(value: 'individual', child: Text('Individual Student')),
                            DropdownMenuItem(value: 'family_pool', child: Text('Parent Family Pool')),
                            DropdownMenuItem(value: 'institution_termly', child: Text('School / Institution Termly')),
                          ],
                          onChanged: (v) => setDialogState(() => planType = v ?? 'individual'),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: TextField(
                          controller: seatsController,
                          decoration: const InputDecoration(labelText: 'Seats'),
                          keyboardType: TextInputType.number,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: validityController,
                    decoration: const InputDecoration(labelText: 'Validity (days)'),
                    keyboardType: TextInputType.number,
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: descController,
                    decoration: const InputDecoration(labelText: 'Description'),
                    maxLines: 2,
                  ),
                  const SizedBox(height: 16),
                  const Text('Features Included:', style: TextStyle(fontWeight: FontWeight.bold)),
                  const SizedBox(height: 8),
                  ...features.asMap().entries.map((entry) => ListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    leading: const Icon(Icons.check_circle, color: Colors.green, size: 20),
                    title: Text(entry.value, style: const TextStyle(fontSize: 13)),
                    trailing: IconButton(
                      icon: const Icon(Icons.close, size: 18),
                      onPressed: () => setDialogState(() => features.removeAt(entry.key)),
                    ),
                  )),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: featureController,
                          decoration: const InputDecoration(
                            hintText: 'Add new feature',
                            isDense: true,
                          ),
                        ),
                      ),
                      IconButton(
                        icon: const Icon(Icons.add_circle),
                        onPressed: () {
                          if (featureController.text.trim().isNotEmpty) {
                            setDialogState(() {
                              features.add(featureController.text.trim());
                              featureController.clear();
                            });
                          }
                        },
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  SwitchListTile(
                    title: const Text('Active'),
                    value: isActive,
                    onChanged: (value) => setDialogState(() => isActive = value),
                    contentPadding: EdgeInsets.zero,
                  ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () async {
                try {
                  print('🚀 Starting plan creation/update...');
                  
                  final data = {
                    'name': nameController.text.trim(),
                    'price': int.tryParse(priceController.text) ?? 0,
                    'credits': int.tryParse(creditsController.text) ?? 0,
                    'validity_days': int.tryParse(validityController.text) ?? 30,
                    'plan_type': planType,
                    'seat_allowance': int.tryParse(seatsController.text) ?? 1,
                    'description': descController.text.trim(),
                    'features': features,
                    'active': isActive,
                    if (!isEdit) 'created_at': FieldValue.serverTimestamp(),
                    'updated_at': FieldValue.serverTimestamp(),
                  };

                  print('📦 Data prepared: $data');

                  if (isEdit) {
                    print('🔄 Updating existing doc: ${plan!['id']}');
                    await _db.collection('credit_plans').doc(plan['id']).update(data);
                  } else {
                    print('🆕 Creating new doc in credit_plans');
                    await _db.collection('credit_plans').add(data);
                  }

                  print('✅ Operation successful, closing dialog');
                  Navigator.pop(context);
                  _loadPlans();
                  
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(content: Text('Plan saved successfully!')),
                  );
                } catch (e, stack) {
                  print('❌ Error saving plan: $e');
                  print(stack);
                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(content: Text('Error: $e'), backgroundColor: Colors.red),
                  );
                }
              },
              child: Text(isEdit ? 'Update' : 'Create'),
            ),
          ],
        ),
      ),
    );
  }

  void _showCodeDialog([Map<String, dynamic>? code]) {
    final isEdit = code != null;
    final codeController = TextEditingController(text: code?['id']);
    final creditsController = TextEditingController(text: code?['credits']?.toString());
    final maxUsesController = TextEditingController(text: code?['max_uses']?.toString() ?? '100');
    final sponsorNameController = TextEditingController(text: code?['sponsor_name'] ?? '');
    final descriptionController = TextEditingController(text: code?['description'] ?? '');
    DateTime? expiryDate = (code?['expiry_date'] as Timestamp?)?.toDate();
    bool isActive = code?['active'] ?? true;

    showDialog(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: Text(isEdit ? 'Edit Code' : 'New Sponsor Code'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: codeController,
                  decoration: const InputDecoration(labelText: 'Code (e.g., SCHOOL2025)'),
                  enabled: !isEdit,
                  textCapitalization: TextCapitalization.characters,
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: creditsController,
                  decoration: const InputDecoration(labelText: 'Credits to Grant'),
                  keyboardType: TextInputType.number,
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: maxUsesController,
                  decoration: const InputDecoration(labelText: 'Max Global Uses'),
                  keyboardType: TextInputType.number,
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: sponsorNameController,
                  decoration: const InputDecoration(labelText: 'Sponsor Name'),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: descriptionController,
                  decoration: const InputDecoration(labelText: 'Description (Note)'),
                  maxLines: 2,
                ),
                const SizedBox(height: 12),
                ListTile(
                  title: const Text('Expiry Date'),
                  subtitle: Text(expiryDate != null
                      ? DateFormat('MMM d, y').format(expiryDate!)
                      : 'No expiry'),
                  trailing: const Icon(Icons.calendar_today),
                  onTap: () async {
                    final picked = await showDatePicker(
                      context: context,
                      initialDate: expiryDate ?? DateTime.now().add(const Duration(days: 30)),
                      firstDate: DateTime.now(),
                      lastDate: DateTime.now().add(const Duration(days: 365)),
                    );
                    if (picked != null) {
                      setDialogState(() => expiryDate = picked);
                    }
                  },
                ),
                SwitchListTile(
                  title: const Text('Active'),
                  value: isActive,
                  onChanged: (value) => setDialogState(() => isActive = value),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () async {
                try {
                  print('🚀 Starting sponsor code creation/update...');
                  
                  final codeId = codeController.text.trim().toUpperCase();
                  if (codeId.isEmpty) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(content: Text('Please enter a code'), backgroundColor: Colors.red),
                    );
                    return;
                  }

                  final data = {
                    'credits': int.tryParse(creditsController.text) ?? 0,
                    'max_uses': int.tryParse(maxUsesController.text) ?? 100,
                    'sponsor_name': sponsorNameController.text.trim(),
                    'description': descriptionController.text.trim(),
                    'used_count': code?['used_count'] ?? 0,
                    'active': isActive,
                    if (expiryDate != null) 'expiry_date': Timestamp.fromDate(expiryDate!),
                    if (!isEdit) 'created_at': FieldValue.serverTimestamp(),
                    'updated_at': FieldValue.serverTimestamp(),
                  };

                  print('📦 Code Data prepared: $data');

                  if (isEdit) {
                    print('🔄 Updating existing code: ${code!['id']}');
                    await _db.collection('sponsor_codes').doc(code['id']).update(data);
                  } else {
                    print('🆕 Creating new code: $codeId');
                    await _db.collection('sponsor_codes').doc(codeId).set(data);
                  }

                  print('✅ Code operation successful');
                  Navigator.pop(context);
                  _loadCodes();
                  
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(content: Text('Sponsor code saved!')),
                  );
                } catch (e, stack) {
                  print('❌ Error saving code: $e');
                  print(stack);
                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(content: Text('Error: $e'), backgroundColor: Colors.red),
                  );
                }
              },
              child: Text(isEdit ? 'Update' : 'Create'),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Credits Management'),
        bottom: TabBar(
          controller: _tabController,
          tabs: const [
            Tab(text: 'Credit Plans'),
            Tab(text: 'Sponsor Codes'),
          ],
        ),
      ),
      body: TabBarView(
        controller: _tabController,
        children: [
          _buildPlansTab(theme),
          _buildCodesTab(theme),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () {
          if (_tabController.index == 0) {
            _showPlanDialog();
          } else {
            _showCodeDialog();
          }
        },
        icon: const Icon(Icons.add),
        label: Text(_tabController.index == 0 ? 'New Plan' : 'New Code'),
      ),
    );
  }

  Widget _buildPlansTab(ThemeData theme) {
    if (_plans.isEmpty) {
      return const Center(child: Text('No plans created yet'));
    }

    return ListView.builder(
      padding: const EdgeInsets.all(16),
      itemCount: _plans.length,
      itemBuilder: (context, index) {
        final plan = _plans[index];
        return Card(
          margin: const EdgeInsets.only(bottom: 12),
          child: ListTile(
            leading: CircleAvatar(
              child: Text('${plan['credits'] ~/ 100}K'),
            ),
            title: Text(plan['name'] ?? ''),
            subtitle: Text('${plan['credits']} credits • ₦${NumberFormat('#,##0').format(plan['price'])}'),
            trailing: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (plan['active'] == false)
                  const Chip(label: Text('Inactive'), backgroundColor: Colors.grey),
                IconButton(
                  icon: const Icon(Icons.edit),
                  onPressed: () => _showPlanDialog(plan),
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _buildCodesTab(ThemeData theme) {
    if (_codes.isEmpty) {
      return const Center(child: Text('No sponsor codes created yet'));
    }

    return ListView.builder(
      padding: const EdgeInsets.all(16),
      itemCount: _codes.length,
      itemBuilder: (context, index) {
        final code = _codes[index];
        final usedCount = code['used_count'] ?? 0;
        final maxUses = code['max_uses'] ?? 0;
        final progress = maxUses > 0 ? (usedCount / maxUses) : 0.0;

        return Card(
          margin: const EdgeInsets.only(bottom: 12),
          child: ListTile(
            leading: CircleAvatar(
              backgroundColor: code['active'] ? Colors.green : Colors.grey,
              child: const Icon(Icons.card_giftcard, color: Colors.white),
            ),
            title: Text(
              code['id'] ?? '',
              style: const TextStyle(fontFamily: 'monospace', fontWeight: FontWeight.bold),
            ),
            subtitle: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('${code['credits']} credits • $usedCount/$maxUses uses'),
                const SizedBox(height: 4),
                LinearProgressIndicator(value: progress),
              ],
            ),
            trailing: IconButton(
              icon: const Icon(Icons.edit),
              onPressed: () => _showCodeDialog(code),
            ),
          ),
        );
      },
    );
  }
}
