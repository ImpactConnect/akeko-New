import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:intl/intl.dart';
import '../shared/admin_components.dart';
import '../shared/admin_theme.dart';

/// Overhauled User 360° Inspector:
/// - Bounded cursor-paginated list + direct email/UID lookup (no full-collection stream!)
/// - All roles supported (`student`, `parent`, `institution_admin`, `teacher`, `counselor`, `mentor`, `tutor`, `sponsor`, `admin`)
/// - Fixed Graduate vs Undergraduate education filter
/// - Audited Cloud Function wallet adjustments (`adjustUserWalletAdmin`), role updates,
///   NDPR-clean deletion (`manageAdminOperations`), and User 360° ledger (`get_user_360`)
class UsersManagementView extends StatefulWidget {
  const UsersManagementView({super.key});

  @override
  State<UsersManagementView> createState() => _UsersManagementViewState();
}

class _UsersManagementViewState extends State<UsersManagementView> {
  final _db = FirebaseFirestore.instance;
  final _functions = FirebaseFunctions.instanceFor(region: 'us-central1');
  final _searchCtrl = TextEditingController();

  static const _roles = [
    'All',
    'student',
    'parent',
    'institution_admin',
    'teacher',
    'counselor',
    'mentor',
    'tutor',
    'sponsor',
    'admin',
  ];

  static const _educationLevels = [
    'All',
    'Secondary',
    'Undergraduate',
    'Graduate',
  ];

  String _roleFilter = 'All';
  String _educationFilter = 'All';
  String _searchQuery = '';

  bool _loadingList = true;
  bool _loadingMore = false;
  bool _hasMore = true;
  String? _listError;
  final List<QueryDocumentSnapshot<Map<String, dynamic>>> _docs = [];
  DocumentSnapshot<Map<String, dynamic>>? _lastDoc;

  String? _selectedUid;
  Map<String, dynamic>? _selectedUser;
  bool _loading360 = false;
  Map<String, dynamic>? _user360;
  String? _error360;

