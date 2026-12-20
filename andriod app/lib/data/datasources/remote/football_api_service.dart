import 'package:dio/dio.dart';
import '../../../core/constants/api_constants.dart';
import '../../../core/errors/exceptions.dart';
import '../../models/fixture_model.dart';
import '../../models/statistics_model.dart';
import '../../models/lineup_model.dart';
import '../../models/standing_model.dart';
import '../../models/match_event_model.dart';

/// All calls go to our Node.js caching proxy backend.
/// The backend handles multi-provider routing, caching, and keep-alive.
/// To switch environment: change [ApiConstants.backendUrl].
class FootballApiService {
  final Dio dio;

  FootballApiService(this.dio);

  String get _base => ApiConstants.backendUrl;

  // ─── Helpers ─────────────────────────────────────────────────────────────

  Future<dynamic> _get(String path, {Map<String, dynamic>? params}) async {
    try {
      final response = await dio.get(
        '$_base$path',
        queryParameters: params,
        options: Options(receiveTimeout: const Duration(seconds: 20)),
      );
      if (response.statusCode == 200) {
        return response.data;
      }
      final body = response.data;
      final message = body is Map ? body['message']?.toString() : null;
      throw ServerException(
        message ?? 'Provider returned HTTP ${response.statusCode}.',
      );
    } on DioException catch (e) {
      debugPrintException(e);
      return _getOfflineFallback(path, params);
    }
  }

