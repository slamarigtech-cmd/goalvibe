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
  String? _refreshToken;
  Future<bool>? _refreshInFlight;

  ApiAuthService(this._dio, {Box<String>? box}) : _providedBox = box;

  String? get token => _token;
  bool get isAuthenticated => _token != null && _token!.isNotEmpty;

  Map<String, String>? get authorizationHeaders =>
      isAuthenticated ? {'Authorization': 'Bearer $_token'} : null;

  bool _isBackendRequest(RequestOptions options) {
    return options.uri.host == Uri.parse(ApiConstants.backendUrl).host;
  }

  Future<void> init() async {
    _box = _providedBox ?? await Hive.openBox<String>('goalvibe_api_auth');
    _token = _box?.get('api_token');
    _refreshToken = _box?.get('refresh_token');
  }

  /// Adds the current user access token to every GoalVibe backend request.
  /// Tokens are never attached to third-party hosts (for example YouTube).
  /// Expired/invalid access tokens are renewed once using a rotating refresh token.
  void configureDio(Dio dio) {
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          if (_isBackendRequest(options)) {
            final token = _token;
            if (token != null && token.isNotEmpty) {
              options.headers['Authorization'] = 'Bearer $token';
            }
          }
          handler.next(options);
        },
        onError: (error, handler) async {
          final options = error.requestOptions;
          final body = error.response?.data;
          final code = body is Map ? body['error']?.toString() : null;
          final canRefresh = _isBackendRequest(options) &&
              error.response?.statusCode == 401 &&
              options.extra['goalvibeAuthRetried'] != true &&
              const {'INVALID_TOKEN', 'TOKEN_EXPIRED'}.contains(code) &&
              _refreshToken != null &&
              _refreshToken!.isNotEmpty;

          var refreshAttempted = false;
          if (canRefresh) {
            refreshAttempted = true;
          }
          if (canRefresh && await _refreshAccessToken()) {
            options.headers['Authorization'] = 'Bearer $_token';
            options.extra['goalvibeAuthRetried'] = true;
            try {
              handler.resolve(await dio.fetch<dynamic>(options));
              return;
            } on DioException catch (retryError) {
              handler.next(retryError);
              return;
            } catch (_) {
              handler.next(error);
              return;
            }
          }

          if (!refreshAttempted &&
              _isBackendRequest(options) &&
              error.response?.statusCode == 401 &&
              const {
                'INVALID_TOKEN',
                'TOKEN_EXPIRED',
                'INVALID_REFRESH_TOKEN',
                'SESSION_EXPIRED',
                'session_revoked',
              }.contains(code)) {
            await clear();
          }
          handler.next(error);
        },
      ),
    );
  }

  Future<bool> _refreshAccessToken() {
    return _refreshInFlight ??= _performRefresh().whenComplete(() {
      _refreshInFlight = null;
    });
  }

  Future<bool> _performRefresh() async {
    final refreshToken = _refreshToken;
    if (refreshToken == null || refreshToken.isEmpty) return false;

    try {
      // This client has no auth interceptor, preventing recursive refresh calls.
      final response = await _dio.post(
        '${ApiConstants.backendUrl}/auth/refresh',
        data: {'refreshToken': refreshToken},
        options: Options(
          headers: const {'Cache-Control': 'no-store'},
          receiveTimeout: const Duration(seconds: 15),
        ),
      );
      final body = response.data;
      final access = body is Map ? body['token']?.toString() : null;
      final rotated = body is Map ? body['refreshToken']?.toString() : null;
      if (access == null ||
          access.isEmpty ||
          rotated == null ||
          rotated.isEmpty) {
        await clear();
        return false;
      }

      _token = access;
      _refreshToken = rotated;
      await _box?.put('api_token', access);
      await _box?.put('refresh_token', rotated);
      return true;
    } on DioException catch (error) {
      // Keep credentials during transient network/server failures. Only a
      // rejected refresh token means the user must authenticate again.
      if (error.response?.statusCode == 401) await clear();
      return false;
    } catch (_) {
      return false;
    }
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
      final refreshToken =
          body is Map ? body['refreshToken']?.toString() : null;
      if (token == null || token.isEmpty) {
        throw const ApiAuthException(
          'INVALID_RESPONSE',
          'Backend returned an invalid authentication response.',
        );
      }
      _token = token;
      _refreshToken = refreshToken;
      await _box?.put('api_token', token);
      if (refreshToken != null && refreshToken.isNotEmpty) {
        await _box?.put('refresh_token', refreshToken);
      } else {
        await _box?.delete('refresh_token');
      }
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
    _refreshToken = null;
    await _box?.delete('api_token');
    await _box?.delete('refresh_token');
  }
}
