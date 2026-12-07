import 'package:flutter/material.dart';
import '../../widgets/home/profile_incomplete_banner.dart';
import '../../widgets/home/email_verification_banner.dart';
import '../../widgets/home/welcome_header.dart';
import '../../widgets/home/featured_carousel.dart';
import '../../widgets/home/mentorship_sessions_widget.dart';
import '../../widgets/home/weakness_areas_widget.dart';
import '../../widgets/home/quick_actions_grid.dart';
import '../../widgets/home/opportunities_section.dart';
import '../../widgets/home/study_goals_summary_widget.dart';
import '../../widgets/home/study_heatmap_widget.dart';
import '../../widgets/home/section_header.dart';
import '../../widgets/dashboard/my_hubs_widget.dart';
import '../../services/smart_learning_service.dart';
import '../../widgets/auth/complete_registration_dialog.dart';
import 'package:firebase_auth/firebase_auth.dart';

class HomePageBody extends StatefulWidget {
  const HomePageBody({super.key});

  @override
  State<HomePageBody> createState() => _HomePageBodyState();
}

class _HomePageBodyState extends State<HomePageBody> {
  Map<DateTime, int> _heatmapData = {};
  bool _heatmapLoading = true;

  @override
  void initState() {
    super.initState();
    _loadHeatmapData();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) CompleteRegistrationDialog.checkAndShow(context);
    });
  }

  Future<void> _loadHeatmapData() async {
    final uid = FirebaseAuth.instance.currentUser?.uid ?? '';
    if (uid.isEmpty) {
      if (mounted) setState(() => _heatmapLoading = false);
      return;
    }
    try {
      final data = await SmartLearningService().getStudyActivityHistory(uid);
      if (mounted) {
        setState(() {
          _heatmapData = data;
          _heatmapLoading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _heatmapLoading = false);
    }
  }

  Future<void> _refresh() async {
    setState(() => _heatmapLoading = true);
    await _loadHeatmapData();
    await Future.delayed(const Duration(milliseconds: 300));
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    return Container(
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: isDark
              ? [const Color(0xFF0D0D15), const Color(0xFF1A1A2E)]
              : [const Color(0xFFF8F9FC), const Color(0xFFFFFFFF)],
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
        ),
      ),
      child: RefreshIndicator(
        onRefresh: _refresh,
        color: theme.colorScheme.primary,
        child: ListView(
          padding: EdgeInsets.zero,
          physics: const BouncingScrollPhysics(
            parent: AlwaysScrollableScrollPhysics(),
          ),
          children: [
            // Alert banners (conditional)
            ProfileIncompleteBanner(),
            EmailVerificationBanner(),

            SizedBox(height: 8),

            // Welcome greeting
            WelcomeHeader(),

            SizedBox(height: 16),

            // Featured content carousel
            FeaturedCarousel(),

            SizedBox(height: 16),

            // Study Goals Summary with upcoming tasks
            StudyGoalsSummaryWidget(),

            // Quick actions grid (4 items, 2x2)
            QuickActionsGrid(),

            SizedBox(height: 16),

            // Study Consistency Heatmap (cached data, no FutureBuilder)
            Column(
              children: [
                SectionHeader(
                  title: 'Study Consistency',
                  icon: Icons.local_fire_department_rounded,
                  iconColor: Colors.orange,
                  iconBgColor: Colors.orange.withOpacity(0.1),
                ),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  child: _heatmapLoading
                      ? const SizedBox(
                          height: 100,
                          child: Center(child: CircularProgressIndicator()),
                        )
                      : StudyHeatmapWidget(
                          activityData: _heatmapData,
                          title: 'Study Consistency',
                        ),
                ),
              ],
            ),

            SizedBox(height: 16),

            // Upcoming mentorship sessions (hidden when empty)
            MentorshipSessionsWidget(),

            // Weakness areas to improve (hidden when empty)
            WeaknessAreasWidget(),

            SizedBox(height: 16),

            // My Hubs
            MyHubsWidget(),

            SizedBox(height: 16),

            // Opportunities section
            OpportunitiesSection(),

            SizedBox(height: 24),
          ],
        ),
      ),
    );
  }
}
