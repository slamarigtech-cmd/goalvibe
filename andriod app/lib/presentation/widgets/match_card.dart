import 'package:flutter/material.dart';
import 'package:cached_network_image/cached_network_image.dart';
import 'package:intl/intl.dart';
import '../../domain/entities/fixture.dart';
import '../../core/constants/app_colors.dart';
import '../screens/match_detail/match_detail_screen.dart';
import '../../main.dart';

class MatchCard extends StatelessWidget {
  final Fixture fixture;

  const MatchCard({super.key, required this.fixture});

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final live = fixture.isLive;
    final upcoming = fixture.isUpcoming;
    final scoreAvailable = fixture.goalsHome != null && fixture.goalsAway != null;
    final status = live
        ? (fixture.elapsed != null ? "${fixture.elapsed}'" : 'LIVE')
        : upcoming
            ? DateFormat('HH:mm').format(fixture.date.toLocal())
            : fixture.statusShort;

    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: live
              ? [
                  colors.primary.withValues(alpha: 0.14),
                  colors.surfaceContainer,
                  AppColors.cardBackground,
                ]
              : [
                  AppColors.cardBackground,
                  AppColors.cardBackground,
                  colors.surfaceContainerHigh.withValues(alpha: 0.72),
                ],
        ),
        borderRadius: BorderRadius.circular(19),
        border: Border.all(
          color: live ? colors.primary.withValues(alpha: 0.58) : colors.outline,
          width: live ? 1.25 : 0.85,
        ),
        boxShadow: live
            ? [BoxShadow(color: colors.primary.withValues(alpha: 0.12), blurRadius: 18, offset: const Offset(0, 6))]
            : null,
      ),
      child: Material(
        color: Colors.transparent,
        borderRadius: BorderRadius.circular(19),
        child: InkWell(
          borderRadius: BorderRadius.circular(19),
          onTap: () {
            interstitialAdService.showAdWithFrequencyCap(
              onDismissed: () {
                Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => MatchDetailScreen(fixture: fixture)),
                );
              },
            );
          },
          child: Padding(
            padding: const EdgeInsets.fromLTRB(14, 13, 14, 14),
            child: Column(
              children: [
                Row(
                  children: [
                    if (fixture.league.logoUrl.isNotEmpty)
                      ClipRRect(
                        borderRadius: BorderRadius.circular(5),
                        child: CachedNetworkImage(
                          imageUrl: fixture.league.logoUrl,
                          width: 19,
                          height: 19,
                          fit: BoxFit.contain,
                          errorWidget: (context, url, error) => const Icon(Icons.emoji_events_outlined, size: 17, color: colors.onSurfaceVariant),
                        ),
                      )
                    else
                      const Icon(Icons.emoji_events_outlined, size: 17, color: AppColors.textMuted),
                    const SizedBox(width: 7),
                    Expanded(
                      child: Text(
                        fixture.league.name,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(color: colors.onSurfaceVariant, fontSize: 11, fontWeight: FontWeight.w700),
                      ),
                    ),
                    if (live) ...[
                      Container(
                        width: 6,
                        height: 6,
                        decoration: const BoxDecoration(color: AppColors.accent, shape: BoxShape.circle),
                      ),
                      const SizedBox(width: 5),
                    ],
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
                      decoration: BoxDecoration(
                        color: live ? AppColors.accent.withValues(alpha: 0.13) : colors.surfaceContainerHigh,
                        borderRadius: BorderRadius.circular(20),
                        border: Border.all(color: live ? AppColors.accent.withValues(alpha: 0.35) : AppColors.border),
                      ),
                      child: Text(
                        status,
                        style: TextStyle(
                          color: live ? AppColors.accent : AppColors.textSecondary,
                          fontSize: 10,
                          fontWeight: FontWeight.w800,
                          fontFeatures: const [FontFeature.tabularFigures()],
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 17),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.center,
                  children: [
                    Expanded(child: _Team(team: fixture.homeTeam.name, logo: fixture.homeTeam.logoUrl)),
                    const SizedBox(width: 8),
                    Container(
                      constraints: const BoxConstraints(minWidth: 82),
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                      decoration: BoxDecoration(
                        color: live
                            ? AppColors.primary.withValues(alpha: 0.12)
                            : AppColors.surface.withValues(alpha: 0.72),
                        borderRadius: BorderRadius.circular(13),
                        border: Border.all(
                          color: live
                              ? AppColors.primary.withValues(alpha: 0.25)
                              : AppColors.border.withValues(alpha: 0.7),
                        ),
                      ),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            scoreAvailable ? '${fixture.goalsHome}  -  ${fixture.goalsAway}' : (upcoming ? 'VS' : '—'),
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              color: colors.onSurface,
                              fontSize: live || !upcoming ? 22 : 17,
                              fontWeight: FontWeight.w900,
                              letterSpacing: -0.6,
                              fontFeatures: const [FontFeature.tabularFigures()],
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            live ? 'IN PLAY' : upcoming ? DateFormat('d MMM').format(fixture.date.toLocal()) : 'FULL TIME',
                            style: const TextStyle(color: AppColors.textMuted, fontSize: 9, fontWeight: FontWeight.w800, letterSpacing: 0.8),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(child: _Team(team: fixture.awayTeam.name, logo: fixture.awayTeam.logoUrl)),
                  ],
                ),
                const SizedBox(height: 14),
                Container(height: 1, color: AppColors.border.withValues(alpha: 0.7)),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Icon(live ? Icons.graphic_eq_rounded : Icons.sports_soccer_rounded, size: 14, color: live ? AppColors.info : AppColors.textMuted),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Text(
                        live ? 'Follow live match updates' : upcoming ? 'Match centre and kickoff details' : 'View match report and statistics',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(color: AppColors.textMuted, fontSize: 10, fontWeight: FontWeight.w600),
                      ),
                    ),
                    const Icon(Icons.chevron_right_rounded, color: AppColors.textMuted, size: 18),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _Team extends StatelessWidget {
  final String team;
  final String logo;

  const _Team({required this.team, required this.logo});

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Container(
          width: 48,
          height: 48,
          padding: const EdgeInsets.all(5),
          decoration: BoxDecoration(
            color: AppColors.surface,
            borderRadius: BorderRadius.circular(15),
            border: Border.all(color: AppColors.border.withValues(alpha: 0.8)),
          ),
          child: logo.isNotEmpty
              ? CachedNetworkImage(
                  imageUrl: logo,
                  fit: BoxFit.contain,
                  errorWidget: (context, url, error) => const Icon(Icons.shield_outlined, color: AppColors.textMuted, size: 30),
                )
              : const Icon(Icons.shield_outlined, color: AppColors.textMuted, size: 30),
        ),
        const SizedBox(height: 8),
        Text(
          team,
          textAlign: TextAlign.center,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          style: const TextStyle(color: AppColors.textPrimary, fontSize: 11, height: 1.2, fontWeight: FontWeight.w700),
        ),
      ],
    );
  }
}
