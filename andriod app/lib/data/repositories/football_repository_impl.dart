import 'package:dartz/dartz.dart';
import 'package:intl/intl.dart';
import '../../core/errors/failures.dart';
import '../../core/errors/exceptions.dart';
import '../../domain/entities/fixture.dart';
import '../../domain/entities/statistic.dart';
import '../../domain/entities/lineup.dart';
import '../../domain/entities/standing.dart';
import '../../domain/entities/match_event.dart';
import '../../domain/repositories/football_repository.dart';
import '../datasources/remote/football_api_service.dart';

class FootballRepositoryImpl implements FootballRepository {
  final FootballApiService remoteDataSource;
  FootballRepositoryImpl(this.remoteDataSource);

  // ─── Live Fixtures ────────────────────────────────────────────────────────

  @override
  Future<Either<Failure, List<Fixture>>> getLiveFixtures() async {
    try {
      final fixtures = await remoteDataSource.getLiveFixtures();
      return Right(fixtures);
    } on ServerException catch (e) {
      return Left(ServerFailure(e.message));
    } catch (e) {
      return Left(NetworkFailure('Network Error: ${e.runtimeType}'));
    }
  }

  // ─── Fixtures by Date ─────────────────────────────────────────────────────

  @override
  Future<Either<Failure, List<Fixture>>> getFixturesByDate(
      DateTime date) async {
    final localStart = DateTime(date.year, date.month, date.day);
    final localEnd = DateTime(date.year, date.month, date.day, 23, 59, 59, 999);
    final dateStr = DateFormat('yyyy-MM-dd').format(localStart);
    try {
      // Query the configured GoalVibe provider for the user's local calendar day
      final utcStartStr = DateFormat('yyyy-MM-dd').format(localStart.toUtc());
      final utcEndStr = DateFormat('yyyy-MM-dd').format(localEnd.toUtc());

      final datesToFetch = <String>{dateStr, utcStartStr, utcEndStr}.toList();
      final results = await Future.wait(
        datesToFetch.map(remoteDataSource.getFixturesByDate),
      );

      final Map<int, Fixture> deduped = {};
      for (final list in results) {
        for (final f in list) {
          final localDate = f.date.toLocal();
          if (localDate.year == localStart.year &&
              localDate.month == localStart.month &&
              localDate.day == localStart.day) {
            deduped[f.id] = f;
          }
        }
      }

      final fixtures = deduped.values.toList()
        ..sort((a, b) => a.date.compareTo(b.date));

      return Right(fixtures);
    } on ServerException catch (e) {
      return Left(ServerFailure(e.message));
    } catch (e) {
      return Left(NetworkFailure('Network Error: ${e.runtimeType}'));
    }
  }

  // ─── Statistics ───────────────────────────────────────────────────────────

  @override
  Future<Either<Failure, List<Statistic>>> getFixtureStatistics(
      int fixtureId) async {
    try {
      final stats = await remoteDataSource.getFixtureStatistics(fixtureId);
      return Right(stats);
    } on ServerException catch (e) {
      return Left(ServerFailure(e.message));
    } catch (e) {
      return Left(NetworkFailure('Could not load match statistics: $e'));
    }
  }

  // ─── Lineups ──────────────────────────────────────────────────────────────

  @override
  Future<Either<Failure, List<Lineup>>> getFixtureLineups(int fixtureId) async {
    try {
      final lineups = await remoteDataSource.getFixtureLineups(fixtureId);
      return Right(lineups);
    } on ServerException catch (e) {
      return Left(ServerFailure(e.message));
    } catch (e) {
      return Left(NetworkFailure('Could not load lineups: $e'));
    }
  }

  // ─── Standings ────────────────────────────────────────────────────────────

  @override
  Future<Either<Failure, List<Standing>>> getLeagueStandings(
      int leagueId, int season) async {
    try {
      final standings =
          await remoteDataSource.getLeagueStandings(leagueId, season);
      return Right(standings);
    } on ServerException catch (e) {
      return Left(ServerFailure(e.message));
    } catch (e) {
      return Left(NetworkFailure('Could not load standings: $e'));
    }
  }

  // ─── Events / Timeline ────────────────────────────────────────────────────

  @override
  Future<Either<Failure, List<MatchEvent>>> getFixtureEvents(
      int fixtureId) async {
    try {
      final events = await remoteDataSource.getFixtureEvents(fixtureId);
      return Right(events);
    } on ServerException catch (e) {
      return Left(ServerFailure(e.message));
    } catch (e) {
      return Left(NetworkFailure('Could not load match events: $e'));
    }
  }

  // ─── Head to Head ─────────────────────────────────────────────────────────

  @override
  Future<Either<Failure, List<Fixture>>> getHeadToHead(
      int homeTeamId, int awayTeamId) async {
    try {
      final fixtures =
          await remoteDataSource.getHeadToHead(homeTeamId, awayTeamId);
      return Right(fixtures);
    } on ServerException catch (e) {
      return Left(ServerFailure(e.message));
    } catch (e) {
      return Left(NetworkFailure('Could not load head-to-head matches: $e'));
    }
  }
}

