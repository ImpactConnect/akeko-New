class Formatters {
  static String capitalize(String input) =>
      input.isEmpty ? input : '${input[0].toUpperCase()}${input.substring(1)}';

  /// Returns compact relative time like '50s', '1min', '15min', '3h', '2d', '1w', '1y'.
  /// Accepts `DateTime`, Firestore `Timestamp`, or any parseable value.
  static String timeAgoFrom(dynamic ts) {
    DateTime? dt;
    try {
      if (ts == null) return '';
      // Firestore Timestamp has `toDate()`
      if (ts is DateTime) {
        dt = ts;
      } else if (ts is dynamic && ts.toString().contains('Timestamp')) {
        // Best-effort for Firestore Timestamp without direct import
        final toDate = ts.toDate;
        dt = toDate is Function ? toDate() as DateTime : null;
      }
    } catch (_) {}
    if (dt == null) {
      // Try parsing string
      try {
        dt = DateTime.tryParse(ts.toString());
      } catch (_) {}
    }
    if (dt == null) return '';

    final now = DateTime.now();
    Duration diff = now.difference(dt);
    if (diff.isNegative) diff = dt.difference(now); // handle future skew

    if (diff.inSeconds < 60) {
      return '${diff.inSeconds}s';
    }
    if (diff.inMinutes < 2) {
      return '1min';
    }
    if (diff.inMinutes < 60) {
      return '${diff.inMinutes}min';
    }
    if (diff.inHours < 48) {
      return '${diff.inHours}h';
    }
    if (diff.inDays < 14) {
      return '${diff.inDays}d';
    }
    final weeks = (diff.inDays / 7).floor();
    if (weeks < 52) {
      return '${weeks}w';
    }
    final years = (diff.inDays / 365).floor();
    return '${years}y';
  }
}
