import 'package:equatable/equatable.dart';
import 'league.dart';
import 'team.dart';

class Fixture extends Equatable {
  final int id;
  final String referee;
  final String timezone;
  final DateTime date;
  final int timestamp;

  final String statusLong;
  final String statusShort;
  final int? elapsed;

  final League league;
  final Team homeTeam;
  final Team awayTeam;

  final int? goalsHome;
  final int? goalsAway;
  final int? scoreHalftimeHome;
  final int? scoreHalftimeAway;
  final int? scoreFulltimeHome;
  final int? scoreFulltimeAway;

  const Fixture({
    required this.id,
    required this.referee,
    required this.timezone,
    required this.date,
    required this.timestamp,
    required this.statusLong,
    required this.statusShort,
    this.elapsed,
    required this.league,
    required this.homeTeam,
    required this.awayTeam,
    this.goalsHome,
    this.goalsAway,
    this.scoreHalftimeHome,
    this.scoreHalftimeAway,
    this.scoreFulltimeHome,
    this.scoreFulltimeAway,
  });

  String get _normalizedStatus => statusShort.trim().toUpperCase();

  bool get isLive => const {
        '1H', 'HT', '2H', 'ET', 'BT', 'P', 'SUSP', 'INT', 'LIVE',
        'IN_PLAY', 'PAUSED', 'HALF_TIME', 'EXTRA_TIME', 'PEN_LIVE',
      }.contains(_normalizedStatus);

  bool get isFinished => const {
        'FT', 'AET', 'PEN', 'AWD', 'WO', 'FINISHED', 'MATCH FINISHED',
      }.contains(_normalizedStatus) ||
      statusLong.trim().toLowerCase() == 'match finished';

  bool get isUpcoming => const {
        'NS', 'TBD', 'SCHEDULED', 'TIMED', 'NOT STARTED',
      }.contains(_normalizedStatus) ||
      statusLong.trim().toLowerCase() == 'not started';

  @override
  List<Object?> get props => [
        id, referee, timezone, date, timestamp, statusLong, statusShort,
        elapsed, league, homeTeam, awayTeam, goalsHome, goalsAway,
      ];
}
