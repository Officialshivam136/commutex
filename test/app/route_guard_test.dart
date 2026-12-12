import 'package:commutex/app/route_guard.dart';
import 'package:commutex/app/routes.dart';
import 'package:commutex/features/auth/presentation/session_controller.dart';
import 'package:flutter_test/flutter_test.dart';

import '../helpers/fakes.dart';

void main() {
  String? redirect(SessionState s, String location, {bool seen = true}) =>
      computeRedirect(session: s, onboardingSeen: seen, location: location);

  final active = SessionSignedIn(buildUser());
  final needsProfile = SessionSignedIn(buildUser(completed: false));
  final pending = SessionSignedIn(
      buildUser(status: 'PENDING_APPROVAL', companyApproved: false));
  final pendingNoProfile = SessionSignedIn(buildUser(
      status: 'PENDING_APPROVAL', completed: false, companyApproved: false));
  final deleting = SessionSignedIn(buildUser(status: 'DELETION_PENDING'));

  group('while the app is starting', () {
    test('everything is held on the splash screen', () {
      for (final s in [
        const SessionBooting(),
        const SessionBootFailed('offline')
      ]) {
        expect(redirect(s, Routes.login), Routes.splash);
        expect(redirect(s, Routes.home), Routes.splash);
        expect(redirect(s, Routes.splash), isNull);
      }
    });
  });

  group('signed out', () {
    const out = SessionSignedOut();

    test(
        'splash hands over to the intro the first time and to sign-in afterwards',
        () {
      expect(redirect(out, Routes.splash, seen: false), Routes.onboarding);
      expect(redirect(out, Routes.splash, seen: true), Routes.login);
    });

    test('public screens are reachable', () {
      for (final p in Routes.publicPaths) {
        expect(redirect(out, p), isNull, reason: p);
      }
      expect(redirect(out, '/verify-email?email=a%40b.co'), isNull);
    });

    test('private screens bounce to the entry point', () {
      for (final p in [
        Routes.home,
        Routes.account,
        Routes.editProfile,
        Routes.profileSetup,
        Routes.deleteAccount,
        '/nonsense'
      ]) {
        expect(redirect(out, p), Routes.login, reason: p);
        expect(redirect(out, p, seen: false), Routes.onboarding, reason: p);
      }
    });
  });

  group('signed in', () {
    test('an active, complete account lives on home, account, edit and delete',
        () {
      for (final p in [
        Routes.home,
        Routes.account,
        Routes.editProfile,
        Routes.deleteAccount,
        Routes.privacy
      ]) {
        expect(redirect(active, p), isNull, reason: p);
      }
    });

    test('auth screens and other states send an active user home', () {
      for (final p in [
        Routes.login,
        Routes.register,
        Routes.splash,
        Routes.onboarding,
        Routes.profileSetup,
        Routes.pendingApproval,
        Routes.deletionPending,
        '/nonsense'
      ]) {
        expect(redirect(active, p), Routes.home, reason: p);
      }
    });

    test('an incomplete profile must be finished first, in any approval state',
        () {
      expect(homeFor(needsProfile.user), Routes.profileSetup);
      expect(redirect(needsProfile, Routes.home), Routes.profileSetup);
      expect(redirect(needsProfile, Routes.account), Routes.profileSetup);
      expect(redirect(needsProfile, Routes.profileSetup), isNull);
      expect(redirect(needsProfile, Routes.privacy), isNull);
      expect(redirect(pendingNoProfile, Routes.pendingApproval),
          Routes.profileSetup);
    });

    test(
        'a user awaiting approval cannot reach home, but can manage their account',
        () {
      expect(homeFor(pending.user), Routes.pendingApproval);
      expect(redirect(pending, Routes.home), Routes.pendingApproval);
      expect(redirect(pending, Routes.pendingApproval), isNull);
      for (final p in [
        Routes.account,
        Routes.editProfile,
        Routes.deleteAccount
      ]) {
        expect(redirect(pending, p), isNull, reason: p);
      }
    });

    test(
        'a user whose account is being deleted can see only the deletion screen',
        () {
      expect(homeFor(deleting.user), Routes.deletionPending);
      expect(redirect(deleting, Routes.home), Routes.deletionPending);
      expect(redirect(deleting, Routes.account), Routes.deletionPending);
      expect(redirect(deleting, Routes.deletionPending), isNull);
      expect(redirect(deleting, Routes.privacy), isNull);
    });

    test(
        'never redirects to the page it is already on (no loops), even for impossible states',
        () {
      final odd = SessionSignedIn(buildUser(status: 'SUSPENDED'));
      expect(redirect(odd, Routes.home), isNull);
      expect(redirect(odd, Routes.login), Routes.home);
    });
  });

  test('query strings do not change the decision', () {
    expect(redirect(const SessionSignedOut(), '/reset-password?email=a%40b.co'),
        isNull);
    expect(redirect(active, '/home?x=1'), isNull);
  });
}
