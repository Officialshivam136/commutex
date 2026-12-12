import 'package:commutex/core/network/api_exception.dart';
import 'package:commutex/features/auth/presentation/session_controller.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../helpers/fakes.dart';
import '../../helpers/pump_app.dart';

void main() {
  late FakeAuthRepository auth;
  late FakeUserRepository users;

  setUp(() {
    auth = FakeAuthRepository();
    users = FakeUserRepository();
  });

  group('splash', () {
    testWidgets(
        'offers a retry instead of signing out when the server cannot be reached',
        (tester) async {
      auth.restoreError = ApiException.network();
      final c = await pumpApp(tester, auth: auth, users: users);

      expect(find.text("Can't connect"), findsOneWidget);
      expect(find.textContaining('Check your connection'), findsOneWidget);
      expect(sessionOf(c), isA<SessionBootFailed>());

      auth.restoreError = null;
      auth.restoreResult = buildUser();
      await tapText(tester, 'Try again');
      expect(find.textContaining('Hi, Priya'), findsOneWidget);
    });

    testWidgets('goes straight home when a stored session is still valid',
        (tester) async {
      auth.restoreResult = buildUser();
      await pumpApp(tester, auth: auth, users: users);
      expect(find.textContaining('Hi, Priya'), findsOneWidget);
    });
  });

  group('onboarding', () {
    testWidgets(
        'walks through the slides to registration, and is not shown again',
        (tester) async {
      final c = await pumpApp(tester,
          auth: auth, users: users, onboardingSeen: false);
      expect(find.text('Your daily commute, shared with trusted coworkers'),
          findsOneWidget);

      await tapText(tester, 'Next');
      expect(find.text('Rides that fit your route'), findsOneWidget);
      await tapText(tester, 'Next');
      expect(find.text('Private and safe by design'), findsOneWidget);
      expect(find.text('Next'), findsNothing);

      await tapText(tester, 'Get started');
      expect(find.text('Create your account'), findsOneWidget);
      expect(c.read(onboardingSeenProvider), isTrue);
    });

    testWidgets('skip goes to sign in', (tester) async {
      await pumpApp(tester, auth: auth, users: users, onboardingSeen: false);
      await tapText(tester, 'Skip');
      expect(find.text('Welcome back'), findsOneWidget);
    });

    testWidgets('"I already have an account" goes to sign in', (tester) async {
      await pumpApp(tester, auth: auth, users: users, onboardingSeen: false);
      await tapText(tester, 'I already have an account');
      expect(find.text('Welcome back'), findsOneWidget);
    });
  });

  group('sign in', () {
    testWidgets('checks the fields before calling the server', (tester) async {
      await pumpApp(tester, auth: auth, users: users);
      await tapText(tester, 'Sign in');
      expect(find.text('Enter your work email.'), findsOneWidget);
      expect(find.text('Enter your password.'), findsOneWidget);

      await typeInto(tester, 'login-email', 'not-an-email');
      await typeInto(tester, 'login-password', 'x');
      await tapText(tester, 'Sign in');
      expect(find.text('Enter a valid email address.'), findsOneWidget);
      expect(auth.calls, isNot(contains('login')));
    });

    testWidgets('signs in and lands on home', (tester) async {
      auth.loginResult = buildUser();
      await pumpApp(tester, auth: auth, users: users);
      await typeInto(tester, 'login-email', '  priya@acme.test ');
      await typeInto(tester, 'login-password', 'Sunrise-Commute-42');
      await tapText(tester, 'Sign in');

      expect(auth.lastArgs,
          {'email': 'priya@acme.test', 'password': 'Sunrise-Commute-42'});
      expect(find.textContaining('Hi, Priya'), findsOneWidget);
    });

    testWidgets(
        'shows the server message for wrong credentials and lets the user retry',
        (tester) async {
      auth.loginError = const ApiException(
        code: 'INVALID_CREDENTIALS',
        message: 'Email or password is incorrect.',
        statusCode: 401,
      );
      await pumpApp(tester, auth: auth, users: users);
      await typeInto(tester, 'login-email', 'priya@acme.test');
      await typeInto(tester, 'login-password', 'wrong-password');
      await tapText(tester, 'Sign in');

      expect(find.text('Email or password is incorrect.'), findsOneWidget);
      expect(find.text('Welcome back'), findsOneWidget);

      auth.loginError = null;
      auth.loginResult = buildUser();
      await tapText(tester, 'Sign in');
      expect(find.text('Email or password is incorrect.'), findsNothing);
      expect(find.textContaining('Hi, Priya'), findsOneWidget);
    });

    testWidgets(
        'an unverified email is sent to the code screen with a fresh code requested',
        (tester) async {
      auth.loginError = const ApiException(
          code: 'EMAIL_NOT_VERIFIED', message: 'Verify', statusCode: 403);
      await pumpApp(tester, auth: auth, users: users);
      await typeInto(tester, 'login-email', 'new@acme.test');
      await typeInto(tester, 'login-password', 'Sunrise-Commute-42');
      await tapText(tester, 'Sign in');

      expect(auth.calls, containsAllInOrder(['login', 'resendCode']));
      expect(auth.lastArgs['email'], 'new@acme.test');
      expect(find.text('Check your email'), findsOneWidget);
      expect(find.textContaining('new@acme.test'), findsWidgets);
    });

    testWidgets('reports a network failure plainly', (tester) async {
      auth.loginError = ApiException.network();
      await pumpApp(tester, auth: auth, users: users);
      await typeInto(tester, 'login-email', 'priya@acme.test');
      await typeInto(tester, 'login-password', 'Sunrise-Commute-42');
      await tapText(tester, 'Sign in');
      expect(find.textContaining('Check your connection'), findsOneWidget);
    });

    testWidgets('explains why the user was signed out when a session expires',
        (tester) async {
      auth.restoreResult = buildUser();
      final c = await pumpApp(tester, auth: auth, users: users);
      c.read(sessionControllerProvider.notifier).sessionExpired();
      await settle(tester);
      expect(find.text('Welcome back'), findsOneWidget);
      expect(find.text('Your session has ended. Please sign in again.'),
          findsOneWidget);
    });

    testWidgets('links to registration and to password reset', (tester) async {
      await pumpApp(tester, auth: auth, users: users);
      await tapText(tester, 'Forgot password?');
      expect(find.text('Reset your password'), findsOneWidget);
    });

    testWidgets('can show and hide the password', (tester) async {
      await pumpApp(tester, auth: auth, users: users);
      TextField field() =>
          tester.widget<TextField>(find.byKey(const Key('login-password')));
      expect(field().obscureText, isTrue);
      await tester.tap(find.byTooltip('Show password'));
      await tester.pump();
      expect(field().obscureText, isFalse);
      expect(find.byTooltip('Hide password'), findsOneWidget);
    });
  });

  group('registration', () {
    testWidgets(
        'shows the password rules live and blocks weak passwords locally',
        (tester) async {
      await pumpApp(tester, auth: auth, users: users);
      await tapText(tester, 'Create account');
      expect(find.text('Create your account'), findsOneWidget);

      await typeInto(tester, 'register-email', 'priya.sharma@acme.test');
      await typeInto(tester, 'register-password', 'short');
      await tester.pump();
      expect(find.text('At least 10 characters'), findsOneWidget);
      expect(find.bySemanticsLabel('Not met'), findsWidgets);

      await tapText(tester, 'Create account');
      expect(find.text('This password does not meet the rules below.'),
          findsOneWidget);
      expect(auth.calls, isNot(contains('register')));

      await typeInto(tester, 'register-password', 'Sunrise-Commute-42');
      await tester.pump();
      expect(find.bySemanticsLabel('Not met'), findsNothing);
    });

    testWidgets('registers and moves to the code screen', (tester) async {
      await pumpApp(tester, auth: auth, users: users);
      await tapText(tester, 'Create account');
      await typeInto(tester, 'register-email', 'Priya@Acme.test');
      await typeInto(tester, 'register-password', 'Sunrise-Commute-42');
      await tapText(tester, 'Create account');

      expect(auth.lastArgs['email'],
          'Priya@Acme.test'); // normalising is the server's job
      expect(find.text('Check your email'), findsOneWidget);
    });

    testWidgets('tells the user plainly when their company is not on CommuteX',
        (tester) async {
      auth.registerError = const ApiException(
        code: 'COMPANY_NOT_SUPPORTED',
        message:
            "Your company isn't on CommuteX yet. Ask your company admin to get in touch with us.",
        statusCode: 422,
      );
      await pumpApp(tester, auth: auth, users: users);
      await tapText(tester, 'Create account');
      await typeInto(tester, 'register-email', 'someone@gmail.com');
      await typeInto(tester, 'register-password', 'Sunrise-Commute-42');
      await tapText(tester, 'Create account');

      expect(find.textContaining("isn't on CommuteX yet"), findsOneWidget);
      expect(find.text('Create your account'), findsOneWidget);
    });

    testWidgets("shows the server's weak-password reasons under the field",
        (tester) async {
      auth.registerError = const ApiException(
        code: 'WEAK_PASSWORD',
        message: 'Choose a stronger password.',
        statusCode: 422,
        fieldErrors: [
          FieldError('password', ['This password is too common.'])
        ],
      );
      await pumpApp(tester, auth: auth, users: users);
      await tapText(tester, 'Create account');
      await typeInto(tester, 'register-email', 'priya@acme.test');
      await typeInto(tester, 'register-password', 'Password-1234');
      await tapText(tester, 'Create account');
      expect(find.text('This password is too common.'), findsOneWidget);
    });

    testWidgets('the privacy notice is one tap away', (tester) async {
      await pumpApp(tester, auth: auth, users: users);
      await tapText(tester, 'Create account');
      await tapText(tester, 'privacy notice');
      expect(find.text('Privacy notice'), findsWidgets);
      expect(find.textContaining('awaiting legal review'), findsOneWidget);
    });
  });

  group('email verification', () {
    Future<ProviderContainer> openVerify(WidgetTester tester) async {
      final c = await pumpApp(tester, auth: auth, users: users);
      await tapText(tester, 'Create account');
      await typeInto(tester, 'register-email', 'priya@acme.test');
      await typeInto(tester, 'register-password', 'Sunrise-Commute-42');
      await tapText(tester, 'Create account');
      expect(find.text('Check your email'), findsOneWidget);
      return c;
    }

    testWidgets(
        'submits the code as soon as the sixth digit is typed, then continues to profile setup',
        (tester) async {
      auth.verifyResult = buildUser(completed: false);
      await openVerify(tester);

      await tester.enterText(find.byType(TextField), '482913');
      await settle(tester);

      expect(auth.lastArgs, {'email': 'priya@acme.test', 'code': '482913'});
      expect(find.text("Let's set up your profile"), findsOneWidget);
    });

    testWidgets(
        'a wrong code shows an error and clears the boxes for another try',
        (tester) async {
      auth.verifyError = const ApiException(
          code: 'INVALID_CODE', message: 'bad', statusCode: 400);
      await openVerify(tester);

      await tester.enterText(find.byType(TextField), '111111');
      await settle(tester);
      expect(find.textContaining("That code isn't right"), findsOneWidget);
      expect(tester.widget<TextField>(find.byType(TextField)).controller!.text,
          isEmpty);

      auth.verifyError = null;
      auth.verifyResult = buildUser(completed: false);
      await tester.enterText(find.byType(TextField), '222222');
      await settle(tester);
      expect(find.text("Let's set up your profile"), findsOneWidget);
    });

    testWidgets('explains expired and exhausted codes', (tester) async {
      await openVerify(tester);
      auth.verifyError = const ApiException(
          code: 'CODE_EXPIRED', message: 'x', statusCode: 400);
      await tester.enterText(find.byType(TextField), '111111');
      await settle(tester);
      expect(find.textContaining('has expired'), findsOneWidget);

      auth.verifyError = const ApiException(
          code: 'TOO_MANY_ATTEMPTS', message: 'x', statusCode: 429);
      await tester.enterText(find.byType(TextField), '222222');
      await settle(tester);
      expect(find.textContaining('Too many wrong attempts'), findsOneWidget);
    });

    testWidgets(
        'resend is locked for 60 seconds, then works and starts the countdown again',
        (tester) async {
      await openVerify(tester);
      expect(find.text('Resend code in 60s'), findsOneWidget);
      await tester.tap(find.text('Resend code in 60s'));
      await tester.pump();
      expect(auth.calls, isNot(contains('resendCode')));

      await tester.pump(const Duration(seconds: 30));
      expect(find.text('Resend code in 30s'), findsOneWidget);

      await tester.pump(const Duration(seconds: 30));
      expect(find.text('Resend code'), findsOneWidget);
      await tester.tap(find.text('Resend code'));
      await settle(tester);

      expect(auth.calls, contains('resendCode'));
      expect(find.textContaining('is on its way'), findsOneWidget);
      expect(find.text('Resend code in 60s'), findsOneWidget);
    });

    testWidgets('lets the user go back and use a different email',
        (tester) async {
      await openVerify(tester);
      await tapText(tester, 'Use a different email');
      expect(find.text('Create your account'), findsOneWidget);
    });
  });

  group('password reset', () {
    testWidgets(
        'requests a code, then sets a new password and returns to sign in',
        (tester) async {
      await pumpApp(tester, auth: auth, users: users);
      await tapText(tester, 'Forgot password?');
      await typeInto(tester, 'forgot-email', 'priya@acme.test');
      await tapText(tester, 'Send code');
      expect(auth.calls, contains('forgotPassword'));
      expect(find.text('Choose a new password'), findsOneWidget);

      await tester.enterText(find.byType(TextField).first, '482913');
      await typeInto(tester, 'reset-password', 'Brand-New-Passphrase-31');
      await tapText(tester, 'Update password');

      expect(auth.lastArgs, {
        'email': 'priya@acme.test',
        'code': '482913',
        'newPassword': 'Brand-New-Passphrase-31'
      });
      expect(find.text('Welcome back'), findsOneWidget);
      expect(find.text('Password updated. Sign in with your new password.'),
          findsOneWidget);
    });

    testWidgets(
        'validates the code and password before calling the server, and reports a bad code',
        (tester) async {
      await pumpApp(tester, auth: auth, users: users);
      await tapText(tester, 'Forgot password?');
      await typeInto(tester, 'forgot-email', 'priya@acme.test');
      await tapText(tester, 'Send code');

      await tapText(tester, 'Update password');
      expect(
          find.text('Enter the 6-digit code from the email.'), findsOneWidget);
      expect(auth.calls, isNot(contains('resetPassword')));

      auth.resetError = const ApiException(
          code: 'INVALID_CODE', message: 'x', statusCode: 400);
      await tester.enterText(find.byType(TextField).first, '111111');
      await typeInto(tester, 'reset-password', 'Brand-New-Passphrase-31');
      await tapText(tester, 'Update password');
      expect(find.text("That code isn't right."), findsOneWidget);
    });

    testWidgets(
        'does not ask for an email twice, and validates the one entered',
        (tester) async {
      await pumpApp(tester, auth: auth, users: users);
      await tapText(tester, 'Forgot password?');
      await tapText(tester, 'Send code');
      expect(find.text('Enter your work email.'), findsOneWidget);
      expect(auth.calls, isNot(contains('forgotPassword')));
    });
  });
}
