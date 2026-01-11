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
          children: const [
            // Alert banners (conditional)
            ProfileIncompleteBanner(),
            EmailVerificationBanner(),

            SizedBox(height: 8),
            
            // Welcome greeting
            WelcomeHeader(),
            
            SizedBox(height: 16),
            
            // Featured content carousel
            FeaturedCarousel(),
            
            SizedBox(height: 20),

            // Quick actions grid (4 items, 2x2)
            QuickActionsGrid(),
            
            SizedBox(height: 8),
            
            // Learning Goals / Smart Study Plan widget
            LearningGoalsWidget(),
            
            SizedBox(height: 8),
            
            // Upcoming mentorship sessions (hidden when empty)
            MentorshipSessionsWidget(),
            
            // Weakness areas to improve (hidden when empty)
            WeaknessAreasWidget(),

            // Opportunities section
            OpportunitiesSection(),
            
            // Mentor spotlight
            MentorSpotlight(),
            
            // Trending community
            TrendingCommunity(),
            
            SizedBox(height: 24),
          ],
        ),
      ),
    );
  }
}
