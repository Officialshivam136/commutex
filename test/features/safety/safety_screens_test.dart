import 'package:commutex/app/app_router.dart';
import 'package:commutex/app/routes.dart';
import 'package:commutex/core/network/api_exception.dart';
import 'package:commutex/features/safety/domain/safety.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../helpers/fake_rides.dart';
import '../../helpers/fake_safety.dart';
import '../../helpers/fakes.dart';
import '../../helpers/pump_app.dart';

String _ride(String id) =>
    Uri(path: Routes.ride, queryParameters: {'id': id}).toString();

void main() {
  late FakeAuthRepository auth;
  late FakeUserRepository users;

  setUp(() {
    auth = FakeAuthRepository()
      ..restoreResult = buildUser(
          emergencyContact: {'name': 'Asha Rao', 'phone': '98765 43210'});
    users = FakeUserRepository();
  });

  Future<ProviderContainer> open(
    WidgetTester tester,
    String location, {
    FakeSafetyRepository? safety,
    FakeRideRepository? rides,
    Future<bool> Function(String)? dialer,
    Future<void> Function(String)? clipboard,
    bool goThere = true,
  }) async {
    final c = await pumpApp(tester,
        auth: auth,
        users: users,
        safety: safety,
        rides: rides,
        dialer: dialer,
        clipboard: clipboard,
        size: const Size(390, 1400));
    if (goThere) await openRoute(tester, c, location);
    return c;
  }

  group('reporting and blocking from a ride', () {
    testWidgets('a rider can report or block the driver, by first name',
        (tester) async {
      await open(tester, _ride('ride-1'),
          rides: FakeRideRepository(open: [rideJson()]));
      expect(find.text('Report Rahul'), findsOneWidget);
      expect(find.text('Block Rahul'), findsOneWidget);
    });

    testWidgets(
        'a driver can report or block confirmed riders, and nobody else',
        (tester) async {
      final rides = FakeRideRepository(offered: [
        rideJson(id: 'o1', isMine: true, requests: [
          bookingJson(
              id: 'b1',
              rideId: 'o1',
              passengerId: 'p1',
              passengerName: 'Meera Nair',
              status: 'CONFIRMED'),
          bookingJson(
              id: 'b2',
              rideId: 'o1',
              passengerId: 'p2',
              passengerName: 'Anil Rao',
              status: 'REQUESTED'),
        ]),
      ]);
      await open(tester, _ride('o1'), rides: rides);
      expect(find.byKey(const Key('report-p1')), findsOneWidget);
      expect(find.byKey(const Key('report-p2')), findsNothing,
          reason: 'someone only asking for a seat is not on the ride yet');
    });

    testWidgets('a driver with nobody riding has no safety section',
        (tester) async {
      await open(tester, _ride('o1'),
          rides:
              FakeRideRepository(offered: [rideJson(id: 'o1', isMine: true)]));
      expect(find.byKey(const Key('ride-safety')), findsNothing);
    });

    testWidgets(
        'a report needs a few words first, then goes to the admins with the person and ride',
        (tester) async {
      final safety = FakeSafetyRepository();
      await open(tester, _ride('ride-1'),
          safety: safety, rides: FakeRideRepository(open: [rideJson()]));

      await tapKey(tester, 'report-$_driver');
      expect(find.text('Report Rahul Verma'), findsOneWidget);
      expect(find.textContaining('not to the person'), findsOneWidget);

      await tapKey(tester, 'send-report');
      expect(find.text('Tell us a little more (at least 10 characters).'),
          findsOneWidget);
      expect(safety.sent, isEmpty, reason: 'too short to send');

      await tester.enterText(find.byKey(const Key('report-details')),
          'Drove through a red light.');
      await tester.pump();
      await tapKey(tester, 'send-report');

      expect(safety.sent, hasLength(1));
      final d = safety.sent.single;
      expect(d.category, ReportCategory.safety, reason: 'the first choice');
      expect(d.details, 'Drove through a red light.');
      expect(d.subjectUserId, _driver);
      expect(d.rideId, 'ride-1');
      expect(find.text('Report sent. Your company admins will review it.'),
          findsOneWidget);
      expect(find.text('Report Rahul Verma'), findsNothing,
          reason: 'the dialog closed');
    });

    testWidgets('the category can be changed', (tester) async {
      final safety = FakeSafetyRepository();
      await open(tester, _ride('ride-1'),
          safety: safety, rides: FakeRideRepository(open: [rideJson()]));
      await tapKey(tester, 'report-$_driver');
      await tapKey(tester, 'report-category');
      await tapText(tester, 'Unsafe driving');
      await tester.enterText(find.byKey(const Key('report-details')),
          'Kept speeding on the flyover.');
      await tester.pump();
      await tapKey(tester, 'send-report');
      expect(safety.sent.single.category, ReportCategory.unsafeDriving);
    });

    testWidgets('cancelling sends nothing', (tester) async {
      final safety = FakeSafetyRepository();
      await open(tester, _ride('ride-1'),
          safety: safety, rides: FakeRideRepository(open: [rideJson()]));
      await tapKey(tester, 'report-$_driver');
      await tester.enterText(find.byKey(const Key('report-details')),
          'Something I changed my mind about.');
      await tapText(tester, 'Cancel');
      expect(safety.calls, isNot(contains('report')));
      expect(find.text('Report Rahul Verma'), findsNothing);
    });

    testWidgets(
        'a refusal from the server is shown in the dialog, which stays open',
        (tester) async {
      final safety = FakeSafetyRepository()
        ..actionError = const ApiException(
            code: 'RATE_LIMITED',
            message:
                'You have sent a lot of reports today. If this is urgent, contact your company directly.',
            statusCode: 429);
      await open(tester, _ride('ride-1'),
          safety: safety, rides: FakeRideRepository(open: [rideJson()]));
      await tapKey(tester, 'report-$_driver');
      await tester.enterText(find.byKey(const Key('report-details')),
          'Another thing that happened today.');
      await tester.pump();
      await tapKey(tester, 'send-report');

      expect(find.textContaining('You have sent a lot of reports today'),
          findsOneWidget);
      expect(find.byKey(const Key('send-report')), findsOneWidget,
          reason: 'can try again');
      expect(find.text('Another thing that happened today.'), findsOneWidget,
          reason: 'what was typed is kept');
    });

    testWidgets('blocking asks first, then blocks, says so and leaves the ride',
        (tester) async {
      final safety = FakeSafetyRepository();
      final rides = FakeRideRepository(open: [rideJson()]);
      await open(tester, Routes.rides, safety: safety, rides: rides);
      await tapText(tester, 'Rahul Verma');
      expect(find.text('Report Rahul'), findsOneWidget,
          reason: 'on the ride page');

      await tapKey(tester, 'block-$_driver');
      expect(find.text('Block Rahul Verma?'), findsOneWidget);
      await tapText(tester, 'Cancel');
      expect(safety.calls, isNot(contains('block:$_driver')),
          reason: 'cancelled');

      await tapKey(tester, 'block-$_driver');
      await tapKey(tester, 'confirm-block');
      expect(safety.calls, contains('block:$_driver'));
      expect(
          find.textContaining('is blocked. You won’t see each other’s rides.'),
          findsOneWidget);
      expect(find.text('Report Rahul'), findsNothing,
          reason: 'back on the list');
    });

    testWidgets(
        'blocking from a ride opened with nothing to go back to lands on the rides list',
        (tester) async {
      final safety = FakeSafetyRepository();
      final c = await open(tester, '',
          safety: safety,
          rides: FakeRideRepository(open: [rideJson()]),
          goThere: false);
      c.read(routerProvider).go(_ride(
          'ride-1')); // like a refreshed page or a link: no history behind it
      await settle(tester);
      expect(find.text('Report Rahul'), findsOneWidget);

      await tapKey(tester, 'block-$_driver');
      await tapKey(tester, 'confirm-block');
      expect(safety.calls, contains('block:$_driver'));
      expect(find.text('Report Rahul'), findsNothing, reason: 'left the ride');
      expect(find.text('Find'), findsOneWidget, reason: 'on the rides list');
    });

    testWidgets('if blocking fails the person is told and stays on the ride',
        (tester) async {
      final safety = FakeSafetyRepository()
        ..actionError = ApiException.network();
      await open(tester, _ride('ride-1'),
          safety: safety, rides: FakeRideRepository(open: [rideJson()]));
      await tapKey(tester, 'block-$_driver');
      await tapKey(tester, 'confirm-block');
      expect(
          find.text(
              "Can't reach CommuteX. Check your connection and try again."),
          findsOneWidget);
      expect(find.text('Report Rahul'), findsOneWidget);
    });
  });

  group('the Safety screen', () {
    testWidgets(
        'lists blocked people and my reports with their status and the company’s outcome',
        (tester) async {
      final safety = FakeSafetyRepository(
        blocked: [blockedJson()],
        reports: [
          reportJson(
              status: 'RESOLVED',
              resolutionNote: 'The driver has been spoken to.'),
          reportJson(
              id: 'rep-2',
              category: 'NO_SHOW',
              details: 'Never came to the pickup point.',
              status: 'IN_REVIEW')
        ],
      );
      await open(tester, Routes.safety, safety: safety);

      expect(find.text('Vikram Rao'), findsOneWidget);
      expect(find.text('Unsafe driving'), findsOneWidget);
      expect(find.text('Resolved'), findsOneWidget);
      expect(
          find.text('Outcome: The driver has been spoken to.'), findsOneWidget);
      expect(find.text('Didn’t turn up'), findsOneWidget);
      expect(find.text('Being reviewed'), findsOneWidget);
      expect(find.textContaining('They are not told'), findsOneWidget);
    });

    testWidgets('empty states say so plainly', (tester) async {
      await open(tester, Routes.safety);
      expect(find.text('You have not blocked anyone.'), findsOneWidget);
      expect(find.text('You have not sent any reports.'), findsOneWidget);
    });

    testWidgets('unblocking removes the person and says so', (tester) async {
      final safety = FakeSafetyRepository(blocked: [blockedJson()]);
      await open(tester, Routes.safety, safety: safety);
      await tapKey(tester, 'unblock-user-7');
      expect(safety.calls, contains('unblock:user-7'));
      expect(find.text('Vikram Rao is unblocked.'), findsOneWidget);
      expect(find.text('You have not blocked anyone.'), findsOneWidget);
    });

    testWidgets('a failure to load offers a retry', (tester) async {
      final safety = FakeSafetyRepository(blocked: [blockedJson()])
        ..error = ApiException.network();
      await open(tester, Routes.safety, safety: safety);
      expect(find.text('Something went wrong'), findsWidgets);
      safety.error = null;
      await tapText(tester, 'Try again');
      expect(find.text('Vikram Rao'), findsOneWidget);
    });

    testWidgets('the Emergency button leads to the emergency page',
        (tester) async {
      await open(tester, Routes.safety);
      await tapKey(tester, 'open-emergency');
      expect(find.byKey(const Key('call-112')), findsOneWidget);
    });

    testWidgets('home leads to Safety', (tester) async {
      await open(tester, '', goThere: false);
      await tapText(tester, 'Safety');
      expect(find.text('You have not blocked anyone.'), findsOneWidget);
    });
  });

  group('the Emergency screen', () {
    testWidgets('says plainly that CommuteX cannot send help, and calls 112',
        (tester) async {
      final dialed = <String>[];
      await open(tester, Routes.emergency, dialer: (n) async {
        dialed.add(n);
        return true;
      });
      expect(find.textContaining('cannot send help'), findsOneWidget);
      await tapKey(tester, 'call-112');
      expect(dialed, ['112']);
    });

    testWidgets('calls the emergency contact when there is one',
        (tester) async {
      final dialed = <String>[];
      await open(tester, Routes.emergency, dialer: (n) async {
        dialed.add(n);
        return true;
      });
      expect(find.text('Call Asha Rao (98765 43210)'), findsOneWidget);
      await tapKey(tester, 'call-contact');
      expect(dialed, ['98765 43210']);
    });

    testWidgets('with no emergency contact it points to adding one',
        (tester) async {
      auth.restoreResult = buildUser();
      await open(tester, Routes.emergency);
      expect(find.byKey(const Key('call-contact')), findsNothing);
      expect(find.textContaining('no emergency contact yet'), findsOneWidget);
    });

    testWidgets(
        'a device that cannot place calls says so, and the number stays on screen',
        (tester) async {
      await open(tester, Routes.emergency, dialer: (_) async => false);
      await tapKey(tester, 'call-112');
      expect(
          find.text('This device can’t place calls. Dial 112 from your phone.'),
          findsOneWidget);
      expect(find.textContaining('Call 112'), findsOneWidget);
    });

    testWidgets(
        'the next confirmed ride can be copied to send to someone you trust',
        (tester) async {
      String? copied;
      final rides = FakeRideRepository(trips: [
        rideJson(
            id: 't1',
            myBooking: bookingJson(id: 'bk', rideId: 't1', status: 'CONFIRMED'))
      ]);
      await open(tester, Routes.emergency,
          rides: rides, clipboard: (t) async => copied = t);

      expect(find.byKey(const Key('share-trip')), findsOneWidget);
      await tapKey(tester, 'copy-trip');
      expect(copied, contains('Rahul Verma'));
      expect(copied, contains('plate ending 4521'));
      expect(copied, isNot(contains('KA01')));
      expect(find.text('Trip details copied. Paste them to someone you trust.'),
          findsOneWidget);
    });

    testWidgets(
        'a ride that is only requested, or none at all, offers nothing to share',
        (tester) async {
      final rides = FakeRideRepository(trips: [
        rideJson(
            id: 't1',
            myBooking: bookingJson(id: 'bk', rideId: 't1', status: 'REQUESTED'))
      ]);
      await open(tester, Routes.emergency, rides: rides);
      expect(find.byKey(const Key('share-trip')), findsNothing);
    });

    testWidgets('a driver shares the ride they are about to drive',
        (tester) async {
      final rides =
          FakeRideRepository(offered: [rideJson(id: 'o1', isMine: true)]);
      await open(tester, Routes.emergency, rides: rides);
      expect(find.byKey(const Key('share-trip')), findsOneWidget);
      expect(find.textContaining('with coworkers'), findsOneWidget);
    });

    testWidgets('has the way to Safety for things that are not emergencies',
        (tester) async {
      await open(tester, Routes.emergency);
      await tapText(tester, 'When it is not an emergency');
      expect(find.text('You have not blocked anyone.'), findsOneWidget);
    });
  });
}

const _driver = 'user-2'; // the driver in rideJson()
