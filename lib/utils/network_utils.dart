import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/material.dart';

/// Global utility for checking internet connectivity before performing
/// network-dependent actions.
///
/// Usage:
/// ```dart
/// if (!await NetworkUtils.ensureOnline(context)) return;
/// // proceed with network call...
/// ```
class NetworkUtils {
  NetworkUtils._();

  static final Connectivity _connectivity = Connectivity();

  /// Returns `true` if the device currently has a network connection
  /// (Wi-Fi, mobile data, ethernet, etc.).
  static Future<bool> get isOnline async {
    final result = await _connectivity.checkConnectivity();
    return !result.contains(ConnectivityResult.none);
  }

  /// Checks connectivity and, if offline, shows a styled SnackBar.
  /// Returns `true` if online, `false` if offline.
  static Future<bool> ensureOnline(BuildContext context) async {
    final online = await isOnline;
    if (!online && context.mounted) {
      _showNoConnectionSnackBar(context);
    }
    return online;
  }

  /// Convenience wrapper: runs [action] only if the device is online.
  /// Shows a SnackBar and skips the action when offline.
  static Future<void> runIfOnline(
    BuildContext context,
    Future<void> Function() action,
  ) async {
    if (await ensureOnline(context)) {
      await action();
    }
  }

  /// Displays a consistent "no internet" SnackBar across the app.
  static void _showNoConnectionSnackBar(BuildContext context) {
    ScaffoldMessenger.of(context).removeCurrentSnackBar();
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: const Row(
          children: [
            Icon(Icons.wifi_off_rounded, color: Colors.white, size: 20),
            SizedBox(width: 12),
            Expanded(
              child: Text(
                'No internet connection. Please check your network and try again.',
                style: TextStyle(color: Colors.white),
              ),
            ),
          ],
        ),
        backgroundColor: Colors.red.shade700,
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
        margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
        duration: const Duration(seconds: 4),
        action: SnackBarAction(
          label: 'DISMISS',
          textColor: Colors.white,
          onPressed: () {
            ScaffoldMessenger.of(context).hideCurrentSnackBar();
          },
        ),
      ),
    );
  }
}
