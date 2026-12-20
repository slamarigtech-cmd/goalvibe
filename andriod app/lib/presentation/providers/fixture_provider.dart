import 'dart:async';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../domain/entities/fixture.dart';
import '../../domain/usecases/get_live_fixtures.dart';
import '../../domain/usecases/get_fixtures_by_date.dart';
import '../../domain/repositories/football_repository.dart';
import '../../data/datasources/local/favorites_service.dart';
import '../../data/repositories/football_repository_impl.dart';
import '../../data/datasources/remote/football_api_service.dart';
import '../../data/datasources/remote/the_sports_db_service.dart';
import 'package:dio/dio.dart';
import '../../services/notification_service.dart';
import '../../services/api_auth_service.dart';
import 'favorites_provider.dart';

// ─── Dependency Injection ─────────────────────────────────────────────────────

final dioProvider = Provider<Dio>((ref) {
  final dio = Dio(
    BaseOptions(
      connectTimeout: const Duration(seconds: 5),
      receiveTimeout: const Duration(seconds: 5),
    ),
  );
  ApiAuthService.instance.configureDio(dio);
  return dio;
});

final footballApiServiceProvider = Provider<FootballApiService>((ref) {
  return FootballApiService(ref.read(dioProvider));
});

final theSportsDbServiceProvider = Provider<TheSportsDbService>((ref) {
  return TheSportsDbService(ref.read(dioProvider));
});

final footballRepositoryProvider = Provider<FootballRepository>((ref) {
  return FootballRepositoryImpl(
    ref.read(footballApiServiceProvider),
    ref.read(theSportsDbServiceProvider),
  );
});

final getLiveFixturesProvider = Provider<GetLiveFixtures>((ref) {
  return GetLiveFixtures(ref.read(footballRepositoryProvider));
});

final getFixturesByDateProvider = Provider<GetFixturesByDate>((ref) {
  return GetFixturesByDate(ref.read(footballRepositoryProvider));
});

// ─── Live Fixtures State (with Auto-Refresh) ─────────────────────────────────

final liveFixturesProvider =
    StateNotifierProvider<FixtureNotifier, AsyncValue<List<Fixture>>>((ref) {
      return FixtureNotifier(ref.read(getLiveFixturesProvider));
    });

class FixtureNotifier extends StateNotifier<AsyncValue<List<Fixture>>> {
  final GetLiveFixtures getLiveFixtures;
  Timer? _autoRefreshTimer;
  final Map<int, String> _lastKnownScores = {};
  final Map<int, String> _lastKnownStatuses = {};

  // Auto-refresh interval: 4 seconds for ultra-fast instant live scores
  static const Duration _refreshInterval = Duration(seconds: 15);

  FixtureNotifier(this.getLiveFixtures) : super(const AsyncValue.loading()) {
    fetchLiveFixtures();
    _startAutoRefresh();
  }

  void _startAutoRefresh() {
    _autoRefreshTimer?.cancel();
    _autoRefreshTimer = Timer.periodic(_refreshInterval, (_) {
      fetchLiveFixtures(silent: true);
    });
  }

