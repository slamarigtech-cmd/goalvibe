import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:cached_network_image/cached_network_image.dart';
import '../../../domain/entities/news_article.dart';
import '../../providers/team_provider.dart';
import '../../providers/favorites_provider.dart';
import '../../widgets/banner_ad_widget.dart';
import '../common/in_app_article_screen.dart';
import '../onboarding/onboarding_screen.dart';

class NewsScreen extends ConsumerStatefulWidget {
  final int initialTabIndex;

  const NewsScreen({super.key, this.initialTabIndex = 0});

  @override
  ConsumerState<NewsScreen> createState() => _NewsScreenState();
}

class _NewsScreenState extends ConsumerState<NewsScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabController;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(
      length: 3,
      vsync: this,
      initialIndex: widget.initialTabIndex,
    );
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final worldNewsAsync = ref.watch(generalNewsProvider);
    final myTeamsNewsAsync = ref.watch(favoriteTeamsNewsProvider);
    final transferNewsAsync = ref.watch(transferNewsProvider);
    final favCount = ref.watch(favoritesProvider).length;
    final colors = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Newsroom'),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            tooltip: 'Refresh News',
            onPressed: () {
              ref.invalidate(generalNewsProvider);
              ref.invalidate(favoriteTeamsNewsProvider);
              ref.invalidate(transferNewsProvider);
            },
          ),
        ],
      ),
      bottomNavigationBar: const BannerAdWidget(),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'THE GAME, IN CONTEXT',
                        style: TextStyle(
                          color: colors.primary,
                          fontSize: 10,
                          fontWeight: FontWeight.w800,
                          letterSpacing: 1.2,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        'Stories shaping football today',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                    ],
                  ),
                ),
                Icon(
                  Icons.auto_stories_rounded,
                  color: colors.primary,
                  size: 24,
                ),
              ],
            ),
          ),
          TabBar(
            controller: _tabController,
            indicatorColor: colors.primary,
            indicatorWeight: 2,
            labelColor: colors.primary,
            unselectedLabelColor: colors.onSurfaceVariant,
            dividerColor: colors.outlineVariant,
            labelStyle: const TextStyle(
              fontWeight: FontWeight.w700,
              fontSize: 12,
            ),
            tabs: [
              const Tab(text: 'World'),
              Tab(text: 'My Teams ($favCount)'),
              const Tab(text: 'Transfers'),
            ],
          ),
          Expanded(
            child: TabBarView(
              controller: _tabController,
              children: [
                _buildNewsList(
                  asyncValue: worldNewsAsync,
                  onRefresh: () async => ref.invalidate(generalNewsProvider),
                  emptyMessage: 'No world news available at the moment.',
                ),
                favCount == 0
                    ? _buildNoFavoritesPrompt()
                    : _buildNewsList(
                        asyncValue: myTeamsNewsAsync,
                        onRefresh: () async =>
                            ref.invalidate(favoriteTeamsNewsProvider),
                        emptyMessage:
                            'No recent news found for your followed clubs. Check back soon or follow more clubs!',
                        showAddClubsBanner: true,
                      ),
                _buildNewsList(
                  asyncValue: transferNewsAsync,
                  onRefresh: () async => ref.invalidate(transferNewsProvider),
                  emptyMessage: 'No transfer rumors at the moment.',
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildNoFavoritesPrompt() {
    final colors = Theme.of(context).colorScheme;
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 32),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                color: colors.surfaceContainerHighest,
                shape: BoxShape.circle,
                boxShadow: [
                  BoxShadow(
                    color: colors.primary.withValues(alpha: 0.2),
                    blurRadius: 20,
                  ),
                ],
              ),
              child: Icon(
                Icons.favorite_border,
                size: 54,
                color: colors.primary,
              ),
            ),
            const SizedBox(height: 20),
            Text(
              'No Followed Clubs Yet',
              style: TextStyle(
                color: colors.onSurface,
                fontSize: 18,
                fontWeight: FontWeight.bold,
              ),
            ),
            const SizedBox(height: 8),
            Text(
              'Follow your favourite football clubs to get breaking team news, transfer updates & match notifications.',
              textAlign: TextAlign.center,
              style: TextStyle(
                color: colors.onSurfaceVariant,
                fontSize: 13,
                height: 1.4,
              ),
            ),
            const SizedBox(height: 20),
            ElevatedButton.icon(
              icon: const Icon(Icons.add_circle),
              label: const Text(
                'PICK CLUBS TO FOLLOW',
                style: TextStyle(fontWeight: FontWeight.bold),
              ),
              style: ElevatedButton.styleFrom(
                backgroundColor: colors.primary,
                foregroundColor: colors.onPrimary,
                padding: const EdgeInsets.symmetric(
                  horizontal: 24,
                  vertical: 12,
                ),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
              ),
              onPressed: () => Navigator.push(
                context,
                MaterialPageRoute(
                  builder: (_) =>
                      const OnboardingScreen(isInitialLaunch: false),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildNewsList({
    required AsyncValue<List<NewsArticle>> asyncValue,
    required Future<void> Function() onRefresh,
    required String emptyMessage,
    bool showAddClubsBanner = false,
  }) {
    final colors = Theme.of(context).colorScheme;
    return asyncValue.when(
      loading: () =>
          Center(child: CircularProgressIndicator(color: colors.primary)),
      error: (err, _) => Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(Icons.cloud_off, size: 48, color: colors.onSurfaceVariant),
              const SizedBox(height: 12),
              Text(
                'Failed to load news articles',
                style: TextStyle(
                  color: colors.onSurface,
                  fontWeight: FontWeight.bold,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                err.toString(),
                textAlign: TextAlign.center,
                style: TextStyle(color: colors.onSurfaceVariant, fontSize: 11),
                maxLines: 2,
              ),
              const SizedBox(height: 16),
              ElevatedButton.icon(
                icon: const Icon(Icons.refresh, size: 18),
                label: const Text(
                  'RETRY',
                  style: TextStyle(fontWeight: FontWeight.bold),
                ),
                style: ElevatedButton.styleFrom(
                  backgroundColor: colors.primary,
                  foregroundColor: colors.onPrimary,
                ),
                onPressed: onRefresh,
              ),
            ],
          ),
        ),
      ),
      data: (articles) {
        if (articles.isEmpty) {
          return Center(
            child: Padding(
              padding: const EdgeInsets.all(32),
              child: Text(
                emptyMessage,
                textAlign: TextAlign.center,
                style: TextStyle(color: colors.onSurfaceVariant),
              ),
            ),
          );
        }

        final heroArticle = articles.first;
        final listArticles = articles.length > 1
            ? articles.sublist(1)
            : <NewsArticle>[];

        return RefreshIndicator(
          onRefresh: onRefresh,
          color: colors.primary,
          child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 14, 16, 24),
            children: [
              if (showAddClubsBanner)
                Container(
                  margin: const EdgeInsets.only(bottom: 12),
                  padding: const EdgeInsets.symmetric(
                    horizontal: 14,
                    vertical: 10,
                  ),
                  decoration: BoxDecoration(
                    color: colors.surfaceContainerHighest,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: colors.outlineVariant),
                  ),
                  child: Row(
                    children: [
                      Icon(
                        Icons.shield_outlined,
                        color: colors.primary,
                        size: 20,
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          'Showing news for your followed clubs',
                          style: TextStyle(
                            color: colors.onSurface,
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                      TextButton(
                        onPressed: () => Navigator.push(
                          context,
                          MaterialPageRoute(
                            builder: (_) =>
                                const OnboardingScreen(isInitialLaunch: false),
                          ),
                        ),
                        child: Text(
                          'Edit',
                          style: TextStyle(color: colors.primary, fontSize: 12),
                        ),
                      ),
                    ],
                  ),
                ),
              _FeaturedNewsCard(
                article: heroArticle,
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(
                    builder: (_) => InAppArticleScreen(article: heroArticle),
                  ),
                ),
              ),
              const SizedBox(height: 20),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 2),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        'LATEST HEADLINES',
                        style: TextStyle(
                          color: colors.onSurface,
                          fontSize: 12,
                          fontWeight: FontWeight.w800,
                          letterSpacing: 0.8,
                        ),
                      ),
                    ),
                    Text(
                      '${listArticles.length} stories',
                      style: TextStyle(
                        color: colors.onSurfaceVariant,
                        fontSize: 11,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 10),
              ...listArticles.map(
                (article) => _NewsCard(
                  article: article,
                  onTap: () => Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) => InAppArticleScreen(article: article),
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 24),
            ],
          ),
        );
      },
    );
  }
}

