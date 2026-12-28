import 'package:flutter/material.dart';
import 'app_colors.dart';
import 'app_text_styles.dart';

class AppTheme {
  static TextTheme _buildTextTheme(Color primaryText, Color mutedText) {
    return TextTheme(
      displaySmall: TextStyle(
        fontFamily: AppTextStyles.displayFamily,
        fontSize: 28,
        height: 1.12,
        fontWeight: FontWeight.w700,
        letterSpacing: -0.4,
        color: primaryText,
      ),
      headlineMedium: TextStyle(
        fontFamily: AppTextStyles.displayFamily,
        fontSize: 24,
        height: 1.16,
        fontWeight: FontWeight.w700,
        letterSpacing: -0.3,
        color: primaryText,
      ),
      titleLarge: TextStyle(
        fontFamily: AppTextStyles.displayFamily,
        fontSize: 20,
        height: 1.2,
        fontWeight: FontWeight.w600,
        color: primaryText,
      ),
      titleMedium: TextStyle(
        fontFamily: AppTextStyles.sansFamily,
        fontSize: 16,
        height: 1.35,
        fontWeight: FontWeight.w600,
        color: primaryText,
      ),
      bodyLarge: TextStyle(
        fontFamily: AppTextStyles.sansFamily,
        fontSize: 16,
        height: 1.48,
        fontWeight: FontWeight.w400,
        color: primaryText,
      ),
      bodyMedium: TextStyle(
        fontFamily: AppTextStyles.sansFamily,
        fontSize: 15,
        height: 1.45,
        fontWeight: FontWeight.w400,
        color: primaryText,
      ),
      bodySmall: TextStyle(
        fontFamily: AppTextStyles.sansFamily,
        fontSize: 13,
        height: 1.4,
        fontWeight: FontWeight.w400,
        color: mutedText,
      ),
      labelLarge: TextStyle(
        fontFamily: AppTextStyles.sansFamily,
        fontSize: 14,
        height: 1.2,
        fontWeight: FontWeight.w600,
        color: primaryText,
      ),
      labelMedium: TextStyle(
        fontFamily: AppTextStyles.sansFamily,
        fontSize: 12,
        height: 1.2,
        fontWeight: FontWeight.w600,
        color: mutedText,
      ),
      labelSmall: TextStyle(
        fontFamily: AppTextStyles.sansFamily,
        fontSize: 12,
        height: 1.2,
        fontWeight: FontWeight.w500,
        color: mutedText,
      ),
    );
  }

