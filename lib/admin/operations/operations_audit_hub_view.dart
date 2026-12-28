import 'package:flutter/material.dart';
import '../shared/admin_components.dart';
import '../../screens/admin/admin_feedback_screen.dart';
import '../../screens/admin/admin_logs_screen.dart';
import 'admin_audit_logs_view.dart';

/// Unified Support, Telemetry & Audit Hub combining Feedback, Client Logs, and Admin Audit Trail.
class OperationsAuditHubView extends StatefulWidget {
  const OperationsAuditHubView({super.key});

  @override
  State<OperationsAuditHubView> createState() => _OperationsAuditHubViewState();
}

class _OperationsAuditHubViewState extends State<OperationsAuditHubView>
    with SingleTickerProviderStateMixin {
  late final TabController _tabCtrl;

  @override
  void initState() {
    super.initState();
    _tabCtrl = TabController(length: 3, vsync: this);
  }

  @override
  void dispose() {
    _tabCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        AdminPageHeader(
          title: 'Support, Telemetry & Audit',
          subtitle: 'Triage user feedback, diagnose client errors, and inspect server-audited admin actions',
          bottom: TabBar(
            controller: _tabCtrl,
            isScrollable: true,
            tabAlignment: TabAlignment.start,
            tabs: const [
              Tab(icon: Icon(Icons.feedback_outlined, size: 17), text: 'User Feedback'),
              Tab(icon: Icon(Icons.bug_report_outlined, size: 17), text: 'Client Telemetry'),
              Tab(icon: Icon(Icons.history_outlined, size: 17), text: 'Admin Audit Logs'),
            ],
          ),
        ),
        Expanded(
          child: TabBarView(
            controller: _tabCtrl,
            children: const [
              AdminFeedbackScreen(),
              AdminLogsScreen(),
              AdminAuditLogsView(),
            ],
          ),
        ),
      ],
    );
  }
}
