import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/constants/app_colors.dart';
import '../../../data/datasources/local/favorites_service.dart';
import '../../../services/notification_service.dart';
import '../../../services/rating_service.dart';
import '../onboarding/onboarding_screen.dart';
import '../leagues/leagues_screen.dart';
import 'privacy_policy_screen.dart';
import 'terms_of_service_screen.dart';
import '../live_tv/live_tv_screen.dart';
import '../predictions/predictions_screen.dart';
import '../sports/all_sports_live_screen.dart';
import '../worldcup/world_cup_2026_screen.dart';
import '../auth/auth_screen.dart';
import '../auth/profile_screen.dart';
import '../players/players_screen.dart';
import '../premium/remove_ads_screen.dart';
import '../../providers/theme_provider.dart';
import '../../providers/purchase_provider.dart';

class MoreScreen extends ConsumerStatefulWidget {
  const MoreScreen({super.key});

  @override
  ConsumerState<MoreScreen> createState() => _MoreScreenState();
}

class _MoreScreenState extends ConsumerState<MoreScreen> {
  final FavoritesService _favoritesService = FavoritesService();
  bool _notificationsEnabled = true;
  bool _lineupAlertsEnabled = true;
  bool _kickoffAlertsEnabled = true;
  bool _goalAlertsEnabled = true;
  bool _aiDigestEnabled = true;
  bool _halfTimeAlertsEnabled = true;
  bool _fullTimeAlertsEnabled = true;
  bool _redCardAlertsEnabled = true;

  @override
  void initState() {
    super.initState();
    _notificationsEnabled = _favoritesService.areNotificationsEnabled();
    _lineupAlertsEnabled = _favoritesService.areLineupAlertsEnabled();
    _kickoffAlertsEnabled = _favoritesService.areKickoffAlertsEnabled();
    _goalAlertsEnabled = _favoritesService.areGoalAlertsEnabled();
    _aiDigestEnabled = _favoritesService.areAiDigestAlertsEnabled();
    _halfTimeAlertsEnabled = _favoritesService.areHalfTimeAlertsEnabled();
    _fullTimeAlertsEnabled = _favoritesService.areFullTimeAlertsEnabled();
    _redCardAlertsEnabled = _favoritesService.areRedCardAlertsEnabled();
  }

  Future<void> _rateApp() async {
    RatingService().showRatingDialog(context, force: true);
  }