  @override
  void initState() {
    super.initState();
    _loadUsers(reset: true);
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadUsers({bool reset = false}) async {
    if (reset) {
      setState(() {
        _loadingList = true;
        _listError = null;
        _docs.clear();
        _lastDoc = null;
        _hasMore = true;
      });
    } else {
      if (_loadingMore || !_hasMore) return;
      setState(() => _loadingMore = true);
    }

    try {
      Query<Map<String, dynamic>> q = _db.collection('users');
      if (_roleFilter != 'All') {
        q = q.where('role', isEqualTo: _roleFilter);
      }
      if (_lastDoc != null) {
        q = q.startAfterDocument(_lastDoc!);
      }
      final snap = await q.limit(40).get();
      if (!mounted) return;
      setState(() {
        _docs.addAll(snap.docs);
        _lastDoc = snap.docs.isNotEmpty ? snap.docs.last : _lastDoc;
        _hasMore = snap.docs.length == 40;
        _loadingList = false;
        _loadingMore = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _listError = 'Failed to load users: $e';
        _loadingList = false;
        _loadingMore = false;
      });
    }
  }

  Future<void> _lookupDirectUser() async {
    final raw = _searchCtrl.text.trim();
    if (raw.isEmpty) return;

    setState(() {
      _loadingList = true;
      _listError = null;
    });

    try {
      DocumentSnapshot<Map<String, dynamic>>? hit;
      if (raw.contains('@')) {
        final byEmail = await _db
            .collection('users')
            .where('email', isEqualTo: raw.toLowerCase())
            .limit(1)
            .get();
        if (byEmail.docs.isNotEmpty) {
          hit = byEmail.docs.first;
        } else {
          final byExact = await _db
              .collection('users')
              .where('email', isEqualTo: raw)
              .limit(1)
              .get();
          if (byExact.docs.isNotEmpty) hit = byExact.docs.first;
        }
      } else {
        final byUid = await _db.collection('users').doc(raw).get();
        if (byUid.exists) hit = byUid;
      }

      if (!mounted) return;
      setState(() => _loadingList = false);
      if (hit != null && hit.exists) {
        _selectUser(hit.id, hit.data() ?? {});
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('No exact email or UID match found for "$raw".')),
        );
      }
    } catch (e) {
      if (!mounted) return;
      setState(() => _loadingList = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Lookup failed: $e')),
      );
    }
  }

  Future<void> _selectUser(String uid, Map<String, dynamic> data) async {
    setState(() {
      _selectedUid = uid;
      _selectedUser = data;
      _loading360 = true;
      _user360 = null;
      _error360 = null;
    });

    try {
      final res = await _functions
          .httpsCallable('manageAdminOperations')
          .call({'action': 'get_user_360', 'uid': uid});
      if (!mounted) return;
      final map = Map<String, dynamic>.from(res.data as Map);
      setState(() {
        _user360 = map;
        if (map['user'] is Map) {
          _selectedUser = Map<String, dynamic>.from(map['user'] as Map);
        }
        _loading360 = false;
      });
    } catch (e) {
      // Fallback: refresh user doc directly if callable isn't deployed yet
      try {
        final doc = await _db.collection('users').doc(uid).get();
        if (!mounted) return;
        setState(() {
          if (doc.exists) _selectedUser = doc.data();
          _error360 = 'Extended 360° ledger unavailable until functions deploy ($e)';
          _loading360 = false;
        });
      } catch (_) {
        if (!mounted) return;
        setState(() {
          _error360 = 'Failed to fetch user 360° details: $e';
          _loading360 = false;
        });
      }
    }
  }

  bool _matchesEducation(Map<String, dynamic> d) {
    if (_educationFilter == 'All') return true;
    final ed = (d['educationLevel'] ?? '').toString().toLowerCase();
    return switch (_educationFilter) {
      'Secondary' => ed.contains('second') || ed.contains('high') || ed.contains('ss') || ed.contains('jss'),
      'Undergraduate' => ed.contains('undergrad') || ed.contains('univ') || ed.contains('terti') || ed.contains('poly'),
      'Graduate' => ed.contains('grad') && !ed.contains('undergrad'),
      _ => true,
    };
  }

  List<QueryDocumentSnapshot<Map<String, dynamic>>> get _filteredDocs {
    return _docs.where((doc) {
      final d = doc.data();
      if (!_matchesEducation(d)) return false;
      if (_searchQuery.isEmpty) return true;
      final hay = [
        d['fullName'],
        d['name'],
        d['email'],
        d['phone'],
        d['institution'],
        d['organizationName'],
        doc.id,
      ].whereType<String>().join(' ').toLowerCase();
      return hay.contains(_searchQuery);
    }).toList();
  }

  Future<void> _showRoleDialog() async {
    if (_selectedUid == null || _selectedUser == null) return;
    String chosenRole = (_selectedUser!['role'] ?? 'student').toString().toLowerCase();
    if (!_roles.contains(chosenRole)) chosenRole = 'student';
    final reasonCtrl = TextEditingController();

    try {
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (ctx) => StatefulBuilder(
          builder: (ctx, setModalState) => AlertDialog(
            title: const Text('Update User Role'),
            content: SizedBox(
              width: 420,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  DropdownButtonFormField<String>(
                    value: chosenRole,
                    decoration: const InputDecoration(labelText: 'Account Role'),
                    items: _roles
                        .where((r) => r != 'All')
                        .map((r) => DropdownMenuItem(
                              value: r,
                              child: Text(r.replaceAll('_', ' ').toUpperCase()),
                            ))
                        .toList(),
                    onChanged: (v) {
                      if (v != null) setModalState(() => chosenRole = v);
                    },
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: reasonCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Audit Reason (optional)',
                      hintText: 'e.g. Verified school coordinator onboarding',
                    ),
                  ),
                ],
              ),
            ),
            actions: [
              TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
              FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Update Role')),
            ],
          ),
        ),
      );

      if (confirmed == true) {
        await _functions.httpsCallable('manageAdminOperations').call({
          'action': 'update_user_role',
          'uid': _selectedUid,
          'role': chosenRole,
          'reason': reasonCtrl.text.trim(),
        });
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Updated user role to $chosenRole.')),
        );
        await _selectUser(_selectedUid!, _selectedUser!);
        await _loadUsers(reset: true);
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Role update failed: $e')),
        );
      }
    } finally {
      reasonCtrl.dispose();
    }
  }

  Future<void> _showWalletAdjustmentDialog() async {
    if (_selectedUid == null || _selectedUser == null) return;
    final creditsCtrl = TextEditingController(text: '0');
    final voiceCtrl = TextEditingController(text: '0');
    final imageCtrl = TextEditingController(text: '0');
    final reasonCtrl = TextEditingController();
    bool setUnlimited = _selectedUser!['is_unlimited'] == true ||
        _selectedUser!['ai_unlimited'] == true;

    try {
      final saved = await showDialog<bool>(
        context: context,
        builder: (ctx) => StatefulBuilder(
          builder: (ctx, setModalState) => AlertDialog(
            title: const Text('Audited Wallet & Entitlement Adjustment'),
            content: SizedBox(
              width: 440,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    'Uses server-side adjustUserWalletAdmin so transaction_history and admin_audit_logs stay synchronized.',
                    style: Theme.of(ctx).textTheme.bodySmall,
                  ),
                  const SizedBox(height: 14),
                  TextField(
                    controller: creditsCtrl,
                    keyboardType: const TextInputType.numberWithOptions(signed: true),
                    decoration: const InputDecoration(
                      labelText: 'AI Credits Delta (+ add / - deduct)',
                    ),
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: voiceCtrl,
                          keyboardType: const TextInputType.numberWithOptions(signed: true),
                          decoration: const InputDecoration(labelText: 'Voice Turns Delta'),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: TextField(
                          controller: imageCtrl,
                          keyboardType: const TextInputType.numberWithOptions(signed: true),
                          decoration: const InputDecoration(labelText: 'HD Images Delta'),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    title: const Text('Unlimited AI Access'),
                    subtitle: const Text('Syncs both is_unlimited and ai_unlimited'),
                    value: setUnlimited,
                    onChanged: (v) => setModalState(() => setUnlimited = v),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: reasonCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Reason (required for audit log)',
                      hintText: 'e.g. Support compensation / sponsor grant',
                    ),
                  ),
                ],
              ),
            ),
            actions: [
              TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
              FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Apply Adjustment')),
            ],
          ),
        ),
      );

      if (saved == true) {
        await _functions.httpsCallable('adjustUserWalletAdmin').call({
          'targetUid': _selectedUid,
          'creditsDelta': int.tryParse(creditsCtrl.text.trim()) ?? 0,
          'voiceTurnsDelta': int.tryParse(voiceCtrl.text.trim()) ?? 0,
          'hdImagesDelta': int.tryParse(imageCtrl.text.trim()) ?? 0,
          'setUnlimited': setUnlimited,
          'reason': reasonCtrl.text.trim().isEmpty
              ? 'Admin wallet adjustment'
              : reasonCtrl.text.trim(),
        });
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Wallet updated & audited.')),
        );
        await _selectUser(_selectedUid!, _selectedUser!);
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Wallet adjustment failed: $e')),
        );
      }
    } finally {
      creditsCtrl.dispose();
      voiceCtrl.dispose();
      imageCtrl.dispose();
      reasonCtrl.dispose();
    }
  }

  Future<void> _deleteSelectedUser() async {
    if (_selectedUid == null || _selectedUser == null) return;
    final email = (_selectedUser!['email'] ?? _selectedUid!).toString();
    final ok = await showAdminConfirmDialog(
      context,
      title: 'Permanently Delete User Account',
      message:
          'This performs an NDPR-clean deletion of Firebase Auth, Firestore user data, family links, and institution memberships for $email.',
      confirmLabel: 'Delete Permanently',
      destructive: true,
      requireTypedWord: 'DELETE',
    );
    if (!ok) return;

    try {
      await _functions.httpsCallable('manageAdminOperations').call({
        'action': 'delete_user_clean',
        'uid': _selectedUid,
        'reason': 'Admin panel deletion',
      });
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Deleted account $email.')),
      );
      setState(() {
        _selectedUid = null;
        _selectedUser = null;
        _user360 = null;
      });
      await _loadUsers(reset: true);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Delete failed: $e')),
        );
      }
    }
  }

  String _fmtDate(dynamic raw) {
    if (raw is Timestamp) return DateFormat('MMM d, yyyy').format(raw.toDate());
    if (raw is String && raw.isNotEmpty) {
      final parsed = DateTime.tryParse(raw);
      if (parsed != null) return DateFormat('MMM d, yyyy').format(parsed);
      return raw;
    }
    return '—';
  }

  AdminBadgeTone _roleTone(String role) => switch (role.toLowerCase()) {
        'admin' || 'super_admin' => AdminBadgeTone.danger,
        'mentor' || 'sponsor' || 'institution_admin' => AdminBadgeTone.info,
        'parent' || 'teacher' => AdminBadgeTone.positive,
        _ => AdminBadgeTone.neutral,
      };

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        AdminPageHeader(
          title: 'Users (360° Inspector)',
          subtitle: 'Paginated user directory with audited role controls, wallet ledger, subscriptions & exam history',
          actions: [
            OutlinedButton.icon(
              onPressed: () => _loadUsers(reset: true),
              icon: const Icon(Icons.refresh, size: 16),
              label: const Text('Refresh'),
            ),
          ],
        ),
        Expanded(
          child: AdminMasterDetailLayout(
            master: _buildMasterPane(context),
            detail: _buildDetailPane(context),
            hasSelection: _selectedUid != null && _selectedUser != null,
            onClearSelection: () => setState(() {
              _selectedUid = null;
              _selectedUser = null;
              _user360 = null;
            }),
            emptyDetail: const AdminEmptyState(
              icon: Icons.person_search_outlined,
              title: 'Select a user to inspect',
              message:
                  'View profile completeness, adjust wallet credits via audited Cloud Functions, change roles, and inspect subscriptions & exam sessions.',
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildMasterPane(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final filtered = _filteredDocs;

    return Column(
      children: [
        Container(
          color: cs.surface,
          padding: const EdgeInsets.all(14),
          child: Column(
            children: [
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _searchCtrl,
                      onChanged: (v) => setState(() => _searchQuery = v.trim().toLowerCase()),
                      onSubmitted: (_) => _lookupDirectUser(),
                      decoration: InputDecoration(
                        hintText: 'Filter loaded or enter exact email / UID...',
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
                  const SizedBox(width: 8),
                  Tooltip(
                    message: 'Direct server lookup by exact email or UID',
                    child: FilledButton.tonal(
                      onPressed: _lookupDirectUser,
                      child: const Text('Lookup'),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: DropdownButtonFormField<String>(
                      value: _roleFilter,
                      decoration: const InputDecoration(labelText: 'Role'),
                      items: _roles
                          .map((r) => DropdownMenuItem(
                                value: r,
                                child: Text(r == 'All' ? 'All Roles' : r.replaceAll('_', ' ')),
                              ))
                          .toList(),
                      onChanged: (v) {
                        if (v != null) {
                          setState(() => _roleFilter = v);
                          _loadUsers(reset: true);
                        }
                      },
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: DropdownButtonFormField<String>(
                      value: _educationFilter,
                      decoration: const InputDecoration(labelText: 'Track'),
                      items: _educationLevels
                          .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                          .toList(),
                      onChanged: (v) {
                        if (v != null) setState(() => _educationFilter = v);
                      },
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
        Divider(height: 1, color: cs.outlineVariant),
        Expanded(
          child: _loadingList
              ? const Center(child: CircularProgressIndicator())
              : _listError != null
                  ? Padding(
                      padding: const EdgeInsets.all(16),
                      child: AdminErrorBanner(
                        message: _listError!,
                        onRetry: () => _loadUsers(reset: true),
                      ),
                    )
                  : filtered.isEmpty
                      ? const AdminEmptyState(
                          icon: Icons.people_outline,
                          title: 'No matching users',
                          message: 'Try clearing filters or use Direct Lookup with exact email/UID.',
                        )
                      : ListView.separated(
                          padding: const EdgeInsets.all(12),
                          itemCount: filtered.length + (_hasMore ? 1 : 0),
                          separatorBuilder: (_, __) => const SizedBox(height: 6),
                          itemBuilder: (context, i) {
                            if (i == filtered.length) {
                              return Center(
                                child: Padding(
                                  padding: const EdgeInsets.symmetric(vertical: 10),
                                  child: OutlinedButton(
                                    onPressed: _loadingMore ? null : () => _loadUsers(),
                                    child: Text(_loadingMore ? 'Loading...' : 'Load 40 More Users'),
                                  ),
                                ),
                              );
                            }
                            final doc = filtered[i];
                            final d = doc.data();
                            final selected = doc.id == _selectedUid;
                            final name = (d['fullName'] ?? d['name'] ?? 'Unnamed').toString();
                            final email = (d['email'] ?? '').toString();
                            final role = (d['role'] ?? 'student').toString();
                            final credits = d['ai_credits'] ?? 0;
                            final unlimited = d['is_unlimited'] == true || d['ai_unlimited'] == true;

                            return InkWell(
                              onTap: () => _selectUser(doc.id, d),
                              borderRadius: BorderRadius.circular(10),
                              child: Container(
                                padding: const EdgeInsets.all(12),
                                decoration: AdminTheme.cardDecoration(
                                  context,
                                  borderColor: selected ? cs.primary : null,
                                ),
                                child: Row(
                                  children: [
                                    CircleAvatar(
                                      radius: 17,
                                      backgroundColor: cs.primaryContainer,
                                      child: Text(
                                        name.isNotEmpty ? name[0].toUpperCase() : 'U',
                                        style: TextStyle(
                                          color: cs.primary,
                                          fontWeight: FontWeight.w700,
                                        ),
                                      ),
                                    ),
                                    const SizedBox(width: 10),
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            name,
                                            style: const TextStyle(fontWeight: FontWeight.w600),
                                            overflow: TextOverflow.ellipsis,
                                          ),
                                          Text(
                                            email,
                                            style: Theme.of(context).textTheme.bodySmall,
                                            overflow: TextOverflow.ellipsis,
                                          ),
                                        ],
                                      ),
                                    ),
                                    const SizedBox(width: 8),
                                    Column(
                                      crossAxisAlignment: CrossAxisAlignment.end,
                                      children: [
                                        AdminStatusPill(
                                          label: role.replaceAll('_', ' '),
                                          tone: _roleTone(role),
                                        ),
                                        const SizedBox(height: 4),
                                        Text(
                                          unlimited ? 'UNLIMITED' : '$credits cr',
                                          style: AdminTheme.monoStyle(
                                            context,
                                            fontSize: 12,
                                            color: cs.onSurfaceVariant,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ],
                                ),
                              ),
                            );
                          },
                        ),
        ),
      ],
    );
  }

  Widget _buildDetailPane(BuildContext context) {
    final uid = _selectedUid;
    final d = _selectedUser;
    if (uid == null || d == null) return const SizedBox.shrink();

    final cs = Theme.of(context).colorScheme;
    final name = (d['fullName'] ?? d['name'] ?? 'Unnamed User').toString();
    final email = (d['email'] ?? '').toString();
    final role = (d['role'] ?? 'student').toString();
    final unlimited = d['is_unlimited'] == true || d['ai_unlimited'] == true;

    return DefaultTabController(
      length: 4,
      child: Column(
        children: [
          Container(
            color: cs.surface,
            padding: const EdgeInsets.fromLTRB(20, 16, 20, 0),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Wrap(
                  spacing: 12,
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
                            Text(name, style: AdminTheme.headingStyle(context, fontSize: 20)),
                            const SizedBox(width: 10),
                            AdminStatusPill(label: role.replaceAll('_', ' '), tone: _roleTone(role)),
                          ],
                        ),
                        const SizedBox(height: 4),
                        Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(email, style: Theme.of(context).textTheme.bodySmall),
                            const SizedBox(width: 10),
                            InkWell(
                              onTap: () {
                                Clipboard.setData(ClipboardData(text: uid));
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(content: Text('Copied UID to clipboard')),
                                );
                              },
                              child: Text(
                                'UID: $uid',
                                style: AdminTheme.monoStyle(
                                  context,
                                  fontSize: 12,
                                  color: cs.primary,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        FilledButton.tonalIcon(
                          onPressed: _showWalletAdjustmentDialog,
                          icon: const Icon(Icons.monetization_on_outlined, size: 16),
                          label: const Text('Adjust Wallet'),
                        ),
                        OutlinedButton.icon(
                          onPressed: _showRoleDialog,
                          icon: const Icon(Icons.badge_outlined, size: 16),
                          label: const Text('Change Role'),
                        ),
                        OutlinedButton.icon(
                          onPressed: _deleteSelectedUser,
                          icon: Icon(Icons.delete_outline, size: 16, color: AdminTheme.dangerColor(context)),
                          label: Text(
                            'Delete',
                            style: TextStyle(color: AdminTheme.dangerColor(context)),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                const TabBar(
                  isScrollable: true,
                  tabAlignment: TabAlignment.start,
                  tabs: [
                    Tab(text: 'Profile & Track'),
                    Tab(text: 'Wallet & Ledger'),
                    Tab(text: 'Subscriptions & Links'),
                    Tab(text: 'Recent Exams'),
                  ],
                ),
              ],
            ),
          ),
          if (_error360 != null)
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 0),
              child: AdminErrorBanner(message: _error360!),
            ),
          Expanded(
            child: _loading360
                ? const Center(child: CircularProgressIndicator())
                : TabBarView(
                    children: [
                      _buildProfileTab(context, d),
                      _buildWalletTab(context, d, unlimited),
                      _buildLinksTab(context, d),
                      _buildExamsTab(context),
                    ],
                  ),
          ),
        ],
      ),
    );
  }

  Widget _buildProfileTab(BuildContext context, Map<String, dynamic> d) {
    final fields = <(String, String)>[
      ('Education Level', '${d['educationLevel'] ?? 'Unset'}'),
      ('Class / Level', '${d['currentClass'] ?? d['currentLevel'] ?? '—'}'),
      ('Stream / Discipline', '${d['academicStream'] ?? d['discipline'] ?? d['course'] ?? '—'}'),
      ('Institution / Org', '${d['institution'] ?? d['organizationName'] ?? '—'}'),
      ('Location', [d['city'], d['state'], d['country']].whereType<String>().where((s) => s.isNotEmpty).join(', ')),
      ('Preferred Language', '${d['preferredLanguage'] ?? 'en'}'),
      ('Joined', _fmtDate(d['createdAt'])),
    ];

    final skills = ((d['skills'] as List?) ?? []).map((e) => e.toString()).toList();
    final subjects = ((d['currentSubjects'] as List?) ?? (d['currentCourses'] as List?) ?? [])
        .map((e) => e.toString())
        .toList();

    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            padding: const EdgeInsets.all(16),
            decoration: AdminTheme.cardDecoration(context),
            child: Column(
              children: fields
                  .map(
                    (f) => Padding(
                      padding: const EdgeInsets.symmetric(vertical: 7),
                      child: Row(
                        children: [
                          SizedBox(
                            width: 150,
                            child: Text(f.$1, style: Theme.of(context).textTheme.bodySmall),
                          ),
                          Expanded(
                            child: Text(
                              f.$2.isEmpty ? '—' : f.$2,
                              style: const TextStyle(fontWeight: FontWeight.w500),
                            ),
                          ),
                        ],
                      ),
                    ),
                  )
                  .toList(),
            ),
          ),
          if (subjects.isNotEmpty) ...[
            const SizedBox(height: 16),
            Text('Subjects / Courses', style: Theme.of(context).textTheme.titleSmall),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: subjects.map((s) => Chip(label: Text(s))).toList(),
            ),
          ],
          if (skills.isNotEmpty) ...[
            const SizedBox(height: 16),
            Text('Skills', style: Theme.of(context).textTheme.titleSmall),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: skills.map((s) => Chip(label: Text(s))).toList(),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildWalletTab(BuildContext context, Map<String, dynamic> d, bool unlimited) {
    final txns = (_user360?['transactions'] as List?) ?? [];
    final redeemed = (_user360?['redeemedCodes'] as List?) ?? [];

    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Wrap(
            spacing: 12,
            runSpacing: 12,
            children: [
              SizedBox(
                width: 175,
                child: AdminKpiCard(
                  title: 'AI Credits',
                  value: unlimited ? '∞' : '${d['ai_credits'] ?? 0}',
                  icon: Icons.bolt_outlined,
                ),
              ),
              SizedBox(
                width: 175,
                child: AdminKpiCard(
                  title: 'Org Credits',
                  value: '${d['org_credits'] ?? 0}',
                  icon: Icons.apartment_outlined,
                ),
              ),
              SizedBox(
                width: 175,
                child: AdminKpiCard(
                  title: 'Voice Add-on',
                  value: '${d['voice_turns_addon'] ?? 0}',
                  icon: Icons.mic_none_outlined,
                ),
              ),
              SizedBox(
                width: 175,
                child: AdminKpiCard(
                  title: 'HD Images',
                  value: '${d['hd_images_addon'] ?? 0}',
                  icon: Icons.image_outlined,
                ),
              ),
            ],
          ),
          if (redeemed.isNotEmpty) ...[
            const SizedBox(height: 20),
            Text('Redeemed Sponsor / Promo Codes', style: Theme.of(context).textTheme.titleSmall),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: redeemed
                  .map((c) => AdminStatusPill(
                        label: '${(c as Map)['code'] ?? c['id']}',
                        tone: AdminBadgeTone.positive,
                      ))
                  .toList(),
            ),
          ],
          const SizedBox(height: 20),
          Text('Transaction Ledger (Latest 25)', style: Theme.of(context).textTheme.titleSmall),
          const SizedBox(height: 10),
          if (txns.isEmpty)
            const AdminEmptyState(
              icon: Icons.receipt_long_outlined,
              title: 'No credit transactions logged',
            )
          else
            Container(
              decoration: AdminTheme.cardDecoration(context),
              child: ListView.separated(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                itemCount: txns.length,
                separatorBuilder: (_, __) => const Divider(height: 1),
                itemBuilder: (_, i) {
                  final t = Map<String, dynamic>.from(txns[i] as Map);
                  final amt = t['amount'] ?? t['creditsDelta'] ?? 0;
                  final isPos = (amt is num) && amt >= 0;
                  return ListTile(
                    dense: true,
                    title: Text((t['description'] ?? t['reason'] ?? t['type'] ?? 'Transaction').toString()),
                    subtitle: Text(_fmtDate(t['timestamp'] ?? t['createdAt'])),
                    trailing: Text(
                      '${isPos ? '+' : ''}$amt',
                      style: AdminTheme.monoStyle(
                        context,
                        color: isPos
                            ? AdminTheme.positiveColor(context)
                            : AdminTheme.dangerColor(context),
                      ),
                    ),
                  );
                },
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildLinksTab(BuildContext context, Map<String, dynamic> d) {
    final subs = (_user360?['subscriptions'] as List?) ?? [];
    final parentLinks = (_user360?['parentLinks'] as List?) ?? [];
    final childLinks = (_user360?['childLinks'] as List?) ?? [];

    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('Subscriptions (${subs.length})', style: Theme.of(context).textTheme.titleSmall),
          const SizedBox(height: 8),
          if (subs.isEmpty)
            Text('No subscriptions linked to this account.', style: Theme.of(context).textTheme.bodySmall)
          else
            ...subs.map((raw) {
              final s = Map<String, dynamic>.from(raw as Map);
              return Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Container(
                  padding: const EdgeInsets.all(14),
                  decoration: AdminTheme.cardDecoration(context),
                  child: Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              (s['planName'] ?? s['planId'] ?? s['id']).toString(),
                              style: const TextStyle(fontWeight: FontWeight.w600),
                            ),
                            Text(
                              'Expires: ${_fmtDate(s['expiresAt'])}',
                              style: Theme.of(context).textTheme.bodySmall,
                            ),
                          ],
                        ),
                      ),
                      AdminStatusPill(
                        label: (s['status'] ?? 'unknown').toString(),
                        tone: s['status'] == 'active'
                            ? AdminBadgeTone.positive
                            : AdminBadgeTone.neutral,
                      ),
                    ],
                  ),
                ),
              );
            }),
          const SizedBox(height: 18),
          Text(
            'Family Links (${parentLinks.length + childLinks.length})',
            style: Theme.of(context).textTheme.titleSmall,
          ),
          const SizedBox(height: 8),
          if (parentLinks.isEmpty && childLinks.isEmpty)
            Text('No parent-child links associated.', style: Theme.of(context).textTheme.bodySmall)
          else
            ...[...parentLinks, ...childLinks].map((raw) {
              final l = Map<String, dynamic>.from(raw as Map);
              return Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Container(
                  padding: const EdgeInsets.all(12),
                  decoration: AdminTheme.cardDecoration(context),
                  child: Row(
                    children: [
                      Expanded(
                        child: Text(
                          'Parent: ${l['parentName'] ?? l['parentUid']} → Child: ${l['childName'] ?? l['childUid']}',
                          style: const TextStyle(fontWeight: FontWeight.w500),
                        ),
                      ),
                      AdminStatusPill(
                        label: (l['status'] ?? 'active').toString(),
                        tone: l['status'] == 'active'
                            ? AdminBadgeTone.positive
                            : AdminBadgeTone.neutral,
                      ),
                    ],
                  ),
                ),
              );
            }),
          if (d['institutionId'] != null && d['institutionId'].toString().isNotEmpty) ...[
            const SizedBox(height: 18),
            Text('School Membership', style: Theme.of(context).textTheme.titleSmall),
            const SizedBox(height: 6),
            AdminStatusPill(
              label: 'Institution ID: ${d['institutionId']}',
              tone: AdminBadgeTone.info,
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildExamsTab(BuildContext context) {
    final exams = (_user360?['recentExams'] as List?) ?? [];
    if (exams.isEmpty) {
      return const AdminEmptyState(
        icon: Icons.quiz_outlined,
        title: 'No recent CBT sessions',
        message: 'Completed or in-progress exam prep sessions for this user will appear here.',
      );
    }

    return ListView.separated(
      padding: const EdgeInsets.all(20),
      itemCount: exams.length,
      separatorBuilder: (_, __) => const SizedBox(height: 8),
      itemBuilder: (_, i) {
        final e = Map<String, dynamic>.from(exams[i] as Map);
        return Container(
          padding: const EdgeInsets.all(14),
          decoration: AdminTheme.cardDecoration(context),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '${e['exam_type'] ?? e['examType'] ?? 'Exam'} — ${e['subject'] ?? 'General'}',
                      style: const TextStyle(fontWeight: FontWeight.w600),
                    ),
                    Text(
                      'Date: ${_fmtDate(e['created_at'] ?? e['started_at'])}',
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  ],
                ),
              ),
              AdminStatusPill(
                label: 'Score: ${e['score'] ?? 0}/${e['total_questions'] ?? e['total'] ?? '?'}',
                tone: AdminBadgeTone.info,
              ),
            ],
          ),
        );
      },
    );
  }
}
