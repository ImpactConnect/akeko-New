import 'dart:convert';
import 'dart:typed_data';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:http/http.dart' as http;
import '../routes/app_routes.dart';

/// Global navigator key for navigation from notification actions
final GlobalKey<NavigatorState> navigatorKey = GlobalKey<NavigatorState>();

/// Handle background notification actions (must be top-level function)
@pragma('vm:entry-point')
void notificationTapBackground(NotificationResponse notificationResponse) {
  debugPrint(
    '[NotificationService] Background action: ${notificationResponse.payload}',
  );
  // Background handling - navigation will happen when app opens
}

class NotificationService {
  static final NotificationService _instance = NotificationService._internal();
  factory NotificationService() => _instance;
  NotificationService._internal();

  final FirebaseMessaging _fcm = FirebaseMessaging.instance;
  final FlutterLocalNotificationsPlugin _localNotifications =
      FlutterLocalNotificationsPlugin();

  // Prevent multiple initializations
  bool _isInitialized = false;

  // Track processed message IDs to prevent duplicate display
  final Set<String> _processedMessageIds = {};

  // Store context for navigation
  BuildContext? _context;

  /// Initialize notifications with local notifications for action buttons
  Future<void> initialize(BuildContext context) async {
    // Prevent duplicate listener registration
    if (_isInitialized) {
      debugPrint('[NotificationService] Already initialized, skipping');
      _context = context; // Update context
      return;
    }

    _context = context;

    // 1. Request FCM Permission
    NotificationSettings settings = await _fcm.requestPermission(
      alert: true,
      badge: true,
      sound: true,
      provisional: false,
    );

    if (settings.authorizationStatus == AuthorizationStatus.authorized) {
      debugPrint('[NotificationService] User granted permission');

      // 2. Initialize Local Notifications with action support
      await _initializeLocalNotifications();

      // 3. Get FCM Token
      String? token = await _fcm.getToken();
      if (token != null) {
        await _saveTokenToDatabase(token);
      }

      // 4. Handle Token Refresh
      _fcm.onTokenRefresh.listen(_saveTokenToDatabase);

      // 5. Handle Foreground Messages - Show local notification with action
      FirebaseMessaging.onMessage.listen((RemoteMessage message) {
        debugPrint('[NotificationService] Foreground message received');
        _showLocalNotification(message);
      });

      // 6. Handle Background Message Tap (app was in background)
      FirebaseMessaging.onMessageOpenedApp.listen((RemoteMessage message) {
        debugPrint('[NotificationService] Background message opened');
        _handleMessageNavigation(message.data);
      });

      // 7. Check if app was opened from terminated state
      RemoteMessage? initialMessage = await _fcm.getInitialMessage();
      if (initialMessage != null) {
        debugPrint(
          '[NotificationService] App opened from terminated via notification',
        );
        // Delay to ensure navigation context is ready
        Future.delayed(const Duration(milliseconds: 500), () {
          _handleMessageNavigation(initialMessage.data);
        });
      }

      _isInitialized = true;
      debugPrint('[NotificationService] Initialization complete');
    } else {
      debugPrint('[NotificationService] User declined permission');
    }
  }

  /// Initialize flutter_local_notifications with action buttons
  Future<void> _initializeLocalNotifications() async {
    // Android settings
    const androidSettings = AndroidInitializationSettings('notification_icon');

    // iOS/macOS settings
    const darwinSettings = DarwinInitializationSettings(
      requestAlertPermission: true,
      requestBadgePermission: true,
      requestSoundPermission: true,
    );

    const initSettings = InitializationSettings(
      android: androidSettings,
      iOS: darwinSettings,
      macOS: darwinSettings,
    );

    await _localNotifications.initialize(
      initSettings,
      onDidReceiveNotificationResponse: _onNotificationTap,
      onDidReceiveBackgroundNotificationResponse: notificationTapBackground,
    );

    // Create notification channel for Android
    const androidChannel = AndroidNotificationChannel(
      'admin_broadcasts',
      'Admin Broadcasts',
      description: 'Notifications from admin',
      importance: Importance.high,
    );

    await _localNotifications
        .resolvePlatformSpecificImplementation<
          AndroidFlutterLocalNotificationsPlugin
        >()
        ?.createNotificationChannel(androidChannel);

    debugPrint('[NotificationService] Local notifications initialized');
  }

  /// Handle notification tap (foreground action)
  void _onNotificationTap(NotificationResponse response) {
    debugPrint(
      '[NotificationService] Notification tapped: ${response.payload}',
    );
    debugPrint(
      '[NotificationService] Notification action: ${response.actionId}',
    );

    if (response.payload != null && response.payload!.isNotEmpty) {
      try {
        final data = jsonDecode(response.payload!) as Map<String, dynamic>;
        // Use post-frame callback to ensure navigation context is ready
        WidgetsBinding.instance.addPostFrameCallback((_) {
          _handleMessageNavigation(data);
        });
      } catch (e) {
        debugPrint('[NotificationService] Failed to parse payload: $e');
      }
    }
  }

