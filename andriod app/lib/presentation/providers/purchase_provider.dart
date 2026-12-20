import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:in_app_purchase/in_app_purchase.dart';
import '../../services/purchase_service.dart';

class PurchaseState {
  final bool isAdsRemoved;
  final bool isLoading;
  final bool isStoreAvailable;
  final List<ProductDetails> products;
  final String? errorMessage;

  const PurchaseState({
    this.isAdsRemoved = false,
    this.isLoading = false,
    this.isStoreAvailable = false,
    this.products = const [],
    this.errorMessage,
  });

  PurchaseState copyWith({
    bool? isAdsRemoved,
    bool? isLoading,
    bool? isStoreAvailable,
    List<ProductDetails>? products,
    String? errorMessage,
  }) {
    return PurchaseState(
      isAdsRemoved: isAdsRemoved ?? this.isAdsRemoved,
      isLoading: isLoading ?? this.isLoading,
      isStoreAvailable: isStoreAvailable ?? this.isStoreAvailable,
      products: products ?? this.products,
      errorMessage: errorMessage,
    );
  }
}

final purchaseProvider =
    StateNotifierProvider<PurchaseNotifier, PurchaseState>((ref) {
  return PurchaseNotifier();
});

final isAdsRemovedProvider = Provider<bool>((ref) {
  return ref.watch(purchaseProvider.select((s) => s.isAdsRemoved));
});

class PurchaseNotifier extends StateNotifier<PurchaseState> {
  final PurchaseService _service = PurchaseService();

  PurchaseNotifier()
      : super(PurchaseState(isAdsRemoved: PurchaseService().isAdsRemoved)) {
    _service.addListener(_onServiceChanged);
    loadStore();
  }

  void _onServiceChanged() {
    if (mounted) {
      state = state.copyWith(
        isAdsRemoved: _service.isAdsRemoved,
        isLoading: false,
      );
    }
  }

  Future<void> loadStore() async {
    state = state.copyWith(isLoading: true, errorMessage: null);
    final available = await _service.isStoreAvailable();
    final products = available ? await _service.loadProducts() : <ProductDetails>[];
    if (mounted) {
      state = state.copyWith(
        isAdsRemoved: _service.isAdsRemoved,
        isStoreAvailable: available,
        products: products,
        isLoading: false,
      );
    }
  }

  Future<bool> buyProduct(ProductDetails product) async {
    state = state.copyWith(isLoading: true, errorMessage: null);
    try {
      final started = await _service.buyProduct(product);
      if (!started && mounted) {
        state = state.copyWith(
          isLoading: false,
          errorMessage: 'Unable to start purchase flow.',
        );
      }
      return started;
    } catch (e) {
      if (mounted) {
        state = state.copyWith(
          isLoading: false,
          errorMessage: 'Purchase failed: $e',
        );
      }
      return false;
    }
  }

  Future<void> restorePurchases() async {
    state = state.copyWith(isLoading: true, errorMessage: null);
    try {
      await _service.restorePurchases();
      if (mounted) {
        state = state.copyWith(
          isAdsRemoved: _service.isAdsRemoved,
          isLoading: false,
        );
      }
    } catch (e) {
      if (mounted) {
        state = state.copyWith(
          isLoading: false,
          errorMessage: 'Restore failed: $e',
        );
      }
    }
  }

  @override
  void dispose() {
    _service.removeListener(_onServiceChanged);
    super.dispose();
  }
}
