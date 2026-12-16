import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../providers/league_provider.dart';
import 'league_detail_screen.dart';

class LeaguesScreen extends ConsumerStatefulWidget {
  const LeaguesScreen({super.key});

  @override
  ConsumerState<LeaguesScreen> createState() => _LeaguesScreenState();
}

class _LeaguesScreenState extends ConsumerState<LeaguesScreen> {
  int _page = 1;

  @override
  Widget build(BuildContext context) {
    final catalogAsync = ref.watch(leagueCatalogProvider(_page));

    return Scaffold(
      appBar: AppBar(
        title: Row(
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: Image.asset('assets/images/app_logo.png', width: 28, height: 28),
            ),
            const SizedBox(width: 10),
            const Text('Leagues & Cups', style: TextStyle(fontWeight: FontWeight.bold)),
          ],
        ),
      ),
      body: catalogAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (error, _) => Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.cloud_off, size: 48, color: Colors.orangeAccent),
                const SizedBox(height: 12),
                Text(
                  'Competition provider failed: $error',
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 12),
                ElevatedButton(
                  onPressed: () => ref.invalidate(leagueCatalogProvider(_page)),
                  child: const Text('Retry'),
                ),
              ],
            ),
          ),
        ),
        data: (catalog) {
          final competitions = (catalog['response'] as List? ?? const [])
              .whereType<Map>()
              .map((item) => Map<String, dynamic>.from(item))
              .where((item) => item['id'] is num && item['name'] is String)
              .toList();
          final paging = catalog['paging'] is Map
              ? Map<String, dynamic>.from(catalog['paging'] as Map)
              : const <String, dynamic>{};
          final pageCount = (paging['total'] as num?)?.toInt() ?? 1;

          if (competitions.isEmpty) {
            return const Center(child: Text('No competitions were returned by the provider.'));
          }

          return Column(
            children: [
              Expanded(
                child: ListView.builder(
                  itemCount: competitions.length,
                  itemBuilder: (context, index) {
                    final competition = competitions[index];
                    final id = (competition['id'] as num).toInt();
                    final name = competition['name'].toString();
                    final country = competition['country']?.toString() ?? '';
                    final logo = competition['logo']?.toString() ?? '';
                    return ListTile(
                      leading: logo.isEmpty
                          ? const Icon(Icons.emoji_events_outlined)
                          : Image.network(
                              logo,
                              width: 40,
                              errorBuilder: (_, __, ___) =>
                                  const Icon(Icons.emoji_events_outlined),
                            ),
                      title: Text(name),
                      subtitle: Text(country.isEmpty ? 'International' : country),
                      trailing: const Icon(Icons.arrow_forward_ios, size: 16),
                      onTap: () => Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => LeagueDetailScreen(
                            leagueId: id,
                            leagueName: name,
                          ),
                        ),
                      ),
                    );
                  },
                ),
              ),
              if (pageCount > 1)
                SafeArea(
                  top: false,
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text('Page $_page of $pageCount'),
                        Row(
                          children: [
                            IconButton(
                              tooltip: 'Previous page',
                              onPressed: _page > 1 ? () => setState(() => _page--) : null,
                              icon: const Icon(Icons.chevron_left),
                            ),
                            IconButton(
                              tooltip: 'Next page',
                              onPressed: _page < pageCount ? () => setState(() => _page++) : null,
                              icon: const Icon(Icons.chevron_right),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
            ],
          );
        },
      ),
    );
  }
}
