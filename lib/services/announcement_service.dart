import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:package_info_plus/package_info_plus.dart';
import '../models/announcement_model.dart';

class AnnouncementService {
  final FirebaseFirestore _db = FirebaseFirestore.instance;
  static const String _dismissedKeyPrefix = 'announcement_dismissed_';

  /// Fetches the most relevant active announcement for the current user/version.
  Future<AnnouncementModel?> getActiveAnnouncement() async {
    try {
      final now = DateTime.now();

      // 1. Fetch campaigns active by date
      // Note: Firestore limitation prevents inequality filters on multiple fields.
      // We will filter 'validTo' >= now in client side or use a different index strategy.
      // For simplicity with small dataset, we fetch active campaigns starting before 'now'.
      final snapshot = await _db
          .collection('announcements')
          .where('validFrom', isLessThanOrEqualTo: Timestamp.fromDate(now))
          .get();

      if (snapshot.docs.isEmpty) return null;

      final prefs = await SharedPreferences.getInstance();
      final packageInfo = await PackageInfo.fromPlatform();
      final currentVersion = _parseVersion(packageInfo.version);

      // 2. Filter candidates
      List<AnnouncementModel> candidates = [];

      for (var doc in snapshot.docs) {
        final announcement = AnnouncementModel.fromFirestore(doc);

        // Check Expiry
        if (announcement.validTo.isBefore(now)) continue;

        // Check Version Targeting
        if (!_isTargetedVersion(announcement, currentVersion)) continue;

        // Check if Dismissed (only for non-critical)
        if (announcement.priority != AnnouncementPriority.critical) {
          final isDismissed =
              prefs.getBool('$_dismissedKeyPrefix${announcement.id}') ?? false;
          if (isDismissed) continue;
        }

        candidates.add(announcement);
      }

      // 3. Return the highest priority or most recent one
      if (candidates.isEmpty) return null;

      // Sort: Critical first, then newest
      candidates.sort((a, b) {
        if (a.priority == AnnouncementPriority.critical &&
            b.priority != AnnouncementPriority.critical)
          return -1;
        if (b.priority == AnnouncementPriority.critical &&
            a.priority != AnnouncementPriority.critical)
          return 1;
        return b.validFrom.compareTo(a.validFrom);
      });

      return candidates.first;
    } catch (e) {
      print('Error fetching announcements: $e');
      return null;
    }
  }

  Future<void> dismissAnnouncement(String id) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool('$_dismissedKeyPrefix$id', true);
  }

  // Initial dummy implementation for version parsing (Major.Minor.Patch) -> comparable int
  // or just simple string comparison logic if standard semver.
  // For robustness, implementing a simple integer converter.
  int _parseVersion(String versionString) {
    try {
      // Remove build number if present (e.g. 1.0.0+1 -> 1.0.0)
      final clean = versionString.split('+').first;
      final parts = clean.split('.').map((e) => int.parse(e)).toList();
      // Pad to 3 parts (1.0 -> 1.0.0)
      while (parts.length < 3) parts.add(0);

      // Calculate a comparable integer: 1.2.3 -> 1002003 (assuming max 999 per part)
      return parts[0] * 1000000 + parts[1] * 1000 + parts[2];
    } catch (e) {
      return 0;
    }
  }

  bool _isTargetedVersion(AnnouncementModel announcement, int currentVersion) {
    // If no version specified, it targets ALL versions
    if (announcement.minAppVersion == null &&
        announcement.maxAppVersion == null)
      return true;

    final minVer = announcement.minAppVersion != null
        ? _parseVersion(announcement.minAppVersion!)
        : 0;
    final maxVer = announcement.maxAppVersion != null
        ? _parseVersion(announcement.maxAppVersion!)
        : 999999999; // effectively infinite

    return currentVersion >= minVer && currentVersion <= maxVer;
  }
}
