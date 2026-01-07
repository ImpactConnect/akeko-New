import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';

class QuickActionsGrid extends StatelessWidget {
  const QuickActionsGrid({super.key});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(8),
                  decoration: BoxDecoration(
                    color: theme.colorScheme.primary.withAlpha(25),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Icon(
                    Icons.flash_on,
                    color: theme.colorScheme.primary,
                    size: 20,
                  ),
                ),
                const SizedBox(width: 10),
                const Text(
                  'Quick Actions',
                  style: TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          // Single horizontal scrollable row
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Row(
              children: [
                _QuickActionCard(
                  icon: Icons.auto_awesome,
                  label: 'Smart Study',
                  subtitle: 'Your study plan',
                  gradient: const [Color(0xFF059669), Color(0xFF10B981)],
                  onTap: () => Navigator.pushNamed(context, AppRoutes.smartLearningHome),
                  isDark: isDark,
                ),
                const SizedBox(width: 12),
                _QuickActionCard(
                  icon: Icons.people_alt_rounded,
                  label: 'Find Mentor',
                  subtitle: 'Connect experts',
                  gradient: const [Color(0xFF6B46C1), Color(0xFF9333EA)],
                  onTap: () => Navigator.pushNamed(context, '/mentor/list'),
                  isDark: isDark,
                ),
                const SizedBox(width: 12),
                _QuickActionCard(
                  icon: Icons.description_rounded,
                  label: 'AI Resume',
                  subtitle: 'Build your CV',
                  gradient: const [Color(0xFFDC2626), Color(0xFFF97316)],
                  onTap: () => Navigator.pushNamed(context, '/resume/builder'),
                  isDark: isDark,
                ),
                const SizedBox(width: 12),
                _QuickActionCard(
                  icon: Icons.work_rounded,
                  label: 'Career AI',
                  subtitle: 'Get guidance',
                  gradient: const [Color(0xFF7C3AED), Color(0xFFEC4899)],
                  onTap: () => Navigator.pushNamed(context, '/assessment/intro'),
                  isDark: isDark,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _QuickActionCard extends StatelessWidget {
  final IconData icon;
  final String label;
  final String subtitle;
  final List<Color> gradient;
  final VoidCallback onTap;
  final bool isDark;

  const _QuickActionCard({
    required this.icon,
    required this.label,
    required this.subtitle,
    required this.gradient,
    required this.onTap,
    required this.isDark,
  });

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(16),
        child: Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(16),
            gradient: LinearGradient(
              colors: [
                gradient[0].withAlpha(isDark ? 40 : 25),
                gradient[1].withAlpha(isDark ? 30 : 15),
              ],
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
            ),
            border: Border.all(
              color: gradient[0].withAlpha(isDark ? 60 : 40),
              width: 1,
            ),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    colors: gradient,
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                  ),
                  borderRadius: BorderRadius.circular(12),
                  boxShadow: [
                    BoxShadow(
                      color: gradient[0].withAlpha(60),
                      blurRadius: 8,
                      offset: const Offset(0, 3),
                    ),
                  ],
                ),
                child: Icon(
                  icon,
                  size: 24,
                  color: Colors.white,
                ),
              ),
              const SizedBox(height: 10),
              Text(
                label,
                style: TextStyle(
                  color: isDark ? Colors.white : Colors.grey[800],
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                ),
                textAlign: TextAlign.center,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
              const SizedBox(height: 2),
              Text(
                subtitle,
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
