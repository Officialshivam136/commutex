import 'package:commutex/app/routes.dart';
import 'package:commutex/core/design_system/design_system.dart';
import 'package:commutex/core/network/api_exception.dart';
import 'package:commutex/features/commute/domain/commute.dart';
import 'package:commutex/features/profile/domain/app_user.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../helpers/fakes.dart';
import '../../helpers/pump_app.dart';

String _editor(String direction) =>
    Uri(path: Routes.commuteEdit, queryParameters: {'direction': direction})
        .toString();

void main() {
  late FakeAuthRepository auth;
  late FakeUserRepository users;
  late FakeCommuteRepository commute;
  late FakeCompanyRepository company;
  late List<int?> timeAnswers; // what the time chooser will answer, in order
  late List<int> timeAsked; //   the time it was opened on

  setUp(() {
    auth = FakeAuthRepository()..restoreResult = buildUser();
    users = FakeUserRepository();
    commute = FakeCommuteRepository();
    company = FakeCompanyRepository();
    timeAnswers = [];
    timeAsked = [];
  });

  Future<ProviderContainer> open(WidgetTester tester, String location,
      {Size size = const Size(390, 844)}) async {
    final c = await pumpApp(
      tester,
      auth: auth,
      users: users,
      commute: commute,
      company: company,
      size: size,
      timeChooser: (context, initial) async {
        timeAsked.add(initial);
        return timeAnswers.isEmpty ? null : timeAnswers.removeAt(0);
      },
    );
    await openRoute(tester, c, location);
    return c;
  }

  Future<void> chooseFromDropdown(
      WidgetTester tester, String key, String option) async {
    await tester.ensureVisible(find.byKey(Key(key)));
    await tester.pump(const Duration(milliseconds: 250));
    await tester.tap(find.byKey(Key(key)));
    await settle(tester, milliseconds: 400);
    await tester.tap(find.text(option).last);
    await settle(tester, milliseconds: 400);
  }

  SegmentedButton<VehiclePreference> vehicleSegments(WidgetTester tester) =>
      tester.widget<SegmentedButton<VehiclePreference>>(
          find.byType(SegmentedButton<VehiclePreference>));

  group('my commute', () {
    testWidgets(
        'both directions start as "not set up", each with a way to set it up',
        (tester) async {
      await open(tester, Routes.commute);
      expect(find.text('Morning commute'), findsOneWidget);
      expect(find.text('Evening commute'), findsOneWidget);
      expect(find.text('Not set up yet.'), findsNWidgets(2));
      expect(find.widgetWithText(AppButton, 'Set up morning commute'),
          findsOneWidget);
      expect(find.widgetWithText(AppButton, 'Set up evening commute'),
          findsOneWidget);
      expect(find.textContaining('We use your area, not your address'),
          findsOneWidget);
    });

    testWidgets('a saved commute is summarised in plain language',
        (tester) async {
      commute.prefs = [
        buildCommute(),
        buildCommute(
          direction: 'EVENING',
          start: '17:30',
          end: '18:45',
          weekdays: [1, 3, 5],
          vehiclePreference: 'CAR',
          paused: true,
        ),
      ];
      await open(tester, Routes.commute, size: const Size(390, 1400));

      expect(find.text('Indiranagar to Head Office · about 5.0 km'),
          findsOneWidget);
      expect(find.text('Leave 8:30 – 9:15 AM'), findsOneWidget);
      expect(find.text('Mon–Fri'), findsOneWidget);
      expect(find.text('Detour up to 10 min when driving'), findsNWidgets(2));
      expect(find.text('Open to matches'), findsOneWidget);

      expect(find.text('Head Office to Indiranagar · about 5.0 km'),
          findsOneWidget);
      expect(find.text('Leave 5:30 – 6:45 PM'), findsOneWidget);
      expect(find.text('Mon, Wed, Fri'), findsOneWidget);
      expect(find.text('Prefer: Car'), findsOneWidget);
      expect(find.text("Paused: you won't be matched"), findsOneWidget);
      expect(find.text('Active'), findsOneWidget);
      expect(find.text('Paused'), findsOneWidget);
    });

    testWidgets("a rider isn't shown the driver's detour setting",
        (tester) async {
      auth.restoreResult = AppUser.fromJson(userJson(commuteMode: 'PASSENGER'));
      commute.prefs = [buildCommute()];
      await open(tester, Routes.commute);
      expect(find.text('Indiranagar to Head Office · about 5.0 km'),
          findsOneWidget);
      expect(find.textContaining('Detour up to'), findsNothing);
    });

    testWidgets('pausing a direction updates it and says so', (tester) async {
      commute.prefs = [buildCommute()];
      await open(tester, Routes.commute);
      expect(find.text('Active'), findsOneWidget);

      await tapKey(tester, 'commute-active-MORNING');
      expect(commute.lastDirection, CommuteDirection.morning);
      expect(commute.lastPaused, isTrue);
      expect(find.text('Paused'), findsOneWidget);
      expect(find.text("Paused: you won't be matched"), findsOneWidget);

      await tapKey(tester, 'commute-active-MORNING');
      expect(commute.lastPaused, isFalse);
      expect(find.text('Active'), findsOneWidget);
    });

    testWidgets('a failure to pause is explained and the state is unchanged',
        (tester) async {
      commute
        ..prefs = [buildCommute()]
        ..saveError = const ApiException(
            code: 'UNKNOWN',
            message: 'We could not update your commute.',
            statusCode: 500);
      await open(tester, Routes.commute);

      await tapKey(tester, 'commute-active-MORNING');
      expect(find.text('We could not update your commute.'), findsOneWidget);
      expect(find.text('Active'), findsOneWidget);
      expect(find.text('Paused'), findsNothing);
    });

    testWidgets(
        "until the company sets up an office and areas, setting up is disabled and explained",
        (tester) async {
      company = FakeCompanyRepository(buildCompany(zones: []));
      await open(tester, Routes.commute);

      expect(find.textContaining("hasn't set up an office and pickup areas"),
          findsOneWidget);
      final button = tester.widget<AppButton>(
          find.widgetWithText(AppButton, 'Set up morning commute'));
      expect(button.onPressed, isNull);
    });

    testWidgets('a load failure is explained and can be retried',
        (tester) async {
      commute.listError = ApiException.network();
      await open(tester, Routes.commute);
      expect(find.textContaining('Check your connection'), findsOneWidget);

      commute
        ..listError = null
        ..prefs = [buildCommute()];
      await tapText(tester, 'Try again');
      expect(find.text('Indiranagar to Head Office · about 5.0 km'),
          findsOneWidget);
    });
  });

  group('setting up a commute', () {
    testWidgets(
        'starts from sensible defaults, needs an area, and shows the office',
        (tester) async {
      await open(tester, _editor('MORNING'));

      expect(find.text('Morning commute'), findsWidgets);
      expect(find.text('Head Office'), findsOneWidget);
      expect(find.text('8:30 AM'), findsOneWidget);
      expect(find.text('9:30 AM'), findsOneWidget);
      expect(
          find.text('Pick a neighbourhood, not an address.'), findsOneWidget);
      expect(find.byKey(const Key('commute-office')), findsNothing,
          reason: 'one office: nothing to choose');

      await tapButton(tester, 'Save commute');
      expect(find.text('Choose your area.'), findsOneWidget);
      expect(commute.calls, isNot(contains('save')));
    });

    testWidgets(
        'the evening commute defaults to the evening and asks where you get dropped off',
        (tester) async {
      await open(tester, _editor('EVENING'));
      expect(find.text('5:30 PM'), findsOneWidget);
      expect(find.text('6:30 PM'), findsOneWidget);
      expect(find.text('Where do you get dropped off?'), findsOneWidget);
    });

    testWidgets(
        'saves the chosen area, times, days, vehicle preference and detour',
        (tester) async {
      await open(tester, _editor('MORNING'));
      await chooseFromDropdown(tester, 'commute-zone', 'Koramangala');

      timeAnswers.add(7 * 60 + 30);
      await tapKey(tester, 'commute-start');
      expect(timeAsked, [8 * 60 + 30],
          reason: 'the chooser opens on the current start');
      expect(find.text('7:30 AM'), findsOneWidget);

      await tapKey(tester, 'commute-day-5'); // no Fridays
      await tapText(tester, 'Car');
      await tapButton(tester, 'Save commute');

      final d = commute.lastDraft!;
      expect(d.direction, CommuteDirection.morning);
      expect(d.officeId, 'office-1');
      expect(d.zoneId, 'zone-2');
      expect(d.startMin, 7 * 60 + 30);
      expect(d.endMin, 9 * 60 + 30);
      expect(d.weekdays, [1, 2, 3, 4]);
      expect(d.vehiclePreference, VehiclePreference.car);
      expect(d.maxDetourMin, 10);

      expect(find.text('Morning commute saved.'), findsOneWidget);
      expect(find.byKey(const Key('commute-zone')), findsNothing,
          reason: 'back on the previous screen');
    });

    testWidgets('cancelling the time chooser changes nothing', (tester) async {
      await open(tester, _editor('MORNING'));
      await tapKey(tester, 'commute-start');
      expect(timeAsked, hasLength(1));
      expect(find.text('8:30 AM'), findsOneWidget);
    });

    testWidgets('moving the start past the end carries the end along',
        (tester) async {
      await open(tester, _editor('MORNING'));
      timeAnswers.add(10 * 60);
      await tapKey(tester, 'commute-start');
      expect(find.text('10:00 AM'), findsOneWidget);
      expect(find.text('11:00 AM'), findsOneWidget);
    });

    testWidgets(
        'a window shorter than 15 minutes or longer than 3 hours is refused',
        (tester) async {
      await open(tester, _editor('MORNING'));
      await chooseFromDropdown(tester, 'commute-zone', 'Indiranagar');

      timeAnswers.add(8 * 60 + 35); // end 8:35, start 8:30
      await tapKey(tester, 'commute-end');
      expect(
          find.text(
              'Leave a window of at least 15 minutes (the end must be after the start).'),
          findsOneWidget);
      await tapButton(tester, 'Save commute');
      expect(commute.calls, isNot(contains('save')));

      timeAnswers.add(8 * 60 + 30 + 181);
      await tapKey(tester, 'commute-end');
      expect(find.text('Keep the window to 3 hours or less.'), findsOneWidget);
      await tapButton(tester, 'Save commute');
      expect(commute.calls, isNot(contains('save')));

      timeAnswers.add(8 * 60 + 30 + 180); // exactly 3 hours is allowed
      await tapKey(tester, 'commute-end');
      await tapButton(tester, 'Save commute');
      expect(commute.lastDraft?.endMin, 11 * 60 + 30);
    });

    testWidgets('at least one day is required', (tester) async {
      await open(tester, _editor('MORNING'));
      await chooseFromDropdown(tester, 'commute-zone', 'Indiranagar');
      for (var d = 1; d <= 5; d++) {
        await tapKey(tester, 'commute-day-$d');
      }
      await tapButton(tester, 'Save commute');
      expect(find.text('Pick at least one day.'), findsOneWidget);
      expect(commute.calls, isNot(contains('save')));

      await tapKey(tester, 'commute-day-6');
      await tapButton(tester, 'Save commute');
      expect(commute.lastDraft?.weekdays, [6]);
    });

    testWidgets('drivers choose a detour; riders are not asked',
        (tester) async {
      await open(tester, _editor('MORNING'));
      expect(find.byKey(const Key('commute-detour')), findsOneWidget);
      expect(
          find.text('Longest detour you would accept: 10 min'), findsOneWidget);
    });

    testWidgets('riders are not asked about detours', (tester) async {
      auth.restoreResult = AppUser.fromJson(userJson(commuteMode: 'PASSENGER'));
      await open(tester, _editor('MORNING'));
      expect(find.byKey(const Key('commute-detour')), findsNothing);
    });

    testWidgets(
        'bike preference is unavailable until the company enables bike pooling',
        (tester) async {
      await open(tester, _editor('MORNING'));
      expect(find.text("Bike pooling isn't enabled by your company yet."),
          findsOneWidget);
      await tapText(tester, 'Bike');
      expect(vehicleSegments(tester).selected, {VehiclePreference.any});
    });

    testWidgets('bike preference can be chosen once the company enables it',
        (tester) async {
      company = FakeCompanyRepository(buildCompany(allowTwoWheelers: true));
      await open(tester, _editor('MORNING'));
      expect(find.text("Bike pooling isn't enabled by your company yet."),
          findsNothing);

      await chooseFromDropdown(tester, 'commute-zone', 'Indiranagar');
      await tapText(tester, 'Bike');
      await tapButton(tester, 'Save commute');
      expect(
          commute.lastDraft?.vehiclePreference, VehiclePreference.twoWheeler);
    });

    testWidgets('with several offices the person chooses one', (tester) async {
      final two = buildCompany(offices: [
        {
          'id': 'office-1',
          'name': 'Head Office',
          'address': '1 MG Road',
          'lat': 12.9716,
          'lng': 77.5946
        },
        {
          'id': 'office-2',
          'name': 'Tech Park',
          'address': 'Outer Ring Road',
          'lat': 12.9352,
          'lng': 77.6911
        },
      ]);
      company = FakeCompanyRepository(two);
      commute = FakeCommuteRepository(null, two);
      await open(tester, _editor('MORNING'));

      await chooseFromDropdown(tester, 'commute-office', 'Tech Park');
      await chooseFromDropdown(tester, 'commute-zone', 'Indiranagar');
      await tapButton(tester, 'Save commute');
      expect(commute.lastDraft?.officeId, 'office-2');
    });

    testWidgets("shows the server's field errors in place", (tester) async {
      commute.saveError = const ApiException(
        code: 'VALIDATION_FAILED',
        message: 'Some fields need attention.',
        statusCode: 400,
        fieldErrors: [
          FieldError(
              'window', ['The window must be between 15 minutes and 3 hours.'])
        ],
      );
      await open(tester, _editor('MORNING'));
      await chooseFromDropdown(tester, 'commute-zone', 'Indiranagar');
      await tapButton(tester, 'Save commute');
      expect(find.text('The window must be between 15 minutes and 3 hours.'),
          findsOneWidget);
    });

    testWidgets('other failures appear as a banner and keep the choices',
        (tester) async {
      commute.saveError = ApiException.network();
      await open(tester, _editor('MORNING'));
      await chooseFromDropdown(tester, 'commute-zone', 'Koramangala');
      await tapButton(tester, 'Save commute');
      expect(find.textContaining('Check your connection'), findsOneWidget);
      expect(find.text('Koramangala'), findsOneWidget);
    });

    testWidgets(
        "a company that hasn't set up its areas yet shows why nothing can be edited",
        (tester) async {
      company = FakeCompanyRepository(buildCompany(offices: []));
      await open(tester, _editor('MORNING'));
      expect(find.text('Not available yet'), findsOneWidget);
      expect(find.byKey(const Key('commute-zone')), findsNothing);
    });
  });

  group('changing a commute', () {
    testWidgets('shows what is saved and sends the whole updated preference',
        (tester) async {
      commute.prefs = [buildCommute()];
      await open(tester, _editor('MORNING'));

      expect(find.text('Indiranagar'), findsOneWidget);
      expect(find.text('8:30 AM'), findsOneWidget);
      expect(find.text('9:15 AM'), findsOneWidget);
      expect(find.widgetWithText(AppButton, 'Save changes'), findsOneWidget);

      await chooseFromDropdown(tester, 'commute-zone', 'Koramangala');
      await tapButton(tester, 'Save changes');

      final u = commute.lastDraft!;
      expect(commute.lastDirection, CommuteDirection.morning);
      expect(u.zoneId, 'zone-2');
      expect(u.officeId, 'office-1');
      expect(u.startMin, 510);
      expect(u.endMin, 555);
      expect(u.weekdays, [1, 2, 3, 4, 5]);
      expect(u.vehiclePreference, VehiclePreference.any);
      expect(commute.prefs.single.zoneName, 'Koramangala');
      expect(find.text('Morning commute saved.'), findsOneWidget);
    });

    testWidgets('removing asks first, and only then removes', (tester) async {
      commute.prefs = [buildCommute()];
      await open(tester, _editor('MORNING'));

      await tapButton(tester, 'Remove this commute');
      expect(find.text('Remove your morning commute?'), findsOneWidget);
      await tapText(tester, 'Keep');
      expect(commute.calls, isNot(contains('delete')));

      await tapButton(tester, 'Remove this commute');
      await tapText(tester, 'Remove');
      expect(commute.calls, contains('delete'));
      expect(commute.lastDirection, CommuteDirection.morning);
      expect(commute.prefs, isEmpty);
    });

    testWidgets('a new commute offers no removal', (tester) async {
      await open(tester, _editor('MORNING'));
      expect(find.text('Remove this commute'), findsNothing);
    });
  });
}