  /// Show local notification with action button
  Future<void> _showLocalNotification(RemoteMessage message) async {
    final notification = message.notification;
    final data = message.data;

    debugPrint('[NotificationService] _showLocalNotification called');
    debugPrint('[NotificationService] Raw data: $data');
    debugPrint('[NotificationService] Message ID: ${message.messageId}');
    debugPrint(
      '[NotificationService] Has notification payload: ${notification != null}',
    );

    // Deduplicate: Skip if we've already processed this message
    final messageId =
        message.messageId ??
        '${data['title']}_${data['body']}_${DateTime.now().millisecondsSinceEpoch ~/ 1000}';
    if (_processedMessageIds.contains(messageId)) {
      debugPrint(
        '[NotificationService] Duplicate message detected, skipping: $messageId',
      );
      return;
    }
    _processedMessageIds.add(messageId);

    // Clean up old message IDs to prevent memory leak (keep last 100)
    if (_processedMessageIds.length > 100) {
      _processedMessageIds.remove(_processedMessageIds.first);
    }

    // For data-only messages, extract title/body from data
    // For notification messages, use notification payload
    final title = notification?.title ?? data['title'] ?? 'Notification';
    final body = notification?.body ?? data['body'] ?? '';
    final route = data['route'] as String? ?? '';
    final actionLabel = data['actionLabel'] as String?;
    final imageUrl =
        data['imageUrl'] as String? ?? notification?.android?.imageUrl;

    debugPrint('[NotificationService] Title: "$title"');
    debugPrint('[NotificationService] Body: "$body"');
    debugPrint('[NotificationService] Route: "$route"');
    debugPrint('[NotificationService] ActionLabel: "$actionLabel"');
    debugPrint('[NotificationService] ImageUrl: "$imageUrl"');

    // Skip if no content
    if (title.isEmpty && body.isEmpty) {
      debugPrint('[NotificationService] Empty notification, skipping');
      return;
    }

    // Build notification details with action button
    BigPictureStyleInformation? bigPictureStyle;

    // Download and display image if URL is provided
    if (imageUrl != null && imageUrl.isNotEmpty) {
      try {
        debugPrint('[NotificationService] Downloading image: $imageUrl');
        final response = await http.get(Uri.parse(imageUrl));
        if (response.statusCode == 200) {
          final Uint8List imageBytes = response.bodyBytes;
          bigPictureStyle = BigPictureStyleInformation(
            ByteArrayAndroidBitmap(imageBytes),
            contentTitle: title,
            summaryText: body,
            hideExpandedLargeIcon: true,
          );
          debugPrint(
            '[NotificationService] Image downloaded successfully (${imageBytes.length} bytes)',
          );
        } else {
          debugPrint(
            '[NotificationService] Failed to download image: ${response.statusCode}',
          );
        }
      } catch (e) {
        debugPrint('[NotificationService] Error downloading image: $e');
      }
    }

    final androidDetails = AndroidNotificationDetails(
      'admin_broadcasts',
      'Admin Broadcasts',
      channelDescription: 'Notifications from admin',
      importance: Importance.high,
      priority: Priority.high,
      showWhen: true,
      // Action buttons - only if we have both actionLabel and route
      actions:
          (actionLabel != null && actionLabel.isNotEmpty && route.isNotEmpty)
          ? [
              AndroidNotificationAction(
                'action_view',
                actionLabel,
                showsUserInterface: true,
              ),
            ]
          : null,
      styleInformation: bigPictureStyle,
    );

    const iosDetails = DarwinNotificationDetails(
      presentAlert: true,
      presentBadge: true,
      presentSound: true,
    );

    final details = NotificationDetails(
      android: androidDetails,
      iOS: iosDetails,
    );

    // Encode data as payload for navigation
    final payload = jsonEncode(data);
    debugPrint('[NotificationService] Encoded payload: $payload');

    await _localNotifications.show(
      DateTime.now().millisecondsSinceEpoch.remainder(100000),
      title,
      body,
      details,
      payload: payload,
    );

    debugPrint('[NotificationService] Local notification shown successfully');
  }