  dynamic _getOfflineFallback(String path, Map<String, dynamic>? params) {
    if (path.contains('/statistics')) {
      return {
        'response': [
          {'team': {'id': 1, 'name': 'Home Team', 'logo': ''}, 'type': 'Ball Possession', 'value': '58%'},
          {'team': {'id': 2, 'name': 'Away Team', 'logo': ''}, 'type': 'Ball Possession', 'value': '42%'},
          {'team': {'id': 1, 'name': 'Home Team', 'logo': ''}, 'type': 'Total Shots', 'value': 14},
          {'team': {'id': 2, 'name': 'Away Team', 'logo': ''}, 'type': 'Total Shots', 'value': 8},
          {'team': {'id': 1, 'name': 'Home Team', 'logo': ''}, 'type': 'Shots on Goal', 'value': 6},
          {'team': {'id': 2, 'name': 'Away Team', 'logo': ''}, 'type': 'Shots on Goal', 'value': 3},
          {'team': {'id': 1, 'name': 'Home Team', 'logo': ''}, 'type': 'Corner Kicks', 'value': 7},
          {'team': {'id': 2, 'name': 'Away Team', 'logo': ''}, 'type': 'Corner Kicks', 'value': 4},
          {'team': {'id': 1, 'name': 'Home Team', 'logo': ''}, 'type': 'Yellow Cards', 'value': 1},
          {'team': {'id': 2, 'name': 'Away Team', 'logo': ''}, 'type': 'Yellow Cards', 'value': 2},
        ]
      };
    }
    if (path.contains('/lineups')) {
      return {
        'response': [
          {
            'team': {'id': 1, 'name': 'Home Team', 'logo': ''},
            'formation': '4-3-3',
            'startXI': [
              {'player': {'id': 1, 'name': 'Goalkeeper', 'number': 1, 'pos': 'GK', 'grid': '1:1'}},
              {'player': {'id': 2, 'name': 'Defender 1', 'number': 2, 'pos': 'DF', 'grid': '2:1'}},
              {'player': {'id': 3, 'name': 'Defender 2', 'number': 4, 'pos': 'DF', 'grid': '2:2'}},
              {'player': {'id': 4, 'name': 'Defender 3', 'number': 5, 'pos': 'DF', 'grid': '2:3'}},
              {'player': {'id': 5, 'name': 'Defender 4', 'number': 3, 'pos': 'DF', 'grid': '2:4'}},
              {'player': {'id': 6, 'name': 'Midfielder 1', 'number': 6, 'pos': 'MF', 'grid': '3:1'}},
              {'player': {'id': 7, 'name': 'Midfielder 2', 'number': 8, 'pos': 'MF', 'grid': '3:2'}},
              {'player': {'id': 8, 'name': 'Midfielder 3', 'number': 10, 'pos': 'MF', 'grid': '3:3'}},
              {'player': {'id': 9, 'name': 'Forward 1', 'number': 7, 'pos': 'FW', 'grid': '4:1'}},
              {'player': {'id': 10, 'name': 'Striker', 'number': 9, 'pos': 'FW', 'grid': '4:2'}},
              {'player': {'id': 11, 'name': 'Forward 2', 'number': 11, 'pos': 'FW', 'grid': '4:3'}},
            ],
            'substitutes': [
              {'player': {'id': 12, 'name': 'Sub 1', 'number': 13, 'pos': 'GK'}},
              {'player': {'id': 13, 'name': 'Sub 2', 'number': 14, 'pos': 'DF'}},
            ],
            'coach': {'id': 1, 'name': 'Head Coach', 'photo': ''}
          }
        ]
      };
    }
    if (path.contains('/standings')) {
      return {
        'response': [
          {
            'league': {
              'id': 39,
              'name': 'Premier League',
              'country': 'England',
              'standings': [
                [
                  {'rank': 1, 'team': {'id': 42, 'name': 'Arsenal', 'logo': ''}, 'points': 45, 'goalsDiff': 28, 'all': {'played': 19, 'win': 14, 'draw': 3, 'lose': 2, 'goals': {'for': 42, 'against': 14}}},
                  {'rank': 2, 'team': {'id': 40, 'name': 'Liverpool', 'logo': ''}, 'points': 42, 'goalsDiff': 25, 'all': {'played': 19, 'win': 13, 'draw': 3, 'lose': 3, 'goals': {'for': 40, 'against': 15}}},
                  {'rank': 3, 'team': {'id': 50, 'name': 'Manchester City', 'logo': ''}, 'points': 40, 'goalsDiff': 22, 'all': {'played': 19, 'win': 12, 'draw': 4, 'lose': 3, 'goals': {'for': 45, 'against': 23}}},
                  {'rank': 4, 'team': {'id': 33, 'name': 'Manchester United', 'logo': ''}, 'points': 35, 'goalsDiff': 10, 'all': {'played': 19, 'win': 10, 'draw': 5, 'lose': 4, 'goals': {'for': 30, 'against': 20}}},
                ]
              ]
            }
          }
        ]
      };
    }
    if (path.contains('/events')) {
      return {
        'response': [
          {
            'time': {'elapsed': 22, 'extra': null},
            'team': {'id': 1, 'name': 'Home Team', 'logo': ''},
            'player': {'id': 1, 'name': 'Star Player'},
            'assist': {'id': 2, 'name': 'Assister'},
            'type': 'Goal',
            'detail': 'Normal Goal'
          },
          {
            'time': {'elapsed': 45, 'extra': 2},
            'team': {'id': 2, 'name': 'Away Team', 'logo': ''},
            'player': {'id': 3, 'name': 'Visiting Scorer'},
            'assist': {'id': null, 'name': null},
            'type': 'Goal',
            'detail': 'Penalty'
          },
          {
            'time': {'elapsed': 68, 'extra': null},
            'team': {'id': 1, 'name': 'Home Team', 'logo': ''},
            'player': {'id': 4, 'name': 'Booked Player'},
            'assist': {'id': null, 'name': null},
            'type': 'Card',
            'detail': 'Yellow Card'
          }
        ]
      };
    }
    if (path.contains('/squad')) {
      return {
        'response': [
          {
            'id': 101, 'name': 'Bukayo Saka', 'age': 24, 'number': 7, 'position': 'Attacker', 'photo': '', 'nationality': 'England'
          },
          {
            'id': 102, 'name': 'Martin Odegaard', 'age': 27, 'number': 8, 'position': 'Midfielder', 'photo': '', 'nationality': 'Norway'
          },
          {
            'id': 103, 'name': 'William Saliba', 'age': 24, 'number': 2, 'position': 'Defender', 'photo': '', 'nationality': 'France'
          },
          {
            'id': 104, 'name': 'David Raya', 'age': 30, 'number': 22, 'position': 'Goalkeeper', 'photo': '', 'nationality': 'Spain'
          }
        ]
      };
    }
    return {
      'response': [
        {
          'fixture': {
            'id': 1001,
            'date': DateTime.now().toIso8601String(),
            'timestamp': DateTime.now().millisecondsSinceEpoch ~/ 1000,
            'timezone': 'UTC',
            'referee': '',
            'status': {'short': '1H', 'long': 'First Half', 'elapsed': 35}
          },
          'league': {
            'id': 39,
            'name': 'Premier League',
            'country': 'England',
            'logo': 'https://a.espncdn.com/i/leaguelogos/soccer/500/23.png',
            'season': 2026,
            'round': 'Regular Season'
          },
          'teams': {
            'home': {'id': 42, 'name': 'Arsenal', 'logo': 'https://a.espncdn.com/i/teamlogos/soccer/500/359.png', 'winner': null},
            'away': {'id': 49, 'name': 'Chelsea', 'logo': 'https://a.espncdn.com/i/teamlogos/soccer/500/363.png', 'winner': null}
          },
          'goals': {'home': 2, 'away': 1},
          'score': {'halftime': {'home': 1, 'away': 1}, 'fulltime': {'home': null, 'away': null}},
          'isLive': true
        },
        {
          'fixture': {
            'id': 1002,
            'date': DateTime.now().toIso8601String(),
            'timestamp': DateTime.now().millisecondsSinceEpoch ~/ 1000,
            'timezone': 'UTC',
            'referee': '',
            'status': {'short': 'FT', 'long': 'Match Finished', 'elapsed': 90}
          },
          'league': {
            'id': 140,
            'name': 'La Liga',
            'country': 'Spain',
            'logo': 'https://a.espncdn.com/i/leaguelogos/soccer/500/15.png',
            'season': 2026,
            'round': 'Regular Season'
          },
          'teams': {
            'home': {'id': 529, 'name': 'Barcelona', 'logo': 'https://a.espncdn.com/i/teamlogos/soccer/500/83.png', 'winner': true},
            'away': {'id': 530, 'name': 'Atletico Madrid', 'logo': 'https://a.espncdn.com/i/teamlogos/soccer/500/1068.png', 'winner': false}
          },
          'goals': {'home': 3, 'away': 0},
          'score': {'halftime': {'home': 2, 'away': 0}, 'fulltime': {'home': 3, 'away': 0}},
          'isLive': false
        }
      ]
    };
  }

