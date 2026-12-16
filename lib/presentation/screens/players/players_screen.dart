import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:cached_network_image/cached_network_image.dart';
import '../../../core/constants/app_colors.dart';
import '../../../domain/entities/player.dart';
import '../../providers/favorites_provider.dart';
import '../../providers/team_provider.dart';
import '../onboarding/onboarding_screen.dart';

class PlayersScreen extends ConsumerStatefulWidget {
  const PlayersScreen({super.key});
  @override
  ConsumerState<PlayersScreen> createState() => _PlayersScreenState();
}

class _PlayersScreenState extends ConsumerState<PlayersScreen> {
  final _search = TextEditingController();
  String _position = 'All';
  @override
  void dispose() { _search.dispose(); super.dispose(); }

  @override
  Widget build(BuildContext context) {
    final teamIds = ref.watch(favoritesProvider);
    final query = _search.text.trim().toLowerCase();
    final squads = teamIds.map((id) => ref.watch(teamSquadProvider(id))).toList();
    final loading = squads.any((s) => s.isLoading && !s.hasValue);
    final players = <Player>[];
    for (final squad in squads) { players.addAll(squad.valueOrNull ?? const <Player>[]); }
    final unique = <int, Player>{for (final p in players) if (p.id > 0) p.id: p}.values.toList()
      ..sort((a,b) => a.name.compareTo(b.name));
    final filtered = unique.where((p) {
      final matchesQuery = query.isEmpty || p.name.toLowerCase().contains(query) || p.nationality.toLowerCase().contains(query) || p.position.toLowerCase().contains(query);
      final matchesPosition = _position == 'All' || p.position.toLowerCase().contains(_position.toLowerCase());
      return matchesQuery && matchesPosition;
    }).toList();

    return Scaffold(
      appBar: AppBar(title: const Text('Players', style: TextStyle(fontWeight: FontWeight.w800)), actions: [
        IconButton(onPressed: () { for (final id in teamIds) { ref.invalidate(teamSquadProvider(id)); } }, icon: const Icon(Icons.refresh_rounded)),
      ]),
      body: Column(children: [
        Container(
          margin: const EdgeInsets.fromLTRB(16, 8, 16, 14), padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(gradient: const LinearGradient(colors: [Color(0xFF244ED8), Color(0xFF102347)]), borderRadius: BorderRadius.circular(20)),
          child: Row(children: [
            const Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('PLAYER DATABASE', style: TextStyle(color: Color(0xFFBFD4FF), fontSize: 10, letterSpacing: 1.4, fontWeight: FontWeight.w800)),
              SizedBox(height: 7), Text('Discover the stars.', style: TextStyle(color: Colors.white, fontSize: 21, fontWeight: FontWeight.w900)),
              SizedBox(height: 4), Text('Squads and player details from your followed clubs.', style: TextStyle(color: Colors.white70, fontSize: 11)),
            ])),
            const Icon(Icons.person_search_rounded, size: 48, color: AppColors.info),
          ]),
        ),
        Padding(padding: const EdgeInsets.symmetric(horizontal: 16), child: TextField(
          controller: _search, onChanged: (_) => setState(() {}),
          decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'Search players, position or nationality', isDense: true),
        )),
        SizedBox(height: 54, child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8), children: [
          for (final label in ['All','Goalkeeper','Defender','Midfielder','Attacker'])
            Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: ChoiceChip(label: Text(label), selected: _position == label, onSelected: (_) => setState(() => _position = label), selectedColor: AppColors.primary, labelStyle: TextStyle(color: _position == label ? Colors.white : AppColors.textSecondary, fontWeight: FontWeight.w700))),
        ])),
        Expanded(child: teamIds.isEmpty ? _empty(context, 'Follow clubs to explore their squads.') :
          loading ? const Center(child: CircularProgressIndicator()) :
          filtered.isEmpty ? _empty(context, unique.isEmpty ? 'Your followed clubs have not returned squad data yet.' : 'No players match this search.') :
          ListView.separated(padding: const EdgeInsets.fromLTRB(16, 4, 16, 24), itemCount: filtered.length, separatorBuilder: (_, __) => const SizedBox(height: 9), itemBuilder: (context, index) {
            final player = filtered[index];
            return _PlayerTile(player: player);
          }),
        ),
      ]),
    );
  }

  Widget _empty(BuildContext context, String message) => Center(child: Padding(padding: const EdgeInsets.all(28), child: Column(mainAxisSize: MainAxisSize.min, children: [
    const Icon(Icons.groups_2_outlined, size: 48, color: AppColors.info), const SizedBox(height: 12),
    Text(message, textAlign: TextAlign.center, style: const TextStyle(color: AppColors.textSecondary)),
    const SizedBox(height: 14),
    OutlinedButton.icon(onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const OnboardingScreen(isInitialLaunch: false))), icon: const Icon(Icons.favorite), label: const Text('Choose clubs')),
  ])));

}

