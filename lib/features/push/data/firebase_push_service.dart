import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';

import '../domain/push_service.dart';

/// Firebase Cloud Messaging. Needs the Firebase config file in the app (google-services.json on Android,
/// GoogleService-Info.plist on iOS); without it [start] returns false and the app simply has no push.
class FirebasePushService implements PushService {
  FirebaseMessaging? _fm;

  @override
  String get platform =>
      defaultTargetPlatform == TargetPlatform.iOS ? 'ios' : 'android';

  @override
  Future<bool> start() async {
    try {
      if (Firebase.apps.isEmpty) await Firebase.initializeApp();
      final fm = FirebaseMessaging.instance;
      final settings = await fm.requestPermission();
      if (settings.authorizationStatus == AuthorizationStatus.denied) {
        return false;
      }
      _fm = fm;
      return true;
    } catch (e) {
      debugPrint('Push is off: $e');
      return false;
    }
  }

  @override
  Future<String?> token() async {
    try {
      // ignore: deprecated_member_use
      return await _fm?.getToken();
    } catch (_) {
      return null;
    }
  }

  @override
  Stream<String> get tokenRefreshes =>
      // Still the call that reports a rotated registration token; moving off it needs a test on a real device.
      // ignore: deprecated_member_use
      _fm?.onTokenRefresh ?? const Stream.empty();

  @override
  Stream<String> get openedLinks async* {
    final fm = _fm;
    if (fm == null) return;
    // The notification that launched the app from closed, then every later tap.
    final first = (await fm.getInitialMessage())?.data['link'];
    if (first is String) yield first;
    await for (final m in FirebaseMessaging.onMessageOpenedApp) {
      final link = m.data['link'];
      if (link is String) yield link;
    }
  }

  @override
  Stream<void> get arrivedWhileOpen => FirebaseMessaging.onMessage.map((_) {});

  @override
  Future<void> deleteToken() async {
    try {
      // ignore: deprecated_member_use
      await _fm?.deleteToken();
    } catch (_) {}
  }
}
