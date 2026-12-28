import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';
import '../../services/community_service.dart';
import '../exam_prep/exam_hub_extensions_screen.dart';

/// Organized "More" Workspace Hub matching Web App's sidebar sections:
/// Core Learning Extras · Career & Growth · Community & Mentorship · Account & Oversight.
class MoreHubScreen extends StatelessWidget {
  const MoreHubScreen({super.key});

  Future<void> _promptJoinStudyGroup(BuildContext context) async {
    final codeCtrl = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Join Study Group by Code'),
        content: TextField(
          controller: codeCtrl,
          textCapitalization: TextCapitalization.characters,
          decoration: const InputDecoration(
            labelText: 'Group or Sponsor Code',
            border: OutlineInputBorder(),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Join'),
          ),
        ],
      ),
    );
    if (ok == true && codeCtrl.text.trim().isNotEmpty) {
      try {
        final res = await CommunityService().joinStudyGroupByCode(codeCtrl.text.trim());
        if (!context.mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Joined ${res['hubName'] ?? 'Study Group'}!'),
          ),
        );
        Navigator.pushNamed(context, AppRoutes.community);
      } catch (e) {
        if (!context.mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not join group: $e')),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;

    return Scaffold(
      appBar: AppBar(title: const Text('Explore Akeko+')),
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 760),
          child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
            children: [
              _sectionTitle(theme, 'Core Learning Extensions'),
              _cardGroup(colors, [
                _tile(
                  colors,
                  Icons.account_tree_outlined,
                  'Curriculum Syllabus Path',
                  'Structured term roadmaps, quizzes & flashcards',
                  () => Navigator.pushNamed(context, AppRoutes.syllabusHome),
                ),
                _tile(
                  colors,
                  Icons.sports_esports_outlined,
                  'Study Arcade & Leagues',
                  'XP blitz challenges, weekly leagues & honor roll',
                  () => Navigator.pushNamed(context, AppRoutes.studyArcade),
                ),
                _tile(
                  colors,
                  Icons.assignment_turned_in_outlined,
                  'Assigned Exams, Challenges & Mistake Vault',
                  'School/parent tests, peer codes & weak topics',
                  () => Navigator.push(
                    context,
                    MaterialPageRoute(builder: (_) => const ExamHubExtensionsScreen()),
                  ),
                ),
              ]),
              const SizedBox(height: 16),
              _sectionTitle(theme, 'Career & Growth'),
              _cardGroup(colors, [
                _tile(
                  colors,
                  Icons.work_outline_rounded,
                  'AI Career Advisor',
                  'Career assessment, shortlist & personalized roadmap',
                  () => Navigator.pushNamed(context, AppRoutes.careerAssessmentIntro),
                ),
                _tile(
                  colors,
                  Icons.description_outlined,
                  'Resume Studio V2',
                  'AI CV builder, JD tailoring, positioning kit & ATS PDF',
                  () => Navigator.pushNamed(context, AppRoutes.resumeStudioV2),
                ),
                _tile(
                  colors,
                  Icons.record_voice_over_outlined,
                  'AI Mock Interview Coach',
                  'Practice panels with 0–100 rubric coaching',
                  () => Navigator.pushNamed(context, AppRoutes.mockInterview),
                ),
                _tile(
                  colors,
                  Icons.calculate_outlined,
                  'CGPA Calculator & Tracker',
                  '5.0 and 4.0 scale semester tracker',
                  () => Navigator.pushNamed(context, AppRoutes.cgpaTracker),
                ),
                _tile(
                  colors,
                  Icons.checklist_rounded,
                  'Applications Tracker',
                  'Track scholarship, fellowship & job deadlines',
                  () => Navigator.pushNamed(context, AppRoutes.applicationsTracker),
                ),
                _tile(
                  colors,
                  Icons.campaign_outlined,
                  'Scholarships & Opportunities',
                  'Curated local and global funding opportunities',
                  () => Navigator.pushNamed(context, AppRoutes.scholarshipList),
                ),
              ]),
              const SizedBox(height: 16),
              _sectionTitle(theme, 'Community & Mentorship'),
              _cardGroup(colors, [
                _tile(
                  colors,
                  Icons.groups_outlined,
                  'Study Groups & Community',
                  'Peer Q&A, AI doubt verification & group hubs',
                  () => Navigator.pushNamed(context, AppRoutes.community),
                ),
                _tile(
                  colors,
                  Icons.vpn_key_outlined,
                  'Join Study Group by Code',
                  'Enter an invite code or sponsor cohort code',
                  () => _promptJoinStudyGroup(context),
                ),
                _tile(
                  colors,
                  Icons.people_alt_outlined,
                  'Verified Mentors',
                  'Book 1-on-1 audio sessions & career coaching',
                  () => Navigator.pushNamed(context, AppRoutes.mentorList),
                ),
              ]),
              const SizedBox(height: 16),
              _sectionTitle(theme, 'Wallet, Family & Account'),
              _cardGroup(colors, [
                _tile(
                  colors,
                  Icons.bolt_rounded,
                  'Credits, Subscriptions & Quotas',
                  'View balance, daily diagram caps & upgrade plans',
                  () => Navigator.pushNamed(context, AppRoutes.aiCreditPurchase),
                ),
                _tile(
                  colors,
                  Icons.family_restroom_outlined,
                  'Parent, School & Sponsor Portal',
                  'Family invite codes, guardrails & credit transfers',
                  () => Navigator.pushNamed(context, AppRoutes.parentPortal),
                ),
                _tile(
                  colors,
                  Icons.settings_outlined,
                  'Settings, Theme & NDPR Privacy',
                  'Appearance, notifications & account controls',
                  () => Navigator.pushNamed(context, AppRoutes.settings),
                ),
              ]),
            ],
          ),
        ),
      ),
    );
  }

  Widget _sectionTitle(ThemeData theme, String text) {
    return Padding(
      padding: const EdgeInsets.only(left: 4, bottom: 8),
      child: Text(
        text,
        style: theme.textTheme.labelLarge?.copyWith(
          color: theme.colorScheme.onSurfaceVariant,
        ),
      ),
    );
  }

  Widget _cardGroup(ColorScheme colors, List<Widget> children) {
    return Container(
      decoration: BoxDecoration(
        color: colors.surface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: colors.outlineVariant),
      ),
      child: Column(
        children: [
          for (int i = 0; i < children.length; i++) ...[
            children[i],
            if (i < children.length - 1)
              Divider(height: 1, indent: 56, color: colors.outlineVariant),
          ],
        ],
      ),
    );
  }

  Widget _tile(
    ColorScheme colors,
    IconData icon,
    String title,
    String subtitle,
    VoidCallback onTap,
  ) {
    return ListTile(
      leading: Container(
        width: 36,
        height: 36,
        decoration: BoxDecoration(
          color: colors.primary.withValues(alpha: 0.1),
          borderRadius: BorderRadius.circular(10),
        ),
        child: Icon(icon, size: 19, color: colors.primary),
      ),
      title: Text(title, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14)),
      subtitle: Text(subtitle, style: const TextStyle(fontSize: 12)),
      trailing: Icon(Icons.chevron_right_rounded, color: colors.onSurfaceVariant),
      onTap: onTap,
    );
  }
}
