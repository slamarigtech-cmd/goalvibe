import 'dart:async';
import 'package:flutter/material.dart';
import 'package:cached_network_image/cached_network_image.dart';
import '../../../domain/entities/fixture.dart';
import '../../../core/constants/app_colors.dart';
import 'tabs/overview_tab.dart';
import 'tabs/stats_tab.dart';
import 'tabs/lineups_tab.dart';
import 'tabs/h2h_tab.dart';
import 'match_extra_tabs.dart';
import '../live_tv/video_player_screen.dart';
import '../../providers/favorites_provider.dart';
import '../../providers/fixture_detail_provider.dart';
import '../../../data/datasources/local/favorites_service.dart';
import '../../../services/notification_service.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../widgets/banner_ad_widget.dart';

class MatchDetailScreen extends ConsumerStatefulWidget {
  final Fixture fixture;
  final int initialTabIndex;

  const MatchDetailScreen({
    super.key,
    required this.fixture,
    this.initialTabIndex = 0,
  });

  @override
  ConsumerState<MatchDetailScreen> createState() => _MatchDetailScreenState();
}

class _MatchDetailScreenState extends ConsumerState<MatchDetailScreen> with SingleTickerProviderStateMixin {
  late TabController _tabController;
  Timer? _liveRefreshTimer;
  int _liveTickCount = 0;
  bool _hasSeededRedCards = false;
  final Set<String> _notifiedRedCards = <String>{};

  @override
  void initState() {
    super.initState();
    _tabController = TabController(
      length: 8,
      vsync: this,
      initialIndex: widget.initialTabIndex.clamp(0, 7),
    );
    if (widget.fixture.isLive) {
      _startLiveRefreshTimer();
    }
  }

  void _startLiveRefreshTimer() {
    _liveRefreshTimer = Timer.periodic(const Duration(seconds: 6), (_) {
      if (mounted) {
        _liveTickCount++;
        ref.invalidate(fixtureEventsProvider(widget.fixture.id));
        ref.invalidate(fixtureStatisticsProvider(widget.fixture.id));
        // Only refresh lineups every ~60s so LineupsTab does not flicker or reset
        if (_liveTickCount % 10 == 0) {
          ref.invalidate(fixtureLineupsProvider(widget.fixture.id));
        }
      }
    });
  }

  @override
  void dispose() {
    _liveRefreshTimer?.cancel();
    _tabController.dispose();
    super.dispose();
  }