class _PlayerTile extends StatelessWidget {
  final Player player;
  const _PlayerTile({required this.player});
  @override
  Widget build(BuildContext context) => Material(
    color: AppColors.cardBackground, borderRadius: BorderRadius.circular(15),
    child: InkWell(borderRadius: BorderRadius.circular(15), onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => PlayerProfileScreen(player: player))),
      child: Padding(padding: const EdgeInsets.all(11), child: Row(children: [
        ClipRRect(borderRadius: BorderRadius.circular(12), child: SizedBox(width: 54, height: 54, child: player.photo.isEmpty ? const ColoredBox(color: AppColors.surface, child: Icon(Icons.person, size: 30)) : CachedNetworkImage(imageUrl: player.photo, fit: BoxFit.cover, errorWidget: (_,__,___) => const Icon(Icons.person, size: 30)))),
        const SizedBox(width: 12), Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(player.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
          const SizedBox(height: 4), Text([player.position, player.nationality].where((v) => v.isNotEmpty).join(' • '), style: const TextStyle(color: AppColors.textSecondary, fontSize: 11)),
        ])),
        if (player.number.isNotEmpty) Text('#${player.number}', style: const TextStyle(color: AppColors.info, fontWeight: FontWeight.w900, fontSize: 16)),
        const SizedBox(width: 5), const Icon(Icons.chevron_right, color: AppColors.textMuted),
      ])),
    ),
  );
}

class PlayerProfileScreen extends ConsumerWidget {
  final Player player;
  const PlayerProfileScreen({super.key, required this.player});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final profile = player.id > 0 ? ref.watch(playerProfileProvider('${player.id}-${DateTime.now().year}')) : const AsyncValue<Map<String,dynamic>>.data({});
    final data = profile.valueOrNull ?? const <String,dynamic>{};
    return Scaffold(
      appBar: AppBar(title: const Text('Player profile')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        Container(padding: const EdgeInsets.all(20), decoration: BoxDecoration(gradient: const LinearGradient(colors: [Color(0xFF244ED8), Color(0xFF102347)]), borderRadius: BorderRadius.circular(22)), child: Column(children: [
          CircleAvatar(radius: 46, backgroundColor: Colors.white12, backgroundImage: player.photo.isNotEmpty ? CachedNetworkImageProvider(player.photo) : null, child: player.photo.isEmpty ? const Icon(Icons.person, size: 48, color: Colors.white) : null),
          const SizedBox(height: 12), Text(player.name, textAlign: TextAlign.center, style: const TextStyle(color: Colors.white, fontSize: 22, fontWeight: FontWeight.w900)),
          const SizedBox(height: 5), Text([player.position, player.nationality].where((v) => v.isNotEmpty).join(' • '), style: const TextStyle(color: Color(0xFFCFDFFF))),
          if (player.number.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 7), child: Text('SQUAD NUMBER #${player.number}', style: const TextStyle(color: AppColors.info, fontWeight: FontWeight.w800, letterSpacing: 1))),
        ])),
        const SizedBox(height: 16),
        const Text('PLAYER INFORMATION', style: TextStyle(fontWeight: FontWeight.w900, letterSpacing: 1, color: AppColors.info)),
        const SizedBox(height: 8),
        _info('Age', player.age > 0 ? '${player.age}' : '—'), _info('Date of birth', player.birthDate.isEmpty ? '—' : player.birthDate), _info('Height', player.height.isEmpty ? '—' : player.height), _info('Weight', player.weight.isEmpty ? '—' : player.weight),
        const SizedBox(height: 18), const Text('SEASON PROFILE', style: TextStyle(fontWeight: FontWeight.w900, letterSpacing: 1, color: AppColors.info)),
        profile.when(loading: () => const Padding(padding: EdgeInsets.all(20), child: Center(child: CircularProgressIndicator())), error: (_,__) => const Padding(padding: EdgeInsets.all(12), child: Text('Season statistics are currently unavailable from the connected provider.')), data: (_) {
          if (data.isEmpty) return const Padding(padding: EdgeInsets.all(12), child: Text('No season statistics were returned for this player.'));
          return Column(children: data.entries.where((e) => e.value == null || e.value is String || e.value is num || e.value is bool).take(18).map((e) => _info(e.key.replaceAll('_',' '), e.value?.toString() ?? '—')).toList());
        }),
        if (player.description.isNotEmpty) ...[const SizedBox(height: 12), Text(player.description)],
      ]),
    );
  }
  Widget _info(String label, String value) => Container(margin: const EdgeInsets.only(bottom: 7), padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 12), decoration: BoxDecoration(color: AppColors.cardBackground, borderRadius: BorderRadius.circular(11)), child: Row(children: [Expanded(child: Text(label, style: const TextStyle(color: AppColors.textSecondary, fontSize: 12))), Text(value, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 12))]));
}
