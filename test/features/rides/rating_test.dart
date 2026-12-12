import 'package:commutex/app/routes.dart';
import 'package:commutex/core/network/api_client.dart';
import 'package:commutex/core/network/api_exception.dart';
import 'package:commutex/core/network/token_storage.dart';
import 'package:commutex/features/rides/data/ride_repository_impl.dart';
import 'package:commutex/features/rides/domain/ride.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../helpers/fake_rides.dart';
import '../../helpers/fakes.dart';
import '../../helpers/pump_app.dart';

String _ride(String id) =>
    Uri(path: Routes.ride, queryParameters: {'id': id}).toString();

/// When a ride left, relative to now, as the server would send it.
String _left(Duration ago) =>
    DateTime.now().toUtc().subtract(ago).toIso8601String();

const _driverId = 'user-2'; // the driver in rideJson()

void main() {
  group('who can be rated, and when', () {
    test(
        'a confirmed rider rates the driver; the driver rates the confirmed riders only',
        () {
      final rider =
          Ride.fromJson(rideJson(myBooking: bookingJson(status: 'CONFIRMED')));
      expect(rider.ratablePeople.map((p) => p.id), [_driverId]);

      final driver = Ride.fromJson(rideJson(isMine: true, requests: [
        bookingJson(id: 'b1', passengerId: 'p1', status: 'CONFIRMED'),
        bookingJson(id: 'b2', passengerId: 'p2', status: 'REQUESTED'),
        bookingJson(id: 'b3', passengerId: 'p3', status: 'DECLINED'),
      ]));
      expect(driver.ratablePeople.map((p) => p.id), ['p1']);
    });

    test('someone who only asked, or was declined, has nobody to rate', () {
      expect(
          Ride.fromJson(rideJson(myBooking: bookingJson(status: 'REQUESTED')))
              .ratablePeople,
          isEmpty);
      expect(
          Ride.fromJson(rideJson(myBooking: bookingJson(status: 'DECLINED')))
              .ratablePeople,
          isEmpty);
      expect(Ride.fromJson(rideJson()).ratablePeople, isEmpty);
    });

    test('people already rated drop off the list', () {
      final r = Ride.fromJson(rideJson(
          myBooking: bookingJson(status: 'CONFIRMED'), ratedIds: [_driverId]));
      expect(r.ratablePeople, hasLength(1));
      expect(r.unratedPeople, isEmpty);
    });

    test('ratings open when the ride has left and close a week later', () {
      final left = DateTime.utc(2030, 1, 15, 3, 30);
      final departed = Ride.fromJson(
          rideJson(state: 'DEPARTED', departureAt: left.toIso8601String()));
      expect(departed.ratingsOpen(left.add(const Duration(hours: 1))), isTrue);
      expect(departed.ratingsOpen(left.add(const Duration(days: 6, hours: 23))),
          isTrue);
      expect(
          departed.ratingsOpen(left.add(const Duration(days: 7, minutes: 1))),
          isFalse);
      expect(Ride.fromJson(rideJson()).ratingsOpen(left), isFalse,
          reason: 'an open ride has not happened yet');
      expect(Ride.fromJson(rideJson(state: 'CANCELLED')).ratingsOpen(left),
          isFalse);
    });
  });

  test('the repository posts the rating, with a trimmed comment or none',
      () async {
    final adapter = FakeHttpAdapter((o) async => jsonBody(201, {'ok': true}));
    final repo = RideRepositoryImpl(ApiClient(
        baseUrl: 'http://test/api',
        tokens: MemoryTokenStorage(),
        adapter: adapter,
        isWeb: false));

    await repo.rate('ride-1',
        rateeId: 'user-2', score: 5, comment: '  Lovely  ');
    expect(adapter.requests.last.method, 'POST');
    expect(adapter.requests.last.path, '/rides/ride-1/ratings');
    expect(adapter.requests.last.data,
        {'rateeId': 'user-2', 'score': 5, 'comment': 'Lovely'});

    await repo.rate('ride-1', rateeId: 'user-2', score: 3, comment: '   ');
    expect(adapter.requests.last.data,
        {'rateeId': 'user-2', 'score': 3, 'comment': null});

    final refused = FakeHttpAdapter((o) async => apiError(
        409, 'CONFLICT', 'You have already rated this person for this ride.'));
    final repo2 = RideRepositoryImpl(ApiClient(
        baseUrl: 'http://test/api',
        tokens: MemoryTokenStorage(),
        adapter: refused,
        isWeb: false));
    await expectLater(
        repo2.rate('ride-1', rateeId: 'user-2', score: 4),
        throwsA(
            isA<ApiException>().having((e) => e.statusCode, 'status', 409)));
  });

  group('the rating panel', () {
    late FakeAuthRepository auth;
    late FakeUserRepository users;

    setUp(() {
      auth = FakeAuthRepository()..restoreResult = buildUser();
      users = FakeUserRepository();
    });

    Future<void> open(
        WidgetTester tester, FakeRideRepository rides, String id) async {
      final c = await pumpApp(tester,
          auth: auth, users: users, rides: rides, size: const Size(390, 1400));
      await openRoute(tester, c, _ride(id));
    }

    Map<String, dynamic> departedAsRider(
            {List<String> rated = const [], String? at}) =>
        rideJson(
          state: 'DEPARTED',
          departureAt: at ?? _left(const Duration(hours: 2)),
          myBooking: bookingJson(status: 'CONFIRMED'),
          ratedIds: rated,
        );

    testWidgets(
        'a rider rates the driver: stars first, then an optional note, then save',
        (tester) async {
      final rides = FakeRideRepository(open: [departedAsRider()]);
      await open(tester, rides, 'ride-1');

      expect(find.text('How was the ride?'), findsOneWidget);
      expect(find.text('Rahul Verma'), findsWidgets);
      expect(find.byKey(const Key('save-rating-$_driverId')), findsNothing,
          reason: 'nothing to save before choosing stars');

      await tapKey(tester, 'star-$_driverId-4');
      expect(find.byKey(const Key('save-rating-$_driverId')), findsOneWidget);
      await typeInto(tester, 'comment-$_driverId', 'Smooth drive');
      await tapKey(tester, 'save-rating-$_driverId');

      expect(rides.ratings, [('ride-1', _driverId, 4, 'Smooth drive')]);
      expect(find.text('Thanks, you have rated everyone on this ride.'),
          findsOneWidget);
      expect(find.byKey(const Key('save-rating-$_driverId')), findsNothing);
    });

    testWidgets('changing the stars before saving sends the last choice',
        (tester) async {
      final rides = FakeRideRepository(open: [departedAsRider()]);
      await open(tester, rides, 'ride-1');
      await tapKey(tester, 'star-$_driverId-5');
      await tapKey(tester, 'star-$_driverId-2');
      await tapKey(tester, 'save-rating-$_driverId');
      expect(rides.ratings.single.$3, 2);
    });

    testWidgets('a driver rates each confirmed rider separately',
        (tester) async {
      final rides = FakeRideRepository(offered: [
        rideJson(
            id: 'o1',
            isMine: true,
            state: 'DEPARTED',
            departureAt: _left(const Duration(hours: 3)),
            requests: [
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
                  status: 'CONFIRMED'),
              bookingJson(
                  id: 'b3',
                  rideId: 'o1',
                  passengerId: 'p3',
                  passengerName: 'Not Coming',
                  status: 'DECLINED'),
            ]),
      ]);
      await open(tester, rides, 'o1');

      expect(find.text('Meera Nair'), findsWidgets);
      expect(find.text('Anil Rao'), findsWidgets);
      expect(find.text('Not Coming'), findsNothing);

      await tapKey(tester, 'star-p1-5');
      await tapKey(tester, 'save-rating-p1');
      expect(rides.ratings.map((r) => r.$2), ['p1']);
      expect(find.byKey(const Key('star-p1-1')), findsNothing,
          reason: 'Meera has been rated');
      expect(find.byKey(const Key('star-p2-1')), findsOneWidget,
          reason: 'Anil still waits');
    });

    testWidgets('someone already rated is not asked again', (tester) async {
      await open(
          tester,
          FakeRideRepository(open: [
            departedAsRider(rated: [_driverId])
          ]),
          'ride-1');
      expect(find.text('Thanks, you have rated everyone on this ride.'),
          findsOneWidget);
      expect(find.byKey(const Key('star-$_driverId-1')), findsNothing);
    });

    for (final (name, json) in <(String, Map<String, dynamic> Function())>[
      (
        'a ride that has not left yet',
        () => rideJson(myBooking: bookingJson(status: 'CONFIRMED'))
      ),
      (
        'a cancelled ride',
        () => rideJson(
            state: 'CANCELLED',
            departureAt: _left(const Duration(hours: 2)),
            myBooking: bookingJson(status: 'CONFIRMED'))
      ),
      (
        'a ride from over a week ago',
        () => rideJson(
            state: 'DEPARTED',
            departureAt: _left(const Duration(days: 8)),
            myBooking: bookingJson(status: 'CONFIRMED'))
      ),
      (
        'a request that was never confirmed',
        () => rideJson(
            state: 'DEPARTED',
            departureAt: _left(const Duration(hours: 2)),
            myBooking: bookingJson(status: 'REQUESTED'))
      ),
      (
        'a declined request',
        () => rideJson(
            state: 'DEPARTED',
            departureAt: _left(const Duration(hours: 2)),
            myBooking: bookingJson(status: 'DECLINED'))
      ),
      (
        'a ride the person had no part in',
        () => rideJson(
            state: 'DEPARTED', departureAt: _left(const Duration(hours: 2)))
      ),
    ]) {
      testWidgets('no panel for $name', (tester) async {
        await open(tester, FakeRideRepository(open: [json()]), 'ride-1');
        expect(find.byKey(const Key('rate-panel')), findsNothing);
      });
    }

    testWidgets(
        'a failure is explained next to the button and the stars are kept',
        (tester) async {
      final rides = FakeRideRepository(open: [departedAsRider()])
        ..actionError = const ApiException(
            code: 'INVALID_STATE',
            message: 'Ratings are open for a week after the ride.',
            statusCode: 409);
      await open(tester, rides, 'ride-1');
      await tapKey(tester, 'star-$_driverId-3');
      await tapKey(tester, 'save-rating-$_driverId');

      expect(find.text('Ratings are open for a week after the ride.'),
          findsOneWidget);
      expect(
          tester
              .widget<IconButton>(find.byKey(const Key('star-$_driverId-3')))
              .isSelected,
          isTrue);
      expect(find.byKey(const Key('save-rating-$_driverId')), findsOneWidget,
          reason: 'can try again');
    });

    testWidgets('the rating form never offers more than five stars',
        (tester) async {
      await open(
          tester, FakeRideRepository(open: [departedAsRider()]), 'ride-1');
      expect(find.byKey(const Key('star-$_driverId-5')), findsOneWidget);
      expect(find.byKey(const Key('star-$_driverId-6')), findsNothing);
    });
  });

  group('past rides', () {
    testWidgets(
        'My trips can switch to past trips, and so can the rides I drive',
        (tester) async {
      final rides = FakeRideRepository();
      final c = await pumpApp(tester,
          auth: FakeAuthRepository()..restoreResult = buildUser(),
          users: FakeUserRepository(),
          rides: rides);
      await openRoute(tester, c, Routes.rides);

      await tapText(tester, 'My trips');
      expect(rides.scopes.last, TripScope.upcoming);
      await tapKey(tester, 'trips-past');
      expect(rides.scopes.last, TripScope.past);
      expect(find.text('No past trips'), findsOneWidget);

      await tapText(tester, 'I drive');
      await tapKey(tester, 'offered-past');
      expect(rides.scopes.last, TripScope.past);
      expect(find.text('No past rides'), findsOneWidget);

      await tapKey(tester, 'offered-upcoming');
      expect(rides.scopes.last, TripScope.upcoming);
      expect(find.text('You are not offering a ride'), findsOneWidget);
    });

    testWidgets(
        'a ride that has left says so, instead of offering seats or requests nobody can act on',
        (tester) async {
      final rides = FakeRideRepository(offered: [
        rideJson(
            id: 'o1',
            isMine: true,
            state: 'DEPARTED',
            departureAt: _left(const Duration(hours: 3)),
            requests: [bookingJson(rideId: 'o1', status: 'REQUESTED')]),
      ]);
      final c = await pumpApp(tester,
          auth: FakeAuthRepository()..restoreResult = buildUser(),
          users: FakeUserRepository(),
          rides: rides);
      await openRoute(tester, c, Routes.rides);
      await tapText(tester, 'I drive');
      await tapKey(tester, 'offered-past');

      expect(find.text('Departed'), findsOneWidget);
      expect(find.textContaining('to answer'), findsNothing);
      expect(find.textContaining('seats free'), findsOneWidget,
          reason: 'only the summary line, not a chip');
    });

    testWidgets('a past trip opens, and offers the rating', (tester) async {
      final rides = FakeRideRepository(
        trips: [
          rideJson(
              id: 't1',
              state: 'DEPARTED',
              departureAt: _left(const Duration(hours: 5)),
              myBooking:
                  bookingJson(id: 'bk', rideId: 't1', status: 'CONFIRMED')),
        ],
      );
      final c = await pumpApp(tester,
          auth: FakeAuthRepository()..restoreResult = buildUser(),
          users: FakeUserRepository(),
          rides: rides,
          size: const Size(390, 1400));
      await openRoute(tester, c, Routes.rides);
      await tapText(tester, 'My trips');
      await tapKey(tester, 'trips-past');
      expect(find.text('Seat confirmed'), findsOneWidget);

      await tapText(tester, 'Seat confirmed');
      expect(find.text('How was the ride?'), findsOneWidget);
    });
  });
}
