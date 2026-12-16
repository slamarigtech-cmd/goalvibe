import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../domain/entities/match_prediction.dart';
import '../../domain/repositories/prediction_repository.dart';
import '../../data/datasources/remote/prediction_api_service.dart';
import '../../data/repositories/prediction_repository_impl.dart';
import 'fixture_provider.dart';

final predictionApiServiceProvider = Provider<PredictionApiService>((ref) {
  return PredictionApiService(ref.read(dioProvider));
});

final predictionRepositoryProvider = Provider<PredictionRepository>((ref) {
  return PredictionRepositoryImpl(ref.read(predictionApiServiceProvider));
});

class FixturePredictionParams {
  final int fixtureId;
  final String? homeTeam;
  final String? awayTeam;
  final String? league;
  final bool isLive;
  final int? currentHomeScore;
  final int? currentAwayScore;
  final int? elapsed;
  final bool isFinished;

  const FixturePredictionParams({
    required this.fixtureId,
    this.homeTeam,
    this.awayTeam,
    this.league,
    this.isLive = false,
    this.currentHomeScore,
    this.currentAwayScore,
    this.elapsed,
    this.isFinished = false,
  });

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is FixturePredictionParams &&
          runtimeType == other.runtimeType &&
          fixtureId == other.fixtureId &&
          isLive == other.isLive &&
          currentHomeScore == other.currentHomeScore &&
          currentAwayScore == other.currentAwayScore &&
          elapsed == other.elapsed &&
          isFinished == other.isFinished;

  @override
  int get hashCode => Object.hash(
        fixtureId,
        isLive,
        currentHomeScore,
        currentAwayScore,
        elapsed,
        isFinished,
      );
}

/// Fetches detailed AI prediction for a specific fixture
final fixturePredictionProvider = FutureProvider.family<MatchPrediction, FixturePredictionParams>((ref, params) async {
  final repo = ref.read(predictionRepositoryProvider);
  final result = await repo.getPredictionForFixture(
    params.fixtureId,
    homeTeam: params.homeTeam,
    awayTeam: params.awayTeam,
    league: params.league,
    isLive: params.isLive,
    currentHomeScore: params.currentHomeScore,
    currentAwayScore: params.currentAwayScore,
    elapsed: params.elapsed,
    isFinished: params.isFinished,
  );
  return result.fold(
    (failure) => throw failure.message,
    (prediction) => prediction,
  );
});

/// Fetches today's top match predictions
final todayPredictionsProvider = FutureProvider<List<MatchPrediction>>((ref) async {
  final repo = ref.read(predictionRepositoryProvider);
  final result = await repo.getTodayPredictions();
  return result.fold(
    (failure) => throw failure.message,
    (list) => list,
  );
});

/// Tracks fixture IDs whose full tactical analysis has been unlocked via AdMob Rewarded Ad
final unlockedPredictionsProvider = StateProvider<Set<int>>((ref) {
  return <int>{};
});
