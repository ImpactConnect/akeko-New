import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../theme/app_colors.dart';

/// Singleton light/dark theme mode controller persisted for the Admin Portal.
class AdminThemeController extends ValueNotifier<ThemeMode> {
  AdminThemeController._() : super(ThemeMode.light);
  static final AdminThemeController instance = AdminThemeController._();

  static const _prefKey = 'akeko_admin_theme_mode';

  Future<void> load() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final saved = prefs.getString(_prefKey);
      if (saved == 'dark') {
        value = ThemeMode.dark;
      } else {
        value = ThemeMode.light;
      }
    } catch (_) {}
  }

  Future<void> toggle() async {
    final next = value == ThemeMode.dark ? ThemeMode.light : ThemeMode.dark;
    value = next;
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_prefKey, next == ThemeMode.dark ? 'dark' : 'light');
    } catch (_) {}
  }
}

/// Architectural desktop design system for the Akeko+ Admin Console.
/// Aligns with the Unvibe Cool Slate + Cobalt WCAG 2.2 AA tokens and bundled
/// Newsreader / IBM Plex Sans / IBM Plex Mono fonts.
class AdminTheme {
  static const String headingFont = 'Newsreader';
  static const String bodyFont = 'IBMPlexSans';
  static const String monoFont = 'IBMPlexMono';

  // Semantic light & dark surfaces (Cool Slate + Cobalt WCAG 2.2 AA)
  static const Color lightCanvas = Color(0xFFF7F9FC);
  static const Color lightSurface = Color(0xFFFFFFFF);
  static const Color lightSurfaceAlt = Color(0xFFEDF2F7);
  static const Color lightBorder = Color(0xFFD8E0EB);
  static const Color lightText = Color(0xFF0B1524);
  static const Color lightTextMuted = Color(0xFF475569);

  static const Color darkCanvas = Color(0xFF09101A);
  static const Color darkSurface = Color(0xFF111B29);
  static const Color darkSurfaceAlt = Color(0xFF182538);
  static const Color darkBorder = Color(0xFF233349);
  static const Color darkText = Color(0xFFF1F5F9);
  static const Color darkTextMuted = Color(0xFF9FB0C7);

  static const Color primaryLight = AppColors.primaryBlue; // #005A9C
  static const Color primaryDark = AppColors.accentBlue; // #58B4FF
  static const Color positiveLight = Color(0xFF0F766E);
  static const Color positiveDark = Color(0xFF34D399);
  static const Color dangerLight = AppColors.errorRed; // #B91C1C
  static const Color dangerDark = AppColors.errorRedDark; // #FCA5A5

  static Color sidebarBg(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return isDark ? const Color(0xFF060B12) : const Color(0xFF0B1524);
  }

  static Color positiveColor(BuildContext context) =>
      Theme.of(context).brightness == Brightness.dark ? positiveDark : positiveLight;

  static Color dangerColor(BuildContext context) =>
      Theme.of(context).brightness == Brightness.dark ? dangerDark : dangerLight;

  static TextStyle monoStyle(
    BuildContext context, {
    double fontSize = 13,
    FontWeight fontWeight = FontWeight.w600,
    Color? color,
  }) {
    return TextStyle(
      fontFamily: monoFont,
      fontSize: fontSize,
      fontWeight: fontWeight,
      color: color ?? Theme.of(context).colorScheme.onSurface,
      fontFeatures: const [FontFeature.tabularFigures()],
    );
  }

  static TextStyle headingStyle(
    BuildContext context, {
    double fontSize = 22,
    FontWeight fontWeight = FontWeight.w700,
    Color? color,
  }) {
    return TextStyle(
      fontFamily: headingFont,
      fontSize: fontSize,
      fontWeight: fontWeight,
      height: 1.2,
      color: color ?? Theme.of(context).colorScheme.onSurface,
    );
  }

  static BoxDecoration cardDecoration(
    BuildContext context, {
    double radius = 12,
    bool elevated = false,
    Color? color,
    Color? borderColor,
  }) {
    final cs = Theme.of(context).colorScheme;
    return BoxDecoration(
      color: color ?? (elevated ? cs.surfaceContainerHighest : cs.surface),
      borderRadius: BorderRadius.circular(radius),
      border: Border.all(
        color: borderColor ?? cs.outlineVariant,
        width: 1,
      ),
    );
  }

  static ThemeData get light => _build(Brightness.light);
  static ThemeData get dark => _build(Brightness.dark);

