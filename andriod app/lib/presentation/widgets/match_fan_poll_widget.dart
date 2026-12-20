import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:hive_flutter/hive_flutter.dart';
import '../../domain/entities/fixture.dart';
import '../providers/backend_api_provider.dart';

/// Fan poll totals are shared by the backend; Hive remembers the local vote.
class MatchFanPollWidget extends ConsumerStatefulWidget {
  final Fixture fixture;

  const MatchFanPollWidget({super.key, required this.fixture});

  @override
  ConsumerState<MatchFanPollWidget> createState() => _MatchFanPollWidgetState();
}

class _MatchFanPollWidgetState extends ConsumerState<MatchFanPollWidget> {
  static const _boxName = 'fan_polls';
  String? _selectedVote;
  bool _loading = true;
  bool _submitting = false;
  String? _error;
  Map<String, int> _poll = const {};

  @override
  void initState() {
    super.initState();
    _loadVote();
  }

  Future<void> _loadVote() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final box = await Hive.openBox(_boxName);
      final saved = box.get(widget.fixture.id.toString()) as String?;
      final poll = await ref
          .read(backendApiServiceProvider)
          .getFixturePoll(widget.fixture.id);
      if (mounted) {
        setState(() {
          _selectedVote = saved;
          _poll = _parsePoll(poll);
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

  Future<void> _castVote(String choice) async {
    setState(() {
      _submitting = true;
      _error = null;
    });
    try {
      final poll = await ref
          .read(backendApiServiceProvider)
          .submitFixturePollVote(widget.fixture.id, choice);
      final box = await Hive.openBox(_boxName);
      await box.put(widget.fixture.id.toString(), choice);
      if (mounted) {
        setState(() {
          _selectedVote = choice;
          _poll = _parsePoll(poll);
          _submitting = false;
        });
      }
    } catch (error) {
      if (mounted) {
        setState(() {
          _error = error.toString();
          _submitting = false;
        });
      }
    }
  }

  Map<String, int> _parsePoll(Map<String, dynamic> response) {
    final values = <String, int>{};
    for (final choice in const ['home', 'draw', 'away']) {
      final value = response[choice];
      if (value is! num || value < 0) {
        throw const FormatException(
          'Backend returned invalid fan poll totals.',
        );
      }
      values[choice] = value.round();
    }
    return values;
  }

  Map<String, int> _computePercentages() {
    final total = _poll.values.fold<int>(0, (sum, count) => sum + count);
    if (total == 0) return const {'home': 0, 'draw': 0, 'away': 0};
    return {
      for (final choice in const ['home', 'draw', 'away'])
        choice: ((_poll[choice]! * 100) / total).round(),
    };
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Padding(
        padding: EdgeInsets.all(16),
        child: Center(child: CircularProgressIndicator()),
      );
    }

    final percentages = _computePercentages();
    final hasVoted = _selectedVote != null;
    final colors = Theme.of(context).colorScheme;

    return Container(
      margin: const EdgeInsets.symmetric(vertical: 12),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: colors.surface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: colors.outlineVariant),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(6),
                decoration: BoxDecoration(
                  color: colors.primary.withValues(alpha: 0.14),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Icon(
                  Icons.poll_rounded,
                  color: colors.primary,
                  size: 18,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  'Fan Match Poll',
                  style: TextStyle(
                    color: colors.onSurface,
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
              if (hasVoted)
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 3,
                  ),
                  decoration: BoxDecoration(
                    color: colors.primary.withValues(alpha: 0.14),
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Text(
                    'Voted',
                    style: TextStyle(
                      color: colors.primary,
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            'Who will win this match? Tap to cast or update your vote.',
            style: TextStyle(color: colors.onSurfaceVariant, fontSize: 12),
          ),
          if (_error != null) ...[
            const SizedBox(height: 8),
            Text(
              'Poll request failed: $_error',
              style: TextStyle(color: colors.error, fontSize: 12),
            ),
            TextButton(onPressed: _loadVote, child: const Text('Retry')),
          ],
          const SizedBox(height: 14),
          Row(
            children: [
              Expanded(
                child: _PollOptionButton(
                  label: widget.fixture.homeTeam.name,
                  percentage: percentages['home']!,
                  isSelected: _selectedVote == 'home',
                  showResults: hasVoted,
                  isSubmitting: _submitting,
                  onTap: () => _castVote('home'),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _PollOptionButton(
                  label: 'Draw',
                  percentage: percentages['draw']!,
                  isSelected: _selectedVote == 'draw',
                  showResults: hasVoted,
                  isSubmitting: _submitting,
                  onTap: () => _castVote('draw'),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _PollOptionButton(
                  label: widget.fixture.awayTeam.name,
                  percentage: percentages['away']!,
                  isSelected: _selectedVote == 'away',
                  showResults: hasVoted,
                  isSubmitting: _submitting,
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
  final bool isSubmitting;
  final VoidCallback onTap;

  const _PollOptionButton({
    required this.label,
    required this.percentage,
    required this.isSelected,
    required this.showResults,
    required this.isSubmitting,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return GestureDetector(
      onTap: isSubmitting ? null : onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 220),
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 10),
        decoration: BoxDecoration(
          color: isSelected
              ? colors.primary.withValues(alpha: 0.16)
              : colors.surface,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: isSelected ? colors.primary : colors.outlineVariant,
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
                color: isSelected ? colors.primary : colors.onSurface,
                fontSize: 12,
                fontWeight: FontWeight.w600,
              ),
            ),
            if (showResults) ...[
              const SizedBox(height: 6),
              Text(
                '$percentage%',
                style: TextStyle(
                  color: isSelected ? colors.primary : colors.onSurfaceVariant,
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
