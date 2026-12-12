import 'package:commutex/app/routes.dart';
import 'package:commutex/core/network/api_exception.dart';
import 'package:commutex/features/schedules/domain/schedule.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import '../../helpers/fake_mobile.dart';
import '../../helpers/fake_rides.dart';
import '../../helpers/fakes.dart';
import '../../helpers/pump_app.dart';

const _tall = Size(390, 2000);

void main() {
  late FakeAuthRepository auth;
  late FakeUserRepository users;
  late FakeVehicleRepository vehicles;

  setUp(() {
    auth = FakeAuthRepository()..restoreResult = buildUser();
    users = FakeUserRepository();
    vehicles = FakeVehicleRepository([buildVehicle()]);
  });

  group('the schedule model', () {
    test('reads the server answer and writes a draft the server accepts', () {
      final s = Schedule.fromJson(scheduleJson(
          time: '18:05', weekdays: [5, 1, 3], skipDates: ['2030-01-16']));
      expect(s.timeMinutes, 18 * 60 + 5);
      expect(s.skipDates, ['2030-01-16']);
      expect(s.areaNames, ['Indiranagar']);

      final json = const ScheduleDraft(
        direction: morning,
        officeId: 'office-1',
        vehicleId: 'veh-1',
        timeMinutes: 8 * 60 + 5,
        weekdays: [5, 1, 3],
        seats: 2,
        zoneIds: ['zone-1'],
        notes: '  gate 2  ',
      ).toJson();
      expect(json['time'], '08:05');
      expect(json['weekdays'], [1, 3, 5], reason: 'sorted');
      expect(json['notes'], 'gate 2');
    });
  });

  group('weekly rides on the Driving tab', () {
    Future<FakeScheduleRepository> openDriving(
        WidgetTester tester, List<Map<String, dynamic>> items) async {
      final schedules = FakeScheduleRepository(items);
      final c = await pumpApp(tester,
          auth: auth,
          users: users,
          vehicles: vehicles,
          rides: FakeRideRepository(),
          schedules: schedules);
      await openRoute(tester, c, Routes.rides);
      await tapText(tester, 'I drive');
      return schedules;
    }

    testWidgets('shows each weekly ride, and nothing when there are none',
        (tester) async {
      await openDriving(tester, []);
      expect(find.text('Weekly rides'), findsNothing);
    });

    testWidgets('lists a weekly ride; pausing and resuming call the server',
        (tester) async {
      final schedules = await openDriving(tester, [scheduleJson()]);
      expect(find.text('Weekly rides'), findsOneWidget);
      expect(find.text('8:30 AM · to the office'), findsOneWidget);
      expect(find.textContaining('Mon–Fri'), findsOneWidget);
      expect(find.text('Weekly'), findsOneWidget);

      await tapKey(tester, 'schedule-toggle-sch-1');
      expect(schedules.calls, ['active:sch-1:false']);
      expect(find.text('Paused'), findsOneWidget);
      expect(find.byKey(const Key('schedule-skip-sch-1')), findsNothing,
          reason: 'nothing to skip while paused');

      await tapKey(tester, 'schedule-toggle-sch-1');
      expect(schedules.calls.last, 'active:sch-1:true');
      expect(find.text('Weekly'), findsOneWidget);
    });

    testWidgets('stopping asks first, then removes it', (tester) async {
      final schedules = await openDriving(tester, [scheduleJson()]);
      await tapKey(tester, 'schedule-stop-sch-1');
      expect(find.text('Stop this weekly ride?'), findsOneWidget);
      expect(schedules.calls, isEmpty, reason: 'not yet');

      await tapKey(tester, 'confirm-stop-weekly');
      expect(schedules.calls, ['remove:sch-1']);
      expect(find.text('Weekly rides'), findsNothing);
    });

    testWidgets('skipping a day offers only coming days the ride runs on',
        (tester) async {
      final schedules = await openDriving(tester, [
        scheduleJson(weekdays: [1, 2, 3, 4, 5, 6, 7])
      ]);
      await tapKey(tester, 'schedule-skip-sch-1');
      expect(find.text('Which day are you not going?'), findsOneWidget);
      final first = find
          .byWidgetPredicate((w) =>
              w.key is ValueKey<String> &&
              (w.key! as ValueKey<String>).value.startsWith('skip-'))
          .first;
      final key = (tester.widget(first).key! as ValueKey<String>)
          .value
          .substring('skip-'.length);
      await tester.tap(first);
      await settle(tester, milliseconds: 400);
      expect(schedules.calls, ['skip:sch-1:$key']);
      expect(find.textContaining('Skipping: $key'), findsOneWidget);
    });

    testWidgets('a failure is shown and nothing changes', (tester) async {
      final schedules = await openDriving(tester, [scheduleJson()]);
      schedules.actionError = const ApiException(
          code: 'SERVER_ERROR', message: 'Please try again.');
      await tapKey(tester, 'schedule-toggle-sch-1');
      expect(find.text('Please try again.'), findsOneWidget);
      expect(find.text('Weekly'), findsOneWidget);
    });
  });

  group('offering every week', () {
    testWidgets('creates a weekly ride for the chosen days instead of one ride',
        (tester) async {
      final schedules = FakeScheduleRepository();
      final rides = FakeRideRepository();
      final c = await pumpApp(tester,
          auth: auth,
          users: users,
          vehicles: vehicles,
          rides: rides,
          schedules: schedules,
          size: _tall);
      await openRoute(tester, c, Routes.rideOffer);

      expect(find.byKey(const Key('offer-day-0')), findsOneWidget);
      await tapKey(tester, 'offer-weekly');
      expect(find.byKey(const Key('offer-day-0')), findsNothing,
          reason: 'a weekly ride has weekdays, not one day');
      // Mon-Fri are on by default; add Saturday, drop Monday.
      await tapKey(tester, 'offer-weekday-6');
      await tapKey(tester, 'offer-weekday-1');
      await tapKey(tester, 'offer-zone-zone-1');
      await tapKey(tester, 'offer-submit');

      expect(schedules.created, hasLength(1));
      expect(schedules.created.single.weekdays..sort(), [2, 3, 4, 5, 6]);
      expect(schedules.created.single.zoneIds, ['zone-1']);
      expect(rides.calls, isNot(contains('offer')),
          reason: 'no single ride is created');
      expect(find.text('Offer a ride'), findsNothing,
          reason: 'back on the previous screen');
    });

    testWidgets('needs at least one day', (tester) async {
      final schedules = FakeScheduleRepository();
      final c = await pumpApp(tester,
          auth: auth,
          users: users,
          vehicles: vehicles,
          rides: FakeRideRepository(),
          schedules: schedules,
          size: _tall);
      await openRoute(tester, c, Routes.rideOffer);
      await tapKey(tester, 'offer-weekly');
      for (var d = 1; d <= 5; d++) {
        await tapKey(tester, 'offer-weekday-$d');
      }
      await tapKey(tester, 'offer-zone-zone-1');
      await tapKey(tester, 'offer-submit');
      expect(find.text('Choose at least one day.'), findsOneWidget);
      expect(schedules.created, isEmpty);
    });
  });
}
