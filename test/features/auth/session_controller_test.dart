import 'package:commutex/core/network/api_exception.dart';
import 'package:commutex/core/providers.dart';
import 'package:commutex/features/auth/presentation/session_controller.dart';
import 'package:commutex/features/profile/domain/app_user.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../helpers/fakes.dart';

void main() {
  late FakeAuthRepository auth;
  late FakeUserRepository users;
  late ProviderContainer container;

  Future<ProviderContainer> start() async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    final c = ProviderContainer(overrides: [
      authRepositoryProvider.overrideWithValue(auth),
      userRepositoryProvider.overrideWithValue(users),
      sharedPreferencesProvider.overrideWithValue(prefs),
    ]);
    addTearDown(c.dispose);
    return c;
  }

  setUp(() {
    auth = FakeAuthRepository();
    users = FakeUserRepository();
  });

  SessionState read() => container.read(sessionControllerProvider);
  SessionController ctrl() =>
      container.read(sessionControllerProvider.notifier);

  Future<void> boot() async {
    container = await start();
    expect(read(), isA<SessionBooting>());
    await Future<void>.delayed(Duration.zero); // let restore() finish
  }

  group('starting up', () {
    test('no stored session -> signed out', () async {
      await boot();
      expect(read(), isA<SessionSignedOut>());
      expect((read() as SessionSignedOut).notice, isNull);
    });

    test('a valid stored session -> signed in as that user', () async {
      auth.restoreResult = buildUser();
      await boot();
      expect((read() as SessionSignedIn).user.email, 'priya@acme.test');
    });

    test(
        'server unreachable -> boot failed (not signed out), and retry recovers',
        () async {
      auth.restoreError = ApiException.network();
      await boot();
      expect(read(), isA<SessionBootFailed>());

      auth.restoreError = null;
      auth.restoreResult = buildUser();
      await ctrl().restore();
      expect(read(), isA<SessionSignedIn>());
    });
  });

  group('signing in and out', () {
    setUp(() => auth.restoreResult = null);

    test('login signs in on success and leaves the state alone on failure',
        () async {
      await boot();
      auth.loginError = const ApiException(
          code: 'INVALID_CREDENTIALS', message: 'nope', statusCode: 401);
      await expectLater(ctrl().login(email: 'a@b.co', password: 'x'),
          throwsA(isA<ApiException>()));
      expect(read(), isA<SessionSignedOut>());

      auth.loginError = null;
      auth.loginResult = buildUser();
      await ctrl().login(email: 'priya@acme.test', password: 'pw');
      expect(read(), isA<SessionSignedIn>());
      expect(auth.lastArgs['email'], 'priya@acme.test');
    });

    test('verifyEmail signs in', () async {
      await boot();
      auth.verifyResult = buildUser(completed: false);
      await ctrl().verifyEmail(email: 'priya@acme.test', code: '123456');
      expect((read() as SessionSignedIn).user.profile.completed, isFalse);
    });

    test('logout ends the session', () async {
      auth.restoreResult = buildUser();
      await boot();
      await ctrl().logout();
      expect(read(), isA<SessionSignedOut>());
      expect(auth.calls, contains('logout'));
    });

    test(
        'an expired session signs the user out with an explanation, but only once and only if signed in',
        () async {
      await boot();
      ctrl().sessionExpired();
      expect((read() as SessionSignedOut).notice, isNull,
          reason: 'nothing to expire when already signed out');

      auth.loginResult = buildUser();
      await ctrl().login(email: 'a@b.co', password: 'x');
      ctrl().sessionExpired();
      expect(
          (read() as SessionSignedOut).notice, contains('session has ended'));
    });

    test('the HTTP layer can end the session through the expiry bus', () async {
      auth.restoreResult = buildUser();
      await boot();
      container.read(sessionExpiryBusProvider).notifyExpired();
      await Future<void>.delayed(Duration.zero);
      expect(read(), isA<SessionSignedOut>());
    });
  });

  group('profile and account', () {
    setUp(() => auth.restoreResult = buildUser(completed: false));

    test('updateProfile replaces the user with the server copy', () async {
      await boot();
      users.updateResult = buildUser();
      await ctrl().updateProfile(const ProfileUpdate(
          fullName: 'Priya Sharma', commuteMode: CommuteMode.both));
      expect((read() as SessionSignedIn).user.profile.completed, isTrue);
      expect(users.lastUpdate?.fullName, 'Priya Sharma');
    });

    test('a failed update throws and keeps the previous user', () async {
      await boot();
      users.updateError = const ApiException(
          code: 'VALIDATION_FAILED', message: 'bad', statusCode: 400);
      await expectLater(
          ctrl().updateProfile(const ProfileUpdate(fullName: 'x')),
          throwsA(isA<ApiException>()));
      expect((read() as SessionSignedIn).user.profile.completed, isFalse);
    });

    test('refreshUser picks up a status change made elsewhere (approval)',
        () async {
      auth.restoreResult =
          buildUser(status: 'PENDING_APPROVAL', companyApproved: false);
      await boot();
      users.meResult = buildUser();
      await ctrl().refreshUser();
      expect((read() as SessionSignedIn).user.status, UserStatus.active);
    });

    test(
        'requesting deletion signs out locally and says when the account will be deleted',
        () async {
      auth.restoreResult = buildUser();
      await boot();
      users.deletionDate = DateTime(2026, 12, 1);
      await ctrl().requestDeletion('secret-pass');

      expect(users.lastPassword, 'secret-pass');
      expect(auth.calls, contains('clearLocalSession'));
      final out = read() as SessionSignedOut;
      expect(out.notice, contains('December 1, 2026'));
    });

    test('a wrong password on deletion throws and keeps the user signed in',
        () async {
      auth.restoreResult = buildUser();
      await boot();
      users.deletionError = const ApiException(
          code: 'INVALID_CREDENTIALS', message: 'no', statusCode: 403);
      await expectLater(
          ctrl().requestDeletion('wrong'), throwsA(isA<ApiException>()));
      expect(read(), isA<SessionSignedIn>());
      expect(auth.calls, isNot(contains('clearLocalSession')));
    });

    test('cancelling deletion restores the account', () async {
      auth.restoreResult = buildUser(status: 'DELETION_PENDING');
      await boot();
      users.cancelResult = buildUser();
      await ctrl().cancelDeletion();
      expect((read() as SessionSignedIn).user.status, UserStatus.active);
    });
  });

  group('onboarding flag', () {
    test('starts unseen, and stays seen once marked', () async {
      container = await start();
      expect(container.read(onboardingSeenProvider), isFalse);
      await container.read(onboardingSeenProvider.notifier).markSeen();
      expect(container.read(onboardingSeenProvider), isTrue);
      final prefs = container.read(sharedPreferencesProvider);
      expect(prefs.getBool('onboarding_seen'), isTrue);
    });
  });
}
