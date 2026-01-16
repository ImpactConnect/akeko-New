import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

class NotificationService {
  static final NotificationService _instance = NotificationService._internal();
  factory NotificationService() => _instance;
  NotificationService._internal();

  final FirebaseMessaging _fcm = FirebaseMessaging.instance;

  Future<void> initialize(BuildContext context) async {
    // 1. Request Permission
    NotificationSettings settings = await _fcm.requestPermission(
      alert: true,
      badge: true,
      sound: true,
      provisional: false,
    );

    if (settings.authorizationStatus == AuthorizationStatus.authorized) {
      debugPrint('User granted permission');
      
      // 2. Get Token
      String? token = await _fcm.getToken();
      if (token != null) {
        await _saveTokenToDatabase(token);
      }

      // 3. Handle Token Refresh
      _fcm.onTokenRefresh.listen(_saveTokenToDatabase);

      // 4. Handle Foreground Messages
      FirebaseMessaging.onMessage.listen((RemoteMessage message) {
        debugPrint('Got a message whilst in the foreground!');
        debugPrint('Message data: ${message.data}');

        if (message.notification != null) {
          debugPrint('Message also contained a notification: ${message.notification}');
          
          // Show a snackbar or local notification
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text(message.notification!.title ?? 'New Notification'),
              action: SnackBarAction(
                label: 'View',
                onPressed: () {
                  _handleMessage(message, context);
                },
              ),
              behavior: SnackBarBehavior.floating,
            ),
          );
        }
      });

      // 5. Handle Background Message Tap
      FirebaseMessaging.onMessageOpenedApp.listen((RemoteMessage message) {
        debugPrint('A new onMessageOpenedApp event was published!');
        _handleMessage(message, context);
      });

      // 6. Check if app was opened from a terminated state
      RemoteMessage? initialMessage = await _fcm.getInitialMessage();
      if (initialMessage != null) {
        _handleMessage(initialMessage, context);
      }
    } else {
      debugPrint('User declined or has not accepted permission');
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

  void _handleMessage(RemoteMessage message, BuildContext context) {
    final data = message.data;
    final type = data['type'] as String?;
    final sessionId = data['sessionId'] as String?;
    final route = data['route'] as String?;

    debugPrint('[NotificationService] Handling message: type=$type, sessionId=$sessionId, route=$route');

    // Navigate based on notification type
    if (type != null) {
      switch (type) {
        case 'session_request':
        case 'session_approved':
        case 'session_cancelled':
        case 'session_changes':
        case 'session_call':
        case 'session_reminder':
          // Navigate to mentor dashboard or my-mentors based on route
          if (route == '/mentor/dashboard') {
            Navigator.pushNamed(context, '/mentor/dashboard');
          } else {
            Navigator.pushNamed(context, '/my-mentors');
          }
          break;
        case 'session_request_sent':
        case 'session_scheduled':
          Navigator.pushNamed(context, '/my-mentors');
          break;
        case 'mentorship_request':
        case 'mentorship_approved':
        case 'mentorship_response':
          Navigator.pushNamed(context, '/my-mentors');
          break;
        case 'chat_message':
          Navigator.pushNamed(context, '/my-mentors');
          break;
        // Smart Learning notifications (redirect to study goals)
        case 'study_task_reminder':
        case 'daily_study_digest':
        case 'exam_countdown':
          Navigator.pushNamed(context, '/study-goals');
          break;
        // Study Goals notifications
        case 'weekly_report_ready':
        case 'goal_at_risk':
        case 'goal_insights_ready':
          Navigator.pushNamed(context, '/study-goals');
          break;
        case 'goal_task_reminder':
          // Navigate to study goals with task data for start/reschedule
          final goalId = data['goalId'] as String?;
          final taskId = data['taskId'] as String?;
          if (goalId != null && taskId != null) {
            Navigator.pushNamed(context, '/study-goals/task', arguments: {
              'goalId': goalId,
              'taskId': taskId,
              'action': 'start', // Default to start action
            });
          } else {
            Navigator.pushNamed(context, '/study-goals');
          }
          break;
        default:
          // Fallback to route if available
          if (route != null && route.isNotEmpty) {
            Navigator.pushNamed(context, route);
          }
      }
    } else if (route != null && route.isNotEmpty) {
      // Fallback to route-based navigation
      if (route.startsWith('/chat/')) {
        Navigator.pushNamed(context, '/my-mentors');
      } else {
        Navigator.pushNamed(context, route);
      }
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
        .map((snapshot) => snapshot.docs.map((doc) {
              final data = doc.data();
              data['id'] = doc.id;
              return data;
            }).toList());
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
  void handleNotificationTap(BuildContext context, Map<String, dynamic> notification) {
    final route = notification['route'] as String?;
    final type = notification['type'] as String?;
    // referenceId available in notification['referenceId'] if needed for specific routing

    // Mark as read
    if (notification['id'] != null) {
      markAsRead(notification['id']);
    }

    debugPrint('[NotificationService] Handling tap: type=$type, route=$route');

    // Navigate based on type
    if (type != null) {
      switch (type) {
        case 'session_request':
        case 'session_approved':
        case 'session_cancelled':
        case 'session_changes':
        case 'session_call':
        case 'session_reminder':
          // Navigate to mentor dashboard or my-mentors based on route
          if (route == '/mentor/dashboard') {
            Navigator.pushNamed(context, '/mentor/dashboard');
          } else {
            Navigator.pushNamed(context, '/my-mentors');
          }
          break;
        case 'session_request_sent':
        case 'session_scheduled':
          Navigator.pushNamed(context, '/my-mentors');
          break;
        case 'mentorship_request':
        case 'mentorship_approved':
        case 'mentorship_response':
          Navigator.pushNamed(context, '/my-mentors');
          break;
        case 'chat_message':
          Navigator.pushNamed(context, '/my-mentors');
          break;
        default:
          // Fallback to route if available
          if (route != null && route.isNotEmpty) {
            Navigator.pushNamed(context, route);
          }
      }
    } else if (route != null && route.isNotEmpty) {
      // Fallback to route-based navigation
      if (route.startsWith('/chat/')) {
        Navigator.pushNamed(context, '/my-mentors');
      } else {
        Navigator.pushNamed(context, route);
      }
    }
  }
}
