import 'package:flutter/material.dart';
import '../shared/admin_components.dart';
import '../institutions/institutions_management_view.dart';
import '../families/families_management_view.dart';
import '../sponsors/sponsors_management_view.dart';

/// Unified Organizations Workspace: Schools, Families & Sponsors in 1 clean hub.
class OrganizationsHubView extends StatefulWidget {
  const OrganizationsHubView({super.key});

  @override
  State<OrganizationsHubView> createState() => _OrganizationsHubViewState();
}

class _OrganizationsHubViewState extends State<OrganizationsHubView>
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
          title: 'Schools, Families & Sponsors',
          subtitle: 'Manage institution workspaces, family guardrails, and sponsor beneficiary cohorts',
          bottom: TabBar(
            controller: _tabCtrl,
            isScrollable: true,
            tabAlignment: TabAlignment.start,
            tabs: const [
              Tab(icon: Icon(Icons.apartment_outlined, size: 17), text: 'Schools & Institutions'),
              Tab(icon: Icon(Icons.family_restroom_outlined, size: 17), text: 'Families & Guardrails'),
              Tab(icon: Icon(Icons.volunteer_activism_outlined, size: 17), text: 'Sponsors & Cohorts'),
            ],
          ),
        ),
        Expanded(
          child: TabBarView(
            controller: _tabCtrl,
            children: const [
              InstitutionsManagementView(),
              FamiliesManagementView(),
              SponsorsManagementView(),
            ],
          ),
        ),
      ],
    );
  }
}
