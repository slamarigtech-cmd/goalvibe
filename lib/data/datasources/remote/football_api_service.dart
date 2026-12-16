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
      throw ServerException(message ?? 'Provider returned HTTP ${response.statusCode}.');
    } on DioException catch (e) {
      debugPrintException(e);
      final body = e.response?.data;
      final message = body is Map ? body['message']?.toString() : null;
      throw ServerException(message ?? e.message ?? 'Unable to reach the football data provider.');
    }
  }

  List<FixtureModel> _fixtureList(dynamic data) {
    return _responseMaps(data, 'fixture list')
        .map(FixtureModel.fromJson)
        .toList();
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
    return _responseMaps(data, 'match statistics')
        .map(StatisticModel.fromJson)
        .toList();
  }

  // ─── Lineups ──────────────────────────────────────────────────────────────

  Future<List<LineupModel>> getFixtureLineups(int fixtureId) async {
    final data = await _get('/fixtures/$fixtureId/lineups');
    return _responseMaps(data, 'match lineups')
        .map(LineupModel.fromJson)
        .toList();
  }

  // ─── Standings ────────────────────────────────────────────────────────────

  Future<List<StandingModel>> getLeagueStandings(int leagueId, int season) async {
    final data = await _get('/standings/$leagueId/$season');
    return _responseMaps(data, 'standings')
        .map(StandingModel.fromJson)
        .toList();
  }

  // ─── Match Events / Timeline ──────────────────────────────────────────────

  Future<List<MatchEventModel>> getFixtureEvents(int fixtureId) async {
    final data = await _get('/fixtures/$fixtureId/events');
    return _responseMaps(data, 'match events')
        .map(MatchEventModel.fromJson)
        .toList();
  }

  // ─── Head to Head ─────────────────────────────────────────────────────────

  Future<List<FixtureModel>> getHeadToHead(int homeTeamId, int awayTeamId) async {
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
    return list.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
  }

  // ─── Team Fixtures ────────────────────────────────────────────────────────

  Future<List<FixtureModel>> getTeamFixtures(int teamId, {String? season}) async {
    final data = await _get('/teams/$teamId/fixtures', params: {
      'season': season ?? DateTime.now().year.toString(),
    });
    return _fixtureList(data);
  }

  Future<Map<String, dynamic>> getLeagueCatalog(int page, {int? season}) async {
    final data = await _get('/leagues/catalog', params: {
      'page': page,
      'season': season ?? DateTime.now().year,
    });
    if (data is! Map) {
      throw const FormatException('Provider returned an invalid competition catalog.');
    }
    return Map<String, dynamic>.from(data);
  }

  Future<List<FixtureModel>> getLeagueFixtures(int leagueId, int season) async {
    final data = await _get('/leagues/$leagueId/fixtures', params: {'season': season});
    return _fixtureList(data);
  }

  Future<Map<String, dynamic>> getPlayerProfile(int playerId, int season) async {
    final data = await _get('/players/$playerId', params: {'season': season});
    final profile = data is Map ? data['response'] : null;
    if (profile is! Map) {
      throw const FormatException('Provider returned an invalid player profile.');
    }
    return Map<String, dynamic>.from(profile);
  }

  // ─── Team News (RSS aggregator) ───────────────────────────────────────────

  Future<List<Map<String, dynamic>>> getTeamNews(String teamName, {int limit = 15}) async {
    try {
      final data = await _get('/news', params: {'team': teamName, 'limit': limit});
      final list = (data['response'] as List?) ?? [];
      return list
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
    } catch (_) {
      return [];
    }
  }

  // ─── General News (no team filter) ───────────────────────────────────────

  Future<List<Map<String, dynamic>>> getGeneralNews({int limit = 20}) async {
    try {
      final data = await _get('/news', params: {'limit': limit});
      final list = (data['response'] as List?) ?? [];
      return list
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
    } catch (_) {
      return [];
    }
  }

  // ─── Team Highlights (YouTube) ────────────────────────────────────────────

  Future<List<Map<String, dynamic>>> getTeamHighlights(String teamName, {int limit = 6}) async {
    try {
      final data = await _get('/highlights', params: {'team': teamName, 'limit': limit});
      final list = (data['response'] as List?) ?? [];
      return list
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
    } catch (_) {
      return [];
    }
  }

  // ─── Match Highlights (YouTube) ───────────────────────────────────────────

  Future<List<Map<String, dynamic>>> getMatchHighlights(String query, {int limit = 4}) async {
    try {
      final data = await _get('/highlights', params: {'match': query, 'limit': limit});
      final list = (data['response'] as List?) ?? [];
      return list
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
    } catch (_) {
      return [];
    }
  }

  // ─── Team Season Stats ────────────────────────────────────────────────────

  Future<Map<String, dynamic>?> getTeamStats(int teamId, {String? season}) async {
    final data = await _get('/teams/$teamId/stats', params: {
      'season': season ?? DateTime.now().year.toString(),
    });
    final resp = data is Map ? data['response'] : null;
    if (resp is Map) return Map<String, dynamic>.from(resp);
    throw const FormatException('Provider returned an invalid team statistics response.');
  }
}