  static ThemeData light = ThemeData(
    brightness: Brightness.light,
    fontFamily: AppTextStyles.sansFamily,
    primaryColor: AppColors.primaryBlue,
    scaffoldBackgroundColor: AppColors.lightCanvas,
    colorScheme: const ColorScheme.light(
      primary: AppColors.primaryBlue,
      onPrimary: AppColors.white,
      secondary: AppColors.highlightTeal,
      onSecondary: AppColors.white,
      surface: AppColors.white,
      onSurface: AppColors.black,
      onSurfaceVariant: AppColors.gray,
      surfaceContainerHighest: AppColors.lightSurfaceAlt,
      outline: AppColors.controlBorderLight,
      outlineVariant: AppColors.borderLight,
      error: AppColors.errorRed,
      onError: AppColors.white,
    ),
    appBarTheme: const AppBarTheme(
      backgroundColor: AppColors.white,
      foregroundColor: AppColors.black,
      elevation: 0,
      scrolledUnderElevation: 0,
      surfaceTintColor: Colors.transparent,
    ),
    textTheme: _buildTextTheme(AppColors.black, AppColors.gray),
    bottomNavigationBarTheme: const BottomNavigationBarThemeData(
      backgroundColor: AppColors.white,
      selectedItemColor: AppColors.primaryBlue,
      unselectedItemColor: AppColors.gray,
      elevation: 0,
      selectedIconTheme: IconThemeData(size: 24),
      unselectedIconTheme: IconThemeData(size: 22),
      showUnselectedLabels: true,
    ),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ElevatedButton.styleFrom(
        backgroundColor: AppColors.primaryBlue,
        foregroundColor: AppColors.white,
        minimumSize: const Size(44, 44),
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.md),
        ),
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
        textStyle: const TextStyle(
          fontFamily: AppTextStyles.sansFamily,
          fontSize: 14,
          fontWeight: FontWeight.w600,
        ),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: AppColors.primaryBlue,
        foregroundColor: AppColors.white,
        minimumSize: const Size(44, 44),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.md),
        ),
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: AppColors.primaryBlue,
        minimumSize: const Size(44, 44),
        side: const BorderSide(color: AppColors.controlBorderLight, width: 1.25),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.md),
        ),
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
        textStyle: const TextStyle(
          fontFamily: AppTextStyles.sansFamily,
          fontSize: 14,
          fontWeight: FontWeight.w600,
        ),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        foregroundColor: AppColors.primaryBlue,
        minimumSize: const Size(44, 44),
      ),
    ),
    iconButtonTheme: IconButtonThemeData(
      style: IconButton.styleFrom(minimumSize: const Size(44, 44)),
    ),
    inputDecorationTheme: const InputDecorationTheme(
      filled: true,
      fillColor: AppColors.white,
      contentPadding: EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.all(Radius.circular(AppRadius.sm)),
        borderSide: BorderSide(color: AppColors.controlBorderLight),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.all(Radius.circular(AppRadius.sm)),
        borderSide: BorderSide(color: AppColors.controlBorderLight),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.all(Radius.circular(AppRadius.sm)),
        borderSide: BorderSide(color: AppColors.primaryBlue, width: 2),
      ),
      hintStyle: TextStyle(color: AppColors.gray, fontSize: 14),
      labelStyle: TextStyle(color: AppColors.gray, fontSize: 14),
    ),
    cardTheme: CardThemeData(
      color: AppColors.white,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.md),
        side: const BorderSide(color: AppColors.borderLight),
      ),
      margin: const EdgeInsets.symmetric(vertical: 6),
    ),
    dividerTheme: const DividerThemeData(
      color: AppColors.borderLight,
      thickness: 1,
    ),
    useMaterial3: true,
  );

  static ThemeData dark = ThemeData(
    brightness: Brightness.dark,
    fontFamily: AppTextStyles.sansFamily,
    primaryColor: AppColors.accentBlue,
    scaffoldBackgroundColor: AppColors.darkGradientTop,
    colorScheme: const ColorScheme.dark(
      primary: AppColors.accentBlue,
      secondary: AppColors.highlightTealDark,
      surface: AppColors.darkCardBg,
      error: AppColors.errorRedDark,
      onPrimary: AppColors.darkAccentOnFill,
      onSecondary: AppColors.darkAccentOnFill,
      onSurface: AppColors.darkText,
      onSurfaceVariant: AppColors.darkTextMuted,
      onError: AppColors.darkAccentOnFill,
      outline: AppColors.darkBorder,
      surfaceContainerHighest: AppColors.darkElevatedBg,
    ),
    appBarTheme: const AppBarTheme(
      backgroundColor: AppColors.darkSurface,
      foregroundColor: AppColors.darkText,
      elevation: 0,
      scrolledUnderElevation: 0,
      surfaceTintColor: Colors.transparent,
    ),
    textTheme: _buildTextTheme(AppColors.darkText, AppColors.darkTextMuted),
    bottomNavigationBarTheme: const BottomNavigationBarThemeData(
      backgroundColor: AppColors.darkSurface,
      selectedItemColor: AppColors.accentBlue,
      unselectedItemColor: AppColors.darkTextMuted,
      elevation: 0,
      selectedIconTheme: IconThemeData(size: 24),
      unselectedIconTheme: IconThemeData(size: 22),
      showUnselectedLabels: true,
    ),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ElevatedButton.styleFrom(
        backgroundColor: AppColors.accentBlue,
        foregroundColor: AppColors.darkAccentOnFill,
        minimumSize: const Size(44, 44),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.md),
        ),
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
        textStyle: const TextStyle(
          fontFamily: AppTextStyles.sansFamily,
          fontSize: 14,
          fontWeight: FontWeight.w600,
        ),
        elevation: 0,
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: AppColors.accentBlue,
        foregroundColor: AppColors.darkAccentOnFill,
        minimumSize: const Size(44, 44),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.md),
        ),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: AppColors.accentBlue,
        minimumSize: const Size(44, 44),
        side: const BorderSide(color: AppColors.controlBorderLight, width: 1.25),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.md),
        ),
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
        textStyle: const TextStyle(
          fontFamily: AppTextStyles.sansFamily,
          fontSize: 14,
          fontWeight: FontWeight.w600,
        ),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        foregroundColor: AppColors.accentBlue,
        minimumSize: const Size(44, 44),
      ),
    ),
    iconButtonTheme: IconButtonThemeData(
      style: IconButton.styleFrom(minimumSize: const Size(44, 44)),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: AppColors.darkElevatedBg,
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      border: OutlineInputBorder(
        borderRadius: const BorderRadius.all(Radius.circular(AppRadius.sm)),
        borderSide: BorderSide(color: AppColors.darkTextMuted.withValues(alpha: 0.4)),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: const BorderRadius.all(Radius.circular(AppRadius.sm)),
        borderSide: BorderSide(color: AppColors.darkTextMuted.withValues(alpha: 0.4)),
      ),
      focusedBorder: const OutlineInputBorder(
        borderRadius: BorderRadius.all(Radius.circular(AppRadius.sm)),
        borderSide: BorderSide(color: AppColors.accentBlue, width: 2),
      ),
      hintStyle: const TextStyle(color: AppColors.darkTextMuted, fontSize: 14),
      labelStyle: const TextStyle(color: AppColors.darkTextMuted, fontSize: 14),
    ),
    cardTheme: CardThemeData(
      color: AppColors.darkCardBg,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.md),
        side: const BorderSide(color: AppColors.darkBorder),
      ),
      margin: const EdgeInsets.symmetric(vertical: 6),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: AppColors.darkDialogBg,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(
        borderRadius: const BorderRadius.all(Radius.circular(AppRadius.lg)),
        side: const BorderSide(color: AppColors.darkBorder),
      ),
    ),
    bottomSheetTheme: BottomSheetThemeData(
      backgroundColor: AppColors.darkDialogBg,
      surfaceTintColor: Colors.transparent,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(AppRadius.lg)),
      ),
      modalBarrierColor: Colors.black.withValues(alpha: 0.65),
    ),
    chipTheme: ChipThemeData(
      backgroundColor: AppColors.darkElevatedBg,
      selectedColor: AppColors.accentBlue.withValues(alpha: 0.22),
      disabledColor: AppColors.darkCardBg,
      labelStyle: const TextStyle(
        fontFamily: AppTextStyles.sansFamily,
        color: AppColors.darkText,
        fontSize: 13,
      ),
      side: const BorderSide(color: AppColors.darkBorder),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.sm)),
    ),
    dividerTheme: const DividerThemeData(
      color: AppColors.darkBorder,
      thickness: 1,
    ),
    snackBarTheme: const SnackBarThemeData(
      backgroundColor: AppColors.darkElevatedBg,
      contentTextStyle: TextStyle(
        fontFamily: AppTextStyles.sansFamily,
        color: AppColors.darkText,
        fontSize: 14,
      ),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.all(Radius.circular(AppRadius.sm)),
      ),
      behavior: SnackBarBehavior.floating,
    ),
    floatingActionButtonTheme: const FloatingActionButtonThemeData(
      backgroundColor: AppColors.accentBlue,
      foregroundColor: AppColors.darkAccentOnFill,
      elevation: 2,
    ),
    useMaterial3: true,
  );
}
