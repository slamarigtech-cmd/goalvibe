import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../data/datasources/local/favorites_service.dart';

final favoriteLeaguesProvider =
    StateNotifierProvider<FavoriteLeaguesNotifier, List<int>>((ref) {
  return FavoriteLeaguesNotifier(FavoritesService());
});

class FavoriteLeaguesNotifier extends StateNotifier<List<int>> {
  final FavoritesService _service;

  FavoriteLeaguesNotifier(this._service) : super(_service.getFavoriteLeagues());

  Future<void> toggle(int leagueId, {String? name}) async {
    await _service.toggleFavoriteLeague(leagueId, name: name);
    state = _service.getFavoriteLeagues();
  }

  bool contains(int leagueId) => state.contains(leagueId);
}
