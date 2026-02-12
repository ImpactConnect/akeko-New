import 'package:flutter/material.dart';
import 'app_colors.dart';

/// Dark mode decoration helpers for consistent dark theme styling
class DarkModeDecorations {
  /// Returns the main page gradient decoration based on theme brightness
  static BoxDecoration backgroundGradient(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return BoxDecoration(
      gradient: LinearGradient(
        colors: isDark
            ? [AppColors.darkGradientTop, AppColors.darkGradientBottom]
            : [AppColors.lightGradientTop, AppColors.lightGradientBottom],
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
      ),
    );
  }

  /// Card decoration for dark mode with subtle gradient
  static BoxDecoration cardDecoration(
    BuildContext context, {
    double radius = 16,
  }) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return BoxDecoration(
      color: isDark ? AppColors.darkCardBg : Colors.white,
      borderRadius: BorderRadius.circular(radius),
      border: isDark
          ? Border.all(color: Colors.white.withValues(alpha: 0.08), width: 1)
          : null,
      boxShadow: isDark
          ? [
              BoxShadow(
                color: Colors.black.withValues(alpha: 0.3),
                blurRadius: 8,
                offset: const Offset(0, 4),
              ),
            ]
          : [
              BoxShadow(
                color: Colors.black.withValues(alpha: 0.08),
                blurRadius: 8,
                offset: const Offset(0, 2),
              ),
            ],
    );
  }

  /// Elevated surface decoration (for dialogs, bottom sheets)
  static BoxDecoration surfaceDecoration(
    BuildContext context, {
    double radius = 20,
  }) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return BoxDecoration(
      color: isDark ? AppColors.darkDialogBg : Colors.white,
      borderRadius: BorderRadius.circular(radius),
      border: isDark
          ? Border.all(color: Colors.white.withValues(alpha: 0.1), width: 1)
          : null,
      boxShadow: [
        BoxShadow(
          color: isDark
              ? Colors.black.withValues(alpha: 0.5)
              : Colors.black.withValues(alpha: 0.1),
          blurRadius: 20,
          offset: const Offset(0, 8),
        ),
      ],
    );
  }

  /// Input field decoration for dark mode
  static BoxDecoration inputDecoration(
    BuildContext context, {
    double radius = 12,
  }) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return BoxDecoration(
      color: isDark ? AppColors.darkElevatedBg : const Color(0xFFF7F7F7),
      borderRadius: BorderRadius.circular(radius),
      border: Border.all(
        color: isDark
            ? Colors.white.withValues(alpha: 0.1)
            : const Color(0xFFE0E0E0),
      ),
    );
  }

  /// Get action button background for dark mode
  static Color actionButtonBg(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return isDark ? AppColors.darkElevatedBg : Colors.grey.shade100;
  }

  /// Get subtle divider color
  static Color dividerColor(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return isDark ? Colors.white.withValues(alpha: 0.1) : Colors.grey.shade200;
  }
}
