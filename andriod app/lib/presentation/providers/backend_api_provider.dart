import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../data/datasources/remote/backend_api_service.dart';
import 'fixture_provider.dart';

final backendApiServiceProvider = Provider<BackendApiService>((ref) {
  return BackendApiService(ref.read(dioProvider));
});

final appSportsCapabilitiesProvider =
    FutureProvider<Map<String, dynamic>>((ref) {
  return ref.read(backendApiServiceProvider).getAppSportsCapabilities();
});

final sportResourceProvider = FutureProvider.family<
    Map<String, dynamic>,
    ({int sportId, String resource, Map<String, dynamic> query})>((ref, args) {
  return ref.read(backendApiServiceProvider).getSportResource(
        sportId: args.sportId,
        resource: args.resource,
        queryParameters: args.query,
      );
});

final sportResourceListProvider = FutureProvider.family<
    List<Map<String, dynamic>>,
    ({int sportId, String resource, Map<String, dynamic> query})>((ref, args) {
  return ref.read(backendApiServiceProvider).getSportResourceList(
        sportId: args.sportId,
        resource: args.resource,
        queryParameters: args.query,
      );
});

final sportsEventsByDateProvider =
    FutureProvider.family<List<Map<String, dynamic>>, String>((ref, date) async {
  return ref
      .read(backendApiServiceProvider)
      .getSportsLive(mode: 'all', date: date);
});
