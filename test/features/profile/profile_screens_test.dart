import 'package:commutex/core/design_system/design_system.dart';
import 'package:commutex/core/network/api_exception.dart';
import 'package:commutex/features/auth/presentation/session_controller.dart';
import 'package:commutex/features/profile/domain/app_user.dart';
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

  group('profile setup', () {
    setUp(() => auth.restoreResult = buildUser(completed: false));

    testWidgets(
        'is the first thing an incomplete account sees, and names the company',
        (tester) async {
      await pumpApp(tester, auth: auth, users: users);
      expect(find.text("Let's set up your profile"), findsOneWidget);
      expect(find.textContaining('Coworkers at Acme'), findsOneWidget);
    });

    testWidgets('needs a name and a commute mode', (tester) async {
      await pumpApp(tester, auth: auth, users: users);
      await tapText(tester, 'Continue');
      expect(find.text('Enter your full name.'), findsOneWidget);
      expect(find.text('Choose how you want to use CommuteX.'), findsOneWidget);
      expect(users.calls, isEmpty);
    });

    testWidgets('sends tidy values and then continues to home', (tester) async {
      users.updateResult = buildUser(
          emergencyContact: {'name': 'Asha Rao', 'phone': '9876543210'});
      await pumpApp(tester, auth: auth, users: users);

      await typeInto(tester, 'profile-name', '  Priya   Sharma ');
      await typeInto(tester, 'profile-designation', ' Senior  Engineer ');
      await tapText(tester, 'Both');
      await typeInto(tester, 'profile-phone', '+91 98123-45678');
      await typeInto(tester, 'profile-contact-name', 'Asha  Rao');
      await typeInto(tester, 'profile-contact-phone', '(987) 654-3210');
      await tapText(tester, 'Continue');

      final sent = users.lastUpdate!;
      expect(sent.fullName, 'Priya Sharma');
      expect(sent.designation, 'Senior Engineer');
      expect(sent.commuteMode, CommuteMode.both);
      expect(sent.phone, '+919812345678');
      expect(sent.emergencyContact?.name, 'Asha Rao');
      expect(sent.emergencyContact?.phone, '9876543210');
      expect(find.textContaining('Hi, Priya'), findsOneWidget);
    });

    testWidgets('emergency contact is optional, but never half-filled',
        (tester) async {
      await pumpApp(tester, auth: auth, users: users);
      await typeInto(tester, 'profile-name', 'Priya Sharma');
      await tapText(tester, 'Offer rides');
      await typeInto(tester, 'profile-contact-name', 'Asha Rao');
      await tapText(tester, 'Continue');
      expect(
          find.text('Add a phone number, or clear the name.'), findsOneWidget);
      expect(users.calls, isEmpty);

      await typeInto(tester, 'profile-contact-name', '');
      users.updateResult = buildUser();
      await tapText(tester, 'Continue');
      expect(users.lastUpdate?.emergencyContact, isNull);
      expect(users.lastUpdate?.clearEmergencyContact, isFalse);
    });

    testWidgets('rejects an invalid phone number locally', (tester) async {
      await pumpApp(tester, auth: auth, users: users);
      await typeInto(tester, 'profile-name', 'Priya Sharma');
      await tapText(tester, 'Find rides');
      await typeInto(tester, 'profile-phone', '12345');
      await tapText(tester, 'Continue');
      expect(find.text('Enter 10 to 15 digits, optionally starting with +.'),
          findsOneWidget);
      expect(users.calls, isEmpty);
    });

    testWidgets("shows the server's field errors in place", (tester) async {
      users.updateError = const ApiException(
        code: 'VALIDATION_FAILED',
        message: 'Some fields need attention.',
        statusCode: 400,
        fieldErrors: [
          FieldError('fullName', ['fullName contains invalid characters'])
        ],
      );
      await pumpApp(tester, auth: auth, users: users);
      await typeInto(tester, 'profile-name', 'Priya Sharma');
      await tapText(tester, 'Both');
      await tapText(tester, 'Continue');
      expect(find.text('fullName contains invalid characters'), findsOneWidget);
      expect(find.text("Let's set up your profile"), findsOneWidget);
    });

    testWidgets('shows a banner for other failures and keeps what was typed',
        (tester) async {
      users.updateError = ApiException.network();
      await pumpApp(tester, auth: auth, users: users);
      await typeInto(tester, 'profile-name', 'Priya Sharma');
      await tapText(tester, 'Both');
      await tapText(tester, 'Continue');
      expect(find.textContaining('Check your connection'), findsOneWidget);
      expect(find.widgetWithText(TextField, 'Priya Sharma'), findsOneWidget);
    });

    testWidgets('commute modes behave as one exclusive choice', (tester) async {
      await pumpApp(tester, auth: auth, users: users);
      await tapText(tester, 'Offer rides');
      expect(find.byIcon(Icons.radio_button_checked), findsOneWidget);
      await tapText(tester, 'Find rides');
      expect(find.byIcon(Icons.radio_button_checked), findsOneWidget);
      expect(find.byIcon(Icons.radio_button_unchecked), findsNWidgets(2));
    });
  });

  group('editing the profile', () {
    testWidgets(
        'shows current values and sends explicit clears for removed optional fields',
        (tester) async {
      auth.restoreResult = AppUser.fromJson(userJson(
        designation: 'Engineer',
        phone: '+919812345678',
        emergencyContact: {'name': 'Asha Rao', 'phone': '9876543210'},
      ));
      users.updateResult = buildUser();
      await pumpApp(tester, auth: auth, users: users);

      await tester.tap(find.byType(AppAvatar));
      await settle(tester);
      await tapText(tester, 'Edit profile');
      expect(find.widgetWithText(TextField, 'Priya Sharma'), findsOneWidget);
      expect(find.widgetWithText(TextField, 'Engineer'), findsOneWidget);

      await typeInto(tester, 'profile-designation', '');
      await typeInto(tester, 'profile-phone', '');
      await typeInto(tester, 'profile-contact-name', '');
      await typeInto(tester, 'profile-contact-phone', '');
      await tapText(tester, 'Save changes');

      final sent = users.lastUpdate!;
      expect(sent.clearDesignation, isTrue);
      expect(sent.clearPhone, isTrue);
      expect(sent.clearEmergencyContact, isTrue);
      expect(sent.toJson(), containsPair('emergencyContact', null));
      expect(find.text('Profile saved.'), findsOneWidget);
    });

    testWidgets('leaves untouched optional fields alone', (tester) async {
      auth.restoreResult = AppUser.fromJson(userJson(designation: 'Engineer'));
      users.updateResult = buildUser();
      await pumpApp(tester, auth: auth, users: users);
      await tester.tap(find.byType(AppAvatar));
      await settle(tester);
      await tapText(tester, 'Edit profile');
      await typeInto(tester, 'profile-name', 'Priya S. Sharma');
      await tapText(tester, 'Save changes');
      final sent = users.lastUpdate!;
      expect(sent.fullName, 'Priya S. Sharma');
      expect(sent.designation, 'Engineer');
      expect(sent.clearDesignation, isFalse);
      expect(sent.clearPhone, isFalse);
      expect(sent.clearEmergencyContact, isFalse);
    });
  });

  group('waiting for company approval', () {
    setUp(() => auth.restoreResult =
        buildUser(status: 'PENDING_APPROVAL', companyApproved: false));

    testWidgets(
        'explains the wait, and does not call the user a verified employee',
        (tester) async {
      await pumpApp(tester, auth: auth, users: users);
      expect(find.text('Waiting for approval'), findsOneWidget);
      expect(find.textContaining('Acme approves each person'), findsOneWidget);
      expect(find.textContaining('Hi, Priya'), findsNothing);
    });

    testWidgets(
        '"Check again" keeps waiting until the company approves, then opens home',
        (tester) async {
      users.meResult =
          buildUser(status: 'PENDING_APPROVAL', companyApproved: false);
      await pumpApp(tester, auth: auth, users: users);

      await tapText(tester, 'Check again');
      expect(find.textContaining('has not approved you yet'), findsOneWidget);
      expect(find.text('Waiting for approval'), findsOneWidget);

      users.meResult = buildUser();
      await tapText(tester, 'Check again');
      expect(find.textContaining('Hi, Priya'), findsOneWidget);
    });

    testWidgets('reports a network failure while checking', (tester) async {
      users.meError = ApiException.network();
      await pumpApp(tester, auth: auth, users: users);
      await tapText(tester, 'Check again');
      expect(find.textContaining('Check your connection'), findsOneWidget);
    });

    testWidgets('can sign out from the waiting screen', (tester) async {
      await pumpApp(tester, auth: auth, users: users);
      await tapText(tester, 'Sign out');
      expect(find.text('Welcome back'), findsOneWidget);
    });
  });

  group('account screen', () {
    testWidgets('shows exactly what is verified: email and company approval',
        (tester) async {
      auth.restoreResult = buildUser();
      await pumpApp(tester, auth: auth, users: users);
      await tester.tap(find.byType(AppAvatar));
      await settle(tester);

      expect(find.text('Priya Sharma'), findsOneWidget);
      expect(find.text('priya@acme.test'), findsOneWidget);
      expect(find.text('Work email verified'), findsOneWidget);
      expect(find.text('Approved by Acme'), findsOneWidget);
    });

    testWidgets('does not claim company approval for someone who has none',
        (tester) async {
      auth.restoreResult =
          buildUser(status: 'PENDING_APPROVAL', companyApproved: false);
      await pumpApp(tester, auth: auth, users: users);
      await tester.tap(find.byTooltip('Account'));
      await settle(tester);

      expect(find.text('Work email verified'), findsOneWidget);
      expect(find.text('Awaiting company approval'), findsOneWidget);
      expect(find.textContaining('Approved by'), findsNothing);
    });

    testWidgets('signs out', (tester) async {
      auth.restoreResult = buildUser();
      await pumpApp(tester, auth: auth, users: users);
      await tester.tap(find.byType(AppAvatar));
      await settle(tester);
      await tapText(tester, 'Sign out');
      expect(auth.calls, contains('logout'));
      expect(find.text('Welcome back'), findsOneWidget);
    });

    testWidgets('opens the privacy notice', (tester) async {
      auth.restoreResult = buildUser();
      await pumpApp(tester, auth: auth, users: users);
      await tester.tap(find.byType(AppAvatar));
      await settle(tester);
      await tapText(tester, 'Privacy notice');
      // Live location is optional and limited; the notice must say so, and must not claim there is no location at all.
      expect(find.textContaining('We never track you in the background'),
          findsOneWidget);
      expect(
          find.textContaining('Off unless you switch it on'), findsOneWidget);
      expect(
          find.textContaining('We do not collect your location'), findsNothing);
    });
  });

  group('deleting the account', () {
    setUp(() => auth.restoreResult = buildUser());

    Future<ProviderContainer> openDeleteScreen(WidgetTester tester) async {
      final container = await pumpApp(tester, auth: auth, users: users);
      await tester.tap(find.byType(AppAvatar));
      await settle(tester);
      await tapText(tester, 'Delete my account');
      expect(find.text('Confirm with your password'), findsOneWidget);
      return container;
    }

    testWidgets('needs the password', (tester) async {
      await openDeleteScreen(tester);
      await tapText(tester, 'Delete my account');
      expect(find.text('Enter your password.'), findsOneWidget);
      expect(users.calls, isEmpty);
    });

    testWidgets('a wrong password is reported and nothing happens',
        (tester) async {
      users.deletionError = const ApiException(
          code: 'INVALID_CREDENTIALS', message: 'no', statusCode: 403);
      final container = await openDeleteScreen(tester);
      await typeInto(tester, 'delete-password', 'wrong');
      await tapText(tester, 'Delete my account');
      expect(find.text('That password is not correct.'), findsOneWidget);
      expect(sessionOf(container), isA<SessionSignedIn>());
    });

    testWidgets('success signs out and explains when deletion happens',
        (tester) async {
      users.deletionDate = DateTime(2026, 12, 1);
      await openDeleteScreen(tester);
      await typeInto(tester, 'delete-password', 'Sunrise-Commute-42');
      await tapText(tester, 'Delete my account');

      expect(users.lastPassword, 'Sunrise-Commute-42');
      expect(find.text('Welcome back'), findsOneWidget);
      expect(find.textContaining('December 1, 2026'), findsOneWidget);
    });
  });

  group('account scheduled for deletion', () {
    setUp(() => auth.restoreResult = buildUser(
        status: 'DELETION_PENDING',
        deletionScheduledFor: '2026-12-01T10:00:00.000Z'));

    testWidgets(
        'is the only screen available, and "Keep my account" restores everything',
        (tester) async {
      users.cancelResult = buildUser();
      await pumpApp(tester, auth: auth, users: users);
      expect(
          find.text('Your account is scheduled for deletion'), findsOneWidget);
      expect(find.textContaining('permanently deleted on'), findsOneWidget);

      await tapText(tester, 'Keep my account');
      expect(users.calls, contains('cancelDeletion'));
      expect(find.textContaining('Hi, Priya'), findsOneWidget);
    });

    testWidgets('reports a failure to cancel and stays put', (tester) async {
      users.cancelError = ApiException.network();
      await pumpApp(tester, auth: auth, users: users);
      await tapText(tester, 'Keep my account');
      expect(find.textContaining('Check your connection'), findsOneWidget);
      expect(
          find.text('Your account is scheduled for deletion'), findsOneWidget);
    });
  });

  group('home', () {
    testWidgets(
        'greets the user and nudges for an emergency contact until one is added',
        (tester) async {
      auth.restoreResult = buildUser();
      await pumpApp(tester, auth: auth, users: users);
      expect(find.text('Hi, Priya'), findsOneWidget);
      expect(find.text('Acme'), findsOneWidget);
      expect(find.text('Add an emergency contact'), findsOneWidget);
      expect(find.text('Rides'), findsOneWidget,
          reason: 'the way into rides is always there');

      await tapText(tester, 'Add an emergency contact');
      expect(find.text('Edit profile'), findsOneWidget);
    });

    testWidgets('does not nag once an emergency contact exists',
        (tester) async {
      auth.restoreResult = buildUser(
          emergencyContact: {'name': 'Asha Rao', 'phone': '9876543210'});
      await pumpApp(tester, auth: auth, users: users);
      expect(find.text('Add an emergency contact'), findsNothing);
    });
  });

  group('dark theme and large text', () {
    testWidgets('screens still lay out with 2x text on a narrow phone',
        (tester) async {
      auth.restoreResult = buildUser(completed: false);
      tester.platformDispatcher.textScaleFactorTestValue = 2.0;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      await pumpApp(tester,
          auth: auth, users: users, size: const Size(320, 640));
      expect(find.text("Let's set up your profile"), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });
}
