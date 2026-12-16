import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:cached_network_image/cached_network_image.dart';
import '../../../../core/constants/app_colors.dart';
import '../../../../domain/entities/player.dart';
import '../../providers/team_provider.dart';
import '../../../../core/constants/api_constants.dart';

class PlayerDetailScreen extends ConsumerWidget {
  final Player player;
  final String teamName;
  final String teamLogo;
  final bool includeRemoteProfile;

  const PlayerDetailScreen({
    super.key,
    required this.player,
    this.teamName = '',
    this.teamLogo = '',
    this.includeRemoteProfile = false,
  });

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final remoteProfile = includeRemoteProfile
        ? ref
            .watch(playerProfileProvider('${player.id}-${ApiConstants.season}'))
        : null;
    return Scaffold(
      backgroundColor: AppColors.background,
      body: CustomScrollView(
        slivers: [
          _buildSliverAppBar(context),
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.all(16.0),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  _buildHeaderCard(),
                  const SizedBox(height: 16),
                  _buildQuickStatsGrid(),
                  if (remoteProfile != null) ...[
                    const SizedBox(height: 16),
                    remoteProfile.when(
                      data: _buildSeasonStats,
                      loading: () =>
                          const Center(child: CircularProgressIndicator()),
                      error: (error, _) => Text(
                        'Player profile provider failed: $error',
                        style: const TextStyle(color: Colors.orangeAccent),
                      ),
                    ),
                  ],
                  const SizedBox(height: 16),
                  if (player.description.isNotEmpty) ...[
                    _buildBioCard(),
                    const SizedBox(height: 16),
                  ],
                  _buildCareerInfoCard(),
                  const SizedBox(height: 32),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSliverAppBar(BuildContext context) {
    return SliverAppBar(
      expandedHeight: 260,
      pinned: true,
      backgroundColor: AppColors.secondary,
      leading: IconButton(
        icon: const Icon(Icons.arrow_back, color: Colors.white),
        onPressed: () => Navigator.pop(context),
      ),
      flexibleSpace: FlexibleSpaceBar(
        titlePadding: const EdgeInsets.only(left: 56, bottom: 16, right: 16),
        title: Text(
          player.name,
          style: const TextStyle(
            color: Colors.white,
            fontSize: 18,
            fontWeight: FontWeight.bold,
            shadows: [Shadow(color: Colors.black, blurRadius: 4)],
          ),
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
        ),
        background: Stack(
          fit: StackFit.expand,
          children: [
            Container(
              decoration: const BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [
                    Color(0xFF1E293B),
                    Color(0xFF0F172A),
                  ],
                ),
              ),
            ),
            Center(
              child: ClipRRect(
                borderRadius: BorderRadius.circular(20),
                child: CachedNetworkImage(
                  imageUrl: player.photo.isNotEmpty
                      ? player.photo
                      : 'https://ui-avatars.com/api/?name=${Uri.encodeComponent(player.name.isNotEmpty ? player.name : "Player")}&background=1E293B&color=00D563&size=300&bold=true',
                  height: 190,
                  fit: BoxFit.contain,
                  errorWidget: (_, __, ___) => const Icon(
                    Icons.person,
                    size: 100,
                    color: Colors.white24,
                  ),
                ),
              ),
            ),
            Container(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [
                    Colors.transparent,
                    AppColors.background.withValues(alpha: 0.95),
                  ],
                ),
              ),
            ),
            if (player.number.isNotEmpty)
              Positioned(
                top: 70,
                right: 20,
                child: Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                  decoration: BoxDecoration(
                    color: AppColors.primary.withValues(alpha: 0.2),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: AppColors.primary, width: 1.5),
                  ),
                  child: Text(
                    '#${player.number}',
                    style: const TextStyle(
                      color: AppColors.primary,
                      fontSize: 22,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }

  Widget _buildHeaderCard() {
    return Card(
      color: AppColors.cardBackground,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Row(
          children: [
            if (teamLogo.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(right: 14.0),
                child: CachedNetworkImage(
                  imageUrl: teamLogo,
                  width: 44,
                  height: 44,
                  errorWidget: (_, __, ___) =>
                      const Icon(Icons.shield, size: 40),
                ),
              ),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    player.name,
                    style: const TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.bold,
                      color: Colors.white,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    teamName.isNotEmpty ? teamName : 'Team unavailable',
                    style:
                        const TextStyle(fontSize: 13, color: AppColors.primary),
                  ),
                ],
              ),
            ),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
              decoration: BoxDecoration(
                color: AppColors.primary.withValues(alpha: 0.15),
                borderRadius: BorderRadius.circular(8),
              ),
              child: Text(
                player.position.isNotEmpty ? player.position : 'Player',
                style: const TextStyle(
                  color: AppColors.primary,
                  fontWeight: FontWeight.w600,
                  fontSize: 12,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildQuickStatsGrid() {
    return Card(
      color: AppColors.cardBackground,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Player Details',
              style: TextStyle(
                fontSize: 15,
                fontWeight: FontWeight.bold,
                color: AppColors.primary,
              ),
            ),
            const SizedBox(height: 14),
            Row(
              children: [
                Expanded(
                  child: _buildStatItem(
                    Icons.flag,
                    'Nationality',
                    player.nationality.isNotEmpty ? player.nationality : 'N/A',
                  ),
                ),
                Expanded(
                  child: _buildStatItem(
                    Icons.calendar_today,
                    'Age',
                    player.age > 0 ? '${player.age} yrs' : 'N/A',
                  ),
                ),
              ],
            ),
            const SizedBox(height: 14),
            Row(
              children: [
                Expanded(
                  child: _buildStatItem(
                    Icons.height,
                    'Height',
                    player.height.isNotEmpty ? player.height : 'N/A',
                  ),
                ),
                Expanded(
                  child: _buildStatItem(
                    Icons.fitness_center,
                    'Weight',
                    player.weight.isNotEmpty ? player.weight : 'N/A',
                  ),
                ),
              ],
            ),
            if (player.birthDate.isNotEmpty) ...[
              const SizedBox(height: 14),
              _buildStatItem(
                Icons.cake,
                'Birth Date',
                player.birthDate.length >= 10
                    ? player.birthDate.substring(0, 10)
                    : player.birthDate,
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildStatItem(IconData icon, String label, String value) {
    return Row(
      children: [
        Container(
          padding: const EdgeInsets.all(8),
          decoration: BoxDecoration(
            color: AppColors.secondary,
            borderRadius: BorderRadius.circular(8),
          ),
          child: Icon(icon, size: 18, color: AppColors.primary),
        ),
        const SizedBox(width: 10),
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              label,
              style: const TextStyle(fontSize: 11, color: Colors.grey),
            ),
            Text(
              value,
              style: const TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.bold,
                color: Colors.white,
              ),
            ),
          ],
        ),
      ],
    );
  }

  Widget _buildBioCard() {
    return Card(
      color: AppColors.cardBackground,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Row(
              children: [
                Icon(Icons.menu_book, color: AppColors.primary, size: 18),
                SizedBox(width: 8),
                Text(
                  'Biography',
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.bold,
                    color: AppColors.primary,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            Text(
              player.description,
              style: const TextStyle(
                fontSize: 13,
                color: Colors.white70,
                height: 1.5,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildCareerInfoCard() {
    return Card(
      color: AppColors.cardBackground,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Row(
              children: [
                Icon(Icons.workspace_premium,
                    color: AppColors.primary, size: 18),
                SizedBox(width: 8),
                Text(
                  'Profile information',
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.bold,
                    color: AppColors.primary,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            _buildBadgeRow(
              Icons.sports_soccer,
              'Position',
              player.position.isNotEmpty ? player.position : 'Not provided',
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildSeasonStats(Map<String, dynamic> profile) {
    final entries = (profile['statistics'] as List? ?? const [])
        .whereType<Map>()
        .map((item) => Map<String, dynamic>.from(item))
        .toList();
    if (entries.isEmpty) {
      return const Text(
        'No season statistics were returned for this player.',
        style: TextStyle(color: Colors.white70),
      );
    }

    return Card(
      color: AppColors.cardBackground,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Season statistics · ${profile['season'] ?? ApiConstants.season}',
              style: const TextStyle(
                color: AppColors.primary,
                fontWeight: FontWeight.bold,
              ),
            ),
            const SizedBox(height: 8),
            for (final item in entries)
              _buildBadgeRow(
                Icons.query_stats,
                item['league'] is Map
                    ? (item['league']['name']?.toString() ?? 'Competition')
                    : 'Competition',
                '${item['games']?['appearences'] ?? item['games']?['appearances'] ?? '—'} apps · '
                '${item['goals']?['total'] ?? '—'} goals · '
                '${item['goals']?['assists'] ?? '—'} assists',
              ),
          ],
        ),
      ),
    );
  }

  Widget _buildBadgeRow(IconData icon, String title, String subtitle) {
    return Row(
      children: [
        Icon(icon, size: 16, color: Colors.grey),
        const SizedBox(width: 10),
        Text(title, style: const TextStyle(color: Colors.grey, fontSize: 13)),
        const Spacer(),
        Text(
          subtitle,
          style: const TextStyle(
              color: Colors.white, fontWeight: FontWeight.w600, fontSize: 13),
        ),
      ],
    );
  }
}
