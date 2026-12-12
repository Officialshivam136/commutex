/// Push notifications to the phone. Kept behind an interface so the app and its tests run without Firebase.
abstract class PushService {
  /// Starts push (asks permission, connects to Firebase). Returns false if push is not available: no Firebase
  /// project configured, permission refused, or a platform without push. The app works the same without it.
  Future<bool> start();

  /// The phone's current push token, or null.
  Future<String?> token();

  /// A new token, when the platform rotates it.
  Stream<String> get tokenRefreshes;

  /// The link ("/app/rides/ID") of a notification the person tapped, whether the app was in the background or closed.
  Stream<String> get openedLinks;

  /// A notification arrived while the app is open (the system shows nothing then, so the app refreshes its own bell).
  Stream<void> get arrivedWhileOpen;

  /// 'android' or 'ios'.
  String get platform;

  /// Forgets the token on the phone so it can't receive this person's notifications after sign-out.
  Future<void> deleteToken();
}

/// Used on the web, in tests, and when no Firebase project is set up.
class NoPushService implements PushService {
  const NoPushService();

  @override
  Future<bool> start() async => false;
  @override
  Future<String?> token() async => null;
  @override
  Stream<String> get tokenRefreshes => const Stream.empty();
  @override
  Stream<String> get openedLinks => const Stream.empty();
  @override
  Stream<void> get arrivedWhileOpen => const Stream.empty();
  @override
  String get platform => 'android';
  @override
  Future<void> deleteToken() async {}
}
