import 'package:flutter/material.dart';
import '../constants/app_colors.dart';

class AppTheme {
  static ThemeData _buildTheme({required bool dark}) {
    final brightness = dark ? Brightness.dark : Brightness.light;
    final scheme = ColorScheme.fromSeed(
      seedColor: dark ? AppColors.primary : AppColors.primaryDark,
      brightness: brightness,
    ).copyWith(
      primary: dark ? AppColors.primary : AppColors.primaryDark,
      onPrimary: dark ? const Color(0xFF06201D) : Colors.white,
      secondary: dark ? AppColors.info : const Color(0xFF315FC8),
      onSecondary: Colors.white,
      tertiary: dark ? AppColors.gold : const Color(0xFF9A6500),
      error: dark ? AppColors.accent : const Color(0xFFB4233B),
      surface: dark ? AppColors.background : AppColors.lightBackground,
      onSurface: dark ? AppColors.textPrimary : AppColors.lightTextPrimary,
      surfaceContainerLowest: dark ? const Color(0xFF0A1425) : Colors.white,
      surfaceContainerLow: dark ? AppColors.surface : const Color(0xFFF9FBFF),
      surfaceContainer: dark ? AppColors.cardBackground : AppColors.lightCard,
      surfaceContainerHigh: dark ? AppColors.cardElevated : AppColors.lightSurface,
      outline: dark ? AppColors.border : AppColors.lightBorder,
    );
    final foreground = dark ? AppColors.textPrimary : AppColors.lightTextPrimary;
    final muted = dark ? AppColors.textSecondary : AppColors.lightTextSecondary;
    final surface = dark ? AppColors.cardBackground : AppColors.lightCard;
    final border = dark ? AppColors.border : AppColors.lightBorder;

    return ThemeData(
      useMaterial3: true,
      brightness: brightness,
      colorScheme: scheme,
      scaffoldBackgroundColor: scheme.surface,
      canvasColor: scheme.surface,
      cardColor: surface,
      dividerColor: border,
      textTheme: ThemeData(brightness: brightness).textTheme
          .apply(bodyColor: foreground, displayColor: foreground).copyWith(
        headlineSmall: TextStyle(
          color: foreground, fontWeight: FontWeight.w800, letterSpacing: -0.5,
        ),
        titleLarge: TextStyle(
          fontFamily: 'Poppins', color: foreground,
          fontWeight: FontWeight.w700, letterSpacing: -0.25,
        ),
        titleMedium: TextStyle(
          color: foreground, fontWeight: FontWeight.w700, fontSize: 16,
        ),
        bodyMedium: const TextStyle(fontFamily: 'Inter').copyWith(color: foreground),
        bodySmall: const TextStyle(fontFamily: 'Inter').copyWith(color: muted),
      ),
      appBarTheme: AppBarTheme(
        backgroundColor: scheme.surface,
        foregroundColor: foreground,
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: false,
        titleTextStyle: TextStyle(
          fontFamily: 'Poppins', color: foreground,
          fontWeight: FontWeight.w800, fontSize: 20,
        ),
        iconTheme: IconThemeData(color: foreground),
      ),
      cardTheme: CardThemeData(
        color: surface,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(20),
          side: BorderSide(color: border, width: 1),
        ),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: surface,
        elevation: 0,
        indicatorColor: scheme.primary.withValues(alpha: 0.16),
        iconTheme: WidgetStateProperty.resolveWith((states) => IconThemeData(
          color: states.contains(WidgetState.selected) ? scheme.primary : muted,
        )),
        labelTextStyle: WidgetStateProperty.resolveWith((states) => TextStyle(
          color: states.contains(WidgetState.selected) ? scheme.primary : muted,
          fontSize: 11,
          fontWeight: states.contains(WidgetState.selected) ? FontWeight.w800 : FontWeight.w500,
        )),
      ),
      tabBarTheme: TabBarThemeData(
        labelColor: scheme.primary,
        unselectedLabelColor: muted,
        indicatorColor: scheme.primary,
        labelStyle: const TextStyle(fontWeight: FontWeight.w800, fontSize: 12),
        unselectedLabelStyle: const TextStyle(fontWeight: FontWeight.w600, fontSize: 12),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: scheme.primary,
          foregroundColor: scheme.onPrimary,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
          padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 13),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: foreground,
          side: BorderSide(color: border),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: dark ? AppColors.surface : AppColors.lightSurface,
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: BorderSide(color: border),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: BorderSide(color: border),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: BorderSide(color: scheme.primary, width: 1.6),
        ),
      ),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        backgroundColor: dark ? AppColors.cardElevated : AppColors.lightTextPrimary,
        contentTextStyle: const TextStyle(color: Colors.white, fontWeight: FontWeight.w600),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      ),
      progressIndicatorTheme: ProgressIndicatorThemeData(
        color: scheme.primary,
        linearTrackColor: scheme.primary.withValues(alpha: 0.14),
      ),
    );
  }

  static final ThemeData darkTheme = _buildTheme(dark: true);
  static final ThemeData lightTheme = _buildTheme(dark: false);
}
