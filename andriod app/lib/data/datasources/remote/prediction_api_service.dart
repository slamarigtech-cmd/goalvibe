import '../../../services/api_auth_service.dart';
import 'package:dio/dio.dart';
import '../../../core/constants/api_constants.dart';
import '../../../core/errors/exceptions.dart';
import '../../models/match_prediction_model.dart';

class PredictionApiService {
  final Dio dio;

  PredictionApiService(this.dio) { ApiAuthService.instance.configureDio(dio); }

  String get _base => ApiConstants.backendUrl;

  Future<MatchPredictionModel> getPredictionForFixture(
    int fixtureId, {
    String? homeTeam,
    String? awayTeam,
    String? league,
    bool refresh = false,
  }) async {
    try {
      final queryParams = <String, dynamic>{};
      if (refresh) queryParams['refresh'] = 'true';
      if (homeTeam != null && homeTeam.isNotEmpty) queryParams['home'] = homeTeam;
      if (awayTeam != null && awayTeam.isNotEmpty) queryParams['away'] = awayTeam;
      if (league != null && league.isNotEmpty) queryParams['league'] = league;

      final response = await dio.get(
        '$_base/predictions/$fixtureId',
        queryParameters: queryParams.isNotEmpty ? queryParams : null,
        options: Options(receiveTimeout: const Duration(seconds: 35)),
      );

      if (response.statusCode == 200 && response.data != null) {
        final data = response.data['response'];
        if (data is Map<String, dynamic>) {
          return MatchPredictionModel.fromJson(data);
        }
      }
      throw ServerException('Prediction provider returned an invalid response.');
    } on DioException catch (e) {
      // ignore: avoid_print
      print('[PredictionApiService] Error: $e');
      final body = e.response?.data;
      final message = body is Map ? body['message']?.toString() : null;
      final code = body is Map ? body['error']?.toString() : null;
      throw ServerException(code == null ? (message ?? e.message ?? 'Prediction provider is unavailable.') : '$code: ${message ?? e.message ?? 'Prediction provider is unavailable.'}');
    }
  }

  Future<List<MatchPredictionModel>> getTodayPredictions({bool refresh = false}) async {
    try {
      final response = await dio.get(
        '$_base/predictions/today${refresh ? "?refresh=true" : ""}',
        options: Options(receiveTimeout: const Duration(seconds: 35)),
      );

      if (response.statusCode == 200 && response.data is Map) {
        final list = response.data['response'];
        if (list is! List) {
          throw const FormatException('Prediction provider returned an invalid list.');
        }
        return list
            .whereType<Map>()
            .map((item) => MatchPredictionModel.fromJson(Map<String, dynamic>.from(item)))
            .toList();
      }
      throw const FormatException('Prediction provider returned an invalid response.');
    } on DioException catch (e) {
      // ignore: avoid_print
      print('[PredictionApiService] Error fetching today predictions: $e');
      final body = e.response?.data;
      final message = body is Map ? body['message']?.toString() : null;
      final code = body is Map ? body['error']?.toString() : null;
      throw ServerException(code == null ? (message ?? e.message ?? 'Prediction provider is unavailable.') : '$code: ${message ?? e.message ?? 'Prediction provider is unavailable.'}');
    }
  }
}
