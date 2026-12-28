import 'dart:async';
import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/material.dart';

/// Persistent global offline/reconnected banner matching Akeko+ Web's NetworkStatusBanner.
class OfflineStatusBanner extends StatefulWidget {
  final Widget child;

  const OfflineStatusBanner({super.key, required this.child});

  @override
  State<OfflineStatusBanner> createState() => _OfflineStatusBannerState();
}

class _OfflineStatusBannerState extends State<OfflineStatusBanner> {
  StreamSubscription<List<ConnectivityResult>>? _sub;
  bool _isOffline = false;
  bool _showRestored = false;
  Timer? _restoredTimer;

  @override
  void initState() {
    super.initState();
    _initCheck();
    _sub = Connectivity().onConnectivityChanged.listen(_handleChange);
  }

  Future<void> _initCheck() async {
    try {
      final res = await Connectivity().checkConnectivity();
      _handleChange(res, initial: true);
    } catch (_) {}
  }

  void _handleChange(List<ConnectivityResult> results, {bool initial = false}) {
    final offlineNow = results.isEmpty || results.every((r) => r == ConnectivityResult.none);
    if (!mounted) return;
    if (offlineNow) {
      _restoredTimer?.cancel();
      if (!_isOffline) {
        setState(() {
          _isOffline = true;
          _showRestored = false;
        });
      }
    } else if (_isOffline && !initial) {
      _restoredTimer?.cancel();
      setState(() {
        _isOffline = false;
        _showRestored = true;
      });
      _restoredTimer = Timer(const Duration(seconds: 3), () {
        if (mounted) setState(() => _showRestored = false);
      });
    } else if (_isOffline) {
      setState(() => _isOffline = false);
    }
  }

  @override
  void dispose() {
    _sub?.cancel();
    _restoredTimer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Stack(
      children: [
        widget.child,
        if (_isOffline || _showRestored)
          Positioned(
            left: 16,
            right: 16,
            bottom: 84,
            child: SafeArea(
              child: Material(
                elevation: 4,
                borderRadius: BorderRadius.circular(24),
                color: _isOffline ? const Color(0xFF78350F) : const Color(0xFF064E3B),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(
                        _isOffline ? Icons.wifi_off_rounded : Icons.wifi_rounded,
                        size: 16,
                        color: Colors.white,
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          _isOffline
                              ? 'You are offline. AI tools will resume when connection returns.'
                              : 'Connection restored.',
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }
}
