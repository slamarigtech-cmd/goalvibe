import 'dart:io';
import 'package:dio/dio.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_timezone/flutter_timezone.dart';
import 'package:timezone/data/latest.dart' as tz;
import 'package:timezone/timezone.dart' as tz;
import '../core/constants/api_constants.dart';
import '../data/models/fixture_model.dart';
import '../data/datasources/local/favorites_service.dart';
import '../domain/entities/fixture.dart';
import '../domain/entities/news_article.dart';
import '../presentation/screens/common/in_app_article_screen.dart';
import '../presentation/screens/match_detail/match_detail_screen.dart';
import '../presentation/screens/predictions/predictions_screen.dart';

/// Top-level background handler for Firebase Cloud Messaging
@pragma('vm:entry-point')
Future<void> firebaseMessagingBackgroundHandler(RemoteMessage message) async {
  try {
    await Firebase.initializeApp();
  } catch (_) {}

  // If message has only `data` (no `notification` block), display local alert
  if (message.notification == null && message.data.isNotEmpty) {
    final title = message.data['title']?.toString() ?? 'goalvibe Live Update';
    final body = message.data['body']?.toString() ?? '';
    final payload = message.data['payload']?.toString();
    if (body.isNotEmpty) {
      final notif = NotificationService();
      await notif.init(requestPerm: false, initFirebase: false);
      await notif.showInstantAlert(
        id: DateTime.now().millisecondsSinceEpoch.remainder(100000),
        title: title,
        body: body,
        payload: payload,
      );
    }
  }
}

/// Global notification service supporting:
/// 1. Firebase Cloud Messaging (FCM) push notifications when app is closed
/// 2. Scheduled local notifications using device's true IANA timezone (Play-safe inexact mode)
/// 3. Automatic Lineups-Announced & Kickoff reminders for followed teams
/// 4. Instant Goal & Breaking News alerts with Deep Linking
class NotificationService {
  static final NotificationService _instance = NotificationService._internal();
  factory NotificationService() => _instance;
  NotificationService._internal();

  /// Global navigator key for deep linking when notifications are tapped
  static final GlobalKey<NavigatorState> navigatorKey =
      GlobalKey<NavigatorState>();

  final FlutterLocalNotificationsPlugin _notificationsPlugin =
      FlutterLocalNotificationsPlugin();

  bool _isInitialized = false;
  bool _firebaseListenersAttached = false;
  String? _pendingPayload;

  // Channels
  static const String _goalChannelId = 'live_goal_alerts';
  static const String _goalChannelName = 'Live Goal Alerts';
  static const String _goalChannelDesc =
      'Instant notifications when goals are scored';

  static const String _kickoffChannelId = 'match_kickoff_alerts';
  static const String _kickoffChannelName = 'Match Kickoff Reminders';
  static const String _kickoffChannelDesc =
      'Reminders when your followed matches are about to kick off';

  static const String _lineupChannelId = 'match_lineup_alerts';
  static const String _lineupChannelName = 'Lineups Announced Alerts';
  static const String _lineupChannelDesc =
      'Alerts when confirmed starting XIs and formations are available';

  static const String _newsChannelId = 'football_news_alerts';
  static const String _newsChannelName = 'Football News & AI Forecasts';
  static const String _newsChannelDesc =
      'Breaking football news and daily high-confidence AI match forecasts';

  /// Track active subscribed team / match topics
  final Set<String> _subscribedTopics = {};

