import 'dart:io';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:intl/intl.dart';
import 'package:workmanager/workmanager.dart';
import '../core/constants/api_constants.dart';
import '../data/datasources/local/favorites_service.dart';
import '../data/models/fixture_model.dart';
import 'notification_service.dart';
import 'api_auth_service.dart';

const String kBackgroundSyncTaskName = 'goalvibe_periodic_match_sync';

/// Top-level WorkManager dispatcher running in a headless background isolate
/// even when the user closes or swipes away the app.
@pragma('vm:entry-point')
void callbackDispatcher() {
  Workmanager().executeTask((task, inputData) async {
    try {
      final favService = FavoritesService();
      await favService.init();

      if (!favService.areNotificationsEnabled()) {
        return true;
      }

      final notif = NotificationService();
      await notif.init(requestPerm: false, initFirebase: false);

      final followedIds = favService.getFavoriteTeams();
      final lineupAlerts = favService.areLineupAlertsEnabled();
      final kickoffAlerts = favService.areKickoffAlertsEnabled();
      final goalAlerts = favService.areGoalAlertsEnabled();

      final dio = Dio(
        BaseOptions(
          connectTimeout: const Duration(seconds: 12),
          receiveTimeout: const Duration(seconds: 15),
        ),
      );
      ApiAuthService.instance.configureDio(dio);

      final lastScores = favService.getLastScores();
      final updatedScores = Map<String, String>.from(lastScores);

      // 1. Check live matches for kickoffs & goals
      try {
        final liveResp = await dio.get(
          '${ApiConstants.backendUrl}/fixtures/live',
        );
        final rawLive = (liveResp.data?['response'] as List?) ?? [];
        for (final item in rawLive) {
          if (item is! Map) continue;
          final fixture = FixtureModel.fromJson(
            Map<String, dynamic>.from(item),
          );
          final idStr = fixture.id.toString();
          final isFollowed =
              followedIds.contains(fixture.homeTeam.id) ||
              followedIds.contains(fixture.awayTeam.id);

          final hasScore =
              fixture.goalsHome != null && fixture.goalsAway != null;
          final newScore = hasScore
              ? '${fixture.goalsHome}-${fixture.goalsAway}'
              : null;
          final oldScore = lastScores[idStr];

          if (oldScore == null) {
            // Newly live match! Notify if followed or marquee live match
            if (kickoffAlerts &&
                isFollowed &&
                !favService.getNotifiedKeys().contains('kickoff_$idStr')) {
              await notif.showInstantAlert(
                id: fixture.id * 10 + 3,
                title:
                    'Kickoff! ${fixture.homeTeam.name} vs ${fixture.awayTeam.name}',
                body:
                    'Match is now LIVE (${fixture.league.name}). Tap for verified match details.',
                payload:
                    'match|${fixture.id}|${fixture.homeTeam.name}|${fixture.awayTeam.name}|'
                    '${fixture.goalsHome ?? ''}|${fixture.goalsAway ?? ''}|${fixture.statusShort}|0',
              );
              await favService.markKeyNotified('kickoff_$idStr');
            }
          } else if (newScore != null &&
              oldScore != newScore &&
              fixture.isLive) {
            // Goal scored while app was closed!
            if (goalAlerts && (isFollowed || followedIds.isEmpty)) {
              final goalKey = 'goal_${idStr}_$newScore';
              if (!favService.getNotifiedKeys().contains(goalKey)) {
                await notif.showGoalAlert(
                  matchId: fixture.id,
                  homeTeam: fixture.homeTeam.name,
                  awayTeam: fixture.awayTeam.name,
                  scorerName: 'Live Goal',
                  minute: fixture.elapsed,
                  homeScore: fixture.goalsHome!,
                  awayScore: fixture.goalsAway!,
                );
                await favService.markKeyNotified(goalKey);
              }
            }
          }
          if (newScore != null) updatedScores[idStr] = newScore;
        }
      } catch (e) {
        debugPrint('[BackgroundSync] Live check error: $e');
      }

      // 2. Check today's upcoming matches for newly published official lineups
      if (lineupAlerts) {
        try {
          final now = DateTime.now();
          final todayUtc = DateFormat('yyyy-MM-dd').format(now.toUtc());
          final todayResp = await dio.get(
            '${ApiConstants.backendUrl}/fixtures/date/$todayUtc',
          );
          final rawToday = (todayResp.data?['response'] as List?) ?? [];
          final todayFixtures = <FixtureModel>[];
          for (final item in rawToday) {
            if (item is Map) {
              todayFixtures.add(
                FixtureModel.fromJson(Map<String, dynamic>.from(item)),
              );
            }
          }

          // Refresh local scheduled notifications so future alarms stay accurate
          await notif.scheduleAutoRemindersForFixtures(
            todayFixtures,
            followedIds,
          );

          // Check upcoming matches within the next 65 minutes for confirmed lineups
          final soonMatches = todayFixtures
              .where((f) {
                final minsToKickoff = f.date
                    .toLocal()
                    .difference(now)
                    .inMinutes;
                final isFollowed =
                    followedIds.contains(f.homeTeam.id) ||
                    followedIds.contains(f.awayTeam.id);
                return f.statusShort == 'NS' &&
                    minsToKickoff >= 0 &&
                    minsToKickoff <= 65 &&
                    (isFollowed || followedIds.isEmpty);
              })
              .take(3);

          for (final m in soonMatches) {
            final lineupKey = 'lineup_${m.id}';
            if (favService.getNotifiedKeys().contains(lineupKey)) continue;

            try {
              final lResp = await dio.get(
                '${ApiConstants.backendUrl}/fixtures/${m.id}/lineups',
              );
              final source = lResp.data?['source']?.toString() ?? '';
              final list = (lResp.data?['response'] as List?) ?? [];
              // Notify if real lineups arrived from open-live-rosters / api-football
              if (list.isNotEmpty &&
                  (source == 'open-live-rosters' || source == 'api-football')) {
                final formation = (list.first is Map)
                    ? (list.first['formation']?.toString() ?? '')
                    : '';
                await notif.showLineupAlert(
                  matchId: m.id,
                  homeTeam: m.homeTeam.name,
                  awayTeam: m.awayTeam.name,
                  formation: formation,
                );
                await favService.markKeyNotified(lineupKey);
              }
            } catch (_) {}
          }
        } catch (e) {
          debugPrint('[BackgroundSync] Lineup check error: $e');
        }
      }

      // Trim stored scores map so Hive doesn't grow indefinitely
      if (updatedScores.length > 100) {
        final keysToKeep = updatedScores.keys.toList().sublist(
          updatedScores.length - 100,
        );
        updatedScores.removeWhere((k, _) => !keysToKeep.contains(k));
      }
      await favService.saveLastScores(updatedScores);

      return true;
    } catch (e) {
      debugPrint('[BackgroundSync] Fatal error: $e');
      return true;
    }
  });
}

class BackgroundSyncService {
  static bool _initialized = false;

  static Future<void> init() async {
    if (_initialized || kIsWeb || !Platform.isAndroid) return;
    try {
      await Workmanager().initialize(callbackDispatcher);
      await Workmanager().registerPeriodicTask(
        kBackgroundSyncTaskName,
        kBackgroundSyncTaskName,
        frequency: const Duration(minutes: 15),
        existingWorkPolicy: ExistingPeriodicWorkPolicy.keep,
        constraints: Constraints(networkType: NetworkType.connected),
      );
      _initialized = true;
      debugPrint('BackgroundSyncService periodic task registered');
    } catch (e) {
      debugPrint('BackgroundSyncService init failed: $e');
    }
  }
}
