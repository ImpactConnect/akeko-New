import 'package:flutter/material.dart';

/// Unified Akeko+ semantic colour tokens, spacing, and radius constants.
/// Every foreground/background pair meets WCAG 2.2 AA (>= 4.5:1 body, >= 3:1 large/UI).
class AppColors {
  // Primary Cobalt Ink — aligned with Akeko+ 2.0 Web (#0966A6)
  static const Color primaryBlue = Color(0xFF0966A6);
  static const Color primaryLightBlue = Color(0xFFE6F1FA);
  static const Color primaryDarkBlue = Color(0xFF075286);

  // Dark Mode Accent & Text Contrast
  static const Color accentBlue = Color(0xFF58B4FF); // 7.74:1 on darkSurface
  static const Color darkAccentOnFill = Color(0xFF07111E); // 8.47:1 on accentBlue
  static const Color highlightTeal = Color(0xFF0F766E); // 5.47:1 on white
  static const Color highlightTealDark = Color(0xFF34D399); // 9.01:1 on darkSurface

  // Status Semantics (cool, accessible)
  static const Color successGreen = highlightTeal;
  static const Color warningYellow = Color(0xFF0369A1); // Cool info-alert steel blue (5.92:1)
  static const Color errorRed = Color(0xFFB91C1C); // 6.47:1 on white
  static const Color errorRedDark = Color(0xFFFCA5A5); // 9.12:1 on darkSurface

  // Light Mode Surfaces & Text
  static const Color white = Color(0xFFFFFFFF);
  static const Color lightCanvas = Color(0xFFF7F9FC);
  static const Color lightSurfaceAlt = Color(0xFFEDF2F7);
  static const Color lightGray = Color(0xFFEDF2F7);
  static const Color borderLight = Color(0xFFCBD5E1);
  static const Color controlBorderLight = Color(0xFF64748B); // 4.76:1 UI contrast
  static const Color gray = Color(0xFF475569); // 7.18:1 on lightCanvas, 6.73:1 on lightSurfaceAlt
  static const Color darkGray = Color(0xFF0B1524);
  static const Color black = Color(0xFF0B1524);

  // Cool Dark Mode Surfaces (raised surfaces progressively lighter than base)
  static const Color darkGradientTop = Color(0xFF09101A); // Base canvas
  static const Color darkGradientBottom = Color(0xFF09101A);
  static const Color darkSurface = Color(0xFF111B29); // Cards / bars
  static const Color darkCardBg = Color(0xFF111B29);
  static const Color darkElevatedBg = Color(0xFF182538); // Elevated / nested wells
  static const Color darkDialogBg = Color(0xFF182538);
  static const Color darkText = Color(0xFFEEF2F7); // 15.40:1 on darkCardBg
  static const Color darkTextMuted = Color(0xFF9FB0C7); // 7.84:1 on darkCardBg
  static const Color darkBorder = Color(0xFF334155);

  // Light Mode Flat Canvas Aliases
  static const Color lightGradientTop = Color(0xFFF7F9FC);
  static const Color lightGradientBottom = Color(0xFFF7F9FC);
}

class AppSpacing {
  static const double s4 = 4;
  static const double s8 = 8;
  static const double s12 = 12;
  static const double s16 = 16;
  static const double s24 = 24;
  static const double s32 = 32;
  static const double s48 = 48;
}

class AppRadius {
  static const double sm = 8;
  static const double md = 12;
  static const double lg = 20;
}
