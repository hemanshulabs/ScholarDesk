import 'package:flutter/material.dart';

class AppColors {
  // Warm porcelain-sage palette (calm, academic, distinct from reference beige & generic blue)
  static const canvas = Color(0xFFF3F5F3);
  static const surface = Color(0xFFFFFFFF);
  static const inset = Color(0xFFEEF2EE);
  static const track = Color(0xFFE4EAE5);
  static const border = Color(0xFFDCE3DE);
  static const divider = Color(0xFFECF0EC);

  // High-contrast botanical charcoal for display text & primary pill CTAs
  static const cta = Color(0xFF15241E);
  static const ink = Color(0xFF15241E);
  static const inkSecondary = Color(0xFF4A5952);
  static const inkMuted = Color(0xFF718078);
  static const iconMuted = Color(0xFF8A9991);

  // Deep teal accent for active progress, links & verified highlights
  static const primary = Color(0xFF0E6F5E);
  static const primaryDark = Color(0xFF0A5648);
  static const primaryTint = Color(0xFFE4F1ED);
  static const accentSoft = Color(0xFFE4F1ED);

  // Calm semantic tones
  static const success = Color(0xFF0E6F5E);
  static const successSoft = Color(0xFFE4F1ED);
  static const warning = Color(0xFFA45E12);
  static const warningSoft = Color(0xFFFBF1E3);
  static const danger = Color(0xFFB43636);
  static const dangerSoft = Color(0xFFFBEAEA);

  static const disabledBg = Color(0xFFE2E7E3);
  static const disabledInk = Color(0xFF93A099);

  static const cardShadow = <BoxShadow>[
    BoxShadow(
      color: Color(0x0A15241E),
      blurRadius: 18,
      offset: Offset(0, 6),
    ),
  ];
}

ThemeData scholarDeskTheme() {
  return ThemeData(
    useMaterial3: true,
    scaffoldBackgroundColor: AppColors.canvas,
    colorScheme: const ColorScheme.light(
      primary: AppColors.cta,
      onPrimary: Colors.white,
      secondary: AppColors.primary,
      onSecondary: Colors.white,
      surface: AppColors.surface,
      onSurface: AppColors.ink,
      error: AppColors.danger,
      onError: Colors.white,
      outline: AppColors.border,
    ),
    splashFactory: NoSplash.splashFactory,
    highlightColor: Colors.transparent,
    dividerColor: AppColors.divider,
    progressIndicatorTheme: const ProgressIndicatorThemeData(
      color: AppColors.primary,
      linearTrackColor: AppColors.track,
    ),
    appBarTheme: const AppBarTheme(
      backgroundColor: AppColors.canvas,
      foregroundColor: AppColors.ink,
      elevation: 0,
      scrolledUnderElevation: 0,
      surfaceTintColor: Colors.transparent,
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: AppColors.cta,
        foregroundColor: Colors.white,
        disabledBackgroundColor: AppColors.disabledBg,
        disabledForegroundColor: AppColors.disabledInk,
        elevation: 0,
        minimumSize: const Size(double.infinity, 52),
        padding: const EdgeInsets.symmetric(horizontal: 20),
        shape: const StadiumBorder(),
        textStyle: const TextStyle(
          fontSize: 15,
          fontWeight: FontWeight.w600,
          letterSpacing: -0.1,
        ),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: AppColors.ink,
        backgroundColor: AppColors.surface,
        side: const BorderSide(color: AppColors.border),
        minimumSize: const Size(double.infinity, 50),
        padding: const EdgeInsets.symmetric(horizontal: 20),
        shape: const StadiumBorder(),
        textStyle: const TextStyle(
          fontSize: 15,
          fontWeight: FontWeight.w600,
          letterSpacing: -0.1,
        ),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: AppColors.inset,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide.none,
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide.none,
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: const BorderSide(color: AppColors.primary, width: 1.5),
      ),
    ),
    checkboxTheme: CheckboxThemeData(
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(5)),
      fillColor: WidgetStateProperty.resolveWith(
        (states) => states.contains(WidgetState.selected)
            ? AppColors.primary
            : Colors.transparent,
      ),
    ),
  );
}
