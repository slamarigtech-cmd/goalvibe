import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:cached_network_image/cached_network_image.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../../core/constants/app_colors.dart';
import '../../providers/backend_api_provider.dart';

class AllSportsLiveScreen extends ConsumerStatefulWidget {
  const AllSportsLiveScreen({super.key});

  @override
  ConsumerState<AllSportsLiveScreen> createState() =>
      _AllSportsLiveScreenState();
}

class _AllSportsLiveScreenState extends ConsumerState<AllSportsLiveScreen> {
  List<Map<String, dynamic>> _events = [];
  bool _loading = true;
  String? _error;
  String _selectedSport = 'All';
  String _selectedMode = 'Live';
  Timer? _timer;

  static const _sports = [
    'All',
    'Football',
    'Basketball',
    'Tennis',
    'Cricket',
    'Rugby',
    'Baseball',
    'Ice Hockey',
    'American Football',
    'Volleyball',
    'Handball',
    'Badminton',
    'Table Tennis',
    'Motorsport',
    'Boxing/MMA',
  ];

  @override
  void initState() {
    super.initState();
    _fetchAllSports();
    _timer = Timer.periodic(
      const Duration(minutes: 2),
      (_) => _fetchAllSports(silent: true),
    );
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Future<void> _fetchAllSports({bool silent = false}) async {
    if (!silent && mounted) {
      setState(() {
        _loading = true;
        _error = null;
      });
    }
    try {
      final list = await ref
          .read(backendApiServiceProvider)
          .getSportsLive(mode: 'all');
      if (mounted) {
        setState(() {
          _events = list;
          _loading = false;
          _error = null;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = 'Failed to load multi-sport scores: $e';
          _loading = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final modeFiltered = _events.where((event) {
      if (_selectedMode == 'Live') return event['isLive'] == true;
      if (_selectedMode == 'Upcoming') return event['isUpcoming'] == true;
      if (_selectedMode == 'Results') return event['isFinished'] == true;
      return true;
    }).toList();
    final filtered = _selectedSport == 'All'
        ? modeFiltered
        : modeFiltered
              .where((event) => event['sport'] == _selectedSport)
              .toList();
    final liveCount = _events.where((event) => event['isLive'] == true).length;
    final upcomingCount = _events
        .where((event) => event['isUpcoming'] == true)
        .length;
    final resultCount = _events
        .where((event) => event['isFinished'] == true)
        .length;

    return Scaffold(
      appBar: AppBar(
        title: const Text('All Sports Live'),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh_rounded),
            onPressed: () => _fetchAllSports(),
          ),
        ],
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
            child: SegmentedButton<String>(
              segments: [
                ButtonSegment(
                  value: 'Live',
                  label: Text('Live ($liveCount)'),
                  icon: Icon(Icons.circle, size: 9),
                ),
                ButtonSegment(
                  value: 'Upcoming',
                  label: Text('Upcoming ($upcomingCount)'),
                ),
                ButtonSegment(
                  value: 'Results',
                  label: Text('Results ($resultCount)'),
                ),
              ],
              selected: {_selectedMode},
              onSelectionChanged: (selection) =>
                  setState(() => _selectedMode = selection.first),
              showSelectedIcon: false,
            ),
          ),
          SizedBox(
            height: 46,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
              itemCount: _sports.length,
              separatorBuilder: (_, __) => const SizedBox(width: 8),
              itemBuilder: (context, index) {
                final sport = _sports[index];
                final selected = sport == _selectedSport;
                return ChoiceChip(
                  label: Text(sport),
                  selected: selected,
                  selectedColor: AppColors.primary,
                  backgroundColor: AppColors.surface,
                  labelStyle: TextStyle(
                    color: selected ? Colors.black : AppColors.textSecondary,
                    fontWeight: FontWeight.w600,
                    fontSize: 12,
                  ),
                  onSelected: (_) => setState(() => _selectedSport = sport),
                );
              },
            ),
          ),
          Expanded(
            child: _loading
                ? const Center(
                    child: CircularProgressIndicator(color: AppColors.primary),
                  )
                : _error != null
                ? Center(
                    child: Text(
                      _error!,
                      style: const TextStyle(color: AppColors.textSecondary),
                    ),
                  )
                : filtered.isEmpty
                ? const Center(
                    child: Text(
                      'No events found for this sport right now.',
                      style: TextStyle(color: AppColors.textSecondary),
                    ),
                  )
                : RefreshIndicator(
                    onRefresh: _fetchAllSports,
                    color: AppColors.primary,
                    child: ListView.builder(
                      padding: const EdgeInsets.all(16),
                      itemCount: filtered.length,
                      itemBuilder: (context, index) {
                        final item = filtered[index];
                        final isLive = item['isLive'] == true;
                        return Container(
                          margin: const EdgeInsets.only(bottom: 12),
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: AppColors.cardBackground,
                            borderRadius: BorderRadius.circular(16),
                            border: Border.all(
                              color: isLive
                                  ? AppColors.primary.withValues(alpha: 0.45)
                                  : AppColors.border,
                            ),
                          ),
                          child: Column(
                            children: [
                              Row(
                                mainAxisAlignment:
                                    MainAxisAlignment.spaceBetween,
                                children: [
                                  Text(
                                    '${item['sport']} • ${item['league']}',
                                    style: const TextStyle(
                                      color: AppColors.textSecondary,
                                      fontSize: 11,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                  Container(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 8,
                                      vertical: 3,
                                    ),
                                    decoration: BoxDecoration(
                                      color: isLive
                                          ? AppColors.accent.withValues(
                                              alpha: 0.16,
                                            )
                                          : AppColors.surface,
                                      borderRadius: BorderRadius.circular(20),
                                    ),
                                    child: Text(
                                      '${item['statusShort'] ?? ''}',
                                      style: TextStyle(
                                        color: isLive
                                            ? AppColors.accent
                                            : AppColors.textSecondary,
                                        fontSize: 11,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 12),
                              Row(
                                children: [
                                  Expanded(
                                    child: _TeamCol(
                                      name: item['homeName'] ?? '',
                                      logo: item['homeLogo'] ?? '',
                                    ),
                                  ),
                                  Container(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 14,
                                      vertical: 6,
                                    ),
                                    decoration: BoxDecoration(
                                      color: AppColors.surface,
                                      borderRadius: BorderRadius.circular(10),
                                      border: Border.all(
                                        color: AppColors.border,
                                      ),
                                    ),
                                    child: Text(
                                      '${item['homeScore'] ?? '—'} - ${item['awayScore'] ?? '—'}',
                                      style: TextStyle(
                                        color: isLive
                                            ? AppColors.primary
                                            : AppColors.textPrimary,
                                        fontSize: 18,
                                        fontWeight: FontWeight.w800,
                                      ),
                                    ),
                                  ),
                                  Expanded(
                                    child: _TeamCol(
                                      name: item['awayName'] ?? '',
                                      logo: item['awayLogo'] ?? '',
                                    ),
                                  ),
                                ],
                              ),
                            ],
                          ),
                        );
                      },
                    ),
                  ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 4, 12, 10),
            child: InkWell(
              onTap: () => launchUrl(
                Uri.parse('https://sportscore.com/'),
                mode: LaunchMode.externalApplication,
              ),
              child: const Text(
                'Football data powered by SportScore',
                textAlign: TextAlign.center,
                style: TextStyle(
                  color: AppColors.textSecondary,
                  fontSize: 11,
                  decoration: TextDecoration.underline,
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _TeamCol extends StatelessWidget {
  final String name;
  final String logo;

  const _TeamCol({required this.name, required this.logo});

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        if (logo.isNotEmpty)
          CachedNetworkImage(
            imageUrl: logo,
            width: 36,
            height: 36,
            errorWidget: (_, __, ___) => const Icon(
              Icons.sports,
              size: 36,
              color: AppColors.textSecondary,
            ),
          )
        else
          const Icon(Icons.sports, size: 36, color: AppColors.textSecondary),
        const SizedBox(height: 6),
        Text(
          name,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          textAlign: TextAlign.center,
          style: const TextStyle(
            color: AppColors.textPrimary,
            fontSize: 12,
            fontWeight: FontWeight.w600,
          ),
        ),
      ],
    );
  }
}