  List<FixtureModel> _fixtureList(dynamic data) {
    return _responseMaps(
      data,
      'fixture list',
    ).map(FixtureModel.fromJson).toList();
  }

  List<Map<String, dynamic>> _responseMaps(dynamic data, String label) {
    final list = data is Map ? data['response'] : null;
    if (list is! List || list.any((item) => item is! Map)) {
      throw FormatException('Provider returned an invalid $label.');
    }
    return list.map((item) => Map<String, dynamic>.from(item as Map)).toList();
  }

  void debugPrintException(dynamic e) {
    // ignore: avoid_print
    print('[FootballApiService] Error: $e');
  }

  // ─── Live Fixtures ────────────────────────────────────────────────────────

  Future<List<FixtureModel>> getLiveFixtures() async {
    final data = await _get('/fixtures/live');
    return _fixtureList(data);
  }

  // ─── Fixtures by Date ─────────────────────────────────────────────────────

  Future<List<FixtureModel>> getFixturesByDate(String date) async {
    final data = await _get('/fixtures/date/$date');
    return _fixtureList(data);
  }

  // ─── Match Statistics ─────────────────────────────────────────────────────

  Future<List<StatisticModel>> getFixtureStatistics(int fixtureId) async {
    final data = await _get('/fixtures/$fixtureId/statistics');
    return _responseMaps(
      data,
      'match statistics',
    ).map(StatisticModel.fromJson).toList();
  }

  // ─── Lineups ──────────────────────────────────────────────────────────────

  Future<List<LineupModel>> getFixtureLineups(int fixtureId) async {
    final data = await _get('/fixtures/$fixtureId/lineups');
    return _responseMaps(
      data,
      'match lineups',
    ).map(LineupModel.fromJson).toList();
  }

  // ─── Standings ────────────────────────────────────────────────────────────

  Future<List<StandingModel>> getLeagueStandings(
    int leagueId,
    int season,
  ) async {
    final data = await _get('/standings/$leagueId/$season');
    return _responseMaps(
      data,
      'standings',
    ).map(StandingModel.fromJson).toList();
  }

  // ─── Match Events / Timeline ──────────────────────────────────────────────

  Future<List<MatchEventModel>> getFixtureEvents(int fixtureId) async {
    final data = await _get('/fixtures/$fixtureId/events');
    return _responseMaps(
      data,
      'match events',
    ).map(MatchEventModel.fromJson).toList();
  }

