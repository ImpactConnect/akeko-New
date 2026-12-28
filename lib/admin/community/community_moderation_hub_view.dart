import 'package:flutter/material.dart';
import '../shared/admin_components.dart';
import '../../screens/admin/admin_hubs_screen.dart';
import '../../screens/admin/admin_reports_screen.dart';

/// Unified Community & Moderation Workspace merging Study Groups, Posts, and Reports.
class CommunityModerationHubView extends StatefulWidget {
  const CommunityModerationHubView({super.key});

  @override
  State<CommunityModerationHubView> createState() => _CommunityModerationHubViewState();
}

class _CommunityModerationHubViewState extends State<CommunityModerationHubView>
    with SingleTickerProviderStateMixin {
  late final TabController _tabCtrl;

  @override
  void initState() {
    super.initState();
    _tabCtrl = TabController(length: 2, vsync: this);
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
          title: 'Community & Moderation',
          subtitle: 'Manage Study Groups, posts, member access, and content safety reports',
          bottom: TabBar(
            controller: _tabCtrl,
            isScrollable: true,
            tabAlignment: TabAlignment.start,
            tabs: const [
              Tab(icon: Icon(Icons.groups_outlined, size: 17), text: 'Study Groups & Posts'),
              Tab(icon: Icon(Icons.flag_outlined, size: 17), text: 'Moderation Queue'),
            ],
          ),
        ),
        Expanded(
          child: TabBarView(
            controller: _tabCtrl,
            children: const [
              AdminHubsScreen(),
              AdminReportsScreen(),
            ],
          ),
        ),
      ],
    );
  }
}
