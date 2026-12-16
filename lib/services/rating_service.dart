import 'package:material_ui/material_ui.dart';
import 'package:hive_flutter/hive_flutter.dart';
import 'package:url_launcher/url_launcher.dart';

class RatingService {
  static final RatingService _instance = RatingService._internal();
  factory RatingService() => _instance;
  RatingService._internal();

  static const String _boxName = 'favorites';
  static const String _keySessionCount = 'rating_session_count';
  static const String _keyHasRated = 'rating_has_rated';
  static const String _keyHasDeclined = 'rating_has_declined';
  static const String _keyRemindSession = 'rating_remind_session';

  Box get _box => Hive.box(_boxName);

  static const String _playStorePackage = 'com.slamari.goalvibe';
  static final Uri _marketUri = Uri.parse('market://details?id=$_playStorePackage');
  static final Uri _webUri = Uri.parse('https://play.google.com/store/apps/details?id=$_playStorePackage');

  Future<void> openPlayStoreListing() async {
    try {
      if (await canLaunchUrl(_marketUri)) {
        await launchUrl(_marketUri, mode: LaunchMode.externalApplication);
      } else {
        await launchUrl(_webUri, mode: LaunchMode.externalApplication);
      }
    } catch (_) {
      await launchUrl(_webUri, mode: LaunchMode.externalApplication);
    }
  }

  void checkAndPromptRating(BuildContext context) {
    if (!_box.isOpen) return;

    final hasRated = _box.get(_keyHasRated, defaultValue: false) as bool;
    if (hasRated) return;

    final hasDeclined = _box.get(_keyHasDeclined, defaultValue: false) as bool;
    if (hasDeclined) return;

    final currentSessions = (_box.get(_keySessionCount, defaultValue: 0) as int) + 1;
    _box.put(_keySessionCount, currentSessions);

    final remindSession = _box.get(_keyRemindSession, defaultValue: 3) as int;

    // Prompt user on the 3rd session, or when reaching remind threshold
    if (currentSessions >= remindSession) {
      Future.delayed(const Duration(seconds: 3), () {
        if (context.mounted) {
          showRatingDialog(context);
        }
      });
    }
  }

  void showRatingDialog(BuildContext context, {bool force = false}) {
    showDialog(
      context: context,
      barrierDismissible: true,
      builder: (dialogCtx) => AlertDialog(
        backgroundColor: const Color(0xFF1B202A),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(20),
          side: BorderSide(color: const Color(0xFF00D084).withValues(alpha: 0.3), width: 1.2),
        ),
        contentPadding: const EdgeInsets.fromLTRB(24, 24, 24, 16),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: const Color(0xFF00D084).withValues(alpha: 0.12),
                shape: BoxShape.circle,
              ),
              child: const Icon(
                Icons.star_rounded,
                color: Color(0xFF00D084),
                size: 40,
              ),
            ),
            const SizedBox(height: 16),
            const Text(
              'Enjoying goalvibe?',
              textAlign: TextAlign.center,
              style: TextStyle(
                color: Colors.white,
                fontSize: 18,
                fontWeight: FontWeight.bold,
              ),
            ),
            const SizedBox(height: 8),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: List.generate(
                5,
                (index) => const Icon(Icons.star_rounded, color: Colors.amber, size: 24),
              ),
            ),
            const SizedBox(height: 12),
            Text(
              'Your rating helps us keep delivering fast live scores, AI match predictions, and deep tactical statistics. It only takes a second!',
              textAlign: TextAlign.center,
              style: TextStyle(
                color: Colors.white.withValues(alpha: 0.75),
                fontSize: 13,
                height: 1.4,
              ),
            ),
          ],
        ),
        actionsPadding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
        actionsAlignment: MainAxisAlignment.center,
        actions: [
          Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              ElevatedButton.icon(
                icon: const Icon(Icons.rate_review, size: 18),
                label: const Text(
                  'Rate on Google Play',
                  style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                ),
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF00D084),
                  foregroundColor: Colors.black,
                  padding: const EdgeInsets.symmetric(vertical: 12),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                ),
                onPressed: () {
                  if (_box.isOpen) {
                    _box.put(_keyHasRated, true);
                  }
                  Navigator.of(dialogCtx).pop();
                  openPlayStoreListing();
                },
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: TextButton(
                      onPressed: () {
                        if (_box.isOpen) {
                          final current = _box.get(_keySessionCount, defaultValue: 0) as int;
                          _box.put(_keyRemindSession, current + 4);
                        }
                        Navigator.of(dialogCtx).pop();
                      },
                      child: Text(
                        'Remind Later',
                        style: TextStyle(color: Colors.white.withValues(alpha: 0.6), fontSize: 12),
                      ),
                    ),
                  ),
                  Expanded(
                    child: TextButton(
                      onPressed: () {
                        if (_box.isOpen) {
                          _box.put(_keyHasDeclined, true);
                        }
                        Navigator.of(dialogCtx).pop();
                      },
                      child: Text(
                        'Not Now',
                        style: TextStyle(color: Colors.white.withValues(alpha: 0.4), fontSize: 12),
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ],
      ),
    );
  }
}
