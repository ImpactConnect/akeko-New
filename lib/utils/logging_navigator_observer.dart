import 'package:flutter/material.dart';
import '../services/logging_service.dart';

/// Observer that logs navigation events to the LoggingService
class LoggingNavigatorObserver extends NavigatorObserver {
  @override
  void didPush(Route<dynamic> route, Route<dynamic>? previousRoute) {
    super.didPush(route, previousRoute);
    if (route is PageRoute) {
      LoggingService().logAction(
        action: 'Viewed Screen',
        screenName: route.settings.name ?? 'Unknown Screen',
        additionalData: {
          'transition': 'push',
          'previousScreen': previousRoute?.settings.name,
        },
      );
    }
  }

  @override
  void didPop(Route<dynamic> route, Route<dynamic>? previousRoute) {
    super.didPop(route, previousRoute);
    if (previousRoute is PageRoute && route is PageRoute) {
      LoggingService().logAction(
        action: 'Viewed Screen',
        screenName: previousRoute.settings.name ?? 'Unknown Screen',
        additionalData: {
          'transition': 'pop',
          'poppedScreen': route.settings.name,
        },
      );
    }
  }

  @override
  void didReplace({Route<dynamic>? newRoute, Route<dynamic>? oldRoute}) {
    super.didReplace(newRoute: newRoute, oldRoute: oldRoute);
    if (newRoute is PageRoute) {
      LoggingService().logAction(
        action: 'Viewed Screen',
        screenName: newRoute.settings.name ?? 'Unknown Screen',
        additionalData: {
          'transition': 'replace',
          'replacedScreen': oldRoute?.settings.name,
        },
      );
    }
  }
}
