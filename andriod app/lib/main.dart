import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'core/theme/app_theme.dart';
import 'data/datasources/local/favorites_service.dart';
import 'services/notification_service.dart';
import 'services/background_sync_service.dart';
import 'services/admob_service.dart';
import 'services/interstitial_ad_service.dart';
import 'services/app_open_ad_service.dart';
import 'services/rewarded_ad_service.dart';
import 'services/purchase_service.dart';
import 'services/api_auth_service.dart';

import 'presentation/screens/splash/splash_screen.dart';
import 'presentation/providers/theme_provider.dart';

// Global ad services
final interstitialAdService = InterstitialAdService();
final rewardedAdService = RewardedAdService();
final appOpenAdService = AppOpenAdService();

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final favService = FavoritesService();
  await favService.init();
  await ApiAuthService.instance.init();

  if (!kIsWeb) {
    try {
      await Firebase.initializeApp();
      FirebaseMessaging.onBackgroundMessage(firebaseMessagingBackgroundHandler);
    } catch (e) {
      debugPrint('Firebase init warning: $e');
    }
  }

  // Read the saved ad-free entitlement before building any ad widgets.
  PurchaseService().restoreLocalEntitlement();

  runApp(const ProviderScope(child: GoalVibeApp()));

  // Store connection and ad loading happen after the first frame.
  NotificationService().init();
  BackgroundSyncService.init();
  await PurchaseService().init();
  if (!PurchaseService().isAdsRemoved) {
    AdMobService().init().then((_) {
      interstitialAdService.loadAd();
      rewardedAdService.loadRewardedAd();
      rewardedAdService.loadRewardedInterstitialAd();
      appOpenAdService.loadAd();
    });
  }
}

class GoalVibeApp extends ConsumerStatefulWidget {
  const GoalVibeApp({super.key});

  @override
  ConsumerState<GoalVibeApp> createState() => _GoalVibeAppState();
}

class _GoalVibeAppState extends ConsumerState<GoalVibeApp>
    with WidgetsBindingObserver {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && !PurchaseService().isAdsRemoved) {
      appOpenAdService.showAdIfAvailable();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    appOpenAdService.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final ref = this.ref;
    final themeMode = ref.watch(themeModeProvider);

    return MaterialApp(
      navigatorKey: NotificationService.navigatorKey,
      title: 'GoalVibe',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.lightTheme,
      darkTheme: AppTheme.darkTheme,
      themeMode: themeMode,
      home: const SplashScreen(),
    );
  }
}
