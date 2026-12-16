import 'package:hive_flutter/hive_flutter.dart';

class FavoritesService {
  static const String boxName = 'favorites';
  static const String _onboardingKey = 'has_completed_club_selection_flow_v2';
  
  Future<void> init() async {
    await Hive.initFlutter();
    await Hive.openBox(boxName);
  }

  Box get _box {
    try {
      if (Hive.isBoxOpen(boxName)) {
        return Hive.box(boxName);
      }
    } catch (_) {}
    // Fallback dummy or lazy open if needed
    return Hive.box(boxName);
  }
  Box get box => _box;

  List<int> getFavoriteTeams() {
    try {
      if (Hive.isBoxOpen(boxName)) {
        return _box.get('teams', defaultValue: <int>[])!.cast<int>();
      }
    } catch (_) {}
    return [];
  }

  List<int> getFavoriteLeagues() {
    try {
      if (Hive.isBoxOpen(boxName)) {
        final raw = _box.get('favorite_leagues', defaultValue: <int>[]);
        return List<int>.from(raw as List);
      }
    } catch (_) {}
    return [];
  }

  Future<void> saveFavoriteTeams(List<int> teams) async {
    try {
      if (Hive.isBoxOpen(boxName)) {
        await _box.put('teams', teams);
      }
    } catch (_) {}
  }

  Future<void> toggleFavoriteTeam(int teamId) async {
    final teams = getFavoriteTeams();
    if (teams.contains(teamId)) {
      teams.remove(teamId);
    } else {
      teams.add(teamId);
    }
    await saveFavoriteTeams(teams);
  }

  bool isFavoriteTeam(int teamId) {
    final teams = getFavoriteTeams();
    return teams.contains(teamId);
  }

  Future<void> addFavoriteTeams(List<int> newTeams) async {
    final teams = getFavoriteTeams();
    for (final id in newTeams) {
      if (!teams.contains(id)) {
        teams.add(id);
      }
    }
    await saveFavoriteTeams(teams);
  }

  bool hasCompletedOnboarding() {
    try {
      if (Hive.isBoxOpen(boxName)) {
        return _box.get(_onboardingKey, defaultValue: false) as bool;
      }
    } catch (_) {}
    return false;
  }

  Future<void> setCompletedOnboarding([bool completed = true]) async {
    try {
      if (Hive.isBoxOpen(boxName)) {
        await _box.put(_onboardingKey, completed);
      }
    } catch (_) {}
  }

  Future<void> resetOnboarding() async {
    try {
      if (Hive.isBoxOpen(boxName)) {
        await _box.put(_onboardingKey, false);
        await _box.delete('teams');
      }
    } catch (_) {}
  }

  bool areNotificationsEnabled() {
    try {
      if (Hive.isBoxOpen(boxName)) {
        return _box.get('notifications_enabled', defaultValue: true) as bool;
      }
    } catch (_) {}
    return true;
  }

  Future<void> setNotificationsEnabled(bool enabled) async {
    try {
      if (Hive.isBoxOpen(boxName)) {
        await _box.put('notifications_enabled', enabled);
      }
    } catch (_) {}
  }

  bool areLineupAlertsEnabled() {
    try {
      if (Hive.isBoxOpen(boxName)) {
        return _box.get('notif_lineups_enabled', defaultValue: true) as bool;
      }
    } catch (_) {}
    return true;
  }

  Future<void> setLineupAlertsEnabled(bool enabled) async {
    try {
      if (Hive.isBoxOpen(boxName)) {
        await _box.put('notif_lineups_enabled', enabled);
      }
    } catch (_) {}
  }

  bool areKickoffAlertsEnabled() {
    try {
      if (Hive.isBoxOpen(boxName)) {
        return _box.get('notif_kickoff_enabled', defaultValue: true) as bool;
      }
    } catch (_) {}
    return true;
  }

  Future<void> setKickoffAlertsEnabled(bool enabled) async {
    try {
      if (Hive.isBoxOpen(boxName)) {
        await _box.put('notif_kickoff_enabled', enabled);
      }
    } catch (_) {}
  }

  bool areGoalAlertsEnabled() {
    try {
      if (Hive.isBoxOpen(boxName)) {
        return _box.get('notif_goals_enabled', defaultValue: true) as bool;
      }
    } catch (_) {}
    return true;
  }

