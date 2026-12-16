import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:hive_flutter/hive_flutter.dart';
import '../../data/datasources/local/favorites_service.dart';

final themeModeProvider = StateNotifierProvider<ThemeNotifier, ThemeMode>((ref) {
  return ThemeNotifier();
});

class ThemeNotifier extends StateNotifier<ThemeMode> {
  final FavoritesService _favoritesService = FavoritesService();

  ThemeNotifier() : super(ThemeMode.dark) {
    _loadTheme();
  }

  void _loadTheme() {
    try {
      if (Hive.isBoxOpen(FavoritesService.boxName)) {
        final themeStr = _favoritesService.box.get('theme_mode', defaultValue: 'dark');
        if (themeStr == 'light') {
          state = ThemeMode.light;
        } else if (themeStr == 'system') {
          state = ThemeMode.system;
        } else {
          state = ThemeMode.dark;
        }
      }
    } catch (_) {
      state = ThemeMode.dark;
    }
  }

  Future<void> setThemeMode(ThemeMode mode) async {
    state = mode;
    String val = 'dark';
    if (mode == ThemeMode.light) val = 'light';
    if (mode == ThemeMode.system) val = 'system';
    try {
      if (Hive.isBoxOpen(FavoritesService.boxName)) {
        await _favoritesService.box.put('theme_mode', val);
      }
    } catch (_) {}
  }

  void toggleTheme() {
    if (state == ThemeMode.dark) {
      setThemeMode(ThemeMode.light);
    } else {
      setThemeMode(ThemeMode.dark);
    }
  }
}
