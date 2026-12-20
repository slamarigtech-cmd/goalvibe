import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_mobile_ads/google_mobile_ads.dart';
import '../../services/admob_service.dart';
import '../../services/purchase_service.dart';
import '../providers/purchase_provider.dart';

class MediumRectangleAdWidget extends ConsumerStatefulWidget {
  const MediumRectangleAdWidget({super.key});

  @override
  ConsumerState<MediumRectangleAdWidget> createState() => _MediumRectangleAdWidgetState();
}

class _MediumRectangleAdWidgetState extends ConsumerState<MediumRectangleAdWidget> {
  BannerAd? _bannerAd;
  bool _isLoaded = false;

  @override
  void initState() {
    super.initState();
    if (!PurchaseService().isAdsRemoved) {
      _loadAd();
    }
  }

  void _loadAd() {
    final adUnitId = AdMobService.bannerAdUnitId;
    if (adUnitId.isEmpty) return;

    _bannerAd = BannerAd(
      adUnitId: adUnitId,
      request: const AdRequest(),
      size: AdSize.mediumRectangle,
      listener: BannerAdListener(
        onAdLoaded: (ad) {
          if (!mounted) {
            ad.dispose();
            return;
          }
          setState(() {
            _isLoaded = true;
          });
        },
        onAdFailedToLoad: (ad, err) {
          debugPrint('MediumRectangle ad failed to load: $err');
          ad.dispose();
        },
      ),
    )..load();
  }

  @override
  void dispose() {
    _bannerAd?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final isAdsRemoved = ref.watch(isAdsRemovedProvider);
    if (isAdsRemoved || !_isLoaded || _bannerAd == null) return const SizedBox();
    return Container(
      margin: const EdgeInsets.symmetric(vertical: 16),
      height: 250,
      width: 300,
      alignment: Alignment.center,
      child: AdWidget(ad: _bannerAd!),
    );
  }
}
