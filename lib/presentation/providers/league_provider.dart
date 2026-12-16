import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../domain/entities/fixture.dart';
import '../../domain/entities/standing.dart';
import '../../domain/usecases/get_league_standings.dart';
import '../providers/fixture_provider.dart'; // To access repository provider
import '../../core/constants/api_constants.dart';

final getLeagueStandingsProvider = Provider<GetLeagueStandings>((ref) {
  return GetLeagueStandings(ref.read(footballRepositoryProvider));
});

final leagueCatalogProvider =
    FutureProvider.family<Map<String, dynamic>, int>((ref, page) {
  return ref.read(footballApiServiceProvider).getLeagueCatalog(page);
});

final leagueFixturesProvider =
    FutureProvider.family<List<Fixture>, String>((ref, key) async {
  final parts = key.split('-');
  if (parts.length != 2) {
    throw const FormatException('Invalid competition fixture request.');
  }
  final leagueId = int.tryParse(parts[0]);
  final season = int.tryParse(parts[1]);
  if (leagueId == null || season == null) {
    throw const FormatException('Invalid competition or season.');
  }
  final fixtures = await ref
      .read(footballApiServiceProvider)
      .getLeagueFixtures(leagueId, season);
  return fixtures;
});

final leagueStandingsProvider = FutureProvider.family<List<Standing>, int>((ref, leagueId) async {
  final getStandings = ref.read(getLeagueStandingsProvider);
  final result = await getStandings(leagueId, ApiConstants.season);
  return result.fold(
    (failure) => throw failure.message,
    (standings) => standings,
  );
});
