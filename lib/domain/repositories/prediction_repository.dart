import 'package:dartz/dartz.dart';
import '../../core/errors/failures.dart';
import '../entities/match_prediction.dart';

abstract class PredictionRepository {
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
  });
  Future<Either<Failure, List<MatchPrediction>>> getTodayPredictions({bool refresh = false});
}
