import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:cached_network_image/cached_network_image.dart';
import '../../../core/constants/app_colors.dart';
import '../../../domain/entities/fixture.dart';
import '../../../domain/entities/match_event.dart';
import '../../providers/team_provider.dart';
import '../../providers/fixture_detail_provider.dart';
import '../../providers/league_provider.dart';

class MatchNewsTab extends ConsumerWidget {
  final Fixture fixture;
  const MatchNewsTab({super.key, required this.fixture});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final news = ref.watch(teamNewsProvider('${fixture.homeTeam.name},${fixture.awayTeam.name}'));
    return news.when(loading: () => const Center(child: CircularProgressIndicator()), error: (_,__) => const _EmptyMatchTab(message: 'Match news is unavailable from the current news provider.'), data: (items) => items.isEmpty ? const _EmptyMatchTab(message: 'No related news has been published yet.') : ListView.separated(padding: const EdgeInsets.all(14), itemCount: items.length, separatorBuilder: (_,__) => const SizedBox(height: 10), itemBuilder: (context,i) {
      final item = items[i];
      return Container(padding: const EdgeInsets.all(12), decoration: BoxDecoration(color: AppColors.cardBackground, borderRadius: BorderRadius.circular(14)), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        if (item.image.isNotEmpty) ClipRRect(borderRadius: BorderRadius.circular(9), child: CachedNetworkImage(imageUrl: item.image, width: 82, height: 72, fit: BoxFit.cover, errorWidget: (_,__,___) => const SizedBox(width:82,height:72,child:Icon(Icons.newspaper)))) else const SizedBox(width:82,height:72,child:Icon(Icons.newspaper,color:AppColors.info)),
        const SizedBox(width: 11), Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(item.title, maxLines: 3, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w800)), const SizedBox(height: 5), Text(item.timeAgo, style: const TextStyle(color: AppColors.textMuted, fontSize: 11))])),
      ]));
    }));
  }
}

class MatchCommentaryTab extends ConsumerWidget {
  final Fixture fixture;
  const MatchCommentaryTab({super.key, required this.fixture});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final events = ref.watch(fixtureEventsProvider(fixture.id));
    return events.when(loading: () => const Center(child: CircularProgressIndicator()), error: (_,__) => const _EmptyMatchTab(message: 'Commentary could not be loaded.'), data: (items) {
      if (items.isEmpty) return const _EmptyMatchTab(message: 'No event commentary is available. Detailed text commentary depends on the match data provider.');
      final sorted = items.toList()..sort((a,b) => b.elapsed.compareTo(a.elapsed));
      return ListView.builder(padding: const EdgeInsets.all(16), itemCount: sorted.length, itemBuilder: (context,index) {
        final event = sorted[index];
        return _CommentaryEvent(event: event, home: event.teamId == fixture.homeTeam.id);
      });
    });
  }
}

class _CommentaryEvent extends StatelessWidget {
  final MatchEvent event; final bool home;
  const _CommentaryEvent({required this.event, required this.home});
  @override
  Widget build(BuildContext context) {
    final icon = event.isGoal ? Icons.sports_soccer : event.isRedCard ? Icons.rectangle : event.isYellowCard ? Icons.rectangle : event.isSub ? Icons.swap_vert : event.isVar ? Icons.tv : Icons.circle;
    final color = event.isRedCard ? Colors.redAccent : event.isYellowCard ? AppColors.gold : AppColors.info;
    return IntrinsicHeight(child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      SizedBox(width: 52, child: Text("${event.elapsed}'${event.extra != null ? '+${event.extra}' : ''}", style: const TextStyle(color: AppColors.info, fontWeight: FontWeight.w900))),
      Column(children: [Icon(icon, size: 17, color: color), Expanded(child: Container(width: 1, color: AppColors.border))]),
      const SizedBox(width: 12), Expanded(child: Container(margin: const EdgeInsets.only(bottom: 13), padding: const EdgeInsets.all(12), decoration: BoxDecoration(color: AppColors.cardBackground, borderRadius: BorderRadius.circular(12)), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(event.detail.isEmpty ? event.type : event.detail, style: const TextStyle(fontWeight: FontWeight.w800)), if (event.playerName.isNotEmpty) Text(event.playerName, style: const TextStyle(color: AppColors.textSecondary)), if (event.assistName?.isNotEmpty == true) Text('Assist: ${event.assistName}', style: const TextStyle(color: AppColors.textMuted, fontSize: 11)), Text(event.teamName, style: const TextStyle(color: AppColors.info, fontSize: 10)),
      ]))),
    ]));
  }
}