  @override
  Widget build(BuildContext context) {
    final user = FirebaseAuth.instance.currentUser;
    final themeMode = ref.watch(themeModeProvider);

    return Scaffold(
      appBar: AppBar(
        title: Row(
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: Image.asset(
                'assets/images/app_logo.png',
                width: 28,
                height: 28,
              ),
            ),
            const SizedBox(width: 10),
            const Text('Menu & Settings', style: TextStyle(fontWeight: FontWeight.bold)),
          ],
        ),
      ),
      body: ListView(
        children: [
          Consumer(
            builder: (context, ref, _) {
              final isAdsRemoved = ref.watch(isAdsRemovedProvider);
              return Container(
                margin: const EdgeInsets.fromLTRB(16, 12, 16, 8),
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    colors: [
                      AppColors.gold.withValues(alpha: 0.20),
                      AppColors.cardBackground,
                    ],
                  ),
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(
                    color: isAdsRemoved
                        ? AppColors.primary.withValues(alpha: 0.6)
                        : AppColors.gold.withValues(alpha: 0.5),
                  ),
                ),
                child: ListTile(
                  leading: Icon(
                    isAdsRemoved
                        ? Icons.verified_rounded
                        : Icons.workspace_premium_rounded,
                    color: isAdsRemoved ? AppColors.primary : AppColors.gold,
                    size: 28,
                  ),
                  title: Text(
                    isAdsRemoved ? 'Pro Active — Ads Removed' : 'Remove All Ads',
                    style: const TextStyle(
                      color: AppColors.textPrimary,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  subtitle: Text(
                    isAdsRemoved
                        ? 'Thank you for supporting GoalVibe!'
                        : 'Upgrade to unlock an ad-free experience',
                    style: const TextStyle(
                      color: AppColors.textSecondary,
                      fontSize: 12,
                    ),
                  ),
                  trailing: const Icon(
                    Icons.chevron_right_rounded,
                    color: AppColors.textSecondary,
                  ),
                  onTap: () => Navigator.push(
                    context,
                    MaterialPageRoute(builder: (_) => const RemoveAdsScreen()),
                  ),
                ),
              );
            },
          ),
          // ── User Account Card ────────────────────────────────────────────
          InkWell(
            onTap: () {
              Navigator.push(
                context,
                MaterialPageRoute(builder: (_) => user != null ? const ProfileScreen() : const AuthScreen()),
              ).then((_) => setState(() {}));
            },
            child: Container(
              margin: const EdgeInsets.all(16),
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  colors: [AppColors.secondary, AppColors.secondary.withValues(alpha: 0.86)],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: AppColors.primary.withValues(alpha: 0.4)),
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withValues(alpha: 0.2),
                    blurRadius: 8,
                    offset: const Offset(0, 4),
                  ),
                ],
              ),
              child: Row(
                children: [
                  CircleAvatar(
                    radius: 26,
                    backgroundColor: AppColors.primary,
                    child: Text(
                      user?.email != null && user!.email!.isNotEmpty ? user.email![0].toUpperCase() : 'G',
                      style: const TextStyle(fontSize: 22, fontWeight: FontWeight.bold, color: Colors.black),
                    ),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          user?.email ?? 'Sign in / Create Account',
                          style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold, color: Colors.white),
                        ),
                        const SizedBox(height: 3),
                        Text(
                          user != null ? 'goalvibe Member · Tap for profile' : 'Tap to sync your account & favorites',
                          style: const TextStyle(color: Colors.grey, fontSize: 11),
                        ),
                      ],
                    ),
                  ),
                  const Icon(Icons.arrow_forward_ios, size: 16, color: AppColors.primary),
                ],
              ),
            ),
          ),

          // ── Theme Switcher Tile ──────────────────────────────────────────
          _buildSectionHeader('Appearance'),
          ListTile(
            leading: Icon(
              themeMode == ThemeMode.dark ? Icons.dark_mode : Icons.light_mode,
              color: AppColors.primary,
            ),
            title: const Text('App Theme'),
            subtitle: Text(themeMode == ThemeMode.dark ? 'Dark Mode (Active)' : 'Light Mode (Active)'),
            trailing: Switch(
              value: themeMode == ThemeMode.dark,
              activeThumbColor: AppColors.primary,
              onChanged: (val) {
                ref.read(themeModeProvider.notifier).setThemeMode(val ? ThemeMode.dark : ThemeMode.light);
              },
            ),
          ),

          // ── Football Hub ─────────────────────────────────────────────────
          _buildSectionHeader('Competitions & Broadcasts'),
          ListTile(
            leading: Container(
              padding: const EdgeInsets.all(6),
              decoration: BoxDecoration(
                color: const Color(0xFF00D084).withValues(alpha: 0.15),
                borderRadius: BorderRadius.circular(8),
              ),
              child: const Icon(Icons.smart_toy_rounded, color: Color(0xFF00D084), size: 20),
            ),
            title: Row(
              children: [
                const Text('AI Match Forecasts'),
                const SizedBox(width: 8),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                  decoration: BoxDecoration(
                    color: const Color(0xFF00D084),
                    borderRadius: BorderRadius.circular(4),
                  ),
                  child: const Text(
                    'NEW',
                    style: TextStyle(color: Colors.black, fontSize: 9, fontWeight: FontWeight.bold),
                  ),
                ),
              ],
            ),
            subtitle: const Text('Statistical score forecasts, xG models & tactical breakdown'),
            trailing: const Icon(Icons.arrow_forward_ios, size: 16),
            onTap: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const PredictionsScreen()),
            ),
          ),
          ListTile(
            leading: const Icon(Icons.emoji_events_rounded, color: AppColors.gold),
            title: const Text('World Cup 2026'),
            subtitle: const Text('USA • Canada • Mexico — Live matches & news'),
            trailing: const Icon(Icons.arrow_forward_ios, size: 16),
            onTap: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const WorldCup2026Screen()),
            ),
          ),
          ListTile(
            leading: const Icon(Icons.public_rounded, color: AppColors.primary),
            title: const Text('All Sports Live'),
            subtitle: const Text('NBA, NFL, MLB, NHL & ATP Tennis real-time scores'),
            trailing: const Icon(Icons.arrow_forward_ios, size: 16),
            onTap: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const AllSportsLiveScreen()),
            ),
          ),

          ListTile(
            leading: const Icon(Icons.emoji_events, color: AppColors.primary),
            title: const Text('Leagues & Standings'),
            subtitle: const Text('Premier League, Champions League, La Liga, Serie A'),
            trailing: const Icon(Icons.arrow_forward_ios, size: 16),
            onTap: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const LeaguesScreen()),
            ),
          ),
          ListTile(
            leading: const Icon(Icons.live_tv, color: AppColors.primary),
            title: const Text('TV Guide & Highlights'),
            subtitle: const Text('Official broadcast schedules and match clip summaries'),
            trailing: const Icon(Icons.arrow_forward_ios, size: 16),
            onTap: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const LiveTvScreen()),
            ),
          ),


          ListTile(
            leading: const Icon(Icons.groups_2_rounded, color: AppColors.info),
            title: const Text('Players & Profiles'),
            subtitle: const Text('Search player squads, biographies and season profiles'),
            trailing: const Icon(Icons.arrow_forward_ios, size: 16),
            onTap: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const PlayersScreen()),
            ),
          ),

          // ── Club Preferences ─────────────────────────────────────────────
          _buildSectionHeader('Preferences & Clubs'),
          ListTile(
            leading: const Icon(Icons.favorite, color: AppColors.primary),
            title: const Text('Manage Followed Clubs'),
            subtitle: const Text('Add, remove or customize your favourite clubs'),
            trailing: const Icon(Icons.arrow_forward_ios, size: 16),
            onTap: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const OnboardingScreen(isInitialLaunch: false)),
            ),
          ),

          // ── Push Notification Settings ───────────────────────────────────
          _buildSectionHeader('Push Notifications'),
          SwitchListTile(
            title: const Text('Match & News Alerts'),
            subtitle: const Text('Receive background alerts even when app is closed'),
            value: _notificationsEnabled,
            activeThumbColor: AppColors.primary,
            onChanged: (val) async {
              setState(() => _notificationsEnabled = val);
              final messenger = ScaffoldMessenger.of(context);
              await _favoritesService.setNotificationsEnabled(val);
              await NotificationService().syncUserTopicSubscriptions();
              if (!mounted) return;
              messenger.showSnackBar(
                SnackBar(
                  content: Text(val ? 'Notifications enabled' : 'Notifications muted'),
                  duration: const Duration(seconds: 2),
                  backgroundColor: AppColors.secondary,
                ),
              );
            },
          ),
          if (_notificationsEnabled) ...[
            SwitchListTile(
              title: const Text('Lineups Announced Alerts', style: TextStyle(fontSize: 14)),
              subtitle: const Text('Alert ~45m before kickoff when starting XIs drop', style: TextStyle(fontSize: 12)),
              value: _lineupAlertsEnabled,
              activeThumbColor: AppColors.primary,
              onChanged: (val) async {
                setState(() => _lineupAlertsEnabled = val);
                await _favoritesService.setLineupAlertsEnabled(val);
              },
            ),
            SwitchListTile(
              title: const Text('Match Kickoff Reminders', style: TextStyle(fontSize: 14)),
              subtitle: const Text('Alert right before your clubs kick off', style: TextStyle(fontSize: 12)),
              value: _kickoffAlertsEnabled,
              activeThumbColor: AppColors.primary,
              onChanged: (val) async {
                setState(() => _kickoffAlertsEnabled = val);
                await _favoritesService.setKickoffAlertsEnabled(val);
              },
            ),
            SwitchListTile(
              title: const Text('Live Goal Alerts', style: TextStyle(fontSize: 14)),
              subtitle: const Text('Instant score & goal updates', style: TextStyle(fontSize: 12)),
              value: _goalAlertsEnabled,
              activeThumbColor: AppColors.primary,
              onChanged: (val) async {
                setState(() => _goalAlertsEnabled = val);
                await _favoritesService.setGoalAlertsEnabled(val);
              },
            ),
            SwitchListTile(
              title: const Text('Half-Time Alerts', style: TextStyle(fontSize: 14)),
              subtitle: const Text('Notify when a followed match reaches half-time', style: TextStyle(fontSize: 12)),
              value: _halfTimeAlertsEnabled,
              activeThumbColor: AppColors.primary,
              onChanged: (val) async {
                setState(() => _halfTimeAlertsEnabled = val);
                await _favoritesService.setHalfTimeAlertsEnabled(val);
              },
            ),
            SwitchListTile(
              title: const Text('Full-Time Alerts', style: TextStyle(fontSize: 14)),
              subtitle: const Text('Notify when a followed match is completed', style: TextStyle(fontSize: 12)),
              value: _fullTimeAlertsEnabled,
              activeThumbColor: AppColors.primary,
              onChanged: (val) async {
                setState(() => _fullTimeAlertsEnabled = val);
                await _favoritesService.setFullTimeAlertsEnabled(val);
              },
            ),
            SwitchListTile(
              title: const Text('Red Card Alerts', style: TextStyle(fontSize: 14)),
              subtitle: const Text('Show red-card alerts while viewing a match centre', style: TextStyle(fontSize: 12)),
              value: _redCardAlertsEnabled,
              activeThumbColor: AppColors.primary,
              onChanged: (val) async {
                setState(() => _redCardAlertsEnabled = val);
                await _favoritesService.setRedCardAlertsEnabled(val);
              },
            ),
            SwitchListTile(
              title: const Text('Daily Top AI Match Forecast', style: TextStyle(fontSize: 14)),
              subtitle: const Text('High-confidence match forecasts & tactical alerts', style: TextStyle(fontSize: 12)),
              value: _aiDigestEnabled,
              activeThumbColor: AppColors.primary,
              onChanged: (val) async {
                setState(() => _aiDigestEnabled = val);
                await _favoritesService.setAiDigestAlertsEnabled(val);
                await NotificationService().syncUserTopicSubscriptions();
              },
            ),
          ],

          // ── App Settings & Support ───────────────────────────────────────
          _buildSectionHeader('Support & Legal'),
          ListTile(
            title: const Text('Rate App'),
            subtitle: const Text('Enjoying the app? Rate us on Google Play'),
            trailing: const Icon(Icons.star, color: Colors.amber),
            onTap: _rateApp,
          ),
          ListTile(
            title: const Text('Privacy Policy'),
            trailing: const Icon(Icons.arrow_forward_ios, size: 16),
            onTap: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const PrivacyPolicyScreen()),
            ),
          ),
          ListTile(
            title: const Text('Terms of Service'),
            trailing: const Icon(Icons.arrow_forward_ios, size: 16),
            onTap: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const TermsOfServiceScreen()),
            ),
          ),
          ListTile(
            title: const Text('About GoalVibe'),
            subtitle: const Text('Version 1.1.0 · Professional Live Scores'),
            trailing: const Icon(Icons.info_outline),
            onTap: () {
              showAboutDialog(
                context: context,
                applicationName: 'GoalVibe',
                applicationVersion: '1.1.0',
                applicationIcon: ClipRRect(
                  borderRadius: BorderRadius.circular(12),
                  child: Image.asset('assets/images/app_logo.png', width: 48, height: 48),
                ),
                children: [
                  const Text('Your ultimate professional football companion for live scores, fixtures, lineups, statistics, AI predictions and community voting.'),
                ],
              );
            },
          ),
          const SizedBox(height: 24),
        ],
      ),
    );
  }

  Widget _buildSectionHeader(String title) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      color: Theme.of(context).cardColor.withValues(alpha: 0.5),
      child: Text(
        title.toUpperCase(),
        style: const TextStyle(fontWeight: FontWeight.bold, color: Colors.grey, fontSize: 12),
      ),
    );
  }
}
