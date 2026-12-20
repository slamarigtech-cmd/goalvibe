import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:hive_flutter/hive_flutter.dart';
import 'package:in_app_purchase/in_app_purchase.dart';
import '../data/datasources/local/favorites_service.dart';

class PurchaseService {
  PurchaseService._internal();
  static final PurchaseService _instance = PurchaseService._internal();
  factory PurchaseService() => _instance;

  static const String removeAdsProductId = 'remove_ads';
  static const String monthlySubProductId = 'pro_monthly';
  static const String yearlySubProductId = 'pro_yearly';

  static const Set<String> _productIds = {
    removeAdsProductId,
    monthlySubProductId,
    yearlySubProductId,
  };

  static const String _adsRemovedKey = 'ads_removed';

  final InAppPurchase _iap = InAppPurchase.instance;
  StreamSubscription<List<PurchaseDetails>>? _subscription;

  bool _isAdsRemoved = false;
  bool get isAdsRemoved => _isAdsRemoved;

  final List<VoidCallback> _listeners = [];

  void addListener(VoidCallback listener) {
    _listeners.add(listener);
  }

  void removeListener(VoidCallback listener) {
    _listeners.remove(listener);
  }

  void _notifyListeners() {
    for (final listener in List<VoidCallback>.from(_listeners)) {
      listener();
    }
  }

  /// Load the locally persisted entitlement before the first frame so
  /// returning subscribers never briefly receive ads during app startup.
  void restoreLocalEntitlement() {
    _loadLocalEntitlement();
  }

  Future<void> init() async {
    _loadLocalEntitlement();

    if (kIsWeb) return;

    try {
      final available = await _iap.isAvailable();
      if (!available) return;

      _subscription?.cancel();
      _subscription = _iap.purchaseStream.listen(
        _onPurchaseUpdated,
        onDone: () => _subscription?.cancel(),
        onError: (Object error) {
          debugPrint('Purchase stream error: $error');
        },
      );
    } catch (e) {
      debugPrint('PurchaseService init warning: $e');
    }
  }

  void _loadLocalEntitlement() {
    try {
      if (Hive.isBoxOpen(FavoritesService.boxName)) {
        final box = Hive.box(FavoritesService.boxName);
        _isAdsRemoved = box.get(_adsRemovedKey, defaultValue: false) == true;
      }
    } catch (e) {
      debugPrint('Failed to load ads_removed state: $e');
    }
  }

  Future<void> setAdsRemoved(bool value) async {
    _isAdsRemoved = value;
    try {
      if (Hive.isBoxOpen(FavoritesService.boxName)) {
        final box = Hive.box(FavoritesService.boxName);
        await box.put(_adsRemovedKey, value);
      }
    } catch (e) {
      debugPrint('Failed to persist ads_removed state: $e');
    }
    _notifyListeners();
  }

  Future<bool> isStoreAvailable() async {
    if (kIsWeb) return false;
    try {
      return await _iap.isAvailable();
    } catch (_) {
      return false;
    }
  }

  Future<List<ProductDetails>> loadProducts() async {
    if (kIsWeb) return [];
    try {
      final available = await _iap.isAvailable();
      if (!available) return [];

      final response = await _iap.queryProductDetails(_productIds);
      if (response.error != null) {
        debugPrint('Product query error: ${response.error}');
      }
      return response.productDetails;
    } catch (e) {
      debugPrint('loadProducts error: $e');
      return [];
    }
  }

  Future<bool> buyProduct(ProductDetails product) async {
    final purchaseParam = PurchaseParam(productDetails: product);
    if (product.id == removeAdsProductId) {
      return _iap.buyNonConsumable(purchaseParam: purchaseParam);
    } else {
      return _iap.buyNonConsumable(purchaseParam: purchaseParam);
    }
  }

  Future<void> restorePurchases() async {
    if (kIsWeb) return;
    await _iap.restorePurchases();
  }

  Future<void> _onPurchaseUpdated(List<PurchaseDetails> purchases) async {
    for (final purchase in purchases) {
      if (purchase.status == PurchaseStatus.purchased ||
          purchase.status == PurchaseStatus.restored) {
        if (_productIds.contains(purchase.productID)) {
          await setAdsRemoved(true);
        }
      } else if (purchase.status == PurchaseStatus.error) {
        debugPrint('Purchase error: ${purchase.error}');
      }

      if (purchase.pendingCompletePurchase) {
        try {
          await _iap.completePurchase(purchase);
        } catch (e) {
          debugPrint('completePurchase error: $e');
        }
      }
    }
  }

  void dispose() {
    _subscription?.cancel();
  }
}