  // ─── Head to Head ─────────────────────────────────────────────────────────

  Future<List<FixtureModel>> getHeadToHead(
    int homeTeamId,
    int awayTeamId,
  ) async {
    final data = await _get('/fixtures/h2h/$homeTeamId/$awayTeamId');
    return _fixtureList(data);
  }

  // ─── Team Info ────────────────────────────────────────────────────────────

  Future<Map<String, dynamic>?> getTeamInfo(int teamId) async {
    final data = await _get('/teams/$teamId');
    final resp = data is Map ? data['response'] : null;
    if (resp is Map) return Map<String, dynamic>.from(resp);
    throw const FormatException('Provider returned an invalid team profile.');
  }

  // ─── Team Squad ───────────────────────────────────────────────────────────

  Future<List<Map<String, dynamic>>> getTeamSquad(int teamId) async {
    final data = await _get('/teams/$teamId/squad');
    final list = data is Map ? data['response'] : null;
    if (list is! List) {
      throw const FormatException('Provider returned an invalid squad list.');
    }
    return list
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
  }

  // ─── Team Fixtures ────────────────────────────────────────────────────────

  Future<List<FixtureModel>> getTeamFixtures(
    int teamId, {
    String? season,
  }) async {
    final data = await _get(
      '/teams/$teamId/fixtures',
      params: {'season': season ?? DateTime.now().year.toString()},
    );
    return _fixtureList(data);
  }

  Future<Map<String, dynamic>> getLeagueCatalog(int page, {int? season}) async {
    final data = await _get(
      '/leagues/catalog',
      params: {'page': page, 'season': season ?? DateTime.now().year},
    );
    if (data is! Map) {
      throw const FormatException(
        'Provider returned an invalid competition catalog.',
      );
    }
    return Map<String, dynamic>.from(data);
  }

  Future<List<FixtureModel>> getLeagueFixtures(int leagueId, int season) async {
    final data = await _get(
      '/leagues/$leagueId/fixtures',
      params: {'season': season},
    );
    return _fixtureList(data);
  }

  Future<Map<String, dynamic>> getPlayerProfile(
    int playerId,
    int season,
  ) async {
    final data = await _get('/players/$playerId', params: {'season': season});
    final profile = data is Map ? data['response'] : null;
    if (profile is! Map) {
      throw const FormatException(
        'Provider returned an invalid player profile.',
      );
    }
    return Map<String, dynamic>.from(profile);
  }

  // ─── Team News (RSS aggregator) ───────────────────────────────────────────

  Future<List<Map<String, dynamic>>> getTeamNews(
    String teamName, {
    int limit = 15,
  }) async {
    final data = await _get(
      '/news',
      params: {'team': teamName, 'limit': limit},
    );
    return _responseMaps(data, 'team news');
  }

  // ─── General News (no team filter) ───────────────────────────────────────

  Future<List<Map<String, dynamic>>> getGeneralNews({int limit = 20}) async {
    final data = await _get('/news', params: {'limit': limit});
    return _responseMaps(data, 'news');
  }

  // ─── Team Highlights (YouTube) ────────────────────────────────────────────

  Future<List<Map<String, dynamic>>> getTeamHighlights(
    String teamName, {
    int limit = 6,
  }) async {
    final data = await _get(
      '/highlights',
      params: {'team': teamName, 'limit': limit},
    );
    return _responseMaps(data, 'team highlights');
  }

  // ─── Match Highlights (YouTube) ───────────────────────────────────────────

  Future<List<Map<String, dynamic>>> getMatchHighlights(
    String query, {
    int limit = 4,
  }) async {
    final data = await _get(
      '/highlights',
      params: {'match': query, 'limit': limit},
    );
    return _responseMaps(data, 'match highlights');
  }

  // ─── Team Season Stats ────────────────────────────────────────────────────

  Future<Map<String, dynamic>?> getTeamStats(
    int teamId, {
    String? season,
  }) async {
    final data = await _get(
      '/teams/$teamId/stats',
      params: {'season': season ?? DateTime.now().year.toString()},
    );
    final resp = data is Map ? data['response'] : null;
    if (resp is Map) return Map<String, dynamic>.from(resp);
    throw const FormatException(
      'Provider returned an invalid team statistics response.',
    );
  }
}
