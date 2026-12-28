import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:timeago/timeago.dart' as timeago;
import '../../models/moderation_report_model.dart';
import '../../services/community_service.dart';

class AdminReportsScreen extends StatefulWidget {
  const AdminReportsScreen({super.key});

  @override
  State<AdminReportsScreen> createState() => _AdminReportsScreenState();
}

class _AdminReportsScreenState extends State<AdminReportsScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;
  final CommunityService _communityService = CommunityService();

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Moderation Reports'),
        automaticallyImplyLeading: false,
      ),
      body: Column(
        children: [
          Container(
            color: Theme.of(context).scaffoldBackgroundColor,
            child: TabBar(
              controller: _tabController,
              labelColor: Theme.of(context).primaryColor,
              unselectedLabelColor: Colors.grey,
              indicatorColor: Theme.of(context).primaryColor,
              tabs: const [
                Tab(text: 'Pending'),
                Tab(text: 'Resolved'),
              ],
            ),
          ),
          Expanded(
            child: TabBarView(
              controller: _tabController,
              children: [
                _buildReportsList('pending'),
                _buildReportsList('resolved'),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildReportsList(String status) {
    return StreamBuilder<List<ModerationReport>>(
      stream: _communityService.getReportsStream(status: status),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }

        if (snapshot.hasError) {
          return Center(child: Text('Error: ${snapshot.error}'));
        }

        if (!snapshot.hasData || snapshot.data!.isEmpty) {
          return Center(
            child: Text(
              status == 'pending'
                  ? 'No pending reports 🎉'
                  : 'No resolved reports yet',
              style: TextStyle(color: Colors.grey[600], fontSize: 16),
            ),
          );
        }

        final reports = snapshot.data!;

        return ListView.builder(
          padding: const EdgeInsets.all(16),
          itemCount: reports.length,
          itemBuilder: (context, index) {
            return _ReportCard(
              report: reports[index],
              onAction: () async {
                // Refresh logic if needed, but stream handles it.
              },
            );
          },
        );
      },
    );
  }
}

class _ReportCard extends StatelessWidget {
  final ModerationReport report;
  final VoidCallback onAction;

  const _ReportCard({required this.report, required this.onAction});

  Future<void> _handleAction(BuildContext context, String action) async {
    final adminId = FirebaseAuth.instance.currentUser?.uid;
    if (adminId == null) return;

    final notesCtrl = TextEditingController(
      text: action == 'dismiss' ? 'Dismissed by admin' : 'Content removed by admin',
    );
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(action == 'delete' ? 'Delete Reported Content?' : 'Dismiss Report?'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              action == 'delete'
                  ? 'This will permanently remove the reported ${report.reportedType} and mark this report resolved.'
                  : 'This will mark the report dismissed without removing the content.',
            ),
            const SizedBox(height: 12),
            TextField(
              controller: notesCtrl,
              decoration: const InputDecoration(
                labelText: 'Resolution Note',
                border: OutlineInputBorder(),
                isDense: true,
              ),
              maxLines: 2,
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(
            style: action == 'delete'
                ? FilledButton.styleFrom(backgroundColor: Colors.red)
                : null,
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(action == 'delete' ? 'Delete Content' : 'Dismiss'),
          ),
        ],
      ),
    );
    final notes = notesCtrl.text.trim();
    notesCtrl.dispose();
    if (confirmed != true) return;

    final communityService = CommunityService();

    try {
      if (action == 'dismiss') {
        await communityService.resolveReport(
          report.id,
          'dismiss',
          adminId,
          adminNotes: notes.isNotEmpty ? notes : 'Dismissed by admin',
        );
      } else if (action == 'delete') {
        final hubId = report.contentSnapshot?['hubId']?.toString() ??
            report.contentSnapshot?['communityHubId']?.toString();
        await communityService.adminDeleteContent(
          report.reportedType,
          report.reportedId,
          hubId: hubId != null && hubId.isNotEmpty ? hubId : null,
        );

        await communityService.resolveReport(
          report.id,
          'delete',
          adminId,
          adminNotes: notes.isNotEmpty ? notes : 'Content deleted by admin',
        );
      }

      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              'Report marked as ${action == 'dismiss' ? 'resolved' : 'deleted'}',
            ),
          ),
        );
        onAction();
      }
    } catch (e) {
      if (context.mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Error: $e')));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: const EdgeInsets.only(bottom: 16),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 4,
                  ),
                  decoration: BoxDecoration(
                    color: Colors.red.withOpacity(0.1),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Text(
                    report.reason,
                    style: const TextStyle(
                      color: Colors.red,
                      fontWeight: FontWeight.bold,
                      fontSize: 12,
                    ),
                  ),
                ),
                const Spacer(),
                Text(
                  timeago.format(report.createdAt),
                  style: TextStyle(color: Colors.grey[600], fontSize: 12),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Text(
              'Reported Type: ${report.reportedType.toUpperCase()}',
              style: const TextStyle(fontWeight: FontWeight.bold),
            ),
            if (report.description != null && report.description!.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(
                  'Details: ${report.description}',
                  style: TextStyle(color: Colors.grey[800]),
                ),
              ),
            const Divider(),
            const Text(
              'Content Preview:',
              style: TextStyle(fontSize: 12, color: Colors.grey),
            ),
            const SizedBox(height: 4),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: Colors.grey[100],
                borderRadius: BorderRadius.circular(8),
              ),
              child: _buildContentPreview(report),
            ),
            if (report.status == 'pending') ...[
              const SizedBox(height: 16),
              Row(
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  OutlinedButton(
                    onPressed: () => _handleAction(context, 'dismiss'),
                    child: const Text('Dismiss'),
                  ),
                  const SizedBox(width: 12),
                  ElevatedButton(
                    onPressed: () => _handleAction(context, 'delete'),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: Colors.red,
                      foregroundColor: Colors.white,
                    ),
                    child: const Text('Delete Content'),
                  ),
                ],
              ),
            ] else ...[
              const SizedBox(height: 12),
              Text(
                'Resolved by: ${report.resolvedBy ?? 'Unknown'}',
                style: const TextStyle(fontSize: 12, color: Colors.green),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildContentPreview(ModerationReport report) {
    if (report.contentSnapshot == null) {
      return const Text('No content snapshot available');
    }

    final data = report.contentSnapshot!;
    if (report.reportedType == 'post') {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (data['text'] != null)
            Text(data['text'], maxLines: 3, overflow: TextOverflow.ellipsis),
          if (data['imageUrl'] != null)
            const Text(
              '[Image Content]',
              style: TextStyle(fontStyle: FontStyle.italic),
            ),
        ],
      );
    }

    return Text(data.toString());
  }
}