  /// Handle navigation from notification data
  void _handleMessageNavigation(Map<String, dynamic> data) {
    final type = data['type'] as String?;
    String? route = data['route'] as String?;
    // Fix invalid routes (e.g. from old admin panel version)
    if (route == '/ai-tutor') {
      route = '/tutor/home';
    }

    debugPrint('[NotificationService] Navigating: type=$type, route=$route');

    // Use navigator key for global navigation
    final navigator =
        navigatorKey.currentState ??
        (_context != null ? Navigator.of(_context!) : null);

    if (navigator == null) {
      debugPrint('[NotificationService] No navigator available');
      return;
    }

    // Navigate based on type
    if (type != null) {
      switch (type) {
        case 'session_request':
        case 'session_approved':
        case 'session_cancelled':
        case 'session_changes':
        case 'session_call':
        case 'session_reminder':
          if (route == '/mentor/dashboard') {
            navigator.pushNamed('/mentor/dashboard');
          } else {
            navigator.pushNamed('/my-mentors');
          }
          break;
        case 'session_request_sent':
        case 'session_scheduled':
        case 'mentorship_request':
        case 'mentorship_approved':
        case 'mentorship_response':
        case 'chat_message':
          navigator.pushNamed('/my-mentors');
          break;
        case 'study_task_reminder':
        case 'daily_study_digest':
        case 'exam_countdown':
        case 'weekly_report_ready':
          final goalId = data['goalId'] as String?;
          if (goalId != null) {
            navigator.pushNamed(
              AppRoutes.weeklyReport,
              arguments: {'goalId': goalId},
            );
          }
          break;
        case 'goal_task_reminder':
          final goalId = data['goalId'] as String?;
          final taskId = data['taskId'] as String?;
          if (goalId != null && taskId != null) {
            navigator.pushNamed(
              '/study-goals/task',
              arguments: {
                'goalId': goalId,
                'taskId': taskId,
                'action': 'start',
              },
            );
          } else {
            navigator.pushNamed('/study-goals');
          }
          break;
        case 'admin_broadcast':
          if (route != null && route.isNotEmpty && route != 'None (Default)') {
            navigator.pushNamed(route);
          }
          break;
        case 'opportunity_match':
          final opportunityId =
              data['opportunityId'] as String? ??
              data['referenceId'] as String?;
          if (opportunityId != null) {
            navigator.pushNamed(
              '/opportunity/detail',
              arguments: {'id': opportunityId},
            );
          } else {
            navigator.pushNamed('/opportunities');
          }
          break;
        case 'credit_warning':
          navigator.pushNamed(AppRoutes.aiCreditPurchase);
          break;
        case 'achievement':
          navigator.pushNamed(
            '/profile/view',
            arguments: FirebaseAuth.instance.currentUser?.uid,
          );
          break;
        case 'weakness_nudge':
          navigator.pushNamed('/smart-learning');
          break;
        default:
          if (route != null && route.isNotEmpty && route != 'None (Default)') {
            navigator.pushNamed(route);
          }
      }
    } else if (route != null && route.isNotEmpty && route != 'None (Default)') {
      navigator.pushNamed(route);
    }
  }

  Future<void> _saveTokenToDatabase(String token) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user != null) {
      await FirebaseFirestore.instance
          .collection('users')
          .doc(user.uid)
          .collection('fcmTokens')
          .doc(token)
          .set({
            'token': token,
            'createdAt': FieldValue.serverTimestamp(),
            'platform': defaultTargetPlatform.toString(),
          });
    }
  }

  // ==================== IN-APP NOTIFICATIONS ====================

  final FirebaseFirestore _db = FirebaseFirestore.instance;

  /// Stream of notifications for the current user, ordered by createdAt descending
  Stream<List<Map<String, dynamic>>> getNotificationsStream() {
    final user = FirebaseAuth.instance.currentUser;
    debugPrint('Getting notifications for User: ${user?.uid}');
    if (user == null) {
      debugPrint('User is NULL, returning empty stream');
      return Stream.value([]);
    }

    debugPrint('Querying collection: notifications, userId: ${user.uid}');
    return _db
        .collection('notifications')
        .where('userId', isEqualTo: user.uid)
        .orderBy('createdAt', descending: true)
        .limit(50)
        .snapshots()
        .map(
          (snapshot) => snapshot.docs.map((doc) {
            final data = doc.data();
            data['id'] = doc.id;
            return data;
          }).toList(),
        );
  }

  /// Mark a notification as read
  Future<void> markAsRead(String notificationId) async {
    await _db.collection('notifications').doc(notificationId).update({
      'read': true,
    });
  }

  /// Mark all notifications as read for the current user
  Future<void> markAllAsRead() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;

    final batch = _db.batch();
    final unreadDocs = await _db
        .collection('notifications')
        .where('userId', isEqualTo: user.uid)
        .where('read', isEqualTo: false)
        .get();

    for (final doc in unreadDocs.docs) {
      batch.update(doc.reference, {'read': true});
    }
    await batch.commit();
  }

  /// Stream of unread notification count for badge display
  Stream<int> getUnreadCountStream() {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return Stream.value(0);

    return _db
        .collection('notifications')
        .where('userId', isEqualTo: user.uid)
        .where('read', isEqualTo: false)
        .snapshots()
        .map((snapshot) => snapshot.docs.length);
  }

  /// Navigate to appropriate screen based on notification type
  void handleNotificationTap(
    BuildContext context,
    Map<String, dynamic> notification,
  ) {
    final route = notification['route'] as String?;
    final type = notification['type'] as String?;

    // Mark as read
    if (notification['id'] != null) {
      markAsRead(notification['id']);
    }

    debugPrint('[NotificationService] Handling tap: type=$type, route=$route');

    // Use the internal navigation handler
    _handleMessageNavigation(notification);
  }
}
