import 'package:equatable/equatable.dart';

class MatchPrediction extends Equatable {
  final int fixtureId;
  final String homeTeam;
  final String awayTeam;
  final int predictedHomeScore;
  final int predictedAwayScore;
  final int homeWinProb;
  final int drawProb;
  final int awayWinProb;
  final double homeXg;
  final double awayXg;
  final int confidence;
  final List<String> keyFactors;
  final String tacticalInsight;
  final bool btts;
  final bool over25Goals;
  final String model;
  final String disclaimer;
  final DateTime generatedAt;

  // Enriched analytical fields
  final String homeForm;
  final String awayForm;
  final int? homeRank;
  final int? awayRank;
  final int bttsProb;
  final int over15Prob;
  final int over25Prob;
  final String keyMatchup;
  final String playerToWatch;
  final List<String> dataSources;

  const MatchPrediction({
    required this.fixtureId,
    required this.homeTeam,
    required this.awayTeam,
    required this.predictedHomeScore,
    required this.predictedAwayScore,
    required this.homeWinProb,
    required this.drawProb,
    required this.awayWinProb,
    required this.homeXg,
    required this.awayXg,
    required this.confidence,
    required this.keyFactors,
    required this.tacticalInsight,
    required this.btts,
    required this.over25Goals,
    required this.model,
    required this.disclaimer,
    required this.generatedAt,
    this.homeForm = '',
    this.awayForm = '',
    this.homeRank,
    this.awayRank,
    this.bttsProb = 50,
    this.over15Prob = 72,
    this.over25Prob = 48,
    this.keyMatchup = '',
    this.playerToWatch = '',
    this.dataSources = const [],
  });

  String get predictedScoreString => '$predictedHomeScore - $predictedAwayScore';

  int get doubleChanceHomeOrDraw => (homeWinProb + drawProb).clamp(0, 100);
  int get doubleChanceAwayOrDraw => (awayWinProb + drawProb).clamp(0, 100);

  String get favoriteOutcome {
    if (homeWinProb > awayWinProb && homeWinProb > drawProb) {
      return '$homeTeam Win ($homeWinProb%)';
    } else if (awayWinProb > homeWinProb && awayWinProb > drawProb) {
      return '$awayTeam Win ($awayWinProb%)';
    } else {
      return 'Draw ($drawProb%)';
    }
  }

  String get confidenceTier {
    if (confidence >= 80) return 'High Confidence';
    if (confidence >= 68) return 'Strong Signal';
    return 'Competitive Matchup';
  }

  @override
  List<Object?> get props => [
        fixtureId,
        homeTeam,
        awayTeam,
        predictedHomeScore,
        predictedAwayScore,
        homeWinProb,
        drawProb,
        awayWinProb,
        homeXg,
        awayXg,
        confidence,
        keyFactors,
        tacticalInsight,
        btts,
        over25Goals,
        model,
        disclaimer,
        generatedAt,
        homeForm,
        awayForm,
        homeRank,
        awayRank,
        bttsProb,
        over15Prob,
        over25Prob,
        keyMatchup,
        playerToWatch,
        dataSources,
      ];
}
