import 'package:flutter/material.dart';

/// GoalVibe design tokens. Keep brand accents consistent while surfaces and
/// text adapt independently to light, dark, and system theme modes.
class AppColors {
  // Signature palette: electric cyan + indigo, with coral live-state accents.
  static const Color primary = Color(0xFF42E8D0);
  static const Color primaryDark = Color(0xFF087F78);
  static const Color secondary = Color(0xFF18264A);
  static const Color accent = Color(0xFFFF637D);
  static const Color gold = Color(0xFFFFC857);
  static const Color info = Color(0xFF69B7FF);
  static const Color success = Color(0xFF39D6A2);
  static const Color basketball = Color(0xFFFF9852);
  static const Color cricket = Color(0xFF8C83FF);
  static const Color tennis = Color(0xFFC2E65C);

  // Dark stadium surfaces.
  static const Color background = Color(0xFF080E1C);
  static const Color surface = Color(0xFF101A2D);
  static const Color cardBackground = Color(0xFF14213A);
  static const Color cardElevated = Color(0xFF1C2D4B);
  static const Color border = Color(0xFF293B5D);
  static const Color textPrimary = Color(0xFFF3F7FF);
  static const Color textSecondary = Color(0xFFB2C0D8);
  static const Color textMuted = Color(0xFF8191AD);

  // Bright, clean light surfaces with deep-ink typography.
  static const Color lightBackground = Color(0xFFF4F7FC);
  static const Color lightCard = Color(0xFFFFFFFF);
  static const Color lightSurface = Color(0xFFEBF1FA);
  static const Color lightBorder = Color(0xFFDCE5F2);
  static const Color lightTextPrimary = Color(0xFF14213A);
  static const Color lightTextSecondary = Color(0xFF52627D);
  static const Color lightTextMuted = Color(0xFF7787A1);
}