  static ThemeData _build(Brightness brightness) {
    final isDark = brightness == Brightness.dark;
    final canvas = isDark ? darkCanvas : lightCanvas;
    final surface = isDark ? darkSurface : lightSurface;
    final surfaceAlt = isDark ? darkSurfaceAlt : lightSurfaceAlt;
    final border = isDark ? darkBorder : lightBorder;
    final text = isDark ? darkText : lightText;
    final muted = isDark ? darkTextMuted : lightTextMuted;
    final primary = isDark ? primaryDark : primaryLight;
    final onPrimary = isDark ? AppColors.darkAccentOnFill : Colors.white;
    final positive = isDark ? positiveDark : positiveLight;
    final danger = isDark ? dangerDark : dangerLight;

    final colorScheme = ColorScheme(
      brightness: brightness,
      primary: primary,
      onPrimary: onPrimary,
      primaryContainer: primary.withValues(alpha: isDark ? 0.18 : 0.10),
      onPrimaryContainer: primary,
      secondary: positive,
      onSecondary: isDark ? AppColors.darkAccentOnFill : Colors.white,
      secondaryContainer: positive.withValues(alpha: isDark ? 0.18 : 0.10),
      onSecondaryContainer: positive,
      error: danger,
      onError: isDark ? AppColors.darkAccentOnFill : Colors.white,
      surface: surface,
      onSurface: text,
      surfaceContainerHighest: surfaceAlt,
      onSurfaceVariant: muted,
      outline: isDark ? const Color(0xFF475569) : const Color(0xFF64748B),
      outlineVariant: border,
    );

    final baseTextTheme = TextTheme(
      displaySmall: TextStyle(
        fontFamily: headingFont,
        fontSize: 32,
        fontWeight: FontWeight.w700,
        color: text,
        height: 1.15,
      ),
      headlineMedium: TextStyle(
        fontFamily: headingFont,
        fontSize: 26,
        fontWeight: FontWeight.w700,
        color: text,
        height: 1.2,
      ),
      headlineSmall: TextStyle(
        fontFamily: headingFont,
        fontSize: 22,
        fontWeight: FontWeight.w700,
        color: text,
        height: 1.25,
      ),
      titleLarge: TextStyle(
        fontFamily: headingFont,
        fontSize: 18,
        fontWeight: FontWeight.w700,
        color: text,
      ),
      titleMedium: TextStyle(
        fontFamily: bodyFont,
        fontSize: 15,
        fontWeight: FontWeight.w600,
        color: text,
      ),
      titleSmall: TextStyle(
        fontFamily: bodyFont,
        fontSize: 13,
        fontWeight: FontWeight.w600,
        color: text,
      ),
      bodyLarge: TextStyle(
        fontFamily: bodyFont,
        fontSize: 15,
        fontWeight: FontWeight.w400,
        color: text,
        height: 1.45,
      ),
      bodyMedium: TextStyle(
        fontFamily: bodyFont,
        fontSize: 14,
        fontWeight: FontWeight.w400,
        color: text,
        height: 1.45,
      ),
      bodySmall: TextStyle(
        fontFamily: bodyFont,
        fontSize: 12,
        fontWeight: FontWeight.w400,
        color: muted,
        height: 1.4,
      ),
      labelLarge: TextStyle(
        fontFamily: bodyFont,
        fontSize: 13,
        fontWeight: FontWeight.w600,
        color: text,
      ),
      labelMedium: TextStyle(
        fontFamily: bodyFont,
        fontSize: 12,
        fontWeight: FontWeight.w600,
        color: muted,
      ),
    );

    return ThemeData(
      useMaterial3: true,
      brightness: brightness,
      fontFamily: bodyFont,
      scaffoldBackgroundColor: canvas,
      canvasColor: canvas,
      cardColor: surface,
      dividerColor: border,
      colorScheme: colorScheme,
      textTheme: baseTextTheme,
      appBarTheme: AppBarTheme(
        backgroundColor: surface,
        foregroundColor: text,
        elevation: 0,
        scrolledUnderElevation: 0,
        surfaceTintColor: Colors.transparent,
        titleTextStyle: TextStyle(
          fontFamily: headingFont,
          fontSize: 20,
          fontWeight: FontWeight.w700,
          color: text,
        ),
        shape: Border(bottom: BorderSide(color: border, width: 1)),
      ),
      cardTheme: CardThemeData(
        color: surface,
        elevation: 0,
        surfaceTintColor: Colors.transparent,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: BorderSide(color: border, width: 1),
        ),
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: surface,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
          side: BorderSide(color: border, width: 1),
        ),
      ),
      tabBarTheme: TabBarThemeData(
        labelColor: primary,
        unselectedLabelColor: muted,
        indicatorColor: primary,
        dividerColor: border,
        labelStyle: const TextStyle(
          fontFamily: bodyFont,
          fontSize: 13,
          fontWeight: FontWeight.w600,
        ),
        unselectedLabelStyle: const TextStyle(
          fontFamily: bodyFont,
          fontSize: 13,
          fontWeight: FontWeight.w500,
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: primary,
          foregroundColor: onPrimary,
          minimumSize: const Size(44, 42),
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
          textStyle: const TextStyle(
            fontFamily: bodyFont,
            fontSize: 13,
            fontWeight: FontWeight.w600,
          ),
        ),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: primary,
          foregroundColor: onPrimary,
          elevation: 0,
          minimumSize: const Size(44, 42),
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
          textStyle: const TextStyle(
            fontFamily: bodyFont,
            fontSize: 13,
            fontWeight: FontWeight.w600,
          ),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: text,
          minimumSize: const Size(44, 42),
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          side: BorderSide(color: border, width: 1),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
          textStyle: const TextStyle(
            fontFamily: bodyFont,
            fontSize: 13,
            fontWeight: FontWeight.w600,
          ),
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          foregroundColor: primary,
          minimumSize: const Size(44, 40),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
          textStyle: const TextStyle(
            fontFamily: bodyFont,
            fontSize: 13,
            fontWeight: FontWeight.w600,
          ),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: surfaceAlt,
        isDense: true,
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(8),
          borderSide: BorderSide(color: border),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(8),
          borderSide: BorderSide(color: border),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(8),
          borderSide: BorderSide(color: primary, width: 1.5),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(8),
          borderSide: BorderSide(color: danger, width: 1.5),
        ),
        labelStyle: TextStyle(fontFamily: bodyFont, fontSize: 13, color: muted),
        hintStyle: TextStyle(fontFamily: bodyFont, fontSize: 13, color: muted),
      ),
      chipTheme: ChipThemeData(
        backgroundColor: surfaceAlt,
        selectedColor: primary.withValues(alpha: isDark ? 0.24 : 0.14),
        labelStyle: TextStyle(
          fontFamily: bodyFont,
          fontSize: 12,
          fontWeight: FontWeight.w600,
          color: text,
        ),
        side: BorderSide(color: border),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
      ),
      dividerTheme: DividerThemeData(color: border, thickness: 1, space: 1),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
      ),
    );
  }
}
