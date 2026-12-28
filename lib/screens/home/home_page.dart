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

    return ColoredBox(
      color: theme.scaffoldBackgroundColor,
      child: RefreshIndicator(
        onRefresh: _refresh,
        color: theme.colorScheme.primary,
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 780),
            child: ListView(
              padding: EdgeInsets.zero,
              physics: const BouncingScrollPhysics(
                parent: AlwaysScrollableScrollPhysics(),
              ),
              children: [
                // Alert banners (conditional)
                ProfileIncompleteBanner(),
                EmailVerificationBanner(),

                const SizedBox(height: 8),

                // Welcome greeting + Integrated AI Progress Coach remark
                const WelcomeHeader(),

                const SizedBox(height: 12),

                // Study Goals Summary with upcoming tasks
                StudyGoalsSummaryWidget(),

                // Responsive Quick Tools Grid
                const QuickActionsGrid(),

                const SizedBox(height: 16),

                // Study Consistency Heatmap
                Column(
                  children: [
                    SectionHeader(
                      title: 'Study Consistency',
                      icon: Icons.local_fire_department_rounded,
                      iconColor: theme.colorScheme.primary,
                      iconBgColor: theme.colorScheme.primary.withAlpha(24),
                    ),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 16),
                      child: _heatmapLoading
                          ? Container(
                              height: 100,
                              decoration: BoxDecoration(
                                color: theme.colorScheme.surfaceContainerHighest,
                                borderRadius: BorderRadius.circular(14),
                              ),
                            )
                          : StudyHeatmapWidget(
                              activityData: _heatmapData,
                              title: 'Study Consistency',
                            ),
                    ),
                  ],
                ),

                const SizedBox(height: 16),

                // Upcoming mentorship sessions (hidden when empty)
                MentorshipSessionsWidget(),

                // Weakness areas to improve (hidden when empty)
                WeaknessAreasWidget(),

                const SizedBox(height: 16),

                // My Study Groups / Hubs
                MyHubsWidget(),

                const SizedBox(height: 16),

                // Featured content carousel
                FeaturedCarousel(),

                const SizedBox(height: 16),

                // Opportunities section
                OpportunitiesSection(),

                const SizedBox(height: 24),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
