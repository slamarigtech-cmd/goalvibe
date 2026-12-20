/// Stable GoalVibe sport IDs. These IDs are part of the mobile REST API
/// contract and are resolved to the currently selected provider server-side.
class GoalVibeSport {
  final int id;
  final String code;
  final String name;

  const GoalVibeSport(this.id, this.code, this.name);

  static const List<GoalVibeSport> all = [
    GoalVibeSport(1, 'football', 'Football'),
    GoalVibeSport(2, 'basketball', 'Basketball'),
    GoalVibeSport(3, 'tennis', 'Tennis'),
    GoalVibeSport(4, 'cricket', 'Cricket'),
    GoalVibeSport(5, 'baseball', 'Baseball'),
    GoalVibeSport(6, 'hockey', 'Hockey'),
    GoalVibeSport(7, 'rugby', 'Rugby'),
    GoalVibeSport(8, 'volleyball', 'Volleyball'),
    GoalVibeSport(9, 'motorsport', 'Motorsport'),
  ];

  static GoalVibeSport? byId(int id) {
    for (final sport in all) {
      if (sport.id == id) return sport;
    }
    return null;
  }

  static GoalVibeSport? byCode(String code) {
    for (final sport in all) {
      if (sport.code == code.toLowerCase()) return sport;
    }
    return null;
  }
}
