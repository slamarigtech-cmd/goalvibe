import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:flutter_svg/flutter_svg.dart';
import '../../providers/fixture_provider.dart';
import '../../providers/favorites_provider.dart';
import '../../widgets/match_card.dart';
import '../../../core/constants/app_colors.dart';
import '../../widgets/banner_ad_widget.dart';
import '../../../domain/entities/fixture.dart';
import '../search/search_screen.dart';
import '../predictions/predictions_screen.dart';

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
  _MatchListMode _selectedMode = _MatchListMode.upcoming;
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
    final clamped =
        targetOffset.clamp(0.0, _dateScrollController.position.maxScrollExtent);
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
      builder: (context, child) {
        return Theme(
          data: Theme.of(context).copyWith(
            colorScheme: const ColorScheme.dark(
              primary: AppColors.primary,
              onPrimary: Colors.black,
              surface: AppColors.secondary,
              onSurface: Colors.white,
            ),
          ),
          child: child!,
        );
      },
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
          fixturesByDateProvider(DateFormat('yyyy-MM-dd').format(pickedDate)));
    }
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);

    final liveAsync = ref.watch(liveFixturesProvider);
    final fixturesAsync =
        ref.watch(fixturesByDateProvider(_selectedDateString));

    final liveCount = liveAsync.value?.length ?? 0;
    final followedTeamIds = ref.watch(favoritesProvider).toSet();

    return Scaffold(
      appBar: AppBar(
        title: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: SvgPicture.asset(
                'assets/images/goalvibe_logo.svg',
                width: 28,
                height: 28,
              ),
            ),
            const SizedBox(width: 8),
            const Text(
              'goalvibe',
              style: TextStyle(
                  fontWeight: FontWeight.bold,
                  fontSize: 18,
                  letterSpacing: 0.5),
            ),
          ],
        ),
        actions: [
          IconButton(
            icon: const Icon(Icons.smart_toy_rounded, color: Color(0xFF00D084)),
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
          _buildFilterAndDateBar(liveCount, fixturesAsync),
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
    return Container(
      margin: const EdgeInsets.fromLTRB(16, 10, 16, 4),
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [Color(0xFF214FD6), Color(0xFF10234B), Color(0xFF0B1530)],
        ),
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: AppColors.info.withValues(alpha: 0.22)),
        boxShadow: [
          BoxShadow(
            color: AppColors.primary.withValues(alpha: 0.16),
            blurRadius: 22,
            offset: const Offset(0, 8),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.wb_sunny_outlined, color: Color(0xFF9DEBFF), size: 15),
              const SizedBox(width: 7),
              Text(
                today.toUpperCase(),
                style: const TextStyle(
                  color: Color(0xFFC6D8FF),
                  fontSize: 10,
                  fontWeight: FontWeight.w800,
                  letterSpacing: 1.1,
                ),
              ),
              const Spacer(),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
                decoration: BoxDecoration(
                  color: Colors.white.withValues(alpha: 0.10),
                  borderRadius: BorderRadius.circular(20),
                ),
                child: const Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(Icons.bolt_rounded, color: Color(0xFF8DEBFF), size: 13),
                    SizedBox(width: 4),
                    Text('MATCHDAY', style: TextStyle(color: Colors.white, fontSize: 9, fontWeight: FontWeight.w800, letterSpacing: 0.8)),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          const Text(
            'Feel every moment.',
            style: TextStyle(
              color: Colors.white,
              fontSize: 23,
              height: 1.12,
              fontWeight: FontWeight.w800,
              letterSpacing: -0.6,
            ),
          ),
          const SizedBox(height: 5),
          const Text(
            'Live scores. Big moments. Your teams.',
            style: TextStyle(color: Color(0xFFD0DFFF), fontSize: 12, fontWeight: FontWeight.w500),
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              _buildHeroStat(Icons.circle, liveCount.toString(), 'LIVE NOW', const Color(0xFFFF6480)),
              const SizedBox(width: 20),
              _buildHeroStat(Icons.favorite_rounded, followedCount.toString(), 'FOLLOWING', const Color(0xFF8DEBFF)),
              const Spacer(),
              Container(
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(13),
                ),
                child: IconButton(
                  visualDensity: VisualDensity.compact,
                  tooltip: 'AI match predictions',
                  onPressed: () => Navigator.push(
                    context,
                    MaterialPageRoute(builder: (_) => const PredictionsScreen()),
                  ),
                  icon: const Icon(Icons.auto_awesome_rounded, color: Color(0xFF214FD6), size: 20),
                ),
              ),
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
        Icon(icon, color: color, size: 10),
        const SizedBox(width: 5),
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(value, style: const TextStyle(color: Colors.white, fontSize: 15, fontWeight: FontWeight.w800, height: 1)),
            const SizedBox(height: 3),
            Text(label, style: const TextStyle(color: Color(0xFFB9CBEA), fontSize: 8, fontWeight: FontWeight.w700, letterSpacing: 0.7)),
          ],
        ),
      ],
    );
  }

  Widget _buildFollowingFilter(int followedCount) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 2),
      child: Row(children: [
        const Icon(Icons.tune_rounded, size: 16, color: AppColors.textMuted),
        const SizedBox(width: 8),
        const Text('MATCH FEED', style: TextStyle(fontSize: 10, letterSpacing: 1, fontWeight: FontWeight.w800, color: AppColors.textMuted)),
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
          label: Text('Following${followedCount > 0 ? ' ($followedCount)' : ''}'),
          selected: _followingOnly,
          onSelected: (_) => setState(() => _followingOnly = true),
          visualDensity: VisualDensity.compact,
        ),
      ]),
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

    return Column(
      children: [
        Container(
          margin: const EdgeInsets.fromLTRB(16, 10, 16, 8),
          padding: const EdgeInsets.all(5),
          decoration: BoxDecoration(
            color: AppColors.surface,
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: AppColors.border),
          ),
          child: Row(children: [
            _buildModeButton(_MatchListMode.live, 'Live', liveCount),
            _buildModeButton(
                _MatchListMode.upcoming, 'Upcoming', scheduledCount),
            _buildModeButton(_MatchListMode.results, 'Results', resultCount),
          ]),
        ),
        if (_selectedMode != _MatchListMode.live) _buildDateSelector(),
      ],
    );
  }

  Widget _buildModeButton(_MatchListMode mode, String label, int count) {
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
                  ? (isLive ? AppColors.accent : AppColors.primary)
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
                          ? (isLive ? Colors.white : Colors.black)
                          : AppColors.textSecondary,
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
                          ? (isLive ? Colors.white70 : Colors.black87)
                          : AppColors.textMuted,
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
    return Container(
      height: 64,
      color: AppColors.secondary,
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
                color: isSelected ? AppColors.primary : Colors.transparent,
                borderRadius: BorderRadius.circular(8),
                border: Border.all(
                  color: isSelected
                      ? AppColors.primary
                      : (isToday
                          ? AppColors.primary.withValues(alpha: 0.6)
                          : Colors.grey.withValues(alpha: 0.2)),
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
                          ? Colors.black
                          : (isToday ? AppColors.primary : Colors.grey[400]),
                      fontSize: isToday ? 9 : 11,
                      fontWeight: FontWeight.bold,
                      letterSpacing: isToday ? 0.5 : 0,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    DateFormat('d').format(date),
                    style: TextStyle(
                      color: isSelected ? Colors.black : Colors.white,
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
            ? fixtures.where((f) => followedIds.contains(f.homeTeam.id) || followedIds.contains(f.awayTeam.id)).toList()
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
                    _followingOnly ? 'No live matches for your followed teams' : 'No live matches at the moment',
                    style: TextStyle(
                        color: Colors.white70,
                        fontSize: 16,
                        fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 12),
                  ElevatedButton(
                    onPressed: () => setState(
                      () => _selectedMode = _MatchListMode.upcoming,
                    ),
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
                  if ((index + 1) % 5 == 0 && index != visibleFixtures.length - 1)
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
        final followedIds = ref.read(favoritesProvider).toSet();
        final matches = fixtures.where((fixture) {
          final statusMatches = _selectedMode == _MatchListMode.results
              ? fixture.isFinished
              : fixture.isUpcoming;
          final teamMatches = !_followingOnly || followedIds.contains(fixture.homeTeam.id) || followedIds.contains(fixture.awayTeam.id);
          return statusMatches && teamMatches;
        }).toList()
          ..sort((a, b) => _selectedMode == _MatchListMode.results
              ? b.date.compareTo(a.date)
              : a.date.compareTo(b.date));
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
                    color: AppColors.textMuted,
                  ),
                  const SizedBox(height: 14),
                  Text(
                    isResults
                        ? 'No completed matches'
                        : 'Nothing scheduled yet',
                    style: const TextStyle(
                      color: AppColors.textPrimary,
                      fontSize: 17,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    '${isResults ? 'Results' : 'Upcoming fixtures'} for '
                    '${DateFormat('EEE, MMM d').format(_selectedDate)} will appear here.',
                    textAlign: TextAlign.center,
                    style: const TextStyle(color: AppColors.textSecondary),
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
            separatorBuilder: (_, __) => const SizedBox(height: 2),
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
                          style: const TextStyle(
                            color: AppColors.textSecondary,
                            fontSize: 11,
                            fontWeight: FontWeight.w800,
                            letterSpacing: 1.1,
                          ),
                        ),
                      ),
                      Text(
                        '${matches.length} matches',
                        style: const TextStyle(
                          color: AppColors.textMuted,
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
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Icon(Icons.error_outline, size: 48, color: Colors.red),
            const SizedBox(height: 16),
            Text(
              'Could not load matches: $message',
              textAlign: TextAlign.center,
              style: const TextStyle(color: Colors.white70),
            ),
            const SizedBox(height: 16),
            ElevatedButton(
              onPressed: onRetry,
              child: const Text('Retry'),
            ),
          ],
        ),
      ),
    );
  }
}
