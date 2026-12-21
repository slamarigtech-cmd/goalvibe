import 'dart:async';
import 'dart:ui' show FontFeature;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../providers/fixture_provider.dart';
import '../../providers/favorites_provider.dart';
import '../../widgets/match_card.dart';
import '../../../core/constants/app_colors.dart';
import '../../widgets/banner_ad_widget.dart';
import '../../../domain/entities/fixture.dart';
import '../search/search_screen.dart';
import '../predictions/predictions_screen.dart';
import '../premium/remove_ads_screen.dart';

enum _MatchListMode { live, upcoming, results }

class HomeScreen extends ConsumerStatefulWidget {
  const HomeScreen({super.key});

  @override
  ConsumerState<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends ConsumerState<HomeScreen>
    with AutomaticKeepAliveClientMixin {
  static const int _pastDays = 7;
  static const int _totalDays = 35; // 5 full weeks of fixtures
  int _selectedDateIndex = _pastDays; // Today is at index 7
  DateTime? _customDate;
  _MatchListMode _selectedMode = _MatchListMode.live;
  bool _followingOnly = false;
  late final DateTime _baseDate;
  late final ScrollController _dateScrollController;

  @override
  bool get wantKeepAlive => true; // Keep state when switching tabs

  @override
  void initState() {
    super.initState();
    final now = DateTime.now();
    _baseDate = DateTime(now.year, now.month, now.day);
    _dateScrollController = ScrollController();

    // Auto-scroll to Today on load
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _scrollToDateIndex(_selectedDateIndex, animate: false);
    });
  }

  @override
  void dispose() {
    _dateScrollController.dispose();
    super.dispose();
  }

  void _scrollToDateIndex(int index, {bool animate = true}) {
    if (!_dateScrollController.hasClients) return;
    const itemWidth = 66.0;
    final screenWidth = MediaQuery.of(context).size.width;
    final targetOffset =
        (index * itemWidth) - (screenWidth / 2) + (itemWidth / 2);
    final clamped = targetOffset.clamp(
      0.0,
      _dateScrollController.position.maxScrollExtent,
    );
    if (animate) {
      _dateScrollController.animateTo(
        clamped,
        duration: const Duration(milliseconds: 300),
        curve: Curves.easeInOut,
      );
    } else {
      _dateScrollController.jumpTo(clamped);
    }
  }

  DateTime _getDateForIndex(int index) =>
      _baseDate.add(Duration(days: index - _pastDays));
  DateTime get _selectedDate => _selectedDateIndex == -1
      ? _customDate!
      : _getDateForIndex(_selectedDateIndex);
  String get _selectedDateString =>
      DateFormat('yyyy-MM-dd').format(_selectedDate);

  void _refresh() {
    ref.read(liveFixturesProvider.notifier).fetchLiveFixtures();
    ref.invalidate(fixturesByDateProvider(_selectedDateString));
  }

  Future<void> _pickDate(BuildContext context) async {
    final picked = await showDatePicker(
      context: context,
      initialDate: _selectedDate,
      firstDate: DateTime(2023),
      lastDate: DateTime(2030),
    );

    if (picked != null) {
      final pickedDate = DateTime(picked.year, picked.month, picked.day);
      final diff = pickedDate.difference(_baseDate).inDays;
      final targetIndex = diff + _pastDays;

      if (targetIndex >= 0 && targetIndex < _totalDays) {
        setState(() {
          _selectedDateIndex = targetIndex;
          _customDate = null;
        });
        _scrollToDateIndex(targetIndex);
      } else {
        setState(() {
          _selectedDateIndex = -1;
          _customDate = pickedDate;
        });
      }
      ref.invalidate(
        fixturesByDateProvider(DateFormat('yyyy-MM-dd').format(pickedDate)),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);

    final liveAsync = ref.watch(liveFixturesProvider);
    final fixturesAsync = ref.watch(
      fixturesByDateProvider(_selectedDateString),
    );
    final liveCount = liveAsync.value?.length ?? 0;
    final followedTeamIds = ref.watch(favoritesProvider).toSet();

    return Scaffold(
      appBar: AppBar(
        title: const Text(
          'GoalVibe',
          style: TextStyle(
            fontWeight: FontWeight.bold,
            fontSize: 18,
            letterSpacing: 0.5,
          ),
        ),
        actions: [
          IconButton(
            icon: Container(
              padding: const EdgeInsets.all(6),
              decoration: BoxDecoration(
                color: AppColors.gold.withValues(alpha: 0.16),
                shape: BoxShape.circle,
                border: Border.all(
                  color: AppColors.gold.withValues(alpha: 0.55),
                ),
              ),
              child: const Icon(
                Icons.workspace_premium_rounded,
                color: AppColors.gold,
                size: 18,
              ),
            ),
            tooltip: 'Remove Ads / Go Pro',
            onPressed: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const RemoveAdsScreen()),
            ),
          ),
          IconButton(
            icon: const Icon(Icons.smart_toy_rounded, color: AppColors.primary),
            tooltip: 'AI Match Predictions',
            onPressed: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const PredictionsScreen()),
            ),
          ),
          IconButton(
            icon: const Icon(Icons.search),
            tooltip: 'Search Teams & Matches',
            onPressed: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const SearchScreen()),
            ),
          ),
          IconButton(
            icon: const Icon(Icons.calendar_month),
            tooltip: 'Choose Date',
            onPressed: () => _pickDate(context),
          ),
        ],
      ),
      body: Column(
        children: [
          const BannerAdWidget(),
          _buildWelcomeHeader(liveCount, followedTeamIds.length),
          _buildFollowingFilter(followedTeamIds.length),
          _buildFilterAndDateBar(liveAsync.value?.length ?? 0, fixturesAsync),
          Expanded(
            child: _selectedMode == _MatchListMode.live
                ? _buildLiveSection(liveAsync)
                : _buildDateSection(fixturesAsync),
          ),
        ],
      ),
    );
  }

  Widget _buildWelcomeHeader(int liveCount, int followedCount) {
    final today = DateFormat('EEEE, d MMMM').format(DateTime.now());
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final muted = Colors.white.withValues(alpha: 0.72);
    return Container(
      margin: const EdgeInsets.fromLTRB(16, 8, 16, 8),
      padding: const EdgeInsets.fromLTRB(18, 17, 18, 17),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [Color(0xFF102B68), Color(0xFF174DA8), Color(0xFF087F91)],
        ),
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: Colors.white.withValues(alpha: 0.14)),
        boxShadow: [
          BoxShadow(
            color: const Color(0xFF1260B8).withValues(alpha: isDark ? 0.24 : 0.16),
            blurRadius: 24,
            offset: const Offset(0, 10),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 42,
                height: 42,
                decoration: BoxDecoration(
                  color: Colors.white.withValues(alpha: 0.13),
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: Colors.white.withValues(alpha: 0.18)),
                ),
                child: const Icon(Icons.sports_soccer_rounded, color: Colors.white, size: 23),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('THE BEAUTIFUL GAME',
                      style: TextStyle(color: Colors.white, fontSize: 10,
                        fontWeight: FontWeight.w900, letterSpacing: 1.35)),
                    const SizedBox(height: 3),
                    Text(today, style: TextStyle(color: muted, fontSize: 12,
                      fontWeight: FontWeight.w500)),
                  ],
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
                decoration: BoxDecoration(
                  color: Colors.white.withValues(alpha: 0.13),
                  borderRadius: BorderRadius.circular(30),
                  border: Border.all(color: Colors.white.withValues(alpha: 0.2)),
                ),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  Container(width: 7, height: 7,
                    decoration: const BoxDecoration(color: Color(0xFFFF647C), shape: BoxShape.circle)),
                  const SizedBox(width: 6),
                  const Text('MATCH CENTRE', style: TextStyle(color: Colors.white,
                    fontSize: 9, fontWeight: FontWeight.w900, letterSpacing: 0.5)),
                ]),
              ),
            ],
          ),
          const SizedBox(height: 19),
          Row(
            children: [
              Expanded(child: _buildHeroStat(Icons.bolt_rounded, liveCount.toString(), 'LIVE NOW', Colors.white)),
              Container(width: 1, height: 30, color: Colors.white.withValues(alpha: 0.2)),
              const SizedBox(width: 17),
              Expanded(child: _buildHeroStat(Icons.favorite_rounded, followedCount.toString(), 'FOLLOWING', Colors.white)),
              const Spacer(),
              const Icon(Icons.arrow_forward_rounded, color: Colors.white70, size: 20),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildHeroStat(IconData icon, String value, String label, Color color) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, color: color.withValues(alpha: 0.9), size: 18),
        const SizedBox(width: 8),
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(value, style: const TextStyle(color: Colors.white, fontSize: 20,
              fontWeight: FontWeight.w900, height: 1, fontFeatures: [FontFeature.tabularFigures()])),
            const SizedBox(height: 4),
            Text(label, style: TextStyle(color: Colors.white.withValues(alpha: 0.7),
              fontSize: 9, fontWeight: FontWeight.w800, letterSpacing: 0.75)),
          ],
        ),
      ],
    );
  }

  Widget _buildFollowingFilter(int followedCount) {
    final colors = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 2),
      child: Row(
        children: [
          Icon(Icons.tune_rounded, size: 16, color: colors.onSurfaceVariant),
          const SizedBox(width: 8),
          Text(
            'MATCH FEED',
            style: TextStyle(
              fontSize: 10,
              letterSpacing: 1,
              fontWeight: FontWeight.w800,
              color: colors.onSurfaceVariant,
            ),
          ),
          const Spacer(),
          ChoiceChip(
            label: const Text('All'),
            selected: !_followingOnly,
            onSelected: (_) => setState(() => _followingOnly = false),
            visualDensity: VisualDensity.compact,
          ),
          const SizedBox(width: 6),
          ChoiceChip(
            avatar: const Icon(Icons.favorite, size: 13),
            label: Text(
              'Following${followedCount > 0 ? ' ($followedCount)' : ''}',
            ),
            selected: _followingOnly,
            onSelected: (_) => setState(() => _followingOnly = true),
            visualDensity: VisualDensity.compact,
          ),
        ],
      ),
    );
  }

  Widget _buildFilterAndDateBar(
    int liveCount,
    AsyncValue<List<Fixture>> dateFixtures,
  ) {
    final scheduledCount =
        dateFixtures.value?.where((fixture) => fixture.isUpcoming).length ?? 0;
    final resultCount =
        dateFixtures.value?.where((fixture) => fixture.isFinished).length ?? 0;
    return _buildModeAndDateBar(liveCount, scheduledCount, resultCount);
  }

  Widget _buildModeAndDateBar(
    int liveCount,
    int scheduledCount,
    int resultCount,
  ) {
    final colors = Theme.of(context).colorScheme;
    return Column(
      children: [
        Container(
          margin: const EdgeInsets.fromLTRB(16, 10, 16, 8),
          padding: const EdgeInsets.all(5),
          decoration: BoxDecoration(
            color: colors.surface,
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: colors.outlineVariant),
          ),
          child: Row(
            children: [
              _buildModeButton(_MatchListMode.live, 'Live', liveCount),
              _buildModeButton(
                _MatchListMode.upcoming,
                'Upcoming',
                scheduledCount,
              ),
              _buildModeButton(_MatchListMode.results, 'Results', resultCount),
            ],
          ),
        ),
        if (_selectedMode != _MatchListMode.live) _buildDateSelector(),
      ],
    );
  }

  Widget _buildModeButton(_MatchListMode mode, String label, int count) {
    final colors = Theme.of(context).colorScheme;
    final selected = _selectedMode == mode;
    final isLive = mode == _MatchListMode.live;
    return Expanded(
      child: Semantics(
        button: true,
        selected: selected,
        child: GestureDetector(
          onTap: () => setState(() => _selectedMode = mode),
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 180),
            padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 3),
            decoration: BoxDecoration(
              color: selected
                  ? (isLive ? colors.error : colors.primary)
                  : Colors.transparent,
              borderRadius: BorderRadius.circular(13),
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                if (isLive) ...[
                  Container(
                    width: 7,
                    height: 7,
                    decoration: BoxDecoration(
                      color: selected ? Colors.white : AppColors.accent,
                      shape: BoxShape.circle,
                    ),
                  ),
                  const SizedBox(width: 5),
                ],
                Flexible(
                  child: Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      color: selected
                          ? (isLive ? colors.onError : colors.onPrimary)
                          : colors.onSurfaceVariant,
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                if (count > 0) ...[
                  const SizedBox(width: 4),
                  Text(
                    '$count',
                    style: TextStyle(
                      color: selected
                          ? (isLive
                                ? colors.onError.withValues(alpha: 0.8)
                                : colors.onPrimary.withValues(alpha: 0.8))
                          : colors.onSurfaceVariant,
                      fontSize: 10,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildDateSelector() {
    final colors = Theme.of(context).colorScheme;
    return Container(
      height: 64,
      color: colors.surface,
      child: ListView.builder(
        controller: _dateScrollController,
        scrollDirection: Axis.horizontal,
        itemCount: _totalDays,
        itemBuilder: (context, index) {
          final date = _getDateForIndex(index);
          final isSelected = index == _selectedDateIndex;
          final isToday = index == _pastDays;

          return GestureDetector(
            onTap: () {
              setState(() {
                _selectedDateIndex = index;
                _customDate = null;
              });
              _scrollToDateIndex(index);
            },
            child: Container(
              width: 58,
              margin: const EdgeInsets.symmetric(horizontal: 4, vertical: 6),
              decoration: BoxDecoration(
                color: isSelected ? colors.primary : Colors.transparent,
                borderRadius: BorderRadius.circular(8),
                border: Border.all(
                  color: isSelected
                      ? colors.primary
                      : (isToday
                            ? colors.primary.withValues(alpha: 0.6)
                            : colors.outlineVariant),
                  width: isToday && !isSelected ? 1.5 : 1,
                ),
              ),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Text(
                    isToday
                        ? 'TODAY'
                        : DateFormat('E').format(date).toUpperCase(),
                    style: TextStyle(
                      color: isSelected
                          ? colors.onPrimary
                          : (isToday
                                ? colors.primary
                                : colors.onSurfaceVariant),
                      fontSize: isToday ? 9 : 11,
                      fontWeight: FontWeight.bold,
                      letterSpacing: isToday ? 0.5 : 0,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    DateFormat('d').format(date),
                    style: TextStyle(
                      color: isSelected ? colors.onPrimary : colors.onSurface,
                      fontWeight: FontWeight.bold,
                      fontSize: 15,
                    ),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  Widget _buildLiveSection(AsyncValue<List<Fixture>> liveAsync) {
    return liveAsync.when(
      data: (fixtures) {
        final followedIds = ref.read(favoritesProvider).toSet();
        final visibleFixtures = _followingOnly
            ? fixtures
                  .where(
                    (f) =>
                        followedIds.contains(f.homeTeam.id) ||
                        followedIds.contains(f.awayTeam.id),
                  )
                  .toList()
            : fixtures;
        if (visibleFixtures.isEmpty) {
          return Center(
            child: SingleChildScrollView(
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  ClipRRect(
                    borderRadius: BorderRadius.circular(20),
                    child: Image.asset(
                      'assets/images/no_matches.png',
                      width: 140,
                      height: 140,
                      fit: BoxFit.cover,
                    ),
                  ),
                  const SizedBox(height: 16),
                  Text(
                    _followingOnly
                        ? 'No live matches for your followed teams'
                        : 'No live matches at the moment',
                    style: TextStyle(
                      color: Theme.of(context).colorScheme.onSurfaceVariant,
                      fontSize: 16,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                  const SizedBox(height: 12),
                  ElevatedButton(
                    onPressed: () =>
                        setState(() => _selectedMode = _MatchListMode.upcoming),
                    child: const Text('View Upcoming'),
                  ),
                ],
              ),
            ),
          );
        }
        return RefreshIndicator(
          onRefresh: () async =>
              ref.read(liveFixturesProvider.notifier).fetchLiveFixtures(),
          child: ListView.builder(
            padding: const EdgeInsets.all(16),
            itemCount: visibleFixtures.length,
            itemBuilder: (context, index) {
              return Column(
                children: [
                  MatchCard(fixture: visibleFixtures[index]),
                  if ((index + 1) % 5 == 0 &&
                      index != visibleFixtures.length - 1)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 8),
                      child: BannerAdWidget(),
                    ),
                ],
              );
            },
          ),
        );
      },
      error: (err, stack) => _buildErrorState(err.toString(), () {
        ref.read(liveFixturesProvider.notifier).fetchLiveFixtures();
      }),
      loading: () => const Center(child: CircularProgressIndicator()),
    );
  }

  Widget _buildDateSection(AsyncValue<List<Fixture>> fixturesAsync) {
    return fixturesAsync.when(
      data: (fixtures) {
        final colors = Theme.of(context).colorScheme;
        final followedIds = ref.read(favoritesProvider).toSet();
        final matches =
            fixtures.where((fixture) {
              final statusMatches = _selectedMode == _MatchListMode.results
                  ? fixture.isFinished
                  : fixture.isUpcoming;
              final teamMatches =
                  !_followingOnly ||
                  followedIds.contains(fixture.homeTeam.id) ||
                  followedIds.contains(fixture.awayTeam.id);
              return statusMatches && teamMatches;
            }).toList()..sort(
              (a, b) => _selectedMode == _MatchListMode.results
                  ? b.date.compareTo(a.date)
                  : a.date.compareTo(b.date),
            );
        if (matches.isEmpty) {
          final isResults = _selectedMode == _MatchListMode.results;
          return Center(
            child: Padding(
              padding: const EdgeInsets.all(28),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(
                    isResults
                        ? Icons.scoreboard_outlined
                        : Icons.event_available,
                    size: 42,
                    color: colors.onSurfaceVariant,
                  ),
                  const SizedBox(height: 14),
                  Text(
                    isResults
                        ? 'No completed matches'
                        : 'Nothing scheduled yet',
                    style: TextStyle(
                      color: colors.onSurface,
                      fontSize: 17,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    '${isResults ? 'Results' : 'Upcoming fixtures'} for '
                    '${DateFormat('EEE, MMM d').format(_selectedDate)} will appear here.',
                    textAlign: TextAlign.center,
                    style: TextStyle(color: colors.onSurfaceVariant),
                  ),
                  const SizedBox(height: 18),
                  OutlinedButton.icon(
                    onPressed: _refresh,
                    icon: const Icon(Icons.refresh),
                    label: const Text('Refresh matches'),
                  ),
                ],
              ),
            ),
          );
        }

        return RefreshIndicator(
          onRefresh: () async {
            ref.invalidate(fixturesByDateProvider(_selectedDateString));
          },
          child: ListView.separated(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
            itemCount: matches.length + 1,
            separatorBuilder: (_, _) => const SizedBox(height: 2),
            itemBuilder: (context, index) {
              if (index == 0) {
                final label = _selectedMode == _MatchListMode.results
                    ? 'FULL-TIME RESULTS'
                    : 'UPCOMING FIXTURES';
                return Padding(
                  padding: const EdgeInsets.only(bottom: 8, top: 2),
                  child: Row(
                    children: [
                      Expanded(
                        child: Text(
                          label,
                          style: TextStyle(
                            color: colors.onSurfaceVariant,
                            fontSize: 11,
                            fontWeight: FontWeight.w800,
                            letterSpacing: 1.1,
                          ),
                        ),
                      ),
                      Text(
                        '${matches.length} matches',
                        style: TextStyle(
                          color: colors.onSurfaceVariant,
                          fontSize: 11,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ),
                );
              }
              return MatchCard(fixture: matches[index - 1]);
            },
          ),
        );
      },
      error: (err, stack) => _buildErrorState(err.toString(), _refresh),
      loading: () => const Center(child: CircularProgressIndicator()),
    );
  }

  Widget _buildErrorState(String message, VoidCallback onRetry) {
    final colors = Theme.of(context).colorScheme;
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(Icons.error_outline, size: 48, color: colors.error),
            const SizedBox(height: 16),
            Text(
              'Could not load matches: $message',
              textAlign: TextAlign.center,
              style: TextStyle(color: colors.onSurfaceVariant),
            ),
            const SizedBox(height: 16),
            ElevatedButton(onPressed: onRetry, child: const Text('Retry')),
          ],
        ),
      ),
    );
  }
}
