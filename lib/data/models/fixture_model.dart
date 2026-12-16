import '../../domain/entities/fixture.dart';
import 'league_model.dart';
import 'team_model.dart';

class FixtureModel extends Fixture {
  const FixtureModel({
    required super.id,
    required super.referee,
    required super.timezone,
    required super.date,
    required super.timestamp,
    required super.statusLong,
    required super.statusShort,
    super.elapsed,
    required super.league,
    required super.homeTeam,
    required super.awayTeam,
    super.goalsHome,
    super.goalsAway,
    super.scoreHalftimeHome,
    super.scoreHalftimeAway,
    super.scoreFulltimeHome,
    super.scoreFulltimeAway,
  });

  factory FixtureModel.fromJson(Map<String, dynamic> json) {
    final fixture = json['fixture'] is Map ? json['fixture'] as Map : {};
    final league = json['league'] is Map ? json['league'] as Map : {};
    final teams = json['teams'] is Map ? json['teams'] as Map : {};
    final goals = json['goals'] is Map ? json['goals'] as Map : {};
    final score = json['score'] is Map ? json['score'] as Map : null;

    final fixtureId = (fixture['id'] as num?)?.toInt() ??
        int.tryParse(fixture['id']?.toString() ?? '');
    final homeTeam = teams['home'] is Map ? teams['home'] as Map : {};
    final awayTeam = teams['away'] is Map ? teams['away'] as Map : {};
    if (fixtureId == null ||
        fixtureId <= 0 ||
        (homeTeam['name']?.toString().trim().isEmpty ?? true) ||
        (awayTeam['name']?.toString().trim().isEmpty ?? true)) {
      throw const FormatException(
          'Fixture is missing a valid id or team participant.');
    }

    DateTime parsedDate;
    try {
      final ts = (fixture['timestamp'] as num?)?.toInt() ?? 0;
      final rawDate = fixture['date']?.toString();
      if (rawDate != null && rawDate.isNotEmpty) {
        final parsed = DateTime.tryParse(rawDate);
        if (parsed == null) {
          throw const FormatException('Fixture date is invalid.');
        }
        // If backend omitted 'Z'/offset on an ISO timestamp, treat it as UTC.
        final hasZone = rawDate.endsWith('Z') ||
            RegExp(r'[+-]\d{2}:?\d{2}$').hasMatch(rawDate);
        final utcDate = hasZone
            ? parsed.toUtc()
            : DateTime.utc(
                parsed.year,
                parsed.month,
                parsed.day,
                parsed.hour,
                parsed.minute,
                parsed.second,
              );
        parsedDate = utcDate.toLocal();
      } else if (ts > 0) {
        parsedDate = DateTime.fromMillisecondsSinceEpoch(ts * 1000, isUtc: true)
            .toLocal();
      } else {
        throw const FormatException('Fixture has no valid kickoff time.');
      }
    } on FormatException {
      rethrow;
    } catch (e) {
      throw FormatException('Could not parse fixture kickoff time: $e');
    }

    final status = fixture['status'] is Map ? fixture['status'] as Map : {};

    return FixtureModel(
      id: fixtureId,
      referee: fixture['referee']?.toString() ?? '',
      timezone: fixture['timezone']?.toString() ?? 'UTC',
      date: parsedDate,
      timestamp: fixture['timestamp'] ?? 0,
      statusLong: status['long']?.toString() ?? 'Not Started',
      statusShort: status['short']?.toString() ?? 'NS',
      elapsed: status['elapsed'] as int?,
      league: LeagueModel.fromJson(Map<String, dynamic>.from(league)),
      homeTeam: TeamModel.fromJson(Map<String, dynamic>.from(homeTeam)),
      awayTeam: TeamModel.fromJson(Map<String, dynamic>.from(awayTeam)),
      goalsHome: goals['home'] as int?,
      goalsAway: goals['away'] as int?,
      scoreHalftimeHome: score?['halftime']?['home'] as int?,
      scoreHalftimeAway: score?['halftime']?['away'] as int?,
      scoreFulltimeHome: score?['fulltime']?['home'] as int?,
      scoreFulltimeAway: score?['fulltime']?['away'] as int?,
    );
  }
}
