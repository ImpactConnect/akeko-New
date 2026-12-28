import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:intl/intl.dart';
import 'package:url_launcher/url_launcher.dart';
import '../shared/admin_components.dart';
import '../shared/admin_theme.dart';

/// Full 4-Tab Mentorship Operations Workspace (preserving `MentorApplicationsView`
/// symbol for seamless routing):
///  1. Applications (pending / approved / rejected + atomic CF approval & notifications)
///  2. Active Mentors Directory (toggle active / verified / featured)
///  3. Mentorship Sessions (pending_approval / scheduled / completed / cancelled)
///  4. Reviews Moderation (inspect & delete abusive reviews)
class MentorApplicationsView extends StatefulWidget {
  const MentorApplicationsView({super.key});

  @override
  State<MentorApplicationsView> createState() => _MentorApplicationsViewState();
}

class _MentorApplicationsViewState extends State<MentorApplicationsView>
    with SingleTickerProviderStateMixin {
  final _db = FirebaseFirestore.instance;
  final _functions = FirebaseFunctions.instanceFor(region: 'us-central1');
  late final TabController _tabCtrl;

  String _appStatusFilter = 'pending';
  String _searchQuery = '';
  final _searchCtrl = TextEditingController();

  late Stream<QuerySnapshot<Map<String, dynamic>>> _appsStream;
  late Stream<QuerySnapshot<Map<String, dynamic>>> _mentorsStream;
  late Stream<QuerySnapshot<Map<String, dynamic>>> _sessionsStream;
  late Stream<QuerySnapshot<Map<String, dynamic>>> _reviewsStream;

  @override
  void initState() {
    super.initState();
    _tabCtrl = TabController(length: 4, vsync: this);
    _initStreams();
  }

  void _initStreams() {
    _appsStream = _db
        .collection('mentor_applications')
        .where('status', isEqualTo: _appStatusFilter)
        .limit(80)
        .snapshots();
    _mentorsStream = _db.collection('mentors').limit(100).snapshots();
    _sessionsStream = _db.collection('mentorshipSessions').limit(100).snapshots();
    _reviewsStream = _db.collection('mentor_reviews').limit(100).snapshots();
  }

  @override
  void dispose() {
    _tabCtrl.dispose();
    _searchCtrl.dispose();
    super.dispose();
  }

  String _fmtDate(dynamic raw) {
    if (raw is Timestamp) return DateFormat('MMM d, yyyy').format(raw.toDate());
    return '—';
  }

  Future<void> _openUrl(String rawUrl) async {
    final uri = Uri.tryParse(rawUrl.startsWith('http') ? rawUrl : 'https://$rawUrl');
    if (uri != null && await canLaunchUrl(uri)) {
      await launchUrl(uri, mode: LaunchMode.externalApplication);
    }
  }

  Future<void> _approveApplication(String appId, String name) async {
    final ok = await showAdminConfirmDialog(
      context,
      title: 'Approve Mentor Application?',
      message:
          'This atomically creates the verified mentor profile for $name, updates their role to Mentor, notifies them, and logs the approval.',
      confirmLabel: 'Approve Mentor',
    );
    if (!ok) return;

    try {
      await _functions.httpsCallable('manageAdminOperations').call({
        'action': 'approve_mentor',
        'applicationId': appId,
      });
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Approved $name as a verified mentor.')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Approval failed: $e')),
        );
      }
    }
  }

  Future<void> _rejectApplication(String appId, String name) async {
    final reasonCtrl = TextEditingController();
    try {
      final ok = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text('Reject $name'),
          content: SizedBox(
            width: 420,
            child: TextField(
              controller: reasonCtrl,
              maxLines: 3,
              decoration: const InputDecoration(
                labelText: 'Rejection Reason (sent to applicant)',
                hintText: 'Provide clear, constructive feedback...',
              ),
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              style: FilledButton.styleFrom(
                backgroundColor: AdminTheme.dangerColor(ctx),
                foregroundColor: Colors.white,
              ),
              child: const Text('Reject Application'),
            ),
          ],
        ),
      );

      if (ok == true) {
        await _functions.httpsCallable('manageAdminOperations').call({
          'action': 'reject_mentor',
          'applicationId': appId,
          'reason': reasonCtrl.text.trim().isEmpty
              ? 'Application did not meet current criteria.'
              : reasonCtrl.text.trim(),
        });
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('Rejected application for $name.')),
          );
        }
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Rejection failed: $e')),
        );
      }
    } finally {
      reasonCtrl.dispose();
    }
  }

  Future<void> _toggleMentorFlag(String mentorId, String field, bool value) async {
    try {
      await _functions.httpsCallable('manageAdminOperations').call({
        'action': 'update_mentor_status',
        'mentorId': mentorId,
        field: value,
      });
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Mentor status update failed: $e')),
        );
      }
    }
  }

  Future<void> _deleteReview(String reviewId) async {
    final ok = await showAdminConfirmDialog(
      context,
      title: 'Delete Mentor Review?',
      message: 'Remove this review permanently from the mentor profile.',
      confirmLabel: 'Delete Review',
      destructive: true,
    );
    if (!ok) return;

    try {
      await _db.collection('mentor_reviews').doc(reviewId).delete();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Review deleted.')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Delete failed: $e')),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        AdminPageHeader(
          title: 'Mentorship Operations',
          subtitle: 'Review mentor applications, manage verified mentors, monitor sessions, and moderate reviews',
          actions: [
            SizedBox(
              width: 260,
              child: TextField(
                controller: _searchCtrl,
                onChanged: (v) => setState(() => _searchQuery = v.trim().toLowerCase()),
                decoration: const InputDecoration(
                  hintText: 'Search mentors, applicants, sessions...',
                  prefixIcon: Icon(Icons.search, size: 18),
                ),
              ),
            ),
          ],
          bottom: TabBar(
            controller: _tabCtrl,
            isScrollable: true,
            tabAlignment: TabAlignment.start,
            tabs: const [
              Tab(text: 'Applications'),
              Tab(text: 'Active Mentors'),
              Tab(text: 'Sessions'),
              Tab(text: 'Reviews Moderation'),
            ],
          ),
        ),
        Expanded(
          child: TabBarView(
            controller: _tabCtrl,
            children: [
              _buildApplicationsTab(),
              _buildActiveMentorsTab(),
              _buildSessionsTab(),
              _buildReviewsTab(),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildApplicationsTab() {
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 14, 20, 4),
          child: Row(
            children: [
              for (final st in const ['pending', 'approved', 'rejected'])
                Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: ChoiceChip(
                    label: Text(st.toUpperCase()),
                    selected: _appStatusFilter == st,
                    onSelected: (_) {
                      setState(() {
                        _appStatusFilter = st;
                        _appsStream = _db
                            .collection('mentor_applications')
                            .where('status', isEqualTo: _appStatusFilter)
                            .limit(80)
                            .snapshots();
                      });
                    },
                  ),
                ),
            ],
          ),
        ),
        Expanded(
          child: StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
            stream: _appsStream,
            builder: (context, snap) {
              if (snap.connectionState == ConnectionState.waiting) {
                return const Center(child: CircularProgressIndicator());
              }
              if (snap.hasError) {
                return Padding(
                  padding: const EdgeInsets.all(20),
                  child: AdminErrorBanner(message: 'Failed to load applications: ${snap.error}'),
                );
              }
              final docs = (snap.data?.docs ?? []).where((doc) {
                if (_searchQuery.isEmpty) return true;
                return doc.data().toString().toLowerCase().contains(_searchQuery);
              }).toList();

              if (docs.isEmpty) {
                return AdminEmptyState(
                  icon: Icons.verified_user_outlined,
                  title: 'No $_appStatusFilter mentor applications',
                );
              }

              return ListView.separated(
                padding: const EdgeInsets.all(20),
                itemCount: docs.length,
                separatorBuilder: (_, __) => const SizedBox(height: 12),
                itemBuilder: (context, i) {
                  final doc = docs[i];
                  final d = doc.data();
                  final name = (d['fullName'] ?? 'Applicant').toString();
                  final title = (d['currentJobTitle'] ?? d['title'] ?? '').toString();
                  final company = (d['company'] ?? '').toString();
                  final linkedin = (d['linkedinUrl'] ?? d['linkedin'] ?? '').toString();
                  final bio = (d['bio'] ?? '').toString();

                  return Container(
                    padding: const EdgeInsets.all(18),
                    decoration: AdminTheme.cardDecoration(context),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Wrap(
                          spacing: 12,
                          runSpacing: 8,
                          alignment: WrapAlignment.spaceBetween,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          children: [
                            Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(name, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                                Text(
                                  [title, company].where((s) => s.isNotEmpty).join(' — '),
                                  style: Theme.of(context).textTheme.bodySmall,
                                ),
                              ],
                            ),
                            Wrap(
                              spacing: 8,
                              children: [
                                if (linkedin.isNotEmpty)
                                  OutlinedButton.icon(
                                    onPressed: () => _openUrl(linkedin),
                                    icon: const Icon(Icons.open_in_new, size: 15),
                                    label: const Text('LinkedIn'),
                                  ),
                                if (_appStatusFilter == 'pending') ...[
                                  OutlinedButton(
                                    onPressed: () => _rejectApplication(doc.id, name),
                                    child: Text(
                                      'Reject',
                                      style: TextStyle(color: AdminTheme.dangerColor(context)),
                                    ),
                                  ),
                                  FilledButton(
                                    onPressed: () => _approveApplication(doc.id, name),
                                    child: const Text('Approve'),
                                  ),
                                ],
                              ],
                            ),
                          ],
                        ),
                        if (bio.isNotEmpty) ...[
                          const SizedBox(height: 10),
                          Text(bio, style: Theme.of(context).textTheme.bodyMedium),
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

  Widget _buildActiveMentorsTab() {
    return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
      stream: _mentorsStream,
      builder: (context, snap) {
        if (snap.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }
        if (snap.hasError) {
          return Padding(
            padding: const EdgeInsets.all(20),
            child: AdminErrorBanner(message: 'Failed to load mentors: ${snap.error}'),
          );
        }
        final docs = (snap.data?.docs ?? []).where((doc) {
          if (_searchQuery.isEmpty) return true;
          return doc.data().toString().toLowerCase().contains(_searchQuery);
        }).toList();

        if (docs.isEmpty) {
          return const AdminEmptyState(icon: Icons.people_outline, title: 'No active mentors');
        }

        return ListView.separated(
          padding: const EdgeInsets.all(20),
          itemCount: docs.length,
          separatorBuilder: (_, __) => const SizedBox(height: 10),
          itemBuilder: (context, i) {
            final doc = docs[i];
            final d = doc.data();
            final active = d['isActive'] != false;
            final verified = d['verified'] == true;
            return Container(
              padding: const EdgeInsets.all(16),
              decoration: AdminTheme.cardDecoration(context),
              child: Wrap(
                spacing: 16,
                runSpacing: 10,
                alignment: WrapAlignment.spaceBetween,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        (d['fullName'] ?? 'Mentor').toString(),
                        style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15),
                      ),
                      Text(
                        '${d['currentJobTitle'] ?? d['title'] ?? ''} · Rating: ${d['rating'] ?? '—'} (${d['totalReviews'] ?? 0} reviews)',
                        style: Theme.of(context).textTheme.bodySmall,
                      ),
                    ],
                  ),
                  Wrap(
                    spacing: 12,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Text('Verified', style: TextStyle(fontSize: 12)),
                          Switch(
                            value: verified,
                            onChanged: (v) => _toggleMentorFlag(doc.id, 'verified', v),
                          ),
                        ],
                      ),
                      Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Text('Active', style: TextStyle(fontSize: 12)),
                          Switch(
                            value: active,
                            onChanged: (v) => _toggleMentorFlag(doc.id, 'isActive', v),
                          ),
                        ],
                      ),
                    ],
                  ),
                ],
              ),
            );
          },
        );
      },
    );
  }

  Widget _buildSessionsTab() {
    return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
      stream: _sessionsStream,
      builder: (context, snap) {
        if (snap.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }
        if (snap.hasError) {
          return Padding(
            padding: const EdgeInsets.all(20),
            child: AdminErrorBanner(message: 'Failed to load sessions: ${snap.error}'),
          );
        }
        final docs = snap.data?.docs ?? [];
        if (docs.isEmpty) {
          return const AdminEmptyState(icon: Icons.event_outlined, title: 'No mentorship sessions');
        }
        return ListView.separated(
          padding: const EdgeInsets.all(20),
          itemCount: docs.length,
          separatorBuilder: (_, __) => const SizedBox(height: 8),
          itemBuilder: (context, i) {
            final d = docs[i].data();
            final status = (d['status'] ?? 'pending').toString();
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
                          (d['topic'] ?? d['title'] ?? 'Mentorship Session').toString(),
                          style: const TextStyle(fontWeight: FontWeight.w600),
                        ),
                        Text(
                          'Mentor: ${d['mentorName'] ?? d['mentorId']} · Student: ${d['studentName'] ?? d['studentId']} · ${_fmtDate(d['scheduledTime'] ?? d['createdAt'])}',
                          style: Theme.of(context).textTheme.bodySmall,
                        ),
                      ],
                    ),
                  ),
                  AdminStatusPill(
                    label: status,
                    tone: status == 'completed' || status == 'scheduled'
                        ? AdminBadgeTone.positive
                        : status == 'cancelled'
                            ? AdminBadgeTone.danger
                            : AdminBadgeTone.info,
                  ),
                ],
              ),
            );
          },
        );
      },
    );
  }

  Widget _buildReviewsTab() {
    return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
      stream: _reviewsStream,
      builder: (context, snap) {
        if (snap.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }
        if (snap.hasError) {
          return Padding(
            padding: const EdgeInsets.all(20),
            child: AdminErrorBanner(message: 'Failed to load mentor reviews: ${snap.error}'),
          );
        }
        final docs = snap.data?.docs ?? [];
        if (docs.isEmpty) {
          return const AdminEmptyState(icon: Icons.rate_review_outlined, title: 'No mentor reviews');
        }
        return ListView.separated(
          padding: const EdgeInsets.all(20),
          itemCount: docs.length,
          separatorBuilder: (_, __) => const SizedBox(height: 8),
          itemBuilder: (context, i) {
            final doc = docs[i];
            final d = doc.data();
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
                          'Rating: ${d['rating'] ?? '—'}/5 · By ${d['studentName'] ?? d['studentId']}',
                          style: const TextStyle(fontWeight: FontWeight.w600),
                        ),
                        if ((d['comment'] ?? d['review'] ?? '').toString().isNotEmpty)
                          Padding(
                            padding: const EdgeInsets.only(top: 4),
                            child: Text((d['comment'] ?? d['review']).toString()),
                          ),
                      ],
                    ),
                  ),
                  IconButton(
                    tooltip: 'Delete review',
                    onPressed: () => _deleteReview(doc.id),
                    icon: Icon(Icons.delete_outline, color: AdminTheme.dangerColor(context)),
                  ),
                ],
              ),
            );
          },
        );
      },
    );
  }
}
