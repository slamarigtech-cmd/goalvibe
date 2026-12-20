import 'dart:io';
import 'package:flutter/foundation.dart';
import 'package:google_mobile_ads/google_mobile_ads.dart';

class AdMobService {
  Future<void> init() async {
    if (kIsWeb) return;
    await MobileAds.instance.initialize();
    debugPrint('AdMob Initialized');
  }

  static bool get _isAndroid => !kIsWeb && Platform.isAndroid;
  static bool get _isIOS => !kIsWeb && Platform.isIOS;

  // Banner Ad Unit ID
  static String get bannerAdUnitId {
    if (_isAndroid) {
      return 'ca-app-pub-9512623158218382/1930736050';
    } else if (_isIOS) {
      return 'ca-app-pub-9512623158218382/1930736050'; // iOS Test ID
    }
    return '';
  }

  // Interstitial Ad Unit ID
  static String get interstitialAdUnitId {
    if (_isAndroid) {
      return 'ca-app-pub-9512623158218382/5312587029';
    } else if (_isIOS) {
      return 'ca-app-pub-9512623158218382/5312587029'; // iOS Test ID
    }
    return '';
  }

  // Rewarded Ad Unit ID
  static String get rewardedAdUnitId {
    if (_isAndroid) {
      return 'ca-app-pub-9512623158218382/3982184321';
    } else if (_isIOS) {
      return 'ca-app-pub-9512623158218382/3982184321'; // iOS Test ID
    }
    return '';
  }

  // Rewarded Interstitial Ad Unit ID
  static String get rewardedInterstitialAdUnitId {
    if (_isAndroid) {
      return 'ca-app-pub-9512623158218382/8340920092';
    } else if (_isIOS) {
      return 'ca-app-pub-9512623158218382/8340920092'; // iOS Test ID
    }
    return '';
  }

  // Native Advanced Ad Unit ID
  static String get nativeAdvancedAdUnitId {
    if (_isAndroid) {
      return 'ca-app-pub-9512623158218382/6225204286';
    }
    return '';
  }
}
