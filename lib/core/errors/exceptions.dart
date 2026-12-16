class ServerException implements Exception {
  final String message;

  const ServerException([this.message = 'The football data provider request failed.']);

  @override
  String toString() => message;
}

class CacheException implements Exception {}
