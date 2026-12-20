import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:goalvibe/core/constants/app_colors.dart';
import 'package:goalvibe/core/theme/app_theme.dart';

void main() {
  // AppTheme uses GoogleFonts, which consults ServicesBinding while resolving
  // bundled font assets. Initialize the test binding before building themes.
  TestWidgetsFlutterBinding.ensureInitialized();
  GoogleFonts.config.allowRuntimeFetching = false;

  group('GoalVibe themes', () {
    test('light theme uses Material 3 and light surfaces', () {
      final theme = AppTheme.lightTheme;

      expect(theme.useMaterial3, isTrue);
      expect(theme.brightness, Brightness.light);
      expect(theme.scaffoldBackgroundColor, AppColors.lightBackground);
      expect(theme.colorScheme.surface, AppColors.lightBackground);
    });

    test('dark theme uses Material 3 and dark surfaces', () {
      final theme = AppTheme.darkTheme;

      expect(theme.useMaterial3, isTrue);
      expect(theme.brightness, Brightness.dark);
      expect(theme.scaffoldBackgroundColor, AppColors.background);
      expect(theme.colorScheme.surface, AppColors.background);
    });

    test('brand palette exposes distinct sport accents', () {
      expect(AppColors.basketball, isNot(AppColors.cricket));
      expect(AppColors.cricket, isNot(AppColors.tennis));
      expect(AppColors.primary, isNot(AppColors.accent));
    });
  });
}
