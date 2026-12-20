import '../../domain/entities/match_prediction.dart';

class MatchPredictionModel extends MatchPrediction {
  const MatchPredictionModel({
    required super.fixtureId,
    required super.homeTeam,
    required super.awayTeam,
    required super.predictedHomeScore,
    required super.predictedAwayScore,
    required super.homeWinProb,
    required super.drawProb,
    required super.awayWinProb,
    required super.homeXg,
    required super.awayXg,
    required super.confidence,
    required super.keyFactors,
    required super.tacticalInsight,
    required super.btts,
    required super.over25Goals,
    required super.model,
    required super.disclaimer,
    required super.generatedAt,
    super.homeForm,
    super.awayForm,
    super.homeRank,
    super.awayRank,
    super.bttsProb,
    super.over15Prob,
    super.over25Prob,
    super.keyMatchup,
    super.playerToWatch,
    super.dataSources,
  });

  factory MatchPredictionModel.fromJson(Map<String, dynamic> json) {
    final predScore = json['predictedScore'] as Map<String, dynamic>? ?? {};
    final probs = json['probabilities'] as Map<String, dynamic>? ?? {};
    final xg = json['xG'] as Map<String, dynamic>? ?? {};
    final bttsFlag = json['btts'] as bool? ?? false;
    final over25Flag = json['over25Goals'] as bool? ?? false;
    final fixtureId = (json['fixtureId'] as num?)?.toInt() ?? 0;
    final homeTeam = json['homeTeam']?.toString().trim() ?? '';
    final awayTeam = json['awayTeam']?.toString().trim() ?? '';
    final homeScore = (predScore['home'] as num?)?.toInt();
    final awayScore = (predScore['away'] as num?)?.toInt();
    if (fixtureId <= 0 || homeTeam.isEmpty || awayTeam.isEmpty ||
        homeScore == null || awayScore == null) {
      throw const FormatException('Prediction is missing a fixture, participants, or forecast score.');
    }

    return MatchPredictionModel(
      fixtureId: fixtureId,
      homeTeam: homeTeam,
      awayTeam: awayTeam,
      predictedHomeScore: homeScore,
      predictedAwayScore: awayScore,
      homeWinProb: (probs['homeWin'] as num?)?.toInt() ?? 45,
      drawProb: (probs['draw'] as num?)?.toInt() ?? 25,
      awayWinProb: (probs['awayWin'] as num?)?.toInt() ?? 30,
      homeXg: (xg['home'] as num?)?.toDouble() ?? 1.45,
      awayXg: (xg['away'] as num?)?.toDouble() ?? 1.15,
      confidence: (json['confidence'] as num?)?.toInt() ?? 75,
      keyFactors: (json['keyFactors'] as List<dynamic>?)
              ?.map((e) => e.toString())
              .toList() ??
          const [],
      tacticalInsight: json['tacticalInsight'] as String? ?? '',
      btts: bttsFlag,
      over25Goals: over25Flag,
      model: json['model'] as String? ?? 'dixon-coles-ai',
      disclaimer: json['disclaimer'] as String? ??
          'Predictions are AI-generated statistical estimates for informational and entertainment purposes only.',
      generatedAt: DateTime.tryParse(json['generatedAt']?.toString() ?? '') ??
          DateTime.now(),
      homeForm: json['homeForm']?.toString() ?? '',
      awayForm: json['awayForm']?.toString() ?? '',
      homeRank: (json['homeRank'] as num?)?.toInt(),
      awayRank: (json['awayRank'] as num?)?.toInt(),
      bttsProb: (json['bttsProb'] as num?)?.toInt() ?? (bttsFlag ? 62 : 38),
      over15Prob: (json['over15Prob'] as num?)?.toInt() ?? 74,
      over25Prob: (json['over25Prob'] as num?)?.toInt() ?? (over25Flag ? 60 : 40),
      keyMatchup: json['keyMatchup']?.toString() ?? '',
      playerToWatch: json['playerToWatch']?.toString() ?? '',
      dataSources: (json['dataSources'] as List<dynamic>?)
              ?.map((e) => e.toString())
              .toList() ??
          const [],
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'fixtureId': fixtureId,
      'homeTeam': homeTeam,
      'awayTeam': awayTeam,
      'predictedScore': {
        'home': predictedHomeScore,
        'away': predictedAwayScore,
      },
      'probabilities': {
        'homeWin': homeWinProb,
        'draw': drawProb,
        'awayWin': awayWinProb,
      },
      'xG': {
        'home': homeXg,
        'away': awayXg,
      },
      'confidence': confidence,
      'keyFactors': keyFactors,
      'tacticalInsight': tacticalInsight,
      'btts': btts,
      'over25Goals': over25Goals,
      'model': model,
      'disclaimer': disclaimer,
      'generatedAt': generatedAt.toIso8601String(),
      'homeForm': homeForm,
      'awayForm': awayForm,
      'homeRank': homeRank,
      'awayRank': awayRank,
      'bttsProb': bttsProb,
      'over15Prob': over15Prob,
      'over25Prob': over25Prob,
      'keyMatchup': keyMatchup,
      'playerToWatch': playerToWatch,
      'dataSources': dataSources,
    };
  }
}
