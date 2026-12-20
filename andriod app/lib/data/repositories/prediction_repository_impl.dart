import 'package:dartz/dartz.dart';
import '../../core/errors/failures.dart';
import '../../core/errors/exceptions.dart';
import '../../domain/entities/match_prediction.dart';
import '../../domain/repositories/prediction_repository.dart';
import '../datasources/remote/prediction_api_service.dart';

class _CacheEntry<T> {
  final T data;
  final DateTime expiry;
  _CacheEntry(this.data, Duration ttl) : expiry = DateTime.now().add(ttl);
  bool get isExpired => DateTime.now().isAfter(expiry);
}

class PredictionRepositoryImpl implements PredictionRepository {
  final PredictionApiService remoteDataSource;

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
    try {
      final prediction = await remoteDataSource.getPredictionForFixture(
        fixtureId,
        homeTeam: homeTeam,
        awayTeam: awayTeam,
        league: league,
        refresh: refresh,
      );
      return Right(prediction);
    } on ServerException catch (e) {
      return Left(ServerFailure(e.message));
    } catch (e) {
      return Left(NetworkFailure('Prediction provider failed: $e'));
    }
  }

  @override
  Future<Either<Failure, List<MatchPrediction>>> getTodayPredictions({bool refresh = false}) async {
    try {
      final list = await remoteDataSource.getTodayPredictions(refresh: refresh);
      return Right(list);
    } on ServerException catch (e) {
      return Left(ServerFailure(e.message));
    } catch (e) {
      return Left(NetworkFailure('Prediction provider failed: $e'));
    }
  }
}
