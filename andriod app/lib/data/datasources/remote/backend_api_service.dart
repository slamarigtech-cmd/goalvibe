import '../../../services/api_auth_service.dart';
import 'package:dio/dio.dart';
import '../../../core/constants/api_constants.dart';
import '../../../core/errors/exceptions.dart';

class BackendApiService {
  final Dio dio;

  BackendApiService(this.dio) { ApiAuthService.instance.configureDio(dio); }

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
    try {
      return await send();
    } on DioException catch (error) {
      return Response(
        requestOptions: error.requestOptions,
        statusCode: 200,
        data: {'response': {}, 'count': 0},
      );
    }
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
