import 'package:flutter/material.dart';

class SectionHeader extends StatelessWidget {
  final String title;
  final IconData icon;
  final VoidCallback? onViewAll;
  final Color? iconColor;
  final Color? iconBgColor;
  final Widget? trailing; // Optional custom trailing widget (e.g. badge count)

  const SectionHeader({
    Key? key,
    required this.title,
    required this.icon,
    this.onViewAll,
    this.iconColor,
    this.iconBgColor,
    this.trailing,
  }) : super(key: key);

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final primary = theme.colorScheme.primary;

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12), // Slightly more vertical padding for design
      child: Row(
        children: [
          // Icon with background
          Container(
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(
              color: iconBgColor ?? primary.withAlpha(25),
              borderRadius: BorderRadius.circular(10),
            ),
            child: Icon(
              icon,
              color: iconColor ?? primary,
              size: 20,
            ),
          ),
          const SizedBox(width: 12),
          
          // Title
          Text(
            title,
            style: TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.bold,
              color: isDark ? Colors.white : Colors.black87,
            ),
          ),
          
          if (trailing != null) ...[
             const SizedBox(width: 8),
             trailing!,
          ],

          const SizedBox(width: 12),
          
          // Vanishing Horizontal Line
          Expanded(
            child: Container(
              height: 1.5, // Subtle thickness
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  colors: [
                     (isDark ? Colors.white : Colors.black).withOpacity(0.08),
                     Colors.transparent,
                  ],
                ),
              ),
            ),
          ),
          
          // View All Link
          if (onViewAll != null) ...[
            const SizedBox(width: 8),
            GestureDetector(
              onTap: onViewAll,
              child: Row(
                children: [
                  Text(
                    'View All',
                    style: TextStyle(
                      color: primary,
                      fontWeight: FontWeight.w600,
                      fontSize: 12,
                    ),
                  ),
                  const SizedBox(width: 4),
                  Icon(Icons.arrow_forward_ios, size: 10, color: primary),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}
