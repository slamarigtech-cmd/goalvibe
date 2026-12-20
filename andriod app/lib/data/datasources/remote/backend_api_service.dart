import 'package:dio/dio.dart';
import '../../../core/constants/api_constants.dart';

class BackendApiService {
  final Dio dio;

  BackendApiService(this.dio);

  String get _base => ApiConstants.backendUrl;

  Future<Map<String, dynamic>> _getMap(
    String path, {
    Map<String, dynamic>? queryParameters,
  }) async {
    final response = await _request(
      () => dio.get('$_base$path', queryParameters: queryParameters),
    );
    final body = response.data;
    if (body is! Map) {
      throw const FormatException('Backend returned an invalid object.');
    }
    return Map<String, dynamic>.from(body);
  }

  Future<Map<String, dynamic>> _postMap(
    String path, {
    required Map<String, dynamic> data,
  }) async {
    final response = await _request(() => dio.post('$_base$path', data: data));
    final body = response.data;
    if (body is! Map) {
      throw const FormatException('Backend returned an invalid object.');
    }
    return Map<String, dynamic>.from(body);
  }

  Future<Response<dynamic>> _request(
    Future<Response<dynamic>> Function() send,
  ) async {
    // Preserve backend/network failures so the UI can show a retry state.
    // Never turn an outage into a successful, empty live-score response.
    return send();
  }

  Map<String, dynamic> _responseObject(
    Map<String, dynamic> body,
    String label,
  ) {
    final response = body['response'];
    if (response is! Map) {
      throw FormatException('Backend returned an invalid $label response.');
    }
    return Map<String, dynamic>.from(response);
  }


  /// Read-only public mobile API. Provider secrets and provider selection stay
  /// on the GoalVibe server; the app never calls third-party sports providers.
  Future<Map<String, dynamic>> getAppSportsCapabilities() {
    return _getMap('/app/sports/data/capabilities');
  }

  /// [sportId] is a stable GoalVibe ID (1=football, 2=basketball, ...).
  /// Resource support is decided by the backend's single selected provider.
  Future<Map<String, dynamic>> getSportResource({
    required int sportId,
    required String resource,
    Map<String, dynamic> queryParameters = const {},
  }) {
    if (sportId < 1 || sportId > 9) {
      throw ArgumentError.value(sportId, 'sportId', 'Unknown GoalVibe sport ID.');
    }
    final safeResource = resource.trim().toLowerCase();
    if (!RegExp(r'^[a-z][a-z0-9-]*
      _responseObject(await _getMap('/worldcup26'), 'World Cup');

  Future<Map<String, dynamic>> getLeagueScorers(
    int leagueId, {
    int? season,
  }) async => _responseObject(
    await _getMap(
      '/leagues/$leagueId/scorers',
      queryParameters: season == null ? null : {'season': season},
    ),
    'league scorers',
  );

  Future<Map<String, dynamic>> getLeagueBrackets(
    int leagueId, {
    int? season,
  }) async => _responseObject(
    await _getMap(
      '/leagues/$leagueId/brackets',
      queryParameters: season == null ? null : {'season': season},
    ),
    'league brackets',
  );

  Future<List<Map<String, dynamic>>> getSportsLive({
    String mode = 'all',
    String? date,
  }) async {
    final body = await _getMap(
      '/sports/live',
      queryParameters: {'mode': mode, 'date': ?date},
    );
    final response = body['response'];
    if (response is! List || response.any((item) => item is! Map)) {
      throw const FormatException('Backend returned an invalid sports feed.');
    }
    return response
        .map((item) => Map<String, dynamic>.from(item as Map))
        .toList();
  }

  Future<Map<String, dynamic>> getFixturePoll(int fixtureId) async =>
      _responseObject(await _getMap('/polls/$fixtureId'), 'fan poll');

  Future<Map<String, dynamic>> submitFixturePollVote(
    int fixtureId,
    String choice,
  ) async => _responseObject(
    await _postMap('/polls/$fixtureId', data: {'choice': choice}),
    'fan poll',
  );
}
).hasMatch(safeResource)) {
      throw ArgumentError.value(resource, 'resource', 'Invalid REST resource.');
    }
    return _getMap(
      '/app/sports/data/$sportId/$safeResource',
      queryParameters: queryParameters.isEmpty ? null : queryParameters,
    );
  }

  Future<List<Map<String, dynamic>>> getSportResourceList({
    required int sportId,
    required String resource,
    Map<String, dynamic> queryParameters = const {},
  }) async {
    final body = await getSportResource(
      sportId: sportId,
      resource: resource,
      queryParameters: queryParameters,
    );
    final response = body['response'];
    if (response is! List || response.any((item) => item is! Map)) {
      throw const FormatException('GoalVibe returned an invalid sports data list.');
    }
    return response
        .map((item) => Map<String, dynamic>.from(item as Map))
        .toList();
  }

  Future<Map<String, dynamic>> getWorldCupData() async =>
      _responseObject(await _getMap('/worldcup26'), 'World Cup');

  Future<Map<String, dynamic>> getLeagueScorers(
    int leagueId, {
    int? season,
  }) async => _responseObject(
    await _getMap(
      '/leagues/$leagueId/scorers',
      queryParameters: season == null ? null : {'season': season},
    ),
    'league scorers',
  );

  Future<Map<String, dynamic>> getLeagueBrackets(
    int leagueId, {
    int? season,
  }) async => _responseObject(
    await _getMap(
      '/leagues/$leagueId/brackets',
      queryParameters: season == null ? null : {'season': season},
    ),
    'league brackets',
  );

  Future<List<Map<String, dynamic>>> getSportsLive({
    String mode = 'all',
    String? date,
  }) async {
    final body = await _getMap(
      '/sports/live',
      queryParameters: {'mode': mode, 'date': ?date},
    );
    final response = body['response'];
    if (response is! List || response.any((item) => item is! Map)) {
      throw const FormatException('Backend returned an invalid sports feed.');
    }
    return response
        .map((item) => Map<String, dynamic>.from(item as Map))
        .toList();
  }

  Future<Map<String, dynamic>> getFixturePoll(int fixtureId) async =>
      _responseObject(await _getMap('/polls/$fixtureId'), 'fan poll');

  Future<Map<String, dynamic>> submitFixturePollVote(
    int fixtureId,
    String choice,
  ) async => _responseObject(
    await _postMap('/polls/$fixtureId', data: {'choice': choice}),
    'fan poll',
  );
}
