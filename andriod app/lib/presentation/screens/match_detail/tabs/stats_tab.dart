import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../../domain/entities/fixture.dart';
import '../../../../domain/entities/statistic.dart';
import '../../../providers/fixture_detail_provider.dart';

class StatsTab extends ConsumerWidget {
  final Fixture fixture;
  const StatsTab({super.key, required this.fixture});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final scheme = Theme.of(context).colorScheme;
    final statsAsync = ref.watch(fixtureStatisticsProvider(fixture.id));
    return statsAsync.when(
      data: (stats) => stats.isEmpty
          ? Center(child: Text('No statistics available', style: TextStyle(color: scheme.onSurfaceVariant)))
          : _buildStatsList(context, stats),
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (err, stack) => Center(child: Text('Unable to load statistics: $err')),
    );
  }

  Widget _buildStatsList(BuildContext context, List<Statistic> stats) {
    final scheme = Theme.of(context).colorScheme;
    final grouped = <String, Map<int, dynamic>>{};
    for (final stat in stats) {
      grouped.putIfAbsent(stat.type, () => <int, dynamic>{})[stat.team.id] = stat.value;
    }
    final types = grouped.keys.toList();

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
          margin: const EdgeInsets.only(bottom: 14),
          decoration: BoxDecoration(
            color: scheme.surfaceContainer,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: scheme.outlineVariant),
          ),
          child: Row(children: [
            Expanded(child: Text(fixture.homeTeam.name, maxLines: 2, overflow: TextOverflow.ellipsis,
              style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12, color: scheme.primary))),
            Padding(padding: const EdgeInsets.symmetric(horizontal: 10),
              child: Text(fixture.statusShort == 'NS' ? 'PRE-MATCH' : 'MATCH STATS',
                style: TextStyle(color: scheme.onSurfaceVariant, fontSize: 9, fontWeight: FontWeight.w900))),
            Expanded(child: Text(fixture.awayTeam.name, textAlign: TextAlign.right, maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12, color: scheme.secondary))),
          ]),
        ),
        Container(
          width: double.infinity, padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(color: scheme.surfaceContainer, borderRadius: BorderRadius.circular(16),
            border: Border.all(color: scheme.outlineVariant)),
          child: Row(children: [
            Icon(Icons.insights_rounded, color: scheme.tertiary, size: 18),
            const SizedBox(width: 9),
            Expanded(child: Text(
              'Statistics are supplied by the active match-data provider. Momentum and positional tracking appear only when available.',
              style: TextStyle(color: scheme.onSurfaceVariant, fontSize: 11, height: 1.4))),
          ]),
        ),
        const SizedBox(height: 14),
        if (types.isNotEmpty)
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(children: [
                for (var i = 0; i < types.length; i++) ...[
                  _StatRow(
                    title: types[i],
                    homeValue: grouped[types[i]]![fixture.homeTeam.id] ??
                        (grouped[types[i]]!.values.isNotEmpty ? grouped[types[i]]!.values.first : '-'),
                    awayValue: grouped[types[i]]![fixture.awayTeam.id] ??
                        (grouped[types[i]]!.values.length > 1 ? grouped[types[i]]!.values.elementAt(1) : '-'),
                  ),
                  if (i != types.length - 1) const SizedBox(height: 20),
                ],
              ]),
            ),
          ),
      ],
    );
  }
}

class _StatRow extends StatelessWidget {
  final String title;
  final dynamic homeValue;
  final dynamic awayValue;
  const _StatRow({required this.title, required this.homeValue, required this.awayValue});

  double _numeric(dynamic value) {
    if (value is num) return value.toDouble();
    return double.tryParse(value.toString().replaceAll('%', '').replaceAll(',', '.')) ?? 0;
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final home = _numeric(homeValue);
    final away = _numeric(awayValue);
    final total = home + away;
    final homeRatio = total <= 0 ? 0.5 : (home / total).clamp(0.05, 0.95);

    return Column(children: [
      Row(children: [
        SizedBox(width: 42, child: Text('$homeValue', style: TextStyle(color: scheme.onSurface,
          fontWeight: FontWeight.w900, fontSize: 13, fontFeatures: const [FontFeature.tabularFigures()]))),
        Expanded(child: Text(title, textAlign: TextAlign.center, style: TextStyle(
          color: scheme.onSurfaceVariant, fontSize: 11, fontWeight: FontWeight.w700))),
        SizedBox(width: 42, child: Text('$awayValue', textAlign: TextAlign.right, style: TextStyle(
          color: scheme.onSurface, fontWeight: FontWeight.w900, fontSize: 13,
          fontFeatures: const [FontFeature.tabularFigures()]))),
      ]),
      const SizedBox(height: 9),
      ClipRRect(
        borderRadius: BorderRadius.circular(6),
        child: Row(children: [
          Expanded(flex: (homeRatio * 100).round(), child: Container(height: 8, color: scheme.primary)),
          const SizedBox(width: 2),
          Expanded(flex: ((1 - homeRatio) * 100).round(), child: Container(height: 8, color: scheme.secondary)),
        ]),
      ),
    ]);
  }
}
