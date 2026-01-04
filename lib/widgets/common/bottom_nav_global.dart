import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';

class BottomNavGlobal extends StatelessWidget {
  final int currentIndex;

  const BottomNavGlobal({super.key, required this.currentIndex});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    return Container(
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF1A1A2E) : Colors.white,
        boxShadow: [
          BoxShadow(
            color: Colors.black.withAlpha(isDark ? 40 : 20),
            blurRadius: 20,
            offset: const Offset(0, -5),
          ),
        ],
      ),
      child: SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 6),
          child: Row(
            children: [
              Expanded(
                child: _NavItem(
                  icon: Icons.home_rounded,
                  label: 'Home',
                  isActive: currentIndex == 0,
                  onTap: () => _navigate(context, 0),
                  theme: theme,
                  isDark: isDark,
                ),
              ),
              Expanded(
                child: _NavItem(
                  icon: Icons.campaign_rounded,
                  label: 'Opport...',
                  isActive: currentIndex == 1,
                  onTap: () => _navigate(context, 1),
                  theme: theme,
                  isDark: isDark,
                ),
              ),
              Expanded(
                child: _NavItem(
                  icon: Icons.smart_toy_rounded,
                  label: 'AI Tutor',
                  isActive: currentIndex == 2,
                  onTap: () => _navigate(context, 2),
                  theme: theme,
                  isDark: isDark,
                  isCenter: true,
                ),
              ),
              Expanded(
                child: _NavItem(
                  icon: Icons.quiz_rounded,
                  label: 'Exam',
                  isActive: currentIndex == 3,
                  onTap: () => _navigate(context, 3),
                  theme: theme,
                  isDark: isDark,
                ),
              ),
              Expanded(
                child: _NavItem(
                  icon: Icons.forum_rounded,
                  label: 'Community',
                  isActive: currentIndex == 4,
                  onTap: () => _navigate(context, 4),
                  theme: theme,
                  isDark: isDark,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _navigate(BuildContext context, int index) {
    switch (index) {
      case 0:
        Navigator.pushNamed(context, AppRoutes.home);
        break;
      case 1:
        Navigator.pushNamed(context, AppRoutes.scholarshipList);
        break;
      case 2:
        Navigator.pushNamed(context, AppRoutes.aiTutorHome);
        break;
      case 3:
        Navigator.pushNamed(context, AppRoutes.examPrepIntro);
        break;
      case 4:
        Navigator.pushNamed(context, AppRoutes.community);
        break;
    }
  }
}

class _NavItem extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool isActive;
  final VoidCallback onTap;
  final ThemeData theme;
  final bool isDark;
  final bool isCenter;

  const _NavItem({
    required this.icon,
    required this.label,
    required this.isActive,
    required this.onTap,
    required this.theme,
    required this.isDark,
    this.isCenter = false,
  });

  @override
  Widget build(BuildContext context) {
    final primaryColor = theme.colorScheme.primary;
    final inactiveColor = isDark ? Colors.grey[500] : Colors.grey[400];

    if (isCenter) {
      // Center AI Tutor button with special styling - icon only
      return GestureDetector(
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            gradient: isActive
                ? LinearGradient(
                    colors: [primaryColor, primaryColor.withAlpha(200)],
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                  )
                : null,
            color: isActive ? null : (isDark ? const Color(0xFF2A2A40) : const Color(0xFFF0F0F5)),
            borderRadius: BorderRadius.circular(16),
            boxShadow: isActive
                ? [
                    BoxShadow(
                      color: primaryColor.withAlpha(80),
                      blurRadius: 12,
                      offset: const Offset(0, 4),
                    ),
                  ]
                : null,
          ),
          child: Icon(
            icon,
            size: 24,
            color: isActive ? Colors.white : inactiveColor,
          ),
        ),
      );
    }

    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        decoration: BoxDecoration(
          color: isActive 
              ? primaryColor.withAlpha(isDark ? 40 : 25) 
              : Colors.transparent,
          borderRadius: BorderRadius.circular(16),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              icon,
              size: 24,
              color: isActive ? primaryColor : inactiveColor,
            ),
            const SizedBox(height: 4),
            Text(
              label,
              style: TextStyle(
                fontSize: 10,
                fontWeight: isActive ? FontWeight.w600 : FontWeight.w500,
                color: isActive ? primaryColor : inactiveColor,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