  Future<void> init({
    bool requestPerm = true,
    bool initFirebase = true,
  }) async {
    if (_isInitialized) return;

    try {
      await _configureLocalTimezone();

      const androidSettings =
          AndroidInitializationSettings('@mipmap/ic_launcher');
      const darwinSettings = DarwinInitializationSettings(
        requestAlertPermission: true,
        requestBadgePermission: true,
        requestSoundPermission: true,
      );

      const initSettings = InitializationSettings(
        android: androidSettings,
        iOS: darwinSettings,
      );

      await _notificationsPlugin.initialize(
        initSettings,
        onDidReceiveNotificationResponse: (NotificationResponse response) {
          debugPrint('Notification clicked with payload: ${response.payload}');
          handlePayload(response.payload);
        },
      );

      // Create Android notification channels explicitly for FCM & scheduled notifications
      if (!kIsWeb && Platform.isAndroid) {
        final androidPlugin =
            _notificationsPlugin.resolvePlatformSpecificImplementation<
                AndroidFlutterLocalNotificationsPlugin>();
        if (androidPlugin != null) {
          await androidPlugin.createNotificationChannel(
            const AndroidNotificationChannel(
              _goalChannelId,
              _goalChannelName,
              description: _goalChannelDesc,
              importance: Importance.max,
            ),
          );
          await androidPlugin.createNotificationChannel(
            const AndroidNotificationChannel(
              _kickoffChannelId,
              _kickoffChannelName,
              description: _kickoffChannelDesc,
              importance: Importance.high,
            ),
          );
          await androidPlugin.createNotificationChannel(
            const AndroidNotificationChannel(
              _lineupChannelId,
              _lineupChannelName,
              description: _lineupChannelDesc,
              importance: Importance.high,
            ),
          );
          await androidPlugin.createNotificationChannel(
            const AndroidNotificationChannel(
              _newsChannelId,
              _newsChannelName,
              description: _newsChannelDesc,
              importance: Importance.defaultImportance,
            ),
          );
        }
      }

      // Check if launched from a local notification tap
      final launchDetails =
          await _notificationsPlugin.getNotificationAppLaunchDetails();
      if (launchDetails?.didNotificationLaunchApp ?? false) {
        _pendingPayload = launchDetails?.notificationResponse?.payload;
        debugPrint(
            'App launched with pending notification payload: $_pendingPayload');
      }

      if (requestPerm) {
        await requestPermissions();
      }

      if (initFirebase && !kIsWeb) {
        await _initFirebaseMessaging();
      }

      _isInitialized = true;
      debugPrint('NotificationService initialized successfully');
    } catch (e) {
      debugPrint('Failed to initialize NotificationService: $e');
    }
  }

  /// Configure tz.local using the phone's true IANA timezone across all countries
  Future<void> _configureLocalTimezone() async {
    tz.initializeTimeZones();
    try {
      final String tzName = await FlutterTimezone.getLocalTimezone();
      tz.setLocalLocation(tz.getLocation(tzName));
      debugPrint('Configured local timezone: $tzName');
      return;
    } catch (e) {
      debugPrint('FlutterTimezone lookup fallback: $e');
    }

    // Fallback: pick first tz location matching current OS UTC offset
    try {
      final offsetMs = DateTime.now().timeZoneOffset.inMilliseconds;
      final nowMs = DateTime.now().millisecondsSinceEpoch;
      for (final entry in tz.timeZoneDatabase.locations.entries) {
        final zone = entry.value.timeZone(nowMs);
        if (zone.offset == offsetMs) {
          tz.setLocalLocation(entry.value);
          debugPrint('Configured offset-matched timezone: ${entry.key}');
          return;
        }
      }
    } catch (_) {}
  }

  /// Initialize Firebase Cloud Messaging for closed-app remote push notifications
  Future<void> _initFirebaseMessaging() async {
    if (_firebaseListenersAttached) return;
    try {
      final messaging = FirebaseMessaging.instance;
      await messaging.requestPermission(
        alert: true,
        badge: true,
        sound: true,
      );

      // Foreground FCM messages -> render as local banner
      FirebaseMessaging.onMessage.listen((RemoteMessage message) {
        final title = message.notification?.title ??
            message.data['title']?.toString() ??
            'goalvibe Alert';
        final body = message.notification?.body ??
            message.data['body']?.toString() ??
            '';
        final payload = message.data['payload']?.toString();
        if (body.isNotEmpty) {
          showInstantAlert(
            id: DateTime.now().millisecondsSinceEpoch.remainder(100000),
            title: title,
            body: body,
            payload: payload,
          );
        }
      });

      // Tapped FCM notification when app was backgrounded
      FirebaseMessaging.onMessageOpenedApp.listen((RemoteMessage message) {
        final payload = message.data['payload']?.toString();
        handlePayload(payload);
      });

      // Tapped FCM notification when app was terminated
      final initialMessage = await messaging.getInitialMessage();
      if (initialMessage != null) {
        final payload = initialMessage.data['payload']?.toString();
        if (payload != null && payload.isNotEmpty) {
          _pendingPayload = payload;
        }
      }

      _firebaseListenersAttached = true;

      // Sync FCM topic subscriptions based on user preferences
      await syncUserTopicSubscriptions();
    } catch (e) {
      debugPrint('FCM setup skipped/unavailable: $e');
    }
  }

