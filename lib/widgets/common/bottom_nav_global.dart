import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';

/// Unified Akeko+ 2.0 Bottom Navigation aligned with Web's Core Learning order:
/// 0: Home | 1: AI Tutor | 2: Study Plan | 3: Exam Prep | 4: More
///
/// Supports both `IndexedStack` switching (via `onTabSelected`) inside `MyHomePage`
/// and stack-safe navigation when embedded on pushed sub-pages (preventing infinite stacks).
class BottomNavGlobal extends StatelessWidget {
  final int currentIndex;
  final ValueChanged<int>? onTabSelected;

  const BottomNavGlobal({
    super.key,
    required this.currentIndex,
    this.onTabSelected,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    return Container(
      decoration: BoxDecoration(
        color: theme.colorScheme.surface,
        border: Border(
          top: BorderSide(color: theme.colorScheme.outlineVariant, width: 1),
        ),
      ),
      child: SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 6),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceAround,
            children: [
              _NavItem(
                icon: Icons.home_rounded,
                label: 'Home',
                isActive: currentIndex == 0,
                onTap: () => _handleTap(context, 0),
                theme: theme,
                isDark: isDark,
              ),
              _NavItem(
                icon: Icons.smart_toy_rounded,
                label: 'AI Tutor',
                isActive: currentIndex == 1,
                onTap: () => _handleTap(context, 1),
                theme: theme,
                isDark: isDark,
              ),
              _NavItem(
                icon: Icons.event_note_rounded,
                label: 'Planner',
                isActive: currentIndex == 2,
                onTap: () => _handleTap(context, 2),
                theme: theme,
                isDark: isDark,
              ),
              _NavItem(
                icon: Icons.quiz_rounded,
                label: 'Exams',
                isActive: currentIndex == 3,
                onTap: () => _handleTap(context, 3),
                theme: theme,
                isDark: isDark,
              ),
              _NavItem(
                icon: Icons.grid_view_rounded,
                label: 'More',
                isActive: currentIndex == 4,
                onTap: () => _handleTap(context, 4),
                theme: theme,
                isDark: isDark,
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _handleTap(BuildContext context, int index) {
    if (onTabSelected != null) {
      onTabSelected!(index);
      return;
    }
    if (index == currentIndex) return;
    switch (index) {
      case 0:
        Navigator.pushNamedAndRemoveUntil(
          context,
          AppRoutes.home,
          (route) => false,
        );
        break;
      case 1:
        Navigator.pushReplacementNamed(context, AppRoutes.aiTutorHome);
        break;
      case 2:
        Navigator.pushReplacementNamed(context, '/study-goals');
        break;
      case 3:
        Navigator.pushReplacementNamed(context, AppRoutes.examPrepIntro);
        break;
      case 4:
        Navigator.pushReplacementNamed(context, AppRoutes.moreHub);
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

  const _NavItem({
    required this.icon,
    required this.label,
    required this.isActive,
    required this.onTap,
    required this.theme,
    required this.isDark,
  });

  @override
  Widget build(BuildContext context) {
    final primaryColor = theme.colorScheme.primary;
    final inactiveColor = theme.colorScheme.onSurfaceVariant;
    final reduceMotion = MediaQuery.disableAnimationsOf(context);
    final animDuration = reduceMotion
        ? Duration.zero
        : const Duration(milliseconds: 160);

    return Semantics(
      button: true,
      selected: isActive,
      label: label,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: AnimatedContainer(
          duration: animDuration,
          constraints: const BoxConstraints(minWidth: 56, minHeight: 48),
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
          decoration: BoxDecoration(
            color: isActive
                ? primaryColor.withAlpha(isDark ? 42 : 22)
                : Colors.transparent,
            borderRadius: BorderRadius.circular(12),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                icon,
                size: 22,
                color: isActive ? primaryColor : inactiveColor,
              ),
              const SizedBox(height: 2),
              Text(
                label,
                style: TextStyle(
                  fontSize: 11.5,
                  fontWeight: isActive ? FontWeight.w700 : FontWeight.w500,
                  color: isActive ? primaryColor : inactiveColor,
                ),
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
