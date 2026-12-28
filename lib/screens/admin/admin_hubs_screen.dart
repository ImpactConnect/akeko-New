import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../../models/community_hub_model.dart';
import '../../services/community_service.dart';
import 'admin_hub_members_screen.dart';
import '../community/hub_detail_screen.dart';
import 'admin_posts_management_view.dart';

class AdminHubsScreen extends StatefulWidget {
  const AdminHubsScreen({super.key});

  @override
  State<AdminHubsScreen> createState() => _AdminHubsScreenState();
}

class _AdminHubsScreenState extends State<AdminHubsScreen>
    with SingleTickerProviderStateMixin {
  final CommunityService _communityService = CommunityService();
  final FirebaseFirestore _db = FirebaseFirestore.instance;
  final FirebaseFunctions _functions =
      FirebaseFunctions.instanceFor(region: 'us-central1');

  bool _isLoading = true;
  List<CommunityHub> _hubs = [];
  late TabController _tabController;
  String _roleFilter = 'all';

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);
    _tabController.addListener(() {
      if (mounted) setState(() {});
    });
    _loadHubs();
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  Future<void> _loadHubs() async {
    setState(() => _isLoading = true);
    try {
      final hubs = await _communityService.getHubs();
      if (mounted) {
        setState(() {
          _hubs = hubs;
          _isLoading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() => _isLoading = false);
        _toast('Error loading hubs: $e', isError: true);
      }
    }
  }

  void _toast(String msg, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg),
        backgroundColor: isError ? Colors.red.shade700 : Colors.indigo.shade800,
      ),
    );
  }

  // ==================== V2 STUDY GROUPS ADMIN DIALOGS ====================

  Future<void> _showCreateV2StudyGroupDialog() async {
    final nameCtrl = TextEditingController();
    final subjectCtrl = TextEditingController(text: 'Mathematics & Science');
    final descCtrl = TextEditingController();
    final orgCtrl = TextEditingController();
    final sponsorCodesCtrl = TextEditingController();

    String asRole = 'admin';
    String groupType = 'study_group';
    String targetStage = 'all';
    String accessMode = 'open';
    bool submitting = false;

    await showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Row(
            children: [
              Icon(Icons.groups, color: Colors.indigo),
              SizedBox(width: 8),
              Text('Create Official / Role-Badged Study Group'),
            ],
          ),
          content: SizedBox(
            width: 560,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Create Group As (Role Badge)',
                    style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 8,
                    runSpacing: 6,
                    children: const [
                      'admin',
                      'sponsor',
                      'mentor',
                      'institution',
                      'parent',
                    ].map((r) {
                      return ChoiceChip(
                        label: Text(r.toUpperCase(),
                            style: const TextStyle(fontSize: 12)),
                        selected: asRole == r,
                        onSelected: (_) {
                          setDialogState(() {
                            asRole = r;
                            if (r == 'admin' || r == 'mentor') {
                              accessMode = 'open';
                            } else if (r == 'sponsor') {
                              accessMode = 'sponsor_code';
                            } else if (r == 'institution') {
                              accessMode = 'institution_class';
                            } else if (r == 'parent') {
                              accessMode = 'family_private';
                            }
                          });
                        },
                      );
                    }).toList(),
                  ),
                  const SizedBox(height: 14),
                  TextField(
                    controller: nameCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Study Group Name *',
                      hintText: 'e.g. Official Akeko+ JAMB 300+ Science Club',
                      border: OutlineInputBorder(),
                      isDense: true,
                    ),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: subjectCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Primary Subject / Focus *',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          value: groupType,
                          decoration: const InputDecoration(
                            labelText: 'Group Type',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                          items: const [
                            DropdownMenuItem(
                                value: 'study_group',
                                child: Text('Study Group')),
                            DropdownMenuItem(
                                value: 'reading_group',
                                child: Text('Reading Club')),
                            DropdownMenuItem(
                                value: 'cohort', child: Text('Cohort')),
                          ],
                          onChanged: (v) {
                            if (v != null) setDialogState(() => groupType = v);
                          },
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          value: targetStage,
                          decoration: const InputDecoration(
                            labelText: 'Target Stage',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                          items: const [
                            DropdownMenuItem(
                                value: 'all', child: Text('All Learners')),
                            DropdownMenuItem(
                                value: 'jss', child: Text('JSS 1-3')),
                            DropdownMenuItem(
                                value: 'ss', child: Text('SS 1-3')),
                            DropdownMenuItem(
                                value: 'undergraduate',
                                child: Text('Undergraduate')),
                            DropdownMenuItem(
                                value: 'graduate', child: Text('Graduate')),
                          ],
                          onChanged: (v) {
                            if (v != null) {
                              setDialogState(() => targetStage = v);
                            }
                          },
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          value: accessMode,
                          decoration: const InputDecoration(
                            labelText: 'Access Mode',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                          items: const [
                            DropdownMenuItem(
                                value: 'open', child: Text('Open Discovery')),
                            DropdownMenuItem(
                                value: 'invite_only',
                                child: Text('Invite Link / Code Only')),
                            DropdownMenuItem(
                                value: 'sponsor_code',
                                child: Text('Sponsor Code Gated')),
                            DropdownMenuItem(
                                value: 'sponsor_beneficiaries',
                                child: Text('Sponsor Beneficiaries')),
                            DropdownMenuItem(
                                value: 'institution_class',
                                child: Text('School / Class Private')),
                            DropdownMenuItem(
                                value: 'family_private',
                                child: Text('Family Private')),
                          ],
                          onChanged: (v) {
                            if (v != null) setDialogState(() => accessMode = v);
                          },
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: orgCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Organization / Brand Label (Optional)',
                      hintText: 'e.g. Akeko+ Academic Team',
                      border: OutlineInputBorder(),
                      isDense: true,
                    ),
                  ),
                  if (accessMode == 'sponsor_code' ||
                      accessMode == 'sponsor_beneficiaries') ...[
                    const SizedBox(height: 12),
                    TextField(
                      controller: sponsorCodesCtrl,
                      decoration: const InputDecoration(
                        labelText: 'Linked Sponsor Codes (comma-separated)',
                        hintText: 'e.g. SPONSOR2026, LAGOSSTEM',
                        border: OutlineInputBorder(),
                        isDense: true,
                      ),
                    ),
                  ],
                  const SizedBox(height: 12),
                  TextField(
                    controller: descCtrl,
                    maxLines: 3,
                    decoration: const InputDecoration(
                      labelText: 'Description & Guidelines',
                      border: OutlineInputBorder(),
                      isDense: true,
                    ),
                  ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: submitting ? null : () => Navigator.pop(ctx),
              child: const Text('Cancel'),
            ),
            ElevatedButton.icon(
              style: ElevatedButton.styleFrom(
                backgroundColor: Colors.indigo.shade700,
                foregroundColor: Colors.white,
              ),
              onPressed: submitting
                  ? null
                  : () async {
                      final name = nameCtrl.text.trim();
                      if (name.length < 3) {
                        _toast('Group name must be at least 3 characters.',
                            isError: true);
                        return;
                      }
                      setDialogState(() => submitting = true);
                      try {
                        final subject = subjectCtrl.text.trim().isEmpty
                            ? 'General Studies'
                            : subjectCtrl.text.trim();
                        final linkedCodes = sponsorCodesCtrl.text
                            .split(',')
                            .map((s) => s.trim().toUpperCase())
                            .where((s) => s.isNotEmpty)
                            .toList();

                        final res = await _functions
                            .httpsCallable('createStudyGroup')
                            .call({
                          'name': name,
                          'description': descCtrl.text.trim(),
                          'subject': subject,
                          'topics': subject
                              .split(',')
                              .map((s) => s.trim())
                              .where((s) => s.isNotEmpty)
                              .toList(),
                          'groupType': groupType,
                          'asRole': asRole,
                          'accessMode': accessMode,
                          'targetStage': targetStage,
                          if (orgCtrl.text.trim().isNotEmpty)
                            'organizationName': orgCtrl.text.trim(),
                          'linkedSponsorCodes': linkedCodes,
                        });
                        final data =
                            Map<String, dynamic>.from(res.data as Map? ?? {});
                        if (ctx.mounted) Navigator.pop(ctx);
                        _toast(
                          'Study Group "$name" created! Invite code: ${data['inviteCode'] ?? ''}',
                        );
                        _loadHubs();
                      } catch (e) {
                        setDialogState(() => submitting = false);
                        _toast('Failed to create group: $e', isError: true);
                      }
                    },
              icon: submitting
                  ? const SizedBox(
                      width: 14,
                      height: 14,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        color: Colors.white,
                      ),
                    )
                  : const Icon(Icons.add_circle_outline, size: 16),
              label: Text(submitting ? 'Creating...' : 'Create Study Group'),
            ),
          ],
        ),
      ),
    );

    nameCtrl.dispose();
    subjectCtrl.dispose();
    descCtrl.dispose();
    orgCtrl.dispose();
    sponsorCodesCtrl.dispose();
  }

  Future<void> _rotateInviteCode(String hubId) async {
    try {
      final res = await _functions.httpsCallable('manageStudyGroup').call({
        'hubId': hubId,
        'action': 'rotate_invite_code',
      });
      final data = Map<String, dynamic>.from(res.data as Map? ?? {});
      _toast('Invite code rotated to ${data['inviteCode'] ?? ''}.');
    } catch (e) {
      _toast('Could not rotate code: $e', isError: true);
    }
  }

  Future<void> _toggleInviteRevoke(String hubId, bool revoke) async {
    try {
      await _functions.httpsCallable('manageStudyGroup').call({
        'hubId': hubId,
        'action': 'toggle_invite_revoke',
        'revoked': revoke,
      });
      _toast(revoke ? 'Invite link revoked.' : 'Invite link restored.');
    } catch (e) {
      _toast('Action failed: $e', isError: true);
    }
  }

  Future<void> _showLaunchGroupCbtDialog(
    String hubId,
    String hubName,
    String defaultSubject,
  ) async {
    final titleCtrl = TextEditingController(text: '$hubName Weekly CBT Sprint');
    final subjectCtrl = TextEditingController(
      text: defaultSubject.isEmpty ? 'Mathematics' : defaultSubject,
    );
    String sourceKind = 'ai_syllabus';
    String examType = 'JAMB';
    int questionCount = 10;
    int durationMinutes = 15;
    bool busy = false;

    await showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: Text('Launch Timed CBT in $hubName'),
          content: SizedBox(
            width: 460,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: titleCtrl,
                  decoration: const InputDecoration(
                    labelText: 'CBT Title *',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: subjectCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Subject *',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        value: sourceKind,
                        decoration: const InputDecoration(
                          labelText: 'Question Source',
                          border: OutlineInputBorder(),
                          isDense: true,
                        ),
                        items: const [
                          DropdownMenuItem(
                              value: 'ai_syllabus',
                              child: Text('AI Syllabus Generated')),
                          DropdownMenuItem(
                              value: 'past_questions',
                              child: Text('National Past Questions')),
                        ],
                        onChanged: (v) {
                          if (v != null) setDialogState(() => sourceKind = v);
                        },
                      ),
                    ),
                    if (sourceKind == 'past_questions') ...[
                      const SizedBox(width: 8),
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          value: examType,
                          decoration: const InputDecoration(
                            labelText: 'Board',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                          items: const ['JAMB', 'WAEC', 'NECO']
                              .map((b) =>
                                  DropdownMenuItem(value: b, child: Text(b)))
                              .toList(),
                          onChanged: (v) {
                            if (v != null) setDialogState(() => examType = v);
                          },
                        ),
                      ),
                    ],
                  ],
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: DropdownButtonFormField<int>(
                        value: questionCount,
                        decoration: const InputDecoration(
                          labelText: 'Questions',
                          border: OutlineInputBorder(),
                          isDense: true,
                        ),
                        items: const [5, 10, 15, 20, 30]
                            .map((c) => DropdownMenuItem(
                                value: c, child: Text('$c Qs')))
                            .toList(),
                        onChanged: (v) {
                          if (v != null) {
                            setDialogState(() => questionCount = v);
                          }
                        },
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: DropdownButtonFormField<int>(
                        value: durationMinutes,
                        decoration: const InputDecoration(
                          labelText: 'Duration',
                          border: OutlineInputBorder(),
                          isDense: true,
                        ),
                        items: const [10, 15, 20, 30, 45, 60]
                            .map((m) => DropdownMenuItem(
                                value: m, child: Text('$m mins')))
                            .toList(),
                        onChanged: (v) {
                          if (v != null) {
                            setDialogState(() => durationMinutes = v);
                          }
                        },
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: busy ? null : () => Navigator.pop(ctx),
              child: const Text('Cancel'),
            ),
            ElevatedButton.icon(
              onPressed: busy
                  ? null
                  : () async {
                      setDialogState(() => busy = true);
                      try {
                        final closingIso = DateTime.now()
                            .add(const Duration(days: 5))
                            .toUtc()
                            .toIso8601String();
                        await _functions
                            .httpsCallable('manageStudyGroup')
                            .call({
                          'hubId': hubId,
                          'action': 'create_group_cbt_test',
                          'title': titleCtrl.text.trim(),
                          'subject': subjectCtrl.text.trim(),
                          'sourceKind': sourceKind,
                          'examType': examType,
                          'questionCount': questionCount,
                          'durationMinutes': durationMinutes,
                          'closingDateIso': closingIso,
                        });
                        if (ctx.mounted) Navigator.pop(ctx);
                        _toast('Timed CBT launched in "$hubName"!');
                      } catch (e) {
                        setDialogState(() => busy = false);
                        _toast('CBT launch failed: $e', isError: true);
                      }
                    },
              icon: const Icon(Icons.bolt, size: 16),
              label: Text(busy ? 'Launching...' : 'Launch Group CBT'),
            ),
          ],
        ),
      ),
    );

    titleCtrl.dispose();
    subjectCtrl.dispose();
  }

  // ==================== LEGACY HUB DIALOGS ====================

  Future<void> _showHubDialog([CommunityHub? hub]) async {
    final isEditing = hub != null;
    final nameController = TextEditingController(text: hub?.name);
    final descController = TextEditingController(text: hub?.description);
    final iconController = TextEditingController(text: hub?.iconUrl);
    final coverController = TextEditingController(text: hub?.coverImageUrl);
    final topicsController = TextEditingController(
      text: hub?.topics.join(', '),
    );
    final formKey = GlobalKey<FormState>();

    await showDialog<void>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(isEditing ? 'Edit Study Group / Hub' : 'Create Hub'),
        content: SingleChildScrollView(
          child: Form(
            key: formKey,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextFormField(
                  controller: nameController,
                  decoration: const InputDecoration(labelText: 'Name *'),
                  validator: (v) => v!.trim().isEmpty ? 'Required' : null,
                ),
                TextFormField(
                  controller: descController,
                  decoration: const InputDecoration(labelText: 'Description *'),
                  validator: (v) => v!.trim().isEmpty ? 'Required' : null,
                  maxLines: 2,
                ),
                TextFormField(
                  controller: iconController,
                  decoration: const InputDecoration(labelText: 'Icon URL (Optional)'),
                ),
                TextFormField(
                  controller: coverController,
                  decoration: const InputDecoration(
                    labelText: 'Cover Image URL (Optional)',
                  ),
                ),
                TextFormField(
                  controller: topicsController,
                  decoration: const InputDecoration(
                    labelText: 'Topics (comma separated)',
                  ),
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
          ElevatedButton(
            onPressed: () async {
              if (!formKey.currentState!.validate()) return;

              Navigator.pop(context);
              setState(() => _isLoading = true);

              final topics = topicsController.text
                  .split(',')
                  .map((e) => e.trim())
                  .where((e) => e.isNotEmpty)
                  .toList();

              try {
                if (isEditing) {
                  await _communityService.updateHub(
                    hubId: hub.id,
                    name: nameController.text.trim(),
                    description: descController.text.trim(),
                    iconUrl: iconController.text.trim(),
                    coverImageUrl: coverController.text.trim(),
                    topics: topics,
                  );
                } else {
                  await _communityService.createHub(
                    name: nameController.text.trim(),
                    description: descController.text.trim(),
                    iconUrl: iconController.text.trim(),
                    coverImageUrl: coverController.text.trim(),
                    topics: topics,
                  );
                }
                _loadHubs();
              } catch (e) {
                if (mounted) {
                  _toast('Error: $e', isError: true);
                  setState(() => _isLoading = false);
                }
              }
            },
            child: Text(isEditing ? 'Save' : 'Create'),
          ),
        ],
      ),
    );
    nameController.dispose();
    descController.dispose();
    iconController.dispose();
    coverController.dispose();
    topicsController.dispose();
  }

  Future<void> _deleteHubById(String hubId, String name) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Delete Study Group / Hub'),
        content: Text(
          'Permanently delete "$name" along with all its members, posts, and messages on the server?',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: Colors.red),
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Delete Permanently', style: TextStyle(color: Colors.white)),
          ),
        ],
      ),
    );

    if (confirm == true) {
      setState(() => _isLoading = true);
      try {
        await _functions.httpsCallable('manageAdminOperations').call({
          'action': 'delete_study_group_cascade',
          'hubId': hubId,
        });
        _loadHubs();
        _toast('Deleted "$name" and all subcollections.');
      } catch (e) {
        if (mounted) {
          _toast('Error: $e', isError: true);
          setState(() => _isLoading = false);
        }
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Study Groups & Posts'),
        automaticallyImplyLeading: false,
        actions: [
          if (_tabController.index == 0)
            Padding(
              padding: const EdgeInsets.only(right: 16),
              child: FilledButton.icon(
                onPressed: _showCreateV2StudyGroupDialog,
                icon: const Icon(Icons.add, size: 18),
                label: const Text('New Study Group'),
              ),
            ),
        ],
        bottom: TabBar(
          controller: _tabController,
          tabs: const [
            Tab(text: 'Study Groups & Hubs', icon: Icon(Icons.groups)),
            Tab(text: 'Posts', icon: Icon(Icons.article)),
          ],
        ),
      ),
      body: TabBarView(
        controller: _tabController,
        children: [
          _buildStudyGroupsV2Tab(),
          _buildPostsTab(),
        ],
      ),
    );
  }

  Widget _buildStudyGroupsV2Tab() {
    return Column(
      children: [
        Container(
          color: Colors.white,
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          child: Row(
            children: [
              const Text(
                'Filter by Owner Role:',
                style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: const [
                      'all',
                      'admin',
                      'sponsor',
                      'mentor',
                      'institution',
                      'parent',
                    ].map((r) {
                      return Padding(
                        padding: const EdgeInsets.only(right: 6),
                        child: ChoiceChip(
                          label: Text(r.toUpperCase(),
                              style: const TextStyle(fontSize: 12)),
                          selected: _roleFilter == r,
                          onSelected: (_) => setState(() => _roleFilter = r),
                        ),
                      );
                    }).toList(),
                  ),
                ),
              ),
            ],
          ),
        ),
        const Divider(height: 1),
        Expanded(
          child: StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
            stream: _db.collection('communityHubs').snapshots(),
            builder: (context, snapshot) {
              if (snapshot.connectionState == ConnectionState.waiting) {
                return const Center(child: CircularProgressIndicator());
              }
              final docs = (snapshot.data?.docs ?? []).where((doc) {
                if (_roleFilter == 'all') return true;
                final r =
                    (doc.data()['ownerRole'] ?? 'admin').toString().toLowerCase();
                return r == _roleFilter;
              }).toList();

              if (docs.isEmpty) {
                return const Center(
                  child: Text('No Study Groups match this role filter.'),
                );
              }

              return ListView.separated(
                padding: const EdgeInsets.all(16),
                itemCount: docs.length,
                separatorBuilder: (_, __) => const SizedBox(height: 10),
                itemBuilder: (_, idx) {
                  final doc = docs[idx];
                  final d = doc.data();
                  final name = (d['name'] ?? 'Study Group').toString();
                  final subject = (d['subject'] ?? 'General').toString();
                  final ownerRole =
                      (d['ownerRole'] ?? 'admin').toString().toLowerCase();
                  final accessMode = (d['accessMode'] ?? 'open').toString();
                  final stage = (d['targetStage'] ?? 'all').toString();
                  final memberCount = (d['memberCount'] as num?)?.toInt() ?? 0;
                  final inviteCode = (d['inviteCode'] ?? '').toString();
                  final inviteRevoked = d['inviteRevoked'] == true;

                  return Card(
                    child: Padding(
                      padding: const EdgeInsets.all(14),
                      child: Row(
                        children: [
                          CircleAvatar(
                            backgroundColor: Colors.indigo.shade50,
                            child: Icon(
                              Icons.groups,
                              color: Colors.indigo.shade700,
                            ),
                          ),
                          const SizedBox(width: 14),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Wrap(
                                  spacing: 8,
                                  crossAxisAlignment: WrapCrossAlignment.center,
                                  children: [
                                    Text(
                                      name,
                                      style: const TextStyle(
                                        fontWeight: FontWeight.bold,
                                        fontSize: 15,
                                      ),
                                    ),
                                    Container(
                                      padding: const EdgeInsets.symmetric(
                                          horizontal: 8, vertical: 2),
                                      decoration: BoxDecoration(
                                        color: Colors.indigo.shade100,
                                        borderRadius: BorderRadius.circular(12),
                                      ),
                                      child: Text(
                                        ownerRole.toUpperCase(),
                                        style: TextStyle(
                                          fontSize: 12,
                                          fontWeight: FontWeight.bold,
                                          color: Colors.indigo.shade900,
                                        ),
                                      ),
                                    ),
                                    if (inviteCode.isNotEmpty)
                                      Container(
                                        padding: const EdgeInsets.symmetric(
                                            horizontal: 8, vertical: 2),
                                        decoration: BoxDecoration(
                                          color: inviteRevoked
                                              ? Colors.red.shade100
                                              : Colors.green.shade100,
                                          borderRadius:
                                              BorderRadius.circular(6),
                                        ),
                                        child: Text(
                                          inviteRevoked
                                              ? '$inviteCode (REVOKED)'
                                              : inviteCode,
                                          style: TextStyle(
                                            fontFamily: 'monospace',
                                            fontSize: 12,
                                            fontWeight: FontWeight.bold,
                                            color: inviteRevoked
                                                ? Colors.red.shade900
                                                : Colors.green.shade900,
                                          ),
                                        ),
                                      ),
                                  ],
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  '$subject • Stage: ${stage.toUpperCase()} • Access: $accessMode • $memberCount member(s)',
                                  style: const TextStyle(
                                    fontSize: 12,
                                    color: Colors.black54,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          if (inviteCode.isNotEmpty) ...[
                            IconButton(
                              tooltip: 'Copy Invite Link',
                              icon: const Icon(Icons.copy, size: 18),
                              onPressed: () {
                                Clipboard.setData(
                                  ClipboardData(
                                    text:
                                        'https://akekoapp.web.app/community/join/$inviteCode',
                                  ),
                                );
                                _toast('Invite link copied ($inviteCode).');
                              },
                            ),
                            IconButton(
                              tooltip: 'Rotate Invite Code',
                              icon: const Icon(Icons.refresh, size: 18),
                              onPressed: () => _rotateInviteCode(doc.id),
                            ),
                            IconButton(
                              tooltip: inviteRevoked
                                  ? 'Restore Invite Link'
                                  : 'Revoke Invite Link',
                              icon: Icon(
                                inviteRevoked ? Icons.lock_open : Icons.block,
                                size: 18,
                                color: inviteRevoked
                                    ? Colors.green
                                    : Color(0xFF005A9C),
                              ),
                              onPressed: () =>
                                  _toggleInviteRevoke(doc.id, !inviteRevoked),
                            ),
                          ],
                          IconButton(
                            tooltip: 'Manage Members & Mentors',
                            icon: const Icon(Icons.people_outline, size: 20, color: Colors.blue),
                            onPressed: () {
                              final hub = CommunityHub.fromFirestore(doc);
                              Navigator.push(
                                context,
                                MaterialPageRoute(
                                  builder: (_) => AdminHubMembersScreen(hub: hub),
                                ),
                              );
                            },
                          ),
                          IconButton(
                            tooltip: 'Edit Group Details',
                            icon: const Icon(Icons.edit_outlined, size: 19),
                            onPressed: () => _showHubDialog(CommunityHub.fromFirestore(doc)),
                          ),
                          IconButton(
                            tooltip: 'Launch Group CBT',
                            icon: const Icon(Icons.bolt,
                                size: 20, color: Colors.indigo),
                            onPressed: () => _showLaunchGroupCbtDialog(
                              doc.id,
                              name,
                              subject,
                            ),
                          ),
                          IconButton(
                            tooltip: 'Delete Study Group',
                            icon: const Icon(Icons.delete_outline,
                                color: Colors.red),
                            onPressed: () => _deleteHubById(doc.id, name),
                          ),
                        ],
                      ),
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

  Widget _buildPostsTab() {
    return const AdminPostsManagementView();
  }
}