  /// Subscribe/unsubscribe FCM topics based on followed teams and alert toggles
  Future<void> syncUserTopicSubscriptions() async {
    try {
      final favService = FavoritesService();
      final enabled = favService.areNotificationsEnabled();
      final followedIds = favService.getFavoriteTeams();

      if (!enabled) {
        await unsubscribeFromTopic('all_users');
        await unsubscribeFromTopic('daily_ai_picks');
        for (final id in followedIds) {
          await unsubscribeFromTopic('team_$id');
        }
        return;
      }

      await subscribeToTopic('all_users');
      if (favService.areAiDigestAlertsEnabled()) {
        await subscribeToTopic('daily_ai_picks');
      } else {
        await unsubscribeFromTopic('daily_ai_picks');
      }

      for (final id in followedIds) {
        await subscribeToTopic('team_$id');
      }
    } catch (e) {
      debugPrint('Error syncing FCM topics: $e');
    }
  }

  /// Check and process any pending payload after UI mounts
  void checkPendingPayload() {
    if (_pendingPayload != null) {
      final payload = _pendingPayload;
      _pendingPayload = null;
      Future.delayed(const Duration(milliseconds: 500), () {
        handlePayload(payload);
      });
    }
  }

  /// Handle notification payload and deep link directly into the app
  static void handlePayload(String? payload) {
    if (payload == null || payload.isEmpty) return;
    debugPrint('Executing deep link for payload: $payload');

    final navState = navigatorKey.currentState;
    if (navState == null) {
      debugPrint('Navigator state not ready yet for deep link');
      return;
    }

    if (payload == 'predictions') {
      navState.push(
        MaterialPageRoute(builder: (_) => const PredictionsScreen()),
      );
      return;
    }

    if (payload.startsWith('news|')) {
      final parts = payload.split('|');
      if (parts.length >= 4) {
        final url = parts[1];
        final title = parts[2];
        final source = parts[3];
        navState.push(
          MaterialPageRoute(
            builder: (_) => InAppArticleScreen(
              article: NewsArticle(
                title: title,
                description: '',
                url: url,
                image: '',
                source: source,
                publishedAt: DateTime.now().toIso8601String(),
              ),
            ),
          ),
        );
      }
    } else if (payload.startsWith('match_') || payload.startsWith('match|')) {
      final parts = payload.contains('|') ? payload.split('|') : [payload];
      final id = parts.length > 1
          ? (int.tryParse(parts[1]) ?? 0)
          : (int.tryParse(payload.replaceFirst('match_', '')) ?? 0);
      final initialTab = parts.length > 7 ? (int.tryParse(parts[7]) ?? 0) : 0;
      if (id <= 0) return;
      navState.push(
        MaterialPageRoute(
          builder: (_) => _NotificationMatchRoute(
            fixtureId: id,
            initialTabIndex: initialTab,
          ),
        ),
      );
    }
  }

  /// Request runtime notification permissions
  Future<bool> requestPermissions() async {
    if (kIsWeb) return false;

    if (Platform.isAndroid) {
      final androidImplementation =
          _notificationsPlugin.resolvePlatformSpecificImplementation<
              AndroidFlutterLocalNotificationsPlugin>();
      final granted =
          await androidImplementation?.requestNotificationsPermission();
      return granted ?? false;
    } else if (Platform.isIOS) {
      final iosImplementation =
          _notificationsPlugin.resolvePlatformSpecificImplementation<
              IOSFlutterLocalNotificationsPlugin>();
      final granted = await iosImplementation?.requestPermissions(
        alert: true,
        badge: true,
        sound: true,
      );
      return granted ?? false;
    }
    return false;
  }

  int _safeNotifId(int raw) => raw.abs() % 2147483000;

