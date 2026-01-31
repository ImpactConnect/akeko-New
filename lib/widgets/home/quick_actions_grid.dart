import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';
import 'section_header.dart'; // Import SectionHeader

class QuickActionsGrid extends StatelessWidget {
  const QuickActionsGrid({super.key});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    
    final actions = [
      _ActionItem(
        icon: Icons.auto_awesome,
        label: 'Smart Study\nPlanner',
        subtitle: 'Your plan',
        gradient: const [Color(0xFF059669), Color(0xFF10B981)],
        onTap: () => Navigator.pushNamed(context, '/study-goals'),
      ),
      _ActionItem(
        icon: Icons.people_alt_rounded,
        label: 'Find Mentor',
        subtitle: 'Connect',
        gradient: const [Color(0xFF6B46C1), Color(0xFF9333EA)],
        onTap: () => Navigator.pushNamed(context, '/mentor/list'),
      ),
      _ActionItem(
        icon: Icons.upload_file_rounded, // or assignment
        label: 'Homework\nAssistant',
        subtitle: 'Helpers',
        gradient: const [Color(0xFF2563EB), Color(0xFF3B82F6)], // Blue
        onTap: () => Navigator.pushNamed(context, AppRoutes.aiTutorNoteIntro),
      ),
      _ActionItem(
        icon: Icons.description_rounded,
        label: 'AI Resume\nBuilder',
        subtitle: 'Build CV',
        gradient: const [Color(0xFFDC2626), Color(0xFFF97316)],
        onTap: () => Navigator.pushNamed(context, '/resume/builder'),
      ),
      _ActionItem(
        icon: Icons.work_rounded,
        label: 'AI Career\nAdvisor',
        subtitle: 'Guidance',
        gradient: const [Color(0xFF7C3AED), Color(0xFFEC4899)],
        onTap: () => Navigator.pushNamed(context, '/assessment/intro'),
      ),
      // 6th item filler or maybe 'Forums'?
      _ActionItem(
        icon: Icons.groups_rounded,
        label: 'Communities\n ',
        subtitle: 'Join',
        gradient: const [Color(0xFFD97706), Color(0xFFF59E0B)],
        onTap: () => Navigator.pushNamed(context, AppRoutes.community),
      ),
    ];

    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const SectionHeader(
            title: 'Quick Actions',
            icon: Icons.flash_on,
            iconColor: Color(0xFFF59E0B), // Custom color to match flash
            iconBgColor: Color(0x2FF59E0B), 
          ),
          
          GridView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            padding: const EdgeInsets.symmetric(horizontal: 16),
            gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: 3,
              mainAxisSpacing: 8, // Reduced from 12
              crossAxisSpacing: 8,
              childAspectRatio: 1.1, // Shorter buttons
            ),
            itemCount: actions.length,
            itemBuilder: (context, index) {
              return _QuickActionCard(
                item: actions[index],
                isDark: isDark,
              );
            },
          ),
        ],
      ),
    );
  }
}

class _ActionItem {
  final IconData icon;
  final String label;
  final String subtitle;
  final List<Color> gradient;
  final VoidCallback onTap;

  _ActionItem({
    required this.icon,
    required this.label,
    required this.subtitle,
    required this.gradient,
    required this.onTap,
  });
}

class _QuickActionCard extends StatelessWidget {
  final _ActionItem item;
  final bool isDark;

  const _QuickActionCard({
    required this.item,
    required this.isDark,
  });

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: item.onTap,
        borderRadius: BorderRadius.circular(12), // Slightly smaller radius
        child: Container(
          padding: const EdgeInsets.all(4), // Reduced from 8
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(12),
            gradient: LinearGradient(
              colors: [
                item.gradient[0].withAlpha(isDark ? 40 : 25),
                item.gradient[1].withAlpha(isDark ? 30 : 15),
              ],
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
            ),
            border: Border.all(
              color: item.gradient[0].withAlpha(isDark ? 60 : 40),
              width: 1,
            ),
          ),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    colors: item.gradient,
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                  ),
                  borderRadius: BorderRadius.circular(10),
                  boxShadow: [
                    BoxShadow(
                      color: item.gradient[0].withAlpha(60),
                      blurRadius: 6,
                      offset: const Offset(0, 3),
                    ),
                  ],
                ),
                child: Icon(
                  item.icon,
                  size: 20,
                  color: Colors.white,
                ),
              ),
              const SizedBox(height: 8),
              Text(
                item.label,
                style: TextStyle(
                  color: isDark ? Colors.white : Colors.grey[800],
                  fontSize: 11, // Smaller font for grid
                  fontWeight: FontWeight.w600,
                  height: 1.1,
                ),
                textAlign: TextAlign.center,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
              ),
              const SizedBox(height: 2),
              Text(
                item.subtitle,
                style: TextStyle(
                  color: isDark ? Colors.grey[400] : Colors.grey[600],
                  fontSize: 9,
                ),
                textAlign: TextAlign.center,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
