import '../../domain/entities/lineup.dart';
import 'team_model.dart';

class LineupModel extends Lineup {
  const LineupModel({
    required super.team,
    required super.formation,
    required super.startXI,
    required super.substitutes,
    required super.coach,
  });

  factory LineupModel.fromJson(Map<String, dynamic> json) {
    final teamMap = json['team'] is Map
        ? Map<String, dynamic>.from(json['team'] as Map)
        : <String, dynamic>{};
    final coachMap = json['coach'] is Map
        ? Map<String, dynamic>.from(json['coach'] as Map)
        : <String, dynamic>{};
    final teamId = (teamMap['id'] as num?)?.toInt();
    final startList = json['startXI'];
    final subList = json['substitutes'];
    if (teamId == null ||
        teamId <= 0 ||
        teamMap['name']?.toString().trim().isEmpty == true ||
        startList is! List ||
        startList.isEmpty ||
        subList is! List ||
        startList.any((item) => item is! Map) ||
        subList.any((item) => item is! Map)) {
      throw const FormatException(
          'Lineup is missing verified team or player data.');
    }

    return LineupModel(
      team: TeamModel.fromJson(teamMap),
      formation: json['formation']?.toString() ?? '',
      startXI: startList.map((e) {
        final item = e as Map;
        final pMap = item['player'] is Map
            ? Map<String, dynamic>.from(item['player'] as Map)
            : Map<String, dynamic>.from(item);
        return PlayerModel.fromJson(pMap);
      }).toList(),
      substitutes: subList.map((e) {
        final item = e as Map;
        final pMap = item['player'] is Map
            ? Map<String, dynamic>.from(item['player'] as Map)
            : Map<String, dynamic>.from(item);
        return PlayerModel.fromJson(pMap);
      }).toList(),
      coach: CoachModel.fromJson(coachMap),
    );
  }
}

class PlayerModel extends Player {
  const PlayerModel({
    required super.id,
    required super.name,
    super.number,
    super.pos,
    super.grid,
  });

  factory PlayerModel.fromJson(Map<String, dynamic> json) {
    final id = (json['id'] as num?)?.toInt() ?? 0;
    final name = json['name']?.toString().trim() ?? '';
    if (id <= 0 || name.isEmpty) {
      throw const FormatException(
          'Lineup player is missing a verified id or name.');
    }
    return PlayerModel(
      id: id,
      name: name,
      number: (json['number'] as num?)?.toInt(),
      pos: json['pos']?.toString(),
      grid: json['grid']?.toString(),
    );
  }
}

class CoachModel extends Coach {
  const CoachModel({
    required super.id,
    required super.name,
    super.photo,
  });

  factory CoachModel.fromJson(Map<String, dynamic> json) {
    return CoachModel(
      id: (json['id'] as num?)?.toInt() ?? 0,
      name: json['name']?.toString() ?? '',
      photo: json['photo']?.toString(),
    );
  }
}