  /// Fetches live fixtures.
  /// [silent]: if true, keeps the current data visible while refreshing
  ///           (no loading spinner flicker during auto-refresh).
  Future<void> fetchLiveFixtures({bool silent = false}) async {
    if (!silent) {
      state = const AsyncValue.loading();
    }
    final result = await getLiveFixtures();
    result.fold(
      (failure) {
        if (state.hasValue) return;
        state = const AsyncValue.data([]);
      },
      (fixtures) {
        // Detect in-play goal events and trigger instant notifications
        final favService = FavoritesService();
        if (_lastKnownScores.isNotEmpty &&
            favService.areNotificationsEnabled() &&
            favService.areGoalAlertsEnabled()) {
          for (final f in fixtures) {
            final oldScore = _lastKnownScores[f.id];
            final hasScore = f.goalsHome != null && f.goalsAway != null;
            final newScore = hasScore ? '${f.goalsHome}-${f.goalsAway}' : null;
            if (oldScore != null &&
                newScore != null &&
                oldScore != newScore &&
                f.isLive) {
              NotificationService().showGoalAlert(
                matchId: f.id,
                homeTeam: f.homeTeam.name,
                awayTeam: f.awayTeam.name,
                scorerName: 'Live Goal',
                minute: f.elapsed,
                homeScore: f.goalsHome!,
                awayScore: f.goalsAway!,
              );
            }
          }
        }

        // Detect half-time and full-time transitions for followed teams.
        for (final f in fixtures) {
          final previousStatus = _lastKnownStatuses[f.id];
          final currentStatus = f.statusShort.trim().toUpperCase();
          final followedTeams = favService.getFavoriteTeams();
          final isFollowed =
              followedTeams.contains(f.homeTeam.id) ||
              followedTeams.contains(f.awayTeam.id);
          if (previousStatus != null &&
              previousStatus != currentStatus &&
              isFollowed &&
              favService.areNotificationsEnabled()) {
            if (currentStatus == 'HT' &&
                favService.areHalfTimeAlertsEnabled()) {
              NotificationService().showInstantAlert(
                id: f.id + 11000,
                title:
                    'HALF-TIME • ' + f.homeTeam.name + ' vs ' + f.awayTeam.name,
                body:
                    'Half-time score: ' +
                    (f.goalsHome?.toString() ?? '-') +
                    ' - ' +
                    (f.goalsAway?.toString() ?? '-'),
                payload:
                    'match|' +
                    f.id.toString() +
                    '|' +
                    f.homeTeam.name +
                    '|' +
                    f.awayTeam.name +
                    '|' +
                    (f.goalsHome?.toString() ?? '') +
                    '|' +
                    (f.goalsAway?.toString() ?? '') +
                    '|HT|0',
              );
            }
            if (const {
                  'FT',
                  'AET',
                  'PEN',
                  'AWD',
                  'WO',
                }.contains(currentStatus) &&
                favService.areFullTimeAlertsEnabled()) {
              NotificationService().showInstantAlert(
                id: f.id + 12000,
                title:
                    'FULL-TIME • ' + f.homeTeam.name + ' vs ' + f.awayTeam.name,
                body:
                    'Final score: ' +
                    (f.goalsHome?.toString() ?? '-') +
                    ' - ' +
                    (f.goalsAway?.toString() ?? '-'),
                payload:
                    'match|' +
                    f.id.toString() +
                    '|' +
                    f.homeTeam.name +
                    '|' +
                    f.awayTeam.name +
                    '|' +
                    (f.goalsHome?.toString() ?? '') +
                    '|' +
                    (f.goalsAway?.toString() ?? '') +
                    '|FT|0',
              );
            }
          }
          _lastKnownStatuses[f.id] = currentStatus;
          if (f.goalsHome != null && f.goalsAway != null) {
            _lastKnownScores[f.id] =
                f.goalsHome.toString() + '-' + f.goalsAway.toString();
          }
        }

        state = AsyncValue.data(fixtures);
      },
    );
  }

  @override
  void dispose() {
    _autoRefreshTimer?.cancel();
    super.dispose();
  }
}

// ─── Fixtures by Date (cached per date string) ────────────────────────────────

final fixturesByDateProvider = FutureProvider.family<List<Fixture>, String>((
  ref,
  dateString,
) async {
  final getFixturesByDate = ref.read(getFixturesByDateProvider);
  final result = await getFixturesByDate(dateString);
  return result.fold((failure) => const <Fixture>[], (fixtures) {
    // Automatically schedule lineup (~45m) & kickoff (~5m) local reminders
    final favIds = ref.read(favoritesProvider);
    NotificationService().scheduleAutoRemindersForFixtures(fixtures, favIds);
    return fixtures;
  });
});
