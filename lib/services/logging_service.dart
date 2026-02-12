import 'dart:io';
import 'package:flutter/foundation.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:device_info_plus/device_info_plus.dart';
import 'package:package_info_plus/package_info_plus.dart';

/// Types of logs that can be captured
enum LogType {
  error, // Exceptions and crashes
  performance, // Slow frames, jank, rebuilds
  userAction, // Feature usage, navigation
  feedback, // User-reported issues
  network, // API failures, timeouts
}

/// Service for logging user experiences to Firestore for admin debugging
class LoggingService {
  static final LoggingService _instance = LoggingService._internal();
  factory LoggingService() => _instance;
  LoggingService._internal();

  final _firestore = FirebaseFirestore.instance;
  String? _deviceInfo;
  String? _appVersion;
  String? _sessionId;
  bool _initialized = false;

  /// Initialize the service - call once at app startup
  Future<void> initialize() async {
    if (_initialized) return;

    try {
      // Generate a unique session ID for this run
      _sessionId = _firestore.collection('user_logs').doc().id;

      // Get screen size
      final view = PlatformDispatcher.instance.views.first;
      final physicalSize = view.physicalSize;
      final pixelRatio = view.devicePixelRatio;
      final logicalWidth = physicalSize.width / pixelRatio;
      final logicalHeight = physicalSize.height / pixelRatio;
      final screenSize = '${logicalWidth.toInt()}x${logicalHeight.toInt()}';

      // Get device info
      final deviceInfoPlugin = DeviceInfoPlugin();
      if (Platform.isAndroid) {
        final androidInfo = await deviceInfoPlugin.androidInfo;
        _deviceInfo =
            '${androidInfo.brand} ${androidInfo.model} (Android ${androidInfo.version.release}), Screen: $screenSize';
      } else if (Platform.isIOS) {
        final iosInfo = await deviceInfoPlugin.iosInfo;
        _deviceInfo =
            '${iosInfo.name} (iOS ${iosInfo.systemVersion}), Screen: $screenSize';
      } else {
        _deviceInfo = 'Unknown device, Screen: $screenSize';
      }

      // Get app version
      final packageInfo = await PackageInfo.fromPlatform();
      _appVersion = '${packageInfo.version}+${packageInfo.buildNumber}';

      _initialized = true;
      if (kDebugMode) {
        debugPrint(
          '📊 LoggingService initialized: $_deviceInfo, v$_appVersion, Session: $_sessionId',
        );
      }
    } catch (e) {
      if (kDebugMode) {
        debugPrint('⚠️ LoggingService init failed: $e');
      }
    }
  }

  /// Log an error/exception
  Future<void> logError({
    required String message,
    String? stackTrace,
    String? screenName,
    Map<String, dynamic>? additionalData,
  }) async {
    await _writeLog(
      type: LogType.error,
      message: message,
      details: {
        'stackTrace': stackTrace,
        'screenName': screenName,
        ...?additionalData,
      },
    );
  }

  /// Log a performance issue (slow frame, jank, etc.)
  Future<void> logPerformance({
    required String message,
    String? screenName,
    int? frameDurationMs,
    int? rebuildCount,
    Map<String, dynamic>? additionalData,
  }) async {
    await _writeLog(
      type: LogType.performance,
      message: message,
      details: {
        'screenName': screenName,
        'frameDurationMs': frameDurationMs,
        'rebuildCount': rebuildCount,
        ...?additionalData,
      },
    );
  }

  /// Log user feedback/reported issue
  Future<void> logFeedback({
    required String message,
    required String category,
    String? screenName,
    Map<String, dynamic>? additionalData,
  }) async {
    await _writeLog(
      type: LogType.feedback,
      message: message,
      details: {
        'category': category,
        'screenName': screenName,
        ...?additionalData,
      },
    );
  }

  /// Log a user action (for analytics/debugging)
  Future<void> logAction({
    required String action,
    String? screenName,
    Map<String, dynamic>? additionalData,
  }) async {
    await _writeLog(
      type: LogType.userAction,
      message: action,
      details: {'screenName': screenName, ...?additionalData},
    );
  }

  /// Log network/API issues
  Future<void> logNetworkError({
    required String endpoint,
    required String errorMessage,
    int? statusCode,
    int? responseTimeMs,
  }) async {
    await _writeLog(
      type: LogType.network,
      message: 'Network error: $endpoint',
      details: {
        'endpoint': endpoint,
        'errorMessage': errorMessage,
        'statusCode': statusCode,
        'responseTimeMs': responseTimeMs,
      },
    );
  }

  Future<void> _writeLog({
    required LogType type,
    required String message,
    Map<String, dynamic>? details,
  }) async {
    try {
      final user = FirebaseAuth.instance.currentUser;
      if (user == null) return; // Don't log if not authenticated

      // Remove null values from details
      final cleanDetails = <String, dynamic>{};
      details?.forEach((key, value) {
        if (value != null) {
          cleanDetails[key] = value;
        }
      });

      await _firestore.collection('user_logs').add({
        'userId': user.uid,
        'userEmail': user.email,
        'userName': user.displayName,
        'sessionId': _sessionId,
        'type': type.name,
        'message': message,
        'details': cleanDetails,
        'deviceInfo': _deviceInfo ?? 'Unknown',
        'appVersion': _appVersion ?? 'Unknown',
        'timestamp': FieldValue.serverTimestamp(),
        'resolved': false,
      });

      if (kDebugMode) {
        debugPrint('📊 Log [${type.name}]: $message');
      }
    } catch (e) {
      // ...
      // Silently fail - we don't want logging to crash the app
      if (kDebugMode) {
        debugPrint('⚠️ Failed to write log: $e');
      }
    }
  }

  /// Quick method for catching Flutter errors
  static void onFlutterError(FlutterErrorDetails details) {
    LoggingService().logError(
      message: details.exceptionAsString(),
      stackTrace: details.stack?.toString(),
      additionalData: {
        'library': details.library,
        'context': details.context?.toDescription(),
      },
    );
  }

  /// Quick method for catching async errors
  static void onAsyncError(Object error, StackTrace stack) {
    LoggingService().logError(
      message: error.toString(),
      stackTrace: stack.toString(),
    );
  }
}