  void _openLiveStream(BuildContext context) {
    final title = '${widget.fixture.homeTeam.name} vs ${widget.fixture.awayTeam.name}';
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => VideoPlayerScreen(
          title: title,
          matchQuery: '${widget.fixture.homeTeam.name} vs ${widget.fixture.awayTeam.name} live stream',
        ),
      ),
    );
  }

  Widget _teamBadge(String name, String logo) {
    final colors = Theme.of(context).colorScheme;
    return Expanded(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: 58,
            height: 58,
            padding: const EdgeInsets.all(7),
            decoration: BoxDecoration(
              color: const Color(0xFF172747),
              borderRadius: BorderRadius.circular(18),
              border: Border.all(color: AppColors.info.withValues(alpha: 0.25)),
            ),
            child: logo.isNotEmpty
                ? CachedNetworkImage(
                    imageUrl: logo,
                    fit: BoxFit.contain,
                    errorWidget: (_, __, ___) => const Icon(Icons.shield_outlined, color: AppColors.textMuted, size: 34),
                  )
                : const Icon(Icons.shield_outlined, color: AppColors.textMuted, size: 34),
          ),
          const SizedBox(height: 8),
          Text(
            name,
            textAlign: TextAlign.center,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(color: Colors.white, fontSize: 12, height: 1.2, fontWeight: FontWeight.w800),
          ),
        ],
      ),
    );
  }

  Widget _buildScoreboardHero() {
    final fixture = widget.fixture;
    final live = fixture.isLive;
    final upcoming = fixture.isUpcoming;
    final hasScore = fixture.goalsHome != null && fixture.goalsAway != null;
    final status = live
        ? (fixture.elapsed != null ? "${fixture.elapsed}'" : 'LIVE NOW')
        : upcoming
            ? 'UPCOMING FIXTURE'
            : fixture.statusShort;

    return Container(
      margin: const EdgeInsets.fromLTRB(14, 12, 14, 8),
      padding: const EdgeInsets.fromLTRB(15, 16, 15, 13),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [Color(0xFF1D45B8), Color(0xFF10244C), Color(0xFF0D1833)],
        ),
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: AppColors.info.withValues(alpha: 0.22)),
        boxShadow: [
          BoxShadow(color: AppColors.primary.withValues(alpha: 0.13), blurRadius: 20, offset: const Offset(0, 7)),
        ],
      ),
      child: Column(
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  fixture.league.name.toUpperCase(),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(color: Color(0xFFC4D7FF), fontSize: 10, fontWeight: FontWeight.w800, letterSpacing: 0.9),
                ),
              ),
              if (live)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
                  decoration: BoxDecoration(color: AppColors.accent.withValues(alpha: 0.18), borderRadius: BorderRadius.circular(20)),
                  child: const Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(Icons.circle, color: Color(0xFFFF6681), size: 6),
                      SizedBox(width: 5),
                      Text('LIVE', style: TextStyle(color: Color(0xFFFF9AAC), fontSize: 9, fontWeight: FontWeight.w900, letterSpacing: 0.8)),
                    ],
                  ),
                )
              else
                Text(status, style: const TextStyle(color: Color(0xFFB8C9E9), fontSize: 9, fontWeight: FontWeight.w800, letterSpacing: 0.7)),
            ],
          ),
          const SizedBox(height: 17),
          Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              _teamBadge(fixture.homeTeam.name, fixture.homeTeam.logoUrl),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 8),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      hasScore ? '${fixture.goalsHome} - ${fixture.goalsAway}' : (upcoming ? 'VS' : '—'),
                      style: const TextStyle(color: Colors.white, fontSize: 27, fontWeight: FontWeight.w900, letterSpacing: -0.8, fontFeatures: [FontFeature.tabularFigures()]),
                    ),
                    const SizedBox(height: 5),
                    Text(
                      live ? (fixture.elapsed != null ? "${fixture.elapsed}'" : 'IN PLAY') : upcoming ? 'KICK-OFF' : 'FULL TIME',
                      style: const TextStyle(color: Color(0xFF9EB8E8), fontSize: 9, fontWeight: FontWeight.w800, letterSpacing: 0.8),
                    ),
                  ],
                ),
              ),
              _teamBadge(fixture.awayTeam.name, fixture.awayTeam.logoUrl),
            ],
          ),
          const SizedBox(height: 13),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
            decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.07), borderRadius: BorderRadius.circular(10)),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(live ? Icons.graphic_eq_rounded : Icons.sports_soccer_rounded, color: AppColors.info, size: 14),
                const SizedBox(width: 6),
                Text(
                  live ? 'Live match centre • Auto refresh enabled' : upcoming ? 'Match centre • Follow the action' : 'Match centre • Match completed',
                  style: const TextStyle(color: Color(0xFFD1DFFF), fontSize: 10, fontWeight: FontWeight.w600),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final favorites = ref.watch(favoritesProvider);
    final matchEventsAsync = ref.watch(fixtureEventsProvider(widget.fixture.id));
    matchEventsAsync.whenData((events) {
      final redCards = events.where((event) => event.isRedCard).toList();
      if (!_hasSeededRedCards) {
        _notifiedRedCards.addAll(redCards.map((event) => '${event.elapsed}-${event.teamId}-${event.playerId ?? event.playerName}'));
        _hasSeededRedCards = true;
      } else if (FavoritesService().areNotificationsEnabled() && FavoritesService().areRedCardAlertsEnabled()) {
        for (final event in redCards) {
          final key = '${event.elapsed}-${event.teamId}-${event.playerId ?? event.playerName}';
          if (_notifiedRedCards.add(key)) {
            WidgetsBinding.instance.addPostFrameCallback((_) {
              if (!mounted) return;
              NotificationService().showInstantAlert(
                id: widget.fixture.id + event.elapsed + event.teamId,
                title: 'RED CARD • ${event.teamName}',
                body: '${event.playerName} sent off at ${event.elapsed}\' in ${widget.fixture.homeTeam.name} vs ${widget.fixture.awayTeam.name}.',
                payload: 'match|${widget.fixture.id}|${widget.fixture.homeTeam.name}|${widget.fixture.awayTeam.name}|${widget.fixture.goalsHome ?? ''}|${widget.fixture.goalsAway ?? ''}|${widget.fixture.statusShort}|0',
              );
            });
          }
        }
      }
    });
    final isFavorite = favorites.contains(widget.fixture.homeTeam.id) ||
        favorites.contains(widget.fixture.awayTeam.id);

    return Scaffold(
      appBar: AppBar(
        title: Text(
          '${widget.fixture.homeTeam.name} vs ${widget.fixture.awayTeam.name}',
          style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
        ),
        centerTitle: true,
        backgroundColor: Theme.of(context).colorScheme.surface,
        actions: [
          if (widget.fixture.isLive)
            IconButton(
              icon: const Icon(Icons.live_tv, color: Colors.redAccent),
              tooltip: 'Watch Live Stream',
              onPressed: () => _openLiveStream(context),
            ),
          IconButton(
            icon: Icon(isFavorite ? Icons.star : Icons.star_border),
            color: isFavorite ? AppColors.primary : Colors.grey,
            tooltip: isFavorite ? 'Remove reminder' : 'Set kickoff reminder',
            onPressed: () {
              ref.read(favoritesProvider.notifier).toggleFavorite(widget.fixture.homeTeam.id);
              final willBeFav = !isFavorite;
              if (willBeFav) {
                if (!widget.fixture.isLive && !widget.fixture.isFinished) {
                  NotificationService().scheduleMatchKickoffReminder(
                    matchId: widget.fixture.id,
                    homeTeam: widget.fixture.homeTeam.name,
                    awayTeam: widget.fixture.awayTeam.name,
                    kickoffTime: widget.fixture.date,
                  );
                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(
                      content: Text('Match reminder set for ${widget.fixture.homeTeam.name} vs ${widget.fixture.awayTeam.name}!'),
                      duration: const Duration(seconds: 2),
                    ),
                  );
                } else {
                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(
                      content: Text('Added ${widget.fixture.homeTeam.name} to favorites'),
                      duration: const Duration(seconds: 2),
                    ),
                  );
                }
              } else {
                NotificationService().cancelMatchReminder(widget.fixture.id);
              }
            },
          ),
        ],
        bottom: TabBar(
          controller: _tabController,
          indicatorColor: Theme.of(context).colorScheme.primary,
          labelColor: Theme.of(context).colorScheme.primary,
          unselectedLabelColor: Theme.of(context).colorScheme.onSurfaceVariant,
          isScrollable: true,
          tabAlignment: TabAlignment.start,
          tabs: const [
            Tab(text: 'Info'),
            Tab(text: 'Stats'),
            Tab(text: 'Lineup'),
            Tab(text: 'Table'),
            Tab(text: 'H2H'),
            Tab(text: 'Summary'),
            Tab(text: 'News'),
            Tab(text: 'Commentary'),
          ],
        ),
      ),
      bottomNavigationBar: const BannerAdWidget(),
      floatingActionButton: widget.fixture.isLive
          ? FloatingActionButton.extended(
              backgroundColor: AppColors.accent,
              icon: const Icon(Icons.play_circle_fill, color: Colors.white),
              label: const Text(
                'WATCH LIVE',
                style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, letterSpacing: 1),
              ),
              onPressed: () => _openLiveStream(context),
            )
          : null,
      body: Column(
        children: [
          _buildScoreboardHero(),
          Expanded(
            child: TabBarView(
              controller: _tabController,
              children: [
                OverviewTab(fixture: widget.fixture), // Info
                StatsTab(fixture: widget.fixture),      // Stats
                LineupsTab(fixture: widget.fixture),    // Lineup
                MatchStandingsTab(fixture: widget.fixture), // Table
                H2HTab(fixture: widget.fixture),        // H2H
                OverviewTab(fixture: widget.fixture),   // Summary
                MatchNewsTab(fixture: widget.fixture),  // News
                MatchCommentaryTab(fixture: widget.fixture), // Commentary
              ],
            ),
          ),
        ],
      ),
    );
  }
}