  /// Show an instant goal notification banner on the lock screen
  Future<void> showGoalAlert({
    required int matchId,
    required String homeTeam,
    required String awayTeam,
    required String scorerName,
    required int? minute,
    required int homeScore,
    required int awayScore,
  }) async {
    final title = 'GOAL! $homeTeam $homeScore - $awayScore $awayTeam';
    final minuteText = minute == null ? '' : ' ($minute\')';
    final body = scorerName.isNotEmpty && scorerName != 'Live Goal'
        ? '$scorerName$minuteText! Tap to view match details.'
        : 'Score updated$minuteText! Tap to view match details.';

    const androidDetails = AndroidNotificationDetails(
      _goalChannelId,
      _goalChannelName,
      channelDescription: _goalChannelDesc,
      importance: Importance.max,
      priority: Priority.high,
      playSound: true,
      enableVibration: true,
      styleInformation: BigTextStyleInformation(''),
    );

    const notificationDetails = NotificationDetails(
      android: androidDetails,
      iOS: DarwinNotificationDetails(
        presentAlert: true,
        presentBadge: true,
        presentSound: true,
      ),
    );

    await _notificationsPlugin.show(
      _safeNotifId(matchId),
      title,
      body,
      notificationDetails,
      payload: 'match|$matchId|$homeTeam|$awayTeam|$homeScore|$awayScore|1H|0',
    );
  }

  /// Show an instant lineup-announced notification (deep-links to Lineups tab)
  Future<void> showLineupAlert({
    required int matchId,
    required String homeTeam,
    required String awayTeam,
    String formation = '',
  }) async {
    final title = 'Starting Lineups Out: $homeTeam vs $awayTeam';
    final body = formation.isNotEmpty
        ? 'Official XI & $formation tactical lineup is ready. Tap to view!'
        : 'Starting XIs & formations are now available. Tap to view Lineups!';

    const androidDetails = AndroidNotificationDetails(
      _lineupChannelId,
      _lineupChannelName,
      channelDescription: _lineupChannelDesc,
      importance: Importance.high,
      priority: Priority.high,
      playSound: true,
    );

    const notificationDetails = NotificationDetails(
      android: androidDetails,
      iOS: DarwinNotificationDetails(
        presentAlert: true,
        presentBadge: true,
        presentSound: true,
      ),
    );

    await _notificationsPlugin.show(
      _safeNotifId(matchId * 10 + 1),
      title,
      body,
      notificationDetails,
      payload: 'match|$matchId|$homeTeam|$awayTeam|0|0|NS|2',
    );
  }

  /// Show a general instant notification (e.g. Kickoff, Red Card, Full Time)
  Future<void> showInstantAlert({
    required int id,
    required String title,
    required String body,
    String? payload,
  }) async {
    const androidDetails = AndroidNotificationDetails(
      _goalChannelId,
      _goalChannelName,
      channelDescription: _goalChannelDesc,
      importance: Importance.high,
      priority: Priority.high,
      playSound: true,
    );

    const notificationDetails = NotificationDetails(
      android: androidDetails,
      iOS: DarwinNotificationDetails(
        presentAlert: true,
        presentBadge: true,
        presentSound: true,
      ),
    );

    await _notificationsPlugin.show(
      _safeNotifId(id),
      title,
      body,
      notificationDetails,
      payload: payload,
    );
  }

  /// Schedule a match kickoff reminder using Play-safe inexactAllowWhileIdle
  Future<void> scheduleMatchKickoffReminder({
    required int matchId,
    required String homeTeam,
    required String awayTeam,
    required DateTime kickoffTime,
    int minutesBefore = 5,
  }) async {
    try {
      final localKickoff = kickoffTime.toLocal();
      final reminderTime =
          localKickoff.subtract(Duration(minutes: minutesBefore));
      if (reminderTime.isBefore(DateTime.now())) {
        return;
      }

      final scheduledDate = tz.TZDateTime.from(reminderTime, tz.local);

      const androidDetails = AndroidNotificationDetails(
        _kickoffChannelId,
        _kickoffChannelName,
        channelDescription: _kickoffChannelDesc,
        importance: Importance.high,
        priority: Priority.high,
        playSound: true,
      );

      const notificationDetails = NotificationDetails(
        android: androidDetails,
        iOS: DarwinNotificationDetails(
          presentAlert: true,
          presentBadge: true,
          presentSound: true,
        ),
      );

      await _notificationsPlugin.zonedSchedule(
        _safeNotifId(matchId * 10 + 2),
        'Kickoff Soon: $homeTeam vs $awayTeam',
        '$homeTeam vs $awayTeam kicks off in $minutesBefore mins! Open goalvibe for live scores & AI signals.',
        scheduledDate,
        notificationDetails,
        androidScheduleMode: AndroidScheduleMode.inexactAllowWhileIdle,
        uiLocalNotificationDateInterpretation:
            UILocalNotificationDateInterpretation.absoluteTime,
        payload: 'match|$matchId|$homeTeam|$awayTeam|0|0|NS|0',
      );
    } catch (e) {
      debugPrint('Failed scheduling kickoff reminder: $e');
    }
  }

