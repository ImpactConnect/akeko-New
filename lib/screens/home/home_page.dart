import 'package:flutter/material.dart';
import '../../widgets/home/profile_incomplete_banner.dart';
import '../../widgets/home/email_verification_banner.dart';
import '../../widgets/home/welcome_header.dart';
import '../../widgets/home/featured_carousel.dart';
import '../../widgets/home/mentorship_sessions_widget.dart';
import '../../widgets/home/weakness_areas_widget.dart';
import '../../widgets/home/quick_actions_grid.dart';
import '../../widgets/home/opportunities_section.dart';
import '../../widgets/home/trending_community.dart';
import '../../widgets/home/mentor_spotlight.dart';
import '../../widgets/home/learning_goals_widget.dart';
import '../../widgets/home/study_goals_summary_widget.dart';
import '../../widgets/home/study_heatmap_widget.dart';
import '../../widgets/home/section_header.dart';
import '../../services/smart_learning_service.dart';
import 'package:firebase_auth/firebase_auth.dart';

class HomePageBody extends StatefulWidget {
  const HomePageBody({super.key});

  @override
  State<HomePageBody> createState() => _HomePageBodyState();
}

class _HomePageBodyState extends State<HomePageBody> {
  Future<void> _refresh() async {
    setState(() {});
    await Future.delayed(const Duration(milliseconds: 500));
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
          physics: const BouncingScrollPhysics(parent: AlwaysScrollableScrollPhysics()),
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
            
            // Learning Goals / Smart Study Plan widget
            // Moved up as requested for better visibility
            LearningGoalsWidget(),
            
            SizedBox(height: 16),
            
            // Study Goals Summary with upcoming tasks
            StudyGoalsSummaryWidget(),

            // Quick actions grid (4 items, 2x2)
            QuickActionsGrid(),
            
            SizedBox(height: 16),
            
            // Study Consistency Heatmap
            FutureBuilder<Map<DateTime, int>>(
              future: SmartLearningService().getStudyActivityHistory(
                FirebaseAuth.instance.currentUser?.uid ?? '',
              ),
              builder: (context, snapshot) {
                // Always show the heatmap, even if empty (all gray)
                final activityData = snapshot.data ?? {};
                return Column(
                  children: [
                    SectionHeader(
                      title: 'Study Consistency',
                      icon: Icons.local_fire_department_rounded,
                      iconColor: Colors.orange,
                      iconBgColor: Colors.orange.withOpacity(0.1),
                    ),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 16),
                      child: StudyHeatmapWidget(
                        activityData: activityData,
                        title: 'Study Consistency', // Title is ignored now by widget logic but kept for param
                      ),
                    ),
                  ],
                );
              },
            ),
            
            SizedBox(height: 16),
            
            // Upcoming mentorship sessions (hidden when empty)
            MentorshipSessionsWidget(),
            
            // Weakness areas to improve (hidden when empty)
            WeaknessAreasWidget(),

            // Mentor spotlight
            MentorSpotlight(),
            
            // Opportunities section
            OpportunitiesSection(),
            
            SizedBox(height: 24),
          ],
        ),
      ),
    );
  }
}
