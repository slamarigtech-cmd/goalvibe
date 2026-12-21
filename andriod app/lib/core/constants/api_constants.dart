class ApiConstants {
  // ─── Backend Proxy ──────────────────────────────────────────────────────────
  // Change this to your Render URL after deployment:
  //   e.g. 'https://livescore-backend.onrender.com'
  // For local testing, use 'http://10.0.2.2:3000' (Android emulator)
  // or 'http://<YOUR_LOCAL_IP>:3000' (physical device on same Wi-Fi)
  static const String backendUrl = 'https://goalvibe.onrender.com';

  // Canonical mobile sports-data gateway; provider APIs remain server-side.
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

  // ─── YouTube (still called directly, no quota concern) ───────────────────
  static const String youtubeBaseUrl = 'https://www.googleapis.com/youtube/v3';

  // ─── League IDs (API-Football format — backend maps these internally) ───────
  static const int premierLeagueId   = 39;
  static const int laLigaId          = 140;
  static const int serieAId          = 135;
  static const int bundesligaId      = 78;
  static const int ligue1Id          = 61;
  static const int championsLeagueId = 2;
  static final int season = DateTime.now().year;


}
).hasMatch(safeResource)) {
      throw ArgumentError.value(resource, 'resource', 'Invalid sports resource.');
    }
    return '/$sportId/$safeResource';
  }

  // ─── YouTube (still called directly, no quota concern) ───────────────────
  static const String youtubeBaseUrl = 'https://www.googleapis.com/youtube/v3';

  // ─── League IDs (API-Football format — backend maps these internally) ───────
  static const int premierLeagueId   = 39;
  static const int laLigaId          = 140;
  static const int serieAId          = 135;
  static const int bundesligaId      = 78;
  static const int ligue1Id          = 61;
  static const int championsLeagueId = 2;
  static final int season = DateTime.now().year;


}