  Future<void> setGoalAlertsEnabled(bool enabled) async {
    try {
      if (Hive.isBoxOpen(boxName)) {
        await _box.put('notif_goals_enabled', enabled);
      }
    } catch (_) {}
  }

  bool areAiDigestAlertsEnabled() {
    try {
      if (Hive.isBoxOpen(boxName)) {
        return _box.get('notif_ai_digest_enabled', defaultValue: true) as bool;
      }
    } catch (_) {}
    return true;
  }

  Future<void> setAiDigestAlertsEnabled(bool enabled) async {
    try {
      if (Hive.isBoxOpen(boxName)) {
        await _box.put('notif_ai_digest_enabled', enabled);
      }
    } catch (_) {}
  }

  List<String> getNotifiedKeys() {
    try {
      if (Hive.isBoxOpen(boxName)) {
        final raw = _box.get('notified_event_keys', defaultValue: <String>[]);
        return List<String>.from(raw as List);
      }
    } catch (_) {}
    return [];
  }

  Future<void> markKeyNotified(String key) async {
    try {
      if (Hive.isBoxOpen(boxName)) {
        final list = getNotifiedKeys();
        if (!list.contains(key)) {
          list.add(key);
          if (list.length > 200) {
            list.removeRange(0, list.length - 200);
          }
          await _box.put('notified_event_keys', list);
        }
      }
    } catch (_) {}
  }

  Map<String, String> getLastScores() {
    try {
      if (Hive.isBoxOpen(boxName)) {
        final raw = _box.get('bg_last_scores', defaultValue: <String, String>{});
        if (raw is Map) {
          return raw.map((k, v) => MapEntry(k.toString(), v.toString()));
        }
      }
    } catch (_) {}
    return {};
  }

  Future<void> saveLastScores(Map<String, String> scores) async {
    try {
      if (Hive.isBoxOpen(boxName)) {
        await _box.put('bg_last_scores', scores);
      }
    } catch (_) {}
  }
  
  Map<String, String> getFavoriteLeagueDetails() {
    try {
      if (!Hive.isBoxOpen(boxName)) return {};
      final raw = _box.get('favorite_league_details', defaultValue: <String, String>{});
      if (raw is Map) return raw.map((key, value) => MapEntry(key.toString(), value.toString()));
    } catch (_) {}
    return {};
  }

  Future<void> toggleFavoriteLeague(int leagueId, {String? name}) async {
    if (!Hive.isBoxOpen(boxName)) return;
    final leagues = getFavoriteLeagues();
    if (leagues.contains(leagueId)) {
      leagues.remove(leagueId);
    } else {
      leagues.add(leagueId);
      if (name != null && name.trim().isNotEmpty) {
        final details = getFavoriteLeagueDetails();
        details[leagueId.toString()] = name.trim();
        await _box.put('favorite_league_details', details);
      }
    }
    await _box.put('favorite_leagues', leagues);
  }

  bool isFavoriteLeague(int leagueId) => getFavoriteLeagues().contains(leagueId);

  bool areHalfTimeAlertsEnabled() { try { return Hive.isBoxOpen(boxName) ? _box.get('notif_halftime_enabled', defaultValue: true) as bool : true; } catch (_) { return true; } }
  Future<void> setHalfTimeAlertsEnabled(bool value) async {
    if (Hive.isBoxOpen(boxName)) await _box.put('notif_halftime_enabled', value);
  }

  bool areFullTimeAlertsEnabled() { try { return Hive.isBoxOpen(boxName) ? _box.get('notif_fulltime_enabled', defaultValue: true) as bool : true; } catch (_) { return true; } }
  Future<void> setFullTimeAlertsEnabled(bool value) async {
    if (Hive.isBoxOpen(boxName)) await _box.put('notif_fulltime_enabled', value);
  }

  bool areRedCardAlertsEnabled() { try { return Hive.isBoxOpen(boxName) ? _box.get('notif_redcard_enabled', defaultValue: true) as bool : true; } catch (_) { return true; } }
  Future<void> setRedCardAlertsEnabled(bool value) async {
    if (Hive.isBoxOpen(boxName)) await _box.put('notif_redcard_enabled', value);
  }
}
