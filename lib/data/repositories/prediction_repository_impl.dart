import 'package:dartz/dartz.dart';
import '../../core/errors/failures.dart';
import '../../core/errors/exceptions.dart';
import '../../domain/entities/match_prediction.dart';
import '../../domain/repositories/prediction_repository.dart';
import '../datasources/remote/prediction_api_service.dart';
import '../../core/utils/prediction_calculator.dart';

class _CacheEntry<T> {
  final T data;
  final DateTime expiry;
  _CacheEntry(this.data, Duration ttl) : expiry = DateTime.now().add(ttl);
  bool get isExpired => DateTime.now().isAfter(expiry);
}

class PredictionRepositoryImpl implements PredictionRepository {
  final PredictionApiService remoteDataSource;

  static final Map<int, _CacheEntry<MatchPrediction>> _fixtureCache = {};
  static _CacheEntry<List<MatchPrediction>>? _todayCache;

  static const Duration _predictionTtl = Duration(minutes: 30);

  PredictionRepositoryImpl(this.remoteDataSource);

  @override
  Future<Either<Failure, MatchPrediction>> getPredictionForFixture(
    int fixtureId, {
    String? homeTeam,
    String? awayTeam,
    String? league,
    bool isLive = false,
    int? currentHomeScore,
    int? currentAwayScore,
    int? elapsed,
    bool isFinished = false,
    bool refresh = false,
  }) async {
    // If the match is live or finished, use the dynamic in-play/finished engine
    // so live scores (e.g. 2 - 0) are dynamically reflected in scoreline forecasts and probabilities.
    if (isLive || isFinished || (currentHomeScore != null && currentAwayScore != null && (currentHomeScore > 0 || currentAwayScore > 0))) {
      final inPlayPrediction = PredictionCalculator.calculate(
        fixtureId: fixtureId,
        homeTeam: homeTeam ?? 'Home Team',
        awayTeam: awayTeam ?? 'Away Team',
        league: league,
        isLive: isLive,
        currentHomeScore: currentHomeScore,
        currentAwayScore: currentAwayScore,
        elapsed: elapsed,
        isFinished: isFinished,
      );
      return Right(inPlayPrediction);
    }

    if (!refresh) {
      final cached = _fixtureCache[fixtureId];
      if (cached != null && !cached.isExpired) {
        return Right(cached.data);
      }
    }

    try {
      final prediction = await remoteDataSource.getPredictionForFixture(
        fixtureId,
        homeTeam: homeTeam,
        awayTeam: awayTeam,
        league: league,
        refresh: refresh,
      );
      _fixtureCache[fixtureId] = _CacheEntry(prediction, _predictionTtl);
      return Right(prediction);
    } on ServerException catch (e) {
      return Left(ServerFailure(e.message));
    } catch (e) {
      return Left(NetworkFailure('Prediction provider failed: $e'));
    }
  }

  @override
  Future<Either<Failure, List<MatchPrediction>>> getTodayPredictions({bool refresh = false}) async {
    if (!refresh) {
      final cached = _todayCache;
      if (cached != null && !cached.isExpired) {
        return Right(cached.data);
      }
    }

    try {
      final list = await remoteDataSource.getTodayPredictions(refresh: refresh);
      if (list.isNotEmpty) {
        _todayCache = _CacheEntry(list, _predictionTtl);
      }
      return Right(list);
    } on ServerException catch (e) {
      return Left(ServerFailure(e.message));
    } catch (e) {
      return Left(NetworkFailure('Prediction provider failed: $e'));
    }
  }
}
