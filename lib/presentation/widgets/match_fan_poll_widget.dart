import 'package:material_ui/material_ui.dart';
import 'package:hive_flutter/hive_flutter.dart';
import '../../core/constants/app_colors.dart';
import '../../domain/entities/fixture.dart';

/// Interactive Fan Match Poll ("Who Will Win?") persisted locally with Hive.
class MatchFanPollWidget extends StatefulWidget {
  final Fixture fixture;

  const MatchFanPollWidget({super.key, required this.fixture});

  @override
  State<MatchFanPollWidget> createState() => _MatchFanPollWidgetState();
}

class _MatchFanPollWidgetState extends State<MatchFanPollWidget> {
  static const _boxName = 'fan_polls';
  String? _selectedVote; // 'home', 'draw', 'away'
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _loadVote();
  }

  Future<void> _loadVote() async {
    final box = await Hive.openBox(_boxName);
    final saved = box.get(widget.fixture.id.toString()) as String?;
    if (mounted) {
      setState(() {
        _selectedVote = saved;
        _loading = false;
      });
    }
  }

  Future<void> _castVote(String choice) async {
    final box = await Hive.openBox(_boxName);
    await box.put(widget.fixture.id.toString(), choice);
    if (mounted) {
      setState(() => _selectedVote = choice);
    }
  }

  /// Deterministic baseline percentages seeded by fixture ID + user's vote.
  Map<String, int> _computePercentages() {
    final seed = widget.fixture.id % 100;
    int homeBase = 35 + (seed % 25); // 35..59
    int drawBase = 18 + (seed % 14); // 18..31
    int awayBase = 100 - homeBase - drawBase;

    if (_selectedVote == 'home') {
      homeBase += 4;
      awayBase = (awayBase - 2).clamp(5, 90);
      drawBase = 100 - homeBase - awayBase;
    } else if (_selectedVote == 'draw') {
      drawBase += 4;
      homeBase = (homeBase - 2).clamp(5, 90);
      awayBase = 100 - homeBase - drawBase;
    } else if (_selectedVote == 'away') {
      awayBase += 4;
      homeBase = (homeBase - 2).clamp(5, 90);
      drawBase = 100 - homeBase - awayBase;
    }

    return {'home': homeBase, 'draw': drawBase, 'away': awayBase};
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const SizedBox.shrink();

    final pct = _computePercentages();
    final hasVoted = _selectedVote != null;

    return Container(
      margin: const EdgeInsets.symmetric(vertical: 12),
      padding: const EdgeInsets.all(16),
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
              Container(
                padding: const EdgeInsets.all(6),
                decoration: BoxDecoration(
                  color: AppColors.primary.withValues(alpha: 0.14),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: const Icon(
                  Icons.poll_rounded,
                  color: AppColors.primary,
                  size: 18,
                ),
              ),
              const SizedBox(width: 10),
              const Expanded(
                child: Text(
                  'Fan Match Poll',
                  style: TextStyle(
                    color: AppColors.textPrimary,
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
              if (hasVoted)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(
                    color: AppColors.primary.withValues(alpha: 0.14),
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: const Text(
                    'Voted',
                    style: TextStyle(
                      color: AppColors.primary,
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 6),
          const Text(
            'Who will win this match? Tap to cast or update your vote.',
            style: TextStyle(
              color: AppColors.textSecondary,
              fontSize: 12,
            ),
          ),
          const SizedBox(height: 14),
          Row(
            children: [
              Expanded(
                child: _PollOptionButton(
                  label: widget.fixture.homeTeam.name,
                  percentage: pct['home']!,
                  isSelected: _selectedVote == 'home',
                  showResults: hasVoted,
                  onTap: () => _castVote('home'),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _PollOptionButton(
                  label: 'Draw',
                  percentage: pct['draw']!,
                  isSelected: _selectedVote == 'draw',
                  showResults: hasVoted,
                  onTap: () => _castVote('draw'),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _PollOptionButton(
                  label: widget.fixture.awayTeam.name,
                  percentage: pct['away']!,
                  isSelected: _selectedVote == 'away',
                  showResults: hasVoted,
                  onTap: () => _castVote('away'),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _PollOptionButton extends StatelessWidget {
  final String label;
  final int percentage;
  final bool isSelected;
  final bool showResults;
  final VoidCallback onTap;

  const _PollOptionButton({
    required this.label,
    required this.percentage,
    required this.isSelected,
    required this.showResults,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 220),
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 10),
        decoration: BoxDecoration(
          color: isSelected
              ? AppColors.primary.withValues(alpha: 0.16)
              : AppColors.surface,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: isSelected ? AppColors.primary : AppColors.border,
            width: isSelected ? 1.4 : 1,
          ),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              textAlign: TextAlign.center,
              style: TextStyle(
                color: isSelected ? AppColors.primary : AppColors.textPrimary,
                fontSize: 12,
                fontWeight: FontWeight.w600,
              ),
            ),
            if (showResults) ...[
              const SizedBox(height: 6),
              Text(
                '$percentage%',
                style: TextStyle(
                  color: isSelected ? AppColors.primary : AppColors.textSecondary,
                  fontSize: 14,
                  fontWeight: FontWeight.w800,
                  fontFeatures: const [FontFeature.tabularFigures()],
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
