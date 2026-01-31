import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'app_colors.dart';

class AppTextStyles {
  static TextStyle heading1(BuildContext context) => GoogleFonts.inter(
    fontSize: 24,
    fontWeight: FontWeight.w700,
    color: Theme.of(context).brightness == Brightness.light
        ? AppColors.primaryDarkBlue
        : AppColors.white,
  );

  static TextStyle heading2(BuildContext context) => GoogleFonts.inter(
    fontSize: 20,
    fontWeight: FontWeight.w600,
    color: Theme.of(context).brightness == Brightness.light
        ? AppColors.primaryDarkBlue
        : AppColors.white,
  );

  static TextStyle subheading(BuildContext context) => GoogleFonts.inter(
    fontSize: 16,
    fontWeight: FontWeight.w500,
    color: Theme.of(context).brightness == Brightness.light
        ? AppColors.gray
        : AppColors.lightGray,
  );

  static TextStyle body(BuildContext context) => GoogleFonts.inter(
    fontSize: 14,
    fontWeight: FontWeight.w400,
    color: Theme.of(context).brightness == Brightness.light
        ? AppColors.black
        : AppColors.white,
  );

  static TextStyle caption(BuildContext context) => GoogleFonts.inter(
    fontSize: 12,
    fontWeight: FontWeight.w400,
    color: Theme.of(context).brightness == Brightness.light
        ? AppColors.gray
        : AppColors.lightGray,
  );
}
