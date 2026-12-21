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
    final scheme = Theme.of(context).colorScheme;
    final live = fixture.isLive;
    final upcoming = fixture.isUpcoming;
    final scoreAvailable = fixture.goalsHome != null && fixture.goalsAway != null;
    final status = live
        ? (fixture.elapsed != null ? "${fixture.elapsed}'" : 'LIVE')
        : upcoming ? DateFormat('HH:mm').format(fixture.date.toLocal()) : fixture.statusShort;
    final cardSurface = scheme.surfaceContainer;
    final muted = scheme.onSurfaceVariant;

    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: live
              ? [const Color(0xFF17345C).withValues(alpha: 0.96), cardSurface, cardSurface]
              : [cardSurface, cardSurface, scheme.surfaceContainerHigh],
        ),
        borderRadius: BorderRadius.circular(22),
        border: Border.all(
          color: live ? const Color(0xFF42E8D0).withValues(alpha: 0.62) : scheme.outlineVariant,
          width: live ? 1.35 : 0.9,
        ),
        boxShadow: live
            ? [BoxShadow(color: const Color(0xFF087F78).withValues(alpha: 0.15), blurRadius: 22, offset: const Offset(0, 8))]
            : [BoxShadow(color: Colors.black.withValues(alpha: 0.025), blurRadius: 12, offset: const Offset(0, 4))],
      ),
      child: Material(
        color: Colors.transparent,
        borderRadius: BorderRadius.circular(20),
        child: InkWell(
          borderRadius: BorderRadius.circular(20),
          onTap: () => interstitialAdService.showAdWithFrequencyCap(
            onDismissed: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => MatchDetailScreen(fixture: fixture)),
            ),
          ),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(15, 14, 15, 14),
            child: Column(
              children: [
                Row(children: [
                  if (fixture.league.logoUrl.isNotEmpty)
                    ClipRRect(
                      borderRadius: BorderRadius.circular(6),
                      child: CachedNetworkImage(
                        imageUrl: fixture.league.logoUrl,
                        width: 20, height: 20, fit: BoxFit.contain,
                        errorWidget: (_, __, ___) => Icon(Icons.emoji_events_outlined, size: 17, color: muted),
                      ),
                    )
                  else
                    Icon(Icons.emoji_events_outlined, size: 17, color: muted),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(fixture.league.name, maxLines: 1, overflow: TextOverflow.ellipsis,
                      style: TextStyle(color: muted, fontSize: 11, fontWeight: FontWeight.w700)),
                  ),
                  if (live) ...[
                    Container(width: 7, height: 7, decoration: const BoxDecoration(color: AppColors.accent, shape: BoxShape.circle)),
                    const SizedBox(width: 6),
                  ],
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                    decoration: BoxDecoration(
                      color: live ? AppColors.accent.withValues(alpha: 0.14) : scheme.surfaceContainerHigh,
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(color: live ? AppColors.accent.withValues(alpha: 0.38) : scheme.outlineVariant),
                    ),
                    child: Text(status, style: TextStyle(
                      color: live ? AppColors.accent : scheme.onSurface,
                      fontSize: 10, fontWeight: FontWeight.w900,
                      fontFeatures: const [FontFeature.tabularFigures()],
                    )),
                  ),
                ]),
                const SizedBox(height: 18),
                Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
                  Expanded(child: _Team(team: fixture.homeTeam.name, logo: fixture.homeTeam.logoUrl)),
                  const SizedBox(width: 9),
                  Container(
                    constraints: const BoxConstraints(minWidth: 88),
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
                    decoration: BoxDecoration(
                      gradient: live
                          ? const LinearGradient(colors: [Color(0xFF123A58), Color(0xFF145B67)])
                          : null,
                      color: live ? null : scheme.surfaceContainerHigh,
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(color: live ? const Color(0xFF42E8D0).withValues(alpha: 0.38) : scheme.outlineVariant),
                    ),
                    child: Column(mainAxisSize: MainAxisSize.min, children: [
                      Text(
                        scoreAvailable ? '${fixture.goalsHome}  -  ${fixture.goalsAway}' : (upcoming ? 'VS' : '—'),
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          color: live ? Colors.white : scheme.onSurface, fontSize: live || !upcoming ? 25 : 17,
                          fontWeight: FontWeight.w900, letterSpacing: -0.7,
                          fontFeatures: const [FontFeature.tabularFigures()],
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        live ? 'IN PLAY' : upcoming ? DateFormat('d MMM').format(fixture.date.toLocal()) : 'FULL TIME',
                        style: TextStyle(color: live ? const Color(0xFF9BF5E7) : muted, fontSize: 9, fontWeight: FontWeight.w800, letterSpacing: 0.8),
                      ),
                    ]),
                  ),
                  const SizedBox(width: 9),
                  Expanded(child: _Team(team: fixture.awayTeam.name, logo: fixture.awayTeam.logoUrl)),
                ]),
                const SizedBox(height: 15),
                Divider(height: 1, color: scheme.outlineVariant),
                const SizedBox(height: 11),
                Row(children: [
                  Icon(live ? Icons.graphic_eq_rounded : Icons.sports_soccer_rounded,
                    size: 15, color: live ? scheme.primary : muted),
                  const SizedBox(width: 7),
                  Expanded(child: Text(
                    live ? 'Live match updates • Match centre' : upcoming ? 'Kick-off details • Match centre' : 'Match report • Statistics',
                    maxLines: 1, overflow: TextOverflow.ellipsis,
                    style: TextStyle(color: muted, fontSize: 10, fontWeight: FontWeight.w600),
                  )),
                  Icon(Icons.chevron_right_rounded, color: muted, size: 19),
                ]),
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
    final scheme = Theme.of(context).colorScheme;
    return Column(children: [
      Container(
        width: 50, height: 50, padding: const EdgeInsets.all(5),
        decoration: BoxDecoration(
          color: scheme.surfaceContainerHigh,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: scheme.outlineVariant),
        ),
        child: logo.isNotEmpty
            ? CachedNetworkImage(imageUrl: logo, fit: BoxFit.contain,
                errorWidget: (_, __, ___) => Icon(Icons.shield_outlined, color: scheme.onSurfaceVariant, size: 30))
            : Icon(Icons.shield_outlined, color: scheme.onSurfaceVariant, size: 30),
      ),
      const SizedBox(height: 8),
      Text(team, textAlign: TextAlign.center, maxLines: 2, overflow: TextOverflow.ellipsis,
        style: TextStyle(color: scheme.onSurface, fontSize: 11, height: 1.2, fontWeight: FontWeight.w800)),
    ]);
  }
}
