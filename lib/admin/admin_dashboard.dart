import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'overview/admin_overview_view.dart';
import 'institutions/institutions_management_view.dart';
import 'families/families_management_view.dart';
import 'exam_prep/exam_prep_dashboard.dart';
import 'mentorship/mentor_applications_view.dart';
import 'opportunities/opportunities_management_view.dart';
import 'users/users_management_view.dart';
import 'cms/manage_carousel_view.dart';
import 'notifications/notifications_management_view.dart';
import 'credits/credits_management_view.dart';
import 'announcements/announcements_management_view.dart';
import '../screens/admin/admin_hubs_screen.dart';
import '../screens/admin/admin_reports_screen.dart';
import '../screens/admin/admin_feedback_screen.dart';
import '../screens/admin/admin_logs_screen.dart';
import 'tutor/tutor_ai_settings_view.dart';
import 'syllabus/syllabus_ai_settings_view.dart';


class AdminDashboard extends StatefulWidget {
  const AdminDashboard({super.key});

  @override
  State<AdminDashboard> createState() => _AdminDashboardState();
}

class _AdminDashboardState extends State<AdminDashboard> {
  int _selectedIndex = 0;

  late final List<Widget> _pages = [
    AdminOverviewView(
      onNavigateTab: (index) => setState(() => _selectedIndex = index),
    ),
    const ExamPrepDashboard(),
    const UsersManagementView(),
    const InstitutionsManagementView(),
    const FamiliesManagementView(),
    const MentorApplicationsView(),
    const OpportunitiesManagementView(),
    const ManageCarouselView(),
    const NotificationsManagementView(),
    const CreditsManagementView(),
    const AnnouncementsManagementView(),
    const AdminHubsScreen(),
    const AdminReportsScreen(),
    const AdminFeedbackScreen(),
    const AdminLogsScreen(),
    const TutorAISettingsView(),
    const SyllabusAISettingsView(),
  ];


  Future<void> _logout() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Logout'),
        content: const Text('Are you sure you want to logout?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(context, true),
            style: ElevatedButton.styleFrom(backgroundColor: Colors.deepPurple),
            child: const Text('Logout'),
          ),
        ],
      ),
    );

    if (confirmed == true) {
      await FirebaseAuth.instance.signOut();
      // Navigation is handled by StreamBuilder in main_admin.dart
    }
  }

  @override
  Widget build(BuildContext context) {
    final currentUser = FirebaseAuth.instance.currentUser;

    return Scaffold(
      body: Row(
        children: [
          LayoutBuilder(
            builder: (context, constraints) {
              return SingleChildScrollView(
                child: ConstrainedBox(
                  constraints: BoxConstraints(minHeight: constraints.maxHeight),
                  child: IntrinsicHeight(
                    child: NavigationRail(
                      selectedIndex: _selectedIndex,
                      onDestinationSelected: (int index) {
                        setState(() {
                          _selectedIndex = index;
                        });
                      },
                      labelType: NavigationRailLabelType.all,
                      backgroundColor: const Color(0xFF2C3E50),
                      selectedIconTheme: const IconThemeData(
                        color: Colors.white,
                      ),
                      unselectedIconTheme: const IconThemeData(
                        color: Colors.white70,
                      ),
                      selectedLabelTextStyle: const TextStyle(
                        color: Colors.white,
                      ),
                      unselectedLabelTextStyle: const TextStyle(
                        color: Colors.white70,
                      ),
                      leading: Padding(
                        padding: const EdgeInsets.symmetric(vertical: 16),
                        child: Column(
                          children: [
                            const Icon(
                              Icons.admin_panel_settings,
                              color: Colors.white,
                              size: 40,
                            ),
                            const SizedBox(height: 8),
                            const Text(
                              'Admin',
                              style: TextStyle(
                                color: Colors.white,
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                            const SizedBox(height: 4),
                            if (currentUser?.email != null)
                              Text(
                                currentUser!.email!.split('@')[0],
                                style: const TextStyle(
                                  color: Colors.white70,
                                  fontSize: 11,
                                ),
                                overflow: TextOverflow.ellipsis,
                              ),
                          ],
                        ),
                      ),
                      trailing: Padding(
                        padding: const EdgeInsets.only(bottom: 16),
                        child: IconButton(
                          icon: const Icon(Icons.logout, color: Colors.white70),
                          tooltip: 'Logout',
                          onPressed: _logout,
                        ),
                      ),
                      destinations: const [
                        NavigationRailDestination(
                          icon: Icon(Icons.dashboard),
                          label: Text('Overview'),
                        ),
                        NavigationRailDestination(
                          icon: Icon(Icons.library_books),
                          label: Text('Exam Prep'),
                        ),
                        NavigationRailDestination(
                          icon: Icon(Icons.people),
                          label: Text('Users'),
                        ),
                        NavigationRailDestination(
                          icon: Icon(Icons.apartment),
                          label: Text('Schools'),
                        ),
                        NavigationRailDestination(
                          icon: Icon(Icons.family_restroom),
                          label: Text('Families'),
                        ),
                        NavigationRailDestination(
                          icon: Icon(Icons.verified_user),
                          label: Text('Mentors'),
                        ),
                        NavigationRailDestination(
                          icon: Icon(Icons.school),
                          label: Text('Scholarships'),
                        ),
                        NavigationRailDestination(
                          icon: Icon(Icons.view_carousel),
                          label: Text('Carousel'),
                        ),
                        NavigationRailDestination(
                          icon: Icon(Icons.notifications_active),
                          label: Text('Notifications'),
                        ),
                        NavigationRailDestination(
                          icon: Icon(Icons.monetization_on),
                          label: Text('Credits'),
                        ),
                        NavigationRailDestination(
                          icon: Icon(Icons.campaign),
                          label: Text('Announcements'),
                        ),
                        NavigationRailDestination(
                          icon: Icon(Icons.group),
                          label: Text('Community'),
                        ),
                        NavigationRailDestination(
                          icon: Icon(Icons.report_problem),
                          label: Text('Moderation'),
                        ),
                        NavigationRailDestination(
                          icon: Icon(Icons.feedback),
                          label: Text('Feedback'),
                        ),
                        NavigationRailDestination(
                          icon: Icon(Icons.bug_report),
                          label: Text('Logs'),
                        ),
                        NavigationRailDestination(
                          icon: Icon(Icons.record_voice_over),
                          label: Text('Voice AI'),
                        ),
                        NavigationRailDestination(
                          icon: Icon(Icons.auto_stories),
                          label: Text('Syllabus AI'),
                        ),
                      ],
                    ),
                  ),
                ),
              );
            },
          ),
          const VerticalDivider(thickness: 1, width: 1),
          Expanded(child: _pages[_selectedIndex]),
        ],
      ),
    );
  }
}
