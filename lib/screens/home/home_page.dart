import 'package:flutter/material.dart';
import '../../widgets/home/profile_incomplete_banner.dart';
import '../../widgets/home/email_verification_banner.dart';
import '../../widgets/home/welcome_header.dart';
import '../../widgets/home/featured_carousel.dart';
import '../../widgets/home/mentorship_sessions_widget.dart';
import '../../widgets/home/quick_actions_grid.dart';
import '../../widgets/home/opportunities_section.dart';
import '../../widgets/home/trending_community.dart';
import '../../widgets/home/mentor_spotlight.dart';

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
    return RefreshIndicator(
      onRefresh: _refresh,
      child: ListView(
        padding: EdgeInsets.zero,
        children: const [
          // Alert banners
          ProfileIncompleteBanner(),
          EmailVerificationBanner(),
          
          // New home screen widgets
          WelcomeHeader(),
          SizedBox(height: 8),
          FeaturedCarousel(),
          SizedBox(height: 8),
          
          // Mentorship Sessions shortcut
          MentorshipSessionsWidget(),
          SizedBox(height: 8),
          
          QuickActionsGrid(),
          OpportunitiesSection(),
          MentorSpotlight(),
          TrendingCommunity(),
          SizedBox(height: 20),
        ],
      ),
    );
  }
}
