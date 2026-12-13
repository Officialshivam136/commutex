import 'package:commutex/app/routes.dart';
import 'package:commutex/core/design_system/design_system.dart';
import 'package:commutex/core/network/api_exception.dart';
import 'package:commutex/features/commute/domain/commute.dart';
import 'package:commutex/features/profile/domain/app_user.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../helpers/fake_rides.dart';
import '../../helpers/fakes.dart';
import '../../helpers/pump_app.dart';

/// Tall enough for the whole offer form to be built, so tests need not scroll.
const _tall = Size(390, 1800);

String _ride(String id) =>
    Uri(path: Routes.ride, queryParameters: {'id': id}).toString();

void main() {
  late FakeAuthRepository auth;
  late FakeUserRepository users;
  late FakeVehicleRepository vehicles;

  setUp(() {
    auth = FakeAuthRepository()..restoreResult = buildUser();
    users = FakeUserRepository();
    vehicles = FakeVehicleRepository([buildVehicle()]);
  });

  Future<ProviderContainer> open(
      WidgetTester tester, String location, FakeRideRepository rides,
      {Size size = const Size(390, 844)}) async {
    final c = await pumpApp(tester,
        auth: auth, users: users, vehicles: vehicles, rides: rides, size: size);
    await openRoute(tester, c, location);
    return c;
  }

  Map<String, dynamic> suggested({String id = 'r1'}) =>
      rideJson(id: id, match: {
        'score': 90,
        'reasons': ['Your office', 'Leaves within your usual time']
      });

  group('finding rides', () {
    testWidgets(
        'shows rides suited to my commute first, then the rest, with why they match',
        (tester) async {
      final rides = FakeRideRepository(open: [
        suggested(),
        rideJson(id: 'r2', direction: 'EVENING', driverName: 'Anil Rao')
      ]);
      await open(tester, Routes.rides, rides);

      expect(find.text('Suited to your commute'), findsOneWidget);
      expect(find.text('More rides'), findsOneWidget);
      expect(find.text('Tue, 15 Jan · 9:00 AM'), findsNWidgets(2));
      expect(find.text('Your office · Leaves within your usual time'),
          findsOneWidget);
      expect(find.text('Rahul Verma'), findsOneWidget);
      expect(find.text('Anil Rao'), findsOneWidget);
      expect(find.text('Grey Honda City'), findsNWidgets(2));
      expect(find.text('3 seats free'), findsNWidgets(2));
      expect(
          find.text('Indiranagar, Koramangala to Head Office'), findsOneWidget);
      expect(
          find.text('Head Office to Indiranagar, Koramangala'), findsOneWidget,
          reason: 'evening runs the other way');
    });

    testWidgets(
        'a request I withdrew or that was declined does not mark an open ride, but a live one does',
        (tester) async {
      final rides = FakeRideRepository(open: [
        rideJson(
            id: 'r1',
            driverName: 'Withdrawn Wendy',
            myBooking:
                bookingJson(id: 'b1', rideId: 'r1', status: 'CANCELLED')),
        rideJson(
            id: 'r2',
            driverName: 'Declined Dev',
            myBooking: bookingJson(id: 'b2', rideId: 'r2', status: 'DECLINED')),
        rideJson(
            id: 'r3',
            driverName: 'Waiting Wen',
            myBooking:
                bookingJson(id: 'b3', rideId: 'r3', status: 'REQUESTED')),
      ]);
      await open(tester, Routes.rides, rides);

      expect(find.text('3 seats free'), findsNWidgets(2),
          reason: 'the withdrawn and declined rides can still be joined');
      expect(find.text('Cancelled'), findsNothing);
      expect(find.text('Declined'), findsNothing);
      expect(find.text('Waiting for the driver'), findsOneWidget);
    });

    testWidgets('filtering by direction asks the server again', (tester) async {
      final rides = FakeRideRepository(open: [
        rideJson(id: 'r1'),
        rideJson(id: 'r2', direction: 'EVENING', driverName: 'Anil Rao')
      ]);
      await open(tester, Routes.rides, rides);
      expect(find.text('Anil Rao'), findsOneWidget);

      await tapKey(tester, 'find-MORNING');
      expect(find.text('Anil Rao'), findsNothing);
      expect(find.text('Rahul Verma'), findsOneWidget);
      expect('find'.allMatches(rides.calls.join(',')).length, greaterThan(1));
    });

    testWidgets('no rides is an invitation, not an error', (tester) async {
      await open(tester, Routes.rides, FakeRideRepository());
      expect(find.text('No rides yet'), findsOneWidget);
    });

    testWidgets('a failure offers a retry that works', (tester) async {
      final rides = FakeRideRepository(open: [rideJson()])
        ..error = ApiException.network();
      await open(tester, Routes.rides, rides);
      expect(find.text('Something went wrong'), findsOneWidget);

      rides.error = null;
      await tapText(tester, 'Try again');
      expect(find.text('Rahul Verma'), findsOneWidget);
    });

    testWidgets(
        'my trips show the booking status; the driving tab shows what is waiting',
        (tester) async {
      final rides = FakeRideRepository(
        trips: [
          rideJson(
              id: 't1',
              myBooking:
                  bookingJson(id: 'bk', rideId: 't1', status: 'CONFIRMED'))
        ],
        offered: [
          rideJson(
              id: 'o1',
              isMine: true,
              requests: [bookingJson(id: 'rq', rideId: 'o1')])
        ],
      );
      await open(tester, Routes.rides, rides);

      await tapText(tester, 'My trips');
      expect(find.text('Seat confirmed'), findsOneWidget);

      await tapText(tester, 'I drive');
      expect(find.text('1 to answer'), findsOneWidget);
    });

    testWidgets('someone who only rides has no offer button', (tester) async {
      auth.restoreResult = AppUser.fromJson(userJson(commuteMode: 'PASSENGER'));
      await open(tester, Routes.rides, FakeRideRepository());
      expect(find.byKey(const Key('offer-ride')), findsNothing);
    });
  });

  group('an open ride page keeps itself up to date', () {
    testWidgets(
        'a seat request that arrives while the driver is looking appears without leaving the page',
        (tester) async {
      final rides =
          FakeRideRepository(offered: [rideJson(id: 'o1', isMine: true)]);
      await open(tester, _ride('o1'), rides);
      expect(find.text('Nobody has asked for a seat yet.'), findsOneWidget);

      // A coworker asks (on the server); the page notices on its next check.
      rides.offered.first['requests'] = [
        bookingJson(id: 'rq', rideId: 'o1', passengerName: 'Meera Nair')
      ];
      await tester.pump(const Duration(seconds: 13));
      await settle(tester, milliseconds: 300);
      expect(find.text('Meera Nair'), findsWidgets);
      expect(find.byKey(const Key('accept-rq')), findsOneWidget);
      expect(find.text('Nobody has asked for a seat yet.'), findsNothing);
    });

    testWidgets('pulling the page down checks for news straight away',
        (tester) async {
      final rides =
          FakeRideRepository(offered: [rideJson(id: 'o1', isMine: true)]);
      await open(tester, _ride('o1'), rides);
      rides.offered.first['requests'] = [bookingJson(id: 'rq', rideId: 'o1')];
      await tester.fling(
          find.byType(ListView).first, const Offset(0, 400), 1000);
      await settle(tester, milliseconds: 1200);
      expect(find.byKey(const Key('accept-rq')), findsOneWidget);
    });

    testWidgets('a ride that is over is not polled any more', (tester) async {
      final rides = FakeRideRepository(
          offered: [rideJson(id: 'o1', isMine: true, state: 'CANCELLED')]);
      await open(tester, _ride('o1'), rides);
      final before = rides.calls.where((c) => c == 'get').length;
      await tester.pump(const Duration(seconds: 40));
      expect(rides.calls.where((c) => c == 'get').length, before);
    });
  });

  group('asking for a seat', () {
    testWidgets(
        'needs an area first, then sends it and shows the pending request',
        (tester) async {
      final rides = FakeRideRepository(open: [rideJson()]);
      await open(tester, _ride('ride-1'), rides);

      expect(find.text('Where should they pick you up?'), findsOneWidget);
      expect(
          tester.widget<AppButton>(find.byKey(const Key('ask-seat'))).onPressed,
          isNull,
          reason: 'no area chosen yet');

      await tapKey(tester, 'area-zone-2');
      await tapKey(tester, 'ask-seat');

      expect(rides.lastZoneId, 'zone-2');
      expect(find.text('Waiting for the driver'), findsOneWidget);
      expect(find.text('Withdraw my request'), findsOneWidget);
      expect(find.byKey(const Key('ask-seat')), findsNothing);
    });

    testWidgets('a ride with one area needs no choice', (tester) async {
      final rides = FakeRideRepository(open: [
        rideJson(areas: [
          {'id': 'zone-1', 'name': 'Indiranagar'}
        ])
      ]);
      await open(tester, _ride('ride-1'), rides);
      expect(
          tester.widget<AppButton>(find.byKey(const Key('ask-seat'))).onPressed,
          isNotNull);
    });

    testWidgets(
        'shows the driver, the masked plate, the company check and that no money moves',
        (tester) async {
      await open(tester, _ride('ride-1'),
          FakeRideRepository(open: [rideJson(notes: 'Leaving sharp')]));
      expect(find.text('Rahul Verma'), findsOneWidget);
      expect(find.text('Product Manager'), findsOneWidget);
      expect(find.text('Plate KA01••4521'), findsOneWidget);
      expect(find.text('Checked by Acme'), findsOneWidget);
      expect(find.textContaining('does not collect or move any money'),
          findsOneWidget);
      expect(find.text('“Leaving sharp”'), findsOneWidget);
    });

    testWidgets('a server refusal is shown on the page and the choice is kept',
        (tester) async {
      final rides = FakeRideRepository(open: [rideJson()]);
      await open(tester, _ride('ride-1'), rides, size: _tall);
      await tapKey(tester, 'area-zone-1');

      rides.actionError = const ApiException(
          code: 'NO_SEATS', message: 'This ride is full.', statusCode: 409);
      await tapKey(tester, 'ask-seat');
      expect(find.text('This ride is full.'), findsOneWidget);
      expect(
          tester
              .widget<ChoiceChip>(find.byKey(const Key('area-zone-1')))
              .selected,
          isTrue,
          reason: 'the choice is kept');
    });

    testWidgets('a full ride says so and offers no request', (tester) async {
      await open(tester, _ride('ride-1'),
          FakeRideRepository(open: [rideJson(seatsAvailable: 0)]));
      expect(find.text('This ride is full.'), findsOneWidget);
      expect(find.byKey(const Key('ask-seat')), findsNothing);
    });

    testWidgets(
        'withdrawing asks first, then tells the driver and frees the choice again',
        (tester) async {
      final rides = FakeRideRepository(open: [
        rideJson(
            myBooking: bookingJson(
                id: 'book-1',
                passengerName: 'Priya Sharma',
                status: 'REQUESTED'))
      ]);
      await open(tester, _ride('ride-1'), rides);

      await tapKey(tester, 'cancel-booking');
      expect(find.text('Withdraw your request?'), findsOneWidget);
      await tapText(tester, 'Not now');
      expect(rides.calls, isNot(contains('cancelBooking:book-1')));

      await tapKey(tester, 'cancel-booking');
      await tapKey(tester, 'confirm-yes');
      expect(rides.calls, contains('cancelBooking:book-1'));
      expect(find.byKey(const Key('ask-seat')), findsOneWidget);
    });

    testWidgets('a confirmed seat can be given up', (tester) async {
      final rides = FakeRideRepository(open: [
        rideJson(myBooking: bookingJson(id: 'book-1', status: 'CONFIRMED'))
      ]);
      await open(tester, _ride('ride-1'), rides);
      expect(find.text('Seat confirmed'), findsOneWidget);
      expect(find.text('Give up my seat'), findsOneWidget);
    });

    testWidgets('a declined request says so and lets the person look elsewhere',
        (tester) async {
      await open(
          tester,
          _ride('ride-1'),
          FakeRideRepository(
              open: [rideJson(myBooking: bookingJson(status: 'DECLINED'))]));
      expect(find.text('The driver declined your request. Try another ride.'),
          findsOneWidget);
    });

    testWidgets('a cancelled ride shows the reason and nothing to do',
        (tester) async {
      await open(
          tester,
          _ride('ride-1'),
          FakeRideRepository(open: [
            rideJson(state: 'CANCELLED', cancelReason: 'Car trouble')
          ]));
      expect(
          find.textContaining('This ride was cancelled. Reason: Car trouble'),
          findsOneWidget);
      expect(find.byKey(const Key('ask-seat')), findsNothing);
    });

    testWidgets('a ride that does not exist (or is hidden) is "not found"',
        (tester) async {
      final rides = FakeRideRepository()
        ..error = const ApiException(
            code: 'NOT_FOUND', message: 'Ride not found.', statusCode: 404);
      await open(tester, _ride('nope'), rides);
      expect(find.text('Ride not found'), findsWidgets);
    });
  });

  group('driving', () {
    Map<String, dynamic> mine(
            {List<Map<String, dynamic>>? requests, int seats = 3}) =>
        rideJson(
            id: 'o1',
            isMine: true,
            seatsAvailable: seats,
            requests: requests ??
                [
                  bookingJson(id: 'b1', rideId: 'o1'),
                  bookingJson(
                      id: 'b2',
                      rideId: 'o1',
                      passengerName: 'Anil Rao',
                      zoneName: 'Koramangala')
                ]);

    testWidgets(
        'requests wait for an answer; accepting confirms the rider and takes a seat',
        (tester) async {
      final rides = FakeRideRepository(offered: [mine()]);
      await open(tester, _ride('o1'), rides);

      expect(find.text('You are driving'), findsOneWidget);
      expect(find.text('Waiting for your answer (2)'), findsOneWidget);
      expect(find.text('Meera Nair'), findsOneWidget);
      expect(find.text('Pickup: Indiranagar'), findsOneWidget);

      await tapKey(tester, 'accept-b1');
      expect(rides.lastAccept, isTrue);
      expect(find.text('Waiting for your answer (1)'), findsOneWidget);
      expect(find.text('Riding with you'), findsOneWidget);
      expect(find.text('2 of 3 seats free'), findsOneWidget);
    });

    testWidgets('declining removes the request', (tester) async {
      final rides = FakeRideRepository(offered: [mine()]);
      await open(tester, _ride('o1'), rides);
      await tapKey(tester, 'decline-b2');
      expect(rides.lastAccept, isFalse);
      expect(find.text('Anil Rao'), findsNothing);
      expect(find.text('Waiting for your answer (1)'), findsOneWidget);
    });

    testWidgets(
        'with every seat taken a request cannot be accepted, only declined',
        (tester) async {
      await open(
          tester, _ride('o1'), FakeRideRepository(offered: [mine(seats: 0)]));
      expect(
          tester
              .widget<AppButton>(find.byKey(const Key('accept-b1')))
              .onPressed,
          isNull);
      expect(
          tester
              .widget<AppButton>(find.byKey(const Key('decline-b1')))
              .onPressed,
          isNotNull);
    });

    testWidgets(
        'cancelling asks for an optional reason and then shows the ride as cancelled',
        (tester) async {
      final rides = FakeRideRepository(offered: [mine(requests: [])]);
      await open(tester, _ride('o1'), rides);
      expect(find.text('Nobody has asked for a seat yet.'), findsOneWidget);

      await tapKey(tester, 'cancel-ride');
      await tester.enterText(
          find.byKey(const Key('cancel-reason')), 'Car trouble');
      await tester.pump();
      await tapKey(tester, 'confirm-yes');

      expect(rides.lastCancelReason, 'Car trouble');
      expect(
          find.textContaining('This ride was cancelled. Reason: Car trouble'),
          findsOneWidget);
      expect(find.byKey(const Key('cancel-ride')), findsNothing);
    });

    testWidgets('keeping the ride leaves it alone', (tester) async {
      final rides = FakeRideRepository(offered: [mine(requests: [])]);
      await open(tester, _ride('o1'), rides);
      await tapKey(tester, 'cancel-ride');
      await tapText(tester, 'Keep ride');
      expect(rides.calls, isNot(contains('cancel')));
    });
  });

  group('offering a ride', () {
    testWidgets(
        'sends the day, India-time departure, seats and areas, then opens the new ride',
        (tester) async {
      final rides = FakeRideRepository();
      await open(tester, Routes.rideOffer, rides, size: _tall);

      expect(find.text('Offer a ride'), findsWidgets);
      expect(find.text('Home to office'), findsOneWidget);
      await tapKey(tester, 'offer-zone-zone-1');
      await tapKey(tester, 'offer-zone-zone-2');
      await tapKey(tester, 'seats-minus');
      expect(find.text('2'), findsOneWidget);
      await tapKey(tester, 'offer-submit');

      final d = rides.lastDraft!;
      expect(d.direction, CommuteDirection.morning);
      expect(d.officeId, 'office-1');
      expect(d.vehicleId, 'veh-1');
      expect(d.seats, 2);
      expect(d.zoneIds, ['zone-1', 'zone-2']);
      // 8:30 AM India time is 03:00 UTC, on tomorrow's India date.
      expect(d.departureAt.toUtc().hour, 3);
      expect(d.departureAt.toUtc().minute, 0);
      expect(d.departureAt.isAfter(DateTime.now()), isTrue);
      expect(find.text('You are driving'), findsOneWidget,
          reason: 'lands on the new ride');
    });

    testWidgets('the evening ride runs the other way', (tester) async {
      final rides = FakeRideRepository();
      await open(tester, Routes.rideOffer, rides, size: _tall);
      await tapText(tester, 'Evening');
      expect(find.text('Office to home'), findsOneWidget);
      expect(find.text('Where can you drop people off?'), findsOneWidget);
      await tapKey(tester, 'offer-zone-zone-1');
      await tapKey(tester, 'offer-submit');
      expect(rides.lastDraft?.direction, CommuteDirection.evening);
      // 5:30 PM India time is 12:00 UTC, not the morning default carried over.
      expect(rides.lastDraft?.departureAt.toUtc().hour, 12);
      expect(rides.lastDraft?.departureAt.toUtc().minute, 0);
    });

    testWidgets('each direction keeps its own departure time', (tester) async {
      final asked = <int>[];
      final c = await pumpApp(tester,
          auth: auth,
          users: users,
          vehicles: vehicles,
          rides: FakeRideRepository(),
          size: _tall, timeChooser: (context, initial) async {
        asked.add(initial);
        return 9 * 60;
      });
      await openRoute(tester, c, Routes.rideOffer);
      expect(find.text('8:30 AM'), findsOneWidget);

      await tapKey(tester, 'offer-time'); // pick 9:00 for the morning
      await tapText(tester, 'Evening');
      expect(find.text('5:30 PM'), findsOneWidget);
      await tapText(tester, 'Morning');
      expect(find.text('9:00 AM'), findsOneWidget);
      expect(asked, [8 * 60 + 30]);
    });

    testWidgets('seats cannot go above the vehicle’s capacity', (tester) async {
      await open(tester, Routes.rideOffer, FakeRideRepository(), size: _tall);
      expect(find.text('3'), findsOneWidget);
      expect(
          tester
              .widget<IconButton>(find.byKey(const Key('seats-plus')))
              .onPressed,
          isNull);
    });

    testWidgets('at most four areas can be chosen', (tester) async {
      final zones = [
        for (var i = 1; i <= 5; i++)
          {'id': 'z$i', 'name': 'Area $i', 'lat': 12.9, 'lng': 77.6}
      ];
      final c = await pumpApp(tester,
          auth: auth,
          users: users,
          vehicles: vehicles,
          rides: FakeRideRepository(),
          company: FakeCompanyRepository(buildCompany(zones: zones)),
          size: _tall);
      await openRoute(tester, c, Routes.rideOffer);
      for (var i = 1; i <= 5; i++) {
        await tapKey(tester, 'offer-zone-z$i');
      }
      final chips = tester.widgetList<FilterChip>(find.byType(FilterChip));
      expect(chips.where((c) => c.selected).length, 4);
    });

    testWidgets(
        'submitting with no area shows what is missing and sends nothing',
        (tester) async {
      final rides = FakeRideRepository();
      await open(tester, Routes.rideOffer, rides, size: _tall);
      await tapKey(tester, 'offer-submit');
      expect(find.text('Choose at least one area.'), findsOneWidget);
      expect(rides.calls, isNot(contains('offer')));
    });

    testWidgets(
        'the server’s field errors appear in place and the form keeps its choices',
        (tester) async {
      final rides = FakeRideRepository()
        ..actionError = const ApiException(
          code: 'VALIDATION_FAILED',
          message: 'Some fields need attention.',
          statusCode: 400,
          fieldErrors: [
            FieldError(
                'departureAt', ['Choose a time at least 10 minutes from now.'])
          ],
        );
      await open(tester, Routes.rideOffer, rides, size: _tall);
      await tapKey(tester, 'offer-zone-zone-2');
      await tapKey(tester, 'offer-submit');

      expect(find.text('Choose a time at least 10 minutes from now.'),
          findsOneWidget);
      expect(
          tester
              .widget<FilterChip>(find.byKey(const Key('offer-zone-zone-2')))
              .selected,
          isTrue);
    });

    testWidgets(
        'a duplicate ride is explained by the server and shown as a banner',
        (tester) async {
      final rides = FakeRideRepository()
        ..actionError = const ApiException(
            code: 'RIDE_EXISTS',
            message: 'You already offer a morning ride that day.',
            statusCode: 409);
      await open(tester, Routes.rideOffer, rides, size: _tall);
      await tapKey(tester, 'offer-zone-zone-1');
      await tapKey(tester, 'offer-submit');
      expect(find.text('You already offer a morning ride that day.'),
          findsOneWidget);
    });

    testWidgets('without a vehicle it sends the person to add one',
        (tester) async {
      vehicles = FakeVehicleRepository();
      await open(tester, Routes.rideOffer, FakeRideRepository(), size: _tall);
      expect(find.text('Add a vehicle first'), findsOneWidget);
      expect(find.byKey(const Key('offer-submit')), findsNothing);
    });

    testWidgets('a vehicle the company does not allow cannot offer rides',
        (tester) async {
      vehicles = FakeVehicleRepository([
        buildVehicle(eligible: false, ineligibleReason: 'VERIFICATION_REQUIRED')
      ]);
      await open(tester, Routes.rideOffer, FakeRideRepository(), size: _tall);
      expect(find.text('No vehicle can offer rides right now'), findsOneWidget);
    });

    testWidgets('a company with no offices or areas cannot have rides yet',
        (tester) async {
      final c = await pumpApp(tester,
          auth: auth,
          users: users,
          vehicles: vehicles,
          rides: FakeRideRepository(),
          company: FakeCompanyRepository(buildCompany(zones: [])));
      await openRoute(tester, c, Routes.rideOffer);
      expect(find.text('Your company isn’t set up yet'), findsOneWidget);
    });
  });

  testWidgets('home leads to rides', (tester) async {
    await pumpApp(tester,
        auth: auth,
        users: users,
        vehicles: vehicles,
        rides: FakeRideRepository(open: [rideJson()]));
    expect(find.text('Rides'), findsOneWidget);
    await tapText(tester, 'Rides');
    expect(find.text('Rahul Verma'), findsOneWidget);
  });
}
