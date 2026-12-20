import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../data/datasources/remote/backend_api_service.dart';
import 'fixture_provider.dart';

final backendApiServiceProvider = Provider<BackendApiService>((ref) {
  return BackendApiService(ref.read(dioProvider));
});

final sportsEventsByDateProvider =
    FutureProvider.family<List<Map<String, dynamic>>, String>((ref, date) async {
      try {
        return await ref
            .read(backendApiServiceProvider)
            .getSportsLive(mode: 'all', date: date);
      } catch (_) {
        return const <Map<String, dynamic>>[];
      }
    });
