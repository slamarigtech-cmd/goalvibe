class ApiConstants {
  // GoalVibe backend. All sports provider requests are proxied server-side.
  static const String backendUrl = 'https://goalvibe.onrender.com';
  static const String appSportsApiBaseUrl = '$backendUrl/app/sports/data';

  static String appSportResourcePath(int sportId, String resource) {
    if (sportId < 1 || sportId > 9) {
      throw ArgumentError.value(sportId, 'sportId', 'Unknown GoalVibe sport ID.');
    }
    final safeResource = resource.trim().toLowerCase();
    if (!RegExp(r'^[a-z][a-z0-9-]*$').hasMatch(safeResource)) {
      throw ArgumentError.value(resource, 'resource', 'Invalid sports resource.');
    }
    return '/$sportId/$safeResource';
  }

  static const String youtubeBaseUrl = 'https://www.googleapis.com/youtube/v3';

  // API-Football competition IDs retained for compatible provider mappings.
  static const int premierLeagueId = 39;
  static const int laLigaId = 140;
  static const int serieAId = 135;
  static const int bundesligaId = 78;
  static const int ligue1Id = 61;
  static const int championsLeagueId = 2;
  static final int season = DateTime.now().year;
}
