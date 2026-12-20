import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/constants/app_colors.dart';
import '../../domain/entities/player.dart';
import '../providers/backend_api_provider.dart';
import '../screens/player_detail/player_detail_screen.dart';

class LeagueScorersAndBracketsWidget extends ConsumerStatefulWidget {
  final int leagueId;

  const LeagueScorersAndBracketsWidget({super.key, required this.leagueId});

  @override
  ConsumerState<LeagueScorersAndBracketsWidget> createState() =>
      _LeagueScorersAndBracketsWidgetState();
}

class _LeagueScorersAndBracketsWidgetState
    extends ConsumerState<LeagueScorersAndBracketsWidget> {
  int _tabIndex = 0; // 0 = Top Scorers, 1 = Assists, 2 = Brackets
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _scorers = [];
  List<Map<String, dynamic>> _assists = [];
  Map<String, dynamic> _brackets = {};

  @override
  void initState() {
    super.initState();
    _loadData();
  }

  Future<void> _loadData() async {
    try {
      final api = ref.read(backendApiServiceProvider);
      final results = await Future.wait([
        api.getLeagueScorers(widget.leagueId),
        api.getLeagueBrackets(widget.leagueId),
      ]);
      final scorersData = results[0];
      final bracketsData = results[1];

      if (mounted) {
        setState(() {
          _scorers =
              (scorersData['scorers'] as List?)?.cast<Map<String, dynamic>>() ??
              [];
          _assists =
              (scorersData['assists'] as List?)?.cast<Map<String, dynamic>>() ??
              [];
          _brackets = bracketsData;
          _error = null;
          _loading = false;
        });
      }
    } catch (error) {
      if (mounted) {
        setState(() {
          _error = error.toString();
          _loading = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Padding(
        padding: EdgeInsets.all(24),
        child: Center(
          child: CircularProgressIndicator(color: AppColors.primary),
        ),
      );
    }

    if (_error != null) {
      return Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              'Competition data provider failed: $_error',
              style: const TextStyle(
                color: AppColors.textSecondary,
                fontSize: 12,
              ),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 8),
            TextButton(
              onPressed: () {
                setState(() => _loading = true);
                _loadData();
              },
              child: const Text('Retry'),
            ),
          ],
        ),
      );
    }

    return Container(
      margin: const EdgeInsets.all(16),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppColors.cardBackground,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              _TabChip(
                label: 'Top Scorers',
                selected: _tabIndex == 0,
                onTap: () => setState(() => _tabIndex = 0),
              ),
              const SizedBox(width: 8),
              _TabChip(
                label: 'Assists',
                selected: _tabIndex == 1,
                onTap: () => setState(() => _tabIndex = 1),
              ),
              const SizedBox(width: 8),
              _TabChip(
                label: 'Brackets',
                selected: _tabIndex == 2,
                onTap: () => setState(() => _tabIndex = 2),
              ),
            ],
          ),
          const SizedBox(height: 14),
          if (_tabIndex == 0) _buildLeadersList(_scorers, 'Goals'),
          if (_tabIndex == 1) _buildLeadersList(_assists, 'Assists'),
          if (_tabIndex == 2) _buildBracketsView(),
        ],
      ),
    );
  }

  Widget _buildLeadersList(List<Map<String, dynamic>> items, String statLabel) {
    if (items.isEmpty) {
      return Text(
        'No $statLabel data available for this competition yet.',
        style: const TextStyle(color: AppColors.textSecondary, fontSize: 12),
      );
    }
    return Column(
      children: items.take(10).map((p) {
        final playerId = int.tryParse(p['playerId']?.toString() ?? '');
        return Padding(
          padding: const EdgeInsets.symmetric(vertical: 6),
          child: InkWell(
            onTap: playerId == null
                ? null
                : () => Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) => PlayerDetailScreen(
                        player: Player(
                          id: playerId,
                          name: p['name']?.toString() ?? '',
                          photo: p['photo']?.toString() ?? '',
                        ),
                        teamName: p['team']?.toString() ?? '',
                        teamLogo: p['teamLogo']?.toString() ?? '',
                        includeRemoteProfile: true,
                      ),
                    ),
                  ),
            child: Row(
              children: [
                SizedBox(
                  width: 24,
                  child: Text(
                    '${p['rank']}',
                    style: const TextStyle(
                      color: AppColors.textSecondary,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '${p['name']}',
                        style: const TextStyle(
                          color: AppColors.textPrimary,
                          fontWeight: FontWeight.w600,
                          fontSize: 13,
                        ),
                      ),
                      Text(
                        '${p['team']}',
                        style: const TextStyle(
                          color: AppColors.textSecondary,
                          fontSize: 11,
                        ),
                      ),
                    ],
                  ),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 4,
                  ),
                  decoration: BoxDecoration(
                    color: AppColors.primary.withValues(alpha: 0.14),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Text(
                    '${p['value']} $statLabel',
                    style: const TextStyle(
                      color: AppColors.primary,
                      fontWeight: FontWeight.w700,
                      fontSize: 12,
                    ),
                  ),
                ),
              ],
            ),
          ),
        );
      }).toList(),
    );
  }

  Widget _buildBracketsView() {
    if (_brackets.isEmpty) {
      return const Text(
        'No tournament bracket rounds available.',
        style: TextStyle(color: AppColors.textSecondary, fontSize: 12),
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: _brackets.entries.map((entry) {
        final matches =
            (entry.value as List?)?.cast<Map<String, dynamic>>() ?? [];
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              entry.key,
              style: const TextStyle(
                color: AppColors.primary,
                fontWeight: FontWeight.w700,
                fontSize: 13,
              ),
            ),
            const SizedBox(height: 6),
            ...matches
                .take(6)
                .map(
                  (m) => Container(
                    margin: const EdgeInsets.only(bottom: 8),
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 8,
                    ),
                    decoration: BoxDecoration(
                      color: AppColors.surface,
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(color: AppColors.border),
                    ),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Expanded(
                          child: Text(
                            '${m['home']} vs ${m['away']}',
                            style: const TextStyle(
                              color: AppColors.textPrimary,
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ),
                        Text(
                          m['homeScore'] == null || m['awayScore'] == null
                              ? (m['status']?.toString() ?? '')
                              : '${m['homeScore']} - ${m['awayScore']}',
                          style: const TextStyle(
                            color: AppColors.primary,
                            fontWeight: FontWeight.w700,
                            fontSize: 12,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
            const SizedBox(height: 8),
          ],
        );
      }).toList(),
    );
  }
}

class _TabChip extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _TabChip({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
        decoration: BoxDecoration(
          color: selected ? AppColors.primary : AppColors.surface,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(
            color: selected ? AppColors.primary : AppColors.border,
          ),
        ),
        child: Text(
          label,
          style: TextStyle(
            color: selected ? Colors.black : AppColors.textSecondary,
            fontSize: 12,
            fontWeight: FontWeight.w700,
          ),
        ),
      ),
    );
  }
}