class MatchStandingsTab extends ConsumerWidget {
  final Fixture fixture;
  const MatchStandingsTab({super.key, required this.fixture});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final table = ref.watch(leagueStandingsProvider(fixture.league.id));
    return table.when(loading: () => const Center(child: CircularProgressIndicator()), error: (_,__) => const _EmptyMatchTab(message: 'Competition standings are unavailable from the connected provider.'), data: (rows) {
      if (rows.isEmpty) return const _EmptyMatchTab(message: 'No standings have been published for this competition.');
      return ListView(padding: const EdgeInsets.all(12), children: [
        Text(fixture.league.name, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w900)), const SizedBox(height: 10),
        Container(padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 8), decoration: BoxDecoration(color: AppColors.surface, borderRadius: BorderRadius.circular(9)), child: const Row(children: [SizedBox(width:28,child:Text('#')), Expanded(child:Text('CLUB')), _Col('P'), _Col('W'), _Col('D'), _Col('L'), _Col('GD'), _Col('PTS')])),
        for (final standing in rows) Container(padding: const EdgeInsets.symmetric(vertical: 11, horizontal: 8), decoration: BoxDecoration(color: standing.team.id == fixture.homeTeam.id || standing.team.id == fixture.awayTeam.id ? AppColors.primary.withValues(alpha: .13) : AppColors.cardBackground, border: const Border(bottom: BorderSide(color: AppColors.border, width: .35))), child: Row(children: [
          SizedBox(width:28,child:Text('${standing.rank}',style:const TextStyle(fontWeight:FontWeight.w800))), Expanded(child: Row(children: [if(standing.team.logoUrl.isNotEmpty) CachedNetworkImage(imageUrl:standing.team.logoUrl,width:20,height:20,errorWidget:(_,__,___)=>const Icon(Icons.shield,size:17)), const SizedBox(width:6), Expanded(child:Text(standing.team.name,maxLines:1,overflow:TextOverflow.ellipsis,style:const TextStyle(fontSize:11,fontWeight:FontWeight.w700)))])),
          _Col('${standing.all.played}'), _Col('${standing.all.win}'), _Col('${standing.all.draw}'), _Col('${standing.all.lose}'), _Col('${standing.goalsDiff}'), _Col('${standing.points}',strong:true),
        ])),
      ]);
    });
  }
}
class _Col extends StatelessWidget {
  final String value; final bool strong;
  const _Col(this.value,{this.strong=false});
  @override Widget build(BuildContext context)=>SizedBox(width:29,child:Text(value,textAlign:TextAlign.center,style:TextStyle(fontSize:10,fontWeight:strong?FontWeight.w900:FontWeight.w500,color:strong?AppColors.info:null)));
}
class _EmptyMatchTab extends StatelessWidget {
  final String message;
  const _EmptyMatchTab({required this.message});
  @override Widget build(BuildContext context)=>Center(child:Padding(padding:const EdgeInsets.all(28),child:Column(mainAxisSize:MainAxisSize.min,children:[const Icon(Icons.sports_soccer_outlined,size:42,color:AppColors.info),const SizedBox(height:12),Text(message,textAlign:TextAlign.center,style:const TextStyle(color:AppColors.textSecondary,height:1.4))])));
}
