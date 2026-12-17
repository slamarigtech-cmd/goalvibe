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
    final isLive = fixture.isLive;
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      decoration: BoxDecoration(
        color: AppColors.cardBackground,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: isLive
              ? AppColors.primary.withOpacity(0.45)
              : AppColors.border,
          width: isLive ? 1.2 : 1,
        ),
        boxShadow: isLive
            ? [
                BoxShadow(
                  color: AppColors.primary.withOpacity(0.08),
                  blurRadius: 14,
                  offset: const Offset(0, 4),
                ),
              ]
            : null,
      ),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: BorderRadius.circular(16),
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
            padding: const EdgeInsets.all(14.0),
            child: Column(
              children: [
                _buildHeader(),
                const SizedBox(height: 14),
                _buildMatchRow(),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildHeader() {
    return Row(
      children: [
        if (fixture.league.logoUrl.isNotEmpty) ...[
          CachedNetworkImage(
            imageUrl: fixture.league.logoUrl,
            width: 18,
            height: 18,
            errorWidget: (context, url, error) => const Icon(Icons.sports_soccer, size: 18, color: Colors.grey),
          ),
          const SizedBox(width: 6),
        ],
        Expanded(
          child: Text(
            fixture.league.name,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(
              color: AppColors.textSecondary,
              fontSize: 11,
              fontWeight: FontWeight.bold,
            ),
          ),
        ),
        const SizedBox(width: 8),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
          decoration: BoxDecoration(
            color: fixture.isLive
                ? AppColors.accent.withOpacity(0.16)
                : Colors.white.withOpacity(0.05),
            borderRadius: BorderRadius.circular(20),
            border: Border.all(
              color: fixture.isLive
                  ? AppColors.accent.withOpacity(0.45)
                  : AppColors.border,
              width: 0.8,
            ),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (fixture.isLive) ...[
                Container(
                  width: 6,
                  height: 6,
                  decoration: const BoxDecoration(
                    color: AppColors.accent,
                    shape: BoxShape.circle,
                  ),
                ),
                const SizedBox(width: 5),
              ],
              Text(
                fixture.isLive ? "${fixture.elapsed ?? ''}'" : fixture.statusShort,
                style: TextStyle(
                  color: fixture.isLive ? AppColors.accent : AppColors.textSecondary,
                  fontWeight: FontWeight.w700,
                  fontSize: 11,
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildMatchRow() {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        Expanded(child: _buildTeam(fixture.homeTeam.name, fixture.homeTeam.logoUrl, true)),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 8.0),
          child: _buildScore(),
        ),
        Expanded(child: _buildTeam(fixture.awayTeam.name, fixture.awayTeam.logoUrl, false)),
      ],
    );
  }

  Widget _buildTeam(String name, String logo, bool isHome) {
    final crestUrl = logo.trim();
    final hasValidCrest =
        crestUrl.startsWith('https://') || crestUrl.startsWith('http://');
    final initials = name
        .trim()
        .split(RegExp(r'\\s+'))
        .where((part) => part.isNotEmpty)
        .take(2)
        .map((part) => part.substring(0, 1).toUpperCase())
        .join();

    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 48,
          height: 48,
          padding: const EdgeInsets.all(4),
          decoration: BoxDecoration(
            color: AppColors.surface,
            shape: BoxShape.circle,
            border: Border.all(color: AppColors.border),
          ),
          child: hasValidCrest
              ? CachedNetworkImage(
                  imageUrl: crestUrl,
                  fit: BoxFit.contain,
                  placeholder: (_, __) => const Icon(
                    Icons.shield_outlined,
                    size: 30,
                    color: AppColors.textMuted,
                  ),
                  errorWidget: (_, __, ___) => _crestFallback(initials),
                )
              : _crestFallback(initials),
        ),
        const SizedBox(height: 6),
        Text(
          name,
          textAlign: TextAlign.center,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          style: const TextStyle(
            color: AppColors.textPrimary,
            fontWeight: FontWeight.w600,
            fontSize: 12,
            height: 1.2,
          ),
        ),
      ],
    );
  }

  Widget _crestFallback(String initials) {
    return Center(
      child: initials.isEmpty
          ? const Icon(Icons.shield_outlined, color: AppColors.textMuted, size: 30)
          : Text(
              initials,
              style: const TextStyle(
                color: AppColors.textSecondary,
                fontSize: 14,
                fontWeight: FontWeight.w800,
              ),
            ),
    );
  }

  Widget _buildScore() {
    if (fixture.statusShort == 'NS') {
      return Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
        decoration: BoxDecoration(
          color: AppColors.surface,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: AppColors.border),
        ),
        child: Text(
          DateFormat('HH:mm').format(fixture.date.toLocal()),
          style: const TextStyle(
            color: AppColors.textPrimary,
            fontSize: 16,
            fontWeight: FontWeight.w700,
            fontFeatures: [FontFeature.tabularFigures()],
          ),
        ),
      );
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
      decoration: BoxDecoration(
        color: fixture.isLive
            ? AppColors.primary.withOpacity(0.14)
            : AppColors.surface,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(
          color: fixture.isLive
              ? AppColors.primary.withOpacity(0.45)
              : AppColors.border,
        ),
      ),
      child: Text(
        fixture.goalsHome != null && fixture.goalsAway != null
            ? '${fixture.goalsHome} - ${fixture.goalsAway}'
            : fixture.statusShort,
        style: TextStyle(
          color: fixture.isLive ? AppColors.primary : AppColors.textPrimary,
          fontSize: 19,
          fontWeight: FontWeight.w800,
          fontFeatures: const [FontFeature.tabularFigures()],
        ),
      ),
    );
  }
}