class _FeaturedNewsCard extends StatelessWidget {
  final NewsArticle article;
  final VoidCallback onTap;

  const _FeaturedNewsCard({required this.article, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    const imageHeight = 260.0;
    final source = article.source.trim().isEmpty ? 'Football' : article.source;
    return Card(
      clipBehavior: Clip.hardEdge,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
      child: InkWell(
        onTap: onTap,
        child: SizedBox(
          height: imageHeight,
          child: Stack(
            fit: StackFit.expand,
            children: [
              if (article.image.isNotEmpty)
                CachedNetworkImage(
                  imageUrl: article.image,
                  fit: BoxFit.cover,
                  placeholder: (_, _) =>
                      Container(color: colors.surfaceContainerHighest),
                  errorWidget: (_, _, _) => Container(
                    color: colors.surfaceContainerHighest,
                    child: Icon(
                      Icons.newspaper_rounded,
                      size: 52,
                      color: colors.onSurfaceVariant,
                    ),
                  ),
                )
              else
                Container(
                  color: colors.surfaceContainerHighest,
                  child: Icon(
                    Icons.newspaper_rounded,
                    size: 52,
                    color: colors.onSurfaceVariant,
                  ),
                ),
              const DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [Colors.black12, Colors.black87],
                    stops: [0.1, 1],
                  ),
                ),
              ),
              Positioned(
                top: 14,
                left: 14,
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 6,
                  ),
                  decoration: BoxDecoration(
                    color: colors.primary,
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Text(
                    'TOP STORY',
                    style: TextStyle(
                      color: colors.onPrimary,
                      fontSize: 9,
                      fontWeight: FontWeight.w900,
                      letterSpacing: 0.8,
                    ),
                  ),
                ),
              ),
              Positioned(
                left: 16,
                right: 16,
                bottom: 16,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      source.toUpperCase(),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        color: Colors.white.withValues(alpha: 0.78),
                        fontSize: 10,
                        fontWeight: FontWeight.w700,
                        letterSpacing: 0.8,
                      ),
                    ),
                    const SizedBox(height: 7),
                    Text(
                      article.title,
                      maxLines: 3,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 20,
                        fontWeight: FontWeight.w800,
                        height: 1.2,
                      ),
                    ),
                    if (article.description.isNotEmpty) ...[
                      const SizedBox(height: 6),
                      Text(
                        article.description,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          color: Colors.white.withValues(alpha: 0.82),
                          fontSize: 12,
                          height: 1.35,
                        ),
                      ),
                    ],
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        const Icon(
                          Icons.schedule_rounded,
                          color: Colors.white70,
                          size: 14,
                        ),
                        const SizedBox(width: 5),
                        Text(
                          article.timeAgo,
                          style: const TextStyle(
                            color: Colors.white70,
                            fontSize: 11,
                          ),
                        ),
                        const Spacer(),
                        const Text(
                          'Read story',
                          style: TextStyle(
                            color: Colors.white,
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const SizedBox(width: 5),
                        const Icon(
                          Icons.arrow_forward_rounded,
                          color: Colors.white,
                          size: 15,
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _NewsCard extends StatelessWidget {
  final NewsArticle article;
  final VoidCallback onTap;

  const _NewsCard({required this.article, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final source = article.source.trim().isEmpty
        ? 'Football'
        : article.source.trim();
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      clipBehavior: Clip.antiAlias,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(14),
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(12),
                child: article.image.isNotEmpty
                    ? CachedNetworkImage(
                        imageUrl: article.image,
                        width: 94,
                        height: 88,
                        fit: BoxFit.cover,
                        placeholder: (_, _) => Container(
                          width: 94,
                          height: 88,
                          color: colors.surfaceContainerHighest,
                        ),
                        errorWidget: (_, _, _) => Container(
                          width: 94,
                          height: 88,
                          color: colors.surfaceContainerHighest,
                          child: Icon(
                            Icons.newspaper_rounded,
                            color: colors.onSurfaceVariant,
                          ),
                        ),
                      )
                    : Container(
                        width: 94,
                        height: 88,
                        color: colors.surfaceContainerHighest,
                        child: Icon(
                          Icons.newspaper_rounded,
                          color: colors.onSurfaceVariant,
                        ),
                      ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      article.title,
                      maxLines: 3,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        color: colors.onSurface,
                        fontWeight: FontWeight.bold,
                        fontSize: 14,
                        height: 1.3,
                      ),
                    ),
                    const SizedBox(height: 9),
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            source,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              color: colors.primary,
                              fontSize: 10,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                        Text(
                          article.timeAgo,
                          style: TextStyle(
                            color: colors.onSurfaceVariant,
                            fontSize: 10,
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
