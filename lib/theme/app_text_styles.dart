import 'package:flutter/material.dart';
import 'app_colors.dart';

/// Akeko+ Typographic Scale (Newsreader Display + IBM Plex Sans UI + IBM Plex Mono Tabular).
/// Minimum readable size is 12sp; body is 16sp at 1.45 line height.
class AppTextStyles {
  static const String displayFamily = 'Newsreader';
  static const String sansFamily = 'IBMPlexSans';
  static const String monoFamily = 'IBMPlexMono';

  static TextStyle heading1(BuildContext context) => TextStyle(
    fontFamily: displayFamily,
    fontSize: 26,
    height: 1.15,
    fontWeight: FontWeight.w700,
    letterSpacing: -0.3,
    color: Theme.of(context).brightness == Brightness.light
        ? AppColors.darkGray
        : AppColors.darkText,
  );

  static TextStyle heading2(BuildContext context) => TextStyle(
    fontFamily: displayFamily,
    fontSize: 21,
    height: 1.2,
    fontWeight: FontWeight.w600,
    letterSpacing: -0.2,
    color: Theme.of(context).brightness == Brightness.light
        ? AppColors.darkGray
        : AppColors.darkText,
  );

  static TextStyle subheading(BuildContext context) => TextStyle(
    fontFamily: sansFamily,
    fontSize: 16,
    height: 1.4,
    fontWeight: FontWeight.w500,
    color: Theme.of(context).brightness == Brightness.light
        ? AppColors.gray
        : AppColors.darkTextMuted,
  );

  static TextStyle body(BuildContext context) => TextStyle(
    fontFamily: sansFamily,
    fontSize: 16,
    height: 1.48,
    fontWeight: FontWeight.w400,
    color: Theme.of(context).brightness == Brightness.light
        ? AppColors.black
        : AppColors.darkText,
  );

  static TextStyle caption(BuildContext context) => TextStyle(
    fontFamily: sansFamily,
    fontSize: 13,
    height: 1.4,
    fontWeight: FontWeight.w400,
    color: Theme.of(context).brightness == Brightness.light
        ? AppColors.gray
        : AppColors.darkTextMuted,
  );

  static TextStyle monoMetric(BuildContext context, {double fontSize = 18}) =>
      TextStyle(
        fontFamily: monoFamily,
        fontSize: fontSize,
        fontWeight: FontWeight.w600,
        fontFeatures: const [FontFeature.tabularFigures()],
        color: Theme.of(context).brightness == Brightness.light
            ? AppColors.black
            : AppColors.darkText,
      );
}
