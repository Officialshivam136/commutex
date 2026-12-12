import 'package:commutex/core/network/api_exception.dart';
import 'package:commutex/features/auth/presentation/session_controller.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import '../../helpers/fake_mobile.dart';
import '../../helpers/fake_notifications.dart';
import '../../helpers/fake_rides.dart';
import '../../helpers/fakes.dart';
import '../../helpers/pump_app.dart';

const _rideId = 'a1b2c3d4e5f60718293a4b5c';

void main() {
  late FakeAuthRepository auth;
  late FakeUserRepository users;
  late FakeDeviceRepository devices;
  late FakePushService push;

  setUp(() {
    auth = FakeAuthRepository()..restoreResult = buildUser();
    users = FakeUserRepository();
    devices = FakeDeviceRepository();
    push = FakePushService();
  });

  Future<ProviderContainer> open(WidgetTester tester,
          {FakeRideRepository? rides,
          FakeNotificationRepository? notifications}) =>
      pumpApp(tester,
          auth: auth,
          users: users,
          rides: rides,
          notifications: notifications,
          push: push,
          devices: devices);

  group('registering this phone', () {
    testWidgets(
        'a signed-in, active person gets push started and their token sent to the server',
        (tester) async {
      await open(tester);
      expect(push.starts, 1);
      expect(
          devices.events, ['register:fcm-token-for-this-phone-0001:android']);
    });

    testWidgets('a rotated token is sent too', (tester) async {
      await open(tester);
      push.refreshTo('a-brand-new-token-for-the-phone-02');
      await settle(tester, milliseconds: 100);
      expect(devices.events.last,
          'register:a-brand-new-token-for-the-phone-02:android');
    });

    testWidgets('nothing is registered while the account is not active yet',
        (tester) async {
      auth.restoreResult =
          buildUser(status: 'PENDING_APPROVAL', companyApproved: false);
      await open(tester);
      expect(push.starts, 0);
      expect(devices.events, isEmpty);
    });

    testWidgets(
        'without push (no Firebase, or permission refused) the app works and tells the server nothing',
        (tester) async {
      push.available = false;
      await open(tester);
      expect(push.starts, 1);
      expect(devices.events, isEmpty);
      expect(find.byType(Scaffold), findsWidgets);
    });

    testWidgets('a server failure while registering is quiet', (tester) async {
      devices.error = const ApiException(code: 'SERVER_ERROR', message: 'down');
      await open(tester);
      expect(tester.takeException(), isNull);
    });
  });

  group('signing out', () {
    testWidgets(
        'removes this phone from the person first, then ends the session',
        (tester) async {
      final c = await open(tester);
      await c.read(sessionControllerProvider.notifier).logout();
      await settle(tester);
      expect(devices.events, [
        'register:fcm-token-for-this-phone-0001:android',
        'unregister:fcm-token-for-this-phone-0001'
      ]);
      expect(push.tokenDeleted, isTrue);
      expect(auth.calls, contains('logout'));
    });

    testWidgets('a failing unregister never blocks signing out',
        (tester) async {
      final c = await open(tester);
      devices.error = const ApiException(code: 'SERVER_ERROR', message: 'down');
      await c.read(sessionControllerProvider.notifier).logout();
      await settle(tester);
      expect(auth.calls, contains('logout'));
      expect(sessionOf(c), isA<SessionSignedOut>());
    });
  });

  group('notifications arriving', () {
    testWidgets('tapping one opens the ride it is about', (tester) async {
      await open(tester,
          rides: FakeRideRepository(
              open: [rideJson(id: _rideId, driverName: 'Rahul Verma')]));
      expect(find.text('Rahul Verma'), findsNothing,
          reason: 'on the home screen');
      push.tap('/app/rides/$_rideId');
      await settle(tester);
      expect(
          find.textContaining('Only coworkers from your company see this ride'),
          findsOneWidget);
      expect(find.text('Rahul Verma'), findsWidgets);
    });

    testWidgets('a link to a page the app does not have is ignored',
        (tester) async {
      await open(tester,
          rides: FakeRideRepository(open: [rideJson(id: _rideId)]));
      push.tap('/admin/reports');
      await settle(tester);
      expect(
          find.textContaining('Only coworkers from your company see this ride'),
          findsNothing);
      expect(tester.takeException(), isNull);
    });

    testWidgets('one arriving while the app is open refreshes the unread count',
        (tester) async {
      final notifications = FakeNotificationRepository();
      await open(tester, notifications: notifications);
      final before = notifications.calls.where((c) => c == 'feed').length;
      push.arrive();
      await settle(tester, milliseconds: 100);
      expect(notifications.calls.where((c) => c == 'feed').length,
          greaterThan(before));
    });
  });
}
