import 'package:flutter/material.dart';
import '../shared/admin_components.dart';
import '../opportunities/opportunities_management_view.dart';
import '../notifications/notifications_management_view.dart';
import '../announcements/announcements_management_view.dart';
import '../cms/manage_carousel_view.dart';

/// Unified Growth & Communications Hub consolidating Opportunities,
/// Broadcast Notifications, Startup Announcements, and Home Carousel.
class GrowthCommsHubView extends StatefulWidget {
  const GrowthCommsHubView({super.key});

  @override
  State<GrowthCommsHubView> createState() => _GrowthCommsHubViewState();
}

class _GrowthCommsHubViewState extends State<GrowthCommsHubView>
    with SingleTickerProviderStateMixin {
  late final TabController _tabCtrl;

  @override
  void initState() {
    super.initState();
    _tabCtrl = TabController(length: 4, vsync: this);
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
          title: 'Opportunities & Communications',
          subtitle: 'Publish scholarships, targeted push broadcasts, in-app announcements, and home banners',
          bottom: TabBar(
            controller: _tabCtrl,
            isScrollable: true,
            tabAlignment: TabAlignment.start,
            tabs: const [
              Tab(icon: Icon(Icons.school_outlined, size: 17), text: 'Opportunities'),
              Tab(icon: Icon(Icons.notifications_active_outlined, size: 17), text: 'Broadcasts'),
              Tab(icon: Icon(Icons.campaign_outlined, size: 17), text: 'Announcements'),
              Tab(icon: Icon(Icons.view_carousel_outlined, size: 17), text: 'Home Carousel'),
            ],
          ),
        ),
        Expanded(
          child: TabBarView(
            controller: _tabCtrl,
            children: const [
              OpportunitiesManagementView(),
              NotificationsManagementView(),
              AnnouncementsManagementView(),
              ManageCarouselView(),
            ],
          ),
        ),
      ],
    );
  }
}
