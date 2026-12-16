import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../providers/league_provider.dart';
import '../../providers/favorite_leagues_provider.dart';
import '../../widgets/standings_table.dart';
import '../../widgets/banner_ad_widget.dart';
import '../../widgets/league_scorers_brackets_widget.dart';
import '../../../core/constants/api_constants.dart';
import '../../../domain/entities/fixture.dart';
import '../match_detail/match_detail_screen.dart';

class LeagueDetailScreen extends ConsumerWidget {
  final int leagueId;
  final String leagueName;

  const LeagueDetailScreen({
    super.key,
    required this.leagueId,
    required this.leagueName,
  });

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final standingsAsync = ref.watch(leagueStandingsProvider(leagueId));
    final followedLeagues = ref.watch(favoriteLeaguesProvider);
    final isFollowed = followedLeagues.contains(leagueId);
    final fixtureKey = '$leagueId-${ApiConstants.season}';
    final fixturesAsync = ref.watch(leagueFixturesProvider(fixtureKey));

    return DefaultTabController(
      length: 3,
      child: Scaffold(
        appBar: AppBar(
          title: Text(leagueName),
          actions: [
            IconButton(
              tooltip: isFollowed ? 'Unfollow competition' : 'Follow competition',
              icon: Icon(isFollowed ? Icons.star_rounded : Icons.star_outline_rounded,
                  color: isFollowed ? const Color(0xFFFFC857) : null),
              onPressed: () async {
                await ref.read(favoriteLeaguesProvider.notifier).toggle(leagueId, name: leagueName);
                if (!context.mounted) return;
                ScaffoldMessenger.of(context).showSnackBar(SnackBar(
                  content: Text(isFollowed ? 'Competition removed from Following' : 'Competition added to Following'),
                  duration: const Duration(seconds: 2),
                ));
              },
            ),
            IconButton(
              icon: const Icon(Icons.refresh),
              onPressed: () {
                ref.invalidate(leagueStandingsProvider(leagueId));
                ref.invalidate(leagueFixturesProvider(fixtureKey));
              },
            ),
          ],
          bottom: const TabBar(
            isScrollable: true,
            tabs: [
              Tab(text: 'Standings'),
              Tab(text: 'Fixtures'),
              Tab(text: 'Scorers & Bracket'),
            ],
          ),
        ),
        body: Column(
          children: [
            const BannerAdWidget(),
            Expanded(
              child: TabBarView(
                children: [
                  standingsAsync.when(
                    data: (standings) => standings.isEmpty
                        ? _empty('No standings returned for this competition.')
                        : RefreshIndicator(
                            onRefresh: () async =>
                                ref.invalidate(leagueStandingsProvider(leagueId)),
                            child: ListView(
                              children: [
                                StandingsTable(
                                  standings: List.of(standings)
                                    ..sort((a, b) => a.rank.compareTo(b.rank)),
                                ),
                              ],
                            ),
                          ),
                    loading: () => const Center(child: CircularProgressIndicator()),
                    error: (error, _) => _providerError(
                      'Standings provider failed: $error',
                      () => ref.invalidate(leagueStandingsProvider(leagueId)),
                    ),
                  ),
                  fixturesAsync.when(
                    data: (fixtures) => fixtures.isEmpty
                        ? _empty('No fixtures returned for this competition and season.')
                        : RefreshIndicator(
                            onRefresh: () async =>
                                ref.invalidate(leagueFixturesProvider(fixtureKey)),
                            child: ListView.builder(
                              itemCount: fixtures.length,
                              itemBuilder: (context, index) =>
                                  _fixtureTile(context, fixtures[index]),
                            ),
                          ),
                    loading: () => const Center(child: CircularProgressIndicator()),
                    error: (error, _) => _providerError(
                      'Fixtures provider failed: $error',
                      () => ref.invalidate(leagueFixturesProvider(fixtureKey)),
                    ),
                  ),
                  LeagueScorersAndBracketsWidget(leagueId: leagueId),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _fixtureTile(BuildContext context, Fixture fixture) {
    final score = fixture.goalsHome != null && fixture.goalsAway != null
        ? '${fixture.goalsHome} - ${fixture.goalsAway}'
        : fixture.date.toLocal().toString().substring(0, 16);
    return ListTile(
      title: Text('${fixture.homeTeam.name}  $score  ${fixture.awayTeam.name}'),
      subtitle: Text('${fixture.statusLong} · ${fixture.league.round ?? ''}'),
      onTap: () => Navigator.push(
        context,
        MaterialPageRoute(builder: (_) => MatchDetailScreen(fixture: fixture)),
      ),
    );
  }

  Widget _empty(String message) => Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Text(message, textAlign: TextAlign.center),
        ),
      );

  Widget _providerError(String message, VoidCallback retry) => Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.cloud_off, size: 44, color: Colors.orangeAccent),
              const SizedBox(height: 12),
              Text(message, textAlign: TextAlign.center),
              const SizedBox(height: 12),
              ElevatedButton(onPressed: retry, child: const Text('Retry')),
            ],
          ),
        ),
      );
}
