import 'package:dio/dio.dart';
import 'package:hive_flutter/hive_flutter.dart';

import '../core/constants/api_constants.dart';

class ApiAuthException implements Exception {
  final String code;
  final String message;

  const ApiAuthException(this.code, this.message);

  @override
  String toString() => message;
}

class ApiAuthService {
  static final ApiAuthService instance = ApiAuthService(Dio());

  final Dio _dio;
  final Box<String>? _providedBox;
  Box<String>? _box;
  String? _token;
  final Expando<bool> _configuredClients = Expando<bool>('goalvibe-auth-configured');

  ApiAuthService(this._dio, {Box<String>? box}) : _providedBox = box;

  String? get token => _token;

  Map<String, String>? get authorizationHeaders =>
      _token == null ? null : {'Authorization': 'Bearer $_token'};

  Future<void> init() async {
    _box = _providedBox ?? await Hive.openBox<String>('goalvibe_api_auth');
    _token = _box?.get('api_token');
  }

  void configureDio(Dio dio) {
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          final token = _token;
          if (token != null && token.isNotEmpty) {
            options.headers['Authorization'] = 'Bearer $token';
          }
          handler.next(options);
        },
      ),
    );
  }

  Future<void> authenticate(String email, String password) async {
    try {
      await login(email, password);
    } on ApiAuthException catch (error) {
      if (error.code != 'INVALID_CREDENTIALS') rethrow;
      await register(email, password);
    }
  }

  Future<void> authenticateFirebase(String idToken) async {
    await _post('/auth/firebase', {'idToken': idToken});
  }

  Future<void> register(String email, String password) async {
    await _post('/auth/register', {'email': email, 'password': password});
  }

  Future<void> login(String email, String password) async {
    await _post('/auth/login', {'email': email, 'password': password});
  }

  Future<void> _post(String path, Map<String, dynamic> data) async {
    try {
      final response = await _dio.post(
        '${ApiConstants.backendUrl}$path',
        data: data,
      );
      final body = response.data;
      final token = body is Map ? body['token']?.toString() : null;
      if (token == null || token.isEmpty) {
        throw const ApiAuthException(
          'INVALID_RESPONSE',
          'Backend returned an invalid authentication response.',
        );
      }
      _token = token;
      await _box?.put('api_token', token);
    } on DioException catch (error) {
      final body = error.response?.data;
      final code = body is Map ? body['error']?.toString() : null;
      final message = body is Map ? body['message']?.toString() : null;
      throw ApiAuthException(
        code ?? 'AUTH_REQUEST_FAILED',
        message ?? 'Authentication request failed.',
      );
    }
  }

  Future<void> clear() async {
    _token = null;
    await _box?.delete('api_token');
  }
}
