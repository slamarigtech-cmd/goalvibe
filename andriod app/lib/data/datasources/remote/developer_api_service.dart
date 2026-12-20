import '../../../services/api_auth_service.dart';
import 'package:dio/dio.dart';
import '../../../core/constants/api_constants.dart';

/// Client for the authenticated developer marketplace endpoints introduced by
/// the GoalVibe API marketplace backend. Uses the app's user JWT, never an API
/// key, for account and key-management operations.
class DeveloperApiService {
  final Dio dio;
  DeveloperApiService(this.dio) { ApiAuthService.instance.configureDio(dio); }

  String get _base => ApiConstants.backendUrl;

  Future<Map<String, dynamic>> _get(String path) async {
    final response = await dio.get('$_base$path');
    if (response.data is! Map) {
      throw const FormatException('Backend returned an invalid developer response.');
    }
    return Map<String, dynamic>.from(response.data as Map);
  }

  Future<Map<String, dynamic>> _post(String path, Map<String, dynamic> body) async {
    final response = await dio.post('$_base$path', data: body);
    if (response.data is! Map) {
      throw const FormatException('Backend returned an invalid developer response.');
    }
    return Map<String, dynamic>.from(response.data as Map);
  }

  Future<Map<String, dynamic>> getAccount() => _get('/developer/account');
  Future<Map<String, dynamic>> getUsage() => _get('/developer/usage');
  Future<List<Map<String, dynamic>>> getPlans() async {
    final body = await _get('/developer/plans');
    final plans = body['plans'];
    if (plans is! List) return const [];
    return plans.whereType<Map>().map((row) => Map<String, dynamic>.from(row)).toList();
  }

  Future<List<Map<String, dynamic>>> getApiKeys() async {
    final body = await _get('/developer/api-keys');
    final keys = body['keys'];
    if (keys is! List) return const [];
    return keys.whereType<Map>().map((row) => Map<String, dynamic>.from(row)).toList();
  }

  Future<Map<String, dynamic>> createApiKey({String name = 'GoalVibe Android'}) =>
      _post('/developer/api-keys', {'name': name});

  Future<void> revokeApiKey(String id) async {
    await dio.delete('$_base/developer/api-keys/${Uri.encodeComponent(id)}');
  }

  Future<Map<String, dynamic>> requestUpgrade(String planId, {String message = 'Upgrade requested from GoalVibe Android.'}) =>
      _post('/developer/upgrade-requests', {'planId': planId, 'message': message});
}
