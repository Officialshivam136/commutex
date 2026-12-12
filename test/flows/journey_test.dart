import 'package:commutex/core/design_system/design_system.dart';
import 'package:commutex/features/auth/presentation/session_controller.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';

import '../helpers/in_memory_backend.dart';
import '../helpers/pump_app.dart';

const _email = 'priya@acme.test';
const _password = 'Sunrise-Commute-42';

Future<void> _register(WidgetTester tester) async {
  await typeInto(tester, 'register-email', _email);
  await typeInto(tester, 'register-password', _password);
  await tapText(tester, 'Create account');
}

Future<void> _enterCode(WidgetTester tester, String code) async {
  await tester.enterText(find.byType(TextField), code);
  await settle(tester);
}

Future<void> _fillProfile(WidgetTester tester) async {
  await typeInto(tester, 'profile-name', 'Priya Sharma');
  await typeInto(tester, 'profile-designation', 'Engineer');
  await tapText(tester, 'Both');
  await tapText(tester, 'Continue');
}

void main() {
  testWidgets(
      'a new employee: intro, register, verify, profile, home, sign out, sign back in',
      (tester) async {
    final backend = InMemoryBackend();
    final c = await pumpApp(tester,
        auth: backend, users: backend, onboardingSeen: false);

    // First launch shows the intro, then registration.
    expect(find.text('Your daily commute, shared with trusted coworkers'),
        findsOneWidget);
    await tapText(tester, 'Skip');
    await tapText(tester, 'Create account');
    await _register(tester);
    expect(find.text('Check your email'), findsOneWidget);

    // A wrong code, then the right one.
    await _enterCode(tester, '000000');
    expect(find.textContaining("That code isn't right"), findsOneWidget);
    await _enterCode(tester, InMemoryBackend.goodCode);

    // Verified, but the profile is still empty: setup comes first and cannot be skipped.
    expect(find.text("Let's set up your profile"), findsOneWidget);
    await _fillProfile(tester);

    expect(find.text('Hi, Priya'), findsOneWidget);
    expect(sessionOf(c), isA<SessionSignedIn>());

    // The account page reports what is true: email verified and company approved.
    await tester.tap(find.byType(AppAvatar));
    await settle(tester);
    expect(find.text('Work email verified'), findsOneWidget);
    expect(find.text('Approved by Acme'), findsOneWidget);

    await tapText(tester, 'Sign out');
    expect(find.text('Welcome back'), findsOneWidget);

    await typeInto(tester, 'login-email', _email);
    await typeInto(tester, 'login-password', _password);
    await tapText(tester, 'Sign in');
    expect(find.text('Hi, Priya'), findsOneWidget);
  });

  testWidgets(
      'a company that approves people itself: the new employee waits, then gets in',
      (tester) async {
    final backend = InMemoryBackend(requireApproval: true);
    await pumpApp(tester, auth: backend, users: backend);

    await tapText(tester, 'Create account');
    await _register(tester);
    await _enterCode(tester, InMemoryBackend.goodCode);
    await _fillProfile(tester);

    expect(find.text('Waiting for approval'), findsOneWidget);
    expect(find.text('Hi, Priya'), findsNothing);

    await tapText(tester, 'Check again');
    expect(find.text('Waiting for approval'), findsOneWidget,
        reason: 'not approved yet');

    backend.approve(_email); // the company admin approves
    await tapText(tester, 'Check again');
    expect(find.text('Hi, Priya'), findsOneWidget);
    await tester.tap(find.byType(AppAvatar));
    await settle(tester);
    expect(find.text('Approved by Acme'), findsOneWidget);
  });

  testWidgets('a company that is not on CommuteX cannot register',
      (tester) async {
    final backend = InMemoryBackend();
    await pumpApp(tester, auth: backend, users: backend);
    await tapText(tester, 'Create account');
    await typeInto(tester, 'register-email', 'someone@gmail.com');
    await typeInto(tester, 'register-password', _password);
    await tapText(tester, 'Create account');
    expect(find.textContaining("isn't on CommuteX yet"), findsOneWidget);
    expect(find.text('Check your email'), findsNothing);
  });

  testWidgets(
      'forgot password: reset with the emailed code, then sign in with the new password',
      (tester) async {
    final backend = InMemoryBackend();
    await pumpApp(tester, auth: backend, users: backend);
    await tapText(tester, 'Create account');
    await _register(tester);
    await _enterCode(tester, InMemoryBackend.goodCode);
    await _fillProfile(tester);
    await tester.tap(find.byType(AppAvatar));
    await settle(tester);
    await tapText(tester, 'Sign out');

    await tapText(tester, 'Forgot password?');
    await typeInto(tester, 'forgot-email', _email);
    await tapText(tester, 'Send code');
    await tester.enterText(
        find.byType(TextField).first, InMemoryBackend.goodCode);
    await typeInto(tester, 'reset-password', 'Brand-New-Passphrase-31');
    await tapText(tester, 'Update password');
    expect(find.text('Welcome back'), findsOneWidget);

    await typeInto(tester, 'login-email', _email);
    await typeInto(tester, 'login-password', _password);
    await tapText(tester, 'Sign in');
    expect(find.text('Email or password is incorrect.'),
        findsOneWidget); // old password no longer works

    await typeInto(tester, 'login-password', 'Brand-New-Passphrase-31');
    await tapText(tester, 'Sign in');
    expect(find.text('Hi, Priya'), findsOneWidget);
  });

  testWidgets(
      'deleting the account: sign out everywhere, change of heart, keep the account',
      (tester) async {
    final backend = InMemoryBackend();
    await pumpApp(tester, auth: backend, users: backend);
    await tapText(tester, 'Create account');
    await _register(tester);
    await _enterCode(tester, InMemoryBackend.goodCode);
    await _fillProfile(tester);

    await tester.tap(find.byType(AppAvatar));
    await settle(tester);
    await tapText(tester, 'Delete my account');
    await typeInto(tester, 'delete-password', _password);
    await tapText(tester, 'Delete my account');

    expect(find.text('Welcome back'), findsOneWidget);
    expect(find.textContaining('will be deleted on December 1, 2026'),
        findsOneWidget);

    // Signing in shows the deletion screen and nothing else.
    await typeInto(tester, 'login-email', _email);
    await typeInto(tester, 'login-password', _password);
    await tapText(tester, 'Sign in');
    expect(find.text('Your account is scheduled for deletion'), findsOneWidget);

    await tapText(tester, 'Keep my account');
    expect(find.text('Hi, Priya'), findsOneWidget);
    expect(backend.events,
        containsAllInOrder(['requestDeletion', 'login', 'cancelDeletion']));
  });

  testWidgets('a returning user with a stored session skips straight to home',
      (tester) async {
    final backend = InMemoryBackend();
    // First "run": create the account and leave the session stored.
    await pumpApp(tester, auth: backend, users: backend);
    await tapText(tester, 'Create account');
    await _register(tester);
    await _enterCode(tester, InMemoryBackend.goodCode);
    await _fillProfile(tester);
    expect(find.text('Hi, Priya'), findsOneWidget);

    // Second "run": a fresh app instance on the same backend/session.
    await tester.pumpWidget(const SizedBox.shrink());
    await pumpApp(tester, auth: backend, users: backend);
    expect(find.text('Hi, Priya'), findsOneWidget);
    expect(find.text('Welcome back'), findsNothing);
  });
}
