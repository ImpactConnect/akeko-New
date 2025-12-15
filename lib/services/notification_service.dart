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
    if (message.data['route'] != null) {
      // Handle specific routes with arguments if needed
      final route = message.data['route'];
      
      if (route.startsWith('/chat/')) {
        // Extract mentorshipId
        final mentorshipId = route.split('/').last;
        // We might need to fetch user details to navigate properly, 
        // or we can navigate to a loading screen that fetches details.
        // For now, let's just navigate to the list or dashboard
        Navigator.pushNamed(context, '/my-mentors'); 
      } else {
        Navigator.pushNamed(context, route);
      }
    }
  }
}