  /// Schedule a reminder ~45 minutes before kickoff to check lineups
  Future<void> scheduleLineupAvailableReminder({
    required int matchId,
    required String homeTeam,
    required String awayTeam,
    required DateTime kickoffTime,
  }) async {
    try {
      final localKickoff = kickoffTime.toLocal();
      final reminderTime = localKickoff.subtract(const Duration(minutes: 45));
      if (reminderTime.isBefore(DateTime.now())) {
        return;
      }

      final scheduledDate = tz.TZDateTime.from(reminderTime, tz.local);

      const androidDetails = AndroidNotificationDetails(
        _lineupChannelId,
        _lineupChannelName,
        channelDescription: _lineupChannelDesc,
        importance: Importance.high,
        priority: Priority.high,
        playSound: true,
      );

      const notificationDetails = NotificationDetails(
        android: androidDetails,
        iOS: DarwinNotificationDetails(
          presentAlert: true,
          presentBadge: true,
          presentSound: true,
        ),
      );

      await _notificationsPlugin.zonedSchedule(
        _safeNotifId(matchId * 10 + 1),
        'Lineups Window Open: $homeTeam vs $awayTeam',
        'Starting XIs are dropping ahead of kickoff. Tap to check formations & AI forecast!',
        scheduledDate,
        notificationDetails,
        androidScheduleMode: AndroidScheduleMode.inexactAllowWhileIdle,
        uiLocalNotificationDateInterpretation:
            UILocalNotificationDateInterpretation.absoluteTime,
        payload: 'match|$matchId|$homeTeam|$awayTeam|0|0|NS|2',
      );
    } catch (e) {
      debugPrint('Failed scheduling lineup reminder: $e');
    }
  }

  /// Automatically schedule lineup & kickoff alerts for followed teams / upcoming fixtures
  Future<void> scheduleAutoRemindersForFixtures(
    List<Fixture> fixtures,
    List<int> favoriteTeamIds,
  ) async {
    try {
      final favService = FavoritesService();
      if (!favService.areNotificationsEnabled()) return;

      final lineupEnabled = favService.areLineupAlertsEnabled();
      final kickoffEnabled = favService.areKickoffAlertsEnabled();
      if (!lineupEnabled && !kickoffEnabled) return;

      final now = DateTime.now();
      final horizon = now.add(const Duration(hours: 36));

      final upcoming = fixtures.where((f) {
        final local = f.date.toLocal();
        return f.statusShort == 'NS' &&
            local.isAfter(now) &&
            local.isBefore(horizon);
      }).toList();

      if (upcoming.isEmpty) return;

      // Prioritize followed clubs, then fall back to first 3 marquee fixtures
      final followedMatches = upcoming
          .where((f) =>
              favoriteTeamIds.contains(f.homeTeam.id) ||
              favoriteTeamIds.contains(f.awayTeam.id))
          .toList();

      final targets = followedMatches.isNotEmpty
          ? followedMatches.take(8).toList()
          : upcoming.take(3).toList();

      for (final f in targets) {
        if (lineupEnabled) {
          await scheduleLineupAvailableReminder(
            matchId: f.id,
            homeTeam: f.homeTeam.name,
            awayTeam: f.awayTeam.name,
            kickoffTime: f.date,
          );
        }
        if (kickoffEnabled) {
          await scheduleMatchKickoffReminder(
            matchId: f.id,
            homeTeam: f.homeTeam.name,
            awayTeam: f.awayTeam.name,
            kickoffTime: f.date,
            minutesBefore: 5,
          );
        }
      }
    } catch (e) {
      debugPrint('scheduleAutoRemindersForFixtures error: $e');
    }
  }

