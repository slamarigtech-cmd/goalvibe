import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../domain/entities/match_prediction.dart';
import '../../providers/prediction_provider.dart';
import '../../../services/rewarded_ad_service.dart';

class PredictionCardWidget extends ConsumerStatefulWidget {
  final MatchPrediction prediction;
  final int fixtureId;

  const PredictionCardWidget({
    super.key,
    required this.prediction,
    required this.fixtureId,
  });

  @override
  ConsumerState<PredictionCardWidget> createState() =>
      _PredictionCardWidgetState();
}

class _PredictionCardWidgetState extends ConsumerState<PredictionCardWidget> {
  late final RewardedAdService _rewardedAdService;
  bool _isLoadingAd = false;

  @override
  void initState() {
    super.initState();
    _rewardedAdService = RewardedAdService();
    _rewardedAdService.loadRewardedAd();
  }

  @override
  void dispose() {
    _rewardedAdService.dispose();
    super.dispose();
  }

  void _unlockFullAnalysis() {
    setState(() => _isLoadingAd = true);

    _rewardedAdService.showRewardedAd(
      onRewardEarned: () {
        ref.read(unlockedPredictionsProvider.notifier).update((state) {
          final newState = Set<int>.from(state);
          newState.add(widget.fixtureId);
          return newState;
        });

        if (mounted) {
          setState(() => _isLoadingAd = false);
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: const Text('⭐ Full AI Tactical Analysis Unlocked!'),
              backgroundColor: Theme.of(context).colorScheme.primary,
              duration: Duration(seconds: 3),
            ),
          );
        }
      },
      onAdDismissed: () {
        if (mounted) {
          setState(() => _isLoadingAd = false);
        }
      },
      onAdUnavailable: () {
        if (mounted) {
          setState(() => _isLoadingAd = false);
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text('Rewarded video is unavailable. Please try again.'),
              duration: Duration(seconds: 3),
            ),
          );
        }
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final unlockedSet = ref.watch(unlockedPredictionsProvider);
    final isUnlocked = unlockedSet.contains(widget.fixtureId);
    final p = widget.prediction;
    final colors = Theme.of(context).colorScheme;

    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
      decoration: BoxDecoration(
        color: colors.surface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: colors.primary.withValues(alpha: 0.3),
          width: 1.2,
        ),
        boxShadow: [
          BoxShadow(
            color: colors.primary.withValues(alpha: 0.08),
            blurRadius: 16,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // ─── Header ───────────────────────────────────────────────
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            decoration: BoxDecoration(
              color: colors.surfaceContainerHighest,
              borderRadius: const BorderRadius.vertical(
                top: Radius.circular(15),
              ),
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.all(6),
                      decoration: BoxDecoration(
                        color: p.model == 'live-in-play-ai-engine'
                            ? Colors.redAccent.withValues(alpha: 0.2)
                            : colors.primary.withValues(alpha: 0.2),
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Icon(
                        p.model == 'live-in-play-ai-engine'
                            ? Icons.sensors
                            : Icons.smart_toy_rounded,
                        color: p.model == 'live-in-play-ai-engine'
                            ? Colors.redAccent
                            : colors.primary,
                        size: 18,
                      ),
                    ),
                    const SizedBox(width: 8),
                    Text(
                      p.model == 'live-in-play-ai-engine'
                          ? 'LIVE IN-PLAY AI FORECAST'
                          : (p.model == 'post-match-final-engine'
                                ? 'MATCH FINAL ANALYSIS'
                                : 'AI MATCH FORECAST'),
                      style: TextStyle(
                        color: p.model == 'live-in-play-ai-engine'
                            ? Colors.redAccent
                            : colors.onSurface,
                        fontSize: 12,
                        fontWeight: FontWeight.bold,
                        letterSpacing: 0.6,
                      ),
                    ),
                  ],
                ),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 4,
                  ),
                  decoration: BoxDecoration(
                    color: colors.primary.withValues(alpha: 0.15),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(
                      color: colors.primary.withValues(alpha: 0.4),
                      width: 1,
                    ),
                  ),
                  child: Text(
                    p.model == 'live-in-play-ai-engine'
                        ? 'LIVE'
                        : '${p.confidence}% Confidence',
                    style: TextStyle(
                      color: colors.primary,
                      fontSize: 11,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                ),
              ],
            ),
          ),

          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                // ─── Scoreline Forecast ────────────────────────────
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                  children: [
                    Expanded(
                      child: Text(
                        p.homeTeam,
                        textAlign: TextAlign.center,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          color: colors.onSurface,
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                    Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          p.model == 'live-in-play-ai-engine'
                              ? 'PROJECTED FT'
                              : (p.model == 'post-match-final-engine'
                                    ? 'FINAL'
                                    : 'PREDICTED FT'),
                          style: TextStyle(
                            color: p.model == 'live-in-play-ai-engine'
                                ? Colors.redAccent
                                : colors.primary,
                            fontSize: 10,
                            fontWeight: FontWeight.w700,
                            letterSpacing: 0.8,
                          ),
                        ),
                        const SizedBox(height: 3),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 16,
                            vertical: 8,
                          ),
                          decoration: BoxDecoration(
                            color: colors.surfaceContainerLowest,
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(
                              color: colors.primary.withValues(alpha: 0.5),
                              width: 1.5,
                            ),
                          ),
                          child: Text(
                            p.predictedScoreString,
                            style: TextStyle(
                              color: colors.primary,
                              fontSize: 22,
                              fontWeight: FontWeight.w900,
                              letterSpacing: 2,
                            ),
                          ),
                        ),
                      ],
                    ),
                    Expanded(
                      child: Text(
                        p.awayTeam,
                        textAlign: TextAlign.center,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          color: colors.onSurface,
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ],
                ),

                const SizedBox(height: 8),
                Center(
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 8.0),
                      child: Text(
                        'Expected Goals (xG): ${p.homeTeam} ${p.homeXg.toStringAsFixed(2)}  •  ${p.awayTeam} ${p.awayXg.toStringAsFixed(2)}',
                        style: TextStyle(
                          color: colors.onSurfaceVariant,
                          fontSize: 11,
                        ),
                      ),
                    ),
                  ),
                ),

                const SizedBox(height: 16),

                // ─── Probability Bar ──────────────────────────────
                ClipRRect(
                  borderRadius: BorderRadius.circular(8),
                  child: SizedBox(
                    height: 12,
                    child: Row(
                      children: [
                        Flexible(
                          flex: p.homeWinProb,
                          child: Container(color: colors.primary),
                        ),
                        Flexible(
                          flex: p.drawProb,
                          child: Container(color: const Color(0xFFF59E0B)),
                        ),
                        Flexible(
                          flex: p.awayWinProb,
                          child: Container(color: const Color(0xFF3B82F6)),
                        ),
                      ],
                    ),
                  ),
                ),

                const SizedBox(height: 8),

                // Probability Labels
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Expanded(
                      child: _buildProbLabel(
                        '${p.homeTeam} Win',
                        '${p.homeWinProb}%',
                        colors.primary,
                      ),
                    ),
                    const SizedBox(width: 4),
                    _buildProbLabel(
                      'Draw',
                      '${p.drawProb}%',
                      const Color(0xFFF59E0B),
                    ),
                    const SizedBox(width: 4),
                    Expanded(
                      child: _buildProbLabel(
                        '${p.awayTeam} Win',
                        '${p.awayWinProb}%',
                        const Color(0xFF3B82F6),
                      ),
                    ),
                  ],
                ),

                // ─── Form & Standings Strip (if available) ───────────
                if (p.homeForm.isNotEmpty ||
                    p.awayForm.isNotEmpty ||
                    p.homeRank != null ||
                    p.awayRank != null) ...[
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 8,
                    ),
                    decoration: BoxDecoration(
                      color: colors.surfaceContainerHighest,
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(color: colors.outlineVariant),
                    ),
                    child: Row(
                      children: [
                        Expanded(
                          child: _buildFormSide(
                            rank: p.homeRank,
                            form: p.homeForm,
                            alignRight: false,
                          ),
                        ),
                        Padding(
                          padding: EdgeInsets.symmetric(horizontal: 8),
                          child: Text(
                            'FORM',
                            style: TextStyle(
                              color: colors.onSurfaceVariant,
                              fontSize: 10,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                        ),
                        Expanded(
                          child: _buildFormSide(
                            rank: p.awayRank,
                            form: p.awayForm,
                            alignRight: true,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],

                // ─── Quick Goal Markets & Double Chance Strip ────────
                const SizedBox(height: 12),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  alignment: WrapAlignment.center,
                  children: [
                    _buildChip(
                      label: 'BTTS: ${p.bttsProb}%',
                      icon: Icons.sports_soccer,
                      color: p.bttsProb >= 55
                          ? colors.primary
                          : colors.onSurfaceVariant,
                    ),
                    _buildChip(
                      label: 'Over 1.5: ${p.over15Prob}%',
                      icon: Icons.bolt,
                      color: p.over15Prob >= 70
                          ? colors.primary
                          : colors.onSurfaceVariant,
                    ),
                    _buildChip(
                      label: 'Over 2.5: ${p.over25Prob}%',
                      icon: Icons.trending_up,
                      color: p.over25Prob >= 55
                          ? colors.primary
                          : colors.onSurfaceVariant,
                    ),
                    _buildChip(
                      label: p.homeWinProb >= p.awayWinProb
                          ? '1X: ${p.doubleChanceHomeOrDraw}%'
                          : 'X2: ${p.doubleChanceAwayOrDraw}%',
                      icon: Icons.shield_outlined,
                      color: const Color(0xFF3B82F6),
                    ),
                  ],
                ),

                const SizedBox(height: 14),
                Divider(color: colors.outlineVariant, height: 1),
                const SizedBox(height: 14),

                // ─── Key Factors ──────────────────────────────────
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Row(
                      children: [
                        Icon(
                          Icons.analytics_outlined,
                          color: colors.onSurfaceVariant,
                          size: 16,
                        ),
                        SizedBox(width: 6),
                        Text(
                          'Key Statistical Signals',
                          style: TextStyle(
                            color: colors.onSurface,
                            fontSize: 13,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ],
                    ),
                    Text(
                      p.confidenceTier,
                      style: TextStyle(
                        color: colors.primary,
                        fontSize: 10,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),

                // Always show first factor in free tier
                if (p.keyFactors.isNotEmpty)
                  _buildFactorRow(p.keyFactors.first),

                // Additional factors if unlocked
                if (isUnlocked) ...[
                  for (int i = 1; i < p.keyFactors.length; i++)
                    _buildFactorRow(p.keyFactors[i]),

                  if (p.keyMatchup.isNotEmpty ||
                      p.playerToWatch.isNotEmpty) ...[
                    const SizedBox(height: 10),
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: colors.surfaceContainerHighest,
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: colors.outlineVariant),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          if (p.keyMatchup.isNotEmpty)
                            Padding(
                              padding: const EdgeInsets.only(bottom: 6),
                              child: Row(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Icon(
                                    Icons.compare_arrows,
                                    color: Color(0xFFF59E0B),
                                    size: 15,
                                  ),
                                  const SizedBox(width: 6),
                                  Expanded(
                                    child: Text(
                                      'Key Duel: ${p.keyMatchup}',
                                      style: TextStyle(
                                        color: colors.onSurface,
                                        fontSize: 12,
                                        fontWeight: FontWeight.w600,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          if (p.playerToWatch.isNotEmpty)
                            Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Icon(
                                  Icons.star_outline,
                                  color: colors.primary,
                                  size: 15,
                                ),
                                const SizedBox(width: 6),
                                Expanded(
                                  child: Text(
                                    'Player to Watch: ${p.playerToWatch}',
                                    style: TextStyle(
                                      color: colors.onSurfaceVariant,
                                      fontSize: 12,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                        ],
                      ),
                    ),
                  ],

                  const SizedBox(height: 12),

                  // Tactical Insight
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: colors.surfaceContainerHighest,
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(
                        color: colors.primary.withValues(alpha: 0.2),
                      ),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Icon(
                              Icons.psychology,
                              color: colors.primary,
                              size: 16,
                            ),
                            SizedBox(width: 6),
                            Text(
                              'Tactical Breakdown',
                              style: TextStyle(
                                color: colors.primary,
                                fontSize: 12,
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 6),
                        Text(
                          p.tacticalInsight,
                          style: TextStyle(
                            color: colors.onSurfaceVariant,
                            fontSize: 12,
                            height: 1.4,
                          ),
                        ),
                      ],
                    ),
                  ),

                  const SizedBox(height: 12),

                  // Data Sources & Model Badges
                  Wrap(
                    spacing: 8,
                    runSpacing: 6,
                    children: [
                      if (p.dataSources.isNotEmpty)
                        for (final src in p.dataSources.take(4))
                          _buildChip(
                            label: src,
                            icon: Icons.verified_outlined,
                            color: const Color(0xFF3B82F6),
                          )
                      else
                        _buildChip(
                          label: p.model.contains('groq')
                              ? 'Groq Llama 3.3 AI'
                              : (p.model.contains('gemini')
                                    ? 'Gemini AI Verified'
                                    : 'Dixon-Coles Model'),
                          icon: Icons.verified,
                          color: const Color(0xFF3B82F6),
                        ),
                    ],
                  ),
                ] else ...[
                  // ─── Locked State (Rewarded Ad CTA) ───────────────
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: colors.surfaceContainerHighest,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(
                        color: Colors.amber.withValues(alpha: 0.3),
                      ),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Row(
                          children: [
                            Icon(
                              Icons.lock_outline,
                              color: Colors.amber,
                              size: 18,
                            ),
                            SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                'Full AI Tactical Analysis & Additional Signals',
                                style: TextStyle(
                                  color: colors.onSurface,
                                  fontSize: 12,
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 6),
                        Text(
                          'Unlock detailed match tactics, expected goals analysis, both-teams-to-score probabilities, and key duels.',
                          style: TextStyle(
                            color: colors.onSurfaceVariant,
                            fontSize: 11,
                          ),
                        ),
                        const SizedBox(height: 12),
                        ElevatedButton.icon(
                          onPressed: _isLoadingAd ? null : _unlockFullAnalysis,
                          icon: _isLoadingAd
                              ? SizedBox(
                                  width: 16,
                                  height: 16,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                    color: colors.onPrimary,
                                  ),
                                )
                              : const Icon(Icons.play_circle_fill, size: 18),
                          label: Text(
                            _isLoadingAd
                                ? 'Loading Video...'
                                : 'Watch Video to Unlock (Free)',
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                          style: ElevatedButton.styleFrom(
                            backgroundColor: colors.primary,
                            foregroundColor: colors.onPrimary,
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(8),
                            ),
                            padding: const EdgeInsets.symmetric(vertical: 10),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],

                const SizedBox(height: 12),

                // ─── Disclaimer ───────────────────────────────────
                Text(
                  p.disclaimer,
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    color: colors.onSurfaceVariant,
                    fontSize: 10,
                    fontStyle: FontStyle.italic,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildFormSide({
    int? rank,
    required String form,
    required bool alignRight,
  }) {
    final colors = Theme.of(context).colorScheme;
    final badges = form
        .split('-')
        .map((e) => e.trim())
        .where((e) => e.isNotEmpty)
        .take(5)
        .toList();

    final children = <Widget>[
      if (rank != null)
        Container(
          margin: EdgeInsets.only(
            right: alignRight ? 0 : 6,
            left: alignRight ? 6 : 0,
          ),
          padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 2),
          decoration: BoxDecoration(
            color: colors.outlineVariant,
            borderRadius: BorderRadius.circular(4),
          ),
          child: Text(
            '#$rank',
            style: TextStyle(
              color: colors.onSurface,
              fontSize: 10,
              fontWeight: FontWeight.bold,
            ),
          ),
        ),
      for (final b in badges)
        Container(
          width: 16,
          height: 16,
          margin: const EdgeInsets.symmetric(horizontal: 1.5),
          decoration: BoxDecoration(
            color: b == 'W'
                ? colors.primary
                : (b == 'D' ? const Color(0xFFF59E0B) : Colors.redAccent),
            borderRadius: BorderRadius.circular(3),
          ),
          alignment: Alignment.center,
          child: Text(
            b,
            style: TextStyle(
              color: colors.onPrimary,
              fontSize: 9,
              fontWeight: FontWeight.w900,
            ),
          ),
        ),
    ];

    return Row(
      mainAxisAlignment: alignRight
          ? MainAxisAlignment.end
          : MainAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: alignRight ? children.reversed.toList() : children,
    );
  }

  Widget _buildProbLabel(String title, String percent, Color color) {
    final colors = Theme.of(context).colorScheme;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 8,
          height: 8,
          decoration: BoxDecoration(color: color, shape: BoxShape.circle),
        ),
        const SizedBox(width: 4),
        Flexible(
          child: Text(
            '$title: ',
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(color: colors.onSurfaceVariant, fontSize: 11),
          ),
        ),
        Text(
          percent,
          style: TextStyle(
            color: color,
            fontSize: 11,
            fontWeight: FontWeight.bold,
          ),
        ),
      ],
    );
  }

  Widget _buildFactorRow(String text) {
    final colors = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            '• ',
            style: TextStyle(
              color: colors.primary,
              fontSize: 14,
              fontWeight: FontWeight.bold,
            ),
          ),
          Expanded(
            child: Text(
              text,
              style: TextStyle(
                color: colors.onSurfaceVariant,
                fontSize: 12,
                height: 1.3,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildChip({
    required String label,
    required IconData icon,
    required Color color,
  }) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: color.withValues(alpha: 0.3)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 12, color: color),
          const SizedBox(width: 4),
          Text(
            label,
            style: TextStyle(
              color: color,
              fontSize: 11,
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
      ),
    );
  }
}
