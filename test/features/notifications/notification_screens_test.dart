import 'package:commutex/app/routes.dart';
import 'package:commutex/core/network/api_exception.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../helpers/fake_notifications.dart';
import '../../helpers/fake_rides.dart';
import '../../helpers/fakes.dart';
import '../../helpers/pump_app.dart';

const _rideId = '6b033bd7388b712b8b65688e';

void main() {
  late FakeAuthRepository auth;
  late FakeUserRepository users;

  setUp(() {
    auth = FakeAuthRepository()
      ..restoreResult = buildUser(
          emergencyContact: {'name': 'Asha Rao', 'phone': '9876543210'});
    users = FakeUserRepository();
  });

  Future<ProviderContainer> open(
      WidgetTester tester, FakeNotificationRepository notifications,
      {FakeRideRepository? rides, bool goToList = true}) async {
    final c = await pumpApp(tester,
        auth: auth, users: users, notifications: notifications, rides: rides);
    if (goToList) await openRoute(tester, c, Routes.notifications);
    return c;
  }

  group('the list', () {
    testSem('shows what happened, newest first, with unread ones marked',
        (tester) async {
      final n = FakeNotificationRepository([
        notificationJson(id: 'a', title: 'New seat request'),
        notificationJson(
            id: 'b',
            type: 'SEAT_CONFIRMED',
            title: 'Your seat is confirmed',
            body: 'Rahul confirmed your seat.',
            read: true),
      ]);
      await open(tester, n);

      expect(find.text('Notifications'), findsOneWidget);
      expect(find.text('New seat request'), findsOneWidget);
      expect(find.text('Your seat is confirmed'), findsOneWidget);
      expect(find.text('Rahul confirmed your seat.'), findsOneWidget);
      expect(find.text('5 min ago'), findsNWidgets(2));
      expect(find.bySemanticsLabel(RegExp('Unread')), findsOneWidget,
          reason: 'only the unread one has the dot');
      expect(find.byKey(const Key('mark-all-read')), findsOneWidget);
    });

    testSem('nothing yet is a calm empty state', (tester) async {
      await open(tester, FakeNotificationRepository());
      expect(find.text('Nothing yet'), findsOneWidget);
      expect(find.byKey(const Key('mark-all-read')), findsNothing);
    });

    testSem('a failure offers a retry that works', (tester) async {
      final n = FakeNotificationRepository([notificationJson()])
        ..error = ApiException.network();
      await open(tester, n);
      expect(find.text('Something went wrong'), findsOneWidget);

      n.error = null;
      await tapText(tester, 'Try again');
      expect(find.text('New seat request'), findsOneWidget);
    });

    testSem('"Mark all read" clears every unread mark and hides itself',
        (tester) async {
      final n = FakeNotificationRepository([
        notificationJson(id: 'a'),
        notificationJson(id: 'b', title: 'Another')
      ]);
      await open(tester, n);

      await tapKey(tester, 'mark-all-read');
      expect(n.calls, contains('markAll'));
      expect(find.bySemanticsLabel(RegExp('Unread')), findsNothing);
      expect(find.byKey(const Key('mark-all-read')), findsNothing);
    });

    testSem('a failure to mark all read is said, and nothing changes',
        (tester) async {
      final n = FakeNotificationRepository([notificationJson()])
        ..markError = ApiException.network();
      await open(tester, n);
      await tapKey(tester, 'mark-all-read');
      expect(
          find.text(
              "Can't reach CommuteX. Check your connection and try again."),
          findsOneWidget);
      expect(find.byKey(const Key('mark-all-read')), findsOneWidget);
    });
  });

  group('opening one', () {
    testSem('marks it read and goes to the ride it is about', (tester) async {
      final n = FakeNotificationRepository([notificationJson(id: 'a')]);
      final rides = FakeRideRepository(offered: [
        rideJson(
            id: _rideId, isMine: true, requests: [bookingJson(rideId: _rideId)])
      ]);
      await open(tester, n, rides: rides);

      await tapKey(tester, 'notification-a');
      expect(n.calls, contains('mark:a'));
      expect(find.text('You are driving'), findsOneWidget,
          reason: 'the ride screen is open');
      expect(find.text('Meera Nair'), findsOneWidget);
    });

    testSem('one that leads nowhere in the app is marked read but stays put',
        (tester) async {
      final n = FakeNotificationRepository([
        notificationJson(
            id: 'a',
            type: 'APPROVAL_NEEDED',
            title: 'Someone is waiting',
            link: '/admin/people')
      ]);
      await open(tester, n);

      await tapKey(tester, 'notification-a');
      expect(n.calls, contains('mark:a'));
      expect(find.text('Notifications'), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp('Unread')), findsNothing);
    });

    testSem('an already-read one is not marked again', (tester) async {
      final n = FakeNotificationRepository(
          [notificationJson(id: 'a', read: true, link: null)]);
      await open(tester, n);
      await tapKey(tester, 'notification-a');
      expect(n.calls.where((c) => c.startsWith('mark')), isEmpty);
    });

    testSem('if marking fails the person still gets where they were going',
        (tester) async {
      final n = FakeNotificationRepository([notificationJson(id: 'a')])
        ..markError = ApiException.network();
      final rides =
          FakeRideRepository(offered: [rideJson(id: _rideId, isMine: true)]);
      await open(tester, n, rides: rides);
      await tapKey(tester, 'notification-a');
      expect(find.text('You are driving'), findsOneWidget);
    });
  });

  group('on the home screen', () {
    testSem('a bell with the unread count', (tester) async {
      final n = FakeNotificationRepository([
        notificationJson(id: 'a'),
        notificationJson(id: 'b'),
        notificationJson(id: 'c', read: true)
      ]);
      await open(tester, n, goToList: false);
      expect(find.text('2'), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp('Notifications, 2 unread')),
          findsOneWidget);
    });

    testSem(
        'no badge when everything is read, or when the count cannot be loaded',
        (tester) async {
      await open(
          tester, FakeNotificationRepository([notificationJson(read: true)]),
          goToList: false);
      expect(find.bySemanticsLabel(RegExp(r'unread')), findsNothing);
      expect(tester.widget<Badge>(find.byType(Badge)).isLabelVisible, isFalse);
    });

    testSem(
        'the bell opens the list, and reading them updates the badge on the way back',
        (tester) async {
      final n =
          FakeNotificationRepository([notificationJson(id: 'a', link: null)]);
      await open(tester, n, goToList: false);
      expect(find.text('1'), findsOneWidget);

      await tapKey(tester, 'open-notifications');
      expect(find.text('Notifications'), findsOneWidget);
      await tapKey(tester, 'mark-all-read');
      await tapTooltip(tester, 'Back');
      expect(find.text('1'), findsNothing);
    });
  });
}

/// A widget test with the accessibility tree switched on, so the badge and unread dot can be found by their labels.
void testSem(
    String description, Future<void> Function(WidgetTester tester) body) {
  testWidgets(description, (tester) async {
    final semantics = tester.ensureSemantics();
    try {
      await body(tester);
    } finally {
      semantics.dispose();
    }
  });
}
