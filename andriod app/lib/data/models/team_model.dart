import '../../domain/entities/team.dart';

class TeamModel extends Team {
  const TeamModel({
    required super.id,
    required super.name,
    required super.logoUrl,
    super.winner,
  });

  factory TeamModel.fromJson(Map<String, dynamic> json) {
    final rawId = json['id'];
    final int parsedId = rawId is num
        ? rawId.toInt()
        : (int.tryParse(rawId?.toString() ?? '') ?? 0);

    return TeamModel(
      id: parsedId,
      name: json['name']?.toString() ?? 'Unknown Team',
      logoUrl: json['logo']?.toString() ?? '',
      winner: json['winner'] is bool ? json['winner'] as bool : null,
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'name': name,
      'logo': logoUrl,
      'winner': winner,
    };
  }
}
