import 'package:commutex/app/routes.dart';
import 'package:commutex/core/design_system/design_system.dart';
import 'package:commutex/core/network/api_exception.dart';
import 'package:commutex/features/profile/domain/app_user.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../helpers/fakes.dart';
import '../../helpers/pump_app.dart';

void main() {
  late FakeAuthRepository auth;
  late FakeUserRepository users;
  late FakeVehicleRepository vehicles;
  late FakeCommuteRepository commute;

  setUp(() {
    auth = FakeAuthRepository()..restoreResult = buildUser();
    users = FakeUserRepository();
    vehicles = FakeVehicleRepository();
    commute = FakeCommuteRepository();
  });

  Future<void> home(WidgetTester tester) => pumpApp(tester,
      auth: auth,
      users: users,
      vehicles: vehicles,
      commute: commute,
      size: const Size(390, 1200));

  group('home nudges', () {
    testWidgets(
        'a new driver is asked for a commute, a vehicle and an emergency contact',
        (tester) async {
      await home(tester);
      expect(find.text('Set up your commute'), findsOneWidget);
      expect(find.text('Add your vehicle'), findsOneWidget);
      expect(find.text('Add an emergency contact'), findsOneWidget);
    });

    testWidgets('someone who only finds rides is never asked for a vehicle',
        (tester) async {
      auth.restoreResult = AppUser.fromJson(userJson(commuteMode: 'PASSENGER'));
      await home(tester);
      expect(find.text('Set up your commute'), findsOneWidget);
      expect(find.text('Add your vehicle'), findsNothing);
    });

    testWidgets('someone who offers rides and has a vehicle is not asked again',
        (tester) async {
      auth.restoreResult = AppUser.fromJson(userJson(commuteMode: 'DRIVER'));
      vehicles.vehicles = [buildVehicle()];
      await home(tester);
      expect(find.text('Add your vehicle'), findsNothing);
    });

    testWidgets('once everything is set up there is nothing to nag about',
        (tester) async {
      auth.restoreResult = buildUser(
          emergencyContact: {'name': 'Asha Rao', 'phone': '9876543210'});
      vehicles.vehicles = [buildVehicle()];
      commute.prefs = [buildCommute()];
      await home(tester);

      expect(find.text('Set up your commute'), findsNothing);
      expect(find.text('Add your vehicle'), findsNothing);
      expect(find.text('Add an emergency contact'), findsNothing);
      expect(find.text('Rides'), findsOneWidget,
          reason: 'the way into rides is always there');
    });

    testWidgets('one direction is enough to stop asking for a commute',
        (tester) async {
      commute.prefs = [
        buildCommute(direction: 'EVENING', start: '17:30', end: '18:30')
      ];
      await home(tester);
      expect(find.text('Set up your commute'), findsNothing);
    });

    testWidgets("if the lists can't be loaded, nothing is claimed about them",
        (tester) async {
      vehicles.listError = ApiException.network();
      commute.listError = ApiException.network();
      await home(tester);

      expect(find.text('Set up your commute'), findsNothing);
      expect(find.text('Add your vehicle'), findsNothing);
      expect(find.text('Add an emergency contact'), findsOneWidget,
          reason: 'this one does not depend on them');
    });

    testWidgets('each nudge opens the screen that fixes it', (tester) async {
      await home(tester);

      await tapText(tester, 'Add your vehicle');
      expect(find.byKey(const Key('vehicle-make')), findsOneWidget);
      await tester.pageBack();
      await settle(tester);

      await tapText(tester, 'Set up your commute');
      expect(find.text('My commute'), findsOneWidget);
      expect(find.text('Set up morning commute'), findsOneWidget);
      await tester.pageBack();
      await settle(tester);

      await tapText(tester, 'Add an emergency contact');
      expect(find.text('Edit profile'), findsOneWidget);
    });
  });

  group('account page', () {
    testWidgets('links to vehicles and commute for an active account',
        (tester) async {
      await home(tester);
      await tester.tap(find.byType(AppAvatar));
      await settle(tester);

      expect(find.text('My vehicles'), findsOneWidget);
      expect(find.text('My commute'), findsOneWidget);

      await tapText(tester, 'My vehicles');
      expect(find.text('No vehicles yet'), findsOneWidget);
    });

    testWidgets('and to the commute page', (tester) async {
      await home(tester);
      await tester.tap(find.byType(AppAvatar));
      await settle(tester);
      await tapText(tester, 'My commute');
      expect(find.text('Morning commute'), findsOneWidget);
    });
  });

  testWidgets(
      'the pages for vehicles and commute are not reachable until the company has approved the account',
      (tester) async {
    auth.restoreResult =
        buildUser(status: 'PENDING_APPROVAL', companyApproved: false);
    final c = await pumpApp(tester,
        auth: auth, users: users, vehicles: vehicles, commute: commute);
    expect(find.text('Waiting for approval'), findsOneWidget);

    await openRoute(tester, c, Routes.vehicles);
    expect(find.text('My vehicles'), findsNothing);
    expect(find.text('Waiting for approval'), findsOneWidget);
    expect(vehicles.calls, isEmpty,
        reason: 'nothing was requested on behalf of an unapproved account');
  });
}