  /// Cancel a scheduled reminder for a match
  Future<void> cancelMatchReminder(int matchId) async {
    await _notificationsPlugin.cancel(_safeNotifId(matchId));
    await _notificationsPlugin.cancel(_safeNotifId(matchId * 10 + 1));
    await _notificationsPlugin.cancel(_safeNotifId(matchId * 10 + 2));
    debugPrint('Cancelled reminders for match $matchId');
  }

  /// Show a Breaking Football News notification alert
  Future<void> showNewsAlert({
    required int id,
    required String title,
    required String body,
    required String url,
    required String source,
  }) async {
    final payload = 'news|$url|$title|$source';

    final androidDetails = AndroidNotificationDetails(
      _newsChannelId,
      _newsChannelName,
      channelDescription: _newsChannelDesc,
      importance: Importance.high,
      priority: Priority.high,
      playSound: true,
      enableVibration: true,
      styleInformation: BigTextStyleInformation(
        body,
        contentTitle: title,
        summaryText: source,
      ),
    );

    final notificationDetails = NotificationDetails(
      android: androidDetails,
      iOS: const DarwinNotificationDetails(
        presentAlert: true,
        presentBadge: true,
        presentSound: true,
      ),
    );

    await _notificationsPlugin.show(
      _safeNotifId(id),
      title,
      body,
      notificationDetails,
      payload: payload,
    );
  }

  /// Subscribe to an FCM topic
  Future<void> subscribeToTopic(String topic) async {
    _subscribedTopics.add(topic);
    if (!kIsWeb) {
      try {
        await FirebaseMessaging.instance.subscribeToTopic(topic);
      } catch (_) {}
    }
    debugPrint('Subscribed to topic: $topic');
  }

  /// Unsubscribe from an FCM topic
  Future<void> unsubscribeFromTopic(String topic) async {
    _subscribedTopics.remove(topic);
    if (!kIsWeb) {
      try {
        await FirebaseMessaging.instance.unsubscribeFromTopic(topic);
      } catch (_) {}
    }
    debugPrint('Unsubscribed from topic: $topic');
  }

  /// Check if user is subscribed to topic
  bool isSubscribed(String topic) => _subscribedTopics.contains(topic);
}

class _NotificationMatchRoute extends StatefulWidget {
  final int fixtureId;
  final int initialTabIndex;

  const _NotificationMatchRoute({
    required this.fixtureId,
    required this.initialTabIndex,
  });

  @override
  State<_NotificationMatchRoute> createState() =>
      _NotificationMatchRouteState();
}

class _NotificationMatchRouteState extends State<_NotificationMatchRoute> {
  late final Future<FixtureModel> _fixture;

  @override
  void initState() {
    super.initState();
    _fixture = _loadFixture();
  }

  Future<FixtureModel> _loadFixture() async {
    final response = await Dio().get(
      '${ApiConstants.backendUrl}/fixtures/${widget.fixtureId}',
    );
    final body = response.data;
    final fixture = body is Map ? body['response'] : null;
    if (fixture is! Map) {
      throw const FormatException(
          'Match provider returned an invalid fixture.');
    }
    return FixtureModel.fromJson(Map<String, dynamic>.from(fixture));
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<FixtureModel>(
        future: _fixture,
        builder: (context, snapshot) {
          if (snapshot.connectionState != ConnectionState.done) {
            return const Scaffold(
              body: Center(child: CircularProgressIndicator()),
            );
          }
          if (snapshot.hasError || !snapshot.hasData) {
            return Scaffold(
              appBar: AppBar(title: const Text('Match details')),
              body: Center(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Text(
                    'Could not load verified match details from the provider. '
                    '${snapshot.error ?? ''}',
                    textAlign: TextAlign.center,
                  ),
                ),
              ),
            );
          }
          return MatchDetailScreen(
            fixture: snapshot.data!,
            initialTabIndex: widget.initialTabIndex,
          );
        },
      );
}
