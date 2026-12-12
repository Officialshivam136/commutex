import 'package:commutex/app/routes.dart';
import 'package:commutex/core/network/api_exception.dart';
import 'package:commutex/features/live_location/domain/live_location.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../helpers/fake_mobile.dart';
import '../../helpers/fake_rides.dart';
import '../../helpers/fakes.dart';
import '../../helpers/pump_app.dart';

String _ride(String id) =>
    Uri(path: Routes.ride, queryParameters: {'id': id}).toString();

String _at(Duration fromNow) =>
    DateTime.now().add(fromNow).toUtc().toIso8601String();

Map<String, dynamic> _confirmedRide(
        {Duration departsIn = const Duration(minutes: 10),
        String state = 'OPEN',
        bool confirmed = true}) =>
    rideJson(
      id: 'r1',
      departureAt: _at(departsIn),
      state: state,
      myBooking: bookingJson(
          id: 'b1',
          rideId: 'r1',
          passengerId: 'user-1',
          status: confirmed ? 'CONFIRMED' : 'REQUESTED'),
    );

void main() {
  late FakeAuthRepository auth;
  late FakeUserRepository users;

  setUp(() {
    auth = FakeAuthRepository()..restoreResult = buildUser();
    users = FakeUserRepository();
  });

  test('the sharing window is 30 minutes before departure to 3 hours after',
      () {
    final dep = DateTime.utc(2030, 1, 15, 3, 30);
    expect(
        inShareWindow(dep, dep.subtract(const Duration(minutes: 31))), isFalse);
    expect(
        inShareWindow(dep, dep.subtract(const Duration(minutes: 30))), isTrue);
    expect(inShareWindow(dep, dep.add(const Duration(hours: 3))), isTrue);
    expect(inShareWindow(dep, dep.add(const Duration(hours: 3, minutes: 1))),
        isFalse);
  });

  Future<(FakeLocationRepository, FakeLocationSource)> open(
    WidgetTester tester,
    Map<String, dynamic> ride, {
    FakeLocationRepository? repo,
    FakeLocationSource? source,
  }) async {
    repo ??= FakeLocationRepository();
    source ??= FakeLocationSource();
    final c = await pumpApp(
      tester,
      auth: auth,
      users: users,
      rides: FakeRideRepository(open: [ride]),
      locations: repo,
      locationSource: source,
      size: const Size(390, 2400),
    );
    await openRoute(tester, c, _ride('r1'));
    return (repo, source);
  }

  group('who sees it, and when', () {
    testWidgets('someone with a confirmed seat sees it inside the window',
        (tester) async {
      await open(tester, _confirmedRide());
      expect(find.byKey(const Key('live-location')), findsOneWidget);
      expect(find.text('Share my location for this ride'), findsOneWidget);
      expect(find.textContaining('Your company admins cannot see it'),
          findsOneWidget);
    });

    testWidgets(
        'is hidden before the window opens, after it closes, when cancelled, and without a confirmed seat',
        (tester) async {
      await open(tester, _confirmedRide(departsIn: const Duration(hours: 2)));
      expect(find.byKey(const Key('live-location')), findsNothing,
          reason: 'too early');
    });

    testWidgets('is hidden once the ride is long over', (tester) async {
      await open(
          tester,
          _confirmedRide(
              departsIn: const Duration(hours: -4), state: 'DEPARTED'));
      expect(find.byKey(const Key('live-location')), findsNothing);
    });

    testWidgets('is hidden on a cancelled ride', (tester) async {
      await open(tester, _confirmedRide(state: 'CANCELLED'));
      expect(find.byKey(const Key('live-location')), findsNothing);
    });

    testWidgets('is hidden while the seat is only requested', (tester) async {
      await open(tester, _confirmedRide(confirmed: false));
      expect(find.byKey(const Key('live-location')), findsNothing);
    });
  });

  group('sharing', () {
    testWidgets(
        'asks permission, then shares positions, but no more often than every 30 seconds',
        (tester) async {
      final (repo, source) = await open(tester, _confirmedRide());
      expect(source.listening, isFalse,
          reason: 'nothing is shared until the person switches it on');

      await tapKey(tester, 'start-sharing');
      expect(source.permissionAsks, 1);
      expect(find.byKey(const Key('sharing-status')), findsOneWidget);

      source.emit(12.9784, 77.6408);
      await settle(tester, milliseconds: 200);
      source.emit(12.9790, 77.6410);
      await settle(tester, milliseconds: 200);
      expect(repo.shared, hasLength(1), reason: 'the second fix came too soon');
      expect(repo.shared.single.lat, 12.9784);
    });

    testWidgets('a refused permission shows why, and shares nothing',
        (tester) async {
      final (repo, source) = await open(tester, _confirmedRide(),
          source: FakeLocationSource(
              permissionProblem: 'Location permission was refused.'));
      await tapKey(tester, 'start-sharing');
      expect(find.text('Location permission was refused.'), findsOneWidget);
      expect(source.listening, isFalse);
      expect(find.byKey(const Key('sharing-status')), findsNothing);
      expect(repo.shared, isEmpty);
    });

    testWidgets('Stop ends sharing and tells the server to delete the position',
        (tester) async {
      final (repo, source) = await open(tester, _confirmedRide());
      await tapKey(tester, 'start-sharing');
      expect(source.listening, isTrue);

      await tapKey(tester, 'stop-sharing');
      expect(repo.stops, ['r1']);
      expect(source.listening, isFalse);
      expect(find.byKey(const Key('start-sharing')), findsOneWidget);
    });

    testWidgets('leaving the screen while sharing stops it too',
        (tester) async {
      final (repo, source) = await open(tester, _confirmedRide());
      await tapKey(tester, 'start-sharing');
      expect(source.listening, isTrue);

      tester.element(find.byType(Scaffold).last).pop();
      await settle(tester);
      expect(repo.stops, ['r1']);
      expect(source.listening, isFalse);
    });

    testWidgets('a server refusal stops sharing and says why', (tester) async {
      final repo = FakeLocationRepository()
        ..shareError = const ApiException(
            code: 'INVALID_STATE',
            message: 'Location can only be shared during the ride.');
      final (_, source) = await open(tester, _confirmedRide(), repo: repo);
      await tapKey(tester, 'start-sharing');
      source.emit(12.9, 77.6);
      await settle(tester, milliseconds: 200);
      expect(find.text('Location can only be shared during the ride.'),
          findsOneWidget);
      expect(find.byKey(const Key('start-sharing')), findsOneWidget);
    });
  });

  group('other people', () {
    testWidgets('lists who is sharing, never the viewer', (tester) async {
      final repo = FakeLocationRepository(others: [
        SharedLocation(
            userId: 'user-2',
            name: 'Rahul Verma',
            lat: 12.97,
            lng: 77.64,
            updatedAt: DateTime.now().subtract(const Duration(minutes: 3))),
        SharedLocation(
            userId: 'user-1',
            name: 'You',
            lat: 12.9,
            lng: 77.6,
            updatedAt: DateTime.now()),
      ]);
      await open(tester, _confirmedRide(), repo: repo);
      expect(find.byKey(const Key('location-user-2')), findsOneWidget);
      expect(find.text('Rahul Verma'), findsWidgets);
      expect(find.text('Updated 3 min ago'), findsOneWidget);
      expect(find.byKey(const Key('location-user-1')), findsNothing);
    });

    testWidgets('says so when no one else is sharing', (tester) async {
      await open(tester, _confirmedRide());
      expect(find.text('No one else on this ride is sharing right now.'),
          findsOneWidget);
    });
  });
}
